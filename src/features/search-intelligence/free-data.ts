import { classifyCrawler } from './analysis';
import { bingDate, fxfUrl, SearchError, site, validDate } from './domain';
import { requestJson, type Fetch } from './http';
import type { Evidence } from './providers';

export type CrawlerObservation = {
  url: string; at: string; status: number; agent: string; role: string; verification: string;
};

export async function cloudflareCrawlers(account: string, token: string, now = new Date(), fetcher: Fetch = fetch): Promise<Evidence> {
  if (!/^[a-f0-9]{32}$/i.test(account) || !token) throw new SearchError(409, 'cloudflare_logs_not_configured');
  const from = now.valueOf() - 60 * 60_000;
  const request = { source: 'cloudflare_workers_logs', from: new Date(from).toISOString(), to: now.toISOString(), limit: 100 };
  const { status, raw } = await requestJson(
    'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/observability/telemetry/query', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ queryId: crypto.randomUUID(), dry: true, view: 'events', limit: request.limit,
        timeframe: { from, to: now.valueOf() },
        parameters: { filters: [{ key: '$workers.scriptName', operation: 'eq', type: 'string', value: 'jersey-catalog' }] } }),
    }, fetcher, request);
  const events: unknown = raw.result?.events?.events;
  if (raw.success !== true || !Array.isArray(events)) throw new SearchError(502, 'invalid_cloudflare_events', request);
  const rows: CrawlerObservation[] = [];
  let verifiedSignalsAvailable = false;
  let eventsWithUserAgent = 0;
  for (const event of events) {
    const workers = event?.source?.$workers ?? event?.$workers;
    const http = workers?.event?.request;
    const agentHeader = http?.headers?.['user-agent'];
    if (typeof agentHeader !== 'string' || !agentHeader) continue;
    eventsWithUserAgent++;
    const { agent, role } = classifyCrawler(agentHeader);
    const url = fxfUrl(http?.url);
    const statusCode = workers?.event?.response?.status;
    const time = event?.timestamp ?? workers?.eventTimestamp;
    const at = new Date(time);
    if (!agent || !url || url.origin !== site || /^\/(?:admin|api)(?:\/|$)/i.test(url.pathname)
      || !Number.isInteger(statusCode) || statusCode < 100 || statusCode > 599 || !Number.isFinite(at.valueOf())
      || at.valueOf() < from || at.valueOf() > now.valueOf()) continue;
    const verified = http?.cf?.botManagement?.verifiedBot;
    verifiedSignalsAvailable ||= typeof verified === 'boolean';
    url.search = '';
    url.hash = '';
    rows.push({ url: url.href, at: at.toISOString(), status: statusCode, agent, role,
      verification: verified === true ? 'cloudflare_verified_bot_identity_unconfirmed' : 'user_agent_only' });
  }
  return { request, status, raw: null, start: request.from.slice(0,10), end: request.to.slice(0,10),
    result: { rows, sampledEvents: events.length, eventsWithUserAgent, verifiedSignalsAvailable,
      capped: events.length >= request.limit || !!raw.result?.events?.cursor, scope: 'observed_sample_only' } };
}

type Metrics = { clicks: number; impressions: number; ctr: number | null; position: number | null };
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
export function searchMetrics(clicks: unknown, impressions: unknown, position: unknown): Metrics | null {
  const c = number(clicks), i = number(impressions);
  return c === null || i === null ? null : { clicks: c, impressions: i, ctr: i ? c / i : null, position: number(position) };
}

export function bingWindow(rows: Record<string, unknown>[], start: string, end: string) {
  const byDate = new Map<string, Metrics>();
  for (const row of rows) {
    const day = bingDate(row.Date);
    const data = searchMetrics(row.Clicks, row.Impressions, null);
    if (!day || !data || day < start || day > end) continue;
    if (byDate.has(day)) return null;
    byDate.set(day, data);
  }
  if (!validDate(start) || !validDate(end) || byDate.size !== (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1) return null;
  const values = [...byDate.values()];
  return searchMetrics(values.reduce((n, row) => n + row.clicks, 0), values.reduce((n, row) => n + row.impressions, 0), null);
}

export function crawlerTrend(rows: CrawlerObservation[], start: string, end: string) {
  const groups = new Map<string, { date: string; agent: string; role: string; verification: string; requests: number; errors: number }>();
  for (const row of rows) {
    if (!row.agent || !row.at) continue;
    const date = row.at.slice(0, 10);
    if (!validDate(date) || date < start || date > end) continue;
    const key = JSON.stringify([date, row.agent, row.verification]);
    const group = groups.get(key) ?? { date, agent: row.agent, role: row.role, verification: row.verification, requests: 0, errors: 0 };
    group.requests++;
    group.errors += Number(row.status >= 400);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a,b) => a.date.localeCompare(b.date) || a.agent.localeCompare(b.agent));
}
