// which-class.mjs — at the page's default state of 23i (shown as 23∞) and 237 (page modules at 80d2ecee, through the
// study's tools/audit-today.mjs pageWeave, read only; canvas 524.328125 x 504 css px as audit-today), count for each
// drawn class how many of its drawn lines pass through a cone point, by the cone point's order. A point of the
// hyperboloid lies on the line of unit normal n iff n0 x0 + n1 x1 - n2 x2 = 0.
// Run: node which-class.mjs
import path from 'node:path';
// (copy in orbifold-weaves-in-depth/research: the study's tools and the page's modules of the repo this file sits in; were fixed paths)
const T = await import(path.resolve(import.meta.dirname, '../../tools/audit-today.mjs'));
const { decode } = await import(path.resolve(import.meta.dirname, '../../../fenchel-nielsen/src/model.js'));
const disc = T.discOf(524.328125, 504);
const side = (n, x) => n[0] * x[0] + n[1] * x[1] - n[2] * x[2];
for (const a of ['k=23i', 'k=237']) {
  const m = decode(a);
  const P = T.pageWeave(m, disc);
  const orders = m.st.orders;
  const zmax = Math.cosh(P.R);
  const cones = P.raw.cones.filter((c) => c.p[2] <= zmax).map((c) => ({ p: c.p, order: orders ? orders[c.f] : 2 }));
  console.log('\n' + a, 'loose', P.loose, 'cone points in the window by order',
    JSON.stringify(cones.reduce((h, c) => ((h[c.order] = (h[c.order] || 0) + 1), h), {})));
  for (const c of P.shown) {
    const byOrder = {};
    const perCone = new Map();
    for (const l of c.lines) for (const [ci, q] of cones.entries()) if (Math.abs(side(l.n, q.p)) < 1e-9) {
      byOrder[q.order] = (byOrder[q.order] || 0) + 1;
      perCone.set(ci, (perCone.get(ci) || 0) + 1);
    }
    const linesPerConeHist = {};
    for (const [ci, n] of perCone) { const o = cones[ci].order; const key = 'order ' + o + ': ' + n + ' lines'; linesPerConeHist[key] = (linesPerConeHist[key] || 0) + 1; }
    console.log('  class len', c.len.toFixed(5), 'drawn lines', c.drawn, 'line-through-cone incidences by order', JSON.stringify(byOrder),
      'cones hit, by lines of this class through them', JSON.stringify(linesPerConeHist));
  }
}
