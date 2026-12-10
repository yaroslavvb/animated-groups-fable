// geom.js — Exact Euclidean (E(2)), Spherical (O(3)), and Hyperbolic (O(2,1)) realizations,
// chiral fundamental domains, BFS tilings, geometric overlays, step tracer, and algebraic proof verifier.
// Left-to-right composition invariant: (x * y)(p) = y(x(p)), so eval(x + y) = mul(M_y, M_x).

// ---------------- 2D Affine Helpers ([a, b, c, d, tx, ty]) ----------------

function affId() {
  return [1, 0, 0, 1, 0, 0];
}

function affMul(B, A) {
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
  const invD = 1 / det;
  const a = M[3] * invD;
  const b = -M[1] * invD;
  const c = -M[2] * invD;
  const d = M[0] * invD;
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

function affDiff(A, B) {
  let e = 0;
  for (let i = 0; i < 6; i++) e = Math.max(e, Math.abs(A[i] - B[i]));
  return e;
}

function affDet(M) {
  return M[0] * M[3] - M[1] * M[2];
}

function mirror2dMatrix(p, d) {
  const len = Math.hypot(d[0], d[1]) || 1;
  const dx = d[0] / len;
  const dy = d[1] / len;
  const r00 = 2 * dx * dx - 1;
  const r01 = 2 * dx * dy;
  const r11 = 2 * dy * dy - 1;
  return [
    r00,
    r01,
    r01,
    r11,
    p[0] - (r00 * p[0] + r01 * p[1]),
    p[1] - (r01 * p[0] + r11 * p[1]),
  ];
}

// ---------------- 3x3 Matrix Helpers (O(3) & O(2,1)) ----------------

function m3Id() {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

function m3Mul(B, A) {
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

function m3Inv(M, metric) {
  const s = [1, 1, metric];
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = s[r] * M[c * 3 + r] * s[c];
    }
  }
  return out;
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

function m3Diff(A, B) {
  let e = 0;
  for (let i = 0; i < 9; i++) e = Math.max(e, Math.abs(A[i] - B[i]));
  return e;
}

function m3Det(M) {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

function m3Trace(M) {
  return M[0] + M[4] + M[8];
}

function reflMatrix3(n, metric) {
  const s = [1, 1, metric];
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = (r === c ? 1 : 0) - 2 * n[r] * n[c] * s[c];
    }
  }
  return out;
}

// ---------------- Vector & Projection Helpers ----------------

function sDot(u, v) {
  return u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
}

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

function hDot(u, v) {
  return u[0] * v[0] + u[1] * v[1] - u[2] * v[2];
}

function hCross(u, v) {
  return [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    -(u[0] * v[1] - u[1] * v[0]),
  ];
}

function isLightlike(v) {
  const q = v[2] * v[2] - v[0] * v[0] - v[1] * v[1];
  return Math.abs(q) < 1e-7 * (1 + v[2] * v[2]);
}

function normTimelike(v) {
  const s = v[2] < 0 ? -1 : 1;
  const v2 = [v[0] * s, v[1] * s, v[2] * s];
  const q = v2[2] * v2[2] - v2[0] * v2[0] - v2[1] * v2[1];
  if (q <= 1e-10) {
    const len = v2[2] || Math.hypot(v2[0], v2[1]) || 1;
    return [v2[0] / len, v2[1] / len, 1];
  }
  const nrm = Math.sqrt(q);
  return [v2[0] / nrm, v2[1] / nrm, v2[2] / nrm];
}

function normSpacelike(v) {
  const nrm = Math.sqrt(Math.max(1e-14, v[0] * v[0] + v[1] * v[1] - v[2] * v[2]));
  return [v[0] / nrm, v[1] / nrm, v[2] / nrm];
}

function hyperToDisc(v) {
  if (isLightlike(v)) {
    const s = v[2] < 0 ? -1 : 1;
    const t = Math.abs(v[2]) || Math.hypot(v[0], v[1]) || 1;
    return [(v[0] * s) / t, (v[1] * s) / t];
  }
  const d = 1 + v[2];
  return [v[0] / d, v[1] / d];
}

function snapCoord(v) {
  return Math.round((v + 3.1415926e-7) * 1e4);
}

// ---------------- Triangle & Quadrilateral Normals ----------------

function makeSphereTriangleNormals(p, q, r) {
  // Angles: (a,b)=pi/p, (a,c)=pi/q, (b,c)=pi/r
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

function makeHyperTriangleNormals(p, q, r) {
  // Angles: (a,b)=pi/p, (a,c)=pi/q, (b,c)=pi/r
  const thAB = Math.PI / p;
  const thAC = Math.PI / q;
  const thBC = Math.PI / r;
  const na = [0, -1, 0];
  const nb = [-Math.sin(thAB), Math.cos(thAB), 0];
  const cy = Math.cos(thAC);
  const cx = (Math.cos(thBC) + Math.cos(thAB) * cy) / Math.sin(thAB);
  const cz = Math.sqrt(Math.max(0, cx * cx + cy * cy - 1));
  const nc = [cx, cy, cz];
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

// ---------------- Chiral Motif Construction ----------------

function buildMotif2D(pts, center) {
  let minEdgeDist = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const vx = b[0] - a[0];
    const vy = b[1] - a[1];
    const len = Math.hypot(vx, vy) || 1;
    const dist = Math.abs((center[0] - a[0]) * (-vy) + (center[1] - a[1]) * vx) / len;
    if (dist < minEdgeDist) minEdgeDist = dist;
  }
  const s = Math.max(0.03, minEdgeDist * 0.48);
  const [cx, cy] = center;
  const p0 = [cx - 0.45 * s, cy - 0.65 * s];
  const p1 = [cx - 0.45 * s, cy + 0.72 * s];
  const p3 = [cx + 0.68 * s, cy + 0.28 * s];
  return { stem: [p0, p1], arm: [p1, p3] };
}

function buildMotifHyper3D(verts3D, center3D) {
  // Compute minimum hyperbolic distance from center3D to polygon geodesic sides
  let minDist = Infinity;
  for (let i = 0; i < verts3D.length; i++) {
    const u = verts3D[i];
    const v = verts3D[(i + 1) % verts3D.length];
    const cr = hCross(u, v);
    const n2 = hDot(cr, cr);
    if (n2 <= 1e-12) continue;
    const n = normSpacelike(cr);
    const d = Math.asinh(Math.abs(hDot(center3D, n)));
    if (d < minDist) minDist = d;
  }
  const s = Math.max(0.025, Math.min(0.28, minDist * 0.48));
  const raw = [
    verts3D[0][0] - center3D[0],
    verts3D[0][1] - center3D[1],
    verts3D[0][2] - center3D[2],
  ];
  const proj = hDot(raw, center3D);
  const t1 = [raw[0] + proj * center3D[0], raw[1] + proj * center3D[1], raw[2] + proj * center3D[2]];
  const e1 = normSpacelike(t1);
  const e2 = normSpacelike(hCross(center3D, e1));

  const lift = (dx, dy) =>
    normTimelike([
      center3D[0] + dx * e1[0] + dy * e2[0],
      center3D[1] + dx * e1[1] + dy * e2[1],
      center3D[2] + dx * e1[2] + dy * e2[2],
    ]);

  const p0 = lift(-0.45 * s, -0.65 * s);
  const p1 = lift(-0.45 * s, 0.72 * s);
  const p3 = lift(0.68 * s, 0.28 * s);
  return { stem3D: [p0, p1], arm3D: [p1, p3] };
}

function buildMotifSphere3D(verts3D, center3D) {
  let minAng = Infinity;
  for (let i = 0; i < verts3D.length; i++) {
    const u = verts3D[i];
    const v = verts3D[(i + 1) % verts3D.length];
    const cr = sCross(u, v);
    const len = Math.hypot(cr[0], cr[1], cr[2]);
    if (len < 1e-10) continue;
    const n = [cr[0] / len, cr[1] / len, cr[2] / len];
    const ang = Math.asin(Math.min(1, Math.abs(sDot(center3D, n))));
    if (ang < minAng) minAng = ang;
  }
  const s = Math.max(0.03, Math.min(0.25, minAng * 0.48));
  const raw = [
    verts3D[0][0] - center3D[0],
    verts3D[0][1] - center3D[1],
    verts3D[0][2] - center3D[2],
  ];
  const d = sDot(raw, center3D);
  const e1 = sNorm([raw[0] - d * center3D[0], raw[1] - d * center3D[1], raw[2] - d * center3D[2]]);
  const e2 = sNorm(sCross(center3D, e1));

  const lift = (dx, dy) =>
    sNorm([
      center3D[0] + dx * e1[0] + dy * e2[0],
      center3D[1] + dx * e1[1] + dy * e2[1],
      center3D[2] + dx * e1[2] + dy * e2[2],
    ]);

  const p0 = lift(-0.45 * s, -0.65 * s);
  const p1 = lift(-0.45 * s, 0.72 * s);
  const p3 = lift(0.68 * s, 0.28 * s);
  return { stem3D: [p0, p1], arm3D: [p1, p3] };
}

// ---------------- Overlay Extraction ----------------

function hypGeodesicEndpoints(n) {
  const l2 = n[0] * n[0] + n[1] * n[1];
  const d0 = n[2] / l2;
  const bx = n[0] * d0;
  const by = n[1] * d0;
  const h = Math.sqrt(Math.max(0, 1 - bx * bx - by * by));
  const l = Math.sqrt(l2);
  const tx = -n[1] / l;
  const ty = n[0] / l;
  return {
    p1: [bx + h * tx, by + h * ty],
    p2: [bx - h * tx, by - h * ty],
  };
}

function extractEuclideanOverlay(M, center2D) {
  const [a, b, c, d, tx, ty] = M;
  const det = a * d - b * c;
  if (det > 0) {
    const angle = Math.atan2(c, a);
    if (Math.abs(angle) < 1e-6) {
      return {
        type: 'shift-2d',
        from: [...center2D],
        to: affApply(M, center2D),
      };
    }
    const rawK = (2 * Math.PI) / Math.abs(angle);
    const k = Math.round(rawK);
    const order = Math.abs(rawK - k) < 1e-3 && k >= 2 ? k : null;
    const denom = (1 - a) * (1 - d) - b * c;
    const cx = Math.abs(denom) > 1e-8 ? ((1 - d) * tx + b * ty) / denom : 0;
    const cy = Math.abs(denom) > 1e-8 ? (c * tx + (1 - a) * ty) / denom : 0;
    return { type: 'rot-2d', center: [cx, cy], angle, order };
  }

  // Reflection or glide
  const c1 = [a + 1, c];
  const c2 = [b, 1 - a];
  const v = Math.hypot(c1[0], c1[1]) >= Math.hypot(c2[0], c2[1]) ? c1 : c2;
  const vLen = Math.hypot(v[0], v[1]) || 1;
  const dx = v[0] / vLen;
  const dy = v[1] / vLen;
  const nx = -dy;
  const ny = dx;
  const s = tx * dx + ty * dy;
  const tPerp = tx * nx + ty * ny;
  const px0 = 0.5 * tPerp * nx;
  const py0 = 0.5 * tPerp * ny;
  const proj = (center2D[0] - px0) * dx + (center2D[1] - py0) * dy;
  const p = [px0 + proj * dx, py0 + proj * dy];
  if (Math.abs(s) < 1e-5) {
    return { type: 'mirror-2d', p, d: [dx, dy] };
  }
  return {
    type: 'glide-2d',
    p,
    d: [dx, dy],
    from: p,
    to: [p[0] + s * dx, p[1] + s * dy],
  };
}

function findMatrixOrder(M, mul, idMat, errFn, maxOrd = 16) {
  let pow = idMat();
  for (let k = 1; k <= maxOrd; k++) {
    pow = mul(M, pow);
    if (errFn(pow) < 1e-5) return k;
  }
  return null;
}

function extractHyperbolicOverlay(M, center3D) {
  const det = m3Det(M);
  const tr = m3Trace(M);
  const ord = findMatrixOrder(M, m3Mul, m3Id, m3Err, 16);

  if (det > 0 && ord !== null) {
    // Elliptic rotation: find timelike fixed point
    let sum = [0, 0, 0];
    let p = center3D;
    for (let k = 0; k < ord; k++) {
      sum = [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]];
      p = m3Vec(M, p);
    }
    const v = normTimelike(sum);
    const center = hyperToDisc(v);
    // Signed angle in tangent plane at v
    const raw = [1, 0, 0];
    const pr = hDot(raw, v);
    const t = [raw[0] + pr * v[0], raw[1] + pr * v[1], raw[2] + pr * v[2]];
    const e1 = hDot(t, t) > 1e-8 ? normSpacelike(t) : normSpacelike([0, 1, 0]);
    const e2 = normSpacelike(hCross(v, e1));
    const me1 = m3Vec(M, e1);
    const angle = Math.atan2(hDot(me1, e2), hDot(me1, e1));
    return { type: 'rot-hyp', center, angle, order: ord };
  }

  if (det < 0 && ord === 2) {
    // Reflection across spacelike normal n
    let n = [1, 0, 0];
    for (const u of [center3D, [0, 0, 1], [0.4, 0.1, Math.sqrt(1.17)], [0.1, 0.4, Math.sqrt(1.17)]]) {
      const mu = m3Vec(M, u);
      const diff = [u[0] - mu[0], u[1] - mu[1], u[2] - mu[2]];
      const n2 = hDot(diff, diff);
      if (n2 > 1e-6) {
        n = normSpacelike(diff);
        break;
      }
    }
    const { p1, p2 } = hypGeodesicEndpoints(n);
    return { type: 'mirror-hyp', p1, p2 };
  }

  if (det > 0 && ord === null && Math.abs(tr - 3) < 1e-4) {
    // Parabolic cusp transformation: (M - I)^2 * u spans the unique null eigenvector
    const N = [
      M[0] - 1, M[1], M[2],
      M[3], M[4] - 1, M[5],
      M[6], M[7], M[8] - 1,
    ];
    const N2 = m3Mul(N, N);
    let c = [0, 0, 0];
    for (const u of [center3D, [0, 0, 1], [1, 0, 0], [0, 1, 0]]) {
      const v = m3Vec(N2, u);
      if (Math.hypot(v[0], v[1], v[2]) > 1e-7) {
        c = v;
        break;
      }
    }
    if (c[2] < 0) c = c.map((x) => -x);
    const norm = Math.hypot(c[0], c[1]) || 1;
    const cusp = [c[0] / norm, c[1] / norm];
    return {
      type: 'parabolic-hyp',
      cusp,
      from: hyperToDisc(center3D),
      to: hyperToDisc(m3Vec(M, center3D)),
    };
  }

  // Hyperbolic translation (det > 0) or glide reflection (det < 0)
  const M2 = m3Mul(M, M);
  const M2inv = m3Inv(M2, -1);
  const K = M2.map((x, i) => x - M2inv[i]);
  const cols = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((u) => m3Vec(K, u));
  let best = [1, 0, 0];
  let bestN2 = -1;
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      const cr = hCross(cols[i], cols[j]);
      const n2 = hDot(cr, cr);
      if (n2 > bestN2) {
        bestN2 = n2;
        best = cr;
      }
    }
  }
  const n = normSpacelike(best);
  const { p1, p2 } = hypGeodesicEndpoints(n);
  const proj = normTimelike([
    center3D[0] - hDot(center3D, n) * n[0],
    center3D[1] - hDot(center3D, n) * n[1],
    center3D[2] - hDot(center3D, n) * n[2],
  ]);
  const to3 = m3Vec(M, proj);
  return {
    type: 'axis-hyp',
    p1,
    p2,
    from: hyperToDisc(proj),
    to: hyperToDisc(to3),
    glide: det < 0,
  };
}

