#!/usr/bin/env node
// sync-android.mjs: the sync mark's count on an Android phone, beside Android's own record of the screen.
//
// His words (4 Dec 2026): "make sure that the app is instrumented so that all skips are counted. I want to see the
// counter on mobile, on Android", and: "Make sure there is instrumentation that never skips."
//
// In Chrome on Android the mark counts by the times the browser gives for every picture it puts on the screen
// (src/vsync.js). This tool holds that count against a record the page has no part in: SurfaceFlinger's list of when
// each buffer of Chrome's surface was presented (`dumpsys SurfaceFlinger --latency`), read over adb while the page
// moves. Every frame the page drew is found in that list, and two things are asked:
//   - of the pictures Android presented later than their frame allows, how many fall at a skip the mark counted;
//   - of the skips the mark counted, how many have such a picture in Android's record.
//
//   node tools/sync-android.mjs [--serial S] [--do play|swipe|slide|turn|watch|drag|slowdrag|flick|two|slider|surface|geodesics|riemann]
//        [--suite telemetry] [--fail-on-error] [--print chain|commas|weave|kagome|jets|...] [--hash 'k=...']
//        [--url https://...] [--seconds 10] [--stall EVERY:MS[,MS...]] [--faces] [--out DIR] [--json] [--quiet]
//
// It also sets the Hertz in the line (the page's measure of the browser's frame clock, vsync.js clock()) beside the
// clock as this tool's own loop meets it, ten times a second, with the rate the page's pacer went by and the moments
// at which the page drew more than 75 frames a second.
//
//   --do      what moves the page. `play`: Play on the pattern (the default). adb's own finger, which comes through
//             Android's input as a hand's does: `swipe` across the pattern, `slide` along a Length slider, `turn` on
//             the Surface. `watch`: nothing, a hand on the phone moves it. And touches put in through the browser's
//             debugging protocol: `drag` (round in circles), `slowdrag` (with frames of nothing between its steps),
//             `flick` (thrown, coasting), `two` (two fingers), `slider`, `surface`. Those do not come in step with
//             the screen as a hand's do: Chrome then runs its frame clock 8.3 and 16.7 ms apart in no order and puts
//             many pictures on the screen late against it (120 of 482 in one drag). The count follows that too, and
//             it is the case to check it on; it is not what a hand does.
//   --stall   hold up one frame in every EVERY ms for the next of MS (the frames that should be counted)
//   --url     another copy of the page (the live one) in place of site/ served from this computer
//   --faces   also read the whole line ten times a second, and print it wherever it changed. (That asks the page for
//             its whole count each time: leave it out of a run whose skips are to be compared.)
//   --out     keep the raw record there, with a picture of the phone's screen at the end
//
// The phone: USB or wireless debugging on, its screen unlocked. The tool never unlocks it and changes none of its
// settings; it sends a wake key, brings Chrome to the front, opens ONE tab of its own and closes it again. It never
// asks Chrome for the list of tabs that are open there. With no --url the page is served from this computer and
// reaches the phone through `adb reverse`; both ports are let go at the end.
//
// How a picture is found: the page's frame number travels with the picture as the id of a mark of a few pixels
// (Element Timing), the browser's time for that mark is 0 to 4 ms after SurfaceFlinger's present time of the same
// buffer (measured on a Pixel 9 Pro XL, Chrome 158), and the two clocks are joined by the tab's NavigationStart.
// A picture is late if it stood on the screen more than three quarters of a refresh of the panel beyond what its
// frame allows (fn.sync.frames(): one frame, and the frames between in which the page had nothing to draw); between
// a third and three quarters it is listed apart and not held against the count.
//
// Exit code 0: every late picture in Android's record was counted and no skip stands without one; 1 otherwise.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const has = (k) => argv.includes(k);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d; };
const ADB = process.env.ADB || 'adb';
const HIS = 'k=22222&p=01a.a2b.b34&c=2.12255_0_0/2.12255_0_0&eye=-0.185_0.614_1_3.006&toy=1';
const HTTP_PORT = Number(arg('--port', 8771)), CDP_PORT = Number(arg('--cdp', 9333));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg) => { console.error(`sync-android: ${msg}`); process.exit(2); };
const say = (...a) => { if (!has('--quiet') && !has('--json')) console.log(...a); };

if (has('--help') || has('-h')) {
  console.log(
    'Usage: node tools/sync-android.mjs [options]\n\n'
    + '  --serial <id>             ADB device serial (default: single connected device)\n'
    + '  --do <action>             play (default), swipe, slide, turn, watch, drag, slowdrag, flick, two, slider, surface, geodesics, riemann\n'
    + '  --suite telemetry         Run play, swipe, drag, geodesics (#k=oo&print=geodesics), riemann (#k=442&print=jets&chart=riemann)\n'
    + '  --print <kind>            Override print in hash (e.g. jets, chain, pebbles, geodesics)\n'
    + '  --hash <hash>             Override URL hash\n'
    + '  --url <url>               Use live URL instead of serving local site/\n'
    + '  --seconds <N>             Seconds per scenario (default: 10)\n'
    + '  --stall EVERY:MS[,MS...]  Hold up frames to verify skip counting\n'
    + '  --fail-on-error           Exit non-zero on any JS/console/WebGL shader error (always fails ok=false)\n'
    + '  --faces                   Sample meter face 10x/s\n'
    + '  --out <dir>               Write screenshots, page.json, latency.txt (and summary.json for --suite)\n'
    + '  --json                    Print JSON report\n'
    + '  --quiet                   Suppress progress output\n',
  );
  process.exit(0);
}

