// sphere-mesh.js — the static geometry of a pattern on the ball, built once per pattern for the graphics card
// (sphere-gl.js), in the coordinates of the pattern itself: a turn of the ball changes none of it, only the one matrix
// the card is given each frame. Pure: no canvas, no WebGL (test/sphere.test.js).
//
// It is made of exactly the points the pane's own canvas draws through (pattern.js draw(): gather(), print(), line(),
// closed()), so that the card's picture is the canvas's picture:
//   lines    a tile's edge, a mirror: the great-circle arc from a to b in stepsFor(a, b) pieces, each point
//            lerp(a, b, s / steps) (the chord's point, put back on the ball). Tile edges and mirrors are listed once
//            each (two tiles share every edge; the canvas strokes both, which is one stroke on the canvas). Each piece
//            is one record of 6 numbers: its ends a and b (x, y, z). Where a piece goes behind the ball the card does
//            what the canvas does (limbPiece() below, the same rule as the card's line shader): a tile's outline runs
//            on to the rim, and the canvas strokes the rim between (pattern.js closed()); a mirror stops at its last
//            point in front (line()).
//   glides   a glide's axis, for every tile, as the canvas strokes it: each tile's piece a subpath of its own, whose
//            dashes start afresh at its start and again after any run of points behind the ball. The dashes are cut
//            on the screen, as the canvas cuts them, once a frame (glideDashes() below): laid along the pattern
//            instead (by arc length, Fri 27 Nov 2026) they slid out of step with the canvas's, up to 1,377 pixels of a
//            5x pane apart (the picture judge, Sat 28 Nov 2026).
//   commas   the print: each comma's outline (motifs.js design()) as the canvas fills it (every point, or every
//            third or fifth one on a small tile, print()), cut into triangles once in the tile's own frame and
//            copied to every tile. The cut is made so that each triangle's plane lies close to the ball (a triangle
//            drawn by the orthographic projection is its plane's shadow, and a plane cutting deep into the ball turns
//            over near the limb): ears with the shortest cut first, in a chart where great circles are straight;
//            Delaunay flips judged on the ball itself; long edges inside a large comma split at points on the ball.
//
//   lineSet({ D, A, tiles })        -> { edges, edgesOn: [...], stars: [...], glides: [...] }   edges, edgesOn, stars:
//                                       Float32Arrays of 6-number pieces (edgesOn[k]: the tile edges on boundary k's
//                                       mirrors); glides[k]: a Float64Array of 7 numbers a tile (a, b, steps)
//   limbPiece(pa, pb, mode)          -> what of a piece (its ends in view coordinates) the canvas strokes: null, or
//                                       [ax, ay, bx, by] on the unit disc. mode 0: a tile's outline; 1: a mirror; 2: an
//                                       outline's pieces across the limb only (those under a mirror that hides the rest)
//   glideDashes(seg, i, V, R, on, off, put)   the dashes the canvas strokes for tile i's piece of a glide axis
//   commaSet({ des, tiles, b })      -> { pos: Float32Array (x, y, z), idx: Uint32Array, ends: [{ min, end }] }
//                                       ends: the shapes in order of the room they need (min px); draw idx[0, end)
//                                       of the last one whose min is at most the tile's room on the screen (commaCount)
//   printPoints(sh, b), triangulateOnSphere(pts), earClip(xy), flipToDelaunay(tri, xy, pts), refineOnSphere(pts, tri),
//   chartOf(pts), arcPoints(a, b), stepsOnSphere(a, b), lerpOnSphere(a, b, t), arcOnSphere(a, b), printSkip(count, b)   the pieces

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// as geom.js norm on the sphere (the same rounding, so that the points are the canvas's to the last bit)
const unit = (v) => { const l = Math.sqrt(Math.abs(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const applyM = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
/** The distance on the ball, through the chord (as geom.js dist). */
export const arcOnSphere = (a, b) => 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2));
/** How many pieces the pane's canvas draws an arc a -> b in (pattern.js stepsFor, on the sphere). */
export const stepsOnSphere = (a, b) => Math.max(2, Math.ceil(arcOnSphere(a, b) / 0.11));
/** The point a fraction t of the way from a to b, as the pane's canvas takes it (pattern.js lerp: the chord's point, normalised). */
export const lerpOnSphere = (a, b, t) => unit([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
/** Every how many points of a comma's outline the pane's canvas draws on a tile of bucket b (pattern.js print). */
export const printSkip = (count, b) => (b ? Math.min(2 * b + 1, Math.max(1, Math.floor(count / 8))) : 1);

/** The arc a -> b as the canvas draws it: its points, the ends included. */
export function arcPoints(a, b, steps = stepsOnSphere(a, b)) {
  const out = [a];
  for (let s = 1; s < steps; s++) out.push(lerpOnSphere(a, b, s / steps));
  out.push(b);
  return out;
}

/** Points of the ball within a hemisphere, in a chart where great circles are straight (the gnomonic chart about their middle); null if they are not. */
export function chartOf(pts) {
  let c = [0, 0, 0];
  for (const p of pts) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  c = unit(c);
  const e1 = unit(cross(c, Math.abs(c[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), e2 = cross(c, e1);
  const out = [];
  for (const p of pts) {
    const k = dot(p, c);
    if (!(k > 1e-6)) return null;
    out.push([dot(p, e1) / k, dot(p, e2) / k]);
  }
  return out;
}

/**
 * A simple polygon cut into triangles by clipping ears: a flat list of indices into xy, three to a triangle, every
 * triangle turning the same way as the polygon (counter-clockwise). Of the ears there are, the one with the shortest
 * cut goes first: a comma is a strip, and this cuts it across, into short triangles, not into slivers along it.
 * Points that lie on a line with their neighbours are dropped where no ear is left (they add no area). n points give
 * n - 2 triangles at most.
 */
export function earClip(xy) {
  const n = xy.length, out = [];
  if (n < 3) return out;
  let area2 = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const p = xy[i], q = xy[(i + 1) % n];
    area2 += p[0] * q[1] - q[0] * p[1];
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
  }
  const eps = 1e-13 * ((x1 - x0) ** 2 + (y1 - y0) ** 2 || 1);
  const X = new Float64Array(n), Y = new Float64Array(n);
  for (let i = 0; i < n; i++) { X[i] = xy[i][0]; Y[i] = xy[i][1]; }
  // the polygon as a ring, counter-clockwise: next and prev of each point still in it
  const nx = new Int32Array(n), pv = new Int32Array(n), ccw = area2 >= 0;
  for (let i = 0; i < n; i++) { nx[i] = ccw ? (i + 1) % n : (i + n - 1) % n; pv[i] = ccw ? (i + n - 1) % n : (i + 1) % n; }
  const cr = (a, b, c) => (X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a]);
  const same = (i, j) => X[i] === X[j] && Y[i] === Y[j];
  // is point j in the triangle a b c (counter-clockwise), its edges included?
  const inside = (j, a, b, c) => cr(a, b, j) >= -eps && cr(b, c, j) >= -eps && cr(c, a, j) >= -eps;
  // the length of the cut that would take the ear at b off (Infinity: it is no ear). Only the points still in the ring count.
  const alive = new Uint8Array(n).fill(1);
  let first = 0;
  const earAt = (b) => {
    const a = pv[b], c = nx[b];
    if (!(cr(a, b, c) > eps)) return Infinity;              // a reflex corner, or none at all: not an ear
    for (let j = nx[c]; j !== a; j = nx[j]) {
      if (same(j, a) || same(j, b) || same(j, c)) continue;
      if (inside(j, a, b, c)) return Infinity;
    }
    return (X[c] - X[a]) ** 2 + (Y[c] - Y[a]) ** 2;
  };
  // An ear stays an ear when another is cut off (the ring loses a point, and its triangle held none); a reflex corner
  // stays reflex. So after a cut only its two neighbours are looked at afresh, and a corner that was no ear only
  // because the point just cut was in its triangle.
  const cut = new Float64Array(n);
  for (let i = 0; i < n; i++) cut[i] = earAt(i);
  let m = n, guard = 0;
  while (m > 3 && guard++ < 4 * n) {
    let b = -1, shortest = Infinity;
    for (let j = first, k = 0; k < m; j = nx[j], k++) if (cut[j] < shortest) { shortest = cut[j]; b = j; }
    if (b < 0) {
      // no ear: a point in line with its neighbours goes (it adds no area); failing that, the most convex corner is cut
      let flat = -1, best = -1, bc = -Infinity;
      for (let j = first, k = 0; k < m; j = nx[j], k++) {
        const c0 = cr(pv[j], j, nx[j]);
        if (Math.abs(c0) <= eps && flat < 0) flat = j;
        if (c0 > bc) { bc = c0; best = j; }
      }
      b = flat >= 0 ? flat : best;
      if (flat < 0) out.push(pv[b], b, nx[b]);
    } else out.push(pv[b], b, nx[b]);
    const a = pv[b], c = nx[b];
    nx[a] = c; pv[c] = a; alive[b] = 0; m--;
    if (first === b) first = c;
    cut[a] = earAt(a); cut[c] = earAt(c);
    for (let j = nx[c], k = 0; k < m - 2; j = nx[j], k++) {
      if (cut[j] === Infinity && cr(pv[j], j, nx[j]) > eps && inside(b, pv[j], j, nx[j])) cut[j] = earAt(j);
    }
  }
  const a = first, b = nx[a], c = nx[b];
  if (m === 3 && cr(a, b, c) > eps) out.push(a, b, c);
  return out;
}

/**
 * Make a triangulation of points of the ball (earClip()'s, in the chart xy of the points pts) as good as it can be
 * without new points: an edge between two triangles is turned to join the other two corners wherever the far corner
 * is inside the circle through the near triangle's corners on the ball (the triangle's plane then has that corner on
 * its outer side) and the four corners make a convex quadrilateral in the chart. Then every triangle's plane is as
 * near as it can be to the ball's surface under it (the triangles are faces of the points' convex hull where the
 * outline lets them be), and a triangle turned nearly edge-on to the eye still faces it: drawn by the orthographic
 * projection of the ball, they make the outline the canvas fills, and not more, up to a pixel or two from the limb.
 * (A sliver along the comma, which a first-found ear clip made, is a plane that cuts deep into the ball: some 20 px
 * from the limb it was already turned over, and the comma bulged out past its outline.) Returns the flat index list.
 */
export function flipToDelaunay(tri, xy, pts) {
  const nt = Math.floor(tri.length / 3), T = new Int32Array(nt * 3);
  for (let i = 0; i < nt * 3; i++) T[i] = tri[i];
  const cr = (a, b, c) => (xy[b][0] - xy[a][0]) * (xy[c][1] - xy[a][1]) - (xy[b][1] - xy[a][1]) * (xy[c][0] - xy[a][0]);
  // is d inside the circle through a, b, c on the ball (a b c counter-clockwise seen from outside)?
  const inCircle = (a, b, c, d) => {
    const A = pts[a], B = pts[b], Cc = pts[c], Dd = pts[d];
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = Cc[0] - A[0], vy = Cc[1] - A[1], vz = Cc[2] - A[2];
    const nX = uy * vz - uz * vy, nY = uz * vx - ux * vz, nZ = ux * vy - uy * vx, ex = Dd[0] - A[0], ey = Dd[1] - A[1], ez = Dd[2] - A[2];
    return ex * nX + ey * nY + ez * nZ > 1e-12 * Math.hypot(nX, nY, nZ) * Math.hypot(ex, ey, ez);
  };
  let x0 = Infinity, x1 = -Infinity;
  for (const p of xy) { x0 = Math.min(x0, p[0], p[1]); x1 = Math.max(x1, p[0], p[1]); }
  const eps = 1e-13 * (x1 - x0) ** 2;
  // each directed edge u -> v belongs to one triangle: which, and at which of its corners it starts
  const K = 1048576, at = new Map();
  const put = (t) => { for (let e = 0; e < 3; e++) at.set(T[3 * t + e] * K + T[3 * t + (e + 1) % 3], t); };
  for (let t = 0; t < nt; t++) put(t);
  const stack = [];
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const u = T[3 * t + e], v = T[3 * t + (e + 1) % 3]; if (u < v) stack.push(u, v); }
  let guard = 0;
  while (stack.length && guard++ < 100000) {
    const v = stack.pop(), u = stack.pop();
    const t1 = at.get(u * K + v), t2 = at.get(v * K + u);
    if (t1 === undefined || t2 === undefined) continue;          // the outline, or an edge no longer there
    // t1 = (u, v, w1), t2 = (v, u, w2)
    let w1 = -1, w2 = -1;
    for (let e = 0; e < 3; e++) { const x = T[3 * t1 + e]; if (x !== u && x !== v) w1 = x; const y = T[3 * t2 + e]; if (y !== u && y !== v) w2 = y; }
    if (w1 < 0 || w2 < 0 || !inCircle(u, v, w1, w2)) continue;
    if (!(cr(u, w2, w1) > eps && cr(w2, v, w1) > eps)) continue;          // the quadrilateral is not convex: cannot be turned
    for (const t of [t1, t2]) for (let e = 0; e < 3; e++) at.delete(T[3 * t + e] * K + T[3 * t + (e + 1) % 3]);
    T[3 * t1] = u; T[3 * t1 + 1] = w2; T[3 * t1 + 2] = w1;
    T[3 * t2] = w2; T[3 * t2 + 1] = v; T[3 * t2 + 2] = w1;
    put(t1); put(t2);
    stack.push(u, w2, w2, v, v, w1, w1, u);
  }
  return Array.from(T);
}

/**
 * Split the long edges inside a triangulation of points of the ball (not its outline) at their middles on the ball,
 * until none is longer than maxLen (radians). A triangle's plane is a chord: the larger the triangle, the deeper it
 * lies under the ball. Where one crosses the limb, its part in front (z > 0) is seen through the ball's own surface:
 * a comma half a radian wide (the patterns with few tiles) showed a band of the comma a few pixels inside the rim
 * where the canvas draws none. A chord 0.12 radians long lies at most 0.0018 under the ball: 0.4 px on the desk's
 * ball (R 221 px). The outline's own pieces stay as they are, the straight lines the canvas fills between its points.
 * (Finer is not better: points on the ball close to the outline's chords can stand out past them in the projection;
 * at 0.06 they did, by up to 200 px^2 on a large screen, test/sphere.test.js.) Returns { pts, tri }.
 */
export function refineOnSphere(pts0, tri0, maxLen = 0.12) {
  const P = pts0.slice();
  let T = [];
  for (let i = 0; i + 2 < tri0.length; i += 3) T.push([tri0[i], tri0[i + 1], tri0[i + 2]]);
  const key = (u, v) => (u < v ? u * 1048576 + v : v * 1048576 + u);
  for (let round = 0; round < 16; round++) {
    const count = new Map();
    for (const t of T) for (let e = 0; e < 3; e++) { const k = key(t[e], t[(e + 1) % 3]); count.set(k, (count.get(k) || 0) + 1); }
    const mid = new Map();
    for (const [k, c] of count) {
      if (c !== 2) continue;                              // the outline (or a broken edge): never split
      const u = Math.floor(k / 1048576), v = k % 1048576;
      if (arcOnSphere(P[u], P[v]) > maxLen) { mid.set(k, P.length); P.push(unit([P[u][0] + P[v][0], P[u][1] + P[v][1], P[u][2] + P[v][2]])); }
    }
    if (!mid.size) break;
    const out = [];
    for (const [a, b, c] of T) {
      const ab = mid.get(key(a, b)), bc = mid.get(key(b, c)), ca = mid.get(key(c, a));
      const n = (ab !== undefined) + (bc !== undefined) + (ca !== undefined);
      if (n === 0) out.push([a, b, c]);
      else if (n === 3) out.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
      else if (n === 1) {
        if (ab !== undefined) out.push([a, ab, c], [ab, b, c]);
        else if (bc !== undefined) out.push([b, bc, a], [bc, c, a]);
        else out.push([c, ca, b], [ca, a, b]);
      } else {
        // two split: the corner between them is cut off, and the rest (a convex quadrilateral) halved
        if (ca === undefined) out.push([ab, b, bc], [a, ab, bc], [a, bc, c]);
        else if (ab === undefined) out.push([bc, c, ca], [b, bc, ca], [b, ca, a]);
        else out.push([ca, a, ab], [c, ca, ab], [c, ab, b]);
      }
    }
    T = out;
  }
  return { pts: P, tri: T.flat() };
}

/**
 * A comma's outline (points of the ball, within a hemisphere) in triangles: { pts (the outline's points, then those
 * added inside), tri (indices into pts, three to a triangle) }; null if it is not within a hemisphere.
 */
export function triangulateOnSphere(pts, maxLen = 0.12) {
  const xy = chartOf(pts);
  if (!xy) return null;
  const R = refineOnSphere(pts, flipToDelaunay(earClip(xy), xy, pts), maxLen);
  const xy2 = R.pts.length > pts.length ? chartOf(R.pts) : xy;
  return { pts: R.pts, tri: xy2 ? flipToDelaunay(R.tri, xy2, R.pts) : R.tri };
}

/** The pattern's lines: tile edges (once each), the mirrors of each boundary (once each), each glide's axis (every tile's: its two ends and its steps). */
export function lineSet({ D, A, tiles }) {
  const n = D.n;
  const starOf = new Array(n).fill(-1);
  A.stars.forEach((s, k) => s.edges.forEach((e) => { starOf[e] = k; }));
  const put = (out, pts) => {
    for (let j = 0; j + 1 < pts.length; j++) { const a = pts[j], b = pts[j + 1]; out.push(a[0], a[1], a[2], b[0], b[1], b[2]); }
  };
  // an edge met again (from the tile on its other side) is the same edge: the same two ends, either way round (filed by
  // its ends rounded; a pair that rounds apart is kept twice, which draws the same pixels)
  const keyOf = (p) => Math.round(p[0] * 1e6) + ',' + Math.round(p[1] * 1e6) + ',' + Math.round(p[2] * 1e6);
  const seenIn = (set, a, b) => {
    const ka = keyOf(a), kb = keyOf(b), k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
    if (set.has(k)) return true;
    set.add(k);
    return false;
  };
  // the tile edges that are no mirror, and those on each boundary's mirrors (drawn under the mirror's red, which hides them
  // when it is at full strength: sphere-gl.js leaves them out then)
  const edges = [], edgesOn = A.stars.map(() => []), stars = A.stars.map(() => []), glides = A.glides.map(() => []);
  const seenE = new Set(), seenS = A.stars.map(() => new Set());
  for (const t of tiles) {
    const P = D.verts.map((v) => applyM(t.M, v));
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n];
      if (!seenIn(seenE, a, b)) put(starOf[i] >= 0 ? edgesOn[starOf[i]] : edges, arcPoints(a, b));
      if (starOf[i] >= 0 && !seenIn(seenS[starOf[i]], a, b)) put(stars[starOf[i]], arcPoints(a, b));
    }
    A.glides.forEach((g, k) => {
      if (!g.seg) return;
      const a = applyM(t.M, g.seg[0]), b = applyM(t.M, g.seg[1]);
      glides[k].push(a[0], a[1], a[2], b[0], b[1], b[2], stepsOnSphere(a, b));
    });
  }
  const f32 = (a) => new Float32Array(a);
  return { edges: f32(edges), edgesOn: edgesOn.map(f32), stars: stars.map(f32), glides: glides.map((a) => new Float64Array(a)) };
}

/**
 * What of one piece of a line the pane's canvas strokes, the piece's ends pa and pb in view coordinates (z toward the
 * eye): null for nothing, else its two ends on the screen as points of the unit disc, [ax, ay, bx, by]. The card's line
 * shader (sphere-gl.js LINE_VS) does the same, in single precision.
 *   mode 0, a tile's outline (pattern.js closed()): a piece with both ends in front (z >= 0) is drawn; a piece with one
 *           end behind runs from the end in front to where its chord crosses the limb, put onto the rim (the canvas
 *           then strokes the rim itself: the card draws that as a ring); a piece behind is not drawn.
 *   mode 1, an open line, a mirror (line()): only a piece with both ends in front; the line stops at its last point in
 *           front, a little short of the rim (it was cut at the limb itself until Sat 28 Nov 2026, and ran red along
 *           the rim: 774 clusters in 90 of 168 cases in the picture judge's run).
 *   mode 2, an outline's pieces across the limb only: the tile edges under a mirror whose red hides them where both lie.
 */
export function limbPiece(pa, pb, mode) {
  const fa = pa[2] >= 0, fb = pb[2] >= 0;
  if (!fa && !fb) return null;
  if (fa && fb) return mode === 2 ? null : [pa[0], pa[1], pb[0], pb[1]];
  if (mode === 1) return null;
  const t = pa[2] / (pa[2] - pb[2]);
  let x = pa[0] + t * (pb[0] - pa[0]), y = pa[1] + t * (pb[1] - pa[1]);
  const l = Math.hypot(x, y) || 1;
  x /= l; y /= l;
  return fa ? [pa[0], pa[1], x, y] : [x, y, pb[0], pb[1]];
}

/**
 * The dashes the pane's canvas strokes for tile i's piece of a glide axis (lineSet's glides[k], 7 numbers a tile), seen
 * through the view V (3 x 3, rows) on a ball of radius R css px, with dashes `on` and gaps `off` css px long: as
 * pattern.js line() under setLineDash([on, off]). The piece's points are lerp(V a, V b, s / steps) of the ball; those in
 * front are joined straight on the screen; each run of them is a subpath of its own, and the dashes start afresh at the
 * start of each (the canvas's rule). Each dash, or each part of one between two of the points (a dash bends there with
 * a round join), goes to put(x0, y0, x1, y1), in css px from the ball's middle, y down. In double precision, as the
 * canvas decides which points are in front.
 */
export function glideDashes(seg, i, V, R, on, off, put) {
  const o = 7 * i, steps = seg[o + 6], per = on + off;
  const a0 = seg[o], a1 = seg[o + 1], a2 = seg[o + 2], b0 = seg[o + 3], b1 = seg[o + 4], b2 = seg[o + 5];
  const ax = V[0] * a0 + V[1] * a1 + V[2] * a2, ay = V[3] * a0 + V[4] * a1 + V[5] * a2, az = V[6] * a0 + V[7] * a1 + V[8] * a2;
  const bx = V[0] * b0 + V[1] * b1 + V[2] * b2, by = V[3] * b0 + V[4] * b1 + V[5] * b2, bz = V[6] * b0 + V[7] * b1 + V[8] * b2;
  let px = 0, py = 0, pv = false, acc = 0;
  for (let s = 0; s <= steps; s++) {
    let x, y, z;
    if (s === 0) { x = ax; y = ay; z = az; } else if (s === steps) { x = bx; y = by; z = bz; } else {
      // as pattern.js lerp(): the chord's point, put back on the ball (geom.js norm)
      const t = s / steps;
      x = ax + (bx - ax) * t; y = ay + (by - ay) * t; z = az + (bz - az) * t;
      const l = Math.sqrt(Math.abs(x * x + y * y + z * z)) || 1;
      x /= l; y /= l; z /= l;
    }
    const vis = z >= 0, sx = R * x, sy = -R * y;
    if (s > 0 && pv && vis) {
      const ex = sx - px, ey = sy - py, L = Math.hypot(ex, ey);
      if (L > 0) {
        for (let k = Math.floor(acc / per); k * per <= acc + L; k++) {
          const t0 = Math.max(acc, k * per), t1 = Math.min(acc + L, k * per + on);
          if (t1 - t0 > 1e-9) { const u0 = (t0 - acc) / L, u1 = (t1 - acc) / L; put(px + u0 * ex, py + u0 * ey, px + u1 * ex, py + u1 * ey); }
        }
      }
      acc += L;
    } else acc = 0;                       // a point behind the ball, or the first: what comes next in front starts a subpath
    px = sx; py = sy; pv = vis;
  }
}

/**
 * The points of a comma's outline the canvas draws through on a tile of bucket b (print(): every point, or every
 * skip-th). One that repeats the one before (a comma's tail ends in a point, where its two sides meet) adds nothing to
 * the outline and is left out.
 */
export function printPoints(sh, b) {
  const skip = printSkip(sh.pts.length, b), pts = [];
  const same = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) <= 1e-12;
  for (let i = 0; i < sh.pts.length; i += skip) if (!pts.length || !same(sh.pts[i], pts[pts.length - 1])) pts.push(sh.pts[i]);
  while (pts.length > 3 && same(pts[0], pts[pts.length - 1])) pts.pop();
  return pts;
}

