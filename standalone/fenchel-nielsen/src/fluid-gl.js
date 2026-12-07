// fluid-gl.js — WebGL2 symmetric Navier–Stokes fluid simulator & chart-aware renderer
// for hyperbolic orbifolds (Dirichlet fold LUTs + wall UBO) and flat 2222 (p2 torus),
// supporting Poincaré disc, upper half-plane, and Klein disc charts.

import { chartGeom } from './chart.js';
import { sphereChartGeom, PEIRCE_GLSL, PEIRCE_TILE, PEIRCE_PERIOD } from './sphere-chart.js';
import { euclidChartGeom, euclidSubtype, defaultRiemannView, clampLpPanY, RING_KAPPA, EUCLID_RING_COPIES } from './euclid-chart.js';
import { defineFlag, flag } from './flags.js';
import { knob, knobDefs } from './knobs.js';
import {
  createSphereFluidGL,
  SPHERE_SIM_RES_DESKTOP,
  SPHERE_SIM_RES_PHONE,
  SPHERE_DYE_RES_DESKTOP,
  SPHERE_DYE_RES_PHONE,
} from './fluid-sphere-gl.js';
import { createFluidCuspGL } from './fluid-cusp-gl.js';
import { createFluidZoomGL } from './fluid-zoom-gl.js';
import { createFluidHypZoomGL } from './fluid-hyp-zoom-gl.js';
import { createFluidBloomPass } from './fluid-bloom-gl.js';
import { unimodularLatticeRemap } from './fluid-domain.js';
import { so21StepToPSU, genLog, psuMaxTravel, SRGB_LINEAR_GLSL } from '../../two-features-two-handles/src/motion-60hz.js';

export const MAX_FLUID_WALLS = 48;
export const MAX_SPLAT_COPIES = 12;
export const MAX_BATCH_COPIES = 64;
export const MAX_BATCH_JETS = 12;

defineFlag('fluid.batchSplat', true, { desc: 'Batch multi-jet velocity and dye splats into 1 vel + 1 dye pass with fused symmetry sync' });
defineFlag('fluid.fusePasses', true, { desc: 'Fuse clearP and fold-LUT symmetry sync passes into simulation shaders' });
defineFlag('fluid.fastDisplay', true, { desc: 'Optimized mode-specialized DISPLAY_FS with disc/UHP bounding mesh, tile clear, inradius early-out, and static uvDom cache' });
defineFlag('fluid.fastDomainBake', true, { desc: 'Accelerate BAKE_FOLD_LUT_FS and REMAP_FS using inradius early-out and prior fold LUT' });
defineFlag('fluid.fastShutter', true, { desc: 'Zero-array dual-point differential hyperbolic shutter with convexity fast path, incremental marching, bilinear shutter sampling, and adaptive tap scaling' });

const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

// A rosette's fluid (fluid-domain.js: a group that keeps one point of the plane and has no translation; his ask of
// Sat 5 Dec 2026) lives on ONE square of the plane, its point in the middle. It has no torus to go round: what flows
// off is gone, as on a plane with no end. uRosette.x > 0 says the domain is one (0 on every other), and is where the
// fluid ends: a radius about the square's middle, in the square's own measure (its side is 1). uRosette.y is where the
// ink begins to thin on its way out, and uRosette.z how much of it goes in one step at the very end. Beyond the
// radius nothing is kept, so the square's corners, where the turns of a rosette do not fit the square, hold nothing.
// The flow slows over the stretch where the ink thins (it was from 0.8 of the radius): the picture is kept inside
// that stretch, and what it shows flows freely (his note of Sat 5 Dec 2026, 17:03: a plane, not a circle).
const ROSETTE_GLSL = `
uniform vec3 uRosette;
float rosetteFlow(vec2 uv) {
  float r = length(uv - 0.5);
  return r >= uRosette.x ? 0.0 : 1.0 - 0.12 * smoothstep(uRosette.y, uRosette.x, r);
}
float rosetteInk(vec2 uv) {
  float r = length(uv - 0.5);
  if (r >= uRosette.x) return 0.0;
  float s = clamp((r - uRosette.y) / max(1e-4, uRosette.x - uRosette.y), 0.0, 1.0);
  return 1.0 - uRosette.z * s * s;
}
`;

const HYP_GLSL = `
vec3 fromDisc(vec2 z) {
  float r2 = dot(z, z);
  float k = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(2.0 * z.x * k, 2.0 * z.y * k, (1.0 + r2) * k);
}
vec2 toDisc(vec3 p) {
  float k = 1.0 / max(1.0, 1.0 + p.z);
  return p.xy * k;
}
vec3 e1Vec(vec2 z) {
  float r2 = dot(z, z);
  float s = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(s * (1.0 + z.x * z.x - z.y * z.y), s * (2.0 * z.x * z.y), s * (2.0 * z.x));
}
vec3 e2Vec(vec2 z) {
  float r2 = dot(z, z);
  float s = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(s * (2.0 * z.x * z.y), s * (1.0 - z.x * z.x + z.y * z.y), s * (2.0 * z.y));
}
float mdot(vec3 a, vec3 b) {
  return a.x * b.x + a.y * b.y - a.z * b.z;
}
vec2 uvToZ(vec2 uv, vec2 domCenter, vec2 domHalf) {
  return domCenter + (uv * 2.0 - 1.0) * domHalf;
}
vec2 zToUv(vec2 z, vec2 domCenter, vec2 domHalf) {
  return clamp((z - domCenter) / (2.0 * domHalf) + 0.5, 0.001, 0.999);
}
float lamH(vec2 uv, vec2 domCenter, vec2 domHalf) {
  vec2 z = uvToZ(uv, domCenter, domHalf);
  float r2 = min(dot(z, z), 0.985);
  return 2.0 / (1.0 - r2);
}`;

const OCT_GLSL = `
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
vec2 octWrapUV(vec2 uv) {
  if (uv.x < 0.0) { uv.x = -uv.x; uv.y = 1.0 - uv.y; }
  else if (uv.x > 1.0) { uv.x = 2.0 - uv.x; uv.y = 1.0 - uv.y; }
  if (uv.y < 0.0) { uv.y = -uv.y; uv.x = 1.0 - uv.x; }
  else if (uv.y > 1.0) { uv.y = 2.0 - uv.y; uv.x = 1.0 - uv.x; }
  return clamp(uv, 0.0, 1.0);
}
void octBasis(vec3 p, out vec3 e1, out vec3 e2) {
  float d = max(1e-4, 1.0 + p.z);
  e1 = vec3(1.0 - (p.x * p.x) / d, -(p.x * p.y) / d, -p.x);
  e2 = vec3(-(p.x * p.y) / d, 1.0 - (p.y * p.y) / d, -p.y);
}
mat2 octDiffInv(vec2 uv, float h, vec3 e1, vec3 e2, out vec2 uvL, out vec2 uvR, out vec2 uvB, out vec2 uvT, out float dsAvg) {
  uvL = octWrapUV(uv - vec2(h, 0.0));
  uvR = octWrapUV(uv + vec2(h, 0.0));
  uvB = octWrapUV(uv - vec2(0.0, h));
  uvT = octWrapUV(uv + vec2(0.0, h));
  vec3 d1v = octDecode(uvR) - octDecode(uvL);
  vec3 d2v = octDecode(uvT) - octDecode(uvB);
  dsAvg = 0.25 * (length(d1v) + length(d2v));
  vec2 d1 = vec2(dot(d1v, e1), dot(d1v, e2));
  vec2 d2 = vec2(dot(d2v, e1), dot(d2v, e2));
  float detD = d1.x * d2.y - d1.y * d2.x;
  float invDet = abs(detD) > 1e-8 ? 1.0 / detD : 0.0;
  return mat2(d2.y * invDet, -d2.x * invDet, -d1.y * invDet, d1.x * invDet);
}`;

const WALL_UBO_GLSL = `
layout(std140) uniform WallBlock {
  vec4 uWallW[48];
  vec4 uWallInv0[48];
  vec4 uWallInv1[48];
  vec4 uWallInv2[48];
};`;

const BAKE_FOLD_LUT_FS = `#version 300 es
precision highp float;
precision highp int;
` + WALL_UBO_GLSL + `
uniform int uMode;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform vec4 uSymA[12];
uniform int uFrieze;
uniform int uRes;
uniform int uIsVel;
out vec4 o;
` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  if (uMode == 1) {
    if (uSymCount <= 1) {
      o = uIsVel == 0 ? vec4(uv, 1.0, 0.0) : vec4(uv, 0.0, 0.0);
      return;
    }
    // Generic off-symmetry anchor so every wallpaper/frieze group has a unique strict Voronoi cell
    vec2 pRef = vec2(0.1731, 0.3147);
    vec2 bestUv = uv;
    float bestD2 = 1e9;
    int bestK = 0;
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec2 uvk = vec2(M.x * uv.x + M.y * uv.y + t.x, M.z * uv.x + M.w * uv.y + t.y);
      uvk.x = fract(uvk.x);
      if (uFrieze == 0) uvk.y = fract(uvk.y);
      else uvk.y = clamp(uvk.y, 0.001, 0.999);
      vec2 duv = uvk - pRef;
      duv.x -= floor(duv.x + 0.5);
      if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 dc = duv.x * uE1 + duv.y * uE2;
      float d2 = dot(dc, dc);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestUv = uvk;
        bestK = k;
      }
    }
    if (bestK == 0) {
      o = uIsVel == 0 ? vec4(uv, 1.0, 0.0) : vec4(uv, 0.0, 0.0);
      return;
    }
    if (uIsVel == 0) {
      o = vec4(bestUv, 0.0, 0.0);
      return;
    }
    vec4 A = uSymA[bestK];
    float detA = A.x * A.w - A.y * A.z;
    float uIn = max(1e-4, bestUv.x);
    vec2 cs = vec2(A.x, A.z);
    float clen = length(cs);
    cs = clen > 1e-6 ? cs / clen : vec2(1.0, 0.0);
    o = vec4(detA < 0.0 ? -uIn : uIn, bestUv.y, cs.x, cs.y);
    return;
  }
  vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
  float r2Raw = dot(z, z);
  if (r2Raw >= 0.996) {
    z *= inversesqrt(r2Raw) * sqrt(0.996);
  }
  vec3 q = fromDisc(z);
  mat3 Mfold = mat3(1.0);
  float detSign = 1.0;
  int steps = 0;
  for (int step = 0; step < 48; step++) {
    if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
    float bestZn = q.z * (1.0 - 1e-5);
    int best = -1;
    for (int i = 0; i < 48; i++) {
      if (i >= uWallCount) break;
      vec3 w = uWallW[i].xyz;
      float zn = q.z * w.z - q.x * w.x - q.y * w.y;
      if (zn < bestZn) {
        bestZn = zn;
        best = i;
      }
    }
    if (best < 0) break;
    if (uIsVel == 0) {
      vec2 qxy = uWallInv0[best].xy * q.x + uWallInv1[best].xy * q.y + uWallInv2[best].xy * q.z;
      q = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
    } else {
      mat3 Ginv = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz);
      q = Ginv * q;
      q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
      Mfold = Ginv * Mfold;
      detSign *= uWallW[best].w;
    }
    steps++;
  }
  if (uIsVel == 0) {
    if (steps == 0) {
      o = vec4(uv, 1.0, 0.0);
      return;
    }
    vec2 zIn = toDisc(q);
    vec2 uvIn = zToUv(zIn, uDomCenter, uDomHalf);
    o = vec4(uvIn, 0.0, 0.0);
    return;
  }
  if (steps == 0) {
    ivec2 ij = ivec2(gl_FragCoord.xy);
    bool onBorder = (ij.x == 0 || ij.x == uRes - 1 || ij.y == 0 || ij.y == uRes - 1);
    if (r2Raw >= 0.94 || onBorder) {
      o = vec4(-2.0, 0.0, 0.0, 0.0);
    } else {
      o = vec4(uv, 0.0, 0.0);
    }
    return;
  }
  vec2 zIn = toDisc(q);
  vec2 uvIn = zToUv(zIn, uDomCenter, uDomHalf);
  vec3 w1 = Mfold * e1Vec(z);
  float c0 = mdot(w1, e1Vec(zIn));
  float s0 = mdot(w1, e2Vec(zIn));
  float clen = length(vec2(c0, s0));
  vec2 cs = clen > 1e-6 ? vec2(c0, s0) / clen : vec2(1.0, 0.0);
  o = vec4(detSign < 0.0 ? -uvIn.x : uvIn.x, uvIn.y, cs.x, cs.y);
}`;

const REMAP_FS = `#version 300 es
precision highp float;
precision highp int;
` + WALL_UBO_GLSL + `
uniform sampler2D uSrc;
uniform sampler2D uOldFoldDye;
uniform int uUseOldFold;
uniform float uOldInradiusCosh;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform vec2 uNewDomCenter;
uniform vec2 uNewDomHalf;
uniform vec2 uOldDomCenter;
uniform vec2 uOldDomHalf;
uniform int uRes;
uniform int uIsVel;
uniform int uMode;
uniform vec4 uEuclidU;
uniform mat3 uRemapM;
uniform mat3 uRemapInv;
out vec4 o;
` + HYP_GLSL + `
vec4 sampleDyeCrispClamp(sampler2D tex, vec2 uv, float res) {
  vec2 samplePos = uv * res;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(vec2(1e-5), w12);
  vec2 tc0 = (texPos1 - 1.0) / res;
  vec2 tc3 = (texPos1 + 2.0) / res;
  vec2 tc12 = (texPos1 + offset12) / res;
  float eps = 0.5 / res;
  float s0 = w0.x * w12.y;
  float s1 = w12.x * w0.y;
  float s2 = w12.x * w12.y;
  float s3 = w12.x * w3.y;
  float s4 = w3.x * w12.y;
  vec4 acc = s0 * textureLod(tex, clamp(vec2(tc0.x, tc12.y), vec2(eps), vec2(1.0 - eps)), 0.0)
           + s1 * textureLod(tex, clamp(vec2(tc12.x, tc0.y), vec2(eps), vec2(1.0 - eps)), 0.0)
           + s2 * textureLod(tex, clamp(vec2(tc12.x, tc12.y), vec2(eps), vec2(1.0 - eps)), 0.0)
           + s3 * textureLod(tex, clamp(vec2(tc12.x, tc3.y), vec2(eps), vec2(1.0 - eps)), 0.0)
           + s4 * textureLod(tex, clamp(vec2(tc3.x, tc12.y), vec2(eps), vec2(1.0 - eps)), 0.0);
  return clamp(acc / max(1e-5, s0 + s1 + s2 + s3 + s4), vec4(0.0), vec4(1.0));
}
void main() {
  if (uMode == 1) {
    if (uIsVel == 2) {
      vec4 s = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
      if (s.z >= 1.0e5) { o = s; return; }
      vec2 nuv = fract(vec2(uEuclidU.x * s.x + uEuclidU.y * s.y, uEuclidU.z * s.x + uEuclidU.w * s.y));
      o = vec4(nuv, s.z, s.w);
      return;
    }
    vec2 uv = gl_FragCoord.xy / float(uRes);
    vec2 oldUv = fract(vec2(uEuclidU.x * uv.x + uEuclidU.y * uv.y, uEuclidU.z * uv.x + uEuclidU.w * uv.y));
    o = texture(uSrc, oldUv);
    return;
  }
  if (uIsVel == 2) {
    // (the row of the sparks and the specks: where each one was on the surface, said in the new frame, and brought
    // onto the piece the ink is kept on now by that piece's own walls, which are the ones that are up for this pass:
    // the new frame may be another copy's, and the place would be off the grid)
    vec4 s = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
    if (s.z >= 1.0e5) { o = s; return; }
    vec3 qs = uRemapInv * fromDisc(uvToZ(s.xy, uOldDomCenter, uOldDomHalf));
    qs.z = sqrt(1.0 + qs.x * qs.x + qs.y * qs.y);
    for (int step = 0; step < 48; step++) {
      if (step >= uMaxFoldSteps) break;
      float bestZn = qs.z * (1.0 - 1e-5);
      int best = -1;
      for (int i = 0; i < 48; i++) {
        if (i >= uWallCount) break;
        vec3 w = uWallW[i].xyz;
        float zn = qs.z * w.z - qs.x * w.x - qs.y * w.y;
        if (zn < bestZn) {
          bestZn = zn;
          best = i;
        }
      }
      if (best < 0) break;
      vec2 qxy = uWallInv0[best].xy * qs.x + uWallInv1[best].xy * qs.y + uWallInv2[best].xy * qs.z;
      qs = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
    }
    // (off the grid as it is now, where the fluid's box leaves out the tip of a cusp or the far end of a funnel: it
    // has no place to keep, and it is laid again at its next step, as one whose time is up)
    vec2 uf = (toDisc(qs) - uNewDomCenter) / (2.0 * uNewDomHalf) + 0.5;
    if (uf.x < 0.0 || uf.x > 1.0 || uf.y < 0.0 || uf.y > 1.0) { o = vec4(0.5, 0.5, 1.0e4, s.w); return; }
    o = vec4(clamp(uf, 0.001, 0.999), s.z, s.w);
    return;
  }
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 zNew = uvToZ(uv, uNewDomCenter, uNewDomHalf);
  float r2 = dot(zNew, zNew);
  if (r2 >= 0.996) {
    zNew *= inversesqrt(r2) * sqrt(0.996);
  }
  vec3 qNew = fromDisc(zNew);
  vec3 q = uRemapM * qNew;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  if (uIsVel == 0 && uUseOldFold != 0) {
    if (q.z <= uOldInradiusCosh) {
      vec2 uvOld = zToUv(toDisc(q), uOldDomCenter, uOldDomHalf);
      o = sampleDyeCrispClamp(uSrc, uvOld, float(uRes));
      return;
    }
    vec2 z1 = toDisc(q);
    vec2 uv1 = (z1 - uOldDomCenter) / (2.0 * uOldDomHalf) + 0.5;
    if (uv1.x >= 0.002 && uv1.x <= 0.998 && uv1.y >= 0.002 && uv1.y <= 0.998) {
      vec4 f = texture(uOldFoldDye, uv1);
      vec2 uvOld = f.z > 0.5 ? uv1 : f.xy;
      o = sampleDyeCrispClamp(uSrc, uvOld, float(uRes));
      return;
    }
  }
  mat3 Mfold = uRemapM;
  float detSign = determinant(uRemapM) < 0.0 ? -1.0 : 1.0;
  for (int step = 0; step < 48; step++) {
    if (step >= uMaxFoldSteps || q.z <= uOldInradiusCosh) break;
    float bestZn = q.z * (1.0 - 1e-5);
    int best = -1;
    for (int i = 0; i < 48; i++) {
      if (i >= uWallCount) break;
      vec3 w = uWallW[i].xyz;
      float zn = q.z * w.z - q.x * w.x - q.y * w.y;
      if (zn < bestZn) {
        bestZn = zn;
        best = i;
      }
    }
    if (best < 0) break;
    if (uIsVel == 0) {
      vec2 qxy = uWallInv0[best].xy * q.x + uWallInv1[best].xy * q.y + uWallInv2[best].xy * q.z;
      q = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
    } else {
      mat3 Ginv = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz);
      q = Ginv * q;
      q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
      Mfold = Ginv * Mfold;
      detSign *= uWallW[best].w;
    }
  }
  if (uIsVel == 0) {
    vec2 zOld = toDisc(q);
    vec2 uvOld = zToUv(zOld, uOldDomCenter, uOldDomHalf);
    o = sampleDyeCrispClamp(uSrc, uvOld, float(uRes));
    return;
  }
  vec2 zOld = toDisc(q);
  vec2 uvOld = zToUv(zOld, uOldDomCenter, uOldDomHalf);
  vec2 u = texture(uSrc, uvOld).xy;
  vec3 w1 = Mfold * e1Vec(zNew);
  float c0 = mdot(w1, e1Vec(zOld));
  float s0 = mdot(w1, e2Vec(zOld));
  float clen = length(vec2(c0, s0));
  vec2 cs = clen > 1e-6 ? vec2(c0, s0) / clen : vec2(1.0, 0.0);
  vec2 outV = vec2(cs.x * u.x + cs.y * u.y, detSign * (-cs.y * u.x + cs.x * u.y));
  o = vec4(outV, 0.0, 1.0);
}`;

const SPLAT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTarget;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec2 uE1;
uniform vec2 uE2;
uniform vec3 uSplatQ[12];
uniform vec2 uSplatV[12];
uniform vec3 uSplatV3[12];
uniform int uSplatCount;
uniform float uSplatRadius;
uniform vec2 uSplatUV;
uniform vec2 uSplatVelE;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform vec4 uSymA[12];
uniform int uFrieze;
uniform float uStripHalf;
out vec4 o;
` + HYP_GLSL + OCT_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 vel = texture(uTarget, uv).xy;
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  float texSize = uMode == 1
    ? max(length(uE1), length(uE2)) / float(uRes)
    : uMode == 2
      ? 2.0 / float(uRes)
      : (2.0 * avgH / float(uRes)) * lamH(uv, uDomCenter, uDomHalf);
  float rEff = max(uSplatRadius, 1.15 * texSize);
  float r2Inv = 1.0 / max(1e-6, rEff * rEff);
  if (uMode == 1) {
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec4 A = uSymA[k];
      vec2 uvSym = vec2(M.x * uSplatUV.x + M.y * uSplatUV.y + t.x, M.z * uSplatUV.x + M.w * uSplatUV.y + t.y);
      uvSym.x = fract(uvSym.x);
      if (uFrieze == 0) uvSym.y = fract(uvSym.y);
      vec2 duv = uv - uvSym;
      duv.x -= floor(duv.x + 0.5);
      if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 d = duv.x * uE1 + duv.y * uE2;
      float w = exp(-dot(d, d) * r2Inv);
      vec2 vSym = vec2(A.x * uSplatVelE.x + A.y * uSplatVelE.y, A.z * uSplatVelE.x + A.w * uSplatVelE.y);
      vel += w * vSym;
    }
    if (uFrieze != 0) {
      vel *= smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
    }
  } else if (uMode == 2) {
    vec4 f = texelFetch(uFoldSim, ij, 0);
    if (f.x > -1.5) {
      bool isFolded = dot(f.zw, f.zw) >= 0.25;
      vec2 uvDom = isFolded ? vec2(abs(f.x), f.y) : uv;
      vec3 q = octDecode(uvDom);
      vec3 e1q, e2q;
      octBasis(q, e1q, e2q);
      vec2 vAddQ = vec2(0.0);
      for (int i = 0; i < 12; i++) {
        if (i >= uSplatCount) break;
        vec3 d = q - uSplatQ[i];
        float w = exp(-dot(d, d) * r2Inv);
        vec3 vk = uSplatV3[i];
        vAddQ += w * vec2(dot(vk, e1q), dot(vk, e2q));
      }
      if (isFolded) {
        float sigma = f.x < 0.0 ? -1.0 : 1.0;
        vAddQ = vec2(f.z * vAddQ.x + f.w * vAddQ.y, sigma * (-f.w * vAddQ.x + f.z * vAddQ.y));
      }
      vel += vAddQ;
    }
  } else {
    vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
    if (dot(z, z) < 0.996) {
      vec3 q = fromDisc(z);
      for (int i = 0; i < 12; i++) {
        if (i >= uSplatCount) break;
        vec3 qk = uSplatQ[i];
        float ch = q.z * qk.z - q.x * qk.x - q.y * qk.y;
        float w = exp(-2.0 * max(0.0, ch - 1.0) * r2Inv);
        vel += w * uSplatV[i];
      }
    }
  }
  float sp = length(vel);
  if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const SPLAT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTarget;
uniform sampler2D uFoldDye;
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec2 uE1;
uniform vec2 uE2;
uniform vec3 uSplatQ[12];
uniform int uSplatCount;
uniform vec3 uSplatColor;
uniform float uSplatRadius;
uniform float uSplatHard;
uniform vec2 uSplatUV;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform int uFrieze;
uniform float uStripHalf;
out vec4 o;
` + HYP_GLSL + OCT_GLSL + `
// How much ink a splat lays x radii-squared from its middle. A brush stroke and a jet: a bell, which has no edge. A
// well of the Jets print (uSplatHard): a disc that ends at its radius; a bell's skirt, laid again and again on fluid
// that stands still, would spread without end.
float splatW(float x) {
  return uSplatHard > 0.5 ? 1.0 - smoothstep(0.42, 1.0, x) : exp(-x);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec4 cur = texture(uTarget, uv);
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  float texSize = uMode == 1
    ? max(length(uE1), length(uE2)) / float(uRes)
    : uMode == 2
      ? 2.0 / float(uRes)
      : (2.0 * avgH / float(uRes)) * lamH(uv, uDomCenter, uDomHalf);
  float rEff = max(uSplatRadius, 0.85 * texSize);
  float r2Inv = 1.0 / max(1e-6, rEff * rEff);
  float wSum = 0.0;
  if (uMode == 1) {
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec2 uvSym = vec2(M.x * uSplatUV.x + M.y * uSplatUV.y + t.x, M.z * uSplatUV.x + M.w * uSplatUV.y + t.y);
      uvSym.x = fract(uvSym.x);
      if (uFrieze == 0) uvSym.y = fract(uvSym.y);
      vec2 duv = uv - uvSym;
      duv.x -= floor(duv.x + 0.5);
      if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 d = duv.x * uE1 + duv.y * uE2;
      wSum += splatW(dot(d, d) * r2Inv);
    }
    wSum = min(1.2, wSum);
    if (uFrieze != 0) {
      wSum *= smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
    }
  } else if (uMode == 2) {
    vec4 f = texelFetch(uFoldDye, ij, 0);
    vec2 uvDom = f.z > 0.5 ? uv : f.xy;
    vec3 q = octDecode(uvDom);
    for (int i = 0; i < 12; i++) {
      if (i >= uSplatCount) break;
      vec3 d = q - uSplatQ[i];
      wSum += splatW(dot(d, d) * r2Inv);
    }
    wSum = min(1.2, wSum);
  } else {
    vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
    if (dot(z, z) < 0.996) {
      vec3 q = fromDisc(z);
      for (int i = 0; i < 12; i++) {
        if (i >= uSplatCount) break;
        vec3 qk = uSplatQ[i];
        float ch = q.z * qk.z - q.x * qk.x - q.y * qk.y;
        wSum += splatW(2.0 * max(0.0, ch - 1.0) * r2Inv);
      }
      wSum = min(1.2, wSum);
    }
  }
  float alpha = clamp(1.0 - exp(-wSum * (uSplatHard > 0.5 ? 0.14 : 1.5)), 0.0, 1.0);
  vec3 srcRgb = clamp(uSplatColor, 0.0, 1.0) * alpha;
  vec3 nextRgb = srcRgb + cur.rgb * (1.0 - alpha);
  float nextA = alpha + cur.a * (1.0 - alpha);
  o = vec4(clamp(nextRgb, 0.0, 1.0), clamp(nextA, 0.0, 1.0));
}`;

const SPLAT_UBO_GLSL = `
layout(std140) uniform SplatBlock {
  vec4 uBatchQ[64];
  vec4 uBatchV[64];
  vec4 uJetColor[12];
  vec4 uJetRange[12];
};`;

const BATCH_SPLAT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
` + SPLAT_UBO_GLSL + `
uniform sampler2D uTarget;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
uniform int uBatchCount;
uniform int uJetCount;
uniform int uFuseSync;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uFrieze;
uniform float uStripHalf;
out vec4 o;
` + HYP_GLSL + OCT_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  if (uMode == 1) {
    bool isFolded = false;
    vec4 fE = vec4(0.0);
    vec2 uvDom = uv;
    if (uFuseSync != 0) {
      fE = texelFetch(uFoldSim, ij, 0);
      if (dot(fE.zw, fE.zw) >= 0.25) {
        isFolded = true;
        uvDom = vec2(abs(fE.x), fE.y);
      }
    }
    vec2 vel = isFolded ? texture(uTarget, uvDom).xy : texelFetch(uTarget, ij, 0).xy;
    float texSize = max(length(uE1), length(uE2)) / float(uRes);
    float minR = 1.15 * texSize;
    for (int i = 0; i < 64; i++) {
      if (i >= uBatchCount) break;
      vec4 bq = uBatchQ[i];
      float rEff = max(bq.z, minR);
      vec2 duv = uvDom - bq.xy;
      duv.x -= floor(duv.x + 0.5);
      if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 d = duv.x * uE1 + duv.y * uE2;
      float arg = dot(d, d) / max(1e-6, rEff * rEff);
      if (arg < 14.0) {
        vel += exp(-arg) * uBatchV[i].xy;
      }
    }
    if (uFrieze != 0) {
      vel *= smoothstep(0.0, 0.08, uvDom.y) * smoothstep(1.0, 0.92, uvDom.y);
    }
    float sp = length(vel);
    if (sp > 28.0) vel *= 28.0 / sp;
    if (isFolded) {
      float sigma = fE.x < 0.0 ? -1.0 : 1.0;
      vel = vec2(fE.z * vel.x + fE.w * vel.y, sigma * (-fE.w * vel.x + fE.z * vel.y));
    }
    o = vec4(vel, 0.0, 1.0);
    return;
  }
  vec4 f = texelFetch(uFoldSim, ij, 0);
  if (f.x < -1.5) {
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  bool isFolded = (uFuseSync != 0 || uMode == 2) && dot(f.zw, f.zw) >= 0.25;
  vec2 uvDom = isFolded ? vec2(abs(f.x), f.y) : uv;
  if (uMode == 2) {
    vec2 vel = isFolded ? texture(uTarget, uvDom).xy : texelFetch(uTarget, ij, 0).xy;
    float minR = 1.15 * (2.0 / float(uRes));
    vec3 q = octDecode(uvDom);
    vec3 e1q, e2q;
    octBasis(q, e1q, e2q);
    for (int i = 0; i < 64; i++) {
      if (i >= uBatchCount) break;
      vec4 bq = uBatchQ[i];
      float rEff = max(bq.w, minR);
      vec3 d = q - bq.xyz;
      float arg = dot(d, d) / max(1e-6, rEff * rEff);
      if (arg < 14.0) {
        float w = exp(-arg);
        vec3 vk = uBatchV[i].xyz;
        vel += w * vec2(dot(vk, e1q), dot(vk, e2q));
      }
    }
    float sp = length(vel);
    if (sp > 28.0) vel *= 28.0 / sp;
    if (isFolded) {
      float sigma = f.x < 0.0 ? -1.0 : 1.0;
      vel = vec2(f.z * vel.x + f.w * vel.y, sigma * (-f.w * vel.x + f.z * vel.y));
    }
    o = vec4(vel, 0.0, 1.0);
    return;
  }
  vec2 vel = isFolded ? texture(uTarget, uvDom).xy : texelFetch(uTarget, ij, 0).xy;
  vec2 z = uvToZ(uvDom, uDomCenter, uDomHalf);
  if (dot(z, z) < 0.996) {
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    float texSize = (2.0 * avgH / float(uRes)) * lamH(uvDom, uDomCenter, uDomHalf);
    float minR = 1.15 * texSize;
    vec3 q = fromDisc(z);
    for (int i = 0; i < 64; i++) {
      if (i >= uBatchCount) break;
      vec4 bq = uBatchQ[i];
      float rEff = max(bq.w, minR);
      float ch = q.z * bq.z - q.x * bq.x - q.y * bq.y;
      float arg = 2.0 * max(0.0, ch - 1.0) / max(1e-6, rEff * rEff);
      if (arg < 14.0) {
        vel += exp(-arg) * uBatchV[i].xy;
      }
    }
  }
  float sp = length(vel);
  if (sp > 28.0) vel *= 28.0 / sp;
  if (isFolded) {
    float sigma = f.x < 0.0 ? -1.0 : 1.0;
    vel = vec2(f.z * vel.x + f.w * vel.y, sigma * (-f.w * vel.x + f.z * vel.y));
  }
  o = vec4(vel, 0.0, 1.0);
}`;

const BATCH_SPLAT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
` + SPLAT_UBO_GLSL + `
uniform sampler2D uTarget;
uniform sampler2D uFoldDye;
uniform int uMode;
uniform int uRes;
uniform int uJetCount;
uniform int uFuseSync;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uFrieze;
uniform float uStripHalf;
out vec4 o;
` + HYP_GLSL + OCT_GLSL + `
float batchSplatW(float arg, float hard) {
  if (hard > 0.5) return arg < 1.0 ? (1.0 - smoothstep(0.42, 1.0, arg)) : 0.0;
  return arg < 14.0 ? exp(-arg) : 0.0;
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  if (uMode == 1) {
    bool isInterior = true;
    vec2 uvDom = uv;
    if (uFuseSync != 0) {
      vec4 fE = texelFetch(uFoldDye, ij, 0);
      if (fE.z <= 0.5) {
        isInterior = false;
        uvDom = fE.xy;
      }
    }
    vec4 cur = isInterior ? texelFetch(uTarget, ij, 0) : texture(uTarget, uvDom);
    float texSize = max(length(uE1), length(uE2)) / float(uRes);
    float minR = 0.85 * texSize;
    float friezeMask = uFrieze != 0 ? (smoothstep(0.0, 0.05, uvDom.y) * smoothstep(1.0, 0.95, uvDom.y)) : 1.0;
    for (int j = 0; j < 12; j++) {
      if (j >= uJetCount) break;
      vec4 jr = uJetRange[j];
      int iStart = int(jr.x + 0.5);
      int iEnd = int(jr.y + 0.5);
      float rEff = max(jr.w, minR);
      float r2Inv = 1.0 / max(1e-6, rEff * rEff);
      float isHard = uJetColor[j].w;
      float wSum = 0.0;
      for (int i = iStart; i < iEnd && i < 64; i++) {
        vec2 duv = uvDom - uBatchQ[i].xy;
        duv.x -= floor(duv.x + 0.5);
        if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
        vec2 d = duv.x * uE1 + duv.y * uE2;
        float arg = dot(d, d) * r2Inv;
        wSum += batchSplatW(arg, isHard);
      }
      wSum = min(1.2, wSum) * friezeMask;
      if (wSum > 1e-5) {
        float alpha = clamp(1.0 - exp(-wSum * (isHard > 0.5 ? 0.14 : 1.5)), 0.0, 1.0);
        vec3 srcRgb = clamp(uJetColor[j].rgb, 0.0, 1.0) * alpha;
        cur.rgb = clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0);
        cur.a = clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0);
      }
    }
    o = cur;
    return;
  }
  vec4 f = texelFetch(uFoldDye, ij, 0);
  bool isInterior = f.z > 0.5 || (uFuseSync == 0 && uMode == 0);
  vec2 uvDom = isInterior ? uv : f.xy;
  vec4 cur = isInterior ? texelFetch(uTarget, ij, 0) : texture(uTarget, uvDom);
  if (uMode == 2) {
    float minR = 0.85 * (2.0 / float(uRes));
    vec3 q = octDecode(uvDom);
    for (int j = 0; j < 12; j++) {
      if (j >= uJetCount) break;
      vec4 jr = uJetRange[j];
      int iStart = int(jr.x + 0.5);
      int iEnd = int(jr.y + 0.5);
      float rEff = max(jr.w, minR);
      float r2Inv = 1.0 / max(1e-6, rEff * rEff);
      float isHard = uJetColor[j].w;
      float wSum = 0.0;
      for (int i = iStart; i < iEnd && i < 64; i++) {
        vec3 d = q - uBatchQ[i].xyz;
        float arg = dot(d, d) * r2Inv;
        wSum += batchSplatW(arg, isHard);
      }
      if (wSum > 1e-5) {
        wSum = min(1.2, wSum);
        float alpha = clamp(1.0 - exp(-wSum * (isHard > 0.5 ? 0.14 : 1.5)), 0.0, 1.0);
        vec3 srcRgb = clamp(uJetColor[j].rgb, 0.0, 1.0) * alpha;
        cur.rgb = clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0);
        cur.a = clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0);
      }
    }
    o = cur;
    return;
  }
  vec2 z = uvToZ(uvDom, uDomCenter, uDomHalf);
  if (dot(z, z) < 0.996) {
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    float texSize = (2.0 * avgH / float(uRes)) * lamH(uvDom, uDomCenter, uDomHalf);
    float minR = 0.85 * texSize;
    vec3 q = fromDisc(z);
    for (int j = 0; j < 12; j++) {
      if (j >= uJetCount) break;
      vec4 jr = uJetRange[j];
      int iStart = int(jr.x + 0.5);
      int iEnd = int(jr.y + 0.5);
      float rEff = max(jr.w, minR);
      float r2Inv = 1.0 / max(1e-6, rEff * rEff);
      float isHard = uJetColor[j].w;
      float wSum = 0.0;
      for (int i = iStart; i < iEnd && i < 64; i++) {
        vec3 qk = uBatchQ[i].xyz;
        float ch = q.z * qk.z - q.x * qk.x - q.y * qk.y;
        float arg = 2.0 * max(0.0, ch - 1.0) * r2Inv;
        wSum += batchSplatW(arg, isHard);
      }
      if (wSum > 1e-5) {
        wSum = min(1.2, wSum);
        float alpha = clamp(1.0 - exp(-wSum * (isHard > 0.5 ? 0.14 : 1.5)), 0.0, 1.0);
        vec3 srcRgb = clamp(uJetColor[j].rgb, 0.0, 1.0) * alpha;
        cur.rgb = clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0);
        cur.a = clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0);
      }
    }
  }
  o = cur;
}`;

const SYNC_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform vec4 uSymA[12];
uniform int uFrieze;
out vec4 o;
` + ROSETTE_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  if (uMode == 1) {
    vec2 uv = gl_FragCoord.xy / float(uRes);
    vec2 sumV = vec2(0.0);
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec4 A = uSymA[k];
      vec2 uvk = vec2(M.x * uv.x + M.y * uv.y + t.x, M.z * uv.x + M.w * uv.y + t.y);
      uvk.x = fract(uvk.x);
      if (uFrieze == 0) uvk.y = fract(uvk.y);
      else uvk.y = clamp(uvk.y, 0.001, 0.999);
      vec2 vk = (k == 0) ? texelFetch(uVelocity, ij, 0).xy : texture(uVelocity, uvk).xy;
      sumV += vec2(A.x * vk.x + A.z * vk.y, A.y * vk.x + A.w * vk.y);
    }
    vec2 outV = sumV / float(max(1, uSymCount));
    if (uFrieze != 0) {
      outV *= smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
    }
    if (uRosette.x > 0.0) outV *= rosetteFlow(uv);
    o = vec4(outV, 0.0, 1.0);
    return;
  }
  vec4 f = texelFetch(uFoldSim, ij, 0);
  if (dot(f.zw, f.zw) < 0.25) {
    if (f.x < -1.5) {
      o = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    o = texelFetch(uVelocity, ij, 0);
    return;
  }
  float sigma = f.x < 0.0 ? -1.0 : 1.0;
  vec2 uvIn = vec2(abs(f.x), f.y);
  vec2 u = texture(uVelocity, uvIn).xy;
  vec2 outV = vec2(f.z * u.x + f.w * u.y, sigma * (-f.w * u.x + f.z * u.y));
  o = vec4(outV, 0.0, 1.0);
}`;

const SYNC_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uDye;
uniform sampler2D uFoldDye;
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform int uFrieze;
out vec4 o;
` + ROSETTE_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  if (uMode == 1) {
    vec2 uv = gl_FragCoord.xy / float(uRes);
    vec2 bestUv = uv;
    float bestD2 = 1e9;
    int bestK = 0;
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec2 uvk = vec2(M.x * uv.x + M.y * uv.y + t.x, M.z * uv.x + M.w * uv.y + t.y);
      uvk.x = fract(uvk.x);
      if (uFrieze == 0) uvk.y = fract(uvk.y);
      else uvk.y = clamp(uvk.y, 0.001, 0.999);
      vec2 duv = uvk - uDomCenter;
      duv.x -= floor(duv.x + 0.5);
      if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 dc = duv.x * uE1 + duv.y * uE2;
      float d2 = dot(dc, dc);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestUv = uvk;
        bestK = k;
      }
    }
    vec4 col = (bestK == 0) ? texelFetch(uDye, ij, 0) : texture(uDye, bestUv);
    if (uFrieze != 0) {
      col *= smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
    }
    if (uRosette.x > 0.0) col *= rosetteInk(uv);
    o = col;
    return;
  }
  vec4 f = texelFetch(uFoldDye, ij, 0);
  if (f.z > 0.5) {
    o = texelFetch(uDye, ij, 0);
    return;
  }
  o = texture(uDye, f.xy);
}`;

const CURL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
out vec4 o;
` + HYP_GLSL + OCT_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  float curl;
  if (uMode == 1) {
    vec2 vL = texture(uVelocity, uv - vec2(h, 0.0)).xy;
    vec2 vR = texture(uVelocity, uv + vec2(h, 0.0)).xy;
    vec2 vB = texture(uVelocity, uv - vec2(0.0, h)).xy;
    vec2 vT = texture(uVelocity, uv + vec2(0.0, h)).xy;
    vec2 dvdu = 0.5 * (vR - vL);
    vec2 dvdv = 0.5 * (vT - vB);
    float dvy_dx = uInv.x * dvdu.y + uInv.z * dvdv.y;
    float dvx_dy = uInv.y * dvdu.x + uInv.w * dvdv.x;
    curl = dvy_dx - dvx_dy;
  } else if (uMode == 2) {
    vec3 p = octDecode(uv);
    vec3 e1, e2;
    octBasis(p, e1, e2);
    vec2 uvL, uvR, uvB, uvT;
    float dsAvg;
    mat2 Dinv = octDiffInv(uv, h, e1, e2, uvL, uvR, uvB, uvT, dsAvg);
    vec2 vL = texture(uVelocity, uvL).xy;
    vec2 vR = texture(uVelocity, uvR).xy;
    vec2 vB = texture(uVelocity, uvB).xy;
    vec2 vT = texture(uVelocity, uvT).xy;
    vec2 g1 = Dinv * vec2(vR.x - vL.x, vT.x - vB.x);
    vec2 g2 = Dinv * vec2(vR.y - vL.y, vT.y - vB.y);
    curl = (g2.x - g1.y) * max(1e-4, dsAvg);
  } else {
    vec2 vL = texture(uVelocity, uv - vec2(h, 0.0)).xy;
    vec2 vR = texture(uVelocity, uv + vec2(h, 0.0)).xy;
    vec2 vB = texture(uVelocity, uv - vec2(0.0, h)).xy;
    vec2 vT = texture(uVelocity, uv + vec2(0.0, h)).xy;
    vec2 uvLo = vec2(0.5 * h);
    vec2 uvHi = vec2(1.0 - 0.5 * h);
    float lL = lamH(clamp(uv - vec2(h, 0.0), uvLo, uvHi), uDomCenter, uDomHalf);
    float lR = lamH(clamp(uv + vec2(h, 0.0), uvLo, uvHi), uDomCenter, uDomHalf);
    float lB = lamH(clamp(uv - vec2(0.0, h), uvLo, uvHi), uDomCenter, uDomHalf);
    float lT = lamH(clamp(uv + vec2(0.0, h), uvLo, uvHi), uDomCenter, uDomHalf);
    float lC = lamH(uv, uDomCenter, uDomHalf);
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    float sx = avgH / max(1e-4, uDomHalf.x);
    float sy = avgH / max(1e-4, uDomHalf.y);
    curl = 0.5 * (sx * (lR * vR.y - lL * vL.y) - sy * (lT * vT.x - lB * vB.x)) / (lC * lC);
  }
  o = vec4(curl, 0.0, 0.0, 1.0);
}`;

const VORTICITY_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
uniform int uFuseSync;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform float uCurlStrength;
uniform float uDt;
out vec4 o;
` + OCT_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  bool isFolded = false;
  vec4 fSim = vec4(0.0);
  if (uFuseSync != 0) {
    fSim = texelFetch(uFoldSim, ij, 0);
    if (fSim.x < -1.5) {
      o = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    if (dot(fSim.zw, fSim.zw) >= 0.25) {
      isFolded = true;
      uv = vec2(abs(fSim.x), fSim.y);
    }
  }
  float cC = texture(uCurl, uv).x;
  vec2 grad;
  if (uMode == 1) {
    float cL = abs(texture(uCurl, uv - vec2(h, 0.0)).x);
    float cR = abs(texture(uCurl, uv + vec2(h, 0.0)).x);
    float cB = abs(texture(uCurl, uv - vec2(0.0, h)).x);
    float cT = abs(texture(uCurl, uv + vec2(0.0, h)).x);
    vec2 g = 0.5 * vec2(cR - cL, cT - cB);
    grad = vec2(uInv.x * g.x + uInv.z * g.y, uInv.y * g.x + uInv.w * g.y);
  } else if (uMode == 2) {
    vec3 p = octDecode(uv);
    vec3 e1, e2;
    octBasis(p, e1, e2);
    vec2 uvL, uvR, uvB, uvT;
    float dsAvg;
    mat2 Dinv = octDiffInv(uv, h, e1, e2, uvL, uvR, uvB, uvT, dsAvg);
    float cL = abs(texture(uCurl, uvL).x);
    float cR = abs(texture(uCurl, uvR).x);
    float cB = abs(texture(uCurl, uvB).x);
    float cT = abs(texture(uCurl, uvT).x);
    grad = Dinv * vec2(cR - cL, cT - cB);
  } else {
    float cL = abs(texture(uCurl, uv - vec2(h, 0.0)).x);
    float cR = abs(texture(uCurl, uv + vec2(h, 0.0)).x);
    float cB = abs(texture(uCurl, uv - vec2(0.0, h)).x);
    float cT = abs(texture(uCurl, uv + vec2(0.0, h)).x);
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    grad = 0.5 * vec2(cR - cL, cT - cB) * vec2(avgH / max(1e-4, uDomHalf.x), avgH / max(1e-4, uDomHalf.y));
  }
  vec2 force = vec2(grad.y, -grad.x);
  float len = length(force);
  force = len > 1e-6 ? force / len : vec2(0.0);
  force *= uCurlStrength * cC * uDt;
  vec2 vel = texture(uVelocity, uv).xy + force;
  float sp = length(vel);
  if (sp > 28.0) vel *= 28.0 / sp;
  if (isFolded) {
    float sigma = fSim.x < 0.0 ? -1.0 : 1.0;
    vel = vec2(fSim.z * vel.x + fSim.w * vel.y, sigma * (-fSim.w * vel.x + fSim.z * vel.y));
  }
  o = vec4(vel, 0.0, 1.0);
}`;

const DIVERGENCE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
out vec4 o;
` + HYP_GLSL + OCT_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  float div;
  if (uMode == 1) {
    vec2 vL = texture(uVelocity, uv - vec2(h, 0.0)).xy;
    vec2 vR = texture(uVelocity, uv + vec2(h, 0.0)).xy;
    vec2 vB = texture(uVelocity, uv - vec2(0.0, h)).xy;
    vec2 vT = texture(uVelocity, uv + vec2(0.0, h)).xy;
    float uL = uInv.x * vL.x + uInv.y * vL.y;
    float uR = uInv.x * vR.x + uInv.y * vR.y;
    float vBv = uInv.z * vB.x + uInv.w * vB.y;
    float vTv = uInv.z * vT.x + uInv.w * vT.y;
    div = 0.5 * ((uR - uL) + (vTv - vBv));
  } else if (uMode == 2) {
    vec3 p = octDecode(uv);
    vec3 e1, e2;
    octBasis(p, e1, e2);
    vec2 uvL, uvR, uvB, uvT;
    float dsAvg;
    mat2 Dinv = octDiffInv(uv, h, e1, e2, uvL, uvR, uvB, uvT, dsAvg);
    vec2 vL = texture(uVelocity, uvL).xy;
    vec2 vR = texture(uVelocity, uvR).xy;
    vec2 vB = texture(uVelocity, uvB).xy;
    vec2 vT = texture(uVelocity, uvT).xy;
    vec2 g1 = Dinv * vec2(vR.x - vL.x, vT.x - vB.x);
    vec2 g2 = Dinv * vec2(vR.y - vL.y, vT.y - vB.y);
    div = g1.x + g2.y;
  } else {
    vec2 vL = texture(uVelocity, uv - vec2(h, 0.0)).xy;
    vec2 vR = texture(uVelocity, uv + vec2(h, 0.0)).xy;
    vec2 vB = texture(uVelocity, uv - vec2(0.0, h)).xy;
    vec2 vT = texture(uVelocity, uv + vec2(0.0, h)).xy;
    vec2 uvLo = vec2(0.5 * h);
    vec2 uvHi = vec2(1.0 - 0.5 * h);
    float lL = lamH(clamp(uv - vec2(h, 0.0), uvLo, uvHi), uDomCenter, uDomHalf);
    float lR = lamH(clamp(uv + vec2(h, 0.0), uvLo, uvHi), uDomCenter, uDomHalf);
    float lB = lamH(clamp(uv - vec2(0.0, h), uvLo, uvHi), uDomCenter, uDomHalf);
    float lT = lamH(clamp(uv + vec2(0.0, h), uvLo, uvHi), uDomCenter, uDomHalf);
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    float sx = avgH / max(1e-4, uDomHalf.x);
    float sy = avgH / max(1e-4, uDomHalf.y);
    div = 0.5 * (sx * (lR * vR.x - lL * vL.x) + sy * (lT * vT.y - lB * vB.y));
  }
  o = vec4(div, 0.0, 0.0, 1.0);
}`;

const CLEAR_PRESSURE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPressure;
uniform int uRes;
uniform float uValue;
out vec4 o;
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  o = vec4(uValue * texelFetch(uPressure, ij, 0).x, 0.0, 0.0, 1.0);
}`;

const PRESSURE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
uniform int uFuseSync;
uniform float uPrevScale;
uniform vec2 uDomHalf;
uniform vec3 uGinv;
out vec4 o;
` + OCT_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  if (uMode == 1) {
    if (uFuseSync != 0) {
      vec4 f = texelFetch(uFoldSim, ij, 0);
      if (dot(f.zw, f.zw) >= 0.25) {
        o = vec4(uPrevScale * texture(uPressure, vec2(abs(f.x), f.y)).x, 0.0, 0.0, 1.0);
        return;
      }
    }
    float pL = texture(uPressure, uv - vec2(h, 0.0)).x;
    float pR = texture(uPressure, uv + vec2(h, 0.0)).x;
    float pB = texture(uPressure, uv - vec2(0.0, h)).x;
    float pT = texture(uPressure, uv + vec2(0.0, h)).x;
    float diag = 0.0;
    if (abs(uGinv.y) > 1e-6) {
      float pTR = texture(uPressure, uv + vec2(h, h)).x;
      float pTL = texture(uPressure, uv + vec2(-h, h)).x;
      float pBR = texture(uPressure, uv + vec2(h, -h)).x;
      float pBL = texture(uPressure, uv + vec2(-h, -h)).x;
      diag = 0.5 * uGinv.y * (pTR - pTL - pBR + pBL);
    }
    float div = texelFetch(uDivergence, ij, 0).x;
    float denom = max(1e-6, 2.0 * (uGinv.x + uGinv.z));
    float p = (uPrevScale * (uGinv.x * (pR + pL) + uGinv.z * (pT + pB) + diag) - div) / denom;
    o = vec4(p, 0.0, 0.0, 1.0);
    return;
  }
  vec4 f = texelFetch(uFoldSim, ij, 0);
  if (dot(f.zw, f.zw) >= 0.25) {
    o = vec4(uPrevScale * texture(uPressure, vec2(abs(f.x), f.y)).x, 0.0, 0.0, 1.0);
    return;
  }
  if (f.x < -1.5) {
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float div = texelFetch(uDivergence, ij, 0).x;
  if (uMode == 2) {
    vec3 p = octDecode(uv);
    vec2 uvL = octWrapUV(uv - vec2(h, 0.0));
    vec2 uvR = octWrapUV(uv + vec2(h, 0.0));
    vec2 uvB = octWrapUV(uv - vec2(0.0, h));
    vec2 uvT = octWrapUV(uv + vec2(0.0, h));
    vec3 dL = octDecode(uvL) - p;
    vec3 dR = octDecode(uvR) - p;
    vec3 dB = octDecode(uvB) - p;
    vec3 dT = octDecode(uvT) - p;
    float wL = 1.0 / max(1e-6, dot(dL, dL));
    float wR = 1.0 / max(1e-6, dot(dR, dR));
    float wB = 1.0 / max(1e-6, dot(dB, dB));
    float wT = 1.0 / max(1e-6, dot(dT, dT));
    float pL = texture(uPressure, uvL).x;
    float pR = texture(uPressure, uvR).x;
    float pB = texture(uPressure, uvB).x;
    float pT = texture(uPressure, uvT).x;
    float pOut = (uPrevScale * (wL * pL + wR * pR + wB * pB + wT * pT) - div) / max(1e-6, wL + wR + wB + wT);
    o = vec4(pOut, 0.0, 0.0, 1.0);
    return;
  }
  float pL = texture(uPressure, uv - vec2(h, 0.0)).x;
  float pR = texture(uPressure, uv + vec2(h, 0.0)).x;
  float pB = texture(uPressure, uv - vec2(0.0, h)).x;
  float pT = texture(uPressure, uv + vec2(0.0, h)).x;
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  float sx = avgH / max(1e-4, uDomHalf.x);
  float sy = avgH / max(1e-4, uDomHalf.y);
  float sx2 = sx * sx;
  float sy2 = sy * sy;
  float p = (uPrevScale * (sx2 * (pL + pR) + sy2 * (pB + pT)) - div) / max(1e-6, 2.0 * (sx2 + sy2));
  float pC = uPrevScale * texelFetch(uPressure, ij, 0).x;
  o = vec4(mix(pC, p, 0.85), 0.0, 0.0, 1.0);
}`;

const GRAD_SUB_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
uniform int uFuseSync;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
out vec4 o;
` + HYP_GLSL + OCT_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  bool isFolded = false;
  vec4 fSim = vec4(0.0);
  if (uFuseSync != 0) {
    fSim = texelFetch(uFoldSim, ij, 0);
    if (fSim.x < -1.5) {
      o = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    if (dot(fSim.zw, fSim.zw) >= 0.25) {
      isFolded = true;
      uv = vec2(abs(fSim.x), fSim.y);
    }
  }
  vec2 vel = texture(uVelocity, uv).xy;
  if (uMode == 1) {
    float pL = texture(uPressure, uv - vec2(h, 0.0)).x;
    float pR = texture(uPressure, uv + vec2(h, 0.0)).x;
    float pB = texture(uPressure, uv - vec2(0.0, h)).x;
    float pT = texture(uPressure, uv + vec2(0.0, h)).x;
    vec2 grad = 0.5 * vec2(pR - pL, pT - pB);
    vel -= vec2(uInv.x * grad.x + uInv.z * grad.y, uInv.y * grad.x + uInv.w * grad.y);
  } else if (uMode == 2) {
    vec3 p = octDecode(uv);
    vec3 e1, e2;
    octBasis(p, e1, e2);
    vec2 uvL, uvR, uvB, uvT;
    float dsAvg;
    mat2 Dinv = octDiffInv(uv, h, e1, e2, uvL, uvR, uvB, uvT, dsAvg);
    float pL = texture(uPressure, uvL).x;
    float pR = texture(uPressure, uvR).x;
    float pB = texture(uPressure, uvB).x;
    float pT = texture(uPressure, uvT).x;
    vel -= Dinv * vec2(pR - pL, pT - pB);
  } else {
    float pL = texture(uPressure, uv - vec2(h, 0.0)).x;
    float pR = texture(uPressure, uv + vec2(h, 0.0)).x;
    float pB = texture(uPressure, uv - vec2(0.0, h)).x;
    float pT = texture(uPressure, uv + vec2(0.0, h)).x;
    vec2 grad = 0.5 * vec2(pR - pL, pT - pB);
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    vec2 scaledGrad = vec2(grad.x * (avgH / max(1e-4, uDomHalf.x)), grad.y * (avgH / max(1e-4, uDomHalf.y)));
    vel -= scaledGrad / lamH(uv, uDomCenter, uDomHalf);
  }
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  if (isFolded) {
    float sigma = fSim.x < 0.0 ? -1.0 : 1.0;
    vel = vec2(fSim.z * vel.x + fSim.w * vel.y, sigma * (-fSim.w * vel.x + fSim.z * vel.y));
  }
  o = vec4(vel, 0.0, 1.0);
}`;

const ADVECT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
uniform int uFuseSync;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform int uFrieze;
uniform float uDt;
uniform float uDissip;
out vec4 o;
` + HYP_GLSL + OCT_GLSL + ROSETTE_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  bool isFolded = false;
  vec4 fSim = vec4(0.0);
  if (uFuseSync != 0) {
    fSim = texelFetch(uFoldSim, ij, 0);
    if (fSim.x < -1.5) {
      o = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    if (dot(fSim.zw, fSim.zw) >= 0.25) {
      isFolded = true;
      uv = vec2(abs(fSim.x), fSim.y);
    }
  }
  vec2 vel = texture(uVelocity, uv).xy;
  vec2 outV;
  if (uMode == 1) {
    vec2 vUv = vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y);
    vec2 uvPrev = uv - uDt * vUv;
    if (uFrieze != 0) uvPrev.y = clamp(uvPrev.y, 0.001, 0.999);
    outV = uDissip * texture(uVelocity, uvPrev).xy;
    if (uFuseSync != 0 && uFrieze != 0) {
      outV *= smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
    }
    if (uFuseSync != 0 && uRosette.x > 0.0) outV *= rosetteFlow(gl_FragCoord.xy / float(uRes));
  } else if (uMode == 2) {
    vec3 p = octDecode(uv);
    vec3 e1, e2;
    octBasis(p, e1, e2);
    vec3 v3 = vel.x * e1 + vel.y * e2;
    float spd = length(v3);
    float ang = uDt * spd;
    outV = vel;
    if (ang > 1e-6) {
      vec3 dir = v3 / spd;
      float ca = cos(ang), sa = sin(ang);
      vec3 pPrev = normalize(ca * p - sa * dir);
      vec2 uvPrev = octEncode(pPrev);
      vec2 vPrev = texture(uVelocity, uvPrev).xy;
      vec3 e1p, e2p;
      octBasis(pPrev, e1p, e2p);
      vec3 w3 = vPrev.x * e1p + vPrev.y * e2p;
      vec3 n = cross(p, dir);
      vec3 tPrev = sa * p + ca * dir;
      vec3 wAtP = dot(w3, n) * n + dot(w3, tPrev) * dir;
      outV = vec2(dot(wAtP, e1), dot(wAtP, e2));
    }
    outV *= uDissip;
  } else {
    float lC = lamH(uv, uDomCenter, uDomHalf);
    vec2 uvPrev = clamp(uv - (uDt / (2.0 * uDomHalf * lC)) * vel, 0.001, 0.999);
    outV = uDissip * texture(uVelocity, uvPrev).xy;
  }
  float sp = length(outV);
  if (!(sp >= 0.0)) outV = vec2(0.0);
  else if (sp > 28.0) outV *= 28.0 / sp;
  if (isFolded) {
    float sigma = fSim.x < 0.0 ? -1.0 : 1.0;
    outV = vec2(fSim.z * outV.x + fSim.w * outV.y, sigma * (-fSim.w * outV.x + fSim.z * outV.y));
  }
  o = vec4(outV, 0.0, 1.0);
}`;

const ADVECT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uFoldDye;
uniform int uMode;
uniform int uRes;
uniform int uFuseSync;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform int uFrieze;
uniform float uDt;
uniform float uDissip;
uniform float uSeepRate;
uniform float uSeepCap;
uniform int uSeepReach;
out vec4 o;
` + HYP_GLSL + OCT_GLSL + ROSETTE_GLSL + `
ivec2 sampleIdx(ivec2 c, int mode, int frieze, int res) {
  if (mode == 1) {
    int x = c.x - res * int(floor(float(c.x) / float(res)));
    int y = frieze != 0 ? clamp(c.y, 0, res - 1) : (c.y - res * int(floor(float(c.y) / float(res))));
    return ivec2(x, y);
  }
  if (mode == 2) {
    if (c.x < 0) { c.x = -1 - c.x; c.y = res - 1 - c.y; }
    else if (c.x >= res) { c.x = 2 * res - 1 - c.x; c.y = res - 1 - c.y; }
    if (c.y < 0) { c.y = -1 - c.y; c.x = res - 1 - c.x; }
    else if (c.y >= res) { c.y = 2 * res - 1 - c.y; c.x = res - 1 - c.x; }
    return clamp(c, ivec2(0), ivec2(res - 1));
  }
  return clamp(c, ivec2(0), ivec2(res - 1));
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  ivec2 seepIj = ij;
  if (uFuseSync != 0) {
    vec4 fDye = texelFetch(uFoldDye, ij, 0);
    if (fDye.z <= 0.5) {
      uv = fDye.xy;
      seepIj = clamp(ivec2(floor(uv * float(uRes))), ivec2(0), ivec2(uRes - 1));
    }
  }
  vec2 vel = texture(uVelocity, uv).xy;
  vec2 uvPrev;
  if (uMode == 1) {
    vec2 vUv = vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y);
    uvPrev = uv - uDt * vUv;
    if (uFrieze != 0) uvPrev.y = clamp(uvPrev.y, 0.001, 0.999);
  } else if (uMode == 2) {
    vec3 p = octDecode(uv);
    vec3 e1, e2;
    octBasis(p, e1, e2);
    vec3 v3 = vel.x * e1 + vel.y * e2;
    float spd = length(v3);
    float ang = uDt * spd;
    vec3 pPrev = ang > 1e-6 ? normalize(cos(ang) * p - sin(ang) * (v3 / spd)) : p;
    uvPrev = octEncode(pPrev);
  } else {
    float lC = lamH(uv, uDomCenter, uDomHalf);
    uvPrev = clamp(uv - (uDt / (2.0 * uDomHalf * lC)) * vel, 0.001, 0.999);
  }
  vec4 outC = uDissip * texture(uDye, uvPrev);
  outC = clamp(outC, vec4(0.0), vec4(1.0));
  if (uSeepRate > 0.0) {
    float need = uSeepCap - outC.a;
    if (need > 0.0) {
      int s = uSeepReach;
      int d = max(1, (7 * uSeepReach + 5) / 10);
      vec4 sum = texelFetch(uDye, sampleIdx(seepIj + ivec2(s, 0), uMode, uFrieze, uRes), 0)
               + texelFetch(uDye, sampleIdx(seepIj - ivec2(s, 0), uMode, uFrieze, uRes), 0)
               + texelFetch(uDye, sampleIdx(seepIj + ivec2(0, s), uMode, uFrieze, uRes), 0)
               + texelFetch(uDye, sampleIdx(seepIj - ivec2(0, s), uMode, uFrieze, uRes), 0)
               + texelFetch(uDye, sampleIdx(seepIj + ivec2(d, d), uMode, uFrieze, uRes), 0)
               + texelFetch(uDye, sampleIdx(seepIj - ivec2(d, d), uMode, uFrieze, uRes), 0)
               + texelFetch(uDye, sampleIdx(seepIj + ivec2(d, -d), uMode, uFrieze, uRes), 0)
               + texelFetch(uDye, sampleIdx(seepIj + ivec2(-d, d), uMode, uFrieze, uRes), 0);
      float a = 0.125 * sum.a;
      if (a > 1e-4) {
        float add = min(need, uSeepRate * a);
        outC = clamp(outC + add * vec4(sum.rgb / sum.a, 1.0), vec4(0.0), vec4(1.0));
      }
    }
  }
  if (uMode == 1 && uFuseSync != 0 && uFrieze != 0) {
    outC *= smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
  }
  if (uMode == 1 && uFuseSync != 0 && uRosette.x > 0.0) outC *= rosetteInk(gl_FragCoord.xy / float(uRes));
  o = outC;
}`;

const MACCORMACK_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uDyeHat;
uniform sampler2D uFoldDye;
uniform int uMode;
uniform int uRes;
uniform int uFuseSync;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform int uFrieze;
uniform float uDt;
uniform float uDissip;
uniform float uSeepRate;
uniform float uSeepCap;
uniform int uSeepReach;
out vec4 o;
` + HYP_GLSL + OCT_GLSL + ROSETTE_GLSL + `
ivec2 sampleIdx(ivec2 c, int mode, int frieze, int res) {
  if (mode == 1) {
    int x = c.x - res * int(floor(float(c.x) / float(res)));
    int y = frieze != 0 ? clamp(c.y, 0, res - 1) : (c.y - res * int(floor(float(c.y) / float(res))));
    return ivec2(x, y);
  }
  if (mode == 2) {
    if (c.x < 0) { c.x = -1 - c.x; c.y = res - 1 - c.y; }
    else if (c.x >= res) { c.x = 2 * res - 1 - c.x; c.y = res - 1 - c.y; }
    if (c.y < 0) { c.y = -1 - c.y; c.x = res - 1 - c.x; }
    else if (c.y >= res) { c.y = 2 * res - 1 - c.y; c.x = res - 1 - c.x; }
    return clamp(c, ivec2(0), ivec2(res - 1));
  }
  return clamp(c, ivec2(0), ivec2(res - 1));
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  ivec2 seepIj = ij;
  if (uFuseSync != 0) {
    vec4 fDye = texelFetch(uFoldDye, ij, 0);
    if (fDye.z <= 0.5) {
      uv = fDye.xy;
      seepIj = clamp(ivec2(floor(uv * float(uRes))), ivec2(0), ivec2(uRes - 1));
    }
  }
  vec2 vel = texture(uVelocity, uv).xy;
  vec2 uvBack;
  vec2 uvFwd;
  if (uMode == 1) {
    vec2 stepUv = uDt * vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y);
    uvBack = uv - stepUv;
    uvFwd = uv + stepUv;
    if (uFrieze != 0) {
      uvBack.y = clamp(uvBack.y, 0.001, 0.999);
      uvFwd.y = clamp(uvFwd.y, 0.001, 0.999);
    }
  } else if (uMode == 2) {
    vec3 p = octDecode(uv);
    vec3 e1, e2;
    octBasis(p, e1, e2);
    vec3 v3 = vel.x * e1 + vel.y * e2;
    float spd = length(v3);
    float ang = uDt * spd;
    if (ang > 1e-6) {
      vec3 dir = v3 / spd;
      float ca = cos(ang), sa = sin(ang);
      uvBack = octEncode(normalize(ca * p - sa * dir));
      uvFwd = octEncode(normalize(ca * p + sa * dir));
    } else {
      uvBack = uv;
      uvFwd = uv;
    }
  } else {
    float lC = lamH(uv, uDomCenter, uDomHalf);
    vec2 stepUv = (uDt / (2.0 * uDomHalf * lC)) * vel;
    uvBack = clamp(uv - stepUv, 0.001, 0.999);
    uvFwd = clamp(uv + stepUv, 0.001, 0.999);
  }

  vec4 phi0 = texture(uDye, uv);
  vec4 phiHat = texture(uDyeHat, uv);
  vec4 phiRev = texture(uDyeHat, uvFwd);
  vec4 phiCorr = phiHat + 0.5 * (phi0 - phiRev);

  vec2 tc = uvBack * float(uRes) - 0.5;
  ivec2 b0 = ivec2(floor(tc));
  vec4 s00 = texelFetch(uDye, sampleIdx(b0, uMode, uFrieze, uRes), 0);
  vec4 s10 = texelFetch(uDye, sampleIdx(b0 + ivec2(1, 0), uMode, uFrieze, uRes), 0);
  vec4 s01 = texelFetch(uDye, sampleIdx(b0 + ivec2(0, 1), uMode, uFrieze, uRes), 0);
  vec4 s11 = texelFetch(uDye, sampleIdx(b0 + ivec2(1, 1), uMode, uFrieze, uRes), 0);
  vec4 cMin = min(min(s00, s10), min(s01, s11));
  vec4 cMax = max(max(s00, s10), max(s01, s11));

  vec4 outC = uDissip * clamp(phiCorr, cMin, cMax);
  outC = clamp(outC, vec4(0.0), vec4(1.0));
  if (uSeepRate > 0.0) {
    float need = uSeepCap - outC.a;
    if (need > 0.0) {
      int s = uSeepReach;
      int d = max(1, (7 * uSeepReach + 5) / 10);
      vec4 sum = texelFetch(uDyeHat, sampleIdx(seepIj + ivec2(s, 0), uMode, uFrieze, uRes), 0)
               + texelFetch(uDyeHat, sampleIdx(seepIj - ivec2(s, 0), uMode, uFrieze, uRes), 0)
               + texelFetch(uDyeHat, sampleIdx(seepIj + ivec2(0, s), uMode, uFrieze, uRes), 0)
               + texelFetch(uDyeHat, sampleIdx(seepIj - ivec2(0, s), uMode, uFrieze, uRes), 0)
               + texelFetch(uDyeHat, sampleIdx(seepIj + ivec2(d, d), uMode, uFrieze, uRes), 0)
               + texelFetch(uDyeHat, sampleIdx(seepIj - ivec2(d, d), uMode, uFrieze, uRes), 0)
               + texelFetch(uDyeHat, sampleIdx(seepIj + ivec2(d, -d), uMode, uFrieze, uRes), 0)
               + texelFetch(uDyeHat, sampleIdx(seepIj + ivec2(-d, d), uMode, uFrieze, uRes), 0);
      float a = 0.125 * sum.a;
      if (a > 1e-4) {
        float add = min(need, uSeepRate * a);
        outC = clamp(outC + add * vec4(sum.rgb / sum.a, 1.0), vec4(0.0), vec4(1.0));
      }
    }
  }
  if (uMode == 1 && uFuseSync != 0 && uFrieze != 0) {
    outC *= smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
  }
  if (uMode == 1 && uFuseSync != 0 && uRosette.x > 0.0) outC *= rosetteInk(gl_FragCoord.xy / float(uRes));
  o = outC;
}`;

// Ink seeps into bare ground (the Jets print; off in the Fluid print). A texel that holds less ink than uCap takes
// thin ink UNDER what it holds, in the colour of the ink a few texels round it, at most uRate of that ink a frame:
// what no stream reaches (the far side of a funnel, the top of a cusp, a line beside a mirror, the fluid's grid where
// it is too coarse to carry a stream) fills from its edge, a few texels a second, and what a stream has inked is
// left as it is.
const SEEP_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uDye;
uniform sampler2D uFoldDye;
uniform int uMode;
uniform int uRes;
uniform int uFrieze;
uniform int uFuseSync;
uniform float uRate;
uniform float uCap;
uniform int uReach;
out vec4 o;
ivec2 sampleIdx(ivec2 c, int mode, int frieze, int res) {
  if (mode == 1) {
    int x = c.x - res * int(floor(float(c.x) / float(res)));
    int y = frieze != 0 ? clamp(c.y, 0, res - 1) : (c.y - res * int(floor(float(c.y) / float(res))));
    return ivec2(x, y);
  }
  if (mode == 2) {
    if (c.x < 0) { c.x = -1 - c.x; c.y = res - 1 - c.y; }
    else if (c.x >= res) { c.x = 2 * res - 1 - c.x; c.y = res - 1 - c.y; }
    if (c.y < 0) { c.y = -1 - c.y; c.x = res - 1 - c.x; }
    else if (c.y >= res) { c.y = 2 * res - 1 - c.y; c.x = res - 1 - c.x; }
    return clamp(c, ivec2(0), ivec2(res - 1));
  }
  return clamp(c, ivec2(0), ivec2(res - 1));
}
vec4 tap(ivec2 c) {
  return texelFetch(uDye, sampleIdx(c, uMode, uFrieze, uRes), 0);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  bool folded = false;
  vec2 uvFold = vec2(0.0);
  if (uFuseSync != 0) {
    vec4 fDye = texelFetch(uFoldDye, ij, 0);
    if (fDye.z <= 0.5) {
      folded = true;
      uvFold = fDye.xy;
      ij = clamp(ivec2(floor(uvFold * float(uRes))), ivec2(0), ivec2(uRes - 1));
    }
  }
  vec4 cur = folded ? texture(uDye, uvFold) : texelFetch(uDye, ij, 0);
  float need = uCap - cur.a;
  if (need <= 0.0) { o = cur; return; }
  int s = uReach;
  int d = max(1, (7 * uReach + 5) / 10);
  vec4 sum = tap(ij + ivec2(s, 0)) + tap(ij - ivec2(s, 0)) + tap(ij + ivec2(0, s)) + tap(ij - ivec2(0, s))
    + tap(ij + ivec2(d, d)) + tap(ij - ivec2(d, d)) + tap(ij + ivec2(d, -d)) + tap(ij + ivec2(-d, d));
  float a = 0.125 * sum.a;
  if (a <= 1e-4) { o = cur; return; }
  float add = min(need, uRate * a);
  vec4 outC = clamp(cur + add * vec4(sum.rgb / sum.a, 1.0), vec4(0.0), vec4(1.0));
  if (uMode == 1 && uFuseSync != 0 && uFrieze != 0) {
    float v = gl_FragCoord.y / float(uRes);
    outC *= smoothstep(0.0, 0.05, v) * smoothstep(1.0, 0.95, v);
  }
  o = outC;
}`;

const CUSP_DISPLAY_UNIFORMS_GLSL = `
uniform int uCuspCount;
uniform mat3 uCuspInv[4];
uniform vec2 uCuspSRange;
uniform vec2 uCuspDyeSize;
uniform sampler2D uCuspDye0;
uniform sampler2D uCuspDye1;
uniform sampler2D uCuspDye2;
uniform sampler2D uCuspDye3;`;

const CUSP_DISPLAY_GLSL = `
vec4 sampleDyeCrispRect(sampler2D tex, vec2 uv, vec2 res) {
  vec2 samplePos = uv * res;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(vec2(1e-5), w12);
  vec2 tc0 = (texPos1 - 1.0) / res;
  vec2 tc3 = (texPos1 + 2.0) / res;
  vec2 tc12 = (texPos1 + offset12) / res;
  float epsY = 0.5 / max(1.0, res.y);
  float s0 = w0.x * w12.y;
  float s1 = w12.x * w0.y;
  float s2 = w12.x * w12.y;
  float s3 = w12.x * w3.y;
  float s4 = w3.x * w12.y;
  vec4 acc = s0 * textureLod(tex, vec2(fract(tc0.x), clamp(tc12.y, epsY, 1.0 - epsY)), 0.0)
           + s1 * textureLod(tex, vec2(fract(tc12.x), clamp(tc0.y, epsY, 1.0 - epsY)), 0.0)
           + s2 * textureLod(tex, vec2(fract(tc12.x), clamp(tc12.y, epsY, 1.0 - epsY)), 0.0)
           + s3 * textureLod(tex, vec2(fract(tc12.x), clamp(tc3.y, epsY, 1.0 - epsY)), 0.0)
           + s4 * textureLod(tex, vec2(fract(tc3.x), clamp(tc12.y, epsY, 1.0 - epsY)), 0.0);
  return clamp(acc / max(1e-5, s0 + s1 + s2 + s3 + s4), vec4(0.0), vec4(1.0));
}
vec4 sampleCuspDye(int idx, vec2 uv) {
  if (uFilter == 1) {
    float epsY = 0.5 / max(1.0, uCuspDyeSize.y);
    vec2 uvc = vec2(fract(uv.x), clamp(uv.y, epsY, 1.0 - epsY));
    if (idx == 0) return clamp(textureLod(uCuspDye0, uvc, 0.0), vec4(0.0), vec4(1.0));
    if (idx == 1) return clamp(textureLod(uCuspDye1, uvc, 0.0), vec4(0.0), vec4(1.0));
    if (idx == 2) return clamp(textureLod(uCuspDye2, uvc, 0.0), vec4(0.0), vec4(1.0));
    return clamp(textureLod(uCuspDye3, uvc, 0.0), vec4(0.0), vec4(1.0));
  }
  if (idx == 0) return sampleDyeCrispRect(uCuspDye0, uv, uCuspDyeSize);
  if (idx == 1) return sampleDyeCrispRect(uCuspDye1, uv, uCuspDyeSize);
  if (idx == 2) return sampleDyeCrispRect(uCuspDye2, uv, uCuspDyeSize);
  return sampleDyeCrispRect(uCuspDye3, uv, uCuspDyeSize);
}
vec4 blendCuspInkH(vec4 base, vec3 q) {
  if (uCuspCount <= 0) return base;
  int bestC = -1;
  float bestS = -1e9;
  float bestX = 0.0;
  for (int c = 0; c < 4; c++) {
    if (c >= uCuspCount) break;
    vec3 pl = uCuspInv[c] * q;
    float den = pl.y + pl.z;
    if (den > 1e-6) {
      float y = 1.0 / den;
      float s = log(y);
      if (s > bestS) {
        bestS = s;
        bestC = c;
        bestX = pl.x * y;
      }
    }
  }
  if (bestC < 0 || bestS <= 0.60) return base;
  float epsY = 0.5 / max(1.0, uCuspDyeSize.y);
  float v = clamp((bestS - uCuspSRange.x) / max(1e-5, uCuspSRange.y - uCuspSRange.x), epsY, 1.0 - epsY);
  vec4 cInk = sampleCuspDye(bestC, vec2(fract(bestX), v));
  float w = smoothstep(0.60, 0.95, bestS);
  return mix(base, cInk, w);
}`;

// ---- The sparks of the Jets print (his ask of Sat 5 Dec 2026, with a picture of Pavel Dobryakov's fluid: "there's
// also some bright dots that are going in addition to just the regular streams"). A jet throws them off in a flash.
// They ride the flow as the ink does, with a push of their own that dies away in a quarter of a second, on the piece
// of the surface the ink is kept on, and are drawn over the ink. Where each is, is kept in a texture SPARK_N texels
// long: (u, v) on the ink's grid, its age in seconds (SPARK_DEAD: there is none), and 8 e + the direction of its
// push, e being the number of what threw it (64 more once the push is spent). What differs from one to the next (how
// long it lives, how hard it is thrown, how large it is) comes from its place in the row, so that nothing else is kept.
export const SPARK_N = 512;
export const SPARK_EMITTERS = 40;
const SPARK_DEAD = 1.0e6;
/** At the end of a rosette's fluid this part of the ink goes in one step (and less further in: rosetteInk). */
const ROSETTE_INK_OUT = 0.035;
/** How long the spark in the slot `i` lives, as a part of the engine's `life` (the shaders say the same). */
export const sparkLifePart = (i) => 0.55 + 0.9 * ((i * 0.6180339887) % 1);
/** The sparks' look as the engine opens with it (setSparkLook says what each number is). */
export const SPARK_LOOK = { life: 1.6, tau: 0.25, size: 1, trail: 0.7, halo: 0.2, show: 1 };

// ---- The specks of the Jets print (his note of Sat 5 Dec 2026, 17:22: "maybe there should be some shining pieces
// which are persistent. They're just, they're just affected by the turbulent flow, but they're like little solid
// specks which are floating in the liquid"). They are kept in the sparks' row, after the sparks: (u, v) on the ink's
// grid, an age in seconds (under 0: it has not come yet), and how many times it has been laid. A speck has no push
// of its own: the flow carries it, and nothing else moves it. It stays a long while (`life`, more or less from one
// to the next), goes out softly, and comes up again at another place on the piece of the surface the ink is kept
// on; one that the flow carries off the end of what is kept is laid again at once. It is drawn small and whole over
// the ink, as bright where it rests as where it runs, and now and then it glints.
export const SPECK_N = 48;
const SPARK_ROW = SPARK_N + SPECK_N;
/** The specks as the engine opens: none (the page asks for them in the Jets; setSpecks says what each number is). */
export const SPECK_LOOK = { n: 0, life: 40, size: 0.011, rest: 0.7, halo: 0.3, tint: [1, 0.97, 0.86] };
/** How long the speck k stays, as a part of the engine's `life` (the shaders say the same). */
export const speckLifePart = (k) => 0.7 + 0.6 * ((k * 0.6180339887) % 1);

const SPARK_UPDATE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uState;
uniform sampler2D uVelocity;
uniform sampler2D uFoldDye;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uFrieze;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform float uDt;
uniform float uLife;
uniform float uKickTau;
uniform vec3 uRosette;
uniform float uKick[${SPARK_EMITTERS}];
uniform int uSpeckFrom;
uniform float uSpecks;
uniform float uSpeckLife;
uniform float uSeed;
uniform int uWallCount;
out vec4 o;
` + WALL_UBO_GLSL + HYP_GLSL + `
// (where the speck k is laid the g-th time: one of a run of places that fills the square evenly)
vec2 speckSeat(float k, float g) {
  float n = k + 1.0 + ${SPECK_N}.0 * g;
  return fract(vec2(0.7548776662, 0.5698402910) * n + vec2(uSeed, 0.37 + uSeed));
}
void speck(float k, vec4 s) {
  if (k >= uSpecks) { o = vec4(0.0, 0.0, 1.0e6, 0.0); return; }
  float life = uSpeckLife * (0.7 + 0.6 * fract(k * 0.6180339887));
  bool fresh = s.z >= 1.0e5;
  float age = fresh ? 0.0 : s.z + uDt;
  float g = fresh ? 0.0 : s.w;
  vec2 uv = s.xy;
  bool lay = fresh || age >= life;
  if (!lay && age > 0.0) {
    // (the flow carries it, as it carries the ink)
    vec2 vel = texture(uVelocity, uv).xy;
    if (uMode == 1) {
      uv += uDt * vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y);
      if (uRosette.x > 0.0 && length(uv - 0.5) >= uRosette.x) lay = true;
      uv.x = fract(uv.x);
      if (uFrieze == 0) uv.y = fract(uv.y);
      else if (uv.y < 0.04 || uv.y > 0.96) lay = true;
    } else {
      float lC = lamH(uv, uDomCenter, uDomHalf);
      uv += (uDt / (2.0 * uDomHalf * lC)) * vel;
      vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
      if (uv.x < 0.003 || uv.x > 0.997 || uv.y < 0.003 || uv.y > 0.997 || dot(z, z) > 0.985) lay = true;
    }
  }
  if (lay) {
    // (the first time it waits a moment of its own, so that they do not all come at once; after that it is laid
    // at once, and comes up softly)
    g = fresh ? 0.0 : mod(g + 1.0, 61.0);
    age = fresh ? -0.2 - 2.8 * fract(k * 0.7548776662 + uSeed) : 0.0;
    vec2 h = speckSeat(k, g);
    bool bad = false;
    if (uMode == 1) {
      uv = h;
      if (uFrieze != 0) uv.y = 0.12 + 0.76 * h.y;
      if (uRosette.x > 0.0 && length(uv - 0.5) >= uRosette.y) bad = true;
    } else {
      uv = 0.02 + 0.96 * h;
      vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
      if (dot(z, z) > 0.9) bad = true;
    }
    // (no ground for it there: in the next step it tries the next of its places)
    if (bad) { o = vec4(0.5, 0.5, life + 1.0, g); return; }
  }
  // (beside the piece of the surface the ink is kept on: it is at the place there that is the same)
  ivec2 tj = clamp(ivec2(floor(uv * float(uRes))), ivec2(0), ivec2(uRes - 1));
  vec4 f = texelFetch(uFoldDye, tj, 0);
  if (f.z <= 0.5) {
    // (its cell of the grid lies off the piece the ink is kept on. The table has where the cell's middle belongs,
    // which is up to a cell from where the speck does: on the hyperbolic plane the place itself is brought onto
    // the piece by the walls, so that a speck by the edge keeps its place to the hair when a slider moves the edge)
    vec2 back = f.xy;
    if (uMode == 0 && uWallCount > 0) {
      vec3 q = fromDisc(uvToZ(uv, uDomCenter, uDomHalf));
      for (int step = 0; step < 48; step++) {
        float bestZn = q.z * (1.0 - 1e-5);
        int best = -1;
        for (int i = 0; i < 48; i++) {
          if (i >= uWallCount) break;
          vec3 w = uWallW[i].xyz;
          float zn = q.z * w.z - q.x * w.x - q.y * w.y;
          if (zn < bestZn) {
            bestZn = zn;
            best = i;
          }
        }
        if (best < 0) break;
        vec2 qxy = uWallInv0[best].xy * q.x + uWallInv1[best].xy * q.y + uWallInv2[best].xy * q.z;
        q = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
      }
      vec2 u2 = (toDisc(q) - uDomCenter) / (2.0 * uDomHalf) + 0.5;
      if (u2.x > 0.0 && u2.x < 1.0 && u2.y > 0.0 && u2.y < 1.0) back = u2;
    }
    uv = back;
  }
  o = vec4(uv, age, g);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uState, ij, 0);
  if (ij.x >= uSpeckFrom) { speck(float(ij.x - uSpeckFrom), s); return; }
  if (s.z >= 1.0e5) { o = s; return; }
  float slot = float(ij.x);
  float life = uLife * (0.55 + 0.9 * fract(slot * 0.6180339887));
  float age = s.z + uDt;
  if (age >= life) { o = vec4(s.xy, 1.0e6, s.w); return; }
  float ef = floor(s.w / 8.0);
  float th = s.w - 8.0 * ef;
  vec2 uv = s.xy;
  vec2 vel = texture(uVelocity, uv).xy;
  bool kicking = ef < 63.5;
  if (kicking) {
    float m = uKick[int(ef + 0.5)] * (0.35 + 0.95 * fract(slot * 0.7548776662)) * exp(-s.z / uKickTau);
    vel += m * vec2(cos(th), sin(th));
  }
  if (uMode == 1) {
    uv += uDt * vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y);
    if (uRosette.x > 0.0 && length(uv - 0.5) >= uRosette.x) { o = vec4(s.xy, 1.0e6, s.w); return; }
    uv.x = fract(uv.x);
    if (uFrieze == 0) uv.y = fract(uv.y);
    else if (uv.y < 0.04 || uv.y > 0.96) { o = vec4(s.xy, 1.0e6, s.w); return; }
  } else {
    float lC = lamH(uv, uDomCenter, uDomHalf);
    uv += (uDt / (2.0 * uDomHalf * lC)) * vel;
    vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
    if (uv.x < 0.003 || uv.x > 0.997 || uv.y < 0.003 || uv.y > 0.997 || dot(z, z) > 0.985) { o = vec4(s.xy, 1.0e6, s.w); return; }
  }
  ivec2 tj = clamp(ivec2(floor(uv * float(uRes))), ivec2(0), ivec2(uRes - 1));
  vec4 f = texelFetch(uFoldDye, tj, 0);
  if (f.z <= 0.5) {
    // it has left the piece of the surface the ink is kept on: it goes on from the place there that is the same,
    // and what is left of its push is turned as the surface is (the table of the flow's images says how)
    vec4 g = texture(uFoldSim, uv);
    uv = f.xy;
    if (kicking) {
      if (dot(g.zw, g.zw) >= 0.25) {
        float ph = atan(g.w, g.z);
        th = mod(g.x < 0.0 ? ph - th : th + ph, 6.283185307179586);
      } else {
        ef += 64.0;
      }
    }
  }
  o = vec4(uv, age, 8.0 * ef + th);
}`;

const SPARK_DRAW_VS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uState;
uniform int uMode;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform float uLife;
uniform float uScale;
uniform float uSigma;
uniform float uGain;
uniform vec4 uTint[${SPARK_EMITTERS}];
uniform float uRad[${SPARK_EMITTERS}];
uniform int uSpeckFrom;
uniform float uSpecks;
uniform float uSpeckLife;
uniform vec4 uSpeckTint;
uniform float uSpeckRad;
uniform float uSpeckHalo;
uniform float uTime;
uniform vec3 uRosette;
uniform int uFrieze;
out vec4 vCol;
out float vSize;
out float vInvRho;
out float vWhole;
` + HYP_GLSL + `
void main() {
  vec4 s = texelFetch(uState, ivec2(gl_VertexID, 0), 0);
  if (gl_VertexID >= uSpeckFrom) {
    // (a speck: small and whole, and there for a long while. It comes and it goes softly, the last of them is as
    // much there as the count's part says, it thins where the ink does, at the end of a rosette, at the edge of a
    // strip and by the rim of the disc; and it glints, each in a time of its own.)
    float k = float(gl_VertexID - uSpeckFrom);
    float lifeK = uSpeckLife * (0.7 + 0.6 * fract(k * 0.6180339887));
    float b = clamp(uSpecks - k, 0.0, 1.0) * smoothstep(0.0, 1.2, s.z) * (1.0 - smoothstep(lifeK - 2.0, lifeK, s.z));
    float rim = 1.0;
    if (uMode == 1) {
      if (uRosette.x > 0.0) b *= 1.0 - smoothstep(uRosette.y, uRosette.x, length(s.xy - 0.5));
      if (uFrieze != 0) b *= smoothstep(0.04, 0.12, s.y) * (1.0 - smoothstep(0.88, 0.96, s.y));
    } else {
      vec2 zk = uvToZ(s.xy, uDomCenter, uDomHalf);
      rim = 1.0 - dot(zk, zk);
      b *= smoothstep(0.015, 0.08, rim);
    }
    // (a speck is whole out to two thirds of its radius, a solid thing; the ring of its glint is soft all through)
    vWhole = uSpeckHalo > 0.5 ? 0.05 : 0.66;
    if (!(b > 0.0)) {
      gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
      gl_PointSize = 1.0;
      vCol = vec4(0.0);
      vSize = 1.0;
      vInvRho = 1.0;
      return;
    }
    float r3k = fract(k * 0.5698402910);
    float glint = pow(0.5 + 0.5 * sin(uTime * (0.8 + 1.6 * r3k) + 6.2831853 * fract(k * 0.7548776662)), 10.0);
    float rhoK = uSpeckRad * uScale * (0.8 + 0.4 * r3k);
    if (uMode == 0) rhoK *= 0.5 * max(0.2, rim);
    rhoK = max(rhoK, 0.75 * uSigma);
    vSize = max(1.0, 2.0 * rhoK / uSigma);
    vInvRho = 1.0 / rhoK;
    gl_PointSize = vSize;
    gl_Position = vec4(s.xy * 2.0 - 1.0, 0.0, 1.0);
    // (the ring of a glint, or the speck itself: so much of it between two glints, all of it in one)
    vCol = vec4(uSpeckTint.rgb, 1.0) * (b * (uSpeckHalo > 0.5 ? uGain * glint : mix(uSpeckTint.a, 1.0, glint)));
    return;
  }
  float slot = float(gl_VertexID);
  float life = uLife * (0.55 + 0.9 * fract(slot * 0.6180339887));
  vWhole = 0.3;
  if (s.z >= life) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    gl_PointSize = 1.0;
    vCol = vec4(0.0);
    vSize = 1.0;
    vInvRho = 1.0;
    return;
  }
  float a = s.z / life;
  float r3 = fract(slot * 0.5698402910);
  // (bright at once, then dying away; and it twinkles)
  float b = smoothstep(0.0, 0.04, a) * pow(1.0 - a, 1.15) * (0.78 + 0.22 * sin(31.0 * s.z + 40.0 * r3));
  int e = int(mod(floor(s.w / 8.0), 64.0) + 0.5);
  gl_Position = vec4(s.xy * 2.0 - 1.0, 0.0, 1.0);
  // (its radius on the surface: what threw it says how large, a little more or less from one to the next. In the
  // hyperbolic plane a length is half as much on the disc at its middle, and less further out, as everything is.
  // Never under 3/4 of a texel.)
  float rho = uRad[e] * uScale * (0.75 + 0.6 * r3);
  if (uMode == 0) {
    vec2 z = uvToZ(s.xy, uDomCenter, uDomHalf);
    rho *= 0.5 * max(0.2, 1.0 - dot(z, z));
  }
  rho = max(rho, 0.75 * uSigma);
  vSize = max(1.0, 2.0 * rho / uSigma);
  vInvRho = 1.0 / rho;
  gl_PointSize = vSize;
  vCol = vec4(uTint[e].rgb, 1.0) * (uGain * b);
}`;

const SPARK_DRAW_FS = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 uTexel;
in vec4 vCol;
in float vSize;
in float vInvRho;
in float vWhole;
out vec4 o;
void main() {
  // (where this is in the dot, on the surface: the grid's texels are not squares of it, and a dot round on the grid
  // would be an oval in the picture. A spark is whole out to a third of its radius, and soft from there; a speck
  // further: vWhole.)
  vec2 p = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y) * vSize;
  vec2 d = vec2(uTexel.x * p.x + uTexel.z * p.y, uTexel.y * p.x + uTexel.w * p.y);
  float w = 1.0 - smoothstep(vWhole, 1.0, length(d) * vInvRho);
  o = vCol * w;
}`;

/** (drawn with a blend that keeps a part of what is there: the trail a spark leaves) */
const SPARK_FADE_FS = `#version 300 es
precision highp float;
precision highp int;
out vec4 o;
void main() {
  o = vec4(0.0);
}`;

/** The ink with the sparks over it: what the picture is drawn from while there are any. */
const SPARK_LIT_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uDye;
uniform sampler2D uSpark;
uniform sampler2D uFoldDye;
uniform vec3 uRosette;
out vec4 o;
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 d = texelFetch(uDye, ij, 0);
  vec4 f = texelFetch(uFoldDye, ij, 0);
  vec4 s = f.z > 0.5 ? texelFetch(uSpark, ij, 0) : textureLod(uSpark, f.xy, 0.0);
  // (a rosette's fluid is a round pool on its square, ending at uRosette.x of the square's side from its middle.
  // Beyond it there is no ink and no spark. The table has no image for a place there: a turn of the square's
  // corner leaves the square, and the table rolls it back in as on a wallpaper, onto a place of the pool that is
  // not its image. So what is asked there is not a spark's place. Seen since a rosette's picture can be zoomed out,
  // his note of Sun 6 Dec 2026, 12:46: bursts of sparks in the corners of the square, cut off at its sides.)
  if (uRosette.x > 0.0 && length((vec2(ij) + 0.5) / vec2(textureSize(uDye, 0)) - 0.5) >= uRosette.x) s = vec4(0.0);
  s = clamp(s, vec4(0.0), vec4(1.0));
  o = vec4(d.rgb * (1.0 - s.a) + s.rgb, d.a + (1.0 - d.a) * s.a);
}`;

const DISPLAY_FS = `#version 300 es
precision highp float;
precision highp int;
` + WALL_UBO_GLSL + `
uniform sampler2D uDye;
uniform int uMode;
uniform int uChart;
uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uPeircePan;
uniform vec2 uPeircePanPrev;
uniform vec4 uUhp;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
uniform float uDark;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform int uDyeRes;
uniform float uScaleE;
uniform vec4 uVi0;
uniform vec4 uVi1;
uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform int uFrieze;
uniform float uStripHalf;
uniform int uFilter;
uniform vec3 uRosette;
uniform int uEuclidChart;
uniform vec4 uEuclidParam;
uniform mat3 uRiemannT;
uniform mat3 uRiemannTPrev;
uniform float uLpPanYPrev;
// The shutter (his note of Fri 4 Dec 2026, of 3333 in the Jets: "there is no blurring on scroll. So the motion blur
// needs to be present there"). The picture a frame ago is given beside this frame's (uPicToDomPrev, uVi0p, uVi1p);
// uTaps exposures are taken between the two, over the part uOpen of the way back, each a full lookup of the ink where
// the picture stood then. uTaps 0: one exposure, as before.
uniform mat3 uPicToDomPrev;
uniform vec4 uVi0p;
uniform vec4 uVi1p;
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
` + CUSP_DISPLAY_UNIFORMS_GLSL + `
out vec4 o;
` + HYP_GLSL + OCT_GLSL + PEIRCE_GLSL + CUSP_DISPLAY_GLSL + `
vec2 wrapTap(vec2 tc, float eps, int wrapMode) {
  if (wrapMode == 3) return octWrapUV(tc);
  if (wrapMode == 2) return vec2(tc.x, clamp(tc.y, eps, 1.0 - eps));
  if (wrapMode == 0) return clamp(tc, vec2(eps), vec2(1.0 - eps));
  return tc;
}
// (textureLod: the ink has one level, and a lookup that asks for no gradient may stand in the shutter's loop)
vec4 sampleDyeCrisp(sampler2D tex, vec2 uv, float res, int wrapMode) {
  vec2 samplePos = uv * res;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(vec2(1e-5), w12);
  vec2 tc0 = (texPos1 - 1.0) / res;
  vec2 tc3 = (texPos1 + 2.0) / res;
  vec2 tc12 = (texPos1 + offset12) / res;
  float eps = 0.5 / res;
  float s0 = w0.x * w12.y;
  float s1 = w12.x * w0.y;
  float s2 = w12.x * w12.y;
  float s3 = w12.x * w3.y;
  float s4 = w3.x * w12.y;
  vec4 acc = s0 * textureLod(tex, wrapTap(vec2(tc0.x, tc12.y), eps, wrapMode), 0.0)
           + s1 * textureLod(tex, wrapTap(vec2(tc12.x, tc0.y), eps, wrapMode), 0.0)
           + s2 * textureLod(tex, wrapTap(vec2(tc12.x, tc12.y), eps, wrapMode), 0.0)
           + s3 * textureLod(tex, wrapTap(vec2(tc12.x, tc3.y), eps, wrapMode), 0.0)
           + s4 * textureLod(tex, wrapTap(vec2(tc3.x, tc12.y), eps, wrapMode), 0.0);
  return clamp(acc / max(1e-5, s0 + s1 + s2 + s3 + s4), vec4(0.0), vec4(1.0));
}
vec4 sampleDyeFilter(sampler2D tex, vec2 uv, float res, int wrapMode) {
  if (uFilter == 1) return clamp(textureLod(tex, wrapTap(uv, 0.5 / res, wrapMode), 0.0), vec4(0.0), vec4(1.0));
  return sampleDyeCrisp(tex, uv, res, wrapMode);
}
// The ink at a point of the plane (the model's own coordinates).
vec4 inkE(vec2 xm) {
  vec2 uvLat = vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y + (uFrieze != 0 ? 0.5 : 0.0));
  // (a rosette is one square of the plane and no more: beyond it there is no ink)
  if (uRosette.x > 0.0 && max(abs(uvLat.x - 0.5), abs(uvLat.y - 0.5)) >= 0.5) return vec4(0.0);
  uvLat.x = fract(uvLat.x);
  if (uFrieze == 0) uvLat.y = fract(uvLat.y);
  else uvLat.y = clamp(uvLat.y, 0.001, 0.999);
  vec2 bestUv = uvLat;
  if (uSymCount > 1) {
    float bestD2 = 1e9;
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec2 uvk = vec2(M.x * uvLat.x + M.y * uvLat.y + t.x, M.z * uvLat.x + M.w * uvLat.y + t.y);
      uvk.x = fract(uvk.x);
      if (uFrieze == 0) uvk.y = fract(uvk.y);
      else uvk.y = clamp(uvk.y, 0.001, 0.999);
      vec2 duv = uvk - uDomCenter;
      duv.x -= floor(duv.x + 0.5);
      if (uFrieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 dc = duv.x * uE1 + duv.y * uE2;
      float d2 = dot(dc, dc);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestUv = uvk;
      }
    }
  }
  return sampleDyeFilter(uDye, bestUv, float(uDyeRes), uFrieze != 0 ? 2 : 1);
}
// One wall's step towards the fluid's home ground, or none: the wall the point is farthest behind.
int worstWall(vec3 q) {
  float bestZn = q.z * (1.0 - 1e-5);
  int best = -1;
  for (int i = 0; i < 48; i++) {
    if (i >= uWallCount) break;
    vec3 w = uWallW[i].xyz;
    float zn = q.z * w.z - q.x * w.x - q.y * w.y;
    if (zn < bestZn) {
      bestZn = zn;
      best = i;
    }
  }
  return best;
}
vec3 overWall(vec3 q, int i) {
  q = mat3(uWallInv0[i].xyz, uWallInv1[i].xyz, uWallInv2[i].xyz) * q;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  return q;
}
vec4 inkH(vec3 q) {
  vec4 base = sampleDyeFilter(uDye, zToUv(toDisc(q), uDomCenter, uDomHalf), float(uDyeRes), 0);
  return blendCuspInkH(base, q);
}
// Where in the frame's exposure each pixel begins: interleaved gradient noise, turned from frame to frame.
float tapPhase() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec3 ground = uDark > 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973);
  float rimCov = 1.0;
  float rimSoft = 1.0;
  float globeShade = 1.0;
  vec4 dye = vec4(0.0);
  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  float ph = taps > 1 ? tapPhase() : 0.0;

  if (uMode == 1) {
    if (uEuclidChart == 0) {
      vec2 wp = vec2((pos.x - uCenter.x) / uScaleE, -(pos.y - uCenter.y) / uScaleE);
      vec2 xm = vec2(uVi0.x * wp.x + uVi0.y * wp.y + uVi0.z, uVi1.x * wp.x + uVi1.y * wp.y + uVi1.z);
      if (uFrieze != 0) {
        float stripDist = abs(xm.y) - uStripHalf;
        float pxFade = max(0.03 * uStripHalf, 2.5 / max(1.0, uScaleE));
        rimCov = smoothstep(pxFade, -0.5 * pxFade, stripDist);
        if (rimCov <= 0.002) discard;
        rimSoft = smoothstep(0.0, 2.0 * pxFade, -stripDist);
      }
      if (taps > 1) {
        vec2 xp = vec2(uVi0p.x * wp.x + uVi0p.y * wp.y + uVi0p.z, uVi1p.x * wp.x + uVi1p.y * wp.y + uVi1p.z);
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          dye += inkE(mix(xm, xp, uOpen * (float(j) + ph) / float(taps)));
        }
        dye /= float(taps);
      } else {
        dye = inkE(xm);
      }
    } else {
      float localScale = max(1.0, uScaleE);
      vec2 wp = vec2(0.0);
      float infFade = 1.0;
      vec3 pScreen = vec3(0.0, 0.0, 1.0);
      vec3 qRiem = vec3(0.0, 0.0, 1.0);
      vec2 dLp = vec2(0.0);
      float thetaLp = 0.0;
      if (uEuclidChart == 1) {
        float distRim = length(pos - uCenter) - uRpx;
        rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
        if (rimCov <= 0.002) discard;
        rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
        vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
        float r2 = dot(u, u);
        if (r2 > 0.9994) {
          u *= inversesqrt(r2) * sqrt(0.9994);
          r2 = 0.9994;
        }
        float oneMinusR2 = max(6e-4, 1.0 - r2);
        float s = inversesqrt(oneMinusR2);
        wp = uEuclidParam.x * u * s;
        localScale = (uRpx / max(1e-3, uEuclidParam.x)) * oneMinusR2;
        if (oneMinusR2 < 0.03) infFade = smoothstep(0.002, 0.030, oneMinusR2);
      } else if (uEuclidChart == 2) {
        float distRim = length(pos - uCenter) - uRpx;
        rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
        if (rimCov <= 0.002) discard;
        rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
        vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
        float r2 = dot(u, u);
        if (r2 >= 1.0) {
          u *= inversesqrt(r2) * 0.9999;
          r2 = dot(u, u);
        }
        pScreen = vec3(u, sqrt(max(0.0, 1.0 - r2)));
        globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
        qRiem = uRiemannT * pScreen;
        float denom = max(1e-4, 1.0 + qRiem.z);
        wp = uEuclidParam.x * qRiem.xy / denom;
        localScale = (uRpx / max(1e-3, uEuclidParam.x)) * denom * (0.82 + 0.18 * pScreen.z);
        if (uFrieze == 0 && uRosette.x <= 0.0 && denom < 0.025) {
          infFade = smoothstep(0.002, 0.025, denom);
        }
      } else if (uEuclidChart == 3) {
        vec2 d = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
        float r = length(d);
        if (r < 2.0) discard;
        rimCov *= smoothstep(1.5, 3.0, r);
        float theta = atan(d.x, d.y);
        float ringKappa = uEuclidParam.x;
        float ringMid = uEuclidParam.y;
        wp = vec2(ringKappa * theta, ringKappa * log(r / ringMid));
        localScale = r / max(1e-3, ringKappa);
      } else {
        dLp = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
        float lpScale = uEuclidParam.x;
        float lpLogCenter = uEuclidParam.y;
        thetaLp = dLp.x / lpScale;
        float r = exp(clamp(lpLogCenter + dLp.y / lpScale, -10.0, 6.0));
        wp = vec2(r * sin(thetaLp), r * cos(thetaLp));
        localScale = lpScale / max(1e-4, r);
      }
      vec2 roCenter = uRosette.x > 0.0 ? 0.5 * (uE1 + uE2) : vec2(0.0);
      vec2 xm = (uEuclidChart == 4)
        ? vec2(uVi0.x * wp.x + uVi0.y * wp.y, uVi1.x * wp.x + uVi1.y * wp.y) + roCenter
        : vec2(uVi0.x * wp.x + uVi0.y * wp.y + uVi0.z, uVi1.x * wp.x + uVi1.y * wp.y + uVi1.z);
      if (uFrieze != 0) {
        float stripDist = abs(xm.y) - uStripHalf;
        float pxFade = max(0.03 * uStripHalf, 2.5 / max(1.0, localScale));
        float stripCov = smoothstep(pxFade, -0.5 * pxFade, stripDist);
        if (uEuclidChart == 2) {
          rimCov *= stripCov;
          rimSoft = min(rimSoft, smoothstep(0.0, 2.0 * pxFade, -stripDist));
        } else {
          rimCov *= stripCov;
          if (rimCov <= 0.002) discard;
          rimSoft = smoothstep(0.0, 2.0 * pxFade, -stripDist);
        }
      }
      if (taps > 1) {
        if (uEuclidChart == 2) {
          vec3 qPrev = uRiemannTPrev * pScreen;
          for (int j = 0; j < 8; j++) {
            if (j >= taps) break;
            float tFrac = uOpen * (float(j) + ph) / float(taps);
            vec3 qJ = normalize(mix(qRiem, qPrev, tFrac));
            float denomJ = max(1e-4, 1.0 + qJ.z);
            vec2 wpJ = uEuclidParam.x * qJ.xy / denomJ;
            vec2 xm0J = vec2(uVi0.x * wpJ.x + uVi0.y * wpJ.y + uVi0.z, uVi1.x * wpJ.x + uVi1.y * wpJ.y + uVi1.z);
            vec2 xmPJ = vec2(uVi0p.x * wpJ.x + uVi0p.y * wpJ.y + uVi0p.z, uVi1p.x * wpJ.x + uVi1p.y * wpJ.y + uVi1p.z);
            float fadeJ = (uFrieze == 0 && uRosette.x <= 0.0 && denomJ < 0.025) ? smoothstep(0.002, 0.025, denomJ) : 1.0;
            dye += inkE(mix(xm0J, xmPJ, tFrac)) * fadeJ;
          }
        } else if (uEuclidChart == 4) {
          for (int j = 0; j < 8; j++) {
            if (j >= taps) break;
            float tFrac = uOpen * (float(j) + ph) / float(taps);
            float lcJ = mix(uEuclidParam.y, uLpPanYPrev, tFrac);
            float rJ = exp(clamp(lcJ + dLp.y / uEuclidParam.x, -10.0, 6.0));
            vec2 wpJ = vec2(rJ * sin(thetaLp), rJ * cos(thetaLp));
            vec2 xm0J = vec2(uVi0.x * wpJ.x + uVi0.y * wpJ.y, uVi1.x * wpJ.x + uVi1.y * wpJ.y) + roCenter;
            vec2 xmPJ = vec2(uVi0p.x * wpJ.x + uVi0p.y * wpJ.y, uVi1p.x * wpJ.x + uVi1p.y * wpJ.y) + roCenter;
            dye += inkE(mix(xm0J, xmPJ, tFrac));
          }
        } else {
          vec2 xp = vec2(uVi0p.x * wp.x + uVi0p.y * wp.y + uVi0p.z, uVi1p.x * wp.x + uVi1p.y * wp.y + uVi1p.z);
          for (int j = 0; j < 8; j++) {
            if (j >= taps) break;
            dye += inkE(mix(xm, xp, uOpen * (float(j) + ph) / float(taps))) * infFade;
          }
        }
        dye /= float(taps);
      } else {
        dye = inkE(xm) * infFade;
      }
    }
  } else if (uMode == 2) {
    if (uSphereChart == 0) {
      float distRim = length(pos - uCenter) - uRpx;
      rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
      if (rimCov <= 0.002) discard;
      rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
      vec2 uvDisk = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
      float r2 = dot(uvDisk, uvDisk);
      if (r2 >= 1.0) {
        uvDisk *= inversesqrt(r2) * 0.9999;
        r2 = dot(uvDisk, uvDisk);
      }
      vec3 pScreen = vec3(uvDisk, sqrt(max(0.0, 1.0 - r2)));
      vec3 pWorld = normalize(uPicToDom * pScreen);
      if (taps > 1) {
        vec3 pBefore = normalize(uPicToDomPrev * pScreen);
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          dye += sampleDyeFilter(uDye, octEncode(normalize(mix(pWorld, pBefore, uOpen * (float(j) + ph) / float(taps)))), float(uDyeRes), 3);
        }
        dye /= float(taps);
      } else {
        dye = sampleDyeFilter(uDye, octEncode(pWorld), float(uDyeRes), 3);
      }
      globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
    } else if (uSphereChart == 1) {
      vec2 uv = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
      float r2 = dot(uv, uv);
      vec3 pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
      vec3 pWorld = normalize(uPicToDom * pScreen);
      if (taps > 1) {
        vec3 pBefore = normalize(uPicToDomPrev * pScreen);
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          dye += sampleDyeFilter(uDye, octEncode(normalize(mix(pWorld, pBefore, uOpen * (float(j) + ph) / float(taps)))), float(uDyeRes), 3);
        }
        dye /= float(taps);
      } else {
        dye = sampleDyeFilter(uDye, octEncode(pWorld), float(uDyeRes), 3);
      }
    } else {
      vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
      if (taps > 1) {
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          float f = uOpen * (float(j) + ph) / float(taps);
          vec3 pSc = peirceToS2(baseZ - mix(uPeircePan, uPeircePanPrev, f));
          vec3 pW = normalize(mix(normalize(uPicToDom * pSc), normalize(uPicToDomPrev * pSc), f));
          dye += sampleDyeFilter(uDye, octEncode(pW), float(uDyeRes), 3);
        }
        dye /= float(taps);
      } else {
        vec3 pWorld = normalize(uPicToDom * peirceToS2(baseZ - uPeircePan));
        dye = sampleDyeFilter(uDye, octEncode(pWorld), float(uDyeRes), 3);
      }
    }
  } else {
    float distRim = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
    rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002) discard;
    rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);

    vec3 qPic;
    if (uChart == 1) {
      vec2 uhp = vec2((pos.x - uCenter.x) / uUhp.y, max(0.002, (uUhp.x - pos.y) / uUhp.y));
      float r2 = dot(uhp, uhp);
      float rx = uhp.x / uhp.y;
      float ry = (r2 - 1.0) / (2.0 * uhp.y);
      float pz = (r2 + 1.0) / (2.0 * uhp.y);
      qPic = vec3(uUhp.z * rx + uUhp.w * ry, -uUhp.w * rx + uUhp.z * ry, pz);
    } else if (uChart == 2) {
      vec2 k = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
      float r2 = dot(k, k);
      if (r2 >= 0.9995) {
        k *= inversesqrt(r2) * sqrt(0.9995);
        r2 = 0.9995;
      }
      float pz = inversesqrt(max(1e-4, 1.0 - r2));
      qPic = vec3(k * pz, pz);
    } else {
      vec2 z = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
      float r2 = dot(z, z);
      if (r2 >= 0.9995) {
        z *= inversesqrt(r2) * sqrt(0.9995);
      }
      qPic = fromDisc(z);
    }

    // The point is carried home over one wall after another, and the walls it went over are kept: an exposure taken
    // a little earlier starts beside it, goes over the same walls with no search, and has a step or two left to go.
    vec3 q0 = uPicToDom * qPic;
    q0.z = sqrt(1.0 + q0.x * q0.x + q0.y * q0.y);
    vec3 q = q0;
    int way[48];
    int wayLen = 0;
    for (int step = 0; step < 48; step++) {
      if (step >= uMaxFoldSteps) break;
      int best = worstWall(q);
      if (best < 0) break;
      way[wayLen++] = best;
      q = overWall(q, best);
    }
    if (taps > 1) {
      vec3 qBefore = uPicToDomPrev * qPic;
      for (int j = 0; j < 8; j++) {
        if (j >= taps) break;
        vec3 qs = mix(q0, qBefore, uOpen * (float(j) + ph) / float(taps));
        qs.z = sqrt(1.0 + qs.x * qs.x + qs.y * qs.y);
        for (int k = 0; k < 48; k++) {
          if (k >= wayLen) break;
          qs = overWall(qs, way[k]);
        }
        for (int step = 0; step < 48; step++) {
          if (step >= uMaxFoldSteps) break;
          int best = worstWall(qs);
          if (best < 0) break;
          qs = overWall(qs, best);
        }
        dye += inkH(qs);
      }
      dye /= float(taps);
    } else {
      dye = inkH(q);
    }
  }

  float inkAmt = clamp(dye.a, 0.0, 1.0);
  vec3 inkCol = inkAmt > 1e-4 ? clamp(dye.rgb / inkAmt, 0.0, 1.0) : vec3(0.0);
  float lum = dot(inkCol, vec3(0.299, 0.587, 0.114));
  float relief = max(dot(dye.rgb, vec3(0.299, 0.587, 0.114)), inkAmt * 0.35);
  float dx = dFdx(relief);
  float dy = dFdy(relief);
  vec3 nrm = normalize(vec3(-dx * 18.0, dy * 18.0, 1.0));
  float spec = pow(max(0.0, dot(nrm, normalize(vec3(0.45, 0.65, 0.85)))), 18.0);
  if (uMode == 0 || (uMode == 2 && uSphereChart == 0) || (uMode == 1 && (uEuclidChart == 1 || uEuclidChart == 2))) {
    float distRimSpec = (uMode == 0 && uChart == 1) ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
    spec *= smoothstep(1.0, 3.0, -distRimSpec * uDpr);
  }

  vec3 groundShaded = ground * globeShade;
  vec3 col;
  if (uDark > 0.5) {
    vec3 litInk = inkCol * (1.0 + 0.18 * smoothstep(0.15, 0.75, lum));
    col = mix(groundShaded, litInk, inkAmt);
    col += vec3(0.16, 0.20, 0.22) * spec * smoothstep(0.08, 0.45, lum) * inkAmt;
    col = clamp(col, 0.0, 1.0);
  } else {
    vec3 jewel = pow(inkCol, vec3(1.18)) * 0.90;
    col = mix(groundShaded, jewel, inkAmt);
    col += vec3(0.12) * spec * smoothstep(0.06, 0.4, inkAmt);
    col = clamp(col, 0.0, 1.0);
  }

  col = mix(groundShaded, col, rimSoft);
  o = vec4(col * rimCov, rimCov);
}`;

const DISPLAY_VS = `#version 300 es
precision highp float;
precision highp int;
uniform int uMeshMode;
uniform vec2 uCenter;
uniform float uMeshR;
uniform vec2 uSize;
uniform float uMeshYMax;
void main() {
  if (uMeshMode == 1) {
    // Circumscribed regular 12-gon as 10 wide chord triangles (30 verts, zero hub overdraw)
    int tri = gl_VertexID / 3;
    int s = tri + (gl_VertexID - tri * 3);
    int k = (s & 1) == 0 ? ((12 - (s >> 1)) % 12) : ((s + 1) >> 1);
    float a = float(k) * 0.5235987755982988;
    vec2 p = uCenter + uMeshR * vec2(cos(a), sin(a));
    gl_Position = vec4((p.x / uSize.x) * 2.0 - 1.0, 1.0 - (p.y / uSize.y) * 2.0, 0.0, 1.0);
    return;
  }
  if (uMeshMode == 2) {
    int id = gl_VertexID;
    float px = (id == 1 || id == 2 || id == 5) ? 1.0 : -1.0;
    float nyBot = 1.0 - (uMeshYMax / uSize.y) * 2.0;
    float py = (id == 0 || id == 1 || id == 3) ? 1.0 : nyBot;
    gl_Position = vec4(px, py, 0.0, 1.0);
    return;
  }
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const SHADE_FLUID_GLSL = `
// Screen-space magnification factor in [0, 1] from domain UV derivatives:
// 0 at well-sampled regions (e.g. bottom of UHP or normal disc), -> 1 when magnified (top of UHP, Klein o∞, phone *632, or zoomed in).
// Fold-seam jumps produce huge fwidth(uv) so smoothstep automatically yields 0 on seams (zero wall artifacts).
float viewMagFromUv(vec2 uv, float res) {
  vec2 duv = max(abs(dFdx(uv)), abs(dFdy(uv))) * res;
  float tpp = min(duv.x, duv.y);
  return smoothstep(0.95, 0.22, tpp);
}
// Physical pixels per base dye texel (0 on fold/wrap seams where UV jumps).
float viewPptFromUv(vec2 uv, float res) {
  vec2 duv = max(abs(dFdx(uv)), abs(dFdy(uv))) * res;
  if (max(duv.x, duv.y) > 3.5) return 0.0;
  float tpp = min(duv.x, duv.y);
  return 1.0 / max(0.02, tpp);
}
// Multi-scale Kolmogorov curl-noise detail cascade (adapted from turbulence-multi-scale/src/shaders.js).
// Zero cost at 1x native views (ppt <= 1.35); smoothly reveals orbifold-symmetric fine eddies when zoomed in.
vec2 msHashGrad2(vec2 p, float period) {
  vec2 q = mod(p, period);
  float h = fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453123);
  float ang = 6.28318530718 * h;
  return vec2(cos(ang), sin(ang));
}
float msGradNoise(vec2 p, float period) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(msHashGrad2(i, period), f);
  float b = dot(msHashGrad2(i + vec2(1.0, 0.0), period), f - vec2(1.0, 0.0));
  float c = dot(msHashGrad2(i + vec2(0.0, 1.0), period), f - vec2(0.0, 1.0));
  float d = dot(msHashGrad2(i + vec2(1.0, 1.0), period), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
vec3 msCurlPsi(vec2 uv, float period, float t) {
  vec2 p1 = uv * period + vec2(0.11 * t, -0.07 * t);
  vec2 p2 = uv * (period * 2.0) + vec2(-0.17 * t, 0.13 * t);
  float e = 0.08;
  float c0 = msGradNoise(p1, period) + 0.45 * msGradNoise(p2, period * 2.0);
  float cx = msGradNoise(p1 + vec2(e, 0.0), period) + 0.45 * msGradNoise(p2 + vec2(2.0 * e, 0.0), period * 2.0);
  float cy = msGradNoise(p1 + vec2(0.0, e), period) + 0.45 * msGradNoise(p2 + vec2(0.0, 2.0 * e), period * 2.0);
  return vec3((cy - c0) / e, -(cx - c0) / e, c0);
}
vec3 msCascade(vec2 uv, float res, float ppt, float simTime, float activity) {
  float fade = smoothstep(1.35, 2.35, ppt) * activity;
  if (fade <= 0.002) return vec3(0.0);
  float logP = clamp(log2(max(1.0, ppt)) - 0.35, 0.0, 4.0);
  float oct = floor(logP);
  float w = smoothstep(0.0, 1.0, fract(logP));
  float baseFreq = clamp(res * 0.0625, 16.0, 64.0);
  float f0 = baseFreq * exp2(oct);
  float f1 = f0 * 2.0;
  float t0 = simTime * (0.65 * pow(2.0, 0.45 * oct));
  float t1 = simTime * (0.65 * pow(2.0, 0.45 * (oct + 1.0)));
  vec3 cp0 = msCurlPsi(uv, f0, t0);
  vec3 cp1 = msCurlPsi(uv, f1, t1);
  vec2 curl = mix(cp0.xy, 0.55 * cp0.xy + 0.65 * cp1.xy, w);
  float psi = mix(cp0.z, 0.45 * cp0.z + 0.65 * cp1.z, w);
  float cLen = length(curl);
  vec2 dir = cLen > 1e-4 ? (curl / cLen) : vec2(0.0);
  float amp = min(0.75, cLen * 0.24) * fade * (0.95 / max(1.0, res));
  return vec3(dir * amp, psi * fade);
}
vec4 shadeFluid(vec4 dye, float dark, float rimCov, float rimSoft, float globeShade, float specMask, float mag) {
  vec3 ground = dark > 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973);
  vec3 groundShaded = ground * globeShade;
  float inkAmt = clamp(dye.a, 0.0, 1.0);
  float relief = max(dot(dye.rgb, vec3(0.299, 0.587, 0.114)), inkAmt * 0.35);
  float dx = dFdx(relief);
  float dy = dFdy(relief);
  vec3 col = groundShaded;
  if (inkAmt > 1e-4) {
    vec3 inkCol = clamp(dye.rgb / inkAmt, 0.0, 1.0);
    float lum = dot(inkCol, vec3(0.299, 0.587, 0.114));
    // Adaptive filament relief sharpening when magnified (UHP top, Klein o∞, zoomed-in Jets)
    float rGain = 18.0 * (1.0 + 0.55 * mag);
    vec3 nrm = normalize(vec3(-dx * rGain, dy * rGain, 1.0));
    float ndl = max(0.0, dot(nrm, vec3(0.38832158, 0.56090895, 0.73349632)));
    float s2 = ndl * ndl;
    float s4 = s2 * s2;
    float s8 = s4 * s4;
    float spec = s8 * s8 * s2 * specMask;
    // Subtle gradient-coupled micro-contrast along fine turbulent filaments under magnification
    float gradMag = clamp(length(vec2(dx, dy)) * 14.0, 0.0, 1.0) * mag;
    if (dark > 0.5) {
      vec3 litInk = inkCol * (1.0 + 0.18 * smoothstep(0.15, 0.75, lum) + 0.12 * gradMag);
      col = mix(groundShaded, litInk, inkAmt);
      col += vec3(0.16, 0.20, 0.22) * spec * (1.0 + 0.35 * mag) * smoothstep(0.08, 0.45, lum) * inkAmt;
      col = clamp(col, 0.0, 1.0);
    } else {
      vec3 jewel = pow(inkCol, vec3(1.18)) * (0.90 - 0.05 * gradMag);
      col = mix(groundShaded, jewel, inkAmt);
      col += vec3(0.12) * spec * (1.0 + 0.35 * mag) * smoothstep(0.06, 0.4, inkAmt);
      col = clamp(col, 0.0, 1.0);
    }
  }
  col = mix(groundShaded, col, rimSoft);
  return vec4(col * rimCov, rimCov);
}`;

const SAMPLE_CLAMPED_GLSL = `
vec4 sampleDyeClamped(sampler2D tex, vec2 uv, float res, int filt, float mag, float ppt, float simTime) {
  float eps = 0.5 / res;
  if (filt == 1) return clamp(textureLod(tex, clamp(uv, vec2(eps), vec2(1.0 - eps)), 0.0), vec4(0.0), vec4(1.0));
  vec2 samplePos = uv * res;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(vec2(1e-5), w12);
  vec2 lo = vec2(eps);
  vec2 hi = vec2(1.0 - eps);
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
  vec4 resCol = (s0 * t0 + s1 * t1 + s2 * t2 + s3 * t3 + s4 * t4) / max(1e-5, s0 + s1 + s2 + s3 + s4);
  if (mag > 0.01) {
    // Anti-ringing parent-anchored adaptive unsharp using the exact 5 already-fetched Catmull-Rom taps
    vec4 nbMin = min(t2, min(min(t0, t4), min(t1, t3)));
    vec4 nbMax = max(t2, max(max(t0, t4), max(t1, t3)));
    vec4 nbAvg = 0.25 * (t0 + t1 + t3 + t4);
    resCol = clamp(resCol + (0.52 * mag) * (t2 - nbAvg), nbMin, nbMax);
    if (ppt > 1.35) {
      float dyeGrad = length(t4.rgb - t0.rgb) + length(t3.rgb - t1.rgb) + abs(t4.a - t0.a) + abs(t3.a - t1.a);
      float edgeFade = smoothstep(0.0, 0.025, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
      float act = smoothstep(0.03, 0.26, dyeGrad) * edgeFade;
      if (act > 0.004) {
        vec3 ms = msCascade(uv, res, ppt, simTime, act);
        if (dot(ms.xy, ms.xy) > 1e-12) {
          vec4 adv = textureLod(tex, clamp(uv + ms.xy, lo, hi), 0.0);
          resCol = mix(resCol, adv, 0.65);
          if (resCol.a > 0.04) resCol.rgb = clamp(resCol.rgb * (1.0 + 0.14 * ms.z), vec3(0.0), vec3(1.0));
        }
      }
    }
  }
  return clamp(resCol, vec4(0.0), vec4(1.0));
}`;

const FOLD_H_DISPLAY_GLSL = `
vec3 screenToQPic(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx) {
  if (chart == 1) {
    vec2 uhp = vec2((pos.x - center.x) / uhpParam.y, max(0.002, (uhpParam.x - pos.y) / uhpParam.y));
    float r2 = dot(uhp, uhp);
    float rx = uhp.x / uhp.y;
    float ry = (r2 - 1.0) / (2.0 * uhp.y);
    float pz = (r2 + 1.0) / (2.0 * uhp.y);
    return vec3(uhpParam.z * rx + uhpParam.w * ry, -uhpParam.w * rx + uhpParam.z * ry, pz);
  }
  if (chart == 2) {
    vec2 k = vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx);
    float r2 = dot(k, k);
    if (r2 >= 0.9995) {
      k *= inversesqrt(r2) * sqrt(0.9995);
      r2 = 0.9995;
    }
    float pz = inversesqrt(max(1e-4, 1.0 - r2));
    return vec3(k * pz, pz);
  }
  vec2 z = vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx);
  float r2 = dot(z, z);
  if (r2 >= 0.9995) {
    z *= inversesqrt(r2) * sqrt(0.9995);
  }
  return fromDisc(z);
}
int worstWallFast(vec3 q, int wallCount) {
  float bestZn = q.z * (1.0 - 1e-5);
  int best = -1;
  for (int i = 0; i < 48; i++) {
    if (i >= wallCount) break;
    vec3 w = uWallW[i].xyz;
    float zn = q.z * w.z - q.x * w.x - q.y * w.y;
    if (zn < bestZn) {
      bestZn = zn;
      best = i;
    }
  }
  return best;
}
vec3 overWallFast(vec3 q, int i) {
  vec2 qxy = uWallInv0[i].xy * q.x + uWallInv1[i].xy * q.y + uWallInv2[i].xy * q.z;
  return vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
}
vec3 foldHypQ(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx, mat3 picToDom, int wallCount, int maxFoldSteps, float inradiusCosh) {
  vec3 qPic = screenToQPic(pos, chart, uhpParam, center, rpx);
  vec3 q = picToDom * qPic;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  for (int step = 0; step < 48; step++) {
    if (step >= maxFoldSteps || q.z <= inradiusCosh) break;
    int best = worstWallFast(q, wallCount);
    if (best < 0) break;
    q = overWallFast(q, best);
  }
  return q;
}
vec2 computeHypUvDom(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx, mat3 picToDom, int wallCount, int maxFoldSteps, float inradiusCosh, vec2 domCenter, vec2 domHalf) {
  vec3 q = foldHypQ(pos, chart, uhpParam, center, rpx, picToDom, wallCount, maxFoldSteps, inradiusCosh);
  return zToUv(toDisc(q), domCenter, domHalf);
}`;

const HYP_CHILD_UNIFORMS_GLSL = `
uniform sampler2D uHypChildDye;
uniform vec2 uHypChildParams; // (halfR > 0 ? 1/(2*halfR) : 0, blendWeight)
uniform float uHypChildDyeRes;
`;
const HYP_CHILD_SAMPLE_GLSL = `
vec2 screenToZPicH(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx) {
  if (chart == 1) {
    vec2 uhp = vec2((pos.x - center.x) / uhpParam.y, max(0.002, (uhpParam.x - pos.y) / uhpParam.y));
    float r2 = dot(uhp, uhp);
    float rx = uhp.x / uhp.y;
    float ry = (r2 - 1.0) / (2.0 * uhp.y);
    float pz = (r2 + 1.0) / (2.0 * uhp.y);
    vec2 qxy = vec2(uhpParam.z * rx + uhpParam.w * ry, -uhpParam.w * rx + uhpParam.z * ry);
    return qxy / max(1.0, 1.0 + pz);
  }
  if (chart == 2) {
    vec2 k = vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx);
    float r2 = min(0.9995, dot(k, k));
    return k / (1.0 + sqrt(max(1e-4, 1.0 - r2)));
  }
  return vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx);
}
vec4 applyHypChild(vec4 baseDye, vec2 pos, float mag) {
  if (uHypChildParams.y > 0.001 && uHypChildParams.x > 0.0 && uHypChildDyeRes > 1.0) {
    vec2 zPic = screenToZPicH(pos, uChart, uUhp, uCenter, uRpx);
    vec2 cUv = zPic * uHypChildParams.x + 0.5;
    if (cUv.x > 0.004 && cUv.x < 0.996 && cUv.y > 0.004 && cUv.y < 0.996) {
      float edge = smoothstep(0.004, 0.075, min(min(cUv.x, 1.0 - cUv.x), min(cUv.y, 1.0 - cUv.y)));
      vec4 childCol = sampleDyeClamped(uHypChildDye, cUv, uHypChildDyeRes, uFilter, mag, 0.0, uSimTime);
      return mix(baseDye, childCol, edge * uHypChildParams.y);
    }
  }
  return baseDye;
}
`;

const DISPLAY_H_FS = `#version 300 es
precision highp float;
precision highp int;
` + WALL_UBO_GLSL + `
uniform sampler2D uDye;
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
uniform mat3 uPicToDomPrev;
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform float uDark;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform int uDyeRes;
uniform int uFilter;
uniform float uSimTime;
` + CUSP_DISPLAY_UNIFORMS_GLSL + HYP_CHILD_UNIFORMS_GLSL + `
out vec4 o;
` + HYP_GLSL + FOLD_H_DISPLAY_GLSL + SHADE_FLUID_GLSL + SAMPLE_CLAMPED_GLSL + CUSP_DISPLAY_GLSL + HYP_CHILD_SAMPLE_GLSL + `
float tapPhaseH() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float distRim = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
  float rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;
  float rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  vec4 dye = vec4(0.0);
  if (taps > 1) {
    float ph = tapPhaseH();
    vec3 qPic = screenToQPic(pos, uChart, uUhp, uCenter, uRpx);
    vec3 q0 = uPicToDom * qPic;
    q0.z = sqrt(1.0 + q0.x * q0.x + q0.y * q0.y);
    vec3 q = q0;
    int way[48];
    int wayLen = 0;
    for (int step = 0; step < 48; step++) {
      if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
      int best = worstWallFast(q, uWallCount);
      if (best < 0) break;
      way[wayLen++] = best;
      q = overWallFast(q, best);
    }
    vec3 qBefore = uPicToDomPrev * qPic;
    for (int j = 0; j < 8; j++) {
      if (j >= taps) break;
      vec3 qs = mix(q0, qBefore, uOpen * (float(j) + ph) / float(taps));
      qs.z = sqrt(1.0 + qs.x * qs.x + qs.y * qs.y);
      for (int k = 0; k < 48; k++) {
        if (k >= wayLen) break;
        qs = overWallFast(qs, way[k]);
      }
      for (int step = 0; step < 48; step++) {
        if (step >= uMaxFoldSteps || qs.z <= uInradiusCosh) break;
        int best = worstWallFast(qs, uWallCount);
        if (best < 0) break;
        qs = overWallFast(qs, best);
      }
      dye += blendCuspInkH(sampleDyeClamped(uDye, zToUv(toDisc(qs), uDomCenter, uDomHalf), float(uDyeRes), uFilter, 0.0, 0.0, 0.0), qs);
    }
    dye /= float(taps);
  } else {
    vec3 q = foldHypQ(pos, uChart, uUhp, uCenter, uRpx, uPicToDom, uWallCount, uMaxFoldSteps, uInradiusCosh);
    vec2 uvDom = zToUv(toDisc(q), uDomCenter, uDomHalf);
    float mag = uFilter == 0 ? viewMagFromUv(uvDom, float(uDyeRes)) : 0.0;
    float ppt = uFilter == 0 ? viewPptFromUv(uvDom, float(uDyeRes)) : 0.0;
    dye = blendCuspInkH(sampleDyeClamped(uDye, uvDom, float(uDyeRes), uFilter, mag, ppt, uSimTime), q);
    dye = applyHypChild(dye, pos, mag);
    float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
    o = shadeFluid(dye, uDark, rimCov, rimSoft, 1.0, specMask, mag);
    return;
  }
  float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  o = shadeFluid(dye, uDark, rimCov, rimSoft, 1.0, specMask, 0.0);
}`;

const DISPLAY_H_FAST_FS = `#version 300 es
precision highp float;
precision highp int;
` + WALL_UBO_GLSL + `
uniform sampler2D uDye;
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
uniform mat3 uPicToDomPrev;
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform float uDark;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform int uDyeRes;
uniform int uFilter;
uniform float uSimTime;
uniform float uOpaqueRim;
uniform vec4 uFlowGen;
` + CUSP_DISPLAY_UNIFORMS_GLSL + HYP_CHILD_UNIFORMS_GLSL + `
out vec4 o;
` + HYP_GLSL + FOLD_H_DISPLAY_GLSL + SHADE_FLUID_GLSL + SAMPLE_CLAMPED_GLSL + CUSP_DISPLAY_GLSL + HYP_CHILD_SAMPLE_GLSL + `
float tapPhaseHFast() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}
vec4 flowExpH(float tau) {
  float d = uFlowGen.w * tau * tau;
  float c, s;
  if (d > 1e-7) { float th = sqrt(d); c = cosh(th); s = sinh(th) / th; }
  else if (d < -1e-7) { float th = sqrt(-d); c = cos(th); s = sin(th) / th; }
  else { c = 1.0 + 0.5 * d; s = 1.0 + d / 6.0; }
  s *= tau;
  return vec4(c, s * uFlowGen.x, s * uFlowGen.y, s * uFlowGen.z);
}
vec2 flowApplyH(vec4 g, vec2 w) {
  float nr = g.x * w.x - g.y * w.y + g.z;
  float ni = g.x * w.y + g.y * w.x + g.w;
  float dr = g.z * w.x + g.w * w.y + g.x;
  float di = g.z * w.y - g.w * w.x - g.y;
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / max(1e-20, dr * dr + di * di);
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float distRim = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
  float rimCov = uOpaqueRim > 0.5 ? (distRim < 2.0 / max(1.0, uDpr) ? 1.0 : 0.0) : clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;
  float rimSoft = uOpaqueRim > 0.5 ? 1.0 : smoothstep(0.0, 2.0, -distRim * uDpr);
  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  vec4 dye = vec4(0.0);
  if (taps > 1) {
    float ph = tapPhaseHFast();
    vec3 qPic = screenToQPic(pos, uChart, uUhp, uCenter, uRpx);
    vec3 q = uPicToDom * qPic;
    q.z = sqrt(1.0 + dot(q.xy, q.xy));
    vec3 qp = uPicToDomPrev * qPic;
    qp.z = sqrt(1.0 + dot(qp.xy, qp.xy));
    // Dual-point lockstep fold: carry qp by the exact same wall isometries as q (zero local array, zero replay loop).
    int foldSteps = 0;
    for (int step = 0; step < 48; step++) {
      if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
      int best = worstWallFast(q, uWallCount);
      if (best < 0) break;
      vec2 c0 = uWallInv0[best].xy;
      vec2 c1 = uWallInv1[best].xy;
      vec2 c2 = uWallInv2[best].xy;
      vec2 qxy = c0 * q.x + c1 * q.y + c2 * q.z;
      q = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
      vec2 pxy = c0 * qp.x + c1 * qp.y + c2 * qp.z;
      qp = vec3(pxy, sqrt(1.0 + dot(pxy, pxy)));
      foldSteps++;
    }
    if (foldSteps >= uMaxFoldSteps) {
      // Non-converged deep rim/cusp speck: sample once rather than stalling the SIMD warp for taps x maxFoldSteps.
      dye = blendCuspInkH(sampleDyeClamped(uDye, zToUv(toDisc(q), uDomCenter, uDomHalf), float(uDyeRes), uFilter, 0.0, 0.0, 0.0), q);
    } else {
      vec2 endXY = mix(q.xy, qp.xy, uOpen);
      qp = vec3(endXY, sqrt(1.0 + dot(endXY, endXY)));
      float invTaps = 1.0 / float(taps);
      // Dirichlet domain D is geodesically convex: if q and qEnd are both in D, every geodesic tap lies inside D with zero wall checks.
      bool endInD = (qp.z <= uInradiusCosh) || (worstWallFast(qp, uWallCount) < 0);
      if (endInD) {
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          float a = (float(j) + ph) * invTaps;
          vec3 v = mix(q, qp, a);
          float s = sqrt(max(1e-6, v.z * v.z - dot(v.xy, v.xy)));
          vec2 zTap = v.xy / (s + v.z);
          dye += blendCuspInkH(sampleDyeClamped(uDye, zToUv(zTap, uDomCenter, uDomHalf), float(uDyeRes), uFilter, 0.0, 0.0, 0.0), v / s);
        }
      } else if (dot(uFlowGen.xyz, uFlowGen.xyz) > 1e-12) {
        // Exact PSU(1,1) flow evaluation in picture space so fast outer-rim blur follows curved equidistant arcs (never radial geodesics).
        vec2 zPic = toDisc(qPic);
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          float tau = uOpen * (float(j) + ph) * invTaps;
          vec2 zj = flowApplyH(flowExpH(tau), zPic);
          float r2j = dot(zj, zj);
          if (r2j >= 0.9995) zj *= inversesqrt(r2j) * sqrt(0.9995);
          vec3 qj = uPicToDom * fromDisc(zj);
          qj.z = sqrt(1.0 + dot(qj.xy, qj.xy));
          for (int step = 0; step < 48; step++) {
            if (step >= uMaxFoldSteps || qj.z <= uInradiusCosh) break;
            int best = worstWallFast(qj, uWallCount);
            if (best < 0) break;
            qj = overWallFast(qj, best);
          }
          dye += blendCuspInkH(sampleDyeClamped(uDye, zToUv(toDisc(qj), uDomCenter, uDomHalf), float(uDyeRes), uFilter, 0.0, 0.0, 0.0), qj);
        }
      } else {
        // Fallback incremental geodesic marching when no Lie generator is provided.
        int subUsed = 0;
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          float frac = (j == 0) ? (ph * invTaps) : (1.0 / max(1e-4, float(taps - j + 1) - ph));
          vec3 v = mix(q, qp, frac);
          float invS = inversesqrt(max(1e-6, v.z * v.z - dot(v.xy, v.xy)));
          q = v * invS;
          for (int step = 0; step < 48; step++) {
            if (subUsed >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
            int best = worstWallFast(q, uWallCount);
            if (best < 0) break;
            vec2 c0 = uWallInv0[best].xy;
            vec2 c1 = uWallInv1[best].xy;
            vec2 c2 = uWallInv2[best].xy;
            vec2 qxy = c0 * q.x + c1 * q.y + c2 * q.z;
            q = vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
            vec2 pxy = c0 * qp.x + c1 * qp.y + c2 * qp.z;
            qp = vec3(pxy, sqrt(1.0 + dot(pxy, pxy)));
            subUsed++;
          }
          dye += blendCuspInkH(sampleDyeClamped(uDye, zToUv(toDisc(q), uDomCenter, uDomHalf), float(uDyeRes), uFilter, 0.0, 0.0, 0.0), q);
        }
      }
      dye *= invTaps;
    }
  } else {
    vec3 q = foldHypQ(pos, uChart, uUhp, uCenter, uRpx, uPicToDom, uWallCount, uMaxFoldSteps, uInradiusCosh);
    vec2 uvDom = zToUv(toDisc(q), uDomCenter, uDomHalf);
    float mag = uFilter == 0 ? viewMagFromUv(uvDom, float(uDyeRes)) : 0.0;
    float ppt = uFilter == 0 ? viewPptFromUv(uvDom, float(uDyeRes)) : 0.0;
    dye = blendCuspInkH(sampleDyeClamped(uDye, uvDom, float(uDyeRes), uFilter, mag, ppt, uSimTime), q);
    dye = applyHypChild(dye, pos, mag);
    float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
    o = shadeFluid(dye, uDark, rimCov, rimSoft, 1.0, specMask, mag);
    return;
  }
  float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  o = shadeFluid(dye, uDark, rimCov, rimSoft, 1.0, specMask, 0.0);
}`;

// Lazy-compiled 2-pass exact Lie-group hyperbolic flow blur for Fluid/Jets (Disc, UHP, Klein).
// Renders 1 sharp pass into shutSharpFbo and integrates 30..132 moments along exact PSU(1,1) / PSL(2,R)
// flow curves so outer edges blur smoothly along curved equidistant arcs with zero fold-budget drop-off.
const FLOW_FLUID_H_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform int uChart;      // 0: Disc, 1: UHP, 2: Klein
uniform vec4 uRect;      // (cx, H - cy, Rpx, 0) in Y-up CSS px
uniform vec4 uUhp;       // (H - y0, S, cosA, sinA) in Y-up CSS px
uniform vec2 uCssSize;   // (W, H) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec2 uSrcScale;  // (activeW/texW, activeH/texH)
uniform float uDpr;
uniform float uApplyRim; // 1.0 on final screen pass to apply crisp antialiased disc/UHP rim
uniform int uTaps;
uniform vec4 uTapsMat[24];
out vec4 o;
` + SRGB_LINEAR_GLSL + `
vec2 labApplyF(vec4 g, vec2 w) {
  float nr = g.x * w.x - g.y * w.y + g.z;
  float ni = g.x * w.y + g.y * w.x + g.w;
  float dr = g.z * w.x + g.w * w.y + g.x;
  float di = g.z * w.y - g.w * w.x - g.y;
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / max(1e-20, dr * dr + di * di);
}
vec2 uhpMobApplyF(vec4 m, vec2 z) {
  float dr = m.z * z.x + m.w;
  float di = m.z * z.y;
  float invD = 1.0 / max(1e-20, dr * dr + di * di);
  float nr = m.x * z.x + m.y;
  return vec2((nr * dr + m.x * z.y * di) * invD, z.y * invD);
}
void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  float distRim = uChart == 1 ? (uUhp.x - cssPos.y) : (length(cssPos - uRect.xy) - uRect.z);
  float rimCov = uApplyRim > 0.5 ? clamp(0.5 - distRim * uDpr, 0.0, 1.0) : 1.0;
  if (rimCov <= 0.002) discard;
  vec2 srcScale = max(vec2(1e-4), uSrcScale);
  vec2 srcSz = vec2(textureSize(uSrc, 0));
  vec2 halfSrcPx = 0.5 / max(vec2(1.0), srcSz);
  vec2 uvSrcMax = max(halfSrcPx, srcScale - halfSrcPx);
  vec2 uv0Src = clamp(uv0 * srcScale, halfSrcPx, uvSrcMax);
  vec2 invCss = 1.0 / uCssSize;
  vec4 acc = vec4(0.0);
  if (uChart == 1) {
    vec2 uhp = (cssPos - vec2(uRect.x, uUhp.x)) / uUhp.y;
    if (uhp.y <= 0.0001) {
      vec4 res = encodeOut(sampleLin(uv0Src));
      o = uApplyRim > 0.5 ? res * rimCov : res;
      return;
    }
    float wSum = 0.0;
    vec2 origin = vec2(uRect.x, uUhp.x);
    for (int j = 0; j < 24; j++) {
      if (j >= uTaps) break;
      vec2 posj = origin + uhpMobApplyF(uTapsMat[j], uhp) * uUhp.y;
      if (posj.x >= 0.0 && posj.x <= uCssSize.x && posj.y >= uUhp.x && posj.y <= uCssSize.y) {
        acc += sampleLin(clamp((posj * invCss) * srcScale, halfSrcPx, uvSrcMax));
        wSum += 1.0;
      }
    }
    vec4 res = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0Src));
    o = uApplyRim > 0.5 ? res * rimCov : res;
    return;
  }
  vec2 q = (cssPos - uRect.xy) / uRect.z;
  float r2 = dot(q, q);
  if (r2 >= 0.9995) {
    q *= inversesqrt(max(1e-8, r2)) * sqrt(0.9995);
    r2 = 0.9995;
  }
  vec2 w = uChart == 2 ? (q / (1.0 + sqrt(max(0.0, 1.0 - r2)))) : q;
  float wSum = 0.0;
  for (int j = 0; j < 24; j++) {
    if (j >= uTaps) break;
    vec2 wj = labApplyF(uTapsMat[j], w);
    vec2 pj = uChart == 2 ? ((2.0 * wj) / (1.0 + dot(wj, wj))) : wj;
    vec2 posj = uRect.xy + pj * uRect.z;
    if (posj.x >= 0.0 && posj.x <= uCssSize.x && posj.y >= 0.0 && posj.y <= uCssSize.y) {
      acc += sampleLin(clamp((posj * invCss) * srcScale, halfSrcPx, uvSrcMax));
      wSum += 1.0;
    }
  }
  vec4 res = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0Src));
  o = uApplyRim > 0.5 ? res * rimCov : res;
}`;

const BAKE_DISPLAY_UV_FS = `#version 300 es
precision highp float;
precision highp int;
` + WALL_UBO_GLSL + `
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform int uCuspCount;
uniform mat3 uCuspInv[4];
out vec4 o;
` + HYP_GLSL + FOLD_H_DISPLAY_GLSL + `
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float distRim = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
  float rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;
  vec3 q = foldHypQ(pos, uChart, uUhp, uCenter, uRpx, uPicToDom, uWallCount, uMaxFoldSteps, uInradiusCosh);
  vec2 uvDom = zToUv(toDisc(q), uDomCenter, uDomHalf);
  float cuspPacked = -1.0;
  float cuspS = 0.0;
  if (uCuspCount > 0) {
    int bestC = -1;
    float bestS = -1e9;
    float bestX = 0.0;
    for (int c = 0; c < 4; c++) {
      if (c >= uCuspCount) break;
      vec3 pl = uCuspInv[c] * q;
      float den = pl.y + pl.z;
      if (den > 1e-6) {
        float y = 1.0 / den;
        float s = log(y);
        if (s > bestS) {
          bestS = s;
          bestC = c;
          bestX = pl.x * y;
        }
      }
    }
    if (bestC >= 0 && bestS > 0.60) {
      cuspPacked = float(bestC) + clamp(fract(bestX), 0.0, 0.99999);
      cuspS = bestS;
    }
  }
  o = vec4(uvDom, cuspPacked, cuspS);
}`;

const DISPLAY_CACHED_H_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uDye;
uniform sampler2D uDisplayUv;
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform float uDark;
uniform int uDyeRes;
uniform int uFilter;
uniform float uSimTime;
` + CUSP_DISPLAY_UNIFORMS_GLSL + HYP_CHILD_UNIFORMS_GLSL + `
out vec4 o;
` + SHADE_FLUID_GLSL + SAMPLE_CLAMPED_GLSL + CUSP_DISPLAY_GLSL + HYP_CHILD_SAMPLE_GLSL + `
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float distRim = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
  float rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;
  float rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
  vec4 uvRec = texelFetch(uDisplayUv, ivec2(gl_FragCoord.xy), 0);
  float mag = uFilter == 0 ? viewMagFromUv(uvRec.xy, float(uDyeRes)) : 0.0;
  float ppt = uFilter == 0 ? viewPptFromUv(uvRec.xy, float(uDyeRes)) : 0.0;
  vec4 dye;
  if (uCuspCount > 0 && uvRec.z >= 0.0) {
    int cIdx = clamp(int(floor(uvRec.z)), 0, 3);
    float uCusp = clamp(uvRec.z - float(cIdx), 0.0, 0.99999);
    float bestS = uvRec.w;
    float epsY = 0.5 / max(1.0, uCuspDyeSize.y);
    float vCusp = clamp((bestS - uCuspSRange.x) / max(1e-5, uCuspSRange.y - uCuspSRange.x), epsY, 1.0 - epsY);
    vec4 cInk = sampleCuspDye(cIdx, vec2(uCusp, vCusp));
    float w = smoothstep(0.60, 0.95, bestS);
    if (w >= 0.9999) {
      dye = cInk;
    } else {
      vec4 base = sampleDyeClamped(uDye, uvRec.xy, float(uDyeRes), uFilter, mag, ppt, uSimTime);
      dye = mix(base, cInk, w);
    }
  } else {
    dye = sampleDyeClamped(uDye, uvRec.xy, float(uDyeRes), uFilter, mag, ppt, uSimTime);
  }
  dye = applyHypChild(dye, pos, mag);
  float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  o = shadeFluid(dye, uDark, rimCov, rimSoft, 1.0, specMask, mag);
}`;

const DISPLAY_E_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uDye;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform float uDark;
uniform vec2 uDomCenter;
uniform int uDyeRes;
uniform float uScaleE;
uniform vec4 uVi0;
uniform vec4 uVi1;
uniform vec4 uVi0p;
uniform vec4 uVi1p;
uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform int uFrieze;
uniform float uStripHalf;
uniform int uFilter;
uniform vec3 uScreenToUvX;
uniform vec3 uScreenToUvY;
uniform vec3 uScreenToUvXp;
uniform vec3 uScreenToUvYp;
uniform int uSkipSymFold;
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform vec3 uRosette;
uniform float uSimTime;
uniform sampler2D uChildDye;
uniform vec4 uChildRect; // (originX, originY, invSpan, blendWeight)
uniform float uChildDyeRes;
uniform float uRpx;
uniform float uDpr;
uniform int uEuclidChart;
uniform vec4 uEuclidParam;
uniform mat3 uRiemannT;
uniform mat3 uRiemannTPrev;
uniform float uLpPanYPrev;
out vec4 o;
` + SHADE_FLUID_GLSL + `
vec4 sampleDyeChild(sampler2D tex, vec2 uv, float res, int filt, float mag) {
  float eps = 0.5 / max(1.0, res);
  if (filt == 1) return clamp(textureLod(tex, clamp(uv, vec2(eps), vec2(1.0 - eps)), 0.0), vec4(0.0), vec4(1.0));
  vec2 samplePos = uv * res;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(vec2(1e-5), w12);
  vec2 lo = vec2(eps);
  vec2 hi = vec2(1.0 - eps);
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
  vec4 resCol = (s0 * t0 + s1 * t1 + s2 * t2 + s3 * t3 + s4 * t4) / max(1e-5, s0 + s1 + s2 + s3 + s4);
  if (mag > 0.01) {
    vec4 nbMin = min(t2, min(min(t0, t4), min(t1, t3)));
    vec4 nbMax = max(t2, max(max(t0, t4), max(t1, t3)));
    vec4 nbAvg = 0.25 * (t0 + t1 + t3 + t4);
    resCol = clamp(resCol + (0.42 * mag) * (t2 - nbAvg), nbMin, nbMax);
  }
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
// A rosette is one square of the plane and no more: is this point of the lattice's own measure beyond it?
bool beyondRosette(vec2 uv) {
  return uRosette.x > 0.0 && max(abs(uv.x - 0.5), abs(uv.y - 0.5)) >= 0.5;
}
float tapPhaseE() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}
vec2 foldSymEWithSeam(vec2 uvLat, int frieze, out float seamFade) {
  vec2 bestUv = uvLat;
  seamFade = 1.0;
  if (uSymCount > 1) {
    float bestD2 = 1e9;
    float secondD2 = 1e9;
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec2 uvk = vec2(M.x * uvLat.x + M.y * uvLat.y + t.x, M.z * uvLat.x + M.w * uvLat.y + t.y);
      uvk.x = fract(uvk.x);
      if (frieze == 0) uvk.y = fract(uvk.y);
      else uvk.y = clamp(uvk.y, 0.001, 0.999);
      vec2 duv = uvk - uDomCenter;
      duv.x -= floor(duv.x + 0.5);
      if (frieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 dc = duv.x * uE1 + duv.y * uE2;
      float d2 = dot(dc, dc);
      if (d2 < bestD2) {
        secondD2 = bestD2;
        bestD2 = d2;
        bestUv = uvk;
      } else if (d2 < secondD2) {
        secondD2 = d2;
      }
    }
    seamFade = smoothstep(0.0, 0.025, sqrt(max(0.0, secondD2)) - sqrt(max(0.0, bestD2)));
  }
  return bestUv;
}
vec4 sampleDyeE(sampler2D tex, vec2 uv, float res, int frieze, int filt, float mag, float ppt, float simTime, vec2 symUv, float seamFade) {
  float eps = 0.5 / res;
  if (filt == 1) {
    vec2 tc = frieze != 0 ? vec2(uv.x, clamp(uv.y, eps, 1.0 - eps)) : uv;
    return clamp(textureLod(tex, tc, 0.0), vec4(0.0), vec4(1.0));
  }
  vec2 samplePos = uv * res;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(vec2(1e-5), w12);
  vec2 tc0 = (texPos1 - 1.0) / res;
  vec2 tc3 = (texPos1 + 2.0) / res;
  vec2 tc12 = (texPos1 + offset12) / res;
  float s0 = w0.x * w12.y;
  float s1 = w12.x * w0.y;
  float s2 = w12.x * w12.y;
  float s3 = w12.x * w3.y;
  float s4 = w3.x * w12.y;
  vec4 t0, t1, t2, t3, t4;
  if (frieze == 0) {
    t0 = textureLod(tex, vec2(tc0.x, tc12.y), 0.0);
    t1 = textureLod(tex, vec2(tc12.x, tc0.y), 0.0);
    t2 = textureLod(tex, tc12, 0.0);
    t3 = textureLod(tex, vec2(tc12.x, tc3.y), 0.0);
    t4 = textureLod(tex, vec2(tc3.x, tc12.y), 0.0);
  } else {
    float hi = 1.0 - eps;
    float y0 = clamp(tc0.y, eps, hi);
    float y12 = clamp(tc12.y, eps, hi);
    float y3 = clamp(tc3.y, eps, hi);
    t0 = textureLod(tex, vec2(tc0.x, y12), 0.0);
    t1 = textureLod(tex, vec2(tc12.x, y0), 0.0);
    t2 = textureLod(tex, vec2(tc12.x, y12), 0.0);
    t3 = textureLod(tex, vec2(tc12.x, y3), 0.0);
    t4 = textureLod(tex, vec2(tc3.x, y12), 0.0);
  }
  vec4 resCol = (s0 * t0 + s1 * t1 + s2 * t2 + s3 * t3 + s4 * t4) / max(1e-5, s0 + s1 + s2 + s3 + s4);
  if (mag > 0.01) {
    vec4 nbMin = min(t2, min(min(t0, t4), min(t1, t3)));
    vec4 nbMax = max(t2, max(max(t0, t4), max(t1, t3)));
    vec4 nbAvg = 0.25 * (t0 + t1 + t3 + t4);
    resCol = clamp(resCol + (0.52 * mag) * (t2 - nbAvg), nbMin, nbMax);
  }
  return clamp(resCol, vec4(0.0), vec4(1.0));
}
vec4 applyChildDyeE(vec4 baseDye, vec2 xmW, float mag) {
  if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
    vec2 cUv = (xmW - uChildRect.xy) * uChildRect.z;
    if (cUv.x > 0.004 && cUv.x < 0.996 && cUv.y > 0.004 && cUv.y < 0.996) {
      float edge = smoothstep(0.004, 0.075, min(min(cUv.x, 1.0 - cUv.x), min(cUv.y, 1.0 - cUv.y)));
      vec4 childCol = sampleDyeChild(uChildDye, cUv, uChildDyeRes, uFilter, mag);
      return mix(baseDye, childCol, edge * uChildRect.w);
    }
  }
  return baseDye;
}
vec2 foldSymE(vec2 uvLat, int frieze) {
  float sf;
  return foldSymEWithSeam(uvLat, frieze, sf);
}
vec4 evalDyeAtXm(vec2 xmPos, int frieze, int filt, float mag, float ppt, float simTime) {
  vec2 uvRaw = vec2(uInv.x * xmPos.x + uInv.y * xmPos.y, uInv.z * xmPos.x + uInv.w * xmPos.y + (frieze != 0 ? 0.5 : 0.0));
  if (frieze == 0) {
    if (beyondRosette(uvRaw)) return vec4(0.0);
    vec2 uvl = fract(uvRaw);
    float sf = 1.0;
    vec2 symUv = uSkipSymFold == 0 ? foldSymEWithSeam(uvl, 0, sf) : uvl;
    vec2 baseUv = uSkipSymFold != 0 ? uvl : symUv;
    return sampleDyeE(uDye, baseUv, float(uDyeRes), 0, filt, mag, ppt, simTime, symUv, sf);
  }
  vec2 uvl = vec2(fract(uvRaw.x), clamp(uvRaw.y, 0.001, 0.999));
  float sf = 1.0;
  vec2 symUv = (ppt > 1.35 || uSkipSymFold == 0) ? foldSymEWithSeam(uvl, 1, sf) : uvl;
  vec2 baseUv = uSkipSymFold != 0 ? uvl : symUv;
  return sampleDyeE(uDye, baseUv, float(uDyeRes), 1, filt, mag, ppt, simTime, symUv, sf);
}
void main() {
  float rimCov = 1.0;
  float rimSoft = 1.0;
  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  float ph = taps > 1 ? tapPhaseE() : 0.0;
  vec4 dye = vec4(0.0);
  if (uEuclidChart != 0) {
    vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
    float globeShade = 1.0;
    float specMask = 1.0;
    float localScale = max(1.0, uScaleE);
    vec2 wp = vec2(0.0);
    float infFade = 1.0;
    vec3 pScreen = vec3(0.0, 0.0, 1.0);
    vec3 qRiem = vec3(0.0, 0.0, 1.0);
    vec2 dLp = vec2(0.0);
    float thetaLp = 0.0;
    if (uEuclidChart == 1) {
      float distRim = length(pos - uCenter) - uRpx;
      rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
      if (rimCov <= 0.002) discard;
      rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
      specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
      vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
      float r2 = dot(u, u);
      if (r2 > 0.9994) {
        u *= inversesqrt(r2) * sqrt(0.9994);
        r2 = 0.9994;
      }
      float oneMinusR2 = max(6e-4, 1.0 - r2);
      float s = inversesqrt(oneMinusR2);
      wp = uEuclidParam.x * u * s;
      localScale = (uRpx / max(1e-3, uEuclidParam.x)) * oneMinusR2;
      if (oneMinusR2 < 0.03) infFade = smoothstep(0.002, 0.030, oneMinusR2);
    } else if (uEuclidChart == 2) {
      float distRim = length(pos - uCenter) - uRpx;
      rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
      if (rimCov <= 0.002) discard;
      rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
      specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
      vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
      float r2 = dot(u, u);
      if (r2 >= 1.0) {
        u *= inversesqrt(r2) * 0.9999;
        r2 = dot(u, u);
      }
      pScreen = vec3(u, sqrt(max(0.0, 1.0 - r2)));
      globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
      qRiem = uRiemannT * pScreen;
      float denom = max(1e-4, 1.0 + qRiem.z);
      wp = uEuclidParam.x * qRiem.xy / denom;
      localScale = (uRpx / max(1e-3, uEuclidParam.x)) * denom * (0.82 + 0.18 * pScreen.z);
      if (uFrieze == 0 && uRosette.x <= 0.0 && denom < 0.025) {
        infFade = smoothstep(0.002, 0.025, denom);
      }
    } else if (uEuclidChart == 3) {
      vec2 d = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
      float r = length(d);
      if (r < 2.0) discard;
      rimCov *= smoothstep(1.5, 3.0, r);
      float theta = atan(d.x, d.y);
      float ringKappa = uEuclidParam.x;
      float ringMid = uEuclidParam.y;
      wp = vec2(ringKappa * theta, ringKappa * log(r / ringMid));
      localScale = r / max(1e-3, ringKappa);
    } else {
      dLp = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
      float lpScale = uEuclidParam.x;
      float lpLogCenter = uEuclidParam.y;
      thetaLp = dLp.x / lpScale;
      float r = exp(clamp(lpLogCenter + dLp.y / lpScale, -10.0, 6.0));
      wp = vec2(r * sin(thetaLp), r * cos(thetaLp));
      localScale = lpScale / max(1e-4, r);
    }
    vec2 roCenter = uRosette.x > 0.0 ? 0.5 * (uE1 + uE2) : vec2(0.0);
    vec2 xm = (uEuclidChart == 4)
      ? vec2(uVi0.x * wp.x + uVi0.y * wp.y, uVi1.x * wp.x + uVi1.y * wp.y) + roCenter
      : vec2(uVi0.x * wp.x + uVi0.y * wp.y + uVi0.z, uVi1.x * wp.x + uVi1.y * wp.y + uVi1.z);
    if (uFrieze != 0) {
      float stripDist = abs(xm.y) - uStripHalf;
      float pxFade = max(0.03 * uStripHalf, 2.5 / max(1.0, localScale));
      float stripCov = smoothstep(pxFade, -0.5 * pxFade, stripDist);
      if (uEuclidChart == 2) {
        rimCov *= stripCov;
        rimSoft = min(rimSoft, smoothstep(0.0, 2.0 * pxFade, -stripDist));
      } else {
        rimCov *= stripCov;
        if (rimCov <= 0.002) discard;
        rimSoft = smoothstep(0.0, 2.0 * pxFade, -stripDist);
      }
    }
    float invScalePx = 1.0 / max(1e-4, localScale * max(1.0, uDpr));
    float latInvMin = min(length(uInv.xy), length(uInv.zw));
    float tppC = float(uDyeRes) * invScalePx * latInvMin;
    float magC = (taps <= 1 && uFilter == 0) ? smoothstep(0.95, 0.22, tppC) : 0.0;
    float pptC = (taps <= 1 && uFilter == 0) ? (1.0 / max(0.02, tppC)) : 0.0;
    if (taps > 1) {
      if (uEuclidChart == 2) {
        vec3 qPrev = uRiemannTPrev * pScreen;
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          float tFrac = uOpen * (float(j) + ph) / float(taps);
          vec3 qJ = normalize(mix(qRiem, qPrev, tFrac));
          float denomJ = max(1e-4, 1.0 + qJ.z);
          vec2 wpJ = uEuclidParam.x * qJ.xy / denomJ;
          vec2 xm0J = vec2(uVi0.x * wpJ.x + uVi0.y * wpJ.y + uVi0.z, uVi1.x * wpJ.x + uVi1.y * wpJ.y + uVi1.z);
          vec2 xmPJ = vec2(uVi0p.x * wpJ.x + uVi0p.y * wpJ.y + uVi0p.z, uVi1p.x * wpJ.x + uVi1p.y * wpJ.y + uVi1p.z);
          float fadeJ = (uFrieze == 0 && uRosette.x <= 0.0 && denomJ < 0.025) ? smoothstep(0.002, 0.025, denomJ) : 1.0;
          dye += evalDyeAtXm(mix(xm0J, xmPJ, tFrac), uFrieze, uFilter, 0.0, 0.0, 0.0) * fadeJ;
        }
      } else if (uEuclidChart == 4) {
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          float tFrac = uOpen * (float(j) + ph) / float(taps);
          float lcJ = mix(uEuclidParam.y, uLpPanYPrev, tFrac);
          float rJ = exp(clamp(lcJ + dLp.y / uEuclidParam.x, -10.0, 6.0));
          vec2 wpJ = vec2(rJ * sin(thetaLp), rJ * cos(thetaLp));
          vec2 xm0J = vec2(uVi0.x * wpJ.x + uVi0.y * wpJ.y, uVi1.x * wpJ.x + uVi1.y * wpJ.y) + roCenter;
          vec2 xmPJ = vec2(uVi0p.x * wpJ.x + uVi0p.y * wpJ.y, uVi1p.x * wpJ.x + uVi1p.y * wpJ.y) + roCenter;
          dye += evalDyeAtXm(mix(xm0J, xmPJ, tFrac), 0, uFilter, 0.0, 0.0, 0.0);
        }
      } else {
        vec2 xp = vec2(uVi0p.x * wp.x + uVi0p.y * wp.y + uVi0p.z, uVi1p.x * wp.x + uVi1p.y * wp.y + uVi1p.z);
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          dye += evalDyeAtXm(mix(xm, xp, uOpen * (float(j) + ph) / float(taps)), uFrieze, uFilter, 0.0, 0.0, 0.0) * infFade;
        }
      }
      dye /= float(taps);
    } else {
      dye = evalDyeAtXm(xm, uFrieze, uFilter, magC, pptC, uSimTime) * infFade;
    }
    o = shadeFluid(dye, uDark, rimCov, rimSoft, globeShade, specMask, magC);
    return;
  }
  if (uFrieze == 0) {
    vec2 uv0 = vec2(
      uScreenToUvX.x * gl_FragCoord.x + uScreenToUvX.y * gl_FragCoord.y + uScreenToUvX.z,
      uScreenToUvY.x * gl_FragCoord.x + uScreenToUvY.y * gl_FragCoord.y + uScreenToUvY.z
    );
    float magE = (taps <= 1 && uFilter == 0) ? viewMagFromUv(uv0, float(uDyeRes)) : 0.0;
    float pptE = (taps <= 1 && uFilter == 0) ? viewPptFromUv(uv0, float(uDyeRes)) : 0.0;
    if (taps > 1) {
      vec2 posW = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
      vec2 wpW = vec2((posW.x - uCenter.x) / uScaleE, -(posW.y - uCenter.y) / uScaleE);
      vec2 xm0 = vec2(uVi0.x * wpW.x + uVi0.y * wpW.y + uVi0.z, uVi1.x * wpW.x + uVi1.y * wpW.y + uVi1.z);
      vec2 xmP = vec2(uVi0p.x * wpW.x + uVi0p.y * wpW.y + uVi0p.z, uVi1p.x * wpW.x + uVi1p.y * wpW.y + uVi1p.z);
      vec2 uvP = vec2(
        uScreenToUvXp.x * gl_FragCoord.x + uScreenToUvXp.y * gl_FragCoord.y + uScreenToUvXp.z,
        uScreenToUvYp.x * gl_FragCoord.x + uScreenToUvYp.y * gl_FragCoord.y + uScreenToUvYp.z
      );
      for (int j = 0; j < 8; j++) {
        if (j >= taps) break;
        float tFrac = uOpen * (float(j) + ph) / float(taps);
        vec2 uvRaw = mix(uv0, uvP, tFrac);
        if (beyondRosette(uvRaw)) continue;
        vec2 uvl = fract(uvRaw);
        vec2 su = uSkipSymFold != 0 ? uvl : foldSymE(uvl, 0);
        vec4 tapCol = sampleDyeE(uDye, su, float(uDyeRes), 0, uFilter, 0.0, 0.0, 0.0, su, 0.0);
        if (uChildRect.w > 0.001) tapCol = applyChildDyeE(tapCol, mix(xm0, xmP, tFrac), 0.0);
        dye += tapCol;
      }
      dye /= float(taps);
    } else if (!beyondRosette(uv0)) {
      vec2 uvl = fract(uv0);
      float sf = 1.0;
      vec2 symUv = uSkipSymFold == 0 ? foldSymEWithSeam(uvl, 0, sf) : uvl;
      vec2 baseUv = uSkipSymFold != 0 ? uvl : symUv;
      dye = sampleDyeE(uDye, baseUv, float(uDyeRes), 0, uFilter, magE, pptE, uSimTime, symUv, sf);
      if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
        vec2 posW = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
        vec2 wpW = vec2((posW.x - uCenter.x) / uScaleE, -(posW.y - uCenter.y) / uScaleE);
        vec2 xmW = vec2(uVi0.x * wpW.x + uVi0.y * wpW.y + uVi0.z, uVi1.x * wpW.x + uVi1.y * wpW.y + uVi1.z);
        dye = applyChildDyeE(dye, xmW, magE);
      }
    }
    o = shadeFluid(dye, uDark, 1.0, 1.0, 1.0, 1.0, magE);
    return;
  }
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec2 wp = vec2((pos.x - uCenter.x) / uScaleE, -(pos.y - uCenter.y) / uScaleE);
  vec2 xm = vec2(uVi0.x * wp.x + uVi0.y * wp.y + uVi0.z, uVi1.x * wp.x + uVi1.y * wp.y + uVi1.z);
  float stripDist = abs(xm.y) - uStripHalf;
  float pxFade = max(0.03 * uStripHalf, 2.5 / max(1.0, uScaleE));
  rimCov = smoothstep(pxFade, -0.5 * pxFade, stripDist);
  if (rimCov <= 0.002) discard;
  rimSoft = smoothstep(0.0, 2.0 * pxFade, -stripDist);
  float magF = 0.0;
  if (taps > 1) {
    vec2 xp = vec2(uVi0p.x * wp.x + uVi0p.y * wp.y + uVi0p.z, uVi1p.x * wp.x + uVi1p.y * wp.y + uVi1p.z);
    for (int j = 0; j < 8; j++) {
      if (j >= taps) break;
      vec2 xj = mix(xm, xp, uOpen * (float(j) + ph) / float(taps));
      vec2 uvl = vec2(fract(uInv.x * xj.x + uInv.y * xj.y), clamp(uInv.z * xj.x + uInv.w * xj.y + 0.5, 0.001, 0.999));
      vec2 su = uSkipSymFold != 0 ? uvl : foldSymE(uvl, 1);
      vec4 tapCol = sampleDyeE(uDye, su, float(uDyeRes), 1, uFilter, 0.0, 0.0, 0.0, su, 0.0);
      if (uChildRect.w > 0.001) tapCol = applyChildDyeE(tapCol, xj, 0.0);
      dye += tapCol;
    }
    dye /= float(taps);
  } else {
    vec2 uvRaw = vec2(uInv.x * xm.x + uInv.y * xm.y, clamp(uInv.z * xm.x + uInv.w * xm.y + 0.5, 0.001, 0.999));
    vec2 uvl = vec2(fract(uvRaw.x), uvRaw.y);
    magF = uFilter == 0 ? viewMagFromUv(uvRaw, float(uDyeRes)) : 0.0;
    float pptF = uFilter == 0 ? viewPptFromUv(uvRaw, float(uDyeRes)) : 0.0;
    float sf = 1.0;
    vec2 symUv = (pptF > 1.35 || uSkipSymFold == 0) ? foldSymEWithSeam(uvl, 1, sf) : uvl;
    vec2 baseUv = uSkipSymFold != 0 ? uvl : symUv;
    dye = sampleDyeE(uDye, baseUv, float(uDyeRes), 1, uFilter, magF, pptF, uSimTime, symUv, sf);
    dye = applyChildDyeE(dye, xm, magF);
  }
  o = shadeFluid(dye, uDark, rimCov, rimSoft, 1.0, 1.0, magF);
}`;

const DISPLAY_S_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uDye;
uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uPeircePan;
uniform vec2 uPeircePanPrev;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
uniform mat3 uPicToDomPrev;
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform float uDark;
uniform int uDyeRes;
uniform int uFilter;
out vec4 o;
` + OCT_GLSL + PEIRCE_GLSL + SHADE_FLUID_GLSL + `
float tapPhaseS() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}
vec4 sampleDyeOct(sampler2D tex, vec2 uv, float res, int filt) {
  if (filt == 1) return clamp(textureLod(tex, octWrapUV(uv), 0.0), vec4(0.0), vec4(1.0));
  vec2 samplePos = uv * res;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(vec2(1e-5), w12);
  vec2 tc0 = (texPos1 - 1.0) / res;
  vec2 tc3 = (texPos1 + 2.0) / res;
  vec2 tc12 = (texPos1 + offset12) / res;
  float s0 = w0.x * w12.y;
  float s1 = w12.x * w0.y;
  float s2 = w12.x * w12.y;
  float s3 = w12.x * w3.y;
  float s4 = w3.x * w12.y;
  vec4 acc = s0 * textureLod(tex, octWrapUV(vec2(tc0.x, tc12.y)), 0.0)
           + s1 * textureLod(tex, octWrapUV(vec2(tc12.x, tc0.y)), 0.0)
           + s2 * textureLod(tex, octWrapUV(tc12), 0.0)
           + s3 * textureLod(tex, octWrapUV(vec2(tc12.x, tc3.y)), 0.0)
           + s4 * textureLod(tex, octWrapUV(vec2(tc3.x, tc12.y)), 0.0);
  return clamp(acc / max(1e-5, s0 + s1 + s2 + s3 + s4), vec4(0.0), vec4(1.0));
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  vec4 dye = vec4(0.0);
  if (uSphereChart == 0) {
    float distRim = length(pos - uCenter) - uRpx;
    float rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002) discard;
    float rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
    vec2 uvDisk = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(uvDisk, uvDisk);
    if (r2 >= 1.0) {
      uvDisk *= inversesqrt(r2) * 0.9999;
      r2 = dot(uvDisk, uvDisk);
    }
    vec3 pScreen = vec3(uvDisk, sqrt(max(0.0, 1.0 - r2)));
    vec3 pWorld = normalize(uPicToDom * pScreen);
    if (taps > 1) {
      float ph = tapPhaseS();
      vec3 pBefore = normalize(uPicToDomPrev * pScreen);
      for (int j = 0; j < 8; j++) {
        if (j >= taps) break;
        dye += sampleDyeOct(uDye, octEncode(normalize(mix(pWorld, pBefore, uOpen * (float(j) + ph) / float(taps)))), float(uDyeRes), uFilter);
      }
      dye /= float(taps);
    } else {
      dye = sampleDyeOct(uDye, octEncode(pWorld), float(uDyeRes), uFilter);
    }
    float globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
    float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
    o = shadeFluid(dye, uDark, rimCov, rimSoft, globeShade, specMask, 0.0);
    return;
  }
  if (uSphereChart == 1) {
    vec2 uv = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    float r2 = dot(uv, uv);
    vec3 pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
    vec3 pWorld = normalize(uPicToDom * pScreen);
    if (taps > 1) {
      float ph = tapPhaseS();
      vec3 pBefore = normalize(uPicToDomPrev * pScreen);
      for (int j = 0; j < 8; j++) {
        if (j >= taps) break;
        dye += sampleDyeOct(uDye, octEncode(normalize(mix(pWorld, pBefore, uOpen * (float(j) + ph) / float(taps)))), float(uDyeRes), uFilter);
      }
      dye /= float(taps);
    } else {
      dye = sampleDyeOct(uDye, octEncode(pWorld), float(uDyeRes), uFilter);
    }
    o = shadeFluid(dye, uDark, 1.0, 1.0, 1.0, 1.0, 0.0);
    return;
  }
  vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
  if (taps > 1) {
    float ph = tapPhaseS();
    for (int j = 0; j < 8; j++) {
      if (j >= taps) break;
      float f = uOpen * (float(j) + ph) / float(taps);
      vec3 pSc = peirceToS2(baseZ - mix(uPeircePan, uPeircePanPrev, f));
      vec3 pW = normalize(mix(normalize(uPicToDom * pSc), normalize(uPicToDomPrev * pSc), f));
      dye += sampleDyeOct(uDye, octEncode(pW), float(uDyeRes), uFilter);
    }
    dye /= float(taps);
  } else {
    vec3 pWorld = normalize(uPicToDom * peirceToS2(baseZ - uPeircePan));
    dye = sampleDyeOct(uDye, octEncode(pWorld), float(uDyeRes), uFilter);
  }
  o = shadeFluid(dye, uDark, 1.0, 1.0, 1.0, 1.0, 0.0);
}`;

export const FLUID_SHADERS = Object.freeze({
  QUAD_VS,
  DISPLAY_VS,
  BAKE_FOLD_LUT_FS,
  REMAP_FS,
  SPLAT_VEL_FS,
  SPLAT_DYE_FS,
  BATCH_SPLAT_VEL_FS,
  BATCH_SPLAT_DYE_FS,
  SYNC_VEL_FS,
  SYNC_DYE_FS,
  CURL_FS,
  VORTICITY_FS,
  DIVERGENCE_FS,
  CLEAR_PRESSURE_FS,
  PRESSURE_FS,
  GRAD_SUB_FS,
  ADVECT_VEL_FS,
  ADVECT_DYE_FS,
  MACCORMACK_DYE_FS,
  SEEP_DYE_FS,
  DISPLAY_FS,
  DISPLAY_H_FS,
  DISPLAY_H_FAST_FS,
  FLOW_FLUID_H_FS,
  BAKE_DISPLAY_UV_FS,
  DISPLAY_CACHED_H_FS,
  DISPLAY_E_FS,
  DISPLAY_S_FS,
  uboName: 'WallBlock',
  splatUboName: 'SplatBlock',
  maxWalls: MAX_FLUID_WALLS,
  maxSplatCopies: MAX_SPLAT_COPIES,
  maxBatchCopies: MAX_BATCH_COPIES,
  maxBatchJets: MAX_BATCH_JETS,
});

/** The sparks' shaders (kept apart from FLUID_SHADERS, whose count the tests of the fluid's own passes hold). */
export const SPARK_SHADERS = Object.freeze({ SPARK_UPDATE_FS, SPARK_DRAW_VS, SPARK_DRAW_FS, SPARK_FADE_FS, SPARK_LIT_FS });

function detectDevice() {
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const smallScreen = typeof screen !== 'undefined' && Math.min(screen.width || 9999, screen.height || 9999) <= 500;
  const smallViewport = typeof window !== 'undefined' && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500;
  const isPhone = smallScreen || (coarse && smallViewport);
  const isTouch = coarse || isPhone;
  return { isPhone, isTouch };
}

function toColMajor3(M, out) {
  out[0] = M[0]; out[1] = M[3]; out[2] = M[6];
  out[3] = M[1]; out[4] = M[4]; out[5] = M[7];
  out[6] = M[2]; out[7] = M[5]; out[8] = M[8];
  return out;
}

function jsOctEncode(p) {
  const s = Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]);
  const invS = 1 / Math.max(1e-6, s);
  let ux = p[0] * invS;
  let uy = p[1] * invS;
  if (p[2] < 0) {
    const nx = (1 - Math.abs(uy)) * (ux >= 0 ? 1 : -1);
    const ny = (1 - Math.abs(ux)) * (uy >= 0 ? 1 : -1);
    ux = nx;
    uy = ny;
  }
  return [0.5 * ux + 0.5, 0.5 * uy + 0.5];
}

function jsOctDecode(u, v) {
  const fx = u * 2 - 1;
  const fy = v * 2 - 1;
  let x = fx;
  let y = fy;
  const z = 1 - Math.abs(fx) - Math.abs(fy);
  if (z < 0) {
    const t = -z;
    x += x >= 0 ? -t : t;
    y += y >= 0 ? -t : t;
  }
  const invLen = 1 / Math.max(1e-12, Math.hypot(x, y, z));
  return [x * invLen, y * invLen, z * invLen];
}

function jsOctBasis(p) {
  const d = Math.max(1e-4, 1 + p[2]);
  let e1x = 1 - (p[0] * p[0]) / d, e1y = -(p[0] * p[1]) / d, e1z = -p[0];
  let e2x = -(p[0] * p[1]) / d, e2y = 1 - (p[1] * p[1]) / d, e2z = -p[1];
  const l1 = Math.hypot(e1x, e1y, e1z) || 1;
  const l2 = Math.hypot(e2x, e2y, e2z) || 1;
  return [
    [e1x / l1, e1y / l1, e1z / l1],
    [e2x / l2, e2y / l2, e2z / l2],
  ];
}

function det3(M) {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

const DEFAULT_E_SYMS = [
  { M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1], det: 1 },
  { M: [-1, 0, 0, -1], t: [0, 0], A: [-1, 0, 0, -1], det: 1 },
];

function buildFallbackBurst(domain) {
  if (!domain) return [];
  const palette = [
    [0.96, 0.34, 0.46],
    [0.18, 0.88, 0.78],
    [0.98, 0.74, 0.22],
    [0.54, 0.44, 0.98],
  ];
  if (domain.kind === 'E') {
    const r = domain.splatRadius || 0.14;
    const pts = domain.frieze
      ? [[0.22, 0.34], [0.76, 0.32], [0.35, 0.64], [0.68, 0.68]]
      : [[0.22, 0.28], [0.76, 0.22], [0.35, 0.65], [0.68, 0.74]];
    const vels = [[2.8, 3.6], [-3.4, 2.5], [3.2, -2.9], [-2.7, -3.5]];
    return pts.map((uv, i) => ({ kind: 'E', uv, v: vels[i], color: palette[i], radius: r }));
  }
  if (domain.kind === 'S') {
    const r = domain.splatRadius || 0.14;
    const p0raw = domain.p0 || [0.17, 0.31, 0.935];
    const p0Len = Math.hypot(p0raw[0], p0raw[1], p0raw[2]) || 1;
    const p0 = [p0raw[0] / p0Len, p0raw[1] / p0Len, p0raw[2] / p0Len];
    const [e1, e2] = jsOctBasis(p0);
    const rad = Math.min(0.28, r * 1.9);
    const ca = Math.cos(rad), sa = Math.sin(rad);
    const out = [];
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.35;
      const cx = Math.cos(a), sy = Math.sin(a);
      const tx = cx * e1[0] + sy * e2[0];
      const ty = cx * e1[1] + sy * e2[1];
      const tz = cx * e1[2] + sy * e2[2];
      const p = [ca * p0[0] + sa * tx, ca * p0[1] + sa * ty, ca * p0[2] + sa * tz];
      const bx = -sy * e1[0] + cx * e2[0];
      const by = -sy * e1[1] + cx * e2[1];
      const bz = -sy * e1[2] + cx * e2[2];
      // Project onto tangent plane of p so velocity is purely tangential on S^2.
      const dotP = bx * p[0] + by * p[1] + bz * p[2];
      const vx = (bx - dotP * p[0]) * 4.0;
      const vy = (by - dotP * p[1]) * 4.0;
      const vz = (bz - dotP * p[2]) * 4.0;
      const sp = { p, v: [vx, vy, vz] };
      out.push({ kind: 'S', splats: [sp], copies: [sp], color: palette[i], radius: r });
    }
    return out;
  }
  const r = domain.splatRadius || 0.14;
  const rad = Math.min(0.28, (domain.rBox || 0.9) * 0.22);
  const out = [];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.35;
    const x = rad * Math.cos(a);
    const y = rad * Math.sin(a);
    const r2 = x * x + y * y;
    const k = 1 / Math.max(1e-6, 1 - r2);
    const q = [2 * x * k, 2 * y * k, (1 + r2) * k];
    const v = [-4.2 * Math.sin(a), 4.2 * Math.cos(a)];
    out.push({ kind: 'H', copies: [{ q, v }], color: palette[i], radius: r });
  }
  return out;
}

export function createFluidGL(overlayCanvas, opts = {}) {
  const { isPhone, isTouch } = detectDevice();
  const isMobile = isTouch;
  const BASE_SIM_RES = isPhone ? 128 : 160;
  let SIM_RES = BASE_SIM_RES;
  // The ink's grid. A sphere is one texture from pole to pole (an octahedron's map), and the half of it that faces
  // the eye fills the picture: at the grid every other surface has, one texel of ink was three pixels of the picture
  // across, six on a screen of two pixels to the point. His note of Fri 4 Dec 2026, of 2*2 in the Jets: "The two star
  // two is a circle, so the jets are kind of low resolution. I think it can be improved". So a sphere's ink has twice
  // the grid each way (setDyeGrid, from setDomain). The flow's grid is left as it is: the streams are tuned to it.
  const DYE_RES_FLAT = isPhone ? 256 : 512, DYE_RES_SPHERE = 2 * DYE_RES_FLAT;
  let DYE_RES = DYE_RES_FLAT;
  const SPHERE_SIM_FACE_RES = isPhone ? SPHERE_SIM_RES_PHONE : SPHERE_SIM_RES_DESKTOP;
  const SPHERE_DYE_FACE_RES = isPhone ? SPHERE_DYE_RES_PHONE : SPHERE_DYE_RES_DESKTOP;
  const PRESSURE_ITERS = isPhone ? 10 : 14;
  const MAX_FOLD_STEPS = isPhone ? 28 : 40;

  let perfHooks = opts && opts.perf ? opts.perf : null;
  let onGlChange = opts && typeof opts.onGl === 'function' ? opts.onGl : null;
  let knobsGetter = opts && typeof opts.getKnob === 'function' ? opts.getKnob : null;
  let spanSplat = -1;
  let spanPressure = -1;
  let spanAdvect = -1;
  let spanRender = -1;

  let currentDomain = null;
  let pendingDomain = null;
  let sphereGL = null;
  let cuspGL = null;
  let zoomGL = null;
  let hypZoomGL = null;
  let bloomPass = null;
  let lastViewE = null;
  let lastViewH = null;
  let lastStepDt = 1 / 60;
  let lastFidelityMetrics = null;
  let lastSceneTex = null;
  const pendingTransitions = [];
  let simTime = 0;
  let awakeUntilSim = 0;
  let energy = 0;
  // (what the Fluid print runs on; the Jets print sets its own with setTuning)
  const TUNING = { velFade: 0.985, dyeFade: 0.9975, curl: 28.0, seep: 0, seepCap: 0.7, seepReach: 2 };
  let velFade = TUNING.velFade, dyeFade = TUNING.dyeFade, curlStrength = TUNING.curl;
  let seepRate = TUNING.seep, seepCap = TUNING.seepCap, seepReach = TUNING.seepReach;
  let stepCount = 0;
  let drsScale = 1.0;
  let emaFrameMs = 16.67;
  const splatQueue = [];

  function domainBox(domain) {
    if (!domain) return { cx: 0, cy: 0, hx: 0.96, hy: 0.96 };
    const r = domain.rBox || 0.96;
    const dc = domain.domCenter;
    const dh = domain.domHalf;
    return {
      cx: dc ? dc[0] : 0,
      cy: dc ? dc[1] : 0,
      hx: dh ? dh[0] : r,
      hy: dh ? dh[1] : r,
    };
  }

  let curShutScale = isPhone ? 0.67 : 1.0;
  let activeMovingTouch = false;
  let lastCuspCadence = 'auto';
  let lastFlowTaps = null;

  const makeStats = (extra = {}) => {
    const isSphere = !!(currentDomain && currentDomain.kind === 'S');
    const box = currentDomain && currentDomain.kind === 'H' ? domainBox(currentDomain) : null;
    return {
      ready: false,
      active: false,
      lost: false,
      awake: false,
      mode: currentDomain ? currentDomain.kind : null,
      simRes: isSphere ? (sphereGL ? sphereGL.simFaceRes : SPHERE_SIM_FACE_RES) : SIM_RES,
      dyeRes: isSphere ? 2 * SPHERE_DYE_FACE_RES : DYE_RES,
      pressureIters: isSphere ? (sphereGL ? sphereGL.pressureIters : (isPhone ? 12 : 14)) : PRESSURE_ITERS,
      maxFoldSteps: MAX_FOLD_STEPS,
      ...(isSphere ? {
        sphereSolver: 'cubemap',
        sphereSimFaceRes: sphereGL ? sphereGL.simFaceRes : SPHERE_SIM_FACE_RES,
        sphereDyeFaceRes: SPHERE_DYE_FACE_RES,
        sphereMrtWidth: sphereGL && typeof sphereGL.mrtWidth === 'function' ? sphereGL.mrtWidth() : 0,
      } : {}),
      domCenter: box ? [box.cx, box.cy] : null,
      domHalf: box ? [box.hx, box.hy] : null,
      drsScale,
      isPhone,
      hypZoomActive: !!(hypZoomGL && hypZoomGL.isActive()),
      bloomActive: !!flag('fluid.bloom'),
      isMobile,
      emaFrameMs,
      stepCount,
      queueLen: splatQueue.length,
      format: 'none',
      frames: 0,
      shutFrames: 0,
      shut: null,
      shutScale: curShutScale,
      cuspCadence: lastCuspCadence,
      movingTouch: activeMovingTouch,
      flowTaps: lastFlowTaps ? { ...lastFlowTaps } : null,
      cuspCount: cuspGL ? cuspGL.count() : 0,
      zoomActive: !!(zoomGL && zoomGL.isActive()),
      zoomSpan: zoomGL && zoomGL.isActive() ? zoomGL.rect().span : 0,
      ...extra,
    };
  };

  if (typeof document === 'undefined' || !overlayCanvas) {
    return {
      canvas: null,
      get gl() { return null; },
      isReady: () => false,
      isActive: () => false,
      setVisible: () => {},
      setDomain: (domain) => { currentDomain = domain || null; },
      setTuning: () => ({ velFade, dyeFade, curl: curlStrength, seep: seepRate, seepCap, seepReach }),
      setSparkLook: () => ({ ...SPARK_LOOK }),
      setSpecks: () => ({ ...SPECK_LOOK, tint: [...SPECK_LOOK.tint] }),
      readSpecks: () => [],
      setPerf: () => {},
      setKnobGetter: () => {},
      finishGl: () => {},
      queueSplat: () => {},
      burst: () => {},
      clear: () => {},
      step: () => false,
      render: () => false,
      redraw: () => false,
      isAwake: () => false,
      invalidateSize: () => {},
      stats: () => makeStats(),
    };
  }

  const glCanvas = document.createElement('canvas');
  glCanvas.className = 'fluid-gl';
  glCanvas.setAttribute('aria-hidden', 'true');
  glCanvas.setAttribute('data-ss-comments', 'off');
  glCanvas.style.visibility = 'hidden';
  if (overlayCanvas.parentElement) {
    overlayCanvas.parentElement.insertBefore(glCanvas, overlayCanvas);
  }

  let gl = null;
  let initTried = false;
  let ready = false;
  let lost = false;
  let active = false;
  let activeWant = false;
  let simFormatName = 'none';
  let lastRenderArgs = null;
  let lastRenderChart = 'disc';
  let lastRenderZoom = 1;
  let shutTurn = 0, renderCount = 0, shutCount = 0, lastShut = null;      // (the shutter: fluid-gl's render, `before`)
  let velFmtNow = null, scalarFmtNow = null, dyeFmtNow = null, lutFmtNow = null; // (the formats the grids were made in)
  let lastCanvasW = 0;
  let lastCanvasH = 0;
  let curVpW = 0;
  let curVpH = 0;
  let lastStepPerfNow = 0;
  let slowStreak = 0;
  let fastStreak = 0;
  let currentWrapS = 0;
  let currentWrapT = 0;

  let emptyVao = null;
  let wallUbo = null;
  let splatUbo = null;
  const wallBuf = new Float32Array(MAX_FLUID_WALLS * 4 * 4);
  const splatUboBuf = new Float32Array((MAX_BATCH_COPIES * 2 + MAX_BATCH_JETS * 2) * 4);
  const splatQBuf = new Float32Array(MAX_SPLAT_COPIES * 3);
  const splatVBuf = new Float32Array(MAX_SPLAT_COPIES * 2);
  const splatV3Buf = new Float32Array(MAX_SPLAT_COPIES * 3);
  const symMBuf = new Float32Array(12 * 4);
  const symTBuf = new Float32Array(12 * 2);
  const symABuf = new Float32Array(12 * 4);
  const mat3Scratch = new Float32Array(9);

  let bakeFoldP, remapP, splatVelP, splatDyeP, batchSplatVelP, batchSplatDyeP, syncVelP, syncDyeP;
  let curlP, vorticityP, divP, clearP, pressureP, gradSubP, advectVelP, advectDyeP, macCormackDyeP, seepDyeP;
  let displayP, displayHP, displayHFastP, bakeDisplayUvP, displayCachedHP, displayEP, displaySP, flowFluidHP = null;
  let velFbo, dyeFbo, dyeTmpFbo, pressureFbo, divFbo, curlFbo, foldSimFbo, foldDyeFbo;
  let shutSharpFbo = null, shutTmpFbo = null, shutTmpSrgb = false;
  const flowTapsBuf = new Float32Array(24 * 4);
  // (the sparks: SPARK_UPDATE_FS. sparkOk: there is a grid of whole floats to keep them on; sparkLit: litFbo holds
  // this step's ink with the sparks over it, and the picture is drawn from that)
  let sparkUpdateP = null, sparkDrawP = null, sparkFadeP = null, sparkLitP = null;
  let sparkStateFbo = null, sparkInkFbo = null, litFbo = null;
  let sparkOk = false, sparkLit = false;
  let sparkHead = 0, sparkPendingN = 0, sparkBorn = 0, sparkAliveUntil = 0, sparkGlowUntil = 0, sparkSeed = 0x2545F491;
  let sparkLife = SPARK_LOOK.life, sparkTau = SPARK_LOOK.tau, sparkSize = SPARK_LOOK.size, sparkTrail = SPARK_LOOK.trail, sparkHalo = SPARK_LOOK.halo, sparkShow = true;
  const sparkDeath = new Float64Array(SPARK_N);
  const sparkNewBuf = new Float32Array(SPARK_N * 4);
  const sparkKickBuf = new Float32Array(SPARK_EMITTERS);
  const sparkTintBuf = new Float32Array(SPARK_EMITTERS * 4);
  const sparkRadBuf = new Float32Array(SPARK_EMITTERS);
  // (the specks: speckWant of them are asked for, a part counting; speckN places of the row are theirs. sparkInkDirty:
  // the layer the sparks and the specks draw on holds something.)
  let speckWant = SPECK_LOOK.n, speckN = Math.ceil(SPECK_LOOK.n), speckLife = SPECK_LOOK.life, speckRad = SPECK_LOOK.size, speckRest = SPECK_LOOK.rest, speckHalo = SPECK_LOOK.halo, speckSeed = 0;
  let sparkInkDirty = false;
  const speckTint = [SPECK_LOOK.tint[0], SPECK_LOOK.tint[1], SPECK_LOOK.tint[2]];
  const speckOffBuf = new Float32Array(SPECK_N * 4);
  for (let i = 0; i < SPECK_N; i++) speckOffBuf[4 * i + 2] = SPARK_DEAD;
  let displayUvFbo = null;
  let displayUvFmt = null;
  let displayUvCuspFmt = null;
  let simIsFloat = false;
  let lastWrittenFbo = null;
  let lastWrittenIsFloat = false;
  let inradiusCosh = 1.0;
  let domCx = 0;
  let domCy = 0;
  let domHx = 0.96;
  let domHy = 0.96;
  let domainSeq = 0;
  let bakedDomainSeq = -1;
  let staticUvStreak = 0;
  let staticUvValid = false;
  let resources2DReady = false;
  let rgba32fNearestCap = false;
  const staticUvKey = new Float64Array(22);
  let cuspVisValid = false;
  let cuspWarmupFrames = 0;
  let cuspTick = 0;
  const cuspVisMaxS = new Float32Array(4);
  const cuspVisCov60 = new Float32Array(4);
  const cuspVisCov45 = new Float32Array(4);
  const cuspPacingScratch = [0, 1, 2, 3].map(() => ({
    stepVel: true,
    stepDye: true,
    dtVel: 1 / 60,
    dtDye: 1 / 60,
    velScale: 1,
    dyeAdvect: null,
  }));
  let sphereFoldSimTex = null;
  let sphereFoldDyeTex = null;
  let sphereFoldDomainKey = null;

  function compileProgramBatch(specs) {
    const staged = specs.map(([vsSrc, fsSrc, uboOpts = false]) => {
      const usesWallUbo = typeof uboOpts === 'boolean' ? uboOpts : !!(uboOpts && uboOpts.wall);
      const usesSplatUbo = !!(uboOpts && typeof uboOpts === 'object' && uboOpts.splat);
      const prog = gl.createProgram();
      const vs = gl.createShader(gl.VERTEX_SHADER);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(vs, vsSrc);
      gl.compileShader(vs);
      gl.shaderSource(fs, fsSrc);
      gl.compileShader(fs);
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      return { prog, vs, fs, usesWallUbo, usesSplatUbo };
    });
    const out = [];
    try {
      for (let s = 0; s < staged.length; s++) {
        const st = staged[s];
        const { prog, vs, fs, usesWallUbo, usesSplatUbo } = st;
        const linked = gl.getProgramParameter(prog, gl.LINK_STATUS);
        if (!linked) {
          const vsOk = gl.getShaderParameter(vs, gl.COMPILE_STATUS);
          const fsOk = gl.getShaderParameter(fs, gl.COMPILE_STATUS);
          const msg = !vsOk ? (gl.getShaderInfoLog(vs) || 'vs compile error')
            : !fsOk ? (gl.getShaderInfoLog(fs) || 'fs compile error')
            : (gl.getProgramInfoLog(prog) || 'link error');
          throw new Error(msg);
        }
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        st.vs = null;
        st.fs = null;
        if (usesWallUbo) {
          const idx = gl.getUniformBlockIndex(prog, 'WallBlock');
          if (idx !== gl.INVALID_INDEX && idx !== undefined) gl.uniformBlockBinding(prog, idx, 0);
        }
        if (usesSplatUbo) {
          const idx = gl.getUniformBlockIndex(prog, 'SplatBlock');
          if (idx !== gl.INVALID_INDEX && idx !== undefined) gl.uniformBlockBinding(prog, idx, 1);
        }
        const u = {};
        const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < count; i++) {
          const info = gl.getActiveUniform(prog, i);
          if (!info) continue;
          const base = info.name.replace(/\[0\]$/, '');
          u[base] = gl.getUniformLocation(prog, info.name);
          if (info.name !== base) u[info.name] = u[base];
        }
        out.push({ prog, u });
      }
    } catch (err) {
      for (const st of staged) {
        if (st.vs) gl.deleteShader(st.vs);
        if (st.fs) gl.deleteShader(st.fs);
        if (st.prog) gl.deleteProgram(st.prog);
      }
      throw err;
    }
    return out;
  }

  function compileProgram(vsSrc, fsSrc, uboOpts = false) {
    return compileProgramBatch([[vsSrc, fsSrc, uboOpts]])[0];
  }

  // Lazy getters for legacy / non-fused / rare fallback shader programs (zero startup compile cost!)
  const ensureRemapP = () => (remapP || (remapP = compileProgram(QUAD_VS, REMAP_FS, { wall: true })));
  const ensureSplatVelP = () => (splatVelP || (splatVelP = compileProgram(QUAD_VS, SPLAT_VEL_FS)));
  const ensureSplatDyeP = () => (splatDyeP || (splatDyeP = compileProgram(QUAD_VS, SPLAT_DYE_FS)));
  const ensureSyncDyeP = () => (syncDyeP || (syncDyeP = compileProgram(QUAD_VS, SYNC_DYE_FS)));
  const ensureClearP = () => (clearP || (clearP = compileProgram(QUAD_VS, CLEAR_PRESSURE_FS)));
  const ensureSeepDyeP = () => (seepDyeP || (seepDyeP = compileProgram(QUAD_VS, SEEP_DYE_FS)));
  const ensureDisplayP = () => (displayP || (displayP = compileProgram(QUAD_VS, DISPLAY_FS, { wall: true })));
  const ensureDisplayHP = () => (displayHP || (displayHP = compileProgram(DISPLAY_VS, DISPLAY_H_FS, { wall: true })));
  function ensureFlowFluidHP() {
    if (!flowFluidHP) {
      try {
        flowFluidHP = compileProgram(QUAD_VS, FLOW_FLUID_H_FS);
      } catch {
        flowFluidHP = null;
      }
    }
    return flowFluidHP;
  }
  function ensureShutFbos(wPx, hPx) {
    if (shutSharpFbo && shutTmpFbo && shutSharpFbo.w === wPx && shutSharpFbo.h === hPx) return true;
    if (shutSharpFbo) { gl.deleteFramebuffer(shutSharpFbo.fbo); gl.deleteTexture(shutSharpFbo.tex); shutSharpFbo = null; }
    if (shutTmpFbo) { gl.deleteFramebuffer(shutTmpFbo.fbo); gl.deleteTexture(shutTmpFbo.tex); shutTmpFbo = null; }
    shutSharpFbo = createFbo(wPx, hPx, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    let tmp = createFbo(wPx, hPx, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tmp.fbo);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
      shutTmpSrgb = true;
      shutTmpFbo = tmp;
    } else {
      gl.deleteFramebuffer(tmp.fbo);
      gl.deleteTexture(tmp.tex);
      shutTmpFbo = createFbo(wPx, hPx, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
      shutTmpSrgb = false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return !!(shutSharpFbo && shutTmpFbo);
  }
  function invO21Mul(M, B) {
    // M^{-1} = J M^T J for any M in O^+(2,1) (det = +1 or -1); S = M^{-1} * B is in SO^+(2,1).
    const i0 = M[0], i1 = M[3], i2 = -M[6];
    const i3 = M[1], i4 = M[4], i5 = -M[7];
    const i6 = -M[2], i7 = -M[5], i8 = M[8];
    return [
      i0 * B[0] + i1 * B[3] + i2 * B[6], i0 * B[1] + i1 * B[4] + i2 * B[7], i0 * B[2] + i1 * B[5] + i2 * B[8],
      i3 * B[0] + i4 * B[3] + i5 * B[6], i3 * B[1] + i4 * B[4] + i5 * B[7], i3 * B[2] + i4 * B[5] + i5 * B[8],
      i6 * B[0] + i7 * B[3] + i8 * B[6], i6 * B[1] + i7 * B[4] + i8 * B[7], i6 * B[2] + i7 * B[5] + i8 * B[8],
    ];
  }
  function fillFlowTapMatsH(X, tau0, tau1, taps, isUhp, cosA, sinA) {
    const dt = (tau1 - tau0) / taps;
    const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
    const delta = br * br + bi * bi - k * k;
    for (let j = 0; j < taps; j++) {
      const tau = tau0 + (j + 0.5) * dt;
      const d = delta * tau * tau;
      let c, s;
      if (d > 1e-7) { const th = Math.sqrt(d); c = Math.cosh(th); s = Math.sinh(th) / th; }
      else if (d < -1e-7) { const th = Math.sqrt(-d); c = Math.cos(th); s = Math.sin(th) / th; }
      else { c = 1 + 0.5 * d; s = 1 + d / 6; }
      s *= tau;
      const g0 = c, g1 = s * k, g2 = s * br, g3 = s * bi;
      const o = j * 4;
      if (isUhp) {
        const pr = cosA * g2 - sinA * g3;
        const pi = sinA * g2 + cosA * g3;
        flowTapsBuf[o] = g0 + pi;
        flowTapsBuf[o + 1] = pr + g1;
        flowTapsBuf[o + 2] = pr - g1;
        flowTapsBuf[o + 3] = g0 - pi;
      } else {
        flowTapsBuf[o] = g0;
        flowTapsBuf[o + 1] = g1;
        flowTapsBuf[o + 2] = g2;
        flowTapsBuf[o + 3] = g3;
      }
    }
  }
  function uhpFlowTravelPx(G, W, H, X, open) {
    const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
    const d = (br * br + bi * bi - k * k) * open * open;
    let c, s;
    if (d > 1e-7) { const th = Math.sqrt(d); c = Math.cosh(th); s = Math.sinh(th) / th; }
    else if (d < -1e-7) { const th = Math.sqrt(-d); c = Math.cos(th); s = Math.sin(th) / th; }
    else { c = 1 + 0.5 * d; s = 1 + d / 6; }
    s *= open;
    const pr = G.cosA * (s * br) - G.sinA * (s * bi);
    const pi = G.sinA * (s * br) + G.cosA * (s * bi);
    const m0 = c + pi, m1 = pr + s * k, m2 = pr - s * k, m3 = c - pi;
    const uSpan = W / (2 * G.S), vTop = Math.max(0.2, (G.y0 - 4) / G.S);
    const probes = [[0, Math.min(1, 0.5 * vTop)], [0, 0.9 * vTop], [-0.85 * uSpan, 0.85 * vTop], [0.85 * uSpan, 0.85 * vTop]];
    let best = 0;
    for (let i = 0; i < probes.length; i++) {
      const u = probes[i][0], v = probes[i][1];
      const dr = m2 * u + m3, di = m2 * v, den = dr * dr + di * di;
      if (!(den > 1e-12)) continue;
      const nr = m0 * u + m1;
      const dist = Math.hypot((nr * dr + m0 * v * di) / den - u, v / den - v) * G.S;
      if (dist > best && Number.isFinite(dist)) best = dist;
    }
    return best;
  }
  const ensureDisplaySP = () => (displaySP || (displaySP = compileProgram(DISPLAY_VS, DISPLAY_S_FS)));

  function probeFormat(internalFormat, format, type, filter) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, format, type, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return ok;
  }

  function createFbo(w, h, internalFormat, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
    curVpW = w;
    curVpH = h;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return {
      tex,
      fbo,
      w,
      h,
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        return unit;
      },
    };
  }

  function createDoubleFbo(w, h, internalFormat, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
    let a = createFbo(w, h, internalFormat, format, type, filter, wrap);
    let b = createFbo(w, h, internalFormat, format, type, filter, wrap);
    return {
      w,
      h,
      get read() { return a; },
      get write() { return b; },
      swap() { const t = a; a = b; b = t; },
    };
  }

  /** The ink's grid, made anew at another size (preserving live ink/sparks when `preserve` is true). True when it changed. */
  function setDyeGrid(res, preserve = false) {
    if (!gl || !ready || lost || res === DYE_RES) return false;
    if (!resources2DReady) {
      DYE_RES = res;
      return true;
    }
    if (preserve) ensureRemapP();
    const canKeep = !!(preserve && dyeFbo && remapP && currentDomain && (currentDomain.kind === 'H' || currentDomain.kind === 'E'));
    const oldDyeRead = canKeep ? dyeFbo.read : null;
    const oldSparkInk = (canKeep && sparkOk && sparkInkFbo && sparkGlowUntil > 0) ? sparkInkFbo : null;

    if (canKeep) {
      for (const f of [dyeFbo.write, dyeTmpFbo, foldDyeFbo]) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
    } else {
      for (const f of [dyeFbo.read, dyeFbo.write, dyeTmpFbo, foldDyeFbo]) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
    }
    lastWrittenFbo = null;
    lastWrittenIsFloat = false;
    staticUvValid = false;
    DYE_RES = res;
    dyeFbo = createDoubleFbo(DYE_RES, DYE_RES, dyeFmtNow.internal, dyeFmtNow.format, dyeFmtNow.type, dyeFmtNow.filter);
    dyeTmpFbo = createFbo(DYE_RES, DYE_RES, dyeFmtNow.internal, dyeFmtNow.format, dyeFmtNow.type, dyeFmtNow.filter);
    foldDyeFbo = createFbo(DYE_RES, DYE_RES, lutFmtNow.internal, lutFmtNow.format, lutFmtNow.type, gl.NEAREST);
    if (sparkOk) {
      // (a card that will not make them leaves the Jets without sparks, not the page without ink)
      try {
        if (litFbo) { gl.deleteFramebuffer(litFbo.fbo); gl.deleteTexture(litFbo.tex); }
        if (sparkInkFbo && sparkInkFbo !== oldSparkInk) { gl.deleteFramebuffer(sparkInkFbo.fbo); gl.deleteTexture(sparkInkFbo.tex); }
        sparkInkFbo = litFbo = null;
        sparkInkFbo = createFbo(DYE_RES, DYE_RES, dyeFmtNow.internal, dyeFmtNow.format, dyeFmtNow.type, dyeFmtNow.filter);
        litFbo = createFbo(DYE_RES, DYE_RES, dyeFmtNow.internal, dyeFmtNow.format, dyeFmtNow.type, dyeFmtNow.filter);
        if (!canKeep) sparkKill();
        else sparkLit = false;
      } catch {
        sparkOk = false;
        sparkLit = false;
      }
    }
    sphereFoldDomainKey = null;                       // (the sphere's table of images is as large as the grid)
    // (the new textures clamp at their edges; the others may wrap, for a flat surface: say so to all of them again)
    const ws = currentWrapS, wt = currentWrapT;
    currentWrapS = currentWrapT = -1;
    setSimWrap(ws, wt);
    curVpW = 0; curVpH = 0;

    if (canKeep && oldDyeRead) {
      setPassState();
      gl.useProgram(remapP.prog);
      if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) gl.uniform1i(remapP.u.uMode, 1);
      if (remapP.u.uEuclidU !== undefined && remapP.u.uEuclidU !== null) gl.uniform4f(remapP.u.uEuclidU, 1, 0, 0, 1);
      gl.uniform1i(remapP.u.uIsVel, 0);
      gl.uniform1i(remapP.u.uRes, DYE_RES);
      gl.uniform1i(remapP.u.uSrc, oldDyeRead.attach(0));
      blit(dyeFbo.read.fbo, DYE_RES, DYE_RES);
      if (oldSparkInk && sparkOk && sparkInkFbo) {
        gl.uniform1i(remapP.u.uSrc, oldSparkInk.attach(0));
        blit(sparkInkFbo.fbo, DYE_RES, DYE_RES);
      }
      gl.deleteFramebuffer(oldDyeRead.fbo);
      gl.deleteTexture(oldDyeRead.tex);
      if (oldSparkInk) {
        gl.deleteFramebuffer(oldSparkInk.fbo);
        gl.deleteTexture(oldSparkInk.tex);
      }
      bakeFoldDyeOnly(currentDomain);
    }
    return true;
  }

  /** The velocity/pressure simulation grid, resized adaptively for wide rosettes and Klein domains. */
  function setSimGrid(res, preserve = false) {
    if (!gl || !ready || lost || res === SIM_RES) return false;
    if (!resources2DReady) {
      SIM_RES = res;
      return true;
    }
    if (preserve) ensureRemapP();
    const canKeep = !!(preserve && velFbo && remapP && currentDomain && (currentDomain.kind === 'H' || currentDomain.kind === 'E'));
    const oldVelRead = canKeep ? velFbo.read : null;

    if (canKeep) {
      for (const f of [velFbo.write, pressureFbo.read, pressureFbo.write, divFbo, curlFbo, foldSimFbo]) {
        gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex);
      }
    } else {
      for (const f of [velFbo.read, velFbo.write, pressureFbo.read, pressureFbo.write, divFbo, curlFbo, foldSimFbo]) {
        gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex);
      }
    }
    lastWrittenFbo = null;
    lastWrittenIsFloat = false;
    SIM_RES = res;
    velFbo = createDoubleFbo(SIM_RES, SIM_RES, velFmtNow.internal, velFmtNow.format, velFmtNow.type, velFmtNow.filter);
    pressureFbo = createDoubleFbo(SIM_RES, SIM_RES, scalarFmtNow.internal, scalarFmtNow.format, scalarFmtNow.type, scalarFmtNow.filter);
    divFbo = createFbo(SIM_RES, SIM_RES, scalarFmtNow.internal, scalarFmtNow.format, scalarFmtNow.type, gl.NEAREST);
    curlFbo = createFbo(SIM_RES, SIM_RES, scalarFmtNow.internal, scalarFmtNow.format, scalarFmtNow.type, scalarFmtNow.filter);
    foldSimFbo = createFbo(SIM_RES, SIM_RES, lutFmtNow.internal, lutFmtNow.format, lutFmtNow.type, gl.NEAREST);
    const ws = currentWrapS, wt = currentWrapT;
    currentWrapS = currentWrapT = -1;
    setSimWrap(ws, wt);
    curVpW = 0; curVpH = 0;

    if (canKeep && oldVelRead) {
      setPassState();
      gl.useProgram(remapP.prog);
      if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) gl.uniform1i(remapP.u.uMode, 1);
      if (remapP.u.uEuclidU !== undefined && remapP.u.uEuclidU !== null) gl.uniform4f(remapP.u.uEuclidU, 1, 0, 0, 1);
      gl.uniform1i(remapP.u.uIsVel, 1);
      gl.uniform1i(remapP.u.uRes, SIM_RES);
      gl.uniform1i(remapP.u.uSrc, oldVelRead.attach(0));
      blit(velFbo.read.fbo, SIM_RES, SIM_RES);
      gl.deleteFramebuffer(oldVelRead.fbo);
      gl.deleteTexture(oldVelRead.tex);
      // Clear pressure buffers on grid change so SOR starts cleanly at the new resolution
      gl.clearColor(0, 0, 0, 0);
      for (const pf of [pressureFbo.read, pressureFbo.write]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, pf.fbo);
        gl.viewport(0, 0, SIM_RES, SIM_RES);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      curVpW = SIM_RES; curVpH = SIM_RES;
      bakeFoldSimOnly(currentDomain);
    }
    return true;
  }

  function wantAdaptiveSimRes(domain, chart = 'disc') {
    if (!domain || domain.kind === 'S') return BASE_SIM_RES;
    if (readKnob('fluid.displayFilter') === 'bilinear' || readKnob('fluid.stepRate') === 2) {
      return BASE_SIM_RES;
    }
    // Rosette cell is 6.40 units wide (~3.2x wider than a wallpaper cell): boost velocity grid so
    // rosette turbulence fidelity matches wallpapers on both flagship phones and desktop/tablets.
    if (domain.kind === 'E' && domain.rosette) {
      return isPhone ? 160 : 256;
    }
    const dh = domain.domHalf;
    const maxH = dh ? Math.max(dh[0], dh[1]) : Math.max(domHx, domHy);
    // Klein projection magnifies the disc centre by 2x relative to Poincare disc: boost sim grid for
    // moderate-to-wide domains (222i, o2, 3333, 23i, oo: maxH >= 0.36) so Klein turbulence matches *237.
    if (domain.kind === 'H' && ((chart === 'klein' && maxH >= 0.36) || maxH >= 0.88)) {
      return isPhone ? 160 : 224;
    }
    return BASE_SIM_RES;
  }

  const WIDE_PIECE = 0.85;      // (the half-width of a piece's box, in the disc's radius, from which it counts as wide)
  function wantAdaptiveDyeRes(domain, chart = 'disc', zoom = 1) {
    if (!domain || domain.kind === 'S') return DYE_RES_FLAT;
    if (readKnob('fluid.displayFilter') === 'bilinear' || readKnob('fluid.stepRate') === 2) {
      return DYE_RES_FLAT;
    }
    // Rosettes live on one 6.40-unit square (~3.2x wider than 2222): upgrade dye grid so 3., 5., *3.
    // match wallpaper crispness on both Pixel 10 phones (768) and desktop/tablets (1024).
    if (domain.kind === 'E' && domain.rosette) {
      return isPhone ? 768 : 1024;
    }
    const dh = domain.domHalf;
    const maxH = dh ? Math.max(dh[0], dh[1]) : Math.max(domHx, domHy);
    if (isPhone) {
      if (domain.kind === 'H' && chart === 'klein' && maxH >= 0.36) return 512;
      return (domain.kind === 'E' && !domain.frieze) ? 384 : DYE_RES_FLAT;
    }
    const wantZoomHi = DYE_RES >= 1024 ? (zoom >= 1.55) : (zoom >= 1.75);
    // (the disc too, since his note of Sun 6 Dec 2026, 13:24, at oof: "the animation is quite blurry and seems to
    // have wrong scale". A piece whose box is the whole disc, maxH 0.85 and more (of, off, oo, oof, ooo, 22f), had
    // 512 texels across 1.7 to 1.95 of the disc's 2: under one texel for each point of the screen in the middle,
    // and under half a texel for each pixel of a screen that has two to a point.)
    const wantWideChartHi = domain.kind === 'H'
      && ((chart === 'klein' && maxH >= 0.36) || ((chart === 'uhp' || chart === 'disc') && maxH >= WIDE_PIECE));
    return (wantZoomHi || wantWideChartHi) ? 1024 : DYE_RES_FLAT;
  }

  function setSimWrap(wrapS, wrapT = wrapS) {
    if (!gl || !ready || (currentWrapS === wrapS && currentWrapT === wrapT)) return;
    currentWrapS = wrapS;
    currentWrapT = wrapT;
    const list = [velFbo.read, velFbo.write, dyeFbo.read, dyeFbo.write, dyeTmpFbo, pressureFbo.read, pressureFbo.write, divFbo, curlFbo];
    if (litFbo) list.push(litFbo);
    if (sparkInkFbo) list.push(sparkInkFbo);
    for (let i = 0; i < list.length; i++) {
      gl.bindTexture(gl.TEXTURE_2D, list[i].tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function clearAllFbos() {
    if (!gl || !ready || !resources2DReady) return;
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    const list = [velFbo.read, velFbo.write, dyeFbo.read, dyeFbo.write, dyeTmpFbo, pressureFbo.read, pressureFbo.write, divFbo, curlFbo];
    for (let i = 0; i < list.length; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, list[i].fbo);
      gl.viewport(0, 0, list[i].w, list[i].h);
      curVpW = list[i].w;
      curVpH = list[i].h;
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function initResources() {
    gl = glCanvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return false;

    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');

    const rgba16f = probeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
    const rg16f = rgba16f && probeFormat(gl.RG16F, gl.RG, gl.HALF_FLOAT, gl.LINEAR);
    const r16f = rgba16f && probeFormat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR);
    const rgba32fNearest = probeFormat(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
    const rg32fNearest = gl.RG32F ? probeFormat(gl.RG32F, gl.RG, gl.FLOAT, gl.NEAREST) : false;
    const rgba16fNearest = rgba16f || probeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);

    const dyeFmt = rgba16f
      ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }
      : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR };
    const velFmt = rg16f
      ? { internal: gl.RG16F, format: gl.RG, type: gl.HALF_FLOAT, filter: gl.LINEAR }
      : dyeFmt;
    const scalarFmt = r16f
      ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, filter: gl.LINEAR }
      : velFmt;
    const lutFmt = rgba32fNearest
      ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, filter: gl.NEAREST }
      : rgba16fNearest
        ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.NEAREST }
        : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.NEAREST };
    displayUvFmt = rg32fNearest
      ? { internal: gl.RG32F, format: gl.RG, type: gl.FLOAT, filter: gl.NEAREST }
      : rgba32fNearest
        ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, filter: gl.NEAREST }
        : null;
    displayUvCuspFmt = rgba32fNearest
      ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, filter: gl.NEAREST }
      : null;
    simIsFloat = rgba16f;

    simFormatName = rgba16f ? (rg16f && r16f ? 'R16F/RG16F/RGBA16F' : 'RGBA16F') : 'RGBA8';
    rgba32fNearestCap = rgba32fNearest;
    velFmtNow = velFmt; scalarFmtNow = scalarFmt; dyeFmtNow = dyeFmt; lutFmtNow = lutFmt;
    resources2DReady = false;
    sparkOk = false;
    sparkLit = false;
    bakeFoldP = remapP = splatVelP = splatDyeP = batchSplatVelP = batchSplatDyeP = syncVelP = syncDyeP = null;
    curlP = vorticityP = divP = clearP = pressureP = gradSubP = advectVelP = advectDyeP = macCormackDyeP = seepDyeP = null;
    displayP = displayHP = displayHFastP = bakeDisplayUvP = displayCachedHP = displayEP = displaySP = flowFluidHP = null;
    sparkUpdateP = sparkDrawP = sparkFadeP = sparkLitP = null;
    velFbo = dyeFbo = dyeTmpFbo = pressureFbo = divFbo = curlFbo = foldSimFbo = foldDyeFbo = null;
    shutSharpFbo = shutTmpFbo = null;
    shutTmpSrgb = false;
    curShutScale = isPhone ? 0.67 : 1.0;
    activeMovingTouch = false;
    lastCuspCadence = 'auto';
    lastFlowTaps = null;
    sparkStateFbo = sparkInkFbo = litFbo = null;

    emptyVao = gl.createVertexArray();
    wallUbo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
    gl.bufferData(gl.UNIFORM_BUFFER, wallBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
    splatUbo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, splatUbo);
    gl.bufferData(gl.UNIFORM_BUFFER, splatUboBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, splatUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);

    sphereGL = null;
    cuspGL = null;
    zoomGL = null;
    hypZoomGL = null;
    bloomPass = null;
    lastViewE = null;
    lastViewH = null;
    lastSceneTex = null;
    displayUvFbo = null;
    staticUvStreak = 0;
    staticUvValid = false;
    bakedDomainSeq = -1;
    lastWrittenFbo = null;
    lastWrittenIsFloat = false;
    sphereFoldSimTex = null;
    sphereFoldDyeTex = null;
    sphereFoldDomainKey = null;

    currentWrapS = gl.CLAMP_TO_EDGE;
    currentWrapT = gl.CLAMP_TO_EDGE;
    curVpW = 0;
    curVpH = 0;
    ready = true;
    if (perfHooks && typeof perfHooks.registerGl === 'function') perfHooks.registerGl('fluid', gl);
    if (onGlChange) onGlChange(gl);
    return true;
  }

  // Lazily compile active 2D (H/E) shaders in ONE parallel batch and allocate 2D FBOs only when entering H or E.
  // Opening a spherical orbifold in Fluid/Jets skips all 29 H/E shaders & 13 2D FBOs completely!
  function ensure2DResources() {
    if (resources2DReady) return true;
    if (!gl || !ready || lost) return false;
    const velFmt = velFmtNow, scalarFmt = scalarFmtNow, dyeFmt = dyeFmtNow, lutFmt = lutFmtNow;
    const coreSpecs = [
      [QUAD_VS, BAKE_FOLD_LUT_FS, { wall: true }],
      [QUAD_VS, REMAP_FS, { wall: true }],
      [QUAD_VS, BATCH_SPLAT_VEL_FS, { splat: true }],
      [QUAD_VS, BATCH_SPLAT_DYE_FS, { splat: true }],
      [QUAD_VS, SYNC_VEL_FS],
      [QUAD_VS, CURL_FS],
      [QUAD_VS, VORTICITY_FS],
      [QUAD_VS, DIVERGENCE_FS],
      [QUAD_VS, PRESSURE_FS],
      [QUAD_VS, GRAD_SUB_FS],
      [QUAD_VS, ADVECT_VEL_FS],
      [QUAD_VS, ADVECT_DYE_FS],
      [QUAD_VS, MACCORMACK_DYE_FS],
      [DISPLAY_VS, DISPLAY_H_FAST_FS, { wall: true }],
      [DISPLAY_VS, FLOW_FLUID_H_FS],
      [DISPLAY_VS, BAKE_DISPLAY_UV_FS, { wall: true }],
      [DISPLAY_VS, DISPLAY_CACHED_H_FS],
      [DISPLAY_VS, DISPLAY_E_FS],
    ];
    [
      bakeFoldP, remapP, batchSplatVelP, batchSplatDyeP, syncVelP,
      curlP, vorticityP, divP, pressureP, gradSubP,
      advectVelP, advectDyeP, macCormackDyeP,
      displayHFastP, flowFluidHP, bakeDisplayUvP, displayCachedHP, displayEP,
    ] = compileProgramBatch(coreSpecs);

    sparkOk = false;
    sparkLit = false;
    sparkUpdateP = sparkDrawP = sparkFadeP = sparkLitP = null;
    if (rgba32fNearestCap) {
      try {
        [sparkUpdateP, sparkDrawP, sparkFadeP, sparkLitP] = compileProgramBatch([
          [QUAD_VS, SPARK_UPDATE_FS],
          [SPARK_DRAW_VS, SPARK_DRAW_FS],
          [QUAD_VS, SPARK_FADE_FS],
          [QUAD_VS, SPARK_LIT_FS],
        ]);
        sparkOk = true;
      } catch {
        sparkOk = false;
      }
    }

    velFbo = createDoubleFbo(SIM_RES, SIM_RES, velFmt.internal, velFmt.format, velFmt.type, velFmt.filter);
    dyeFbo = createDoubleFbo(DYE_RES, DYE_RES, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
    dyeTmpFbo = createFbo(DYE_RES, DYE_RES, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
    pressureFbo = createDoubleFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, scalarFmt.filter);
    divFbo = createFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, gl.NEAREST);
    curlFbo = createFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, scalarFmt.filter);
    foldSimFbo = createFbo(SIM_RES, SIM_RES, lutFmt.internal, lutFmt.format, lutFmt.type, gl.NEAREST);
    foldDyeFbo = createFbo(DYE_RES, DYE_RES, lutFmt.internal, lutFmt.format, lutFmt.type, gl.NEAREST);
    sparkStateFbo = sparkInkFbo = litFbo = null;
    if (sparkOk) {
      try {
        sparkStateFbo = createDoubleFbo(SPARK_ROW, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
        sparkInkFbo = createFbo(DYE_RES, DYE_RES, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
        litFbo = createFbo(DYE_RES, DYE_RES, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
        sparkKill();
      } catch {
        sparkOk = false;
        sparkLit = false;
      }
    }
    // Warm up Apple Metal / ANGLE PSOs for FLOW_FLUID_H_FS, DISPLAY_H_FAST_FS (RGBA8), and REMAP_FS (RGBA16F)
    // with 2x2 dummy draws so Safari never blocks 60+ ms compiling a Metal PSO on the first scroll or zoom.
    try {
      if (flowFluidHP && displayHFastP && remapP && ensureShutFbos(2, 2)) {
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(emptyVao);
        // 1. Warm REMAP_FS on dyeFmtNow (2x2 viewport into dyeTmpFbo)
        gl.bindFramebuffer(gl.FRAMEBUFFER, dyeTmpFbo.fbo);
        gl.viewport(0, 0, 2, 2);
        gl.useProgram(remapP.prog);
        if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) gl.uniform1i(remapP.u.uMode, 1);
        if (remapP.u.uEuclidU !== undefined && remapP.u.uEuclidU !== null) gl.uniform4f(remapP.u.uEuclidU, 1, 0, 0, 1);
        gl.uniform1i(remapP.u.uIsVel, 0);
        gl.uniform1i(remapP.u.uRes, 2);
        gl.uniform1i(remapP.u.uSrc, dyeFbo.read.attach(0));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        // 2. Warm FLOW_FLUID_H_FS on both shutTmpFbo (SRGB8_ALPHA8/RGBA8) and shutSharpFbo (RGBA8)
        gl.useProgram(flowFluidHP.prog);
        gl.uniform1i(flowFluidHP.u.uChart, 0);
        gl.uniform4f(flowFluidHP.u.uRect, 1, 1, 1, 0);
        gl.uniform4f(flowFluidHP.u.uUhp, 1, 1, 1, 0);
        gl.uniform2f(flowFluidHP.u.uCssSize, 2, 2);
        gl.uniform2f(flowFluidHP.u.uDstInv, 0.5, 0.5);
        if (flowFluidHP.u.uSrcScale !== undefined && flowFluidHP.u.uSrcScale !== null) gl.uniform2f(flowFluidHP.u.uSrcScale, 1, 1);
        gl.uniform1f(flowFluidHP.u.uDpr, 1);
        gl.uniform1f(flowFluidHP.u.uSrcFlipY, 0);
        gl.uniform1f(flowFluidHP.u.uSrcLinear, 0);
        gl.uniform1f(flowFluidHP.u.uDstLinear, shutTmpSrgb ? 1 : 0);
        gl.uniform1f(flowFluidHP.u.uApplyRim, 0);
        gl.uniform1i(flowFluidHP.u.uTaps, 1);
        flowTapsBuf[0] = 1; flowTapsBuf[1] = 0; flowTapsBuf[2] = 0; flowTapsBuf[3] = 0;
        gl.uniform4fv(flowFluidHP.u.uTapsMat, flowTapsBuf);
        gl.bindFramebuffer(gl.FRAMEBUFFER, shutTmpFbo.fbo);
        gl.uniform1i(flowFluidHP.u.uSrc, shutSharpFbo.attach(0));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
        gl.uniform1i(flowFluidHP.u.uSrc, shutTmpFbo.attach(0));
        gl.uniform1f(flowFluidHP.u.uSrcLinear, shutTmpSrgb ? 1 : 0);
        gl.uniform1f(flowFluidHP.u.uDstLinear, 0);
        gl.uniform1f(flowFluidHP.u.uApplyRim, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        // 3. Also warm FLOW_FLUID_H_FS on the default swapchain framebuffer (null) under a 1x1 scissor
        // so Metal compiles the swapchain PSO at startup instead of stalling 5+ ms on the first UHP/Disc swipe!
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, 2, 2);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, 1, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.SCISSOR_TEST);
        gl.bindVertexArray(null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, null);
        curVpW = 0;
        curVpH = 0;
      }
    } catch { /* ignore warmup errors on mock/minimal GL */ }
    resources2DReady = true;
    return true;
  }

  const syncPx = new Uint8Array(4);
  const syncPxF = new Float32Array(4);
  function finishFluidGl() {
    if (!gl || !ready || lost) return;
    try {
      if (!gl.isContextLost || !gl.isContextLost()) {
        if (typeof gl.finish === 'function') gl.finish();
        if (typeof gl.readPixels === 'function') {
          const prevFb = typeof gl.getParameter === 'function' ? gl.getParameter(gl.FRAMEBUFFER_BINDING) : null;
          const targetFb = lastWrittenFbo;
          if (prevFb !== targetFb) gl.bindFramebuffer(gl.FRAMEBUFFER, targetFb);
          if (targetFb && lastWrittenIsFloat) {
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, syncPxF);
          } else {
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, syncPx);
          }
          if (prevFb !== targetFb) gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
        }
      }
    } catch { /* context lost */ }
  }

  function bindPerf(p) {
    perfHooks = p || null;
    if (perfHooks) {
      spanSplat = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.splat') : -1;
      spanPressure = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.pressure') : -1;
      spanAdvect = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.advect') : -1;
      spanRender = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.render') : -1;
      if (ready && !lost && gl && typeof perfHooks.registerGl === 'function') {
        perfHooks.registerGl('fluid', gl);
      }
    } else {
      spanSplat = spanPressure = spanAdvect = spanRender = -1;
    }
    if (sphereGL && typeof sphereGL.setPerf === 'function') sphereGL.setPerf(perfHooks);
    if (cuspGL && typeof cuspGL.setPerf === 'function') cuspGL.setPerf(perfHooks);
    if (zoomGL && typeof zoomGL.setPerf === 'function') zoomGL.setPerf(perfHooks);
    if (hypZoomGL && typeof hypZoomGL.setPerf === 'function') hypZoomGL.setPerf(perfHooks);
    if (bloomPass && typeof bloomPass.setPerf === 'function') bloomPass.setPerf(perfHooks);
  }
  if (perfHooks) bindPerf(perfHooks);

  function ensureHypZoomGL() {
    if (hypZoomGL || !gl || !ready || lost) return hypZoomGL;
    try {
      hypZoomGL = createFluidHypZoomGL(gl, {
        isPhone,
        velFmt: velFmtNow,
        dyeFmt: dyeFmtNow,
        scalarFmt: scalarFmtNow,
        emptyVao,
        perf: perfHooks,
      });
      curVpW = 0;
      curVpH = 0;
    } catch {
      hypZoomGL = null;
    }
    return hypZoomGL;
  }

  function ensureBloomPass() {
    if (bloomPass || !gl || !ready || lost) return bloomPass;
    try {
      bloomPass = createFluidBloomPass(gl, emptyVao, { isPhone, perf: perfHooks });
    } catch {
      bloomPass = null;
    }
    return bloomPass;
  }

  function ensureZoomGL() {
    if (zoomGL || !gl || !ready || lost) return zoomGL;
    try {
      zoomGL = createFluidZoomGL(gl, {
        isPhone,
        velFmt: velFmtNow,
        dyeFmt: dyeFmtNow,
        scalarFmt: scalarFmtNow,
        perf: perfHooks,
      });
      curVpW = 0;
      curVpH = 0;
    } catch {
      zoomGL = null;
    }
    return zoomGL;
  }

  function ensureSphereGL() {
    if (!sphereGL && gl && ready && !lost) {
      sphereGL = createSphereFluidGL(gl, { isPhone, emptyVao, perf: perfHooks });
    }
    return sphereGL;
  }

  function ensureCuspGL() {
    if (cuspGL || !gl || !ready || lost) return cuspGL;
    try {
      cuspGL = createFluidCuspGL(gl, {
        isPhone,
        velFmt: velFmtNow,
        dyeFmt: dyeFmtNow,
        scalarFmt: scalarFmtNow,
        lutFmt: lutFmtNow,
        emptyVao,
        maxFoldSteps: MAX_FOLD_STEPS,
        perf: perfHooks,
      });
      cuspGL.setTuning({ velFade, dyeFade, curl: curlStrength, seep: seepRate, seepCap, seepReach });
      curVpW = 0;
      curVpH = 0;
    } catch {
      cuspGL = null;
    }
    return cuspGL;
  }

  function ensureGL() {
    if (ready && !lost) return true;
    if (initTried && !lost) return false;
    initTried = true;
    try {
      return initResources();
    } catch {
      ready = false;
      return false;
    }
  }

  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    ready = false;
    resources2DReady = false;
    active = false;
    sphereGL = null;
    cuspGL = null;
    zoomGL = null;
    hypZoomGL = null;
    if (bloomPass) { try { bloomPass.dispose(); } catch { /* ignore */ } bloomPass = null; }
    lastViewE = null;
    lastViewH = null;
    lastSceneTex = null;
    remapP = splatVelP = splatDyeP = syncDyeP = clearP = seepDyeP = displayP = displayHP = displaySP = flowFluidHP = null;
    sphereFoldSimTex = null;
    sphereFoldDyeTex = null;
    sphereFoldDomainKey = null;
    displayUvFbo = null;
    shutSharpFbo = shutTmpFbo = null;
    shutTmpSrgb = false;
    staticUvValid = false;
    staticUvStreak = 0;
    bakedDomainSeq = -1;
    cuspVisValid = false;
    cuspWarmupFrames = 0;
    lastWrittenFbo = null;
    sparkOk = false;
    sparkLit = false;
    sparkStateFbo = sparkInkFbo = litFbo = null;
    glCanvas.style.visibility = 'hidden';
    if (perfHooks && typeof perfHooks.unregisterGl === 'function') perfHooks.unregisterGl('fluid');
    if (onGlChange) onGlChange(null);
  });
  glCanvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    initTried = false;
    if (activeWant && ensureGL()) {
      active = true;
      glCanvas.style.visibility = '';
      if (currentDomain) {
        const d = currentDomain;
        currentDomain = null;
        api.setDomain(d, { preserve: false });
      }
      if (lastRenderArgs) api.render(lastRenderArgs);
    }
  });

  function updateCuspVisibility(domain, G, cx, cy, Rpx, W, H, M) {
    const cusps = domain && domain.cusps;
    const nC = cusps ? Math.min(4, cusps.length) : 0;
    for (let i = 0; i < 4; i++) {
      cuspVisMaxS[i] = -1e9;
      cuspVisCov60[i] = 0;
      cuspVisCov45[i] = 0;
    }
    if (nC === 0 || !(W > 0) || !(H > 0)) {
      cuspVisValid = false;
      return;
    }
    const walls = domain.walls || [];
    const wallCount = Math.min(MAX_FLUID_WALLS, walls.length);
    const chartId = G.chartId;
    const N = 15;
    let validSamples = 0;

    for (let iy = 0; iy < N; iy++) {
      const py = ((iy + 0.5) / N) * H;
      if (chartId === 1 && py >= G.y0) continue;
      for (let ix = 0; ix < N; ix++) {
        const px = ((ix + 0.5) / N) * W;
        let qPicX, qPicY, qPicZ;
        if (chartId === 1) {
          const ux = (px - cx) / G.S;
          const uy = Math.max(0.002, (G.y0 - py) / G.S);
          const r2 = ux * ux + uy * uy;
          const rx = ux / uy;
          const ry = (r2 - 1) / (2 * uy);
          qPicZ = (r2 + 1) / (2 * uy);
          qPicX = G.cosA * rx + G.sinA * ry;
          qPicY = -G.sinA * rx + G.cosA * ry;
        } else if (chartId === 2) {
          const kx = (px - cx) / Rpx;
          const ky = -(py - cy) / Rpx;
          const r2 = kx * kx + ky * ky;
          if (r2 >= 0.998) continue;
          qPicZ = 1 / Math.sqrt(1 - r2);
          qPicX = kx * qPicZ;
          qPicY = ky * qPicZ;
        } else {
          const zx = (px - cx) / Rpx;
          const zy = -(py - cy) / Rpx;
          const r2 = zx * zx + zy * zy;
          if (r2 >= 0.998) continue;
          const k = 1 / (1 - r2);
          qPicX = 2 * zx * k;
          qPicY = 2 * zy * k;
          qPicZ = (1 + r2) * k;
        }
        validSamples++;
        let qx = M[0] * qPicX + M[1] * qPicY + M[2] * qPicZ;
        let qy = M[3] * qPicX + M[4] * qPicY + M[5] * qPicZ;
        let qz = Math.sqrt(1 + qx * qx + qy * qy);
        for (let step = 0; step < MAX_FOLD_STEPS && qz > inradiusCosh; step++) {
          let best = -1;
          let bestZn = qz * (1 - 1e-5);
          for (let wi = 0; wi < wallCount; wi++) {
            const w = walls[wi].w;
            const zn = qz * w[2] - qx * w[0] - qy * w[1];
            if (zn < bestZn) {
              bestZn = zn;
              best = wi;
            }
          }
          if (best < 0) break;
          const g = walls[best].gInv;
          const nx = g[0] * qx + g[1] * qy + g[2] * qz;
          const ny = g[3] * qx + g[4] * qy + g[5] * qz;
          qx = nx;
          qy = ny;
          qz = Math.sqrt(1 + nx * nx + ny * ny);
        }
        let bestC = -1;
        let bestS = -1e9;
        for (let ci = 0; ci < nC; ci++) {
          const m = cusps[ci].Finv;
          const ply = m[3] * qx + m[4] * qy + m[5] * qz;
          const plz = m[6] * qx + m[7] * qy + m[8] * qz;
          const den = ply + plz;
          if (den > 1e-6) {
            const s = -Math.log(den);
            if (s > bestS) {
              bestS = s;
              bestC = ci;
            }
          }
        }
        if (bestC >= 0) {
          if (bestS > cuspVisMaxS[bestC]) cuspVisMaxS[bestC] = bestS;
          if (bestS > 0.60) cuspVisCov60[bestC]++;
          if (bestS > 0.45) cuspVisCov45[bestC]++;
        }
      }
    }

    const invValid = validSamples > 0 ? 1 / validSamples : 0;
    for (let ci = 0; ci < nC; ci++) {
      cuspVisCov60[ci] *= invValid;
      cuspVisCov45[ci] *= invValid;
    }

    // Also project each cusp's canonical s = ln(2.5) ~ 0.916 interior point through M^-1 = J M^T J
    // so a small on-screen cusp spike that lands between grid probes is never misclassified as off-screen.
    const lx = 0.1;
    const ly = 1.0625;
    const lz = 1.4625;
    for (let ci = 0; ci < nC; ci++) {
      const F = cusps[ci].F;
      if (!F) continue;
      const dx = F[0] * lx + F[1] * ly + F[2] * lz;
      const dy = F[3] * lx + F[4] * ly + F[5] * lz;
      const dz = F[6] * lx + F[7] * ly + F[8] * lz;
      const pxH = M[0] * dx + M[3] * dy - M[6] * dz;
      const pyH = M[1] * dx + M[4] * dy - M[7] * dz;
      const pzH = -M[2] * dx - M[5] * dy + M[8] * dz;
      if (!(pzH >= 1)) continue;
      let sx = -1;
      let sy = -1;
      if (chartId === 1) {
        const rx = G.cosA * pxH - G.sinA * pyH;
        const ry = G.sinA * pxH + G.cosA * pyH;
        const den = pzH - ry;
        if (den > 1e-6) {
          const uy = 1 / den;
          const ux = rx * uy;
          sx = cx + ux * G.S;
          sy = G.y0 - uy * G.S;
        }
      } else if (chartId === 2) {
        sx = cx + (pxH / pzH) * Rpx;
        sy = cy - (pyH / pzH) * Rpx;
      } else {
        const inv = 1 / (1 + pzH);
        sx = cx + pxH * inv * Rpx;
        sy = cy - pyH * inv * Rpx;
      }
      if (sx >= 0 && sx <= W && sy >= 0 && sy <= H) {
        if (cuspVisMaxS[ci] < 0.92) cuspVisMaxS[ci] = 0.92;
      }
    }
    cuspVisValid = true;
  }

  function updateMovingTouchState(optsObj = null) {
    if (optsObj && 'movingTouch' in optsObj) {
      activeMovingTouch = !!(isTouch && optsObj.movingTouch);
    }
    return activeMovingTouch;
  }

  function readCuspCadence(optsObj = null) {
    const raw = optsObj && optsObj.cuspCadence ? optsObj.cuspCadence : readKnob('fluid.cuspCadence');
    const base = (raw === 'half' || raw === 'zoom' || raw === 'off') ? raw : 'auto';
    const touchOn = optsObj && 'movingTouch' in optsObj ? !!(isTouch && optsObj.movingTouch) : activeMovingTouch;
    if (touchOn && base === 'auto') return 'half';
    return base;
  }

  function isCuspZoomed(ci) {
    return cuspVisValid && cuspVisCov60[ci] >= 0.55 && cuspVisMaxS[ci] >= 3.2;
  }

  function anyCuspZoomed() {
    const nC = cuspGL ? Math.min(4, cuspGL.count()) : 0;
    if (nC <= 0 || !cuspVisValid) return false;
    for (let ci = 0; ci < nC; ci++) {
      if (cuspVisCov60[ci] >= 0.55 && cuspVisMaxS[ci] >= 3.2) return true;
    }
    return false;
  }

  function buildCuspPacing(dt, cuspCadence = 'auto') {
    const nC = cuspGL ? cuspGL.count() : 0;
    if (nC <= 0) return null;
    if (cuspCadence === 'off') return null;
    if (cuspCadence === 'zoom') {
      // Only reached when at least one cusp is zoomed close on screen (cov60 >= 0.25 && maxS >= 2.2).
      for (let ci = 0; ci < nC; ci++) {
        const pc = cuspPacingScratch[ci];
        if (isCuspZoomed(ci)) {
          pc.stepVel = true;
          pc.stepDye = true;
          pc.dtVel = dt;
          pc.dtDye = dt;
          pc.velScale = 1;
          pc.dyeAdvect = null;
        } else if (cuspVisMaxS[ci] > 0.45) {
          const doVel = ((cuspTick + ci) % 3) === 0;
          pc.stepVel = doVel;
          pc.stepDye = true;
          pc.dtVel = Math.min(1 / 20, dt * 3);
          pc.dtDye = dt;
          pc.velScale = 3;
          pc.dyeAdvect = 'semilag';
        } else {
          pc.stepVel = false;
          pc.stepDye = false;
          pc.dtVel = dt;
          pc.dtDye = dt;
          pc.velScale = 1;
          pc.dyeAdvect = 'semilag';
        }
      }
      return cuspPacingScratch;
    }
    const useLazy = !!(flag('fluid.lazyCusp') && cuspVisValid && cuspWarmupFrames >= 6);
    if (cuspCadence === 'half') {
      // Round-robin stagger: at most 1 cusp steps velocity+pressure per frame (stride = max(2, nC)),
      // keeping semilag+seep dye at full rate on visible cusps so there are zero FBO spikes or 30 Hz strobes.
      const rrStride = Math.max(2, nC);
      const activeSlot = cuspTick % rrStride;
      for (let ci = 0; ci < nC; ci++) {
        const pc = cuspPacingScratch[ci];
        const maxS = useLazy ? cuspVisMaxS[ci] : 1.0;
        if (maxS > 0.45) {
          const doVel = activeSlot === ci;
          pc.stepVel = doVel;
          pc.stepDye = true;
          pc.dtVel = Math.min(1 / 20, dt * rrStride);
          pc.dtDye = dt;
          pc.velScale = rrStride;
          pc.dyeAdvect = 'semilag';
        } else {
          const doWarm = activeSlot === ci && ((Math.floor(cuspTick / rrStride) & 1) === 0);
          pc.stepVel = doWarm;
          pc.stepDye = doWarm;
          pc.dtVel = Math.min(1 / 20, dt * rrStride * 2);
          pc.dtDye = Math.min(1 / 20, dt * rrStride * 2);
          pc.velScale = 1;
          pc.dyeAdvect = 'semilag';
        }
      }
      return cuspPacingScratch;
    }
    if (!useLazy) return null;
    for (let ci = 0; ci < nC; ci++) {
      const pc = cuspPacingScratch[ci];
      const maxS = cuspVisMaxS[ci];
      const cov60 = cuspVisCov60[ci];
      if (maxS > 0.45 && cov60 >= 0.06) {
        // Prominently visible cusp (e.g. 23i, 25i UHP): full 1x velocity + MacCormack dye every frame.
        pc.stepVel = true;
        pc.stepDye = true;
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = null;
      } else if (maxS > 0.45) {
        // Peripheral/small cusp (e.g. iii, *iii, iiii, 22*i): stagger velocity+pressure across frames
        // while keeping 60 Hz dye advection (semilag + fused seep) so there is zero 30 Hz strobe.
        const velStride = (nC >= 3 || cov60 < 0.025) ? 3 : 2;
        const doVel = ((cuspTick + ci) % velStride) === 0;
        pc.stepVel = doVel;
        pc.stepDye = true;
        pc.dtVel = Math.min(1 / 20, dt * velStride);
        pc.dtDye = dt;
        pc.velScale = velStride;
        pc.dyeAdvect = 'semilag';
      } else {
        // Completely off-screen cusp: slow keep-warm cadence (every 4th frame).
        const doWarm = ((cuspTick + ci) % 4) === 0;
        pc.stepVel = doWarm;
        pc.stepDye = doWarm;
        pc.dtVel = Math.min(1 / 20, dt * 4);
        pc.dtDye = Math.min(1 / 20, dt * 4);
        pc.velScale = 1;
        pc.dyeAdvect = 'semilag';
      }
    }
    return cuspPacingScratch;
  }

  function setPassState() {
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(emptyVao);
  }

  function blit(targetFbo, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    if (curVpW !== w || curVpH !== h) {
      gl.viewport(0, 0, w, h);
      curVpW = w;
      curVpH = h;
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    lastWrittenFbo = targetFbo;
    lastWrittenIsFloat = targetFbo !== null && simIsFloat;
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  function uploadWalls(walls) {
    const count = Math.min(MAX_FLUID_WALLS, walls ? walls.length : 0);
    wallBuf.fill(0);
    const stride0 = 0;
    const stride1 = MAX_FLUID_WALLS * 4;
    const stride2 = MAX_FLUID_WALLS * 8;
    const stride3 = MAX_FLUID_WALLS * 12;
    let minWz = Infinity;
    for (let i = 0; i < count; i++) {
      const wall = walls[i];
      const o = i * 4;
      const w = wall.w;
      const gInv = wall.gInv;
      if (w[2] < minWz) minWz = w[2];
      wallBuf[stride0 + o] = w[0];
      wallBuf[stride0 + o + 1] = w[1];
      wallBuf[stride0 + o + 2] = w[2];
      wallBuf[stride0 + o + 3] = wall.flip ? -1.0 : 1.0;

      wallBuf[stride1 + o] = gInv[0];
      wallBuf[stride1 + o + 1] = gInv[3];
      wallBuf[stride1 + o + 2] = gInv[6];
      wallBuf[stride1 + o + 3] = 0.0;

      wallBuf[stride2 + o] = gInv[1];
      wallBuf[stride2 + o + 1] = gInv[4];
      wallBuf[stride2 + o + 2] = gInv[7];
      wallBuf[stride2 + o + 3] = 0.0;

      wallBuf[stride3 + o] = gInv[2];
      wallBuf[stride3 + o + 1] = gInv[5];
      wallBuf[stride3 + o + 2] = gInv[8];
      wallBuf[stride3 + o + 3] = 0.0;
    }
    inradiusCosh = count === 0
      ? 1e9
      : Math.max(1.0, Math.sqrt(0.5 * (1.0 + Math.max(1.0, minWz))) - 1e-3);
    gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallBuf);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    return count;
  }

  function bakeFoldLuts(domain) {
    const isE = domain.kind === 'E';
    const wallCount = isE ? 0 : Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0);
    const fastBake = !!flag('fluid.fastDomainBake');
    gl.useProgram(bakeFoldP.prog);
    setDomainModeUniforms(bakeFoldP.u);
    gl.uniform1i(bakeFoldP.u.uWallCount, wallCount);
    gl.uniform1i(bakeFoldP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
    if (bakeFoldP.u.uInradiusCosh !== undefined && bakeFoldP.u.uInradiusCosh !== null) {
      gl.uniform1f(bakeFoldP.u.uInradiusCosh, fastBake ? inradiusCosh : 0.0);
    }

    gl.uniform1i(bakeFoldP.u.uRes, SIM_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 1);
    blit(foldSimFbo.fbo, SIM_RES, SIM_RES);

    gl.uniform1i(bakeFoldP.u.uRes, DYE_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 0);
    blit(foldDyeFbo.fbo, DYE_RES, DYE_RES);
  }

  function bakeFoldSimOnly(domain) {
    const isE = domain.kind === 'E';
    const wallCount = isE ? 0 : Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0);
    const fastBake = !!flag('fluid.fastDomainBake');
    gl.useProgram(bakeFoldP.prog);
    setDomainModeUniforms(bakeFoldP.u);
    gl.uniform1i(bakeFoldP.u.uWallCount, wallCount);
    gl.uniform1i(bakeFoldP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
    if (bakeFoldP.u.uInradiusCosh !== undefined && bakeFoldP.u.uInradiusCosh !== null) {
      gl.uniform1f(bakeFoldP.u.uInradiusCosh, fastBake ? inradiusCosh : 0.0);
    }
    gl.uniform1i(bakeFoldP.u.uRes, SIM_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 1);
    blit(foldSimFbo.fbo, SIM_RES, SIM_RES);
  }

  function bakeFoldDyeOnly(domain) {
    const isE = domain.kind === 'E';
    const wallCount = isE ? 0 : Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0);
    const fastBake = !!flag('fluid.fastDomainBake');
    gl.useProgram(bakeFoldP.prog);
    setDomainModeUniforms(bakeFoldP.u);
    gl.uniform1i(bakeFoldP.u.uWallCount, wallCount);
    gl.uniform1i(bakeFoldP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
    if (bakeFoldP.u.uInradiusCosh !== undefined && bakeFoldP.u.uInradiusCosh !== null) {
      gl.uniform1f(bakeFoldP.u.uInradiusCosh, fastBake ? inradiusCosh : 0.0);
    }
    gl.uniform1i(bakeFoldP.u.uRes, DYE_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 0);
    blit(foldDyeFbo.fbo, DYE_RES, DYE_RES);
  }

  function runRemap(oldDomain, newDomain, remapM) {
    ensureRemapP();
    const oldWallCount = Math.min(MAX_FLUID_WALLS, oldDomain.walls ? oldDomain.walls.length : 0);
    const oldBox = domainBox(oldDomain);
    const newBox = domainBox(newDomain);
    const M = remapM || [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const fastBake = !!flag('fluid.fastDomainBake');
    gl.useProgram(remapP.prog);
    if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) {
      gl.uniform1i(remapP.u.uMode, 0);
    }
    gl.uniform1i(remapP.u.uWallCount, oldWallCount);
    gl.uniform1i(remapP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
    if (remapP.u.uOldInradiusCosh !== undefined && remapP.u.uOldInradiusCosh !== null) {
      gl.uniform1f(remapP.u.uOldInradiusCosh, fastBake ? inradiusCosh : 0.0);
    }
    if (remapP.u.uOldFoldDye !== undefined && remapP.u.uOldFoldDye !== null) {
      gl.uniform1i(remapP.u.uOldFoldDye, foldDyeFbo.attach(1));
    }
    if (remapP.u.uUseOldFold !== undefined && remapP.u.uUseOldFold !== null) {
      gl.uniform1i(remapP.u.uUseOldFold, fastBake ? 1 : 0);
    }
    gl.uniform2f(remapP.u.uNewDomCenter, newBox.cx, newBox.cy);
    gl.uniform2f(remapP.u.uNewDomHalf, newBox.hx, newBox.hy);
    gl.uniform2f(remapP.u.uOldDomCenter, oldBox.cx, oldBox.cy);
    gl.uniform2f(remapP.u.uOldDomHalf, oldBox.hx, oldBox.hy);
    gl.uniformMatrix3fv(remapP.u.uRemapM, false, toColMajor3(M, mat3Scratch));

    gl.uniform1i(remapP.u.uSrc, velFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, SIM_RES);
    gl.uniform1i(remapP.u.uIsVel, 1);
    blit(velFbo.write.fbo, SIM_RES, SIM_RES);
    velFbo.swap();

    gl.uniform1i(remapP.u.uSrc, dyeFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, DYE_RES);
    gl.uniform1i(remapP.u.uIsVel, 0);
    blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
    dyeFbo.swap();
  }

  /**
   * A slider moved a hyperbolic surface: the specks hold their places on it, as the ink does. The old frame's point q
   * is M^-1 q in the new one (M, a motion of the hyperbolic plane, has J M^T J for its inverse, J = diag(1, 1, -1)),
   * and the new piece's walls bring it onto that piece: they must be up (uploadWalls) when this runs.
   */
  function runRemapSpecks(oldDomain, newDomain, remapM) {
    if (!sparkOk || !sparkStateFbo || !(speckN > 0)) return;
    ensureRemapP();
    if (!remapP || remapP.u.uRemapInv === undefined || remapP.u.uRemapInv === null) return;
    const oldBox = domainBox(oldDomain), newBox = domainBox(newDomain);
    const M = remapM || [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const Minv = [M[0], M[3], -M[6], M[1], M[4], -M[7], -M[2], -M[5], M[8]];
    gl.useProgram(remapP.prog);
    if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) gl.uniform1i(remapP.u.uMode, 0);
    gl.uniform1i(remapP.u.uWallCount, Math.min(MAX_FLUID_WALLS, newDomain.walls ? newDomain.walls.length : 0));
    gl.uniform1i(remapP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
    gl.uniform2f(remapP.u.uNewDomCenter, newBox.cx, newBox.cy);
    gl.uniform2f(remapP.u.uNewDomHalf, newBox.hx, newBox.hy);
    gl.uniform2f(remapP.u.uOldDomCenter, oldBox.cx, oldBox.cy);
    gl.uniform2f(remapP.u.uOldDomHalf, oldBox.hx, oldBox.hy);
    gl.uniformMatrix3fv(remapP.u.uRemapInv, false, toColMajor3(Minv, mat3Scratch));
    gl.uniform1i(remapP.u.uSrc, sparkStateFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, SPARK_ROW);
    gl.uniform1i(remapP.u.uIsVel, 2);
    blit(sparkStateFbo.write.fbo, SPARK_ROW, 1);
    sparkStateFbo.swap();
  }

  function runRemapE(remap) {
    if (!remap) return;
    ensureRemapP();
    if (!remapP) return;
    const { U, Uinv } = remap;
    gl.useProgram(remapP.prog);
    if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) {
      gl.uniform1i(remapP.u.uMode, 1);
    }
    if (remapP.u.uEuclidU !== undefined && remapP.u.uEuclidU !== null) {
      gl.uniform4f(remapP.u.uEuclidU, U[0], U[1], U[2], U[3]);
    }

    // Velocity is stored in world Cartesian (vx, vy), so only torus UV coordinates remap.
    gl.uniform1i(remapP.u.uSrc, velFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, SIM_RES);
    gl.uniform1i(remapP.u.uIsVel, 1);
    blit(velFbo.write.fbo, SIM_RES, SIM_RES);
    velFbo.swap();

    gl.uniform1i(remapP.u.uSrc, pressureFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, SIM_RES);
    gl.uniform1i(remapP.u.uIsVel, 1);
    blit(pressureFbo.write.fbo, SIM_RES, SIM_RES);
    pressureFbo.swap();

    gl.uniform1i(remapP.u.uSrc, dyeFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, DYE_RES);
    gl.uniform1i(remapP.u.uIsVel, 0);
    blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
    dyeFbo.swap();

    if (sparkOk && sparkInkFbo && dyeTmpFbo && sparkGlowUntil > 0) {
      gl.uniform1i(remapP.u.uSrc, sparkInkFbo.attach(0));
      gl.uniform1i(remapP.u.uRes, DYE_RES);
      gl.uniform1i(remapP.u.uIsVel, 0);
      blit(dyeTmpFbo.fbo, DYE_RES, DYE_RES);
      gl.uniform4f(remapP.u.uEuclidU, 1, 0, 0, 1);
      gl.uniform1i(remapP.u.uSrc, dyeTmpFbo.attach(0));
      blit(sparkInkFbo.fbo, DYE_RES, DYE_RES);
    }
    if (sparkOk && sparkStateFbo && (sparkAliveUntil > 0 || speckN > 0)) {
      gl.uniform4f(remapP.u.uEuclidU, Uinv[0], Uinv[1], Uinv[2], Uinv[3]);
      gl.uniform1i(remapP.u.uSrc, sparkStateFbo.read.attach(0));
      gl.uniform1i(remapP.u.uRes, SPARK_ROW);
      gl.uniform1i(remapP.u.uIsVel, 2);
      blit(sparkStateFbo.write.fbo, SPARK_ROW, 1);
      sparkStateFbo.swap();
    }
  }

  function ensureSphereFoldTextures() {
    if (!gl) return;
    const makeTex = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    if (!sphereFoldSimTex) sphereFoldSimTex = makeTex();
    if (!sphereFoldDyeTex) sphereFoldDyeTex = makeTex();
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function bakeSphereFoldLuts(domain) {
    if (!gl || !domain || domain.kind !== 'S') return;
    ensureSphereFoldTextures();
    if (sphereFoldDomainKey === domain.key) return;
    sphereFoldDomainKey = domain.key;

    const group = Array.isArray(domain.group) && domain.group.length > 0
      ? domain.group
      : [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
    const G = group.length;
    const p0raw = domain.p0 || [0.17, 0.31, 0.935];
    const p0Len = Math.hypot(p0raw[0], p0raw[1], p0raw[2]) || 1;
    const p0x = p0raw[0] / p0Len, p0y = p0raw[1] / p0Len, p0z = p0raw[2] / p0Len;

    let idIdx = -1;
    let bestIdErr = 1e-4;
    const qxArr = new Float64Array(G);
    const qyArr = new Float64Array(G);
    const qzArr = new Float64Array(G);
    const detArr = new Float64Array(G);
    for (let k = 0; k < G; k++) {
      const g = group[k];
      const err = Math.abs(g[0] - 1) + Math.abs(g[4] - 1) + Math.abs(g[8] - 1) +
        Math.abs(g[1]) + Math.abs(g[2]) + Math.abs(g[3]) + Math.abs(g[5]) + Math.abs(g[6]) + Math.abs(g[7]);
      if (err < bestIdErr) { bestIdErr = err; idIdx = k; }
      const x = g[0] * p0x + g[1] * p0y + g[2] * p0z;
      const y = g[3] * p0x + g[4] * p0y + g[5] * p0z;
      const z = g[6] * p0x + g[7] * p0y + g[8] * p0z;
      const l = Math.hypot(x, y, z) || 1;
      qxArr[k] = x / l;
      qyArr[k] = y / l;
      qzArr[k] = z / l;
      detArr[k] = det3(g) >= 0 ? 1 : -1;
    }

    const NCELL = 16;
    const cells = new Array(NCELL * NCELL);
    for (let cy = 0; cy < NCELL; cy++) {
      const v0 = cy / NCELL, v1 = (cy + 1) / NCELL;
      for (let cx = 0; cx < NCELL; cx++) {
        const u0 = cx / NCELL, u1 = (cx + 1) / NCELL;
        const pc = jsOctDecode((u0 + u1) * 0.5, (v0 + v1) * 0.5);
        const c00 = jsOctDecode(u0, v0), c10 = jsOctDecode(u1, v0);
        const c01 = jsOctDecode(u0, v1), c11 = jsOctDecode(u1, v1);
        const cellRad = Math.max(
          Math.hypot(pc[0] - c00[0], pc[1] - c00[1], pc[2] - c00[2]),
          Math.hypot(pc[0] - c10[0], pc[1] - c10[1], pc[2] - c10[2]),
          Math.hypot(pc[0] - c01[0], pc[1] - c01[1], pc[2] - c01[2]),
          Math.hypot(pc[0] - c11[0], pc[1] - c11[1], pc[2] - c11[2])
        ) + 1e-3;
        let dBest = Infinity;
        for (let k = 0; k < G; k++) {
          const d = Math.hypot(pc[0] - qxArr[k], pc[1] - qyArr[k], pc[2] - qzArr[k]);
          if (d < dBest) dBest = d;
        }
        const dCut = dBest + 2 * cellRad;
        const cands = [];
        for (let k = 0; k < G; k++) {
          const d = Math.hypot(pc[0] - qxArr[k], pc[1] - qyArr[k], pc[2] - qzArr[k]);
          if (d <= dCut) cands.push(k);
        }
        cells[cy * NCELL + cx] = cands;
      }
    }

    const fillLut = (res, isVel) => {
      const out = new Float32Array(res * res * 4);
      for (let j = 0; j < res; j++) {
        const v = (j + 0.5) / res;
        const cy = Math.min(NCELL - 1, ((j * NCELL) / res) | 0);
        const rowOff = cy * NCELL;
        for (let i = 0; i < res; i++) {
          const u = (i + 0.5) / res;
          const cx = Math.min(NCELL - 1, ((i * NCELL) / res) | 0);
          const p = jsOctDecode(u, v);
          const cands = cells[rowOff + cx];
          let bestK = cands[0];
          let bestDot = -2;
          for (let c = 0; c < cands.length; c++) {
            const k = cands[c];
            const d = p[0] * qxArr[k] + p[1] * qyArr[k] + p[2] * qzArr[k];
            if (d > bestDot) {
              bestDot = d;
              bestK = k;
            }
          }
          const idx = (j * res + i) * 4;
          if (bestK === idIdx) {
            out[idx] = u;
            out[idx + 1] = v;
            out[idx + 2] = isVel ? 0.0 : 1.0;
            out[idx + 3] = 0.0;
          } else {
            const g = group[bestK];
            const qx = g[0] * p[0] + g[3] * p[1] + g[6] * p[2];
            const qy = g[1] * p[0] + g[4] * p[1] + g[7] * p[2];
            const qz = g[2] * p[0] + g[5] * p[1] + g[8] * p[2];
            const uvQ = jsOctEncode([qx, qy, qz]);
            const uQ = Math.min(1 - 1e-4, Math.max(1e-4, uvQ[0]));
            const vQ = Math.min(1 - 1e-4, Math.max(1e-4, uvQ[1]));
            if (!isVel) {
              out[idx] = uQ;
              out[idx + 1] = vQ;
              out[idx + 2] = 0.0;
              out[idx + 3] = 0.0;
            } else {
              const [e1p] = jsOctBasis(p);
              const [e1q, e2q] = jsOctBasis([qx, qy, qz]);
              const ge1x = g[0] * e1q[0] + g[1] * e1q[1] + g[2] * e1q[2];
              const ge1y = g[3] * e1q[0] + g[4] * e1q[1] + g[5] * e1q[2];
              const ge1z = g[6] * e1q[0] + g[7] * e1q[1] + g[8] * e1q[2];
              const ge2x = g[0] * e2q[0] + g[1] * e2q[1] + g[2] * e2q[2];
              const ge2y = g[3] * e2q[0] + g[4] * e2q[1] + g[5] * e2q[2];
              const ge2z = g[6] * e2q[0] + g[7] * e2q[1] + g[8] * e2q[2];
              let c = e1p[0] * ge1x + e1p[1] * ge1y + e1p[2] * ge1z;
              let s = e1p[0] * ge2x + e1p[1] * ge2y + e1p[2] * ge2z;
              const len = Math.hypot(c, s);
              if (len > 1e-6) {
                c /= len;
                s /= len;
              } else {
                c = 1.0;
                s = 0.0;
              }
              out[idx] = detArr[bestK] * uQ;
              out[idx + 1] = vQ;
              out[idx + 2] = c;
              out[idx + 3] = s;
            }
          }
        }
      }
      return out;
    };

    const simData = fillLut(SIM_RES, true);
    gl.bindTexture(gl.TEXTURE_2D, sphereFoldSimTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SIM_RES, SIM_RES, 0, gl.RGBA, gl.FLOAT, simData);

    const dyeData = fillLut(DYE_RES, false);
    gl.bindTexture(gl.TEXTURE_2D, sphereFoldDyeTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, DYE_RES, DYE_RES, 0, gl.RGBA, gl.FLOAT, dyeData);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function attachFoldSim(unit) {
    if (currentDomain && currentDomain.kind === 'S' && sphereFoldSimTex) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, sphereFoldSimTex);
      return unit;
    }
    return foldSimFbo.attach(unit);
  }

  function attachFoldDye(unit) {
    if (currentDomain && currentDomain.kind === 'S' && sphereFoldDyeTex) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, sphereFoldDyeTex);
      return unit;
    }
    return foldDyeFbo.attach(unit);
  }

  function modeOfDomain(domain) {
    if (!domain) return 0;
    return domain.kind === 'S' ? 2 : domain.kind === 'E' ? 1 : 0;
  }

  function runSyncVel() {
    const mode = modeOfDomain(currentDomain);
    gl.useProgram(syncVelP.prog);
    gl.uniform1i(syncVelP.u.uVelocity, velFbo.read.attach(0));
    gl.uniform1i(syncVelP.u.uFoldSim, attachFoldSim(1));
    setDomainModeUniforms(syncVelP.u);
    gl.uniform1i(syncVelP.u.uMode, mode);
    gl.uniform1i(syncVelP.u.uRes, SIM_RES);
    blit(velFbo.write.fbo, SIM_RES, SIM_RES);
    velFbo.swap();
  }

  function runSyncDye() {
    ensureSyncDyeP();
    const mode = modeOfDomain(currentDomain);
    gl.useProgram(syncDyeP.prog);
    gl.uniform1i(syncDyeP.u.uDye, dyeFbo.read.attach(0));
    gl.uniform1i(syncDyeP.u.uFoldDye, attachFoldDye(1));
    setDomainModeUniforms(syncDyeP.u);
    gl.uniform1i(syncDyeP.u.uMode, mode);
    gl.uniform1i(syncDyeP.u.uRes, DYE_RES);
    blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
    dyeFbo.swap();
  }

  function syncDomainCache(domain) {
    if (!domain) {
      domCx = 0; domCy = 0; domHx = 0.96; domHy = 0.96;
      return;
    }
    const r = domain.rBox || 0.96;
    const dc = domain.domCenter;
    const dh = domain.domHalf;
    domCx = dc ? dc[0] : 0;
    domCy = dc ? dc[1] : 0;
    domHx = dh ? dh[0] : r;
    domHy = dh ? dh[1] : r;
  }

  function setDomainModeUniforms(u, skipSymUpload = false) {
    const mode = modeOfDomain(currentDomain);
    const isE = mode === 1;
    if (u.uMode !== undefined && u.uMode !== null) gl.uniform1i(u.uMode, mode);
    if (u.uDomCenter !== undefined && u.uDomCenter !== null) gl.uniform2f(u.uDomCenter, domCx, domCy);
    if (u.uDomHalf !== undefined && u.uDomHalf !== null) gl.uniform2f(u.uDomHalf, domHx, domHy);
    if (u.uRosette !== undefined && u.uRosette !== null) {
      // (a rosette: where its fluid ends and where its ink begins to thin, as radii in the measure of its square,
      // whose half side is 0.5; and how much ink goes in a step at the end. 0 0 0 on every other domain.)
      const ro = isE && currentDomain.rosette ? currentDomain.rosette : null;
      gl.uniform3f(u.uRosette, ro ? 0.5 * ro.rim : 0, ro ? 0.5 * ro.fade : 0, ro ? ROSETTE_INK_OUT : 0);
    }
    if (isE) {
      if (u.uE1 !== undefined && u.uE1 !== null) gl.uniform2f(u.uE1, currentDomain.e1[0], currentDomain.e1[1]);
      if (u.uE2 !== undefined && u.uE2 !== null) gl.uniform2f(u.uE2, currentDomain.e2[0], currentDomain.e2[1]);
      if (u.uInv !== undefined && u.uInv !== null) {
        const inv = currentDomain.inv;
        gl.uniform4f(u.uInv, inv[0], inv[1], inv[2], inv[3]);
      }
      if (u.uGinv !== undefined && u.uGinv !== null) {
        const g = currentDomain.Ginv;
        gl.uniform3f(u.uGinv, g[0], g[1], g[2]);
      }
      if (u.uFrieze !== undefined && u.uFrieze !== null) gl.uniform1i(u.uFrieze, currentDomain.frieze ? 1 : 0);
      if (u.uStripHalf !== undefined && u.uStripHalf !== null) gl.uniform1f(u.uStripHalf, currentDomain.stripHalf || 0);
      const syms = Array.isArray(currentDomain.syms) && currentDomain.syms.length > 0 ? currentDomain.syms : DEFAULT_E_SYMS;
      const symCount = Math.min(12, syms.length);
      if (u.uSymCount !== undefined && u.uSymCount !== null) gl.uniform1i(u.uSymCount, symCount);
      if (
        !skipSymUpload && (
          (u.uSymM !== undefined && u.uSymM !== null) ||
          (u.uSymT !== undefined && u.uSymT !== null) ||
          (u.uSymA !== undefined && u.uSymA !== null)
        )
      ) {
        symMBuf.fill(0);
        symTBuf.fill(0);
        symABuf.fill(0);
        for (let k = 0; k < symCount; k++) {
          const s = syms[k];
          const o4 = k * 4;
          const o2 = k * 2;
          symMBuf[o4] = s.M[0]; symMBuf[o4 + 1] = s.M[1]; symMBuf[o4 + 2] = s.M[2]; symMBuf[o4 + 3] = s.M[3];
          symTBuf[o2] = s.t[0]; symTBuf[o2 + 1] = s.t[1];
          symABuf[o4] = s.A[0]; symABuf[o4 + 1] = s.A[1]; symABuf[o4 + 2] = s.A[2]; symABuf[o4 + 3] = s.A[3];
        }
        if (u.uSymM !== undefined && u.uSymM !== null) gl.uniform4fv(u.uSymM, symMBuf);
        if (u.uSymT !== undefined && u.uSymT !== null) gl.uniform2fv(u.uSymT, symTBuf);
        if (u.uSymA !== undefined && u.uSymA !== null) gl.uniform4fv(u.uSymA, symABuf);
      }
    }
  }

  function applySplatPacket(pkt) {
    if (!pkt || !currentDomain || pkt.kind !== currentDomain.kind) return;
    ensureSplatVelP();
    ensureSplatDyeP();
    const radius = pkt.radius || currentDomain.splatRadius || 0.14;
    const color = pkt.color || [0.3, 0.85, 0.8];
    // (a jet's ink is a finer thread than the push that carries it)
    const dyeRadius = pkt.dyeRadius || radius;
    // (a packet of ink alone, as a well of the Jets print: it has no push, so the velocity is left as it is)
    const push = !pkt.inkOnly;

    if (pkt.kind === 'E') {
      const uv = pkt.uv || [0.5, 0.5];
      const v = pkt.v || [0, 0];

      if (push) {
      gl.useProgram(splatVelP.prog);
      gl.uniform1i(splatVelP.u.uTarget, velFbo.read.attach(0));
      gl.uniform1i(splatVelP.u.uFoldSim, attachFoldSim(1));
      gl.uniform1i(splatVelP.u.uRes, SIM_RES);
      setDomainModeUniforms(splatVelP.u);
      gl.uniform1f(splatVelP.u.uSplatRadius, radius);
      gl.uniform2f(splatVelP.u.uSplatUV, uv[0], uv[1]);
      gl.uniform2f(splatVelP.u.uSplatVelE, v[0], v[1]);
      blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();
      }

      gl.useProgram(splatDyeP.prog);
      gl.uniform1i(splatDyeP.u.uTarget, dyeFbo.read.attach(0));
      gl.uniform1i(splatDyeP.u.uFoldDye, attachFoldDye(1));
      gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
      setDomainModeUniforms(splatDyeP.u);
      gl.uniform1f(splatDyeP.u.uSplatRadius, dyeRadius);
      gl.uniform2f(splatDyeP.u.uSplatUV, uv[0], uv[1]);
      gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
      gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
      blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
      dyeFbo.swap();
      return;
    }

    if (pkt.kind === 'S') {
      const copies = pkt.splats || pkt.copies || [];
      const count = Math.min(MAX_SPLAT_COPIES, copies.length);
      if (count === 0) return;
      for (let i = 0; i < count; i++) {
        const cp = copies[i];
        splatQBuf[i * 3] = cp.p[0];
        splatQBuf[i * 3 + 1] = cp.p[1];
        splatQBuf[i * 3 + 2] = cp.p[2];
        splatV3Buf[i * 3] = cp.v[0];
        splatV3Buf[i * 3 + 1] = cp.v[1];
        splatV3Buf[i * 3 + 2] = cp.v[2];
      }

      if (push) {
      gl.useProgram(splatVelP.prog);
      gl.uniform1i(splatVelP.u.uTarget, velFbo.read.attach(0));
      gl.uniform1i(splatVelP.u.uFoldSim, attachFoldSim(1));
      gl.uniform1i(splatVelP.u.uRes, SIM_RES);
      setDomainModeUniforms(splatVelP.u);
      gl.uniform3fv(splatVelP.u.uSplatQ, splatQBuf);
      gl.uniform3fv(splatVelP.u.uSplatV3, splatV3Buf);
      gl.uniform1i(splatVelP.u.uSplatCount, count);
      gl.uniform1f(splatVelP.u.uSplatRadius, radius);
      blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();
      }

      gl.useProgram(splatDyeP.prog);
      gl.uniform1i(splatDyeP.u.uTarget, dyeFbo.read.attach(0));
      gl.uniform1i(splatDyeP.u.uFoldDye, attachFoldDye(1));
      gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
      setDomainModeUniforms(splatDyeP.u);
      gl.uniform3fv(splatDyeP.u.uSplatQ, splatQBuf);
      gl.uniform1i(splatDyeP.u.uSplatCount, count);
      gl.uniform1f(splatDyeP.u.uSplatRadius, dyeRadius);
      gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
      gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
      blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
      dyeFbo.swap();
      return;
    }

    const copies = pkt.copies || [];
    const count = Math.min(MAX_SPLAT_COPIES, copies.length);
    if (count === 0) return;
    for (let i = 0; i < count; i++) {
      const cp = copies[i];
      splatQBuf[i * 3] = cp.q[0];
      splatQBuf[i * 3 + 1] = cp.q[1];
      splatQBuf[i * 3 + 2] = cp.q[2];
      splatVBuf[i * 2] = cp.v[0];
      splatVBuf[i * 2 + 1] = cp.v[1];
    }

    if (push) {
      gl.useProgram(splatVelP.prog);
      gl.uniform1i(splatVelP.u.uTarget, velFbo.read.attach(0));
      gl.uniform1i(splatVelP.u.uRes, SIM_RES);
      setDomainModeUniforms(splatVelP.u);
      gl.uniform3fv(splatVelP.u.uSplatQ, splatQBuf);
      gl.uniform2fv(splatVelP.u.uSplatV, splatVBuf);
      gl.uniform1i(splatVelP.u.uSplatCount, count);
      gl.uniform1f(splatVelP.u.uSplatRadius, radius);
      blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();
    }

    gl.useProgram(splatDyeP.prog);
    gl.uniform1i(splatDyeP.u.uTarget, dyeFbo.read.attach(0));
    gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
    setDomainModeUniforms(splatDyeP.u);
    gl.uniform3fv(splatDyeP.u.uSplatQ, splatQBuf);
    gl.uniform1i(splatDyeP.u.uSplatCount, count);
    gl.uniform1f(splatDyeP.u.uSplatRadius, dyeRadius);
    gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
      gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
    blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
    dyeFbo.swap();
  }

  function applySplatBatch(queue, fuseSync) {
    if (!currentDomain || !queue || queue.length === 0) return false;
    const kind = currentDomain.kind;
    const mode = modeOfDomain(currentDomain);
    const OFF_Q = 0;
    const OFF_V = MAX_BATCH_COPIES * 4;
    const OFF_COL = MAX_BATCH_COPIES * 8;
    const OFF_RNG = OFF_COL + MAX_BATCH_JETS * 4;

    const flushChunk = (jetCount, copyCount, hasPush) => {
      if (jetCount <= 0) return;
      gl.bindBuffer(gl.UNIFORM_BUFFER, splatUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, splatUboBuf);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, splatUbo);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);

      if (hasPush) {
        gl.useProgram(batchSplatVelP.prog);
        gl.uniform1i(batchSplatVelP.u.uTarget, velFbo.read.attach(0));
        gl.uniform1i(batchSplatVelP.u.uFoldSim, attachFoldSim(1));
        gl.uniform1i(batchSplatVelP.u.uRes, SIM_RES);
        gl.uniform1i(batchSplatVelP.u.uBatchCount, copyCount);
        gl.uniform1i(batchSplatVelP.u.uJetCount, jetCount);
        gl.uniform1i(batchSplatVelP.u.uFuseSync, fuseSync ? 1 : 0);
        setDomainModeUniforms(batchSplatVelP.u);
        blit(velFbo.write.fbo, SIM_RES, SIM_RES);
        velFbo.swap();
      }

      gl.useProgram(batchSplatDyeP.prog);
      gl.uniform1i(batchSplatDyeP.u.uTarget, dyeFbo.read.attach(0));
      gl.uniform1i(batchSplatDyeP.u.uFoldDye, attachFoldDye(1));
      gl.uniform1i(batchSplatDyeP.u.uRes, DYE_RES);
      gl.uniform1i(batchSplatDyeP.u.uJetCount, jetCount);
      gl.uniform1i(batchSplatDyeP.u.uFuseSync, fuseSync ? 1 : 0);
      setDomainModeUniforms(batchSplatDyeP.u);
      blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
      dyeFbo.swap();
    };

    let didAny = false;
    let jetCount = 0;
    let copyCount = 0;
    let hasPush = false;

    if (kind === 'E') {
      const syms = Array.isArray(currentDomain.syms) && currentDomain.syms.length > 0 ? currentDomain.syms : DEFAULT_E_SYMS;
      const symCount = Math.min(12, syms.length);
      const isFrieze = !!currentDomain.frieze;
      for (let qIdx = 0; qIdx < queue.length; qIdx++) {
        const pkt = queue[qIdx];
        if (!pkt || pkt.kind !== 'E') continue;
        if (jetCount >= MAX_BATCH_JETS || copyCount + symCount > MAX_BATCH_COPIES) {
          flushChunk(jetCount, copyCount, hasPush);
          didAny = true;
          jetCount = 0;
          copyCount = 0;
          hasPush = false;
        }
        const push = !pkt.inkOnly;
        if (push) hasPush = true;
        const radius = pkt.radius || currentDomain.splatRadius || 0.14;
        const dyeRadius = pkt.dyeRadius || radius;
        const color = pkt.color || [0.3, 0.85, 0.8];
        const uv = pkt.uv || [0.5, 0.5];
        const v = pkt.v || [0, 0];
        const startIdx = copyCount;
        for (let k = 0; k < symCount; k++) {
          const s = syms[k];
          let uvx = s.M[0] * uv[0] + s.M[1] * uv[1] + s.t[0];
          let uvy = s.M[2] * uv[0] + s.M[3] * uv[1] + s.t[1];
          uvx -= Math.floor(uvx);
          if (!isFrieze) uvy -= Math.floor(uvy);
          const vx = push ? (s.A[0] * v[0] + s.A[1] * v[1]) : 0;
          const vy = push ? (s.A[2] * v[0] + s.A[3] * v[1]) : 0;
          const o4 = copyCount * 4;
          splatUboBuf[OFF_Q + o4] = uvx;
          splatUboBuf[OFF_Q + o4 + 1] = uvy;
          splatUboBuf[OFF_Q + o4 + 2] = radius;
          splatUboBuf[OFF_Q + o4 + 3] = dyeRadius;
          splatUboBuf[OFF_V + o4] = vx;
          splatUboBuf[OFF_V + o4 + 1] = vy;
          splatUboBuf[OFF_V + o4 + 2] = 0;
          splatUboBuf[OFF_V + o4 + 3] = 0;
          copyCount++;
        }
        const j4 = jetCount * 4;
        splatUboBuf[OFF_COL + j4] = color[0];
        splatUboBuf[OFF_COL + j4 + 1] = color[1];
        splatUboBuf[OFF_COL + j4 + 2] = color[2];
        splatUboBuf[OFF_COL + j4 + 3] = push ? 0 : 1;
        splatUboBuf[OFF_RNG + j4] = startIdx;
        splatUboBuf[OFF_RNG + j4 + 1] = copyCount;
        splatUboBuf[OFF_RNG + j4 + 2] = radius;
        splatUboBuf[OFF_RNG + j4 + 3] = dyeRadius;
        jetCount++;
      }
      if (jetCount > 0) {
        flushChunk(jetCount, copyCount, hasPush);
        didAny = true;
      }
      return didAny && mode === 1;
    }

    const cuspsForCull = (kind === 'H' && cuspGL && cuspGL.count() > 0 && Array.isArray(currentDomain.cusps))
      ? currentDomain.cusps
      : null;

    for (let qIdx = 0; qIdx < queue.length; qIdx++) {
      const pkt = queue[qIdx];
      if (!pkt || pkt.kind !== kind) continue;
      const copies = kind === 'S' ? (pkt.splats || pkt.copies || []) : (pkt.copies || []);
      const count = Math.min(MAX_SPLAT_COPIES, copies.length);
      if (count === 0) continue;
      const push = !pkt.inkOnly;
      const radius = pkt.radius || currentDomain.splatRadius || 0.14;
      const dyeRadius = pkt.dyeRadius || radius;
      // Deep cusp wells strictly inside the pure-cusp region (s - dyeRadius > 1.0 > CUSP_S_BLEND_HI=0.95)
      // are never visible on or coupled from the main disc grid; cuspGL renders them at full cusp resolution.
      if (cuspsForCull && !push && pkt.deep > 0) {
        const nC = Math.min(4, cuspsForCull.length);
        const sCutoff = 1.0 + dyeRadius;
        let allPureCusp = true;
        for (let i = 0; i < count; i++) {
          const cq = copies[i].q;
          let maxS = -1e9;
          for (let ci = 0; ci < nC; ci++) {
            const m = cuspsForCull[ci].Finv;
            const den = (m[3] * cq[0] + m[4] * cq[1] + m[5] * cq[2])
              + (m[6] * cq[0] + m[7] * cq[1] + m[8] * cq[2]);
            if (den > 1e-6) {
              const s = -Math.log(den);
              if (s > maxS) maxS = s;
            }
          }
          if (!(maxS > sCutoff)) {
            allPureCusp = false;
            break;
          }
        }
        if (allPureCusp) continue;
      }
      if (jetCount >= MAX_BATCH_JETS || copyCount + count > MAX_BATCH_COPIES) {
        flushChunk(jetCount, copyCount, hasPush);
        didAny = true;
        jetCount = 0;
        copyCount = 0;
        hasPush = false;
      }
      if (push) hasPush = true;
      const color = pkt.color || [0.3, 0.85, 0.8];
      const startIdx = copyCount;
      for (let i = 0; i < count; i++) {
        const cp = copies[i];
        const o4 = copyCount * 4;
        if (kind === 'S') {
          splatUboBuf[OFF_Q + o4] = cp.p[0];
          splatUboBuf[OFF_Q + o4 + 1] = cp.p[1];
          splatUboBuf[OFF_Q + o4 + 2] = cp.p[2];
          splatUboBuf[OFF_Q + o4 + 3] = radius;
          splatUboBuf[OFF_V + o4] = push ? cp.v[0] : 0;
          splatUboBuf[OFF_V + o4 + 1] = push ? cp.v[1] : 0;
          splatUboBuf[OFF_V + o4 + 2] = push ? cp.v[2] : 0;
          splatUboBuf[OFF_V + o4 + 3] = dyeRadius;
        } else {
          splatUboBuf[OFF_Q + o4] = cp.q[0];
          splatUboBuf[OFF_Q + o4 + 1] = cp.q[1];
          splatUboBuf[OFF_Q + o4 + 2] = cp.q[2];
          splatUboBuf[OFF_Q + o4 + 3] = radius;
          splatUboBuf[OFF_V + o4] = push ? cp.v[0] : 0;
          splatUboBuf[OFF_V + o4 + 1] = push ? cp.v[1] : 0;
          splatUboBuf[OFF_V + o4 + 2] = dyeRadius;
          splatUboBuf[OFF_V + o4 + 3] = 0;
        }
        copyCount++;
      }
      const j4 = jetCount * 4;
      splatUboBuf[OFF_COL + j4] = color[0];
      splatUboBuf[OFF_COL + j4 + 1] = color[1];
      splatUboBuf[OFF_COL + j4 + 2] = color[2];
      splatUboBuf[OFF_COL + j4 + 3] = push ? 0 : 1;
      splatUboBuf[OFF_RNG + j4] = startIdx;
      splatUboBuf[OFF_RNG + j4 + 1] = copyCount;
      splatUboBuf[OFF_RNG + j4 + 2] = radius;
      splatUboBuf[OFF_RNG + j4 + 3] = dyeRadius;
      jetCount++;
    }
    if (jetCount > 0) {
      flushChunk(jetCount, copyCount, hasPush);
      didAny = true;
    }
    return didAny;
  }

  function wake(durationSec = 18) {
    energy = 1.0;
    awakeUntilSim = Math.max(awakeUntilSim, simTime + durationSec);
  }

  const readKnob = (name) => (knobsGetter ? knobsGetter(name) : knob(name));

  function updateDrs(stepOpts = null) {
    if (typeof performance === 'undefined') return;
    const now = performance.now();
    const kRate = stepOpts && Number.isFinite(stepOpts.stepRate)
      ? stepOpts.stepRate
      : readKnob('fluid.stepRate');
    const stepRate = Number.isFinite(kRate) && kRate > 1 ? kRate : 1;
    const governorOn = flag('perf.governor') === true;
    if (stepRate > 1 || governorOn) {
      slowStreak = 0;
      fastStreak = 0;
      if (governorOn) drsScale = 1.0;
      lastStepPerfNow = now;
      return;
    }
    if (lastStepPerfNow > 0) {
      const dtMs = now - lastStepPerfNow;
      if (dtMs > 3 && dtMs < 150) {
        emaFrameMs = 0.88 * emaFrameMs + 0.12 * dtMs;
        if (isMobile) {
          if (dtMs > 18.5) {
            slowStreak++;
            fastStreak = 0;
            if (slowStreak >= 8 && drsScale > 0.63) {
              drsScale = drsScale > 0.8 ? 0.75 : 0.62;
              slowStreak = 0;
            }
          } else {
            slowStreak = 0;
            if (emaFrameMs < 17.5 && drsScale < 1.0) {
              fastStreak++;
              if (fastStreak >= 30) {
                drsScale = drsScale < 0.7 ? 0.75 : 1.0;
                fastStreak = 0;
              }
            } else {
              fastStreak = 0;
            }
          }
        }
      }
    }
    lastStepPerfNow = now;
  }

  // ---- the sparks (the shaders are at SPARK_UPDATE_FS)
  /**
   * No sparks: none in flight, none drawn. A domain that changed, or a ground wiped, starts without them. The specks
   * go with them, to come up again one by one, unless `keepSpecks`: a slider that moves a surface keeps them where
   * they are on it.
   */
  function sparkKill(keepSpecks = false) {
    sparkPendingN = 0;
    sparkLit = false;
    sparkAliveUntil = 0;
    sparkGlowUntil = 0;
    sparkDeath.fill(0);
    if (!sparkOk || !gl || lost) return;
    for (let i = 0; i < SPARK_N; i++) {
      sparkNewBuf[4 * i] = 0;
      sparkNewBuf[4 * i + 1] = 0;
      sparkNewBuf[4 * i + 2] = SPARK_DEAD;
      sparkNewBuf[4 * i + 3] = 0;
    }
    const pair = [sparkStateFbo.read, sparkStateFbo.write];
    for (let i = 0; i < 2; i++) {
      gl.bindTexture(gl.TEXTURE_2D, pair[i].tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SPARK_N, 1, gl.RGBA, gl.FLOAT, sparkNewBuf);
      if (!keepSpecks) gl.texSubImage2D(gl.TEXTURE_2D, 0, SPARK_N, 0, SPECK_N, 1, gl.RGBA, gl.FLOAT, speckOffBuf);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    // (another run of places for the specks that are laid anew)
    if (!keepSpecks) speckSeed = (speckSeed + 0.6180339887) % 1;
    sparkInkWipe();
  }

  /** The layer the sparks and the specks draw on, bare. */
  function sparkInkWipe() {
    sparkInkDirty = false;
    if (!sparkOk || !gl || lost || !sparkInkFbo) return;
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sparkInkFbo.fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** No specks in the row (none are asked for any more). */
  function speckOff() {
    if (!sparkOk || !gl || lost || !sparkStateFbo) return;
    const pair = [sparkStateFbo.read, sparkStateFbo.write];
    for (let i = 0; i < 2; i++) {
      gl.bindTexture(gl.TEXTURE_2D, pair[i].tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, SPARK_N, 0, SPECK_N, 1, gl.RGBA, gl.FLOAT, speckOffBuf);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /** (a generator of its own, so that a run can be told again: mulberry32) */
  function sparkRand() {
    sparkSeed = (sparkSeed + 0x6D2B79F5) | 0;
    let t = Math.imul(sparkSeed ^ (sparkSeed >>> 15), 1 | sparkSeed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * A packet that asks for sparks (`sparks`: how many; `sparkFrom`: the number of what throws them, under
   * SPARK_EMITTERS; `sparkKick`: how hard, in the surface's units a second; `sparkSpread`: how far to either side of
   * the packet's own push, radians; `sparkRadial`: thrown outwards from the packet's place, as a well's are;
   * `sparkTint`: their colour; `sparkRho`: how far round the place they begin; `sparkSize`: the radius of one, in the
   * surface's units). They are laid where the packet is,
   * on the ink's grid; the first step folds those that began beside the piece the ink is kept on.
   */
  function sparkSpawn(pkt) {
    const d = currentDomain;
    if (!sparkOk || !d || pkt.kind !== d.kind || d.kind === 'S') return;
    const e = pkt.sparkFrom | 0;
    if (!(e >= 0 && e < SPARK_EMITTERS)) return;
    const n = Math.min(64, pkt.sparks | 0);
    const rho = Number.isFinite(pkt.sparkRho) ? pkt.sparkRho : (pkt.dyeRadius || pkt.radius || d.splatRadius || 0.1);
    const spread = Number.isFinite(pkt.sparkSpread) ? pkt.sparkSpread : 0.5;
    const tint = pkt.sparkTint || [1, 1, 1];
    sparkKickBuf[e] = Number.isFinite(pkt.sparkKick) ? pkt.sparkKick : 0;
    sparkTintBuf[4 * e] = tint[0];
    sparkTintBuf[4 * e + 1] = tint[1];
    sparkTintBuf[4 * e + 2] = tint[2];
    sparkTintBuf[4 * e + 3] = 1;
    // (how large one is, on the surface: a part of its nozzle's width, so that it is as large beside its stream on any surface)
    sparkRadBuf[e] = Number.isFinite(pkt.sparkSize) && pkt.sparkSize > 0 ? pkt.sparkSize : 0.19 * (pkt.radius || d.splatRadius || 0.1);
    const flat = d.kind === 'E';
    let x0 = 0, y0 = 0, th0 = null, v = null;
    if (flat) {
      if (!pkt.uv) return;
      x0 = pkt.uv[0]; y0 = pkt.uv[1]; v = pkt.v;
    } else {
      const c0 = pkt.copies && pkt.copies[0];
      if (!c0 || !c0.q) return;
      const k = 1 / (1 + c0.q[2]);
      x0 = c0.q[0] * k; y0 = c0.q[1] * k; v = c0.v;
    }
    if (!pkt.sparkRadial && v && Math.hypot(v[0], v[1]) > 1e-9) th0 = Math.atan2(v[1], v[0]);
    const TWO_PI = 2 * Math.PI;
    for (let i = 0; i < n; i++) {
      if (sparkPendingN >= SPARK_N) break;
      const rr = rho * Math.sqrt(sparkRand()), ph = TWO_PI * sparkRand();
      const ox = rr * Math.cos(ph), oy = rr * Math.sin(ph);
      let th = th0 === null ? ph : th0 + spread * (2 * sparkRand() - 1);
      let u, w;
      if (flat) {
        const inv = d.inv;
        u = x0 + inv[0] * ox + inv[1] * oy;
        w = y0 + inv[2] * ox + inv[3] * oy;
        u -= Math.floor(u);
        if (d.frieze) { if (w < 0.05 || w > 0.95) continue; } else w -= Math.floor(w);
      } else {
        const lam = 2 / Math.max(0.03, 1 - x0 * x0 - y0 * y0);
        const px = x0 + ox / lam, py = y0 + oy / lam;
        u = (px - domCx) / (2 * domHx) + 0.5;
        w = (py - domCy) / (2 * domHy) + 0.5;
        if (!(u > 0.004 && u < 0.996 && w > 0.004 && w < 0.996) || px * px + py * py > 0.98) continue;
      }
      th -= TWO_PI * Math.floor(th / TWO_PI);
      const o = 4 * sparkPendingN++;
      sparkNewBuf[o] = u;
      sparkNewBuf[o + 1] = w;
      sparkNewBuf[o + 2] = 0;
      sparkNewBuf[o + 3] = 8 * e + th;
    }
  }

  /** The sparks asked for in this step go into the row, over the oldest. */
  function sparkUpload() {
    const n = sparkPendingN;
    if (n === 0) return;
    sparkPendingN = 0;
    gl.bindTexture(gl.TEXTURE_2D, sparkStateFbo.read.tex);
    let done = 0;
    while (done < n) {
      const run = Math.min(n - done, SPARK_N - sparkHead);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, sparkHead, 0, run, 1, gl.RGBA, gl.FLOAT, sparkNewBuf.subarray(4 * done, 4 * (done + run)));
      for (let i = 0; i < run; i++) {
        const until = simTime + sparkLife * sparkLifePart(sparkHead + i);
        sparkDeath[sparkHead + i] = until;
        if (until > sparkAliveUntil) sparkAliveUntil = until;
      }
      sparkHead = (sparkHead + run) % SPARK_N;
      done += run;
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    sparkBorn += n;
    sparkGlowUntil = sparkAliveUntil + 0.6;        // (the trail of the last one fades out after it)
  }

  /**
   * One step of the sparks and of the specks, after the ink's own: they move, they draw themselves over what they
   * drew before, and the ink is laid under them for the picture.
   */
  function stepSparks(dt) {
    if (!sparkOk) return;
    sparkUpload();
    const alive = simTime < sparkAliveUntil;
    const specks = speckN > 0;
    if (!alive && !specks && !(simTime < sparkGlowUntil)) {
      sparkLit = false;
      // (what the last of them drew has faded to next to nothing: it is taken away, so that nothing of it is there
      // when the next ones come)
      if (sparkInkDirty) sparkInkWipe();
      return;
    }
    if (alive || specks) {
      const p = sparkUpdateP;
      gl.useProgram(p.prog);
      gl.uniform1i(p.u.uState, sparkStateFbo.read.attach(0));
      gl.uniform1i(p.u.uVelocity, velFbo.read.attach(1));
      gl.uniform1i(p.u.uFoldDye, attachFoldDye(2));
      gl.uniform1i(p.u.uFoldSim, attachFoldSim(3));
      setDomainModeUniforms(p.u);
      gl.uniform1i(p.u.uRes, DYE_RES);
      gl.uniform1f(p.u.uDt, dt);
      gl.uniform1f(p.u.uLife, sparkLife);
      gl.uniform1f(p.u.uKickTau, sparkTau);
      gl.uniform1fv(p.u.uKick, sparkKickBuf);
      gl.uniform1i(p.u.uSpeckFrom, SPARK_N);
      gl.uniform1f(p.u.uSpecks, speckWant);
      gl.uniform1f(p.u.uSpeckLife, speckLife);
      gl.uniform1f(p.u.uSeed, speckSeed);
      // (the walls of the piece, for a speck whose cell of the grid lies off it: the hyperbolic plane only)
      if (p.u.uWallCount !== undefined && p.u.uWallCount !== null) gl.uniform1i(p.u.uWallCount, currentDomain && currentDomain.kind === 'H' && currentDomain.walls ? Math.min(MAX_FLUID_WALLS, currentDomain.walls.length) : 0);
      blit(sparkStateFbo.write.fbo, SPARK_ROW, 1);
      sparkStateFbo.swap();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, sparkInkFbo.fbo);
    gl.viewport(0, 0, DYE_RES, DYE_RES);
    curVpW = DYE_RES;
    curVpH = DYE_RES;
    gl.enable(gl.BLEND);
    const keep = Math.pow(sparkTrail, dt * 60.0);
    gl.blendColor(keep, keep, keep, keep);
    gl.blendFunc(gl.ZERO, gl.CONSTANT_COLOR);
    gl.useProgram(sparkFadeP.prog);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    sparkInkDirty = true;
    if (alive || specks) {
      const p = sparkDrawP;
      // (what one texel of the ink's grid is on the surface, a step in u and a step in v, and the least it stretches)
      let ta, tb, tc, td;
      if (currentDomain.kind === 'E') {
        const e1 = currentDomain.e1, e2 = currentDomain.e2;
        ta = e1[0] / DYE_RES; tb = e1[1] / DYE_RES; tc = e2[0] / DYE_RES; td = e2[1] / DYE_RES;
      } else {
        ta = (2 * domHx) / DYE_RES; tb = 0; tc = 0; td = (2 * domHy) / DYE_RES;
      }
      const det = Math.abs(ta * td - tb * tc), q = 0.5 * (ta * ta + tb * tb + tc * tc + td * td);
      const sigma = Math.sqrt(Math.max(1e-14, q - Math.sqrt(Math.max(0, q * q - det * det))));
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(p.prog);
      gl.uniform1i(p.u.uState, sparkStateFbo.read.attach(0));
      setDomainModeUniforms(p.u);
      gl.uniform1f(p.u.uLife, sparkLife);
      gl.uniform4f(p.u.uTexel, ta, tb, tc, td);
      gl.uniform1f(p.u.uSigma, sigma);
      gl.uniform4fv(p.u.uTint, sparkTintBuf);
      gl.uniform1fv(p.u.uRad, sparkRadBuf);
      gl.uniform1i(p.u.uSpeckFrom, SPARK_N);
      if (alive) {
        if (sparkHalo > 0) {
          gl.uniform1f(p.u.uScale, 3.5 * sparkSize);
          gl.uniform1f(p.u.uGain, sparkHalo);
          gl.drawArrays(gl.POINTS, 0, SPARK_N);
        }
        gl.uniform1f(p.u.uScale, sparkSize);
        gl.uniform1f(p.u.uGain, 1);
        gl.drawArrays(gl.POINTS, 0, SPARK_N);
      }
      if (specks) {
        // (a speck is laid over what is there, the brighter of the two: so it is as bright where it rests as where
        // it runs, and the step after a ground is wiped it is whole again)
        const max = typeof gl.blendEquation === 'function' && gl.MAX !== undefined;
        if (max) gl.blendEquation(gl.MAX);
        gl.uniform1f(p.u.uSpecks, speckWant);
        gl.uniform1f(p.u.uSpeckLife, speckLife);
        gl.uniform4f(p.u.uSpeckTint, speckTint[0], speckTint[1], speckTint[2], speckRest);
        gl.uniform1f(p.u.uSpeckRad, speckRad);
        gl.uniform1f(p.u.uTime, simTime);
        if (speckHalo > 0) {
          gl.uniform1f(p.u.uSpeckHalo, 1);
          gl.uniform1f(p.u.uScale, 4);
          gl.uniform1f(p.u.uGain, speckHalo);
          gl.drawArrays(gl.POINTS, SPARK_N, speckN);
        }
        gl.uniform1f(p.u.uSpeckHalo, 0);
        gl.uniform1f(p.u.uScale, 1);
        gl.uniform1f(p.u.uGain, 1);
        gl.drawArrays(gl.POINTS, SPARK_N, speckN);
        if (max) gl.blendEquation(gl.FUNC_ADD);
      }
    }
    gl.disable(gl.BLEND);
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
    const p = sparkLitP;
    gl.useProgram(p.prog);
    setDomainModeUniforms(p.u, true);                                      // (uRosette: where a rosette's pool ends)
    gl.uniform1i(p.u.uDye, dyeFbo.read.attach(0));
    gl.uniform1i(p.u.uSpark, sparkInkFbo.attach(1));
    gl.uniform1i(p.u.uFoldDye, attachFoldDye(2));
    blit(litFbo.fbo, DYE_RES, DYE_RES);
    sparkLit = true;
  }

  /** The ink the picture is drawn from: with the sparks over it while there are any. */
  const shownDye = () => (sparkShow && sparkLit && litFbo ? litFbo : dyeFbo.read);

  /** How many sparks are in flight (by the times they were given to live: one that left the ink's grid early still counts). */
  function sparkCount() {
    if (!(simTime < sparkAliveUntil)) return 0;
    let n = 0;
    for (let i = 0; i < SPARK_N; i++) if (sparkDeath[i] > simTime) n++;
    return n;
  }

  const api = {
    canvas: glCanvas,
    get gl() { return ready && !lost ? gl : null; },
    isReady: () => ready && !lost,
    isActive: () => active && ready && !lost,
    setPerf: bindPerf,
    setKnobGetter(fn) { knobsGetter = typeof fn === 'function' ? fn : null; },
    finishGl: finishFluidGl,

    setVisible(on) {
      activeWant = !!on;
      if (!activeWant) {
        active = false;
        lastStepPerfNow = 0;
        glCanvas.style.visibility = 'hidden';
        return;
      }
      if (!ensureGL()) return;
      active = true;
      slowStreak = 0;
      fastStreak = 0;
      lastStepPerfNow = 0;
      glCanvas.style.visibility = '';
      if (pendingDomain) {
        const { domain, opts } = pendingDomain;
        pendingDomain = null;
        api.setDomain(domain, opts);
      }
    },

    // (burst: false opens on a clean ground, with no starter ink: the Jets print brings its own)
    setDomain(domain, { preserve = false, remapM = null, burst = true } = {}) {
      if (!domain) return;
      if (!ready || lost) {
        pendingDomain = { domain, opts: { preserve, remapM, burst } };
        currentDomain = domain;
        syncDomainCache(domain);
        return;
      }
      const oldDomain = currentDomain;
      const canPreserveH = !!(preserve && oldDomain && oldDomain.kind === 'H' && domain.kind === 'H');
      const canPreserveE = !!(preserve && oldDomain && oldDomain.kind === 'E' && domain.kind === 'E');
      const canPreserveS = !!(preserve && oldDomain && oldDomain.kind === 'S' && domain.kind === 'S' && oldDomain.key === domain.key);
      if (domain.kind !== 'S') {
        if (!ensure2DResources()) return;
        const wantSimRes = wantAdaptiveSimRes(domain, lastRenderChart);
        setSimGrid(wantSimRes, canPreserveH || canPreserveE);
        const wantDyeRes = wantAdaptiveDyeRes(domain, lastRenderChart, lastRenderZoom);
        setDyeGrid(wantDyeRes, canPreserveH || canPreserveE);
      }
      // (a slider keeps the specks where they are on the surface; the sparks it keeps on a flat one only)
      const keepsRow = canPreserveE && !!oldDomain.frieze === !!domain.frieze;
      if (!keepsRow) sparkKill(canPreserveH);
      domainSeq++;
      staticUvValid = false;
      staticUvStreak = 0;
      cuspVisValid = false;
      if (!canPreserveH) {
        cuspWarmupFrames = 0;
        cuspTick = 0;
      }
      setPassState();

      if (domain.kind === 'H') {
        if (zoomGL) zoomGL.invalidate();
        if (hypZoomGL && !canPreserveH) hypZoomGL.invalidate();
        lastViewE = null;
        lastViewH = null;
        if (canPreserveH) {
          runRemap(oldDomain, domain, remapM);
        }
        currentDomain = domain;
        syncDomainCache(domain);
        setSimWrap(gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE);
        uploadWalls(domain.walls);
        bakeFoldLuts(domain);
        if (canPreserveH) {
          runSyncVel();
          runSyncDye();
          runRemapSpecks(oldDomain, domain, remapM);
        } else {
          splatQueue.length = 0;
          clearAllFbos();
          if (burst) api.burst();
        }
        const hasCusps = Array.isArray(domain.cusps) && domain.cusps.length > 0;
        if (hasCusps) {
          const cg = ensureCuspGL();
          if (cg) {
            cg.setDomain(domain, { preserve: canPreserveH, remapM, box: domainBox(domain) });
            curVpW = 0;
            curVpH = 0;
          }
        } else if (cuspGL) {
          cuspGL.setDomain(null);
        }
      } else if (domain.kind === 'S') {
        if (cuspGL) cuspGL.setDomain(null);
        if (zoomGL) zoomGL.invalidate();
        if (hypZoomGL) hypZoomGL.invalidate();
        lastViewE = null;
        lastViewH = null;
        currentDomain = domain;
        syncDomainCache(domain);
        const sg = ensureSphereGL();
        const lowTier = readKnob('fluid.displayFilter') === 'bilinear' || readKnob('fluid.stepRate') === 2;
        if (sg) sg.setDomain(domain, { preserve: canPreserveS, lowTier });
        curVpW = 0;
        curVpH = 0;
        if (!canPreserveS) {
          splatQueue.length = 0;
          if (burst) api.burst();
        }
      } else {
        if (cuspGL) cuspGL.setDomain(null);
        if (hypZoomGL) hypZoomGL.invalidate();
        lastViewH = null;
        if (zoomGL && !canPreserveE) zoomGL.invalidate();
        currentDomain = domain;
        syncDomainCache(domain);
        setSimWrap(gl.REPEAT, domain.frieze ? gl.CLAMP_TO_EDGE : gl.REPEAT);
        bakeFoldLuts(domain);
        if (canPreserveE) {
          const remapE = (!domain.frieze && !oldDomain.frieze)
            ? unimodularLatticeRemap(oldDomain, domain)
            : null;
          if (remapE) runRemapE(remapE);
          runSyncVel();
          runSyncDye();
        } else {
          splatQueue.length = 0;
          clearAllFbos();
          if (burst) api.burst();
        }
      }
    },

    /** How fast the flow and the ink fade (what is left after one frame of 1/60 s), how hard the eddies are
     * sharpened, and how ink seeps into bare ground (`seep`: how much of the ink round a texel it may take in a
     * frame, 0 for none; `seepCap`: how thin that ink stays; `seepReach`: from how many texels off, on a grid of 512: the same distance on any other).
     * Called with nothing, it puts back what the Fluid print runs on. */
    setTuning(t = null) {
      const num = (x, d, lo, hi) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);
      velFade = num(t && t.velFade, TUNING.velFade, 0.9, 1);
      dyeFade = num(t && t.dyeFade, TUNING.dyeFade, 0.9, 1);
      curlStrength = num(t && t.curl, TUNING.curl, 0, 60);
      seepRate = num(t && t.seep, TUNING.seep, 0, 1);
      seepCap = num(t && t.seepCap, TUNING.seepCap, 0, 1);
      seepReach = Math.round(num(t && t.seepReach, TUNING.seepReach, 1, 8));
      const out = { velFade, dyeFade, curl: curlStrength, seep: seepRate, seepCap, seepReach };
      if (cuspGL) cuspGL.setTuning(out);
      return out;
    },

    /** The sparks' look: `life` and `tau` (how long one lives, and how long its own push lasts; seconds), `size` (1: as large
     * as what threw them says), `trail` (what a sixtieth of a second keeps of what they drew), `halo` (how bright the glow round one), and
     * `show` (0: the picture is drawn from the ink alone, the sparks going on unseen; the checks compare the two). Called
     * with nothing, it says what stands. */
    setSparkLook(o = null) {
      const num = (x, d, lo, hi) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);
      if (o) {
        sparkLife = num(o.life, sparkLife, 0.1, 6);
        sparkTau = num(o.tau, sparkTau, 0.02, 3);
        sparkSize = num(o.size, sparkSize, 0.2, 6);
        sparkTrail = num(o.trail, sparkTrail, 0, 0.99);
        sparkHalo = num(o.halo, sparkHalo, 0, 1);
        if (o.show !== undefined) sparkShow = !!o.show;
      }
      return { life: sparkLife, tau: sparkTau, size: sparkSize, trail: sparkTrail, halo: sparkHalo, show: sparkShow ? 1 : 0 };
    },

    /**
     * The specks (his note of Sat 5 Dec 2026, 17:22: "some shining pieces which are persistent ... little solid specks
     * which are floating in the liquid"). `n`: how many there are, SPECK_N at the most; a part counts, the last of them
     * being that much there, so that a surface that grows under a slider gains one softly. `life`: how long one stays
     * before it comes up somewhere else, seconds. `size`: its radius, in the surface's units. `tint`: its colour.
     * `rest`: how much of it shows between two glints. `halo`: how bright the ring of a glint is (0: none). Called
     * with nothing, it says what stands. There are none on a sphere.
     */
    setSpecks(o = null) {
      const num = (x, d, lo, hi) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);
      if (o) {
        const was = speckN;
        speckWant = num(o.n, speckWant, 0, SPECK_N);
        speckN = Math.ceil(speckWant - 1e-9);
        speckLife = num(o.life, speckLife, 0.5, 600);
        speckRad = num(o.size, speckRad, 0, 1);
        speckRest = num(o.rest, speckRest, 0, 1);
        speckHalo = num(o.halo, speckHalo, 0, 1);
        if (Array.isArray(o.tint) && o.tint.length >= 3) for (let i = 0; i < 3; i++) speckTint[i] = num(o.tint[i], speckTint[i], 0, 1);
        if (was > 0 && speckN === 0) speckOff();
      }
      return { n: speckWant, life: speckLife, size: speckRad, rest: speckRest, halo: speckHalo, tint: [...speckTint] };
    },

    /** Where the specks are, for the checks: [u, v, age, times laid] of each, read back from the row. */
    readSpecks() {
      const out = [];
      if (!sparkOk || !sparkStateFbo || !gl || lost || !ready || speckN <= 0 || typeof gl.readPixels !== 'function') return out;
      const buf = new Float32Array(4 * speckN);
      try {
        gl.bindFramebuffer(gl.FRAMEBUFFER, sparkStateFbo.read.fbo);
        gl.readPixels(SPARK_N, 0, speckN, 1, gl.RGBA, gl.FLOAT, buf);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      } catch { return out; }
      for (let i = 0; i < speckN; i++) out.push([buf[4 * i], buf[4 * i + 1], buf[4 * i + 2], buf[4 * i + 3]]);
      return out;
    },

    queueSplat(packet) {
      if (!packet) return;
      if (splatQueue.length >= 64) splatQueue.shift();
      splatQueue.push(packet);
      wake(18);
    },

    burst(splats = null) {
      const explicit = Array.isArray(splats) && splats.length > 0;
      if (explicit) {
        for (let i = splatQueue.length - 1; i >= 0; i--) {
          if (splatQueue[i]._fallback) splatQueue.splice(i, 1);
        }
      }
      const list = explicit ? splats : buildFallbackBurst(currentDomain);
      for (let i = 0; i < list.length; i++) {
        const pkt = explicit ? list[i] : { ...list[i], _fallback: true };
        api.queueSplat(pkt);
      }
      wake(18);
    },

    clear() {
      splatQueue.length = 0;
      energy = 0;
      awakeUntilSim = simTime;
      if (currentDomain && currentDomain.kind === 'S') {
        if (sphereGL) sphereGL.clear();
        curVpW = 0;
        curVpH = 0;
      } else {
        clearAllFbos();
        sparkKill();
        if (cuspGL) {
          cuspGL.clear();
          cuspWarmupFrames = 0;
          curVpW = 0;
          curVpH = 0;
        }
        if (zoomGL) {
          zoomGL.invalidate();
          curVpW = 0;
          curVpH = 0;
        }
      }
    },

    step(dtSec = 1 / 60, stepOpts = null) {
      if (!ready || lost || !active || !currentDomain) return false;
      updateMovingTouchState(stepOpts);
      updateDrs(stepOpts);
      const dt = Math.max(1 / 240, Math.min(1 / 20, Number.isFinite(dtSec) ? dtSec : 1 / 60));
      lastStepDt = dt;
      simTime += dt;

      if (currentDomain.kind === 'S') {
        const sg = ensureSphereGL();
        if (!sg) return false;
        let kItersS = stepOpts && Number.isFinite(stepOpts.pressureIters) ? stepOpts.pressureIters : undefined;
        if (kItersS === undefined) {
          const rawK = readKnob('fluid.pressureIters');
          if (Number.isFinite(rawK)) {
            const kd = knobDefs()['fluid.pressureIters'];
            // On phone, fluid.pressureIters defaults to H/E baseIters (10); keep Sphere's native 12 at Tier 0 unless overridden.
            const unchangedPhoneDef = isPhone && kd && !kd.isForced && rawK === kd.def && rawK === PRESSURE_ITERS;
            if (!unchangedPhoneDef) kItersS = rawK;
          }
        }
        const kAdvS = stepOpts && stepOpts.dyeAdvect
          ? stepOpts.dyeAdvect
          : readKnob('fluid.dyeAdvect');
        const useFuseS = !!flag('fluid.fusePasses');
        const hadSplats = splatQueue.length > 0;
        if (perfHooks) {
          perfHooks.startSpan(spanAdvect);
          if (hadSplats) perfHooks.addCount('fluidSplats', splatQueue.length);
        }
        let ok = false;
        try {
          ok = sg.step({
            dt,
            splats: hadSplats ? splatQueue : null,
            velFade,
            dyeFade,
            curlStrength,
            seepRate,
            seepCap,
            seepReach,
            pressureIters: kItersS,
            dyeAdvect: kAdvS,
            useFuse: useFuseS,
          });
          curVpW = 0;
          curVpH = 0;
          lastWrittenFbo = typeof sg.lastWrittenFbo === 'function' ? sg.lastWrittenFbo() : null;
          lastWrittenIsFloat = !!sg.isFloat;
        } finally {
          if (perfHooks) perfHooks.endSpan(spanAdvect, finishFluidGl);
        }
        if (hadSplats) {
          splatQueue.length = 0;
          wake(18);
        }
        energy *= Math.pow(0.995, dt * 60.0);
        if (energy < 0.01) energy = 0;
        stepCount++;
        return ok;
      }

      if (currentDomain.kind !== 'S' && !ensure2DResources()) return false;
      setPassState();

      const kIters = stepOpts && Number.isFinite(stepOpts.pressureIters)
        ? stepOpts.pressureIters
        : readKnob('fluid.pressureIters');
      let pressureIters = Number.isFinite(kIters) && kIters >= 1 ? Math.round(kIters) : PRESSURE_ITERS;
      if (isPhone && currentDomain.kind === 'E' && currentDomain.rosette && SIM_RES > BASE_SIM_RES
        && !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && readKnob('fluid.stepRate') !== 2) {
        pressureIters = Math.max(pressureIters, 16);
      }
      const kAdv = stepOpts && stepOpts.dyeAdvect
        ? stepOpts.dyeAdvect
        : readKnob('fluid.dyeAdvect');
      const dyeAdvect = kAdv === 'semilag' ? 'semilag' : 'maccormack';
      const cuspCadence = readCuspCadence(stepOpts);
      lastCuspCadence = cuspCadence;
      const useBatchSplat = !!flag('fluid.batchSplat');
      const useFuse = !!flag('fluid.fusePasses');
      const mode = modeOfDomain(currentDomain);
      const hasCuspsOnDomain = mode === 0 && !!(cuspGL && cuspGL.count() > 0);
      const cuspBypassed = !hasCuspsOnDomain || cuspCadence === 'off' || (cuspCadence === 'zoom' && !anyCuspZoomed());
      const hasActiveCusps = hasCuspsOnDomain && !cuspBypassed;
      const cuspPacing = hasActiveCusps ? buildCuspPacing(dt, cuspCadence) : null;
      if (hasActiveCusps) {
        cuspTick++;
        cuspWarmupFrames++;
      }

      if (splatQueue.length > 0) {
        if (sparkOk) {
          for (let i = 0; i < splatQueue.length; i++) {
            if (splatQueue[i].sparks > 0) sparkSpawn(splatQueue[i]);
          }
        }
        if (perfHooks) {
          perfHooks.startSpan(spanSplat);
          perfHooks.addCount('fluidSplats', splatQueue.length);
        }
        try {
          if (useBatchSplat) {
            applySplatBatch(splatQueue, useFuse);
            if (!useFuse) {
              runSyncVel();
              runSyncDye();
            }
          } else {
            for (let i = 0; i < splatQueue.length; i++) {
              applySplatPacket(splatQueue[i]);
            }
            runSyncVel();
            runSyncDye();
          }
          if (hasActiveCusps) {
            if (useBatchSplat && typeof cuspGL.applySplatBatch === 'function') {
              cuspGL.applySplatBatch(splatQueue, { useFuse, pacing: cuspPacing });
            } else {
              for (let i = 0; i < splatQueue.length; i++) {
                cuspGL.applySplatPacket(splatQueue[i], { useFuse });
              }
            }
            setPassState();
            curVpW = 0;
            curVpH = 0;
            if (typeof cuspGL.lastWrittenFbo === 'function') {
              lastWrittenFbo = cuspGL.lastWrittenFbo() || lastWrittenFbo;
              lastWrittenIsFloat = simIsFloat;
            }
          }
          splatQueue.length = 0;
          wake(18);
        } finally {
          if (perfHooks) perfHooks.endSpan(spanSplat, finishFluidGl);
        }
      }

      if (perfHooks) perfHooks.startSpan(spanPressure);
      try {
        gl.useProgram(curlP.prog);
        gl.uniform1i(curlP.u.uVelocity, velFbo.read.attach(0));
        gl.uniform1i(curlP.u.uRes, SIM_RES);
        setDomainModeUniforms(curlP.u);
        blit(curlFbo.fbo, SIM_RES, SIM_RES);

        gl.useProgram(vorticityP.prog);
        gl.uniform1i(vorticityP.u.uVelocity, velFbo.read.attach(0));
        gl.uniform1i(vorticityP.u.uCurl, curlFbo.attach(1));
        if (vorticityP.u.uFoldSim !== undefined && vorticityP.u.uFoldSim !== null) {
          gl.uniform1i(vorticityP.u.uFoldSim, attachFoldSim(2));
        }
        if (vorticityP.u.uFuseSync !== undefined && vorticityP.u.uFuseSync !== null) {
          gl.uniform1i(vorticityP.u.uFuseSync, useFuse ? 1 : 0);
        }
        gl.uniform1i(vorticityP.u.uRes, SIM_RES);
        setDomainModeUniforms(vorticityP.u);
        gl.uniform1f(vorticityP.u.uCurlStrength, curlStrength * (SIM_RES / BASE_SIM_RES));
        gl.uniform1f(vorticityP.u.uDt, dt);
        blit(velFbo.write.fbo, SIM_RES, SIM_RES);
        velFbo.swap();

        if (!useFuse) runSyncVel();

        gl.useProgram(divP.prog);
        gl.uniform1i(divP.u.uVelocity, velFbo.read.attach(0));
        gl.uniform1i(divP.u.uRes, SIM_RES);
        setDomainModeUniforms(divP.u);
        blit(divFbo.fbo, SIM_RES, SIM_RES);

        if (!useFuse) {
          ensureClearP();
          gl.useProgram(clearP.prog);
          gl.uniform1i(clearP.u.uPressure, pressureFbo.read.attach(0));
          gl.uniform1i(clearP.u.uRes, SIM_RES);
          gl.uniform1f(clearP.u.uValue, 0.8);
          blit(pressureFbo.write.fbo, SIM_RES, SIM_RES);
          pressureFbo.swap();
        }

        gl.useProgram(pressureP.prog);
        gl.uniform1i(pressureP.u.uDivergence, divFbo.attach(1));
        gl.uniform1i(pressureP.u.uFoldSim, attachFoldSim(2));
        if (pressureP.u.uFuseSync !== undefined && pressureP.u.uFuseSync !== null) {
          gl.uniform1i(pressureP.u.uFuseSync, useFuse ? 1 : 0);
        }
        gl.uniform1i(pressureP.u.uRes, SIM_RES);
        setDomainModeUniforms(pressureP.u);
        for (let i = 0; i < pressureIters; i++) {
          if (pressureP.u.uPrevScale !== undefined && pressureP.u.uPrevScale !== null) {
            gl.uniform1f(pressureP.u.uPrevScale, (useFuse && i === 0) ? 0.8 : 1.0);
          }
          gl.uniform1i(pressureP.u.uPressure, pressureFbo.read.attach(0));
          blit(pressureFbo.write.fbo, SIM_RES, SIM_RES);
          pressureFbo.swap();
        }

        gl.useProgram(gradSubP.prog);
        gl.uniform1i(gradSubP.u.uPressure, pressureFbo.read.attach(0));
        gl.uniform1i(gradSubP.u.uVelocity, velFbo.read.attach(1));
        if (gradSubP.u.uFoldSim !== undefined && gradSubP.u.uFoldSim !== null) {
          gl.uniform1i(gradSubP.u.uFoldSim, attachFoldSim(2));
        }
        if (gradSubP.u.uFuseSync !== undefined && gradSubP.u.uFuseSync !== null) {
          gl.uniform1i(gradSubP.u.uFuseSync, useFuse ? 1 : 0);
        }
        gl.uniform1i(gradSubP.u.uRes, SIM_RES);
        setDomainModeUniforms(gradSubP.u);
        blit(velFbo.write.fbo, SIM_RES, SIM_RES);
        velFbo.swap();

        if (!useFuse) runSyncVel();
      } finally {
        if (perfHooks) perfHooks.endSpan(spanPressure, finishFluidGl);
      }

      if (perfHooks) perfHooks.startSpan(spanAdvect);
      try {
        const velDissip = Math.pow(velFade, dt * 60.0);
        gl.useProgram(advectVelP.prog);
        gl.uniform1i(advectVelP.u.uVelocity, velFbo.read.attach(0));
        if (advectVelP.u.uFoldSim !== undefined && advectVelP.u.uFoldSim !== null) {
          gl.uniform1i(advectVelP.u.uFoldSim, attachFoldSim(1));
        }
        if (advectVelP.u.uFuseSync !== undefined && advectVelP.u.uFuseSync !== null) {
          gl.uniform1i(advectVelP.u.uFuseSync, useFuse ? 1 : 0);
        }
        gl.uniform1i(advectVelP.u.uRes, SIM_RES);
        setDomainModeUniforms(advectVelP.u);
        gl.uniform1f(advectVelP.u.uDt, dt);
        gl.uniform1f(advectVelP.u.uDissip, velDissip);
        blit(velFbo.write.fbo, SIM_RES, SIM_RES);
        velFbo.swap();

        if (!useFuse) runSyncVel();

        const dyeDissip = Math.pow(dyeFade, dt * 60.0);
        const effSeep = (seepRate > 0 && seepCap > 0) ? (1.0 - Math.pow(1.0 - seepRate, dt * 60.0)) : 0.0;
        const reachScaled = Math.max(1, Math.round((seepReach * DYE_RES) / 512));      // (seepReach is in texels of a grid of 512)
        const fuseAdvectSeep = dyeAdvect === 'semilag' && useFuse;

        gl.useProgram(advectDyeP.prog);
        gl.uniform1i(advectDyeP.u.uVelocity, velFbo.read.attach(0));
        gl.uniform1i(advectDyeP.u.uDye, dyeFbo.read.attach(1));
        if (advectDyeP.u.uFoldDye !== undefined && advectDyeP.u.uFoldDye !== null) {
          gl.uniform1i(advectDyeP.u.uFoldDye, attachFoldDye(2));
        }
        if (advectDyeP.u.uFuseSync !== undefined && advectDyeP.u.uFuseSync !== null) {
          gl.uniform1i(advectDyeP.u.uFuseSync, useFuse ? 1 : 0);
        }
        gl.uniform1i(advectDyeP.u.uRes, DYE_RES);
        setDomainModeUniforms(advectDyeP.u);
        gl.uniform1f(advectDyeP.u.uDt, dt);
        gl.uniform1f(advectDyeP.u.uDissip, dyeAdvect === 'semilag' ? dyeDissip : 1.0);
        if (advectDyeP.u.uSeepRate !== undefined && advectDyeP.u.uSeepRate !== null) {
          gl.uniform1f(advectDyeP.u.uSeepRate, fuseAdvectSeep ? effSeep : 0.0);
          gl.uniform1f(advectDyeP.u.uSeepCap, seepCap);
          gl.uniform1i(advectDyeP.u.uSeepReach, reachScaled);
        }

        if (dyeAdvect === 'semilag') {
          blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
          dyeFbo.swap();
        } else if (useFuse) {
          // Advected predictor is already fold-synced -> write directly into dyeTmpFbo, skipping syncDyeP!
          blit(dyeTmpFbo.fbo, DYE_RES, DYE_RES);

          gl.useProgram(macCormackDyeP.prog);
          gl.uniform1i(macCormackDyeP.u.uVelocity, velFbo.read.attach(0));
          gl.uniform1i(macCormackDyeP.u.uDye, dyeFbo.read.attach(1));
          gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
          if (macCormackDyeP.u.uFoldDye !== undefined && macCormackDyeP.u.uFoldDye !== null) {
            gl.uniform1i(macCormackDyeP.u.uFoldDye, attachFoldDye(3));
          }
          if (macCormackDyeP.u.uFuseSync !== undefined && macCormackDyeP.u.uFuseSync !== null) {
            gl.uniform1i(macCormackDyeP.u.uFuseSync, 1);
          }
          gl.uniform1i(macCormackDyeP.u.uRes, DYE_RES);
          setDomainModeUniforms(macCormackDyeP.u);
          gl.uniform1f(macCormackDyeP.u.uDt, dt);
          gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
          if (macCormackDyeP.u.uSeepRate !== undefined && macCormackDyeP.u.uSeepRate !== null) {
            gl.uniform1f(macCormackDyeP.u.uSeepRate, effSeep);
            gl.uniform1f(macCormackDyeP.u.uSeepCap, seepCap);
            gl.uniform1i(macCormackDyeP.u.uSeepReach, reachScaled);
          }
          blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
          dyeFbo.swap();
        } else {
          blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);

          ensureSyncDyeP();
          gl.useProgram(syncDyeP.prog);
          gl.uniform1i(syncDyeP.u.uDye, dyeFbo.write.attach(0));
          gl.uniform1i(syncDyeP.u.uFoldDye, attachFoldDye(1));
          setDomainModeUniforms(syncDyeP.u);
          gl.uniform1i(syncDyeP.u.uMode, mode);
          gl.uniform1i(syncDyeP.u.uRes, DYE_RES);
          blit(dyeTmpFbo.fbo, DYE_RES, DYE_RES);

          gl.useProgram(macCormackDyeP.prog);
          gl.uniform1i(macCormackDyeP.u.uVelocity, velFbo.read.attach(0));
          gl.uniform1i(macCormackDyeP.u.uDye, dyeFbo.read.attach(1));
          gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
          if (macCormackDyeP.u.uFuseSync !== undefined && macCormackDyeP.u.uFuseSync !== null) {
            gl.uniform1i(macCormackDyeP.u.uFuseSync, 0);
          }
          gl.uniform1i(macCormackDyeP.u.uRes, DYE_RES);
          setDomainModeUniforms(macCormackDyeP.u);
          gl.uniform1f(macCormackDyeP.u.uDt, dt);
          gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
          if (macCormackDyeP.u.uSeepRate !== undefined && macCormackDyeP.u.uSeepRate !== null) {
            gl.uniform1f(macCormackDyeP.u.uSeepRate, 0.0);
            gl.uniform1f(macCormackDyeP.u.uSeepCap, seepCap);
            gl.uniform1i(macCormackDyeP.u.uSeepReach, reachScaled);
          }
          blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
          dyeFbo.swap();
        }

        if (!useFuse && effSeep > 0) {
          ensureSeepDyeP();
          gl.useProgram(seepDyeP.prog);
          gl.uniform1i(seepDyeP.u.uDye, dyeFbo.read.attach(0));
          if (seepDyeP.u.uFoldDye !== undefined && seepDyeP.u.uFoldDye !== null) {
            gl.uniform1i(seepDyeP.u.uFoldDye, attachFoldDye(1));
          }
          if (seepDyeP.u.uFuseSync !== undefined && seepDyeP.u.uFuseSync !== null) {
            gl.uniform1i(seepDyeP.u.uFuseSync, 0);
          }
          setDomainModeUniforms(seepDyeP.u);
          gl.uniform1i(seepDyeP.u.uMode, mode);
          gl.uniform1i(seepDyeP.u.uRes, DYE_RES);
          gl.uniform1f(seepDyeP.u.uRate, effSeep);
          gl.uniform1f(seepDyeP.u.uCap, seepCap);
          gl.uniform1i(seepDyeP.u.uReach, reachScaled);
          blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
          dyeFbo.swap();
        }

        if (!useFuse) runSyncDye();

        stepSparks(dt);

        if (hasActiveCusps) {
          cuspGL.step(dt, velFbo.read, dyeFbo.read, DYE_RES, {
            useFuse,
            pressureIters: kIters,
            dyeAdvect,
            pacing: cuspPacing,
          });
          curVpW = 0;
          curVpH = 0;
          lastWrittenFbo = (typeof cuspGL.lastWrittenFbo === 'function' && cuspGL.lastWrittenFbo()) || dyeFbo.read.fbo;
          lastWrittenIsFloat = simIsFloat;
        }
        if (mode === 0 && hypZoomGL && hypZoomGL.isActive()) {
          if (lastViewH) {
            hypZoomGL.syncWindow(currentDomain, {
              M: lastViewH.M,
              wantHalfR: lastViewH.wantHalfR,
              zoom: lastViewH.zoom,
              parentPpt: lastViewH.parentPhysPpt,
              parentVelTex: velFbo.read,
              parentDyeTex: dyeFbo.read,
              parentDyeRes: DYE_RES,
              simTime,
              dt,
            });
          }
          if (hypZoomGL.isActive()) {
            hypZoomGL.step({
              dt,
              simTime,
              velFade,
              dyeFade,
              curlStrength,
              parentVelTex: velFbo.read,
              parentDyeTex: dyeFbo.read,
              parentDyeRes: DYE_RES,
              dyeAdvect,
              pressureIters: kIters,
            });
            curVpW = 0;
            curVpH = 0;
            lastWrittenFbo = hypZoomGL.lastWrittenFbo() || dyeFbo.read.fbo;
            lastWrittenIsFloat = simIsFloat;
          }
        }
        if (mode === 1 && zoomGL && zoomGL.isActive()) {
          if (lastViewE) {
            zoomGL.syncWindow(currentDomain, {
              camX: lastViewE.camX,
              camY: lastViewE.camY,
              wantSpan: lastViewE.wantSpan,
              zoom: lastViewE.zoom,
              parentVelTex: velFbo.read,
              parentDyeTex: dyeFbo.read,
              parentDyeRes: DYE_RES,
              simTime,
              dt,
            });
            const tr = typeof zoomGL.didTransition === 'function' ? zoomGL.didTransition() : null;
            if (tr) pendingTransitions.push(tr);
          }
          if (zoomGL.isActive()) {
            zoomGL.step({
              dt,
              simTime,
              velFade,
              dyeFade,
              curlStrength,
              parentVelTex: velFbo.read,
              parentDyeTex: dyeFbo.read,
              parentDyeRes: DYE_RES,
              dyeAdvect,
              pressureIters: kIters,
            });
            curVpW = 0;
            curVpH = 0;
            lastWrittenFbo = zoomGL.lastWrittenFbo() || dyeFbo.read.fbo;
            lastWrittenIsFloat = simIsFloat;
          }
        }
      } finally {
        if (perfHooks) perfHooks.endSpan(spanAdvect, finishFluidGl);
      }

      energy *= Math.pow(0.995, dt * 60.0);
      if (energy < 0.01) energy = 0;
      stepCount++;
      return mode >= 0;
    },

    render(args) {
      if (!ready || lost || !active || !currentDomain || !args) return false;
      // (a frame drawn again, after a resize or a context that came back, is drawn sharp: its shutter is not kept)
      lastRenderArgs = args.before ? { ...args, before: null, open: 0, taps: 0 } : args;
      const { W, H, dpr = 1, chart = 'disc', uhpAngle = 0, picToDom = null, dark = false, before = null, open = 0, taps = 0 } = args;
      if (!(W > 0) || !(H > 0)) return false;

      if (perfHooks) perfHooks.startSpan(spanRender);
      try {
        const kFilter = args.displayFilter || (knobsGetter ? knobsGetter('fluid.displayFilter') : undefined);
        const useBilinear = kFilter === 'bilinear' ? 1 : 0;
        const kDrs = Number.isFinite(args.drsScale)
          ? args.drsScale
          : (knobsGetter ? knobsGetter('fluid.drsScaleOverride') : undefined);
        const activeDrs = Number.isFinite(kDrs) && kDrs > 0 ? kDrs : drsScale;

        const rawArea = W * H * dpr * dpr;
        const areaScale = rawArea > 1.65e6 ? Math.sqrt(1.65e6 / rawArea) : 1.0;
        const effDpr = dpr * areaScale * activeDrs;
        const wPx = Math.max(2, Math.round(W * effDpr));
        const hPx = Math.max(2, Math.round(H * effDpr));
        if (glCanvas.width !== wPx || glCanvas.height !== hPx || lastCanvasW !== wPx || lastCanvasH !== hPx) {
          glCanvas.width = wPx;
          glCanvas.height = hPx;
          lastCanvasW = wPx;
          lastCanvasH = hPx;
        }

        const zoom = Number.isFinite(args.zoom) && args.zoom > 0 ? args.zoom : 1;
        lastRenderChart = chart;
        lastRenderZoom = zoom;
        const G = chartGeom(chart, W, H, uhpAngle, zoom);
        const cx = args.cx ?? G.cx;
        const cy = args.cy ?? G.cy;
        const Rpx = args.Rpx ?? G.Rpx;
        const scaleE = args.scaleE ?? (G.Rpx / 2.35);
        const curDpr = wPx / W;
        const subtypeE = currentDomain.kind === 'E'
          ? (args.subtype || (currentDomain.rosette ? 'rosette' : currentDomain.frieze ? 'frieze' : 'wallpaper'))
          : null;
        const Ge = currentDomain.kind === 'E'
          ? euclidChartGeom(chart, W, H, {
              subtype: subtypeE,
              zoom,
              scaleE,
              cellScale: args.cellScale || 1,
              riemannView: args.riemannView,
              lpPanY: args.lpPanY || 0,
            })
          : null;
        if (Ge) {
          if (args.cx !== undefined) Ge.cx = args.cx;
          if (args.cy !== undefined) Ge.cy = args.cy;
          if (args.Rpx !== undefined) Ge.Rpx = args.Rpx;
        }
        const euclidChartId = Ge ? Ge.chartId : 0;

        const zooming = !!args.zooming;
        if (currentDomain.kind !== 'S' && !ensure2DResources()) return false;
        setPassState();
        if (currentDomain.kind !== 'S' && !zooming) {
          const wantSimRes = wantAdaptiveSimRes(currentDomain, chart);
          const wantDyeRes = wantAdaptiveDyeRes(currentDomain, chart, zoom);
          let resized = false;
          if (wantSimRes !== SIM_RES) { setSimGrid(wantSimRes, true); resized = true; }
          if (wantDyeRes !== DYE_RES) { setDyeGrid(wantDyeRes, true); resized = true; }
          if (resized) setPassState();
        }

        // The shutter: `before` is what picToDom was a frame ago (in this frame's copy of the domain), `open` the part
        // of the way back to it that the frame is exposed over, `taps` how many exposures are taken.
        const kindNow = currentDomain.kind;
        const useFastShutter = !!flag('fluid.fastShutter');
        const kShutterTaps = knobsGetter ? knobsGetter('fluid.shutterTaps') : undefined;
        const tapCap = Number.isFinite(kShutterTaps) ? Math.max(0, Math.min(8, Math.round(kShutterTaps))) : 8;
        const shut = !!(tapCap >= 2 && before && open > 0 && taps > 1 && picToDom
          && ((kindNow === 'E' && picToDom.Vi && (before.Vi || before.riemannView || Number.isFinite(before.lpPanY)))
            || (kindNow === 'S' && before.view && picToDom.view)
            || (kindNow === 'H' && before.M && picToDom.M)));
        let nTaps = shut ? Math.max(2, Math.min(tapCap, Math.round(taps))) : 0;
        const shutOpen = shut ? Math.min(3, open) : 0;
        if (shut && kindNow === 'S' && tapCap >= 8) {
          const V = picToDom.view, B = before.view;
          const tr = V[0] * B[0] + V[1] * B[1] + V[2] * B[2] + V[3] * B[3] + V[4] * B[4] + V[5] * B[5] + V[6] * B[6] + V[7] * B[7] + V[8] * B[8];
          const ang = Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1))));
          const travelPx = ang * Rpx * shutOpen;
          if (travelPx > 12) nTaps = Math.max(nTaps, Math.min(16, Math.ceil(travelPx * 0.45)));
        }
        const turnVal = shut ? (shutTurn = (shutTurn + 1) % 64) : 0;
        const shutFilter = (useBilinear || (shut && useFastShutter)) ? 1 : 0;
        renderCount++;
        if (shut) shutCount++;
        lastShut = shut ? { taps: nTaps, open: shutOpen } : null;
        lastFlowTaps = null;
        updateMovingTouchState(args);
        const cuspCadenceR = readCuspCadence(args);
        lastCuspCadence = cuspCadenceR;
        const baseShutScale = isPhone ? 0.67 : 1.0;
        const targetShutScale = activeMovingTouch ? (isPhone ? 0.67 : 0.75) : baseShutScale;
        if (activeMovingTouch) {
          curShutScale = targetShutScale;
        } else if (shut) {
          const diff = baseShutScale - curShutScale;
          curShutScale = Math.abs(diff) <= 0.02 ? baseShutScale : curShutScale + 0.35 * diff;
        } else {
          curShutScale = baseShutScale;
        }

        if (kindNow === 'S') {
          lastSceneTex = null;
          const sg = ensureSphereGL();
          if (!sg) return false;
          const bp = flag('fluid.bloom') ? ensureBloomPass() : null;
          const bloomActive = !!(bp && bp.beginScene(wPx, hPx));
          const targetFbo = bloomActive ? bp.sceneFbo() : null;
          const ok = sg.render({
            wPx,
            hPx,
            W,
            H,
            cx,
            cy,
            Rpx,
            chart,
            zoom,
            dark,
            picToDom,
            before,
            nTaps,
            open: shutOpen,
            turn: turnVal,
            filter: useBilinear,
            simTime,
            targetFbo,
          });
          if (ok && bloomActive) {
            bp.endAndComposite({ dark, wPx, hPx });
            lastSceneTex = bp.sceneTex();
          }
          const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
          const spScale = Gs.chartId === 0 ? Rpx : (Gs.chartId === 1 ? Gs.S * 0.5 : Gs.S);
          const sPpt = (2.0 / Math.max(64, SPHERE_DYE_FACE_RES)) * Math.max(10, spScale);
          lastFidelityMetrics = {
            ppt: sPpt,
            simRes: sg.simFaceRes || SPHERE_SIM_FACE_RES,
            dyeRes: 2 * SPHERE_DYE_FACE_RES,
            childActive: false,
            childSpan: 0,
            wPx,
            hPx,
            source: 'fluid-s',
          };
          curVpW = wPx;
          curVpH = hPx;
          lastWrittenFbo = null;
          lastWrittenIsFloat = false;
          return ok;
        }

        lastSceneTex = null;
        const bindHypChildDisplay = (u, hypOn = false) => {
          if (!u) return;
          if (hypOn && hypZoomGL && hypZoomGL.isActive()) {
            const hr = hypZoomGL.halfR();
            const bw = hypZoomGL.blendWeight();
            if (u.uHypChildDye !== undefined && u.uHypChildDye !== null) {
              gl.uniform1i(u.uHypChildDye, hypZoomGL.dyeTex().attach(6));
            }
            if (u.uHypChildParams !== undefined && u.uHypChildParams !== null) {
              gl.uniform2f(u.uHypChildParams, hr > 0 ? 0.5 / hr : 0, bw);
            }
            if (u.uHypChildDyeRes !== undefined && u.uHypChildDyeRes !== null) {
              gl.uniform1f(u.uHypChildDyeRes, hypZoomGL.dyeRes);
            }
          } else {
            if (u.uHypChildDye !== undefined && u.uHypChildDye !== null) gl.uniform1i(u.uHypChildDye, 0);
            if (u.uHypChildParams !== undefined && u.uHypChildParams !== null) gl.uniform2f(u.uHypChildParams, 0, 0);
            if (u.uHypChildDyeRes !== undefined && u.uHypChildDyeRes !== null) gl.uniform1f(u.uHypChildDyeRes, 0);
          }
        };

        const hasCusps = kindNow === 'H' && !!(cuspGL && cuspGL.count() > 0);
        const bindCuspDisplay = (u, show = true) => {
          if (hasCusps && show) {
            cuspGL.bindForDisplay(u, 0);
          } else {
            if (u.uCuspCount !== undefined && u.uCuspCount !== null) gl.uniform1i(u.uCuspCount, 0);
            for (const name of ['uCuspDye0', 'uCuspDye1', 'uCuspDye2', 'uCuspDye3']) {
              if (u[name] !== undefined && u[name] !== null) gl.uniform1i(u[name], 0);
            }
          }
        };

        const bindEuclidChartUniforms = (u) => {
          if (!u) return;
          if (u.uEuclidChart !== undefined && u.uEuclidChart !== null) {
            gl.uniform1i(u.uEuclidChart, euclidChartId);
          }
          if (u.uRpx !== undefined && u.uRpx !== null) gl.uniform1f(u.uRpx, Ge ? Ge.Rpx : Rpx);
          if (u.uDpr !== undefined && u.uDpr !== null) gl.uniform1f(u.uDpr, curDpr);
          if (u.uCenter !== undefined && u.uCenter !== null) gl.uniform2f(u.uCenter, Ge ? Ge.cx : cx, Ge ? Ge.cy : cy);
          if (u.uEuclidParam !== undefined && u.uEuclidParam !== null && Ge) {
            if (euclidChartId === 1) gl.uniform4f(u.uEuclidParam, Ge.projR, 0, 0, 0);
            else if (euclidChartId === 2) gl.uniform4f(u.uEuclidParam, Ge.stereoR, 0, 0, 0);
            else if (euclidChartId === 3) gl.uniform4f(u.uEuclidParam, Ge.ringKappa, Ge.ringMid, 0, 0);
            else if (euclidChartId === 4) gl.uniform4f(u.uEuclidParam, Ge.lpScale, Ge.lpLogCenter, 0, 0);
            else gl.uniform4f(u.uEuclidParam, 0, 0, 0, 0);
          }
          if (u.uRiemannT !== undefined && u.uRiemannT !== null) {
            mat3Scratch.set((Ge && Ge.riemannView) || defaultRiemannView(subtypeE || 'wallpaper'));
            gl.uniformMatrix3fv(u.uRiemannT, false, mat3Scratch);
          }
          if (u.uRiemannTPrev !== undefined && u.uRiemannTPrev !== null) {
            const rvPrev = (shut && before && Array.isArray(before.riemannView) && before.riemannView.length === 9)
              ? before.riemannView
              : ((Ge && Ge.riemannView) || defaultRiemannView(subtypeE || 'wallpaper'));
            mat3Scratch.set(rvPrev);
            gl.uniformMatrix3fv(u.uRiemannTPrev, false, mat3Scratch);
          }
          if (u.uLpPanYPrev !== undefined && u.uLpPanYPrev !== null) {
            const lpCenterCur = Ge ? Ge.lpLogCenter : 0;
            const lpCenterPrev = (Ge && shut && before && Number.isFinite(before.lpPanY))
              ? Ge.lpLogR0 + clampLpPanY(before.lpPanY)
              : lpCenterCur;
            gl.uniform1f(u.uLpPanYPrev, lpCenterPrev);
          }
        };

        if (!flag('fluid.fastDisplay')) {
          ensureDisplayP();
          const bp = flag('fluid.bloom') ? ensureBloomPass() : null;
          const bloomActive = !!(bp && bp.beginScene(wPx, hPx));
          if (!bloomActive) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            if (curVpW !== wPx || curVpH !== hPx) {
              gl.viewport(0, 0, wPx, hPx);
              curVpW = wPx;
              curVpH = hPx;
            }
          } else {
            curVpW = 0;
            curVpH = 0;
          }
          if (kindNow === 'E' && (currentDomain.frieze || euclidChartId !== 0)) {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }
          gl.useProgram(displayP.prog);
          gl.uniform1i(displayP.u.uDye, shownDye().attach(0));
          setDomainModeUniforms(displayP.u);
          gl.uniform1i(displayP.u.uDyeRes, DYE_RES);
          gl.uniform1i(displayP.u.uChart, G.chartId);
          gl.uniform4f(displayP.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
          gl.uniform2f(displayP.u.uCenter, cx, cy);
          gl.uniform1f(displayP.u.uRpx, Rpx);
          gl.uniform1f(displayP.u.uDpr, curDpr);
          gl.uniform2f(displayP.u.uSize, W, H);
          gl.uniform2f(displayP.u.uInvPxScale, W / wPx, H / hPx);
          gl.uniform1f(displayP.u.uDark, dark ? 1.0 : 0.0);
          if (displayP.u.uFilter !== undefined && displayP.u.uFilter !== null) {
            gl.uniform1i(displayP.u.uFilter, useBilinear);
          }
          gl.uniform1i(displayP.u.uTaps, nTaps);
          gl.uniform1f(displayP.u.uOpen, shutOpen);
          gl.uniform1f(displayP.u.uTurn, turnVal);

          if (kindNow === 'E') {
            const Vi = (picToDom && picToDom.Vi) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
            bindEuclidChartUniforms(displayP.u);
            gl.uniform1f(displayP.u.uScaleE, scaleE);
            gl.uniform4f(displayP.u.uVi0, Vi[0], Vi[1], Vi[2], 0);
            gl.uniform4f(displayP.u.uVi1, Vi[3], Vi[4], Vi[5], 0);
            if (shut) {
              const Vp = before.Vi || Vi;
              gl.uniform4f(displayP.u.uVi0p, Vp[0], Vp[1], Vp[2], 0);
              gl.uniform4f(displayP.u.uVi1p, Vp[3], Vp[4], Vp[5], 0);
            }
          } else if (kindNow === 'S') {
            const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
            const V = (picToDom && picToDom.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
            const Vt = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];
            gl.uniform1i(displayP.u.uSphereChart, Gs.chartId);
            gl.uniform1f(displayP.u.uSphereScale, Gs.S);
            gl.uniform2f(displayP.u.uPeircePan, Gs.ox, Gs.oy);
            gl.uniformMatrix3fv(displayP.u.uPicToDom, false, toColMajor3(Vt, mat3Scratch));
            if (shut) {
              const B = before.view;
              gl.uniformMatrix3fv(displayP.u.uPicToDomPrev, false, toColMajor3([B[0], B[3], B[6], B[1], B[4], B[7], B[2], B[5], B[8]], mat3Scratch));
              const bp = before.peircePan || [Gs.ox, Gs.oy];
              let dux = bp[0] - Gs.ox, duy = bp[1] - Gs.oy;
              if (dux > PEIRCE_TILE) dux -= PEIRCE_PERIOD; else if (dux < -PEIRCE_TILE) dux += PEIRCE_PERIOD;
              if (duy > PEIRCE_TILE) duy -= PEIRCE_PERIOD; else if (duy < -PEIRCE_TILE) duy += PEIRCE_PERIOD;
              gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox + dux, Gs.oy + duy);
            } else {
              gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox, Gs.oy);
            }
          } else {
            const M = (picToDom && picToDom.M) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
            const wallCount = Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0);
            gl.uniformMatrix3fv(displayP.u.uPicToDom, false, toColMajor3(M, mat3Scratch));
            if (shut) gl.uniformMatrix3fv(displayP.u.uPicToDomPrev, false, toColMajor3(before.M, mat3Scratch));
            gl.uniform1i(displayP.u.uWallCount, wallCount);
            gl.uniform1i(displayP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
          }

          if (kindNow === 'H' && hasCusps && cuspCadenceR === 'zoom') {
            const M = (picToDom && picToDom.M) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
            updateCuspVisibility(currentDomain, G, cx, cy, Rpx, W, H, M);
          }
          const showCuspsFallback = hasCusps && cuspCadenceR !== 'off' && (cuspCadenceR !== 'zoom' || anyCuspZoomed());
          bindCuspDisplay(displayP.u, showCuspsFallback);

          gl.bindVertexArray(emptyVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          if (bloomActive) {
            bp.endAndComposite({ dark, wPx, hPx });
            curVpW = 0;
            curVpH = 0;
            lastSceneTex = bp.sceneTex();
          }
          gl.bindVertexArray(null);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, null);
          lastWrittenFbo = null;
          lastWrittenIsFloat = false;
          return true;
        }

        const COS_PI_12 = 0.9659258262890683;
        const setMeshUniforms = (u, meshMode, meshR, meshYMax) => {
          gl.uniform1i(u.uMeshMode, meshMode);
          gl.uniform2f(u.uCenter, cx, cy);
          gl.uniform2f(u.uSize, W, H);
          if (u.uMeshR !== undefined && u.uMeshR !== null) gl.uniform1f(u.uMeshR, meshR);
          if (u.uMeshYMax !== undefined && u.uMeshYMax !== null) gl.uniform1f(u.uMeshYMax, meshYMax);
        };

        let fidelityPpt = 1.0;
        let fidelityChildActive = false;
        let fidelityChildSpan = 0;
        let bloomActive = false;
        let bloomPassRef = null;

        if (kindNow === 'E') {
          const Vi = (picToDom && picToDom.Vi) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
          const lowTierE = useBilinear === 1 || readKnob('fluid.stepRate') === 2;
          const eMax = Math.max(
            Math.hypot(currentDomain.e1[0], currentDomain.e1[1]),
            Math.hypot(currentDomain.e2[0], currentDomain.e2[1])
          );
          const camX = Vi[2];
          const camY = Vi[5];
          const rotated = Math.abs(Vi[1]) > 0.05;
          const wantSpan = (rotated ? Math.hypot(W, H) * 1.06 : Math.max(W, H) * 1.12) / Math.max(1e-4, scaleE);
          let zoomChildOn = false;
          if (euclidChartId === 0 && !lowTierE && (zoom > 1.25 || (currentDomain.rosette && wantSpan < eMax * 0.92))) {
            const needChild = zoomGL || (wantSpan < eMax * 0.92);
            const zgReady = !!(zoomGL && zoomGL.pollReady());
            if (zooming && !zgReady) {
              // Hold cold zoom child FBO creation/reseeds steady during active pinch/wheel zoom.
              // If KHR_parallel_shader_compile is available, start compiling the 9 child shaders off the main thread.
              const ksc = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
              if (needChild && !zoomGL && ksc && ksc.COMPLETION_STATUS_KHR) {
                ensureZoomGL();
              }
              lastViewE = null;
              if (zoomGL && zoomGL.isActive()) {
                const rc = zoomGL.rect();
                const halfS = 0.5 * rc.span;
                zoomChildOn = rc.span > 0
                  && wantSpan <= rc.span * 0.98
                  && Math.abs(camX - (rc.originX + halfS)) + 0.5 * wantSpan <= halfS
                  && Math.abs(camY - (rc.originY + halfS)) + 0.5 * wantSpan <= halfS;
              }
            } else {
              lastViewE = { camX, camY, wantSpan, zoom };
              if (needChild) {
                const zg = ensureZoomGL();
                if (zg) {
                  zoomChildOn = zg.syncWindow(currentDomain, {
                    camX,
                    camY,
                    wantSpan,
                    zoom,
                    parentVelTex: velFbo.read,
                    parentDyeTex: shownDye(),
                    parentDyeRes: DYE_RES,
                    simTime,
                    dt: lastStepDt,
                  });
                  const tr = typeof zg.didTransition === 'function' ? zg.didTransition() : null;
                  if (tr) pendingTransitions.push(tr);
                  curVpW = 0;
                  curVpH = 0;
                }
              }
            }
          } else {
            lastViewE = null;
            if (zoomGL && zoomGL.isActive()) zoomGL.invalidate();
          }
          bloomPassRef = flag('fluid.bloom') ? ensureBloomPass() : null;
          bloomActive = !!(bloomPassRef && bloomPassRef.beginScene(wPx, hPx));
          if (!bloomActive) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            if (curVpW !== wPx || curVpH !== hPx) {
              gl.viewport(0, 0, wPx, hPx);
              curVpW = wPx;
              curVpH = hPx;
            }
            if (currentDomain.frieze || euclidChartId !== 0) {
              gl.clearColor(0, 0, 0, 0);
              gl.clear(gl.COLOR_BUFFER_BIT);
            }
          } else {
            curVpW = 0;
            curVpH = 0;
          }
          const invE = currentDomain.inv;
          const invPxX = W / wPx;
          const invPxY = H / hPx;
          const sx = invPxX / scaleE;
          const ox = -cx / scaleE;
          const sy = invPxY / scaleE;
          const oy = (cy - H) / scaleE;
          const ax = invE[0] * Vi[0] + invE[1] * Vi[3];
          const ay = invE[0] * Vi[1] + invE[1] * Vi[4];
          const at = invE[0] * Vi[2] + invE[1] * Vi[5];
          const bx = invE[2] * Vi[0] + invE[3] * Vi[3];
          const by = invE[2] * Vi[1] + invE[3] * Vi[4];
          const bt = invE[2] * Vi[2] + invE[3] * Vi[5];
          const skipSymFold = !!(flag('fluid.fusePasses') && !currentDomain.frieze);
          gl.useProgram(displayEP.prog);
          setMeshUniforms(displayEP.u, 0, 0, H);
          bindEuclidChartUniforms(displayEP.u);
          gl.uniform1i(displayEP.u.uDye, shownDye().attach(0));
          setDomainModeUniforms(displayEP.u, skipSymFold);
          gl.uniform1i(displayEP.u.uDyeRes, DYE_RES);
          gl.uniform2f(displayEP.u.uInvPxScale, invPxX, invPxY);
          gl.uniform1f(displayEP.u.uDark, dark ? 1.0 : 0.0);
          gl.uniform1i(displayEP.u.uFilter, shutFilter);
          if (displayEP.u.uSimTime !== undefined && displayEP.u.uSimTime !== null) gl.uniform1f(displayEP.u.uSimTime, simTime);
          gl.uniform1f(displayEP.u.uScaleE, scaleE);
          gl.uniform4f(displayEP.u.uVi0, Vi[0], Vi[1], Vi[2], 0);
          gl.uniform4f(displayEP.u.uVi1, Vi[3], Vi[4], Vi[5], 0);
          gl.uniform1i(displayEP.u.uTaps, nTaps);
          gl.uniform1f(displayEP.u.uOpen, shutOpen);
          gl.uniform1f(displayEP.u.uTurn, turnVal);
          if (displayEP.u.uScreenToUvX !== undefined && displayEP.u.uScreenToUvX !== null) {
            gl.uniform3f(displayEP.u.uScreenToUvX, ax * sx, ay * sy, ax * ox + ay * oy + at);
          }
          if (displayEP.u.uScreenToUvY !== undefined && displayEP.u.uScreenToUvY !== null) {
            gl.uniform3f(displayEP.u.uScreenToUvY, bx * sx, by * sy, bx * ox + by * oy + bt + (currentDomain.frieze ? 0.5 : 0.0));
          }
          if (shut) {
            const Vp = before.Vi || Vi;
            gl.uniform4f(displayEP.u.uVi0p, Vp[0], Vp[1], Vp[2], 0);
            gl.uniform4f(displayEP.u.uVi1p, Vp[3], Vp[4], Vp[5], 0);
            const axp = invE[0] * Vp[0] + invE[1] * Vp[3];
            const ayp = invE[0] * Vp[1] + invE[1] * Vp[4];
            const atp = invE[0] * Vp[2] + invE[1] * Vp[5];
            const bxp = invE[2] * Vp[0] + invE[3] * Vp[3];
            const byp = invE[2] * Vp[1] + invE[3] * Vp[4];
            const btp = invE[2] * Vp[2] + invE[3] * Vp[5];
            if (displayEP.u.uScreenToUvXp !== undefined && displayEP.u.uScreenToUvXp !== null) {
              gl.uniform3f(displayEP.u.uScreenToUvXp, axp * sx, ayp * sy, axp * ox + ayp * oy + atp);
            }
            if (displayEP.u.uScreenToUvYp !== undefined && displayEP.u.uScreenToUvYp !== null) {
              gl.uniform3f(displayEP.u.uScreenToUvYp, bxp * sx, byp * sy, bxp * ox + byp * oy + btp + (currentDomain.frieze ? 0.5 : 0.0));
            }
          }
          if (displayEP.u.uSkipSymFold !== undefined && displayEP.u.uSkipSymFold !== null) {
            gl.uniform1i(displayEP.u.uSkipSymFold, skipSymFold ? 1 : 0);
          }
          if (displayEP.u.uChildRect !== undefined && displayEP.u.uChildRect !== null) {
            if (zoomChildOn && zoomGL && zoomGL.isActive()) {
              const rc = zoomGL.rect();
              gl.uniform1i(displayEP.u.uChildDye, zoomGL.dyeTex().attach(1));
              gl.uniform4f(displayEP.u.uChildRect, rc.originX, rc.originY, rc.invSpan, zoomGL.blendWeight());
              gl.uniform1f(displayEP.u.uChildDyeRes, zoomGL.dyeRes);
            } else {
              gl.uniform1i(displayEP.u.uChildDye, 0);
              gl.uniform4f(displayEP.u.uChildRect, 0, 0, 0, 0);
              gl.uniform1f(displayEP.u.uChildDyeRes, 0);
            }
          }
          gl.bindVertexArray(emptyVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          const parentCssPptE = (eMax / Math.max(64, DYE_RES)) * scaleE;
          if (zoomChildOn && zoomGL && zoomGL.isActive() && zoomGL.blendWeight() > 0.15) {
            fidelityChildActive = true;
            fidelityChildSpan = zoomGL.rect().span;
            const childCssPptE = zoomGL.effectivePpt(scaleE, 1.0);
            fidelityPpt = parentCssPptE + (childCssPptE - parentCssPptE) * zoomGL.blendWeight();
          } else {
            fidelityPpt = parentCssPptE;
          }
        } else if (kindNow === 'S') {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          if (curVpW !== wPx || curVpH !== hPx) {
            gl.viewport(0, 0, wPx, hPx);
            curVpW = wPx;
            curVpH = hPx;
          }
          const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
          if (Gs.chartId === 0) {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }
          const V = (picToDom && picToDom.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
          mat3Scratch.set(V);
          const meshR = (Rpx + 3.0 / curDpr) / COS_PI_12;
          ensureDisplaySP();
          gl.useProgram(displaySP.prog);
          setMeshUniforms(displaySP.u, Gs.chartId === 0 ? 1 : 0, meshR, H);
          gl.uniform1i(displaySP.u.uDye, dyeFbo.read.attach(0));
          gl.uniform1i(displaySP.u.uDyeRes, DYE_RES);
          gl.uniform1i(displaySP.u.uSphereChart, Gs.chartId);
          gl.uniform1f(displaySP.u.uSphereScale, Gs.S);
          gl.uniform2f(displaySP.u.uPeircePan, Gs.ox, Gs.oy);
          gl.uniform1f(displaySP.u.uRpx, Rpx);
          gl.uniform1f(displaySP.u.uDpr, curDpr);
          gl.uniform2f(displaySP.u.uInvPxScale, W / wPx, H / hPx);
          gl.uniformMatrix3fv(displaySP.u.uPicToDom, false, mat3Scratch);
          gl.uniform1i(displaySP.u.uTaps, nTaps);
          gl.uniform1f(displaySP.u.uOpen, shutOpen);
          gl.uniform1f(displaySP.u.uTurn, turnVal);
          if (shut) {
            mat3Scratch.set(before.view);
            gl.uniformMatrix3fv(displaySP.u.uPicToDomPrev, false, mat3Scratch);
            const bp = before.peircePan || [Gs.ox, Gs.oy];
            let dux = bp[0] - Gs.ox, duy = bp[1] - Gs.oy;
            if (dux > PEIRCE_TILE) dux -= PEIRCE_PERIOD; else if (dux < -PEIRCE_TILE) dux += PEIRCE_PERIOD;
            if (duy > PEIRCE_TILE) duy -= PEIRCE_PERIOD; else if (duy < -PEIRCE_TILE) duy += PEIRCE_PERIOD;
            gl.uniform2f(displaySP.u.uPeircePanPrev, Gs.ox + dux, Gs.oy + duy);
          } else {
            gl.uniform2f(displaySP.u.uPeircePanPrev, Gs.ox, Gs.oy);
          }
          gl.uniform1f(displaySP.u.uDark, dark ? 1.0 : 0.0);
          gl.uniform1i(displaySP.u.uFilter, shutFilter);
          gl.bindVertexArray(emptyVao);
          gl.drawArrays(gl.TRIANGLES, 0, Gs.chartId === 0 ? 30 : 3);
        } else {
          const M = (picToDom && picToDom.M) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
          const wallCount = Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0);
          const lowTierH = useBilinear === 1 || readKnob('fluid.stepRate') === 2;
          const maxDH = Math.max(domHx, domHy);
          const parentCssPptH = (2 * maxDH / Math.max(64, DYE_RES)) * (G.chartId === 2 ? 2.0 : 1.0) * (G.chartId === 1 ? G.S : Rpx);
          const parentPhysPptH = parentCssPptH * curDpr;
          const wantHalfR = Math.max(0.015, Math.min(0.92, (0.27 * Math.hypot(W, H)) / Math.max(10, G.originScale)));
          let hypChildOn = false;
          if (!lowTierH && flag('fluid.hypZoom') && (zoom > 1.25 || maxDH >= 0.90 || parentPhysPptH > 1.8)) {
            const hzgReady = !!(hypZoomGL && hypZoomGL.pollReady());
            if (zooming && !hzgReady) {
              const ksc = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
              if (!hypZoomGL && ksc && ksc.COMPLETION_STATUS_KHR) {
                ensureHypZoomGL();
              }
              lastViewH = null;
              hypChildOn = !!(hypZoomGL && hypZoomGL.isActive());
            } else {
              lastViewH = { M, wantHalfR, zoom, parentPhysPpt: Math.max(parentPhysPptH, maxDH >= 0.90 ? 2.0 : 0) };
              const hzg = ensureHypZoomGL();
              if (hzg) {
                hypChildOn = hzg.syncWindow(currentDomain, {
                  M,
                  wantHalfR,
                  zoom,
                  parentPpt: lastViewH.parentPhysPpt,
                  parentVelTex: velFbo.read,
                  parentDyeTex: shownDye(),
                  parentDyeRes: DYE_RES,
                  simTime,
                  dt: lastStepDt,
                });
                curVpW = 0;
                curVpH = 0;
              }
            }
          } else {
            lastViewH = null;
            if (hypZoomGL && hypZoomGL.isActive()) hypZoomGL.invalidate();
          }
          const isUhp = G.chartId === 1;
          const meshMode = isUhp ? 2 : 1;
          const meshR = isUhp ? 0 : (Rpx + 3.0 / curDpr) / COS_PI_12;
          const meshYMax = isUhp ? Math.max(0, Math.min(H, G.y0 + 3.0 / curDpr)) : H;
          const drawVerts = isUhp ? 6 : 30;

          // Check whether hyperbolic screen->domain folding map is identical to previous frame
          const sameKey = !shut &&
            staticUvKey[0] === domainSeq &&
            staticUvKey[1] === wPx && staticUvKey[2] === hPx &&
            staticUvKey[3] === W && staticUvKey[4] === H &&
            staticUvKey[5] === G.chartId &&
            staticUvKey[6] === G.y0 && staticUvKey[7] === G.S &&
            staticUvKey[8] === G.cosA && staticUvKey[9] === G.sinA &&
            staticUvKey[10] === cx && staticUvKey[11] === cy && staticUvKey[12] === Rpx &&
            staticUvKey[13] === M[0] && staticUvKey[14] === M[1] && staticUvKey[15] === M[2] &&
            staticUvKey[16] === M[3] && staticUvKey[17] === M[4] && staticUvKey[18] === M[5] &&
            staticUvKey[19] === M[6] && staticUvKey[20] === M[7] && staticUvKey[21] === M[8];
          if (sameKey) {
            staticUvStreak++;
          } else {
            staticUvKey[0] = domainSeq;
            staticUvKey[1] = wPx; staticUvKey[2] = hPx;
            staticUvKey[3] = W; staticUvKey[4] = H;
            staticUvKey[5] = G.chartId;
            staticUvKey[6] = G.y0; staticUvKey[7] = G.S;
            staticUvKey[8] = G.cosA; staticUvKey[9] = G.sinA;
            staticUvKey[10] = cx; staticUvKey[11] = cy; staticUvKey[12] = Rpx;
            staticUvKey[13] = M[0]; staticUvKey[14] = M[1]; staticUvKey[15] = M[2];
            staticUvKey[16] = M[3]; staticUvKey[17] = M[4]; staticUvKey[18] = M[5];
            staticUvKey[19] = M[6]; staticUvKey[20] = M[7]; staticUvKey[21] = M[8];
            staticUvStreak = 0;
            staticUvValid = false;
          }

          if (hasCusps && (!sameKey || !cuspVisValid)) {
            updateCuspVisibility(currentDomain, G, cx, cy, Rpx, W, H, M);
          }
          const showCusps = hasCusps && cuspCadenceR !== 'off' && (cuspCadenceR !== 'zoom' || anyCuspZoomed());
          let anyCuspVis = false;
          if (showCusps) {
            if (!cuspVisValid) {
              anyCuspVis = true;
            } else {
              const nC = Math.min(4, cuspGL.count());
              for (let ci = 0; ci < nC; ci++) {
                if (cuspVisMaxS[ci] > 0.55) { anyCuspVis = true; break; }
              }
            }
          }
          const needCuspUv = showCusps && !!displayUvCuspFmt;
          const canCacheUv = !showCusps
            ? !!displayUvFmt
            : (needCuspUv || (!anyCuspVis && !!displayUvFmt));
          const activeUvFmt = needCuspUv ? displayUvCuspFmt : displayUvFmt;
          if (displayUvFbo && displayUvFbo.isCusp !== needCuspUv) staticUvValid = false;

          if (!shut && canCacheUv && (staticUvStreak >= 1 || bakedDomainSeq !== domainSeq) && !staticUvValid && (!isUhp || meshYMax > 0)) {
            if (!displayUvFbo || displayUvFbo.w !== wPx || displayUvFbo.h !== hPx || displayUvFbo.isCusp !== needCuspUv) {
              if (displayUvFbo) {
                gl.deleteFramebuffer(displayUvFbo.fbo);
                gl.deleteTexture(displayUvFbo.tex);
              }
              displayUvFbo = createFbo(wPx, hPx, activeUvFmt.internal, activeUvFmt.format, activeUvFmt.type, gl.NEAREST);
              displayUvFbo.isCusp = needCuspUv;
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, displayUvFbo.fbo);
            if (curVpW !== wPx || curVpH !== hPx) {
              gl.viewport(0, 0, wPx, hPx);
              curVpW = wPx;
              curVpH = hPx;
            }
            gl.useProgram(bakeDisplayUvP.prog);
            setMeshUniforms(bakeDisplayUvP.u, meshMode, meshR, meshYMax);
            gl.uniform1i(bakeDisplayUvP.u.uChart, G.chartId);
            gl.uniform4f(bakeDisplayUvP.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
            gl.uniform1f(bakeDisplayUvP.u.uRpx, Rpx);
            gl.uniform1f(bakeDisplayUvP.u.uDpr, curDpr);
            gl.uniform2f(bakeDisplayUvP.u.uInvPxScale, W / wPx, H / hPx);
            gl.uniformMatrix3fv(bakeDisplayUvP.u.uPicToDom, false, toColMajor3(M, mat3Scratch));
            gl.uniform1i(bakeDisplayUvP.u.uWallCount, wallCount);
            gl.uniform1i(bakeDisplayUvP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
            gl.uniform1f(bakeDisplayUvP.u.uInradiusCosh, inradiusCosh);
            gl.uniform2f(bakeDisplayUvP.u.uDomCenter, domCx, domCy);
            gl.uniform2f(bakeDisplayUvP.u.uDomHalf, domHx, domHy);
            if (needCuspUv && typeof cuspGL.bindBakeUniforms === 'function') {
              cuspGL.bindBakeUniforms(bakeDisplayUvP.u);
            } else if (bakeDisplayUvP.u.uCuspCount !== undefined && bakeDisplayUvP.u.uCuspCount !== null) {
              gl.uniform1i(bakeDisplayUvP.u.uCuspCount, 0);
            }
            gl.bindVertexArray(emptyVao);
            gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
            if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
            staticUvValid = true;
            bakedDomainSeq = domainSeq;
            // Pre-allocate full-size shutter FBOs while at rest so the very first fast swipe/turn
            // never stalls deleting and reallocating two full-resolution Retina textures mid-gesture.
            const shutScaleW = isPhone ? 0.67 : 1.0;
            ensureShutFbos(Math.max(64, Math.round(wPx * shutScaleW)), Math.max(64, Math.round(hPx * shutScaleW)));
          }

          bloomPassRef = flag('fluid.bloom') ? ensureBloomPass() : null;
          bloomActive = !!(bloomPassRef && bloomPassRef.beginScene(wPx, hPx));
          const mainOutFbo = bloomActive ? bloomPassRef.sceneFbo().fbo : null;
          if (!bloomActive) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            if (curVpW !== wPx || curVpH !== hPx) {
              gl.viewport(0, 0, wPx, hPx);
              curVpW = wPx;
              curVpH = hPx;
            }
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          } else {
            curVpW = 0;
            curVpH = 0;
          }

          if (!isUhp || meshYMax > 0) {
            if (!shut && canCacheUv && staticUvValid && displayUvFbo && displayUvFbo.isCusp === needCuspUv) {
              gl.useProgram(displayCachedHP.prog);
              setMeshUniforms(displayCachedHP.u, meshMode, meshR, meshYMax);
              gl.uniform1i(displayCachedHP.u.uDye, shownDye().attach(0));
              if (needCuspUv) {
                bindCuspDisplay(displayCachedHP.u);
              } else {
                if (displayCachedHP.u.uCuspCount !== undefined && displayCachedHP.u.uCuspCount !== null) {
                  gl.uniform1i(displayCachedHP.u.uCuspCount, 0);
                }
                for (const name of ['uCuspDye0', 'uCuspDye1', 'uCuspDye2', 'uCuspDye3']) {
                  if (displayCachedHP.u[name] !== undefined && displayCachedHP.u[name] !== null) {
                    gl.uniform1i(displayCachedHP.u[name], 0);
                  }
                }
              }
              bindHypChildDisplay(displayCachedHP.u, hypChildOn);
              gl.uniform1i(displayCachedHP.u.uDisplayUv, displayUvFbo.attach(5));
              gl.uniform1i(displayCachedHP.u.uChart, G.chartId);
              gl.uniform4f(displayCachedHP.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
              gl.uniform1f(displayCachedHP.u.uRpx, Rpx);
              gl.uniform1f(displayCachedHP.u.uDpr, curDpr);
              gl.uniform2f(displayCachedHP.u.uInvPxScale, W / wPx, H / hPx);
              gl.uniform1f(displayCachedHP.u.uDark, dark ? 1.0 : 0.0);
              gl.uniform1i(displayCachedHP.u.uDyeRes, DYE_RES);
              gl.uniform1i(displayCachedHP.u.uFilter, useBilinear);
              if (displayCachedHP.u.uSimTime !== undefined && displayCachedHP.u.uSimTime !== null) gl.uniform1f(displayCachedHP.u.uSimTime, simTime);
            } else {
              let flowX = null;
              let flowTravelPx = 0;
              if (shut && useFastShutter && before && before.M && M) {
                const Sstep = invO21Mul(M, before.M);
                flowX = genLog(so21StepToPSU(Sstep), 1.0);
                flowTravelPx = G.chartId === 1
                  ? uhpFlowTravelPx(G, W, H, flowX, shutOpen)
                  : psuMaxTravel(flowX, shutOpen) * Rpx;
              }
              const lowBlur = isPhone || readKnob('fluid.displayFilter') === 'bilinear' || readKnob('fluid.stepRate') === 2;
              // Allocate shutter FBOs at full device baseline (baseShutScale) once at rest and scale the active
              // viewport + uSrcScale during movingTouch (0.75x on tablet, 0.67x on phone) for zero FBO reallocation
              // and smooth restoration at rest without any pixel-intensity discontinuity.
              const baseW = Math.max(64, Math.round(wPx * baseShutScale));
              const baseH = Math.max(64, Math.round(hPx * baseShutScale));
              const shutW = Math.max(64, Math.min(baseW, Math.round(wPx * curShutScale)));
              const shutH = Math.max(64, Math.min(baseH, Math.round(hPx * curShutScale)));
              const canFlowBlur = !!(
                shut && useFastShutter && flowX && flowTravelPx >= 0.35
                && ensureFlowFluidHP() && ensureShutFbos(baseW, baseH)
              );
              if (canFlowBlur) {
                // 1. Render ONE sharp frame (single fold/px) with opaque disc interior into shutSharpFbo.
                gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
                if (curVpW !== shutW || curVpH !== shutH) {
                  gl.viewport(0, 0, shutW, shutH);
                  curVpW = shutW;
                  curVpH = shutH;
                }
                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT);
                const dispH = displayHFastP;
                gl.useProgram(dispH.prog);
                setMeshUniforms(dispH.u, meshMode, meshR, meshYMax);
                gl.uniform1i(dispH.u.uDye, shownDye().attach(0));
                gl.uniform1i(dispH.u.uChart, G.chartId);
                gl.uniform4f(dispH.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
                gl.uniform1f(dispH.u.uRpx, Rpx);
                gl.uniform1f(dispH.u.uDpr, curDpr * (shutW / Math.max(1, wPx)));
                gl.uniform2f(dispH.u.uInvPxScale, W / shutW, H / shutH);
                gl.uniformMatrix3fv(dispH.u.uPicToDom, false, toColMajor3(M, mat3Scratch));
                gl.uniform1i(dispH.u.uTaps, 0);
                gl.uniform1f(dispH.u.uOpen, 0.0);
                gl.uniform1f(dispH.u.uTurn, 0.0);
                gl.uniform1f(dispH.u.uDark, dark ? 1.0 : 0.0);
                gl.uniform1i(dispH.u.uWallCount, wallCount);
                gl.uniform1i(dispH.u.uMaxFoldSteps, MAX_FOLD_STEPS);
                gl.uniform1f(dispH.u.uInradiusCosh, inradiusCosh);
                gl.uniform2f(dispH.u.uDomCenter, domCx, domCy);
                gl.uniform2f(dispH.u.uDomHalf, domHx, domHy);
                gl.uniform1i(dispH.u.uDyeRes, DYE_RES);
                gl.uniform1i(dispH.u.uFilter, shutFilter);
                if (dispH.u.uOpaqueRim !== undefined && dispH.u.uOpaqueRim !== null) gl.uniform1f(dispH.u.uOpaqueRim, 1.0);
                if (dispH.u.uFlowGen !== undefined && dispH.u.uFlowGen !== null) gl.uniform4f(dispH.u.uFlowGen, 0, 0, 0, 0);
                if (dispH.u.uSimTime !== undefined && dispH.u.uSimTime !== null) gl.uniform1f(dispH.u.uSimTime, simTime);
                bindCuspDisplay(dispH.u, showCusps);
                bindHypChildDisplay(dispH.u, hypChildOn);
                gl.bindVertexArray(emptyVao);
                gl.drawArrays(gl.TRIANGLES, 0, drawVerts);

                // 2. Coprime 2-pass exact Lie-group tent blur (PSU(1,1) Disc/Klein, PSL(2,R) UHP).
                const tentT = shutOpen > 1.25 ? 0.5 * shutOpen : shutOpen;
                const tentTravel = flowTravelPx * (tentT / Math.max(1e-6, shutOpen));
                let n1 = 5;
                if (tentTravel >= 60) n1 = lowBlur ? 13 : 20;
                else if (tentTravel >= 18) n1 = lowBlur ? 7 : 11;
                else if (tentTravel >= 11) n1 = lowBlur ? 5 : 9;
                else if (tentTravel >= 4) n1 = lowBlur ? 5 : 7;
                const n2 = n1 + 1;
                lastFlowTaps = { n1, n2, total: n1 + n2, tentTravel };
                const fp = flowFluidHP;
                const fu = fp.u;
                const isUhpF = G.chartId === 1;
                const srcScaleX = shutW / baseW;
                const srcScaleY = shutH / baseH;
                gl.useProgram(fp.prog);
                gl.uniform1i(fu.uChart, G.chartId);
                gl.uniform4f(fu.uRect, cx, H - cy, Rpx, 0);
                gl.uniform4f(fu.uUhp, H - G.y0, G.S, G.cosA, G.sinA);
                gl.uniform2f(fu.uCssSize, W, H);
                gl.uniform2f(fu.uDstInv, 1 / shutW, 1 / shutH);
                if (fu.uSrcScale !== undefined && fu.uSrcScale !== null) gl.uniform2f(fu.uSrcScale, srcScaleX, srcScaleY);
                gl.uniform1f(fu.uDpr, curDpr);
                gl.uniform1f(fu.uSrcFlipY, 0.0);

                // Pass 1: [-0.5*T, +0.5*T] -> shutTmpFbo (at shutW x shutH)
                gl.bindFramebuffer(gl.FRAMEBUFFER, shutTmpFbo.fbo);
                gl.uniform1i(fu.uSrc, shutSharpFbo.attach(0));
                gl.uniform1f(fu.uSrcLinear, 0.0);
                gl.uniform1f(fu.uDstLinear, shutTmpSrgb ? 1.0 : 0.0);
                gl.uniform1f(fu.uApplyRim, 0.0);
                gl.uniform1i(fu.uTaps, n1);
                fillFlowTapMatsH(flowX, -0.5 * tentT, 0.5 * tentT, n1, isUhpF, G.cosA, G.sinA);
                gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
                gl.drawArrays(gl.TRIANGLES, 0, 3);

                // Pass 2: [0, T] -> mainOutFbo (bloom scene FBO or screen null, full wPx x hPx)
                gl.bindFramebuffer(gl.FRAMEBUFFER, mainOutFbo);
                if (curVpW !== wPx || curVpH !== hPx) {
                  gl.viewport(0, 0, wPx, hPx);
                  curVpW = wPx;
                  curVpH = hPx;
                }
                gl.uniform2f(fu.uDstInv, 1 / wPx, 1 / hPx);
                gl.uniform1i(fu.uSrc, shutTmpFbo.attach(0));
                gl.uniform1f(fu.uSrcLinear, shutTmpSrgb ? 1.0 : 0.0);
                gl.uniform1f(fu.uDstLinear, 0.0);
                gl.uniform1f(fu.uApplyRim, 1.0);
                gl.uniform1i(fu.uTaps, n2);
                fillFlowTapMatsH(flowX, 0, tentT, n2, isUhpF, G.cosA, G.sinA);
                gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
                gl.drawArrays(gl.TRIANGLES, 0, 3);
                if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 2);
              } else {
                const dispH = useFastShutter ? displayHFastP : ensureDisplayHP();
                gl.useProgram(dispH.prog);
                setMeshUniforms(dispH.u, meshMode, meshR, meshYMax);
                gl.uniform1i(dispH.u.uDye, shownDye().attach(0));
                gl.uniform1i(dispH.u.uChart, G.chartId);
                gl.uniform4f(dispH.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
                gl.uniform1f(dispH.u.uRpx, Rpx);
                gl.uniform1f(dispH.u.uDpr, curDpr);
                gl.uniform2f(dispH.u.uInvPxScale, W / wPx, H / hPx);
                gl.uniformMatrix3fv(dispH.u.uPicToDom, false, toColMajor3(M, mat3Scratch));
                gl.uniform1i(dispH.u.uTaps, nTaps);
                gl.uniform1f(dispH.u.uOpen, shutOpen);
                gl.uniform1f(dispH.u.uTurn, turnVal);
                if (shut) gl.uniformMatrix3fv(dispH.u.uPicToDomPrev, false, toColMajor3(before.M, mat3Scratch));
                gl.uniform1f(dispH.u.uDark, dark ? 1.0 : 0.0);
                gl.uniform1i(dispH.u.uWallCount, wallCount);
                gl.uniform1i(dispH.u.uMaxFoldSteps, MAX_FOLD_STEPS);
                gl.uniform1f(dispH.u.uInradiusCosh, inradiusCosh);
                gl.uniform2f(dispH.u.uDomCenter, domCx, domCy);
                gl.uniform2f(dispH.u.uDomHalf, domHx, domHy);
                gl.uniform1i(dispH.u.uDyeRes, DYE_RES);
                gl.uniform1i(dispH.u.uFilter, shutFilter);
                if (dispH.u.uOpaqueRim !== undefined && dispH.u.uOpaqueRim !== null) gl.uniform1f(dispH.u.uOpaqueRim, 0.0);
                if (dispH.u.uFlowGen !== undefined && dispH.u.uFlowGen !== null) {
                  if (flowX) {
                    const fd = flowX.br * flowX.br + flowX.bi * flowX.bi - flowX.k * flowX.k;
                    gl.uniform4f(dispH.u.uFlowGen, flowX.k || 0, flowX.br || 0, flowX.bi || 0, fd);
                  } else {
                    gl.uniform4f(dispH.u.uFlowGen, 0, 0, 0, 0);
                  }
                }
                if (dispH.u.uSimTime !== undefined && dispH.u.uSimTime !== null) gl.uniform1f(dispH.u.uSimTime, simTime);
                bindCuspDisplay(dispH.u, showCusps);
                bindHypChildDisplay(dispH.u, hypChildOn);
                gl.bindVertexArray(emptyVao);
                gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
              }
            }
            if (!shut && canCacheUv && staticUvValid && displayUvFbo && displayUvFbo.isCusp === needCuspUv) {
              gl.bindVertexArray(emptyVao);
              gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
            }
          }
          if (hypChildOn && hypZoomGL && hypZoomGL.isActive() && hypZoomGL.blendWeight() > 0.15) {
            fidelityChildActive = true;
            fidelityChildSpan = 2 * hypZoomGL.halfR();
            const childCssPptH = hypZoomGL.effectivePpt(G.chartId === 1 ? 2 * G.S : Rpx, 1.0);
            fidelityPpt = parentCssPptH + (childCssPptH - parentCssPptH) * hypZoomGL.blendWeight();
          } else {
            fidelityPpt = parentCssPptH;
          }
        }

        if (bloomActive && bloomPassRef) {
          bloomPassRef.endAndComposite({ dark, wPx, hPx });
          curVpW = 0;
          curVpH = 0;
          lastSceneTex = bloomPassRef.sceneTex();
        }
        lastFidelityMetrics = {
          ppt: fidelityPpt,
          simRes: SIM_RES,
          dyeRes: DYE_RES,
          childActive: fidelityChildActive,
          childSpan: fidelityChildSpan,
          wPx,
          hPx,
          source: kindNow === 'H' ? 'fluid-h' : 'fluid-e',
        };

        gl.bindVertexArray(null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, null);
        lastWrittenFbo = null;
        lastWrittenIsFloat = false;
        return true;
      } finally {
        if (perfHooks) perfHooks.endSpan(spanRender, finishFluidGl);
      }
    },

    redraw() {
      if (active && ready && !lost && lastRenderArgs) {
        return api.render(lastRenderArgs);
      }
      return false;
    },

    isAwake: () => splatQueue.length > 0 || (simTime < awakeUntilSim && energy > 0.015),

    invalidateSize() {
      lastCanvasW = 0;
      lastCanvasH = 0;
    },

    getFidelityMetrics: () => lastFidelityMetrics,
    getSceneTex: () => lastSceneTex,
    getGlContext: () => (ready && !lost && gl ? { gl, emptyVao } : null),
    consumeTransitions: () => (pendingTransitions.length ? pendingTransitions.splice(0, pendingTransitions.length) : []),

    stats: () => makeStats({
      ready,
      active,
      lost,
      awake: api.isAwake(),
      format: currentDomain && currentDomain.kind === 'S' && sphereGL ? sphereGL.format : simFormatName,
      frames: renderCount,           // (pictures drawn, and how many of them with the shutter open)
      shutFrames: shutCount,
      shut: lastShut ? { ...lastShut } : null,
      shutScale: curShutScale,
      cuspCadence: lastCuspCadence,
      movingTouch: activeMovingTouch,
      flowTaps: lastFlowTaps ? { ...lastFlowTaps } : null,
      sparks: { on: sparkOk, alive: sparkCount(), born: sparkBorn, lit: sparkLit },
      specks: { on: sparkOk && speckN > 0 && !(currentDomain && currentDomain.kind === 'S'), n: speckWant },
    }),
  };

  return api;
}
