import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const account = '1f7fda319f11e4b620008f39554d0279';
const database = 'b247a985-af8f-4d7e-b2ac-9c4d2818a116';
const worker = 'jersey-catalog';
const origin = 'https://www.fxfsource.com';
const migration = '0063_media_library_recovery.sql';
const previousMigration = '0061_catalog_collections.sql';
const aiMigration = '0064_ai_product_workflow.sql';
const aiQueue = 'jersey-catalog-ai-products';
const aiQueueBinding = 'AI_PRODUCT_QUEUE';
const scriptPath = `/accounts/${account}/workers/scripts/${worker}`;
const databasePath = `/accounts/${account}/d1/database/${database}`;
const artifact = 'dist/server/wrangler.json';
const releaseConfig = 'dist/server/fxfsource-production.json';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const token = process.env.CLOUDFLARE_API_TOKEN;
const mode = process.argv[2];
const aiCheck = mode === 'check-ai';

assert.ok(aiCheck || mode === 'check' || mode === 'publish', 'Expected check, check-ai or publish');
assert.equal(process.env.CLOUDFLARE_ACCOUNT_ID, account, 'Wrong Cloudflare account');
assert.ok(token, 'CLOUDFLARE_API_TOKEN is missing from GitHub Secrets');
if (mode === 'publish') {
  assert.ok(['refs/heads/main', 'refs/heads/release/fxfsource-20261130'].includes(process.env.GITHUB_REF));
}

async function cloudflare(path, body) {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25_000),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    const errors = (data.errors ?? []).map(error => `${error.code}: ${error.message}`).join(', ');
    throw new Error(`Cloudflare ${response.status} for ${path}${errors ? `: ${errors}` : ''}`);
  }
  return data.result;
}

async function query(sql) {
  const [result] = await cloudflare(`${databasePath}/query`, { sql });
  assert.equal(result.success, true);
  return result.results;
}

async function baseline() {
  const [row] = await query(`SELECT
    (SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1) AS migration,
    (SELECT COUNT(*) FROM products) AS products,
    (SELECT COUNT(*) FROM products WHERE active=1) AS active,
    (SELECT COUNT(*) FROM products WHERE image_key IS NOT NULL AND image_key!='') AS covers,
    (SELECT COUNT(*) FROM categories) AS categories,
    (SELECT COUNT(*) FROM product_categories) AS links,
    (SELECT COUNT(*) FROM product_images) AS gallery,
    (SELECT COUNT(*) FROM media) AS media,
    (SELECT COALESCE(SUM(price_cents),0) FROM products) AS price_total`);
  const accepted = aiCheck ? [migration, aiMigration] : [previousMigration, migration];
  assert.ok(accepted.includes(row.migration), `Unexpected production migration history: ${row.migration}`);
  return row;
}

function note(message) {
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${message}\n\n`);
}

function wrangler(args, capture = false) {
  const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], {
    encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (capture) {
    process.stdout.write(result.stdout ?? '');
    process.stderr.write(result.stderr ?? '');
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Wrangler failed: ${args.slice(0, 3).join(' ')}`);
  return result.stdout;
}

