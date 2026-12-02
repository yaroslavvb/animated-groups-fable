// ideal.js — ideal hyperbolic geometry (null vectors at infinity, parabolic stabilizers, horocycles, ideal domains).
// Pure module with zero DOM dependencies; leaves standalone/classification-of-surfaces unmodified while extending
// its domain / analysis / motif machinery to signatures containing ∞ (cusps and infinity-mirror corners).

import { geometry, mul, apply, I3 } from '../../classification-of-surfaces/src/sym/geom.js';
import { census, nameOf } from '../../classification-of-surfaces/src/zipper/engine.js';
import { frac, fadd, fsub, fval, PRICE } from '../../classification-of-surfaces/src/sym/orbifold.js';

const TAU = 2 * Math.PI;
const PI = Math.PI;
const GH_BASE = geometry('H');

// ---- Lorentz & PSU(1,1) x Z2 primitives (self-contained so ideal.js has zero circular imports)
export const ldot = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
export const lcross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  -(a[0] * b[1] - a[1] * b[0]),
];

/** True iff p is a positive null vector on the light cone (an ideal point on the Poincare/Klein disc boundary). */
export function isIdealPt(p) {
  if (!p || p.length < 3 || !(p[2] > 0) || p[2] > 1e6) return false;
  const l = p[0] * p[0] + p[1] * p[1] - p[2] * p[2];
  return Math.abs(l) < 0.25 && Math.abs(l) <= 1e-6 * p[2] * p[2];
}

/** Normalize an ideal null vector to unit circle [cos th, sin th, 1]. */
export function normIdeal(v) {
  const r = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / r, v[1] / r, 1];
}

/** Normalize a finite hyperboloid point (z > 0, x^2 + y^2 - z^2 = -1). */
export function normFinite(v) {
  const l = Math.sqrt(Math.max(1e-30, v[2] * v[2] - v[0] * v[0] - v[1] * v[1]));
  const s = v[2] < 0 ? -1 : 1;
  return [(s * v[0]) / l, (s * v[1]) / l, (s * v[2]) / l];
}

/** Transform a finite or ideal point by a Lorentz matrix M, preserving finite/ideal normalization. */
export function transformAny(G, M, p) {
  if (G.kind === 'H' && isIdealPt(p)) return normIdeal(apply(M, p));
  return G.norm(apply(M, p));
}

/** Project a finite or ideal hyperboloid point to the Poincare disc (unit circle for ideal points). */
export function toDiscAny(p) {
  if (isIdealPt(p)) return [p[0] / p[2], p[1] / p[2]];
  return [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
}

/** Spacelike unit normal of the hyperbolic geodesic through a and b (each finite or ideal). */
export function lineNorm(a, b) {
  const N = lcross(a, b);
  const nn = Math.sqrt(Math.max(1e-30, ldot(N, N)));
  return [N[0] / nn, N[1] / nn, N[2] / nn];
}

/** Exact hyperbolic distance from finite point p to the geodesic through a, b (each finite or ideal). */
export function lineDistAny(p, a, b) {
  const n = lineNorm(a, b);
  return Math.asinh(Math.abs(ldot(p, n)));
}

/** Exact orthogonal foot of finite point p on the geodesic through a, b (each finite or ideal). */
export function footOnAny(p, a, b) {
  const n = lineNorm(a, b);
  const s = ldot(p, n);
  return normFinite([p[0] - s * n[0], p[1] - s * n[1], p[2] - s * n[2]]);
}

/** Point at hyperbolic distance d from finite point p along the ray toward ideal point X. */
export function pointTowardIdeal(p, X, d) {
  const c = Math.max(1e-15, -ldot(p, X));
  const k = Math.exp(-d), s = Math.sinh(d) / c;
  return normFinite([k * p[0] + s * X[0], k * p[1] + s * X[1], k * p[2] + s * X[2]]);
}

/** Exact Lorentz reflection matrix across the geodesic through a, b (each finite or ideal). */
export function reflectMatrixAny(a, b) {
  const [nx, ny, nz] = lineNorm(a, b);
  return [
    1 - 2 * nx * nx, -2 * nx * ny, 2 * nx * nz,
    -2 * ny * nx, 1 - 2 * ny * ny, 2 * ny * nz,
    -2 * nz * nx, -2 * nz * ny, 1 + 2 * nz * nz,
  ];
}

const boostTo0 = (p) => {
  const [x, y, z] = p, k = 1 / (z + 1);
  return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z];
};
const psuI = () => [1, 0, 0, 0, 0];
const psuNorm = (g) => {
  const s = 1 / Math.sqrt(Math.max(1e-30, g[0] * g[0] + g[1] * g[1] - g[2] * g[2] - g[3] * g[3]));
  return [g[0] * s, g[1] * s, g[2] * s, g[3] * s, g[4]];
};
const psuInv = (g) => (g[4] ? [g[0], g[1], -g[2], g[3], 1] : [g[0], -g[1], -g[2], -g[3], 0]);
const psuMul = (g1, g2) => {
  const ar1 = g1[0], ai1 = g1[1], br1 = g1[2], bi1 = g1[3];
  const ar2 = g2[0], ai2 = g1[4] ? -g2[1] : g2[1];
  const br2 = g2[2], bi2 = g1[4] ? -g2[3] : g2[3];
  return psuNorm([
    (ar1 * ar2 - ai1 * ai2) + (br1 * br2 + bi1 * bi2),
    (ar1 * ai2 + ai1 * ar2) + (bi1 * br2 - br1 * bi2),
    (ar1 * br2 - ai1 * bi2) + (br1 * ar2 + bi1 * ai2),
    (ar1 * bi2 + ai1 * br2) + (bi1 * ar2 - br1 * ai2),
    g1[4] ^ g2[4],
  ]);
};
const psuRot = (th) => [Math.cos(th / 2), Math.sin(th / 2), 0, 0, 0];
const psuBoostFrom0 = (p) => { const s = Math.sqrt(2 * (p[2] + 1)); return [s / 2, 0, p[0] / s, p[1] / s, 0]; };
const psuApplyDisc = (g, w) => {
  const u = w[0], v = g[4] ? -w[1] : w[1];
  const nr = g[0] * u - g[1] * v + g[2], ni = g[0] * v + g[1] * u + g[3];
  const dr = g[2] * u + g[3] * v + g[0], di = g[2] * v - g[3] * u - g[1];
  const d2 = dr * dr + di * di;
  return [(nr * dr + ni * di) / d2, (ni * dr - nr * di) / d2];
};
const psuToSO21 = (g) => {
  const ar = g[0], ai = g[1], br = g[2], bi = g[3], s = g[4] ? -1 : 1;
  const a2r = ar * ar - ai * ai, a2i = 2 * ar * ai, b2r = br * br - bi * bi, b2i = 2 * br * bi;
  return [
    a2r + b2r, s * (b2i - a2i), 2 * (ar * br - ai * bi),
    a2i + b2i, s * (a2r - b2r), 2 * (ar * bi + ai * br),
    2 * (ar * br + ai * bi), s * 2 * (ar * bi - ai * br), ar * ar + ai * ai + br * br + bi * bi,
  ];
};

