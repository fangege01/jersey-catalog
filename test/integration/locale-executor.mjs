import { TranslationResponseError } from '../../src/features/i18n/response.ts';
import { reuse } from '../../src/features/i18n/memory.ts';
import { schedule, withUsage } from '../../src/features/i18n/executor.ts';
import { releaseReviewed } from '../../src/features/i18n/release.ts';
import { tick, requestTranslation, pilot, pauseTranslation } from '../../src/features/i18n/executor.ts';
import { dictionary, offerText } from '../../src/features/i18n/lexicon.ts';
import { codes, fixed } from '../../src/features/i18n/international.ts';
import { plan, fieldWarnings, displayText, inlineText, kitTerms, mask, review, paragraphMask } from '../../src/features/i18n/segments.ts';
import { searchCatalog } from '../../src/features/i18n/search.ts';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const sql = new DatabaseSync(':memory:');
sql.exec(`CREATE TABLE products(id INTEGER PRIMARY KEY,public_id TEXT UNIQUE,slug TEXT,active INTEGER,name TEXT,description TEXT,price_cents INTEGER,seo_title TEXT,meta_description TEXT,detail_sections TEXT,import_seo_json TEXT,team TEXT,image_key TEXT,release_year INTEGER,catalog_category_id INTEGER,product_type TEXT,sleeve_type TEXT,product_tags TEXT);
CREATE TABLE product_categories(product_id INTEGER,category_id INTEGER); CREATE TABLE product_images(id INTEGER PRIMARY KEY,product_id INTEGER,alt TEXT,title TEXT,caption TEXT,image_key TEXT);
CREATE TABLE categories(public_id TEXT,slug TEXT,name TEXT,enabled INTEGER,robots_index INTEGER,description TEXT,seo_title TEXT,meta_description TEXT);
CREATE TABLE pages(public_id TEXT,slug TEXT,title TEXT,published INTEGER,body_markdown TEXT);`);
for (const file of [
  '0043_storefront_translations',
  '0054_localized_product_publication',
  '0071_international',
  '0072_locale_executor',
  '0073_locale_memory',
  '0074_catalog_terms',
  '0075_polish',
  '0076_locale_facets',
])
  sql.exec(readFileSync('migrations/' + file + '.sql', 'utf8'));
const db = {
  prepare(q) {
    const stmt = sql.prepare(q);
    let args = [];
    return {
      bind(...a) {
        args = a;
        return this;
      },
      first(k) {
        const v = stmt.get(...args);
        return k ? v?.[k] : (v ?? null);
      },
      run() {
        return { meta: stmt.run(...args) };
      },
      all() {
        return { results: stmt.all(...args) };
      },
      exec() {
        return stmt.columns().length ? this.all() : this.run();
      },
    };
  },
  batch(ops) {
    sql.exec('BEGIN');
    try {
      const out = ops.map((o) => o.exec());
      sql.exec('COMMIT');
      return out;
    } catch (e) {
      sql.exec('ROLLBACK');
      throw e;
    }
  },
};
const n = (q) => Object.values(sql.prepare(q).get())[0];
const langs = codes.slice(1);
const names = [
  'National Argentina',
  'Club Bayern',
  'Home Brazil',
  'Away France',
  'Player Spain',
  'Fan Germany',
  'Retro Italy',
  'Goalkeeper Netherlands',
  'Special Portugal',
  'Training UK',
];
const model = 'fixture';
let calls = 0,
  now = 100000,
  mode = 'ok';
