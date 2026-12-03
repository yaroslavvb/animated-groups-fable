// jitter-profile.mjs: what ran in each long gap between frames while the pattern is dragged? The virtual 120 Hz pacer
// and the drag of tools/jitter-120hz-check.mjs (its cases 3 and 8), with, for every gap over 12.5 ms: the input
// listeners that ran in it, whether a frame had been asked for (if not, the page was waiting for the next move: a late
// move, not a slow frame), and how long the main thread was silent (a chain of timers says when it ran: a silence is
// work outside the page's listeners and frame callbacks, as when the pane draws again at full quality).
// usage, beside a built site/ (on the mini: tools/jitter-on-mini.sh <label> site jitter-profile.mjs commas 4):
//   node tools/jitter-profile.mjs [commas|chain] [rounds]
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const here = path.dirname(new URL(import.meta.url).pathname), siteDir = path.resolve(here, '..', 'site');
const which = process.argv[2] || 'commas', rounds = Number(process.argv[3] || 3);
const cands = [process.env.PLAYWRIGHT_MJS, path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')].filter(Boolean);
let pw = 'playwright';
for (const c of cands) if (fs.existsSync(c)) { pw = pathToFileURL(c).href; break; }
const { chromium } = await import(pw);
const server = http.createServer((req, res) => { fs.readFile(path.join(siteDir, 'index.html'), (e, buf) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(buf); }); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://localhost:${server.address().port}/fenchel-nielsen-cut.html`;
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 960 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.addInitScript(() => {
  const PERIOD = 1000 / 120;
  let nextId = 1, queue = new Map(), timer = 0, vNow = performance.now();
  const P = window.__prof = { on: false, frames: [], ev: [], pings: [], asks: [], cur: null };
  // is the main thread free? a chain of timers says when it ran
  const st = window.setTimeout.bind(window);
  (function ping() { if (P.on) P.pings.push(performance.now()); st(ping, 1); })();
  // every listener of a pointer or mouse event: how long it ran, and when
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (typeof fn === 'function' && /^(pointer|mouse|wheel|lostpointer|gotpointer)/.test(type)) {
      const w = function (e) { const t0 = performance.now(); try { return fn.call(this, e); } finally { if (P.on) P.ev.push({ type, t: t0, ms: performance.now() - t0, id: (this && this.id) || (this === window ? 'window' : this === document ? 'document' : (this && this.className) || '?') }); } };
      return add.call(this, type, w, opts);
    }
    return add.call(this, type, fn, opts);
  };
  function pump() {
    timer = 0;
    const wall = performance.now();
    while (vNow + PERIOD <= wall + 0.25) vNow += PERIOD;
    const ts = vNow, batch = [...queue.entries()];
    queue.clear();
    const t0 = performance.now();
    for (const [, cb] of batch) { try { cb(ts); } catch (e) { console.error(e); } }
    const jsMs = performance.now() - t0;
    if (P.on) P.frames.push({ t: t0, jsMs, n: batch.length, builds: window.fn && window.fn.times ? window.fn.times.builds : null });
    if (queue.size) schedule();
  }
  function schedule() { if (!timer) timer = setTimeout(pump, Math.max(0, (vNow + PERIOD) - performance.now())); }
  window.requestAnimationFrame = (cb) => { const id = nextId++; queue.set(id, cb); if (P.on) P.asks.push(performance.now()); schedule(); return id; };
  window.cancelAnimationFrame = (id) => { queue.delete(id); };
});
const cdp = await ctx.newCDPSession(page);
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(300);
// (with Decompose pressed, as the 120 Hz check measures: both pictures and the cards on the page)
await page.evaluate(() => { if (window.fn && window.fn.setDecompose) window.fn.setDecompose(true); });
await page.waitForTimeout(250);
if (which === 'commas') { await page.evaluate(() => { const box = document.getElementById('chain'); if (box) box.click(); else window.fn.setPrint('commas'); }); await page.waitForTimeout(300); }
else if (which !== 'chain' && which) { await page.evaluate((k) => window.fn.setPrint && window.fn.setPrint(k), which); await page.waitForTimeout(300); }
const box = await page.locator('#c2').boundingBox(), cx = Math.round(box.x + box.width / 2), cy = Math.round(box.y + box.height / 2);
for (let r = 0; r < rounds; r++) {
  await page.evaluate(() => { const P = window.__prof; P.frames = []; P.ev = []; P.pings = []; P.asks = []; P.on = true; });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
  const t0 = performance.now(), sent = [];
  for (let i = 1; i <= 42; i++) {
    const x = cx + Math.round(110 * Math.sin(i * 0.16)), y = cy + Math.round(110 * Math.cos(i * 0.16)) - 110;
    const a = performance.now();
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 1 });
    sent.push(performance.now() - a);
    const wait = (t0 + i * 8.333) - performance.now();
    if (wait > 1) await page.waitForTimeout(wait);
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
  await page.waitForTimeout(180);
  const res = await page.evaluate(() => { const P = window.__prof; P.on = false; return { frames: P.frames, ev: P.ev, pings: P.pings, asks: P.asks }; });
  const fr = res.frames, gaps = [];
  for (let i = 1; i < fr.length; i++) gaps.push(fr[i].t - fr[i - 1].t);
  const drops = gaps.filter((g) => g > 12.5).length, evMs = res.ev.reduce((s, e) => s + e.ms, 0), sentS = [...sent].sort((a, b) => a - b);
  console.log(`round ${r + 1}: frames ${fr.length}, drops ${drops}, largest gap ${Math.max(...gaps).toFixed(1)} ms; frame callbacks ${fr.reduce((s, f) => s + f.jsMs, 0).toFixed(0)} ms in all (largest ${Math.max(...fr.map((f) => f.jsMs)).toFixed(1)}); ${res.ev.length} input listeners ran, ${evMs.toFixed(1)} ms in all (largest ${Math.max(0, ...res.ev.map((e) => e.ms)).toFixed(1)}); a move took ${sentS[Math.floor(sentS.length / 2)].toFixed(1)} ms to be taken (largest ${sentS[sentS.length - 1].toFixed(1)})`);
  // the frames round each long gap: what ran in the gap
  for (let i = 1; i < fr.length; i++) {
    const g = fr[i].t - fr[i - 1].t;
    if (g <= 12.5) continue;
    const a = fr[i - 1].t, b = fr[i].t, evs = res.ev.filter((e) => e.t >= a && e.t < b);
    const by = {};
    for (const e of evs) { const k = e.type + '@' + e.id; by[k] = by[k] || { n: 0, ms: 0 }; by[k].n++; by[k].ms += e.ms; }
    const pings = res.pings.filter((t) => t >= a && t < b), asks = res.asks.filter((t) => t >= a && t < b);
    let hole = 0; { let prev = a; for (const t of [...pings, b]) { hole = Math.max(hole, t - prev); prev = t; } }
    console.log(`   gap ${g.toFixed(1)} ms at ${(a - fr[0].t).toFixed(0)} ms: the frame before ran ${fr[i - 1].jsMs.toFixed(1)} ms of callbacks (${fr[i - 1].n}); in the gap: ${Object.entries(by).map(([k, v]) => `${k} x${v.n}`).join(', ') || 'no input listener'}, the first listener ${evs.length ? (evs[0].t - a).toFixed(1) : '-'} ms in; the main thread ran a timer ${pings.length} times, its longest silence ${hole.toFixed(1)} ms; a frame was asked for ${asks.length ? asks.map((t) => (t - a).toFixed(1)).join(', ') + ' ms in' : 'never'}`);
  }
}
await browser.close(); server.close();
