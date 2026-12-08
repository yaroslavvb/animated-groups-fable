// fluid-sphere-shaders.js — GLSL ES 3.00 cubemap Navier-Stokes simulation, fold-LUT bake,
// display, and 2-pass SO(3) tent-shutter shader sources & MRT builders for fluid-sphere-gl.js.

import { PEIRCE_GLSL, PEIRCE_LUT_GLSL } from './sphere-chart.js';

export const MAX_SPHERE_SPLAT_COPIES = 12;
export const MAX_SPHERE_SPLAT_BATCH = 8;
export const MAX_SPHERE_BATCH_COPIES = 64;
export const MAX_SPHERE_GROUP = 512;

export const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

export const SPHERE_DISPLAY_VS = `#version 300 es
precision highp float;
precision highp int;
uniform int uMeshMode;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform float uMeshR;
void main() {
  if (uMeshMode == 0) {
    float x = float((gl_VertexID & 1) << 2) - 1.0;
    float y = float((gl_VertexID & 2) << 1) - 1.0;
    gl_Position = vec4(x, y, 0.0, 1.0);
    return;
  }
  // Circumscribed regular 12-gon as 10 wide chord triangles (30 verts, zero hub overdraw)
  int tri = gl_VertexID / 3;
  int s = tri + (gl_VertexID - tri * 3);
  int k = (s & 1) == 0 ? ((12 - (s >> 1)) % 12) : ((s + 1) >> 1);
  float a = float(k) * 0.5235987755982988;
  vec2 p = uCenter + uMeshR * vec2(cos(a), sin(a));
  gl_Position = vec4((p.x / uSize.x) * 2.0 - 1.0, 1.0 - (p.y / uSize.y) * 2.0, 0.0, 1.0);
}`;

// Exact OpenGL ES 3.0 cube map face directions (GLES 3.0 Spec Table 8.19).
// For uv = gl_FragCoord.xy / float(res) in (0, 1)^2, sampling textureLod(cube, cubeUnit(face, uv), 0.0)
// round-trips to the exact texel across all 6 faces, 12 edges, and 8 corners.
export const SPHERE_CUBE_GLSL = `
vec3 cubeDir(int face, vec2 uv) {
  vec2 st = uv * 2.0 - 1.0;
  if (face == 0) return vec3( 1.0, -st.y, -st.x);
  if (face == 1) return vec3(-1.0, -st.y,  st.x);
  if (face == 2) return vec3( st.x,  1.0,  st.y);
  if (face == 3) return vec3( st.x, -1.0, -st.y);
  if (face == 4) return vec3( st.x, -st.y,  1.0);
  return vec3(-st.x, -st.y, -1.0);
}
vec3 cubeUnitPre(int face, vec2 st, float invLen) {
  if (face == 0) return vec3( 1.0, -st.y, -st.x) * invLen;
  if (face == 1) return vec3(-1.0, -st.y,  st.x) * invLen;
  if (face == 2) return vec3( st.x,  1.0,  st.y) * invLen;
  if (face == 3) return vec3( st.x, -1.0, -st.y) * invLen;
  if (face == 4) return vec3( st.x, -st.y,  1.0) * invLen;
  return vec3(-st.x, -st.y, -1.0) * invLen;
}
vec3 cubeUnit(int face, vec2 uv) {
  return normalize(cubeDir(face, uv));
}
float cubeDelta(vec3 p, int res) {
  float m = max(abs(p.x), max(abs(p.y), abs(p.z)));
  return (2.0 / float(res)) * m;
}
// Right-handed orthonormal tangent frame (e1, e2, p) smooth across each face (cross(e1, e2) == p).
void faceFrame(int face, vec3 p, out vec3 e1, out vec3 e2) {
  vec3 ref = face <= 1 ? vec3(0.0, 1.0, 0.0)
           : face <= 3 ? vec3(0.0, 0.0, 1.0)
                       : vec3(1.0, 0.0, 0.0);
  e1 = normalize(cross(ref, p));
  e2 = cross(p, e1);
}
void pointFrame(vec3 p, out vec3 e1, out vec3 e2) {
  vec3 ref = abs(p.z) < 0.75 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  e1 = normalize(cross(ref, p));
  e2 = cross(p, e1);
}
vec3 geoStep(vec3 p, vec3 v, float dt) {
  v -= dot(v, p) * p;
  float spd = length(v);
  float ang = dt * spd;
  if (abs(ang) <= 1e-6) return p;
  vec3 dir = v / spd;
  return normalize(cos(ang) * p + sin(ang) * dir);
}
// Exact parallel transport of tangent vector w in T_a S^2 along the shortest great-circle geodesic to b.
// Branchless and singularity-free at a == b: P_{a->b}(w) = w - (dot(w, b) / (1 + dot(a, b))) * (a + b).
vec3 parallelTransport(vec3 w, vec3 a, vec3 b) {
  w -= dot(w, a) * a;
  float denom = 1.0 + dot(a, b);
  if (denom < 1e-4) return -w;
  vec3 outV = w - (dot(w, b) / denom) * (a + b);
  return outV - dot(outV, b) * b;
}
vec3 rk2TraceV0(samplerCube velCube, vec3 p, vec3 v0, float dt) {
  vec3 pMid = geoStep(p, v0, 0.5 * dt);
  vec3 vMid = textureLod(velCube, pMid, 0.0).xyz;
  vec3 vBar = parallelTransport(vMid, pMid, p);
  return geoStep(p, vBar, dt);
}
vec3 rk2Trace(samplerCube velCube, vec3 p, float dt) {
  vec3 v0 = textureLod(velCube, p, 0.0).xyz;
  v0 -= dot(v0, p) * p;
  return rk2TraceV0(velCube, p, v0, dt);
}`;

export const GROUP_GLSL = `
void loadGroupMat(sampler2D gTex, int k, out vec3 r0, out vec3 r1, out vec3 r2) {
  r0 = texelFetch(gTex, ivec2(0, k), 0).xyz;
  r1 = texelFetch(gTex, ivec2(1, k), 0).xyz;
  r2 = texelFetch(gTex, ivec2(2, k), 0).xyz;
}
vec3 applyG(vec3 r0, vec3 r1, vec3 r2, vec3 v) {
  return vec3(dot(r0, v), dot(r1, v), dot(r2, v));
}
vec3 applyGT(vec3 r0, vec3 r1, vec3 r2, vec3 p) {
  return r0 * p.x + r1 * p.y + r2 * p.z;
}`;