const provider = {
  model,
  async run(prompt, text) {
    calls++;
    if (mode === 'rate') throw Error('HTTP 429');
    if (mode === 'structural') return withUsage(async (report) => {
      report(420, 110);
      throw new TranslationResponseError('missing', 2);
    });
    if (mode === 'decode') return withUsage(async (report) => {
      report(400, 100);
      throw Error('malformed JSON');
    });
    if (mode === 'timeout') throw Error('timeout');
    if (mode === 'stale') sql.exec("UPDATE products SET description='another revision' WHERE id=1");
    const language = langs.find((c) => prompt.includes(dictionary(c)['Football Jersey']));
    const prefix = dictionary(language)['Football Jersey'];
    return {
      input: mode === 'unknown' ? null : 500,
      output: mode === 'unknown' ? null : 300,
      fields: Object.fromEntries(
        Object.entries(text).map(([k, v]) => [k, mode === 'bad' ? '<script>' : mode === 'lost' ? prefix + ' 999' : prefix + ' ' + v]),
      ),
    };
  },
};
const read = async (path) => ({
  title: path.startsWith('/products/kit-')
    ? names[Number(path.split('-').pop())]
    : path.split('/').pop() || 'Root',
  seo: 'SEO ' + path,
  meta: 'Meta ' + path,
  message: 'Quote for 12 pieces',
  segments: [
    path === '/products/kit-0' ? 'Current ' + n('SELECT description FROM products WHERE id=1') : 'Other',
    'Mixed Sizes',
    'Home',
    'Back side 2026',
    'Front 2026',
    'USD $12.00 | 10–49 pcs',
    'Contact WhatsApp',
    'Name and number',
  ],
  links: ['/products'],
  missingAlt: false,
});
const work = () => tick(db, provider, read, now++);
assert.equal(await work(), 'disabled');
sql.exec(
  "UPDATE locale_policy SET automatic=1,running=1,model='fixture',input_rate=1000000,output_rate=2000000,daily_micros=10000000",
);
for (const [i, name] of names.entries())
  sql
    .prepare('INSERT INTO products(id,public_id,slug,active,name) VALUES(?,?,?,1,?)')
    .run(i + 1, 'p' + i, 'kit-' + i, name);
for (let i = 0; i < 3; i++)
  sql
    .prepare('INSERT INTO categories(public_id,slug,name,enabled,robots_index) VALUES(?,?,?,1,1)')
    .run('c' + i, 'group-' + i, 'Group ' + i);
sql.exec("INSERT INTO pages VALUES('custom','custom','Custom',1,'Text')");
for (const path of fixed) await requestTranslation(db, 'page', path, langs);
const total = (14 + fixed.length) * langs.length;
for (let i = 0; i < total; i++) assert.equal(await work(), 'review');
assert.equal(calls, total);
assert.equal(n("SELECT count(*) FROM locale_publications WHERE status='published'"), 0);
assert.equal(n('SELECT sum(cost_micros) FROM locale_usage'), total * 1100);
await assert.rejects(
  pilot(
    db,
    Array.from({ length: 11 }, (_, i) => 'p' + i),
    langs,
  ),
);
await pilot(db, ['p0', 'p0'], langs);
sql.exec('UPDATE products SET price_cents=999');
assert.equal(await work(), 'idle');
assert.equal(calls, total);
assert.equal((await searchCatalog(db, 'camiseta', 10, 0)).total, 0);

const approval = {
  entity: 'product',
  id: 'p0',
  locale: 'es',
  revision: 1,
  reviewedCopy: n(
    "SELECT publication_json FROM storefront_translations WHERE locale='es' AND public_id='p0'",
  ),
};
const approve = (v = approval, ok = true) =>
  releaseReviewed(db, v, read, async (path, links) => ok && links.includes('/products'));
assert.equal(await approve(), false);
sql.exec(
  "UPDATE locale_policy SET automatic=0,allow_reviewed=1;UPDATE languages SET is_enabled=1 WHERE locale='es'",
);
assert.equal(await approve({ ...approval, revision: 2 }), false);
assert.equal(await approve(approval, false), false);
assert.equal(await approve(), true);
assert.equal((await searchCatalog(db, 'camiseta', 10, 0)).total, 1);
sql.exec(
  "UPDATE storefront_translations SET publication_json='{}' WHERE public_id='p9' AND locale='es'; UPDATE products SET description='protected' WHERE id=10",
);
await requestTranslation(db, 'product', 'p9', ['es']);
assert.equal(
  n("SELECT publication_json FROM storefront_translations WHERE public_id='p9' AND locale='es'"),
  '{}',
);

