// fluid-domain.js — exact Dirichlet fundamental domains, Float64 point folding, picture-to-domain frame
// transport, hyperbolic tangent-vector pushforward, and symmetric multi-copy splat packet generation
// for the Fluid print across all hyperbolic orbifolds and flat 2222. Pure ES module (zero DOM/WebGL).

import { I3, ORIGIN, mdot, unitPt, mul, apply, inv, det, toDisc, fromDisc, toOrigin, dist, tidy } from './hyp.js';
import { geometry, tilesWithin, areaOf, inCollar, keyOf, cusped, tx } from './tree.js';
import { sigText } from './model.js';
import { AREA, modelOf } from './flat.js';
import { modelOfEuclid } from './euclidean.js';
import * as sphereMod from './sphere.js';
import { buildPlaneLattice } from '../../two-features-two-handles/src/motion-60hz.js';
import { scaleAt as chartScaleAt } from './chart.js';

export const MAX_FLUID_WALLS = 48;
export const MAX_SPLAT_COPIES = 12;

const REACHES = [5.4, 6.8, 8.2];
const Z_FAR = Math.cosh(14);
const NUDGE_X = 0.137;
const NUDGE_Y = 0.059;
const NUDGE_FLAT_Y = 0.15;
const MAX_SPEED = 14;
const SQRT3 = Math.sqrt(3);
const FLIP_X = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
const FLIP_Y = [1, 0, 0, 0, -1, 0, 0, 0, 1];
const FRIEZE_STRIP_SCALE = 0.75;

const invE = (M) => {
  const a = M[0], b = M[1], tx0 = M[2], c = M[3], d = M[4], ty0 = M[5];
  return [a, c, -(a * tx0 + c * ty0), b, d, -(b * tx0 + d * ty0), 0, 0, 1];
};

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const sdist = (a, b) => 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2));
const det3 = (M) =>
  M[0] * (M[4] * M[8] - M[5] * M[7]) -
  M[1] * (M[3] * M[8] - M[5] * M[6]) +
  M[2] * (M[3] * M[7] - M[4] * M[6]);
const transpose3 = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
const wrap01Tol = (x) => {
  const r = x - Math.floor(x);
  return r < 1e-10 || r > 1 - 1e-10 ? 0 : r;
};

const mirrorsOf = (st) =>
  Array.from({ length: st.B || 0 }, (_, k) =>
    ((st.crowns || [])[k] ? st.crowns[k].corners.map((j) => st.corners[j]) : [])
  );

const wrap01 = (x) => {
  const r = x - Math.floor(x);
  return r >= 1 || r < 0 ? 0 : r;
};

function clampSpeed(vx, vy, maxSpd = MAX_SPEED) {
  const s = Math.hypot(vx, vy);
  if (!(s > maxSpd)) return [vx, vy];
  const k = maxSpd / s;
  return [vx * k, vy * k];
}

function safeFromDisc(x, y) {
  const r2 = x * x + y * y;
  if (r2 >= 1 - 1e-9) {
    const k = Math.sqrt((1 - 1e-9) / r2);
    return fromDisc(x * k, y * k);
  }
  return fromDisc(x, y);
}

/**
 * Maximum O(2,1) orthogonality error `||g^T J g - J||_inf` across all 6 symmetric entries.
 */
function o21Err(g) {
  const c00 = g[0] * g[0] + g[3] * g[3] - g[6] * g[6] - 1;
  const c11 = g[1] * g[1] + g[4] * g[4] - g[7] * g[7] - 1;
  const c22 = g[2] * g[2] + g[5] * g[5] - g[8] * g[8] + 1;
  const c01 = g[0] * g[1] + g[3] * g[4] - g[6] * g[7];
  const c02 = g[0] * g[2] + g[3] * g[5] - g[6] * g[8];
  const c12 = g[1] * g[2] + g[4] * g[5] - g[7] * g[8];
  return Math.max(
    Math.abs(c00),
    Math.abs(c11),
    Math.abs(c22),
    Math.abs(c01),
    Math.abs(c02),
    Math.abs(c12),
  );
}

/**
 * Minimum squared Euclidean distance from the origin to Klein segment `a..b`.
 */
function segMinR2(a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-24) return a[0] * a[0] + a[1] * a[1];
  const t = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / l2));
  const px = a[0] + t * dx;
  const py = a[1] + t * dy;
  return px * px + py * py;
}

/**
 * Deduplicating hash table of hyperboloid points with orientation parity (`flip`)
 * using exact hyperbolic distance `-mdot(u, v) <= cosh(tolHyp)`.
 */
class Seen {
  constructor(tolHyp = 1e-3) {
    this.map = new Map();
    this.coshTol = Math.cosh(tolHyp);
  }

  add(w, flip) {
    const q = w[2] * w[2] - w[0] * w[0] - w[1] * w[1];
    if (!(q > 1e-300) || !(w[2] > 0)) return false;
    const invNorm = 1 / Math.sqrt(q);
    const u0 = w[0] * invNorm;
    const u1 = w[1] * invNorm;
    const u2 = w[2] * invNorm;
    const k = 1 / (1 + u2);
    const x = u0 * k;
    const y = u1 * k;
    if (!Number.isFinite(x + y)) return false;
    const Q = 1024;
    const ix = Math.floor(x * Q);
    const iy = Math.floor(y * Q);
    const fl = flip ? 0.5 : 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const cell = this.map.get((ix + dx + 2048) * 8192 + (iy + dy + 2048) + fl);
        if (!cell) continue;
        for (let i = 0; i < cell.length; i += 3) {
          if (u2 * cell[i + 2] - u0 * cell[i] - u1 * cell[i + 1] <= this.coshTol) return false;
        }
      }
    }
    const key = (ix + 2048) * 8192 + (iy + 2048) + fl;
    const cell = this.map.get(key);
    if (cell) cell.push(u0, u1, u2);
    else this.map.set(key, [u0, u1, u2]);
    return true;
  }
}

const kleinToHyp = (q) => {
  const k = 1 / Math.sqrt(Math.max(1e-300, 1 - q[0] * q[0] - q[1] * q[1]));
  return [q[0] * k, q[1] * k, k];
};

function triAreaHyp(a, b, c) {
  const d =
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    a[1] * (b[0] * c[2] - b[2] * c[0]) +
    a[2] * (b[0] * c[1] - b[1] * c[0]);
  return 2 * Math.atan2(d, 1 - mdot(a, b) - mdot(b, c) - mdot(c, a));
}

function polyAreaHyp(verts) {
  if (verts.length < 3) return 0;
  let sum = 0;
  for (let i = 1; i + 1 < verts.length; i++) {
    sum += triAreaHyp(verts[0], verts[i], verts[i + 1]);
  }
  return Math.abs(sum);
}

/**
 * Clip an exact 128-gon circumscribing the Klein unit disc (`apothem = 1.0`) against `X*w0 + Y*w1 <= w2 - 1`.
 */
function clipKleinDomain(els) {
  const N = 128;
  const R = 1.0 / Math.cos(Math.PI / N);
  let P = new Array(N);
  let own = new Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i * 2 * Math.PI) / N;
    P[i] = [R * Math.cos(a), R * Math.sin(a)];
    own[i] = -1;
  }

  const order = els.map((_, i) => i).sort((a, b) => els[a].w[2] - els[b].w[2]);
  let r2 = R * R;

  for (let idx = 0; idx < order.length; idx++) {
    const k = order[idx];
    const w = els[k].w;
    const rho = r2 < 1 ? Math.atanh(Math.min(1 - 1e-15, Math.sqrt(r2))) : 18;
    if (w[2] > Math.cosh(2 * rho) * (1 + 1e-9)) break;

    const nx = w[0];
    const ny = w[1];
    const rhs = w[2] - 1;
    const n = P.length;
    const s = new Float64Array(n);
    const eps = 1e-11 * (1 + w[2]);
    let cut = false;
    for (let i = 0; i < n; i++) {
      const sv = P[i][0] * nx + P[i][1] * ny - rhs;
      s[i] = sv;
      if (sv > eps) cut = true;
    }
    if (!cut) continue;

    const Q = [];
    const qo = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ina = s[i] <= eps;
      const inb = s[j] <= eps;
      if (ina) {
        Q.push(P[i]);
        qo.push(own[i]);
      }
      if (ina !== inb) {
        const t = s[i] / (s[i] - s[j]);
        Q.push([P[i][0] + t * (P[j][0] - P[i][0]), P[i][1] + t * (P[j][1] - P[i][1])]);
        qo.push(ina ? k : own[i]);
      }
    }
    if (Q.length < 3) return null;
    P = Q;
    own = qo;
    r2 = 0;
    for (let i = 0; i < P.length; i++) {
      const q2 = P[i][0] * P[i][0] + P[i][1] * P[i][1];
      if (q2 > r2) r2 = q2;
    }
  }

  // Drop zero-length degenerate edges and phantom wall slivers lying strictly on/outside the unit circle.
  const keepP = [];
  const keepO = [];
  const inside = (q) => q[0] * q[0] + q[1] * q[1] < 1 - 1e-10;
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length;
    if (Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]) < 1e-6) continue;
    if (own[i] >= 0) {
      if (segMinR2(P[i], P[j]) >= 1 - 1e-7) continue;
      if (inside(P[i]) && inside(P[j]) && dist(kleinToHyp(P[i]), kleinToHyp(P[j])) <= 1e-7) continue;
    }
    keepP.push(P[i]);
    keepO.push(own[i]);
  }
  return keepP.length >= 3 ? { P: keepP, own: keepO } : { P, own };
}

