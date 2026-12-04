#!/usr/bin/env node
// tools/fig-other-placements.mjs — the placement section's panels that are not the weave of a window of classes:
// seals woven alternately (lib/draw.mjs panel), and bands along curves that are not geodesics (tools/curves.mjs):
// two-ply seals, rings round the cone points of 3333, horocycles round the cusps of iiii, the equidistants of three
// classes of 3333.
//
//   node tools/fig-other-placements.mjs [name ...]      figures/<name>.svg and figures/<name>.json (default: all)
//   ... --probe <dir>                                   also <dir>/<name>.probe.json: for every woven crossing where
//                                                       both bands are 5 px wide or more, points on the upper band's
//                                                       middle within the lower band's colour (away from dots and
//                                                       names), and the colour each must show, to read the drawing
//                                                       back in a browser
//
// seal-2223          2223 at its default: the shortest class of each type are the three seals through the three cone
//                    points of order 2 (a triangle on the orbifold), alternating; whether that descends: eps of every
//                    motion near the middle (lib/geometry.mjs motionsOf, actionOf)
// seal-22222         22222 at its default: its five shortest classes, the five seals of a pentagon, alternating
// twoply-2223        the seals of seal-2223, each replaced by its two curves at distance delta, alternating (the
//                    checkerboard rule on those curves). delta and the half-width are chosen together: the widest band
//                    at which the two plies of a seal stay apart with their gaps (delta - 1.34 w >= gap + half a px:
//                    then a patch over one ply stops short of the other's halo) and every triple the rule makes cyclic
//                    keeps its drawn bands apart (clearance D > 1.15 (1.34 w + gap), as lib/rules.mjs widthFor); the
//                    facts give delta, the least distance between two crossings, the offsets at which three plies
//                    meet, and the crossings round each cone point of order 2
// rings-pile         3333 at its default: circles of one radius round every copy of every cone point, the radius half
//                    way between the first tangency and the first radius at which three circles pass through a point
//                    (so the lens of two neighbours is as wide as the gap between two next neighbours), piled by
//                    feature as the page's Rings (P on top, then Q, R, S)
// rings-alternating  the same circles, the checkerboard rule
// rings-chain        the same circles, the handedness rule (each ring run anticlockwise; on top the ring whose disc
//                    the other enters): every overlapping pair linked
// horo-iiii          iiii at its default: horocycles of one length round every copy of every cusp, the length the
//                    geometric mean of the touching length and the next (lens as wide as the gap), handedness rule
// equi-3333          3333 at Length 2.85668, Twist 1/4 (the three shortest classes equal: the uniform 3.9.3.9 state the
//                    section shows): each class replaced by its two curves at distance delta, six curves, cycle by type;
//                    delta and the half-width chosen as for two-ply
//
// Curves round a feature take the page's colour of that feature (model.js COLORS by feature, as the page's Rings);
// plies the colour of their class. Every number in the facts is computed here; RES/math/placement/*.log are only
// compared with in the notes.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sceneOf, nearestCopies, colourName } from '../lib/engine.mjs';
import { panel, GAP, RIM } from '../lib/draw.mjs';
import { alternating } from '../lib/rules.mjs';
import { crossingsOf, verticesOf, motionsOf, actionOf, orbitsOf, mdot, mcross, unitPt, dist } from '../lib/geometry.mjs';
import { scene as patternScene } from '../../fenchel-nielsen/src/pattern.js';
import { LETTERS } from '../../fenchel-nielsen/src/model.js';
import * as K from './curves.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), FIG = path.join(HERE, '..', 'figures');
const SIZE = 360, RPX = (0.94 * SIZE) / 2, PX = 1 / (RPX / 2), HGAP = GAP * PX;
const r4 = (x) => (Number.isFinite(x) ? +x.toFixed(4) : null), r5 = (x) => (Number.isFinite(x) ? +x.toFixed(5) : null);
/** The distinct values of a list, smallest first: values within tol (relative) of the one before are one value (not by
 * rounding to a number of decimals, which split the touching lengths of iiii's horocycles, 2.8284250 and 2.8284293:
 * the default state, its Length written to 5 decimals, is symmetric only to about that). */
const distinctOf = (vals, tol = 1e-4) => { const s = vals.filter(Number.isFinite).sort((u, v) => u - v), out = []; for (const v of s) if (!out.length || v - out[out.length - 1] > tol * Math.max(1, Math.abs(v))) out.push(v); return out; };
const ARGS = process.argv.slice(2), PROBE_AT = ARGS.indexOf('--probe'), PROBE = PROBE_AT >= 0 ? ARGS[PROBE_AT + 1] : null;
const want = new Set(ARGS.filter((a, i) => !a.startsWith('--') && i !== PROBE_AT + 1));
const make = (name) => !want.size || want.has(name);
const toPanel = (p) => [SIZE / 2 + (RPX * p[0]) / (1 + p[2]), SIZE / 2 - (RPX * p[1]) / (1 + p[2])];
const dotPx = (p) => Math.max(0.7, Math.min(4.2, (0.045 * RPX) / (1 + p[2])));
/**
 * The probe of a panel (--probe): crossings [{ p, top: { tangent, colour }, under: { half, colour }, angle }] that
 * are drawn woven; written as points of the panel and the colour due there.
 */