const reset = async () => {
  sql.exec('UPDATE products SET description=hex(randomblob(8)) WHERE id=1');
  await requestTranslation(db, 'product', 'p0', ['es']);
};
await reset();
await pauseTranslation(db, 'es', 'product', 'p0', true);
assert.equal(await work(), 'idle');
await pauseTranslation(db, 'es', 'product', 'p0', false);
mode = 'rate';
assert.equal(await work(), 'rate-limit');
assert.equal(await work(), 'disabled');
assert.equal(n("SELECT count(*) FROM locale_usage WHERE result='rate-limit' AND reserved>0 AND cost_micros IS NULL"), 1);
sql.exec('UPDATE locale_policy SET running=1,failures=0');
await reset();
now += 200;
mode = 'unknown';
assert.equal(await work(), 'provider-unknown');
assert.equal(await work(), 'disabled');
sql.exec('UPDATE locale_policy SET running=1,failures=0');
assert.equal(n('SELECT cost_micros FROM locale_usage ORDER BY started DESC LIMIT 1'), null);
await reset();
mode = 'bad';
assert.equal(await work(), 'invalid-output');
await reset();
mode = 'timeout';
assert.equal(await work(), 'provider-unknown');
assert.equal(await work(), 'disabled');
sql.exec('UPDATE locale_policy SET running=1,failures=0');
await reset();
mode = 'decode';
assert.equal(await work(), 'invalid-output');
assert.equal(n('SELECT cost_micros FROM locale_usage ORDER BY started DESC LIMIT 1'), 600);
assert.equal(n('SELECT result FROM locale_usage ORDER BY started DESC LIMIT 1'), 'invalid-schema');
await reset();
mode = 'lost';
sql.exec('UPDATE locale_policy SET running=1, failures=0');
assert.equal(await work(), 'retry-format');
now += 2;
assert.equal(await work(), 'invalid-output');
now += 1000;
assert.equal(await work(), 'idle');
await reset();
mode = 'structural';
sql.exec('UPDATE locale_policy SET running=1, failures=0');
assert.equal(await work(), 'retry-format');
assert.equal(n('SELECT result FROM locale_usage ORDER BY started DESC LIMIT 1'), 'invalid-missing-2');
now += 2;
assert.equal(await work(), 'invalid-missing-2');
now += 1000;
assert.equal(await work(), 'idle');
await reset();
sql.exec('UPDATE locale_policy SET running=1, failures=0');
mode = 'stale';
assert.equal(await work(), 'stale');
await reset();
mode = 'ok';
sql.exec('UPDATE locale_policy SET daily_micros=1');
const prev = calls;
assert.equal(await work(), 'budget-paused');
assert.equal(calls, prev);
sql.exec('UPDATE products SET active=0 WHERE id=1');
assert.equal(n("SELECT count(*) FROM locale_publications WHERE public_id='p0' AND status!='stale'"), 0);
for (const word of ['Möglichkeit', 'Mu\u0308nchen', 'Südamerika', 'L’Italia', "L'Argentina", 'éS', 'Málaga', 'Médio', 'Sélection', 'München']) {
  assert.deepEqual(mask(word).parts, []);
  assert.equal(mask('Team').restore(word), word);
}
for (const size of ['S', 'M', 'L', 'XS', 'XL', '2XL', '4XL']) {
  assert.deepEqual(mask('Maße (' + size + ')').parts, [size]);
  assert.throws(() => mask('Team').restore('Team ' + size), /facts/);
}
assert.deepEqual(mask("XL's").parts, ['XL']);
assert.deepEqual(mask('XS–4XL / M-L / قميص XL').parts, ['XS', '4XL', 'M', 'L', 'XL']);
assert.throws(() => mask('M').restore("L'Italia"), /facts/);
assert.equal(inlineText(' away jersey ', '-uitshirt', true), '-uitshirt ');
assert.equal(inlineText(' away jersey ', 'uitshirt', true), ' uitshirt ');
assert.equal(inlineText(' away jersey ', '-uitshirt', false), ' -uitshirt ');
assert.equal(kitTerms('nl', 'the tonal effect', 'het tonal effect'), 'het spel van kleurtinten');
assert.equal(kitTerms('nl', 'Other copy', 'het tonal effect'), 'het tonal effect');
assert.equal(kitTerms('de', 'the tonal effect', 'het tonal effect'), 'het tonal effect');
const m = mask('Contact WhatsApp for USD $12.00, 10–49 pcs, XL https://wa.me/123');
assert.equal(m.restore(m.masked), 'Contact WhatsApp for USD $12.00, 10–49 pcs, XL https://wa.me/123');
for (const v of ['9', '<script>', 'https://evil.test', 'EUR']) assert.throws(() => m.restore(m.masked + v));
assert.ok(review(await read('/'), 'es', {}).includes('incomplete'));
console.log('Locale executor passed', total, 'simulated language tasks');