/** Exact PSU(1,1) frame at finite point p pointing toward q (where q may be finite or ideal). */
export function psuFrameAt(p, q) {
  const qr = apply(boostTo0(p), q);
  return psuMul(psuBoostFrom0(p), psuRot(Math.atan2(qr[1], qr[0])));
}

/** Exact PSU(1,1) frame along directed geodesic a -> b (finite-finite, finite-ideal, ideal-finite, or ideal-ideal). */
export function psuFrameAny(a, b) {
  const ia = isIdealPt(a), ib = isIdealPt(b);
  if (!ia) return psuFrameAt(a, b);
  if (!ib) return psuMul(psuFrameAt(b, a), [0, 1, 0, 0, 0]);
  const p0 = footOnAny([0, 0, 1], a, b);
  return psuFrameAt(p0, b);
}

/** Exact PSU(1,1) x Z2 reflection across geodesic a -> b (each finite or ideal). */
export function psuReflectAny(a, b) {
  const F = psuFrameAny(a, b);
  return psuMul(F, psuMul([1, 0, 0, 0, 1], psuInv(F)));
}

/**
 * Exact PSU(1,1) x Z2 gluing mapping directed edge (c -> d) onto (a -> b) if rev, or onto (b -> a) if !rev.
 * Works whenever at least one endpoint of the edge is finite; returns null if both endpoints are ideal.
 */
export function psuFitEdge(c, d, a, b, rev = false) {
  const p0 = rev ? a : b, p1 = rev ? b : a;
  if (!isIdealPt(c) && !isIdealPt(p0)) {
    return psuMul(psuFrameAt(p0, p1), psuMul(rev ? [1, 0, 0, 0, 1] : psuI(), psuInv(psuFrameAt(c, d))));
  }
  if (!isIdealPt(d) && !isIdealPt(p1)) {
    return psuMul(psuFrameAt(p1, p0), psuMul(rev ? [1, 0, 0, 0, 1] : psuI(), psuInv(psuFrameAt(d, c))));
  }
  return null;
}

// ---- Signature helpers supporting Infinity (cusps and ideal mirror corners)
export const hasInfinity = (sig) => !!sig && (sig.cones.includes(Infinity) || sig.stars.some((c) => c.includes(Infinity)));
export const orderText = (n) => (n === Infinity ? '∞' : String(n));
export const orderAscii = (n) => (n === Infinity ? 'i' : String(n));

export const sigTextAscii = (sig) =>
  'o'.repeat(sig.o) + sig.cones.map(orderAscii).join('') + sig.stars.map((c) => '*' + c.map(orderAscii).join('')).join('') + 'x'.repeat(sig.x);

export const sigTextPretty = (sig) =>
  'o'.repeat(sig.o) + sig.cones.map(orderText).join('') + sig.stars.map((c) => '∗' + c.map(orderText).join('')).join('') + '×'.repeat(sig.x);

/** Exact Conway orbifold cost (as a rational fraction), supporting cone/corner orders equal to Infinity. */
export function costOfAny(sig) {
  let c = frac(2 * sig.o + sig.x + sig.stars.length);
  for (const n of sig.cones) c = fadd(c, n === Infinity ? frac(1, 1) : PRICE.cone(n));
  for (const st of sig.stars) for (const n of st) c = fadd(c, n === Infinity ? frac(1, 2) : PRICE.corner(n));
  return c;
}

/** True iff sig contains Infinity and has Euler characteristic 0 (a flat frieze / strip, not hyperbolic). */
export function isFrieze(sig) {
  if (!sig || !hasInfinity(sig)) return false;
  const c = costOfAny(sig);
  return c.n === 2 * c.d;
}

