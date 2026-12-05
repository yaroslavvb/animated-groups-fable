#!/usr/bin/env node
// bench-android.mjs — Real Android device (Pixel 9/10 via ADB + Chrome CDP + SurfaceFlinger)
// skip, latency, GPU timing, and scroll smoothness harness for standalone/voronoi-star532.
//
// Opens ONE temporary tab in Chrome on the phone, runs scenarios (play, swipe, flick),
// polls `dumpsys SurfaceFlinger --latency`, and closes the tab + adb forwards on exit.
// Never lists existing tabs and changes no phone setting.
//
// Usage:
//   node tools/bench-android.mjs --url https://yaroslavvb.github.io/animated-groups-fable/voronoi-star532.html
//   node tools/bench-android.mjs --html /path/to/index.html --cases play-sharp,swipe-sharp,play-1f-exact

import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const argv = process.argv.slice(2);
const arg = (k, d = '') => { const i = argv.indexOf(k); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d; };
const has = (k) => argv.includes(k);

const ADB = process.env.ADB || '/opt/homebrew/bin/adb';
const adbBin = fs.existsSync(ADB) ? ADB : 'adb';
const HTTP_PORT = Number(arg('--port', 8783));
const CDP_PORT = Number(arg('--cdp', 9343));
const SECONDS = Number(arg('--seconds', 5));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : 0);

function pickDevice() {
  const want = arg('--serial', process.env.ANDROID_SERIAL || '');
  const out = execFileSync(adbBin, ['devices', '-l'], { encoding: 'utf8' });
  const rows = out.split('\n').slice(1).map((l) => l.trim()).filter((l) => /\bdevice\b/.test(l));
  const list = rows.map((l) => l.split(/\s+/)[0]);
  if (want) { if (!list.includes(want)) throw new Error(`no device ${want} (found: ${list.join(', ')})`); return want; }
  if (list.length === 1) return list[0];
  const p9 = rows.find((l) => /Pixel_9|komodo/i.test(l));
  if (p9) return p9.split(/\s+/)[0];
  throw new Error(list.length ? `multiple devices: ${list.join(', ')}` : 'no adb device connected');
}

const SERIAL = pickDevice();
const adb = (...a) => execFileSync(adbBin, ['-s', SERIAL, ...a], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
const sh = (cmd) => { try { return adb('shell', cmd); } catch (e) { return String((e.stdout || '') + (e.stderr || '')); } };
const shAsync = (cmd) => new Promise((res) => execFile(adbBin, ['-s', SERIAL, 'shell', cmd], { encoding: 'utf8', maxBuffer: 8 << 20 }, (err, so) => res(so || '')));

class Cdp {
  constructor(url) { this.url = url; this.id = 1; this.pending = new Map(); this.handlers = new Map(); }
  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error('CDP timeout: ' + this.url)), 10000);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(this); });
      ws.addEventListener('error', (e) => { clearTimeout(timer); reject(new Error('CDP error: ' + (e.message || ''))); });
      ws.addEventListener('close', () => { for (const [, p] of this.pending) p.reject(new Error('CDP closed')); this.pending.clear(); });
      ws.addEventListener('message', (ev) => {
        let m; try { m = JSON.parse(String(ev.data)); } catch { return; }
        if (m.id !== undefined) {
          const p = this.pending.get(m.id);
          if (!p) return;
          this.pending.delete(m.id);
          clearTimeout(p.timer);
          if (m.error) p.reject(new Error(`${p.method}: ${m.error.message}`));
          else p.resolve(m.result || {});
          return;
        }
        const hs = this.handlers.get(m.method);
        if (hs) for (const h of hs) h(m.params || {});
      });
    });
  }
  on(method, fn) { if (!this.handlers.has(method)) this.handlers.set(method, []); this.handlers.get(method).push(fn); }
  send(method, params = {}, timeoutMs = 25000) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch {} }
}

