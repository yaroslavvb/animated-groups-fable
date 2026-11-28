// psu.js — the hyperbolic plane's motions as PSU(1,1) x Z2 (a pair of complex numbers and a flip), and what the
// pattern pane needs to hand a pattern to the WebGL renderer and to follow a two-finger scroll.
//
// COPIED, Fri 27 Nov 2026 (week 48), from animated-groups-fable 6fed9dea, standalone/two-features-two-handles/src/:
//   handles.js      psuI, psuNorm, psuInv, psuMul, psuApplyDisc, psuToSO21, discDist, so21ToPSU (and their private helpers)
//   pattern-ext.js  wheelPanTransform, smoothClosedPath, locateTilePSU (and their private helpers)
// each as it stands there. A motion g = [ar, ai, br, bi, flip] acts on the disc by w -> (a w + b) / (conj(b) w + conj(a)),
// after w -> conj(w) when flip is set. The pane keeps its view as a 3 x 3 matrix (geom.js) and converts.

import { apply, det } from '../geom.js';

const boostTo0 = (p) => { const [x, y, z] = p, k = 1 / (z + 1); return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z]; };
const normH = (v) => {
  const l = Math.sqrt(Math.abs(v[0] * v[0] + v[1] * v[1] - v[2] * v[2])) || 1;
  const s = v[2] < 0 ? -1 : 1;
  return [(s * v[0]) / l, (s * v[1]) / l, (s * v[2]) / l];
};