function pickDevice() {
  const want = arg('--serial', process.env.ANDROID_SERIAL || '');
  let out = '';
  try { out = execFileSync(ADB, ['devices'], { encoding: 'utf8' }); } catch { fail('adb is not installed or not on the PATH'); }
  const list = out.split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((q) => q.length >= 2 && q[1] === 'device').map((q) => q[0]);
  if (want) { if (!list.includes(want)) fail(`no device ${want} (adb devices: ${list.join(', ') || 'none'})`); return want; }
  if (list.length === 1) return list[0];
  return fail(list.length ? `several devices: say which with --serial (${list.join(', ')})` : 'no device: turn on USB or wireless debugging on the phone and connect it');
}
const SERIAL = pickDevice();
const adb = (...a) => execFileSync(ADB, ['-s', SERIAL, ...a], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
const sh = (cmd) => { try { return adb('shell', cmd); } catch (e) { return String((e.stdout || '') + (e.stderr || '')); } };
const shAsync = (cmd) => new Promise((res) => execFile(ADB, ['-s', SERIAL, 'shell', cmd], { encoding: 'utf8', maxBuffer: 8 << 20 }, (err, so) => res(so || '')));

class Cdp {
  constructor(url) { this.url = url; this.id = 1; this.pending = new Map(); this.handlers = new Map(); }
  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error('no answer from Chrome at ' + this.url)), 10000);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(this); });
      ws.addEventListener('error', (e) => { clearTimeout(timer); reject(new Error('Chrome closed the connection ' + (e.message || ''))); });
      ws.addEventListener('close', () => { for (const [, p] of this.pending) p.reject(new Error('the connection to Chrome closed')); this.pending.clear(); });
      ws.addEventListener('message', (ev) => {
        let m; try { m = JSON.parse(String(ev.data)); } catch { return; }
        if (m.id !== undefined) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); clearTimeout(p.timer); if (m.error) p.reject(new Error(`${p.method}: ${m.error.message}`)); else p.resolve(m.result || {}); return; }
        const hs = this.handlers.get(m.method); if (hs) for (const h of hs) h(m.params || {});
      });
    });
  }
  on(method, fn) { if (!this.handlers.has(method)) this.handlers.set(method, []); this.handlers.get(method).push(fn); }
  send(method, params = {}, timeoutMs = 30000) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('no answer to ' + method)); }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch { /* gone */ } }
}

function serve(root, port) {
  const srv = http.createServer((req, res) => {
    const f = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/$/, '/index.html'));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    const type = /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r({ close: () => { srv.close(); if (srv.closeAllConnections) srv.closeAllConnections(); } })));
}

const PRE_PAGE_ERROR_HOOK = `(() => {
  if (window.__syncPreErrors) return;
  const errs = [];
  const gls = [];
  const pushErr = (msg) => {
    const clean = String(msg || 'error').replace(/\\s+/g, ' ').trim().slice(0, 260);
    if (clean && !errs.includes(clean)) errs.push(clean);
  };
  window.__syncPreErrors = errs;
  window.__syncPreGls = gls;
  window.addEventListener('error', (e) => pushErr((e && e.message) || 'error'));
  window.addEventListener('unhandledrejection', (e) => {
    const r = e && e.reason;
    pushErr((r && r.message) || r || 'rejection');
  });
  const origErr = console.error ? console.error.bind(console) : null;
  if (origErr) {
    console.error = function (...args) {
      try {
        const msg = args.map((a) => (typeof a === 'string' ? a : (a && a.message) ? a.message : String(a))).join(' ');
        if (msg) pushErr('console.error: ' + msg);
      } catch {}
      return origErr(...args);
    };
  }
  const origWarn = console.warn ? console.warn.bind(console) : null;
  if (origWarn) {
    console.warn = function (...args) {
      try {
        const msg = args.map((a) => (typeof a === 'string' ? a : (a && a.message) ? a.message : String(a))).join(' ');
        if (msg && /link failed|compile.*error|shader.*error|webgl.*error|INVALID_/i.test(msg)) {
          pushErr('console.warn: ' + msg);
        }
      } catch {}
      return origWarn(...args);
    };
  }
  const origGetCtx = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const ctx = origGetCtx.call(this, kind, ...args);
    if (ctx && /webgl/i.test(String(kind)) && !gls.includes(ctx)) gls.push(ctx);
    return ctx;
  };
  for (const Ctor of [typeof WebGL2RenderingContext !== 'undefined' ? WebGL2RenderingContext : null, typeof WebGLRenderingContext !== 'undefined' ? WebGLRenderingContext : null]) {
    if (!Ctor || !Ctor.prototype) continue;
    const origGetSP = Ctor.prototype.getShaderParameter;
    if (typeof origGetSP === 'function') {
      Ctor.prototype.getShaderParameter = function (shader, pname) {
        const val = origGetSP.call(this, shader, pname);
        if (pname === this.COMPILE_STATUS && val === false) {
          let info = '';
          try { info = this.getShaderInfoLog(shader) || ''; } catch {}
          pushErr('WebGL shader compile failed: ' + (info || 'COMPILE_STATUS=false'));
        }
        return val;
      };
    }
    const origGetPP = Ctor.prototype.getProgramParameter;
    if (typeof origGetPP === 'function') {
      Ctor.prototype.getProgramParameter = function (prog, pname) {
        const val = origGetPP.call(this, prog, pname);
        if (pname === this.LINK_STATUS && val === false) {
          let info = '';
          try { info = this.getProgramInfoLog(prog) || ''; } catch {}
          pushErr('WebGL program link failed: ' + (info || 'LINK_STATUS=false'));
        }
        return val;
      };
    }
  }
})()`;

// what runs in the page beside it: the mark's frames and skips gathered once a second (the mark keeps the last 512
// frames and 24 skips), the frame clock itself, a frame held up on purpose now and then, and where a finger landed
const inPage = (stall, faces = false) => `(() => {
  const S = window.__syncTool = { frames: new Map(), events: new Map(), late: new Map(), top: -1, from: -1, on: true, clock: [], held: [], touches: [], hz: [], faces: [] };
  // (the count starts here: the frames drawn before this are not looked at)
  S.start = () => {
    if (window.fn.skipLog && typeof window.fn.skipLog.setPaused === 'function') window.fn.skipLog.setPaused(true);
    window.fn.sync.reset(); window.fn.latency.reset();
    if (window.fn.fidelity && typeof window.fn.fidelity.reset === 'function') window.fn.fidelity.reset();
    if (window.fn.skipLog && typeof window.fn.skipLog.flush === 'function') { try { window.fn.skipLog.flush('manual'); } catch {} }
    const f = window.fn.sync.frames(); S.from = S.top = f.length ? f[f.length - 1][0] : -1;
    S.frames.clear(); S.events.clear(); S.late.clear(); S.clock.length = 0; S.held.length = 0; S.touches.length = 0; S.hz.length = 0; S.faces.length = 0;
  };
  S.start();
  S.pull = () => {
    for (const r of window.fn.sync.frames(Math.max(S.from, S.top - 80))) { S.frames.set(r[0], r); if (r[0] > S.top) S.top = r[0]; }
    const g = window.fn.sync.get();
    for (const e of g.events) S.events.set(e.at, e);
    if (g.pageLate) for (const e of g.pageLate.events) S.late.set(e.at, e);
  };
  S.timer = setInterval(S.pull, 1000);
  const spec = ${JSON.stringify(stall)}, every = spec ? Number(spec.split(':')[0]) : 0, list = spec ? spec.split(':')[1].split(',').map(Number) : [];
  let stallAt = 0, k = 0, hzAt = 0;
  const loop = (t) => {
    // (the Hertz in the line, ten times a second: what the page makes of the frame clock, and what its pacer goes by)
    if (t - hzAt >= 100 && window.fn.sync.hz) { hzAt = t; const h = window.fn.sync.hz(); S.hz.push([t, h.clock, h.pace]); if (${faces ? 'true' : 'false'}) S.faces.push([t, window.fn.sync.get().mark.face]); }
    if (every && t - stallAt >= every) { stallAt = t; const ms = list[k++ % list.length], t0 = performance.now(); while (performance.now() - t0 < ms) { /* held */ } S.held.push([t, ms]); }
    S.clock.push(t);
    if (S.on) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  addEventListener('touchstart', (e) => { const p = e.touches[0]; if (p && S.touches.length < 40) S.touches.push([Math.round(p.clientX), Math.round(p.clientY), (e.target && (e.target.id || e.target.tagName)) || '']); }, { capture: true, passive: true });
})()`;