async function check() {
  const [verification, remoteDatabase, deployments, settings, data] = await Promise.all([
    aiCheck ? null : cloudflare(`/accounts/${account}/tokens/verify`),
    cloudflare(databasePath),
    cloudflare(`${scriptPath}/deployments`),
    cloudflare(`${scriptPath}/settings`),
    baseline(),
  ]);
  if (verification) assert.equal(verification.status, 'active', 'GitHub token is not active for the production account');
  assert.equal(remoteDatabase.name, 'jersey-catalog-db');
  const previous = deployments.deployments?.[0]?.versions;
  assert.equal(previous?.length, 1, 'An existing split deployment needs manual review');
  assert.ok(uuid.test(previous[0].version_id), 'Could not identify the existing Worker version');
  note(`Current Worker version: ${previous[0].version_id}. D1 baseline: ${JSON.stringify(data)}.`);

  const config = JSON.parse(readFileSync(artifact, 'utf8'));
  assert.equal(config.account_id, account);
  assert.equal(config.name, worker);
  assert.equal(config.cache?.cross_version_cache ?? false, false);
  assert.ok(config.assets?.directory && config.main);
  assert.deepEqual(config.d1_databases.map(item => [item.binding, item.database_id]), [['DB', database]]);
  assert.deepEqual(config.r2_buckets.map(item => [item.binding, item.bucket_name]), [
    ['BUCKET', 'jersey-catalog-images'], ['FILES', 'jersey-catalog-files'],
  ]);
  const bindings = new Map(settings.bindings.map(binding => [binding.name, binding]));
  assert.equal(bindings.get('DB')?.id, database);
  for (const item of config.r2_buckets) assert.equal(bindings.get(item.binding)?.bucket_name, item.bucket_name);
  for (const item of config.kv_namespaces) {
    const binding = bindings.get(item.binding);
    const existing = binding?.namespace_id ?? binding?.id;
    assert.ok(existing, `No existing production KV namespace for ${item.binding}`);
    item.id = existing;
  }
  if (aiCheck) {
    await checkAiMigration(data);
    const [bookmark, queues] = await Promise.allSettled([
      cloudflare(`${databasePath}/time_travel/bookmark`),
      cloudflare(`/accounts/${account}/queues?name=${encodeURIComponent(aiQueue)}`),
    ]);
    const problems = [];
    if (bookmark.status === 'fulfilled' && bookmark.value.bookmark) {
      note('D1 Time Travel bookmark is available. Capture a fresh bookmark immediately before release.');
    } else {
      problems.push(bookmark.reason?.message ?? 'D1 Time Travel bookmark unavailable');
    }
    if (bindings.get('SECRETS_KEK')?.type !== 'secret_text') problems.push('SECRETS_KEK is missing');
    else note('SECRETS_KEK binding exists. Its value was not requested.');
    if (queues.status === 'rejected') {
      problems.push(queues.reason.message);
    } else {
      const queue = queues.value.find(item => item.queue_name === aiQueue);
      if (!queue) {
        problems.push(`Production queue ${aiQueue} is missing`);
      } else {
        const consumers = await cloudflare(`/accounts/${account}/queues/${queue.queue_id}/consumers`);
        if (consumers.some(consumer => consumer.type !== 'worker' || consumer.script_name !== worker)) {
          problems.push(`Unexpected consumer on ${aiQueue}`);
        }
        if (queue.settings?.delivery_paused) problems.push(`Delivery is paused on ${aiQueue}`);
        note(`Production queue ${aiQueue} exists. Consumer: ${consumers.length ? consumers.map(item => item.script_name ?? item.type).join(', ') : 'not attached; attach during release'}.`);
      }
    }
    assert.equal(problems.length, 0, problems.join('\n'));
    config.queues = {
      producers: [{ binding: aiQueueBinding, queue: aiQueue }],
      consumers: [{ queue: aiQueue, max_batch_size: 1, max_batch_timeout: 2, max_concurrency: 1, max_retries: 3, retry_delay: 30 }],
    };
  }
  const replacements = new Set([
    config.assets.binding, config.ai?.binding,
    ...(config.queues?.producers ?? []).map(item => item.binding),
    ...config.d1_databases.map(item => item.binding), ...config.r2_buckets.map(item => item.binding),
    ...config.kv_namespaces.map(item => item.binding), ...config.ratelimits.map(item => item.name),
  ]);
  for (const binding of bindings.values()) {
    assert.ok(replacements.has(binding.name) || ['plain_text', 'json', 'secret_text'].includes(binding.type),
      `Unmapped production binding: ${binding.name} (${binding.type})`);
  }
  writeFileSync(releaseConfig, JSON.stringify(config, null, 2));
  note('Cloudflare resource checks passed.');
  return { previousVersion: previous[0].version_id, data };
}