/**
 * Intrinsic shape key independent of `st.view` and `st.root`.
 */
export function domainShapeKey(model) {
  const st = model.st;
  if (model.kind === 'B') return 'B|' + (st.key || '');
  if (model.kind === 'S') return 'S|' + (st.key || '');
  if (model.kind === 'E') {
    if (model.euclid) return 'E|' + st.key + '|' + Number(st.len || 0).toFixed(6) + '|' + Number(st.tw || 0).toFixed(6);
    return 'E|' + st.len.toFixed(6) + '|' + st.tw.toFixed(6) + '|' + st.pair.join(',');
  }
  if (st.elementary) return `H|${sigText(model)}|elem|${Number(st.cuts[1].len).toFixed(6)}`;
  const pantsKey = st.pants.map((pp) => pp.map(keyOf).join(',')).join(';');
  const cutsKey = Object.keys(st.cuts)
    .sort((a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b)))
    .map((id) => {
      const c = st.cuts[id];
      return `${id}:${Number(c.len).toFixed(6)}:${Number(c.tw).toFixed(6)}:${c.vis ? 1 : 0}`;
    })
    .join('|');
  return `H|${sigText(model)}|${pantsKey}|${cutsKey}`;
}

function apply3(M, p) {
  return [
    M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
    M[3] * p[0] + M[4] * p[1] + M[5] * p[2],
    M[6] * p[0] + M[7] * p[1] + M[8] * p[2],
  ];
}

function clampSpeed3(v, maxSpd = MAX_SPEED) {
  const s = Math.hypot(v[0], v[1], v[2]);
  if (!(s > maxSpd)) return v;
  const k = maxSpd / s;
  return [v[0] * k, v[1] * k, v[2] * k];
}

function interpS2(p0, p1, d, t) {
  if (t <= 0) return p0;
  if (t >= 1) return p1;
  if (d < 1e-6) return norm3([(1 - t) * p0[0] + t * p1[0], (1 - t) * p0[1] + t * p1[1], (1 - t) * p0[2] + t * p1[2]]);
  const sn = Math.sin(d);
  const a = Math.sin((1 - t) * d) / sn;
  const b = Math.sin(t * d) / sn;
  return norm3([a * p0[0] + b * p1[0], a * p0[1] + b * p1[1], a * p0[2] + b * p1[2]]);
}

function fallbackSphereGroup(st) {
  const group = (st.group || []).map((g) => (g && g.M ? g.M.slice() : g.slice()));
  let p0 = null;
  if (typeof sphereMod.commasSphere === 'function') {
    const sc = sphereMod.commasSphere(st);
    if (sc && sc.polys && sc.polys.length && sc.polys[0].center) {
      p0 = norm3(sc.polys[0].center);
    }
  }
  if (!p0) p0 = norm3([0.35, 0.25, 0.9]);
  return { group, p0 };
}

function generateEuclidSyms(key, m, e1, e2, invLat) {
  const L = m.L;
  const h = AREA / L;
  const aSq = Math.hypot(m.v1[0], m.v1[1]);
  const frieze = !!m.frieze;

  let gens = [];
  switch (key) {
    case 'o':
    case 'ii':
      gens = [];
      break;
    case '**':
    case '*x':
    case 'i*':
      gens = [[1, 0, 0, 0, -1, 0]];
      break;
    case 'xx':
    case 'ix':
      gens = [[1, 0, 0.5 * L, 0, -1, 0]];
      break;
    case '*ii':
      gens = [[-1, 0, 0, 0, 1, 0]];
      break;
    case '22i':
      gens = [[-1, 0, 0, 0, -1, 0]];
      break;
    case '2*i':
      gens = [[-1, 0, 0, 0, 1, 0], [-1, 0, 0.5 * L, 0, -1, 0]];
      break;
    case '22*':
      gens = [[1, 0, 0, 0, -1, 0], [-1, 0, 0, 0, -1, 2 * h]];
      break;
    case '22x':
      gens = [[-1, 0, 0, 0, -1, 0], [1, 0, 0.5 * L, 0, -1, 2 * h]];
      break;
    case '*2222':
    case '2*22':
    case '*22i':
      gens = [[-1, 0, 0, 0, 1, 0], [1, 0, 0, 0, -1, 0]];
      break;
    case '*632':
      gens = [[0.5, -SQRT3 / 2, 0, SQRT3 / 2, 0.5, 0], [1, 0, 0, 0, -1, 0]];
      break;
    case '632':
      gens = [[0.5, -SQRT3 / 2, 0, SQRT3 / 2, 0.5, 0]];
      break;
    case '*442':
      gens = [[0, -1, 0, 1, 0, 0], [1, 0, 0, 0, -1, 0]];
      break;
    case '442':
      gens = [[0, -1, 0, 1, 0, 0]];
      break;
    case '4*2':
      gens = [[0, -1, 0, 1, 0, 0], [0, -1, 0.5 * aSq, -1, 0, 0.5 * aSq]];
      break;
    case '*333':
      gens = [[-0.5, -SQRT3 / 2, 0, SQRT3 / 2, -0.5, 0], [-1, 0, 0, 0, 1, 0]];
      break;
    case '333':
      gens = [[-0.5, -SQRT3 / 2, 0, SQRT3 / 2, -0.5, 0]];
      break;
    case '3*3':
      gens = [[-0.5, -SQRT3 / 2, 0, SQRT3 / 2, -0.5, 0], [1, 0, 0, 0, -1, 0]];
      break;
    default:
      gens = [];
      break;
  }

  const wrapT = (bx, by) => {
    if (frieze) {
      return [wrap01Tol(bx / L), 0];
    }
    return [
      wrap01Tol(invLat[0] * bx + invLat[1] * by),
      wrap01Tol(invLat[2] * bx + invLat[3] * by),
    ];
  };

  const compose = (g, f) => [
    g[0] * f[0] + g[1] * f[3],
    g[0] * f[1] + g[1] * f[4],
    g[0] * f[2] + g[1] * f[5] + g[2],
    g[3] * f[0] + g[4] * f[3],
    g[3] * f[1] + g[4] * f[4],
    g[3] * f[2] + g[4] * f[5] + g[5],
  ];

  const cleanIso = (g) => {
    const t = wrapT(g[2], g[5]);
    const bx = frieze ? t[0] * L : t[0] * e1[0] + t[1] * e2[0];
    const by = frieze ? 0 : t[0] * e1[1] + t[1] * e2[1];
    return [g[0], g[1], bx, g[3], g[4], by];
  };

  const isoKey = (g) => {
    const t = wrapT(g[2], g[5]);
    const q = (v) => Math.round(v * 1e5);
    return `${q(g[0])},${q(g[1])},${q(g[3])},${q(g[4])}|${q(t[0])},${q(t[1])}`;
  };

  const all = [[1, 0, 0, 0, 1, 0]];
  const seen = new Set([isoKey(all[0])]);
  for (let head = 0; head < all.length && all.length < 24; head++) {
    const cur = all[head];
    for (const gen of gens) {
      for (const cand of [compose(cur, gen), compose(gen, cur)]) {
        const cleaned = cleanIso(cand);
        const k = isoKey(cleaned);
        if (!seen.has(k)) {
          seen.add(k);
          all.push(cleaned);
        }
      }
    }
  }

  return all.map((g) => {
    const A = [g[0], g[1], g[3], g[4]];
    const d = A[0] * A[3] - A[1] * A[2] < 0 ? -1 : 1;
    if (frieze) {
      const m00 = Math.round(A[0]);
      const m11 = Math.round(A[3]);
      const t = [wrap01Tol(g[2] / L), m11 < 0 ? 1 : 0];
      return { M: [m00, 0, 0, m11], t, A, det: d };
    }
    const ae10 = A[0] * e1[0] + A[1] * e1[1];
    const ae11 = A[2] * e1[0] + A[3] * e1[1];
    const ae20 = A[0] * e2[0] + A[1] * e2[1];
    const ae21 = A[2] * e2[0] + A[3] * e2[1];
    const snap = (v) => (Math.abs(v - Math.round(v)) < 1e-8 ? Math.round(v) : Math.abs(2 * v - Math.round(2 * v)) < 1e-8 ? Math.round(2 * v) / 2 : v);
    const M = [
      snap(invLat[0] * ae10 + invLat[1] * ae11),
      snap(invLat[0] * ae20 + invLat[1] * ae21),
      snap(invLat[2] * ae10 + invLat[3] * ae11),
      snap(invLat[2] * ae20 + invLat[3] * ae21),
    ];
    const t = wrapT(g[2], g[5]);
    return { M, t, A, det: d };
  });
}

