// fluid-cusp-gl.js — high-resolution conformal (x, y) velocity + logarithmic (x, s = ln y) dye
// WebGL2 fluid solver for hyperbolic cusps and ideal corners, coupled seamlessly to the main
// Poincaré-disc Dirichlet solver in fluid-gl.js.

import { apply, mdot, toDisc, mul } from './hyp.js';
import { tangentBasis } from './fluid-domain.js';

export const MAX_CUSP_PATCHES = 4;
export const MAX_CUSP_SPLATS = 4;

// Velocity lives on an isotropic conformal cylinder (x in [0,1) periodic, y in [Y_MIN, Y_MAX],
// metric ds^2 = (dx^2 + dy^2) / y^2 so lambda = 1/y and Delta_H p = y^2 Delta_{xy} p).
// Dye lives on (x in [0,1) periodic, s = ln y in [S_MIN, S_MAX]), giving uniform hyperbolic
// resolution from outside the length-1 horocycle all the way deep into the cusp tip.
export const CUSP_Y_MIN = 0.80;
export const CUSP_Y_MAX = 4.80;
export const CUSP_Y_COUPLE_HI = 1.75;
export const CUSP_S_MIN = Math.log(CUSP_Y_MIN); // -0.22314...
export const CUSP_S_MAX = 6.60;                 // y = e^6.60 ~= 735
export const CUSP_S_COUPLE_HI = 0.56;           // y ~= 1.75 (display blends over s in [0.60, 0.95])

const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const WALL_UBO_GLSL = `
layout(std140) uniform WallBlock {
  vec4 uWallW[48];
  vec4 uWallInv0[48];
  vec4 uWallInv1[48];
  vec4 uWallInv2[48];
};`;

const CUSP_HYP_GLSL = `
vec3 fromCuspXY(float x, float y) {
  float inv2y = 0.5 / max(1e-5, y);
  float x2 = x * x;
  float y2 = y * y;
  return vec3(2.0 * x * inv2y, (1.0 - x2 - y2) * inv2y, (1.0 + x2 + y2) * inv2y);
}
vec3 cuspEx(float x) {
  return vec3(1.0, -x, x);
}
vec3 cuspEy(float x, float y) {
  float inv2y = 0.5 / max(1e-5, y);
  float x2 = x * x;
  float y2 = y * y;
  return vec3(-2.0 * x * inv2y, (-1.0 + x2 - y2) * inv2y, (-1.0 - x2 + y2) * inv2y);
}
vec2 toDisc(vec3 p) {
  return p.xy / max(1.0, 1.0 + p.z);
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
vec2 zToUv(vec2 z, vec2 domCenter, vec2 domHalf) {
  return clamp((z - domCenter) / (2.0 * domHalf) + 0.5, 0.001, 0.999);
}`;

const SAMPLE_CRISP_RECT_GLSL = `
vec4 sampleDyeCrispRect(sampler2D tex, vec2 uv, vec2 res, int wrapX) {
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
  vec2 eps = 0.5 / res;
  vec2 t0 = vec2(wrapX != 0 ? fract(tc0.x) : clamp(tc0.x, eps.x, 1.0 - eps.x), clamp(tc12.y, eps.y, 1.0 - eps.y));
  vec2 t1 = vec2(wrapX != 0 ? fract(tc12.x) : clamp(tc12.x, eps.x, 1.0 - eps.x), clamp(tc0.y, eps.y, 1.0 - eps.y));
  vec2 t2 = vec2(wrapX != 0 ? fract(tc12.x) : clamp(tc12.x, eps.x, 1.0 - eps.x), clamp(tc12.y, eps.y, 1.0 - eps.y));
  vec2 t3 = vec2(wrapX != 0 ? fract(tc12.x) : clamp(tc12.x, eps.x, 1.0 - eps.x), clamp(tc3.y, eps.y, 1.0 - eps.y));
  vec2 t4 = vec2(wrapX != 0 ? fract(tc3.x) : clamp(tc3.x, eps.x, 1.0 - eps.x), clamp(tc12.y, eps.y, 1.0 - eps.y));
  float s0 = w0.x * w12.y;
  float s1 = w12.x * w0.y;
  float s2 = w12.x * w12.y;
  float s3 = w12.x * w3.y;
  float s4 = w3.x * w12.y;
  vec4 acc = s0 * textureLod(tex, t0, 0.0)
           + s1 * textureLod(tex, t1, 0.0)
           + s2 * textureLod(tex, t2, 0.0)
           + s3 * textureLod(tex, t3, 0.0)
           + s4 * textureLod(tex, t4, 0.0);
  return clamp(acc / max(1e-5, s0 + s1 + s2 + s3 + s4), vec4(0.0), vec4(1.0));
}`;

const CUSP_BAKE_COUPLE_FS = `#version 300 es
precision highp float;
precision highp int;
` + WALL_UBO_GLSL + `
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform mat3 uCuspF;
uniform vec2 uSize;
uniform vec2 uRange;
uniform int uIsVel;
out vec4 o;
` + CUSP_HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float x = uv.x;
  float y;
  if (uIsVel != 0) {
    y = mix(uRange.x, uRange.y, uv.y);
    if (y > 1.25) { o = vec4(0.0); return; }
  } else {
    float s = mix(uRange.x, uRange.y, uv.y);
    if (s > 0.20) { o = vec4(0.0); return; }
    y = exp(s);
  }
  vec3 pLoc = fromCuspXY(x, y);
  vec3 q = uCuspF * pLoc;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  mat3 Mfold = mat3(1.0);
  for (int step = 0; step < 48; step++) {
    if (step >= uMaxFoldSteps) break;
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
    mat3 Ginv = mat3(uWallInv0[best].xyz, uWallInv1[best].xyz, uWallInv2[best].xyz);
    q = Ginv * q;
    q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
    Mfold = Ginv * Mfold;
  }
  vec2 zIn = toDisc(q);
  vec2 uvIn = zToUv(zIn, uDomCenter, uDomHalf);
  if (uIsVel == 0) {
    o = vec4(uvIn, 0.0, 0.0);
    return;
  }
  mat3 T = Mfold * uCuspF;
  vec3 wx = T * cuspEx(x);
  vec3 wy = T * cuspEy(x, y);
  vec3 e1 = e1Vec(zIn);
  vec3 e2 = e2Vec(zIn);
  float c0 = mdot(wx, e1);
  float s0 = mdot(wx, e2);
  float clen = length(vec2(c0, s0));
  vec2 cs = clen > 1e-6 ? vec2(c0, s0) / clen : vec2(1.0, 0.0);
  vec3 ortho = -cs.y * e1 + cs.x * e2;
  float sigma = mdot(wy, ortho) >= 0.0 ? 1.0 : -1.0;
  o = vec4(sigma * uvIn.x, uvIn.y, cs.x, cs.y);
}`;

const CUSP_COUPLE_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uCuspVel;
uniform sampler2D uMainVel;
uniform sampler2D uCoupleLut;
uniform vec2 uSize;
uniform vec2 uYRange;
uniform float uCoupleHi;
uniform int uIdeal;
out vec4 o;
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 cur = texelFetch(uCuspVel, ij, 0).xy;
  float v = gl_FragCoord.y / uSize.y;
  float y = mix(uYRange.x, uYRange.y, v);
  if (y >= uCoupleHi) {
    o = vec4(cur, 0.0, 1.0);
    return;
  }
  float w = 1.0 - smoothstep(uYRange.x, uCoupleHi, y);
  vec4 f = texelFetch(uCoupleLut, ij, 0);
  float sigma = f.x < 0.0 ? -1.0 : 1.0;
  vec2 uvIn = vec2(abs(f.x), f.y);
  vec2 u = texture(uMainVel, uvIn).xy;
  vec2 vDom = vec2(f.z * u.x + f.w * u.y, sigma * (-f.w * u.x + f.z * u.y));
  vec2 outV = mix(cur, vDom, w);
  float sp = length(outV);
  if (!(sp >= 0.0)) outV = vec2(0.0);
  else if (sp > 28.0) outV *= 28.0 / sp;
  o = vec4(outV, 0.0, 1.0);
}`;

