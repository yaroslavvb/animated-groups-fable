// chain-gl-shaders.js — GLSL ES 3.00 shader sources for chain-gl WebGL2 renderer and Lie-group flow blur.

import { SRGB_LINEAR_GLSL } from '../../two-features-two-handles/src/motion-60hz.js';

export const GROUND_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

export const GROUND_FS = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform float uOpaqueRim;
uniform vec3 uGround;
uniform int uChart;
uniform vec4 uUhp; // (y0, S, cosA, sinA)
out vec4 o;
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  if (uChart == 3) {
    o = vec4(uGround, 1.0);
    return;
  }
  float d = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
  if (uChart != 1 && uOpaqueRim > 0.5) {
    float padRim = 4.0 / max(1.0, uDpr);
    if (d > padRim) discard;
    o = vec4(uGround, 1.0);
    return;
  }
  float cov = clamp(0.5 - d * uDpr, 0.0, 1.0);
  if (cov <= 0.002) discard;
  o = vec4(uGround * cov, cov);
}`;

const PROJ_GLSL = `
vec2 proj(vec3 p, out float k) {
  if (uChart == 3) {
    k = uRpx;
    return vec2(uCenter.x + uRpx * p.x, uCenter.y - uRpx * p.y);
  }
  if (uChart == 1) {
    float rx = uUhp.z * p.x - uUhp.w * p.y;
    float ry = uUhp.w * p.x + uUhp.z * p.y;
    k = uUhp.y / max(1e-5, p.z - ry);
    return vec2(uCenter.x + k * rx, uUhp.x - k);
  }
  if (uChart == 2) {
    float z = max(1.0, p.z);
    float invZ = 1.0 / z;
    k = (uRpx * invZ) / sqrt(z);
    return vec2(uCenter.x + uRpx * p.x * invZ, uCenter.y - uRpx * p.y * invZ);
  }
  k = uRpx / max(1e-4, 1.0 + p.z);
  return vec2(uCenter.x + k * p.x, uCenter.y - k * p.y);
}`;

export const RIBBON_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 aPrev;
layout(location=1) in vec3 aCurr;
layout(location=2) in vec3 aNext;
layout(location=3) in vec3 aMeta; // (side: -1/+1, endKind: -1/0/+1, capExt: -1/0/+1)
layout(location=4) in vec3 aT0;   // col 0 of T: (T0, T3, T6)
layout(location=5) in vec3 aT1;   // col 1 of T: (T1, T4, T7)
layout(location=6) in vec3 aT2;   // col 2 of T: (T2, T5, T8)

uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform float uRib2;
uniform float uWmax;
uniform vec2 uPass; // (minAdd, mulAdd)
uniform float uThin; // (0: as it was; 1: the outline's pass of a fine ribbon; 2: its colour's pass)
uniform int uChart;
uniform vec4 uUhp;  // (y0, S, cosA, sinA)
uniform vec2 uFadeZ; // (z0, z1): smooth outer-boundary fade band so Voronoi collars never pop at sceneR
uniform vec3 uCenterPt;

out float vAcrossPx;
out float vCapPx;
out float vHalfW;
out float vVis;
out vec2 vCssPos;
` + PROJ_GLSL + `
void main() {
  mat3 T = mat3(aT0, aT1, aT2);
  vec3 pCurr = T * aCurr;
  float kPrev, kCurr, kNext;
  vec2 PPrev = proj(T * aPrev, kPrev);
  vec2 PCurr = proj(pCurr, kCurr);
  vec2 PNext = proj(T * aNext, kNext);

  vec2 d1 = PCurr - PPrev;
  vec2 d2 = PNext - PCurr;
  float l1 = length(d1);
  float l2 = length(d2);
  vec2 u1 = l1 > 1e-4 ? d1 / l1 : (l2 > 1e-4 ? d2 / l2 : vec2(1.0, 0.0));
  vec2 u2 = l2 > 1e-4 ? d2 / l2 : u1;
  if (aMeta.y < -0.5) u1 = u2;
  else if (aMeta.y > 0.5) u2 = u1;

  vec2 n1 = vec2(-u1.y, u1.x);
  vec2 n2 = vec2(-u2.y, u2.x);
  vec2 sumN = n1 + n2;
  float ln = length(sumN);
  vec2 bn = ln > 1e-4 ? sumN / ln : n1;
  float denom = max(0.35, dot(bn, n1));
  float miter = min(1.8, 1.0 / denom);

  // Klein perpendicular width scaling: Euclidean normal scale along bn
  float kWidth = kCurr;
  if (uChart == 2) {
    float z = max(1.0, pCurr.z);
    float invZ = 1.0 / z;
    vec2 q = pCurr.xy * invZ;
    float qt = q.x * bn.y + q.y * bn.x;
    kWidth = (uRpx * invZ) * sqrt(invZ * invZ + qt * qt);
  }

  float w0 = uRib2 * kWidth;
  float w = clamp(w0, uThin > 2.5 ? 0.8 : 0.5, uWmax);
  float add = max(uPass.x, w * uPass.y);
  if (uThin > 0.5 && uThin < 1.5) add = max(w * uPass.y, min(uPass.x, 0.55 * w0));
  float passW = w + add;
  float halfW = 0.5 * passW;
  float aaPad = halfW + 1.0 / uDpr;

  vec2 tangent = aMeta.y > 0.5 ? u2 : u1;
  vec2 pos = PCurr + bn * (aMeta.x * aaPad * miter) + tangent * (aMeta.z * aaPad);

  vAcrossPx = aMeta.x * aaPad;
  vCapPx = aMeta.z * aaPad;
  vHalfW = halfW;
  float thinFade = uThin > 2.5 ? min(1.0, max(0.2, w0) / 0.8) : (uThin > 0.5 ? min(1.0, w0 / 0.5) : 1.0);
  float cZ = dot(vec3(aT0.z, aT1.z, aT2.z), uCenterPt);
  float edgeFade = (uChart != 1 && uChart != 3 && uFadeZ.y > uFadeZ.x) ? (1.0 - smoothstep(uFadeZ.x, uFadeZ.y, cZ)) : 1.0;
  vVis = smoothstep(1.05, 1.28, kWidth) * thinFade * edgeFade;
  vCssPos = pos;

  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

export const RIBBON_FS = `#version 300 es
precision highp float;
precision highp int;
in float vAcrossPx;
in float vCapPx;
in float vHalfW;
in float vVis;
in vec2 vCssPos;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec4 uColor;
uniform int uChart;
uniform vec4 uUhp;

out vec4 o;
void main() {
  if (vVis <= 0.002) discard;
  float d = length(vec2(vCapPx, vAcrossPx)) - vHalfW;
  float cov = clamp(0.5 - d * uDpr, 0.0, 1.0);
  float rimCov = uChart == 3
    ? 1.0
    : (uChart == 1
      ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
      : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0));
  float a = cov * rimCov * uColor.a * vVis;
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

export const DOT_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec2 aCorner; // (-1,-1), (1,-1), (-1,1), (1,1)
layout(location=1) in vec3 aT0;
layout(location=2) in vec3 aT1;
layout(location=3) in vec3 aT2;

uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform float uRib2;
uniform float uWmax;
uniform vec2 uPass;
uniform float uThin;
uniform vec3 uPt;
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uFadeZ;