for (const lang of langs) {
  const dict = dictionary(lang);
  assert.match(displayText(dict['&larr; Back to shop']), /^← .+/);
  assert.ok(dict['Supply &amp; Quality']);
  const request = 'Please send a wholesale quote for this item.';
  const old = { [request]: dict['Request a Quote'] };
  const sample = { title: '', seo: '', meta: '', message: request, segments: [] };
  const planned = plan(sample, lang, old);
  assert.ok(dict[request]);
  assert.notEqual(dict[request], old[request]);
  assert.equal(planned.labels[request], dict[request]);
  assert.deepEqual(planned.todo, []);
  assert.equal(old[request], dict['Request a Quote']);
  if (lang === 'nl') assert.match(dict[request], /^Stuur ons /);
  if (lang === 'es') assert.match(dict[request], /envíanos/);
  assert.equal(dict['Supply &amp; Quality'], dict['Supply & Quality']);
  assert.equal(displayText('&copy; FXF &amp; &lt; &amp;copy;'), '© FXF & &lt; &copy;');
  for (const k of [
    'Get a quote on WhatsApp',
    'Contact us via WhatsApp',
    'Request a Quote',
    'Wholesale Inquiry',
    'Discuss Your Order',
    'Bulk Order',
    'Mixed Sizes',
    'Home Jersey',
    'Away Jersey',
    'Player Version',
    'Fan Version',
    'Custom Names and Numbers',
  ])
    assert.ok(dict[k]);
}
const paragraph = 'The 2020⟪inline⟫Argentina⟪inline⟫away jersey.';
const shipping = "Most US/EU orders are shipped DDP.";
const arSample = {
  title: "Fan Jersey",
  seo: "Fan Jersey",
  meta: shipping,
  message: shipping,
  segments: [shipping],
};
const arLabels = {
  "Fan Jersey": "قميص نسخة المشجعين",
  [shipping]: "تُشحن معظم طلبات الولايات المتحدة والاتحاد الأوروبي بنظام DDP.",
};
assert.deepEqual(review(arSample, "ar", arLabels), []);
assert.ok(
  review(arSample, "ar", {
    ...arLabels,
    [shipping]: "تُشحن معظم طلبات الولايات المتحدة وأوروبا بنظام DDP.",
  }).includes("facts"),
);
assert.ok(
  review(arSample, "ar", {
    ...arLabels,
    "Fan Jersey": "قميص لجمهور المشجعين",
  }).includes("title"),
);
const linked = paragraphMask(paragraph, [1]);
assert.equal(linked.masked, 'The {YEAR} {TEAM} away jersey.');
assert.equal(
  linked.restore('La camiseta de {TEAM} de {YEAR}es azul.'),
  'La camiseta de⟪inline⟫Argentina⟪inline⟫de 2020 es azul.',
);
for (const v of [
  '{TEAM} {YEAR}',
  'de {TEAM} de {YEAR} y {TEAM}',
  'La {TEAM} azul',
  'A {TEAM} {YEAR} 42',
  '<b>{YEAR} {TEAM}</b>',
])
  assert.throws(() => linked.restore(v));
