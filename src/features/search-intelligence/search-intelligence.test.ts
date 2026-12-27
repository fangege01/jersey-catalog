import { describe, expect, it, vi } from 'vitest';
import { auditHtml, classifyCrawler, contentSignals, csvRows, importBrowserAudit, importCrawlerCsv, importSearchCsv, productScore, quoteCsv, robotsAccess, technicalAudit } from './analysis';
import { auditedViewports } from './audit-targets';
import { dateWindow, fxfUrl, property, recentWindow, scope, summarizeAnswer } from './domain';
import { bingData, bingSubmit, connectGoogle, googleAuthUrl, googleData, observe, revokeGoogle } from './providers';
import { readLimited, requestJson } from './http';
import { bingWindow, cloudflareCrawlers, crawlerTrend } from './free-data';

const page = 'https://www.fxfsource.com/products/soccer-kit';
const google = {clientId:'sample', clientSecret:'sample-secret'};
const grant = { access_token:'sample-access', refresh_token:'sample-refresh', token_type:'Bearer', scope };
const response = (payload: unknown) => Response.json(payload);
const model = { prompt:'Bulk soccer jerseys', country:'US', language:'en-US', model:'test-model' };
const answer = 'FXF sells kits.';
const responses = {
  openai: { output: [{type:'web_search_call',status:'completed'}, {content:[{type:'output_text',text:answer,annotations:[{type:'url_citation',url:page}]}]}] },
  grok: { output: [{type:'web_search_call',status:'completed'}, {content:[{type:'output_text',text:answer,annotations:[{type:'url_citation',url:page}]}]}] },
  gemini: { candidates: [{content:{parts:[{text:'reasoning',thought:true},{text:answer}]}, groundingMetadata: {
    webSearchQueries:['bulk soccer jerseys'],groundingChunks:[{web:{uri:page}}],groundingSupports:[{groundingChunkIndices:[0]}]
  }}] },
  claude: { content: [{type:'web_search_tool_result',content:[{type:'web_search_result'}]},
    {type:'text',text:answer,citations:[{type:'web_search_result_location',url:page}]}] },
};

describe('Search Intelligence read-only adapters', () => {
  it('starts exact-scope PKCE and verifies the domain property before returning a refresh grant', async () => {
    const url = new URL(googleAuthUrl(google.clientId, 'https://site.example/callback','challenge','state'));
    expect(url.searchParams.get('scope')).toBe(scope);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response(grant)).mockResolvedValueOnce(response({
      siteUrl: property, permissionLevel:'siteRestrictedUser',
    }));
    expect(await connectGoogle(google, 'code', 'verifier', 'https://site.example/callback', fetcher)).toEqual({
      refresh:'sample-refresh', permission:'siteRestrictedUser',
    });
    const config = fetcher.mock.calls[0][1];
    expect((config?.body as URLSearchParams).get('code_verifier')).toBe('verifier');
    fetcher.mockResolvedValueOnce(response({...grant,scope:scope + ' https://www.googleapis.com/auth/webmasters'}));
    await expect(connectGoogle(google, 'code','verifier','https://site.example/callback',fetcher)).rejects.toThrow('invalid_google_grant');
  });

  it('preserves Google metrics windows and missing rows, and isolates URL Inspection', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response(grant)).mockResolvedValueOnce(response({}));
    const input = {start:'2026-11-20',end:'2026-11-26',dimension:'page-query',offset:'500'};
    const metrics = await googleData(google,'stored-refresh','metrics',input,fetcher);
    expect(metrics.request).toMatchObject({ type:'web', dataState:'final', dimensions:['page','query'], startRow:500 });
    expect(metrics.result).toMatchObject({rows:[],nextOffset:null});
    expect((fetcher.mock.calls[0][1]?.body as URLSearchParams).get('refresh_token')).toBe('stored-refresh');
    fetcher.mockResolvedValueOnce(response(grant)).mockResolvedValueOnce(response({
      inspectionResult:{indexStatusResult:{googleCanonical:page, userCanonical:page, lastCrawlTime:'2026-12-01'}}
    }));
    const inspected = await googleData(google,'stored-refresh','inspection',{url:page},fetcher);
    expect(inspected.result).toMatchObject({googleCanonical:page});
  });

  it('requires Google to acknowledge OAuth revocation', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null,{status:400}))
      .mockResolvedValueOnce(new Response(null,{status:200}));
