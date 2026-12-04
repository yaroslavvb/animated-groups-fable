#!/usr/bin/env node
// tools/fig-gallery.mjs — the cyclic rule across groups (SPEC section 8, fig-gallery).
//
//   node tools/fig-gallery.mjs                    every panel of PANELS below, into figures/ (gallery-*.svg + .json)
//   node tools/fig-gallery.mjs --only 3333,2233-fail      only those (names without the 'gallery-' prefix)
//   node tools/fig-gallery.mjs --out DIR          write into DIR instead of figures/ (for looking; never shipped)
//   node tools/fig-gallery.mjs --batch FILE --out DIR     candidates: FILE is a JSON list of panel specs (as PANELS)
//
// THE RULE. cycle(+1) of lib/rules.mjs: on a sphere with four point features P, Q, R, S a band's type is the way it
// parts them (0 = PQ|RS blue, 1 = PR|QS vermilion, 2 = PS|QR purple); at a crossing of two types the band whose type
// beats the other's is on top, blue over vermilion, vermilion over purple, purple over blue; two bands of one type are
// one fill (fused), as on the page. Who is on top depends on the two types alone, so no slider changes it; what can
// go wrong is a place where three bands of the three types overlap, where a cyclic order has no top: three bands
// pairwise crossing are laid without contradiction iff their clearance rho > 1 (SPEC section 4; lib/geometry.mjs).
//
// THE CLASSES. As the work order says: the classes the page's Weave shows at the state (sceneOf 'window': up to 1.9
// times the shortest, the faint ones left out as the page leaves them out) if they hold all three types, else the
// shortest class of each type (sceneOf 'shortestPerType'); the facts say which (classesFrom). Every band is drawn at
// one half-width, the widest lib/draw.mjs 'auto' allows (up to 0.11, with the margin 1.15 on the drawn reach, a
// band's dark edge 1.34 times its half-width plus the gap's halo), not with the page's fading. SPEC section 5 asks
// 0.085 to 0.11: on 2345, 2399 and 3339 no state of the search allows 0.085, and those panels' notes say so. The fail
// panel's width leaves its triple points out of the margin (no width resolves them): see `widths` in its facts. The
// colours are the three types' (the page's own for these classes: the facts compare them, pageColour).
//
// THE MARKS. Cone points are lib/draw.mjs's dots (sized by where they lie, not by order); the copy of each order-2
// point nearest the middle is labelled 2. The fail panel tints the region the three bands share at every point where
// the three types meet and the bands are woven (#ffd84d; stronger, with a heavier edge, at the one in the middle).
//
// THE STATES. Each a generic state of the surface's one cut (Length, Twist; never Twist 0, +-1/4 or +-1/2, where the
// shape has symmetry of its own), picked from a Length x Twist search (17 Lengths 0.9 to 5.4, log; 16 Twists) for
// the widest bands with the page's window holding one class of each type, then framed by sliding a crossing or a
// cone point to the middle, as a drag on the page does (the address then carries &v=), and chosen by looking at the
// candidates. Each panel's `chosen` says how. The search itself: RES/build/fig-gallery/explore.mjs (not shipped).
//
// THE FACTS (figures/gallery-*.json): SPEC section 3's panel facts (lib/draw.mjs panel: crossings, woven, fused,
// leftAsPile, unresolved, defects, bytes, ...) and:
//   classesFrom     'window' | 'shortestPerType', with windowTypes (the types the page's window holds there)
//   leastRho        the least clearance of three bands of the three types (the only triples the rule cannot lay):
//                   D (at half-width 1, the triangle's inradius), at the drawn half-width (D / half), on the drawn
//                   reach (D / (1.34 half + halo): what the margin 1.15 is kept on), at the page's own widths and at
//                   its full half-width 0.055 (as RES/scout/rps-census.jsonl counts), and where that triangle lies:
//                   the nearest cone point to its incentre, its order and distance
//   link            the Fenchel-Nielsen page at this state and view, Weave print, as a URL relative to
//                   docs/orbifold-weaves-in-depth/ (as the SPEC has the study link pages); linkAbsolute the same on the
//                   published site
//   triple          (the fail panel) the points where three lines of the three types meet: how many are drawn, the
//                   test that the one in the middle is concurrent, the midpoint of a seal, and the centre of a half turn
//                   that keeps the lines and the cone points but is no motion of the group (lib/engine.mjs
//                   hiddenCentres); the crossings of each pair of types and how many of them are such points
//                   (byPair); the facts' alternation defects sorted by cause (defectsWhy); and over a grid of states,
//                   that the shortest class of each type always meets so (permanence)
// Numbers are rounded to 4 places; ready strings (…Text) for the captions, a negative in them with the minus sign
// U+2212 (as the panel's label).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sceneOf, nearestCopies, hiddenCentres, colourName, PAGE } from '../lib/engine.mjs';
import { cycle, contradictionsOf, classesByK } from '../lib/rules.mjs';
import { crossingsOf, verticesOf, clearance, side, dist, apply, mdot, mcross, footOf } from '../lib/geometry.mjs';
import { panel, GROUND, INK, RIM, SIZE, GAP, DISC_SHARE, bytesOf } from '../lib/draw.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), STUDY = path.resolve(HERE, '..');
const PAGE_URL = 'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html';
/** The three types' colours (weaving.js PARTS[0..2]), and their names. */
const TYPE_COLOUR = ['#0072B2', '#D55E00', '#882E72'];
const TYPE_NAME = ['blue', 'vermilion', 'purple'];
/** The tint of the fail panel's triple points (SPEC section 5: "a triangle that matters may be tinted"). */
const TINT = '#ffd84d', TINT_EDGE = '#22222a';

