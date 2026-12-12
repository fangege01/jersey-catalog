import { env } from 'cloudflare:workers';
import { getSecret } from '../secrets/store';
import { aiPlatforms, googleDimensions, recentWindow, SearchError, type AiPlatform } from './domain';
import { claim, connection, connectionList, connectionSecret, enqueue, evidenceRows, finish, prune, records, retry, type Job } from './db';
import { bingData, googleData, observe } from './providers';
import { productHealth, technicalAudit } from './analysis';

export async function googleClient() {
  const saved = await getSecret(env.DB, 'search_google_oauth_client');
  if (saved) return JSON.parse(saved) as { clientId: string; clientSecret: string };
  if (env.GOOGLE_SEARCH_CLIENT_ID && env.GOOGLE_SEARCH_CLIENT_SECRET) {
    return { clientId: env.GOOGLE_SEARCH_CLIENT_ID, clientSecret: env.GOOGLE_SEARCH_CLIENT_SECRET };
  }
  throw new SearchError(409, 'google_web_client_not_configured');
}

export async function queueGoogleWindow(start: string, end: string, dimension = '', offset = '0', fresh = '') {
  const dimensions = dimension ? [dimension] : Object.keys(googleDimensions);
  const slot = Math.floor(Date.now() / 900_000);
  await Promise.all(dimensions.map(item => enqueue(env.DB, 'google', 'metrics', { start, end, dimension: item, offset, fresh },
    'google:' + [start, end, item, offset, fresh, slot].join(':'))));
}

async function perform(job: Job) {
  const input = JSON.parse(job.input);
  if (job.kind === 'report-snapshot' && job.provider === 'reports') return reportSnapshot(input.start, input.end);
  if (job.provider === 'local') {
    return job.kind === 'product-health' ? productHealth(env.DB) : technicalAudit(input);
  }
  if (job.provider === 'google' || job.provider === 'bing') {
    const row = await connection(env.DB, job.provider);
    const secret = await connectionSecret(row, env.SECRETS_KEK);
    if (job.provider === 'google') return googleData(await googleClient(), secret, job.kind, input);
    return bingData(secret, input.method, input.url);
  }
  if (!(aiPlatforms as readonly string[]).includes(job.provider)) throw new SearchError(400, 'invalid_provider');
  const provider = job.provider as AiPlatform;
  if (input.scheduled === true) {
    const record = await env.DB.prepare("SELECT payload FROM search_intelligence_records WHERE kind='schedule' AND id=?")
      .bind('schedule-' + provider).first<string>('payload');
    const setup = record ? JSON.parse(record) : null;
    if (!setup?.active || !setup.billingApproved || input.prompt !== setup.prompt
      || input.country !== setup.country || input.language !== setup.language) throw new SearchError(409, 'scheduled_approval_no_longer_valid');
  }
  const row = await connection(env.DB, provider);
  const secret = await connectionSecret(row, env.SECRETS_KEK);
  const config = JSON.parse(row!.config);
  const competitors = (await records(env.DB, 'competitor')).map(record => JSON.parse(record.payload));
  return observe(provider, secret, { prompt: input.prompt, country: input.country, language: input.language, model: config.model }, competitors);
}

async function reportSnapshot(start: string, end: string) {
  const kinds = ['metrics','bing-api','bing-export','inspection','index-export','geo-api','geo-consumer','crawler','audit','product-health'];
  const observations = await Promise.all(kinds.map(kind => evidenceRows(env.DB, [kind], start, end, null, 101)));
  const sources = kinds.map((kind, index) => {
    const rows = observations[index];
    const complete = rows.slice(0, 100);
    const successful = complete.filter(row => row.status === 200);
    const validAnswers = kind.startsWith('geo-') ? successful.filter(row => {
      const data = JSON.parse(row.result_json ?? 'null');
      return !!data?.answer && (kind === 'geo-consumer' || data.outcome === 'valid');
    }) : [];
    return { kind, samples: complete.length, capped: rows.length > 100, failures: complete.length - successful.length,
      validAnswers: kind.startsWith('geo-') ? validAnswers.length : null,
      brandMentions: validAnswers.length ? validAnswers.filter(row => JSON.parse(row.result_json ?? 'null')?.brandMentioned).length : null,
      citations: validAnswers.length ? validAnswers.filter(row => JSON.parse(row.result_json ?? 'null')?.domainCited).length : null,
      latestEvidence: complete[0]?.id ?? null };
  });
  const connectionIssues = (await connectionList(env.DB)).filter(row => !row.configured || row.last_error)
    .map(row => ({ provider: row.provider, lastError: row.last_error, connected: !!row.configured }));
  return { request: { start, end, semantics: 'evidence_sample_counts' }, status: 200, raw: null, result: { rows: sources, connectionIssues }, start, end };
}