function extractSphericalOverlay(M, center3D) {
  const det = m3Det(M);
  const ord = findMatrixOrder(M, m3Mul, m3Id, m3Err, 16) || 2;

  if (det > 0) {
    let best = [0, 0, 1];
    let bestLen = -1;
    for (const u of [center3D, [0, 0, 1], [1, 0, 0], [0, 1, 0]]) {
      let sum = [0, 0, 0];
      let p = u;
      for (let k = 0; k < ord; k++) {
        sum = [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]];
        p = m3Vec(M, p);
      }
      const len = Math.hypot(sum[0], sum[1], sum[2]);
      if (len > bestLen) {
        bestLen = len;
        best = [sum[0] / (len || 1), sum[1] / (len || 1), sum[2] / (len || 1)];
      }
    }
    if (sDot(best, center3D) < 0) best = best.map((x) => -x);
    return { type: 'rot-sph', axis: best, order: ord, rotorefl: false };
  }

  if (ord === 2) {
    let best = [0, 0, 1];
    let bestLen = -1;
    for (const u of [center3D, [1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      const mu = m3Vec(M, u);
      const d = [u[0] - mu[0], u[1] - mu[1], u[2] - mu[2]];
      const len = Math.hypot(d[0], d[1], d[2]);
      if (len > bestLen) {
        bestLen = len;
        best = [d[0] / (len || 1), d[1] / (len || 1), d[2] / (len || 1)];
      }
    }
    return { type: 'mirror-sph', normal: best };
  }

  // Rotoreflection (e.g. S6, S10): axis is eigenvector with eigenvalue -1
  let best = [0, 0, 1];
  let bestLen = -1;
  for (const u of [center3D, [0, 0, 1], [1, 0, 0], [0, 1, 0]]) {
    let sum = [0, 0, 0];
    let p = u;
    for (let k = 0; k < ord; k++) {
      const sgn = k % 2 === 0 ? 1 : -1;
      sum = [sum[0] + sgn * p[0], sum[1] + sgn * p[1], sum[2] + sgn * p[2]];
      p = m3Vec(M, p);
    }
    const len = Math.hypot(sum[0], sum[1], sum[2]);
    if (len > bestLen) {
      bestLen = len;
      best = [sum[0] / (len || 1), sum[1] / (len || 1), sum[2] / (len || 1)];
    }
  }
  if (sDot(best, center3D) < 0) best = best.map((x) => -x);
  return { type: 'rot-sph', axis: best, order: ord, rotorefl: true };
}

// ---------------- Word Evaluation ----------------

function makeEvaluator(mats, mul, idMat, invFn) {
  return (word) => {
    let acc = idMat();
    if (!word || word === 'e') return acc;
    for (let i = 0; i < word.length; i++) {
      const ch = word[i];
      const lo = ch.toLowerCase();
      const base = mats[lo];
      if (!base) throw new Error(`Unknown generator symbol '${ch}' in word '${word}'`);
      const stepM = ch === lo ? base : invFn(base);
      acc = mul(stepM, acc);
    }
    return acc;
  };
}

// ---------------- Group Builders ----------------

function buildEuclideanModel(group) {
  // Only *632 is Euclidean among the 20 groups
  const a = mirror2dMatrix([0, 0], [1, 0]); // y = 0
  const b = mirror2dMatrix([0.75, 0], [0, 1]); // x = 0.75
  const c = mirror2dMatrix([0, 0], [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)]); // 30 deg
  const origMats = { a, b, c };

  const verts = [
    [0, 0],
    [0.75, 0],
    [0.75, 0.75 / Math.sqrt(3)],
  ];
  const center = [
    (verts[0][0] + verts[1][0] + verts[2][0]) / 3,
    (verts[0][1] + verts[1][1] + verts[2][1]) / 3,
  ];
  const motif = buildMotif2D(verts, center);

  const evalOrigWord = makeEvaluator(origMats, affMul, affId, affInv);
  const redMats = {};
  for (const spec of group.redSpecs) {
    redMats[spec.sym] = evalOrigWord(spec.word);
  }
  const evalRedWord = makeEvaluator(redMats, affMul, affId, affInv);

  const keyOf = (M) => {
    const p0 = affApply(M, center);
    const p1 = affApply(M, motif.stem[1]);
    return `${snapCoord(p0[0])},${snapCoord(p0[1])},${snapCoord(p1[0])},${snapCoord(p1[1])}`;
  };

  const transformDomain = (M) => ({
    pts: verts.map((pt) => affApply(M, pt)),
    center: affApply(M, center),
    motif: {
      stem: motif.stem.map((pt) => affApply(M, pt)),
      arm: motif.arm.map((pt) => affApply(M, pt)),
    },
  });

  // BFS tiling around D
  const id = affId();
  const seen = new Map([[keyOf(id), true]]);
  const tiles = [];
  const queue = [{ word: '', M: id, key: keyOf(id) }];
  const maxTiles = 140;
  const maxR = 3.2;
  let head = 0;

  while (head < queue.length && tiles.length < maxTiles) {
    const cur = queue[head++];
    const dom = transformDomain(cur.M);
    if (Math.hypot(dom.center[0], dom.center[1]) > maxR) continue;
    tiles.push({
      key: cur.key,
      word: cur.word,
      M: cur.M,
      pts: dom.pts,
      center: dom.center,
      motif: dom.motif,
      parity: affDet(cur.M) > 0 ? 1 : -1,
    });

    for (const spec of group.origSpecs) {
      const g = spec.sym;
      const nxtM = affMul(cur.M, origMats[g]);
      const nc = affApply(nxtM, center);
      if (Math.hypot(nc[0], nc[1]) > maxR * 1.15) continue;
      const k = keyOf(nxtM);
      if (!seen.has(k)) {
        seen.set(k, true);
        queue.push({ word: g + cur.word, M: nxtM, key: k });
      }
    }
  }

  const origOverlays = {};
  for (const spec of group.origSpecs) {
    origOverlays[spec.sym] = extractEuclideanOverlay(origMats[spec.sym], center);
  }
  const redOverlays = {};
  for (const spec of group.redSpecs) {
    redOverlays[spec.sym] = extractEuclideanOverlay(redMats[spec.sym], center);
  }

  return {
    kind: 'euclidean',
    origMats,
    redMats,
    origOverlays,
    redOverlays,
    domain: { pts: verts, center, motif },
    tiles,
    evalOrigWord,
    evalRedWord,
    keyOf,
    transformDomain,
    mul: affMul,
    idMat: affId,
    invFn: affInv,
    errFn: affErr,
    diffFn: affDiff,
  };
}

