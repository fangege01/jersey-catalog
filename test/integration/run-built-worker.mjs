import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Use Wrangler's Miniflare version and state layout so the CLI fixture seeds
// and the standalone HTTP runtime share the same local D1 and R2 files.
const require = createRequire(import.meta.url);
const { Miniflare } = createRequire(require.resolve('wrangler'))('miniflare');
const [state, port] = process.argv.slice(2);
if (!state || !port) throw new Error('Expected isolated state directory and test port.');
const root = resolve('dist/server');
const config = JSON.parse(readFileSync(resolve(root, 'wrangler.json'), 'utf8'));
const runtime = new Miniflare({
  host: '127.0.0.1',
  port: Number(port),
  unsafeTriggerHandlers: true, // Expose the scheduled-event test endpoint on loopback.
  modules: true,
  modulesRoot: root,
  scriptPath: resolve(root, config.main),
  compatibilityDate: config.compatibility_date,
  compatibilityFlags: config.compatibility_flags,
  assets: {
    directory: resolve(root, config.assets.directory),
    binding: config.assets.binding,
    routerConfig: { has_user_worker: true },
  },
  resourcePersistencePath: resolve(state, 'v3'),
  d1Databases: Object.fromEntries(config.d1_databases.map((db) => [db.binding, db.preview_database_id || db.database_id])),
  r2Buckets: Object.fromEntries(config.r2_buckets.map((bucket) => [bucket.binding, bucket.bucket_name])),
  kvNamespaces: ['SESSION'],
  ratelimits: Object.fromEntries(config.ratelimits.map(({ name, namespace_id, simple }) => [name, { namespace_id, simple }])),
  bindings: { ...config.vars, AUTH_SECRET: 'integration-auth-secret', CANONICAL_ORIGIN: 'https://canonical.example' },
});
const stop = () => void runtime.dispose().finally(() => process.exit());
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
console.log('Direct Miniflare ready:', (await runtime.ready).origin);
setInterval(() => {}, 60_000);
