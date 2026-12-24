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
      VALUES ('Argentina Fixture & Jersey','argentina-fixture','Original description',1400,1,'prod_aaaaaaaaaa','media/fixture.png','[1200,1000,900]',2026,'Argentina','Player','Short sleeve','["Home","National team"]')`),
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
  const languages = ['es', 'pt', 'fr', 'ar', 'de', 'it', 'nl', 'pl'];
  for (const locale of languages) {
    const translated = await mock.translate({ locale, text: { title: 'Fixture' } });
    const fields = {
      entity: 'product',
      id: 'prod_aaaaaaaaaa',
      locale,
      status: 'published',
      reviewed: 'on',
      revision: '0',
      title: translated.fields.title + ' Black &amp; Purple',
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
    assert.ok(/<html\b[^>]*\slang="([^"]+)"/.exec(out)?.[1] === (locale === 'pt' ? 'pt-BR' : locale), locale);
    assert.ok(out.includes('rel="canonical" href="' + site + url + '"'), locale + ' canonical');
    assert.ok(out.includes('hreflang="x-default"'), locale + ' default');
    for (const code of languages) assert.ok(out.includes('hreflang="' + (code === 'pt' ? 'pt-BR' : code) + '"'));
    if (locale === 'en') continue;
    assert.ok(out.includes(locale === 'ar' ? 'قميص منتخب الأرجنتين' : 'Test body ' + locale));
    assert.ok(out.includes('SEO ' + locale));
    assert.ok(out.includes('aria-current="page"'));
    assert.ok(out.includes('fixture.png'));
    assert.ok(!out.includes('Test body ' + (locale === 'es' ? 'it' : 'es')));
    if (locale === 'ar') assert.ok(out.includes('dir="rtl"'));
    const schemas = Array.from(out.matchAll(/<script[^>]*application\/ld\+json[^>]*>([^]*?)<\/script>/g),
      match => JSON.parse(match[1])).flatMap(item => item['@graph'] ?? item);
    const expected = 'Fixture ' + locale + ' Black & Purple';
    assert.equal(schemas.find(item => item['@type'] === 'Product')?.name, expected);
    assert.equal(schemas.find(item => item['@type'] === 'BreadcrumbList')?.itemListElement.at(-1).name, expected);
    assert.match(out, /<h1[^>]*>Fixture \w+ Black &amp; Purple<\/h1>/);
    assert.ok((await html('/sitemap-' + locale + '-0.xml')).includes(site + url));
    if (process.env.LOCALE_SAMPLE && locale === 'ar')
      await import('node:fs').then((fs) => fs.writeFileSync(process.env.LOCALE_SAMPLE, out));
  }
  // A warm parse plan must never cache the publication decision or a translated response.
  await db.prepare("UPDATE locale_publications SET status='review' WHERE locale='es' AND path=?").bind(base).run();
  await html('/es' + base, 404);
  assert.ok(!(await html('/pt' + base)).includes('hreflang="es"'));
  await db.prepare("UPDATE locale_publications SET status='published' WHERE locale='es' AND path=?").bind(base).run();
  assert.ok((await html('/es' + base)).includes('Test body es'));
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
          JSON.stringify({ seo: 'Camisetas', meta: 'Descripción', labels: { Home: 'Inicio', 'Frequently asked questions': 'Preguntas frecuentes',
            'What should I include in a quote request?': '¿Qué información debo enviar?',
            'Send the product link, sizes, quantity, and delivery destination.': 'Envía el enlace y las tallas.',
            'Can I ask about customization?': '¿Puedo personalizar?' } }),
        ),
      db.prepare("INSERT INTO locale_publications VALUES ('es',?,?,?,'published')").bind(entity, id, path),
    ]);
    const page = await html('/es' + path);
    assert.ok(page.includes('Texto en español'), path);
    assert.ok(page.includes('lang="es"'));
    if (path === '/') {
      assert.match(page, /Preguntas frecuentes/);
      assert.match(page, /Envía el enlace y las tallas/);
      assert.doesNotMatch(page, /¿Puedo personalizar|How do I confirm shipping/);
    }
    if (path === '/products') assert.ok(page.includes('Fixture es Black &amp; Purple'));
  }
  // Run rendered English HTML through workerd's actual text-node collector.
  const { buildSync } = await import('esbuild');
  const bundled = buildSync({
    stdin: {
      contents:
        "import {snapshot} from './src/features/i18n/segments';export default {async fetch(r){return Response.json(await snapshot(new Response(r.body,{headers:{'content-type':'text/html'}})))}}",
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    format: 'esm',
  }).outputFiles[0].text;
  const collector = new Miniflare({ modules: true, script: bundled, compatibilityDate: '2026-07-20' });
  try {
    const { tick, requestTranslation } = await import('../../src/features/i18n/executor.ts');
    const { releaseReviewed } = await import('../../src/features/i18n/release.ts');
    const path = '/pages/custom';
    await db
      .prepare(
        "INSERT INTO pages(title,slug,body_markdown,published,public_id) VALUES('Custom kits','custom',?,1,'page_aaaaaaaaaa')",
      )
      .bind(
        '## Football shirts\n\n**Custom names**\n\n| Size | Quantity |\n|---|---|\n| XL | 24 |\n\nOrder [Argentina](/contact) **shirts** online.',
      )
      .run();
    const collect = async (url) => {
      const res = await collector.dispatchFetch('https://local.test/', {
        method: 'POST',
        body: await html(url),
      });
      assert.equal(res.status, 200);
      return res.json();
    };
    for (const [parent, missing] of [
      ['<a href="#pi-1" aria-label="View image one">', false],
      ['<a href="#pi-1">', true],
      ['<a href="/products" aria-label="Catalog">', true],
    ]) {
      const response = await collector.dispatchFetch('https://local.test/', {
        method: 'POST',
        body: '<body>' + parent + '<img src="/images/item" alt=""></a></body>',
      });
      assert.equal((await response.json()).missingAlt, missing);
    }
    const page = await collect(path);
    assert.ok(page.segments.includes('Custom names'), JSON.stringify(page.segments.slice(-18)));
    await db
      .prepare(
        "UPDATE locale_policy SET running=1,model='fixture',daily_micros=10000000,input_rate=1000,output_rate=2000,allow_reviewed=1",
      )
      .run();
    await requestTranslation(db, 'page', 'page_aaaaaaaaaa', ['es']);
    const provider = {
      model: 'fixture',
      async run(system, text) {
        return {
          fields: Object.fromEntries(
            Object.entries(text).map(([k, v]) => [
              k,
              v.startsWith('Order⟦0⟧')
                ? 'Pide camisetas de ⟦0⟧Argentina⟦1⟧en línea⟦2⟧.'
                : v === 'Custom names'
                  ? 'Nombres personalizados'
                  : 'Para ' + v,
            ]),
          ),
          input: 500,
          output: 300,
        };
      },
    };
    let status = 'continued';
    for (let i = 0; i < 10 && status === 'continued'; i++)
      status = await tick(db, provider, async () => page);
    assert.equal(status, 'review');
    const copy = await db
      .prepare(
        "SELECT publication_json FROM storefront_translations WHERE public_id='page_aaaaaaaaaa' AND locale='es'",
      )
      .first('publication_json');
    assert.deepEqual(JSON.parse(copy).issues, []);
    assert.equal(
      await releaseReviewed(
        db,
        { entity: 'page', id: 'page_aaaaaaaaaa', locale: 'es', revision: 1, reviewedCopy: copy },
        collect,
        async (_, links) => links.includes('/contact'),
      ),
      true,
    );
    const rendered = await html('/es' + path);
    assert.ok(
      rendered.includes('Nombres personalizados') &&
        rendered.includes('<table') &&
        rendered.includes('24') &&
        rendered.includes('href="/es/contact"'),
    );
    assert.ok(!rendered.includes('>Custom names<'));
    assert.ok(
      rendered.includes('Pide camisetas de') &&
        rendered.includes('>Argentina</a>') &&
        rendered.includes('<strong>en línea</strong>') &&
        !rendered.includes('⟪inline⟫'),
    );
    await db.prepare("UPDATE pages SET published=0 WHERE slug='custom'").run();
    await html('/es' + path, 404);
    await html('/es/unknown-locale-path', 404);
  } finally {
    await collector.dispose();
  }
  await html('/es/products?page=1');
  await html('/sitemap-en-1.xml', 404);
  assert.ok((await html('/es/products')).includes('href="/es/about"'));
  assert.ok((await html('/ar/products', 404)).includes('English'));
  await html('/es/products/missing', 404);
  assert.ok((await html('/sitemap.xml')).includes('<sitemapindex'));
  assert.ok((await html('/sitemap-en-0.xml')).includes(site + base));
  // Exercise the migrated D1 trigger and the actual category save helper.
  const { setProductCategories } = await import('../../src/features/categories/db.ts');
  const fixture = await db.prepare("SELECT id FROM products WHERE slug='argentina-fixture'").first('id');
  const categories = (await db.prepare('SELECT category_id FROM product_categories WHERE product_id=?')
    .bind(fixture).all()).results.map(r => r.category_id);
  assert.ok(categories.length);
  const publishedCount = () => db.prepare("SELECT count(*) n FROM locale_publications WHERE entity='product' AND public_id='prod_aaaaaaaaaa' AND status='published'").first('n');
  const restore = () => db.prepare("UPDATE locale_publications SET status='published' WHERE entity='product' AND public_id='prod_aaaaaaaaaa'").run();
  const change = (fields) => db.prepare('UPDATE products SET ' + fields + ' WHERE id=?').bind(fixture).run();
  await setProductCategories(db, fixture, categories);
  assert.equal(await publishedCount(), languages.length);
  await setProductCategories(db, fixture, []);
  assert.equal(await publishedCount(), 0);
  await setProductCategories(db, fixture, categories);
  await change("name='Argentina 2026 Fixture',release_year=NULL");
  await restore();
  await change('release_year=2026');
  await change("product_tags=json_array('National team','Home','Player'),product_type=NULL");
  await change("product_type='Player',product_tags=json_array('Home','National team')");
  assert.equal(await publishedCount(), languages.length);
  await html('/fr' + base);
  for (const fields of ["release_year=2025", "product_type='Fan Version'", "product_tags=json_array('Away')"]) {
    await change(fields);
    assert.equal(await publishedCount(), 0, fields);
    await restore();
  }
  await change("name='Argentina Fixture & Jersey',release_year=2026,product_type='Player',product_tags=json_array('Home','National team')");
  await restore();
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
  // Same published catalog for every storefront, even when the product has
  // no translation. Public navigation text must not count as product copy.
  await db.batch([
    db.prepare("UPDATE languages SET is_enabled=1 WHERE locale IN ('es','pt')"),
    db.prepare("INSERT INTO products(name,slug,description,team,price_cents,active,public_id,product_type) VALUES ('Gold keeper','gold-keeper','Golden stripe','Germany',1200,1,'prod_zzzzzzzzzz','Away Jersey')"),
  ]);
  for (const lang of ['es','pt']) {
    await db.prepare("INSERT INTO storefront_translations(locale,entity,public_id,title,body,publication_json,revision) VALUES (?,'page','/search','Buscar','Buscar',?,1)")
      .bind(lang, JSON.stringify({seo:'Buscar',meta:'Buscar',labels:{Search:'Buscar'},segments:true})).run();
    await db.prepare("INSERT INTO locale_publications VALUES (?,'page','/search','/search','published')").bind(lang).run();
  }
  for (const prefix of ['', '/es', '/pt']) {
    for (const word of ['Germany', 'Alemania', 'camisa visitante', 'camiseta de visitante', 'Germnay', 'Germnay keeper']) {
      const result = await html(prefix + '/search?q=' + encodeURIComponent(word));
      assert.ok(result.includes('Gold keeper') && result.includes('href="/products/gold-keeper"'), prefix + word);
    }
  }
  await db.prepare("INSERT INTO storefront_translations(locale,entity,public_id,title,body,publication_json,revision) VALUES ('es','product','prod_zzzzzzzzzz','Dorado','Francia pieenlace',?,1)")
    .bind(JSON.stringify({labels:{France:'Francia',Footer:'pieenlace','Golden stripe':'franjadorada'}})).run();
  await db.prepare("INSERT INTO locale_publications VALUES ('es','product','prod_zzzzzzzzzz','/products/gold-keeper','published')").run();
  for (const prefix of ['', '/es', '/pt']) {
    const page = await html(prefix + '/search?q=franjadorada');
    assert.ok(page.includes('href="' + (prefix === '/es' ? '/es' : '') + '/products/gold-keeper"'));
    assert.ok(page.includes(prefix === '/es' ? 'Dorado' : 'Gold keeper'));
    for (const word of ['Francia','pieenlace']) {
      assert.ok(!(await html(prefix + '/search?q=' + word)).includes('/products/gold-keeper'));
    }
  }
  await db.prepare("UPDATE languages SET is_enabled=0 WHERE locale='es'").run();
  assert.ok(!(await html('/search?q=franjadorada')).includes('/products/gold-keeper'));
  await db.prepare("UPDATE languages SET is_enabled=1 WHERE locale='es'").run();
  assert.ok((await html('/search?q=franjadorada')).includes('/products/gold-keeper'));
  await db.prepare("UPDATE products SET active=0 WHERE slug='gold-keeper'").run();
  assert.ok(!(await html('/search?q=Germany')).includes('/products/gold-keeper'));
  console.log('International integration passed');
} finally {
  await mf.dispose();
}
