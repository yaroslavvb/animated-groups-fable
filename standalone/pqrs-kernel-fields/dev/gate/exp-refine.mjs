// exp-refine.mjs — the flagged steps of a Twist sweep redone in sub-steps of the slider's own step (0.001).
//   node dev/gate/exp-refine.mjs [sig] [viewport] v1,v2,...   (each v: the END of a 0.005 step)
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import { openPage, panesOf, capture, readCards, sliderLoc, holdDown, setHeld, letGo, park, frames } from '../../tools/gate-page.mjs';
import { dist, regionOf, refineVerdict } from '../../tools/gate-measures.mjs';
const [sig = '3333', vpName = 'desktop', list = '-0.495,0,0.005,0.5,0.25'] = process.argv.slice(2);
const B = await openBrowser();
try {
  const P = await openPage(B, B.url(`standalone/pqrs-pillows/site/index.html#k=${sig}`), viewportOf(vpName));
  const cards = await readCards(P), k = cards.findIndex((c) => c.active);
  const loc = sliderLoc(P, cards, k, 'tw');
  await holdDown(P, loc);
  const geo = await panesOf(P);
  for (const end of list.split(',').map(Number)) {
    const start = Number((end - 0.005).toFixed(3));
    await setHeld(P, loc, start); await frames(P, 250);
    const a = await capture(P, geo);
    const discP = regionOf(a.pat.width, a.pat.height, 0.85 * 2 * geo.patDisc.r / Math.min(a.pat.width, a.pat.height), [geo.patDisc.cx - geo.pat.x, geo.patDisc.cy - geo.pat.y]);
    let prev = a; const pp = [], ps = [];
    for (let j = 1; j <= 5; j++) {
      await setHeld(P, loc, Number((start + 0.001 * j).toFixed(3))); await frames(P, 30);
      const c = await capture(P, geo);
      pp.push(dist(prev.pat, c.pat, discP)); ps.push(dist(prev.surf, c.surf)); prev = c;
    }
    const wp = dist(a.pat, prev.pat, discP), ws = dist(a.surf, prev.surf);
    const vp = refineVerdict(wp, pp), vs = refineVerdict(ws, ps);
    console.log(`${start} -> ${end}: pattern whole ${wp.toFixed(2)} parts ${pp.map((x) => x.toFixed(2)).join(' ')} -> ${vp.verdict} (${vp.share.toFixed(2)}); surface whole ${ws.toFixed(2)} parts ${ps.map((x) => x.toFixed(2)).join(' ')} -> ${vs.verdict} (${vs.share.toFixed(2)})`);
  }
  await letGo(P, loc); await park(P);
  await P.ctx.close();
} finally { await B.close(); }
