// mesh.js — a triangle mesh of a hyperbolic tile, cut along the kaleidoscope's mirrors into the rigid pieces of its
// fold. Pure: no DOM. It is The Folding's src/mesh.js in the hyperbolic plane.
//
// The pieces are the cells of the kaleidoscope that meet the tile, each cut down to the tile: in the Klein disc a
// cell and the tile are convex polygons with straight sides, so a piece is convex, and all clipping is the Euclidean
// one. T has ONE fine triangulation, graded toward its sides (the puffed pillow has a square-root profile at a glued
// side); every cell is that triangulation carried there by the cell's element, so pieces match along a crease vertex
// for vertex, and copies of the tile match along a zipper.
//
//   buildMesh(O, D, { density }) -> M = {
//     n, X: Float64Array(3n)       the vertices on the hyperboloid (the flat tile)
//     U: Float64Array(3n)          each vertex in T's own frame: U = (its piece's element)⁻¹ X
//     uv: Float32Array(2n)         the vertices in the Poincaré disc: the paper's coordinates the print is read at
//     piece: Uint16Array(n)        a piece that holds the vertex
//     tri: Uint32Array(3m)         counter-clockwise in the flat tile (seen from +z)
//     pieces: [{ index, cell, M, Minv, flip, poly, parent, depth, hinge }]
//                                   hinge: null for the root, else the unit normal [x, y, w] of the crease's geodesic,
//                                   pointing INTO this piece (away from its parent)
//     root,                        the piece that stays where it is: the cell that holds the seed
//     boundary: [{ edge, kind, cls, X: Float64Array(3k), piece: Uint16Array(k) }]   the tile's outline edge by edge
//     creases: [{ a, b, X: Float64Array(3k) }]    the hinge segments inside the tile (a the parent's piece, b the child's)
//     pieceOf(x)                   a piece holding the point x of the tile (hyperboloid)
//   }

import { form, onSheet, apply, inv, fromKlein, toKlein, toDisc, dist } from './h2.js';
import { PointIndex } from './kaleido.js';