function writeProbe(name, list, marks) {
  if (!PROBE) return;
  const dots = (marks.cones || []).map((c) => ({ xy: toPanel(c.p), r: dotPx(c.p) * (c.r || 1) }));
  const names = (marks.names || []).map((q) => (q.dir ? [toPanel(q.p)[0] + q.dir[0] * q.off, toPanel(q.p)[1] + q.dir[1] * q.off] : null));
  const out = [];
  for (const c of list) {
    const px = RPX / (1 + c.p[2]);
    if (2 * Math.min(c.topHalf, c.under.half) * px < 5) continue;
    const pts = [];
    for (const f of [-0.85, -0.6, -0.3, 0.3, 0.6, 0.85]) {
      const s = (f * c.under.half) / Math.max(0.25, Math.sin(c.angle)), t = c.tangent;
      const xy = toPanel([Math.cosh(s) * c.p[0] + Math.sinh(s) * t[0], Math.cosh(s) * c.p[1] + Math.sinh(s) * t[1], Math.cosh(s) * c.p[2] + Math.sinh(s) * t[2]]);
      if (dots.some((d) => Math.hypot(d.xy[0] - xy[0], d.xy[1] - xy[1]) < d.r + 2)) continue;
      if (names.some((n) => n && Math.hypot(n[0] - xy[0], n[1] - xy[1]) < 12)) continue;
      // (a name placed the page's way: 8 px past its dot, out from the middle)
      if ((marks.names || []).some((q) => { if (q.dir) return false; const [x, y] = toPanel(q.p), d = Math.hypot(x - SIZE / 2, y - SIZE / 2), u = d > 1 ? [(x - SIZE / 2) / d, (y - SIZE / 2) / d] : [0.6, -0.8], o = dotPx(q.p) + 8; return Math.hypot(x + u[0] * o - xy[0], y + u[1] * o - xy[1]) < 12; })) continue;
      pts.push(xy.map((v) => +v.toFixed(2)));
    }
    if (pts.length) out.push({ pts, top: c.colour, under: c.under.colour });
  }
  fs.mkdirSync(PROBE, { recursive: true });
  fs.writeFileSync(path.join(PROBE, name + '.probe.json'), JSON.stringify({ svg: path.join(FIG, name + '.svg'), crossings: out }));
}
/** The probe list of a curve panel (tools/curves.mjs layoutCurves). */
const probeOfCurves = (res, curves) => res.X.map((x, q) => ({ x, q })).filter(({ q }) => res.status[q] === 'woven').map(({ x, q }) => {
  const T = res.top[q], L = T === x.i ? x.j : x.i;
  return { p: x.p, angle: x.angle, tangent: K.tangentOf(curves[T], x.p), topHalf: curves[T].half, colour: curves[T].colour, under: { half: curves[L].half, colour: curves[L].colour } };
});
/** The probe list of a line panel (lib/draw.mjs panel): its layout's status follows the crossings given a top, in order. */
function probeOfLines(S, res) {
  const colour = new Map(S.classes.map((c) => [c.k, c.colour])), out = [];
  let t = 0;
  res.X.forEach((x, q) => {
    const T = res.answers.top[q];
    if (T < 0) return;
    const st = res.layout.status[t++];
    if (st !== 'woven') return;
    const L = T === x.i ? x.j : x.i, A = res.lines[T], B = res.lines[L], tg = mcross(A.n, x.p), s = Math.sqrt(mdot(tg, tg));
    const angle = Math.acos(Math.min(1, Math.abs(mdot(A.n, B.n))));
    out.push({ p: x.p, angle: Math.PI / 2 - Math.abs(Math.PI / 2 - angle), tangent: tg.map((v) => v / s), topHalf: A.half, colour: colour.get(A.k), under: { half: B.half, colour: colour.get(B.k) } });
  });
  return out;
}
const MADE = 'tools/fig-other-placements.mjs';

function save(name, svg, facts) {
  fs.writeFileSync(path.join(FIG, name + '.svg'), svg);
  fs.writeFileSync(path.join(FIG, name + '.json'), JSON.stringify({ file: name + '.svg', ...facts, made: MADE }, null, 2) + '\n');
  console.log(`${name}: ${facts.bytes} bytes; crossings ${facts.crossings}, woven ${facts.woven}, unresolved ${facts.unresolved}, defects ${facts.defects ? facts.defects.bad + '/' + facts.defects.pairs : '-'}`);
}

/** eps of every motion near the middle on an interlacing of lines (lib/geometry.mjs actionOf). */
function epsOfLines(S, lines, X, top, { far = 2.4, Rx = 2 } = {}) {
  const M = motionsOf(S, { far }), t = { motions: M.length, plus: 0, minus: 0, mixed: 0, untested: 0, lost: 0 };
  for (const m of M) {
    const a = actionOf({ lines, R: S.R }, X, top, m.g, { Rx });
    t.lost += a.lost;
    if (Number.isNaN(a.eps)) t.mixed++; else if (a.eps > 0) t.plus++; else if (a.eps < 0) t.minus++; else t.untested++;
  }
  t.descends = t.minus === 0 && t.mixed === 0 && t.plus > 0;
  return t;
}
/** eps of every motion near the middle on an interlacing of curves (tools/curves.mjs actionOnCurves). */
function epsOfCurves(S, curves, X, top, { far = 2.4, Rx = 2 } = {}) {
  const M = motionsOf(S, { far }), t = { motions: M.length, plus: 0, minus: 0, mixed: 0, untested: 0, lost: 0 };
  for (const m of M) {
    const a = K.actionOnCurves(curves, X, top, m.g, { Rx });
    t.lost += a.lost;
    if (Number.isNaN(a.eps)) t.mixed++; else if (a.eps > 0) t.plus++; else if (a.eps < 0) t.minus++; else t.untested++;
  }
  t.descends = t.minus === 0 && t.mixed === 0 && t.plus > 0 && t.lost === 0;
  return t;
}
/** How many orbits the points make (lib/geometry.mjs orbitsOf), taking those within its reach. */
function orbitCount(S, pts) {
  const probe = orbitsOf(S, [[0, 0, 1]]), zr = Math.cosh(probe.reach - 0.05), inside = pts.filter((p) => p[2] <= zr);
  const o = orbitsOf(S, inside);
  return { orbits: o.count, points: inside.length, reach: r4(o.reach) };
}
/** The least distance between two of the crossings within Rx of the middle. */
function leastApart(X, Rx = 2.5) {
  const z = Math.cosh(Rx), P = X.filter((x) => x.p[2] <= z).map((x) => x.p);
  let least = Infinity;
  for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) { const d = -mdot(P[a], P[b]); if (d < least) least = d; }
  return Math.acosh(Math.max(1, least));
}
/** Offsets at which three plies (curves at one distance from three lines) pass through one point, near the middle: the distances of the points at one distance from three lines, all choices of sides. */
function tripleOffsets(lines, Rx = 2.2) {
  const near = lines.filter((l) => Math.abs(l.n[2]) < Math.sinh(Rx + 0.6)), out = [];
  for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) for (let c = b + 1; c < near.length; c++) {
    for (const [sb, sc] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const A = near[a].n, B = near[b].n.map((u) => u * sb), C = near[c].n.map((u) => u * sc);
      const x = mcross([A[0] - B[0], A[1] - B[1], A[2] - B[2]], [A[0] - C[0], A[1] - C[1], A[2] - C[2]]);
      if (!(-mdot(x, x) > 1e-18)) continue;
      const p = unitPt(x);
      if (p[2] <= Math.cosh(Rx)) out.push(Math.abs(Math.asinh(mdot(p, A))));
    }
  }
  return distinctOf(out).map(r5);
}
/** The plies of a scene's lines: each line's two curves at distance delta, in its class's colour and type. */
function pliesOf(S, delta, half) {
  const out = [];
  S.lines.forEach((l, i) => {
    const c = S.classes.find((q) => q.k === l.k);
    for (const s of [1, -1]) out.push(K.equiCurve(l.n, s * delta, { k: l.k, colour: c.colour, type: c.type, half, line: i, ply: s }));
  });
  return out;
}
/**
 * delta and the half-width for plies: the widest band (up to 0.11) at which the plies of a line stay apart with
 * their gaps (delta - 1.34 w >= gap + half a px at the middle) and every cyclic triple has D > 1.15 (1.34 w + gap). Scanned over
 * [lo, hi] by `step`, then by step / 20 within a step of the best. -> { delta, w, D, scan: { lo, hi, widest } }
 */
