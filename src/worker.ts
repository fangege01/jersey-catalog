import { handle } from '@astrojs/cloudflare/handler';
import { env } from 'cloudflare:workers';
import { sweepStaleNotifications } from './features/email/outbox';
import { releaseExpiredReservations } from './features/orders/reservations';
import { pruneTrafficEvents } from './features/analytics/report';
import { sweepPublicationUploads } from './features/products/publicationUploads';
import { getStorage } from './features/storage';
import { getSetting } from './features/settings/db';
import { processMediaRemovals } from './features/media/removals';
import { dispatchAiWork, drainAiProductQueue } from './features/ai-products/workflow';
import { scheduleCategoryTranslations } from './features/categories/translation';
import { canonicalHostRedirect } from './features/http/origin';

/**
 * Worker entrypoint.
 *
 * The custom entrypoint delegates requests on the storefront hostname to
 * Astro and adds the scheduled and queue handlers.
 *
 * WHY a cron at all: every recurring job in minshop was previously driven by
 * incoming traffic — the notification sweep piggybacks on live settlements, and
 * expired inventory holds are released by the NEXT shopper's reservation. That
 * inverts the risk: the quieter the store, the longer a failed confirmation
 * email goes unretried and the longer sold-out-looking stock stays locked. A
 * store with one order a day could sit a full day in that state.
 *
 * Everything here is idempotent and bounded, because a cron can overlap a live
 * request doing the same work: the notification claim is a conditional UPDATE,
 * and reservation release is guarded per row. Nothing below is exclusive to the
 * cron — it is the same code the request paths call, just on a clock.
 */
async function runScheduledSweeps(): Promise<void> {
  const db = env.DB;

  // Inventory first: it needs no configuration and it is the one that silently
  // costs sales, since held stock reads as sold out to every shopper.
  try {
    await releaseExpiredReservations(db, 50);
  } catch (err) {
    console.error('Scheduled reservation sweep failed:', err);
  }

  try {
    await pruneTrafficEvents(db);
  } catch (err) {
    console.error('Scheduled traffic cleanup failed:', err);
  }

  try {
    await sweepPublicationUploads(db, getStorage());
  } catch (err) {
    console.error('Scheduled publication image cleanup failed:', err);
  }

  try {
    await processMediaRemovals(db, env.BUCKET, env.FILES);
  } catch (err) {
    console.error('Scheduled media recycle failed:', err);
  }

  // Notification retry needs an origin to build order links with, and a cron
  // has no request to take one from. rememberStoreUrl records it from live
  // traffic; until a first order has flowed there is nothing queued to retry
  // anyway, so skipping is correct rather than merely safe. Never guess here —
  // a wrong origin sends real customers dead links.
  try {
    const origin = await getSetting(db, 'store_url');
    if (origin) {
      await sweepStaleNotifications(db, origin);
    }
  } catch (err) {
    console.error('Scheduled notification sweep failed:', err);
  }
}

export default {
  fetch(request, bindings, context) {
    // Preflights need the route's own CORS response on the requested origin.
    const target = request.method === 'OPTIONS' ? null : canonicalHostRedirect(request.url, env.CANONICAL_ORIGIN);
    return target ? Response.redirect(target, 301) : handle(request, bindings, context);
  },
  async queue(batch) {
    await drainAiProductQueue();
    batch.ackAll();
  },

  // Each sweep catches its own errors, so one failing job never strands the
  // others. waitUntil keeps the invocation alive for the whole pass.
  scheduled(_controller, _env, ctx) {
    ctx.waitUntil(runScheduledSweeps());
    scheduleCategoryTranslations(ctx);
    if (env.AI_PRODUCT_QUEUE) {
      // Recover expired leases or a write committed before its queue send.
      ctx.waitUntil(dispatchAiWork().catch(() => console.error('AI queue recovery notification failed')));
    }
  },
  // Bindings are reached through the `cloudflare:workers` env import (as every
  // other module here does), so the handler itself needs no Env generic.
} satisfies ExportedHandler<Cloudflare.Env>;
