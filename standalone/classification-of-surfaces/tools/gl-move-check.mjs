// gl-move-check.mjs — the disc renderer's scale rule at work in a browser (src/sym/gl/gl-move-scale.js, Sat 28 Nov
// 2026). For one signature, in one page (1280 x 800, 2x), each scenario's moving frames' scales (the renderer's
// lastScale(), read every frame), its steps down by cause and the late frames it counted:
//   A. a wheel scroll of 1.5 s: on a card that keeps up, the start scale all through and no late frame;
//   B. a drag that stops and holds still for 400 ms twice before going on: a hand that pauses is not a late frame;
//   C. frames made late on purpose (the page's main thread held 30 ms in every third frame of a scroll): the scale
//      steps down, to 1/2 and no lower; then a clean scroll, which starts afresh (at the old rule's scale or above);
//   D. no timer (EXT_disjoint_timer_query_webgl2 hidden, in a second page): the old rule (3/4 on this screen) all along,
//      late frames or not.
//   node tools/gl-move-check.mjs --root . --page dist/index.html [--sig '*2334'] [--only A,B,C,D]      WHERE=mini ...
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const sig = opt.sig || '*2334';
const only = (opt.only || 'A,B,C,D').split(',');
const noTimer = "(() => { const g = WebGL2RenderingContext.prototype.getExtension; WebGL2RenderingContext.prototype.getExtension = function (n) { return n === 'EXT_disjoint_timer_query_webgl2' ? null : g.call(this, n); }; })()";
const B = await openBrowser({ root: path.resolve(opt.root), where: process.env.WHERE || 'local' });
const out = { sig, where: B.where };
try {
  const open = async (init) => {
    const ctx = await B.browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
    await page.goto(B.url(opt.page) + '#sym&k=' + encodeURIComponent(sig).replace(/\*/g, '%2A'), { waitUntil: 'load' });
    await page.waitForTimeout(800);
    await page.evaluate(async () => {
      const R = document.querySelector('canvas.pat-gl').__pgl;
      for (let i = 0; i < 40 && R.info().spec && !R.info().spec.on; i++) await new Promise((f) => setTimeout(f, 100));
      // the page's helpers for the scenarios: a recorder of every frame's scale (moving frames only), a wheel scroll
      const P = window.__surfaces.tabs.sym.pattern;
      window.__mc = {
        R, P,
        record() {
          // every moving frame the renderer draws (its scale, after it drew), and every frame of the page
          const rec = { scales: [], at: [], ts: [], on: true };
          const orig = R.render;
          R.render = function (f) { const o = orig.call(this, f); if (rec.on && f.interactive && !f.warm) { rec.scales.push(+R.lastScale().toFixed(4)); rec.at.push(performance.now()); } return o; };
          rec.stop = () => { rec.on = false; R.render = orig; };
          const loop = (t) => { if (!rec.on) return; rec.ts.push(t); requestAnimationFrame(loop); };
          requestAnimationFrame(loop);
          return rec;
        },
        scroll(ms, jank) {
          const el = document.getElementById('pattern'), r = el.getBoundingClientRect();
          const x = r.left + r.width / 2, y = r.top + r.height / 2, t0 = performance.now();
          let n = 0, f = 0, hold = true;
          // jank: the main thread held 30 ms in every third frame while the scroll runs
          if (jank) { const j = () => { if (!hold) return; if (++f % 3 === 0) { const e = performance.now() + 30; while (performance.now() < e); } requestAnimationFrame(j); }; requestAnimationFrame(j); }
          return new Promise((resolve) => {
            const send = () => {
              const k = (performance.now() - t0) / ms;
              if (k >= 1) { hold = false; resolve(n); return; }
              el.dispatchEvent(new WheelEvent('wheel', { deltaX: n % 3 === 0 ? 2 : 1, deltaY: k < 0.5 ? 4 : -4, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
              n++;
              setTimeout(send, 6);
            };
            send();
          });
        },
      };
    });
    return { ctx, page, errs };
  };
  // the moving frames' scales, as recorded: the distinct values in order, and how many frames each
  const summary = (scales) => { const runs = []; for (const s of scales) { if (runs.length && runs[runs.length - 1][0] === s) runs[runs.length - 1][1]++; else runs.push([s, 1]); } return runs; };
  const gapsOf = (ts) => { const d = []; for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]); return d; };
  // each interval over 25 ms: its length, which moving frame was the last before its end (0 = the gesture's first), and that frame's scale
  const lateOf = (r) => { const out = []; for (let i = 1; i < r.ts.length; i++) { const dt = r.ts[i] - r.ts[i - 1]; if (dt <= 25) continue; let k = -1; for (let j = 0; j < r.at.length && r.at[j] <= r.ts[i]; j++) k = j; out.push({ dt: +dt.toFixed(1), frame: k, scale: k >= 0 ? r.scales[k] : null }); } return out; };
  const scenario = async (page, name, body) => {
    const r = await page.evaluate(async (body) => {
      const { R } = window.__mc, wait = (ms) => new Promise((f) => setTimeout(f, ms));
      R.resetHist();
      const rec = window.__mc.record();
      const fn = new Function('mc', 'wait', `return (async () => { ${body} })();`);
      await fn(window.__mc, wait);
      await wait(600);
      rec.stop();
      return { scales: rec.scales, at: rec.at, ts: rec.ts, move: R.info().move };
    }, body);
    const gaps = gapsOf(r.ts);
    return { name, scales: summary(r.scales), min: r.scales.length ? Math.min(...r.scales) : null, hist: r.move.hist, drops: r.move.drops, late: r.move.late, floor: r.move.floor, vsync: r.move.vsync, timer: r.move.timer, framesOver25: gaps.filter((d) => d > 25).length, frames: gaps.length, over25: lateOf(r) };
  };
  const { ctx, page, errs } = await open(null);
  if (only.includes('A')) out.A = await scenario(page, 'wheel 1.5 s', 'await mc.scroll(1500, false);');
  if (only.includes('B')) {
    // a drag by the mouse, with two holds of 400 ms (Playwright's mouse: real pointer events on the pane)
    const box = await page.evaluate(() => { const r = document.getElementById('pattern').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.evaluate(() => { const { R } = window.__mc; R.resetHist(); window.__recB = window.__mc.record(); });
    await page.mouse.move(box.x, box.y);
    await page.mouse.down();
    for (let leg = 0; leg < 3; leg++) {
      for (let i = 1; i <= 30; i++) { await page.mouse.move(box.x + (leg % 2 ? -1 : 1) * 2 * i, box.y + 1.2 * i - 18 * leg); await page.waitForTimeout(12); }
      if (leg < 2) await page.waitForTimeout(400);
    }
    await page.mouse.up();
    await page.waitForTimeout(700);
    const r = await page.evaluate(() => { const rec = window.__recB; rec.stop(); return { scales: rec.scales, at: rec.at, ts: rec.ts, move: window.__mc.R.info().move }; });
    const gaps = gapsOf(r.ts);
    out.B = { name: 'drag with two holds of 400 ms', scales: summary(r.scales), min: r.scales.length ? Math.min(...r.scales) : null, hist: r.move.hist, drops: r.move.drops, late: r.move.late, floor: r.move.floor, vsync: r.move.vsync, framesOver25: gaps.filter((d) => d > 25).length, frames: gaps.length, over25: lateOf(r) };
  }
  if (only.includes('C')) {
    out.C1 = await scenario(page, 'wheel 2.5 s, 30 ms held in every third frame', 'await mc.scroll(2500, true);');
    out.C2 = await scenario(page, 'then a clean wheel 1 s', 'await mc.scroll(1000, false);');
  }
  out.errors = errs.slice(0, 3);
  await ctx.close();
  if (only.includes('D')) {
    const d = await open(noTimer);
    out.D1 = await scenario(d.page, 'no timer: wheel 1 s', 'await mc.scroll(1000, false);');
    out.D2 = await scenario(d.page, 'no timer: wheel 1.5 s, 30 ms held in every third frame', 'await mc.scroll(1500, true);');
    out.errorsD = d.errs.slice(0, 3);
    await d.ctx.close();
  }
  console.log(JSON.stringify(out, null, 1));
} finally { await B.close(); }
