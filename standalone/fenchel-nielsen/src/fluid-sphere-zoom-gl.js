// fluid-sphere-zoom-gl.js — Camera-tracked conformal stereographic tangent-plane nested
// fine-scale Navier-Stokes child solver for zoomed spherical orbifolds (*532, 532, *432, etc.).
//
// Design:
//   - Stereographic tangent-plane square grid w in [-halfR, +halfR]^2 centered at camera lookDir L
//     in orthonormal world basis B = [e1, e2, L], so p_world = B * stereoToS2(w).
//   - Conformal metric factor lambda_S(w) = 2 / (1 + |w|^2) across curl, vorticity confinement,
//     divergence/pressure, RK2 advection, and MacCormack dye advection.
//   - O(1) spherical symmetry folding via a 128x128 octahedral fold LUT baked once per domain from
//     domain.group (up to 128 group matrices packed in a 128x4 RGBA32F data texture).
//   - Seeds cleanly from sphereGL's cubemap dye texture (samplerCube) when available, supports
//     direct spherical brush/jet splatting, progressive staggered warmup, C2 quintic detailWeight
//     (0.45 s) + low-k velLock/dyeLock, and seamless C2 radial compositing onto globe/stereo/peirce.

import { defineFlag, flag } from './flags.js';
import { OCT_GLSL } from './fluid-shaders-sim.js';
import { SHADE_FLUID_GLSL, SAMPLE_CLAMPED_GLSL } from './fluid-shaders-display.js';
import { sphereChartGeom, PEIRCE_GLSL, PEIRCE_TILE, PEIRCE_PERIOD } from './sphere-chart.js';
import { toColMajor3, det3, maxAbsDiff3 } from './gl-math.js';
import { resolveViscosityTuning, ONE_SCALE } from './fluid-quality.js';

export const SPHERE_ZOOM_FLAG = defineFlag('fluid.sphereZoom', true, {
  desc: 'Conformal stereographic tangent-plane nested fine-scale Navier-Stokes solver for zoomed spherical orbifolds',
});

export const SPHERE_ZOOM_TAU_S = 0.26;
export const MAX_SPHERE_ZOOM_GROUP = 128;
const FOLD_LUT_RES = 128;
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  vec2 p = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const SPHERE_COMMON_GLSL = `
vec3 stereoToS2(vec2 w) {
  float r2 = dot(w, w);
  float s = 1.0 / (1.0 + r2);
  return vec3(2.0 * w.x * s, 2.0 * w.y * s, (1.0 - r2) * s);
}
vec2 s2ToStereo(vec3 q) {
  float k = 1.0 / max(1e-4, 1.0 + q.z);
  return q.xy * k;
}
vec3 sE1Vec(vec2 w) {
  float s = 1.0 / (1.0 + dot(w, w));
  return vec3((1.0 - w.x * w.x + w.y * w.y) * s, (-2.0 * w.x * w.y) * s, (-2.0 * w.x) * s);
}
vec3 sE2Vec(vec2 w) {
  float s = 1.0 / (1.0 + dot(w, w));
  return vec3((-2.0 * w.x * w.y) * s, (1.0 + w.x * w.x - w.y * w.y) * s, (-2.0 * w.y) * s);
}
vec2 uvToW(vec2 uv, float halfR) {
  return (uv * 2.0 - 1.0) * halfR;
}
float lamSW(vec2 w) {
  return 2.0 / (1.0 + dot(w, w));
}
float lamSUv(vec2 uv, float halfR) {
  return lamSW(uvToW(uv, halfR));
}
vec2 pullBackSphereVel(mat3 Bnow, mat3 Bprev, vec2 wNow, vec2 wPrev, vec2 vPrev) {
  vec3 e1Now = Bnow * sE1Vec(wNow);
  vec3 e1Prev = Bprev * sE1Vec(wPrev);
  vec3 e2Prev = Bprev * sE2Vec(wPrev);
  float c0 = dot(e1Now, e1Prev);
  float s0 = dot(e1Now, e2Prev);
  float cl = length(vec2(c0, s0));
  vec2 cs = cl > 1e-6 ? vec2(c0, s0) / cl : vec2(1.0, 0.0);
  return vec2(cs.x * vPrev.x + cs.y * vPrev.y, -cs.y * vPrev.x + cs.x * vPrev.y);
}
`;

const SAMPLE_CRISP_S_GLSL = `
vec4 sampleDyeCrispS(sampler2D tex, vec2 uv, float res) {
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
  c = clamp(c + 0.45 * (t2 - nbAvg), nbMin, nbMax);
  return clamp(c, vec4(0.0), vec4(1.0));
}
`;

