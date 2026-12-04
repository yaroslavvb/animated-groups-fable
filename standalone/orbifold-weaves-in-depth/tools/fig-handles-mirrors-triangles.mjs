#!/usr/bin/env node
// tools/fig-handles-mirrors-triangles.mjs — handles, mirrors and triangle groups (SPEC section 8,
// fig-handles-mirrors-triangles): alternating weaves on groups with handles, with mirrors, and on triangle groups, and
// how every generator of the group acts on the weave (epsilon, lib/geometry.mjs actionOf).
//
//   node tools/fig-handles-mirrors-triangles.mjs                  every panel of PANELS into figures/ (svg + json)
//   node tools/fig-handles-mirrors-triangles.mjs --only tri-237,mirror-333s
//   node tools/fig-handles-mirrors-triangles.mjs --out DIR        into DIR instead of figures/ (for looking; never shipped)
//
// THE PANELS (PANELS below; each `chosen` says why this state, these classes and this view). Every woven panel at one
// half-width, lib/draw.mjs panel's 'auto' (0.11 where the picture allows it; tri-237 0.0786 and tri-345 0.0332, where a
// triangular face, cyclic under the alternating rule, is smaller), with the gap. Cone points as dots, named (P, Q, R:
// the letters of facts.generators) at their copies nearest the middle.
//   handle-o3-a, -b   o3 (a handle, a cone point of order 3): the three shortest classes, the two alternating
//                     interlacings (sign +1 and -1: mirror images of one another). Every crossing is ringed: each is
//                     the centre of a half turn that keeps the lines and is no motion of the group (lib/engine.mjs
//                     hiddenCentres), a Weierstrass point of the handle; three crossings on the orbifold
//   handle-oo         oo (two handles) at generic seed 1: the six classes of the page's window, alternating, centred
//                     between the two handles; every crossing ringed as above (six on the orbifold)
//   handle-o33        o33, the page's own Weave (lib/draw.mjs panelPile): its pile, its widths, its colours, the bands
//                     through the handle shaded by length (weaving.js at 80d2ecee), centred where the two shades cross
//   mirror-23ss       23** (two mirrors, cone points of order 2 and 3) at generic seed 3: the six shortest classes, both
//                     mirrors among them and drawn as bands, alternating, centred between the mirrors; every reflection
//                     in a mirror line within 2.2 of the middle is tested; the page's opening state is in the facts
//   mirror-pentagon   *22222 as the regular right-angled pentagon, built here as RES/math/placement/rightangled.mjs
//                     builds it (the group of the reflections in its sides): its mirror lines are the lines of {5,4},
//                     five classes (the five sides, five hues), every mirror a strand, alternating; turned so that its
//                     lines are tri-245's (the two panels show one weave: facts sameAs)
//   mirror-333s       333* (three cone points of order 3, one mirror): the two shortest classes that are not the mirror,
//                     woven by the checkerboard rule of their lines together with the mirror lines (thin lines, no
//                     bands): the alternating weave of the two classes turned over in every other region between
//                     mirrors (rule turnedOver below); centred on a mirror
//   tri-237           237: its shortest class (not simple; its lines are the edges of the tiling 3.7.3.7), alternating
//   tri-245           245: its shortest class (its lines are the lines of {5,4}, as in mirror-pentagon), alternating
//   tri-345           345: classes 1 and 3 of its six shortest (in general position): of the pairs and triples of the six
//                     shortest classes of 239 and 345 in general position, the one that can be drawn widest
//                     (RES/build/fig-handles-mirrors-triangles/search-tri.mjs; numbers in the facts, `search`)
//
// THE GENERATORS (facts.generators): a turn by 2 pi / n at the copy nearest the middle of every cone point of order n;
// the reflection in the mirror line nearest the middle of every mirror; a slide along the line nearest the middle of
// every class drawn, by the class's length (a glide where the class's lines are glide axes). Each is tested to be a
// motion of the group (lib/engine.mjs isMotion: inG). Also the group's own generators, as lib/geometry.mjs motionsOf
// reads them from the tiles (facts.steps, tallied by kind). eps from lib/geometry.mjs actionOf: +1 when the motion
// carries over to over at every crossing it is tested on, -1 when to under; det and kappa as SPEC section 4 (eps = det
// kappa). facts.descends: eps = +1 on every generator and every step: the weave is a picture on the orbifold.
//
// THE FACTS (figures/<panel>.json): lib/draw.mjs panel's (crossings, woven, unresolved, defects, contradictions,
// bytes, ...) and: view (where the middle of the picture is, and why), chosen, generalPosition (the most lines through
// one point within R - 0.3), generators, steps, descends, crossingOrbits (lib/geometry.mjs orbitsOf on the crossings
// within its reach: the crossings on the orbifold), atCones (crossings that sit on a cone point, by order), pageWindow
// (the classes the page's own window shows at that state, and the most lines through a point among them), and each
// panel's own (hidden, reflections, opening, faces, turnedOver, sameAs, search). Numbers to 4 places.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sceneOf, nearestCopies, hiddenCentres, isMotion, colourName } from '../lib/engine.mjs';
import { alternating, answersOf, widthFor } from '../lib/rules.mjs';
import {
  crossingsOf, verticesOf, alternate, alternateAt, basePoint, actionOf, motionsOf, orbitsOf, classify, footOf, side,
  mul, inv, apply, det, reflect, turnAbout, halfTurn, mdot, mcross, LineIndex, PointIndex, sameLine,
} from '../lib/geometry.mjs';
import { panel, panelPile, bytesOf, RIM, GAP, SIZE, DISC_SHARE } from '../lib/draw.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), STUDY = path.resolve(HERE, '..');
const MADE = 'tools/fig-handles-mirrors-triangles.mjs';
const r4 = (v) => (Number.isFinite(v) ? +v.toFixed(4) : v === Infinity ? 'Infinity' : null);
const MID = [0, 0, 1];
/** Five hues for the five sides of the pentagon (the page's type colours, then its green and amber: weaving.js PARTS). */
const FIVE = ['#0072B2', '#D55E00', '#882E72', '#009E73', '#E69F00'];
/** Most a panel may weigh (SPEC section 3). */
const MOST_BYTES = 110000;

// ---------------------------------------------------------------------------------------------------------------
// motions: slides, generators, epsilon