export async function processJob(id?: string) {
  await env.DB.prepare("UPDATE search_intelligence_jobs SET state='failed',error='lease_expired',finished_at=unixepoch(),lease=NULL,lease_until=NULL WHERE state='running' AND kind='geo-api' AND lease_until<=unixepoch()").run();
  const job = await claim(env.DB, id);
  if (!job) return false;
  try {
    await finish(env.DB, job, await perform(job));
  } catch (cause) {
    const error = cause instanceof SearchError ? cause : new SearchError(500, 'job_failed');
    if (job.kind !== 'geo-api' && job.attempts < 3 && (error.status === 429 || error.status >= 500)) await retry(env.DB, job, error);
    else await finish(env.DB, job, {request: error.request ?? JSON.parse(job.input), status: error.status, raw: null, result: null}, error.code);
  }
  return true;
}

export async function scheduledSearchIntelligence() {
  // Opt-in to background work after isolated migration and authorized launch.
  if (env.SEARCH_INTELLIGENCE_SCHEDULE !== '1') return;
  const now = new Date();
  if (now.getUTCMinutes() < 5) await prune(env.DB);
  const day = now.toISOString().slice(0, 10);
  const schedules = (await records(env.DB, 'schedule')).map(row => JSON.parse(row.payload));
  for (const schedule of schedules) {
    if (!schedule.active || (schedule.interval === 'weekly' && now.getUTCDay() !== 1)
      || (schedule.interval === 'monthly' && now.getUTCDate() !== 1)) continue;
    if (schedule.target === 'audit') {
      const targets = ['/', '/products', '/pages/custom', '/collections/national-teams/', '/robots.txt', '/sitemap.xml'];
      await Promise.all(targets.map(path => enqueue(env.DB, 'local', 'audit', { url: 'https://www.fxfsource.com' + path }, 'audit:' + day + path)));
      await enqueue(env.DB, 'local', 'product-health', {}, 'health:' + day);
    } else if (schedule.target === 'google') {
      const row = await connection(env.DB, 'google');
      if (!row?.secret) continue;
      const { start, end } = recentWindow(7, now);
      await Promise.all(Object.keys(googleDimensions).map(dimension =>
        enqueue(env.DB, 'google', 'metrics', {start,end,dimension}, 'auto-google:' + day + ':' + dimension)));
    } else if (schedule.target === 'bing') {
      const row = await connection(env.DB, 'bing');
      if (!row?.secret) continue;
      for (const method of ['GetRankAndTrafficStats','GetQueryStats','GetPageStats','GetFeeds','GetCrawlStats']) {
        await enqueue(env.DB, 'bing', 'bing-api', { method }, 'auto-bing:' + day + ':' + method);
      }
    } else if ((aiPlatforms as readonly string[]).includes(schedule.target) && schedule.billingApproved) {
      const provider = schedule.target as AiPlatform;
      if (!(await connection(env.DB, provider))?.secret) continue;
      const { prompt, country, language } = schedule;
      await enqueue(env.DB, provider, 'geo-api', { prompt, country, language, scheduled:true }, 'auto-geo:' + day + ':' + provider);
    } else if (schedule.target === 'reports') {
      const days = schedule.interval === 'daily' ? 1 : schedule.interval === 'weekly' ? 7 : 30;
      const start = new Date(now.valueOf() - days * 86400000).toISOString().slice(0, 10);
      const end = new Date(now.valueOf() - 86400000).toISOString().slice(0, 10);
      await enqueue(env.DB, 'reports', 'report-snapshot', { start, end }, 'report:' + day);
    }
  }
  await processJob();
}