// Build a 1-face, 3-face MRT, or 6-face MRT fragment shader sharing the exact same evalFace() kernel.
export function buildFaceShader({ uniforms, helpers = '', evalBody, usesFold = false }, mrtWidth = 1) {
  const foldDecl = usesFold
    ? (mrtWidth > 1
      ? 'uniform highp sampler2DArray uFoldArr;\n#define FETCH_FOLD(face, ij) texelFetch(uFoldArr, ivec3(ij, face), 0)\n'
      : 'uniform sampler2D uFoldFace;\n#define FETCH_FOLD(face, ij) texelFetch(uFoldFace, ij, 0)\n')
    : '';
  const faceDecl = mrtWidth === 1
    ? 'uniform int uFace;\nout vec4 o;\n'
    : mrtWidth === 3
      ? 'uniform int uFaceBase;\nlayout(location = 0) out vec4 o0;\nlayout(location = 1) out vec4 o1;\nlayout(location = 2) out vec4 o2;\n'
      : 'layout(location = 0) out vec4 o0;\nlayout(location = 1) out vec4 o1;\nlayout(location = 2) out vec4 o2;\nlayout(location = 3) out vec4 o3;\nlayout(location = 4) out vec4 o4;\nlayout(location = 5) out vec4 o5;\n';
  const mainBody = mrtWidth === 1
    ? `void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 st = (gl_FragCoord.xy / float(uRes)) * 2.0 - 1.0;
  float invLen = inversesqrt(1.0 + dot(st, st));
  o = evalFace(uFace, ij, st, invLen);
}`
    : mrtWidth === 3
      ? `void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 st = (gl_FragCoord.xy / float(uRes)) * 2.0 - 1.0;
  float invLen = inversesqrt(1.0 + dot(st, st));
  o0 = evalFace(uFaceBase, ij, st, invLen);
  o1 = evalFace(uFaceBase + 1, ij, st, invLen);
  o2 = evalFace(uFaceBase + 2, ij, st, invLen);
}`
      : `void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 st = (gl_FragCoord.xy / float(uRes)) * 2.0 - 1.0;
  float invLen = inversesqrt(1.0 + dot(st, st));
  o0 = evalFace(0, ij, st, invLen);
  o1 = evalFace(1, ij, st, invLen);
  o2 = evalFace(2, ij, st, invLen);
  o3 = evalFace(3, ij, st, invLen);
  o4 = evalFace(4, ij, st, invLen);
  o5 = evalFace(5, ij, st, invLen);
}`;
  return `#version 300 es
precision highp float;
precision highp int;
${uniforms}
${foldDecl}${faceDecl}${SPHERE_CUBE_GLSL}${helpers}
vec4 evalFace(int face, ivec2 ij, vec2 st, float invLen) {
${evalBody}
}
${mainBody}`;
}

export const BAKE_FOLD_SPEC = {
  uniforms: `uniform sampler2D uGroupTex;
uniform int uGroupSize;
uniform int uIdIdx;
uniform int uRes;
uniform int uIsVel;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  int bestK = uIdIdx;
  float bestDot = -2.0;
  int mirrorCount = 0;
  bool hasRotStab = false;
  vec3 mirrorN = vec3(0.0);

  for (int k = 0; k < 512; k++) {
    if (k >= uGroupSize) break;
    vec4 qd = texelFetch(uGroupTex, ivec2(3, k), 0);
    float d = dot(p, qd.xyz);
    if (d > bestDot) {
      bestDot = d;
      bestK = k;
    }
    if (uIsVel != 0 && k != uIdIdx) {
      vec3 r0, r1, r2;
      loadGroupMat(uGroupTex, k, r0, r1, r2);
      vec3 hp = applyG(r0, r1, r2, p);
      vec3 diff = hp - p;
      // Within 1e-4 of mirror plane => |hp - p| = 2*|p.n| < 2e-4 => dot(diff, diff) < 4e-8.
      if (dot(diff, diff) < 4e-8) {
        if (qd.w > 0.0) {
          hasRotStab = true;
        } else {
          // Pure reflection h = I - 2 n n^T: extract unit normal from longest row of (I - h).
          vec3 a0 = vec3(1.0 - r0.x, -r0.y, -r0.z);
          vec3 a1 = vec3(-r1.x, 1.0 - r1.y, -r1.z);
          vec3 a2 = vec3(-r2.x, -r2.y, 1.0 - r2.z);
          float l0 = dot(a0, a0);
          float l1 = dot(a1, a1);
          float l2 = dot(a2, a2);
          vec3 n = (l0 >= l1 && l0 >= l2) ? a0 : (l1 >= l2 ? a1 : a2);
          float nl = length(n);
          if (nl > 1e-4) {
            mirrorN = n / nl;
            mirrorCount++;
          }
        }
      }
    }
  }

  if (uIsVel != 0) {
    if (hasRotStab || mirrorCount >= 2) return vec4(-1.0, 0.0, 0.0, 0.0);
    if (mirrorCount == 1) return vec4(float(bestK), mirrorN);
    return vec4(float(bestK), 0.0, 0.0, 0.0);
  }
  return vec4(float(bestK), 0.0, 0.0, 0.0);`,
};