function pliesFit(S, rule, { lo = 0.02, hi = 0.4, step = 0.01 } = {}) {
  const at = (delta) => {
    const curves = pliesOf(S, delta, 0.1), X = K.crossingsOfCurves(curves, 2.6), top = K.answersOfCurves(curves, X, rule);
    const cyc = K.curveTriples(curves, X, top, { span: 1.2, Rx: 2.2, Dmax: 0.6 }).filter((t) => t.cyclic);
    const D = cyc.length ? cyc[0].D : Infinity;
    return { delta, D, w: Math.min(0.11, (delta - HGAP - 0.5 * PX) / RIM, (D / 1.15 - HGAP) / RIM) };
  };
  let best = null;
  for (let j = 0; lo + j * step <= hi + 1e-9; j++) { const t = at(+(lo + j * step).toFixed(6)); if (!best || t.w > best.w + 1e-9) best = t; }
  const widest = best.w;
  for (let j = -20; j <= 20; j++) { const d = +(best.delta + (j * step) / 20).toFixed(6); if (d <= 0) continue; const t = at(d); if (t.w > best.w + 1e-9) best = t; }
  return { ...best, scan: { lo, hi, step, widestOnTheCoarseScan: r4(widest) } };
}
/**
 * Names at the copy of each cone point nearest the middle, and every copy as a dot (the page's marks). With `curves`,
 * a dot that would reach a band's dark edge is made smaller, to stop half a px short of it (two-ply: the cone point
 * of order 2 sits in the small square its four crossings make, and the page's dot would cover them).
 */
function marksOf(S, { names = true, curves = null } = {}) {
  const dotAt = (p) => Math.max(0.7, Math.min(4.2, (0.045 * RPX) / (1 + p[2])));
  const fit = (p) => {
    if (!curves) return 1;
    const clear = Math.min(...curves.map((C) => Math.abs(K.distTo(C, p)) - RIM * C.half)), px = (clear * RPX) / (1 + p[2]);
    return clear > 0 ? Math.min(1, Math.max(0.25, (px - 0.5) / dotAt(p))) : 1;
  };
  const out = { cones: S.cones.map((q) => ({ p: q.p, r: fit(q.p) })), names: [] };
  if (names) for (const [letter, q] of Object.entries(nearestCopies(S))) if (!q.cusp) out.names.push(curves ? { ...nameSpot(q.p, curves, out.cones), text: letter } : { p: q.p, text: letter });
  return out;
}
/**
 * Where a point's name goes when bands are close round it: the nearest spot (out from its dot, by 1 px and 10
 * degree steps) where the name (about 8 px round its middle, with its 3 px ground stroke) stays 1 px off every band's
 * dark edge and every other dot, inside the disc; the page's own spot (out from the middle, 8 px past the dot) when
 * that is clear. -> { p, dir, off }
 */