async function checkAiMigration(data) {
  const [{ migration: latest }, ...earlier] = await query('SELECT name AS migration FROM d1_migrations ORDER BY id DESC');
  assert.equal(latest, data.migration, 'Migration history changed during the preflight');
  const applied = new Set([latest, ...earlier.map(row => row.migration)]);
  const pending = readdirSync('migrations').filter(name => name.endsWith('.sql') && !applied.has(name)).sort();
  assert.deepEqual(pending, latest === aiMigration ? [] : [aiMigration], 'Unexpected pending production migrations');
  note(`Pending D1 migrations: ${pending.join(', ') || 'none'}.`);
}

async function smoke() {
  const [product] = await query("SELECT slug FROM products WHERE active=1 AND slug IS NOT NULL AND slug!='' ORDER BY id DESC LIMIT 1");
  assert.ok(product?.slug, 'No public product available for release verification');
  const routes = ['/', '/about', '/zh/about', '/products', `/products/${encodeURIComponent(product.slug)}`, '/sitemap.xml'];
  for (const path of routes) {
    const response = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(18_000), cache: 'no-store' });
    assert.equal(response.status, 200, `Production returned ${response.status} for ${path}`);
    assert.equal(new URL(response.url).hostname, new URL(origin).hostname, 'Unexpected redirect off the production host');
    if (path === '/about' || path === '/zh/about') {
      assert.match(await response.text(), /id="about-company"/, `New About page was not served at ${path}`);
    } else await response.body?.cancel();
    note(`${path} HTTP 200. CF-Ray: ${response.headers.get('cf-ray') ?? 'missing'}. Cache: ${response.headers.get('cf-cache-status') ?? 'none'}.`);
  }
}

const { previousVersion, data } = await check();
if (mode === 'publish') {
  const bookmark = await cloudflare(`${databasePath}/time_travel/bookmark`);
  assert.ok(bookmark.bookmark, 'Production D1 recovery point unavailable');
  writeFileSync(join(process.env.RUNNER_TEMP, 'fxfsource-d1-bookmark.json'), JSON.stringify(bookmark), { mode: 0o600 });
  note(`Production D1 recovery point recorded at ${new Date().toISOString()} before migration.`);
  const releaseTag = `git-${process.env.GITHUB_SHA.slice(0, 12)}`;
  const upload = wrangler(['versions', 'upload', '--config', releaseConfig, '--keep-vars', '--tag', releaseTag], true);
  const version = upload.match(/Worker Version ID:\s*([0-9a-f-]+)/i)?.[1];
  assert.ok(uuid.test(version), 'New version was uploaded but its ID could not be determined');
  if (data.migration !== migration) {
    const pending = wrangler(['d1', 'migrations', 'list', 'DB', '--remote'], true);
    const names = [...new Set(pending.match(/\b\d{4}_[a-z0-9_]+\.sql\b/g))];
    assert.deepEqual(names, [migration], 'Unexpected pending production migrations');
    wrangler(['d1', 'migrations', 'apply', 'DB', '--remote']);
  }
  assert.deepEqual(await baseline(), { ...data, migration }, 'Production counts changed during the migration');
  wrangler(['versions', 'deploy', `${version}@100%`, '--config', releaseConfig, '--yes']);
  try {
    for (let attempt = 0; ; attempt++) {
      try { await smoke(); break; }
      catch (error) {
        if (attempt === 3) throw error;
        await delay(4_000 * (attempt + 1));
      }
    }
  } catch (error) {
    note(`Smoke check failed. Restoring Worker version ${previousVersion}.`);
    wrangler(['versions', 'deploy', `${previousVersion}@100%`, '--config', releaseConfig, '--yes']);
    throw error;
  }
  note(`Production Worker version ${version} is live at ${origin}.`);
}
