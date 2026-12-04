// pattern.js — the pattern: Voronoi chainmail. Nothing in it is cut, so no slider can break it.
//
// After the "Intrinsic Voronoi Chainmail Collars" of the PQRS Weaves page (28 Nov 2026): round every copy of every
// cone point lies a COLLAR, the rim of that point's Voronoi cell among all cone points, pushed out by the factor
// `overlap` towards cone points of other kinds (so neighbouring collars link like mail) and held back from cone points
// of its own kind (so two collars of one colour never touch). Each cone point has its own colour and its own tier:
// where two collars cross, the same one is on top everywhere. A cut that has been made is a BELT along its geodesic,
// above all collars. The collars depend on the surface's shape alone, not on how it is cut, and they move
// continuously with every Length and Twist.
//
//   collars(model)            -> [polygon per cone point], in the frame of the point's own pair of pants (hyperbolic)
//                                or round its model point (flat); a polygon is a closed list of points [x, y, z]
//   scene(model, R)           -> { kind, cones: [{ f, T, p }], rows: [{ c, s, F, p }], lines: [...] }
//
// A model is { kind: 'H', st, geo } or { kind: 'E', st } (model.js builds them).

import { I3, mul, mulInto, apply, applyInto, inv, det, mdot, dist, toOrigin, unitPt, neg, tangentToward, frameAt, frameToward, pointOn, footOn, tx, rot, ty, ROT_PI, horo, horoMark, horoDist, ORIGIN } from './hyp.js';
import { tilesNear, tileHere, evenAt, TileSet, inCollar, createIncrementalTiler, elementaryTiles } from './tree.js';
import { Heap, gapTo, _segStart as segStart } from './carve.js';
import { sceneFlat, neighboursFlat, modelOf } from './flat.js';
import { sceneEuclid, collarsEuclid, pickEuclid } from './euclidean.js';
import { sceneSphere, collarsSphere, pickSphere } from './sphere.js';

const FLIP_X = [-1, 0, 0, 0, 1, 0, 0, 0, 1], FLIP_Y = [1, 0, 0, 0, -1, 0, 0, 0, 1];
/** Bound ring vertex count safely for large p (e.g. p = 30, 99) while preserving exact p-fold symmetry. */
const ringCount = (p, target) => (p <= 24 ? p * Math.max(1, Math.round(target / p)) : p * Math.max(1, Math.floor(120 / p)));

export const OVERLAP = 1.08, OWN = 0.84, SAMPLES = 40;
/**
 * How wide a feature's ribbon is in the chainmail (half of it, in units of the surface: what disc.js and chain-gl.js
 * take as `rib`).
 *
 * His note, Thu 3 Dec 2026, on 23∞: "the blue one is very thick and overlaps everything else. Everything else is
 * essentially not visible, redo the logic for ribbon widths to make colors more equally represented".
 *
 * Every ribbon was 0.15 wide. Two neighbouring rims run side by side along the wall between their cells, each pushed
 * past it by the same share of its distance to it: where the wall is h from both, their middle lines are
 * 2 (overlap - 1) h = 0.16 h apart (and 2 (1 - OWN) h = 0.32 h between two copies of one feature, which are held
 * back). On 3333 the nearest wall is 0.91 off and the gap is 0.15: the ribbons lie side by side. On 23∞ it is 0.27
 * off, the gap is 0.044, and the ribbon drawn last covered all but a sliver of its neighbours.
 *
 * So a ribbon is no wider than the narrowest gap its rim has to a neighbour: RIB_FILL of it, and RIB_WIDE at most (the
 * width it always had), RIB_THIN at least. One width for the whole rim, so it changes smoothly with every Length and
 * Twist (the nearest wall's distance does), and a rim with room all round is as it was.
 *   room: { own, oth }, what rims() measured for the feature: the distance to the nearest wall of its cell, to
 *   another copy of itself and to another feature.
 */
export const RIB_WIDE = 0.075, RIB_THIN = 0.011, RIB_FILL = 1;
export function ribOf(room, overlap = OVERLAP, own = OWN) {
  if (!room) return RIB_WIDE;
  const gap = Math.min(2 * (overlap - 1) * room.oth, 2 * (1 - own) * room.own);
  return Math.max(RIB_THIN, Math.min(RIB_WIDE, 0.5 * RIB_FILL * gap));
}

function clip(poly, nx, ny, rhs) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = a[0] * nx + a[1] * ny - rhs, db = b[0] * nx + b[1] * ny - rhs;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
  }
  return out;
}
/**
 * A convex polygon round the origin as a ring of points, one in each of n evenly spaced directions starting from the
 * direction `phi0`, rounded off by a few passes of averaging. The directions are counted from phi0, the direction
 * to the nearest other cone point, and n is a multiple of the cone point's order: so the ring is the same set of
 * points whichever pair of pants' frame it is worked out in, and a re-cut leaves the chainmail pixel for pixel.
 */
function smooth(poly, order = 1, phi0 = 0, passes = 3) {
  const m = poly.length, n = ringCount(order, SAMPLES);
  let pts = [];
  for (let k = 0; k < n; k++) {
    const phi = phi0 + (2 * Math.PI * k) / n, dx = Math.cos(phi), dy = Math.sin(phi);
    let best = Infinity;
    for (let i = 0; i < m; i++) {
      const a = poly[i], b = poly[(i + 1) % m], ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-14) continue;
      const t = (a[0] * ey - a[1] * ex) / den, u = (a[0] * dy - a[1] * dx) / den;
      if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
    }
    if (!Number.isFinite(best)) best = 0;
    pts.push([best * dx, best * dy]);
  }
  for (let p = 0; p < passes; p++) pts = pts.map((c, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]; return [0.25 * a[0] + 0.5 * c[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * c[1] + 0.25 * b[1]]; });
  return pts;
}
/** The direction to count from: to the nearest other cone point (of equally near ones, the one of the lowest index). */
function countFrom(nbrs) {
  let best = null;
  for (const q of nbrs) if (!best || q.d < best.d - 1e-7 || (Math.abs(q.d - best.d) <= 1e-7 && q.f < best.f)) best = q;
  return best ? Math.atan2(best.u[1], best.u[0]) : 0;
}
/**
 * The collar round the origin of a chart in which straight lines are geodesics (the Klein disc of the hyperbolic
 * plane, or the plane itself), given the other cone points there as { f, u: unit direction, d: distance }.
 * tanhOf maps a distance to the chart's radius (tanh, or the identity). Returns { ring, reach }.
 */
function collarIn(f, nbrs, tanhOf, big, overlap, own = OWN) {
  let ring = [], cell = [];
  for (let a = 0; a < 16; a++) { const t = (2 * Math.PI * a) / 16; ring.push([big * Math.cos(t), big * Math.sin(t)]); cell.push([big * Math.cos(t), big * Math.sin(t)]); }
  for (const q of nbrs) {
    cell = clip(cell, q.u[0], q.u[1], tanhOf(q.d / 2));
    ring = clip(ring, q.u[0], q.u[1], tanhOf(((q.f === f ? Math.min(own, overlap) : overlap) * q.d) / 2));
    if (ring.length < 3 || cell.length < 3) break;
  }
  let reach = 0;
  for (const v of cell) reach = Math.max(reach, Math.hypot(v[0], v[1]));
  return { ring, reach };
}

/**
 * The collars of the hyperbolic model: one polygon per cone point, in the standard position of its pair of pants.
 * The cone points round P are met by walking the tiles outward from P in the order of their distance, and the walk
 * ends as soon as no tile left can hold a cone point near enough to cut the cell (twice the cell's reach).
 */
function collarsH(model, overlap) {
  const { st, geo } = model, out = [];
  if (st.elementary) return out;
  for (let f = 0; f < st.orders.length; f++) {
    const h = geo.home[f], P = geo.hex[h.y].end[h.i].P, B = toOrigin(P), Bi = inv(B), start = { kind: 'pt', p: P };
    const seenT = new TileSet(), seenP = new TileSet(), heap = new Heap(), nbrs = [];
    const add = (t) => { const H = geo.hex[t.y]; if (!seenT.add(t.y, t.par, apply(t.M, H.centre))) return; t.lb = gapTo(start, H, t.M); heap.push(t); };
    add({ y: h.y, par: 0, M: I3 });
    let cell = [], reach = Infinity, count = 0;
    for (let a = 0; a < 16; a++) { const t = (2 * Math.PI * a) / 16; cell.push([0.9999 * Math.cos(t), 0.9999 * Math.sin(t)]); }
    while (heap.size && count++ < 6000) {
      const t = heap.pop();
      if (t.lb > 2 * reach + 1e-9) break;
      for (let i = 0; i < 3; i++) {
        const e = st.pants[t.y][i];
        if (e.f === undefined) continue;
        const q = apply(B, apply(t.M, geo.hex[t.y].end[i].P)), r = Math.hypot(q[0], q[1]), d = Math.asinh(r);
        if (d < 1e-5 || d > 2 * reach + 1e-9 || !seenP.add(e.f, 0, q)) continue;
        const u = [q[0] / r, q[1] / r];
        nbrs.push({ f: e.f, u, d });
        cell = clip(cell, u[0], u[1], Math.tanh(d / 2));
        let m = 0;
        for (const v of cell) m = Math.max(m, Math.hypot(v[0], v[1]));
        reach = Math.atanh(Math.min(0.999999, m));
      }
      for (const r of geo.nb[t.y][t.par]) add({ y: r.y, par: r.par, M: mul(t.M, r.M) });
    }
    nbrs.sort((a, b) => a.d - b.d);
    const got = collarIn(f, nbrs, Math.tanh, 0.9999, overlap);
    const pts = got.ring.length >= 3 ? smooth(got.ring, st.orders[f], countFrom(nbrs)) : [];
    out.push(pts.map(([u, v]) => { const s = 1 / Math.sqrt(Math.max(1e-12, 1 - u * u - v * v)); return apply(Bi, [u * s, v * s, s]); }));
  }
  return out;
}
/** How far a convex polygon round the origin lies in each of n evenly spaced directions, counted from phi0. */
function raysTo(poly, n, phi0) {
  const m = poly.length, rs = new Array(n).fill(0);
  if (m < 3) return rs;
  for (let k = 0; k < n; k++) {
    const phi = phi0 + (2 * Math.PI * k) / n, dx = Math.cos(phi), dy = Math.sin(phi);
    let best = Infinity;
    for (let i = 0; i < m; i++) {
      const a = poly[i], b = poly[(i + 1) % m], ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-14) continue;
      const t = (a[0] * ey - a[1] * ex) / den, u = (a[0] * dy - a[1] * dx) / den;
      if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
    }
    rs[k] = Number.isFinite(best) ? best : 0;
  }
  return rs;
}
let _softA = new Float64Array(256), _softB = new Float64Array(256);
/** Closed-ring Gaussian blur using reused ping-pong Float64Array buffers. */
function softenArr(rs, v, fast = false) {
  const n = rs.length;
  if (!(v > 0) || n <= 1) return Array.from(rs);
  const maxBlocks = fast ? 4 : 40;
  const P = 12 * Math.max(1, Math.min(maxBlocks, Math.ceil(v / 6)));
  const w = Math.min(0.25, v / (2 * P)), c = 1 - 2 * w;
  if (_softA.length < n) {
    let cap = _softA.length;
    while (cap < n) cap <<= 1;
    _softA = new Float64Array(cap);
    _softB = new Float64Array(cap);
  }
  let a = _softA, b = _softB;
  for (let i = 0; i < n; i++) a[i] = rs[i];
  for (let p = 0; p < P; p++) {
    b[0] = w * a[n - 1] + c * a[0] + w * a[1];
    for (let i = 1; i < n - 1; i++) b[i] = w * a[i - 1] + c * a[i] + w * a[i + 1];
    b[n - 1] = w * a[n - 2] + c * a[n - 1] + w * a[0];
    const tmp = a; a = b; b = tmp;
  }
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = a[i];
  return out;
}
/** A closed run of numbers, blurred by the variance v (in steps squared), as `soften` in rims does. */
function softenRing(rs, v, fast = false) {
  return !(v > 0) ? rs : softenArr(rs, v, fast);
}
/** The rays a cone point of the flat model has, for the other prints (the mail keeps its 40 points). */
const RING_FLAT = 72;
function collarsE(model, overlap, starts, opts = {}) {
  const { st } = model, m = modelOf(st), out = [], fast = !!opts.fast;
  for (let f = 0; f < 4; f++) {
    const c = m.pts[f], nbrs = neighboursFlat(st, f, 3 * Math.max(m.L, m.h * 2)).map((q) => ({ f: q.f, u: [(q.p[0] - c[0]) / q.d, (q.p[1] - c[1]) / q.d], d: q.d })).sort((a, b) => a.d - b.d);
    const got = collarIn(f, nbrs, (x) => x, 50, overlap, opts.own);
    if (opts.make) {
      // (the cell as measured, for the other prints: see `rims`)
      const n = fast ? Math.max(24, RING_FLAT >> 1) : RING_FLAT, w = (2 * Math.PI) / n, phi0 = starts ? starts[f] || 0 : countFrom(nbrs);
      out.push(opts.make({ kind: 'cone', key: 'f' + f, order: 2, n, open: false, rs: raysTo(got.ring, n, phi0), round: (a) => (opts.raw ? a : softenRing(a, ((ROUND * n) / (2 * Math.PI)) ** 2, fast)), gap: (r) => w * r, reach: (r) => r,
        pt: (k, r) => { const phi = phi0 + w * k; return [c[0] + r * Math.cos(phi), c[1] + r * Math.sin(phi), 1]; } }));
      continue;
    }
    // (the ring's points are counted from the direction the cone point's comma is turned to, when the page gives it:
    // counted from the nearest other cone point they were dealt out anew whenever another one became the nearest,
    // and the ring's corners shifted at a stroke)
    const ring = smooth(got.ring, 2, starts ? starts[f] || 0 : countFrom(nbrs)).map(([u, v]) => [c[0] + u, c[1] + v, 1]);
    // (room: half the way to the nearest other cone point, and to the nearest copy of this one: what its ribbon's
    // width is taken from, as in rims)
    let oth = Infinity, own = Infinity;
    for (const q of nbrs) { if (q.f === f) { if (q.d / 2 < own) own = q.d / 2; } else if (q.d / 2 < oth) oth = q.d / 2; }
    ring.room = { oth, own };
    out.push(ring);
  }
  return out;
}
export function collars(model, overlap = OVERLAP, starts = null, opts = {}) {
  if (model.kind === 'B') return [];
  if (model.kind === 'S') return collarsSphere(model.st, overlap, opts);
  if (model.kind === 'E' && model.euclid) return collarsEuclid(model.st, overlap, starts, opts);
  return model.kind === 'H' ? collarsH(model, overlap) : collarsE(model, overlap, starts, opts);
}