function pickGenericEuclidUV(syms, e1, e2, frieze) {
  const cands = [[0.137, 0.289], [0.193, 0.371], [0.271, 0.143], [0.113, 0.419]];
  let best = cands[0];
  let bestScore = -1;
  for (const c of cands) {
    let minD = Infinity;
    for (let k = 1; k < syms.length; k++) {
      const s = syms[k];
      let uk = s.M[0] * c[0] + s.M[1] * c[1] + s.t[0];
      let vk = s.M[2] * c[0] + s.M[3] * c[1] + s.t[1];
      uk = wrap01Tol(uk);
      if (!frieze) vk = wrap01Tol(vk);
      let du = uk - c[0];
      du -= Math.floor(du + 0.5);
      let dv = vk - c[1];
      if (!frieze) dv -= Math.floor(dv + 0.5);
      const dx = du * e1[0] + dv * e2[0];
      const dy = du * e1[1] + dv * e2[1];
      const d = Math.hypot(dx, dy);
      if (d < minD) minD = d;
    }
    if (minD > bestScore) {
      bestScore = minD;
      best = c;
    }
  }
  return best;
}

/**
 * Build the exact fundamental domain for any geometric orbifold (H, E, S); returns null ONLY for bad orbifolds ('B').
 */
/** For every pair of pants, how many cuts away its farthest pair of pants is (the pairs joined along their cuts). */
function pantsReach(st) {
  const n = st.pants.length, at = new Map(), out = new Array(n).fill(0);
  st.pants.forEach((pp, y) => { for (const e of pp) if (e && e.c !== undefined) { if (!at.has(e.c)) at.set(e.c, new Set()); at.get(e.c).add(y); } });
  const next = st.pants.map((pp, y) => { const r = new Set(); for (const e of pp) if (e && e.c !== undefined) for (const z of at.get(e.c)) if (z !== y) r.add(z); return [...r]; });
  for (let y = 0; y < n; y++) {
    const d = new Array(n).fill(-1); d[y] = 0;
    const todo = [y];
    for (let i = 0; i < todo.length; i++) for (const z of next[todo[i]]) if (d[z] < 0) { d[z] = d[todo[i]] + 1; todo.push(z); }
    out[y] = Math.max(...d);
  }
  return out;
}

