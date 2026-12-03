import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, GITHUB_STEP_SUMMARY: summary } = process.env;
const worker = 'jersey-catalog';
const origin = 'https://www.fxfsource.com';
const database = 'b247a985-af8f-4d7e-b2ac-9c4d2818a116';
const tag = 'git-ea630b6a258d';
const artifact = 'dist/server/wrangler.json';
const releaseConfig = 'dist/server/fxfsource-batch-packages.json';
assert.equal(account, '1f7fda319f11e4b620008f39554d0279');
assert.ok(token, 'Production CI token is missing');
const migrationOnly = process.env.GITHUB_REF === 'refs/heads/release/fxfsource-batch-packages-migration';
assert.ok(migrationOnly || process.env.GITHUB_REF === 'refs/heads/release/fxfsource-batch-packages');

async function api(path, body) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(path.endsWith('/subdomain') && body ? { 'Cloudflare-Workers-Script-Api-Date': '2025-08-01' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25_000),
  });
  const data = await response.json();
  assert.ok(response.ok && data.success, `${path}: ${response.status} ${data.errors?.map(err => err.message).join(', ')}`);
  return data.result;
}

const scriptPath = `/workers/scripts/${worker}`;
const query = async sql => (await api(`/d1/database/${database}/query`, { sql }))[0].results;
const getVersion = id => api(`${scriptPath}/versions/${id}`);
async function liveVersion() {
  const { deployments } = await api(scriptPath + '/deployments');
  const versions = deployments[0]?.versions;
  assert.equal(versions?.length, 1, 'Unexpected production split deployment');
  assert.equal(versions[0].percentage, 100);
  return versions[0].version_id;
}
function note(message) {
  console.log(message);
  if (summary) appendFileSync(summary, message + '\n\n');
}
function wrangler(args) {
  const output = execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args, '--config', releaseConfig], { encoding: 'utf8' });
  process.stdout.write(output);
  return output;
}
function bindings(version) {
  const entries = Object.values(version.resources?.bindings ?? {}).filter(binding => binding.type !== 'assets');
  return entries.sort((left, right) => left.name.localeCompare(right.name));
}


const targetMigration = '0067_ai_product_history_visibility.sql';
const priorMigration = '0066_product_package_import.sql';

async function migrateHistory() {
  const config = JSON.parse(readFileSync(artifact, 'utf8'));
  assert.equal(config.account_id, account);
  assert.equal(config.name, worker);
  assert.deepEqual(config.d1_databases.map(item => [item.binding, item.database_id]), [['DB', database]]);
  const db = await api('/d1/database/' + database);
  assert.equal(db.name, 'jersey-catalog-db');
  const migrationSql = readFileSync('migrations/' + targetMigration, 'utf8').trim();
  assert.equal(migrationSql, 'ALTER TABLE ai_product_jobs ADD COLUMN history_hidden_at TEXT;');
  const history = () => query('SELECT name FROM d1_migrations ORDER BY id DESC');
  const columns = () => query('PRAGMA table_info(ai_product_jobs)');
  const baseline = () => query('SELECT ' +
    '(SELECT COUNT(*) FROM products) AS products, ' +
    '(SELECT COUNT(*) FROM products WHERE active=1) AS published, ' +
    '(SELECT COUNT(*) FROM product_images) AS images, ' +
    '(SELECT COUNT(*) FROM media) AS media, ' +
    '(SELECT COUNT(*) FROM ai_product_jobs) AS jobs, ' +
    '(SELECT COALESCE(SUM(price_cents),0) FROM products) AS base_price_cents, ' +
    '(SELECT COALESCE(SUM(COALESCE(json_extract(wholesale_prices,\'$[0]\'),0) + ' +
    'COALESCE(json_extract(wholesale_prices,\'$[1]\'),0) + COALESCE(json_extract(wholesale_prices,\'$[2]\'),0)),0) FROM products WHERE json_valid(wholesale_prices)) AS wholesale_price_cents');
  const [applied, before] = await Promise.all([history(), baseline()]);
  const latest = applied[0]?.name;
  assert.ok([priorMigration, targetMigration].includes(latest), 'Unexpected production D1 migration head');
  const names = new Set(applied.map(row => row.name));
  const pending = readdirSync('migrations').filter(name => name.endsWith('.sql') && !names.has(name)).sort();
  assert.deepEqual(pending, latest === targetMigration ? [] : [targetMigration], 'Unexpected pending production migrations');
  if (pending.length) {
    assert.ok(!(await columns()).some(column => column.name === 'history_hidden_at'), 'History column exists without a migration record');
    const bookmark = await api('/d1/database/' + database + '/time_travel/bookmark');
    assert.ok(bookmark.bookmark, 'Could not verify a D1 recovery point');
    note('Production D1 recovery point verified.');
    const output = execFileSync(process.execPath,
      ['node_modules/wrangler/bin/wrangler.js', 'd1', 'migrations', 'apply', 'DB', '--remote', '--config', artifact],
      { encoding: 'utf8' });
    process.stdout.write(output);
  }
  const [afterHistory, afterColumns, after] = await Promise.all([history(), columns(), baseline()]);
  assert.equal(afterHistory[0]?.name, targetMigration);
  const historyColumn = afterColumns.find(column => column.name === 'history_hidden_at');
  assert.equal(historyColumn?.type, 'TEXT');
  assert.equal(historyColumn?.notnull, 0);
  assert.deepEqual(before, after, 'Production product, image, job or price totals changed during migration');
  note(targetMigration + ' verified. Product, image, job and price totals are unchanged.');
}
if (migrationOnly) {
  await migrateHistory();
  process.exit(0);
}