/** Parse a signature allowing digits 2..9 and ∞ / i / I / inf / infinity (for both cones and mirror corners). */
export function parseIdeal(text) {
  const s = String(text == null ? '' : text)
    .replace(/[\s,;·]+/g, '')
    .replace(/[∗＊⋆✱]/g, '*')
    .replace(/[×✕✖X]/g, 'x')
    .replace(/[○◦∘◯oO0]/g, 'o')
    .replace(/infinity|inf/gi, 'i')
    .replace(/[∞iI]/g, 'i');
  if (!/^[2-9i*xo]*$/.test(s)) return null;
  const count = (ch) => s.split(ch).length - 1;
  const o = count('o'), x = count('x');
  const core = s.replace(/[ox]/g, '');
  const m = /^([2-9i]*)((?:\*[2-9i]*)*)$/.exec(core);
  if (!m) return null;
  const ord = (ch) => (ch === 'i' ? Infinity : Number(ch));
  const sig = {
    o,
    cones: [...m[1]].map(ord),
    stars: m[2] ? m[2].split('*').slice(1).map((d) => [...d].map(ord)) : [],
    x,
  };
  if (sig.o && sig.x) { sig.x += 2 * sig.o; sig.o = 0; }
  const len = sig.o + sig.x + sig.cones.length + sig.stars.reduce((acc, c) => acc + 1 + c.length, 0);
  const room = 2 * sig.o + sig.x + sig.cones.length + sig.stars.length;
  if (len > 14 || room > 12 || sig.stars.some((c) => c.length > 6)) return null;
  return sig;
}

/** Exact Gauss-Bonnet area of a hyperbolic domain (finite or ideal) from its vertex angles. */
export function domainAreaH(D, A = null) {
  const n = D.n;
  if (!n) return 0;
  if (A && A.angles && A.angles.length === n) {
    return (n - 2) * PI - A.angles.reduce((s, a) => s + a, 0);
  }
  const ideal = D.ideal || D.verts.map(isIdealPt);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    if (ideal[i]) continue;
    const prev = D.verts[(i + n - 1) % n], next = D.verts[(i + 1) % n];
    const f1 = psuFrameAt(D.verts[i], prev), f2 = psuFrameAt(D.verts[i], next);
    const rel = psuMul(psuInv(f1), f2);
    sum += Math.abs(Math.atan2(2 * rel[0] * rel[1], rel[0] * rel[0] - rel[1] * rel[1]));
  }
  return (n - 2) * PI - sum;
}

/** Build a domain object supporting both finite and ideal vertices. */
export function makeDomainIdeal(G, verts, edges, extra = {}) {
  const n = verts.length;
  const ideal = G.kind === 'H' ? verts.map(isIdealPt) : new Array(n).fill(false);
  const hasIdeal = ideal.some(Boolean);
  const D = { G, verts, edges, n, ideal, hasIdeal, ...extra };
  if (!D.at) {
    if (G.kind === 'H' && hasIdeal) {
      // Interior point: weighted average of finite vertices plus points along ideal rays; guaranteed inside convex polygon
      const s = [0, 0, 0];
      let anyFinite = false;
      for (let i = 0; i < n; i++) {
        if (!ideal[i]) {
          anyFinite = true;
          const w = 1 + 0.31 * Math.sin(1 + 2.3 * i);
          s[0] += w * verts[i][0]; s[1] += w * verts[i][1]; s[2] += w * verts[i][2];
        }
      }
      if (!anyFinite) {
        // All vertices ideal: average their unit-circle directions in Klein disc (strictly inside convex ideal hull)
        let kx = 0, ky = 0, tw = 0;
        for (let i = 0; i < n; i++) {
          const w = 1 + 0.17 * Math.sin(1 + 2.3 * i);
          kx += w * (verts[i][0] / verts[i][2]);
          ky += w * (verts[i][1] / verts[i][2]);
          tw += w;
        }
        kx /= tw; ky /= tw;
        const k2 = Math.min(0.95, kx * kx + ky * ky);
        const sc = 1 / Math.sqrt(Math.max(1e-12, 1 - k2));
        D.at = [kx * sc, ky * sc, sc];
      } else {
        // Mix in closest points on any ideal-ideal edges so D.at stays strictly interior even with collinear finite vertices
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          if (ideal[i] && ideal[j]) {
            const fp = footOnAny([0, 0, 1], verts[i], verts[j]);
            s[0] += 0.6 * fp[0]; s[1] += 0.6 * fp[1]; s[2] += 0.6 * fp[2];
          }
        }
        D.at = normFinite(s);
      }
    } else {
      const s = [0, 0, 0];
      verts.forEach((v, i) => {
        const w = 1 + 0.31 * Math.sin(1 + 2.3 * i);
        s[0] += w * v[0]; s[1] += w * v[1]; s[2] += w * v[2];
      });
      D.at = G.norm(s);
    }
  }
  D.clear = n
    ? Math.min(...verts.map((v, i) => (G.kind === 'H' ? lineDistAny(D.at, v, verts[(i + 1) % n]) : G.lineDist(D.at, v, verts[(i + 1) % n]))))
    : PI / 2;
  return D;
}

/**
 * Compute exact parabolic stabilizer and horocycle-of-length-1 parameters for each ideal vertex of D.
 * Returns [{ v, cls, isCorner, cos, sin, s, absS, refX, X, P }].
 */
