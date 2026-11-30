// exp-clipscale.mjs — the size of a CDP capture for clip.scale 0.5 and 1 at deviceScaleFactor 2.
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
import { decodePng } from '../../tools/gate-measures.mjs';
const B = await openBrowser();
try {
  const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html'), viewportOf('desktop'));
  const geo = await G.bringPanes(P);
  for (const sc of [0.5, 1, 2]) {
    for (const fromSurface of [true, false]) {
      const r = await P.cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, captureBeyondViewport: false, fromSurface, clip: { x: geo.box.x, y: geo.box.y, width: geo.box.w, height: geo.box.h, scale: sc } });
      const img = decodePng(Buffer.from(r.data, 'base64'));
      console.log(`clip.scale ${sc} fromSurface ${fromSurface}: ${img.width} x ${img.height} for a box of ${geo.box.w} x ${geo.box.h} css px`);
    }
  }
  const c = await G.capture(P, geo, { scale: 'device' });
  console.log('G.capture device:', c.img.width, c.img.height, 'f', c.f, 'vp.scale', P.vp.scale);
  await P.ctx.close();
} finally { await B.close(); }
