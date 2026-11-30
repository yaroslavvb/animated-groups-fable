// probe-dpr.mjs — integrator's probe: does the gate's 'device' capture (CDP Page.captureScreenshot with clip.scale)
// change the page's devicePixelRatio under it (through the pool's chromium.connect)?
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
const B = await openBrowser();
try {
  for (const vpName of ['desktop', 'phone']) {
    const vp = viewportOf(vpName);
    const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html'), vp);
    const dpr = () => P.F.evaluate(() => ({ dpr: window.devicePixelRatio, field: document.querySelector('#pat-wrap canvas.kf-field').width, css: document.querySelector('#pat-wrap canvas.kf-field').clientWidth }));
    const log = [['open', await dpr()]];
    let geo = await G.bringPanes(P);
    await G.capture(P, geo, { scale: 'css' }); log.push(['after a css capture', await dpr()]);
    geo = await G.bringPanes(P);
    await G.capture(P, geo, { scale: 'device' }); log.push(['after a device capture', await dpr()]);
    await P.page.waitForTimeout(400); log.push(['400 ms later', await dpr()]);
    await P.F.evaluate(() => window.__pqrs.glue.redraw()); await P.page.waitForTimeout(100); log.push(['after a redraw', await dpr()]);
    await G.capture(P, geo, { scale: 'device' }); log.push(['after a 2nd device capture', await dpr()]);
    console.log(vpName, 'dsfInClip', P.dsfInClip, JSON.stringify(log));
    await P.ctx.close();
  }
} finally { await B.close(); }