const what = arg('--do', 'play'), suite = arg('--suite', ''), seconds = Number(arg('--seconds', 10)), stall = arg('--stall', ''), outDir = arg('--out', '');
const print = arg('--print', '');
const failOnError = has('--fail-on-error');
const explicitHash = has('--hash');
const defaultHashFor = (w) => (w === 'geodesics' ? 'k=oo&print=geodesics' : w === 'riemann' ? 'k=442&print=jets&chart=riemann' : HIS);
const applyPrintOverride = (h, p) => (p ? h.replace(/(^|&)print=[^&]*/, '').replace(/^&/, '') + `&print=${p}` : h);
let hash = applyPrintOverride((explicitHash ? arg('--hash', HIS) : defaultHashFor(what)).replace(/^#/, ''), print);
const pageUrl = arg('--url', '');
const result = { ok: false };
let server = null, browser = null;

async function cleanUp() {
  if (browser) browser.close();
  try { adb('forward', '--remove', `tcp:${CDP_PORT}`); } catch { /* not set */ }
  if (!pageUrl) { try { adb('reverse', '--remove', `tcp:${HTTP_PORT}`); } catch { /* not set */ } }
  if (server) server.close();
}

async function runOneScenario({ scenarioId, scWhat, scHash, scOutDir, baseUrl, model, release, browserVersion, dump, layer }) {
  let targetId = null;
  let page = null;
  try {
    ({ targetId } = await browser.send('Target.createTarget', { url: 'about:blank' }));
    await sleep(450);
    page = await new Cdp(`ws://127.0.0.1:${CDP_PORT}/devtools/page/${targetId}`).connect();
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Performance.enable');
    try { await page.send('Log.enable'); } catch { /* optional */ }
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: PRE_PAGE_ERROR_HOOK });

    const errors = [];
    const pushCdpErr = (msg) => {
      const clean = String(msg || '').replace(/\s+/g, ' ').trim().slice(0, 260);
      if (clean && !errors.includes(clean)) errors.push(clean);
    };
    page.on('Runtime.exceptionThrown', (p) => {
      pushCdpErr(p.exceptionDetails && ((p.exceptionDetails.exception && p.exceptionDetails.exception.description) || p.exceptionDetails.text));
    });
    page.on('Runtime.consoleAPICalled', (p) => {
      const text = (p.args || []).map((a) => (a.value !== undefined ? a.value : (a.description || ''))).join(' ');
      if (p.type === 'error') {
        pushCdpErr(`console.error: ${text}`);
      } else if (p.type === 'warning' && /link failed|compile.*error|shader.*error|webgl.*error|INVALID_/i.test(text)) {
        pushCdpErr(`console.warn: ${text}`);
      }
    });
    page.on('Log.entryAdded', (p) => {
      const e = p && p.entry;
      if (!e) return;
      if (e.level === 'error' || /link failed|compile.*error|shader.*error|webgl.*error/i.test(e.text || '')) {
        pushCdpErr(`log.${e.level || 'error'}: ${e.text}`);
      }
    });

    const ev = async (expr) => {
      const r = await page.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error('in the page: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
      return r.result.value;
    };

    const url = baseUrl.replace(/#.*$/, '') + '#' + scHash;
    const loaded = new Promise((r) => page.on('Page.loadEventFired', r));
    await page.send('Page.navigate', { url });
    await Promise.race([loaded, sleep(20000)]);
    let up = false;
    for (let i = 0; i < 80 && !up; i++) { up = await ev('!!(window.fn && window.fn.state && window.fn.sync && window.fn.sync.frames)').catch(() => false); if (!up) await sleep(250); }
    if (!up) throw new Error(`the page at ${url} has no fn.sync.frames (an older build?)`);
    await sleep(1500);

    // --- set the scene for the motion
    const box = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return b.width > 0 ? [b.left, b.top, b.width, b.height] : null; })()`);
    const touch = (type, pts) => page.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, k) => ({ x: p[0], y: p[1], id: k + 1, radiusX: 6, radiusY: 6, force: 1 })) });
    const tap = async (x, y) => { await touch('touchStart', [[x, y]]); await sleep(40); await touch('touchEnd', []); };
    const finger = async (pts, stepMs, { lift = true } = {}) => {
      await touch('touchStart', [pts[0]]);
      let next = Date.now() + stepMs;
      for (let i = 1; i < pts.length; i++) { const w = next - Date.now(); if (w > 0) await sleep(w); next += stepMs; await touch('touchMove', [pts[i]]); }
      if (lift) await touch('touchEnd', []);
    };
    if (scWhat === 'slider' || scWhat === 'slide') {
      await ev(`(() => { window.fn.setDecompose(true); if (!window.fn.state().cuts.length) { const c = [...document.querySelectorAll('.feat-row .feat')].filter((x) => !x.disabled); if (c.length > 1) { c[0].click(); c[1].click(); } } })()`);
      await sleep(300);
      await ev(`(() => { const b = document.getElementById('cut'); if (b && !b.disabled && !window.fn.state().cuts.length) b.click(); })()`);
      await sleep(2500);
      await ev(`(() => { const r = [...document.querySelectorAll('#cards input[type=range]')].find((x) => x.getBoundingClientRect().width > 40); if (r) { r.id = r.id || 'sync-tool-slider'; r.scrollIntoView({ block: 'center' }); window.__syncSlider = '#' + r.id; } })()`);
      await sleep(600);
    }
    if (scWhat === 'surface' || scWhat === 'turn') { await ev(`window.fn.setMain('surface')`); await sleep(1500); }

    await ev(inPage(stall, has('--faces')));
    const pic = await box(scWhat === 'surface' || scWhat === 'turn' ? '#c3' : '#c2');
    if (!pic) throw new Error('the page shows no picture to move');
    const cx = pic[0] + pic[2] / 2, cy = pic[1] + pic[3] / 2, R = Math.min(pic[2], pic[3]) * 0.28;
    const circle = (n, turns = 1) => Array.from({ length: n }, (_, i) => [cx + R * Math.cos(2 * Math.PI * turns * i / n), cy + R * Math.sin(2 * Math.PI * turns * i / n)]);
    let adbFinger = null;
    if (scWhat === 'swipe' || scWhat === 'slide' || scWhat === 'turn' || scWhat === 'geodesics' || scWhat === 'drag-adb' || scWhat === 'riemann') {
      const dpr = await ev('window.devicePixelRatio'), innerH = await ev('window.innerHeight');
      const size = (/Override size: (\d+)x(\d+)/.exec(sh('wm size')) || /Physical size: (\d+)x(\d+)/.exec(sh('wm size')) || [0, 1080, 2400]).slice(1).map(Number);
      let top = Math.max(0, size[1] - innerH * dpr - 24 * dpr);
      const px = (x, y) => `${Math.round(x * dpr)} ${Math.round(y * dpr + top)}`;
      await shAsync(`input swipe ${px(cx, cy)} ${px(cx + 6, cy)} 120`);
      await sleep(700);
      const landed = await ev('window.__syncTool.touches[0] || null');
      if (!landed) throw new Error('adb\'s finger did not reach the page (input swipe)');
      top += (cy - landed[1]) * dpr;
      adbFinger = (x0, y0, x1, y1, ms) => shAsync(`input swipe ${px(x0, y0)} ${px(x1, y1)} ${ms}`);
      await sleep(1200);
      await ev('window.__syncTool.start()');
    }

    // --- the motion, with Android's record read all the while (it keeps the last 128 buffers)
    let polling = true;
    const dumps = [];
    const poller = (async () => { while (polling) { dumps.push(await dump(layer)); await sleep(100); } })();
    const t0 = Date.now(), left = () => Math.max(0, seconds * 1000 - (Date.now() - t0));
    let note = '';
    if (scWhat === 'play') {
      const go = await box('#go2');
      if (!go) throw new Error('no Play button on the pattern');
      await tap(go[0] + go[2] / 2, go[1] + go[3] / 2);
      await sleep(left());
      await tap(go[0] + go[2] / 2, go[1] + go[3] / 2);
    } else if (scWhat === 'geodesics') {
      const go = await box('#go2');
      if (go) await tap(go[0] + go[2] / 2, go[1] + go[3] / 2);
      while (left() > 1500) {
        await adbFinger(cx - 100, cy - 80, cx + 100, cy + 80, 1100);
        await sleep(450);
        if (left() > 1500) { await adbFinger(cx + 100, cy + 80, cx - 100, cy - 80, 1100); await sleep(450); }
      }
      if (go) await tap(go[0] + go[2] / 2, go[1] + go[3] / 2);
    } else if (scWhat === 'drag' || scWhat === 'surface') {
      const n = Math.max(30, Math.round(seconds * 1000 / 21));
      await finger(circle(n, Math.max(1, Math.round(seconds / 2.5))), 16);
    } else if (scWhat === 'drag-adb' || scWhat === 'riemann') {
      while (left() > 1500) {
        await adbFinger(cx - 110, cy - 90, cx + 110, cy + 90, 1100);
        await sleep(350);
        if (left() > 1500) {
          await adbFinger(cx + 110, cy + 90, cx - 110, cy - 90, 1100);
          await sleep(350);
        }
      }
    } else if (scWhat === 'slowdrag') {
      const pts = circle(90, 1);
      await finger(pts.slice(0, 45), 33.4, { lift: false });
      for (let i = 45; i < 75; i++) { await sleep(50); await touch('touchMove', [pts[i]]); }
      await sleep(400);
      for (let i = 75; i < 90; i++) { await sleep(16); await touch('touchMove', [pts[i]]); }
      await touch('touchEnd', []);
    } else if (scWhat === 'flick') {
      while (left() > 1600) { await finger(Array.from({ length: 8 }, (_, i) => [cx - 90 + 26 * i, cy - 60 + 14 * i]), 12); await sleep(1500); }
    } else if (scWhat === 'two') {
      const at = (i) => { const a = 0.6 * Math.sin(i / 30), d = R * (0.7 + 0.35 * Math.sin(i / 20)); return [[cx - d * Math.cos(a), cy - d * Math.sin(a)], [cx + d * Math.cos(a), cy + d * Math.sin(a)]]; };
      await touch('touchStart', at(0));
      for (let i = 1; left() > 0; i++) { await sleep(16); await touch('touchMove', at(i)); }
      await touch('touchEnd', []);
    } else if (scWhat === 'slider') {
      const sel = await ev('window.__syncSlider || null'), r = sel ? await box(sel) : null;
      if (!r) throw new Error('no slider in sight (the state has no cut?)');
      const y = r[1] + r[3] / 2, x0 = r[0] + r[2] * 0.25, x1 = r[0] + r[2] * 0.8, n = Math.max(30, Math.round(seconds * 1000 / 21));
      await finger(Array.from({ length: n }, (_, i) => [x0 + (x1 - x0) * (0.5 - 0.5 * Math.cos(4 * Math.PI * i / n)), y]), 16);
      note = `the slider at ${r.map((v) => Math.round(v)).join(', ')}`;
    } else if (scWhat === 'swipe' || scWhat === 'turn') {
      while (left() > 1500) { await adbFinger(cx - 110, cy - 90, cx + 110, cy + 90, 1200); await sleep(500); if (left() > 1500) { await adbFinger(cx + 110, cy + 90, cx - 110, cy - 90, 1200); await sleep(500); } }
    } else if (scWhat === 'slide') {
      const sel = await ev('window.__syncSlider || null'), r = sel ? await box(sel) : null;
      if (!r) throw new Error('no slider in sight (the state has no cut?)');
      const y = r[1] + r[3] / 2, x0 = r[0] + r[2] * 0.3, x1 = r[0] + r[2] * 0.75;
      while (left() > 1500) { await adbFinger(x0, y, x1, y, 1200); await sleep(400); if (left() > 1500) { await adbFinger(x1, y, x0, y, 1200); await sleep(400); } }
      note = `the slider at ${r.map((v) => Math.round(v)).join(', ')}`;
    } else if (scWhat === 'watch') {
      say(`watching for ${seconds} s: move the page on the phone now`);
      await sleep(left());
    } else throw new Error(`--do ${scWhat}: not one of play, swipe, slide, turn, drag, slowdrag, flick, two, slider, surface, geodesics, riemann, watch`);
    await sleep(1300);
    polling = false; await poller;

    const met = Object.fromEntries((await page.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const got = await ev(`(() => { const S = window.__syncTool; S.on = false; clearInterval(S.timer); S.pull(); const g = window.fn.sync.get(); const b = document.getElementById('fps-meter'); b.dispatchEvent(new Event('pointerenter')); const r = b.getBoundingClientRect();
      const fid = window.fn.fidelity ? window.fn.fidelity.get() : null;
      const fl = window.fn.fluid ? window.fn.fluid() : null;
      const ep = window.fn.skipLog && typeof window.fn.skipLog.flush === 'function' ? (() => { try { return window.fn.skipLog.flush('manual'); } catch { return null; } })() : null;
      const discGm = window.fn.disc && typeof window.fn.disc.getGpuMetrics === 'function' ? (() => { try { return window.fn.disc.getGpuMetrics(); } catch { return null; } })() : null;
      const glErrors = [];
      for (let i = 0; i < (window.__syncPreGls || []).length; i++) {
        const gl = window.__syncPreGls[i];
        try { if (gl && !gl.isContextLost()) { const err = gl.getError(); if (err && err !== gl.NO_ERROR) glErrors.push('WebGL gl.getError(ctx=' + i + ')=0x' + err.toString(16)); } } catch {}
      }
      const popsByKind = {};
      for (const e of ((fid && fid.events) || [])) { const k = (e && e.kind) || 'unknown'; popsByKind[k] = (popsByKind[k] || 0) + 1; }
      const ghost = (fid && fid.ghost) || {};
      const worstPpt = fid && fid.worstPpt ? +fid.worstPpt.toFixed(3) : null;
      const ppt = fid && fid.ppt ? +fid.ppt.toFixed(3) : null;
      const gpuQueueMsMax = (ep && ep.gpuMetrics && Number.isFinite(ep.gpuMetrics.gpuQueueMsMax))
        ? +Number(ep.gpuMetrics.gpuQueueMsMax).toFixed(2)
        : (discGm && Number.isFinite(discGm.gpuQueueMsMax) ? +Number(discGm.gpuQueueMsMax).toFixed(2) : null);
      return { frames: [...S.frames.values()], events: [...S.events.values()], late: [...S.late.values()], clock: S.clock, held: S.held, touches: S.touches, hz: S.hz, faces: S.faces,
        sync: { face: g.mark.face, skips: g.skips, frames: g.frames, by: g.by, byShown: g.byShown, hz: g.displayHz, every: g.every, inTimeSkips: g.inTimeSkips, pageLate: g.pageLate ? g.pageLate.frames : null, title: b.title },
        telemetry: {
          dyeRes: (fid && fid.dyeRes) || (fl && fl.dyeRes) || (ep && ep.dyeRes) || 0,
          ppt,
          worstPpt,
          fidGrade: (fid && fid.grade) || 'sharp',
          blurry: !!(fid && fid.grade === 'blurry'),
          pops: (fid && fid.pops) || 0,
          popsByKind,
          ghostFrames: ghost.ghostFrames || 0,
          anomalies: (fid && Array.isArray(fid.anomalies)) ? fid.anomalies : [],
          gpuQueueMsMax,
        },
        preErrors: (window.__syncPreErrors || []).concat(glErrors),
        meter: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], view: [innerWidth, innerHeight, devicePixelRatio], scroll: Math.round(scrollY), agent: navigator.userAgent }; })()`);

    for (const e of (got.preErrors || [])) pushCdpErr(e);
    if (scOutDir) {
      fs.mkdirSync(scOutDir, { recursive: true });
      try {
        const shot = await page.send('Page.captureScreenshot', { format: 'png' }, 10000);
        if (shot && shot.data) fs.writeFileSync(path.join(scOutDir, 'end.png'), Buffer.from(shot.data, 'base64'));
      } catch (err) {
        say(`  warning: screenshot skipped (${err && err.message ? err.message : err})`);
      }
      fs.writeFileSync(path.join(scOutDir, 'page.json'), JSON.stringify({ what: scWhat, hash: scHash, stall, seconds, got, nav: met.NavigationStart }));
      fs.writeFileSync(path.join(scOutDir, 'latency.txt'), layer + '\n#####\n' + dumps.join('\n=====\n'));
    }
    const cmp = compare({ got, dumps, nav: met.NavigationStart * 1000 });
    return {
      ...(scenarioId ? { id: scenarioId } : {}),
      ...cmp,
      ok: cmp.ok && errors.length === 0,
      device: `${model}, Android ${release}, ${(browserVersion || '').replace('/', ' ')}`,
      what: scWhat,
      hash: scHash,
      note,
      url,
      ...(got.telemetry || {}),
      errorCount: errors.length,
      errors,
    };
  } finally {
    try { if (browser && targetId) await browser.send('Target.closeTarget', { targetId }); } catch { /* gone */ }
    if (page) page.close();
  }
}

async function main() {
  if (!/deviceLocked=0/.test(sh('dumpsys trust'))) fail('the phone is locked: unlock it and run this again (the tool never unlocks it)');
  sh('input keyevent KEYCODE_WAKEUP');
  const model = sh('getprop ro.product.model').trim(), release = sh('getprop ro.build.version.release').trim();
  let baseUrl = pageUrl;
  if (!baseUrl) {
    const root = path.resolve(HERE, '../site');
    if (!fs.existsSync(path.join(root, 'index.html'))) fail('site/index.html is not built: npm run build');
    server = await serve(root, HTTP_PORT);
    adb('reverse', `tcp:${HTTP_PORT}`, `tcp:${HTTP_PORT}`);
    baseUrl = `http://127.0.0.1:${HTTP_PORT}/index.html`;
  }
  sh('am start -n com.android.chrome/com.google.android.apps.chrome.Main');
  await sleep(900);
  adb('forward', `tcp:${CDP_PORT}`, 'localabstract:chrome_devtools_remote');
  let version = null;
  for (let i = 0; i < 40 && !version; i++) { try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`); if (r.ok) version = await r.json(); } catch { /* not yet */ } if (!version) await sleep(250); }
  if (!version) throw new Error('Chrome on the phone does not answer (is it installed, and is debugging allowed for this computer?)');
  browser = await new Cdp(version.webSocketDebuggerUrl.replace(/ws:\/\/[^/]+/, `ws://127.0.0.1:${CDP_PORT}`)).connect();

  // Discover Chrome's surface in SurfaceFlinger once after creating an initial warmup target if needed
  let warmupTarget = null;
  const pickSfLayer = async () => {
    const layers = sh('dumpsys SurfaceFlinger --list').split('\n').map((l) => l.trim()).filter((l) => /ChromeChildSurface|SurfaceView.*com\.android\.chrome/.test(l))
      .map((l) => { const m = /^RequestedLayerState\{(?:[0-9a-f]+ )?(.*?)(?: parentId=.*)?\}$/.exec(l); return m ? m[1] : l; });
    if (!layers.length) throw new Error('SurfaceFlinger lists no surface of Chrome (dumpsys SurfaceFlinger --list)');
    const dump = (name) => shAsync(`dumpsys SurfaceFlinger --latency '${name.replace(/'/g, "'\\''")}'`);
    let layer = layers[0];
    if (layers.length > 1) { let best = -1; for (const l of layers) { const k = (await dump(l)).split('\n').filter((x) => /^\d{6,}\s/.test(x)).length; if (k > best) { best = k; layer = l; } } }
    return { dump, layer };
  };
  ({ targetId: warmupTarget } = await browser.send('Target.createTarget', { url: baseUrl }));
  await sleep(700);
  const { dump, layer } = await pickSfLayer();
  try { await browser.send('Target.closeTarget', { targetId: warmupTarget }); } catch {}

  if (suite === 'telemetry') {
    const userHash = explicitHash ? arg('--hash', HIS).replace(/^#/, '') : '';
    const scenarios = [
      { id: 'play', what: 'play', hash: applyPrintOverride(userHash || HIS, print) },
      { id: 'swipe', what: 'swipe', hash: applyPrintOverride(userHash || HIS, print) },
      { id: 'drag', what: 'drag-adb', hash: applyPrintOverride(userHash || HIS, print) },
      { id: 'geodesics', what: 'geodesics', hash: applyPrintOverride('k=oo&print=geodesics', '') },
      { id: 'riemann', what: 'riemann', hash: applyPrintOverride('k=442&print=jets&chart=riemann', '') },
    ];
    const runs = [];
    for (const sc of scenarios) {
      sh('input keyevent KEYCODE_WAKEUP');
      const scOut = outDir ? path.join(outDir, sc.id) : '';
      const r = await runOneScenario({
        scenarioId: sc.id,
        scWhat: sc.what,
        scHash: sc.hash,
        scOutDir: scOut,
        baseUrl,
        model,
        release,
        browserVersion: version.Browser,
        dump,
        layer,
      });
      runs.push(r);
    }
    const allErrors = [];
    for (const r of runs) for (const e of (r.errors || [])) if (e && !allErrors.includes(e)) allErrors.push(e);
    const totalErrorCount = runs.reduce((s, r) => s + (r.errorCount || 0), 0);
    const totals = {
      cases: runs.length,
      okCases: runs.filter((r) => r.ok).length,
      skips: runs.reduce((s, r) => s + (r.skips || 0), 0),
      shownHeld: runs.reduce((s, r) => s + (r.shownHeld || 0), 0),
      shownLost: runs.reduce((s, r) => s + (r.shownLost || 0), 0),
      pops: runs.reduce((s, r) => s + (r.pops || 0), 0),
      ghostFrames: runs.reduce((s, r) => s + (r.ghostFrames || 0), 0),
      blurryCases: runs.filter((r) => r.blurry).length,
      worstPpt: runs.reduce((m, r) => (Number.isFinite(r.worstPpt) && r.worstPpt > m ? r.worstPpt : m), 0) || null,
      gpuQueueMsMax: runs.reduce((m, r) => (Number.isFinite(r.gpuQueueMsMax) && r.gpuQueueMsMax > m ? r.gpuQueueMsMax : m), 0) || null,
      errorCount: totalErrorCount,
      errors: allErrors,
    };
    const suiteRes = {
      ok: runs.every((r) => r.ok) && totalErrorCount === 0,
      suite: 'telemetry',
      device: runs[0] ? runs[0].device : `${model}, Android ${release}`,
      errorCount: totalErrorCount,
      errors: allErrors,
      totals,
      scenarios: runs,
    };
    if (outDir) {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(suiteRes, null, 2));
    }
    Object.assign(result, suiteRes);
    return;
  }

  if (suite) throw new Error(`--suite ${suite}: expected telemetry`);

  const one = await runOneScenario({
    scenarioId: null,
    scWhat: what,
    scHash: hash,
    scOutDir: outDir,
    baseUrl,
    model,
    release,
    browserVersion: version.Browser,
    dump,
    layer,
  });
  Object.assign(result, one);
}

