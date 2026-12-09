// fluid-hyp-zoom-gl.js — Camera-tracked conformal Poincaré-disc nested fine-scale Navier-Stokes solver
// for zoomed hyperbolic orbifolds and wide multi-wall domains (e.g., 23i zoom and 22-wall oof at 1x).
//
// Design:
//   - Local Poincaré-disc square grid z in [-halfR, +halfR]^2 centered at camera origin,
//     where M_now maps camera hyperboloid points into parent domain: p_dom = M_now * poincareToHyp(z).
//   - Half-octave quantized halfR with hysteresis (snapHypSpan), clamped safely in (0.01, 0.92].
//   - Exact hyperbolic camera shift on pan/rotate/zoom via S = inv(B) * M_now in O^+(2,1):
//     reprojects dye & Jacobian-rotated velocity from the previous child grid where z_prev falls
//     strictly inside [-prevHalfR, +prevHalfR]^2, seamlessly falling back to H-Dirichlet-folded
//     parent outside.
//   - Packs up to 48 hyperbolic walls into a 64x4 RGBA32F data texture so fragment uniform counts
//     stay tiny (< 30 vec4s, well below WebGL2 MAX_FRAGMENT_UNIFORM_VECTORS = 256 on mobile/Metal).
//   - Incorporates conformal metric factor lambda(z) = 2.0 / max(0.08, 1.0 - dot(z, z)) across
//     advection, H-Dirichlet-folded symmetric pseudoscalar curl-noise, vorticity confinement,
//     divergence/pressure projection, and parent low-frequency anchoring.
//   - Smooth temporal blendAlpha ramp (tau = 0.28 s) starting at 0 on cold init with smooth fade-out
//     below threshold — zero blurry->sharp pop.

import { defineFlag, flag } from './flags.js';
import { apply, det as hypDet, inv as hypInv, mul as hypMul } from './hyp.js';
import { toColMajor3, maxAbsDiff3 } from './gl-math.js';
import { resolveViscosityTuning, ONE_SCALE } from './fluid-quality.js';
import { isPureCuspWell } from './fluid-gl-cusps.js';

export const HYP_ZOOM_FLAG = defineFlag('fluid.hypZoom', true, {
  desc: 'Conformal Poincare-disc nested fine-scale Navier-Stokes solver for zoomed hyperbolic orbifolds',
});

export const MAX_HYP_ZOOM_WALLS = 48;
export const HYP_ZOOM_TAU_S = 0.26;
const WALL_TEX_W = 64;
const WALL_TEX_H = 4;
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  vec2 p = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const HYP_COMMON_GLSL = `
vec3 fromDisc(vec2 z) {
  float r2 = dot(z, z);
  if (r2 >= 0.996) {
    z *= inversesqrt(r2) * sqrt(0.996);
    r2 = dot(z, z);
  }
  float k = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(2.0 * z.x * k, 2.0 * z.y * k, (1.0 + r2) * k);
}
vec2 toDisc(vec3 p) {
  float k = 1.0 / max(1.0, 1.0 + p.z);
  return p.xy * k;
}
vec3 e1Vec(vec2 z) {
  float r2 = dot(z, z);
  if (r2 >= 0.996) {
    z *= inversesqrt(r2) * sqrt(0.996);
    r2 = dot(z, z);
  }
  float s = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(s * (1.0 + z.x * z.x - z.y * z.y), s * (2.0 * z.x * z.y), s * (2.0 * z.x));
}
vec3 e2Vec(vec2 z) {
  float r2 = dot(z, z);
  if (r2 >= 0.996) {
    z *= inversesqrt(r2) * sqrt(0.996);
    r2 = dot(z, z);
  }
  float s = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(s * (2.0 * z.x * z.y), s * (1.0 - z.x * z.x + z.y * z.y), s * (2.0 * z.y));
}
float mdot(vec3 a, vec3 b) {
  return a.x * b.x + a.y * b.y - a.z * b.z;
}
vec2 uvToZ(vec2 uv, float halfR) {
  return (uv * 2.0 - 1.0) * halfR;
}
float lamHZ(vec2 z) {
  return 2.0 / max(0.08, 1.0 - dot(z, z));
}
float lamHUv(vec2 uv, float halfR) {
  return lamHZ(uvToZ(uv, halfR));
}
vec2 zToDomUv(vec2 z, vec2 domCenter, vec2 domHalf) {
  return clamp((z - domCenter) / max(vec2(1e-5), 2.0 * domHalf) + 0.5, 0.001, 0.999);
}
vec2 pullBackVel(mat3 M, float detM, vec2 zSrc, vec2 zDst, vec2 vDst) {
  vec3 w1 = M * e1Vec(zSrc);
  float c0 = mdot(w1, e1Vec(zDst));
  float s0 = mdot(w1, e2Vec(zDst));
  float cl = length(vec2(c0, s0));
  vec2 cs = cl > 1e-6 ? vec2(c0, s0) / cl : vec2(1.0, 0.0);
  return vec2(cs.x * vDst.x + cs.y * vDst.y, detM * (-cs.y * vDst.x + cs.x * vDst.y));
}
`;

const SAMPLE_CRISP_GLSL = `
vec4 sampleDyeCrisp(sampler2D tex, vec2 uv, float res, float crisp) {
  float eps = 0.5 / max(1.0, res);
  vec2 lo = vec2(eps);
  vec2 hi = vec2(1.0 - eps);
  vec2 samplePos = clamp(uv, lo, hi) * res;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(vec2(1e-5), w12);
  vec2 tc0 = clamp((texPos1 - 1.0) / res, lo, hi);
  vec2 tc3 = clamp((texPos1 + 2.0) / res, lo, hi);
  vec2 tc12 = clamp((texPos1 + offset12) / res, lo, hi);
  float s0 = w0.x * w12.y;
  float s1 = w12.x * w0.y;
  float s2 = w12.x * w12.y;
  float s3 = w12.x * w3.y;
  float s4 = w3.x * w12.y;
  vec4 t0 = textureLod(tex, vec2(tc0.x, tc12.y), 0.0);
  vec4 t1 = textureLod(tex, vec2(tc12.x, tc0.y), 0.0);
  vec4 t2 = textureLod(tex, tc12, 0.0);
  vec4 t3 = textureLod(tex, vec2(tc12.x, tc3.y), 0.0);
  vec4 t4 = textureLod(tex, vec2(tc3.x, tc12.y), 0.0);
  vec4 c = (s0 * t0 + s1 * t1 + s2 * t2 + s3 * t3 + s4 * t4) / max(1e-5, s0 + s1 + s2 + s3 + s4);
  vec4 nbMin = min(t2, min(min(t0, t4), min(t1, t3)));
  vec4 nbMax = max(t2, max(max(t0, t4), max(t1, t3)));
  vec4 nbAvg = 0.25 * (t0 + t1 + t3 + t4);
  c = clamp(c + crisp * (t2 - nbAvg), nbMin, nbMax);
  return clamp(c, vec4(0.0), vec4(1.0));
}
`;

const WALL_FOLD_GLSL = `
void foldHypDomain(
  vec3 pDom,
  sampler2D wallTex,
  int wallCount,
  int maxFoldSteps,
  float inradiusCosh,
  bool needMat,
  bool needWallDist,
  out vec3 qOut,
  out mat3 mFoldOut,
  out float detFoldOut,
  out float minWallDist
) {
  vec3 q = pDom;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  mat3 Mfold = mat3(1.0);
  float detSign = 1.0;
  for (int step = 0; step < 48; step++) {
    if (step >= maxFoldSteps || q.z <= inradiusCosh) break;
    float bestZn = q.z * (1.0 - 1e-5);
    int best = -1;
    float bestFlip = 1.0;
    for (int i = 0; i < 48; i++) {
      if (i >= wallCount) break;
      vec4 w4 = texelFetch(wallTex, ivec2(i, 0), 0);
      float zn = q.z * w4.z - q.x * w4.x - q.y * w4.y;
      if (zn < bestZn) {
        bestZn = zn;
        best = i;
        bestFlip = w4.w;
      }
    }
    if (best < 0) break;
    vec4 c0 = texelFetch(wallTex, ivec2(best, 1), 0);
    vec4 c1 = texelFetch(wallTex, ivec2(best, 2), 0);
    vec4 c2 = texelFetch(wallTex, ivec2(best, 3), 0);
    if (!needMat) {
      vec2 qxy = c0.xy * q.x + c1.xy * q.y + c2.xy * q.z;
      q = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
    } else {
      mat3 Ginv = mat3(c0.xyz, c1.xyz, c2.xyz);
      q = Ginv * q;
      q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
      Mfold = Ginv * Mfold;
    }
    detSign *= bestFlip;
  }
  float minD = 1e6;
  if (needWallDist && wallCount > 0) {
    for (int i = 0; i < 48; i++) {
      if (i >= wallCount) break;
      vec3 w = texelFetch(wallTex, ivec2(i, 0), 0).xyz;
      float zn = q.z * w.z - q.x * w.x - q.y * w.y;
      float normLen = sqrt(2.0 * max(1e-6, w.z - 1.0));
      float d = max(0.0, zn - q.z) / normLen;
      if (d < minD) minD = d;
    }
  }
  qOut = q;
  mFoldOut = Mfold;
  detFoldOut = detSign;
  minWallDist = minD;
}
`;

// H-Dirichlet-folded symmetric pseudoscalar curl-noise cascade.
// Evaluates psi(z) = detTot * seamFade * rawStream(toDisc(fold(M_now * hyp(z))) * freq, t)
// and takes its conformal curl (1 / lambda(z)) * (dpsi/dzy, -dpsi/dzx), which has exact zero
// hyperbolic divergence and exact zero normal flux across mirror walls.
const HYP_SYM_CURL_GLSL = `
vec2 hzHash2(vec2 p) {
  vec2 q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(q) * 43758.5453123) * 2.0 - 1.0;
}
float hzGradNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hzHash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float b = dot(hzHash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(hzHash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(hzHash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float hzStreamRaw(vec2 q, float t) {
  vec2 p1 = q + vec2(0.14 * t, -0.09 * t);
  vec2 p2 = q * 2.03 + vec2(-0.22 * t, 0.17 * t) + vec2(7.3, -4.1);
  vec2 p3 = q * 4.07 + vec2(0.31 * t, 0.25 * t) + vec2(-11.7, 9.2);
  return hzGradNoise(p1) + 0.50 * hzGradNoise(p2) + 0.25 * hzGradNoise(p3);
}
float hSymPsi(
  vec2 z, float freq, float t, float seamWidth,
  mat3 Mnow, float MnowDet,
  sampler2D wallTex, int wallCount, int maxFoldSteps, float inradiusCosh
) {
  vec3 pDom = Mnow * fromDisc(z);
  vec3 q;
  mat3 dummyM;
  float detFold;
  float minD;
  foldHypDomain(pDom, wallTex, wallCount, maxFoldSteps, inradiusCosh, false, true, q, dummyM, detFold, minD);
  float seamFade = wallCount > 0 ? smoothstep(0.0, max(1e-4, seamWidth), minD) : 1.0;
  float detTot = detFold * MnowDet;
  return detTot * seamFade * hzStreamRaw(toDisc(q) * freq, t);
}
vec2 hSymCurlNoise(
  vec2 z, float freq, float t, float epsZ, float seamWidth,
  mat3 Mnow, float MnowDet,
  sampler2D wallTex, int wallCount, int maxFoldSteps, float inradiusCosh
) {
  float pL = hSymPsi(z - vec2(epsZ, 0.0), freq, t, seamWidth, Mnow, MnowDet, wallTex, wallCount, maxFoldSteps, inradiusCosh);
  float pR = hSymPsi(z + vec2(epsZ, 0.0), freq, t, seamWidth, Mnow, MnowDet, wallTex, wallCount, maxFoldSteps, inradiusCosh);
  float pB = hSymPsi(z - vec2(0.0, epsZ), freq, t, seamWidth, Mnow, MnowDet, wallTex, wallCount, maxFoldSteps, inradiusCosh);
  float pT = hSymPsi(z + vec2(0.0, epsZ), freq, t, seamWidth, Mnow, MnowDet, wallTex, wallCount, maxFoldSteps, inradiusCosh);
  float lam = lamHZ(z);
  return vec2(pT - pB, -(pR - pL)) / max(1e-5, 2.0 * epsZ * lam * freq);
}
vec2 hSymCurlFast(
  vec2 z, mat3 Mtot, float detTot, float minD,
  float freq, float t, float epsZ, float seamWidth, int wallCount
) {
  float seamFade = wallCount > 0 ? smoothstep(0.0, max(1e-4, seamWidth), minD) : 1.0;
  if (seamFade <= 1e-4) return vec2(0.0);
  float s = detTot * seamFade;
  float pL = s * hzStreamRaw(toDisc(Mtot * fromDisc(z - vec2(epsZ, 0.0))) * freq, t);
  float pR = s * hzStreamRaw(toDisc(Mtot * fromDisc(z + vec2(epsZ, 0.0))) * freq, t);
  float pB = s * hzStreamRaw(toDisc(Mtot * fromDisc(z - vec2(0.0, epsZ))) * freq, t);
  float pT = s * hzStreamRaw(toDisc(Mtot * fromDisc(z + vec2(0.0, epsZ))) * freq, t);
  float lam = lamHZ(z);
  return vec2(pT - pB, -(pR - pL)) / max(1e-5, 2.0 * epsZ * lam * freq);
}
`;

