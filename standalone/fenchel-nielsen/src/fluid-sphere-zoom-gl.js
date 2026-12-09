// fluid-sphere-zoom-gl.js — Camera-tracked conformal stereographic tangent-plane nested
// fine-scale Navier-Stokes child solver for zoomed spherical orbifolds (*532, 532, *432, etc.).

import { defineFlag, flag } from './flags.js';
import { SHADE_FLUID_GLSL, SAMPLE_CLAMPED_GLSL } from './fluid-shaders-display.js';
import { sphereChartGeom, PEIRCE_GLSL } from './sphere-chart.js';
import { toColMajor3, det3 } from './gl-math.js';
import { ONE_SCALE } from './fluid-quality.js';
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

export const SPHERE_ZOOM_FLAG = defineFlag('fluid.sphereZoom', true, {
  desc: 'Conformal stereographic tangent-plane nested fine-scale Navier-Stokes solver for zoomed spherical orbifolds',
});

export const SPHERE_ZOOM_TAU_S = 0.26;
export const MAX_SPHERE_ZOOM_GROUP = 128;
const FOLD_LUT_RES = 128;
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const OCT_ENCODE_DECODE_GLSL = `
vec2 octEncode(vec3 p) {
  float s = abs(p.x) + abs(p.y) + abs(p.z);
  vec2 u = p.xy / max(1e-6, s);
  if (p.z < 0.0) {
    u = vec2((1.0 - abs(u.y)) * (u.x >= 0.0 ? 1.0 : -1.0),
             (1.0 - abs(u.x)) * (u.y >= 0.0 ? 1.0 : -1.0));
  }
  return 0.5 * u + 0.5;
}
vec3 octDecode(vec2 uv) {
  vec2 f = uv * 2.0 - 1.0;
  vec3 p = vec3(f.x, f.y, 1.0 - abs(f.x) - abs(f.y));
  float t = max(-p.z, 0.0);
  p.x += (p.x >= 0.0 ? -t : t);
  p.y += (p.y >= 0.0 ? -t : t);
  return normalize(p);
}
`;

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
vec2 uvToW(vec2 uv, float halfR) { return (uv * 2.0 - 1.0) * halfR; }
float lamSW(vec2 w) { return 2.0 / (1.0 + dot(w, w)); }
float lamSUv(vec2 uv, float halfR) { return lamSW(uvToW(uv, halfR)); }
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

const SAMPLE_CRISP_S_GLSL = buildSampleCrispGLSL({ fnName: 'sampleDyeCrispS', fixedCrisp: '0.45' });

const SPHERE_ZOOM_BAKE_FOLD_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uGroupTex;
uniform int uGroupCount;
uniform int uRes;
uniform vec3 uAnchorP0;
out vec4 o;
` + OCT_ENCODE_DECODE_GLSL + `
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

const SPHERE_SYM_CURL_GLSL = ZOOM_NOISE_GLSL + `
float sSymPsi(vec2 w, float freq, float t, mat3 Bnow, sampler2D foldOctTex, int useFold) {
  vec3 pWorld = normalize(Bnow * stereoToS2(w));
  if (useFold == 0) return zStreamRaw(octEncode(pWorld) * freq, t);
  vec4 f = textureLod(foldOctTex, octEncode(pWorld), 0.0);
  float detSign = f.z < 0.0 ? -1.0 : 1.0;
  float seamFade = smoothstep(0.0, 0.18, f.w);
  return detSign * seamFade * zStreamRaw(f.xy * freq, t);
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
` + OCT_ENCODE_DECODE_GLSL + SPHERE_COMMON_GLSL + SAMPLE_CRISP_S_GLSL + SPHERE_SYM_CURL_GLSL + `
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
      vec2 cn = sSymCurlNoise(w, freq, uTime, 0.004 * uHalfR, uBNow, uFoldOctTex, uUseFold);
      v += cn * (0.45 * clamp(uCascadeAmp, 0.0, 1.5));
    }
    float sp = length(v);
    if (!(sp >= 0.0)) v = vec2(0.0);
    else if (sp > 28.0) v *= 28.0 / sp;
    o = vec4(v, 0.0, 1.0);
    return;
  }

  o = uHasParentDye != 0 ? clamp(textureLod(uParentDye, pWorld, 0.0), vec4(0.0), vec4(1.0)) : vec4(0.0);
}`;

