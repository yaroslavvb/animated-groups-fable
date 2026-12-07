#!/usr/bin/env node
// eval-fleet.mjs — Standardized 42-scenario fleet evaluator for Fenchel–Nielsen.
//
// Runs all 28 State-of-Jerk baseline scenarios + 14 telemetry/sharpness/pop scenarios against
// a built bundle (--html) or live URL (--url), on Chrome (Playwright, --headed or headless Metal)
// or Mac Safari (--safari via /usr/bin/safaridriver + caffeinate).
//
// Automatically captures Chrome CDP traces (`--cdp-trace-dir <dir>`) for any Chrome scenario with
// skips > 0 or pops > 0 and extracts exact event slices around every skip timestamp.
//
// Usage:
//   node tools/perf/eval-fleet.mjs [--html site/index.html | --url URL]
//     [--headed] [--safari] [--device-label "M5 Max Chrome"]
//     [--vp 1280x960] [--filter <regex>] [--cdp-trace-dir /tmp/traces] [--out report.json]

import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FN_ROOT = path.resolve(HERE, '../..');
const DEFAULT_HTML = path.join(FN_ROOT, 'site/index.html');
const CHROME_BIN = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SAFARI_BIN = '/usr/bin/safaridriver';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
const round3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0);

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1));
  return sorted[idx];
}

function summarize(arr) {
  const clean = arr.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!clean.length) return { n: 0, p50: 0, p95: 0, max: 0 };
  const mid = clean.length & 1 ? clean[(clean.length - 1) >> 1] : 0.5 * (clean[(clean.length >> 1) - 1] + clean[clean.length >> 1]);
  return { n: clean.length, p50: round2(mid), p95: round2(pct(clean, 0.95)), max: round2(clean[clean.length - 1]) };
}

