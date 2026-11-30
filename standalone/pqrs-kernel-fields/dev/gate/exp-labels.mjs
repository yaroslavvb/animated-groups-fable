// exp-labels.mjs — does the Pattern pane show pills or a fixed legend, per preset?
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
const B = await openBrowser();
try {
  const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html'), viewportOf('desktop'));
  for (const sig of ['3333', '2345', '2223', '2222', '4444']) {
    await G.pressChip(P, sig);
    const r = await P.F.evaluate(() => ({ pills: document.querySelectorAll('#pat-wrap .kf-pill').length, legend: !!document.querySelector('#pat-wrap .kf-legend'), legendText: (document.querySelector('#pat-wrap .kf-legend') || {}).textContent || '' }));
    console.log(sig, JSON.stringify(r));
  }
  await P.ctx.close();
} finally { await B.close(); }
