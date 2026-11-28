// scroll-check.mjs — how smoothly the pattern pane follows a two-finger scroll, measured in one headless Chrome.
//   node tools/scroll-check.mjs --root . --page dist/index.html [--sigs '*2334,*237,3333,*632,333,*532'] [--secs 2.2] [--label after]
//   WHERE=mini node tools/scroll-check.mjs ...      the same in a Chrome on the mini (Apple M4)
// For each signature: put the pointer over the pattern, send a stream of wheel events as a trackpad does (small
// deltas, about every 8 ms, a reversal half-way), and record every animation frame: its time, and where the pattern
// is (the pane's own state: V x base). Reported per signature:
//   frames, fps, frame p50 / p95 / max ms, frames over 25 ms            how regular the frames are
//   speed CV                                                              how even the motion is from frame to frame
//                                                                         (std / mean of px-at-the-middle per ms, over the steady stretch)
//   draw ms p50 / max                                                     the page's own drawing time per frame, where it reports it
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));      // one headless Chrome: here, or with WHERE=mini in the pool on the mini
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const sigs = (opt.sigs || '*2334,*237,3333,*632,*532').split(',');
const secs = Number(opt.secs || 2.2);
const B = await openBrowser({ root: path.resolve(opt.root), where: process.env.WHERE || 'local' });
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const out = [];
try {
  const ctx = await B.browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  for (const sig of sigs) {
    await page.goto(B.url(opt.page) + '#sym&k=' + encodeURIComponent(sig).replace(/\*/g, '%2A'), { waitUntil: 'load' });
    await page.waitForTimeout(700);
    const box = await page.evaluate(() => { const r = document.getElementById('pattern').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; });
    await page.mouse.move(box.x + 30, box.y - 20);
    await page.evaluate(() => {
      const P = window.__surfaces.tabs.sym.pattern;
      window.__rec = { t: [], W: [], draw: [], on: true, kind: P.state().kind, gl: !!P.state().gl };
      const mul = (A, Bm) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[3 * r + c] = A[3 * r] * Bm[c] + A[3 * r + 1] * Bm[3 + c] + A[3 * r + 2] * Bm[6 + c]; return o; };
      const tick = (now) => {
        if (!window.__rec.on) return;
        const s = P.state();
        window.__rec.t.push(now); window.__rec.W.push(mul(s.V, s.base));
        if (s.perf && Number.isFinite(s.perf.last)) window.__rec.draw.push(s.perf.last);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    // the wheel stream, sent from inside the page so that it is as dense and as uneven as a trackpad's: a burst
    // every 4 to 13 ms (so a frame gets none, one, two or three), small deltas, a reversal half-way
    const k = await page.evaluate((ms) => new Promise((resolve) => {
      const el = document.getElementById('pattern'), r = el.getBoundingClientRect();
      const x = r.left + r.width / 2 + 30, y = r.top + r.height / 2 - 20, t0 = performance.now();
      let n = 0, seed = 7;
      const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
      const send = () => {
        const el2 = (performance.now() - t0) / ms;
        if (el2 >= 1) { resolve(n); return; }
        const dir = el2 < 0.5 ? 1 : -1;
        el.dispatchEvent(new WheelEvent('wheel', { deltaX: dir * (n % 3 === 0 ? 2 : 1), deltaY: dir * 4, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
        n++;
        setTimeout(send, 4 + rnd() * 9);
      };
      send();
    }), secs * 1000);
    await page.waitForTimeout(500);
    const rec = await page.evaluate(() => { window.__rec.on = false; const P = window.__surfaces.tabs.sym.pattern, s = P.state(); return { ...window.__rec, tiles: s.tiles, drawn: s.drawn, R: Math.min(document.getElementById('pattern').clientWidth, document.getElementById('pattern').clientHeight) / 2 * 0.94 }; });
    // frame intervals
    const dts = []; for (let i = 1; i < rec.t.length; i++) dts.push(rec.t[i] - rec.t[i - 1]);
    // px at the middle per frame
    const kind = rec.kind, steps = [];
    const invOf = (M) => (kind === 'H' ? [M[0], M[3], -M[6], M[1], M[4], -M[7], -M[2], -M[5], M[8]] : kind === 'S' ? [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]] : (() => { const a = M[0], b = M[1], c = M[3], d = M[4], tx = M[2], ty = M[5], det = a * d - b * c; return [d / det, -b / det, (b * ty - d * tx) / det, -c / det, a / det, (c * tx - a * ty) / det, 0, 0, 1]; })());
    const mul = (A, Bm) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[3 * r + c] = A[3 * r] * Bm[c] + A[3 * r + 1] * Bm[3 + c] + A[3 * r + 2] * Bm[6 + c]; return o; };
    for (let i = 1; i < rec.W.length; i++) {
      const M = mul(rec.W[i], invOf(rec.W[i - 1]));
      const d = kind === 'H' ? Math.acosh(Math.max(1, M[8])) / 2 : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, M[8]))) : Math.hypot(M[2], M[5]);
      steps.push(Number.isFinite(d) ? d * rec.R * (kind === 'H' ? 2 : 1) : NaN);
    }
    // the steady stretch: frames 25 % .. 45 % of the run (before the reversal), where the hand moves evenly
    const n = steps.length, a = Math.floor(0.2 * n), b = Math.floor(0.42 * n), v = [];
    for (let i = a; i < b; i++) if (Number.isFinite(steps[i]) && dts[i] > 0 && steps[i] < 400) v.push(steps[i] / dts[i]);
    const mean = v.reduce((s, x) => s + x, 0) / (v.length || 1), sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (v.length || 1));
    const moving = dts.slice(Math.floor(0.05 * dts.length), Math.floor(0.8 * dts.length));
    const still = steps.slice(a, b).filter((x) => x < 0.02).length;
    out.push({ sig, kind, gl: rec.gl, frames: dts.length, fps: +(1000 / (moving.reduce((s, x) => s + x, 0) / moving.length)).toFixed(1), p50: +pct(moving, 0.5).toFixed(1), p95: +pct(moving, 0.95).toFixed(1), max: +Math.max(...moving).toFixed(1), over25: moving.filter((x) => x > 25).length, speedCV: +(sd / (mean || 1)).toFixed(3), pxPerMs: +mean.toFixed(3), stalled: still, drawP50: rec.draw.length ? +pct(rec.draw, 0.5).toFixed(2) : null, drawMax: rec.draw.length ? +Math.max(...rec.draw).toFixed(1) : null, tiles: rec.tiles, wheels: k });
  }
  console.log(JSON.stringify({ label: opt.label || '', errors: errs.slice(0, 3), rows: out }, null, 1));
} finally { await B.close(); }
