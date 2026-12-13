import { bingDate, dateWindow, fxfUrl, googleDimensions, property, publicUrl, scope, SearchError, site, summarizeAnswer, type AiPlatform, type Citation } from './domain';
import { requestJson, type Fetch } from './http';

const googleApi = 'https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(property);
const tokenEndpoint = 'https://oauth2.googleapis.com/token';
const tokenErrors = new Set(['invalid_client', 'invalid_grant', 'unauthorized_client', 'invalid_scope', 'redirect_uri_mismatch']);
export type GoogleClient = { clientId: string; clientSecret: string };
type Grant = { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; token_type?: string };
const bearer = (token: string) => ({ Authorization: 'Bearer ' + token });
const jsonHeaders = { 'Content-Type': 'application/json' };

export function googleAuthUrl(clientId: string, redirect: string, challenge: string, state: string) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: redirect, response_type: 'code', scope, state,
    code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent',
  }).toString();
  return url.href;
}

async function googleGrant(client: GoogleClient, fields: Record<string, string>, fetcher: Fetch) {
  const { raw } = await requestJson(tokenEndpoint, {
    method: 'POST', body: new URLSearchParams({ client_id: client.clientId, client_secret: client.clientSecret, ...fields }),
  }, fetcher, undefined, tokenErrors);
  const grant = raw as Grant;
  if (!grant.access_token || grant.token_type?.toLowerCase() !== 'bearer'
    || (grant.scope !== undefined && grant.scope.trim() !== scope)) throw new SearchError(502, 'invalid_google_grant');
  return grant;
}

export async function connectGoogle(client: GoogleClient, code: string, verifier: string, redirect: string, fetcher: Fetch = fetch) {
  const grant = await googleGrant(client, {
    grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect,
  }, fetcher);
  if (grant.scope !== scope || !grant.refresh_token) throw new SearchError(403, 'google_readonly_refresh_grant_required');
  const { raw } = await requestJson(googleApi, { headers: bearer(grant.access_token!) }, fetcher);
  if (raw.siteUrl !== property || !['siteOwner', 'siteFullUser', 'siteRestrictedUser'].includes(raw.permissionLevel)) {
    throw new SearchError(403, 'google_property_not_available');
  }
  return { refresh: grant.refresh_token, permission: raw.permissionLevel as string };
}

export async function revokeGoogle(refresh: string, fetcher: Fetch = fetch) {
  const r = await fetcher('https://oauth2.googleapis.com/revoke', {
    method: 'POST', body: new URLSearchParams({ token: refresh }), signal: AbortSignal.timeout(12_000), redirect: 'manual',
  });
  await r.body?.cancel();
  if (!r.ok) throw new SearchError(r.status, 'google_revoke_failed');
}

export type Evidence = {
  request: Record<string, unknown>; status: number; raw: unknown; result: unknown; start?: string; end?: string;
};