function buildSphericalModel(group) {
  const refl = (n) => reflMatrix3(n, 1);
  let p, q, r;
  if (group.id === '*532') {
    p = 5; q = 3; r = 2;
  } else if (group.id === '*432') {
    p = 4; q = 2; r = 3;
  } else if (group.id === '*332') {
    p = 2; q = 3; r = 3;
  } else if (group.id === '*225') {
    p = 5; q = 2; r = 2;
  } else if (group.id === '*223') {
    p = 3; q = 2; r = 2;
  } else {
    throw new Error(`Unsupported spherical group ${group.id}`);
  }

  const { na, nb, nc } = makeSphereTriangleNormals(p, q, r);
  const origMats = { a: refl(na), b: refl(nb), c: refl(nc) };

  let vAB = sNorm(sCross(na, nb));
  let vBC = sNorm(sCross(nb, nc));
  let vCA = sNorm(sCross(nc, na));
  if (sDot(vAB, vBC) < 0) vBC = vBC.map((x) => -x);
  if (sDot(vAB, vCA) < 0) vCA = vCA.map((x) => -x);
  const verts3D = [vAB, vBC, vCA];
  const center3D = sNorm([
    vAB[0] + vBC[0] + vCA[0],
    vAB[1] + vBC[1] + vCA[1],
    vAB[2] + vBC[2] + vCA[2],
  ]);
  const { stem3D, arm3D } = buildMotifSphere3D(verts3D, center3D);
  const motif = { stem: stem3D, arm: arm3D };

  const invSph = (M) => m3Inv(M, 1);
  const evalOrigWord = makeEvaluator(origMats, m3Mul, m3Id, invSph);
  const redMats = {};
  for (const spec of group.redSpecs) {
    redMats[spec.sym] = evalOrigWord(spec.word);
  }
  const evalRedWord = makeEvaluator(redMats, m3Mul, m3Id, invSph);

  const keyOf = (M) => {
    const p0 = m3Vec(M, center3D);
    const p1 = m3Vec(M, stem3D[1]);
    return `${snapCoord(p0[0])},${snapCoord(p0[1])},${snapCoord(p0[2])},${snapCoord(p1[0])},${snapCoord(p1[1])},${snapCoord(p1[2])}`;
  };

  const transformDomain = (M) => ({
    pts: verts3D.map((v) => m3Vec(M, v)),
    center: m3Vec(M, center3D),
    motif: {
      stem: stem3D.map((v) => m3Vec(M, v)),
      arm: arm3D.map((v) => m3Vec(M, v)),
    },
  });

  const id = m3Id();
  const seen = new Map([[keyOf(id), true]]);
  const tiles = [];
  const queue = [{ word: '', M: id, key: keyOf(id) }];
  let head = 0;

  while (head < queue.length && tiles.length < 160) {
    const cur = queue[head++];
    const dom = transformDomain(cur.M);
    tiles.push({
      key: cur.key,
      word: cur.word,
      M: cur.M,
      pts: dom.pts,
      center: dom.center,
      motif: dom.motif,
      parity: m3Det(cur.M) > 0 ? 1 : -1,
    });

    for (const spec of group.origSpecs) {
      const g = spec.sym;
      const nxtM = m3Mul(cur.M, origMats[g]);
      const k = keyOf(nxtM);
      if (!seen.has(k)) {
        seen.set(k, true);
        queue.push({ word: g + cur.word, M: nxtM, key: k });
      }
    }
  }

  const origOverlays = {};
  for (const spec of group.origSpecs) {
    origOverlays[spec.sym] = extractSphericalOverlay(origMats[spec.sym], center3D);
  }
  const redOverlays = {};
  for (const spec of group.redSpecs) {
    redOverlays[spec.sym] = extractSphericalOverlay(redMats[spec.sym], center3D);
  }

  return {
    kind: 'spherical',
    origMats,
    redMats,
    origOverlays,
    redOverlays,
    domain: { pts: verts3D, center: center3D, motif },
    tiles,
    evalOrigWord,
    evalRedWord,
    keyOf,
    transformDomain,
    mul: m3Mul,
    idMat: m3Id,
    invFn: invSph,
    errFn: m3Err,
    diffFn: m3Diff,
  };
}