const HYP_ZOOM_SHIFT_INIT_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSelf;
uniform sampler2D uParent;
uniform sampler2D uWallTex;
uniform int uRes;
uniform int uForceInit;
uniform int uIsVel;
uniform float uParentRes;
uniform float uHalfR;
uniform float uPrevHalfR;
uniform mat3 uShiftM;
uniform float uShiftDet;
uniform mat3 uMNow;
uniform float uMNowDet;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform float uCurlScale;
uniform float uCascadeAmp;
uniform float uParentCrisp;
uniform float uVelBox;
uniform float uTime;
out vec4 o;
` + HYP_COMMON_GLSL + SAMPLE_CRISP_GLSL + WALL_FOLD_GLSL + HYP_SYM_CURL_GLSL + `
void main() {
  ivec2 dst = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(dst) + 0.5) / float(uRes);
  vec2 z = uvToZ(uv, uHalfR);

  if (uForceInit == 0 && uPrevHalfR > 0.005) {
    vec3 pPrev = uShiftM * fromDisc(z);
    pPrev.z = sqrt(1.0 + pPrev.x * pPrev.x + pPrev.y * pPrev.y);
    vec2 zPrev = toDisc(pPrev);
    vec2 prevUv = zPrev / (2.0 * uPrevHalfR) + 0.5;
    float margin = 1.5 / float(max(1, uRes));
    if (prevUv.x > margin && prevUv.x < 1.0 - margin && prevUv.y > margin && prevUv.y < 1.0 - margin) {
      if (uIsVel == 0) {
        o = sampleDyeCrisp(uSelf, prevUv, float(uRes), abs(uHalfR - uPrevHalfR) < 1e-4 ? 0.25 : 0.45);
        return;
      }
      vec2 vPrev = textureLod(uSelf, prevUv, 0.0).xy;
      vec2 vNow = pullBackVel(uShiftM, uShiftDet, z, zPrev, vPrev);
      float sp = length(vNow);
      if (!(sp >= 0.0)) vNow = vec2(0.0);
      else if (sp > 28.0) vNow *= 28.0 / sp;
      o = vec4(vNow, 0.0, 1.0);
      return;
    }
  }

  vec3 pDom = uMNow * fromDisc(z);
  vec3 q;
  mat3 Mfold;
  float detFold;
  float minD;
  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, uIsVel != 0, false, q, Mfold, detFold, minD);
  vec2 zIn = toDisc(q);
  vec2 pUv = zToDomUv(zIn, uDomCenter, uDomHalf);
  if (uIsVel != 0) {
    vec2 vPar = textureLod(uParent, pUv, 0.0).xy;
    if (uVelBox > 0.0) {
      // (one scale: the parent's flow, read as the mean over one of its own cells, so that the cells' edges do not show
      // in ink that is so much finer than they are)
      vPar = vec2(0.0);
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vPar += textureLod(uParent, pUv + vec2(float(i), float(j)) * (uVelBox / 3.0), 0.0).xy;
        }
      }
      vPar /= 9.0;
    }
    mat3 Mtot = Mfold * uMNow;
    float detTot = detFold * uMNowDet;
    vec2 v = pullBackVel(Mtot, detTot, z, zIn, vPar);
    float spd = length(v);
    if (spd > 1e-3 && uCascadeAmp > 0.0) {
      float freq = clamp(7.0 / max(0.02, uHalfR), 8.0, 220.0);
      float epsZ = 0.004 * uHalfR;
      float seamW = 0.04;
      vec2 cn = hSymCurlNoise(z, freq, uTime, epsZ, seamW, uMNow, uMNowDet, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh);
      v += cn * (0.12 * spd * uCascadeAmp);
    }
    float sp = length(v);
    if (!(sp >= 0.0)) v = vec2(0.0);
    else if (sp > 28.0) v *= 28.0 / sp;
    o = vec4(v, 0.0, 1.0);
    return;
  }
  o = sampleDyeCrisp(uParent, pUv, uParentRes, uParentCrisp);
}`;

const HYP_ZOOM_CURL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uHalfR;
out vec4 o;
` + HYP_COMMON_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float h = uTexelSize.x;
  vec2 uvLo = vec2(0.5 * h);
  vec2 uvHi = vec2(1.0 - 0.5 * h);
  float vL = texture(uVelocity, uv - vec2(h, 0.0)).y;
  float vR = texture(uVelocity, uv + vec2(h, 0.0)).y;
  float vB = texture(uVelocity, uv - vec2(0.0, h)).x;
  float vT = texture(uVelocity, uv + vec2(0.0, h)).x;
  float lL = lamHUv(clamp(uv - vec2(h, 0.0), uvLo, uvHi), uHalfR);
  float lR = lamHUv(clamp(uv + vec2(h, 0.0), uvLo, uvHi), uHalfR);
  float lB = lamHUv(clamp(uv - vec2(0.0, h), uvLo, uvHi), uHalfR);
  float lT = lamHUv(clamp(uv + vec2(0.0, h), uvLo, uvHi), uHalfR);
  float lC = lamHUv(uv, uHalfR);
  float curl = 0.5 * ((lR * vR - lL * vL) - (lT * vT - lB * vB)) / (lC * lC);
  o = vec4(curl, 0.0, 0.0, 1.0);
}`;

const HYP_ZOOM_VORTICITY_CASCADE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform sampler2D uDye;
uniform sampler2D uParentVel;
uniform sampler2D uWallTex;
uniform vec2 uTexelSize;
uniform vec2 uDyeTexelSize;
uniform float uHalfR;
uniform mat3 uMNow;
uniform float uMNowDet;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform float uDt;
uniform float uCurlStrength;
uniform float uCascadeAmp;
uniform float uVelSmooth;
uniform float uVelLock;
uniform float uTime;
out vec4 o;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + HYP_SYM_CURL_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 z = uvToZ(uv, uHalfR);
  vec2 vel = texture(uVelocity, uv).xy;

  // 1. Conformal hyperbolic vorticity confinement on child grid
  float cC = texture(uCurl, uv).x;
  float cL = abs(texture(uCurl, uv - vec2(uTexelSize.x, 0.0)).x);
  float cR = abs(texture(uCurl, uv + vec2(uTexelSize.x, 0.0)).x);
  float cB = abs(texture(uCurl, uv - vec2(0.0, uTexelSize.y)).x);
  float cT = abs(texture(uCurl, uv + vec2(0.0, uTexelSize.y)).x);
  vec2 grad = 0.5 * vec2(cR - cL, cT - cB);
  float gLen = length(grad);
  vec2 nrm = gLen > 1e-5 ? grad / gLen : vec2(0.0);
  vec2 confDelta = vec2(nrm.y, -nrm.x) * (uCurlStrength * cC * uDt);
  float maxStep = max(0.45, length(vel) * 0.30);
  float cLen = length(confDelta);
  if (cLen > maxStep) confDelta *= maxStep / cLen;

  // 2. Folded parent velocity reference in child camera tangent frame
  vec3 pDom = uMNow * fromDisc(z);
  vec3 q;
  mat3 Mfold;
  float detFold;
  float minD;
  bool needCascade = uCascadeAmp > 0.0;
  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, needCascade, q, Mfold, detFold, minD);
  vec2 zIn = toDisc(q);
  vec2 pUv = zToDomUv(zIn, uDomCenter, uDomHalf);
  mat3 Mtot = Mfold * uMNow;
  float detTot = detFold * uMNowDet;
  vec2 vParDom = textureLod(uParentVel, pUv, 0.0).xy;
  vec2 parentVel = pullBackVel(Mtot, detTot, z, zIn, vParDom);

  // 3. Shear + dye-gradient-triggered H-Dirichlet-folded symmetric curl-noise cascade
  vec2 vL = vec2(0.0), vR = vec2(0.0), vB = vec2(0.0), vT = vec2(0.0);
  if (needCascade || uVelSmooth > 1e-4) {
    vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).xy;
    vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).xy;
    vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).xy;
    vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).xy;
  }
  vec2 cascadeDelta = vec2(0.0);
  if (needCascade) {
    float shear = 0.5 * (length(vR - vL) + length(vT - vB));
    vec4 dC = texture(uDye, uv);
    vec4 dL = texture(uDye, uv - vec2(uDyeTexelSize.x * 2.0, 0.0));
    vec4 dR = texture(uDye, uv + vec2(uDyeTexelSize.x * 2.0, 0.0));
    vec4 dB = texture(uDye, uv - vec2(0.0, uDyeTexelSize.y * 2.0));
    vec4 dT = texture(uDye, uv + vec2(0.0, uDyeTexelSize.y * 2.0));
    float dyeGrad = 0.5 * (length(dR.rgb - dL.rgb) + length(dT.rgb - dB.rgb) + abs(dR.a - dL.a) + abs(dT.a - dB.a));

    float flowRef = max(length(vel), length(parentVel));
    float inkMask = smoothstep(0.03, 0.16, dC.a);
    float activity = max(
      smoothstep(0.012, 0.22, shear * 1.4 + dyeGrad * 1.3),
      0.45 * inkMask * smoothstep(0.08, 0.85, flowRef)
    );
    if (activity > 0.005 && flowRef > 0.04) {
      float freq = clamp(14.0 / max(0.02, uHalfR), 16.0, 240.0);
      float epsZ = 0.004 * uHalfR;
      float seamW = 0.04;
      vec2 cn = hSymCurlFast(z, Mtot, detTot, minD, freq, uTime, epsZ, seamW, uWallCount);
      float amp = uCascadeAmp * clamp(flowRef, 0.35, 3.2);
      cascadeDelta = cn * (activity * amp * uDt);
      float cl = length(cascadeDelta);
      if (cl > maxStep) cascadeDelta *= maxStep / cl;
    }
  }

  vel += confDelta + cascadeDelta;
  if (uVelSmooth > 1e-4) {
    vec2 vAvg = 0.25 * (vL + vR + vB + vT);
    vel = mix(vel, vAvg, clamp(uVelSmooth, 0.0, 0.25));
  }

  // 4. Low-frequency parent velocity anchoring + seamless border relaxation
  vec2 r = 5.0 * uTexelSize;
  vec2 velSmooth = 0.2 * (
    vel +
    texture(uVelocity, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)).xy +
    texture(uVelocity, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)).xy +
    texture(uVelocity, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)).xy +
    texture(uVelocity, clamp(uv - vec2(0.0, r.y), 0.0, 1.0)).xy
  );
  vec2 targetLow = mix(velSmooth, parentVel, clamp(max(3.4 * uDt, uVelLock), 0.0, 0.85));
  vel = targetLow + (vel - velSmooth) * 0.992;

  float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float wEdge = 1.0 - smoothstep(0.0, 0.08, edgeDist);
  vel = mix(vel, parentVel, wEdge * 0.65);

  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const HYP_ZOOM_DIV_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uHalfR;
out vec4 o;
` + HYP_COMMON_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float h = uTexelSize.x;
  vec2 uvLo = vec2(0.5 * h);
  vec2 uvHi = vec2(1.0 - 0.5 * h);
  float vL = texture(uVelocity, uv - vec2(h, 0.0)).x;
  float vR = texture(uVelocity, uv + vec2(h, 0.0)).x;
  float vB = texture(uVelocity, uv - vec2(0.0, h)).y;
  float vT = texture(uVelocity, uv + vec2(0.0, h)).y;
  float lL = lamHUv(clamp(uv - vec2(h, 0.0), uvLo, uvHi), uHalfR);
  float lR = lamHUv(clamp(uv + vec2(h, 0.0), uvLo, uvHi), uHalfR);
  float lB = lamHUv(clamp(uv - vec2(0.0, h), uvLo, uvHi), uHalfR);
  float lT = lamHUv(clamp(uv + vec2(0.0, h), uvLo, uvHi), uHalfR);
  o = vec4(0.5 * ((lR * vR - lL * vL) + (lT * vT - lB * vB)), 0.0, 0.0, 1.0);
}`;

const HYP_ZOOM_PRESSURE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexelSize;
uniform int uRes;
uniform float uWarmScale;
out vec4 o;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  if (px.x <= 0 || px.y <= 0 || px.x >= uRes - 1 || px.y >= uRes - 1) {
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float pL = uWarmScale * texture(uPressure, uv - vec2(uTexelSize.x, 0.0)).x;
  float pR = uWarmScale * texture(uPressure, uv + vec2(uTexelSize.x, 0.0)).x;
  float pB = uWarmScale * texture(uPressure, uv - vec2(0.0, uTexelSize.y)).x;
  float pT = uWarmScale * texture(uPressure, uv + vec2(0.0, uTexelSize.y)).x;
  float div = texelFetch(uDivergence, px, 0).x;
  float p = 0.25 * (pL + pR + pB + pT - div);
  float pC = uWarmScale * texelFetch(uPressure, px, 0).x;
  o = vec4(mix(pC, p, 0.85), 0.0, 0.0, 1.0);
}`;