/**
 * What the pattern pane draws within the distance R of its centre.
 *   cones  [{ f, T, p }]       a copy of the cone point f at p; T carries its collar polygon there
 *   rows   [{ c, s, F, p }]    one end (side s) of a handle's waist c, once a turn of the waist: F is the frame on the
 *                              waist at p, heading along it with that end's pair of pants on its left
 *   lines  [{ c, n }] (H: a geodesic by its normal)  or  [{ c, p, t }] (E: a point and a direction)
 *   corners [{ k, T, p }]      a copy of the corner k of a crown; T: a frame there whose x axis runs along a mirror
 *                              A CORNER AT INFINITY is no point of the plane: the lines of the mirror that meet
 *                              there cross every horocycle round it, half a unit apart on the one of length 1 (the
 *                              double's, as for a cusp). It is listed once for every second of those lines: T is the
 *                              frame on that horocycle at the line's foot, heading along it with the corner on its
 *                              right; the print in that frame (commas.js, kaleidoPolys) fills the two strips beside
 *                              the line, and so every strip is printed once.
 *   tips   [{ k, X }]          each copy of a corner at infinity once: its ideal point and that horocycle (as `ideal`)
 *   segs   [[a, b], ...]       the stretches of mirror inside the collars of crowns (a mirror with corners is no one
 *                              line: it is made of the seams of the collar's pants, and of its top pants' middle line).
 *                              A stretch that runs to a corner at infinity ends at a point FAR along it, at the rim
 *                              of any picture, and has two more entries. Its SPREAD: how far apart it and the next
 *                              line through that corner are in the picture where they come nearest its middle, in
 *                              radii of the disc (`spreadOf`). And the corners it runs to (one; or two, in the order of its ends), each as its
 *                              horocycle of length 1: at a point p the next line to the corner X is -<p, X> / 2 off.
 *                              Infinitely many lines run to such a corner; whoever draws them lets the crowded ones go.
 *   cusps  [{ f, F, p }]       a cusp (a cone point of order infinity) is no point of the plane: once a turn of its
 *                              horocycle of length 1, the frame F on that horocycle at p, heading along it with the
 *                              cusp on its right (as a row is for a waist)
 *   ideal  [{ f, X }]          each copy of a cusp once: its ideal point, and that horocycle, as the null vector X
 */
/**
 * A point far on along the line from the point p to the ideal point of X (a null vector), beyond the rim of any
 * picture: FAR from the picture's middle or farther. It lies FAR along the line from p, and as much farther as p is
 * farther from the corner than the middle is (-<p, X> and X[2] are e to those two distances from X's horocycle).
 * Counted from p alone, a line that set out 5 away and passed the middle on its way ended 4 beyond it, short of
 * the rim.
 */
export const FAR = 9;
const beyond = (p, X) => { const c = -mdot(p, X), t = FAR + Math.max(0, Math.log(c / X[2])), k = Math.exp(-t), s = Math.sinh(t) / c; return [k * p[0] + s * X[0], k * p[1] + s * X[1], k * p[2] + s * X[2]]; };
/**
 * How far apart the line through the point p towards the corner at infinity X (its horocycle of length 1, as a null
 * vector) and the next of the mirror's lines to that corner are in the picture where they come nearest its middle,
 * in radii of the disc. In the half plane with the corner at infinity and the picture's middle at height 1, those
 * lines stand upright, X[2] / 2 apart; the one at s comes nearest the middle at asinh |s|, which the disc shows at
 * tanh of half of that, s / (1 + w) with w = sqrt(1 + s^2): two neighbours are (X[2] / 2) / (w (1 + w)) apart
 * there. From there on to the corner they close in; the other way they open, to four times that at most at the rim.
 * (The measure goes with how near the line comes to the middle, as the walk that lists the stretches does: the lines
 * have faded out before the walk stops listing them.)
 */
export function spreadOf(p, X) {
  let n0 = p[1] * X[2] - p[2] * X[1], n1 = p[2] * X[0] - p[0] * X[2], n2 = -(p[0] * X[1] - p[1] * X[0]);
  const nn = n0 * n0 + n1 * n1 - n2 * n2;
  if (!(nn > 0)) return 0;
  const w = Math.sqrt(1 + (n2 * n2) / nn);
  return X[2] / (2 * w * (1 + w));
}
/** The point half a unit to the left of a frame, where its band lies (in the frame's own coordinates). */
const BESIDE = [0, Math.sinh(0.5), Math.cosh(0.5)];

export const protoStats = {
  name: 'incremental',
  frames: 0,
  reusedTiles: 0,
  addedTiles: 0,
  evictedTiles: 0,
  fullRebuilds: 0,
  lastRebuildWhy: '',           // (what made the last walk inside a frame necessary: tree.js)
  aheadSwaps: 0,                // (how often a set of tiles made ahead took the place of a walk inside a frame: tree.js, makeAhead)
  get reuseRatio() {
    const total = this.reusedTiles + this.addedTiles;
    return total > 0 ? this.reusedTiles / total : 0;
  },
  reset() {
    this.frames = 0;
    this.reusedTiles = 0;
    this.addedTiles = 0;
    this.evictedTiles = 0;
    this.fullRebuilds = 0;
    this.aheadSwaps = 0;
  },
};

function getSceneMeta(geo, st) {
  if (geo._sceneMeta) return geo._sceneMeta;
  const meta = new Array(st.pants.length);
  const allMirSeams = st.mirrorDouble === 'poly' || st.mirrorDouble === 'half-funnel';
  for (let y = 0; y < st.pants.length; y++) {
    const H = geo.hex[y], pp = st.pants[y], top = !!pp[1].twin, collar = top || allMirSeams || pp.some((e) => e.k !== undefined);
    let collarSegs = null;
    if (collar) {
      const E2 = H.end[2], nv = H.verts.length;
      const far = top ? (E2.kind === 'cone' ? E2.P : E2.kind === 'cusp' ? apply(mul(E2.K, horo(0.25)), ORIGIN) : apply(E2.K, [Math.sinh(E2.len / 4), 0, Math.cosh(E2.len / 4)])) : null;
      if (top) {
        collarSegs = [[ORIGIN, far, null, E2, null, null]];
      } else if (st.mirrorDouble === 'half-funnel') {
        collarSegs = H.sides.filter((sd) => sd.seam !== undefined).map((sd) => {
          const a = H.verts[sd.from], b = H.verts[(sd.from + 1) % nv];
          const eA = (sd.seam + 1) % 3, eB = (sd.seam + 2) % 3;
          const Ea = H.end[eA], Eb = H.end[eB];
          const openA = pp[eA].c !== undefined && !!st.cuts[pp[eA].c].open;
          const openB = pp[eB].c !== undefined && !!st.cuts[pp[eB].c].open;
          let aExt = null, bExt = null;
          if (dist(a, b) > 1e-9) {
            if (openA) aExt = pointOn(frameAt(a, neg(tangentToward(a, b))), FAR);
            if (openB) bExt = pointOn(frameAt(b, neg(tangentToward(b, a))), FAR);
          }
          return [a, b, Ea, Eb, aExt, bExt];
        });
      } else {
        collarSegs = H.sides.filter((sd) => sd.seam !== undefined).map((sd) => [H.verts[sd.from], H.verts[(sd.from + 1) % nv], H.end[(sd.seam + 1) % 3], H.end[(sd.seam + 2) % 3], null, null]);
      }
    }
    const ends = [null, null, null];
    for (let i = 0; i < 3; i++) {
      const e = pp[i];
      const twinCone = !!(e.twin && e.f !== undefined);
      const twinBorder = !!(e.twin && st.mirrorDouble === 'two-border' && e.c !== undefined && (st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined));
      if (e.twin && !twinCone && !twinBorder) continue;
      let cornerT = null, cuspCornerF = null;
      if (e.k !== undefined) {
        if (H.end[i].kind === 'cusp') {
          cuspCornerF = top ? mul(H.end[i].K, horo(0.25)) : H.end[i].K;
        } else {
          const P = H.end[i].P;
          if (top) {
            cornerT = frameToward(P, ORIGIN);
          } else {
            const idx = H.verts.indexOf(P);
            let q = P;
            for (let s = 1; s <= H.verts.length && dist(q, P) < 1e-9; s++) q = H.verts[(idx + s) % H.verts.length];
            cornerT = dist(q, P) > 1e-9 ? frameToward(P, q) : I3.slice();
          }
        }
      }
      const cut = e.c !== undefined ? st.cuts[e.c] : null;
      const isMir = !!(cut && cut.mir !== undefined);
      const isCr = !!(cut && cut.cross !== undefined);
      const isArcCut = !!(cut && cut.arc !== undefined);
      const edgeOk = !collar || st.mirrorDouble === 'half-funnel' || (st.mirrorDouble === 'two-border' && (isMir || isCr));
      ends[i] = {
        e,
        refl: H.refl[(i + 1) % 3],
        end: H.end[i],
        end0: twinCone ? H.end[0] : null,
        cornerT,
        cuspCornerF,
        halfLenLim: cut ? cut.len / 2 + 0.6 : 0,
        isRow: e.s !== undefined,
        isEdge: e.c !== undefined && edgeOk && (isMir || cut.crown !== undefined || isCr),
        isOpen: !!(cut && cut.open),
        isVis: !!(cut && !cut.open && cut.vis),
        isMirror: isMir,
        isCross: isCr,
        isArc: isArcCut,
        isTwinCone: twinCone,
      };
    }
    meta[y] = { top, collar, collarSegs, ends };
  }
  geo._sceneMeta = meta;
  return meta;
}

