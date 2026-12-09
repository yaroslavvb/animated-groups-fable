// kaleido.js — a hyperbolic kaleidoscope: a polygon T whose corners have the angles π/m, the group W its mirrors
// generate, and the cells w(T). Pure: no DOM.
//
//   trianglePolygon(a, b, c)        T with the angles π/a, π/b, π/c at its vertices 0, 1, 2
//   lambertPolygon(m)               the quadrilateral with right angles at its vertices 0, 1, 3 and π/m at vertex 2,
//                                   the one with a mirror symmetry (its two sides at vertex 0 are equally long)
//   tangentialPolygon(orders)       the polygon with the angles π/orders[i] in that order whose sides all touch one
//                                   circle (three corners or more: with four or more the angles leave the shape free,
//                                   and this is the roundest of them)
//   makeKaleidoscope(poly, opts)    -> K: T moved so that a chosen point of it is the origin, with its mirrors
//   K.fold(p)                       the point of T in the orbit of p, and the cell p lies in
//   K.cellsNear(centre, radius)     the cells whose middle is within `radius` of `centre`
//
// A polygon is { normals, orders }: side i runs from vertex i to vertex i + 1, normals[i] is the unit normal of its
// geodesic pointing INTO T, and orders[i] = m at vertex i (the corner between side i − 1 and side i) for the angle π/m.
// A cell is { M, flip, word }: M the element of W with cell = M(T) (h2.js matrix), flip 1 when M reverses orientation,
// word the list of sides whose reflections, multiplied in order, give M.

import { form, onSheet, unit, mul, apply, inv, reflection, rotation, boost, meet, ident, dist, toKlein } from './h2.js';

const PI = Math.PI;

export function trianglePolygon(a, b, c) {
  const al = PI / a, be = PI / b, ga = PI / c;
  if (!(al + be + ga < PI - 1e-9)) throw new Error(`the triangle ${a} ${b} ${c} is not hyperbolic`);
  // vertex 0 at the origin, side 0 along +x, side 2 along the ray at the angle al
  const n0 = [0, 1, 0], n2 = [Math.sin(al), -Math.cos(al), 0];
  const y = -Math.cos(be), x = -(Math.cos(ga) + Math.cos(al) * Math.cos(be)) / Math.sin(al);
  const n1 = [x, y, -Math.sqrt(x * x + y * y - 1)];
  return { normals: [n0, n1, n2], orders: [a, b, c] };
}

export function lambertPolygon(m) {
  // right angles at 0, 1, 3; at vertex 2 the angle phi with cos phi = sinh a · sinh b; the symmetric one: a = b
  const s = Math.sqrt(Math.cos(PI / m)), ch = Math.sqrt(1 + s * s);
  return { normals: [[0, 1, 0], [-ch, 0, -s], [0, -ch, -s], [1, 0, 0]], orders: [2, 2, m, 2] };
}

/**
 * The polygon with the angles π/orders[i] at its vertices 0, 1, … in order, whose sides all touch one circle about the
 * origin. There is exactly one such polygon for angles that a hyperbolic polygon can have.
 *
 * A corner of the angle 2a whose two sides touch the circle of radius r sees its two points of touch from the middle
 * under the angle 2 phi, sin phi = cos a / cosh r (the right triangle of the middle, the corner and a point of touch).
 * Round the circle the angles 2 phi make a full turn: that fixes r. Side i touches the circle in the direction psi_i,
 * and psi_i = psi_(i−1) + 2 phi_i; vertex 0 lies along +x.
 */
export function tangentialPolygon(orders) {
  const k = orders.length;
  if (k < 3) throw new Error('a polygon has three corners at least');
  for (const m of orders) if (!(Number.isFinite(m) && m >= 2)) throw new Error(`a corner of the order ${m}: not a kaleidoscope's`);
  const half = orders.map((m) => PI / (2 * m));
  const turn = (r) => { const ch = Math.cosh(r); let s = 0; for (const a of half) s += Math.asin(Math.min(1, Math.cos(a) / ch)); return s; };
  if (!(turn(0) > PI + 1e-9)) throw new Error(`the polygon ${orders.join(' ')} is not hyperbolic`);
  let lo = 0, hi = 1;
  while (turn(hi) > PI) hi *= 2;
  for (let it = 0; it < 90; it++) { const mid = (lo + hi) / 2; if (turn(mid) > PI) lo = mid; else hi = mid; }
  const r = (lo + hi) / 2, ch = Math.cosh(r), sh = Math.sinh(r);
  const normals = [];
  let psi = Math.asin(Math.min(1, Math.cos(half[0]) / ch));
  for (let i = 0; i < k; i++) {
    if (i > 0) psi += 2 * Math.asin(Math.min(1, Math.cos(half[i]) / ch));
    normals.push([-ch * Math.cos(psi), -ch * Math.sin(psi), -sh]);
  }
  return { normals, orders: orders.slice(), inradius: r };
}

