// domain.js — a tile of a hyperbolic orbifold: the Dirichlet cell of a seed p under the group G,
//     D(p) = { x : dist(x, p) <= dist(x, g p) for every g in G }.
// Pure: no DOM.
//
// It is The Folding's tile (src/domain.js) in the hyperbolic plane: a convex geodesic polygon, every edge the bisector
// of p and one neighbour g p, and g is that edge's side pairing for free. In the Klein disc a bisector is a straight
// line, { k : h · k <= h_w } with h = g p − p on the hyperboloid, so the clipping is the Euclidean one.
//
//   buildDomain(O, seed) -> D = {
//     O, seed,                        the orbifold (orbifolds.js) and the seed [x, y, w]
//     poly,                           [[kx, ky], …] counter-clockwise, KLEIN coordinates
//     verts,                          the same vertices on the hyperboloid
//     edges,                          edges[i] runs verts[i] -> verts[i + 1]:
//                                       { g, cell, kind: 'mirror' | 'cut', partner, cls, halfTurn, normal, h }
//                                       g        the element with D ∩ g(D) = this edge
//                                       kind     'mirror' when g is a reflection, else 'cut' (one side of a zipper)
//                                       partner  the edge g⁻¹ carries this one onto (itself for a mirror, a half-turn)
//                                       cls      the zipper's number, shared by the two partners; −1 for a mirror
//                                       normal   the unit normal of the edge's geodesic, pointing INTO D
//                                       h        [hx, hy, hw]: D lies in hx kx + hy ky <= hw
//     classes,                        how many zippers
//     area,                           hyperbolic
//     contains(p, eps),               p on the hyperboloid
//     centre, radius,                 a disc of the plane that holds D: its middle on the hyperboloid, hyperbolic radius
//   }

import { form, onSheet, unit, apply, inv, det, matEquals, dist, toKlein, fromKlein, angleAt, classify } from './h2.js';

const MERGE = 1e-9;      // Klein distance under which two vertices are one

function clip(V, L, h, label, eps) {
  const n = V.length, outV = [], outL = [];
  const side = (v) => h[2] - h[0] * v[0] - h[1] * v[1];              // >= 0 inside
  for (let i = 0; i < n; i++) {
    const a = V[i], b = V[(i + 1) % n], sa = side(a), sb = side(b);
    if (sa >= -eps) {
      outV.push(a); outL.push(L[i]);
      if (sb < -eps) { const t = sa / (sa - sb); outV.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); outL.push(label); }
    } else if (sb >= -eps) {
      const t = sa / (sa - sb);
      outV.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); outL.push(L[i]);
    }
  }
  return [outV, outL];
}

function tidy(V, L) {
  // drop edges of no length: vertex j + 1 goes, and the edge that began there now begins at vertex j
  let changed = true;
  while (changed && V.length > 3) {
    changed = false;
    for (let j = 0; j < V.length; j++) {
      const a = V[j], b = V[(j + 1) % V.length];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < MERGE) {
        const k = (j + 1) % V.length;
        L[j] = L[k];
        V.splice(k, 1); L.splice(k, 1);
        changed = true;
        break;
      }
    }
  }
}