const CUSP_COUPLE_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uCuspDye;
uniform sampler2D uMainDye;
uniform sampler2D uCoupleLut;
uniform vec2 uSize;
uniform vec2 uSRange;
uniform float uCoupleHi;
uniform float uMainDyeRes;
out vec4 o;
` + SAMPLE_CRISP_RECT_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 cur = texelFetch(uCuspDye, ij, 0);
  float v = gl_FragCoord.y / uSize.y;
  float s = mix(uSRange.x, uSRange.y, v);
  if (s >= uCoupleHi) {
    o = cur;
    return;
  }
  float w = 1.0 - smoothstep(uSRange.x, uCoupleHi, s);
  vec2 uvIn = texelFetch(uCoupleLut, ij, 0).xy;
  vec4 domCol = sampleDyeCrispRect(uMainDye, uvIn, vec2(uMainDyeRes), 0);
  o = clamp(mix(cur, domCol, w), vec4(0.0), vec4(1.0));
}`;

const CUSP_SHIFT_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform vec2 uSize;
uniform float uShiftX;
uniform int uIsVel;
out vec4 o;
` + SAMPLE_CRISP_RECT_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 uvSrc = vec2(fract(uv.x + uShiftX), uv.y);
  if (uIsVel != 0) {
    o = vec4(texture(uSrc, uvSrc).xy, 0.0, 1.0);
  } else {
    o = sampleDyeCrispRect(uSrc, uvSrc, uSize, 1);
  }
}`;

const CUSP_SPLAT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTarget;
uniform vec2 uSize;
uniform vec2 uYRange;
uniform int uIdeal;
uniform int uSplatCount;
uniform vec4 uSplatXYV[4]; // (xs, ys, vx, vy)
uniform float uSplatRadius;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float x = uv.x;
  float y = mix(uYRange.x, uYRange.y, uv.y);
  vec2 vel = texture(uTarget, uv).xy;
  float texSize = 1.0 / (uSize.x * max(0.25, y));
  float rEff = max(uSplatRadius, 1.15 * texSize);
  float r2Inv = 1.0 / max(1e-6, rEff * rEff);
  for (int i = 0; i < 4; i++) {
    if (i >= uSplatCount) break;
    vec4 sp = uSplatXYV[i];
    float xs = sp.x;
    float ys = sp.y;
    vec2 vs = sp.zw;
    float invY = 1.0 / max(1e-5, y * ys);
    float dy2 = (y - ys) * (y - ys);
    float dx0 = fract(x - xs + 0.5) - 0.5;
    float wSum = 0.0;
    for (int m = -2; m <= 2; m++) {
      float dx = dx0 + float(m);
      float d2 = (dx * dx + dy2) * invY;
      wSum += exp(-d2 * r2Inv);
    }
    vel += wSum * vs;
    if (uIdeal != 0) {
      float dxm0 = fract(x - (1.0 - xs) + 0.5) - 0.5;
      float wMir = 0.0;
      for (int m = -2; m <= 2; m++) {
        float dx = dxm0 + float(m);
        float d2 = (dx * dx + dy2) * invY;
        wMir += exp(-d2 * r2Inv);
      }
      vel += wMir * vec2(-vs.x, vs.y);
    }
  }
  float spLen = length(vel);
  if (!(spLen >= 0.0)) vel = vec2(0.0);
  else if (spLen > 28.0) vel *= 28.0 / spLen;
  o = vec4(vel, 0.0, 1.0);
}`;

const CUSP_SPLAT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTarget;
uniform vec2 uSize;
uniform vec2 uSRange;
uniform int uIdeal;
uniform int uSplatCount;
uniform vec2 uSplatXS[4]; // (xs, ss)
uniform vec3 uSplatColor;
uniform float uSplatRadius;
uniform float uSplatHard;
uniform float uDeepWell;
out vec4 o;
float splatW(float x) {
  return uSplatHard > 0.5 ? 1.0 - smoothstep(0.42, 1.0, x) : exp(-x);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float x = uv.x;
  float s = mix(uSRange.x, uSRange.y, uv.y);
  vec4 cur = texture(uTarget, uv);
  float texSize = (uSRange.y - uSRange.x) / uSize.y;
  float rEff = max(uSplatRadius, 0.85 * texSize);
  float r2Inv = 1.0 / max(1e-6, rEff * rEff);
  float wSum = 0.0;
  for (int i = 0; i < 4; i++) {
    if (i >= uSplatCount) break;
    float xs = uSplatXS[i].x;
    float ss = uSplatXS[i].y;
    float ds = s - ss;
    float dsEff = uDeepWell > 1.5 ? min(0.0, ds) : ds;
    float dyTerm = 2.0 * max(0.0, cosh(dsEff) - 1.0);
    if (uDeepWell > 0.5) {
      // Exact parabolically invariant horocyclic disc for deep cusp wells (zero sawtooth!
      // Topmost deep well uDeepWell > 1.5 fills all the way to s -> +infinity cleanly.)
      wSum += splatW(dyTerm * r2Inv);
    } else {
      float eSum = exp(-(s + ss));
      float dx0 = fract(x - xs + 0.5) - 0.5;
      for (int m = -2; m <= 2; m++) {
        float dx = dx0 + float(m);
        float d2 = dx * dx * eSum + dyTerm;
        wSum += splatW(d2 * r2Inv);
      }
      if (uIdeal != 0) {
        float dxm0 = fract(x - (1.0 - xs) + 0.5) - 0.5;
        for (int m = -2; m <= 2; m++) {
          float dx = dxm0 + float(m);
          float d2 = dx * dx * eSum + dyTerm;
          wSum += splatW(d2 * r2Inv);
        }
      }
    }
  }
  wSum = min(1.2, wSum);
  float rate = uDeepWell > 0.5 ? mix(0.055, 0.14, smoothstep(1.4, 2.2, s)) : (uSplatHard > 0.5 ? 0.14 : 1.5);
  float alpha = clamp(1.0 - exp(-wSum * rate), 0.0, 1.0);
  vec3 srcRgb = clamp(uSplatColor, 0.0, 1.0) * alpha;
  vec3 nextRgb = srcRgb + cur.rgb * (1.0 - alpha);
  float nextA = alpha + cur.a * (1.0 - alpha);
  o = vec4(clamp(nextRgb, 0.0, 1.0), clamp(nextA, 0.0, 1.0));
}`;

const CUSP_SYNC_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uSize;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 v0 = texture(uVelocity, uv).xy;
  vec2 vM = texture(uVelocity, vec2(fract(1.0 - uv.x), uv.y)).xy;
  vec2 outV = 0.5 * (v0 + vec2(-vM.x, vM.y));
  o = vec4(outV, 0.0, 1.0);
}`;

const CUSP_SYNC_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uDye;
uniform vec2 uSize;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  if (uv.x <= 0.5) {
    o = texelFetch(uDye, ivec2(gl_FragCoord.xy), 0);
  } else {
    o = texture(uDye, vec2(fract(1.0 - uv.x), uv.y));
  }
}`;