for (const season of ['2021', '2024/25']) {
  const item = paragraphMask(season + ' Argentina Dark Teal Retro Away Jersey');
  assert.equal(item.masked, 'Argentina Dark Teal Retro Away Jersey');
  assert.equal(
    item.restore('قميص الأرجنتين الاحتياطي الكلاسيكي'),
    season + ' قميص الأرجنتين الاحتياطي الكلاسيكي',
  );
  for (const bad of ['قميص 2022', 'قميص ٢٠٢١', 'قميص ⟦0⟧', '<b>قميص</b>', 'قميص $10', '⟪inline⟫'])
    assert.throws(() => item.restore(bad));
}
assert.equal(
  paragraphMask('2021 Argentina Away Jersey. More details.').masked,
  '⟦0⟧ Argentina Away Jersey. More details.',
);
for (const code of langs) {
  const dict = dictionary(code);
  const brief = dict['Contact us via WhatsApp⟪inline⟫with your quantity, size breakdown, print requirements and delivery destination.'];
  assert.equal(brief.split('⟪inline⟫').length, 2);
  assert.equal(brief.split('⟪inline⟫')[0], dict['Contact us via WhatsApp']);
  assert.ok(brief.split('⟪inline⟫')[1].length > 20);
  assert.ok(dict.Shorts && dict.Shorts !== 'Shorts');
}
assert.deepEqual(fieldWarnings('de', 'France', 'Frankreich'), []);
assert.deepEqual(fieldWarnings('fr', 'France', 'France'), []);
assert.deepEqual(fieldWarnings('nl', 'France', 'France'), ['team-language']);
assert.deepEqual(fieldWarnings('de', '2024 France', '2024Frankreich'), ['year-spacing']);
assert.deepEqual(fieldWarnings('nl', 'France Navy Gold Button Collar', 'France Navy Gold Button Collar thuisshirt'), ['team-language', 'mixed-copy']);
assert.deepEqual(fieldWarnings('fr', 'White Gold Tricolor Edge', 'Short White Gold Tricolor Edge'), ['mixed-copy']);
assert.deepEqual(fieldWarnings('de', 'https://example.org/France', 'https://example.org/France'), []);
assert.deepEqual(fieldWarnings('nl', 'Gold crest', 'Goudkleurig embleem'), []);
const tier = 'Unit price for orders of 1–9 pieces. Wholesale pricing is based on total order quantity.';
assert.equal(offerText('en', tier), tier);
for (const lang of langs) {
  assert.notEqual(offerText(lang, tier), tier);
  assert.ok(offerText(lang, tier).includes('1–9'));
  assert.equal(offerText(lang, 'Custom pricing'), 'Custom pricing');
}
const patches = paragraphMask('2022 France Navy Gold Fan Home Kit with Patches');
assert.equal(patches.masked, 'France Navy Gold Fan Home Kit with Patches');
assert.equal(patches.restore('Tenue domicile avec écussons'), '2022 Tenue domicile avec écussons');
assert.throws(() => patches.restore('2023 Tenue domicile'));
const ankle = paragraphMask('2025/26 France Royal Blue Peach Half-Zip training set - ankle edge');
assert.equal(ankle.restore('Francia conjunto de entrenamiento - bajo del pantalón'), '2025/26 Francia conjunto de entrenamiento - bajo del pantalón');
assert.throws(() => ankle.restore('Francia 2025/26'));
const numbered = paragraphMask('2025/26 France Zizou 10 Blue Red Stripe Tribute Jersey');
assert.equal(numbered.masked, 'France Zizou ⟦0⟧ Blue Red Stripe Tribute Jersey');
assert.equal(numbered.restore('قميص فرنسا زيزو ⟦0⟧'), '2025/26 قميص فرنسا زيزو 10');
for (const bad of ['قميص زيزو 10', 'قميص ⟦0⟧ ⟦0⟧', 'قميص ⟦1⟧', 'قميص زيزو'])
  assert.throws(() => numbered.restore(bad));
const arLink = paragraphMask(paragraph, [1], { Argentina: 'الأرجنتين' });
assert.equal(
  arLink.restore('قميص منتخب {TEAM} الاحتياطي لموسم {YEAR} الظاهر هنا.'),
  'قميص منتخب⟪inline⟫الأرجنتين⟪inline⟫الاحتياطي لموسم 2020 الظاهر هنا.',
);
for (const [v, reason] of [
  ['قميص {TEAM} المعروض', 'year-missing'],
  ['قميص {YEAR} منتخب الأرجنتين', 'team-missing'],
  ['قميص {TEAM} {TEAM} لعام {YEAR}', 'team-duplicate'],
  ['{TEAM} في {YEAR}', 'empty-left'],
  ['منتخب {YEAR} {TEAM}', 'empty-right'],
])
  assert.throws(() => arLink.restore(v), { message: 'placeholder-' + reason });
