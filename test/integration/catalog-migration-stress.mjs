import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';

const migrations = new URL('../../migrations/', import.meta.url);
const target = '0061_catalog_collections.sql';
const mf = new Miniflare({
  host: '127.0.0.1', port: 0, modules: true,
  script: 'export default { fetch() { return new Response(null, { status: 204 }); } };',
  d1Databases: ['DB'],
});

try {
  const db = await mf.getD1Database('DB');
  const rows = async (sql) => (await db.prepare(sql).all()).results;
  const apply = (file) => db.batch(unstable_splitSqlQuery(readFileSync(new URL(file, migrations), 'utf8'))
    .map((sql) => db.prepare(sql)));
  const files = readdirSync(migrations).filter((file) => file.endsWith('.sql')).sort();
  assert.ok(files.includes(target));
  for (const name of files.filter((file) => file < target)) await apply(name);

  for (let id = 1; id <= 12; id++) {
    const parent = id <= 3 ? null : id <= 9 ? 1 + (id % 3) : id - 6;
    await db.prepare('INSERT INTO categories(id, name, slug, parent_id) VALUES (?, ?, ?, ?)')
      .bind(id, 'Category ' + id, 'category-' + id, parent).run();
  }

  for (let id = 1; id <= 60; id++) {
    const active = id % 5 === 0 ? 0 : 1;
    const primary = id % 4 === 0 ? null : 4 + (id % 6);
    const key = 'media/stress-' + id + '-0.png';
    const slug = 'legacy-product-' + id;
    const seoTitle = 'Search title ' + id;
    const batch = [
      db.prepare(`INSERT INTO products
        (id, name, slug, description, price_cents, active, image_key, catalog_category_id, seo_title, release_year)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, 'Product ' + id, slug, 'Fixture details ' + id, 900 + id, active, key, primary, seoTitle, 2026),
    ];
    for (const category of [4 + (id % 6), 10 + (id % 3)]) {
      batch.push(db.prepare('INSERT INTO product_categories VALUES (?, ?)').bind(id, category));
    }
    for (let position = 0; position < 3; position++) {
      batch.push(db.prepare('INSERT INTO product_images(product_id, image_key, position, alt) VALUES (?, ?, ?, ?)')
        .bind(id, 'media/stress-' + id + '-' + position + '.png', position, 'Image ' + id + ' angle ' + position));
    }
    if (active) batch.push(db.prepare('UPDATE products SET slug=? WHERE id=?').bind('current-product-' + id, id));
    await db.batch(batch);
  }

  const snapshot = async () => ({
    products: await rows('SELECT * FROM products ORDER BY id'),
    categories: await rows('SELECT id, name, slug, parent_id, created_at, public_id FROM categories ORDER BY id'),
    links: await rows('SELECT * FROM product_categories ORDER BY product_id, category_id'),
    images: await rows('SELECT * FROM product_images ORDER BY product_id, position'),
    redirects: await rows('SELECT * FROM product_slug_redirects ORDER BY old_slug'),
  });
  const before = await snapshot();
  const totals = {
    products: before.products.length,
    categories: before.categories.length,
    published: before.products.filter(({ active }) => active === 1).length,
    links: before.links.length,
    primaryImages: before.products.filter(({ image_key }) => image_key).length,
    images: before.images.length,
    productsWithoutPrimary: before.products.filter(({ catalog_category_id }) => catalog_category_id === null).length,
    historicalProductSlugs: before.redirects.length,
  };
  assert.deepEqual(totals, { products: 60, categories: 12, published: 48, links: 120, primaryImages: 60,
    images: 180, productsWithoutPrimary: 15, historicalProductSlugs: 48 });
  await apply(target);
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(await rows('PRAGMA foreign_key_check'), []);
  assert.deepEqual(await rows('SELECT DISTINCT enabled, sort_order, robots_index, robots_follow FROM categories'),
    [{ enabled: 1, sort_order: 0, robots_index: 1, robots_follow: 1 }]);

  // enabled did not exist on 0060. Test a disabled parent on the migrated dataset.
  await db.prepare('UPDATE categories SET enabled=0 WHERE id=4').run();
  assert.equal(await db.prepare('SELECT enabled FROM categories WHERE id=4').first('enabled'), 0);
  await db.prepare("UPDATE categories SET slug='renamed-category-4' WHERE id=4").run();
  assert.deepEqual(await rows('SELECT slug, category_id FROM category_slug_redirects'),
    [{ slug: 'category-4', category_id: 4 }]);
  await assert.rejects(db.prepare('UPDATE categories SET parent_id=10 WHERE id=4').run(), /category cycle/);
  await assert.rejects(db.prepare("UPDATE categories SET slug='category-4' WHERE id=5").run(), /slug is reserved/);
  assert.deepEqual((await snapshot()).links, before.links);
  assert.deepEqual(await rows('PRAGMA foreign_key_check'), []);
  console.log('Catalog migration stress passed, 0060 to 0061. Identical before/after counts:', JSON.stringify(totals));
} finally {
  await mf.dispose();
}