export async function googleData(client: GoogleClient, refresh: string, kind: string, input: Record<string, string>, fetcher: Fetch = fetch): Promise<Evidence> {
  const grant = await googleGrant(client, { grant_type: 'refresh_token', refresh_token: refresh }, fetcher);
  const auth = bearer(grant.access_token!);
  if (kind === 'google-verification') {
    const request = { endpoint: 'sites.get', property };
    const response = await requestJson(googleApi, { headers: auth }, fetcher, request);
    const { siteUrl, permissionLevel } = response.raw ?? {};
    if (siteUrl !== property || !['siteOwner','siteFullUser','siteRestrictedUser'].includes(permissionLevel)) {
      throw new SearchError(403, 'google_property_not_available', request);
    }
    return { request, status: response.status, raw: {siteUrl, permissionLevel},
      result: {property, permission:permissionLevel, verified:true, refreshSucceeded:true, scope:grant.scope ?? null} };
  }
  if (kind === 'sitemaps') {
    const request = { endpoint: 'sitemaps', property };
    const response = await requestJson(googleApi + '/sitemaps', { headers: auth }, fetcher, request);
    const raw = response.raw;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)
      || (raw.sitemap !== undefined && (!Array.isArray(raw.sitemap)
        || raw.sitemap.some((item: {path?: unknown} | null) => typeof item?.path !== 'string')))) {
      throw new SearchError(502, 'invalid_google_sitemaps', request);
    }
    return { request, ...response, result: raw.sitemap ?? [] };
  }
  if (kind === 'inspection') {
    const url = fxfUrl(input.url);
    if (!url) throw new SearchError(400, 'invalid_fxf_url');
    const request = { siteUrl: property, inspectionUrl: url.href, languageCode: 'en' };
    const response = await requestJson('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', {
      method: 'POST', headers: { ...auth, ...jsonHeaders }, body: JSON.stringify(request),
    }, fetcher, request);
    const result = response.raw?.inspectionResult?.indexStatusResult;
    if (!result || typeof result !== 'object' || Array.isArray(result)
      || ![result.verdict,result.coverageState,result.lastCrawlTime].some(value => typeof value === 'string')) {
      throw new SearchError(502, 'missing_inspection_result', request);
    }
    return { request, ...response, result };
  }
  const { start, end } = dateWindow(input.start, input.end);
  const dimensions = googleDimensions[input.dimension as keyof typeof googleDimensions];
  if (!dimensions) throw new SearchError(400, 'invalid_dimension');
  const cursor = Number(input.offset ?? 0);
  if (!Number.isSafeInteger(cursor) || cursor < 0 || cursor > 25_000) throw new SearchError(400, 'invalid_offset');
  const request = {
    startDate: start, endDate: end, type: 'web', dataState: input.fresh === '1' ? 'all' : 'final',
    dimensions, rowLimit: 500, startRow: cursor,
  };
  const response = await requestJson(googleApi + '/searchAnalytics/query', {
    method: 'POST', headers: { ...auth, ...jsonHeaders }, body: JSON.stringify(request),
  }, fetcher, request);
  if (!response.raw || typeof response.raw !== 'object' || Array.isArray(response.raw)) {
    throw new SearchError(502, 'invalid_metrics_rows', request);
  }
  const rows = response.raw.rows === undefined ? [] : response.raw.rows;
  if (!Array.isArray(rows) || rows.some(row => !row || ![row.clicks,row.impressions,row.ctr,row.position].every(
    value => typeof value === 'number' && Number.isFinite(value) && value >= 0))) throw new SearchError(502, 'invalid_metrics_rows', request);
  return { request, ...response, start, end, result: { rows, nextOffset: rows.length === 500 && cursor < 25_000 ? cursor + 500 : null,
    aggregation: response.raw.responseAggregationType ?? null, metadata: response.raw.metadata ?? null } };
}

export const bingMethods = ['GetUserSites', 'GetRankAndTrafficStats', 'GetQueryStats', 'GetPageStats', 'GetFeeds', 'GetCrawlStats', 'GetUrlInfo', 'GetUrlSubmissionQuota'] as const;
export async function bingData(key: string, method: string, inspection: string | undefined, fetcher: Fetch = fetch): Promise<Evidence> {
  if (!(bingMethods as readonly string[]).includes(method)) throw new SearchError(400, 'invalid_bing_method');
  const url = new URL('https://ssl.bing.com/webmaster/api.svc/json/' + method);
  url.searchParams.set('apikey', key);
  if (method !== 'GetUserSites') url.searchParams.set('siteUrl', site + '/');
  if (method === 'GetUrlInfo') {
    const page = fxfUrl(inspection);
    if (!page) throw new SearchError(400, 'invalid_fxf_url');
    url.searchParams.set('url', page.href);
  }
  const request = { method, siteUrl: site + '/', ...(inspection ? { url: inspection } : {}) };
  const response = await requestJson(url.href, {}, fetcher, request);
  const raw = JSON.parse(JSON.stringify(response.raw).replaceAll(encodeURIComponent(key), '[redacted]')
    .replaceAll(JSON.stringify(key).slice(1,-1), '[redacted]'));
  const result = raw.d;
  if (result === undefined || result === null) throw new SearchError(502, 'invalid_bing_response', request);
  if (method === 'GetFeeds' && (!Array.isArray(result)
    || result.some(row => typeof row?.Url !== 'string'))) throw new SearchError(502, 'invalid_bing_feeds', request);
  if (method === 'GetUrlInfo' && (typeof result !== 'object' || Array.isArray(result)
    || typeof result.Url !== 'string')) throw new SearchError(502, 'invalid_bing_url_info', request);
  if (['GetRankAndTrafficStats','GetQueryStats','GetPageStats'].includes(method) &&
    (!Array.isArray(result) || result.some(row => !row || !bingDate(row.Date) ||
      ![row.Clicks,row.Impressions].every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0)))) {
    throw new SearchError(502,'invalid_bing_metrics_rows',request);
  }
  if (method === 'GetUserSites' && (!Array.isArray(result) || !result.some(x =>
    publicUrl(x?.Url)?.href === site + '/' && x.IsVerified === true))) {
    throw new SearchError(403, 'bing_verified_site_not_available', request);
  }
  const dates = Array.isArray(result) ? result.map(item => bingDate(item?.Date)).filter((day): day is string => day !== null).sort() : [];
  return { request, status: response.status, raw, result, start: dates[0], end: dates.at(-1) };
}

