// node dev/solid/play-frames.mjs [k] [startTw] [frames] : the Surface pane frame by frame while a Twist plays, at the
// play's own pace (src/play.js), 60 frames a second: pictures dev/solid/shots/play-<k>-NN.png and one sheet of them.
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { startAt, advance } from '../../src/play.js';
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { PNG } = require(`${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/pngjs`);
const k = process.argv[2] || '3333', start = Number(process.argv[3] ?? -0.012), frames = Number(process.argv[4] || 16), every = Number(process.argv[5] || 1);
const { chromium } = await import(pathToFileURL(PW).href);
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => console.log('page error', e.message));
await page.goto(pathToFileURL(resolve(here, '../../site/index.html')).href + `#k=${k}&tw=${start}`, { waitUntil: 'load' });
await page.waitForTimeout(1800);
const clock = startAt(start), pics = [], tws = [];
for (let i = 0; i < frames; i++) {
  if (i) for (let s = 0; s < every; s++) { const step = advance(clock, 1 / 60); await page.evaluate((st) => window.__pqrs.turn(st), step); }
  await page.waitForTimeout(120);
  tws.push(await page.evaluate(() => window.__pqrs.state().tw));
  pics.push(PNG.sync.read(await page.locator('#surf-wrap').screenshot()));
}
await browser.close();
// a sheet: the middle of each picture, side by side, in rows of 8
const cw = 300, ch = 300, cols = 8, rows = Math.ceil(pics.length / cols), sheet = new PNG({ width: cw * cols, height: ch * rows });
sheet.data.fill(255);
pics.forEach((p, n) => {
  const x0 = Math.floor((p.width - cw) / 2), y0 = Math.floor((p.height - ch) / 2), ox = (n % cols) * cw, oy = Math.floor(n / cols) * ch;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = 4 * ((y0 + y) * p.width + x0 + x), o = 4 * ((oy + y) * sheet.width + ox + x); sheet.data[o] = p.data[i]; sheet.data[o + 1] = p.data[i + 1]; sheet.data[o + 2] = p.data[i + 2]; sheet.data[o + 3] = 255; }
});
fs.writeFileSync(resolve(here, `shots/play-${k}-sheet.png`), PNG.sync.write(sheet));
console.log(`${k}: Twists ${tws.map((t) => t.toFixed(4)).join(' ')}`);