const CUSP_CURL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uSize;
uniform vec2 uYRange;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 h = 1.0 / uSize;
  float yC = mix(uYRange.x, uYRange.y, uv.y);
  float yB = mix(uYRange.x, uYRange.y, clamp(uv.y - h.y, 0.5 * h.y, 1.0 - 0.5 * h.y));
  float yT = mix(uYRange.x, uYRange.y, clamp(uv.y + h.y, 0.5 * h.y, 1.0 - 0.5 * h.y));
  vec2 vL = texture(uVelocity, uv - vec2(h.x, 0.0)).xy;
  vec2 vR = texture(uVelocity, uv + vec2(h.x, 0.0)).xy;
  vec2 vB = texture(uVelocity, uv - vec2(0.0, h.y)).xy;
  vec2 vT = texture(uVelocity, uv + vec2(0.0, h.y)).xy;
  // Fedkiw-Stam-Jensen vorticity confinement h_phys * omega_phys on conformal metric lambda = 1/y:
  // stays O(1) across all heights y (matching fluid-gl.js CURL_FS scale at origin) without blowing up with y.
  float curl = 0.25 * ((vR.y - vL.y) - yC * (vT.x / yT - vB.x / yB));
  o = vec4(curl, 0.0, 0.0, 1.0);
}`;

const CUSP_VORTICITY_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform vec2 uSize;
uniform float uCurlStrength;
uniform float uDt;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 h = 1.0 / uSize;
  float cC = texture(uCurl, uv).x;
  float cL = abs(texture(uCurl, uv - vec2(h.x, 0.0)).x);
  float cR = abs(texture(uCurl, uv + vec2(h.x, 0.0)).x);
  float cB = abs(texture(uCurl, uv - vec2(0.0, h.y)).x);
  float cT = abs(texture(uCurl, uv + vec2(0.0, h.y)).x);
  vec2 grad = 0.5 * vec2(cR - cL, cT - cB);
  vec2 force = vec2(grad.y, -grad.x);
  float len = length(force);
  force = len > 1e-6 ? force / len : vec2(0.0);
  force *= uCurlStrength * cC * uDt;
  vec2 vel = texture(uVelocity, uv).xy + force;
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const CUSP_DIV_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uSize;
uniform vec2 uYRange;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 h = 1.0 / uSize;
  float yC = mix(uYRange.x, uYRange.y, uv.y);
  float yB = mix(uYRange.x, uYRange.y, clamp(uv.y - h.y, 0.5 * h.y, 1.0 - 0.5 * h.y));
  float yT = mix(uYRange.x, uYRange.y, clamp(uv.y + h.y, 0.5 * h.y, 1.0 - 0.5 * h.y));
  vec2 vL = texture(uVelocity, uv - vec2(h.x, 0.0)).xy;
  vec2 vR = texture(uVelocity, uv + vec2(h.x, 0.0)).xy;
  vec2 vB = texture(uVelocity, uv - vec2(0.0, h.y)).xy;
  vec2 vT = texture(uVelocity, uv + vec2(0.0, h.y)).xy;
  // Conformal divergence weighted by lambda = 1/y: matches isotropic Laplacian Delta_{xy} p
  float div = 0.5 * ((vR.x - vL.x) / yC + (vT.y / yT - vB.y / yB));
  o = vec4(div, 0.0, 0.0, 1.0);
}`;

const CUSP_PRESSURE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uSize;
uniform float uWarmScale;
out vec4 o;
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  int ny = int(uSize.y);
  if (ij.y == 0) {
    // Open Dirichlet bottom coupled to Poincaré body
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 h = 1.0 / uSize;
  float pC = uWarmScale * texelFetch(uPressure, ij, 0).x;
  float pL = uWarmScale * texture(uPressure, uv - vec2(h.x, 0.0)).x;
  float pR = uWarmScale * texture(uPressure, uv + vec2(h.x, 0.0)).x;
  float pB = uWarmScale * texture(uPressure, uv - vec2(0.0, h.y)).x;
  float pT = ij.y >= ny - 1 ? pC : uWarmScale * texture(uPressure, uv + vec2(0.0, h.y)).x;
  float div = texelFetch(uDivergence, ij, 0).x;
  float pJac = 0.25 * (pL + pR + pB + pT - div);
  o = vec4(mix(pC, pJac, 0.85), 0.0, 0.0, 1.0);
}`;

const CUSP_GRAD_SUB_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform vec2 uSize;
uniform vec2 uYRange;
out vec4 o;
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  int ny = int(uSize.y);
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 h = 1.0 / uSize;
  float y = mix(uYRange.x, uYRange.y, uv.y);
  vec2 vel = texture(uVelocity, uv).xy;
  float pL = texture(uPressure, uv - vec2(h.x, 0.0)).x;
  float pR = texture(uPressure, uv + vec2(h.x, 0.0)).x;
  float pB = ij.y <= 0 ? 0.0 : texture(uPressure, uv - vec2(0.0, h.y)).x;
  float pT = ij.y >= ny - 1 ? texelFetch(uPressure, ij, 0).x : texture(uPressure, uv + vec2(0.0, h.y)).x;
  // Conformal gradient: (1/lambda) grad_{xy} p = y * grad_{xy} p
  vel -= y * 0.5 * vec2(pR - pL, pT - pB);
  // Smoothly vanish at top boundary (incompressible vorticity decays as exp(-2*pi*y) < 1e-11 there)
  vel *= smoothstep(uYRange.y, uYRange.y - 0.8, y);
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const CUSP_ADVECT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform vec2 uSize;
uniform vec2 uYRange;
uniform float uDt;
uniform float uDissip;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float ySpan = uYRange.y - uYRange.x;
  float y = uYRange.x + uv.y * ySpan;
  vec2 v0 = texture(uVelocity, uv).xy;
  // RK2 midpoint backtrace in UHP (x, y)
  float dx1 = clamp(0.5 * uDt * y * v0.x, -0.25, 0.25);
  float dy1 = clamp(0.5 * uDt * y * v0.y, -0.5 * y, 0.5 * y);
  float yMid = clamp(y - dy1, uYRange.x, uYRange.y);
  vec2 uvMid = vec2(fract(uv.x - dx1), clamp((yMid - uYRange.x) / ySpan, 0.001, 0.999));
  vec2 vMid = texture(uVelocity, uvMid).xy;
  float dx = clamp(uDt * yMid * vMid.x, -0.4, 0.4);
  float dy = clamp(uDt * yMid * vMid.y, -0.6 * y, 0.6 * y);
  float yPrev = clamp(y - dy, uYRange.x, uYRange.y);
  vec2 uvPrev = vec2(fract(uv.x - dx), clamp((yPrev - uYRange.x) / ySpan, 0.001, 0.999));
  vec2 vp = texture(uVelocity, uvPrev).xy;
  // Exact Levi-Civita parallel transport on H^2 UHP: V1' = +(x'/y)V2, V2' = -(x'/y)V1
  float ang = -dx / max(0.25, yMid);
  float ca = cos(ang);
  float sa = sin(ang);
  vec2 outV = uDissip * vec2(ca * vp.x - sa * vp.y, sa * vp.x + ca * vp.y);
  outV *= smoothstep(uYRange.y, uYRange.y - 0.8, y);
  float sp = length(outV);
  if (!(sp >= 0.0)) outV = vec2(0.0);
  else if (sp > 28.0) outV *= 28.0 / sp;
  o = vec4(outV, 0.0, 1.0);
}`;