out vec2 vLocalPx;
out float vHalfW;
out float vVis;
out vec2 vCssPos;
` + PROJ_GLSL + `
void main() {
  mat3 T = mat3(aT0, aT1, aT2);
  vec3 p = T * uPt;
  float k;
  vec2 P = proj(p, k);
  float w0 = uRib2 * k;
  float w = clamp(w0, uThin > 2.5 ? 0.8 : 0.5, uWmax);
  float add = max(uPass.x, w * uPass.y);
  if (uThin > 0.5 && uThin < 1.5) add = max(w * uPass.y, min(uPass.x, 0.55 * w0));
  float passW = w + add;
  float halfW = 0.5 * passW;
  float aaPad = halfW + 1.0 / uDpr;
  vec2 off = aCorner * aaPad;
  vec2 pos = P + off;
  vLocalPx = off;
  vHalfW = halfW;
  float thinFade = uThin > 2.5 ? min(1.0, max(0.2, w0) / 0.8) : (uThin > 0.5 ? min(1.0, w0 / 0.5) : 1.0);
  float edgeFade = (uChart != 1 && uChart != 3 && uFadeZ.y > uFadeZ.x) ? (1.0 - smoothstep(uFadeZ.x, uFadeZ.y, p.z)) : 1.0;
  vVis = smoothstep(1.05, 1.28, k) * thinFade * edgeFade;
  vCssPos = pos;
  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

export const DOT_FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vLocalPx;
in float vHalfW;
in float vVis;
in vec2 vCssPos;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec4 uColor;
uniform int uChart;
uniform vec4 uUhp;

out vec4 o;
void main() {
  if (vVis <= 0.002) discard;
  float d = length(vLocalPx) - vHalfW;
  float cov = clamp(0.5 - d * uDpr, 0.0, 1.0);
  float rimCov = uChart == 3
    ? 1.0
    : (uChart == 1
      ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
      : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0));
  float a = cov * rimCov * uColor.a * vVis;
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

export const CONE_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec2 aCorner; // (-1,-1), (1,-1), (-1,1), (1,1)
layout(location=1) in vec4 aDot;    // (cxCss, cyCss, radiusPx, strokeW)
layout(location=2) in vec4 aFill;   // (r, g, b, a)
layout(location=3) in vec4 aStroke; // (r, g, b, a)
layout(location=4) in vec2 aShape;  // (order: 0 a dot, 2 a lens, n an n-gon; the angle its first corner points along, y down)

uniform vec2 uSize;
uniform float uDpr;

out vec2 vLocalPx;
out float vRad;
out float vStrokeW;
out vec2 vCssPos;
out vec4 vFill;
out vec4 vStroke;
out vec2 vShape;

void main() {
  // (a lens and a triangle reach 1.25 radii from the middle: marks.js)
  float pad = 1.3 * aDot.z + 0.5 * aDot.w + 1.0 / uDpr;
  vec2 off = aCorner * pad;
  vec2 pos = aDot.xy + off;
  vLocalPx = off;
  vRad = aDot.z;
  vStrokeW = aDot.w;
  vCssPos = pos;
  vFill = aFill;
  vStroke = aStroke;
  vShape = aShape;
  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

export const CONE_FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vLocalPx;
in float vRad;
in float vStrokeW;
in vec2 vCssPos;
in vec4 vFill;
in vec4 vStroke;
in vec2 vShape;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform int uChart;
uniform vec4 uUhp;
uniform float uClipRim;
uniform vec2 uFadeZ;

out vec4 o;
float hypEdgeFade() {
  if (uChart == 1 || uChart == 3 || !(uFadeZ.y > uFadeZ.x)) return 1.0;
  vec2 dd = (vCssPos - uCenter) / max(1.0, uRpx);
  float r2 = min(dot(dd, dd), 0.999999);
  float z = uChart == 2 ? inversesqrt(max(1e-6, 1.0 - r2)) : (1.0 + r2) / max(1e-6, 1.0 - r2);
  return 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, z);
}
// How far a pixel is outside the mark's shape (px; less than 0 inside): the shapes of marks.js, markShape. A dot;
// a lens between two parabolas (order 2); a regular polygon with a corner along the mark's angle.
float outside(vec2 p) {
  float n = vShape.x;
  if (n < 1.5) return length(p) - vRad;
  if (n < 2.5) {
    vec2 u = vec2(cos(vShape.y), sin(vShape.y));
    float s = dot(p, u), h = abs(dot(p, vec2(-u.y, u.x))), a1 = 1.25 * vRad, w = 0.95 * vRad;
    float f = h - 0.5 * w * (1.0 - (s * s) / (a1 * a1)), g = w * s / (a1 * a1);
    return f / sqrt(1.0 + g * g);
  }
  if (n >= 9.5) {
    float rOut = 1.12 * vRad, rIn = 0.62 * vRad;
    float r = length(p);
    return max(r - rOut, rIn - r);
  }
  float rr = vRad * (n < 3.5 ? 1.25 : 1.08), seg = 6.28318530718 / n;
  float b = mod(atan(p.y, p.x) - vShape.y, seg) - 0.5 * seg;
  return length(p) * cos(b) - rr * cos(3.14159265359 / n);
}
void main() {
  float dist = outside(vLocalPx) + vRad;
  float rimCov = (uChart == 3 || uClipRim < 0.5)
    ? 1.0
    : (uChart == 1
      ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
      : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0));
  if (rimCov <= 0.002) discard;
  float fillCov = clamp(0.5 - (dist - vRad) * uDpr, 0.0, 1.0) * vFill.a;
  vec4 outC = vec4(vFill.rgb * fillCov, fillCov);
  if (vStrokeW > 0.01 && vStroke.a > 0.01) {
    float sCov = clamp(0.5 - (abs(dist - vRad) - 0.5 * vStrokeW) * uDpr, 0.0, 1.0) * vStroke.a;
    outC = vec4(vStroke.rgb * sCov, sCov) + outC * (1.0 - sCov);
  }
  outC *= rimCov * hypEdgeFade();
  if (outC.a <= 0.002) discard;
  o = outC;
}`;

export const FUNNEL_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec2 aCorner; // (-1,-1), (1,-1), (-1,1), (1,1)
layout(location=1) in vec4 aNorm;   // (n0, n1, n2, showLevels); pre-rotated by uhpAngle for UHP
layout(location=2) in vec4 aCol;    // (r, g, b, tintAlpha)
layout(location=3) in vec4 aMeta;   // (selected, levelAlpha0, 0, 0)
layout(location=4) in vec4 aTint;   // (tintR, tintG, tintB, tintAlpha) linear-over-ground adjusted

uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform int uChart;
uniform vec4 uUhp; // (y0, S, cosA, sinA)

out vec2 vUv;
out vec2 vCssPos;
out vec4 vNorm;
out vec4 vCol;
out vec4 vMeta;
out vec4 vTint;

void main() {
  vec2 uv;
  vec2 pos;
  if (uChart == 1) {
    float a = aNorm.z - aNorm.y;
    if (a < -1e-4) {
      float uc = aNorm.x / a;
      float rc = -1.0 / a;
      float padPx = 3.5 + 1.0 / uDpr;
      float cxPx = uCenter.x + uUhp.y * uc;
      float rPx = uUhp.y * rc;
      vec2 lo = max(vec2(0.0), vec2(cxPx - rPx - padPx, uUhp.x - rPx - padPx));
      vec2 hi = min(uSize, vec2(cxPx + rPx + padPx, uUhp.x + padPx));
      hi = max(lo, hi);
      pos = mix(lo, hi, 0.5 * aCorner + 0.5);
    } else {
      pos = mix(vec2(0.0), uSize, 0.5 * aCorner + 0.5);
    }
    uv = vec2((pos.x - uCenter.x) / uUhp.y, (uUhp.x - pos.y) / uUhp.y);
  } else if (uChart == 2) {
    float pad = (3.5 + 1.0 / uDpr) / uRpx;
    vec2 lo = vec2(-1.0 - pad);
    vec2 hi = vec2(1.0 + pad);
    if (aNorm.z < 0.0) {
      float h2 = max(1e-8, dot(aNorm.xy, aNorm.xy));
      float sRad = sqrt(max(0.0, h2 - aNorm.z * aNorm.z));
      vec2 mid = (aNorm.z / h2) * aNorm.xy;
      vec2 halfT = (sRad / h2) * vec2(-aNorm.y, aNorm.x);
      vec2 e1 = mid + halfT;
      vec2 e2 = mid - halfT;
      vec2 cLo = min(e1, e2);
      vec2 cHi = max(e1, e2);
      if (aNorm.x <= aNorm.z) cHi.x = 1.0;
      if (-aNorm.x <= aNorm.z) cLo.x = -1.0;
      if (aNorm.y <= aNorm.z) cHi.y = 1.0;
      if (-aNorm.y <= aNorm.z) cLo.y = -1.0;
      lo = max(lo, cLo - vec2(pad));
      hi = min(hi, cHi + vec2(pad));
      hi = max(lo, hi);
    }
    uv = mix(lo, hi, 0.5 * aCorner + 0.5);
    pos = vec2(uCenter.x + uRpx * uv.x, uCenter.y - uRpx * uv.y);
  } else {
    float pad = (3.5 + 1.0 / uDpr) / uRpx;
    vec2 lo = vec2(-1.0 - pad);
    vec2 hi = vec2(1.0 + pad);
    if (aNorm.z < -1e-4) {
      vec2 C = aNorm.xy / aNorm.z;
      float Rc = -1.0 / aNorm.z;
      lo = max(lo, C - vec2(Rc + pad));
      hi = min(hi, C + vec2(Rc + pad));
    }
    uv = mix(lo, hi, 0.5 * aCorner + 0.5);
    pos = vec2(uCenter.x + uRpx * uv.x, uCenter.y - uRpx * uv.y);
  }
  vUv = uv;
  vCssPos = pos;
  vNorm = aNorm;
  vCol = aCol;
  vMeta = aMeta;
  vTint = aTint;
  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

const FUNNEL_DIST_GLSL = `
float funnelDist(vec2 uv, vec3 n, float s) {
  if (uChart == 1) {
    float a = n.z - n.y;
    float b = n.z + n.y;
    float Q = a * dot(uv, uv) - 2.0 * n.x * uv.x - 2.0 * s * uv.y + b;
    float denom = length(vec2(a * uv.x - n.x, a * uv.y - s)) + sqrt(1.0 + s * s);
    return Q / denom;
  }
  if (uChart == 2) {
    float L = n.z - dot(n.xy, uv);
    float r2 = dot(uv, uv);
    float isLevel = step(1e-6, s);
    float d0 = L / max(1e-6, length(n.xy));
    float F = L >= 0.0 ? (L * L - s * s * (1.0 - r2)) : (-L * L - s * s * max(0.0, 1.0 - r2));
    float ds = F / (2.0 * max(1e-5, length(s * s * uv - abs(L) * n.xy)));
    return mix(d0, ds, isLevel);
  }
  float q = n.z + s;
  float r2 = dot(uv, uv);
  float F = q * r2 - 2.0 * dot(n.xy, uv) + (n.z - s);
  float denom = length(q * uv - n.xy) + sqrt(1.0 + s * s);
  return F / denom;
}`;

export const FUNNEL_FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
in vec2 vCssPos;
in vec4 vNorm;
in vec4 vCol;
in vec4 vMeta;
in vec4 vTint;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uFadeZ;

out vec4 o;
` + FUNNEL_DIST_GLSL + `
float hypEdgeFade() {
  if (uChart == 1 || uChart == 3 || !(uFadeZ.y > uFadeZ.x)) return 1.0;
  vec2 dd = (vCssPos - uCenter) / max(1.0, uRpx);
  float r2 = min(dot(dd, dd), 0.999999);
  float z = uChart == 2 ? inversesqrt(max(1e-6, 1.0 - r2)) : (1.0 + r2) / max(1e-6, 1.0 - r2);
  return 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, z);
}
void main() {
  float rimCov = uChart == 1
    ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
    : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;
  float scalePx = uChart == 1 ? uUhp.y : uRpx;
  float sd0Px = funnelDist(vUv, vNorm.xyz, 0.0) * scalePx;
  float areaCov = clamp(0.5 + sd0Px * uDpr, 0.0, 1.0);
  float fillA = vTint.a * areaCov;
  vec4 outC = vec4(vTint.rgb * fillA, fillA);
  if (vNorm.w > 0.5) {
    const float SINH_L[6] = float[6](0.521095305, 1.175201194, 2.129279455, 3.626860408, 6.050204481, 10.017874927);
    const float FADE_L[6] = float[6](1.0, 0.74, 0.5476, 0.405224, 0.29986576, 0.221900662);
    for (int j = 0; j < 6; j++) {
      float dPx = abs(funnelDist(vUv, vNorm.xyz, SINH_L[j])) * scalePx;
      float lc = clamp(0.5 - (dPx - 0.5) * uDpr, 0.0, 1.0);
      float la = vMeta.y * FADE_L[j] * lc;
      outC = vec4(vCol.rgb * la, la) + outC * (1.0 - la);
    }
  }
  outC *= rimCov * hypEdgeFade();
  if (outC.a <= 0.002) discard;
  o = outC;
}`;

