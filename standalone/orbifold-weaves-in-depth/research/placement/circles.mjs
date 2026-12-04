// circles.mjs <signature> [seed] — curves that are not geodesics: the circles of ONE radius r round all the cone
// points (chainmail), and the horocycles of one length round the cusps.
//   Two such circles touch when r is half the distance of their centres, and three pass through one point when r is
//   the radius of the circle through the three centres. So the family is a link diagram (only double points, no
//   tangency) for every r that is not in the list
//       { d / 2 : d a distance between two cone points }  and  { the circumradius of three cone points }.
//   Printed: the first values of both lists; then, for an r in each gap between them, the orbits of crossing points,
//   the most discs over one point, and how many crossing pairs of rings the ALTERNATING rule links (the two crossings
//   of a pair lie under an equal number of other discs, mod 2) and how many it only stacks.
//   Horocycles: with the cusp's vector X scaled so that { <x, X> = -1 } is the horocycle of length 1 (checked on
//   iii: the horocycles of length 2 touch), those of length l round the cusps X, Y cross iff l^2 > -<X, Y> / 2.
//
//   node circles.mjs 3333      node circles.mjs 2345 1      node circles.mjs iiii

import { build, localsOf, perturb, modelOf, weave, encode, hyp, mdot, mcross } from './orb.mjs';

const sig = process.argv[2] || '3333', seed = Number(process.argv[3] || 0), RMAX = Number(process.argv[4] || 1.25);
const f5 = (x) => (Number.isFinite(x) ? x.toFixed(5) : String(x));
const m = modelOf(sig);
if (seed) perturb(m, seed);
let W = weave(m, null, { W0: 0.055 });
if (!(W.lmin > 0)) W = weave(m, null, { W0: 0.055, simple: false, CUT: 1.4, FADE0: 1.15 });
let S = build(m, { R: 2.5, W, only: [] });
const R = S.Rf + 2 * RMAX + 0.6;
S = build(m, { R, W, only: [], pad: 0.4 });
console.log(`## ${sig} ${seed ? 'shape ' + seed : 'default'}  ${encode(m)}; cone points in the window ${S.cones.length}, cusps ${S.cusps.length}; Rf ${f5(S.Rf)}`);

