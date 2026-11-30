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

import { I3, mul, apply, inv, det, mdot, dist, toOrigin, unitPt, frameToward, footOn, tx, ORIGIN } from './hyp.js';
import { tilesWithin, tileHere, evenAt, TileSet } from './tree.js';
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
  // (the walk sets out from the tile under the middle of the picture: the pair of pants the page stands on may be a
  // long way off, beyond a mirror, and a walk from there finds nothing near the middle)
  const tiles = tilesWithin(geo, Math.cosh(R + 0.6), { from: tileHere(geo) || undefined, max: 30000 });
  const cones = [], rows = [], lines = [], corners = [], segs = [], edges = [], seenP = new TileSet(), seenR = new TileSet(), seenK = new TileSet(), seenE = new TileSet(), seenL = new Map();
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
      } else if (e.c !== undefined && !collar && (st.cuts[e.c].mir !== undefined || st.cuts[e.c].crown !== undefined)) {
        // (a mirror, or a crown's neck from outside: a frame on it once a turn, as for a waist; a mirror image of the tile gives the frame on the line's other side)
        const F = mul(evenAt(geo, t, i), H.end[i].K), p = [F[2], F[5], F[8]];
        if (p[2] <= Math.cosh(R + st.cuts[e.c].len / 2 + 0.6) && seenE.add(Number(e.c) % 30, det(F) < 0 ? 1 : 0, p)) edges.push({ c: e.c, F, p });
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
  return { kind: 'H', cones, rows, lines, corners, segs, edges };
}

/**
 * The chainmail of a surface that has more than cone points: a rim for EVERY feature (his note from the page's board,
 * Mon 30 Nov 2026, on oo2: "I only have a single color of the chainmail, and I have the commas also. For the
 * chainmail, I don't need the commas"). A feature's cell is what lies nearer to it than to any other feature:
 *   a cone point is a point; an end of a handle is its waist, on that end's side of it; a mirror is its line; a
 *   crown is its neck, seen from outside.
 * The rim of the cell is pushed out by `overlap` where the next feature is another one, and held back (OWN) where it
 * is another copy of the same. Between a point and a line the border of a cell is no straight line in any chart, so
 * the cells are not clipped (as collarsH does among cone points) but felt out: along rays from the feature, to
 * where something else becomes as near.
 *   starts: { key: u } where along its waist an end's rim is counted from (the page gives the place of that end's
 *           comma, which no Cut moves: so the same points are drawn however the surface is cut).
 * Returns { key: { pts, open } }: for a cone point a closed ring in the frame T of its scene entry; for the others
 * one turn of the rim in the frame F of a row (or an edge) of the scene, open: a row's turn ends where the next begins.
 */