const esSample = {
  ...(await read('/')),
  anchors: { [paragraph]: [1] },
  segments: [paragraph, 'Shipping &amp; Delivery', 'Get a quote on WhatsApp'],
};
const labels = {
  [esSample.message]: 'Cotización para 12 piezas',
  ...dictionary('es'),
  [paragraph]: 'La camiseta de 2020 de⟪inline⟫Argentina⟪inline⟫es la de visitante.',
};
assert.ok(
  !review(esSample, 'es', {
    ...labels,
    [paragraph]: linked.restore('La camiseta de {TEAM} de {YEAR} es azul.'),
  }).includes('facts'),
);
assert.ok(!review(esSample, 'es', labels).includes('facts'));
assert.ok(
  review(esSample, 'es', {
    ...labels,
    [paragraph]: 'La 2020⟪inline⟫camiseta de Argentina⟪inline⟫es la de visitante.',
  }).includes('anchor'),
);
assert.ok(
  review(esSample, 'es', { ...labels, 'Get a quote on WhatsApp': 'Cotización sobre WhatsApp' }).includes(
    'inquiry',
  ),
);
const legacyFooter =
  'Selected football shirts, bringing together different teams and classic styles. Support personal consultation and bulk purchases, welcome to contact us for product details and offers.';
const conciseFooter = 'Football jerseys for individuals, teams and retailers. Contact us for a quote on one shirt or a bulk order.';
for (const lang of langs) for (const footerSource of [legacyFooter, conciseFooter]) {
  const res = await reuse(db, { ...(await read('/')), segments: [footerSource] }, lang, model);
  assert.ok(!res.todo.includes(footerSource));
  assert.ok(res.labels[footerSource]?.length > 60);
  assert.deepEqual(mask(res.labels[footerSource]).parts, []);
}
const common = 'Repeated footer phrase';
const sample = async (path) => ({
  ...(await read(path)),
  segments: [common, mode === 'rate' ? 'Changed text' : 'Another phrase'],
  contexts: { [common]: 'footer' },
});
sql.exec(
  "UPDATE locale_policy SET automatic=0, running=1,burst=1,daily_micros=100000000,cooldown=0,failures=0; UPDATE products SET description='new version' WHERE id IN (2,3)",
);
for (const id of ['p1', 'p2']) await requestTranslation(db, 'product', id, langs);
let busy = 0,
  peak = 0,
  requests = 0;
const parallel = {
  model,
  async run(system, fields) {
    busy++;
    peak = Math.max(peak, busy);
    requests++;
    await new Promise((resolve) => setTimeout(resolve, 3));
    busy--;
    return provider.run(system, fields);
  },
};
await Promise.all([schedule(db, parallel, sample, now), schedule(db, parallel, sample, now)]);
assert.equal(requests, 12);
assert.equal(peak, 3);
await schedule(db, parallel, sample, now + 300);
assert.equal(requests, 2 * langs.length);
assert.equal(n('SELECT count(*) FROM locale_memory'), 0);
assert.equal(n('SELECT sum(reused) FROM locale_usage'), 0);
const source = await sample('/');
const cached = await reuse(db, source, 'es', model);
assert.equal(cached.hits, 0);
sql
  .prepare('INSERT INTO locale_memory(digest,translation) VALUES(?,?)')
  .run(cached.keys.get(common), 'Unreviewed');
assert.equal((await reuse(db, source, 'es', model)).hits, 0);
assert.equal((await reuse(db, { ...source, contexts: { [common]: 'header' } }, 'es', model)).hits, 0);
assert.equal((await reuse(db, source, 'es', 'other-model')).hits, 0);
assert.equal((await reuse(db, source, 'ar', model)).hits, 0);
sql.exec("UPDATE locale_memory SET reviewed=1,translation='Texto aprobado'");
assert.equal((await reuse(db, source, 'es', model)).labels[common], 'Texto aprobado');
sql.exec("UPDATE products SET description='rate' WHERE id=2");
await requestTranslation(db, 'product', 'p1', langs);
mode = 'rate';
await schedule(db, parallel, sample, now + 600);
assert.equal(n('SELECT cooldown FROM locale_policy'), now + 1500);
await schedule(db, parallel, sample, now + 900);
assert.equal(requests, 2 * langs.length + 3);
assert.equal(n('SELECT running FROM locale_policy'), 0);
console.log('Burst, review memory, circuit breaker and concurrent scheduler checks passed');