// ---------------------------------------------------------------------------------------------------------------
// the panels (states chosen with RES/build/fig-gallery/explore.mjs and by looking: see each `chosen`)

// (the search: 17 Lengths 0.9 to 5.4, log-spaced, x 16 Twists -0.475 to 0.475 in steps of 0.0559 without +-0.2515;
// the counts below are of its 272 states a surface; candidates were drawn with --batch and looked at side by side)
const SEARCH = 'Of the 272 states of the search (17 Lengths 0.9 to 5.4 x 16 Twists -0.475 to 0.475)';
export const PANELS = [
  {
    name: 'gallery-3333', sig: '3333', state: 'k=3333&p=01a.a23&c=2.4658_0.1956_1', frame: { at: 'cone', order: 3 },
    chosen: `${SEARCH}, 92 have a window holding the three types and 16 of those take the widest bands, 0.11; this is one of them, its window the shortest class of each type. Of 10 candidates (5 states, the middle on a crossing or on an order-3 point), this one by looking: the order-3 point in the middle, ringed by crossings of all three types.`,
  },
  {
    name: 'gallery-3344', sig: '3344', state: 'k=3344&p=01a.a23&c=2.758_0.1956_1', frame: { at: 'cone', order: 4 },
    chosen: `${SEARCH}, 90 have a window holding the three types; the widest bands any of them takes are 0.1087 (none reaches 0.11), at Length 2.758 and Twist +-0.1956, its window the shortest class of each type. Of 9 candidates (3 states, the middle on a crossing, an order-3 or an order-4 point), this one by looking: an order-4 point in the middle.`,
  },
  {
    name: 'gallery-2345', sig: '2345', state: 'k=2345&p=01a.a23&c=2.2045_0.4191_1', frame: { at: 'cone', order: 2 },
    narrow: 'no state of the search allows it on 2345 (the widest: 0.0577 for the window, 0.0582 for the shortest class of each type)',
    chosen: `${SEARCH}, 96 have a window holding the three types and none takes bands of 0.085: the widest is 0.0577, at Length 2.2045 and Twist +-0.4191 (its window the shortest class of each type), held back by a triangle of three types 0.38 from the order-2 point. Of 9 candidates (3 states, the middle on the order-2 point, on that triangle or on a crossing), this one by looking: the order-2 point in the middle.`,
  },
  {
    name: 'gallery-4567', sig: '4567', state: 'k=4567&p=01a.a23&c=3.0848_0.1956_1', frame: { at: 'crossing' },
    chosen: `${SEARCH}, 84 have a window holding the three types and 70 of those take 0.11; this one, whose three classes are nearer in length (3.08, 3.68, 4.01) than at Length 2.758 (2.76 and 3.8 to 4.6). Of 11 candidates (5 states, the middle on a crossing, an order-4 or an order-5 point), this one by looking: a crossing in the middle (on a cone point the middle is empty).`,
  },
  {
    name: 'gallery-iiii', sig: 'iiii', state: 'k=iiii&p=01a.a23&c=3.8591_0.1956_1', frame: { at: 'crossing', rank: 1 },
    chosen: `${SEARCH}, 80 have a window holding the three types, all at 0.11; this one, whose three classes are near in length (3.61, 3.86, 4.12; at Length 2.758 they are 2.76 and 4.5 to 5.0). Of 11 candidates (6 states, the middle on the nearest or the second-nearest crossing), this one by looking: the second-nearest crossing in the middle.`,
  },
  {
    name: 'gallery-2223', sig: '2223', state: 'k=2223&p=01a.a23&c=2.4658_0.1956_1', frame: { at: 'cone', order: 3 },
    chosen: `${SEARCH}, 134 have a window holding the three types and 30 of those take 0.11; this one, whose three classes are the three seals, each through two of the three order-2 points. Of 9 candidates (3 states, the middle on an order-2 point, the order-3 point or a crossing), this one by looking: the order-3 point in the middle.`,
  },
  {
    name: 'gallery-3339', sig: '3339', state: 'k=3339&p=01a.a23&c=2.758_0.1956_1', frame: { at: 'cone', order: 3 },
    narrow: 'no state of the search allows it on 3339 (the widest: 0.0737 for the window, 0.0744 for the shortest class of each type)',
    chosen: `${SEARCH}, 92 have a window holding the three types and none takes bands of 0.085: the widest is 0.0737, at Length 2.758 and Twist +-0.1956 (its window the shortest class of each type), with no order-2 point: the triangle that holds it back lies 1.03 from an order-3 point. Of 14 candidates (4 states, the middle on a crossing, an order-3 point, the order-9 point or that triangle), this one by looking: an order-3 point in the middle (on the order-9 point the middle is empty).`,
  },
  {
    name: 'gallery-2399', sig: '2399', state: 'k=2399&p=01a.a23&c=2.2045_0.1956_1', frame: { at: 'cone', order: 2 },
    narrow: 'no state of the search allows it on 2399 (the widest: 0.0565 for the window, 0.0577 for the shortest class of each type)',
    chosen: `${SEARCH}, 92 have a window holding the three types and none takes bands of 0.085: the widest is 0.0565, at Length 2.2045 and Twist +-0.1956 (its window the shortest class of each type), held back by a triangle of three types 0.47 from the order-2 point. Of 9 candidates (3 states, the middle on the order-2 point, on that triangle or on a crossing), this one by looking: the order-2 point in the middle.`,
  },
  {
    name: 'gallery-2233-fail', sig: '2233', state: 'k=2233&p=01a.a23&c=2.4658_-0.3632_1', frame: { at: 'triple' },
    fail: true, half: 'others', mode: 'window', tintAll: true, permanence: {},
    drawnThere: 'observed: where the crossing of the blue seal and the vermilion band is left unresolved, the picture shows vermilion over blue, against the rule, while vermilion over purple and purple over blue there follow it (seen in a zoom of the middle; read back in headless Chrome at the 3 of the 37 where a point of the overlap lies clear of the purple band, RES/build/fig-gallery/failread.mjs)',
    chosen: `${SEARCH}, all 272 have a point where three lines of the three types meet: the shortest class of each type always passes through one (the least clearance is 0 in every state), and so does every window holding the three types (120 states). This one, whose window is exactly three classes, one of each type: vermilion 1.58, purple 2.38 and the blue seal 2.47 through the two order-2 points. Of 7 candidates (6 states), this one by looking, with the point where the three meet nearest the middle slid to the middle and every copy drawn woven tinted.`,
  },
];

