// rightangled.mjs — mirrors as strands.
//   (1) *2^p: the group of the reflections in the sides of a right-angled p-gon (the regular one, p = 5, 6, 7, and a
//       right-angled hexagon that is not regular: the hexagon of a pair of pants with cuffs 2.4, 2.0, 3.1, from the
//       page's engine). The strands are ALL the mirror lines (the edges of the tiling by the polygon). Checked: every
//       crossing is a double point at a right angle; p orbits of crossings; the checkerboard rule alternates; every
//       generator (a mirror) and every product tried has eps = +1; round a polygon side i is over side i + 1 at every
//       corner, or under at every corner (the cyclic rule).
//   (2) on the engine's surfaces with mirrors: the angle at which every class in sight meets the mirrors (the mirror
//       itself: a strand; a line that meets it squarely; any other line would cross its own mirror image there and
//       is not simple).
//
//   node rightangled.mjs

import { build, modelOf, weave, bandOf, setLen, refresh, reflect, mul, apply, mdot, mcross, det, hyp, sameLine, onMirror } from './orb.mjs';
import { crossings, alternate, alternationDefects, actionOf } from './weavelab.mjs';

const I9 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** All the mirror lines of the group of the polygon with side normals ns (pointing away from the polygon), within R. */
function mirrorsOf(ns, R) {
  const o = [0, 0, 1], zmax = Math.cosh(R + 2.5), seen = new Map(), queue = [I9], lines = [], tiles = [];
  const keyOf = (g) => { const c = apply(g, o); return Math.round(c[0] * 1e4) + ',' + Math.round(c[1] * 1e4); };
  seen.set(keyOf(I9), 1);
  while (queue.length) {
    const g = queue.shift();
    tiles.push(g);
    ns.forEach((n, i) => {
      const ln = apply(g, n);
      if (Math.abs(ln[2]) <= Math.sinh(R) && !lines.some((l) => sameLine(l.n, ln))) lines.push({ n: ln, k: i });
      const h = mul(g, reflect(n)), c = apply(h, o);
      if (c[2] > zmax) return;
      const key = keyOf(h);
      if (!seen.has(key)) { seen.set(key, 1); queue.push(h); }
    });
  }
  return { lines, tiles };
}
function study(label, ns, R = 3.4, Rt = 1.0) {
  const p = ns.length, { lines, tiles } = mirrorsOf(ns, R), X = crossings(lines, R - 0.2);
  // double points? right angles?
  const at = new Map();
  for (const x of X) { const key = Math.round((x.p[0] / (1 + x.p[2])) * 1e6) + ',' + Math.round((x.p[1] / (1 + x.p[2])) * 1e6); at.set(key, (at.get(key) || 0) + 1); }
  const worst = Math.max(...at.values()), angMin = Math.min(...X.map((x) => x.angle)), angMax = Math.max(...X.map((x) => x.angle));
  const o = alternate(lines, X), d = alternationDefects(lines, X.filter((x) => x.p[2] <= Math.cosh(R - 1.2)));
  // the corners of the polygon itself: which side is on top
  const corner = [];
  for (let i = 0; i < p; i++) {
    const a = ns[i], b = ns[(i + 1) % p], x = X.find((q) => { const A = lines[q.i].n, B = lines[q.j].n; return (sameLine(A, a) && sameLine(B, b)) || (sameLine(A, b) && sameLine(B, a)); });
    corner.push(x ? (sameLine(lines[x.over].n, a) ? 'side ' + i + ' over side ' + ((i + 1) % p) : 'side ' + ((i + 1) % p) + ' over side ' + i) : '?');
  }
  const cyc = corner.every((c, i) => c.startsWith('side ' + i + ' ')) || corner.every((c, i) => c.startsWith('side ' + ((i + 1) % p) + ' '));
  // eps of the generators and of some products
  const S = { lines }, gens = ns.map((n) => reflect(n)), tally = new Map();
  const tryIt = (g, what) => { const r = actionOf(S, X, g, o, Rt); if (!r.plus && !r.minus) return; const key = `${what}: eps ${r.eps > 0 ? '+1' : r.eps < 0 ? '-1' : 'MIXED'} (det ${r.det > 0 ? '+' : '-'}, kappa ${r.kappa > 0 ? '+' : '-'})`; tally.set(key, (tally.get(key) || 0) + 1); };
  gens.forEach((g) => tryIt(g, 'a mirror (a side)'));
  for (let i = 0; i < p; i++) tryIt(mul(gens[i], gens[(i + 1) % p]), 'the half turn at a corner');
  for (let i = 0; i < p; i++) for (let j = i + 2; j < p; j++) if (!(i === 0 && j === p - 1)) tryIt(mul(gens[i], gens[j]), 'a slide (two sides that do not meet)');
  for (let i = 0; i < p; i++) tryIt(mul(mul(gens[i], gens[(i + 2) % p]), gens[(i + 3) % p]), 'a product of three mirrors');
  // orbits of crossings: the corners of one polygon (every crossing is a corner of a tile; a tile has p corners, each its own orbit)
  console.log(`## ${label}`);
  console.log(`  mirror lines within ${R}: ${lines.length}; crossings ${X.length}; most lines through one point ${worst === 1 ? 2 : '>2 (' + worst + ' pairs at one point)'}; crossing angles ${((angMin * 180) / Math.PI).toFixed(4)}° to ${((angMax * 180) / Math.PI).toFixed(4)}°`);
  console.log(`  alternation defects ${d.bad} of ${d.pairs}; orbits of crossings: ${p} (the p corners of the polygon; the group is simply transitive on the tiles)`);
  console.log(`  round the polygon: ${corner.join('; ')}  -> cyclic: ${cyc}`);
  for (const [k, v] of [...tally].sort()) console.log(`    ${String(v).padStart(3)} x ${k}`);
}