export const psuI = () => [1, 0, 0, 0, 0];
export const psuNorm = (g) => {
  const s = 1 / Math.sqrt(Math.max(1e-30, g[0] * g[0] + g[1] * g[1] - g[2] * g[2] - g[3] * g[3]));
  return [g[0] * s, g[1] * s, g[2] * s, g[3] * s, g[4]];
};
export const psuInv = (g) => (g[4] ? [g[0], g[1], -g[2], g[3], 1] : [g[0], -g[1], -g[2], -g[3], 0]);
export const psuMul = (g1, g2) => {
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
export const psuApplyDisc = (g, w) => {
  const u = w[0], v = g[4] ? -w[1] : w[1];
  const nr = g[0] * u - g[1] * v + g[2], ni = g[0] * v + g[1] * u + g[3];
  const dr = g[2] * u + g[3] * v + g[0], di = g[2] * v - g[3] * u - g[1];
  const d2 = dr * dr + di * di;
  return [(nr * dr + ni * di) / d2, (ni * dr - nr * di) / d2];
};
export const psuToSO21 = (g) => {
  const ar = g[0], ai = g[1], br = g[2], bi = g[3], s = g[4] ? -1 : 1;
  const a2r = ar * ar - ai * ai, a2i = 2 * ar * ai, b2r = br * br - bi * bi, b2i = 2 * br * bi;
  return [
    a2r + b2r, s * (b2i - a2i), 2 * (ar * br - ai * bi),
    a2i + b2i, s * (a2r - b2r), 2 * (ar * bi + ai * br),
    2 * (ar * br + ai * bi), s * 2 * (ar * bi - ai * br), ar * ar + ai * ai + br * br + bi * bi,
  ];
};
export const discDist = (w1, w2) => {
  const dx = w1[0] - w2[0], dy = w1[1] - w2[1];
  const r1 = w1[0] * w1[0] + w1[1] * w1[1], r2 = w2[0] * w2[0] + w2[1] * w2[1];
  const den = Math.max(1e-30, (1 - r1) * (1 - r2));
  return Math.acosh(1 + (2 * (dx * dx + dy * dy)) / den);
};
const psuBoostFrom0 = (p) => { const s = Math.sqrt(2 * (p[2] + 1)); return [s / 2, 0, p[0] / s, p[1] / s, 0]; };
const psuRot = (th) => [Math.cos(th / 2), Math.sin(th / 2), 0, 0, 0];

export function so21ToPSU(M, flip) {
  const p = normH([M[2], M[5], M[8]]);
  const t0 = apply(boostTo0(p), [M[0], M[3], M[6]]);
  const g = psuMul(psuBoostFrom0(p), psuRot(Math.atan2(t0[1], t0[0])));
  const rev = (flip === true || flip === false) ? flip : det(M) < 0;
  return rev ? [g[0], g[1], g[2], g[3], 1] : g;
}


/** Center-anchored wheel pan transform: immune to off-center hyperbolic/spherical curvature. */
export function wheelPanTransform(G, R, dx, dy) {
  const u = -dx / R, v = dy / R, d2 = u * u + v * v;
  let to;
  if (G.kind === 'E') to = [u, v, 1];
  else if (G.kind === 'S') {
    if (d2 >= 1) { const l = Math.sqrt(d2); to = [u / l, v / l, 0]; }
    else to = [u, v, Math.sqrt(1 - d2)];
  } else {
    const m = Math.min(1, 0.93 / Math.sqrt(d2 || 1e-12)), a = u * m, b = v * m, q = a * a + b * b;
    to = [(2 * a) / (1 - q), (2 * b) / (1 - q), (1 + q) / (1 - q)];
  }
  return G.translate(G.origin, to);
}


/**
 * Emit a smooth closed centripetal Catmull-Rom spline (alpha = 0.5) as cubic Bezier segments
 * on `path` for deduplicated screen-space vertices `(xs[0..count-1], ys[0..count-1])`,
 * preserving sharp corners (turn angle > 60 deg, e.g. comma tail tips).
 */
export function smoothClosedPath(path, xs, ys, count, buf = null) {
  if (count <= 0) return;
  if (count < 3 || typeof path.bezierCurveTo !== 'function') {
    path.moveTo(xs[0], ys[0]);
    for (let i = 1; i < count; i++) path.lineTo(xs[i], ys[i]);
    if (count >= 2 && typeof path.closePath === 'function') path.closePath();
    return;
  }
  const b = buf && buf.cap >= count ? buf : {
    dx: new Float64Array(count),
    dy: new Float64Array(count),
    len: new Float64Array(count),
    rt: new Float64Array(count),
    tx: new Float64Array(count),
    ty: new Float64Array(count),
    sharp: new Uint8Array(count),
  };
  const { dx, dy, len, rt, tx, ty, sharp } = b;
  for (let i = 0; i < count; i++) {
    const j = i + 1 === count ? 0 : i + 1;
    const vx = xs[j] - xs[i], vy = ys[j] - ys[i];
    const l = Math.hypot(vx, vy) || 1e-9;
    dx[i] = vx; dy[i] = vy; len[i] = l; rt[i] = Math.sqrt(l);
  }
  for (let i = 0; i < count; i++) {
    const p = i === 0 ? count - 1 : i - 1;
    const cosTurn = (dx[p] * dx[i] + dy[p] * dy[i]) / (len[p] * len[i]);
    if (cosTurn < 0.5) { sharp[i] = 1; continue; }
    sharp[i] = 0;
    const dp = rt[p], di = rt[i], s = dp + di || 1e-9;
    const w1 = di / (dp * s), w2 = dp / (di * s);
    tx[i] = w1 * dx[p] + w2 * dx[i];
    ty[i] = w1 * dy[p] + w2 * dy[i];
  }
  path.moveTo(xs[0], ys[0]);
  for (let i = 0; i < count; i++) {
    const j = i + 1 === count ? 0 : i + 1;
    if (sharp[i] && sharp[j]) { path.lineTo(xs[j], ys[j]); continue; }
    const d3 = rt[i] / 3;
    let c1x, c1y, c2x, c2y;
    if (sharp[i]) {
      c2x = xs[j] - d3 * tx[j]; c2y = ys[j] - d3 * ty[j];
      c1x = (xs[i] + 2 * xs[j]) / 3 - d3 * tx[j]; c1y = (ys[i] + 2 * ys[j]) / 3 - d3 * ty[j];
    } else if (sharp[j]) {
      c1x = xs[i] + d3 * tx[i]; c1y = ys[i] + d3 * ty[i];
      c2x = (xs[j] + 2 * xs[i]) / 3 + d3 * tx[i]; c2y = (ys[j] + 2 * ys[i]) / 3 + d3 * ty[i];
    } else {
      c1x = xs[i] + d3 * tx[i]; c1y = ys[i] + d3 * ty[i];
      c2x = xs[j] - d3 * tx[j]; c2y = ys[j] - d3 * ty[j];
    }
    path.bezierCurveTo(c1x, c1y, c2x, c2y, xs[j], ys[j]);
  }
  path.closePath();
}

const clampDisc = (w) => {
  const r = Math.hypot(w[0], w[1]);
  return r >= 1 - 1e-12 ? [(w[0] * (1 - 1e-12)) / r, (w[1] * (1 - 1e-12)) / r] : w;
};
const discToKlein = (w) => { const r2 = w[0] * w[0] + w[1] * w[1], s = 1 / (1 + r2); return [2 * w[0] * s, 2 * w[1] * s, 1]; };
const kleinToDisc = (k) => { const r2 = k[0] * k[0] + k[1] * k[1], s = 1 / (1 + Math.sqrt(Math.max(1e-15, 1 - r2))); return [k[0] * s, k[1] * s]; };
const buildKleinNorms = (D) => {
  if (D._kleinNorms) return D._kleinNorms;
  const norms = [];
  for (let i = 0; i < D.n; i++) {
    const a = D.verts[i], b = D.verts[(i + 1) % D.n];
    const N = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const l = Math.hypot(N[0], N[1], N[2]) || 1;
    const u = [N[0] / l, N[1] / l, N[2] / l];
    if (u[0] * D.at[0] + u[1] * D.at[1] + u[2] * D.at[2] < 0) { u[0] = -u[0]; u[1] = -u[1]; u[2] = -u[2]; }
    norms.push(u);
  }
  D._kleinNorms = norms;
  return norms;
};


/** Exact Cyrus-Beck geodesic ray-marcher in Klein disc + PSU(1,1) x Z2 returning tile g containing `targetDisc`. */
export function locateTilePSU(D, A, targetDisc, maxSteps = 400) {
  if (!D.n) return { g: psuI(), inside: true, steps: 0 };
  const target = clampDisc(targetDisc);
  const maps2 = A.maps2 || A.maps.map((M, i) => so21ToPSU(M, !!(D.edges[i].mirror || D.edges[i].rev)));
  const norms = buildKleinNorms(D);
  const atD = [D.at[0] / (1 + D.at[2]), D.at[1] / (1 + D.at[2])];
  let gAcc = psuI(), pD = atD, lastEdge = -1, zeroRun = 0;
  let bestG = gAcc, bestDist = discDist(target, atD);

  for (let step = 0; step < maxSteps; step++) {
    const qD = clampDisc(psuApplyDisc(psuInv(gAcc), target));
    const qDist = discDist(qD, atD);
    if (qDist < bestDist) { bestDist = qDist; bestG = gAcc; }
    const qK = discToKlein(qD);
    let minSq = Infinity;
    const sqs = new Array(D.n);
    for (let i = 0; i < D.n; i++) {
      const N = norms[i], s = N[0] * qK[0] + N[1] * qK[1] + N[2] * qK[2];
      sqs[i] = s;
      if (s < minSq) minSq = s;
    }
    if (minSq >= -1e-11) return { g: gAcc, inside: true, steps: step };

    const pK = discToKlein(pD);
    let bestEdge = -1, bestT = Infinity;
    for (let i = 0; i < D.n; i++) {
      if (i === lastEdge) continue;
      const sq = sqs[i];
      if (sq >= -1e-14) continue;
      const N = norms[i], sp = Math.max(0, N[0] * pK[0] + N[1] * pK[1] + N[2] * pK[2]);
      const t = sp / (sp - sq);
      if (t < bestT) { bestT = t; bestEdge = i; }
    }
    if (bestEdge < 0) {
      for (let i = 0; i < D.n; i++) {
        const sq = sqs[i];
        if (sq >= -1e-14) continue;
        const N = norms[i], sp = Math.max(0, N[0] * pK[0] + N[1] * pK[1] + N[2] * pK[2]);
        const t = sp / (sp - sq);
        if (t < bestT) { bestT = t; bestEdge = i; }
      }
      if (bestEdge < 0) return { g: bestG, inside: false, steps: step };
    }
    if (bestT < 1e-9) {
      zeroRun++;
      if (zeroRun > 12) {
        pD = [pD[0] + 1e-5 * (atD[0] - pD[0]), pD[1] + 1e-5 * (atD[1] - pD[1])];
        zeroRun = 0; lastEdge = -1;
        continue;
      }
    } else zeroRun = 0;

    const wK = [pK[0] + bestT * (qK[0] - pK[0]), pK[1] + bestT * (qK[1] - pK[1]), 1];
    const stepG = maps2[bestEdge];
    gAcc = psuMul(gAcc, stepG);
    pD = clampDisc(psuApplyDisc(psuInv(stepG), kleinToDisc(wK)));
    const e = D.edges[bestEdge];
    lastEdge = e.mirror ? bestEdge : e.to;
  }
  return { g: bestG, inside: false, steps: maxSteps };
}