const _extEven = new Float64Array(9), _extF = new Float64Array(9);
/** Extract all tile-local features in the tile's anchor frame (t.Ma), attached to t.feats. */
function extractTileFeats(geo, st, t) {
  const m = getSceneMeta(geo, st)[t.y], Ma = t.Ma;
  let segs = null, corners = null, tips = null, rows = null, edges = null, cusps = null, ideal = null, cones = null, funnels = null, lines = null;
  if (m.collar && m.collarSegs) {
    for (let s = 0; s < m.collarSegs.length; s++) {
      const [a, b, Ea, Eb, aExt0, bExt0] = m.collarSegs[s];
      const A = apply(Ma, a), Bp = apply(Ma, b);
      if (!(dist(A, Bp) > 1e-9)) continue;
      const ia = !!Ea && Ea.kind === 'cusp', ib = !!Eb && Eb.kind === 'cusp';
      const Xa = ia ? apply(Ma, Ea.X) : null, Xb = ib ? apply(Ma, Eb.X) : null;
      const aExt = aExt0 ? apply(Ma, aExt0) : null, bExt = bExt0 ? apply(Ma, bExt0) : null;
      (segs || (segs = [])).push({ a: A, b: Bp, Xa, Xb, aExt, bExt });
    }
  }
  for (let i = 0; i < 3; i++) {
    const em = m.ends[i];
    if (!em) continue;
    const e = em.e, end = em.end;
    const getEven = () => (t.par === 0 ? Ma : mulInto(_extEven, Ma, em.refl));
    if (e.k !== undefined && end.kind === 'cusp') {
      const base = m.top ? getEven() : Ma;
      const F = mul(base, em.cuspCornerF), p = [F[2], F[5], F[8]];
      (corners || (corners = [])).push({ k: e.k, T: F, p, ideal: true });
      const X = apply(Ma, end.X);
      (tips || (tips = [])).push({ k: e.k, X });
      continue;
    }
    if (e.k !== undefined) {
      const base = m.top ? getEven() : Ma;
      const T = mul(base, em.cornerT), p = [T[2], T[5], T[8]];
      (corners || (corners = [])).push({ k: e.k, T, p, ideal: false });
      continue;
    }
    if (em.isRow) {
      const F = mul(getEven(), end.K), p = [F[2], F[5], F[8]];
      (rows || (rows = [])).push({ c: e.c, s: e.s, halfLenLim: em.halfLenLim, F, p });
    } else if (em.isEdge) {
      const F = mul(getEven(), end.K), p = [F[2], F[5], F[8]];
      (edges || (edges = [])).push({ c: e.c, halfLenLim: em.halfLenLim, flip: det(F) < 0 ? 1 : 0, beside: apply(F, BESIDE), F, p });
      if (st.mirrorDouble === 'half-funnel' && em.isOpen) {
        const Fr = mul(Ma, end.K), qh = 0.25 * (end.len || 2.4);
        const pr = apply(Fr, [Math.sinh(qh), 0, Math.cosh(qh)]);
        (rows || (rows = [])).push({ c: e.c, s: det(Fr) < 0 ? 1 : 0, halfLenLim: em.halfLenLim, F: Fr, p: pr });
      }
    }
    if (em.isTwinCone) {
      const Te = mul(getEven(), FLIP_X), E0 = em.end0;
      if (E0.kind === 'cusp') {
        const F = mul(Te, E0.K), p = [F[2], F[5], F[8]], X = apply(Te, E0.X);
        (cusps || (cusps = [])).push({ f: e.f, F, p });
        (ideal || (ideal = [])).push({ f: e.f, X });
      } else {
        const T = Te.slice(), p = apply(T, E0.P);
        (cones || (cones = [])).push({ f: e.f, T, p });
      }
    } else if (e.f !== undefined && end.kind === 'cusp') {
      const Te = getEven();
      mulInto(_extF, Te, end.K);
      const F = _extF.slice(), p = [F[2], F[5], F[8]], X = apply(Te, end.X);
      (cusps || (cusps = [])).push({ f: e.f, F, p });
      (ideal || (ideal = [])).push({ f: e.f, X });
    } else if (e.f !== undefined) {
      const Te = getEven();
      const T = Te === Ma ? Ma.slice() : Te.slice(), p = apply(T, end.P);
      (cones || (cones = [])).push({ f: e.f, T, p });
    } else if (em.isOpen) {
      (funnels || (funnels = [])).push({ c: e.c, n: apply(Ma, end.n) });
    } else if (em.isVis) {
      (lines || (lines = [])).push({ c: e.c, mirror: em.isMirror, cross: em.isCross, arc: em.isArc, n: apply(Ma, end.n) });
    }
  }
  return { segs, corners, tips, rows, edges, cusps, ideal, cones, funnels, lines };
}

// How the tiler's walk ahead is run (tree.js, makeAhead): after the frame that asked for it has been handed to the
// browser. In a page a timer does that; page.js gives its own clock instead (setSceneDefer), which also knows when the
// frame's work has been measured. Outside a browser nothing runs it, and the tiles are walked inside the frame.
let sceneDefer = typeof window !== 'undefined' && typeof setTimeout === 'function' ? (fn) => { setTimeout(fn, 0); } : null;
const TILER_OPTS = { needM: false, defer: sceneDefer, warm: (geo, t) => { if (!t.feats) t.feats = extractTileFeats(geo, geo.st, t); } };
/** Say how work that may wait until a frame is over is to be run: fn => (run fn later), or null for never (the tiles are then walked inside a frame). */
export function setSceneDefer(fn) { sceneDefer = fn || null; TILER_OPTS.defer = sceneDefer; }

class NormKeySet {
  constructor(initialCap = 64) {
    let cap = 64;
    while (cap < initialCap) cap <<= 1;
    this.cap = cap;
    this.mask = cap - 1;
    this.limit = (cap * 0.625) | 0;
    this.gen = 1;
    this.n = 0;
    this.slotGen = new Int32Array(cap);
    this.slotTag = new Int32Array(cap);
    this.slotX = new Int32Array(cap);
    this.slotY = new Int32Array(cap);
    this.slotZ = new Int32Array(cap);
  }
  clear() {
    this.n = 0;
    this.gen++;
    if (this.gen >= 0x7fffffff) {
      this.slotGen.fill(0);
      this.gen = 1;
    }
  }
  _hash(tag, x, y, z) {
    let h = (Math.imul(tag, 1597334677) + Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647)) | 0;
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b | 0);
    h ^= h >>> 13;
    return h;
  }
  _grow() {
    const oldCap = this.cap, oldGen = this.slotGen, oldTag = this.slotTag, oldX = this.slotX, oldY = this.slotY, oldZ = this.slotZ, g = this.gen;
    const cap = oldCap << 1;
    this.cap = cap; this.mask = cap - 1; this.limit = (cap * 0.625) | 0;
    const slotGen = this.slotGen = new Int32Array(cap), slotTag = this.slotTag = new Int32Array(cap);
    const slotX = this.slotX = new Int32Array(cap), slotY = this.slotY = new Int32Array(cap), slotZ = this.slotZ = new Int32Array(cap);
    const mask = this.mask;
    for (let i = 0; i < oldCap; i++) {
      if (oldGen[i] !== g) continue;
      const tag = oldTag[i], x = oldX[i], y = oldY[i], z = oldZ[i];
      let s = this._hash(tag, x, y, z) & mask;
      while (slotGen[s] === g) s = (s + 1) & mask;
      slotGen[s] = g; slotTag[s] = tag; slotX[s] = x; slotY[s] = y; slotZ[s] = z;
    }
  }
  add(tag, x, y, z) {
    const g = this.gen, mask = this.mask, slotGen = this.slotGen, slotTag = this.slotTag, slotX = this.slotX, slotY = this.slotY, slotZ = this.slotZ;
    const h0 = this._hash(tag, x, y, z);
    let s = h0 & mask;
    while (slotGen[s] === g) {
      if (slotTag[s] === tag && slotX[s] === x && slotY[s] === y && slotZ[s] === z) return false;
      s = (s + 1) & mask;
    }
    if (this.n >= this.limit) {
      this._grow();
      const m2 = this.mask, sg2 = this.slotGen;
      s = h0 & m2;
      while (sg2[s] === g) s = (s + 1) & m2;
    }
    this.slotGen[s] = g; this.slotTag[s] = tag; this.slotX[s] = x; this.slotY[s] = y; this.slotZ[s] = z;
    this.n++;
    return true;
  }
}

const _scenePool = [];
function acquireSceneScratch() {
  const s = _scenePool.pop();
  if (s) {
    s.seenP.clear(); s.seenR.clear(); s.seenK.clear(); s.seenE.clear();
    s.seenC.clear(); s.seenI.clear(); s.seenJ.clear();
    s.seenL.clear(); s.seenF.clear();
    return s;
  }
  return {
    seenP: new TileSet(512), seenR: new TileSet(256), seenK: new TileSet(128), seenE: new TileSet(128),
    seenC: new TileSet(128), seenI: new TileSet(128), seenJ: new TileSet(128),
    seenL: new NormKeySet(64), seenF: new NormKeySet(64),
    v3: new Float64Array(3), hm: new Float64Array(3),
  };
}

function horoMarkInto(out, X) {
  const x0 = X[0], x1 = X[1], x2 = X[2] + 1;
  const q = x2 * x2 - x0 * x0 - x1 * x1;
  const k = (x2 < 0 ? -1 : 1) / Math.sqrt(q > 1e-300 ? q : 1e-300);
  out[0] = x0 * k; out[1] = x1 * k; out[2] = x2 * k;
  return out;
}

