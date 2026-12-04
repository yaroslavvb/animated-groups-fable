// lib.mjs — crossing analysis of a PQRS Weaves scene (audit; reads the page's own modules from ./copy, unchanged).
//
// A scene (weave-math.mjs buildWeaveScene) is a list of ribbons { family, familyKind, layerIndex, widthScale,
// closed, pts (world points), zs (a height per point) }. The renderer paints by z (layered: by layerIndex, which is
// monotone in z; z-sorted: quads by their mean z), so "who is on top at a crossing" is "who has the larger z there".
// (copy in orbifold-weaves-in-depth/research: the PQRS engine is the repo's docs/pqrs-weaves, four folders up; was ./copy/pqrs-weaves, the same files)
import { GH, GE, hypToDisc } from '../../../../docs/pqrs-weaves/pqrs-engine.mjs';

export const to2 = (kind, p) => (kind === 'H' ? hypToDisc(p) : [p[0], p[1]]);

function segInt(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-14) return null;
  const qx = c[0] - a[0], qy = c[1] - a[1];
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
  // (closed, with a little slack: the page puts a sample point of BOTH ribbons exactly on a crossing; doubles are dropped below)
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return { t, u, x: a[0] + t * rx, y: a[1] + t * ry, cross: den };
}

/** The ribbons that come within `lim` of the middle, with their 2D points and a descriptor to know them again by. */
export function prep(scene, lim) {
  const kind = scene.kind, out = [];
  for (const r of scene.ribbons) {
    if (r.familyKind === 'skeleton' || (r.widthScale ?? 1) <= 0.02 || !r.pts || r.pts.length < 2) continue;
    const p2 = r.pts.map((p) => to2(kind, p));
    let best = Infinity, bi = 0;
    for (let i = 0; i < p2.length; i++) { const d = p2[i][0] ** 2 + p2[i][1] ** 2; if (d < best) { best = d; bi = i; } }
    // the nearest point of the polyline to the middle (on the two segments next to the nearest vertex)
    let foot = p2[bi], fd = best, dir = null;
    for (const [i, j] of [[bi - 1, bi], [bi, bi + 1]]) {
      if (i < 0 || j >= p2.length) continue;
      const a = p2[i], b = p2[j], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      if (l2 < 1e-18) continue;
      const t = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / l2));
      const f = [a[0] + t * dx, a[1] + t * dy], d = f[0] ** 2 + f[1] ** 2;
      if (!dir) dir = Math.atan2(dy, dx);
      if (d < fd) { fd = d; foot = f; dir = Math.atan2(dy, dx); }
    }
    if (Math.sqrt(fd) > lim) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of p2) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    const ang = ((dir % Math.PI) + Math.PI) % Math.PI;
    const desc = r.closed && r.centerPt ? [...to2(kind, r.centerPt), 0] : [foot[0], foot[1], ang];
    out.push({ r, p2, box: [minX, maxX, minY, maxY], desc, idx: out.length });
  }
  return out;
}

