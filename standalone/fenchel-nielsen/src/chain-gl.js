// chain-gl.js — WebGL2 instanced ribbon renderer + 2-pass flow blur for hyperbolic Voronoi chainmail
// and 2D-uploaded prints on <canvas class="chain-gl">, supporting Poincaré disc, upper half-plane, and Klein disc.
//
// Inserts a WebGL2 canvas immediately before the 2D overlay canvas (#c2) inside .stage-disc and draws the chart
// ground plus every chainmail collar/rim tier in a handful of instanced triangle-strip draw calls, matching
// disc.js tier order, width scaling, dark borders, selection halos, and boundary clipping with analytic SDF antialiasing.
// When `motion` is provided (2-frame 60 Hz shutter), renders sharp into an FBO (or uploads a 2D print canvas) and
// applies the 2-pass exact Lie-group flow blur (`FLOW_HYP_FS` / `FLOW_CHART_FS` or periodic `FLOW_PLANE_FS`) to screen.

import { createFlowBlurPass, psuMaxTravel, eMaxTravelPx, genDelta, SRGB_LINEAR_GLSL } from '../../two-features-two-handles/src/motion-60hz.js';
import { subdivideH2, subdivideE2 } from './smooth.js';
import { markRadius, marked, markAngle, MARK_UNIT, MARK_FADE, mirrorInk4 } from './marks.js';
import { chartGeom, projectInto, scaleMax, markAngleChart, projectIdeal } from './chart.js';
import { discLine } from './arcs.js';
import { defineFlag, flag } from './flags.js';
import { defineKnob, knob } from './knobs.js';
import { createSphereCubemapPass } from './sphere-gl.js';

defineFlag('blur.fast', true, { desc: 'CPU-precomputed tap transforms (PSL(2,R) UHP, PSU(1,1) Disc/Klein, SE(2) Plane) in flow blur' });
defineFlag('blur.sharpSrgb', true, { desc: 'Render sharp blur FBOs directly into hardware SRGB8_ALPHA8 for single-tap linear decode' });
defineFlag('blur.adaptiveTaps', true, { desc: 'Scale flow-blur pass tap counts to actual screen travel while keeping >= 1.5 samples/px' });
defineFlag('blur.tent', true, { desc: 'Coprime 2-pass sinc^2 tent shutter ([-0.5T,+0.5T] * [0,T]) to eliminate bright-line multi-imprint ghosting' });
defineFlag('sphere.gl', true, { desc: 'Hardware WebGL2 spherical cubemap renderer with exact SO(3) coprime 2-pass tent motion blur' });
defineFlag('chain.cull', true, { desc: 'Exact scale-visibility and UHP viewport frustum culling for chainmail ribbons and cones' });
defineFlag('chain.stripLod', true, { desc: 'Decimated ribbon strip meshes (tiny/mid/lo/hi) for small hyperbolic collars' });
defineFlag('chain.arcStrip', true, { desc: 'Curved arc-hugging strips for hyperbolic geodesic lines instead of full AABB quads' });
defineFlag('weave.gl', true, { desc: 'Native WebGL2 analytic plain Weave renderer during motion' });
defineFlag('weave.glRest', true, { desc: 'Render plain Weave in WebGL2 at rest as well as in motion (unifies rest/scroll pipeline)' });
defineFlag('commas.gl', true, { desc: 'Native WebGL2 instanced smooth Commas renderer during motion' });
defineFlag('commas.glRest', true, { desc: 'Render Commas/Scrolls/Pinwheels in WebGL2 at rest as well as in motion' });
defineFlag('ripples.gl', true, { desc: 'Native WebGL2 instanced Ripples renderer during motion' });
defineFlag('ripples.glRest', true, { desc: 'Render Ripples in WebGL2 at rest as well as in motion' });
defineFlag('pebbles.gl', true, { desc: 'Native WebGL2 instanced Pebbles renderer during motion' });
defineFlag('pebbles.glRest', true, { desc: 'Render Pebbles in WebGL2 at rest as well as in motion' });
defineFlag('kagome.gl', true, { desc: 'Native WebGL2 Kagome weave renderer during motion' });
defineFlag('kagome.glRest', true, { desc: 'Render Kagome in WebGL2 at rest as well as in motion' });

defineKnob('chain.blurTaps', [12, 8, 6], 12);
defineKnob('chain.blurPasses', [2, 1], 2);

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
  if (uChart == 3) {
    o = vec4(uGround, 1.0);
    return;
  }
  float d = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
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
  float rimCov = uChart == 3
    ? 1.0
    : (uChart == 1
      ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
      : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0));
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
  float rimCov = uChart == 3
    ? 1.0
    : (uChart == 1
      ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
      : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0));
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
uniform float uClipRim;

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

const LINE_VS = `#version 300 es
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

const LINE_FS = `#version 300 es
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

out vec4 o;
` + FUNNEL_DIST_GLSL + `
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
  float a = cov * rimCov * fade * vColor.a;
  if (a <= 0.002) discard;
  o = vec4(vColor.rgb * a, a);
}`;

const FLAT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
uniform vec2 uSize;
void main() {
  gl_Position = vec4((2.0 * aPos.x) / uSize.x - 1.0, 1.0 - (2.0 * aPos.y) / uSize.y, 0.0, 1.0);
}`;

const FLAT_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 o;
void main() {
  o = vec4(uColor.rgb * uColor.a, uColor.a);
}`;

const WEAVE_VS = `#version 300 es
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

const WEAVE_FS = `#version 300 es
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

out vec4 o;
` + FUNNEL_DIST_GLSL + `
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
  float a = cov * rimCov * uColor.a;
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

const COMMA_VS = `#version 300 es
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

const COMMA_FS = `#version 300 es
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

out vec4 o;
void main() {
  float rimCov = uChart == 3
    ? 1.0
    : (uChart == 1
      ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
      : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0));
  float a = vAlpha * rimCov * uColor.a;
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

const KAGOME_POLY_VS = `#version 300 es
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

const KAGOME_POLY_FS = `#version 300 es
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

out vec4 o;
void main() {
  float rimCov = uChart == 3
    ? 1.0
    : (uChart == 1
      ? clamp(0.5 - (vCssPos.y - uUhp.x) * uDpr, 0.0, 1.0)
      : clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0));
  float a = vAlpha * rimCov * uColor.a;
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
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

const FLOW_MAX_TAPS = 44;

const FLOW_CHART_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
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
      float r2 = dot(q, q);
      if (r2 >= 0.9999) {
        o = uSrcRect.w > 0.5 ? vec4(0.0) : encodeOut(sampleLin(uv0));
        return;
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
      o = encodeOut(acc * invN);
      return;
    }
  }

  vec2 w;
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
    float r2 = dot(q, q);
    if (r2 >= 0.9999) {
      o = encodeOut(sampleLin(uv0));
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
  o = wSum > 0.0 ? encodeOut(acc / wSum) : encodeOut(sampleLin(uv0));
}`;

const FLOW_DISC_FAST_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform float uSrcFlipY;
uniform float uSrcLinear;
uniform float uDstLinear;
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
  vec2 w = (cssPos - uRect.xy) / uRect.z;
  if (dot(w, w) >= 0.9999) {
    o = uSrcRect.w > 0.5 ? vec4(0.0) : encodeOut(sampleLin(uv0));
    return;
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
  o = encodeOut(acc * invN);
}`;

const FLOW_PLANE_FAST_FS = `#version 300 es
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

