// probe-history.mjs — integrator's probe: which layer of the Pattern pane changes when the look (or the lines) goes
// away and comes back? Each of the pane's canvases is read in one task right after a redraw, in the page.
//   node dev/integrate/probe-history.mjs [hash] [--lines]
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
const hash = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '#st=glass&a=2.43';
const lines = process.argv.includes('--lines');
const B = await openBrowser();
try {
  const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html' + hash), viewportOf('desktop'));
  await P.page.waitForTimeout(1500);
  const snap = async (name) => P.F.evaluate((name) => {
    const g = window.__pqrs.glue, wrap = document.getElementById('pat-wrap');
    g.redraw();
    const out = {};
    for (const cv of wrap.querySelectorAll('canvas')) {
      const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(cv, 0, 0);
      out[cv.id || cv.className] = x.getImageData(0, 0, c.width, c.height).data;
    }
    const cam = g.camera, f = g.frame;
    (window.__snaps || (window.__snaps = {}))[name] = { px: out, cam: cam && { ...cam, Vinv: Array.from(cam.Vinv) }, V: f && Array.from(f.V), fd: g.fd && g.fd.key, look: g.look, lines: g.lines };
    return Object.keys(out);
  }, name);
  const cmp = async (a, b) => P.F.evaluate(([a, b]) => {
    const A = window.__snaps[a], Bs = window.__snaps[b], res = {};
    for (const k of Object.keys(A.px)) {
      const p = A.px[k], q = Bs.px[k];
      if (!q || p.length !== q.length) { res[k] = 'size differs'; continue; }
      let n1 = 0, mx = 0, sum = 0;
      for (let i = 0; i < p.length; i++) { const d = Math.abs(p[i] - q[i]); if (d > 1) n1++; if (d > mx) mx = d; sum += d; }
      res[k] = { over1: (100 * n1 / p.length).toFixed(3) + ' %', max: mx, mean: (sum / p.length).toFixed(4) };
    }
    const dV = A.V && Bs.V ? Math.max(...A.V.map((v, i) => Math.abs(v - Bs.V[i]))) : null;
    const dC = A.cam && Bs.cam ? Math.max(...A.cam.Vinv.map((v, i) => Math.abs(v - Bs.cam.Vinv[i])), Math.abs(A.cam.cx - Bs.cam.cx), Math.abs(A.cam.cy - Bs.cam.cy), Math.abs(A.cam.R - Bs.cam.R)) : null;
    return { res, dV, dCam: dC, fdSame: A.fd === Bs.fd, V: A.V, V2: Bs.V, lookA: A.look, lookB: Bs.look };
  }, [a, b]);
  console.log('canvases', await snap('A'));
  await P.page.waitForTimeout(800);
  await snap('A2');
  console.log('A vs A2 (nothing done):', JSON.stringify(await cmp('A', 'A2')));
  if (lines) {
    await P.F.evaluate(() => window.__pqrs.lines(true)); await P.page.waitForTimeout(500);
    await P.F.evaluate(() => window.__pqrs.lines(false)); await P.page.waitForTimeout(800);
  } else {
    await P.F.evaluate(() => window.__pqrs.look({ alpha: 2.42 })); await P.page.waitForTimeout(400);
    await P.F.evaluate(() => window.__pqrs.look({ alpha: 2.43 })); await P.page.waitForTimeout(800);
  }
  await snap('B');
  console.log('A2 vs B (after):', JSON.stringify(await cmp('A2', 'B')));
  console.log('errors', P.errors);
  await P.ctx.close();
} finally { await B.close(); }