function buildHyperbolicModel(group) {
  const refl = (n) => reflMatrix3(n, -1);
  const comp = (...ms) => ms.reduce((acc, m) => m3Mul(m, acc), m3Id());
  const idStr = group.id;

  let origMats;
  let verts3D;
  let center3D;

  if (idStr === '*237' || idStr === '*238' || idStr === '*245' || idStr === '*552' || idStr === '*433' || idStr === '*335') {
    const params = {
      '*237': [2, 3, 7],
      '*238': [2, 3, 8],
      '*245': [2, 4, 5],
      '*552': [5, 2, 5],
      '*433': [3, 3, 4],
      '*335': [3, 3, 5],
    }[idStr];
    const { na, nb, nc } = makeHyperTriangleNormals(params[0], params[1], params[2]);
    origMats = { a: refl(na), b: refl(nb), c: refl(nc) };
    verts3D = [
      normTimelike(hCross(na, nb)),
      normTimelike(hCross(nb, nc)),
      normTimelike(hCross(nc, na)),
    ];
  } else if (idStr === '*23i') {
    const na = [0, -1, 0];
    const nb = [-1, 0, 0];
    const nc = [0.5, 1, 0.5];
    origMats = { a: refl(na), b: refl(nb), c: refl(nc) };
    const vAB = normTimelike(hCross(na, nb));
    const vBC = normTimelike(hCross(nb, nc));
    const vCA = hCross(nc, na); // [0.5, 0, 0.5], lightlike cusp at [1, 0]
    verts3D = [vAB, vBC, vCA];
    center3D = normTimelike([
      vAB[0] + vBC[0] + vCA[0],
      vAB[1] + vBC[1] + vCA[1],
      vAB[2] + vBC[2] + vCA[2],
    ]);
  } else if (idStr === '2*32') {
    const { na, nb, nc } = makeHyperTriangleNormals(2, 3, 8);
    const ma = refl(na);
    const mb = refl(nb);
    const mc = refl(nc);
    // x = bcbacb (left-to-right)
    const x = comp(mb, mc, mb, ma, mc, mb);
    origMats = { a: ma, c: mc, x };
    const vBC = normTimelike(hCross(nb, nc));
    const vCA = normTimelike(hCross(nc, na));
    const mbVca = m3Vec(mb, vCA);
    const bcbVca = m3Vec(comp(mb, mc, mb), vCA);
    verts3D = [vCA, vBC, bcbVca, mbVca];
  } else if (idStr === '23*') {
    const u = 1.0;
    const v = Math.asinh(0.5 / Math.sinh(u));
    const na = [1, 0, 0];
    const nb = [0, Math.cosh(v), Math.sinh(v)];
    const nc = [Math.cosh(u), 0, Math.sinh(u)];
    const nMirror = [0, 1, 0];
    const ma = refl(na);
    const mb = refl(nb);
    const mc = refl(nc);
    const c = refl(nMirror);
    const a = comp(ma, mb); // half-turn at na ^ nb
    const b = comp(mb, mc); // 3-fold at nb ^ nc
    origMats = { a, b, c };
    const v1 = normTimelike(hCross(na, nMirror));
    const v2 = normTimelike(hCross(nMirror, nc));
    const v3 = normTimelike(hCross(nc, nb));
    verts3D = [v1, v2, v3, m3Vec(mb, v2), m3Vec(mb, v1)];
  } else if (idStr === '2223' || idStr === '2225') {
    const q = idStr === '2223' ? 3 : 5;
    const { na, nb, nc, nd } = makeLambertNormals(q);
    const ma = refl(na);
    const mb = refl(nb);
    const mc = refl(nc);
    const md = refl(nd);
    const a = comp(mc, ma); // half-turn at na ^ nc
    const b = comp(mb, mc); // half-turn at nc ^ nb
    const c = comp(md, mb); // half-turn at nb ^ nd
    origMats = { a, b, c };
    const vDA = normTimelike(hCross(nd, na));
    const vCB = normTimelike(hCross(nc, nb));
    const vBD = normTimelike(hCross(nb, nd));
    verts3D = [vDA, vBD, vCB, m3Vec(ma, vCB), m3Vec(ma, vBD)];
  } else if (idStr === '*2223' || idStr === '*2225') {
    const q = idStr === '*2223' ? 3 : 5;
    const { na, nb, nc, nd } = makeLambertNormals(q);
    origMats = { a: refl(na), b: refl(nb), c: refl(nc), d: refl(nd) };
    verts3D = [
      normTimelike(hCross(nd, na)),
      normTimelike(hCross(na, nc)),
      normTimelike(hCross(nc, nb)),
      normTimelike(hCross(nb, nd)),
    ];
  } else if (idStr === '*2233') {
    const { na, nb, nc, nd } = makeSaccheriNormals(3);
    origMats = { a: refl(na), b: refl(nb), c: refl(nc), d: refl(nd) };
    verts3D = [
      normTimelike(hCross(nd, na)),
      normTimelike(hCross(na, nc)),
      normTimelike(hCross(nc, nb)),
      normTimelike(hCross(nb, nd)),
    ];
  } else {
    throw new Error(`Unsupported hyperbolic group ${idStr}`);
  }

  if (!center3D) {
    const sum = verts3D.reduce((acc, v) => [acc[0] + v[0], acc[1] + v[1], acc[2] + v[2]], [0, 0, 0]);
    center3D = normTimelike(sum);
  }
  const { stem3D, arm3D } = buildMotifHyper3D(verts3D, center3D);

  const invHyp = (M) => m3Inv(M, -1);
  const evalOrigWord = makeEvaluator(origMats, m3Mul, m3Id, invHyp);
  const redMats = {};
  for (const spec of group.redSpecs) {
    redMats[spec.sym] = evalOrigWord(spec.word);
  }
  const evalRedWord = makeEvaluator(redMats, m3Mul, m3Id, invHyp);

  const keyOf = (M) => {
    const p0 = hyperToDisc(m3Vec(M, center3D));
    const p1 = hyperToDisc(m3Vec(M, stem3D[1]));
    return `${snapCoord(p0[0])},${snapCoord(p0[1])},${snapCoord(p1[0])},${snapCoord(p1[1])}`;
  };

  const transformDomain = (M) => ({
    pts: verts3D.map((v) => hyperToDisc(m3Vec(M, v))),
    center: hyperToDisc(m3Vec(M, center3D)),
    motif: {
      stem: stem3D.map((v) => hyperToDisc(m3Vec(M, v))),
      arm: arm3D.map((v) => hyperToDisc(m3Vec(M, v))),
    },
  });

  const domain = transformDomain(m3Id());

  // Neighbor step matrices: include both g and g^-1 for non-involutions so BFS covers all directions
  const bfsSteps = [];
  for (const spec of group.origSpecs) {
    const M = origMats[spec.sym];
    bfsSteps.push({ sym: spec.sym, M });
    const Minv = invHyp(M);
    if (m3Diff(M, Minv) > 1e-6) {
      bfsSteps.push({ sym: spec.sym.toUpperCase(), M: Minv });
    }
  }

  const id = m3Id();
  const seen = new Map([[keyOf(id), true]]);
  const tiles = [];
  const queue = [{ word: '', M: id, key: keyOf(id) }];
  const maxTiles = 140;
  const maxR = 0.965;
  let head = 0;

  while (head < queue.length && tiles.length < maxTiles) {
    const cur = queue[head++];
    const dom = transformDomain(cur.M);
    if (Math.hypot(dom.center[0], dom.center[1]) > maxR) continue;
    tiles.push({
      key: cur.key,
      word: cur.word,
      M: cur.M,
      pts: dom.pts,
      center: dom.center,
      motif: dom.motif,
      parity: m3Det(cur.M) > 0 ? 1 : -1,
    });

    for (const step of bfsSteps) {
      const nxtM = m3Mul(cur.M, step.M);
      const nc = hyperToDisc(m3Vec(nxtM, center3D));
      if (Math.hypot(nc[0], nc[1]) > 0.98) continue;
      const k = keyOf(nxtM);
      if (!seen.has(k)) {
        seen.set(k, true);
        queue.push({ word: step.sym + cur.word, M: nxtM, key: k });
      }
    }
  }

  const origOverlays = {};
  for (const spec of group.origSpecs) {
    origOverlays[spec.sym] = extractHyperbolicOverlay(origMats[spec.sym], center3D);
  }
  const redOverlays = {};
  for (const spec of group.redSpecs) {
    redOverlays[spec.sym] = extractHyperbolicOverlay(redMats[spec.sym], center3D);
  }

  return {
    kind: 'hyperbolic',
    origMats,
    redMats,
    origOverlays,
    redOverlays,
    domain,
    tiles,
    evalOrigWord,
    evalRedWord,
    keyOf,
    transformDomain,
    mul: m3Mul,
    idMat: m3Id,
    invFn: invHyp,
    errFn: m3Err,
    diffFn: m3Diff,
  };
}

