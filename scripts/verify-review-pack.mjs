// Read-only. The private pack stays outside the checkout and Worker assets.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pins from '../src/features/i18n/review625.json' with { type: 'json' };
import { review } from '../src/features/i18n/segments.ts';

const pack = JSON.parse(readFileSync(process.argv[2], 'utf8'));
assert.equal(pack.format, 'fxf-offline-review-625-v1');
assert.equal(pack.nativeApproved, false);
assert.equal(pack.products.length, 10);
assert.equal(pack.patches.proposals.length, 52);
assert.equal(pack.patches.coordinated.length, 271);
const remaining = new Set(Object.keys(pins));
let changes = 0;
for (const [index, p] of pack.products.entries()) {
  assert.equal(p.versions.length, 7);
  for (const v of p.versions) {
    const key = v.locale + ':' + p.path;
    assert.ok(remaining.delete(key));
    assert.equal(v.sha256, pins[key]);
    // Verify this historical archive against its own pins, not newer release candidates.
    assert.equal(createHash('sha256').update(v.reviewedCopy).digest('hex'), pins[key]);
    const copy = JSON.parse(v.reviewedCopy);
    assert.deepEqual(copy.links, p.snapshot.links);
    const original = { ...v.original.labels };
    for (const x of [...pack.patches.proposals, ...pack.patches.coordinated]) {
      if (x.i !== index || x.c !== v.locale) continue;
      assert.equal(original[x.k], x.v ?? x.old);
      original[x.k] = x.final ?? x.value;
      changes++;
    }
    assert.deepEqual(original, v.phase624);
    for (const k of v.dictionaryOverrides) original[k] = copy.labels[k];
    assert.deepEqual(original, copy.labels);
    assert.equal(copy.meta, copy.labels[p.snapshot.meta]);
    assert.equal(copy.seo, copy.labels[p.snapshot.seo]);
    assert.equal(copy.message, copy.labels[p.snapshot.message]);
    assert.deepEqual(review(p.snapshot, v.locale, copy.labels), []);
  }
}
assert.equal(changes, 323);
assert.equal(remaining.size, 0);
console.log('70 pending copies verified, 323 changes replayed. No approval or publication.');