/** The vertices of a polygon given by its sides' inward normals: vertex i is where side i − 1 and side i meet. */
export function polygonVertices(normals) {
  const k = normals.length, V = [];
  for (let i = 0; i < k; i++) V.push(meet(normals[(i + k - 1) % k], normals[i]));
  return V;
}

/** The point of the polygon equally far from all its sides when there is one (a triangle's incentre); else null. */
export function incentre(normals) {
  if (normals.length !== 3) return null;
  // form(v, n_i) = s for all i: v is a multiple of the solution of N J v = (1, 1, 1)
  const [a, b, c] = normals;
  const A = [a[0], a[1], -a[2], b[0], b[1], -b[2], c[0], c[1], -c[2]];
  const d = A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
  const v = [
    ((A[4] * A[8] - A[5] * A[7]) - (A[1] * A[8] - A[2] * A[7]) + (A[1] * A[5] - A[2] * A[4])) / d,
    (-(A[3] * A[8] - A[5] * A[6]) + (A[0] * A[8] - A[2] * A[6]) - (A[0] * A[5] - A[2] * A[3])) / d,
    ((A[3] * A[7] - A[4] * A[6]) - (A[0] * A[7] - A[1] * A[6]) + (A[0] * A[4] - A[1] * A[3])) / d,
  ];
  return onSheet(v);
}

/** The middle of some points: their sum, put back on the sheet. */
export function middle(points) {
  const s = [0, 0, 0];
  for (const p of points) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }
  return onSheet(s);
}

/** A tiny index of points of the sheet: the id of a point already stored within `tol`, or a new one. */
export class PointIndex {
  constructor(cell = 0.02, tol = 1e-6) { this.cell = cell; this.tol = tol; this.map = new Map(); this.pts = []; }
  find(p) {
    const cx = Math.round(p[0] / this.cell), cy = Math.round(p[1] / this.cell), t2 = this.tol * this.tol * (1 + p[2] * p[2]);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const list = this.map.get((cx + dx) + ',' + (cy + dy));
      if (!list) continue;
      for (const id of list) {
        const q = this.pts[id], ex = q[0] - p[0], ey = q[1] - p[1];
        if (ex * ex + ey * ey <= t2) return id;
      }
    }
    return -1;
  }
  add(p) {
    const found = this.find(p);
    if (found >= 0) return found;
    const id = this.pts.length, key = Math.round(p[0] / this.cell) + ',' + Math.round(p[1] / this.cell);
    this.pts.push([p[0], p[1], p[2]]);
    const list = this.map.get(key);
    if (list) list.push(id); else this.map.set(key, [id]);
    return id;
  }
}

/** The most cells a kaleidoscope with a tight search looks through (see makeKaleidoscope, `tight`). */
export const CELLS_MOST = 120000;

/**
 * The kaleidoscope of a polygon.
 *   opts.centre   (normals, verts) -> the point of T to put at the origin (default: the middle of its vertices)
 *   opts.turn     radians: T is turned by this about the origin afterwards
 *   opts.tight    the search for cells keeps to what it needs (see `margin`); without it, to what it always kept to
 * -> K = { k, normals, verts, orders, refl: [the reflection in side i], centre: [0, 0, 1], diam, rho, margin, inradius,
 *          area, fold(p), cellsNear(centre, radius), cellOf(M) }
 *      rho      how far a point of T can be from T's middle (the origin): to its farthest corner
 *      margin   how far beyond a disc the search for the cells in it looks, and how much a caller adds to a disc
 *               about some point of a cell to be sure of the cell's middle. rho is enough for both (a cell lies
 *               within rho of its middle). The four orbifolds the page was made with keep T's diameter, which is
 *               more, so that nothing of them changes; for a large polygon the difference is ten thousand cells.
 */