function resolvePlaywrightPath() {
  const candidates = [
    process.env.PLAYWRIGHT_MJS,
    path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'),
    '/Users/solid/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs',
    '/Users/yaroslavvb/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs',
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return pathToFileURL(c).href;
  return 'playwright';
}

export const FLEET_SCENARIOS = [
  // ---- A. 28 State-of-Jerk Baseline Scenarios (exact match to 0d5a795e desktop suite) ----
  { id: 'jets-3333-play', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Play', hash: 'k=3333&print=jets', act: { kind: 'play', ms: 2500 } },
  { id: 'jets-3333-drag', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Drag / Swipe', hash: 'k=3333&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'jets-3333-rot', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Rotate + Coast', hash: 'k=3333&print=jets', act: { kind: 'rot', ms: 1400 } },
  { id: 'jets-3333-pinch', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Pinch Zoom', hash: 'k=3333&print=jets', act: { kind: 'pinch', ms: 1400, fromZ: 1, toZ: 2.6 } },
  { id: 'jets-3333-wheel', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Wheel Zoom', hash: 'k=3333&print=jets', act: { kind: 'wheel-pan', bursts: 3, dy: -900, ctrl: true } },
  { id: 'jets-3333-paint', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Brush Paint', hash: 'k=3333&print=jets', act: { kind: 'paint', ms: 1300 } },
  { id: 'jets-3333-uhp-drag', suite: 'baseline', part: 'Pattern · Jets', label: '3333 UHP · Drag', hash: 'k=3333&chart=uhp&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2', uhp: true } },
  { id: 'jets-3333-klein-drag', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Klein · Drag', hash: 'k=3333&chart=klein&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'jets-23i-rot', suite: 'baseline', part: 'Pattern · Jets', label: '23∞ Modular Cusp · Rotate', hash: 'k=23i&print=jets', act: { kind: 'rot', ms: 1400 } },
  { id: 'jets-3s3-pinch', suite: 'baseline', part: 'Pattern · Jets', label: '3*3 Plane · Pinch / Swipe', hash: 'k=3*3&print=jets', act: { kind: 'pinch', ms: 1400, fromZ: 1, toZ: 2.5 } },
  { id: 'jets-3dot-zoom', suite: 'baseline', part: 'Pattern · Jets', label: '3• Rosette · Pinch Zoom', hash: 'k=3.&print=jets', act: { kind: 'pinch', ms: 1400, fromZ: 1, toZ: 2.8 } },
  { id: 'jets-s432-drag', suite: 'baseline', part: 'Pattern · Jets', label: '*432 Globe · Drag / Flicks', hash: 'k=*432&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'jets-2s2-play', suite: 'baseline', part: 'Pattern · Jets', label: '2*2 Globe · Play', hash: 'k=2*2&print=jets', act: { kind: 'play', ms: 2500 } },
  { id: 'jets-3333-slider', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Jets · Length Slider', hash: 'k=3333&p=01a.a23&c=1.0_0_1&print=jets&dec=1', act: { kind: 'slider', sel: '#cards input[id^="len"]', lo: 0.7, hi: 2.2, steps: 90 } },

  { id: 'voronoi-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Voronoi · Drag / Swipe', hash: 'k=3333&print=chain', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'voronoi-3333-pinch', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Voronoi · Pinch Zoom', hash: 'k=3333&print=chain', act: { kind: 'pinch', ms: 1200, fromZ: 1, toZ: 2.4 } },
  { id: 'voronoi-3333-uhp', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Voronoi · UHP Drag', hash: 'k=3333&chart=uhp&print=chain', act: { kind: 'drag', flings: 2, target: '#stage2', uhp: true } },
  { id: 'voronoi-oo-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: 'oo Genus-2 · Voronoi Drag', hash: 'k=oo&print=chain', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'kagome-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Kagome · Drag / Pan', hash: 'k=3333&print=kagome', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'kagome-3333-rot', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Kagome · Rotate + Coast', hash: 'k=3333&print=kagome', act: { kind: 'rot', ms: 1300 } },
  { id: 'kagome-3333-klein', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Kagome · Klein Drag', hash: 'k=3333&chart=klein&print=kagome', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'weave-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Weave · Drag / Swipe', hash: 'k=3333&print=weave', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'pebbles-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Pebbles · Drag / Pan', hash: 'k=3333&print=pebbles', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'commas-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Commas · Drag / Swipe', hash: 'k=3333&print=commas', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'ripples-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Ripples · Drag / Pan', hash: 'k=3333&print=ripples', act: { kind: 'drag', flings: 2, target: '#stage2' } },

  { id: 'surface-3333-drag', suite: 'baseline', part: '3D Surface', label: '3333 3D Surface · Drag / Turn', hash: 'k=3333&tab=surface', act: { kind: 'drag', flings: 2, target: '#stage3' } },
  { id: 'surface-3333-slider', suite: 'baseline', part: '3D Surface', label: '3333 Cut + Length Slider', hash: 'k=3333&p=01a.a23&c=1.0_0_1&tab=surface&dec=1', act: { kind: 'slider', sel: '#cards input[id^="len"]', lo: 0.7, hi: 2.2, steps: 60 } },
  { id: 'zip-3333-turn', suite: 'baseline', part: 'Zip-it-up', label: '3333 Zip-it-up · Step + Turn', hash: 'k=3333&tab=surface', act: { kind: 'zip', steps: 4 } },

  // ---- B. 14 Telemetry Hotspots, Sharpness & Pop Cases ----
  { id: 'tel-s532-wheel-burst', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '*532 Globe · Trackpad Wheel Bursts (#773–#777)', hash: 'k=*532&print=jets', vp: '1884x1408', act: { kind: 'wheel-burst', totalMs: 4200 } },
  { id: 'tel-3333-flick-catch', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '3333 Disc · Flick-Catch & Wheel (#768/#577)', hash: 'k=3333&p=01a.a23&c=2.63392_0_0&print=jets', act: { kind: 'flick-catch', cycles: 8 } },
  { id: 'tel-25i-klein-drag', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '25∞ Klein · Drag + Paint (#433)', hash: 'k=25i&chart=klein&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-2s32-klein-drag', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '2*32 Klein · Drag (#378)', hash: 'k=2*32&chart=klein&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-22i-ring-drag', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '22∞ Ring · Drag + Play', hash: 'k=22i&print=jets', act: { kind: 'drag-and-play' } },
  { id: 'tel-442-riemann-drag', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '442 Riemann · Drag (#697–#698)', hash: 'k=442&chart=riemann&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-3333-uhp-cold', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '3333 UHP · Cold Load + Drag (#568/#789)', hash: 'k=3333&chart=uhp&print=jets', cold: true, act: { kind: 'drag', flings: 2, target: '#stage2', uhp: true } },
  { id: 'tel-2s2-pebbles-drag', suite: 'telemetry', part: 'Pattern · Classic (Telemetry)', label: '2*2 Globe · Pebbles Drag', hash: 'k=2*2&print=pebbles', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'len-3333-short', suite: 'telemetry', part: 'Sliders (Worst Hotspot)', label: '3333 Chain · Fast Length Slider (#1 in 0d5a795e)', hash: 'k=3333&p=01a.a23&c=1.0_0_1&print=chain&dec=1', act: { kind: 'slider', sel: '#cards input[id^="len"]', lo: 0.65, hi: 1.85, steps: 140 } },
  { id: 'zoom-3333-1x-16x', suite: 'sharpness', part: 'Sharpness & Zoom', label: '3333 Disc · Zoom 1x -> 4x -> 16x', hash: 'k=3333&print=jets', act: { kind: 'zoom-ramp', stops: [1, 2, 4, 8, 12, 16] } },
  { id: 'zoom-s532-4x-drag', suite: 'sharpness', part: 'Sharpness & Zoom', label: '*532 Globe · 4x Zoom + Drag', hash: 'k=*532&chart=globe&print=jets', act: { kind: 'zoom-drag', z: 4 } },
  { id: 'zoom-22x-pop', suite: 'sharpness', part: 'Sharpness & Zoom', label: '22× Plane · Zoom 1x -> 6x Pops', hash: 'k=22x&print=jets', act: { kind: 'zoom-ramp', stops: [1, 1.8, 2.8, 4.2, 6] } },
  { id: 'sharp-2s32-uhp', suite: 'sharpness', part: 'Sharpness & Zoom', label: '2*32 UHP · Upper-Viewport Sharpness + Pan', hash: 'k=2*32&chart=uhp&print=jets', act: { kind: 'slow-pan' } },
  { id: 'voronoi-442-4s2-switch', suite: 'sharpness', part: 'Pattern · Classic Prints', label: '442 -> 4*2 Voronoi Switch + Drag', hash: 'k=442&print=chain', act: { kind: 'switch-drag', next: '4*2' } },
];

function startServer(htmlPath) {
  const abs = path.resolve(htmlPath);
  const dir = path.dirname(abs);
  const baseName = path.basename(abs);
  const htmlBuf = fs.readFileSync(abs);
  const coi = {
    'Cache-Control': 'no-store',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/__blank.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...coi });
      res.end('<!doctype html><meta charset="utf-8"><title>blank</title><body></body>');
      return;
    }
    if (p === '/' || p === `/${baseName}` || p === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...coi });
      res.end(htmlBuf);
      return;
    }
    const target = path.resolve(dir, p.replace(/^\/+/, ''));
    if (target.startsWith(dir) && fs.existsSync(target) && fs.statSync(target).isFile()) {
      const mime = p.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime, ...coi });
      fs.createReadStream(target).pipe(res);
      return;
    }
    res.writeHead(404).end('Not found');
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ server: srv, baseUrl: `http://127.0.0.1:${srv.address().port}` }));
  });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.once('error', reject);
  });
}

