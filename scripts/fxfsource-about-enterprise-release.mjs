import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, GITHUB_STEP_SUMMARY: summary } = process.env;
const worker = 'jersey-catalog';
const origin = 'https://www.fxfsource.com';
const database = 'b247a985-af8f-4d7e-b2ac-9c4d2818a116';
const tag = 'git-1e569c20efd1';
const artifact = 'dist/server/wrangler.json';
const releaseConfig = 'dist/server/fxfsource-about-enterprise.json';
assert.equal(account, '1f7fda319f11e4b620008f39554d0279');
assert.ok(token, 'Production CI token is missing');
assert.equal(process.env.GITHUB_REF, 'refs/heads/release/fxfsource-about-enterprise-polish');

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
async function setPreviews(enabled) {
  await api(subdomainPath, { enabled: subdomain.enabled, previews_enabled: enabled });
  for (const wait of [0, 1_000, 2_000, 4_000, 8_000, 12_000]) {
    if (wait) await delay(wait);
    const current = await api(subdomainPath);
    assert.equal(current.enabled, subdomain.enabled, 'The workers.dev entry changed unexpectedly');
    if (current.previews_enabled === enabled) return current;
  }
  throw new Error('Production Version URLs setting did not converge');
}

try {
  const verifiedSubdomain = subdomain.previews_enabled ? await setPreviews(false) : subdomain;
  assert.equal(await liveVersion(), previous, 'Production changed while preparing the version');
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

  const checkPaths = ['/', '/factory', '/zh/factory', '/about', '/zh/about', '/contact', '/products', '/sitemap.xml', ...products.map(item => '/products/' + encodeURIComponent(item.slug))];
  try {
    deploy(candidate);
    for (let attempt = 0; ; attempt++) {
      try {
        assert.equal(await liveVersion(), candidate);
        assert.deepEqual(await api(subdomainPath), verifiedSubdomain);
        for (const path of checkPaths) {
          const url = new URL(path, origin);
          if (path === '/' || path.endsWith('/factory') || path.endsWith('/about')) url.searchParams.set('fxf-release', tag);
          const response = await fetch(url, { signal: AbortSignal.timeout(18_000), cache: 'no-store' });
          assert.equal(response.status, 200, path);
          assert.equal(new URL(response.url).origin, origin);
          if (path === '/') {
            const html = await response.text();
            const section = marker => html.match(new RegExp('<section[^>]*' + marker + '[\\s\\S]*?<\\/section>'))?.[0] ?? '';
            const paths = section('id="order-options"');
            assert.equal((paths.match(/<article\b/g) ?? []).length, 2, 'Expected two buying paths');
            assert.match(paths, /href="\/products"/);
            assert.match(paths, /href="\/contact#contact-inquiry"/);
            const team = section('id="team-order"');
            assert.equal((team.match(/<li\b/g) ?? []).length, 3, 'Expected three team order requirements');
            assert.match(team, /href="https:\/\/wa\.me\/\d+/);
            const steps = section('id="how-to-order"');
            assert.equal((steps.match(/<li\b/g) ?? []).length, 4, 'Expected four order steps');
            const supply = section('id="supply-quality"');
            assert.match(supply, /class="supply-details"/);
            assert.match(supply, /href="\/factory"/);
            assert.doesNotMatch(supply, /class="button"/);
            note('Homepage supply showcases the old-site layout alongside the existing Team Order and How to Order modules.');
          } else if (path.endsWith('/factory')) {
            const html = await response.text();
            assert.match(html, /class="hero-panel(?: has-supply-photo)?"/);
            assert.match(html, /class="process-grid"/);
            assert.match(html, /id="warehouse"/);
            assert.doesNotMatch(html, /class="supply-layout/);
            if (path === '/factory') assert.match(html, /rel="canonical"[^>]+href="https:\/\/www\.fxfsource\.com\/factory\/?"/);
            else assert.match(html, /name="robots"[^>]+content="noindex/);
            note(path + ' uses the restored detail layout.');
          } else if (path.endsWith('/about')) {
            const html = await response.text();
            const order = ['about-banner', 'about-company', 'about-highlights', 'factory-showcase',
              'about-partnership', 'about-audience', 'about-closing'];
            const indices = order.map(id => html.indexOf('id="' + id + '"'));
            assert.ok(indices.every((index, pos) => index >= 0 && (pos === 0 || index > indices[pos - 1])), path + ' module order');
            assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
            const cards = name => html.match(new RegExp('<section[^>]+aria-labelledby="' + name + '"[^>]*>[\\s\\S]*?<\\/section>'))?.[0] ?? '';
            assert.equal((cards('about-audience').match(/<h3\b/g) ?? []).length, 3);
            assert.equal((cards('about-partnership').match(/<h3\b/g) ?? []).length, 6);
            for (const slot of ['factory', 'documents', 'customize']) assert.match(html, new RegExp('data-factory-slot="' + slot + '"'));
            const media = await query("SELECT m.image_key FROM storefront_showcase_items s JOIN media m ON m.id = s.image_id WHERE s.section='factory' AND s.visible=1");
            for (const { image_key: key } of media) assert.ok(html.includes(key) || html.includes(encodeURIComponent(key)), path + ' existing media key');
            assert.match(html, /href="https:\/\/wa\.me\/\d+/);
            if (path === '/about') {
              assert.match(html, /<html[^>]+lang="en"/);
              assert.match(html, /rel="canonical"[^>]+href="https:\/\/www\.fxfsource\.com\/about\/?"/);
            } else {
              assert.match(html, /<html[^>]+lang="zh-CN"/i);
              assert.match(html, /name="robots"[^>]+content="noindex/);
            }
            note(path + ' serves the new ordered About Us layout with the existing referenced production images.');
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
} finally {
  if (subdomain.previews_enabled) {
    const current = await api(subdomainPath);
    if (!current.previews_enabled) await setPreviews(true);
    assert.equal((await api(subdomainPath)).enabled, subdomain.enabled);
    note('Previous production Version URLs setting restored.');
  }
}