export const FUNNEL_CUFF_FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
in vec2 vCssPos;
in vec4 vNorm;
in vec4 vCol;
in vec4 vMeta;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec4 uHiCol;
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uFadeZ;

out vec4 o;
` + FUNNEL_DIST_GLSL + `
float hypEdgeFade() {
  if (uChart == 1 || uChart == 3 || !(uFadeZ.y > uFadeZ.x)) return 1.0;
  vec2 dd = (vCssPos - uCenter) / max(1.0, uRpx);
  float r2 = min(dot(dd, dd), 0.999999);
  float z = uChart == 2 ? inversesqrt(max(1e-6, 1.0 - r2)) : (1.0 + r2) / max(1e-6, 1.0 - r2);
  return 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, z);
}
void main() {
  float rimCov = uChart == 1
    ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
    : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;
  float scalePx = uChart == 1 ? uUhp.y : uRpx;
  float d0Px = abs(funnelDist(vUv, vNorm.xyz, 0.0)) * scalePx;
  vec4 outC = vec4(0.0);
  if (vMeta.x > 0.5) {
    float hiCov = clamp(0.5 - (d0Px - 3.0) * uDpr, 0.0, 1.0) * uHiCol.a;
    outC = vec4(uHiCol.rgb * hiCov, hiCov);
  }
  float cuffCov = clamp(0.5 - (d0Px - 0.8) * uDpr, 0.0, 1.0);
  outC = vec4(vCol.rgb * cuffCov, cuffCov) + outC * (1.0 - cuffCov);
  outC *= rimCov * hypEdgeFade();
  if (outC.a <= 0.002) discard;
  o = outC;
}`;

export const LINE_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec2 aCorner;   // (-1,-1), (1,-1), (-1,1), (1,1)
layout(location=1) in vec4 aP0;       // (n0, n1, n2, halfW); pre-rotated by uhpAngle for UHP
layout(location=2) in vec4 aEndA;     // (ax, ay, bx, by) in CSS px
layout(location=3) in vec4 aColor;    // (r, g, b, a)
layout(location=4) in vec4 aDash;     // (dashOn, dashOff, isSeg, clipRim)
layout(location=5) in vec4 aTip0;     // (tx, ty, r0sq, invSpanSq)
layout(location=6) in vec4 aTip1;     // (tx, ty, r0sq, invSpanSq)
layout(location=7) in vec2 aTipLeast; // (least0, least1)

uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform int uChart;
uniform vec4 uUhp;
uniform float uArcStrip;

out vec2 vUv;
out vec2 vCssPos;
out vec4 vP0;
out vec4 vEndA;
out vec4 vColor;
out vec4 vDash;
out vec4 vTip0;
out vec4 vTip1;
out vec2 vTipLeast;
out vec4 vArcInfo;
out vec2 vArcDir;

vec2 obbQuad(vec2 A, vec2 B, float padPx) {
  vec2 d = B - A;
  float len = length(d);
  vec2 t = len > 1e-5 ? d / len : vec2(1.0, 0.0);
  vec2 n = vec2(-t.y, t.x);
  return mix(A, B, 0.5 * aCorner.x + 0.5) + t * (aCorner.x * padPx) + n * (aCorner.y * padPx);
}

void main() {
  float padPx = aP0.w + 1.0 / uDpr;
  vec2 uv = vec2(0.0);
  vec2 pos = vec2(0.0);
  vec4 arcInfo = vec4(0.0);
  vec2 arcDir = vec2(0.0);

  if (uChart == 2 || uChart == 3) {
    pos = obbQuad(aEndA.xy, aEndA.zw, padPx);
  } else if (uChart == 1) {
    float a = aP0.z - aP0.y;
    if (abs(a) > 1e-4) {
      vec2 C = vec2(aP0.x / a, 0.0);
      float Rc = 1.0 / abs(a);
      float cxPx = uCenter.x + uUhp.y * C.x;
      float rPx = uUhp.y * Rc;
      if (aDash.z < 0.5) {
        if (uArcStrip > 0.5 && rPx > padPx + 2.0) {
          float uMin = (-padPx - uCenter.x) / uUhp.y;
          float uMax = (uSize.x + padPx - uCenter.x) / uUhp.y;
          float ang0 = acos(clamp((uMax - C.x) / Rc, -1.0, 1.0));
          float ang1 = acos(clamp((uMin - C.x) / Rc, -1.0, 1.0));
          float angExt = min(0.25, padPx / max(1.0, rPx));
          float a0 = max(0.0, ang0 - angExt);
          float a1 = min(3.14159265, ang1 + angExt);
          float dAng = a1 - a0;
          float halfStep = 0.5 * abs(dAng) / 8.0;
          float ang = mix(a0, a1, 0.5 * aCorner.x + 0.5);
          float rUse = aCorner.y > 0.0 ? ((rPx + padPx) / max(0.2, cos(halfStep))) : max(0.0, rPx - padPx);
          pos = vec2(cxPx + rUse * cos(ang), uUhp.x - rUse * sin(ang));
        } else {
          vec2 lo = max(vec2(0.0), vec2(cxPx - rPx - padPx, uUhp.x - rPx - padPx));
          vec2 hi = min(uSize, vec2(cxPx + rPx + padPx, uUhp.x + padPx));
          hi = max(lo, hi);
          pos = mix(lo, hi, 0.5 * aCorner + 0.5);
        }
        arcInfo = vec4(C, -1.0, 1.0);
        arcDir = vec2(0.0, 1.0);
      } else {
        vec2 pA = vec2(aEndA.x - uCenter.x, uUhp.x - aEndA.y) / uUhp.y;
        vec2 pB = vec2(aEndA.z - uCenter.x, uUhp.x - aEndA.w) / uUhp.y;
        vec2 uA = normalize(pA - C);
        vec2 uB = normalize(pB - C);
        vec2 sumU = uA + uB;
        float sumL = length(sumU);
        vec2 uM = sumL > 1e-4 ? sumU / sumL : uA;
        float th = sumL > 1e-4 ? dot(uA, uM) : -1.0;
        if (uArcStrip > 0.5 && rPx > padPx + 2.0 && sumL > 1e-4) {
          float angA = atan(uA.y, uA.x);
          float angB = atan(uB.y, uB.x);
          float dAng = angB - angA;
          if (dAng > 3.14159265) dAng -= 6.2831853;
          else if (dAng < -3.14159265) dAng += 6.2831853;
          float angExt = min(0.5, padPx / max(1.0, rPx)) * (dAng >= 0.0 ? 1.0 : -1.0);
          float halfStep = 0.5 * abs(dAng) / 8.0;
          float ang = mix(angA - angExt, angA + dAng + angExt, 0.5 * aCorner.x + 0.5);
          float rUse = aCorner.y > 0.0 ? ((rPx + padPx) / max(0.2, cos(halfStep))) : max(0.0, rPx - padPx);
          pos = vec2(cxPx + rUse * cos(ang), uUhp.x - rUse * sin(ang));
        } else {
          vec2 lo = min(pA, pB);
          vec2 hi = max(pA, pB);
          if (sumL > 1e-4) {
            if (uM.x >= th) hi.x = C.x + Rc;
            if (-uM.x >= th) lo.x = C.x - Rc;
            if (uM.y >= th) hi.y = C.y + Rc;
            if (-uM.y >= th) lo.y = C.y - Rc;
          } else {
            lo = C - vec2(Rc);
            hi = C + vec2(Rc);
          }
          vec2 loPx = max(vec2(0.0), vec2(uCenter.x + uUhp.y * lo.x - padPx, uUhp.x - uUhp.y * hi.y - padPx));
          vec2 hiPx = min(uSize, vec2(uCenter.x + uUhp.y * hi.x + padPx, uUhp.x - uUhp.y * lo.y + padPx));
          hiPx = max(loPx, hiPx);
          pos = mix(loPx, hiPx, 0.5 * aCorner + 0.5);
        }
        arcInfo = vec4(C, th, 1.0);
        arcDir = uM;
      }
      uv = vec2((pos.x - uCenter.x) / uUhp.y, (uUhp.x - pos.y) / uUhp.y);
    } else {
      pos = obbQuad(aEndA.xy, aEndA.zw, padPx + 4.0);
      uv = vec2((pos.x - uCenter.x) / uUhp.y, (uUhp.x - pos.y) / uUhp.y);
    }
  } else {
    if (abs(aP0.z) > 1e-4) {
      vec2 C = aP0.xy / aP0.z;
      float Rc = 1.0 / abs(aP0.z);
      float rPx = uRpx * Rc;
      vec2 pA = vec2(aEndA.x - uCenter.x, uCenter.y - aEndA.y) / uRpx;
      vec2 pB = vec2(aEndA.z - uCenter.x, uCenter.y - aEndA.w) / uRpx;
      vec2 uA = normalize(pA - C);
      vec2 uB = normalize(pB - C);
      vec2 sumU = uA + uB;
      float sumL = length(sumU);
      vec2 uM = sumL > 1e-4 ? sumU / sumL : uA;
      float th = sumL > 1e-4 ? dot(uA, uM) : -1.0;
      if (uArcStrip > 0.5 && rPx > padPx + 2.0 && sumL > 1e-4) {
        float angA = atan(uA.y, uA.x);
        float angB = atan(uB.y, uB.x);
        float dAng = angB - angA;
        if (dAng > 3.14159265) dAng -= 6.2831853;
        else if (dAng < -3.14159265) dAng += 6.2831853;
        float angExt = min(0.5, padPx / max(1.0, rPx)) * (dAng >= 0.0 ? 1.0 : -1.0);
        float halfStep = 0.5 * abs(dAng) / 8.0;
        float ang = mix(angA - angExt, angA + dAng + angExt, 0.5 * aCorner.x + 0.5);
        float rUse = aCorner.y > 0.0 ? ((rPx + padPx) / max(0.2, cos(halfStep))) : max(0.0, rPx - padPx);
        pos = vec2(uCenter.x + uRpx * C.x + rUse * cos(ang), uCenter.y - uRpx * C.y - rUse * sin(ang));
        uv = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
      } else {
        vec2 lo = min(pA, pB);
        vec2 hi = max(pA, pB);
        if (sumL > 1e-4) {
          if (uM.x >= th) hi.x = C.x + Rc;
          if (-uM.x >= th) lo.x = C.x - Rc;
          if (uM.y >= th) hi.y = C.y + Rc;
          if (-uM.y >= th) lo.y = C.y - Rc;
        } else {
          lo = C - vec2(Rc);
          hi = C + vec2(Rc);
        }
        float padUv = padPx / uRpx;
        lo = max(vec2(-1.0 - padUv), lo - vec2(padUv));
        hi = min(vec2(1.0 + padUv), hi + vec2(padUv));
        hi = max(lo, hi);
        uv = mix(lo, hi, 0.5 * aCorner + 0.5);
        pos = vec2(uCenter.x + uRpx * uv.x, uCenter.y - uRpx * uv.y);
      }
      arcInfo = vec4(C, th, 1.0);
      arcDir = uM;
    } else {
      pos = obbQuad(aEndA.xy, aEndA.zw, padPx + 0.5);
      uv = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
    }
  }

  vUv = uv;
  vCssPos = pos;
  vP0 = aP0;
  vEndA = aEndA;
  vColor = aColor;
  vDash = aDash;
  vTip0 = aTip0;
  vTip1 = aTip1;
  vTipLeast = aTipLeast;
  vArcInfo = arcInfo;
  vArcDir = arcDir;
  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

export const LINE_FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
in vec2 vCssPos;
in vec4 vP0;
in vec4 vEndA;
in vec4 vColor;
in vec4 vDash;
in vec4 vTip0;
in vec4 vTip1;
in vec2 vTipLeast;
in vec4 vArcInfo;
in vec2 vArcDir;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uFadeZ;

out vec4 o;
` + FUNNEL_DIST_GLSL + `
float hypEdgeFade() {
  if (uChart == 1 || uChart == 3 || !(uFadeZ.y > uFadeZ.x)) return 1.0;
  vec2 dd = (vCssPos - uCenter) / max(1.0, uRpx);
  float r2 = min(dot(dd, dd), 0.999999);
  float z = uChart == 2 ? inversesqrt(max(1e-6, 1.0 - r2)) : (1.0 + r2) / max(1e-6, 1.0 - r2);
  return 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, z);
}
void main() {
  float rimCov = (uChart == 3 || vDash.w < 0.5)
    ? 1.0
    : (uChart == 1
      ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
      : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0));
  if (rimCov <= 0.002) discard;

  float dPerp;
  float sPx = 0.0;
  if (uChart == 2 || uChart == 3) {
    vec2 pa = vCssPos - vEndA.xy;
    vec2 ba = vEndA.zw - vEndA.xy;
    float ba2 = max(1e-8, dot(ba, ba));
    float projT = dot(pa, ba);
    float uSeg = clamp(projT / ba2, 0.0, 1.0);
    dPerp = length(pa - ba * uSeg);
    if (vDash.x > 0.0) sPx = projT / sqrt(ba2);
  } else {
    float scalePx = uChart == 1 ? uUhp.y : uRpx;
    dPerp = abs(funnelDist(vUv, vP0.xyz, 0.0)) * scalePx;
    if (vDash.z > 0.5) {
      if (vArcInfo.w > 0.5) {
        vec2 uP = normalize(vUv - vArcInfo.xy);
        if (dot(uP, vArcDir) < vArcInfo.z) {
          dPerp = min(length(vCssPos - vEndA.xy), length(vCssPos - vEndA.zw));
        }
      } else {
        vec2 pa = vCssPos - vEndA.xy;
        vec2 ba = vEndA.zw - vEndA.xy;
        if (dot(pa, ba) < 0.0 || dot(vCssPos - vEndA.zw, -ba) < 0.0) {
          dPerp = min(length(pa), length(vCssPos - vEndA.zw));
        }
      }
    }
    if (vDash.x > 0.0) {
      if (vArcInfo.w > 0.5) {
        float Rc = uChart == 1 ? 1.0 / abs(vP0.z - vP0.y) : 1.0 / abs(vP0.z);
        vec2 uP = normalize(vUv - vArcInfo.xy);
        float dTheta = atan(vArcDir.x * uP.y - vArcDir.y * uP.x, dot(vArcDir, uP));
        sPx = Rc * scalePx * dTheta;
      } else {
        vec2 ba = vEndA.zw - vEndA.xy;
        float len = max(1e-5, length(ba));
        sPx = dot(vCssPos - vEndA.xy, ba / len);
      }
    }
  }

  float d;
  if (vDash.x > 0.0) {
    float period = vDash.x + vDash.y;
    float dt = abs(mod(sPx - 0.5 * vDash.x + 0.5 * period, period) - 0.5 * period) - 0.5 * vDash.x;
    d = length(vec2(max(0.0, dt), dPerp)) - vP0.w;
  } else {
    d = dPerp - vP0.w;
  }

  float cov = clamp(0.5 - d * uDpr, 0.0, 1.0);
  float fade = 1.0;
  if (vTip0.w > 0.0) {
    vec2 dp = vCssPos - vTip0.xy;
    fade = min(fade, clamp((dot(dp, dp) - vTip0.z) * vTip0.w, vTipLeast.x, 1.0));
  }
  if (vTip1.w > 0.0) {
    vec2 dp = vCssPos - vTip1.xy;
    fade = min(fade, clamp((dot(dp, dp) - vTip1.z) * vTip1.w, vTipLeast.y, 1.0));
  }
  float a = cov * rimCov * fade * vColor.a * hypEdgeFade();
  if (a <= 0.002) discard;
  o = vec4(vColor.rgb * a, a);
}`;