export function scene(model, R, opts = null) {
  if (model.kind === 'B') {
    return { kind: 'B', cones: [], rows: [], lines: [], corners: [], segs: [], edges: [], cusps: [], ideal: [], tips: [], rims: [] };
  }
  if (model.kind === 'S') {
    if (!opts || opts.cache !== false) protoStats.frames++;
    return sceneSphere(model.st);
  }
  if (model.kind === 'E') {
    if (!opts || opts.cache !== false) protoStats.frames++;
    if (model.euclid) return sceneEuclid(model.st, R);
    return { ...sceneFlat(model.st, R), rows: [], corners: [], segs: [], cusps: [], ideal: [], tips: [] };
  }
  if (model.st.elementary) {
    if (!opts || opts.cache !== false) protoStats.frames++;
    const st = model.st, geo = model.geo, elem = st.elementary, L = st.cuts[1].len, V = st.view;
    const nWaist = apply(V, [0, 1, 0]), nOpp = neg(nWaist);
    const tiles = elementaryTiles(geo, R);
    const lines = [elem === 'f*' ? { c: 1, n: nWaist, mirror: true } : elem === 'fx' ? { c: 1, n: nWaist, cross: true } : { c: 1, n: nWaist }];
    const funnels = elem === 'ff'
      ? [{ c: 1, s: 0, n: nOpp }, { c: 1, s: 1, n: nWaist }]
      : [{ c: 1, n: nOpp }, { c: 1, n: nWaist }];
    const rows = [], edges = [], rungs = [];
    const rungH = Math.min(0.45, Math.max(0.18, 0.18 * L)), chH = Math.cosh(rungH), shH = Math.sinh(rungH);
    const seenK = new Set();
    for (const t of tiles) {
      const F = t.M, p = [F[2], F[5], F[8]];
      if (elem === 'ff') {
        const Fdn = mul(F, ROT_PI);
        edges.push({ c: 1, s: 0, F, p }, { c: 1, s: 1, F: Fdn, p });
        rows.push({ c: 1, s: 0, F, p }, { c: 1, s: 1, F: Fdn, p });
      } else {
        edges.push({ c: 1, F, p });
        rows.push({ c: 1, s: 0, F, p });
      }
      if (!seenK.has(t.k)) {
        seenK.add(t.k);
        rungs.push({ k: t.k, a: apply(F, [0, -shH, chH]), b: apply(F, [0, shH, chH]) });
      }
    }
    return { kind: 'H', cones: [], rows, lines, corners: [], segs: [], edges, cusps: [], ideal: [], tips: [], tiles, funnels, rungs };
  }
  const dirCull = opts && opts.dirCull ? opts.dirCull : null;
  const rEff = dirCull ? dirCull.rFront : R;
  const { st, geo } = model, zmax = dirCull ? dirCull.zFront : Math.cosh(R), shmax = Math.sinh(rEff);
  let zLut = null, shLut = null;
  const dcUx = dirCull ? dirCull.ux : 0, dcUy = dirCull ? dirCull.uy : 0, dcStats = dirCull ? dirCull.stats : null;
  if (dirCull && rEff > dirCull.rBack + 1e-6) {
    zLut = dirCull.zLut;
    shLut = dirCull.shLut;
    if (!zLut) {
      const rSpan = rEff - dirCull.rBack;
      zLut = new Float64Array(33);
      shLut = new Float64Array(33);
      for (let i = 0; i <= 32; i++) {
        const rr = rEff - (rSpan * i) / 32;
        zLut[i] = Math.cosh(rr);
        shLut[i] = Math.sinh(rr);
      }
      dirCull.zLut = zLut;
      dirCull.shLut = shLut;
    }
  }
  const useCache = !opts || opts.cache !== false;
  let tiles, rv;
  if (useCache) {
    if (!model._tiler) model._tiler = createIncrementalTiler();
    // Keep tiler cached at stable base R so velocity/LOD ramps preserve 96%+ tile reuse.
    const res = model._tiler.update(geo, R, null, null, TILER_OPTS);
    tiles = res.tiles;
    rv = res.relView;
    protoStats.frames++;
    if (res.rebuilt) { protoStats.fullRebuilds++; protoStats.lastRebuildWhy = res.why || ''; }
    if (res.swapped) protoStats.aheadSwaps++;
    protoStats.reusedTiles += res.reused;
    protoStats.addedTiles += res.added;
    protoStats.evictedTiles += res.evicted;
  } else {
    tiles = tilesNear(geo, R, { from: tileHere(geo) || undefined, dirCull });
    rv = I3;
  }

  const sc = acquireSceneScratch();
  const { seenP, seenR, seenK, seenE, seenC, seenI, seenJ, seenL, seenF, v3, hm } = sc;
  const funnels = [], cones = [], rows = [], lines = [], corners = [], segs = [], edges = [], cusps = [], ideal = [], tips = [];
  const rv0 = rv[0], rv1 = rv[1], rv2 = rv[2], rv3 = rv[3], rv4 = rv[4], rv5 = rv[5], rv6 = rv[6], rv7 = rv[7], rv8 = rv[8];
  const rvIsId = rv === I3 || (rv0 === 1 && rv4 === 1 && rv8 === 1 && rv1 === 0 && rv2 === 0 && rv3 === 0 && rv5 === 0 && rv6 === 0 && rv7 === 0);
  const uhpCull = opts && opts.uhpCull ? opts.uhpCull : null;
  const uCos = uhpCull ? uhpCull.cosA : 0, uSin = uhpCull ? uhpCull.sinA : 0;
  const uMaxDen = uhpCull ? uhpCull.maxDen : Infinity, uMaxU = uhpCull ? uhpCull.uMax : Infinity;
  let uTileMaxDen = Infinity, uTileSh = 0;
  if (uhpCull) {
    let maxHexR = geo._maxHexR;
    if (maxHexR === undefined) {
      maxHexR = 0;
      for (let y = 0; y < geo.hc.length; y++) {
        if (geo.hc[y].radius > maxHexR) maxHexR = geo.hc[y].radius;
      }
      geo._maxHexR = maxHexR;
    }
    const tileSlackR = maxHexR + 0.5;
    uTileMaxDen = uMaxDen * Math.exp(tileSlackR);
    uTileSh = Math.sinh(tileSlackR);
  }
  const zCuspLim = Math.cosh(rEff + 1.1);
  const coshLimCache = new Map();
  const getCoshLim = (lim) => { let v = coshLimCache.get(lim); if (v === undefined) { v = Math.cosh(rEff + lim); coshLimCache.set(lim, v); } return v; };
  const extraCache = new Map();
  const getExtraTrig = (extra) => {
    let e = extraCache.get(extra);
    if (!e) { e = [Math.cosh(extra), Math.sinh(extra)]; extraCache.set(extra, e); }
    return e;
  };
  const dirExceeds = (px, py, pz, extra, zFull) => {
    if (pz > zFull) return true;
    if (!zLut || pz <= 2.2) return false;
    const r2 = px * px + py * py;
    if (!(r2 > 1e-18)) return false;
    const dot = px * dcUx + py * dcUy;
    if (dot > 0 && dot * dot >= 0.04 * r2) return false;
    const dir = dot / Math.sqrt(r2);
    const backFrac = dir <= -1 ? 1 : (0.2 - dir) / 1.2;
    const li = (backFrac * 32 + 0.5) | 0;
    let zLim = zLut[li];
    if (extra > 0) {
      const et = getExtraTrig(extra);
      zLim = zLut[li] * et[0] + shLut[li] * et[1];
    }
    if (pz > zLim) {
      if (dcStats) dcStats.culledTrailing++;
      return true;
    }
    return false;
  };

  try {
    for (let ti = 0; ti < tiles.length; ti++) {
      const t = tiles[ti];
      if (uhpCull && t.cz !== undefined) {
        const rx = uCos * t.cx - uSin * t.cy;
        const ry = uSin * t.cx + uCos * t.cy;
        const den = t.cz - ry;
        if (den > uTileMaxDen || Math.abs(rx) > uMaxU * den + uTileSh) continue;
      }
      if (!t.Ma) t.Ma = t.M;
      if (!t.feats) t.feats = extractTileFeats(geo, st, t);
      const tf = t.feats;

      if (tf.segs) {
        for (let k = 0; k < tf.segs.length; k++) {
          const sg = tf.segs[k], a = sg.a, b = sg.b;
          const az = rv6 * a[0] + rv7 * a[1] + rv8 * a[2];
          const bz = rv6 * b[0] + rv7 * b[1] + rv8 * b[2];
          if (Math.min(az, bz) > zmax) continue;
          const A = [rv0 * a[0] + rv1 * a[1] + rv2 * a[2], rv3 * a[0] + rv4 * a[1] + rv5 * a[2], az];
          const Bp = [rv0 * b[0] + rv1 * b[1] + rv2 * b[2], rv3 * b[0] + rv4 * b[1] + rv5 * b[2], bz];
          if (sg.aExt || sg.bExt) {
            const Ae = sg.aExt ? apply(rv, sg.aExt) : A, Be = sg.bExt ? apply(rv, sg.bExt) : Bp;
            if (!sg.Xa && !sg.Xb) { segs.push([Ae, Be]); continue; }
            const Xa = sg.Xa ? apply(rv, sg.Xa) : null, Xb = sg.Xb ? apply(rv, sg.Xb) : null;
            segs.push([sg.Xa ? beyond(A, Xa) : Ae, sg.Xb ? beyond(Bp, Xb) : Be, Math.min(sg.Xa ? spreadOf(A, Xa) : Infinity, sg.Xb ? spreadOf(Bp, Xb) : Infinity), sg.Xa && sg.Xb ? [Xa, Xb] : [Xa || Xb]]);
            continue;
          }
          if (!sg.Xa && !sg.Xb) { segs.push([A, Bp]); continue; }
          const Xa = sg.Xa ? apply(rv, sg.Xa) : null, Xb = sg.Xb ? apply(rv, sg.Xb) : null;
          segs.push([sg.Xa ? beyond(A, Xa) : A, sg.Xb ? beyond(Bp, Xb) : Bp, Math.min(sg.Xa ? spreadOf(A, Xa) : Infinity, sg.Xb ? spreadOf(Bp, Xb) : Infinity), sg.Xa && sg.Xb ? [Xa, Xb] : [Xa || Xb]]);
        }
      }

      if (tf.corners) {
        for (let k = 0; k < tf.corners.length; k++) {
          const c = tf.corners[k], pa = c.p;
          const pz = rv6 * pa[0] + rv7 * pa[1] + rv8 * pa[2];
          const px = rv0 * pa[0] + rv1 * pa[1] + rv2 * pa[2];
          const py = rv3 * pa[0] + rv4 * pa[1] + rv5 * pa[2];
          if (dirExceeds(px, py, pz, c.ideal ? 1.1 : 0, c.ideal ? zCuspLim : zmax)) continue;
          if (uhpCull) {
            const rx = uCos * px - uSin * py, ry = uSin * px + uCos * py, den = pz - ry;
            if (den > uMaxDen || Math.abs(rx) > uMaxU * den) continue;
          }
          v3[0] = px; v3[1] = py; v3[2] = pz;
          if (!seenK.add(c.k, 0, v3)) continue;
          const T = rvIsId ? c.T : mul(rv, c.T);
          corners.push(c.ideal ? { k: c.k, T, p: [px, py, pz], ideal: true } : { k: c.k, T, p: [px, py, pz] });
        }
      }

      if (tf.tips) {
        for (let k = 0; k < tf.tips.length; k++) {
          const tp = tf.tips[k], xa = tp.X;
          v3[0] = rv0 * xa[0] + rv1 * xa[1] + rv2 * xa[2];
          v3[1] = rv3 * xa[0] + rv4 * xa[1] + rv5 * xa[2];
          v3[2] = rv6 * xa[0] + rv7 * xa[1] + rv8 * xa[2];
          horoMarkInto(hm, v3);
          if (seenJ.add(tp.k, 0, hm)) tips.push({ k: tp.k, X: [v3[0], v3[1], v3[2]] });
        }
      }

      if (tf.rows) {
        for (let k = 0; k < tf.rows.length; k++) {
          const rw = tf.rows[k], pa = rw.p;
          const pz = rv6 * pa[0] + rv7 * pa[1] + rv8 * pa[2];
          const px = rv0 * pa[0] + rv1 * pa[1] + rv2 * pa[2];
          const py = rv3 * pa[0] + rv4 * pa[1] + rv5 * pa[2];
          if (dirExceeds(px, py, pz, rw.halfLenLim, getCoshLim(rw.halfLenLim))) continue;
          if (uhpCull) {
            const rx = uCos * px - uSin * py, ry = uSin * px + uCos * py, den = pz - ry;
            if (den > uMaxDen || Math.abs(rx) > uMaxU * den) continue;
          }
          v3[0] = px; v3[1] = py; v3[2] = pz;
          if (!seenR.add(Number(rw.c), rw.s, v3)) continue;
          rows.push({ c: rw.c, s: rw.s, F: rvIsId ? rw.F : mul(rv, rw.F), p: [px, py, pz] });
        }
      }

      if (tf.edges) {
        for (let k = 0; k < tf.edges.length; k++) {
          const ed = tf.edges[k], pa = ed.p;
          const pz = rv6 * pa[0] + rv7 * pa[1] + rv8 * pa[2];
          const px = rv0 * pa[0] + rv1 * pa[1] + rv2 * pa[2];
          const py = rv3 * pa[0] + rv4 * pa[1] + rv5 * pa[2];
          if (dirExceeds(px, py, pz, ed.halfLenLim, getCoshLim(ed.halfLenLim))) continue;
          if (uhpCull) {
            const rx = uCos * px - uSin * py, ry = uSin * px + uCos * py, den = pz - ry;
            if (den > uMaxDen || Math.abs(rx) > uMaxU * den) continue;
          }
          const ba = ed.beside;
          v3[0] = rv0 * ba[0] + rv1 * ba[1] + rv2 * ba[2];
          v3[1] = rv3 * ba[0] + rv4 * ba[1] + rv5 * ba[2];
          v3[2] = rv6 * ba[0] + rv7 * ba[1] + rv8 * ba[2];
          if (!seenE.add(Number(ed.c), ed.flip, v3)) continue;
          edges.push({ c: ed.c, F: rvIsId ? ed.F : mul(rv, ed.F), p: [px, py, pz] });
        }
      }

      if (tf.cusps) {
        for (let k = 0; k < tf.cusps.length; k++) {
          const cu = tf.cusps[k], pa = cu.p;
          const pz = rv6 * pa[0] + rv7 * pa[1] + rv8 * pa[2];
          const px = rv0 * pa[0] + rv1 * pa[1] + rv2 * pa[2];
          const py = rv3 * pa[0] + rv4 * pa[1] + rv5 * pa[2];
          if (dirExceeds(px, py, pz, 1.1, zCuspLim)) continue;
          if (uhpCull) {
            const rx = uCos * px - uSin * py, ry = uSin * px + uCos * py, den = pz - ry;
            if (den > uMaxDen || Math.abs(rx) > uMaxU * den) continue;
          }
          v3[0] = px; v3[1] = py; v3[2] = pz;
          if (seenC.add(cu.f, 0, v3)) cusps.push({ f: cu.f, F: rvIsId ? cu.F : mul(rv, cu.F), p: [px, py, pz] });
        }
      }

      if (tf.ideal) {
        for (let k = 0; k < tf.ideal.length; k++) {
          const id = tf.ideal[k], xa = id.X;
          v3[0] = rv0 * xa[0] + rv1 * xa[1] + rv2 * xa[2];
          v3[1] = rv3 * xa[0] + rv4 * xa[1] + rv5 * xa[2];
          v3[2] = rv6 * xa[0] + rv7 * xa[1] + rv8 * xa[2];
          horoMarkInto(hm, v3);
          if (seenI.add(id.f, 0, hm)) ideal.push({ f: id.f, X: [v3[0], v3[1], v3[2]] });
        }
      }

      if (tf.cones) {
        for (let k = 0; k < tf.cones.length; k++) {
          const cn = tf.cones[k], pa = cn.p;
          const pz = rv6 * pa[0] + rv7 * pa[1] + rv8 * pa[2];
          const px = rv0 * pa[0] + rv1 * pa[1] + rv2 * pa[2];
          const py = rv3 * pa[0] + rv4 * pa[1] + rv5 * pa[2];
          if (dirExceeds(px, py, pz, 0, zmax)) continue;
          if (uhpCull) {
            const rx = uCos * px - uSin * py, ry = uSin * px + uCos * py, den = pz - ry;
            if (den > uMaxDen || Math.abs(rx) > uMaxU * den) continue;
          }
          v3[0] = px; v3[1] = py; v3[2] = pz;
          if (!seenP.add(cn.f, 0, v3)) continue;
          cones.push({ f: cn.f, T: rvIsId ? cn.T : mul(rv, cn.T), p: [px, py, pz] });
        }
      }

      if (tf.funnels) {
        for (let k = 0; k < tf.funnels.length; k++) {
          const fn = tf.funnels[k], na = fn.n;
          const n2 = rv6 * na[0] + rv7 * na[1] + rv8 * na[2];
          if (Math.abs(n2) > shmax) continue;
          const n0 = rv0 * na[0] + rv1 * na[1] + rv2 * na[2];
          const n1 = rv3 * na[0] + rv4 * na[1] + rv5 * na[2];
          const invLen = 1 / Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2);
          if (!seenF.add(Number(fn.c) | 0, Math.round(n0 * invLen * 2e5) | 0, Math.round(n1 * invLen * 2e5) | 0, Math.round(n2 * invLen * 2e5) | 0)) continue;
          funnels.push({ c: fn.c, n: [n0, n1, n2] });
        }
      }

      if (tf.lines) {
        for (let k = 0; k < tf.lines.length; k++) {
          const ln = tf.lines[k], na = ln.n;
          const n2 = rv6 * na[0] + rv7 * na[1] + rv8 * na[2];
          if (Math.abs(n2) > shmax) continue;
          const n0 = rv0 * na[0] + rv1 * na[1] + rv2 * na[2];
          const n1 = rv3 * na[0] + rv4 * na[1] + rv5 * na[2];
          const invLen = 1 / Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2);
          let a = n0 * invLen, b = n1 * invLen, c = n2 * invLen, sgn = 1;
          if (c < -1e-9 || (Math.abs(c) <= 1e-9 && (a < -1e-9 || (Math.abs(a) <= 1e-9 && b < 0)))) {
            a = -a; b = -b; c = -c; sgn = -1;
          }
          if (!seenL.add(Number(ln.c) | 0, Math.round(a * 2e5) | 0, Math.round(b * 2e5) | 0, Math.round(c * 2e5) | 0)) continue;
          const n = [sgn * n0, sgn * n1, sgn * n2];
          const entry = { c: ln.c, n };
          if (ln.mirror) entry.mirror = true;
          if (ln.cross) entry.cross = true;
          if (ln.arc) entry.arc = true;
          lines.push(entry);
        }
      }
    }
  } finally {
    _scenePool.push(sc);
  }
  // (tiles: the walk itself, for what else is laid tile by tile: the weave's lines)
  // (funnels: the cuffs of the open funnels, each { c, n }: n towards the pattern)
  return { kind: 'H', cones, rows, lines, corners, segs, edges, cusps, ideal, tips, tiles, funnels };
}