const SPHERE_ZOOM_CURL_FS = buildZoomCurlFS({ commonGlsl: SPHERE_COMMON_GLSL, lamFn: 'lamSUv' });

const SPHERE_ZOOM_VORTICITY_CASCADE_FS = buildZoomVorticityCascadeFS({
  commonGlsl: OCT_ENCODE_DECODE_GLSL + SPHERE_COMMON_GLSL,
  extraGlsl: SPHERE_SYM_CURL_GLSL,
  extraUniforms: `uniform sampler2D uFoldOctTex;\nuniform int uUseFold;\nuniform float uHalfR;\nuniform mat3 uBNow;\n`,
  coordInit: '  vec2 w = uvToW(uv, uHalfR);',
  flowRefExpr: 'max(length(vel), 0.35 * smoothstep(0.04, 0.25, dC.a))',
  cascadeBody: `      float freq = clamp(6.0 / max(0.02, uHalfR), 6.0, 180.0);
      vec2 cn = sSymCurlNoise(w, freq, uTime, 0.004 * uHalfR, uBNow, uFoldOctTex, uUseFold);`,
  hasParentVel: false,
});

const SPHERE_ZOOM_DIV_FS = buildZoomDivFS({ commonGlsl: SPHERE_COMMON_GLSL, lamFn: 'lamSUv' });
const SPHERE_ZOOM_PRESSURE_FS = buildZoomPressureFS({ sizeUniform: 'int uRes', damped: true });
const SPHERE_ZOOM_GRAD_SUB_FS = buildZoomGradSubFS({ commonGlsl: SPHERE_COMMON_GLSL, lamFn: 'lamSUv' });
const SPHERE_ZOOM_ADVECT_VEL_FS = buildZoomAdvectVelFS({ commonGlsl: SPHERE_COMMON_GLSL, lamFn: 'lamSUv' });

const S_DYE_EXTRA_UNIFORMS = `uniform int uHasParentDye;
uniform mat3 uBNow;
`;
const S_DYE_ANCHOR_UNIFORMS = `uniform float uDyeLock;
uniform float uAnchorRate;
`;

function sDyeAnchorBody(smoothTex) {
  return buildDyeAnchorBlock({
    guardAndSample: '    vec3 pWorld = normalize(uBNow * stereoToS2(uvToW(uv, uHalfR)));\n    vec4 parentCol = clamp(textureLod(uParentDye, pWorld, 0.0), vec4(0.0), vec4(1.0));',
    smoothTex,
    blurRadius: '6.0 * uTexelSize',
    edgeWidth: '0.07',
    edgeMix: '0.55',
  });
}

const SPHERE_ZOOM_ADVECT_DYE_FS = buildZoomAdvectDyeFS({
  commonGlsl: SPHERE_COMMON_GLSL,
  lamFn: 'lamSUv',
  parentSampler: 'samplerCube uParentDye',
  extraUniforms: S_DYE_EXTRA_UNIFORMS,
  anchorUniforms: S_DYE_ANCHOR_UNIFORMS,
  anchorCond: 'uAnchorParent != 0 && uHasParentDye != 0',
  anchorBody: sDyeAnchorBody('uDye'),
});