const CUSP_ADVECT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform vec2 uSize;
uniform vec2 uYRange;
uniform vec2 uSRange;
uniform float uDt;
uniform float uDissip;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float sSpan = uSRange.y - uSRange.x;
  float s = uSRange.x + uv.y * sSpan;
  float y = exp(s);
  if (y >= uYRange.y) {
    o = clamp(uDissip * texelFetch(uDye, ivec2(gl_FragCoord.xy), 0), vec4(0.0), vec4(1.0));
    return;
  }
  float vVel = clamp((y - uYRange.x) / (uYRange.y - uYRange.x), 0.001, 0.999);
  vec2 vel = texture(uVelocity, vec2(uv.x, vVel)).xy;
  // RK2 midpoint backtrace in (x, s = ln y): dx/dt = y * vx, ds/dt = vy
  float dx1 = clamp(0.5 * uDt * y * vel.x, -0.2, 0.2);
  float ds1 = clamp(0.5 * uDt * vel.y, -0.35, 0.35);
  float yMid = exp(clamp(s - ds1, uSRange.x, uSRange.y));
  vec2 vMid = yMid < uYRange.y
    ? texture(uVelocity, vec2(fract(uv.x - dx1), clamp((yMid - uYRange.x) / (uYRange.y - uYRange.x), 0.001, 0.999))).xy
    : vec2(0.0);
  float dx = clamp(uDt * yMid * vMid.x, -0.35, 0.35);
  float ds = clamp(uDt * vMid.y, -0.6, 0.6);
  vec2 uvPrev = vec2(fract(uv.x - dx), clamp((s - ds - uSRange.x) / sSpan, 0.0005, 0.9995));
  o = clamp(uDissip * texture(uDye, uvPrev), vec4(0.0), vec4(1.0));
}`;

const CUSP_MACCORMACK_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uDyeHat;
uniform vec2 uSize;
uniform vec2 uYRange;
uniform vec2 uSRange;
uniform float uDt;
uniform float uDissip;
out vec4 o;
ivec2 wrapIdx(ivec2 c, ivec2 sz) {
  int x = ((c.x % sz.x) + sz.x) % sz.x;
  int y = clamp(c.y, 0, sz.y - 1);
  return ivec2(x, y);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  ivec2 sz = ivec2(uSize);
  vec2 uv = gl_FragCoord.xy / uSize;
  float sSpan = uSRange.y - uSRange.x;
  float s = uSRange.x + uv.y * sSpan;
  float y = exp(s);
  vec4 phi0 = texelFetch(uDye, ij, 0);
  if (y >= uYRange.y) {
    o = clamp(uDissip * phi0, vec4(0.0), vec4(1.0));
    return;
  }
  float vVel = clamp((y - uYRange.x) / (uYRange.y - uYRange.x), 0.001, 0.999);
  vec2 vel = texture(uVelocity, vec2(uv.x, vVel)).xy;
  // Matched RK2 backward and forward trace in (x, s = ln y)
  float dx1b = clamp(0.5 * uDt * y * vel.x, -0.2, 0.2);
  float ds1b = clamp(0.5 * uDt * vel.y, -0.35, 0.35);
  float yMidB = exp(clamp(s - ds1b, uSRange.x, uSRange.y));
  vec2 vMidB = yMidB < uYRange.y
    ? texture(uVelocity, vec2(fract(uv.x - dx1b), clamp((yMidB - uYRange.x) / (uYRange.y - uYRange.x), 0.001, 0.999))).xy
    : vec2(0.0);
  float dxb = clamp(uDt * yMidB * vMidB.x, -0.35, 0.35);
  float dsb = clamp(uDt * vMidB.y, -0.6, 0.6);
  vec2 uvBack = vec2(fract(uv.x - dxb), clamp((s - dsb - uSRange.x) / sSpan, 0.0005, 0.9995));

  float yMidF = exp(clamp(s + ds1b, uSRange.x, uSRange.y));
  vec2 vMidF = yMidF < uYRange.y
    ? texture(uVelocity, vec2(fract(uv.x + dx1b), clamp((yMidF - uYRange.x) / (uYRange.y - uYRange.x), 0.001, 0.999))).xy
    : vec2(0.0);
  float dxf = clamp(uDt * yMidF * vMidF.x, -0.35, 0.35);
  float dsf = clamp(uDt * vMidF.y, -0.6, 0.6);
  vec2 uvFwd = vec2(fract(uv.x + dxf), clamp((s + dsf - uSRange.x) / sSpan, 0.0005, 0.9995));

  vec4 phiHat = texelFetch(uDyeHat, ij, 0);
  vec4 phiRev = texture(uDyeHat, uvFwd);
  vec4 phiCorr = phiHat + 0.5 * (phi0 - phiRev);

  vec2 tc = uvBack * uSize - 0.5;
  ivec2 b0 = ivec2(floor(tc));
  vec4 s00 = texelFetch(uDye, wrapIdx(b0, sz), 0);
  vec4 s10 = texelFetch(uDye, wrapIdx(b0 + ivec2(1, 0), sz), 0);
  vec4 s01 = texelFetch(uDye, wrapIdx(b0 + ivec2(0, 1), sz), 0);
  vec4 s11 = texelFetch(uDye, wrapIdx(b0 + ivec2(1, 1), sz), 0);
  vec4 cMin = min(min(s00, s10), min(s01, s11));
  vec4 cMax = max(max(s00, s10), max(s01, s11));
  o = clamp(uDissip * clamp(phiCorr, cMin, cMax), vec4(0.0), vec4(1.0));
}`;