/** The fine triangulation of T, in T's frame: { P: [[kx, ky], …] Klein points, tri: [[i, j, k], …] counter-clockwise }. */
const fineCache = new WeakMap();
export function fineCell(K, density) {
  let per = fineCache.get(K);
  if (!per) { per = new Map(); fineCache.set(K, per); }
  if (per.has(density)) return per.get(density);
  const N = Math.max(1, Math.round(density)), V = K.verts.map((v) => toKlein(v)), P = [], tri = [];
  if (K.k === 3) {
    const id = (i, j) => (i * (2 * N + 3 - i)) / 2 + j;          // i + j <= N
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N - i; j++) {
      const k = N - i - j;
      let a = (i / N) ** 2, b = (j / N) ** 2, c = (k / N) ** 2;
      const s = a + b + c; a /= s; b /= s; c /= s;
      P.push([a * V[0][0] + b * V[1][0] + c * V[2][0], a * V[0][1] + b * V[1][1] + c * V[2][1]]);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) {
      tri.push([id(i, j), id(i + 1, j), id(i, j + 1)]);
      if (i + j < N - 1) tri.push([id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
    }
  } else if (K.k === 4) {
    const g = (i) => (1 - Math.cos((Math.PI * i) / N)) / 2, id = (i, j) => i * (N + 1) + j;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const a = g(i), b = g(j);
      P.push([(1 - a) * (1 - b) * V[0][0] + a * (1 - b) * V[1][0] + a * b * V[2][0] + (1 - a) * b * V[3][0],
        (1 - a) * (1 - b) * V[0][1] + a * (1 - b) * V[1][1] + a * b * V[2][1] + (1 - a) * b * V[3][1]]);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      // the diagonal that runs toward the nearer corner of T: the mesh keeps T's symmetry
      if ((i < N / 2) === (j < N / 2)) { tri.push([id(i, j), id(i + 1, j), id(i + 1, j + 1)]); tri.push([id(i, j), id(i + 1, j + 1), id(i, j + 1)]); }
      else { tri.push([id(i, j), id(i + 1, j), id(i, j + 1)]); tri.push([id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]); }
    }
  } else {
    // Five corners or more: a fan about the middle of T's largest disc. Ring j of the N has j steps along each side;
    // the rings crowd toward the sides (where the puffed sheet has its square-root profile) and the steps toward the
    // corners. A side's points are the same from either end, so a cell and its mirror image match along it.
    const k = K.k, c = toKlein(K.inCentre);
    const out = (j) => 1 - (1 - j / N) ** 2, along = (x) => (1 - Math.cos(Math.PI * x)) / 2;
    const id = (j, i, m) => (j === 0 ? 0 : 1 + (k * j * (j - 1)) / 2 + ((i * j + m) % (k * j)));
    P.push([c[0], c[1]]);
    for (let j = 1; j <= N; j++) for (let i = 0; i < k; i++) for (let m = 0; m < j; m++) {
      const s = along(m / j), a = V[i], b = V[(i + 1) % k], r = out(j);
      P.push([c[0] + r * (a[0] + s * (b[0] - a[0]) - c[0]), c[1] + r * (a[1] + s * (b[1] - a[1]) - c[1])]);
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < k; i++) for (let m = 0; m <= j; m++) {
      tri.push([id(j, i, m), id(j + 1, i, m), id(j + 1, i, m + 1)]);
      if (m < j) tri.push([id(j, i, m), id(j + 1, i, m + 1), id(j, i, m + 1)]);
    }
  }
  // make every triangle counter-clockwise
  for (const t of tri) {
    const a = P[t[0]], b = P[t[1]], c = P[t[2]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) { const x = t[1]; t[1] = t[2]; t[2] = x; }
  }
  const out = { P, tri, H: P.map((p) => fromKlein(p[0], p[1])) };
  per.set(density, out);
  return out;
}

// a convex polygon [[x, y], …] cut by the half-plane h0 x + h1 y <= h2
function cut(poly, h, eps = 1e-12) {
  const out = [], n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], sa = h[2] - h[0] * a[0] - h[1] * a[1], sb = h[2] - h[0] * b[0] - h[1] * b[1];
    if (sa >= -eps) {
      out.push(a);
      if (sb < -eps) { const t = sa / (sa - sb); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
    } else if (sb >= -eps) { const t = sa / (sa - sb); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
  }
  return out;
}
const area2 = (poly) => { let s = 0; for (let i = 0, n = poly.length; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; s += a[0] * b[1] - a[1] * b[0]; } return s; };
/** The half-plane of the Klein disc on the positive side of the geodesic with normal n: −n0 x − n1 y <= −n2. */
const halfOf = (n) => { const s = Math.hypot(n[0], n[1]) || 1; return [-n[0] / s, -n[1] / s, -n[2] / s]; };

/** The stretch [t0, t1] of the Klein segment a -> b inside the convex region given by half-planes, or null. */
function inside(a, b, halves, eps = 1e-12) {
  let t0 = 0, t1 = 1;
  for (const h of halves) {
    const sa = h[2] - h[0] * a[0] - h[1] * a[1], sb = h[2] - h[0] * b[0] - h[1] * b[1];
    if (sa < -eps && sb < -eps) return null;
    if (sa >= -eps && sb >= -eps) continue;
    const t = sa / (sa - sb);
    if (sa < -eps) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
    if (t0 >= t1) return null;
  }
  return [t0, t1];
}