export function buildFluidDomain(model) {
  if (!model || model.kind === 'B') return null;
  const key = domainShapeKey(model);

  if (model.kind === 'S') {
    const sg = typeof sphereMod.sphereGroup === 'function'
      ? sphereMod.sphereGroup(model.st)
      : fallbackSphereGroup(model.st);
    const group = (sg.group || []).map((g) => (g && g.M ? g.M.slice() : g.slice()));
    const p0 = norm3(sg.p0 || [0.35, 0.25, 0.9]);
    if (!group.length) return null;
    const splatRadius = Math.max(0.035, Math.min(0.22, 0.22 * Math.sqrt(4 / Math.max(1, group.length))));
    return { kind: 'S', key, group, p0, splatRadius };
  }

  if (model.kind === 'E') {
    if (model.euclid) {
      const em = modelOfEuclid(model.st);
      const frieze = !!em.frieze;
      const stripHalf = frieze ? FRIEZE_STRIP_SCALE * em.L : 0;
      const e1 = em.v1.slice();
      const e2 = frieze ? [0, 2 * stripHalf] : em.v2.slice();
      const detB = e1[0] * e2[1] - e1[1] * e2[0];
      const invDet = 1 / detB;
      const invLat = [e2[1] * invDet, -e2[0] * invDet, -e1[1] * invDet, e1[0] * invDet];
      const [a, b, c, d] = invLat;
      const Ginv = [a * a + b * b, a * c + b * d, c * c + d * d];
      const syms = generateEuclidSyms(em.key, em, e1, e2, invLat);
      const uv0 = pickGenericEuclidUV(syms, e1, e2, frieze);
      const area = frieze ? 2 * em.L * stripHalf : em.area;
      const splatRadius = frieze ? 0.14 : Math.max(0.09, Math.min(0.16, 0.14 * Math.sqrt(AREA / Math.max(0.5, area))));
      return {
        kind: 'E',
        key,
        euclidKey: em.key,
        frieze,
        stripHalf,
        e1,
        e2,
        inv: invLat,
        Ginv,
        area,
        splatRadius,
        syms,
        uv0,
      };
    }

    const fm = modelOf(model.st);
    const lat = buildPlaneLattice(fm.v1, fm.v2);
    const [a, b, c, d] = lat.inv;
    const Ginv = [a * a + b * b, a * c + b * d, c * c + d * d];
    const syms = [
      { M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1], det: 1 },
      { M: [-1, 0, 0, -1], t: [0, 0], A: [-1, 0, 0, -1], det: 1 },
    ];
    const uv0 = pickGenericEuclidUV(syms, lat.e1, lat.e2, false);
    return {
      kind: 'E',
      key,
      frieze: false,
      stripHalf: 0,
      e1: lat.e1,
      e2: lat.e2,
      inv: lat.inv,
      Ginv,
      area: AREA,
      splatRadius: 0.14,
      syms,
      uv0,
    };
  }

  const st = model.st;
  const geo = model.geo || geometry(st);

  // Elementary hyperbolic cylinders / tubes (ff, f*, fx)
  if (st.elementary) {
    const elem = st.elementary;
    const L = st.cuts[1].len;
    const p0 = elem === 'ff' ? ORIGIN.slice() : unitPt([0, Math.sinh(0.27), Math.cosh(0.27)]);
    const C0 = toOrigin(p0);
    const C0inv = inv(C0);
    const els = [];
    const seen = new Seen(2e-3);
    seen.add([0, 0, 1], false);
    const takeElem = (G) => {
      const g = tidy(mul(mul(C0, G), C0inv));
      const w = [g[2], g[5], g[8]];
      if (!(w[2] > 1 + 1e-6) || !(w[2] <= Z_FAR) || !Number.isFinite(w[0] + w[1] + w[2])) return;
      const flip = det(g) < 0;
      if (!seen.add(w, flip)) return;
      els.push({ g, w, flip, hops: 0, err: o21Err(g) });
    };
    const span = 6;
    for (let k = -span; k <= span; k++) {
      if (elem === 'ff') {
        if (k !== 0) takeElem(tx(k * L));
      } else if (elem === 'f*') {
        if (k !== 0) takeElem(tx(k * L));
        takeElem(mul(tx(k * L), FLIP_Y));
      } else {
        if (k !== 0) takeElem(k % 2 !== 0 ? mul(tx((k * L) / 2), FLIP_Y) : tx((k * L) / 2));
      }
    }
    const finalPoly = clipKleinDomain(els);
    const wallSeen = new Seen(2e-3);
    wallSeen.add([0, 0, 1], false);
    const walls = [];
    const addWall = (g) => {
      const gm = tidy(g);
      const w = [gm[2], gm[5], gm[8]];
      const flip = det(gm) < 0;
      if (!(w[2] > 1 + 1e-6)) return;
      if (wallSeen.add(w, flip)) walls.push({ w, g: gm, gInv: tidy(inv(gm)), flip });
    };
    if (finalPoly) {
      const used = new Set();
      for (let i = 0; i < finalPoly.own.length; i++) {
        const q = finalPoly.own[i];
        if (q >= 0 && !used.has(q)) {
          used.add(q);
          addWall(els[q].g);
          addWall(inv(els[q].g));
        }
      }
    }
    if (!walls.length) {
      for (const e of els) { addWall(e.g); addWall(inv(e.g)); }
    }
    walls.sort((a, b) => a.w[2] - b.w[2]);
    const trimmed = walls.slice(0, MAX_FLUID_WALLS);
    if (!trimmed.length) return null;

    let rMaxP = 0;
    let domCenter = [0, 0];
    let domHalf = [0.97, 0.97];
    if (finalPoly && finalPoly.P && finalPoly.P.length) {
      const kleinToPoincare = (p) => {
        const r2 = p[0] * p[0] + p[1] * p[1];
        const d = 1 + Math.sqrt(Math.max(0, 1 - r2));
        return [p[0] / d, p[1] / d];
      };
      let minX = 0, maxX = 0, minY = 0, maxY = 0;
      const includePt = (pt) => {
        if (pt[0] < minX) minX = pt[0];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[1] > maxY) maxY = pt[1];
      };
      for (let i = 0; i < finalPoly.P.length; i++) {
        const a = finalPoly.P[i];
        const b = finalPoly.P[(i + 1) % finalPoly.P.length];
        const rK = Math.hypot(a[0], a[1]);
        if (rK < 0.9999) {
          const rP = rK / (1 + Math.sqrt(Math.max(0, 1 - rK * rK)));
          if (rP > rMaxP) rMaxP = rP;
        }
        includePt(kleinToPoincare(a));
        if (finalPoly.own[i] < 0) {
          const ang0 = Math.atan2(a[1], a[0]);
          let dAng = Math.atan2(b[1], b[0]) - ang0;
          if (dAng <= -Math.PI) dAng += 2 * Math.PI;
          else if (dAng > Math.PI) dAng -= 2 * Math.PI;
          for (let s = 1; s <= 4; s++) {
            const ang = ang0 + (s / 5) * dAng;
            includePt([Math.cos(ang), Math.sin(ang)]);
          }
        } else {
          includePt(kleinToPoincare([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])]));
        }
      }
      const padX = Math.max(0.04, 0.07 * (maxX - minX));
      const padY = Math.max(0.04, 0.07 * (maxY - minY));
      const x0 = Math.max(-0.98, minX - padX);
      const x1 = Math.min(0.98, maxX + padX);
      const y0 = Math.max(-0.98, minY - padY);
      const y1 = Math.min(0.98, maxY + padY);
      let cx = 0.5 * (x0 + x1);
      let cy = 0.5 * (y0 + y1);
      let hx = Math.max(0.08, 0.5 * (x1 - x0));
      let hy = Math.max(0.08, 0.5 * (y1 - y0));
      const MAX_BOX_ASPECT = 2.5;
      if (hy > MAX_BOX_ASPECT * hx) { hx = Math.min(0.98, hy / MAX_BOX_ASPECT); cx = Math.max(-0.98 + hx, Math.min(0.98 - hx, cx)); }
      if (hx > MAX_BOX_ASPECT * hy) { hy = Math.min(0.98, hx / MAX_BOX_ASPECT); cy = Math.max(-0.98 + hy, Math.min(0.98 - hy, cy)); }
      domCenter = [cx, cy];
      domHalf = [hx, hy];
    }
    return {
      kind: 'H',
      key,
      domPants: 0,
      p0,
      C0,
      C0inv,
      walls: trimmed,
      rMaxP,
      rBox: 0.97,
      domCenter,
      domHalf,
      hasIdeal: true,
      splatRadius: Math.max(0.075, Math.min(0.22, 0.115 * Math.sqrt(2.5 / Math.PI))),
    };
  }

  if (!st.pants || !st.pants.length) return null;

  // Pick domPants: for cone-crown pick the top twin pants; otherwise prefer non-flat, non-collar; fallback non-flat; fallback 0.
  let domPants = -1;
  if (st.mirrorDouble === 'cone-crown') {
    const topIdx = st.pants.findIndex((pp) => pp[1].twin);
    if (topIdx >= 0 && !geo.hex[topIdx].flat) domPants = topIdx;
  }
  if (domPants < 0) {
    // (of the pairs of pants that will do, the one in the MIDDLE of the surface: the one whose farthest pair of
    // pants is fewest cuts away, the first of them at a tie. The domain is the part of the plane nearer to a point
    // of that pair than to any of its copies, and the fluid's grid is fine round that point and coarse by the
    // rim of the disc: standing in the middle keeps the whole tile as near the middle of the grid as it can be.
    // On a surface of seven handles the first pair of pants is three cuts from the pair the page opens on.)
    const far = pantsReach(st);
    let best = Infinity;
    for (let y = 0; y < geo.hex.length; y++) {
      if (!geo.hex[y].flat && !inCollar(st.pants[y]) && far[y] < best) {
        best = far[y];
        domPants = y;
      }
    }
  }
  if (domPants < 0) {
    for (let y = 0; y < geo.hex.length; y++) {
      if (!inCollar(st.pants[y])) {
        domPants = y;
        break;
      }
    }
  }
  if (domPants < 0) {
    for (let y = 0; y < geo.hex.length; y++) {
      if (!geo.hex[y].flat) {
        domPants = y;
        break;
      }
    }
  }
  if (domPants < 0) domPants = 0;

  // Anchor p0 inside hex[domPants], strictly off all symmetry axes and fixed points.
  const H = geo.hex[domPants];
  const c = H.centre;
  const v0 = H.verts[0];
  let p0;
  if (!H.flat) {
    const v1 = H.verts[Math.floor(H.verts.length / 2)];
    p0 = unitPt([
      c[0] + NUDGE_X * (v0[0] - c[0]) + NUDGE_Y * (v1[0] - c[0]),
      c[1] + NUDGE_X * (v0[1] - c[1]) + NUDGE_Y * (v1[1] - c[1]),
      c[2] + NUDGE_X * (v0[2] - c[2]) + NUDGE_Y * (v1[2] - c[2]),
    ]);
  } else {
    p0 = unitPt([
      c[0] + NUDGE_X * (v0[0] - c[0]),
      c[1] + NUDGE_FLAT_Y,
      c[2] + NUDGE_X * (v0[2] - c[2]),
    ]);
  }

  const C0 = toOrigin(p0);
  const C0inv = inv(C0);
  // Stand local geometry directly on domPants with p0 at ORIGIN so domain is bit-independent of st.view/st.root.
  const geoC = geometry({ ...st, root: domPants, view: C0 });
  const M0ci = inv(geoC.M[domPants]);
  // (a cone point over a crown: the flip across the top pair of pants is a symmetry of THAT pair's frame. Where the
  // domain could not stand on it, its hexagon being flat, as with the cone point of order 2 of 2*32, the domain
  // stands on a pair of pants below, and there the tiles of both parities are the group, as in pane.js.)
  const isConeCrown = st.mirrorDouble === 'cone-crown';
  const domTop = !!(st.pants[domPants] && st.pants[domPants][1] && st.pants[domPants][1].twin);
  const allowBothPar = st.mirrorDouble === 'poly' || st.mirrorDouble === 'two-border' || st.mirrorDouble === 'half-funnel' || (isConeCrown && !domTop);
  const topFlip = isConeCrown && domTop ? mul(mul(geoC.M[domPants], FLIP_X), M0ci) : null;

  const els = [];
  const seen = new Seen(2e-3);
  seen.add([0, 0, 1], false);

  const take = (g, flip, hops = 0, errBound = 0) => {
    const w = [g[2], g[5], g[8]];
    if (!(w[2] > 1 + 1e-6) || !(w[2] <= Z_FAR) || !Number.isFinite(w[0] + w[1] + w[2])) return false;
    const oe = o21Err(g);
    if (!(oe <= (hops === 0 ? 1e-4 * w[2] : 1e-7 * w[2]))) return false;
    const totalErr = Math.max(errBound, oe);
    if (hops > 0 && totalErr > 1e-6) return false;
    const gm = tidy(g);
    const wm = [gm[2], gm[5], gm[8]];
    const flm = det(gm) < 0;
    if (!seen.add(wm, flm)) return false;
    els.push({ g: gm, w: wm, flip: flm, hops, err: totalErr });
    return true;
  };

  let surfArea = areaOf(st.orders, st.H || 0, mirrorsOf(st), st.X || 0, st.halfFunnels || 0);
  const isCompact = !cusped(st) && !(st.F > 0) && !(st.halfFunnels > 0);

  let finalPoly = null;
  let prevSig = null;

  for (const reach of REACHES) {
    const z = Math.cosh(reach);
    for (const t of tilesWithin(geoC, z)) {
      if (t.y !== domPants) continue;
      if (!allowBothPar && t.par !== 0) continue;
      const g = mul(t.M, M0ci);
      const flip = det(g) < 0;
      if (flip && !(st.B || st.X || st.mirrorDouble)) continue;
      take(g, flip, 0, Math.max(1e-13 * g[8], o21Err(g)));
      if (topFlip) {
        const g2 = mul(g, topFlip);
        take(g2, det(g2) < 0, 0, Math.max(1e-13 * g2[8], o21Err(g2)));
      }
    }

    let closedExact = false;
    if (els.length) {
      const baseNear = els.filter((e) => e.hops === 0).sort((a, b) => a.w[2] - b.w[2]).slice(0, 48);
      for (let round = 0; round < 3; round++) {
        const poly = clipKleinDomain(els);
        if (!poly) break;
        finalPoly = poly;
        if (isCompact) {
          let rim = 0;
          for (let i = 0; i < poly.own.length; i++) if (poly.own[i] < 0) rim++;
          if (rim === 0 && poly.P.every((p) => p[0] * p[0] + p[1] * p[1] < 1 - 1e-12)) {
            const area = polyAreaHyp(poly.P.map(kleinToHyp));
            if (Math.abs(area - surfArea) < 1e-3 * (1 + surfArea)) {
              closedExact = true;
              break;
            }
          }
        }
        const ownerIdx = [...new Set(poly.own.filter((q) => q >= 0))];
        const owners = ownerIdx.map((q) => els[q]);
        const before = els.length;

        for (const a of owners) {
          take(inv(a.g), a.flip, a.hops, a.err * 2);
        }

        for (const a of owners) {
          if (a.hops > 1) continue;
          for (const b of baseNear) {
            const prod8 = a.g[8] * b.g[8];
            const baseErr = a.err + b.err + 1e-13 * prod8;
            for (const g of [mul(a.g, b.g), mul(b.g, a.g)]) {
              if (!(g[8] > 1 + 1e-5) || g[8] > Z_FAR) continue;
              const errG = (prod8 / Math.max(1, g[8])) * baseErr;
              if (errG > 1e-6) continue;
              take(g, a.flip !== b.flip, a.hops + 1, errG);
            }
          }
        }
        if (els.length === before || els.length > 20000) break;
      }
    }

    if (!closedExact) finalPoly = clipKleinDomain(els);
    if (!finalPoly) continue;
    if (closedExact) break;

    let rimEdges = 0;
    const ownerSet = new Set();
    for (let i = 0; i < finalPoly.own.length; i++) {
      const o = finalPoly.own[i];
      if (o < 0) rimEdges++;
      else ownerSet.add(o);
    }
    const ownerSig = [...ownerSet].sort((a, b) => a - b).join(',');

    if (isCompact) {
      if (rimEdges === 0) {
        const insideAll = finalPoly.P.every((p) => p[0] * p[0] + p[1] * p[1] < 1 - 1e-12);
        if (insideAll) {
          const polyArea = polyAreaHyp(finalPoly.P.map(kleinToHyp));
          if (Math.abs(polyArea - surfArea) < 1e-3 * (1 + surfArea)) break;
        }
        if (prevSig !== null && ownerSig === prevSig) break;
      }
    } else if (reach >= 6.8 && prevSig !== null && ownerSig === prevSig && ((st.F || 0) > 0 || rimEdges === 0)) {
      break;
    }

    prevSig = ownerSig;
  }

  // Extract owner walls and ensure every selected wall's inverse is included if distinct.
  const wallSeen = new Seen(2e-3);
  wallSeen.add([0, 0, 1], false);
  const selected = [];
  const addWall = (g) => {
    const gm = tidy(g);
    const w = [gm[2], gm[5], gm[8]];
    const flip = det(gm) < 0;
    if (!(w[2] > 1 + 1e-6)) return;
    if (wallSeen.add(w, flip)) {
      selected.push({ w, g: gm, gInv: tidy(inv(gm)), flip });
    }
  };

  if (finalPoly) {
    const used = new Set();
    for (let i = 0; i < finalPoly.own.length; i++) {
      const q = finalPoly.own[i];
      if (q >= 0 && !used.has(q)) {
        used.add(q);
        const e = els[q];
        addWall(e.g);
        addWall(inv(e.g));
      }
    }
  }

  selected.sort((a, b) => a.w[2] - b.w[2]);
  const walls = selected.slice(0, MAX_FLUID_WALLS);
  if (!walls.length) return null;

  let rimEdges = 0;
  let rMaxKlein = 0;
  let rMaxP = 0;
  if (finalPoly) {
    for (let i = 0; i < finalPoly.own.length; i++) {
      if (finalPoly.own[i] < 0) rimEdges++;
    }
    for (let i = 0; i < finalPoly.P.length; i++) {
      const p = finalPoly.P[i];
      const rK = Math.hypot(p[0], p[1]);
      if (rK > rMaxKlein) rMaxKlein = rK;
      if (rK < 0.9999) {
        const rP = rK / (1 + Math.sqrt(Math.max(0, 1 - rK * rK)));
        if (rP > rMaxP) rMaxP = rP;
      }
    }
  }

  const hasIdeal = rimEdges > 0 || rMaxKlein > 0.9985;
  const rBox = hasIdeal ? 0.97 : Math.min(0.96, Math.max(rMaxP * 1.14, rMaxP + 0.06));
  if ((st.F || 0) > 0 || !(surfArea > 0.2)) surfArea = Math.max(2.5, surfArea);
  const splatRadius = Math.max(0.075, Math.min(0.22, 0.115 * Math.sqrt(surfArea / Math.PI)));

  let domCenter = [0, 0];
  let domHalf = [rBox, rBox];
  if (finalPoly && finalPoly.P && finalPoly.P.length) {
    const kleinToPoincare = (p) => {
      const r2 = p[0] * p[0] + p[1] * p[1];
      const d = 1 + Math.sqrt(Math.max(0, 1 - r2));
      return [p[0] / d, p[1] / d];
    };
    let minX = 0, maxX = 0, minY = 0, maxY = 0;
    const includePt = (pt) => {
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    };
    const P = finalPoly.P;
    const own = finalPoly.own;
    const nPoly = P.length;
    for (let i = 0; i < nPoly; i++) {
      const a = P[i];
      const b = P[(i + 1) % nPoly];
      includePt(kleinToPoincare(a));
      if (own[i] < 0) {
        const ang0 = Math.atan2(a[1], a[0]);
        let dAng = Math.atan2(b[1], b[0]) - ang0;
        if (dAng <= -Math.PI) dAng += 2 * Math.PI;
        else if (dAng > Math.PI) dAng -= 2 * Math.PI;
        for (let k = 1; k <= 4; k++) {
          const ang = ang0 + (k / 5) * dAng;
          includePt([Math.cos(ang), Math.sin(ang)]);
        }
      } else {
        includePt(kleinToPoincare([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])]));
      }
    }
    const padX = Math.max(0.04, 0.07 * (maxX - minX));
    const padY = Math.max(0.04, 0.07 * (maxY - minY));
    const x0 = Math.max(-0.98, minX - padX);
    const x1 = Math.min(0.98, maxX + padX);
    const y0 = Math.max(-0.98, minY - padY);
    const y1 = Math.min(0.98, maxY + padY);
    let cx = 0.5 * (x0 + x1);
    let cy = 0.5 * (y0 + y1);
    let hx = Math.max(0.08, 0.5 * (x1 - x0));
    let hy = Math.max(0.08, 0.5 * (y1 - y0));
    const MAX_BOX_ASPECT = 2.5;
    if (hy > MAX_BOX_ASPECT * hx) {
      hx = Math.min(0.98, hy / MAX_BOX_ASPECT);
      cx = Math.max(-0.98 + hx, Math.min(0.98 - hx, cx));
    }
    if (hx > MAX_BOX_ASPECT * hy) {
      hy = Math.min(0.98, hx / MAX_BOX_ASPECT);
      cy = Math.max(-0.98 + hy, Math.min(0.98 - hy, cy));
    }
    domCenter = [cx, cy];
    domHalf = [hx, hy];
  }

  return {
    kind: 'H',
    key,
    domPants,
    p0,
    C0,
    C0inv,
    walls,
    rMaxP,
    rBox,
    domCenter,
    domHalf,
    hasIdeal,
    splatRadius,
  };
}

