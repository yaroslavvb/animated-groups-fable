// chart.js — Hyperbolic chart projections (Poincaré disc, Upper Half-Plane, Klein disc).
// Matches fenchel-nielsen's chart geometry so all gestures, scales, and flow blur align exactly.

import { fromDisc, fromUhp, fromKlein, genExp } from './hyp.js';

export const CHARTS = Object.freeze(['disc', 'uhp', 'klein']);
export const CHART_NAMES = Object.freeze({
  disc: 'Poincaré disc',
  uhp: 'Upper half-plane',
  klein: 'Klein disc',
});

export function chartGeom(chart, W, H, uhpAngle = 0) {
  const cx = W / 2, cy = H / 2;
  const Rpx = Math.max(10, (0.94 * Math.min(W, H)) / 2);
  if (chart === 'uhp') {
    const y0 = H * 0.90;
    const S = Math.max(20, Math.min(W * 0.34, H * 0.42));
    return {
      chart: 'uhp',
      chartId: 1,
      W, H, cx, cy, Rpx,
      y0, S,
      cosA: Math.cos(uhpAngle),
      sinA: Math.sin(uhpAngle),
      originScale: S,
    };
  }
  const isKlein = chart === 'klein';
  return {
    chart: isKlein ? 'klein' : 'disc',
    chartId: isKlein ? 2 : 0,
    W, H, cx, cy, Rpx,
    y0: H, S: Rpx,
    cosA: 1, sinA: 0,
    originScale: isKlein ? Rpx : 0.5 * Rpx,
  };
}

/** Unproject CSS pixel (x, y) to { z: chartCoord, p: hyperboloidPoint } or null outside the chart. */
export function unproject(G, x, y) {
  if (G.chartId === 1) {
    const u = (x - G.cx) / G.S;
    const v = (G.y0 - y) / G.S;
    if (!(v > 1e-4)) return null;
    const p = fromUhp(u, v);
    return { z: [u, v], p };
  }
  const u = (x - G.cx) / G.Rpx;
  const v = -(y - G.cy) / G.Rpx;
  const r2 = u * u + v * v;
  if (r2 >= 0.9992) return null;
  const p = G.chartId === 2 ? fromKlein(u, v) : fromDisc(u, v);
  return { z: [u, v], p };
}

/** Max screen travel (CSS px) in the Upper Half-Plane over duration `tau` under su(1,1) generator X. */
export function uhpMaxTravelPx(G, X, tau) {
  if (!X || !(tau > 0)) return 0;
  const g = genExp(X, tau);
  const a = g[0] + g[3], b = g[2] + g[1], c = g[2] - g[1], d = g[0] - g[3];
  const probes = [
    [0, 1],
    [0, 0.25],
    [0, 2.0],
    [-0.45 * G.W / G.S, 1],
    [0.45 * G.W / G.S, 1],
  ];
  let far = 0;
  for (let i = 0; i < probes.length; i++) {
    const ux = probes[i][0], uy = probes[i][1];
    const dr = c * ux + d, di = c * uy;
    const d2 = dr * dr + di * di;
    if (d2 < 1e-12) continue;
    const nr = a * ux + b, ni = a * uy;
    const vx = (nr * dr + ni * di) / d2;
    const vy = (ni * dr - nr * di) / d2;
    const dp = Math.hypot(vx - ux, vy - uy) * G.S;
    if (dp > far) far = dp;
  }
  return far;
}
