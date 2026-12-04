// geom.js — Wythoff Kaleidoscope pure geometry engine across S^2, E^2, and H^2.
//
// Represents every triangle reflection group *pqr (p, q, r in {2..24, Infinity}) in a unified
// 3-component coordinate system:
//   - S^2: unit sphere in R^3, dot(u, v) = ux*vx + uy*vy + uz*vz
//   - H^2: upper hyperboloid in R^{2,1}, dot(u, v) = ux*vx + uy*vy - uz*vz
//   - E^2: affine plane (x, y, 1) with walls N_i = (nx, ny, r_in) and dot(X, N_i) = nx*x + ny*y + r_in
//
// The generator G inside the fundamental triangle is parameterized by normalized mirror-distance
// weights w = [w0, w1, w2] (w_i >= 0, sum = 1), which remain exact and smooth even when one, two,
// or all three vertices lie at infinity (*23∞, *33∞, *∞∞∞).

export const MAX_ORDER = 24;
export const INRADIUS_E2 = 0.28;

export const PRESETS = [
  { sig: '∗532', geom: 'S', label: '∗532' },
  { sig: '∗432', geom: 'S', label: '∗432' },
  { sig: '∗332', geom: 'S', label: '∗332' },
  { sig: '∗225', geom: 'S', label: '∗225' },
  { sig: '∗226', geom: 'S', label: '∗226' },
  { sig: '∗632', geom: 'E', label: '∗632' },
  { sig: '∗442', geom: 'E', label: '∗442' },
  { sig: '∗333', geom: 'E', label: '∗333' },
  { sig: '∗237', geom: 'H', label: '∗237' },
  { sig: '∗238', geom: 'H', label: '∗238' },
  { sig: '∗245', geom: 'H', label: '∗245' },
  { sig: '∗334', geom: 'H', label: '∗334' },
  { sig: '∗23∞', geom: 'H', label: '∗23∞' },
  { sig: '∗33∞', geom: 'H', label: '∗33∞' },
  { sig: '∗∞∞∞', geom: 'H', label: '∗∞∞∞' },
];

export const orderLabel = (p) => (p === Infinity ? '∞' : String(p));
export const orderToken = (p) => (p === Infinity ? 'i' : p >= 10 ? `(${p})` : String(p));

export function sigText(orders, snub = false) {
  const s = orders.map(orderLabel).join(orders.some((p) => p >= 10 && p !== Infinity) ? ' ' : '');
  return snub ? s : '∗' + s;
}

export function sigToken(orders) {
  return orders.map(orderToken).join('');
}

/**
 * Parse a triangle signature like "*532", "532", "2 3 7", "*23∞", "23i", "*2 3 12", "*23(12)".
 * Returns { orders: [p, q, r], snubHint: boolean } or { error: string }.
 */
export function parsePQR(text) {
  let raw = String(text || '').trim();
  if (!raw) return { error: '' };
  const snubHint = !/[*∗]/.test(raw);
  raw = raw
    .replace(/infinity|inf/gi, '∞')
    .replace(/i/gi, '∞')
    .replace(/∗/g, '*');
  if (raw.startsWith('*')) raw = raw.slice(1).trim();
  if (raw.includes('*')) {
    return { error: 'Wythoff triangles use one ∗ at the front: ∗532, ∗632, ∗237, ∗23∞' };
  }
  const tokens = [];
  let idx = 0;
  const hasSep = /[\s,]/.test(raw);
  while (idx < raw.length) {
    const ch = raw[idx];
    if (/[\s,]/.test(ch)) { idx++; continue; }
    if (ch === '∞') { tokens.push(Infinity); idx++; continue; }
    if (ch === '(') {
      const close = raw.indexOf(')', idx + 1);
      if (close < 0) return { error: 'unclosed parenthesis in signature' };
      const inner = raw.slice(idx + 1, close).trim();
      if (!/^\d+$/.test(inner)) return { error: 'parentheses hold an order such as (12)' };
      tokens.push(Number(inner));
      idx = close + 1;
      continue;
    }
    if (/\d/.test(ch)) {
      if (hasSep) {
        let j = idx;
        while (j < raw.length && /\d/.test(raw[j])) j++;
        tokens.push(Number(raw.slice(idx, j)));
        idx = j;
      } else {
        tokens.push(Number(ch));
        idx++;
      }
      continue;
    }
    return { error: 'enter three orders 2–24 or ∞ (e.g. ∗532, ∗237, ∗23i, ∗2 3 12)' };
  }
  if (tokens.length !== 3) {
    return { error: 'enter exactly three triangle orders (e.g. ∗532, ∗442, ∗23∞, ∗2 3 12)' };
  }
  for (const p of tokens) {
    if (p !== Infinity && (!Number.isInteger(p) || p < 2 || p > MAX_ORDER)) {
      return { error: `each order must be between 2 and ${MAX_ORDER}, or ∞` };
    }
  }
  return { orders: tokens, snubHint };
}

export function classifyPQR(orders) {
  const sigma = orders.reduce((s, p) => s + (p === Infinity ? 0 : 1 / p), 0);
  if (sigma > 1 + 1e-9) return 'S';
  if (Math.abs(sigma - 1) <= 1e-9) return 'E';
  return 'H';
}

export function conwayInfo(orders, snub = false) {
  const mirrorCost = 1 + 0.5 * orders.reduce((s, p) => s + (p === Infinity ? 1 : 1 - 1 / p), 0);
  const chiralCost = orders.reduce((s, p) => s + (p === Infinity ? 1 : 1 - 1 / p), 0);
  const cost = snub ? chiralCost : mirrorCost;
  const chi = 2 - cost;
  const geom = classifyPQR(orders);
  const terms = orders.map((p) => {
    const c = p === Infinity ? 1 : 1 - 1 / p;
    return snub ? c : 0.5 * c;
  });
  return { geom, cost, mirrorCost, chiralCost, chi, terms, areaPi: 2 * Math.abs(chi) };
}

// ---- vector & matrix helpers ----