const [previous, settings, subdomain, migrations, products] = await Promise.all([
  liveVersion(), api(scriptPath + '/settings'), api(scriptPath + '/subdomain'),
  query('SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1'),
  query("SELECT slug FROM products WHERE active=1 AND slug!='' ORDER BY id DESC LIMIT 2"),
]);
assert.equal(migrations[0]?.name, targetMigration);
assert.ok(products.length, 'No active product available for public verification');
assert.equal(typeof subdomain.enabled, 'boolean', 'Could not verify production workers.dev settings');
assert.equal(typeof subdomain.previews_enabled, 'boolean', 'Could not verify production version URL settings');
note(`Active rollback version: ${previous}. The required D1 migration is already applied.`);
const before = await getVersion(previous);
note('Current deployment tag: ' + (before.annotations?.['workers/tag'] ?? 'unavailable') + '.');
const live = new Map(settings.bindings.map(binding => [binding.name, binding]));
const config = JSON.parse(readFileSync(artifact, 'utf8'));
assert.equal(config.account_id, account);
assert.equal(config.name, worker);
assert.deepEqual(config.d1_databases.map(item => [item.binding, item.database_id]), [['DB', database]]);
assert.equal(live.get('DB')?.id, database);
assert.deepEqual(config.r2_buckets.map(item => [item.binding, item.bucket_name]), [['BUCKET','jersey-catalog-images'],['FILES','jersey-catalog-files']]);
for (const item of config.r2_buckets) assert.equal(live.get(item.binding)?.bucket_name, item.bucket_name);
for (const item of config.kv_namespaces) {
  item.id = live.get(item.binding)?.namespace_id;
  assert.ok(item.id, `No production KV binding for ${item.binding}`);
}
if (live.has('AI_PRODUCT_QUEUE')) {
  assert.equal(live.get('AI_PRODUCT_QUEUE').type, 'queue');
  config.queues.producers = [{ binding: 'AI_PRODUCT_QUEUE', queue: 'jersey-catalog-ai-products' }];
}
writeFileSync(releaseConfig, JSON.stringify(config));