export const FLAT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
uniform vec2 uSize;
void main() {
  gl_Position = vec4((2.0 * aPos.x) / uSize.x - 1.0, 1.0 - (2.0 * aPos.y) / uSize.y, 0.0, 1.0);
}`;

export const FLAT_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 o;
void main() {
  o = vec4(uColor.rgb * uColor.a, uColor.a);
}`;

export const WEAVE_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec2 aStrip; // (u in [-1, 1], side in {-1, +1})
layout(location=1) in vec4 aBand;  // Hyp: (n0, n1, n2, half); Euclid: (p0, p1, t0, t1)
layout(location=2) in vec4 aSpan;  // UHP: (phi0, phi1, 0, 0); Euclid: (half, s0, s1, isSeg)

uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform int uChart;
uniform vec4 uUhp;
uniform float uHalfMul;
uniform float uHalfAdd;

out vec2 vUv;
out vec2 vCssPos;
out vec3 vN;
out float vSh;

void main() {
  vec2 pos;
  vec2 uv = vec2(0.0);
  vec3 vn = aBand.xyz;
  float vsh = 0.0;

  if (uChart == 3) {
    vec2 p0 = vec2(uCenter.x + uRpx * aBand.x, uCenter.y - uRpx * aBand.y);
    vec2 t = vec2(aBand.z, -aBand.w);
    vec2 nm = vec2(-t.y, t.x);
    float halfPx = (aSpan.x * uHalfMul + uHalfAdd) * uRpx;
    float padPx = halfPx + 1.5 / uDpr;
    float sAlong = mix(aSpan.y, aSpan.z, 0.5 * aStrip.x + 0.5) * uRpx;
    pos = p0 + t * sAlong + nm * (aStrip.y * padPx);
    vn = vec3(p0, halfPx);
    uv = t;
    vsh = aSpan.w;
  } else {
    float halfW = aBand.w * uHalfMul + uHalfAdd;
    float ch = cosh(halfW);
    float sh = sinh(halfW);
    vsh = sh;
    if (uChart == 1) {
      float a = vn.z - vn.y;
      float b = vn.z + vn.y;
      float padCss = 2.0 / uDpr + 2.5;
      if (aSpan.x > -50.0) {
        float absA = abs(a);
        float uc = vn.x / a;
        float rE = ch / absA;
        float alpha = atan(sh);
        float sgn = aStrip.y;
        float phi0 = sgn > 0.0 ? (aSpan.x - alpha) : aSpan.x;
        float phi1 = sgn > 0.0 ? (aSpan.y + alpha) : aSpan.y;
        float phi = mix(phi0, phi1, 0.5 * aStrip.x + 0.5);
        float rPx = uUhp.y * rE;
        float halfStep = 0.5 * abs(phi1 - phi0) / 16.0;
        float rUse = sgn > 0.0 ? ((rPx + padCss) / max(0.2, cos(halfStep))) : max(0.0, rPx - padCss);
        float cyPx = uUhp.x - sgn * uUhp.y * (sh / absA);
        pos = vec2(uCenter.x + uUhp.y * uc + rUse * cos(phi), cyPx - rUse * sin(phi));
      } else {
        float vTop = (uUhp.x + 12.0) / uUhp.y;
        float v = (0.5 * aStrip.x + 0.5) * vTop;
        float sg = vn.x >= 0.0 ? 1.0 : -1.0;
        float sv = aStrip.y * sh;
        float u = (b - 2.0 * sv * v + a * v * v) / (vn.x + sg * sqrt(max(0.0, 1.0 + 2.0 * a * sv * v - a * a * v * v)));
        pos = vec2(uCenter.x + uUhp.y * u - aStrip.y * sg * padCss, uUhp.x - uUhp.y * v);
      }
      uv = vec2((pos.x - uCenter.x) / uUhp.y, (uUhp.x - pos.y) / uUhp.y);
    } else {
      float h = sqrt(1.0 + vn.z * vn.z);
      vec3 p0 = vec3(vn.z * vn.x, vn.z * vn.y, 1.0 + vn.z * vn.z) / h;
      vec3 v = vec3(vn.y, -vn.x, 0.0) / h;
      float theta = aStrip.x * 1.57075;
      float cosT = cos(theta);
      float sinT = sin(theta);
      vec3 C3 = p0 + v * sinT;
      vec3 E3 = C3 * ch + (aStrip.y * sh * cosT) * vn;
      vec2 zC = uChart == 2 ? (C3.xy / C3.z) : (C3.xy / (cosT + C3.z));
      vec2 zE = uChart == 2 ? (E3.xy / E3.z) : (E3.xy / (cosT + E3.z));
      vec2 d = zE - zC;
      float dl = length(d);
      vec2 outDir = dl > 1e-5 ? (d / dl) : (aStrip.y * vn.xy / h);
      float padCss = 2.0 / uDpr + 0.006 * uRpx;
      pos = vec2(uCenter.x + uRpx * zE.x + outDir.x * padCss, uCenter.y - uRpx * zE.y - outDir.y * padCss);
      uv = vec2(pos.x - uCenter.x, uCenter.y - pos.y) / uRpx;
    }
  }
  vUv = uv;
  vCssPos = pos;
  vN = vn;
  vSh = vsh;
  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

export const WEAVE_FS = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
in vec2 vCssPos;
in vec3 vN;
in float vSh;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec4 uColor;
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uFadeZ;

out vec4 o;
` + FUNNEL_DIST_GLSL + `
float hypEdgeFade() {
  if (uChart == 1 || uChart == 3 || !(uFadeZ.y > uFadeZ.x)) return 1.0;
  vec2 dd = (vCssPos - uCenter) / max(1.0, uRpx);
  float r2 = min(dot(dd, dd), 0.999999);
  float z = uChart == 2 ? inversesqrt(max(1e-6, 1.0 - r2)) : (1.0 + r2) / max(1e-6, 1.0 - r2);
  return 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, z);
}
void main() {
  float rimCov = uChart == 3
    ? 1.0
    : (uChart == 1
      ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
      : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0));
  if (rimCov <= 0.002) discard;

  float sd;
  if (uChart == 3) {
    vec2 dp = vCssPos - vN.xy;
    vec2 nm = vec2(-vUv.y, vUv.x);
    sd = vN.z - abs(dot(dp, nm));
  } else if (uChart == 2) {
    float L = vN.z - dot(vN.xy, vUv);
    float r2 = dot(vUv, vUv);
    float s2 = vSh * vSh;
    float F = s2 * (1.0 - r2) - L * L;
    sd = (F / (2.0 * max(1e-5, length(L * vN.xy - s2 * vUv)))) * uRpx;
  } else {
    float scalePx = uChart == 1 ? uUhp.y : uRpx;
    sd = min(funnelDist(vUv, vN, -vSh), funnelDist(vUv, -vN, -vSh)) * scalePx;
  }
  float cov = clamp(0.5 + sd * uDpr, 0.0, 1.0);
  float a = cov * rimCov * uColor.a * hypEdgeFade();
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

