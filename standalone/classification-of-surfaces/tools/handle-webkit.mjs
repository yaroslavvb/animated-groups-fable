// handle-webkit.mjs — the 3D pane in Playwright's WebKit (Safari's engine) for a few cases that draw tubes: runs on the
// M5 (the Mac here with WebKit), one or more builds in one browser; prints one JSON line per case and saves the pane.
//   node handle-webkit.mjs --pages ~/tmp/cos-handle/index-before.html,~/tmp/cos-handle/index-after.html --tags before,after
//                          --shots ~/tmp/cos-handle/shots [--schemes light,dark]
// Sizes: desk 1280 x 800 at 2x and an iPhone-like 390 x 844 at 3x (touch).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const PW = process.env.PLAYWRIGHT_MJS || '/Users/yaroslavvb/git/spacesheep-extension/node_modules/playwright/index.mjs';
const { webkit } = await import(PW);
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const pages = opt.pages.split(',').map((p) => path.resolve(p)), tags = (opt.tags || 'a,b').split(','), shots = path.resolve(opt.shots);
const schemes = (opt.schemes || 'light').split(',');
fs.mkdirSync(shots, { recursive: true });
const T = 'window.__surfaces.tabs';
const CASES = [
  ['sym-o632', '#sym&k=o%2A632', []],
  ['sym-ooo', '#sym&k=ooo', []],
  ['tidy-oo', '#tidy&k=oo', []],
  ['tidy-X', '#tidy&k=X', []],
  ['zip-handle-100', '#zip', [`${T}.zip.setKind('handle')`, `${T}.zip.setT(1)`]],
  ['zip-crosshandle-50', '#zip', [`${T}.zip.setKind('crosshandle')`, `${T}.zip.setT(0.5)`]],
];
const SIZES = { desk: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true } };
const browser = await webkit.launch();
let errors = 0;
try {
  for (const [size, S] of Object.entries(SIZES)) for (const scheme of schemes) for (let p = 0; p < pages.length; p++) {
    const ctx = await browser.newContext({ ...S, colorScheme: scheme });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => { errors++; errs.push(e.message); });
    page.on('console', (m) => { if (m.type() === 'error') { errors++; errs.push(m.text()); } });
    for (const [name, hash, steps] of CASES) {
      await page.goto('about:blank');
      await page.goto(pathToFileURL(pages[p]).href + hash, { waitUntil: 'load' });
      await page.waitForTimeout(800);
      for (const s of steps) await page.evaluate(`(async () => (${s}))()`);
      await page.waitForTimeout(1300);
      await page.locator('#pane').screenshot({ path: path.join(shots, `webkit-${size}-${scheme}-${name}-${tags[p]}.png`) });
      const st = await page.evaluate(() => { const R = window.__surfaces.stage.R; return { ok: R.ok, vertices: R.stats.vertices, triangles: R.stats.triangles, cpuMs: +(R.stats.cpuMs || 0).toFixed(2) }; });
      console.log(JSON.stringify({ size, scheme, tag: tags[p], name, ...st, errors: errs.splice(0) }));
    }
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(JSON.stringify({ errors }));
process.exit(errors ? 1 : 0);
