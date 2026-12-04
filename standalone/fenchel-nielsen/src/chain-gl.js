// chain-gl.js — WebGL2 instanced ribbon renderer + 2-pass flow blur for hyperbolic Voronoi chainmail
// and 2D-uploaded prints on <canvas class="chain-gl">, supporting Poincaré disc, upper half-plane, and Klein disc.
//
// Inserts a WebGL2 canvas immediately before the 2D overlay canvas (#c2) inside .stage-disc and draws the chart
// ground plus every chainmail collar/rim tier in a handful of instanced triangle-strip draw calls, matching
// disc.js tier order, width scaling, dark borders, selection halos, and boundary clipping with analytic SDF antialiasing.
// When `motion` is provided (2-frame 60 Hz shutter), renders sharp into an FBO (or uploads a 2D print canvas) and
// applies the 2-pass exact Lie-group flow blur (`FLOW_HYP_FS` / `FLOW_CHART_FS` or periodic `FLOW_PLANE_FS`) to screen.

import { createFlowBlurPass, psuMaxTravel, eMaxTravelPx, genDelta } from '../../two-features-two-handles/src/motion-60hz.js';
import { subdivideH2 } from './smooth.js';
import { markRadius, marked, MARK_UNIT, MARK_FADE } from './marks.js';
import { chartGeom, project, scaleMax, markAngleChart } from './chart.js';

const GROUND_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const GROUND_FS = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec3 uGround;
uniform int uChart;
uniform vec4 uUhp; // (y0, S, cosA, sinA)
out vec4 o;
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float d = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
  float cov = clamp(0.5 - d * uDpr, 0.0, 1.0);
  if (cov <= 0.002) discard;
  o = vec4(uGround * cov, cov);
}`;

const PROJ_GLSL = `
vec2 proj(vec3 p, out float k) {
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

const RIBBON_VS = `#version 300 es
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
  float w = clamp(w0, 0.5, uWmax);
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
  vVis = smoothstep(1.05, 1.28, kWidth) * (uThin > 0.5 ? min(1.0, w0 / 0.5) : 1.0);
  vCssPos = pos;

  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

const RIBBON_FS = `#version 300 es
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
  float rimCov = uChart == 1
    ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
    : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0);
  float a = cov * rimCov * uColor.a * vVis;
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

const DOT_VS = `#version 300 es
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
  float w = clamp(w0, 0.5, uWmax);
  float add = max(uPass.x, w * uPass.y);
  if (uThin > 0.5 && uThin < 1.5) add = max(w * uPass.y, min(uPass.x, 0.55 * w0));
  float passW = w + add;
  float halfW = 0.5 * passW;
  float aaPad = halfW + 1.0 / uDpr;
  vec2 off = aCorner * aaPad;
  vec2 pos = P + off;
  vLocalPx = off;
  vHalfW = halfW;
  vVis = smoothstep(1.05, 1.28, k) * (uThin > 0.5 ? min(1.0, w0 / 0.5) : 1.0);
  vCssPos = pos;
  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

const DOT_FS = `#version 300 es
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
  float rimCov = uChart == 1
    ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
    : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0);
  float a = cov * rimCov * uColor.a * vVis;
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

const CONE_VS = `#version 300 es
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

const CONE_FS = `#version 300 es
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

out vec4 o;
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
  float rimCov = uChart == 1
    ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
    : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;
  float fillCov = clamp(0.5 - (dist - vRad) * uDpr, 0.0, 1.0) * vFill.a;
  vec4 outC = vec4(vFill.rgb * fillCov, fillCov);
  if (vStrokeW > 0.01 && vStroke.a > 0.01) {
    float sCov = clamp(0.5 - (abs(dist - vRad) - 0.5 * vStrokeW) * uDpr, 0.0, 1.0) * vStroke.a;
    outC = vec4(vStroke.rgb * sCov, sCov) + outC * (1.0 - sCov);
  }
  outC *= rimCov;
  if (outC.a <= 0.002) discard;
  o = outC;
}`;

const FUNNEL_VS = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec2 aCorner; // (-1,-1), (1,-1), (-1,1), (1,1)
layout(location=1) in vec4 aNorm;   // (n0, n1, n2, showLevels); pre-rotated by uhpAngle for UHP
layout(location=2) in vec4 aCol;    // (r, g, b, tintAlpha)
layout(location=3) in vec4 aMeta;   // (selected, levelAlpha0, 0, 0)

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

void main() {
  vec2 uv;
  vec2 pos;
  if (uChart == 1) {
    pos = mix(vec2(0.0), uSize, 0.5 * aCorner + 0.5);
    uv = vec2((pos.x - uCenter.x) / uUhp.y, (uUhp.x - pos.y) / uUhp.y);
  } else if (uChart == 2) {
    float pad = (3.5 + 1.0 / uDpr) / uRpx;
    uv = aCorner * (1.0 + pad);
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

const FUNNEL_FS = `#version 300 es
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
uniform int uChart;
uniform vec4 uUhp;

out vec4 o;
` + FUNNEL_DIST_GLSL + `
void main() {
  float rimCov = uChart == 1
    ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
    : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;
  float scalePx = uChart == 1 ? uUhp.y : uRpx;
  float sd0Px = funnelDist(vUv, vNorm.xyz, 0.0) * scalePx;
  float areaCov = clamp(0.5 + sd0Px * uDpr, 0.0, 1.0);
  float a = vCol.a * areaCov;
  if (vNorm.w > 0.5) {
    const float SINH_L[6] = float[6](0.521095305, 1.175201194, 2.129279455, 3.626860408, 6.050204481, 10.017874927);
    const float FADE_L[6] = float[6](1.0, 0.74, 0.5476, 0.405224, 0.29986576, 0.221900662);
    for (int j = 0; j < 6; j++) {
      float dPx = abs(funnelDist(vUv, vNorm.xyz, SINH_L[j])) * scalePx;
      float lc = clamp(0.5 - (dPx - 0.5) * uDpr, 0.0, 1.0);
      float la = vMeta.y * FADE_L[j] * lc;
      a = la + a * (1.0 - la);
    }
  }
  a *= rimCov;
  if (a <= 0.002) discard;
  o = vec4(vCol.rgb * a, a);
}`;

const FUNNEL_CUFF_FS = `#version 300 es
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