/**
 * Float64 greedy Dirichlet descent folding `q` into `domain`.
 */
export function foldPoint(domain, q, maxSteps = 48) {
  let curQ = [q[0], q[1], Math.hypot(1, q[0], q[1])];
  let M = I3.slice();
  let flip = false;
  let steps = 0;
  const walls = domain.walls || [];

  for (let s = 0; s < maxSteps; s++) {
    let bestWall = null;
    let bestZn = curQ[2];
    const q0 = curQ[0], q1 = curQ[1], q2 = curQ[2];
    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i];
      const w = wall.w;
      const zn = q2 * w[2] - q0 * w[0] - q1 * w[1];
      if (zn < bestZn) {
        bestZn = zn;
        bestWall = wall;
      }
    }
    if (!bestWall || !(bestZn < q2 - 1e-9 * q2)) break;
    curQ = apply(bestWall.gInv, curQ);
    curQ[2] = Math.hypot(1, curQ[0], curQ[1]);
    M = mul(bestWall.gInv, M);
    flip = flip !== bestWall.flip;
    steps++;
  }

  return { q: curQ, M, flip, steps };
}

/**
 * Picture-to-domain transport matrix (bounded near the domain origin even after large panning).
 */
export function picToDomMatrix(model, domain) {
  if (domain.kind === 'S') {
    return { kind: 'S', view: model.st.view.slice() };
  }
  if (domain.kind === 'E') {
    return { kind: 'E', Vi: invE(model.st.view) };
  }
  const geo = model.geo || geometry(model.st);
  let T = mul(domain.C0, inv(geo.M[domain.domPants]));
  const walls = domain.walls || [];
  for (let s = 0; s < 64; s++) {
    const o0 = T[2], o1 = T[5], o2 = T[8];
    let bestWall = null;
    let bestZn = o2;
    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i];
      const w = wall.w;
      const zn = o2 * w[2] - o0 * w[0] - o1 * w[1];
      if (zn < bestZn) {
        bestZn = zn;
        bestWall = wall;
      }
    }
    if (!bestWall || !(bestZn < o2 - 1e-9 * o2)) break;
    T = tidy(mul(bestWall.gInv, T));
  }
  T = tidy(T);
  return { kind: 'H', M: T, flip: det(T) < 0 };
}

