// chain-gl-geom.js — Pure math, color, Lie-group flow-blur planning, DRS tiers,
// and comma/ribbon polygon tessellation helpers for chain-gl.

import { FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import { srgbChanToLin, rgbToLin, parseHexRgb } from './gl-math.js';
export { srgbChanToLin, rgbToLin, parseHexRgb };

/** Pure shutter-plan solver for 1-pass / 2-pass / coprime-tent GPU motion blur (exported for unit tests). */
export function resolveBlurPlan(motion, travelPx, {
  kTaps = 12,
  kPasses = 2,
  adaptive = false,
  allowTent = true,
  isTouch = false,
} = {}) {
  const frameT = (motion && motion.frameT) || (1 / 60);
  const open = motion.open;
  const onePass = motion.passes === 1 || kPasses === 1;
  // On 2D periodic Euclidean patterns (442, 4*2, 2222, ...), integrating past ~0.45 of the shortest
  // lattice cell period causes sinc^2(k . v * T / 2) to annihilate perpendicular grid edges while
  // leaving diagonal k . v ~= 0 modes sharp, collapsing the Voronoi grid into 1D diagonal stripes.
  let minLatPx = 0;
  if (motion.kind === 'E' && motion.lattice && motion.lattice.mode === 2 && motion.lattice.e1) {
    const l1 = Math.hypot(motion.lattice.e1[0], motion.lattice.e1[1]);
    const l2 = motion.lattice.e2 ? Math.hypot(motion.lattice.e2[0], motion.lattice.e2[1]) : l1;
    minLatPx = Math.min(l1, l2);
  }
  if (onePass) {
    let openEff = open;
    let effTravel = travelPx;
    if (minLatPx > 4 && effTravel > 0.60 * minLatPx) {
      const cap = 0.60 * minLatPx;
      openEff = open * (cap / effTravel);
      effTravel = cap;
    }
    const cap = Math.max(4, Math.min(12, Math.min(kTaps, motion.taps || 8)));
    const taps = (adaptive && effTravel > 0) ? Math.max(4, Math.min(cap, Math.ceil(effTravel * 1.1))) : cap;
    return { passes: 1, taps1: taps, taps2: 0, jitter: motion.jitter !== false, tent: false, openEff };
  }
  const baseCap = Math.max(4, Math.min(16, Math.min(kTaps, motion.taps || (open > 1.5 * frameT ? 12 : 12))));
  const useTent = !!(motion.tent && allowTent);
  if (useTent) {
    // Coprime 2-pass convolution: Pass 1 [-0.5*T, +0.5*T] (n1) * Pass 2 [0, T] (n2 = n1 + 1)
    // Under default shutter=2, open = 2*frameT so T = 0.5*open = 1 frameT -> total tent support is 2*T = open
    // with FWHM = 1 frameT (exact partition of unity across consecutive 60 Hz frames, zero multi-imprint ghosting!).
    let tentT = open > 1.25 * frameT ? 0.5 * open : open;
    let tentTravel = travelPx * (tentT / Math.max(1e-6, open));
    if (minLatPx > 4 && tentTravel > 0.48 * minLatPx) {
      const capTravel = 0.48 * minLatPx;
      tentT *= capTravel / tentTravel;
      tentTravel = capTravel;
    }
    const allowDense = !!(adaptive && kTaps >= 12 && !(motion.taps > 0 && motion.taps < 8));
    const maxN1 = allowDense ? Math.min(isTouch ? 24 : (FLOW_MAX_TAPS - 1), FLOW_MAX_TAPS - 1) : baseCap;
    const maxN2 = allowDense ? Math.min(FLOW_MAX_TAPS, maxN1 + 1) : 16;
    let want1 = 5;
    if (allowDense && tentTravel >= 10) want1 = Math.max(9, Math.ceil(tentTravel / 1.35));
    else if (tentTravel >= 18) want1 = 11;
    else if (tentTravel >= 9) want1 = 9;
    else if (tentTravel >= 4) want1 = 7;
    const n1 = Math.max(4, Math.min(maxN1, want1));
    const n2 = Math.min(maxN2, n1 + 1);
    return { passes: 2, taps1: n1, taps2: n2, jitter: false, tent: true, tentT };
  }
  if (!adaptive) return { passes: 2, taps1: baseCap, taps2: baseCap, jitter: false, tent: false };
  const taps1 = Math.max(4, Math.min(baseCap, Math.ceil(travelPx * 1.25)));
  const stepPx = travelPx / taps1;
  const taps2 = Math.max(2, Math.min(taps1, Math.ceil(stepPx * 2.0)));
  return { passes: 2, taps1, taps2, jitter: false, tent: false };
}

export function rgbaToLin(rgba) {
  return [srgbChanToLin(rgba[0]), srgbChanToLin(rgba[1]), srgbChanToLin(rgba[2]), rgba[3]];
}

// Normalize a semi-transparent sRGB overlay color [r, g, b, a] for linear blending in an SRGB8_ALPHA8 target
// over `gRgb` (sRGB) / `gLin` (linear) so the resulting encoded pixel matches rest 2D/RGBA8 sRGB compositing
// (prevents generator marks, mirrors, and tints from jumping brighter during motion blur).
export function rgbaOverGroundToLin(rgba, gRgb, gLin) {
  const a = rgba[3];
  if (!(a > 0)) return [0, 0, 0, 0];
  if (a >= 1) return [srgbChanToLin(rgba[0]), srgbChanToLin(rgba[1]), srgbChanToLin(rgba[2]), 1];
  const m0 = srgbChanToLin(a * rgba[0] + (1 - a) * gRgb[0]);
  const m1 = srgbChanToLin(a * rgba[1] + (1 - a) * gRgb[1]);
  const m2 = srgbChanToLin(a * rgba[2] + (1 - a) * gRgb[2]);
  const c0 = srgbChanToLin(rgba[0]);
  const c1 = srgbChanToLin(rgba[1]);
  const c2 = srgbChanToLin(rgba[2]);
  const g0 = gLin[0], g1 = gLin[1], g2 = gLin[2];
  const d0 = c0 - g0, d1 = c1 - g1, d2 = c2 - g2;
  const e0 = m0 - g0, e1 = m1 - g1, e2 = m2 - g2;
  const den = d0 * d0 + d1 * d1 + d2 * d2;
  const aBest = den > 1e-12 ? (e0 * d0 + e1 * d1 + e2 * d2) / den : a;
  let aMin = 1e-4;
  if (g0 > 1e-6) { const lo = 1 - m0 / g0; if (lo > aMin) aMin = lo; }
  if (g0 < 1 - 1e-6) { const hi = (m0 - g0) / (1 - g0); if (hi > aMin) aMin = hi; }
  if (g1 > 1e-6) { const lo = 1 - m1 / g1; if (lo > aMin) aMin = lo; }
  if (g1 < 1 - 1e-6) { const hi = (m1 - g1) / (1 - g1); if (hi > aMin) aMin = hi; }
  if (g2 > 1e-6) { const lo = 1 - m2 / g2; if (lo > aMin) aMin = lo; }
  if (g2 < 1 - 1e-6) { const hi = (m2 - g2) / (1 - g2); if (hi > aMin) aMin = hi; }
  const aL = Math.max(aMin, Math.min(1, aBest));
  const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
  return [
    clamp01((m0 - (1 - aL) * g0) / aL),
    clamp01((m1 - (1 - aL) * g1) / aL),
    clamp01((m2 - (1 - aL) * g2) / aL),
    aL,
  ];
}

export function psuMul4(a, b) {
  const ar1 = a[0], ai1 = a[1], br1 = a[2], bi1 = a[3];
  const ar2 = b[0], ai2 = b[1], br2 = b[2], bi2 = b[3];
  return [
    (ar1 * ar2 - ai1 * ai2) + (br1 * br2 + bi1 * bi2),
    (ar1 * ai2 + ai1 * ar2) + (bi1 * br2 - br1 * bi2),
    (ar1 * br2 - ai1 * bi2) + (br1 * ar2 + bi1 * ai2),
    (ar1 * bi2 + ai1 * br2) + (bi1 * ar2 - br1 * ai2),
  ];
}

export function genExp4(X, tau) {
  const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
  const d = (br * br + bi * bi - k * k) * tau * tau;
  let c, s;
  if (d > 1e-7) { const th = Math.sqrt(d); c = Math.cosh(th); s = Math.sinh(th) / th; }
  else if (d < -1e-7) { const th = Math.sqrt(-d); c = Math.cos(th); s = Math.sin(th) / th; }
  else { c = 1 + 0.5 * d; s = 1 + d / 6; }
  s *= tau;
  return [c, s * k, s * br, s * bi];
}

export function uhpMob4(X, tau, cosA, sinA) {
  const g = genExp4(X, tau);
  const pr = cosA * g[2] - sinA * g[3];
  const pi = sinA * g[2] + cosA * g[3];
  return [g[0] + pi, pr + g[1], pr - g[1], g[0] - pi];
}

export function uhpMaxTravelPx(G, gW, gH, X, open) {
  const m = uhpMob4(X, open, G.cosA, G.sinA);
  const uSpan = gW / (2 * G.S), vTop = Math.max(0.2, (G.y0 - 4) / G.S);
  const probes = [
    [0, Math.min(1, 0.5 * vTop)],
    [0, 0.9 * vTop],
    [-0.85 * uSpan, 0.85 * vTop],
    [0.85 * uSpan, 0.85 * vTop],
    [-0.85 * uSpan, 0.15 * vTop],
    [0.85 * uSpan, 0.15 * vTop],
  ];
  let best = 0;
  for (let i = 0; i < probes.length; i++) {
    const u = probes[i][0], v = probes[i][1];
    const dr = m[2] * u + m[3], di = m[2] * v;
    const den = dr * dr + di * di;
    if (!(den > 1e-12)) continue;
    const nr = m[0] * u + m[1];
    const u2 = (nr * dr + m[0] * v * di) / den;
    const v2 = v / den;
    const dist = Math.hypot(u2 - u, v2 - v) * G.S;
    if (dist > best && Number.isFinite(dist)) best = dist;
  }
  return best;
}

export function decimateClosedPoly(poly, step) {
  const m = poly.length;
  const out = [];
  for (let i = 0; i < m; i += step) out.push(poly[i]);
  return out;
}

// Smooth quadratic midpoint subdivision + ear-clipping triangulation + 1-px AA fringe for WebGL2 Commas.
export const COMMA_ROUND_SHARP = (24 * Math.PI) / 180;
export const COMMA_ROUND_TURN = (15 * Math.PI) / 180;

export function commaRoundKeep(poly, hyp) {
  const n = poly.length;
  const X = new Float64Array(n), Y = new Float64Array(n), out = [];
  for (let i = 0; i < n; i++) {
    const q = poly[i], w = hyp ? 1 / (1 + q[2]) : 1;
    X[i] = q[0] * w; Y[i] = q[1] * w;
  }
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = i === 0 ? n - 1 : i - 1, b = i + 1 === n ? 0 : i + 1;
    const ux = X[i] - X[a], uy = Y[i] - Y[a], vx = X[b] - X[i], vy = Y[b] - Y[i];
    const lu = ux * ux + uy * uy, lv = vx * vx + vy * vy;
    const twice = !(lu > 1e-18) || !(lv > 1e-18);
    const t = twice ? 0 : Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
    if (twice || t >= COMMA_ROUND_SHARP || acc + t > COMMA_ROUND_TURN) { out.push(i); acc = 0; }
    else acc += t;
  }
  return out.length >= 3 ? out : Array.from({ length: n }, (_, i) => i);
}