out vec4 o;
` + FUNNEL_DIST_GLSL + `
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
  outC *= rimCov;
  if (outC.a <= 0.002) discard;
  o = outC;
}`;

// Chart-aware 2-pass exact Lie-group flow blur for UHP (uChart == 1) and Klein disc (uChart == 2).
const FLOW_CHART_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const FLOW_CHART_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform int uChart;      // 1: UHP, 2: Klein
uniform vec4 uRect;      // (cxL, gH - cyL, Rpx, 0) in Y-up CSS px
uniform vec4 uUhp;       // (gH - y0, S, cosA, sinA) in Y-up CSS px
uniform vec2 uCssSize;   // (gW, gH) in CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform vec4 uLabGen;    // (k, Re b, Im b, |b|^2 - k^2), per second
uniform vec2 uLabSpan;   // (tau0, tau1) in seconds
uniform vec4 uLabGate;   // (d0, d1, frameT, Rpx)
uniform int uTaps;
uniform vec2 uJit;       // (1: this pixel takes its moments at its own places along the way; the frame's turn, 0..63)
out vec4 o;

vec4 sampleSrc(vec2 uv) {
  return texture(uSrc, uSrcFlipY > 0.5 ? vec2(uv.x, 1.0 - uv.y) : uv);
}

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
  vec2 w;
  if (uChart == 1) {
    vec2 uhp = (cssPos - vec2(uRect.x, uUhp.x)) / uUhp.y;
    if (uhp.y <= 0.0001) {
      o = sampleSrc(uv0);
      return;
    }
    float d = uhp.x * uhp.x + (uhp.y + 1.0) * (uhp.y + 1.0);
    vec2 wr = vec2(2.0 * uhp.x, dot(uhp, uhp) - 1.0) / d;
    w = vec2(uUhp.z * wr.x + uUhp.w * wr.y, -uUhp.w * wr.x + uUhp.z * wr.y);
  } else {
    vec2 q = (cssPos - uRect.xy) / uRect.z;
    float r2 = dot(q, q);
    if (r2 >= 0.9999) {
      o = sampleSrc(uv0);
      return;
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
  float invN = 1.0 / float(uTaps);
  // (where in each of the uTaps stretches of the way this pixel looks: the middle, or, in the one-pass blur, a place of
  // its own. See tapPhase in motion-60hz.js.)
  float ph = uJit.x > 0.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715)))) : 0.5;
  for (int j = 0; j < 16; j++) {
    if (j >= uTaps) break;
    float tau = mix(uLabSpan.x, uLabSpan.y, (float(j) + ph) * invN) * g;
    vec2 wj = labApply(labExp(tau), w);
    vec2 posj = discToChartCss(wj);
    if (uChart == 2 || (posj.x >= 0.0 && posj.x <= uCssSize.x && posj.y >= uUhp.x && posj.y <= uCssSize.y)) {
      acc += sampleSrc(clamp(posj / uCssSize, vec2(0.0), vec2(1.0)));
      wSum += 1.0;
    }
  }
  o = wSum > 0.0 ? acc / wSum : sampleSrc(uv0);
}`;

/** The half-plane's and the Klein disc's blur shader, as it is compiled (for the tests). */
export const FLOW_CHART_SHADER = FLOW_CHART_FS;

function parseHexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mixRgb(a, b, t) {
  return [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t];
}