/**
 * The picture a frame ago, for the fluid's shutter (fluid-gl.js, render's `before`): what picToDomMatrix gave then,
 * `was`, carried to stand beside what it gives now, `now`, and how far the picture went between the two.
 *
 * In the hyperbolic plane picToDomMatrix takes the middle of the picture home, so two frames either side of a wall
 * of the fluid's domain differ by an element of the group and not by a small motion (and the page may take another
 * copy of the surface for its own at any frame). The ink is the same in every copy: so the earlier matrix is tried
 * as it is and carried into the copies of the domain that stand near the middle of this frame's picture, and the one
 * that stands nearest to this frame's is taken.
 *
 * `travel` is the farthest that five points of the picture went (its middle and four points 0.6 of the way out), in
 * the picture's own units: the disc's radius, the sphere's radius, the plane's unit. Null when the two are not of
 * one kind, or when the picture went farther than a picture does in one frame (it was set down somewhere else).
 */
export function picToDomBefore(now, was, domain = null) {
  if (!now || !was || now.kind !== was.kind) return null;
  const far = (pts, f, lim) => {
    let t = 0;
    for (const z of pts) { const w = f(z), d = Math.hypot(w[0] - z[0], w[1] - z[1]); if (!(d <= lim)) return -1; if (d > t) t = d; }
    return t;
  };
  const ring = (r) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]];
  if (now.kind === 'H') {
    if (!now.M || !was.M) return null;
    const pts = ring(0.6).map((z) => ({ z, q: apply(now.M, fromDisc(z[0], z[1])) }));
    // (a point of the disc, z: what stands there now stood at inv(B) M z a frame ago)
    const tryB = (B, lim) => {
      const Bi = inv(B);
      let t = 0;
      for (const { z, q } of pts) { const w = toDisc(apply(Bi, q)), d = Math.hypot(w[0] - z[0], w[1] - z[1]); if (!(d <= lim)) return -1; if (d > t) t = d; }
      return t;
    };
    let best = was.M, travel = tryB(was.M, 0.5);
    const walls = (domain && domain.walls) || [];
    if (!walls.length || (travel >= 0 && travel < 1e-9)) return travel < 0 ? null : { kind: 'H', M: best, travel };
    // The copies of the domain to try. The domain is the part of the plane nearer to its own middle O than to any
    // image g O of it, and both frames have the middle of the picture inside it: c now, and c' a frame ago. If the
    // picture went a distance e in between, then for the element h that carries the earlier matrix beside this one
    // h c' is within e of c, so c is no farther from h O than d(c, O) + 2 e. The copies h D that near are walked
    // from the domain itself outwards, over one wall at a time (u is c as the copy h D sees it; over the wall of g
    // stands the copy h g D). A small reach first, which a drag never leaves: a few copies at most. A throw gets a
    // second, wider walk. A small domain (237, *732) is left over two or three walls in one frame of a fast drag.
    const c = apply(now.M, ORIGIN), d0 = Math.acosh(Math.max(1, c[2]));
    const same = (A, B) => { for (let i = 0; i < 9; i++) if (Math.abs(A[i] - B[i]) > 1e-6 * (1 + Math.abs(A[8]))) return false; return true; };
    for (const [reach, enough, most] of [[0.2, 0.2, 40], [0.6, 0.5, 72]]) {
      const lim = Math.cosh(d0 + 2 * reach), seen = [I3];
      let level = [{ h: I3, u: c }];
      for (let depth = 0; depth < 4 && level.length && seen.length < most; depth++) {
        const next = [];
        for (const node of level) {
          for (const wall of walls) {
            if (seen.length >= most) break;
            const u = apply(wall.gInv, node.u);
            if (!(u[2] <= lim)) continue;
            const h = mul(node.h, wall.g);
            if (seen.some((x) => same(x, h))) continue;
            seen.push(h);
            const B = tidy(mul(h, was.M)), t = tryB(B, travel < 0 ? 0.5 : travel);
            if (t >= 0 && (travel < 0 || t < travel)) { travel = t; best = B; }
            next.push({ h, u });
          }
        }
        level = next;
      }
      if (travel >= 0 && travel <= enough) break;
    }
    return travel < 0 ? null : { kind: 'H', M: best, travel };
  }
  if (now.kind === 'E') {
    if (!now.Vi || !was.Vi) return null;
    const V = invE(was.Vi), A = now.Vi;
    const travel = far(ring(1.4), (z) => { const x = A[0] * z[0] + A[1] * z[1] + A[2], y = A[3] * z[0] + A[4] * z[1] + A[5]; return [V[0] * x + V[1] * y + V[2], V[3] * x + V[4] * y + V[5]]; }, 1.2);
    return travel < 0 ? null : { kind: 'E', Vi: was.Vi, travel };
  }
  if (now.kind === 'S') {
    if (!now.view || !was.view) return null;
    const A = now.view, B = was.view;
    // (a point of the picture, p: the point of the sphere there is transpose(A) p, and a frame ago it was drawn at B of that)
    const travel = far(ring(0.6), (z) => {
      const p = [z[0], z[1], Math.sqrt(Math.max(0, 1 - z[0] * z[0] - z[1] * z[1]))];
      const w = [A[0] * p[0] + A[3] * p[1] + A[6] * p[2], A[1] * p[0] + A[4] * p[1] + A[7] * p[2], A[2] * p[0] + A[5] * p[1] + A[8] * p[2]];
      return [B[0] * w[0] + B[1] * w[1] + B[2] * w[2], B[3] * w[0] + B[4] * w[1] + B[5] * w[2]];
    }, 0.5);
    return travel < 0 ? null : { kind: 'S', view: was.view, travel };
  }
  return null;
}

/**
 * Fold a unit vector `p` on S^2 into the spherical Dirichlet fundamental domain around `domain.p0`.
 */
export function foldSpherePoint(domain, p) {
  const pu = norm3(p);
  const group = domain.group || [];
  const p0 = domain.p0 || [0, 0, 1];
  let bestIdx = 0;
  let bestDot = -Infinity;
  for (let k = 0; k < group.length; k++) {
    const g = group[k];
    const gp = apply3(g, p0);
    const d = dot3(pu, gp);
    if (d > bestDot) {
      bestDot = d;
      bestIdx = k;
    }
  }
  const gBest = group[bestIdx];
  const gInv = transpose3(gBest);
  const q = norm3(apply3(gInv, pu));
  return { q, M: gInv, g: gBest, flip: det3(gInv) < 0, idx: bestIdx };
}

/**
 * Symmetric nearby copies of a folded spherical splat around `domain.p0`.
 */
export function nearbySplatCopiesS(domain, pIn, vIn, _rS, maxCopies = MAX_SPLAT_COPIES) {
  const f = foldSpherePoint(domain, pIn);
  const q0 = f.q;
  const vRaw = apply3(f.M, vIn);
  const dq = dot3(vRaw, q0);
  const v0 = [vRaw[0] - dq * q0[0], vRaw[1] - dq * q0[1], vRaw[2] - dq * q0[2]];

  const group = domain.group || [];
  const p0 = domain.p0 || [0, 0, 1];
  const cands = new Array(group.length);
  for (let k = 0; k < group.length; k++) {
    const g = group[k];
    const pk = norm3(apply3(g, q0));
    const vk = apply3(g, v0);
    const isId = Math.abs(g[0] - 1) + Math.abs(g[4] - 1) + Math.abs(g[8] - 1) < 1e-9 && det3(g) > 0;
    const score = dot3(pk, p0) + (isId ? 1e-12 : 0);
    cands[k] = { p: pk, v: vk, score };
  }
  cands.sort((a, b) => b.score - a.score);
  return cands.slice(0, maxCopies).map(({ p, v }) => ({ p, v }));
}

/**
 * Exact orthonormal Poincaré tangent basis in R^{2,1} at disc point `z = [x, y]`.
 */
export function tangentBasis(z) {
  const x = z[0];
  const y = z[1];
  const r2 = x * x + y * y;
  const s = 1 / Math.max(1e-9, 1 - r2);
  const xx = x * x;
  const yy = y * y;
  const xy2 = 2 * x * y;
  return {
    e1: [s * (1 + xx - yy), s * xy2, s * (2 * x)],
    e2: [s * xy2, s * (1 - xx + yy), s * (2 * y)],
  };
}

/**
 * Exact hyperbolic tangent-vector pushforward under O(2,1) motion `M`.
 */
