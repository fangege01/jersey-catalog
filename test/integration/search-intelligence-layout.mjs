import assert from 'node:assert/strict';

const origin = 'https://www.fxfsource.com';
const dashboard = '/admin/search-intelligence';
const callback = origin + '/api/admin/search-intelligence/oauth-callback';
const widths = [320, 360, 375, 390, 414, 430, 768, 1440];

// The browser sees the production origin, but every request is served by the
// isolated fixture Worker. This exercises Astro's full callback URL and CSS.
export async function verifySearchIntelligenceLayout({ browserDriver, dispatch, cookie, tabs, evidenceId }) {
  const { chromium } = await import(browserDriver);
  const browser = await chromium.launch({
    executablePath: process.env.FXF_CHROMIUM_EXECUTABLE || undefined,
    headless: true,
  });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true });
    await context.route('**/*', async (route) => {
      const request = route.request();
      if (new URL(request.url()).origin !== origin) {
        await route.abort();
        return;
      }
      assert.equal(request.method(), 'GET', 'Layout test must not submit a form');
      const response = await dispatch(request.url(), { headers: { cookie } });
      const headers = Object.fromEntries(response.headers);
      delete headers['content-encoding'];
      delete headers['content-length'];
      await route.fulfill({ status: response.status, headers, body: Buffer.from(await response.arrayBuffer()) });
    });
    const page = await context.newPage();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      for (const view of tabs) {
        const label = `${width}px ${view}`;
        const response = await page.goto(origin + dashboard + '?view=' + view);
        assert.equal(response?.status(), 200, label);
        const nav = page.getByRole('navigation', { name: '搜索增长模块' });
        assert.equal(await nav.getByRole('link').count(), tabs.length, label);
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, label);
        if (view === 'connections') {
          const callbackCode = page.locator('code.oauth-callback');
          assert.equal(await callbackCode.textContent(), callback, label);
          assert.ok(await callbackCode.evaluate((el) => el.scrollWidth <= el.clientWidth), label);
          for (const provider of ['google', 'bing', 'openai', 'gemini', 'claude', 'grok']) {
            assert.ok(await page.getByRole('heading', { name: provider, exact: true }).isVisible(), `${label} ${provider}`);
          }
          const credentials = page.locator('input[type=password]');
          assert.equal(await credentials.count(), 6, label);
          for (const input of await credentials.all()) {
            assert.equal(await input.inputValue(), '', label);
            assert.ok(await input.isEditable(), label);
          }
          assert.ok(await page.getByRole('button', { name: '连接 Google', exact: true }).isEnabled(), label);
          assert.ok(await page.getByRole('button', { name: '保存 Google 客户端', exact: true }).isEnabled(), label);
        }
        if (view === 'geo') {
          const exportPath = '/api/admin/search-intelligence/export?id=' + evidenceId;
          const evidence = page.locator('details.evidence').filter({
            has: page.locator('a').filter({ hasText: '下载 JSON 证据' }),
          });
          assert.equal(await evidence.count(), 1, label);
          await evidence.locator('summary').click();
          for (const [name, path] of [['下载 JSON 证据', exportPath], ['下载 CSV', exportPath + '&format=csv']]) {
            const link = evidence.getByRole('link', { name, exact: true });
            assert.equal(await link.getAttribute('href'), path, label);
            assert.ok(await link.isVisible(), label);
          }
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, label + ' expanded');
        }
      }
      console.log(`Search Intelligence browser layout: ${width}px · ${tabs.length} views passed`);
    }
  } finally {
    await browser.close();
  }
}