// ---------------- Relator Parsing & Verification ----------------

const SUPERSCRIPTS = { '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8' };

function invertWordStr(w) {
  let out = '';
  for (let i = w.length - 1; i >= 0; i--) {
    const ch = w[i];
    const lo = ch.toLowerCase();
    out += ch === lo ? ch.toUpperCase() : lo;
  }
  return out;
}

function expandRelatorExpr(expr) {
  let s = expr.replace(/\s+/g, '').replace(/[²³⁴⁵⁶⁷⁸]/g, (c) => `^${SUPERSCRIPTS[c]}`);
  // Handle commutator [u, v] = u * v * u^-1 * v^-1
  const comm = /^\[([a-zA-Z]+),([a-zA-Z]+)\]$/.exec(s);
  if (comm) {
    const u = comm[1];
    const v = comm[2];
    return u + v + invertWordStr(u) + invertWordStr(v);
  }
  const powParens = /^\(([a-zA-Z]+)\)\^(\d+)$/.exec(s);
  if (powParens) {
    return powParens[1].repeat(Number(powParens[2]));
  }
  const powSingle = /^([a-zA-Z])\^(\d+)$/.exec(s);
  if (powSingle) {
    return powSingle[1].repeat(Number(powSingle[2]));
  }
  return s.replace(/[()]/g, '');
}