const boostX = (d) => { const c = Math.cosh(d), s = Math.sinh(d); return [c, 0, s, 0, 1, 0, s, 0, c]; };
/** The frame at the foot of the line n (its point nearest the middle), its first axis along the line. */
function frameOnLine(n) {
  const f = footOf(n), t = mcross(n, f), tl = Math.sqrt(Math.abs(mdot(t, t))), T = t.map((v) => v / tl), N = mcross(f, T);
  return [T[0], N[0], f[0], T[1], N[1], f[1], T[2], N[2], f[2]];
}
/** The slide by d along the line n; with flip, the glide (the slide followed by the reflection in n). */
export function slideAlong(n, d, flip = false) {
  const F = frameOnLine(n), g = mul(mul(F, boostX(d)), inv(F));
  return flip ? mul(reflect(n), g) : g;
}
/** The line of a class nearest the middle. */
const nearestLine = (S, k) => S.lines.filter((l) => l.k === k).sort((a, b) => Math.abs(a.n[2]) - Math.abs(b.n[2]))[0] || null;
/** Which mirror a mirror line is: the class (a mirror's own band) it is a line of, else null. */
function mirrorClassOf(S, n) {
  for (const c of S.classes) if (c.mirror) for (const l of S.lines) if (l.k === c.k && sameLine(l.n, n)) return c;
  return null;
}
/**
 * The named generators of a scene's group (see the header): [{ name, kind, k?, at, g, inG }]. A mirror is a
 * scene.mirrors line: the one nearest the middle of every mirror class drawn, and the nearest of all when no mirror
 * class is drawn (333* without its mirror's band).
 */
export function generatorsOf(S) {
  const out = [];
  for (const [letter, q] of Object.entries(nearestCopies(S))) {
    if (q.cusp) continue;
    const g = turnAbout(q.p, (2 * Math.PI) / q.order);
    out.push({ name: q.order === 2 ? `half turn at ${letter}` : `turn by 1/${q.order} at ${letter}`, kind: 'turn', order: q.order, at: q.p, g, inG: isMotion(S, g, q.p) });
  }
  const mirrorKs = S.classes.filter((c) => c.mirror).map((c) => c.k);
  for (const k of mirrorKs) {
    const l = nearestLine(S, k), f = footOf(l.n), g = reflect(l.n);
    out.push({ name: `reflection in mirror k${k}`, kind: 'reflection', k, at: f, g, inG: isMotion(S, g, f) });
  }
  if (!mirrorKs.length && S.mirrors.length) {
    const n = S.mirrors.slice().sort((a, b) => Math.abs(a[2]) - Math.abs(b[2]))[0], f = footOf(n), g = reflect(n);
    out.push({ name: 'reflection in the mirror (no band)', kind: 'reflection', k: null, at: f, g, inG: isMotion(S, g, f) });
  }
  for (const c of S.classes) {
    const l = nearestLine(S, c.k);
    if (!l) continue;
    const f = footOf(l.n), g = slideAlong(l.n, c.len, !!c.glide), how = c.glide ? 'glide' : 'slide';
    out.push({ name: `${how} along k${c.k} by ${c.len.toFixed(4)}`, kind: how, k: c.k, at: f, g, inG: isMotion(S, g, f) });
  }
  return out;
}
/** How each motion acts on the interlacing top at the crossings X of the scene's lines (lib/geometry.mjs actionOf). */
export function epsOf(S, X, top, motions, opts = {}) {
  return motions.map((m) => {
    const r = actionOf({ lines: S.lines, R: S.R, classes: opts.classes || null }, X, top, m.g, opts);
    return { name: m.name, kind: m.kind, k: m.k === undefined ? undefined : m.k, inG: m.inG, eps: r.eps, det: r.det, kappa: r.kappa, tested: r.tested, plus: r.plus, minus: r.minus, lost: r.lost, linesKept: r.sym.kept, linesLost: r.sym.lost };
  });
}
/** The group's own generators (the steps of lib/geometry.mjs motionsOf), with eps, tallied by kind. */
export function stepsOf(S, X, top) {
  const M = motionsOf(S, { far: 0, steps: true }).filter((m) => m.src === 'step');
  const rows = epsOf(S, X, top, M.map((m) => ({ name: m.type, kind: m.type, g: m.g, inG: true })));
  const tally = {};
  rows.forEach((r, i) => {
    const c = classify(M[i].g), key = c.type + (c.type === 'rotation' ? ' 1/' + c.order : '');
    const t = tally[key] || (tally[key] = { n: 0, eps: {} });
    t.n++; t.eps[String(r.eps)] = (t.eps[String(r.eps)] || 0) + 1;
  });
  return { count: rows.length, tally, allPlus: rows.every((r) => r.eps === 1 || r.tested === 0), untested: rows.filter((r) => r.tested === 0).length };
}
/** The crossings sorted into orbits of the group (lib/geometry.mjs orbitsOf, the crossings within its reach). */
export function crossingOrbits(S, X) {
  let d0 = Infinity;
  for (const t of S.tiles) d0 = Math.min(d0, Math.acosh(Math.max(1, t.Mc[8])));
  const reach = ((S.tileR || 4.6) - d0) / 2, z = Math.cosh(reach) * (1 - 1e-9);
  const pts = X.filter((x) => x.p[2] <= z).map((x) => x.p);
  if (!pts.length) return null;
  const o = orbitsOf(S, pts);
  return { count: o.count, points: pts.length, reach: r4(o.reach), sizes: o.sizes };
}
/** The crossings within Rx that sit on a copy of a cone point, by order; and the copies within Rx that are no crossing. */
export function atCones(S, X, Rx = 2) {
  const z = Math.cosh(Rx), idx = new PointIndex();
  X.forEach((x, q) => { if (x.p[2] <= z) idx.add(x.p, q); });
  const by = {}, notCrossed = {};
  let n = 0;
  X.forEach((x) => { if (x.p[2] <= z) n++; });
  for (const q of S.cones) {
    if (q.p[2] > z * 0.999) continue;
    const hit = idx.near(q.p, 1e-6).length;
    if (hit) by[q.order] = (by[q.order] || 0) + hit; else notCrossed[q.order] = (notCrossed[q.order] || 0) + 1;
  }
  return { within: Rx, crossings: n, onCone: by, conesNotCrossed: notCrossed };
}

// ---------------------------------------------------------------------------------------------------------------
// the right-angled pentagon *22222, by hand (as RES/math/placement/rightangled.mjs)

