// node dev/solid/probe-chain-page.mjs '<hash>' : the chainmail's probe on the built page (where the pane has each cone
// point, and the chainmail's own pixel there), its info, and a picture of the Pattern pane.
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const PW = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
page.on('pageerror', (e) => console.log('page error', e.message));
await page.goto(pathToFileURL(resolve(here, '../../site/index.html')).href + (process.argv[2] || '#k=3333&tw=0.17&print=chain'));
await page.waitForTimeout(1500);
const out = await page.evaluate(() => ({ probe: window.__pqrs.chainProbe(), info: window.__pqrs.chainInfo(), view: window.__pqrs.pattern.getView(), hash: location.hash }));
console.log(JSON.stringify(out, null, 1).slice(0, 2400));
await page.locator('#pat-wrap').screenshot({ path: resolve(here, 'shots/probe-chain.png') });
await browser.close();
