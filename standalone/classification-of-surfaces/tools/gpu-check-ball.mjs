// gpu-check-ball.mjs — (the ball's version of gpu-check.mjs, kept apart when the two were merged, Sat 28 Nov 2026)
// the graphics card's time per frame while a two-finger scroll runs (where the card's timer,
// EXT_disjoint_timer_query_webgl2, is offered), at three sizes of screen: for hyperbolic patterns (gl/pattern-gl.js) and,
// since Fri 27 Nov 2026, for patterns on the ball (gl/sphere-gl.js).
//   node tools/gpu-check-ball.mjs . dist/index.html '*532,5x,x'        WHERE=mini ... for the mini's Chrome
// At rest: a hyperbolic pattern is drawn once more in full when the hand stops (those frames are timed); the ball's card
// draws nothing while nothing moves, so 40 frames are drawn afresh on purpose (pattern.redrawCard()) and timed.
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));      // one headless Chrome: here, or with WHERE=mini in the pool on the mini
const [root, pageRel, sigs] = process.argv.slice(2);
const B = await openBrowser({ root: path.resolve(root), where: process.env.WHERE || 'local' });
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
try {
  for (const [w, h, dpr, name] of [[1280, 800, 2, 'desk 1280x800 @2x'], [1920, 1200, 2, 'large 1920x1200 @2x'], [390, 844, 3, 'phone 390x844 @3x']]) {
    const ctx = await B.browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    for (const sig of sigs.split(',')) {
      await page.goto(B.url(pageRel) + '#sym&k=' + encodeURIComponent(sig).replace(/\*/g, '%2A'), { waitUntil: 'load' });
      await page.waitForTimeout(800);
      const r = await page.evaluate((ms) => new Promise((resolve) => {
        const P = window.__surfaces.tabs.sym.pattern, el = document.getElementById('pattern'), r = el.getBoundingClientRect();
        const ball = !!P.state().sphereGL, si = ball && P.sphereInfo ? P.sphereInfo() : null;
        const g = ball ? document.querySelector('canvas.pat-sph') : document.querySelector('canvas.pat-gl');
        let card = si ? si.card : null;
        if (!ball) { const c = g && g.getContext('webgl2'), e = c && c.getExtension('WEBGL_debug_renderer_info'); card = e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : null; }
        const info = { ball, card, samples: si ? si.samples : null, px: g ? [g.width, g.height] : null, timer: P.gpuTiming(true) };
        const x = r.left + r.width / 2, y = r.top + r.height / 2, t0 = performance.now();
        let n = 0; const moving = [];
        const done = async () => {
          let rest = [];
          if (ball) {
            P.gpuTimes();
            for (let i = 0; i < 40; i++) { P.redrawCard(); await new Promise((f) => requestAnimationFrame(f)); if (i % 10 === 9) rest.push(...(P.gpuTimes() || [])); }
            await new Promise((f) => setTimeout(f, 300)); rest.push(...(P.gpuTimes() || []));
          } else rest = P.gpuTimes() || [];
          P.gpuTiming(false);
          resolve({ ...info, moving, rest, js: P.state().perf });
        };
        const send = () => {
          const el2 = (performance.now() - t0) / ms;
          if (el2 >= 1) { setTimeout(() => { if (ball) { const s = P.gpuTimes(); if (s) moving.push(...s); } done(); }, 700); return; }
          el.dispatchEvent(new WheelEvent('wheel', { deltaX: n % 3 === 0 ? 2 : 1, deltaY: el2 < 0.5 ? 4 : -4, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
          n++;
          if (n % 20 === 0) { const s = P.gpuTimes(); if (s) moving.push(...s); }
          setTimeout(send, 6);
        };
        send();
      }), 1800);
      const f2 = (v) => (v === null || v === undefined ? '-' : v.toFixed(2));
      console.log(name.padEnd(22), sig.padEnd(6), 'card:', (r.card || '').replace(/ANGLE \(|, Unspecified Version\)/g, '').slice(0, 60), r.ball ? `| ball's card, ${r.samples} samples` : '| disc card', '| canvas px', JSON.stringify(r.px), '| timer', r.timer, '| GPU ms while moving: n', r.moving.length, 'p50', f2(pct(r.moving, 0.5)), 'p95', f2(pct(r.moving, 0.95)), 'max', r.moving.length ? Math.max(...r.moving).toFixed(2) : '-', r.ball ? '| at rest, frames drawn afresh: n ' + r.rest.length + ' p50 ' + f2(pct(r.rest, 0.5)) + ' p95 ' + f2(pct(r.rest, 0.95)) : '| at rest (full resolution): ' + (r.rest.length ? r.rest.map((x) => x.toFixed(1)).slice(-3).join(' ') : '-'), '| JS p50', r.js.p50.toFixed(2), 'max', r.js.max.toFixed(2));
    }
    await ctx.close();
  }
} finally { await B.close(); }
