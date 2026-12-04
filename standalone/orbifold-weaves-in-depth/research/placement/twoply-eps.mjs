// twoply-eps.mjs <signature | address> <classes> <delta> [seed] — the alternating interlacing of a TWO-PLY placement
// and how the group's motions act on it. Every seal among the chosen classes (a simple class whose line runs through
// cone points of order 2) is replaced by the two curves at the distance delta from its line,
//     { x : <x, n> = + sinh(delta) }  and  { x : <x, n> = - sinh(delta) };
// the other classes keep their lines (delta = 0 gives the lines themselves, as eps.mjs).
// The interlacing is made by the checkerboard rule (as weavelab.mjs alternate, here for level curves <x, n> = s), then
//   - checked: along every curve its crossings in order must alternate (defects 0);
//   - every motion g between tiles of one kind near the middle is applied to the crossings near the middle:
//     eps(g) = +1 if the curve on top is carried to the curve on top, -1 if to the one underneath;
//     det(g), and kappa(g) = -1 if an odd number of curves part the base point from its image.
//
//   node twoply-eps.mjs 2223 0,1 0.05 1      node twoply-eps.mjs 2233 0,1 0.05 1      node twoply-eps.mjs 22222 5,10 0.05

import { build, perturb, modelOf, decode, weave, encode, bandOf, apply, mdot, mcross, det, hyp, conesOn, footOf } from './orb.mjs';
import { motionsOf } from './weavelab.mjs';

const arg = process.argv[2] || '2223', selArg = process.argv[3] || 'all', delta = Number(process.argv[4] || 0.05), seed = Number(process.argv[5] || 0);
const T0 = Date.now();
const m = arg.includes('=') ? decode(arg) : modelOf(arg);
if (seed) perturb(m, seed);
const W = weave(m, null, { W0: 0.055 });
if (!(W.lmin > 0)) throw new Error('no simple class');
const sight = W.classes.map((c, k) => k).filter((k) => bandOf(W, k).half > 0);
const ks = selArg === 'all' ? sight : selArg.split(',').map(Number);
let S = build(m, { R: 3, W, only: ks });
if (S.mirrored) throw new Error('surfaces with mirrors are not done here');
const seal = new Map(ks.map((k) => { const on = conesOn(S, k); return [k, W.classes[k].simple && on.length > 0 && on.every((x) => x.order === 2)]; }));
const sh = Math.sinh(delta);

