// canvas.mjs — referee check: do the draft's picture counts depend on the canvas? The same counts at the canvas the
// draft's scratch run used (524.328125 x 504 css px, the tool's --no-browser default) and at the canvas that
// data/facts/today.json read from the built page at 1440 x 900 (798 x 541 css px, the figures' canvas).
//   (a) 3333 at the default: crossings of two drawn lines of one colour, and how many lie on a third drawn line
//   (b) o33 at the waist's Twist -0.1 and 0.1: crossings of the two handle bands of length 2.91 and 3.24
//   (c) the o33 sweep: states with one colour, states with no band
// The study's tools/audit-today.mjs (read only) and the page's modules at 80d2ecee. Prints only. Run: node canvas.mjs
import path from 'node:path';
// (copy in orbifold-weaves-in-depth/research: the study's tools and the page's modules of the repo this file sits in; were fixed paths)
const T = await import(path.resolve(import.meta.dirname, '../../tools/audit-today.mjs'));
const FN = path.resolve(import.meta.dirname, '../../../fenchel-nielsen/src');
const { mdot, mcross } = await import(FN + '/hyp.js');
const { decode } = await import(FN + '/model.js');
const side = (n, v) => n[0] * v[0] + n[1] * v[1] - n[2] * v[2];
function meet(a, b, zmax) {
  if (!(Math.abs(mdot(a, b)) < 1 - 1e-9)) return null;
  const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
  if (!(s > 0)) return null;
  const kk = (q[2] < 0 ? -1 : 1) / Math.sqrt(s), p = [q[0] * kk, q[1] * kk, q[2] * kk];
  return p[2] <= zmax ? p : null;
}
for (const [name, w, h] of [['draft scratch canvas', 524.328125, 504], ['built page canvas (today.json, figures)', 798, 541]]) {
  const disc = T.discOf(w, h);
  // (a)
  const P = T.pageWeave(T.bareModel('3333'), disc), drawn = [];
  for (const c of P.shown) for (const l of c.lines) drawn.push({ n: l.n, k: c.k, colour: c.painted });
  const zmax = Math.cosh(P.R);
  let all = 0, same = 0, onThird = 0;
  const by = {};
  for (let i = 0; i < drawn.length; i++) for (let j = i + 1; j < drawn.length; j++) {
    const p = meet(drawn[i].n, drawn[j].n, zmax);
    if (!p) continue;
    all++;
    if (drawn[i].colour !== drawn[j].colour) continue;
    same++;
    const through = drawn.filter((l) => Math.abs(side(l.n, p)) < 1e-7 * p[2]);
    if (through.length >= 3) { onThird++; const key = through.map((l) => T.colourName(l.colour)).sort().join('+'); by[key] = (by[key] || 0) + 1; }
  }
  console.log(`${name}: Rpx ${disc.Rpx.toFixed(2)}, R ${P.R.toFixed(4)} | 3333: pairwise crossings ${all}, of one colour ${same}, on a third line ${onThird} ${JSON.stringify(by)}`);
  // (b)
  for (const tw of [-0.1, 0.1]) {
    const m = decode(`k=o33&p=aAb.b01&c=2_${tw}_1_o0/3.6_0_0`), Q = T.pageWeave(m, disc);
    const two = Q.shown.filter((c) => Math.abs(c.len - 2.9111) < 2e-3 || Math.abs(c.len - 3.2448) < 2e-3);
    let x = 0;
    if (two.length === 2) for (const a of two[0].lines) for (const b of two[1].lines) if (meet(a.n, b.n, Math.cosh(Q.R))) x++;
    console.log(`   o33 Twist ${tw}: R ${Q.R.toFixed(4)}, the two handle bands ${two.map((c) => c.len.toFixed(4) + ' ' + T.colourName(c.painted)).join(', ')}; their drawn lines cross ${x} times`);
  }
  // (c)
  const S = T.sweepFacts('o33', disc).states;
  console.log(`   o33 sweep: one colour ${S.filter((s) => s.colours === 1).length}, no band ${S.filter((s) => s.inSight === 0).length}` + ' | no-band states: ' + S.filter((s) => s.inSight === 0).map((s) => s.address).join(' ; '));
}
