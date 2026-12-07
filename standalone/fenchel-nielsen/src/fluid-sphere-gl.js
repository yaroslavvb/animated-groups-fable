// fluid-sphere-gl.js — Dedicated sphere-first WebGL2 cubemap Navier-Stokes fluid solver
// and renderer for S^2 and all finite spherical orbifolds G subset O(3).
//
// Stores 3D extrinsic tangent velocity v in T_p S^2 subset R^3 on seamless hardware-filtered
// RGBA16F cubemaps (zero poles, zero chart singularities, zero Christoffel terms), uses
// isotropic 4-point geodesic stencils everywhere on S^2, solves pressure on the full sphere
// via damped Jacobi (no mirror-copy freeze), and enforces orbifold symmetry G via GPU-baked
// per-face fold LUTs with exact mirror/cone stabilizer projection.
//
// Performance architecture:
//   - WebGL2 MRT (fluid.sphereMrt): attaches all 6 cubemap faces to COLOR_ATTACHMENT0..5 of a
//     single framebuffer (or 2x3 faces when MAX_DRAW_BUFFERS is 3..5, falling back cleanly to 6x1
//     when MRT/2D_ARRAY is absent) and stores fold LUTs in a 6-layer TEXTURE_2D_ARRAY, reducing
//     6 separate FBO binds + draws per pass down to 1.
//   - Pass fusion (fluid.fusePasses): fuses syncVel into advectVel, syncDye into advectDye, and
//     macCormack + seep + syncDye into a single 512x512 dye pass, plus dense 8-packet/64-copy
//     splat batching.

import { defineFlag, flag } from './flags.js';
import { readGlRenderer, classifyGpu } from './governor.js';
import { sphereChartGeom, PEIRCE_GLSL, PEIRCE_LUT_GLSL, createPeirceLut, PEIRCE_TILE, PEIRCE_PERIOD } from './sphere-chart.js';

defineFlag('fluid.sphereMrt', true, { desc: 'Render all 6 sphere cubemap faces in 1 WebGL2 MRT drawBuffers pass instead of 6 separate FBO binds' });
defineFlag('fluid.sphereDyeMrt', 0, { type: 'number', desc: 'Override MRT width (0=auto, 1, 3, or 6) for 512x512 sphere dye passes' });
defineFlag('fluid.fusePasses', true, { desc: 'Fuse clearP and fold-LUT symmetry sync passes into simulation shaders' });

export const MAX_SPHERE_SPLAT_COPIES = 12;
export const MAX_SPHERE_SPLAT_BATCH = 8;
export const MAX_SPHERE_BATCH_COPIES = 64;
export const MAX_SPHERE_GROUP = 512;

export const SPHERE_SIM_RES_DESKTOP = 96;
export const SPHERE_SIM_RES_PHONE = 64;
export const SPHERE_DYE_RES_DESKTOP = 512;
export const SPHERE_DYE_RES_PHONE = 256;

const PRESSURE_OMEGA = 0.85;

const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const SPHERE_DISPLAY_VS = `#version 300 es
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
const SPHERE_CUBE_GLSL = `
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

const GROUP_GLSL = `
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
function buildFaceShader({ uniforms, helpers = '', evalBody, usesFold = false }, mrtWidth = 1) {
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

const BAKE_FOLD_SPEC = {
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
const BAKE_FOLD_DYE_SPEC = {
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

const SPLAT_VEL_SPEC = {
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

const SPLAT_DYE_SPEC = {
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

const SYNC_VEL_SPEC = {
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

const SYNC_DYE_SPEC = {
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

const CURL_SPEC = {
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

const VORTICITY_SPEC = {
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

const DIVERGENCE_SPEC = {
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

const PRESSURE_SPEC = {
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

const GRAD_SUB_SPEC = {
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

const ADVECT_VEL_SPEC = {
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

const ADVECT_DYE_SPEC = {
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

const MACCORMACK_DYE_SPEC = {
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

const SEEP_DYE_SPEC = {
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

const BAKE_FOLD_FS = buildFaceShader(BAKE_FOLD_SPEC, 1);
const BAKE_FOLD_DYE_FS = buildFaceShader(BAKE_FOLD_DYE_SPEC, 1);
const SPLAT_VEL_FS = buildFaceShader(SPLAT_VEL_SPEC, 1);
const SPLAT_DYE_FS = buildFaceShader(SPLAT_DYE_SPEC, 1);
const SYNC_VEL_FS = buildFaceShader(SYNC_VEL_SPEC, 1);
const SYNC_DYE_FS = buildFaceShader(SYNC_DYE_SPEC, 1);
const CURL_FS = buildFaceShader(CURL_SPEC, 1);
const VORTICITY_FS = buildFaceShader(VORTICITY_SPEC, 1);
const DIVERGENCE_FS = buildFaceShader(DIVERGENCE_SPEC, 1);
const PRESSURE_FS = buildFaceShader(PRESSURE_SPEC, 1);
const GRAD_SUB_FS = buildFaceShader(GRAD_SUB_SPEC, 1);
const ADVECT_VEL_FS = buildFaceShader(ADVECT_VEL_SPEC, 1);
const ADVECT_DYE_FS = buildFaceShader(ADVECT_DYE_SPEC, 1);
const MACCORMACK_DYE_FS = buildFaceShader(MACCORMACK_DYE_SPEC, 1);
const SEEP_DYE_FS = buildFaceShader(SEEP_DYE_SPEC, 1);

const DISPLAY_FS = `#version 300 es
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

const TENT_PASS1_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uDyeCube;
uniform mat3 uStartCan;
uniform mat3 uStepCan;
uniform int uTaps;
uniform vec2 uDstInv;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uDstInv;
  vec2 s = (uv * 2.0 - 1.0) * 2.0;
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