function parseRelatorsText(relatorsText) {
  const words = [];
  let hasParabolicCa = false;
  // Split clauses on commas outside [...]
  const clauses = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < relatorsText.length; i++) {
    const ch = relatorsText[i];
    if (ch === '[') depth++;
    else if (ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const part = relatorsText.slice(start, i).trim();
      if (part) clauses.push(part);
      start = i + 1;
    }
  }
  const tail = relatorsText.slice(start).trim();
  if (tail) clauses.push(tail);

  for (const clause of clauses) {
    if (/parabolic/i.test(clause)) {
      hasParabolicCa = true;
      continue;
    }
    const parts = clause.split('=').map((s) => s.trim()).filter((s) => s && s !== '1');
    for (const part of parts) {
      words.push(expandRelatorExpr(part));
    }
  }
  return { words, hasParabolicCa };
}

function checkDomainValidity(realization) {
  const { domain, tiles, kind } = realization;
  if (!domain || !Array.isArray(domain.pts) || domain.pts.length < 3) return false;
  if (!domain.motif || !Array.isArray(domain.motif.stem) || !Array.isArray(domain.motif.arm)) return false;

  // Verify finite coordinates and unique tile keys
  const keys = new Set();
  for (const t of tiles) {
    if (!t.key || keys.has(t.key)) return false;
    keys.add(t.key);
    if (t.parity !== 1 && t.parity !== -1) return false;
    const pts = [...t.pts, t.center, ...t.motif.stem, ...t.motif.arm];
    for (const p of pts) {
      for (const x of p) {
        if (!Number.isFinite(x)) return false;
      }
      if (kind === 'hyperbolic') {
        if (Math.hypot(p[0], p[1]) > 1 + 1e-9) return false;
      } else if (kind === 'spherical') {
        if (Math.abs(Math.hypot(p[0], p[1], p[2]) - 1) > 1e-6) return false;
      }
    }
  }
  return true;
}

