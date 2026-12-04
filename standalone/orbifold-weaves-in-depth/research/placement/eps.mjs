// eps.mjs <signature | address> <classes> [seed] — the alternating interlacing (checkerboard rule, weavelab.mjs
// alternate) of the lines of the chosen classes, and how the group's motions act on it:
//     eps(g) = +1: g keeps top on top;  -1: g turns the fabric over.
// The alternating weave is a picture ON the orbifold iff eps = +1 for every motion.
//   classes: 'all' (the classes in sight), 'short2', 'short3', or a list '0,1,2' (numbers as survey.mjs prints them)
// Prints: defects of alternation (0 = it alternates), and a tally of the motions tried by what they are (a turn of
// which order, a slide, a mirror, a glide) and by eps; det and kappa (does an odd number of lines part x from g x) too.
//
//   node eps.mjs 237 all        node eps.mjs 'k=3333&p=01a.a23&c=2.85668_0.25_0' short3       node eps.mjs o3 0,1,2 1

import { build, perturb, modelOf, decode, weave, encode, bandOf, apply, mdot, det, hyp, conesOn, coneAt, arrange, xmatrix } from './orb.mjs';
import { crossings, alternate, alternationDefects, motionsOf, actionOf, basePoint } from './weavelab.mjs';

const arg = process.argv[2] || '237', selArg = process.argv[3] || 'all', seed = Number(process.argv[4] || 0);
const m = arg.includes('=') ? decode(arg) : modelOf(arg);
if (!m) throw new Error('no such surface');
if (seed) perturb(m, seed);
let W = weave(m, null, { W0: 0.055 }), loose = false;
if (!(W.lmin > 0)) { W = weave(m, null, { W0: 0.055, simple: false, CUT: 1.4, FADE0: 1.15 }); loose = true; }
const sight = W.classes.map((c, k) => k).filter((k) => bandOf(W, k).half > 0);
const ks = selArg === 'all' ? sight : selArg === 'short2' ? sight.slice(0, 2) : selArg === 'short3' ? sight.slice(0, 3) : selArg.split(',').map(Number);
let S = build(m, { R: 3, W, only: ks });
// Rt: crossings within Rt of the middle are followed under a motion; at least the six nearest must be there
let Rt = 0.9;
{ const near = crossings(S.lines, 2.8).map((x) => Math.acosh(x.p[2])).sort((a, b) => a - b); if (near.length) Rt = Math.max(Rt, Math.min(2.2, (near[Math.min(5, near.length - 1)] || 0) + 0.05)); }
const Rg = Math.min(S.Rf + 0.25, 3.2), R = Math.min(Rt + 2 * Rg + 0.5, 7.6);
S = build(m, { R, W, only: ks, pad: 0.3 });
const X = crossings(S.lines, R - 0.2), o = alternate(S.lines, X), d = alternationDefects(S.lines, X.filter((x) => x.p[2] <= Math.cosh(R - 1.4)));
// multiple points make the checkerboard rule meaningless there: say so
const A = arrange(S, () => true, Math.min(S.Rf + 0.05, R - 0.3)), M = xmatrix(S, A);
console.log(`## ${encode(m)}${seed ? ' (shape ' + seed + ')' : ''}${loose ? ' LOOSE' : ''}: classes ${ks.map((k) => k + ' (' + W.classes[k].len.toFixed(4) + (W.classes[k].simple ? '' : ', not simple') + (W.classes[k].mirror ? ', mirror' : '') + (W.classes[k].glide ? ', glide' : '') + ')').join(', ')}`);
console.log(`  through cone points: ${ks.map((k) => k + ': ' + (conesOn(S, k).map((c) => c.key + '^' + c.order).join(' ') || '-')).join('; ')}`);
console.log(`  lines ${S.lines.length}, crossings ${X.length}; orbits of crossing points ${M.V}; general position ${M.general}; alternation defects ${d.bad} of ${d.pairs}`);
const tr = (g) => g[0] + g[4] + g[8];
function whatIs(g) {
  if (det(g) < 0) { const t = tr(g); return Math.abs(t - 1) < 1e-6 ? 'a mirror' : 'a glide'; }
  const t = tr(g);
  if (Math.abs(t - 3) < 1e-7 && Math.max(...g.map((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)))) < 1e-7) return 'identity';
  if (t < 3 - 1e-6) { const th = Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2))), q = (2 * Math.PI) / th, n = Math.round(q); if (Math.abs(q - n) < 1e-4) return 'a turn by 1/' + n; for (let b = 2; b < 12; b++) { const a = (th * b) / (2 * Math.PI); if (Math.abs(a - Math.round(a)) < 1e-4) return 'a turn by ' + Math.round(a) + '/' + b; } return 'a turn'; }
  if (t < 3 + 1e-6) return 'a turn about a cusp';
  return 'a slide';
}
const tally = new Map(), seen = new Set();
let lostAll = 0;
for (const mo of motionsOf(S, Rg, 4000)) {
  const key0 = mo.g.map((v) => v.toFixed(5)).join(',');
  if (seen.has(key0)) continue;
  seen.add(key0);
  const go = apply(mo.g, o);
  if (hyp(o, go) > Math.cosh(R - Rt - 0.5)) continue;
  const r = actionOf(S, X, mo.g, o, Rt), what = whatIs(mo.g);
  if (what === 'identity') continue;
  if (!r.plus && !r.minus) { lostAll++; continue; }
  const e = r.eps > 0 ? '+1' : r.eps < 0 ? '-1' : 'MIXED';
  const key = `${what}: eps ${e}  (det ${r.det > 0 ? '+' : '-'}, kappa ${r.kappa > 0 ? '+' : '-'})`;
  tally.set(key, (tally.get(key) || 0) + 1);
}
for (const [k, v] of [...tally].sort()) console.log(`    ${String(v).padStart(4)} x ${k}`);
const vals = [...tally.keys()], allPlus = vals.length > 0 && vals.every((k) => k.includes('eps +1')), mixed = vals.some((k) => k.includes('MIXED')), law = vals.every((k) => { const mm = k.match(/eps ([+-]1)  \(det ([+-]), kappa ([+-])\)/); return mm && (mm[1] === '+1') === ((mm[2] === '+') === (mm[3] === '+')); });
console.log(`  motions tried ${[...tally.values()].reduce((a, b) => a + b, 0)}${lostAll ? ' (' + lostAll + ' more had no crossing to compare)' : ''}; eps = det * kappa in every case: ${law}; ${!vals.length ? 'nothing to compare' : mixed ? 'NOT a symmetry of the interlacing in some cases (mixed)' : allPlus ? 'eps = +1 throughout: the alternating weave is a picture on the orbifold' : 'eps = -1 occurs: the alternating weave is not a picture on the orbifold (only on a double cover)'}`);