// ---- Minimal W3C WebDriver Client for Mac Safari ----
class SafariSession {
  constructor() { this.proc = null; this.port = 0; this.sid = null; }
  get base() { return `http://127.0.0.1:${this.port}`; }
  async req(method, p, body) {
    const r = await fetch(`${this.base}${p}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || (j && j.value && j.value.error)) {
      throw new Error(`WebDriver ${method} ${p}: ${JSON.stringify(j && j.value ? j.value : j)}`);
    }
    return j.value;
  }
  async start(w, h) {
    this.port = await getFreePort();
    this.proc = spawn(SAFARI_BIN, ['-p', String(this.port)], { stdio: ['ignore', 'ignore', 'pipe'] });
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      try {
        const s = await fetch(`${this.base}/status`);
        if (s.ok && (await s.json()).value?.ready) break;
      } catch {}
      await sleep(100);
    }
    try { execFileSync('osascript', ['-e', 'tell application "Safari" to activate']); } catch {}
    const s = await this.req('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } });
    this.sid = s.sessionId;
    await this.req('POST', `/session/${this.sid}/timeouts`, { script: 60000, pageLoad: 60000 });
    await this.req('POST', `/session/${this.sid}/window/rect`, { x: 20, y: 40, width: w, height: h });
  }
  async goto(url) { return this.req('POST', `/session/${this.sid}/url`, { url }); }
  async evalSync(fnStr, ...args) {
    return this.req('POST', `/session/${this.sid}/execute/sync`, { script: `return (${fnStr}).apply(null, arguments);`, args });
  }
  async evalAsync(fnStr, ...args) {
    return this.req('POST', `/session/${this.sid}/execute/async`, {
      script: `const __done = arguments[arguments.length - 1]; Promise.resolve((${fnStr}).apply(null, Array.prototype.slice.call(arguments, 0, -1))).then(__done, e => __done({ __err: String(e) }));`,
      args,
    });
  }
  async actions(list) { return this.req('POST', `/session/${this.sid}/actions`, { actions: list }); }
  async close() {
    if (this.sid) try { await this.req('DELETE', `/session/${this.sid}`); } catch {}
    if (this.proc) try { this.proc.kill('SIGTERM'); } catch {}
  }
}

const IN_PAGE_INSTALL = `function () {
  if (window.__evalObs) return;
  const obs = { longTasks: [], errors: [], rAFGaps: [], prevRaf: 0 };
  window.addEventListener('error', (e) => obs.errors.push(e.message || 'error'));
  window.addEventListener('unhandledrejection', (e) => obs.errors.push(String(e.reason || 'rejection')));
  try {
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) obs.longTasks.push({ start: Math.round(e.startTime), dur: Math.round(e.duration * 10) / 10, name: e.name });
    });
    po.observe({ entryTypes: ['longtask'] });
  } catch {}
  window.__evalObs = obs;
}`;

async function measureBlankRafLagChrome(page, blankUrl) {
  await page.goto(blankUrl, { waitUntil: 'load' });
  const lags = await page.evaluate(() => new Promise((res) => {
    const arr = [], ts = [];
    let n = 0;
    function tick(t) {
      ts.push(t);
      const lag = performance.now() - t;
      if (n > 2) arr.push(Math.max(0, lag));
      if (++n >= 65) {
        const dts = [];
        for (let i = 4; i < ts.length; i++) dts.push(ts[i] - ts[i - 1]);
        res({ arr, dts });
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }));
  return {
    lag: summarize(lags.arr),
    hz: lags.dts.length ? round2(1000 / summarize(lags.dts).p50) : 60,
  };
}

async function waitForAppReady(evalFn, cold) {
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    const ready = await evalFn(() => !!(window.fn && window.fn.state && window.fn.sync && window.fn.fidelity && window.fn.perf));
    if (ready) break;
    await sleep(60);
  }
  await evalFn(() => {
    window.fn.sync.reset();
    window.fn.fidelity.reset();
    window.fn.perf.reset();
  });
  await sleep(cold ? 60 : 700);
  await evalFn(() => {
    window.fn.sync.reset();
    window.fn.fidelity.reset();
    window.fn.perf.reset();
    if (window.__evalObs) { window.__evalObs.longTasks.length = 0; window.__evalObs.errors.length = 0; }
  });
}

async function performChromeAction(page, cdp, sc) {
  const a = sc.act;
  const stageBox = async (sel) => {
    const r = await page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.left, y: b.top, w: b.width, h: b.height };
    }, sel);
    if (!r || r.w < 20) throw new Error(`Missing box for ${sel}`);
    return r;
  };
  const swipe = async (b, fx, fy, tx, ty, steps = 16, stepMs = 14) => {
    const x0 = b.x + b.w * fx, y0 = b.y + b.h * fy;
    const x1 = b.x + b.w * tx, y1 = b.y + b.h * ty;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x0), y: Math.round(y0) });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(x0), y: Math.round(y0), button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x0 + (x1 - x0) * u), y: Math.round(y0 + (y1 - y0) * u), button: 'left', buttons: 1 });
      await sleep(stepMs);
    }
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(x1), y: Math.round(y1), button: 'left', clickCount: 1 });
  };

  if (a.kind === 'play') {
    await page.evaluate(() => window.fn.goOn(true));
    await sleep(a.ms || 2500);
    await page.evaluate(() => window.fn.goOn(false));
    await sleep(80);
  } else if (a.kind === 'drag') {
    const b = await stageBox(a.target || '#stage2');
    const y0 = a.uhp ? 0.42 : 0.56, y1 = a.uhp ? 0.34 : 0.36;
    await swipe(b, 0.34, y0, 0.68, y1, 16, 12);
    await sleep(1050);
    if ((a.flings || 2) > 1) {
      await swipe(b, 0.66, y1, 0.32, y0, 16, 12);
      await sleep(1050);
    }
  } else if (a.kind === 'rot') {
    const b = await stageBox('#stage2');
    const cx = b.x + b.w * 0.5, cy = b.y + b.h * 0.5, r = Math.min(b.w, b.h) * 0.28;
    const steps = 32;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(cx + r), y: Math.round(cy), button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) {
      const ang = (i / steps) * 1.6;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(cx + r * Math.cos(ang)), y: Math.round(cy + r * Math.sin(ang)), button: 'left', buttons: 1 });
      await sleep(14);
    }
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(cx + r * Math.cos(1.6)), y: Math.round(cy + r * Math.sin(1.6)), button: 'left', clickCount: 1 });
    await sleep(a.ms ? Math.max(400, a.ms - steps * 14) : 900);
  } else if (a.kind === 'pinch') {
    const b = await stageBox('#stage2');
    const mx = Math.round(b.x + b.w * 0.5), my = Math.round(b.y + b.h * 0.5);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my });
    const steps = 36;
    for (let i = 1; i <= steps; i++) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: 0, deltaY: -45, modifiers: 2 });
      await sleep(22);
    }
    await sleep(450);
  } else if (a.kind === 'wheel-pan' || a.kind === 'wheel-burst') {
    const b = await stageBox('#stage2');
    const mx = Math.round(b.x + b.w * 0.55), my = Math.round(b.y + b.h * 0.45);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my });
    if (a.kind === 'wheel-burst') {
      // Simulate real M5 MacBook Pro trackpad 4.2s stream matching #773–#777
      const total = a.totalMs || 4200;
      const tStart = Date.now();
      let step = 0;
      while (Date.now() - tStart < total) {
        const phase = (Date.now() - tStart) % 1000;
        if (phase < 420) {
          const dy = ((step++ & 1) ? -140 : -220);
          const dx = (step % 3 === 0 ? -90 : 50);
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: dx, deltaY: dy, modifiers: 0 });
        }
        await sleep(16);
      }
      await sleep(300);
    } else {
      for (let burst = 0; burst < (a.bursts || 3); burst++) {
        for (let k = 0; k < 15; k++) {
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: 0, deltaY: -60, modifiers: a.ctrl ? 2 : 0 });
          await sleep(16);
        }
        await sleep(280);
      }
    }
  } else if (a.kind === 'paint') {
    await page.evaluate(() => window.fn.setFluidMode('draw'));
    await sleep(80);
    const b = await stageBox('#stage2');
    await swipe(b, 0.35, 0.55, 0.65, 0.42, 24, 16);
    await sleep(200);
    await swipe(b, 0.62, 0.38, 0.36, 0.60, 24, 16);
    await sleep(250);
  } else if (a.kind === 'slider') {
    await page.evaluate(async (cfg) => {
      const el = document.querySelector(cfg.sel);
      if (!el) throw new Error('Slider missing: ' + cfg.sel);
      const lo = Math.max(Number(el.min), cfg.lo), hi = Math.min(Number(el.max), cfg.hi);
      const mid = 0.5 * (lo + hi), amp = 0.5 * (hi - lo);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      for (let i = 1; i <= cfg.steps; i++) {
        const v = mid + amp * Math.sin((i / cfg.steps) * Math.PI * 3);
        setter.call(el, String(v));
        el.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 16.67));
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, a);
    await sleep(150);
  } else if (a.kind === 'zip') {
    await page.evaluate(() => { const b = document.getElementById('zip-open'); if (b) b.click(); });
    await sleep(300);
    for (let i = 0; i < (a.steps || 4); i++) {
      await page.evaluate(() => window.fn.zip && window.fn.zip.go(1));
      await sleep(550);
    }
    const b = await stageBox('#stage3');
    await swipe(b, 0.35, 0.55, 0.65, 0.42, 16, 14);
    await sleep(450);
  } else if (a.kind === 'flick-catch') {
    const b = await stageBox('#stage2');
    for (let c = 0; c < (a.cycles || 8); c++) {
      await swipe(b, 0.35, 0.55, 0.62, 0.42, 8, 12);
      await sleep(110);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: Math.round(b.x + b.w * 0.5), y: Math.round(b.y + b.h * 0.5), deltaX: -80, deltaY: -240, modifiers: 0 });
      await sleep(120);
    }
    await sleep(250);
  } else if (a.kind === 'drag-and-play') {
    const b = await stageBox('#stage2');
    await swipe(b, 0.36, 0.52, 0.68, 0.48, 18, 14);
    await sleep(600);
    await page.evaluate(() => window.fn.goOn(true));
    await sleep(1200);
    await page.evaluate(() => window.fn.goOn(false));
    await sleep(80);
  } else if (a.kind === 'zoom-ramp') {
    let cur = a.stops[0] || 1;
    for (const z of a.stops) {
      await page.evaluate(async ({ fromZ, targetZ }) => {
        for (let i = 1; i <= 12; i++) {
          window.fn.setZoom(fromZ + ((targetZ - fromZ) * i) / 12, i < 12);
          await new Promise((r) => requestAnimationFrame(r));
        }
      }, { fromZ: cur, targetZ: z });
      cur = z;
      await sleep(350);
    }
    await sleep(400);
  } else if (a.kind === 'zoom-drag') {
    await page.evaluate((z) => window.fn.setZoom(z), a.z);
    await sleep(650);
    const b = await stageBox('#stage2');
    await swipe(b, 0.36, 0.54, 0.64, 0.42, 22, 16);
    await sleep(500);
  } else if (a.kind === 'slow-pan') {
    await sleep(350);
    const b = await stageBox('#stage2');
    await swipe(b, 0.40, 0.30, 0.60, 0.25, 45, 22);
    await sleep(350);
  } else if (a.kind === 'switch-drag') {
    const b = await stageBox('#stage2');
    await swipe(b, 0.34, 0.54, 0.64, 0.38, 16, 12);
    await page.evaluate((next) => {
      const el = document.getElementById('custom-in');
      if (!el) return;
      el.value = next;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, a.next);
    await sleep(450);
    await swipe(b, 0.64, 0.40, 0.34, 0.58, 16, 12);
    await sleep(450);
  }
}

async function performSafariAction(safari, sc) {
  const a = sc.act;
  const stageBox = async (sel) => safari.evalSync((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.left, y: b.top, w: b.width, h: b.height };
  }, sel);

  const w3cDrag = async (b, fx, fy, tx, ty, steps = 14) => {
    const x0 = Math.round(b.x + b.w * fx), y0 = Math.round(b.y + b.h * fy);
    const x1 = Math.round(b.x + b.w * tx), y1 = Math.round(b.y + b.h * ty);
    const acts = [
      { type: 'pointerMove', duration: 0, x: x0, y: y0, origin: 'viewport' },
      { type: 'pointerDown', button: 0 },
    ];
    for (let i = 1; i <= steps; i++) {
      acts.push({ type: 'pointerMove', duration: 14, x: Math.round(x0 + (x1 - x0) * (i / steps)), y: Math.round(y0 + (y1 - y0) * (i / steps)), origin: 'viewport' });
    }
    acts.push({ type: 'pointerUp', button: 0 });
    await safari.actions([{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: acts }]);
  };

  if (a.kind === 'play') {
    await safari.evalSync(() => window.fn.goOn(true));
    await sleep(a.ms || 2500);
    await safari.evalSync(() => window.fn.goOn(false));
    await sleep(80);
  } else if (a.kind === 'drag') {
    const b = await stageBox(a.target || '#stage2');
    const y0 = a.uhp ? 0.42 : 0.56, y1 = a.uhp ? 0.34 : 0.36;
    await w3cDrag(b, 0.34, y0, 0.68, y1, 16);
    await sleep(950);
    if ((a.flings || 2) > 1) {
      await w3cDrag(b, 0.66, y1, 0.32, y0, 16);
      await sleep(950);
    }
  } else if (a.kind === 'rot') {
    const b = await stageBox('#stage2');
    const cx = b.x + b.w * 0.5, cy = b.y + b.h * 0.5, r = Math.min(b.w, b.h) * 0.28;
    const acts = [
      { type: 'pointerMove', duration: 0, x: Math.round(cx + r), y: Math.round(cy), origin: 'viewport' },
      { type: 'pointerDown', button: 0 },
    ];
    for (let i = 1; i <= 28; i++) {
      const ang = (i / 28) * 1.6;
      acts.push({ type: 'pointerMove', duration: 14, x: Math.round(cx + r * Math.cos(ang)), y: Math.round(cy + r * Math.sin(ang)), origin: 'viewport' });
    }
    acts.push({ type: 'pointerUp', button: 0 });
    await safari.actions([{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: acts }]);
    await sleep(750);
  } else if (a.kind === 'pinch' || a.kind === 'zoom-ramp') {
    const stops = a.stops || [a.fromZ, (a.fromZ + a.toZ) * 0.5, a.toZ];
    await safari.evalAsync(async (zs) => {
      for (const tz of zs) {
        const cz = window.fn.state().zoom || 1;
        for (let i = 1; i <= 12; i++) {
          window.fn.setZoom(cz + ((tz - cz) * i) / 12);
          await new Promise((r) => setTimeout(r, 18));
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    }, stops);
    await sleep(300);
  } else if (a.kind === 'wheel-pan' || a.kind === 'wheel-burst') {
    const b = await stageBox('#stage2');
    const mx = Math.round(b.x + b.w * 0.55), my = Math.round(b.y + b.h * 0.45);
    const ms = a.totalMs || 1800;
    const t0 = Date.now();
    let step = 0;
    while (Date.now() - t0 < ms) {
      const dy = (step++ & 1) ? -120 : -180;
      await safari.actions([{ type: 'wheel', id: 'wheel', actions: [{ type: 'scroll', x: mx, y: my, deltaX: 0, deltaY: dy, duration: 16, origin: 'viewport' }] }]);
      await sleep(35);
    }
    await sleep(300);
  } else if (a.kind === 'paint') {
    await safari.evalSync(() => window.fn.setFluidMode('draw'));
    const b = await stageBox('#stage2');
    await w3cDrag(b, 0.35, 0.55, 0.65, 0.42, 20);
    await sleep(250);
  } else if (a.kind === 'slider') {
    await safari.evalAsync(async (cfg) => {
      const el = document.querySelector(cfg.sel);
      if (!el) return;
      const lo = Math.max(Number(el.min), cfg.lo), hi = Math.min(Number(el.max), cfg.hi);
      const mid = 0.5 * (lo + hi), amp = 0.5 * (hi - lo);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      for (let i = 1; i <= cfg.steps; i++) {
        const v = mid + amp * Math.sin((i / cfg.steps) * Math.PI * 3);
        setter.call(el, String(v));
        el.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 17));
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, a);
    await sleep(150);
  } else if (a.kind === 'zip') {
    await safari.evalSync(() => { const b = document.getElementById('zip-open'); if (b) b.click(); });
    await sleep(250);
    for (let i = 0; i < (a.steps || 4); i++) {
      await safari.evalSync(() => window.fn.zip && window.fn.zip.go(1));
      await sleep(500);
    }
    const b = await stageBox('#stage3');
    await w3cDrag(b, 0.35, 0.55, 0.65, 0.42, 16);
    await sleep(400);
  } else if (a.kind === 'flick-catch') {
    const b = await stageBox('#stage2');
    for (let c = 0; c < 6; c++) {
      await w3cDrag(b, 0.35, 0.55, 0.62, 0.42, 8);
      await sleep(140);
    }
  } else if (a.kind === 'drag-and-play') {
    const b = await stageBox('#stage2');
    await w3cDrag(b, 0.36, 0.52, 0.68, 0.48, 16);
    await sleep(500);
    await safari.evalSync(() => window.fn.goOn(true));
    await sleep(1100);
    await safari.evalSync(() => window.fn.goOn(false));
    await sleep(80);
  } else if (a.kind === 'zoom-drag') {
    await safari.evalSync((z) => window.fn.setZoom(z), a.z);
    await sleep(600);
    const b = await stageBox('#stage2');
    await w3cDrag(b, 0.36, 0.54, 0.64, 0.42, 18);
    await sleep(400);
  } else if (a.kind === 'slow-pan') {
    const b = await stageBox('#stage2');
    await w3cDrag(b, 0.40, 0.30, 0.60, 0.25, 35);
    await sleep(300);
  } else if (a.kind === 'switch-drag') {
    const b = await stageBox('#stage2');
    await w3cDrag(b, 0.34, 0.54, 0.64, 0.38, 14);
    await safari.evalSync((next) => {
      const el = document.getElementById('custom-in');
      if (!el) return;
      el.value = next;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, a.next);
    await sleep(450);
    await w3cDrag(b, 0.64, 0.40, 0.34, 0.58, 14);
    await sleep(400);
  }
}

async function collectState(evalFn) {
  return evalFn(() => {
    const fn = window.fn;
    const sync = fn.sync.get();
    const fid = fn.fidelity.get();
    const fl = fn.fluid();
    const tier = fn.perf.tier ? fn.perf.tier() : {};
    const perfSum = fn.perf.summary(180);
    const stagesRaw = (perfSum && perfSum.stages) || {};
    const topStages = Object.entries(stagesRaw)
      .map(([name, v]) => ({ name, meanMs: +(v.mean || 0).toFixed(2), p95Ms: +(v.p95 || 0).toFixed(2), maxMs: +(v.max || 0).toFixed(2) }))
      .sort((a, b) => b.maxMs - a.maxMs)
      .slice(0, 6);
    const counts = (perfSum && perfSum.counts) || {};
    const causes = {};
    for (const ev of (sync.events || [])) {
      for (const k of (ev.kinds || ['late'])) causes[k] = (causes[k] || 0) + 1;
    }
    const hoUsual = sync.handoverMs ? (sync.handoverMs.usual || 0) : 0;
    const hoWorst = sync.handoverMs ? (sync.handoverMs.worst || 0) : 0;
    return {
      skips: sync.skips || 0,
      frames: sync.frames || 0,
      skipPct: sync.frames > 0 ? +(100 * (sync.skips || 0) / sync.frames).toFixed(2) : 0,
      causes,
      hoP50: +hoUsual.toFixed(2),
      hoMax: +hoWorst.toFixed(2),
      clockHz: +(sync.clockHz || 0).toFixed(1),
      by: sync.by || 'handover',
      slowN: (sync.slowFrames || []).length,
      slowNotes: (sync.slowFrames || []).slice(0, 4).map((x) => x.note || x.cause || ''),
      markFace: sync.mark ? sync.mark.face : '',
      skipEvents: (sync.events || []).slice(0, 8),
      pops: fid.pops || 0,
      popEvents: (fid.events || []).slice(0, 6),
      gpuReady: !!fid.gpuReady,
      fidGrade: fid.grade || 'sharp',
      fidPpt: fid.ppt ? +fid.ppt.toFixed(3) : null,
      fidWorstPpt: fid.worstPpt ? +fid.worstPpt.toFixed(3) : null,
      dyeRes: fid.dyeRes || fl.dyeRes || 0,
      childActive: !!(fid.childActive || fl.hypZoomActive || fl.sphereZoomActive),
      tier: tier.tier ?? 0,
      tierReason: tier.reason || '',
      quality: fn.state().quality || 'high',
      fboPassesP50: counts.fboPasses ? Math.round(counts.fboPasses.p50 || 0) : null,
      blurPassesMax: counts.blurPasses ? Math.round(counts.blurPasses.max || 0) : null,
      topStages,
      longTasks: (window.__evalObs && window.__evalObs.longTasks || []).slice(0, 8),
      pageErrors: (window.__evalObs && window.__evalObs.errors || []).slice(),
    };
  });
}

function summarizeCdpTrace(traceJson, skipEvents) {
  const evs = Array.isArray(traceJson.traceEvents) ? traceJson.traceEvents : [];
  const mainThread = evs.filter((e) => e.ph === 'X' && (e.dur || 0) >= 1500);
  if (!mainThread.length) return [];
  mainThread.sort((a, b) => (b.dur || 0) - (a.dur || 0));
  return mainThread.slice(0, 10).map((e) => ({
    name: e.name,
    cat: e.cat,
    durMs: round2((e.dur || 0) / 1000),
    tsMs: round2((e.ts || 0) / 1000),
  }));
}

function parseCli(argv) {
  const out = { html: DEFAULT_HTML, url: '', headed: false, safari: false, deviceLabel: '', vp: '1280x960', filter: '', cdpTraceDir: '', out: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--html') out.html = argv[++i];
    else if (a === '--url') out.url = argv[++i];
    else if (a === '--headed') out.headed = true;
    else if (a === '--safari') out.safari = true;
    else if (a === '--device-label') out.deviceLabel = argv[++i];
    else if (a === '--vp') out.vp = argv[++i];
    else if (a === '--filter') out.filter = argv[++i];
    else if (a === '--cdp-trace-dir') out.cdpTraceDir = argv[++i];
    else if (a === '--out') out.out = argv[++i];
  }
  return out;
}

async function main() {
  const opt = parseCli(process.argv.slice(2));
  let srv = null;
  let baseUrl = opt.url;
  if (!baseUrl) {
    srv = await startServer(opt.html);
    baseUrl = `${srv.baseUrl}/index.html`;
  }
  const cleanBase = baseUrl.split('#')[0];
  const originUrl = new URL(cleanBase).origin;
  const rx = opt.filter ? new RegExp(opt.filter, 'i') : null;
  const list = rx ? FLEET_SCENARIOS.filter((s) => rx.test(s.id) || rx.test(s.label) || rx.test(s.part)) : FLEET_SCENARIOS;
  const [defW, defH] = opt.vp.split('x').map(Number);

  if (opt.cdpTraceDir) fs.mkdirSync(opt.cdpTraceDir, { recursive: true });

  const results = [];
  let blankRaf = null;

  if (opt.safari) {
    const safari = new SafariSession();
    try {
      await safari.start(defW || 1280, defH || 960);
      if (srv) {
        await safari.goto(`${originUrl}/__blank.html`);
        const bRes = await safari.evalAsync(() => new Promise((res) => {
          const arr = [], ts = [];
          let n = 0;
          const tick = (t) => {
            ts.push(t);
            if (n > 2) arr.push(Math.max(0, performance.now() - t));
            if (++n >= 65) {
              const s = arr.slice().sort((a, b) => a - b);
              const d = [];
              for (let i = 4; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
              d.sort((a, b) => a - b);
              res({ lagP50: s[Math.floor(s.length / 2)] || 0, lagMax: s[s.length - 1] || 0, hz: d.length ? Math.round(1000 / d[Math.floor(d.length / 2)]) : 60 });
              return;
            }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }));
        blankRaf = { lag: { p50: round2(bRes.lagP50), max: round2(bRes.lagMax) }, hz: bRes.hz };
      }
      for (let i = 0; i < list.length; i++) {
        const sc = list[i];
        await safari.goto(`${cleanBase}?s=${i}#${sc.hash}`);
        await safari.evalSync(IN_PAGE_INSTALL);
        await waitForAppReady((fn) => safari.evalSync(fn), !!sc.cold);
        await performSafariAction(safari, sc);
        const res = await collectState((fn) => safari.evalSync(fn));
        results.push({ id: sc.id, suite: sc.suite, part: sc.part, label: sc.label, hash: sc.hash, ...res });
        console.log(`[safari ${i + 1}/${list.length}] ${sc.id.padEnd(26)} skips=${res.skips}/${res.frames} pops=${res.pops} grade=${res.fidGrade}(${res.fidPpt}) ho=${res.hoP50}/${res.hoMax}`);
      }
    } finally {
      await safari.close();
      if (srv) srv.server.close();
    }
  } else {
    const { chromium } = await import(resolvePlaywrightPath());
    const browser = await chromium.launch({
      executablePath: fs.existsSync(CHROME_BIN) ? CHROME_BIN : undefined,
      headless: !opt.headed,
      args: [
        ...(opt.headed ? [] : ['--headless=new']),
        '--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist',
      ],
    });
    try {
      let curVpKey = `${defW}x${defH}`;
      const makeCtx = async (w, h) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: 'dark' });
        const page = await ctx.newPage();
        await page.addInitScript(`(${IN_PAGE_INSTALL})()`);
        const cdp = await ctx.newCDPSession(page);
        return { ctx, page, cdp };
      };
      let { ctx, page, cdp } = await makeCtx(defW || 1280, defH || 960);
      if (srv) blankRaf = await measureBlankRafLagChrome(page, `${originUrl}/__blank.html`);

      for (let i = 0; i < list.length; i++) {
        const sc = list[i];
        const targetVp = sc.vp || opt.vp;
        if (targetVp !== curVpKey) {
          await ctx.close();
          const [nw, nh] = targetVp.split('x').map(Number);
          ({ ctx, page, cdp } = await makeCtx(nw, nh));
          curVpKey = targetVp;
        }
        await page.goto(`${cleanBase}?s=${i}#${sc.hash}`, { waitUntil: 'load' });
        await waitForAppReady((fn) => page.evaluate(fn), !!sc.cold);
        await performChromeAction(page, cdp, sc);
        const res = await collectState((fn) => page.evaluate(fn));
        let topCdpSlices = null;
        if (opt.cdpTraceDir && (res.skips > 0 || res.pops > 0)) {
          await page.goto(`${cleanBase}?s=${i}t#${sc.hash}`, { waitUntil: 'load' });
          await waitForAppReady((fn) => page.evaluate(fn), !!sc.cold);
          const chunks = [];
          const handler = (ev) => { if (Array.isArray(ev.value)) chunks.push(...ev.value); };
          cdp.on('Tracing.dataCollected', handler);
          await cdp.send('Tracing.start', { categories: 'devtools.timeline,v8,blink.user_timing,gpu' });
          await performChromeAction(page, cdp, sc);
          await new Promise((resolve) => {
            cdp.once('Tracing.tracingComplete', resolve);
            cdp.send('Tracing.end').catch(resolve);
          });
          cdp.off('Tracing.dataCollected', handler);
          const traceObj = { traceEvents: chunks };
          fs.writeFileSync(path.join(opt.cdpTraceDir, `${sc.id}.trace.json`), JSON.stringify(traceObj));
          topCdpSlices = summarizeCdpTrace(traceObj, res.skipEvents);
        }
        results.push({ id: sc.id, suite: sc.suite, part: sc.part, label: sc.label, hash: sc.hash, ...(topCdpSlices ? { topCdpSlices } : {}), ...res });
        console.log(`[chrome ${i + 1}/${list.length}] ${sc.id.padEnd(26)} skips=${res.skips}/${res.frames} pops=${res.pops} grade=${res.fidGrade}(${res.fidPpt}) tier=${res.tier} ho=${res.hoP50}/${res.hoMax}`);
      }
      await ctx.close();
    } finally {
      await browser.close();
      if (srv) srv.server.close();
    }
  }

  const totSkips = results.reduce((s, r) => s + r.skips, 0);
  const totFrames = results.reduce((s, r) => s + r.frames, 0);
  const totPops = results.reduce((s, r) => s + r.pops, 0);
  const zeroSkipCases = results.filter((r) => r.skips === 0).length;
  const zeroPopCases = results.filter((r) => r.pops === 0).length;
  const sharpCases = results.filter((r) => r.fidGrade === 'sharp').length;
  const gpuReadyCases = results.filter((r) => r.gpuReady).length;
  const webglPatternNoGpu = results.filter((r) => !r.gpuReady && /print=(jets|chain|kagome|weave|pebbles|commas|ripples)/.test(r.hash));

  const summary = {
    schema: 'fn-eval-fleet/v2',
    deviceLabel: opt.deviceLabel || (opt.safari ? `${os.hostname()} Safari` : `${os.hostname()} Chrome`),
    host: os.hostname(),
    browser: opt.safari ? 'Safari' : 'Chrome',
    headed: opt.headed || opt.safari,
    viewport: opt.vp,
    blankRaf,
    totals: {
      cases: results.length,
      zeroSkipCases,
      zeroPopCases,
      sharpCases,
      gpuReadyCases,
      skips: totSkips,
      frames: totFrames,
      skipPct: totFrames > 0 ? round3((100 * totSkips) / totFrames) : 0,
      smoothPct: totFrames > 0 ? round3(100 - (100 * totSkips) / totFrames) : 100,
      pops: totPops,
    },
    baseline28: (() => {
      const b = results.filter((r) => r.suite === 'baseline');
      const sk = b.reduce((s, r) => s + r.skips, 0), fr = b.reduce((s, r) => s + r.frames, 0);
      return { cases: b.length, zeroSkip: b.filter((r) => r.skips === 0).length, skips: sk, frames: fr, skipPct: fr > 0 ? round3((100 * sk) / fr) : 0 };
    })(),
    results,
  };

  console.log(`\n=== SUMMARY (${summary.deviceLabel}) ===`);
  console.log(`All ${summary.totals.cases}: zeroSkip=${zeroSkipCases}/${results.length}, skips=${totSkips}/${totFrames} (${summary.totals.skipPct}%), pops=${totPops}, sharp=${sharpCases}/${results.length}, gpuReady=${gpuReadyCases}/${results.length}`);
  console.log(`Baseline 28: zeroSkip=${summary.baseline28.zeroSkip}/${summary.baseline28.cases}, skips=${summary.baseline28.skips}/${summary.baseline28.frames} (${summary.baseline28.skipPct}%)`);
  if (webglPatternNoGpu.length) {
    console.warn(`WARN: gpuReady=false on ${webglPatternNoGpu.length} WebGL pattern scenario(s): ${webglPatternNoGpu.map((r) => r.id).join(', ')}`);
  }

  if (opt.out) {
    fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true });
    fs.writeFileSync(path.resolve(opt.out), JSON.stringify(summary, null, 2));
    console.log(`Wrote JSON: ${opt.out}`);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
