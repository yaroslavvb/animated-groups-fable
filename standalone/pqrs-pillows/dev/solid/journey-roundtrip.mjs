// journey-roundtrip.mjs — Part, press another card's slider, another chip and back, Join: is the closed picture the first one again?
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const PW = `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(pathToFileURL(PW).href);
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
const out = resolve(here, 'shots/roundtrip'); fs.mkdirSync(out, { recursive: true });
try {
  for (const [name, vp] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) for (let run = 0; run < 2; run++) {
    const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 2 })).newPage();
    await page.goto(pathToFileURL(resolve(here, '../../site/index.html')).href + '#k=2222', { waitUntil: 'load' });
    await page.waitForTimeout(900);
    await page.click('button.chip[data-sig="3333"]'); await page.waitForTimeout(900);
    const info = () => page.evaluate(() => { const P = window.__pqrs, s = P.surface(); return { j: P.state().ui.j, hash: P.state().hash, view: s.view && [s.view.az, s.view.el, s.view.zoom].map((x) => +x.toFixed(3)), shown: s.shown && s.shown.map((p) => p.map((x) => +x.toFixed(4))), frame: P.model().frame(0).frame.radius }; });
    const a = await info();
    await page.locator('#surf-wrap').screenshot({ path: `${out}/${name}-${run}-a.png` });
    await page.locator('#j-right').scrollIntoViewIfNeeded(); await page.click('#j-right'); await page.waitForTimeout(3200);
    // press the third card's Twist thumb
    const loc = page.locator('#cards .pq-card').nth(2).locator('input[type="range"]').nth(1);
    await loc.scrollIntoViewIfNeeded();
    const box = await loc.boundingBox(), r = await loc.evaluate((e) => ({ value: Number(e.value), min: Number(e.min), max: Number(e.max) }));
    const at = (r.value - r.min) / (r.max - r.min), thumb = Math.min(22, box.height);
    await page.mouse.move(box.x + thumb / 2 + at * (box.width - thumb), box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(70); await page.mouse.up(); await page.mouse.move(2, 2);
    await page.waitForTimeout(400);
    await page.locator('.pq-jchip').nth(2).scrollIntoViewIfNeeded();
    await page.locator('.pq-jchip').nth(2).click(); await page.waitForTimeout(1800);
    await page.locator('.pq-jchip').nth(0).click(); await page.waitForTimeout(1800);
    await page.locator('#j-left').scrollIntoViewIfNeeded(); await page.click('#j-left'); await page.waitForTimeout(4200);
    const b = await info();
    await page.locator('#surf-wrap').screenshot({ path: `${out}/${name}-${run}-b.png` });
    console.log(name, run, 'before', JSON.stringify(a), '\n        after', JSON.stringify(b));
    await page.close();
  }
} finally { await browser.close(); }
