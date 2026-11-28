// sphere-frames.mjs — every frame of a two-finger scroll over a pattern on the ball, logged, to find what makes a late
// frame (Sat 28 Nov 2026: the measurement judge saw frames of 50 to 100 ms in 5 of 82 scroll runs with the ball's card,
// and three runs with a 12 ms draw()). Each run as tools/scroll-check.mjs makes it: a fresh page opened on the pattern,
// 700 ms, then a trackpad-like wheel stream for --secs (a reversal half-way); several builds alternating run by run, so
// that the machine's load falls on all alike.
//   node tools/sphere-frames.mjs --root DIR --builds a,b --sigs '*532,5x' [--reps 4] [--secs 2.2] [--trace 1] [--out FILE]
//   (DIR holds a folder per build, each with an index.html, and a package.json)      WHERE=mini: the mini's Chrome
// Per frame: the gap since the last frame (ms), the pane's own drawing time (its draw(), ms) and whether it drew, whether
// the ball's card drew, and the long tasks (50 ms or more) of the page. With --trace 1, Chrome's trace of each run is
// read as well: for every frame over 25 ms, the garbage collections, the page's tasks and the GPU process's tasks that
// overlap it, longest first. Printed: one line per run (late frames, the longest, and what filled them), and a summary
// per build. --out: every run's frames in JSON.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const builds = opt.builds.split(','), sigs = opt.sigs.split(','), reps = Number(opt.reps || 4), secs = Number(opt.secs || 2.2), trace = opt.trace === '1';
const B = await openBrowser({ root: path.resolve(opt.root), where: process.env.WHERE || 'local' });
const CATS = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8', 'v8.gc', 'blink.user_timing', 'gpu', 'viz', 'cc', 'toplevel'];
const INIT = `(() => {
  window.__fl = { long: [] };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__fl.long.push([+e.startTime.toFixed(1), +e.duration.toFixed(1)]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
})()`;
const runs = [];
/**
 * Trace events overlapping [t0, t1] (trace microseconds), by thread name: garbage collections, and tasks of 8 ms or
 * more, each with its wall time (ms), its thread's own time (cpu, ms: what the thread itself ran; far less than the
 * wall time means the thread waited, or was not given a processor) and its heaviest events inside.
 */