export function pushforwardVel(M, zFrom, vFrom) {
  const bFrom = tangentBasis(zFrom);
  const v3 = [
    vFrom[0] * bFrom.e1[0] + vFrom[1] * bFrom.e2[0],
    vFrom[0] * bFrom.e1[1] + vFrom[1] * bFrom.e2[1],
    vFrom[0] * bFrom.e1[2] + vFrom[1] * bFrom.e2[2],
  ];
  const vp = apply(M, v3);
  const qTo = apply(M, safeFromDisc(zFrom[0], zFrom[1]));
  qTo[2] = Math.hypot(1, qTo[0], qTo[1]);
  const zTo = toDisc(qTo);
  const bTo = tangentBasis(zTo);
  const vTo = [mdot(vp, bTo.e1), mdot(vp, bTo.e2)];
  return { qTo, zTo, vTo };
}

/**
 * Symmetric nearby copies of a folded splat inside the expanded simulation box.
 */
export function nearbySplatCopies(domain, qIn, vIn, rHyp, maxCopies = MAX_SPLAT_COPIES) {
  const qBase = [qIn[0], qIn[1], Math.hypot(1, qIn[0], qIn[1])];
  const zIn = toDisc(qBase);
  const walls = domain.walls || [];

  const dc = domain.domCenter || [0, 0];
  const dh = domain.domHalf || [domain.rBox, domain.rBox];
  const inExpandedBox = (zK) => {
    const r2 = zK[0] * zK[0] + zK[1] * zK[1];
    if (r2 >= 0.996) return false;
    const margin = 2.2 * rHyp * Math.max(0.05, 0.5 * (1 - r2));
    return Math.abs(zK[0] - dc[0]) <= dh[0] + margin && Math.abs(zK[1] - dc[1]) <= dh[1] + margin;
  };

  const kept = [{ g: I3, q: qBase, v: [vIn[0], vIn[1]] }];
  const seen = new Seen();
  seen.add([0, 0, 1], false);

  // Precompute wall images of qBase so depth checks cost 3 multiplies before matrix products.
  const wq = walls.map((wall) => apply(wall.g, qBase));
  const qExpandLim = Math.max(400, 8 * qBase[2]);
  const gExpandLim = Math.cosh(11);

  const queue = [{ g: I3, flip: false, depth: 0, q2: qBase[2] }];
  for (let head = 0; head < queue.length && queue.length < 1024; head++) {
    const node = queue[head];
    if (node.depth >= 4) continue;
    const g = node.g;
    const g6 = g[6], g7 = g[7], g8 = g[8];

    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i];
      const wqi = wq[i];
      const qN2 = g6 * wqi[0] + g7 * wqi[1] + g8 * wqi[2];
      if (qN2 > qExpandLim) continue;

      const gn = mul(g, wall.g);
      if (gn[8] > gExpandLim) continue;
      const flipN = node.flip !== wall.flip;
      if (!seen.add([gn[2], gn[5], gn[8]], flipN)) continue;

      const qK = apply(gn, qBase);
      qK[2] = Math.hypot(1, qK[0], qK[1]);
      const zK = toDisc(qK);

      if (inExpandedBox(zK)) {
        const pf = pushforwardVel(gn, zIn, vIn);
        kept.push({ g: gn, q: pf.qTo, v: pf.vTo });
      }

      if (node.depth + 1 < 4) {
        queue.push({ g: gn, flip: flipN, depth: node.depth + 1, q2: qK[2] });
      }
    }
  }

  // Sort by hyperboloid height ascending (identity first, nearest domain-center copies preserved).
  kept.sort((a, b) => a.q[2] - b.q[2]);
  return kept.slice(0, maxCopies).map(({ q, v }) => ({ q, v }));
}

function interpHyp(p0, p1, d, t) {
  if (t <= 0) return p0;
  if (t >= 1) return p1;
  if (d < 1e-6) return unitPt([(1 - t) * p0[0] + t * p1[0], (1 - t) * p0[1] + t * p1[1], (1 - t) * p0[2] + t * p1[2]]);
  const sh = Math.sinh(d);
  const a = Math.sinh((1 - t) * d) / sh;
  const b = Math.sinh(t * d) / sh;
  return unitPt([a * p0[0] + b * p1[0], a * p0[1] + b * p1[1], a * p0[2] + b * p1[2]]);
}

/**
 * Target CSS-pixel brush radius for a canvas of size W x H.
 */
export function brushTargetPx(W, H) {
  return Math.max(11, Math.min(20, 0.028 * Math.min(W || 400, H || 400)));
}

/**
 * Intrinsic splat radius at hyperboloid/plane point `p` matching `opts.targetPx` on screen,
 * falling back to `domain.splatRadius * radiusScale` when `opts.targetPx` is absent.
 */
export function viewSplatRadius(domain, p, opts = null) {
  const radiusScale = opts && opts.radiusScale > 0 ? opts.radiusScale : 1;
  if (!domain || !opts || !(opts.targetPx > 0)) {
    return (domain ? domain.splatRadius : 0.14) * radiusScale;
  }
  let k;
  if (typeof opts.scaleAt === 'function') {
    k = opts.scaleAt(p);
  } else if (domain.kind === 'H' && opts.geom) {
    k = chartScaleAt(opts.geom, p);
  } else if (domain.kind === 'S') {
    k = opts.scaleS || opts.originScale;
  } else {
    k = opts.scaleE;
  }
  if (!(k > 1e-6)) return domain.splatRadius * radiusScale;
  const want = (opts.targetPx * radiusScale) / k;
  const rMax = Math.min(0.32, Math.max(domain.splatRadius * 1.8, 0.16)) * Math.max(1, radiusScale);
  const rMin = 0.006;
  return Math.max(rMin, Math.min(rMax, want));
}

function liftToS2Screen(pt) {
  if (pt.p && pt.p.length >= 3 && Number.isFinite(pt.p[2])) return norm3(pt.p);
  const z = pt.z || pt.p || [0, 0];
  const r2 = z[0] * z[0] + z[1] * z[1];
  if (r2 >= 1) {
    const r = Math.sqrt(r2) || 1;
    return [z[0] / r, z[1] / r, 0];
  }
  return [z[0], z[1], Math.sqrt(1 - r2)];
}

/**
 * Generate symmetric splat packets along a pointer stroke (or tap splash) in picture coordinates.
 */