/** Every crossing of two ribbons within `lim` of the middle. */
export function crossings(scene, lim) {
  const kind = scene.kind, G = kind === 'H' ? GH : GE, R = prep(scene, lim), lim2 = lim * lim, X = [];
  for (let i = 0; i < R.length; i++) {
    const A = R[i], a2 = A.p2;
    for (let j = i + 1; j < R.length; j++) {
      const B = R[j], b2 = B.p2;
      if (A.box[1] < B.box[0] || B.box[1] < A.box[0] || A.box[3] < B.box[2] || B.box[3] < A.box[2]) continue;
      for (let a = 0; a < a2.length - 1; a++) {
        const p0 = a2[a], p1 = a2[a + 1];
        if (p0[0] ** 2 + p0[1] ** 2 > lim2 * 1.5 && p1[0] ** 2 + p1[1] ** 2 > lim2 * 1.5) continue;
        const aminx = Math.min(p0[0], p1[0]), amaxx = Math.max(p0[0], p1[0]), aminy = Math.min(p0[1], p1[1]), amaxy = Math.max(p0[1], p1[1]);
        if (amaxx < B.box[0] || aminx > B.box[1] || amaxy < B.box[2] || aminy > B.box[3]) continue;
        for (let b = 0; b < b2.length - 1; b++) {
          const q0 = b2[b], q1 = b2[b + 1];
          if (Math.max(q0[0], q1[0]) < aminx || Math.min(q0[0], q1[0]) > amaxx || Math.max(q0[1], q1[1]) < aminy || Math.min(q0[1], q1[1]) > amaxy) continue;
          const h = segInt(p0, p1, q0, q1);
          if (!h || h.x * h.x + h.y * h.y > lim2) continue;
          let dup = false;
          for (let n = X.length - 1; n >= 0 && X[n].i === i && X[n].j === j; n--) if (Math.hypot(X[n].x - h.x, X[n].y - h.y) < 1e-7) { dup = true; break; }
          if (dup) continue;
          const zA = A.r.zs[a] + h.t * (A.r.zs[a + 1] - A.r.zs[a]);
          const zB = B.r.zs[b] + h.u * (B.r.zs[b + 1] - B.r.zs[b]);
          const wa = A.r.pts[a], wb = A.r.pts[a + 1];
          const w = G.norm([wa[0] + h.t * (wb[0] - wa[0]), wa[1] + h.t * (wb[1] - wa[1]), wa[2] + h.t * (wb[2] - wa[2])]);
          X.push({ i, j, x: h.x, y: h.y, w, zA, zB, dz: zA - zB, sA: a + h.t, sB: b + h.u, cross: h.cross });
        }
      }
    }
  }
  return { R, X, G, kind };
}

/** Along each ribbon, its crossings in order with +1 (it is on top) or -1: how many neighbours agree, how many differ. */
export function alternation(R, X, filter = null) {
  const per = R.map(() => []);
  for (const c of X) {
    if (filter && !filter(R[c.i].r, R[c.j].r)) continue;
    per[c.i].push({ s: c.sA, o: Math.sign(c.dz), w: c.w });
    per[c.j].push({ s: c.sB, o: -Math.sign(c.dz), w: c.w });
  }
  let same = 0, diff = 0;
  for (const L of per) {
    L.sort((a, b) => a.s - b.s);
    for (let k = 1; k < L.length; k++) { if (L[k].o === L[k - 1].o) same++; else diff++; }
  }
  return { same, diff, per };
}

/** Triples of ribbons that cross pairwise once each within the disc: cyclic (a>b>c>a) or acyclic, and their sizes. */
export function triangles(R, X, G) {
  const pair = new Map(), multi = new Set();
  for (const c of X) { const k = c.i * 100000 + c.j; if (pair.has(k)) multi.add(k); else pair.set(k, c); }
  for (const k of multi) pair.delete(k);
  const nb = R.map(() => []);
  for (const [k, c] of pair) { nb[c.i].push(c.j); }
  let cyc = 0, acyc = 0, minSize = Infinity, minCyc = Infinity, minAcyc = Infinity, minCycDz = null;
  const top = (a, b) => { const c = pair.get(a * 100000 + b); return c.dz > 0 ? a : b; };
  for (let a = 0; a < R.length; a++) {
    for (const b of nb[a]) {
      for (const c of nb[b]) {
        const kac = a * 100000 + c;
        if (!pair.has(kac)) continue;
        const cab = pair.get(a * 100000 + b), cbc = pair.get(b * 100000 + c), cac = pair.get(kac);
        const size = Math.max(G.dist(cab.w, cbc.w), G.dist(cbc.w, cac.w), G.dist(cab.w, cac.w));
        const t1 = top(a, b), t2 = top(b, c), t3 = top(a, c);
        // cyclic: a>b, b>c, c>a  or  b>a, c>b, a>c
        const isCyc = (t1 === a && t2 === b && t3 === c) || (t1 === b && t2 === c && t3 === a);
        if (isCyc) { cyc++; if (size < minCyc) { minCyc = size; minCycDz = Math.min(Math.abs(cab.dz), Math.abs(cbc.dz), Math.abs(cac.dz)); } } else { acyc++; if (size < minAcyc) minAcyc = size; }
        if (size < minSize) minSize = size;
      }
    }
  }
  return { cyc, acyc, minSize, minCyc, minAcyc, minCycDz };
}