function overlaps(ev, names, t0, t1) {
  const out = [];
  for (const e of ev) {
    if (e.ph !== 'X' || !(e.dur > 0)) continue;
    const a = e.ts, b = e.ts + e.dur;
    if (b < t0 || a > t1) continue;
    const th = names.get(e.pid + ':' + e.tid) || '?';
    const gc = /GC|Scavenge|MarkCompact|MinorMS|Sweep/i.test(e.name);
    const top = e.name === 'ThreadControllerImpl::RunTask' || e.name === 'RunTask' || e.name === 'TaskQueueManager::ProcessTaskFromWorkQueue';
    if (!gc && !(top && e.dur > 8000)) continue;
    const o = { what: gc ? 'gc ' + e.name : 'task', thread: th, ms: +(e.dur / 1000).toFixed(1), cpu: e.tdur !== undefined ? +(e.tdur / 1000).toFixed(1) : null, at: +((a - t0) / 1000).toFixed(1) };
    if (!gc) {
      const inner = ev.filter((x) => x !== e && x.ph === 'X' && x.pid === e.pid && x.tid === e.tid && x.ts >= a && x.ts + (x.dur || 0) <= b && x.dur > 1000 && !/RunTask/.test(x.name));
      o.inside = inner.sort((x, y) => y.dur - x.dur).slice(0, 3).map((x) => `${x.name} ${(x.dur / 1000).toFixed(1)}${x.tdur !== undefined ? '/' + (x.tdur / 1000).toFixed(1) : ''}`);
    }
    out.push(o);
  }
  return out.sort((x, y) => y.ms - x.ms).slice(0, 6);
}
async function one(build, sig, rep) {
  const ctx = await B.browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  try {
    await page.goto(B.url(build + '/index.html') + '#sym&k=' + encodeURIComponent(sig).replace(/\*/g, '%2A'), { waitUntil: 'load' });
    await page.waitForTimeout(700);
    const box = await page.evaluate(() => { const r = document.getElementById('pattern').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(box.x + 30, box.y - 20);
    if (trace) await B.browser.startTracing(page, { categories: CATS });
    const rec = await page.evaluate((ms) => new Promise((resolve) => {
      const P = window.__surfaces.tabs.sym.pattern, el = document.getElementById('pattern'), r = el.getBoundingClientRect();
      const info = () => (P.sphereInfo && P.sphereInfo()) || {};
      const F = { t: [], draw: [], drew: [], card: [], kind: P.state().kind, info0: info() };
      // a frame drawn: the pane's count of frames moved (perf.count; an older build has none: its last time or its
      // number of times kept, which stops at 240)
      const drawn = (s) => (s.perf.count !== undefined ? s.perf.count : s.perf.n + ':' + s.perf.last);
      let on = true, lastN = drawn(P.state()), lastCard = info().frames || 0;
      performance.mark('frames-start');
      const tick = (now) => {
        if (!on) return;
        const s = P.state(), n = drawn(s), c = info().frames || 0;
        F.t.push(+now.toFixed(2)); F.draw.push(n !== lastN ? +s.perf.last.toFixed(2) : 0); F.drew.push(n !== lastN ? 1 : 0); F.card.push(c !== lastCard ? 1 : 0);
        lastN = n; lastCard = c;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const x = r.left + r.width / 2 + 30, y = r.top + r.height / 2 - 20, t0 = performance.now();
      let k = 0, seed = 7;
      const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
      const send = () => {
        const el2 = (performance.now() - t0) / ms;
        if (el2 >= 1) { setTimeout(() => { on = false; F.long = window.__fl.long.filter((l) => l[0] + l[1] >= F.t[0]); F.info1 = info(); F.markAt = performance.getEntriesByName('frames-start')[0].startTime; resolve(F); }, 500); return; }
        const dir = el2 < 0.5 ? 1 : -1;
        el.dispatchEvent(new WheelEvent('wheel', { deltaX: dir * (k % 3 === 0 ? 2 : 1), deltaY: dir * 4, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
        k++;
        setTimeout(send, 4 + rnd() * 9);
      };
      send();
    }), secs * 1000);
    let late = [];
    const dts = rec.t.slice(1).map((t, i) => +(t - rec.t[i]).toFixed(1));
    for (let i = 0; i < dts.length; i++) if (dts[i] > 25) late.push({ i: i + 1, gap: dts[i], draw: rec.draw[i + 1], card: rec.card[i + 1] });
    if (trace) {
      const buf = await B.browser.stopTracing();
      const T = JSON.parse(buf.toString('utf8')), ev = T.traceEvents || T;
      const names = new Map();
      for (const e of ev) if (e.ph === 'M' && e.name === 'thread_name') names.set(e.pid + ':' + e.tid, e.args.name);
      const mark = ev.find((e) => e.name === 'frames-start' && (e.cat || '').includes('blink.user_timing'));
      if (mark) {
        const base = mark.ts - rec.markAt * 1000;          // trace microseconds at performance.now() = 0
        for (const L of late) L.over = overlaps(ev, names, base + rec.t[L.i - 1] * 1000, base + rec.t[L.i] * 1000);
      } else late.forEach((L) => { L.over = 'no mark in the trace'; });
    }
    const moving = dts.slice(Math.floor(0.05 * dts.length), Math.floor(0.8 * dts.length));
    const draws = rec.draw.filter((d, i) => rec.drew[i]);
    const row = { build, sig, rep, frames: dts.length, fps: +(1000 / (moving.reduce((s, x) => s + x, 0) / moving.length)).toFixed(1), over25: moving.filter((x) => x > 25).length, lateAll: late.length, maxGap: Math.max(...dts), drawP50: draws.slice().sort((a, b) => a - b)[draws.length >> 1] || 0, drawMax: Math.max(0, ...draws), cardFrames: rec.card.reduce((s, x) => s + x, 0), long: rec.long, late, info: rec.info1, errors: errs };
    return { row, frames: { t: rec.t, draw: rec.draw, drew: rec.drew, card: rec.card } };
  } finally { await ctx.close(); }
}
try {
  for (let rep = 0; rep < reps; rep++) {
    for (let si = 0; si < sigs.length; si++) {
      const order = (si + rep) % 2 ? builds.slice().reverse() : builds;
      for (const b of order) {
        const { row, frames } = await one(b, sigs[si], rep);
        runs.push({ ...row, perFrame: frames });
        const what = row.late.map((L) => `${L.gap}ms@${L.i}(draw ${L.draw}${L.over && typeof L.over !== 'string' && L.over.length ? '; ' + L.over.slice(0, 3).map((o) => o.what + ' ' + o.thread + ' ' + o.ms + (o.cpu !== null ? '/cpu ' + o.cpu : '') + (o.inside && o.inside.length ? ' [' + o.inside.join(', ') + ']' : '')).join(', ') : ''})`).join(' ');
        console.log(`${b.padEnd(8)} ${row.sig.padEnd(5)} rep ${rep}: fps ${row.fps} late ${row.over25}/${row.lateAll} max ${row.maxGap} draw p50 ${row.drawP50} max ${row.drawMax} card ${row.cardFrames}/${row.frames} long ${JSON.stringify(row.long)} ${what}`);
      }
    }
  }
  const per = {};
  for (const r of runs) {
    const p = (per[r.build] = per[r.build] || { runs: 0, late: 0, runsWithLate: 0, over45: 0, runsOver45: 0, drawOver8: 0, maxGap: 0, longTasks: 0 });
    p.runs++; p.late += r.lateAll; if (r.lateAll) p.runsWithLate++;
    const o45 = r.late.filter((L) => L.gap > 45).length; p.over45 += o45; if (o45) p.runsOver45++;
    if (r.drawMax > 8) p.drawOver8++;
    p.maxGap = Math.max(p.maxGap, r.maxGap); p.longTasks += r.long.length;
  }
  console.log('summary', JSON.stringify(per));
  if (opt.out) fs.writeFileSync(opt.out, JSON.stringify({ where: B.where, runs }));
} finally { await B.close(); }