// ---------------- Public API ----------------

const realizationCache = new Map();

export function buildRealization(group) {
  if (!group || !group.id) throw new Error('buildRealization(group) requires a valid group object');
  if (realizationCache.has(group.id)) return realizationCache.get(group.id);

  let core;
  if (group.geometry === 'euclidean') core = buildEuclideanModel(group);
  else if (group.geometry === 'spherical') core = buildSphericalModel(group);
  else if (group.geometry === 'hyperbolic') core = buildHyperbolicModel(group);
  else throw new Error(`Unknown geometry '${group.geometry}' for group ${group.id}`);

  const traceRedWordSteps = (redWord) => {
    const steps = [];
    let M = core.idMat();
    steps.push({
      stepSym: 'e',
      isInv: false,
      label: 'D (start)',
      key: core.keyOf(M),
      M,
      pts: core.domain.pts,
      center: core.domain.center,
      motif: core.domain.motif,
    });
    for (let i = 0; i < redWord.length; i++) {
      const ch = redWord[i];
      const lo = ch.toLowerCase();
      const isInv = ch !== lo;
      const base = core.redMats[lo];
      if (!base) throw new Error(`Unknown reduced generator '${ch}' in word '${redWord}'`);
      const stepM = isInv ? core.invFn(base) : base;
      M = core.mul(stepM, M);
      const dom = core.transformDomain(M);
      steps.push({
        stepSym: lo,
        isInv,
        label: isInv ? `${lo}⁻¹` : lo,
        key: core.keyOf(M),
        M,
        pts: dom.pts,
        center: dom.center,
        motif: dom.motif,
      });
    }
    return steps;
  };

  const verifyGroupProof = (grp = group) => {
    const { words, hasParabolicCa } = parseRelatorsText(grp.relatorsText);
    let relatorsMaxErr = 0;
    for (const w of words) {
      const M = core.evalOrigWord(w);
      relatorsMaxErr = Math.max(relatorsMaxErr, core.errFn(M));
    }
    if (hasParabolicCa) {
      const M = core.evalOrigWord('ca');
      relatorsMaxErr = Math.max(relatorsMaxErr, Math.abs(m3Trace(M) - 3));
    }

    let recoveryMaxErr = 0;
    for (const rec of grp.recoveries) {
      const target = core.origMats[rec.origSym];
      const actual = core.evalRedWord(rec.redWord);
      recoveryMaxErr = Math.max(recoveryMaxErr, core.diffFn(actual, target));
    }

    const domainValid = checkDomainValidity(realization);
    const tileCount = core.tiles.length;
    const ok =
      relatorsMaxErr < 1e-8 &&
      recoveryMaxErr < 1e-6 &&
      domainValid &&
      tileCount >= 12;

    return { relatorsMaxErr, recoveryMaxErr, domainValid, tileCount, ok };
  };

  const realization = {
    kind: core.kind,
    origMats: core.origMats,
    redMats: core.redMats,
    origOverlays: core.origOverlays,
    redOverlays: core.redOverlays,
    domain: core.domain,
    tiles: core.tiles,
    evalOrigWord: core.evalOrigWord,
    evalRedWord: core.evalRedWord,
    keyOf: core.keyOf,
    traceRedWordSteps,
    verifyGroupProof,
  };

  realizationCache.set(group.id, realization);
  return realization;
}