// A malformed price in an otherwise valid response must not replay the other fields.
sql.exec("UPDATE locale_policy SET automatic=0,running=1,burst=0,failures=0,cooldown=0; UPDATE locale_queue SET paused=1; UPDATE products SET active=1 WHERE id=1");
mode = 'ok';
now += 2000;
const prepareRetry = async () => {
  sql.exec(`UPDATE storefront_translations SET publication_json='{"owner":"machine"}' WHERE public_id='p0' AND locale='es'`);
  await reset();
  await pauseTranslation(db, 'es', 'product', 'p0', false);
};
await prepareRetry();
const sizes = [];
const repair = {
  model,
  async run(system, fields) {
    sizes.push(Object.keys(fields).length);
    const answer = await provider.run(system, fields);
    if (sizes.length % 2 === 1) {
      const i = Object.keys(fields).find(key => fields[key].includes('Quote for'));
      assert.ok(i);
      answer.fields[i] += ' 999';
    }
    return answer;
  },
};
assert.equal(await tick(db, repair, read, now++), 'retry-format');
const retryState = JSON.parse(n("SELECT checkpoint FROM locale_queue WHERE locale='es' AND public_id='p0'"));
assert.equal(retryState.pending.length, 1);
assert.equal(retryState.labels[retryState.pending[0]], undefined);
assert.ok(!JSON.stringify(retryState).includes(' 999'));
assert.equal(await tick(db, repair, read, now++), 'review');
assert.ok(sizes[0] > 1);
assert.equal(sizes[1], 1);
assert.equal(n("SELECT checkpoint FROM locale_queue WHERE locale='es' AND public_id='p0'"), null);
await prepareRetry();
assert.equal(await tick(db, repair, read, now++), 'retry-format');
assert.equal(await tick(db, repair, async path => ({ ...await read(path), title: 'Changed' }), now++), 'stale-checkpoint');
assert.equal(sizes.length, 3);

sql.exec("UPDATE locale_policy SET burst=1,failures=0,cooldown=0,running=1; UPDATE products SET description='shared' WHERE id=1");
await requestTranslation(db, 'product', 'p0', ['fr','es','pt']);
for (const code of ['fr','es','pt']) await pauseTranslation(db, code, 'product', 'p0', false);
let reads = 0;
peak = requests = 0;
await schedule(db, parallel, async path => { reads++; return sample(path); }, now + 300, true, ['es','pt']);
assert.equal(peak, 2);
assert.equal(requests, 2);
assert.equal(reads, 1);
assert.equal(n("SELECT status FROM locale_publications WHERE public_id='p0' AND locale='fr'"), 'queued');
const term = 'Football Leagues';
const menu = { ...source, segments:[term], contexts:{[term]:'header'} };
assert.equal((await reuse(db, menu, 'es', model)).labels[term], 'Ligas de fútbol');
assert.equal((await reuse(db, menu, 'pt', model)).labels[term], 'Ligas de futebol');
assert.ok((await reuse(db, {...menu, contexts:{}}, 'pt', model)).todo.includes(term));
assert.equal((await reuse(db, menu, 'es', model, {[term]:'Editor'})).labels[term], 'Editor');
console.log('Two-language shared snapshot, targeted retries and context isolation passed', sizes);

