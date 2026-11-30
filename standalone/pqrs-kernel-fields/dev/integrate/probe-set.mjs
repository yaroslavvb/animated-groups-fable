// probe-set.mjs — integrator's probe: a programmatic input (value + input + change, as shot.mjs "set") on another
// card's Twist slider: does the page take it as a move?
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf, setRange } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
const B = await openBrowser();
try {
  const P = await G.openPage(B, B.url('standalone/pqrs-kernel-fields/site/index.html#k=3333'), viewportOf('desktop'));
  const cards = () => P.F.evaluate(() => window.__pqrs.cards().map((c) => `${c.key}${c.active ? '*' : ' '} L ${c.L.toFixed(3)} tw ${c.tw.toFixed(3)} lRange ${c.lRange && c.lRange.join('..')}${c.off ? ' OFF' : ''}`).join(' | ') + ' stop ' + window.__pqrs.state().stop);
  console.log('open  ', await cards());
  const sel = (i) => `#cards .pq-card >> nth=${i} >> input[type="range"] >> nth=1`;
  console.log('value read', await P.F.locator(sel(0)).first().evaluate((e) => [e.value, e.min, e.max, e.closest('.pq-card').dataset.key]));
  await setRange(P.page, sel(0), 0.23); await P.page.waitForTimeout(300); console.log('card1 ', await cards());
  console.log('card2 el', await P.F.locator(sel(1)).first().evaluate((e) => [e.value, e.min, e.max, e.closest('.pq-card').dataset.key, e.getAttribute('aria-label')]));
  await setRange(P.page, sel(1), 0.18); await P.page.waitForTimeout(300); console.log('card2 ', await cards());
  await setRange(P.page, sel(1), 0.181); await P.page.waitForTimeout(300); console.log('card2b', await cards());
  console.log('errors', P.errors);
  await P.ctx.close();
} finally { await B.close(); }