function parseSf(dumps) {
  let periodMs = 1000 / 120;
  const rows = new Map();
  for (const d of dumps) {
    const lines = d.split('\n').filter((l) => l.trim());
    if (!lines.length) continue;
    if (/^\d+$/.test(lines[0].trim())) periodMs = Number(lines[0]) / 1e6;
    for (const l of lines.slice(1)) {
      const q = l.trim().split(/\s+/);
      if (q.length === 3 && q[0] !== '0' && q[1] !== '0' && q[1].length < 19) {
        rows.set(q[0], Number(q[1]) / 1e6);
      }
    }
  }
  const pres = [...rows.values()].sort((a, b) => a - b);
  return { periodMs, panelHz: 1000 / periodMs, pres };
}

function histMultiples(dts, periodMs) {
  const h = {};
  for (const dt of dts) {
    if (!(dt > 1) || dt > 250) continue;
    const k = Math.max(1, Math.round(dt / periodMs));
    const key = k >= 6 ? '6+' : String(k);
    h[key] = (h[key] || 0) + 1;
  }
  return h;
}

let server = null, browser = null, page = null, targetId = null;
const htmlPath = arg('--html', '');
const urlArg = arg('--url', '');
const hashArg = arg('--hash', 'theme=dark');
const casesArg = arg('--cases', 'play-sharp,play-1f-exact,play-1f-flow,play-2f-flow,swipe-sharp,flick-sharp,flick-1f-flow');
const wantedCases = casesArg.split(',').map((s) => s.trim()).filter(Boolean);

async function cleanup() {
  try { if (browser && targetId) await browser.send('Target.closeTarget', { targetId }); } catch {}
  if (page) page.close();
  if (browser) browser.close();
  try { adb('forward', '--remove', `tcp:${CDP_PORT}`); } catch {}
  if (htmlPath) { try { adb('reverse', '--remove', `tcp:${HTTP_PORT}`); } catch {} }
  if (server) server.close();
}