export function extractIdealData(D, A) {
  if (!D.hasIdeal || D.G.kind !== 'H') return [];
  const { n, verts, edges } = D;
  const maps2 = A.maps2;
  const next = (i) => (i + 1) % n, prev = (i) => (i + n - 1) % n;
  const step = (v, e) => {
    const ed = edges[e];
    if (ed.mirror) return null;
    const isStart = e === v, j = ed.to, atStart = ed.rev ? isStart : !isStart;
    return { v: atStart ? j : next(j), e: atStart ? prev(j) : next(j), g: maps2[e] };
  };
  const atD = toDiscAny(D.at);
  const ideals = [];

  for (const cl of A.classes) {
    if (cl.n !== Infinity) continue;
    for (const v of cl.verts) {
      let P = null;
      if (cl.kind === 'cone') {
        let g = psuI(), curV = v, curE = v;
        for (let guard = 0; guard < 4 * n; guard++) {
          const nx = step(curV, curE);
          if (!nx) break;
          g = psuMul(g, nx.g);
          curV = nx.v; curE = nx.e;
          if (curV === v && curE === v) { P = g; break; }
        }
        if (P && P[4]) P = psuMul(P, P);
      } else {
        // Walk forward from (v, v) to the right mirror, and backward from (v, prev(v)) to the left mirror
        let gR = psuI(), cV = v, cE = v, mirR = -1;
        for (let guard = 0; guard < 4 * n; guard++) {
          if (edges[cE].mirror) { mirR = cE; break; }
          const nx = step(cV, cE);
          if (!nx) break;
          gR = psuMul(gR, nx.g); cV = nx.v; cE = nx.e;
        }
        let gL = psuI(), bV = v, bE = prev(v), mirL = -1;
        for (let guard = 0; guard < 4 * n; guard++) {
          if (edges[bE].mirror) { mirL = bE; break; }
          const nx = step(bV, bE);
          if (!nx) break;
          gL = psuMul(gL, nx.g); bV = nx.v; bE = nx.e;
        }
        if (mirR >= 0 && mirL >= 0) {
          const rR = psuMul(gR, psuMul(maps2[mirR], psuInv(gR)));
          const rL = psuMul(gL, psuMul(maps2[mirL], psuInv(gL)));
          P = psuMul(rR, rL);
        }
      }
      if (!P) continue;
      const w0 = toDiscAny(verts[v]);
      const th = Math.atan2(w0[1], w0[0]);
      const cos = Math.cos(th), sin = Math.sin(th);
      const R = psuRot(-th);
      const P1 = psuMul(R, psuMul(P, psuInv(R)));
      const w1 = psuApplyDisc(P1, [0, 0]);
      const den = (1 - w1[0]) * (1 - w1[0]) + w1[1] * w1[1];
      if (!(den > 1e-18)) continue;
      const s = (-2 * w1[1]) / den;
      const absS = Math.abs(s);
      if (!(absS > 1e-10)) continue;
      // Rotate D.at into the same Cayley frame (w0 -> +1 -> infinity in UHP)
      const ax = cos * atD[0] + sin * atD[1];
      const ay = -sin * atD[0] + cos * atD[1];
      const aDen = (1 - ax) * (1 - ax) + ay * ay;
      const refX = aDen > 1e-18 ? (-2 * ay) / aDen : 0;
      const X = [absS * cos, absS * sin, absS];
      ideals.push({ v, cls: cl.id, isCorner: cl.kind === 'corner', cos, sin, s, absS, refX, X, P });
    }
  }
  return ideals;
}

/**
 * Fold a hyperbolic domain with finite and/or ideal vertices on paper (ideal-aware equivalent of orbifold.js analyse).
 * Accepts optional explicit `maps2Override` (PSU(1,1) x Z2 edge maps) for domains with ideal-ideal glued edges.
 */