export function earClip2D(xs, ys) {
  const n = xs.length;
  if (n < 3) return [];
  const idx = [];
  for (let i = 0; i < n; i++) idx.push(i);
  const tris = [];
  const cross = (a, b, c) => (xs[b] - xs[a]) * (ys[c] - ys[a]) - (ys[b] - ys[a]) * (xs[c] - xs[a]);
  const inTri = (p, a, b, c) => {
    const c1 = cross(a, b, p), c2 = cross(b, c, p), c3 = cross(c, a, p);
    return c1 >= -1e-12 && c2 >= -1e-12 && c3 >= -1e-12;
  };
  let guard = n * n + 16;
  while (idx.length > 3 && --guard > 0) {
    const m = idx.length;
    let clipped = false;
    for (let i = 0; i < m; i++) {
      const a = idx[(i + m - 1) % m], b = idx[i], c = idx[(i + 1) % m];
      if (cross(a, b, c) <= 1e-12) continue;
      let anyIn = false;
      for (let j = 0; j < m; j++) {
        const p = idx[j];
        if (p === a || p === b || p === c) continue;
        if (inTri(p, a, b, c)) { anyIn = true; break; }
      }
      if (!anyIn) {
        tris.push(a, b, c);
        idx.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) {
      // Fallback: pick sharpest positive-area ear
      let bestI = 0, bestA = Infinity;
      for (let i = 0; i < m; i++) {
        const a = idx[(i + m - 1) % m], b = idx[i], c = idx[(i + 1) % m];
        const ar = cross(a, b, c);
        if (ar > 0 && ar < bestA) { bestA = ar; bestI = i; }
      }
      const a = idx[(bestI + m - 1) % m], b = idx[bestI], c = idx[(bestI + 1) % m];
      tris.push(a, b, c);
      idx.splice(bestI, 1);
    }
  }
  if (idx.length === 3) tris.push(idx[0], idx[1], idx[2]);
  return tris;
}

export const ID3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function buildCommaMeshData(polys, C, isHyp, smooth = true) {
  const verts = []; // 8 floats per vert: pos(3), out(3), meta(2: extrude, alpha)
  const C0 = C[0], C1 = C[1], C2 = C[2], C3 = C[3], C4 = C[4], C5 = C[5], C6 = C[6], C7 = C[7], C8 = C[8];
  const pushV = (p, o, ext, alp) => {
    verts.push(p[0], p[1], p[2], o[0], o[1], o[2], ext, alp);
  };
  const liftPt = (u, v) => {
    if (!isHyp) return [C0 * u + C1 * v + C2, C3 * u + C4 * v + C5, 1];
    let r2 = u * u + v * v;
    if (r2 > 0.998001) {
      const s = 0.999 / Math.sqrt(r2);
      u *= s; v *= s; r2 = 0.998001;
    }
    const inv = 1 / Math.max(1e-6, 1 - r2);
    const hx = 2 * u * inv, hy = 2 * v * inv, hz = (1 + r2) * inv;
    return [C0 * hx + C1 * hy + C2 * hz, C3 * hx + C4 * hy + C5 * hz, C6 * hx + C7 * hy + C8 * hz];
  };
  for (let pi = 0; pi < polys.length; pi++) {
    const poly = polys[pi];
    if (!poly || poly.length < 3) continue;
    const keep = smooth ? commaRoundKeep(poly, isHyp) : null;
    const m = keep ? keep.length : poly.length;
    const bx = [], by = [];
    for (let i = 0; i < m; i++) {
      const q = poly[keep ? keep[i] : i];
      const w = isHyp ? 1 / (1 + q[2]) : 1;
      bx.push(q[0] * w); by.push(q[1] * w);
    }
    const rawX = [], rawY = [];
    if (smooth && m >= 3) {
      const SUB = 4;
      for (let i = 0; i < m; i++) {
        const prev = i === 0 ? m - 1 : i - 1, next = i + 1 === m ? 0 : i + 1;
        const ax = 0.5 * (bx[prev] + bx[i]), ay = 0.5 * (by[prev] + by[i]);
        const cx0 = bx[i], cy0 = by[i];
        const ex = 0.5 * (bx[i] + bx[next]), ey = 0.5 * (by[i] + by[next]);
        for (let s = 0; s < SUB; s++) {
          const t = s / SUB, it = 1 - t;
          rawX.push(it * it * ax + 2 * it * t * cx0 + t * t * ex);
          rawY.push(it * it * ay + 2 * it * t * cy0 + t * t * ey);
        }
      }
    } else {
      for (let i = 0; i < m; i++) { rawX.push(bx[i]); rawY.push(by[i]); }
    }
    // Deduplicate consecutive identical points
    const xs = [], ys = [];
    for (let i = 0; i < rawX.length; i++) {
      const px = rawX[i], py = rawY[i];
      const n = xs.length;
      if (n > 0 && Math.hypot(px - xs[n - 1], py - ys[n - 1]) < 1e-7) continue;
      xs.push(px); ys.push(py);
    }
    while (xs.length > 2 && Math.hypot(xs[0] - xs[xs.length - 1], ys[0] - ys[ys.length - 1]) < 1e-7) {
      xs.pop(); ys.pop();
    }
    const N = xs.length;
    if (N < 3) continue;
    // Ensure CCW orientation (positive signed area in y-up)
    let area = 0;
    for (let i = 0; i < N; i++) {
      const j = i + 1 === N ? 0 : i + 1;
      area += xs[i] * ys[j] - xs[j] * ys[i];
    }
    if (area < 0) { xs.reverse(); ys.reverse(); }
    const pts3 = new Array(N);
    const out3 = new Array(N);
    const enx = new Float64Array(N), eny = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const j = i + 1 === N ? 0 : i + 1;
      const dx = xs[j] - xs[i], dy = ys[j] - ys[i], l = Math.hypot(dx, dy) || 1;
      enx[i] = dy / l; eny[i] = -dx / l; // outward right-hand normal for CCW in y-up
      pts3[i] = liftPt(xs[i], ys[i]);
    }
    const eps = 0.004;
    for (let i = 0; i < N; i++) {
      const prev = i === 0 ? N - 1 : i - 1;
      let nx = enx[prev] + enx[i], ny = eny[prev] + eny[i];
      const nl = Math.hypot(nx, ny);
      if (nl > 1e-5) { nx /= nl; ny /= nl; } else { nx = enx[i]; ny = eny[i]; }
      out3[i] = liftPt(xs[i] + eps * nx, ys[i] + eps * ny);
    }
    const tris = earClip2D(xs, ys);
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2];
      pushV(pts3[a], pts3[a], 0, 1);
      pushV(pts3[b], pts3[b], 0, 1);
      pushV(pts3[c], pts3[c], 0, 1);
    }
    for (let i = 0; i < N; i++) {
      const j = i + 1 === N ? 0 : i + 1;
      pushV(pts3[i], pts3[i], 0, 1);
      pushV(pts3[j], pts3[j], 0, 1);
      pushV(pts3[j], out3[j], 1, 0);
      pushV(pts3[i], pts3[i], 0, 1);
      pushV(pts3[j], out3[j], 1, 0);
      pushV(pts3[i], out3[i], 1, 0);
    }
  }
  return { data: new Float32Array(verts), vertCount: verts.length / 8 };
}