// Lean dye-only fold baker (512x512x6): skips all velocity stabilizer / loadGroupMat / reflection-normal
// logic so Metal keeps minimal register footprint and 2-3x higher occupancy when switching spherical orbifolds.
export const BAKE_FOLD_DYE_SPEC = {
  uniforms: `uniform sampler2D uGroupTex;
uniform int uGroupSize;
uniform int uIdIdx;
uniform int uRes;`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  int bestK = uIdIdx;
  float bestDot = -2.0;
  for (int k = 0; k < 512; k++) {
    if (k >= uGroupSize) break;
    float d = dot(p, texelFetch(uGroupTex, ivec2(3, k), 0).xyz);
    if (d > bestDot) {
      bestDot = d;
      bestK = k;
    }
  }
  return vec4(float(bestK), 0.0, 0.0, 0.0);`,
};

export const SPLAT_VEL_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uTarget;
uniform sampler2D uGrpTex;
uniform int uUseFold;
uniform int uIdIdx;
uniform int uRes;
uniform vec3 uSplatQ[64];
uniform vec3 uSplatV3[64];
uniform int uPktCount;
uniform vec4 uPktRange[8];`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 vel = textureLod(uTarget, p, 0.0).xyz;
  float minR = 1.15 * (2.0 / float(uRes)) * invLen;

  vec3 q = p;
  vec3 r0 = vec3(1.0, 0.0, 0.0);
  vec3 r1 = vec3(0.0, 1.0, 0.0);
  vec3 r2 = vec3(0.0, 0.0, 1.0);
  bool folded = false;
  vec3 mirrorN = vec3(0.0);
  bool hasMirror = false;

  if (uUseFold != 0) {
    vec4 f = FETCH_FOLD(face, ij);
    int k = int(floor(f.x + 0.5));
    if (k < 0) return vec4(0.0, 0.0, 0.0, 1.0);
    if (k != uIdIdx) {
      loadGroupMat(uGrpTex, k, r0, r1, r2);
      q = normalize(applyGT(r0, r1, r2, p));
      folded = true;
    }
    if (dot(f.yzw, f.yzw) > 0.25) {
      mirrorN = normalize(f.yzw);
      hasMirror = true;
    }
  }

  vec3 vAddQ = vec3(0.0);
  for (int m = 0; m < 8; m++) {
    if (m >= uPktCount) break;
    vec4 pr = uPktRange[m];
    int iStart = int(pr.x + 0.5);
    int iEnd = int(pr.y + 0.5);
    float rEff = max(pr.z, minR);
    float r2Inv = 1.0 / max(1e-6, rEff * rEff);
    for (int j = iStart; j < iEnd && j < 64; j++) {
      vec3 d = q - uSplatQ[j];
      float arg = dot(d, d) * r2Inv;
      if (arg < 14.0) {
        vec3 vk = uSplatV3[j];
        vk -= dot(vk, q) * q;
        vAddQ += exp(-arg) * vk;
      }
    }
  }

  vec3 vAddP = folded ? applyG(r0, r1, r2, vAddQ) : vAddQ;
  vel += vAddP;
  vel -= dot(vel, p) * p;
  if (hasMirror) {
    vel -= dot(vel, mirrorN) * mirrorN;
  }
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec3(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  return vec4(vel, 1.0);`,
};

export const SPLAT_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uTarget;
uniform sampler2D uGrpTex;
uniform int uUseFold;
uniform int uIdIdx;
uniform int uRes;
uniform vec3 uSplatQ[64];
uniform int uPktCount;
uniform vec4 uPktRange[8];
uniform vec3 uPktColor[8];`,
  helpers: GROUP_GLSL + `
float splatW(float x, float hard) {
  return hard > 0.5 ? 1.0 - smoothstep(0.42, 1.0, x) : exp(-x);
}`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec4 cur = textureLod(uTarget, p, 0.0);
  float minR = 0.85 * (2.0 / float(uRes)) * invLen;

  vec3 q = p;
  if (uUseFold != 0) {
    vec4 f = FETCH_FOLD(face, ij);
    int k = int(floor(f.x + 0.5));
    if (k >= 0 && k != uIdIdx) {
      vec3 r0, r1, r2;
      loadGroupMat(uGrpTex, k, r0, r1, r2);
      q = normalize(applyGT(r0, r1, r2, p));
    }
  }

  for (int m = 0; m < 8; m++) {
    if (m >= uPktCount) break;
    vec4 pr = uPktRange[m];
    int iStart = int(pr.x + 0.5);
    int iEnd = int(pr.y + 0.5);
    float rEff = max(pr.z, minR);
    float r2Inv = 1.0 / max(1e-6, rEff * rEff);
    float hard = pr.w;
    float wSum = 0.0;
    for (int j = iStart; j < iEnd && j < 64; j++) {
      vec3 d = q - uSplatQ[j];
      float arg = dot(d, d) * r2Inv;
      if (hard > 0.5 ? arg < 1.0 : arg < 14.0) {
        wSum += splatW(arg, hard);
      }
    }
    if (wSum > 1e-5) {
      wSum = min(1.2, wSum);
      float alpha = clamp(1.0 - exp(-wSum * (hard > 0.5 ? 0.14 : 1.5)), 0.0, 1.0);
      vec3 srcRgb = clamp(uPktColor[m], 0.0, 1.0) * alpha;
      cur = vec4(
        clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0),
        clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0)
      );
    }
  }
  return cur;`,
};

export const SYNC_VEL_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uVelocity;
uniform sampler2D uGroupTex;
uniform int uIdIdx;
uniform int uRes;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec4 f = FETCH_FOLD(face, ij);
  int k = int(floor(f.x + 0.5));
  if (k < 0) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 v;
  if (k == uIdIdx) {
    v = textureLod(uVelocity, p, 0.0).xyz;
  } else {
    vec3 r0, r1, r2;
    loadGroupMat(uGroupTex, k, r0, r1, r2);
    vec3 q = normalize(applyGT(r0, r1, r2, p));
    vec3 vq = textureLod(uVelocity, q, 0.0).xyz;
    v = applyG(r0, r1, r2, vq);
  }
  v -= dot(v, p) * p;
  if (dot(f.yzw, f.yzw) > 0.25) {
    vec3 n = normalize(f.yzw);
    v -= dot(v, n) * n;
  }
  float sp = length(v);
  if (!(sp >= 0.0)) v = vec3(0.0);
  else if (sp > 28.0) v *= 28.0 / sp;
  return vec4(v, 1.0);`,
};

export const SYNC_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uDye;
uniform sampler2D uGroupTex;
uniform int uIdIdx;
uniform int uRes;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  int k = int(floor(FETCH_FOLD(face, ij).x + 0.5));
  if (k < 0 || k == uIdIdx) return textureLod(uDye, p, 0.0);
  vec3 r0, r1, r2;
  loadGroupMat(uGroupTex, k, r0, r1, r2);
  vec3 q = normalize(applyGT(r0, r1, r2, p));
  return textureLod(uDye, q, 0.0);`,
};

export const CURL_SPEC = {
  uniforms: `uniform samplerCube uVelocity;
uniform int uRes;`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 e1, e2;
  faceFrame(face, p, e1, e2);
  float delta = (2.0 / float(uRes)) * invLen;
  float c = cos(delta), s = sin(delta);
  vec3 vR = textureLod(uVelocity, c * p + s * e1, 0.0).xyz;
  vec3 vL = textureLod(uVelocity, c * p - s * e1, 0.0).xyz;
  vec3 vT = textureLod(uVelocity, c * p + s * e2, 0.0).xyz;
  vec3 vB = textureLod(uVelocity, c * p - s * e2, 0.0).xyz;
  float curl = 0.5 * (dot(vR - vL, e2) - dot(vT - vB, e1));
  return vec4(curl, 0.0, 0.0, 1.0);`,
};