const HYP_ZOOM_GRAD_SUB_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uHalfR;
out vec4 o;
` + HYP_COMMON_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float pL = texture(uPressure, uv - vec2(uTexelSize.x, 0.0)).x;
  float pR = texture(uPressure, uv + vec2(uTexelSize.x, 0.0)).x;
  float pB = texture(uPressure, uv - vec2(0.0, uTexelSize.y)).x;
  float pT = texture(uPressure, uv + vec2(0.0, uTexelSize.y)).x;
  vec2 grad = 0.5 * vec2(pR - pL, pT - pB);
  float lC = lamHUv(uv, uHalfR);
  vec2 vel = texture(uVelocity, uv).xy - grad / lC;
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const HYP_ZOOM_ADVECT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uDt;
uniform float uHalfR;
uniform float uDissip;
out vec4 o;
` + HYP_COMMON_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 uvLo = 0.5 * uTexelSize;
  vec2 uvHi = vec2(1.0) - 0.5 * uTexelSize;
  float inv2R = 0.5 / max(1e-4, uHalfR);
  float l0 = lamHUv(uv, uHalfR);
  vec2 v0 = texture(uVelocity, uv).xy;
  vec2 uvMid = clamp(uv - (0.5 * uDt * inv2R / l0) * v0, uvLo, uvHi);
  float lMid = lamHUv(uvMid, uHalfR);
  vec2 vMid = texture(uVelocity, uvMid).xy;
  vec2 uvPrev = clamp(uv - (uDt * inv2R / lMid) * vMid, uvLo, uvHi);
  vec2 vel = uDissip * texture(uVelocity, uvPrev).xy;
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const HYP_ZOOM_ADVECT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uParentDye;
uniform vec2 uTexelSize;
uniform float uDt;
uniform float uHalfR;
uniform float uDissip;
uniform int uAnchorParent;
uniform float uDyeLock;
uniform float uAnchorRate;
out vec4 o;
` + HYP_COMMON_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 uvLo = 0.5 * uTexelSize;
  vec2 uvHi = vec2(1.0) - 0.5 * uTexelSize;
  float inv2R = 0.5 / max(1e-4, uHalfR);
  float l0 = lamHUv(uv, uHalfR);
  vec2 v0 = texture(uVelocity, uv).xy;
  vec2 uvMid = clamp(uv - (0.5 * uDt * inv2R / l0) * v0, uvLo, uvHi);
  float lMid = lamHUv(uvMid, uHalfR);
  vec2 vMid = texture(uVelocity, uvMid).xy;
  vec2 uvPrev = clamp(uv - (uDt * inv2R / lMid) * vMid, uvLo, uvHi);
  vec4 cur = clamp(uDissip * texture(uDye, uvPrev), vec4(0.0), vec4(1.0));
  if (uAnchorParent != 0) {
    // Low-frequency parent dye is pre-reprojected at SIM_RES in parentDyeAnchorFbo.
    vec4 parentCol = texture(uParentDye, uv);
    vec2 r = 10.0 * uTexelSize;
    vec4 dyeSmooth = 0.2 * (
      cur +
      texture(uDye, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)) +
      texture(uDye, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)) +
      texture(uDye, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)) +
      texture(uDye, clamp(uv - vec2(0.0, r.y), 0.0, 1.0))
    );
    cur = clamp(cur + (parentCol - dyeSmooth) * clamp(max(uAnchorRate * uDt, uDyeLock), 0.0, 0.78), vec4(0.0), vec4(1.0));
    float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    float wEdge = 1.0 - smoothstep(0.0, 0.025, edgeDist);
    cur = mix(cur, parentCol, wEdge * 0.25);
  }
  o = cur;
}`;

const HYP_ZOOM_MACCORMACK_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uDyeHat;
uniform sampler2D uParentDye;
uniform vec2 uTexelSize;
uniform int uRes;
uniform float uDt;
uniform float uHalfR;
uniform float uDissip;
uniform float uDyeLock;
uniform float uAnchorRate;
out vec4 o;
` + HYP_COMMON_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) * uTexelSize;
  vec2 uvLo = 0.5 * uTexelSize;
  vec2 uvHi = vec2(1.0) - 0.5 * uTexelSize;
  float inv2R = 0.5 / max(1e-4, uHalfR);

  float l0 = lamHUv(uv, uHalfR);
  vec2 v0 = texture(uVelocity, uv).xy;

  vec2 uvMidB = clamp(uv - (0.5 * uDt * inv2R / l0) * v0, uvLo, uvHi);
  float lMidB = lamHUv(uvMidB, uHalfR);
  vec2 vMidB = texture(uVelocity, uvMidB).xy;
  vec2 uvBack = clamp(uv - (uDt * inv2R / lMidB) * vMidB, uvLo, uvHi);

  vec2 uvMidF = clamp(uv + (0.5 * uDt * inv2R / l0) * v0, uvLo, uvHi);
  float lMidF = lamHUv(uvMidF, uHalfR);
  vec2 vMidF = texture(uVelocity, uvMidF).xy;
  vec2 uvFwd = clamp(uv + (uDt * inv2R / lMidF) * vMidF, uvLo, uvHi);

  vec4 phi0 = texelFetch(uDye, ij, 0);
  vec4 phiHat = texelFetch(uDyeHat, ij, 0);
  vec4 phiRev = texture(uDyeHat, uvFwd);
  vec4 phiCorr = phiHat + 0.5 * (phi0 - phiRev);

  ivec2 sz = ivec2(uRes);
  vec2 tc = uvBack * vec2(sz) - 0.5;
  ivec2 b0 = clamp(ivec2(floor(tc)), ivec2(0), sz - 2);
  vec4 s00 = texelFetch(uDye, b0, 0);
  vec4 s10 = texelFetch(uDye, b0 + ivec2(1, 0), 0);
  vec4 s01 = texelFetch(uDye, b0 + ivec2(0, 1), 0);
  vec4 s11 = texelFetch(uDye, b0 + ivec2(1, 1), 0);
  vec4 cMin = min(min(s00, s10), min(s01, s11));
  vec4 cMax = max(max(s00, s10), max(s01, s11));
  vec4 cur = clamp(uDissip * clamp(phiCorr, cMin, cMax), vec4(0.0), vec4(1.0));

  // Low-frequency H-Dirichlet-folded parent dye anchoring pre-sampled at SIM_RES
  vec4 parentCol = texture(uParentDye, uv);

  vec2 r = 10.0 * uTexelSize;
  vec4 dyeSmooth = 0.2 * (
    cur +
    texture(uDyeHat, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)) +
    texture(uDyeHat, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)) +
    texture(uDyeHat, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)) +
    texture(uDyeHat, clamp(uv - vec2(0.0, r.y), 0.0, 1.0))
  );
  cur = clamp(cur + (parentCol - dyeSmooth) * clamp(max(uAnchorRate * uDt, uDyeLock), 0.0, 0.78), vec4(0.0), vec4(1.0));
  float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float wEdge = 1.0 - smoothstep(0.0, 0.025, edgeDist);
  cur = mix(cur, parentCol, wEdge * 0.25);
  o = cur;
}`;

export const HYP_ZOOM_SHADERS = Object.freeze({
  QUAD_VS,
  HYP_ZOOM_SHIFT_INIT_FS,
  HYP_ZOOM_CURL_FS,
  HYP_ZOOM_VORTICITY_CASCADE_FS,
  HYP_ZOOM_DIV_FS,
  HYP_ZOOM_PRESSURE_FS,
  HYP_ZOOM_GRAD_SUB_FS,
  HYP_ZOOM_ADVECT_VEL_FS,
  HYP_ZOOM_ADVECT_DYE_FS,
  HYP_ZOOM_MACCORMACK_DYE_FS,
});