/** The points of { <x, n1> = s1 } and { <x, n2> = s2 } on the upper sheet (0, 1 or 2 of them). */
function meet(n1, s1, n2, s2) {
  const g = mdot(n1, n2), q = 1 - g * g;
  if (Math.abs(q) < 1e-12) return [];
  const a = (s1 - g * s2) / q, b = (s2 - g * s1) / q, w = mcross(n1, n2), ww = mdot(w, w);
  const c2 = (-1 - (a * a + b * b + 2 * a * b * g)) / ww;
  if (c2 < -1e-12) return [];
  const c = Math.sqrt(Math.max(0, c2)), out = [];
  for (const sg of c > 1e-9 ? [1, -1] : [1]) { const x = [a * n1[0] + b * n2[0] + sg * c * w[0], a * n1[1] + b * n2[1] + sg * c * w[1], a * n1[2] + b * n2[2] + sg * c * w[2]]; if (x[2] > 0) out.push(x); }
  return out;
}
function curvesOf(S) {
  const out = [];
  for (const l of S.lines) { if (!ks.includes(l.k)) continue; if (seal.get(l.k) && delta > 0) out.push({ n: l.n, s: sh, k: l.k, line: l }, { n: l.n, s: -sh, k: l.k, line: l }); else out.push({ n: l.n, s: 0, k: l.k, line: l }); }
  return out;
}
const side = (c, x) => mdot(c.n, x) - c.s;
function crossingsOf(curves, Rx) {
  const out = [], zmax = Math.cosh(Rx);
  for (let i = 0; i < curves.length; i++) for (let j = i + 1; j < curves.length; j++) {
    if (curves[i].line === curves[j].line) continue;
    for (const p of meet(curves[i].n, curves[i].s, curves[j].n, curves[j].s)) if (p[2] <= zmax) out.push({ i, j, p });
  }
  return out;
}
function baseOf(curves) {
  for (const [d, a] of [[0.0137, 0.7], [0.0211, 2.9], [0.0173, 4.6], [0.0291, 1.9], [0.0071, 5.3], [0.0333, 3.7]]) {
    const b = [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)];
    if (curves.every((c) => Math.abs(side(c, b)) > 1e-7)) return b;
  }
  throw new Error('no base point');
}
function alternate(curves, X, o) {
  const so = curves.map((c) => side(c, o) > 0);
  for (const x of X) {
    const A = curves[x.i], B = curves[x.j], p = x.p;
    let N = 0;
    for (let k = 0; k < curves.length; k++) if (k !== x.i && k !== x.j && (side(curves[k], p) > 0) !== so[k]) N ^= 1;
    const ta = mcross(A.n, p), tb = mcross(B.n, p);
    const sa = Math.sign(mdot(B.n, ta)) * (so[x.j] ? 1 : -1), sb = Math.sign(mdot(A.n, tb)) * (so[x.i] ? 1 : -1);
    const ra = ta.map((v) => v * sa), rb = tb.map((v) => v * sb);
    const o3 = ra[0] * (rb[1] * p[2] - rb[2] * p[1]) - ra[1] * (rb[0] * p[2] - rb[2] * p[0]) + ra[2] * (rb[0] * p[1] - rb[1] * p[0]);
    x.over = (o3 > 0) !== (N === 1) ? x.i : x.j;
  }
}
function defects(curves, X) {
  const by = curves.map(() => []);
  for (const x of X) { by[x.i].push(x); by[x.j].push(x); }
  let bad = 0, pairs = 0;
  by.forEach((list, i) => {
    if (list.length < 2) return;
    const n = curves[i].n, f = footOf(n), T = mcross(n, f), pos = (x) => Math.atanh(mdot(T, x.p) / -mdot(f, x.p));
    list.sort((u, v) => pos(u) - pos(v));
    for (let q = 1; q < list.length; q++) { pairs++; if ((list[q].over === i) === (list[q - 1].over === i)) bad++; }
  });
  return { bad, pairs };
}
const sameCurve = (n, s, c) => { const d = n[0] * c.n[0] + n[1] * c.n[1] + n[2] * c.n[2] < 0 ? -1 : 1, w = 1e-6 * (1 + Math.abs(n[0]) + Math.abs(n[1])); return Math.abs(n[0] - d * c.n[0]) < w && Math.abs(n[1] - d * c.n[1]) < w && Math.abs(n[2] - d * c.n[2]) < w && Math.abs(s - d * c.s) < 1e-7; };