async function main() {
  if (!/deviceLocked=0/.test(sh('dumpsys trust'))) throw new Error('Phone is locked; unlock it first');
  sh('input keyevent KEYCODE_WAKEUP');
  const model = sh('getprop ro.product.model').trim();
  const rel = sh('getprop ro.build.version.release').trim();

  let targetUrl = urlArg;
  if (htmlPath) {
    const htmlBuf = fs.readFileSync(htmlPath);
    server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(htmlBuf);
    });
    await new Promise((r) => server.listen(HTTP_PORT, '127.0.0.1', r));
    adb('reverse', `tcp:${HTTP_PORT}`, `tcp:${HTTP_PORT}`);
    targetUrl = `http://127.0.0.1:${HTTP_PORT}/index.html`;
  }
  if (!targetUrl) throw new Error('Pass --url or --html');
  targetUrl = targetUrl.replace(/#.*$/, '') + (hashArg ? '#' + hashArg.replace(/^#/, '') : '');

  sh('am start -n com.android.chrome/com.google.android.apps.chrome.Main');
  await sleep(900);
  adb('forward', `tcp:${CDP_PORT}`, 'localabstract:chrome_devtools_remote');

  let ver = null;
  for (let i = 0; i < 40 && !ver; i++) {
    try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`); if (r.ok) ver = await r.json(); } catch {}
    if (!ver) await sleep(250);
  }
  if (!ver) throw new Error('Chrome CDP did not respond');

  browser = await new Cdp(ver.webSocketDebuggerUrl.replace(/ws:\/\/[^/]+/, `ws://127.0.0.1:${CDP_PORT}`)).connect();
  ({ targetId } = await browser.send('Target.createTarget', { url: 'about:blank' }));
  await sleep(400);
  page = await new Cdp(`ws://127.0.0.1:${CDP_PORT}/devtools/page/${targetId}`).connect();
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Performance.enable');

  const errors = [];
  page.on('Runtime.exceptionThrown', (p) => errors.push(String(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text)));
  const ev = async (expr) => {
    const r = await page.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('page error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };

  const loaded = new Promise((r) => page.on('Page.loadEventFired', r));
  await page.send('Page.navigate', { url: targetUrl });
  await Promise.race([loaded, sleep(20000)]);

  for (let i = 0; i < 60; i++) {
    const ok = await ev('Boolean(window.star532 && window.star532.state().frames >= 1)').catch(() => false);
    if (ok) break;
    await sleep(200);
  }
  await sleep(800);

  const envInfo = await ev(`(() => {
    const c = document.getElementById('gl');
    const gl = c.getContext('webgl2');
    const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return {
      innerW: innerWidth, innerH: innerHeight, dpr: devicePixelRatio,
      canvasW: c.width, canvasH: c.height,
      rect: (() => { const r = c.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })(),
      gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : (gl ? gl.getParameter(gl.RENDERER) : 'none'),
      hasTimerQuery: Boolean(gl && gl.getExtension('EXT_disjoint_timer_query_webgl2')),
      sdfBakeMs: window.star532.state().sdfBakeMs,
    };
  })()`);
  console.log(`Device: ${model}, Android ${rel}, ${ver.Browser}`);
  console.log(`Viewport: ${envInfo.innerW}x${envInfo.innerH}@${envInfo.dpr}x | Canvas: ${envInfo.canvasW}x${envInfo.canvasH} | GPU: ${envInfo.gpu} | timerQuery=${envInfo.hasTimerQuery} | sdfBake=${envInfo.sdfBakeMs.toFixed(1)}ms\n`);

  // Find Chrome SurfaceFlinger layer (kick Play briefly so ChromeChildSurface has active buffers)
  await ev(`window.star532.setPlaying(true);`);
  await sleep(450);
  await ev(`window.star532.setPlaying(false);`);
  const layers = sh('dumpsys SurfaceFlinger --list').split('\n').map((l) => l.trim())
    .filter((l) => /ChromeChildSurface|SurfaceView.*com\.android\.chrome/.test(l))
    .map((l) => { const m = /^RequestedLayerState\{(?:[0-9a-f]+ )?(.*?)(?: parentId=.*)?\}$/.exec(l); return m ? m[1] : l; });
  // Prefer ChromeChildSurface first!
  layers.sort((a, b) => (/ChromeChildSurface/.test(b) ? 1 : 0) - (/ChromeChildSurface/.test(a) ? 1 : 0));
  const dumpSf = (name) => shAsync(`dumpsys SurfaceFlinger --latency '${name.replace(/'/g, "'\\''")}'`);
  let layer = layers[0] || '';
  if (layers.length > 1) {
    let best = -1;
    for (const l of layers) {
      const k = (await dumpSf(l)).split('\n').filter((x) => /^\d{6,}\s/.test(x)).length;
      if (k > best) { best = k; layer = l; }
    }
  }
  console.log(`SurfaceFlinger layer: ${layer || '(none)'}`);

  // Calibrate adb touch Y offset relative to page CSS pixels
  const sizeM = /Override size: (\d+)x(\d+)/.exec(sh('wm size')) || /Physical size: (\d+)x(\d+)/.exec(sh('wm size'));
  const devW = sizeM ? Number(sizeM[1]) : 1008;
  const devH = sizeM ? Number(sizeM[2]) : 2244;
  const [glL, glT, glW, glH] = envInfo.rect;
  const cx = glL + glW / 2, cy = glT + glH / 2;
  let topOffset = Math.max(0, devH - envInfo.innerH * envInfo.dpr - 24 * envInfo.dpr);
  const toPx = (x, y) => `${Math.round(x * envInfo.dpr)} ${Math.round(y * envInfo.dpr + topOffset)}`;
  await ev(`window.__lastTouch = null; addEventListener('touchstart', (e) => { const p = e.touches[0]; if (p) window.__lastTouch = [p.clientX, p.clientY]; }, { capture: true, passive: true });`);
  await shAsync(`input swipe ${toPx(cx, cy)} ${toPx(cx + 8, cy)} 100`);
  await sleep(400);
  const landed = await ev('window.__lastTouch');
  if (landed) {
    topOffset += (cy - landed[1]) * envInfo.dpr;
    console.log(`Calibrated adb touch topOffset=${Math.round(topOffset)}px (landed delta y=${(cy - landed[1]).toFixed(1)} CSS px)\n`);
  }

  // Install rAF clock observer
  await ev(`window.__rafObs = { on: false, ts: [], start() { this.ts = []; this.on = true; const f = (t) => { if (!this.on) return; this.ts.push(t); requestAnimationFrame(f); }; requestAnimationFrame(f); }, stop() { this.on = false; return this.ts.slice(); } };`);

  async function runCase(name, setupJs, driveFn) {
    await ev(`window.star532.setPlaying(false); window.star532.resetView(); ${setupJs}`);
    await sleep(500);
    await ev(`window.star532.resetSkips(); window.star532.trace.start(); window.__rafObs.start();`);
    const tStartMono = Number(sh('date +%s%N').trim()) / 1e6;

    let polling = true;
    const dumps = [];
    const poller = (async () => {
      while (polling) {
        if (layer) dumps.push(await dumpSf(layer));
        await sleep(120);
      }
    })();

    const t0 = Date.now();
    await driveFn(t0);
    await sleep(400);
    polling = false;
    await poller;

    const got = await ev(`(() => {
      const rafTs = window.__rafObs.stop();
      const tr = window.star532.trace.stop();
      const sy = window.star532.sync();
      const st = window.star532.state();
      window.star532.setPlaying(false);
      return { rafTs, tr, sy, st };
    })()`);

    // SurfaceFlinger intervals during test window (keep only presents >= tStart - 200ms using relative span)
    const sf = parseSf(dumps);
    // Use last N presents corresponding to the ~SECONDS window
    const sfEnd = sf.pres.length ? sf.pres[sf.pres.length - 1] : 0;
    const sfWin = sf.pres.filter((t) => t >= sfEnd - (SECONDS + 0.8) * 1000);
    const sfDts = [];
    for (let i = 1; i < sfWin.length; i++) sfDts.push(sfWin[i] - sfWin[i - 1]);

    const rafDts = [];
    for (let i = 1; i < got.rafTs.length; i++) rafDts.push(got.rafTs[i] - got.rafTs[i - 1]);
    const drawDts = [];
    for (let i = 1; i < got.tr.length; i++) drawDts.push(got.tr[i].t - got.tr[i - 1].t);

    const works = got.tr.map((f) => f.workMs).sort((a, b) => a - b);
    const gpus = got.tr.map((f) => f.gpuMs).filter((v) => v > 0).sort((a, b) => a - b);
    const sfSorted = sfDts.filter((d) => d > 1 && d < 200).sort((a, b) => a - b);

    // Count real SF skips relative to target cadence (median interval)
    const medSf = pct(sfSorted, 0.5) || sf.periodMs;
    const sfLate = sfSorted.filter((d) => d > medSf * 1.45).length;

    const sfHist = histMultiples(sfDts, sf.periodMs);
    const rafHist = histMultiples(rafDts, sf.periodMs);

    console.log(`=== ${name} ===`);
    console.log(`  sync: skips=${got.sy.skips} fps=${got.sy.fps} clockHz=${got.sy.clockHz} by=${got.sy.by || 'handover'} hand=${(got.sy.handoverMs || 0).toFixed(2)}ms (worst ${(got.sy.handoverWorstMs || 0).toFixed(2)}ms)`);
    console.log(`  draw: n=${got.tr.length} cpu p50=${pct(works, 0.5).toFixed(2)}ms p95=${pct(works, 0.95).toFixed(2)}ms max=${(works[works.length - 1] || 0).toFixed(2)}ms | gpu p50=${pct(gpus, 0.5).toFixed(2)}ms p95=${pct(gpus, 0.95).toFixed(2)}ms`);
    console.log(`  rAF (${sf.panelHz.toFixed(0)}Hz panel multiples): ${JSON.stringify(rafHist)} | draw dt p50=${pct(drawDts.slice().sort((a,b)=>a-b), 0.5).toFixed(1)}ms p95=${pct(drawDts.slice().sort((a,b)=>a-b), 0.95).toFixed(1)}ms`);
    console.log(`  SurfaceFlinger: n=${sfWin.length} med=${medSf.toFixed(1)}ms p95=${pct(sfSorted, 0.95).toFixed(1)}ms max=${(sfSorted[sfSorted.length - 1] || 0).toFixed(1)}ms | late(>1.45*med)=${sfLate} | multiples=${JSON.stringify(sfHist)}`);
    if (got.sy.events && got.sy.events.length) {
      console.log(`  skip samples: ${got.sy.events.slice(0, 4).map((e) => `${e.kind || (e.kinds || []).join('+')}:${e.detail || e.cause || ''}`).join(' | ')}`);
    }
    console.log('');
  }

  const cases = {
    'play-sharp': [
      `window.star532.setRate('native'); window.star532.setBlur('off'); window.star532.setSpeed(2.5); window.star532.setPlaying(true);`,
      async () => { await sleep(SECONDS * 1000); },
    ],
    'play-tent-flow': [
      `window.star532.setRate('native'); window.star532.setBlur('tent'); window.star532.setBlurMode('flow'); window.star532.setSpeed(2.5); window.star532.setPlaying(true);`,
      async () => { await sleep(SECONDS * 1000); },
    ],
    'play-tent-exact': [
      `window.star532.setRate('native'); window.star532.setBlur('tent'); window.star532.setBlurMode('exact'); window.star532.setSpeed(2.5); window.star532.setPlaying(true);`,
      async () => { await sleep(SECONDS * 1000); },
    ],
    'play-1f-flow': [
      `window.star532.setRate('native'); window.star532.setBlur('1f'); window.star532.setBlurMode('flow'); window.star532.setSpeed(2.5); window.star532.setPlaying(true);`,
      async () => { await sleep(SECONDS * 1000); },
    ],
    'play-2f-flow': [
      `window.star532.setRate('native'); window.star532.setBlur('2f'); window.star532.setBlurMode('flow'); window.star532.setSpeed(2.5); window.star532.setPlaying(true);`,
      async () => { await sleep(SECONDS * 1000); },
    ],
    'swipe-sharp': [
      `window.star532.setRate('native'); window.star532.setBlur('off');`,
      async (t0) => {
        while (Date.now() - t0 < SECONDS * 1000 - 1000) {
          await shAsync(`input swipe ${toPx(cx - 110, cy - 20)} ${toPx(cx + 110, cy + 20)} 900`);
          await sleep(150);
          if (Date.now() - t0 < SECONDS * 1000 - 1000) {
            await shAsync(`input swipe ${toPx(cx + 110, cy + 20)} ${toPx(cx - 110, cy - 20)} 900`);
            await sleep(150);
          }
        }
      },
    ],
    'swipe-tent-flow': [
      `window.star532.setRate('native'); window.star532.setBlur('tent'); window.star532.setBlurMode('flow');`,
      async (t0) => {
        while (Date.now() - t0 < SECONDS * 1000 - 1000) {
          await shAsync(`input swipe ${toPx(cx - 110, cy - 20)} ${toPx(cx + 110, cy + 20)} 900`);
          await sleep(150);
          if (Date.now() - t0 < SECONDS * 1000 - 1000) {
            await shAsync(`input swipe ${toPx(cx + 110, cy + 20)} ${toPx(cx - 110, cy - 20)} 900`);
            await sleep(150);
          }
        }
      },
    ],
    'flick-sharp': [
      `window.star532.setRate('native'); window.star532.setBlur('off');`,
      async (t0) => {
        while (Date.now() - t0 < SECONDS * 1000 - 1200) {
          await shAsync(`input swipe ${toPx(cx - 120, cy)} ${toPx(cx + 120, cy)} 90`);
          await sleep(1400);
        }
      },
    ],
    'flick-tent-flow': [
      `window.star532.setRate('native'); window.star532.setBlur('tent'); window.star532.setBlurMode('flow');`,
      async (t0) => {
        while (Date.now() - t0 < SECONDS * 1000 - 1200) {
          await shAsync(`input swipe ${toPx(cx - 120, cy)} ${toPx(cx + 120, cy)} 90`);
          await sleep(1400);
        }
      },
    ],
  };

  for (const name of wantedCases) {
    if (!cases[name]) { console.log(`Unknown case: ${name}`); continue; }
    await runCase(name, cases[name][0], cases[name][1]);
  }
  if (errors.length) console.log('Page errors:', errors);
}

try { await main(); }
catch (e) { console.error('bench-android failed:', e.message); process.exitCode = 1; }
finally { await cleanup(); }
