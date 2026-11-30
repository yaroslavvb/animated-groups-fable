// probe-dpr2.mjs — integrator's probe: does setting the device metrics on the gate's own CDP session keep the page's
// devicePixelRatio through the gate's captures? (the fix tried for tools/gate-page.mjs openPage)
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
const B = await openBrowser();
try {
  for (const vpName of ['desktop', 'phone']) {
    const vp = viewportOf(vpName);
    const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html'), vp);
    await P.cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: vp.scale, mobile: !!vp.phone });
    const dpr = () => P.F.evaluate(() => ({ dpr: window.devicePixelRatio, field: document.querySelector('#pat-wrap canvas.kf-field').width, iw: innerWidth, ih: innerHeight, touch: navigator.maxTouchPoints }));
    const log = [['open + override', await dpr()]];
    let geo = await G.bringPanes(P);
    const c1 = await G.capture(P, geo, { scale: 'css' }); log.push(['css capture f=' + c1.f.toFixed(2), await dpr()]);
    geo = await G.bringPanes(P);
    const c2 = await G.capture(P, geo, { scale: 'device' }); log.push(['device capture f=' + c2.f.toFixed(2), await dpr()]);
    await P.F.evaluate(() => window.__pqrs.glue.redraw()); await P.page.waitForTimeout(100); log.push(['after a redraw', await dpr()]);
    console.log(vpName, 'dsfInClip', P.dsfInClip, JSON.stringify(log));
    await P.ctx.close();
  }
} finally { await B.close(); }
