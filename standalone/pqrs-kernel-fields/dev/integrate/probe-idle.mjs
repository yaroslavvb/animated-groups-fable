// probe-idle.mjs — integrator's probe: after each held sweep of a card's slider (as the gate's nojump does them, 20
// steps here) and its let-go, does either pane go on drawing while nothing is done? Counts the Surface renderer's
// frames (R.stats.frames) and the Pattern pane's (glue.frames) over 1.5 s of rest, and the labels' transforms.
//   node dev/integrate/probe-idle.mjs [sig]
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import * as G from '../../tools/gate-page.mjs';
const sig = process.argv[2] || '3333';
const B = await openBrowser();
try {
  const P = await G.openPage(B, B.url(`standalone/pqrs-kernel-fields/site/index.html#k=${sig}`), viewportOf('desktop'));
  const probe = () => P.F.evaluate(() => {
    const p = window.__pqrs, R = p.pane().R;
    return { s: R.stats.frames, p: p.glue.frames, labels: [...document.querySelectorAll('#labels .r3d-label')].map((e) => e.style.transform).join(' '), anim: typeof R.isAnimating === 'function' ? R.isAnimating() : null };
  });
  for (const [i, which] of [[0, 'tw'], [0, 'L'], [1, 'tw'], [1, 'L'], [2, 'tw'], [2, 'L']]) {
    const cards = await G.readCards(P), j = G.sliderIndex(cards[i], which), sl = cards[i].sliders[j];
    const loc = G.sliderLoc(P, cards, i, which);
    await G.holdDown(P, loc);
    for (let s = 0; s <= 20; s++) await G.stepTo(P, i, j, Number((sl.min + (sl.max - sl.min) * s / 20).toFixed(3)));
    await G.letGo(P, loc); await G.park(P);
    await P.page.waitForTimeout(450);
    const a = await probe();
    await P.page.waitForTimeout(1500);
    const b = await probe();
    console.log(`card ${i + 1} ${which} ${sl.min}..${sl.max}: at rest 1.5 s: Surface frames +${b.s - a.s}, Pattern frames +${b.p - a.p}; labels ${a.labels === b.labels ? 'still' : 'MOVED'}${a.anim !== null ? `; animating ${a.anim}/${b.anim}` : ''}`);
    if (a.labels !== b.labels) console.log('   ', a.labels, '\n   ', b.labels);
  }
  console.log('errors', P.errors);
  await P.ctx.close();
} finally { await B.close(); }