export const COMMA_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 aPos;   // C * q in model space
layout(location=1) in vec3 aOut;   // C * (q + eps * nOut) for AA fringe
layout(location=2) in vec2 aMeta;  // (extrude: 0|1, edgeAlpha: 1|0)
layout(location=3) in vec3 aT0;
layout(location=4) in vec3 aT1;
layout(location=5) in vec3 aT2;

uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform int uChart;
uniform vec4 uUhp;

out float vAlpha;
out vec2 vCssPos;
` + PROJ_GLSL + `
void main() {
  mat3 T = mat3(aT0, aT1, aT2);
  float k0;
  vec2 P0 = proj(T * aPos, k0);
  vec2 pos = P0;
  if (aMeta.x > 0.5) {
    float k1;
    vec2 P1 = proj(T * aOut, k1);
    vec2 d = P1 - P0;
    float dl = length(d);
    if (dl > 1e-6) pos = P0 + (d / dl) * (0.65 / uDpr);
  }
  vAlpha = aMeta.y;
  vCssPos = pos;
  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

export const COMMA_FS = `#version 300 es
precision highp float;
precision highp int;
in float vAlpha;
in vec2 vCssPos;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec4 uColor;
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uFadeZ;

out vec4 o;
float hypEdgeFade() {
  if (uChart == 1 || uChart == 3 || !(uFadeZ.y > uFadeZ.x)) return 1.0;
  vec2 dd = (vCssPos - uCenter) / max(1.0, uRpx);
  float r2 = min(dot(dd, dd), 0.999999);
  float z = uChart == 2 ? inversesqrt(max(1e-6, 1.0 - r2)) : (1.0 + r2) / max(1e-6, 1.0 - r2);
  return 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, z);
}
void main() {
  float rimCov = uChart == 3
    ? 1.0
    : (uChart == 1
      ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
      : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0));
  float a = vAlpha * rimCov * uColor.a * hypEdgeFade();
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

export const KAGOME_POLY_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec2 aPos;
layout(location=1) in float aAlpha;

uniform vec2 uSize;
out float vAlpha;
out vec2 vCssPos;
void main() {
  vAlpha = aAlpha;
  vCssPos = aPos;
  gl_Position = vec4((2.0 * aPos.x) / uSize.x - 1.0, 1.0 - (2.0 * aPos.y) / uSize.y, 0.0, 1.0);
}`;

export const KAGOME_POLY_FS = `#version 300 es
precision highp float;
precision highp int;
in float vAlpha;
in vec2 vCssPos;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec4 uColor;
uniform int uChart;
uniform vec4 uUhp;
uniform vec2 uFadeZ;

out vec4 o;
float hypEdgeFade() {
  if (uChart == 1 || uChart == 3 || !(uFadeZ.y > uFadeZ.x)) return 1.0;
  vec2 dd = (vCssPos - uCenter) / max(1.0, uRpx);
  float r2 = min(dot(dd, dd), 0.999999);
  float z = uChart == 2 ? inversesqrt(max(1e-6, 1.0 - r2)) : (1.0 + r2) / max(1e-6, 1.0 - r2);
  return 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, z);
}
void main() {
  float rimCov = uChart == 3
    ? 1.0
    : (uChart == 1
      ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
      : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0));
  float a = vAlpha * rimCov * uColor.a * hypEdgeFade();
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

// Chart-aware 2-pass exact Lie-group flow blur for UHP (uChart == 1) and Klein disc (uChart == 2).
export const FLOW_CHART_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

export const FLOW_MAX_TAPS = 44;

export const FLOW_CHART_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform float uApplyRim;
uniform float uDpr;
uniform int uChart;      // 1: UHP, 2: Klein
uniform vec4 uRect;      // (cxL, gH - cyL, Rpx, 0) in Y-up CSS px
uniform vec4 uSrcRect;   // optional anchor rect for reprojection: (srcCx, gH - srcCy, srcRpx, active)
uniform vec4 uUhp;       // (gH - y0, S, cosA, sinA) in Y-up CSS px
uniform vec2 uCssSize;   // (gW, gH) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec4 uLabGen;    // (k, Re b, Im b, |b|^2 - k^2), per second
uniform vec2 uLabSpan;   // (tau0, tau1) in seconds
uniform vec4 uLabGate;   // (d0, d1, frameT, Rpx)
uniform int uTaps;
uniform vec2 uJit;       // (1: this pixel takes its moments at its own places along the way; the frame's turn, 0..63)
uniform int uFast;       // 1: use CPU-precomputed uTapsMat (PSL(2,R) for UHP, PSU(1,1) for Klein)
uniform vec4 uTapsMat[${FLOW_MAX_TAPS}];
out vec4 o;
${SRGB_LINEAR_GLSL}

vec4 labExp(float tau) {
  float d = uLabGen.w * tau * tau;
  float c, s;
  if (d > 1e-7) { float th = sqrt(d); c = cosh(th); s = sinh(th) / th; }
  else if (d < -1e-7) { float th = sqrt(-d); c = cos(th); s = sin(th) / th; }
  else { c = 1.0 + 0.5 * d; s = 1.0 + d / 6.0; }
  s *= tau;
  return vec4(c, s * uLabGen.x, s * uLabGen.y, s * uLabGen.z);
}

vec2 labApply(vec4 g, vec2 w) {
  float nr = g.x * w.x - g.y * w.y + g.z;
  float ni = g.x * w.y + g.y * w.x + g.w;
  float dr = g.z * w.x + g.w * w.y + g.x;
  float di = g.z * w.y - g.w * w.x - g.y;
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / max(1e-20, dr * dr + di * di);
}

vec2 uhpMobApply(vec4 m, vec2 z) {
  float dr = m.z * z.x + m.w;
  float di = m.z * z.y;
  float invD = 1.0 / max(1e-20, dr * dr + di * di);
  float nr = m.x * z.x + m.y;
  return vec2((nr * dr + m.x * z.y * di) * invD, z.y * invD);
}

vec2 discToChartCss(vec2 w) {
  if (uChart == 1) {
    vec2 wr = vec2(uUhp.z * w.x - uUhp.w * w.y, uUhp.w * w.x + uUhp.z * w.y);
    float d = max(1e-8, wr.x * wr.x + (1.0 - wr.y) * (1.0 - wr.y));
    vec2 uv = vec2(2.0 * wr.x, max(0.0, 1.0 - dot(wr, wr))) / d;
    return vec2(uRect.x, uUhp.x) + uv * uUhp.y;
  }
  vec2 q = (2.0 * w) / (1.0 + dot(w, w));
  return uRect.xy + q * uRect.z;
}

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  float invN = 1.0 / float(uTaps);
  // (where in each of the uTaps stretches of the way this pixel looks: the middle, or, in the one-pass blur, a place of
  // its own. See tapPhase in motion-60hz.js.)
  float ph = uJit.x > 0.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715)))) : 0.5;

  if (uFast == 1 && uLabGate.y <= 0.0) {
    vec2 invCss = 1.0 / uCssSize;
    if (uChart == 1) {
      vec2 uhp = (cssPos - vec2(uRect.x, uUhp.x)) / uUhp.y;
      if (uhp.y <= 0.0001) {
        o = encodeOut(sampleLin(uv0));
        return;
      }
      if (uJit.x > 0.5) {
        vec4 gs = labExp((uLabSpan.y - uLabSpan.x) * ph * invN);
        float pr = uUhp.z * gs.z - uUhp.w * gs.w;
        float pi = uUhp.w * gs.z + uUhp.z * gs.w;
        uhp = uhpMobApply(vec4(gs.x + pi, pr + gs.y, pr - gs.y, gs.x - pi), uhp);
      }
      vec4 acc = vec4(0.0);
      float wSum = 0.0;
      vec2 origin = vec2(uRect.x, uUhp.x);
      for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
        if (j >= uTaps) break;
        vec2 posj = origin + uhpMobApply(uTapsMat[j], uhp) * uUhp.y;
        if (posj.x >= 0.0 && posj.x <= uCssSize.x && posj.y >= uUhp.x && posj.y <= uCssSize.y) {
          acc += sampleLin(clamp(posj * invCss, vec2(0.0), vec2(1.0)));
          wSum += 1.0;
        }
      }
      o = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
      return;
    } else {
      vec2 q = (cssPos - uRect.xy) / uRect.z;
      float distRim = length(cssPos - uRect.xy) - uRect.z;
      float rimCov = uApplyRim > 0.5 ? clamp(0.5 - distRim * max(1.0, uDpr), 0.0, 1.0) : 1.0;
      if (uApplyRim > 0.5 && rimCov <= 0.002) {
        o = vec4(0.0);
        return;
      }
      float r2 = dot(q, q);
      if (r2 >= 0.9999) {
        if (uApplyRim <= 0.5) {
          o = uSrcRect.w > 0.5 ? vec4(0.0) : encodeOut(sampleLin(uv0));
          return;
        }
        q *= inversesqrt(r2) * 0.999;
        r2 = dot(q, q);
      }
      vec2 w = q / (1.0 + sqrt(max(0.0, 1.0 - r2)));
      if (uJit.x > 0.5) w = labApply(labExp((uLabSpan.y - uLabSpan.x) * ph * invN), w);
      vec2 srcCenter = uSrcRect.z > 0.0 ? uSrcRect.xy : uRect.xy;
      float srcR = uSrcRect.z > 0.0 ? uSrcRect.z : uRect.z;
      vec4 acc = vec4(0.0);
      for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
        if (j >= uTaps) break;
        vec2 wj = labApply(uTapsMat[j], w);
        vec2 posj = srcCenter + ((2.0 * wj) / (1.0 + dot(wj, wj))) * srcR;
        acc += sampleLin(clamp(posj * invCss, vec2(0.0), vec2(1.0)));
      }
      vec4 outCol = encodeOut(acc * invN);
      o = uApplyRim > 0.5 ? vec4(outCol.rgb * rimCov, outCol.a * rimCov) : outCol;
      return;
    }
  }

  vec2 w;
  float rimCovK = 1.0;
  if (uChart == 1) {
    vec2 uhp = (cssPos - vec2(uRect.x, uUhp.x)) / uUhp.y;
    if (uhp.y <= 0.0001) {
      o = encodeOut(sampleLin(uv0));
      return;
    }
    float d = uhp.x * uhp.x + (uhp.y + 1.0) * (uhp.y + 1.0);
    vec2 wr = vec2(2.0 * uhp.x, dot(uhp, uhp) - 1.0) / d;
    w = vec2(uUhp.z * wr.x + uUhp.w * wr.y, -uUhp.w * wr.x + uUhp.z * wr.y);
  } else {
    vec2 q = (cssPos - uRect.xy) / uRect.z;
    float distRimK = length(cssPos - uRect.xy) - uRect.z;
    rimCovK = uApplyRim > 0.5 ? clamp(0.5 - distRimK * max(1.0, uDpr), 0.0, 1.0) : 1.0;
    if (uApplyRim > 0.5 && rimCovK <= 0.002) {
      o = vec4(0.0);
      return;
    }
    float r2 = dot(q, q);
    if (r2 >= 0.9999) {
      if (uApplyRim <= 0.5) {
        o = encodeOut(sampleLin(uv0));
        return;
      }
      q *= inversesqrt(r2) * 0.999;
      r2 = dot(q, q);
    }
    w = q / (1.0 + sqrt(max(0.0, 1.0 - r2)));
  }

  float g = 1.0;
  if (uLabGate.y > 0.0) {
    vec2 p1 = discToChartCss(labApply(labExp(uLabGate.z), w));
    g = smoothstep(uLabGate.x, uLabGate.y, length(p1 - cssPos));
  }

  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
    if (j >= uTaps) break;
    float tau = mix(uLabSpan.x, uLabSpan.y, (float(j) + ph) * invN) * g;
    vec2 wj = labApply(labExp(tau), w);
    vec2 posj = discToChartCss(wj);
    if (uChart == 2 || (posj.x >= 0.0 && posj.x <= uCssSize.x && posj.y >= uUhp.x && posj.y <= uCssSize.y)) {
      acc += sampleLin(clamp(posj / uCssSize, vec2(0.0), vec2(1.0)));
      wSum += 1.0;
    }
  }
  vec4 finCol = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
  o = (uApplyRim > 0.5 && uChart == 2) ? vec4(finCol.rgb * rimCovK, finCol.a * rimCovK) : finCol;
}`;

export const FLOW_DISC_FAST_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform float uApplyRim;
uniform float uDpr;
uniform vec4 uRect;      // (cxL, gH - cyL, Rpx, 0) in Y-up CSS px
uniform vec4 uSrcRect;   // optional anchor rect for reprojection: (srcCx, gH - srcCy, srcRpx, active)
uniform vec2 uCssSize;   // (gW, gH) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec4 uLabGen;    // (k, Re b, Im b, |b|^2 - k^2)
uniform vec2 uLabSpan;   // (tau0, tau1)
uniform int uTaps;
uniform vec2 uJit;
uniform vec4 uTapsMat[${FLOW_MAX_TAPS}];
out vec4 o;
${SRGB_LINEAR_GLSL}

vec4 labExp(float tau) {
  float d = uLabGen.w * tau * tau;
  float c, s;
  if (d > 1e-7) { float th = sqrt(d); c = cosh(th); s = sinh(th) / th; }
  else if (d < -1e-7) { float th = sqrt(-d); c = cos(th); s = sin(th) / th; }
  else { c = 1.0 + 0.5 * d; s = 1.0 + d / 6.0; }
  s *= tau;
  return vec4(c, s * uLabGen.x, s * uLabGen.y, s * uLabGen.z);
}

vec2 labApply(vec4 g, vec2 w) {
  float nr = g.x * w.x - g.y * w.y + g.z;
  float ni = g.x * w.y + g.y * w.x + g.w;
  float dr = g.z * w.x + g.w * w.y + g.x;
  float di = g.z * w.y - g.w * w.x - g.y;
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / max(1e-20, dr * dr + di * di);
}

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  float distRim = length(cssPos - uRect.xy) - uRect.z;
  float rimCov = uApplyRim > 0.5 ? clamp(0.5 - distRim * max(1.0, uDpr), 0.0, 1.0) : 1.0;
  if (uApplyRim > 0.5 && rimCov <= 0.002) {
    o = vec4(0.0);
    return;
  }
  vec2 w = (cssPos - uRect.xy) / uRect.z;
  float wR2 = dot(w, w);
  float rimAlpha = 1.0;
  if (wR2 >= 0.9999) {
    if (uApplyRim <= 0.5) {
      if (wR2 >= 1.04) {
        o = uSrcRect.w > 0.5 ? vec4(0.0) : encodeOut(sampleLin(uv0));
        return;
      }
      rimAlpha = 1.0 - smoothstep(0.9999, 1.04, wR2);
    }
    w *= inversesqrt(wR2) * 0.999;
  }
  float invN = 1.0 / float(uTaps);
  if (uJit.x > 0.5) {
    float ph = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715))));
    w = labApply(labExp((uLabSpan.y - uLabSpan.x) * ph * invN), w);
  }
  vec2 invCss = 1.0 / uCssSize;
  vec2 uvOrigin = (uSrcRect.z > 0.0 ? uSrcRect.xy : uRect.xy) * invCss;
  vec2 uvScale = vec2(uSrcRect.z > 0.0 ? uSrcRect.z : uRect.z) * invCss;
  vec4 acc = vec4(0.0);
  for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
    if (j >= uTaps) break;
    vec2 wj = labApply(uTapsMat[j], w);
    acc += sampleLin(clamp(uvOrigin + wj * uvScale, vec2(0.0), vec2(1.0)));
  }
  vec4 blurLin = acc * invN;
  vec4 outCol = (uApplyRim <= 0.5 && rimAlpha < 0.999)
    ? encodeOut(mix(uSrcRect.w > 0.5 ? vec4(0.0) : sampleLin(uv0), blurLin, rimAlpha))
    : encodeOut(blurLin);
  o = uApplyRim > 0.5 ? vec4(outCol.rgb * rimCov, outCol.a * rimCov) : outCol;
}`;

export const FLOW_PLANE_FAST_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
uniform vec4 uRect;      // (cxL, gH - cyL, scalePx, latMode)
uniform vec2 uCssSize;   // (gW, gH) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec4 uLatE;      // (e1x, e1y, e2x, e2y) in Y-up CSS px
uniform vec4 uLatInv;    // 2x2 inverse of [e1 e2]
uniform int uTaps;
uniform vec2 uJit;
uniform int uPureTrans;  // 1: pure translation (uTapsMat[j].zw = css shift), 0: SE(2) (cos, sin, tx, ty) in model units
uniform vec4 uJitStep;   // pureTrans: (dx, dy, 0, 0) css shift per tap; rot: (2*k*dt, br, bi, dt)
uniform vec4 uTapsMat[${FLOW_MAX_TAPS}];
out vec4 o;
${SRGB_LINEAR_GLSL}

vec2 wrapPos(vec2 pos, float mode) {
  vec2 d = 0.5 * uCssSize - pos;
  if (mode > 1.5) {
    vec2 ij = floor(vec2(uLatInv.x * d.x + uLatInv.y * d.y, uLatInv.z * d.x + uLatInv.w * d.y) + 0.5);
    return pos + ij.x * uLatE.xy + ij.y * uLatE.zw;
  }
  if (mode > 0.5) {
    float e1Len2 = max(1e-6, dot(uLatE.xy, uLatE.xy));
    float i = floor(dot(d, uLatE.xy) / e1Len2 + 0.5);
    return pos + i * uLatE.xy;
  }
  return pos;
}

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  float mode = uRect.w;
  vec2 invCss = 1.0 / uCssSize;
  float invN = 1.0 / float(uTaps);
  float ph = uJit.x > 0.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715)))) : 0.0;
  vec4 acc = vec4(0.0);
  float wSum = 0.0;

  if (uPureTrans == 1) {
    vec2 basePos = cssPos + ph * uJitStep.xy;
    for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      vec2 pos = basePos + uTapsMat[j].zw;
      if (pos.x < 1.0 || pos.x > uCssSize.x - 1.0 || pos.y < 1.0 || pos.y > uCssSize.y - 1.0) {
        pos = wrapPos(pos, mode);
      }
      if (mode > 0.5 || (pos.x >= 0.0 && pos.x <= uCssSize.x && pos.y >= 0.0 && pos.y <= uCssSize.y)) {
        acc += sampleLin(clamp(pos * invCss, vec2(0.0), vec2(1.0)));
        wSum += 1.0;
      }
    }
  } else {
    vec2 w = (cssPos - uRect.xy) / uRect.z;
    if (uJit.x > 0.5) {
      float tau = ph * uJitStep.w;
      float th = ph * uJitStep.x;
      float c = cos(th), s = sin(th), A, B;
      if (abs(th) > 1e-4) { A = s / th; B = (1.0 - c) / th; }
      else { A = 1.0 - (th * th) / 6.0; B = 0.5 * th; }
      w = vec2(c * w.x - s * w.y, s * w.x + c * w.y) +
          tau * vec2(uJitStep.y * A - uJitStep.z * B, uJitStep.y * B + uJitStep.z * A);
    }
    for (int j = 0; j < ${FLOW_MAX_TAPS}; j++) {
      if (j >= uTaps) break;
      vec4 m = uTapsMat[j];
      vec2 wj = vec2(m.x * w.x - m.y * w.y + m.z, m.y * w.x + m.x * w.y + m.w);
      vec2 pos = uRect.xy + wj * uRect.z;
      if (pos.x < 1.0 || pos.x > uCssSize.x - 1.0 || pos.y < 1.0 || pos.y > uCssSize.y - 1.0) {
        pos = wrapPos(pos, mode);
      }
      if (mode > 0.5 || (pos.x >= 0.0 && pos.x <= uCssSize.x && pos.y >= 0.0 && pos.y <= uCssSize.y)) {
        acc += sampleLin(clamp(pos * invCss, vec2(0.0), vec2(1.0)));
        wSum += 1.0;
      }
    }
  }
  o = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
}`;

/** The half-plane's and the Klein disc's blur shader, as it is compiled (for the tests). */
export const FLOW_CHART_SHADER = FLOW_CHART_FS;
