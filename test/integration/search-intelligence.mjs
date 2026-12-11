import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import { hashPassword } from '../../src/features/auth/password.ts';

const mf = new Miniflare({
  host: '127.0.0.1', port: 0, modules: true, scriptPath: 'dist/server/entry.mjs', modulesRoot: 'dist/server',
  unsafeTriggerHandlers: true,
  assets: { directory: 'dist/client', binding: 'ASSETS', routerConfig: { has_user_worker: true } },
  compatibilityDate: '2026-07-20', compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['DB'], r2Buckets: ['BUCKET', 'FILES'], kvNamespaces: ['SESSION'],
  bindings: { AUTH_SECRET: randomUUID(), SECRETS_KEK: randomBytes(32).toString('base64'),
    GOOGLE_SEARCH_CLIENT_ID:'fixture', GOOGLE_SEARCH_CLIENT_SECRET:'fixture', SEARCH_INTELLIGENCE_SCHEDULE:'1',
    CANONICAL_ORIGIN:'https://search.example' },
});

try {
  const db = await mf.getD1Database('DB');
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
    assert.match(await res.text(),/搜索增长中心/u,view);
  }
  const rejectedOAuth = await get(api + 'oauth-callback?code=wrong&state=foreign',authenticated);
  assert.match(rejectedOAuth.headers.get('location'),/oauth_state_invalid/);
  const oauth = await post('oauth-start',{view:'connections'});
  const googleUrl = new URL(oauth.headers.get('location'));
  assert.equal(googleUrl.hostname,'accounts.google.com');
  assert.equal(googleUrl.searchParams.get('scope'),'https://www.googleapis.com/auth/webmasters.readonly');
  assert.match(oauth.headers.getSetCookie().join(','),/HttpOnly/i);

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
  assert.equal((await get(api + 'export?id=' + manualId,{ })).status,401);
  assert.match(await (await get(dashboard + '?view=geo',authenticated)).text(),/FXF &lt;strong/);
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
  assert.match((await post('process-next')).headers.get('location'),/notice=processed/);
  const claimed = await db.prepare("SELECT attempts,last_attempt_at,error FROM search_intelligence_jobs WHERE id='paid-waiting'").first();
  assert.equal(claimed.attempts,1);
  assert.ok(claimed.last_attempt_at > Math.floor(Date.now()/1000)-60);
  assert.equal(claimed.error,'provider_not_connected');
  console.log('Search Intelligence: 12 admin views, isolated migration, admin and CSRF, OAuth boundary, encrypted credential, authenticated evidence export, job replay and Cron idempotence.');
} finally {
  await mf.dispose();
}
