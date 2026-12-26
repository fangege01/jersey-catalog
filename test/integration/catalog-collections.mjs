import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import { hashPassword } from '../../src/features/auth/password.ts';
import { archivedPages } from '../../src/features/http/legacy-paths.ts';

const path = (name) => fileURLToPath(new URL('../../' + name, import.meta.url));
const dist = process.env.CATALOG_TEST_DIST || path('dist');
const site = 'https://www.fxfsource.com';
const fixtureKey = 'category-test-key-not-production';
const fixtureProvider = `export default { async fetch(request) {
  if (new URL(request.url).origin !== 'https://api.deepseek.com' || request.headers.get('authorization') !== 'Bearer ${fixtureKey}') return new Response(null, { status: 401 });
  const payload = await request.json();
  const copy = JSON.parse(payload.messages[1].content);
  if (copy.body === '模拟额度不足') return new Response(null, { status: 402 });
  if (copy.body === '模拟超时') return new Response(null, { status: 504 });
  const name = copy.standardName || 'International Training Kits';
  const answer = { name, body: 'Browse the ' + name + ' football shirt collection.',
    seoTitle: name + ' Football Shirts for Teams and Retailers', metaDescription: 'Explore ' + name + ' football shirts for teams and retailers.' };
  return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
} };`;
const mf = new Miniflare({
  workers: [{ name: 'shop',
  host: '127.0.0.1', port: 0, modules: true,
  scriptPath: resolve(dist, 'server/entry.mjs'), modulesRoot: resolve(dist, 'server'),
  assets: { directory: resolve(dist, 'client'), binding: 'ASSETS', routerConfig: { has_user_worker: true } },
  compatibilityDate: '2026-07-20', compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['DB'], r2Buckets: ['BUCKET', 'FILES'], kvNamespaces: ['SESSION'],
  bindings: { AUTH_SECRET: randomUUID(), CANONICAL_ORIGIN: site, SECRETS_KEK: Buffer.alloc(32, 9).toString('base64') },
  outboundService: 'category-fixture-provider',
  }, { name: 'category-fixture-provider', modules: true, script: fixtureProvider, compatibilityDate: '2026-07-20' }],
});