// Isolate the catalog cron from test fixtures for unrelated queue modes.
sql.exec(`
  DELETE FROM locale_usage;
  DELETE FROM locale_queue;
  DELETE FROM locale_publications;
  DELETE FROM storefront_translations;
  DELETE FROM locale_changes;
  UPDATE languages SET is_enabled=1 WHERE locale IN ('es','pt');
  UPDATE locale_policy SET running=1,allow_reviewed=0,automatic=0,burst=1,cooldown=0,failures=0;
  INSERT INTO products(id,public_id,slug,active,name,description) VALUES
   (201,'prod_test1','catalog-one',1,'One','Description'),
   (202,'prod_test2','catalog-two',1,'Two','Description'),
   (203,'prod_test3','catalog-three',0,'Inactive','Description');
  INSERT INTO storefront_translations(locale,entity,public_id,title) VALUES('es','product','prod_test2','Manual');
  INSERT INTO locale_changes VALUES('catalog-drafts','es-pt','["prod_test1","prod_test2","prod_test3"]');
`);
mode='ok';
const catalogRun = () => schedule(db,parallel,sample,now+900,true,undefined,true);
requests = 0;
sql.exec("UPDATE locale_policy SET allow_reviewed=1");
assert.equal(await catalogRun(),'disabled');
sql.exec("UPDATE locale_policy SET allow_reviewed=0");
const runs = await Promise.all([catalogRun(),catalogRun()]);
assert.deepEqual(runs.sort(),['catalog-drained','disabled']);
assert.equal(requests,2);
assert.equal(n("SELECT count(*) FROM locale_publications WHERE status='review' AND locale IN ('es','pt') AND public_id='prod_test1'"),2);
assert.equal(n("SELECT count(*) FROM locale_publications"),2);
assert.equal(n("SELECT title FROM storefront_translations WHERE public_id='prod_test2'"),'Manual');
assert.equal(n("SELECT running FROM locale_policy"),0);
assert.equal(await catalogRun(),'disabled');
sql.exec("UPDATE locale_policy SET running=1");
assert.equal(await catalogRun(),'catalog-drained');
assert.equal(requests,2);
const manifest = ids => sql.prepare("UPDATE locale_changes SET version=? WHERE entity='catalog-drafts'").run(JSON.stringify(ids));
sql.exec("UPDATE products SET active=1 WHERE public_id='prod_test3'; UPDATE locale_policy SET running=1");
manifest(Array.from({length:51},(_,i)=>'prod_test'+i));
assert.equal(await catalogRun(),'catalog-drained');
assert.equal(requests,2);
manifest(['prod_test3']);
sql.exec("UPDATE locale_policy SET running=1; INSERT INTO locale_usage(lease,result) VALUES('orphan','reserved')");
assert.equal(await catalogRun(),'provider-unknown');
assert.equal(n('SELECT running FROM locale_policy'),0);
sql.exec("DELETE FROM locale_usage WHERE lease='orphan'; UPDATE locale_policy SET running=1");
for (let i=0;i<498;i++) {
  sql.prepare("INSERT INTO storefront_translations(locale,entity,public_id,title) VALUES('es','product',?,'x')").run('cap'+i);
  sql.prepare("INSERT INTO locale_publications VALUES('es','product',?,?,'published')").run('cap'+i,'/products/cap'+i);
}
assert.equal(n("SELECT count(*) FROM storefront_translations WHERE locale='es'"),500);
assert.equal(await catalogRun(),'catalog-drained');
assert.equal(requests,2);
assert.equal(n("SELECT count(*) FROM storefront_translations WHERE public_id='prod_test3'"),0);
console.log('Catalog manifest, lock, review-only, restart, billing and 500 limit passed');

const { catalogField } = await import('../../src/features/i18n/catalogDrafts.ts');
const inline = 'These stripes⟪inline⟫Argentina⟪inline⟫away';
for (const broken of ['De Argentina⟪inline⟫⟪inline⟫azul','De⟪inline⟫camiseta Argentina⟪inline⟫azul'])
  assert.throws(() => catalogField(inline,broken,'es',[1],{}), /placeholder/);
const validInline = 'De⟪inline⟫Argentina⟪inline⟫azul';
assert.equal(catalogField(inline,validInline,'es',[1],{}),validInline);
assert.equal(catalogField('Windbreaker','Windbreaker','pt',[],{}),'Corta-vento');
const url = 'https://www.fxfsource.com/products/windbreaker';
assert.equal(catalogField(url,url,'pt',[],{}),url);
sql.exec("DELETE FROM storefront_translations WHERE public_id LIKE 'cap%'; DELETE FROM locale_publications WHERE public_id LIKE 'cap%'; UPDATE locale_policy SET running=1,failures=0,cooldown=0");
let tries=0;
const badDraft={model,async run(system,fields){
  const result=await provider.run(system,fields);
  if(++tries>2)assert.match(system,/exact placeholder sequence/);
  result.fields['0']+=' 999';
  return result;
}};
assert.equal(await schedule(db,badDraft,sample,now+950,true,undefined,true),'catalog-drained');
assert.equal(tries,4);
assert.equal(n("SELECT count(*) FROM locale_publications WHERE status='failed' AND public_id='prod_test3'"),2);
assert.equal(n("SELECT cooldown FROM locale_policy"),0);
assert.equal(n("SELECT failures FROM locale_policy"),2);