export const VORTICITY_SPEC = {
  uniforms: `uniform samplerCube uVelocity;
uniform samplerCube uCurl;
uniform int uRes;
uniform float uCurlStrength;
uniform float uDt;
uniform float uTime;`,
  helpers: `vec3 sphereCurlNoise(vec3 p, float t) {
  // 3-octave scalar streamfunction psi(p, t) on R^3: p x grad(psi) is identically tangent
  // to S^2 and identically divergence-free with zero pole or cubemap-face singularities.
  vec3 g = vec3(0.0);
  vec3 k1 = vec3(7.5, -5.8, 6.2);
  vec3 k2 = vec3(-6.4, 8.1, 5.1);
  vec3 k3 = vec3(13.2, 11.4, -12.6);
  vec3 k4 = vec3(-14.1, 9.7, 13.8);
  vec3 k5 = vec3(23.5, -19.8, 18.2);
  vec3 k6 = vec3(-18.7, -22.4, 21.6);
  g += cos(dot(k1, p) + 0.30 * t) * k1 * 0.095;
  g += cos(dot(k2, p) - 0.25 * t + 1.7) * k2 * 0.085;
  g += cos(dot(k3, p) + 0.42 * t + 0.9) * k3 * 0.055;
  g += cos(dot(k4, p) - 0.36 * t + 2.6) * k4 * 0.050;
  g += cos(dot(k5, p) + 0.55 * t + 3.8) * k5 * 0.028;
  g += cos(dot(k6, p) - 0.48 * t + 5.1) * k6 * 0.025;
  return cross(p, g);
}
`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 e1, e2;
  faceFrame(face, p, e1, e2);
  float delta = (2.0 / float(uRes)) * invLen;
  float c = cos(delta), s = sin(delta);
  float cC = textureLod(uCurl, p, 0.0).x;
  float cR = abs(textureLod(uCurl, c * p + s * e1, 0.0).x);
  float cL = abs(textureLod(uCurl, c * p - s * e1, 0.0).x);
  float cT = abs(textureLod(uCurl, c * p + s * e2, 0.0).x);
  float cB = abs(textureLod(uCurl, c * p - s * e2, 0.0).x);
  vec2 grad = vec2(cR - cL, cT - cB);
  float gLen = length(grad);
  vec2 n = gLen > 1e-6 ? grad / gLen : vec2(0.0);
  vec3 v0 = textureLod(uVelocity, p, 0.0).xyz;
  float sp0 = length(v0);
  float effCurl = uCurlStrength > 0.0 ? max(uCurlStrength * 1.8, uCurlStrength + 5.0) : 0.0;
  vec3 vortForce = (n.y * e1 - n.x * e2) * (effCurl * cC * uDt);
  vec3 eddyForce = vec3(0.0);
  if (uCurlStrength > 0.0 && sp0 > 0.05) {
    float flowAct = smoothstep(0.05, 0.90, sp0);
    float shear = smoothstep(0.004, 0.08, abs(cC) + gLen);
    float eddyScale = flowAct * (0.45 + 0.85 * shear) * clamp(uCurlStrength / 6.0, 0.25, 1.8);
    eddyForce = sphereCurlNoise(p, uTime) * (0.45 * eddyScale * uDt);
  }
  vec3 force = vortForce + eddyForce;
  float fLen = length(force);
  float fCap = 0.28 * max(0.3, sp0);
  if (fLen > fCap) force *= fCap / fLen;
  vec3 vel = v0 + force;
  vel -= dot(vel, p) * p;
  float sp = length(vel);
  // Conserve flow speed so spherical vorticity + curl eddies wind plumes without speeding them up.
  float maxSp = min(28.0, sp0 * 1.006 + 0.006);
  if (!(sp >= 0.0)) vel = vec3(0.0);
  else if (sp > maxSp) vel *= maxSp / sp;
  return vec4(vel, 1.0);`,
};

export const DIVERGENCE_SPEC = {
  uniforms: `uniform samplerCube uVelocity;
uniform int uRes;`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 e1, e2;
  faceFrame(face, p, e1, e2);
  float delta = (2.0 / float(uRes)) * invLen;
  float c = cos(delta), s = sin(delta);
  vec3 vR = textureLod(uVelocity, c * p + s * e1, 0.0).xyz;
  vec3 vL = textureLod(uVelocity, c * p - s * e1, 0.0).xyz;
  vec3 vT = textureLod(uVelocity, c * p + s * e2, 0.0).xyz;
  vec3 vB = textureLod(uVelocity, c * p - s * e2, 0.0).xyz;
  float div = (dot(vR - vL, e1) + dot(vT - vB, e2)) / (2.0 * delta);
  return vec4(div, 0.0, 0.0, 1.0);`,
};

export const PRESSURE_SPEC = {
  uniforms: `uniform samplerCube uPressure;
uniform samplerCube uDivergence;
uniform int uRes;
uniform float uScale;
uniform float uOmega;`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 e1, e2;
  faceFrame(face, p, e1, e2);
  float delta = (2.0 / float(uRes)) * invLen;
  float c = cos(delta), s = sin(delta);
  float pC = uScale * textureLod(uPressure, p, 0.0).x;
  float pR = uScale * textureLod(uPressure, c * p + s * e1, 0.0).x;
  float pL = uScale * textureLod(uPressure, c * p - s * e1, 0.0).x;
  float pT = uScale * textureLod(uPressure, c * p + s * e2, 0.0).x;
  float pB = uScale * textureLod(uPressure, c * p - s * e2, 0.0).x;
  float div = textureLod(uDivergence, p, 0.0).x;
  float pJac = 0.25 * (pR + pL + pT + pB - delta * delta * div);
  float pOut = mix(pC, pJac, uOmega);
  return vec4(pOut, 0.0, 0.0, 1.0);`,
};

export const GRAD_SUB_SPEC = {
  uniforms: `uniform samplerCube uPressure;
uniform samplerCube uVelocity;
uniform int uRes;`,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 e1, e2;
  faceFrame(face, p, e1, e2);
  float delta = (2.0 / float(uRes)) * invLen;
  float c = cos(delta), s = sin(delta);
  float pR = textureLod(uPressure, c * p + s * e1, 0.0).x;
  float pL = textureLod(uPressure, c * p - s * e1, 0.0).x;
  float pT = textureLod(uPressure, c * p + s * e2, 0.0).x;
  float pB = textureLod(uPressure, c * p - s * e2, 0.0).x;
  vec3 vel = textureLod(uVelocity, p, 0.0).xyz;
  vel -= ((pR - pL) * e1 + (pT - pB) * e2) / (2.0 * delta);
  vel -= dot(vel, p) * p;
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec3(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  return vec4(vel, 1.0);`,
};

