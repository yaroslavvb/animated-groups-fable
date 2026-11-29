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

import { I3, mul, apply, inv, mdot, dist, toOrigin, unitPt, frameToward, ORIGIN } from './hyp.js';
import { tilesWithin, evenAt, TileSet } from './tree.js';
import { Heap, gapTo } from './carve.js';
import { sceneFlat, neighboursFlat, modelOf } from './flat.js';

export const OVERLAP = 1.08, OWN = 0.84, SAMPLES = 40;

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
  const m = poly.length, n = order * Math.max(1, Math.round(SAMPLES / order));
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
function collarIn(f, nbrs, tanhOf, big, overlap) {
  let ring = [], cell = [];
  for (let a = 0; a < 16; a++) { const t = (2 * Math.PI * a) / 16; ring.push([big * Math.cos(t), big * Math.sin(t)]); cell.push([big * Math.cos(t), big * Math.sin(t)]); }
  for (const q of nbrs) {
    cell = clip(cell, q.u[0], q.u[1], tanhOf(q.d / 2));
    ring = clip(ring, q.u[0], q.u[1], tanhOf(((q.f === f ? Math.min(OWN, overlap) : overlap) * q.d) / 2));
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
function collarsE(model, overlap) {
  const { st } = model, m = modelOf(st), out = [];
  for (let f = 0; f < 4; f++) {
    const c = m.pts[f], nbrs = neighboursFlat(st, f, 3 * Math.max(m.L, m.h * 2)).map((q) => ({ f: q.f, u: [(q.p[0] - c[0]) / q.d, (q.p[1] - c[1]) / q.d], d: q.d })).sort((a, b) => a.d - b.d);
    const got = collarIn(f, nbrs, (x) => x, 50, overlap);
    out.push(smooth(got.ring, 2, countFrom(nbrs)).map(([u, v]) => [c[0] + u, c[1] + v, 1]));
  }
  return out;
}
export const collars = (model, overlap = OVERLAP) => (model.kind === 'H' ? collarsH(model, overlap) : collarsE(model, overlap));

/**
 * What the pattern pane draws within the distance R of its centre.
 *   cones  [{ f, T, p }]       a copy of the cone point f at p; T carries its collar polygon there
 *   rows   [{ c, s, F, p }]    one end (side s) of a handle's waist c, once a turn of the waist: F is the frame on the
 *                              waist at p, heading along it with that end's pair of pants on its left
 *   lines  [{ c, n }] (H: a geodesic by its normal)  or  [{ c, p, t }] (E: a point and a direction)
 *   corners [{ k, T, p }]      a copy of the corner k of a crown; T: a frame there whose x axis runs along a mirror
 *   segs   [[a, b], ...]       the stretches of mirror inside the collars of crowns (a mirror with corners is no one
 *                              line: it is made of the seams of the collar's pants, and of its top pants' middle line)
 */
export function scene(model, R) {
  if (model.kind === 'E') return { ...sceneFlat(model.st, R), rows: [], corners: [], segs: [] };
  const { st, geo } = model, zmax = Math.cosh(R);
  const tiles = tilesWithin(geo, Math.cosh(R + 0.6), { max: 30000 });
  const cones = [], rows = [], lines = [], corners = [], segs = [], seenP = new TileSet(), seenR = new TileSet(), seenK = new TileSet(), seenL = new Map();
  for (const t of tiles) {
    const H = geo.hex[t.y], pp = st.pants[t.y], top = !!pp[1].twin, collar = top || pp.some((e) => e.k !== undefined);
    if (collar) {
      // the mirror in this tile: its three seams, or (the top pants) the line from the middle of seam 2 to the far end
      const far = top ? (H.end[2].kind === 'cone' ? H.end[2].P : apply(H.end[2].K, [Math.sinh(H.end[2].len / 4), 0, Math.cosh(H.end[2].len / 4)])) : null;
      const list = top ? [[ORIGIN, far]] : H.sides.filter((sd) => sd.seam !== undefined).map((sd) => [H.verts[sd.from], H.verts[(sd.from + 1) % H.verts.length]]);
      for (const [a, b] of list) { const A = apply(t.M, a), Bp = apply(t.M, b); if (Math.min(A[2], Bp[2]) <= zmax && dist(A, Bp) > 1e-9) segs.push([A, Bp]); }
    }
    for (let i = 0; i < 3; i++) {
      const e = pp[i];
      if (e.twin) continue;
      if (e.k !== undefined) {
        // a corner: a frame along a mirror through it (a seam; in the top pants, the middle line)
        const P = H.end[i].P, to = top ? ORIGIN : H.verts[(H.verts.indexOf(P) + 1) % H.verts.length], T = mul(t.M, frameToward(P, to)), p = [T[2], T[5], T[8]];
        if (p[2] <= zmax && seenK.add(e.k % 30, 0, p)) corners.push({ k: e.k, T, p });
        continue;
      }
      if (e.s !== undefined) {
        const F = mul(evenAt(geo, t, i), H.end[i].K), p = [F[2], F[5], F[8]];
        if (p[2] <= Math.cosh(R + st.cuts[e.c].len / 2 + 0.6) && seenR.add(Number(e.c) % 30, e.s, p)) rows.push({ c: e.c, s: e.s, F, p });
      }
      if (e.f !== undefined) {
        const T = evenAt(geo, t, i), p = apply(T, H.end[i].P);
        if (p[2] > zmax || !seenP.add(e.f, 0, p)) continue;
        cones.push({ f: e.f, T, p });
      } else if (st.cuts[e.c].vis) {
        let n = apply(t.M, H.end[i].n);
        // one entry per line: its normal with a fixed sign, rounded
        const k = 1 / Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
        let a = n[0] * k, b = n[1] * k, c = n[2] * k;
        if (c < -1e-9 || (Math.abs(c) <= 1e-9 && (a < -1e-9 || (Math.abs(a) <= 1e-9 && b < 0)))) { a = -a; b = -b; c = -c; n = [-n[0], -n[1], -n[2]]; }
        if (Math.sqrt(1 + n[2] * n[2]) > zmax) continue;         // the line does not come within R of the centre
        const key = e.c + ':' + Math.round(a * 2e5) + ':' + Math.round(b * 2e5) + ':' + Math.round(c * 2e5);
        if (seenL.has(key)) continue;
        seenL.set(key, 1);
        lines.push(st.cuts[e.c].mir !== undefined ? { c: e.c, n, mirror: true } : { c: e.c, n });
      }
    }
  }
  return { kind: 'H', cones, rows, lines, corners, segs };
}

/** The nearest thing to the point x of the picture: { f } or { c }, within the given reaches (distances); else null. */
export function pick(model, sc, x, reachCone, reachLine) {
  let best = null;
  if (model.kind === 'H') {
    for (const c of sc.cones) { const d = dist(c.p, x); if (d < reachCone && (!best || d < best.d)) best = { d, hit: { f: c.f } }; }
    if (!best) for (const l of sc.lines) { const d = Math.abs(Math.asinh(mdot(x, l.n))); if (d < reachLine && (!best || d < best.d)) best = { d, hit: { c: l.c } }; }
  } else {
    for (const c of sc.cones) { const d = Math.hypot(c.p[0] - x[0], c.p[1] - x[1]); if (d < reachCone && (!best || d < best.d)) best = { d, hit: { f: c.f } }; }
    if (!best) for (const l of sc.lines) { const d = Math.abs((x[0] - l.p[0]) * -l.t[1] + (x[1] - l.p[1]) * l.t[0]); if (d < reachLine && (!best || d < best.d)) best = { d, hit: { c: l.c } }; }
  }
  return best ? best.hit : null;
}
export { unitPt };