/** Is the top ribbon at every crossing the one the rule names? rule(rA, rB, c) -> +1 (A on top), -1, or 0 (no claim). */
export function ruleCheck(R, X, rule) {
  let ok = 0, bad = 0, none = 0;
  const badList = [];
  for (const c of X) {
    const want = rule(R[c.i].r, R[c.j].r, c);
    if (want === 0) { none++; continue; }
    if (Math.sign(c.dz) === want) ok++; else { bad++; if (badList.length < 5) badList.push({ a: R[c.i].r.id, b: R[c.j].r.id, dz: c.dz, x: c.x, y: c.y }); }
  }
  return { ok, bad, none, badList };
}

/** Match the ribbons of one scene to those of the next by family and nearest descriptor. Returns map idxA -> idxB. */
export function match(RA, RB, tol = 0.06) {
  const m = new Map();
  for (const a of RA) {
    let best = Infinity, second = Infinity, bj = -1;
    for (const b of RB) {
      if (b.r.family !== a.r.family || b.r.familyKind !== a.r.familyKind) continue;
      let da = Math.abs(a.desc[2] - b.desc[2]); if (da > Math.PI / 2) da = Math.PI - da;
      const d = Math.hypot(a.desc[0] - b.desc[0], a.desc[1] - b.desc[1]) + 0.3 * da;
      if (d < best) { second = best; best = d; bj = b.idx; } else if (d < second) second = d;
    }
    if (bj >= 0 && best < tol && second > 2.5 * best) m.set(a.idx, bj);
  }
  return m;
}

/** Crossings whose order differs between two matched scenes: pairs (a,b) with one crossing in both and another top. */
export function flips(A, B, tol) {
  const m = match(A.R, B.R, tol);
  const sign = (S) => { const P = new Map(); for (const c of S.X) { const k = c.i * 100000 + c.j; const v = P.get(k) || []; v.push(Math.sign(c.dz)); P.set(k, v); } return P; };
  const PA = sign(A), PB = sign(B);
  let compared = 0, flipped = 0;
  const list = [];
  for (const [k, va] of PA) {
    const i = Math.floor(k / 100000), j = k % 100000, i2 = m.get(i), j2 = m.get(j);
    if (i2 === undefined || j2 === undefined) continue;
    const lo = Math.min(i2, j2), hi = Math.max(i2, j2), vb0 = PB.get(lo * 100000 + hi);
    if (!vb0 || vb0.length !== va.length) continue;
    const vb = i2 < j2 ? vb0 : vb0.map((s) => -s);
    const sa = va.slice().sort().join(), sb = vb.slice().sort().join();
    compared++;
    if (sa !== sb) { flipped++; if (list.length < 6) list.push({ a: A.R[i].r.id, b: A.R[j].r.id, a2: B.R[i2].r.id, b2: B.R[j2].r.id, was: sa, now: sb, layers: [A.R[i].r.layerIndex, A.R[j].r.layerIndex, B.R[i2].r.layerIndex, B.R[j2].r.layerIndex], widths: [A.R[i].r.widthScale, A.R[j].r.widthScale] }); }
  }
  return { matched: m.size, of: A.R.length, compared, flipped, list };
}

/** Three ribbons through one point: crossings of three different ribbons within `eps` of one another. */
export function triplePoints(R, X, G, eps = 2e-3) {
  const cell = new Map(), key = (x, y) => `${Math.round(x / 0.01)},${Math.round(y / 0.01)}`;
  X.forEach((c, n) => { const k = key(c.x, c.y); (cell.get(k) || cell.set(k, []).get(k)).push(n); });
  const seen = new Set();
  let count = 0;
  for (const c of X) {
    const gx = Math.round(c.x / 0.01), gy = Math.round(c.y / 0.01), ids = new Set([c.i, c.j]);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const n of cell.get(`${gx + dx},${gy + dy}`) || []) { const d = X[n]; if (G.dist(c.w, d.w) < eps) { ids.add(d.i); ids.add(d.j); } }
    }
    if (ids.size >= 3) { const k = [...ids].sort((a, b) => a - b).join('-'); if (!seen.has(k)) { seen.add(k); count++; } }
  }
  return count;
}