function nameSpot(p, curves, cones) {
  const cx = SIZE / 2, cy = SIZE / 2, X = (q) => [cx + (RPX * q[0]) / (1 + q[2]), cy - (RPX * q[1]) / (1 + q[2])];
  const toH = (x, y) => { const u = (x - cx) / RPX, v = -(y - cy) / RPX, s = u * u + v * v; return s >= 1 ? null : [(2 * u) / (1 - s), (2 * v) / (1 - s), (1 + s) / (1 - s)]; };
  const dotAt = (q) => Math.max(0.7, Math.min(4.2, (0.045 * RPX) / (1 + q[2])));
  const [px, py] = X(p), r = dotAt(p);
  const clear = (x, y) => {
    if (Math.hypot(x - cx, y - cy) > RPX - 10) return false;
    const h = toH(x, y);
    if (!h) return false;
    for (const C of curves) if (((Math.abs(K.distTo(C, h)) - RIM * C.half) * RPX) / (1 + h[2]) < 9) return false;
    for (const c of cones) { const [qx, qy] = X(c.p); if (Math.hypot(qx - px, qy - py) > 0.5 && Math.hypot(qx - x, qy - y) < 9 + dotAt(c.p) * c.r) return false; }
    return true;
  };
  const d0 = Math.hypot(px - cx, py - cy), u0 = d0 > 1 ? [(px - cx) / d0, (py - cy) / d0] : [0.6, -0.8];
  if (clear(px + u0[0] * (r + 8), py + u0[1] * (r + 8))) return { p, dir: u0, off: r + 8 };
  for (let off = r + 6; off <= 60; off += 1) {
    let best = null;
    for (let a = 0; a < 36; a++) {
      const t = (a * Math.PI) / 18, u = [Math.cos(t), Math.sin(t)];
      if (!clear(px + u[0] * off, py + u[1] * off)) continue;
      const turn = Math.acos(Math.max(-1, Math.min(1, u[0] * u0[0] + u[1] * u0[1])));
      if (!best || turn < best.turn) best = { u, turn };
    }
    if (best) return { p, dir: best.u, off };
  }
  return { p, dir: u0, off: r + 8 };
}
/** Facts common to curve panels. */
function curveFacts(res, curves, extra = {}) {
  const st = res.stats, inView = res.X.map((x, q) => q);
  const woven = res.status.filter((s) => s === 'woven').length;
  return {
    crossings: st.crossings, woven, fused: st.fused, leftAsPile: st.undefinedAt, nearRim: st.nearRim, unresolved: st.unresolved.length,
    unresolvedWhy: st.unresolved.reduce((a, u) => ((a[u.why] = (a[u.why] || 0) + 1), a), {}),
    patched: st.patched, agree: st.agree, bands: st.bands, leftOut: st.leftOut, base: st.order, view: r4(st.Rview), gap: GAP,
    ...extra, elements: res.elements, bytes: res.bytes,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// seals and two-ply on 2223, seals on 22222

let S2 = null;
const S2of = () => S2 || (S2 = sceneOf('2223', { seed: 0, classes: 'shortestPerType' }));

/** A seal panel's own facts: the classes as seals (the cone points on each), lines through a point, crossings at cone points, orbits, eps. */
function sealFacts(S, res) {
  const X25 = crossingsOf(res.lines, 2.5), V = verticesOf(X25);
  const order2 = S.cones.filter((q) => q.order === 2);
  let atOrder2 = 0;
  for (const x of X25) if (order2.some((q) => dist(q.p, x.p) < 1e-6)) atOrder2++;
  const onWhat = S.classes.map((c) => ({ k: c.k, len: r4(c.len), typeName: c.typeName, colourName: c.colourName, on: [...Array(S.nF).keys()].filter((f) => (c.on >> f) & 1).map((f) => LETTERS[f]).join('') }));
  const eps = epsOfLines(S, res.lines, res.X, res.answers.top);
  const orb = orbitCount(S, X25.map((x) => x.p));
  return { seals: onWhat, crossingsWithin: { radius: 2.5, crossings: X25.length, atConePointsOfOrder2: atOrder2 }, mostLinesThroughAPoint: V.most, crossingOrbits: orb, eps };
}
/** Where the crossings of a seal panel lie, in words that say only what was counted. */
const atConeWords = (own) => {
  const a = own.crossingsWithin.atConePointsOfOrder2, n = own.crossingsWithin.crossings;
  return `${a === n ? 'every crossing within 2.5 of the middle is at a cone point of order 2' : `${a} of the ${n} crossings within 2.5 of the middle are at cone points of order 2`} (${a} of ${n}), ${own.mostLinesThroughAPoint === 2 ? 'two lines through each' : `up to ${own.mostLinesThroughAPoint} lines through one point`}`;
};
const alikeWords = (d, what) => `${d.bad === 0 ? `alternating along every ${what}` : `NOT alternating along every ${what}`} (${d.bad} of ${d.pairs} neighbours alike)`;

if (make('seal-2223')) {
  const S = S2of();
  const res = panel(S, alternating(), { names: true, id: 'seal2223', label: '2223 at its default: the three seals, one through each two of the three cone points of order 2, as bands in the Poincaré disc woven alternately over and under.' });
  const own = sealFacts(S, res);
  const tri = own.seals.map((s) => s.on).sort().join(' ');
  const note = `${res.facts.note ? res.facts.note + '; ' : ''}the shortest class of each type is a seal: ${own.seals.map((s) => s.on).join(', ')} (${tri === 'PQ PR QR' ? 'the triangle through P, Q, R, the cone points of order 2' : 'not the expected triangle'}); ${atConeWords(own)}; eps +1 for ${own.eps.plus} of ${own.eps.motions} motions near the middle, -1 for ${own.eps.minus}: the alternating weave ${own.eps.descends ? 'descends to the orbifold' : 'does not descend'}; ${own.crossingOrbits.orbits} orbits of crossings`;
  writeProbe('seal-2223', probeOfLines(S, res), marksOf(S));
  save('seal-2223', res.svg, { ...res.facts, ...own, note });
}

if (make('seal-22222')) {
  const S = sceneOf('22222', { seed: 0, classes: 5 });
  const res = panel(S, alternating(), { names: true, id: 'seal22222', label: '22222 at its default: its five shortest classes, the seals that make a pentagon through the five cone points of order 2, as bands in the Poincaré disc woven alternately over and under.' });
  const own = sealFacts(S, res);
  // (the seals as edges between the cone points they run through: a pentagon if every point has two and they close up)
  const deg = new Map(), ok = own.seals.every((s) => s.on.length === 2);
  for (const s of own.seals) for (const L of s.on) deg.set(L, (deg.get(L) || 0) + 1);
  const pentagon = ok && deg.size === 5 && [...deg.values()].every((d) => d === 2);
  const angles = res.X.filter((x) => x.p[2] < Math.cosh(2.5)).map((x) => Math.acos(Math.min(1, Math.abs(mdot(res.lines[x.i].n, res.lines[x.j].n)))) * 180 / Math.PI);
  const lens = distinctOf(own.seals.map((s) => s.len));
  const note = `${res.facts.note ? res.facts.note + '; ' : ''}the five classes are seals ${own.seals.map((s) => s.on).join(', ')}, ${lens.length === 1 ? `all of length ${lens[0]}` : `of lengths ${lens.join(', ')}`}${pentagon ? ': a pentagon, each cone point of order 2 on two of them' : ': NOT a pentagon'}; ${atConeWords(own)}, crossing at ${Math.min(...angles).toFixed(3)} to ${Math.max(...angles).toFixed(3)} degrees; eps +1 for ${own.eps.plus} of ${own.eps.motions} motions, -1 for ${own.eps.minus}: ${own.eps.descends ? 'descends' : 'does not descend'}; ${own.crossingOrbits.orbits} orbits of crossings`;
  writeProbe('seal-22222', probeOfLines(S, res), marksOf(S));
  save('seal-22222', res.svg, { ...res.facts, ...own, pentagon, crossingAngles: { least: r4(Math.min(...angles)), most: r4(Math.max(...angles)) }, note });
}

if (make('twoply-2223')) {
  const S = S2of(), rule = K.altRule();
  const fit = pliesFit(S, rule);
  const delta = +fit.delta.toFixed(4), half = Math.floor(fit.w * 1e4) / 1e4;
  const curves = pliesOf(S, delta, half);
  const marks = marksOf(S, { curves });
  const res = K.panelCurves(curves, rule, { marks, id: 'twoply2223', label: `2223 at its default: each of the three seals replaced by its two curves at distance ${delta}, as bands woven alternately over and under, four crossings round each cone point of order 2 where two seals cross.` });
  const X = res.X, top = res.top;
  const defects = K.alternationDefectsCurves(curves, X, top);
  const tri = K.curveTriples(curves, X, top, { span: 1.2, Rx: 2.5, Dmax: 0.8 }), cyc = tri.filter((t) => t.cyclic);
  // round each copy of a cone point of order 2 within 2 of the middle: its nearest crossings (the fourth and the fifth
  // nearest, to see four round it and the next farther off), and that no ply passes through it
  const round = S.cones.filter((q) => q.order === 2 && q.p[2] < Math.cosh(2)).map((q) => {
    const ds = X.map((x) => dist(x.p, q.p)).sort((u, v) => u - v);
    return { fourth: ds[3], fifth: ds[4], onCurve: curves.some((C) => Math.abs(K.distTo(C, q.p)) < 1e-6) };
  });
  const fourthMost = Math.max(...round.map((r) => r.fourth)), fifthLeast = Math.min(...round.map((r) => r.fifth));
  const counts = fifthLeast > fourthMost ? [4] : ['not four apart'];
  const least = leastApart(X, 2.5), offs = tripleOffsets(S.lines);
  const eps = epsOfCurves(S, curves, X, top);
  const orb = orbitCount(S, X.filter((x) => x.p[2] < Math.cosh(2.5)).map((x) => x.p));
  const extra = {
    sig: S.sig, state: S.state, address: S.address, rule: rule.ruleName, ruleWords: 'woven alternately over and under (the checkerboard rule on the plies)',
    delta, half, classes: S.classes.map((c) => ({ k: c.k, len: r4(c.len), type: c.type, typeName: c.typeName, colour: c.colour, colourName: c.colourName, half, lines: c.lines, plies: 2 * c.lines, plyLen: r4(c.len * Math.cosh(delta)) })),
    leastCrossingDistance: r4(least), offsetsWhereThreePliesMeet: offs.slice(0, 4),
    roundConePointsOfOrder2: { copies: round.length, crossingsEach: counts[0], fourthNearestAtMost: r4(fourthMost), fifthNearestAtLeast: r4(fifthLeast), onAPly: round.filter((r) => r.onCurve).length },
    fit: { scan: fit.scan, widest: r5(fit.w), drawn: half, at: r4(fit.delta), clearance: r4(fit.D) },
    cyclicTriples: { count: cyc.length, leastD: r4(cyc.length ? cyc[0].D : Infinity), rho: r4(cyc.length ? cyc[0].D / (RIM * half + HGAP) : Infinity) },
    defects, eps, crossingOrbits: orb,
    coneDots: { order2Scale: r4(Math.min(...marks.cones.map((c) => c.r))), why: 'the dot of a cone point of order 2 made smaller so it sits in the square of its four crossings, half a px short of the bands' },
  };
  const note = `two-ply at delta ${delta}, half-width ${half}: the widest band at which the two plies of a seal stay ${(2 * (delta - RIM * half) * RPX / 2).toFixed(1)} px apart at the middle and every cyclic triple keeps its drawn bands apart (least clearance ${extra.cyclicTriples.leastD} = ${extra.cyclicTriples.rho} times the drawn reach); the widest on a scan of delta from ${fit.scan.lo} to ${fit.scan.hi} is ${r5(fit.w)}, drawn as ${half}${fit.w < 0.085 ? ', so the half-width 0.085 fits at no delta of the scan' : ''}; each copy of a cone point of order 2 within 2 of the middle (${round.length} copies) has ${counts[0]} crossings round it, within ${r4(fourthMost)}, the next at ${r4(fifthLeast)} or more, ${round.filter((r) => r.onCurve).length ? 'A PLY THROUGH IT' : 'no ply through it'}; the least distance between two crossings is ${r4(least)} (within 2.5 of the middle); three plies pass through one point at delta ${offs.slice(0, 2).join(' and ')}; ${alikeWords(defects, 'ply')}; eps +1 for ${eps.plus} of ${eps.motions} motions, -1 for ${eps.minus}, ${eps.lost} crossings lost: ${eps.descends ? 'descends' : 'does not descend'}; ${orb.orbits} orbits of crossings`;
  writeProbe('twoply-2223', probeOfCurves(res, curves), marks);
  save('twoply-2223', res.svg, { ...curveFacts(res, curves, extra), note });
}

// ---------------------------------------------------------------------------------------------------------------
// rings round the cone points of 3333

/** Distances between copies of points near the middle: the least (first tangency at half), the least circumradius of three (three circles through a point), the least radius at which three discs share a point (smallest enclosing circle). */
function pointGeometry(P, Rx = 3) {
  const near = P.filter((p) => p[2] < Math.cosh(Rx));
  let d1 = Infinity;
  const ds = [];
  for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) { const d = dist(near[a], near[b]); ds.push(d); if (d < d1) d1 = d; }
  const distinct = distinctOf(ds);
  let circ = Infinity, encl = Infinity;
  for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) {
    if (dist(near[a], near[b]) > 3) continue;
    for (let c = b + 1; c < near.length; c++) {
      if (dist(near[a], near[c]) > 3 || dist(near[b], near[c]) > 3) continue;
      const A = near[a], B = near[b], C = near[c];
      const x = mcross([A[0] - B[0], A[1] - B[1], A[2] - B[2]], [A[0] - C[0], A[1] - C[1], A[2] - C[2]]);
      let r = Infinity;
      if (-mdot(x, x) > 1e-18) { const p = unitPt(x); r = dist(p, A); if (r < circ) circ = r; }
      // smallest enclosing: half the longest side if the third lies in that disc, else the circumradius
      const sides = [[A, B, C], [A, C, B], [B, C, A]].map(([u, v, w]) => ({ d: dist(u, v), u, v, w })).sort((s, t) => t.d - s.d);
      const L = sides[0], m = unitPt([L.u[0] + L.v[0], L.u[1] + L.v[1], L.u[2] + L.v[2]]);
      const e = dist(m, L.w) <= L.d / 2 + 1e-12 ? L.d / 2 : r;
      if (e < encl) encl = e;
    }
  }
  return { d1, distances: distinct.slice(0, 4), circumradius: circ, enclosing: encl };
}