// the window, as eps.mjs: crossings within Rt of the middle are followed under a motion
let Rt = 0.9;
{ const near = crossingsOf(curvesOf(S), 2.8).map((x) => Math.acosh(x.p[2])).sort((a, b) => a - b); if (near.length) Rt = Math.max(Rt, Math.min(2.2, (near[Math.min(5, near.length - 1)] || 0) + 0.05)); }
const Rg = Math.min(S.Rf + 0.25, 3.2), R = Math.min(Rt + 2 * Rg + 0.5, 7.6);
S = build(m, { R, W, only: ks, pad: 0.3 });
const curves = curvesOf(S), X = crossingsOf(curves, R - 0.2), o = baseOf(curves);
alternate(curves, X, o);
const d = defects(curves, X.filter((x) => x.p[2] <= Math.cosh(R - 1.4)));
// are three curves through one point anywhere near the middle?
let worst = 2;
{ const zt = Math.cosh(Rt + 0.5), near = X.filter((x) => x.p[2] <= zt); for (let a = 0; a < near.length; a++) { const set = new Set([near[a].i, near[a].j]); for (let b = 0; b < near.length; b++) if (b !== a && hyp(near[a].p, near[b].p) < 1 + 1e-9) { set.add(near[b].i); set.add(near[b].j); } worst = Math.max(worst, set.size); } }
console.log(`## ${encode(m)}${seed ? ' (shape ' + seed + ')' : ''}, delta ${delta}: classes ${ks.map((k) => k + ' (' + W.classes[k].len.toFixed(4) + (seal.get(k) ? ', SEAL' + (delta > 0 ? ' two-ply' : '') : '') + ')').join(', ')}`);
console.log(`  curves ${curves.length}, crossings ${X.length}; most curves through one point near the middle ${worst}; alternation defects ${d.bad} of ${d.pairs}`);
const tr = (g) => g[0] + g[4] + g[8];
function whatIs(g) {
  const t = tr(g);
  if (Math.abs(t - 3) < 1e-7 && Math.max(...g.map((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)))) < 1e-7) return 'identity';
  if (t < 3 - 1e-6) { const th = Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2))), q = (2 * Math.PI) / th, n = Math.round(q); if (Math.abs(q - n) < 1e-4) return 'a turn by 1/' + n; for (let b = 2; b < 12; b++) { const a = (th * b) / (2 * Math.PI); if (Math.abs(a - Math.round(a)) < 1e-4) return 'a turn by ' + Math.round(a) + '/' + b; } return 'a turn'; }
  if (t < 3 + 1e-6) return 'a turn about a cusp';
  return 'a slide';
}
const tally = new Map(), seen = new Set(), zt = Math.cosh(Rt);
let lostAll = 0;
for (const mo of motionsOf(S, Rg, 4000)) {
  if (Date.now() - T0 > 80000) { console.log('  (stopped at 80 s)'); break; }
  const g = mo.g, key0 = g.map((v) => v.toFixed(5)).join(',');
  if (seen.has(key0)) continue;
  seen.add(key0);
  const what = whatIs(g);
  if (what === 'identity') continue;
  const go = apply(g, o);
  if (hyp(o, go) > Math.cosh(R - Rt - 0.5)) continue;
  let plus = 0, minus = 0;
  for (const x of X) {
    if (x.p[2] > zt) continue;
    const gp = apply(g, x.p);
    let hit = null;
    for (const y of X) if (hyp(gp, y.p) < 1 + 1e-9) { hit = y; break; }
    if (!hit) continue;
    const c = curves[x.over], n2 = apply(g, c.n), yi = sameCurve(n2, c.s, curves[hit.i]) ? hit.i : sameCurve(n2, c.s, curves[hit.j]) ? hit.j : -1;
    if (yi < 0) continue;
    if (hit.over === yi) plus++; else minus++;
  }
  if (!plus && !minus) { lostAll++; continue; }
  let par = 0;
  for (const c of curves) if ((side(c, o) > 0) !== (side(c, go) > 0)) par ^= 1;
  const e = plus && !minus ? '+1' : minus && !plus ? '-1' : 'MIXED';
  const key = `${what}: eps ${e}  (det ${det(g) < 0 ? '-' : '+'}, kappa ${par ? '-' : '+'})`;
  tally.set(key, (tally.get(key) || 0) + 1);
}
for (const [k, v] of [...tally].sort()) console.log(`    ${String(v).padStart(4)} x ${k}`);
const vals = [...tally.keys()], allPlus = vals.length > 0 && vals.every((k) => k.includes('eps +1')), mixed = vals.some((k) => k.includes('MIXED')), law = vals.every((k) => { const mm = k.match(/eps ([+-]1)  \(det ([+-]), kappa ([+-])\)/); return mm && (mm[1] === '+1') === ((mm[2] === '+') === (mm[3] === '+')); });
console.log(`  motions tried ${[...tally.values()].reduce((a, b) => a + b, 0)}${lostAll ? ' (' + lostAll + ' more had no crossing to compare)' : ''}; eps = det * kappa in every case: ${law}; ${!vals.length ? 'nothing to compare' : mixed ? 'NOT a symmetry of the interlacing in some cases (mixed)' : allPlus ? 'eps = +1 throughout: the alternating two-ply weave is a picture on the orbifold' : 'eps = -1 occurs: not a picture on the orbifold'}  (${Date.now() - T0} ms)`);