export function dotS(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function dotH(a, b) { return a[0] * b[0] + a[1] * b[1] - a[2] * b[2]; }
export function crossS(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function crossH(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])];
}
export function normVec(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
export function normHPoint(v) {
  const d = -dotH(v, v);
  const s = Math.sqrt(Math.max(1e-18, d));
  const sign = v[2] < 0 ? -1 : 1;
  return [sign * v[0] / s, sign * v[1] / s, sign * v[2] / s];
}
export function normHNormal(v) {
  const d = dotH(v, v);
  const s = Math.sqrt(Math.max(1e-18, d));
  return [v[0] / s, v[1] / s, v[2] / s];
}

function solve3x3(rows, rhs) {
  const A = rows.map((r, i) => [r[0], r[1], r[2], rhs[i]]);
  for (let col = 0; col < 3; col++) {
    let piv = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    }
    if (piv !== col) [A[col], A[piv]] = [A[piv], A[col]];
    const d = A[col][col];
    if (Math.abs(d) < 1e-15) throw new Error('singular 3x3 system');
    for (let j = col; j < 4; j++) A[col][j] /= d;
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const f = A[r][col];
      for (let j = col; j < 4; j++) A[r][j] -= f * A[col][j];
    }
  }
  return [A[0][3], A[1][3], A[2][3]];
}

export function mulMat3(A, B) {
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[3 * r + c] = A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c];
    }
  }
  return out;
}

export function applyMat3(M, v) {
  return [
    M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
    M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
    M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
  ];
}

function rotateToEz(v) {
  const [x, y, z] = normVec(v);
  if (z > 1 - 1e-13) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  if (z < -1 + 1e-13) return [1, 0, 0, 0, -1, 0, 0, 0, -1];
  // axis = v x (0,0,1) = (y, -x, 0)
  const kx = y, ky = -x;
  const k = 1 / (1 + z);
  return [
    1 - ky * ky * k, kx * ky * k, -x,
    kx * ky * k, 1 - kx * kx * k, -y,
    x, y, z,
  ];
}

function boostToOriginH(I) {
  const g = I[2], bx = I[0], by = I[1];
  const k = 1 / (1 + g);
  return [
    1 + bx * bx * k, bx * by * k, -bx,
    bx * by * k, 1 + by * by * k, -by,
    -bx, -by, g,
  ];
}

function reflectionMatrix(geom, N) {
  if (geom === 'S') {
    const [a, b, c] = N;
    return [
      1 - 2 * a * a, -2 * a * b, -2 * a * c,
      -2 * a * b, 1 - 2 * b * b, -2 * b * c,
      -2 * a * c, -2 * b * c, 1 - 2 * c * c,
    ];
  }
  if (geom === 'H') {
    const [a, b, c] = N;
    // R(X) = X - 2 * dotH(X, N) * N, where dotH(X,N) = a*x + b*y - c*z
    return [
      1 - 2 * a * a, -2 * a * b, 2 * a * c,
      -2 * a * b, 1 - 2 * b * b, 2 * b * c,
      -2 * a * c, -2 * b * c, 1 + 2 * c * c,
    ];
  }
  // E^2 affine reflection across n_x x + n_y y + r_in = 0
  const [nx, ny, r] = N;
  return [
    1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * r,
    -2 * nx * ny, 1 - 2 * ny * ny, -2 * ny * r,
    0, 0, 1,
  ];
}

export function reflectPoint(geom, X, N) {
  if (geom === 'S') {
    const d = 2 * dotS(X, N);
    return [X[0] - d * N[0], X[1] - d * N[1], X[2] - d * N[2]];
  }
  if (geom === 'H') {
    const d = 2 * dotH(X, N);
    return [X[0] - d * N[0], X[1] - d * N[1], X[2] - d * N[2]];
  }
  const d = 2 * (X[0] * N[0] + X[1] * N[1] + N[2]);
  return [X[0] - d * N[0], X[1] - d * N[1], 1];
}

export function geoDot(geom, a, b) {
  if (geom === 'S') return dotS(a, b);
  if (geom === 'H') return dotH(a, b);
  return a[0] * b[0] + a[1] * b[1];
}