/** The cone point's own frame on its pair of pants: at the corner, heading along the hexagon's side that leaves it. */
export function cornerFrame(geo, f) {
  const h = geo.home[f], H = geo.hex[h.y], P = H.end[h.i].P;
  if (H.end[h.i].kind === 'cusp') return H.end[h.i].K;                    // (a cusp: its frame on its horocycle)
  let k = H.verts.indexOf(P), q = P;
  for (let s = 1; s <= H.verts.length && dist(q, P) < 1e-9; s++) q = H.verts[(k + s) % H.verts.length];
  return frameToward(P, q);
}

/** A rim stands this far from its feature at most: where nothing else comes as near for longer, it runs at this distance. */
export const RMAX = 4;
/** How many points a cone point's ring has (about: a multiple of its order), and how round its corners are (radians). */
export const RING = 72, ROUND = 0.192;
/**
 * How many points one turn of a band has, whatever its length, and how round its corners are (a distance). The
 * number is fixed: while it followed the length (16 a unit), every sixteenth of a unit on a waist's own Length slider
 * the points were dealt out anew, and the corners of its rim shifted by up to 0.04 at a stroke.
 */
export const BAND = 64, SOFT = 0.0765;
/**
 * A cusp's rim is measured from its horocycle of length 1/2, this much deeper than the one of length 1 (to the cusp
 * itself everything is infinitely far, so some horocycle must stand for it). The one of length 1 is the largest
 * that lies inside every pair of pants, but on 23∞ the cone point of order 2 lies ON it, and a rim measured from
 * there is pinched to nothing at that point; from the one half as long everything keeps ln 2 away or more, and 23∞
 * is a mail of even links.
 */
export const CUSP_DEEP = Math.LN2;
/**
 * An open funnel's rim is measured from the curve that runs this far beyond its cuff, inside the funnel (a
 * hypercycle: the curve at one distance from the cuff's line), as a cusp's is from a horocycle inside it. Measured
 * from the cuff itself, a cone point ON the cuff would have no cell at all, and with two cone points of order 2 and a
 * funnel (22f) both are: the cuff is the segment between them, there and back. From ln 2 deeper every feature keeps
 * ln 2 away or more, and 22f is a chain of two links by turns with the funnel's ribbon along either side.
 */
export const FUNNEL_DEEP = Math.LN2;
/**
 * A crown whose neck runs through cone points is measured from within its collar too (his question of Wed 2 Dec 2026,
 * with a picture of 22*22 in the chainmail: "why does the Voronoi diagram have everything the same color, is it a
 * bug?"). With two cone points of order 2 and a crown and nothing else (22*3, 22*22, 22*∞), the pair of pants outside
 * the neck is flat: the neck is the segment between the two cone points, there and back, and both lie ON it. Measured
 * from its neck, the crown then left the cone points no cell at all, and the crown's band, held back by nothing but
 * its own mirror image, filled the collar: one colour everywhere. So there the crown is measured from the curve that
 * runs this share of the way from the neck to the mirror, where the mirror comes nearest (a hypercycle, as an open
 * funnel's rim is measured from one beyond its cuff), and FUNNEL_DEEP at most: the cone points keep that far from
 * it, and 22*N is a chain of links along the neck with the crown's ribbon along either side, as 22f is.
 */
export const NECK_SHARE = 0.84;
/**
 * How far within its collar the crown with the neck `id` is measured from: 0 for every crown but one whose neck has
 * a flat pair of pants outside it. The curve must lie inside the collar, short of the mirror all along: the collar
 * is convex (the neck, and the mirror's stretches meeting at corners of less than a half turn), so nothing of the
 * mirror is nearer to the neck than the nearest of its stretches' whole lines. In the collar's top pair of pants
 * [neck, the neck's mirror image, the rest] the mirror is the line midway between the two, and whatever other
 * stretches there are lie beyond the third end (an arc square to the mirror, which a straight way from the neck to
 * them must cross): so min(to that middle line, to the arc's line) is never more than the way to the mirror, and
 * with the arcs as the page makes them it is the way itself. Both are smooth in the neck's Length.
 */
export function neckDepth(model, id) {
  const { st, geo } = model, cut = st.cuts[id];
  if (!cut || cut.crown === undefined) return 0;
  const sides = geo.sides[id] || [], out = sides.find((x) => x && !inCollar(st.pants[x.y])), top = sides.find((x) => x && inCollar(st.pants[x.y]));
  if (!out || !top || !geo.hex[out.y].flat) return 0;
  const H = geo.hex[top.y], n = H.end[top.i].n, E = H.end[2];
  let w = Math.acosh(Math.max(1, Math.abs(n[0])));                        // (to the line x = 0, the top pants' own mirror)
  if (E.kind === 'cuff') w = Math.min(w, Math.acosh(Math.max(1, Math.abs(mdot(n, E.n)))));
  return Math.min(FUNNEL_DEEP, NECK_SHARE * w);
}

/**
 * The features round one of them, as that one sees them: in its own coordinates (it is the origin, or lies along the
 * x axis with its own side above), found by walking the tiles outward from it, nearest first. So whatever lies
 * within a given distance of the feature has been met, wherever the picture stands and however long the cuts are.
 * (Until Mon 30 Nov 2026 the neighbours were taken from one list made round the middle of the picture. A feature
 * whose nearest copy stood 3.6 from the middle then found none on its far side, and its rim ran 4.5 off it, across
 * the whole disc, coming and going with every small move: his reports of that day, "the orange things just pop out
 * of nowhere" and "golden ribbons in the center appear and disappear randomly".)
 *   key: the feature's name; start: it as a point or a stretch of line; from: the tile it is an end of;
 *   oneSide: the walk stays on the feature's own side of its line (nothing across it is nearer than the line);
 *   ownCut: the cut a line feature is (its own line is met again along it, and is no neighbour);
 *   deeps: deepCuts(model).
 * A cusp sets out from one turn of the horocycle its rim is measured from (CUSP_DEEP), which lies within
 * start.slack of the origin (the middle of that turn): start is then that point, with cusp: true, and every
 * distance is taken that much shorter.
 * Returns { pts: [{ p, own }], lines: [{ n, own }], horos: [{ X, own }], next(), upTo(rho, wanted) }: n points to the
 * feature's side of the line (a line with deep, ch, sh: it stands for the curve `deep` beyond it, on the side n
 * points away from, and ch, sh are that depth's cosh and sinh); X: a cusp, or a crown's corner at infinity, as the horocycle a cusp's rim is measured
 * from; own: another copy of the feature itself. upTo walks on until every tile within rho of the start has been
 * looked at; wanted(tile, corners) may say that a tile cannot matter (it is then dropped, with all that lies behind
 * it). next(): how far off the nearest tile not yet looked at is.
 */
const DEEP = Math.exp(CUSP_DEEP);
const CH5 = Math.cosh(0.5), SH5 = Math.sinh(0.5);
/** The cuts whose line is measured from a curve beyond it: { cut: how far beyond } (open funnels, and the necks of neckDepth). */
function deepCuts(model) {
  const out = {};
  for (const id of Object.keys(model.st.cuts)) { const d = model.st.cuts[id].open ? FUNNEL_DEEP : neckDepth(model, id); if (d > 0) out[id] = d; }
  return out;
}
function around(model, key, start, from, oneSide, ownCut = null, deeps = {}) {
  // (how near to the feature's own line another copy of that line can pass at most: two copies of a closed geodesic of
  // length L keep 2 asinh(1 / sinh(L / 2)) apart, the collar; a quarter of the sinh of half of that is the mark)
  const ownTol = ownCut === null ? 0 : 0.25 * (1 / Math.sinh(Math.max(0.05, model.st.cuts[ownCut].len) / 2));
  const { st, geo } = model, heap = new Heap(), seenT = new TileSet(), seenP = new TileSet(), seenL = new TileSet(), seenH = new TileSet(), pts = [], lines = [], horos = [];
  // (the start lies within `ext` of the origin: so a tile is no nearer to it than its centre is to the origin, less its
  // own radius and ext)
  const slack = start.slack || 0, ext = start.kind === 'pt' ? slack : start.len;
  // A tile is carried by the frame at its centre (geometry: Mc, hc), and told by where that centre lies; a place far
  // out is matched as loosely as rounding has left it. Of a neighbour the centre is looked at first, and its motion
  // worked out only if it is new.
  const add = (y, par, Mc, c) => {
    if ((oneSide && c[1] < -1e-9) || !seenT.add(y, par, c, TileSet.slack(c[2]))) return;
    const t = { y, par, Mc: Mc() };
    // The distance to a tile far off comes out of numbers that have lost their digits, and then it can come out as 0:
    // such a tile was looked at next, its neighbours after it, and the walk ran off towards the rim without end (seen
    // on his second state with a Length moved to 1). So no tile is taken for nearer than its centre allows; one
    // whose distance is no number is left out.
    t.lb = Math.max(gapTo(start, geo.hc[y], t.Mc) - slack, Math.acosh(Math.max(1, c[2])) - geo.hc[y].radius - ext);
    if (t.lb > -1e9) { if (t.lb < 0) t.lb = 0; heap.push(t); }
  };
  { const M0 = mul(from.M, geo.C[from.y]); add(from.y, from.par, () => M0, [M0[2], M0[5], M0[8]]); }
  let looked = 0;
  const upTo = (rho, wanted = null) => {
    // (no cell of a surface this page takes needs anywhere near 40000 tiles: more would be a walk gone wrong, and is not made)
    while (heap.size && heap.a[0].lb <= rho && looked++ < 40000) {
      const t = heap.pop(), H = geo.hc[t.y], pp = st.pants[t.y], M = t.Mc;
      if (wanted && !wanted(t, H.verts.map((v) => apply(M, v)))) continue;
      for (let i = 0; i < 3; i++) {
        const e = pp[i];
        const twinCone = !!(e.twin && e.f !== undefined);
        const twinBorder = !!(e.twin && st.mirrorDouble === 'two-border' && e.c !== undefined && (st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined));
        if (e.twin && !twinCone && !twinBorder) continue;
        if (e.k !== undefined) {
          // A corner at infinity holds a rim back as a cusp does, by the same horocycle. On mirror-double surfaces
          // (reflective polygons, cone+crown, two-border crowns, half-funnels), finite corners are features too.
          if (H.end[i].kind === 'cusp') {
            const X1 = apply(M, H.end[i].X), X = [DEEP * X1[0], DEEP * X1[1], DEEP * X1[2]], mine = 'k' + e.k === key;
            if (mine && start.cusp && Math.abs(X[0]) + Math.abs(X[1] + 1) + Math.abs(X[2] - 1) < 1e-6) continue;
            const q = horoMark(X);
            if (seenH.add(-(e.k + 1), 0, q, TileSet.slack(q[2]))) horos.push({ X, own: mine });
          } else if (st.mirrorDouble) {
            const p = apply(M, H.end[i].P), mine = 'k' + e.k === key;
            if ((!mine || p[2] > 1 + 1e-9) && seenP.add(-(e.k + 1), 0, p, TileSet.slack(p[2]))) pts.push({ p, own: mine });
          }
          continue;
        }
        if (e.f !== undefined && H.end[i].kind === 'cusp') {
          // (a cusp: the horocycle its rim is measured from, e^CUSP_DEEP times the null vector of the one of length 1.
          // Not the feature's own, which runs through the origin with its ideal point straight below)
          const X1 = apply(M, H.end[i].X), X = [DEEP * X1[0], DEEP * X1[1], DEEP * X1[2]], mine = 'f' + e.f === key;
          if (mine && start.cusp && Math.abs(X[0]) + Math.abs(X[1] + 1) + Math.abs(X[2] - 1) < 1e-6) continue;
          const q = horoMark(X);
          if (seenH.add(e.f, 0, q, TileSet.slack(q[2]))) horos.push({ X, own: mine });
          continue;
        }
        if (e.f !== undefined) {
          const p = apply(M, H.end[i].P);
          // (not the feature itself, which stands at the origin. Another feature's frame may stand AT a cone point: a
          // cuff's, with two cone points of order 2 on it (22f). That point is a neighbour like any other: left out,
          // the funnel's cell ran on over the cone point's own, on the stretch of the cuff the frame stood on and on
          // no other. A line that is measured from itself is held back by no point on it, wherever the frame stands.)
          const mine = 'f' + e.f === key;
          if ((!mine || p[2] > 1 + 1e-9) && seenP.add(e.f, 0, p, TileSet.slack(p[2]))) pts.push({ p, own: mine });
          continue;
        }
        const cut = st.cuts[e.c], waist = cut.o !== undefined;
        if (st.mirrorDouble === 'two-border' && cut.crown !== undefined) continue;
        if (!waist && cut.mir === undefined && cut.crown === undefined && cut.cross === undefined) continue;
        let n = apply(M, H.end[i].n);
        const dp = deeps[e.c];
        if (dp !== undefined) {
          // An open funnel. It lies beyond its cuff, on the side away from this tile, whichever side the feature is
          // on: n is not turned. (Its own line met again along it: the one whose tiles lie above it, as the
          // feature's own do. On 22f the same line is the cuff of the funnel's other copy too, with its tiles
          // below, which are the same segments: that one is a neighbour.) Told apart by a point half a unit beyond
          // the cuff, not by the foot of the origin on it: the two copies on one line have that foot in common.
          // A crown measured from within its collar (neckDepth) is the same, its collar in the funnel's place: the
          // curve lies beyond the neck from the flat pair of pants outside it. Met from a tile of the collar, that
          // is on the tile's own side: n is turned.
          if (!cut.open && inCollar(pp)) n = [-n[0], -n[1], -n[2]];
          if (ownCut !== null && String(e.c) === ownCut && Math.abs(n[2]) < ownTol && n[1] > 0) continue;
          const ft = footOn(ORIGIN, n), q = [ft[0] * CH5 - n[0] * SH5, ft[1] * CH5 - n[1] * SH5, ft[2] * CH5 - n[2] * SH5];
          if (!seenL.add(Number(e.c), 1, q, TileSet.slack(q[2]))) continue;
          lines.push({ n, own: 'c' + e.c === key, deep: dp, ch: Math.cosh(dp), sh: Math.sinh(dp) });
          continue;
        }
        // The feature's own line, met again along it: it passes through the origin. Told by the cut it belongs to
        // and by passing nearer to the origin than another copy of that line ever can (the collar: two copies of a
        // closed curve 7 long keep 0.12 apart), not by passing through it to seven digits: a tile 10 away along the
        // line has it right to five or six only. (Held to seven, the own line was taken for a neighbour there, and
        // the rim fell onto its own line.)
        if (ownCut !== null && String(e.c) === ownCut && Math.abs(n[2]) < ownTol) continue;
        const foot = footOn(ORIGIN, n);
        if (!seenL.add(Number(e.c), 0, foot, TileSet.slack(foot[2]))) continue;
        // n points to this tile's side of the line. Which end of a handle the line is depends on the side it is seen from.
        const here = n[2] < 0, face = waist ? 'c' + e.c + ((here ? e.s : 1 - e.s) ? '+' : '-') : 'c' + e.c;
        lines.push({ n: here ? n : [-n[0], -n[1], -n[2]], own: face === key });
      }
      for (const r of geo.nb[t.y][t.par]) { const R = r.Mc; add(r.y, r.par, () => mul(M, R), [M[0] * R[2] + M[1] * R[5] + M[2] * R[8], M[3] * R[2] + M[4] * R[5] + M[5] * R[8], M[6] * R[2] + M[7] * R[5] + M[8] * R[8]]); }
    }
  };
  return { pts, lines, horos, upTo, next: () => (heap.size && looked < 40000 ? heap.a[0].lb : Infinity) };
}