let R3 = null;
function rings() {
  if (R3) return R3;
  const S = sceneOf('3333', { seed: 0, classes: 'shortestPerType', R: 5.4 });
  const g = pointGeometry(S.cones.map((q) => q.p));
  const tangency = g.d1 / 2, triple = g.circumradius, r = (tangency + triple) / 2, half = 0.085;
  const colour = new Map(S.features.filter((x) => x.letter).map((x) => [x.letter, x.color]));
  const curves = S.cones.map((q) => K.circleCurve(q.p, r, { k: q.letter, f: q.f, colour: colour.get(q.letter), half, letter: q.letter }));
  return (R3 = { S, g, tangency, triple, r, half, curves, colour });
}
function ringPanel(name, rule, ruleWords, label) {
  const { S, g, tangency, triple, r, half, curves, colour } = rings();
  const res = K.panelCurves(curves, rule, { marks: marksOf(S), id: name.replace(/-/g, ''), label });
  writeProbe(name, probeOfCurves(res, curves), marksOf(S));
  const X = res.X, top = res.top;
  const pairs = K.pairsOf(X, top);
  // (alternation along each ring that lies wholly where crossings were listed)
  const defects = K.alternationDefectsCurves(curves, X, top, (i) => K.farthestFromMiddle(curves[i]) < res.Rview - 0.05);
  // no point in three discs: each crossing lies outside every third disc
  let inThird = 0;
  for (const x of X) for (let k = 0; k < curves.length; k++) if (k !== x.i && k !== x.j && K.distTo(curves[k], x.p) > -1e-9) { inThird++; break; }
  const eps = epsOfCurves(S, curves, X, top);
  const lensWidth = 2 * r - g.d1, gapNext = g.distances[1] - 2 * r;
  const facts = {
    sig: S.sig, state: S.state, address: S.address, rule: rule.ruleName, ruleWords, classes: [],
    // (no class of geodesics is drawn: the curves, one circle round each cone point, its length in the plane 2 pi
    // sinh r and on the orbifold that over the order)
    curves: S.features.filter((x) => x.letter).map((x) => { const order = (S.points.find((q) => q.letter === x.letter) || {}).order; return { letter: x.letter, kind: 'circle', order, radius: r5(r), lenInPlane: r4(2 * Math.PI * Math.sinh(r)), len: r4((2 * Math.PI * Math.sinh(r)) / order), colour: x.color, colourName: colourName(x.color) }; }),
    radius: r5(r), half, firstTangency: r5(tangency), firstTripleRadius: r5(triple), firstThreeDiscsMeet: r5(g.enclosing),
    copyDistances: g.distances.map(r5), lensWidth: r5(lensWidth), gapToNextNeighbour: r5(gapNext), crossingsInAThirdDisc: inThird,
    pairs, defects, eps,
  };
  return { res, facts, X, top };
}