/** The mark's frames beside Android's presents. Times in ms on the page's clock. */
function compare({ got, dumps, nav }) {
  let period = 1000 / 60;
  const rows = new Map();
  for (const d of dumps) {
    const lines = d.split('\n').filter((l) => l.trim());
    if (!lines.length) continue;
    if (/^\d+$/.test(lines[0].trim())) period = Number(lines[0]) / 1e6;
    for (const l of lines.slice(1)) { const q = l.trim().split(/\s+/); if (q.length === 3 && q[0] !== '0' && q[1].length < 19 && q[1] !== '0') rows.set(q[0], Number(q[1]) / 1e6 - nav); }
  }
  const pres = [...rows.values()].sort((a, b) => a - b);
  const presentOf = (P) => {                         // (the present the browser's time P belongs to: at most 4.5 ms before it)
    let lo = 0, hi = pres.length - 1, k = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (pres[mid] <= P + 0.5) { k = mid; lo = mid + 1; } else hi = mid - 1; }
    return k >= 0 && P - pres[k] <= 4.5 ? k : -1;
  };
  const frames = got.frames.slice().sort((a, b) => a[0] - b[0]);
  const late = [], lost = [], partial = [], early = [];
  let compared = 0, timed = 0, unmatched = 0, prev = null, acc = 0, broke = true, pos = 0, first = Infinity, last = -1;
  for (const [s, , due, P] of frames) {
    if (!(due > 0)) { prev = null; acc = 0; broke = true; pos = 0; } else { acc += due; pos++; }
    if (!(P > 0)) continue;
    timed++;
    const k = presentOf(P);
    if (k < 0) { unmatched++; prev = null; acc = 0; continue; }
    if (prev && due > 0 && !broke) {
      compared++;
      if (s < first) first = s;
      if (s > last) last = s;
      const stood = pres[k] - pres[prev.k], over = stood - acc;
      const row = { frame: s, stood, due: acc, over, at: pres[k] };
      if (pos <= 3) { if (k === prev.k || over > 0.75 * period) early.push(row); }      // (the mark does not judge the first three frames of a stretch)
      else if (k === prev.k) lost.push({ ...row, frame: prev.s });
      else if (over > 0.75 * period) late.push(row);
      else if (over > 0.3 * period) partial.push(row);
    }
    prev = { s, k }; acc = 0; broke = false;
  }
  const events = got.events.slice().sort((a, b) => a.at - b.at);
  const inSpan = events.filter((e) => e.last >= first && e.first <= last);
  const near = (e, f) => f >= e.first - 1 && f <= e.last + 1;
  const bad = late.concat(lost);
  const counted = bad.filter((b) => events.some((e) => near(e, b.frame)));
  const backed = inSpan.filter((e) => bad.concat(partial, early).some((b) => near(e, b.frame)));
  const cadence = {};
  for (let i = 1; i < got.clock.length; i++) { const k = Math.round((got.clock[i] - got.clock[i - 1]) / period); cadence[k] = (cadence[k] || 0) + 1; }
  // The Hertz in the line beside the frame clock itself. This tool's own loop is called in every frame the browser
  // gives, so the usual interval of its times over the half second before a look IS the clock's beat then. The line
  // shows the fastest beat the clock kept in its last sixty calls of the page (a second at 60 Hz): so a look agrees
  // if the line's Hertz is within a tenth of a beat this tool found at that look or within 1.2 s before it. Only the
  // looks at which the page was moving are judged (a frame of its own in the 0.3 s before): at rest the browser does
  // not call the page, and the line keeps the rate of its last motion.
  // And the page's own rate beside it: the quarter seconds in which it drew more than 75 frames (a page that aims at
  // 60 and draws every beat of a 120 Hz clock, as this one does for a moment before its pacer has followed the clock).
  const t0 = got.clock.length ? got.clock[0] : 0, looks = (got.hz || []).filter((h) => h[1] > 0);
  const beatAt = (t) => {
    const gaps = [];
    for (let i = got.clock.length - 1; i > 0 && got.clock[i] > t - 500; i--) if (got.clock[i] <= t) gaps.push(got.clock[i] - got.clock[i - 1]);
    if (gaps.length < 6) return 0;
    gaps.sort((a, b) => a - b);
    return 1000 / gaps[gaps.length >> 1];
  };
  const runs = (list, pick) => { const out = []; for (const h of list) { const v = pick(h); if (v > 0 && (!out.length || out[out.length - 1][1] !== v)) out.push([(h[0] - t0) / 1000, v]); } return out; };
  const snap = (x) => [60, 90, 120, 144].reduce((b, v) => (Math.abs(v - x) < Math.abs(b - x) ? v : b), 30);
  let agreed = 0, judgedLooks = 0;
  const beatsSeen = (got.hz || []).map((h) => [h[0], beatAt(h[0])]).filter((h) => h[1] > 0);
  const drawnAt = got.frames.map((f) => f[1]).sort((a, b) => a - b);
  const moving = (t) => { let lo = 0, hi = drawnAt.length; while (lo < hi) { const m = (lo + hi) >> 1; if (drawnAt[m] <= t) lo = m + 1; else hi = m; } return lo > 0 && t - drawnAt[lo - 1] <= 300; };
  for (const h of looks) {
    const near = beatsSeen.filter((b) => b[0] <= h[0] && b[0] > h[0] - 1200);
    if (!near.length || !moving(h[0])) continue;
    judgedLooks++;
    if (near.some((b) => Math.abs(h[1] - b[1]) <= 0.1 * b[1])) agreed++;
  }
  const fast = [];                                   // (quarter seconds in which the page drew more than 75 frames a second)
  if (got.clock.length > 1) {
    const n = Math.ceil((got.clock[got.clock.length - 1] - t0) / 250), per = new Array(n).fill(0);
    for (const f of got.frames) { const k = Math.floor((f[1] - t0) / 250); if (k >= 0 && k < n) per[k]++; }
    for (let k = 0; k < n; k++) if (per[k] * 4 > 75) fast.push([k * 0.25, per[k] * 4]);
  }
  const hertz = {
    line: runs(looks, (h) => h[1]), pacer: runs(got.hz || [], (h) => h[2]),
    clock: runs((got.hz || []).map((h) => [h[0], beatAt(h[0])]).filter((h) => h[1] > 0), (h) => snap(h[1])),
    looks: judgedLooks, agreed, fast,
    faces: (got.faces || []).reduce((out, [t, f]) => { if (!out.length || out[out.length - 1][1] !== f) out.push([(t - t0) / 1000, f]); return out; }, []),
  };
  // the frames held up on purpose: was the picture after it late in Android's record, and did the count go up
  const heldRows = {};
  for (const [t, ms] of got.held) {
    // (the picture drawn in the frame before is handed over in the held one, and the one drawn in it comes after)
    const fs0 = frames.filter((r) => r[1] >= t - 36 && r[1] <= t + 50).map((r) => r[0]);
    const row = heldRows[ms] || (heldRows[ms] = { n: 0, late: 0, counted: 0 });
    row.n++;
    if (bad.some((b) => fs0.includes(b.frame))) row.late++;
    if (events.some((e) => fs0.some((f) => near(e, f)))) row.counted++;
  }
  const missed = bad.filter((b) => !counted.includes(b)), bare = inSpan.filter((e) => !backed.includes(e));
  const secs = got.clock.length > 1 ? (got.clock[got.clock.length - 1] - got.clock[0]) / 1000 : 0;
  const shownHeld = inSpan.filter((e) => Array.isArray(e.kinds) && e.kinds.includes('shown-held')).length;
  const shownLost = inSpan.filter((e) => Array.isArray(e.kinds) && e.kinds.includes('shown-lost')).length;
  return {
    ok: compared > 30 && unmatched <= 0.2 * timed && missed.length === 0 && bare.length === 0,
    seconds: secs, period, panelHz: 1000 / period, face: got.sync.face, by: got.sync.by, sync: got.sync, meter: got.meter, view: got.view, scroll: got.scroll, touches: got.touches,
    frames: frames.length, timed, compared, unmatched, cadence, hertz,
    late: late.length, lost: lost.length, counted: counted.length, partial: partial.length, early: early.length,
    skips: inSpan.length, shownHeld, shownLost, backed: backed.length, pageLateFrames: got.sync.pageLate, heldRows,
    missed: missed.slice(0, 12), bare: bare.slice(0, 12).map((e) => ({ first: e.first, last: e.last, kinds: e.kinds, cause: e.cause })),
    skipKinds: inSpan.reduce((o, e) => { const k = e.kinds.slice().sort().join('+'); o[k] = (o[k] || 0) + 1; return o; }, {}),
    lastSkips: inSpan.slice(-4).map((e) => `${e.kinds.join('+')}: ${e.cause}`),
  };
}