/**
 * The print for the tiles of bucket b (the canvas thins a comma's outline on small tiles): its triangles, shape by
 * shape in the order of the room each needs, tile by tile within a shape. Throws if a comma is not within a hemisphere.
 */
export function commaSet({ des, tiles, b }) {
  const order = des.map((sh, i) => ({ sh, i })).filter((x) => x.sh.pts && x.sh.pts.length >= 3).sort((x, y) => x.sh.min - y.sh.min || x.i - y.i);
  const meshes = order.map(({ sh }) => {
    const mesh = triangulateOnSphere(printPoints(sh, b));
    if (!mesh) throw new Error('commaSet: a comma wider than a hemisphere');
    return { ...mesh, min: sh.min };
  });
  const nv = meshes.reduce((s, m) => s + m.pts.length, 0) * tiles.length, ni = meshes.reduce((s, m) => s + m.tri.length, 0) * tiles.length;
  const pos = new Float32Array(3 * nv), idx = new Uint32Array(ni), ends = [];
  let v = 0, i = 0;
  for (const { pts, tri, min } of meshes) {
    for (const t of tiles) {
      const M = t.M, base = v;
      for (const p of pts) {
        pos[3 * v] = M[0] * p[0] + M[1] * p[1] + M[2] * p[2];
        pos[3 * v + 1] = M[3] * p[0] + M[4] * p[1] + M[5] * p[2];
        pos[3 * v + 2] = M[6] * p[0] + M[7] * p[1] + M[8] * p[2];
        v++;
      }
      for (const j of tri) idx[i++] = base + j;
    }
    ends.push({ min, end: i });
  }
  return { pos, idx, ends };
}

/** How many of commaSet's indices to draw on a tile with this much room on the screen (px), as print() is called in gather(). */
export function commaCount(ends, px) {
  if (!(px >= 1.2)) return 0;
  let n = 0;
  for (const e of ends) if (px >= e.min) n = e.end;
  return n;
}