if (make('rings-pile') || make('rings-alternating') || make('rings-chain')) {
  const { r, tangency, triple } = rings();
  const words = `circles of radius ${r.toFixed(3)} round every cone point (between the first tangency ${tangency.toFixed(5)} and the first radius ${triple.toFixed(5)} at which three pass through a point)`;
  const P = ringPanel('rings-pile', K.pileRule((C) => -C.f, 'pile by feature (P, Q, R, S from the top)'), 'piled by feature as the page\'s Rings: P over Q over R over S everywhere',
    `3333 at its default: ${words}, piled by cone point as the page's Rings piles them, P over Q over R over S, so that no two are linked.`);
  const A = ringPanel('rings-alternating', K.altRule(), 'woven alternately over and under (the checkerboard rule)',
    `3333 at its default: ${words}, woven by the checkerboard rule, alternately over and under along every ring.`);
  const C = ringPanel('rings-chain', K.handedRule(1), 'each ring run anticlockwise; on top at a crossing the ring whose disc the other enters',
    `3333 at its default: ${words}, each on top where the other ring enters its disc, so every overlapping pair is linked.`);
  // the alternating rule against the handedness rule, crossing by crossing (the same crossings: one list of curves)
  let same = 0, opposite = 0;
  A.top.forEach((t, q) => { if (t === C.top[q]) same++; else opposite++; });
  const cmp = { crossings: A.top.length, alternatingAgreesWithHandedness: same, alternatingOpposesHandedness: opposite };
  const common = (F) => `radius ${F.radius}: lens of two neighbours ${F.lensWidth} wide, gap to the next neighbour ${F.gapToNextNeighbour}; ${F.crossingsInAThirdDisc} crossings lie in a third disc; first three discs share a point at radius ${F.firstThreeDiscsMeet}`;
  const epsWords = (e) => `eps +1 for ${e.plus} of ${e.motions} motions, -1 for ${e.minus}${e.lost ? `, ${e.lost} crossings lost` : ''}: ${e.descends ? 'descends' : 'does not descend'}`;
  const pairWords = (p) => `${p.linked} pairs linked, ${p.stacked} stacked (of the pairs that cross twice in view; ${p.other} cross once in view)`;
  const allLink = A.facts.crossingsInAThirdDisc === 0 && A.facts.pairs.stacked === 0;
  const turned = opposite === A.top.length ? `at every crossing (${opposite}) it is the handedness rule turned over: rings-chain with every crossing reversed` : `it agrees with the handedness rule at ${same} of ${A.top.length} crossings`;
  save('rings-pile', P.res.svg, { ...curveFacts(P.res, [], P.facts), note: `${common(P.facts)}; pile: ${pairWords(P.facts.pairs)}; ${epsWords(P.facts.eps)}` });
  save('rings-alternating', A.res.svg, { ...curveFacts(A.res, [], { ...A.facts, againstHandedness: cmp }), note: `${common(A.facts)}; checkerboard: ${pairWords(A.facts.pairs)}${allLink ? ': with no crossing in a third disc a ring enters and leaves the discs it meets in turn, so alternation along it is the handedness rule or its reverse, and every overlapping pair links' : ''}; ${turned}; ${alikeWords(A.facts.defects, 'ring wholly in view')}; ${epsWords(A.facts.eps)}` });
  save('rings-chain', C.res.svg, { ...curveFacts(C.res, [], C.facts), note: `${common(C.facts)}; handedness: ${pairWords(C.facts.pairs)}; ${alikeWords(C.facts.defects, 'ring wholly in view')}; ${epsWords(C.facts.eps)}` });
}

