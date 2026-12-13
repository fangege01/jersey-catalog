import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { setSecret } from '../../../../features/secrets/store';
import { aiPlatforms, dateWindow, fxfUrl, googleDimensions, platforms, publicUrl, recordKinds, SearchError, site, starterPrompts, stringField, summarizeAnswer, type Platform } from '../../../../features/search-intelligence/domain';
import { connection, connectionSecret, disconnect, enqueue, getEvidence, imports, records, saveRecord, storeConnection } from '../../../../features/search-intelligence/db';
import { competitorSnapshot, importBrowserAudit, importCrawlerCsv, importSearchCsv, quoteCsv } from '../../../../features/search-intelligence/analysis';
import { redactSearchExport, searchEvidenceCsv } from '../../../../features/search-intelligence/export';
import { readLimited } from '../../../../features/search-intelligence/http';
import { bingData, bingMethods, bingSubmissionTarget, connectGoogle, googleAuthUrl, revokeGoogle } from '../../../../features/search-intelligence/providers';
import { googleClient, processJob, queueGoogleIncrement, queueGoogleWindow } from '../../../../features/search-intelligence/jobs';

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
      const property = 'sc-domain:fxfsource.com';
      const generation = await storeConnection(env.DB, env.SECRETS_KEK, 'google', grant.refresh, { property, permission: grant.permission });
      await imports(env.DB,'google','google-authorization',{request:{endpoint:'sites.get',credentialGeneration:generation},
        status:200,raw:null,result:{property,permission:grant.permission,verified:true}});
      return result('connections', 'google_connected');
    } catch (error) {
      return result('connections', error instanceof SearchError ? error.code : 'oauth_failed');
    }
  }
  const id = url.searchParams.get('id') ?? '';
  if (params.action !== 'export' || !validId(id)) return new Response(null, { status: 404, headers: noStore });
  const row = await getEvidence(env.DB, id);
  if (!row) return new Response(null, { status: 404, headers: noStore });
  const searchProvider = row.source === 'google' || row.source === 'bing';
  const safe = (value: unknown) => searchProvider ? redactSearchExport(value) : value;
  const evidenceResult = JSON.parse(row.result_json ?? 'null');
  const metadata = {
    id: row.id, source: row.source, kind: row.kind, start: row.window_start, end: row.window_end,
    request: safe(JSON.parse(row.request_json)), response: safe(JSON.parse(row.response_json ?? 'null')),
    result: safe(evidenceResult), status: row.status, recordedAt: new Date(row.recorded_at * 1000).toISOString(),
  };
  const csv = url.searchParams.get('format') === 'csv';
  const csvBody = () => {
    if (searchProvider) return searchEvidenceCsv(metadata);
    const value = evidenceResult;
    if (row.kind === 'report-snapshot' && value?.search) {
      const rows = [
        ...(value.rows ?? []).map((item: object) => ({ section: 'evidence', ...item })),
        ...value.search.map((item: Record<string,unknown>) => {
          const {metrics, ...rest} = item;
          return { section: 'search', ...rest, ...(metrics as object | null) };
        }),
        ...value.crawlerSamples.flatMap((sample: {source: string; trend: object[] | null}) => sample.trend?.length
          ? sample.trend.map(item => ({ section: 'crawler', source: sample.source, ...item }))
          : [{ section: 'crawler', source: sample.source, state: sample.trend ? 'no_matching_observations' : 'not_obtained' }]),
        ...value.findings.map((item: object) => ({ section: 'audit', ...item })),
      ] as Record<string,unknown>[];
      const columns = [...new Set(rows.flatMap(item => Object.keys(item)))];
      return [columns.map(quoteCsv), ...rows.map(row => columns.map(key => quoteCsv(row[key])))].map(line => line.join(',')).join('\r\n');
    }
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
          const generation = await storeConnection(db, env.SECRETS_KEK, provider, credential, { property: site });
          await imports(db, 'bing', 'bing-verification', { ...verified, request:{...verified.request,credentialGeneration:generation},
            raw: null, result: { property: site, verified: true } });
        } else {
          const model = get('model', 100);
          if (!/^[a-zA-Z0-9_.-]+$/.test(model)) throw new SearchError(400, 'invalid_model');
          await storeConnection(db, env.SECRETS_KEK, provider, credential, { model });
        }
      }
      return result(view);
    }
    if (action === 'process-next') return result(view, await processJob() ? 'processed' : 'no_job_available');
    if (action === 'process-paid-next') {
      if (!data.has('consent')) throw new SearchError(400, 'paid_observation_confirmation_required');
      return result(view, await processJob(undefined, true) ? 'processed' : 'no_job_available');
    }

    const slot = Math.floor(Date.now() / 900_000);
    const queue = async (provider: string, kind: string, input: Record<string, string>) => {
      if (!['local','reports','cloudflare'].includes(provider) && !(await connection(db, secretName(provider)))?.secret) throw new SearchError(409, 'provider_not_connected');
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
    if (action === 'google-verify') return queue('google','google-verification',{});
    if (action === 'bing-verify') return queue('bing','bing-verification',{});
    if (action === 'google-increment') {
      if (!(await connection(db, 'google'))?.secret) throw new SearchError(409, 'provider_not_connected');
      return result(view, await queueGoogleIncrement() ? 'queued' : 'no_new_google_window');
    }
    if (action === 'google-inspect') return queue('google', 'inspection', { url: targetUrl() });
    if (action === 'bing-sync') {
      const method = get('method', 60);
      if (method === 'GetUserSites' || !(bingMethods as readonly string[]).includes(method)) throw new SearchError(400, 'invalid_bing_method');
      return queue('bing', 'bing-api', { method, ...(method === 'GetUrlInfo' ? { url: targetUrl() } : {}) });
    }
    if (action === 'bing-performance') {
      if (!(await connection(db,'bing'))?.secret) throw new SearchError(409,'provider_not_connected');
      const window = dateWindow(get('start',10),get('end',10));
      const jobs = await Promise.all(['GetRankAndTrafficStats','GetQueryStats','GetPageStats'].map(async method => {
        const input = {method,...window};
        return enqueue(db,'bing','bing-api',input,await hashText(JSON.stringify(['bing','bing-api',input,slot])));
      }));
      return result(view,jobs.some(Boolean) ? 'queued' : 'already_queued');
    }
    if (action === 'bing-submit') {
      if (env.SEARCH_INTELLIGENCE_BING_SUBMIT !== '1') throw new SearchError(409, 'bing_submission_disabled');
      if (!data.has('confirm')) throw new SearchError(400, 'bing_submission_confirmation_required');
      if (!(await connection(db, 'bing'))?.secret) throw new SearchError(409, 'provider_not_connected');
      const pageUrl = bingSubmissionTarget(get('url'));
      const day = new Date().toISOString().slice(0,10);
      const id = await enqueue(db, 'bing', 'bing-url-submit', { url: pageUrl }, await hashText('bing-submit:' + day + ':' + pageUrl));
      if (!id) return result(view, 'bing_submission_already_attempted');
      await processJob(id.id);
      const job = await db.prepare('SELECT state,error FROM search_intelligence_jobs WHERE id=?').bind(id.id).first<{state:string;error:string|null}>();
      return result(view, job?.state === 'completed' ? 'bing_submission_accepted' : job?.error ?? 'bing_submission_receipt_unconfirmed');
    }
    if (action === 'cloudflare-crawlers') {
      if (!env.SEARCH_CLOUDFLARE_LOGS_ACCOUNT_ID || !env.SEARCH_CLOUDFLARE_LOGS_TOKEN) throw new SearchError(409, 'cloudflare_logs_not_configured');
      return queue('cloudflare', 'cloudflare-crawlers', {});
    }
    if (action === 'competitor-html') {
      const page = publicUrl(get('url', 2000));
      const saved = await records(db, 'competitor');
      if (!page || page.protocol !== 'https:' || fxfUrl(page.href) || !saved.some(row => {
        const item = JSON.parse(row.payload);
        return !item.archived && page.hostname.replace(/^www\./, '') === item.domain;
      })) throw new SearchError(400, 'unknown_competitor_domain');
      page.search = '';
      page.hash = '';
      await imports(db, 'local', 'competitor-html', competitorSnapshot(page, get('html', 66_000)));
      return result(view, 'imported');
    }
    if (action === 'audit') return queue('local', 'audit', { url: targetUrl() });
    if (action === 'browser-audit') {
      let browserData: unknown;
      try { browserData = JSON.parse(get('data', 16000)); }
      catch { throw new SearchError(400, 'invalid_browser_audit'); }
      await imports(db, 'local', 'browser-audit', importBrowserAudit(browserData));
      return result(view, 'imported');
    }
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
