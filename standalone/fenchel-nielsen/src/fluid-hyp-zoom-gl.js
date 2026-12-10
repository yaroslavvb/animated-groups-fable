// fluid-hyp-zoom-gl.js — Camera-tracked conformal Poincaré-disc nested fine-scale Navier-Stokes solver
// for zoomed hyperbolic orbifolds and wide multi-wall domains (e.g., 23i zoom and 22-wall oof at 1x).

import { defineFlag, flag } from './flags.js';
import { deleteFbo, cleanupStagedPrograms } from './gl-utils.js';
import { apply, det as hypDet, inv as hypInv, mul as hypMul } from './hyp.js';
import { toColMajor3, maxAbsDiff3 } from './gl-math.js';
import { ONE_SCALE } from './fluid-quality.js';
import { isPureCuspWell } from './fluid-gl-cusps.js';
import {
  QUAD_VS,
  ZOOM_NOISE_GLSL,
  buildSampleCrispGLSL,
  buildZoomCurlFS,
  buildZoomVorticityCascadeFS,
  buildZoomDivFS,
  buildZoomPressureFS,
  buildZoomGradSubFS,
  buildZoomAdvectVelFS,
  buildZoomAdvectDyeFS,
  buildZoomMacCormackDyeFS,
  createSquareFbo,
  createZoomRuntime,
  createZoomState,
  runZoomPdeStep,
  evaluateSyncGate,
  buildDyeAnchorBlock,
  ZOOM_SPLAT_INK_GLSL,
  lockFactorNow,
  smoothCurlScale,
  advanceBlend,
  setUniform1fIf,
  resolveViscosityTuning,
} from './fluid-zoom-core.js';

export const HYP_ZOOM_FLAG = defineFlag('fluid.hypZoom', true, {
  desc: 'Conformal Poincare-disc nested fine-scale Navier-Stokes solver for zoomed hyperbolic orbifolds',
});

export const MAX_HYP_ZOOM_WALLS = 48;
export const HYP_ZOOM_TAU_S = 0.26;
const WALL_TEX_W = 64;
const WALL_TEX_H = 4;
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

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
float mdot(vec3 a, vec3 b) { return a.x * b.x + a.y * b.y - a.z * b.z; }
vec2 uvToZ(vec2 uv, float halfR) { return (uv * 2.0 - 1.0) * halfR; }
float lamHZ(vec2 z) { return 2.0 / max(0.08, 1.0 - dot(z, z)); }
float lamHUv(vec2 uv, float halfR) { return lamHZ(uvToZ(uv, halfR)); }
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

const SAMPLE_CRISP_GLSL = buildSampleCrispGLSL({ fnName: 'sampleDyeCrisp' });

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

const HYP_SYM_CURL_GLSL = ZOOM_NOISE_GLSL + `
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
  return detFold * MnowDet * seamFade * zStreamRaw(toDisc(q) * freq, t);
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
  float pL = s * zStreamRaw(toDisc(Mtot * fromDisc(z - vec2(epsZ, 0.0))) * freq, t);
  float pR = s * zStreamRaw(toDisc(Mtot * fromDisc(z + vec2(epsZ, 0.0))) * freq, t);
  float pB = s * zStreamRaw(toDisc(Mtot * fromDisc(z - vec2(0.0, epsZ))) * freq, t);
  float pT = s * zStreamRaw(toDisc(Mtot * fromDisc(z + vec2(0.0, epsZ))) * freq, t);
  float lam = lamHZ(z);
  return vec2(pT - pB, -(pR - pL)) / max(1e-5, 2.0 * epsZ * lam * freq);
}
`;

const H_WALL_UNIFORMS = `uniform sampler2D uWallTex;
uniform mat3 uMNow;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
`;

const HYP_ZOOM_SHIFT_INIT_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSelf;
uniform sampler2D uParent;
${H_WALL_UNIFORMS}uniform int uRes;
uniform int uForceInit;
uniform int uIsVel;
uniform float uParentRes;
uniform float uHalfR;
uniform float uPrevHalfR;
uniform mat3 uShiftM;
uniform float uShiftDet;
uniform float uMNowDet;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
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
      vec2 cn = hSymCurlNoise(z, freq, uTime, 0.004 * uHalfR, 0.04, uMNow, uMNowDet, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh);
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

const HYP_ZOOM_CURL_FS = buildZoomCurlFS({ commonGlsl: HYP_COMMON_GLSL, lamFn: 'lamHUv' });