/**
 * The chainmail: a rim for EVERY feature (his note from the page's board, Mon 30 Nov 2026, on oo2: "I only have a
 * single color of the chainmail, and I have the commas also. For the chainmail, I don't need the commas"). A
 * feature's cell is what lies nearer to it than to any other feature:
 *   a cone point is a point; an end of a handle is its waist, on that end's side of it; a mirror is its line; a
 *   crown is its neck, seen from outside; a cusp is its horocycle of length 1, seen from outside (to the cusp itself
 *   everything is infinitely far: its horocycle of length 1 is the largest that lies inside every pair of pants).
 * Between a point and a line the border of a cell is no straight line in any chart, so the cells are not clipped (as
 * collarsH does among cone points) but measured along rays from the feature. Along the ray that leaves the point a
 * in the direction v, another point p becomes as near as the feature at the distance r with
 *   tanh r = (cosh d(a, p) - 1) / <v, p>,     and a line n (n towards the feature) at    tanh r = <a, n> / (1 - <v, n>):
 * no search along the ray, and each a smooth function of the shape. The rim is the nearest of these, pushed out by
 * `overlap` where the neighbour is another feature (so that neighbouring rims link like mail) and held back (OWN)
 * where it is another copy of the same. The two are taken apart, rim = min(OWN r_own, overlap r_other): a rim that
 * took its factor from whichever was nearest would jump where the two change places.
 * So every rim moves continuously with every Length and Twist (his words, the same day: "when moving handles, I need
 * to make sure there are no abrupt changes").
 *
 * What is looked at: a neighbour can hold the ray's rim back to R only if it lies within R of the ray's point at R,
 * that is in a disc that touches the feature at the ray's foot. Those discs, over all rays, make a region that is
 * star-shaped from the feature, so a walk outward that drops every tile outside it loses nothing; and it is no
 * larger than the cell itself asks for, where a walk to a fixed distance takes e^distance tiles.
 *   starts: { key: where the rim's points are counted from } (the page gives where that feature's comma stands, which
 *           no slider jerks and no Cut moves: so the same points are drawn however the surface is cut): for a cone
 *           point an angle from its corner's frame, for a line a distance along it.
 * Returns { key: { pts, open, reach } }: for a cone point a closed ring in the standard position of its pair of
 * pants (the frame T of its scene entry); for the others the turn of the rim that belongs to one point of the line,
 * half a turn to either side of it, in the frame F of a row (or an edge) of the scene, open: it ends where the next
 * row's begins. reach: how far the rim stands off its feature at most.
 */