const I9 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** The side normals (pointing away from the middle) of the regular right-angled p-gon about the middle, side 0's foot at angle a0. */
export function sidesOf(p = 5, a0 = 0) {
  const r = Math.atanh(Math.sqrt(Math.cos((2 * Math.PI) / p))), ns = [];
  for (let i = 0; i < p; i++) { const f = a0 + (2 * Math.PI * i) / p; ns.push([Math.cos(f) * Math.cosh(r), Math.sin(f) * Math.cosh(r), Math.sinh(r)]); }
  return { ns, inradius: r, side: 2 * Math.acosh(Math.SQRT2 * Math.cos(Math.PI / p)) };
}
/** The group of the reflections in the sides: its elements g whose tile's centre is within Rt (breadth first), and every mirror line within R with its class (the side it is a copy of). */
export function mirrorLinesOf(ns, R, Rt = R + 2.5) {
  const zmax = Math.cosh(Rt), seen = new Set(), queue = [I9], lines = [], tiles = [], idx = new LineIndex();
  const keyOf = (g) => { const c = apply(g, MID); return Math.round(c[0] * 1e5) + ',' + Math.round(c[1] * 1e5); };
  seen.add(keyOf(I9));
  while (queue.length) {
    const g = queue.shift();
    tiles.push(g);
    ns.forEach((n, i) => {
      const ln = apply(g, n);
      if (Math.abs(ln[2]) <= Math.sinh(R) && idx.find(ln) < 0) { idx.add(ln, lines.length); lines.push({ n: ln, k: i }); }
      const h = mul(g, reflect(n));
      if (apply(h, MID)[2] > zmax) return;
      const key = keyOf(h);
      if (!seen.has(key)) { seen.add(key); queue.push(h); }
    });
  }
  return { lines, tiles };
}
/** A scene of the pentagon's mirror lines that lib/draw.mjs panel and lib/geometry.mjs actionOf can read. */
export function pentagonScene({ a0 = Math.PI / 2, R = 4.3, colours = FIVE } = {}) {
  const P = sidesOf(5, a0), { lines, tiles } = mirrorLinesOf(P.ns, R);
  const classes = P.ns.map((n, i) => ({ k: i, key: 'side' + i, len: P.side, simple: true, mirror: true, type: null, typeName: null, colour: colours[i], colourName: colourName(colours[i]), half: 0.11, lines: lines.filter((l) => l.k === i).length }));
  return {
    sig: '*22222', state: null, address: null, R, classes, lines: lines.map((l) => ({ ...l, half: 0.11, pSide: 0 })),
    pile: [[0], [1], [2], [3], [4]], cones: [], points: [], mirrors: [], nF: 0, built: { ns: P.ns, tiles, inradius: P.inradius, side: P.side, a0 },
  };
}
/**
 * Round every pentagon (tile) whose five corners are listed crossings within Rx: is the over-and-under cyclic? Its
 * sides, in the order of the central pentagon's (side i is the copy of side i, a line of class i), at every corner
 * side i + 1 over side i (nextOver) or side i over side i + 1 (prevOver); and the sense in which it turns round the
 * face, the order's sense times the tile's det: the same as the middle pentagon's, or the other.
 */
function pentagonFaces(S, X, top, Rx) {
  const { ns, tiles } = S.built, lidx = new LineIndex(), at = new Map(), zx = Math.cosh(Rx);
  S.lines.forEach((l, i) => lidx.add(l.n, i));
  X.forEach((x, q) => at.set(Math.min(x.i, x.j) + ',' + Math.max(x.i, x.j), q));
  let faces = 0, nextOver = 0, prevOver = 0, mixed = 0, senseAsTheMiddle = 0, senseReversed = 0;
  for (const g of tiles) {
    const sides = ns.map((n) => lidx.find(apply(g, n)));
    if (sides.some((i) => i < 0)) continue;
    const rel = [];
    for (let i = 0; i < 5; i++) {
      const a = sides[i], b = sides[(i + 1) % 5], q = at.get(Math.min(a, b) + ',' + Math.max(a, b));
      if (q === undefined || X[q].p[2] > zx || top[q] < 0) break;
      rel.push(top[q] === b ? 1 : -1);
    }
    if (rel.length !== 5) continue;
    faces++;
    const s = rel.reduce((u, v) => u + v, 0);
    if (s === 5) nextOver++; else if (s === -5) prevOver++; else { mixed++; continue; }
    // (a tile of det -1 runs the sides round the other way; the middle pentagon is the identity's tile, nextOver)
    if ((s > 0) === (det(g) > 0)) senseAsTheMiddle++; else senseReversed++;
  }
  return { within: Rx, faces, cyclic: nextOver + prevOver, nextOver, prevOver, mixed, senseAsTheMiddle, senseReversed };
}
/** At every crossing within Rx: is the line of class k + 1 (mod 5) over the line of class k? (the cyclic rule by class) */
function classCycle(S, X, top, Rx) {
  const z = Math.cosh(Rx);
  let n = 0, nextOver = 0, other = 0;
  X.forEach((x, q) => {
    if (x.p[2] > z || top[q] < 0) return;
    n++;
    const a = S.lines[x.i].k, b = S.lines[x.j].k, o = S.lines[top[q]].k, lo = o === a ? b : a;
    if (o === (lo + 1) % 5) nextOver++; else other++;
  });
  return { within: Rx, crossings: n, nextOver, other };
}
/** The crossings within Rx sorted by the corner of the central pentagon they are a copy of (each a copy of exactly one). */
function pentagonCorners(S, X, Rx) {
  const { ns, tiles } = S.built, z = Math.cosh(Rx);
  const corners = ns.map((n, i) => { const m = ns[(i + 1) % 5]; return pointOn(n, m); });
  const idx = new PointIndex();
  corners.forEach((c, i) => idx.add(c, i));
  const per = [0, 0, 0, 0, 0];
  let none = 0, many = 0, n = 0;
  for (const x of X) {
    if (x.p[2] > z) continue;
    n++;
    const hits = new Set();
    for (const g of tiles) { const y = apply(inv(g), x.p); for (const h of idx.near(y, 1e-6)) hits.add(h.id); }
    if (!hits.size) none++; else if (hits.size > 1) many++; else per[[...hits][0]]++;
  }
  return { within: Rx, crossings: n, byCorner: per, ofNoCorner: none, ofTwoCorners: many };
}
/** The point where two lines meet (normalised to the upper sheet). */
function pointOn(a, b) {
  const c = mcross(a, b), q = c[2] * c[2] - c[0] * c[0] - c[1] * c[1];
  const s = (c[2] < 0 ? -1 : 1) / Math.sqrt(q);
  return [c[0] * s, c[1] * s, c[2] * s];
}

// ---------------------------------------------------------------------------------------------------------------
// the rule of mirror-333s

/**
 * turnedOver(mirrors, sign): the checkerboard rule on the scene's lines together with the mirror lines `mirrors`
 * (normals; strands that are not drawn). At a crossing of two of the scene's lines it is the alternating rule of the
 * scene's lines turned over once for every mirror line that parts the crossing from the base point: the alternating
 * weave turned over in every other region between mirrors. Undefined where a third line (a mirror) passes through.
 */
