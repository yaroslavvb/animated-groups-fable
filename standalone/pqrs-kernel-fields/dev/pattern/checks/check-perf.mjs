// check-perf.mjs — what a frame of the Pattern pane costs with the field under it, 1280x900 at scale 2 (the pane is
// 444 css px, 888 x 888 device px), on the mini's GPU (Apple M4) unless PQRS_BROWSER says otherwise.
//   gpu     a frame made to finish: pattern.draw() (field + overlay) and a one-pixel read of each canvas, 60 times
//           after 20 warm (best and median of 4 batches of 15), ms a frame; also the field alone and the overlay alone
//   pan     the pane's own trace (startTrace/stopTrace) over 3 s of its debug pan (stepAuto at every animation frame):
//           frame interval p50/p95, drops at 60 Hz, script ms p50/p95 of a draw (the field's call included)
//   slider  a slider frame's script time: glue.show(next state) for 120 Twist steps (each a new state: the field's
//           data made anew, the overlay's model, the pane's set and draw), p50/p95/max ms
//   node dev/pattern/checks/check-perf.mjs [--sigs 3333,2345,2222,2223,9999] [--lines 0|1]
import fs from 'node:fs';
import { openBrowser, gpuInfo } from '../../../tools/browser.mjs';
import { viewportOf, newPage, settle } from '../../../tools/pagekit.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SIGS = arg('--sigs', '3333,2345,2222,2223,9999').split(','), LINES = arg('--lines', '0'), S = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/pattern';
const B = await openBrowser();
const out = { where: B.where, rows: [] };
try {
  const { page, errors } = await newPage(B.browser, viewportOf('desktop'));
  for (const sig of SIGS) {
    await page.goto(B.url(`standalone/pqrs-kernel-fields/dev/pattern/index.html?sig=${sig}&lines=${LINES}&preserve=0`));
    await page.waitForFunction(() => window.__pat && window.__pat.frames() > 0, null, { timeout: 30000 });
    if (!out.gpu) out.gpu = await gpuInfo(page).catch(() => null);
    await settle(page, 300);
    const r = await page.evaluate(async () => {
      const P = window.__pat, glue = P.glue, pat = glue.pattern, fc = glue.fieldCanvas, ov = document.querySelector('#pat-wrap canvas.pat-gl');
      const g1 = fc.getContext('webgl2'), g2 = ov && ov.style.display !== 'none' ? ov.getContext('webgl2') : null, px = new Uint8Array(4);
      const finish = () => { g1.readPixels(0, 0, 1, 1, g1.RGBA, g1.UNSIGNED_BYTE, px); if (g2) g2.readPixels(0, 0, 1, 1, g2.RGBA, g2.UNSIGNED_BYTE, px); };
      const batch = (fn, n) => { const t0 = performance.now(); for (let i = 0; i < n; i++) { fn(); finish(); } return (performance.now() - t0) / n; };
      const time = (fn) => { batch(fn, 20); const b = [0, 1, 2, 3].map(() => batch(fn, 15)).sort((x, y) => x - y); return { best: +b[0].toFixed(2), median: +b[2].toFixed(2) }; };
      const cam = glue.camera;
      const gpu = { both: time(() => pat.draw()), field: time(() => glue.layer.draw(glue.fd, glue.look, cam)), overlayOnly: null };
      // the pane's debug pan for 3 s, traced
      pat.startTrace({ maxFrames: 400 });
      await new Promise((done) => {
        let last = 0;
        const t0 = performance.now();
        const step = (ts) => {
          if (last) pat.stepAuto(ts - last, { speed: 0.6, angle: 0.4, useScale: false, frameTs: ts });
          last = ts;
          if (performance.now() - t0 < 3000) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
      });
      const tr = pat.stopTrace();
      const pan = { frames: tr.summary.count, hz: tr.summary.hz, dtP50: tr.summary.medDt, dtP95: tr.summary.p95Dt, dtMax: tr.summary.maxDt, jsP50: tr.summary.jsP50, jsP95: tr.summary.jsP95, jsMax: tr.summary.jsMax, gpuP50: tr.summary.gpuP50 };
      // slider frames: a sweep of the cut's Twist, each step drawn at once (glue.show through the dev page's door)
      const st = P.state(), ms = [];
      for (let k = 0; k < 120; k++) {
        const t0 = performance.now();
        P.set({ tw: Math.max(-0.5, Math.min(0.5, -0.3 + 0.005 * k)) });
        ms.push(performance.now() - t0);
      }
      ms.sort((a, b) => a - b);
      const slider = { p50: +ms[60].toFixed(2), p95: +ms[114].toFixed(2), max: +ms[119].toFixed(2) };
      return { gpu, pan, slider, fd: glue.fd.stats, canvas: [fc.width, fc.height], overlay: ov ? [ov.width, ov.height] : null };
    });
    out.rows.push({ sig, lines: LINES, ...r });
    console.log(`${sig} lines ${LINES}: frame to finish (field + overlay) best ${r.gpu.both.best} med ${r.gpu.both.median} ms; field alone ${r.gpu.field.best}/${r.gpu.field.median}; `
      + `pan: ${r.pan.frames} frames, ${r.pan.hz} Hz, dt p95 ${r.pan.dtP95} max ${r.pan.dtMax}, script p50 ${r.pan.jsP50} p95 ${r.pan.jsP95}; slider frame script p50 ${r.slider.p50} p95 ${r.slider.p95} max ${r.slider.max} ms; atoms ${r.fd && r.fd.atoms}`);
  }
  console.log('gpu', JSON.stringify(out.gpu), 'errors', errors.length ? errors : 'none');
} finally { await B.close(); }
fs.writeFileSync(`${S}/perf-${out.where}${LINES === '1' ? '-lines' : ''}.json`, JSON.stringify(out, null, 1));