// ---------------------------------------------------------------------------------------------------------------
// helpers

const r4 = (v) => (Number.isFinite(v) ? +v.toFixed(4) : null);
/** two decimals, as the ready texts write them: a negative with the minus sign U+2212, not a hyphen */
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2).replace(/^-/, '−') : '–');
/** The types 0, 1, 2 that a scene's classes hold (separating classes of a sphere with four point features). */
const typesOf = (S) => new Set(S.nF === 4 ? S.classes.filter((c) => c.separating && c.type >= 0 && c.type <= 2).map((c) => c.type) : []);
/** The disc coordinates of a point of the hyperboloid in a 360-unit panel. */
const Rpx = (DISC_SHARE * SIZE) / 2, cx = SIZE / 2, cy = SIZE / 2;
const SX = (p) => cx + (Rpx * p[0]) / (1 + p[2]), SY = (p) => cy - (Rpx * p[1]) / (1 + p[2]);
/** The boost that carries the middle (0, 0, 1) to the point c of the hyperboloid. */
function boostTo(c) {
  const k = 1 / (1 + c[2]);
  return [1 + c[0] * c[0] * k, c[0] * c[1] * k, c[0], c[0] * c[1] * k, 1 + c[1] * c[1] * k, c[1], c[0], c[1], c[2]];
}
/** The points where three or more lines meet: [{ p, lines: [line index], types: Set }] (lib/geometry.mjs verticesOf). */
function multiPoints(S, Rx) {
  const X = crossingsOf(S.lines, Rx), V = verticesOf(X);
  const byK = classesByK(S);
  return V.multi.map((v) => ({ p: v.p, lines: v.lines, types: new Set(v.lines.map((i) => byK.get(S.lines[i].k).type)) }));
}