export function analyseIdeal(D, maps2Override = null) {
  const { G, verts, edges, n } = D;
  const maps2In = maps2Override || D.maps2 || null;
  if (!n) {
    return { angles: [], maps: [], maps2: [], classes: [], cls: [], stars: [], surface: { o: 0, star: 0, x: 0, X: 0 }, cones: [], cost: frac(0), chi: frac(2), word: '', pairs: [], glides: [], letter: [], ideals: [] };
  }
  const ideal = D.ideal || (G.kind === 'H' ? verts.map(isIdealPt) : new Array(n).fill(false));
  const next = (i) => (i + 1) % n, prev = (i) => (i + n - 1) % n;

  const angles = verts.map((v, i) => {
    if (ideal[i]) return 0;
    const a = verts[prev(i)], b = verts[next(i)];
    if (G.kind === 'H' && (ideal[prev(i)] || ideal[next(i)])) {
      const f1 = psuFrameAt(v, a), f2 = psuFrameAt(v, b);
      const rel = psuMul(psuInv(f1), f2);
      return Math.abs(Math.atan2(2 * rel[0] * rel[1], rel[0] * rel[0] - rel[1] * rel[1]));
    }
    return G.angle(v, a, b);
  });

  const maps2 = new Array(n);
  for (let i = 0; i < n; i++) {
    if (maps2In && maps2In[i]) {
      maps2[i] = maps2In[i];
      continue;
    }
    const e = edges[i], a = verts[i], b = verts[next(i)];
    if (e.mirror) {
      maps2[i] = psuReflectAny(a, b);
    } else if (e.to > i) {
      const c = verts[e.to], d = verts[next(e.to)];
      const g = psuFitEdge(c, d, a, b, !!e.rev);
      if (!g) throw new Error(`analyseIdeal: cannot infer gluing for ideal-ideal edge ${i}`);
      maps2[i] = g;
      maps2[e.to] = psuInv(g);
    }
  }
  const maps = maps2.map(psuToSO21);

  const step = (v, e) => {
    const ed = edges[e];
    if (ed.mirror) return null;
    const isStart = e === v, j = ed.to, atStart = ed.rev ? isStart : !isStart;
    return atStart ? [j, prev(j)] : [next(j), next(j)];
  };
  const cls = new Array(n).fill(-1), classes = [];
  for (let v0 = 0; v0 < n; v0++) {
    if (cls[v0] >= 0) continue;
    const members = [v0];
    let closed = false, ends = null, st = [v0, v0], guard = 0;
    for (;;) {
      const nx = step(st[0], st[1]);
      if (!nx) { ends = [null, { e: st[1], side: st[1] === st[0] ? 'start' : 'end' }]; break; }
      if (nx[0] === v0 && nx[1] === v0) { closed = true; break; }
      members.push(nx[0]); st = nx;
      if (++guard > 4 * n) throw new Error('analyseIdeal: corners do not close');
    }
    if (!closed) {
      st = [v0, prev(v0)];
      for (;;) {
        const nx = step(st[0], st[1]);
        if (!nx) { ends[0] = { e: st[1], side: st[1] === st[0] ? 'start' : 'end' }; break; }
        members.unshift(nx[0]); st = nx;
        if (++guard > 8 * n) throw new Error('analyseIdeal: corners do not close');
      }
    }
    const allIdeal = members.every((v) => ideal[v]);
    let total = 0, order;
    if (allIdeal) {
      total = 0;
      order = Infinity;
    } else {
      total = members.reduce((s, v) => s + angles[v], 0);
      const q = (closed ? TAU : PI) / total;
      order = Math.round(q);
      if (Math.abs(q - order) > 1e-5 || order < 1) throw new Error(`analyseIdeal: corners ${members} meet with angle ${total}`);
    }
    const id = classes.length;
    for (const v of members) { if (cls[v] >= 0) throw new Error('analyseIdeal: duplicate vertex class'); cls[v] = id; }
    classes.push({ id, kind: closed ? 'cone' : 'corner', n: order, verts: members, total, ends, ideal: allIdeal });
  }

  const endAt = new Map();
  for (const c of classes) if (c.ends) c.ends.forEach((en, k) => endAt.set(en.e + ':' + en.side, { c, k }));
  const stars = [], seen = new Set();
  for (let e0 = 0; e0 < n; e0++) {
    if (!edges[e0].mirror || seen.has(e0)) continue;
    const star = { edges: [], corners: [] };
    let e = e0, side = 'end', guard = 0;
    do {
      seen.add(e); star.edges.push(e);
      const hit = endAt.get(e + ':' + side);
      if (!hit) throw new Error('analyseIdeal: mirror edge ends nowhere');
      if (hit.c.n > 1) star.corners.push(hit.c.id);
      const other = hit.c.ends[1 - hit.k];
      e = other.e; side = other.side === 'start' ? 'end' : 'start';
      if (++guard > 2 * n) throw new Error('analyseIdeal: boundary does not close');
    } while (!(e === e0 && side === 'end'));
    stars.push(star);
  }

  const ids = 'abcdefghijklmnopqrstuvwxyz';
  let k = 0;
  const letter = new Array(n).fill(null);
  const toks = edges.map((ed, i) => {
    if (ed.mirror) return 'm' + i + '!';
    if (ed.to > i) { letter[i] = letter[ed.to] = ids[k++]; return letter[i]; }
    return letter[i] + (ed.rev ? '' : '-');
  });
  const word = toks.join(' ');
  const cen = census([word])[0], surface = nameOf(cen);
  if (surface.star !== stars.length) throw new Error('analyseIdeal: boundary count mismatch');

  const cones = classes.filter((c) => c.kind === 'cone' && c.n > 1).sort((a, b) => (b.n === Infinity ? 1e9 : b.n) - (a.n === Infinity ? 1e9 : a.n)).map((c) => c.id);
  let cost = frac(2 * surface.o + surface.x + stars.length);
  for (const id of cones) cost = fadd(cost, classes[id].n === Infinity ? frac(1, 1) : PRICE.cone(classes[id].n));
  for (const s of stars) for (const id of s.corners) cost = fadd(cost, classes[id].n === Infinity ? frac(1, 2) : PRICE.corner(classes[id].n));
  const chi = fsub(frac(2), cost);

  const pairs = [], glides = [];
  edges.forEach((ed, i) => {
    if (ed.mirror || ed.to < i) return;
    const pr = { i, j: ed.to, rev: !!ed.rev, letter: letter[i] };
    pairs.push(pr);
    if (!ed.rev) return;
    const M = maps[i];
    const mid = (a, b) => G.mix(a, b, 0.5);
    const ptOnEdge = (idx) => {
      const a = verts[idx], b = verts[next(idx)];
      if (!ideal[idx] && !ideal[next(idx)]) return mid(a, b);
      return footOnAny(D.at, a, b);
    };
    const cand = [];
    for (const p of [D.at, ptOnEdge(ed.to), !ideal[ed.to] ? verts[ed.to] : null, !ideal[next(ed.to)] ? verts[next(ed.to)] : null]) {
      if (!p) continue;
      cand.push(mid(p, apply(M, p)));
    }
    let best = null;
    for (let a = 0; a < cand.length; a++) {
      for (let b = a + 1; b < cand.length; b++) {
        const d = G.dist(cand[a], cand[b]);
        if (!best || d > best.d) best = { d, a: cand[a], b: cand[b] };
      }
    }
    if (!best || best.d < 1e-6) {
      glides.push({ ...pr, seg: [ptOnEdge(ed.to), ptOnEdge(i)] });
      return;
    }
    glides.push({ ...pr, seg: [footOnAny(ptOnEdge(ed.to), best.a, best.b), footOnAny(ptOnEdge(i), best.a, best.b)] });
  });

  const A = { angles, maps, maps2, classes, cls, stars, surface, cones, cost, chi, word, pairs, glides, letter };
  A.ideals = extractIdealData(D, A);
  return A;
}