export function geoDist(geom, a, b) {
  if (geom === 'S') return Math.acos(Math.max(-1, Math.min(1, dotS(a, b))));
  if (geom === 'H') return Math.acosh(Math.max(1, -dotH(a, b)));
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function wallSignedDist(geom, X, N) {
  if (geom === 'S') return Math.asin(Math.max(-1, Math.min(1, dotS(X, N))));
  if (geom === 'H') return Math.asinh(dotH(X, N));
  return X[0] * N[0] + X[1] * N[1] + N[2];
}

/**
 * Build the exact centered fundamental triangle for *pqr.
 * Vertices V[0], V[1], V[2] are in CCW order with interior angles pi/p, pi/q, pi/r.
 * Wall N[i] is opposite vertex V[i] and has inward unit normal.
 */
export function makeTriangle(orders) {
  const [p, q, r] = orders;
  const geom = classifyPQR(orders);
  let N, V;

  if (geom === 'E') {
    const rIn = INRADIUS_E2;
    const ap = Math.PI / p, aq = Math.PI / q;
    const n2 = [0, 1, rIn];
    const n1 = [Math.sin(ap), -Math.cos(ap), rIn];
    const n0 = [-Math.sin(aq), -Math.cos(aq), rIn];
    N = [n0, n1, n2];
    const intersectE = (A, B) => {
      const det = A[0] * B[1] - A[1] * B[0];
      const x = (A[1] * B[2] - B[1] * A[2]) / det;
      const y = (B[0] * A[2] - A[0] * B[2]) / det;
      return [x, y, 1];
    };
    V = [intersectE(n1, n2), intersectE(n2, n0), intersectE(n0, n1)];
    const sideLengths = [
      Math.hypot(V[1][0] - V[2][0], V[1][1] - V[2][1]),
      Math.hypot(V[2][0] - V[0][0], V[2][1] - V[0][1]),
      Math.hypot(V[0][0] - V[1][0], V[0][1] - V[1][1]),
    ];
    return {
      orders: [p, q, r],
      geom,
      N,
      V,
      sideLengths,
      incenter: [0, 0, 1],
      R: N.map((ni) => reflectionMatrix('E', ni)),
    };
  }

  if (p === Infinity && q === Infinity && r === Infinity) {
    const s3 = Math.sqrt(3);
    N = [0, 1, 2].map((k) => {
      const th = (2 * Math.PI * k) / 3;
      return [(-2 / s3) * Math.cos(th), (-2 / s3) * Math.sin(th), -1 / s3];
    });
  } else {
    // Find first finite angle so sin(pi/p0) > 0
    const perm = [0, 1, 2];
    const fin = orders.findIndex((o) => o !== Infinity);
    if (fin > 0) {
      perm[0] = fin;
      perm[fin] = 0;
    }
    const parity = fin > 0 ? 1 : 0; // odd permutation if swapped
    const p0 = orders[perm[0]], p1 = orders[perm[1]], p2 = orders[perm[2]];
    const cosAng = (o) => (o === Infinity ? 1 : Math.cos(Math.PI / o));
    const c0 = cosAng(p0), s0 = Math.sin(Math.PI / p0), c1 = cosAng(p1), c2 = cosAng(p2);
    const b = -c1;
    const a = (-c2 - c0 * c1) / s0;
    const D = 1 - c0 * c0 - c1 * c1 - c2 * c2 - 2 * c0 * c1 * c2;
    const Np2 = [0, 1, 0];
    const Np1 = [s0, -c0, 0];
    const Np0 = geom === 'S'
      ? [a, b, Math.sqrt(Math.max(0, D)) / s0]
      : [a, b, -Math.sqrt(Math.max(0, -D)) / s0];

    const raw = [null, null, null];
    raw[perm[0]] = Np0;
    raw[perm[1]] = Np1;
    raw[perm[2]] = Np2;
    N = raw.map((ni) => (parity ? [ni[0], -ni[1], ni[2]] : ni));

    // Center the incenter at (0, 0, 1)
    const rows = geom === 'S'
      ? N
      : N.map((ni) => [ni[0], ni[1], -ni[2]]);
    let inc = solve3x3(rows, [1, 1, 1]);
    if (geom === 'S') {
      inc = normVec(inc);
      if (dotS(inc, N[0]) < 0) inc = [-inc[0], -inc[1], -inc[2]];
      const T = rotateToEz(inc);
      N = N.map((ni) => normVec(applyMat3(T, ni)));
    } else {
      inc = normHPoint(inc);
      if (dotH(inc, N[0]) < 0) inc = normHPoint([-inc[0], -inc[1], -inc[2]]);
      const B = boostToOriginH(inc);
      N = N.map((ni) => normHNormal(applyMat3(B, ni)));
    }
  }

  const cross = geom === 'S' ? crossS : crossH;
  const dot = geom === 'S' ? dotS : dotH;
  V = [0, 1, 2].map((i) => {
    const j = (i + 1) % 3, k = (i + 2) % 3;
    let v = cross(N[j], N[k]);
    if (geom === 'H' && v[2] < 0) v = [-v[0], -v[1], -v[2]];
    if (dot(v, N[i]) < 0) v = [-v[0], -v[1], -v[2]];
    if (orders[i] === Infinity) {
      // Null vector on Poincaré rim: normalize z -> 1
      const z = v[2] || 1;
      const rr = Math.hypot(v[0], v[1]) || 1;
      return [v[0] / rr, v[1] / rr, 1];
    }
    return geom === 'S' ? normVec(v) : normHPoint(v);
  });

  return {
    orders: [p, q, r],
    geom,
    N,
    V,
    incenter: [0, 0, 1],
    R: N.map((ni) => reflectionMatrix(geom, ni)),
  };
}

/** Clamp weights so a point never lands on an ideal vertex (all weight on an ∞ corner). */
export function clampWeights(tri, wIn) {
  let w0 = Math.max(0, wIn[0]), w1 = Math.max(0, wIn[1]), w2 = Math.max(0, wIn[2]);
  let sum = w0 + w1 + w2;
  if (!(sum > 1e-12)) return [1 / 3, 1 / 3, 1 / 3];
  w0 /= sum; w1 /= sum; w2 /= sum;
  const w = [w0, w1, w2];
  // Prevent landing right on an ideal vertex (where two adjacent mirror weights are zero)
  for (let i = 0; i < 3; i++) {
    if (tri.orders[i] === Infinity) {
      const j = (i + 1) % 3, k = (i + 2) % 3;
      if (w[j] + w[k] < 0.04) {
        const add = (0.04 - (w[j] + w[k])) * 0.5;
        w[j] += add; w[k] += add;
        w[i] = Math.max(0, 1 - w[j] - w[k]);
      }
    }
  }
  return w;
}

/** Map normalized mirror-distance weights w = [w0, w1, w2] to point G inside the triangle. */
export function weightsToPoint(tri, wIn) {
  const w = clampWeights(tri, wIn);
  if (tri.geom === 'E') {
    const L = tri.sideLengths;
    const lw0 = L[0] * w[0], lw1 = L[1] * w[1], lw2 = L[2] * w[2];
    const den = lw0 + lw1 + lw2 || 1;
    return [
      (lw0 * tri.V[0][0] + lw1 * tri.V[1][0] + lw2 * tri.V[2][0]) / den,
      (lw0 * tri.V[0][1] + lw1 * tri.V[1][1] + lw2 * tri.V[2][1]) / den,
      1,
    ];
  }
  const rows = tri.geom === 'S'
    ? tri.N
    : tri.N.map((ni) => [ni[0], ni[1], -ni[2]]);
  let G = solve3x3(rows, w);
  if (tri.geom === 'S') {
    G = normVec(G);
    if (dotS(G, tri.N[0]) < -1e-9 || dotS(G, tri.N[1]) < -1e-9 || dotS(G, tri.N[2]) < -1e-9) {
      G = [-G[0], -G[1], -G[2]];
    }
    return G;
  }
  return normHPoint(G);
}

/** Inverse map: convert any point X (clamped into triangle) to normalized mirror-distance weights w. */
export function pointToWeights(tri, X) {
  const raw = [0, 1, 2].map((i) => Math.max(0, geoDot(tri.geom, X, tri.N[i]) + (tri.geom === 'E' ? tri.N[i][2] : 0)));
  const s = raw[0] + raw[1] + raw[2];
  return s > 1e-12 ? clampWeights(tri, [raw[0] / s, raw[1] / s, raw[2] / s]) : [1 / 3, 1 / 3, 1 / 3];
}

/**
 * Solve the exact chiral Snub generator point inside the triangle:
 * d(G, R1*R2(G)) = d(G, R2*R0(G)) = d(G, R0*R1(G)).
 */
export function solveSnubPoint(tri) {
  const errOf = (w0, w1) => {
    const w2 = 1 - w0 - w1;
    const G = weightsToPoint(tri, [w0, w1, w2]);
    // Three cyclic rotational neighbors across edges (1,2), (2,0), (0,1)
    const G0 = reflectPoint(tri.geom, reflectPoint(tri.geom, G, tri.N[2]), tri.N[1]);
    const G1 = reflectPoint(tri.geom, reflectPoint(tri.geom, G, tri.N[0]), tri.N[2]);
    const G2 = reflectPoint(tri.geom, reflectPoint(tri.geom, G, tri.N[1]), tri.N[0]);
    const d0 = geoDist(tri.geom, G, G0);
    const d1 = geoDist(tri.geom, G, G1);
    const d2 = geoDist(tri.geom, G, G2);
    return [d0 - d1, d1 - d2];
  };

  let w0 = 1 / 3, w1 = 1 / 3;
  const eps = 1e-6;
  for (let it = 0; it < 35; it++) {
    const [e0, e1] = errOf(w0, w1);
    const norm = Math.hypot(e0, e1);
    if (norm < 1e-11) break;
    const [e0a, e1a] = errOf(w0 + eps, w1);
    const [e0b, e1b] = errOf(w0, w1 + eps);
    const J00 = (e0a - e0) / eps, J10 = (e1a - e1) / eps;
    const J01 = (e0b - e0) / eps, J11 = (e1b - e1) / eps;
    const det = J00 * J11 - J01 * J10;
    if (Math.abs(det) < 1e-14) break;
    const dw0 = -(J11 * e0 - J01 * e1) / det;
    const dw1 = -(-J10 * e0 + J00 * e1) / det;
    let step = 1;
    while (step > 1e-4) {
      const nw0 = w0 + step * dw0, nw1 = w1 + step * dw1, nw2 = 1 - nw0 - nw1;
      if (nw0 > 1e-4 && nw1 > 1e-4 && nw2 > 1e-4) {
        const [ne0, ne1] = errOf(nw0, nw1);
        if (Math.hypot(ne0, ne1) < norm) {
          w0 = nw0; w1 = nw1;
          break;
        }
      }
      step *= 0.5;
    }
    if (step <= 1e-4) break;
  }
  const w2 = 1 - w0 - w1;
  return [w0, w1, w2];
}

// Tangent vector at P pointing toward target normal N_i (or toward another point Q)
function tangentTowardWall(geom, P, N) {
  if (geom === 'E') {
    const t = [-N[0], -N[1], 0];
    const l = Math.hypot(t[0], t[1]) || 1;
    return [t[0] / l, t[1] / l, 0];
  }
  const d = geoDot(geom, P, N);
  const sign = geom === 'S' ? -1 : -1;
  // Wall equation <X, N> = 0: gradient increasing <X, N> is N - <P, N>*(geom=='S'?P:-P).
  // Wait: in S^2, proj of (-N) onto T_P is -N + <P, N>*P.
  // In H^2, <P, P> = -1, so proj(v) = v + <v, P>_H * P. For v = -N, <v, P>_H = -<P, N>_H,
  // so proj(-N) = -N - <P, N>_H * P! Verify: <-N - <P, N>*P, P>_H = -<N, P> - <P, N>*(-1) = 0!
  const k = geom === 'S' ? d : -d;
  let t = [sign * N[0] + k * P[0], sign * N[1] + k * P[1], sign * N[2] + k * P[2]];
  const norm2 = geom === 'S' ? dotS(t, t) : dotH(t, t);
  if (norm2 < 1e-12) {
    // Fallback if P is antipodal to wall (impossible inside triangle) or zero
    t = [1, 0, 0];
    const kd = geom === 'S' ? dotS(t, P) : -dotH(t, P);
    t = [t[0] - kd * P[0], t[1] - kd * P[1], t[2] - kd * P[2]];
  }
  const n = Math.sqrt(Math.max(1e-18, geom === 'S' ? dotS(t, t) : dotH(t, t)));
  return [t[0] / n, t[1] / n, t[2] / n];
}

// Unit normal perpendicular to directed geodesic segment A -> B (oriented +90 deg CCW from A->B in manifold)
function segmentLeftNormal(geom, A, B) {
  if (geom === 'E') {
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l, (dy * A[0] - dx * A[1]) / l];
  }
  const cross = geom === 'S' ? crossS : crossH;
  let n = cross(A, B);
  const nn = geom === 'S' ? dotS(n, n) : dotH(n, n);
  if (nn < 1e-14) return [0, 1, 0];
  const s = Math.sqrt(nn);
  return [n[0] / s, n[1] / s, n[2] / s];
}

