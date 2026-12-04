// recheck.mjs — the section's computed numbers on the canvas the figure and data/facts/today.json use (798 x 541 css px,
// the built page's pattern canvas in a 1440 x 900 window, as today.json "window" says), with the study's
// tools/audit-today.mjs (pageWeave, arrangement, discOf, bareModel; imported read only, nothing written):
//  1. 3333 at the default state: crossings of two bands of one colour, and the lines through each such point;
//  2. o33 at the waist's Twist -0.1, 0, 0.1 (the section's two links): the two bands through the handle of length 3.0746
//     at Twist 0, their lengths, paint and place in the pile, and how often their drawn lines cross within R;
//  3. the sweep states of today.json with no band in sight: why.
// Also prints the same for the drafter's canvas (524.33 x 504) for comparison. Run: node recheck.mjs
import fs from 'node:fs';
import path from 'node:path';
// (copy in orbifold-weaves-in-depth/research: the study's tools and data and the page's modules of the repo this file sits in; were fixed paths)
const T = await import(path.resolve(import.meta.dirname, '../../tools/audit-today.mjs'));
const { decode } = await import(path.resolve(import.meta.dirname, '../../../fenchel-nielsen/src/model.js'));
const { mdot, mcross } = await import(path.resolve(import.meta.dirname, '../../../fenchel-nielsen/src/hyp.js'));
const side = (n, v) => n[0] * v[0] + n[1] * v[1] - n[2] * v[2];

for (const [w, h] of [[798, 541], [524.328125, 504]]) {
  const disc = T.discOf(w, h);
  console.log(`\n=== canvas ${w} x ${h}: Rpx ${disc.Rpx.toFixed(2)}`);
  // 1
  for (const sig of ['3333']) {
    const P = T.pageWeave(T.bareModel(sig), disc), A = T.arrangement(P, disc, { nearestPair: false });
    const drawn = [];
    for (const c of P.shown) for (const l of c.lines) drawn.push({ n: l.n, k: c.k, colour: T.colourName(c.painted) });
    const zmax = Math.cosh(P.R);
    let same = 0, atTriple = 0; const kinds = {};
    for (let i = 0; i < drawn.length; i++) for (let j = i + 1; j < drawn.length; j++) {
      if (drawn[i].colour !== drawn[j].colour) continue;
      const a = drawn[i].n, b = drawn[j].n;
      if (!(Math.abs(mdot(a, b)) < 1 - 1e-9)) continue;
      const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
      if (!(s > 0)) continue;
      const kk = (q[2] < 0 ? -1 : 1) / Math.sqrt(s), p = [q[0] * kk, q[1] * kk, q[2] * kk];
      if (p[2] > zmax) continue;
      same++;
      const through = drawn.filter((l) => Math.abs(side(l.n, p)) < 1e-7 * p[2]);
      if (through.length >= 3) { atTriple++; const key = through.map((l) => l.colour).sort().join('+'); kinds[key] = (kinds[key] || 0) + 1; }
    }
    console.log(sig, 'R', P.R.toFixed(4), 'crossings', A.crossings, 'of one colour', same, '(arrangement says', A.crossingsOfOneColour + ')', 'at a point with a third line', atTriple, JSON.stringify(kinds), 'points with 3+', JSON.stringify(A.whereThreeOrMore));
  }
  // 2
  const addr = (tw) => `k=o33&p=aAb.b01&c=2_${tw}_1_o0/3.6_0_0`;
  const P0 = T.pageWeave(decode(addr(0)), disc);
  const pair = new Set(P0.classes.filter((c) => Math.abs(c.len - 3.0746) < 1e-3 && c.half > 0).map((c) => c.key));
  for (const tw of [-0.1, 0, 0.1]) {
    const P = T.pageWeave(decode(addr(tw)), disc);
    const two = P.classes.filter((c) => pair.has(c.key));
    const zOf = (c) => { const g = P.groups.find((g) => g.color === c.painted && g.lines.some((l) => c.lines.some((m) => m.n === l.n))); return g ? +(+g.z).toFixed(4) : null; };
    let x = 0;
    if (two.length === 2) for (const a of two[0].lines) for (const b of two[1].lines) {
      if (!(Math.abs(mdot(a.n, b.n)) < 1 - 1e-9)) continue;
      const q = mcross(a.n, b.n), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
      if (s > 0 && Math.abs(q[2]) / Math.sqrt(s) <= Math.cosh(P.R)) x++;
    }
    const amber = P.classes.filter((c) => c.drawn > 0).map((c) => `${c.len.toFixed(4)}:${T.colourName(c.painted)}${c.cut !== null ? ' cut' + c.cut : ''}${c.type ? ' ' + c.type.key : ''}`).join(', ');
    console.log(`o33 Twist ${tw}: the two: ${two.map((c) => `${c.key.slice(0, 18)} len ${c.len.toFixed(4)} ${T.colourName(c.painted)} z ${zOf(c)} drawn ${c.drawn}`).join(' | ')}; their drawn lines cross ${x} times within R ${P.R.toFixed(3)}`);
    if (tw === 0) console.log('   in sight at Twist 0:', amber);
  }
}
// 3
const F = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../data/facts/today.json'), 'utf8'));
const disc = T.discOf(798, 541);
console.log('\n=== today.json sweep states with no band in sight (798 x 541):');
for (const [k, sw] of Object.entries(F.sweep)) for (const s of sw.stateList || []) if (s.inSight === 0) {
  const P = T.pageWeave(decode(s.address), disc);
  const withWidth = P.classes.filter((c) => c.half > 0);
  console.log(JSON.stringify({ sig: k, L: s.L, T: s.T, lmin: s.lmin, withWidth: withWidth.length, listed: withWidth.map((c) => c.listed), wide: +P.wide.toFixed(3), R: +P.R.toFixed(3), sceneR: +P.sceneR.toFixed(3) }));
}