const SPHERE_ZOOM_MACCORMACK_DYE_FS = buildZoomMacCormackDyeFS({
  commonGlsl: SPHERE_COMMON_GLSL,
  lamFn: 'lamSUv',
  parentSampler: 'samplerCube uParentDye',
  sizeUniform: 'int uRes',
  extraUniforms: S_DYE_EXTRA_UNIFORMS,
  anchorUniforms: S_DYE_ANCHOR_UNIFORMS,
  anchorCond: 'uHasParentDye != 0',
  anchorBody: sDyeAnchorBody('uDyeHat'),
});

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
  o = shaded * (edge * uBlendWeight);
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
` + SPHERE_COMMON_GLSL + ZOOM_SPLAT_INK_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = (vec2(ij) + 0.5) / float(uRes), w = uvToW(uv, uHalfR);
  vec3 pWorld = normalize(uBNow * stereoToS2(w));
  vec4 cur = texelFetch(uTarget, ij, 0);
  float minR = 0.85 * (2.0 * uHalfR / float(uRes)) * lamSW(w);
  for (int p = 0; p < 8; p++) {
    if (p >= uPktCount) break;
    vec2 rng = uPktRange[p]; int i0 = int(rng.x + 0.5), i1 = int(rng.y + 0.5);
    vec4 colH = uPktColor[p];
    float isHard = colH.w >= 0.5 ? 1.0 : 0.0, wSum = 0.0;
    for (int i = 0; i < 24; i++) {
      if (i < i0 || i >= i1 || i >= uCopyCount) continue;
      vec4 pr = uSplatPR[i];
      float rEff = max(pr.w, minR); vec3 d = pWorld - pr.xyz;
      float arg = dot(d, d) / max(1e-6, rEff * rEff);
      if (isHard > 0.5) { if (arg < 1.0) wSum += 1.0 - smoothstep(0.42, 1.0, arg); }
      else if (arg < 14.0) wSum += exp(-arg);
    }
    cur = zBlendSplatInk(cur, min(1.2, wSum), colH, 0.35, 0.14);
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
    if (safeWant <= prevHalfR * 1.12 && safeWant >= prevHalfR * 0.56) return prevHalfR;
    if (prevHalfR >= MAX_HALF - 1e-6 && safeWant >= MAX_HALF * 0.56) return MAX_HALF;
  }
  const step = Math.ceil(3 * Math.log2(safeWant));
  return Math.max(MIN_HALF, Math.min(MAX_HALF, Math.pow(2, step / 3)));
}

function transpose3(M) {
  return [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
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
  const DETAIL_TAU = 0.45;
  const ENTER_ZOOM = 1.48;
  const EXIT_ZOOM = 1.24;
  const ENTER_PPT = 1.85;
  const EXIT_PPT = 1.50;
  const MIN_DWELL_S = 0.35;

  const groupData = new Float32Array(MAX_SPHERE_ZOOM_GROUP * 3 * 4);
  const progs = {};
  let bakeFoldP = null;
  let compositeP = null;
  let splatVelP = null;
  let splatDyeP = null;
  let foldOctFbo = null;
  let groupTex = null;
  let dummyCubeTex = null;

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

  const rt = createZoomRuntime(gl, {
    label: 'fluid-sphere-zoom-gl',
    coreFsList: [
      SPHERE_ZOOM_BAKE_FOLD_FS, SPHERE_ZOOM_SHIFT_INIT_FS, SPHERE_ZOOM_CURL_FS,
      SPHERE_ZOOM_VORTICITY_CASCADE_FS, SPHERE_ZOOM_DIV_FS, SPHERE_ZOOM_PRESSURE_FS,
      SPHERE_ZOOM_GRAD_SUB_FS, SPHERE_ZOOM_ADVECT_VEL_FS, SPHERE_ZOOM_ADVECT_DYE_FS,
      SPHERE_ZOOM_MACCORMACK_DYE_FS, SPHERE_ZOOM_COMPOSITE_FS,
    ],
    getSplatFsList: () => [SPHERE_ZOOM_SPLAT_VEL_FS, SPHERE_ZOOM_SPLAT_DYE_FS],
    simRes: SIM_RES,
    dyeRes: DYE_RES,
    velFmt,
    dyeFmt,
    scalarFmt,
    emptyVao,
    perf,
    staggered,
    splatBudget: 2,
    queueSplatEarly: false,
    requireReadyForSplat: false,
    onAssignCore: (c) => {
      [
        bakeFoldP, progs.shiftInitP, progs.curlP, progs.vorticityP, progs.divP, progs.pressureP,
        progs.gradSubP, progs.advectVelP, progs.advectDyeP, progs.macCormackDyeP, compositeP,
      ] = c;
    },
    onAssignSplat: (idx, compiled) => {
      if (idx === 0) splatVelP = compiled;
      else splatDyeP = compiled;
    },
    onSplatReady: () => !!(splatVelP && splatDyeP),
    onAllocateExtraFbos: () => {
      const foldFmt = lutFmt || dyeFmt;
      foldOctFbo = createSquareFbo(gl, FOLD_LUT_RES, { ...foldFmt, filter: gl.NEAREST }, gl.NEAREST);
      groupTex = createGroupTex();
      dummyCubeTex = createDummyCube();
      return { fbos: [foldOctFbo], textures: [groupTex, dummyCubeTex] };
    },
  });

  function bindCubeTex(texOrObj, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const raw = texOrObj && texOrObj.tex !== undefined ? texOrObj.tex : texOrObj;
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, raw || dummyCubeTex);
    return unit;
  }

  const { st, methods } = createZoomState({ simRes: SIM_RES, dyeRes: DYE_RES, minDwellS: MIN_DWELL_S, detailTau: DETAIL_TAU, activeCutoff: 0.005 });
  let lastEffBlend = 0, curHalfR = 0, curB = I3.slice(), curGroupCount = 1, parentVelRes = 0;
  let suppressedByMotion = false, needsResync = false;
  let multiscale = true;
  const ANCHOR_RATE = 2.6;
  const mat3Scratch = new Float32Array(9);
  const splatPRBuf = new Float32Array(24 * 4), splatV3Buf = new Float32Array(24 * 3);
  const splatColBuf = new Float32Array(8 * 4), splatRngBuf = new Float32Array(8 * 2);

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
      groupData[rowStride + o] = m[3]; groupData[rowStride + o + 1] = m[4]; groupData[rowStride + o + 2] = m[5];
      groupData[2 * rowStride + o] = m[6]; groupData[2 * rowStride + o + 1] = m[7]; groupData[2 * rowStride + o + 2] = m[8];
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
    rt.setPassState();
    gl.useProgram(bakeFoldP.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, groupTex);
    gl.uniform1i(bakeFoldP.u.uGroupTex, 0);
    gl.uniform1i(bakeFoldP.u.uGroupCount, curGroupCount);
    gl.uniform1i(bakeFoldP.u.uRes, FOLD_LUT_RES);
    gl.uniform3f(bakeFoldP.u.uAnchorP0, p0[0] / pl, p0[1] / pl, p0[2] / pl);
    rt.blit(foldOctFbo.fbo, FOLD_LUT_RES);
  }

  function runShiftInit(targetDbl, parentCubeTex, parentVelCubeTex, size, forceInit, isVel, prevHalfR, nextHalfR, prevB, nextB, simTime, plain = false) {
    const p = progs.shiftInitP;
    gl.useProgram(p.prog);
    gl.uniform1i(p.u.uSelf, targetDbl.read.attach(0));
    gl.uniform1i(p.u.uParentDye, bindCubeTex(parentCubeTex, 1));
    if (p.u.uParentVel !== undefined && p.u.uParentVel !== null) {
      gl.uniform1i(p.u.uParentVel, bindCubeTex(parentVelCubeTex, 3));
      gl.uniform1i(p.u.uHasParentVel, parentVelCubeTex ? 1 : 0);
    }
    gl.uniform1i(p.u.uFoldOctTex, foldOctFbo.attach(2));
    gl.uniform1i(p.u.uHasParentDye, parentCubeTex ? 1 : 0);
    gl.uniform1i(p.u.uUseFold, curGroupCount > 1 ? 1 : 0);
    gl.uniform1i(p.u.uRes, size);
    gl.uniform1i(p.u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(p.u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(p.u.uHalfR, nextHalfR);
    gl.uniform1f(p.u.uPrevHalfR, prevHalfR);
    gl.uniformMatrix3fv(p.u.uBNow, false, toColMajor3(nextB, mat3Scratch));
    gl.uniformMatrix3fv(p.u.uBPrev, false, toColMajor3(prevB, mat3Scratch));
    gl.uniform1f(p.u.uCurlScale, smoothCurlScale(st.blendAlpha, st.detailTimer, DETAIL_TAU));
    setUniform1fIf(gl, p.u.uVelBox, (isVel && !multiscale && ONE_SCALE.velBox > 0 && parentVelRes > 0) ? (2 * ONE_SCALE.velBox) / parentVelRes : 0);
    if (p.u.uCascadeAmp !== undefined && p.u.uCascadeAmp !== null) {
      const vtInit = resolveViscosityTuning({ velFade: st.curBaseVelFade, curl: st.curBaseCurl, viscosity: st.curViscosity, simRes: SIM_RES });
      gl.uniform1f(p.u.uCascadeAmp, (plain || !multiscale) ? 0 : vtInit.cascadeScale);
    }
    gl.uniform1f(p.u.uTime, simTime);
    rt.blit(targetDbl.write.fbo, size);
    targetDbl.swap();
  }

  const baseMethods = methods(rt, () => {
    lastEffBlend = 0; curHalfR = 0; curB = I3.slice();
    suppressedByMotion = false; needsResync = false;
  });
  return {
    ...baseMethods,
    pressureIters: PRESSURE_ITERS,
    isSplatReady: () => !!(splatVelP && splatDyeP),
    isSuppressed: () => suppressedByMotion,
    setTuning(t = null) {
      baseMethods.setTuning(t);
      if (t) { if (typeof t.multiscale === 'boolean') multiscale = t.multiscale; }
    },
    isMultiscale: () => multiscale,
    effectiveBlendWeight: () => (rt.isReady() && st.active && st.valid ? lastEffBlend : 0),
    halfR: () => curHalfR,
    basis: () => curB,
    effectivePpt(originScale, dpr = 1) {
      if (!rt.isReady() || !st.active || !st.valid || !(curHalfR > 0) || !(originScale > 0)) return 0;
      return ((2 * curHalfR) / DYE_RES) * (2 * originScale) * Math.max(0.5, dpr);
    },

    applySplatBatch(queue, opts = null) {
      if (!rt.isReady() || !st.active || !st.valid || !Array.isArray(queue) || queue.length === 0) return false;
      const dyeOnly = !!(opts && opts.dyeOnly);
      if (!rt.ensureSplatProgs()) return false;
      rt.setPassState();
      const { vel, dye } = rt.getFbos();
      const bNowCol = toColMajor3(curB, mat3Scratch);
      let didAny = false;
      let copyCount = 0;
      let pktCount = 0;
      let hasPush = false;

      const flushChunk = () => {
        if (pktCount <= 0 || copyCount <= 0) return;
        if (hasPush && multiscale && !dyeOnly) {
          gl.useProgram(splatVelP.prog);
          gl.uniform1i(splatVelP.u.uTarget, vel.read.attach(0));
          gl.uniform1i(splatVelP.u.uRes, SIM_RES);
          gl.uniform1f(splatVelP.u.uHalfR, curHalfR);
          gl.uniformMatrix3fv(splatVelP.u.uBNow, false, bNowCol);
          gl.uniform1i(splatVelP.u.uSplatCount, copyCount);
          gl.uniform4fv(splatVelP.u.uSplatPR, splatPRBuf);
          gl.uniform3fv(splatVelP.u.uSplatV3, splatV3Buf);
          rt.blit(vel.write.fbo, SIM_RES);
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
        rt.blit(dye.write.fbo, DYE_RES);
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
          splatPRBuf[o4] = cp.p[0]; splatPRBuf[o4 + 1] = cp.p[1]; splatPRBuf[o4 + 2] = cp.p[2]; splatPRBuf[o4 + 3] = dr;
          splatV3Buf[o3] = push ? cp.v[0] : 0; splatV3Buf[o3 + 1] = push ? cp.v[1] : 0; splatV3Buf[o3 + 2] = push ? cp.v[2] : 0;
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
      B = I3, wantHalfR = 0.35, zoom = 1, parentPpt = 0,
      parentVelTex = null, parentDyeTex = null, simTime = 0, dt = 1 / 60, forceFadeOut = false,
      suppress = false, dyeOnly = false,
    } = {}) {
      if (!flag('fluid.sphereZoom') || !domain || domain.kind !== 'S') {
        st.active = false; st.valid = false; st.blendAlpha = 0; lastEffBlend = 0;
        suppressedByMotion = false; needsResync = false;
        st.targetBlend = 0; st.detailTimer = 0; st.stateAge = MIN_DWELL_S;
        return false;
      }
      if (!rt.pollReady()) {
        st.active = false; st.blendAlpha = 0; lastEffBlend = 0;
        suppressedByMotion = false; needsResync = false;
        st.targetBlend = 0; st.detailTimer = 0;
        return false;
      }

      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      st.stateAge = Math.min(10, st.stateAge + safeDt);
      const sameDomain = st.valid && st.domainKey === domain.key;
      const gate = evaluateSyncGate(st, {
        sameOrFamily: sameDomain,
        wantEnter: !forceFadeOut && (zoom >= ENTER_ZOOM || parentPpt > ENTER_PPT),
        wantStay: !forceFadeOut && (zoom >= EXIT_ZOOM || parentPpt > EXIT_PPT || st.stateAge < MIN_DWELL_S),
        strongOverride: !forceFadeOut && (zoom >= 2.1 || parentPpt > 2.2),
        sameDomainKey: st.domainKey === domain.key,
        dt: safeDt, tau: SPHERE_ZOOM_TAU_S, minDwellS: MIN_DWELL_S, targetThreshold: 0.5, fadeCutoff: 0.005, fadeCompareInclusive: true, clearValidOnFadeOut: true,
      });
      if (gate !== 'active') {
        if (gate === 'inactive') {
          lastEffBlend = 0;
          suppressedByMotion = false;
          needsResync = false;
        }
        return gate === 'fading';
      }

      const nextB = Array.isArray(B) && B.length === 9 ? B.slice() : I3.slice();
      const nextHalfR = snapSphereSpan(wantHalfR, sameDomain ? curHalfR : 0);
      if (st.domainKey !== domain.key) uploadAndBakeFold(domain);

      const coldInit = !sameDomain || !(curHalfR > 0);
      const wasActive = sameDomain && st.active;
      const octaveChanged = sameDomain && Math.abs(nextHalfR - curHalfR) > 1e-6;
      const poleDot = Math.max(-1, Math.min(1, curB[2] * nextB[2] + curB[5] * nextB[5] + curB[8] * nextB[8]));
      const poleDrift = Math.acos(poleDot);
      const poleDrifted = !coldInit && poleDrift > 0.15 * curHalfR;
      const needReproject = coldInit || octaveChanged || needsResync || poleDrifted;

      if (coldInit) {
        st.blendAlpha = 0; lastEffBlend = 0; st.detailTimer = 0; st.stateAge = 0;
        suppressedByMotion = false; needsResync = false;
      } else {
        if (!wasActive || st.targetBlend <= 0.5) st.stateAge = 0;
        if (octaveChanged && nextHalfR > curHalfR) st.detailTimer = Math.min(st.detailTimer, DETAIL_TAU * 0.60);
      }
      st.targetBlend = 1;
      const rampStep = safeDt > 0 ? 1 - Math.exp(-safeDt / SPHERE_ZOOM_TAU_S) : 0;
      st.blendAlpha = st.blendAlpha + (1 - st.blendAlpha) * rampStep;
      st.detailTimer = Math.min(DETAIL_TAU, st.detailTimer + safeDt);

      const prevHalfR = curHalfR;
      const prevB = curB;
      const wasValid = st.valid;
      st.domainKey = domain.key;
      st.active = true;

      if (!sameDomain) st.pendingTransition = { kind: 'init', prevSpan: wasValid ? 2 * prevHalfR : 0, newSpan: 2 * nextHalfR, abrupt: false };
      else if (octaveChanged && !suppress) st.pendingTransition = { kind: 'octave', prevSpan: 2 * prevHalfR, newSpan: 2 * nextHalfR, abrupt: false };

      if (!coldInit && suppress) {
        suppressedByMotion = true;
        if (octaveChanged || poleDrifted) needsResync = true;
        curHalfR = prevHalfR;
        curB = prevB;
      } else {
        suppressedByMotion = false;
        if (needReproject) {
          curHalfR = nextHalfR;
          curB = nextB;
          const { vel, dye, pressure } = rt.getFbos();
          rt.setPassState();
          if (!dyeOnly) {
            runShiftInit(vel, parentDyeTex, parentVelTex, SIM_RES, coldInit, true, prevHalfR, nextHalfR, prevB, nextB, simTime);
          } else if (coldInit) {
            rt.clearFbo(vel.read.fbo, SIM_RES);
            rt.clearFbo(vel.write.fbo, SIM_RES);
          }
          runShiftInit(dye, parentDyeTex, parentVelTex, DYE_RES, coldInit, false, prevHalfR, nextHalfR, prevB, nextB, simTime);
          if (coldInit) {
            rt.clearFbo(pressure.read.fbo, SIM_RES);
            rt.clearFbo(pressure.write.fbo, SIM_RES);
          }
          needsResync = false;
          st.needsStepAfterShift = true;
        } else {
          curHalfR = prevHalfR;
          curB = prevB;
        }
      }
      st.valid = true;
      return true;
    },

    step({
      dt = 1 / 60, simTime = 0, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0,
      viscosity = undefined, parentDyeTex = null, parentVelTex = null, parentSimRes = 0,
      dyeAdvect = 'maccormack', pressureIters = undefined, dyeOnly = false, suppress = false,
    } = {}) {
      if (!rt.isReady() || !st.active || !st.valid || !(curHalfR > 0)) return false;
      if (parentSimRes > 0) parentVelRes = parentSimRes;
      st.needsStepAfterShift = false;
      if (Number.isFinite(viscosity)) st.curViscosity = Math.max(0, Math.min(1, viscosity));
      st.curBaseVelFade = velFade;
      st.curBaseCurl = curlStrength;
      const vt = resolveViscosityTuning({ velFade, curl: curlStrength, viscosity: st.curViscosity, simRes: SIM_RES });
      const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 1 / 60));
      if (safeDt > 0) {
        advanceBlend(st, safeDt, SPHERE_ZOOM_TAU_S, DETAIL_TAU, 0.5);
        if (st.targetBlend <= 0.001 && st.blendAlpha <= 0.005) {
          st.blendAlpha = 0; lastEffBlend = 0; st.active = false; st.valid = false; st.stateAge = 0;
          suppressedByMotion = false; needsResync = false;
          return false;
        }
      }
      if (suppressedByMotion || suppress) {
        suppressedByMotion = true;
        needsResync = true;
        return false;
      }
      rt.setPassState();

      const iters = Number.isFinite(pressureIters) && pressureIters >= 1 ? Math.min(PRESSURE_ITERS, Math.round(pressureIters)) : PRESSURE_ITERS;
      const bNowCol = toColMajor3(curB, mat3Scratch);
      const lockFrac = lockFactorNow(st.detailTimer, DETAIL_TAU);
      const anchorRate = multiscale ? ANCHOR_RATE : ONE_SCALE.anchorRate;
      const { vel } = rt.getFbos();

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
        velLock: Math.min(0.85, (1.8 + 12.0 * lockFrac) * dt),
        dyeLock: Math.min(0.78, (anchorRate + 12.0 * lockFrac) * dt),
        anchorRate,
        simTime,
        dyeAdvect,
        multiscale,
        useOneScaleVel: !!parentVelTex,
        onOneScaleVel: () => runShiftInit(vel, parentDyeTex, parentVelTex, SIM_RES, true, true, curHalfR, curHalfR, curB, curB, simTime, true),
        bindExtent: (u) => { gl.uniform1f(u.uHalfR, curHalfR); },
        bindAdvectVelExtent: (u) => { gl.uniform1f(u.uHalfR, curHalfR); },
        bindVorticityExtra: (u) => {
          gl.uniform1i(u.uFoldOctTex, foldOctFbo.attach(3));
          gl.uniform1i(u.uUseFold, curGroupCount > 1 ? 1 : 0);
          gl.uniform1f(u.uHalfR, curHalfR);
          gl.uniformMatrix3fv(u.uBNow, false, bNowCol);
        },
        bindPressureSize: (u, sz) => { gl.uniform1i(u.uRes, sz); },
        bindDyeAdvectExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindCubeTex(parentDyeTex, 2));
          gl.uniform1i(u.uHasParentDye, parentDyeTex ? 1 : 0);
          gl.uniformMatrix3fv(u.uBNow, false, bNowCol);
        },
        bindDyeMacCormackExtra: (u) => {
          gl.uniform1i(u.uParentDye, bindCubeTex(parentDyeTex, 3));
          gl.uniform1i(u.uHasParentDye, parentDyeTex ? 1 : 0);
          gl.uniform1i(u.uRes, DYE_RES);
          gl.uniformMatrix3fv(u.uBNow, false, bNowCol);
        },
        dyeOnly,
      });
      return true;
    },

    composite({
      targetFbo = null, wPx, hPx, W, H, cx, cy, Rpx, curDpr = 1, chart = 'globe', zoom = 1,
      dark = false, picToDom = null, simTime = 0, filter = 0, open = 0,
      motionAlpha = -1, nTaps = -1, activePlay = false,
    } = {}) {
      if (!rt.isReady() || !st.active || !st.valid || !(curHalfR > 0) || !(st.blendAlpha > 0.002)) { lastEffBlend = 0; return false; }
      let motionFade = 1;
      if (motionAlpha >= 0 || nTaps >= 0) {
        if (activePlay) {
          if (motionAlpha > 0.78) motionFade = Math.max(0, 1 - Math.min(1, (motionAlpha - 0.78) / 0.22));
        } else if (nTaps >= 6 || motionAlpha > 0.45) {
          const tapOver = nTaps >= 6 ? Math.max(0, (nTaps - 5) / 3) : 0;
          const mOver = Math.max(tapOver, Math.max(0, motionAlpha - 0.45) / 0.40);
          motionFade = Math.max(0, 1 - Math.min(1, mOver));
        }
      } else if (open > 1.35) {
        motionFade = Math.max(0, 1 - Math.min(1, (open - 1.35) / 0.45));
      }
      const effWeight = st.blendAlpha * motionFade;
      if (effWeight <= 0.002) {
        lastEffBlend = 0;
        if (!activePlay && motionFade <= 0.01) suppressedByMotion = true;
        return false;
      }
      suppressedByMotion = false;

      const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
      const V = (picToDom && picToDom.view) || I3;
      const { dye } = rt.getFbos();

      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
      gl.viewport(0, 0, wPx, hPx);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(rt.vao);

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
      gl.uniformMatrix3fv(compositeP.u.uPicToDom, false, toColMajor3(transpose3(V), mat3Scratch));
      gl.uniformMatrix3fv(compositeP.u.uBInv, false, toColMajor3(transpose3(curB), mat3Scratch));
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
      rt.dispose([splatVelP, splatDyeP]);
      splatVelP = splatDyeP = null;
      foldOctFbo = groupTex = dummyCubeTex = null;
      baseMethods.invalidate();
    },
  };
}
