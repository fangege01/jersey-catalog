import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import { hashPassword } from '../../src/features/auth/password.ts';

const fixtureClientId = 'fxf-fixture.apps.googleusercontent.com';
const fixtureClientSecret = 'fixture-client-secret-' + randomUUID();
const fixtureProvider = 'export default { async fetch(request) {' +
  'const url = new URL(request.url);' +
  'if (url.origin === "https://oauth2.googleapis.com") {' +
    'const fields = await request.formData();' +
    'if (url.pathname === "/revoke") return new Response(null, {status:fields.get("token") === "fixture-refresh" ? 200 : 400});' +
    'const valid = fields.get("client_id") === ' + JSON.stringify(fixtureClientId) +
      ' && fields.get("client_secret") === ' + JSON.stringify(fixtureClientSecret) + ' && ' +
      '(fields.get("code") === "fixture-code" && fields.has("code_verifier") || fields.get("refresh_token") === "fixture-refresh");' +
    'return valid ? Response.json({access_token:"fixture-access",refresh_token:"fixture-refresh",token_type:"Bearer",scope:"https://www.googleapis.com/auth/webmasters.readonly"}) : Response.json({error:"invalid_client"},{status:401});' +
  '}' +
  'if(url.origin === "https://ssl.bing.com" && url.searchParams.get("apikey") === "fixture-bing-private") {' +
    'const method = url.pathname.split("/").at(-1);' +
    'if (method === "GetUserSites") return Response.json({d:[{Url:"https://www.fxfsource.com/",IsVerified:true}]});' +
    'if (method === "GetRankAndTrafficStats") return Response.json({d:[{Date:"2026-11-24",Clicks:0,Impressions:0},{Date:"2026-11-25",Clicks:2,Impressions:20}]});' +
    'if (method === "GetQueryStats") return Response.json({d:[{Date:"2026-11-25",Clicks:2,Impressions:20,Query:"football kit",AvgImpressionPosition:4}]});' +
    'if (method === "GetPageStats") return Response.json({d:[]});' +
    'if (method === "GetFeeds") return Response.json({d:[{Url:"https://www.fxfsource.com/sitemap.xml",Status:"Success",UrlCount:108}]});' +
    'if (method === "GetUrlInfo") return Response.json({d:{Url:url.searchParams.get("url"),HttpStatus:0, Echo:url.href}});' +
  '}' +
  'if(url.origin === "https://api.cloudflare.com" && request.headers.get("authorization") === "Bearer fixture-logs-private") {' +
    'const body = await request.json();' +
    'return Response.json({success:true,result:{events:{events:[{timestamp:body.timeframe.to,$workers:{event:{request:' +
      '{url:"https://www.fxfsource.com/products/fixture-jersey?private=123",headers:{"user-agent":"OAI-SearchBot/1.0","cf-connecting-ip":"192.0.2.42"}},response:{status:200}}}}]}}});' +
  '}' +
  'if(url.origin === "https://www.googleapis.com" && request.headers.get("authorization") === "Bearer fixture-access") {' +
    'if(url.pathname.endsWith("/searchAnalytics/query")) return Response.json({rows:[{clicks:1,impressions:2,ctr:0.5,position:3}]});' +
    'if(url.pathname.endsWith("/sitemaps")) return Response.json({sitemap:[{path:"https://www.fxfsource.com/sitemap.xml",isPending:false,errors:"0",warnings:"0"}]});' +
    'return Response.json({siteUrl:"sc-domain:fxfsource.com",permissionLevel:"siteOwner"});' +
  '}' +
  'if(url.origin === "https://searchconsole.googleapis.com" && request.headers.get("authorization") === "Bearer fixture-access") {' +
    'const body = await request.json(); return Response.json({inspectionResult:{indexStatusResult:{coverageState:"Submitted and indexed",googleCanonical:body.inspectionUrl,userCanonical:body.inspectionUrl}}});' +
  '}' +
  'return new Response(null,{status:502});' +