const CUSP_SEEP_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uDye;
uniform vec2 uSize;
uniform float uRate;
uniform float uCap;
uniform int uReach;
out vec4 o;
ivec2 wrapIdx(ivec2 c, ivec2 sz) {
  int x = ((c.x % sz.x) + sz.x) % sz.x;
  int y = clamp(c.y, 0, sz.y - 1);
  return ivec2(x, y);
}
vec4 tap(ivec2 c, ivec2 sz) {
  return texelFetch(uDye, wrapIdx(c, sz), 0);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  ivec2 sz = ivec2(uSize);
  vec4 cur = texelFetch(uDye, ij, 0);
  float need = uCap - cur.a;
  if (need <= 0.0) { o = cur; return; }
  int s = uReach;
  int d = max(1, (7 * uReach + 5) / 10);
  vec4 sum = tap(ij + ivec2(s, 0), sz) + tap(ij - ivec2(s, 0), sz) + tap(ij + ivec2(0, s), sz) + tap(ij - ivec2(0, s), sz)
    + tap(ij + ivec2(d, d), sz) + tap(ij - ivec2(d, d), sz) + tap(ij + ivec2(d, -d), sz) + tap(ij + ivec2(-d, d), sz);
  float a = 0.125 * sum.a;
  if (a <= 1e-4) { o = cur; return; }
  float add = min(need, uRate * a);
  o = clamp(cur + add * vec4(sum.rgb / sum.a, 1.0), vec4(0.0), vec4(1.0));
}`;

export const CUSP_SHADERS = Object.freeze({
  QUAD_VS,
  CUSP_BAKE_COUPLE_FS,
  CUSP_COUPLE_VEL_FS,
  CUSP_COUPLE_DYE_FS,
  CUSP_SHIFT_FS,
  CUSP_SPLAT_VEL_FS,
  CUSP_SPLAT_DYE_FS,
  CUSP_SYNC_VEL_FS,
  CUSP_SYNC_DYE_FS,
  CUSP_CURL_FS,
  CUSP_VORTICITY_FS,
  CUSP_DIV_FS,
  CUSP_PRESSURE_FS,
  CUSP_GRAD_SUB_FS,
  CUSP_ADVECT_VEL_FS,
  CUSP_ADVECT_DYE_FS,
  CUSP_MACCORMACK_DYE_FS,
  CUSP_SEEP_DYE_FS,
});

/** Pure math helpers (exported for unit tests). */
export function fromCuspXY(x, y) {
  const inv2y = 0.5 / Math.max(1e-9, y);
  const x2 = x * x;
  const y2 = y * y;
  return [2 * x * inv2y, (1 - x2 - y2) * inv2y, (1 + x2 + y2) * inv2y];
}

export function toCuspXY(p) {
  const den = Math.max(1e-12, p[1] + p[2]);
  const y = 1 / den;
  return [p[0] * y, y];
}

export function cuspBasis(x, y) {
  const inv2y = 0.5 / Math.max(1e-9, y);
  const x2 = x * x;
  const y2 = y * y;
  return {
    ex: [1, -x, x],
    ey: [-2 * x * inv2y, (-1 + x2 - y2) * inv2y, (-1 - x2 + y2) * inv2y],
  };
}

/**
 * Transform a domain hyperboloid tangent velocity (Poincaré orthonormal basis at z = toDisc(qDom))
 * into cusp canonical orthonormal basis (ex, ey) at (xs, ys) = toCuspXY(Finv * qDom).
 */
export function domainVelToCusp(Finv, qDom, vDom) {
  const pLoc = apply(Finv, qDom);
  const [xs, ys] = toCuspXY(pLoc);
  const z = toDisc(qDom);
  const tb = tangentBasis(z);
  const v3Dom = [
    vDom[0] * tb.e1[0] + vDom[1] * tb.e2[0],
    vDom[0] * tb.e1[1] + vDom[1] * tb.e2[1],
    vDom[0] * tb.e1[2] + vDom[1] * tb.e2[2],
  ];
  const v3Loc = apply(Finv, v3Dom);
  const { ex, ey } = cuspBasis(xs, ys);
  return { xs, ys, vx: mdot(v3Loc, ex), vy: mdot(v3Loc, ey) };
}

function toColMajor3(M, out) {
  out[0] = M[0]; out[1] = M[3]; out[2] = M[6];
  out[3] = M[1]; out[4] = M[4]; out[5] = M[7];
  out[6] = M[2]; out[7] = M[5]; out[8] = M[8];
  return out;
}

function wrap01(x) {
  const r = x - Math.floor(x);
  return r >= 1 || r < 0 ? 0 : r;
}

function wrapDist(a, b) {
  const d = Math.abs(wrap01(a) - wrap01(b));
  return Math.min(d, 1 - d);
}

/**
 * Create the conformal cusp fluid solver sharing `gl`, `emptyVao`, and `wallUbo` with `fluid-gl.js`.
 */
export function createFluidCuspGL(gl, { isPhone = false, velFmt, dyeFmt, scalarFmt, lutFmt, emptyVao, maxFoldSteps = 40 }) {
  // Isotropic velocity grid: dx = 1/SIM_W === (Y_MAX - Y_MIN)/SIM_H = dy
  const SIM_W = isPhone ? 32 : 64;
  const SIM_H = isPhone ? 128 : 256;
  const DYE_W = isPhone ? 128 : 256;
  const DYE_H = isPhone ? 256 : 512;
  const PRESSURE_ITERS = isPhone ? 8 : 10;

  function compileProgram(vsSrc, fsSrc, usesWallUbo = false) {
    const prog = gl.createProgram();
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(vs, vsSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(vs) || 'cusp vs compile error';
      gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteProgram(prog);
      throw new Error(msg);
    }
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(fs) || 'cusp fs compile error';
      gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteProgram(prog);
      throw new Error(msg);
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const msg = gl.getProgramInfoLog(prog) || 'cusp link error';
      gl.deleteProgram(prog);
      throw new Error(msg);
    }
    if (usesWallUbo) {
      const idx = gl.getUniformBlockIndex(prog, 'WallBlock');
      if (idx !== gl.INVALID_INDEX && idx !== undefined) gl.uniformBlockBinding(prog, idx, 0);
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
    return { prog, u };
  }

  function createFbo(w, h, fmt, filterOverride = null) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const filt = filterOverride ?? fmt.filter;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, w, h, 0, fmt.format, fmt.type, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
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

  function createDoubleFbo(w, h, fmt) {
    let a = createFbo(w, h, fmt);
    let b = createFbo(w, h, fmt);
    return {
      w,
      h,
      get read() { return a; },
      get write() { return b; },
      swap() { const t = a; a = b; b = t; },
    };
  }

  const bakeCoupleP = compileProgram(QUAD_VS, CUSP_BAKE_COUPLE_FS, true);
  const coupleVelP = compileProgram(QUAD_VS, CUSP_COUPLE_VEL_FS);
  const coupleDyeP = compileProgram(QUAD_VS, CUSP_COUPLE_DYE_FS);
  const shiftP = compileProgram(QUAD_VS, CUSP_SHIFT_FS);
  const splatVelP = compileProgram(QUAD_VS, CUSP_SPLAT_VEL_FS);
  const splatDyeP = compileProgram(QUAD_VS, CUSP_SPLAT_DYE_FS);
  const syncVelP = compileProgram(QUAD_VS, CUSP_SYNC_VEL_FS);
  const syncDyeP = compileProgram(QUAD_VS, CUSP_SYNC_DYE_FS);
  const curlP = compileProgram(QUAD_VS, CUSP_CURL_FS);
  const vorticityP = compileProgram(QUAD_VS, CUSP_VORTICITY_FS);
  const divP = compileProgram(QUAD_VS, CUSP_DIV_FS);
  const pressureP = compileProgram(QUAD_VS, CUSP_PRESSURE_FS);
  const gradSubP = compileProgram(QUAD_VS, CUSP_GRAD_SUB_FS);
  const advectVelP = compileProgram(QUAD_VS, CUSP_ADVECT_VEL_FS);
  const advectDyeP = compileProgram(QUAD_VS, CUSP_ADVECT_DYE_FS);
  const macCormackDyeP = compileProgram(QUAD_VS, CUSP_MACCORMACK_DYE_FS);
  const seepDyeP = compileProgram(QUAD_VS, CUSP_SEEP_DYE_FS);

  // Shared scratch FBOs reused across all active cusp patches
  const curlFbo = createFbo(SIM_W, SIM_H, scalarFmt, gl.NEAREST);
  const divFbo = createFbo(SIM_W, SIM_H, scalarFmt, gl.NEAREST);
  const dyeTmpFbo = createFbo(DYE_W, DYE_H, dyeFmt);

  // Per-cusp persistent state (allocated lazily up to MAX_CUSP_PATCHES)
  const slots = [];
  function ensureSlot(idx) {
    while (slots.length <= idx) {
      slots.push({
        key: null,
        ideal: false,
        F: null,
        Finv: null,
        vel: createDoubleFbo(SIM_W, SIM_H, velFmt),
        dye: createDoubleFbo(DYE_W, DYE_H, dyeFmt),
        pressure: createDoubleFbo(SIM_W, SIM_H, scalarFmt),
        coupleVelLut: createFbo(SIM_W, SIM_H, lutFmt, gl.NEAREST),
        coupleDyeLut: createFbo(DYE_W, DYE_H, lutFmt, gl.NEAREST),
      });
    }
    return slots[idx];
  }

  let activeCount = 0;
  let activeSlots = [];
  let velFade = 0.985;
  let dyeFade = 0.9975;
  let curlStrength = 28.0;
  let seepRate = 0;
  let seepCap = 0.7;
  let seepReach = 2;
  const mat3Scratch = new Float32Array(9);
  const invMatsBuf = new Float32Array(MAX_CUSP_PATCHES * 9);
  const idealBuf = new Float32Array(MAX_CUSP_PATCHES);
  const splatXYVBuf = new Float32Array(MAX_CUSP_SPLATS * 4);
  const splatXSBuf = new Float32Array(MAX_CUSP_SPLATS * 2);

  function blit(targetFbo, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function clearSlot(sl) {
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    for (const f of [sl.vel.read, sl.vel.write, sl.dye.read, sl.dye.write, sl.pressure.read, sl.pressure.write]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      gl.viewport(0, 0, f.w, f.h);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function bakeCoupleLuts(sl, domain, box) {
    const wallCount = Math.min(48, domain.walls ? domain.walls.length : 0);
    gl.useProgram(bakeCoupleP.prog);
    gl.uniform1i(bakeCoupleP.u.uWallCount, wallCount);
    gl.uniform1i(bakeCoupleP.u.uMaxFoldSteps, maxFoldSteps);
    gl.uniform2f(bakeCoupleP.u.uDomCenter, box.cx, box.cy);
    gl.uniform2f(bakeCoupleP.u.uDomHalf, box.hx, box.hy);
    gl.uniformMatrix3fv(bakeCoupleP.u.uCuspF, false, toColMajor3(sl.F, mat3Scratch));

    gl.uniform2f(bakeCoupleP.u.uSize, SIM_W, SIM_H);
    gl.uniform2f(bakeCoupleP.u.uRange, CUSP_Y_MIN, CUSP_Y_MAX);
    gl.uniform1i(bakeCoupleP.u.uIsVel, 1);
    blit(sl.coupleVelLut.fbo, SIM_W, SIM_H);

    gl.uniform2f(bakeCoupleP.u.uSize, DYE_W, DYE_H);
    gl.uniform2f(bakeCoupleP.u.uRange, CUSP_S_MIN, CUSP_S_MAX);
    gl.uniform1i(bakeCoupleP.u.uIsVel, 0);
    blit(sl.coupleDyeLut.fbo, DYE_W, DYE_H);
  }

  function shiftSlotX(sl, dx) {
    gl.useProgram(shiftP.prog);
    gl.uniform1f(shiftP.u.uShiftX, dx);

    gl.uniform1i(shiftP.u.uSrc, sl.vel.read.attach(0));
    gl.uniform2f(shiftP.u.uSize, SIM_W, SIM_H);
    gl.uniform1i(shiftP.u.uIsVel, 1);
    blit(sl.vel.write.fbo, SIM_W, SIM_H);
    sl.vel.swap();

    gl.uniform1i(shiftP.u.uSrc, sl.dye.read.attach(0));
    gl.uniform2f(shiftP.u.uSize, DYE_W, DYE_H);
    gl.uniform1i(shiftP.u.uIsVel, 0);
    blit(sl.dye.write.fbo, DYE_W, DYE_H);
    sl.dye.swap();
  }

  function runSyncVel(sl) {
    if (!sl.ideal) return;
    gl.useProgram(syncVelP.prog);
    gl.uniform1i(syncVelP.u.uVelocity, sl.vel.read.attach(0));
    gl.uniform2f(syncVelP.u.uSize, SIM_W, SIM_H);
    blit(sl.vel.write.fbo, SIM_W, SIM_H);
    sl.vel.swap();
  }

  function runSyncDye(sl) {
    if (!sl.ideal) return;
    gl.useProgram(syncDyeP.prog);
    gl.uniform1i(syncDyeP.u.uDye, sl.dye.read.attach(0));
    gl.uniform2f(syncDyeP.u.uSize, DYE_W, DYE_H);
    blit(sl.dye.write.fbo, DYE_W, DYE_H);
    sl.dye.swap();
  }

  return {
    count: () => activeCount,
    simSize: () => [SIM_W, SIM_H],
    dyeSize: () => [DYE_W, DYE_H],
    sRange: () => [CUSP_S_MIN, CUSP_S_MAX],

    setTuning(t) {
      if (!t) return;
      if (Number.isFinite(t.velFade)) velFade = t.velFade;
      if (Number.isFinite(t.dyeFade)) dyeFade = t.dyeFade;
      if (Number.isFinite(t.curl)) curlStrength = t.curl;
      if (Number.isFinite(t.seep)) seepRate = t.seep;
      if (Number.isFinite(t.seepCap)) seepCap = t.seepCap;
      if (Number.isFinite(t.seepReach)) seepReach = t.seepReach;
    },

    clear() {
      for (let i = 0; i < activeCount; i++) clearSlot(activeSlots[i]);
    },

    setDomain(domain, { preserve = false, remapM = null, box = null } = {}) {
      if (!domain || domain.kind !== 'H' || !Array.isArray(domain.cusps) || domain.cusps.length === 0) {
        activeCount = 0;
        activeSlots = [];
        return;
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(emptyVao);

      const cusps = domain.cusps.slice(0, MAX_CUSP_PATCHES);
      const prevByKey = new Map();
      if (preserve) {
        for (let i = 0; i < activeCount; i++) {
          const sl = activeSlots[i];
          if (sl && sl.key) prevByKey.set(sl.key, sl);
        }
      }

      const nextActive = [];
      const usedSlots = new Set();
      // First match preserved cusps to their existing FBO slots so zero copies/clears are needed!
      for (let i = 0; i < cusps.length; i++) {
        const c = cusps[i];
        const prev = prevByKey.get(c.key);
        if (prev && !usedSlots.has(prev)) {
          usedSlots.add(prev);
          // Check horizontal phase shift dx under remapM (remapM maps qNew -> qOld)
          if (remapM && prev.Finv) {
            const pNew = fromCuspXY(0, 2.0);
            const qNew = apply(c.F, pNew);
            const qOld = apply(remapM, qNew);
            const pOld = apply(prev.Finv, qOld);
            const [xOld] = toCuspXY(pOld);
            const dx = wrap01(xOld);
            if (dx > 5e-4 && 1 - dx > 5e-4) shiftSlotX(prev, dx);
          }
          prev.ideal = !!c.ideal;
          prev.F = c.F;
          prev.Finv = c.Finv;
          bakeCoupleLuts(prev, domain, box);
          nextActive.push(prev);
        } else {
          nextActive.push(null);
        }
      }
      // Allocate fresh/unused slots for new cusps
      let allocIdx = 0;
      for (let i = 0; i < cusps.length; i++) {
        if (nextActive[i]) continue;
        let sl = ensureSlot(allocIdx++);
        while (usedSlots.has(sl)) sl = ensureSlot(allocIdx++);
        usedSlots.add(sl);
        const c = cusps[i];
        sl.key = c.key;
        sl.ideal = !!c.ideal;
        sl.F = c.F;
        sl.Finv = c.Finv;
        clearSlot(sl);
        bakeCoupleLuts(sl, domain, box);
        nextActive[i] = sl;
      }

      activeSlots = nextActive;
      activeCount = nextActive.length;
      invMatsBuf.fill(0);
      idealBuf.fill(0);
      for (let i = 0; i < activeCount; i++) {
        const m = activeSlots[i].Finv;
        const o = i * 9;
        invMatsBuf[o] = m[0]; invMatsBuf[o + 1] = m[3]; invMatsBuf[o + 2] = m[6];
        invMatsBuf[o + 3] = m[1]; invMatsBuf[o + 4] = m[4]; invMatsBuf[o + 5] = m[7];
        invMatsBuf[o + 6] = m[2]; invMatsBuf[o + 7] = m[5]; invMatsBuf[o + 8] = m[8];
        idealBuf[i] = activeSlots[i].ideal ? 1.0 : 0.0;
      }
    },

    applySplatPacket(pkt) {
      if (!activeCount || !pkt || pkt.kind !== 'H') return;
      const copies = pkt.copies || [];
      if (!copies.length) return;
      const radius = pkt.radius || 0.14;
      const dyeRadius = pkt.dyeRadius || radius;
      const color = pkt.color || [0.3, 0.85, 0.8];
      const push = !pkt.inkOnly;
      const deepKind = pkt.deep ? Number(pkt.deep) : 0;
      const isDeep = deepKind > 0;
      const sVelMin = CUSP_S_MIN - 3.5 * radius;
      const sVelMax = Math.log(CUSP_Y_MAX) + 3.5 * radius;
      const sDyeMin = CUSP_S_MIN - 3.5 * dyeRadius;
      const sDyeMax = CUSP_S_MAX + 3.5 * dyeRadius;

      gl.bindVertexArray(emptyVao);
      for (let ci = 0; ci < activeCount; ci++) {
        const sl = activeSlots[ci];
        const velHits = [];
        const dyeHits = [];
        for (let k = 0; k < copies.length; k++) {
          const cp = copies[k];
          const pLoc = apply(sl.Finv, cp.q);
          const den = pLoc[1] + pLoc[2];
          if (!(den > 1e-9)) continue;
          const ys = 1 / den;
          const ss = Math.log(ys);
          // By Shimizu's lemma, horocycles of length 1 (s > 0) around distinct cusps are pairwise disjoint,
          // so a deep cusp well (always at s > 0.5 in its own cusp) can only belong to the cusp where ss > 0.25.
          if (isDeep && !(ss > 0.25)) continue;
          if (!(ss >= sDyeMin && ss <= sDyeMax)) continue;
          const xs = pLoc[0] * ys;
          const xu = wrap01(xs);
          const isDup = (arr) => arr.some((h) => {
            if (Math.abs(h.ss - ss) >= 0.04) return false;
            if (isDeep) return true;
            if (wrapDist(h.xu, xu) < 0.04) return true;
            if (sl.ideal && wrapDist(1 - h.xu, xu) < 0.04) return true;
            return false;
          });
          if (!isDup(dyeHits) && dyeHits.length < MAX_CUSP_SPLATS) {
            dyeHits.push({ xs: xu, xu, ss, ys });
          }
          if (push && ss >= sVelMin && ss <= sVelMax && !isDup(velHits) && velHits.length < MAX_CUSP_SPLATS) {
            const tr = domainVelToCusp(sl.Finv, cp.q, cp.v || [0, 0]);
            velHits.push({ xs: wrap01(tr.xs), xu: wrap01(tr.xs), ss, ys: tr.ys, vx: tr.vx, vy: tr.vy });
          }
        }

        if (velHits.length > 0) {
          splatXYVBuf.fill(0);
          for (let i = 0; i < velHits.length; i++) {
            const h = velHits[i];
            splatXYVBuf[i * 4] = h.xs;
            splatXYVBuf[i * 4 + 1] = h.ys;
            splatXYVBuf[i * 4 + 2] = h.vx;
            splatXYVBuf[i * 4 + 3] = h.vy;
          }
          gl.useProgram(splatVelP.prog);
          gl.uniform1i(splatVelP.u.uTarget, sl.vel.read.attach(0));
          gl.uniform2f(splatVelP.u.uSize, SIM_W, SIM_H);
          gl.uniform2f(splatVelP.u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
          gl.uniform1i(splatVelP.u.uIdeal, sl.ideal ? 1 : 0);
          gl.uniform1i(splatVelP.u.uSplatCount, velHits.length);
          gl.uniform4fv(splatVelP.u.uSplatXYV, splatXYVBuf);
          gl.uniform1f(splatVelP.u.uSplatRadius, radius);
          blit(sl.vel.write.fbo, SIM_W, SIM_H);
          sl.vel.swap();
          runSyncVel(sl);
        }

        if (dyeHits.length > 0) {
          splatXSBuf.fill(0);
          for (let i = 0; i < dyeHits.length; i++) {
            splatXSBuf[i * 2] = dyeHits[i].xs;
            splatXSBuf[i * 2 + 1] = dyeHits[i].ss;
          }
          gl.useProgram(splatDyeP.prog);
          gl.uniform1i(splatDyeP.u.uTarget, sl.dye.read.attach(0));
          gl.uniform2f(splatDyeP.u.uSize, DYE_W, DYE_H);
          gl.uniform2f(splatDyeP.u.uSRange, CUSP_S_MIN, CUSP_S_MAX);
          gl.uniform1i(splatDyeP.u.uIdeal, sl.ideal ? 1 : 0);
          gl.uniform1i(splatDyeP.u.uSplatCount, dyeHits.length);
          gl.uniform2fv(splatDyeP.u.uSplatXS, splatXSBuf);
          gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
          gl.uniform1f(splatDyeP.u.uSplatRadius, dyeRadius);
          gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0.0 : 1.0);
          gl.uniform1f(splatDyeP.u.uDeepWell, deepKind);
          blit(sl.dye.write.fbo, DYE_W, DYE_H);
          sl.dye.swap();
          runSyncDye(sl);
        }
      }
    },

    step(dt, mainVelRead, mainDyeRead, mainDyeRes) {
      if (!activeCount) return;
      gl.bindVertexArray(emptyVao);
      const velDissip = Math.pow(velFade, dt * 60.0);
      const dyeDissip = Math.pow(dyeFade, dt * 60.0);
      const seepRateStep = seepRate > 0 ? 1.0 - Math.pow(1.0 - seepRate, dt * 60.0) : 0;
      const reachScaled = Math.max(1, Math.round((seepReach * DYE_W) / 256));

      for (let ci = 0; ci < activeCount; ci++) {
        const sl = activeSlots[ci];

        // 1. Couple bottom collar velocity from Poincaré body
        gl.useProgram(coupleVelP.prog);
        gl.uniform1i(coupleVelP.u.uCuspVel, sl.vel.read.attach(0));
        gl.uniform1i(coupleVelP.u.uMainVel, mainVelRead.attach(1));
        gl.uniform1i(coupleVelP.u.uCoupleLut, sl.coupleVelLut.attach(2));
        gl.uniform2f(coupleVelP.u.uSize, SIM_W, SIM_H);
        gl.uniform2f(coupleVelP.u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
        gl.uniform1f(coupleVelP.u.uCoupleHi, CUSP_Y_COUPLE_HI);
        gl.uniform1i(coupleVelP.u.uIdeal, sl.ideal ? 1 : 0);
        blit(sl.vel.write.fbo, SIM_W, SIM_H);
        sl.vel.swap();
        runSyncVel(sl);

        // 2. Curl & vorticity confinement
        gl.useProgram(curlP.prog);
        gl.uniform1i(curlP.u.uVelocity, sl.vel.read.attach(0));
        gl.uniform2f(curlP.u.uSize, SIM_W, SIM_H);
        gl.uniform2f(curlP.u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
        blit(curlFbo.fbo, SIM_W, SIM_H);

        gl.useProgram(vorticityP.prog);
        gl.uniform1i(vorticityP.u.uVelocity, sl.vel.read.attach(0));
        gl.uniform1i(vorticityP.u.uCurl, curlFbo.attach(1));
        gl.uniform2f(vorticityP.u.uSize, SIM_W, SIM_H);
        gl.uniform1f(vorticityP.u.uCurlStrength, curlStrength);
        gl.uniform1f(vorticityP.u.uDt, dt);
        blit(sl.vel.write.fbo, SIM_W, SIM_H);
        sl.vel.swap();
        runSyncVel(sl);

        // 3. Divergence & isotropic weighted Jacobi pressure projection
        gl.useProgram(divP.prog);
        gl.uniform1i(divP.u.uVelocity, sl.vel.read.attach(0));
        gl.uniform2f(divP.u.uSize, SIM_W, SIM_H);
        gl.uniform2f(divP.u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
        blit(divFbo.fbo, SIM_W, SIM_H);

        gl.useProgram(pressureP.prog);
        gl.uniform1i(pressureP.u.uDivergence, divFbo.attach(1));
        gl.uniform2f(pressureP.u.uSize, SIM_W, SIM_H);
        for (let i = 0; i < PRESSURE_ITERS; i++) {
          gl.uniform1i(pressureP.u.uPressure, sl.pressure.read.attach(0));
          gl.uniform1f(pressureP.u.uWarmScale, i === 0 ? 0.8 : 1.0);
          blit(sl.pressure.write.fbo, SIM_W, SIM_H);
          sl.pressure.swap();
        }

        gl.useProgram(gradSubP.prog);
        gl.uniform1i(gradSubP.u.uPressure, sl.pressure.read.attach(0));
        gl.uniform1i(gradSubP.u.uVelocity, sl.vel.read.attach(1));
        gl.uniform2f(gradSubP.u.uSize, SIM_W, SIM_H);
        gl.uniform2f(gradSubP.u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
        blit(sl.vel.write.fbo, SIM_W, SIM_H);
        sl.vel.swap();
        runSyncVel(sl);

        // 4. RK2 hyperbolic velocity advection with exact UHP parallel transport
        gl.useProgram(advectVelP.prog);
        gl.uniform1i(advectVelP.u.uVelocity, sl.vel.read.attach(0));
        gl.uniform2f(advectVelP.u.uSize, SIM_W, SIM_H);
        gl.uniform2f(advectVelP.u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
        gl.uniform1f(advectVelP.u.uDt, dt);
        gl.uniform1f(advectVelP.u.uDissip, velDissip);
        blit(sl.vel.write.fbo, SIM_W, SIM_H);
        sl.vel.swap();
        runSyncVel(sl);

        // 5. Couple bottom collar dye from Poincaré body
        gl.useProgram(coupleDyeP.prog);
        gl.uniform1i(coupleDyeP.u.uCuspDye, sl.dye.read.attach(0));
        gl.uniform1i(coupleDyeP.u.uMainDye, mainDyeRead.attach(1));
        gl.uniform1i(coupleDyeP.u.uCoupleLut, sl.coupleDyeLut.attach(2));
        gl.uniform2f(coupleDyeP.u.uSize, DYE_W, DYE_H);
        gl.uniform2f(coupleDyeP.u.uSRange, CUSP_S_MIN, CUSP_S_MAX);
        gl.uniform1f(coupleDyeP.u.uCoupleHi, CUSP_S_COUPLE_HI);
        gl.uniform1f(coupleDyeP.u.uMainDyeRes, mainDyeRes);
        blit(sl.dye.write.fbo, DYE_W, DYE_H);
        sl.dye.swap();

        // 6. MacCormack logarithmic (x, s) dye advection
        gl.useProgram(advectDyeP.prog);
        gl.uniform1i(advectDyeP.u.uVelocity, sl.vel.read.attach(0));
        gl.uniform1i(advectDyeP.u.uDye, sl.dye.read.attach(1));
        gl.uniform2f(advectDyeP.u.uSize, DYE_W, DYE_H);
        gl.uniform2f(advectDyeP.u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
        gl.uniform2f(advectDyeP.u.uSRange, CUSP_S_MIN, CUSP_S_MAX);
        gl.uniform1f(advectDyeP.u.uDt, dt);
        gl.uniform1f(advectDyeP.u.uDissip, 1.0);
        blit(dyeTmpFbo.fbo, DYE_W, DYE_H);

        gl.useProgram(macCormackDyeP.prog);
        gl.uniform1i(macCormackDyeP.u.uVelocity, sl.vel.read.attach(0));
        gl.uniform1i(macCormackDyeP.u.uDye, sl.dye.read.attach(1));
        gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
        gl.uniform2f(macCormackDyeP.u.uSize, DYE_W, DYE_H);
        gl.uniform2f(macCormackDyeP.u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
        gl.uniform2f(macCormackDyeP.u.uSRange, CUSP_S_MIN, CUSP_S_MAX);
        gl.uniform1f(macCormackDyeP.u.uDt, dt);
        gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
        blit(sl.dye.write.fbo, DYE_W, DYE_H);
        sl.dye.swap();

        // 7. Seep into bare ground inside cusp
        if (seepRateStep > 0 && seepCap > 0) {
          gl.useProgram(seepDyeP.prog);
          gl.uniform1i(seepDyeP.u.uDye, sl.dye.read.attach(0));
          gl.uniform2f(seepDyeP.u.uSize, DYE_W, DYE_H);
          gl.uniform1f(seepDyeP.u.uRate, seepRateStep);
          gl.uniform1f(seepDyeP.u.uCap, seepCap);
          gl.uniform1i(seepDyeP.u.uReach, reachScaled);
          blit(sl.dye.write.fbo, DYE_W, DYE_H);
          sl.dye.swap();
        }
        runSyncDye(sl);
      }
    },

    bindForDisplay(u, fallbackUnit = 0) {
      if (u.uCuspCount !== undefined && u.uCuspCount !== null) gl.uniform1i(u.uCuspCount, activeCount);
      if (u.uCuspSRange !== undefined && u.uCuspSRange !== null) gl.uniform2f(u.uCuspSRange, CUSP_S_MIN, CUSP_S_MAX);
      if (u.uCuspDyeSize !== undefined && u.uCuspDyeSize !== null) gl.uniform2f(u.uCuspDyeSize, DYE_W, DYE_H);
      if (activeCount > 0 && u.uCuspInv !== undefined && u.uCuspInv !== null) {
        gl.uniformMatrix3fv(u.uCuspInv, false, invMatsBuf);
      }
      const names = ['uCuspDye0', 'uCuspDye1', 'uCuspDye2', 'uCuspDye3'];
      for (let i = 0; i < MAX_CUSP_PATCHES; i++) {
        const loc = u[names[i]];
        if (loc === undefined || loc === null) continue;
        if (i < activeCount) {
          gl.uniform1i(loc, activeSlots[i].dye.read.attach(1 + i));
        } else {
          gl.uniform1i(loc, fallbackUnit);
        }
      }
    },
  };
}