export function rims(model, starts = {}, overlap = OVERLAP) {
  if (model.kind !== 'H') return {};
  const { st } = model, sc = scene(model, 7.2), out = {}, RMAX = 4.5;
  const kindOf = (c) => (st.cuts[c].o !== undefined ? 'o' : st.cuts[c].mir !== undefined || st.cuts[c].crown !== undefined ? 'm' : '');
  // the features as sites: points, and lines (for a waist: which way its normal looks, towards the o+ side or away)
  const P = sc.cones.map((c) => ({ key: 'f' + c.f, p: c.p }));
  const Ls = [];
  for (const l of sc.lines) {
    const k = kindOf(l.c);
    if (!k) continue;
    let plus = 0;
    if (k === 'o') for (const r of sc.rows) if (String(r.c) === String(l.c) && Math.abs(mdot(r.p, l.n)) < 1e-6 * r.p[2]) { const into = r.F[1] * l.n[0] + r.F[4] * l.n[1] - r.F[7] * l.n[2] > 0 ? 1 : -1; plus = r.s === 1 ? into : -into; break; }
    Ls.push({ c: l.c, n: l.n, k, plus });
  }
  /** The feature nearest to x other than the one the ray set out from (skipP: a point site, skipL: a line site): { d, key }. */
  const other = (x, skipP, skipL) => {
    let d = Infinity, hit = null, line = false;
    for (const q of P) { if (q === skipP) continue; const c = x[2] * q.p[2] - x[0] * q.p[0] - x[1] * q.p[1]; if (c < d) { d = c; hit = q; line = false; } }
    d = Number.isFinite(d) ? Math.acosh(Math.max(1, d)) : Infinity;
    for (const l of Ls) { if (l === skipL) continue; const sx = x[0] * l.n[0] + x[1] * l.n[1] - x[2] * l.n[2], dl = Math.asinh(Math.abs(sx)); if (dl < d) { d = dl; hit = l; line = sx; } }
    if (!hit) return { d: Infinity, key: '' };
    if (line === false) return { d, key: hit.key };
    return { d, key: hit.k === 'o' ? 'c' + hit.c + ((line > 0 ? 1 : -1) === hit.plus ? '+' : '-') : 'c' + hit.c };
  };
  /** How far along a ray (r -> x(r), at the distance r from the feature) the feature's cell goes, and what lies beyond. */
  const reach = (at, skipP, skipL) => {
    let lo = 0, hi = RMAX, got = null;
    for (let r = 0.15; r <= RMAX + 1e-9; r += 0.15) { const o = other(at(r), skipP, skipL); if (o.d <= r) { hi = r; got = o; break; } lo = r; }
    if (!got) return { r: RMAX, key: '' };
    for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2, o = other(at(mid), skipP, skipL); if (o.d <= mid) { hi = mid; got = o; } else lo = mid; }
    return { r: (lo + hi) / 2, key: got.key };
  };
  const eased = (rs) => { let a = rs.slice(); const n = a.length; for (let p = 0; p < 3; p++) a = a.map((v, i) => 0.25 * a[(i + n - 1) % n] + 0.5 * v + 0.25 * a[(i + 1) % n]); return a; };
  const pushed = (key, got) => got.r * (got.key === key ? Math.min(OWN, overlap) : overlap);
  // ---- cone points: a ring round the copy nearest the middle, its rays counted from the direction of the nearest other feature
  for (let f = 0; f < st.orders.length; f++) {
    let base = null, site = null;
    for (let i = 0; i < sc.cones.length; i++) { const c = sc.cones[i]; if (c.f === f && (!base || c.p[2] < base.p[2])) { base = c; site = P[i]; } }
    if (!base) continue;
    const C = toOrigin(base.p), Ci = inv(C), key = 'f' + f, ray = (phi) => (r) => apply(Ci, [Math.sinh(r) * Math.cos(phi), Math.sinh(r) * Math.sin(phi), Math.cosh(r)]);
    // (the nearest other feature: a point, or the foot of the perpendicular on a line; of equally near ones the first by name)
    let near = null;
    for (const q of P) { if (q === site) continue; const d = dist(q.p, base.p); if (d < 1e-6) continue; if (!near || d < near.d - 1e-7 || (Math.abs(d - near.d) <= 1e-7 && q.key < near.key)) near = { d, at: q.p, key: q.key }; }
    for (const l of Ls) { const d = Math.asinh(Math.abs(mdot(base.p, l.n))); if (d < 1e-6) continue; const k2 = 'c' + l.c; if (!near || d < near.d - 1e-7 || (Math.abs(d - near.d) <= 1e-7 && k2 < near.key)) near = { d, at: footOn(base.p, l.n), key: k2 }; }
    const q0 = near ? apply(C, near.at) : [1, 0, 1], phi0 = Math.atan2(q0[1], q0[0]), n = st.orders[f] * Math.max(1, Math.round(SAMPLES / st.orders[f]));
    const rs = eased(Array.from({ length: n }, (_, k) => pushed(key, reach(ray(phi0 + (2 * Math.PI * k) / n), site, null)))), Ti = inv(base.T);
    out[key] = { open: false, pts: rs.map((r, k) => apply(Ti, ray(phi0 + (2 * Math.PI * k) / n)(r))) };
  }
  // ---- the ends of handles, mirrors and necks: one turn of a rim beside the line, on the feature's side of it
  const along = (key, c, F, u0) => {
    const len = st.cuts[c].len, N = Math.max(24, Math.min(72, Math.round(len * 16))), p0 = [F[2], F[5], F[8]];
    let self = null;
    for (const l of Ls) if (String(l.c) === String(c) && Math.abs(mdot(p0, l.n)) < 1e-6 * p0[2]) { self = l; break; }
    // (at u along the line, r off it to the left: the pair of pants of that end lies there)
    const at = (u) => { const G = mul(F, tx(u)); return (r) => apply(G, [0, Math.sinh(r), Math.cosh(r)]); };
    const rs = eased(Array.from({ length: N }, (_, k) => pushed(key, reach(at(u0 + (len * k) / N), null, self))));
    const pts = [];
    for (let k = 0; k <= N; k++) { const u = u0 + (len * k) / N, r = rs[k % N]; pts.push([Math.sinh(u) * Math.cosh(r), Math.sinh(r), Math.cosh(u) * Math.cosh(r)]); }
    out[key] = { open: true, pts };
  };
  const nearestOf = (list, test) => { let b = null; for (const r of list) if (test(r) && (!b || r.p[2] < b.p[2])) b = r; return b; };
  for (const id of Object.keys(st.cuts)) {
    const k = kindOf(id);
    if (k === 'o') for (const s2 of [0, 1]) { const key = 'c' + id + (s2 ? '+' : '-'), b = nearestOf(sc.rows, (r) => String(r.c) === String(id) && r.s === s2); if (b) along(key, id, b.F, starts[key] || 0); }
    else if (k === 'm') { const key = 'c' + id, b = nearestOf(sc.edges, (r) => String(r.c) === String(id) && det(r.F) > 0) || nearestOf(sc.edges, (r) => String(r.c) === String(id)); if (b) along(key, id, b.F, starts[key] || 0); }
  }
  return out;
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
