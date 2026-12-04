// poly3d.js — Exact 3D spherical polyhedron & polar-dual Catalan solid builder for S^2.

import { applyMat3, crossS, dotS, mulMat3, normVec, reflectPoint, weightsToPoint } from './geom.js';

const groupCache = new Map();

function matKey(M) {
  return M.map((x) => Math.round(x * 1e4)).join(',');
}

function sameMat(A, B, tol = 1e-4) {
  for (let i = 0; i < 9; i++) if (Math.abs(A[i] - B[i]) > tol) return false;
  return true;
}

/**
 * Generate the finite spherical Coxeter group for tri (*pqr on S^2) via BFS.
 * Returns [{ M, parity }] where parity is 0 (even/rotation) or 1 (odd/reflection).
 */
export function buildSphericalGroup(tri) {
  if (tri.geom !== 'S') return null;
  const cacheKey = tri.orders.join(',');
  if (groupCache.has(cacheKey)) return groupCache.get(cacheKey);

  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const list = [{ M: I, parity: 0 }];
  const buckets = new Map();
  buckets.set(matKey(I), [0]);

  const hasMat = (M) => {
    const base = M.map((x) => Math.round(x * 1e4));
    for (let dx = -1; dx <= 1; dx++) {
      // Check exact bucket first; fallback linear scan if group is small (<= 240)
      const k = base.join(',');
      const arr = buckets.get(k);
      if (arr) {
        for (const idx of arr) if (sameMat(list[idx].M, M)) return true;
      }
      if (dx === 0) break;
    }
    for (let i = 0; i < list.length; i++) if (sameMat(list[i].M, M)) return true;
    return false;
  };

  let head = 0;
  while (head < list.length && list.length < 512) {
    const cur = list[head++];
    for (let k = 0; k < 3; k++) {
      const M = mulMat3(tri.R[k], cur.M);
      if (!hasMat(M)) {
        const idx = list.length;
        list.push({ M, parity: cur.parity ^ 1 });
        const key = matKey(M);
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(idx);
      }
    }
  }
  groupCache.set(cacheKey, list);
  return list;
}

function dedupPoints(pts, tol = 1e-4) {
  const out = [];
  for (const p of pts) {
    let found = -1;
    for (let i = 0; i < out.length; i++) {
      const q = out[i];
      if (Math.abs(p[0] - q[0]) < tol && Math.abs(p[1] - q[1]) < tol && Math.abs(p[2] - q[2]) < tol) {
        found = i;
        break;
      }
    }
    if (found < 0) out.push(p);
  }
  return out;
}

function findPointIndex(pts, p, tol = 1e-3) {
  let best = -1, bestD = tol * tol;
  for (let i = 0; i < pts.length; i++) {
    const q = pts[i];
    const d2 = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    if (d2 < bestD) { bestD = d2; best = i; }
  }
  return best;
}

function sortIndicesCCW(pts, indices, normal) {
  const n = normVec(normal);
  const up = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = normVec(crossS(up, n));
  const e2 = normVec(crossS(n, e1));
  return indices.slice().sort((ia, ib) => {
    const a = pts[ia], b = pts[ib];
    const angA = Math.atan2(dotS(a, e2), dotS(a, e1));
    const angB = Math.atan2(dotS(b, e2), dotS(b, e1));
    return angA - angB;
  });
}

function extractEdges(faces) {
  const map = new Map();
  const edges = [];
  for (const f of faces) {
    const vs = f.verts;
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i], b = vs[(i + 1) % vs.length];
      if (a === b) continue;
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (!map.has(key)) {
        map.set(key, true);
        edges.push([Math.min(a, b), Math.max(a, b)]);
      }
    }
  }
  return edges;
}

/**
 * Build primal and polar-dual (Catalan) 3D polyhedra for (tri, group, w, snub).
 */