export const ADVECT_VEL_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uVelocity;
uniform sampler2D uGrpTex;
uniform int uFuseFold;
uniform int uIdIdx;
uniform int uRes;
uniform float uDt;
uniform float uDissip;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 q = p;
  vec3 r0 = vec3(1.0, 0.0, 0.0);
  vec3 r1 = vec3(0.0, 1.0, 0.0);
  vec3 r2 = vec3(0.0, 0.0, 1.0);
  bool folded = false;
  vec3 mirrorN = vec3(0.0);
  bool hasMirror = false;
  if (uFuseFold != 0) {
    vec4 f = FETCH_FOLD(face, ij);
    int k = int(floor(f.x + 0.5));
    if (k < 0) return vec4(0.0, 0.0, 0.0, 1.0);
    if (k != uIdIdx) {
      loadGroupMat(uGrpTex, k, r0, r1, r2);
      q = normalize(applyGT(r0, r1, r2, p));
      folded = true;
    }
    if (dot(f.yzw, f.yzw) > 0.25) {
      mirrorN = normalize(f.yzw);
      hasMirror = true;
    }
  }
  vec3 pPrev = rk2Trace(uVelocity, q, -uDt);
  vec3 vPrev = textureLod(uVelocity, pPrev, 0.0).xyz;
  vec3 outV = uDissip * parallelTransport(vPrev, pPrev, q);
  if (folded) outV = applyG(r0, r1, r2, outV);
  outV -= dot(outV, p) * p;
  if (hasMirror) outV -= dot(outV, mirrorN) * mirrorN;
  float sp = length(outV);
  if (!(sp >= 0.0)) outV = vec3(0.0);
  else if (sp > 28.0) outV *= 28.0 / sp;
  return vec4(outV, 1.0);`,
};

export const ADVECT_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uVelocity;
uniform samplerCube uDye;
uniform sampler2D uGrpTex;
uniform int uFuseFold;
uniform int uIdIdx;
uniform int uRes;
uniform float uDt;
uniform float uDissip;
uniform float uSeepRate;
uniform float uSeepCap;
uniform vec2 uReachCS;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 q = p;
  if (uFuseFold != 0) {
    int k = int(floor(FETCH_FOLD(face, ij).x + 0.5));
    if (k >= 0 && k != uIdIdx) {
      vec3 r0, r1, r2;
      loadGroupMat(uGrpTex, k, r0, r1, r2);
      q = normalize(applyGT(r0, r1, r2, p));
    }
  }
  vec3 pPrev = rk2Trace(uVelocity, q, -uDt);
  vec4 cur = clamp(uDissip * textureLod(uDye, pPrev, 0.0), vec4(0.0), vec4(1.0));
  if (uSeepRate > 0.0) {
    float need = uSeepCap - cur.a;
    if (need > 0.0) {
      vec3 e1, e2;
      pointFrame(q, e1, e2);
      float c = uReachCS.x, s = uReachCS.y;
      float sd = s * 0.70710678;
      vec4 sum = textureLod(uDye, c * q + s * e1, 0.0)
               + textureLod(uDye, c * q - s * e1, 0.0)
               + textureLod(uDye, c * q + s * e2, 0.0)
               + textureLod(uDye, c * q - s * e2, 0.0)
               + textureLod(uDye, c * q + sd * ( e1 + e2), 0.0)
               + textureLod(uDye, c * q + sd * ( e1 - e2), 0.0)
               + textureLod(uDye, c * q + sd * (-e1 + e2), 0.0)
               + textureLod(uDye, c * q + sd * (-e1 - e2), 0.0);
      float a = 0.125 * sum.a;
      if (a > 1e-4) {
        float add = min(need, uSeepRate * a);
        cur = clamp(cur + add * vec4(sum.rgb / sum.a, 1.0), vec4(0.0), vec4(1.0));
      }
    }
  }
  return cur;`,
};

export const MACCORMACK_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uVelocity;
uniform samplerCube uDye;
uniform samplerCube uDyeHat;
uniform sampler2D uGrpTex;
uniform int uFuseFold;
uniform int uIdIdx;
uniform int uRes;
uniform float uDt;
uniform float uDissip;
uniform float uSeepRate;
uniform float uSeepCap;
uniform vec2 uReachCS;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 q = p;
  if (uFuseFold != 0) {
    int k = int(floor(FETCH_FOLD(face, ij).x + 0.5));
    if (k >= 0 && k != uIdIdx) {
      vec3 r0, r1, r2;
      loadGroupMat(uGrpTex, k, r0, r1, r2);
      q = normalize(applyGT(r0, r1, r2, p));
    }
  }
  vec3 v0 = textureLod(uVelocity, q, 0.0).xyz;
  v0 -= dot(v0, q) * q;
  vec3 pBack = rk2TraceV0(uVelocity, q, v0, -uDt);
  vec3 pFwd = rk2TraceV0(uVelocity, q, v0, uDt);

  vec4 phi0 = textureLod(uDye, q, 0.0);
  vec4 phiHat = textureLod(uDyeHat, q, 0.0);
  vec4 phiRev = textureLod(uDyeHat, pFwd, 0.0);
  vec4 phiCorr = phiHat + 0.5 * (phi0 - phiRev);

  vec3 b1, b2;
  pointFrame(pBack, b1, b2);
  float hd = 0.65 * cubeDelta(pBack, uRes);
  vec4 s0 = textureLod(uDye, pBack + hd * ( b1 + b2), 0.0);
  vec4 s1 = textureLod(uDye, pBack + hd * ( b1 - b2), 0.0);
  vec4 s2 = textureLod(uDye, pBack + hd * (-b1 + b2), 0.0);
  vec4 s3 = textureLod(uDye, pBack + hd * (-b1 - b2), 0.0);
  vec4 cMin = min(phiHat, min(min(s0, s1), min(s2, s3)));
  vec4 cMax = max(phiHat, max(max(s0, s1), max(s2, s3)));

  vec4 cur = clamp(uDissip * clamp(phiCorr, cMin, cMax), vec4(0.0), vec4(1.0));
  if (uSeepRate > 0.0) {
    float need = uSeepCap - cur.a;
    if (need > 0.0) {
      vec3 e1, e2;
      pointFrame(q, e1, e2);
      float c = uReachCS.x, s = uReachCS.y;
      float sd = s * 0.70710678;
      vec4 sum = textureLod(uDyeHat, c * q + s * e1, 0.0)
               + textureLod(uDyeHat, c * q - s * e1, 0.0)
               + textureLod(uDyeHat, c * q + s * e2, 0.0)
               + textureLod(uDyeHat, c * q - s * e2, 0.0)
               + textureLod(uDyeHat, c * q + sd * ( e1 + e2), 0.0)
               + textureLod(uDyeHat, c * q + sd * ( e1 - e2), 0.0)
               + textureLod(uDyeHat, c * q + sd * (-e1 + e2), 0.0)
               + textureLod(uDyeHat, c * q + sd * (-e1 - e2), 0.0);
      float a = 0.125 * sum.a;
      if (a > 1e-4) {
        float add = min(need, uSeepRate * a);
        cur = clamp(cur + add * vec4(sum.rgb / sum.a, 1.0), vec4(0.0), vec4(1.0));
      }
    }
  }
  return cur;`,
};

export const SEEP_DYE_SPEC = {
  usesFold: true,
  uniforms: `uniform samplerCube uDye;
