#!/usr/bin/env node
// jitter-120hz-check.mjs — Headless 120 Hz smoothness, zero-layout-thrash, and SO(3) precision audit
// for standalone/voronoi-star532 (Metal WebGL2 + virtual 8.3333 ms 120 Hz pacer).

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i++) {
  if (!args[i].startsWith('--')) continue;
  const k = args[i].slice(2);
  opt[k] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
}

const here = path.dirname(new URL(import.meta.url).pathname);
const siteHtml = path.resolve(here, '..', 'site', 'index.html');

function resolvePlaywrightPath() {
  const candidates = [
    process.env.PLAYWRIGHT_MJS,
    path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'),
    '/Users/solid/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs',
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return pathToFileURL(c).href;
  return 'playwright';
}

const { chromium } = await import(resolvePlaywrightPath());
const chromeBin = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

let srv = null;
let baseUrl = opt.url;
if (!baseUrl) {
  const html = fs.readFileSync(siteHtml);
  srv = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${srv.address().port}/`;
}

const browser = await chromium.launch({
  headless: true,
  executablePath: fs.existsSync(chromeBin) ? chromeBin : undefined,
  args: [
    '--use-gl=angle',
    '--use-angle=metal',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--disable-frame-rate-limit',
    '--disable-gpu-vsync',
  ],
});

const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : 0);
const det3 = (m) =>
  m[0] * (m[4] * m[8] - m[5] * m[7]) -
  m[1] * (m[3] * m[8] - m[5] * m[6]) +
  m[2] * (m[3] * m[7] - m[4] * m[6]);

let passed = 0, failed = 0;
function record(label, ok, detail) {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label} | ${detail}`);
}

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 960 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));

  await page.addInitScript(() => {
    const PERIOD = 1000 / 120;
    let nextId = 1, queue = new Map(), timer = 0, vNow = performance.now();
    window.__perfProbe = {
      active: false, frames: [], layoutReads: 0, styleReads: 0,
      reset() { this.frames = []; this.layoutReads = 0; this.styleReads = 0; this.active = true; },
      stop() { this.active = false; return { frames: this.frames, layoutReads: this.layoutReads, styleReads: this.styleReads }; },
    };
    const origGbr = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      if (window.__perfProbe.active) window.__perfProbe.layoutReads++;
      return origGbr.call(this);
    };
    const origGcs = window.getComputedStyle;
    window.getComputedStyle = function (...a) {
      if (window.__perfProbe.active) window.__perfProbe.styleReads++;
      return origGcs.apply(this, a);
    };
    function pump() {
      timer = 0;
      const wall = performance.now();
      while (vNow + PERIOD <= wall + 0.25) vNow += PERIOD;
      const ts = vNow;
      const batch = [...queue.entries()];
      queue.clear();
      const t0 = performance.now();
      for (const [, cb] of batch) { try { cb(ts); } catch (e) { console.error(e); } }
      const jsMs = performance.now() - t0;
      if (window.__perfProbe.active) window.__perfProbe.frames.push({ ts, wall: t0, jsMs });
      if (queue.size) schedule();
    }
    function schedule() { if (!timer) timer = setTimeout(pump, Math.max(0, (vNow + PERIOD) - performance.now())); }
    window.requestAnimationFrame = (cb) => { const id = nextId++; queue.set(id, cb); schedule(); return id; };
    window.cancelAnimationFrame = (id) => { queue.delete(id); };
  });

  await page.goto(baseUrl + '#theme=dark', { waitUntil: 'load' });
  await page.waitForFunction(() => window.star532 && window.star532.state().frames >= 1);
  await page.waitForTimeout(150);

  async function measureCase(label, setupFn, runMs = 900, opts = {}) {
    await page.evaluate(setupFn);
    await page.waitForTimeout(120);
    await page.evaluate(() => {
      window.star532.resetSkips();
      window.star532.trace.start();
      window.__perfProbe.reset();
    });
    if (opts.drive) await opts.drive();
    else await page.waitForTimeout(runMs);
    const res = await page.evaluate(() => {
      const pr = window.__perfProbe.stop();
      const tr = window.star532.trace.stop();
      const st = window.star532.state();
      const sy = window.star532.sync();
      return { pr, tr, st, sy };
    });

    const works = res.tr.map((f) => f.workMs).sort((a, b) => a - b);
    const gpus = res.tr.map((f) => f.gpuMs).filter((v) => v > 0).sort((a, b) => a - b);
    const dts = [];
    for (let i = 1; i < res.tr.length; i++) dts.push(res.tr[i].t - res.tr[i - 1].t);
    dts.sort((a, b) => a - b);
    const p50Work = pct(works, 0.5);
    const p95Work = pct(works, 0.95);
    const maxWork = works.length ? works[works.length - 1] : 0;
    const p50Gpu = pct(gpus, 0.5);
    const p95Gpu = pct(gpus, 0.95);
    const p95Dt = pct(dts, 0.95);
    const dErr = Math.abs(det3(res.st.view) - 1);
    const minFrames = opts.minFrames || 40;
    const maxLayout = opts.maxLayout ?? 0;
    const okCase =
      res.tr.length >= minFrames &&
      res.pr.layoutReads <= maxLayout &&
      res.pr.styleReads === 0 &&
      p95Work < 4.5 &&
      dErr < 1e-6;

    record(
      label,
      okCase,
      `n=${res.tr.length} cpu p50=${p50Work.toFixed(2)}ms p95=${p95Work.toFixed(2)}ms max=${maxWork.toFixed(2)}ms | gpu p50=${p50Gpu.toFixed(2)}ms p95=${p95Gpu.toFixed(2)}ms | dt p95=${p95Dt.toFixed(2)}ms | layout=${res.pr.layoutReads} style=${res.pr.styleReads} | detErr=${dErr.toExponential(1)}`
    );
  }

  await measureCase('Play 120 Hz Sharp (3.0 r/s)', () => {
    window.star532.setChart('globe');
    window.star532.setRate('native');
    window.star532.setBlur('off');
    window.star532.setSpeed(3.0);
    window.star532.setPlaying(true);
  });

  await measureCase('Play 120 Hz Tent Flow sinc^2 (4.0 r/s)', () => {
    window.star532.setChart('globe');
    window.star532.setRate('native');
    window.star532.setBlur('tent');
    window.star532.setBlurMode('flow');
    window.star532.setSpeed(4.0);
    window.star532.setPlaying(true);
  });

  await measureCase('Play 120 Hz 2f Flow Blur (4.0 r/s)', () => {
    window.star532.setChart('globe');
    window.star532.setRate('native');
    window.star532.setBlur('2f');
    window.star532.setBlurMode('flow');
    window.star532.setSpeed(4.0);
    window.star532.setPlaying(true);
  });

  await measureCase('Play 120 Hz Tent Exact Limb Blur (4.0 r/s)', () => {
    window.star532.setChart('globe');
    window.star532.setRate('native');
    window.star532.setBlur('tent');
    window.star532.setBlurMode('exact');
    window.star532.setSpeed(4.0);
    window.star532.setPlaying(true);
  });

  await measureCase('Play 120 Hz Stereographic Tent Flow (3.0 r/s)', () => {
    window.star532.setChart('stereo');
    window.star532.setRate('native');
    window.star532.setBlur('tent');
    window.star532.setBlurMode('flow');
    window.star532.setSpeed(3.0);
    window.star532.setPlaying(true);
  });

  await measureCase('Play 60 Hz Paced Tent Flow (3.0 r/s)', () => {
    window.star532.setChart('globe');
    window.star532.setRate('60hz');
    window.star532.setBlur('tent');
    window.star532.setBlurMode('flow');
    window.star532.setSpeed(3.0);
    window.star532.setPlaying(true);
  }, 900, { minFrames: 25 });

  await measureCase('Rapid Wheel Bursts 120 Hz Tent Flow', () => {
    window.star532.setPlaying(false);
    window.star532.setChart('globe');
    window.star532.setRate('native');
    window.star532.setBlur('tent');
    window.star532.setBlurMode('flow');
  }, 900, {
    minFrames: 30,
    drive: async () => {
      for (let i = 0; i < 18; i++) {
        await page.evaluate((k) => window.star532.wheel(260 * Math.cos(k * 0.2), 180 * Math.sin(k * 0.2)), i);
        await page.waitForTimeout(45);
      }
    },
  });

  record('Zero page errors', errs.length === 0, errs.join('; ') || 'clean');
  await ctx.close();
} finally {
  await browser.close();
  if (srv) srv.close();
}

console.log(`\n120 Hz Summary: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