try {
  const db = await mf.getD1Database('DB', 'shop');
  const baseline = () => db.prepare(`SELECT
    (SELECT COUNT(*) FROM products) AS products,
    (SELECT COUNT(*) FROM categories) AS categories,
    (SELECT COUNT(*) FROM product_categories) AS links,
    (SELECT COUNT(*) FROM products WHERE active=1) AS published,
    (SELECT COUNT(*) FROM product_images) AS gallery,
    (SELECT COUNT(*) FROM products WHERE image_key IS NOT NULL) AS heroes`).first();
  const files = readdirSync(path('migrations')).filter((name) => name.endsWith('.sql')).sort();
  const migrate = (name) => db.batch(unstable_splitSqlQuery(readFileSync(path('migrations/' + name), 'utf8'))
    .map((sql) => db.prepare(sql)));
  for (const name of files.filter((file) => file < '0061')) await migrate(name);
  await db.batch([
    db.prepare("INSERT INTO categories(name,slug,public_id) VALUES ('Legacy Football','legacy-football','cat_aaaaaaaaaa'), ('Historical Link','historical-link','cat_bbbbbbbbbb')"),
    db.prepare(`INSERT INTO products(name,slug,description,price_cents,active,public_id,image_key,wholesale_prices,release_year,team,product_type,sleeve_type,product_tags)
      VALUES ('Argentina Fixture Jersey','argentina-fixture','Original description',1400,1,'prod_aaaaaaaaaa','media/fixture.png','[1200,1000,900]',2026,'Argentina','Player','Short sleeve','["Home","National team"]')`),
    db.prepare("INSERT INTO product_categories(product_id,category_id) SELECT p.id,c.id FROM products p CROSS JOIN categories c WHERE p.slug='argentina-fixture'"),
    db.prepare("INSERT INTO product_images(product_id,image_key,position,public_id,alt) SELECT id,'media/fixture.png',0,'pimg_aaaaaaaaaa','Argentina jersey front' FROM products WHERE slug='argentina-fixture'"),
  ]);
  const before = await baseline();
  const oldUrls = (await db.prepare('SELECT id,slug FROM products ORDER BY id').all()).results;
  for (const name of files.filter((file) => file >= '0061')) await migrate(name);
  assert.deepEqual(await baseline(), before);
  assert.deepEqual((await db.prepare('SELECT id,slug FROM products ORDER BY id').all()).results, oldUrls);
  assert.equal((await db.prepare("SELECT catalog_category_id FROM products WHERE slug='argentina-fixture'").first()).catalog_category_id, null);

  const password = randomUUID();
  await db.prepare("INSERT INTO settings (key,value) VALUES ('setup_complete','1'), ('admin_password_hash',?), ('whatsapp_number','12025550123')")
    .bind(await hashPassword(password)).run();
  const origin = (await mf.ready).origin;
  const request = (url, options = {}) => fetch(origin + url, { redirect: 'manual', ...options });
  const login = await request('/admin/login', { method: 'POST', body: new URLSearchParams({ password }), headers: { origin } });
  const cookie = login.headers.getSetCookie().find((value) => value.startsWith('admin_session='))?.split(';')[0];
  assert.ok(cookie);
  const read = (url) => request(url, { headers: { cookie } });
  const post = (url, values) => request(url, {
    method: 'POST', body: values instanceof FormData ? values : new URLSearchParams(values), headers: { origin, cookie },
  });
  const html = async (url, code = 200) => {
    const response = await read(url);
    assert.equal(response.status, code, url + ' ' + (response.headers.get('location') ?? ''));
    return response.text();
  };
  const resultLocation = async (url, fields) => {
    const response = await post(url, fields);
    assert.equal(response.status, 303, await response.clone().text());
    return response.headers.get('location');
  };
  const collection = (slug) => db.prepare('SELECT * FROM categories WHERE slug=?').bind(slug).first();
  const create = async (fields) => {
    assert.equal(await resultLocation('/api/admin/categories', fields), '/admin/categories');
    return collection(fields.slug);
  };
  const edit = (item, fields) => resultLocation('/api/admin/categories/' + item.public_id, fields);
  const job = id => db.prepare('SELECT * FROM category_translation_jobs WHERE category_id=?').bind(id).first();
  const until = async (read, predicate) => {
    for (let i = 0; i < 60; i++) {
      const value = await read();
      if (predicate(value)) return value;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.fail('Translation did not reach the expected state: ' + JSON.stringify(await read()));
  };
  const modelConfig = await post('/api/admin/ai-products', { action: 'settings', base: 'https://api.deepseek.com', model: 'category-fixture', text_key: fixtureKey });
  assert.ok([200, 303].includes(modelConfig.status));
  assert.equal((await request('/admin/categories')).status, 303);
  assert.notEqual((await request('/api/admin/categories', { method: 'POST', body: new URLSearchParams({name:'Blocked'}), headers:{origin} })).status, 200);
  const review = await html('/admin/products?categoryReview=1');
  assert.match(review, /Argentina Fixture Jersey/);
  assert.match(await html('/admin/categories/new'), /data-media-picker="category-cover"/);
  assert.equal(await resultLocation('/api/admin/categories', { name_zh: '国家队' }), '/admin/categories');
  const newNational = await collection('national-teams');
  assert.equal(newNational.name, 'National Teams');
  await until(() => job(newNational.id), value => value?.status === 'done');
  const savedNational = await collection('national-teams');
  assert.match(savedNational.description, /National Teams/);
  assert.match(savedNational.seo_title, /National Teams/);
  assert.match(savedNational.meta_description, /National Teams/);
  assert.match(await html('/collections/national-teams/'), /Browse the National Teams football shirt collection/);
  assert.equal(await resultLocation('/api/admin/categories', { name_zh: '阿根廷', parent_id: newNational.public_id }), '/admin/categories');
  const newArgentina = await collection('argentina');
  assert.equal(newArgentina.name, 'Argentina');
  assert.equal(newArgentina.parent_id, newNational.id);
  await until(() => job(newArgentina.id), value => value?.status === 'done');
  assert.equal(await edit(newArgentina, { _action: 'delete' }), '/admin/categories');
  assert.match(await edit(newNational, { _action: 'delete' }), /error=/);
  // Remove only the isolated fixture before testing legacy slugs.
  await db.prepare('DELETE FROM categories WHERE id=?').bind(newNational.id).run();

  const file = new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/6X8pAAAAABJRU5ErkJggg==','base64')], 'cover.png', { type: 'image/png' });
  const upload = new FormData();
  upload.append('files', file);
  const fileResponse = await request('/api/admin/media', { method: 'POST', body: upload, headers: { origin, cookie, accept: 'application/json' } });
  assert.equal(fileResponse.status, 200);
  const cover = (await fileResponse.json()).media[0];
  const rootFields = {
    name: 'National Team Jerseys', slug: 'national-teams', description: '**National soccer jerseys** with team colors.',
    cover_media_id: cover.id, seo_title: 'National Team Jerseys | FXF', meta_description: 'Browse real team jersey collections.',
    enabled: '1', sort_order: '2', robots_index: '1', robots_follow: '1',
  };
  const sitemapBefore = await html('/sitemap.xml');
  assert.doesNotMatch(sitemapBefore, /collections\/national-teams\//);
  await html('/collections/national-teams/', 404);
  const root = await create(rootFields);
  await db.prepare("UPDATE products SET catalog_category_id=? WHERE public_id='prod_aaaaaaaaaa'").bind(root.id).run();
  const productCategoryEditor = '/admin/products/prod_aaaaaaaaaa/edit';
  const emptyChildEditor = await html(productCategoryEditor);
  assert.match(emptyChildEditor, /<select[^>]+name="subcategory"[^>]+disabled/);
  assert.match(emptyChildEditor, /所选主要分类下暂无子分类。/);
  assert.ok(emptyChildEditor.includes(`/admin/categories/new?parent=${root.public_id}`));
  const childForm = await html('/admin/categories/new?parent=' + root.public_id);
  assert.ok(childForm.includes(`value="${root.public_id}" selected`));
  const categoryHtml = await html('/collections/national-teams/');
  assert.match(categoryHtml, /National soccer jerseys/);
  const categorySchemas = [...categoryHtml.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)]
    .flatMap(([, json]) => {
      const schema = JSON.parse(json);
      return schema['@graph'] ?? [schema];
    });
  const collections = categorySchemas.filter(node => node['@type'] === 'CollectionPage');
  const lists = categorySchemas.filter(node => node['@type'] === 'ItemList');
  assert.equal(collections.length, 1);
  assert.equal(lists.length, 1);
  assert.equal(categorySchemas.filter(node => node['@type'] === 'BreadcrumbList').length, 1);
  assert.equal(collections[0].url, site + '/collections/national-teams/');
  assert.deepEqual(collections[0].isPartOf, { '@id': site + '/#website' });
  assert.deepEqual(collections[0].mainEntity, { '@id': lists[0]['@id'] });
  assert.deepEqual(lists[0].itemListElement.map(item => item.url), [site + '/products/argentina-fixture']);
  assert.match(await html('/sitemap.xml'), /collections\/national-teams\//);
  const clubs = await create({ name: 'Club Jerseys', slug: 'clubs', sort_order: '1' });
  const child = await create({ name: 'Argentina', slug: 'argentina', parent_id: root.public_id });
  const childSelect = (await html(productCategoryEditor)).match(/<select[^>]+name="subcategory"[\s\S]*?<\/select>/)?.[0] ?? '';
  assert.ok(childSelect.includes(`value="${child.public_id}">Argentina`));
  assert.doesNotMatch(childSelect, /disabled/);
  assert.doesNotMatch(await html('/admin/categories/new?parent=' + child.public_id), /<option[^>]* selected>National Team Jerseys/);
  const toastMutation = (url, fields) => request(url, {
    method: 'POST', body: new URLSearchParams(fields), headers: { origin, cookie, 'x-fxf-admin-mutation': '1' },
  });
  const createdNotice = await toastMutation('/api/admin/categories', { name: 'Toast Test Category', slug: 'toast-test' });
  assert.equal(createdNotice.status, 200);
  assert.deepEqual(await createdNotice.json(), { location: '/admin/categories' });
  const toastCategory = await collection('toast-test');
  assert.ok(toastCategory);
  const deletedNotice = await toastMutation('/api/admin/categories/' + toastCategory.public_id, { _action: 'delete' });
  assert.equal(deletedNotice.status, 200);
  assert.equal(await collection('toast-test'), null);
  const staleChild = await resultLocation('/api/admin/categories', { name: 'A third level', slug: 'third-level', parent_id: child.public_id });
  assert.equal(staleChild, '/admin/categories');
  const thirdLevel = await collection('third-level');
  assert.equal(thirdLevel.parent_id, child.id);
  assert.match(await resultLocation('/api/admin/categories', {name: 'Fourth', parent_id: thirdLevel.public_id}), /error=/);
  assert.equal(await edit(thirdLevel, {_action:'delete'}), '/admin/categories');
  assert.match(await html('/admin/categories?q=Argentina'), /Argentina/);
  assert.match(await html('/admin/categories/' + root.public_id + '/edit'), /robots_follow/);
  const categoryList = await html('/admin/categories');
  assert.ok(categoryList.indexOf(`id="category-row-${clubs.id}"`) < categoryList.indexOf(`id="category-row-${root.id}"`));
  assert.equal(await edit(root, { _action: 'position', value: '0' }), '/admin/categories');
  assert.ok((await html('/admin/categories')).indexOf('National Team Jerseys') < (await html('/admin/categories')).indexOf('Club Jerseys'));
  assert.match(await html('/admin/media'), /National Team Jerseys/);
  const covered = await request('/api/admin/media/' + cover.id, {
    method: 'POST', body: new URLSearchParams({ _action: 'delete' }), headers: { origin, cookie, accept: 'application/json' },
  });
  assert.equal(covered.status, 409);
  assert.match(await covered.text(), /National Team Jerseys/);

  const data = { name: 'Argentina Fixture Jersey', slug: 'argentina-fixture', description: 'Original description', price: '14', active: 'on',
    price_note: '', release_year: '2026', primary_category: root.public_id, subcategory: child.public_id,
    team: 'Argentina', product_type: 'Player', sleeve_type: 'Short sleeve', product_tags: 'Home, National team' };
  const api = '/api/admin/products/prod_aaaaaaaaaa';
  const badParent = await resultLocation(api, { ...data, primary_category: clubs.public_id });
  assert.match(badParent, /error=/);
  assert.equal(await resultLocation(api, data), '/admin/products');
  const saved = await db.prepare("SELECT * FROM products WHERE slug='argentina-fixture'").first();
  assert.equal(saved.catalog_category_id, child.id);
  assert.deepEqual([saved.team, saved.release_year, saved.product_type, saved.sleeve_type], ['Argentina', 2026, 'Player', 'Short sleeve']);
  const styleSelect = (page) => page.match(/<select[^>]*name="sleeve_type"[^>]*>[\s\S]*?<\/select>/)?.[0] ?? '';
  const newStyles = styleSelect(await html('/admin/products/new'));
  for (const label of ['长袖', '短袖', '长裤', '短裤', '套装']) assert.ok(newStyles.includes(label));
  const styleEditor = '/admin/products/prod_aaaaaaaaaa/edit';
  assert.match(styleSelect(await html(styleEditor)), /value="Short sleeve" selected>短袖/);
  assert.equal(await resultLocation(api, { ...data, sleeve_type: 'Set' }), '/admin/products');
  assert.match(styleSelect(await html(styleEditor)), /value="Set" selected>套装/);
  await db.prepare("UPDATE products SET sleeve_type='Legacy style' WHERE id=?").bind(saved.id).run();
  assert.match(styleSelect(await html(styleEditor)), /value="Legacy style" selected>Legacy style（原有值）/);
  assert.equal(await resultLocation(api, data), '/admin/products');
  const links = (await db.prepare('SELECT category_id FROM product_categories WHERE product_id=? ORDER BY category_id').bind(saved.id).all()).results;
  assert.equal(links.length, 3);
  assert.doesNotMatch(await html('/admin/products?categoryReview=1'), /Argentina Fixture Jersey/);
  const productHtml = await html('/products/argentina-fixture');
  const productPath = '/products/argentina-fixture?q=one%2Btwo&ref=seo';
  for (const [alias, path, method] of [
    ['https://fxfsource.com', '/', 'GET'],
    ['https://fxfsource.com', productPath, 'GET'],
    ['http://www.fxfsource.com', productPath, 'HEAD'],
  ]) {
    const redirected = await mf.dispatchFetch(alias + path, { method, redirect: 'manual' });
    assert.equal(redirected.status, 301, alias + path);
    assert.equal(redirected.headers.get('location'), site + path);
  }
  for (const base of [site, 'https://fxfsource.com']) {
    for (const path of ['/api/products', '/api/products/argentina-fixture']) {
      const preflight = await mf.dispatchFetch(base + path, {
        method: 'OPTIONS',
        redirect: 'manual',
        headers: { Origin: 'https://buyer.example', 'Access-Control-Request-Method': 'GET' },
      });
      assert.equal(preflight.status, 204, base + path);
      assert.equal(preflight.headers.get('location'), null);
      assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
      assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, OPTIONS');
    }
  }
  const canonicalProduct = await mf.dispatchFetch(site + productPath, { redirect: 'manual' });
  assert.equal(canonicalProduct.status, 200);
  const productTag = 'rel="canonical" href="' + site + '/products/argentina-fixture"';
  assert.equal((await canonicalProduct.text()).split(productTag).length - 1, 1);
  assert.match(productHtml, /BreadcrumbList/);
  assert.match(productHtml, /National Team Jerseys.+Argentina.+Argentina Fixture Jersey/s);
  assert.match(productHtml, /"@type":"Product"/);
  assert.match(productHtml, /Argentina jersey front/);
  assert.match(productHtml, /\(USD \/ pc\)/);
  assert.match(productHtml, /200\+ pcs<\/th>\s*<td[^>]*>\s*\$9\.00\s*<\/td>/);
  assert.match(productHtml, /https:\/\/wa\.me\/12025550123/);
  const landing = await html('/collections/national-teams/');
  assert.match(landing, /<title>National Team Jerseys \| FXF<\/title>/);
  assert.match(landing, /name="description" content="Browse real team jersey collections\."/);
  assert.match(landing, /rel="canonical" href="https:\/\/www\.fxfsource\.com\/collections\/national-teams\/"/);
  assert.match(landing, /<strong>National soccer jerseys<\/strong>/);
  assert.match(landing, /"@type":"ItemList"/);
  assert.match(landing, /1 product/);
  assert.match(landing, /data-collection-filter/);
  assert.match(landing, /\/collections\/argentina\//);
  const cachedCollection = await read('/collections/national-teams/');
  assert.equal(cachedCollection.headers.get('cache-control'), 'public, max-age=0, s-maxage=600');
  assert.match(cachedCollection.headers.get('cache-tag') ?? '', /catalog,product:prod_aaaaaaaaaa,shell/);
  const cachedSitemap = await read('/sitemap.xml');
  assert.equal(cachedSitemap.headers.get('cache-control'), 'public, max-age=0, s-maxage=600');
  assert.ok(cachedSitemap.headers.get('cache-tag')?.split(',').includes('catalog'));
  const oldProduct = await read('/product/argentina-fixture');
  assert.equal(oldProduct.status, 301);
  assert.equal(oldProduct.headers.get('location'), '/products/argentina-fixture');
  assert.equal(oldProduct.headers.get('cache-control'), 'public, max-age=0, s-maxage=600');
  await db.prepare(`INSERT INTO product_slug_redirects (old_slug, product_id)
    SELECT 'former-argentina-fixture', id FROM products WHERE slug = 'argentina-fixture'`).run();
  const oldProductQuery = '?error=Try%20again&ref=a%2Bb&ref=c&utm_source=archive';
  const legacyBases = [site, 'https://fxfsource.com', 'http://www.fxfsource.com', 'http://fxfsource.com'];
  const expectLegacy = async (source, destination) => {
    for (const base of legacyBases) for (const method of ['GET', 'HEAD']) {
      const url = base + source;
      const response = await mf.dispatchFetch(url, { method, redirect: 'manual' });
      if (!destination) {
        assert.equal(response.status, 404, method + ' ' + url);
        assert.equal(response.headers.get('location'), null, method + ' ' + url);
        await response.body?.cancel();
        continue;
      }
      assert.equal(response.status, 301, method + ' ' + url);
      if (/^\/zh(?:-cn)?\/products\/[a-z0-9]/.test(source)) {
        assert.equal(response.headers.get('cache-control'), 'no-store', method + ' ' + url);
      }
      const target = new URL(response.headers.get('location'), url).href;
      assert.equal(target, site + destination, method + ' ' + url);
      await response.body?.cancel();
      const final = await mf.dispatchFetch(target, { method, redirect: 'manual' });
      assert.equal(final.status, 200, method + ' ' + target);
      assert.equal(final.headers.get('location'), null, method + ' ' + target);
      await final.body?.cancel();
    }
  };
  for (const oldPath of ['/product/argentina-fixture', '/product/former-argentina-fixture', '/products/former-argentina-fixture',
    '/zh/products/argentina-fixture', '/zh/products/former-argentina-fixture', '/en/products/former-argentina-fixture',
    '/vi/products/former-argentina-fixture']) {
    await expectLegacy(oldPath + oldProductQuery, '/products/argentina-fixture' + oldProductQuery);
  }
  await expectLegacy('/factory.html?ref=archive', '/factory?ref=archive');
  await expectLegacy('/en/factory', '/factory');
  await expectLegacy('/custom.html');
  await expectLegacy('/pages/custom/');
  await db.prepare(`INSERT INTO pages (title, slug, body_markdown, published, public_id)
    VALUES ('Custom Teamwear', 'custom', 'Custom Teamwear fixture.', 1, 'page_businesscanon')`).run();
  const quoteQuery = '?product_id=jersey-1&ref=one%2Btwo&ref=three';
  const businessSitemap = await html('/sitemap.xml');
  assert.doesNotMatch(businessSitemap, /<loc>[^<]+\/zh(?:-cn)?(?:\/|<)/);
  {
    const guides = [
      '/guides/how-to-order-wholesale-football-jerseys-in-bulk',
      '/guides/how-to-choose-a-wholesale-soccer-jersey-supplier',
      '/guides/how-to-prepare-a-soccer-team-size-breakdown',
    ];
    const bulk = guides[0];
    for (const guide of guides) {
      const page = await html(guide);
      assert.equal((page.match(/<h1[\s>]/g) ?? []).length, 1);
      assert.deepEqual([...page.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(match => match[1]), [site + guide]);
      assert.match(page, /"@type":"Article"/);
      assert.match(page, /"@type":"BreadcrumbList"/);
      assert.match(page, /<table>/);
      assert.match(page, /href="\/products"/);
      assert.match(page, /href="\/collections\/national-teams\/"/);
      assert.match(page, /href="https:\/\/wa\.me\/12025550123\?text=[^"]+" data-whatsapp-inquiry/);
      for (const related of guides.filter(item => item !== guide)) assert.ok(page.includes('href="' + related + '"'));
      assert.equal((businessSitemap.match(new RegExp('<loc>' + site + guide + '</loc>', 'g')) ?? []).length, 1);
      assert.doesNotMatch(page, /href="\/products\/2025-2026-argentina-brazil-split-design-fan-jersey"/);
    }
    for (const method of ['GET', 'HEAD']) {
      const trailingSlash = await mf.dispatchFetch(site + bulk + '/?ref=guide', { method, redirect: 'manual' });
      assert.equal(trailingSlash.status, 301);
      assert.equal(trailingSlash.headers.get('location'), bulk + '?ref=guide');
      await trailingSlash.body?.cancel();
      const missing = await mf.dispatchFetch(site + '/guides/no-such-guide', { method, redirect: 'manual' });
      assert.equal(missing.status, 404);
      await missing.body?.cancel();
    }
    for (const route of ['/', '/products', '/collections/national-teams/']) {
      assert.ok((await html(route)).includes('href="' + bulk + '"'), route);
    }
    assert.ok((await html('/pages/custom')).includes('href="' + guides[2] + '"'));
    assert.ok((await html('/robots.txt')).includes('Sitemap: ' + site + '/sitemap.xml'));
  }
  for (const [source, destination] of [
    ['/zh', '/'], ['/zh/', '/'], ['/zh/products', '/products'], ['/zh/products/', '/products'],
    ['/zh/search?q=fixture', '/search?q=fixture'],
    ['/zh/collections/national-teams/', '/collections/national-teams/'],
    ['/zh/category/legacy-football?year=2026', '/collections/legacy-football/?year=2026'],
  ]) await expectLegacy(source, destination);
  for (const path of ['/contact', '/about', '/factory', '/pages/custom']) {
    await expectLegacy(path + '/', path);
    await expectLegacy(path + '/' + quoteQuery, path + quoteQuery);
    await expectLegacy('/zh' + path + '/' + quoteQuery, path + quoteQuery);
    const page = await html(path + quoteQuery);
    assert.deepEqual([...page.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]), [site + path]);
    assert.deepEqual([...page.matchAll(/<meta property="og:url" content="([^"]+)"/g)].map((m) => m[1]), [site + path]);
    assert.ok(businessSitemap.includes('<loc>' + site + path + '</loc>'));
    assert.ok(!businessSitemap.includes('<loc>' + site + path + '/</loc>'));
    assert.ok(!page.includes('href="' + path + '/"'));
    for (const method of ['POST', 'OPTIONS']) {
      const response = await mf.dispatchFetch(site + path + '/', { method, redirect: 'manual' });
      assert.notEqual(response.status, 301, method + ' ' + path + '/');
      await response.body?.cancel();
    }
  }
  for (const oldPath of ['/product/no-such-product', '/products/no-such-product', '/zh/products/no-such-product',
    '/zh-cn/products/no-such-product', '/categories/no-such-category', '/products/category/no-such-category',
    '/es/products/no-such-product', '/zh-cn', '/zh-cn/', '/zh-cn/products', '/zh-cn/products/argentina-fixture',
    '/zh/pages/no-such-page', '/zh/admin/products', '/zh/collections/national-teams/?page=99']) await expectLegacy(oldPath);

  const reviewCopy = JSON.stringify({ copy: {
    name: '阿根廷球衣', h1: '阿根廷球衣', intro: '球衣介绍', description: '球衣说明',
    quoteNote: '', specifications: '', shippingPayment: '',
  } });
  await db.prepare(`INSERT INTO storefront_translations (locale, entity, public_id, title, slug, publication_json, revision)
    VALUES ('zh-CN', 'product', 'prod_aaaaaaaaaa', '阿根廷球衣', 'old-zh-argentina', ?, 1)`).bind(reviewCopy).run();
  await db.prepare("UPDATE storefront_translations SET slug='zh-argentina' WHERE slug='old-zh-argentina'").run();
  await db.prepare(`INSERT INTO product_slug_redirects (old_slug, product_id)
    SELECT 'former--argentina-fixture', id FROM products WHERE slug = 'argentina-fixture'`).run();
  await expectLegacy('/zh/products/former-argentina-fixture' + oldProductQuery, '/products/argentina-fixture' + oldProductQuery);
  await expectLegacy('/zh/products/former--argentina-fixture' + oldProductQuery, '/products/argentina-fixture' + oldProductQuery);
  await expectLegacy('/zh-cn/products/old-zh-argentina', '/products/argentina-fixture');
  await expectLegacy('/zh-cn/products/zh-argentina' + oldProductQuery, '/products/argentina-fixture' + oldProductQuery);
  await db.prepare("DELETE FROM storefront_translations WHERE entity='product' AND public_id='prod_aaaaaaaaaa'").run();
  const englishFilters = '/collections/national-teams/?team=Argentina&year=2026&type=Player&sleeve=Short+sleeve&tag=Home';
  const filtered = await html(englishFilters);
  assert.doesNotMatch(filtered, /"@type":"CollectionPage"/);
  assert.match(filtered, /name="robots" content="noindex, follow"/);
  assert.equal((await read(englishFilters)).headers.get('cache-control'), 'private, no-store');
  assert.match(filtered, /Argentina Fixture Jersey/);
  assert.match(filtered, /team=Argentina&amp;year=2026&amp;type=Player/);
  assert.doesNotMatch(await html('/collections/national-teams/?team=Brazil'), /href="\/products\/argentina-fixture"/);
  assert.match(await html('/products?tag=Home'), /Argentina Fixture Jersey/);
  assert.doesNotMatch(await html('/products?sleeve=Long+sleeve'), /href="\/products\/argentina-fixture"/);

  // Reproduce automatically generated aliases and old URLs against both catalog entry points.
  const facetFixtures = [
    ['training-jersey', 'Training Jersey', 'Short Sleeve', 'Argentina'],
    ['training-shirt', 'Training Shirt', 'Short sleeve', ' argentina '],
    ['training-vest', 'Training Vest', 'Sleeveless', 'Argentina'],
    ['special-football', 'Special Edition Football Jersey', 'Long Sleeve', 'Argentina'],
    ['special-edition', 'Special Edition Jersey', 'Long sleeve', 'Argentina'],
    ['dark-edition', 'Dark Edition Jersey', 'Long sleeve', 'Argentina'],
    ['anniversary', 'Anniversary Jersey', 'Short Sleeve', 'Argentina'],
    ['world-cup-special', 'World Cup Special Edition Jersey', 'Short Sleeve', 'Argentina'],
  ];
  const facetInsert = db.prepare(`INSERT INTO products
    (name,slug,price_cents,active,public_id,catalog_category_id,team,product_type,sleeve_type)
    VALUES (?,?,1000,1,?,?,?,?,?)`);
  await db.batch(facetFixtures.map(([slug, type, sleeve, team], index) =>
    facetInsert.bind('Facet alias ' + slug, 'facet-alias-' + slug, 'prod_faceta' + index, child.id, team, type, sleeve)));
  const reviewedSlug = 'reviewed-legacy-away-jersey';
  const reviewedId = 'prod_b5trzqhsmc';
  await facetInsert.bind('Reviewed legacy product', reviewedSlug, reviewedId, child.id, 'Argentina',
    'Special Edition Football Jersey', 'Short Sleeve').run();
  const optionsFor = (body, name) => {
    const select = body.match(new RegExp('<select\\b[^>]*\\bname="' + name + '"[^>]*>([\\s\\S]*?)</select>'))?.[1] ?? '';
    return [...select.matchAll(/<option\b[^>]*\bvalue="([^"]*)"[^>]*>/g)].map(match => match[1]);
  };
  for (const path of ['/products', '/collections/national-teams/']) {
    const page = await html(path);
    assert.deepEqual(optionsFor(page, 'sleeve'), ['', 'Long sleeve', 'Short sleeve', 'Sleeveless']);
    assert.equal(optionsFor(page, 'team').filter(team => team.toLowerCase() === 'argentina').length, 1);
    const types = optionsFor(page, 'type');
    for (const type of ['training-shirt', 'training-vest', 'special-edition-jersey', 'anniversary-edition-jersey', 'world-cup-special-edition-jersey']) {
      assert.equal(types.filter(value => value === type).length, 1);
    }
    assert.ok(!types.includes('Training Shirt') && !types.includes('Special Edition Football Jersey') && !types.includes('dark-edition-jersey'));
    assert.ok(!types.includes('third-jersey') && !types.includes('training-apparel') && !types.includes('training-jacket'));
    assert.match(page, /<optgroup\b[^>]*\blabel="Training Wear"/);
    assert.doesNotMatch(page, /<select\b[^>]*\bname="tag"/);
    for (const type of ['Training Jersey', 'Training Shirt', 'training-shirt']) {
      const matched = await html(path + '?' + new URLSearchParams({ type, sleeve: 'Short Sleeve', team: 'ARGENTINA' }));
      assert.match(matched, /facet-alias-training-jersey/);
      assert.match(matched, /facet-alias-training-shirt/);
      assert.doesNotMatch(matched, /facet-alias-training-vest/);
      assert.match(matched, /<option\b[^>]*\bvalue="training-shirt"[^>]*\bselected\b/);
    }
    const special = await html(path + '?type=Special+Edition+Jersey');
    assert.match(special, /facet-alias-special-football/);
    assert.match(special, /facet-alias-special-edition/);
    assert.match(special, /facet-alias-dark-edition/);
    assert.doesNotMatch(special, /facet-alias-world-cup-special/);
    assert.doesNotMatch(special, /reviewed-legacy-away-jersey/);
    assert.match(await html(path + '?type=away-jersey'), /reviewed-legacy-away-jersey/);
    assert.match(await html(path + '?type=Dark+Edition+Jersey'), /facet-alias-dark-edition/);
    assert.match(await html(path + '?type=Anniversary+Jersey'), /facet-alias-anniversary/);
  }
  assert.equal((await db.prepare("SELECT sleeve_type FROM products WHERE slug='facet-alias-training-jersey'").first()).sleeve_type, 'Short Sleeve');
  const reviewedEditor = await html('/admin/products/' + reviewedId + '/edit');
  const selectedType = reviewedEditor.match(/<option\b[^>]*value="([^"]+)" selected>\s*客场球衣（Away Jersey）/);
  assert.equal(selectedType?.[1], 'Away Jersey');
  assert.equal(await resultLocation('/api/admin/products/' + reviewedId, {
    ...data, name: 'Reviewed legacy product', slug: reviewedSlug, product_type: selectedType[1],
  }), '/admin/products');
  assert.equal(await db.prepare('SELECT product_type FROM products WHERE public_id=?').bind(reviewedId).first('product_type'), 'Away Jersey');
  assert.match(await html('/admin/products/' + reviewedId + '/edit'), /value="Away Jersey" selected>\s*客场球衣（Away Jersey）/);
  assert.match(await html('/products?type=away-jersey'), /reviewed-legacy-away-jersey/);
  assert.equal(await resultLocation('/api/admin/products/' + reviewedId, {
    ...data, name: 'Reviewed legacy product', slug: reviewedSlug, product_type: 'Home Jersey',
  }), '/admin/products');
  assert.match(await html('/products?type=home-jersey'), /reviewed-legacy-away-jersey/);
  assert.doesNotMatch(await html('/products?type=away-jersey'), /reviewed-legacy-away-jersey/);
  assert.equal(await resultLocation('/api/admin/products/' + reviewedId, { _action: 'delete' }), '/admin/products');
  await db.batch(facetFixtures.map(([slug]) => db.prepare('DELETE FROM products WHERE slug=?').bind('facet-alias-' + slug)));

  const addShirts = (start, count) => db.batch(Array.from({ length: count }, (_, index) => {
    const i = start + index;
    return db.prepare(`INSERT INTO products(name,slug,price_cents,active,public_id,catalog_category_id,team)
      VALUES (?,?,?,1,?,?,'Paging Team')`).bind('Extra Shirt ' + i, 'extra-shirt-' + i, 1000 + i, 'prod_b' + String(i).padStart(9, '0'), child.id);
  }));
  const productLinks = (page) => new Set([...page.matchAll(/href="(?:\/zh)?\/products\/((?:extra-shirt-\d+)|argentina-fixture)"/g)].map(match => match[1]));
  await addShirts(0, 20);
  for (const path of ['/products', '/collections/argentina/']) {
    const first = await html(path);
    assert.equal(productLinks(first).size, 21, path);
    assert.doesNotMatch(first, /rel="next"/);
    await html(path + '?page=2', 404);
  }
  await addShirts(20, 1);
  assert.equal(productLinks(await html('/products?page=2')).size, 1);
  await addShirts(21, 4);
  for (const path of ['/products', '/collections/argentina/']) {
    const first = productLinks(await html(path));
    const next = productLinks(await html(path + '?page=2'));
    assert.equal(first.size, 21, path);
    assert.equal(next.size, 5, path);
    assert.equal(new Set([...first, ...next]).size, 26, path);
  }
  const filteredPage = '/products?team=Paging+Team&sort=price&dir=asc';
  await expectLegacy('/zh' + filteredPage + '&page=2', filteredPage + '&page=2');
  await expectLegacy('/zh' + filteredPage + '&page=99');
  const filteredFirst = await html(filteredPage);
  assert.match(filteredFirst, /href="\/products\?team=Paging\+Team&amp;sort=price&amp;dir=asc&amp;page=2"[^>]*rel="next"/);
  assert.equal(productLinks(filteredFirst).size, 21);
  assert.deepEqual([...productLinks(await html(filteredPage + '&page=2'))], ['extra-shirt-21', 'extra-shirt-22', 'extra-shirt-23', 'extra-shirt-24']);
  assert.equal(productLinks(await html('/search?q=Extra+Shirt')).size, 21);
  assert.equal(productLinks(await html('/search?q=Extra+Shirt&page=2')).size, 4);
  const page2 = await html('/collections/argentina/?page=2');
  assert.match(page2, /26 products/);
  assert.match(page2, /canonical[^>]+\/collections\/argentina\/\?page=2/);
  for (const [alias, destination] of archivedPages) {
    if (destination !== '/') continue;
    for (const query of ['?page=2&ref=a%2Bb&ref=c', '?sort=price&dir=asc&utm_source=archive', '?dir=asc']) {
      await expectLegacy(alias + query, '/products' + query);
    }
  }
  await html('/collections/argentina/?page=3', 404);
  await db.prepare("INSERT INTO storefront_translations (locale,entity,public_id,title,body) VALUES ('zh-CN','category',?,?,?)")
    .bind(root.public_id, '国家队球衣', '国家队系列介绍。').run();
  await expectLegacy('/zh/collections/national-teams/', '/collections/national-teams/');
  const currentEnglish = await html('/collections/national-teams/');
  assert.doesNotMatch(currentEnglish, /国家队球衣|国家队系列介绍。|(?:href|action)="\/zh\/|hreflang="zh/);

  const old = (url) => read(url).then((response) => [response.status, response.headers.get('location')]);
  assert.deepEqual(await old('/category/legacy-football?year=2026'), [301, '/collections/legacy-football/?year=2026']);
  await expectLegacy('/zh/categories/argentina?tag=Home', '/collections/argentina/?tag=Home');
  assert.deepEqual(await old('/collections/argentina'), [301, '/collections/argentina/']);
  assert.equal(await edit(root, { ...rootFields, description: 'Updated national team collection.' }), '/admin/categories');
  const editedCollection = await html('/collections/national-teams/');
  assert.match(editedCollection, /Updated national team collection\./);
  assert.doesNotMatch(editedCollection, /<strong>National soccer jerseys<\/strong>/);
  assert.equal(await edit(root, { ...rootFields, slug: 'national-jerseys' }), '/admin/categories');
  assert.equal(await edit(root, { ...rootFields, slug: 'national-kits' }), '/admin/categories');
  const oldCategoryQuery = '?sort=price&dir=asc&team=Paging+Team&page=2&utm_campaign=test&ref=a%2Bb&ref=c';
  assert.deepEqual(await old('/categories/national-teams' + oldCategoryQuery),
    [301, '/collections/national-kits/' + oldCategoryQuery]);
  await expectLegacy('/products/category/national-teams', '/collections/national-kits/');
  await expectLegacy('/category/national-teams?page=2&team=Paging+Team&ref=a%2Bb&ref=c', '/collections/national-kits/?page=2&team=Paging+Team&ref=a%2Bb&ref=c');
  const noMatches = '?page=1&team=No+Matching+Team';
  await expectLegacy('/category/national-teams' + noMatches, '/collections/national-kits/' + noMatches);
  await expectLegacy('/category/national-teams?page=2&team=No+Matching+Team');
  await expectLegacy('/categories/national-teams?page=99&team=Paging+Team');
  await expectLegacy('/collections/national-jerseys/?page=99');
  await expectLegacy('/products/category/national-teams?page=99');
  assert.deepEqual(await old('/collections/national-jerseys/'), [301, '/collections/national-kits/']);
  assert.match(await html('/sitemap.xml'), /collections\/national-kits\//);
  assert.doesNotMatch(await html('/sitemap.xml'), /collections\/national-teams\/|\/zh\/collections\//);
  assert.equal(await edit(root, { _action: 'visibility', value: '0' }), '/admin/categories');
  assert.equal((await read('/collections/national-kits/')).headers.get('cache-control'), 'private, no-store');
  await html('/collections/national-kits/', 404);
  await html('/collections/argentina/', 404);
  await expectLegacy('/category/national-teams');
  assert.doesNotMatch(await html('/sitemap.xml'), /collections\/national-kits\/|collections\/argentina\//);
  assert.doesNotMatch(await html('/products/argentina-fixture'), /\/collections\/argentina\//);
  assert.doesNotMatch(await html('/api/products/argentina-fixture'), /"categories":\[[^\]]*"Argentina"/);
  assert.equal(await edit(root, { ...rootFields, slug: 'national-kits', robots_index: '0', robots_follow: '0' }), '/admin/categories');
  assert.match(await html('/collections/national-kits/'), /name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(await html('/sitemap.xml'), /collections\/national-kits\//);
  assert.match(await edit(child, { _action: 'delete' }), /error=/);
  const blockedDelete = await toastMutation('/api/admin/categories/' + child.public_id, { _action: 'delete' });
  assert.equal(blockedDelete.status, 422);
  assert.match((await blockedDelete.json()).error, /仍关联商品/);
  assert.equal(await edit(clubs, { _action: 'delete' }), '/admin/categories');
  await html('/collections/clubs/', 404);
  await html('/collections/does-not-exist/', 404);

  const bilingual = {
    name: 'Training Wear', name_zh: '训练服', slug: 'training-wear',
    description: 'Browse training shirts.', description_zh: '查看训练服系列。',
    seo_title: 'Soccer Training Wear', meta_description: 'Explore our soccer training wear collection.',
    seo_title_zh: '足球训练服系列', meta_description_zh: '查看适合球队的足球训练服。',
  };
  const training = await create(bilingual);
  const youthFields = { name: 'Youth Training', name_zh: '青少年训练服', slug: 'youth-training', parent_id: training.public_id };
  const youth = await create(youthFields);
  await db.batch([
    db.prepare("INSERT INTO products(name,slug,price_cents,active,public_id,catalog_category_id) VALUES ('Youth fixture','youth-fixture',1000,1,'prod_cccccccccc',?)").bind(youth.id),
    db.prepare("INSERT INTO products(name,slug,price_cents,active,public_id) VALUES ('Draft fixture','draft-fixture',1000,0,'prod_dddddddddd')"),
    db.prepare("INSERT INTO product_categories SELECT id, ? FROM products WHERE slug IN ('youth-fixture','draft-fixture')").bind(youth.id),
  ]);
  const matched = await html('/admin/categories?q=' + encodeURIComponent('青少年训练服'));
  assert.match(matched, /Training Wear/);
  assert.match(matched, /Youth Training/);
  assert.doesNotMatch(matched.match(/<table[^>]*>[\s\S]*?<\/table>/u)?.[0] ?? '', /National Team Jerseys/);
  const youthRow = matched.match(new RegExp('<tr[^>]+id="category-row-' + youth.id + '"[^>]*>[^]*?</tr>'))?.[0] ?? '';
  assert.match(youthRow, /data-label="直接关联商品数"[^>]*>2<\/td>/);
  assert.match(youthRow, /data-label="已上架商品数"[^>]*>1<\/td>/);
  const bilingualForm = await html('/admin/categories/' + training.public_id + '/edit');
  for (const field of ['name','description','seo_title','meta_description']) {
    assert.equal(bilingualForm.split('name="' + field + '_zh"').length - 1, 1);
    assert.ok(!bilingualForm.includes('name="' + field + '"'));
  }
  assert.match(bilingualForm, /name="name_zh"[^>]*value="训练服"/);
  assert.match(bilingualForm, /name="seo_title_zh"[^>]*value="足球训练服系列"/);
  assert.match(bilingualForm, /type="url" readonly[^>]*data-category-canonical/);
  assert.match(bilingualForm, /href="https:\/\/www\.fxfsource\.com\/collections\/training-wear\/"/);
  assert.match(await html('/collections/training-wear/'), /<title>Soccer Training Wear<\/title>/);
  await expectLegacy('/zh/collections/training-wear/', '/collections/training-wear/');
  assert.equal(await edit(training, { name_zh: '足球训练服', description_zh: '更新后的介绍。', seo_title_zh: '训练服新品' }), '/admin/categories');
  const editedBilingualForm = await html('/admin/categories/' + training.public_id + '/edit');
  assert.match(editedBilingualForm, /name="seo_title_zh"[^>]*value="训练服新品"/);
  assert.match(editedBilingualForm, /更新后的介绍。/);
  assert.match(await html('/collections/training-wear/'), /<title>Soccer Training Wear<\/title>/);
  assert.equal((await collection('training-wear')).description, bilingual.description);

  const direct = { single_copy: '1', name_zh: 'Summer Kits', slug: 'summer-kits', description_zh: 'Original English.', seo_title_zh:'Summer Kits for Clubs', meta_description_zh:'Exact meta.' };
  const summer = await create(direct);
  assert.equal((await job(summer.id)).manual, 1);
  assert.equal(summer.name, direct.name_zh);
  assert.equal(summer.description, direct.description_zh);
  assert.equal(summer.meta_description, direct.meta_description_zh);
  assert.equal(await edit(summer, {...direct, seo_title_zh:'Updated Summer Kits'}), '/admin/categories');
  assert.match(await html('/collections/summer-kits/'), /<title>Updated Summer Kits<\/title>/);
  assert.equal(await edit(summer, {...direct, name_zh:'夏季球衣', seo_title_zh:'Exact headline'}), '/admin/categories');
  assert.equal((await collection('summer-kits')).name, 'Summer Kits');
  assert.equal((await collection('summer-kits')).seo_title, 'Exact headline');
  const newForm = await html('/admin/categories/new');
  assert.match(newForm, /name="name_zh"[^>]*required/);
  for (const page of [newForm, bilingualForm]) {
    assert.match(page, /name="single_copy" value="1"/);
    assert.doesNotMatch(page, /data-en-fields|data-manual-en|英文内容预览/);
  }
  assert.match(await resultLocation('/api/admin/categories', { name_zh: ' ' }), /error=/);
  assert.equal(await resultLocation('/api/admin/categories', { name_zh: '复古球衣', name:'Retro Jerseys' }), '/admin/categories');
  assert.match(await edit(training, { ...bilingual, name_zh: '', seo_title_zh: '', meta_description_zh: '' }), /error=/);
  const clearedTraining = await html('/admin/categories/' + training.public_id + '/edit');
  assert.match(clearedTraining, /训练服新品/);
  assert.match(await html('/collections/training-wear/'), /<title>Soccer Training Wear<\/title>/);
  assert.equal(await edit(youth, { ...youthFields, name: 'Youth Training Tops' }), '/admin/categories');
  assert.match(await html('/collections/youth-training/'), /Youth Training Tops/);

  const oldThirdLevel = await db.prepare("INSERT INTO categories(name,slug,public_id,parent_id) VALUES ('Legacy depth','legacy-depth','cat_zzzzzzzzzz',?) RETURNING id").bind(youth.id).first();
  await db.prepare("UPDATE products SET catalog_category_id=? WHERE slug='youth-fixture'").bind(oldThirdLevel.id).run();
  const legacyEditor = await html('/admin/products/prod_cccccccccc/edit');
  assert.match(legacyEditor, /value="cat_zzzzzzzzzz" selected/);
  assert.equal(await resultLocation('/api/admin/products/prod_cccccccccc', {
    name: 'Youth fixture', price: '10', active: 'on', primary_category: 'keep-legacy', team: 'Edited Club',
  }), '/admin/products');
  const legacyAfter = await db.prepare("SELECT catalog_category_id,team FROM products WHERE slug='youth-fixture'").first();
  assert.deepEqual(legacyAfter, { catalog_category_id: oldThirdLevel.id, team: 'Edited Club' });
  assert.match(await resultLocation('/api/admin/products', { name: 'Invalid fixture', primary_category: 'keep-legacy' }), /error=/);
  const freeChild = await create({ name: 'Unassigned Training', slug: 'free-child', parent_id: training.public_id });
  assert.equal(await edit(freeChild, { _action: 'delete' }), '/admin/categories');
  assert.equal(await collection('free-child'), null);

  // Preserve published IDs and links while repairing an old Chinese-only category.
  await db.prepare("DELETE FROM category_slug_redirects WHERE slug='national-teams' AND category_id=?").bind(root.id).run();
  await db.prepare("INSERT INTO categories(name,slug,public_id) VALUES ('国家队','category','cat_natz123456')").run();
  const national = await collection('category');
  assert.match(await html('/collections/category/'), /name="robots" content="noindex, follow"/);
  assert.match(await html('/admin/categories'), /标准分类与历史映射预览/);
  assert.match(await resultLocation('/api/admin/categories', { name_zh: '国家队' }), /error=/);
  const retryTranslation = row => edit(row, { _action: 'retry-translation' });
  assert.match(await retryTranslation(national), /error=/);
  assert.equal(await edit(national, { name_zh: '国家队' }), '/admin/categories');
  await until(() => job(national.id), value => value?.status === 'done');
  assert.equal((await collection('category')).name, 'National Teams');
  assert.equal(await edit(national, { name_zh: '国家队', slug: 'national-teams' }), '/admin/categories');
  assert.equal((await collection('national-teams')).id, national.id);
  assert.deepEqual(await old('/collections/category/?team=Argentina'), [301, '/collections/national-teams/?team=Argentina']);
  await expectLegacy('/category/category?page=99');
  await expectLegacy('/products/category/category?page=99');
  assert.match(await html('/admin/categories'), /国家队<\/span>\s*<span[^>]*>National Teams/);

  assert.equal(await resultLocation('/api/admin/categories', { name_zh: '俱乐部球队' }), '/admin/categories');
  const seedRoot = () => db.batch(unstable_splitSqlQuery(readFileSync(path('scripts/ensure-football-leagues.sql'), 'utf8')).map(sql => db.prepare(sql)));
  await seedRoot();
  await seedRoot();
  assert.equal((await db.prepare("SELECT count(*) AS n FROM categories WHERE slug='football-leagues'").first()).n, 1);
  assert.match(await resultLocation('/api/admin/categories', {name_zh:'足球联赛'}), /error=/);
  const clubTeams = await collection('club-teams');
  const leagues = await collection('football-leagues');
  assert.equal(clubTeams.name, 'Club Teams');
  assert.equal(leagues.name, 'Football Leagues');
  const premier = await create({ name_zh:'英超联赛', name:'Premier League', slug:'premier-league', parent_id: leagues.public_id });
  const united = await create({ name_zh:'曼联', name:'Manchester United', slug:'manchester-united', parent_id: premier.public_id });
  assert.equal(united.parent_id, premier.id);
  const arsenal = await create({ name_zh:'阿森纳', name:'Arsenal', slug:'arsenal', parent_id: premier.public_id });
  const clubEditor = '/admin/products/prod_cccccccccc/edit';
  const clubForm = await html(clubEditor);
  assert.ok(clubForm.includes(`data-parent="${premier.id}" value="${arsenal.public_id}"`));
  assert.equal(await resultLocation('/api/admin/products/prod_cccccccccc', {
    name: 'Youth fixture', price:'10', active:'on', primary_category:leagues.public_id,
    subcategory:premier.public_id, third_category:united.public_id,
  }), '/admin/products');
  assert.match(await html('/admin/products?linkedCategory=' + united.public_id), /Youth fixture/);
  assert.ok((await html(clubEditor)).includes(`data-parent="${premier.id}" value="${united.public_id}" selected`));
  assert.match(await html('/collections/premier-league/'), /Youth fixture/);
  assert.match(await html('/collections/manchester-united/'), /BreadcrumbList/);
  assert.match(await edit(united, {_action:'delete'}), /error=/);
  assert.match(await edit(premier, {name:'Premier League', parent_id:united.public_id}), /error=/);
  assert.match(await edit(leagues, {_action:'delete'}), /error=/);
  assert.ok((await html('/admin/categories/new?parent=' + premier.public_id)).includes(`value="${premier.public_id}" selected`));
  assert.equal(await resultLocation('/api/admin/categories', { name_zh: '西甲联赛', parent_id: leagues.public_id }), '/admin/categories');
  assert.match(await resultLocation('/api/admin/categories', { name_zh: '皇家马德里', parent_id: leagues.public_id }), /error=/);
  assert.equal(await resultLocation('/api/admin/categories', { name_zh: '皇家马德里', parent_id: clubTeams.public_id }), '/admin/categories');
  assert.equal((await collection('real-madrid')).parent_id, clubTeams.id);
  assert.match(await edit(clubTeams, { _action: 'delete' }), /error=/);

  assert.equal(await resultLocation('/api/admin/categories', { name_zh: '国际训练球衣', parent_id: national.public_id }), '/admin/categories');
  const translatedSlug = await until(() => collection('international-training-kits'), Boolean);
  assert.equal(translatedSlug.name, 'International Training Kits');
  assert.equal(translatedSlug.parent_id, national.id);
  if (process.env.FXF_BROWSER_DRIVER_MODULE) {
    const { chromium } = await import(process.env.FXF_BROWSER_DRIVER_MODULE);
    const browser = await chromium.launch({ executablePath: process.env.FXF_CHROMIUM_EXECUTABLE || undefined });
    try {
      const page = await browser.newPage({ serviceWorkers: 'block' });
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== site || route.request().method() !== 'GET') return route.abort();
        const response = await read(url.pathname + url.search);
        await route.fulfill({ status: response.status, contentType: response.headers.get('content-type') || 'text/plain',
          body: Buffer.from(await response.arrayBuffer()) });
      });
      const primary = page.locator('select[name=primary_category]');
      const second = page.locator('select[name=subcategory]');
      const third = page.locator('select[name=third_category]');
      await page.goto(site + '/admin/products/new');
      assert.ok(await third.isHidden());
      await primary.selectOption(leagues.public_id);
      await second.selectOption(premier.public_id);
      assert.ok(await third.isVisible());
      await third.selectOption(arsenal.public_id);
      assert.equal(await third.inputValue(), arsenal.public_id);
      await primary.selectOption(national.public_id);
      await second.selectOption(translatedSlug.public_id);
      assert.ok(await third.isHidden() && await third.isDisabled());
      assert.equal(await third.inputValue(), '');
      await primary.selectOption(leagues.public_id);
      await second.selectOption(premier.public_id);
      assert.ok(await third.isVisible() && await third.isEnabled());
      await page.goto(site + clubEditor);
      assert.ok(await third.isVisible());
      assert.equal(await third.inputValue(), united.public_id);
    } finally {
      await browser.close();
    }
  }
  const argentina = await collection('argentina');
  const argentinaCopy = { name_zh: '阿根廷', parent_id: national.public_id, description_zh: '查看阿根廷球衣。', seo_title_zh: '阿根廷足球球衣', meta_description_zh: '浏览阿根廷足球球衣系列。' };
  await db.prepare("INSERT INTO category_translation_jobs(category_id,revision,status) VALUES (?,'auto-fixture','done')").bind(argentina.id).run();
  await db.prepare("INSERT INTO products(name,slug,price_cents,active,public_id,catalog_category_id) VALUES ('Argentina Taxonomy Fixture','tax-fixture',990,1,'prod_taxfx12345',?)").bind(argentina.id).run();
  const oldArgLinks = await baseline();
  assert.equal(await edit(argentina, argentinaCopy), '/admin/categories');
  await until(() => job(argentina.id), value => value?.status === 'done');
  assert.deepEqual(await baseline(), oldArgLinks);
  const english = await html('/collections/argentina/');
  assert.match(english, /<html lang="en">/);
  assert.match(english, /Argentina Football Shirts for Teams and Retailers/);
  assert.match(english, /Browse the Argentina football shirt collection\./);
  assert.match(english, /rel="canonical" href="https:\/\/www\.fxfsource\.com\/collections\/argentina\/"/);
  assert.match(english, /Argentina Taxonomy Fixture/);
  assert.doesNotMatch(english, /data-language-switch|hreflang=|查看阿根廷球衣/);
  assert.match(await html('/collections/national-teams/'), /Argentina Taxonomy Fixture/);
  assert.match(await html('/sitemap.xml'), /https:\/\/www\.fxfsource\.com\/collections\/argentina\//);
  const editorPath = `/admin/categories/${argentina.public_id}/edit`;
  const normalForm = await html(editorPath);
  assert.match(normalForm, /当前状态 · 翻译完成/);
  assert.doesNotMatch(normalForm, /name="english_|重新尝试翻译|保存上述人工译文/);
  assert.equal(await edit(argentina, { ...argentinaCopy, description_zh: '模拟额度不足' }), '/admin/categories');
  await until(() => job(argentina.id), value => value?.status === 'failed');
  assert.match((await job(argentina.id)).error, /402/);
  assert.equal((await collection('argentina')).description, 'Browse the Argentina football shirt collection.');
  assert.match(await html(editorPath), /重新尝试翻译/);
  assert.match(await html(editorPath), /模拟额度不足/);
  assert.equal(await retryTranslation(argentina), editorPath);
  await until(() => job(argentina.id), value => value?.status === 'failed');
  assert.equal(await edit(argentina, { ...argentinaCopy, description_zh: '模拟超时' }), '/admin/categories');
  await until(() => job(argentina.id), value => value?.status === 'pending' && value.attempts === 1 && /504/.test(value.error));
  assert.equal((await collection('argentina')).description, 'Browse the Argentina football shirt collection.');
  assert.equal(await edit(argentina, argentinaCopy), '/admin/categories');
  await until(() => job(argentina.id), value => value?.status === 'done');
  assert.match(await retryTranslation(argentina), /error=/);
  await db.prepare("UPDATE categories SET description='Handwritten English description.' WHERE id=?").bind(argentina.id).run();
  await db.prepare('UPDATE category_translation_jobs SET manual=1 WHERE category_id=?').bind(argentina.id).run();
  assert.equal(await edit(argentina, { ...argentinaCopy, description_zh: '更新中文原文。' }), '/admin/categories');
  assert.equal((await job(argentina.id)).status, 'stale');
  await db.prepare("UPDATE category_translation_jobs SET status='failed' WHERE category_id=?").bind(argentina.id).run();
  assert.match(await retryTranslation(argentina), /error=/);
  assert.doesNotMatch(await html(editorPath), /重新尝试翻译/);
  assert.equal((await collection('argentina')).description, 'Handwritten English description.');
  const insertPageProducts = (first, last) => db.batch(Array.from({ length: last - first + 1 }, (_, i) => {
    const number = String(first + i).padStart(2, '0');
    return db.prepare('INSERT INTO products (name, slug, price_cents, active, public_id) VALUES (?, ?, 1000, ?, ?)')
      .bind('Paging fixture ' + number, 'paging-fixture-' + number, number === '42' ? 0 : 1, 'prod_pgfixture' + number);
  }));
  const pagingUrl = '/admin/products?status=active&q=Paging+fixture&sort=name&dir=asc';
  const pagingNames = (page) => [...page.matchAll(/>Paging fixture (\d{2})<\/span>/g)].map((match) => Number(match[1]));
  await insertPageProducts(1, 20);
  const singlePage = await html(pagingUrl);
  assert.equal(pagingNames(singlePage).length, 20);
  assert.doesNotMatch(singlePage, /rel="next"/);
  await insertPageProducts(21, 42);
  const firstPage = await html(pagingUrl);
  const secondPage = await html(pagingUrl + '&page=2');
  const thirdPage = await html(pagingUrl + '&page=3');
  assert.match(firstPage, /href="\/admin\/products\?status=active&amp;q=Paging\+fixture&amp;sort=name&amp;dir=asc&amp;page=2"[^>]*rel="next"/);
  assert.deepEqual(pagingNames(firstPage), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.deepEqual(pagingNames(secondPage), Array.from({ length: 20 }, (_, i) => i + 21));
  assert.deepEqual(pagingNames(thirdPage), [41]);

  await db.prepare("INSERT INTO categories (name, slug, public_id) VALUES ('Argentina Jerseys', 'argentina-national-team', 'cat_season_order')").run();
  const seasonFixtures = [
    ['argentina-2026-special-edition-14-fine-stripe-player-version-football-shirt', 'Legacy Season 2026 fixture', null, 1500, 1, 'prod_season2026'],
    ['2024-2025-argentina-royal-blue-away-jersey', 'Season 2025 fixture', 2025, 1700, 1, 'prod_season2025'],
    ['2024-argentina-green-geometric-goalkeeper-jersey', 'Season 2024 fixture', 2024, 1200, 1, 'prod_season2024'],
    ['season-unknown-fixture', 'Season unknown fixture', null, 1000, 1, 'prod_seasonunknown'],
    ['2024-argentina-brushstroke-special-edition-jersey', 'Unpublished season fixture', 2024, 1000, 0, 'prod_seasoninactive'],
  ];
  await db.batch(seasonFixtures.map(row => db.prepare(`INSERT INTO products
    (slug, name, release_year, price_cents, active, public_id, catalog_category_id)
    VALUES (?, ?, ?, ?, ?, ?, (SELECT id FROM categories WHERE slug = 'argentina-national-team'))`).bind(...row)));
  const namesIn = (page, fixtureNames) => fixtureNames.map(name => {
    const index = page.indexOf(name);
    assert.notEqual(index, -1, name);
    return index;
  });
  const years = ['Legacy Season 2026 fixture', 'Season 2025 fixture', 'Season 2024 fixture'];
  const argentinaPage = '/collections/argentina-national-team/';
  for (const route of ['/products', argentinaPage]) {
    const positions = namesIn(await html(route), years);
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b), route);
  }
  const categoryPage = await html(argentinaPage);
  const directory = categoryPage.match(/<section class="buying-links"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(directory);
  const directoryPositions = namesIn(directory, years);
  assert.deepEqual(directoryPositions, [...directoryPositions].sort((a, b) => a - b));
  assert.doesNotMatch(directory, /Season unknown fixture|Unpublished season fixture/);
  assert.ok(categoryPage.indexOf('Season 2024 fixture') < categoryPage.indexOf('Season unknown fixture'));
  const byPrice = namesIn(await html(argentinaPage + '?sort=price&dir=asc'), ['Season unknown fixture', years[2], years[0], years[1]]);
  assert.deepEqual(byPrice, [...byPrice].sort((a, b) => a - b));
  assert.doesNotMatch(await html(argentinaPage + '?sort=price&dir=asc'), /id="argentina-buying-links"/);
  assert.match(await html('/products/' + seasonFixtures[0][0]), /href="\/guides\/how-to-order-wholesale-football-jerseys-in-bulk"/);

  console.log('Collection integration passed: migration baseline, permissions, category admin, product admin pagination, media, primary review, legacy links, all facets, pagination, bilingual storefront, SEO, redirects and invalidation.');
} finally {
  await mf.dispose();
}
