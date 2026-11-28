// gpu-check.mjs — the graphics card's time per frame for hyperbolic patterns, while a two-finger scroll runs (where the
// card's timer, EXT_disjoint_timer_query_webgl2, is offered), at three sizes of screen.
//   node tools/gpu-check.mjs . dist/index.html '*2334,*237'        WHERE=mini ... for the mini's Chrome
//   SIZES=desk (or desk,large,phone: the default) picks the screens; JSON=out.json also writes the rows there.
// Printed per screen and signature: the card, the canvas, GPU ms while moving (p50, p95, max), at rest (20 frames
// drawn in full, one a frame, after the scroll: p50, p95; and the first frame at rest, which the card often draws at
// the low clock the light moving frames left it at), the page's JavaScript per frame, and the scale the renderer drew
// the moving frames at (its count of moving frames at each step, the budget it kept to, and the full-resolution frame
// it foresaw; an old build has none; since Sat 28 Nov 2026 also the old rule's scale it never goes below on the timer
// alone, the display interval it measured, its steps down by the timer and for late frames, and the late frames).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));      // one headless Chrome: here, or with WHERE=mini in the pool on the mini
const [root, pageRel, sigs] = process.argv.slice(2);
const B = await openBrowser({ root: path.resolve(root), where: process.env.WHERE || 'local' });
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
const SCREENS = { desk: [1280, 800, 2, 'desk 1280x800 @2x'], large: [1920, 1200, 2, 'large 1920x1200 @2x'], phone: [390, 844, 3, 'phone 390x844 @3x'] };
const rows = [];
try {
  for (const key of (process.env.SIZES || 'desk,large,phone').split(',')) {
    const [w, h, dpr, name] = SCREENS[key];
    const ctx = await B.browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    for (const sig of sigs.split(',')) {
      await page.goto(B.url(pageRel) + '#sym&k=' + encodeURIComponent(sig).replace(/\*/g, '%2A'), { waitUntil: 'load' });
      await page.waitForTimeout(800);
      // this build: the program for the pattern is built in the background; a hand arrives after it (up to 3 s more)
      await page.evaluate(async () => { const g = document.querySelector('canvas.pat-gl'), R = g && g.__pgl; for (let i = 0; i < 30 && R && R.info && R.info().spec && !R.info().spec.on; i++) await new Promise((f) => setTimeout(f, 100)); });
      const r = await page.evaluate((ms) => new Promise((resolve) => {
        const P = window.__surfaces.tabs.sym.pattern, el = document.getElementById('pattern'), r = el.getBoundingClientRect();
        const g = document.querySelector('canvas.pat-gl'), c = g && g.getContext('webgl2'), e = c && c.getExtension('WEBGL_debug_renderer_info');
        const R = g && g.__pgl;
        if (R && R.resetHist) R.resetHist();
        const info = { card: e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : null, px: g ? [g.width, g.height] : null, timer: P.gpuTiming(true) };
        const x = r.left + r.width / 2, y = r.top + r.height / 2, t0 = performance.now();
        let n = 0; const moving = [];
        const send = () => {
          const el2 = (performance.now() - t0) / ms;
          if (el2 >= 1) {
            setTimeout(async () => {
              const tail = P.gpuTimes() || [];
              const move = R && R.info ? { ...R.info().move, spec: R.info().spec } : null, js = P.state().perf;
              // at rest: 20 frames drawn in full, one a frame (the pattern redrawn as it rests), timed as the moving ones
              for (let i = 0; i < 20; i++) { P.redraw(); await new Promise((f) => requestAnimationFrame(f)); }
              await new Promise((f) => setTimeout(f, 300));
              const rest = P.gpuTimes() || [];
              P.gpuTiming(false);
              resolve({ ...info, moving, tail, rest, js, move });
            }, 700);
            return;
          }
          el.dispatchEvent(new WheelEvent('wheel', { deltaX: n % 3 === 0 ? 2 : 1, deltaY: el2 < 0.5 ? 4 : -4, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
          n++;
          if (n % 20 === 0) { const s = P.gpuTimes(); if (s) moving.push(...s); }
          setTimeout(send, 6);
        };
        send();
      }), 1800);
      const row = { screen: key, sig, card: (r.card || '').replace(/ANGLE \(|, Unspecified Version\)/g, ''), px: r.px, timer: r.timer, n: r.moving.length,
        p50: r.moving.length ? +pct(r.moving, 0.5).toFixed(2) : null, p95: r.moving.length ? +pct(r.moving, 0.95).toFixed(2) : null, max: r.moving.length ? +Math.max(...r.moving).toFixed(2) : null,
        restN: r.rest.length, restP50: r.rest.length ? +pct(r.rest, 0.5).toFixed(2) : null, restP95: r.rest.length ? +pct(r.rest, 0.95).toFixed(2) : null,
        firstRest: r.tail.length ? +r.tail[r.tail.length - 1].toFixed(2) : null, jsP50: +r.js.p50.toFixed(2), jsMax: +r.js.max.toFixed(2), move: r.move };
      rows.push(row);
      // (Sat 28 Nov 2026: the rule's floor, the display's interval it measured, its steps down by cause and the late
      // frames it counted, where the build has them: src/sym/gl/gl-move-scale.js)
      const mv = r.move, more = mv && mv.floor !== undefined ? ` floor ${mv.floor} vsync ${mv.vsync} steps down timer/late ${mv.drops.timer}/${mv.drops.late} late frames ${mv.late}` : '';
      console.log(name.padEnd(22), sig.padEnd(6), 'card:', row.card.slice(0, 60), '| canvas px', JSON.stringify(r.px), '| timer', r.timer, '| GPU ms while moving: n', row.n, 'p50', row.p50 ?? '-', 'p95', row.p95 ?? '-', 'max', row.max ?? '-', '| at rest (full resolution): n', row.restN, 'p50', row.restP50 ?? '-', 'p95', row.restP95 ?? '-', '(the first frame at rest', row.firstRest ?? '-', ') | JS p50', row.jsP50.toFixed(2), 'max', row.jsMax.toFixed(2), '| moving scale', mv ? `${JSON.stringify(mv.hist)} budget ${mv.budget}${more} full-res foreseen ${mv.full === null ? '-' : mv.full.toFixed(2)}${mv.spec ? ' program ' + (mv.spec.on ? mv.spec.defs.join('+') : mv.spec.ready ? 'built, not yet drawing' : 'not built') : ''}` : '-');
    }
    await ctx.close();
  }
  if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify(rows, null, 1));
} finally { await B.close(); }