// ---- Inscribed-circle hyperbolic polygons with ideal vertices (domains.js generalized to d = Infinity)
export function inscribedIdeal(divs) {
  const half = divs.map((d) => (d === Infinity ? 0 : PI / (2 * d)));
  const phiOf = (r) => half.map((a) => Math.asin(Math.min(1, Math.cos(a) / Math.cosh(r))));
  const total = (r) => phiOf(r).reduce((s, p) => s + 2 * p, 0);
  let lo = 0, hi = 14;
  for (let i = 0; i < 90; i++) {
    const m = (lo + hi) / 2;
    if (total(m) > TAU) lo = m; else hi = m;
  }
  const r = (lo + hi) / 2;
  const phi = phiOf(r), verts = [];
  let th = -2 * phi[0] - PI / 2;
  for (let i = 0; i < divs.length; i++) {
    th += phi[i];
    if (divs[i] === Infinity) {
      verts.push([Math.cos(th), Math.sin(th), 1]);
    } else {
      const c = Math.cos(phi[i]);
      const d = Math.atanh(Math.min(0.9999999999, Math.tanh(r) / c));
      verts.push(GH_BASE.polar(d, th));
    }
    th += phi[i];
  }
  return { G: GH_BASE, verts, r };
}

/** half(divs, labels) generalized to ideal vertices (exact reflection gluings even when all vertices are ideal). */
export function halfIdeal(divs, labels) {
  const P = inscribedIdeal(divs), G = P.G, V = P.verts, n = V.length;
  const k = labels.findIndex((l) => l !== 'm');
  const at0 = G.polar(0.0001, 0.3);
  if (k < 0) {
    return makeDomainIdeal(G, V, labels.map(() => ({ mirror: true })), { at: at0, cells: [{ verts: V, at: at0 }] });
  }
  const at = (j) => V[((j % n) + n) % n], lab = (j) => labels[((j % n) + n) % n];
  const rhoPsu = psuReflectAny(at(k), at(k + 1));
  const rho = psuToSO21(rhoPsu);
  const cells = [
    { verts: V, at: at0 },
    { verts: V.map((v) => transformAny(G, rho, v)).reverse(), at: transformAny(G, rho, at0), twin: true },
  ];
  const verts = [], edges = [], maps2 = [];
  for (let q = 0; q <= n - 1; q++) verts.push(at(k + 1 + q));
  for (let q = 1; q <= n - 2; q++) verts.push(transformAny(G, rho, at(k - q)));
  const m = 2 * n - 2;
  for (let q = 0; q < m; q++) {
    const e = q <= n - 2 ? k + 1 + q : k - 1 - (q - (n - 1)), l = lab(e);
    edges.push(l === 'm' ? { mirror: true } : { to: 2 * n - 3 - q, rev: l === 'g' });
  }
  // Exact gluing spinors from the half-polygon's side reflections (works even when all vertices are ideal!)
  for (let q = 0; q < m; q++) {
    const ed = edges[q];
    if (ed.mirror) {
      maps2[q] = psuReflectAny(verts[q], verts[(q + 1) % m]);
    } else if (q <= n - 2) {
      const e = k + 1 + q;
      if (lab(e) === 's') {
        const reflE = psuReflectAny(at(e), at(e + 1));
        const g = psuMul(reflE, rhoPsu);
        maps2[q] = g;
        maps2[ed.to] = psuInv(g);
      } else {
        const c = verts[ed.to], d = verts[(ed.to + 1) % m];
        const g = psuFitEdge(c, d, verts[q], verts[(q + 1) % m], true);
        maps2[q] = g;
        maps2[ed.to] = psuInv(g);
      }
    }
  }
  return makeDomainIdeal(G, verts, edges, { at: at0, cells, maps2 });
}

/** Textbook canonical hyperbolic domain for any hyperbolic signature containing Infinity. */
export function canonicalIdeal(sig) {
  const N = 4 * sig.o + 2 * sig.x + sig.cones.length + sig.stars.length;
  if (N < 2) return null;
  const main = N / 2, divs = [], marks = [];
  const put = (div, mark) => { divs.push(div); marks.push(mark); };
  if (N === 2 && sig.cones.length === 1 && sig.stars.length === 1) {
    put(sig.cones[0] === Infinity ? Infinity : sig.cones[0] / 2, ['e', 1]);
    put(2, null);
    for (const c of sig.stars[0]) put(c, null);
    put(2, ['e', -1]);
  } else {
    for (let i = 0; i < sig.o; i++) {
      put(main, ['a' + i, 1]); put(main, ['b' + i, 1]);
      put(main, ['a' + i, -1]); put(main, ['b' + i, -1]);
    }
    for (let i = 0; i < sig.x; i++) {
      put(main, ['c' + i, 1]); put(main, ['c' + i, 1]);
    }
    sig.cones.forEach((n, i) => {
      put(main, ['e' + i, 1]);
      put(n === Infinity ? Infinity : n / 2, ['e' + i, -1]);
    });
    sig.stars.forEach((corners, i) => {
      put(main, ['h' + i, 1]);
      put(2, null);
      for (const c of corners) put(c, null);
      put(2, ['h' + i, -1]);
    });
  }
  const P = inscribedIdeal(divs);
  const edges = marks.map((m, i) => {
    if (!m) return { mirror: true };
    const j = marks.findIndex((q, idx) => idx !== i && q && q[0] === m[0]);
    return { to: j, rev: marks[j][1] === m[1] };
  });
  return makeDomainIdeal(P.G, P.verts, edges, { at: P.G.polar(0.0001, 0.3) });
}

