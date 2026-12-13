import { describe,expect,it } from 'vitest';
import { observedSearch, performanceView, searchErrorClass, searchPlatformStatus } from './search-platform';
import type { EvidenceRow } from './db';

const connection = {configured:1 as const,config:'{"generation":"current","property":"sc-domain:fxfsource.com"}',updated_at:2,last_error:null};
const criteria = {credentialGeneration:'current',dimensions:['page'],dataState:'final'};
function evidence(kind: string, result: unknown, request: object = criteria, status = 200, source = 'google'): EvidenceRow {
  return {id:kind,kind,source,status,request_json:JSON.stringify(request),result_json:JSON.stringify(result),
    window_start:'2026-11-12',window_end:'2026-11-13',recorded_at:3};
}
const metric = {keys:['https://www.fxfsource.com/products'],clicks:1,impressions:2,position:8};

describe('search platform evidence', () => {
  it('retains legacy Google Search Analytics data separately from current resource verification', () => {
    const row = evidence('metrics',{rows:[metric]},{dimensions:['page']});
    const state = searchPlatformStatus('google',connection,[row]);
    expect(state.historicalData?.metrics).toHaveLength(1);
    expect(state.verified).toBeUndefined();
    expect(state.currentAuth).toBeUndefined();
  });
  it('only accepts a resource check from the currently stored Bing credential generation', () => {
    const prior = evidence('bing-verification',{verified:true},{credentialGeneration:'prior',method:'GetUserSites'},200,'bing');
    const current = evidence('bing-verification',{verified:true},{credentialGeneration:'current',method:'GetUserSites'},200,'bing');
    expect(searchPlatformStatus('bing',connection,[prior]).verified).toBeUndefined();
    expect(searchPlatformStatus('bing',connection,[current]).verified?.verified).toBe(true);
    expect(searchPlatformStatus('bing',connection,[current]).search).toBeUndefined();
  });
  it('separates site APIs, empty results, invalid rows and real search results', () => {
    expect(observedSearch(evidence('sitemaps',[])).state).toBe('API 可正常访问');
    expect(observedSearch(evidence('metrics',{rows:[]})).state).toBe('接口成功，暂无记录');
    expect(observedSearch(evidence('metrics',{rows:[{}]})).state).toBe('响应结构异常');
    expect(observedSearch(evidence('metrics',{rows:[metric]})).state).toBe('已取得真实搜索数据');
  });
  it('keeps historical success when credentials expire and distinguishes temporary and permission errors', () => {
    const stale = evidence('metrics',null,{...criteria,errorCode:'google_invalid_grant'},400);
    const ok = evidence('metrics',{rows:[metric]});
    const state = searchPlatformStatus('google',connection,[stale,ok]);
    expect(state.label).toBe('授权失效');
    expect(state.historicalData?.metrics).toHaveLength(1);
    expect(searchErrorClass(403)).toBe('访问被拒绝');
    expect(searchErrorClass(401,'google_invalid_client')).toBe('授权配置错误');
    expect(searchErrorClass(400,'google_invalid_grant')).toBe('授权失效');
    expect(searchErrorClass(429)).toContain('限额');
    expect(searchErrorClass(503,'provider_unreachable')).toContain('网络');
  });
  it('sums only complete Bing coverage, keeps ranking unavailable in site totals and excludes rows beyond the window', () => {
    const traffic = evidence('bing-api',[
      {Date:'2026-11-12',Clicks:1,Impressions:10},{Date:'2026-11-13',Clicks:2,Impressions:20},
    ],{method:'GetRankAndTrafficStats'},200,'bing');
    const query = evidence('bing-api',[
      {Date:'2026-11-12',Query:'kit',Clicks:1,Impressions:10,AvgImpressionPosition:5},
      {Date:'2026-11-14',Query:'excluded',Clicks:2,Impressions:20},
    ],{method:'GetQueryStats'},200,'bing');
    const view = performanceView('bing',[traffic,query],'2026-11-12','2026-11-13');
    expect(view.summary).toEqual({clicks:3,impressions:30,ctr:0.1,position:null});
    expect(view.queries?.metrics.map(row => row.keys)).toEqual([['kit']]);
    expect(performanceView('bing',[traffic],'2026-11-12','2026-11-14').summary).toBeNull();
  });
  it('keeps providers isolated even when both are in the same evidence list', () => {
    const google = evidence('metrics',{rows:[metric]},{...criteria,dimensions:[]});
    const bing = evidence('bing-api',[],{method:'GetRankAndTrafficStats'},200,'bing');
    const rows = [google,bing];
    expect(performanceView('google',rows,'2026-11-12','2026-11-13').summary?.position).toBe(8);
    const view = performanceView('bing',rows,'2026-11-12','2026-11-13');
    expect(view.summary).toBeNull();
    expect(view.total?.state).toBe('接口成功，暂无记录');
    expect(searchPlatformStatus('bing',connection,rows).historicalData).toBeUndefined();
  });
  it('shows current inspection errors without substituting historical success for the same URL', () => {
    const request = {inspectionUrl:metric.keys[0],credentialGeneration:'current'};
    const failed = evidence('inspection',null,request,403);
    const previous = evidence('inspection',{coverageState:'Submitted and indexed'},request);
    const empty = evidence('metrics',{rows:[]},criteria);
    const legacy = evidence('metrics',{rows:[metric]},{dimensions:['page']});
    const state = searchPlatformStatus('google',connection,[failed,previous,empty,legacy]);
    expect(state.index).toEqual([expect.objectContaining({state:'访问被拒绝'})]);
    expect(state.search?.state).toBe('接口成功，暂无记录');
    expect(state.historicalData?.metrics).toHaveLength(1);
  });
});