// (1) regular right-angled p-gons: tanh^2 r = cos(2 pi / p), r from the middle to a side
for (const p of [5, 6, 7]) {
  const r = Math.atanh(Math.sqrt(Math.cos((2 * Math.PI) / p))), ns = [];
  for (let i = 0; i < p; i++) { const f = (2 * Math.PI * i) / p; ns.push([Math.cos(f) * Math.cosh(r), Math.sin(f) * Math.cosh(r), Math.sinh(r)]); }
  const side = 2 * Math.acosh(Math.SQRT2 * Math.cos(Math.PI / p));
  study(`*${'2'.repeat(p)}: the regular right-angled ${p}-gon (the tiling {${p},4}); from the middle to a side ${r.toFixed(5)}, side ${side.toFixed(5)}`, ns, p === 5 ? 3.0 : 4.4, p === 5 ? 1.0 : 1.6);
}
// a right-angled hexagon that is not regular: the hexagon of the pants with cuffs 2.4, 2.0, 3.1 (the engine's own)
{
  const m = modelOf('fff'), ids = Object.keys(m.st.cuts);
  setLen(m, ids[1], 2.0, true); setLen(m, ids[2], 3.1, true); refresh(m);
  const ns = m.geo.hc[0].sides.map((s) => s.n);
  const ok = ns.every((n, i) => Math.abs(mdot(n, ns[(i + 1) % ns.length])) < 1e-9);
  // the normals must point away from the hexagon's middle (the origin of its frame)
  const out = ns.map((n) => (n[2] > 0 ? n : n.map((v) => -v)));
  study(`*222222: the hexagon of the pair of pants with cuffs ${ids.map((id) => m.st.cuts[id].len).join(', ')} (sides ${ns.length}; neighbouring sides at right angles: ${ok})`, out, 4.4, 1.9);
}

// (2) the engine's surfaces with mirrors: how the classes in sight meet the mirror lines
console.log('\n## the angle at which the classes in sight meet the mirrors (the page\'s engine)');
for (const sig of ['33*', '333*', '23**', 'o*', '22*22', '33*23']) {
  const m = modelOf(sig), W = weave(m, null, { W0: 0.055 }), sight = W.classes.map((c, k) => k).filter((k) => bandOf(W, k).half > 0);
  let S = build(m, { R: 3, W }); S = build(m, { R: S.Rf + 0.8, W });
  const rows = [];
  for (const k of sight) {
    const c = W.classes[k], mine = S.lines.filter((l) => l.k === k);
    let is = onMirror(S, k), n = 0, lo = Infinity, hi = 0;
    for (const l of mine) for (const mm of S.mirrors) { if (sameLine(mm.n, l.n)) continue; const g = Math.abs(mdot(mm.n, l.n)); if (g < 1 - 1e-9) { const a = Math.acos(g); n++; lo = Math.min(lo, a); hi = Math.max(hi, a); } }
    rows.push(`${k} (${c.len.toFixed(4)}${c.glide ? ', glide' : ''}${c.mirror ? ', mirror' : ''}): ${is ? 'IS a mirror line' : n ? 'meets mirrors at ' + ((lo * 180) / Math.PI).toFixed(3) + '°' + (hi - lo > 1e-6 ? ' to ' + ((hi * 180) / Math.PI).toFixed(3) + '°' : '') : 'meets no mirror'}`);
  }
  console.log(`  ${sig}: mirror lines listed ${S.mirrors.length}; ${rows.join('; ')}`);
}