const TENT_PASS2_FS = `#version 300 es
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
  const float invSpan = 0.25;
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

/** Build the MRT-variant source for a named shader (exported for unit tests). */
export function buildSphereMrtShader(name, mrtWidth = 6) {
  const specs = {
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
  const spec = specs[name];
  return spec ? buildFaceShader(spec, mrtWidth) : null;
}

/** Pure JS reference of GLES 3.0 cubemap face direction for unit tests and verification. */
export function cubeDirJS(face, u, v) {
  const sx = u * 2 - 1;
  const sy = v * 2 - 1;
  let x, y, z;
  if (face === 0) { x = 1; y = -sy; z = -sx; }
  else if (face === 1) { x = -1; y = -sy; z = sx; }
  else if (face === 2) { x = sx; y = 1; z = sy; }
  else if (face === 3) { x = sx; y = -1; z = -sy; }
  else if (face === 4) { x = sx; y = -sy; z = 1; }
  else { x = -sx; y = -sy; z = -1; }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function det3(M) {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

function toColMajor3(M, out) {
  out[0] = M[0]; out[1] = M[3]; out[2] = M[6];
  out[3] = M[1]; out[4] = M[4]; out[5] = M[7];
  out[6] = M[2]; out[7] = M[5]; out[8] = M[8];
  return out;
}

function mul3(A, B) {
  return [
    A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
    A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
    A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
  ];
}

function expSO3(ux, uy, uz, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const t = 1 - c;
  return [
    c + t * ux * ux, t * ux * uy - s * uz, t * ux * uz + s * uy,
    t * uy * ux + s * uz, c + t * uy * uy, t * uy * uz - s * ux,
    t * uz * ux - s * uy, t * uz * uy + s * ux, c + t * uz * uz,
  ];
}

function chooseSphereFluidTentPlan(travelPx, lowBlur = false) {
  if (!(travelPx >= 0.35)) return null;
  if (lowBlur) {
    const n1 = travelPx >= 14 ? 7 : 5;
    return { n1, n2: n1 + 1 };
  }
  let n1 = 5;
  if (travelPx >= 18) n1 = 11;
  else if (travelPx >= 9) n1 = 9;
  else if (travelPx >= 4) n1 = 7;
  return { n1, n2: n1 + 1 };
}

export function createSphereFluidGL(gl, { isPhone = false, isTouch = false, gpuClass = undefined, highResTouch = undefined, emptyVao = null, perf = null } = {}) {
  const BASE_SIM_RES = isPhone ? SPHERE_SIM_RES_PHONE : SPHERE_SIM_RES_DESKTOP;
  let SIM_RES = BASE_SIM_RES;
  const DYE_RES = isPhone ? SPHERE_DYE_RES_PHONE : SPHERE_DYE_RES_DESKTOP;
  const glGpuClass = gpuClass || classifyGpu(readGlRenderer(gl), { isPhone, isTouch: isTouch || isPhone }).gpuClass;
  const parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');
  const isHighResTouch = highResTouch !== undefined
    ? !!highResTouch
    : !!(isTouch && !isPhone && (
      typeof window === 'undefined'
      || ((window.innerWidth || 1024) * (window.innerHeight || 1024) * Math.min(2, window.devicePixelRatio || 1) ** 2 > 2e6)
    ));
  const PRESSURE_ITERS = isPhone ? 12 : (isHighResTouch ? 10 : 14);

  let perfHooks = perf || null;
  let lastFbo = null;

  const splatQBuf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);
  const splatV3Buf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);
  const pktRangeBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 4);
  const pktColorBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 3);
  const mat3Scratch = new Float32Array(9);

  function countPass() {
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  function compileProgram(vsSrc, fsSrc) {
    return compileProgramBatch([[vsSrc, fsSrc]])[0];
  }

  function stageProgramBatch(specs) {
    return specs.map(([vsSrc, fsSrc]) => {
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
      return { prog, vs, fs };
    });
  }

  function linkStagedItem(st) {
    const { prog, vs, fs } = st;
    const linked = gl.getProgramParameter(prog, gl.LINK_STATUS);
    if (!linked) {
      const vsOk = gl.getShaderParameter(vs, gl.COMPILE_STATUS);
      const fsOk = gl.getShaderParameter(fs, gl.COMPILE_STATUS);
      const msg = !vsOk ? (gl.getShaderInfoLog(vs) || 'sphere vs compile error')
        : !fsOk ? (gl.getShaderInfoLog(fs) || 'sphere fs compile error')
        : (gl.getProgramInfoLog(prog) || 'sphere link error');
      throw new Error(msg);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    st.vs = null;
    st.fs = null;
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

  function cleanupStagedBatch(staged) {
    if (!staged) return;
    for (const st of staged) {
      if (!st) continue;
      if (st.vs) { try { gl.deleteShader(st.vs); } catch { /* ignore */ } }
      if (st.fs) { try { gl.deleteShader(st.fs); } catch { /* ignore */ } }
      if (st.prog) { try { gl.deleteProgram(st.prog); } catch { /* ignore */ } }
    }
  }

  // 2-pass parallel batch compiler: submits all compileShader + attachShader + linkProgram calls before
  // querying LINK_STATUS so ANGLE/Metal compiles all shaders concurrently across CPU cores.
  function compileProgramBatch(specs) {
    const staged = stageProgramBatch(specs);
    const out = [];
    try {
      for (let s = 0; s < staged.length; s++) {
        out.push(linkStagedItem(staged[s]));
      }
    } catch (err) {
      cleanupStagedBatch(staged);
      throw err;
    }
    return out;
  }

  function probeCubeFormat(internalFormat, format, type, filter) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    for (let face = 0; face < 6; face++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, internalFormat, 4, 4, 0, format, type, null);
    }
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return ok;
  }

  function probe2DFormat(internalFormat, format, type, filter) {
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

  function probeCubeMrt(facesPerPass, fmt) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    for (let face = 0; face < 6; face++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, fmt.internal, 4, 4, 0, fmt.format, fmt.type, null);
    }
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const bufs = [];
    for (let k = 0; k < facesPerPass; k++) {
      const att = gl.COLOR_ATTACHMENT0 + k;
      gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_CUBE_MAP_POSITIVE_X + k, tex, 0);
      bufs.push(att);
    }
    gl.drawBuffers(bufs);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return ok;
  }

  function probeArrayMrt(facesPerPass, fmt) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, fmt.internal, 4, 4, 6, 0, fmt.format, fmt.type, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const bufs = [];
    for (let k = 0; k < facesPerPass; k++) {
      const att = gl.COLOR_ATTACHMENT0 + k;
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, att, tex, 0, k);
      bufs.push(att);
    }
    gl.drawBuffers(bufs);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return ok;
  }

  const rgba16f = probeCubeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
  const r16f = rgba16f && probeCubeFormat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR);
  const rgba32f2D = probe2DFormat(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
  const rgba16f2D = probe2DFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);
  const r16f2D = rgba16f2D && probe2DFormat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.NEAREST);

  const vecFmt = rgba16f
    ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }
    : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR };
  const scalarFmt = r16f
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, filter: gl.LINEAR }
    : vecFmt;
  const scalarNearestFmt = r16f
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, filter: gl.NEAREST }
    : { ...vecFmt, filter: gl.NEAREST };
  // Keep 32-bit exact mirror normals on tiny 96x96x6 foldSim (884 KB), while packing 512x512x6 foldDye
  // (integer group index 0..511, exact in FP16) into R16F (3.1 MB instead of 25.2 MB — 8x less DRAM traffic!).
  const foldSimFmt = rgba32f2D
    ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT }
    : rgba16f2D
      ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
      : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
  const foldDyeFmt = r16f2D
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT }
    : foldSimFmt;

  // Probe WebGL2 MRT capability (6 faces in 1 pass when >= 6, else 2x3 when >= 3, else 6x1 fallback).
  // Decouple one-time fold-LUT baking width (RGBA32F x 6 = 96 B/px exceeds 64 B/px tile memory on
  // Apple7/M1/iPad/iPhone Metal GPUs!) from per-frame sim MRT width (RGBA16F x 6 = 48 B/px <= 64 B/px).
  let hwMrtWidth = 1;
  let foldSimArrMrtW = 1;
  let foldDyeArrMrtW = 1;
  const hasMrtApi = typeof gl.drawBuffers === 'function'
    && typeof gl.getParameter === 'function'
    && typeof gl.texImage3D === 'function'
    && typeof gl.framebufferTextureLayer === 'function'
    && gl.TEXTURE_2D_ARRAY !== undefined
    && gl.MAX_DRAW_BUFFERS !== undefined
    && gl.MAX_COLOR_ATTACHMENTS !== undefined;
  if (hasMrtApi) {
    const maxDraw = gl.getParameter(gl.MAX_DRAW_BUFFERS) || 0;
    const maxAtt = gl.getParameter(gl.MAX_COLOR_ATTACHMENTS) || 0;
    const cap = Math.min(maxDraw, maxAtt);
    const probeArrWidth = (fmt, maxW) => {
      if (maxW >= 6 && probeArrayMrt(6, fmt)) return 6;
      if (maxW >= 3 && probeArrayMrt(3, fmt)) return 3;
      if (probeArrayMrt(1, fmt)) return 1;
      return 0;
    };
    if (cap >= 6 && probeCubeMrt(6, vecFmt) && probeCubeMrt(6, scalarFmt)) {
      const fsW = probeArrWidth(foldSimFmt, 6);
      const fdW = probeArrWidth(foldDyeFmt, 6);
      if (fsW > 0 && fdW > 0) {
        hwMrtWidth = 6;
        foldSimArrMrtW = fsW;
        foldDyeArrMrtW = fdW;
      }
    }
    if (hwMrtWidth === 1 && cap >= 3 && probeCubeMrt(3, vecFmt) && probeCubeMrt(3, scalarFmt)) {
      const fsW = probeArrWidth(foldSimFmt, 3);
      const fdW = probeArrWidth(foldDyeFmt, 3);
      if (fsW > 0 && fdW > 0) {
        hwMrtWidth = 3;
        foldSimArrMrtW = fsW;
        foldDyeArrMrtW = fdW;
      }
    }
  }

  function currentMrtWidth() {
    return (hwMrtWidth > 1 && flag('fluid.sphereMrt') !== false) ? hwMrtWidth : 1;
  }

  function currentDyeMrtWidth(simMrtW = currentMrtWidth()) {
    if (simMrtW === 1) return 1;
    const ov = Number(flag('fluid.sphereDyeMrt')) || 0;
    if (ov === 1) return 1;
    if (ov === 3 && hwMrtWidth >= 3) return 3;
    if (ov === 6 && hwMrtWidth >= 6) return 6;
    // On TBDR GPUs (Apple Metal, Mali, PowerVR), 3x RGBA16F = 24 B/px fits in the fast 32 B/px tile tier
    // (6x RGBA16F = 48 B/px spills tile memory & doubles register pressure at 512x512).
    return simMrtW === 6 ? 3 : simMrtW;
  }

  function createCubeFbo(res, fmt, alsoMrt3 = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (gl.TEXTURE_WRAP_R !== undefined) {
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    }
    // Allocate all 6 faces before attaching/clearing FBOs so the cubemap is cube-complete.
    for (let face = 0; face < 6; face++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, fmt.internal, res, res, 0, fmt.format, fmt.type, null);
    }
    const fbos = new Array(6);
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, res, res);
    for (let face = 0; face < 6; face++) {
      const target = gl.TEXTURE_CUBE_MAP_POSITIVE_X + face;
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, target, tex, 0);
      if (hwMrtWidth === 1) gl.clear(gl.COLOR_BUFFER_BIT);
      fbos[face] = fbo;
    }
    let mrtFbos = null;
    if (hwMrtWidth > 1) {
      const passes = 6 / hwMrtWidth;
      mrtFbos = new Array(passes);
      for (let p = 0; p < passes; p++) {
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        const bufs = [];
        for (let k = 0; k < hwMrtWidth; k++) {
          const att = gl.COLOR_ATTACHMENT0 + k;
          gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_CUBE_MAP_POSITIVE_X + p * hwMrtWidth + k, tex, 0);
          bufs.push(att);
        }
        gl.drawBuffers(bufs);
        gl.clear(gl.COLOR_BUFFER_BIT);
        mrtFbos[p] = fbo;
      }
    }
    let mrt3Fbos = null;
    if (alsoMrt3 && hwMrtWidth === 6) {
      mrt3Fbos = new Array(2);
      for (let p = 0; p < 2; p++) {
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        const bufs = [];
        for (let k = 0; k < 3; k++) {
          const att = gl.COLOR_ATTACHMENT0 + k;
          gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_CUBE_MAP_POSITIVE_X + p * 3 + k, tex, 0);
          bufs.push(att);
        }
        gl.drawBuffers(bufs);
        mrt3Fbos[p] = fbo;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    return {
      tex,
      fbos,
      mrtFbos,
      mrt3Fbos,
      res,
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
        return unit;
      },
    };
  }

  function createDoubleCubeFbo(res, fmt, alsoMrt3 = false) {
    let a = createCubeFbo(res, fmt, alsoMrt3);
    let b = createCubeFbo(res, fmt, alsoMrt3);
    return {
      res,
      get read() { return a; },
      get write() { return b; },
      swap() { const t = a; a = b; b = t; },
    };
  }

  function createFace2DFbos(res, fmt) {
    const faces = new Array(6);
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, res, res);
    for (let face = 0; face < 6; face++) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, res, res, 0, fmt.format, fmt.type, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      faces[face] = {
        tex,
        fbo,
        res,
        attach(unit) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          return unit;
        },
      };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return faces;
  }

  function createFaceArrayFbo(res, fmt, bakeMrtW = hwMrtWidth) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, fmt.internal, res, res, 6, 0, fmt.format, fmt.type, null);
    const passes = 6 / bakeMrtW;
    const mrtFbos = new Array(passes);
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, res, res);
    for (let p = 0; p < passes; p++) {
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      const bufs = [];
      for (let k = 0; k < bakeMrtW; k++) {
        const att = gl.COLOR_ATTACHMENT0 + k;
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, att, tex, 0, p * bakeMrtW + k);
        bufs.push(att);
      }
      gl.drawBuffers(bufs);
      gl.clear(gl.COLOR_BUFFER_BIT);
      mrtFbos[p] = fbo;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    return {
      tex,
      mrtFbos,
      bakeMrtW,
      res,
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
        return unit;
      },
    };
  }

  const formatName = rgba16f ? (r16f ? 'R16F/RGBA16F' : 'RGBA16F') : 'RGBA8';

  const simProgSets = { 1: null, 3: null, 6: null };
  const dyeProgSets = { 1: null, 3: null, 6: null };
  const extraBakeFoldProgs = { 1: null, 3: null, 6: null };
  const extraBakeFoldDyeProgs = { 1: null, 3: null, 6: null };
  function getBakeFoldProg(w) {
    if (simProgSets[w] && simProgSets[w].bakeFoldP) return simProgSets[w].bakeFoldP;
    if (!extraBakeFoldProgs[w]) {
      extraBakeFoldProgs[w] = compileProgram(QUAD_VS, w === 1 ? BAKE_FOLD_FS : buildFaceShader(BAKE_FOLD_SPEC, w));
    }
    return extraBakeFoldProgs[w];
  }
  function getBakeFoldDyeProg(w) {
    if (!extraBakeFoldDyeProgs[w]) {
      extraBakeFoldDyeProgs[w] = compileProgram(QUAD_VS, w === 1 ? BAKE_FOLD_DYE_FS : buildFaceShader(BAKE_FOLD_DYE_SPEC, w));
    }
    return extraBakeFoldDyeProgs[w];
  }
  function makeSimSetFromCompiled(w, progs) {
    const set = {
      bakeFoldP: progs[0],
      splatVelP: progs[1],
      syncVelP: progs[2],
      curlP: progs[3],
      vorticityP: progs[4],
      divP: progs[5],
      pressureP: progs[6],
      gradSubP: progs[7],
      advectVelP: progs[8],
    };
    simProgSets[w] = set;
    return set;
  }
  function makeDyeSetFromCompiled(w, progs) {
    let _syncDyeP = null;
    let _seepDyeP = null;
    const set = {
      splatDyeP: progs[0],
      advectDyeP: progs[1],
      macCormackDyeP: progs[2],
      get syncDyeP() {
        if (!_syncDyeP) _syncDyeP = compileProgram(QUAD_VS, w === 1 ? SYNC_DYE_FS : buildFaceShader(SYNC_DYE_SPEC, w));
        return _syncDyeP;
      },
      get seepDyeP() {
        if (!_seepDyeP) _seepDyeP = compileProgram(QUAD_VS, w === 1 ? SEEP_DYE_FS : buildFaceShader(SEEP_DYE_SPEC, w));
        return _seepDyeP;
      },
      _lazy() { return [_syncDyeP, _seepDyeP].filter(Boolean); },
    };
    dyeProgSets[w] = set;
    return set;
  }
  function simSpecsFor(w) {
    const fs = (spec, fallback1) => (w === 1 ? fallback1 : buildFaceShader(spec, w));
    return [
      [QUAD_VS, fs(BAKE_FOLD_SPEC, BAKE_FOLD_FS)],
      [QUAD_VS, fs(SPLAT_VEL_SPEC, SPLAT_VEL_FS)],
      [QUAD_VS, fs(SYNC_VEL_SPEC, SYNC_VEL_FS)],
      [QUAD_VS, fs(CURL_SPEC, CURL_FS)],
      [QUAD_VS, fs(VORTICITY_SPEC, VORTICITY_FS)],
      [QUAD_VS, fs(DIVERGENCE_SPEC, DIVERGENCE_FS)],
      [QUAD_VS, fs(PRESSURE_SPEC, PRESSURE_FS)],
      [QUAD_VS, fs(GRAD_SUB_SPEC, GRAD_SUB_FS)],
      [QUAD_VS, fs(ADVECT_VEL_SPEC, ADVECT_VEL_FS)],
    ];
  }
  function dyeSpecsFor(w) {
    const fs = (spec, fallback1) => (w === 1 ? fallback1 : buildFaceShader(spec, w));
    return [
      [QUAD_VS, fs(SPLAT_DYE_SPEC, SPLAT_DYE_FS)],
      [QUAD_VS, fs(ADVECT_DYE_SPEC, ADVECT_DYE_FS)],
      [QUAD_VS, fs(MACCORMACK_DYE_SPEC, MACCORMACK_DYE_FS)],
    ];
  }
  function getSimProgs(w) {
    if (simProgSets[w]) return simProgSets[w];
    return makeSimSetFromCompiled(w, compileProgramBatch(simSpecsFor(w)));
  }
  function getDyeProgs(w) {
    if (dyeProgSets[w]) return dyeProgSets[w];
    return makeDyeSetFromCompiled(w, compileProgramBatch(dyeSpecsFor(w)));
  }

  // Compile all active initial programs + display shader in ONE parallel batch (lazy-compiling syncDye/seepDye only if unfused).
  let displayP;
  {
    const initSimW = currentMrtWidth();
    const initDyeW = currentDyeMrtWidth(initSimW);
    const bakeSimW = initSimW > 1 ? foldSimArrMrtW : 1;
    const bakeDyeW = initSimW > 1 ? foldDyeArrMrtW : 1;
    const batchSpecs = [
      ...simSpecsFor(initSimW),
      ...dyeSpecsFor(initDyeW),
      [SPHERE_DISPLAY_VS, DISPLAY_FS],
      [QUAD_VS, bakeDyeW === 1 ? BAKE_FOLD_DYE_FS : buildFaceShader(BAKE_FOLD_DYE_SPEC, bakeDyeW)],
    ];
    const needExtraSimBake = bakeSimW !== initSimW;
    if (needExtraSimBake) {
      batchSpecs.push([QUAD_VS, bakeSimW === 1 ? BAKE_FOLD_FS : buildFaceShader(BAKE_FOLD_SPEC, bakeSimW)]);
    }
    const compiled = compileProgramBatch(batchSpecs);
    makeSimSetFromCompiled(initSimW, compiled.slice(0, 9));
    makeDyeSetFromCompiled(initDyeW, compiled.slice(9, 12));
    displayP = compiled[12];
    extraBakeFoldDyeProgs[bakeDyeW] = compiled[13];
    if (needExtraSimBake) extraBakeFoldProgs[bakeSimW] = compiled[14];
  }

  const ownedVao = emptyVao || gl.createVertexArray();
  let peirceLut = null;
  let peirceLutTried = false;
  function ensurePeirceLut() {
    if (peirceLutTried) return peirceLut;
    peirceLutTried = true;
    peirceLut = createPeirceLut(gl, ownedVao);
    return peirceLut;
  }
  let velCube = createDoubleCubeFbo(SIM_RES, vecFmt);
  const dyeCube = createDoubleCubeFbo(DYE_RES, vecFmt, true);
  const dyeTmpCube = createCubeFbo(DYE_RES, vecFmt, true);
  let pressureCube = createDoubleCubeFbo(SIM_RES, scalarFmt);
  let divCube = createCubeFbo(SIM_RES, scalarNearestFmt);
  let curlCube = createCubeFbo(SIM_RES, scalarFmt);

  function deleteCube(c) {
    if (!c) return;
    for (let i = 0; i < 6; i++) gl.deleteFramebuffer(c.fbos[i]);
    if (c.mrtFbos) for (let i = 0; i < c.mrtFbos.length; i++) gl.deleteFramebuffer(c.mrtFbos[i]);
    if (c.mrt3Fbos) for (let i = 0; i < c.mrt3Fbos.length; i++) gl.deleteFramebuffer(c.mrt3Fbos[i]);
    gl.deleteTexture(c.tex);
  }

  // Pool per-SIM_RES velocity/pressure/div/curl cubemaps so switching between high-order (*532, 160)
  // and low-order (2*2, 96) spherical orbifolds avoids GPU texture delete/reallocate stalls.
  const simPool = new Map();
  simPool.set(SIM_RES, { velCube, pressureCube, divCube, curlCube });

  function setSimRes(wantRes) {
    if (wantRes === SIM_RES) return false;
    SIM_RES = wantRes;
    let entry = simPool.get(SIM_RES);
    if (!entry) {
      entry = {
        velCube: createDoubleCubeFbo(SIM_RES, vecFmt),
        pressureCube: createDoubleCubeFbo(SIM_RES, scalarFmt),
        divCube: createCubeFbo(SIM_RES, scalarNearestFmt),
        curlCube: createCubeFbo(SIM_RES, scalarFmt),
      };
      simPool.set(SIM_RES, entry);
    }
    velCube = entry.velCube;
    pressureCube = entry.pressureCube;
    divCube = entry.divCube;
    curlCube = entry.curlCube;
    if (foldSimFaces) {
      for (const f of foldSimFaces) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
      foldSimFaces = null;
    }
    foldSimArr = null;
    bakedSingleKey = null;
    bakedMrtKey = null;
    lastFbo = null;
    return true;
  }

  // LRU cache of baked MRT fold LUTs & group textures (keyed by `${domain.key}|${SIM_RES}`):
  // ~4 MB per sphere (3.1 MB R16F foldDye + 0.88 MB RGBA32F foldSim) -> 0.0 ms revisits while browsing!
  const MAX_FOLD_CACHE = isPhone ? 2 : 4;
  const mrtFoldCache = new Map();

  function deleteFaceArrayFbo(arr) {
    if (!arr) return;
    for (const fbo of arr.mrtFbos) gl.deleteFramebuffer(fbo);
    gl.deleteTexture(arr.tex);
  }

  // Lazily allocated on first domain with |G| > 1 so bare sphere `1` allocates zero fold LUTs.
  let foldSimFaces = null;
  let foldDyeFaces = null;
  let foldSimArr = null;
  let foldDyeArr = null;
  let groupTex = null;
  let uploadedGroupKey = null;
  let bakedSingleKey = null;
  let bakedMrtKey = null;
  let currentDomain = null;
  let groupSize = 1;
  let idIdx = 0;
  let simTime = 0;
  let surrogateTick = 0;
  let surrogateAccumDt = 0;
  let surrogateSplats = [];
  let tentPass1P = null;
  let tentPass2P = null;
  let tentTmpFbo = null;
  let tentPending = null;
  let tentFailed = false;

  function ensureTentFbo(tmpSide) {
    if (!tentTmpFbo || tentTmpFbo.res !== tmpSide) {
      if (tentTmpFbo) {
        gl.deleteFramebuffer(tentTmpFbo.fbo);
        gl.deleteTexture(tentTmpFbo.tex);
        tentTmpFbo = null;
      }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, vecFmt.internal, tmpSide, tmpSide, 0, vecFmt.format, vecFmt.type, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      tentTmpFbo = {
        fbo,
        tex,
        res: tmpSide,
        attach(unit) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          return unit;
        },
      };
    }
    return tentTmpFbo;
  }

  function warmTentStep(budget = 1) {
    if (tentPass1P && tentPass2P && tentTmpFbo) return true;
    if (tentFailed) return false;
    try {
      if (!tentPending && (!tentPass1P || !tentPass2P)) {
        tentPending = stageProgramBatch([
          [QUAD_VS, TENT_PASS1_FS],
          [SPHERE_DISPLAY_VS, TENT_PASS2_FS],
        ]);
        return false;
      }
      if (tentPending && tentPending.length > 0) {
        const limit = Math.max(1, budget | 0);
        let linked = 0;
        while (tentPending.length > 0 && linked < limit) {
          const item = tentPending[0];
          if (hasParallelCompile && !gl.getProgramParameter(item.prog, parallelExt.COMPLETION_STATUS_KHR)) {
            return false;
          }
          tentPending.shift();
          const compiled = linkStagedItem(item);
          if (!tentPass1P) tentPass1P = compiled;
          else tentPass2P = compiled;
          linked++;
        }
        if (tentPending.length === 0) tentPending = null;
        if (!tentPass1P || !tentPass2P) return false;
        if (budget <= 1) return false;
      }
      if (!tentTmpFbo) ensureTentFbo(isPhone ? 384 : 768);
      return !!(tentPass1P && tentPass2P && tentTmpFbo);
    } catch {
      tentFailed = true;
      cleanupStagedBatch(tentPending);
      tentPending = null;
      tentPass1P = tentPass2P = null;
      return false;
    }
  }

  function ensureTentResources(tmpSide) {
    if (!tentPass1P || !tentPass2P) {
      if (tentFailed) return false;
      const batch = tentPending || stageProgramBatch([
        [QUAD_VS, TENT_PASS1_FS],
        [SPHERE_DISPLAY_VS, TENT_PASS2_FS],
      ]);
      tentPending = null;
      try {
        for (const item of batch) {
          const compiled = linkStagedItem(item);
          if (!tentPass1P) tentPass1P = compiled;
          else tentPass2P = compiled;
        }
      } catch {
        tentFailed = true;
        cleanupStagedBatch(batch);
        tentPass1P = tentPass2P = null;
        return false;
      }
    }
    ensureTentFbo(tmpSide);
    return !!(tentPass1P && tentPass2P && tentTmpFbo);
  }

  function setPassState() {
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(ownedVao);
  }

  function blitCube(cubeTarget, prog, mrtW, foldSrc = null, foldUnit = 1) {
    const res = cubeTarget.res;
    gl.viewport(0, 0, res, res);
    const fboList = mrtW === 3
      ? (cubeTarget.mrt3Fbos || (hwMrtWidth === 3 ? cubeTarget.mrtFbos : null))
      : (mrtW === 6 ? cubeTarget.mrtFbos : null);
    if (mrtW > 1 && fboList) {
      if (foldSrc && prog.u.uFoldArr !== undefined && prog.u.uFoldArr !== null) {
        gl.uniform1i(prog.u.uFoldArr, foldSrc.attach(foldUnit));
      }
      const passes = fboList.length;
      for (let p = 0; p < passes; p++) {
        if (mrtW === 3 && prog.u.uFaceBase !== undefined && prog.u.uFaceBase !== null) {
          gl.uniform1i(prog.u.uFaceBase, p * 3);
        }
        const fbo = fboList[p];
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        lastFbo = fbo;
        countPass();
      }
      return;
    }
    for (let face = 0; face < 6; face++) {
      gl.uniform1i(prog.u.uFace, face);
      if (foldSrc && prog.u.uFoldFace !== undefined && prog.u.uFoldFace !== null) {
        gl.uniform1i(prog.u.uFoldFace, foldSrc[face].attach(foldUnit));
      }
      const fbo = cubeTarget.fbos[face];
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      lastFbo = fbo;
      countPass();
    }
  }

  function clearCube(cube) {
    gl.viewport(0, 0, cube.res, cube.res);
    if (cube.mrtFbos) {
      for (let p = 0; p < cube.mrtFbos.length; p++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, cube.mrtFbos[p]);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      return;
    }
    for (let face = 0; face < 6; face++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, cube.fbos[face]);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  function clearAll() {
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    clearCube(velCube.read);
    clearCube(velCube.write);
    clearCube(dyeCube.read);
    clearCube(dyeCube.write);
    clearCube(dyeTmpCube);
    clearCube(pressureCube.read);
    clearCube(pressureCube.write);
    clearCube(divCube);
    clearCube(curlCube);
    lastFbo = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function ensureGroupTex() {
    if (!groupTex) {
      groupTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, groupTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  function ensureFoldResources(mrtW) {
    ensureGroupTex();
    if (mrtW > 1) {
      if (!foldSimArr) foldSimArr = createFaceArrayFbo(SIM_RES, foldSimFmt, foldSimArrMrtW);
      if (!foldDyeArr) foldDyeArr = createFaceArrayFbo(DYE_RES, foldDyeFmt, foldDyeArrMrtW);
    } else {
      if (!foldSimFaces) foldSimFaces = createFace2DFbos(SIM_RES, foldSimFmt);
      if (!foldDyeFaces) foldDyeFaces = createFace2DFbos(DYE_RES, foldDyeFmt);
    }
  }

  function attachGroupTex(unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, groupTex);
    return unit;
  }

  function bakeGroupAndFolds(domain, mrtW = currentMrtWidth()) {
    const group = Array.isArray(domain.group) && domain.group.length > 0
      ? domain.group
      : [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
    const G = Math.min(MAX_SPHERE_GROUP, group.length);
    groupSize = G;

    if (G <= 1) {
      idIdx = 0;
      return;
    }

    // Fast LRU cache lookup for MRT fold LUTs (eliminates GPU re-bake when browsing between spheres!)
    const cacheKey = `${domain.key}|${SIM_RES}`;
    if (mrtW > 1) {
      const cached = mrtFoldCache.get(cacheKey);
      if (cached) {
        mrtFoldCache.delete(cacheKey);
        mrtFoldCache.set(cacheKey, cached);
        foldSimArr = cached.foldSimArr;
        foldDyeArr = cached.foldDyeArr;
        groupTex = cached.groupTex;
        idIdx = cached.idIdx;
        groupSize = cached.groupSize;
        uploadedGroupKey = domain.key;
        bakedMrtKey = domain.key;
        return;
      }
      // Allocate or reuse evicted slot for this sphere
      let simArr = null, dyeArr = null, gTex = null;
      if (mrtFoldCache.size >= MAX_FOLD_CACHE) {
        const oldK = mrtFoldCache.keys().next().value;
        const old = mrtFoldCache.get(oldK);
        mrtFoldCache.delete(oldK);
        if (old) {
          if (old.foldSimArr && old.foldSimArr.res === SIM_RES) simArr = old.foldSimArr;
          else deleteFaceArrayFbo(old.foldSimArr);
          dyeArr = old.foldDyeArr;
          gTex = old.groupTex;
        }
      }
      if (!simArr) simArr = createFaceArrayFbo(SIM_RES, foldSimFmt, foldSimArrMrtW);
      if (!dyeArr) dyeArr = createFaceArrayFbo(DYE_RES, foldDyeFmt, foldDyeArrMrtW);
      if (!gTex) {
        gTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, gTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      foldSimArr = simArr;
      foldDyeArr = dyeArr;
      groupTex = gTex;
      uploadedGroupKey = null;
    } else {
      ensureFoldResources(mrtW);
      if (bakedSingleKey === domain.key) return;
    }

    if (uploadedGroupKey !== domain.key) {
      uploadedGroupKey = domain.key;
      const p0raw = domain.p0 || [0.17, 0.31, 0.935];
      const p0Len = Math.hypot(p0raw[0], p0raw[1], p0raw[2]) || 1;
      const p0x = p0raw[0] / p0Len, p0y = p0raw[1] / p0Len, p0z = p0raw[2] / p0Len;

      let bestId = 0;
      let bestIdErr = Infinity;
      // 4 texels wide x G rows tall RGBA32F:
      //   x=0: row 0 of g_k, x=1: row 1 of g_k, x=2: row 2 of g_k, x=3: (g_k * p0, det(g_k))
      const gData = new Float32Array(4 * G * 4);
      for (let k = 0; k < G; k++) {
        const g = group[k];
        const err = Math.abs(g[0] - 1) + Math.abs(g[4] - 1) + Math.abs(g[8] - 1)
          + Math.abs(g[1]) + Math.abs(g[2]) + Math.abs(g[3])
          + Math.abs(g[5]) + Math.abs(g[6]) + Math.abs(g[7]);
        if (err < bestIdErr) { bestIdErr = err; bestId = k; }

        const qx = g[0] * p0x + g[1] * p0y + g[2] * p0z;
        const qy = g[3] * p0x + g[4] * p0y + g[5] * p0z;
        const qz = g[6] * p0x + g[7] * p0y + g[8] * p0z;
        const ql = Math.hypot(qx, qy, qz) || 1;
        const d = det3(g) >= 0 ? 1.0 : -1.0;

        const row = k * 16;
        gData[row] = g[0];      gData[row + 1] = g[1];  gData[row + 2] = g[2];  gData[row + 3] = 0.0;
        gData[row + 4] = g[3];  gData[row + 5] = g[4];  gData[row + 6] = g[5];  gData[row + 7] = 0.0;
        gData[row + 8] = g[6];  gData[row + 9] = g[7];  gData[row + 10] = g[8]; gData[row + 11] = 0.0;
        gData[row + 12] = qx / ql;
        gData[row + 13] = qy / ql;
        gData[row + 14] = qz / ql;
        gData[row + 15] = d;
      }
      idIdx = bestId;

      gl.bindTexture(gl.TEXTURE_2D, groupTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, G, 0, gl.RGBA, gl.FLOAT, gData);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }

    setPassState();
    const runBakeArr = (arr, res, isVel) => {
      const bp = isVel ? getBakeFoldProg(arr.bakeMrtW) : getBakeFoldDyeProg(arr.bakeMrtW);
      gl.useProgram(bp.prog);
      gl.uniform1i(bp.u.uGroupTex, attachGroupTex(0));
      gl.uniform1i(bp.u.uGroupSize, G);
      gl.uniform1i(bp.u.uIdIdx, idIdx);
      gl.uniform1i(bp.u.uRes, res);
      if (isVel && bp.u.uIsVel !== undefined && bp.u.uIsVel !== null) gl.uniform1i(bp.u.uIsVel, 1);
      gl.viewport(0, 0, res, res);
      for (let p = 0; p < arr.mrtFbos.length; p++) {
        if (arr.bakeMrtW === 1 && bp.u.uFace !== null) gl.uniform1i(bp.u.uFace, p);
        else if (arr.bakeMrtW === 3 && bp.u.uFaceBase !== null) gl.uniform1i(bp.u.uFaceBase, p * 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, arr.mrtFbos[p]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        countPass();
      }
    };

    if (mrtW > 1) {
      bakedMrtKey = domain.key;
      runBakeArr(foldSimArr, SIM_RES, 1);
      runBakeArr(foldDyeArr, DYE_RES, 0);
      mrtFoldCache.set(cacheKey, { foldSimArr, foldDyeArr, groupTex, idIdx, groupSize: G });
    } else {
      const ps = getSimProgs(1);
      gl.useProgram(ps.bakeFoldP.prog);
      gl.uniform1i(ps.bakeFoldP.u.uGroupTex, attachGroupTex(0));
      gl.uniform1i(ps.bakeFoldP.u.uGroupSize, G);
      gl.uniform1i(ps.bakeFoldP.u.uIdIdx, idIdx);
      bakedSingleKey = domain.key;
      // Bake foldSimFaces[0..5]
      gl.uniform1i(ps.bakeFoldP.u.uRes, SIM_RES);
      gl.uniform1i(ps.bakeFoldP.u.uIsVel, 1);
      gl.viewport(0, 0, SIM_RES, SIM_RES);
      for (let face = 0; face < 6; face++) {
        gl.uniform1i(ps.bakeFoldP.u.uFace, face);
        gl.bindFramebuffer(gl.FRAMEBUFFER, foldSimFaces[face].fbo);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        countPass();
      }
      // Bake foldDyeFaces[0..5] with lean dye-only shader
      const dp = getBakeFoldDyeProg(1);
      gl.useProgram(dp.prog);
      gl.uniform1i(dp.u.uGroupTex, attachGroupTex(0));
      gl.uniform1i(dp.u.uGroupSize, G);
      gl.uniform1i(dp.u.uIdIdx, idIdx);
      gl.uniform1i(dp.u.uRes, DYE_RES);
      gl.viewport(0, 0, DYE_RES, DYE_RES);
      for (let face = 0; face < 6; face++) {
        gl.uniform1i(dp.u.uFace, face);
        gl.bindFramebuffer(gl.FRAMEBUFFER, foldDyeFaces[face].fbo);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        countPass();
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function runSyncVel(ps, mrtW) {
    if (groupSize <= 1) return;
    gl.useProgram(ps.syncVelP.prog);
    gl.uniform1i(ps.syncVelP.u.uVelocity, velCube.read.attach(0));
    gl.uniform1i(ps.syncVelP.u.uGroupTex, attachGroupTex(2));
    gl.uniform1i(ps.syncVelP.u.uIdIdx, idIdx);
    gl.uniform1i(ps.syncVelP.u.uRes, SIM_RES);
    blitCube(velCube.write, ps.syncVelP, mrtW, mrtW > 1 ? foldSimArr : foldSimFaces, 1);
    velCube.swap();
  }

  function runSyncDye(srcCube, dstCube, ps, mrtW) {
    if (groupSize <= 1) return;
    gl.useProgram(ps.syncDyeP.prog);
    gl.uniform1i(ps.syncDyeP.u.uDye, srcCube.attach(0));
    gl.uniform1i(ps.syncDyeP.u.uGroupTex, attachGroupTex(2));
    gl.uniform1i(ps.syncDyeP.u.uIdIdx, idIdx);
    gl.uniform1i(ps.syncDyeP.u.uRes, DYE_RES);
    blitCube(dstCube, ps.syncDyeP, mrtW, mrtW > 1 ? foldDyeArr : foldDyeFaces, 1);
  }

  function applySplatPackets(splats, psSim, psDye, simMrtW, dyeMrtW) {
    if (!splats || !splats.length || !currentDomain) return;
    const useFold = groupSize > 1 ? 1 : 0;
    const simFold = useFold ? (simMrtW > 1 ? foldSimArr : foldSimFaces) : null;
    const dyeFold = useFold ? (dyeMrtW > 1 ? foldDyeArr : foldDyeFaces) : null;

    const velPkts = [];
    const dyePkts = [];
    for (let i = 0; i < splats.length; i++) {
      const pkt = splats[i];
      if (!pkt || pkt.kind !== 'S') continue;
      const copies = pkt.splats || pkt.copies || [];
      if (copies.length === 0) continue;
      dyePkts.push(pkt);
      if (!pkt.inkOnly) velPkts.push(pkt);
    }

    // Densely packed velocity splats (up to 8 packets / 64 copies per cubemap pass)
    const flushVel = (pktCount) => {
      if (pktCount <= 0) return;
      gl.useProgram(psSim.splatVelP.prog);
      gl.uniform1i(psSim.splatVelP.u.uTarget, velCube.read.attach(0));
      if (psSim.splatVelP.u.uFoldFace !== undefined && psSim.splatVelP.u.uFoldFace !== null) {
        gl.uniform1i(psSim.splatVelP.u.uFoldFace, 1);
      }
      if (psSim.splatVelP.u.uFoldArr !== undefined && psSim.splatVelP.u.uFoldArr !== null) {
        gl.uniform1i(psSim.splatVelP.u.uFoldArr, 1);
      }
      gl.uniform1i(psSim.splatVelP.u.uGrpTex, useFold ? attachGroupTex(2) : 2);
      gl.uniform1i(psSim.splatVelP.u.uUseFold, useFold);
      gl.uniform1i(psSim.splatVelP.u.uIdIdx, idIdx);
      gl.uniform1i(psSim.splatVelP.u.uRes, SIM_RES);
      gl.uniform3fv(psSim.splatVelP.u.uSplatQ, splatQBuf);
      gl.uniform3fv(psSim.splatVelP.u.uSplatV3, splatV3Buf);
      gl.uniform1i(psSim.splatVelP.u.uPktCount, pktCount);
      gl.uniform4fv(psSim.splatVelP.u.uPktRange, pktRangeBuf);
      blitCube(velCube.write, psSim.splatVelP, simMrtW, simFold, 1);
      velCube.swap();
    };

    let vPkts = 0, vCopies = 0;
    for (let i = 0; i < velPkts.length; i++) {
      const pkt = velPkts[i];
      const copies = pkt.splats || pkt.copies || [];
      const cnt = Math.min(MAX_SPHERE_SPLAT_COPIES, copies.length);
      if (vPkts >= MAX_SPHERE_SPLAT_BATCH || vCopies + cnt > MAX_SPHERE_BATCH_COPIES) {
        flushVel(vPkts);
        vPkts = 0;
        vCopies = 0;
      }
      const start = vCopies;
      const radius = pkt.radius || currentDomain.splatRadius || 0.14;
      for (let j = 0; j < cnt; j++) {
        const cp = copies[j];
        const o3 = vCopies * 3;
        splatQBuf[o3] = cp.p[0];
        splatQBuf[o3 + 1] = cp.p[1];
        splatQBuf[o3 + 2] = cp.p[2];
        splatV3Buf[o3] = cp.v[0];
        splatV3Buf[o3 + 1] = cp.v[1];
        splatV3Buf[o3 + 2] = cp.v[2];
        vCopies++;
      }
      const o4 = vPkts * 4;
      pktRangeBuf[o4] = start;
      pktRangeBuf[o4 + 1] = vCopies;
      pktRangeBuf[o4 + 2] = radius;
      pktRangeBuf[o4 + 3] = 0.0;
      vPkts++;
    }
    if (vPkts > 0) flushVel(vPkts);

    // Densely packed dye splats (up to 8 packets / 64 copies per cubemap pass — fits 3 jets + 3 wells in 1 pass!)
    const flushDye = (pktCount) => {
      if (pktCount <= 0) return;
      gl.useProgram(psDye.splatDyeP.prog);
      gl.uniform1i(psDye.splatDyeP.u.uTarget, dyeCube.read.attach(0));
      if (psDye.splatDyeP.u.uFoldFace !== undefined && psDye.splatDyeP.u.uFoldFace !== null) {
        gl.uniform1i(psDye.splatDyeP.u.uFoldFace, 1);
      }
      if (psDye.splatDyeP.u.uFoldArr !== undefined && psDye.splatDyeP.u.uFoldArr !== null) {
        gl.uniform1i(psDye.splatDyeP.u.uFoldArr, 1);
      }
      gl.uniform1i(psDye.splatDyeP.u.uGrpTex, useFold ? attachGroupTex(2) : 2);
      gl.uniform1i(psDye.splatDyeP.u.uUseFold, useFold);
      gl.uniform1i(psDye.splatDyeP.u.uIdIdx, idIdx);
      gl.uniform1i(psDye.splatDyeP.u.uRes, DYE_RES);
      gl.uniform3fv(psDye.splatDyeP.u.uSplatQ, splatQBuf);
      gl.uniform1i(psDye.splatDyeP.u.uPktCount, pktCount);
      gl.uniform4fv(psDye.splatDyeP.u.uPktRange, pktRangeBuf);
      gl.uniform3fv(psDye.splatDyeP.u.uPktColor, pktColorBuf);
      blitCube(dyeCube.write, psDye.splatDyeP, dyeMrtW, dyeFold, 1);
      dyeCube.swap();
    };

    let dPkts = 0, dCopies = 0;
    for (let i = 0; i < dyePkts.length; i++) {
      const pkt = dyePkts[i];
      const copies = pkt.splats || pkt.copies || [];
      const cnt = Math.min(MAX_SPHERE_SPLAT_COPIES, copies.length);
      if (dPkts >= MAX_SPHERE_SPLAT_BATCH || dCopies + cnt > MAX_SPHERE_BATCH_COPIES) {
        flushDye(dPkts);
        dPkts = 0;
        dCopies = 0;
      }
      const start = dCopies;
      const radius = pkt.radius || currentDomain.splatRadius || 0.14;
      const dyeRadius = pkt.dyeRadius || radius;
      const color = pkt.color || [0.3, 0.85, 0.8];
      for (let j = 0; j < cnt; j++) {
        const cp = copies[j];
        const o3 = dCopies * 3;
        splatQBuf[o3] = cp.p[0];
        splatQBuf[o3 + 1] = cp.p[1];
        splatQBuf[o3 + 2] = cp.p[2];
        dCopies++;
      }
      const o4 = dPkts * 4;
      pktRangeBuf[o4] = start;
      pktRangeBuf[o4 + 1] = dCopies;
      pktRangeBuf[o4 + 2] = dyeRadius;
      pktRangeBuf[o4 + 3] = pkt.inkOnly ? 1.0 : 0.0;
      pktColorBuf[dPkts * 3] = color[0];
      pktColorBuf[dPkts * 3 + 1] = color[1];
      pktColorBuf[dPkts * 3 + 2] = color[2];
      dPkts++;
    }
    if (dPkts > 0) flushDye(dPkts);
  }

  return {
    get simFaceRes() { return SIM_RES; },
    dyeFaceRes: DYE_RES,
    dyeRes: 2 * DYE_RES,
    pressureIters: PRESSURE_ITERS,
    format: formatName,
    isFloat: rgba16f,
    hwMrtWidth,
    mrtWidth: () => currentMrtWidth(),
    lastWrittenFbo: () => lastFbo,
    dyeTex: () => (dyeCube && dyeCube.read ? dyeCube.read.tex : null),
    warmStep: warmTentStep,
    isTentReady: () => !!(tentPass1P && tentPass2P && tentTmpFbo),
    setPerf(p) { perfHooks = p || null; },

    setDomain(domain, { preserve = false, lowTier = false } = {}) {
      if (!domain || domain.kind !== 'S') return;
      // High-order spherical orbifolds (|G| >= 24: *532, 532, *432, 432, *332, 3*2) get 160/96;
      // moderate spherical symmetry groups (|G| >= 4: 222, *222, 2*2, 332, 432) lift from 96/64 to 128/80
      // so spherical turbulence fidelity matches *432 and *237 while keeping bare sphere / lowTier at base res.
      const G = Array.isArray(domain.group) ? domain.group.length : 1;
      const hiDesk = !lowTier && !isPhone && !isTouch && glGpuClass === 'desktop_high';
      const wantSimRes = !lowTier && G >= 24
        ? (isPhone ? 96 : (hiDesk ? 256 : 160))
        : (!lowTier && G >= 4 ? (isPhone ? 80 : (hiDesk ? 192 : 128)) : BASE_SIM_RES);
      if (wantSimRes !== SIM_RES) {
        setSimRes(wantSimRes);
        preserve = false;
      }
      currentDomain = domain;
      const mrtW = currentMrtWidth();
      bakeGroupAndFolds(domain, mrtW);
      setPassState();
      if (preserve) {
        if (groupSize > 1) {
          const dyeMrtW = currentDyeMrtWidth(mrtW);
          if (dyeMrtW === 1 && mrtW > 1) bakeGroupAndFolds(domain, 1);
          runSyncVel(getSimProgs(mrtW), mrtW);
          runSyncDye(dyeCube.read, dyeCube.write, getDyeProgs(dyeMrtW), dyeMrtW);
          dyeCube.swap();
        }
      } else {
        clearAll();
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      if (mrtW > 1 && gl.TEXTURE_2D_ARRAY !== undefined) gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    },

    clear() {
      surrogateTick = 0;
      surrogateAccumDt = 0;
      surrogateSplats.length = 0;
      clearAll();
    },

    step({
      dt = 1 / 60,
      splats = null,
      velFade = 0.985,
      dyeFade = 0.9975,
      curlStrength = 28.0,
      seepRate = 0,
      seepCap = 0.7,
      seepReach = 2,
      pressureIters = undefined,
      dyeAdvect = undefined,
      useFuse = undefined,
      motionAlpha = 0,
      tier = 0,
      gpuClass = undefined,
      swipeFast = false,
      zooming = false,
      forceStep = false,
    } = {}) {
      if (!currentDomain) return false;
      const surrogateOn = flag('fluid.motionSurrogate') !== false;
      const mAlpha = surrogateOn && Number.isFinite(motionAlpha) ? Math.max(0, Math.min(1, motionAlpha)) : 0;
      const tierNow = Number.isFinite(tier) ? Math.max(0, Math.round(tier)) : 0;
      const gpuClassNow = gpuClass || glGpuClass;
      const isZooming = !!zooming;
      const isSwipeFast = !isZooming && !!swipeFast;
      const disableTier0Surrogate = gpuClassNow === 'desktop_high' && tierNow === 0;
      const surrogateActive = surrogateOn && !isZooming && (
        (!disableTier0Surrogate && (mAlpha > 0.28 || (isSwipeFast && mAlpha > 0.15)))
        || tierNow >= 1
      );
      if (surrogateActive && !forceStep && (surrogateTick++ & 1) === 1) {
        surrogateAccumDt = Math.min(1 / 20, surrogateAccumDt + dt);
        if (splats && splats.length) {
          for (let i = 0; i < splats.length && surrogateSplats.length < 32; i++) surrogateSplats.push(splats[i]);
        }
        return true;
      }
      if (!surrogateActive) surrogateTick = 0;
      const effDt = surrogateAccumDt > 0 ? Math.min(1 / 20, dt + surrogateAccumDt) : dt;
      surrogateAccumDt = 0;
      let effSplats = splats;
      if (surrogateSplats.length > 0) {
        effSplats = splats && splats.length ? [...surrogateSplats, ...splats] : surrogateSplats.slice();
        surrogateSplats.length = 0;
      }
      const mrtW = currentMrtWidth();
      const dyeMrtW = currentDyeMrtWidth(mrtW);
      const fuse = useFuse !== undefined ? !!useFuse : flag('fluid.fusePasses') !== false;
      let iters = Number.isFinite(pressureIters) && pressureIters >= 1 ? Math.round(pressureIters) : PRESSURE_ITERS;
      if (surrogateActive && pressureIters === undefined) iters = Math.min(iters, 6);
      const advMode = (dyeAdvect === 'semilag' || (surrogateOn && !disableTier0Surrogate && mAlpha > 0.35 && !dyeAdvect)) ? 'semilag' : 'maccormack';
      const useFold = groupSize > 1 ? 1 : 0;
      const skipSyncVel = surrogateOn && !disableTier0Surrogate && mAlpha > 0.28;

      // If fluid.sphereMrt / sphereDyeMrt was toggled live, ensure the matching fold LUT format is baked.
      if (useFold) {
        bakeGroupAndFolds(currentDomain, mrtW);
        if (dyeMrtW === 1 && mrtW > 1) bakeGroupAndFolds(currentDomain, 1);
      }

      const ps = getSimProgs(mrtW);
      const psDye = getDyeProgs(dyeMrtW);
      const simFold = useFold ? (mrtW > 1 ? foldSimArr : foldSimFaces) : null;
      const dyeFold = useFold ? (dyeMrtW > 1 ? foldDyeArr : foldDyeFaces) : null;
      setPassState();

      if (effSplats && effSplats.length > 0) {
        applySplatPackets(effSplats, ps, psDye, mrtW, dyeMrtW);
      }

      // 1. Curl on S^2
      gl.useProgram(ps.curlP.prog);
      gl.uniform1i(ps.curlP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(ps.curlP.u.uRes, SIM_RES);
      blitCube(curlCube, ps.curlP, mrtW);

      // 2. Vorticity confinement + shear-triggered spherical curl-noise turbulence on S^2
      simTime += effDt;
      gl.useProgram(ps.vorticityP.prog);
      gl.uniform1i(ps.vorticityP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(ps.vorticityP.u.uCurl, curlCube.attach(1));
      gl.uniform1i(ps.vorticityP.u.uRes, SIM_RES);
      gl.uniform1f(ps.vorticityP.u.uCurlStrength, curlStrength);
      gl.uniform1f(ps.vorticityP.u.uDt, effDt);
      if (ps.vorticityP.u.uTime !== undefined && ps.vorticityP.u.uTime !== null) gl.uniform1f(ps.vorticityP.u.uTime, simTime);
      blitCube(velCube.write, ps.vorticityP, mrtW);
      velCube.swap();

      // 3. Covariant divergence on S^2
      gl.useProgram(ps.divP.prog);
      gl.uniform1i(ps.divP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(ps.divP.u.uRes, SIM_RES);
      blitCube(divCube, ps.divP, mrtW);

      // 4. Full-sphere damped Jacobi pressure solve (warm-start 0.8 on iter 0, NO domain-copy freeze)
      gl.useProgram(ps.pressureP.prog);
      gl.uniform1i(ps.pressureP.u.uDivergence, divCube.attach(1));
      gl.uniform1i(ps.pressureP.u.uRes, SIM_RES);
      gl.uniform1f(ps.pressureP.u.uOmega, PRESSURE_OMEGA);
      for (let i = 0; i < iters; i++) {
        gl.uniform1f(ps.pressureP.u.uScale, i === 0 ? 0.8 : 1.0);
        gl.uniform1i(ps.pressureP.u.uPressure, pressureCube.read.attach(0));
        blitCube(pressureCube.write, ps.pressureP, mrtW);
        pressureCube.swap();
      }

      // 5. Pressure gradient subtraction
      gl.useProgram(ps.gradSubP.prog);
      gl.uniform1i(ps.gradSubP.u.uPressure, pressureCube.read.attach(0));
      gl.uniform1i(ps.gradSubP.u.uVelocity, velCube.read.attach(1));
      gl.uniform1i(ps.gradSubP.u.uRes, SIM_RES);
      blitCube(velCube.write, ps.gradSubP, mrtW);
      velCube.swap();

      // 6. Velocity RK2 geodesic advection + exact parallel transport
      const velDissip = Math.pow(velFade, effDt * 60.0);
      gl.useProgram(ps.advectVelP.prog);
      gl.uniform1i(ps.advectVelP.u.uVelocity, velCube.read.attach(0));
      if (ps.advectVelP.u.uFoldFace !== undefined && ps.advectVelP.u.uFoldFace !== null) gl.uniform1i(ps.advectVelP.u.uFoldFace, 1);
      if (ps.advectVelP.u.uFoldArr !== undefined && ps.advectVelP.u.uFoldArr !== null) gl.uniform1i(ps.advectVelP.u.uFoldArr, 1);
      gl.uniform1i(ps.advectVelP.u.uGrpTex, 2);
      gl.uniform1i(ps.advectVelP.u.uFuseFold, 0);
      gl.uniform1i(ps.advectVelP.u.uIdIdx, idIdx);
      gl.uniform1i(ps.advectVelP.u.uRes, SIM_RES);
      gl.uniform1f(ps.advectVelP.u.uDt, effDt);
      gl.uniform1f(ps.advectVelP.u.uDissip, velDissip);
      blitCube(velCube.write, ps.advectVelP, mrtW);
      velCube.swap();

      // 7. Orbifold velocity symmetry sync (skipped during high-velocity spin motion surrogate; restored cleanly at rest)
      if (useFold && !skipSyncVel) runSyncVel(ps, mrtW);

      // 8. Dye RK2 advection predictor (+ fused syncDye when fluid.fusePasses is on)
      const dyeDissip = Math.pow(dyeFade, effDt * 60.0);
      const fuseDyeSync = useFold && fuse ? 1 : 0;
      const effSeep = seepRate > 0 && seepCap > 0 ? 1.0 - Math.pow(1.0 - seepRate, effDt * 60.0) : 0.0;
      const reachRad = seepReach * (Math.PI / 512.0);

      const fuseSemilagSeep = advMode === 'semilag' && fuse;
      const reachCos = Math.cos(reachRad);
      const reachSin = Math.sin(reachRad);

      gl.useProgram(psDye.advectDyeP.prog);
      gl.uniform1i(psDye.advectDyeP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(psDye.advectDyeP.u.uDye, dyeCube.read.attach(1));
      if (psDye.advectDyeP.u.uFoldFace !== undefined && psDye.advectDyeP.u.uFoldFace !== null) gl.uniform1i(psDye.advectDyeP.u.uFoldFace, 2);
      if (psDye.advectDyeP.u.uFoldArr !== undefined && psDye.advectDyeP.u.uFoldArr !== null) gl.uniform1i(psDye.advectDyeP.u.uFoldArr, 2);
      gl.uniform1i(psDye.advectDyeP.u.uGrpTex, fuseDyeSync ? attachGroupTex(3) : 3);
      gl.uniform1i(psDye.advectDyeP.u.uFuseFold, fuseDyeSync);
      gl.uniform1i(psDye.advectDyeP.u.uIdIdx, idIdx);
      gl.uniform1i(psDye.advectDyeP.u.uRes, DYE_RES);
      gl.uniform1f(psDye.advectDyeP.u.uDt, effDt);
      gl.uniform1f(psDye.advectDyeP.u.uDissip, advMode === 'semilag' ? dyeDissip : 1.0);
      gl.uniform1f(psDye.advectDyeP.u.uSeepRate, fuseSemilagSeep ? effSeep : 0.0);
      gl.uniform1f(psDye.advectDyeP.u.uSeepCap, seepCap);
      gl.uniform2f(psDye.advectDyeP.u.uReachCS, reachCos, reachSin);

      if (advMode === 'semilag') {
        blitCube(dyeCube.write, psDye.advectDyeP, dyeMrtW, fuseDyeSync ? dyeFold : null, 2);
        dyeCube.swap();
        if (!fuse) {
          if (effSeep > 0) {
            gl.useProgram(psDye.seepDyeP.prog);
            gl.uniform1i(psDye.seepDyeP.u.uDye, dyeCube.read.attach(0));
            if (psDye.seepDyeP.u.uFoldFace !== undefined && psDye.seepDyeP.u.uFoldFace !== null) gl.uniform1i(psDye.seepDyeP.u.uFoldFace, 1);
            if (psDye.seepDyeP.u.uFoldArr !== undefined && psDye.seepDyeP.u.uFoldArr !== null) gl.uniform1i(psDye.seepDyeP.u.uFoldArr, 1);
            gl.uniform1i(psDye.seepDyeP.u.uGrpTex, 2);
            gl.uniform1i(psDye.seepDyeP.u.uFuseFold, 0);
            gl.uniform1i(psDye.seepDyeP.u.uIdIdx, idIdx);
            gl.uniform1i(psDye.seepDyeP.u.uRes, DYE_RES);
            gl.uniform1f(psDye.seepDyeP.u.uRate, effSeep);
            gl.uniform1f(psDye.seepDyeP.u.uCap, seepCap);
            gl.uniform1f(psDye.seepDyeP.u.uReachRad, reachRad);
            blitCube(dyeCube.write, psDye.seepDyeP, dyeMrtW);
            dyeCube.swap();
          }
          if (useFold) {
            runSyncDye(dyeCube.read, dyeCube.write, psDye, dyeMrtW);
            dyeCube.swap();
          }
        }
      } else {
        if (useFold && !fuse) {
          blitCube(dyeCube.write, psDye.advectDyeP, dyeMrtW);
          runSyncDye(dyeCube.write, dyeTmpCube, psDye, dyeMrtW);
        } else {
          // Fused (or |G| == 1): advected predictor is already symmetric -> write directly to dyeTmpCube!
          blitCube(dyeTmpCube, psDye.advectDyeP, dyeMrtW, fuseDyeSync ? dyeFold : null, 2);
        }

        // 9+10+11. MacCormack dye correction (+ fused geodesic seep + fused dye splat + fused symmetry sync)
        gl.useProgram(psDye.macCormackDyeP.prog);
        gl.uniform1i(psDye.macCormackDyeP.u.uVelocity, velCube.read.attach(0));
        gl.uniform1i(psDye.macCormackDyeP.u.uDye, dyeCube.read.attach(1));
        gl.uniform1i(psDye.macCormackDyeP.u.uDyeHat, dyeTmpCube.attach(2));
        if (psDye.macCormackDyeP.u.uFoldFace !== undefined && psDye.macCormackDyeP.u.uFoldFace !== null) gl.uniform1i(psDye.macCormackDyeP.u.uFoldFace, 3);
        if (psDye.macCormackDyeP.u.uFoldArr !== undefined && psDye.macCormackDyeP.u.uFoldArr !== null) gl.uniform1i(psDye.macCormackDyeP.u.uFoldArr, 3);
        gl.uniform1i(psDye.macCormackDyeP.u.uGrpTex, fuseDyeSync ? attachGroupTex(4) : 4);
        gl.uniform1i(psDye.macCormackDyeP.u.uFuseFold, fuseDyeSync);
        gl.uniform1i(psDye.macCormackDyeP.u.uIdIdx, idIdx);
        gl.uniform1i(psDye.macCormackDyeP.u.uRes, DYE_RES);
        gl.uniform1f(psDye.macCormackDyeP.u.uDt, effDt);
        gl.uniform1f(psDye.macCormackDyeP.u.uDissip, dyeDissip);
        gl.uniform1f(psDye.macCormackDyeP.u.uSeepRate, fuse ? effSeep : 0.0);
        gl.uniform1f(psDye.macCormackDyeP.u.uSeepCap, seepCap);
        gl.uniform2f(psDye.macCormackDyeP.u.uReachCS, reachCos, reachSin);
        blitCube(dyeCube.write, psDye.macCormackDyeP, dyeMrtW, fuseDyeSync ? dyeFold : null, 3);
        dyeCube.swap();

        if (!fuse) {
          if (effSeep > 0) {
            gl.useProgram(psDye.seepDyeP.prog);
            gl.uniform1i(psDye.seepDyeP.u.uDye, dyeCube.read.attach(0));
            if (psDye.seepDyeP.u.uFoldFace !== undefined && psDye.seepDyeP.u.uFoldFace !== null) gl.uniform1i(psDye.seepDyeP.u.uFoldFace, 1);
            if (psDye.seepDyeP.u.uFoldArr !== undefined && psDye.seepDyeP.u.uFoldArr !== null) gl.uniform1i(psDye.seepDyeP.u.uFoldArr, 1);
            gl.uniform1i(psDye.seepDyeP.u.uGrpTex, 2);
            gl.uniform1i(psDye.seepDyeP.u.uFuseFold, 0);
            gl.uniform1i(psDye.seepDyeP.u.uIdIdx, idIdx);
            gl.uniform1i(psDye.seepDyeP.u.uRes, DYE_RES);
            gl.uniform1f(psDye.seepDyeP.u.uRate, effSeep);
            gl.uniform1f(psDye.seepDyeP.u.uCap, seepCap);
            gl.uniform1f(psDye.seepDyeP.u.uReachRad, reachRad);
            blitCube(dyeCube.write, psDye.seepDyeP, dyeMrtW);
            dyeCube.swap();
          }
          if (useFold) {
            runSyncDye(dyeCube.read, dyeCube.write, psDye, dyeMrtW);
            dyeCube.swap();
          }
        }
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      if (mrtW > 1 && gl.TEXTURE_2D_ARRAY !== undefined) gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      return true;
    },

    render({ wPx, hPx, W, H, cx, cy, Rpx, chart = 'globe', zoom = 1, dark = false, picToDom = null, before = null, nTaps = 0, open = 0, turn = 0, filter = 0, simTime = 0, targetFbo = null, tier = 0 } = {}) {
      if (!currentDomain) return false;
      const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
      const lut = Gs.chartId === 2 ? ensurePeirceLut() : null;
      const outFbo = targetFbo && targetFbo.fbo ? targetFbo.fbo : null;
      const curDpr = wPx / W;
      const meshR = (Rpx + 3.0 / curDpr) / 0.9659258262890683;
      const V = (picToDom && picToDom.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const Vt = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];

      // Coprime 2-pass SO(3) tent shutter on Globe/Stereo (30..132 effective moments, 0 multi-imprint banding)
      if (nTaps > 1 && open > 0 && before && before.view && (Gs.chartId === 0 || Gs.chartId === 1)) {
        const B = before.view;
        const Bt = [B[0], B[3], B[6], B[1], B[4], B[7], B[2], B[5], B[8]];
        const Rrel = mul3(V, Bt); // Vt^T * Bt = V * Bt
        const cosTh = Math.max(-1, Math.min(1, 0.5 * (Rrel[0] + Rrel[4] + Rrel[8] - 1)));
        const sx = Rrel[7] - Rrel[5], sy = Rrel[2] - Rrel[6], sz = Rrel[3] - Rrel[1];
        const sLen = Math.hypot(sx, sy, sz);
        const th = Math.atan2(0.5 * sLen, cosTh);
        const tentT = open > 1.25 ? 0.5 * open : open;
        const spScale = Gs.chartId === 0 ? Rpx : Gs.S;
        const travelPx = th * spScale * tentT;
        const plan = chooseSphereFluidTentPlan(travelPx, isPhone || tier >= 1);
        const tmpSide = isPhone ? 384 : 768;
        if (plan && sLen > 1e-6 && ensureTentResources(tmpSide)) {
          const ux = sx / sLen, uy = sy / sLen, uz = sz / sLen;
          const dt1 = tentT / plan.n1;
          const tau01 = -0.5 * tentT + 0.5 * dt1;
          const startCan1 = mul3(Vt, expSO3(ux, uy, uz, tau01 * th));
          const stepCan1 = mul3(mul3(Vt, expSO3(ux, uy, uz, dt1 * th)), V);

          setPassState();
          gl.bindFramebuffer(gl.FRAMEBUFFER, tentTmpFbo.fbo);
          gl.viewport(0, 0, tmpSide, tmpSide);
          gl.useProgram(tentPass1P.prog);
          gl.uniform1i(tentPass1P.u.uDyeCube, dyeCube.read.attach(0));
          gl.uniformMatrix3fv(tentPass1P.u.uStartCan, false, toColMajor3(startCan1, mat3Scratch));
          gl.uniformMatrix3fv(tentPass1P.u.uStepCan, false, toColMajor3(stepCan1, mat3Scratch));
          gl.uniform1i(tentPass1P.u.uTaps, plan.n1);
          gl.uniform2f(tentPass1P.u.uDstInv, 1 / tmpSide, 1 / tmpSide);
          gl.bindVertexArray(ownedVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          countPass();

          const dt2 = tentT / plan.n2;
          const tau02 = 0.5 * dt2;
          const startRot2 = expSO3(ux, uy, uz, tau02 * th);
          const stepRot2 = expSO3(ux, uy, uz, dt2 * th);

          gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
          gl.viewport(0, 0, wPx, hPx);
          if (Gs.chartId === 0 && !outFbo) {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }
          gl.useProgram(tentPass2P.prog);
          gl.uniform1i(tentPass2P.u.uMeshMode, Gs.chartId === 0 ? 1 : 0);
          gl.uniform1f(tentPass2P.u.uMeshR, meshR);
          gl.uniform1i(tentPass2P.u.uTmp, tentTmpFbo.attach(0));
          gl.uniform1i(tentPass2P.u.uDyeCube, dyeCube.read.attach(1));
          gl.uniform1i(tentPass2P.u.uSphereChart, Gs.chartId);
          gl.uniform1f(tentPass2P.u.uSphereScale, Gs.S);
          gl.uniform2f(tentPass2P.u.uCenter, cx, cy);
          gl.uniform1f(tentPass2P.u.uRpx, Rpx);
          gl.uniform1f(tentPass2P.u.uDpr, curDpr);
          gl.uniform2f(tentPass2P.u.uSize, W, H);
          gl.uniform2f(tentPass2P.u.uInvPxScale, W / wPx, H / hPx);
          gl.uniformMatrix3fv(tentPass2P.u.uPicToDom, false, toColMajor3(Vt, mat3Scratch));
          gl.uniformMatrix3fv(tentPass2P.u.uStartRot, false, toColMajor3(startRot2, mat3Scratch));
          gl.uniformMatrix3fv(tentPass2P.u.uStepRot, false, toColMajor3(stepRot2, mat3Scratch));
          gl.uniform1i(tentPass2P.u.uTaps, plan.n2);
          gl.uniform1f(tentPass2P.u.uDark, dark ? 1.0 : 0.0);
          gl.drawArrays(gl.TRIANGLES, 0, Gs.chartId === 0 ? 30 : 3);
          countPass();
          gl.bindVertexArray(null);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, null);
          lastFbo = null;
          return true;
        }
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
      gl.viewport(0, 0, wPx, hPx);
      if (Gs.chartId === 0 && !outFbo) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      setPassState();

      gl.useProgram(displayP.prog);
      gl.uniform1i(displayP.u.uMeshMode, Gs.chartId === 0 ? 1 : 0);
      gl.uniform1i(displayP.u.uDyeCube, dyeCube.read.attach(0));
      if (displayP.u.uPeirceLut !== undefined && displayP.u.uPeirceLut !== null) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, lut ? lut.tex : null);
        gl.uniform1i(displayP.u.uPeirceLut, 1);
      }
      if (displayP.u.uUsePeirceLut !== undefined && displayP.u.uUsePeirceLut !== null) {
        gl.uniform1i(displayP.u.uUsePeirceLut, lut ? lut.useLut() : 0);
      }
      gl.uniform1i(displayP.u.uSphereChart, Gs.chartId);
      gl.uniform1f(displayP.u.uSphereScale, Gs.S);
      gl.uniform2f(displayP.u.uPeircePan, Gs.ox, Gs.oy);
      gl.uniform2f(displayP.u.uCenter, cx, cy);
      gl.uniform1f(displayP.u.uRpx, Rpx);
      gl.uniform1f(displayP.u.uMeshR, meshR);
      gl.uniform1f(displayP.u.uDpr, curDpr);
      gl.uniform2f(displayP.u.uSize, W, H);
      gl.uniform2f(displayP.u.uInvPxScale, W / wPx, H / hPx);
      gl.uniform1f(displayP.u.uDark, dark ? 1.0 : 0.0);
      gl.uniform1i(displayP.u.uTaps, nTaps);
      gl.uniform1f(displayP.u.uOpen, open);
      gl.uniform1f(displayP.u.uTurn, turn);
      if (displayP.u.uDyeFaceRes !== undefined && displayP.u.uDyeFaceRes !== null) gl.uniform1f(displayP.u.uDyeFaceRes, DYE_RES);
      if (displayP.u.uFilter !== undefined && displayP.u.uFilter !== null) gl.uniform1i(displayP.u.uFilter, filter ? 1 : 0);
      if (displayP.u.uSimTime !== undefined && displayP.u.uSimTime !== null) gl.uniform1f(displayP.u.uSimTime, simTime);

      const Vt2 = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];
      gl.uniformMatrix3fv(displayP.u.uPicToDom, false, toColMajor3(Vt2, mat3Scratch));
      if (nTaps > 1 && before && before.view) {
        const B = before.view;
        const Bt = [B[0], B[3], B[6], B[1], B[4], B[7], B[2], B[5], B[8]];
        gl.uniformMatrix3fv(displayP.u.uPicToDomPrev, false, toColMajor3(Bt, mat3Scratch));
        const bp = before.peircePan || [Gs.ox, Gs.oy];
        let dux = bp[0] - Gs.ox, duy = bp[1] - Gs.oy;
        if (dux > PEIRCE_TILE) dux -= PEIRCE_PERIOD; else if (dux < -PEIRCE_TILE) dux += PEIRCE_PERIOD;
        if (duy > PEIRCE_TILE) duy -= PEIRCE_PERIOD; else if (duy < -PEIRCE_TILE) duy += PEIRCE_PERIOD;
        gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox + dux, Gs.oy + duy);
      } else {
        gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox, Gs.oy);
      }

      gl.bindVertexArray(ownedVao);
      gl.drawArrays(gl.TRIANGLES, 0, Gs.chartId === 0 ? 30 : 3);
      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      lastFbo = null;
      return true;
    },

    destroy() {
      const delCube = (c) => {
        if (!c) return;
        for (let i = 0; i < 6; i++) gl.deleteFramebuffer(c.fbos[i]);
        if (c.mrtFbos) for (let i = 0; i < c.mrtFbos.length; i++) gl.deleteFramebuffer(c.mrtFbos[i]);
        if (c.mrt3Fbos) for (let i = 0; i < c.mrt3Fbos.length; i++) gl.deleteFramebuffer(c.mrt3Fbos[i]);
        gl.deleteTexture(c.tex);
      };
      for (const entry of simPool.values()) {
        delCube(entry.velCube.read); delCube(entry.velCube.write);
        delCube(entry.pressureCube.read); delCube(entry.pressureCube.write);
        delCube(entry.divCube); delCube(entry.curlCube);
      }
      simPool.clear();
      delCube(dyeCube.read); delCube(dyeCube.write);
      delCube(dyeTmpCube);
      if (foldSimFaces) for (const f of foldSimFaces) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
      if (foldDyeFaces) for (const f of foldDyeFaces) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
      const deletedTex = new Set();
      for (const entry of mrtFoldCache.values()) {
        deleteFaceArrayFbo(entry.foldSimArr);
        deleteFaceArrayFbo(entry.foldDyeArr);
        if (entry.groupTex && !deletedTex.has(entry.groupTex)) {
          gl.deleteTexture(entry.groupTex);
          deletedTex.add(entry.groupTex);
        }
      }
      mrtFoldCache.clear();
      if (groupTex && !deletedTex.has(groupTex)) gl.deleteTexture(groupTex);
      for (const w of [1, 3, 6]) {
        const ps = simProgSets[w];
        if (ps) {
          for (const p of Object.values(ps)) if (p && p.prog) gl.deleteProgram(p.prog);
          simProgSets[w] = null;
        }
        const pd = dyeProgSets[w];
        if (pd) {
          for (const k of ['splatDyeP', 'advectDyeP', 'macCormackDyeP']) {
            if (pd[k]) gl.deleteProgram(pd[k].prog);
          }
          for (const p of pd._lazy()) gl.deleteProgram(p.prog);
          dyeProgSets[w] = null;
        }
        const eb = extraBakeFoldProgs[w];
        if (eb) { gl.deleteProgram(eb.prog); extraBakeFoldProgs[w] = null; }
        const ebd = extraBakeFoldDyeProgs[w];
        if (ebd) { gl.deleteProgram(ebd.prog); extraBakeFoldDyeProgs[w] = null; }
      }
      gl.deleteProgram(displayP.prog);
      if (tentPending) { cleanupStagedBatch(tentPending); tentPending = null; }
      if (tentPass1P) { gl.deleteProgram(tentPass1P.prog); tentPass1P = null; }
      if (tentPass2P) { gl.deleteProgram(tentPass2P.prog); tentPass2P = null; }
      if (tentTmpFbo) { gl.deleteFramebuffer(tentTmpFbo.fbo); gl.deleteTexture(tentTmpFbo.tex); tentTmpFbo = null; }
      if (peirceLut) { peirceLut.dispose(); peirceLut = null; }
    },
  };
}
