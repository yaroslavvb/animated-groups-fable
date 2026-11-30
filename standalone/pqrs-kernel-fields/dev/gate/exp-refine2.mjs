// exp-refine2.mjs — multi-level refinement through the page's hook (window.__pqrs.set), finer than the slider's step.
import { openBrowser } from '../../tools/browser.mjs';
import { viewportOf } from '../../tools/pagekit.mjs';
import { openPage, panesOf, capture, readCards, frames } from '../../tools/gate-page.mjs';
import { dist, regionOf } from '../../tools/gate-measures.mjs';
const [sig = '3333', vpName = 'desktop', list = '0:0.005,-0.5:-0.495,0.245:0.25,-0.005:0'] = process.argv.slice(2);
const B = await openBrowser();
try {
  const P = await openPage(B, B.url(`standalone/pqrs-pillows/site/index.html#k=${sig}`), viewportOf(vpName));
  const cards = await readCards(P), key = cards.find((c) => c.active).key;
  const geo = await panesOf(P);
  const set = async (v) => { await P.F.evaluate(([k, t]) => window.__pqrs.set({ tw: t }, { key: k, dragging: true }), [key, v]); await frames(P, 30); return capture(P, geo); };
  for (const pair of list.split(',')) {
    let [a, b] = pair.split(':').map(Number);
    const base = await set(a), discP = regionOf(base.pat.width, base.pat.height, 0.85 * 2 * geo.patDisc.r / Math.min(base.pat.width, base.pat.height), [geo.patDisc.cx - geo.pat.x, geo.patDisc.cy - geo.pat.y]);
    for (const pane of ['pat', 'surf']) {
      let lo = a, hi = b, line = [];
      for (let level = 0; level <= 3; level++) {
        const parts = [];
        let prev = await set(lo);
        for (let j = 1; j <= 5; j++) { const v = lo + ((hi - lo) * j) / 5; const c = await set(v); parts.push(dist(prev[pane], c[pane], pane === 'pat' ? discP : null)); prev = c; }
        const top = parts.indexOf(Math.max(...parts)), w = (hi - lo) / 5;
        line.push(`[${lo.toFixed(6)},${hi.toFixed(6)}] parts ${parts.map((x) => x.toFixed(2)).join(' ')}`);
        lo = lo + w * top; hi = lo + w;
      }
      console.log(`${pane} ${a}->${b}:\n   ` + line.join('\n   '));
    }
  }
  await P.ctx.close();
} finally { await B.close(); }
