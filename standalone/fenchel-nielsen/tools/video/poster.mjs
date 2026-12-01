// The simple page's poster (og:image), 1200 x 630: the page after one cut with a little twist.  usage: node poster.mjs <simple.html> <out.png>
const { chromium } = await import(`${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`);
const [where, out] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'] });
const page = await (await browser.newContext({ viewport: { width: 800, height: 420 }, deviceScaleFactor: 1.5, colorScheme: 'light' })).newPage();
await page.goto('file://' + where + '#k=3333&eye=-0.32_0.2_1', { waitUntil: 'load' });
await page.waitForFunction(() => window.fn && window.fn.state); await page.waitForTimeout(600);
await page.addStyleTag({ content: '.simple .ctrl-bar, .simple .more, .simple .status, .simple .steps, .simple .cards, .simple .stage-hint, .simple .hint, .simple .feats { display: none !important; } .simple .stage, .simple .pane-surface .stage { height: 296px !important; } .simple .stage-disc { min-height: 296px !important; } html { overflow: hidden !important; }' });
await page.evaluate(() => { window.fn.choose({ f: 3 }); window.fn.choose({ f: 2 }); }); await page.waitForTimeout(300);
await page.click('#cut'); await page.waitForFunction(() => !window.fn.state().moving, null, { timeout: 15000 });
const id = await page.evaluate(() => window.fn.state().cuts[0].id);
await page.evaluate((id) => { const el = document.querySelector('#tw' + id); el.value = '0.14'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, id);
await page.waitForTimeout(1500);
await page.mouse.move(790, 415);
await page.waitForTimeout(300);
await page.screenshot({ path: out });
await browser.close();
console.log('wrote', out);