export function safeHexRgb(hex, fallback) {
  if (typeof hex === 'string' && hex.length >= 7 && hex[0] === '#') return parseHexRgb(hex);
  return fallback;
}

export function parseCssColor(col, fallback) {
  if (!col) return fallback;
  if (typeof col === 'string') {
    if (col[0] === '#' && col.length >= 7) {
      const rgb = parseHexRgb(col);
      return [rgb[0], rgb[1], rgb[2], 1];
    }
    const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(col);
    if (m) {
      return [+m[1] / 255, +m[2] / 255, +m[3] / 255, m[4] === undefined ? 1 : +m[4]];
    }
  }
  return fallback;
}

export function mixRgb(a, b, t) {
  return [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t];
}

export function isCollapsedPoly(poly) {
  if (poly.open || poly.length < 3) return false;
  const q0 = poly[0];
  for (let i = 1; i < poly.length; i++) {
    const q = poly[i];
    if (Math.abs(q[0] - q0[0]) > 1e-5 || Math.abs(q[1] - q0[1]) > 1e-5 || Math.abs(q[2] - q0[2]) > 1e-5) {
      return false;
    }
  }
  return true;
}

let stripScratch = new Float32Array(256 * 12);

export function buildStripData(poly) {
  const m = poly.length;
  const open = !!poly.open;
  const pairs = open ? m : m + 1;
  const need = pairs * 2 * 12;
  if (need > stripScratch.length) {
    let next = stripScratch.length;
    while (next < need) next *= 2;
    stripScratch = new Float32Array(next);
  }
  const data = stripScratch;
  let ptr = 0;
  const pushPair = (prev, curr, next, endKind, capExt) => {
    for (let s = -1; s <= 1; s += 2) {
      data[ptr++] = prev[0]; data[ptr++] = prev[1]; data[ptr++] = prev[2];
      data[ptr++] = curr[0]; data[ptr++] = curr[1]; data[ptr++] = curr[2];
      data[ptr++] = next[0]; data[ptr++] = next[1]; data[ptr++] = next[2];
      data[ptr++] = s; data[ptr++] = endKind; data[ptr++] = capExt;
    }
  };
  if (open) {
    if (poly.prev) pushPair(poly.prev, poly[0], poly[1], 0, 0);
    else pushPair(poly[0], poly[0], poly[1], -1, 0);
    for (let j = 1; j < m - 1; j++) pushPair(poly[j - 1], poly[j], poly[j + 1], 0, 0);
    if (poly.next) pushPair(poly[m - 2], poly[m - 1], poly.next, 0, 0);
    else pushPair(poly[m - 2], poly[m - 1], poly[m - 1], 1, 0);
  } else {
    for (let i = 0; i <= m; i++) {
      const idx = i === m ? 0 : i;
      const prev = poly[(idx + m - 1) % m];
      const curr = poly[idx];
      const next = poly[(idx + 1) % m];
      pushPair(prev, curr, next, 0, 0);
    }
  }
  return { data: data.subarray(0, ptr), vertCount: pairs * 2 };
}