uniform sampler2D uGrpTex;
uniform int uFuseFold;
uniform int uIdIdx;
uniform int uRes;
uniform float uRate;
uniform float uCap;
uniform float uReachRad;`,
  helpers: GROUP_GLSL,
  evalBody: `  vec3 p = cubeUnitPre(face, st, invLen);
  vec3 q = p;
  if (uFuseFold != 0) {
    int k = int(floor(FETCH_FOLD(face, ij).x + 0.5));
    if (k >= 0 && k != uIdIdx) {
      vec3 r0, r1, r2;
      loadGroupMat(uGrpTex, k, r0, r1, r2);
      q = normalize(applyGT(r0, r1, r2, p));
    }
  }
  vec4 cur = textureLod(uDye, q, 0.0);
  float need = uCap - cur.a;
  if (need <= 0.0) return cur;
  vec3 e1, e2;
  pointFrame(q, e1, e2);
  float c = cos(uReachRad), s = sin(uReachRad);
  float sd = s * 0.70710678;
  vec4 sum = textureLod(uDye, c * q + s * e1, 0.0)
           + textureLod(uDye, c * q - s * e1, 0.0)
           + textureLod(uDye, c * q + s * e2, 0.0)
           + textureLod(uDye, c * q - s * e2, 0.0)
           + textureLod(uDye, c * q + sd * ( e1 + e2), 0.0)
           + textureLod(uDye, c * q + sd * ( e1 - e2), 0.0)
           + textureLod(uDye, c * q + sd * (-e1 + e2), 0.0)
           + textureLod(uDye, c * q + sd * (-e1 - e2), 0.0);
  float a = 0.125 * sum.a;
  if (a <= 1e-4) return cur;
  float add = min(need, uRate * a);
  return clamp(cur + add * vec4(sum.rgb / sum.a, 1.0), vec4(0.0), vec4(1.0));`,
};

export const BAKE_FOLD_FS = buildFaceShader(BAKE_FOLD_SPEC, 1);
export const BAKE_FOLD_DYE_FS = buildFaceShader(BAKE_FOLD_DYE_SPEC, 1);
export const SPLAT_VEL_FS = buildFaceShader(SPLAT_VEL_SPEC, 1);
export const SPLAT_DYE_FS = buildFaceShader(SPLAT_DYE_SPEC, 1);
export const SYNC_VEL_FS = buildFaceShader(SYNC_VEL_SPEC, 1);
export const SYNC_DYE_FS = buildFaceShader(SYNC_DYE_SPEC, 1);
export const CURL_FS = buildFaceShader(CURL_SPEC, 1);
export const VORTICITY_FS = buildFaceShader(VORTICITY_SPEC, 1);
export const DIVERGENCE_FS = buildFaceShader(DIVERGENCE_SPEC, 1);
export const PRESSURE_FS = buildFaceShader(PRESSURE_SPEC, 1);
export const GRAD_SUB_FS = buildFaceShader(GRAD_SUB_SPEC, 1);
export const ADVECT_VEL_FS = buildFaceShader(ADVECT_VEL_SPEC, 1);
export const ADVECT_DYE_FS = buildFaceShader(ADVECT_DYE_SPEC, 1);
export const MACCORMACK_DYE_FS = buildFaceShader(MACCORMACK_DYE_SPEC, 1);
export const SEEP_DYE_FS = buildFaceShader(SEEP_DYE_SPEC, 1);

export const DISPLAY_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uDyeCube;
uniform sampler2D uPeirceLut;
uniform int uSphereChart;
uniform int uUsePeirceLut;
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
uniform float uDark;
uniform float uOpen;
uniform int uTaps;
uniform float uTurn;
uniform float uDyeFaceRes;
uniform int uFilter;
uniform float uSimTime;
out vec4 o;
${PEIRCE_GLSL}
${PEIRCE_LUT_GLSL}
float tapPhase() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}
vec3 cubeFaceDir(int face, vec2 uv) {
  vec2 st = uv * 2.0 - 1.0;
  if (face == 0) return vec3( 1.0, -st.y, -st.x);
  if (face == 1) return vec3(-1.0, -st.y,  st.x);
  if (face == 2) return vec3( st.x,  1.0,  st.y);
  if (face == 3) return vec3( st.x, -1.0, -st.y);
  if (face == 4) return vec3( st.x, -st.y,  1.0);
  return vec3(-st.x, -st.y, -1.0);
}
void dominantCubeFaceUv(vec3 p, out int face, out vec2 uv) {
  vec3 ap = abs(p);
  vec2 st;
  if (ap.x >= ap.y && ap.x >= ap.z) {
    if (p.x >= 0.0) { face = 0; st = vec2(-p.z, -p.y) / max(1e-6, p.x); }
    else            { face = 1; st = vec2( p.z, -p.y) / max(1e-6, -p.x); }
  } else if (ap.y >= ap.x && ap.y >= ap.z) {
    if (p.y >= 0.0) { face = 2; st = vec2( p.x,  p.z) / max(1e-6, p.y); }
    else            { face = 3; st = vec2( p.x, -p.z) / max(1e-6, -p.y); }
  } else {
    if (p.z >= 0.0) { face = 4; st = vec2( p.x, -p.y) / max(1e-6, p.z); }
    else            { face = 5; st = vec2(-p.x, -p.y) / max(1e-6, -p.z); }
  }
  uv = st * 0.5 + 0.5;
}
vec4 sampleCubeCrisp(vec3 pWorld, float ppt) {
  if (uFilter != 0 || uDyeFaceRes <= 1.0) return clamp(textureLod(uDyeCube, pWorld, 0.0), vec4(0.0), vec4(1.0));
  int face;
  vec2 uv;
  dominantCubeFaceUv(pWorld, face, uv);
  float res = uDyeFaceRes;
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
  vec4 t0 = textureLod(uDyeCube, cubeFaceDir(face, vec2(tc0.x, tc12.y)), 0.0);
  vec4 t1 = textureLod(uDyeCube, cubeFaceDir(face, vec2(tc12.x, tc0.y)), 0.0);
  vec4 t2 = textureLod(uDyeCube, cubeFaceDir(face, tc12), 0.0);
  vec4 t3 = textureLod(uDyeCube, cubeFaceDir(face, vec2(tc12.x, tc3.y)), 0.0);
  vec4 t4 = textureLod(uDyeCube, cubeFaceDir(face, vec2(tc3.x, tc12.y)), 0.0);
  vec4 crisp = (s0 * t0 + s1 * t1 + s2 * t2 + s3 * t3 + s4 * t4) / max(1e-5, s0 + s1 + s2 + s3 + s4);
  vec4 nbMin = min(t2, min(min(t0, t4), min(t1, t3)));
  vec4 nbMax = max(t2, max(max(t0, t4), max(t1, t3)));
  vec4 nbAvg = 0.25 * (t0 + t1 + t3 + t4);
  float sharp = mix(0.24, 0.50, smoothstep(0.75, 2.2, ppt));
  crisp = clamp(crisp + sharp * (t2 - nbAvg), nbMin, nbMax);
  return clamp(crisp, vec4(0.0), vec4(1.0));
}
float spherePpt(vec3 pWorld) {
  vec3 ap = abs(pWorld);
  float m = max(ap.x, max(ap.y, ap.z));
  float angTexel = (2.0 / max(1.0, uDyeFaceRes)) * m;
  float dp = length(fwidth(pWorld)) * 0.70710678;
  return angTexel / max(1e-5, dp);
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec3 ground = uDark > 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973);
  int taps = uOpen > 0.0 ? min(uTaps, 16) : 0;
  float ph = taps > 1 ? tapPhase() : 0.0;
  float tentT = uOpen > 1.25 ? 0.5 * uOpen : uOpen;

  float rimCov = 1.0;
  float rimSoft = 1.0;
  float specMask = 1.0;
  float globeShade = 1.0;
  float ppt = 1.0;
  vec4 dye = vec4(0.0);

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
    vec3 pScreen = vec3(uvDisk, sqrt(max(0.0, 1.0 - r2)));
    vec3 pWorld = normalize(uPicToDom * pScreen);
    if (taps > 1) {
      vec3 pBefore = normalize(uPicToDomPrev * pScreen);
      float cTh = clamp(dot(pWorld, pBefore), -1.0, 1.0);
      vec3 dVec = pBefore - cTh * pWorld;
      float sTh = length(dVec);
      float th = atan(sTh, cTh);
      vec3 tanDir = sTh > 1e-5 ? (dVec / sTh) : vec3(0.0);
      float wSum = 0.0;
      float invT = 1.0 / float(taps);
      for (int j = 0; j < 16; j++) {
        if (j >= taps) break;
        float s = (float(j) + ph) * invT;
        float u = -0.5 + 2.0 * s;
        float w = max(0.02, 1.0 - abs(u - 0.5));
        float ang = th * (u * tentT);
        vec3 dir = sTh > 1e-5 ? normalize(cos(ang) * pWorld + sin(ang) * tanDir) : pWorld;
        dye += w * textureLod(uDyeCube, dir, 0.0);
        wSum += w;
      }
      dye /= max(1e-5, wSum);
    } else {
      ppt = spherePpt(pWorld);
      dye = sampleCubeCrisp(pWorld, ppt);
    }
    globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
  } else if (uSphereChart == 1) {
    vec2 uv = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    float r2 = dot(uv, uv);
    vec3 pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
    vec3 pWorld = normalize(uPicToDom * pScreen);
    if (taps > 1) {
      vec3 pBefore = normalize(uPicToDomPrev * pScreen);
      float cTh = clamp(dot(pWorld, pBefore), -1.0, 1.0);
      vec3 dVec = pBefore - cTh * pWorld;
      float sTh = length(dVec);
      float th = atan(sTh, cTh);
      vec3 tanDir = sTh > 1e-5 ? (dVec / sTh) : vec3(0.0);
      float wSum = 0.0;
      float invT = 1.0 / float(taps);
      for (int j = 0; j < 16; j++) {
        if (j >= taps) break;
        float s = (float(j) + ph) * invT;
        float u = -0.5 + 2.0 * s;
        float w = max(0.02, 1.0 - abs(u - 0.5));
        float ang = th * (u * tentT);
        vec3 dir = sTh > 1e-5 ? normalize(cos(ang) * pWorld + sin(ang) * tanDir) : pWorld;
        dye += w * textureLod(uDyeCube, dir, 0.0);
        wSum += w;
      }
      dye /= max(1e-5, wSum);
    } else {
      ppt = spherePpt(pWorld);
      dye = sampleCubeCrisp(pWorld, ppt);
    }
  } else {
    vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    if (taps > 1) {
      float wSum = 0.0;
      float invT = 1.0 / float(taps);
      for (int j = 0; j < 16; j++) {
        if (j >= taps) break;
        float s = (float(j) + ph) * invT;
        float u = -0.5 + 2.0 * s;
        float w = max(0.02, 1.0 - abs(u - 0.5));
        float f = u * tentT;
        vec3 pSc = peirceToS2Fast(baseZ - mix(uPeircePan, uPeircePanPrev, f), uPeirceLut, uUsePeirceLut);
        vec3 pW = normalize(mix(uPicToDom * pSc, uPicToDomPrev * pSc, f));
        dye += w * textureLod(uDyeCube, pW, 0.0);
        wSum += w;
      }
      dye /= max(1e-5, wSum);
    } else {
      vec3 pWorld = normalize(uPicToDom * peirceToS2Fast(baseZ - uPeircePan, uPeirceLut, uUsePeirceLut));
      ppt = spherePpt(pWorld);
      dye = sampleCubeCrisp(pWorld, ppt);
    }
  }

  dye = clamp(dye, vec4(0.0), vec4(1.0));
  float inkAmt = clamp(dye.a, 0.0, 1.0);
  float relief = max(dot(dye.rgb, vec3(0.299, 0.587, 0.114)), inkAmt * 0.35);
  float dx = dFdx(relief);
  float dy = dFdy(relief);
  vec3 groundShaded = ground * globeShade;
  vec3 col = groundShaded;
  if (inkAmt > 1e-4) {
    vec3 inkCol = clamp(dye.rgb / inkAmt, 0.0, 1.0);
    float lum = dot(inkCol, vec3(0.299, 0.587, 0.114));
    vec3 nrm = normalize(vec3(-dx * 18.0, dy * 18.0, 1.0));
    float ndl = max(0.0, dot(nrm, vec3(0.38832158, 0.56090895, 0.73349632)));
    float s2 = ndl * ndl;
    float s4 = s2 * s2;
    float s8 = s4 * s4;
    float spec = s8 * s8 * s2 * specMask;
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
  }

  col = mix(groundShaded, col, rimSoft);
  o = vec4(col * rimCov, rimCov);
}`;