export function buildDomain(O, seed) {
  const K = O.K, p = onSheet(seed);
  if (!(O.clearance(p) > 1e-6)) throw new Error(`${O.id}: the seed lies on a mirror or a cone point of the group`);
  // The neighbours: every g p with g in G within `reach`. A neighbour farther than twice the tile's own reach from p
  // cannot cut it, so the tile is final once reach >= 2 max dist(p, vertex); start small and grow until then.
  // (A kaleidoscope that keeps its search tight, K.tight: the tile of a seed lies within twice the seed's distance to
  // the farthest point of its cell, so the neighbours that can cut it are within four times that; and a cell's middle
  // is as far from the seed's copy in it as the seed is from T's middle. For a seed on the middle that is no slack
  // at all. Without this a large cell's search ran to millions of cells.)
  const off = dist(p, [0, 0, 1]);
  let reach = K.tight ? 2.05 * Math.max(...K.verts.map((v) => dist(p, v))) : 2.1 * K.margin, V = null, L = null, near = null;
  const slack = K.tight ? off + 1e-9 : K.margin;
  for (let round = 0; round < 8; round++) {
    const cells = K.cellsNear(p, reach + slack).filter((c) => c.word.length > 0 && O.inG(c));
    near = [];
    for (const c of cells) {
      const q = onSheet(apply(c.M, p)), d = dist(p, q);
      if (d < 1e-7 || d > reach) continue;
      near.push({ cell: c, q, d });
    }
    near.sort((a, b) => a.d - b.d);
    V = [[-2, -2], [2, -2], [2, 2], [-2, 2]]; L = [-1, -1, -1, -1];
    for (let i = 0; i < near.length; i++) {
      const q = near[i].q, h = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      near[i].h = h;
      // scale-free tolerance: the bisector's own Klein distance
      const s = Math.hypot(h[0], h[1]) || 1;
      [V, L] = clip(V, L, [h[0] / s, h[1] / s, h[2] / s], i, 1e-11);
      if (V.length < 3) throw new Error(`${O.id}: the tile vanished while clipping`);
    }
    tidy(V, L);
    let far = Infinity;
    if (!L.some((l) => l < 0) && V.every((v) => v[0] * v[0] + v[1] * v[1] < 1)) {
      far = 0;
      for (const v of V) far = Math.max(far, dist(p, fromKlein(v[0], v[1])));
    }
    if (reach >= 2 * far + 1e-6) break;
    reach = Math.max(1.5 * reach, Number.isFinite(far) ? 2 * far + 1e-3 : 0);
  }
  if (L.some((l) => l < 0)) throw new Error(`${O.id}: the tile is not closed (too few neighbours)`);
  for (const v of V) if (v[0] * v[0] + v[1] * v[1] >= 1) throw new Error(`${O.id}: the tile reaches the rim`);
  const n = V.length, verts = V.map((v) => fromKlein(v[0], v[1]));
  const edges = L.map((l) => {
    const nb = near[l], g = nb.cell.M, h = nb.h, s = Math.hypot(h[0], h[1]) || 1;
    const normal = unit([p[0] - nb.q[0], p[1] - nb.q[1], p[2] - nb.q[2]]);
    const cls0 = classify(g);
    return { g, cell: nb.cell, kind: cls0.kind === 'reflection' ? 'mirror' : 'cut', motion: cls0, partner: -1, cls: -1,
      halfTurn: cls0.kind === 'rotation' && Math.abs(Math.abs(cls0.angle) - Math.PI) < 1e-7, normal, h: [h[0] / s, h[1] / s, h[2] / s], flip: det(g) < 0 };
  });
  let classes = 0;
  for (let i = 0; i < n; i++) {
    const e = edges[i];
    if (e.kind === 'mirror') { e.partner = i; continue; }
    if (e.partner >= 0) continue;
    const gi = inv(e.g);
    let j = -1;
    for (let k = 0; k < n; k++) if (matEquals(edges[k].g, gi, 1e-7)) { j = k; break; }
    if (j < 0) throw new Error(`${O.id}: an edge of the tile has no partner`);
    e.partner = j; edges[j].partner = i;
    e.cls = edges[j].cls = classes++;
  }
  const angles = [];
  for (let i = 0; i < n; i++) angles.push(angleAt(verts[(i + n - 1) % n], verts[i], verts[(i + 1) % n]));
  const area = (n - 2) * Math.PI - angles.reduce((s, a) => s + a, 0);
  // a disc that holds it: about the middle of its vertices
  const mid = onSheet(verts.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]));
  let radius = 0;
  for (const v of verts) radius = Math.max(radius, dist(mid, v));
  const contains = (x, eps = 0) => { for (const e of edges) if (form(x, e.normal) < -eps) return false; return true; };
  return { O, seed: p, poly: V, verts, edges, classes, angles, area, contains, centre: mid, radius };
}

/**
 * The marked points of the orbifold on the tile's boundary: the cone points (rotation centres of G) and the corner
 * points of its mirror rim. -> [{ p: [x, y, w], kind: 'cone' | 'corner', order, label, vertex (of T) }]
 */
export function tilePoints(D) {
  const O = D.O, K = O.K, out = [], seen = [];
  const cells = K.cellsNear(D.centre, D.radius + K.margin);
  for (const c of cells) {
    for (let i = 0; i < K.k; i++) {
      const f = O.features[i];
      if (!f) continue;
      const q = onSheet(apply(c.M, K.verts[i]));
      if (!D.contains(q, 1e-7)) continue;
      if (seen.some((s) => dist(s, q) < 1e-6)) continue;
      seen.push(q);
      out.push({ p: q, kind: f.kind, order: f.order, label: f.label, vertex: i });
    }
  }
  return out;
}

export { toKlein };
