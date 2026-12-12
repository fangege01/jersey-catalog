import assert from 'node:assert/strict';
import { appendFile, readFile, writeFile } from 'node:fs/promises';

const allowedFields = {
  products: ['description', 'meta_description', 'seo_title'],
  product_images: ['alt'],
};
const inventoryKey = { products: 'products', product_images: 'gallery' };
const label = (row) => row.table + '#' + row.identity.id;
const matches = (record, identity) => Object.entries(identity).every(([key, value]) => record[key] === value);
const matchesValues = (record, row, side) => Object.entries(row.fields).every(([key, value]) => record[key] === value[side]);
const column = (name) => {
  assert.match(name, /^[a-z_][a-z0-9_]*$/);
  return '"' + name + '"';
};
function literal(value) {
  if (value === null) return 'NULL';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  assert.equal(typeof value, 'string');
  assert.ok(!value.includes('\0'), 'SQL values must not contain embedded NUL characters');
  return "'" + value.replaceAll("'", "''") + "'";
}
const where = (entries) => entries.map(([key, value]) => column(key) + ' IS ' + literal(value)).join(' AND ');

export function validateWriteReceipt(receipt, row, side) {
  assert.equal(receipt?.success, true);
  assert.ok(Array.isArray(receipt.results), 'Missing RETURNING result for ' + label(row));
  assert.equal(receipt.results.length, 1, 'Expected one RETURNING row for ' + label(row));
  const approved = Object.fromEntries(Object.entries(row.fields).map(([key, value]) => [key, value[side]]));
  assert.deepEqual(receipt.results[0], { id: row.identity.id, ...approved }, 'Unexpected RETURNING row for ' + label(row));
  // D1 also counts changes from FTS maintenance. Keep the count in the journal for diagnostics.
}

