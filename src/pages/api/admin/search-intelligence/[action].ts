import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { setSecret } from '../../../../features/secrets/store';
import { aiPlatforms, dateWindow, fxfUrl, googleDimensions, platforms, publicUrl, recordKinds, SearchError, site, starterPrompts, stringField, summarizeAnswer, type Platform } from '../../../../features/search-intelligence/domain';
import { connection, connectionSecret, disconnect, enqueue, getEvidence, imports, records, saveRecord, storeConnection } from '../../../../features/search-intelligence/db';
import { importCrawlerCsv, importSearchCsv, quoteCsv } from '../../../../features/search-intelligence/analysis';
import { readLimited } from '../../../../features/search-intelligence/http';
import { bingData, bingMethods, connectGoogle, googleAuthUrl, revokeGoogle } from '../../../../features/search-intelligence/providers';
import { googleClient, processJob, queueGoogleWindow } from '../../../../features/search-intelligence/jobs';

const base = '/admin/search-intelligence';
const callbackPath = '/api/admin/search-intelligence/oauth-callback';
const oauthCookie = 'fxf_search_oauth';
const noStore = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
const result = (view: string, code = 'saved') => new Response(null, {
  status: 303, headers: { ...noStore, Location: base + '?' + new URLSearchParams({ view, notice: code }) },
});
const callback = (origin: string) => new URL(callbackPath, origin).href;
const validId = (id: string) => /^[\da-f-]{36}$/i.test(id);
const packet = (source: Record<string, unknown>) => JSON.stringify(source, null, 2);
const hashText = async (value: string) => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
};
const secretName = (value: string) => {
  if (!(platforms as readonly string[]).includes(value)) throw new SearchError(400, 'invalid_provider');
  return value as Platform;
};

export const GET: APIRoute = async ({ params, url, cookies, locals }) => {
  if (params.action === 'oauth-callback') {
    const cookie = cookies.get(oauthCookie)?.value;
    cookies.delete(oauthCookie, { path: callbackPath });
    try {
      const [state, verifier, admin, clientTag] = (cookie ?? '').split('.');
      if (!state || state !== url.searchParams.get('state') || !verifier
        || admin !== await hashText(locals.adminEmail ?? cookies.get('admin_session')?.value ?? '')) throw new SearchError(400, 'oauth_state_invalid');
      const oauthError = url.searchParams.get('error');
      if (oauthError === 'access_denied') throw new SearchError(403, 'google_oauth_access_denied');
      if (oauthError) throw new SearchError(400, 'google_oauth_provider_error');
      const code = url.searchParams.get('code');
      if (!code) throw new SearchError(400, 'google_oauth_code_missing');
      const client = await googleClient();
      if (await hashText(JSON.stringify(client)) !== clientTag) throw new SearchError(409, 'google_oauth_client_changed');
      const grant = await connectGoogle(client, code, verifier, callback(url.origin));
      await storeConnection(env.DB, env.SECRETS_KEK, 'google', grant.refresh, { property: 'sc-domain:fxfsource.com', permission: grant.permission });
      return result('connections', 'google_connected');
    } catch (error) {
      return result('connections', error instanceof SearchError ? error.code : 'oauth_failed');
    }
  }
  const id = url.searchParams.get('id') ?? '';
  if (params.action !== 'export' || !validId(id)) return new Response(null, { status: 404, headers: noStore });
  const row = await getEvidence(env.DB, id);
  if (!row) return new Response(null, { status: 404, headers: noStore });
  const metadata = {
    id: row.id, source: row.source, kind: row.kind, start: row.window_start, end: row.window_end,
    request: JSON.parse(row.request_json), response: JSON.parse(row.response_json ?? 'null'),
    result: JSON.parse(row.result_json ?? 'null'), status: row.status, recordedAt: new Date(row.recorded_at * 1000).toISOString(),
  };
  const csv = url.searchParams.get('format') === 'csv';
  const csvBody = () => {
    const value = metadata.result;
    const rows: Record<string, unknown>[] = Array.isArray(value) ? value : Array.isArray(value?.rows) ? value.rows : [value ?? { status: metadata.status }];
    const columns = [...new Set(rows.flatMap(item => Object.keys(item ?? {})))];
    return [columns.map(quoteCsv), ...rows.map(row => columns.map(column => quoteCsv(row?.[column])))].map(line => line.join(',')).join('\r\n');
  };
  return new Response(csv ? csvBody() : packet(metadata), { headers: {
    ...noStore, 'X-Content-Type-Options': 'nosniff', 'Content-Type': csv ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8',
    'Content-Disposition': 'attachment; filename="fxf-evidence-' + id + (csv ? '.csv"' : '.json"'),
  } });
};