function isCollapsedPoly(poly) {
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

function buildStripData(poly) {
  const m = poly.length;
  const open = !!poly.open;
  const pairs = open ? m : m + 1;
  const data = new Float32Array(pairs * 2 * 12);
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
  return { data, vertCount: pairs * 2 };
}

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

export function createChainGL(overlayCanvas) {
  if (typeof document === 'undefined' || !overlayCanvas) return null;
  const glCanvas = document.createElement('canvas');
  glCanvas.className = 'chain-gl';
  glCanvas.setAttribute('aria-hidden', 'true');
  glCanvas.style.visibility = 'hidden';
  if (overlayCanvas.parentElement) {
    overlayCanvas.parentElement.insertBefore(glCanvas, overlayCanvas);
  }

  let gl = null;
  try {
    gl = glCanvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false });
  } catch {
    gl = null;
  }
  if (!gl) {
    glCanvas.remove();
    return null;
  }

  let lost = false;
  let active = false;
  let ready = false;
  let lastArgs = null;

  const compile = (vsSrc, fsSrc) => {
    const prog = gl.createProgram();
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(vs, vsSrc); gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(vs) || 'vs');
    gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || 'fs');
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
    gl.deleteShader(vs); gl.deleteShader(fs);
    const u = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (info) u[info.name] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u };
  };

  let poolDpr = 1, blurScales = DRS_TIERS.slice(), sharpScales = DRS_TIERS.slice();
  let groundP, ribbonP, dotP, coneP, funnelP, funnelCuffP, flowChartP;
  let emptyVao, instVbo, dotVbo, dotVao, coneVbo, coneVao, funnelVbo, funnelVao;
  let flowBlur = null;
  const chartSlots = []; // Pre-allocated chart blur tiers (0: 1.0x, 1: 0.75x, 2: 0.55x)
  const chartUploadSlots = []; // Pre-allocated 2D chart upload slots
  const sharpDrsSlots = []; // Pre-allocated sharp-DRS slots (1: 0.75x, 2: 0.55x)
  let activeChartSlot = null;
  let chartSrcFlipped = false;
  let lastPreparedW = 0, lastPreparedH = 0, lastPreparedDpr = 0;
  let lastBlurActive = false, lastBlurTaps = 0, lastBlurPasses = 0, lastDrewCones = false, lastDrsScale = 1.0;
  let lastBlurJitter = false;       // (did the last one-pass blur take its moments each pixel its own way? motion-60hz.js, 4)
  let lastPxPerCss = 0;             // (how many pixels to the CSS pixel the last picture was drawn at, before any blur)
  let instBuf = new Float32Array(256 * 9);
  let loInstBuf = new Float32Array(256 * 9);
  const CONE_FLOATS = 14;               // (a mark: where, how large, its rim; its fill; its rim's colour; its order and angle)
  let coneBuf = new Float32Array(256 * CONE_FLOATS);
  let funnelBuf = new Float32Array(64 * 12);
  const polyCache = new Map();
  let lastCollarRef = null;

  function makeChartTex(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return tex;
  }

  function ensureChartSlot(arr, idx, w, h, withTmp = true) {
    const rw = Math.max(2, w | 0);
    const rh = Math.max(2, h | 0);
    let slot = arr[idx];
    if (!slot) {
      slot = {
        sharpFbo: gl.createFramebuffer(),
        tmpFbo: withTmp ? gl.createFramebuffer() : null,
        sharpTex: null,
        tmpTex: null,
        w: 0,
        h: 0,
      };
      arr[idx] = slot;
    }
    if (slot.sharpTex && (!withTmp || slot.tmpTex) && slot.w === rw && slot.h === rh) return slot;
    if (slot.sharpTex) gl.deleteTexture(slot.sharpTex);
    if (slot.tmpTex) gl.deleteTexture(slot.tmpTex);
    slot.w = rw;
    slot.h = rh;
    slot.sharpTex = makeChartTex(rw, rh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, slot.sharpFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.sharpTex, 0);
    if (withTmp) {
      slot.tmpTex = makeChartTex(rw, rh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, slot.tmpFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.tmpTex, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return slot;
  }

  function ensureDrsPools(wPx, hPx, dpr = poolDpr) {
    if (wPx < 2 || hPx < 2) return;
    if (lastPreparedW === wPx && lastPreparedH === hPx && lastPreparedDpr === dpr) return;
    lastPreparedW = wPx;
    lastPreparedH = hPx;
    lastPreparedDpr = dpr;
    poolDpr = dpr;
    const blurCap = blurCapOf(wPx, hPx);
    blurScales = DRS_TIERS.map((_, i) => tierScaleOf(i, dpr, blurCap));
    sharpScales = DRS_TIERS.map((_, i) => tierScaleOf(i, dpr));
    if (flowBlur && flowBlur.prepareTiers) {
      flowBlur.prepareTiers(wPx, hPx, blurScales, BLUR_MAX_SIDE);
    }
    for (let i = 0; i < DRS_TIERS.length; i++) {
      ensureChartSlot(chartSlots, i, Math.round(wPx * blurCap * blurScales[i]), Math.round(hPx * blurCap * blurScales[i]), true);
      // (a tier that takes nothing off the picture needs no target of its own: the picture is drawn to the screen)
      if (i > 0 && sharpScales[i] < 1) {
        ensureChartSlot(sharpDrsSlots, i, Math.round(wPx * sharpScales[i]), Math.round(hPx * sharpScales[i]), false);
      }
    }
  }

  function ensureChartTargets(w, h) {
    activeChartSlot = ensureChartSlot(chartSlots, 0, w, h, true);
    return activeChartSlot;
  }

  function beginChartSharp(w, h, slot = null) {
    const s = slot || ensureChartTargets(w, h);
    activeChartSlot = s;
    chartSrcFlipped = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.sharpFbo);
    gl.viewport(0, 0, s.w, s.h);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return s;
  }

  function uploadChartCanvas(sourceCanvas) {
    if (!sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) return false;
    const sw = Math.max(2, sourceCanvas.width | 0);
    const sh = Math.max(2, sourceCanvas.height | 0);
    let idx = chartUploadSlots.findIndex((s) => s && s.w === sw && s.h === sh);
    if (idx < 0) idx = chartUploadSlots.length < 4 ? chartUploadSlots.length : 0;
    const s = ensureChartSlot(chartUploadSlots, idx, sw, sh, true);
    activeChartSlot = s;
    chartSrcFlipped = true;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.sharpTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return true;
  }

  // (the one-pass blur takes each pixel's moments at places of its own, another set each frame: motion-60hz.js, 4)
  let jitTurn = 0;
  function runChartBlurPass(srcTex, dstFbo, dstW, dstH, { G, gW, gH, motion, tau0, tau1, taps, srcFlipY, jit = false }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(flowChartP.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    const u = flowChartP.u;
    gl.uniform1i(u.uSrc, 0);
    gl.uniform1f(u.uSrcFlipY, srcFlipY ? 1.0 : 0.0);
    gl.uniform1i(u.uChart, G.chartId);
    gl.uniform4f(u.uRect, G.cx, gH - G.cy, G.Rpx, 0);
    gl.uniform4f(u.uUhp, gH - G.y0, G.S, G.cosA, G.sinA);
    gl.uniform2f(u.uCssSize, gW, gH);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    const X = motion.X;
    gl.uniform4f(u.uLabGen, X.k || 0, X.br || 0, X.bi || 0, genDelta(X));
    gl.uniform2f(u.uLabSpan, tau0, tau1);
    const gate = motion.gate > 0 ? motion.gate : 0;
    gl.uniform4f(u.uLabGate, gate, gate > 0 ? 2 * gate : 0, motion.frameT || (1 / 60), G.Rpx);
    gl.uniform1i(u.uTaps, taps);
    if (u.uJit) { if (jit) jitTurn = (jitTurn + 1) & 63; gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function applyChartBlur({ G, gW, gH, dstW, dstH, motion }) {
    const s = activeChartSlot || chartSlots[0];
    if (!flowChartP || !s || !s.sharpTex || !s.tmpTex || !motion || !(motion.open > 0)) return false;
    const frameT = motion.frameT || (1 / 60);
    const open = motion.open;
    if (motion.passes === 1) {
      const taps = Math.max(4, Math.min(12, motion.taps || 8));
      runChartBlurPass(s.sharpTex, null, dstW, dstH, {
        G, gW, gH, motion, tau0: 0, tau1: open, taps, srcFlipY: chartSrcFlipped ? 1 : 0, jit: motion.jitter !== false,
      });
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return { passes: 1, taps, jitter: motion.jitter !== false };
    }
    const taps = Math.max(4, Math.min(16, motion.taps || (open > 1.5 * frameT ? 12 : 8)));
    const half = open / (2 * taps);
    runChartBlurPass(s.sharpTex, s.tmpFbo, s.w, s.h, {
      G, gW, gH, motion, tau0: 0, tau1: open, taps, srcFlipY: chartSrcFlipped ? 1 : 0,
    });
    runChartBlurPass(s.tmpTex, null, dstW, dstH, {
      G, gW, gH, motion, tau0: -half, tau1: half, taps, srcFlipY: 0,
    });
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { passes: 2, taps };
  }

  function setChartUniforms(u, G) {
    if (u.uChart !== undefined && u.uChart !== null) gl.uniform1i(u.uChart, G.chartId);
    if (u.uUhp !== undefined && u.uUhp !== null) gl.uniform4f(u.uUhp, G.y0, G.S, G.cosA, G.sinA);
  }

  function initResources() {
    groundP = compile(GROUND_VS, GROUND_FS);
    ribbonP = compile(RIBBON_VS, RIBBON_FS);
    dotP = compile(DOT_VS, DOT_FS);
    coneP = compile(CONE_VS, CONE_FS);
    funnelP = compile(FUNNEL_VS, FUNNEL_FS);
    funnelCuffP = compile(FUNNEL_VS, FUNNEL_CUFF_FS);
    flowChartP = compile(FLOW_CHART_VS, FLOW_CHART_FS);

    emptyVao = gl.createVertexArray();
    instVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, instBuf.byteLength, gl.DYNAMIC_DRAW);

    dotVao = gl.createVertexArray();
    gl.bindVertexArray(dotVao);
    dotVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 3, gl.FLOAT, false, 36, k * 12);
      gl.vertexAttribDivisor(1 + k, 1);
    }

    coneVao = gl.createVertexArray();
    gl.bindVertexArray(coneVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    coneVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
    gl.bufferData(gl.ARRAY_BUFFER, coneBuf.byteLength, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, CONE_FLOATS * 4, k * 16);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, CONE_FLOATS * 4, 48);
    gl.vertexAttribDivisor(4, 1);

    funnelVao = gl.createVertexArray();
    gl.bindVertexArray(funnelVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    funnelVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, funnelVbo);
    gl.bufferData(gl.ARRAY_BUFFER, funnelBuf.byteLength, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, 48, k * 16);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    gl.bindVertexArray(null);

    flowBlur = createFlowBlurPass(gl);
    chartSlots.length = 0;
    chartUploadSlots.length = 0;
    sharpDrsSlots.length = 0;
    activeChartSlot = null;
    chartSrcFlipped = false;
    lastPreparedW = 0;
    lastPreparedH = 0;

    // Warm up funnel and chart flow-blur PSOs at init so Safari Metal / ANGLE never stalls on first frame
    const warmSlot = ensureChartTargets(2, 2);
    const warmG = chartGeom('disc', 2, 2, 0);
    beginChartSharp(2, 2, warmSlot);
    funnelBuf[0] = 1; funnelBuf[1] = 0; funnelBuf[2] = 0; funnelBuf[3] = 1;
    funnelBuf[4] = 0.5; funnelBuf[5] = 0.5; funnelBuf[6] = 0.5; funnelBuf[7] = 0.1;
    funnelBuf[8] = 1; funnelBuf[9] = 0.42; funnelBuf[10] = 0; funnelBuf[11] = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, funnelVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, funnelBuf.subarray(0, 12));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(funnelVao);
    for (const progObj of [funnelP, funnelCuffP]) {
      gl.useProgram(progObj.prog);
      gl.uniform2f(progObj.u.uSize, 2, 2);
      gl.uniform2f(progObj.u.uCenter, 1, 1);
      gl.uniform1f(progObj.u.uRpx, 1);
      gl.uniform1f(progObj.u.uDpr, 1);
      setChartUniforms(progObj.u, warmG);
      if (progObj.u.uHiCol) gl.uniform4f(progObj.u.uHiCol, 1, 0.8, 0, 0.95);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
    }
    const warmMotion = { X: { k: 0, br: 0, bi: 0 }, gate: 0, frameT: 1 / 60 };
    for (const ch of ['uhp', 'klein']) {
      runChartBlurPass(warmSlot.sharpTex, warmSlot.tmpFbo, 2, 2, {
        G: chartGeom(ch, 2, 2, 0), gW: 2, gH: 2, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0,
      });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    polyCache.clear();
    lastCollarRef = null;
    lastBlurActive = false;
    lastBlurTaps = 0;
    lastBlurPasses = 0;
    lastDrewCones = false;
    lastDrsScale = 1.0;
    ready = true;
  }

  try {
    initResources();
  } catch {
    glCanvas.remove();
    return null;
  }

  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    ready = false;
    active = false;
    glCanvas.style.visibility = 'hidden';
  });
  glCanvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    try { initResources(); } catch { ready = false; }
  });

  function clearPolyCache() {
    for (const entry of polyCache.values()) {
      if (entry.lo) {
        if (entry.lo.vao) gl.deleteVertexArray(entry.lo.vao);
        if (entry.lo.vbo) gl.deleteBuffer(entry.lo.vbo);
      }
      if (entry.hi) {
        if (entry.hi.vao) gl.deleteVertexArray(entry.hi.vao);
        if (entry.hi.vbo) gl.deleteBuffer(entry.hi.vbo);
      }
    }
    polyCache.clear();
  }

  function createStripVao(poly) {
    const { data, vertCount } = buildStripData(poly);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = 48;
    for (let k = 0; k < 4; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 3, gl.FLOAT, false, stride, k * 12);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(4 + k);
      gl.vertexAttribPointer(4 + k, 3, gl.FLOAT, false, 36, k * 12);
      gl.vertexAttribDivisor(4 + k, 1);
    }
    gl.bindVertexArray(null);
    return { vao, vbo, vertCount };
  }

  function getPolyEntry(poly) {
    let entry = polyCache.get(poly);
    if (entry) return entry;
    if (isCollapsedPoly(poly)) {
      entry = { collapsed: true, pt: poly[0] };
      polyCache.set(poly, entry);
      return entry;
    }
    const lo = createStripVao(poly);
    const sub = subdivideH2(poly);
    let hi = null;
    let hiFactor = 0;
    if (sub.sub) {
      hi = createStripVao(sub.pts);
      hiFactor = 2.0 * Math.exp(Math.acosh(Math.max(1, sub.maxZ))) * sub.maxDs;
    }
    entry = { collapsed: false, lo, hi, hiFactor };
    polyCache.set(poly, entry);
    return entry;
  }

  function ensureInstCap(count) {
    const need = count * 9;
    if (need <= instBuf.length) return;
    let next = instBuf.length;
    while (next < need) next *= 2;
    instBuf = new Float32Array(next);
    loInstBuf = new Float32Array(next);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, instBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function ensureConeCap(count) {
    const need = count * CONE_FLOATS;
    if (need <= coneBuf.length) return;
    let next = coneBuf.length;
    while (next < need) next *= 2;
    coneBuf = new Float32Array(next);
    gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
    gl.bufferData(gl.ARRAY_BUFFER, coneBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function ensureFunnelCap(count) {
    const need = count * 12;
    if (need <= funnelBuf.length) return;
    let next = funnelBuf.length;
    while (next < need) next *= 2;
    funnelBuf = new Float32Array(next);
    gl.bindBuffer(gl.ARRAY_BUFFER, funnelVbo);
    gl.bufferData(gl.ARRAY_BUFFER, funnelBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function safeHexRgb(hex, fallback) {
    if (typeof hex === 'string' && hex.length >= 7 && hex[0] === '#') return parseHexRgb(hex);
    return fallback;
  }

  function resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx) {
    const G = chartGeom(chart, W, H, uhpAngle);
    if (cx !== undefined || cy !== undefined || Rpx !== undefined) {
      return {
        ...G,
        cx: cx ?? G.cx,
        cy: cy ?? G.cy,
        Rpx: Rpx ?? G.Rpx,
      };
    }
    return G;
  }

  function drawFrame(args) {
    if (!ready || lost) return false;
    const {
      W, H, dpr, cx, cy, Rpx, ground, edge, dark, ribbon, collar, byF, rims, colors, selC, n,
      motion = null, cones = null, mark = null, ink = null, funnels = null, orders = null, frames = null, markUnit = null,
      chart = 'disc', uhpAngle = 0, lod = 0, drsTier = 0,
    } = args;
    const G = resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx);
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    if (glCanvas.width !== wPx || glCanvas.height !== hPx) {
      glCanvas.width = wPx;
      glCanvas.height = hPx;
    }
    ensureDrsPools(wPx, hPx, dpr);
    if (!active) {
      glCanvas.style.visibility = '';
      active = true;
    }
    if (lastCollarRef !== collar) {
      clearPolyCache();
      lastCollarRef = collar;
    }

    const tierIdx = drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : 0;
    const travelScale = G.chartId === 1 ? G.S : G.Rpx;
    const blurCapable = G.chartId === 0 ? !!(flowBlur && flowBlur.isReady()) : !!flowChartP;
    const useBlur = !!(motion && motion.open > 0 && blurCapable && psuMaxTravel(motion.X, motion.open) * travelScale >= 0.35);

    let targetW = wPx;
    let targetH = hPx;
    let sharpDrsSlot = null;
    if (useBlur) {
      if (G.chartId === 0) {
        const sz = flowBlur.beginSharpTier(tierIdx);
        if (sz) { targetW = sz.w; targetH = sz.h; }
        else flowBlur.beginSharp(wPx, hPx);
      } else {
        const slot = chartSlots[tierIdx] || chartSlots[0];
        const s = beginChartSharp(wPx, hPx, slot);
        targetW = s.w; targetH = s.h;
      }
    } else if (tierIdx > 0 && sharpScales[tierIdx] < 1 && sharpDrsSlots[tierIdx]) {
      sharpDrsSlot = sharpDrsSlots[tierIdx];
      targetW = sharpDrsSlot.w;
      targetH = sharpDrsSlot.h;
      gl.bindFramebuffer(gl.FRAMEBUFFER, sharpDrsSlot.sharpFbo);
      gl.viewport(0, 0, targetW, targetH);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    const fboDpr = dpr * (targetW / wPx);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    // 1. Ground region (disc / Klein disc / upper half-plane)
    const gRgb = parseHexRgb(ground);
    gl.disable(gl.BLEND);
    gl.useProgram(groundP.prog);
    gl.bindVertexArray(emptyVao);
    gl.uniform2f(groundP.u.uSize, W, H);
    gl.uniform2f(groundP.u.uInvPxScale, W / targetW, H / targetH);
    gl.uniform2f(groundP.u.uCenter, G.cx, G.cy);
    gl.uniform1f(groundP.u.uRpx, G.Rpx);
    gl.uniform1f(groundP.u.uDpr, fboDpr);
    gl.uniform3f(groundP.u.uGround, gRgb[0], gRgb[1], gRgb[2]);
    setChartUniforms(groundP.u, G);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Open funnels (tint + 6 hypercycle curves) under the ribbons, and pack instances once for cuffs on top
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const edgeRgb = parseHexRgb(edge);
    const hiCol = dark ? [1, 214 / 255, 64 / 255, 0.9] : [1, 196 / 255, 0, 0.95];

    let funnelCount = 0;
    if (funnels && funnels.length) {
      ensureFunnelCap(funnels.length);
      const baseTint = dark ? 0.16 : 0.1;
      const baseLevel = dark ? 0.5 : 0.42;
      for (let i = 0; i < funnels.length; i++) {
        const l = funnels[i];
        const fn = l.n;
        let nx = fn[0], ny = fn[1], nz = fn[2];
        let showLevels = 0;
        if (G.chartId === 1) {
          nx = G.cosA * fn[0] - G.sinA * fn[1];
          ny = G.sinA * fn[0] + G.cosA * fn[1];
          const a = nz - ny;
          const rhoUhp = G.S / Math.max(1e-9, Math.abs(a));
          if (a < 0 && rhoUhp < 1.5) continue;
          showLevels = rhoUhp >= 30 || a >= 0 ? 1 : 0;
        } else if (G.chartId === 2) {
          const rho = G.Rpx / Math.max(1e-9, Math.hypot(nx, ny));
          if (rho < 1.5 && nz < 0) continue;
          showLevels = rho >= 30 || nz >= 0 ? 1 : 0;
        } else {
          const rho = G.Rpx / Math.max(1e-9, Math.abs(nz));
          if (rho < 1.5 && nz < 0) continue;
          showLevels = rho >= 30 || nz >= 0 ? 1 : 0;
        }
        const on = selC.has(l.f);
        const fc = safeHexRgb(colors[l.f], gRgb);
        const o = funnelCount * 12;
        funnelBuf[o] = nx;
        funnelBuf[o + 1] = ny;
        funnelBuf[o + 2] = nz;
        funnelBuf[o + 3] = showLevels;
        funnelBuf[o + 4] = fc[0];
        funnelBuf[o + 5] = fc[1];
        funnelBuf[o + 6] = fc[2];
        funnelBuf[o + 7] = baseTint * (on ? 2 : 1);
        funnelBuf[o + 8] = on ? 1 : 0;
        funnelBuf[o + 9] = baseLevel;
        funnelBuf[o + 10] = 0;
        funnelBuf[o + 11] = 0;
        funnelCount++;
      }
      if (funnelCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, funnelVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, funnelBuf.subarray(0, funnelCount * 12));
        gl.useProgram(funnelP.prog);
        gl.bindVertexArray(funnelVao);
        gl.uniform2f(funnelP.u.uSize, W, H);
        gl.uniform2f(funnelP.u.uCenter, G.cx, G.cy);
        gl.uniform1f(funnelP.u.uRpx, G.Rpx);
        gl.uniform1f(funnelP.u.uDpr, fboDpr);
        setChartUniforms(funnelP.u, G);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, funnelCount);
      }
    }

    // 3. Chainmail ribbons tier by tier (last cone point lowest)
    const hasRims = !!(rims && rims.length);
    const cullPxMin = 0.9 + 1.8 * lod;
    const hiPxMin = 1.8 + 2.4 * lod;
    const isDisc = G.chartId === 0;

    let rimByF = null;
    if (hasRims) {
      rimByF = Array.from({ length: n }, () => []);
      for (let i = 0; i < rims.length; i++) {
        const r = rims[i];
        if (r && r.f >= 0 && r.f < n) rimByF[r.f].push(r);
      }
    }

    for (let f = n - 1; f >= 0; f--) {
      const got = collar[f];
      if (!got) continue;
      const strands = got.strands ? got : [got];
      const baseList = byF[f] || [];
      const extraList = rimByF ? rimByF[f] : null;
      const totalAt = baseList.length + (extraList ? extraList.length : 0);
      if (!totalAt) continue;

      const activeStrands = [];
      for (let si = 0; si < strands.length; si++) {
        const poly = strands[si];
        const minLen = got.strands && poly && poly.open ? 2 : 3;
        if (!poly || poly.length < minLen) continue;
        const entry = getPolyEntry(poly);
        const reach = Number.isFinite(poly.reach) ? poly.reach : got.reach;
        const cullReach = !poly.open && Number.isFinite(reach) ? 2.0 * Math.exp(reach) : 0;
        activeStrands.push({ poly, entry, cullReach });
      }
      if (!activeStrands.length) continue;

      const colRgb = parseHexRgb(colors[f]);
      const borderRgb = mixRgb(colRgb, edgeRgb, 0.62);
      const drawBatchPass = (poly, entry, geom, instCount, minAdd, mulAdd, r, g, b, a, uploadBuf, thin = 0) => {
        if (uploadBuf) {
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, uploadBuf);
        }
        const progObj = entry.collapsed ? dotP : ribbonP;
        gl.useProgram(progObj.prog);
        gl.bindVertexArray(entry.collapsed ? dotVao : geom.vao);
        gl.uniform2f(progObj.u.uSize, W, H);
        gl.uniform2f(progObj.u.uCenter, G.cx, G.cy);
        gl.uniform1f(progObj.u.uRpx, G.Rpx);
        gl.uniform1f(progObj.u.uDpr, fboDpr);
        gl.uniform1f(progObj.u.uRib2, (poly.rib || ribbon) * 2);
        gl.uniform1f(progObj.u.uWmax, poly.wmax || 11.0);
        setChartUniforms(progObj.u, G);
        if (entry.collapsed) {
          gl.uniform3f(progObj.u.uPt, entry.pt[0], entry.pt[1], entry.pt[2]);
        }
        gl.uniform2f(progObj.u.uPass, minAdd, mulAdd);
        if (progObj.u.uThin) gl.uniform1f(progObj.u.uThin, poly.fine ? thin : 0);
        gl.uniform4f(progObj.u.uColor, r, g, b, a);
        if (entry.collapsed) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instCount);
        else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, geom.vertCount, instCount);
      };

      const packForStrand = (sInfo) => {
        ensureInstCap(totalAt);
        const { cullReach, entry } = sInfo;
        let hiCount = 0;
        let loCount = 0;
        const packList = (list) => {
          for (let i = 0; i < list.length; i++) {
            const c = list[i];
            const sm = c.p ? (isDisc ? G.Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : G.Rpx;
            if (cullReach > 0 && c.p && cullReach * sm < cullPxMin) continue;
            const useHi = !!(entry.hi && (!c.p || entry.hiFactor * sm >= hiPxMin));
            const T = c.T;
            const buf = useHi ? instBuf : loInstBuf;
            const o = (useHi ? hiCount++ : loCount++) * 9;
            buf[o] = T[0]; buf[o + 1] = T[3]; buf[o + 2] = T[6];
            buf[o + 3] = T[1]; buf[o + 4] = T[4]; buf[o + 5] = T[7];
            buf[o + 6] = T[2]; buf[o + 7] = T[5]; buf[o + 8] = T[8];
          }
        };
        packList(baseList);
        if (extraList && extraList.length) packList(extraList);
        return { hiCount, loCount };
      };

      const drawColorPasses = (batches) => {
        const runPass = (minAdd, mulAdd, r, g, b, a, thin = 0) => {
          for (let bi = 0; bi < batches.length; bi++) {
            const bInfo = batches[bi];
            drawBatchPass(bInfo.poly, bInfo.entry, bInfo.geom, bInfo.instCount, minAdd, mulAdd, r, g, b, a, bInfo.uploadBuf, thin);
          }
        };
        if (selC.has(f)) runPass(4.0, 0.9, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
        runPass(1.1, 0.34, borderRgb[0], borderRgb[1], borderRgb[2], 1.0, 1);
        runPass(0.0, 0.0, colRgb[0], colRgb[1], colRgb[2], 1.0, 2);
      };

      if (activeStrands.length === 1) {
        const s0 = activeStrands[0];
        const { hiCount, loCount } = packForStrand(s0);
        if (!hiCount && !loCount) continue;
        if (hiCount && !loCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, hiCount * 9));
          drawColorPasses([{ poly: s0.poly, entry: s0.entry, geom: s0.entry.hi, instCount: hiCount, uploadBuf: null }]);
        } else if (loCount && !hiCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, loInstBuf.subarray(0, loCount * 9));
          drawColorPasses([{ poly: s0.poly, entry: s0.entry, geom: s0.entry.lo, instCount: loCount, uploadBuf: null }]);
        } else {
          drawColorPasses([
            { poly: s0.poly, entry: s0.entry, geom: s0.entry.lo, instCount: loCount, uploadBuf: loInstBuf.subarray(0, loCount * 9) },
            { poly: s0.poly, entry: s0.entry, geom: s0.entry.hi, instCount: hiCount, uploadBuf: instBuf.subarray(0, hiCount * 9) },
          ]);
        }
      } else {
        const loBatches = [];
        const hiBatches = [];
        for (let si = 0; si < activeStrands.length; si++) {
          const sInfo = activeStrands[si];
          const { hiCount, loCount } = packForStrand(sInfo);
          if (loCount) loBatches.push({ poly: sInfo.poly, entry: sInfo.entry, geom: sInfo.entry.lo, instCount: loCount, uploadBuf: loInstBuf.slice(0, loCount * 9) });
          if (hiCount) hiBatches.push({ poly: sInfo.poly, entry: sInfo.entry, geom: sInfo.entry.hi, instCount: hiCount, uploadBuf: instBuf.slice(0, hiCount * 9) });
        }
        const batches = loBatches.concat(hiBatches);
        if (!batches.length) continue;
        drawColorPasses(batches);
      }
    }

    // 4. During flow blur, render cone-point dots/marks into sharpFbo so they blur along the exact same hyperbolic flow
    // (at rest, disc.js draws them on the 2D overlay identically as before).
    lastDrewCones = false;
    if (useBlur && cones && cones.length) {
      const inkRgb = safeHexRgb(ink, dark ? [0.91, 0.91, 0.93] : [0.133, 0.133, 0.165]);
      ensureConeCap(cones.length);
      let count = 0;
      const bigList = [];
      const coneMinR = 0.9 + 0.8 * lod;
      const shapeOf = (c, r, o) => {
        const nn = orders ? orders[c.f] : 0;
        if (!marked(nn) || r < 1.6 || !c.T) { coneBuf[o + 12] = 0; coneBuf[o + 13] = 0; return; }
        coneBuf[o + 12] = nn;
        coneBuf[o + 13] = markAngleChart(G.chart, G.uhpAngle, c.T, c.corner ? null : frames && frames[c.f], c.p);
      };
      for (let i = 0; i < cones.length; i++) {
        const c = cones[i];
        if (c.port && !c.corner) continue;
        if (c.corner && !(orders && marked(orders[c.f]))) continue;
        if (mark && mark.has(c.f)) { bigList.push(c); continue; }
        let px, py, k;
        if (isDisc) {
          k = G.Rpx / (1 + c.p[2]);
          px = G.cx + k * c.p[0];
          py = G.cy - k * c.p[1];
        } else {
          [px, py, k] = project(G, c.p);
        }
        const r = markRadius(k, (markUnit && markUnit[c.f]) || MARK_UNIT);
        if (r < coneMinR) continue;
        const o = count * CONE_FLOATS;
        coneBuf[o] = px;
        coneBuf[o + 1] = py;
        coneBuf[o + 2] = mark ? r * 0.8 : r;
        coneBuf[o + 3] = 0;
        coneBuf[o + 4] = inkRgb[0]; coneBuf[o + 5] = inkRgb[1]; coneBuf[o + 6] = inkRgb[2]; coneBuf[o + 7] = MARK_FADE;
        coneBuf[o + 8] = 0; coneBuf[o + 9] = 0; coneBuf[o + 10] = 0; coneBuf[o + 11] = 0;
        shapeOf(c, coneBuf[o + 2], o);
        count++;
      }
      for (let i = 0; i < bigList.length; i++) {
        const c = bigList[i];
        let px, py, k;
        if (isDisc) {
          k = G.Rpx / (1 + c.p[2]);
          px = G.cx + k * c.p[0];
          py = G.cy - k * c.p[1];
        } else {
          [px, py, k] = project(G, c.p);
        }
        const r2 = Math.max(1.6, Math.min(8.5, 1.3 * ((markUnit && markUnit[c.f]) || MARK_UNIT) * k));
        const fc = safeHexRgb(colors[c.f], inkRgb);
        const o = count * CONE_FLOATS;
        coneBuf[o] = px;
        coneBuf[o + 1] = py;
        coneBuf[o + 2] = r2;
        coneBuf[o + 3] = Math.max(0.6, r2 * 0.22);
        coneBuf[o + 4] = fc[0]; coneBuf[o + 5] = fc[1]; coneBuf[o + 6] = fc[2]; coneBuf[o + 7] = 1;
        coneBuf[o + 8] = inkRgb[0]; coneBuf[o + 9] = inkRgb[1]; coneBuf[o + 10] = inkRgb[2]; coneBuf[o + 11] = 1;
        shapeOf(c, r2, o);
        count++;
      }
      if (count > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, coneBuf.subarray(0, count * CONE_FLOATS));
        gl.useProgram(coneP.prog);
        gl.bindVertexArray(coneVao);
        gl.uniform2f(coneP.u.uSize, W, H);
        gl.uniform2f(coneP.u.uCenter, G.cx, G.cy);
        gl.uniform1f(coneP.u.uRpx, G.Rpx);
        gl.uniform1f(coneP.u.uDpr, fboDpr);
        setChartUniforms(coneP.u, G);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      }
      lastDrewCones = true;
    }

    // 5. Open funnel cuffs (1.6 px line + yellow selection halo) over ribbons and cones, inside flow blur
    if (funnelCount > 0) {
      gl.useProgram(funnelCuffP.prog);
      gl.bindVertexArray(funnelVao);
      gl.uniform2f(funnelCuffP.u.uSize, W, H);
      gl.uniform2f(funnelCuffP.u.uCenter, G.cx, G.cy);
      gl.uniform1f(funnelCuffP.u.uRpx, G.Rpx);
      gl.uniform1f(funnelCuffP.u.uDpr, fboDpr);
      setChartUniforms(funnelCuffP.u, G);
      gl.uniform4f(funnelCuffP.u.uHiCol, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, funnelCount);
    }

    if (useBlur) {
      let info;
      if (G.chartId === 0) {
        info = flowBlur.applyBlur({
          kind: 'H',
          gW: W,
          gH: H,
          cxL: G.cx,
          cyL: G.cy,
          scalePx: G.Rpx,
          dstW: wPx,
          dstH: hPx,
          motion,
        });
      } else {
        info = applyChartBlur({ G, gW: W, gH: H, dstW: wPx, dstH: hPx, motion });
      }
      lastBlurActive = true;
      lastBlurPasses = info && info.passes ? info.passes : (motion.passes === 1 ? 1 : 2);
      lastBlurJitter = !!(info && info.jitter);
      lastBlurTaps = info && info.taps ? info.taps : (motion.taps || 12);
    } else if (sharpDrsSlot) {
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sharpDrsSlot.sharpFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.blitFramebuffer(0, 0, targetW, targetH, 0, 0, wPx, hPx, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      lastBlurActive = false;
      lastBlurPasses = 0;
      lastBlurTaps = 0;
    } else {
      lastBlurActive = false;
      lastBlurPasses = 0;
      lastBlurTaps = 0;
    }
    // (the scale the picture was drawn at, as its tier's: of the blur's own size where it was blurred)
    lastDrsScale = useBlur ? blurScales[tierIdx] : sharpDrsSlot ? sharpScales[tierIdx] : 1.0;
    lastPxPerCss = dpr * (targetW / wPx);

    gl.bindVertexArray(null);
    return true;
  }

  /** Upload a sharp 2D pattern canvas (Weave, 2222, Prints, Funnels) and run the WebGL2 flow blur. */
  function blurCanvas2D({ sourceCanvas, W, H, dpr, cx, cy, Rpx, scaleE, kind = 'H', chart = 'disc', uhpAngle = 0, motion = null, patScale = 1.0 }) {
    const G = resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx);
    const useChartBlur = kind === 'H' && G.chartId !== 0;
    const blurCapable = useChartBlur ? !!flowChartP : !!(flowBlur && flowBlur.isReady());
    if (!ready || lost || !blurCapable || !sourceCanvas || !motion || !(motion.open > 0) || !W || !H) {
      lastBlurActive = false;
      lastBlurTaps = 0;
      lastBlurPasses = 0;
      lastDrewCones = false;
      lastDrsScale = 1.0;
      return false;
    }
    const scalePx = kind === 'E' ? scaleE : G.chartId === 1 ? G.S : G.Rpx;
    const travel = kind === 'E'
      ? eMaxTravelPx(motion.X, motion.open, W, H, G.cx, G.cy, scalePx)
      : psuMaxTravel(motion.X, motion.open) * scalePx;
    if (travel < 0.35) {
      lastBlurActive = false;
      lastBlurTaps = 0;
      lastBlurPasses = 0;
      lastDrewCones = false;
      lastDrsScale = 1.0;
      return false;
    }
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    if (glCanvas.width !== wPx || glCanvas.height !== hPx) {
      glCanvas.width = wPx;
      glCanvas.height = hPx;
    }
    ensureDrsPools(wPx, hPx, dpr);
    if (!active) {
      glCanvas.style.visibility = '';
      active = true;
    }
    let info;
    if (useChartBlur) {
      if (!uploadChartCanvas(sourceCanvas)) {
        lastBlurActive = false;
        lastBlurTaps = 0;
        lastBlurPasses = 0;
        lastDrewCones = false;
        lastDrsScale = 1.0;
        return false;
      }
      info = applyChartBlur({ G, gW: W, gH: H, dstW: wPx, dstH: hPx, motion });
    } else {
      if (!flowBlur.uploadCanvas(sourceCanvas)) {
        lastBlurActive = false;
        lastBlurTaps = 0;
        lastBlurPasses = 0;
        lastDrewCones = false;
        lastDrsScale = 1.0;
        return false;
      }
      info = flowBlur.applyBlur({
        kind,
        gW: W,
        gH: H,
        cxL: G.cx,
        cyL: G.cy,
        scalePx: kind === 'E' ? scaleE : G.Rpx,
        dstW: wPx,
        dstH: hPx,
        motion,
      });
    }
    lastArgs = null;
    lastBlurActive = true;
    lastBlurPasses = info && info.passes ? info.passes : (motion.passes === 1 ? 1 : 2);
    lastBlurJitter = !!(info && info.jitter);
    lastBlurTaps = info && info.taps ? info.taps : (motion.taps || 12);
    lastDrewCones = true;
    lastDrsScale = patScale;
    lastPxPerCss = sourceCanvas.width / Math.max(1, W);
    return true;
  }

  return {
    canvas: glCanvas,
    isReady: () => ready && !lost,
    isActive: () => active,
    blurInfo: () => ({ blurActive: lastBlurActive, blurTaps: lastBlurTaps, blurPasses: lastBlurPasses, blurJitter: lastBlurActive && lastBlurPasses === 1 && lastBlurJitter, drewCones: lastDrewCones, drsScale: lastDrsScale, pxPerCss: lastPxPerCss }),
    setVisible(on) {
      const want = !!on;
      if (!want) {
        lastArgs = null;
        lastBlurActive = false;
        lastBlurTaps = 0;
        lastBlurPasses = 0;
        lastDrewCones = false;
        lastDrsScale = 1.0;
      }
      if (active === want) return;
      active = want;
      glCanvas.style.visibility = want ? '' : 'hidden';
    },
    render(args) {
      lastArgs = args;
      return drawFrame(args);
    },
    prepare2DTargets(w, h, fullW = w, fullH = h, dpr = poolDpr) {
      if (ready && !lost) {
        if (fullW >= 2 && fullH >= 2) ensureDrsPools(fullW, fullH, dpr);
        if (w >= 2 && h >= 2) {
          if (flowBlur && flowBlur.prepareUploadTiers) flowBlur.prepareUploadTiers(w, h, [1.0, 0.78, 0.60]);
          else if (flowBlur && flowBlur.prepareTargets) flowBlur.prepareTargets(w, h);
          const patScales = [1.0, 0.78, 0.60];
          for (let i = 0; i < patScales.length; i++) {
            ensureChartSlot(chartUploadSlots, i, Math.round(w * patScales[i]), Math.round(h * patScales[i]), true);
          }
        }
      }
    },
    blurCanvas2D,
    redraw() {
      if (active && lastArgs) drawFrame({ ...lastArgs, motion: null, lod: 0, drsTier: 0 });
    },
  };
}