export function buildPolyhedron(tri, group, w, snub = false) {
  if (!group || tri.geom !== 'S') return null;
  const G = weightsToPoint(tri, w);

  const rawVerts = [];
  for (const el of group) {
    if (snub && el.parity !== 0) continue;
    rawVerts.push(normVec(applyMat3(el.M, G)));
  }
  const verts = dedupPoints(rawVerts, 1e-4);
  const faces = [];

  for (let kind = 0; kind < 3; kind++) {
    if (snub && tri.orders[kind] < 3) continue;
    const centers = dedupPoints(
      group.map((el) => normVec(applyMat3(el.M, tri.V[kind]))),
      1e-4,
    );
    for (const c of centers) {
      let maxD = -Infinity;
      for (const v of verts) {
        const d = dotS(v, c);
        if (d > maxD) maxD = d;
      }
      if (maxD > 1 - 1e-5) continue; // G sits right on this corner -> degenerate 0-radius face
      const ring = [];
      for (let vi = 0; vi < verts.length; vi++) {
        if (dotS(verts[vi], c) >= maxD - 1e-4) ring.push(vi);
      }
      if (ring.length >= 3) {
        faces.push({ verts: sortIndicesCCW(verts, ring, c), normal: c, kind });
      }
    }
  }

  // Snub triangles: one per odd element in group
  if (snub) {
    const A = [0, 1, 2].map((k) => reflectPoint('S', G, tri.N[k]));
    for (const el of group) {
      if (el.parity !== 1) continue;
      const triPts = A.map((ak) => normVec(applyMat3(el.M, ak)));
      const idx = triPts.map((p) => findPointIndex(verts, p, 5e-3));
      if (idx.some((x) => x < 0)) continue;
      if (idx[0] === idx[1] || idx[1] === idx[2] || idx[2] === idx[0]) continue;
      const p0 = verts[idx[0]], p1 = verts[idx[1]], p2 = verts[idx[2]];
      const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
      const v = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
      let n = normVec(crossS(u, v));
      const cen = [p0[0] + p1[0] + p2[0], p0[1] + p1[1] + p2[1], p0[2] + p1[2] + p2[2]];
      if (dotS(n, cen) < 0) {
        n = [-n[0], -n[1], -n[2]];
        faces.push({ verts: [idx[0], idx[2], idx[1]], normal: n, kind: 3 });
      } else {
        faces.push({ verts: idx, normal: n, kind: 3 });
      }
    }
  }

  const edges = extractEdges(faces);
  const primal = {
    verts,
    faces,
    edges,
    counts: { V: verts.length, E: edges.length, F: faces.length },
  };

  // Compute mid-sphere radius for exact polar dual reciprocity
  let rMid = 0;
  if (edges.length > 0) {
    for (const [a, b] of edges) {
      const va = verts[a], vb = verts[b];
      rMid += Math.hypot((va[0] + vb[0]) * 0.5, (va[1] + vb[1]) * 0.5, (va[2] + vb[2]) * 0.5);
    }
    rMid /= edges.length;
  } else {
    rMid = 1;
  }

  // Polar dual: each primal face -> dual vertex; each primal vertex -> dual face
  let dual = null;
  const dualVerts = [];
  let dualValid = faces.length >= 4;
  for (const f of faces) {
    const h = dotS(verts[f.verts[0]], f.normal);
    if (h <= 0.05) { dualValid = false; break; }
    const rad = (rMid * rMid) / h;
    dualVerts.push([f.normal[0] * rad, f.normal[1] * rad, f.normal[2] * rad]);
  }

  if (dualValid) {
    // Map each primal vertex to incident primal face indices
    const vertToFaces = Array.from({ length: verts.length }, () => []);
    faces.forEach((f, fi) => {
      for (const vi of f.verts) vertToFaces[vi].push(fi);
    });

    const dualFaces = [];
    for (let vi = 0; vi < verts.length; vi++) {
      const inc = vertToFaces[vi];
      if (inc.length < 3) { dualValid = false; break; }
      const vNormal = normVec(verts[vi]);
      const sorted = sortIndicesCCW(dualVerts, inc, vNormal);
      // Outward face normal from first 3 vertices
      const p0 = dualVerts[sorted[0]], p1 = dualVerts[sorted[1]], p2 = dualVerts[sorted[2]];
      let fn = normVec(crossS(
        [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]],
        [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]],
      ));
      if (dotS(fn, vNormal) < 0) fn = [-fn[0], -fn[1], -fn[2]];
      dualFaces.push({ verts: sorted, normal: fn, kind: 4 });
    }

    if (dualValid) {
      const dualEdges = extractEdges(dualFaces);
      let maxR = 0;
      for (const dv of dualVerts) maxR = Math.max(maxR, Math.hypot(dv[0], dv[1], dv[2]));
      const normScale = maxR > 1e-6 ? 1 / maxR : 1;
      dual = {
        verts: dualVerts, // at exact mid-sphere reciprocal scale for Both mode
        normVerts: dualVerts.map((v) => [v[0] * normScale, v[1] * normScale, v[2] * normScale]),
        faces: dualFaces,
        edges: dualEdges,
        counts: { V: dualVerts.length, E: dualEdges.length, F: dualFaces.length },
      };
    }
  }

  return { primal, dual, G };
}