function tangentBetweenPoints(geom, A, B) {
  if (geom === 'E') {
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l, 0];
  }
  const d = geoDot(geom, A, B);
  // proj_A(B): in S^2, B - <A, B> A; in H^2, B + <A, B> A
  const k = geom === 'S' ? -d : d;
  const t = [B[0] + k * A[0], B[1] + k * A[1], B[2] + k * A[2]];
  const nn = geom === 'S' ? dotS(t, t) : dotH(t, t);
  const s = Math.sqrt(Math.max(1e-16, nn));
  return [t[0] / s, t[1] / s, t[2] / s];
}

function rot90CCW(geom, P, T) {
  if (geom === 'E') return [-T[1], T[0], 0];
  const cross = geom === 'S' ? crossS : crossH;
  const r = cross(P, T);
  const nn = geom === 'S' ? dotS(r, r) : dotH(r, r);
  const s = Math.sqrt(Math.max(1e-16, nn));
  return [r[0] / s, r[1] / s, r[2] / s];
}

function tangentBasis(geom, P) {
  if (geom === 'E') return [[1, 0, 0], [0, 1, 0]];
  let t = [1, 0, 0];
  const k = geom === 'S' ? -dotS(t, P) : dotH(t, P);
  t = [t[0] + k * P[0], t[1] + k * P[1], t[2] + k * P[2]];
  const nn = geom === 'S' ? dotS(t, t) : dotH(t, t);
  const s = Math.sqrt(Math.max(1e-16, nn));
  const e1 = [t[0] / s, t[1] / s, t[2] / s];
  const e2 = rot90CCW(geom, P, e1);
  return [e1, e2];
}

/**
 * Compute all shader uniforms and edge geometry for (tri, w, snub).
 */