const HYP_ZOOM_VORTICITY_CASCADE_FS = buildZoomVorticityCascadeFS({
  commonGlsl: HYP_COMMON_GLSL,
  extraGlsl: WALL_FOLD_GLSL + HYP_SYM_CURL_GLSL,
  extraUniforms: `uniform sampler2D uParentVel;\n${H_WALL_UNIFORMS}uniform float uHalfR;\nuniform float uMNowDet;\nuniform vec2 uDomCenter;\nuniform vec2 uDomHalf;\n`,
  coordInit: '  vec2 z = uvToZ(uv, uHalfR);',
  parentVelBlock: `  vec3 pDom = uMNow * fromDisc(z);
  vec3 q;
  mat3 Mfold;
  float detFold;
  float minD;
  foldHypDomain(pDom, uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, true, needCascade, q, Mfold, detFold, minD);
  vec2 zIn = toDisc(q);
  vec2 pUv = zToDomUv(zIn, uDomCenter, uDomHalf);
  mat3 Mtot = Mfold * uMNow;
  float detTot = detFold * uMNowDet;
  vec2 vParDom = textureLod(uParentVel, pUv, 0.0).xy;
  vec2 parentVel = pullBackVel(Mtot, detTot, z, zIn, vParDom);`,
  lazyNeighbors: true,
  cascadeBody: `      float freq = clamp(14.0 / max(0.02, uHalfR), 16.0, 240.0);
      vec2 cn = hSymCurlFast(z, Mtot, detTot, minD, freq, uTime, 0.004 * uHalfR, 0.04, uWallCount);`,
});

const HYP_ZOOM_DIV_FS = buildZoomDivFS({ commonGlsl: HYP_COMMON_GLSL, lamFn: 'lamHUv' });
const HYP_ZOOM_PRESSURE_FS = buildZoomPressureFS({ sizeUniform: 'int uRes', damped: true });
const HYP_ZOOM_GRAD_SUB_FS = buildZoomGradSubFS({ commonGlsl: HYP_COMMON_GLSL, lamFn: 'lamHUv' });
const HYP_ZOOM_ADVECT_VEL_FS = buildZoomAdvectVelFS({ commonGlsl: HYP_COMMON_GLSL, lamFn: 'lamHUv' });

const H_DYE_ANCHOR_UNIFORMS = `uniform float uDyeLock;
uniform float uAnchorRate;
`;

function hDyeAnchorBody(smoothTex) {
  return buildDyeAnchorBlock({
    guardAndSample: '    vec4 parentCol = texture(uParentDye, uv);',
    smoothTex,
    blurRadius: '10.0 * uTexelSize',
    edgeWidth: '0.025',
    edgeMix: '0.25',
  });
}

const HYP_ZOOM_ADVECT_DYE_FS = buildZoomAdvectDyeFS({
  commonGlsl: HYP_COMMON_GLSL,
  lamFn: 'lamHUv',
  anchorUniforms: H_DYE_ANCHOR_UNIFORMS,
  anchorBody: hDyeAnchorBody('uDye'),
});

const HYP_ZOOM_MACCORMACK_DYE_FS = buildZoomMacCormackDyeFS({
  commonGlsl: HYP_COMMON_GLSL,
  lamFn: 'lamHUv',
  sizeUniform: 'int uRes',
  anchorUniforms: H_DYE_ANCHOR_UNIFORMS,
  anchorBody: hDyeAnchorBody('uDyeHat'),
});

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
${H_WALL_UNIFORMS}uniform int uRes;
uniform float uHalfR;
uniform float uMNowDet;
uniform int uSplatCount;
uniform vec3 uSplatQ[48];
uniform vec3 uSplatVR[48];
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
    if (arg < 14.0) vDomAdd += exp(-arg) * vr.xy;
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
${H_WALL_UNIFORMS}uniform int uRes;
uniform float uHalfR;
uniform int uCopyCount;
uniform int uPktCount;
uniform int uAddOnly;
uniform vec4 uSplatQR[48];
uniform vec4 uPktColor[12];
uniform vec2 uPktRange[12];
out vec4 o;
` + HYP_COMMON_GLSL + WALL_FOLD_GLSL + ZOOM_SPLAT_INK_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / float(uRes);
  vec2 z = uvToZ(uv, uHalfR);
  vec4 cur = uAddOnly != 0 ? vec4(0.0) : texelFetch(uTarget, ij, 0);
  if (dot(z, z) >= 0.996) { o = cur; return; }
  vec3 q; mat3 dummyM; float dummyDet, dummyD;
  foldHypDomain(uMNow * fromDisc(z), uWallTex, uWallCount, uMaxFoldSteps, uInradiusCosh, false, false, q, dummyM, dummyDet, dummyD);
  float minR = 0.85 * (2.0 * uHalfR / float(uRes)) * lamHZ(z);
  for (int p = 0; p < 12; p++) {
    if (p >= uPktCount) break;
    vec2 rng = uPktRange[p]; int i0 = int(rng.x + 0.5), i1 = int(rng.y + 0.5);
    vec4 colH = uPktColor[p];
    float isHard = colH.w >= 0.5 ? 1.0 : 0.0, wSum = 0.0;
    int iEnd = min(i1, uCopyCount);
    for (int i = i0; i < iEnd && i < 48; i++) {
      if (i < 0) continue;
      vec4 qr = uSplatQR[i];
      float rEff = max(qr.w, minR), arg = 2.0 * max(0.0, q.z * qr.z - q.x * qr.x - q.y * qr.y - 1.0) / max(1e-6, rEff * rEff);
      if (isHard > 0.5) { if (arg < 1.0) wSum += 1.0 - smoothstep(0.42, 1.0, arg); }
      else if (arg < 14.0) wSum += exp(-arg);
    }
    cur = zBlendSplatInk(cur, min(1.2, wSum), colH, 1.05, 0.50);
  }
  o = cur;
}`;