/** Where to slide the picture's middle to (SPEC: "a crossing or a cone point near the middle"). */
function framePoint(S, frame) {
  if (!frame || !frame.at) return null;
  if (frame.at === 'point') return frame.p;
  if (frame.at === 'crossing') {
    // the crossing nearest the middle, or the rank-th nearest; of two given classes' types if asked
    const X = crossingsOf(S.lines, 3).filter((x) => {
      if (!frame.types) return true;
      const byK = classesByK(S), a = byK.get(S.lines[x.i].k).type, b = byK.get(S.lines[x.j].k).type;
      return (a === frame.types[0] && b === frame.types[1]) || (a === frame.types[1] && b === frame.types[0]);
    }).sort((a, b) => a.p[2] - b.p[2]);
    if (!X.length) throw new Error('frame: no crossing');
    return X[Math.min(frame.rank || 0, X.length - 1)].p;
  }
  if (frame.at === 'cone') {
    const C = S.cones.filter((q) => frame.order === undefined || q.order === frame.order).sort((a, b) => a.p[2] - b.p[2]);
    if (!C.length) throw new Error('frame: no cone point of order ' + frame.order);
    return C[Math.min(frame.rank || 0, C.length - 1)].p;
  }
  if (frame.at === 'triple') {
    const M = multiPoints(S, 3).filter((v) => v.types.size === 3).sort((a, b) => a.p[2] - b.p[2]);
    if (!M.length) throw new Error('frame: no point where three types meet');
    return M[Math.min(frame.rank || 0, M.length - 1)].p;
  }
  if (frame.at === 'tightest') {
    // the incentre of the tightest triangle of three types nearest the middle (the crowd round an order-2 point)
    const t = tightest(S);
    if (!t.list.length) throw new Error('frame: no triangle of three types');
    const best = t.list.filter((u) => u.rho < t.least * (1 + 1e-6)).sort((a, b) => a.q[2] - b.q[2]);
    return best[Math.min(frame.rank || 0, best.length - 1)].q;
  }
  throw new Error('frame: ' + JSON.stringify(frame));
}

/** The triangles of three types with their clearance at half-width 1 (their inradius), up to rhoMax. */
function tightest(S, { rhoMax = 2, X = null } = {}) {
  const XX = X || crossingsOf(S.lines, S.R - 0.3), rule = cycle(+1);
  const top = Int32Array.from(XX, (x) => { const a = rule(S, x); return a.undefined || a.fused ? -1 : a.over; });
  const c = contradictionsOf(S, top, XX, { rhoMax, widths: () => 1 });
  return { list: c.triples, least: c.least, X: XX, top };
}

/**
 * The region the three bands of a triple point share (each the points within h of its line), as a polygon in the
 * panel: along each geodesic ray from the point c the region ends where the ray leaves the first band (sinh r =
 * sinh h / |cos(angle to the line's normal)|), sampled every half degree and thinned (Ramer-Douglas-Peucker, 0.04 units).
 */