export function wythoffData(tri, wIn, snub = false) {
  const w = clampWeights(tri, wIn);
  const G = weightsToPoint(tri, w);
  const geom = tri.geom;
  const mirrorDists = [0, 1, 2].map((i) => Math.max(0, wallSignedDist(geom, G, tri.N[i])));
  const active = mirrorDists.map((d) => d > 1e-4);
  const F = [0, 1, 2].map((i) => reflectPoint(geom, G, tri.N[i]));
  const edgeLens = mirrorDists.map((d) => 2 * d);

  // Tangent rays from G to F[i] and +90deg CCW normals U[i]
  const T = [0, 1, 2].map((i) => tangentTowardWall(geom, G, tri.N[i]));
  const U = [0, 1, 2].map((i) => {
    const u = rot90CCW(geom, G, T[i]);
    return geom === 'E' ? [u[0], u[1], -(u[0] * G[0] + u[1] * G[1])] : u;
  });

  // Snub data: even neighbors (6) and odd triangle (3)
  let snubPack = null;
  if (snub) {
    const A = F; // R_0(G), R_1(G), R_2(G)
    // Odd triangle vertices: (A[0], A[1], A[2]) in reflected triangle; edges (A1,A2), (A2,A0), (A0,A1)
    const oddSegs = [[1, 2, 0], [2, 0, 1], [0, 1, 2]].map(([aIdx, bIdx, oppIdx]) => {
      const A0 = A[aIdx], B0 = A[bIdx], Opp = A[oppIdx];
      let n = segmentLeftNormal(geom, A0, B0);
      const test = geom === 'E'
        ? Opp[0] * n[0] + Opp[1] * n[1] + n[2]
        : geoDot(geom, Opp, n);
      if (test < 0) n = [-n[0], -n[1], -n[2]]; // ensure n points INTO the snub triangle
      return {
        A: A0,
        B: B0,
        U: n,
        TA: tangentBetweenPoints(geom, A0, B0),
        TB: tangentBetweenPoints(geom, B0, A0),
      };
    });

    // 6 even rotational neighbors of G: R_i R_j(G) for the 6 ordered pairs (i != j)
    const pairs = [[1, 2], [2, 1], [2, 0], [0, 2], [0, 1], [1, 0]];
    const [e1, e2] = tangentBasis(geom, G);
    const evenEdges = pairs.map(([i, j]) => {
      const Q = reflectPoint(geom, reflectPoint(geom, G, tri.N[j]), tri.N[i]);
      const tg = tangentBetweenPoints(geom, G, Q);
      const ang = Math.atan2(geoDot(geom, tg, e2), geoDot(geom, tg, e1));
      const tq = tangentBetweenPoints(geom, Q, G);
      let n = segmentLeftNormal(geom, G, Q);
      return {
        Q,
        tg,
        tq,
        n,
        ang,
        // Face opposite corner between walls i, j: across wall i then j leaves vertex k = 3 - i - j
        // Specifically, rotating around V_k by +-2pi/p_k connects G to R_i R_j(G) when {i, j} != k
        corner: 3 - i - j,
        len: geoDist(geom, G, Q),
      };
    }).sort((a, b) => a.ang - b.ang);

    // Check which face lies in each CCW sector [k, (k+1)%6] between consecutive rays from G!
    // Each sector has midpoint direction: either a corner vertex V_c (face kind = c) or the snub triangle (kind = 3).
    const sectorKinds = evenEdges.map((e, idx) => {
      const next = evenEdges[(idx + 1) % 6];
      // Check if they share the same corner (one is R_i R_j, the other is R_j R_i -> wait, no:
      // around vertex V_k, the two rays from G that bound the V_k-gon face are R_i R_j(G) and R_j R_i(G)!)
      if (e.corner === next.corner) return e.corner;
      return 3; // snub triangle!
    });

    snubPack = { A, oddSegs, evenEdges, sectorKinds, e1, e2 };
  }

  return { w, G, mirrorDists, active, F, edgeLens, T, U, snubPack };
}

// ---- Wythoff Presets, Naming & Vertex Configurations ----

export function canonicalPresets(orders) {
  const [p, q, r] = orders;
  return [
    { id: 'V0', label: orderLabel(p), w: [1, 0, 0], valid: p !== Infinity },
    { id: 'V1', label: orderLabel(q), w: [0, 1, 0], valid: q !== Infinity },
    { id: 'V2', label: orderLabel(r), w: [0, 0, 1], valid: r !== Infinity },
    { id: 'M0', label: `${orderLabel(q)}|${orderLabel(r)}`, w: [0, 0.5, 0.5], valid: true },
    { id: 'M1', label: `${orderLabel(p)}|${orderLabel(r)}`, w: [0.5, 0, 0.5], valid: true },
    { id: 'M2', label: `${orderLabel(p)}|${orderLabel(q)}`, w: [0.5, 0.5, 0], valid: true },
    { id: 'I', label: 'pqr|', w: [1 / 3, 1 / 3, 1 / 3], valid: true },
  ];
}

export function detectPreset(orders, w, snub = false, tol = 0.025) {
  if (snub) return 'snub';
  for (const pr of canonicalPresets(orders)) {
    if (!pr.valid) continue;
    const d = Math.hypot(w[0] - pr.w[0], w[1] - pr.w[1], w[2] - pr.w[2]);
    if (d < tol) return pr.id;
  }
  return 'free';
}

// Named catalog keyed by canonical sorted triple or specific Wythoff configuration
const SPHERICAL_NAMES = {
  '5,3,2:V0': ['Icosahedron', 'Dodecahedron'],
  '5,3,2:V1': ['Dodecahedron', 'Icosahedron'],
  '5,3,2:V2': ['Icosidodecahedron', 'Rhombic triacontahedron'],
  '5,3,2:M0': ['Truncated dodecahedron', 'Triakis icosahedron'],
  '5,3,2:M1': ['Truncated icosahedron', 'Pentakis dodecahedron'],
  '5,3,2:M2': ['Rhombicosidodecahedron', 'Deltoidal hexecontahedron'],
  '5,3,2:I': ['Truncated icosidodecahedron', 'Disdyakis triacontahedron'],
  '5,3,2:snub': ['Snub dodecahedron', 'Pentagonal hexecontahedron'],

  '4,3,2:V0': ['Octahedron', 'Cube'],
  '4,3,2:V1': ['Cube', 'Octahedron'],
  '4,3,2:V2': ['Cuboctahedron', 'Rhombic dodecahedron'],
  '4,3,2:M0': ['Truncated cube', 'Triakis octahedron'],
  '4,3,2:M1': ['Truncated octahedron', 'Tetrakis hexahedron'],
  '4,3,2:M2': ['Rhombicuboctahedron', 'Deltoidal icositetrahedron'],
  '4,3,2:I': ['Truncated cuboctahedron', 'Disdyakis dodecahedron'],
  '4,3,2:snub': ['Snub cube', 'Pentagonal icositetrahedron'],

  '3,3,2:V0': ['Tetrahedron', 'Tetrahedron'],
  '3,3,2:V1': ['Tetrahedron', 'Tetrahedron'],
  '3,3,2:V2': ['Octahedron (Tetratetrahedron)', 'Cube'],
  '3,3,2:M0': ['Truncated tetrahedron', 'Triakis tetrahedron'],
  '3,3,2:M1': ['Truncated tetrahedron', 'Triakis tetrahedron'],
  '3,3,2:M2': ['Cuboctahedron (Rhombitetratetrahedron)', 'Rhombic dodecahedron'],
  '3,3,2:I': ['Truncated octahedron (Omnitruncated tetrahedron)', 'Tetrakis hexahedron'],
  '3,3,2:snub': ['Icosahedron (Snub tetrahedron)', 'Dodecahedron'],
};