// ---------------------------------------------------------------------------------------------------------------
// horocycles round the cusps of iiii

if (make('horo-iiii')) {
  const S = sceneOf('iiii', { seed: 0, R: 5.4 });
  // every copy of every cusp, as the null vector of its horocycle of length 1 (pattern.js `ideal`); the list is taken
  // at R 6.4 and checked against R 5.6 for the copies whose horocycles are drawn
  const ideal = (R) => patternScene(S.m, R).ideal;
  const I = ideal(6.4), I2 = ideal(5.6);
  // the normalization: a parabolic motion fixing a cusp moves the points of { -<x, X> = 1 } by an arc of length 1
  const M = motionsOf(S, { far: 2.5 });
  const lengths = [];
  for (const c of I.filter((c) => c.X[2] < 6)) {
    for (const m of M) {
      if (m.type !== 'parabolic') continue;
      const gX = [m.g[0] * c.X[0] + m.g[1] * c.X[1] + m.g[2] * c.X[2], m.g[3] * c.X[0] + m.g[4] * c.X[1] + m.g[5] * c.X[2], m.g[6] * c.X[0] + m.g[7] * c.X[1] + m.g[8] * c.X[2]];
      if (Math.abs(gX[0] - c.X[0]) + Math.abs(gX[1] - c.X[1]) + Math.abs(gX[2] - c.X[2]) > 1e-7 * c.X[2]) continue;
      // the point of the horocycle of length 1 nearest the middle, and its image
      const t = Math.log(c.X[2]), u = [c.X[0] / c.X[2], c.X[1] / c.X[2]], x = [Math.sinh(t) * u[0], Math.sinh(t) * u[1], Math.cosh(t)];
      const y = [m.g[0] * x[0] + m.g[1] * x[1] + m.g[2] * x[2], m.g[3] * x[0] + m.g[4] * x[1] + m.g[5] * x[2], m.g[6] * x[0] + m.g[7] * x[1] + m.g[8] * x[2]];
      lengths.push(2 * Math.sinh(dist(x, y) / 2));
    }
  }
  const unitStep = Math.min(...lengths);
  // touching: two horocycles of length l round X and Y touch when l^2 = -<X, Y> / 2; three pass through a point x when -<x, X_i> = l for three
  const near = I.filter((c) => c.X[2] < 40);
  const pairL = [];
  for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) pairL.push(Math.sqrt(-mdot(near[a].X, near[b].X) / 2));
  const pairDistinct = distinctOf(pairL);
  let tripleL = Infinity;
  for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) for (let c = b + 1; c < near.length; c++) {
    const A = near[a].X, B = near[b].X, C = near[c].X;
    const x = mcross([A[0] - B[0], A[1] - B[1], A[2] - B[2]], [A[0] - C[0], A[1] - C[1], A[2] - C[2]]);
    if (!(-mdot(x, x) > 1e-18)) continue;
    const p = unitPt(x), l = -mdot(p, A);
    if (l > 0 && l < tripleL) tripleL = l;
  }
  const touch = pairDistinct[0], next = Math.min(pairDistinct[1], tripleL), l = Math.sqrt(touch * next), half = 0.1;
  const colour = new Map(S.features.filter((x) => x.letter).map((x) => [x.letter, x.color]));
  const curves = I.map((c) => K.horoCurve(c.X, l, { k: LETTERS[c.f], f: c.f, colour: colour.get(LETTERS[c.f]), half, letter: LETTERS[c.f] }));
  const rule = K.handedRule(1);
  const res = K.panelCurves(curves, rule, { marks: {}, id: 'horoiiii', label: `iiii at its default: horocycles of length ${l.toFixed(3)} round every cusp, past the length ${touch.toFixed(3)} at which neighbours touch, each on top where the other horocycle enters it, so every overlapping pair is linked.` });
  // completeness: every horocycle drawn from the list at R 6.4 is in the list at R 5.6 too (so the walk is not cut short)
  const drawnX = res.drawn.map((d, i) => (d ? curves[i].v : null)).filter(Boolean);
  const missing = drawnX.filter((X) => !I2.some((c) => Math.abs(c.X[0] - X[0]) + Math.abs(c.X[1] - X[1]) + Math.abs(c.X[2] - X[2]) < 1e-6 * X[2])).length;
  const X = res.X, top = res.top, pairs = K.pairsOf(X, top), defects = K.alternationDefectsCurves(curves, X, top);
  let inThird = 0;
  for (const x of X) for (let k = 0; k < curves.length; k++) if (k !== x.i && k !== x.j && K.distTo(curves[k], x.p) > -1e-9) { inThird++; break; }
  const eps = epsOfCurves(S, curves, X, top);
  const lens = 2 * Math.log(l / touch), gapNext = 2 * Math.log(next / l);
  const facts = {
    sig: S.sig, state: S.state, address: S.address, rule: rule.ruleName, ruleWords: 'each horocycle run with its cusp on its left; on top at a crossing the one the other enters', classes: [],
    // (no class of geodesics is drawn: the curves, one horocycle round each cusp, of length l on the orbifold)
    curves: S.features.filter((x) => x.letter).map((x) => ({ letter: x.letter, kind: 'horocycle', len: r5(l), colour: x.color, colourName: colourName(x.color) })),
    length: r5(l), half, touchingLength: r5(touch), nextLength: r5(next), nextPairLength: r5(pairDistinct[1]), firstTripleLength: r5(tripleL), lensWidth: r5(lens), gapToNextNeighbour: r5(gapNext),
    horocycleOfLength1Step: r5(unitStep), cuspCopiesListed: I.length, drawnMissingAtSmallerR: missing, crossingsInAThirdHorodisc: inThird, pairs, defects, eps,
  };
  const note = `horocycles of length ${l.toFixed(5)} (the touching length ${touch.toFixed(5)} times the next, ${next.toFixed(5)}, square-rooted; the length 1 checked: a parabolic motion of the group moves the horocycle of length 1 by an arc of ${unitStep.toFixed(6)}); lens ${lens.toFixed(4)} wide, gap to the next neighbour ${gapNext.toFixed(4)}; ${inThird} crossings lie in a third horodisc; ${pairs.linked} pairs linked, ${pairs.stacked} stacked (of the pairs that cross twice in view; ${pairs.other} cross once in view); ${alikeWords(defects, 'horocycle')}; eps +1 for ${eps.plus} of ${eps.motions} motions, -1 for ${eps.minus}${eps.lost ? `, ${eps.lost} crossings lost` : ''}: ${eps.descends ? 'descends' : 'does not descend'}; the cusps are on the rim: no mark; horocycles taken from ${I.length} cusp copies (a walk out to R 6.4), ${missing === 0 ? 'every drawn one already in the walk to R 5.6' : `${missing} drawn ones NOT in the walk to R 5.6`}`;
  writeProbe('horo-iiii', probeOfCurves(res, curves), {});
  save('horo-iiii', res.svg, { ...curveFacts(res, curves, facts), note });
}

