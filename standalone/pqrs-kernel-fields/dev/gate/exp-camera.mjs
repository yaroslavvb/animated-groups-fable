// exp-camera.mjs — what window.__pqrs.camera() and .probe() say, at the desktop and the phone.
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
const B = await openBrowser();
try {
  for (const name of ['desktop', 'phone']) {
    const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html'), viewportOf(name));
    const r = await P.F.evaluate(() => {
      const c = window.__pqrs.camera(), p = window.__pqrs.probe();
      const w = document.querySelector('#pat-wrap'), cv = [...w.querySelectorAll('canvas')].map((e) => ({ cls: e.className, id: e.id, w: e.width, h: e.height, cw: e.clientWidth, ch: e.clientHeight, left: e.offsetLeft, top: e.offsetTop }));
      const s = window.__pqrs.state();
      return { dpr: devicePixelRatio, camera: c && { kind: c.kind, cx: c.cx, cy: c.cy, R: c.R, Vinv: c.Vinv && Array.from(c.Vinv).map((v) => +v.toFixed(4)) }, probe: p && p.map((q) => ({ f: q.f, n: q.n, x: q.x, y: q.y, css: q.css, q: q.q && Array.from(q.q).map((v) => +v.toFixed(4)) })), canvases: cv, wrap: [w.clientWidth, w.clientHeight], kind: s.kind, orders: s.orders };
    });
    console.log(name, JSON.stringify(r));
    await P.ctx.close();
  }
} finally { await B.close(); }