export function buildMesh(O, D, opts = {}) {
  const K = O.K, density = opts.density || 22, fine = fineCell(K, density);
  const tileHalves = D.edges.map((e) => halfOf(e.normal));
  // ---- the pieces --------------------------------------------------------------------------------------------------
  const cells = K.cellsNear(D.centre, D.radius + K.margin), pieces = [], index = new PointIndex();
  const byMid = new Map();
  for (const c of cells) {
    const normals = K.normals.map((n) => apply(c.M, n)), halves = normals.map(halfOf);
    let poly = D.poly.map((p) => [p[0], p[1]]);
    for (const h of halves) { poly = cut(poly, h, 1e-11); if (poly.length < 3) break; }
    if (poly.length < 3 || area2(poly) < 1e-10) continue;
    const id = pieces.length;
    pieces.push({ index: id, cell: c, M: c.M, Minv: inv(c.M), flip: c.flip, normals, halves, poly, parent: -1, depth: -1, hinge: null, hingeSide: -1, area2: area2(poly) });
    byMid.set(index.add(c.mid), id);
  }
  const pieceAt = (mid) => { const i = index.find(mid); return i >= 0 && byMid.has(i) ? byMid.get(i) : -1; };
  // adjacency across the kaleidoscope's lines, where the two cells share a stretch inside the tile
  const adj = pieces.map(() => []), creases = [];
  for (const pc of pieces) {
    for (let i = 0; i < K.k; i++) {
      const nb = pieceAt(onSheet(apply(pc.M, apply(K.refl[i], [0, 0, 1]))));
      if (nb < 0 || nb <= pc.index) continue;
      const a = toKlein(apply(pc.M, K.verts[i])), b = toKlein(apply(pc.M, K.verts[(i + 1) % K.k]));
      const st = inside(a, b, tileHalves, 1e-11);
      if (!st || (st[1] - st[0]) * Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue;
      const seg = [[a[0] + st[0] * (b[0] - a[0]), a[1] + st[0] * (b[1] - a[1])], [a[0] + st[1] * (b[0] - a[0]), a[1] + st[1] * (b[1] - a[1])]];
      adj[pc.index].push({ to: nb, normal: pc.normals[i], seg }); adj[nb].push({ to: pc.index, normal: pc.normals[i].map((x) => -x), seg });
    }
  }
  // the root: the cell that holds the seed
  const seedCell = K.fold(D.seed);
  let root = pieceAt(onSheet(apply(seedCell.M, [0, 0, 1])));
  if (root < 0) root = 0;
  pieces[root].depth = 0;
  for (let q = [root], h = 0; h < q.length; h++) {
    const a = q[h];
    for (const e of adj[a]) {
      const c = pieces[e.to];
      if (c.depth >= 0) continue;
      c.depth = pieces[a].depth + 1; c.parent = a;
      // the normal pointing INTO the child: adj's normal points into the piece the entry belongs to (a), so turn it
      c.hinge = e.normal.map((x) => -x);
      c.seg = e.seg;
      q.push(e.to);
    }
  }
  for (const pc of pieces) if (pc.depth < 0) throw new Error(`${O.id}: a piece of the tile is not hinged to the rest`);
  for (const pc of pieces) {
    if (pc.parent < 0) continue;
    const m = 14, X = new Float64Array(3 * m), [a, b] = pc.seg;
    for (let i = 0; i < m; i++) { const t = i / (m - 1), p = fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])); X[3 * i] = p[0]; X[3 * i + 1] = p[1]; X[3 * i + 2] = p[2]; }
    creases.push({ a: pc.parent, b: pc.index, X });
  }
  // ---- the triangles -------------------------------------------------------------------------------------------------
  const weld = new Map(), VX = [], VP = [], T = [];
  const vertex = (kx, ky, piece) => {
    const key = Math.round(kx * 1e9) + ',' + Math.round(ky * 1e9);
    let id = weld.get(key);
    if (id === undefined) { id = VX.length; weld.set(key, id); VX.push([kx, ky]); VP.push(piece); }
    return id;
  };
  for (const pc of pieces) {
    const W = fine.H.map((u) => toKlein(apply(pc.M, u)));
    for (const t of fine.tri) {
      let a = W[t[0]], b = W[t[1]], c = W[t[2]];
      if (pc.flip) { const x = b; b = c; c = x; }               // a reflected cell: keep the triangle counter-clockwise
      let allIn = true, out = false;
      for (const h of tileHalves) {
        const sa = h[2] - h[0] * a[0] - h[1] * a[1], sb = h[2] - h[0] * b[0] - h[1] * b[1], sc = h[2] - h[0] * c[0] - h[1] * c[1];
        if (sa < -1e-12 && sb < -1e-12 && sc < -1e-12) { out = true; break; }
        if (sa < -1e-12 || sb < -1e-12 || sc < -1e-12) allIn = false;
      }
      if (out) continue;
      if (allIn) { T.push(vertex(a[0], a[1], pc.index), vertex(b[0], b[1], pc.index), vertex(c[0], c[1], pc.index)); continue; }
      let poly = [a, b, c];
      for (const h of tileHalves) { poly = cut(poly, h, 1e-12); if (poly.length < 3) break; }
      if (poly.length < 3 || area2(poly) < 1e-16) continue;
      const ids = poly.map((p) => vertex(p[0], p[1], pc.index));
      for (let i = 1; i + 1 < ids.length; i++) if (ids[0] !== ids[i] && ids[i] !== ids[i + 1] && ids[0] !== ids[i + 1]) T.push(ids[0], ids[i], ids[i + 1]);
    }
  }
  const n = VX.length, X = new Float64Array(3 * n), U = new Float64Array(3 * n), uv = new Float32Array(2 * n), piece = new Uint16Array(n);
  for (let v = 0; v < n; v++) {
    const p = fromKlein(VX[v][0], VX[v][1]), u = apply(pieces[VP[v]].Minv, p), d = toDisc(p);
    X[3 * v] = p[0]; X[3 * v + 1] = p[1]; X[3 * v + 2] = p[2];
    U[3 * v] = u[0]; U[3 * v + 1] = u[1]; U[3 * v + 2] = u[2];
    uv[2 * v] = d[0]; uv[2 * v + 1] = d[1];
    piece[v] = VP[v];
  }
  // ---- the outline, edge by edge, each stretch with the piece it runs along --------------------------------------------
  const step = opts.edgeStep || 0.02, boundary = [];
  for (let i = 0; i < D.edges.length; i++) {
    const a = D.poly[i], b = D.poly[(i + 1) % D.poly.length], e = D.edges[i], parts = [];
    for (const pc of pieces) {
      const st = inside(a, b, pc.halves, 1e-11);
      if (st && st[1] - st[0] > 1e-9) parts.push({ piece: pc.index, t0: st[0], t1: st[1] });
    }
    parts.sort((p, q) => p.t0 - q.t0);
    // (stretches of two cells along a kaleidoscope line overlap when the edge lies ON that line: keep the first)
    const kept = [];
    let at = 0;
    for (const p of parts) { if (p.t1 <= at + 1e-9) continue; kept.push({ piece: p.piece, t0: Math.max(p.t0, at), t1: p.t1 }); at = p.t1; }
    const xs = [], ps = [];
    const len = dist(D.verts[i], D.verts[(i + 1) % D.verts.length]);
    for (const p of kept) {
      const m = Math.max(2, Math.ceil(((p.t1 - p.t0) * len) / step) + 1);
      for (let j = 0; j < m; j++) {
        const t = p.t0 + ((p.t1 - p.t0) * j) / (m - 1), q = fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]));
        xs.push(q[0], q[1], q[2]); ps.push(p.piece);
      }
    }
    boundary.push({ edge: i, kind: e.kind, cls: e.cls, X: Float64Array.from(xs), piece: Uint16Array.from(ps) });
  }
  const pieceOf = (x) => {
    let best = root, worst = -Infinity;
    for (const pc of pieces) {
      let m = Infinity;
      for (const nn of pc.normals) m = Math.min(m, form(x, nn));
      if (m > worst) { worst = m; best = pc.index; }
    }
    return best;
  };
  return { O, D, n, X, U, uv, piece, tri: Uint32Array.from(T), pieces, root, boundary, creases, pieceOf, density };
}