const HYP_ZOOM_SPLAT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTarget;
uniform sampler2D uWallTex;
uniform int uRes;
uniform float uHalfR;
uniform mat3 uMNow;
uniform float uMNowDet;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform int uSplatCount;
uniform vec3 uSplatQ[48];
uniform vec3 uSplatVR[48]; // (vx, vy, radius)
out vec4 o;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / float(uRes);
  vec2 z = uvToZ(uv, uHalfR);
  vec2 vel = texelFetch(uTarget, ij, 0).xy;
  if (dot(z, z) >= 0.996) {
    o = vec4(vel, 0.0, 1.0);
    return;
  }
  vec3 pDom = uMNow * fromDisc(z);
  vec3 q;
  mat3 Mfold;
  float detFold;
  float minD;
  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, false, q, Mfold, detFold, minD);
  vec2 zIn = toDisc(q);
  float minR = 1.15 * (2.0 * uHalfR / float(uRes)) * lamHZ(z);
  vec2 vDomAdd = vec2(0.0);
  for (int i = 0; i < 48; i++) {
    if (i >= uSplatCount) break;
    vec3 qk = uSplatQ[i];
    vec3 vr = uSplatVR[i];
    float rEff = max(vr.z, minR);
    float ch = q.z * qk.z - q.x * qk.x - q.y * qk.y;
    float arg = 2.0 * max(0.0, ch - 1.0) / max(1e-6, rEff * rEff);
    if (arg < 14.0) {
      vDomAdd += exp(-arg) * vr.xy;
    }
  }
  if (dot(vDomAdd, vDomAdd) > 1e-12) {
    vel += pullBackVel(Mfold * uMNow, detFold * uMNowDet, z, zIn, vDomAdd);
  }
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const HYP_ZOOM_SPLAT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTarget;
uniform sampler2D uWallTex;
uniform int uRes;
uniform float uHalfR;
uniform mat3 uMNow;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform int uCopyCount;
uniform int uPktCount;
uniform int uAddOnly;
uniform vec4 uSplatQR[48];    // (qx, qy, qz, dyeRadius)
uniform vec4 uPktColor[12];   // (r, g, b, hardOrGain)
uniform vec2 uPktRange[12];   // (start, end)
out vec4 o;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / float(uRes);
  vec2 z = uvToZ(uv, uHalfR);
  vec4 cur = uAddOnly != 0 ? vec4(0.0) : texelFetch(uTarget, ij, 0);
  if (dot(z, z) >= 0.996) {
    o = cur;
    return;
  }
  vec3 pDom = uMNow * fromDisc(z);
  vec3 q;
  mat3 dummyM;
  float dummyDet;
  float dummyD;
  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, false, false, q, dummyM, dummyDet, dummyD);
  float minR = 0.85 * (2.0 * uHalfR / float(uRes)) * lamHZ(z);
  for (int p = 0; p < 12; p++) {
    if (p >= uPktCount) break;
    vec2 rng = uPktRange[p];
    int i0 = int(rng.x + 0.5);
    int i1 = int(rng.y + 0.5);
    vec4 colH = uPktColor[p];
    float isHard = colH.w >= 0.5 ? 1.0 : 0.0;
    float alphaGain = colH.w >= 0.5 ? 1.0 : max(0.5, 1.0 + colH.w);
    float wSum = 0.0;
    for (int i = 0; i < 48; i++) {
      if (i < i0 || i >= i1 || i >= uCopyCount) continue;
      vec4 qr = uSplatQR[i];
      float rEff = max(qr.w, minR);
      float ch = q.z * qr.z - q.x * qr.x - q.y * qr.y;
      float arg = 2.0 * max(0.0, ch - 1.0) / max(1e-6, rEff * rEff);
      if (isHard > 0.5) {
        if (arg < 1.0) wSum += 1.0 - smoothstep(0.42, 1.0, arg);
      } else if (arg < 14.0) {
        wSum += exp(-arg);
      }
    }
    wSum = min(1.2, wSum);
    if (wSum > 1e-5) {
      float coreMix = smoothstep(0.24, 0.80, wSum);
      float effRate = isHard > 0.5 ? 0.14 : mix(0.42, 1.55, coreMix);
      float alpha = clamp(1.0 - exp(-wSum * effRate), 0.0, 1.0);
      vec3 boostedCol = mix(colH.rgb, max(colH.rgb, vec3(0.99)), smoothstep(0.06, 0.36, wSum) * clamp(1.05 * max(0.0, alphaGain - 1.0), 0.0, 0.50));
      vec3 srcRgb = clamp(boostedCol, 0.0, 1.0) * alpha;
      cur.rgb = clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0);
      cur.a = clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0);
    }
  }
  o = cur;
}`;

export const HYP_ZOOM_SPLAT_SHADERS = Object.freeze({
  HYP_ZOOM_SPLAT_VEL_FS,
  HYP_ZOOM_SPLAT_DYE_FS,
});

/** Convert a local Poincaré-disc coordinate z = [zx, zy] to a hyperboloid point p in H^2. */
export function poincareToHyp(z) {
  let zx = z[0];
  let zy = z[1];
  let r2 = zx * zx + zy * zy;
  if (r2 >= 0.996) {
    const s = Math.sqrt(0.996 / r2);
    zx *= s;
    zy *= s;
    r2 = 0.996;
  }
  const k = 1 / Math.max(1e-5, 1 - r2);
  return [2 * zx * k, 2 * zy * k, (1 + r2) * k];
}

/** Convert a hyperboloid point p = [x, y, z] in H^2 to Poincaré-disc coordinate z. */
export function hypToPoincare(p) {
  const k = 1 / Math.max(1, 1 + p[2]);
  return [p[0] * k, p[1] * k];
}

/**
 * Pure half-octave Poincaré-disc half-extent quantizer with hysteresis (exported for unit tests).
 * Quantizes `wantHalfR` to powers of sqrt(2) with hysteresis and clamps safely in (0.01, 0.92].
 */
export function snapHypSpan(wantHalfR, prevHalfR = 0) {
  const MIN_HALF = 0.011;
  const MAX_HALF = 0.92;
  const safeWant = Math.max(MIN_HALF, Math.min(MAX_HALF, Number.isFinite(wantHalfR) ? wantHalfR : 0.5));
  if (Number.isFinite(prevHalfR) && prevHalfR > 0.01 && prevHalfR <= MAX_HALF) {
    if (safeWant <= prevHalfR * 1.03 && safeWant >= prevHalfR * 0.56) {
      return prevHalfR;
    }
    if (prevHalfR >= MAX_HALF - 1e-6 && safeWant >= MAX_HALF * 0.56) {
      return MAX_HALF;
    }
  }
  const step = Math.ceil(6 * Math.log2(safeWant));
  const snapped = Math.pow(2, step / 6);
  return Math.max(MIN_HALF, Math.min(MAX_HALF, snapped));
}

const DISC_PROBES = [
  [0, 0],
  [0.6, 0],
  [-0.6, 0],
  [0, 0.6],
  [0, -0.6],
];
const HYP_PROBES = DISC_PROBES.map(([x, y]) => poincareToHyp([x, y]));

function maxDiscTravel(S) {
  let worst = 0;
  for (let i = 0; i < HYP_PROBES.length; i++) {
    const p = apply(S, HYP_PROBES[i]);
    const denom = 1 + p[2];
    if (!(denom > 1e-6)) return Infinity;
    const dz = Math.hypot(p[0] / denom - DISC_PROBES[i][0], p[1] / denom - DISC_PROBES[i][1]);
    if (dz > worst) worst = dz;
  }
  return worst;
}

/**
 * Find the group-equivalent hyperbolic shift S = inv(B) * nextM minimizing 5-point
 * Poincare-disc travel from z_now -> z_prev. Checks 1-hop (w.g * prevM) and 2-hop
 * (w2.g * w1.g * prevM) images across Dirichlet walls so translations, cone rotations
 * (e.g. 24i ~2 s cycles), and mirror/corner hops keep the child grid continuous.
 */
export function findBestHypShift(prevM, nextM, walls = null, maxWalls = MAX_HYP_ZOOM_WALLS) {
  let bestS = hypMul(hypInv(prevM), nextM);
  let bestTravel = maxDiscTravel(bestS);
  const lim = Array.isArray(walls) ? Math.min(maxWalls, walls.length) : 0;
  if (lim === 0 || (bestTravel <= 0.05 && maxAbsDiff3(bestS, I3) <= 0.06)) {
    return bestS;
  }

  const hop1 = [];
  for (let i = 0; i < lim; i++) {
    const wall = walls[i];
    const wg = wall && wall.g;
    if (!wg) continue;
    const B = hypMul(wg, prevM);
    const cand = hypMul(hypInv(B), nextM);
    const tr = maxDiscTravel(cand);
    hop1.push({ g: wg, B, tr });
    if (tr < bestTravel) {
      bestTravel = tr;
      bestS = cand;
    }
  }

  if (bestTravel > 0.03 && hop1.length > 0) {
    let candidates = hop1;
    if (hop1.length > 14) {
      candidates = hop1.slice().sort((a, b) => a.tr - b.tr).slice(0, 12);
    }
    for (let i = 0; i < candidates.length; i++) {
      const b1 = candidates[i].B;
      for (let j = 0; j < candidates.length; j++) {
        const B2 = hypMul(candidates[j].g, b1);
        const cand2 = hypMul(hypInv(B2), nextM);
        const tr2 = maxDiscTravel(cand2);
        if (tr2 < bestTravel) {
          bestTravel = tr2;
          bestS = cand2;
        }
      }
    }
  }
  return bestS;
}

/**
 * Create the lazily-allocated conformal Poincaré-disc nested fine-scale hyperbolic zoom solver.
 */
export function createFluidHypZoomGL(
  gl,
  { velFmt, dyeFmt, scalarFmt, isPhone = false, dyeRes = null, emptyVao = null, perf = null, staggered = false } = {},
) {
  const SIM_RES = isPhone ? 128 : 256;
  const DYE_RES = Number.isFinite(dyeRes) && dyeRes >= 256 ? Math.round(dyeRes) : (isPhone ? 512 : 1024);
  const PRESSURE_ITERS = isPhone ? 8 : 10;
  const MAX_FOLD_STEPS = isPhone ? 28 : 40;

  const ownsVao = !emptyVao;
  const vao = emptyVao || gl.createVertexArray();
  let perfHooks = perf || null;
  const parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');

  function makeShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }

  function startBatch(fsList) {
    return fsList.map((fsSrc) => {
      const vs = makeShader(gl.VERTEX_SHADER, QUAD_VS);
      const fs = makeShader(gl.FRAGMENT_SHADER, fsSrc);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      return { prog, vs, fs };
    });
  }

  function createFbo(size, fmt, filterOverride = null) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const flt = filterOverride ?? fmt.filter;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, flt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, flt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, size, size, 0, fmt.format, fmt.type, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, size, size);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return {
      tex,
      fbo,
      size,
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        return unit;
      },
    };
  }

  function createDoubleFbo(size, fmt) {
    let a = createFbo(size, fmt);
    let b = createFbo(size, fmt);
    return {
      size,
      get read() { return a; },
      get write() { return b; },
      swap() { const t = a; a = b; b = t; },
    };
  }

  function bindTex(texOrFbo, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (texOrFbo && typeof texOrFbo.attach === 'function') {
      return texOrFbo.attach(unit);
    }
    const raw = texOrFbo && texOrFbo.tex !== undefined ? texOrFbo.tex : texOrFbo;
    gl.bindTexture(gl.TEXTURE_2D, raw || null);
    return unit;
  }

  const CORE_FS_LIST = [
    HYP_ZOOM_SHIFT_INIT_FS,
    HYP_ZOOM_CURL_FS,
    HYP_ZOOM_VORTICITY_CASCADE_FS,
    HYP_ZOOM_DIV_FS,
    HYP_ZOOM_PRESSURE_FS,
    HYP_ZOOM_GRAD_SUB_FS,
    HYP_ZOOM_ADVECT_VEL_FS,
    HYP_ZOOM_ADVECT_DYE_FS,
    HYP_ZOOM_MACCORMACK_DYE_FS,
  ];
  let pendingBatch = staggered ? [] : startBatch(CORE_FS_LIST);
  let compiledQueued = staggered ? 0 : CORE_FS_LIST.length;
  let compiledCore = new Array(CORE_FS_LIST.length);
  let linkedCoreCount = 0;
  let fboWarmStep = 0;
  let ready = false;
  let failed = false;
  let shiftInitP = null, curlP = null, vorticityP = null, divP = null;
  let pressureP = null, gradSubP = null, advectVelP = null, advectDyeP = null, macCormackDyeP = null;
  let splatVelP = null, splatDyeP = null, splatBlitP = null;
  let pendingSplatBatch = null;
  let splatFailed = false;
  let allPrograms = [];
  let vel = null, dye = null, pressure = null, curlFbo = null, divFbo = null, dyeTmpFbo = null, parentDyeAnchorFbo = null, splatTmpFbo = null;
  let wallTex = null;
  const IDENTITY_COL3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const anchorRes = isPhone ? SIM_RES : Math.min(512, DYE_RES);
  const wallData = new Float32Array(WALL_TEX_W * WALL_TEX_H * 4);

  function createWallTex() {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, WALL_TEX_W, WALL_TEX_H, 0, gl.RGBA, gl.FLOAT, wallData);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  function linkCompiledItem({ prog, vs, fs }) {
    const linked = gl.getProgramParameter(prog, gl.LINK_STATUS);
    if (!linked) {
      const vsLog = !gl.getShaderParameter(vs, gl.COMPILE_STATUS) ? gl.getShaderInfoLog(vs) : '';
      const fsLog = !gl.getShaderParameter(fs, gl.COMPILE_STATUS) ? gl.getShaderInfoLog(fs) : '';
      const pLog = gl.getProgramInfoLog(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(prog);
      throw new Error(`fluid-hyp-zoom-gl link failed: ${vsLog || fsLog || pLog}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    const u = Object.create(null);
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (!info) continue;
      const base = info.name.replace(/\[0\]$/, '');
      u[base] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u };
  }

  function allocateNextFboStep() {
    if (fboWarmStep === 0) { vel = createDoubleFbo(SIM_RES, velFmt); fboWarmStep = 1; return false; }
    if (fboWarmStep === 1) { dye = createDoubleFbo(DYE_RES, dyeFmt); fboWarmStep = 2; return false; }
    if (fboWarmStep === 2) { pressure = createDoubleFbo(SIM_RES, scalarFmt); fboWarmStep = 3; return false; }
    if (fboWarmStep === 3) {
      curlFbo = createFbo(SIM_RES, scalarFmt, gl.NEAREST);
      divFbo = createFbo(SIM_RES, scalarFmt, gl.NEAREST);
      dyeTmpFbo = createFbo(DYE_RES, dyeFmt);
      parentDyeAnchorFbo = createFbo(anchorRes, dyeFmt);
      if (DYE_RES > 1024 && !splatTmpFbo) splatTmpFbo = createFbo(512, dyeFmt, gl.LINEAR);
      wallTex = createWallTex();
      fboWarmStep = 4;
      return true;
    }
    return true;
  }

  function assignCorePrograms() {
    [
      shiftInitP, curlP, vorticityP, divP, pressureP, gradSubP,
      advectVelP, advectDyeP, macCormackDyeP,
    ] = compiledCore;
    allPrograms = compiledCore.slice();
  }

  function cleanupCorePending() {
    if (pendingBatch) {
      for (const item of pendingBatch) {
        if (!item) continue;
        if (item.vs) { try { gl.deleteShader(item.vs); } catch { /* ignore */ } }
        if (item.fs) { try { gl.deleteShader(item.fs); } catch { /* ignore */ } }
        if (item.prog) { try { gl.deleteProgram(item.prog); } catch { /* ignore */ } }
      }
      pendingBatch = null;
    }
    if (!allPrograms.length) {
      for (const p of compiledCore) {
        if (p && p.prog) { try { gl.deleteProgram(p.prog); } catch { /* ignore */ } }
      }
      compiledCore.fill(null);
    }
  }

  function finalizeBatch(stepped = false, linkLimit = Infinity) {
    if (ready) return true;
    if (!pendingBatch) return false;
    try {
      if (linkedCoreCount < CORE_FS_LIST.length) {
        let linkedThisCall = 0;
        while (linkedCoreCount < CORE_FS_LIST.length && linkedThisCall < linkLimit) {
          const item = pendingBatch[linkedCoreCount];
          if (hasParallelCompile && stepped && linkLimit < Infinity
            && !gl.getProgramParameter(item.prog, parallelExt.COMPLETION_STATUS_KHR)) {
            return false;
          }
          compiledCore[linkedCoreCount] = linkCompiledItem(item);
          pendingBatch[linkedCoreCount] = null;
          linkedCoreCount++;
          linkedThisCall++;
        }
        if (linkedCoreCount < CORE_FS_LIST.length) return false;
        pendingBatch = [];
        assignCorePrograms();
        if (stepped && linkLimit === 1) return false;
      }
      if (stepped) {
        if (!allocateNextFboStep()) return false;
      } else {
        while (!allocateNextFboStep()) { /* allocate all */ }
      }
      pendingBatch = null;
      ready = true;
      return true;
    } catch (err) {
      failed = true;
      cleanupCorePending();
      if (!hasParallelCompile) throw err;
      return false;
    }
  }

  function splatSpecsList() {
    return DYE_RES > 1024
      ? [HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS, SPLAT_BLIT_FS]
      : [HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS];
  }

  function assignSplatSlot(slotIdx, compiled) {
    if (slotIdx === 0) splatVelP = compiled;
    else if (slotIdx === 1) splatDyeP = compiled;
    else splatBlitP = compiled;
  }

  function queueSplatBatchIfNeeded() {
    if (splatFailed || pendingSplatBatch) return;
    if (splatVelP && splatDyeP && (DYE_RES <= 1024 || splatBlitP)) return;
    const specs = splatSpecsList();
    const raw = startBatch(specs);
    pendingSplatBatch = raw.map((item, idx) => ({ ...item, slotIdx: idx }));
  }

  function warmSplatStep(budget = 1) {
    const needBlit = DYE_RES > 1024;
    if ((splatVelP && splatDyeP && (!needBlit || splatBlitP)) || splatFailed || (!ready && !hasParallelCompile) || failed) {
      return !!(splatVelP && splatDyeP && (!needBlit || splatBlitP));
    }
    try {
      if (!pendingSplatBatch) {
        queueSplatBatchIfNeeded();
        return false;
      }
      const limit = Math.max(1, budget | 0);
      let linked = 0;
      while (pendingSplatBatch.length > 0 && linked < limit) {
        const item = pendingSplatBatch[0];
        if (hasParallelCompile && !gl.getProgramParameter(item.prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
        pendingSplatBatch.shift();
        assignSplatSlot(item.slotIdx, linkCompiledItem(item));
        linked++;
      }
      if (pendingSplatBatch.length === 0) pendingSplatBatch = null;
      return !!(splatVelP && splatDyeP && (!needBlit || splatBlitP));
    } catch {
      splatFailed = true;
      if (pendingSplatBatch) {
        for (const item of pendingSplatBatch) {
          if (item.vs) { try { gl.deleteShader(item.vs); } catch { /* ignore */ } }
          if (item.fs) { try { gl.deleteShader(item.fs); } catch { /* ignore */ } }
          if (item.prog) { try { gl.deleteProgram(item.prog); } catch { /* ignore */ } }
        }
        pendingSplatBatch = null;
      }
      return false;
    }
  }

  function warmStep(budget = 2) {
    if (ready) {
      warmSplatStep(budget);
      return true;
    }
    if (failed) return false;
    const b = Math.max(1, budget | 0);
    if (compiledQueued < CORE_FS_LIST.length) {
      const end = Math.min(CORE_FS_LIST.length, compiledQueued + b);
      for (let i = compiledQueued; i < end; i++) {
        pendingBatch.push(startBatch([CORE_FS_LIST[i]])[0]);
      }
      compiledQueued = end;
      if (hasParallelCompile && compiledQueued >= CORE_FS_LIST.length) queueSplatBatchIfNeeded();
      return false;
    }
    if (hasParallelCompile) queueSplatBatchIfNeeded();
    if (b >= 2 && hasParallelCompile && linkedCoreCount < CORE_FS_LIST.length) {
      for (let i = linkedCoreCount; i < pendingBatch.length; i++) {
        if (!gl.getProgramParameter(pendingBatch[i].prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
      }
    }
    const coreDone = finalizeBatch(true, b === 1 ? 1 : Infinity);
    if (coreDone && hasParallelCompile) warmSplatStep(b);
    return coreDone;
  }

  function pollReady() {
    if (ready) {
      if (hasParallelCompile) warmSplatStep(3);
      return true;
    }
    if (failed) return false;
    while (compiledQueued < CORE_FS_LIST.length) {
      pendingBatch.push(startBatch([CORE_FS_LIST[compiledQueued]])[0]);
      compiledQueued++;
    }
    if (hasParallelCompile) queueSplatBatchIfNeeded();
    if (!pendingBatch && linkedCoreCount < CORE_FS_LIST.length) return false;
    if (hasParallelCompile && linkedCoreCount < CORE_FS_LIST.length) {
      for (let i = linkedCoreCount; i < pendingBatch.length; i++) {
        if (!gl.getProgramParameter(pendingBatch[i].prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
      }
    }
    const ok = finalizeBatch(false, Infinity);
    if (ok && hasParallelCompile) warmSplatStep(3);
    return ok;
  }

  if (!hasParallelCompile && !staggered) finalizeBatch(false);

  const DETAIL_TAU = 0.45;
  const ENTER_ZOOM = 1.25;
  const EXIT_ZOOM = 1.08;
  const ENTER_PPT = 1.45;
  const EXIT_PPT = 1.22;
  const MIN_DWELL_S = 0.45;
  let valid = false;
  let active = false;
  let blendAlpha = 0;
  let targetBlend = 0;
  let detailTimer = 0;
  let stateAge = MIN_DWELL_S;
  let domainKey = null;
  let curHalfR = 0;
  let curM = I3.slice();
  let curMDet = 1;
  let curCinv = I3.slice();
  let lastFbo = null;
  let pendingTransition = null;
  let needsStepAfterShift = false;
  const mat3Scratch = new Float32Array(9);
  const splatQBuf = new Float32Array(48 * 3);
  const splatVRBuf = new Float32Array(48 * 3);
  const splatQRBuf = new Float32Array(48 * 4);
  const splatColBuf = new Float32Array(12 * 4);
  const splatRngBuf = new Float32Array(12 * 2);

  function ensureSplatProgs() {
    if (splatVelP && splatDyeP) return true;
    if (!ready || failed || splatFailed) return false;
    if (hasParallelCompile) {
      return warmSplatStep(3) && !!(splatVelP && splatDyeP);
    }
    const batch = pendingSplatBatch || startBatch(splatSpecsList()).map((item, idx) => ({ ...item, slotIdx: idx }));
    pendingSplatBatch = null;
    try {
      for (const item of batch) {
        const slotIdx = item.slotIdx !== undefined ? item.slotIdx : (!splatVelP ? 0 : (!splatDyeP ? 1 : 2));
        assignSplatSlot(slotIdx, linkCompiledItem(item));
      }
      return !!(splatVelP && splatDyeP);
    } catch {
      splatFailed = true;
      for (const item of batch) {
        if (item.vs) { try { gl.deleteShader(item.vs); } catch { /* ignore */ } }
        if (item.fs) { try { gl.deleteShader(item.fs); } catch { /* ignore */ } }
        if (item.prog) { try { gl.deleteProgram(item.prog); } catch { /* ignore */ } }
      }
      return false;
    }
  }

  const SPLAT_BLIT_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform vec2 uDstInv;
out vec4 o;
void main() {
  o = texture(uSrc, gl_FragCoord.xy * uDstInv);
}`;

  function ensureHiResSplatHelper() {
    if (splatBlitP && splatTmpFbo) return true;
    if (hasParallelCompile && !splatBlitP) {
      warmSplatStep(3);
      if (!splatBlitP) return false;
    }
    try {
      if (!splatBlitP) splatBlitP = linkCompiledItem(startBatch([SPLAT_BLIT_FS])[0]);
      if (!splatTmpFbo) splatTmpFbo = createFbo(512, dyeFmt, gl.LINEAR);
      return !!(splatBlitP && splatTmpFbo);
    } catch {
      return false;
    }
  }

  function quintic01(t) {
    const p = Math.max(0, Math.min(1, t));
    return p * p * p * (p * (p * 6 - 15) + 10);
  }

  function detailWeightNow() {
    return quintic01(detailTimer / DETAIL_TAU);
  }

  function lockFactorNow() {
    const dw = detailWeightNow();
    if (dw >= 0.25) return 0;
    const s = dw / 0.25;
    return 1 - s * s * (3 - 2 * s);
  }

  function smoothCurlScale() {
    const b = Math.max(0, Math.min(1, blendAlpha));
    const sb = b * b * (3 - 2 * b);
    return sb * (0.2 + 0.8 * detailWeightNow());
  }

  let cachedWalls = [];
  let cachedWallCount = 0;
  let cachedInradiusCosh = 1.0;
  let cachedDomCenter = [0, 0];
  let cachedDomHalf = [0.96, 0.96];
  let curViscosity = 0.5;
  let curBaseVelFade = 0.985;
  let curBaseCurl = 28.0;
  // One scale (his note of Tue 8 Dec 2026; fluid-quality.js, ONE_SCALE): with `multiscale` off this window makes no
  // eddies of its own. Its flow is the parent's, read afresh at every step, and only its ink is its own: the parent's
  // flow draws it out, as fine as this grid is.
  let multiscale = true;
  const ANCHOR_RATE = 0.85, ANCHOR_LOCK = 2.6, PARENT_CRISP = 0.45;   // (what the eddies' own window has always run on)
  const parentCrispNow = () => (multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp);

  function uploadDomainWalls(domain) {
    const walls = Array.isArray(domain.walls) ? domain.walls : [];
    const count = Math.min(MAX_HYP_ZOOM_WALLS, walls.length);
    cachedWalls = walls;
    cachedWallCount = count;
    wallData.fill(0);
    const rowStride = WALL_TEX_W * 4;
    let minWz = Infinity;
    for (let i = 0; i < count; i++) {
      const wall = walls[i];
      const w = wall.w;
      const gInv = wall.gInv;
      if (w[2] < minWz) minWz = w[2];
      const o = i * 4;
      wallData[o] = w[0];
      wallData[o + 1] = w[1];
      wallData[o + 2] = w[2];
      wallData[o + 3] = wall.flip ? -1.0 : 1.0;

      // Column-major columns of gInv into rows 1, 2, 3 so mat3(c0, c1, c2) matches Ginv
      wallData[rowStride + o] = gInv[0];
      wallData[rowStride + o + 1] = gInv[3];
      wallData[rowStride + o + 2] = gInv[6];
      wallData[rowStride + o + 3] = 0.0;

      wallData[2 * rowStride + o] = gInv[1];
      wallData[2 * rowStride + o + 1] = gInv[4];
      wallData[2 * rowStride + o + 2] = gInv[7];
      wallData[2 * rowStride + o + 3] = 0.0;

      wallData[3 * rowStride + o] = gInv[2];
      wallData[3 * rowStride + o + 1] = gInv[5];
      wallData[3 * rowStride + o + 2] = gInv[8];
      wallData[3 * rowStride + o + 3] = 0.0;
    }
    cachedInradiusCosh = count === 0
      ? 1e9
      : Math.max(1.0, Math.sqrt(0.5 * (1.0 + Math.max(1.0, minWz))) - 1e-3);
    const r = domain.rBox || 0.96;
    cachedDomCenter = domain.domCenter ? [domain.domCenter[0], domain.domCenter[1]] : [0, 0];
    cachedDomHalf = domain.domHalf ? [domain.domHalf[0], domain.domHalf[1]] : [r, r];

    if (wallTex) {
      gl.bindTexture(gl.TEXTURE_2D, wallTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WALL_TEX_W, WALL_TEX_H, gl.RGBA, gl.FLOAT, wallData);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  function bindWallTex(unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, wallTex);
    return unit;
  }

  function bindDomainUniforms(u, wallUnit) {
    if (u.uWallTex !== undefined && u.uWallTex !== null) gl.uniform1i(u.uWallTex, bindWallTex(wallUnit));
    if (u.uWallCount !== undefined && u.uWallCount !== null) gl.uniform1i(u.uWallCount, cachedWallCount);
    if (u.uMaxFoldSteps !== undefined && u.uMaxFoldSteps !== null) gl.uniform1i(u.uMaxFoldSteps, MAX_FOLD_STEPS);
    if (u.uInradiusCosh !== undefined && u.uInradiusCosh !== null) gl.uniform1f(u.uInradiusCosh, cachedInradiusCosh);
    if (u.uDomCenter !== undefined && u.uDomCenter !== null) gl.uniform2f(u.uDomCenter, cachedDomCenter[0], cachedDomCenter[1]);
    if (u.uDomHalf !== undefined && u.uDomHalf !== null) gl.uniform2f(u.uDomHalf, cachedDomHalf[0], cachedDomHalf[1]);
  }

  function findBestShift(prevM, nextM) {
    return findBestHypShift(prevM, nextM, cachedWalls, cachedWallCount);
  }

  function blit(fbo, size) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, size, size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    lastFbo = fbo;
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  function clearFbo(fbo, size) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, size, size);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function runShiftInit(targetDbl, parentTex, size, forceInit, isVel, parentRes, shiftM, shiftDet, prevHalfR, nextHalfR, nextM, nextMDet, simTime, plain = false) {
    gl.useProgram(shiftInitP.prog);
    gl.uniform1i(shiftInitP.u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(shiftInitP.u.uParent, bindTex(parentTex, 1));
    bindDomainUniforms(shiftInitP.u, 2);
    gl.uniform1i(shiftInitP.u.uRes, size);
    gl.uniform1i(shiftInitP.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(shiftInitP.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(shiftInitP.u.uParentRes, parentRes);
    gl.uniform1f(shiftInitP.u.uHalfR, nextHalfR);
    gl.uniform1f(shiftInitP.u.uPrevHalfR, prevHalfR);
    gl.uniformMatrix3fv(shiftInitP.u.uShiftM, false, toColMajor3(shiftM, mat3Scratch));
    gl.uniform1f(shiftInitP.u.uShiftDet, shiftDet);
    gl.uniformMatrix3fv(shiftInitP.u.uMNow, false, toColMajor3(nextM, mat3Scratch));
    gl.uniform1f(shiftInitP.u.uMNowDet, nextMDet);
    if (shiftInitP.u.uCurlScale !== undefined && shiftInitP.u.uCurlScale !== null) {
      gl.uniform1f(shiftInitP.u.uCurlScale, smoothCurlScale());
    }
    if (shiftInitP.u.uParentCrisp !== undefined && shiftInitP.u.uParentCrisp !== null) gl.uniform1f(shiftInitP.u.uParentCrisp, parentCrispNow());
    if (shiftInitP.u.uVelBox !== undefined && shiftInitP.u.uVelBox !== null) {
      const pw = (parentTex && (parentTex.w || parentTex.width || parentTex.size)) || 0;   // (how many cells the parent's flow has across)
      gl.uniform1f(shiftInitP.u.uVelBox, (isVel && !multiscale && ONE_SCALE.velBox > 0 && pw > 0) ? ONE_SCALE.velBox / pw : 0);
    }
    if (shiftInitP.u.uCascadeAmp !== undefined && shiftInitP.u.uCascadeAmp !== null) {
      const vtInit = resolveViscosityTuning({
        velFade: curBaseVelFade,
        curl: curBaseCurl,
        viscosity: curViscosity,
        simRes: SIM_RES,
      });
      gl.uniform1f(shiftInitP.u.uCascadeAmp, (plain || !multiscale) ? 0 : vtInit.cascadeScale);
    }
    gl.uniform1f(shiftInitP.u.uTime, simTime);
    blit(targetDbl.write.fbo, size);
    targetDbl.swap();
  }

  return {
    simRes: SIM_RES,
    dyeRes: DYE_RES,
    pressureIters: PRESSURE_ITERS,
    isReady: () => ready,
    isSplatReady: () => !!(splatVelP && splatDyeP),
    pollReady,
    warmStep,
    setTuning(t = null) {
      if (t == null) {
        curViscosity = 0.5;
        curBaseVelFade = 0.985;
        curBaseCurl = 28.0;
        return;
      }
      if (Number.isFinite(t.viscosity)) curViscosity = Math.max(0, Math.min(1, t.viscosity));
      if (Number.isFinite(t.velFade)) curBaseVelFade = Math.max(0.9, Math.min(1, t.velFade));
      if (Number.isFinite(t.curl)) curBaseCurl = Math.max(0, Math.min(60, t.curl));
      if (typeof t.multiscale === 'boolean') multiscale = t.multiscale;
    },
    isMultiscale: () => multiscale,
    isActive: () => ready && active && valid && (blendAlpha >= 0.002 || targetBlend > 0.001),
    needsStep: () => needsStepAfterShift,
    blendWeight: () => (ready && active && valid ? blendAlpha : 0),
    detailWeight: () => (ready && active && valid ? detailWeightNow() : 0),
    halfR: () => curHalfR,
    childInvC: () => curCinv,
    dyeTex: () => (dye ? dye.read : null),
    lastWrittenFbo: () => lastFbo,
    setPerf(p) { perfHooks = p || null; },
    didTransition() {
      const t = pendingTransition;
      pendingTransition = null;
      return t;
    },

    effectivePpt(Rpx, dpr = 1) {
      if (!ready || !active || !valid || !(curHalfR > 0) || !(Rpx > 0)) return 0;
      return ((2 * curHalfR) / DYE_RES) * Rpx * Math.max(0.5, dpr);
    },

    invalidate() {
      valid = false;
      active = false;
      blendAlpha = 0;
      targetBlend = 0;
      detailTimer = 0;
      stateAge = MIN_DWELL_S;
      curHalfR = 0;
      curM = I3.slice();
      curMDet = 1;
      curCinv = I3.slice();
      domainKey = null;
      lastFbo = null;
      pendingTransition = null;
      needsStepAfterShift = false;
    },

    /**
     * Lays the frame's packets (a jet's push and ink, a well's ink, the pencil's) in the window.
     *   opts.cusps   the domain's cusps while they have a solver of their own: a well's ink far up one of them is
     *                left out, as the disc's grid leaves it out (isPureCuspWell)
     */
    applySplatBatch(queue, opts = null) {
      if (!ready || !active || !valid || !Array.isArray(queue) || queue.length === 0) return false;
      const cusps = opts && Array.isArray(opts.cusps) && opts.cusps.length > 0 ? opts.cusps : null;
      if (!ensureSplatProgs()) return false;
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(vao);

      const mNowCol = toColMajor3(curM, mat3Scratch);
      let didAny = false;
      let copyCount = 0;
      let pktCount = 0;
      let hasPush = false;

      const flushChunk = () => {
        if (pktCount <= 0 || copyCount <= 0) return;
        // (one scale: a push goes to the parent alone, and this window reads the parent's flow at its next step)
        if (hasPush && multiscale) {
          gl.useProgram(splatVelP.prog);
          gl.uniform1i(splatVelP.u.uTarget, vel.read.attach(0));
          bindDomainUniforms(splatVelP.u, 1);
          gl.uniform1i(splatVelP.u.uRes, SIM_RES);
          gl.uniform1f(splatVelP.u.uHalfR, curHalfR);
          gl.uniformMatrix3fv(splatVelP.u.uMNow, false, mNowCol);
          gl.uniform1f(splatVelP.u.uMNowDet, curMDet);
          gl.uniform1i(splatVelP.u.uSplatCount, copyCount);
          gl.uniform3fv(splatVelP.u.uSplatQ, splatQBuf);
          gl.uniform3fv(splatVelP.u.uSplatVR, splatVRBuf);
          blit(vel.write.fbo, SIM_RES);
          vel.swap();
        }
        const useCoarseSplat = DYE_RES > 1024 && ensureHiResSplatHelper();
        const splatRes = useCoarseSplat ? splatTmpFbo.size : DYE_RES;
        gl.useProgram(splatDyeP.prog);
        gl.uniform1i(splatDyeP.u.uTarget, dye.read.attach(0));
        bindDomainUniforms(splatDyeP.u, 1);
        gl.uniform1i(splatDyeP.u.uRes, splatRes);
        gl.uniform1f(splatDyeP.u.uHalfR, curHalfR);
        gl.uniformMatrix3fv(splatDyeP.u.uMNow, false, mNowCol);
        gl.uniform1i(splatDyeP.u.uCopyCount, copyCount);
        gl.uniform1i(splatDyeP.u.uPktCount, pktCount);
        if (splatDyeP.u.uAddOnly !== undefined && splatDyeP.u.uAddOnly !== null) {
          gl.uniform1i(splatDyeP.u.uAddOnly, useCoarseSplat ? 1 : 0);
        }
        gl.uniform4fv(splatDyeP.u.uSplatQR, splatQRBuf);
        gl.uniform4fv(splatDyeP.u.uPktColor, splatColBuf);
        gl.uniform2fv(splatDyeP.u.uPktRange, splatRngBuf);
        if (useCoarseSplat) {
          blit(splatTmpFbo.fbo, splatRes);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(splatBlitP.prog);
          gl.uniform1i(splatBlitP.u.uSrc, splatTmpFbo.attach(0));
          gl.uniform2f(splatBlitP.u.uDstInv, 1 / DYE_RES, 1 / DYE_RES);
          blit(dye.read.fbo, DYE_RES);
          gl.disable(gl.BLEND);
        } else {
          blit(dye.write.fbo, DYE_RES);
          dye.swap();
        }
        didAny = true;
        copyCount = 0;
        pktCount = 0;
        hasPush = false;
      };

      for (let qIdx = 0; qIdx < queue.length; qIdx++) {
        const pkt = queue[qIdx];
        if (!pkt || pkt.kind !== 'H') continue;
        const copies = pkt.copies || [];
        const cnt = Math.min(12, copies.length);
        if (cnt === 0) continue;
        const r = pkt.radius || 0.14;
        const dr = pkt.dyeRadius || r;
        if (cusps && isPureCuspWell(pkt, cusps, cnt, dr)) continue;
        if (pktCount >= 12 || copyCount + cnt > 48) flushChunk();
        const push = !pkt.inkOnly;
        if (push) hasPush = true;
        const col = pkt.color || [0.3, 0.85, 0.8];
        const start = copyCount;
        for (let i = 0; i < cnt; i++) {
          const cp = copies[i];
          const o3 = copyCount * 3;
          const o4 = copyCount * 4;
          splatQBuf[o3] = cp.q[0];
          splatQBuf[o3 + 1] = cp.q[1];
          splatQBuf[o3 + 2] = cp.q[2];
          splatVRBuf[o3] = push ? cp.v[0] : 0;
          splatVRBuf[o3 + 1] = push ? cp.v[1] : 0;
          splatVRBuf[o3 + 2] = r;
          splatQRBuf[o4] = cp.q[0];
          splatQRBuf[o4 + 1] = cp.q[1];
          splatQRBuf[o4 + 2] = cp.q[2];
          splatQRBuf[o4 + 3] = dr;
          copyCount++;
        }
        const p4 = pktCount * 4;
        const p2 = pktCount * 2;
        splatColBuf[p4] = col[0];
        splatColBuf[p4 + 1] = col[1];
        splatColBuf[p4 + 2] = col[2];
        splatColBuf[p4 + 3] = push ? Math.min(0.48, Math.max(-0.4, (pkt.alphaGain || 1) - 1)) : 1.0;
        splatRngBuf[p2] = start;
        splatRngBuf[p2 + 1] = copyCount;
        pktCount++;
      }
      if (pktCount > 0) flushChunk();
      return didAny;
    },

    /**
     * Synchronize the conformal Poincaré-disc child window with the hyperbolic camera.
     * Supports optional child frame transform C (e.g. upper-UHP centering) so M_eff = M * C.
     */
    syncWindow(domain, {
      M = I3,
      C = I3,
      Cinv = null,
      wantHalfR = 0.5,
      zoom = 1,
      parentPpt = 0,
      parentVelTex,
      parentDyeTex,
      parentDyeRes = 512,
      simTime = 0,
      dt = 1 / 60,
      forceFadeOut = false,
    } = {}) {
      if (!flag('fluid.hypZoom') || !domain || domain.kind !== 'H') {
        active = false;
        blendAlpha = 0;
        targetBlend = 0;
        detailTimer = 0;
        stateAge = MIN_DWELL_S;
        needsStepAfterShift = false;
        return false;
      }
      if (!pollReady()) {
        active = false;
        blendAlpha = 0;
        targetBlend = 0;
        detailTimer = 0;
        stateAge = MIN_DWELL_S;
        needsStepAfterShift = false;
        return false;
      }

      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      stateAge = Math.min(10, stateAge + safeDt);
      const rampStep = safeDt > 0 ? 1 - Math.exp(-safeDt / HYP_ZOOM_TAU_S) : 0;

      const sameDomain = valid && domainKey === domain.key;
      const sameFamily = !sameDomain && valid && active && typeof domainKey === 'string' && typeof domain.key === 'string'
        && domainKey.split('|').slice(0, 3).join('|') === domain.key.split('|').slice(0, 3).join('|');
      const wantEnter = !forceFadeOut && (zoom > ENTER_ZOOM || parentPpt > ENTER_PPT);
      const nearBoundary = zoom > 1.04 || parentPpt > 1.22;
      const wantStay = !forceFadeOut && (zoom > EXIT_ZOOM || parentPpt > EXIT_PPT || (stateAge < MIN_DWELL_S && nearBoundary));
      const strongOverride = !forceFadeOut && (zoom >= 1.55 || parentPpt >= 1.85);
      let wantActive;
      if ((sameDomain || sameFamily) && active) {
        if (targetBlend > 0.5) {
          wantActive = wantStay;
        } else {
          wantActive = wantEnter && (stateAge >= MIN_DWELL_S || strongOverride);
        }
      } else {
        wantActive = wantEnter && (domainKey !== domain.key || stateAge >= MIN_DWELL_S || strongOverride);
      }

      if (!wantActive) {
        if (targetBlend > 0.5) stateAge = 0;
        targetBlend = 0;
        if ((sameDomain || sameFamily) && active && blendAlpha > 0.002) {
          blendAlpha = Math.max(0, blendAlpha - blendAlpha * rampStep);
          detailTimer = Math.max(0, detailTimer - safeDt);
          if (blendAlpha <= 0.002) {
            blendAlpha = 0;
            targetBlend = 0;
            detailTimer = 0;
            active = false;
            valid = false;
            stateAge = 0;
            needsStepAfterShift = false;
            return false;
          }
          return true;
        }
        blendAlpha = 0;
        targetBlend = 0;
        detailTimer = 0;
        active = false;
        needsStepAfterShift = false;
        return false;
      }

      const baseM = Array.isArray(M) && M.length === 9 ? M : I3;
      const childC = Array.isArray(C) && C.length === 9 ? C : I3;
      const childCinv = Array.isArray(Cinv) && Cinv.length === 9 ? Cinv.slice() : hypInv(childC);
      const nextM = childC === I3 ? baseM.slice() : hypMul(baseM, childC);
      const nextMDet = hypDet(nextM) < 0 ? -1 : 1;
      const wasActive = (sameDomain || sameFamily) && active;
      const nextHalfR = wantActive
        ? snapHypSpan(wantHalfR, (sameDomain || sameFamily) ? curHalfR : 0)
        : curHalfR;

      const needDomainUpload = domainKey !== domain.key;
      if (needDomainUpload) uploadDomainWalls(domain);

      const preserveFamily = sameDomain || sameFamily;
      const coldInit = !preserveFamily || !(curHalfR > 0);
      const shiftM = coldInit ? I3.slice() : findBestShift(curM, nextM);
      const shiftDet = hypDet(shiftM) < 0 ? -1 : 1;
      const octaveChanged = preserveFamily && Math.abs(nextHalfR - curHalfR) > 1e-6;
      const shiftEps = Math.max(1e-4, 0.5 * curHalfR / Math.max(64, DYE_RES));
      const needReproject = coldInit
        || octaveChanged
        || maxAbsDiff3(shiftM, I3) > shiftEps;

      if (coldInit) {
        blendAlpha = 0;
        detailTimer = 0;
        if (!wasActive || targetBlend <= 0.5) stateAge = 0;
      } else {
        if (!wasActive || targetBlend <= 0.5) stateAge = 0;
        if (sameFamily) {
          detailTimer = Math.min(detailTimer, DETAIL_TAU * 0.40);
        } else if (octaveChanged && nextHalfR > curHalfR) {
          detailTimer = Math.min(detailTimer, DETAIL_TAU * 0.60);
        }
      }
      targetBlend = 1;
      if (wantActive) {
        blendAlpha = blendAlpha + (1 - blendAlpha) * rampStep;
        detailTimer = Math.min(DETAIL_TAU, detailTimer + safeDt);
      }

      const prevHalfR = curHalfR;
      const wasValid = valid;
      domainKey = domain.key;
      curHalfR = nextHalfR;
      curM = nextM;
      curMDet = nextMDet;
      curCinv = childCinv;
      active = true;

      if (!preserveFamily) {
        pendingTransition = { kind: 'init', prevSpan: wasValid ? 2 * prevHalfR : 0, newSpan: 2 * curHalfR, abrupt: false };
      } else if (octaveChanged) {
        pendingTransition = { kind: 'octave', prevSpan: 2 * prevHalfR, newSpan: 2 * curHalfR, abrupt: false };
      }

      if (needReproject && parentVelTex && parentDyeTex) {
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(vao);
        runShiftInit(
          vel, parentVelTex, SIM_RES, coldInit, true, parentDyeRes,
          shiftM, shiftDet, prevHalfR, nextHalfR, nextM, nextMDet, simTime,
        );
        runShiftInit(
          dye, parentDyeTex, DYE_RES, coldInit, false, parentDyeRes,
          shiftM, shiftDet, prevHalfR, nextHalfR, nextM, nextMDet, simTime,
        );
        if (coldInit) {
          clearFbo(pressure.read.fbo, SIM_RES);
          clearFbo(pressure.write.fbo, SIM_RES);
        }
        needsStepAfterShift = true;
      }

      valid = true;
      return true;
    },

    step({
      dt = 1 / 60,
      simTime = 0,
      velFade = 0.985,
      dyeFade = 0.9975,
      curlStrength = 28.0,
      viscosity = undefined,
      parentVelTex,
      parentDyeTex,
      parentDyeRes = 512,
      dyeAdvect = 'maccormack',
      pressureIters = undefined,
    } = {}) {
      if (!ready || !active || !valid || !(curHalfR > 0)) return false;
      needsStepAfterShift = false;
      if (Number.isFinite(viscosity)) curViscosity = Math.max(0, Math.min(1, viscosity));
      curBaseVelFade = velFade;
      curBaseCurl = curlStrength;
      const vt = resolveViscosityTuning({
        velFade,
        curl: curlStrength,
        viscosity: curViscosity,
        simRes: SIM_RES,
      });
      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      if (safeDt > 0) {
        const rampStep = 1 - Math.exp(-safeDt / HYP_ZOOM_TAU_S);
        blendAlpha = Math.max(0, Math.min(1, blendAlpha + (targetBlend - blendAlpha) * rampStep));
        detailTimer = targetBlend > 0.5
          ? Math.min(DETAIL_TAU, detailTimer + safeDt)
          : Math.max(0, detailTimer - safeDt);
        stateAge = Math.min(10, stateAge + safeDt);
      }
      if (targetBlend <= 0 && blendAlpha <= 0.002) {
        blendAlpha = 0;
        active = false;
        valid = false;
        return false;
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(vao);

      const iters = Number.isFinite(pressureIters) && pressureIters >= 1
        ? Math.min(PRESSURE_ITERS, Math.round(pressureIters))
        : PRESSURE_ITERS;
      const invSim = 1 / SIM_RES;
      const invDye = 1 / DYE_RES;
      const velDissip = Math.pow(vt.velFade, dt * 60.0);
      const dyeDissip = Math.pow(dyeFade, dt * 60.0);
      const mNowCol = toColMajor3(curM, mat3Scratch);

      const curlScale = smoothCurlScale();
      const lockFrac = lockFactorNow();
      const velLock = Math.min(0.85, (3.4 + 14.0 * lockFrac) * dt);
      const anchorRate = multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate;
      const dyeLock = Math.min(0.78, ((multiscale ? ANCHOR_LOCK : ONE_SCALE.anchorRate) + 12.0 * lockFrac) * dt);
      const setAnchor = (u) => { if (u.uAnchorRate !== undefined && u.uAnchorRate !== null) gl.uniform1f(u.uAnchorRate, anchorRate); };
      if (!multiscale) {
        // (one scale: the flow here is the parent's, read afresh; nothing of this grid's own is added to it)
        runShiftInit(vel, parentVelTex, SIM_RES, true, true, parentDyeRes, I3, 1, curHalfR, curHalfR, curM, curMDet, simTime, true);
      } else {
      // 1. Conformal hyperbolic curl
      gl.useProgram(curlP.prog);
      gl.uniform1i(curlP.u.uVelocity, vel.read.attach(0));
      gl.uniform2f(curlP.u.uTexelSize, invSim, invSim);
      gl.uniform1f(curlP.u.uHalfR, curHalfR);
      blit(curlFbo.fbo, SIM_RES);

      // 2. Vorticity confinement + unified viscous smoothing + optional cascade + parent anchoring
      const effCurl = vt.curl * curlScale;
      gl.useProgram(vorticityP.prog);
      gl.uniform1i(vorticityP.u.uVelocity, vel.read.attach(0));
      gl.uniform1i(vorticityP.u.uCurl, curlFbo.attach(1));
      gl.uniform1i(vorticityP.u.uDye, dye.read.attach(2));
      gl.uniform1i(vorticityP.u.uParentVel, bindTex(parentVelTex, 3));
      bindDomainUniforms(vorticityP.u, 4);
      gl.uniform2f(vorticityP.u.uTexelSize, invSim, invSim);
      gl.uniform2f(vorticityP.u.uDyeTexelSize, invDye, invDye);
      gl.uniform1f(vorticityP.u.uHalfR, curHalfR);
      gl.uniformMatrix3fv(vorticityP.u.uMNow, false, mNowCol);
      gl.uniform1f(vorticityP.u.uMNowDet, curMDet);
      gl.uniform1f(vorticityP.u.uDt, dt);
      gl.uniform1f(vorticityP.u.uCurlStrength, effCurl);
      gl.uniform1f(vorticityP.u.uCascadeAmp, vt.cascadeScale * curlScale);
      if (vorticityP.u.uVelSmooth !== undefined && vorticityP.u.uVelSmooth !== null) {
        gl.uniform1f(vorticityP.u.uVelSmooth, vt.velSmooth);
      }
      if (vorticityP.u.uVelLock !== undefined && vorticityP.u.uVelLock !== null) {
        gl.uniform1f(vorticityP.u.uVelLock, velLock);
      }
      gl.uniform1f(vorticityP.u.uTime, simTime);
      blit(vel.write.fbo, SIM_RES);
      vel.swap();

      // 3. Conformal divergence & weighted-Jacobi Dirichlet pressure projection
      gl.useProgram(divP.prog);
      gl.uniform1i(divP.u.uVelocity, vel.read.attach(0));
      gl.uniform2f(divP.u.uTexelSize, invSim, invSim);
      gl.uniform1f(divP.u.uHalfR, curHalfR);
      blit(divFbo.fbo, SIM_RES);

      gl.useProgram(pressureP.prog);
      gl.uniform1i(pressureP.u.uDivergence, divFbo.attach(1));
      gl.uniform2f(pressureP.u.uTexelSize, invSim, invSim);
      gl.uniform1i(pressureP.u.uRes, SIM_RES);
      for (let i = 0; i < iters; i++) {
        gl.uniform1i(pressureP.u.uPressure, pressure.read.attach(0));
        gl.uniform1f(pressureP.u.uWarmScale, i === 0 ? 0.8 : 1.0);
        blit(pressure.write.fbo, SIM_RES);
        pressure.swap();
      }

      gl.useProgram(gradSubP.prog);
      gl.uniform1i(gradSubP.u.uPressure, pressure.read.attach(0));
      gl.uniform1i(gradSubP.u.uVelocity, vel.read.attach(1));
      gl.uniform2f(gradSubP.u.uTexelSize, invSim, invSim);
      gl.uniform1f(gradSubP.u.uHalfR, curHalfR);
      blit(vel.write.fbo, SIM_RES);
      vel.swap();

      // 4. Conformal RK2 velocity advection
      gl.useProgram(advectVelP.prog);
      gl.uniform1i(advectVelP.u.uVelocity, vel.read.attach(0));
      gl.uniform2f(advectVelP.u.uTexelSize, invSim, invSim);
      gl.uniform1f(advectVelP.u.uDt, dt);
      gl.uniform1f(advectVelP.u.uHalfR, curHalfR);
      gl.uniform1f(advectVelP.u.uDissip, velDissip);
      blit(vel.write.fbo, SIM_RES);
      vel.swap();
      }

      // 5. High-res conformal dye advection (MacCormack + SIM_RES H-Dirichlet-folded parent anchoring)
      if (parentDyeTex && parentDyeAnchorFbo) {
        gl.useProgram(shiftInitP.prog);
        gl.uniform1i(shiftInitP.u.uSelf, dye.read.attach(0));
        gl.uniform1i(shiftInitP.u.uParent, bindTex(parentDyeTex, 1));
        bindDomainUniforms(shiftInitP.u, 2);
        gl.uniform1i(shiftInitP.u.uRes, anchorRes);
        gl.uniform1i(shiftInitP.u.uForceInit, 1);
        gl.uniform1i(shiftInitP.u.uIsVel, 0);
        gl.uniform1f(shiftInitP.u.uParentRes, parentDyeRes);
        gl.uniform1f(shiftInitP.u.uHalfR, curHalfR);
        gl.uniform1f(shiftInitP.u.uPrevHalfR, curHalfR);
        gl.uniformMatrix3fv(shiftInitP.u.uShiftM, false, IDENTITY_COL3);
        gl.uniform1f(shiftInitP.u.uShiftDet, 1.0);
        gl.uniformMatrix3fv(shiftInitP.u.uMNow, false, mNowCol);
        gl.uniform1f(shiftInitP.u.uMNowDet, curMDet);
        if (shiftInitP.u.uCurlScale !== undefined && shiftInitP.u.uCurlScale !== null) gl.uniform1f(shiftInitP.u.uCurlScale, 0.0);
        if (shiftInitP.u.uCascadeAmp !== undefined && shiftInitP.u.uCascadeAmp !== null) gl.uniform1f(shiftInitP.u.uCascadeAmp, 0.0);
        if (shiftInitP.u.uParentCrisp !== undefined && shiftInitP.u.uParentCrisp !== null) gl.uniform1f(shiftInitP.u.uParentCrisp, parentCrispNow());
        if (shiftInitP.u.uVelBox !== undefined && shiftInitP.u.uVelBox !== null) gl.uniform1f(shiftInitP.u.uVelBox, 0);
        gl.uniform1f(shiftInitP.u.uTime, simTime);
        blit(parentDyeAnchorFbo.fbo, anchorRes);
      }
      const bindAnchorDye = (unit) => (parentDyeAnchorFbo ? parentDyeAnchorFbo.attach(unit) : bindTex(parentDyeTex, unit));
      if (dyeAdvect === 'semilag') {
        gl.useProgram(advectDyeP.prog);
        gl.uniform1i(advectDyeP.u.uVelocity, vel.read.attach(0));
        gl.uniform1i(advectDyeP.u.uDye, dye.read.attach(1));
        gl.uniform1i(advectDyeP.u.uParentDye, bindAnchorDye(2));
        gl.uniform2f(advectDyeP.u.uTexelSize, invDye, invDye);
        gl.uniform1f(advectDyeP.u.uDt, dt);
        gl.uniform1f(advectDyeP.u.uHalfR, curHalfR);
        gl.uniform1f(advectDyeP.u.uDissip, dyeDissip);
        gl.uniform1i(advectDyeP.u.uAnchorParent, 1);
        if (advectDyeP.u.uDyeLock !== undefined && advectDyeP.u.uDyeLock !== null) gl.uniform1f(advectDyeP.u.uDyeLock, dyeLock);
        setAnchor(advectDyeP.u);
        blit(dye.write.fbo, DYE_RES);
        dye.swap();
      } else {
        gl.useProgram(advectDyeP.prog);
        gl.uniform1i(advectDyeP.u.uVelocity, vel.read.attach(0));
        gl.uniform1i(advectDyeP.u.uDye, dye.read.attach(1));
        gl.uniform1i(advectDyeP.u.uParentDye, bindAnchorDye(2));
        gl.uniform2f(advectDyeP.u.uTexelSize, invDye, invDye);
        gl.uniform1f(advectDyeP.u.uDt, dt);
        gl.uniform1f(advectDyeP.u.uHalfR, curHalfR);
        gl.uniform1f(advectDyeP.u.uDissip, 1.0);
        gl.uniform1i(advectDyeP.u.uAnchorParent, 0);
        blit(dyeTmpFbo.fbo, DYE_RES);

        gl.useProgram(macCormackDyeP.prog);
        gl.uniform1i(macCormackDyeP.u.uVelocity, vel.read.attach(0));
        gl.uniform1i(macCormackDyeP.u.uDye, dye.read.attach(1));
        gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
        gl.uniform1i(macCormackDyeP.u.uParentDye, bindAnchorDye(3));
        gl.uniform2f(macCormackDyeP.u.uTexelSize, invDye, invDye);
        gl.uniform1i(macCormackDyeP.u.uRes, DYE_RES);
        gl.uniform1f(macCormackDyeP.u.uDt, dt);
        gl.uniform1f(macCormackDyeP.u.uHalfR, curHalfR);
        gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
        if (macCormackDyeP.u.uDyeLock !== undefined && macCormackDyeP.u.uDyeLock !== null) gl.uniform1f(macCormackDyeP.u.uDyeLock, dyeLock);
        setAnchor(macCormackDyeP.u);
        blit(dye.write.fbo, DYE_RES);
        dye.swap();
      }
      return true;
    },

    dispose() {
      cleanupCorePending();
      if (pendingSplatBatch) {
        for (const item of pendingSplatBatch) {
          gl.deleteShader(item.vs);
          gl.deleteShader(item.fs);
          gl.deleteProgram(item.prog);
        }
        pendingSplatBatch = null;
      }
      for (const p of allPrograms) gl.deleteProgram(p.prog);
      allPrograms = [];
      if (splatVelP) { gl.deleteProgram(splatVelP.prog); splatVelP = null; }
      if (splatDyeP) { gl.deleteProgram(splatDyeP.prog); splatDyeP = null; }
      if (splatBlitP) { gl.deleteProgram(splatBlitP.prog); splatBlitP = null; }
      const fbos = [
        vel && vel.read, vel && vel.write,
        dye && dye.read, dye && dye.write,
        pressure && pressure.read, pressure && pressure.write,
        curlFbo, divFbo, dyeTmpFbo, parentDyeAnchorFbo, splatTmpFbo,
      ];
      for (const f of fbos) {
        if (!f) continue;
        gl.deleteFramebuffer(f.fbo);
        gl.deleteTexture(f.tex);
      }
      if (wallTex) {
        gl.deleteTexture(wallTex);
        wallTex = null;
      }
      vel = dye = pressure = curlFbo = divFbo = dyeTmpFbo = parentDyeAnchorFbo = splatTmpFbo = null;
      if (ownsVao && vao && typeof gl.deleteVertexArray === 'function') gl.deleteVertexArray(vao);
      ready = false;
      valid = false;
      active = false;
      blendAlpha = 0;
      lastFbo = null;
    },
  };
}