function sharedRegion(c, normals, h) {
  const B = boostTo(c), Bi = [B[0], B[1], -B[2], B[3], B[4], -B[5], -B[6], -B[7], B[8]];
  const dirs = normals.map((n) => { const m = apply(Bi, n), s = Math.hypot(m[0], m[1]); return [m[0] / s, m[1] / s]; });
  const pts = [];
  for (let j = 0; j < 720; j++) {
    const t = (j * Math.PI) / 360, u = [Math.cos(t), Math.sin(t)];
    let r = Infinity;
    for (const d of dirs) { const a = Math.abs(d[0] * u[0] + d[1] * u[1]); if (a > 1e-12) r = Math.min(r, Math.asinh(Math.sinh(h) / a)); }
    const p = apply(B, [Math.sinh(r) * u[0], Math.sinh(r) * u[1], Math.cosh(r)]);
    pts.push([SX(p), SY(p)]);
  }
  return thin(pts, 0.04);
}
function thin(pts, tol) {
  // Ramer-Douglas-Peucker on a closed polygon (split at two far points)
  const far = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  let i0 = 0, i1 = 0, best = -1;
  for (let j = 0; j < pts.length; j++) { const d = far(pts[0], pts[j]); if (d > best) { best = d; i1 = j; } }
  const rdp = (P) => {
    if (P.length < 3) return P;
    const [a, b] = [P[0], P[P.length - 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let k = -1, dm = -1;
    for (let j = 1; j < P.length - 1; j++) { const d = Math.abs((b[0] - a[0]) * (a[1] - P[j][1]) - (a[0] - P[j][0]) * (b[1] - a[1])) / L; if (d > dm) { dm = d; k = j; } }
    if (dm <= tol) return [a, b];
    const l = rdp(P.slice(0, k + 1)), r = rdp(P.slice(k));
    return [...l.slice(0, -1), ...r];
  };
  const A = rdp(pts.slice(i0, i1 + 1)), Bp = rdp([...pts.slice(i1), pts[0]]);
  return [...A.slice(0, -1), ...Bp.slice(0, -1)];
}
const pathOf = (pts) => 'M' + pts.map((p) => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L') + 'Z';

/** Labels for the cone points of order 2 (their copy nearest the middle), as lib/draw.mjs writes names. */
function orderLabels(S, which = (q) => q.order === 2) {
  const out = [];
  for (const q of Object.values(nearestCopies(S))) {
    if (q.cusp || !which(q)) continue;
    const x = SX(q.p), y = SY(q.p), r = Math.max(0.7, Math.min(4.2, (0.045 * Rpx) / (1 + q.p[2]))), dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
    const ux = d > 1 ? dx / d : 0.6, uy = d > 1 ? dy / d : -0.8;
    out.push({ x: x + ux * (r + 8), y: y + uy * (r + 8) + 5, text: String(q.order), letter: q.letter, p: q.p });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// one panel

export function make(spec) {
  const rule = cycle(+1), notes = [];
  // the classes: the page's window if it holds the three types, else one class of each type
  const W0 = sceneOf(spec.state, { classes: 'window' }), winTypes = typesOf(W0);
  let mode = spec.mode || (winTypes.size === 3 ? 'window' : 'shortestPerType');
  const S0 = mode === 'window' ? W0 : sceneOf(spec.state, { classes: mode });
  const p = framePoint(S0, spec.frame);
  const S = p ? sceneOf(spec.state, { classes: mode, centre: p }) : S0;
  const types = typesOf(S);
  if (types.size !== 3) throw new Error(`${spec.name}: the classes hold types ${[...types]} only`);
  if (mode === 'window') {
    // (the window at the framed view: the same classes as before the slide?)
    const a = W0.classes.map((c) => c.len.toFixed(5)).join(' '), b = S.classes.map((c) => c.len.toFixed(5)).join(' ');
    if (a !== b) notes.push(`the window's classes changed with the slide: ${a} before, ${b} after`);
  }
  const colours = (cls) => (cls.type >= 0 && cls.type <= 2 ? TYPE_COLOUR[cls.type] : cls.colour);
  const label = spec.label || labelOf(S, spec);
  const opts = { gap: GAP, colours, cones: true, names: false, label, id: spec.name.replace(/[^a-z0-9]/gi, '') };
  let halfWhy = null;
  if (spec.half === 'others') {
    // (the fail panel: the widest width, up to 0.11, at which no triangle of three types other than the points where
    // the three meet comes within the margin 1.15 of the drawn reach; those points no width can resolve)
    const T0 = tightest(S), D2 = (T0.list.find((t) => t.rho >= 1e-9) || { rho: Infinity }).rho;
    opts.half = +Math.min(0.11, (D2 / 1.15 - GAP / (Rpx / 2)) / RIM).toFixed(4);
    halfWhy = `the widest (up to 0.11) at which no triangle of three types other than the triple points has clearance within 1.15 of the drawn reach (the next tightest has inradius ${D2.toFixed(4)})`;
  } else if (spec.half !== undefined) opts.half = spec.half;
  const out = panel(S, rule, opts);
  let svg = out.svg;
  // (the half-width drawn, unrounded: facts.half is rounded to 4 places, and the margins below are computed on it)
  const facts = out.facts, lines = out.lines, h = typeof facts.half === 'number' && lines.length ? lines[0].half : NaN;
  if (lines.some((l) => Math.abs(l.half - h) > 1e-12)) throw new Error(`${spec.name}: the bands are not of one width`);
  const hGap = GAP / (Rpx / 2);
  // the least clearance of three bands of the three types (the only triples the cyclic rule cannot lay)
  const S2 = { ...S, lines };
  const T = tightest(S2);
  const conc = T.list.filter((t) => t.rho < 1e-9), rest = T.list.filter((t) => t.rho >= 1e-9);
  const D = T.least, D2 = rest.length ? rest[0].rho : Infinity;
  const byK = classesByK(S);
  const pageW = (i) => byK.get(S.lines[i].k).pageHalf;
  let atPage = Infinity;
  for (const t of T.list) { const r = clearance([lines[t.a].n, lines[t.b].n, lines[t.c].n], [pageW(t.a), pageW(t.b), pageW(t.c)]).rho; if (r < atPage) atPage = r; }
  const where = (t) => {
    if (!t) return null;
    let best = null;
    for (const q of S.cones) { const d = dist(q.p, t.q); if (!best || d < best.d) best = { d, order: q.order, letter: q.letter }; }
    const fromMiddle = r4(Math.acosh(Math.max(1, t.q[2])));
    return best ? { nearestCone: best.letter, order: best.order, distance: r4(best.d), fromMiddle } : { nearestCone: null, fromMiddle };
  };
  // (of the triangles as tight as the tightest, copies of one another, the one nearest the middle)
  const nearest = (list) => { const t0 = list[0]; return t0 ? list.filter((t) => t.rho <= t0.rho * (1 + 1e-9) + 1e-12).sort((a, b) => a.q[2] - b.q[2])[0] : null; };
  const leastRho = {
    D: r4(D), drawn: r4(D / h), reach: r4(D / (RIM * h + hGap)), page: r4(atPage), full: r4(D / PAGE.WEAVE.W0),
    triangles: T.list.length, concurrent: conc.length, at: where(nearest(T.list)),
    ...(conc.length ? { Dothers: r4(D2), drawnOthers: r4(D2 / h), reachOthers: r4(D2 / (RIM * h + hGap)), atOthers: where(nearest(rest)) } : {}),
    text: Number.isFinite(D) ? f2(D / h) : 'none within reach',
    scope: `every triangle of three lines of the three types whose crossings lie within ${(S.R - 0.3).toFixed(1)} of the middle (inradius up to 2)`,
  };
  // the fail panel: the points where the three types meet, tinted
  let triple = null;
  if (spec.fail) {
    const M = multiPoints(S2, S.R - 0.3).filter((v) => v.types.size === 3).sort((a, b) => a.p[2] - b.p[2]);
    const shown = M.filter((v) => (2 * h * Rpx) / (1 + v.p[2]) >= 2.5);           // (where the bands are woven at all: weaveMin)
    const tintAt = spec.tintAll ? shown : shown.slice(0, 1);
    let tints = '';
    for (const v of tintAt) {
      const ns = v.lines.slice(0, 3).map((i) => lines[i].n);
      tints += `<path fill="${TINT}" fill-opacity="${v === shown[0] ? 0.85 : 0.6}" stroke="${TINT_EDGE}" stroke-width="${v === shown[0] ? 1.1 : 0.7}" stroke-linejoin="round" d="${pathOf(sharedRegion(v.p, ns, h))}"/>\n`;
    }
    svg = svg.replace('</g>\n<circle', tints + '</g>\n<circle');
    const v0 = M[0];
    // the tests: concurrent; the midpoint of a seal; the centre of a half turn keeping the lines and cone points, not the group's
    const offBy = Math.max(...v0.lines.map((i) => Math.abs(Math.asinh(side(lines[i].n, v0.p)))));
    const seal = v0.lines.map((i) => byK.get(S.lines[i].k)).find((c) => c.on);
    let mid = null;
    if (seal) {
      const ends = S.cones.filter((q) => (seal.on >> q.f) & 1 && Math.abs(side(lines[v0.lines.find((i) => byK.get(S.lines[i].k) === seal)].n, q.p)) < 1e-7 * q.p[2]).map((q) => ({ q, d: dist(q.p, v0.p) })).sort((a, b) => a.d - b.d);
      if (ends.length >= 2) mid = { ends: ends.slice(0, 2).map((e) => `${e.q.letter} (order ${e.q.order}) at ${e.d.toFixed(6)}`), equal: Math.abs(ends[0].d - ends[1].d) < 1e-6, segment: r4(dist(ends[0].q.p, ends[1].q.p)), half: r4(seal.len / 4) };
    }
    const X3 = crossingsOf(S.lines, 2.5), HC = hiddenCentres(S, X3);
    const hc = HC.find((c) => dist(c.p, v0.p) < 1e-6);
    // the crossings of two types by pair (within the radius the facts count), and how many are points where the three meet
    const clsOf = (i) => byK.get(lines[i].k), atTriple = (x) => M.some((v) => v.lines.includes(x.i) && v.lines.includes(x.j));
    const byPair = {};
    for (const x of crossingsOf(lines, S.R - 0.3)) {
      const a = clsOf(x.i), b = clsOf(x.j);
      if (a.type === b.type) continue;
      const key = [a, b].sort((u, w) => u.type - w.type).map((c) => TYPE_NAME[c.type] + (c.on ? ' (seal)' : '')).join(' x ');
      const e = byPair[key] || (byPair[key] = { crossings: 0, atTriplePoints: 0 });
      e.crossings++;
      if (atTriple(x)) e.atTriplePoints++;
    }
    // the alternation defects of the facts (lib/geometry.mjs alternationDefects, the same crossings), sorted by cause
    const Xin = out.X.filter((x) => x.p[2] <= Math.cosh(S.R - 0.3)), topIn = out.X.map((x, q) => q).filter((q) => out.X[q].p[2] <= Math.cosh(S.R - 0.3)).map((q) => out.answers.top[q]);
    const why = { pairs: 0, bad: 0, nextToTriplePoint: 0, runOfOneType: 0, other: 0 }, along = lines.map(() => []);
    Xin.forEach((x, q) => { along[x.i].push(q); along[x.j].push(q); });
    along.forEach((list, i) => {
      if (list.length < 2) return;
      const n = lines[i].n, f = footOf(n), T = mcross(n, f);
      const s = new Map(list.map((q) => [q, Math.atanh(mdot(T, Xin[q].p) / -mdot(f, Xin[q].p))]));
      list.sort((u, v) => s.get(u) - s.get(v));
      for (let k = 1; k < list.length; k++) {
        const u = list[k - 1], v = list[k];
        if (s.get(v) - s.get(u) < 1e-6 || topIn[u] < 0 || topIn[v] < 0) continue;
        why.pairs++;
        if ((topIn[u] === i) !== (topIn[v] === i)) continue;
        why.bad++;
        const other = (q) => clsOf(Xin[q].i === i ? Xin[q].j : Xin[q].i).type;
        if (atTriple(Xin[u]) || atTriple(Xin[v])) why.nextToTriplePoint++;
        else if (other(u) === other(v)) why.runOfOneType++;
        else why.other++;
      }
    });
    // the crossings the layout leaves unresolved, by pair of types, with the rule's answer there
    const unresolvedPairs = {}, givenQ = [];
    out.X.forEach((x, q) => { if (out.answers.top[q] >= 0) givenQ.push(q); });
    givenQ.forEach((q, t) => {
      if (out.layout.status[t] !== 'unresolved') return;
      const x = out.X[q], a = clsOf(x.i), b = clsOf(x.j), up = clsOf(out.answers.top[q]);
      const key = `${[a, b].sort((u, w) => u.type - w.type).map((c) => TYPE_NAME[c.type] + (c.on ? ' (seal)' : '')).join(' x ')}; the rule puts ${TYPE_NAME[up.type]} on top`;
      unresolvedPairs[key] = (unresolvedPairs[key] || 0) + 1;
    });
    triple = {
      inPicture: M.length, drawnWoven: shown.length, tinted: tintAt.length, unresolvedPairs, ...(spec.drawnThere ? { drawnThere: spec.drawnThere } : {}),
      middle: { fromMiddle: r4(Math.acosh(Math.max(1, v0.p[2]))), lines: v0.lines.length, types: [...v0.types].sort(), offBy: offBy.toExponential(2), sealMidpoint: mid, hiddenCentre: hc ? { tested: hc.tested, cones: hc.cones, own: hc.own } : null },
      byPair, defectsWhy: why,
      text: `${M.length} points where the three types meet in the picture, ${shown.length} of them where the bands are woven (tinted)${mid && mid.equal ? `; the one in the middle is the midpoint of the ${TYPE_NAME[seal.type]} seal between the two order-${seal ? S.cones.find((q) => (seal.on >> q.f) & 1).order : ''} points` : ''}`,
    };
    if (spec.permanence) triple.permanence = permanence(spec.sig, spec.permanence);
  }
  // labels: the cone points of order 2
  const labs = spec.labels === false ? [] : orderLabels(S);
  if (labs.length) {
    const text = labs.map((q) => `<text x="${q.x.toFixed(2)}" y="${q.y.toFixed(2)}" text-anchor="middle">${q.text}</text>`).join('\n');
    svg = svg.replace('</svg>\n', `<g font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="600" fill="${INK}" stroke="${GROUND}" stroke-width="3" stroke-linejoin="round" paint-order="stroke">\n${text}\n</g>\n</svg>\n`);
  }
  const view = S.address.split('&v=')[1] || '';
  const classes = S.classes.map((c) => ({
    len: r4(c.len), type: c.type, typeName: c.typeName, colour: colours(c), colourName: colourName(colours(c)), pageColour: c.colour, pageColourName: c.colourName,
    seal: !!c.on, lines: c.lines, pageHalf: r4(c.pageHalf),
  }));
  const mismatch = classes.filter((c) => c.colour.toUpperCase() !== String(c.pageColour).toUpperCase());
  if (mismatch.length) notes.push(`colour by type differs from the page's colour for ${mismatch.length} class(es): ${mismatch.map((c) => `${c.len} ${c.colourName} (page ${c.pageColourName})`).join(', ')}`);
  if (facts.note) notes.unshift(facts.note);
  const f = {
    file: spec.name + '.svg', made: 'tools/fig-gallery.mjs', sig: S.sig, state: S.state, address: S.address,
    link: `../fenchel-nielsen-cut.html#${S.state}&print=weave${view ? '&v=' + view : ''}`,
    linkAbsolute: `${PAGE_URL}#${S.state}&print=weave${view ? '&v=' + view : ''}`,
    length: r4(Number(S.state.split('c=')[1].split('_')[0])), twist: r4(Number(S.state.split('c=')[1].split('_')[1])),
    stateText: `Length ${f2(Number(S.state.split('c=')[1].split('_')[0]))}, Twist ${f2(Number(S.state.split('c=')[1].split('_')[1]))}`,
    classesText: classes.map((c) => `${c.colourName}${c.seal ? ' (a seal)' : ''} ${c.len.toFixed(2)}`).join(', '),
    chosen: spec.chosen || '', frame: spec.frame || null, middle: p ? 'slid to the middle: ' + frameWords(spec.frame) : 'the state\'s own view',
    rule: facts.rule, ruleWords: facts.ruleWords,
    classesFrom: mode, windowTypes: [...winTypes].sort(), windowClasses: W0.classes.length,
    classes, half: facts.half, halfDrawn: h, halfText: Number.isFinite(h) ? h.toFixed(3) : String(facts.half), halfAuto: facts.halfAuto, gap: facts.gap,
    widths: halfWhy ? `one half-width ${opts.half} for every band: ${halfWhy}` : spec.half !== undefined ? `one half-width ${spec.half} for every band, set by hand`
      : `one half-width ${facts.half} for every band, not the page's fading: lib/draw.mjs auto, the widest up to 0.11 at which no triangle of three types comes within 1.15 of the drawn reach${facts.halfAuto && facts.halfAuto.belowLo ? `; under the 0.085 of SPEC section 5${spec.narrow ? ': ' + spec.narrow : ''}` : ''}`,
    leastRho,
    crossings: facts.crossings, woven: facts.woven, fused: facts.fused, leftAsPile: facts.leftAsPile, nearRim: facts.nearRim,
    unresolved: facts.unresolved, unresolvedWhy: facts.unresolvedWhy, patched: facts.patched, forced: facts.forced,
    defects: facts.defects, contradictions: facts.contradictions, base: facts.base, bands: facts.bands, leftOut: facts.leftOut,
    ...(triple ? { triple } : {}),
    labels: labs.map((q) => ({ text: q.text, feature: q.letter })),
    elements: facts.elements, bytes: bytesOf(svg), kb: +(bytesOf(svg) / 1024).toFixed(1),
    note: notes.join('; '),
  };
  return { svg, facts: f, S, out, labels: labs };
}
function frameWords(fr) {
  if (!fr) return '';
  if (fr.at === 'crossing') return fr.types ? `the crossing of types ${fr.types.join(' and ')} nearest the middle${fr.rank ? ` (the ${fr.rank + 1}th)` : ''}` : `the crossing nearest the middle${fr.rank ? ` (the ${fr.rank + 1}th)` : ''}`;
  if (fr.at === 'cone') return `the copy of a cone point of order ${fr.order} nearest the middle${fr.rank ? ` (the ${fr.rank + 1}th)` : ''}`;
  if (fr.at === 'triple') return 'the point where the three types meet nearest the middle';
  if (fr.at === 'tightest') return 'the incentre of the tightest triangle of three types';
  return JSON.stringify(fr);
}
function labelOf(S, spec) {
  const sig = S.sig === 'iiii' ? '∞∞∞∞' : S.sig, st = S.state.split('c=')[1].split('_');
  const what = spec.fail ? 'one class of each type woven by the cyclic rule, which fails where the three types meet (tinted)' : 'the bands woven by the cyclic rule, blue over vermilion, vermilion over purple and purple over blue';
  return `${sig} at Length ${f2(Number(st[0]))} and Twist ${f2(Number(st[1]))}: ${what}, each band cut where it passes under another.`;
}

/** 2233: over a grid of Length x Twist, does the shortest class of each type always pass through one point? */
export function permanence(sig, { lens = [1, 1.4, 1.9, 2.6, 3.4, 4.2], tws = [-0.4, -0.3, -0.15, -0.05, 0.1, 0.2, 0.35, 0.45] } = {}) {
  let states = 0, always = 0, leastOff = 0;
  const fails = [];
  for (const L of lens) for (const t of tws) {
    const st = `k=${sig}&p=01a.a23&c=${L}_${t}_1`;
    let S;
    try { S = sceneOf(st, { classes: 'shortestPerType', R: 3.2 }); } catch (e) { fails.push(st + ': ' + e.message); continue; }
    states++;
    const M = multiPoints(S, 2.4).filter((v) => v.types.size === 3);
    if (M.length) {
      always++;
      for (const v of M) for (const i of v.lines) leastOff = Math.max(leastOff, Math.abs(Math.asinh(side(S.lines[i].n, v.p))));
    } else fails.push(st + ': no point of three types within 2.4');
  }
  return { grid: `${lens.length} Lengths (${lens.join(', ')}) x ${tws.length} Twists (${tws.join(', ')})`, states, withTriplePoint: always, worstOffBy: leastOff.toExponential(2), fails };
}

// ---------------------------------------------------------------------------------------------------------------
// the command

function main() {
  const args = process.argv.slice(2);
  let out = path.join(STUDY, 'figures'), only = null, list = PANELS;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out = path.resolve(args[++i]);
    else if (args[i] === '--only') only = args[++i].split(',').map((s) => (s.startsWith('gallery-') ? s : 'gallery-' + s));
    else if (args[i] === '--batch') list = JSON.parse(fs.readFileSync(args[++i], 'utf8'));
    else throw new Error('unknown argument ' + args[i]);
  }
  fs.mkdirSync(out, { recursive: true });
  for (const spec of list) {
    if (only && !only.includes(spec.name)) continue;
    const t0 = Date.now();
    let r;
    try { r = make(spec); } catch (e) { console.log(`${spec.name}: FAILED ${e.message}`); continue; }
    fs.writeFileSync(path.join(out, spec.name + '.svg'), r.svg);
    fs.writeFileSync(path.join(out, spec.name + '.json'), JSON.stringify(r.facts, null, 1) + '\n');
    const f = r.facts, L = f.leastRho;
    console.log(`${spec.name}: ${f.classesFrom} (window types ${f.windowTypes.join('')}, ${f.windowClasses} classes) ${f.classes.length} classes [${f.classes.map((c) => c.type + ':' + c.len.toFixed(2)).join(' ')}] half ${f.halfText} | D ${L.D} rho drawn ${L.drawn} reach ${L.reach} page ${L.page} full ${L.full} near ${L.at && L.at.nearestCone ? L.at.order + '@' + L.at.distance : '-'} | woven ${f.woven}/${f.crossings} unresolved ${f.unresolved} defects ${f.defects.bad}/${f.defects.pairs} | ${f.kb} KB ${Date.now() - t0} ms${f.note ? ' | ' + f.note : ''}`);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
