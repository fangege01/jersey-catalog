import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { parse } from 'parse5';
import { unstable_splitSqlQuery } from 'wrangler';
import { hashPassword } from '../../src/features/auth/password.ts';
import { richProductValue } from '../../src/features/products/richFormat.ts';

const site = 'https://www.fxfsource.com';
const path = (name) => fileURLToPath(new URL('../../' + name, import.meta.url));
const mf = new Miniflare({
  host: '127.0.0.1', port: 0, modules: true,
  scriptPath: path('dist/server/entry.mjs'), modulesRoot: path('dist/server'),
  assets: { directory: path('dist/client'), binding: 'ASSETS', routerConfig: { has_user_worker: true } },
  compatibilityDate: '2026-07-20', compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['DB'], r2Buckets: ['BUCKET', 'FILES'], kvNamespaces: ['SESSION'],
  bindings: { AUTH_SECRET: randomUUID(), CANONICAL_ORIGIN: site },
});

try {
  const db = await mf.getD1Database('DB');
  for (const name of readdirSync(path('migrations')).filter(name => name.endsWith('.sql')).sort()) {
    if (name === '0057_manual_product_seo.sql') {
      await db.prepare(`INSERT INTO products (name, slug, description, price_cents, active, public_id)
        VALUES ('Legacy Jersey', 'legacy-jersey', 'A **navy** soccer jersey.', 1200, 1, 'prod_aaaaaaaaaaaaaaaaaaaa')`).run();
      await db.prepare(`INSERT INTO products (name, slug, price_cents, active, public_id) VALUES
        ('2026 Club Home Jersey!', NULL, 1200, 1, 'prod_bbbbbbbbbbbbbbbbbbbb'),
        ('2026 Club Home Jersey?', NULL, 1200, 1, 'prod_cccccccccccccccccccc')`).run();
    }
    await db.batch(unstable_splitSqlQuery(readFileSync(path('migrations/' + name), 'utf8')).map(sql => db.prepare(sql)));
  }
  const password = randomUUID();
  await db.prepare("INSERT INTO settings (key,value) VALUES ('setup_complete','1'), ('admin_password_hash',?), ('store_name','FXF')").bind(await hashPassword(password)).run();
  await db.prepare("INSERT INTO settings (key,value) VALUES ('whatsapp_number','12025550123'), ('site_content:contact:en',?)")
    .bind(JSON.stringify({ contactEmail: 'sales@example.test' })).run();
  const origin = (await mf.ready).origin;
  const read = (url, headers) => fetch(origin + url, { redirect: 'manual', headers });
  const post = (url, body, cookie) => fetch(origin + url, {
    redirect: 'manual', method: 'POST', body, headers: { origin, ...(cookie && { cookie }) },
  });
  const login = await post('/admin/login', new URLSearchParams({ password }));
  if (process.env.MINSHOP_THEME === 'teal' || !process.env.MINSHOP_THEME) {
    const fixtures = ['France', 'Brazil', 'Germany', 'Argentina', ...Array(9).fill('United'), 'Hidden'];
    await db.batch(fixtures.map((team, i) => db.prepare(
      "INSERT INTO products(public_id,slug,name,team,price_cents,wholesale_prices,active,created_at) VALUES(?,?,?,?,1700,'[1500,1300,1200]',?,(SELECT MAX(created_at) FROM products))",
    ).bind('prod_test' + String(i).padStart(6, '0'), 'featured-' + i, team + ' Jersey ' + i, team, Number(team !== 'Hidden'))));
    const stages = ['Jersey Sewing & Customization', 'Jersey Quality Inspection', 'Organized Jersey Stock', 'Packing & Dispatch'];
    for (const [index, title] of stages.entries()) {
      const media = await db.prepare("INSERT INTO media(image_key,original_name,public_id) VALUES(?, 'stage.webp', ?) RETURNING id")
        .bind('media/stage-' + index + '.webp', 'med_aaaaaaaaa' + index).first();
      await db.prepare('INSERT INTO factory_gallery_items(image_id,title_en,body_en,alt_en,position,visible) VALUES(?,?,?,?,?,1)')
        .bind(media.id, title, '', title, index).run();
    }
    const home = await (await read('/')).text();
    assert.equal(home.split('id="supply-quality"').length, 2);
    const order = home.indexOf('id="order-options"');
    const processStart = home.indexOf('id="supply-quality"');
    assert.ok(order > 0 && order < processStart && processStart < home.indexOf('id="team-order"'));
    assert.ok(home.indexOf('Featured jerseys') > 0 && home.indexOf('Featured jerseys') < order);
    const preview = home.split('id="supply-quality"')[1].split('</section>')[0];
    assert.match(preview, /From production to delivery/);
    assert.equal(preview.match(/loading="lazy"/g)?.length, 4);
    assert.match(preview, /href="\/factory"/);
    await db.prepare("DELETE FROM factory_gallery_items WHERE image_id IN (SELECT id FROM media WHERE original_name='stage.webp')").run();
    await db.prepare("DELETE FROM media WHERE original_name='stage.webp'").run();
    const links = [...home.matchAll(/href="\/products\/featured-(\d+)"/g)].map(m => Number(m[1]));
    assert.equal(new Set(links).size, 8);
    assert.equal(new Set(links.slice(0, 5).map(i => fixtures[i])).size, 5);
    assert.ok(!links.includes(13));
    // Same-second imports must not let older rows displace the most recent fill-ins.
    assert.deepEqual(links, [12, 3, 2, 1, 0, 4, 11, 10]);
    assert.ok(home.includes('$12.00') && home.includes('$17.00') && home.includes('200+ pcs'));
    await db.batch(fixtures.map((_, i) => db.prepare('DELETE FROM products WHERE slug=?').bind('featured-' + i)));
  }
  const cookie = login.headers.getSetCookie().find(value => value.startsWith('admin_session='))?.split(';')[0];
  assert.ok(cookie);
  {
    const url = '/admin/site-content?section=home';
    const editor = await (await read(url, { cookie })).text();
    assert.ok(editor.includes('新增问答') && editor.includes('询价时需要提供哪些资料'));
    const submit = data => post(url, data, cookie);
    const faqForm = (ids, baseline) => {
      const data = new FormData();
      for (const [name, value] of Object.entries({ _action: 'copy', group: 'faq-copy', faqTitle: 'Order questions', faqBaseline: baseline }))
        data.set(name, value);
      ids.forEach((id, i) => {
        data.append('faqId', id);
        data.append('faqQuestion', 'Question ' + (i + 1));
        data.append('faqAnswer', 'Answer ' + (i + 1) + ' <script>test</script>');
      });
      return data;
    };
    assert.equal((await submit(faqForm(Array(10).fill('new'), '1,2,3'))).status, 303);
    const html = await (await read('/')).text();
    assert.ok(html.includes('Question 10') && html.includes('Answer 10 &lt;script'));
    assert.ok((await (await read(url, { cookie })).text()).includes('Question 10'));
    const order = '4,5,6,7,8,9,10,11,12,13';
    const broken = faqForm(['4'], order);
    broken.delete('faqAnswer');
    assert.equal((await submit(broken)).status, 400);
    assert.equal((await submit(faqForm(['13','4'], order))).status, 303);
    const latest = JSON.parse(await db.prepare("SELECT value FROM settings WHERE key='site_content:home:en'").first('value'));
    assert.equal(latest.faqOrder, '13,4');
    assert.equal(latest.question5, undefined);
    assert.equal((await submit(faqForm([], '13,4'))).status, 303);
    assert.ok(!(await (await read('/')).text()).includes('id="home-faq-title"'));
    await db.prepare("DELETE FROM settings WHERE key IN ('site_content:home:en','site_content:home:zh-CN','site_content_sync:home')").run();
  }
  const saved = (response) => {
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/admin/products');
  };
  const meta = 'Argentina home jersey with a sky-blue and white design. '.repeat(4).trim();
  const fields = { name: 'Argentina Home Jersey', description: 'A **sky-blue** soccer jersey.', active: 'on',
    price: '14', wholesale_10: '12', wholesale_50: '10', wholesale_200: '9',
    slug: ' Argentina & HOME 2026 ', seo_title: 'Argentina Home Jersey | FXF', meta_description: meta };
  const form = (overrides = {}) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ ...fields, ...overrides })) data.set(key, value);
    return data;
  };
  const create = form();
  const photo = new File([readFileSync(path('public/teal/football-kits-540.webp'))], 'IMG_001.webp', { type: 'image/webp' });
  create.set('image', photo);
  create.set('image_filename', 'Argentina Jersey FRONT.webp');
  create.set('alt', 'Argentina home jersey front view');
  create.set('image_title', 'Argentina jersey front');
  create.set('image_caption', 'Sky-blue and white jersey viewed from the front.');
  const newForm = await (await read('/admin/products/new', { cookie })).text();
  for (const field of ['seo_title', 'meta_description', 'slug']) assert.ok(newForm.includes(`name="${field}"`));
  for (const field of ['image_filename', 'alt']) assert.ok(newForm.includes(`name="${field}"`));
  assert.doesNotMatch(newForm, /name="image_(?:title|caption)"/);
  saved(await post('/api/admin/products', create, cookie));
  const row = await db.prepare("SELECT * FROM products WHERE slug='argentina-home-2026'").first();
  assert.equal(row.seo_title, fields.seo_title);
  assert.equal(row.meta_description, meta);
  assert.deepEqual(JSON.parse(row.wholesale_prices), [1200, 1000, 900]);
  await db.prepare(`INSERT INTO pages (title, slug, body_markdown, published, public_id)
    VALUES ('Custom Teamwear', 'custom', 'Custom Teamwear fixture.', 1, 'page_businesscanon')`).run();
  const getSchemas = (html) => [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)]
    .flatMap(([, json]) => {
      const schema = JSON.parse(json);
      return schema['@graph'] ?? [schema];
    });
  const forType = (schemas, type) => schemas.filter(node => node['@type'] === type);
  const organization = site + '/#organization';
  const website = site + '/#website';
  const home = await (await read('/')).text();
  const homeNodes = getSchemas(home);
  assert.equal(forType(homeNodes, 'Organization').length, 1);
  assert.equal(forType(homeNodes, 'Organization')[0]['@id'], organization);
  assert.equal(forType(homeNodes, 'WebSite').length, 1);
  assert.equal(forType(homeNodes, 'WebSite')[0]['@id'], website);
  assert.deepEqual(forType(homeNodes, 'WebSite')[0].publisher, { '@id': organization });
  for (const route of ['/about', '/factory', '/pages/custom', '/contact']) {
    const response = await read(route);
    assert.equal(response.status, 200, route);
    const nodes = getSchemas(await response.text());
    assert.equal(nodes.filter(node => node.about?.['@id'] === organization && node.url === site + route
      && node.isPartOf?.['@id'] === website).length, 1, route);
    const ids = nodes.map(node => node['@id']).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, route);
    assert.equal(forType(nodes, 'ContactPoint').length, route === '/contact' ? 1 : 0);
    if (route === '/contact') {
      const [contact] = forType(nodes, 'ContactPoint');
      assert.equal(contact['@id'], site + '/#wholesale-contact');
      assert.equal(contact.telephone, '+12025550123');
      assert.equal(contact.email, 'sales@example.test');
      const [entity] = forType(nodes, 'Organization');
      assert.equal(entity['@id'], organization);
      assert.deepEqual(entity.contactPoint, { '@id': contact['@id'] });
    }
  }
  for (const [route, kind, expected] of [
    ['/products', 'catalog', ['How to request a bulk jersey quote', 'Product links:', 'Quantity per style:', 'Size Breakdown:']],
    ['/pages/custom', 'custom', ['Custom soccer jersey orders for clubs and teams', 'Club or team:', 'Team Order Quantity:', 'Custom Names & Numbers:', 'Sponsor Logo:']],
  ]) {
    const result = await read(route);
    assert.equal(result.status, 200, route);
    const html = await result.text();
    const section = html.match(new RegExp(`<section[^>]*data-procurement-guide="${kind}"[^>]*>[\\s\\S]*?</section>`))?.[0];
    assert.ok(section, route);
    const quote = new URL(section.match(/href="(https:\/\/wa\.me\/[^"]+)"/)?.[1] ?? '');
    assert.equal(quote.pathname, '/12025550123', route);
    assert.match(section, /data-whatsapp-inquiry/);
    assert.ok(section.includes(expected[0]), route);
    const message = quote.searchParams.get('text');
    for (const label of expected.slice(1)) assert.ok(message.includes(label), route);
    const canonical = site + (kind === 'catalog' ? '/products' : '/pages/custom');
    assert.ok(message.endsWith(canonical), route);
    if (kind === 'custom') assert.match(html, /Custom Teamwear fixture\./);
  }
  const filteredCatalog = await (await read('/products?sort=price')).text();
  assert.doesNotMatch(filteredCatalog, /data-procurement-guide="catalog"/);
  assert.match(home.match(/href="\/products\/argentina-home-2026" class="card-link"[^]*?<\/li>/)?.[0] ?? '', /9\.00[\s\S]*?USD \/ pc[\s\S]*?200\+ pcs/);
  assert.doesNotMatch(home, /data-language-switch|data-mobile-language|hreflang="zh|href="\/zh(?:-cn)?(?:\/|")/);
  for (const [source, target] of [['/zh', '/'], ['/zh/products', '/products'], ['/zh/pages/custom', '/pages/custom']]) {
    const response = await read(source);
    assert.equal(response.status, 301, source);
    assert.equal(response.headers.get('location'), site + target);
    await response.body?.cancel();
  }
  const gallery = async () => (await db.prepare('SELECT * FROM product_images WHERE product_id=? ORDER BY position')
    .bind(row.id).all()).results;
  const [initial] = await gallery();
  assert.match(initial.image_key, /\/argentina-home-2026-01-[a-f0-9]{20}\.webp$/);
  assert.equal(initial.seo_alias, null);
  assert.equal(initial.title, null);
  assert.equal(initial.caption, null);
  const historicalAlias = `seo/${initial.public_id}/aaaaaaaaaaaaaaaaaaaa/argentina-jersey-front.webp`;
  await db.batch([
    db.prepare('UPDATE product_images SET seo_alias=?, title=?, caption=? WHERE id=?').bind(
      historicalAlias, 'Argentina jersey front', 'Sky-blue and white jersey viewed from the front.', initial.id),
    db.prepare('INSERT INTO product_image_url_aliases(alias_key,image_key) VALUES (?,?)').bind(historicalAlias, initial.image_key),
  ]);
  const [primary] = await gallery();
  assert.match(primary.seo_alias, /\/argentina-jersey-front\.(?:png|webp)$/);
  assert.equal(primary.alt, 'Argentina home jersey front view');
  assert.equal(primary.title, 'Argentina jersey front');
  assert.equal(primary.caption, 'Sky-blue and white jersey viewed from the front.');
  const api = '/api/admin/products/' + row.public_id;
  const editForm = await (await read('/admin/products/' + row.public_id + '/edit', { cookie })).text();
  assert.ok(editForm.includes(`value="${fields.seo_title}"`));
  assert.ok(editForm.includes(meta));
  assert.match(editForm, /<textarea\b[^>]*name="image_filename"[^>]*wrap="soft"/);
  assert.match(editForm, /<textarea\b[^>]*name="alt"[^>]*wrap="soft"/);
  assert.doesNotMatch(editForm, /name="image_(?:title|caption)"/);
  assert.ok(editForm.includes(primary.alt));
  const detail = '/products/' + row.slug;
  const html = await (await read(detail + '?utm_source=test')).text();
  assert.ok(html.includes(`<title>${fields.seo_title}</title>`));
  assert.ok(html.includes(`name="description" content="${meta}"`));
  assert.ok(html.includes(`rel="canonical" href="${site}${detail}"`));
  assert.ok(html.includes(`property="og:url" content="${site}${detail}"`));
  assert.ok(html.includes('property="og:type" content="product"'));
  assert.ok(html.includes(`property="og:title" content="${fields.seo_title}"`));
  assert.ok(html.includes(`property="og:description" content="${meta}"`));
  assert.ok(html.includes(`property="og:image" content="${site}/images/${primary.seo_alias}"`));
  assert.match(html, /<img[^>]*alt="Argentina home jersey front view"[^>]*title="Argentina jersey front"[^>]*loading="eager"/);
  assert.ok(html.includes(primary.caption));
  assert.match(html, /<h1\b[^>]*>Argentina Home Jersey<\/h1>/);
  const quoteLinks = html.match(/class="product-quote-links"[^]*?<\/div>/)?.[0] ?? '';
  assert.equal((quoteLinks.match(/<a\b/gu) ?? []).length, 2);
  assert.match(quoteLinks, /href="https:\/\/wa\.me\/12025550123[^"]*"[^]*?Get a quote on WhatsApp/);
  assert.match(quoteLinks, /href="mailto:sales@example\.test[^"]*"[^]*?Email for a quote/);
  const checkWhatsApp = (markup, productName, url, heading, labels) => {
    const href = markup.match(/href="(https:\/\/wa\.me\/12025550123[^"]*)"[^>]*data-whatsapp-inquiry/)?.[1];
    assert.ok(href);
    const message = new URL(href.replaceAll('&amp;', '&')).searchParams.get('text');
    assert.ok(message.includes(productName));
    assert.ok(message.includes(url));
    assert.ok(message.includes(heading));
    assert.deepEqual(message.split('\n').slice(-6), labels);
  };
  const noStockClaim = (markup) => assert.doesNotMatch(markup, />\s*(?:In stock|Sold out|有货|缺货|暂时缺货)\s*</i);
  noStockClaim(html);
  checkWhatsApp(html, fields.name, site + detail, 'Order details (optional):', [
    'Order Quantity:', 'Size Breakdown:', 'Custom Names & Numbers:', 'Sponsor Logo:', 'Destination Country:', 'Postal Code:',
  ]);
  const zhDetail = '/zh-cn/products/seo-geo-zh-fixture';
  const zhName = '阿根廷主场球衣';
  const translation = JSON.stringify({ copy: {
    name: zhName, h1: zhName, intro: '球衣介绍', description: '球衣说明', quoteNote: '', specifications: '', shippingPayment: '',
  } });
  await db.prepare(`INSERT INTO storefront_translations (locale, entity, public_id, title, slug, publication_json, revision)
    VALUES ('zh-CN', 'product', ?, ?, 'seo-geo-zh-fixture', ?, 1)`).bind(row.public_id, zhName, translation).run();
  const chinese = await read(zhDetail);
  assert.equal(chinese.status, 301);
  assert.equal(chinese.headers.get('location'), site + detail);
  await chinese.body?.cancel();
  const savedChinese = await db.prepare("SELECT title, revision FROM storefront_translations WHERE entity='product' AND public_id=?")
    .bind(row.public_id).first();
  assert.deepEqual(savedChinese, { title: zhName, revision: 1 });
  await db.prepare("DELETE FROM storefront_translations WHERE entity='product' AND public_id=?").bind(row.public_id).run();
  assert.match(quoteLinks, /quote-icon-whatsapp[\s\S]*quote-icon-email/);
  assert.doesNotMatch(html, /Ask about quantities, available sizes, or delivery\./);
  const initialQuote = html.match(/data-wholesale-pricing[^>]*>[\s\S]*?<\/table>/)?.[0] ?? '';
  assert.match(initialQuote, /\(USD \/ pc\)/);
  assert.doesNotMatch(initialQuote, /US\$/);
  const schemas = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)]
    .map(([, json]) => JSON.parse(json));
  const [schema] = schemas.filter(entry => entry['@type'] === 'Product');
  assert.equal(schemas.filter(entry => entry['@type'] === 'Product').length, 1);
  const breadcrumbs = schemas.filter(entry => entry['@type'] === 'BreadcrumbList');
  assert.equal(breadcrumbs.length, 1);
  assert.equal(breadcrumbs[0].itemListElement.at(-1).item, site + detail);
  assert.equal(schema.name, fields.name);
  assert.equal(schema.description, 'A sky-blue soccer jersey.');
  assert.equal(schema.url, site + detail);
  assert.deepEqual(schema.image, [site + '/images/' + primary.seo_alias]);
  assert.deepEqual(schema.offers, {
    '@type': 'Offer',
    price: '14.00',
    priceCurrency: 'USD',
    eligibleQuantity: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 9, unitText: 'piece' },
    description: 'Unit price for orders of 1–9 pieces. Wholesale pricing is based on total order quantity.',
  });
  assert.match(initialQuote, /1–9 pcs<\/th>\s*<td[^>]*>\$14\.00<\/td>/);
  for (const key of ['brand', 'sku', 'review', 'aggregateRating', 'gtin', 'mpn']) assert.ok(!(key in schema));
  assert.equal((await read('/images/' + row.image_key)).status, 200);
  const oldImage = '/images/' + primary.seo_alias;
  assert.deepEqual(await (await read(oldImage)).arrayBuffer(), await (await read('/images/' + row.image_key)).arrayBuffer());
  const servedImage = await read('/images/' + row.image_key);
  assert.equal(servedImage.headers.get('content-type'), 'image/webp');
  assert.equal(Buffer.from(await servedImage.arrayBuffer()).subarray(8, 12).toString(), 'WEBP');

  const upload = new FormData();
  upload.set('_action', 'add');
  upload.append('images', photo);
  const imageApi = api + '/images';
  assert.match((await post(imageApi, upload, cookie)).headers.get('location'), /\/edit#gallery$/);
  const [, second] = await gallery();
  assert.match(second.image_key, /\/argentina-home-2026-02-[a-f0-9]{20}\.webp$/);
  assert.equal(second.alt, '');
  const editImage = (image, values, endpoint = imageApi) => fetch(origin + endpoint, {
    method: 'POST',
    body: new URLSearchParams({ _action: 'seo', image_id: image.public_id,
      image_filename: (image.seo_alias ?? image.image_key).split('/').at(-1), ...values }),
    headers: { origin, cookie, accept: 'application/json' },
  });
  const badImage = await editImage(second, { image_filename: '***', alt: 'Cannot rename' });
  assert.equal(badImage.status, 409);
  const edited = await editImage(second, { alt: '  Argentina home jersey back view  ', image_title: 'Ignored', image_caption: 'Ignored' });
  assert.equal(edited.status, 200);
  assert.deepEqual(await edited.json(), { imageId: second.public_id, filename: second.image_key.split('/').at(-1),
    alt: '  Argentina home jersey back view  ' });
  assert.equal((await editImage(primary, { alt: '' })).status, 200);
  const [renamedImage, editedSecond] = await gallery();
  assert.equal(renamedImage.alt, '');
  assert.equal(renamedImage.seo_alias, primary.seo_alias);
  assert.equal(renamedImage.image_key, primary.image_key);
  assert.equal(renamedImage.title, primary.title);
  assert.equal(renamedImage.caption, primary.caption);
  assert.equal(editedSecond.alt, '  Argentina home jersey back view  ');
  assert.equal(editedSecond.title, null);
  assert.equal(editedSecond.caption, null);
  assert.equal((await read(oldImage)).status, 200);
  assert.equal((await read('/images/' + renamedImage.seo_alias)).status, 200);
  assert.equal((await read('/images/' + editedSecond.image_key)).status, 200);
  const galleryHtml = await (await read(detail)).text();
  assert.match(galleryHtml, /<img[^>]*\balt(?:=""|(?=\s))[^>]*loading="eager"/);
  assert.match(galleryHtml, /<img[^>]*alt="  Argentina home jersey back view  "[^>]*loading="lazy"/);
  const legacy = await (await read('/products/legacy-jersey')).text();
  assert.ok(legacy.includes('<title>Legacy Jersey</title>'));
  assert.ok(legacy.includes('name="description" content="A navy soccer jersey."'));
  const repaired = (await db.prepare("SELECT slug FROM products WHERE name LIKE '2026 Club Home Jersey%' ORDER BY id").all()).results;
  assert.equal(repaired[0].slug, '2026-club-home-jersey');
  assert.match(repaired[1].slug, /^2026-club-home-jersey-legacy-\d+-1$/);
  for (const { slug } of repaired) assert.equal((await read('/products/' + slug)).status, 200);

  const sitemap = async () => (await read('/sitemap.xml')).text();
  assert.ok((await sitemap()).includes(site + detail));
  assert.ok((await sitemap()).includes(site + '/images/' + renamedImage.seo_alias));
  assert.ok((await sitemap()).includes(site + '/images/' + editedSecond.image_key));
  const duplicate = await post('/api/admin/products', form(), cookie);
  assert.match(duplicate.headers.get('location'), /\/new\?error=/);
  assert.equal((await db.prepare("SELECT COUNT(*) AS count FROM products WHERE name=?").bind(fields.name).first()).count, 1);
  const invalid = await post(api, form({ slug: '***' }), cookie);
  assert.match(invalid.headers.get('location'), /\/edit\?error=/);
  const draftDescription = richProductValue('**Brazil newly created**');
  const automatic = form({ name: 'Brazil Home Jersey', description: draftDescription, slug: '', seo_title: '', meta_description: '' });
  automatic.delete('active');
  saved(await post('/api/admin/products', automatic, cookie));
  assert.equal((await read('/products/brazil-home-jersey')).status, 404);
  assert.ok(!(await sitemap()).includes('/products/brazil-home-jersey'));
  assert.match((await post(api, form({ slug: 'brazil-home-jersey' }), cookie)).headers.get('location'), /\/edit\?error=/);
  const draft = await db.prepare("SELECT public_id, description FROM products WHERE slug='brazil-home-jersey'").first();
  assert.equal(draft.description, draftDescription);
  saved(await post('/api/admin/products/' + draft.public_id, form({
    name: 'Brazil Home Jersey', slug: '', seo_title: '', meta_description: '',
  }), cookie));
  assert.equal((await read('/products/brazil-home-jersey')).status, 200);
  assert.ok((await sitemap()).includes(site + '/products/brazil-home-jersey'));

  const renamed = '/products/argentina-home-player-jersey';
  saved(await post(api, form({ slug: 'argentina-home-player-jersey', seo_title: 'Edited Search Title', meta_description: 'Edited search description.' }), cookie));
  const old = await read(detail + '?utm_source=test');
  assert.equal(old.status, 301);
  assert.equal(new URL(old.headers.get('location'), origin).pathname, renamed);
  assert.equal(new URL(old.headers.get('location'), origin).search, '?utm_source=test');
  assert.match((await post('/api/admin/products', form(), cookie)).headers.get('location'), /\/new\?error=/);
  const newPage = await (await read(renamed)).text();
  assert.ok(newPage.includes('<title>Edited Search Title</title>'));
  assert.ok(newPage.includes('name="description" content="Edited search description."'));
  assert.ok(newPage.includes(`rel="canonical" href="${site}${renamed}"`));
  assert.ok((await sitemap()).includes(site + renamed));
  assert.ok(!(await sitemap()).includes(site + detail));

  saved(await post(api, form({ slug: '', seo_title: '', meta_description: '' }), cookie));
  const cleared = await db.prepare('SELECT slug, seo_title, meta_description FROM products WHERE id=?').bind(row.id).first();
  assert.deepEqual(cleared, { slug: 'argentina-home-player-jersey', seo_title: null, meta_description: null });
  const defaults = await (await read(renamed)).text();
  assert.ok(defaults.includes('<title>Argentina Home Jersey</title>'));
  assert.ok(defaults.includes('name="description" content="A sky-blue soccer jersey."'));
  const richFields = {
    description: richProductValue('## Training kit\n\n### Textile\n\n**Lightweight** fabric and ++care instructions++.\n\n[Contact us](/contact)\n\n| Size | Chest |\n| --- | --- |\n| S | 94 cm |'),
    quoteNote: richProductValue('**Bulk orders**\n\n- First tier\n- Second tier'),
    specifications: richProductValue('**Product Specifications**\n\n✅ Adult XS–4XL\n\n✓ Youth sizes 16–28'),
    shippingPayment: richProductValue('## Shipping & Payment\n\n1. PayPal\n2. Bank transfer'),
  };
  saved(await post(api, form({ slug: '', ...richFields }), cookie));
  const richSaved = await db.prepare('SELECT description, detail_sections FROM products WHERE id=?').bind(row.id).first();
  assert.equal(richSaved.description, richFields.description);
  for (const key of ['quoteNote', 'specifications', 'shippingPayment']) {
    assert.equal(JSON.parse(richSaved.detail_sections).source[key], richFields[key]);
    assert.equal(JSON.parse(richSaved.detail_sections).english[key], richFields[key]);
  }
  const rendered = await (await read(renamed)).text();
  assert.ok(rendered.includes('<h2>Training kit</h2>'));
  assert.ok(rendered.includes('<h3>Textile</h3>'));
  assert.ok(rendered.includes('<strong>Lightweight</strong>'));
  assert.ok(rendered.includes('<u>care instructions</u>'));
  assert.ok(rendered.includes('<a href="/contact">Contact us</a>'));
  assert.ok(rendered.includes('<strong>Bulk orders</strong>'));
  assert.equal((rendered.match(/>Product specifications</giu) ?? []).length, 1);
  assert.doesNotMatch(rendered, /<h2>Shipping &amp; Payment<\/h2>/);
  assert.equal((rendered.match(/>Shipping and payment</giu) ?? []).length, 1);
  assert.match(rendered, /<ul class="fxf-checklist">\s*<li>Adult XS–4XL<\/li>/);
  assert.match(rendered, /<td>94 cm<\/td>/);
  assert.match(rendered, /<ol>\s*<li>PayPal<\/li>/);
  assert.ok(rendered.includes('<title>Argentina Home Jersey | FXF</title>'));
  assert.match(rendered, /10–49 pcs<\/th>\s*<td[^>]*>\s*\$12\.00\s*<\/td>/);
  assert.ok(rendered.includes('Argentina home jersey back view'));
  assert.ok(!rendered.includes('ProductRichEditor.astro'));
  const reopened = await (await read('/admin/products/' + row.public_id + '/edit', { cookie })).text();
  assert.match(reopened, /<template[^>]*>\s*<h2>Training kit<\/h2>/);
  assert.match(reopened, /<template[^>]*>\s*<p><strong>Product Specifications<\/strong><\/p>/);
  const richEndpoint = '/api/admin/products/rich-text';
  assert.notEqual((await read(richEndpoint)).status, 200);
  const richApi = payload => fetch(origin + richEndpoint, {
    redirect: 'manual', method: 'POST', body: JSON.stringify(payload), headers: { origin, cookie, 'content-type': 'application/json' },
  });
  const preview = await richApi({ action: 'preview', content: richFields.description });
  assert.equal(preview.status, 200);
  const publishedMarkup = (await preview.json()).html.trimEnd();
  assert.ok(rendered.includes(publishedMarkup));
  const unsafePreview = await richApi({ action: 'preview', content: '<script>alert(1)</script><a href="javascript:alert(1)">Safe text</a>' });
  assert.equal((await unsafePreview.json()).html.trim(), '<a>Safe text</a>');
  const template = await richApi({ action: 'save', name: 'Size table', content: richFields.description });
  assert.equal(template.status, 201);
  const { id } = await template.json();
  assert.ok(id);
  assert.equal((await richApi({ action: 'save', id, name: 'Updated size table', content: '### Measurement' })).status, 200);
  assert.deepEqual((await (await read(richEndpoint, { cookie })).json()).templates, [
    { id, name: 'Updated size table', content: '### Measurement' },
  ]);
  assert.equal((await richApi({ action: 'delete', id })).status, 200);
  assert.deepEqual((await (await read(richEndpoint, { cookie })).json()).templates, []);
  saved(await post(api, new URLSearchParams({ _action: 'delete' }), cookie));
  assert.equal((await read(renamed)).status, 404);
  assert.equal((await read(detail)).status, 404);
  assert.ok(!(await sitemap()).includes(site + renamed));
  const legacyRow = await db.prepare("SELECT id FROM products WHERE slug='legacy-jersey'").first();
  const legacyKey = 'products/legacy-original.png';
  const legacyBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/6X8pAAAAABJRU5ErkJggg==', 'base64');
  await (await mf.getR2Bucket('BUCKET')).put(legacyKey, legacyBytes, { httpMetadata: { contentType: 'image/png' } });
  await db.batch([
    db.prepare('UPDATE products SET image_key=? WHERE id=?').bind(legacyKey, legacyRow.id),
    db.prepare('INSERT INTO product_images (product_id, image_key, position, public_id, alt) VALUES (?, ?, 0, ?, ?)')
      .bind(legacyRow.id, legacyKey, 'pimg_bbbbbbbbbb', 'Historic navy jersey'),
  ]);
  const legacyPhoto = await read('/images/' + legacyKey);
  assert.equal(legacyPhoto.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await legacyPhoto.arrayBuffer()), legacyBytes);
  assert.match(await (await read('/products/legacy-jersey')).text(), /legacy-original\.png"[^>]*alt="Historic navy jersey"/);
  await db.prepare('UPDATE products SET import_seo_json=? WHERE id=?').bind(JSON.stringify({
    title: 'Imported search title', metaDescription: 'Imported description.', h1: 'Imported visible title',
  }), legacyRow.id).run();
  await db.prepare('INSERT INTO product_import_sources (source_hash, product_id, source_sku) VALUES (?, ?, ?)')
    .bind('test-fixture', legacyRow.id, 'FXF-ABC-1').run();
  const imported = await (await read('/products/legacy-jersey')).text();
  assert.ok(imported.includes('<title>Imported search title</title>'));
  assert.ok(imported.includes('"sku":"FXF-ABC-1"'));
  assert.ok(imported.includes('"name":"Imported visible title"'));
  const categoryIds = ['cat_aaaaaaaaaa', 'cat_bbbbbbbbbb', 'cat_cccccccccc'];
  const root = await db.prepare("INSERT INTO categories (name,slug,public_id) VALUES ('National teams','national-teams',?) RETURNING id")
    .bind(categoryIds[0]).first();
  const child = await db.prepare("INSERT INTO categories (name,slug,public_id,parent_id) VALUES ('Argentina','argentina',?,?) RETURNING id")
    .bind(categoryIds[1], root.id).first();
  const other = await db.prepare("INSERT INTO categories (name,slug,public_id) VALUES ('Featured','featured',?) RETURNING id")
    .bind(categoryIds[2]).first();
  const mediaResponse = await post('/api/admin/media', (() => {
    const data = new FormData();
    data.set('files', photo);
    return data;
  })(), cookie);
  assert.ok(mediaResponse.ok || mediaResponse.status === 303);
  const media = await db.prepare('SELECT * FROM media ORDER BY id DESC LIMIT 1').first();
  assert.ok(media.public_id);
  const editorPost = (url, body) => fetch(origin + url, {
    method: 'POST', body, headers: { origin, cookie, accept: 'application/json' },
  });
  const complete = form({
    name: 'Editor Showcase Jersey', slug: 'editor-showcase', description: richProductValue('## Fabric\n\n**Soft knit**'),
    primary_category: categoryIds[0], subcategory: categoryIds[1], category: categoryIds[2],
    team: 'Argentina', product_type: 'Player Jersey', sleeve_type: 'Short Sleeve',
    product_tags: 'Home, Match', release_year: '2026',
    variant_group_label: 'Size', v_label: 'Adult M', v_price: '14.50', v_image: 'upload',
    e_label: 'Printed name', e_price: '1.25',
    quoteNote: 'Customize with a name', specifications: 'Breathable fabric', shippingPayment: 'Tracked delivery',
  });
  complete.append('gallery_order', 'library');
  complete.append('gallery_order', 'upload');
  complete.set('gallery_media_library', media.public_id);
  complete.set('gallery_file_upload', photo);
  complete.set('gallery_filename_library', 'showcase-front');
  complete.set('gallery_alt_library', 'Showcase jersey front');
  complete.set('gallery_alt_upload', 'Showcase jersey back');
  const createComplete = await editorPost('/api/admin/products', complete);
  assert.equal(createComplete.status, 200, await createComplete.clone().text());
  const createdLocation = (await createComplete.json()).location;
  const current = await db.prepare("SELECT * FROM products WHERE slug='editor-showcase'").first();
  assert.match(createdLocation, new RegExp(current.public_id + '/edit\\?created=1'));
  const savedEditor = await read(createdLocation, { cookie });
  assert.equal(savedEditor.status, 200);
  const editorHtml = await savedEditor.text();
  for (const field of ['name', 'description', 'primary_category', 'subcategory', 'team', 'product_type',
    'sleeve_type', 'product_tags', 'release_year', 'price', 'wholesale_10', 'wholesale_50', 'wholesale_200',
    'quoteNote', 'specifications', 'shippingPayment', 'seo_title', 'meta_description', 'slug', 'active',
    'variant_group_label', 'v_label', 'e_label']) {
    assert.ok(newForm.includes(`name="${field}"`), `Create: ${field}`);
    assert.ok(editorHtml.includes(`name="${field}"`), `Edit: ${field}`);
  }
  for (const content of ['Editor Showcase Jersey', 'Soft knit', 'Argentina', 'Player Jersey', 'Short Sleeve',
    'Customize with a name', 'Breathable fabric', 'Tracked delivery', 'Showcase jersey front',
    'Showcase jersey back', 'Adult M', 'Printed name']) {
    assert.ok(editorHtml.includes(content), `Reopened product: ${content}`);
  }
  assert.deepEqual([current.active, current.catalog_category_id, current.release_year, current.team, current.product_type, current.sleeve_type],
    [1, child.id, 2026, 'Argentina', 'Player Jersey', 'Short Sleeve']);
  assert.deepEqual(JSON.parse(current.product_tags), ['Home', 'Match']);
  assert.deepEqual((await db.prepare('SELECT category_id FROM product_categories WHERE product_id=? ORDER BY category_id').bind(current.id).all())
    .results.map(row => row.category_id), [child.id, other.id]);
  const stored = (await db.prepare('SELECT * FROM product_images WHERE product_id=? ORDER BY position').bind(current.id).all()).results;
  assert.equal(current.image_key, stored[0].image_key);
  assert.notEqual(current.image_key, media.image_key);
  assert.deepEqual(stored.map(row => row.alt), ['Showcase jersey front', 'Showcase jersey back']);
  assert.match(stored[0].image_key, /\/editor-showcase-01-[a-f0-9]{20}\.webp$/);
  const variant = await db.prepare('SELECT * FROM product_variants WHERE product_id=?').bind(current.id).first();
  const extra = await db.prepare('SELECT * FROM product_extras WHERE product_id=?').bind(current.id).first();
  assert.deepEqual([variant.label, variant.price_cents, variant.image_id], ['Adult M', 1450, stored[1].id]);
  assert.deepEqual([extra.label, extra.price_delta_cents], ['Printed name', 125]);
  const repeat = await editorPost('/api/admin/products', complete);
  assert.equal(repeat.status, 422);
  const productBefore = await read('/products/editor-showcase');
  assert.equal(productBefore.status, 200);
  assert.equal(productBefore.headers.get('cache-control'), 'public, max-age=0, s-maxage=600');
  assert.ok(productBefore.headers.get('cache-tag')?.split(',').includes('product:' + current.public_id));
  const completeHtml = await productBefore.text();
  assert.match(completeHtml, /Showcase jersey front/);
  assert.match(completeHtml, /Soft knit/);
  assert.match(completeHtml, /Customize with a name/);
  assert.match(completeHtml, /Breathable fabric/);
  assert.match(completeHtml, /Tracked delivery/);
  const quoteTable = completeHtml.match(/data-wholesale-pricing[^>]*>[\s\S]*?<\/table>/)?.[0] ?? '';
  assert.match(quoteTable, /Unit price[\s\S]*?\(USD \/ pc\)/);
  for (const [range, price] of [['1–9', '14.00'], ['10–49', '12.00'], ['50–199', '10.00'], ['200+', '9.00']]) {
    const row = [...quoteTable.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/g)].find(([html]) => html.includes(range + ' pcs'));
    assert.equal(row?.[0].match(/<td[^>]*>\s*([^<]+?)\s*<\/td>/)?.[1], '$' + price);
    assert.equal(row?.[0].includes('volume-tier'), range === '200+');
  }
  assert.match(completeHtml, /Argentina/);
  const updated = form({
    name: current.name, slug: current.slug, description: 'Updated product copy.', price: '15',
    seo_title: 'Updated SEO Title', primary_category: categoryIds[2], subcategory: '',
    release_year: '2026', team: 'Argentina', product_type: 'Player Jersey', sleeve_type: 'Short Sleeve',
    product_tags: 'Home, Match', variant_group_label: 'Size',
  });
  const editResult = await editorPost('/api/admin/products/' + current.public_id, updated);
  assert.equal(editResult.status, 200, await editResult.clone().text());
  const after = await db.prepare('SELECT * FROM products WHERE id=?').bind(current.id).first();
  assert.deepEqual([after.description, after.price_cents, after.seo_title, after.catalog_category_id, after.image_key],
    ['Updated product copy.', 1500, 'Updated SEO Title', other.id, current.image_key]);
  for (const field of ['name', 'slug', 'active', 'release_year', 'team', 'product_type', 'sleeve_type',
    'product_tags', 'wholesale_prices', 'detail_sections', 'meta_description', 'variant_group_label']) {
    assert.deepEqual(after[field], current[field], `Preserved product field: ${field}`);
  }
  assert.deepEqual((await db.prepare('SELECT * FROM product_images WHERE product_id=? ORDER BY position')
    .bind(current.id).all()).results, stored);
  assert.deepEqual(await db.prepare('SELECT * FROM product_variants WHERE id=?').bind(variant.id).first(), variant);
  assert.deepEqual(await db.prepare('SELECT * FROM product_extras WHERE id=?').bind(extra.id).first(), extra);
  const productAfter = await read('/products/editor-showcase');
  assert.equal(productAfter.status, 200);
  assert.equal(productAfter.headers.get('cache-tag'), productBefore.headers.get('cache-tag'));
  const afterHtml = await productAfter.text();
  assert.match(afterHtml, /<title>Updated SEO Title<\/title>/);
  assert.match(afterHtml, /Updated product copy\./);
  assert.match(afterHtml, /BreadcrumbList.+Featured/s);
  assert.doesNotMatch(await (await read('/collections/argentina/')).text(), /href="\/products\/editor-showcase"/);
  assert.match(await (await read('/collections/featured/')).text(), /Editor Showcase Jersey/);
  const bucket = await mf.getR2Bucket('BUCKET');
  const mediaBefore = (await db.prepare('SELECT COUNT(*) AS count FROM media').first()).count;
  const objectsBefore = (await bucket.list()).objects.length;
  const aliasesBefore = (await db.prepare('SELECT COUNT(*) AS count FROM product_image_url_aliases').first()).count;
  await db.prepare(`CREATE TRIGGER reject_fixture_variant BEFORE INSERT ON product_variants
    WHEN NEW.label='Rollback fixture' BEGIN SELECT RAISE(ABORT,'fixture storage failure'); END`).run();
  const rejected = form({ name: 'Rollback fixture', slug: 'rollback-fixture', v_label: 'Rollback fixture',
    v_price: '14', gallery_order: 'fixture', gallery_file_fixture: photo });
  assert.equal((await editorPost('/api/admin/products', rejected)).status, 422);
  assert.equal(await db.prepare("SELECT id FROM products WHERE slug='rollback-fixture'").first(), null);
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM media').first()).count, mediaBefore);
  assert.equal((await bucket.list()).objects.length, objectsBefore);
  assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM product_image_url_aliases').first()).count, aliasesBefore);
  assert.equal((await read('/products/rollback-fixture')).status, 404);
  const batchApi = '/api/admin/products/' + current.public_id + '/images';
  const batchGallery = async () => (await db.prepare('SELECT * FROM product_images WHERE product_id=? ORDER BY position')
    .bind(current.id).all()).results;
  const foreign = await editImage(primary, { alt: 'Wrong product' }, batchApi);
  assert.equal(foreign.status, 404);
  for (const count of [9, 20]) {
    const batch = new FormData();
    batch.set('_action', 'add');
    for (let i = 0; i < count; i++) batch.append('images', photo);
    const response = await post(batchApi, batch, cookie);
    assert.match(response.headers.get('location'), /\/edit#gallery$/);
  }
  const all = await batchGallery();
  assert.equal(all.length, 31);
  assert.equal(new Set(all.map((image) => image.image_key.split('/').at(-1))).size, 31);
  assert.ok(all.slice(2).every((image) => image.alt === '' && image.image_key.endsWith('.webp')));
  const fake = new FormData();
  fake.set('_action', 'add');
  fake.append('images', new File(['not an image'], 'fake.webp', { type: 'image/webp' }));
  assert.match((await post(batchApi, fake, cookie)).headers.get('location'), /\?error=/);
  assert.equal((await batchGallery()).length, 31);
  await db.prepare(`CREATE TRIGGER reject_fixture_alt BEFORE UPDATE OF alt ON product_images
    WHEN NEW.alt='Forced database failure' BEGIN SELECT RAISE(ABORT,'test only'); END`).run();
  const failure = await editImage(all[2], { alt: 'Forced database failure' }, batchApi);
  assert.equal(failure.status, 500);
  assert.match((await failure.json()).error, /数据库/);
  assert.equal((await batchGallery())[2].alt, '');
  assert.equal((await editImage(all[2], { alt: 'Sleeve detail\nThread and trim.' }, batchApi)).status, 200);
  const ordered = new URLSearchParams({ _action: 'reorder' });
  for (const image of [all[2], ...all.slice(0, 2), ...all.slice(3)]) ordered.append('order', image.public_id);
  assert.equal((await post(batchApi, ordered, cookie)).status, 204);
  const [moved] = await batchGallery();
  assert.equal(moved.public_id, all[2].public_id);
  assert.equal(moved.image_key, all[2].image_key);
  assert.equal(moved.alt, 'Sleeve detail\nThread and trim.');
  const editAgain = await (await read('/admin/products/' + current.public_id + '/edit', { cookie })).text();
  assert.match(editAgain, /Sleeve detail\nThread and trim\./);
  assert.match((await post(batchApi, new URLSearchParams({ _action: 'delete', image_id: moved.public_id }), cookie)).headers.get('location'), /\/edit#gallery$/);
  assert.equal((await batchGallery()).length, 30);
  assert.equal((await read(oldImage)).status, 200);

  // Defaults are editable form contents, and a cleared editor must stay empty after saving.
  assert.match(newForm, /name="quoteNote"[^>]*>[^]*?Add player names and numbers/);
  assert.match(newForm, /<ul class="fxf-checklist">\s*<li>AAA-grade fan replica/);
  assert.match(newForm, /<ul class="fxf-checklist">\s*<li>Worldwide DHL \/ FedEx/);
  assert.doesNotMatch(editorHtml, /AAA-grade fan replica|Worldwide DHL \/ FedEx/);
  const defaultProductDetailCopy = Object.fromEntries(['quoteNote', 'specifications', 'shippingPayment'].map(field => {
    const match = newForm.match(new RegExp('<textarea[^>]*name="' + field + '"[^>]*>([^]*?)</textarea>'));
    assert.ok(match, field);
    return [field, match[1].replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')];
  }));
  const defaultFields = { name: 'Default copy fixture', slug: 'default-copy-fixture', ...defaultProductDetailCopy };
  const defaultCreated = await editorPost('/api/admin/products', form(defaultFields));
  assert.equal(defaultCreated.status, 200, await defaultCreated.clone().text());
  const defaultProduct = await db.prepare("SELECT public_id, detail_sections FROM products WHERE slug='default-copy-fixture'").first();
  assert.deepEqual(JSON.parse(defaultProduct.detail_sections).source, defaultProductDetailCopy);
  const defaultPublic = '/products/default-copy-fixture';
  const defaultPage = await (await read(defaultPublic)).text();
  assert.match(defaultPage, /Breathable polyester fabric/);
  assert.doesNotMatch(defaultPage, /AAA-grade fan replica/);

  const editedCopy = { quoteNote: richProductValue(''), specifications: richProductValue('Revised fabric notes.'), shippingPayment: '' };
  const defaultUpdated = await editorPost('/api/admin/products/' + defaultProduct.public_id, form({ ...defaultFields, ...editedCopy }));
  assert.equal(defaultUpdated.status, 200, await defaultUpdated.clone().text());
  const savedCopy = await db.prepare('SELECT detail_sections FROM products WHERE public_id=?').bind(defaultProduct.public_id).first();
  const expectedCopy = { quoteNote: '', specifications: editedCopy.specifications, shippingPayment: '' };
  assert.deepEqual(JSON.parse(savedCopy.detail_sections), { source: expectedCopy, english: expectedCopy });
  for (const url of [defaultPublic, '/admin/products/' + defaultProduct.public_id + '/edit']) {
    const html = await (await read(url, { cookie })).text();
    assert.match(html, /Revised fabric notes\./);
    assert.doesNotMatch(html, /Add player names and numbers|AAA-grade fan replica|Worldwide DHL \/ FedEx/);
  }
  const missingPrice = form({ name: 'Quote Only Fixture', slug: 'quote-only-fixture', price: '', wholesale_10: '12' });
  saved(await post('/api/admin/products', missingPrice, cookie));
  const quoteOnly = await db.prepare("SELECT public_id, price_cents FROM products WHERE slug='quote-only-fixture'").first();
  assert.equal(quoteOnly.price_cents, 0);
  assert.match(await (await read('/admin/products/' + quoteOnly.public_id + '/edit', { cookie })).text(),
    /当前未保存有效的 1–9 件单价/);
  const quoteOnlyHtml = await (await read('/products/quote-only-fixture')).text();
  const quoteOnlySchemas = [...quoteOnlyHtml.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)]
    .map(([, json]) => JSON.parse(json));
  const [quoteOnlySchema] = quoteOnlySchemas.filter(entry => entry['@type'] === 'Product');
  assert.equal(quoteOnlySchemas.filter(entry => entry['@type'] === 'Product').length, 1);
  assert.equal(quoteOnlySchemas.filter(entry => entry['@type'] === 'BreadcrumbList').length, 1);
  assert.equal(Object.hasOwn(quoteOnlySchema, 'offers'), false);
  assert.match(quoteOnlyHtml, /1–9 pcs<\/th>\s*<td[^>]*>On request<\/td>/);
  // Render the previous brand from saved fields before replacing the fixtures for the boundary suite.
  await db.batch([
    db.prepare("UPDATE settings SET value=? WHERE key='store_name'").bind('FXFSource'),
    db.prepare("UPDATE settings SET value=? WHERE key='site_content:contact:en'").bind(JSON.stringify({
      title: 'Contact FXFSource', seoTitle: 'Contact FXF Source', contactEmail: 'sales@fxfsource.com',
    })),
    db.prepare("UPDATE products SET seo_title=?, meta_description=? WHERE public_id=?")
      .bind('Wholesale Jersey | FXFSource', 'Request a quote from FXFSource.', quoteOnly.public_id),
  ]);
  const productBrandHtml = await (await read('/products/quote-only-fixture')).text();
  assert.match(productBrandHtml, /<title>Wholesale Jersey \| FXF<\/title>/);
  assert.match(productBrandHtml, /property="og:title" content="Wholesale Jersey \| FXF"/);
  assert.match(productBrandHtml, /name="twitter:title" content="Wholesale Jersey \| FXF"/);
  assert.match(productBrandHtml, /name="description" content="Request a quote from FXF\."/);
  const contactBrandHtml = await (await read('/contact')).text();
  assert.match(contactBrandHtml, /<title>Contact FXF<\/title>/);
  assert.match(contactBrandHtml, /property="og:site_name" content="FXF"/);
  assert.match(contactBrandHtml, /"alternateName":"FXFSource"/);
  assert.match(contactBrandHtml, /sales@fxfsource\.com/);
  const llmsResponse = await read('/llms.txt');
  assert.equal(llmsResponse.status, 200);
  const llms = await llmsResponse.text();
  assert.match(llms, /^# FXF\n/);
  assert.match(llms, /\[FXF overview\]\(https?:\/\/[^/]+\/\)/);
  assert.match(llms, /\[Football jersey catalog\]\(https?:\/\/[^/]+\/products\)/);
  assert.match(llms, /\[Sitemap\]\(https?:\/\/[^/]+\/sitemap\.xml\)/);
  assert.doesNotMatch(llms, /\/api\/(?:products|checkout)|\/search\?q=/);
  assert.equal((await db.prepare("SELECT value FROM settings WHERE key='store_name'").first()).value, 'FXFSource');
  assert.equal((await db.prepare('SELECT seo_title FROM products WHERE public_id=?').bind(quoteOnly.public_id).first()).seo_title, 'Wholesale Jersey | FXFSource');
  // Exercise the HTML parser boundary with saved content and a harmless script body.
  const boundaryTitle = 'Fixture & </ScRiPt><script data-jsonld-boundary>void 0</script>';
  await db.batch([
    db.prepare("UPDATE settings SET value=? WHERE key='store_name'").bind(boundaryTitle),
    ...['about', 'factory', 'contact'].map(section => db.prepare(
      'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    ).bind('site_content:' + section + ':en', JSON.stringify({
      seoTitle: boundaryTitle, ...(section === 'contact' && { contactEmail: 'sales@example.test' }),
    }))),
    db.prepare("UPDATE pages SET title=? WHERE slug='custom'").bind(boundaryTitle),
  ]);
  const boundaryCategory = await db.prepare(
    "INSERT INTO categories (name,slug,public_id) VALUES (?,'jsonld-boundary',?) RETURNING id",
  ).bind(boundaryTitle, 'cat_hhhhhhhhhh').first();
  const member = await db.prepare('UPDATE products SET catalog_category_id=? WHERE public_id=? AND active=1 RETURNING slug')
    .bind(boundaryCategory.id, quoteOnly.public_id).first();
  assert.equal(member?.slug, 'quote-only-fixture');

  for (const [route, types, namedTypes] of [
    ['/', ['Organization', 'WebSite'], []],
    ['/about', ['AboutPage'], ['AboutPage']],
    ['/factory', ['WebPage'], ['WebPage']],
    ['/pages/custom', ['WebPage'], ['WebPage']],
    ['/contact', ['ContactPage', 'Organization', 'ContactPoint'], ['ContactPage']],
    ['/collections/jsonld-boundary/', ['CollectionPage', 'ItemList', 'BreadcrumbList'], ['CollectionPage']],
  ]) {
    const response = await read(route);
    assert.equal(response.status, 200, route);
    const html = await response.text();
    const scripts = [];
    const unread = [parse(html)];
    while (unread.length) {
      const node = unread.pop();
      if (node.tagName === 'script') scripts.push(node);
      unread.push(...(node.childNodes ?? []));
    }
    const hasAttribute = (script, name, value) => script.attrs.some(attribute =>
      attribute.name === name && (value === undefined || attribute.value === value));
    assert.ok(!scripts.some(script => hasAttribute(script, 'data-jsonld-boundary')), route);
    const blocks = scripts.filter(script => hasAttribute(script, 'type', 'application/ld+json'))
      .map(script => script.childNodes.map(node => node.value).join(''));
    const graphBlock = blocks.find(body => body.includes('"@graph"'));
    assert.ok(graphBlock, route);
    assert.doesNotMatch(graphBlock, /[<>&]/u, route);
    if (route === '/') assert.ok(!graphBlock.includes('data-jsonld-boundary'), route);
    else assert.ok(graphBlock.includes('\\u003c/ScRiPt\\u003e'), route);
    const nodes = blocks.flatMap(body => {
      const schema = JSON.parse(body);
      return schema['@graph'] ?? [schema];
    });
    for (const type of types) assert.equal(forType(nodes, type).length, 1, route + ' ' + type);
    if (route === '/') {
      const organization = forType(nodes, 'Organization')[0];
      const website = forType(nodes, 'WebSite')[0];
      assert.equal(organization.name, 'FXF');
      assert.equal(organization.alternateName, 'FXFSource');
      assert.equal(organization['@id'], site + '/#organization');
      assert.equal(website.name, 'FXF');
      assert.equal(website['@id'], site + '/#website');
      assert.equal(website.publisher['@id'], organization['@id']);
    }
    for (const type of namedTypes) assert.equal(forType(nodes, type)[0].name, boundaryTitle, route + ' ' + type);
    if (route === '/contact') assert.equal(forType(nodes, 'ContactPoint')[0].email, 'sales@example.test');
    if (route.startsWith('/collections/')) {
      assert.deepEqual(forType(nodes, 'ItemList')[0].itemListElement.map(item => item.url), [site + '/products/' + member.slug]);
    }
    console.log('Inline JSON-LD HTML boundary passed: ' + route);
  }

  console.log('Product SEO integration passed: legacy migration, admin forms, D1 writes, metadata, image, schema, slug conflicts, 301 and sitemap.');
} finally {
  await mf.dispose();
}