/** Build a hyperbolic ideal domain for any hyperbolic signature containing Infinity; null if not hyperbolic. */
export function domainOfIdeal(sig) {
  if (!sig || !hasInfinity(sig)) return null;
  const cost = costOfAny(sig);
  if (!(fval(cost) > 2 + 1e-12)) return null; // spherical / invalid / flat frieze
  // Pure kaleidoscope *c1...ck
  if (sig.o === 0 && sig.x === 0 && sig.cones.length === 0 && sig.stars.length === 1 && sig.stars[0].length >= 3) {
    return halfIdeal(sig.stars[0], new Array(sig.stars[0].length).fill('m'));
  }
  // Pure gyration group p1...pk
  if (sig.o === 0 && sig.x === 0 && sig.stars.length === 0 && sig.cones.length >= 3) {
    return halfIdeal(sig.cones, new Array(sig.cones.length).fill('s'));
  }
  return canonicalIdeal(sig);
}

// ---- Ideal-safe Paisley motif generator (matches motifs.js on finite vertices and stays finite inside ideal corners)
function strokeComma({ turn, fat, taper = 1, n = 32 }) {
  const w = (t) => fat * Math.pow(1 - t, taper), out = [], inn = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = turn * t;
    out.push([(1 + w(t)) * Math.cos(a), (1 + w(t)) * Math.sin(a)]);
    inn.push([(1 - w(t)) * Math.cos(a), (1 - w(t)) * Math.sin(a)]);
  }
  const pts = out.slice();
  pts.push(...inn.reverse());
  for (let i = 1; i < 14; i++) {
    const b = PI + (PI * i) / 14;
    pts.push([1 + fat * Math.cos(b), fat * Math.sin(b)]);
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let far = 0;
  for (const p of pts) far = Math.max(far, Math.hypot(p[0] - cx, p[1] - cy));
  const fit = (p) => [(p[0] - cx) / far, (p[1] - cy) / far];
  const tip = fit([Math.cos(turn), Math.sin(turn)]);
  return { pts: pts.map(fit), tip: Math.atan2(tip[1], tip[0]) };
}
const BIG = strokeComma({ turn: 3.25, fat: 0.6, taper: 0.9 });
const SMALL = strokeComma({ turn: 1.5, fat: 0.42, taper: 0.8, n: 16 });

export function designIdeal(D) {
  const G = D.G, n = D.n, out = [];
  const chart = (c) => {
    const T = G.translate(G.origin, c), Ti = G.inv ? G.inv(T) : [T[0], T[3], -T[6], T[1], T[4], -T[7], -T[2], -T[5], T[8]];
    return {
      to: (x, y) => apply(T, G.polar(Math.hypot(x, y), Math.atan2(y, x))),
      from: (p) => { const q = apply(Ti, p), r = G.dist(G.origin, G.norm(q)), a = Math.atan2(q[1], q[0]); return [r * Math.cos(a), r * Math.sin(a)]; },
    };
  };
  const placed = (ch, unit, size, turn) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    return unit.map(([x, y]) => ch.to(size * (x * c - y * s), size * (x * s + y * c)));
  };
  const cells = (D.cells || [{ verts: D.verts, at: D.at }]).map((c) => {
    const m = c.verts.length;
    const room = m ? Math.min(...c.verts.map((v, i) => lineDistAny(c.at, v, c.verts[(i + 1) % m]))) : n ? D.clear : 0.8;
    return { ...c, room: Math.max(0.08, room), ch: chart(c.at) };
  });
  for (const c of cells) {
    const big = (c.twin ? 0.76 : 0.93) * c.room;
    out.push({ pts: placed(c.ch, BIG.pts, big, c.twin ? 2.0 : -0.6), min: 2.4 });
    const m = c.verts.length;
    for (let i = 0; i < m; i++) {
      const v = c.verts[i], a = c.verts[(i + m - 1) % m], b = c.verts[(i + 1) % m];
      const vIdeal = isIdealPt(v);
      if (!vIdeal) {
        const ang = (isIdealPt(a) || isIdealPt(b))
          ? (() => { const f1 = psuFrameAt(v, a), f2 = psuFrameAt(v, b), rel = psuMul(psuInv(f1), f2); return Math.abs(Math.atan2(2 * rel[0] * rel[1], rel[0] * rel[0] - rel[1] * rel[1])); })()
          : G.angle(v, a, b);
        if (ang > 2.3) continue;
        const at = (t) => { const p = G.mix(c.at, v, t); return { p, room: Math.min(lineDistAny(p, a, v), lineDistAny(p, v, b)), gap: G.dist(c.at, p) - 0.97 * c.room }; };
        let lo = 0, hi = 1;
        for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2, q = at(mid); if (q.room > q.gap) lo = mid; else hi = mid; }
        const q = at((lo + hi) / 2), r = 0.9 * Math.min(q.room, q.gap);
        if (!(r > 0.24 * c.room)) continue;
        const cq = chart(q.p), [vx, vy] = cq.from(v);
        out.push({ pts: placed(cq, SMALL.pts, r, Math.atan2(vy, vx) - SMALL.tip + (c.twin ? 0.9 : 0)), min: 11 });
      } else {
        // Ideal corner / cusp: march out along the geodesic ray c.at -> v to find the inscribed secondary comma clearing the big comma
        const at = (d) => { const p = pointTowardIdeal(c.at, v, d); return { p, room: Math.min(lineDistAny(p, a, v), lineDistAny(p, v, b)), gap: d - 0.97 * c.room }; };
        let lo = 0.97 * c.room, hi = 0.97 * c.room + 3.5;
        for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2, q = at(mid); if (q.room > q.gap) lo = mid; else hi = mid; }
        const q = at((lo + hi) / 2), r = 0.88 * Math.min(q.room, q.gap);
        if (!(r > 0.24 * c.room)) continue;
        const cq = chart(q.p);
        const pNext = pointTowardIdeal(q.p, v, 0.3);
        const [vx, vy] = cq.from(pNext);
        out.push({ pts: placed(cq, SMALL.pts, r, Math.atan2(vy, vx) - SMALL.tip + (c.twin ? 0.9 : 0)), min: 11 });
      }
    }
  }
  return out;
}

