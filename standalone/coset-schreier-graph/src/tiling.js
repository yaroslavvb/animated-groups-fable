// tiling.js — Exact geometric realization and Canvas2D coset-colored tiling
// renderer for all 61 groups (17 wallpaper, 16 hyperbolic, 7 polyhedral, 7 frieze, 14 rosette).
// Left-to-right composition invariant: (a*b)(p) = b(a(p)), so M_{a*b} = M_b * M_a.

import { PALETTE, applyWord } from './math.js';

// ---------------- 2D Affine Helpers ([a, b, c, d, tx, ty]) ----------------

function affIdentity() {
  return [1, 0, 0, 1, 0, 0];
}

function affMul(B, A) {
  // Returns B * A (applies A first, then B)
  return [
    B[0] * A[0] + B[1] * A[2],
    B[0] * A[1] + B[1] * A[3],
    B[2] * A[0] + B[3] * A[2],
    B[2] * A[1] + B[3] * A[3],
    B[0] * A[4] + B[1] * A[5] + B[4],
    B[2] * A[4] + B[3] * A[5] + B[5],
  ];
}

function affInv(M) {
  const det = M[0] * M[3] - M[1] * M[2];
  const id = 1 / det;
  const a = M[3] * id;
  const b = -M[1] * id;
  const c = -M[2] * id;
  const d = M[0] * id;
  return [a, b, c, d, -(a * M[4] + b * M[5]), -(c * M[4] + d * M[5])];
}

function affApply(M, p) {
  return [M[0] * p[0] + M[1] * p[1] + M[4], M[2] * p[0] + M[3] * p[1] + M[5]];
}

function affErr(M) {
  return Math.max(
    Math.abs(M[0] - 1),
    Math.abs(M[1]),
    Math.abs(M[2]),
    Math.abs(M[3] - 1),
    Math.abs(M[4]),
    Math.abs(M[5])
  );
}

function isoToAffine(iso) {
  if (!iso || iso.t === 'I') return affIdentity();
  if (iso.t === 'T') return [1, 0, 0, 1, iso.v[0], iso.v[1]];
  if (iso.t === 'R') {
    const ca = Math.cos(iso.a);
    const sa = Math.sin(iso.a);
    const [cx, cy] = iso.c;
    return [ca, -sa, sa, ca, cx - ca * cx + sa * cy, cy - sa * cx - ca * cy];
  }
  if (iso.t === 'M' || iso.t === 'G') {
    const [px, py] = iso.p;
    const len = Math.hypot(iso.d[0], iso.d[1]) || 1;
    const dx = iso.d[0] / len;
    const dy = iso.d[1] / len;
    // Reflect across line through p with direction d: R = 2 d d^T - I
    const r00 = 2 * dx * dx - 1;
    const r01 = 2 * dx * dy;
    const r11 = 2 * dy * dy - 1;
    let tx = px - (r00 * px + r01 * py);
    let ty = py - (r01 * px + r11 * py);
    if (iso.t === 'G') {
      tx += iso.v[0];
      ty += iso.v[1];
    }
    return [r00, r01, r01, r11, tx, ty];
  }
  return affIdentity();
}

// ---------------- 3x3 Matrix Helpers (for SO(2,1) & SO(3)) ----------------

function m3Id() {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

function m3Mul(B, A) {
  // Returns B * A (applies A first, then B)
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    const r3 = r * 3;
    for (let c = 0; c < 3; c++) {
      out[r3 + c] = B[r3] * A[c] + B[r3 + 1] * A[3 + c] + B[r3 + 2] * A[6 + c];
    }
  }
  return out;
}

function m3Vec(M, v) {
  return [
    M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
    M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
    M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
  ];
}

function m3Err(M) {
  let e = 0;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      e = Math.max(e, Math.abs(M[r * 3 + c] - (r === c ? 1 : 0)));
    }
  }
  return e;
}

function m3InvOrthogonalOrLorentz(M, metric) {
  // For O(3) or O(2,1) with metric diag(1,1,metric): M^-1 = G M^T G
  const out = new Array(9);
  const s = [1, 1, metric];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = s[r] * M[c * 3 + r] * s[c];
    }
  }
  return out;
}

function reflMatrix3(n, metric) {
  // Reflection across n in metric diag(1, 1, metric) where <n,n> = 1
  const s = [1, 1, metric];
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = (r === c ? 1 : 0) - 2 * n[r] * n[c] * s[c];
    }
  }
  return out;
}

// ---------------- Relator Evaluation (for verification & aliases) ----------------

export function evalRelatorWord(wordExpr, genMats, mul, idMat, invFn) {
  // Parse expressions like "(a*b)^2", "a*c*d*b", "b*A"
  const expand = (expr) => {
    let clean = expr.replace(/\s+/g, '');
    const m = /^\(([^)]+)\)\^(\d+)$/.exec(clean);
    if (m) {
      const inner = expand(m[1]);
      const k = Number(m[2]);
      let out = [];
      for (let i = 0; i < k; i++) out = out.concat(inner);
      return out;
    }
    if (clean.startsWith('(') && clean.endsWith(')')) clean = clean.slice(1, -1);
    const pm = /^([a-zA-Z])\^(\d+)$/.exec(clean);
    if (pm) {
      return new Array(Number(pm[2])).fill(pm[1]);
    }
    return clean.split('*').filter(Boolean);
  };

  const letters = expand(wordExpr);
  // Left-to-right composition: (x * y) => mul(M_y, M_x)
  let acc = idMat();
  for (const ch of letters) {
    const low = ch.toLowerCase();
    const M = ch === low ? genMats[low] : invFn(genMats[low]);
    if (!M) return null;
    acc = mul(M, acc);
  }
  return acc;
}

// ---------------- Euclidean Realization (wp, frieze, rosette) ----------------

function clipHalfPlane(poly, p0, p1) {
  // Keep points q with (q - mid) . (p1 - p0) <= 0
  const vx = p1[0] - p0[0];
  const vy = p1[1] - p0[1];
  const mx = 0.5 * (p0[0] + p1[0]);
  const my = 0.5 * (p0[1] + p1[1]);
  const val = (q) => (q[0] - mx) * vx + (q[1] - my) * vy;

  const out = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const da = val(a);
    const db = val(b);
    const ina = da <= 1e-9;
    const inb = db <= 1e-9;
    if (ina && inb) {
      out.push(b);
    } else if (ina && !inb) {
      const t = da / (da - db);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    } else if (!ina && inb) {
      const t = da / (da - db);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      out.push(b);
    }
  }
  return out;
}