/** Pure shutter-plan solver for 1-pass / 2-pass / coprime-tent GPU motion blur (exported for unit tests). */
export function resolveBlurPlan(motion, travelPx, {
  kTaps = 12,
  kPasses = 2,
  adaptive = false,
  allowTent = true,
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
    if (minLatPx > 4 && effTravel > 0.36 * minLatPx) {
      const cap = 0.36 * minLatPx;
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
    if (minLatPx > 4 && tentTravel > 0.22 * minLatPx) {
      const capTravel = 0.22 * minLatPx;
      tentT *= capTravel / tentTravel;
      tentTravel = capTravel;
    }
    const allowDense = !!(adaptive && kTaps >= 12 && !(motion.taps > 0 && motion.taps < 8));
    const maxN1 = allowDense ? (FLOW_MAX_TAPS - 1) : baseCap;
    const maxN2 = allowDense ? FLOW_MAX_TAPS : 16;
    let want1 = 5;
    if (allowDense && tentTravel >= 10) want1 = Math.ceil(tentTravel / 1.35);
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

function srgbChanToLin(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function rgbToLin(rgb) {
  return [srgbChanToLin(rgb[0]), srgbChanToLin(rgb[1]), srgbChanToLin(rgb[2])];
}
function rgbaToLin(rgba) {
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

function psuMul4(a, b) {
  const ar1 = a[0], ai1 = a[1], br1 = a[2], bi1 = a[3];
  const ar2 = b[0], ai2 = b[1], br2 = b[2], bi2 = b[3];
  return [
    (ar1 * ar2 - ai1 * ai2) + (br1 * br2 + bi1 * bi2),
    (ar1 * ai2 + ai1 * ar2) + (bi1 * br2 - br1 * bi2),
    (ar1 * br2 - ai1 * bi2) + (br1 * ar2 + bi1 * ai2),
    (ar1 * bi2 + ai1 * br2) + (bi1 * ar2 - br1 * ai2),
  ];
}

function genExp4(X, tau) {
  const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
  const d = (br * br + bi * bi - k * k) * tau * tau;
  let c, s;
  if (d > 1e-7) { const th = Math.sqrt(d); c = Math.cosh(th); s = Math.sinh(th) / th; }
  else if (d < -1e-7) { const th = Math.sqrt(-d); c = Math.cos(th); s = Math.sin(th) / th; }
  else { c = 1 + 0.5 * d; s = 1 + d / 6; }
  s *= tau;
  return [c, s * k, s * br, s * bi];
}

function uhpMob4(X, tau, cosA, sinA) {
  const g = genExp4(X, tau);
  const pr = cosA * g[2] - sinA * g[3];
  const pi = sinA * g[2] + cosA * g[3];
  return [g[0] + pi, pr + g[1], pr - g[1], g[0] - pi];
}

function uhpMaxTravelPx(G, gW, gH, X, open) {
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

function decimateClosedPoly(poly, step) {
  const m = poly.length;
  const out = [];
  for (let i = 0; i < m; i += step) out.push(poly[i]);
  return out;
}

// Smooth quadratic midpoint subdivision + ear-clipping triangulation + 1-px AA fringe for WebGL2 Commas.
const COMMA_ROUND_SHARP = (24 * Math.PI) / 180;
const COMMA_ROUND_TURN = (15 * Math.PI) / 180;
function commaRoundKeep(poly, hyp) {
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

function earClip2D(xs, ys) {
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

const ID3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function buildCommaMeshData(polys, C, isHyp, smooth = true) {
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

function parseHexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function parseCssColor(col, fallback) {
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

let stripScratch = new Float32Array(256 * 12);
function buildStripData(poly) {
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
  return Math.min(1, Math.max(BLUR_MAX_SIDE, Math.min(2800, Math.round(0.86 * maxSide))) / maxSide);
};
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
  let programsWarmed = false;
  let srgbFboCap = null;
  let lastArgs = null;

  // Lightweight async 32x32 default-FBO pixel probe for non-fluid anomaly/sharpness telemetry.
  const PROBE_SIZE = 32;
  const PROBE_BYTES = PROBE_SIZE * PROBE_SIZE * 4;
  let probeFbo = null;
  let probeTex = null;
  const probePbos = [null, null];
  const probeSyncs = [null, null];
  const probePending = [false, false];
  let probeWriteSlot = 0;
  let probeFailed = false;
  let drewDefaultFboThisFrame = false;
  const probeBuf = new Uint8Array(PROBE_BYTES);

  function resetPixelProbe() {
    drewDefaultFboThisFrame = false;
    for (let i = 0; i < 2; i++) {
      if (probeSyncs[i] && gl) {
        try { gl.deleteSync(probeSyncs[i]); } catch {}
      }
      probeSyncs[i] = null;
      probePending[i] = false;
    }
    probeFbo = null;
    probeTex = null;
    probePbos[0] = null;
    probePbos[1] = null;
    probeWriteSlot = 0;
    probeFailed = false;
  }

  function ensurePixelProbe() {
    if (probeFailed || !gl || !ready || lost) return false;
    if (probeFbo && probeTex && probePbos[0] && probePbos[1]) return true;
    if (
      typeof gl.blitFramebuffer !== 'function'
      || typeof gl.fenceSync !== 'function'
      || typeof gl.clientWaitSync !== 'function'
      || typeof gl.getBufferSubData !== 'function'
      || !gl.PIXEL_PACK_BUFFER
      || !gl.READ_FRAMEBUFFER
      || !gl.DRAW_FRAMEBUFFER
      || !gl.SYNC_GPU_COMMANDS_COMPLETE
    ) {
      probeFailed = true;
      return false;
    }
    try {
      const tex = gl.createTexture();
      const fbo = gl.createFramebuffer();
      const p0 = gl.createBuffer();
      const p1 = gl.createBuffer();
      if (!tex || !fbo || !p0 || !p1) {
        probeFailed = true;
        return false;
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, PROBE_SIZE, PROBE_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        probeFailed = true;
        return false;
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p0);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, PROBE_BYTES, gl.STREAM_READ);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p1);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, PROBE_BYTES, gl.STREAM_READ);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      probeTex = tex;
      probeFbo = fbo;
      probePbos[0] = p0;
      probePbos[1] = p1;
      return true;
    } catch {
      probeFailed = true;
      return false;
    }
  }

  function kickPixelProbe() {
    if (!ready || lost || !active || probeFailed || !drewDefaultFboThisFrame) return false;
    const w = glCanvas.width;
    const h = glCanvas.height;
    if (!(w >= PROBE_SIZE && h >= PROBE_SIZE)) return false;
    if (!ensurePixelProbe()) return false;
    const slot = probeWriteSlot;
    if (probePending[slot]) return false;
    try {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, probeFbo);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, PROBE_SIZE, PROBE_SIZE, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      drewDefaultFboThisFrame = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, probeFbo);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probePbos[slot]);
      gl.readPixels(0, 0, PROBE_SIZE, PROBE_SIZE, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      probeSyncs[slot] = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (typeof gl.flush === 'function') gl.flush();
      probePending[slot] = true;
      probeWriteSlot = 1 - slot;
      return true;
    } catch {
      try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch {}
      try { gl.bindFramebuffer(gl.FRAMEBUFFER, null); } catch {}
      probeFailed = true;
      return false;
    }
  }

  function pollPixelProbe() {
    if (!ready || lost || !gl || probeFailed) {
      return { buf: null, w: PROBE_SIZE, h: PROBE_SIZE, pending: false };
    }
    let gotBuf = null;
    const order = [(probeWriteSlot + 1) & 1, probeWriteSlot];
    for (const slot of order) {
      if (!probePending[slot] || !probeSyncs[slot]) continue;
      const st = gl.clientWaitSync(probeSyncs[slot], 0, 0);
      if (st === gl.TIMEOUT_EXPIRED) continue;
      gl.deleteSync(probeSyncs[slot]);
      probeSyncs[slot] = null;
      probePending[slot] = false;
      if (st === gl.ALREADY_SIGNALED || st === gl.CONDITION_SATISFIED) {
        try {
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probePbos[slot]);
          gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, probeBuf);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
          gotBuf = probeBuf;
        } catch {
          try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch {}
        }
      }
    }
    return {
      buf: gotBuf,
      w: PROBE_SIZE,
      h: PROBE_SIZE,
      pending: Boolean(probePending[0] || probePending[1]),
    };
  }

  function canRenderSrgbFbo() {
    if (srgbFboCap !== null) return srgbFboCap;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, 4, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    srgbFboCap = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return srgbFboCap;
  }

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
      if (info) {
        const loc = gl.getUniformLocation(prog, info.name);
        u[info.name] = loc;
        if (info.name.endsWith('[0]')) u[info.name.slice(0, -3)] = loc;
      }
    }
    return { prog, u };
  };

  let poolDpr = 1, blurScales = DRS_TIERS.slice(), sharpScales = DRS_TIERS.slice();
  let groundP, ribbonP, dotP, coneP, funnelP, funnelCuffP, lineP, flatP, weaveP, commaP, kagomePolyP, flowChartP, flowDiscFastP, flowPlaneFastP;
  let emptyVao, instVbo, loInstVbo, midInstVbo, tinyInstVbo, dotVbo, dotVao, coneVbo, coneVao, funnelVbo, funnelVao, lineVbo, lineVao, lineStripVbo, lineStripVao, flatVbo, flatVao;
  let weaveStripVbo, weaveInstVbo, weaveVao;
  let kagomeVbo, kagomeVao;
  let flowBlur = null;
  let spherePass = null;
  let lastSphereArgs = null;
  const chartSlots = []; // Pre-allocated blur tiers (0: 1.0x, 1: 0.75x, 2: 0.55x)
  const chartUploadSlots = []; // Pre-allocated 2D upload slots
  const sharpDrsSlots = []; // Pre-allocated sharp-DRS slots (1: 0.75x, 2: 0.55x)
  let externalTmpSlot = null; // Lazy tmp FBO+tex for applyBlurToFbo when caller omits tmpFbo/tmpTex
  let activeChartSlot = null;
  let chartSrcFlipped = false;
  let sharpAnchorSlot = null;
  let sharpAnchorMeta = null;
  let lastPreparedW = 0, lastPreparedH = 0, lastPreparedDpr = 0, lastPreparedSharpSrgb = null;
  let lastBlurActive = false, lastBlurTaps = 0, lastBlurPasses = 0, lastDrewCones = false, lastDrsScale = 1.0;
  let lastDrewLines = false, lastDrewSegs = false, lastDrewIdeal = false, lastDrewOverlay = false;
  let lastBlurJitter = false;       // (did the last one-pass blur take its moments each pixel its own way? motion-60hz.js, 4)
  let lastPxPerCss = 0;             // (how many pixels to the CSS pixel the last picture was drawn at, before any blur)
  let instBuf = new Float32Array(256 * 9);
  let loInstBuf = new Float32Array(256 * 9);
  let midInstBuf = new Float32Array(256 * 9);
  let tinyInstBuf = new Float32Array(256 * 9);
  const CONE_FLOATS = 14;               // (a mark: where, how large, its rim; its fill; its rim's colour; its order and angle)
  let coneBuf = new Float32Array(256 * CONE_FLOATS);
  let funnelBuf = new Float32Array(64 * 12);
  const LINE_FLOATS = 26;
  let lineBuf = new Float32Array(128 * LINE_FLOATS);
  let flatBuf = new Float32Array(24);
  const WEAVE_FLOATS = 8;
  const WEAVE_SEGS = 16;
  const WEAVE_VERTS = (WEAVE_SEGS + 1) * 2;
  const LINE_STRIP_SEGS = 8;
  const LINE_STRIP_VERTS = (LINE_STRIP_SEGS + 1) * 2;
  let weaveBuf = new Float32Array(256 * WEAVE_FLOATS);
  let kagomeVtxBuf = new Float32Array(4096 * 3);
  const kagBuf = new Float64Array(400), kagY3 = [0, 0, 0], kagPB = [], kagKB = new Float64Array(24), kagEnx = new Float64Array(200), kagEny = new Float64Array(200);
  const kagCellPool = new Map();
  const tapsMatBuf = new Float32Array(FLOW_MAX_TAPS * 4);
  const polyCache = new Map();
  const fillPolyCache = new Map();
  const stripPool = [];
  let commaCache = new WeakMap();
  let dotBoundVbo = null, dotBoundOff = -1;
  let lastCollarRef = null;
  let lastKind = 'H';
  const _p3 = [0, 0, 0];
  const _pA = [0, 0, 0];
  const _pB = [0, 0, 0];

  function makeChartTex(w, h, srgb = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return tex;
  }

  function ensureChartSlot(arr, idx, w, h, withTmp = true, sharpSrgb = false, attachSharpFbo = !sharpSrgb) {
    const rw = Math.max(2, w | 0);
    const rh = Math.max(2, h | 0);
    const wantSharpSrgb = !!sharpSrgb;
    const wantAttach = !!attachSharpFbo;
    let slot = arr[idx];
    if (!slot) {
      slot = {
        sharpFbo: gl.createFramebuffer(),
        tmpFbo: withTmp ? gl.createFramebuffer() : null,
        sharpTex: null,
        tmpTex: null,
        sharpSrgb: false,
        sharpReqSrgb: false,
        sharpAttached: false,
        tmpSrgb: false,
        w: 0,
        h: 0,
      };
      arr[idx] = slot;
    }
    if (
      slot.sharpTex
      && (!withTmp || slot.tmpTex)
      && slot.w === rw
      && slot.h === rh
      && slot.sharpReqSrgb === wantSharpSrgb
      && slot.sharpAttached === wantAttach
    ) return slot;
    if (slot.sharpTex) gl.deleteTexture(slot.sharpTex);
    if (slot.tmpTex) gl.deleteTexture(slot.tmpTex);
    slot.w = rw;
    slot.h = rh;
    const useSharpSrgb = wantSharpSrgb && (!wantAttach || canRenderSrgbFbo());
    slot.sharpReqSrgb = wantSharpSrgb;
    slot.sharpAttached = wantAttach;
    slot.sharpTex = makeChartTex(rw, rh, useSharpSrgb);
    if (wantAttach) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, slot.sharpFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.sharpTex, 0);
    }
    slot.sharpSrgb = useSharpSrgb;
    if (withTmp) {
      const useTmpSrgb = canRenderSrgbFbo();
      slot.tmpTex = makeChartTex(rw, rh, useTmpSrgb);
      gl.bindFramebuffer(gl.FRAMEBUFFER, slot.tmpFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.tmpTex, 0);
      slot.tmpSrgb = useTmpSrgb;
    } else {
      slot.tmpSrgb = false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return slot;
  }

  function ensureDrsPools(wPx, hPx, dpr = poolDpr) {
    if (wPx < 2 || hPx < 2) return;
    const wantSharpSrgb = !!flag('blur.sharpSrgb');
    if (lastPreparedW === wPx && lastPreparedH === hPx && lastPreparedDpr === dpr && lastPreparedSharpSrgb === wantSharpSrgb) return;
    lastPreparedW = wPx;
    lastPreparedH = hPx;
    lastPreparedDpr = dpr;
    lastPreparedSharpSrgb = wantSharpSrgb;
    sharpAnchorSlot = null;
    sharpAnchorMeta = null;
    poolDpr = dpr;
    const maxSide = Math.max(1, wPx, hPx);
    const blurCap = blurCapOf(wPx, hPx);
    const tier0Cap = tier0BlurCapOf(wPx, hPx);
    const tier0MaxSide = Math.round(tier0Cap * maxSide);
    blurScales = DRS_TIERS.map((_, i) => tierScaleOf(i, dpr, i === 0 ? tier0Cap : blurCap));
    sharpScales = DRS_TIERS.map((_, i) => tierScaleOf(i, dpr));
    if (flowBlur && flowBlur.prepareTiers) {
      flowBlur.prepareTiers(wPx, hPx, blurScales, tier0MaxSide);
    }
    for (let i = 0; i < DRS_TIERS.length; i++) {
      const cap = i === 0 ? tier0Cap : blurCap;
      ensureChartSlot(chartSlots, i, Math.round(wPx * cap * blurScales[i]), Math.round(hPx * cap * blurScales[i]), true, wantSharpSrgb, true);
      // (a tier that takes nothing off the picture needs no target of its own: the picture is drawn to the screen)
      if (i > 0 && sharpScales[i] < 1) {
        ensureChartSlot(sharpDrsSlots, i, Math.round(wPx * sharpScales[i]), Math.round(hPx * sharpScales[i]), false, false, true);
      }
    }
  }

  function ensureChartTargets(w, h) {
    activeChartSlot = ensureChartSlot(chartSlots, 0, w, h, true, !!flag('blur.sharpSrgb'), true);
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
    const s = ensureChartSlot(chartUploadSlots, idx, sw, sh, true, true, false);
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
  function fillHypTapMats(X, tau0, tau1, taps, jit, isUhp, cosA, sinA, reprojPsu = null) {
    const dt = (tau1 - tau0) / taps;
    const off = jit ? 0 : 0.5;
    for (let j = 0; j < taps; j++) {
      const tau = tau0 + (j + off) * dt;
      let m = isUhp ? uhpMob4(X, tau, cosA, sinA) : genExp4(X, tau);
      if (!isUhp && reprojPsu) m = psuMul4(reprojPsu, m);
      const o = j * 4;
      tapsMatBuf[o] = m[0]; tapsMatBuf[o + 1] = m[1]; tapsMatBuf[o + 2] = m[2]; tapsMatBuf[o + 3] = m[3];
    }
  }

  function runChartBlurPass(srcTex, dstFbo, dstW, dstH, { G, gW, gH, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, jit = false, reprojPsu = null, srcRect = null }) {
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
    if (u.uSrcLinear !== undefined && u.uSrcLinear !== null) gl.uniform1f(u.uSrcLinear, srcLinear ? 1.0 : 0.0);
    if (u.uDstLinear !== undefined && u.uDstLinear !== null) gl.uniform1f(u.uDstLinear, dstLinear ? 1.0 : 0.0);
    gl.uniform1i(u.uChart, G.chartId);
    gl.uniform4f(u.uRect, G.cx, gH - G.cy, G.Rpx, 0);
    if (u.uSrcRect !== undefined && u.uSrcRect !== null) {
      if (srcRect) gl.uniform4f(u.uSrcRect, srcRect[0], srcRect[1], srcRect[2], srcRect[3]);
      else gl.uniform4f(u.uSrcRect, 0, 0, 0, 0);
    }
    gl.uniform4f(u.uUhp, gH - G.y0, G.S, G.cosA, G.sinA);
    gl.uniform2f(u.uCssSize, gW, gH);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    if (!motion && reprojPsu) {
      gl.uniform4f(u.uLabGen, 0, 0, 0, 0);
      gl.uniform2f(u.uLabSpan, 0, 0);
      gl.uniform4f(u.uLabGate, 0, 0, 1 / 60, G.Rpx);
      gl.uniform1i(u.uTaps, 1);
      if (u.uJit) gl.uniform2f(u.uJit, 0, 0);
      if (u.uFast !== undefined && u.uFast !== null) gl.uniform1i(u.uFast, 1);
      tapsMatBuf[0] = reprojPsu[0]; tapsMatBuf[1] = reprojPsu[1]; tapsMatBuf[2] = reprojPsu[2]; tapsMatBuf[3] = reprojPsu[3];
      gl.uniform4fv(u.uTapsMat, tapsMatBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    const X = motion.X;
    gl.uniform4f(u.uLabGen, X.k || 0, X.br || 0, X.bi || 0, genDelta(X));
    gl.uniform2f(u.uLabSpan, tau0, tau1);
    const gate = motion.gate > 0 ? motion.gate : 0;
    gl.uniform4f(u.uLabGate, gate, gate > 0 ? 2 * gate : 0, motion.frameT || (1 / 60), G.Rpx);
    gl.uniform1i(u.uTaps, taps);
    if (u.uJit) { if (jit) jitTurn = (jitTurn + 1) & 63; gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0); }
    const useFast = !!flag('blur.fast') && gate <= 0 && u.uFast !== undefined && u.uTapsMat;
    if (u.uFast !== undefined && u.uFast !== null) gl.uniform1i(u.uFast, useFast ? 1 : 0);
    if (useFast) {
      fillHypTapMats(X, tau0, tau1, taps, jit, G.chartId === 1, G.cosA, G.sinA, reprojPsu);
      gl.uniform4fv(u.uTapsMat, tapsMatBuf);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function runFastDiscBlurPass(srcTex, dstFbo, dstW, dstH, { G, gW, gH, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, jit = false, reprojPsu = null, srcRect = null }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(flowDiscFastP.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    const u = flowDiscFastP.u;
    gl.uniform1i(u.uSrc, 0);
    gl.uniform1f(u.uSrcFlipY, srcFlipY ? 1.0 : 0.0);
    gl.uniform1f(u.uSrcLinear, srcLinear ? 1.0 : 0.0);
    gl.uniform1f(u.uDstLinear, dstLinear ? 1.0 : 0.0);
    gl.uniform4f(u.uRect, G.cx, gH - G.cy, G.Rpx, 0);
    if (u.uSrcRect !== undefined && u.uSrcRect !== null) {
      if (srcRect) gl.uniform4f(u.uSrcRect, srcRect[0], srcRect[1], srcRect[2], srcRect[3]);
      else gl.uniform4f(u.uSrcRect, 0, 0, 0, 0);
    }
    gl.uniform2f(u.uCssSize, gW, gH);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    if (!motion && reprojPsu) {
      gl.uniform4f(u.uLabGen, 0, 0, 0, 0);
      gl.uniform2f(u.uLabSpan, 0, 0);
      gl.uniform1i(u.uTaps, 1);
      gl.uniform2f(u.uJit, 0, 0);
      tapsMatBuf[0] = reprojPsu[0]; tapsMatBuf[1] = reprojPsu[1]; tapsMatBuf[2] = reprojPsu[2]; tapsMatBuf[3] = reprojPsu[3];
      gl.uniform4fv(u.uTapsMat, tapsMatBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    const X = motion.X;
    gl.uniform4f(u.uLabGen, X.k || 0, X.br || 0, X.bi || 0, genDelta(X));
    gl.uniform2f(u.uLabSpan, tau0, tau1);
    gl.uniform1i(u.uTaps, taps);
    if (jit) jitTurn = (jitTurn + 1) & 63;
    gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0);
    fillHypTapMats(X, tau0, tau1, taps, jit, false, 1, 0, reprojPsu);
    gl.uniform4fv(u.uTapsMat, tapsMatBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function runFastPlaneBlurPass(srcTex, dstFbo, dstW, dstH, { G, gW, gH, scalePx, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, jit = false }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(flowPlaneFastP.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    const u = flowPlaneFastP.u;
    gl.uniform1i(u.uSrc, 0);
    gl.uniform1f(u.uSrcFlipY, srcFlipY ? 1.0 : 0.0);
    gl.uniform1f(u.uSrcLinear, srcLinear ? 1.0 : 0.0);
    gl.uniform1f(u.uDstLinear, dstLinear ? 1.0 : 0.0);
    const lat = motion.lattice;
    const latMode = lat ? (lat.mode || 0) : 0;
    gl.uniform4f(u.uRect, G.cx, gH - G.cy, scalePx, latMode);
    gl.uniform2f(u.uCssSize, gW, gH);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    if (lat && latMode > 0) {
      gl.uniform4f(u.uLatE, lat.e1[0], lat.e1[1], lat.e2 ? lat.e2[0] : 0, lat.e2 ? lat.e2[1] : 0);
      gl.uniform4f(u.uLatInv, lat.inv ? lat.inv[0] : 0, lat.inv ? lat.inv[1] : 0, lat.inv ? lat.inv[2] : 0, lat.inv ? lat.inv[3] : 0);
    } else {
      gl.uniform4f(u.uLatE, 0, 0, 0, 0);
      gl.uniform4f(u.uLatInv, 0, 0, 0, 0);
    }
    gl.uniform1i(u.uTaps, taps);
    if (jit) jitTurn = (jitTurn + 1) & 63;
    gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0);
    const X = motion.X;
    const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
    const pureTrans = Math.abs(k) < 1e-6;
    gl.uniform1i(u.uPureTrans, pureTrans ? 1 : 0);
    const dt = (tau1 - tau0) / taps;
    const off = jit ? 0 : 0.5;
    if (pureTrans) {
      gl.uniform4f(u.uJitStep, dt * br * scalePx, dt * bi * scalePx, 0, 0);
      for (let j = 0; j < taps; j++) {
        const tau = tau0 + (j + off) * dt;
        const o = j * 4;
        tapsMatBuf[o] = 1; tapsMatBuf[o + 1] = 0;
        tapsMatBuf[o + 2] = tau * br * scalePx;
        tapsMatBuf[o + 3] = tau * bi * scalePx;
      }
    } else {
      gl.uniform4f(u.uJitStep, 2 * k * dt, br, bi, dt);
      for (let j = 0; j < taps; j++) {
        const tau = tau0 + (j + off) * dt;
        const th = 2 * k * tau;
        const c = Math.cos(th), s = Math.sin(th);
        let A, B;
        if (Math.abs(th) > 1e-4) { A = s / th; B = (1 - c) / th; }
        else { A = 1 - (th * th) / 6; B = 0.5 * th; }
        const o = j * 4;
        tapsMatBuf[o] = c; tapsMatBuf[o + 1] = s;
        tapsMatBuf[o + 2] = tau * (br * A - bi * B);
        tapsMatBuf[o + 3] = tau * (br * B + bi * A);
      }
    }
    gl.uniform4fv(u.uTapsMat, tapsMatBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function blurPlanFor(motion, travelPx) {
    return resolveBlurPlan(motion, travelPx, {
      kTaps: knob('chain.blurTaps') || 12,
      kPasses: knob('chain.blurPasses') || 2,
      adaptive: !!flag('blur.adaptiveTaps') && travelPx > 0,
      allowTent: !!flag('blur.tent'),
    });
  }

  function applyChartBlur({ G, gW, gH, dstW, dstH, motion, travelPx = 0, reprojPsu = null, srcRect = null }) {
    const s = activeChartSlot || chartSlots[0];
    if (!flowChartP || !s || !s.sharpTex || !s.tmpTex || !motion || !(motion.open > 0)) return false;
    const open = motion.open;
    const srcLinear = s.sharpSrgb ? 1 : 0;
    const plan = blurPlanFor(motion, travelPx);
    if (plan.passes === 1) {
      runChartBlurPass(s.sharpTex, null, dstW, dstH, {
        G, gW, gH, motion, tau0: 0, tau1: plan.openEff || open, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: 0, jit: plan.jitter, reprojPsu, srcRect,
      });
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return { passes: 1, taps: plan.taps1, jitter: plan.jitter };
    }
    if (plan.tent) {
      const T = plan.tentT || open;
      runChartBlurPass(s.sharpTex, s.tmpFbo, s.w, s.h, {
        G, gW, gH, motion, tau0: -0.5 * T, tau1: 0.5 * T, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: s.tmpSrgb ? 1 : 0, reprojPsu, srcRect,
      });
      runChartBlurPass(s.tmpTex, null, dstW, dstH, {
        G, gW, gH, motion, tau0: 0, tau1: T, taps: plan.taps2, srcFlipY: 0, srcLinear: s.tmpSrgb ? 1 : 0, dstLinear: 0,
      });
    } else {
      const half = open / (2 * plan.taps1);
      runChartBlurPass(s.sharpTex, s.tmpFbo, s.w, s.h, {
        G, gW, gH, motion, tau0: 0, tau1: open, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: s.tmpSrgb ? 1 : 0, reprojPsu, srcRect,
      });
      runChartBlurPass(s.tmpTex, null, dstW, dstH, {
        G, gW, gH, motion, tau0: -half, tau1: half, taps: plan.taps2, srcFlipY: 0, srcLinear: s.tmpSrgb ? 1 : 0, dstLinear: 0,
      });
    }
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { passes: 2, taps: plan.tent ? plan.taps2 : plan.taps1 };
  }

  function applyFastBlur({ isEuclid, G, gW, gH, scalePx, dstW, dstH, motion, travelPx = 0, reprojPsu = null, srcRect = null }) {
    if (!isEuclid && G.chartId !== 0) {
      return applyChartBlur({ G, gW, gH, dstW, dstH, motion, travelPx, reprojPsu, srcRect });
    }
    const s = activeChartSlot || chartSlots[0];
    if (!s || !s.sharpTex || !s.tmpTex || !motion || !(motion.open > 0)) return false;
    const open = motion.open;
    const srcLinear = s.sharpSrgb ? 1 : 0;
    const plan = blurPlanFor(motion, travelPx);
    const runPass = isEuclid ? runFastPlaneBlurPass : runFastDiscBlurPass;
    if (plan.passes === 1) {
      runPass(s.sharpTex, null, dstW, dstH, {
        G, gW, gH, scalePx, motion, tau0: 0, tau1: plan.openEff || open, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: 0, jit: plan.jitter, reprojPsu, srcRect,
      });
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return { passes: 1, taps: plan.taps1, jitter: plan.jitter };
    }
    if (plan.tent) {
      const T = plan.tentT || open;
      runPass(s.sharpTex, s.tmpFbo, s.w, s.h, {
        G, gW, gH, scalePx, motion, tau0: -0.5 * T, tau1: 0.5 * T, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: s.tmpSrgb ? 1 : 0, reprojPsu, srcRect,
      });
      runPass(s.tmpTex, null, dstW, dstH, {
        G, gW, gH, scalePx, motion, tau0: 0, tau1: T, taps: plan.taps2, srcFlipY: 0, srcLinear: s.tmpSrgb ? 1 : 0, dstLinear: 0,
      });
    } else {
      const half = open / (2 * plan.taps1);
      runPass(s.sharpTex, s.tmpFbo, s.w, s.h, {
        G, gW, gH, scalePx, motion, tau0: 0, tau1: open, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: s.tmpSrgb ? 1 : 0, reprojPsu, srcRect,
      });
      runPass(s.tmpTex, null, dstW, dstH, {
        G, gW, gH, scalePx, motion, tau0: -half, tau1: half, taps: plan.taps2, srcFlipY: 0, srcLinear: s.tmpSrgb ? 1 : 0, dstLinear: 0,
      });
    }
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { passes: 2, taps: plan.tent ? plan.taps2 : plan.taps1 };
  }

  function setChartUniforms(u, G, isEuclid = false) {
    if (u.uChart !== undefined && u.uChart !== null) gl.uniform1i(u.uChart, isEuclid ? 3 : G.chartId);
    if (u.uUhp !== undefined && u.uUhp !== null) gl.uniform4f(u.uUhp, G.y0, G.S, G.cosA, G.sinA);
  }

  function initResources() {
    groundP = compile(GROUND_VS, GROUND_FS);
    ribbonP = compile(RIBBON_VS, RIBBON_FS);
    dotP = compile(DOT_VS, DOT_FS);
    coneP = compile(CONE_VS, CONE_FS);
    funnelP = compile(FUNNEL_VS, FUNNEL_FS);
    funnelCuffP = compile(FUNNEL_VS, FUNNEL_CUFF_FS);
    lineP = compile(LINE_VS, LINE_FS);
    flatP = compile(FLAT_VS, FLAT_FS);
    weaveP = compile(WEAVE_VS, WEAVE_FS);
    commaP = compile(COMMA_VS, COMMA_FS);
    kagomePolyP = compile(KAGOME_POLY_VS, KAGOME_POLY_FS);
    flowChartP = compile(FLOW_CHART_VS, FLOW_CHART_FS);
    flowDiscFastP = compile(FLOW_CHART_VS, FLOW_DISC_FAST_FS);
    flowPlaneFastP = compile(FLOW_CHART_VS, FLOW_PLANE_FAST_FS);

    emptyVao = gl.createVertexArray();
    instVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, instBuf.byteLength, gl.DYNAMIC_DRAW);
    loInstVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, loInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, loInstBuf.byteLength, gl.DYNAMIC_DRAW);
    midInstVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, midInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, midInstBuf.byteLength, gl.DYNAMIC_DRAW);
    tinyInstVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tinyInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, tinyInstBuf.byteLength, gl.DYNAMIC_DRAW);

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
    dotBoundVbo = instVbo;
    dotBoundOff = 0;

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

    lineVao = gl.createVertexArray();
    gl.bindVertexArray(lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    lineVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferData(gl.ARRAY_BUFFER, lineBuf.byteLength, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 6; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, LINE_FLOATS * 4, k * 16);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 2, gl.FLOAT, false, LINE_FLOATS * 4, 96);
    gl.vertexAttribDivisor(7, 1);

    const lsData = new Float32Array(LINE_STRIP_VERTS * 2);
    for (let i = 0; i <= LINE_STRIP_SEGS; i++) {
      const uVal = -1 + (2 * i) / LINE_STRIP_SEGS;
      lsData[4 * i] = uVal; lsData[4 * i + 1] = -1;
      lsData[4 * i + 2] = uVal; lsData[4 * i + 3] = 1;
    }
    lineStripVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lineStripVbo);
    gl.bufferData(gl.ARRAY_BUFFER, lsData, gl.STATIC_DRAW);
    lineStripVao = gl.createVertexArray();
    gl.bindVertexArray(lineStripVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineStripVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    for (let k = 0; k < 6; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, LINE_FLOATS * 4, k * 16);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 2, gl.FLOAT, false, LINE_FLOATS * 4, 96);
    gl.vertexAttribDivisor(7, 1);

    const wsData = new Float32Array(WEAVE_VERTS * 2);
    for (let i = 0; i <= WEAVE_SEGS; i++) {
      const uVal = -1 + (2 * i) / WEAVE_SEGS;
      wsData[4 * i] = uVal; wsData[4 * i + 1] = -1;
      wsData[4 * i + 2] = uVal; wsData[4 * i + 3] = 1;
    }
    weaveStripVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveStripVbo);
    gl.bufferData(gl.ARRAY_BUFFER, wsData, gl.STATIC_DRAW);
    weaveInstVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, weaveBuf.byteLength, gl.DYNAMIC_DRAW);
    weaveVao = gl.createVertexArray();
    gl.bindVertexArray(weaveVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveStripVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, WEAVE_FLOATS * 4, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, WEAVE_FLOATS * 4, 16);
    gl.vertexAttribDivisor(2, 1);

    flatVao = gl.createVertexArray();
    gl.bindVertexArray(flatVao);
    flatVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, flatVbo);
    gl.bufferData(gl.ARRAY_BUFFER, flatBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    kagomeVao = gl.createVertexArray();
    gl.bindVertexArray(kagomeVao);
    kagomeVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, kagomeVbo);
    gl.bufferData(gl.ARRAY_BUFFER, kagomeVtxBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
    gl.bindVertexArray(null);

    flowBlur = createFlowBlurPass(gl);
    if (spherePass) { try { spherePass.dispose(); } catch { /* ignore */ } spherePass = null; }
    lastSphereArgs = null;
    chartSlots.length = 0;
    chartUploadSlots.length = 0;
    sharpDrsSlots.length = 0;
    activeChartSlot = null;
    chartSrcFlipped = false;
    sharpAnchorSlot = null;
    sharpAnchorMeta = null;
    lastPreparedW = 0;
    lastPreparedH = 0;
    lastPreparedSharpSrgb = null;
    commaCache = new WeakMap();
    if (externalTmpSlot) {
      if (externalTmpSlot.tex) gl.deleteTexture(externalTmpSlot.tex);
      if (externalTmpSlot.fbo) gl.deleteFramebuffer(externalTmpSlot.fbo);
      externalTmpSlot = null;
    }
    srgbFboCap = null;
    canRenderSrgbFbo();
    programsWarmed = false;
    prewarmPrograms();

    polyCache.clear();
    fillPolyCache.clear();
    stripPool.length = 0;
    lastCollarRef = null;
    lastKind = 'H';
    lastBlurActive = false;
    lastBlurTaps = 0;
    lastBlurPasses = 0;
    lastDrewCones = false;
    lastDrewLines = false;
    lastDrewSegs = false;
    lastDrewIdeal = false;
    lastDrewOverlay = false;
    lastDrsScale = 1.0;
    ready = true;
  }

  function prewarmPrograms() {
    if (programsWarmed) return;
    // Warm up every ground, ribbon, dot, cone, comma, funnel, line, weave, kagome, and flow-blur PSO at init
    // so Safari Metal / ANGLE never stalls on first scroll or first print switch.
    const warmSlot = ensureChartTargets(2, 2);
    const warmG = chartGeom('disc', 2, 2, 0);
    beginChartSharp(2, 2, warmSlot);
    gl.disable(gl.BLEND);
    gl.useProgram(groundP.prog);
    gl.bindVertexArray(emptyVao);
    gl.uniform2f(groundP.u.uSize, 2, 2);
    gl.uniform2f(groundP.u.uInvPxScale, 1, 1);
    gl.uniform2f(groundP.u.uCenter, 1, 1);
    gl.uniform1f(groundP.u.uRpx, 1);
    gl.uniform1f(groundP.u.uDpr, 1);
    gl.uniform3f(groundP.u.uGround, 0.05, 0.07, 0.07);
    setChartUniforms(groundP.u, warmG);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    flatBuf[0] = 0; flatBuf[1] = 0; flatBuf[2] = 2; flatBuf[3] = 0; flatBuf[4] = 1; flatBuf[5] = 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, flatVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, flatBuf.subarray(0, 6));
    gl.useProgram(flatP.prog);
    gl.bindVertexArray(flatVao);
    gl.uniform2f(flatP.u.uSize, 2, 2);
    gl.uniform4f(flatP.u.uColor, 0, 0.4, 0.7, 0.1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    funnelBuf[0] = 1; funnelBuf[1] = 0; funnelBuf[2] = 0; funnelBuf[3] = 1;
    funnelBuf[4] = 0.5; funnelBuf[5] = 0.5; funnelBuf[6] = 0.5; funnelBuf[7] = 0.1;
    funnelBuf[8] = 1; funnelBuf[9] = 0.42; funnelBuf[10] = 0; funnelBuf[11] = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, funnelVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, funnelBuf.subarray(0, 12));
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

    instBuf[0] = 1; instBuf[1] = 0; instBuf[2] = 0;
    instBuf[3] = 0; instBuf[4] = 1; instBuf[5] = 0;
    instBuf[6] = 0; instBuf[7] = 0; instBuf[8] = 1;
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, 9));

    const warmStrip = createStripVao([[0, 0, 1], [0.02, 0, 1], [0, 0.02, 1]]);
    gl.useProgram(ribbonP.prog);
    bindInstAttrib(warmStrip, instVbo, 0);
    gl.uniform2f(ribbonP.u.uSize, 2, 2);
    gl.uniform2f(ribbonP.u.uCenter, 1, 1);
    gl.uniform1f(ribbonP.u.uRpx, 1);
    gl.uniform1f(ribbonP.u.uDpr, 1);
    gl.uniform1f(ribbonP.u.uRib2, 0.15);
    gl.uniform1f(ribbonP.u.uWmax, 11);
    setChartUniforms(ribbonP.u, warmG);
    if (ribbonP.u.uFadeZ) gl.uniform2f(ribbonP.u.uFadeZ, 0, 0);
    if (ribbonP.u.uCenterPt) gl.uniform3f(ribbonP.u.uCenterPt, 0, 0, 1);
    gl.uniform2f(ribbonP.u.uPass, 0, 0);
    if (ribbonP.u.uThin) gl.uniform1f(ribbonP.u.uThin, 0);
    gl.uniform4f(ribbonP.u.uColor, 0, 0.4, 0.7, 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, warmStrip.vertCount, 1);
    recycleStrip(warmStrip);

    gl.useProgram(dotP.prog);
    bindDotInstAttrib(instVbo, 0);
    gl.uniform2f(dotP.u.uSize, 2, 2);
    gl.uniform2f(dotP.u.uCenter, 1, 1);
    gl.uniform1f(dotP.u.uRpx, 1);
    gl.uniform1f(dotP.u.uDpr, 1);
    gl.uniform1f(dotP.u.uRib2, 0.15);
    gl.uniform1f(dotP.u.uWmax, 11);
    setChartUniforms(dotP.u, warmG);
    if (dotP.u.uFadeZ) gl.uniform2f(dotP.u.uFadeZ, 0, 0);
    gl.uniform3f(dotP.u.uPt, 0, 0, 1);
    gl.uniform2f(dotP.u.uPass, 0, 0);
    if (dotP.u.uThin) gl.uniform1f(dotP.u.uThin, 0);
    gl.uniform4f(dotP.u.uColor, 0, 0.4, 0.7, 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);

    const warmCommaMesh = buildCommaMeshData([[[0, 0, 1], [0.02, 0, 1], [0, 0.02, 1]]], ID3, true, false);
    if (warmCommaMesh.vertCount > 0) {
      const warmCommaSlot = createCommaMeshVao(warmCommaMesh.data, warmCommaMesh.vertCount);
      gl.useProgram(commaP.prog);
      gl.uniform2f(commaP.u.uSize, 2, 2);
      gl.uniform2f(commaP.u.uCenter, 1, 1);
      gl.uniform1f(commaP.u.uRpx, 1);
      gl.uniform1f(commaP.u.uDpr, 1);
      setChartUniforms(commaP.u, warmG);
      gl.uniform4f(commaP.u.uColor, 0, 0.4, 0.7, 1);
      bindCommaInstAttrib(warmCommaSlot, instVbo, 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, warmCommaSlot.vertCount, 1);
      gl.deleteVertexArray(warmCommaSlot.vao);
      gl.deleteBuffer(warmCommaSlot.vbo);
    }

    coneBuf.fill(0, 0, CONE_FLOATS);
    coneBuf[0] = 1; coneBuf[1] = 1; coneBuf[2] = 2; coneBuf[3] = 0.5;
    coneBuf[4] = 0.5; coneBuf[5] = 0.5; coneBuf[6] = 0.5; coneBuf[7] = 1;
    coneBuf[8] = 0.1; coneBuf[9] = 0.1; coneBuf[10] = 0.1; coneBuf[11] = 1;
    coneBuf[12] = 3; coneBuf[13] = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, coneBuf.subarray(0, CONE_FLOATS));
    gl.useProgram(coneP.prog);
    gl.bindVertexArray(coneVao);
    gl.uniform2f(coneP.u.uSize, 2, 2);
    gl.uniform2f(coneP.u.uCenter, 1, 1);
    gl.uniform1f(coneP.u.uRpx, 1);
    gl.uniform1f(coneP.u.uDpr, 1);
    if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, 1);
    setChartUniforms(coneP.u, warmG);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);

    lineBuf.fill(0, 0, LINE_FLOATS);
    lineBuf[0] = 1; lineBuf[3] = 0.65;
    lineBuf[4] = 0; lineBuf[5] = 0; lineBuf[6] = 2; lineBuf[7] = 2;
    lineBuf[8] = 0.5; lineBuf[9] = 0.5; lineBuf[10] = 0.5; lineBuf[11] = 0.5;
    lineBuf[15] = 1;
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineBuf.subarray(0, LINE_FLOATS));
    gl.useProgram(lineP.prog);
    gl.bindVertexArray(lineStripVao);
    gl.uniform2f(lineP.u.uSize, 2, 2);
    gl.uniform2f(lineP.u.uCenter, 1, 1);
    gl.uniform1f(lineP.u.uRpx, 1);
    gl.uniform1f(lineP.u.uDpr, 1);
    if (lineP.u.uArcStrip) gl.uniform1f(lineP.u.uArcStrip, 1.0);
    setChartUniforms(lineP.u, warmG);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, LINE_STRIP_VERTS, 1);
    weaveBuf[0] = 1; weaveBuf[1] = 0; weaveBuf[2] = 0; weaveBuf[3] = 0.03;
    weaveBuf[4] = 0; weaveBuf[5] = 3.14; weaveBuf[6] = 0; weaveBuf[7] = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, weaveBuf.subarray(0, WEAVE_FLOATS));
    gl.useProgram(weaveP.prog);
    gl.bindVertexArray(weaveVao);
    gl.uniform2f(weaveP.u.uSize, 2, 2);
    gl.uniform2f(weaveP.u.uCenter, 1, 1);
    gl.uniform1f(weaveP.u.uRpx, 1);
    gl.uniform1f(weaveP.u.uDpr, 1);
    gl.uniform1f(weaveP.u.uHalfMul, 1);
    gl.uniform1f(weaveP.u.uHalfAdd, 0);
    gl.uniform4f(weaveP.u.uColor, 0, 0.4, 0.7, 1);
    setChartUniforms(weaveP.u, warmG);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, 1);
    kagomeVtxBuf[0] = 0; kagomeVtxBuf[1] = 0; kagomeVtxBuf[2] = 1;
    kagomeVtxBuf[3] = 2; kagomeVtxBuf[4] = 0; kagomeVtxBuf[5] = 1;
    kagomeVtxBuf[6] = 1; kagomeVtxBuf[7] = 2; kagomeVtxBuf[8] = 1;
    gl.bindBuffer(gl.ARRAY_BUFFER, kagomeVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, kagomeVtxBuf.subarray(0, 9));
    gl.useProgram(kagomePolyP.prog);
    gl.bindVertexArray(kagomeVao);
    gl.uniform2f(kagomePolyP.u.uSize, 2, 2);
    gl.uniform2f(kagomePolyP.u.uCenter, 1, 1);
    gl.uniform1f(kagomePolyP.u.uRpx, 1);
    gl.uniform1f(kagomePolyP.u.uDpr, 1);
    gl.uniform4f(kagomePolyP.u.uColor, 0, 0.4, 0.7, 1);
    setChartUniforms(kagomePolyP.u, warmG);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const warmMotion = { X: { k: 0, br: 0, bi: 0 }, gate: 0, frameT: 1 / 60, lattice: null };
    for (const ch of ['uhp', 'klein']) {
      runChartBlurPass(warmSlot.sharpTex, warmSlot.tmpFbo, 2, 2, {
        G: chartGeom(ch, 2, 2, 0), gW: 2, gH: 2, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0,
      });
    }
    runFastDiscBlurPass(warmSlot.sharpTex, warmSlot.tmpFbo, 2, 2, {
      G: warmG, gW: 2, gH: 2, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0,
    });
    runFastPlaneBlurPass(warmSlot.sharpTex, warmSlot.tmpFbo, 2, 2, {
      G: warmG, gW: 2, gH: 2, scalePx: 1, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0,
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    programsWarmed = true;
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
    sharpAnchorSlot = null;
    sharpAnchorMeta = null;
    resetPixelProbe();
    glCanvas.style.visibility = 'hidden';
  });
  glCanvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    resetPixelProbe();
    try { initResources(); } catch { ready = false; }
  });

  function recycleStrip(slot) {
    if (!slot) return;
    if (stripPool.length < 512) stripPool.push(slot);
    else {
      if (slot.vao) gl.deleteVertexArray(slot.vao);
      if (slot.vbo) gl.deleteBuffer(slot.vbo);
    }
  }

  function recyclePolyCache() {
    for (const entry of polyCache.values()) {
      recycleStrip(entry.tiny);
      recycleStrip(entry.mid);
      recycleStrip(entry.lo);
      recycleStrip(entry.hi);
    }
    polyCache.clear();
    for (const entry of fillPolyCache.values()) {
      if (entry.slot) {
        gl.deleteVertexArray(entry.slot.vao);
        gl.deleteBuffer(entry.slot.vbo);
      }
    }
    fillPolyCache.clear();
  }

  function createStripVao(poly) {
    const { data, vertCount } = buildStripData(poly);
    let slot = stripPool.pop();
    if (!slot) {
      const vao = gl.createVertexArray();
      const vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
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
      slot = { vao, vbo, capBytes: 0, vertCount: 0, boundVbo: instVbo, boundOff: 0 };
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.vbo);
    if (data.byteLength > slot.capBytes) {
      slot.capBytes = Math.max(data.byteLength, slot.capBytes ? slot.capBytes * 2 : 0);
      gl.bufferData(gl.ARRAY_BUFFER, slot.capBytes, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    slot.vertCount = vertCount;
    return slot;
  }

  function bindInstAttrib(slot, targetVbo, targetOff) {
    gl.bindVertexArray(slot.vao);
    if (slot.boundVbo !== targetVbo || slot.boundOff !== targetOff) {
      gl.bindBuffer(gl.ARRAY_BUFFER, targetVbo);
      for (let k = 0; k < 3; k++) {
        gl.vertexAttribPointer(4 + k, 3, gl.FLOAT, false, 36, targetOff + k * 12);
      }
      slot.boundVbo = targetVbo;
      slot.boundOff = targetOff;
    }
  }

  function bindCommaInstAttrib(slot, targetVbo, targetOff) {
    gl.bindVertexArray(slot.vao);
    if (slot.boundVbo !== targetVbo || slot.boundOff !== targetOff) {
      gl.bindBuffer(gl.ARRAY_BUFFER, targetVbo);
      for (let k = 0; k < 3; k++) {
        gl.vertexAttribPointer(3 + k, 3, gl.FLOAT, false, 36, targetOff + k * 12);
      }
      slot.boundVbo = targetVbo;
      slot.boundOff = targetOff;
    }
  }

  function createCommaMeshVao(data, vertCount) {
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = 32;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(3 + k);
      gl.vertexAttribPointer(3 + k, 3, gl.FLOAT, false, 36, k * 12);
      gl.vertexAttribDivisor(3 + k, 1);
    }
    gl.bindVertexArray(null);
    return { vao, vbo, vertCount, boundVbo: instVbo, boundOff: 0 };
  }

  function getCommaEntry(polys, C, isHyp) {
    const frameKey = `${C[0].toFixed(6)},${C[1].toFixed(6)},${C[2].toFixed(6)},${C[3].toFixed(6)},${C[4].toFixed(6)},${C[5].toFixed(6)},${C[6].toFixed(6)},${C[7].toFixed(6)},${C[8].toFixed(6)}|${isHyp ? 1 : 0}`;
    let entry = commaCache.get(polys);
    if (entry && entry.frameKey === frameKey) return entry;
    if (entry) {
      if (entry.hi) { gl.deleteVertexArray(entry.hi.vao); gl.deleteBuffer(entry.hi.vbo); }
      if (entry.lo) { gl.deleteVertexArray(entry.lo.vao); gl.deleteBuffer(entry.lo.vbo); }
    }
    const hiMesh = buildCommaMeshData(polys, C, isHyp, true);
    const hi = hiMesh.vertCount > 0 ? createCommaMeshVao(hiMesh.data, hiMesh.vertCount) : null;
    let lo = null;
    if (isHyp) {
      const loMesh = buildCommaMeshData(polys, C, isHyp, false);
      lo = loMesh.vertCount > 0 ? createCommaMeshVao(loMesh.data, loMesh.vertCount) : null;
    }
    entry = { frameKey, hi, lo };
    commaCache.set(polys, entry);
    return entry;
  }

  function bindDotInstAttrib(targetVbo, targetOff) {
    gl.bindVertexArray(dotVao);
    if (dotBoundVbo !== targetVbo || dotBoundOff !== targetOff) {
      gl.bindBuffer(gl.ARRAY_BUFFER, targetVbo);
      for (let k = 0; k < 3; k++) {
        gl.vertexAttribPointer(1 + k, 3, gl.FLOAT, false, 36, targetOff + k * 12);
      }
      dotBoundVbo = targetVbo;
      dotBoundOff = targetOff;
    }
  }

  function getPolyEntry(poly, isEuclid = false) {
    let entry = polyCache.get(poly);
    if (entry) return entry;
    if (isCollapsedPoly(poly)) {
      const z0 = isEuclid ? 1 : Math.max(1, poly[0][2] || 1);
      const r0 = isEuclid ? 0 : Math.acosh(z0);
      entry = { collapsed: true, pt: poly[0], maxExtent: 0, maxR: r0, maxScaleMul: Math.exp(r0), sinhMaxR: Math.sinh(r0), expNegMaxR: Math.exp(-r0) };
      polyCache.set(poly, entry);
      return entry;
    }
    const lo = createStripVao(poly);
    let tiny = null;
    let mid = null;
    let hi = null;
    let hiFactor = 0;
    let maxExtent = 0;
    let maxR = 0;
    let maxScaleMul = 1;
    let sinhMaxR = 0;
    let expNegMaxR = 1;
    if (isEuclid) {
      for (let i = 0; i < poly.length; i++) {
        const r = Math.hypot(poly[i][0], poly[i][1]);
        if (r > maxExtent) maxExtent = r;
      }
      const sub = subdivideE2(poly);
      if (sub.sub) {
        hi = createStripVao(sub.pts);
        hiFactor = 1;
      }
    } else {
      const sub = subdivideH2(poly);
      let maxZ = sub.maxZ || 1;
      let sx = 0, sy = 0, sz = 0;
      for (let i = 0; i < poly.length; i++) {
        if (poly[i][2] > maxZ) maxZ = poly[i][2];
        sx += poly[i][0]; sy += poly[i][1]; sz += poly[i][2];
      }
      const mn = Math.sqrt(Math.max(1e-12, sz * sz - sx * sx - sy * sy));
      const centerPt = (!poly.open && mn > 1e-6) ? [sx / mn, sy / mn, sz / mn] : [0, 0, 1];
      maxR = Math.acosh(Math.max(1, maxZ));
      maxScaleMul = Math.exp(maxR);
      sinhMaxR = Math.sinh(maxR);
      expNegMaxR = 1 / maxScaleMul;
      maxExtent = 2.0 * maxZ;
      if (!poly.open && poly.length >= 24) {
        tiny = createStripVao(decimateClosedPoly(poly, 4));
        mid = createStripVao(decimateClosedPoly(poly, 2));
      }
      if (sub.sub) {
        hi = createStripVao(sub.pts);
        hiFactor = 2.0 * maxScaleMul * sub.maxDs;
      }
      entry = { collapsed: false, tiny, mid, lo, hi, hiFactor, maxExtent, maxR, maxScaleMul, sinhMaxR, expNegMaxR, centerPt };
      polyCache.set(poly, entry);
      return entry;
    }
    entry = { collapsed: false, tiny, mid, lo, hi, hiFactor, maxExtent, maxR, maxScaleMul, sinhMaxR, expNegMaxR, centerPt: [0, 0, 1] };
    polyCache.set(poly, entry);
    return entry;
  }

  function getFillPolyEntry(poly, isEuclid = false) {
    let entry = fillPolyCache.get(poly);
    if (entry) return entry;
    let maxExtent = 0, maxR = 0, maxScaleMul = 1, sinhMaxR = 0, expNegMaxR = 1;
    if (isEuclid) {
      for (let i = 0; i < poly.length; i++) {
        const r = Math.hypot(poly[i][0], poly[i][1]);
        if (r > maxExtent) maxExtent = r;
      }
    } else {
      let maxZ = 1;
      for (let i = 0; i < poly.length; i++) {
        if (poly[i][2] > maxZ) maxZ = poly[i][2];
      }
      maxR = Math.acosh(Math.max(1, maxZ));
      maxScaleMul = Math.exp(maxR);
      sinhMaxR = Math.sinh(maxR);
      expNegMaxR = 1 / maxScaleMul;
      maxExtent = 2.0 * maxZ;
    }
    const mesh = buildCommaMeshData([poly], ID3, !isEuclid, false);
    const slot = mesh.vertCount > 0 ? createCommaMeshVao(mesh.data, mesh.vertCount) : null;
    entry = { slot, maxExtent, maxR, maxScaleMul, sinhMaxR, expNegMaxR };
    fillPolyCache.set(poly, entry);
    return entry;
  }

  function ensureInstCap(count) {
    const need = count * 9;
    if (need <= instBuf.length) return;
    let next = instBuf.length;
    while (next < need) next *= 2;
    instBuf = new Float32Array(next);
    loInstBuf = new Float32Array(next);
    midInstBuf = new Float32Array(next);
    tinyInstBuf = new Float32Array(next);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, instBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, loInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, loInstBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, midInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, midInstBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, tinyInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, tinyInstBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function ensureWeaveCap(count) {
    const need = count * WEAVE_FLOATS;
    if (need <= weaveBuf.length) return;
    let next = weaveBuf.length;
    while (next < need) next *= 2;
    weaveBuf = new Float32Array(next);
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, weaveBuf.byteLength, gl.DYNAMIC_DRAW);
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

  // The lines are put in one at a time, and room is asked for before each: what is in the buffer already has to
  // come along when it grows. Until Fri 4 Dec 2026 it did not: in the one frame where the buffer grew, every line put
  // in before the growth was nothing, and only the last ones were drawn. They are the farthest, so a kaleidoscope of
  // many lines opened with its mirrors drawn in a band by the rim and nowhere else, and was right from the next
  // frame on (his note of that day, of *732: "there are some uncomfortably bright white lines on the corners, on the
  // sides of the disc ... And the rest is gray. But when I move once, everything becomes white. So there's a bug in
  // the original placement"). The same held for the flat strips below (ensureFlatCap).
  function ensureLineCap(count) {
    const need = count * LINE_FLOATS;
    if (need <= lineBuf.length) return;
    let next = lineBuf.length;
    while (next < need) next *= 2;
    const grown = new Float32Array(next);
    grown.set(lineBuf);
    lineBuf = grown;
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferData(gl.ARRAY_BUFFER, lineBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function ensureFlatCap(floatsNeeded) {
    if (floatsNeeded <= flatBuf.length) return;
    let next = flatBuf.length;
    while (next < floatsNeeded) next *= 2;
    const grown = new Float32Array(next);
    grown.set(flatBuf);                              // (filled a strip at a time, as the lines are: see ensureLineCap)
    flatBuf = grown;
    gl.bindBuffer(gl.ARRAY_BUFFER, flatVbo);
    gl.bufferData(gl.ARRAY_BUFFER, flatBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function ensureKagomeCap(floatsNeeded) {
    if (floatsNeeded <= kagomeVtxBuf.length) return;
    let next = kagomeVtxBuf.length;
    while (next < floatsNeeded) next *= 2;
    kagomeVtxBuf = new Float32Array(next);
    gl.bindBuffer(gl.ARRAY_BUFFER, kagomeVbo);
    gl.bufferData(gl.ARRAY_BUFFER, kagomeVtxBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function safeHexRgb(hex, fallback) {
    if (typeof hex === 'string' && hex.length >= 7 && hex[0] === '#') return parseHexRgb(hex);
    return fallback;
  }

  const clampPatZoom = (z) => (Number.isFinite(z) && z > 0 ? Math.max(0.35, Math.min(32.0, z)) : 1);

  function resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom = 1) {
    let G = chartGeom(chart, W, H, uhpAngle, zoom);
    if (G.zoom === undefined) {
      const zm = clampPatZoom(zoom);
      if (zm !== 1) {
        const RpxBase = G.Rpx;
        const y0Base = G.y0;
        const SBase = G.S;
        const cyUhp = y0Base - SBase;
        const S = SBase * zm;
        const y0 = cyUhp + S;
        const zRpx = RpxBase * zm;
        const originScale = G.chartId === 1 ? S : G.chartId === 2 ? zRpx : zRpx / 2;
        G = { ...G, Rpx: zRpx, RpxBase, y0, y0Base, S, SBase, originScale, zoom: zm };
      }
    }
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
      W, H, dpr, cx, cy, Rpx, scaleE = 1, kind = 'H', ground, edge, dark, ribbon, collar, byF, rims, colors, selC, selK = null, n,
      motion = null, cones = null, mark = null, ink = null, mirrorInk = null, funnels = null, orders = null, frames = null, markUnit = null,
      lines = null, segs = null, glides = null, ideal = null,
      weave = null, woven = false, gap = 0.5, levelGap = 0, commas = null,
      chart = 'disc', uhpAngle = 0, zoom = 1, lod = 0, drsTier = 0, sceneR = 0,
    } = args;
    const isEuclid = kind === 'E';
    const zWmax = Math.max(1, Number.isFinite(zoom) && zoom > 0 ? zoom : 1);
    const G = resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom);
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
    if (lastCollarRef !== collar || lastKind !== kind) {
      recyclePolyCache();
      lastCollarRef = collar;
      lastKind = kind;
    }

    const tierIdx = drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : 0;
    const chartScale = isEuclid ? scaleE : (G.chartId === 1 ? G.S : G.Rpx);
    const useFastBlur = !!flag('blur.fast') && (!motion || !(motion.gate > 0));
    const useChartBlur = !isEuclid && G.chartId !== 0;
    const blurCapable = useChartBlur
      ? !!flowChartP
      : (useFastBlur ? !!(flowDiscFastP && flowPlaneFastP) : !!(flowBlur && flowBlur.isReady()));
    const rawTravel = motion && motion.open > 0
      ? (isEuclid ? eMaxTravelPx(motion.X, motion.open, W, H, G.cx, G.cy, scaleE) : psuMaxTravel(motion.X, motion.open) * chartScale)
      : 0;
    const useBlur = !!(motion && motion.open > 0 && blurCapable && rawTravel >= 0.35);
    const travel = useBlur && !isEuclid && G.chartId === 1
      ? Math.max(rawTravel, uhpMaxTravelPx(G, W, H, motion.X, motion.open))
      : rawTravel;
    const useSlotBlur = useBlur && (useChartBlur || useFastBlur);
    const useCaptureSharp = !!(
      !useBlur && args.captureSharp && !isEuclid && (G.chartId === 0 || G.chartId === 2)
      && (G.chartId === 0 ? !!flowDiscFastP : !!flowChartP)
    );

    let targetW = wPx;
    let targetH = hPx;
    let sharpDrsSlot = null;
    if (useBlur) {
      if (!useSlotBlur) {
        const sz = flowBlur.beginSharpTier(tierIdx);
        if (sz) { targetW = sz.w; targetH = sz.h; }
        else flowBlur.beginSharp(wPx, hPx);
      } else {
        const slot = chartSlots[tierIdx] || chartSlots[0];
        const s = beginChartSharp(wPx, hPx, slot);
        targetW = s.w; targetH = s.h;
      }
    } else if (useCaptureSharp) {
      const slot = chartSlots[0];
      const s = beginChartSharp(wPx, hPx, slot);
      targetW = s.w; targetH = s.h;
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
    const sharpLinear = !!((useSlotBlur || useCaptureSharp) && activeChartSlot && activeChartSlot.sharpSrgb);
    const fboDpr = dpr * (targetW / wPx);
    const chartRpx = isEuclid ? scaleE : G.Rpx;
    const useCull = !!flag('chain.cull');
    const sceneRes = renderSceneContent({
      W, H, targetW, targetH, fboDpr, G, isEuclid, sharpLinear,
      ground, edge, dark, ribbon, collar, byF, rims, colors, selC, selK, n,
      cones, mark, ink, mirrorInk, funnels, orders, frames, markUnit,
      lines, segs, glides, ideal, weave, woven, gap, levelGap, commas,
      scaleE, zoom, lod, sceneR, useBlur, travel,
      drawGround: true, drawCones: true, drawLines: true, useCull,
    });
    lastDrewCones = sceneRes.drewCones;
    lastDrewLines = sceneRes.drewLines;
    lastDrewSegs = sceneRes.drewSegs;
    lastDrewIdeal = sceneRes.drewIdeal;
    lastDrewOverlay = true;

    let savedAnchor = false;
    if (useBlur) {
      let info;
      if (!useSlotBlur) {
        info = flowBlur.applyBlur({
          kind: isEuclid ? 'E' : 'H',
          gW: W,
          gH: H,
          cxL: G.cx,
          cyL: G.cy,
          scalePx: chartRpx,
          dstW: wPx,
          dstH: hPx,
          motion,
        });
      } else {
        info = applyFastBlur({ isEuclid, G, gW: W, gH: H, scalePx: chartRpx, dstW: wPx, dstH: hPx, motion, travelPx: travel });
        if (!isEuclid && (G.chartId === 0 || G.chartId === 2) && activeChartSlot && activeChartSlot.sharpTex) {
          savedAnchor = true;
        }
      }
      lastBlurActive = true;
      lastBlurPasses = info && info.passes ? info.passes : (motion.passes === 1 ? 1 : 2);
      lastBlurJitter = !!(info && info.jitter);
      lastBlurTaps = info && info.taps ? info.taps : (motion.taps || 12);
    } else if (useCaptureSharp && activeChartSlot && activeChartSlot.sharpTex) {
      const s = activeChartSlot;
      const runPass = G.chartId === 0 ? runFastDiscBlurPass : runChartBlurPass;
      runPass(s.sharpTex, null, wPx, hPx, {
        G, gW: W, gH: H, motion: null, tau0: 0, tau1: 0, taps: 1,
        srcFlipY: 0, srcLinear: s.sharpSrgb ? 1 : 0, dstLinear: 0,
        reprojPsu: [1, 0, 0, 0], srcRect: [G.cx, H - G.cy, G.Rpx, 1],
      });
      gl.bindTexture(gl.TEXTURE_2D, null);
      savedAnchor = true;
      lastBlurActive = false;
      lastBlurPasses = 0;
      lastBlurTaps = 0;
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

    lastDrsScale = useBlur ? targetW / wPx : sharpDrsSlot ? sharpScales[tierIdx] : 1.0;
    lastPxPerCss = dpr * (targetW / wPx);
    if (savedAnchor) {
      sharpAnchorSlot = activeChartSlot;
      sharpAnchorMeta = {
        W, H, dpr, cx: G.cx, cy: G.cy, Rpx: G.Rpx, chartId: G.chartId, flipped: false,
        drewCones: lastDrewCones, drewLines: lastDrewLines, drewSegs: lastDrewSegs,
        drewIdeal: lastDrewIdeal, drewOverlay: lastDrewOverlay, drsScale: lastDrsScale, pxPerCss: lastPxPerCss,
      };
    } else {
      sharpAnchorSlot = null;
      sharpAnchorMeta = null;
    }

    gl.bindVertexArray(null);
    drewDefaultFboThisFrame = true;
    return true;
  }

  function ensureExternalTmp(w, h) {
    const rw = Math.max(2, w | 0);
    const rh = Math.max(2, h | 0);
    if (!externalTmpSlot) {
      externalTmpSlot = { fbo: gl.createFramebuffer(), tex: null, w: 0, h: 0, srgb: false };
    }
    if (externalTmpSlot.tex && externalTmpSlot.w === rw && externalTmpSlot.h === rh) return externalTmpSlot;
    if (externalTmpSlot.tex) gl.deleteTexture(externalTmpSlot.tex);
    externalTmpSlot.w = rw;
    externalTmpSlot.h = rh;
    const useSrgb = canRenderSrgbFbo();
    externalTmpSlot.tex = makeChartTex(rw, rh, useSrgb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, externalTmpSlot.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, externalTmpSlot.tex, 0);
    externalTmpSlot.srgb = useSrgb;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return externalTmpSlot;
  }

  function renderSceneContent({
    W, H, targetW, targetH, fboDpr, G, isEuclid, sharpLinear,
    ground, edge, dark, ribbon, collar, byF, rims, colors, selC, selK, n,
    cones, mark, ink, mirrorInk, funnels, orders, frames, markUnit,
    lines, segs, glides, ideal, weave, woven, gap, levelGap, commas,
    scaleE = 1, zoom = 1, lod = 0, sceneR = 0, useBlur = false, travel = 0,
    drawGround = true, drawCones = false, drawLines = true, useCull = true,
  }) {
    const zWmax = Math.max(1, Number.isFinite(zoom) && zoom > 0 ? zoom : 1);
    const chartScale = isEuclid ? scaleE : (G.chartId === 1 ? G.S : G.Rpx);
    const c3 = (rgb) => (sharpLinear ? rgbToLin(rgb) : rgb);
    const chartRpx = isEuclid ? scaleE : G.Rpx;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    const gRgb = parseHexRgb(ground);
    const gCol = c3(gRgb);
    const c4Over = (rgba) => (sharpLinear ? rgbaOverGroundToLin(rgba, gRgb, gCol) : rgba);
    if (drawGround) {
      gl.disable(gl.BLEND);
      gl.useProgram(groundP.prog);
      gl.bindVertexArray(emptyVao);
      gl.uniform2f(groundP.u.uSize, W, H);
      gl.uniform2f(groundP.u.uInvPxScale, W / targetW, H / targetH);
      gl.uniform2f(groundP.u.uCenter, G.cx, G.cy);
      gl.uniform1f(groundP.u.uRpx, chartRpx);
      gl.uniform1f(groundP.u.uDpr, fboDpr);
      gl.uniform3f(groundP.u.uGround, gCol[0], gCol[1], gCol[2]);
      setChartUniforms(groundP.u, G, isEuclid);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const edgeRgb = parseHexRgb(edge);
    const hiCol = c4Over(dark ? [1, 214 / 255, 64 / 255, 0.9] : [1, 196 / 255, 0, 0.95]);

    if (isEuclid && lines && lines.length) {
      let openCount = 0;
      const big = Math.hypot(W, H) / Math.max(1e-6, scaleE) + 4;
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (!l.open || !l.p || !l.t) continue;
        const tx0 = l.t[0], ty0 = l.t[1], nx0 = -ty0, ny0 = tx0;
        const side = l.p[0] * nx0 + l.p[1] * ny0 >= 0 ? 1 : -1;
        const ox = side * nx0 * big, oy = side * ny0 * big;
        const ax = G.cx + scaleE * (l.p[0] - tx0 * big), ay = G.cy - scaleE * (l.p[1] - ty0 * big);
        const bx = G.cx + scaleE * (l.p[0] + tx0 * big), by = G.cy - scaleE * (l.p[1] + ty0 * big);
        const cx1 = G.cx + scaleE * (l.p[0] + tx0 * big + ox), cy1 = G.cy - scaleE * (l.p[1] + ty0 * big + oy);
        const dx1 = G.cx + scaleE * (l.p[0] - tx0 * big + ox), dy1 = G.cy - scaleE * (l.p[1] - ty0 * big + oy);
        const base = openCount * 12;
        ensureFlatCap(base + 12);
        flatBuf[base] = ax; flatBuf[base + 1] = ay;
        flatBuf[base + 2] = bx; flatBuf[base + 3] = by;
        flatBuf[base + 4] = cx1; flatBuf[base + 5] = cy1;
        flatBuf[base + 6] = ax; flatBuf[base + 7] = ay;
        flatBuf[base + 8] = cx1; flatBuf[base + 9] = cy1;
        flatBuf[base + 10] = dx1; flatBuf[base + 11] = dy1;
        openCount++;
      }
      if (openCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, flatVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, flatBuf.subarray(0, openCount * 12));
        gl.useProgram(flatP.prog);
        gl.bindVertexArray(flatVao);
        gl.uniform2f(flatP.u.uSize, W, H);
        const openFill = c4Over(dark ? [90 / 255, 140 / 255, 145 / 255, 0.11] : [0, 114 / 255, 178 / 255, 0.065]);
        gl.uniform4f(flatP.u.uColor, openFill[0], openFill[1], openFill[2], openFill[3]);
        gl.drawArrays(gl.TRIANGLES, 0, openCount * 6);
      }
    }

    let funnelCount = 0;
    if (!isEuclid && funnels && funnels.length) {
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
        const fcRgb = safeHexRgb(colors[l.f], gRgb);
        const fc = c3(fcRgb);
        const tintA = baseTint * (on ? 2 : 1);
        const tintAL = sharpLinear ? c4Over([fcRgb[0], fcRgb[1], fcRgb[2], tintA])[3] : tintA;
        const levelAL = sharpLinear ? c4Over([fcRgb[0], fcRgb[1], fcRgb[2], baseLevel])[3] : baseLevel;
        const o = funnelCount * 12;
        funnelBuf[o] = nx;
        funnelBuf[o + 1] = ny;
        funnelBuf[o + 2] = nz;
        funnelBuf[o + 3] = showLevels;
        funnelBuf[o + 4] = fc[0];
        funnelBuf[o + 5] = fc[1];
        funnelBuf[o + 6] = fc[2];
        funnelBuf[o + 7] = tintAL;
        funnelBuf[o + 8] = on ? 1 : 0;
        funnelBuf[o + 9] = levelAL;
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
        setChartUniforms(funnelP.u, G, false);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, funnelCount);
      }
    }

    const hasRims = !!(rims && rims.length);
    const isDisc = !isEuclid && G.chartId === 0;
    const isUhp = !isEuclid && G.chartId === 1;
    const isKlein = !isEuclid && G.chartId === 2;

    let rimByF = null;
    if (hasRims) {
      rimByF = Array.from({ length: n }, () => []);
      for (let i = 0; i < rims.length; i++) {
        const r = rims[i];
        if (r && r.f >= 0 && r.f < n) rimByF[r.f].push(r);
      }
    }

    // 2.4. Native WebGL2 smooth Commas (instanced triangulated comma pinwheels with 1-px AA fringe)
    if (commas && commas.polys) {
      for (let f = n - 1; f >= 0; f--) {
        const polys = commas.polys[f];
        const C = commas.frames && commas.frames[f];
        const size = commas.size ? commas.size[f] : 0;
        if (!polys || !C || !(size > 0)) continue;
        const list = (commas.usesRims && commas.usesRims[f] && rimByF) ? rimByF[f] : (byF[f] || []);
        if (!list.length) continue;
        const entry = getCommaEntry(polys, C, !isEuclid);
        if (!entry.hi) continue;
        // (a print of motifs.js: each figure's dark edge, a little larger, is painted first, under every figure of the feature)
        const underPolys = commas.under && commas.under[f];
        const underEntry = underPolys && underPolys.length ? getCommaEntry(underPolys, C, !isEuclid) : null;
        ensureInstCap(list.length);
        let hiCount = 0;
        let loCount = 0;
        const euPad = isEuclid ? scaleE * size * 2.2 + 24 : 0;
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          let k;
          if (isEuclid) {
            k = scaleE;
            if (c.p) {
              const px = G.cx + scaleE * c.p[0];
              const py = G.cy - scaleE * c.p[1];
              if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
            }
          } else if (isDisc) {
            k = G.Rpx / (1 + c.p[2]);
          } else {
            projectInto(G, c.p, _p3);
            k = _p3[2];
            if (isUhp) {
              const pad = Math.min(320, Math.max(40, k * size * 2));
              if (_p3[0] < -pad || _p3[0] > W + pad || _p3[1] < -pad || _p3[1] > G.y0 + pad) continue;
            }
          }
          if (k * size < 1.4) continue;
          const useHi = !entry.lo || k * size >= 16;
          const T = c.T;
          const buf = useHi ? instBuf : loInstBuf;
          const o = (useHi ? hiCount++ : loCount++) * 9;
          buf[o] = T[0]; buf[o + 1] = T[3]; buf[o + 2] = T[6];
          buf[o + 3] = T[1]; buf[o + 4] = T[4]; buf[o + 5] = T[7];
          buf[o + 6] = T[2]; buf[o + 7] = T[5]; buf[o + 8] = T[8];
        }
        if (!hiCount && !loCount) continue;
        const col = c3(parseHexRgb(colors[f]));
        gl.useProgram(commaP.prog);
        gl.uniform2f(commaP.u.uSize, W, H);
        gl.uniform2f(commaP.u.uCenter, G.cx, G.cy);
        gl.uniform1f(commaP.u.uRpx, chartRpx);
        gl.uniform1f(commaP.u.uDpr, fboDpr);
        setChartUniforms(commaP.u, G, isEuclid);
        if (loCount) { gl.bindBuffer(gl.ARRAY_BUFFER, loInstVbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, loInstBuf.subarray(0, loCount * 9)); }
        if (hiCount) { gl.bindBuffer(gl.ARRAY_BUFFER, instVbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, hiCount * 9)); }
        const layComma = (en, rgb) => {
          gl.uniform4f(commaP.u.uColor, rgb[0], rgb[1], rgb[2], 1.0);
          if (loCount && en.lo) { bindCommaInstAttrib(en.lo, loInstVbo, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, en.lo.vertCount, loCount); }
          if (hiCount && en.hi) { bindCommaInstAttrib(en.hi, instVbo, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, en.hi.vertCount, hiCount); }
        };
        if (underEntry && underEntry.hi) layComma(underEntry, c3(mixRgb(parseHexRgb(colors[f]), edgeRgb, 0.62)));
        layComma(entry, col);
      }
    }

    // 2.5. Native WebGL2 analytic Weave (plain Weave and Kagome over/under weave)
    if (weave && weave.length) {
      const BAND_MIN = 0.6;
      const uMinW = isUhp ? (-24 - G.cx) / G.S : 0;
      const uMaxW = isUhp ? (W + 24 - G.cx) / G.S : 0;
      const bigE = isEuclid ? Math.hypot(W, H) / Math.max(1e-6, scaleE) + 2 : 0;
      const halfDiagE = isEuclid ? 0.5 * Math.hypot(W, H) + 40 : 0;
      const midXE = 0.5 * W, midYE = 0.5 * H;
      const eRimAdd = isEuclid ? 0.55 / Math.max(1e-6, scaleE) : 0;
      const eHaloAdd = isEuclid ? 1.15 / Math.max(1e-6, scaleE) : 0;
      const eGlowAdd = isEuclid ? 2.0 / Math.max(1e-6, scaleE) : 0;
      const packWeaveLines = (ls, maxMul, skipHyp = null) => {
        ensureWeaveCap(ls.length);
        let cnt = 0;
        for (let i = 0; i < ls.length; i++) {
          const l = ls[i];
          if (!(l.half > 0)) continue;
          const o = cnt * WEAVE_FLOATS;
          if (isEuclid) {
            if (l.a && l.b) {
              const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], dl = Math.hypot(dx, dy);
              if (!(dl > 1e-9)) continue;
              weaveBuf[o] = l.a[0]; weaveBuf[o + 1] = l.a[1]; weaveBuf[o + 2] = dx / dl; weaveBuf[o + 3] = dy / dl;
              weaveBuf[o + 4] = l.half; weaveBuf[o + 5] = 0; weaveBuf[o + 6] = dl; weaveBuf[o + 7] = 1;
            } else {
              const px0 = G.cx + scaleE * l.p[0], py0 = G.cy - scaleE * l.p[1];
              const tl = Math.hypot(l.t[0], l.t[1]) || 1;
              const tx = l.t[0] / tl, ty = l.t[1] / tl;
              const distMid = Math.abs((px0 - midXE) * ty + (py0 - midYE) * tx);
              if (distMid > halfDiagE + scaleE * l.half * Math.max(2.5, maxMul)) continue;
              weaveBuf[o] = l.p[0]; weaveBuf[o + 1] = l.p[1]; weaveBuf[o + 2] = tx; weaveBuf[o + 3] = ty;
              weaveBuf[o + 4] = l.half; weaveBuf[o + 5] = -bigE; weaveBuf[o + 6] = bigE; weaveBuf[o + 7] = 0;
            }
            cnt++;
          } else {
            const rawN = l.n;
            let n0 = rawN[0], n1 = rawN[1], n2 = rawN[2];
            const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
            if (!(nn > 1e-9)) continue;
            n0 /= nn; n1 /= nn; n2 /= nn;
            if (skipHyp && skipHyp(n0, n1, n2)) continue;
            if (isUhp) {
              const rx = G.cosA * n0 - G.sinA * n1;
              const ry = G.sinA * n0 + G.cosA * n1;
              n0 = rx; n1 = ry;
              const a = n2 - n1, absA = Math.abs(a);
              let phi0 = -99, phi1 = 0;
              if (absA > 1e-4) {
                const rc = 1 / absA, uc = n0 / a, ro = rc * Math.cosh(2.5 * l.half);
                if (2 * l.half * G.S * rc < BAND_MIN) continue;
                if (G.cx + G.S * (uc + ro) < -20 || G.cx + G.S * (uc - ro) > W + 20) continue;
                const rOut = rc * Math.cosh(l.half * maxMul);
                const c0 = Math.max(-1, Math.min(1, (uMaxW - uc) / rOut));
                const c1 = Math.max(-1, Math.min(1, (uMinW - uc) / rOut));
                phi0 = Math.max(0, Math.acos(c0) - 0.02);
                phi1 = Math.min(Math.PI, Math.acos(c1) + 0.02);
              } else if (absA > 1e-7) {
                const rc = 1 / absA, uc = n0 / a, ro = rc * Math.cosh(2.5 * l.half);
                if (2 * l.half * G.S * rc < BAND_MIN) continue;
                if (G.cx + G.S * (uc + ro) < -20 || G.cx + G.S * (uc - ro) > W + 20) continue;
              }
              weaveBuf[o] = n0; weaveBuf[o + 1] = n1; weaveBuf[o + 2] = n2; weaveBuf[o + 3] = l.half;
              weaveBuf[o + 4] = phi0; weaveBuf[o + 5] = phi1; weaveBuf[o + 6] = 0; weaveBuf[o + 7] = 0;
              cnt++;
            } else {
              if (isKlein) {
                if (2 * l.half * G.Rpx < BAND_MIN * Math.sqrt(1 + n2 * n2)) continue;
              } else {
                if (2 * l.half * G.Rpx < BAND_MIN * (1 + Math.sqrt(1 + n2 * n2))) continue;
                if (n2 < 0) { n0 = -n0; n1 = -n1; n2 = -n2; }
              }
              weaveBuf[o] = n0; weaveBuf[o + 1] = n1; weaveBuf[o + 2] = n2; weaveBuf[o + 3] = l.half;
              weaveBuf[o + 4] = 0; weaveBuf[o + 5] = 0; weaveBuf[o + 6] = 0; weaveBuf[o + 7] = 0;
              cnt++;
            }
          }
        }
        return cnt;
      };
      const bindWeaveProg = () => {
        gl.useProgram(weaveP.prog);
        gl.bindVertexArray(weaveVao);
        gl.uniform2f(weaveP.u.uSize, W, H);
        gl.uniform2f(weaveP.u.uCenter, G.cx, G.cy);
        gl.uniform1f(weaveP.u.uRpx, chartRpx);
        gl.uniform1f(weaveP.u.uDpr, fboDpr);
        setChartUniforms(weaveP.u, G, isEuclid);
      };
      if (!woven) {
        for (let gi = 0; gi < weave.length; gi++) {
          const g = weave[gi];
          const ls = g && g.lines;
          if (!ls || !ls.length) continue;
          const cnt = packWeaveLines(ls, g.on ? 2.3 : 1.34);
          if (!cnt) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, weaveBuf.subarray(0, cnt * WEAVE_FLOATS));
          bindWeaveProg();
          const colRgb = parseHexRgb(g.color);
          const colLin = c3(colRgb);
          const rimLin = c3(mixRgb(colRgb, edgeRgb, 0.62));
          if (g.on) {
            gl.uniform1f(weaveP.u.uHalfMul, 2.3);
            gl.uniform1f(weaveP.u.uHalfAdd, eGlowAdd);
            gl.uniform4f(weaveP.u.uColor, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
          }
          gl.uniform1f(weaveP.u.uHalfMul, 1.34);
          gl.uniform1f(weaveP.u.uHalfAdd, eRimAdd);
          gl.uniform4f(weaveP.u.uColor, rimLin[0], rimLin[1], rimLin[2], 1.0);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
          gl.uniform1f(weaveP.u.uHalfMul, 1.0);
          gl.uniform1f(weaveP.u.uHalfAdd, 0.0);
          gl.uniform4f(weaveP.u.uColor, colLin[0], colLin[1], colLin[2], 1.0);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
        }
      } else {
        // ---- Native WebGL2 Kagome weave: analytic base pile via weaveP + AA cell/coat overlays via kagomePolyP ----
        const hyp = !isEuclid;
        const GAP = gap || 0.5;
        const E0 = hyp ? 0 : 0.55 / Math.max(1e-6, scaleE);
        const haloMul = 1.34 + GAP;
        const cuffs = hyp && funnels ? funnels.map((f) => {
          const vn = f.n;
          const k = 1 / Math.sqrt(Math.max(1e-300, vn[0] * vn[0] + vn[1] * vn[1] - vn[2] * vn[2]));
          return [vn[0] * k, vn[1] * k, vn[2] * k];
        }) : [];
        const onCuff = (u0, u1, u2) => {
          for (let ci = 0; ci < cuffs.length; ci++) {
            const cf = cuffs[ci];
            if (Math.abs(Math.abs(u0 * cf[0] + u1 * cf[1] - u2 * cf[2]) - 1) < 1e-6) return true;
          }
          return false;
        };
        const tooThinK = (l) => {
          if (!hyp) return false;
          if (isUhp) {
            const rx = G.cosA * l.n[0] - G.sinA * l.n[1], ry = G.sinA * l.n[0] + G.cosA * l.n[1], nz = l.n[2];
            const a = nz - ry;
            if (Math.abs(a) > 1e-7) {
              const rc = 1 / Math.abs(a), uc = rx / a, ro = rc * Math.cosh(2.5 * l.half);
              if (2 * l.half * G.S * rc < BAND_MIN) return true;
              if (G.cx + G.S * (uc + ro) < -20 || G.cx + G.S * (uc - ro) > W + 20) return true;
            }
            return false;
          }
          if (isKlein) return 2 * l.half * G.Rpx < BAND_MIN * Math.sqrt(1 + l.n[2] * l.n[2]);
          return 2 * l.half * G.Rpx < BAND_MIN * (1 + Math.sqrt(1 + l.n[2] * l.n[2]));
        };
        const P = weave.map((g) => {
          const colRgb = parseHexRgb(g.color);
          return { g, colLin: c3(colRgb), rimLin: c3(mixRgb(colRgb, edgeRgb, 0.62)), any: false, ls: [] };
        });
        let cmax = 0, nls = 0;
        for (let gi = 0; gi < P.length; gi++) {
          const q = P[gi];
          const src = q.g && q.g.lines;
          if (!src || !src.length) continue;
          for (let li = 0; li < src.length; li++) {
            const l = src[li];
            if (!(l.half > 0) || tooThinK(l)) continue;
            const rim = l.half * 1.34 + E0;
            const halo = rim + l.half * GAP + (hyp ? 0 : 0.6 / Math.max(1e-6, scaleE));
            if (!q.g.on) {
              let nv;
              if (hyp) {
                const v = l.n;
                const k = 1 / Math.sqrt(Math.max(1e-300, v[0] * v[0] + v[1] * v[1] - v[2] * v[2]));
                nv = [v[0] * k, v[1] * k, v[2] * k];
              } else {
                const m0 = -l.t[1], m1 = l.t[0];
                nv = [m0, m1, m0 * l.p[0] + m1 * l.p[1]];
              }
              q.ls.push({ half: l.half, rim, halo, id: q.ls.length, gi, g: nls++, n: nv, n0: nv[0], n1: nv[1], n2: nv[2] });
              if (halo > cmax) cmax = halo;
            }
            q.any = true;
          }
        }
        // Base pile (analytic GPU bands)
        let below = false;
        for (let gi = 0; gi < P.length; gi++) {
          const q = P[gi];
          if (q.g.on || !q.any) continue;
          if (below) {
            const hCnt = packWeaveLines(q.g.lines, haloMul, cuffs.length ? onCuff : null);
            if (hCnt) {
              gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
              gl.bufferSubData(gl.ARRAY_BUFFER, 0, weaveBuf.subarray(0, hCnt * WEAVE_FLOATS));
              bindWeaveProg();
              gl.uniform1f(weaveP.u.uHalfMul, haloMul);
              gl.uniform1f(weaveP.u.uHalfAdd, eHaloAdd);
              gl.uniform4f(weaveP.u.uColor, gCol[0], gCol[1], gCol[2], 1.0);
              gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, hCnt);
            }
          }
          const cnt = packWeaveLines(q.g.lines, 1.34);
          if (cnt) {
            gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, weaveBuf.subarray(0, cnt * WEAVE_FLOATS));
            bindWeaveProg();
            gl.uniform1f(weaveP.u.uHalfMul, 1.34);
            gl.uniform1f(weaveP.u.uHalfAdd, eRimAdd);
            gl.uniform4f(weaveP.u.uColor, q.rimLin[0], q.rimLin[1], q.rimLin[2], 1.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
            gl.uniform1f(weaveP.u.uHalfMul, 1.0);
            gl.uniform1f(weaveP.u.uHalfAdd, 0.0);
            gl.uniform4f(weaveP.u.uColor, q.colLin[0], q.colLin[1], q.colLin[2], 1.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
          }
          below = true;
        }
        // Level-1 crossing cells and Level-2 coats into screen-space AA triangle buffers
        const NP = P.length, OV = new Uint8Array(NP * NP);
        for (let i = 0; i < NP; i++) for (const j of P[i].g.over || []) if (j < NP) OV[i * NP + j] = 1;
        for (let i = 0; i < NP; i++) for (let j = i + 1; j < NP; j++) if (!OV[i * NP + j]) OV[j * NP + i] = 1;
        const ups = P.map((q, i) => {
          const L = [];
          for (let s = 0; s < NP; s++) if (s !== i && OV[s * NP + i] && !P[s].g.on && P[s].any) for (const c of P[s].ls) L.push(c);
          return L;
        });
        const flat3 = (L) => { const A = new Float64Array(3 * L.length); for (let k = 0; k < L.length; k++) { const c = L[k]; A[3 * k] = c.n0; A[3 * k + 1] = c.n1; A[3 * k + 2] = c.n2; } return A; };
        const ups3 = ups.map(flat3), ls3 = P.map((q) => flat3(q.ls));
        const farOf = (w, sin) => (hyp ? Math.asinh(Math.sinh(w) / Math.max(1e-6, sin)) : w / Math.max(1e-6, sin));
        // During active motion blur, sub-pixel/tiny crossings (< 2.5..4 px) dissolve inside the blur while the
        // analytic weaveP base pile remains intact; at rest or slow drift, keep exact 1.0 px crossing detail.
        const kagMinPx = useBlur && travel >= 2.5 ? Math.min(4.0, 1.0 + 0.10 * travel) : 1.0;
        const kagBendMul = useBlur && travel >= 4.0 ? 2.5 : 1.0;
        const frameOf = (a, b, wa, wb) => {
          const na = a.n, nb = b.n;
          if (hyp) {
            const g = na[0] * nb[0] + na[1] * nb[1] - na[2] * nb[2], den = 1 - g * g;
            if (!(den > 1e-12)) return null;
            const c0 = na[1] * nb[2] - na[2] * nb[1], c1 = na[2] * nb[0] - na[0] * nb[2], c2 = -(na[0] * nb[1] - na[1] * nb[0]);
            const cc = -(c0 * c0 + c1 * c1 - c2 * c2);
            if (!(cc > 0)) return null;
            const sc = c2 < 0 ? -1 : 1, k = sc / Math.sqrt(cc);
            kagY3[0] = c0 * k; kagY3[1] = c1 * k; kagY3[2] = c2 * k;
            projectInto(G, kagY3, _p3);
            const sin = Math.sqrt(den), px = (_p3[2] * (wa + wb)) / sin, m = 2 * px + 4;
            if (!(px > kagMinPx) || !(_p3[0] > -m && _p3[0] < W + m && _p3[1] > -m && _p3[1] < H + m)) return null;
            return { X: [kagY3[0], kagY3[1], kagY3[2]], na, nb, g, den, id: 1 / den, c: [c0, c1, c2], cc, sc, k, sin, px, ppu: _p3[2] };
          }
          const det = na[0] * nb[1] - na[1] * nb[0];
          if (!(Math.abs(det) > 1e-9)) return null;
          const x0 = (na[2] * nb[1] - na[1] * nb[2]) / det, y0 = (na[0] * nb[2] - nb[0] * na[2]) / det;
          const sin = Math.abs(det), px = (scaleE * (wa + wb)) / sin, m = 2 * px + 4, sx = G.cx + scaleE * x0, sy = G.cy - scaleE * y0;
          if (!(sx > -m && sx < W + m && sy > -m && sy < H + m)) return null;
          return { X: [x0, y0, 1], na, nb, det, sin, px, ppu: scaleE };
        };
        const buf = kagBuf, y3 = kagY3;
        let nb = 0;
        const DISC = hyp && G.chartId !== 1 && G.chartId !== 2, GR = G.Rpx, GX = G.cx, GY = G.cy;
        const put2 = (x0, x1, x2) => {
          if (DISC) { const k = GR / (1 + x2); buf[nb++] = GX + k * x0; buf[nb++] = GY - k * x1; return; }
          y3[0] = x0; y3[1] = x1; y3[2] = x2;
          projectInto(G, y3, _p3);
          buf[nb++] = _p3[0]; buf[nb++] = _p3[1];
        };
        const at = (F, u, v) => {
          const { na, nb: mb, g, id, c, k } = F, al = (u - g * v) * id, be = (v - g * u) * id;
          const ga = k * Math.sqrt(Math.max(0, 1 + al * al + be * be + 2 * al * be * g));
          put2(al * na[0] + be * mb[0] + ga * c[0], al * na[1] + be * mb[1] + ga * c[1], al * na[2] + be * mb[2] + ga * c[2]);
        };
        const piecesFor = (bend) => {
          const b = bend / kagBendMul;
          return b < 0.2 ? 1 : b < 0.8 ? 2 : b < 3.2 ? 4 : b < 12.8 ? 8 : 16;
        };
        const bendOf = (i, j, k) => Math.hypot(buf[2 * j] - 0.5 * (buf[2 * i] + buf[2 * k]), buf[2 * j + 1] - 0.5 * (buf[2 * i + 1] + buf[2 * k + 1]));
        const PC = { side: 1, ends: 1 };
        const pieces = (F, wa, wb, wi) => {
          const U = Math.sinh(wa), V = Math.sinh(wb), Vi = Math.sinh(wi);
          nb = 0; at(F, U, -V); at(F, U, 0); at(F, U, V); at(F, 0, V); at(F, -U, V); at(F, -U, 0); at(F, -U, -V); at(F, 0, -V);
          at(F, U, Vi); at(F, 0, Vi); at(F, -U, Vi); at(F, -U, -Vi); at(F, 0, -Vi); at(F, U, -Vi);
          PC.side = piecesFor(Math.max(bendOf(0, 1, 2), bendOf(4, 5, 6)));
          PC.ends = piecesFor(Math.max(bendOf(2, 3, 4), bendOf(6, 7, 0), bendOf(8, 9, 10), bendOf(11, 12, 13)));
          return PC;
        };
        const aaPx = 0.65 / Math.max(0.5, fboDpr);
        const pushPolyBuf = (dst, nPts) => {
          if (nPts < 3 || nPts > 200) return;
          let ar = 0;
          for (let i = 0; i < nPts; i++) {
            const j = i + 1 === nPts ? 0 : i + 1;
            ar += buf[2 * i] * buf[2 * j + 1] - buf[2 * j] * buf[2 * i + 1];
          }
          if (!Number.isFinite(ar) || Math.abs(ar) < 1e-6) return;
          const outSign = ar >= 0 ? 1 : -1;
          const need = dst.len + (9 * nPts - 6) * 3;
          if (need > dst.buf.length) {
            let next = dst.buf.length || 512;
            while (next < need) next *= 2;
            const grown = new Float32Array(next);
            if (dst.len) grown.set(dst.buf.subarray(0, dst.len));
            dst.buf = grown;
          }
          const out = dst.buf;
          let w = dst.len;
          const x0 = buf[0], y0 = buf[1];
          for (let i = 1; i < nPts - 1; i++) {
            out[w++] = x0; out[w++] = y0; out[w++] = 1;
            out[w++] = buf[2 * i]; out[w++] = buf[2 * i + 1]; out[w++] = 1;
            out[w++] = buf[2 * (i + 1)]; out[w++] = buf[2 * (i + 1) + 1]; out[w++] = 1;
          }
          for (let i = 0; i < nPts; i++) {
            const j = i + 1 === nPts ? 0 : i + 1;
            const dx = buf[2 * j] - buf[2 * i], dy = buf[2 * j + 1] - buf[2 * i + 1];
            const l = Math.hypot(dx, dy);
            if (l > 1e-6) { kagEnx[i] = (outSign * dy) / l; kagEny[i] = (-outSign * dx) / l; }
            else { kagEnx[i] = 0; kagEny[i] = 0; }
          }
          for (let i = 0; i < nPts; i++) {
            const j = i + 1 === nPts ? 0 : i + 1;
            const pi = i === 0 ? nPts - 1 : i - 1;
            let nxi = kagEnx[pi] + kagEnx[i], nyi = kagEny[pi] + kagEny[i];
            const li = Math.hypot(nxi, nyi);
            const mi = li > 1e-5 ? Math.min(1.6, 1 / Math.max(0.4, (nxi * kagEnx[i] + nyi * kagEny[i]) / li)) : 1;
            if (li > 1e-5) { nxi = (nxi / li) * aaPx * mi; nyi = (nyi / li) * aaPx * mi; }
            else { nxi = kagEnx[i] * aaPx; nyi = kagEny[i] * aaPx; }
            let nxj = kagEnx[i] + kagEnx[j], nyj = kagEny[i] + kagEny[j];
            const lj = Math.hypot(nxj, nyj);
            const mj = lj > 1e-5 ? Math.min(1.6, 1 / Math.max(0.4, (nxj * kagEnx[i] + nyj * kagEny[i]) / lj)) : 1;
            if (lj > 1e-5) { nxj = (nxj / lj) * aaPx * mj; nyj = (nyj / lj) * aaPx * mj; }
            else { nxj = kagEnx[i] * aaPx; nyj = kagEny[i] * aaPx; }
            const ax = buf[2 * i], ay = buf[2 * i + 1], bx = buf[2 * j], by = buf[2 * j + 1];
            out[w++] = ax; out[w++] = ay; out[w++] = 1;
            out[w++] = bx; out[w++] = by; out[w++] = 1;
            out[w++] = bx + nxj; out[w++] = by + nyj; out[w++] = 0;
            out[w++] = ax; out[w++] = ay; out[w++] = 1;
            out[w++] = bx + nxj; out[w++] = by + nyj; out[w++] = 0;
            out[w++] = ax + nxi; out[w++] = ay + nyi; out[w++] = 0;
          }
          dst.len = w;
        };
        const lay = (dst, F, wa, wb, side, ends = 1) => {
          nb = 0;
          if (hyp) {
            const U = Math.sinh(wa), V = Math.sinh(wb);
            for (let i = 0; i <= side; i++) at(F, U, -V + (2 * V * i) / side);
            for (let k = 1; k < ends; k++) at(F, U - (2 * U * k) / ends, V);
            for (let i = 0; i <= side; i++) at(F, -U, V - (2 * V * i) / side);
            for (let k = 1; k < ends; k++) at(F, -U + (2 * U * k) / ends, -V);
          } else {
            const { na, nb: mb, det } = F;
            for (const [u, v] of [[wa, -wb], [wa, wb], [-wa, wb], [-wa, -wb]]) {
              const ca = na[2] + u, cb = mb[2] + v, x = (ca * mb[1] - na[1] * cb) / det, y = (na[0] * cb - mb[0] * ca) / det;
              buf[nb++] = GX + scaleE * x; buf[nb++] = GY - scaleE * y;
            }
          }
          pushPolyBuf(dst, nb >> 1);
        };
        const makeLayer = () => ({ buf: new Float32Array(512), len: 0 });
        const cells = kagCellPool;
        for (const c of cells.values()) { c.halo.len = 0; c.rim.len = 0; c.body.len = 0; }
        const cellOf = (k) => {
          let c = cells.get(k);
          if (!c) cells.set(k, (c = { halo: makeLayer(), rim: makeLayer(), body: makeLayer() }));
          return c;
        };
        const PB = kagPB, pbuf = (k) => PB[k] || (PB[k] = new Float64Array(3 * 200));
        const ptInto = (F, u, v, A, j) => {
          if (hyp) {
            const { na, nb: mb, g, id, c, k } = F, al = (u - g * v) * id, be = (v - g * u) * id;
            const ga = k * Math.sqrt(Math.max(0, 1 + al * al + be * be + 2 * al * be * g));
            A[j] = al * na[0] + be * mb[0] + ga * c[0]; A[j + 1] = al * na[1] + be * mb[1] + ga * c[1]; A[j + 2] = al * na[2] + be * mb[2] + ga * c[2];
          } else {
            const { na, nb: mb, det } = F, ca = na[2] + u, cb = mb[2] + v;
            A[j] = (ca * mb[1] - na[1] * cb) / det; A[j + 1] = (na[0] * cb - mb[0] * ca) / det; A[j + 2] = 1;
          }
        };
        const polyV = (F, wa, v0, v1, side, A, ends) => {
          const U = hyp ? Math.sinh(wa) : wa;
          if (!hyp) { ptInto(F, U, v0, A, 0); ptInto(F, U, v1, A, 3); ptInto(F, -U, v1, A, 6); ptInto(F, -U, v0, A, 9); return 4; }
          let nPts = 0;
          for (let i = 0; i <= side; i++) ptInto(F, U, v0 + ((v1 - v0) * i) / side, A, 3 * nPts++);
          for (let k = 1; k < ends; k++) ptInto(F, U - (2 * U * k) / ends, v1, A, 3 * nPts++);
          for (let i = 0; i <= side; i++) ptInto(F, -U, v1 - ((v1 - v0) * i) / side, A, 3 * nPts++);
          for (let k = 1; k < ends; k++) ptInto(F, -U + (2 * U * k) / ends, v0, A, 3 * nPts++);
          return nPts;
        };
        const basePoly = (F, wa, wb, side, A, ends = 1) => {
          const V = hyp ? Math.sinh(wb) : wb;
          return polyV(F, wa, -V, V, side, A, ends);
        };
        const follow = (B, i1, x0, x1, x2, e, s, m) => {
          const p0 = B[3 * i1], p1 = B[3 * i1 + 1], p2 = B[3 * i1 + 2];
          const s1 = p0 * e.n0 + p1 * e.n1 - p2 * e.n2, s2 = x0 * e.n0 + x1 * e.n1 - x2 * e.n2, k1 = 1 / Math.sqrt(1 + s1 * s1), k2 = 1 / Math.sqrt(1 + s2 * s2);
          const a0 = (p0 - s1 * e.n0) * k1, a1 = (p1 - s1 * e.n1) * k1, a2 = (p2 - s1 * e.n2) * k1;
          const d0 = (x0 - s2 * e.n0) * k2 - a0, d1 = (x1 - s2 * e.n1) * k2 - a1, d2 = (x2 - s2 * e.n2) * k2 - a2, r = Math.sqrt(1 + s * s);
          const put = (t, j) => {
            const y0 = a0 + t * d0, y1 = a1 + t * d1, y2 = a2 + t * d2, k = r / Math.sqrt(Math.max(1e-300, y2 * y2 - y0 * y0 - y1 * y1));
            B[j] = s * e.n0 + k * y0; B[j + 1] = s * e.n1 + k * y1; B[j + 2] = s * e.n2 + k * y2;
          };
          if (m > 196) return m;
          put(0.5, 3 * m);
          nb = 0; put2(p0, p1, p2); put2(B[3 * m], B[3 * m + 1], B[3 * m + 2]); put2(x0, x1, x2);
          const N = piecesFor(bendOf(0, 1, 2));
          for (let j = 1; j < N && m < 197; j++) { put(j / N, 3 * m); m++; }
          return m;
        };
        const clipInto = (A, nPts, e, sg, S, B) => {
          let k0 = -1;
          for (let k = 0; k < nPts; k++) if (sg * (A[3 * k] * e.n0 + A[3 * k + 1] * e.n1 - A[3 * k + 2] * e.n2) - S <= 0) { k0 = k; break; }
          if (k0 < 0) return 0;
          let m = 0, ex = -1;
          for (let i = 0; i < nPts && m < 198; i++) {
            const k = (k0 + i) % nPts, p = 3 * k, r = 3 * ((k + 1) % nPts);
            const fp = sg * (A[p] * e.n0 + A[p + 1] * e.n1 - A[p + 2] * e.n2) - S, fr = sg * (A[r] * e.n0 + A[r + 1] * e.n1 - A[r + 2] * e.n2) - S;
            if (fp <= 0) { B[3 * m] = A[p]; B[3 * m + 1] = A[p + 1]; B[3 * m + 2] = A[p + 2]; m++; }
            if ((fp <= 0) !== (fr <= 0)) {
              const t = fp / (fp - fr);
              let x0 = A[p] + t * (A[r] - A[p]), x1 = A[p + 1] + t * (A[r + 1] - A[p + 1]), x2 = A[p + 2] + t * (A[r + 2] - A[p + 2]);
              if (hyp) { const k2 = 1 / Math.sqrt(Math.max(1e-300, x2 * x2 - x0 * x0 - x1 * x1)); x0 *= k2; x1 *= k2; x2 *= k2; }
              if (hyp && fp > 0 && ex >= 0) m = follow(B, ex, x0, x1, x2, e, sg * S, m);
              B[3 * m] = x0; B[3 * m + 1] = x1; B[3 * m + 2] = x2; m++;
              ex = fp <= 0 ? m - 1 : -1;
            }
          }
          return m;
        };
        const layPoly = (dst, A, nPts) => {
          if (nPts < 3) return;
          nb = 0;
          for (let k = 0; k < 3 * nPts; k += 3) {
            if (hyp) put2(A[k], A[k + 1], A[k + 2]);
            else { buf[nb++] = GX + scaleE * A[k]; buf[nb++] = GY - scaleE * A[k + 1]; }
          }
          pushPolyBuf(dst, nPts);
        };
        const cutOut = (dst, A, nPts, outs, wo, k) => {
          if (k >= outs.length) { layPoly(dst, A, nPts); return; }
          const z = outs[k], Wz = hyp ? Math.sinh(z.halo + wo) : z.halo + wo, B = pbuf(2 + 2 * k), C = pbuf(3 + 2 * k);
          const m1 = clipInto(A, nPts, z, -1, -Wz, B), m2 = clipInto(A, nPts, z, 1, -Wz, C);
          if (m1 >= 3) cutOut(dst, B, m1, outs, wo, k + 1);
          if (m2 >= 3) cutOut(dst, C, m2, outs, wo, k + 1);
        };
        const PC1 = { side: 1, ends: 1 };
        const hits = [];
        for (let i = 0; i < NP; i++) {
          const q = P[i];
          if (q.g.on || !q.any || !q.g.over || !q.g.over.length) continue;
          for (const j of q.g.over) {
            const r = P[j];
            if (!r || r.g.on || !r.any) continue;
            const R3 = ls3[j], RL = r.ls;
            for (const a of q.ls) for (let t = 0, kb = 0; kb < RL.length; kb++, t += 3) {
              if (hyp) { const gv = a.n0 * R3[t] + a.n1 * R3[t + 1] - a.n2 * R3[t + 2]; if (!(gv * gv < 1 - 1e-12)) continue; }
              const b = RL[kb], F = frameOf(a, b, a.halo, b.halo);
              if (!F) continue;
              const px = 1 / F.ppu, cl = cellOf(1024 + i), pp = hyp ? pieces(F, a.halo, b.halo + px, b.halo) : PC1, side = pp.side, ends = pp.ends;
              lay(cl.halo, F, a.halo, b.halo, side, ends);
              lay(cl.rim, F, a.rim, b.halo + 0.5 * px, side, ends);
              lay(cl.body, F, a.half, b.halo + px, side, ends);
              if (F.px < 2 || !ups[i].length) continue;
              const lim = farOf(a.halo + b.halo + px, F.sin) + cmax + px;
              hits.push({ i, j, a, b, F, px, lim: hyp ? Math.sinh(lim) : lim });
            }
          }
        }
        const byKey = new Map(), NLS = nls, cand = [];
        for (let hi = 0; hi < hits.length; hi++) {
          const h = hits[hi], X0 = h.F.X[0], X1 = h.F.X[1], X2 = h.F.X[2], lim = h.lim, L = ups[h.i], L3 = ups3[h.i], a = h.a, b = h.b;
          let nk = 0;
          for (let k = 0, t = 0; k < L.length; k++, t += 3) {
            const off = X0 * L3[t] + X1 * L3[t + 1] - X2 * L3[t + 2];
            if (off > lim || off < -lim) continue;
            const c = L[k];
            if (!OV[c.gi * NP + h.j] || byKey.has(c.g * NLS + a.g) || byKey.has(c.g * NLS + b.g)) continue;
            if (!nk) nk = basePoly(h.F, a.halo, b.halo + h.px, 2, kagKB, 2);
            const Wc = (hyp ? Math.sinh(c.halo) : c.halo) + h.px;
            let lo = Infinity, up = -Infinity;
            for (let t2 = 0; t2 < 3 * nk; t2 += 3) { const o = kagKB[t2] * c.n0 + kagKB[t2 + 1] * c.n1 - kagKB[t2 + 2] * c.n2; if (o < lo) lo = o; if (o > up) up = o; }
            if (lo > Wc || up < -Wc) continue;
            let x = a, F = frameOf(c, a, c.halo, a.halo);
            if (!F) { x = b; F = frameOf(c, b, c.halo, b.halo); if (!F) continue; }
            const pc = 1 / F.ppu, A = pbuf(0), na = basePoly(F, c.halo, x.halo + pc, 2, A, 2), Lz = ups[c.gi], Z3 = ups3[c.gi];
            const Y0 = F.X[0], Y1 = F.X[1], Y2 = F.X[2], lz0 = farOf(c.halo + x.halo + pc, F.sin) + cmax + pc, lz = hyp ? Math.sinh(lz0) : lz0;
            let by = null;
            for (let k2 = 0, t2 = 0; k2 < Lz.length; k2++, t2 += 3) {
              const o0 = Y0 * Z3[t2] + Y1 * Z3[t2 + 1] - Y2 * Z3[t2 + 2];
              if (o0 > lz || o0 < -lz) continue;
              const z = Lz[k2], Wz = (hyp ? Math.sinh(z.halo) : z.halo) + pc;
              let lo2 = Infinity, up2 = -Infinity;
              for (let t3 = 0; t3 < 3 * na; t3 += 3) { const o = A[t3] * z.n0 + A[t3 + 1] * z.n1 - A[t3 + 2] * z.n2; if (o < lo2) lo2 = o; if (o > up2) up2 = o; }
              if (up2 > -Wz && lo2 < Wz) (by || (by = [])).push(z);
            }
            const q = { c, x, F, pc, by, outs: null, tops: null };
            cand.push(q); byKey.set(c.g * NLS + x.g, q);
          }
        }
        const after = new Map(), indeg = new Map();
        for (const q of cand) {
          const g = q.c.gi;
          if (!indeg.has(g)) indeg.set(g, 0);
          if (!q.by) continue;
          let nxt = after.get(g);
          if (!nxt) after.set(g, (nxt = new Set()));
          for (const z of q.by) {
            if (byKey.has(z.g * NLS + q.x.g)) { (q.tops || (q.tops = [])).push(z); if (!nxt.has(z.gi)) { nxt.add(z.gi); indeg.set(z.gi, (indeg.get(z.gi) || 0) + 1); } }
            else (q.outs || (q.outs = [])).push(z);
          }
        }
        const ord2 = [], free = [...indeg.keys()].filter((g) => !indeg.get(g)).sort((x, y) => x - y);
        while (free.length) {
          const g = free.shift();
          ord2.push(g);
          for (const z of after.get(g) || []) { indeg.set(z, indeg.get(z) - 1); if (!indeg.get(z)) { free.push(z); free.sort((x, y) => x - y); } }
        }
        for (const g of [...indeg.keys()].sort((x, y) => x - y)) if (!ord2.includes(g)) ord2.push(g);
        for (const q of cand) {
          const { c, x, F, pc } = q, outs = q.outs, tops = q.tops, cl = cellOf(2048 + c.gi), pp = hyp ? pieces(F, c.halo, x.halo + pc, x.halo) : PC1, side = pp.side, ends = pp.ends;
          if (tops && x.halo > 2 * pc) {
            const all = outs ? outs.concat(tops) : tops, vm = hyp ? Math.sinh(x.halo - pc) : x.halo - pc, A = pbuf(0);
            for (let k = 0; k < 3; k++) {
              const dst = k === 0 ? cl.halo : k === 1 ? cl.rim : cl.body, w = k === 0 ? c.halo : k === 1 ? c.rim : c.half;
              const xe = x.halo + 0.5 * k * pc, ve = hyp ? Math.sinh(xe) : xe, wo = (1 - 0.5 * k) * pc, se = Math.max(1, Math.ceil((side * (ve - vm)) / (2 * ve)));
              let nPts = polyV(F, w, -vm, vm, side, A, ends);
              if (nPts >= 3) { if (outs) cutOut(dst, A, nPts, outs, wo, 0); else layPoly(dst, A, nPts); }
              nPts = polyV(F, w, vm, ve, se, A, ends);
              if (nPts >= 3) cutOut(dst, A, nPts, all, wo, 0);
              nPts = polyV(F, w, -ve, -vm, se, A, ends);
              if (nPts >= 3) cutOut(dst, A, nPts, all, wo, 0);
            }
            continue;
          }
          if (!outs) { lay(cl.halo, F, c.halo, x.halo, side, ends); lay(cl.rim, F, c.rim, x.halo + 0.5 * pc, side, ends); lay(cl.body, F, c.half, x.halo + pc, side, ends); continue; }
          let nPts = basePoly(F, c.halo, x.halo, side, pbuf(0), ends);
          if (nPts >= 3) cutOut(cl.halo, pbuf(0), nPts, outs, pc, 0);
          nPts = basePoly(F, c.rim, x.halo + 0.5 * pc, side, pbuf(0), ends);
          if (nPts >= 3) cutOut(cl.rim, pbuf(0), nPts, outs, 0.5 * pc, 0);
          nPts = basePoly(F, c.half, x.halo + pc, side, pbuf(0), ends);
          if (nPts >= 3) cutOut(cl.body, pbuf(0), nPts, outs, 0, 0);
        }
        // Single VBO upload + ordered draws for all Level-1 cells and Level-2 coats
        const drawList = [];
        let totalFloats = 0;
        const enqueueCl = (cl, q) => {
          if (cl.halo.len) { drawList.push([cl.halo, gCol]); totalFloats += cl.halo.len; }
          if (cl.rim.len) { drawList.push([cl.rim, q.rimLin]); totalFloats += cl.rim.len; }
          if (cl.body.len) { drawList.push([cl.body, q.colLin]); totalFloats += cl.body.len; }
        };
        for (let i = 0; i < NP; i++) { const cl = cells.get(1024 + i); if (cl) enqueueCl(cl, P[i]); }
        for (let oi = 0; oi < ord2.length; oi++) { const i = ord2[oi]; const cl = cells.get(2048 + i); if (cl) enqueueCl(cl, P[i]); }
        if (totalFloats > 0) {
          ensureKagomeCap(totalFloats);
          let off = 0;
          const ranges = new Array(drawList.length);
          for (let di = 0; di < drawList.length; di++) {
            const [layer, col] = drawList[di];
            kagomeVtxBuf.set(layer.buf.subarray(0, layer.len), off);
            ranges[di] = [off / 3, layer.len / 3, col];
            off += layer.len;
          }
          gl.bindBuffer(gl.ARRAY_BUFFER, kagomeVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, kagomeVtxBuf.subarray(0, off));
          gl.useProgram(kagomePolyP.prog);
          gl.bindVertexArray(kagomeVao);
          gl.uniform2f(kagomePolyP.u.uSize, W, H);
          gl.uniform2f(kagomePolyP.u.uCenter, G.cx, G.cy);
          gl.uniform1f(kagomePolyP.u.uRpx, chartRpx);
          gl.uniform1f(kagomePolyP.u.uDpr, fboDpr);
          setChartUniforms(kagomePolyP.u, G, isEuclid);
          for (let di = 0; di < ranges.length; di++) {
            const [firstV, countV, col] = ranges[di];
            gl.uniform4f(kagomePolyP.u.uColor, col[0], col[1], col[2], 1.0);
            gl.drawArrays(gl.TRIANGLES, firstV, countV);
          }
        }
        // Selected band on top with glow
        for (let gi = 0; gi < P.length; gi++) {
          const q = P[gi];
          if (!q.g.on || !q.any) continue;
          const cnt = packWeaveLines(q.g.lines, 2.3);
          if (!cnt) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, weaveBuf.subarray(0, cnt * WEAVE_FLOATS));
          bindWeaveProg();
          gl.uniform1f(weaveP.u.uHalfMul, 2.3);
          gl.uniform1f(weaveP.u.uHalfAdd, eGlowAdd);
          gl.uniform4f(weaveP.u.uColor, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
          gl.uniform1f(weaveP.u.uHalfMul, 1.34);
          gl.uniform1f(weaveP.u.uHalfAdd, eRimAdd);
          gl.uniform4f(weaveP.u.uColor, q.rimLin[0], q.rimLin[1], q.rimLin[2], 1.0);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
          gl.uniform1f(weaveP.u.uHalfMul, 1.0);
          gl.uniform1f(weaveP.u.uHalfAdd, 0.0);
          gl.uniform4f(weaveP.u.uColor, q.colLin[0], q.colLin[1], q.colLin[2], 1.0);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
        }
      }
    }

    // 3. Chainmail ribbons tier by tier (last cone point lowest)
    const cullPxMin = 0.9;
    const hiPxMin = 1.8 + 2.4 * lod;
    const allowStripLod = !!flag('chain.stripLod') && !isEuclid && (useBlur || lod > 0);

    if (collar && collar.length) for (let f = n - 1; f >= 0; f--) {
      const got = collar[f];
      if (!got) continue;
      const strands = got.strands ? got : [got];
      const baseList = byF[f] || [];
      const extraList = rimByF ? rimByF[f] : null;
      const totalAt = baseList.length + (extraList ? extraList.length : 0);
      if (!totalAt) continue;

      const activeStrands = [];
      const fillStrands = [];
      for (let si = 0; si < strands.length; si++) {
        const poly = strands[si];
        const minLen = got.strands && poly && poly.open ? 2 : 3;
        if (!poly || poly.length < minLen) continue;
        const look = poly.look || 'mail';
        if (look === 'fill') {
          const entry = getFillPolyEntry(poly, isEuclid);
          if (!entry.slot) continue;
          let cullReach = 0;
          if (!isEuclid) {
            const reach = Number.isFinite(poly.reach) ? poly.reach : got.reach;
            cullReach = Number.isFinite(reach) ? 2.0 * Math.exp(reach) : entry.maxExtent;
          }
          fillStrands.push({ poly, entry, cullReach });
          continue;
        }
        const entry = getPolyEntry(poly, isEuclid);
        if (entry.collapsed && poly.level !== undefined) continue;
        let cullReach = 0;
        if (!isEuclid) {
          const reach = Number.isFinite(poly.reach) ? poly.reach : got.reach;
          cullReach = poly.open ? entry.maxExtent : (Number.isFinite(reach) ? 2.0 * Math.exp(reach) : entry.maxExtent);
        }
        activeStrands.push({ poly, entry, cullReach, look });
      }
      if (!activeStrands.length && !fillStrands.length) continue;

      const colRgb = parseHexRgb(colors[f]);
      const colLin = c3(colRgb);
      const borderLin = c3(mixRgb(colRgb, edgeRgb, 0.62));
      const drawBatchPass = (poly, entry, geom, instCount, vbo, byteOff, minAdd, mulAdd, r, g, b, a, thin = 0) => {
        const progObj = entry.collapsed ? dotP : ribbonP;
        gl.useProgram(progObj.prog);
        if (entry.collapsed) bindDotInstAttrib(vbo, byteOff);
        else bindInstAttrib(geom, vbo, byteOff);
        gl.uniform2f(progObj.u.uSize, W, H);
        gl.uniform2f(progObj.u.uCenter, G.cx, G.cy);
        gl.uniform1f(progObj.u.uRpx, chartRpx);
        gl.uniform1f(progObj.u.uDpr, fboDpr);
        gl.uniform1f(progObj.u.uRib2, (poly.rib || ribbon) * 2);
        gl.uniform1f(progObj.u.uWmax, (poly.wmax || 11.0) * zWmax);
        setChartUniforms(progObj.u, G, isEuclid);
        if (progObj.u.uFadeZ !== undefined && progObj.u.uFadeZ !== null) {
          if (!isEuclid && G.chartId !== 1 && sceneR > 2.5 && !poly.open) {
            gl.uniform2f(progObj.u.uFadeZ, Math.cosh(sceneR - 0.65), Math.cosh(sceneR - 0.03));
          } else {
            gl.uniform2f(progObj.u.uFadeZ, 0.0, 0.0);
          }
        }
        if (entry.collapsed) {
          gl.uniform3f(progObj.u.uPt, entry.pt[0], entry.pt[1], entry.pt[2]);
        } else if (progObj.u.uCenterPt !== undefined && progObj.u.uCenterPt !== null) {
          const cp = entry.centerPt || [0, 0, 1];
          gl.uniform3f(progObj.u.uCenterPt, cp[0], cp[1], cp[2]);
        }
        gl.uniform2f(progObj.u.uPass, minAdd, mulAdd);
        if (progObj.u.uThin) gl.uniform1f(progObj.u.uThin, thin === 3 ? 3 : (poly.fine ? thin : 0));
        gl.uniform4f(progObj.u.uColor, r, g, b, a);
        if (entry.collapsed) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instCount);
        else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, geom.vertCount, instCount);
      };

      const drawFillStrands = () => {
        if (!fillStrands.length) return;
        ensureInstCap(totalAt);
        gl.useProgram(commaP.prog);
        gl.uniform2f(commaP.u.uSize, W, H);
        gl.uniform2f(commaP.u.uCenter, G.cx, G.cy);
        gl.uniform1f(commaP.u.uRpx, chartRpx);
        gl.uniform1f(commaP.u.uDpr, fboDpr);
        setChartUniforms(commaP.u, G, isEuclid);
        gl.uniform4f(commaP.u.uColor, colLin[0], colLin[1], colLin[2], 1.0);
        for (let fi = 0; fi < fillStrands.length; fi++) {
          const { entry, cullReach } = fillStrands[fi];
          const euPad = isEuclid ? scaleE * entry.maxExtent + 20 : 0;
          const uhpPad = isUhp ? 24 : 0;
          let count = 0;
          const packFill = (list) => {
            for (let i = 0; i < list.length; i++) {
              const c = list[i];
              const T = c.T;
              if (isEuclid) {
                if (c.p) {
                  const px = G.cx + scaleE * c.p[0];
                  const py = G.cy - scaleE * c.p[1];
                  if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
                }
              } else {
                if (useCull && (isDisc || isUhp) && T[8] >= 1) {
                  const p0x = T[2], p0y = T[5], p0z = T[8];
                  if (isDisc) {
                    const k0 = G.Rpx / (1 + p0z);
                    if (k0 * entry.maxScaleMul <= 0.92) continue;
                  } else {
                    const rx = G.cosA * p0x - G.sinA * p0y;
                    const ry = G.sinA * p0x + G.cosA * p0y;
                    const den = p0z - ry;
                    if (den > 1e-5) {
                      const k0 = G.S / den;
                      if (k0 * entry.maxScaleMul <= 0.92) continue;
                      const sx0 = G.cx + k0 * rx;
                      const rBall = k0 * entry.sinhMaxR + uhpPad;
                      if (sx0 + rBall < 0 || sx0 - rBall > W) continue;
                      if (G.y0 - k0 * entry.expNegMaxR + uhpPad < 0) continue;
                      if (G.y0 - k0 * entry.maxScaleMul - uhpPad > G.y0 + uhpPad) continue;
                    }
                  }
                }
                const sm = c.p ? (isDisc ? G.Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : G.Rpx;
                if (cullReach > 0 && c.p && cullReach * sm < cullPxMin) continue;
              }
              const o = count++ * 9;
              instBuf[o] = T[0]; instBuf[o + 1] = T[3]; instBuf[o + 2] = T[6];
              instBuf[o + 3] = T[1]; instBuf[o + 4] = T[4]; instBuf[o + 5] = T[7];
              instBuf[o + 6] = T[2]; instBuf[o + 7] = T[5]; instBuf[o + 8] = T[8];
            }
          };
          packFill(baseList);
          if (extraList && extraList.length) packFill(extraList);
          if (!count) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, count * 9));
          bindCommaInstAttrib(entry.slot, instVbo, 0);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, entry.slot.vertCount, count);
        }
      };

      const packForStrandAt = (sInfo, tinyBase, midBase, loBase, hiBase) => {
        const { cullReach, entry, poly } = sInfo;
        let tinyCount = 0;
        let midCount = 0;
        let loCount = 0;
        let hiCount = 0;
        const euPad = isEuclid ? scaleE * entry.maxExtent + (poly.wmax || 11) * zWmax + 4 : 0;
        const uhpPad = isUhp ? (poly.wmax || 11) * zWmax + 12 : 0;
        const useLodHere = allowStripLod && !entry.collapsed && !!(entry.tiny || entry.mid);
        const hasLevel = poly.level !== undefined && levelGap > 0;
        const packList = (list) => {
          for (let i = 0; i < list.length; i++) {
            const c = list[i];
            const T = c.T;
            let bucket = 2; // 0: tiny, 1: mid, 2: lo, 3: hi
            if (isEuclid) {
              if (hasLevel) {
                const gapL = levelGap * scaleE;
                const every = gapL >= 7 ? 1 : gapL >= 3.5 ? 2 : gapL >= 1.75 ? 4 : 8;
                if (poly.level % every) continue;
              }
              if (c.p) {
                const px = G.cx + scaleE * c.p[0];
                const py = G.cy - scaleE * c.p[1];
                if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
              }
              bucket = entry.hi && scaleE >= 10 ? 3 : 2;
            } else {
              let k0 = 0;
              if (useCull && (isDisc || isUhp) && T[8] >= 1) {
                const p0x = T[2], p0y = T[5], p0z = T[8];
                if (isDisc) {
                  k0 = G.Rpx / (1 + p0z);
                  if (k0 * entry.maxScaleMul <= 1.04) continue;
                } else {
                  const rx = G.cosA * p0x - G.sinA * p0y;
                  const ry = G.sinA * p0x + G.cosA * p0y;
                  const den = p0z - ry;
                  if (den > 1e-5) {
                    k0 = G.S / den;
                    if (k0 * entry.maxScaleMul <= 1.04) continue;
                    const sx0 = G.cx + k0 * rx;
                    const rBall = k0 * entry.sinhMaxR + uhpPad;
                    if (sx0 + rBall < 0 || sx0 - rBall > W) continue;
                    if (G.y0 - k0 * entry.expNegMaxR + uhpPad < 0) continue;
                    if (G.y0 - k0 * entry.maxScaleMul - uhpPad > G.y0 + uhpPad) continue;
                  }
                }
              }
              const sm = c.p ? (isDisc ? G.Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : G.Rpx;
              if (hasLevel) {
                const gapL = levelGap * sm;
                const every = gapL >= 7 ? 1 : gapL >= 3.5 ? 2 : gapL >= 1.75 ? 4 : 8;
                if (poly.level % every) continue;
              }
              if (cullReach > 0 && c.p && cullReach * sm < cullPxMin) continue;
              const sLod = isKlein && c.p ? G.Rpx / (c.p[2] * Math.sqrt(Math.max(1, c.p[2]))) : sm;
              if (entry.hi && (!c.p || entry.hiFactor * sLod >= hiPxMin)) {
                bucket = 3;
              } else if (useLodHere) {
                const kRef = k0 > 0 ? k0 : sm;
                const radPx = kRef * entry.sinhMaxR;
                if (entry.tiny && radPx <= 12) bucket = 0;
                else if (entry.mid && radPx <= 36) bucket = 1;
              }
            }
            let buf, o;
            if (bucket === 3) { buf = instBuf; o = (hiBase + hiCount++) * 9; }
            else if (bucket === 2) { buf = loInstBuf; o = (loBase + loCount++) * 9; }
            else if (bucket === 1) { buf = midInstBuf; o = (midBase + midCount++) * 9; }
            else { buf = tinyInstBuf; o = (tinyBase + tinyCount++) * 9; }
            buf[o] = T[0]; buf[o + 1] = T[3]; buf[o + 2] = T[6];
            buf[o + 3] = T[1]; buf[o + 4] = T[4]; buf[o + 5] = T[7];
            buf[o + 6] = T[2]; buf[o + 7] = T[5]; buf[o + 8] = T[8];
          }
        };
        packList(baseList);
        if (extraList && extraList.length) packList(extraList);
        return { tinyCount, midCount, loCount, hiCount };
      };

      const drawColorPasses = (batches) => {
        const runPass = (wantLook, minAdd, mulAdd, r, g, b, a, thin = 0) => {
          for (let bi = 0; bi < batches.length; bi++) {
            const bInfo = batches[bi];
            if (wantLook && bInfo.look !== wantLook) continue;
            drawBatchPass(bInfo.poly, bInfo.entry, bInfo.geom, bInfo.instCount, bInfo.vbo, bInfo.byteOff, minAdd, mulAdd, r, g, b, a, thin);
          }
        };
        if (selC.has(f)) {
          runPass('mail', 4.0, 0.9, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
          runPass('edge', 5.0, 0.0, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
          runPass('plain', 4.0, 0.0, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
        }
        if (fillStrands.length) drawFillStrands();
        runPass('mail', 1.1, 0.34, borderLin[0], borderLin[1], borderLin[2], 1.0, 1);
        runPass('edge', 0.0, 0.0, borderLin[0], borderLin[1], borderLin[2], 1.0, 3);
        runPass('mail', 0.0, 0.0, colLin[0], colLin[1], colLin[2], 1.0, 2);
        runPass('plain', 0.0, 0.0, colLin[0], colLin[1], colLin[2], 1.0, 0);
      };

      if (!activeStrands.length) {
        drawFillStrands();
      } else if (activeStrands.length === 1) {
        ensureInstCap(totalAt);
        const s0 = activeStrands[0];
        const { tinyCount, midCount, loCount, hiCount } = packForStrandAt(s0, 0, 0, 0, 0);
        if (!tinyCount && !midCount && !loCount && !hiCount) {
          if (fillStrands.length) drawFillStrands();
          continue;
        }
        const batches = [];
        if (tinyCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, tinyInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, tinyInstBuf.subarray(0, tinyCount * 9));
          batches.push({ poly: s0.poly, entry: s0.entry, look: s0.look, geom: s0.entry.tiny, instCount: tinyCount, vbo: tinyInstVbo, byteOff: 0 });
        }
        if (midCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, midInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, midInstBuf.subarray(0, midCount * 9));
          batches.push({ poly: s0.poly, entry: s0.entry, look: s0.look, geom: s0.entry.mid, instCount: midCount, vbo: midInstVbo, byteOff: 0 });
        }
        if (loCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, loInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, loInstBuf.subarray(0, loCount * 9));
          batches.push({ poly: s0.poly, entry: s0.entry, look: s0.look, geom: s0.entry.lo, instCount: loCount, vbo: loInstVbo, byteOff: 0 });
        }
        if (hiCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, hiCount * 9));
          batches.push({ poly: s0.poly, entry: s0.entry, look: s0.look, geom: s0.entry.hi, instCount: hiCount, vbo: instVbo, byteOff: 0 });
        }
        drawColorPasses(batches);
      } else {
        ensureInstCap(activeStrands.length * totalAt);
        const tinyBatches = [];
        const midBatches = [];
        const loBatches = [];
        const hiBatches = [];
        let tinyTotal = 0;
        let midTotal = 0;
        let loTotal = 0;
        let hiTotal = 0;
        for (let si = 0; si < activeStrands.length; si++) {
          const sInfo = activeStrands[si];
          const { tinyCount, midCount, loCount, hiCount } = packForStrandAt(sInfo, tinyTotal, midTotal, loTotal, hiTotal);
          if (tinyCount) {
            tinyBatches.push({ poly: sInfo.poly, entry: sInfo.entry, look: sInfo.look, geom: sInfo.entry.tiny, instCount: tinyCount, vbo: tinyInstVbo, byteOff: tinyTotal * 36 });
            tinyTotal += tinyCount;
          }
          if (midCount) {
            midBatches.push({ poly: sInfo.poly, entry: sInfo.entry, look: sInfo.look, geom: sInfo.entry.mid, instCount: midCount, vbo: midInstVbo, byteOff: midTotal * 36 });
            midTotal += midCount;
          }
          if (loCount) {
            loBatches.push({ poly: sInfo.poly, entry: sInfo.entry, look: sInfo.look, geom: sInfo.entry.lo, instCount: loCount, vbo: loInstVbo, byteOff: loTotal * 36 });
            loTotal += loCount;
          }
          if (hiCount) {
            hiBatches.push({ poly: sInfo.poly, entry: sInfo.entry, look: sInfo.look, geom: sInfo.entry.hi, instCount: hiCount, vbo: instVbo, byteOff: hiTotal * 36 });
            hiTotal += hiCount;
          }
        }
        if (!tinyTotal && !midTotal && !loTotal && !hiTotal) {
          if (fillStrands.length) drawFillStrands();
          continue;
        }
        if (tinyTotal) {
          gl.bindBuffer(gl.ARRAY_BUFFER, tinyInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, tinyInstBuf.subarray(0, tinyTotal * 9));
        }
        if (midTotal) {
          gl.bindBuffer(gl.ARRAY_BUFFER, midInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, midInstBuf.subarray(0, midTotal * 9));
        }
        if (loTotal) {
          gl.bindBuffer(gl.ARRAY_BUFFER, loInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, loInstBuf.subarray(0, loTotal * 9));
        }
        if (hiTotal) {
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, hiTotal * 9));
        }
        drawColorPasses(tinyBatches.concat(midBatches, loBatches, hiBatches));
      }
    }

    // 4. Open funnel cuffs (1.6 px line + yellow selection halo) over ribbons, inside flow blur
    if (funnelCount > 0) {
      gl.useProgram(funnelCuffP.prog);
      gl.bindVertexArray(funnelVao);
      gl.uniform2f(funnelCuffP.u.uSize, W, H);
      gl.uniform2f(funnelCuffP.u.uCenter, G.cx, G.cy);
      gl.uniform1f(funnelCuffP.u.uRpx, G.Rpx);
      gl.uniform1f(funnelCuffP.u.uDpr, fboDpr);
      setChartUniforms(funnelCuffP.u, G, false);
      gl.uniform4f(funnelCuffP.u.uHiCol, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, funnelCount);
    }

    // 5. Analytic geodesic lines (mirrors, crosscaps, arcs, Euclidean glides/open), crown segments (smooth tip fade),
    // and ideal cusp dots rendered directly into sharpFbo before flow blur (and at rest, skipping #c2 overlay work).
    const inkRgb = safeHexRgb(ink, dark ? [0.91, 0.91, 0.93] : [0.133, 0.133, 0.165]);
    const inkLin = c3(inkRgb);
    if (drawLines) {
    let lineCount = 0;
    const pushLineInst = (n0, n1, n2, halfW, ax, ay, bx, by, col, dashOn, dashOff, isSeg, clipRim, tip0 = null, tip1 = null) => {
      ensureLineCap(lineCount + 1);
      const o = lineCount * LINE_FLOATS;
      lineBuf[o] = n0; lineBuf[o + 1] = n1; lineBuf[o + 2] = n2; lineBuf[o + 3] = halfW;
      lineBuf[o + 4] = ax; lineBuf[o + 5] = ay; lineBuf[o + 6] = bx; lineBuf[o + 7] = by;
      lineBuf[o + 8] = col[0]; lineBuf[o + 9] = col[1]; lineBuf[o + 10] = col[2]; lineBuf[o + 11] = col[3];
      lineBuf[o + 12] = dashOn; lineBuf[o + 13] = dashOff; lineBuf[o + 14] = isSeg; lineBuf[o + 15] = clipRim;
      if (tip0 && tip0.r1 > 0) {
        const r0sq = tip0.r0 * tip0.r0;
        const r1sq = tip0.r1 * tip0.r1;
        lineBuf[o + 16] = tip0.x; lineBuf[o + 17] = tip0.y; lineBuf[o + 18] = r0sq; lineBuf[o + 19] = 1 / Math.max(1e-5, r1sq - r0sq);
        lineBuf[o + 24] = tip0.least;
      } else {
        lineBuf[o + 16] = 0; lineBuf[o + 17] = 0; lineBuf[o + 18] = 0; lineBuf[o + 19] = 0;
        lineBuf[o + 24] = 1;
      }
      if (tip1 && tip1.r1 > 0) {
        const r0sq = tip1.r0 * tip1.r0;
        const r1sq = tip1.r1 * tip1.r1;
        lineBuf[o + 20] = tip1.x; lineBuf[o + 21] = tip1.y; lineBuf[o + 22] = r0sq; lineBuf[o + 23] = 1 / Math.max(1e-5, r1sq - r0sq);
        lineBuf[o + 25] = tip1.least;
      } else {
        lineBuf[o + 20] = 0; lineBuf[o + 21] = 0; lineBuf[o + 22] = 0; lineBuf[o + 23] = 0;
        lineBuf[o + 25] = 1;
      }
      lineCount++;
    };

    const mInkDefault = mirrorInk4(dark);
    const mirrorCol = c4Over(parseCssColor(mirrorInk, mInkDefault));

    if (isEuclid) {
      const big = Math.hypot(W, H) / Math.max(1e-6, scaleE) + 2;
      const halfDiag = 0.5 * Math.hypot(W, H) + 20;
      const midX = 0.5 * W, midY = 0.5 * H;
      const openColE = c4Over(dark ? [130 / 255, 190 / 255, 210 / 255, 0.48] : [0, 114 / 255, 178 / 255, 0.38]);
      const crossColE = c4Over(dark ? [235 / 255, 196 / 255, 136 / 255, 0.72] : [130 / 255, 78 / 255, 38 / 255, 0.62]);
      const pushInfE = (l, halfW, col, dashOn, dashOff) => {
        const px0 = G.cx + scaleE * l.p[0], py0 = G.cy - scaleE * l.p[1];
        const tl = Math.hypot(l.t[0], l.t[1]) || 1;
        const tx = l.t[0] / tl, ty = -l.t[1] / tl;
        if (Math.abs((px0 - midX) * (-ty) + (py0 - midY) * tx) > halfDiag) return;
        const dx = scaleE * l.t[0] * big, dy = -scaleE * l.t[1] * big;
        pushLineInst(0, 0, 0, halfW, px0 - dx, py0 - dy, px0 + dx, py0 + dy, col, dashOn, dashOff, 1, 0);
      };
      if (lines && lines.length) {
        for (let i = 0; i < lines.length; i++) {
          const l = lines[i];
          if (!l.p || !l.t) continue;
          if (l.mirror) pushInfE(l, 0.65, mirrorCol, 0, 0);
          else if (l.cross) pushInfE(l, 0.625, crossColE, 7, 5);
          else if (l.open) pushInfE(l, 0.525, openColE, 4, 5);
        }
      }
      if (segs && segs.length) {
        for (let i = 0; i < segs.length; i++) {
          const seg = segs[i];
          if (Array.isArray(seg) && seg.length >= 2) {
            const ax = G.cx + scaleE * seg[0][0], ay = G.cy - scaleE * seg[0][1];
            const bx = G.cx + scaleE * seg[1][0], by = G.cy - scaleE * seg[1][1];
            pushLineInst(0, 0, 0, 0.65, ax, ay, bx, by, mirrorCol, 0, 0, 1, 0);
          }
        }
      }
      if (glides && glides.length) {
        for (let i = 0; i < glides.length; i++) {
          const g = glides[i];
          if (g && g.p && g.t) pushInfE(g, 0.625, crossColE, 7, 5);
        }
      }
    } else {
      const crossColH = c4Over(dark ? [235 / 255, 196 / 255, 136 / 255, 0.78] : [130 / 255, 78 / 255, 38 / 255, 0.70]);
      const arcColH = c4Over(dark ? [190 / 255, 206 / 255, 214 / 255, 0.48] : [60 / 255, 76 / 255, 92 / 255, 0.42]);
      const vTopUhp = (G.y0 + 8) / G.S;
      const emitHypLine = (rawN, halfW, col, dashOn, dashOff) => {
        let n0 = rawN[0], n1 = rawN[1], n2 = rawN[2];
        const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
        if (!(nn > 1e-9)) return;
        n0 /= nn; n1 /= nn; n2 /= nn;
        if (isUhp) {
          const rx = G.cosA * n0 - G.sinA * n1;
          const ry = G.sinA * n0 + G.cosA * n1;
          n0 = rx; n1 = ry;
          const a = n2 - n1, b = n2 + n1;
          if (Math.abs(a) <= 1e-4) {
            if (Math.abs(n0) < 1e-6) return;
            const sg = n0 >= 0 ? 1 : -1;
            const uhpX = (v) => G.cx + G.S * ((b + a * v * v) / (n0 + sg * Math.sqrt(Math.max(0, 1 - a * a * v * v))));
            pushLineInst(n0, n1, n2, halfW, uhpX(0), G.y0, uhpX(vTopUhp), G.y0 - G.S * vTopUhp, col, dashOn, dashOff, 0, 1);
            return;
          }
          const sx = G.cx + G.S * (n0 / a), rPx = G.S / Math.abs(a);
          if (sx + rPx < -10 || sx - rPx > W + 10 || rPx < 0.4) return;
          pushLineInst(n0, n1, n2, halfW, sx + rPx, G.y0, sx - rPx, G.y0, col, dashOn, dashOff, 0, 1);
          return;
        }
        if (isKlein) {
          const h = Math.hypot(n0, n1);
          if (!(h > 1e-9)) return;
          const phi = Math.atan2(n1, n0), al = Math.acos(Math.max(-1, Math.min(1, n2 / h)));
          pushLineInst(
            n0, n1, n2, halfW,
            G.cx + G.Rpx * Math.cos(phi + al), G.cy - G.Rpx * Math.sin(phi + al),
            G.cx + G.Rpx * Math.cos(phi - al), G.cy - G.Rpx * Math.sin(phi - al),
            col, dashOn, dashOff, 0, 1,
          );
          return;
        }
        const L = discLine([n0, n1, n2], G.cx, G.cy, G.Rpx);
        if (!L) return;
        pushLineInst(n0, n1, n2, halfW, L.ax, L.ay, L.bx, L.by, col, dashOn, dashOff, 0, 1);
      };

      if (lines && lines.length) {
        const selList = [];
        for (let i = 0; i < lines.length; i++) {
          const l = lines[i];
          if (l.mirror) {
            if (selK && selK.has(l.c)) selList.push(l);
            else emitHypLine(l.n, 0.65, mirrorCol, 0, 0);
          } else if (l.cross) {
            if (selK && selK.has(l.c)) selList.push(l);
            else emitHypLine(l.n, 0.65, crossColH, 7, 5);
          } else if (l.arc) {
            emitHypLine(l.n, 0.525, arcColH, 3, 5);
          }
        }
        for (let i = 0; i < selList.length; i++) {
          const l = selList[i];
          emitHypLine(l.n, 3.0, hiCol, 0, 0);
          emitHypLine(l.n, 0.65, mirrorCol, 0, 0);
        }
      }

      if (segs && segs.length) {
        const FADE_LO = 1, FADE_HI = 3.2, SMALL = 4, FADE_LEVELS = 8;
        const FADE_SCALE = Math.sqrt(FADE_LO / FADE_HI);
        const makeTip = (T) => {
          if (!T) return null;
          const pt = projectIdeal(G, T);
          if (pt.atInf) return { atInf: true, r1: 0 };
          const r1 = !isUhp && !isKlein ? Math.sqrt((4 * G.Rpx * FADE_HI) / T[2]) : Math.sqrt(4 * pt.rad * FADE_HI);
          if (!(r1 > SMALL)) return { atInf: false, r1: 0 };
          const least = r1 >= 2 * SMALL ? 0 : Math.round(FADE_LEVELS * (2 - r1 / SMALL)) / FADE_LEVELS;
          return { atInf: false, x: pt.x, y: pt.y, r0: r1 * FADE_SCALE, r1, least };
        };
        for (let i = 0; i < segs.length; i++) {
          const seg = segs[i];
          const a = seg[0], b = seg[1], spread = seg[2], tips = seg[3];
          const tip0 = tips && tips.length > 0 ? makeTip(tips[0]) : null;
          const tip1 = tips && tips.length > 1 ? makeTip(tips[1]) : null;
          const hasAtInf = isUhp && ((tip0 && tip0.atInf) || (tip1 && tip1.atInf));
          if (!hasAtInf && spread !== undefined && 4 * chartScale * spread <= FADE_LO) continue;
          let n0 = a[1] * b[2] - a[2] * b[1];
          let n1 = a[2] * b[0] - a[0] * b[2];
          let n2 = -(a[0] * b[1] - a[1] * b[0]);
          const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
          if (!(nn > 0)) continue;
          n0 /= nn; n1 /= nn; n2 /= nn;
          if (isUhp) {
            const rx = G.cosA * n0 - G.sinA * n1;
            const ry = G.sinA * n0 + G.cosA * n1;
            n0 = rx; n1 = ry;
            const aU = n2 - n1;
            if (useCull && Math.abs(aU) > 1e-4) {
              const sxU = G.cx + G.S * (n0 / aU), rU = G.S / Math.abs(aU);
              if (sxU + rU < -10 || sxU - rU > W + 10 || rU < 0.3) continue;
            }
          }
          projectInto(G, a, _pA);
          projectInto(G, b, _pB);
          let ax = _pA[0], ay = _pA[1], bx = _pB[0], by = _pB[1];
          if (!Number.isFinite(ax + ay + bx + by)) continue;
          if (useCull && Math.abs(ax - bx) < 0.35 && Math.abs(ay - by) < 0.35) continue;
          if (useCull && !hasAtInf && ((ax < -24 && bx < -24) || (ax > W + 24 && bx > W + 24))) continue;
          if (isUhp && Math.abs(n2 - n1) <= 1e-4 && (ay < -2000 || by < -2000)) {
            if (ay < -20 && by < -20) continue;
            if (ay < -20) {
              const t = (-20 - by) / (ay - by);
              ax = bx + t * (ax - bx); ay = -20;
            } else if (by < -20) {
              const t = (-20 - ay) / (by - ay);
              bx = ax + t * (bx - ax); by = -20;
            }
          }
          pushLineInst(n0, n1, n2, 0.65, ax, ay, bx, by, mirrorCol, 0, 0, 1, 1, tip0, tip1);
        }
      }
    }

    if (lineCount > 0) {
      const useArcStrip = !isEuclid && !isKlein && !!flag('chain.arcStrip');
      gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineBuf.subarray(0, lineCount * LINE_FLOATS));
      gl.useProgram(lineP.prog);
      gl.bindVertexArray(useArcStrip ? lineStripVao : lineVao);
      gl.uniform2f(lineP.u.uSize, W, H);
      gl.uniform2f(lineP.u.uCenter, G.cx, G.cy);
      gl.uniform1f(lineP.u.uRpx, chartRpx);
      gl.uniform1f(lineP.u.uDpr, fboDpr);
      if (lineP.u.uArcStrip) gl.uniform1f(lineP.u.uArcStrip, useArcStrip ? 1.0 : 0.0);
      setChartUniforms(lineP.u, G, isEuclid);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, useArcStrip ? LINE_STRIP_VERTS : 4, lineCount);
    }

    if (!isEuclid && ideal && ideal.length) {
      const hiCuspCol = c4Over(dark ? [1, 214 / 255, 64 / 255, 0.95] : [1, 196 / 255, 0, 0.98]);
      let hiCount = 0;
      const inkItems = [];
      for (let i = 0; i < ideal.length; i++) {
        const c = ideal[i];
        const pt = projectIdeal(G, c.X);
        if (pt.atInf || pt.rad < 2.5) continue;
        if (isUhp && (pt.x < -10 || pt.x > W + 10)) continue;
        const r = Math.max(1.3, Math.min(3.6, 0.2 * pt.rad));
        const on = selC.has(c.f);
        if (on) hiCount++;
        inkItems.push(pt.x, pt.y, r, on ? 1 : 0);
      }
      const totalDots = hiCount + (inkItems.length >> 2);
      if (totalDots > 0) {
        ensureConeCap(totalDots);
        let cnt = 0;
        if (hiCount > 0) {
          for (let i = 0; i < inkItems.length; i += 4) {
            if (!inkItems[i + 3]) continue;
            const o = cnt * CONE_FLOATS;
            coneBuf[o] = inkItems[i]; coneBuf[o + 1] = inkItems[i + 1];
            coneBuf[o + 2] = inkItems[i + 2] + 2.6; coneBuf[o + 3] = 0;
            coneBuf[o + 4] = hiCuspCol[0]; coneBuf[o + 5] = hiCuspCol[1]; coneBuf[o + 6] = hiCuspCol[2]; coneBuf[o + 7] = hiCuspCol[3];
            coneBuf[o + 8] = 0; coneBuf[o + 9] = 0; coneBuf[o + 10] = 0; coneBuf[o + 11] = 0;
            coneBuf[o + 12] = 0; coneBuf[o + 13] = 0;
            cnt++;
          }
        }
        for (let i = 0; i < inkItems.length; i += 4) {
          const o = cnt * CONE_FLOATS;
          coneBuf[o] = inkItems[i]; coneBuf[o + 1] = inkItems[i + 1];
          coneBuf[o + 2] = inkItems[i + 2]; coneBuf[o + 3] = 0;
          coneBuf[o + 4] = inkLin[0]; coneBuf[o + 5] = inkLin[1]; coneBuf[o + 6] = inkLin[2]; coneBuf[o + 7] = 1;
          coneBuf[o + 8] = 0; coneBuf[o + 9] = 0; coneBuf[o + 10] = 0; coneBuf[o + 11] = 0;
          coneBuf[o + 12] = 0; coneBuf[o + 13] = 0;
          cnt++;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, coneBuf.subarray(0, cnt * CONE_FLOATS));
        gl.useProgram(coneP.prog);
        gl.bindVertexArray(coneVao);
        gl.uniform2f(coneP.u.uSize, W, H);
        gl.uniform2f(coneP.u.uCenter, G.cx, G.cy);
        gl.uniform1f(coneP.u.uRpx, chartRpx);
        gl.uniform1f(coneP.u.uDpr, fboDpr);
        if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, 0.0);
        setChartUniforms(coneP.u, G, false);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cnt);
      }
    }
    }

    // 6. During flow blur (or explicit drawCones), render cone-point & corner marks on top of mirrors/crown segs (matching rest #c2 z-order)
    // with sRGB-normalized intensity over ground so marks keep the exact same gray intensity as at rest.
    let drewCones = false;
    if (drawCones && cones && cones.length) {
      const coneMarkCol = c4Over([inkRgb[0], inkRgb[1], inkRgb[2], MARK_FADE]);
      ensureConeCap(cones.length);
      let count = 0;
      const bigList = [];
      const coneMinR = 0.9;
      const shapeOf = (c, r, o) => {
        const nn = orders ? orders[c.f] : 0;
        if (!marked(nn) || r < 1.6 || !c.T) { coneBuf[o + 12] = 0; coneBuf[o + 13] = 0; return; }
        coneBuf[o + 12] = nn;
        coneBuf[o + 13] = isEuclid
          ? markAngle(false, c.T, c.corner ? null : frames && frames[c.f], c.p)
          : markAngleChart(G.chart, G.uhpAngle, c.T, c.corner ? null : frames && frames[c.f], c.p);
      };
      for (let i = 0; i < cones.length; i++) {
        const c = cones[i];
        if (c.port && !c.corner) continue;
        if (c.corner && !(orders && marked(orders[c.f]))) continue;
        if (mark && mark.has(c.f)) { bigList.push(c); continue; }
        let px, py, k;
        if (isEuclid) {
          k = scaleE;
          px = G.cx + k * c.p[0];
          py = G.cy - k * c.p[1];
          if (px < -20 || px > W + 20 || py < -20 || py > H + 20) continue;
        } else if (isDisc) {
          k = G.Rpx / (1 + c.p[2]);
          px = G.cx + k * c.p[0];
          py = G.cy - k * c.p[1];
        } else {
          projectInto(G, c.p, _p3);
          px = _p3[0]; py = _p3[1]; k = _p3[2];
          if (useCull && isUhp && (px < -24 || px > W + 24 || py < -24 || py > G.y0 + 24)) continue;
        }
        const r = markRadius(k, (markUnit && markUnit[c.f]) || MARK_UNIT);
        if (r < coneMinR) continue;
        const o = count * CONE_FLOATS;
        coneBuf[o] = px;
        coneBuf[o + 1] = py;
        coneBuf[o + 2] = mark ? r * 0.8 : r;
        coneBuf[o + 3] = 0;
        coneBuf[o + 4] = coneMarkCol[0]; coneBuf[o + 5] = coneMarkCol[1]; coneBuf[o + 6] = coneMarkCol[2]; coneBuf[o + 7] = coneMarkCol[3];
        coneBuf[o + 8] = 0; coneBuf[o + 9] = 0; coneBuf[o + 10] = 0; coneBuf[o + 11] = 0;
        shapeOf(c, coneBuf[o + 2], o);
        count++;
      }
      for (let i = 0; i < bigList.length; i++) {
        const c = bigList[i];
        let px, py, k;
        if (isEuclid) {
          k = scaleE;
          px = G.cx + k * c.p[0];
          py = G.cy - k * c.p[1];
          if (px < -20 || px > W + 20 || py < -20 || py > H + 20) continue;
        } else if (isDisc) {
          k = G.Rpx / (1 + c.p[2]);
          px = G.cx + k * c.p[0];
          py = G.cy - k * c.p[1];
        } else {
          projectInto(G, c.p, _p3);
          px = _p3[0]; py = _p3[1]; k = _p3[2];
          if (useCull && isUhp && (px < -24 || px > W + 24 || py < -24 || py > G.y0 + 24)) continue;
        }
        const r2 = Math.max(1.6, Math.min(8.5, 1.3 * ((markUnit && markUnit[c.f]) || MARK_UNIT) * k));
        const fc = c3(safeHexRgb(colors[c.f], inkRgb));
        const o = count * CONE_FLOATS;
        coneBuf[o] = px;
        coneBuf[o + 1] = py;
        coneBuf[o + 2] = r2;
        coneBuf[o + 3] = Math.max(0.6, r2 * 0.22);
        coneBuf[o + 4] = fc[0]; coneBuf[o + 5] = fc[1]; coneBuf[o + 6] = fc[2]; coneBuf[o + 7] = 1;
        coneBuf[o + 8] = inkLin[0]; coneBuf[o + 9] = inkLin[1]; coneBuf[o + 10] = inkLin[2]; coneBuf[o + 11] = 1;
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
        gl.uniform1f(coneP.u.uRpx, chartRpx);
        gl.uniform1f(coneP.u.uDpr, fboDpr);
        if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, 1.0);
        setChartUniforms(coneP.u, G, isEuclid);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      }
      drewCones = true;
    }

    return {
      drewCones,
      drewLines: drawLines,
      drewSegs: drawLines,
      drewIdeal: drawLines && !isEuclid,
    };
  }

  const EMPTY_SET = new Set();

  function renderToFbo(targetFbo, width, height, opts = {}) {
    if (!ready || lost) return false;
    const rw = Math.max(2, width | 0);
    const rh = Math.max(2, height | 0);
    const W = Number.isFinite(opts.W) && opts.W > 0 ? opts.W : rw;
    const H = Number.isFinite(opts.H) && opts.H > 0 ? opts.H : rh;
    const fboDpr = Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr * (rw / Math.max(1e-6, W * opts.dpr)) : rw / W;
    const kind = opts.kind || 'H';
    const isEuclid = kind === 'E';
    const chart = opts.chart || 'disc';
    const uhpAngle = opts.uhpAngle || 0;
    const zoom = opts.zoom ?? 1;
    const scaleE = opts.scaleE ?? 1;
    const G = resolveChartGeom(chart, W, H, uhpAngle, opts.cx, opts.cy, opts.Rpx, zoom);
    const scOpt = opts.scene || null;
    const colors = opts.colors || [];
    const collar = opts.collar || NONE;
    const n = Number.isFinite(opts.n) ? opts.n : (collar.length || colors.length);
    let byF = opts.byF || null;
    if (!byF) {
      byF = Array.from({ length: n }, () => []);
      if (scOpt && scOpt.cones) {
        for (let i = 0; i < scOpt.cones.length; i++) {
          const c = scOpt.cones[i];
          if (c && c.f >= 0 && c.f < n) byF[c.f].push(c);
        }
      }
    }
    if (lastCollarRef !== collar || lastKind !== kind) {
      recyclePolyCache();
      lastCollarRef = collar;
      lastKind = kind;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo || null);
    gl.viewport(0, 0, rw, rh);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    if (opts.clear !== false) {
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    renderSceneContent({
      W, H, targetW: rw, targetH: rh, fboDpr, G, isEuclid, sharpLinear: !!opts.srgb,
      ground: opts.ground || (opts.dark ? '#0c1211' : '#f3faf8'),
      edge: opts.edge || (opts.dark ? '#111817' : '#1d1d24'),
      dark: !!opts.dark,
      ribbon: opts.ribbon || 0.075,
      collar,
      byF,
      rims: opts.rims !== undefined ? opts.rims : (scOpt && scOpt.rims) || null,
      colors,
      selC: opts.selC || EMPTY_SET,
      selK: opts.selK || null,
      n,
      cones: opts.cones !== undefined ? opts.cones : (scOpt && scOpt.cones) || null,
      mark: opts.mark || null,
      ink: opts.ink || null,
      mirrorInk: opts.mirrorInk || null,
      funnels: opts.funnels !== undefined ? opts.funnels : (scOpt && scOpt.funnels) || null,
      orders: opts.orders || null,
      frames: opts.frames || (opts.commas && opts.commas.frames) || null,
      markUnit: opts.markUnit || null,
      lines: opts.lines !== undefined ? opts.lines : (scOpt && scOpt.lines) || null,
      segs: opts.segs !== undefined ? opts.segs : (scOpt && scOpt.segs) || null,
      glides: opts.glides !== undefined ? opts.glides : (scOpt && scOpt.glides) || null,
      ideal: opts.ideal !== undefined ? opts.ideal : (scOpt && scOpt.ideal) || null,
      weave: opts.weave || null,
      woven: !!opts.woven,
      gap: opts.gap ?? 0.5,
      levelGap: opts.levelGap || 0,
      commas: opts.commas || null,
      scaleE,
      zoom: isEuclid ? euclidBakeZoomOf(zoom, scaleE, opts.srgb, opts.clear) : zoom,
      lod: opts.lod || 0,
      sceneR: opts.sceneR || 0,
      useBlur: false,
      travel: 0,
      drawGround: opts.drawGround !== false,
      drawCones: !!opts.drawCones,
      drawLines: opts.drawLines !== false,
      useCull: opts.useCull !== false && !!flag('chain.cull'),
    });

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return true;
  }

  function applyBlurToFbo(srcTex, dstFbo, width, height, opts = {}) {
    if (!ready || lost || !srcTex || !opts || !opts.motion || !(opts.motion.open > 0) || !width || !height) {
      return false;
    }
    const dstW = Math.max(2, width | 0);
    const dstH = Math.max(2, height | 0);
    const dpr = Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 1;
    const W = Number.isFinite(opts.W) && opts.W > 0 ? opts.W : dstW / dpr;
    const H = Number.isFinite(opts.H) && opts.H > 0 ? opts.H : dstH / dpr;
    const kind = opts.kind || 'H';
    const isEuclid = kind === 'E';
    const chart = opts.chart || 'disc';
    const uhpAngle = opts.uhpAngle || 0;
    const zoom = opts.zoom ?? 1;
    const scaleE = opts.scaleE ?? 1;
    const G = resolveChartGeom(chart, W, H, uhpAngle, opts.cx, opts.cy, opts.Rpx, zoom);
    const useChartBlur = !isEuclid && G.chartId !== 0;
    if (useChartBlur ? !flowChartP : !(flowDiscFastP && flowPlaneFastP)) return false;

    const motion = opts.motion;
    const scalePx = isEuclid ? scaleE : (G.chartId === 1 ? G.S : G.Rpx);
    const rawTravel = Number.isFinite(opts.travelPx)
      ? opts.travelPx
      : (isEuclid
        ? eMaxTravelPx(motion.X, motion.open, W, H, G.cx, G.cy, scalePx)
        : psuMaxTravel(motion.X, motion.open) * scalePx);
    if (rawTravel < 0.35) return false;
    const travel = !isEuclid && G.chartId === 1
      ? Math.max(rawTravel, uhpMaxTravelPx(G, W, H, motion.X, motion.open))
      : rawTravel;

    const toScreen = !dstFbo && opts.activate !== false;
    if (toScreen) {
      if (glCanvas.width !== dstW || glCanvas.height !== dstH) {
        glCanvas.width = dstW;
        glCanvas.height = dstH;
      }
      if (!active) {
        glCanvas.style.visibility = '';
        active = true;
      }
    }

    const plan = blurPlanFor(motion, travel);
    const srcFlipY = opts.srcFlipY ? 1 : 0;
    const srcLinear = opts.srcLinear === undefined ? 1 : (opts.srcLinear ? 1 : 0);
    const dstLinear = opts.dstLinear ? 1 : 0;
    const reprojPsu = opts.reprojPsu || null;
    const srcRect = opts.srcRect || null;
    const runPass = useChartBlur ? runChartBlurPass : (isEuclid ? runFastPlaneBlurPass : runFastDiscBlurPass);

    if (plan.passes === 1) {
      runPass(srcTex, dstFbo || null, dstW, dstH, {
        G, gW: W, gH: H, scalePx, motion, tau0: 0, tau1: plan.openEff || motion.open, taps: plan.taps1,
        srcFlipY, srcLinear, dstLinear, jit: plan.jitter, reprojPsu, srcRect,
      });
    } else {
      const tmp = opts.tmpFbo && opts.tmpTex
        ? { fbo: opts.tmpFbo, tex: opts.tmpTex, w: opts.tmpW || dstW, h: opts.tmpH || dstH, srgb: opts.tmpLinear !== undefined ? !!opts.tmpLinear : true }
        : ensureExternalTmp(opts.tmpW || dstW, opts.tmpH || dstH);
      if (plan.tent) {
        const T = plan.tentT || motion.open;
        runPass(srcTex, tmp.fbo, tmp.w, tmp.h, {
          G, gW: W, gH: H, scalePx, motion, tau0: -0.5 * T, tau1: 0.5 * T, taps: plan.taps1,
          srcFlipY, srcLinear, dstLinear: tmp.srgb ? 1 : 0, reprojPsu, srcRect,
        });
        runPass(tmp.tex, dstFbo || null, dstW, dstH, {
          G, gW: W, gH: H, scalePx, motion, tau0: 0, tau1: T, taps: plan.taps2,
          srcFlipY: 0, srcLinear: tmp.srgb ? 1 : 0, dstLinear,
        });
      } else {
        const half = motion.open / (2 * plan.taps1);
        runPass(srcTex, tmp.fbo, tmp.w, tmp.h, {
          G, gW: W, gH: H, scalePx, motion, tau0: 0, tau1: motion.open, taps: plan.taps1,
          srcFlipY, srcLinear, dstLinear: tmp.srgb ? 1 : 0, reprojPsu, srcRect,
        });
        runPass(tmp.tex, dstFbo || null, dstW, dstH, {
          G, gW: W, gH: H, scalePx, motion, tau0: -half, tau1: half, taps: plan.taps2,
          srcFlipY: 0, srcLinear: tmp.srgb ? 1 : 0, dstLinear,
        });
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    const outTaps = plan.passes === 1 ? plan.taps1 : (plan.tent ? plan.taps2 : plan.taps1);
    const outJitter = !!(plan.passes === 1 && plan.jitter);
    if (toScreen) {
      drewDefaultFboThisFrame = true;
      lastArgs = null;
      lastSphereArgs = null;
      sharpAnchorSlot = null;
      sharpAnchorMeta = null;
      lastBlurActive = true;
      lastBlurPasses = plan.passes;
      lastBlurJitter = outJitter;
      lastBlurTaps = outTaps;
      lastDrewCones = !!opts.drewCones;
      lastDrewLines = opts.drewLines !== false;
      lastDrewSegs = opts.drewSegs !== false;
      lastDrewIdeal = !!opts.drewIdeal;
      lastDrewOverlay = opts.drewOverlay !== false;
      lastDrsScale = opts.drsScale ?? 1.0;
      lastPxPerCss = opts.pxPerCss ?? dpr;
    }
    return { blurred: true, passes: plan.passes, taps: outTaps, jitter: outJitter };
  }

  /** Upload a sharp 2D pattern canvas (Weave, 2222, Prints, Funnels) and run the WebGL2 flow blur. */
  function blurCanvas2D({ sourceCanvas, W, H, dpr, cx, cy, Rpx, scaleE, kind = 'H', chart = 'disc', uhpAngle = 0, zoom = 1, motion = null, patScale = 1.0 }) {
    sharpAnchorSlot = null;
    sharpAnchorMeta = null;
    const G = resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom);
    const useFastBlur = !!flag('blur.fast') && (!motion || !(motion.gate > 0));
    const useChartBlur = kind === 'H' && G.chartId !== 0;
    const blurCapable = useChartBlur
      ? !!flowChartP
      : (useFastBlur ? !!(flowDiscFastP && flowPlaneFastP) : !!(flowBlur && flowBlur.isReady()));
    if (!ready || lost || !blurCapable || !sourceCanvas || !motion || !(motion.open > 0) || !W || !H) {
      lastBlurActive = false;
      lastBlurTaps = 0;
      lastBlurPasses = 0;
      lastDrewCones = false;
      lastDrewLines = false;
      lastDrewSegs = false;
      lastDrewIdeal = false;
      lastDrewOverlay = false;
      lastDrsScale = 1.0;
      return false;
    }
    const scalePx = kind === 'E' ? scaleE : G.chartId === 1 ? G.S : G.Rpx;
    const rawTravel = kind === 'E'
      ? eMaxTravelPx(motion.X, motion.open, W, H, G.cx, G.cy, scalePx)
      : psuMaxTravel(motion.X, motion.open) * scalePx;
    if (rawTravel < 0.35) {
      lastBlurActive = false;
      lastBlurTaps = 0;
      lastBlurPasses = 0;
      lastDrewCones = false;
      lastDrewLines = false;
      lastDrewSegs = false;
      lastDrewIdeal = false;
      lastDrewOverlay = false;
      lastDrsScale = 1.0;
      return false;
    }
    const travel = kind === 'H' && G.chartId === 1
      ? Math.max(rawTravel, uhpMaxTravelPx(G, W, H, motion.X, motion.open))
      : rawTravel;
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
    if (useChartBlur || useFastBlur) {
      if (!uploadChartCanvas(sourceCanvas)) {
        lastBlurActive = false;
        lastBlurTaps = 0;
        lastBlurPasses = 0;
        lastDrewCones = false;
        lastDrewLines = false;
        lastDrewSegs = false;
        lastDrewIdeal = false;
        lastDrewOverlay = false;
        lastDrsScale = 1.0;
        return false;
      }
      info = applyFastBlur({ isEuclid: kind === 'E', G, gW: W, gH: H, scalePx: kind === 'E' ? scaleE : G.Rpx, dstW: wPx, dstH: hPx, motion, travelPx: travel });
    } else {
      if (!flowBlur.uploadCanvas(sourceCanvas)) {
        lastBlurActive = false;
        lastBlurTaps = 0;
        lastBlurPasses = 0;
        lastDrewCones = false;
        lastDrewLines = false;
        lastDrewSegs = false;
        lastDrewIdeal = false;
        lastDrewOverlay = false;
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
    lastDrewLines = false;
    lastDrewSegs = false;
    lastDrewIdeal = false;
    lastDrewOverlay = false;
    lastDrsScale = patScale;
    lastPxPerCss = sourceCanvas.width / Math.max(1, W);
    drewDefaultFboThisFrame = true;
    return true;
  }

  return {
    canvas: glCanvas,
    isReady: () => ready && !lost,
    isActive: () => active,
    getGL: () => (ready && !lost ? gl : null),
    getEmptyVao: () => (ready && !lost ? emptyVao : null),
    prewarmAll(wPx = 0, hPx = 0, dpr = poolDpr) {
      if (!ready || lost) return false;
      if (!programsWarmed) prewarmPrograms();
      if (wPx >= 2 && hPx >= 2) ensureDrsPools(wPx, hPx, dpr);
      return true;
    },
    getBlurTarget(wPx, hPx, drsTier = 0, dpr = poolDpr) {
      if (!ready || lost || !(wPx >= 2 && hPx >= 2)) return null;
      ensureDrsPools(wPx, hPx, dpr);
      const tierIdx = drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : 0;
      return chartSlots[tierIdx] || chartSlots[0] || null;
    },
    renderToFbo,
    applyBlurToFbo,
    blurInfo: () => ({
      blurActive: lastBlurActive,
      blurTaps: lastBlurTaps,
      blurPasses: lastBlurPasses,
      blurJitter: lastBlurActive && lastBlurPasses === 1 && lastBlurJitter,
      drewCones: lastDrewCones,
      drewLines: lastDrewLines,
      drewSegs: lastDrewSegs,
      drewIdeal: lastDrewIdeal,
      drewOverlay: lastDrewOverlay,
      drsScale: lastDrsScale,
      pxPerCss: lastPxPerCss,
    }),
    setVisible(on) {
      const want = !!on;
      if (!want) {
        lastArgs = null;
        lastSphereArgs = null;
        sharpAnchorSlot = null;
        sharpAnchorMeta = null;
        lastBlurActive = false;
        lastBlurTaps = 0;
        lastBlurPasses = 0;
        lastDrewCones = false;
        lastDrewLines = false;
        lastDrewSegs = false;
        lastDrewIdeal = false;
        lastDrewOverlay = false;
        lastDrsScale = 1.0;
      }
      if (active === want) return;
      active = want;
      glCanvas.style.visibility = want ? '' : 'hidden';
    },
    hasSharpAnchor: () => !!(ready && !lost && sharpAnchorSlot && sharpAnchorSlot.sharpTex && sharpAnchorMeta),
    invalidateSharpAnchor() {
      sharpAnchorSlot = null;
      sharpAnchorMeta = null;
    },
    /** Reproject the cached sharp Disc/Klein anchor texture by an exact PSU(1,1) motion (+ optional zoom rect) and optional motion blur. */
    reproject({ W, H, dpr, cx, cy, Rpx, chart = 'disc', uhpAngle = 0, zoom = 1, motion = null, reprojPsu = null }) {
      if (!ready || lost || !sharpAnchorSlot || !sharpAnchorSlot.sharpTex || !sharpAnchorMeta || !reprojPsu || !W || !H) {
        return false;
      }
      const meta = sharpAnchorMeta;
      if (meta.W !== W || meta.H !== H || meta.dpr !== dpr) return false;
      const G = resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom);
      if (G.chartId !== meta.chartId || (G.chartId !== 0 && G.chartId !== 2)) return false;
      if (G.chartId === 0 ? !flowDiscFastP : !flowChartP) return false;
      const wPx = Math.max(2, Math.round(W * dpr));
      const hPx = Math.max(2, Math.round(H * dpr));
      if (glCanvas.width !== wPx || glCanvas.height !== hPx) return false;
      if (!active) {
        glCanvas.style.visibility = '';
        active = true;
      }
      activeChartSlot = sharpAnchorSlot;
      chartSrcFlipped = !!meta.flipped;
      const srcRect = [meta.cx, H - meta.cy, meta.Rpx, 1.0];
      const useBlur = !!(motion && motion.open > 0 && (!motion.gate || motion.gate <= 0));
      const travel = useBlur ? psuMaxTravel(motion.X, motion.open) * G.Rpx : 0;
      if (useBlur && travel >= 0.35) {
        const info = applyFastBlur({
          isEuclid: false, G, gW: W, gH: H, scalePx: G.Rpx, dstW: wPx, dstH: hPx, motion, travelPx: travel, reprojPsu, srcRect,
        });
        if (!info) return false;
        lastBlurActive = true;
        lastBlurPasses = info.passes || (motion.passes === 1 ? 1 : 2);
        lastBlurJitter = !!info.jitter;
        lastBlurTaps = info.taps || (motion.taps || 12);
      } else {
        const runPass = G.chartId === 0 ? runFastDiscBlurPass : runChartBlurPass;
        runPass(sharpAnchorSlot.sharpTex, null, wPx, hPx, {
          G, gW: W, gH: H, motion: null, tau0: 0, tau1: 0, taps: 1,
          srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear: sharpAnchorSlot.sharpSrgb ? 1 : 0, dstLinear: 0,
          reprojPsu, srcRect,
        });
        gl.bindVertexArray(null);
        gl.bindTexture(gl.TEXTURE_2D, null);
        lastBlurActive = false;
        lastBlurPasses = 0;
        lastBlurTaps = 0;
        lastBlurJitter = false;
      }
      lastDrewCones = meta.drewCones;
      lastDrewLines = meta.drewLines;
      lastDrewSegs = meta.drewSegs;
      lastDrewIdeal = meta.drewIdeal;
      lastDrewOverlay = meta.drewOverlay;
      lastDrsScale = meta.drsScale;
      lastPxPerCss = meta.pxPerCss;
      drewDefaultFboThisFrame = true;
      return true;
    },
    render(args) {
      lastSphereArgs = null;
      lastArgs = args;
      return drawFrame(args);
    },
    renderSphere(args) {
      sharpAnchorSlot = null;
      sharpAnchorMeta = null;
      if (!ready || lost || !flag('sphere.gl') || !args || !args.W || !args.H) return false;
      if (!spherePass) spherePass = createSphereCubemapPass(gl, emptyVao);
      if (!spherePass) return false;
      const { W, H, dpr } = args;
      const wPx = Math.max(2, Math.round(W * dpr));
      const hPx = Math.max(2, Math.round(H * dpr));
      if (glCanvas.width !== wPx || glCanvas.height !== hPx) {
        glCanvas.width = wPx;
        glCanvas.height = hPx;
      }
      if (!active) {
        glCanvas.style.visibility = '';
        active = true;
      }
      const lowTier = (knob('chain.blurPasses') || 2) === 1;
      const info = spherePass.render({ ...args, lowTier });
      if (!info) return false;
      lastArgs = null;
      lastSphereArgs = args;
      lastBlurActive = !!info.blurActive;
      lastBlurPasses = info.blurPasses || 0;
      lastBlurTaps = info.blurTaps || 0;
      lastBlurJitter = !!info.blurJitter;
      lastDrewCones = true;
      lastDrewLines = true;
      lastDrewSegs = true;
      lastDrewIdeal = false;
      lastDrewOverlay = true;
      lastDrsScale = 1.0;
      lastPxPerCss = dpr;
      drewDefaultFboThisFrame = true;
      return true;
    },
    prepare2DTargets(w, h, fullW = w, fullH = h, dpr = poolDpr, patSizes = null) {
      if (ready && !lost) {
        if (fullW >= 2 && fullH >= 2) ensureDrsPools(fullW, fullH, dpr);
        if (Array.isArray(patSizes) && patSizes.length) {
          if (flowBlur && flowBlur.prepareUploadSizes) flowBlur.prepareUploadSizes(patSizes);
          else if (flowBlur && flowBlur.prepareTargets && w >= 2 && h >= 2) flowBlur.prepareTargets(w, h);
          let idx = 0;
          for (let i = 0; i < patSizes.length; i++) {
            const pair = patSizes[i];
            if (!pair) continue;
            const sw = Math.round(pair[0]);
            const sh = Math.round(pair[1]);
            if (sw >= 2 && sh >= 2) {
              ensureChartSlot(chartUploadSlots, idx++, sw, sh, true, true);
            }
          }
        } else if (w >= 2 && h >= 2) {
          if (flowBlur && flowBlur.prepareUploadTiers) flowBlur.prepareUploadTiers(w, h, [1.0, 0.78, 0.60]);
          else if (flowBlur && flowBlur.prepareTargets) flowBlur.prepareTargets(w, h);
          const patScales = [1.0, 0.78, 0.60];
          for (let i = 0; i < patScales.length; i++) {
            ensureChartSlot(chartUploadSlots, i, Math.round(w * patScales[i]), Math.round(h * patScales[i]), true, true);
          }
        }
      }
    },
    blurCanvas2D,
    kickPixelProbe,
    pollPixelProbe,
    hasPixelProbePending: () => Boolean(probePending[0] || probePending[1]),
    redraw() {
      if (!active) return;
      if (lastSphereArgs && spherePass) {
        if (spherePass.render({ ...lastSphereArgs, motion: null, lowTier: (knob('chain.blurPasses') || 2) === 1 })) {
          drewDefaultFboThisFrame = true;
        }
        return;
      }
      if (lastArgs) drawFrame({ ...lastArgs, motion: null, lod: 0, drsTier: 0 });
    },
  };
}
