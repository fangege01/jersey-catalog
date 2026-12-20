import { claim, enqueue } from '../../src/features/i18n/international.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';

const path = (name) => fileURLToPath(new URL('../../' + name, import.meta.url));
const dist = process.env.CATALOG_TEST_DIST || path('dist');
const site = 'https://www.fxfsource.com';
const mf = new Miniflare({
  workers: [
    {
      name: 'shop',
      host: '127.0.0.1',
      port: 0,
      modules: true,
      scriptPath: resolve(dist, 'server/entry.mjs'),
      modulesRoot: resolve(dist, 'server'),
      assets: {
        directory: resolve(dist, 'client'),
        binding: 'ASSETS',
        routerConfig: { has_user_worker: true },
      },
      compatibilityDate: '2026-07-20',
      compatibilityFlags: ['nodejs_compat'],
      d1Databases: ['DB'],
      r2Buckets: ['BUCKET', 'FILES'],
      kvNamespaces: ['SESSION'],
      bindings: {
        FXF_INTERNATIONAL: '1',
        AUTH_SECRET: randomUUID(),
        CANONICAL_ORIGIN: site,
        SECRETS_KEK: Buffer.alloc(32, 9).toString('base64'),
      },
    },
  ],
});

try {
  const db = await mf.getD1Database('DB', 'shop');
  const baseline = () =>
    db
      .prepare(
        `SELECT
    (SELECT COUNT(*) FROM products) AS products,
    (SELECT COUNT(*) FROM categories) AS categories,
    (SELECT COUNT(*) FROM product_categories) AS links,
    (SELECT COUNT(*) FROM products WHERE active=1) AS published,
    (SELECT COUNT(*) FROM product_images) AS gallery,
    (SELECT COUNT(*) FROM products WHERE image_key IS NOT NULL) AS heroes`,
      )
      .first();
  const files = readdirSync(path('migrations'))
    .filter((name) => name.endsWith('.sql'))
    .sort();
  const migrate = (name) =>
    db.batch(
      unstable_splitSqlQuery(readFileSync(path('migrations/' + name), 'utf8')).map((sql) => db.prepare(sql)),
    );
  for (const name of files.filter((file) => file < '0061')) await migrate(name);
  await db.batch([
    db.prepare(
      "INSERT INTO categories(name,slug,public_id) VALUES ('Legacy Football','legacy-football','cat_aaaaaaaaaa'), ('Historical Link','historical-link','cat_bbbbbbbbbb')",
    ),
    db.prepare(`INSERT INTO products(name,slug,description,price_cents,active,public_id,image_key,wholesale_prices,release_year,team,product_type,sleeve_type,product_tags)
      VALUES ('Argentina Fixture Jersey','argentina-fixture','Original description',1400,1,'prod_aaaaaaaaaa','media/fixture.png','[1200,1000,900]',2026,'Argentina','Player','Short sleeve','["Home","National team"]')`),
    db.prepare(
      "INSERT INTO product_categories(product_id,category_id) SELECT p.id,c.id FROM products p CROSS JOIN categories c WHERE p.slug='argentina-fixture'",
    ),
    db.prepare(
      "INSERT INTO product_images(product_id,image_key,position,public_id,alt) SELECT id,'media/fixture.png',0,'pimg_aaaaaaaaaa','Argentina jersey front' FROM products WHERE slug='argentina-fixture'",
    ),
  ]);
  const before = await baseline();
  const oldUrls = (await db.prepare('SELECT id,slug FROM products ORDER BY id').all()).results;
  for (const name of files.filter((file) => file >= '0061')) await migrate(name);
  assert.deepEqual(await baseline(), before);
  assert.deepEqual((await db.prepare('SELECT id,slug FROM products ORDER BY id').all()).results, oldUrls);
  assert.equal(
    (await db.prepare("SELECT catalog_category_id FROM products WHERE slug='argentina-fixture'").first())
      .catalog_category_id,
    null,
  );

  await db
    .prepare(
      "INSERT INTO settings(key,value) VALUES ('setup_complete','1'),('admin_password_hash','fixture'),('whatsapp_number','12025550123')",
    )
    .run();
  const origin = (await mf.ready).origin;
  const read = (url) => fetch(origin + url, { redirect: 'manual' });
  const html = async (url, code = 200) => {
    const response = await read(url);
    if (response.status !== code) console.log((await response.clone().text()).slice(0, 400));
    assert.equal(response.status, code, url + ' ' + (response.headers.get('location') ?? ''));
    return response.text();
  };
  const base = '/products/argentina-fixture';
  await html('/ar' + base, 404);
  const mock = {
    translate: async ({ text, locale }) => ({ fields: { title: text.title + ' ' + locale }, tokens: 12 }),
  };
  const languages = ['es', 'pt', 'fr', 'ar', 'de', 'it', 'nl'];
  for (const locale of languages) {
    const translated = await mock.translate({ locale, text: { title: 'Fixture' } });
    const fields = {
      entity: 'product',
      id: 'prod_aaaaaaaaaa',
      locale,
      status: 'published',
      reviewed: 'on',
      revision: '0',
      title: translated.fields.title,
      body: locale === 'ar' ? 'قميص منتخب الأرجنتين' : 'Test body ' + locale,
      seo: 'SEO ' + locale,
      meta: 'Meta ' + locale,
      labels: JSON.stringify({ 'Argentina jersey front': 'ALT ' + locale }),
      message: 'Test ' + locale,
    };
    await db.batch([
      db
        .prepare(
          "INSERT INTO storefront_translations(locale,entity,public_id,title,body,publication_json,revision,updated_at) VALUES (?,'product',?,?,?,?,1,CURRENT_TIMESTAMP)",
        )
        .bind(
          locale,
          fields.id,
          fields.title,
          fields.body,
          JSON.stringify({ ...fields, labels: JSON.parse(fields.labels) }),
        ),
      db
        .prepare("INSERT INTO locale_publications VALUES (?,'product',?,?,'published')")
        .bind(locale, fields.id, base),
    ]);
    await html('/' + locale + base, 404);
  }
  await db.prepare("UPDATE languages SET is_enabled=1 WHERE locale<>'zh-CN'").run();
  for (const locale of ['en', ...languages]) {
    const url = (locale === 'en' ? '' : '/' + locale) + base;
    const out = await html(url);
    assert.ok(out.includes('lang="' + locale + '"'), locale);
    assert.ok(out.includes('rel="canonical" href="' + site + url + '"'), locale + ' canonical');
    assert.ok(out.includes('hreflang="x-default"'), locale + ' default');
    for (const code of languages) assert.ok(out.includes('hreflang="' + code + '"'));
    if (locale === 'en') continue;
    assert.ok(out.includes(locale === 'ar' ? 'قميص منتخب الأرجنتين' : 'Test body ' + locale));
    assert.ok(out.includes('SEO ' + locale));
    assert.ok(out.includes('aria-current="page"'));
    assert.ok(out.includes('fixture.png'));
    assert.ok(!out.includes('Test body ' + (locale === 'es' ? 'it' : 'es')));
    if (locale === 'ar') assert.ok(out.includes('dir="rtl"'));
    for (const match of out.matchAll(/<script[^>]*application\/ld\+json[^>]*>([^]*?)<\/script>/g))
      JSON.parse(match[1]);
    assert.ok((await html('/sitemap-' + locale + '-0.xml')).includes(site + url));
    if (process.env.LOCALE_SAMPLE && locale === 'ar')
      await import('node:fs').then((fs) => fs.writeFileSync(process.env.LOCALE_SAMPLE, out));
  }
  for (const path of [
    '/',
    '/products',
    '/about',
    '/factory',
    '/contact',
    '/guides/how-to-order-wholesale-football-jerseys-in-bulk',
    '/collections/legacy-football/',
  ]) {
    const entity = path.startsWith('/collections/') ? 'category' : 'page';
    const id = entity === 'category' ? 'cat_aaaaaaaaaa' : path;
    await db.batch([
      db
        .prepare(
          "INSERT INTO storefront_translations(locale,entity,public_id,title,body,publication_json,revision) VALUES ('es',?,?,'Camisetas','Texto en español',?,1)",
        )
        .bind(
          entity,
          id,
          JSON.stringify({ seo: 'Camisetas', meta: 'Descripción', labels: { Home: 'Inicio' } }),
        ),
      db.prepare("INSERT INTO locale_publications VALUES ('es',?,?,?,'published')").bind(entity, id, path),
    ]);
    const page = await html('/es' + path);
    assert.ok(page.includes('Texto en español'), path);
    assert.ok(page.includes('lang="es"'));
  }
  await html('/es/products?page=1');
  await html('/sitemap-en-1.xml', 404);
  assert.ok((await html('/es/products')).includes('href="/es/about"'));
  assert.ok((await html('/ar/products', 404)).includes('English'));
  await html('/es/products/missing', 404);
  assert.ok((await html('/sitemap.xml')).includes('<sitemapindex'));
  assert.ok((await html('/sitemap-en-0.xml')).includes(site + base));
  await db.prepare("UPDATE products SET price_cents=1500 WHERE slug='argentina-fixture'").run();
  await html('/fr' + base);
  await db.prepare("UPDATE products SET description='Changed' WHERE slug='argentina-fixture'").run();
  await html('/fr' + base, 404);
  assert.ok(!(await html(base)).includes('hreflang="fr"'));
  const args = ['es', 'product', 'prod_aaaaaaaaaa', 1, 2500];
  await db
    .prepare("UPDATE locale_publications SET status='queued' WHERE locale='es' AND entity='product'")
    .run();
  await enqueue(db, ...args).run();
  await enqueue(db, ...args).run();
  const task = await claim(db, 100, 'worker-one').first();
  assert.equal(task.token_limit, 2500);
  assert.equal(await claim(db, 101, 'worker-two').first(), null);
  assert.equal((await claim(db, 401, 'worker-two').first()).attempts, 2);
  console.log('International integration passed');
} finally {
  await mf.dispose();
}
