// probe-hint2.mjs — integrator's probe: which way of laying the "Drag to slide" pill keeps its edge pixels still at
// rest (see probe-hint.mjs)? Pictures 300 ms apart for 6 s after a held sweep, per variant of the pill's style.
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
import * as M from '../../tools/gate-measures.mjs';
const VARIANTS = {
  'as built': {},
  'whole px width': { width: '100px', boxSizing: 'border-box', textAlign: 'center' },
  'will-change': { willChange: 'transform' },
  'whole px + will-change': { width: '100px', boxSizing: 'border-box', textAlign: 'center', willChange: 'transform' },
};
const B = await openBrowser();
try {
  for (const [name, css] of Object.entries(VARIANTS)) {
    const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html#k=3333'), viewportOf('desktop'));
    await P.F.evaluate((css) => { Object.assign(document.getElementById('pat-hint').style, css); }, css);
    const cards = await G.readCards(P), j = G.sliderIndex(cards[0], 'tw'), loc = G.sliderLoc(P, cards, 0, 'tw');
    await G.holdDown(P, loc);
    for (let s = 1; s <= 12; s++) await G.stepTo(P, 0, j, Number((0.1 + 0.002 * s).toFixed(3)));
    await G.letGo(P, loc); await G.park(P);
    await P.page.waitForTimeout(450);
    const geo = await G.panesOf(P);
    let prev = await G.capture(P, geo), total = 0;
    const series = [];
    for (let k = 0; k < 20; k++) {
      await P.page.waitForTimeout(300);
      const c = await G.capture(P, geo);
      const n = Math.round(M.changedShare(prev.pat, c.pat, 1) * c.pat.width * c.pat.height) + Math.round(M.changedShare(prev.surf, c.surf, 1) * c.surf.width * c.surf.height);
      series.push(n); total += n; prev = c;
    }
    const hint = await P.F.evaluate(() => { const r = document.getElementById('pat-hint').getBoundingClientRect(); return [r.left, r.width].map((x) => +x.toFixed(3)); });
    console.log(`${name.padEnd(24)} changed px between pictures 300 ms apart at rest: ${series.join(' ')} (sum ${total}); pill left, width ${hint}`);
    await P.ctx.close();
  }
} finally { await B.close(); }
