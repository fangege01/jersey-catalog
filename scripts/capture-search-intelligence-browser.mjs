import { auditedViewports, ownSiteUrl } from '../src/features/search-intelligence/audit-targets.ts';

const url = ownSiteUrl(process.argv[2] ?? '');
const driver = process.env.FXF_BROWSER_DRIVER_MODULE;
if (!url || !driver) throw new Error('Specify a public FXF URL and FXF_BROWSER_DRIVER_MODULE.');
const { chromium } = await import(driver);
const browser = await chromium.launch({ executablePath: process.env.FXF_CHROMIUM_EXECUTABLE, headless: true });
try {
  const rows = [];
  for (const width of auditedViewports) {
    const context = await browser.newContext({
      viewport: { width, height: 900 }, extraHTTPHeaders: { DNT: '1', 'Sec-GPC': '1' }, serviceWorkers: 'block',
    });
    try {
      const page = await context.newPage();
      const response = await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
      if (!response || page.url() !== url) throw new Error('The URL did not return a direct browser response.');
      const geometry = await page.evaluate(async () => {
        await document.fonts.ready;
        return {
          viewportWidth: window.innerWidth,
          documentWidth: Math.max(window.innerWidth, document.documentElement.scrollWidth, document.body.scrollWidth),
          navigationMs: Math.round((performance.getEntriesByType('navigation')[0]?.loadEventEnd || performance.now()) * 10) / 10,
        };
      });
      rows.push({ width, status: response.status(), ...geometry });
    } finally {
      await context.close();
    }
  }
  process.stdout.write(JSON.stringify({ url, observedAt: new Date().toISOString(), rows }, null, 2) + '\n');
} finally {
  await browser.close();
}
