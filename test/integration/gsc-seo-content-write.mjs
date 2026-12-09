import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import { createSeoWritePlan, validateWriteReceipt } from '../../scripts/gsc-seo-content-write.mjs';

const fixturePath = process.argv[2];
function syntheticFixture() {
  const products = Array.from({ length: 9 }, (_, i) => ({
    id: i + 1, public_id: 'prod_recovery' + i, slug: 'recovery-jersey-' + i,
    name: 'Recovery Jersey ' + i, description: 'baselineanchor ' + i,
    seo_title: 'Old title ' + i, meta_description: i === 3 ? null : 'Old meta ' + i,
    price_cents: 1400 + i, wholesale_prices: '[1200,1000,900]', currency: 'usd', stock: 10,
    image_key: 'media/main-' + i + '.webp', catalog_category_id: 1, active: 1,
  }));
  const gallery = Array.from({ length: 55 }, (_, i) => ({
    id: i + 1, product_id: i % 9 + 1, public_id: 'pimg_recovery' + i, image_key: 'media/img-' + i + '.webp',
    position: Math.floor(i / 9), alt: i % 4 === 0 ? null : 'Old ALT ' + i,
  }));
  return { products, gallery, categories: products.map(({ id }) => ({ product_id: id, category_id: 1 })), variants: [] };
}
const input = fixturePath ? JSON.parse(await readFile(fixturePath, 'utf8')) : syntheticFixture();
const dir = await mkdtemp(join(tmpdir(), 'gsc-seo-recovery-'));
const mf = new Miniflare({
  host: '127.0.0.1', port: 0, modules: true, compatibilityDate: '2026-07-20',
  script: 'export default { fetch() { return new Response(null, { status: 404 }); } };',
  d1Databases: ['DB'],
});
try {
  const db = await mf.getD1Database('DB');
  const execute = (sql) => db.prepare(sql).all();
  const run = (sql, ...args) => db.prepare(sql).bind(...args).run();
  const migrations = new URL('../../migrations/', import.meta.url);
  const files = (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort();
  for (const name of files) {
    const sql = await readFile(new URL(name, migrations), 'utf8');
    await db.batch(unstable_splitSqlQuery(sql).map(statement => db.prepare(statement)));
  }
  const insert = async (table, rows) => {
    if (!rows.length) return;
    await db.batch(rows.map(row => {
      const keys = Object.keys(row);
      return db.prepare('INSERT INTO ' + table + ' (' + keys.join(',') + ') VALUES (' +
        keys.map(() => '?').join(',') + ')').bind(...Object.values(row));
    }));
  };
  const categoryIds = [...new Set(input.categories.map(r => r.category_id))];
  await insert('categories', categoryIds.map(id => ({ id, name: 'Test Category ' + id, slug: 'test-category-' + id })));
  await insert('products', input.products);
  await insert('product_images', input.gallery);
  await insert('product_variants', input.variants);
  await insert('product_categories', input.categories);
  const initial = await createSeoWritePlan(input, []).snapshot(execute);
  if (fixturePath) {
    assert.deepEqual(initial, {
      products: input.products, gallery: input.gallery, variants: input.variants, categories: input.categories,
    }, 'Migrated sandbox must preserve the complete captured fixture');
  }
  assert.equal(initial.products.length, 9);
  assert.equal(initial.gallery.length, 55);
  assert.equal(initial.categories.length, 9);

  const changes = fixturePath
    ? JSON.parse(await readFile(process.argv[3], 'utf8')).approvedChanges
    : [
      ...initial.products.map(({ id, public_id, slug, active, description, seo_title, meta_description }, i) => ({
        table: 'products', identity: { id, public_id, slug, active },
        fields: {
          description: { old: description, new: 'candidateanchor ' + i + " — buyer's note\n[link](/products/example)" },
          ...(i < 6 && { meta_description: { old: meta_description, new: 'New meta ' + i } }),
          ...(i === 0 && { seo_title: { old: seo_title, new: 'New title' } }),
        },
      })),
      ...initial.gallery.slice(0, 5).map(({ id, product_id, public_id, image_key, position, alt }) => {
        const owner = initial.products.find(product => product.id === product_id);
        return {
          table: 'product_images', identity: { id, product_id, public_id, image_key, position },
          owner: { id: owner.id, public_id: owner.public_id, slug: owner.slug },
          fields: { alt: { old: alt, new: 'New ALT ' + id } },
        };
      }),
    ];
  assert.equal(changes.length, 14);
  assert.deepEqual(changes.flatMap(row => Object.keys(row.fields)).sort(), [
    ...Array(5).fill('alt'), ...Array(9).fill('description'), ...Array(6).fill('meta_description'), 'seo_title',
  ]);
  const plan = createSeoWritePlan(initial, changes);
  const expected = structuredClone(initial);
  for (const row of changes) {
    const collection = row.table === 'products' ? expected.products : expected.gallery;
    const record = collection.find(entry => entry.id === row.identity.id);
    for (const [name, item] of Object.entries(row.fields)) record[name] = item.new;
  }
  const contexts = new Map();
  const context = (name) => {
    const saved = {};
    const settings = { journalPath: join(dir, name + '.jsonl'), planId: 'seo-field-test', saveSnapshot: async (stage, rows) => { saved[stage] = rows; } };
    contexts.set(name, saved);
    return settings;
  };
  const full = context('full');
  const receipts = [];
  await plan.apply(async (sql) => {
    const result = await execute(sql);
    if (sql.startsWith('UPDATE')) receipts.push(result.meta.changes);
    return result;
  }, full);
  assert.deepEqual(contexts.get('full').after, expected);
  assert.equal(receipts.length, 14);
  assert.ok(receipts.some(count => count > 1), 'Migration-installed FTS triggers must affect D1 metadata');
  const termCount = async (term) => (await execute("SELECT count(*) AS total FROM products_fts WHERE products_fts MATCH '" + term + "'")).results[0].total;
  if (!fixturePath) {
    assert.equal(await termCount('candidateanchor'), 9);
    assert.equal(await termCount('baselineanchor'), 0);
  }
  await run("INSERT INTO products_fts(products_fts, rank) VALUES ('integrity-check', 1)");
  let calls = 0;
  await assert.rejects(plan.apply(async (sql) => { calls++; return execute(sql); }, full), { code: 'EEXIST' });
  assert.equal(calls, 0, 'A duplicate journal must fail before D1 is touched');
  const rejectUpdates = (sql) => {
    assert.ok(!sql.startsWith('UPDATE'), 'Unexpected mutation');
    return execute(sql);
  };
  await assert.rejects(plan.apply(rejectUpdates, context('new-journal')), /snapshot drift/);
  await assert.rejects(plan.rollback(rejectUpdates, { ...full, planId: 'different-plan' }), /different plan/);
  await plan.rollback(execute, full);
  assert.deepEqual(await plan.snapshot(execute), initial);
  await plan.rollback(rejectUpdates, full);
  if (!fixturePath) {
    assert.equal(await termCount('candidateanchor'), 0);
    assert.equal(await termCount('baselineanchor'), 9);
  }
  await run("INSERT INTO products_fts(products_fts, rank) VALUES ('integrity-check', 1)");

  const first = changes[0];
  const product = initial.products.find(row => row.id === first.identity.id);
  await run('UPDATE products SET description=? WHERE id=?', 'Third-party text', product.id);
  await assert.rejects(plan.apply(rejectUpdates, context('old-drift')), /snapshot drift/);
  assert.equal((await plan.snapshot(execute)).products.find(row => row.id === product.id).description, 'Third-party text');
  await run('UPDATE products SET description=? WHERE id=?', product.description, product.id);
  const race = context('between-read-and-write');
  await assert.rejects(plan.apply(async (sql) => {
    if (sql.startsWith('UPDATE')) await run('UPDATE products SET price_cents=? WHERE id=?', product.price_cents + 1, product.id);
    return execute(sql);
  }, race), /one RETURNING row/);
  const raced = (await plan.snapshot(execute)).products.find(row => row.id === product.id);
  assert.equal(raced.description, product.description);
  assert.equal(raced.price_cents, product.price_cents + 1);
  await run('UPDATE products SET price_cents=? WHERE id=?', product.price_cents, product.id);

  let writes = 0;
  const failAt = changes.findIndex(row => row.table === 'product_images') + 1;
  const partial = context('partial');
  await assert.rejects(plan.apply(async (sql) => {
    const result = await execute(sql);
    if (sql.startsWith('UPDATE') && ++writes === failAt) throw new Error('D1 acknowledgement lost after commit');
    return result;
  }, partial), /acknowledgement lost/);
  assert.equal(writes, failAt);
  const partialSnapshot = await plan.snapshot(execute);
  for (const [i, row] of changes.entries()) {
    const collection = row.table === 'products' ? partialSnapshot.products : partialSnapshot.gallery;
    const record = collection.find(entry => entry.id === row.identity.id);
    for (const [name, item] of Object.entries(row.fields)) assert.equal(record[name], i < failAt ? item.new : item.old);
  }
  await plan.rollback(execute, partial);
  assert.deepEqual(contexts.get('partial')['after-rollback'], initial);

  const conflict = context('rollback-conflict');
  await plan.apply(execute, conflict);
  await run('UPDATE products SET description=? WHERE id=?', 'Externally changed after apply', product.id);
  await assert.rejects(plan.rollback(execute, conflict), /externally changed fields/);
  const left = contexts.get('rollback-conflict')['after-rollback'];
  const conflictExpected = structuredClone(initial);
  const conflictRecord = conflictExpected.products.find(row => row.id === product.id);
  for (const [name, item] of Object.entries(first.fields)) conflictRecord[name] = item.new;
  conflictRecord.description = 'Externally changed after apply';
  assert.deepEqual(left, conflictExpected);
  await run('UPDATE products SET description=? WHERE id=?', first.fields.description.new, product.id);
  await plan.rollback(execute, conflict);
  assert.deepEqual(await plan.snapshot(execute), initial);
  await run("INSERT INTO products_fts(products_fts, rank) VALUES ('integrity-check', 1)");

  const approvedResult = { id: first.identity.id, ...Object.fromEntries(Object.entries(first.fields).map(([key, item]) => [key, item.new])) };
  for (const bad of [[], [approvedResult, approvedResult], [{ ...approvedResult, id: -1 }], [{ ...approvedResult, description: 'wrong' }]]) {
    assert.throws(() => validateWriteReceipt({ success: true, results: bad, meta: { changes: 1 } }, first, 'new'));
  }
  validateWriteReceipt({ success: true, results: [approvedResult], meta: { changes: 5 } }, first, 'new');
  console.log(JSON.stringify({
    fixture: fixturePath ? 'approved-snapshot' : 'synthetic', migrations: files.length, products: 9, gallery: 55,
    categoryLinks: initial.categories.length, variants: initial.variants.length, fields: 21,
    forward: 'pass', exactRollback: 'pass', ftsIntegrity: 'pass', receiptChanges: [...new Set(receipts)],
    duplicateJournal: 'pass', duplicateNewJournal: 'pass', differentPlan: 'pass', oldValueDrift: 'pass',
    inFlightProtectedFieldDrift: 'pass', partialFailure: 'pass', rollbackDrift: 'pass', malformedReceipts: 'pass',
  }));
} finally {
  await mf.dispose();
  await rm(dir, { recursive: true });
}