// ---------------------------------------------------------------------------------------------------------------
// the equidistants of the three classes of 3333

if (make('equi-3333')) {
  const S = sceneOf('k=3333&p=01a.a23&c=2.85668_0.25_0', { classes: 'shortestPerType' }), rule = K.cycleRule(1);
  const offs = tripleOffsets(S.lines);
  // (past the least offset at which three plies meet, where the cycle by type was found alternating along every ply,
  // which the facts count again;
  // below it, for the facts, the widest band too)
  const below = pliesFit(S, rule, { lo: 0.02, hi: +(offs[0] - 0.005).toFixed(3) });
  const fit = pliesFit(S, rule, { lo: +(offs[0] + 0.005).toFixed(3), hi: 0.45 });
  const delta = +fit.delta.toFixed(4), half = Math.floor(fit.w * 1e4) / 1e4;
  const curves = pliesOf(S, delta, half);
  const res = K.panelCurves(curves, rule, { marks: marksOf(S, { names: false }), id: 'equi3333', label: `3333 at Length 2.85668 and Twist one quarter: each of the three shortest classes replaced by its two curves at distance ${delta}, six curves woven in a cycle by type, each type over one and under the other.` });
  const X = res.X, top = res.top;
  const defects = K.alternationDefectsCurves(curves, X, top);
  const tri = K.curveTriples(curves, X, top, { span: 1.2, Rx: 2.5, Dmax: 0.8 }), cyc = tri.filter((t) => t.cyclic);
  const fused = [...top].filter((t) => t === -1).length;
  const eps = epsOfCurves(S, curves, X, top);
  const least = leastApart(X, 2.5);
  const types = S.classes.map((c) => c.type), cycleWords = [0, 1, 2].map((t) => { const c = S.classes.find((q) => q.type === t), d = S.classes.find((q) => q.type === (t + 1) % 3); return `${c.colourName} over ${d.colourName}`; }).join(', ');
  const facts = {
    sig: S.sig, state: S.state, address: S.address, rule: rule.ruleName, ruleWords: `woven in a cycle by type (${cycleWords})`,
    delta, half, classes: S.classes.map((c) => ({ k: c.k, len: r4(c.len), type: c.type, typeName: c.typeName, colour: c.colour, colourName: c.colourName, half, lines: c.lines, plies: 2 * c.lines, plyLen: r4(c.len * Math.cosh(delta)) })),
    offsetsWhereThreePliesMeet: offs.slice(0, 4), leastCrossingDistance: r4(least), sameTypeCrossings: fused,
    cyclicTriples: { count: cyc.length, leastD: r4(cyc.length ? cyc[0].D : Infinity), rho: r4(cyc.length ? cyc[0].D / (RIM * half + HGAP) : Infinity) },
    defects, eps, fit: { scan: fit.scan, widest: r5(fit.w), drawn: half, at: r4(fit.delta), clearance: r4(fit.D) },
    fitBelowTheFirstTriple: { scan: below.scan, widest: r5(below.w), at: r4(below.delta), clearance: r4(below.D) },
  };
  const note = `the three classes (${S.classes.map((c) => c.len.toFixed(5)).join(', ')}; types ${types.join(', ')}) each replaced by its two curves at delta ${delta}, past ${offs[0]}, the least offset at which three plies pass through one point; half-width ${half}, the widest at which the two plies of a class stay apart and every cyclic triple keeps its drawn bands apart, rounded down (least clearance ${facts.cyclicTriples.leastD} = ${facts.cyclicTriples.rho} times the drawn reach); the widest on a scan of delta from ${fit.scan.lo} to ${fit.scan.hi} is ${r5(fit.w)}, and below ${offs[0]} (scan ${below.scan.lo} to ${below.scan.hi}) ${r5(below.w)} at delta ${r4(below.delta)}${Math.max(fit.w, below.w) < 0.085 ? ': the half-width 0.085 fits at no delta of the scans' : ''}; ${fused === 0 ? 'no two plies of one type cross' : `${fused} crossings of plies of one type`}; the cycle by type, ${alikeWords(defects, 'ply')}; least distance between two crossings ${r4(least)}; eps +1 for ${eps.plus} of ${eps.motions} motions, -1 for ${eps.minus}${eps.lost ? `, ${eps.lost} crossings lost` : ''}: ${eps.descends ? 'descends' : 'does not descend'}`;
  writeProbe('equi-3333', probeOfCurves(res, curves), marksOf(S, { names: false }));
  save('equi-3333', res.svg, { ...curveFacts(res, curves, facts), note });
}
