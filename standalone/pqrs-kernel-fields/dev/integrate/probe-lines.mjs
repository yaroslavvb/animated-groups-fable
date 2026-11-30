// probe-lines.mjs — integrator's probe of the gate's lines FAIL: the box ticked and unticked as the gate does it
// (a click on its label, the mouse parked), the panes captured as the gate does (CDP, device px), and each canvas of
// the Pattern pane read in the page in the task of a redraw, with the view and the camera.
//   node dev/integrate/probe-lines.mjs [desktop|phone] [hash]
import fs from 'node:fs';
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
import * as M from '../../tools/gate-measures.mjs';
const vpName = process.argv[2] || 'desktop', hash = process.argv[3] || '';
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/integrate/probe-lines';
fs.mkdirSync(OUT, { recursive: true });
const B = await openBrowser();
try {
  const vp = viewportOf(vpName);
  const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html' + hash), vp);
  const snap = (name) => P.F.evaluate((name) => {
    const g = window.__pqrs.glue, wrap = document.getElementById('pat-wrap'), out = {};
    for (const cv of wrap.querySelectorAll('canvas')) {
      const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(cv, 0, 0);
      out[cv.id || cv.className] = { w: cv.width, h: cv.height, cw: cv.clientWidth, ch: cv.clientHeight, left: cv.offsetLeft, top: cv.offsetTop, style: cv.style.cssText, px: x.getImageData(0, 0, c.width, c.height).data };
    }
    const f = g.frame;
    (window.__s || (window.__s = {}))[name] = { out, V: f && Array.from(f.V), frames: g.frames, cam: g.camera && { cx: g.camera.cx, cy: g.camera.cy, R: g.camera.R, W: g.camera.W, H: g.camera.H } };
    return { frames: g.frames, view: Array.from(window.__pqrs.glue.pattern.getView().V).map((v) => +v.toFixed(6)), cam: window.__s[name].cam, sizes: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [v.w, v.h, v.cw, v.ch, v.left, v.top]])) };
  }, name);
  const diff = (a, b) => P.F.evaluate(([a, b]) => {
    const A = window.__s[a].out, Bq = window.__s[b].out, r = {};
    for (const k of Object.keys(A)) { const p = A[k].px, q = Bq[k] && Bq[k].px; if (!q || p.length !== q.length) { r[k] = 'size'; continue; } let n = 0, mx = 0; for (let i = 0; i < p.length; i++) { const d = Math.abs(p[i] - q[i]); if (d > 1) n++; if (d > mx) mx = d; } r[k] = { over1: n, max: mx }; }
    return r;
  }, [a, b]);
  const shot = async (name) => { const geo = await G.bringPanes(P); const cap = await G.capture(P, geo, { scale: 'device' }); fs.writeFileSync(`${OUT}/${vpName}-${name}.png`, cap.png); return { geo, cap }; };
  const box = P.F.locator('#kf-lines').first(), label = P.F.locator('label:has(#kf-lines)').first();
  const press = async () => { await label.scrollIntoViewIfNeeded(); await label.click(); await G.park(P); await P.page.waitForTimeout(700); };
  const a = await shot('0-off'); console.log('A', JSON.stringify(await snap('A')));
  await press();
  const b = await shot('1-on'); console.log('B', JSON.stringify(await snap('B')), 'checked', await box.isChecked());
  await press();
  const c = await shot('2-off'); console.log('C', JSON.stringify(await snap('C')), 'checked', await box.isChecked());
  const disc = G.patRegion(a.geo, a.cap);
  console.log('capture A vs C: inside the disc > 1:', (100 * M.changedShare(a.cap.pat, c.cap.pat, 1, disc)).toFixed(3), '% max', M.maxDiff(a.cap.pat, c.cap.pat, disc), '| whole pat > 1', (100 * M.changedShare(a.cap.pat, c.cap.pat, 1)).toFixed(3), '%');
  console.log('canvases A vs C:', JSON.stringify(await diff('A', 'C')));
  console.log('geo A', JSON.stringify(a.geo.box), 'geo C', JSON.stringify(c.geo.box), 'scroll', JSON.stringify(a.geo.scroll), JSON.stringify(c.geo.scroll));
  await P.ctx.close();
} finally { await B.close(); }