export function rims(model, starts = {}, overlap = OVERLAP, opts = {}) {
  if (model.kind !== 'H') return {};
  const { st, geo } = model, out = {}, hold = Math.min(opts.own === undefined ? OWN : opts.own, overlap), TMAX = Math.tanh(RMAX), STEP = 0.4;
  // (for the tests. raw: the rim as measured, its corners not rounded; everything: no tile is dropped from the walk)
  const raw = !!opts.raw, everything = !!opts.everything, fast = !!opts.fast, deeps = deepCuts(model);
  const ringTarget = fast ? Math.max(24, RING >> 1) : RING;
  const bandN = fast ? Math.max(24, BAND >> 1) : BAND;
  const ringFor = (p) => (fast && p > 24 ? p * Math.max(1, Math.floor(60 / p)) : ringCount(p, ringTarget));
  const make = opts.make || null;
  if (st.elementary) {
    // Elementary 2-funnel cylinder / 1-funnel tubes: periodic ribbon along the closed waist geodesic
    const len = st.cuts[1].len, N = bandN, h = len / N, deep = FUNNEL_DEEP;
    const baseR = deep + Math.min(0.65, Math.max(0.28, 0.28 * len));
    const buildElem = (key) => {
      const u0 = starts[key] || 0, first = u0 + h * Math.ceil((-len / 2 - u0) / h - 1e-9);
      const rs = new Array(N);
      for (let k = 0; k < N; k++) {
        const u = first + h * k;
        rs[k] = baseR + 0.08 * Math.min(0.6, len * 0.25) * Math.cos((2 * Math.PI * u) / len);
      }
      const at = (u, r) => { const q = r - deep; return [Math.sinh(u) * Math.cosh(q), Math.sinh(q), Math.cosh(u) * Math.cosh(q)]; };
      const i0 = Math.ceil((-len / 2 - u0) / h - 1e-9);
      if (make) {
        return make({ kind: 'band', key, n: N, open: true, rs, round: (a) => a, gap: (r) => h * Math.cosh(r - deep), reach: (r) => Math.abs(r - deep), i0, floor: 0, deep, pt: (k, r) => at(first + h * k, r) });
      }
      const pts = [];
      for (let k = 0; k <= N; k++) pts.push(at(first + h * k, rs[k % N]));
      const room = { own: baseR - deep, oth: baseR - deep, hold, overlap };
      return { open: true, room, reach: Math.max(...rs.map((r) => Math.abs(r - deep))), h, i0, pts, prev: at(first - h, rs[N - 1]), next: at(first + h * (N + 1), rs[1 % N]), off: rs, deep };
    };
    out['c1'] = buildElem('c1');
    if (st.elementary === 'ff') { out['c1-'] = buildElem('c1-'); out['c1+'] = buildElem('c1+'); }
    return out;
  }
  /**
   * How far the rim stands off along each of n rays. A, V: the rays' feet and directions; G: the feature's
   * neighbours; bins(k) -> which stretch of the rays the ray k belongs to (of nb); wanted(T) -> the test a tile must
   * pass, given T[b]: tanh of how far the rays of stretch b can still be held back from.
   */
  const feel = (G, n, A, V, nb, binOf, wantedFor, extra = 0) => {
    const tOwn = new Float64Array(n).fill(TMAX), tOth = new Float64Array(n).fill(TMAX), rs = new Float64Array(n), T = new Float64Array(nb);
    let nP = 0, nL = 0, nH = 0, top = RMAX;
    const absorb = () => {
      const P = G.pts, L = G.lines, Hc = G.horos;
      if (nP < P.length || nL < L.length || nH < Hc.length) for (let k = 0; k < n; k++) {
        const a = A[k], v = V[k];
        let own = tOwn[k], oth = tOth[k];
        // A feature may lie ON another's line: with two cone points of order 2 and a crown (22*3, 22*∞) the crown's
        // neck is the segment between the two, there and back, and runs through both. Then nothing is nearer to the
        // cone point than to that line: its rim is the point itself, on every ray. And the point holds the line's
        // rim back nowhere but straight above itself, which is no stretch of it: it is left out. (Both came out as
        // 0 / 0 before: the ray across the line, and the one foot under the point, were whatever rounding made of
        // them, and a blob at the cone point and a notch in the crown's rim came and went as the Length moved.)
        for (let i = nP; i < P.length; i++) {
          const p = P[i].p, B = v[0] * p[0] + v[1] * p[1] - v[2] * p[2];
          if (!(B > 1e-9)) continue;
          const t = (a[2] * p[2] - a[0] * p[0] - a[1] * p[1] - 1) / B;
          if (P[i].own) { if (t < own) own = t; } else if (t < oth) oth = t;
        }
        for (let i = nL; i < L.length; i++) {
          if (L[i].deep) {
            // (an open funnel, by the hypercycle d = FUNNEL_DEEP beyond its cuff n, or a crown by the one neckDepth
            // within its collar: the ray's point is as far from that as from its own feature at
            // tanh r = (<a, n> + sinh d) / (cosh d - <v, n>).
            // A crown's curve is met from its far side too: a mirror image of the crown, across its mirror, turns
            // its collar this way, and the ray sets out beyond that curve from its line. From there the curve is
            // nearer than the line by d: tanh r = -(<a, n> + sinh d) / (cosh d + <v, n>). Taken for the near side,
            // such an image counted as touching the ray's foot, and a cone point lost its whole rim as soon as its
            // walk reached that far: with a neck 4 long, one of the two on 22*22 and not the other.)
            const m = L[i].n, B = v[0] * m[0] + v[1] * m[1] - v[2] * m[2], s = a[0] * m[0] + a[1] * m[1] - a[2] * m[2] + L[i].sh;
            const D = s < 0 ? L[i].ch + B : L[i].ch - B;
            if (!(D > 0)) continue;
            const t = Math.abs(s) / D;
            if (L[i].own) { if (t < own) own = t; } else if (t < oth) oth = t;
            continue;
          }
          const m = L[i].n, D = 1 - (v[0] * m[0] + v[1] * m[1] - v[2] * m[2]), A = Math.max(0, a[0] * m[0] + a[1] * m[1] - a[2] * m[2]);
          if (!(A < 1e-9) && !(D > 0)) continue;
          const t = A < 1e-9 ? 0 : A / D;
          if (L[i].own) { if (t < own) own = t; } else if (t < oth) oth = t;
        }
        // (a cusp, by its horocycle of length 1: the ray's point is as far from that as from its own feature at
        // tanh r = (-<a, X> - 1) / (1 + <v, X>))
        for (let i = nH; i < Hc.length; i++) {
          const X = Hc[i].X, D = 1 + (v[0] * X[0] + v[1] * X[1] - v[2] * X[2]);
          if (!(D > 0)) continue;
          const t = Math.max(0, a[2] * X[2] - a[0] * X[0] - a[1] * X[1] - 1) / D;
          if (Hc[i].own) { if (t < own) own = t; } else if (t < oth) oth = t;
        }
        tOwn[k] = own; tOth[k] = oth;
      }
      nP = P.length; nL = L.length; nH = Hc.length;
      T.fill(0); top = 0;
      for (let k = 0; k < n; k++) {
        rs[k] = Math.min(hold * (tOwn[k] < TMAX ? Math.atanh(tOwn[k]) : RMAX), overlap * (tOth[k] < TMAX ? Math.atanh(tOth[k]) : RMAX));
        // (nothing farther than this along the ray can hold its rim back any more, whichever kind it is)
        const R = Math.min(RMAX, rs[k] / hold), b = binOf(k);
        if (R > top) top = R;
        const th = Math.tanh(R);
        if (th > T[b]) T[b] = th;
      }
    };
    absorb();
    const wanted = everything ? null : wantedFor(T);
    for (let guard = 0; guard < 400; guard++) {
      const at = G.next();
      // (what is farther than twice the reach cannot hold anything back; `extra`: the rays set out that far behind
      // the line the walk counts its distances from)
      if (!(at <= 2 * top + extra)) break;
      G.upTo(Math.min(2 * top + extra, at + STEP), wanted);
      absorb();
    }
    // (room: how near the nearest wall of the cell comes, to another feature and to another copy of this one.
    // What a ribbon's width is taken from: ribOf, below)
    const res = Array.from(rs);
    let own = TMAX, oth = TMAX;
    for (let k = 0; k < n; k++) { if (tOwn[k] < own) own = tOwn[k]; if (tOth[k] < oth) oth = tOth[k]; }
    res.room = { own: own < TMAX ? Math.atanh(own) : RMAX, oth: oth < TMAX ? Math.atanh(oth) : RMAX, hold, overlap };
    return res;
  };
  /**
   * Round the corners of a closed run of numbers: a blur of the variance v (in steps squared), as passes of
   * [w, 1 - 2 w, w]. v need be no whole number of passes, so the rounding changes smoothly with the spacing of the points.
   */
  const soften = (rs, v) => {
    if (raw || !(v > 0)) return rs;
    return softenArr(rs, v, fast);
  };
  // ---- cone points: a ring, its rays counted from the direction the cone point's comma is turned to
  for (let f = 0; f < st.orders.length; f++) {
    if (st.orders[f] === Infinity) continue;                              // (a cusp: below)
    const h = geo.home[f], key = 'f' + f, Phi = mul(cornerFrame(geo, f), rot(starts[key] || 0));
    const G = around(model, key, { kind: 'pt', p: ORIGIN }, { y: h.y, par: 0, M: inv(Phi) }, false, null, deeps);
    const p = st.orders[f], n = ringFor(p), dirs = [], feet = [], NB = 24, w = (2 * Math.PI) / NB;
    for (let k = 0; k < n; k++) { const a = (2 * Math.PI * k) / n; dirs.push([Math.cos(a), Math.sin(a), 0]); feet.push(ORIGIN); }
    // A tile seen from the cone point between two directions, the nearest of it lb away: a point of it at the
    // distance D in the direction phi holds the ray phi_k back to r with tanh r = tanh(D / 2) / cos(phi - phi_k).
    const wantedFor = (T) => (t, corners) => {
      const th = Math.tanh(t.lb / 2);
      let lo = Infinity, hi = -Infinity, base = null;
      for (const v of corners) { const a = Math.atan2(v[1], v[0]); if (base === null) base = a; let d = a - base; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); if (d < lo) lo = d; if (d > hi) hi = d; }
      const mid = base + (lo + hi) / 2, half = (hi - lo) / 2;
      for (let b = 0; b < NB; b++) {
        if (T[b] < th) continue;
        let d = mid - (b + 0.5) * w; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
        const gap = Math.max(0, Math.abs(d) - half - w / 2);
        if (gap < Math.PI / 2 && T[b] * Math.cos(gap) >= th) return true;
      }
      return false;
    };
    const felt = feel(G, n, feet, dirs, NB, (k) => Math.min(NB - 1, Math.floor((k * NB) / n)), wantedFor), blur = ((ROUND * n) / (2 * Math.PI)) ** 2;
    if (make) {
      out[key] = make({ kind: 'cone', key, order: p, n, open: false, rs: felt, round: (a) => soften(a, blur), gap: (r) => ((2 * Math.PI) / n) * Math.sinh(r), reach: (r) => r,
        pt: (k, r) => { const a = (2 * Math.PI * k) / n; return apply(Phi, [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]); } });
      continue;
    }
    const rs = soften(felt, blur), reach = Math.max(...rs);
    // (h: about how far apart its points stand, for whoever draws it small)
    out[key] = { open: false, reach, room: felt.room, h: ((2 * Math.PI) / n) * Math.sinh(0.7 * reach), pts: rs.map((r, k) => apply(Phi, [Math.sinh(r) * dirs[k][0], Math.sinh(r) * dirs[k][1], Math.cosh(r)])) };
  }
  // ---- the ends of handles, mirrors and necks: beside the line, on the feature's side of it
  // An OPEN FUNNEL's rays (deep = FUNNEL_DEEP) set out from the hypercycle that far beyond its cuff, straight towards
  // the cuff and on (and so do those of a crown that is measured from within its collar, deep = neckDepth): the ray at u along the line leaves [sinh u cosh d, -sinh d, cosh u cosh d] in the direction
  // [-sinh u sinh d, cosh d, -cosh u sinh d], and its point at the distance r stands r - d above the line (below it,
  // in the funnel, while r < d).
  const UP = [0, 1, 0];
  const along = (key, c, sd, deep = 0) => {
    const K = geo.hex[sd.y].end[sd.i].K, len = st.cuts[c].len, N = bandN, h = len / N, chd = Math.cosh(deep), shd = Math.sinh(deep);
    // (the points stand at u0 + k h along the line; a row draws those from half a turn before its own point to half a turn after)
    const u0 = starts[key] || 0, first = u0 + h * Math.ceil((-len / 2 - u0) / h - 1e-9), feet = [], ups = [];
    for (let k = 0; k < N; k++) {
      const u = first + h * k;
      if (deep) { feet.push([Math.sinh(u) * chd, -shd, Math.cosh(u) * chd]); ups.push([-Math.sinh(u) * shd, chd, -Math.cosh(u) * shd]); }
      else { feet.push([Math.sinh(u), 0, Math.cosh(u)]); ups.push(UP); }
    }
    const at = (u, r) => { const q = r - deep; return [Math.sinh(u) * Math.cosh(q), Math.sinh(q), Math.cosh(u) * Math.cosh(q)]; };
    const G = around(model, key, segStart(tx(-len / 2), len + h), { y: sd.y, par: 0, M: inv(K) }, true, String(c), deeps);
    // A point u along the line and y = sinh(its height) off it holds the ray at u_k back to r with
    // tanh r = (cosh(u - u_k) cosh h - 1) / sinh h: so only if cosh(u - u_k) <= (1 + T y) / sqrt(1 + y^2), T = tanh r.
    // (From the hypercycle d below the line: only if cosh(u - u_k) <= (k + T2 y) / sqrt(1 + y^2), with
    // k = cosh r / cosh(r - d) = 1 / (cosh d - T sinh d) and T2 = tanh(r - d); d = 0 gives the line above.)
    const NB = Math.max(1, Math.ceil(len / 0.25)), wb = len / NB;
    const wantedFor = (T) => (t, corners) => {
      let u1 = Infinity, u2 = -Infinity, ymin = Infinity;
      for (let j = 0; j < corners.length; j++) {
        const p = corners[j], q = corners[(j + 1) % corners.length], u = Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, p[0] / p[2])));
        if (u < u1) u1 = u;
        if (u > u2) u2 = u;
        // (the lowest point of the side from p to q: an end of it, or where it turns)
        const C = p[2] * q[2] - p[0] * q[0] - p[1] * q[1], S = Math.sqrt(Math.max(0, C * C - 1));
        let low = Math.min(p[1], q[1]);
        if (S > 1e-12) { const be = (q[1] - p[1] * C) / S; if (be < 0 && -be * C < p[1] * S) low = Math.sqrt(Math.max(0, p[1] * p[1] - be * be)); }
        if (low < ymin) ymin = low;
      }
      ymin = Math.max(0, ymin);
      for (let b = 0; b < NB; b++) {
        const Tb = T[b];
        if (!(Tb > 0)) continue;
        const kk = 1 / (chd - Tb * shd), T2 = (Tb * chd - shd) * kk;
        const most = T2 > 0 && ymin * kk <= T2 ? Math.hypot(kk, T2) : (kk + T2 * ymin) / Math.sqrt(1 + ymin * ymin);
        if (most < 1) continue;
        const gap = Math.max(0, u1 - (first + (b + 1) * wb), first + b * wb - u2);
        if (Math.cosh(gap) <= most) return true;
      }
      return false;
    };
    const felt = feel(G, N, feet, ups, NB, (k) => Math.min(NB - 1, Math.floor((k * NB) / N)), wantedFor, deep);
    if (make) {
      // (an open funnel's distances are counted from the hypercycle its rim is measured from, `deep` beyond its cuff:
      // the floor of its cell is that curve)
      out[key] = make({ kind: 'band', key, n: N, open: true, rs: felt, round: (a) => soften(a, (SOFT / h) ** 2), gap: (r) => h * Math.cosh(r - deep), reach: (r) => Math.abs(r - deep), i0: Math.ceil((-len / 2 - u0) / h - 1e-9), floor: 0, deep,
        pt: (k, r) => at(first + h * k, r) });
      return;
    }
    const rs = soften(felt, (SOFT / h) ** 2), pts = [];
    for (let k = 0; k <= N; k++) pts.push(at(first + h * k, rs[k % N]));
    // (i0: which point of the rim's own row of points the first one is, counted from u0. A picture that draws a
    // small copy with fewer points takes every second, fourth or eighth by THAT count, so that it draws the same
    // points wherever a turn of the rim begins: a Cut moves where the turns begin, and must not move a pixel)
    out[key] = { open: true, room: felt.room, reach: Math.max(...rs.map((r) => Math.abs(r - deep))), h, i0: Math.ceil((-len / 2 - u0) / h - 1e-9), pts, prev: at(first - h, rs[N - 1]), next: at(first + h * (N + 1), rs[1 % N]), ...(deep ? { off: rs, deep } : {}) };
  };
  // ---- cusps: beside the horocycle the rim is measured from (CUSP_DEEP inside the one of length 1), outside it.
  // In the frame Kr on that horocycle straight below the frame K of the cusp's end (the origin on the horocycle, the
  // cusp straight below): the point s along it is horo(s) O, the ray there leaves it straight outward, and one turn
  // about the cusp is half a unit (a whole one along the horocycle of length 1: the rim is counted in those, u = 2 s).
  for (let f = 0; f < st.orders.length; f++) {
    if (st.orders[f] !== Infinity) continue;
    const hm = geo.home[f], key = 'f' + f, N = bandN, turn = Math.exp(-CUSP_DEEP), h = turn / N, Kr = mul(geo.hex[hm.y].end[hm.i].K, ty(-CUSP_DEEP)), down = ty(-CUSP_DEEP);
    const s0 = (starts[key] || 0) * turn, first = s0 + h * Math.ceil((-turn / 2 - s0) / h - 1e-9), feet = [], outs = [];
    for (let k = 0; k < N; k++) { const u = first + h * k, q = (u * u) / 2; feet.push([u, -q, 1 + q]); outs.push([u, 1 - q, q]); }
    // (the turn it sets out from lies within 0.27 of the origin: 2 asinh of an eighth and a bit)
    const G = around(model, key, { kind: 'pt', p: ORIGIN, slack: 0.27, cusp: true }, { y: hm.y, par: 0, M: inv(Kr) }, false, null, deeps);
    // In the half plane where the cusp is at infinity and that horocycle is the line y = 1 (a point p of the walk
    // stands at x = p0 / (p1 + p2), y = 1 / (p1 + p2)): the point (x, y) holds the ray at u back to r only if
    // (x - u)^2 <= (y - E)(1 - y), E = e^(-2 r). A tile's x runs between its corners', its y from its lowest corner
    // to the top of its highest side.
    const NB = 4, wb = turn / NB;
    const wantedFor = (T) => (t, corners) => {
      let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = 0;
      const m = corners.length, xs = new Array(m), ys = new Array(m);
      for (let j = 0; j < m; j++) { const p = corners[j], lam = p[1] + p[2]; xs[j] = p[0] / lam; ys[j] = 1 / lam; if (xs[j] < x1) x1 = xs[j]; if (xs[j] > x2) x2 = xs[j]; if (ys[j] < y1) y1 = ys[j]; }
      for (let j = 0; j < m; j++) {
        const i2 = (j + 1) % m, dx = xs[j] - xs[i2];
        let top = Math.max(ys[j], ys[i2]);
        if (Math.abs(dx) > 1e-12) { const c = (xs[j] * xs[j] + ys[j] * ys[j] - xs[i2] * xs[i2] - ys[i2] * ys[i2]) / (2 * dx); if ((c - xs[j]) * (c - xs[i2]) < 0) top = Math.hypot(xs[j] - c, ys[j]); }
        if (top > y2) y2 = top;
      }
      for (let b = 0; b < NB; b++) {
        const Tb = T[b];
        if (!(Tb > 0)) continue;
        const E = (1 - Tb) / (1 + Tb), lo = Math.max(y1, E), hi = Math.min(y2, 1);
        if (lo > hi) continue;
        const ym = Math.max(lo, Math.min(hi, (1 + E) / 2)), most = (ym - E) * (1 - ym);
        const gap = Math.max(0, x1 - (first + (b + 1) * wb), first + b * wb - x2);
        if (gap * gap <= most) return true;
      }
      return false;
    };
    const felt = feel(G, N, feet, outs, NB, (k) => Math.min(NB - 1, Math.floor((k * NB) / N)), wantedFor);
    if (make) {
      // (a cusp's distances are counted from the horocycle its rim is measured from: far below that is the cusp itself)
      out[key] = make({ kind: 'cusp', key, n: N, open: true, rs: felt, round: (a) => soften(a, (SOFT / (h / turn)) ** 2), gap: (r) => h * Math.exp(r), reach: (r) => Math.max(0, r - CUSP_DEEP), i0: Math.ceil((-turn / 2 - s0) / h - 1e-9), floor: -9,
        pt: (k, r) => { const u = first + h * k, e = Math.exp(r), q = (u * u * e) / 2; return apply(down, [u * e, Math.sinh(r) - q, Math.cosh(r) + q]); } });
      continue;
    }
    const rs = soften(felt, (SOFT / (h / turn)) ** 2), pts = [];
    const atCusp = (k) => { const u = first + h * k, r = rs[((k % N) + N) % N], e = Math.exp(r), q = (u * u * e) / 2; return apply(down, [u * e, Math.sinh(r) - q, Math.cosh(r) + q]); };
    // (the points, in the frame K: what a scene's entry for the cusp is laid by)
    for (let k = 0; k <= N; k++) pts.push(atCusp(k));
    // (reach: how far the rim stands off the horocycle of length 1, which is what a scene lists a cusp by)
    // (i0: which point of the rim's own row of points the first one is, counted from where the cusp's comma stands: see `along`)
    out[key] = { open: true, cusp: true, room: felt.room, reach: Math.max(0, Math.max(...rs) - CUSP_DEEP), off: rs, h: h / turn, i0: Math.ceil((-turn / 2 - s0) / h - 1e-9), pts, prev: atCusp(-1), next: atCusp(N + 1) };
  }
  // ---- corners on mirror-double surfaces (reflective polygons, cone+crown, two-border crowns, half-funnels with corners)
  if (st.mirrorDouble && st.corners && st.corners.length) {
    const meta = getSceneMeta(geo, st);
    for (let k = 0; k < st.corners.length; k++) {
      const hm = geo.corner[k];
      if (!hm) continue;
      const key = 'k' + k, p = st.corners[k];
      if (p === Infinity) {
        const em = meta[hm.y].ends[hm.i], baseF = em.cuspCornerF;
        const N = bandN, turn = Math.exp(-CUSP_DEEP), h = turn / N, Kr = mul(baseF, ty(-CUSP_DEEP)), down = ty(-CUSP_DEEP);
        const s0 = (starts[key] || 0) * turn, first = s0 + h * Math.ceil((-turn / 2 - s0) / h - 1e-9), feet = [], outs = [];
        for (let j = 0; j < N; j++) { const u = first + h * j, q = (u * u) / 2; feet.push([u, -q, 1 + q]); outs.push([u, 1 - q, q]); }
        const G = around(model, key, { kind: 'pt', p: ORIGIN, slack: 0.27, cusp: true }, { y: hm.y, par: 0, M: inv(Kr) }, false, null, deeps);
        const NB = 4, wb = turn / NB;
        const wantedFor = (T) => (t, corners) => {
          let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = 0;
          const m = corners.length, xs = new Array(m), ys = new Array(m);
          for (let j = 0; j < m; j++) { const pt = corners[j], lam = pt[1] + pt[2]; xs[j] = pt[0] / lam; ys[j] = 1 / lam; if (xs[j] < x1) x1 = xs[j]; if (xs[j] > x2) x2 = xs[j]; if (ys[j] < y1) y1 = ys[j]; }
          for (let j = 0; j < m; j++) {
            const i2 = (j + 1) % m, dx = xs[j] - xs[i2];
            let top = Math.max(ys[j], ys[i2]);
            if (Math.abs(dx) > 1e-12) { const c = (xs[j] * xs[j] + ys[j] * ys[j] - xs[i2] * xs[i2] - ys[i2] * ys[i2]) / (2 * dx); if ((c - xs[j]) * (c - xs[i2]) < 0) top = Math.hypot(xs[j] - c, ys[j]); }
            if (top > y2) y2 = top;
          }
          for (let b = 0; b < NB; b++) {
            const Tb = T[b];
            if (!(Tb > 0)) continue;
            const E = (1 - Tb) / (1 + Tb), lo = Math.max(y1, E), hi = Math.min(y2, 1);
            if (lo > hi) continue;
            const ym = Math.max(lo, Math.min(hi, (1 + E) / 2)), most = (ym - E) * (1 - ym);
            const gap = Math.max(0, x1 - (first + (b + 1) * wb), first + b * wb - x2);
            if (gap * gap <= most) return true;
          }
          return false;
        };
        const felt = feel(G, N, feet, outs, NB, (j) => Math.min(NB - 1, Math.floor((j * NB) / N)), wantedFor);
        if (make) {
          out[key] = make({ kind: 'cusp', key, n: N, open: true, rs: felt, round: (a) => soften(a, (SOFT / (h / turn)) ** 2), gap: (r) => h * Math.exp(r), reach: (r) => Math.max(0, r - CUSP_DEEP), i0: Math.ceil((-turn / 2 - s0) / h - 1e-9), floor: -9,
            pt: (j, r) => { const u = first + h * j, e = Math.exp(r), q = (u * u * e) / 2; return apply(down, [u * e, Math.sinh(r) - q, Math.cosh(r) + q]); } });
          continue;
        }
        const rs = soften(felt, (SOFT / (h / turn)) ** 2), pts = [];
        const atCusp = (j) => { const u = first + h * j, r = rs[((j % N) + N) % N], e = Math.exp(r), q = (u * u * e) / 2; return apply(down, [u * e, Math.sinh(r) - q, Math.cosh(r) + q]); };
        for (let j = 0; j <= N; j++) pts.push(atCusp(j));
        out[key] = { open: true, cusp: true, room: felt.room, reach: Math.max(0, Math.max(...rs) - CUSP_DEEP), off: rs, h: h / turn, i0: Math.ceil((-turn / 2 - s0) / h - 1e-9), pts, prev: atCusp(-1), next: atCusp(N + 1) };
      } else {
        const em = meta[hm.y].ends[hm.i], baseF = em.cornerT, sAng = starts[key] || 0, Phi = mul(baseF, rot(sAng));
        const G = around(model, key, { kind: 'pt', p: ORIGIN }, { y: hm.y, par: 0, M: inv(Phi) }, false, null, deeps);
        const n = ringFor(p), dirs = [], feet = [], NB = 24, w = (2 * Math.PI) / NB;
        for (let j = 0; j < n; j++) { const a = (2 * Math.PI * j) / n; dirs.push([Math.cos(a), Math.sin(a), 0]); feet.push(ORIGIN); }
        const wantedFor = (T) => (t, corners) => {
          const th = Math.tanh(t.lb / 2);
          let lo = Infinity, hi = -Infinity, base = null;
          for (const v of corners) { const a = Math.atan2(v[1], v[0]); if (base === null) base = a; let d = a - base; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); if (d < lo) lo = d; if (d > hi) hi = d; }
          const mid = base + (lo + hi) / 2, half = (hi - lo) / 2;
          for (let b = 0; b < NB; b++) {
            if (T[b] < th) continue;
            let d = mid - (b + 0.5) * w; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
            const gap = Math.max(0, Math.abs(d) - half - w / 2);
            if (gap < Math.PI / 2 && T[b] * Math.cos(gap) >= th) return true;
          }
          return false;
        };
        const felt = feel(G, n, feet, dirs, NB, (j) => Math.min(NB - 1, Math.floor((j * NB) / n)), wantedFor), blur = ((ROUND * n) / (2 * Math.PI)) ** 2;
        const Rloc = rot(sAng);
        if (make) {
          out[key] = make({ kind: 'cone', key, order: p, n, open: false, rs: felt, round: (a) => soften(a, blur), gap: (r) => ((2 * Math.PI) / n) * Math.sinh(r), reach: (r) => r,
            pt: (j, r) => { const a = (2 * Math.PI * j) / n; return apply(Rloc, [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]); } });
          continue;
        }
        const rs = soften(felt, blur), reach = Math.max(...rs);
        out[key] = { open: false, reach, room: felt.room, h: ((2 * Math.PI) / n) * Math.sinh(0.7 * reach), pts: rs.map((r, j) => apply(Rloc, [Math.sinh(r) * dirs[j][0], Math.sinh(r) * dirs[j][1], Math.cosh(r)])) };
      }
    }
  }
  const collar = (y) => st.pants[y].some((e) => e.k !== undefined || e.twin);
  for (const id of Object.keys(st.cuts)) {
    const cut = st.cuts[id], sides = geo.sides[id] || [];
    if (cut.o !== undefined) { for (const s of [0, 1]) if (sides[s]) along('c' + id + (s ? '+' : '-'), id, sides[s]); }
    else if (cut.mir !== undefined || cut.cross !== undefined || (cut.crown !== undefined && st.mirrorDouble !== 'two-border')) {
      const sd = st.mirrorDouble === 'half-funnel' || st.mirrorDouble === 'two-border' ? sides[0] : sides.find((x) => x && !collar(x.y));
      if (sd) along('c' + id, id, sd, deeps[id] || 0);
    }
  }
  return out;
}