if (S.cones.length) {
  const zc = Math.cosh(S.Rf + 0.05), cs = S.cones, near = cs.map((c) => c.p[2] <= zc);
  // distances
  const dist = new Map();
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    if (!near[i] && !near[j]) continue;
    const d = Math.acosh(Math.max(1, hyp(cs[i].p, cs[j].p)));
    if (d > 2 * RMAX) continue;
    const key = d.toFixed(5), who = [cs[i].order, cs[j].order].sort().join('-');
    if (!dist.has(key)) dist.set(key, new Set());
    dist.get(key).add(who);
  }
  const ds = [...dist].map(([k, v]) => ({ d: Number(k), who: [...v].join(' ') })).sort((a, b) => a.d - b.d);
  console.log(`  distances between two cone points up to ${2 * RMAX}: ${ds.slice(0, 10).map((x) => `${f5(x.d)} (orders ${x.who})`).join(', ')}${ds.length > 10 ? ', ... ' + ds.length + ' in all' : ''}`);
  console.log(`  circles of radius r touch at r = ${ds.slice(0, 8).map((x) => f5(x.d / 2)).join(', ')}${ds.length > 8 ? ', ...' : ''}`);
  // circumradii
  const circ = new Set();
  for (let i = 0; i < cs.length; i++) { if (!near[i]) continue; for (let j = 0; j < cs.length; j++) { if (j === i) continue; if (hyp(cs[i].p, cs[j].p) > Math.cosh(2 * RMAX)) continue; for (let k = j + 1; k < cs.length; k++) { if (k === i) continue; if (hyp(cs[i].p, cs[k].p) > Math.cosh(2 * RMAX) || hyp(cs[j].p, cs[k].p) > Math.cosh(2 * RMAX)) continue;
    const a = cs[i].p, b = cs[j].p, c = cs[k].p, u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [b[0] - c[0], b[1] - c[1], b[2] - c[2]], w = mcross(u, v), q = mdot(w, w);
    if (!(q < -1e-12)) continue;
    const s = (w[2] < 0 ? -1 : 1) / Math.sqrt(-q), ctr = [w[0] * s, w[1] * s, w[2] * s], rr = Math.acosh(Math.max(1, hyp(ctr, a)));
    if (rr <= RMAX) circ.add(rr.toFixed(5));
  } } }
  const cr = [...circ].map(Number).sort((a, b) => a - b);
  console.log(`  three circles of radius r pass through one point at r = ${cr.slice(0, 8).map(f5).join(', ')}${cr.length > 8 ? ', ... ' + cr.length + ' values up to ' + RMAX : cr.length ? '' : '(none up to ' + RMAX + ')'}`);
  // the gaps: an r in the middle of each of the first few
  const bad = [...new Set([...ds.map((x) => x.d / 2), ...cr].map((x) => x.toFixed(5)))].map(Number).sort((a, b) => a - b).filter((x) => x <= RMAX);
  console.log(`  below r = ${f5(bad[0])} the circles are disjoint: no crossing at all`);
  const t0 = Date.now();
  for (let g = 0; g < Math.min(5, bad.length); g++) {
    if (Date.now() - t0 > 35000) { console.log('  (stopped at 35 s)'); break; }
    const lo = bad[g], hi = g + 1 < bad.length ? bad[g + 1] : RMAX, r = (lo + hi) / 2, ch = Math.cosh(r);
    if (hi - lo < 2e-4) continue;
    // crossings of every two circles whose centres are less than 2 r apart
    const pts = [];
    let pairs = 0, linked = 0, stacked = 0, deep = 0;
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      if (!near[i] && !near[j]) continue;
      const cd = hyp(cs[i].p, cs[j].p);
      if (cd >= Math.cosh(2 * r) - 1e-12) continue;
      const half = Math.acosh(Math.sqrt((cd + 1) / 2)), h = Math.acosh(ch / Math.cosh(half));
      const a = cs[i].p, b = cs[j].p, mid = [a[0] + b[0], a[1] + b[1], a[2] + b[2]], ms = Math.sqrt(-mdot(mid, mid)), mp = mid.map((v) => v / ms);
      let n = mcross(a, b); const nn = Math.sqrt(mdot(n, n)); n = n.map((v) => v / nn);
      const two = [1, -1].map((sg) => [Math.cosh(h) * mp[0] + sg * Math.sinh(h) * n[0], Math.cosh(h) * mp[1] + sg * Math.sinh(h) * n[1], Math.cosh(h) * mp[2] + sg * Math.sinh(h) * n[2]]);
      const under = two.map((x) => { let c = 0; for (let k = 0; k < cs.length; k++) if (k !== i && k !== j && hyp(cs[k].p, x) < ch - 1e-9) c++; return c; });
      pairs++; if ((under[0] - under[1]) % 2 === 0) linked++; else stacked++;
      deep = Math.max(deep, under[0] + 2, under[1] + 2);
      for (const x of two) pts.push(x);
    }
    // orbits of the crossing points near the middle
    const keyOf = new Map(), parent = [];
    const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    const zf = Math.cosh(S.Rf + 0.05), roots = new Set();
    for (const x of pts) {
      if (x[2] > zf) continue;
      let first = -1;
      for (const L of localsOf(S, x)) { const key = S.tiles[L.ti].kind + '|' + Math.round(L.q[0] * 2e5) + ',' + Math.round(L.q[1] * 2e5); let id = keyOf.get(key); if (id === undefined) { id = parent.length; parent.push(id); keyOf.set(key, id); } if (first < 0) first = id; else { const a = find(first), b = find(id); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); } }
      x.node = first;
    }
    for (const x of pts) if (x.node !== undefined && x.node >= 0) roots.add(find(x.node));
    console.log(`  r = ${f5(r)} (between ${f5(lo)} and ${f5(hi)}): orbits of crossing points ${roots.size}; most discs over a point near a crossing ${deep}; of ${pairs} crossing pairs of rings in the window the alternating rule links ${linked} and stacks ${stacked}`);
  }
}
if (S.cusps.length) {
  const xs = S.cusps, vals = new Map();
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) { const v = Math.sqrt(-mdot(xs[i].X, xs[j].X) / 2); if (v < 12) vals.set(v.toFixed(4), (vals.get(v.toFixed(4)) || 0) + 1); }
  const list = [...vals.keys()].map(Number).sort((a, b) => a - b);
  console.log(`  horocycles of one length l round the cusps: two of them touch at l = ${list.slice(0, 6).map((v) => v.toFixed(4)).join(', ')}; below l = ${list.length ? list[0].toFixed(4) : '-'} they are disjoint`);
}
