// weavelab.mjs — the Fenchel–Nielsen page's own bands, read in node, with what an over-and-under weave needs:
// the crossings, the alternating interlacing, and how each motion of the group acts on it.
//
// A scouting recipe (Wed 2 Dec 2026): everything here is computed from standalone/fenchel-nielsen/src unchanged.
//
//   const S = scene('3333', { R: 3.2 })          the surface, its weave W, the tiles and lines within R of the middle
//   const X = crossings(S.lines, Rx)             every crossing of two lines within Rx of the middle
//   alternate(S.lines, X)                        sets x.over (index of the line on top) by the checkerboard rule
//   motionsOf(S, Rg)                             motions of the group between tiles of one kind near the middle
//   actionOf(S, X, g)                            { eps, det, kappa, tested, bad }: how g acts on the interlacing

import { fileURLToPath } from 'node:url';
import path from 'node:path';

// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
const REPO = process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
const { weave, linesOf, bandOf, kindOf, crossingsOf } = await import(path.join(FN, 'weave.js'));
const { makeModel, parseSignature, decode, featuresOf, cutsOf } = await import(path.join(FN, 'model.js'));
const { tilesNear } = await import(path.join(FN, 'tree.js'));
const { mdot, mcross, mul, inv, apply, det } = await import(path.join(FN, 'hyp.js'));

export { weave, linesOf, bandOf, kindOf, crossingsOf, makeModel, parseSignature, decode, featuresOf, cutsOf, tilesNear, mdot, mcross, mul, inv, apply, det };

/** A model from a signature ('3333', 'o33', '23**') or from an address ('k=3333&p=...'). */
export function modelOf(sig) {
  if (/=/.test(sig)) return decode(sig);
  const p = parseSignature(sig);
  if (p.error !== undefined) throw new Error(sig + ': ' + p.error);
  return makeModel(p);
}

/** The surface, its weave, and the lines of every class in sight within R of the picture's middle. */
export function scene(sig, { R = 3.2, weaveOpts = { W0: 0.055 }, all = false } = {}) {
  const m = modelOf(sig);
  if (m.kind !== 'H') throw new Error('flat: use the flat recipe');
  let W = weave(m, null, weaveOpts), loose = false;
  if (!(W.lmin > 0)) { W = weave(m, null, { ...weaveOpts, simple: false, CUT: 1.4, FADE0: 1.15 }); loose = true; }
  const tiles = tilesNear(m.geo, R + 0.5);
  let lines = linesOf(m, W, tiles, R);
  if (!all) lines = lines.filter((l) => bandOf(W, l.k).half > 0);
  return { sig, m, W, tiles, lines, R, loose };
}

const side = (n, v) => n[0] * v[0] + n[1] * v[1] - n[2] * v[2];
const hyp = (u, v) => u[2] * v[2] - u[0] * v[0] - u[1] * v[1];       // cosh of the distance between two points
/** A point a little off the middle that lies on no line. */
export function basePoint(lines) {
  for (const [d, a] of [[0.0137, 0.7], [0.0211, 2.9], [0.0173, 4.6], [0.0291, 1.9], [0.0071, 5.3]]) {
    const b = [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)];
    if (lines.every((l) => Math.abs(side(l.n, b)) > 1e-7)) return b;
  }
  throw new Error('no base point');
}

/** Every crossing of two lines within Rx of the middle: { i, j, p } (p on the hyperboloid). Lines that share a point with a third are still listed pair by pair. */
export function crossings(lines, Rx) {
  const out = [], zmax = Math.cosh(Rx);
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const a = lines[i].n, b = lines[j].n, c = mdot(a, b);
    if (!(Math.abs(c) < 1 - 1e-9)) continue;
    const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
    if (!(s > 0)) continue;
    const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s), p = [q[0] * k, q[1] * k, q[2] * k];
    if (p[2] <= zmax) out.push({ i, j, p, angle: Math.acos(Math.max(-1, Math.min(1, Math.abs(c)))) });
  }
  return out;
}

/**
 * The alternating interlacing by the checkerboard rule. The lines cut the plane into faces that can be coloured in
 * two colours (a face's colour: whether an even or an odd number of lines part it from the base point o). At a
 * crossing the line on top is the one that turns counterclockwise onto the other through the faces of colour 0.
 * Sets x.over = the index of the line on top, x.N = the parity. Returns the base point.
 */
export function alternate(lines, X, o = basePoint(lines)) {
  const so = lines.map((l) => side(l.n, o) > 0);
  for (const x of X) {
    const a = lines[x.i].n, b = lines[x.j].n, p = x.p;
    let N = 0;
    for (let k = 0; k < lines.length; k++) if (k !== x.i && k !== x.j && (side(lines[k].n, p) > 0) !== so[k]) N ^= 1;
    const ta = mcross(a, p), tb = mcross(b, p);
    // the rays from the crossing that bound the sector on o's side of both lines
    const sa = Math.sign(mdot(b, ta)) * (so[x.j] ? 1 : -1), sb = Math.sign(mdot(a, tb)) * (so[x.i] ? 1 : -1);
    const ra = ta.map((v) => v * sa), rb = tb.map((v) => v * sb);
    // (ra, rb, p) positively oriented: ra turns counterclockwise onto rb through that sector
    const o3 = ra[0] * (rb[1] * p[2] - rb[2] * p[1]) - ra[1] * (rb[0] * p[2] - rb[2] * p[0]) + ra[2] * (rb[0] * p[1] - rb[1] * p[0]);
    x.N = N;
    x.over = (o3 > 0) !== (N === 1) ? x.i : x.j;
  }
  return o;
}