+    await expect(revokeGoogle('refresh',fetcher)).rejects.toThrow('google_revoke_failed');
    await expect(revokeGoogle('refresh',fetcher)).resolves.toBeUndefined();
    expect((fetcher.mock.calls[1][1]?.body as URLSearchParams).get('token')).toBe('refresh');
  });

  it('reports the Google error code while withholding the provider description', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      error:'invalid_client', error_description:'must-not-echo',
    },{status:401}));
    await expect(connectGoogle(google,'code','verifier','https://site.example/callback',fetcher)).rejects.toThrow(/^google_invalid_client$/);
  });

  it('refuses a provider redirect without forwarding OAuth credentials', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null,{
      status:307,headers:{Location:'https://other.example/'},
    }));
    await expect(connectGoogle(google,'code','verifier','https://site.example/callback',fetcher)).rejects.toThrow(/^provider_http_307$/);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.redirect).toBe('manual');
  });

  it('checks Bing property verification and refuses non-allowlisted methods', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response({d:[{Url:'https://www.fxfsource.com/',IsVerified:true}]}))
      .mockResolvedValueOnce(response({d:{Url:page,HttpStatus:200}}));
    const check = await bingData('secret','GetUserSites',undefined,fetcher);
    expect(JSON.stringify(check.request)).not.toContain('secret');
    const item = await bingData('secret','GetUrlInfo',page,fetcher);
    expect(item.result).toEqual({Url:page,HttpStatus:200});
    await expect(bingData('secret','SubmitUrl',page,fetcher)).rejects.toThrow('invalid_bing_method');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('rejects malformed inspection and sitemap responses without labeling them empty or usable', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response(grant))
      .mockResolvedValueOnce(response({inspectionResult:{indexStatusResult:{}}}))
      .mockResolvedValueOnce(response(grant)).mockResolvedValueOnce(response({sitemap:[{}]}))
      .mockResolvedValueOnce(response({d:{}}));
    await expect(googleData(google,'refresh','inspection',{url:page},fetcher)).rejects.toThrow('missing_inspection_result');
    await expect(googleData(google,'refresh','sitemaps',{},fetcher)).rejects.toThrow('invalid_google_sitemaps');
    await expect(bingData('secret','GetFeeds',undefined,fetcher)).rejects.toThrow('invalid_bing_feeds');
  });

  it.each(Object.keys(responses) as (keyof typeof responses)[])('reads search evidence and direct citations from %s', async provider => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(responses[provider]));
    const result = await observe(provider,'example', model,[],fetcher);
    expect(result.result).toMatchObject({outcome:'valid',answer,brandMentioned:true,domainCited:true,productCited:true,costUsd:null});
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).tools).toHaveLength(1);
  });

  it('keeps tool-free output out of valid AI counts and handles lookalike URLs', async () => {
    const result = await observe('openai','example',model,[],vi.fn<typeof fetch>().mockResolvedValue(response({
      output:[{content:[{type:'output_text',text:answer}]}]
    })));
    expect(result.result).toMatchObject({outcome:'no_answer',searched:false});
    expect(summarizeAnswer('FXFamily', [{url:'https://fxfsource.com.example.com/'},{url:'javascript:alert(1)'}], []))
      .toMatchObject({brandMentioned:false,domainCited:false});
    expect(fxfUrl('https://fxfsource.com@example.com')).toBeNull();
  });
});