export const SPHERE_FLUID_SHADERS = Object.freeze({
  QUAD_VS,
  BAKE_FOLD_FS,
  SPLAT_VEL_FS,
  SPLAT_DYE_FS,
  SYNC_VEL_FS,
  SYNC_DYE_FS,
  CURL_FS,
  VORTICITY_FS,
  DIVERGENCE_FS,
  PRESSURE_FS,
  GRAD_SUB_FS,
  ADVECT_VEL_FS,
  ADVECT_DYE_FS,
  MACCORMACK_DYE_FS,
  SEEP_DYE_FS,
  DISPLAY_FS,
  maxSplatCopies: MAX_SPHERE_SPLAT_COPIES,
  maxGroup: MAX_SPHERE_GROUP,
});

export const TENT_PASS1_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uDyeCube;
uniform mat3 uStartCan;
uniform mat3 uStepCan;
uniform int uTaps;
uniform vec2 uDstInv;
uniform float uRmax;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uDstInv;
  float rMax = uRmax > 0.01 ? uRmax : 2.0;
  vec2 s = (uv * 2.0 - 1.0) * rMax;
  float r2 = dot(s, s);
  float inv1 = 1.0 / (1.0 + r2);
  vec3 pScreen = vec3(2.0 * s * inv1, (1.0 - r2) * inv1);
  vec3 q = uStartCan * pScreen;
  vec4 acc = vec4(0.0);
  for (int j = 0; j < 14; j++) {
    if (j >= uTaps) break;
    acc += textureLod(uDyeCube, q, 0.0);
    q = uStepCan * q;
  }
  o = acc / float(max(1, uTaps));
}`;

export const TENT_PASS2_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTmp;
uniform samplerCube uDyeCube;
uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform mat3 uPicToDom;
uniform mat3 uStartRot;
uniform mat3 uStepRot;
uniform int uTaps;
uniform float uDark;
uniform float uInvSpan;
out vec4 o;
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec3 ground = uDark > 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973);
  float rimCov = 1.0;
  float rimSoft = 1.0;
  float specMask = 1.0;
  float globeShade = 1.0;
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
  } else {
    vec2 uv = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    float r2 = dot(uv, uv);
    pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
  }
  vec3 pj = uStartRot * pScreen;
  vec4 acc = vec4(0.0);
  float invSpan = uInvSpan > 0.001 ? uInvSpan : 0.25;
  for (int j = 0; j < 14; j++) {
    if (j >= uTaps) break;
    float den = 1.0 + pj.z;
    if (den > 0.56) {
      vec2 s = pj.xy / den;
      vec2 uvTmp = 0.5 + s * invSpan;
      if (uvTmp.x >= 0.002 && uvTmp.x <= 0.998 && uvTmp.y >= 0.002 && uvTmp.y <= 0.998) {
        acc += textureLod(uTmp, uvTmp, 0.0);
      } else {
        acc += textureLod(uDyeCube, uPicToDom * pj, 0.0);
      }
    } else {
      acc += textureLod(uDyeCube, uPicToDom * pj, 0.0);
    }
    pj = uStepRot * pj;
  }
  vec4 dye = clamp(acc / float(max(1, uTaps)), vec4(0.0), vec4(1.0));
  float inkAmt = clamp(dye.a, 0.0, 1.0);
  float relief = max(dot(dye.rgb, vec3(0.299, 0.587, 0.114)), inkAmt * 0.35);
  float dx = dFdx(relief);
  float dy = dFdy(relief);
  vec3 groundShaded = ground * globeShade;
  vec3 col = groundShaded;
  if (inkAmt > 1e-4) {
    vec3 inkCol = clamp(dye.rgb / inkAmt, 0.0, 1.0);
    float lum = dot(inkCol, vec3(0.299, 0.587, 0.114));
    vec3 nrm = normalize(vec3(-dx * 18.0, dy * 18.0, 1.0));
    float ndl = max(0.0, dot(nrm, vec3(0.38832158, 0.56090895, 0.73349632)));
    float s2 = ndl * ndl;
    float s4 = s2 * s2;
    float s8 = s4 * s4;
    float spec = s8 * s8 * s2 * specMask;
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
  }
  col = mix(groundShaded, col, rimSoft);
  o = vec4(col * rimCov, rimCov);
}`;