const SPHERE_ZOOM_BAKE_FOLD_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uGroupTex;
uniform int uGroupCount;
uniform int uRes;
uniform vec3 uAnchorP0;
out vec4 o;
` + OCT_GLSL + `
void main() {
  vec2 uv = (vec2(gl_FragCoord.xy)) / float(uRes);
  vec3 p = octDecode(uv);
  if (uGroupCount <= 1) {
    o = vec4(uv, 1.0, 1.0);
    return;
  }
  float bestD = -1e9;
  float secondD = -1e9;
  vec3 bestP = p;
  float bestDet = 1.0;
  for (int i = 0; i < 128; i++) {
    if (i >= uGroupCount) break;
    vec4 r0 = texelFetch(uGroupTex, ivec2(i, 0), 0);
    vec4 r1 = texelFetch(uGroupTex, ivec2(i, 1), 0);
    vec4 r2 = texelFetch(uGroupTex, ivec2(i, 2), 0);
    vec3 gp = vec3(dot(r0.xyz, p), dot(r1.xyz, p), dot(r2.xyz, p));
    float dp = dot(gp, uAnchorP0);
    if (dp > bestD) {
      secondD = bestD;
      bestD = dp;
      bestP = gp;
      bestDet = r0.w;
    } else if (dp > secondD) {
      secondD = dp;
    }
  }
  vec2 domUv = octEncode(normalize(bestP));
  float gap = max(0.0, bestD - secondD);
  o = vec4(domUv, bestDet, clamp(gap * 12.0, 0.0, 1.0));
}`;

const SPHERE_SYM_CURL_GLSL = `
vec2 szHash2(vec2 p) {
  vec2 q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(q) * 43758.5453123) * 2.0 - 1.0;
}
float szGradNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(szHash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float b = dot(szHash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(szHash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(szHash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float szStreamRaw(vec2 q, float t) {
  vec2 p1 = q + vec2(0.14 * t, -0.09 * t);
  vec2 p2 = q * 2.03 + vec2(-0.22 * t, 0.17 * t) + vec2(7.3, -4.1);
  vec2 p3 = q * 4.07 + vec2(0.31 * t, 0.25 * t) + vec2(-11.7, 9.2);
  return szGradNoise(p1) + 0.50 * szGradNoise(p2) + 0.25 * szGradNoise(p3);
}
float sSymPsi(vec2 w, float freq, float t, mat3 Bnow, sampler2D foldOctTex, int useFold) {
  vec3 pWorld = normalize(Bnow * stereoToS2(w));
  if (useFold == 0) {
    return szStreamRaw(octEncode(pWorld) * freq, t);
  }
  vec4 f = textureLod(foldOctTex, octEncode(pWorld), 0.0);
  float detSign = f.z < 0.0 ? -1.0 : 1.0;
  float seamFade = smoothstep(0.0, 0.18, f.w);
  return detSign * seamFade * szStreamRaw(f.xy * freq, t);
}
vec2 sSymCurlNoise(vec2 w, float freq, float t, float epsW, mat3 Bnow, sampler2D foldOctTex, int useFold) {
  float pL = sSymPsi(w - vec2(epsW, 0.0), freq, t, Bnow, foldOctTex, useFold);
  float pR = sSymPsi(w + vec2(epsW, 0.0), freq, t, Bnow, foldOctTex, useFold);
  float pB = sSymPsi(w - vec2(0.0, epsW), freq, t, Bnow, foldOctTex, useFold);
  float pT = sSymPsi(w + vec2(0.0, epsW), freq, t, Bnow, foldOctTex, useFold);
  float lam = lamSW(w);
  return vec2(pT - pB, -(pR - pL)) / max(1e-5, 2.0 * epsW * lam * freq);
}
`;

const SPHERE_ZOOM_SHIFT_INIT_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSelf;
uniform samplerCube uParentDye;
uniform samplerCube uParentVel;
uniform sampler2D uFoldOctTex;
uniform int uHasParentDye;
uniform int uHasParentVel;
uniform int uUseFold;
uniform int uRes;
uniform int uForceInit;
uniform int uIsVel;
uniform float uHalfR;
uniform float uPrevHalfR;
uniform mat3 uBNow;
uniform mat3 uBPrev;
uniform float uCurlScale;
uniform float uCascadeAmp;
uniform float uVelBox;
uniform float uTime;
out vec4 o;
` + OCT_GLSL + SPHERE_COMMON_GLSL + SAMPLE_CRISP_S_GLSL + SPHERE_SYM_CURL_GLSL + `
void main() {
  ivec2 dst = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(dst) + 0.5) / float(uRes);
  vec2 w = uvToW(uv, uHalfR);
  vec3 pWorld = normalize(uBNow * stereoToS2(w));

  if (uForceInit == 0 && uPrevHalfR > 0.005) {
    vec3 qPrev = transpose(uBPrev) * pWorld;
    if (qPrev.z > -0.5) {
      vec2 wPrev = s2ToStereo(qPrev);
      vec2 prevUv = wPrev / (2.0 * uPrevHalfR) + 0.5;
      float margin = 1.5 / float(max(1, uRes));
      if (prevUv.x > margin && prevUv.x < 1.0 - margin && prevUv.y > margin && prevUv.y < 1.0 - margin) {
        if (uIsVel == 0) {
          o = sampleDyeCrispS(uSelf, prevUv, float(uRes));
          return;
        }
        vec2 vPrev = textureLod(uSelf, prevUv, 0.0).xy;
        vec2 vNow = pullBackSphereVel(uBNow, uBPrev, w, wPrev, vPrev);
        float sp = length(vNow);
        if (!(sp >= 0.0)) vNow = vec2(0.0);
        else if (sp > 28.0) vNow *= 28.0 / sp;
        o = vec4(vNow, 0.0, 1.0);
        return;
      }
    }
  }

  if (uIsVel != 0) {
    vec2 v = vec2(0.0);
    if (uHasParentVel != 0) {
      float h = 1e-3;
      vec3 pX = normalize(uBNow * stereoToS2(w + vec2(h, 0.0)));
      vec3 pY = normalize(uBNow * stereoToS2(w + vec2(0.0, h)));
      vec3 eX = normalize(pX - pWorld * dot(pX, pWorld));
      vec3 eY = normalize(pY - pWorld * dot(pY, pWorld));
      vec3 v3 = textureLod(uParentVel, pWorld, 0.0).xyz;
      if (uVelBox > 0.0) {
        // (one scale: the parent's flow, read as the mean over one of its own cells, so that the cells' edges do not
        // show in ink that is so much finer than they are)
        v3 = vec3(0.0);
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            v3 += textureLod(uParentVel, normalize(pWorld + (float(i) * eX + float(j) * eY) * (uVelBox / 3.0)), 0.0).xyz;
          }
        }
        v3 /= 9.0;
      }
      v = vec2(dot(v3, eX), dot(v3, eY));
    }
    if (uCascadeAmp > 0.0) {
      float freq = clamp(6.0 / max(0.02, uHalfR), 6.0, 180.0);
      float epsW = 0.004 * uHalfR;
      vec2 cn = sSymCurlNoise(w, freq, uTime, epsW, uBNow, uFoldOctTex, uUseFold);
      v += cn * (0.45 * clamp(uCascadeAmp, 0.0, 1.5));
    }
    float sp = length(v);
    if (!(sp >= 0.0)) v = vec2(0.0);
    else if (sp > 28.0) v *= 28.0 / sp;
    o = vec4(v, 0.0, 1.0);
    return;
  }

  if (uHasParentDye != 0) {
    o = clamp(textureLod(uParentDye, pWorld, 0.0), vec4(0.0), vec4(1.0));
  } else {
    o = vec4(0.0);
  }
}`;

const SPHERE_ZOOM_CURL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uHalfR;
out vec4 o;
` + SPHERE_COMMON_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float h = uTexelSize.x;
  vec2 uvLo = vec2(0.5 * h);
  vec2 uvHi = vec2(1.0 - 0.5 * h);
  float vL = texture(uVelocity, uv - vec2(h, 0.0)).y;
  float vR = texture(uVelocity, uv + vec2(h, 0.0)).y;
  float vB = texture(uVelocity, uv - vec2(0.0, h)).x;
  float vT = texture(uVelocity, uv + vec2(0.0, h)).x;
  float lL = lamSUv(clamp(uv - vec2(h, 0.0), uvLo, uvHi), uHalfR);
  float lR = lamSUv(clamp(uv + vec2(h, 0.0), uvLo, uvHi), uHalfR);
  float lB = lamSUv(clamp(uv - vec2(0.0, h), uvLo, uvHi), uHalfR);
  float lT = lamSUv(clamp(uv + vec2(0.0, h), uvLo, uvHi), uHalfR);
  float lC = lamSUv(uv, uHalfR);
  float curl = 0.5 * ((lR * vR - lL * vL) - (lT * vT - lB * vB)) / (lC * lC);
  o = vec4(curl, 0.0, 0.0, 1.0);
}`;

const SPHERE_ZOOM_VORTICITY_CASCADE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform sampler2D uDye;
uniform sampler2D uFoldOctTex;
uniform int uUseFold;
uniform vec2 uTexelSize;
uniform vec2 uDyeTexelSize;
uniform float uHalfR;
uniform mat3 uBNow;
uniform float uDt;
uniform float uCurlStrength;
uniform float uCascadeAmp;
uniform float uVelSmooth;
uniform float uVelLock;
uniform float uTime;
out vec4 o;
` + OCT_GLSL + SPHERE_COMMON_GLSL + SPHERE_SYM_CURL_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 w = uvToW(uv, uHalfR);
  vec2 vel = texture(uVelocity, uv).xy;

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

  vec2 vL = texture(uVelocity, uv - vec2(uTexelSize.x, 0.0)).xy;
  vec2 vR = texture(uVelocity, uv + vec2(uTexelSize.x, 0.0)).xy;
  vec2 vB = texture(uVelocity, uv - vec2(0.0, uTexelSize.y)).xy;
  vec2 vT = texture(uVelocity, uv + vec2(0.0, uTexelSize.y)).xy;
  float shear = 0.5 * (length(vR - vL) + length(vT - vB));

  vec4 dC = texture(uDye, uv);
  vec4 dL = texture(uDye, uv - vec2(uDyeTexelSize.x * 2.0, 0.0));
  vec4 dR = texture(uDye, uv + vec2(uDyeTexelSize.x * 2.0, 0.0));
  vec4 dB = texture(uDye, uv - vec2(0.0, uDyeTexelSize.y * 2.0));
  vec4 dT = texture(uDye, uv + vec2(0.0, uDyeTexelSize.y * 2.0));
  float dyeGrad = 0.5 * (length(dR.rgb - dL.rgb) + length(dT.rgb - dB.rgb) + abs(dR.a - dL.a) + abs(dT.a - dB.a));

  float flowRef = max(length(vel), 0.35 * smoothstep(0.04, 0.25, dC.a));
  float inkMask = smoothstep(0.03, 0.16, dC.a);
  float activity = max(
    smoothstep(0.012, 0.22, shear * 1.4 + dyeGrad * 1.3),
    0.45 * inkMask * smoothstep(0.08, 0.85, flowRef)
  );
  vec2 cascadeDelta = vec2(0.0);
  if (activity > 0.005 && uCascadeAmp > 0.0 && flowRef > 0.04) {
    float freq = clamp(6.0 / max(0.02, uHalfR), 6.0, 180.0);
    float epsW = 0.004 * uHalfR;
    vec2 cn = sSymCurlNoise(w, freq, uTime, epsW, uBNow, uFoldOctTex, uUseFold);
    float amp = uCascadeAmp * clamp(flowRef, 0.35, 3.2);
    cascadeDelta = cn * (activity * amp * uDt);
    float cl = length(cascadeDelta);
    if (cl > maxStep) cascadeDelta *= maxStep / cl;
  }

  vel += confDelta + cascadeDelta;
  if (uVelSmooth > 1e-4) {
    vec2 vAvg = 0.25 * (vL + vR + vB + vT);
    vel = mix(vel, vAvg, clamp(uVelSmooth, 0.0, 0.25));
  }
  if (uVelLock > 0.001) {
    vec2 r = 4.0 * uTexelSize;
    vec2 velSmooth = 0.2 * (
      vel +
      texture(uVelocity, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)).xy +
      texture(uVelocity, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)).xy +
      texture(uVelocity, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)).xy +
      texture(uVelocity, clamp(uv - vec2(0.0, r.y), 0.0, 1.0)).xy
    );
    vel = mix(vel, velSmooth, clamp(uVelLock, 0.0, 0.65));
  }

  float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float wEdge = 1.0 - smoothstep(0.0, 0.08, edgeDist);
  vel *= (1.0 - 0.45 * wEdge);

  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const SPHERE_ZOOM_DIV_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uHalfR;
out vec4 o;
` + SPHERE_COMMON_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float h = uTexelSize.x;
  vec2 uvLo = vec2(0.5 * h);
  vec2 uvHi = vec2(1.0 - 0.5 * h);
  float vL = texture(uVelocity, uv - vec2(h, 0.0)).x;
  float vR = texture(uVelocity, uv + vec2(h, 0.0)).x;
  float vB = texture(uVelocity, uv - vec2(0.0, h)).y;
  float vT = texture(uVelocity, uv + vec2(0.0, h)).y;
  float lL = lamSUv(clamp(uv - vec2(h, 0.0), uvLo, uvHi), uHalfR);
  float lR = lamSUv(clamp(uv + vec2(h, 0.0), uvLo, uvHi), uHalfR);
  float lB = lamSUv(clamp(uv - vec2(0.0, h), uvLo, uvHi), uHalfR);
  float lT = lamSUv(clamp(uv + vec2(0.0, h), uvLo, uvHi), uHalfR);
  o = vec4(0.5 * ((lR * vR - lL * vL) + (lT * vT - lB * vB)), 0.0, 0.0, 1.0);
}`;

const SPHERE_ZOOM_PRESSURE_FS = `#version 300 es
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

const SPHERE_ZOOM_GRAD_SUB_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uHalfR;
out vec4 o;
` + SPHERE_COMMON_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  float pL = texture(uPressure, uv - vec2(uTexelSize.x, 0.0)).x;
  float pR = texture(uPressure, uv + vec2(uTexelSize.x, 0.0)).x;
  float pB = texture(uPressure, uv - vec2(0.0, uTexelSize.y)).x;
  float pT = texture(uPressure, uv + vec2(0.0, uTexelSize.y)).x;
  vec2 grad = 0.5 * vec2(pR - pL, pT - pB);
  float lC = lamSUv(uv, uHalfR);
  vec2 vel = texture(uVelocity, uv).xy - grad / lC;
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const SPHERE_ZOOM_ADVECT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform float uDt;
uniform float uHalfR;
uniform float uDissip;
out vec4 o;
` + SPHERE_COMMON_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 uvLo = 0.5 * uTexelSize;
  vec2 uvHi = vec2(1.0) - 0.5 * uTexelSize;
  float inv2R = 0.5 / max(1e-4, uHalfR);
  float l0 = lamSUv(uv, uHalfR);
  vec2 v0 = texture(uVelocity, uv).xy;
  vec2 uvMid = clamp(uv - (0.5 * uDt * inv2R / l0) * v0, uvLo, uvHi);
  float lMid = lamSUv(uvMid, uHalfR);
  vec2 vMid = texture(uVelocity, uvMid).xy;
  vec2 uvPrev = clamp(uv - (uDt * inv2R / lMid) * vMid, uvLo, uvHi);
  vec2 vel = uDissip * texture(uVelocity, uvPrev).xy;
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const SPHERE_ZOOM_ADVECT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform samplerCube uParentDye;
uniform int uHasParentDye;
uniform vec2 uTexelSize;
uniform float uDt;
uniform float uHalfR;
uniform float uDissip;
uniform mat3 uBNow;
uniform int uAnchorParent;
uniform float uDyeLock;
uniform float uAnchorRate;
out vec4 o;
` + SPHERE_COMMON_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 uvLo = 0.5 * uTexelSize;
  vec2 uvHi = vec2(1.0) - 0.5 * uTexelSize;
  float inv2R = 0.5 / max(1e-4, uHalfR);
  float l0 = lamSUv(uv, uHalfR);
  vec2 v0 = texture(uVelocity, uv).xy;
  vec2 uvMid = clamp(uv - (0.5 * uDt * inv2R / l0) * v0, uvLo, uvHi);
  float lMid = lamSUv(uvMid, uHalfR);
  vec2 vMid = texture(uVelocity, uvMid).xy;
  vec2 uvPrev = clamp(uv - (uDt * inv2R / lMid) * vMid, uvLo, uvHi);
  vec4 cur = clamp(uDissip * texture(uDye, uvPrev), vec4(0.0), vec4(1.0));
  if (uAnchorParent != 0 && uHasParentDye != 0) {
    vec2 w = uvToW(uv, uHalfR);
    vec3 pWorld = normalize(uBNow * stereoToS2(w));
    vec4 parentCol = clamp(textureLod(uParentDye, pWorld, 0.0), vec4(0.0), vec4(1.0));
    vec2 r = 6.0 * uTexelSize;
    vec4 dyeSmooth = 0.2 * (
      cur +
      texture(uDye, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)) +
      texture(uDye, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)) +
      texture(uDye, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)) +
      texture(uDye, clamp(uv - vec2(0.0, r.y), 0.0, 1.0))
    );
    cur = clamp(cur + (parentCol - dyeSmooth) * clamp(max(uAnchorRate * uDt, uDyeLock), 0.0, 0.78), vec4(0.0), vec4(1.0));
    float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    float wEdge = 1.0 - smoothstep(0.0, 0.07, edgeDist);
    cur = mix(cur, parentCol, wEdge * 0.55);
  }
  o = cur;
}`;

const SPHERE_ZOOM_MACCORMACK_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uDyeHat;
uniform samplerCube uParentDye;
uniform int uHasParentDye;
uniform vec2 uTexelSize;
uniform int uRes;
uniform float uDt;
uniform float uHalfR;
uniform float uDissip;
uniform mat3 uBNow;
uniform float uDyeLock;
uniform float uAnchorRate;
out vec4 o;
` + SPHERE_COMMON_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) * uTexelSize;
  vec2 uvLo = 0.5 * uTexelSize;
  vec2 uvHi = vec2(1.0) - 0.5 * uTexelSize;
  float inv2R = 0.5 / max(1e-4, uHalfR);

  float l0 = lamSUv(uv, uHalfR);
  vec2 v0 = texture(uVelocity, uv).xy;

  vec2 uvMidB = clamp(uv - (0.5 * uDt * inv2R / l0) * v0, uvLo, uvHi);
  float lMidB = lamSUv(uvMidB, uHalfR);
  vec2 vMidB = texture(uVelocity, uvMidB).xy;
  vec2 uvBack = clamp(uv - (uDt * inv2R / lMidB) * vMidB, uvLo, uvHi);

  vec2 uvMidF = clamp(uv + (0.5 * uDt * inv2R / l0) * v0, uvLo, uvHi);
  float lMidF = lamSUv(uvMidF, uHalfR);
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

  if (uHasParentDye != 0) {
    vec2 w = uvToW(uv, uHalfR);
    vec3 pWorld = normalize(uBNow * stereoToS2(w));
    vec4 parentCol = clamp(textureLod(uParentDye, pWorld, 0.0), vec4(0.0), vec4(1.0));
    vec2 r = 6.0 * uTexelSize;
    vec4 dyeSmooth = 0.2 * (
      cur +
      texture(uDyeHat, clamp(uv + vec2(r.x, 0.0), 0.0, 1.0)) +
      texture(uDyeHat, clamp(uv - vec2(r.x, 0.0), 0.0, 1.0)) +
      texture(uDyeHat, clamp(uv + vec2(0.0, r.y), 0.0, 1.0)) +
      texture(uDyeHat, clamp(uv - vec2(0.0, r.y), 0.0, 1.0))
    );
    cur = clamp(cur + (parentCol - dyeSmooth) * clamp(max(uAnchorRate * uDt, uDyeLock), 0.0, 0.78), vec4(0.0), vec4(1.0));
    float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    float wEdge = 1.0 - smoothstep(0.0, 0.07, edgeDist);
    cur = mix(cur, parentCol, wEdge * 0.55);
  }
  o = cur;
}`;

const SPHERE_ZOOM_COMPOSITE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uChildDye;
uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uPeircePan;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
uniform mat3 uBInv;
uniform float uHalfR;
uniform float uBlendWeight;
uniform float uDark;
uniform float uChildDyeRes;
uniform int uFilter;
uniform float uSimTime;
out vec4 o;
` + PEIRCE_GLSL + SHADE_FLUID_GLSL + SAMPLE_CLAMPED_GLSL + `
void main() {
  if (uBlendWeight <= 0.002 || uHalfR <= 0.0) discard;
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float rimCov = 1.0;
  float rimSoft = 1.0;
  float globeShade = 1.0;
  float specMask = 1.0;
  vec3 pScreen;
  if (uSphereChart == 0) {
    float distRim = length(pos - uCenter) - uRpx;
    rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002) discard;
    rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
    specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
    vec2 uvDisk = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(uvDisk, uvDisk);
    if (r2 >= 1.0) {
      uvDisk *= inversesqrt(r2) * 0.9999;
      r2 = dot(uvDisk, uvDisk);
    }
    pScreen = vec3(uvDisk, sqrt(max(0.0, 1.0 - r2)));
    globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
  } else if (uSphereChart == 1) {
    vec2 uv = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    float r2 = dot(uv, uv);
    pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
  } else {
    vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    pScreen = peirceToS2(baseZ - uPeircePan);
  }
  vec3 pWorld = normalize(uPicToDom * pScreen);
  vec3 qLocal = uBInv * pWorld;
  if (qLocal.z <= -0.5) discard;
  vec2 w = qLocal.xy / max(1e-4, 1.0 + qLocal.z);
  vec2 cUv = w / (2.0 * uHalfR) + 0.5;
  float edgeMin = min(min(cUv.x, 1.0 - cUv.x), min(cUv.y, 1.0 - cUv.y));
  if (edgeMin <= 0.004) discard;
  float t = clamp((edgeMin - 0.004) / 0.085, 0.0, 1.0);
  float edge = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  float mag = uFilter == 0 ? viewMagFromUv(cUv, uChildDyeRes) : 0.0;
  float ppt = uFilter == 0 ? viewPptFromUv(cUv, uChildDyeRes) : 0.0;
  vec4 childCol = sampleDyeClamped(uChildDye, cUv, uChildDyeRes, uFilter, mag, ppt, uSimTime);
  vec4 shaded = shadeFluid(childCol, uDark, rimCov, rimSoft, globeShade, specMask, mag);
  float wBlend = edge * uBlendWeight;
  o = shaded * wBlend;
}`;

export const SPHERE_ZOOM_SHADERS = Object.freeze({
  QUAD_VS,
  SPHERE_ZOOM_BAKE_FOLD_FS,
  SPHERE_ZOOM_SHIFT_INIT_FS,
  SPHERE_ZOOM_CURL_FS,
  SPHERE_ZOOM_VORTICITY_CASCADE_FS,
  SPHERE_ZOOM_DIV_FS,
  SPHERE_ZOOM_PRESSURE_FS,
  SPHERE_ZOOM_GRAD_SUB_FS,
  SPHERE_ZOOM_ADVECT_VEL_FS,
  SPHERE_ZOOM_ADVECT_DYE_FS,
  SPHERE_ZOOM_MACCORMACK_DYE_FS,
  SPHERE_ZOOM_COMPOSITE_FS,
});

const SPHERE_ZOOM_SPLAT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTarget;
uniform int uRes;
uniform float uHalfR;
uniform mat3 uBNow;
uniform int uSplatCount;
uniform vec4 uSplatPR[24];
uniform vec3 uSplatV3[24];
out vec4 o;
` + SPHERE_COMMON_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / float(uRes);
  vec2 w = uvToW(uv, uHalfR);
  vec3 pWorld = normalize(uBNow * stereoToS2(w));
  vec3 e1w = normalize(uBNow * sE1Vec(w));
  vec3 e2w = normalize(uBNow * sE2Vec(w));
  vec2 vel = texelFetch(uTarget, ij, 0).xy;
  float minR = 1.15 * (2.0 * uHalfR / float(uRes)) * lamSW(w);
  for (int i = 0; i < 24; i++) {
    if (i >= uSplatCount) break;
    vec4 pr = uSplatPR[i];
    float rEff = max(pr.w, minR);
    vec3 d = pWorld - pr.xyz;
    float arg = dot(d, d) / max(1e-6, rEff * rEff);
    if (arg < 14.0) {
      float wt = exp(-arg);
      vec3 vk = uSplatV3[i];
      vel += wt * vec2(dot(vk, e1w), dot(vk, e2w));
    }
  }
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const SPHERE_ZOOM_SPLAT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTarget;
uniform int uRes;
uniform float uHalfR;
uniform mat3 uBNow;
uniform int uCopyCount;
uniform int uPktCount;
uniform vec4 uSplatPR[24];
uniform vec4 uPktColor[8];
uniform vec2 uPktRange[8];
out vec4 o;
` + SPHERE_COMMON_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / float(uRes);
  vec2 w = uvToW(uv, uHalfR);
  vec3 pWorld = normalize(uBNow * stereoToS2(w));
  vec4 cur = texelFetch(uTarget, ij, 0);
  float minR = 0.85 * (2.0 * uHalfR / float(uRes)) * lamSW(w);
  for (int p = 0; p < 8; p++) {
    if (p >= uPktCount) break;
    vec2 rng = uPktRange[p];
    int i0 = int(rng.x + 0.5);
    int i1 = int(rng.y + 0.5);
    vec4 colH = uPktColor[p];
    float isHard = colH.w >= 0.5 ? 1.0 : 0.0;
    float alphaGain = colH.w >= 0.5 ? 1.0 : max(0.5, 1.0 + colH.w);
    float wSum = 0.0;
    for (int i = 0; i < 24; i++) {
      if (i < i0 || i >= i1 || i >= uCopyCount) continue;
      vec4 pr = uSplatPR[i];
      float rEff = max(pr.w, minR);
      vec3 d = pWorld - pr.xyz;
      float arg = dot(d, d) / max(1e-6, rEff * rEff);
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
      vec3 boostedCol = mix(colH.rgb, max(colH.rgb, vec3(0.99)), smoothstep(0.06, 0.36, wSum) * clamp(0.35 * max(0.0, alphaGain - 1.0), 0.0, 0.14));
      vec3 srcRgb = clamp(boostedCol, 0.0, 1.0) * alpha;
      cur.rgb = clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0);
      cur.a = clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0);
    }
  }
  o = cur;
}`;

export const SPHERE_ZOOM_SPLAT_SHADERS = Object.freeze({
  SPHERE_ZOOM_SPLAT_VEL_FS,
  SPHERE_ZOOM_SPLAT_DYE_FS,
});

export function stereoToS2(w) {
  const r2 = w[0] * w[0] + w[1] * w[1];
  const s = 1 / (1 + r2);
  return [2 * w[0] * s, 2 * w[1] * s, (1 - r2) * s];
}

export function s2ToStereo(q) {
  const k = 1 / Math.max(1e-4, 1 + q[2]);
  return [q[0] * k, q[1] * k];
}

export function snapSphereSpan(wantHalfR, prevHalfR = 0) {
  const MIN_HALF = 0.011;
  const MAX_HALF = 0.92;
  const safeWant = Math.max(MIN_HALF, Math.min(MAX_HALF, Number.isFinite(wantHalfR) ? wantHalfR : 0.4));
  if (Number.isFinite(prevHalfR) && prevHalfR > 0.01 && prevHalfR <= MAX_HALF) {
    if (safeWant <= prevHalfR * 1.12 && safeWant >= prevHalfR * 0.56) {
      return prevHalfR;
    }
    if (prevHalfR >= MAX_HALF - 1e-6 && safeWant >= MAX_HALF * 0.56) {
      return MAX_HALF;
    }
  }
  const step = Math.ceil(3 * Math.log2(safeWant));
  const snapped = Math.pow(2, step / 3);
  return Math.max(MIN_HALF, Math.min(MAX_HALF, snapped));
}

function transpose3(M) {
  return [
    M[0], M[3], M[6],
    M[1], M[4], M[7],
    M[2], M[5], M[8],
  ];
}

/**
 * Create the lazily-allocated conformal stereographic tangent-plane nested spherical zoom solver.
 */
export function createFluidSphereZoomGL(
  gl,
  { velFmt, dyeFmt, scalarFmt, lutFmt = null, isPhone = false, dyeRes = null, emptyVao = null, perf = null, staggered = false } = {},
) {
  const SIM_RES = isPhone ? 128 : 192;
  const DYE_RES = Number.isFinite(dyeRes) && dyeRes >= 256 ? Math.round(dyeRes) : (isPhone ? 512 : 1024);
  const PRESSURE_ITERS = isPhone ? 8 : 10;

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

  function createDummyCube() {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (gl.TEXTURE_WRAP_R !== undefined) gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    const px = new Uint8Array([0, 0, 0, 0]);
    for (let f = 0; f < 6; f++) {
      gl.texImage2D((gl.TEXTURE_CUBE_MAP_POSITIVE_X || 0x8515) + f, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    return tex;
  }

  function bindCubeTex(texOrObj, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const raw = texOrObj && texOrObj.tex !== undefined ? texOrObj.tex : texOrObj;
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, raw || dummyCubeTex);
    return unit;
  }

  const CORE_FS_LIST = [
    SPHERE_ZOOM_BAKE_FOLD_FS,
    SPHERE_ZOOM_SHIFT_INIT_FS,
    SPHERE_ZOOM_CURL_FS,
    SPHERE_ZOOM_VORTICITY_CASCADE_FS,
    SPHERE_ZOOM_DIV_FS,
    SPHERE_ZOOM_PRESSURE_FS,
    SPHERE_ZOOM_GRAD_SUB_FS,
    SPHERE_ZOOM_ADVECT_VEL_FS,
    SPHERE_ZOOM_ADVECT_DYE_FS,
    SPHERE_ZOOM_MACCORMACK_DYE_FS,
    SPHERE_ZOOM_COMPOSITE_FS,
  ];
  let pendingBatch = staggered ? [] : startBatch(CORE_FS_LIST);
  let compiledQueued = staggered ? 0 : CORE_FS_LIST.length;
  let compiledCore = new Array(CORE_FS_LIST.length);
  let linkedCoreCount = 0;
  let fboWarmStep = 0;
  let ready = false;
  let failed = false;
  let bakeFoldP = null, shiftInitP = null, curlP = null, vorticityP = null, divP = null;
  let pressureP = null, gradSubP = null, advectVelP = null, advectDyeP = null, macCormackDyeP = null, compositeP = null;
  let splatVelP = null, splatDyeP = null;
  let pendingSplatBatch = null;
  let splatFailed = false;
  let allPrograms = [];
  let vel = null, dye = null, pressure = null, curlFbo = null, divFbo = null, dyeTmpFbo = null;
  let foldOctFbo = null, groupTex = null, dummyCubeTex = null;
  const groupData = new Float32Array(MAX_SPHERE_ZOOM_GROUP * 3 * 4);

  function createGroupTex() {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MAX_SPHERE_ZOOM_GROUP, 3, 0, gl.RGBA, gl.FLOAT, groupData);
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
      throw new Error(`fluid-sphere-zoom-gl link failed: ${vsLog || fsLog || pLog}`);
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
      const foldFmt = lutFmt || dyeFmt;
      foldOctFbo = createFbo(FOLD_LUT_RES, { ...foldFmt, filter: gl.NEAREST }, gl.NEAREST);
      groupTex = createGroupTex();
      dummyCubeTex = createDummyCube();
      fboWarmStep = 4;
      return true;
    }
    return true;
  }

  function assignCorePrograms() {
    [
      bakeFoldP, shiftInitP, curlP, vorticityP, divP, pressureP,
      gradSubP, advectVelP, advectDyeP, macCormackDyeP, compositeP,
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

  function warmSplatStep(budget = 1) {
    if ((splatVelP && splatDyeP) || splatFailed || !ready || failed) return !!(splatVelP && splatDyeP);
    try {
      if (!pendingSplatBatch) {
        pendingSplatBatch = startBatch([SPHERE_ZOOM_SPLAT_VEL_FS, SPHERE_ZOOM_SPLAT_DYE_FS]);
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
        const compiled = linkCompiledItem(item);
        if (!splatVelP) splatVelP = compiled;
        else splatDyeP = compiled;
        linked++;
      }
      if (pendingSplatBatch.length === 0) pendingSplatBatch = null;
      return !!(splatVelP && splatDyeP);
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
      return false;
    }
    if (b >= 2 && hasParallelCompile && linkedCoreCount < CORE_FS_LIST.length) {
      for (let i = linkedCoreCount; i < pendingBatch.length; i++) {
        if (!gl.getProgramParameter(pendingBatch[i].prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
      }
    }
    return finalizeBatch(true, b === 1 ? 1 : Infinity);
  }

  function pollReady() {
    if (ready) return true;
    if (failed) return false;
    while (compiledQueued < CORE_FS_LIST.length) {
      pendingBatch.push(startBatch([CORE_FS_LIST[compiledQueued]])[0]);
      compiledQueued++;
    }
    if (!pendingBatch && linkedCoreCount < CORE_FS_LIST.length) return false;
    if (hasParallelCompile && linkedCoreCount < CORE_FS_LIST.length) {
      for (let i = linkedCoreCount; i < pendingBatch.length; i++) {
        if (!gl.getProgramParameter(pendingBatch[i].prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
      }
    }
    return finalizeBatch(false, Infinity);
  }

  if (!hasParallelCompile && !staggered) finalizeBatch(false);

  const DETAIL_TAU = 0.45;
  const ENTER_ZOOM = 1.48;
  const EXIT_ZOOM = 1.24;
  const ENTER_PPT = 1.85;
  const EXIT_PPT = 1.50;
  const MIN_DWELL_S = 0.35;
  let valid = false;
  let active = false;
  let blendAlpha = 0;
  let lastEffBlend = 0;
  let targetBlend = 0;
  let detailTimer = 0;
  let stateAge = MIN_DWELL_S;
  let domainKey = null;
  let curHalfR = 0;
  let curB = I3.slice();
  let curGroupCount = 1;
  let lastFbo = null;
  let pendingTransition = null;
  let needsStepAfterShift = false;
  let curViscosity = 0.5;
  let curBaseVelFade = 0.985;
  let curBaseCurl = 28.0;
  // One scale (his note of Tue 8 Dec 2026; fluid-quality.js, ONE_SCALE): with `multiscale` off this window makes no
  // eddies of its own. Its flow is the parent's, read afresh at every step, and only its ink is its own: the parent's
  // flow draws it out, as fine as this grid is.
  let multiscale = true;
  let parentVelRes = 0; // (how many cells the parent's flow has along a face of its cube: the step is told)
  const ANCHOR_RATE = 2.6;   // (what the eddies' own window has always run on)
  const mat3Scratch = new Float32Array(9);
  const splatPRBuf = new Float32Array(24 * 4);
  const splatV3Buf = new Float32Array(24 * 3);
  const splatColBuf = new Float32Array(8 * 4);
  const splatRngBuf = new Float32Array(8 * 2);

  function ensureSplatProgs() {
    if (splatVelP && splatDyeP) return true;
    if (!ready || failed || splatFailed) return false;
    const batch = pendingSplatBatch || startBatch([SPHERE_ZOOM_SPLAT_VEL_FS, SPHERE_ZOOM_SPLAT_DYE_FS]);
    pendingSplatBatch = null;
    try {
      for (const item of batch) {
        const compiled = linkCompiledItem(item);
        if (!splatVelP) splatVelP = compiled;
        else splatDyeP = compiled;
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

  function uploadAndBakeFold(domain) {
    const grp = Array.isArray(domain.group) ? domain.group : [];
    const cnt = Math.min(MAX_SPHERE_ZOOM_GROUP, grp.length);
    curGroupCount = Math.max(1, cnt);
    groupData.fill(0);
    const rowStride = MAX_SPHERE_ZOOM_GROUP * 4;
    for (let i = 0; i < cnt; i++) {
      const m = grp[i];
      const o = i * 4;
      groupData[o] = m[0]; groupData[o + 1] = m[1]; groupData[o + 2] = m[2]; groupData[o + 3] = det3(m) < 0 ? -1 : 1;
      groupData[rowStride + o] = m[3]; groupData[rowStride + o + 1] = m[4]; groupData[rowStride + o + 2] = m[5]; groupData[rowStride + o + 3] = 0;
      groupData[2 * rowStride + o] = m[6]; groupData[2 * rowStride + o + 1] = m[7]; groupData[2 * rowStride + o + 2] = m[8]; groupData[2 * rowStride + o + 3] = 0;
    }
    if (cnt === 0) {
      groupData[0] = 1; groupData[3] = 1;
      groupData[rowStride + 1] = 1;
      groupData[2 * rowStride + 2] = 1;
    }
    if (groupTex) {
      gl.bindTexture(gl.TEXTURE_2D, groupTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_SPHERE_ZOOM_GROUP, 3, gl.RGBA, gl.FLOAT, groupData);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    const p0 = domain.p0 || [0, 0, 1];
    const pl = Math.hypot(p0[0], p0[1], p0[2]) || 1;
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(vao);
    gl.useProgram(bakeFoldP.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, groupTex);
    gl.uniform1i(bakeFoldP.u.uGroupTex, 0);
    gl.uniform1i(bakeFoldP.u.uGroupCount, curGroupCount);
    gl.uniform1i(bakeFoldP.u.uRes, FOLD_LUT_RES);
    gl.uniform3f(bakeFoldP.u.uAnchorP0, p0[0] / pl, p0[1] / pl, p0[2] / pl);
    blit(foldOctFbo.fbo, FOLD_LUT_RES);
  }

  function runShiftInit(targetDbl, parentCubeTex, parentVelCubeTex, size, forceInit, isVel, prevHalfR, nextHalfR, prevB, nextB, simTime, plain = false) {
    gl.useProgram(shiftInitP.prog);
    gl.uniform1i(shiftInitP.u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(shiftInitP.u.uParentDye, bindCubeTex(parentCubeTex, 1));
    if (shiftInitP.u.uParentVel !== undefined && shiftInitP.u.uParentVel !== null) {
      gl.uniform1i(shiftInitP.u.uParentVel, bindCubeTex(parentVelCubeTex, 3));
      gl.uniform1i(shiftInitP.u.uHasParentVel, parentVelCubeTex ? 1 : 0);
    }
    gl.uniform1i(shiftInitP.u.uFoldOctTex, foldOctFbo.attach(2));
    gl.uniform1i(shiftInitP.u.uHasParentDye, parentCubeTex ? 1 : 0);
    gl.uniform1i(shiftInitP.u.uUseFold, curGroupCount > 1 ? 1 : 0);
    gl.uniform1i(shiftInitP.u.uRes, size);
    gl.uniform1i(shiftInitP.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(shiftInitP.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(shiftInitP.u.uHalfR, nextHalfR);
    gl.uniform1f(shiftInitP.u.uPrevHalfR, prevHalfR);
    gl.uniformMatrix3fv(shiftInitP.u.uBNow, false, toColMajor3(nextB, mat3Scratch));
    gl.uniformMatrix3fv(shiftInitP.u.uBPrev, false, toColMajor3(prevB, mat3Scratch));
    gl.uniform1f(shiftInitP.u.uCurlScale, smoothCurlScale());
    if (shiftInitP.u.uVelBox !== undefined && shiftInitP.u.uVelBox !== null) gl.uniform1f(shiftInitP.u.uVelBox, (isVel && !multiscale && ONE_SCALE.velBox > 0 && parentVelRes > 0) ? (2 * ONE_SCALE.velBox) / parentVelRes : 0);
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
    isActive: () => ready && active && valid && (blendAlpha >= 0.005 || targetBlend > 0.001),
    needsStep: () => needsStepAfterShift,
    blendWeight: () => (ready && active && valid ? blendAlpha : 0),
    effectiveBlendWeight: () => (ready && active && valid ? lastEffBlend : 0),
    detailWeight: () => (ready && active && valid ? detailWeightNow() : 0),
    halfR: () => curHalfR,
    basis: () => curB,
    dyeTex: () => (dye ? dye.read : null),
    lastWrittenFbo: () => lastFbo,
    setPerf(p) { perfHooks = p || null; },
    didTransition() {
      const t = pendingTransition;
      pendingTransition = null;
      return t;
    },

    effectivePpt(originScale, dpr = 1) {
      if (!ready || !active || !valid || !(curHalfR > 0) || !(originScale > 0)) return 0;
      return ((2 * curHalfR) / DYE_RES) * (2 * originScale) * Math.max(0.5, dpr);
    },

    invalidate() {
      valid = false;
      active = false;
      blendAlpha = 0;
      lastEffBlend = 0;
      targetBlend = 0;
      detailTimer = 0;
      stateAge = MIN_DWELL_S;
      curHalfR = 0;
      curB = I3.slice();
      domainKey = null;
      lastFbo = null;
      pendingTransition = null;
      needsStepAfterShift = false;
    },

    applySplatBatch(queue) {
      if (!ready || !active || !valid || !Array.isArray(queue) || queue.length === 0) return false;
      if (!ensureSplatProgs()) return false;
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(vao);

      const bNowCol = toColMajor3(curB, mat3Scratch);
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
          gl.uniform1i(splatVelP.u.uRes, SIM_RES);
          gl.uniform1f(splatVelP.u.uHalfR, curHalfR);
          gl.uniformMatrix3fv(splatVelP.u.uBNow, false, bNowCol);
          gl.uniform1i(splatVelP.u.uSplatCount, copyCount);
          gl.uniform4fv(splatVelP.u.uSplatPR, splatPRBuf);
          gl.uniform3fv(splatVelP.u.uSplatV3, splatV3Buf);
          blit(vel.write.fbo, SIM_RES);
          vel.swap();
        }
        gl.useProgram(splatDyeP.prog);
        gl.uniform1i(splatDyeP.u.uTarget, dye.read.attach(0));
        gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
        gl.uniform1f(splatDyeP.u.uHalfR, curHalfR);
        gl.uniformMatrix3fv(splatDyeP.u.uBNow, false, bNowCol);
        gl.uniform1i(splatDyeP.u.uCopyCount, copyCount);
        gl.uniform1i(splatDyeP.u.uPktCount, pktCount);
        gl.uniform4fv(splatDyeP.u.uSplatPR, splatPRBuf);
        gl.uniform4fv(splatDyeP.u.uPktColor, splatColBuf);
        gl.uniform2fv(splatDyeP.u.uPktRange, splatRngBuf);
        blit(dye.write.fbo, DYE_RES);
        dye.swap();
        didAny = true;
        copyCount = 0;
        pktCount = 0;
        hasPush = false;
      };

      for (let qIdx = 0; qIdx < queue.length; qIdx++) {
        const pkt = queue[qIdx];
        if (!pkt || pkt.kind !== 'S') continue;
        const copies = pkt.splats || pkt.copies || [];
        const cnt = Math.min(12, copies.length);
        if (cnt === 0) continue;
        if (pktCount >= 8 || copyCount + cnt > 24) flushChunk();
        const push = !pkt.inkOnly;
        if (push) hasPush = true;
        const r = pkt.radius || 0.14;
        const dr = pkt.dyeRadius || r;
        const col = pkt.color || [0.3, 0.85, 0.8];
        const start = copyCount;
        for (let i = 0; i < cnt; i++) {
          const cp = copies[i];
          const o4 = copyCount * 4;
          const o3 = copyCount * 3;
          splatPRBuf[o4] = cp.p[0];
          splatPRBuf[o4 + 1] = cp.p[1];
          splatPRBuf[o4 + 2] = cp.p[2];
          splatPRBuf[o4 + 3] = dr;
          splatV3Buf[o3] = push ? cp.v[0] : 0;
          splatV3Buf[o3 + 1] = push ? cp.v[1] : 0;
          splatV3Buf[o3 + 2] = push ? cp.v[2] : 0;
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

    syncWindow(domain, {
      B = I3,
      wantHalfR = 0.35,
      zoom = 1,
      parentPpt = 0,
      parentVelTex = null,
      parentDyeTex = null,
      simTime = 0,
      dt = 1 / 60,
      forceFadeOut = false,
    } = {}) {
      if (!flag('fluid.sphereZoom') || !domain || domain.kind !== 'S') {
        active = false;
        valid = false;
        blendAlpha = 0;
      lastEffBlend = 0;
        targetBlend = 0;
        detailTimer = 0;
        stateAge = MIN_DWELL_S;
        return false;
      }
      if (!pollReady()) {
        active = false;
        blendAlpha = 0;
      lastEffBlend = 0;
        targetBlend = 0;
        detailTimer = 0;
        return false;
      }

      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      const rampStep = safeDt > 0 ? 1 - Math.exp(-safeDt / SPHERE_ZOOM_TAU_S) : 0;
      stateAge = Math.min(10, stateAge + safeDt);

      const sameDomain = valid && domainKey === domain.key;
      const wantEnter = !forceFadeOut && (zoom >= ENTER_ZOOM || parentPpt > ENTER_PPT);
      const wantStay = !forceFadeOut && (zoom >= EXIT_ZOOM || parentPpt > EXIT_PPT);
      const strongOverride = !forceFadeOut && (zoom >= 2.1 || parentPpt > 2.2);

      let wantActive;
      if (sameDomain && active) {
        if (targetBlend > 0.5) {
          wantActive = wantStay || (stateAge < MIN_DWELL_S && !forceFadeOut);
        } else {
          wantActive = wantEnter && (stateAge >= MIN_DWELL_S || strongOverride);
        }
      } else {
        wantActive = wantEnter && (domainKey !== domain.key || stateAge >= MIN_DWELL_S || strongOverride);
      }

      if (!wantActive) {
        if (sameDomain && active && blendAlpha > 0.005) {
          if (targetBlend > 0.5) stateAge = 0;
          targetBlend = 0;
          blendAlpha = Math.max(0, blendAlpha - blendAlpha * rampStep);
          detailTimer = Math.max(0, detailTimer - safeDt);
          if (blendAlpha <= 0.005) {
            blendAlpha = 0;
      lastEffBlend = 0;
            targetBlend = 0;
            detailTimer = 0;
            active = false;
            valid = false;
            stateAge = 0;
            return false;
          }
          return true;
        }
        blendAlpha = 0;
      lastEffBlend = 0;
        targetBlend = 0;
        detailTimer = 0;
        active = false;
        return false;
      }

      const nextB = Array.isArray(B) && B.length === 9 ? B.slice() : I3.slice();
      const nextHalfR = snapSphereSpan(wantHalfR, sameDomain ? curHalfR : 0);

      if (domainKey !== domain.key) uploadAndBakeFold(domain);

      const coldInit = !sameDomain || !(curHalfR > 0);
      const wasActive = sameDomain && active;
      const octaveChanged = sameDomain && Math.abs(nextHalfR - curHalfR) > 1e-6;
      const needReproject = coldInit || octaveChanged || maxAbsDiff3(curB, nextB) > 1e-6;

      if (coldInit) {
        blendAlpha = 0;
      lastEffBlend = 0;
        detailTimer = 0;
        stateAge = 0;
      } else {
        if (!wasActive || targetBlend <= 0.5) stateAge = 0;
        if (octaveChanged && nextHalfR > curHalfR) {
          detailTimer = Math.min(detailTimer, DETAIL_TAU * 0.60);
        }
      }
      targetBlend = 1;
      blendAlpha = blendAlpha + (1 - blendAlpha) * rampStep;
      detailTimer = Math.min(DETAIL_TAU, detailTimer + safeDt);

      const prevHalfR = curHalfR;
      const prevB = curB;
      const wasValid = valid;
      domainKey = domain.key;
      curHalfR = nextHalfR;
      curB = nextB;
      active = true;

      if (!sameDomain) {
        pendingTransition = { kind: 'init', prevSpan: wasValid ? 2 * prevHalfR : 0, newSpan: 2 * curHalfR, abrupt: false };
      } else if (octaveChanged) {
        pendingTransition = { kind: 'octave', prevSpan: 2 * prevHalfR, newSpan: 2 * curHalfR, abrupt: false };
      }

      if (needReproject) {
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(vao);
        runShiftInit(vel, parentDyeTex, parentVelTex, SIM_RES, coldInit, true, prevHalfR, nextHalfR, prevB, nextB, simTime);
        runShiftInit(dye, parentDyeTex, parentVelTex, DYE_RES, coldInit, false, prevHalfR, nextHalfR, prevB, nextB, simTime);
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
      parentDyeTex = null,
      parentVelTex = null,
      parentSimRes = 0,
      dyeAdvect = 'maccormack',
      pressureIters = undefined,
    } = {}) {
      if (!ready || !active || !valid || !(curHalfR > 0)) return false;
      if (parentSimRes > 0) parentVelRes = parentSimRes;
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
        const rampStep = 1 - Math.exp(-safeDt / SPHERE_ZOOM_TAU_S);
        blendAlpha = Math.max(0, Math.min(1, blendAlpha + (targetBlend - blendAlpha) * rampStep));
        detailTimer = targetBlend > 0.5
          ? Math.min(DETAIL_TAU, detailTimer + safeDt)
          : Math.max(0, detailTimer - safeDt);
        stateAge = Math.min(10, stateAge + safeDt);
        if (targetBlend <= 0.001 && blendAlpha <= 0.005) {
          blendAlpha = 0;
      lastEffBlend = 0;
          active = false;
          valid = false;
          stateAge = 0;
          return false;
        }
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
      const bNowCol = toColMajor3(curB, mat3Scratch);
      const curlScale = smoothCurlScale();
      const lockFrac = lockFactorNow();
      const velLock = Math.min(0.85, (1.8 + 12.0 * lockFrac) * dt);
      const anchorRate = multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate;
      const dyeLock = Math.min(0.78, (anchorRate + 12.0 * lockFrac) * dt);
      const setAnchor = (u) => { if (u.uAnchorRate !== undefined && u.uAnchorRate !== null) gl.uniform1f(u.uAnchorRate, anchorRate); };

      if (!multiscale && parentVelTex) {
        // (one scale: the flow here is the parent's, read afresh; nothing of this grid's own is added to it)
        runShiftInit(vel, parentDyeTex, parentVelTex, SIM_RES, true, true, curHalfR, curHalfR, curB, curB, simTime, true);
      } else {
      // 1. Conformal stereographic curl
      gl.useProgram(curlP.prog);
      gl.uniform1i(curlP.u.uVelocity, vel.read.attach(0));
      gl.uniform2f(curlP.u.uTexelSize, invSim, invSim);
      gl.uniform1f(curlP.u.uHalfR, curHalfR);
      blit(curlFbo.fbo, SIM_RES);

      // 2. Vorticity confinement + unified viscous smoothing + optional cascade
      const effCurl = vt.curl * curlScale;
      gl.useProgram(vorticityP.prog);
      gl.uniform1i(vorticityP.u.uVelocity, vel.read.attach(0));
      gl.uniform1i(vorticityP.u.uCurl, curlFbo.attach(1));
      gl.uniform1i(vorticityP.u.uDye, dye.read.attach(2));
      gl.uniform1i(vorticityP.u.uFoldOctTex, foldOctFbo.attach(3));
      gl.uniform1i(vorticityP.u.uUseFold, curGroupCount > 1 ? 1 : 0);
      gl.uniform2f(vorticityP.u.uTexelSize, invSim, invSim);
      gl.uniform2f(vorticityP.u.uDyeTexelSize, invDye, invDye);
      gl.uniform1f(vorticityP.u.uHalfR, curHalfR);
      gl.uniformMatrix3fv(vorticityP.u.uBNow, false, bNowCol);
      gl.uniform1f(vorticityP.u.uDt, dt);
      gl.uniform1f(vorticityP.u.uCurlStrength, effCurl);
      gl.uniform1f(vorticityP.u.uCascadeAmp, vt.cascadeScale * curlScale);
      if (vorticityP.u.uVelSmooth !== undefined && vorticityP.u.uVelSmooth !== null) {
        gl.uniform1f(vorticityP.u.uVelSmooth, vt.velSmooth);
      }
      gl.uniform1f(vorticityP.u.uVelLock, velLock);
      gl.uniform1f(vorticityP.u.uTime, simTime);
      blit(vel.write.fbo, SIM_RES);
      vel.swap();

      // 3. Conformal divergence & pressure projection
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

      // 5. High-res conformal dye advection (MacCormack + cubemap parent anchoring)
      if (dyeAdvect === 'semilag') {
        gl.useProgram(advectDyeP.prog);
        gl.uniform1i(advectDyeP.u.uVelocity, vel.read.attach(0));
        gl.uniform1i(advectDyeP.u.uDye, dye.read.attach(1));
        gl.uniform1i(advectDyeP.u.uParentDye, bindCubeTex(parentDyeTex, 2));
        gl.uniform1i(advectDyeP.u.uHasParentDye, parentDyeTex ? 1 : 0);
        gl.uniform2f(advectDyeP.u.uTexelSize, invDye, invDye);
        gl.uniform1f(advectDyeP.u.uDt, dt);
        gl.uniform1f(advectDyeP.u.uHalfR, curHalfR);
        gl.uniform1f(advectDyeP.u.uDissip, dyeDissip);
        gl.uniformMatrix3fv(advectDyeP.u.uBNow, false, bNowCol);
        gl.uniform1i(advectDyeP.u.uAnchorParent, 1);
        gl.uniform1f(advectDyeP.u.uDyeLock, dyeLock);
        setAnchor(advectDyeP.u);
        blit(dye.write.fbo, DYE_RES);
        dye.swap();
      } else {
        gl.useProgram(advectDyeP.prog);
        gl.uniform1i(advectDyeP.u.uVelocity, vel.read.attach(0));
        gl.uniform1i(advectDyeP.u.uDye, dye.read.attach(1));
        gl.uniform1i(advectDyeP.u.uParentDye, bindCubeTex(parentDyeTex, 2));
        gl.uniform1i(advectDyeP.u.uHasParentDye, parentDyeTex ? 1 : 0);
        gl.uniform2f(advectDyeP.u.uTexelSize, invDye, invDye);
        gl.uniform1f(advectDyeP.u.uDt, dt);
        gl.uniform1f(advectDyeP.u.uHalfR, curHalfR);
        gl.uniform1f(advectDyeP.u.uDissip, 1.0);
        gl.uniformMatrix3fv(advectDyeP.u.uBNow, false, bNowCol);
        gl.uniform1i(advectDyeP.u.uAnchorParent, 0);
        gl.uniform1f(advectDyeP.u.uDyeLock, 0);
        blit(dyeTmpFbo.fbo, DYE_RES);

        gl.useProgram(macCormackDyeP.prog);
        gl.uniform1i(macCormackDyeP.u.uVelocity, vel.read.attach(0));
        gl.uniform1i(macCormackDyeP.u.uDye, dye.read.attach(1));
        gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
        gl.uniform1i(macCormackDyeP.u.uParentDye, bindCubeTex(parentDyeTex, 3));
        gl.uniform1i(macCormackDyeP.u.uHasParentDye, parentDyeTex ? 1 : 0);
        gl.uniform2f(macCormackDyeP.u.uTexelSize, invDye, invDye);
        gl.uniform1i(macCormackDyeP.u.uRes, DYE_RES);
        gl.uniform1f(macCormackDyeP.u.uDt, dt);
        gl.uniform1f(macCormackDyeP.u.uHalfR, curHalfR);
        gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
        gl.uniformMatrix3fv(macCormackDyeP.u.uBNow, false, bNowCol);
        gl.uniform1f(macCormackDyeP.u.uDyeLock, dyeLock);
        setAnchor(macCormackDyeP.u);
        blit(dye.write.fbo, DYE_RES);
        dye.swap();
      }
      return true;
    },

    composite({
      targetFbo = null,
      wPx,
      hPx,
      W,
      H,
      cx,
      cy,
      Rpx,
      curDpr = 1,
      chart = 'globe',
      zoom = 1,
      dark = false,
      picToDom = null,
      simTime = 0,
      filter = 0,
      open = 0,
      motionAlpha = -1,
      nTaps = -1,
      activePlay = false,
    } = {}) {
      if (!ready || !active || !valid || !(curHalfR > 0) || !(blendAlpha > 0.002)) { lastEffBlend = 0; return false; }
      let motionFade = 1;
      if (motionAlpha >= 0 || nTaps >= 0) {
        if (activePlay) {
          if (motionAlpha > 0.78) {
            motionFade = Math.max(0, 1 - Math.min(1, (motionAlpha - 0.78) / 0.22));
          }
        } else if (nTaps >= 6 || motionAlpha > 0.45) {
          const tapOver = nTaps >= 6 ? Math.max(0, (nTaps - 5) / 3) : 0;
          const mOver = Math.max(tapOver, Math.max(0, motionAlpha - 0.45) / 0.40);
          motionFade = Math.max(0, 1 - Math.min(1, mOver));
        }
      } else if (open > 1.35) {
        motionFade = Math.max(0, 1 - Math.min(1, (open - 1.35) / 0.45));
      }
      const effWeight = blendAlpha * motionFade;
      if (effWeight <= 0.002) { lastEffBlend = 0; return false; }

      const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
      const V = (picToDom && picToDom.view) || I3;
      const Vt = transpose3(V);
      const Binv = transpose3(curB);

      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
      gl.viewport(0, 0, wPx, hPx);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(vao);

      gl.useProgram(compositeP.prog);
      gl.uniform1i(compositeP.u.uChildDye, dye.read.attach(0));
      gl.uniform1i(compositeP.u.uSphereChart, Gs.chartId);
      gl.uniform1f(compositeP.u.uSphereScale, Gs.S);
      gl.uniform2f(compositeP.u.uPeircePan, Gs.ox, Gs.oy);
      gl.uniform2f(compositeP.u.uCenter, cx, cy);
      gl.uniform1f(compositeP.u.uRpx, Rpx);
      gl.uniform1f(compositeP.u.uDpr, curDpr);
      gl.uniform2f(compositeP.u.uSize, W, H);
      gl.uniform2f(compositeP.u.uInvPxScale, W / wPx, H / hPx);
      gl.uniformMatrix3fv(compositeP.u.uPicToDom, false, toColMajor3(Vt, mat3Scratch));
      gl.uniformMatrix3fv(compositeP.u.uBInv, false, toColMajor3(Binv, mat3Scratch));
      gl.uniform1f(compositeP.u.uHalfR, curHalfR);
      gl.uniform1f(compositeP.u.uBlendWeight, effWeight);
      gl.uniform1f(compositeP.u.uDark, dark ? 1.0 : 0.0);
      gl.uniform1f(compositeP.u.uChildDyeRes, DYE_RES);
      gl.uniform1i(compositeP.u.uFilter, filter ? 1 : 0);
      gl.uniform1f(compositeP.u.uSimTime, simTime);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, null);
      lastEffBlend = effWeight;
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
      const fbos = [
        vel && vel.read, vel && vel.write,
        dye && dye.read, dye && dye.write,
        pressure && pressure.read, pressure && pressure.write,
        curlFbo, divFbo, dyeTmpFbo, foldOctFbo,
      ];
      for (const f of fbos) {
        if (!f) continue;
        gl.deleteFramebuffer(f.fbo);
        gl.deleteTexture(f.tex);
      }
      if (groupTex) { gl.deleteTexture(groupTex); groupTex = null; }
      if (dummyCubeTex) { gl.deleteTexture(dummyCubeTex); dummyCubeTex = null; }
      vel = dye = pressure = curlFbo = divFbo = dyeTmpFbo = foldOctFbo = null;
      if (ownsVao && vao && typeof gl.deleteVertexArray === 'function') gl.deleteVertexArray(vao);
      ready = false;
      valid = false;
      active = false;
      blendAlpha = 0;
      lastEffBlend = 0;
      targetBlend = 0;
      detailTimer = 0;
      stateAge = MIN_DWELL_S;
      lastFbo = null;
      pendingTransition = null;
    },
  };
}