'} };';
const mf = new Miniflare({unsafeTriggerHandlers:true,workers:[{
  name:'search-center', outboundService:'google-fixture-provider',
  host: '127.0.0.1', port: 0, modules: true, scriptPath: 'dist/server/entry.mjs', modulesRoot: 'dist/server',
  assets: { directory: 'dist/client', binding: 'ASSETS', routerConfig: { has_user_worker: true } },
  compatibilityDate: '2026-07-20', compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['DB'], r2Buckets: ['BUCKET', 'FILES'], kvNamespaces: ['SESSION'],
  bindings: { AUTH_SECRET: randomUUID(), SECRETS_KEK: randomBytes(32).toString('base64'),
    SEARCH_INTELLIGENCE_SCHEDULE:'1',
    SEARCH_CLOUDFLARE_LOGS_ACCOUNT_ID:'a'.repeat(32), SEARCH_CLOUDFLARE_LOGS_TOKEN:'fixture-logs-private',
    CANONICAL_ORIGIN:'https://search.example' },
},{name:'google-fixture-provider',modules:true,script:fixtureProvider,compatibilityDate:'2026-07-20'}]});

try {
  const db = await mf.getD1Database('DB','search-center');
  for (const name of readdirSync('migrations').filter(name => name.endsWith('.sql')).sort()) {
    const sql = readFileSync('migrations/' + name, 'utf8');
    await db.batch(unstable_splitSqlQuery(sql).map(statement => db.prepare(statement)));
  }
  const origin = (await mf.ready).origin;
  const api = '/api/admin/search-intelligence/';
  const dashboard = '/admin/search-intelligence';
  const get = (path, headers = {}) => fetch(origin + path, { headers, redirect:'manual' });
  const send = (path, payload, headers = {}) => fetch(origin + path, {
    method:'POST', body:new URLSearchParams(payload), headers:{origin, ...headers}, redirect:'manual',
  });
  const password = randomUUID();
  await db.prepare("INSERT INTO settings (key,value) VALUES ('setup_complete','1'), ('admin_password_hash',?)").bind(await hashPassword(password)).run();
  assert.equal((await get(api + 'export?id=' + randomUUID())).status, 401);
  assert.equal((await send(api + 'product-health',{})).status, 401);
  const login = await send('/admin/login',{password});
  const cookie = login.headers.getSetCookie().find(value => value.startsWith('admin_session='))?.split(';')[0];
  assert.ok(cookie);
  const authenticated = {cookie};
  const post = (action, data = {}) => send(api + action,data,authenticated);
  assert.equal((await send(api + 'product-health',{}, { cookie, origin:'https://other.example' })).status,403);

  const tabs = ['overview','google','bing','geo','crawlers','keywords','competitors','audit','products','opportunities','reports','connections'];
  for (const view of tabs) {
    const res = await get(dashboard + '?view=' + view,authenticated);
    assert.equal(res.status,200,view);
    assert.equal(res.headers.get('cache-control'),'private, no-store',view);
    const body = await res.text();
    assert.match(body,/搜索增长中心/u,view);
    if (view === 'connections') {
      assert.match(body, /<code class="oauth-callback[^"]*"[^>]*>[^<]+\/api\/admin\/search-intelligence\/oauth-callback<\/code>/);
    }
  }
  const rejectedOAuth = await get(api + 'oauth-callback?code=wrong&state=foreign',authenticated);
  assert.match(rejectedOAuth.headers.get('location'),/oauth_state_invalid/);
  assert.match((await post('oauth-start',{view:'connections'})).headers.get('location'),/google_web_client_not_configured/);
  const clientId = fixtureClientId;
  const clientSecret = fixtureClientSecret;
  assert.equal((await send(api + 'google-client',{clientId,clientSecret})).status,401);
  assert.equal((await send(api + 'google-client',{clientId,clientSecret},{cookie,origin:'https://other.example'})).status,403);
  assert.match((await post('google-client',{clientId,clientSecret})).headers.get('location'),/google_web_client_saved/);
  const secretBlob = await db.prepare("SELECT value FROM settings WHERE key='enc:search_google_oauth_client'").first('value');
  assert.ok(secretBlob && !secretBlob.includes(clientSecret));
  const pageAfterSettings = await (await get(dashboard + '?view=connections',authenticated)).text();
  assert.ok(!pageAfterSettings.includes(clientSecret));
  assert.match(pageAfterSettings,/未连接/u);
  const oauth = await post('oauth-start',{view:'connections'});
  const googleUrl = new URL(oauth.headers.get('location'));
  assert.equal(googleUrl.hostname,'accounts.google.com');
  assert.equal(googleUrl.searchParams.get('client_id'),clientId);
  assert.equal(googleUrl.searchParams.get('scope'),'https://www.googleapis.com/auth/webmasters.readonly');
  assert.match(oauth.headers.getSetCookie().join(','),/HttpOnly/i);
  const oauthState = oauth.headers.getSetCookie().find(value => value.startsWith('fxf_search_oauth=')).split(';')[0];
  const rejected = await get(api + 'oauth-callback?'+new URLSearchParams({state:googleUrl.searchParams.get('state'),error:'access_denied'}),
    {cookie:cookie + '; ' + oauthState});
  assert.match(rejected.headers.get('location'),/google_oauth_access_denied/);
  const startAgain = await post('oauth-start',{view:'connections'});
  const freshState = new URL(startAgain.headers.get('location')).searchParams.get('state');
  const freshCookie = startAgain.headers.getSetCookie().find(value => value.startsWith('fxf_search_oauth=')).split(';')[0];
  const connected = await get(api + 'oauth-callback?'+new URLSearchParams({state:freshState,code:'fixture-code'}),
    {cookie:cookie + '; ' + freshCookie});
  assert.match(connected.headers.get('location'),/google_connected/);
  const refreshBlob = await db.prepare("SELECT secret FROM search_intelligence_connections WHERE provider='google'").first('secret');
  assert.ok(refreshBlob && !refreshBlob.includes('fixture-refresh'));
  assert.match((await post('google-client',{clientId,clientSecret})).headers.get('location'),/google_disconnect_first/);
  await post('google-metrics',{view:'google',start:'2026-11-24',end:'2026-12-07',dimension:'total'});
  await post('process-next');
  const metrics = await db.prepare("SELECT status,result_json FROM search_intelligence_evidence WHERE source='google' AND kind='metrics'").first();
  assert.equal(metrics.status,200);
  assert.equal(JSON.parse(metrics.result_json).rows[0].impressions,2);
  assert.match((await post('google-verify',{view:'google'})).headers.get('location'),/notice=queued/);
  await post('process-next');
  const googleState = await (await get(dashboard+'?view=google',authenticated)).text();
  assert.match(googleState,/网站资源已验证/);
  assert.match(googleState,/已取得真实搜索数据/);
  await post('google-inspect',{view:'google',url:'https://www.fxfsource.com/collections/national-teams/'});
  await post('process-next');
  await post('google-sitemaps',{view:'google'});
  await post('process-next');
  const googleDashboard = await (await get(dashboard+'?view=google',authenticated)).text();
  assert.match(googleDashboard,/Submitted and indexed/);
  assert.match(googleDashboard,/已处理 · 错误 0/);
  assert.match((await post('google-increment',{view:'google'})).headers.get('location'),/notice=queued/);
  assert.match((await post('google-increment',{view:'google'})).headers.get('location'),/no_new_google_window/);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM search_intelligence_jobs WHERE provider='google' AND state='pending'").first('n'),7);
  assert.match((await post('disconnect',{view:'connections',provider:'google'})).headers.get('location'),/notice=saved/);
  assert.equal(await db.prepare("SELECT secret FROM search_intelligence_connections WHERE provider='google'").first('secret'),null);

  const bingKey = 'fixture-bing-private';
  assert.match((await post('connect',{view:'connections',provider:'bing',credential:bingKey})).headers.get('location'),/notice=saved/);
  assert.ok(!(await db.prepare("SELECT secret FROM search_intelligence_connections WHERE provider='bing'").first('secret')).includes(bingKey));
  const verifyBing = async () => {
    assert.match((await post('bing-verify',{view:'bing'})).headers.get('location'),/notice=queued/);
    await post('process-next');
    assert.equal(await db.prepare(`SELECT COUNT(*) AS n FROM search_intelligence_evidence AS evidence
      JOIN search_intelligence_connections AS conn ON conn.provider='bing'
      WHERE evidence.kind='bing-verification' AND evidence.job_id IS NOT NULL AND evidence.status=200
        AND json_extract(evidence.request_json,'$.credentialGeneration')=json_extract(conn.config,'$.generation')`).first('n'),1);
  };
  await verifyBing();
  const bingRange = {view:'bing',start:'2026-11-24',end:'2026-11-25'};
  assert.match((await post('bing-performance',bingRange)).headers.get('location'),/notice=queued/);
  assert.match((await post('bing-performance',bingRange)).headers.get('location'),/already_queued/);
  for (let i = 0; i < 3; i++) await post('process-next');
  const bingDashboard = await (await get(dashboard+'?view=bing&since=2026-11-24&until=2026-11-25',authenticated)).text();
  assert.match(bingDashboard,/网站资源已验证/);
  assert.match(bingDashboard,/football kit/);
  assert.match(bingDashboard,/10\.00%/);
  assert.match(bingDashboard,/接口成功，暂无记录/);
  assert.doesNotMatch(bingDashboard,/平均排名/);
  assert.doesNotMatch(bingDashboard,/fixture-bing-private/);
  assert.match((await post('bing-submit',{view:'bing',url:'https://www.fxfsource.com/products/fixture-jersey',confirm:'on'})).headers.get('location'),/bing_submission_disabled/);
  await post('bing-sync',{view:'bing',method:'GetRankAndTrafficStats'});
  await post('process-next');
  await post('bing-sync',{view:'bing',method:'GetUrlInfo',url:'https://www.fxfsource.com/products/fixture-jersey'});
  await post('process-next');
  const inspected = await db.prepare("SELECT id FROM search_intelligence_evidence WHERE kind='bing-api' AND json_extract(request_json,'$.method')='GetUrlInfo'").first('id');
  const bingExport = await (await get(api + 'export?id=' + inspected,authenticated)).text();
  assert.equal(JSON.parse(bingExport).result.HttpStatus,0);
  assert.doesNotMatch(bingExport,/fixture-bing-private/);
  for (const [source, id] of [
    ['bing', inspected],
    ['google', await db.prepare("SELECT id FROM search_intelligence_evidence WHERE source='google' AND kind='metrics' AND status=200").first('id')],
  ]) {
    assert.ok(id, source);
    const [json, csv] = await Promise.all(['', '&format=csv'].map(format => get(api + 'export?id=' + id + format, authenticated)));
    assert.equal(json.status, 200);
    assert.equal(csv.status, 200);
    assert.equal(json.headers.get('content-disposition'), 'attachment; filename="fxf-evidence-' + id + '.json"');
    assert.equal(csv.headers.get('content-disposition'), 'attachment; filename="fxf-evidence-' + id + '.csv"');
    assert.match(json.headers.get('content-type'), /^application\/json/);
    assert.match(csv.headers.get('content-type'), /^text\/csv/);
    assert.equal(csv.headers.get('x-content-type-options'), 'nosniff');
    const [jsonBody, csvBody] = await Promise.all([json.text(), csv.text()]);
    assert.equal(JSON.parse(jsonBody).id, id);
    assert.equal(JSON.parse(jsonBody).source, source);
    assert.ok(csvBody.includes('"' + id + '","' + source + '"'));
    for (const body of [jsonBody, csvBody]) {
      assert.doesNotMatch(body, /fixture-access|fixture-refresh|fixture-bing-private/);
      assert.ok(!body.includes(fixtureClientSecret));
    }
  }
  await post('bing-sync',{view:'bing',method:'GetFeeds'});
  await post('process-next');
  const bingDetails = await (await get(dashboard+'?view=bing',authenticated)).text();
  assert.match(bingDetails,/Bing 报告的 HTTP 状态 未取得（Bing 原值 0）/);
  assert.match(bingDetails,/Success · 最近读取 未返回 · URL 数 108/);

  assert.equal((await send(api + 'cloudflare-crawlers',{})).status,401);
  assert.match((await post('cloudflare-crawlers',{view:'crawlers'})).headers.get('location'),/notice=queued/);
  assert.match((await post('cloudflare-crawlers',{view:'crawlers'})).headers.get('location'),/already_queued/);
  await post('process-next');
  const crawl = await db.prepare("SELECT id,result_json FROM search_intelligence_evidence WHERE kind='cloudflare-crawlers'").first();
  assert.equal(JSON.parse(crawl.result_json).rows[0].agent,'OAI-SearchBot');
  assert.doesNotMatch(await (await get(api + 'export?id=' + crawl.id,authenticated)).text(),/private=123|192\.0\.2\.42|fixture-logs-private|OAI-SearchBot\/1/);
  assert.match((await post('record',{view:'competitors',kind:'competitor',name:'Fixture competitor',domain:'example.test'})).headers.get('location'),/notice=saved/);
  assert.match((await post('competitor-html',{view:'competitors',url:'https://example.test/page',html:'<title>Kits</title><main><h2>Public Heading</h2></main>'})).headers.get('location'),/notice=imported/);
  const competitor = await db.prepare("SELECT response_json,result_json FROM search_intelligence_evidence WHERE kind='competitor-html'").first();
  assert.equal(competitor.response_json,'null');
  assert.deepEqual(JSON.parse(competitor.result_json).headings,['Public Heading']);

  const hiddenKey = 'testing-key-' + randomUUID();
  let res = await post('connect',{view:'connections',provider:'openai',credential:hiddenKey,model:'fixture'});
  assert.match(res.headers.get('location'),/notice=saved/);
  const stored = await db.prepare("SELECT * FROM search_intelligence_connections WHERE provider='openai'").first();
  assert.ok(stored.secret);
  assert.ok(!stored.secret.includes(hiddenKey));
  assert.doesNotMatch(await (await get(dashboard + '?view=connections',authenticated)).text(),new RegExp(hiddenKey));

  res = await post('geo-api',{view:'geo',provider:'openai',prompt:'Bulk soccer jerseys',country:'US',language:'en-US'});
  assert.match(res.headers.get('location'),/paid_observation_confirmation_required/);
  res = await post('disconnect',{view:'connections',provider:'openai'});
  assert.match(res.headers.get('location'),/notice=saved/);
  assert.equal(await db.prepare("SELECT secret FROM search_intelligence_connections WHERE provider='openai'").first('secret'),null);

  const observed = {view:'geo',provider:'openai',prompt:'Bulk soccer jerseys',country:'US',language:'en-US',
    model:'manual',mode:'web search',observedAt:'2026-12-10T12:00:00-05:00',answer:'FXF <strong> sells jerseys.',
    citations:'https://www.fxfsource.com/products/test'};
  assert.match((await post('geo-consumer',observed)).headers.get('location'),/notice=imported/);
  await post('geo-consumer',observed);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM search_intelligence_evidence WHERE kind='geo-consumer'").first('n'),1);
  const manualId = await db.prepare("SELECT id FROM search_intelligence_evidence WHERE kind='geo-consumer'").first('id');
  const exported = await (await get(api + 'export?id=' + manualId, authenticated)).json();
  assert.equal(exported.result.domainCited,true);
  assert.equal(exported.result.answer,observed.answer);
  const csvExport = await get(api + 'export?id=' + manualId + '&format=csv', authenticated);
  assert.equal(csvExport.status,200);
  assert.match(csvExport.headers.get('content-type'),/^text\/csv/);
  assert.match(await csvExport.text(), /FXF <strong> sells jerseys\./);
  assert.equal((await get(api + 'export?id=' + manualId,{ })).status,401);
  assert.match(await (await get(dashboard + '?view=geo',authenticated)).text(),/FXF &lt;strong/);
  if (process.env.FXF_BROWSER_DRIVER_MODULE) {
    const { verifySearchIntelligenceLayout } = await import('./search-intelligence-layout.mjs');
    await verifySearchIntelligenceLayout({
      browserDriver: process.env.FXF_BROWSER_DRIVER_MODULE,
      dispatch: (url, init) => mf.dispatchFetch(url, init),
      cookie, tabs, evidenceId: manualId,
    });
  }
  await db.prepare("INSERT INTO products(name,slug,price_cents,active,public_id,seo_title) VALUES('Fixture Jersey','fixture-jersey',1400,1,'prod_aaaaaaaaaaaaaaaaaaaa','Fixture SEO Title')").run();
  await db.prepare("INSERT INTO product_images(product_id,image_key,position,alt) SELECT id,'fixture.webp',0,'Blue jersey' FROM products WHERE slug='fixture-jersey'").run();
  const productsBefore = await db.prepare('SELECT * FROM products ORDER BY id').all();
  const productQueue = await post('product-health',{view:'products'});
  assert.match(productQueue.headers.get('location'),/notice=queued/);
  assert.match((await post('product-health',{view:'products'})).headers.get('location'),/already_queued/);
  await Promise.all([post('process-next'),post('process-next')]);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM search_intelligence_evidence WHERE kind='product-health'").first('n'),1);
  const productEvidence = JSON.parse(await db.prepare("SELECT result_json FROM search_intelligence_evidence WHERE kind='product-health'").first('result_json'));
  assert.ok(productEvidence.rows.some(row => row.name === 'Fixture Jersey' && row.score === 60 && row.missingAlt === 0));
  const job = await db.prepare("SELECT attempts,state FROM search_intelligence_jobs WHERE kind='product-health'").first();
  assert.deepEqual(job,{attempts:1,state:'completed'});
  assert.deepEqual((await db.prepare('SELECT * FROM products ORDER BY id').all()).results,productsBefore.results);
  const dates = {start:'2026-12-10',end:'2026-12-11'};
  await post('report',{view:'reports',...dates});
  await post('process-next');
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM search_intelligence_evidence WHERE kind='report-snapshot'").first('n'),1);
  const reportId = await db.prepare("SELECT id FROM search_intelligence_evidence WHERE kind='report-snapshot'").first('id');
  const report = await (await get(api + 'export?id=' + reportId,authenticated)).json();
  assert.ok(report.result.search.every(row => row.state === 'not_obtained' && row.metrics === null));
  assert.match(await (await get(api + 'export?id=' + reportId + '&format=csv',authenticated)).text(),/"Google"/);
  const instant = Date.now();
  await post('record',{view:'reports',kind:'schedule',name:'reports',target:'reports',interval:'daily',active:'on'});
  const cron = '/cdn-cgi/handler/scheduled?' + new URLSearchParams({ time:String(instant), cron:'*/5 * * * *' });
  assert.equal((await get(cron)).status,200);
  assert.equal((await get(cron)).status,200);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM search_intelligence_jobs WHERE dedupe_key LIKE 'report:%'").first('n'),1);
  // Scheduling time is unrelated to the time a delayed paid job consumes quota.
  await db.batch(Array.from({length:12}, (_,index) => db.prepare(`INSERT INTO search_intelligence_jobs
    (id,kind,provider,input,state,attempts,last_attempt_at,scheduled_at)
    VALUES(?,'geo-api','openai','{}','completed',1,unixepoch(),unixepoch()-172800)`).bind('paid-' + index)));
  await db.prepare(`INSERT INTO search_intelligence_jobs(id,kind,provider,input,state,scheduled_at)
    VALUES('paid-waiting','geo-api','openai','{}','pending',unixepoch()-100000)`).run();
  assert.match((await post('process-next')).headers.get('location'),/no_job_available/);
  assert.equal(await db.prepare("SELECT attempts FROM search_intelligence_jobs WHERE id='paid-waiting'").first('attempts'),0);
  await db.prepare("UPDATE search_intelligence_jobs SET last_attempt_at=unixepoch()-90000 WHERE id='paid-0'").run();
  assert.match((await post('process-next')).headers.get('location'),/no_job_available/);
  assert.match((await post('process-paid-next')).headers.get('location'),/paid_observation_confirmation_required/);
  assert.match((await post('process-paid-next',{consent:'on'})).headers.get('location'),/notice=processed/);
  const claimed = await db.prepare("SELECT attempts,last_attempt_at,error FROM search_intelligence_jobs WHERE id='paid-waiting'").first();
  assert.equal(claimed.attempts,1);
  assert.ok(claimed.last_attempt_at > Math.floor(Date.now()/1000)-60);
  assert.equal(claimed.error,'provider_not_connected');
  console.log('Search Intelligence: 12 admin views, isolated migration, admin and CSRF, OAuth boundary, encrypted credential, authenticated evidence export, job replay and Cron idempotence.');
} finally {
  await mf.dispose();
}
