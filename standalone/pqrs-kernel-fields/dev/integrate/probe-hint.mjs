// probe-hint.mjs — integrator's probe: do the pixels at the edge of the Pattern pane's "Drag to slide" pill change
// while nothing is done (after a held sweep of a slider), as the gate's chain saw? Pictures of the panes (the gate's
// capture) every 300 ms for 4.5 s; then the same with the pill centred without a transform, and with it hidden.
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
import * as M from '../../tools/gate-measures.mjs';
const B = await openBrowser();
try {
  for (const mode of ['as built', 'no transform', 'hidden']) {
    const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html#k=3333'), viewportOf('desktop'));
    await P.F.evaluate((mode) => {
      const h = document.getElementById('pat-hint');
      if (mode === 'no transform') { h.style.transform = 'none'; h.style.left = '0'; h.style.right = '0'; h.style.marginLeft = 'auto'; h.style.marginRight = 'auto'; }
      if (mode === 'hidden') h.hidden = true;
    }, mode);
    // a held sweep of card 1's Twist, 12 steps, let go (as the gate does)
    const cards = await G.readCards(P), j = G.sliderIndex(cards[0], 'tw'), loc = G.sliderLoc(P, cards, 0, 'tw');
    await G.holdDown(P, loc);
    for (let s = 1; s <= 12; s++) await G.stepTo(P, 0, j, Number((0.1 + 0.002 * s).toFixed(3)));
    await G.letGo(P, loc); await G.park(P);
    await P.page.waitForTimeout(450);
    const geo = await G.panesOf(P);
    let prev = await G.capture(P, geo);
    const series = [];
    for (let k = 0; k < 15; k++) {
      await P.page.waitForTimeout(300);
      const c = await G.capture(P, geo);
      const n = Math.round(M.changedShare(prev.pat, c.pat, 1) * c.pat.width * c.pat.height) + Math.round(M.changedShare(prev.surf, c.surf, 1) * c.surf.width * c.surf.height);
      series.push(n); prev = c;
    }
    const hint = await P.F.evaluate(() => { const r = document.getElementById('pat-hint').getBoundingClientRect(); return [r.left, r.width].map((x) => +x.toFixed(3)); });
    console.log(`${mode.padEnd(13)} pixels changed (> 1 of 255) between pictures 300 ms apart, at rest: ${series.join(' ')}; the pill's left, width (css px): ${hint}`);
    await P.ctx.close();
  }
} finally { await B.close(); }