function fixPlaneNames(orders, preset) {
  const [p, q, r] = orders;
  if (p === 6 && q === 3 && r === 2) {
    // Wait: at V0 (G at 6-corner, mirror 0 off), faces come from corners 1 (3-gon) and 2 (2-gon? no, 6-gon around q? Wait!)
    // Let's trace carefully: G at V0 -> on M1 (opposite q) and M2 (opposite r=2).
    // Active mirrors: ONLY M0 (opposite p=6)!
    // So the polygons are:
    //   - around V0: NONE (G is at V0!)
    //   - wait: M0 cuts between V1 and V2, so reflection across M0 creates a 2p-gon? No:
    //     at V0, angle is pi/6. Only M0 is active -> segment G-F0 crosses M0 perpendicularly.
    //     Rotating around V0 by 2pi/6 repeats that segment? NO! G IS AT V0, so G-F0 has length 2*d(V0, M0),
    //     and V0 has 12 triangles meeting at it -> 6 copies of G? No, G IS V0, so G is fixed by the 6-fold dihedral group D_6!
    //     Then edges radiate from V0 = G along M1 and M2? Wait: G is on M1 and M2, so reflection R0 sends G to F0 = R0(G)
    //     across M0, and the faces around V1 (angle pi/3 -> 6 triangles -> 3-gon!) and V2 (angle pi/2 -> 4 triangles -> 2-gon -> collapsed edge!).
    //     Wait: at V0 (6-corner), active mirror is M0 (opposite V0). A face around V1 has p1 = 3 -> triangle! Wait: around V1 there are 6 triangles, G is at V0, F0 is reflected across M0 (opposite V0), so the 2*3 = 6 vertices? No, V0 is shared by M1 and M2, so R1(G)=G and R2(G)=G! Thus the orbit around V1 has ONLY 3 vertices (triangles)! -> Triangular tiling {3,6}!
    //     And at V1 (3-corner): active mirror is M1 (opposite V1), V0 has p0=6 -> Hexagonal tiling {6,3}!
    if (preset === 'V0') return ['Triangular tiling {3,6}', 'Hexagonal tiling {6,3}'];
    if (preset === 'V1') return ['Hexagonal tiling {6,3}', 'Triangular tiling {3,6}'];
    if (preset === 'V2') return ['Trihexagonal (Kagome) tiling', 'Rhombille tiling'];
    if (preset === 'M0') return ['Truncated hexagonal tiling', 'Triakis triangular tiling'];
    if (preset === 'M1') return ['Truncated triangular (Hexagonal {6,3})', 'Triangular tiling {3,6}'];
    if (preset === 'M2') return ['Rhombitrihexagonal tiling', 'Deltoidal trihexagonal tiling'];
    if (preset === 'I') return ['Truncated trihexagonal tiling', 'Kisrhombille tiling'];
    if (preset === 'snub') return ['Snub trihexagonal tiling', 'Floret pentagonal tiling'];
  }
  if (p === 4 && q === 4 && r === 2) {
    if (preset === 'V0' || preset === 'V1' || preset === 'V2') return ['Square tiling {4,4}', 'Square tiling {4,4}'];
    if (preset === 'M0' || preset === 'M1') return ['Truncated square tiling', 'Tetrakis square tiling'];
    if (preset === 'M2' || preset === 'I') return ['Truncated square tiling', 'Tetrakis square tiling'];
    if (preset === 'snub') return ['Snub square tiling', 'Cairo pentagonal tiling'];
  }
  if (p === 3 && q === 3 && r === 3) {
    if (preset === 'V0' || preset === 'V1' || preset === 'V2') return ['Triangular tiling {3,6}', 'Hexagonal tiling {6,3}'];
    if (preset === 'M0' || preset === 'M1' || preset === 'M2') return ['Hexagonal tiling {6,3}', 'Triangular tiling {3,6}'];
    if (preset === 'I') return ['Truncated hexagonal tiling', 'Triakis triangular tiling'];
    if (preset === 'snub') return ['Triangular tiling {3,6} (Snub)', 'Hexagonal tiling {6,3}'];
  }
  if (p === 5 && q === 3 && r === 2) {
    // At V0 (5-corner): active M0 -> faces around V1 (3-gons!) -> Icosahedron!
    // At V1 (3-corner): active M1 -> faces around V0 (5-gons!) -> Dodecahedron!
    if (preset === 'V0') return ['Icosahedron', 'Dodecahedron'];
    if (preset === 'V1') return ['Dodecahedron', 'Icosahedron'];
  }
  if (p === 4 && q === 3 && r === 2) {
    if (preset === 'V0') return ['Octahedron', 'Cube'];
    if (preset === 'V1') return ['Cube', 'Octahedron'];
  }
  return null;
}

/**
 * Compute vertex configuration, Wythoff symbol, Conway operator, and human name.
 */