/** The nearest thing to the point x of the picture: { f } or { c }, within the given reaches (distances); else null. */
export function pick(model, sc, x, reachCone, reachLine) {
  if (model.kind === 'B') return null;
  if (model.kind === 'S') return pickSphere(model.st, sc, x, reachCone);
  if (model.kind === 'E' && model.euclid) return pickEuclid(model.st, sc, x, reachCone, reachLine);
  let best = null;
  if (model.kind === 'H') {
    for (const c of sc.cones) { const d = dist(c.p, x); if (d < reachCone && (!best || d < best.d)) best = { d, hit: { f: c.f } }; }
    // (a cusp: anywhere in its horoball of length 1, or that near to it)
    for (const c of sc.ideal || []) { const d = Math.max(0, horoDist(x, c.X)); if (d < reachCone && (!best || d < best.d)) best = { d, hit: { f: c.f } }; }
    if (!best) for (const l of sc.lines) { const d = Math.abs(Math.asinh(mdot(x, l.n))); if (d < reachLine && (!best || d < best.d)) best = { d, hit: { c: l.c } }; }
    // (an open funnel: anywhere in it, or that near to its cuff)
    if (!best) for (const l of sc.funnels || []) { const d = Math.max(0, Math.asinh(mdot(x, l.n))); if (d < reachLine && (!best || d < best.d)) best = { d, hit: { c: l.c } }; }
  } else {
    for (const c of sc.cones) { const d = Math.hypot(c.p[0] - x[0], c.p[1] - x[1]); if (d < reachCone && (!best || d < best.d)) best = { d, hit: { f: c.f } }; }
    if (!best) for (const l of sc.lines) { const d = Math.abs((x[0] - l.p[0]) * -l.t[1] + (x[1] - l.p[1]) * l.t[0]); if (d < reachLine && (!best || d < best.d)) best = { d, hit: { c: l.c } }; }
  }
  return best ? best.hit : null;
}
export { unitPt };