export const clampPatZoom = (z) => (Number.isFinite(z) && z > 0 ? Math.max(0.35, Math.min(32.0, z)) : 1);

// ---- how small a moving picture is drawn
// A moving picture is drawn small: by its tier (DRS_TIERS: at rest, moving, moving fast) and, where it is blurred, no
// wider than BLUR_MAX_SIDE. Together they may not take it under PX_PER_CSS_MIN pixels to the CSS pixel. Under one
// pixel to the CSS pixel a ribbon's outline, 1 to 2 CSS px wide, falls between the pixels and comes out as dashes: his
// note of Thu 3 Dec 2026, late, "when scrolling, my lines are kind of broken" (on the iPad a fast frame was drawn at
// 0.55 pixels to the CSS pixel: the cap halves its canvas, and the tier took 55% of that). One pixel to the CSS pixel
// is what a plain screen shows at rest, and what a blurred frame was drawn at before there were tiers (7fca2dce).
// What it costs is in the README ("Lines stay round while the picture moves"): the blur's own pass, at the screen's
// size, is the work of a moving frame; the small picture it reads from is a few hundredths of it.
export const DRS_TIERS = [1.0, 0.75, 0.55];
export const BLUR_MAX_SIDE = 800;
export const PX_PER_CSS_MIN = 1.0;