export function bingSubmissionTarget(value: unknown) {
  const page = fxfUrl(value);
  if (page?.origin !== site || page.search || page.hash
    || !/^\/(?:$|products(?:\/[a-z0-9-]+)?$|collections\/[a-z0-9-]+\/$|about$|factory$|contact$|pages\/custom$)/.test(page.pathname)) {
    throw new SearchError(400, 'bing_submission_requires_public_canonical_url');
  }
  return page.href;
}

export async function bingSubmit(key: string, value: unknown, fetcher: Fetch = fetch): Promise<Evidence> {
  const page = bingSubmissionTarget(value);
  const quota = await bingData(key, 'GetUrlSubmissionQuota', undefined, fetcher);
  const remaining = quota.result as { DailyQuota?: number; MonthlyQuota?: number };
  if (!Number.isSafeInteger(remaining?.DailyQuota) || remaining.DailyQuota! < 1
    || !Number.isSafeInteger(remaining?.MonthlyQuota) || remaining.MonthlyQuota! < 1) {
    throw new SearchError(409, 'bing_submission_quota_unavailable');
  }
  const request = { method: 'SubmitUrl', siteUrl: site + '/', url: page };
  const endpoint = new URL('https://ssl.bing.com/webmaster/api.svc/json/SubmitUrl');
  endpoint.searchParams.set('apikey', key);
  const { status, raw } = await requestJson(endpoint.href, {
    method: 'POST', headers: jsonHeaders, body: JSON.stringify({ siteUrl: request.siteUrl, url: page }),
  }, fetcher, request);
  if (!raw || !Object.hasOwn(raw, 'd') || raw.d !== null) throw new SearchError(502, 'bing_submission_receipt_unconfirmed', request);
  return { request, status, raw: null, result: { accepted: true, indexing: 'unconfirmed' } };
}

type ObservationInput = { prompt: string; country: string; language: string; model: string };
type Competitor = { name: string; domain: string };

