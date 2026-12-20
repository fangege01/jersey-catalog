import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new DatabaseSync(':memory:');
for (const id of ['0043_storefront_translations', '0054_localized_product_publication']) {
  db.exec(readFileSync('migrations/' + id + '.sql', 'utf8'));
}
db.exec(
  'CREATE TABLE product_categories(product_id INTEGER,category_id INTEGER); CREATE TABLE product_images(product_id INTEGER,alt TEXT,title TEXT,caption TEXT,image_key TEXT); CREATE TABLE products(id INTEGER PRIMARY KEY, public_id TEXT UNIQUE,slug TEXT, price_cents INTEGER, description TEXT); CREATE TABLE categories(public_id TEXT); CREATE TABLE pages(public_id TEXT);',
);
db.exec(readFileSync('migrations/0071_international.sql', 'utf8'));
db.exec(readFileSync('migrations/0072_locale_executor.sql', 'utf8'));
const original = db.prepare(
  'INSERT INTO products(public_id,slug,price_cents,description) VALUES(?,?,1200,?)',
);
const copy = db.prepare(
  "INSERT INTO storefront_translations(locale,entity,public_id,title,body,publication_json) VALUES(?,'product',?,?,?,?)",
);
const state = db.prepare("INSERT INTO locale_publications VALUES(?,'product',?,?,'published')");
const page = db.prepare(
  "SELECT path FROM locale_publications WHERE locale=? AND status='published' ORDER BY path LIMIT 1000 OFFSET ?",
);
const point = db.prepare(
  "SELECT t.body FROM locale_publications p JOIN storefront_translations t USING(locale,entity,public_id) WHERE p.path=? AND p.locale=? AND p.status='published'",
);
const size = () => db.prepare('PRAGMA page_count').get().page_count * 4096;
let prev = 0,
  base = size();
for (const n of [500, 1000, 3000, 7200]) {
  db.exec('BEGIN');
  for (let i = prev; i < n; i++) {
    const id = 'prod_' + String(i).padStart(10, '0'),
      slug = 'test-football-jersey-' + i;
    original.run(id, slug, 'source');
    for (const lang of ['es', 'pt', 'fr', 'ar', 'de', 'it', 'nl']) {
      copy.run(
        lang,
        id,
        lang + ' jersey ' + i,
        'a'.repeat(1600),
        JSON.stringify({ labels: { Intro: 'b'.repeat(600) }, meta: 'c'.repeat(160) }),
      );
      state.run(lang, id, '/products/' + slug);
    }
  }
  db.exec('COMMIT');
  const start = performance.now();
  for (let i = 0; i < 1000; i++)
    assert.equal(point.get('/products/test-football-jersey-' + (i % n), 'ar').body.length, 1600);
  const ms = performance.now() - start;
  let count = 0;
  const a = performance.now();
  for (let off = 0; off < n; off += 1000) count += page.all('fr', off).length;
  assert.equal(count, n);
  console.log({
    n,
    urls: n * 8,
    ms1000: ms,
    mapMs: performance.now() - a,
    bytes: size() - base,
    dbMB: Math.round(((13025280 * n) / 560 + size() - base) / 1e6),
    r2MB: Math.round((595631131 * n) / 560 / 1e6),
  });
  prev = n;
}
console.log(
  db.prepare('EXPLAIN QUERY PLAN ' + point.sourceSQL).all('/products/test-football-jersey-1', 'ar'),
);