/** Along each line its crossings in order; returns how many neighbours along a line are both over or both under (0 for an alternating interlacing), out of how many. */
export function alternationDefects(lines, X) {
  const by = lines.map(() => []);
  for (const x of X) { by[x.i].push(x); by[x.j].push(x); }
  let bad = 0, pairs = 0;
  by.forEach((list, i) => {
    if (list.length < 2) return;
    const n = lines[i].n, f = footOf(n), T = mcross(n, f);
    const pos = (x) => Math.atanh(mdot(T, x.p) / -mdot(f, x.p));
    list.sort((u, v) => pos(u) - pos(v));
    for (let q = 1; q < list.length; q++) { pairs++; if ((list[q].over === i) === (list[q - 1].over === i)) bad++; }
  });
  return { bad, pairs };
}
const footOf = (n) => { const v = [n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]], s = Math.sqrt(v[2] * v[2] - v[0] * v[0] - v[1] * v[1]); return [v[0] / s, v[1] / s, v[2] / s]; };

/** Motions of the group in the picture's frame: one for each pair of tiles of one kind within Rg of the middle (g carries tile A onto tile B). */
export function motionsOf(S, Rg = 1.6, most = 400) {
  const near = S.tiles.filter((t) => t.Mc[8] <= Math.cosh(Rg)), out = [];
  for (let a = 0; a < near.length && out.length < most; a++) for (let b = 0; b < near.length && out.length < most; b++) {
    if (a === b) continue;
    const A = near[a], B = near[b];
    if (kindOf(S.m, A.y, A.par) !== kindOf(S.m, B.y, B.par) || A.y !== B.y) continue;
    out.push({ g: mul(B.Mc, inv(A.Mc)), from: a, to: b, y: A.y, pars: [A.par, B.par] });
  }
  return out;
}

const sameLine = (a, b, tol = 1e-6) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1, w = tol * (1 + Math.abs(a[0]) + Math.abs(a[1])); return Math.abs(a[0] - s * b[0]) < w && Math.abs(a[1] - s * b[1]) < w && Math.abs(a[2] - s * b[2]) < w; };

/**
 * How the motion g acts on an interlacing: for every crossing x near the middle whose image g x is among the listed
 * crossings, is the line on top at x carried to the line on top at g x (+1) or to the one underneath (-1)?
 *   -> { eps (the common sign, or 0 if they disagree or nothing could be tested), plus, minus, det, kappa, o }
 * kappa: -1 if an odd number of lines part the base point from its image under g (g swaps the checkerboard's colours).
 */
export function actionOf(S, X, g, o, Rt = 1.4) {
  const lines = S.lines, zt = Math.cosh(Rt);
  let plus = 0, minus = 0, lost = 0;
  for (const x of X) {
    if (x.p[2] > zt) continue;
    const gp = apply(g, x.p);
    let hit = null;
    for (const y of X) if (hyp(gp, y.p) < 1 + 1e-9) { hit = y; break; }
    if (!hit) { lost++; continue; }
    const top = apply(g, lines[x.over].n), yi = sameLine(top, lines[hit.i].n) ? hit.i : sameLine(top, lines[hit.j].n) ? hit.j : -1;
    if (yi < 0) { lost++; continue; }
    if (hit.over === yi) plus++; else minus++;
  }
  const go = apply(g, o);
  let par = 0, missing = 0;
  for (const l of lines) if ((side(l.n, o) > 0) !== (side(l.n, go) > 0)) par ^= 1;
  return { eps: plus && !minus ? 1 : minus && !plus ? -1 : 0, plus, minus, lost, det: det(g) < 0 ? -1 : 1, kappa: par ? -1 : 1 };
}

// ---------------------------------------------------------------------------------------------------------------
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sig = process.argv[2] || '3333', R = Number(process.argv[3] || 3.2);
  const S = scene(sig, { R });
  const X = crossings(S.lines, R - 0.2), o = alternate(S.lines, X), d = alternationDefects(S.lines, X.filter((x) => x.p[2] <= Math.cosh(R - 1.2)));
  console.log(sig, 'classes kept', S.W.classes.length, 'in sight', new Set(S.lines.map((l) => l.k)).size, S.loose ? '(not simple: loose)' : '', 'lmin', S.W.lmin && S.W.lmin.toFixed(4), 'lines', S.lines.length, 'crossings', X.length);
  console.log('lengths in sight', [...new Set(S.lines.map((l) => l.k))].sort((a, b) => a - b).map((k) => S.W.classes[k].len.toFixed(3)).join(' '));
  console.log('alternation: neighbours along a line that do not alternate', d.bad, 'of', d.pairs, '(inner region)');
  const gs = motionsOf(S, 1.5, 120), tally = new Map();
  for (const m of gs) {
    const r = actionOf(S, X, m.g, o);
    const key = `eps ${r.eps > 0 ? '+' : r.eps < 0 ? '-' : '?'}  det ${r.det > 0 ? '+' : '-'}  kappa ${r.kappa > 0 ? '+' : '-'}`;
    tally.set(key, (tally.get(key) || 0) + 1);
  }
  console.log('motions tested', gs.length);
  for (const [k, v] of [...tally].sort()) console.log('  ', k, ' x', v);
}
