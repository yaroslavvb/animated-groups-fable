// The page's poster for link cards (og:image), 1200 x 630: the two panes as the film shows them, at a twist of
// my choosing (default 1/2: the hexagons fit, the cut winds half a turn).   usage: node poster.mjs <index.html> <out.png> [twist]
import path from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`);
const [where, out, twist] = process.argv.slice(2);
if (!where || !out) { console.log('usage: node poster.mjs <index.html> <out.png> [twist]'); process.exit(2); }
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--force-color-profile=srgb'] });
const page = await (await browser.newContext({ viewport: { width: 800, height: 420 }, deviceScaleFactor: 1.5, colorScheme: 'light' })).newPage();
await page.goto('file://' + path.resolve(where) + '#film=2', { waitUntil: 'load' });
await page.waitForFunction(() => window.__twist && window.__twist.film);
await page.evaluate(() => window.__twist.film.hold());
// the film's look (its pen, its closer plane), but the stage is the whole card and holds the two panes alone
await page.addStyleTag({ content: 'html.film { --u: 1.1px !important; } html.film main { width: 800px !important; height: 420px !important; padding: 10px !important; } html.film h1, html.film .ctl { display: none !important; } html.film .pane { height: 400px !important; }' });
await page.evaluate((t) => { const T = window.__twist; T.set(t); T.setJourney(0); T.view.zoom = 1.12; T.draw(); }, twist === undefined ? 0.5 : Number(twist));
await page.waitForTimeout(400);
await page.screenshot({ path: out });
await browser.close();
console.log('wrote', out);