export function makeKaleidoscope(poly, opts = {}) {
  const k = poly.normals.length;
  let normals = poly.normals.map((n) => unit(n)), verts = polygonVertices(normals);
  const c = opts.centre ? opts.centre(normals, verts) : middle(verts);
  const A = mul(rotation(opts.turn || 0), inv(boost(c)));
  normals = normals.map((n) => unit(apply(A, n)));
  verts = polygonVertices(normals);
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    if (form(verts[j], normals[i]) < -1e-9) throw new Error('kaleido: the polygon is not convex, or its sides are not in counter-clockwise order');
  }
  const refl = normals.map((n) => reflection(n));
  let diam = 0, rho = 0;
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) diam = Math.max(diam, dist(verts[i], verts[j]));
  for (let i = 0; i < k; i++) rho = Math.max(rho, dist([0, 0, 1], verts[i]));
  const tight = !!opts.tight, margin = tight ? rho : diam;
  // the largest disc in T: a few steps of climbing the smallest distance to a side, from the middle
  let best = middle(verts), inr = Math.min(...normals.map((n) => Math.asinh(form(best, n))));
  for (let it = 0, step = 0.25 * diam; it < 60; it++, step *= 0.8) {
    for (let a = 0; a < 8; a++) {
      const kx = toKlein(best), q = [kx[0] + step * 0.5 * Math.cos((a * PI) / 4), kx[1] + step * 0.5 * Math.sin((a * PI) / 4)];
      if (q[0] * q[0] + q[1] * q[1] >= 1) continue;
      const w = 1 / Math.sqrt(1 - q[0] * q[0] - q[1] * q[1]), p = [q[0] * w, q[1] * w, w];
      const r = Math.min(...normals.map((n) => Math.asinh(form(p, n))));
      if (r > inr) { inr = r; best = p; }
    }
  }
  const area = (k - 2) * PI - poly.orders.reduce((s, m) => s + PI / m, 0);

  /** The point u of T in the orbit of p, and the cell of p: p = M u. */
  function fold(p, eps = 1e-12) {
    let u = [p[0], p[1], p[2]], M = ident(), flip = 0;
    const word = [];
    for (let it = 0; it < 4000; it++) {
      let worst = -eps, side = -1;
      for (let i = 0; i < k; i++) { const s = form(u, normals[i]); if (s < worst) { worst = s; side = i; } }
      if (side < 0) return { u: onSheet(u), M, flip, word };
      u = apply(refl[side], u);
      M = mul(M, refl[side]);
      flip ^= 1;
      word.push(side);
    }
    throw new Error('kaleido.fold: no end (a point outside the plane?)');
  }

  /**
   * The cells whose middle lies within `radius` of `centre`, the cell of the identity first (when it is one of them),
   * nearest first after it. The search walks from cell to cell inside the disc, starting at T when T is in reach and
   * else at the cell that holds `centre` (so a cell's word is a word for it, not always a shortest one).
   */
  // (the last few searches are kept: the meshes of a tile's ladder all ask for the same disc)
  const kept = [];
  function cellsNear(centre, radius) {
    if (tight) {
      for (const k of kept) if (k.r === radius && k.c[0] === centre[0] && k.c[1] === centre[1] && k.c[2] === centre[2]) return k.out;
      const out = search(centre, radius);
      kept.push({ c: [centre[0], centre[1], centre[2]], r: radius, out });
      if (kept.length > 4) kept.shift();
      return out;
    }
    return search(centre, radius);
  }
  function search(centre, radius) {
    const index = new PointIndex(), cells = [], mid = [0, 0, 1];
    // (a tight search stops at CELLS_MOST: far out a cell can be found twice, each copy then finds its neighbours
    // again, and the search would not end. No cell the page makes comes near it: orbifolds.js, RHO_MOST)
    const most = tight ? CELLS_MOST : Infinity;
    const reach = radius + margin + 1e-9;
    let start = { M: ident(), flip: 0, word: [], mid: [0, 0, 1] };
    if (dist(mid, centre) > reach) { const f = fold(centre); start = { M: f.M, flip: f.flip, word: f.word, mid: onSheet(apply(f.M, mid)) }; }
    index.add(start.mid); cells.push(start);
    for (let h = 0; h < cells.length; h++) {
      const cell = cells[h];
      for (let i = 0; i < k; i++) {
        const M = mul(cell.M, refl[i]), m = onSheet(apply(M, mid));
        if (dist(m, centre) > reach) continue;
        if (index.find(m) >= 0) continue;
        index.add(m);
        cells.push({ M, flip: cell.flip ^ 1, word: cell.word.concat(i), mid: m });
        if (cells.length > most) throw new Error(`kaleido: more than ${most} cells within ${radius.toFixed(2)}: the polygon reaches too far for this search`);
      }
    }
    const out = cells.filter((c) => dist(c.mid, centre) <= radius + 1e-9);
    const first = out.findIndex((c) => c.word.length === 0);
    const rest = out.filter((c, i) => i !== first).sort((p, q) => dist(p.mid, centre) - dist(q.mid, centre));
    return first >= 0 ? [out[first], ...rest] : rest;
  }

  return { k, normals, verts, orders: poly.orders.slice(), refl, centre: [0, 0, 1], inCentre: best, inradius: inr, diam, rho, margin, tight, area, fold, cellsNear };
}