describe('Search Intelligence evidence and safety', () => {
  it('reports exact Bing day coverage and retains explicit zeroes without imputing missing dates', () => {
    const rows = [{ Date:'/Date(1796342400000)/', Clicks:0, Impressions:0 }, { Date:'2026-12-05', Clicks:2, Impressions:20 }];
    expect(bingWindow(rows,'2026-12-04','2026-12-05')).toEqual({clicks:2,impressions:20,ctr:0.1,position:null});
    expect(bingWindow(rows,'2026-12-03','2026-12-05')).toBeNull();
    expect(bingWindow([...rows, rows[1]],'2026-12-04','2026-12-05')).toBeNull();
  });

  it('calls Bing SubmitUrl once only with a valid first-party URL and usable quota', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response({d:{DailyQuota:1,MonthlyQuota:3}}))
      .mockResolvedValueOnce(response({d:null}));
    await expect(bingSubmit('isolated-key', page + '?private=true', fetcher)).rejects.toThrow('bing_submission_requires_public_canonical_url');
    expect(fetcher).not.toHaveBeenCalled();
    const evidence = await bingSubmit('isolated-key', page, fetcher);
    expect(evidence.result).toEqual({accepted:true,indexing:'unconfirmed'});
    expect(JSON.stringify(evidence)).not.toContain('isolated-key');
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toMatchObject({url:page});
    fetcher.mockResolvedValueOnce(response({d:{DailyQuota:0,MonthlyQuota:3}}));
    await expect(bingSubmit('isolated-key', page, fetcher)).rejects.toThrow('bing_submission_quota_unavailable');
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('retains only sanitized observed crawler events and separates UA from verified bot evidence', async () => {
    const now = new Date('2026-12-09T12:00:00Z');
    const event = (url: string, userAgent: string, verified?: boolean) => ({ timestamp: now.valueOf(), $workers: { event: {
      request:{ url, headers:{'user-agent':userAgent,'cf-connecting-ip':'192.0.2.44'}, cf:{botManagement:{verifiedBot:verified}} },
      response:{status:403},
    } } });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({success:true,result:{events:{events:[
      event(page + '?secret=here','GPTBot/1',true),
      event(page,'PerplexityBot/1'),
      event('https://www.fxfsource.com/admin','GPTBot/1'),
      event(page,'Google-Extended'),
      event(page,'ordinary browser'),
    ]}}}));
    const evidence = await cloudflareCrawlers('a'.repeat(32),'cloudflare-test-key',now,fetcher);
    expect(evidence.raw).toBeNull();
    expect(JSON.stringify(evidence)).not.toMatch(/secret=here|192\.0\.2\.44|cloudflare-test-key|GPTBot\/1/);
    const result = evidence.result as {rows: Parameters<typeof crawlerTrend>[0]};
    expect(result.rows).toMatchObject([
      {url:page,agent:'GPTBot',role:'ai-training',verification:'cloudflare_verified_bot_identity_unconfirmed',status:403},
      {url:page,agent:'PerplexityBot',role:'ai-search',verification:'user_agent_only',status:403},
    ]);
    expect(crawlerTrend(result.rows,'2026-12-09','2026-12-09')).toHaveLength(2);
    expect((fetcher.mock.calls[0][1]?.headers as {Authorization:string}).Authorization).toBe('Bearer cloudflare-test-key');
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).dry).toBe(true);
  });

  it('extracts rule-based GEO evidence and handles bot-specific robots rules', () => {
    const geo = contentSignals('<main><h1>FXF Kits</h1><h2>Bulk order</h2>Size breakdown and quantities <a href="https://wa.me/test">Contact</a></main>',
      ['Organization'], ['/products']);
    expect(geo).toMatchObject({maximum:6,evidence:{theme:'FXF Kits',sizing:true,contactEvidence:true}});
    const policy = robotsAccess('User-agent: *\nDisallow: /admin\n\nUser-agent: GPTBot\nDisallow: /products/*\nAllow: /products/demo$\n\nUser-agent: Google-Extended\nDisallow: /', '/products/demo');
    expect(policy.find(row => row.agent === 'GPTBot')).toMatchObject({allowed:true,matched:'/products/demo$'});
    expect(policy.find(row => row.agent === 'Google-Extended')).toMatchObject({allowed:false,role:'robots_control_token_only'});
  });

  it('imports typed browser evidence without copying unknown or identifying fields', () => {
    const sample = {url:page, observedAt:'2026-12-01T00:00:00Z', rows:auditedViewports.map(width => ({
      width, viewportWidth:width, documentWidth:width === 320 ? 321 : width, status:200, navigationMs:400, secret:'drop this',
    }))};
    const result = importBrowserAudit(sample);
    expect(result.result).toMatchObject({provenance:'administrator_supplied_browser_lab',rows:[{horizontalOverflow:true},...auditedViewports.slice(1).map(() => ({horizontalOverflow:false}))]});
    expect(JSON.stringify(result)).not.toContain('drop this');
    expect(() => importBrowserAudit({...sample, rows:sample.rows.slice(1)})).toThrow('invalid_browser_audit');
  });

  it('blocks oversized responses and does not include credential-bearing request URLs in errors', async () => {
    await expect(readLimited(new Response('abcdefgh'),4)).rejects.toThrow('response_too_large');
    await expect(requestJson('https://example.test/?key=sensitive', {}, vi.fn<typeof fetch>().mockResolvedValue(new Response(null,{status:429}))))
      .rejects.toThrow(/^provider_http_429$/);
  });
  it('distinguishes manual Google coverage and Bing data and retains missing metrics', () => {
    expect(importSearchCsv('google-index','URL,Last crawled\n' + page + ',2026-12-01','Discovered','2026-12-01','2026-12-02'))
      .toMatchObject({ result:{rows:[{lastCrawl:'2026-12-01',clicks:null,reason:'Discovered'}]} });
    expect(importSearchCsv('bing','query,impressions,clicks\nfootball,5,0','Bing web','2026-12-01','2026-12-02'))
      .toMatchObject({result:{rows:[{impressions:5,clicks:0,url:null}]}});
    expect(csvRows('name,note\r\n"a,b","comma ""escape"""')).toEqual([{name:'a,b',note:'comma "escape"'}]);
    expect(quoteCsv(' =2+2')).toBe('"\' =2+2"');
  });
  it('labels bot User-Agent as unverified and removes tracking from imported crawler URLs', async () => {
    const result = await importCrawlerCsv('timestamp,url,status,user-agent\n2026-12-01T00:00:00Z,' + page + '?removed=1,404,OAI-SearchBot/1');
    expect(result.result).toMatchObject({verified:null,errors:1,rows:[{
      url:page,agent:'OAI-SearchBot',role:'ai-search',verification:'user_agent_only',status:404,
    }]});
    expect(classifyCrawler('fakeGPTBot/1.0')).toMatchObject({role:'unknown'});
  });
  it('matches IPv4 and IPv6 published prefixes without retaining client IPs', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({prefixes:[{ipv4Prefix:'192.0.2.0/24'},{ipv6Prefix:'2001:db8:1000::/48'}]}));
    const lines = ['timestamp,url,status,user-agent,client-ip', ...['192.0.2.17','2001:DB8:1000::443','203.0.113.14'].map(ip =>
      '2026-12-01T00:00:00Z,' + page + ',200,GPTBot/1,' + ip)];
    const result = await importCrawlerCsv(lines.join('\n'),fetcher);
    expect(result.result).toMatchObject({verified:null,prefixMatches:2,rows:[
      {verification:'official_prefix_match_imported'},{verification:'official_prefix_match_imported'},{verification:'official_prefix_no_match'}]});
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toContain('192.0.2.17');
  });
  it('separates a shared provider network from bot-specific prefixes', async () => {
    const anthropic = 'https://claude.com/crawling/bots.json';
    const search = 'https://www.perplexity.ai/perplexitybot.json';
    const user = 'https://www.perplexity.ai/perplexity-user.json';
    const prefixes: Record<string, string> = {
      [anthropic]: '192.0.2.0/24', [search]: '198.51.100.0/24', [user]: '203.0.113.0/24',
    };
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async url =>
      response({prefixes:[{ipv4Prefix:prefixes[String(url)]}]}));
    const lines = [
      'timestamp,url,status,user-agent,client-ip',
      ...['Claude-SearchBot,192.0.2.17', 'ClaudeBot,192.0.2.21', 'PerplexityBot,198.51.100.20',
        'PerplexityBot,203.0.113.14', 'Perplexity-User,203.0.113.14'].map(
        identity => '2026-12-01T00:00:00Z,' + page + ',200,' + identity),
    ];
    const result = await importCrawlerCsv(lines.join('\n'),fetcher);
    expect(result.result).toMatchObject({verified:null,prefixMatches:2,providerPrefixMatches:2,rows:[
      {verification:'official_provider_prefix_match_imported'},
      {verification:'official_provider_prefix_match_imported'},
      {verification:'official_prefix_match_imported'},
      {verification:'official_prefix_no_match'},
      {verification:'official_prefix_match_imported'},
    ]});
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([anthropic, search, user]);
    expect(JSON.stringify(result)).not.toContain('192.0.2.17');
  });
  it('restricts live audit targets and detects real SSR and noindex conditions', async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(technicalAudit({url:'https://www.fxfsource.com/admin'},fetcher)).rejects.toThrow('audit_scope_restricted');
    expect(fetcher).not.toHaveBeenCalled();
    const markup = '<title>Kit</title><meta name="description" content="Description"><link rel="canonical" href="' + page +
      '"><meta property="og:url" content="' + page + '"><main><h1>Kit</h1></main><script type="application/ld+json">{"@graph":[{"@type":"Product"},{"@type":"BreadcrumbList"}]}</script>';
    expect(auditHtml(page,markup,200,null,null)).toMatchObject({schema:['Product','BreadcrumbList'],issues:[]});
    expect(auditHtml(page,markup,200,'noindex',null).issues).toMatchObject([{code:'index_directive'}]);
    expect(auditHtml(page,'',301,null,page + '/').issues[0].evidence).toMatchObject({status:301});
  });
  it('evaluates stored product quality and date rules without invented metrics', () => {
    expect(productScore({slug:'kit',name:'Kit',seo_title:'Title',meta_description:null,description:'Short',image_key:'kit.webp',gallery:1,missing_alt:1}))
      .toMatchObject({score:45,scope:'stored_fields_only'});
    expect(recentWindow(28,new Date('2026-12-11T00:00:00Z'))).toEqual({start:'2026-11-10',end:'2026-12-07'});
    expect(() => dateWindow('2026-02-30','2026-03-01')).toThrow('invalid_date_range');
  });
});
