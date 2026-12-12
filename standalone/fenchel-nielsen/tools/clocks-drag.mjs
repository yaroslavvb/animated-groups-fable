#!/usr/bin/env node
// clocks-drag.mjs [page file] [out dir] [spec.json] — the Clocks print while the picture is dragged: how long a frame's
// drawing takes when the scrolls must be laid out anew at every frame, and how far apart the frames come. In headless
// Chrome on a real GPU (the mini); by hand, not part of the checks. README, "Clocks", "How it is drawn".
//   node tools/clocks-drag.mjs                              the local build, ∗237, 3333 and ∗632
//   node tools/clocks-drag.mjs site/index.html out my.json  other cases: [{ name, hash, w, h, dsf }]
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(new URL(import.meta.url).pathname);
const [file = path.join(here, '..', 'site', 'index.html'), outDir = path.join(os.tmpdir(), 'clocks-drag'), specFile] = process.argv.slice(2);
const spec = specFile ? JSON.parse(fs.readFileSync(specFile, 'utf8')) : [
  { name: 'drag-237', hash: 'k=*237&print=clocks&tc=t2.1.1.1' }, { name: 'drag-3333', hash: 'k=3333&print=clocks&tc=t3.1.0.0' }, { name: 'drag-632', hash: 'k=*632&print=clocks&tc=c2.0.1.0_t2.1.0.1' },
];
fs.mkdirSync(outDir, { recursive: true });
const html = fs.readFileSync(file);
const server = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/${path.basename(file)}`;
const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars', '--use-angle=metal'] });
for (const s of spec) {
  const ctx = await browser.newContext({ viewport: { width: s.w || 1280, height: s.h || 800 }, deviceScaleFactor: s.dsf || 1, colorScheme: 'dark' });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 200)));
  await page.goto(base + '#' + s.hash, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.fn && window.fn.clocks && window.fn.clocks().on && window.fn.clocks().drawn > 0, null, { timeout: 30000 }).catch(() => null);
  await page.waitForTimeout(1500);
  const box = await (await page.$('#stage2')).boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const still = await page.evaluate(() => window.fn.clocks().ms);
  // (the frames' own times while the drag runs: a watcher inside the page)
  await page.evaluate(() => { window.__ck = { ms: [], dt: [], last: performance.now() }; const tick = () => { const n = performance.now(); window.__ck.dt.push(n - window.__ck.last); window.__ck.last = n; const st = window.fn.clocks(); window.__ck.ms.push(st.ms); (window.__ck.parts = window.__ck.parts || []).push(st.parts || [0, 0, 0]); window.__ckRaf = requestAnimationFrame(tick); }; window.__ckRaf = requestAnimationFrame(tick); });
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 90; i++) await page.mouse.move(cx + 110 * Math.sin(i / 14), cy + 70 * Math.sin(i / 9));
  await page.mouse.up();
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => { cancelAnimationFrame(window.__ckRaf); const c = window.__ck, sort = (a) => a.slice().sort((x, y) => x - y), q = (a, p) => sort(a)[Math.min(a.length - 1, Math.floor(p * a.length))]; const worst = (c.parts || []).slice().sort((x, y) => (y[0] + y[1] + y[2]) - (x[0] + x[1] + x[2])).slice(0, Math.max(1, Math.floor(0.1 * c.ms.length))), mean = (k) => worst.reduce((a, x) => a + x[k], 0) / worst.length; return { parts: [mean(0), mean(1), mean(2)], frames: c.ms.length, msMed: q(c.ms, 0.5), ms95: q(c.ms, 0.95), dtMed: q(c.dt, 0.5), dt95: q(c.dt, 0.95), copies: window.fn.clocks().copies }; });
  console.log(`${s.name}: still ${still.toFixed(1)} ms a frame; dragged: ${r.frames} frames, the scrolls' drawing ${r.msMed.toFixed(1)} ms (95th in a hundred: ${r.ms95.toFixed(1)}); from frame to frame ${r.dtMed.toFixed(1)} ms (95th: ${r.dt95.toFixed(1)}); the slowest tenth of the frames: ${r.parts[0].toFixed(1)} ms finding the copies, ${r.parts[1].toFixed(1)} their places, ${r.parts[2].toFixed(1)} the drawing; ${r.copies} copies; errors: ${errs.length ? errs.join(' | ') : 'none'}`);
  await ctx.close();
}
await browser.close(); server.close();