/**
 * Bind tokens of a signature (possibly with Infinity orders) to the analysis A (ideal-aware equivalent of catalog.js bind).
 */
export function bindIdeal(tokens, A) {
  const out = new Array(tokens.length).fill(null);
  let i = 0, o = 0, x = 0;
  while (i < tokens.length && tokens[i].t === 'o') { out[i] = { t: 'o', k: o++ }; i++; }
  const coneIdx = [];
  while (i < tokens.length && tokens[i].t === 'd') coneIdx.push(i++);
  const groups = [];
  while (i < tokens.length && tokens[i].t === '*') {
    const g = { at: i, digits: [] };
    i++;
    while (i < tokens.length && tokens[i].t === 'd') g.digits.push(i++);
    groups.push(g);
  }
  while (i < tokens.length && tokens[i].t === 'x') { out[i] = { t: 'x', k: x++ }; i++; }
  if (i !== tokens.length) throw new Error('bindIdeal: unexpected token order');
  if (o !== A.surface.o || x !== A.surface.x) throw new Error('bindIdeal: handle/crosscap count mismatch');
  const free = A.cones.slice();
  for (const t of coneIdx) {
    const k = free.findIndex((id) => A.classes[id].n === tokens[t].v);
    if (k < 0) throw new Error('bindIdeal: missing cone ' + tokens[t].v);
    out[t] = { t: 'd', role: 'cone', cls: free[k] };
    free.splice(k, 1);
  }
  if (free.length) throw new Error('bindIdeal: extra cones');
  const left = A.stars.map((_, k) => k);
  for (const g of groups) {
    const want = g.digits.map((t) => tokens[t].v), m = want.length;
    let found = null;
    for (const k of left) {
      const have = A.stars[k].corners;
      if (have.length !== m) continue;
      if (m === 0) { found = { k, ids: [] }; break; }
      for (const dir of [1, -1]) {
        for (let r = 0; r < m && !found; r++) {
          const ids = want.map((_, q) => have[(((r + dir * q) % m) + m) % m]);
          if (ids.every((id, q) => A.classes[id].n === want[q])) found = { k, ids };
        }
      }
      if (found) break;
    }
    if (!found) throw new Error('bindIdeal: missing star corners');
    left.splice(left.indexOf(found.k), 1);
    out[g.at] = { t: '*', star: found.k };
    g.digits.forEach((t, q) => { out[t] = { t: 'd', role: 'corner', cls: found.ids[q], star: found.k }; });
  }
  if (left.length) throw new Error('bindIdeal: extra stars');
  return out;
}

/**
 * Parabolic horocycle jump for a disc point qD using A.ideals: if qD lies inside an ideal vertex's horoball
 * with sideways offset > 0.75 period, apply P^{-k} in O(1) time to snap it to the central strip.
 * Returns { qD, gJump } where gJump is the PSU(1,1) symmetry applied (qD_new = gJump^{-1}(qD_old)), or null if no jump.
 */
export function parabolicJumpDisc(ideals, qD) {
  if (!ideals || !ideals.length) return null;
  for (let i = 0; i < ideals.length; i++) {
    const id = ideals[i];
    const ax = id.cos * qD[0] + id.sin * qD[1];
    const ay = -id.sin * qD[0] + id.cos * qD[1];
    const dx = 1 - ax, dy = -ay;
    const den = dx * dx + dy * dy;
    if (!(den > 1e-18)) continue;
    const r2 = ax * ax + ay * ay;
    const y = (1 - r2) / den;
    if (!(y > 0.02 * id.absS)) continue;
    const x = (-2 * ay) / den;
    const u = (x - id.refX) / id.s;
    if (Math.abs(u) < 0.85) continue;
    const k = Math.round(u);
    if (k === 0) continue;
    // Apply P^k to the tile accumulator (i.e. shift qD by P^{-k}: z -> z - k*s in UHP)
    const xn = x - k * id.s;
    const d2 = xn * xn + (y + 1) * (y + 1);
    const wx = (xn * xn + y * y - 1) / d2;
    const wy = (-2 * xn) / d2;
    const qNew = [id.cos * wx - id.sin * wy, id.sin * wx + id.cos * wy];
    // In Cayley frame (z = i*(1+w)/(1-w)), z -> z + sh has a = 1 + i*(sh/2), b = -i*(sh/2)
    const sh = k * id.s;
    const halfSh = 0.5 * sh;
    const g1 = [1, halfSh, 0, -halfSh, 0];
    const R = psuRot(Math.atan2(id.sin, id.cos));
    const gJump = psuMul(R, psuMul(g1, psuInv(R)));
    return { qD: qNew, gJump };
  }
  return null;
}

/**
 * Cusp depth of disc point qD inside the deepest horocycle of length 1 of A.ideals:
 * depth = ln(y / absS) = -ln(-<p, X>). Positive inside the horoball, negative outside.
 */
export function maxCuspDepthDisc(ideals, qD) {
  if (!ideals || !ideals.length) return -Infinity;
  let best = -Infinity;
  const r2 = qD[0] * qD[0] + qD[1] * qD[1];
  for (let i = 0; i < ideals.length; i++) {
    const id = ideals[i];
    const ax = id.cos * qD[0] + id.sin * qD[1];
    const ay = -id.sin * qD[0] + id.cos * qD[1];
    const den = (1 - ax) * (1 - ax) + ay * ay;
    if (!(den > 1e-18)) return Infinity;
    const y = Math.max(1e-18, 1 - r2) / den;
    const depth = Math.log(y / id.absS);
    if (depth > best) best = depth;
  }
  return best;
}