export function createSeoWritePlan(backup, approvedChanges) {
  const expected = structuredClone(backup);
  const sourceFor = (snapshot, row) => snapshot[inventoryKey[row.table]].find(record => matches(record, row.identity));
  const byLabel = new Map();
  for (const row of approvedChanges) {
    assert.ok(Object.hasOwn(allowedFields, row.table));
    assert.ok(Number.isSafeInteger(row.identity.id) && row.identity.id > 0);
    const identityKeys = row.table === 'products' ? ['id', 'public_id', 'slug'] : ['id', 'product_id', 'public_id', 'image_key', 'position'];
    assert.ok(identityKeys.every(key => Object.hasOwn(row.identity, key)), 'Incomplete stable identity: ' + label(row));
    assert.equal(row.table === 'product_images', Boolean(row.owner));
    if (row.owner) {
      assert.equal(row.owner.id, row.identity.product_id);
      assert.ok(['id', 'public_id', 'slug'].every(key => Object.hasOwn(row.owner, key)));
      assert.ok(backup.products.some(product => matches(product, row.owner)));
    }
    const record = sourceFor(expected, row);
    assert.ok(record, 'Record missing from baseline: ' + label(row));
    const fields = Object.entries(row.fields);
    assert.ok(fields.length && fields.every(([key]) => allowedFields[row.table].includes(key)));
    assert.ok(!byLabel.has(label(row)), 'Repeated update: ' + label(row));
    byLabel.set(label(row), row);
    for (const [key, value] of fields) {
      assert.equal(value.old, record[key], 'Old value differs from baseline: ' + label(row) + '.' + key);
      assert.ok(value.new === null || typeof value.new === 'string');
      assert.notEqual(value.new, value.old);
      record[key] = value.new;
    }
  }
  const ids = backup.products.map(row => literal(row.public_id)).join(',');
  assert.ok(ids);
  const query = 'public_id IN (' + ids + ')';
  const snapshots = [
    ['products', 'SELECT * FROM products WHERE ' + query + ' ORDER BY id'],
    ['gallery', 'SELECT i.* FROM product_images i JOIN products p ON p.id=i.product_id WHERE p.' + query + ' ORDER BY i.product_id,i.position,i.id'],
    ['variants', 'SELECT v.* FROM product_variants v JOIN products p ON p.id=v.product_id WHERE p.' + query + ' ORDER BY v.product_id,v.id'],
    ['categories', 'SELECT pc.product_id,pc.category_id FROM product_categories pc JOIN products p ON p.id=pc.product_id WHERE p.' + query + ' ORDER BY pc.product_id,pc.category_id'],
  ];
  async function snapshot(execute) {
    const rows = {};
    for (const [key, sql] of snapshots) {
      const receipt = await execute(sql);
      assert.equal(receipt.success, true);
      assert.ok(Array.isArray(receipt.results));
      rows[key] = receipt.results;
    }
    return rows;
  }
  function statement(row, side) {
    const current = side === 'new' ? 'old' : 'new';
    const fields = Object.entries(row.fields);
    const guards = side === 'new'
      ? Object.entries(sourceFor(backup, row))
      : [...Object.entries(row.identity), ...fields.map(([key, value]) => [key, value[current]])];
    const ownerGuard = row.owner ? ' AND EXISTS (SELECT 1 FROM products WHERE ' + where(Object.entries(row.owner)) + ')' : '';
    return 'UPDATE ' + column(row.table) + ' SET ' +
      fields.map(([key, value]) => column(key) + ' = ' + literal(value[side])).join(', ') +
      ' WHERE ' + where(guards) + ownerGuard + ' RETURNING id, ' + fields.map(([key]) => column(key)).join(', ');
  }
  async function apply(execute, { journalPath, planId, saveSnapshot }) {
    await writeFile(journalPath, JSON.stringify({ action: 'plan', planId }) + '\n', { flag: 'wx' });
    const log = (entry) => appendFile(journalPath, JSON.stringify({ utc: new Date().toISOString(), ...entry }) + '\n');
    try {
      const before = await snapshot(execute);
      await saveSnapshot('before', before);
      assert.deepEqual(before, backup, 'Pre-write snapshot drift');
      for (const row of approvedChanges) {
        await log({ action: 'write_start', row: label(row), fields: Object.keys(row.fields) });
        const receipt = await execute(statement(row, 'new'));
        validateWriteReceipt(receipt, row, 'new');
        await log({ action: 'write_verified', row: label(row), changes: receipt.meta?.changes });
      }
      const after = await snapshot(execute);
      await saveSnapshot('after', after);
      assert.deepEqual(after, expected, 'Post-write snapshot differs from the approved state');
      await log({ action: 'snapshot_verified' });
    } catch (error) {
      await log({ action: 'stopped', error: error.message.split('\n')[0] });
      throw error;
    }
  }
  async function rollback(execute, { journalPath, planId, saveSnapshot }) {
    const [head, ...events] = (await readFile(journalPath, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(head, { action: 'plan', planId }, 'Journal belongs to a different plan');
    const log = (entry) => appendFile(journalPath, JSON.stringify({ utc: new Date().toISOString(), ...entry }) + '\n');
    const attempted = new Set(events.filter(event => event.action === 'write_start').map(event => event.row));
    assert.ok([...attempted].every(key => byLabel.has(key)), 'Journal has unapproved rows');
    const before = await snapshot(execute);
    await saveSnapshot('before-rollback', before);
    const skipped = [];
    for (const row of [...approvedChanges].reverse()) {
      if (!attempted.has(label(row))) continue;
      const record = sourceFor(before, row);
      if (record && matchesValues(record, row, 'old')) continue;
      if (!record || !matchesValues(record, row, 'new')) {
        skipped.push(label(row));
        await log({ action: 'rollback_skipped_drift', row: label(row) });
        continue;
      }
      await log({ action: 'rollback_start', row: label(row) });
      const receipt = await execute(statement(row, 'old'));
      validateWriteReceipt(receipt, row, 'old');
      await log({ action: 'rollback_verified', row: label(row), changes: receipt.meta?.changes });
    }
    const after = await snapshot(execute);
    await saveSnapshot('after-rollback', after);
    assert.deepEqual(skipped, [], 'Rollback stopped short of overwriting externally changed fields');
    assert.deepEqual(after, backup, 'Rollback did not restore the complete baseline');
    await log({ action: 'rollback_verified_snapshot' });
  }
  return { snapshot, apply, rollback };
}
