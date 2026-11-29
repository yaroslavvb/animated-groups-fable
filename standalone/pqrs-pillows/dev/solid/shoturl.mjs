// shoturl.mjs <url> <out.png> [width height waitMs]: a picture of any page (one headless Chrome)
import { pathToFileURL } from 'node:url';
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const [url, out, w = 1400, h = 1000, wait = 3500] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
try {
  const page = await (await browser.newContext({ viewport: { width: Number(w), height: Number(h) } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(Number(wait));
  await page.screenshot({ path: out });
  console.log('shot', out, errors.length ? 'errors: ' + errors.slice(0, 2).join(' | ') : '');
} finally { await browser.close(); }
