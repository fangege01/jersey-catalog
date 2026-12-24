import { storefrontTemplate } from './features/cache/template';
import { publicFailure } from './features/http/publicFailure';
import { localized } from './features/i18n/render';
import { publicPath, resolve } from './features/i18n/international';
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
import { canonicalHostRedirect, publicOrigin } from './features/http/origin';
import { archivedCatalogPath, archivedPages, businessPageSlashAliases, canResolveLegacyRedirect, hasLegacyCatalogQuery } from './features/http/legacy-paths';
import { getPublishedPageBySlug } from './features/pages/db';
import { scheduledSearchIntelligence } from './features/search-intelligence/jobs';
import { isTrafficPath } from './features/analytics/events';
import { activeProductSlug, productDetailPath } from './features/products/slug';
import { publishedProductTranslation, redirectedProductTranslation } from './features/i18n/productPublication';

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

const worker = {
  async fetch(request, bindings, context) {
    // Preflights need the route's own CORS response on the requested origin.
    const target = request.method === 'OPTIONS' ? null : canonicalHostRedirect(request.url, env.CANONICAL_ORIGIN);
    if (request.method === 'GET' || request.method === 'HEAD') {
      const source = new URL(request.url);
      const chinesePrefix = source.pathname.match(/^\/(zh-cn|zh)(?=\/|$)/)?.[0];
      if (chinesePrefix) {
        const path = source.pathname.slice(chinesePrefix.length) || '/';
        const destination = new URL(publicOrigin(source.origin, env.CANONICAL_ORIGIN));
        destination.search = source.search;
        const product = path.match(/^\/products\/([a-z0-9][a-z0-9-]*)\/?$/)?.[1];
        if (product) {
          if (chinesePrefix === '/zh-cn' && (product.length > 75 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(product))) {
            return new Response(null, { status: 404 });
          }
          const slug = chinesePrefix === '/zh'
            ? await activeProductSlug(env.DB, product)
            : (await publishedProductTranslation(env.DB, product, 'localized')
              ?? await redirectedProductTranslation(env.DB, product))?.english_slug;
          if (!slug) return new Response(null, { status: 404 });
          destination.pathname = productDetailPath(slug);
          // A product may be renamed again. Resolve its current slug on each request.
          return new Response(null, { status: 301, headers: {
            location: destination.href, 'cache-control': 'no-store',
          } });
        }
        if (chinesePrefix !== '/zh' || !isTrafficPath(path)) return new Response(null, { status: 404 });

        // Reuse English routing to check published pages, category aliases and page bounds.
        destination.pathname = businessPageSlashAliases.get(path) ?? path.replace(/^\/(products|search)\/$/, '/$1');
        const response = await handle(new Request(destination, request), bindings, context);
        const location = response.status === 301 ? response.headers.get('location') : null;
        const final = location ? new URL(location, destination) : destination;
        if ((response.status === 200 || location) && final.origin === destination.origin && isTrafficPath(final.pathname)) {
          await response.body?.cancel();
          return Response.redirect(final.href, 301);
        }
        if (location) {
          await response.body?.cancel();
          return new Response(null, { status: 404 });
        }
        return response;
      }
      const businessPage = businessPageSlashAliases.get(source.pathname);
      if (businessPage) {
        if (businessPage === '/pages/custom' && !(await getPublishedPageBySlug(env.DB, 'custom'))) {
          return handle(request, bindings, context);
        }
        // The edge exclusions let this response normalize both host and path.
        const destination = target ? new URL(target) : source;
        destination.pathname = businessPage;
        return Response.redirect(destination.href, 301);
      }
      const archivedPage = archivedPages.get(source.pathname);
      const archivedHomeQuery = archivedPage === '/' && hasLegacyCatalogQuery(source.searchParams);
      if (archivedPage && !archivedHomeQuery) {
        const origin = target ? publicOrigin(source.origin, env.CANONICAL_ORIGIN) : source.origin;
        if (archivedPage !== '/custom') return Response.redirect(origin + archivedPage + source.search, 301);
        if (!(await getPublishedPageBySlug(env.DB, 'custom'))) return new Response('Not found', { status: 404 });
        return Response.redirect(origin + '/pages/custom' + source.search, 301);
      }
      const archivedCatalog = archivedCatalogPath(source.pathname);
      if (archivedHomeQuery || archivedCatalog || (target && canResolveLegacyRedirect(source))) {
        // Resolve on the canonical host within this Worker before emitting a public redirect.
        const routed = new URL(target ?? source.href);
        if (archivedHomeQuery) routed.pathname = '/';
        else if (archivedCatalog) routed.pathname = archivedCatalog;
        const response = await handle(new Request(routed, request), bindings, context);
        if (response.status === 404 || response.status === 410 || response.status >= 500) return response;
        const location = response.status === 301 ? response.headers.get('location') : null;
        const destination = location ? new URL(location, routed) : null;
        if (destination?.origin === routed.origin && destination.href !== routed.href) {
          const headers = new Headers(response.headers);
          headers.set('location', destination.href);
          await response.body?.cancel();
          return new Response(null, { status: 301, headers });
        }
        if (archivedCatalog) return response;
        await response.body?.cancel();
        if (archivedHomeQuery) return Response.redirect(routed.href, 301);
      }
      // Preserve legacy redirects before applying the locale overlay.
      if ((bindings as {FXF_INTERNATIONAL?: string}).FXF_INTERNATIONAL === '1' &&
          (resolve(source.pathname).code!=='en' || publicPath(resolve(source.pathname).base) || /^\/sitemap(?:-[a-z]{2}-\d+)?\.xml$/.test(source.pathname))) {
        if (target) return Response.redirect(target,301);
        if (source.pathname==='/sitemap.xml') source.search='';
        if (source.pathname==='/sitemap.xml' && request.url!==source.href) return Response.redirect(source.href,301);
        return localized(request, env.DB, publicOrigin(source.origin,env.CANONICAL_ORIGIN),
          req => storefrontTemplate(req, (bindings as { CF_VERSION_METADATA?: { id: string } }).CF_VERSION_METADATA?.id,
            () => handle(req, bindings, context), task => context.waitUntil(task),
            typeof caches === 'undefined' ? undefined : caches.default));
      }
    }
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
    const mode = (_env as { FXF_TRANSLATE?: string }).FXF_TRANSLATE;
    if (mode === '1' || mode === 'catalog') {
      ctx.waitUntil(
        import('./features/i18n/runner').then(({run}) => run(
          env.DB,
          path => handle(new Request(new URL(path, env.CANONICAL_ORIGIN)), _env, ctx),
          mode === 'catalog',
        )).catch(() => console.error('Locale job failed')),
      );
    }
    if (env.SEARCH_INTELLIGENCE_SCHEDULE === '1') {
      ctx.waitUntil(scheduledSearchIntelligence().catch(() => console.error('Search Intelligence scheduled job failed')));
    }
    scheduleCategoryTranslations(ctx);
    if (env.AI_PRODUCT_QUEUE) {
      // Recover expired leases or a write committed before its queue send.
      ctx.waitUntil(dispatchAiWork().catch(() => console.error('AI queue recovery notification failed')));
    }
  },
  // Bindings are reached through the `cloudflare:workers` env import (as every
  // other module here does), so the handler itself needs no Env generic.
} satisfies ExportedHandler<Cloudflare.Env>;

export default {
  ...worker,
  async fetch(request, bindings, context) {
    const report = (status: number, error?: unknown) => {
      const version = (bindings as { CF_VERSION_METADATA?: { id: string } }).CF_VERSION_METADATA?.id;
      const record = publicFailure(request, status, version, error);
      if (record) console.error(record);
    };
    try {
      const response = await worker.fetch(request, bindings, context);
      if (response.status >= 500) report(response.status);
      return response;
    } catch (error) {
      report(500, error);
      throw error;
    }
  },
} satisfies ExportedHandler<Cloudflare.Env>;