export const HYP_ZOOM_SPLAT_SHADERS = Object.freeze({
  HYP_ZOOM_SPLAT_VEL_FS,
  HYP_ZOOM_SPLAT_DYE_FS,
});

const SPLAT_BLIT_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform vec2 uDstInv;
out vec4 o;
void main() { o = texture(uSrc, gl_FragCoord.xy * uDstInv); }`;

/** Convert a local Poincaré-disc coordinate z = [zx, zy] to a hyperboloid point p in H^2. */
export function poincareToHyp(z) {
  let zx = z[0];
  let zy = z[1];
  let r2 = zx * zx + zy * zy;
  if (r2 >= 0.996) {
    const s = Math.sqrt(0.996 / r2);
    zx *= s; zy *= s; r2 = 0.996;
  }
  const k = 1 / Math.max(1e-5, 1 - r2);
  return [2 * zx * k, 2 * zy * k, (1 + r2) * k];
}

/** Convert a hyperboloid point p = [x, y, z] in H^2 to Poincaré-disc coordinate z. */
export function hypToPoincare(p) {
  const k = 1 / Math.max(1, 1 + p[2]);
  return [p[0] * k, p[1] * k];
}

/** Pure half-octave Poincaré-disc half-extent quantizer with hysteresis (exported for unit tests). */
export function snapHypSpan(wantHalfR, prevHalfR = 0) {
  const MIN_HALF = 0.011;
  const MAX_HALF = 0.92;
  const safeWant = Math.max(MIN_HALF, Math.min(MAX_HALF, Number.isFinite(wantHalfR) ? wantHalfR : 0.5));
  if (Number.isFinite(prevHalfR) && prevHalfR > 0.01 && prevHalfR <= MAX_HALF) {
    if (safeWant <= prevHalfR * 1.03 && safeWant >= prevHalfR * 0.56) return prevHalfR;
    if (prevHalfR >= MAX_HALF - 1e-6 && safeWant >= MAX_HALF * 0.56) return MAX_HALF;
  }
  const step = Math.ceil(6 * Math.log2(safeWant));
  return Math.max(MIN_HALF, Math.min(MAX_HALF, Math.pow(2, step / 6)));
}

const DISC_PROBES = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]];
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

/** Find the group-equivalent hyperbolic shift S = inv(B) * nextM minimizing 5-point Poincaré-disc travel. */
export function findBestHypShift(prevM, nextM, walls = null, maxWalls = MAX_HYP_ZOOM_WALLS) {
  let bestS = hypMul(hypInv(prevM), nextM);
  let bestTravel = maxDiscTravel(bestS);
  const lim = Array.isArray(walls) ? Math.min(maxWalls, walls.length) : 0;
  if (lim === 0 || (bestTravel <= 0.05 && maxAbsDiff3(bestS, I3) <= 0.06)) return bestS;

  const hop1 = [];
  for (let i = 0; i < lim; i++) {
    const wg = walls[i] && walls[i].g;
    if (!wg) continue;
    const B = hypMul(wg, prevM);
    const cand = hypMul(hypInv(B), nextM);
    const tr = maxDiscTravel(cand);
    hop1.push({ g: wg, B, tr });
    if (tr < bestTravel) { bestTravel = tr; bestS = cand; }
  }
  if (bestTravel > 0.03 && hop1.length > 0) {
    const candidates = hop1.length > 14 ? hop1.slice().sort((a, b) => a.tr - b.tr).slice(0, 12) : hop1;
    for (let i = 0; i < candidates.length; i++) {
      for (let j = 0; j < candidates.length; j++) {
        const cand2 = hypMul(hypInv(hypMul(candidates[j].g, candidates[i].B)), nextM);
        const tr2 = maxDiscTravel(cand2);
        if (tr2 < bestTravel) { bestTravel = tr2; bestS = cand2; }
      }
    }
  }
  return bestS;
}

/** Create the lazily-allocated conformal Poincaré-disc nested fine-scale hyperbolic zoom solver. */
export function createFluidHypZoomGL(
  gl,
  { velFmt, dyeFmt, scalarFmt, isPhone = false, dyeRes = null, emptyVao = null, perf = null, staggered = false } = {},
) {
  const SIM_RES = isPhone ? 128 : 192;
  const DYE_RES = Number.isFinite(dyeRes) && dyeRes >= 256 ? Math.round(dyeRes) : (isPhone ? 512 : 1024);
  const PRESSURE_ITERS = isPhone ? 8 : 10;
  const MAX_FOLD_STEPS = isPhone ? 28 : 40;
  const DETAIL_TAU = 0.45;
  const ENTER_ZOOM = 1.25;
  const EXIT_ZOOM = 1.08;
  const ENTER_PPT = 1.45;
  const EXIT_PPT = 1.22;
  const MIN_DWELL_S = 0.45;

  const anchorRes = isPhone ? SIM_RES : Math.min(256, DYE_RES);
  const wallData = new Float32Array(WALL_TEX_W * WALL_TEX_H * 4);
  const IDENTITY_COL3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  const progs = {};
  let splatVelP = null;
  let splatDyeP = null;
  let splatBlitP = null;
  let parentDyeAnchorFbo = null;
  let splatTmpFbo = null;
  let wallTex = null;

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

  const rt = createZoomRuntime(gl, {
    label: 'fluid-hyp-zoom-gl',
    coreFsList: [
      HYP_ZOOM_SHIFT_INIT_FS, HYP_ZOOM_CURL_FS, HYP_ZOOM_VORTICITY_CASCADE_FS, HYP_ZOOM_DIV_FS,
      HYP_ZOOM_PRESSURE_FS, HYP_ZOOM_GRAD_SUB_FS, HYP_ZOOM_ADVECT_VEL_FS, HYP_ZOOM_ADVECT_DYE_FS, HYP_ZOOM_MACCORMACK_DYE_FS,
    ],
    getSplatFsList: () => (DYE_RES > 1024 ? [HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS, SPLAT_BLIT_FS] : [HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS]),
    simRes: SIM_RES,
    dyeRes: DYE_RES,
    velFmt,
    dyeFmt,
    scalarFmt,
    emptyVao,
    perf,
    staggered,
    splatBudget: 3,
    queueSplatEarly: true,
    onAssignCore: (c) => {
      [
        progs.shiftInitP, progs.curlP, progs.vorticityP, progs.divP, progs.pressureP,
        progs.gradSubP, progs.advectVelP, progs.advectDyeP, progs.macCormackDyeP,
      ] = c;
    },
    onAssignSplat: (idx, compiled) => {
      if (idx === 0) splatVelP = compiled;
      else if (idx === 1) splatDyeP = compiled;
      else splatBlitP = compiled;
    },
    onSplatReady: () => !!(splatVelP && splatDyeP && (DYE_RES <= 1024 || splatBlitP)),
    onAllocateExtraFbos: () => {
      parentDyeAnchorFbo = createSquareFbo(gl, anchorRes, dyeFmt);
      if (DYE_RES > 1024 && !splatTmpFbo) splatTmpFbo = createSquareFbo(gl, 512, dyeFmt, gl.LINEAR);
      wallTex = createWallTex();
      return { fbos: [parentDyeAnchorFbo, splatTmpFbo].filter(Boolean), textures: [wallTex] };
    },
  });

  const { st, methods } = createZoomState({ simRes: SIM_RES, dyeRes: DYE_RES, minDwellS: MIN_DWELL_S, detailTau: DETAIL_TAU, activeCutoff: 0.002 });
  let curHalfR = 0, curM = I3.slice(), curMDet = 1, curCinv = I3.slice();
  const mat3Scratch = new Float32Array(9);
  const splatQBuf = new Float32Array(48 * 3), splatVRBuf = new Float32Array(48 * 3);
  const splatQRBuf = new Float32Array(48 * 4), splatColBuf = new Float32Array(12 * 4), splatRngBuf = new Float32Array(12 * 2);
  let pendingBlitItem = null;
  let lazySplatTmpFbo = null;
  const parallelBlitExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  let cachedWalls = [], cachedWallCount = 0, cachedInradiusCosh = 1.0, cachedDomCenter = [0, 0], cachedDomHalf = [0.96, 0.96];
  let multiscale = true;
  const ANCHOR_RATE = 0.85, ANCHOR_LOCK = 2.6, PARENT_CRISP = 0.45;
  const parentCrispNow = () => (multiscale ? PARENT_CRISP : ONE_SCALE.parentCrisp);

  function ensureHiResSplatHelper() {
    if (splatBlitP && splatTmpFbo) return true;
    try {
      if (!splatBlitP) {
        if (rt.hasParallelCompile && parallelBlitExt && typeof parallelBlitExt.COMPLETION_STATUS_KHR === 'number') {
          if (!pendingBlitItem) {
            pendingBlitItem = rt.startBatch([SPLAT_BLIT_FS])[0] || null;
            return false;
          }
          if (!gl.getProgramParameter(pendingBlitItem.prog, parallelBlitExt.COMPLETION_STATUS_KHR)) {
            return false;
          }
          splatBlitP = rt.linkCompiledItem(pendingBlitItem);
          pendingBlitItem = null;
        } else {
          splatBlitP = rt.linkCompiledItem(rt.startBatch([SPLAT_BLIT_FS])[0]);
        }
      }
      if (!splatTmpFbo) {
        splatTmpFbo = createSquareFbo(gl, 512, dyeFmt, gl.LINEAR);
        lazySplatTmpFbo = splatTmpFbo;
      }
      return !!(splatBlitP && splatTmpFbo);
    } catch {
      if (pendingBlitItem) { cleanupStagedPrograms(gl, [pendingBlitItem]); pendingBlitItem = null; }
      return false;
    }
  }

  function uploadDomainWalls(domain) {
    const walls = Array.isArray(domain.walls) ? domain.walls : [];
    const count = Math.min(MAX_HYP_ZOOM_WALLS, walls.length);
    cachedWalls = walls;
    cachedWallCount = count;
    wallData.fill(0);
    const rowStride = WALL_TEX_W * 4;
    let minWz = Infinity;
    for (let i = 0; i < count; i++) {
      const { w, gInv, flip } = walls[i];
      if (w[2] < minWz) minWz = w[2];
      const o = i * 4;
      wallData[o] = w[0]; wallData[o + 1] = w[1]; wallData[o + 2] = w[2]; wallData[o + 3] = flip ? -1.0 : 1.0;
      wallData[rowStride + o] = gInv[0]; wallData[rowStride + o + 1] = gInv[3]; wallData[rowStride + o + 2] = gInv[6];
      wallData[2 * rowStride + o] = gInv[1]; wallData[2 * rowStride + o + 1] = gInv[4]; wallData[2 * rowStride + o + 2] = gInv[7];
      wallData[3 * rowStride + o] = gInv[2]; wallData[3 * rowStride + o + 1] = gInv[5]; wallData[3 * rowStride + o + 2] = gInv[8];
    }
    cachedInradiusCosh = count === 0 ? 1e9 : Math.max(1.0, Math.sqrt(0.5 * (1.0 + Math.max(1.0, minWz))) - 1e-3);
    const r = domain.rBox || 0.96;
    cachedDomCenter = domain.domCenter ? [domain.domCenter[0], domain.domCenter[1]] : [0, 0];
    cachedDomHalf = domain.domHalf ? [domain.domHalf[0], domain.domHalf[1]] : [r, r];

    if (wallTex) {
      gl.bindTexture(gl.TEXTURE_2D, wallTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WALL_TEX_W, WALL_TEX_H, gl.RGBA, gl.FLOAT, wallData);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  function bindDomainUniforms(u, wallUnit) {
    if (u.uWallTex !== undefined && u.uWallTex !== null) gl.uniform1i(u.uWallTex, rt.bindTex(wallTex, wallUnit));
    if (u.uWallCount !== undefined && u.uWallCount !== null) gl.uniform1i(u.uWallCount, cachedWallCount);
    if (u.uMaxFoldSteps !== undefined && u.uMaxFoldSteps !== null) gl.uniform1i(u.uMaxFoldSteps, MAX_FOLD_STEPS);
    setUniform1fIf(gl, u.uInradiusCosh, cachedInradiusCosh);
    if (u.uDomCenter !== undefined && u.uDomCenter !== null) gl.uniform2f(u.uDomCenter, cachedDomCenter[0], cachedDomCenter[1]);
    if (u.uDomHalf !== undefined && u.uDomHalf !== null) gl.uniform2f(u.uDomHalf, cachedDomHalf[0], cachedDomHalf[1]);
  }

  function runShiftInit(targetDbl, parentTex, size, forceInit, isVel, parentRes, shiftM, shiftDet, prevHalfR, nextHalfR, nextM, nextMDet, simTime, plain = false) {
    const p = progs.shiftInitP;
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(p.u.uParent, rt.bindTex(parentTex, 1));
    bindDomainUniforms(p.u, 2);
    gl.uniform1i(p.u.uRes, size);
    gl.uniform1i(p.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(p.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(p.u.uParentRes, parentRes);
    gl.uniform1f(p.u.uHalfR, nextHalfR);
    gl.uniform1f(p.u.uPrevHalfR, prevHalfR);
    gl.uniformMatrix3fv(p.u.uShiftM, false, toColMajor3(shiftM, mat3Scratch));
    gl.uniform1f(p.u.uShiftDet, shiftDet);
    gl.uniformMatrix3fv(p.u.uMNow, false, toColMajor3(nextM, mat3Scratch));
    gl.uniform1f(p.u.uMNowDet, nextMDet);
    setUniform1fIf(gl, p.u.uCurlScale, smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU));
    setUniform1fIf(gl, p.u.uParentCrisp, parentCrispNow());
    if (p.u.uVelBox !== undefined && p.u.uVelBox !== null) {
      const pw = (parentTex && (parentTex.w || parentTex.width || parentTex.size)) || 0;
      gl.uniform1f(p.u.uVelBox, (isVel && !multiscale && ONE_SCALE.velBox > 0 && pw > 0) ? ONE_SCALE.velBox / pw : 0);
    }
    if (p.u.uCascadeAmp !== undefined && p.u.uCascadeAmp !== null) {
      const vtInit = resolveViscosityTuning({ velFade: st.curBaseVelFade, curl: st.curBaseCurl, viscosity: st.curViscosity, simRes: SIM_RES });
      gl.uniform1f(p.u.uCascadeAmp, (plain || !multiscale) ? 0 : vtInit.cascadeScale);
    }
    gl.uniform1f(p.u.uTime, simTime);
    rt.blit(targetDbl.write.fbo, size);
    targetDbl.swap();
  }

  const baseMethods = methods(rt, () => { curHalfR = 0; curM = I3.slice(); curMDet = 1; curCinv = I3.slice(); });
  return {
    ...baseMethods,
    pressureIters: PRESSURE_ITERS,
    isSplatReady: () => !!(splatVelP && splatDyeP),
    setTuning(t = null) {
      baseMethods.setTuning(t);
      if (t) { if (typeof t.multiscale === 'boolean') multiscale = t.multiscale; }
    },
    isMultiscale: () => multiscale,
    halfR: () => curHalfR,
    childInvC: () => curCinv,
    effectivePpt(Rpx, dpr = 1) {
      if (!rt.isReady() || !st.active || !st.valid || !(curHalfR > 0) || !(Rpx > 0)) return 0;
      return ((2 * curHalfR) / DYE_RES) * Rpx * Math.max(0.5, dpr);
    },

    applySplatBatch(queue, opts = null) {
      if (!rt.isReady() || !st.active || !st.valid || !Array.isArray(queue) || queue.length === 0) return false;
      const cusps = opts && Array.isArray(opts.cusps) && opts.cusps.length > 0 ? opts.cusps : null;
      const dyeOnly = !!(opts && opts.dyeOnly);
      if (!rt.ensureSplatProgs()) return false;
      rt.setPassState();
      const { vel, dye } = rt.getFbos();
      const mNowCol = toColMajor3(curM, mat3Scratch);
      let didAny = false;
      let copyCount = 0;
      let pktCount = 0;
      let hasPush = false;

      const flushChunk = () => {
        if (pktCount <= 0 || copyCount <= 0) return;
        if (hasPush && multiscale && !dyeOnly) {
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
          rt.blit(vel.write.fbo, SIM_RES);
          vel.swap();
        }
        const useCoarseSplat = !dyeOnly && DYE_RES >= 1024 && ensureHiResSplatHelper();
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
          rt.blit(splatTmpFbo.fbo, splatRes);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(splatBlitP.prog);
          gl.uniform1i(splatBlitP.u.uSrc, splatTmpFbo.attach(0));
          gl.uniform2f(splatBlitP.u.uDstInv, 1 / DYE_RES, 1 / DYE_RES);
          rt.blit(dye.read.fbo, DYE_RES);
          gl.disable(gl.BLEND);
        } else {
          rt.blit(dye.write.fbo, DYE_RES);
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
          splatQBuf[o3] = cp.q[0]; splatQBuf[o3 + 1] = cp.q[1]; splatQBuf[o3 + 2] = cp.q[2];
          splatVRBuf[o3] = push ? cp.v[0] : 0; splatVRBuf[o3 + 1] = push ? cp.v[1] : 0; splatVRBuf[o3 + 2] = r;
          splatQRBuf[o4] = cp.q[0]; splatQRBuf[o4 + 1] = cp.q[1]; splatQRBuf[o4 + 2] = cp.q[2]; splatQRBuf[o4 + 3] = dr;
          copyCount++;
        }
        const p4 = pktCount * 4;
        const p2 = pktCount * 2;
        splatColBuf[p4] = col[0]; splatColBuf[p4 + 1] = col[1]; splatColBuf[p4 + 2] = col[2];
        splatColBuf[p4 + 3] = push ? Math.min(0.48, Math.max(-0.4, (pkt.alphaGain || 1) - 1)) : 1.0;
        splatRngBuf[p2] = start; splatRngBuf[p2 + 1] = copyCount;
        pktCount++;
      }
      if (pktCount > 0) flushChunk();
      return didAny;
    },

    syncWindow(domain, {
      M = I3, C = I3, Cinv = null, wantHalfR = 0.5, zoom = 1, parentPpt = 0,
      parentVelTex, parentDyeTex, parentDyeRes = 512, simTime = 0, dt = 1 / 60, forceFadeOut = false,
      dyeOnly = false,
    } = {}) {
      if (!flag('fluid.hypZoom') || !domain || domain.kind !== 'H' || !rt.pollReady()) {
        st.active = false; st.blendAlpha = 0; st.targetBlend = 0; st.detailTimer = 0;
        st.stateAge = MIN_DWELL_S; st.needsStepAfterShift = false;
        return false;
      }
      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      st.stateAge = Math.min(10, st.stateAge + safeDt);

      const sameDomain = st.valid && st.domainKey === domain.key;
      const sameFamily = !sameDomain && st.valid && st.active && typeof st.domainKey === 'string' && typeof domain.key === 'string'
        && st.domainKey.split('|').slice(0, 3).join('|') === domain.key.split('|').slice(0, 3).join('|');
      const gate = evaluateSyncGate(st, {
        sameOrFamily: sameDomain || sameFamily,
        wantEnter: !forceFadeOut && (zoom > ENTER_ZOOM || parentPpt > ENTER_PPT),
        wantStay: !forceFadeOut && (zoom > EXIT_ZOOM || parentPpt > EXIT_PPT || (st.stateAge < MIN_DWELL_S && (zoom > 1.04 || parentPpt > 1.22))),
        strongOverride: !forceFadeOut && (zoom >= 1.55 || parentPpt >= 1.85),
        sameDomainKey: st.domainKey === domain.key,
        dt: safeDt, tau: HYP_ZOOM_TAU_S, minDwellS: MIN_DWELL_S, targetThreshold: 0.5, fadeCutoff: 0.002, fadeCompareInclusive: true, clearValidOnFadeOut: true,
      });
      if (gate !== 'active') return gate === 'fading';

      const baseM = Array.isArray(M) && M.length === 9 ? M : I3;
      const childC = Array.isArray(C) && C.length === 9 ? C : I3;
      const childCinv = Array.isArray(Cinv) && Cinv.length === 9 ? Cinv.slice() : hypInv(childC);
      const nextM = childC === I3 ? baseM.slice() : hypMul(baseM, childC);
      const nextMDet = hypDet(nextM) < 0 ? -1 : 1;
      const wasActive = (sameDomain || sameFamily) && st.active;
      const nextHalfR = snapHypSpan(wantHalfR, (sameDomain || sameFamily) ? curHalfR : 0);
      if (st.domainKey !== domain.key) uploadDomainWalls(domain);

      const preserveFamily = sameDomain || sameFamily;
      const coldInit = !preserveFamily || !(curHalfR > 0);
      const shiftM = coldInit ? I3.slice() : findBestHypShift(curM, nextM, cachedWalls, cachedWallCount);
      const shiftDet = hypDet(shiftM) < 0 ? -1 : 1;
      const octaveChanged = preserveFamily && Math.abs(nextHalfR - curHalfR) > 1e-6;
      const shiftEps = Math.max(1e-4, 0.5 * curHalfR / Math.max(64, DYE_RES));
      const needReproject = coldInit || octaveChanged || maxAbsDiff3(shiftM, I3) > shiftEps;

      if (coldInit) {
        st.blendAlpha = 0; st.detailTimer = 0;
        if (!wasActive || st.targetBlend <= 0.5) st.stateAge = 0;
      } else {
        if (!wasActive || st.targetBlend <= 0.5) st.stateAge = 0;
        if (sameFamily) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU * 0.40);
        else if (octaveChanged && nextHalfR > curHalfR) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU * 0.60);
      }
      st.targetBlend = 1;
      const rampStep = safeDt > 0 ? 1 - Math.exp(-safeDt / HYP_ZOOM_TAU_S) : 0;
      st.blendAlpha = st.blendAlpha + (1 - st.blendAlpha) * rampStep;
      st.detailTimer = Math.min(DETAIL_TAU, st.detailTimer + safeDt);

      const prevHalfR = curHalfR;
      const wasValid = st.valid;
      st.domainKey = domain.key;
      curHalfR = nextHalfR; curM = nextM; curMDet = nextMDet; curCinv = childCinv; st.active = true;

      if (!preserveFamily) st.pendingTransition = { kind: 'init', prevSpan: wasValid ? 2 * prevHalfR : 0, newSpan: 2 * curHalfR, abrupt: false };
      else if (octaveChanged) st.pendingTransition = { kind: 'octave', prevSpan: 2 * prevHalfR, newSpan: 2 * curHalfR, abrupt: false };

      if (needReproject && parentVelTex && parentDyeTex) {
        const { vel, dye, pressure } = rt.getFbos();
        rt.setPassState();
        if (!dyeOnly) {
          runShiftInit(vel, parentVelTex, SIM_RES, coldInit, true, parentDyeRes, shiftM, shiftDet, prevHalfR, nextHalfR, nextM, nextMDet, simTime);
        } else if (coldInit) {
          rt.clearFbo(vel.read.fbo, SIM_RES);
          rt.clearFbo(vel.write.fbo, SIM_RES);
        }
        runShiftInit(dye, parentDyeTex, DYE_RES, coldInit, false, parentDyeRes, shiftM, shiftDet, prevHalfR, nextHalfR, nextM, nextMDet, simTime);
        if (coldInit) {
          rt.clearFbo(pressure.read.fbo, SIM_RES);
          rt.clearFbo(pressure.write.fbo, SIM_RES);
        }
        st.needsStepAfterShift = true;
      }
      st.valid = true;
      return true;
    },

    step({
      dt = 1 / 60, simTime = 0, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0,
      viscosity = undefined, parentVelTex, parentDyeTex, parentDyeRes = 512,
      dyeAdvect = 'maccormack', pressureIters = undefined, dyeOnly = false,
    } = {}) {
      if (!rt.isReady() || !st.active || !st.valid || !(curHalfR > 0)) return false;
      st.needsStepAfterShift = false;
      if (Number.isFinite(viscosity)) st.curViscosity = Math.max(0, Math.min(1, viscosity));
      st.curBaseVelFade = velFade;
      st.curBaseCurl = curlStrength;
      const vt = resolveViscosityTuning({ velFade, curl: curlStrength, viscosity: st.curViscosity, simRes: SIM_RES });
      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      advanceBlend(st, safeDt, HYP_ZOOM_TAU_S, DETAIL_TAU, 0.5);
      if (st.targetBlend <= 0 && st.blendAlpha <= 0.002) {
        st.blendAlpha = 0; st.active = false; st.valid = false;
        return false;
      }
      rt.setPassState();

      const iters = Number.isFinite(pressureIters) && pressureIters >= 1 ? Math.min(PRESSURE_ITERS, Math.round(pressureIters)) : PRESSURE_ITERS;
      const mNowCol = toColMajor3(curM, mat3Scratch);
      const lockFrac = lockFactorNow(st.detailTimer, DETAIL_TAU);
      const oneScaleTaper = multiscale || curHalfR >= 0.15 ? 1.0 : Math.max(0.0, Math.min(1.0, (curHalfR - 0.03) / 0.12));
      const anchorRate = (multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate) * oneScaleTaper;
      const { vel, dye } = rt.getFbos();
      const bindAnchorDye = (unit) => (parentDyeAnchorFbo ? parentDyeAnchorFbo.attach(unit) : rt.bindTex(parentDyeTex, unit));

      runZoomPdeStep({
        gl,
        rt,
        progs,
        simRes: SIM_RES,
        dyeRes: DYE_RES,
        iters,
        dt,
        velDissip: Math.pow(vt.velFade, dt * 60.0),
        dyeDissip: Math.pow(dyeFade, dt * 60.0),
        curlScale: smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU),
        vt,
        velLock: Math.min(0.85, (3.4 + 14.0 * lockFrac) * dt),
        dyeLock: Math.min(0.78, ((multiscale ? ANCHOR_LOCK : ONE_SCALE.anchorRate * oneScaleTaper) + 12.0 * lockFrac) * dt),
        anchorRate,
        simTime,
        dyeAdvect,
        multiscale,
        useOneScaleVel: true,
        onOneScaleVel: () => runShiftInit(vel, parentVelTex, SIM_RES, true, true, parentDyeRes, I3, 1, curHalfR, curHalfR, curM, curMDet, simTime, true),
        bindExtent: (u) => { gl.uniform1f(u.uHalfR, curHalfR); },
        bindAdvectVelExtent: (u) => { gl.uniform1f(u.uHalfR, curHalfR); },
        bindVorticityExtra: (u) => {
          gl.uniform1i(u.uParentVel, rt.bindTex(parentVelTex, 3));
          bindDomainUniforms(u, 4);
          gl.uniform1f(u.uHalfR, curHalfR);
          gl.uniformMatrix3fv(u.uMNow, false, mNowCol);
          gl.uniform1f(u.uMNowDet, curMDet);
        },
        bindPressureSize: (u, sz) => { gl.uniform1i(u.uRes, sz); },
        onBeforeDyeAnchor: () => {
          if (dyeOnly) return;
          if (parentDyeTex && parentDyeAnchorFbo) {
            const p = progs.shiftInitP;
            gl.useProgram(p.prog);
            gl.uniform1i(p.u.uSelf, dye.read.attach(0));
            gl.uniform1i(p.u.uParent, rt.bindTex(parentDyeTex, 1));
            bindDomainUniforms(p.u, 2);
            gl.uniform1i(p.u.uRes, anchorRes);
            gl.uniform1i(p.u.uForceInit, 1);
            gl.uniform1i(p.u.uIsVel, 0);
            gl.uniform1f(p.u.uParentRes, parentDyeRes);
            gl.uniform1f(p.u.uHalfR, curHalfR);
            gl.uniform1f(p.u.uPrevHalfR, curHalfR);
            gl.uniformMatrix3fv(p.u.uShiftM, false, IDENTITY_COL3);
            gl.uniform1f(p.u.uShiftDet, 1.0);
            gl.uniformMatrix3fv(p.u.uMNow, false, mNowCol);
            gl.uniform1f(p.u.uMNowDet, curMDet);
            setUniform1fIf(gl, p.u.uCurlScale, 0.0);
            setUniform1fIf(gl, p.u.uCascadeAmp, 0.0);
            setUniform1fIf(gl, p.u.uParentCrisp, parentCrispNow());
            setUniform1fIf(gl, p.u.uVelBox, 0);
            gl.uniform1f(p.u.uTime, simTime);
            rt.blit(parentDyeAnchorFbo.fbo, anchorRes);
          }
        },
        bindDyeAdvectExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindAnchorDye(2));
        },
        bindDyeMacCormackExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindAnchorDye(3));
          gl.uniform1i(u.uRes, DYE_RES);
        },
        dyeOnly,
      });
      return true;
    },

    dispose() {
      if (pendingBlitItem) { cleanupStagedPrograms(gl, [pendingBlitItem]); pendingBlitItem = null; }
      if (lazySplatTmpFbo) { deleteFbo(gl, lazySplatTmpFbo); lazySplatTmpFbo = null; }
      rt.dispose([splatVelP, splatDyeP, splatBlitP]);
      splatVelP = splatDyeP = splatBlitP = null;
      parentDyeAnchorFbo = splatTmpFbo = wallTex = null;
      baseMethods.invalidate();
    },
  };
}
