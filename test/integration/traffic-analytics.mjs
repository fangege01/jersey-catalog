import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import { hashPassword } from '../../src/features/auth/password.ts';

const mf = new Miniflare({
  host: '127.0.0.1', port: 0, modules: true,
  scriptPath: 'dist/server/entry.mjs', modulesRoot: 'dist/server',
  assets: { directory: 'dist/client', binding: 'ASSETS', routerConfig: { has_user_worker: true } },
  compatibilityDate: '2026-07-20', compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['DB'], r2Buckets: ['BUCKET', 'FILES'], kvNamespaces: ['SESSION'],
  bindings: { AUTH_SECRET: randomUUID(), CANONICAL_ORIGIN: 'https://analytics.example' },
});

try {
  const db = await mf.getD1Database('DB');
  for (const name of readdirSync('migrations').filter(name => name.endsWith('.sql')).sort()) {
    const sql = readFileSync('migrations/' + name, 'utf8');
    await db.batch(unstable_splitSqlQuery(sql).map(statement => db.prepare(statement)));
  }
  const origin = (await mf.ready).origin;
  const visitor = randomUUID();
  const visit = randomUUID();
  const event = (data = {}) => ({
    id: randomUUID(), visitor, visit, path: '/', landing: '/', event: 'view', consent: true, ...data,
  });
  const post = (data, headers = {}) => fetch(origin + '/api/traffic', {
    method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(data),
  });
  const rows = async () => (await db.prepare('SELECT * FROM traffic_events ORDER BY id').all()).results;
  const chatgpt = { source: 'chatgpt.com' };
  const product = event({ ...chatgpt, path: '/products/football-jersey-one' });

  for (const payload of [event(chatgpt), product, product, event({ ...chatgpt, path: '/products/football-jersey-two' })]) {
    assert.equal((await post(payload)).status, 204);
  }
  const password = randomUUID();
  await db.prepare("INSERT INTO settings (key,value) VALUES ('setup_complete','1'), ('admin_password_hash',?)")
    .bind(await hashPassword(password)).run();
  const login = await fetch(origin + '/admin/login', {
    method: 'POST', redirect: 'manual', headers: { origin }, body: new URLSearchParams({ password }),
  });
  const cookie = login.headers.getSetCookie().find(value => value.startsWith('admin_session='))?.split(';')[0];
  assert.ok(cookie);
  async function dashboard(query = 'days=7') {
    const response = await fetch(origin + '/admin/traffic?' + query, { headers: { cookie } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    return response.text();
  }
  function tableCounts(html, title, label) {
    const start = html.indexOf(title);
    assert.notEqual(start,-1,title);
    const table = html.slice(start, html.indexOf('</table>',start));
    const row = [...table.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)]
      .find(([, markup]) => markup.match(/<th scope="row"[^>]*>\s*([^<]+)/)?.[1].trim() === label);
    assert.ok(row, label);
    return [...row[1].matchAll(/<td[^>]*>\s*(\d+)\s*<\/td>/g)].map(([, value]) => Number(value));
  }
  const initial = await dashboard();
  assert.deepEqual(tableCounts(initial, 'AI 引荐平台', 'ChatGPT'), [1, 1, 3, 2, 0, 0]);
  assert.deepEqual(tableCounts(initial, 'AI 引荐平台', 'Claude'), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(tableCounts(initial, 'AI 引荐平台', 'Meta AI'), [0, 0, 0, 0, 0, 0]);
  assert.ok((await rows()).every(row => row.channel === 'ai' && row.source === 'chatgpt.com' && row.landing_path === '/'));
  console.log('Traffic session: 1 visitor, 1 session, 3 page views, 1 replay ignored.');

  const otherVisitor = randomUUID();
  const scenarios = [
    [{ referrer: 'chat.openai.com' }, 'ai', 'chat.openai.com'],
    [{ referrer: 'www.claude.ai' }, 'ai', 'www.claude.ai'],
    [{ referrer: 'gemini.google.com' }, 'ai', 'gemini.google.com'],
    [{ referrer: 'grok.com' }, 'ai', 'grok.com'],
    [{ referrer: 'perplexity.ai' }, 'ai', 'perplexity.ai'],
    [{ referrer: 'copilot.microsoft.com' }, 'ai', 'copilot.microsoft.com'],
    [{ referrer: 'meta.ai', path: product.path }, 'ai', 'meta.ai'],
    [{ referrer: 'muse.ai' }, 'ai', 'muse.ai'],
    [{ source: 'meta-ai' }, 'ai', 'meta-ai'],
    [{ referrer: 'meta.ai.example.com' }, 'referral', 'meta.ai.example.com'],
    [{ referrer: 'l.facebook.com' }, 'social', 'l.facebook.com'],
    [{ source: 'meta_ai', medium: 'paid_social', referrer: 'meta.ai' }, 'paid', 'meta_ai'],
    [{ referrer: 'www.google.com' }, 'organic', 'google.com'],
    [{ referrer: 'www.bing.com' }, 'organic', 'bing.com'],
    [{ referrer: 'search.yahoo.com' }, 'organic', 'yahoo.com'],
    [{ referrer: 'duckduckgo.com' }, 'organic', 'duckduckgo.com'],
    [{ referrer: 'www.baidu.com' }, 'organic', 'baidu.com'],
    [{ referrer: 'yandex.ru' }, 'organic', 'yandex.ru'],
    [{ referrer: 'chatgpt.com.example.com' }, 'referral', 'chatgpt.com.example.com'],
    [{ referrer: 'news.example' }, 'referral', 'news.example'],
    [{ source: 'chatgpt.com', medium: 'cpc' }, 'paid', 'chatgpt.com'],
    [{}, 'direct', ''],
  ];
  for (const [signals, channel, source] of scenarios) {
    const payload = event({ visitor: otherVisitor, visit: randomUUID(), ...signals });
    assert.equal((await post(payload)).status, 204);
    assert.deepEqual(await db.prepare('SELECT channel, source FROM traffic_events WHERE id=?').bind(payload.id).first(), { channel, source });
  }
  const click = event({ ...chatgpt, path: product.path, event: 'whatsapp' });
  assert.equal((await post(click)).status, 204);
  assert.equal((await post(click)).status, 204);
  const snapshot = await rows();
  for (const headers of [{ 'sec-gpc': '1' }, { dnt: '1' }, ...['OAI-SearchBot', 'GPTBot', 'ClaudeBot', 'Googlebot', 'ChatGPT-User',
    'meta-webindexer', 'meta-externalagent', 'meta-externalfetcher']
    .map(ua => ({ 'user-agent': ua + '/1.0' }))]) {
    assert.equal((await post(event({ referrer: 'meta.ai', path: product.path }), headers)).status, 204);
  }
  assert.equal((await post(event({ ...chatgpt, consent: false }))).status, 400);
  assert.equal((await post(event(chatgpt), { origin: 'https://another.example' })).status, 403);
  assert.deepEqual(await rows(), snapshot);
  console.log(`Traffic API: ${scenarios.length} attribution scenarios, WhatsApp replay, consent, DNT, GPC, bots, and Origin passed.`);

  // A platform added to the allowlist must not retroactively change a stored channel.
  for (const source of ['chatgpt.com', 'meta.ai']) {
    const historical = event({ visitor: otherVisitor, visit: randomUUID() });
    await db.prepare(`INSERT INTO traffic_events
    (id,occurred_at,visitor_id,visit_id,kind,path,landing_path,country,channel,source,campaign,content,device,os,browser)
    VALUES (?, ?, ?, ?, 'page_view', '/', '/', '', 'referral', ?, '', '', '', '', '')`)
      .bind(historical.id, Math.floor(Date.now() / 1000), historical.visitor, historical.visit, source).run();
  }
  const settled = await rows();
  const final = await dashboard();
  assert.deepEqual(tableCounts(final, 'AI 引荐平台', 'ChatGPT'), [2, 2, 4, 2, 1, 1]);
  assert.deepEqual(tableCounts(final, 'AI 引荐平台', 'Meta AI'), [1, 3, 3, 1, 0, 0]);
  assert.deepEqual(tableCounts(final, '渠道汇总', 'AI 引荐'), [2, 10, 12, 1, 1]);
  assert.deepEqual(tableCounts(final, '渠道汇总', '其他引荐'), [1, 5, 5, 0, 0]);
  assert.deepEqual(tableCounts(final, '渠道汇总', '广告推广'), [1, 2, 2, 0, 0]);
  const aiTable = final.slice(final.indexOf('AI 引荐平台'), final.indexOf('</table>', final.indexOf('AI 引荐平台')));
  assert.match(aiTable, /<th\b[^>]*>商品浏览<\/th>/);
  assert.deepEqual(tableCounts(final, '主要自然搜索来源', 'Google'), [1, 1, 1, 0, 0]);
  assert.deepEqual(tableCounts(final, '主要自然搜索来源', 'Bing'), [1, 1, 1, 0, 0]);
  const filtered = await dashboard('days=7&channel=referral&source=chatgpt.com');
  assert.deepEqual(tableCounts(filtered, '渠道汇总', '其他引荐'), [1, 1, 1, 0, 0]);
  const metaFiltered = await dashboard('days=7&channel=ai&source=meta.ai');
  assert.deepEqual(tableCounts(metaFiltered, 'AI 引荐平台', 'Meta AI'), [1, 1, 1, 1, 0, 0]);
  assert.deepEqual(await rows(), settled);
  console.log('Traffic report: historical channel retained, distinct channel totals, filters, and platform zeroes verified.');

  const html = final;
  for (const label of ['访问会话', '独立访客 UV', '页面浏览 PV', '渠道汇总', 'AI 引荐平台',
    'ChatGPT', 'Claude', 'Other AI', 'Google', 'Bing', 'WhatsApp 点击']) assert.ok(html.includes(label), label);
  console.log('Traffic dashboard: signed-in SSR page and private cache policy passed.');

  const guide = '/guides/how-to-order-wholesale-football-jerseys-in-bulk';
  const guideClick = event({ path: guide, landing: guide, event: 'whatsapp' });
  assert.equal((await post(guideClick)).status, 204);
  assert.deepEqual(await db.prepare('SELECT kind,path,landing_path FROM traffic_events WHERE id=?').bind(guideClick.id).first(),
    { kind: 'whatsapp_click', path: guide, landing_path: guide });
  assert.equal((await post(event({ path: guide, landing: guide, consent: false }))).status, 400);
  assert.equal((await post(event({ path: '/guides/not-published' }))).status, 400);
  const inquiry = event({ ...chatgpt, path: product.path, event: 'whatsapp' });
  for (let i = 0; i < 2; i++) assert.equal((await post(inquiry)).status, 204);
  const clickReport = await dashboard('days=7&channel=ai&source=chatgpt.com');
  assert.ok(clickReport.includes('全站最近入库'));
  const detail = clickReport.split('最近 WhatsApp 点击')[1].split('</section>')[0];
  assert.ok(detail.includes(product.path) && detail.includes('chatgpt.com') && !detail.includes(guide));
  assert.equal((await rows()).filter(row => row.id === inquiry.id).length, 1);
  console.log('Guide traffic: saved a consented WhatsApp click and rejected unconsented and unknown guide events.');
} finally {
  await mf.dispose();
}