function buildEuclideanGeometry(group) {
  const genMats = {};
  for (const [k, iso] of Object.entries(group.hGens || {})) {
    genMats[k] = isoToAffine(iso);
  }
  const rels = group.rels.split(',').map((s) => s.trim()).filter(Boolean);
  // Resolve inverses x*y and duplicates x*Y
  let changed = true;
  while (changed) {
    changed = false;
    for (const r of rels) {
      let m;
      if ((m = /^([a-z])\*([a-z])$/.exec(r))) {
        const [, a, b] = m;
        if (genMats[a] && !genMats[b]) {
          genMats[b] = affInv(genMats[a]);
          changed = true;
        } else if (genMats[b] && !genMats[a]) {
          genMats[a] = affInv(genMats[b]);
          changed = true;
        }
      } else if ((m = /^([a-z])\*([A-Z])$/.exec(r))) {
        const a = m[1];
        const b = m[2].toLowerCase();
        if (genMats[a] && !genMats[b]) {
          genMats[b] = genMats[a];
          changed = true;
        } else if (genMats[b] && !genMats[a]) {
          genMats[a] = genMats[b];
          changed = true;
        }
      }
    }
  }

  // BFS small neighborhood to find generic basepoint p0 & Dirichlet bisectors
  const probeA = [0.137, 0.083];
  const probeB = [0.271, 0.193];
  const keyOf = (M) => {
    const a = affApply(M, probeA);
    const b = affApply(M, probeB);
    return `${Math.round(a[0] * 1e4)},${Math.round(a[1] * 1e4)},${Math.round(b[0] * 1e4)},${Math.round(b[1] * 1e4)}`;
  };
  const id = affIdentity();
  const seen = new Map([[keyOf(id), id]]);
  const queue = [{ M: id, depth: 0 }];
  const maxElems = group.fam === 'rosette' ? 64 : 180;
  let head = 0;
  while (head < queue.length && seen.size < maxElems) {
    const cur = queue[head++];
    if (cur.depth >= (group.fam === 'rosette' ? 16 : 6)) continue;
    for (const g of group.gens) {
      const nxt = affMul(cur.M, genMats[g]);
      const k = keyOf(nxt);
      if (!seen.has(k)) {
        seen.set(k, nxt);
        queue.push({ M: nxt, depth: cur.depth + 1 });
      }
    }
  }
  const elems = Array.from(seen.values());

  // Choose basepoint p0 maximizing minimum separation from non-identity images
  let p0 = [0.17, 0.09];
  if (group.fam === 'rosette') {
    p0 = [0.58, 0.11];
  }
  let bestMin = -1;
  const candidates =
    group.fam === 'rosette'
      ? Array.from({ length: 12 }, (_, i) => {
          const ang = 0.19 + i * 0.14;
          return [0.55 * Math.cos(ang), 0.55 * Math.sin(ang)];
        })
      : [
          [0.09, 0.06], [0.13, 0.07], [0.17, 0.11], [0.21, 0.08],
          [0.11, 0.19], [-0.13, 0.09], [0.23, 0.14], [0.07, 0.15],
        ];

  for (const cand of candidates) {
    let minD = Infinity;
    for (const M of elems) {
      if (affErr(M) < 1e-6) continue;
      const q = affApply(M, cand);
      const d = Math.hypot(q[0] - cand[0], q[1] - cand[1]);
      if (d < minD) minD = d;
    }
    if (minD > bestMin) {
      bestMin = minD;
      p0 = cand;
    }
  }

  // Initial bounding polygon
  let poly;
  if (group.fam === 'rosette') {
    const sides = 16;
    const rad = 1.0;
    poly = Array.from({ length: sides }, (_, i) => {
      const a = (2 * Math.PI * i) / sides;
      return [rad * Math.cos(a), rad * Math.sin(a)];
    });
  } else if (group.fam === 'frieze') {
    poly = [[-2.4, -0.78], [2.4, -0.78], [2.4, 0.78], [-2.4, 0.78]];
  } else {
    poly = [[-2.0, -2.0], [2.0, -2.0], [2.0, 2.0], [-2.0, 2.0]];
  }

  const neighbors = elems
    .filter((M) => affErr(M) > 1e-6)
    .map((M) => ({ M, q: affApply(M, p0) }))
    .sort((a, b) => Math.hypot(a.q[0] - p0[0], a.q[1] - p0[1]) - Math.hypot(b.q[0] - p0[0], b.q[1] - p0[1]));

  for (const nb of neighbors) {
    poly = clipHalfPlane(poly, p0, nb.q);
    if (poly.length < 3) break;
  }

  // Asymmetric motif point inside domain (shifted slightly from centroid toward first vertex)
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
  const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  const motif = [
    cx + 0.28 * (poly[0][0] - cx) + 0.1 * (poly[1][0] - cx),
    cy + 0.28 * (poly[0][1] - cy) + 0.1 * (poly[1][1] - cy),
  ];

  return {
    kind: 'euclidean',
    fam: group.fam,
    gens: group.gens,
    rels,
    genMats,
    domain: poly,
    center: [cx, cy],
    motif,
    mul: affMul,
    idMat: affIdentity,
    invFn: affInv,
    errFn: affErr,
  };
}

// ---------------- Hyperbolic Realization (Poincaré Disc) ----------------

function hDot(u, v) {
  return u[0] * v[0] + u[1] * v[1] - u[2] * v[2];
}

function hCross(u, v) {
  // Dual Lorentz cross product so <u, hCross(u,v)> = 0 and <v, hCross(u,v)> = 0
  return [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    -(u[0] * v[1] - u[1] * v[0]),
  ];
}

function normalizeTimelike(v) {
  const s = v[2] < 0 ? -1 : 1;
  const v2 = [v[0] * s, v[1] * s, v[2] * s];
  const nrm = Math.sqrt(Math.max(1e-12, v2[2] * v2[2] - v2[0] * v2[0] - v2[1] * v2[1]));
  return [v2[0] / nrm, v2[1] / nrm, v2[2] / nrm];
}

function hyperToDisc(v) {
  const d = 1 + v[2];
  return [v[0] / d, v[1] / d];
}

