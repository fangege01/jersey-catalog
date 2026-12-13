import type { EvidenceRow } from './db';
import { bingDate, validDate } from './domain';
import { bingWindow, searchMetrics } from './free-data';

export type SearchPlatform = 'google' | 'bing';
type ConnectionStatus = {config: string; configured: 0 | 1; updated_at: number; last_error: string | null};
export const searchEvidenceKinds = {
  google: ['metrics','sitemaps','inspection','google-authorization','google-verification'],
  bing: ['bing-api','bing-verification'],
};

function parse(value: string | null) {
  return JSON.parse(value ?? 'null');
}

export function searchErrorClass(status: number, code?: string) {
  if (code === 'credential_unreadable') return '凭据无法解密';
  if (code === 'google_invalid_grant' || status === 401) return '授权失效';
  if (code === 'google_invalid_client' || code === 'google_invalid_scope') return '授权配置错误';
  if (status === 403) return '访问被拒绝';
  if (status === 429) return '暂时不可用 · 限额';
  if (code === 'provider_unreachable') return '暂时不可用 · 网络';
  if (status >= 500) return '暂时不可用 · 服务或响应异常';
  return '调用失败';
}

export function observedSearch(row: EvidenceRow) {
  const request = parse(row.request_json) ?? {};
  const result = parse(row.result_json);
  const method = row.kind === 'metrics' ? 'Search Analytics'
    : request.method ?? request.endpoint ?? row.kind;
  const isPerformance = row.kind === 'metrics' || (row.kind === 'bing-api'
    && ['GetRankAndTrafficStats','GetQueryStats','GetPageStats'].includes(method));
  const rows: (Record<string,unknown> | null)[] | null = isPerformance
    ? (Array.isArray(result) ? result : Array.isArray(result?.rows) ? result.rows : null) : null;
  const metrics = rows?.flatMap(item => {
    const fromBing = row.source === 'bing';
    const keys = Array.isArray(item?.keys) ? item.keys.filter((key): key is string => typeof key === 'string')
      : typeof item?.Query === 'string' ? [item.Query] : typeof item?.Page === 'string' ? [item.Page] : [];
    const date = fromBing ? bingDate(item?.Date) : request.dimensions?.join() === 'date' ? keys[0] ?? null : null;
    const data = fromBing ? searchMetrics(item?.Clicks,item?.Impressions,item?.AvgImpressionPosition)
      : searchMetrics(item?.clicks,item?.impressions,item?.position);
    return data ? [{...data,date,keys}] : [];
  }) ?? [];
  const ok = row.status >= 200 && row.status < 300;
  const state = !ok ? searchErrorClass(row.status,request.errorCode)
    : !isPerformance ? 'API 可正常访问'
    : !rows || metrics.length !== rows.length ? '响应结构异常'
    : metrics.length ? '已取得真实搜索数据' : '接口成功，暂无记录';
  return {id:row.id,kind:row.kind,status:row.status,at:row.recorded_at,start:row.window_start,end:row.window_end,
    method,request,result,metrics,state,isPerformance,ok,verified:result?.verified === true};
}

export function searchPlatformStatus(platform: SearchPlatform, connection: ConnectionStatus | undefined, evidence: EvidenceRow[]) {
  const config = parse(connection?.config ?? null) ?? {};
  const history = evidence.filter(row => row.source === platform).map(observedSearch);
  const current = connection?.configured && config.generation
    ? history.filter(item => item.request.credentialGeneration === config.generation) : [];
  const verificationKind = platform === 'google' ? ['google-authorization','google-verification'] : ['bing-verification'];
  const verified = current.find(item => verificationKind.includes(item.kind));
  const historicalVerified = history.find(item => verificationKind.includes(item.kind) && item.verified && item.ok);
  const currentAuth = current.find(item => item.state === '授权失效' || item.ok && item.state !== '响应结构异常');
  const latest = current[0];
  const search = current.find(item => item.isPerformance);
  const historicalData = history.find(item => item.ok && item.state === '已取得真实搜索数据');
  const index = [...new Map(history.filter(item => item.kind === 'inspection' || item.method === 'GetUrlInfo')
    .map(item => [item.request.inspectionUrl ?? item.request.url, item] as const).reverse()).values()].reverse().slice(0,10);
  const sitemap = history.find(item => item.kind === 'sitemaps' || item.method === 'GetFeeds');
  const interfaces = [...new Set(history.map(item => item.method))].map(method => ({
    method, success:history.find(item => item.method === method && item.ok && item.state !== '响应结构异常'),
    failure:history.find(item => item.method === method && (!item.ok || item.state === '响应结构异常')),
    newest:history.find(item => item.method === method),
  }));
  return {configured: !!connection?.configured, config, latest, verified, historicalVerified, currentAuth, search, historicalData,interfaces,index,sitemap,
    label: !connection?.configured ? '未连接'
      : currentAuth?.state === '授权失效' ? '授权失效'
      : platform === 'bing' ? 'API Key 已保存' : 'OAuth 授权已保存'};
}

export function performanceView(platform: SearchPlatform, rows: EvidenceRow[], start: string, end: string) {
  rows = rows.filter(row => row.source === platform);
  const observed = rows.map(observedSearch).filter(item => item.isPerformance && item.ok && item.state !== '响应结构异常');
  const best = (predicate: (row: typeof observed[number]) => boolean) => observed.find(predicate);
  const total = best(row => row.method === 'Search Analytics' && row.start === start && row.end === end
    && row.request.dataState === 'final' && row.request.dimensions?.length === 0);
  const bingTotal = best(row => row.method === 'GetRankAndTrafficStats'
    && (row.request.requestedStart === start && row.request.requestedEnd === end
      || !!row.start && !!row.end && row.start <= start && row.end >= end
      || row.state === '接口成功，暂无记录' && !row.request.requestedStart && !row.request.requestedEnd));
  const latestBing = bingTotal ? rows.find(row => row.id === bingTotal.id) : null;
  const summary = total?.metrics[0] ?? (latestBing ? bingWindow(parse(latestBing.result_json),start,end) : null);
  const trend = (bingTotal?.metrics ?? best(row => row.request.dimensions?.join() === 'date'
    && !!row.start && !!row.end && row.start <= end && row.end >= start)?.metrics ?? [])
    .filter(row => row.date && validDate(row.date) && row.date >= start && row.date <= end)
    .sort((a,b) => a.date!.localeCompare(b.date!));
  const table = (bingMethod: string, dimension: string) => {
    const matching = best(row => row.method === bingMethod
      && (row.metrics.some(item => item.date && item.date >= start && item.date <= end)
        || row.state === '接口成功，暂无记录' && (!row.request.requestedStart
          || row.request.requestedStart === start && row.request.requestedEnd === end))
      || row.request.dimensions?.join() === dimension && row.start === start && row.end === end);
    return matching ? {...matching, metrics:matching.metrics.filter(item => matching.method === 'Search Analytics'
      ? matching.start === start && matching.end === end
      : !!item.date && item.date >= start && item.date <= end).slice(0,25)} : null;
  };
  return {summary,total:total ?? bingTotal,trend,queries:table('GetQueryStats','query'),pages:table('GetPageStats','page')};
}