function report(r) {
  if (has('--json')) { console.log(JSON.stringify(r)); return; }
  if (r.suite === 'telemetry' && Array.isArray(r.scenarios)) {
    console.log(`${r.device}; suite=telemetry (${r.totals.cases} scenarios)`);
    for (const sc of r.scenarios) {
      const errTag = sc.errorCount ? ` ERR=${sc.errorCount}` : '';
      const pptTag = sc.worstPpt !== null && sc.worstPpt !== undefined ? ` worstPpt=${sc.worstPpt}${sc.blurry ? '(blurry)' : ''}` : '';
      const qTag = sc.gpuQueueMsMax !== null && sc.gpuQueueMsMax !== undefined ? ` gpuQ=${sc.gpuQueueMsMax}ms` : '';
      console.log(`  [${sc.ok ? 'OK' : 'FAIL'}] ${String(sc.id || sc.what).padEnd(11)} skips=${sc.skips}(held=${sc.shownHeld}/lost=${sc.shownLost}) pops=${sc.pops} dye=${sc.dyeRes}${pptTag} ghost=${sc.ghostFrames}${qTag}${errTag}`);
      if (sc.errors && sc.errors.length) console.error(`    errors: ${sc.errors.slice(0, 3).join(' | ')}`);
    }
    console.log(`Totals: ok=${r.totals.okCases}/${r.totals.cases}, skips=${r.totals.skips} (shown-held=${r.totals.shownHeld}, shown-lost=${r.totals.shownLost}), pops=${r.totals.pops}, ghostFrames=${r.totals.ghostFrames}, blurry=${r.totals.blurryCases}, errors=${r.errorCount}`);
    if (r.errorCount > 0) console.error(`FAIL [zero-error-gate]: ${r.errorCount} JS/WebGL error(s) detected`);
    return;
  }
  const ms = (x) => `${(x * r.period).toFixed(1)} ms`;
  console.log(`${r.device}; panel ${r.panelHz.toFixed(0)} Hz`);
  console.log(`${r.what}${stall ? `, a frame held up every ${stall.split(':')[0]} ms for ${stall.split(':')[1]} ms` : ''}, ${r.seconds.toFixed(1)} s: the mark says "${r.face}" (counted by ${r.by === 'shown' ? 'the browser\'s times for the pictures' : r.by === 'handover' ? 'the page\'s own handovers: the browser gave no times' : 'the frame clock alone'})`);
  console.log(`  the meter on the phone: at ${r.meter[0]}, ${r.meter[1]} (${r.meter[2]} x ${r.meter[3]}) of a ${r.view[0]} x ${r.view[1]} screen${r.scroll ? `, the page scrolled ${r.scroll} px` : ''}`);
  if (r.touches.length) console.log(`  the finger came down on: ${[...new Set(r.touches.map((t) => t[2]))].join(', ')} (first at ${r.touches[0][0]}, ${r.touches[0][1]})`);
  console.log(`  the frame clock came ${Object.entries(r.cadence).sort((a, b) => a[0] - b[0]).map(([k, n]) => `${n} times after ${ms(Number(k))}`).join(', ')}`);
  if (r.hertz && r.hertz.line.length) {
    const said = (list) => list.map(([at, v]) => `${v} Hz from ${at.toFixed(1)} s`).join(', ');
    console.log(`  the Hertz in the line: ${said(r.hertz.line)}`);
    console.log(`  the frame clock by this tool's own loop: ${said(r.hertz.clock)}`);
    console.log(`  while the page moved, the line showed a beat the clock kept within the second before in ${r.hertz.agreed} of ${r.hertz.looks} looks`);
    if (r.hertz.pacer.length) console.log(`  the page's pacer went by: ${said(r.hertz.pacer)}`);
    if (r.hertz.faces.length) console.log(`  the line as it read: ${r.hertz.faces.slice(0, 40).map(([at, f]) => `"${f}" from ${at.toFixed(1)} s`).join(', ')}${r.hertz.faces.length > 40 ? ', …' : ''}`);
    if (r.hertz.fast.length) console.log(`  the page drew more than 75 frames a second in ${r.hertz.fast.length} quarter second${r.hertz.fast.length === 1 ? '' : 's'}: ${r.hertz.fast.slice(0, 8).map(([at, v]) => `${v} a second at ${at.toFixed(2)} s`).join(', ')}${r.hertz.fast.length > 8 ? ', …' : ''}`);
  }
  console.log(`  frames of the page: ${r.frames}; with a time from the browser: ${r.timed}; found in Android's record and compared: ${r.compared}${r.unmatched ? `; not found there: ${r.unmatched}` : ''}`);
  console.log(`  pictures Android presented late: ${r.late}, never alone on the screen: ${r.lost}; of these at a counted skip: ${r.counted} of ${r.late + r.lost}`);
  console.log(`  skips counted in those frames: ${r.skips}; with a late picture in Android's record: ${r.backed} of ${r.skips}${Object.keys(r.skipKinds).length ? `  (${Object.entries(r.skipKinds).map(([k, n]) => `${k} ${n}`).join(', ')})` : ''}`);
  if (r.partial || r.early) console.log(`  not held against the count: ${r.partial} a part of a refresh late, ${r.early} late among the first three frames of a stretch`);
  if (r.pageLateFrames) console.log(`  the page was late for ${r.pageLateFrames} more frame${r.pageLateFrames === 1 ? '' : 's'} whose pictures came in time (beside the count)`);
  if (r.dyeRes || r.worstPpt || r.pops || r.ghostFrames || r.gpuQueueMsMax !== null) {
    console.log(`  fidelity: dyeRes=${r.dyeRes || 0}, worstPpt=${r.worstPpt ?? '-'} (${r.fidGrade || '-'}${r.blurry ? ', blurry' : ''}), pops=${r.pops || 0}, ghostFrames=${r.ghostFrames || 0}, gpuQueueMsMax=${r.gpuQueueMsMax ?? '-'}`);
  }
  const hk = Object.keys(r.heldRows).map(Number).sort((a, b) => a - b);
  if (hk.length) { console.log('  frames held up on purpose (ms: how many, a late picture after it in Android\'s record, counted):'); for (const k of hk) console.log(`    ${String(k).padStart(4)} ms: ${r.heldRows[k].n}  ${r.heldRows[k].late}  ${r.heldRows[k].counted}`); }
  for (const m of r.missed) console.log(`  NOT COUNTED: frame ${m.frame} stood ${m.stood.toFixed(1)} ms where ${m.due.toFixed(1)} was due`);
  for (const e of r.bare) console.log(`  COUNTED, NO LATE PICTURE: frames ${e.first}-${e.last} ${e.kinds.join('+')}: ${e.cause}`);
  for (const l of r.lastSkips) console.log(`  a skip: ${l}`);
  if (r.errors && r.errors.length) console.error(`  FAIL [zero-error-gate] errors in the page (${r.errorCount ?? r.errors.length}): ${r.errors.slice(0, 5).join(' | ')}`);
  console.log(r.ok ? '  agrees with Android\'s record' : (r.errorCount > 0 ? '  FAIL: JS/WebGL errors detected' : r.compared <= 30 ? '  too few frames to compare' : '  DOES NOT AGREE with Android\'s record'));
}

let code = 0;
try { await main(); report(result); code = (result.ok && (!failOnError || !(result.errorCount > 0))) ? 0 : 1; }
catch (e) { console.error(`sync-android: ${e.message}`); code = 2; }
finally { await cleanUp(); }
process.exit(code);