const subdomainPath = scriptPath + '/subdomain';
assert.equal(await liveVersion(), previous, 'Production changed during preflight');
let verifiedSubdomain = subdomain;
if (subdomain.previews_enabled) {
  await api(subdomainPath, { enabled: subdomain.enabled, previews_enabled: false });
  for (const wait of [0, 1_000, 2_000, 4_000, 8_000, 12_000]) {
    if (wait) await delay(wait);
    verifiedSubdomain = await api(subdomainPath);
    if (verifiedSubdomain.previews_enabled === false) break;
  }
}
assert.equal(await liveVersion(), previous, 'Production changed while confirming preview configuration');
assert.equal(verifiedSubdomain.enabled, subdomain.enabled, 'Production workers.dev entry changed');
assert.equal(verifiedSubdomain.previews_enabled, false, 'Production version URLs must be disabled before staging');
note('Production version previews disabled. Existing workers.dev access preserved.');

const deploy = id => wrangler(['versions','deploy',id+'@100%','--yes']);
const upload = wrangler(['versions','upload','--keep-vars','--tag',tag]);
const candidate = upload.match(/Worker Version ID:\s*([0-9a-f-]+)/i)?.[1];
assert.match(candidate ?? '', /^[0-9a-f-]{36}$/i);
const next = await getVersion(candidate);
const oldBindings = bindings(before);
const newBindings = bindings(next);
assert.ok(isDeepStrictEqual(oldBindings, newBindings),
  'Production bindings differ. Current: ' + oldBindings.map(({name,type})=>name + ':' + type).join(', ') +
  '. Candidate: ' + newBindings.map(({name,type})=>name + ':' + type).join(', '));
assert.ok(isDeepStrictEqual(before.resources?.script_runtime, next.resources?.script_runtime), 'Worker runtime settings differ');
assert.equal(await liveVersion(), previous, 'Production changed while the new version was staged');

const checkPaths = ['/', '/about', '/zh/about', '/contact', '/products', '/sitemap.xml', ...products.map(item => '/products/' + encodeURIComponent(item.slug))];
try {
  deploy(candidate);
  for (let attempt = 0; ; attempt++) {
    try {
      assert.equal(await liveVersion(), candidate);
      assert.deepEqual(await api(subdomainPath), verifiedSubdomain);
      for (const path of checkPaths) {
        const url = new URL(path, origin);
        if (path.endsWith('/about')) url.searchParams.set('fxf-release', tag);
        const response = await fetch(url, { signal: AbortSignal.timeout(18_000), cache: 'no-store' });
        assert.equal(response.status, 200, path);
        assert.equal(new URL(response.url).origin, origin);
        if (path.endsWith('/about')) {
          const html = await response.text();
          const hero = html.match(/<section[^>]+aria-labelledby="about-company"[\s\S]*?<\/section>/)?.[0] ?? '';
          assert.match(hero, /class="about-hero-grid about-hero-grid-with-photo"/, 'The new company layout is missing');
          assert.match(hero, /<div class="about-hero-photo"[^>]*>\s*<img\b/, 'The factory photo is not displayed as a standalone image');
          assert.doesNotMatch(hero, /href="(?:\/zh)?\/factory\b|供应与质量|Supply &amp; Quality/, 'The company section still displays the factory link or caption');
          assert.match(html, /id="about-audience"/, 'Existing customer cards are missing');
          const partnership = html.match(/<section[^>]+aria-labelledby="about-partnership"[\s\S]*?<\/section>/)?.[0] ?? '';
          assert.equal([...partnership.matchAll(/<li /g)].length, 6, 'The six partnership cards are missing');
          note(path + ' serves the new company layout and unlinked factory image.');
        } else if (path.startsWith('/products/')) assert.match(await response.text(), /Unit price \(USD\)/i);
        else await response.body?.cancel();
      }
      break;
    } catch (error) {
      if (attempt === 3) throw error;
      await delay(5_000 * (attempt + 1));
    }
  }
} catch (error) {
  if (await liveVersion() === candidate) {
    deploy(previous);
    assert.equal(await liveVersion(), previous);
    note(`Public checks failed. Restored ${previous}.`);
  }
  throw error;
}
note(`Live production version ${candidate} (${tag}). HTTP 200 verified for ${checkPaths.join(', ')}. No D1 migration was run.`);