function makeHyperTriangleNormals(p, q, r) {
  // Angles: (a,b) = pi/p, (c,a) = pi/q, (b,c) = pi/r
  const thAB = Math.PI / p;
  const thCA = Math.PI / q;
  const thBC = Math.PI / r;
  const na = [0, -1, 0];
  const nb = [-Math.sin(thAB), Math.cos(thAB), 0];
  const cy = Math.cos(thCA);
  const cx = (Math.cos(thBC) + Math.cos(thAB) * cy) / Math.sin(thAB);
  const ct = Math.sqrt(Math.max(0, cx * cx + cy * cy - 1));
  const nc = [cx, cy, ct];
  return { na, nb, nc };
}

function makeLambertNormals(q) {
  const th = Math.PI / q;
  const nd = [0, -1, 0];
  const na = [-Math.sin(th), Math.cos(th), 0];
  const u = Math.atanh(Math.sqrt(Math.cos(th)));
  const nb = [Math.cosh(u), 0, Math.sinh(u)];
  const nc = [Math.cosh(u) * Math.cos(th), Math.cosh(u) * Math.sin(th), Math.sinh(u)];
  return { na, nb, nc, nd };
}

function makeSaccheriNormals(q) {
  const s = Math.asinh(Math.sqrt(Math.cos(Math.PI / q)));
  const nc = [-1, 0, 0];
  const na = [0, Math.cosh(s), Math.sinh(s)];
  const nb = [0, -Math.cosh(s), Math.sinh(s)];
  const nd = [Math.cosh(s), 0, Math.sinh(s)];
  return { na, nb, nc, nd };
}

function buildHyperbolicGeometry(group) {
  const name = group.name;
  const rels = group.rels.split(',').map((s) => s.trim()).filter(Boolean);
  const refl = (n) => reflMatrix3(n, -1);
  const comp = (...ms) => ms.reduce((acc, m) => m3Mul(m, acc), m3Id());

  let genMats;
  let verts3D;

  if (/^\*\d{3}$/.test(name)) {
    const p = Number(name[1]);
    const q = Number(name[2]);
    const r = Number(name[3]);
    // Relators in catalog: *237/*238: (a*b)^2, (c*a)^3, (b*c)^r; *245: (a*b)^2, (c*a)^4, (b*c)^5; *334/*335: (a*b)^3, (c*a)^3, (b*c)^r
    const { na, nb, nc } = makeHyperTriangleNormals(p, q, r);
    genMats = { a: refl(na), b: refl(nb), c: refl(nc) };
    verts3D = [
      normalizeTimelike(hCross(na, nb)),
      normalizeTimelike(hCross(nb, nc)),
      normalizeTimelike(hCross(nc, na)),
    ];
  } else if (/^\d{3}$/.test(name)) {
    // Catalog: 237/238/245/334/335 -> a*c, b*d, a^p, b^q, (a*d)^r
    const d1 = Number(name[0]);
    const d2 = Number(name[1]);
    const d3 = Number(name[2]);
    // Match relators a^P, b^Q, (a*d)^R
    const p = Number(/a\^(\d+)/.exec(group.rels)[1]);
    const q = Number(/b\^(\d+)/.exec(group.rels)[1]);
    const r = Number(/\(a\*d\)\^(\d+)/.exec(group.rels)[1]);
    // Parent triangle with angles (a,b)=pi/p, (b,c)=pi/q, (c,a)=pi/r (note order: m1=na, m2=nb, m3=nc)
    const { na, nb, nc } = makeHyperTriangleNormals(p, r, q);
    const ma = refl(na);
    const mb = refl(nb);
    const mc = refl(nc);
    // a = ma * mb (ord p), b = mc * mb (ord q), c = a^-1 = mb * ma, d = b^-1 = mb * mc -> a*d = ma * mc (ord r)
    genMats = {
      a: comp(ma, mb),
      b: comp(mc, mb),
      c: comp(mb, ma),
      d: comp(mb, mc),
    };
    const vAB = normalizeTimelike(hCross(na, nb));
    const vBC = normalizeTimelike(hCross(nb, nc));
    const vCA = normalizeTimelike(hCross(nc, na));
    // Glue parent triangle with mb(T) across wall nb (connecting vAB and vBC)
    verts3D = [vAB, vCA, vBC, m3Vec(mb, vCA)];
    void d1; void d2; void d3;
  } else if (name === '*2223' || name === '*2225') {
    const q = Number(name.slice(-1));
    const { na, nb, nc, nd } = makeLambertNormals(q);
    genMats = { a: refl(na), b: refl(nb), c: refl(nc), d: refl(nd) };
    // Cyclic order around quad: a - c - b - d - a
    verts3D = [
      normalizeTimelike(hCross(nd, na)),
      normalizeTimelike(hCross(na, nc)),
      normalizeTimelike(hCross(nc, nb)),
      normalizeTimelike(hCross(nb, nd)),
    ];
  } else if (name === '*2233') {
    const { na, nb, nc, nd } = makeSaccheriNormals(3);
    genMats = { a: refl(na), b: refl(nb), c: refl(nc), d: refl(nd) };
    verts3D = [
      normalizeTimelike(hCross(nd, na)),
      normalizeTimelike(hCross(na, nc)),
      normalizeTimelike(hCross(nc, nb)),
      normalizeTimelike(hCross(nb, nd)),
    ];
  } else if (name === '2223') {
    const { na, nb, nc, nd } = makeLambertNormals(3);
    const ma = refl(na), mb = refl(nb), mc = refl(nc), md = refl(nd);
    genMats = {
      d: comp(mb, ma),
      a: comp(ma, mb),
      e: comp(ma, mc),
      f: comp(ma, mc),
      b: comp(ma, md),
      c: comp(md, ma),
    };
    const vDA = normalizeTimelike(hCross(nd, na));
    const vAC = normalizeTimelike(hCross(na, nc));
    const vCB = normalizeTimelike(hCross(nc, nb));
    const vBD = normalizeTimelike(hCross(nb, nd));
    // Glue across wall ma (connecting vDA and vAC)
    verts3D = [vDA, vBD, vCB, vAC, m3Vec(ma, vCB), m3Vec(ma, vBD)];
  } else if (name === '2225') {
    const { na, nb, nc, nd } = makeLambertNormals(5);
    const ma = refl(na), mb = refl(nb), mc = refl(nc), md = refl(nd);
    genMats = {
      d: comp(ma, mb),
      a: comp(mb, ma),
      b: comp(mb, mc),
      c: comp(mb, mc),
      e: comp(mb, md),
      f: comp(mb, md),
    };
    const vDA = normalizeTimelike(hCross(nd, na));
    const vAC = normalizeTimelike(hCross(na, nc));
    const vCB = normalizeTimelike(hCross(nc, nb));
    const vBD = normalizeTimelike(hCross(nb, nd));
    verts3D = [vDA, vBD, vCB, vAC, m3Vec(ma, vCB), m3Vec(ma, vBD)];
  } else if (name === '2233') {
    const { na, nb, nc, nd } = makeSaccheriNormals(3);
    const ma = refl(na), mb = refl(nb), mc = refl(nc), md = refl(nd);
    genMats = {
      d: comp(mb, ma),
      a: comp(ma, mb),
      b: comp(ma, mc),
      c: comp(ma, mc),
      f: comp(ma, md),
      e: comp(md, ma),
    };
    const vDA = normalizeTimelike(hCross(nd, na));
    const vAC = normalizeTimelike(hCross(na, nc));
    const vCB = normalizeTimelike(hCross(nc, nb));
    const vBD = normalizeTimelike(hCross(nb, nd));
    verts3D = [vDA, vBD, vCB, vAC, m3Vec(ma, vCB), m3Vec(ma, vBD)];
  } else {
    throw new Error(`Unsupported hyperbolic group ${name}`);
  }

  // Interior center + asymmetric motif point
  const sum = verts3D.reduce((acc, v) => [acc[0] + v[0], acc[1] + v[1], acc[2] + v[2]], [0, 0, 0]);
  const center3D = normalizeTimelike(sum);
  const motif3D = normalizeTimelike([
    center3D[0] * 0.72 + verts3D[0][0] * 0.2 + verts3D[1][0] * 0.08,
    center3D[1] * 0.72 + verts3D[0][1] * 0.2 + verts3D[1][1] * 0.08,
    center3D[2] * 0.72 + verts3D[0][2] * 0.2 + verts3D[1][2] * 0.08,
  ]);

  return {
    kind: 'hyperbolic',
    fam: group.fam,
    gens: group.gens,
    rels,
    genMats,
    verts3D,
    center3D,
    motif3D,
    mul: m3Mul,
    idMat: m3Id,
    invFn: (M) => m3InvOrthogonalOrLorentz(M, -1),
    errFn: m3Err,
  };
}