/** The blur's own scale on a canvas of wPx by hPx device pixels: its longer side is BLUR_MAX_SIDE at most. */
export const blurCapOf = (wPx, hPx) => Math.min(1, BLUR_MAX_SIDE / Math.max(1, wPx, hPx));

/** Tier-0 blur-FBO scale cap: keeps desktop/Retina blur near native density (<= 0.14 delta from 1.0) while Tiers 1-2 fall back to BLUR_MAX_SIDE. */
export const tier0BlurCapOf = (wPx, hPx) => {
  const maxSide = Math.max(1, wPx, hPx);
  if (maxSide <= 2400) return 1.0;
  return Math.min(1, Math.max(BLUR_MAX_SIDE, Math.min(2800, Math.round(0.86 * maxSide))) / maxSide);
};

export function blurOnsetRamp(travelPx, minPx = 0.75, spanPx = 1.75) {
  if (!(travelPx >= minPx)) return 0;
  const r = Math.min(1, Math.max(0, (travelPx - minPx) / spanPx));
  return r * r * (3 - 2 * r);
}

/** Scale uWmax into canonical Euclidean bake pixels so baked ribbons retain screen CSS thickness (e.g. o chain/plane on Play). */
export const euclidBakeZoomOf = (zoom, scaleE, srgb, clear) => (
  srgb && clear !== false ? Math.max(zoom, scaleE / 180) : zoom
);

/**
 * The scale of tier i (0, 1, 2) on a canvas of `dpr` device pixels to the CSS pixel, on top of `cap` (the blur's own
 * scale there: blurCapOf; 1 where the picture is not blurred): the tier's own, or as much more as keeps the picture at
 * PX_PER_CSS_MIN pixels to the CSS pixel, and never over 1 (where the cap alone has taken the picture that low, a tier
 * takes nothing more).
 */
export function tierScaleOf(i, dpr, cap = 1) {
  const least = PX_PER_CSS_MIN / (Math.max(0.25, dpr || 1) * Math.max(1e-3, cap));
  return Math.max(DRS_TIERS[i], least > 0.97 ? 1 : least);
}