export function strokeSplats(model, domain, fromPt, toPt, colorRgb, opts = {}) {
  if (!fromPt || !toPt || !domain) return [];
  const o = opts || {};
  const forceScale = o.forceScale ?? 1;
  const maxSteps = o.maxSteps ?? (o.targetPx > 0 ? 8 : 6);

  if (domain.kind === 'S') {
    const Vt = transpose3(model.st.view || I3);
    const p0 = norm3(apply3(Vt, liftToS2Screen(fromPt)));
    const p1 = norm3(apply3(Vt, liftToS2Screen(toPt)));
    const r0 = viewSplatRadius(domain, p0, o);
    const r1 = viewSplatRadius(domain, p1, o);
    const rMinStep = Math.min(r0, r1);
    const d = sdist(p0, p1);
    const nSteps = Math.max(1, Math.min(maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * rMinStep))));
    const out = [];

    for (let k = 1; k <= nSteps; k++) {
      const t0 = nSteps === 1 ? 0 : (k - 1) / nSteps;
      const t1 = k / nSteps;
      const pA = interpS2(p0, p1, d, t0);
      const pB = interpS2(p0, p1, d, t1);
      const rStep = viewSplatRadius(domain, pB, o);
      const dStep = sdist(pA, pB);
      let v3 = [0, 0, 0];
      if (dStep > 1e-8) {
        const dp = dot3(pA, pB);
        const dir = norm3([dp * pB[0] - pA[0], dp * pB[1] - pA[1], dp * pB[2] - pA[2]]);
        const spd = Math.min(MAX_SPEED, dStep * 14 * forceScale);
        v3 = clampSpeed3([dir[0] * spd, dir[1] * spd, dir[2] * spd]);
      }
      const splats = nearbySplatCopiesS(domain, pB, v3, rStep);
      out.push({ kind: 'S', splats, copies: splats, color: colorRgb, radius: rStep });
    }
    return out;
  }

  if (domain.kind === 'E') {
    const rE = viewSplatRadius(domain, toPt.p || [toPt.z[0], toPt.z[1], 1], o);
    const Vi = invE(model.st.view);
    const pFrom = fromPt.p || [fromPt.z[0], fromPt.z[1], 1];
    const pTo = toPt.p || [toPt.z[0], toPt.z[1], 1];
    const w0 = apply(Vi, pFrom);
    const w1 = apply(Vi, pTo);
    const d = Math.hypot(w1[0] - w0[0], w1[1] - w0[1]);
    const nSteps = Math.max(1, Math.min(maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * rE))));
    const [a, b, c, dd] = domain.inv;
    const out = [];

    for (let k = 1; k <= nSteps; k++) {
      const t0 = nSteps === 1 ? 0 : (k - 1) / nSteps;
      const t1 = k / nSteps;
      const ax = w0[0] + t0 * (w1[0] - w0[0]);
      const ay = w0[1] + t0 * (w1[1] - w0[1]);
      const bx = w0[0] + t1 * (w1[0] - w0[0]);
      const by = w0[1] + t1 * (w1[1] - w0[1]);
      if (domain.frieze && Math.abs(by) > domain.stripHalf * 1.15) continue;
      const u = wrap01(a * bx + b * by);
      const vRaw = domain.frieze ? 0.5 + c * bx + dd * by : wrap01(c * bx + dd * by);
      const v = domain.frieze ? Math.max(0.02, Math.min(0.98, vRaw)) : vRaw;
      const [vx, vy] = clampSpeed((bx - ax) * 14 * forceScale, (by - ay) * 14 * forceScale);
      out.push({ kind: 'E', uv: [u, v], v: [vx, vy], color: colorRgb, radius: rE });
    }
    return out;
  }

  const p0 = fromPt.p || safeFromDisc(fromPt.z[0], fromPt.z[1]);
  const p1 = toPt.p || safeFromDisc(toPt.z[0], toPt.z[1]);
  const r0 = viewSplatRadius(domain, p0, o);
  const r1 = viewSplatRadius(domain, p1, o);
  const rMinStep = Math.min(r0, r1);
  const d = dist(p0, p1);
  const nSteps = Math.max(1, Math.min(maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * rMinStep))));
  const { M: picM } = picToDomMatrix(model, domain);
  const out = [];

  for (let k = 1; k <= nSteps; k++) {
    const t0 = nSteps === 1 ? 0 : (k - 1) / nSteps;
    const t1 = k / nSteps;
    const pA = interpHyp(p0, p1, d, t0);
    const pB = interpHyp(p0, p1, d, t1);
    const rStep = viewSplatRadius(domain, pB, o);
    const qRawA = apply(picM, pA);
    const qRawB = apply(picM, pB);
    const folded = foldPoint(domain, qRawB);
    const qA = apply(folded.M, qRawA);
    qA[2] = Math.hypot(1, qA[0], qA[1]);
    const qB = folded.q;
    const zA = toDisc(qA);
    const zB = toDisc(qB);
    const conf = 2 / Math.max(0.04, 1 - (zB[0] * zB[0] + zB[1] * zB[1]));
    const [vx, vy] = clampSpeed((zB[0] - zA[0]) * conf * 14 * forceScale, (zB[1] - zA[1]) * conf * 14 * forceScale);
    const copies = nearbySplatCopies(domain, qB, [vx, vy], rStep);
    out.push({ kind: 'H', copies, color: colorRgb, radius: rStep });
  }
  return out;
}

const STARTER_COLORS = [
  [0.06, 0.84, 0.94],
  [0.98, 0.42, 0.14],
  [0.14, 0.90, 0.54],
  [0.86, 0.28, 0.96],
  [0.98, 0.78, 0.12],
  [0.24, 0.56, 0.98],
];

/**
 * Generate vivid symmetric starter splats inside the domain so Fluid immediately flows and swirls.
 */
export function starterSplats(domain, count = 4, opts = {}) {
  const n = Math.max(1, count | 0);
  const defaultR = domain.kind === 'H' && domain.rMaxP > 0.05 && domain.rMaxP < 0.45
    ? Math.max(0.036, Math.min(domain.splatRadius, 0.165 * domain.rMaxP))
    : domain.splatRadius;
  const splatR = Number.isFinite(opts?.radius) && opts.radius > 0 ? opts.radius : defaultR;
  const out = [];

  if (domain.kind === 'S') {
    const p0 = norm3(domain.p0 || [0, 0, 1]);
    const ref = Math.abs(p0[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const c1 = [p0[1] * ref[2] - p0[2] * ref[1], p0[2] * ref[0] - p0[0] * ref[2], p0[0] * ref[1] - p0[1] * ref[0]];
    const e1 = norm3(c1);
    const e2 = norm3([p0[1] * e1[2] - p0[2] * e1[1], p0[2] * e1[0] - p0[0] * e1[2], p0[0] * e1[1] - p0[1] * e1[0]]);
    const gLen = Math.max(1, (domain.group || []).length);
    const radOff = Math.min(0.38, Math.max(0.05, 1.5 * splatR));
    const spd = 4.6 * Math.min(1.0, Math.max(0.45, Math.sqrt(4 / gLen)));
    for (let k = 0; k < n; k++) {
      const ang = (k * 2 * Math.PI) / n + 0.37;
      const rk = radOff * (0.85 + 0.25 * (k % 2));
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const pRaw = norm3([
        p0[0] + rk * (ca * e1[0] + sa * e2[0]),
        p0[1] + rk * (ca * e1[1] + sa * e2[1]),
        p0[2] + rk * (ca * e1[2] + sa * e2[2]),
      ]);
      const ux = -sa * e1[0] + ca * e2[0], uy = -sa * e1[1] + ca * e2[1], uz = -sa * e1[2] + ca * e2[2];
      const rx = ca * e1[0] + sa * e2[0], ry = ca * e1[1] + sa * e2[1], rz = ca * e1[2] + sa * e2[2];
      const vTmp = [0.94 * ux - 0.34 * rx, 0.94 * uy - 0.34 * ry, 0.94 * uz - 0.34 * rz];
      const dv = dot3(vTmp, pRaw);
      const vDir = norm3([vTmp[0] - dv * pRaw[0], vTmp[1] - dv * pRaw[1], vTmp[2] - dv * pRaw[2]]);
      const vIn = [vDir[0] * spd, vDir[1] * spd, vDir[2] * spd];
      const splats = nearbySplatCopiesS(domain, pRaw, vIn, splatR);
      out.push({
        kind: 'S',
        splats,
        copies: splats,
        color: STARTER_COLORS[k % STARTER_COLORS.length],
        radius: splatR,
      });
    }
    return out;
  }

  if (domain.kind === 'E') {
    const [a, b, c, d] = domain.inv;
    const detInv = a * d - b * c;
    // Direct Jacobian columns e1, e2 map lattice offsets back to world tangent velocities.
    for (let k = 0; k < n; k++) {
      const ang = (k * 2 * Math.PI) / n + 0.41;
      const u = wrap01(0.5 + (domain.frieze ? 0.22 : 0.24) * Math.cos(ang));
      const v = domain.frieze ? 0.5 + 0.18 * Math.sin(ang) : wrap01(0.5 + 0.24 * Math.sin(ang));
      const tx0 = -Math.sin(ang);
      const ty0 = Math.cos(ang);
      // Scale lattice tangential vector to world velocity (~5.5 world units/s).
      const wx = domain.e1[0] * tx0 + domain.e2[0] * ty0;
      const wy = domain.e1[1] * tx0 + domain.e2[1] * ty0;
      const wLen = Math.hypot(wx, wy) || (Math.abs(detInv) > 0 ? 1 : 1);
      const spd = 5.5;
      out.push({
        kind: 'E',
        uv: [u, v],
        v: [(wx / wLen) * spd, (wy / wLen) * spd],
        color: STARTER_COLORS[k % STARTER_COLORS.length],
        radius: splatR,
      });
    }
    return out;
  }

  const baseR = domain.rMaxP > 0.08
    ? Math.min(0.52, 0.46 * domain.rMaxP)
    : Math.min(0.42, 0.48 * Math.min(domain.domHalf ? domain.domHalf[0] : 0.9, domain.domHalf ? domain.domHalf[1] : 0.9));
  for (let k = 0; k < n; k++) {
    const ang = (k * 2 * Math.PI) / n + 0.37;
    const rk = baseR * (0.85 + 0.24 * (k % 2));
    const qRaw = safeFromDisc(rk * Math.cos(ang), rk * Math.sin(ang));
    const folded = foldPoint(domain, qRaw);
    const zIn = toDisc(folded.q);
    const r = Math.hypot(zIn[0], zIn[1]);
    const ux = r > 1e-4 ? -zIn[1] / r : -Math.sin(ang);
    const uy = r > 1e-4 ? zIn[0] / r : Math.cos(ang);
    const rx = r > 1e-4 ? -zIn[0] / r : -Math.cos(ang);
    const ry = r > 1e-4 ? -zIn[1] / r : -Math.sin(ang);
    const domScale = domain.rMaxP > 0.05 ? Math.min(1.0, Math.max(0.42, domain.rMaxP / 0.55)) : 0.85;
    const spd = 5.4 * domScale;
    const vIn = [spd * (0.94 * ux + 0.34 * rx), spd * (0.94 * uy + 0.34 * ry)];
    const copies = nearbySplatCopies(domain, folded.q, vIn, splatR);
    out.push({
      kind: 'H',
      copies,
      color: STARTER_COLORS[k % STARTER_COLORS.length],
      radius: splatR,
    });
  }
  return out;
}
