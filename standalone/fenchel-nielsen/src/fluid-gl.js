// fluid-gl.js — WebGL2 symmetric Navier–Stokes fluid simulator & chart-aware renderer
// for hyperbolic orbifolds (Dirichlet fold LUTs + wall UBO) and flat 2222 (p2 torus),
// supporting Poincaré disc, upper half-plane, and Klein disc charts.

import { chartGeom } from './chart.js';

export const MAX_FLUID_WALLS = 48;
export const MAX_SPLAT_COPIES = 12;

const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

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
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform int uRes;
uniform int uIsVel;
out vec4 o;
` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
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
    detSign *= uWallW[best].w;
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
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform vec2 uNewDomCenter;
uniform vec2 uNewDomHalf;
uniform vec2 uOldDomCenter;
uniform vec2 uOldDomHalf;
uniform int uRes;
uniform int uIsVel;
uniform mat3 uRemapM;
out vec4 o;
` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 zNew = uvToZ(uv, uNewDomCenter, uNewDomHalf);
  float r2 = dot(zNew, zNew);
  if (r2 >= 0.996) {
    zNew *= inversesqrt(r2) * sqrt(0.996);
  }
  vec3 qNew = fromDisc(zNew);
  vec3 q = uRemapM * qNew;
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  mat3 Mfold = uRemapM;
  float detSign = determinant(uRemapM) < 0.0 ? -1.0 : 1.0;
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
    detSign *= uWallW[best].w;
  }
  vec2 zOld = toDisc(q);
  vec2 uvOld = zToUv(zOld, uOldDomCenter, uOldDomHalf);
  if (uIsVel == 0) {
    o = texture(uSrc, uvOld);
    return;
  }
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
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec2 uE1;
uniform vec2 uE2;
uniform vec3 uSplatQ[12];
uniform vec2 uSplatV[12];
uniform int uSplatCount;
uniform float uSplatRadius;
uniform vec2 uSplatUV;
uniform vec2 uSplatVelE;
out vec4 o;
` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 vel = texture(uTarget, uv).xy;
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  float texSize = uMode == 1
    ? max(length(uE1), length(uE2)) / float(uRes)
    : (2.0 * avgH / float(uRes)) * lamH(uv, uDomCenter, uDomHalf);
  float rEff = max(uSplatRadius, 1.15 * texSize);
  float r2Inv = 1.0 / max(1e-6, rEff * rEff);
  if (uMode == 1) {
    vec2 duv1 = uv - uSplatUV;
    duv1 -= floor(duv1 + 0.5);
    vec2 d1 = duv1.x * uE1 + duv1.y * uE2;
    float w1 = exp(-dot(d1, d1) * r2Inv);
    vec2 duv2 = uv - (1.0 - uSplatUV);
    duv2 -= floor(duv2 + 0.5);
    vec2 d2 = duv2.x * uE1 + duv2.y * uE2;
    float w2 = exp(-dot(d2, d2) * r2Inv);
    vel += (w1 - w2) * uSplatVelE;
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
uniform vec2 uSplatUV;
out vec4 o;
` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 col = texture(uTarget, uv).rgb;
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  float texSize = uMode == 1
    ? max(length(uE1), length(uE2)) / float(uRes)
    : (2.0 * avgH / float(uRes)) * lamH(uv, uDomCenter, uDomHalf);
  float rEff = max(uSplatRadius, 0.85 * texSize);
  float r2Inv = 1.0 / max(1e-6, rEff * rEff);
  float wSum = 0.0;
  if (uMode == 1) {
    vec2 duv1 = uv - uSplatUV;
    duv1 -= floor(duv1 + 0.5);
    vec2 d1 = duv1.x * uE1 + duv1.y * uE2;
    float w1 = exp(-dot(d1, d1) * r2Inv);
    vec2 duv2 = uv - (1.0 - uSplatUV);
    duv2 -= floor(duv2 + 0.5);
    vec2 d2 = duv2.x * uE1 + duv2.y * uE2;
    float w2 = exp(-dot(d2, d2) * r2Inv);
    wSum = min(1.2, w1 + w2);
  } else {
    vec2 z = uvToZ(uv, uDomCenter, uDomHalf);
    if (dot(z, z) < 0.996) {
      vec3 q = fromDisc(z);
      for (int i = 0; i < 12; i++) {
        if (i >= uSplatCount) break;
        vec3 qk = uSplatQ[i];
        float ch = q.z * qk.z - q.x * qk.x - q.y * qk.y;
        wSum += exp(-2.0 * max(0.0, ch - 1.0) * r2Inv);
      }
      wSum = min(1.2, wSum);
    }
  }
  vec3 nextCol = col + wSum * uSplatColor;
  float mx = max(nextCol.r, max(nextCol.g, nextCol.b));
  if (mx > 2.8) nextCol *= 2.8 / mx;
  o = vec4(nextCol, 1.0);
}`;

const SYNC_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uFoldSim;
uniform int uMode;
uniform int uRes;
out vec4 o;
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  if (uMode == 1) {
    ivec2 opp = ivec2(uRes - 1 - ij.x, uRes - 1 - ij.y);
    vec2 u0 = texelFetch(uVelocity, ij, 0).xy;
    vec2 u1 = texelFetch(uVelocity, opp, 0).xy;
    o = vec4(0.5 * (u0 - u1), 0.0, 1.0);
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
out vec4 o;
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  if (uMode == 1) {
    ivec2 opp = ivec2(uRes - 1 - ij.x, uRes - 1 - ij.y);
    vec3 d0 = texelFetch(uDye, ij, 0).rgb;
    vec3 d1 = texelFetch(uDye, opp, 0).rgb;
    o = vec4(0.5 * (d0 + d1), 1.0);
    return;
  }
  vec4 f = texelFetch(uFoldDye, ij, 0);
  if (f.z > 0.5) {
    o = texelFetch(uDye, ij, 0);
    return;
  }
  o = vec4(texture(uDye, f.xy).rgb, 1.0);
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
` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  vec2 vL = texture(uVelocity, uv - vec2(h, 0.0)).xy;
  vec2 vR = texture(uVelocity, uv + vec2(h, 0.0)).xy;
  vec2 vB = texture(uVelocity, uv - vec2(0.0, h)).xy;
  vec2 vT = texture(uVelocity, uv + vec2(0.0, h)).xy;
  float curl;
  if (uMode == 1) {
    vec2 dvdu = 0.5 * (vR - vL);
    vec2 dvdv = 0.5 * (vT - vB);
    float dvy_dx = uInv.x * dvdu.y + uInv.z * dvdv.y;
    float dvx_dy = uInv.y * dvdu.x + uInv.w * dvdv.x;
    curl = dvy_dx - dvx_dy;
  } else {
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
uniform int uMode;
uniform int uRes;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform float uCurlStrength;
uniform float uDt;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  float cL = abs(texture(uCurl, uv - vec2(h, 0.0)).x);
  float cR = abs(texture(uCurl, uv + vec2(h, 0.0)).x);
  float cB = abs(texture(uCurl, uv - vec2(0.0, h)).x);
  float cT = abs(texture(uCurl, uv + vec2(0.0, h)).x);
  float cC = texture(uCurl, uv).x;
  vec2 grad = 0.5 * vec2(cR - cL, cT - cB);
  if (uMode == 1) {
    grad = vec2(uInv.x * grad.x + uInv.z * grad.y, uInv.y * grad.x + uInv.w * grad.y);
  } else {
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    grad *= vec2(avgH / max(1e-4, uDomHalf.x), avgH / max(1e-4, uDomHalf.y));
  }
  vec2 force = vec2(grad.y, -grad.x);
  float len = length(force);
  force = len > 1e-6 ? force / len : vec2(0.0);
  force *= uCurlStrength * cC * uDt;
  vec2 vel = texture(uVelocity, uv).xy + force;
  float sp = length(vel);
  if (sp > 28.0) vel *= 28.0 / sp;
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
` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  vec2 vL = texture(uVelocity, uv - vec2(h, 0.0)).xy;
  vec2 vR = texture(uVelocity, uv + vec2(h, 0.0)).xy;
  vec2 vB = texture(uVelocity, uv - vec2(0.0, h)).xy;
  vec2 vT = texture(uVelocity, uv + vec2(0.0, h)).xy;
  float div;
  if (uMode == 1) {
    float uL = uInv.x * vL.x + uInv.y * vL.y;
    float uR = uInv.x * vR.x + uInv.y * vR.y;
    float vBv = uInv.z * vB.x + uInv.w * vB.y;
    float vTv = uInv.z * vT.x + uInv.w * vT.y;
    div = 0.5 * ((uR - uL) + (vTv - vBv));
  } else {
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
uniform vec2 uDomHalf;
uniform vec3 uGinv;
out vec4 o;
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  if (uMode == 1) {
    float pL = texture(uPressure, uv - vec2(h, 0.0)).x;
    float pR = texture(uPressure, uv + vec2(h, 0.0)).x;
    float pB = texture(uPressure, uv - vec2(0.0, h)).x;
    float pT = texture(uPressure, uv + vec2(0.0, h)).x;
    float pTR = texture(uPressure, uv + vec2(h, h)).x;
    float pTL = texture(uPressure, uv + vec2(-h, h)).x;
    float pBR = texture(uPressure, uv + vec2(h, -h)).x;
    float pBL = texture(uPressure, uv + vec2(-h, -h)).x;
    float div = texelFetch(uDivergence, ij, 0).x;
    float denom = max(1e-6, 2.0 * (uGinv.x + uGinv.z));
    float p = (uGinv.x * (pR + pL) + uGinv.z * (pT + pB) + 0.5 * uGinv.y * (pTR - pTL - pBR + pBL) - div) / denom;
    o = vec4(p, 0.0, 0.0, 1.0);
    return;
  }
  vec4 f = texelFetch(uFoldSim, ij, 0);
  if (dot(f.zw, f.zw) >= 0.25) {
    o = vec4(texture(uPressure, vec2(abs(f.x), f.y)).x, 0.0, 0.0, 1.0);
    return;
  }
  if (f.x < -1.5) {
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float pL = texture(uPressure, uv - vec2(h, 0.0)).x;
  float pR = texture(uPressure, uv + vec2(h, 0.0)).x;
  float pB = texture(uPressure, uv - vec2(0.0, h)).x;
  float pT = texture(uPressure, uv + vec2(0.0, h)).x;
  float div = texelFetch(uDivergence, ij, 0).x;
  float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
  float sx = avgH / max(1e-4, uDomHalf.x);
  float sy = avgH / max(1e-4, uDomHalf.y);
  float sx2 = sx * sx;
  float sy2 = sy * sy;
  float p = (sx2 * (pL + pR) + sy2 * (pB + pT) - div) / max(1e-6, 2.0 * (sx2 + sy2));
  o = vec4(p, 0.0, 0.0, 1.0);
}`;

const GRAD_SUB_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
out vec4 o;
` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  float h = 1.0 / float(uRes);
  float pL = texture(uPressure, uv - vec2(h, 0.0)).x;
  float pR = texture(uPressure, uv + vec2(h, 0.0)).x;
  float pB = texture(uPressure, uv - vec2(0.0, h)).x;
  float pT = texture(uPressure, uv + vec2(0.0, h)).x;
  vec2 vel = texture(uVelocity, uv).xy;
  vec2 grad = 0.5 * vec2(pR - pL, pT - pB);
  if (uMode == 1) {
    vel -= vec2(uInv.x * grad.x + uInv.z * grad.y, uInv.y * grad.x + uInv.w * grad.y);
  } else {
    float avgH = 0.5 * (uDomHalf.x + uDomHalf.y);
    vec2 scaledGrad = vec2(grad.x * (avgH / max(1e-4, uDomHalf.x)), grad.y * (avgH / max(1e-4, uDomHalf.y)));
    vel -= scaledGrad / lamH(uv, uDomCenter, uDomHalf);
  }
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec2(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 0.0, 1.0);
}`;

const ADVECT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform float uDt;
uniform float uDissip;
out vec4 o;
` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 vel = texture(uVelocity, uv).xy;
  vec2 uvPrev;
  if (uMode == 1) {
    vec2 vUv = vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y);
    uvPrev = uv - uDt * vUv;
  } else {
    float lC = lamH(uv, uDomCenter, uDomHalf);
    uvPrev = clamp(uv - (uDt / (2.0 * uDomHalf * lC)) * vel, 0.001, 0.999);
  }
  vec2 outV = uDissip * texture(uVelocity, uvPrev).xy;
  float sp = length(outV);
  if (!(sp >= 0.0)) outV = vec2(0.0);
  else if (sp > 28.0) outV *= 28.0 / sp;
  o = vec4(outV, 0.0, 1.0);
}`;

const ADVECT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform float uDt;
uniform float uDissip;
out vec4 o;
` + HYP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 vel = texture(uVelocity, uv).xy;
  vec2 uvPrev;
  if (uMode == 1) {
    vec2 vUv = vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y);
    uvPrev = uv - uDt * vUv;
  } else {
    float lC = lamH(uv, uDomCenter, uDomHalf);
    uvPrev = clamp(uv - (uDt / (2.0 * uDomHalf * lC)) * vel, 0.001, 0.999);
  }
  vec3 outC = uDissip * texture(uDye, uvPrev).rgb;
  o = vec4(outC, 1.0);
}`;

const MACCORMACK_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uDyeHat;
uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
uniform vec4 uInv;
uniform float uDt;
uniform float uDissip;
out vec4 o;
` + HYP_GLSL + `
ivec2 sampleIdx(ivec2 c, int mode, int res) {
  if (mode == 1) {
    return c - res * ivec2(floor(vec2(c) / float(res)));
  }
  return clamp(c, ivec2(0), ivec2(res - 1));
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 vel = texture(uVelocity, uv).xy;
  vec2 stepUv;
  if (uMode == 1) {
    stepUv = uDt * vec2(uInv.x * vel.x + uInv.y * vel.y, uInv.z * vel.x + uInv.w * vel.y);
  } else {
    float lC = lamH(uv, uDomCenter, uDomHalf);
    stepUv = (uDt / (2.0 * uDomHalf * lC)) * vel;
  }
  vec2 uvBack = uMode == 1 ? (uv - stepUv) : clamp(uv - stepUv, 0.001, 0.999);
  vec2 uvFwd = uMode == 1 ? (uv + stepUv) : clamp(uv + stepUv, 0.001, 0.999);

  vec3 phi0 = texelFetch(uDye, ij, 0).rgb;
  vec3 phiHat = texelFetch(uDyeHat, ij, 0).rgb;
  vec3 phiRev = texture(uDyeHat, uvFwd).rgb;
  vec3 phiCorr = phiHat + 0.5 * (phi0 - phiRev);

  vec2 tc = uvBack * float(uRes) - 0.5;
  ivec2 b0 = ivec2(floor(tc));
  vec3 s00 = texelFetch(uDye, sampleIdx(b0, uMode, uRes), 0).rgb;
  vec3 s10 = texelFetch(uDye, sampleIdx(b0 + ivec2(1, 0), uMode, uRes), 0).rgb;
  vec3 s01 = texelFetch(uDye, sampleIdx(b0 + ivec2(0, 1), uMode, uRes), 0).rgb;
  vec3 s11 = texelFetch(uDye, sampleIdx(b0 + ivec2(1, 1), uMode, uRes), 0).rgb;
  vec3 cMin = min(min(s00, s10), min(s01, s11));
  vec3 cMax = max(max(s00, s10), max(s01, s11));

  vec3 outC = uDissip * clamp(phiCorr, cMin, cMax);
  o = vec4(max(vec3(0.0), outC), 1.0);
}`;

const DISPLAY_FS = `#version 300 es
precision highp float;
precision highp int;
` + WALL_UBO_GLSL + `
uniform sampler2D uDye;
uniform int uMode;
uniform int uChart;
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
out vec4 o;
` + HYP_GLSL + `
vec3 sampleDyeCrisp(sampler2D tex, vec2 uv, float res, int isRepeat) {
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
  if (isRepeat == 0) {
    float eps = 0.5 / res;
    tc0 = clamp(tc0, vec2(eps), vec2(1.0 - eps));
    tc3 = clamp(tc3, vec2(eps), vec2(1.0 - eps));
    tc12 = clamp(tc12, vec2(eps), vec2(1.0 - eps));
  }
  float s0 = w0.x * w12.y;
  float s1 = w12.x * w0.y;
  float s2 = w12.x * w12.y;
  float s3 = w12.x * w3.y;
  float s4 = w3.x * w12.y;
  vec3 acc = s0 * texture(tex, vec2(tc0.x, tc12.y)).rgb
           + s1 * texture(tex, vec2(tc12.x, tc0.y)).rgb
           + s2 * texture(tex, vec2(tc12.x, tc12.y)).rgb
           + s3 * texture(tex, vec2(tc12.x, tc3.y)).rgb
           + s4 * texture(tex, vec2(tc3.x, tc12.y)).rgb;
  return max(vec3(0.0), acc / max(1e-5, s0 + s1 + s2 + s3 + s4));
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec3 ground = uDark > 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973);
  float rimCov = 1.0;
  float rimSoft = 1.0;
  vec3 dye = vec3(0.0);

  if (uMode == 1) {
    vec2 wp = vec2((pos.x - uCenter.x) / uScaleE, -(pos.y - uCenter.y) / uScaleE);
    vec2 xm = vec2(uVi0.x * wp.x + uVi0.y * wp.y + uVi0.z, uVi1.x * wp.x + uVi1.y * wp.y + uVi1.z);
    vec2 uvLat = vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y);
    dye = sampleDyeCrisp(uDye, uvLat, float(uDyeRes), 1);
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

    vec3 q = uPicToDom * qPic;
    q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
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
    }
    vec2 zDom = toDisc(q);
    vec2 uvDom = zToUv(zDom, uDomCenter, uDomHalf);
    dye = sampleDyeCrisp(uDye, uvDom, float(uDyeRes), 0);
  }

  float lum = dot(dye, vec3(0.299, 0.587, 0.114));
  float dx = dFdx(lum);
  float dy = dFdy(lum);
  vec3 nrm = normalize(vec3(-dx * 18.0, dy * 18.0, 1.0));
  float spec = pow(max(0.0, dot(nrm, normalize(vec3(0.45, 0.65, 0.85)))), 18.0);
  if (uMode == 0) {
    float distRimSpec = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
    spec *= smoothstep(1.0, 3.0, -distRimSpec * uDpr);
  }

  vec3 col;
  if (uDark > 0.5) {
    vec3 glow = dye * 1.15;
    vec3 mapped = (glow * (2.51 * glow + 0.03)) / (glow * (2.43 * glow + 0.59) + 0.14);
    col = clamp(ground + mapped * (1.0 - ground) + vec3(0.18, 0.22, 0.24) * spec * smoothstep(0.05, 0.4, lum), 0.0, 1.0);
  } else {
    float density = max(dye.r, max(dye.g, dye.b));
    vec3 normHue = density > 1e-4 ? dye / density : vec3(0.0);
    vec3 jewel = pow(clamp(normHue, 0.0, 1.0), vec3(1.28)) * 0.82;
    float inkAmt = 1.0 - exp(-density * 1.6);
    col = mix(ground, jewel, inkAmt);
    col += vec3(0.14) * spec * smoothstep(0.04, 0.35, density);
    col = clamp(col, 0.0, 1.0);
  }

  col = mix(ground, col, rimSoft);
  o = vec4(col * rimCov, rimCov);
}`;

export const FLUID_SHADERS = Object.freeze({
  QUAD_VS,
  BAKE_FOLD_LUT_FS,
  REMAP_FS,
  SPLAT_VEL_FS,
  SPLAT_DYE_FS,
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
  DISPLAY_FS,
  uboName: 'WallBlock',
  maxWalls: MAX_FLUID_WALLS,
  maxSplatCopies: MAX_SPLAT_COPIES,
});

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
    const pts = [[0.22, 0.28], [0.76, 0.22], [0.35, 0.65], [0.68, 0.74]];
    const vels = [[2.8, 3.6], [-3.4, 2.5], [3.2, -2.9], [-2.7, -3.5]];
    return pts.map((uv, i) => ({ kind: 'E', uv, v: vels[i], color: palette[i], radius: r }));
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

export function createFluidGL(overlayCanvas) {
  const { isPhone, isTouch } = detectDevice();
  const isMobile = isTouch;
  const SIM_RES = isPhone ? 128 : 160;
  const DYE_RES = isPhone ? 256 : 512;
  const PRESSURE_ITERS = isPhone ? 10 : 14;
  const MAX_FOLD_STEPS = isPhone ? 28 : 40;

  let currentDomain = null;
  let pendingDomain = null;
  let simTime = 0;
  let awakeUntilSim = 0;
  let energy = 0;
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

  const makeStats = (extra = {}) => {
    const box = currentDomain && currentDomain.kind === 'H' ? domainBox(currentDomain) : null;
    return {
      ready: false,
      active: false,
      lost: false,
      awake: false,
      mode: currentDomain ? currentDomain.kind : null,
      simRes: SIM_RES,
      dyeRes: DYE_RES,
      pressureIters: PRESSURE_ITERS,
      maxFoldSteps: MAX_FOLD_STEPS,
      domCenter: box ? [box.cx, box.cy] : null,
      domHalf: box ? [box.hx, box.hy] : null,
      drsScale,
      isPhone,
      isMobile,
      emaFrameMs,
      stepCount,
      queueLen: splatQueue.length,
      format: 'none',
      ...extra,
    };
  };

  if (typeof document === 'undefined' || !overlayCanvas) {
    return {
      canvas: null,
      isReady: () => false,
      isActive: () => false,
      setVisible: () => {},
      setDomain: (domain) => { currentDomain = domain || null; },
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
  let lastCanvasW = 0;
  let lastCanvasH = 0;
  let curVpW = 0;
  let curVpH = 0;
  let lastStepPerfNow = 0;
  let slowStreak = 0;
  let fastStreak = 0;
  let currentWrap = 0;

  let emptyVao = null;
  let wallUbo = null;
  const wallBuf = new Float32Array(MAX_FLUID_WALLS * 4 * 4);
  const splatQBuf = new Float32Array(MAX_SPLAT_COPIES * 3);
  const splatVBuf = new Float32Array(MAX_SPLAT_COPIES * 2);
  const mat3Scratch = new Float32Array(9);

  let bakeFoldP, remapP, splatVelP, splatDyeP, syncVelP, syncDyeP;
  let curlP, vorticityP, divP, clearP, pressureP, gradSubP, advectVelP, advectDyeP, macCormackDyeP, displayP;
  let velFbo, dyeFbo, dyeTmpFbo, pressureFbo, divFbo, curlFbo, foldSimFbo, foldDyeFbo;

  function compileProgram(vsSrc, fsSrc, usesWallUbo = false) {
    const prog = gl.createProgram();
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(vs, vsSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(vs) || 'vs compile error';
      gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteProgram(prog);
      throw new Error(msg);
    }
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(fs) || 'fs compile error';
      gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteProgram(prog);
      throw new Error(msg);
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const msg = gl.getProgramInfoLog(prog) || 'link error';
      gl.deleteProgram(prog);
      throw new Error(msg);
    }
    if (usesWallUbo) {
      const idx = gl.getUniformBlockIndex(prog, 'WallBlock');
      if (idx !== gl.INVALID_INDEX && idx !== undefined) {
        gl.uniformBlockBinding(prog, idx, 0);
      }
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

  function setSimWrap(wrapMode) {
    if (!gl || !ready || currentWrap === wrapMode) return;
    currentWrap = wrapMode;
    const list = [velFbo.read, velFbo.write, dyeFbo.read, dyeFbo.write, dyeTmpFbo, pressureFbo.read, pressureFbo.write, divFbo, curlFbo];
    for (let i = 0; i < list.length; i++) {
      gl.bindTexture(gl.TEXTURE_2D, list[i].tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapMode);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapMode);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function clearAllFbos() {
    if (!gl || !ready) return;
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

    simFormatName = rgba16f ? (rg16f && r16f ? 'R16F/RG16F/RGBA16F' : 'RGBA16F') : 'RGBA8';

    bakeFoldP = compileProgram(QUAD_VS, BAKE_FOLD_LUT_FS, true);
    remapP = compileProgram(QUAD_VS, REMAP_FS, true);
    splatVelP = compileProgram(QUAD_VS, SPLAT_VEL_FS);
    splatDyeP = compileProgram(QUAD_VS, SPLAT_DYE_FS);
    syncVelP = compileProgram(QUAD_VS, SYNC_VEL_FS);
    syncDyeP = compileProgram(QUAD_VS, SYNC_DYE_FS);
    curlP = compileProgram(QUAD_VS, CURL_FS);
    vorticityP = compileProgram(QUAD_VS, VORTICITY_FS);
    divP = compileProgram(QUAD_VS, DIVERGENCE_FS);
    clearP = compileProgram(QUAD_VS, CLEAR_PRESSURE_FS);
    pressureP = compileProgram(QUAD_VS, PRESSURE_FS);
    gradSubP = compileProgram(QUAD_VS, GRAD_SUB_FS);
    advectVelP = compileProgram(QUAD_VS, ADVECT_VEL_FS);
    advectDyeP = compileProgram(QUAD_VS, ADVECT_DYE_FS);
    macCormackDyeP = compileProgram(QUAD_VS, MACCORMACK_DYE_FS);
    displayP = compileProgram(QUAD_VS, DISPLAY_FS, true);

    emptyVao = gl.createVertexArray();
    wallUbo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
    gl.bufferData(gl.UNIFORM_BUFFER, wallBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);

    velFbo = createDoubleFbo(SIM_RES, SIM_RES, velFmt.internal, velFmt.format, velFmt.type, velFmt.filter);
    dyeFbo = createDoubleFbo(DYE_RES, DYE_RES, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
    dyeTmpFbo = createFbo(DYE_RES, DYE_RES, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
    pressureFbo = createDoubleFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, scalarFmt.filter);
    divFbo = createFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, gl.NEAREST);
    curlFbo = createFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, gl.NEAREST);
    foldSimFbo = createFbo(SIM_RES, SIM_RES, lutFmt.internal, lutFmt.format, lutFmt.type, gl.NEAREST);
    foldDyeFbo = createFbo(DYE_RES, DYE_RES, lutFmt.internal, lutFmt.format, lutFmt.type, gl.NEAREST);

    currentWrap = gl.CLAMP_TO_EDGE;
    curVpW = 0;
    curVpH = 0;
    ready = true;
    return true;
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
    active = false;
    glCanvas.style.visibility = 'hidden';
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
  }

  function uploadWalls(walls) {
    const count = Math.min(MAX_FLUID_WALLS, walls ? walls.length : 0);
    wallBuf.fill(0);
    const stride0 = 0;
    const stride1 = MAX_FLUID_WALLS * 4;
    const stride2 = MAX_FLUID_WALLS * 8;
    const stride3 = MAX_FLUID_WALLS * 12;
    for (let i = 0; i < count; i++) {
      const wall = walls[i];
      const o = i * 4;
      const w = wall.w;
      const gInv = wall.gInv;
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
    gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallBuf);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    return count;
  }

  function bakeFoldLuts(domain) {
    const wallCount = Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0);
    const { cx, cy, hx, hy } = domainBox(domain);
    gl.useProgram(bakeFoldP.prog);
    gl.uniform1i(bakeFoldP.u.uWallCount, wallCount);
    gl.uniform1i(bakeFoldP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
    gl.uniform2f(bakeFoldP.u.uDomCenter, cx, cy);
    gl.uniform2f(bakeFoldP.u.uDomHalf, hx, hy);

    gl.uniform1i(bakeFoldP.u.uRes, SIM_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 1);
    blit(foldSimFbo.fbo, SIM_RES, SIM_RES);

    gl.uniform1i(bakeFoldP.u.uRes, DYE_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 0);
    blit(foldDyeFbo.fbo, DYE_RES, DYE_RES);
  }

  function runRemap(oldDomain, newDomain, remapM) {
    const oldWallCount = Math.min(MAX_FLUID_WALLS, oldDomain.walls ? oldDomain.walls.length : 0);
    const oldBox = domainBox(oldDomain);
    const newBox = domainBox(newDomain);
    const M = remapM || [1, 0, 0, 0, 1, 0, 0, 0, 1];
    gl.useProgram(remapP.prog);
    gl.uniform1i(remapP.u.uWallCount, oldWallCount);
    gl.uniform1i(remapP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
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

  function runSyncVel() {
    const mode = currentDomain.kind === 'E' ? 1 : 0;
    gl.useProgram(syncVelP.prog);
    gl.uniform1i(syncVelP.u.uVelocity, velFbo.read.attach(0));
    gl.uniform1i(syncVelP.u.uFoldSim, foldSimFbo.attach(1));
    gl.uniform1i(syncVelP.u.uMode, mode);
    gl.uniform1i(syncVelP.u.uRes, SIM_RES);
    blit(velFbo.write.fbo, SIM_RES, SIM_RES);
    velFbo.swap();
  }

  function runSyncDye() {
    const mode = currentDomain.kind === 'E' ? 1 : 0;
    gl.useProgram(syncDyeP.prog);
    gl.uniform1i(syncDyeP.u.uDye, dyeFbo.read.attach(0));
    gl.uniform1i(syncDyeP.u.uFoldDye, foldDyeFbo.attach(1));
    gl.uniform1i(syncDyeP.u.uMode, mode);
    gl.uniform1i(syncDyeP.u.uRes, DYE_RES);
    blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
    dyeFbo.swap();
  }

  function setDomainModeUniforms(u) {
    const isE = currentDomain.kind === 'E';
    const box = domainBox(currentDomain);
    if (u.uMode !== undefined && u.uMode !== null) gl.uniform1i(u.uMode, isE ? 1 : 0);
    if (u.uDomCenter !== undefined && u.uDomCenter !== null) gl.uniform2f(u.uDomCenter, box.cx, box.cy);
    if (u.uDomHalf !== undefined && u.uDomHalf !== null) gl.uniform2f(u.uDomHalf, box.hx, box.hy);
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
    }
  }

  function applySplatPacket(pkt) {
    if (!pkt || !currentDomain) return;
    const isE = pkt.kind === 'E';
    if ((isE && currentDomain.kind !== 'E') || (!isE && currentDomain.kind !== 'H')) return;
    const radius = pkt.radius || currentDomain.splatRadius || 0.14;
    const color = pkt.color || [0.3, 0.85, 0.8];

    if (isE) {
      const uv = pkt.uv || [0.5, 0.5];
      const v = pkt.v || [0, 0];

      gl.useProgram(splatVelP.prog);
      gl.uniform1i(splatVelP.u.uTarget, velFbo.read.attach(0));
      gl.uniform1i(splatVelP.u.uRes, SIM_RES);
      setDomainModeUniforms(splatVelP.u);
      gl.uniform1f(splatVelP.u.uSplatRadius, radius);
      gl.uniform2f(splatVelP.u.uSplatUV, uv[0], uv[1]);
      gl.uniform2f(splatVelP.u.uSplatVelE, v[0], v[1]);
      blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();

      gl.useProgram(splatDyeP.prog);
      gl.uniform1i(splatDyeP.u.uTarget, dyeFbo.read.attach(0));
      gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
      setDomainModeUniforms(splatDyeP.u);
      gl.uniform1f(splatDyeP.u.uSplatRadius, radius);
      gl.uniform2f(splatDyeP.u.uSplatUV, uv[0], uv[1]);
      gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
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

    gl.useProgram(splatDyeP.prog);
    gl.uniform1i(splatDyeP.u.uTarget, dyeFbo.read.attach(0));
    gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
    setDomainModeUniforms(splatDyeP.u);
    gl.uniform3fv(splatDyeP.u.uSplatQ, splatQBuf);
    gl.uniform1i(splatDyeP.u.uSplatCount, count);
    gl.uniform1f(splatDyeP.u.uSplatRadius, radius);
    gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
    blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
    dyeFbo.swap();
  }

  function wake(durationSec = 18) {
    energy = 1.0;
    awakeUntilSim = Math.max(awakeUntilSim, simTime + durationSec);
  }

  function updateDrs() {
    if (typeof performance === 'undefined') return;
    const now = performance.now();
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

  const api = {
    canvas: glCanvas,
    isReady: () => ready && !lost,
    isActive: () => active && ready && !lost,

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

    setDomain(domain, { preserve = false, remapM = null } = {}) {
      if (!domain) return;
      if (!ready || lost) {
        pendingDomain = { domain, opts: { preserve, remapM } };
        currentDomain = domain;
        return;
      }
      const oldDomain = currentDomain;
      const canPreserveH = !!(preserve && oldDomain && oldDomain.kind === 'H' && domain.kind === 'H');
      const canPreserveE = !!(preserve && oldDomain && oldDomain.kind === 'E' && domain.kind === 'E');
      setPassState();

      if (domain.kind === 'H') {
        if (canPreserveH) {
          runRemap(oldDomain, domain, remapM);
        }
        currentDomain = domain;
        setSimWrap(gl.CLAMP_TO_EDGE);
        uploadWalls(domain.walls);
        bakeFoldLuts(domain);
        if (canPreserveH) {
          runSyncVel();
          runSyncDye();
        } else {
          splatQueue.length = 0;
          clearAllFbos();
          api.burst();
        }
      } else {
        currentDomain = domain;
        setSimWrap(gl.REPEAT);
        if (canPreserveE) {
          runSyncVel();
          runSyncDye();
        } else {
          splatQueue.length = 0;
          clearAllFbos();
          api.burst();
        }
      }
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
      clearAllFbos();
    },

    step(dtSec = 1 / 60) {
      if (!ready || lost || !active || !currentDomain) return false;
      updateDrs();
      const dt = Math.max(1 / 240, Math.min(1 / 20, Number.isFinite(dtSec) ? dtSec : 1 / 60));
      simTime += dt;
      setPassState();

      if (splatQueue.length > 0) {
        for (let i = 0; i < splatQueue.length; i++) {
          applySplatPacket(splatQueue[i]);
        }
        splatQueue.length = 0;
        runSyncVel();
        runSyncDye();
        wake(18);
      }

      const mode = currentDomain.kind === 'E' ? 1 : 0;

      gl.useProgram(curlP.prog);
      gl.uniform1i(curlP.u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(curlP.u.uRes, SIM_RES);
      setDomainModeUniforms(curlP.u);
      blit(curlFbo.fbo, SIM_RES, SIM_RES);

      gl.useProgram(vorticityP.prog);
      gl.uniform1i(vorticityP.u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(vorticityP.u.uCurl, curlFbo.attach(1));
      gl.uniform1i(vorticityP.u.uRes, SIM_RES);
      setDomainModeUniforms(vorticityP.u);
      gl.uniform1f(vorticityP.u.uCurlStrength, 28.0);
      gl.uniform1f(vorticityP.u.uDt, dt);
      blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();

      runSyncVel();

      gl.useProgram(divP.prog);
      gl.uniform1i(divP.u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(divP.u.uRes, SIM_RES);
      setDomainModeUniforms(divP.u);
      blit(divFbo.fbo, SIM_RES, SIM_RES);

      gl.useProgram(clearP.prog);
      gl.uniform1i(clearP.u.uPressure, pressureFbo.read.attach(0));
      gl.uniform1i(clearP.u.uRes, SIM_RES);
      gl.uniform1f(clearP.u.uValue, 0.8);
      blit(pressureFbo.write.fbo, SIM_RES, SIM_RES);
      pressureFbo.swap();

      gl.useProgram(pressureP.prog);
      gl.uniform1i(pressureP.u.uDivergence, divFbo.attach(1));
      gl.uniform1i(pressureP.u.uFoldSim, foldSimFbo.attach(2));
      gl.uniform1i(pressureP.u.uRes, SIM_RES);
      setDomainModeUniforms(pressureP.u);
      for (let i = 0; i < PRESSURE_ITERS; i++) {
        gl.uniform1i(pressureP.u.uPressure, pressureFbo.read.attach(0));
        blit(pressureFbo.write.fbo, SIM_RES, SIM_RES);
        pressureFbo.swap();
      }

      gl.useProgram(gradSubP.prog);
      gl.uniform1i(gradSubP.u.uPressure, pressureFbo.read.attach(0));
      gl.uniform1i(gradSubP.u.uVelocity, velFbo.read.attach(1));
      gl.uniform1i(gradSubP.u.uRes, SIM_RES);
      setDomainModeUniforms(gradSubP.u);
      blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();

      runSyncVel();

      const velDissip = Math.pow(0.985, dt * 60.0);
      gl.useProgram(advectVelP.prog);
      gl.uniform1i(advectVelP.u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(advectVelP.u.uRes, SIM_RES);
      setDomainModeUniforms(advectVelP.u);
      gl.uniform1f(advectVelP.u.uDt, dt);
      gl.uniform1f(advectVelP.u.uDissip, velDissip);
      blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();

      runSyncVel();

      const dyeDissip = Math.pow(0.9975, dt * 60.0);
      gl.useProgram(advectDyeP.prog);
      gl.uniform1i(advectDyeP.u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(advectDyeP.u.uDye, dyeFbo.read.attach(1));
      gl.uniform1i(advectDyeP.u.uRes, DYE_RES);
      setDomainModeUniforms(advectDyeP.u);
      gl.uniform1f(advectDyeP.u.uDt, dt);
      gl.uniform1f(advectDyeP.u.uDissip, 1.0);
      blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);

      gl.useProgram(syncDyeP.prog);
      gl.uniform1i(syncDyeP.u.uDye, dyeFbo.write.attach(0));
      gl.uniform1i(syncDyeP.u.uFoldDye, foldDyeFbo.attach(1));
      gl.uniform1i(syncDyeP.u.uMode, mode);
      gl.uniform1i(syncDyeP.u.uRes, DYE_RES);
      blit(dyeTmpFbo.fbo, DYE_RES, DYE_RES);

      gl.useProgram(macCormackDyeP.prog);
      gl.uniform1i(macCormackDyeP.u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(macCormackDyeP.u.uDye, dyeFbo.read.attach(1));
      gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
      gl.uniform1i(macCormackDyeP.u.uRes, DYE_RES);
      setDomainModeUniforms(macCormackDyeP.u);
      gl.uniform1f(macCormackDyeP.u.uDt, dt);
      gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
      blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
      dyeFbo.swap();

      runSyncDye();

      energy *= Math.pow(0.995, dt * 60.0);
      if (energy < 0.01) energy = 0;
      stepCount++;
      return mode >= 0;
    },

    render(args) {
      if (!ready || lost || !active || !currentDomain || !args) return false;
      lastRenderArgs = args;
      const { W, H, dpr = 1, chart = 'disc', uhpAngle = 0, picToDom = null, dark = false } = args;
      if (!(W > 0) || !(H > 0)) return false;

      const rawArea = W * H * dpr * dpr;
      const areaScale = rawArea > 1.65e6 ? Math.sqrt(1.65e6 / rawArea) : 1.0;
      const effDpr = dpr * areaScale * drsScale;
      const wPx = Math.max(2, Math.round(W * effDpr));
      const hPx = Math.max(2, Math.round(H * effDpr));
      if (glCanvas.width !== wPx || glCanvas.height !== hPx || lastCanvasW !== wPx || lastCanvasH !== hPx) {
        glCanvas.width = wPx;
        glCanvas.height = hPx;
        lastCanvasW = wPx;
        lastCanvasH = hPx;
      }

      const G = chartGeom(chart, W, H, uhpAngle);
      const cx = args.cx ?? G.cx;
      const cy = args.cy ?? G.cy;
      const Rpx = args.Rpx ?? G.Rpx;
      const scaleE = args.scaleE ?? (Rpx / 2.35);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (curVpW !== wPx || curVpH !== hPx) {
        gl.viewport(0, 0, wPx, hPx);
        curVpW = wPx;
        curVpH = hPx;
      }
      setPassState();

      gl.useProgram(displayP.prog);
      gl.uniform1i(displayP.u.uDye, dyeFbo.read.attach(0));
      setDomainModeUniforms(displayP.u);
      gl.uniform1i(displayP.u.uDyeRes, DYE_RES);
      gl.uniform1i(displayP.u.uChart, G.chartId);
      gl.uniform4f(displayP.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
      gl.uniform2f(displayP.u.uCenter, cx, cy);
      gl.uniform1f(displayP.u.uRpx, Rpx);
      gl.uniform1f(displayP.u.uDpr, wPx / W);
      gl.uniform2f(displayP.u.uSize, W, H);
      gl.uniform2f(displayP.u.uInvPxScale, W / wPx, H / hPx);
      gl.uniform1f(displayP.u.uDark, dark ? 1.0 : 0.0);

      if (currentDomain.kind === 'E') {
        const Vi = (picToDom && picToDom.Vi) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
        gl.uniform1f(displayP.u.uScaleE, scaleE);
        gl.uniform4f(displayP.u.uVi0, Vi[0], Vi[1], Vi[2], 0);
        gl.uniform4f(displayP.u.uVi1, Vi[3], Vi[4], Vi[5], 0);
      } else {
        const M = (picToDom && picToDom.M) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
        const wallCount = Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0);
        gl.uniformMatrix3fv(displayP.u.uPicToDom, false, toColMajor3(M, mat3Scratch));
        gl.uniform1i(displayP.u.uWallCount, wallCount);
        gl.uniform1i(displayP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
      }

      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return true;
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

    stats: () => makeStats({
      ready,
      active,
      lost,
      awake: api.isAwake(),
      format: simFormatName,
    }),
  };

  return api;
}