export const POST: APIRoute = async ({ params, url, request, cookies, locals }) => {
  if (request.headers.get('origin') !== url.origin || !request.headers.get('content-type')?.toLowerCase().startsWith('application/x-www-form-urlencoded')) {
    return new Response('Invalid origin or content type', { status: 403, headers: noStore });
  }
  let view = 'overview';
  try {
    const data = new URLSearchParams(await readLimited(new Response(request.body), 240_000));
    view = data.get('view') ?? view;
    const get = (key: string, limit = 2048, required = true) => stringField(data.get(key) ?? '', limit, required);
    const db = env.DB;
    const action = params.action;
    const readMarket = () => {
      const country = get('country', 2);
      const language = get('language', 14);
      if (!/^[A-Z]{2}$/.test(country) || !/^[a-z]{2}(?:-[A-Z]{2})?$/.test(language)) throw new SearchError(400, 'invalid_market_or_language');
      return { country, language };
    };
    const validatePrompt = async (prompt: string) => {
      if (starterPrompts.includes(prompt)) return;
      const saved = await records(db, 'prompt');
      if (!saved.some(row => {
        const item = JSON.parse(row.payload);
        return item.name === prompt && !item.archived;
      })) throw new SearchError(400, 'save_prompt_first');
    };
    if (action === 'google-client') {
      if (!env.SECRETS_KEK) throw new SearchError(503, 'secret_vault_disabled');
      if ((await connection(db, 'google'))?.secret) throw new SearchError(409, 'google_disconnect_first');
      const clientId = get('clientId', 256);
      const clientSecret = get('clientSecret', 1024);
      if (!/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new SearchError(400, 'google_client_id_invalid');
      await setSecret(db, 'search_google_oauth_client', JSON.stringify({ clientId, clientSecret }));
      return result('connections', 'google_web_client_saved');
    }
    if (action === 'oauth-start') {
      if (!env.SECRETS_KEK) throw new SearchError(503, 'secret_vault_disabled');
      if ((await connection(db, 'google'))?.secret) throw new SearchError(409, 'google_disconnect_first');
      const client = await googleClient();
      const state = crypto.randomUUID();
      const verifier = crypto.randomUUID() + crypto.randomUUID();
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
      const admin = await hashText(locals.adminEmail ?? cookies.get('admin_session')?.value ?? '');
      const clientTag = await hashText(JSON.stringify(client));
      cookies.set(oauthCookie, [state, verifier, admin, clientTag].join('.'), { httpOnly: true, secure: true, path: callbackPath, sameSite: 'lax', maxAge: 600 });
      return new Response(null, {status: 303, headers: { ...noStore, Location: googleAuthUrl(client.clientId, callback(url.origin), challenge, state) }});
    }
    if (action === 'connect' || action === 'disconnect') {
      const provider = secretName(get('provider', 20));
      if (action === 'disconnect') {
        const row = await connection(db, provider);
        if (provider === 'google' && row?.secret) await revokeGoogle(await connectionSecret(row, env.SECRETS_KEK));
        await disconnect(db, provider);
      } else {
        const credential = get('credential', 4096);
        if (provider === 'google') throw new SearchError(400, 'google_oauth_required');
        if (provider === 'bing') {
          const verified = await bingData(credential, 'GetUserSites', undefined);
          await storeConnection(db, env.SECRETS_KEK, provider, credential, { property: site });
          await imports(db, 'bing', 'bing-verification', { ...verified, raw: null, result: { property: site, verified: true } });
        } else {
          const model = get('model', 100);
          if (!/^[a-zA-Z0-9_.-]+$/.test(model)) throw new SearchError(400, 'invalid_model');
          await storeConnection(db, env.SECRETS_KEK, provider, credential, { model });
        }
      }
      return result(view);
    }
    if (action === 'process-next') return result(view, await processJob() ? 'processed' : 'no_job_available');

    const slot = Math.floor(Date.now() / 900_000);
    const queue = async (provider: string, kind: string, input: Record<string, string>) => {
      if (provider !== 'local' && provider !== 'reports' && !(await connection(db, secretName(provider)))?.secret) throw new SearchError(409, 'provider_not_connected');
      const dedupe = await hashText(JSON.stringify([provider, kind, input, slot]));
      const job = await enqueue(db, provider, kind, input, dedupe);
      return result(view, job ? 'queued' : 'already_queued');
    };
    const targetUrl = () => {
      const url = fxfUrl(get('url'));
      if (!url) throw new SearchError(400, 'invalid_fxf_url');
      return url.href;
    };
    if (action === 'google-metrics') {
      if (!(await connection(db, 'google'))?.secret) throw new SearchError(409, 'provider_not_connected');
      const { start, end } = dateWindow(get('start', 10), get('end', 10));
      const dimension = get('dimension', 20, false);
      const offset = get('offset', 5, false) || '0';
      if ((dimension && !Object.hasOwn(googleDimensions, dimension)) || !/^\d+$/.test(offset) || Number(offset) > 25_000) {
        throw new SearchError(400, 'invalid_dimension_or_offset');
      }
      await queueGoogleWindow(start, end, dimension, offset, data.has('fresh') ? '1' : '');
      return result(view, 'queued');
    }
    if (action === 'google-sitemaps') return queue('google', 'sitemaps', {});
    if (action === 'google-inspect') return queue('google', 'inspection', { url: targetUrl() });
    if (action === 'bing-sync') {
      const method = get('method', 60);
      if (method === 'GetUserSites' || !(bingMethods as readonly string[]).includes(method)) throw new SearchError(400, 'invalid_bing_method');
      return queue('bing', 'bing-api', { method, ...(method === 'GetUrlInfo' ? { url: targetUrl() } : {}) });
    }
    if (action === 'audit') return queue('local', 'audit', { url: targetUrl() });
    if (action === 'product-health') return queue('local', 'product-health', {});
    if (action === 'report') {
      const dates = dateWindow(get('start', 10), get('end', 10));
      return queue('reports', 'report-snapshot', dates);
    }
    if (action === 'import') {
      const source = get('source', 20);
      const csv = get('csv', 140_000);
      if (source === 'cloudflare') await imports(db, source, 'crawler', await importCrawlerCsv(csv));
      else if (source === 'bing' || source === 'google-index') {
        const { start, end } = dateWindow(get('start', 10), get('end', 10));
        await imports(db, source, source === 'bing' ? 'bing-export' : 'index-export',
          importSearchCsv(source, csv, get('label', 120), start, end));
      } else throw new SearchError(400, 'invalid_source');
      return result(view, 'imported');
    }
    if (action === 'geo-api' || action === 'geo-consumer') {
      const provider = secretName(get('provider', 20));
      if (!(aiPlatforms as readonly string[]).includes(provider)) throw new SearchError(400, 'invalid_provider');
      const prompt = get('prompt', 500);
      const { country, language } = readMarket();
      if (action === 'geo-api') {
        if (!data.has('consent')) throw new SearchError(400, 'paid_observation_confirmation_required');
        await validatePrompt(prompt);
        return queue(provider, 'geo-api', { prompt, country, language });
      }
      const at = get('observedAt', 40);
      if (!/T.*(?:Z|[+-]\d\d:\d\d)$/.test(at) || !Number.isFinite(Date.parse(at))) throw new SearchError(400, 'invalid_observation_time');
      const answer = get('answer', 36_000, false);
      const note = get('note', 1000, false);
      if (!answer && !note) throw new SearchError(400, 'answer_or_failure_required');
      const citations = get('citations', 16_000, false).split(/\s+/).filter(Boolean).map(item => {
        const url = publicUrl(item);
        if (!url) throw new SearchError(400, 'invalid_citation');
        return { url: url.href };
      });
      const competitors = (await records(db, 'competitor')).map(row => JSON.parse(row.payload));
      const observation = { provider, prompt, country, language, at: new Date(at).toISOString(), model: get('model', 100), mode: get('mode', 100) };
      await imports(db, provider, 'geo-consumer', { request: observation, raw: {answer, citations, note},
        status: answer ? 200 : 422, result: answer ? {...summarizeAnswer(answer, citations, competitors), note} : { note, valid: false } });
      return result(view, 'imported');
    }
    if (action === 'record') {
      const kind = get('kind', 20);
      if (!(recordKinds as readonly string[]).includes(kind)) throw new SearchError(400, 'invalid_record_kind');
      const id = get('id', 80, false);
      if (id && !validId(id)) throw new SearchError(400, 'invalid_record_id');
      const name = get('name', 500);
      const note = get('note', 3000, false);
      const payload: Record<string, unknown> = { name, note };
      if (kind === 'competitor') {
        const target = publicUrl('https://' + get('domain', 253));
        if (!target || target.pathname !== '/' || target.search || target.hash) throw new SearchError(400, 'invalid_domain');
        payload.domain = target.hostname.replace(/^www\./, '');
      }
      if (kind === 'keyword' || kind === 'opportunity') {
        payload.target = get('target', 2000, false) ? targetUrlFromField(get('target')) : null;
        payload.intent = get('intent', 80, false);
        payload.market = get('country', 80, false);
        payload.language = get('language', 14, false);
        payload.status = kind === 'opportunity' ? '待人工审核' : get('state', 40, false);
      }
      if (kind === 'prompt') payload.archived = data.has('archived');
      if (kind === 'schedule') {
        const target = get('target', 30);
        const interval = get('interval', 10);
        if (!['google', 'bing', 'audit', 'reports', ...aiPlatforms].includes(target) || !['daily', 'weekly', 'monthly'].includes(interval)) {
          throw new SearchError(400, 'invalid_schedule');
        }
        const ai = (aiPlatforms as readonly string[]).includes(target);
        const active = data.has('active');
        if (ai && active) {
          if (!data.has('consent')) throw new SearchError(400, 'paid_observation_confirmation_required');
          const prompt = get('prompt', 500);
          await validatePrompt(prompt);
          Object.assign(payload, readMarket(), { prompt, billingApproved:true });
        }
        await saveRecord(db, kind, 'schedule-' + target, { ...payload, target, interval, active });
      } else await saveRecord(db, kind, id || crypto.randomUUID(), payload);
      return result(view);
    }
    return new Response(null, { status: 404, headers: noStore });
  } catch (error) {
    return result(view, error instanceof SearchError ? error.code : 'operation_failed');
  }
};

function targetUrlFromField(value: string) {
  const url = fxfUrl(value);
  if (!url) throw new SearchError(400, 'invalid_fxf_url');
  return url.href;
}