export async function observe(provider: AiPlatform, key: string, input: ObservationInput, competitors: Competitor[], fetcher: Fetch = fetch): Promise<Evidence> {
  if (!/^[a-zA-Z0-9_.-]{1,100}$/.test(input.model)) throw new SearchError(400, 'invalid_model');
  const request = { ...input, kind: 'api', searchMode: 'web_search' };
  const message = 'Answer in ' + input.language + ' for a buyer in ' + input.country + '. Use live web search and cite the sources you use.\n\n' + input.prompt;
  let url: string;
  let headers: HeadersInit;
  let body: object;
  if (provider === 'gemini') {
    url = 'https://generativelanguage.googleapis.com/v1beta/models/' + input.model + ':generateContent';
    headers = { 'x-goog-api-key': key };
    body = { contents: [{ parts: [{ text: message }] }], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: 1200 } };
  } else if (provider === 'claude') {
    url = 'https://api.anthropic.com/v1/messages';
    headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
    body = { model: input.model, max_tokens: 1200, messages: [{ role: 'user', content: message }],
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 1 }] };
  } else {
    url = provider === 'openai' ? 'https://api.openai.com/v1/responses' : 'https://api.x.ai/v1/responses';
    headers = bearer(key);
    const tool = provider === 'openai' ? { type: 'web_search', user_location: { type: 'approximate', country: input.country } } : { type: 'web_search' };
    body = { model: input.model, input: message, tools: [tool], max_output_tokens: 1200, store: false };
  }
  const response = await requestJson(url, { method: 'POST', headers: { ...headers, ...jsonHeaders }, body: JSON.stringify(body) }, fetcher, request);
  const parsed = answerEvidence(provider, response.raw);
  const usable = parsed.searched && parsed.answer.trim().length > 0;
  return { request, ...response, result: { observation: 'api', outcome: usable ? 'valid' : 'no_answer',
    searched: parsed.searched, usage: parsed.usage, costUsd: null, market: input.country, language: input.language,
    prompt: input.prompt, model: input.model,
    ...summarizeAnswer(parsed.answer, usable ? parsed.citations : [], competitors),
  } };
}

type ResponseBlock = {
  type?: string; name?: string; text?: string; url?: string; status?: string;
  start_index?: number; end_index?: number; annotations?: ResponseBlock[]; citations?: ResponseBlock[];
  content?: ResponseBlock[] | { type?: string };
};
type GeminiCandidate = {
  content?: { parts?: { text?: string; thought?: boolean }[] };
  groundingMetadata?: { webSearchQueries?: string[]; groundingChunks?: { web?: { uri?: string } }[];
    groundingSupports?: { groundingChunkIndices?: number[]; segment?: { startIndex?: number; endIndex?: number } }[] };
};
type AnswerResponse = { candidates?: GeminiCandidate[]; content?: ResponseBlock[]; output?: ResponseBlock[]; usage?: unknown; usageMetadata?: unknown };
function annotation(block: ResponseBlock): Citation[] {
  return block.url ? [{ url: block.url, start: block.start_index, end: block.end_index }] : [];
}

export function answerEvidence(provider: AiPlatform, raw: AnswerResponse) {
  if (provider === 'gemini') {
    const candidate = raw.candidates?.[0];
    const metadata = candidate?.groundingMetadata;
    const citations = (metadata?.groundingSupports ?? []).flatMap(support => (support.groundingChunkIndices ?? []).flatMap(i => {
      const url = metadata?.groundingChunks?.[i]?.web?.uri;
      return url ? [{ url, start: support.segment?.startIndex, end: support.segment?.endIndex }] : [];
    }));
    return { answer: (candidate?.content?.parts ?? []).filter(p => !p.thought).map(p => p.text).filter(Boolean).join('\n'),
      searched: !!metadata?.webSearchQueries?.length, citations, usage: raw.usageMetadata ?? null };
  }
  if (provider === 'claude') {
    const blocks = raw.content ?? [];
    const texts = blocks.filter(b => b.type === 'text');
    return { answer: texts.map(b => b.text).filter(Boolean).join('\n'),
      searched: blocks.some(b => b.type === 'web_search_tool_result' && Array.isArray(b.content) && b.content.some(x => x.type === 'web_search_result')),
      citations: texts.flatMap(b => (b.citations ?? []).filter(c => c.type === 'web_search_result_location').flatMap(annotation)), usage: raw.usage ?? null };
  }
  const output = raw.output ?? [];
  const texts = output.flatMap(b => Array.isArray(b.content) ? b.content : []).filter(b => b.type === 'output_text');
  return { answer: texts.map(b => b.text).filter(Boolean).join('\n'),
    searched: output.some(b => b.type === 'web_search_call' && b.status === 'completed'),
    citations: texts.flatMap(b => (b.annotations ?? []).filter(c => c.type === 'url_citation').flatMap(annotation)), usage: raw.usage ?? null };
}