export function turnedOver(mirrors, sign = 1) {
  const cache = new WeakMap();
  const f = (S, x) => {
    let F = cache.get(S.lines);
    if (!F) {
      const all = [...S.lines.map((l) => ({ n: l.n })), ...mirrors.map((n) => ({ n }))], o = basePoint(all);
      cache.set(S.lines, F = { all, so: all.map((l) => side(l.n, o) > 0), o });
    }
    const r = alternateAt(F.all, F.so, x, sign);
    return r.top < 0 ? { undefined: true, why: 'a mirror line through the crossing' } : { over: r.top };
  };
  Object.defineProperty(f, 'name', { value: 'alternating with the mirrors' + (sign < 0 ? '(-1)' : '') });
  f.needs = 'the classes\' lines and the mirror lines in general position';
  f.applies = () => ({ ok: true, why: '' });
  f.words = 'woven alternately as if the mirror lines were strands too (the checkerboard of the two classes turned over in every other region between mirrors)';
  return f;
}

// ---------------------------------------------------------------------------------------------------------------
// views

/** The point to slide to the middle, in the coordinates of the scene's own view. */
function viewPoint(S, view) {
  if (!view || view.at === 'page') return null;
  if (view.at === 'crossing' || view.at === 'crossing-of') {
    const X = crossingsOf(S.lines, 3).filter((x) => {
      if (view.at !== 'crossing-of') return true;
      const a = S.lines[x.i].k, b = S.lines[x.j].k, [u, v] = view.ks;
      return (u === '*' || a === u || b === u) && (v === undefined || v === '*' || a === v || b === v);
    }).sort((a, b) => a.p[2] - b.p[2]);
    if (!X.length) throw new Error('view: no such crossing');
    return X[Math.min(view.rank || 0, X.length - 1)].p;
  }
  if (view.at === 'cone') {
    const C = S.cones.filter((q) => q.order === view.order).sort((a, b) => a.p[2] - b.p[2]);
    if (!C.length) throw new Error('view: no cone point of order ' + view.order);
    return C[Math.min(view.rank || 0, C.length - 1)].p;
  }
  if (view.at === 'mirror') {
    const M = S.mirrors.slice().sort((a, b) => Math.abs(a[2]) - Math.abs(b[2]));
    if (!M.length) throw new Error('view: no mirror');
    return footOf(M[Math.min(view.rank || 0, M.length - 1)]);
  }
  if (view.at === 'foot') {
    const l = nearestLine(S, view.k);
    if (!l) throw new Error('view: no line of class ' + view.k);
    return footOf(l.n);
  }
  if (view.at === 'between') {
    // the middle of the common perpendicular of the closest pair (a line of ks[0], a line of ks[1]) near the middle
    const near = (k) => S.lines.filter((l) => l.k === k && Math.abs(l.n[2]) < Math.sinh(view.within || 2));
    let best = null;
    for (const a of near(view.ks[0])) for (const b of near(view.ks[1])) {
      const c = Math.abs(a.n[0] * b.n[0] + a.n[1] * b.n[1] - a.n[2] * b.n[2]);
      if (c <= 1) continue;
      const m = mcross(a.n, b.n), p = pointOn(a.n, m), q = pointOn(b.n, m), s = [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
      const z = Math.sqrt(s[2] * s[2] - s[0] * s[0] - s[1] * s[1]), mid = s.map((v) => v / z);
      const key = [Math.round(c * 1e6), mid[2]];
      if (!best || key[0] < best.key[0] || (key[0] === best.key[0] && key[1] < best.key[1])) best = { key, mid, d: Math.acosh(c) };
    }
    if (!best) throw new Error('view: no two disjoint lines of k' + view.ks.join(', k'));
    view.gap = best.d;
    return best.mid;
  }
  throw new Error('view: ' + JSON.stringify(view));
}
const viewWords = (view) => !view || view.at === 'page' ? 'the page\'s view of the state'
  : view.at === 'built' ? 'centred on the middle of the pentagon, turned so that its lines are those of tri-245'
  : view.at === 'crossing' ? 'centred on the crossing nearest the middle'
    : view.at === 'crossing-of' ? `centred on the crossing of a line of k${view.ks[0]}${view.ks[1] === undefined || view.ks[1] === '*' ? ' with any line' : ' with one of k' + view.ks[1]} nearest the middle`
      : view.at === 'cone' ? `centred on the copy nearest the middle of the cone point of order ${view.order}`
        : view.at === 'mirror' ? 'centred on the foot of the mirror line nearest the middle'
          : view.at === 'between' ? `centred on the middle of the shortest arc between a line of k${view.ks[0]} and a line of k${view.ks[1]}${view.gap ? ' (' + view.gap.toFixed(4) + ' long)' : ''}`
          : view.at === 'foot' ? `centred on the foot of the line of k${view.k} nearest the middle` : JSON.stringify(view);
/** The scene of a panel: sceneOf with the panel's options, slid so that the view's point p is in the middle. -> { S, p } */
function sceneFor(spec) {
  const first = sceneOf(spec.sig, spec.scene || {});
  const p = viewPoint(first, spec.view);
  return { S: p ? sceneOf(spec.sig, { ...(spec.scene || {}), centre: p }) : first, p };
}

/** The radius of the wider scene that counts crossings on the orbifold (its orbitsOf reach is about 2.7). */
const WIDE_R = 5.2;
/**
 * The crossings on the orbifold, counted on the same scene listed out to WIDE_R (lib/geometry.mjs orbitsOf on every
 * crossing within its reach); with hidden, also the crossings that are centres of hidden half turns there (lib/engine.mjs
 * hiddenCentres) and how many orbits they fill.
 */
function wideFacts(spec, p, S, { hidden = false } = {}) {
  const W = sceneOf(spec.sig, { ...(spec.scene || {}), R: WIDE_R, ...(p ? { centre: p } : {}) });
  if (W.classes.map((c) => c.k).join() !== S.classes.map((c) => c.k).join()) return { error: 'the scene out to ' + WIDE_R + ' lists other classes' };
  let d0 = Infinity;
  for (const t of W.tiles) d0 = Math.min(d0, Math.acosh(Math.max(1, t.Mc[8])));
  const reach = ((W.tileR || 4.6) - d0) / 2, X = crossingsOf(W.lines, reach * (1 - 1e-9));
  const o = orbitsOf(W, X.map((x) => x.p));
  const out = { R: WIDE_R, reach: r4(o.reach), crossings: X.length, orbits: o.count, sizes: o.sizes };
  if (hidden) {
    const H = hiddenCentres(W, X).filter((c) => !c.own), inOrbit = new Set(H.map((c) => o.orbit[c.x]));
    out.hiddenCentres = H.length;
    out.orbitsWithAHiddenCentre = inOrbit.size;
    out.everyCrossingAHiddenCentre = H.length === X.length;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// the panels

const LABEL = {
  'handle-o3-a': 'o3: the three shortest closed geodesics of a handle with a cone point of order 3 (P) as bands, woven alternately over and under; every crossing is ringed as the centre of a hidden half turn.',
  'handle-o3-b': 'o3: the same three bands woven by the other alternating interlacing, the mirror image of the first, every crossing reversed; the crossings ringed as centres of hidden half turns.',
  'handle-oo': 'oo: six closed geodesics of a surface with two handles as bands, woven alternately over and under; the crossings that are centres of hidden half turns are ringed.',
  'handle-o33': 'o33: the bands of the Fenchel–Nielsen page\'s Weave as the page draws them, piled one colour a layer, the bands through the handle shaded by length; P and Q mark the two cone points of order 3.',
  'mirror-23ss': '23∗∗: six closed geodesics as bands, the two mirrors among them, woven alternately over and under, so that every mirror is a strand of the weave; P marks a cone point of order 2 and Q one of order 3.',
  'mirror-pentagon': '∗22222: the mirror lines of the right-angled pentagon, the lines of the tiling {5,4}, as bands in five colours woven alternately; round every pentagon each side passes over the next.',
  'mirror-333s': '333∗: the two shortest closed geodesics that are not the mirror, as bands woven alternately as if the mirror lines (thin) were strands too, so that the weave is turned over in every other region between mirrors; P, Q and R mark the three cone points of order 3.',
  'tri-237': '237: the shortest closed geodesic, which crosses itself, as bands along the edges of the tiling by triangles and heptagons, woven alternately over and under; P, Q and R mark cone points of order 2, 3 and 7, and every crossing is a cone point of order 2.',
  'tri-245': '245: the shortest closed geodesic, the lines of the tiling {5,4}, as bands woven alternately over and under; P, Q and R mark cone points of order 2, 4 and 5, and every crossing is a cone point of order 4.',
  'tri-345': '345: two closed geodesics, lengths 2.16 and 3.09, as bands in general position woven alternately over and under; P, Q and R mark cone points of order 3, 4 and 5.',
};

export const PANELS = [
  {
    name: 'handle-o3-a', sig: 'o3', scene: { classes: 3 }, view: { at: 'crossing' }, rule: () => alternating(null, 1),
    opts: { centres: 'hidden', names: ['P'] }, hidden: true, wide: true,
    chosen: 'the default state of o3 (the page\'s), the three shortest classes (the page\'s window there shows the two shortest: facts.pageWindow); the view slid to the crossing nearest the middle among those whose narrower band is widest (lib/engine.mjs bestCrossing)',
  },
  {
    name: 'handle-o3-b', sig: 'o3', scene: { classes: 3 }, view: { at: 'crossing' }, rule: () => alternating(null, -1),
    opts: { centres: 'hidden', names: ['P'] }, hidden: true, wide: true, chosen: 'as handle-o3-a, the other sign',
  },
  {
    name: 'handle-oo', sig: 'oo', scene: { seed: 1 }, view: { at: 'between', ks: [0, 2] }, rule: () => alternating(null, 1),
    opts: { centres: 'hidden' }, hidden: true, wide: true,
    chosen: 'generic seed 1 of oo, the classes of the page\'s window there (six, in general position: the waist of each handle and two classes through each); the view slid to the middle of the shortest arc between the two waists, which crosses the separating geodesic, so that both handles are in sight (centred on a crossing, the second handle\'s bands are only near the rim)',
  },
  {
    name: 'handle-o33', sig: 'o33', scene: {}, view: { at: 'crossing-of', ks: [1, 2] }, pile: true, opts: { names: true },
    chosen: 'the default state of o33 (the page\'s), the classes of its window, its pile, widths and colours; the view slid to the crossing of a line of the shortest band through the handle (amber) and one of the next (vermilion to purple) nearest the middle, so that both shades are in the middle (the page\'s own view has them near the rim: figure today-o33)',
  },
  {
    name: 'mirror-23ss', sig: '23**', scene: { seed: 3, classes: 6 }, view: { at: 'between', ks: [0, 2] }, rule: () => alternating(null, 1),
    opts: { names: true }, reflections: true, opening: true, wide: true,
    chosen: 'generic seed 3 of 23**: its six shortest classes hold both mirrors, are in general position, and their alternating weave descends, at half-width 0.11 (at the page\'s opening state the six classes of its window do not descend: facts.opening; at seed 3 the window adds a seventh, faint class that brings the width down to 0.023: facts.opening.windowAtSeed); the view slid to the middle of the shortest arc between the two mirrors, so that both are in sight',
  },
  {
    name: 'mirror-pentagon', sig: '*22222', pentagon: true, view: { at: 'built' }, rule: () => alternating(null, 1), opts: {},
    chosen: 'built by hand (the reflections in the sides of the regular right-angled pentagon), turned so that its lines are tri-245\'s in that panel\'s view',
  },
  {
    name: 'mirror-333s', sig: '333*', scene: { keep: (c) => !c.mirror }, view: { at: 'mirror' }, turnedOver: true, opts: { names: true }, wide: true,
    chosen: 'the default state of 333* (the page\'s), the two shortest classes that are not the mirror; the view slid to the foot of the mirror line nearest the middle, so that the mirror runs through the middle and the two sides are mirror images',
  },
  {
    name: 'tri-237', sig: '237', scene: { classes: 1 }, view: { at: 'cone', order: 7 }, rule: () => alternating(null, 1),
    opts: { bandMin: 1.6, weaveMin: 4.5, names: true, markScale: 0.5 }, coneFilter: (q) => q.order !== 2 || Math.acosh(Math.max(1, q.p[2])) < 1.6,
    chosen: 'the shortest class of 237 (the page\'s window adds the next, and four of their lines then pass through one point: facts.pageWindow); the view centred on a cone point of order 7 (a heptagon of 3.7.3.7). To keep the panel under 110 KB: bands narrower than 1.6 units everywhere left out, crossings where a band is narrower than 4.5 units drawn as one fill (not woven: facts.nearRim), and the cone points of order 2 (every crossing is one) marked only within 1.6 of the middle. The dots at half the usual size (markScale 0.5, so that a cone point more than 1.84 from the middle, 2.70 before, gets no dot): at the usual size the dot on a cone point of order 3 fills the small empty triangle of 3.7.3.7 round it (inradius 0.06 at this width), and the point reads as one where three bands meet',
  },
  {
    name: 'tri-245', sig: '245', scene: { classes: 1 }, view: { at: 'cone', order: 5 }, rule: () => alternating(null, 1), opts: { names: true },
    chosen: 'the shortest class of 245 (the page\'s window adds the next, and three of their lines then pass through one point: facts.pageWindow); the view centred on a cone point of order 5 (a pentagon of {5,4}), as mirror-pentagon',
  },
  {
    name: 'tri-345', sig: '345', scene: { classes: 6, keep: (c) => c.k === 1 || c.k === 3 }, view: { at: 'cone', order: 5 }, rule: () => alternating(null, 1), opts: { names: true },
    search: true,
    chosen: 'of the pairs and triples of the six shortest classes of 239 and of 345 that are in general position, the one whose alternating weave can be drawn widest (search in the facts; the page\'s own window, classes 0, 1 and 2 of 345, is in general position too but can be drawn only a third as wide); the view centred on a cone point of order 5 (centred on a crossing, or on a point of order 3 or 4, it reads less well)',
  },
];

/** The best half-widths found by search-tri.mjs (RES/build/fig-handles-mirrors-triangles/search-tri.mjs, run on this Mac): widthFor on the drawn reach (edge 1.34, the gap's halo), for the families in general position. */
const SEARCH_TRI = {
  how: 'lib/rules.mjs widthFor(alternating, edge 1.34, plus the gap\'s halo 0.0154) on every pair and triple of the six shortest classes (sceneOf classes: 6), in general position = no three lines through a point within R - 0.3; RES/build/fig-handles-mirrors-triangles/search-tri.mjs, its output search-tri.out there',
  best345: { classes: [1, 3], half: 0.0332, D: 0.0688, descends: true },
  next345: [{ classes: [0, 3], half: 0.022 }, { classes: [3, 4], half: 0.0179 }, { classes: [0, 1], half: 0.0151 }],
  pageWindow345: { classes: [0, 1, 2], half: 0.0109, D: 0.0344, descends: true },
  best239: { classes: [0, 1], half: 0.0104, D: 0.0337, descends: true, isThePageWindow: true },
  everyFamilyInGeneralPositionDescends: true,
  notInGeneralPosition: '239 {0,2} could be drawn at 0.0632 and 345 {0,5} at 0.0378, but four (239) or three (345) of their lines pass through one point',
};

/** The classes of the page's own window at the panel's state (sceneOf with only the seed): what the page would show there. */
function pageWindowOf(spec) {
  const seed = spec.scene && spec.scene.seed, W = sceneOf(spec.sig, seed === undefined ? {} : { seed });
  const V = verticesOf(crossingsOf(W.lines, W.R - 0.3));
  return { state: W.state, classes: W.classes.map((c) => ({ k: c.k, len: r4(c.len), colourName: c.colourName })), most: V.most };
}

function classFacts(S, f) {
  const byK = new Map(S.classes.map((c) => [c.k, c]));
  return f.classes.map((c) => { const s = byK.get(c.k); return { ...c, simple: s.simple, mirror: !!s.mirror, glide: !!s.glide, through: s.through || 0, cut: s.cut === undefined ? null : s.cut }; });
}

/** One panel: { svg, facts }. */
export function makePanel(spec) {
  const { S, p } = spec.pentagon ? { S: pentagonFor(), p: null } : sceneFor(spec);
  const id = 'fhm-' + spec.name;
  // (the scene drawn: the cone points the panel marks may be fewer than the scene's; the facts read the whole scene)
  const Sd = spec.coneFilter ? { ...S, cones: S.cones.filter((q) => spec.coneFilter(q)) } : S;
  let rule, made;
  if (spec.pile) { made = panelPile(Sd, { id, label: LABEL[spec.name], ...(spec.opts || {}) }); rule = null; }
  else {
    rule = spec.turnedOver ? turnedOver(S.mirrors, 1) : spec.rule();
    made = panel(Sd, rule, { id, label: LABEL[spec.name], ...(spec.opts || {}) });
  }
  const f = made.facts;
  // the crossings and answers at the drawn widths (made.X, made.answers.top: crossingsOf(lines) of the drawn lines)
  const X = made.X, top = made.answers.top;
  const V = verticesOf(crossingsOf(S.lines, S.R - 0.3));
  const facts = {
    file: spec.name + '.svg', made: MADE, sig: S.sig, state: S.state, address: S.address,
    view: viewWords(spec.view), chosen: spec.chosen,
    rule: f.rule, ruleWords: f.ruleWords, half: f.half, halfAuto: f.halfAuto, gap: f.gap,
    classes: classFacts(S, f),
    generalPosition: { most: V.most, multi: V.multi.length },
    base: f.base, bands: f.bands, leftOut: f.leftOut,
    crossings: f.crossings, woven: f.woven, fused: f.fused, leftAsPile: f.leftAsPile, nearRim: f.nearRim,
    unresolved: f.unresolved, unresolvedWhy: f.unresolvedWhy, patched: f.patched, forced: f.forced, agree: f.agree,
    defects: f.defects, contradictions: f.contradictions,
  };
  if (spec.pentagon) Object.assign(facts, pentagonFacts(S, X, top));
  else {
    const gens = epsOf(S, X, top, generatorsOf(S));
    const steps = stepsOf(S, X, top);
    facts.generators = gens;
    facts.steps = steps;
    facts.descends = gens.every((r) => r.inG && (r.eps === 1 || r.tested === 0)) && steps.allPlus;
    facts.epsText = gens.map((r) => `${r.name}: ${r.eps === 1 ? '+1' : r.eps === -1 ? '−1' : String(r.eps)}`).join('; ');
    if (spec.pile) facts.epsNote = 'the pile is by class: a motion of the group carries every class to itself, so it keeps the pile (eps +1) wherever it is read; the family is not in general position, so this is no statement about an alternating weave';
    else if (spec.wide) facts.crossingOrbits = wideFacts(spec, p, S, { hidden: !!spec.hidden });
    else { const o = crossingOrbits(S, crossingsOf(S.lines, S.R - 0.3)); facts.crossingOrbits = o && { R: S.R, reach: o.reach, crossings: o.points, orbits: o.count, sizes: o.sizes }; }
    if (S.cones.length) facts.atCones = atCones(S, X);
    facts.pageWindow = pageWindowOf(spec);
  }
  if (spec.hidden) facts.hidden = hiddenFacts(S, X, top);
  if (spec.reflections) facts.reflections = reflectionFacts(S, X, top);
  if (spec.opening) facts.opening = openingFacts(spec.sig, spec.scene.seed);
  if (spec.turnedOver) facts.turnedOver = turnedOverFacts(S, X, top);
  if (spec.search) facts.search = SEARCH_TRI;
  if (spec.name === 'tri-245') facts.sameAs = sameAsPentagon(S, X, top);
  facts.elements = f.elements;
  facts.bytes = bytesOf(made.svg);
  facts.note = f.note;
  if (facts.bytes > MOST_BYTES) facts.note = (facts.note ? facts.note + '; ' : '') + `weighs ${facts.bytes} bytes, over ${MOST_BYTES}`;
  return { svg: made.svg, facts, made, S };
}

/** The pentagon turned so that its lines are those of 245's shortest class in tri-245's view. */
let PENTAGON = null;
function pentagonFor() {
  if (PENTAGON) return PENTAGON;
  const T = sceneFor(PANELS.find((p) => p.name === 'tri-245')).S;
  const near = T.lines.slice().sort((a, b) => Math.abs(a.n[2]) - Math.abs(b.n[2]))[0];
  // (the side's normal pointing away from the middle: n with n2 > 0 has the middle on its negative side)
  const n = near.n[2] < 0 ? near.n.map((v) => -v) : near.n;
  PENTAGON = pentagonScene({ a0: Math.atan2(n[1], n[0]) });
  return PENTAGON;
}
function pentagonFacts(S, X, top) {
  const lenOf = S.classes.map((c) => ({ len: c.len }));
  const { ns, inradius } = S.built;
  const gens = ns.map((n, i) => ({ name: `reflection in side ${i}`, kind: 'reflection', k: i, g: reflect(n), inG: true }));
  const c0 = pointOn(ns[0], ns[1]), mid01 = footOf(ns[0]);
  const beyond = [
    { name: 'turn by 1/5 about the middle (in *245, not in *22222)', kind: 'turn', g: turnAbout(MID, (2 * Math.PI) / 5), inG: false },
    { name: 'quarter turn at a corner (in *245)', kind: 'turn', g: turnAbout(c0, Math.PI / 2), inG: false },
    { name: 'half turn at the middle of a side (in *245)', kind: 'turn', g: halfTurn(mid01), inG: false },
    { name: 'reflection in the line from the middle through a corner (in *245)', kind: 'reflection', g: reflect(lineThrough(MID, c0)), inG: false },
    { name: 'reflection in the line from the middle through the middle of a side (in *245)', kind: 'reflection', g: reflect(lineThrough(MID, mid01)), inG: false },
  ];
  const generators = epsOf(S, X, top, gens, { classes: lenOf });
  return {
    built: { how: 'the regular right-angled pentagon about the middle: the group of the reflections in its five sides, every element whose tile\'s centre lies within R + 2.5 (breadth first); its mirror lines within R, each of the class of the side it is a copy of (as RES/math/placement/rightangled.mjs)', inradius: r4(inradius), side: r4(S.built.side), a0: r4(S.built.a0), tiles: S.built.tiles.length, lines: S.lines.length },
    generators, descends: generators.every((r) => r.eps === 1),
    epsText: generators.map((r) => `${r.name}: ${r.eps === 1 ? '+1' : r.eps === -1 ? '−1' : String(r.eps)}`).join('; '),
    beyondTheGroup: epsOf(S, X, top, beyond, { classes: lenOf }),
    faces: pentagonFaces(S, X, top, 2.2),
    classCycle: classCycle(S, X, top, S.R - 0.3),
    corners: pentagonCorners(S, X, 2.2),
  };
}
/** The line through two points (unit normal). */
function lineThrough(p, q) { const c = mcross(p, q), l = Math.sqrt(Math.abs(mdot(c, c))); return c.map((v) => v / l); }

/** The ringed crossings: hidden centres among the crossings within 2.5 (as lib/draw.mjs panel rings them), and how their half turns act on the weave. */
function hiddenFacts(S, X, top) {
  const X25 = crossingsOf(S.lines, 2.5), H = hiddenCentres(S, X25);
  const ringed = H.filter((c) => !c.own), own = H.filter((c) => c.own);
  const z = Math.cosh(S.R - 1.5 - 0.1);
  const tested = X25.filter((x) => x.p[2] <= z).length;
  const e = epsOf(S, X, top, ringed.map((c, i) => ({ name: 'half turn ' + i, kind: 'half turn', g: halfTurn(c.p), inG: false })));
  const tally = {};
  for (const r of e) tally[String(r.eps)] = (tally[String(r.eps)] || 0) + 1;
  return { how: 'lib/engine.mjs hiddenCentres on the crossings within 2.5 (each tested out to 1.5 from it, cone points included); ringed: those whose half turn is no motion of the group', crossingsTested: tested, ringed: ringed.length, own: own.length, epsOfTheirHalfTurns: tally };
}
/** 23**: the reflection in every mirror line within 2.2 of the middle, by mirror. */
function reflectionFacts(S, X, top) {
  const z = Math.sinh(2.2), out = {};
  const ms = S.mirrors.filter((n) => Math.abs(n[2]) <= z);
  const rows = epsOf(S, X, top, ms.map((n, i) => { const c = mirrorClassOf(S, n); return { name: 'mirror ' + i, kind: 'reflection', k: c ? c.k : null, g: reflect(n), inG: isMotion(S, reflect(n), footOf(n)) }; }));
  for (const r of rows) {
    const key = r.k === null ? 'a mirror with no band' : 'k' + r.k;
    const t = out[key] || (out[key] = { lines: 0, inG: 0, eps: {} });
    t.lines++; if (r.inG) t.inG++; t.eps[String(r.eps)] = (t.eps[String(r.eps)] || 0) + 1;
  }
  return { within: 2.2, byMirror: out, allKeep: rows.every((r) => r.eps === 1) };
}
/**
 * 23** at the page's opening state: the classes of its window, alternating: in general position? epsilon on the
 * generators. And the window at the panel's seed: its classes and how wide their alternating weave can be drawn.
 */
function openingFacts(sig, seed) {
  const S = sceneOf(sig), X = crossingsOf(S.lines), A = alternate(S.lines, X);
  const V = verticesOf(crossingsOf(S.lines, S.R - 0.3));
  const gens = epsOf(S, X, A.top, generatorsOf(S));
  const T = sceneOf(sig, { seed }), VT = verticesOf(crossingsOf(T.lines, T.R - 0.3));
  const w = widthFor(T, alternating(), { edge: RIM, plus: GAP / ((DISC_SHARE * SIZE) / 4) });
  const XT = crossingsOf(T.lines), AT = alternate(T.lines, XT);
  const gensT = epsOf(T, XT, AT.top, generatorsOf(T)), stepsT = stepsOf(T, XT, AT.top);
  return {
    state: S.state, classes: S.classes.map((c) => ({ k: c.k, len: r4(c.len), mirror: !!c.mirror, glide: !!c.glide, colourName: c.colourName })),
    generalPosition: { most: V.most }, descends: gens.every((r) => r.inG && r.eps === 1),
    allInG: gens.every((r) => r.inG),
    flips: gens.filter((r) => r.eps !== 1).map((r) => r.name + (r.inG ? '' : ' (no motion of the group)')),
    epsText: gens.map((r) => `${r.name}: ${r.eps === 1 ? '+1' : r.eps === -1 ? '−1' : String(r.eps)}`).join('; '),
    windowAtSeed: {
      seed, state: T.state, classes: T.classes.map((c) => ({ k: c.k, len: r4(c.len), mirror: !!c.mirror, half: r4(c.half) })),
      generalPosition: { most: VT.most }, leastD: r4(w.least), half: r4(w.half),
      words: 'lib/rules.mjs widthFor(alternating) on the drawn reach (edge 1.34, the gap\'s halo): the widest half-width with no inconsistent triple at rho <= 1.15',
      descends: gensT.every((r) => r.inG && r.eps === 1) && stepsT.allPlus,
      flips: gensT.filter((r) => r.eps !== 1).map((r) => r.name).concat(stepsT.allPlus ? [] : ['a step of the group']),
    },
    search: SEARCH_23SS,
  };
}
/** The families of 23** tried (RES/build/fig-handles-mirrors-triangles/search23ss.mjs, run on this Mac; numbers from its output). */
const SEARCH_23SS = {
  how: 'at generic seeds 0 to 8 of 23**, the nine shortest classes (sceneOf classes: 9); every family of both mirrors and one to five of the others that is in general position (no three lines through a point within R - 0.3); epsilon on the named generators and the steps, alternating',
  families: 1027, descend: 261,
  sixShortestAtSeed3: { classes: [0, 1, 2, 3, 4, 5], descends: true, half: 0.11 },
};
/** 333*: the plain alternating weave of the two classes against the one turned over between mirrors. */
function turnedOverFacts(S, X, top) {
  const A = alternate(S.lines, X);
  const plain = epsOf(S, X, A.top, generatorsOf(S));
  const z = Math.cosh(S.R - 0.3);
  let n = 0, differ = 0;
  X.forEach((x, q) => { if (x.p[2] > z || top[q] < 0) return; n++; if (top[q] !== A.top[q]) differ++; });
  // no line of the two classes meets a mirror line (so the rule is defined at every crossing, and no crossing is on a mirror)
  let meets = 0;
  for (const l of S.lines) for (const m of S.mirrors) if (Math.abs(l.n[0] * m[0] + l.n[1] * m[1] - l.n[2] * m[2]) < 1) meets++;
  const refl = reflectionTallies(S, X, top), reflPlain = reflectionTallies(S, X, A.top);
  return {
    mirrorLines: S.mirrors.length, classLinesMeetingAMirror: meets,
    crossings: n, turnedOver: differ,
    plain: { rule: 'alternating (the two classes alone)', descends: plain.every((r) => r.eps === 1), epsText: plain.map((r) => `${r.name}: ${r.eps === 1 ? '+1' : r.eps === -1 ? '−1' : String(r.eps)}`).join('; '), reflectionsWithin22: reflPlain },
    reflectionsWithin22: refl,
  };
}
function reflectionTallies(S, X, top) {
  const z = Math.sinh(2.2), ms = S.mirrors.filter((n) => Math.abs(n[2]) <= z);
  const rows = epsOf(S, X, top, ms.map((n, i) => ({ name: 'mirror ' + i, kind: 'reflection', g: reflect(n), inG: true })));
  const t = {};
  for (const r of rows) t[String(r.eps)] = (t[String(r.eps)] || 0) + 1;
  return { lines: rows.length, eps: t };
}
/** tri-245 against mirror-pentagon: the same lines, and the same over-and-under at every crossing both list. */
function sameAsPentagon(S, X, top) {
  const P = pentagonFor(), rule = alternating(null, 1);
  const XP = crossingsOf(P.lines), aP = answersOf(P, rule, XP).top;
  const lidx = new LineIndex();
  S.lines.forEach((l, i) => lidx.add(l.n, i));
  const z = Math.cosh(S.R - 0.3);
  let lines = 0, missing = 0;
  for (const l of P.lines) { if (Math.abs(l.n[2]) > Math.sinh(S.R - 0.3)) continue; lines++; if (lidx.find(l.n) < 0) missing++; }
  const at = new Map();
  X.forEach((x, q) => at.set(Math.min(x.i, x.j) + ',' + Math.max(x.i, x.j), q));
  let same = 0, differ = 0;
  XP.forEach((x, q) => {
    if (x.p[2] > z || aP[q] < 0) return;
    const i = lidx.find(P.lines[x.i].n), j = lidx.find(P.lines[x.j].n);
    if (i < 0 || j < 0) return;
    const r = at.get(Math.min(i, j) + ',' + Math.max(i, j));
    if (r === undefined || top[r] < 0) return;
    const over = aP[q] === x.i ? i : j;
    if (top[r] === over) same++; else differ++;
  });
  return { panel: 'mirror-pentagon', pentagonLinesWithin: lines, notAmongThese: missing, crossingsCompared: same + differ, sameOverAndUnder: same, reversed: differ };
}

// ---------------------------------------------------------------------------------------------------------------
// main

async function main() {
  const args = process.argv.slice(2);
  let out = path.join(STUDY, 'figures'), only = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out = path.resolve(args[++i]);
    else if (args[i] === '--only') only = new Set(args[++i].split(','));
    else if (args[i] === '-h' || args[i] === '--help') { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\nimport ')[0]); return; }
    else throw new Error('unknown argument ' + args[i]);
  }
  fs.mkdirSync(out, { recursive: true });
  for (const spec of PANELS) {
    if (only && !only.has(spec.name)) continue;
    const t0 = Date.now();
    const { svg, facts } = makePanel(spec);
    fs.writeFileSync(path.join(out, spec.name + '.svg'), svg);
    fs.writeFileSync(path.join(out, spec.name + '.json'), JSON.stringify(facts, null, 1) + '\n');
    console.log(`${spec.name}: half ${facts.half}, crossings ${facts.crossings}, woven ${facts.woven}, unresolved ${facts.unresolved}, defects ${facts.defects.bad}/${facts.defects.pairs}, most ${facts.generalPosition.most}, descends ${facts.descends}, ${facts.bytes} bytes, ${Date.now() - t0} ms${facts.note ? '; ' + facts.note : ''}`);
  }
}

if (import.meta.url === new URL(`file://${path.resolve(process.argv[1] || '')}`).href) await main();