const MRT_SHADER_SPECS = {
  BAKE_FOLD_FS: BAKE_FOLD_SPEC,
  SPLAT_VEL_FS: SPLAT_VEL_SPEC,
  SPLAT_DYE_FS: SPLAT_DYE_SPEC,
  SYNC_VEL_FS: SYNC_VEL_SPEC,
  SYNC_DYE_FS: SYNC_DYE_SPEC,
  CURL_FS: CURL_SPEC,
  VORTICITY_FS: VORTICITY_SPEC,
  DIVERGENCE_FS: DIVERGENCE_SPEC,
  PRESSURE_FS: PRESSURE_SPEC,
  GRAD_SUB_FS: GRAD_SUB_SPEC,
  ADVECT_VEL_FS: ADVECT_VEL_SPEC,
  ADVECT_DYE_FS: ADVECT_DYE_SPEC,
  MACCORMACK_DYE_FS: MACCORMACK_DYE_SPEC,
  SEEP_DYE_FS: SEEP_DYE_SPEC,
};

/** Build the MRT-variant source for a named shader (exported for unit tests). */
export function buildSphereMrtShader(name, mrtWidth = 6) {
  const spec = MRT_SHADER_SPECS[name];
  return spec ? buildFaceShader(spec, mrtWidth) : null;
}
