// gl-switch.mjs — what a program's first use costs the page (src/sym/gl/pattern-gl.js, change 10): each pattern's own
// program is built in the background and switched in only while the hand rests (takeSpec), its first two frames drawn
// then, into both kinds of target, where ANGLE makes the card's pipelines. For each signature, in a fresh page (a plane
// pattern first, then the signature chosen, as a visitor would):
//   - every frame of the page is recorded (requestAnimationFrame's clock), and every frame the renderer draws;
//   - when the program was switched in, whether a moving frame was drawn in the 140 ms before it, the JavaScript time
//     of the switch's two frames, and the longest frame interval ending from 50 ms before it to 800 ms after it;
//   - longGaps: every frame interval over 25 ms from the choice to the first gesture, and longTasks: the main thread's
//     long tasks (none while the frames stall: the stall is the card's, not JavaScript's);
//   - warms: every first frame into the small target drawn at rest (the switch's, and since Sat 28 Nov 2026 those of
//     the programs without one of their own: warmSmall), each with the same three facts;
//   - then two gestures (a wheel scroll of 0.8 s each, a rest between): the longest interval among the first 12 frames
//     of each, and over the whole gesture (a program's first moving frame below full resolution would fall in the
//     first gesture, were it not drawn at rest before);
//   - the at-rest frame interval (the display's), for scale.
// The page's pattern pane is driven as the other checks drive it (a wheel on its canvas); the renderer's render is
// wrapped to log its frames (moving or not, warm or not).
// Options:
//   --salt 1        every program's source carries a number no shader cache has seen (window.__pglSalt, a new one per
//                   page): Chrome's and macOS's Metal shader caches both miss, as on a first visit
//   --noparallel 1  KHR_parallel_shader_compile hidden (getExtension answers null): no program per pattern, the full
//                   one draws from the first frame; the first gesture still makes the small target's pipeline
//   --gesture 1     a scroll starts the moment the signature is chosen and runs 3 s (before the program is built): the
//                   switch must come after it, at rest
//   --sync 1        also the card's time to finish the switch's two frames (a pixel read back right after them, so
//                   this run's frame intervals are not the page's own) and that of an ordinary frame at rest
//   node tools/gl-switch.mjs --root . --page dist/index.html [--sigs '*2334,*237'] [--salt 1] [--noparallel 1]
//        [--gesture 1] [--sync 1] [--json out.json]          WHERE=mini ... in the mini's Chrome
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const sigs = (opt.sigs || '*2334,*237,3333,o2,***,oo').split(',');
const B = await openBrowser({ root: path.resolve(opt.root), where: process.env.WHERE || 'local' });
const noParallel = "(() => { const g = WebGL2RenderingContext.prototype.getExtension; WebGL2RenderingContext.prototype.getExtension = function (n) { return n === 'KHR_parallel_shader_compile' ? null : g.call(this, n); }; })()";
const salt = 'window.__pglSalt = 100000 + Math.floor(Math.random() * 800000);';
const rows = [];
try {
  for (const sig of sigs) {
    const ctx = await B.browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    if (opt.noparallel === '1') await ctx.addInitScript(noParallel);
    if (opt.salt === '1') await ctx.addInitScript(salt);
    // the main thread's long tasks (over 50 ms) from the start: a long frame interval with none is the card's, not JavaScript's
    await ctx.addInitScript("window.__longTasks = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__longTasks.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}");
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
    await page.goto(B.url(opt.page) + '#sym&k=%2A632', { waitUntil: 'load' });
    await page.waitForTimeout(1000);
    const r = await page.evaluate(async ({ sig, gesture, sync }) => {
      const T = window.__surfaces.tabs.sym, P = T.pattern;
      const wait = (ms) => new Promise((f) => setTimeout(f, ms));
      const g = document.querySelector('canvas.pat-gl'), R = g && g.__pgl;
      if (!R) return { error: 'no renderer' };
      const c = g.getContext('webgl2');
      const rec = { ts: [], calls: [], on: true };
      const loop = (t) => { rec.ts.push(t); if (rec.on) requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
      await wait(300);
      // every frame the renderer draws (takeSpec calls the same object's render)
      const orig = R.render;
      let syncMs = null;
      R.render = function (f) {
        const t0 = performance.now();
        const out = orig.call(this, f);
        const t1 = performance.now();
        rec.calls.push({ t0, t1, i: !!f.interactive, w: !!f.warm });
        if (sync && rec.calls.length >= 2 && rec.calls[rec.calls.length - 2].w && !f.interactive && syncMs === null) {
          const px = new Uint8Array(4);
          c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px);
          syncMs = performance.now() - rec.calls[rec.calls.length - 2].t0;
        }
        return out;
      };
      const el = document.getElementById('pattern'), box = el.getBoundingClientRect();
      const scroll = (ms) => new Promise((resolve) => {
        const x = box.left + box.width / 2, y = box.top + box.height / 2, t0 = performance.now();
        let n = 0;
        const send = () => {
          const k = (performance.now() - t0) / ms;
          if (k >= 1) { resolve({ t0, t1: performance.now() }); return; }
          el.dispatchEvent(new WheelEvent('wheel', { deltaX: n % 3 === 0 ? 2 : 1, deltaY: k < 0.5 ? 4 : -4, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
          n++;
          setTimeout(send, 6);
        };
        send();
      });
      const tGo = performance.now();
      T.go(sig);
      const early = gesture ? await scroll(3000) : null;
      // the switch (where the pattern has a program of its own): wait for it, up to 6 s (a build without info(): 1.5 s)
      const infoOf = () => (R.info ? R.info() : { spec: null, move: null });
      for (let i = 0; i < 60 && infoOf().spec && !infoOf().spec.on; i++) await wait(100);
      await wait(R.info ? 1000 : 1500);
      const info0 = infoOf();
      const g1 = await scroll(800); await wait(700);
      const g2 = await scroll(800); await wait(700);
      rec.on = false;
      // an ordinary frame at rest, finished (for scale): five, the middle one
      R.render = orig;
      let normalSync = null;
      if (sync) {
        const px = new Uint8Array(4), w = [];
        for (let i = 0; i < 5; i++) { c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); const t0 = performance.now(); R.rerender(); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); w.push(performance.now() - t0); await wait(50); }
        w.sort((a, b) => a - b);
        normalSync = w[2];
      }
      const gaps = []; for (let i = 1; i < rec.ts.length; i++) gaps.push({ t: rec.ts[i], dt: rec.ts[i] - rec.ts[i - 1] });
      const restGaps = gaps.filter((x) => x.t < tGo).map((x) => x.dt).sort((a, b) => a - b);
      const vsync = restGaps.length ? restGaps[restGaps.length >> 1] : null;
      const maxIn = (a, b) => gaps.filter((x) => x.t > a && x.t <= b).reduce((m, x) => Math.max(m, x.dt), 0);
      const firstMoving = (from, to) => rec.calls.find((x) => x.i && !x.w && x.t0 >= from && x.t0 <= to);
      const gest = (G) => {
        const f = firstMoving(G.t0, G.t1 + 200);
        if (!f) return null;
        const after = gaps.filter((x) => x.t > f.t0);
        const first12 = after.slice(0, 12).map((x) => x.dt);
        const lastMoving = rec.calls.filter((x) => x.i && !x.w && x.t0 <= G.t1 + 400).pop();
        const during = gaps.filter((x) => x.t > f.t0 && x.t <= lastMoving.t1 + 20).map((x) => x.dt);
        return { first12Max: +Math.max(...first12).toFixed(1), max: +Math.max(...during).toFixed(1), over25: during.filter((d) => d > 25).length, frames: during.length };
      };
      const sw = info0.spec && info0.spec.switched;
      const movingBefore = sw ? rec.calls.some((x) => x.i && !x.w && x.t0 > sw.at - 140 && x.t0 < sw.at) : null;
      // every first frame into the small target drawn at rest (the switch's, and warmSmall's for the other programs):
      // ms after the signature was chosen, whether a moving frame came in the 140 ms before it, the longest interval
      // ending within 800 ms after it (a stall the card takes for it can end that late; longGaps below lists them all)
      const warms = rec.calls.filter((x) => x.w).map((x) => ({ afterGo: +(x.t0 - tGo).toFixed(0), movingBefore: rec.calls.some((y) => y.i && !y.w && y.t0 > x.t0 - 140 && y.t0 < x.t0), maxGapAfter: +maxIn(x.t0, x.t0 + 800).toFixed(1) }));
      const out = {
        spec: info0.spec ? info0.spec.defs.join('+') : null,
        switchedAfterGo: sw ? +(sw.at - tGo).toFixed(0) : null,
        switchJs: sw ? +sw.js.toFixed(2) : null,
        movingFrameWithin140msBefore: movingBefore,
        maxGapAroundSwitch: sw ? +maxIn(sw.at - 50, sw.at + 800).toFixed(1) : null,
        vsync: vsync && +vsync.toFixed(2),
        firstFrameAfterGo: +maxIn(tGo, tGo + 400).toFixed(1),
        // while the pattern's own program is built in the background, at rest: from 250 ms after the choice (its first
        // frames are drawn) to just before the switch (does the background build hold up the page's frames?)
        maxGapWhileBuilding: sw && sw.at - tGo > 300 ? +maxIn(tGo + 250, sw.at - 5).toFixed(1) : null,
        warms,
        gesture1: gest(g1), gesture2: gest(g2),
        syncSwitch: syncMs === null ? null : +syncMs.toFixed(2), syncNormalFrame: normalSync === null ? null : +normalSync.toFixed(2),
        move: info0.move,
      };
      if (early) {
        const lastMoving = rec.calls.filter((x) => x.i && !x.w && x.t0 <= early.t1 + 400).pop();
        const span = gaps.filter((x) => x.t > tGo + 400 && x.t <= (lastMoving ? lastMoving.t1 : early.t1));
        const during = span.map((x) => x.dt);
        const firstMove = rec.calls.find((x) => x.i && !x.w && x.t0 >= tGo);
        out.earlyGesture = {
          firstMovingAfterGo: firstMove ? +(firstMove.t0 - tGo).toFixed(0) : null,
          lastMovingAfterGo: lastMoving ? +(lastMoving.t0 - tGo).toFixed(0) : null,
          switchAfterItsEnd: sw && lastMoving ? sw.at > lastMoving.t1 : null,
          max: during.length ? +Math.max(...during).toFixed(1) : null, over25: during.filter((d) => d > 25).length, frames: during.length,
          // the intervals over 25 ms anywhere from the choice to the gesture's end: [ms after the choice it ended, its length]
          long: gaps.filter((x) => x.t > tGo && x.t <= (lastMoving ? lastMoving.t1 : early.t1) && x.dt > 25).map((x) => [+(x.t - tGo).toFixed(0), +x.dt.toFixed(1)]),
        };
      }
      // the main thread's long tasks from 100 ms before the choice on: [ms after the choice it began, its length]
      out.longTasks = (window.__longTasks || []).filter((e) => e[0] > tGo - 100).map((e) => [+(e[0] - tGo).toFixed(0), +e[1].toFixed(0)]);
      // every interval over 25 ms from the choice to the first gesture: [ms after the choice it ended, its length]
      out.longGaps = gaps.filter((x) => x.t > tGo && x.t < g1.t0 && x.dt > 25).map((x) => [+(x.t - tGo).toFixed(0), +x.dt.toFixed(1)]);
      return out;
    }, { sig, gesture: opt.gesture === '1', sync: opt.sync === '1' });
    rows.push({ sig, ...r, errors: errs.slice(0, 3) });
    console.log(JSON.stringify({ sig, ...r, move: undefined, errors: errs.slice(0, 3) }));
    await ctx.close();
  }
  if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(rows, null, 1));
} finally { await B.close(); }