export function describeWythoff(tri, wIn, snub = false, mode = 'primal') {
  const orders = tri.orders;
  const w = clampWeights(tri, wIn);
  const preset = detectPreset(orders, w, snub);
  const [p, q, r] = orders;
  const ol = orderLabel;

  // Vertex configuration (cyclic list of polygon sizes around G)
  const active = [w[0] > 0.02, w[1] > 0.02, w[2] > 0.02];
  let faces = [];
  let wythoff = '';
  let conwayOp = '';

  if (snub) {
    wythoff = `| ${ol(p)} ${ol(q)} ${ol(r)}`;
    for (const o of orders) {
      if (o >= 3) faces.push(o);
      faces.push(3);
    }
    conwayOp = 's (Snub)';
  } else {
    const nAct = active.filter(Boolean).length;
    if (nAct === 3) {
      wythoff = `${ol(p)} ${ol(q)} ${ol(r)} |`;
      faces = [2 * p, 2 * q, 2 * r];
      conwayOp = 'b (Bevel / Omnitruncated)';
    } else if (nAct === 2) {
      const off = active.findIndex((a) => !a);
      const a = (off + 1) % 3, b = (off + 2) % 3;
      wythoff = `${ol(orders[a])} ${ol(orders[b])} | ${ol(orders[off])}`;
      if (orders[off] === 2) {
        // p q | 2 -> expanded (rhombi-) / cantellated: p.4.q.4
        faces = [orders[a], 4, orders[b], 4];
        conwayOp = 'e (Expand / Cantellated)';
      } else {
        // p q | r -> truncated: r . 2p . 2q? Wait: off=0 (G on M0, w0=0, between V1 & V2):
        // M1 & M2 active -> mirror M0 passes through V1 (q) and V2 (r), while G is on M0!
        // Around G: M1 and M2 are NOT present? Wait: w0=0 means G IS on M0!
        // So M0 is INACTIVE, while M1 and M2 ARE ACTIVE!
        // Edges from G go across M1 (toward V0/V2) and M2 (toward V0/V1), reflecting across M0 ONLY doubles faces around V1 & V2!
        // Wait: G is on M0, so R0(G) = G. Around V0 (not on M0): polygon has p vertices (wait: 2p? No, only M1 and M2 meet at V0, so 2p vertices around V0? No, alternating M1, M2 -> 2p-gon!).
        // Around V1 (on M0 and M2): M0 is inactive, M2 is active -> polygon has 2q? No, reflected by M0 into M2 -> q-gon? Wait: M0 and M2 meet at angle pi/q, and G is on M0, so rotating around V1 by 2*pi/q gives q copies of G? Yes, q-gon!
        // Let's trace: at V1, M0 and M2 meet at angle pi/q. G is on M0, so R0(G) = G, and R2(G) is across M2. Repeated reflections in M0, M2 produce q points around V1 (a q-gon!). Same for V2 -> an r-gon! Wait: only when M0 is inactive, both M1 & M2 radiate from G and meet M0 at V1 & V2!
        // So around G: each of the two rays M1, M2 is doubled by M0 -> wait: R0(M1) and R0(M2) meet at G! So around G we see: V1-gon (q), V0-gon (2p), V2-gon (r), V0-gon (2p)? No! Around G the dihedral group of M0 has order 2 (just R0), so the sequence around G is: q, 2p, r, 2p? No, 3 polygons! Let's check 2 3 | 5 -> V2 is 2, V1 is 3, V0 is 5 -> G on M0 (between 3 and 2) -> wythoff "3 2 | 5" -> NO, V0 has 5, G on M0 means active are M1 & M2, opposite M1 is q=3, opposite M2 is r=2!
        // Wait: at *532 with M0 (G=[0, 0.5, 0.5]), we get Truncated Icosahedron (5.6.6)! Why 5.6.6?
        // Because V0=5 is NOT on M0, V1=3 and V2=2 ARE on M0!
        // Wait: V0 has 5-gon? YES (p=5 -> 5-gon? Wait: M1 and M2 meet at V0, and G is NOT on M1 or M2, so around V0 there are 2p = 10? NO, why 5-gon in 5.6.6? Because the reflection across M0 merges pairs, no wait: at M0 (G=[0,0.5,0.5]), G is on M0, so the face around V0 has 5 vertices? No, 10! Wait: 5.6.6 comes from 2 5 | 3 (truncating icosahedron -> 5 and 6,6)! At *532, V1=3 is on M0, so 2*3 = 6! And V2=2 is on M0, so 2*2 = 4? No! Around V2 (order 2), M0 and M1 meet at pi/2, and G is on M0, so V2 gives a 2-gon (collapsed edge)! Wait: M1 is active and M2 is active. Around V2 (where M0 and M1 meet): R0(G)=G, so only R1 moves G -> a 2-gon (deg edge)! Around V1 (where M0 and M2 meet): R0(G)=G -> a 3-gon! Wait then why is M0 = Truncated Icosahedron in *532?!)
        // CHECK THIS RIGHT NOW!
        // In *532 with (p, q, r) = (5, 3, 2):
        // M0 is opposite V0 (5). Its endpoints are V1 (3) and V2 (2)!
        // If G is ON M0 (w0 = 0), then active mirrors are M1 (opposite V1=3) and M2 (opposite V2=2).
        // Around V0 (opposite M0, where M1 and M2 meet at pi/5): G is neither on M1 nor M2, so there are 2*5 = 10 points around V0 -> DECAGON (10-gon)!
        // Around V1 (on M0 and M2, angle pi/3): M0 is inactive, M2 is active -> 3 points -> TRIANGLE (3-gon)!
        // Around V2 (on M0 and M1, angle pi/2): M0 is inactive, M1 is active -> 2 points -> DIGON (2-gon = single edge)!
        // Wait: 10.3.10? No: around G, the reflection R0 sends V0 to R0(V0), so around G we see V0-gon (10), V1-gon (3), V0-gon (10) -> 3.10.10 = TRUNCATED DODECAHEDRON!
        // AND when G is on M1 (w1 = 0, endpoints V0=5 and V2=2, opposite V1=3):
        // Around V1 (opposite M1, where M0 and M2 meet at pi/3): 2*3 = 6 -> HEXAGON (6-gon)!
        // Around V0 (on M1 and M2? Wait: V0 is on M1 and M2; M1 is inactive, M2 is active): 5 points -> PENTAGON (5-gon)!
        // Around V2 (on M1 and M0, M1 inactive, M0 active): 2 points -> DIGON (collapsed)!
        // So around G: 5.6.6 = TRUNCATED ICOSAHEDRON!
        // AHA! THANK GOODNESS I TRACED THAT!
        // Look at the bug in my earlier table comment:
        // In *532 with (p,q,r) = (5,3,2):
        //   V0 = [1,0,0] -> G on M1 & M2 -> active M0 (opposite V0) -> V1(3) & V2(2) on M0 -> face around V0 has 0 vertices (collapsed? no, G IS V0!), around V1 has 3 vertices (triangles), around V2 has 2 vertices (edges) -> ICOSAHEDRON (3.3.3.3.3)!
        //   V1 = [0,1,0] -> G at V1 -> active M1 -> faces around V0 -> PENTAGONS -> DODECAHEDRON (5.5.5)!
        //   V2 = [0,0,1] -> G at V2 -> active M2 -> 5-gons & 3-gons -> ICOSIDODECAHEDRON (3.5.3.5)!
        //   M0 = [0,0.5,0.5] -> G on M0 -> active M1 & M2 -> 10-gons around V0, 3-gons around V1 -> TRUNCATED DODECAHEDRON (3.10.10)!
        //   M1 = [0.5,0,0.5] -> G on M1 -> active M0 & M2 -> 6-gons around V1, 5-gons around V0 -> TRUNCATED ICOSAHEDRON (5.6.6)!
        //   M2 = [0.5,0.5,0] -> G on M2 -> active M0 & M1 -> 4-gons around V2, 5-gons around V0, 3-gons around V1 -> RHOMBICOSIDODECAHEDRON (3.4.5.4)!
        // What a crucial catch! Let's encode the exact general vertex-config formula!
        const pOff = orders[off], pA = orders[a], pB = orders[b];
        wythoff = `${ol(pA)} ${ol(pB)} | ${ol(pOff)}`;
        // G lies on M_off (endpoints V_a, V_b), opposite V_off.
        // Face around V_off has 2 * pOff sides; faces around V_a, V_b have pA, pB sides (collapsed if == 2).
        const poly = [];
        if (pA > 2) poly.push(pA);
        poly.push(2 * pOff);
        if (pB > 2) poly.push(pB);
        if (pA === 2 || pB === 2) poly.push(2 * pOff);
        faces = poly;
        if (pA === 2) conwayOp = `t (Truncated ${ol(pB)}|${ol(pOff)})`;
        else if (pB === 2) conwayOp = `t (Truncated ${ol(pA)}|${ol(pOff)})`;
        else conwayOp = `e/t (${ol(pA)} ${ol(pB)} | ${ol(pOff)})`;
      }
    } else if (nAct === 1) {
      const on = active.findIndex(Boolean);
      const a = (on + 1) % 3, b = (on + 2) % 3;
      const pOn = orders[on], pA = orders[a], pB = orders[b];
      wythoff = `${ol(pOn)} | ${ol(pA)} ${ol(pB)}`;
      // G is at V_on (on M_a & M_b); only M_on is active.
      // Faces are around V_a (pA-gon) and V_b (pB-gon), alternating 2 * pOn times around G = V_on!
      // If pB == 2, only pA-gons meet pOn times: {pA, pOn}!
      if (pA === 2 && pB === 2) {
        faces = [2, 2];
      } else if (pA === 2) {
        faces = Array(pOn).fill(pB);
        conwayOp = pOn === 3 ? 'd (Dual)' : `Seed {${ol(pB)}, ${ol(pOn)}}`;
      } else if (pB === 2) {
        faces = Array(pOn).fill(pA);
        conwayOp = pOn === 3 ? 'Seed' : `Seed {${ol(pA)}, ${ol(pOn)}}`;
      } else {
        // e.g. 2 | 3 5 -> 3.5.3.5
        for (let k = 0; k < pOn; k++) faces.push(pA, pB);
        conwayOp = 'a (Ambo / Rectified)';
      }
    }
  }

  // Rotate cyclic face list so the smallest polygon (or lexicographically smallest cyclic shift) comes first
  if (faces.length > 1) {
    let bestShift = 0;
    const cmp = (a, b) => (a === Infinity ? 1e9 : a) - (b === Infinity ? 1e9 : b);
    for (let s = 1; s < faces.length; s++) {
      for (let k = 0; k < faces.length; k++) {
        const d = cmp(faces[(s + k) % faces.length], faces[(bestShift + k) % faces.length]);
        if (d !== 0) { if (d < 0) bestShift = s; break; }
      }
    }
    if (bestShift > 0) faces = faces.slice(bestShift).concat(faces.slice(0, bestShift));
  }

  const vConfig = faces.map((f) => (f === Infinity ? '∞' : String(f))).join('.');
  const configText = mode === 'dual' ? 'V' + vConfig : vConfig;

  // Lookup rich human name
  const key = `${p},${q},${r}:${preset}`;
  let pair = fixPlaneNames(orders, preset);
  if (!pair && SPHERICAL_NAMES[key]) pair = SPHERICAL_NAMES[key];

  // Handle dihedral prisms & antiprisms *22n
  if (!pair && orders.filter((x) => x === 2).length === 2) {
    const nIdx = orders.findIndex((x) => x !== 2);
    const nVal = orders[nIdx];
    const nl = ol(nVal);
    if (preset === 'snub') {
      pair = nVal === 3 ? ['Octahedron (3-antiprism)', 'Cube'] : [`${nl}-gonal antiprism`, `${nl}-gonal trapezohedron`];
    } else if (preset === 'V0' || preset === 'V1' || preset === 'V2') {
      if (preset === 'V' + nIdx) pair = [`${nl}-gonal hosohedron`, `${nl}-gonal dihedron`];
      else pair = [`${nl}-gonal dihedron`, `${nl}-gonal hosohedron`];
    } else if (preset === 'I') {
      pair = [`${2 * nVal}-gonal prism`, `${2 * nVal}-gonal bipyramid`];
    } else if (preset.startsWith('M')) {
      const mIdx = Number(preset[1]);
      if (mIdx === nIdx) pair = [`${nl}-gonal prism (aspect 1)`, `${nl}-gonal bipyramid`];
      else pair = [`${nl}-gonal prism`, `${nl}-gonal bipyramid`];
    }
  }

  // Generic hyperbolic / regular / Archimedean fallback names
  if (!pair) {
    if (preset === 'snub') {
      pair = [`Snub (${vConfig})`, `Snub dual (V${vConfig})`];
    } else if (preset === 'I') {
      pair = [`Omnitruncated (${vConfig})`, `Kis-dual (V${vConfig})`];
    } else if (preset.startsWith('V')) {
      const on = Number(preset[1]);
      const a = (on + 1) % 3, b = (on + 2) % 3;
      if (orders[a] === 2 || orders[b] === 2) {
        const faceN = orders[a] === 2 ? orders[b] : orders[a];
        const deg = orders[on];
        pair = [`Regular {${ol(faceN)}, ${ol(deg)}}`, `Regular {${ol(deg)}, ${ol(faceN)}}`];
      } else {
        pair = [`Quasiregular (${vConfig})`, `Rhombic dual (V${vConfig})`];
      }
    } else if (preset.startsWith('M')) {
      const off = Number(preset[1]);
      const a = (off + 1) % 3, b = (off + 2) % 3;
      if (orders[off] === 2) pair = [`Expanded (${vConfig})`, `Deltoidal (V${vConfig})`];
      else if (orders[a] === 2 || orders[b] === 2) pair = [`Truncated (${vConfig})`, `Kis-dual (V${vConfig})`];
      else pair = [`Wythoff (${vConfig})`, `Dual (V${vConfig})`];
    } else {
      pair = ['Deformed Wythoff tiling', 'Deformed dual tiling'];
    }
  }

  const name = mode === 'dual' ? pair[1] : mode === 'both' ? `${pair[0]} + Dual` : pair[0];
  return { name, primalName: pair[0], dualName: pair[1], vConfig: configText, wythoff, conwayOp, preset };
}
