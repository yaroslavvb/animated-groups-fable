// viz-foliation.mjs — Visualizer #6: Conformal Pullback & Quadratic Differential Foliations
// Computes the discrete conformal uniformizing map pi: O -> CP^1 via exact cotangent Laplacian
// Dirichlet solve around cone R, normalizes (P,Q,R,S) -> (0, 1, inf, lambda), and renders
// meromorphic quadratic differential foliations per-pixel on WebGL2 via S^2 stereographic charts.

import {
  kindOf, featureOrder, GH, GE, intrinsicMetricKey,
} from './pqrs-engine.mjs';
import { buildOrbifoldMesh, cameraMatrix } from './orbifold-mesh.mjs';
import { mountVisualizer } from './pqrs-shell.mjs';

const PI = Math.PI;
const TAU = 2 * Math.PI;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// ---- Complex helpers for CPU elliptic periods & zeros ----
const cadd = (a, b) => [a[0] + b[0], a[1] + b[1]];
const csub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a, b) => {
  const d = b[0] * b[0] + b[1] * b[1];
  if (d < 1e-24) return [0, 0];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const csqrt = (a) => {
  const r = Math.hypot(a[0], a[1]);
  if (r === 0) return [0, 0];
  return [
    Math.sqrt(0.5 * (r + a[0])),
    Math.sqrt(0.5 * (r - a[0])) * (a[1] < 0 ? -1 : 1),
  ];
};

function cRF(x, y, z) {
  let xt = x, yt = y, zt = z;
  for (let i = 0; i < 12; i++) {
    const sx = csqrt(xt), sy = csqrt(yt), sz = csqrt(zt);
    const lam = cadd(cadd(cmul(sx, sy), cmul(sy, sz)), cmul(sz, sx));
    xt = cdiv(cadd(xt, lam), [4, 0]);
    yt = cdiv(cadd(yt, lam), [4, 0]);
    zt = cdiv(cadd(zt, lam), [4, 0]);
  }
  const avg = cdiv(cadd(cadd(xt, yt), zt), [3, 0]);
  return cdiv([1, 0], csqrt(avg));
}

/**
 * Computes half-periods [w1, w2] of w^2 = z(z-1)(z-lam) and inverse 2x2 matrix to map zeta -> (u, v).
 */
export function computeEllipticLattice(lamRe, lamIm) {
  const lam = [lamRe, lamIm];
  const rfA = cRF([0, 0], [1, 0], csub([1, 0], lam));
  const rfB = cRF([0, 0], [1, 0], lam);
  const w1 = [2 * rfA[0], 2 * rfA[1]];
  const w2 = [-2 * rfB[1], 2 * rfB[0]];
  let det = w1[0] * w2[1] - w1[1] * w2[0];
  if (!Number.isFinite(det) || Math.abs(det) < 1e-8) {
    return { w1: [1, 0], w2: [0, 1], invMat: [1, 0, 0, 1] };
  }
  //inv([[w1x, w2x], [w1y, w2y]]) row-major: [w2y/det, -w2x/det, -w1y/det, w1x/det]
  return {
    w1,
    w2,
    invMat: [w2[1] / det, -w2[0] / det, -w1[1] / det, w1[0] / det],
  };
}

/**
 * Computes a root z0 of 3z^2 - 2(1 + lam)z + lam = 0 (critical point of z(z-1)(z-lam)),
 * guaranteed distinct from 0, 1, and lam.
 */
export function computeExtraZero(lamRe, lamIm) {
  const sum = [1 + lamRe, lamIm];
  const sum2 = cmul(sum, sum);
  const disc = csub(sum2, [3 * lamRe, 3 * lamIm]);
  const sd = csqrt(disc);
  const rootA = [(sum[0] - sd[0]) / 3, (sum[1] - sd[1]) / 3];
  const rootB = [(sum[0] + sd[0]) / 3, (sum[1] + sd[1]) / 3];
  const dA = Math.min(
    Math.hypot(rootA[0], rootA[1]),
    Math.hypot(rootA[0] - 1, rootA[1]),
    Math.hypot(rootA[0] - lamRe, rootA[1] - lamIm),
  );
  const dB = Math.min(
    Math.hypot(rootB[0], rootB[1]),
    Math.hypot(rootB[0] - 1, rootB[1]),
    Math.hypot(rootB[0] - lamRe, rootB[1] - lamIm),
  );
  return dA >= dB ? rootA : rootB;
}

/**
 * Solves the discrete conformal uniformizing map pi: O -> CP^1 on buildOrbifoldMesh(state, levels).
 * Places simple pole in local conformal chart at cone R (coneVerts[2]), solves sparse Dirichlet
 * system via Jacobi-preconditioned CG, and applies Mobius map P->0, Q->1, R->inf, S->lambda.
 */
export function solveConformalMap(state, levels = 4) {
  const mesh = buildOrbifoldMesh(state, levels);
  const lap = mesh.cotanLaplacian();
  const V = mesh.V;
  const F = mesh.F;
  const R = mesh.coneVerts[2];
  const P = mesh.coneVerts[0];
  const Q = mesh.coneVerts[1];
  const S = mesh.coneVerts[3];
  const nR = featureOrder(state, 2);
  const G = mesh.kind === 'H' ? GH : GE;

  // Build ordered triangle fan around R
  const fan = [];
  const tris = mesh.tris;
  const fpos = mesh.faceTris.positions;
  for (let t = 0; t < F; t++) {
    const i0 = tris[3 * t], i1 = tris[3 * t + 1], i2 = tris[3 * t + 2];
    let k = -1;
    if (i0 === R) k = 0;
    else if (i1 === R) k = 1;
    else if (i2 === R) k = 2;
    if (k < 0) continue;
    const va = tris[3 * t + ((k + 1) % 3)];
    const vb = tris[3 * t + ((k + 2) % 3)];
    const o = 9 * t;
    const k1 = (k + 1) % 3;
    const k2 = (k + 2) % 3;
    const pR = [fpos[o + 3 * k], fpos[o + 3 * k + 1], fpos[o + 3 * k + 2]];
    const pa = [fpos[o + 3 * k1], fpos[o + 3 * k1 + 1], fpos[o + 3 * k1 + 2]];
    const pb = [fpos[o + 3 * k2], fpos[o + 3 * k2 + 1], fpos[o + 3 * k2 + 2]];
    fan.push({
      va,
      vb,
      ang: Math.max(1e-6, G.angle(pR, pa, pb)),
      ra: Math.max(1e-6, G.dist(pR, pa)),
    });
  }

  const ordered = [fan[0]];
  while (ordered.length < fan.length) {
    const lastVb = ordered[ordered.length - 1].vb;
    const next = fan.find((f) => f.va === lastVb && !ordered.includes(f));
    if (!next) break;
    ordered.push(next);
  }
  const totalAng = Math.max(1e-9, ordered.reduce((s, f) => s + f.ang, 0));
  const scaleAng = (TAU / nR) / totalAng;

  // Dirichlet boundary values on the 1-ring of R: w_k = rho_k^{-1} * exp(-i * nR * theta_k)
  const isBnd = new Uint8Array(V);
  isBnd[R] = 1;
  const wRe = new Float64Array(V);
  const wIm = new Float64Array(V);
  let theta = 0;
  for (const tri of ordered) {
    const v = tri.va;
    const r = tri.ra;
    const rho = mesh.kind === 'H'
      ? Math.max(1e-9, Math.pow(Math.tanh(r * 0.5), nR))
      : Math.max(1e-9, Math.pow(r, nR));
    const phi = -nR * theta;
    wRe[v] = Math.cos(phi) / rho;
    wIm[v] = Math.sin(phi) / rho;
    isBnd[v] = 1;
    theta += tri.ang * scaleAng;
  }

  const intToV = [];
  const vToInt = new Int32Array(V).fill(-1);
  for (let i = 0; i < V; i++) {
    if (!isBnd[i]) {
      vToInt[i] = intToV.length;
      intToV.push(i);
    }
  }
  const nInt = intToV.length;

  const bRe = new Float64Array(nInt);
  const bIm = new Float64Array(nInt);
  const invDiag = new Float64Array(nInt);
  for (let k = 0; k < nInt; k++) {
    const i = intToV[k];
    invDiag[k] = 1 / Math.max(1e-12, lap.diag[i]);
    let sr = 0, si = 0;
    for (let p = lap.rowPtr[i]; p < lap.rowPtr[i + 1]; p++) {
      const j = lap.colIdx[p];
      if (isBnd[j] && j !== R) {
        const val = lap.values[p];
        sr -= val * wRe[j];
        si -= val * wIm[j];
      }
    }
    bRe[k] = sr;
    bIm[k] = si;
  }

  // Jacobi-preconditioned Conjugate Gradient for K_int * w_int = -K_ib * w_bnd
  const xRe = new Float64Array(nInt);
  const xIm = new Float64Array(nInt);
  const rRe = bRe.slice();
  const rIm = bIm.slice();
  const pcRe = new Float64Array(nInt);
  const pcIm = new Float64Array(nInt);
  for (let k = 0; k < nInt; k++) {
    pcRe[k] = invDiag[k] * rRe[k];
    pcIm[k] = invDiag[k] * rIm[k];
  }
  const pRe = pcRe.slice();
  const pIm = pcIm.slice();
  const ApRe = new Float64Array(nInt);
  const ApIm = new Float64Array(nInt);

  let rzRe = 0, rzIm = 0;
  for (let k = 0; k < nInt; k++) {
    rzRe += rRe[k] * pcRe[k];
    rzIm += rIm[k] * pcIm[k];
  }

  let iters = 0;
  for (; iters < 600; iters++) {
    if (Math.max(rzRe, rzIm) < 1e-20) break;
    for (let k = 0; k < nInt; k++) {
      const i = intToV[k];
      let sr = 0, si = 0;
      for (let p = lap.rowPtr[i]; p < lap.rowPtr[i + 1]; p++) {
        const kj = vToInt[lap.colIdx[p]];
        if (kj >= 0) {
          const val = lap.values[p];
          sr += val * pRe[kj];
          si += val * pIm[kj];
        }
      }
      ApRe[k] = sr;
      ApIm[k] = si;
    }
    let pApRe = 0, pApIm = 0;
    for (let k = 0; k < nInt; k++) {
      pApRe += pRe[k] * ApRe[k];
      pApIm += pIm[k] * ApIm[k];
    }
    const alphaRe = Math.abs(pApRe) > 1e-30 ? rzRe / pApRe : 0;
    const alphaIm = Math.abs(pApIm) > 1e-30 ? rzIm / pApIm : 0;
    let rzNewRe = 0, rzNewIm = 0;
    for (let k = 0; k < nInt; k++) {
      xRe[k] += alphaRe * pRe[k];
      xIm[k] += alphaIm * pIm[k];
      rRe[k] -= alphaRe * ApRe[k];
      rIm[k] -= alphaIm * ApIm[k];
      pcRe[k] = invDiag[k] * rRe[k];
      pcIm[k] = invDiag[k] * rIm[k];
      rzNewRe += rRe[k] * pcRe[k];
      rzNewIm += rIm[k] * pcIm[k];
    }
    const betaRe = Math.abs(rzRe) > 1e-30 ? rzNewRe / rzRe : 0;
    const betaIm = Math.abs(rzIm) > 1e-30 ? rzNewIm / rzIm : 0;
    for (let k = 0; k < nInt; k++) {
      pRe[k] = pcRe[k] + betaRe * pRe[k];
      pIm[k] = pcIm[k] + betaIm * pIm[k];
    }
    rzRe = rzNewRe;
    rzIm = rzNewIm;
  }

  for (let k = 0; k < nInt; k++) {
    wRe[intToV[k]] = xRe[k];
    wIm[intToV[k]] = xIm[k];
  }

  // Unique Mobius transformation sending w(P)->0, w(Q)->1, w(R)->Infinity
  const dRe = wRe[Q] - wRe[P];
  const dIm = wIm[Q] - wIm[P];
  const d2 = dRe * dRe + dIm * dIm;
  const safeD2 = d2 > 1e-18 ? d2 : 1;
  const safeDRe = d2 > 1e-18 ? dRe : 1;
  const safeDIm = d2 > 1e-18 ? dIm : 0;

  const zRe = new Float64Array(V);
  const zIm = new Float64Array(V);
  const sphereCoords = new Float32Array(3 * V);
  const vec2Coords = new Float32Array(2 * V);

  for (let i = 0; i < V; i++) {
    if (i === R) {
      zRe[i] = Infinity;
      zIm[i] = 0;
      sphereCoords[3 * i] = 0;
      sphereCoords[3 * i + 1] = 0;
      sphereCoords[3 * i + 2] = 1;
      vec2Coords[2 * i] = 0;
      vec2Coords[2 * i + 1] = 0;
      continue;
    }
    const numRe = wRe[i] - wRe[P];
    const numIm = wIm[i] - wIm[P];
    const xr = (numRe * safeDRe + numIm * safeDIm) / safeD2;
    const xi = (numIm * safeDRe - numRe * safeDIm) / safeD2;
    zRe[i] = Number.isFinite(xr) ? xr : 0;
    zIm[i] = Number.isFinite(xi) ? xi : 0;

    // Stereographic lift to unit sphere S^2: (2x, 2y, r^2 - 1) / (r^2 + 1)
    const r2 = zRe[i] * zRe[i] + zIm[i] * zIm[i];
    const invDen = 1 / (1 + r2);
    sphereCoords[3 * i] = 2 * zRe[i] * invDen;
    sphereCoords[3 * i + 1] = 2 * zIm[i] * invDen;
    sphereCoords[3 * i + 2] = (r2 - 1) * invDen;
    vec2Coords[2 * i] = clamp(zRe[i], -12, 12);
    vec2Coords[2 * i + 1] = clamp(zIm[i], -12, 12);
  }

  let lamRe = zRe[S];
  let lamIm = zIm[S];
  if (!Number.isFinite(lamRe) || !Number.isFinite(lamIm) || Math.hypot(lamRe, lamIm) < 1e-6) {
    lamRe = -1;
    lamIm = 0;
  }

  const lattice = computeEllipticLattice(lamRe, lamIm);
  const extraZero = computeExtraZero(lamRe, lamIm);

  return {
    mesh,
    zRe,
    zIm,
    sphereCoords,
    vec2Coords,
    lamRe,
    lamIm,
    lattice,
    extraZero,
    iters,
    nonDegenerate: d2 > 1e-12 && Number.isFinite(lamRe) && Number.isFinite(lamIm) &&
      Math.hypot(lamRe, lamIm) > 1e-4 && Math.hypot(lamRe - 1, lamIm) > 1e-4,
  };
}

// ---- WebGL2 Quadratic Differential Foliation Renderer ----

const FOL_VS_SRC = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aSphere;
layout(location = 2) in vec3 aTile0;
layout(location = 3) in vec3 aTile1;
layout(location = 4) in vec3 aTile2;

uniform vec3 uCam0;
uniform vec3 uCam1;
uniform vec3 uCam2;
uniform vec2 uScale;
uniform int uKind; // 0 = E, 1 = H

out vec3 vSphere;
out vec2 vPlane;

void main() {
  vSphere = aSphere;
  vec3 w = vec3(dot(aTile0, aPos), dot(aTile1, aPos), dot(aTile2, aPos));
  vec3 c = vec3(dot(uCam0, w), dot(uCam1, w), dot(uCam2, w));

  vec2 p;
  if (uKind == 1) {
    float z1 = max(1.00001, c.z + 1.0);
    p = c.xy / z1;
  } else {
    p = c.xy;
  }
  vPlane = p;
  gl_Position = vec4(p * uScale, 0.0, 1.0);
}`;

const FOL_FS_SRC = `#version 300 es
precision highp float;
precision highp int;

in vec3 vSphere;
in vec2 vPlane;

uniform int uKind;          // 0 = E, 1 = H
uniform int uRenderMode;    // 0 = weave, 1 = bricks, 2 = glass, 3 = stripes
uniform int uVariant;       // 0 = minimal, 1 = twist, 2 = zero
uniform int uPalette;       // 0 = tealgold, 1 = rdbu, 2 = viridis, 3 = inferno, 4 = phase
uniform float uAlpha;       // foliation angle in [0, pi]
uniform float uDensity;     // grid density
uniform float uLineWeight;  // line crispness / weight
uniform vec2 uLambda;       // cross-ratio lambda
uniform vec2 uZero;         // critical point z0 for Extra Zero
uniform vec4 uInvLat;       // [a00, a01, a10, a11] mapping zeta -> (u, v)
uniform float uPixelWidth;

out vec4 fragColor;

vec2 cmul(vec2 a, vec2 b) {
  return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

vec2 cdiv(vec2 a, vec2 b) {
  float d = dot(b, b);
  return d > 1e-20 ? vec2(dot(a, b), a.y * b.x - a.x * b.y) / d : vec2(0.0);
}

vec2 csqrt(vec2 a) {
  float r = length(a);
  if (r < 1e-20) return vec2(0.0);
  float re = sqrt(0.5 * (r + a.x));
  float im = sqrt(max(0.0, 0.5 * (r - a.x))) * (a.y < 0.0 ? -1.0 : 1.0);
  return vec2(re, im);
}

vec2 cRF(vec2 x, vec2 y, vec2 z) {
  vec2 xt = x, yt = y, zt = z;
  for (int i = 0; i < 10; i++) {
    vec2 sx = csqrt(xt), sy = csqrt(yt), sz = csqrt(zt);
    vec2 lam = cmul(sx, sy) + cmul(sy, sz) + cmul(sz, sx);
    xt = 0.25 * (xt + lam);
    yt = 0.25 * (yt + lam);
    zt = 0.25 * (zt + lam);
  }
  vec2 avg = (xt + yt + zt) / 3.0;
  return cdiv(vec2(1.0, 0.0), csqrt(avg));
}

vec3 sphereFromZ(vec2 z) {
  float r2 = dot(z, z);
  return vec3(2.0 * z.x, 2.0 * z.y, r2 - 1.0) / (1.0 + r2);
}

vec3 sphereFromW(vec2 w) {
  float r2 = dot(w, w);
  return vec3(2.0 * w.x, -2.0 * w.y, 1.0 - r2) / (1.0 + r2);
}

// Evaluates q in z-chart (near 0, 1, lambda)
vec2 evalQz(vec2 z, vec2 rot) {
  vec2 d = cmul(cmul(z, z - vec2(1.0, 0.0)), z - uLambda);
  if (uVariant == 1) {
    vec2 sum = vec2(1.0, 0.0) + uLambda;
    vec2 num = 3.0 * cmul(z, z) - 2.0 * cmul(sum, z) + uLambda;
    return cdiv(cmul(rot, num), cmul(z, d));
  } else if (uVariant == 2) {
    return cdiv(cmul(rot, z - uZero), d);
  }
  return cdiv(rot, d);
}

// Evaluates tilde{q}(w) in w = 1/z chart (near R = infinity)
vec2 evalQw(vec2 w, vec2 rot) {
  vec2 d = cmul(cmul(w, vec2(1.0, 0.0) - w), vec2(1.0, 0.0) - cmul(uLambda, w));
  if (uVariant == 1) {
    vec2 sum = vec2(1.0, 0.0) + uLambda;
    vec2 num = vec2(3.0, 0.0) - 2.0 * cmul(sum, w) + cmul(uLambda, cmul(w, w));
    return cdiv(cmul(rot, num), cmul(w, d));
  } else if (uVariant == 2) {
    vec2 num = vec2(1.0, 0.0) - cmul(uZero, w);
    return cdiv(cmul(rot, num), cmul(w, d));
  }
  return cdiv(rot, d);
}

// Smooth band-limited 3D noise on S^2 for seamless LIC
float hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash3(i + vec3(0, 0, 0));
  float n100 = hash3(i + vec3(1, 0, 0));
  float n010 = hash3(i + vec3(0, 1, 0));
  float n110 = hash3(i + vec3(1, 1, 0));
  float n001 = hash3(i + vec3(0, 0, 1));
  float n101 = hash3(i + vec3(1, 0, 1));
  float n011 = hash3(i + vec3(0, 1, 1));
  float n111 = hash3(i + vec3(1, 1, 1));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

float licSample(vec3 p, float freq) {
  float a = vnoise(p * freq);
  float b = vnoise(p * (freq * 2.13) + vec3(13.7, 7.1, 5.3));
  float n = 0.62 * a + 0.38 * b;
  return smoothstep(0.25, 0.75, n);
}

// Traces bidirectional LIC along horizontal (orth == false) or vertical (orth == true) foliation
float traceLIC(vec2 pt, bool useW, vec2 rot, bool orth, float freq) {
  vec2 q0 = useW ? evalQw(pt, rot) : evalQz(pt, rot);
  vec2 d0 = cdiv(vec2(1.0, 0.0), csqrt(q0));
  if (orth) d0 = vec2(-d0.y, d0.x);
  float len0 = length(d0);
  if (len0 < 1e-8) return 0.5;
  d0 /= len0;

  float stepBase = 0.018;
  float sum = licSample(useW ? sphereFromW(pt) : sphereFromZ(pt), freq);
  float wsum = 1.0;

  for (int sign = -1; sign <= 1; sign += 2) {
    vec2 cur = pt;
    vec2 prevDir = d0 * float(sign);
    for (int k = 1; k <= 7; k++) {
      float h = stepBase * 0.5 * (1.0 + dot(cur, cur));
      vec2 next = cur + h * prevDir;
      vec2 qn = useW ? evalQw(next, rot) : evalQz(next, rot);
      vec2 dn = cdiv(vec2(1.0, 0.0), csqrt(qn));
      if (orth) dn = vec2(-dn.y, dn.x);
      float ln = length(dn);
      if (ln < 1e-8) break;
      dn /= ln;
      if (dot(dn, prevDir) < 0.0) dn = -dn;
      cur = next;
      prevDir = dn;
      float wt = 1.0 - float(k) / 8.0;
      vec3 sp = useW ? sphereFromW(cur) : sphereFromZ(cur);
      sum += wt * licSample(sp, freq);
      wsum += wt;
    }
  }
  return sum / wsum;
}

vec3 evalPalette(float t, int pal) {
  float u = clamp(t, 0.0, 1.0);
  if (pal == 2) {
    // viridis
    return clamp(vec3(
      0.267 + u * (0.005 + u * (1.28 - 0.56 * u)),
      0.005 + u * (1.39 - 0.49 * u),
      0.329 + u * (1.42 - u * (2.58 - 0.96 * u))
    ), 0.0, 1.0);
  }
  if (pal == 3) {
    // inferno
    return clamp(vec3(
      0.05 + 1.8 * u - 0.85 * u * u,
      0.02 + 0.95 * u * u,
      0.18 + 1.4 * u * (1.0 - u) - 0.1 * u
    ), 0.0, 1.0);
  }
  if (pal == 4) {
    // cyclic phase
    float ang = u * 6.28318530718;
    return 0.54 + 0.41 * vec3(cos(ang), cos(ang - 2.0943951), cos(ang + 2.0943951));
  }
  if (pal == 1) {
    // rdbu
    vec3 c0 = vec3(0.0, 0.447, 0.698);
    vec3 cm = vec3(0.973, 0.969, 0.957);
    vec3 c1 = vec3(0.835, 0.369, 0.0);
    return u < 0.5 ? mix(c0, cm, u * 2.0) : mix(cm, c1, (u - 0.5) * 2.0);
  }
  // 0: tealgold
  vec3 c0 = vec3(0.059, 0.463, 0.431);
  vec3 cm = vec3(0.965, 0.961, 0.941);
  vec3 c1 = vec3(0.851, 0.467, 0.024);
  return u < 0.5 ? mix(c0, cm, u * 2.0) : mix(cm, c1, (u - 0.5) * 2.0);
}

void main() {
  float alphaMask = 1.0;
  if (uKind == 1) {
    float r = length(vPlane);
    if (r > 1.0 + uPixelWidth) discard;
    alphaMask = 1.0 - smoothstep(1.0 - uPixelWidth, 1.0 + uPixelWidth, r);
  }

  vec3 sp = normalize(vSphere);
  bool useW = sp.z > 0.35;
  vec2 pt = useW
    ? vec2(sp.x, -sp.y) / max(1e-5, 1.0 + sp.z)
    : sp.xy / max(1e-5, 1.0 - sp.z);
  vec2 rot = vec2(cos(uAlpha), sin(uAlpha));
  vec2 q = useW ? evalQw(pt, rot) : evalQz(pt, rot);
  float qMag = length(q);
  float logQ = 0.5 * log(max(1e-10, qMag));
  float phase = atan(q.y, q.x);
  float freq = 8.0 + uDensity * 3.0;

  vec3 rgb = vec3(0.95);
  vec3 colLow = evalPalette(0.14, uPalette);
  vec3 colMid = evalPalette(0.50, uPalette);
  vec3 colHigh = evalPalette(0.86, uPalette);
  vec3 inkCol = vec3(0.10, 0.11, 0.13);

  if (uRenderMode == 0) {
    // Orthogonal Weave: horizontal + vertical analytic LIC threads
    float hLic = traceLIC(pt, useW, rot, false, freq);
    float vLic = traceLIC(pt, useW, rot, true, freq);
    float sharp = mix(3.2, 6.8, clamp(uLineWeight / 1.8, 0.0, 1.0));
    float hLine = clamp((hLic - 0.5) * sharp + 0.5, 0.0, 1.0);
    float vLine = clamp((vLic - 0.5) * sharp + 0.5, 0.0, 1.0);

    float stretch = 0.5 + 0.5 * tanh(0.32 * logQ);
    vec3 base = mix(colMid, evalPalette(stretch, uPalette), 0.28);
    rgb = mix(base, colLow, hLine * 0.72);
    rgb = mix(rgb, colHigh, vLine * 0.68);
    float weaveDark = smoothstep(0.62, 0.92, hLine) * smoothstep(0.62, 0.92, vLine);
    rgb = mix(rgb, inkCol, 0.18 * weaveDark * uLineWeight);
  } else if (uRenderMode == 1) {
    // Brick Tiling: flat lattice coordinates (u, v) for 4-Pole Minimal + alpha foliation overlay
    if (uVariant == 0) {
      vec2 zC = useW ? cdiv(vec2(1.0, 0.0), length(pt) > 1e-6 ? pt : vec2(1e-6, 0.0)) : pt;
      vec2 rf = cRF(zC, zC - vec2(1.0, 0.0), zC - uLambda);
      vec2 zeta = 2.0 * rf;
      float u = uInvLat.x * zeta.x + uInvLat.y * zeta.y;
      float v = uInvLat.z * zeta.x + uInvLat.w * zeta.y;
      float M = 2.0 * max(1.0, floor(uDensity * 0.5 + 0.5));
      float cu = cos(6.28318530718 * M * u);
      float cv = cos(6.28318530718 * M * v);
      float dU = abs(cu) / max(1e-4, fwidth(cu));
      float dV = abs(cv) / max(1e-4, fwidth(cv));
      float lw = 0.65 * uLineWeight;
      float mortarU = 1.0 - smoothstep(lw, lw + 1.0, dU);
      float mortarV = 1.0 - smoothstep(lw, lw + 1.0, dV);
      float mortar = max(mortarU, mortarV);
      float checker = 0.5 + 0.5 * sign(cu * cv);
      float phTint = 0.5 + 0.5 * cos(phase);
      vec3 tileCol = mix(evalPalette(0.20 + 0.25 * phTint, uPalette), evalPalette(0.78 - 0.20 * phTint, uPalette), checker);
      float hLic = traceLIC(pt, useW, rot, false, freq * 0.9);
      float thread = smoothstep(0.54, 0.78, hLic);
      rgb = mix(tileCol, colMid, 0.26 * thread);
      rgb = mix(rgb, inkCol, 0.78 * mortar);
    } else {
      // For Twist / Extra Zero: dual-LIC conformal bricks + iso-modulus contours
      float hLic = traceLIC(pt, useW, rot, false, freq);
      float vLic = traceLIC(pt, useW, rot, true, freq);
      float cellA = smoothstep(0.46, 0.54, hLic);
      float cellB = smoothstep(0.46, 0.54, vLic);
      float edgeA = 1.0 - smoothstep(0.0, 0.08 * uLineWeight + 0.01, abs(hLic - 0.5));
      float edgeB = 1.0 - smoothstep(0.0, 0.08 * uLineWeight + 0.01, abs(vLic - 0.5));
      float checker = abs(cellA - cellB);
      rgb = mix(colLow, colHigh, 0.25 + 0.5 * checker);
      rgb = mix(rgb, inkCol, 0.75 * max(edgeA, edgeB));
    }
  } else if (uRenderMode == 2) {
    // Conformal Stained Glass: holomorphic arg(q) petals + ln|q| lead lines
    float tCol = fract(phase / 6.28318530718 + 0.5);
    float smoothT = uPalette == 4 ? tCol : 0.5 + 0.46 * sin(phase);
    rgb = evalPalette(smoothT, uPalette);
    float ringF = logQ * (0.45 * uDensity);
    float ringD = abs(fract(ringF - 0.5) - 0.5) / max(1e-4, fwidth(ringF));
    float rayK = max(2.0, floor(uDensity * 0.5 + 0.5));
    float rayWave = cos(phase * rayK);
    float rayD = abs(rayWave) / max(1e-4, fwidth(rayWave));
    float leadW = 0.85 * uLineWeight;
    float lead = 1.0 - smoothstep(leadW, leadW + 0.9, min(ringD, rayD));
    float hLic = traceLIC(pt, useW, rot, false, freq);
    rgb *= 0.86 + 0.22 * (hLic - 0.5);
    rgb = mix(rgb, inkCol, 0.82 * lead);
  } else {
    // Flow Stripes: deep horizontal foliation ribbons shaded by stretch factor
    float hLic = traceLIC(pt, useW, rot, false, freq);
    float sharp = mix(3.0, 7.5, clamp(uLineWeight / 1.8, 0.0, 1.0));
    float stripe = clamp((hLic - 0.5) * sharp + 0.5, 0.0, 1.0);
    float stretch = 0.5 + 0.45 * tanh(0.35 * logQ);
    vec3 bg = evalPalette(stretch, uPalette);
    vec3 fg = mix(inkCol, colHigh, 0.35);
    rgb = mix(bg, fg, stripe * 0.78);
  }

  fragColor = vec4(rgb, alphaMask);
}`;

const RIM_VS_SRC = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uScale;
uniform float uRadius;
void main() {
  int seg = gl_VertexID / 2;
  int end = gl_VertexID & 1;
  float ang = float(seg + end) * (6.28318530718 / 192.0);
  vec2 p = vec2(cos(ang), sin(ang)) * uRadius;
  gl_Position = vec4(p * uScale, 0.0, 1.0);
}`;

const RIM_FS_SRC = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 uRimColor;
out vec4 fragColor;
void main() {
  fragColor = uRimColor;
}`;

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('Shader compile error: ' + msg);
  }
  return s;
}

function linkProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const msg = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error('Program link error: ' + msg);
  }
  return p;
}

const MODE_ID = { weave: 0, bricks: 1, glass: 2, stripes: 3 };
const VARIANT_ID = { minimal: 0, twist: 1, zero: 2 };
const PALETTE_ID = { tealgold: 0, rdbu: 1, viridis: 2, inferno: 3, phase: 4 };

function createFoliationGL(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', {
      preserveDrawingBuffer: true,
      antialias: true,
      alpha: true,
    });
  } catch (err) {
    gl = null;
  }
  if (!gl) return null;

  let prog, rimProg;
  try {
    prog = linkProgram(gl, FOL_VS_SRC, FOL_FS_SRC);
    rimProg = linkProgram(gl, RIM_VS_SRC, RIM_FS_SRC);
  } catch (err) {
    return null;
  }
  const vao = gl.createVertexArray();
  const rimVao = gl.createVertexArray();
  const posBuf = gl.createBuffer();
  const sphBuf = gl.createBuffer();
  const tileBuf = gl.createBuffer();

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, sphBuf);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, tileBuf);
  for (let row = 0; row < 3; row++) {
    const loc = 2 + row;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 36, row * 12);
    gl.vertexAttribDivisor(loc, 1);
  }
  gl.bindVertexArray(null);

  const locs = {
    uCam0: gl.getUniformLocation(prog, 'uCam0'),
    uCam1: gl.getUniformLocation(prog, 'uCam1'),
    uCam2: gl.getUniformLocation(prog, 'uCam2'),
    uScale: gl.getUniformLocation(prog, 'uScale'),
    uKind: gl.getUniformLocation(prog, 'uKind'),
    uRenderMode: gl.getUniformLocation(prog, 'uRenderMode'),
    uVariant: gl.getUniformLocation(prog, 'uVariant'),
    uPalette: gl.getUniformLocation(prog, 'uPalette'),
    uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
    uDensity: gl.getUniformLocation(prog, 'uDensity'),
    uLineWeight: gl.getUniformLocation(prog, 'uLineWeight'),
    uLambda: gl.getUniformLocation(prog, 'uLambda'),
    uZero: gl.getUniformLocation(prog, 'uZero'),
    uInvLat: gl.getUniformLocation(prog, 'uInvLat'),
    uPixelWidth: gl.getUniformLocation(prog, 'uPixelWidth'),
  };
  const rimLocs = {
    uScale: gl.getUniformLocation(rimProg, 'uScale'),
    uRadius: gl.getUniformLocation(rimProg, 'uRadius'),
    uRimColor: gl.getUniformLocation(rimProg, 'uRimColor'),
  };

  let cachedMesh = null;
  let cachedSph = null;
  let nCorners = 0;
  let cornerSphBuf = new Float32Array(0);
  let tileFloatBuf = new Float32Array(0);

  function uploadSolution(sol) {
    if (cachedMesh === sol.mesh && cachedSph === sol.sphereCoords) return;
    cachedMesh = sol.mesh;
    cachedSph = sol.sphereCoords;
    const mesh = sol.mesh;
    nCorners = 3 * mesh.F;

    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.faceTris.positions, gl.STATIC_DRAW);

    if (cornerSphBuf.length < 3 * nCorners) {
      cornerSphBuf = new Float32Array(3 * nCorners);
    }
    const cvid = mesh.faceTris.cornerVid;
    const sph = sol.sphereCoords;
    for (let i = 0; i < nCorners; i++) {
      const vid = cvid[i];
      cornerSphBuf[3 * i] = sph[3 * vid];
      cornerSphBuf[3 * i + 1] = sph[3 * vid + 1];
      cornerSphBuf[3 * i + 2] = sph[3 * vid + 2];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, sphBuf);
    gl.bufferData(gl.ARRAY_BUFFER, cornerSphBuf.subarray(0, 3 * nCorners), gl.STATIC_DRAW);
  }

  function render({ state, sol, tiles, camera, artistic }) {
    if (!sol || !tiles || !tiles.length) return;
    uploadSolution(sol);

    const w = canvas.width || 1;
    const h = canvas.height || 1;
    gl.viewport(0, 0, w, h);

    const nTiles = tiles.length;
    if (tileFloatBuf.length < nTiles * 9) {
      tileFloatBuf = new Float32Array(nTiles * 9);
    }
    for (let i = 0; i < nTiles; i++) {
      const M = tiles[i].M;
      const o = i * 9;
      tileFloatBuf[o] = M[0];
      tileFloatBuf[o + 1] = M[1];
      tileFloatBuf[o + 2] = M[2];
      tileFloatBuf[o + 3] = M[3];
      tileFloatBuf[o + 4] = M[4];
      tileFloatBuf[o + 5] = M[5];
      tileFloatBuf[o + 6] = M[6];
      tileFloatBuf[o + 7] = M[7];
      tileFloatBuf[o + 8] = M[8];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, tileBuf);
    gl.bufferData(gl.ARRAY_BUFFER, tileFloatBuf.subarray(0, nTiles * 9), gl.DYNAMIC_DRAW);

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const kindStr = kindOf(state);
    const kind = kindStr === 'H' ? 1 : 0;
    const Vcam = cameraMatrix(kindStr, camera);
    const zoom = camera?.zoom || 1;
    const minDim = Math.min(w, h);
    const radiusPx = kind === 1 ? 0.46 * minDim : (0.46 * minDim) / 2.2;
    const sx = (zoom * radiusPx) / (0.5 * w);
    const sy = (zoom * radiusPx) / (0.5 * h);

    gl.useProgram(prog);
    gl.uniform3f(locs.uCam0, Vcam[0], Vcam[1], Vcam[2]);
    gl.uniform3f(locs.uCam1, Vcam[3], Vcam[4], Vcam[5]);
    gl.uniform3f(locs.uCam2, Vcam[6], Vcam[7], Vcam[8]);
    gl.uniform2f(locs.uScale, sx, sy);
    gl.uniform1i(locs.uKind, kind);
    gl.uniform1i(locs.uRenderMode, MODE_ID[artistic.renderMode] ?? 0);
    gl.uniform1i(locs.uVariant, VARIANT_ID[artistic.variant] ?? 0);
    gl.uniform1i(locs.uPalette, PALETTE_ID[artistic.palette] ?? 0);
    gl.uniform1f(locs.uAlpha, Number(artistic.alpha ?? 0.45));
    gl.uniform1f(locs.uDensity, Number(artistic.gridDensity ?? 6));
    gl.uniform1f(locs.uLineWeight, Number(artistic.lineWeight ?? 0.9));
    gl.uniform2f(locs.uLambda, sol.lamRe, sol.lamIm);
    gl.uniform2f(locs.uZero, sol.extraZero[0], sol.extraZero[1]);
    const invM = sol.lattice.invMat;
    gl.uniform4f(locs.uInvLat, invM[0], invM[1], invM[2], invM[3]);
    gl.uniform1f(locs.uPixelWidth, 1.5 / Math.max(1, zoom * radiusPx));

    gl.bindVertexArray(vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, nCorners, nTiles);
    gl.bindVertexArray(null);

    if (kind === 1) {
      gl.useProgram(rimProg);
      gl.uniform2f(rimLocs.uScale, sx, sy);
      gl.uniform1f(rimLocs.uRadius, 1.0);
      gl.uniform4f(rimLocs.uRimColor, 0.35, 0.35, 0.38, 0.45);
      gl.bindVertexArray(rimVao);
      gl.drawArrays(gl.LINE_LOOP, 0, 192);
      gl.bindVertexArray(null);
    }
  }

  return { render };
}

function formatComplex(re, im) {
  const sgn = im >= 0 ? '+' : '−';
  return `${re.toFixed(3)} ${sgn} ${Math.abs(im).toFixed(3)}i`;
}

if (typeof document !== 'undefined') {
  let cachedSol = null;
  let cachedMetricKey = '';
  let lastState = null;
  let folGL = null;
  let lambdaReadoutEl = null;

  const artisticControls = [
    {
      type: 'slider',
      key: 'alpha',
      label: 'Foliation Angle α',
      min: 0.0,
      max: Number(PI.toFixed(4)),
      step: 0.01,
      default: 0.45,
      format: (v) => `${Number(v).toFixed(2)} rad`,
    },
    {
      type: 'select',
      key: 'renderMode',
      label: 'Render Mode',
      default: 'weave',
      options: [
        { value: 'weave', label: 'Orthogonal Weave' },
        { value: 'bricks', label: 'Brick Tiling' },
        { value: 'glass', label: 'Conformal Stained Glass' },
        { value: 'stripes', label: 'Flow Stripes' },
      ],
    },
    {
      type: 'slider',
      key: 'gridDensity',
      label: 'Grid Density',
      min: 2,
      max: 16,
      step: 1,
      default: 6,
      format: (v) => String(Math.round(v)),
    },
    {
      type: 'select',
      key: 'variant',
      label: 'Differential Variant',
      default: 'minimal',
      options: [
        { value: 'minimal', label: '4-Pole Minimal' },
        { value: 'twist', label: 'Symmetric Twist' },
        { value: 'zero', label: 'Extra Zero' },
      ],
    },
    {
      type: 'slider',
      key: 'lineWeight',
      label: 'Line Weight',
      min: 0.25,
      max: 1.8,
      step: 0.05,
      default: 0.9,
    },
    {
      type: 'select',
      key: 'palette',
      label: 'Color Palette',
      default: 'tealgold',
      options: [
        { value: 'tealgold', label: 'Teal & Gold' },
        { value: 'rdbu', label: 'Blue – Vermillion' },
        { value: 'viridis', label: 'Viridis' },
        { value: 'inferno', label: 'Inferno' },
        { value: 'phase', label: 'Cyclic Phase' },
      ],
    },
  ];

  const artisticPresets = [
    {
      label: 'Chiral Weave',
      values: { alpha: 0.45, renderMode: 'weave', gridDensity: 6, variant: 'minimal', lineWeight: 0.9, palette: 'tealgold' },
    },
    {
      label: 'Pillowcase Bricks',
      values: { alpha: 0.35, renderMode: 'bricks', gridDensity: 5, variant: 'minimal', lineWeight: 1.0, palette: 'rdbu' },
    },
    {
      label: 'Stained Glass',
      values: { alpha: 0.78, renderMode: 'glass', gridDensity: 8, variant: 'twist', lineWeight: 0.85, palette: 'phase' },
    },
    {
      label: 'Twisted Saddles',
      values: { alpha: 1.15, renderMode: 'stripes', gridDensity: 7, variant: 'zero', lineWeight: 1.1, palette: 'viridis' },
    },
  ];

  function ensureSolution(state) {
    if (!cachedSol || lastState !== state) {
      const mKey = intrinsicMetricKey(state);
      if (cachedSol && mKey === cachedMetricKey) {
        cachedSol = { ...cachedSol, mesh: buildOrbifoldMesh(state, 4) };
      } else {
        cachedSol = solveConformalMap(state, 4);
        cachedMetricKey = mKey;
      }
      lastState = state;
      if (lambdaReadoutEl) {
        lambdaReadoutEl.textContent = `λ = ${formatComplex(cachedSol.lamRe, cachedSol.lamIm)}`;
      }
    }
    return cachedSol;
  }

  function renderFrame(ctx) {
    const sol = ensureSolution(ctx.state);
    if (ctx.renderer?.isWebGL) {
      if (!folGL) folGL = createFoliationGL(ctx.canvas);
      if (folGL) {
        folGL.render({
          state: ctx.state,
          sol,
          tiles: ctx.tiles,
          camera: ctx.camera,
          artistic: ctx.artistic,
        });
        return;
      }
    }
    // Canvas2D fallback via shared renderer
    if (ctx.renderer) {
      ctx.renderer.render({
        state: ctx.state,
        mesh: sol.mesh,
        tiles: ctx.tiles,
        vec2: sol.vec2Coords,
        mode: 'vec2',
        palette: ctx.artistic.palette,
        range: [0, 6],
        contours: ctx.artistic.gridDensity,
        camera: ctx.camera,
        discRim: true,
      });
    }
  }

  mountVisualizer({
    id: 'quadratic-foliation',
    title: 'Conformal Pullback & Quadratic Foliations',
    subtitle: 'Uniformizing Map π: 𝒪 → ℂℙ¹ & Meromorphic Quadratic Differentials',
    description:
      'Uniformizes the orbifold metric to ℂℙ¹ (P→0, Q→1, R→∞, S→λ) via exact cotangent Laplacian Dirichlet solve, and pulls back the meromorphic quadratic differential q(z) dz² = exp(iα) dz² / (z(z−1)(z−λ)) with its orthogonal trajectories and conformal bricks.',
    defaultOrders: [2, 2, 2, 2],
    artisticControls,
    artisticPresets,
    useWebGL: true,
    showOverlayDefault: true,
    onStateChange: (ctx) => {
      ensureSolution(ctx.state);
      renderFrame(ctx);
    },
    onRender: (ctx) => {
      renderFrame(ctx);
    },
    onDrawOverlay: (ctx) => {
      if (!cachedSol) return;
      const { overlayCtx: octx, width } = ctx;
      const txt = `λ(L, τ) = ${formatComplex(cachedSol.lamRe, cachedSol.lamIm)}`;
      octx.save();
      octx.font = '600 12px ' + getComputedStyle(document.body).fontFamily;
      const tw = octx.measureText(txt).width + 18;
      const x = Math.max(10, width - tw - 10);
      const y = 10;
      octx.fillStyle = 'rgba(255, 255, 255, 0.90)';
      octx.strokeStyle = 'rgba(26, 26, 31, 0.22)';
      octx.lineWidth = 1;
      octx.beginPath();
      octx.roundRect(x, y, tw, 22, 6);
      octx.fill();
      octx.stroke();
      octx.fillStyle = '#1a1a1f';
      octx.textAlign = 'left';
      octx.textBaseline = 'middle';
      octx.fillText(txt, x + 9, y + 11.5);
      octx.restore();
    },
  });

  // Add a persistent λ(L, τ) readout inside the toolbar badge area so it stays visible even if Overlay is toggled off
  const toolbar = document.querySelector('.pqv-badge');
  if (toolbar) {
    lambdaReadoutEl = document.createElement('span');
    lambdaReadoutEl.className = 'pqv-badge-kind';
    lambdaReadoutEl.style.fontFamily = 'var(--pqv-mono)';
    lambdaReadoutEl.style.whiteSpace = 'nowrap';
    const sol = cachedSol;
    lambdaReadoutEl.textContent = sol
      ? `λ = ${formatComplex(sol.lamRe, sol.lamIm)}`
      : 'λ = …';
    toolbar.appendChild(lambdaReadoutEl);
  }
}