// ---------------- Polyhedral Realization (3D Sphere) ----------------

function sCross(u, v) {
  return [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
}

function sNorm(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function makeSphereTriangleNormals(p, q, r) {
  const thAB = Math.PI / p;
  const thAC = Math.PI / q;
  const thBC = Math.PI / r;
  const na = [0, -1, 0];
  const nb = [-Math.sin(thAB), Math.cos(thAB), 0];
  const cy = Math.cos(thAC);
  const cx = (Math.cos(thBC) + Math.cos(thAB) * cy) / Math.sin(thAB);
  const cz = Math.sqrt(Math.max(0, 1 - cx * cx - cy * cy));
  const nc = [cx, cy, cz];
  return { na, nb, nc };
}

function buildPolyhedralGeometry(group) {
  const name = group.name;
  const rels = group.rels.split(',').map((s) => s.trim()).filter(Boolean);
  const refl = (n) => reflMatrix3(n, 1);
  const comp = (...ms) => ms.reduce((acc, m) => m3Mul(m, acc), m3Id());

  let genMats;
  let verts3D;

  if (/^\*\d{3}$/.test(name)) {
    const getExp = (x, y) => {
      const rx = new RegExp(`\\((?:${x}\\*${y}|${y}\\*${x})\\)\\^(\\d+)`);
      const m = rx.exec(group.rels);
      return m ? Number(m[1]) : 2;
    };
    const p = getExp('a', 'b');
    const q = getExp('a', 'c');
    const r = getExp('b', 'c');
    const { na, nb, nc } = makeSphereTriangleNormals(p, q, r);
    genMats = { a: refl(na), b: refl(nb), c: refl(nc) };
    // Ensure positive outward orientation around centroid
    let vAB = sNorm(sCross(na, nb));
    let vBC = sNorm(sCross(nb, nc));
    let vCA = sNorm(sCross(nc, na));
    // Pick consistent hemisphere (dot product > 0 with each other)
    if (vAB[0] * vBC[0] + vAB[1] * vBC[1] + vAB[2] * vBC[2] < 0) vBC = vBC.map((x) => -x);
    if (vAB[0] * vCA[0] + vAB[1] * vCA[1] + vAB[2] * vCA[2] < 0) vCA = vCA.map((x) => -x);
    verts3D = [vAB, vBC, vCA];
  } else if (name === '332' || name === '432' || name === '532') {
    const p = Number(name[0]);
    let ma, mb, mc, na, nb, nc;
    if (name === '332') {
      ({ na, nb, nc } = makeSphereTriangleNormals(3, 3, 2));
      ma = refl(na); mb = refl(nb); mc = refl(nc);
      // Relators: a^2, b*d, (a*d)^3, d^3, c*A -> a: ord2, c=a, d: ord3, b=d^-1, (a*d)^3=I
      genMats = {
        a: comp(mb, mc),
        c: comp(mb, mc),
        d: comp(mc, ma),
        b: comp(ma, mc),
      };
      // Note: glue across ma (edge between vAB and vCA) or mc
      let vAB = sNorm(sCross(na, nb));
      let vBC = sNorm(sCross(nb, nc));
      let vCA = sNorm(sCross(nc, na));
      if (vAB[0] * vBC[0] + vAB[1] * vBC[1] + vAB[2] * vBC[2] < 0) vBC = vBC.map((x) => -x);
      if (vAB[0] * vCA[0] + vAB[1] * vCA[1] + vAB[2] * vCA[2] < 0) vCA = vCA.map((x) => -x);
      verts3D = [vAB, vBC, m3Vec(mc, vAB), vCA];
    } else {
      // 432: a*c, b^2, c^4, (c*b)^3, d*B
      // 532: a*c, b*d, (c*b)^2, c^5, d^3
      if (name === '432') {
        ({ na, nb, nc } = makeSphereTriangleNormals(4, 2, 3));
        ma = refl(na); mb = refl(nb); mc = refl(nc);
        // c = mb * ma (ord 4), a = ma * mb, b = ma * mc (ord 2) -> c*b = mb*mc (ord 3), d = b
        genMats = {
          c: comp(mb, ma),
          a: comp(ma, mb),
          b: comp(ma, mc),
          d: comp(ma, mc),
        };
      } else {
        ({ na, nb, nc } = makeSphereTriangleNormals(p, 2, 3));
        ma = refl(na); mb = refl(nb); mc = refl(nc);
        // c = ma * mb (ord 5), a = mb * ma, b = mc * mb (ord 2) -> c*b = ma*mc (ord 2? wait (na,nc)=pi/2, (nb,nc)=pi/3!)
        // Wait: makeSphereTriangleNormals(5, 2, 3) has (a,b)=pi/5, (a,c)=pi/2, (b,c)=pi/3!
        // So c = ma*mb (ord 5), b = ma*mc (ord 2) -> wait c*b = (ma*mb)*(ma*mc)? NO, (mb*ma)*(ma*mc) = mb*mc (ord 3)!
        // Let's make c = ma*mb (ord 5), b = mb*mc (ord 3? no want b*c order 2 and d^3)!
        // Use b = mc*mb (ord 3 -> d=b^-1=mb*mc ord 3), then c*b = (ma*mb)*(mc*mb)? No:
        // If c = ma*mb (ord 5), a = mb*ma, d = mc*mb (ord 3), b = d^-1 = mb*mc (ord 3),
        // then c*b = (ma*mb)*(mb*mc) = ma*mc (ord 2 since (na,nc)=pi/2)!
        genMats = {
          c: comp(ma, mb),
          a: comp(mb, ma),
          d: comp(mc, mb),
          b: comp(mb, mc),
        };
      }
      let vAB = sNorm(sCross(na, nb));
      let vBC = sNorm(sCross(nb, nc));
      let vCA = sNorm(sCross(nc, na));
      if (vAB[0] * vBC[0] + vAB[1] * vBC[1] + vAB[2] * vBC[2] < 0) vBC = vBC.map((x) => -x);
      if (vAB[0] * vCA[0] + vAB[1] * vCA[1] + vAB[2] * vCA[2] < 0) vCA = vCA.map((x) => -x);
      verts3D = [vAB, vCA, vBC, m3Vec(mb, vCA)];
    }
  } else if (name === '3*2') {
    genMats = {
      a: [-1, 0, 0, 0, 1, 0, 0, 0, 1],
      c: [0, 0, 1, 1, 0, 0, 0, 1, 0],
      b: [0, 1, 0, 0, 0, 1, 1, 0, 0],
      d: [1, 0, 0, 0, -1, 0, 0, 0, 1],
    };
    const s2 = 1 / Math.sqrt(2);
    const s3 = 1 / Math.sqrt(3);
    verts3D = [
      [0, 0, 1],
      [s2, 0, s2],
      [s3, s3, s3],
      [0, s2, s2],
    ];
  } else {
    throw new Error(`Unsupported polyhedral group ${name}`);
  }

  const center3D = sNorm(
    verts3D.reduce((acc, v) => [acc[0] + v[0], acc[1] + v[1], acc[2] + v[2]], [0, 0, 0])
  );
  const motif3D = sNorm([
    center3D[0] * 0.72 + verts3D[0][0] * 0.2 + verts3D[1][0] * 0.08,
    center3D[1] * 0.72 + verts3D[0][1] * 0.2 + verts3D[1][1] * 0.08,
    center3D[2] * 0.72 + verts3D[0][2] * 0.2 + verts3D[1][2] * 0.08,
  ]);

  return {
    kind: 'polyhedral',
    fam: group.fam,
    gens: group.gens,
    rels,
    genMats,
    verts3D,
    center3D,
    motif3D,
    mul: m3Mul,
    idMat: m3Id,
    invFn: (M) => m3InvOrthogonalOrLorentz(M, 1),
    errFn: m3Err,
  };
}

const geomCache = new Map();

export function buildGroupGeometry(group) {
  const key = `${group.fam}:${group.name}`;
  if (geomCache.has(key)) return geomCache.get(key);
  let g;
  if (group.fam === 'hyperbolic') g = buildHyperbolicGeometry(group);
  else if (group.fam === 'polyhedral') g = buildPolyhedralGeometry(group);
  else g = buildEuclideanGeometry(group);
  geomCache.set(key, g);
  return g;
}

// ---------------- Tile Enumeration & Rendering ----------------

function drawGeodesicEdge(ctx, p1, p2, mapPt) {
  const det = p1[0] * p2[1] - p1[1] * p2[0];
  const mp1 = mapPt(p1);
  const mp2 = mapPt(p2);
  if (Math.abs(det) < 1e-5) {
    ctx.lineTo(mp2[0], mp2[1]);
    return;
  }
  const b1 = 0.5 * (1 + p1[0] * p1[0] + p1[1] * p1[1]);
  const b2 = 0.5 * (1 + p2[0] * p2[0] + p2[1] * p2[1]);
  const cx = (b1 * p2[1] - b2 * p1[1]) / det;
  const cy = (p1[0] * b2 - p2[0] * b1) / det;
  const r = Math.hypot(cx - p1[0], cy - p1[1]);
  if (r > 500) {
    ctx.lineTo(mp2[0], mp2[1]);
    return;
  }
  const mc = mapPt([cx, cy]);
  const mr = Math.hypot(mp1[0] - mc[0], mp1[1] - mc[1]);
  const a1 = Math.atan2(mp1[1] - mc[1], mp1[0] - mc[0]);
  const a2 = Math.atan2(mp2[1] - mc[1], mp2[0] - mc[0]);
  let diff = a2 - a1;
  while (diff <= -Math.PI) diff += 2 * Math.PI;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  ctx.arc(mc[0], mc[1], mr, a1, a1 + diff, diff < 0);
}

function quantEdge2D(p1, p2, scale) {
  const mx = Math.round((p1[0] + p2[0]) * 0.5 * scale);
  const my = Math.round((p1[1] + p2[1]) * 0.5 * scale);
  return `${mx},${my}`;
}

function quantEdge3D(p1, p2, scale) {
  const mx = Math.round((p1[0] + p2[0]) * 0.5 * scale);
  const my = Math.round((p1[1] + p2[1]) * 0.5 * scale);
  const mz = Math.round((p1[2] + p2[2]) * 0.5 * scale);
  return `${mx},${my},${mz}`;
}

export function evalWordMatrix(word, geom) {
  let acc = geom.idMat();
  if (!word || word === 'e') return acc;
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    const low = ch.toLowerCase();
    const gM = geom.genMats[low];
    if (!gM) continue;
    const M = ch === low ? gM : geom.invFn(gM);
    acc = geom.mul(M, acc);
  }
  return acc;
}

function generateTiles(geom, genPerms, activeBead) {
  if (geom.kind === 'euclidean') {
    const p0 = geom.center;
    const p1 = geom.motif;
    const keyOf = (M) => {
      const a = affApply(M, p0);
      const b = affApply(M, p1);
      return `${Math.round(a[0] * 800)},${Math.round(a[1] * 800)},${Math.round(b[0] * 800)},${Math.round(b[1] * 800)}`;
    };
    const maxDist = geom.fam === 'rosette' ? 1.5 : geom.fam === 'frieze' ? 4.4 : 2.6;
    const maxTiles = geom.fam === 'rosette' ? 32 : geom.fam === 'frieze' ? 96 : 260;
    const id = affIdentity();
    const seen = new Map();
    const tiles = [];
    const queue = [{ word: '', M: id, key: keyOf(id) }];
    seen.set(queue[0].key, true);

    let head = 0;
    while (head < queue.length && tiles.length < maxTiles) {
      const cur = queue[head++];
      const c = affApply(cur.M, p0);
      if (Math.hypot(c[0], c[1]) > maxDist) continue;
      if (geom.fam === 'frieze' && Math.abs(c[1]) > 1.2) continue;

      const pts = geom.domain.map((pt) => affApply(cur.M, pt));
      const motif = affApply(cur.M, geom.motif);
      const color = applyWord(cur.word, activeBead, genPerms);
      tiles.push({ word: cur.word, key: cur.key, pts, center: c, motif, color });

      for (const g of geom.gens) {
        const nxtM = affMul(cur.M, geom.genMats[g]);
        const nc = affApply(nxtM, p0);
        if (Math.hypot(nc[0], nc[1]) > maxDist * 1.15) continue;
        const k = keyOf(nxtM);
        if (!seen.has(k)) {
          seen.set(k, true);
          queue.push({ word: g + cur.word, M: nxtM, key: k });
        }
      }
    }
    return { tiles, keyOf };
  }

  if (geom.kind === 'hyperbolic') {
    const p0 = geom.center3D;
    const p1 = geom.motif3D;
    const keyOf = (M) => {
      const a = hyperToDisc(m3Vec(M, p0));
      const b = hyperToDisc(m3Vec(M, p1));
      return `${Math.round(a[0] * 1200)},${Math.round(a[1] * 1200)},${Math.round(b[0] * 1200)},${Math.round(b[1] * 1200)}`;
    };
    const id = m3Id();
    const seen = new Map([[keyOf(id), true]]);
    const tiles = [];
    const queue = [{ word: '', M: id, key: keyOf(id) }];
    const maxTiles = 420;
    let head = 0;
    while (head < queue.length && tiles.length < maxTiles) {
      const cur = queue[head++];
      const c = hyperToDisc(m3Vec(cur.M, p0));
      if (Math.hypot(c[0], c[1]) > 0.965) continue;
      const pts = geom.verts3D.map((v) => hyperToDisc(m3Vec(cur.M, v)));
      const motif = hyperToDisc(m3Vec(cur.M, geom.motif3D));
      const color = applyWord(cur.word, activeBead, genPerms);
      tiles.push({ word: cur.word, key: cur.key, pts, center: c, motif, color });

      for (const g of geom.gens) {
        const nxtM = m3Mul(cur.M, geom.genMats[g]);
        const nc = hyperToDisc(m3Vec(nxtM, p0));
        if (Math.hypot(nc[0], nc[1]) > 0.985) continue;
        const k = keyOf(nxtM);
        if (!seen.has(k)) {
          seen.set(k, true);
          queue.push({ word: g + cur.word, M: nxtM, key: k });
        }
      }
    }
    return { tiles, keyOf };
  }

  // Polyhedral (finite group <= 120)
  const p0 = geom.center3D;
  const p1 = geom.motif3D;
  const keyOf = (M) => {
    const a = m3Vec(M, p0);
    const b = m3Vec(M, p1);
    return `${Math.round(a[0] * 1000)},${Math.round(a[1] * 1000)},${Math.round(a[2] * 1000)},${Math.round(b[0] * 1000)},${Math.round(b[1] * 1000)}`;
  };
  const id = m3Id();
  const seen = new Map([[keyOf(id), true]]);
  const tiles = [];
  const queue = [{ word: '', M: id, key: keyOf(id) }];
  let head = 0;
  while (head < queue.length && tiles.length < 160) {
    const cur = queue[head++];
    const pts3 = geom.verts3D.map((v) => m3Vec(cur.M, v));
    const center3 = m3Vec(cur.M, p0);
    const motif3 = m3Vec(cur.M, geom.motif3D);
    const color = applyWord(cur.word, activeBead, genPerms);
    tiles.push({ word: cur.word, key: cur.key, pts3, center3, motif3, color });
    for (const g of geom.gens) {
      const nxtM = m3Mul(cur.M, geom.genMats[g]);
      const k = keyOf(nxtM);
      if (!seen.has(k)) {
        seen.set(k, true);
        queue.push({ word: g + cur.word, M: nxtM, key: k });
      }
    }
  }
  return { tiles, keyOf };
}

function rot3Apply(rot, v) {
  const [yaw, pitch] = rot;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x1 = cy * v[0] + sy * v[2];
  const y1 = v[1];
  const z1 = -sy * v[0] + cy * v[2];
  return [x1, cp * y1 - sp * z1, sp * y1 + cp * z1];
}

function pointInPoly(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = (yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Render coset-colored tiling onto a Canvas2D and return hit-testing metadata.
 */
export function renderTiling(canvas, opts) {
  const {
    group,
    sub,
    genPerms,
    activeBead = 0,
    hideSameSeams = false,
    showHDomain = false,
    showMotifs = true,
    walkerWord = '',
    hoverWord = null,
    highlightedGenEdge = null,
    sphereRot = [0.42, -0.35],
  } = opts;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = canvas.clientWidth || 420;
  const cssH = canvas.clientHeight || 360;
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const geom = buildGroupGeometry(group);
  const { tiles, keyOf } = generateTiles(geom, genPerms, activeBead);
  const orbitKeySet = new Set((sub.f || []).map((w) => keyOf(evalWordMatrix(w, geom))));
  const walkerKey = walkerWord ? keyOf(evalWordMatrix(walkerWord, geom)) : null;

  const cx = cssW / 2;
  const cy = cssH / 2;
  const minDim = Math.min(cssW, cssH);

  const hitList = [];

  if (geom.kind === 'polyhedral') {
    const R = minDim * 0.44;
    // Sphere backdrop
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, 2 * Math.PI);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.clip();

    const projTiles = tiles
      .map((t) => {
        const c3 = rot3Apply(sphereRot, t.center3);
        const pts3 = t.pts3.map((v) => rot3Apply(sphereRot, v));
        const m3 = rot3Apply(sphereRot, t.motif3);
        return { ...t, c3, pts3, m3 };
      })
      .filter((t) => t.c3[2] > -0.15)
      .sort((a, b) => a.c3[2] - b.c3[2]);

    const edgeColors = new Map();
    for (const t of projTiles) {
      const m = t.pts3.length;
      for (let i = 0; i < m; i++) {
        const k = quantEdge3D(t.pts3[i], t.pts3[(i + 1) % m], 160);
        if (!edgeColors.has(k)) edgeColors.set(k, new Set());
        edgeColors.get(k).add(t.color);
      }
    }

    for (const t of projTiles) {
      const pts2 = t.pts3.map((v) => [cx + v[0] * R, cy - v[1] * R]);
      const shade = 0.72 + 0.28 * Math.max(0, t.c3[2]);
      const col = PALETTE[t.color % PALETTE.length];

      ctx.beginPath();
      ctx.moveTo(pts2[0][0], pts2[0][1]);
      for (let i = 1; i < pts2.length; i++) ctx.lineTo(pts2[i][0], pts2[i][1]);
      ctx.closePath();
      ctx.globalAlpha = shade;
      ctx.fillStyle = col.hex;
      ctx.fill();
      ctx.globalAlpha = 1;

      // Smart seams
      for (let i = 0; i < pts2.length; i++) {
        const a = pts2[i];
        const b = pts2[(i + 1) % pts2.length];
        const k = quantEdge3D(t.pts3[i], t.pts3[(i + 1) % pts2.length], 160);
        const s = edgeColors.get(k);
        const diff = s && s.size > 1;
        if (!diff && hideSameSeams) continue;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.strokeStyle = diff ? 'rgba(15,23,42,0.78)' : 'rgba(255,255,255,0.22)';
        ctx.lineWidth = diff ? 1.5 : 0.75;
        ctx.stroke();
      }

      if (showMotifs && t.m3[2] > 0.05) {
        const mx = cx + t.m3[0] * R;
        const my = cy - t.m3[1] * R;
        ctx.beginPath();
        ctx.arc(mx, my, 2.3, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.fill();
      }

      const isHome = t.word === '';
      const isWalker = walkerKey !== null && t.key === walkerKey;
      const isHover = hoverWord !== null && t.word === hoverWord;
      const isOrbit = showHDomain && orbitKeySet.has(t.key);
      if (isHome || isWalker || isHover || isOrbit) {
        ctx.beginPath();
        ctx.moveTo(pts2[0][0], pts2[0][1]);
        for (let i = 1; i < pts2.length; i++) ctx.lineTo(pts2[i][0], pts2[i][1]);
        ctx.closePath();
        ctx.strokeStyle = isWalker ? '#111827' : isHover ? '#ffffff' : isHome ? '#ffffff' : 'rgba(15,23,42,0.85)';
        ctx.lineWidth = isWalker || isHome ? 2.6 : 1.9;
        ctx.stroke();
      }
      if (t.c3[2] > 0) hitList.push({ word: t.word, color: t.color, pts: pts2 });
    }

    // Highlighted generator geometric overlay (sphere axis or mirror plane)
    if (highlightedGenEdge && highlightedGenEdge.overlay) {
      const ov = highlightedGenEdge.overlay;
      const stroke = highlightedGenEdge.stroke || '#ffffff';
      if (ov.kind === 'sphere-axis') {
        for (const sgn of [1, -1]) {
          const v = rot3Apply(sphereRot, ov.axis.map((x) => x * sgn));
          if (v[2] > -0.05) {
            const px = cx + v[0] * R;
            const py = cy - v[1] * R;
            ctx.beginPath();
            ctx.arc(px, py, 9, 0, 2 * Math.PI);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(px, py, 6.5, 0, 2 * Math.PI);
            ctx.fillStyle = stroke;
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 10px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(ov.order || ''), px, py + 0.5);
          }
        }
      } else if (ov.kind === 'sphere-mirror') {
        const n = ov.normal;
        const ref = Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
        const u1 = sNorm(sCross(n, ref));
        const u2 = sNorm(sCross(n, u1));
        ctx.save();
        ctx.lineCap = 'round';
        for (const pass of [{ color: '#ffffff', width: 5 }, { color: stroke, width: 2.6 }]) {
          ctx.beginPath();
          let pen = false;
          for (let i = 0; i <= 72; i++) {
            const a = (2 * Math.PI * i) / 72;
            const ca = Math.cos(a), sa = Math.sin(a);
            const pt = [u1[0] * ca + u2[0] * sa, u1[1] * ca + u2[1] * sa, u1[2] * ca + u2[2] * sa];
            const v = rot3Apply(sphereRot, pt);
            if (v[2] >= 0) {
              const px = cx + v[0] * R;
              const py = cy - v[1] * R;
              if (!pen) { ctx.moveTo(px, py); pen = true; }
              else ctx.lineTo(px, py);
            } else {
              pen = false;
            }
          }
          ctx.strokeStyle = pass.color;
          ctx.lineWidth = pass.width;
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, 2 * Math.PI);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    return { hitList, tileCount: tiles.length };
  }

  // 2D (Hyperbolic disc OR Euclidean)
  const scale =
    geom.kind === 'hyperbolic'
      ? minDim * 0.455
      : geom.fam === 'rosette'
        ? minDim * 0.43
        : geom.fam === 'frieze'
          ? cssW * 0.145
          : minDim * 0.255;

  const mapPt = (p) => [cx + p[0] * scale, cy - p[1] * scale];

  ctx.save();
  if (geom.kind === 'hyperbolic' || geom.fam === 'rosette') {
    const R = geom.kind === 'hyperbolic' ? scale : scale * 1.02;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, 2 * Math.PI);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.clip();
  } else {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, cssW, cssH);
  }

  // Edge midpoint registry for smart seam emphasis
  const edgeColors = new Map();
  const qScale = geom.kind === 'hyperbolic' ? 280 : 180;
  for (const t of tiles) {
    const m = t.pts.length;
    for (let i = 0; i < m; i++) {
      const k = quantEdge2D(t.pts[i], t.pts[(i + 1) % m], qScale);
      if (!edgeColors.has(k)) edgeColors.set(k, new Set());
      edgeColors.get(k).add(t.color);
    }
  }

  // Fill tiles
  for (const t of tiles) {
    const col = PALETTE[t.color % PALETTE.length];
    ctx.beginPath();
    const p0 = mapPt(t.pts[0]);
    ctx.moveTo(p0[0], p0[1]);
    for (let i = 0; i < t.pts.length; i++) {
      const a = t.pts[i];
      const b = t.pts[(i + 1) % t.pts.length];
      if (geom.kind === 'hyperbolic') {
        drawGeodesicEdge(ctx, a, b, mapPt);
      } else {
        const qb = mapPt(b);
        ctx.lineTo(qb[0], qb[1]);
      }
    }
    ctx.closePath();
    ctx.fillStyle = col.hex;
    ctx.fill();

    hitList.push({ word: t.word, color: t.color, pts: t.pts.map(mapPt) });
  }

  // Seams pass
  for (const t of tiles) {
    const m = t.pts.length;
    for (let i = 0; i < m; i++) {
      const a = t.pts[i];
      const b = t.pts[(i + 1) % m];
      const k = quantEdge2D(a, b, qScale);
      const s = edgeColors.get(k);
      const diff = s && s.size > 1;
      if (!diff && hideSameSeams) continue;
      ctx.beginPath();
      const qa = mapPt(a);
      ctx.moveTo(qa[0], qa[1]);
      if (geom.kind === 'hyperbolic') {
        drawGeodesicEdge(ctx, a, b, mapPt);
      } else {
        const qb = mapPt(b);
        ctx.lineTo(qb[0], qb[1]);
      }
      ctx.strokeStyle = diff ? 'rgba(15,23,42,0.78)' : 'rgba(255,255,255,0.22)';
      ctx.lineWidth = diff ? 1.4 : 0.65;
      ctx.stroke();
    }
  }

  // Motif dots
  if (showMotifs) {
    for (const t of tiles) {
      const mp = mapPt(t.motif);
      const cp = mapPt(t.center);
      const dist = Math.hypot(mp[0] - cp[0], mp[1] - cp[1]);
      const rad = Math.max(1.2, Math.min(3.2, dist * 0.28));
      ctx.beginPath();
      ctx.arc(mp[0], mp[1], rad, 0, 2 * Math.PI);
      ctx.fillStyle = 'rgba(255,255,255,0.74)';
      ctx.fill();
    }
  }

  // Special overlays: H-domain, Home tile, Walker tile, Hover tile
  const strokeTile = (t, stroke, width, dash = []) => {
    ctx.save();
    ctx.setLineDash(dash);
    ctx.beginPath();
    const q0 = mapPt(t.pts[0]);
    ctx.moveTo(q0[0], q0[1]);
    for (let i = 0; i < t.pts.length; i++) {
      const a = t.pts[i];
      const b = t.pts[(i + 1) % t.pts.length];
      if (geom.kind === 'hyperbolic') drawGeodesicEdge(ctx, a, b, mapPt);
      else {
        const qb = mapPt(b);
        ctx.lineTo(qb[0], qb[1]);
      }
    }
    ctx.closePath();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  };

  for (const t of tiles) {
    if (showHDomain && orbitKeySet.has(t.key)) {
      strokeTile(t, 'rgba(15,23,42,0.88)', 2.0, [4, 3]);
    }
    if (t.word === '') {
      strokeTile(t, '#ffffff', 2.8);
      strokeTile(t, '#18181b', 1.3);
    }
    if (walkerKey !== null && t.key === walkerKey) {
      strokeTile(t, '#ffffff', 3.4);
      strokeTile(t, '#0f766e', 2.0);
    }
    if (hoverWord !== null && t.word === hoverWord) {
      strokeTile(t, '#ffffff', 2.4);
    }
  }

  // Highlighted generator geometric overlay (2D Euclidean or Poincaré disc)
  if (highlightedGenEdge && highlightedGenEdge.overlay) {
    const ov = highlightedGenEdge.overlay;
    const stroke = highlightedGenEdge.stroke || '#18181b';
    ctx.save();
    ctx.lineCap = 'round';
    if (ov.kind === 'point') {
      const [px, py] = mapPt(ov.center);
      ctx.beginPath();
      ctx.arc(px, py, 9.5, 0, 2 * Math.PI);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, 2 * Math.PI);
      ctx.fillStyle = stroke;
      ctx.fill();
      if (ov.order) {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(ov.order), px, py + 0.5);
      }
    } else if (ov.kind === 'line') {
      const a = mapPt([ov.p[0] - 4 * ov.d[0], ov.p[1] - 4 * ov.d[1]]);
      const b = mapPt([ov.p[0] + 4 * ov.d[0], ov.p[1] + 4 * ov.d[1]]);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.stroke();
      if (ov.glide) ctx.setLineDash([7, 5]);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    } else if (ov.kind === 'shift') {
      const a = mapPt(geom.center);
      const b = mapPt([geom.center[0] + ov.vec[0], geom.center[1] + ov.vec[1]]);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5.5;
      ctx.stroke();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.8;
      ctx.stroke();
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      ctx.beginPath();
      ctx.moveTo(b[0], b[1]);
      ctx.lineTo(b[0] - 9 * Math.cos(ang - 0.45), b[1] - 9 * Math.sin(ang - 0.45));
      ctx.lineTo(b[0] - 9 * Math.cos(ang + 0.45), b[1] - 9 * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fillStyle = stroke;
      ctx.fill();
    } else if (ov.kind === 'hyp-line') {
      const a = mapPt(ov.p1);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      drawGeodesicEdge(ctx, ov.p1, ov.p2, mapPt);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();

  if (geom.kind === 'hyperbolic') {
    ctx.beginPath();
    ctx.arc(cx, cy, scale, 0, 2 * Math.PI);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  return { hitList, tileCount: tiles.length };
}

export function hitTestTiling(hitList, x, y) {
  for (let i = hitList.length - 1; i >= 0; i--) {
    if (pointInPoly([x, y], hitList[i].pts)) {
      return hitList[i];
    }
  }
  return null;
}
