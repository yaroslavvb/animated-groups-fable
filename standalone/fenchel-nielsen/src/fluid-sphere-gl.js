// fluid-sphere-gl.js — Dedicated sphere-first WebGL2 cubemap Navier-Stokes fluid solver
// and renderer for S^2 and all finite spherical orbifolds G subset O(3).
//
// Stores 3D extrinsic tangent velocity v in T_p S^2 subset R^3 on seamless hardware-filtered
// RGBA16F cubemaps (zero poles, zero chart singularities, zero Christoffel terms), uses
// isotropic 4-point geodesic stencils everywhere on S^2, solves pressure on the full sphere
// via damped Jacobi (no mirror-copy freeze), and enforces orbifold symmetry G via GPU-baked
// per-face fold LUTs with exact mirror/cone stabilizer projection.

export const MAX_SPHERE_SPLAT_COPIES = 12;
export const MAX_SPHERE_SPLAT_BATCH = 4;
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
vec3 rk2Trace(samplerCube velCube, vec3 p, float dt) {
  vec3 v0 = textureLod(velCube, p, 0.0).xyz;
  v0 -= dot(v0, p) * p;
  vec3 pMid = geoStep(p, v0, 0.5 * dt);
  vec3 vMid = textureLod(velCube, pMid, 0.0).xyz;
  vec3 vBar = parallelTransport(vMid, pMid, p);
  return geoStep(p, vBar, dt);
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

const BAKE_FOLD_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uGroupTex;
uniform int uGroupSize;
uniform int uIdIdx;
uniform int uFace;
uniform int uRes;
uniform int uIsVel;
out vec4 o;
` + SPHERE_CUBE_GLSL + GROUP_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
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
    if (hasRotStab || mirrorCount >= 2) {
      o = vec4(-1.0, 0.0, 0.0, 0.0);
    } else if (mirrorCount == 1) {
      o = vec4(float(bestK), mirrorN);
    } else {
      o = vec4(float(bestK), 0.0, 0.0, 0.0);
    }
  } else {
    o = vec4(float(bestK), 0.0, 0.0, 0.0);
  }
}`;

const SPLAT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uTarget;
uniform sampler2D uFoldFace;
uniform sampler2D uGroupTex;
uniform int uUseFold;
uniform int uIdIdx;
uniform int uFace;
uniform int uRes;
uniform vec3 uSplatQ[48];
uniform vec3 uSplatV3[48];
uniform int uPktCount;
uniform int uPktCopyCount[4];
uniform float uPktRadius[4];
out vec4 o;
` + SPHERE_CUBE_GLSL + GROUP_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec3 vel = textureLod(uTarget, p, 0.0).xyz;
  float minR = 1.15 * cubeDelta(p, uRes);

  vec3 q = p;
  vec3 r0 = vec3(1.0, 0.0, 0.0);
  vec3 r1 = vec3(0.0, 1.0, 0.0);
  vec3 r2 = vec3(0.0, 0.0, 1.0);
  bool folded = false;
  vec3 mirrorN = vec3(0.0);
  bool hasMirror = false;

  if (uUseFold != 0) {
    vec4 f = texelFetch(uFoldFace, ij, 0);
    int k = int(floor(f.x + 0.5));
    if (k < 0) {
      o = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    if (k != uIdIdx) {
      loadGroupMat(uGroupTex, k, r0, r1, r2);
      q = normalize(applyGT(r0, r1, r2, p));
      folded = true;
    }
    if (dot(f.yzw, f.yzw) > 0.25) {
      mirrorN = normalize(f.yzw);
      hasMirror = true;
    }
  }

  vec3 vAddQ = vec3(0.0);
  for (int m = 0; m < 4; m++) {
    if (m >= uPktCount) break;
    int cnt = uPktCopyCount[m];
    float rEff = max(uPktRadius[m], minR);
    float r2Inv = 1.0 / max(1e-6, rEff * rEff);
    int base = m * 12;
    for (int j = 0; j < 12; j++) {
      if (j >= cnt) break;
      vec3 d = q - uSplatQ[base + j];
      float w = exp(-dot(d, d) * r2Inv);
      vec3 vk = uSplatV3[base + j];
      vk -= dot(vk, q) * q;
      vAddQ += w * vk;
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
  o = vec4(vel, 1.0);
}`;

const SPLAT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uTarget;
uniform sampler2D uFoldFace;
uniform sampler2D uGroupTex;
uniform int uUseFold;
uniform int uIdIdx;
uniform int uFace;
uniform int uRes;
uniform vec3 uSplatQ[48];
uniform int uPktCount;
uniform int uPktCopyCount[4];
uniform vec3 uPktColor[4];
uniform vec2 uPktParams[4];
out vec4 o;
` + SPHERE_CUBE_GLSL + GROUP_GLSL + `
float splatW(float x, float hard) {
  return hard > 0.5 ? 1.0 - smoothstep(0.42, 1.0, x) : exp(-x);
}
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec4 cur = textureLod(uTarget, p, 0.0);
  float minR = 0.85 * cubeDelta(p, uRes);

  vec3 q = p;
  if (uUseFold != 0) {
    vec4 f = texelFetch(uFoldFace, ij, 0);
    int k = int(floor(f.x + 0.5));
    if (k >= 0 && k != uIdIdx) {
      vec3 r0, r1, r2;
      loadGroupMat(uGroupTex, k, r0, r1, r2);
      q = normalize(applyGT(r0, r1, r2, p));
    }
  }

  for (int m = 0; m < 4; m++) {
    if (m >= uPktCount) break;
    int cnt = uPktCopyCount[m];
    float rEff = max(uPktParams[m].x, minR);
    float r2Inv = 1.0 / max(1e-6, rEff * rEff);
    float hard = uPktParams[m].y;
    int base = m * 12;
    float wSum = 0.0;
    for (int j = 0; j < 12; j++) {
      if (j >= cnt) break;
      vec3 d = q - uSplatQ[base + j];
      wSum += splatW(dot(d, d) * r2Inv, hard);
    }
    wSum = min(1.2, wSum);
    float alpha = clamp(1.0 - exp(-wSum * (hard > 0.5 ? 0.14 : 1.5)), 0.0, 1.0);
    vec3 srcRgb = clamp(uPktColor[m], 0.0, 1.0) * alpha;
    cur = vec4(
      clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0),
      clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0)
    );
  }
  o = cur;
}`;

const SYNC_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uVelocity;
uniform sampler2D uFoldFace;
uniform sampler2D uGroupTex;
uniform int uIdIdx;
uniform int uFace;
uniform int uRes;
out vec4 o;
` + SPHERE_CUBE_GLSL + GROUP_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec4 f = texelFetch(uFoldFace, ij, 0);
  int k = int(floor(f.x + 0.5));
  if (k < 0) {
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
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
  o = vec4(v, 1.0);
}`;

const SYNC_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uDye;
uniform sampler2D uFoldFace;
uniform sampler2D uGroupTex;
uniform int uIdIdx;
uniform int uFace;
uniform int uRes;
out vec4 o;
` + SPHERE_CUBE_GLSL + GROUP_GLSL + `
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  int k = int(floor(texelFetch(uFoldFace, ij, 0).x + 0.5));
  if (k < 0 || k == uIdIdx) {
    o = textureLod(uDye, p, 0.0);
    return;
  }
  vec3 r0, r1, r2;
  loadGroupMat(uGroupTex, k, r0, r1, r2);
  vec3 q = normalize(applyGT(r0, r1, r2, p));
  o = textureLod(uDye, q, 0.0);
}`;

const CURL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uVelocity;
uniform int uFace;
uniform int uRes;
out vec4 o;
` + SPHERE_CUBE_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec3 e1, e2;
  faceFrame(uFace, p, e1, e2);
  float delta = cubeDelta(p, uRes);
  float c = cos(delta), s = sin(delta);
  vec3 vR = textureLod(uVelocity, c * p + s * e1, 0.0).xyz;
  vec3 vL = textureLod(uVelocity, c * p - s * e1, 0.0).xyz;
  vec3 vT = textureLod(uVelocity, c * p + s * e2, 0.0).xyz;
  vec3 vB = textureLod(uVelocity, c * p - s * e2, 0.0).xyz;
  float curl = 0.5 * (dot(vR - vL, e2) - dot(vT - vB, e1));
  o = vec4(curl, 0.0, 0.0, 1.0);
}`;

const VORTICITY_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uVelocity;
uniform samplerCube uCurl;
uniform int uFace;
uniform int uRes;
uniform float uCurlStrength;
uniform float uDt;
out vec4 o;
` + SPHERE_CUBE_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec3 e1, e2;
  faceFrame(uFace, p, e1, e2);
  float delta = cubeDelta(p, uRes);
  float c = cos(delta), s = sin(delta);
  float cC = textureLod(uCurl, p, 0.0).x;
  float cR = abs(textureLod(uCurl, c * p + s * e1, 0.0).x);
  float cL = abs(textureLod(uCurl, c * p - s * e1, 0.0).x);
  float cT = abs(textureLod(uCurl, c * p + s * e2, 0.0).x);
  float cB = abs(textureLod(uCurl, c * p - s * e2, 0.0).x);
  vec2 grad = vec2(cR - cL, cT - cB);
  float gLen = length(grad);
  vec2 n = gLen > 1e-6 ? grad / gLen : vec2(0.0);
  vec3 force = (n.y * e1 - n.x * e2) * (uCurlStrength * cC * uDt);
  vec3 vel = textureLod(uVelocity, p, 0.0).xyz + force;
  vel -= dot(vel, p) * p;
  float sp = length(vel);
  if (!(sp >= 0.0)) vel = vec3(0.0);
  else if (sp > 28.0) vel *= 28.0 / sp;
  o = vec4(vel, 1.0);
}`;

const DIVERGENCE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uVelocity;
uniform int uFace;
uniform int uRes;
out vec4 o;
` + SPHERE_CUBE_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec3 e1, e2;
  faceFrame(uFace, p, e1, e2);
  float delta = cubeDelta(p, uRes);
  float c = cos(delta), s = sin(delta);
  vec3 vR = textureLod(uVelocity, c * p + s * e1, 0.0).xyz;
  vec3 vL = textureLod(uVelocity, c * p - s * e1, 0.0).xyz;
  vec3 vT = textureLod(uVelocity, c * p + s * e2, 0.0).xyz;
  vec3 vB = textureLod(uVelocity, c * p - s * e2, 0.0).xyz;
  float div = (dot(vR - vL, e1) + dot(vT - vB, e2)) / (2.0 * delta);
  o = vec4(div, 0.0, 0.0, 1.0);
}`;

const PRESSURE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uPressure;
uniform samplerCube uDivergence;
uniform int uFace;
uniform int uRes;
uniform float uScale;
uniform float uOmega;
out vec4 o;
` + SPHERE_CUBE_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec3 e1, e2;
  faceFrame(uFace, p, e1, e2);
  float delta = cubeDelta(p, uRes);
  float c = cos(delta), s = sin(delta);
  float pC = uScale * textureLod(uPressure, p, 0.0).x;
  float pR = uScale * textureLod(uPressure, c * p + s * e1, 0.0).x;
  float pL = uScale * textureLod(uPressure, c * p - s * e1, 0.0).x;
  float pT = uScale * textureLod(uPressure, c * p + s * e2, 0.0).x;
  float pB = uScale * textureLod(uPressure, c * p - s * e2, 0.0).x;
  float div = textureLod(uDivergence, p, 0.0).x;
  float pJac = 0.25 * (pR + pL + pT + pB - delta * delta * div);
  float pOut = mix(pC, pJac, uOmega);
  o = vec4(pOut, 0.0, 0.0, 1.0);
}`;

const GRAD_SUB_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uPressure;
uniform samplerCube uVelocity;
uniform int uFace;
uniform int uRes;
out vec4 o;
` + SPHERE_CUBE_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec3 e1, e2;
  faceFrame(uFace, p, e1, e2);
  float delta = cubeDelta(p, uRes);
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
  o = vec4(vel, 1.0);
}`;

const ADVECT_VEL_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uVelocity;
uniform int uFace;
uniform int uRes;
uniform float uDt;
uniform float uDissip;
out vec4 o;
` + SPHERE_CUBE_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec3 pPrev = rk2Trace(uVelocity, p, -uDt);
  vec3 vPrev = textureLod(uVelocity, pPrev, 0.0).xyz;
  vec3 outV = uDissip * parallelTransport(vPrev, pPrev, p);
  outV -= dot(outV, p) * p;
  float sp = length(outV);
  if (!(sp >= 0.0)) outV = vec3(0.0);
  else if (sp > 28.0) outV *= 28.0 / sp;
  o = vec4(outV, 1.0);
}`;

const ADVECT_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uVelocity;
uniform samplerCube uDye;
uniform int uFace;
uniform int uRes;
uniform float uDt;
uniform float uDissip;
out vec4 o;
` + SPHERE_CUBE_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec3 pPrev = rk2Trace(uVelocity, p, -uDt);
  vec4 outC = uDissip * textureLod(uDye, pPrev, 0.0);
  o = clamp(outC, vec4(0.0), vec4(1.0));
}`;

const MACCORMACK_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uVelocity;
uniform samplerCube uDye;
uniform samplerCube uDyeHat;
uniform int uFace;
uniform int uRes;
uniform float uDt;
uniform float uDissip;
out vec4 o;
` + SPHERE_CUBE_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec3 pBack = rk2Trace(uVelocity, p, -uDt);
  vec3 pFwd = rk2Trace(uVelocity, p, uDt);

  vec4 phi0 = textureLod(uDye, p, 0.0);
  vec4 phiHat = textureLod(uDyeHat, p, 0.0);
  vec4 phiRev = textureLod(uDyeHat, pFwd, 0.0);
  vec4 phiCorr = phiHat + 0.5 * (phi0 - phiRev);

  vec3 b1, b2;
  pointFrame(pBack, b1, b2);
  float hd = 0.65 * cubeDelta(pBack, uRes);
  vec4 s0 = textureLod(uDye, normalize(pBack + hd * ( b1 + b2)), 0.0);
  vec4 s1 = textureLod(uDye, normalize(pBack + hd * ( b1 - b2)), 0.0);
  vec4 s2 = textureLod(uDye, normalize(pBack + hd * (-b1 + b2)), 0.0);
  vec4 s3 = textureLod(uDye, normalize(pBack + hd * (-b1 - b2)), 0.0);
  vec4 cMin = min(phiHat, min(min(s0, s1), min(s2, s3)));
  vec4 cMax = max(phiHat, max(max(s0, s1), max(s2, s3)));

  vec4 outC = uDissip * clamp(phiCorr, cMin, cMax);
  o = clamp(outC, vec4(0.0), vec4(1.0));
}`;

const SEEP_DYE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uDye;
uniform int uFace;
uniform int uRes;
uniform float uRate;
uniform float uCap;
uniform float uReachRad;
out vec4 o;
` + SPHERE_CUBE_GLSL + `
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec3 p = cubeUnit(uFace, uv);
  vec4 cur = textureLod(uDye, p, 0.0);
  float need = uCap - cur.a;
  if (need <= 0.0) { o = cur; return; }
  vec3 e1, e2;
  faceFrame(uFace, p, e1, e2);
  float c = cos(uReachRad), s = sin(uReachRad);
  float sd = s * 0.70710678;
  vec4 sum = textureLod(uDye, c * p + s * e1, 0.0)
           + textureLod(uDye, c * p - s * e1, 0.0)
           + textureLod(uDye, c * p + s * e2, 0.0)
           + textureLod(uDye, c * p - s * e2, 0.0)
           + textureLod(uDye, c * p + sd * ( e1 + e2), 0.0)
           + textureLod(uDye, c * p + sd * ( e1 - e2), 0.0)
           + textureLod(uDye, c * p + sd * (-e1 + e2), 0.0)
           + textureLod(uDye, c * p + sd * (-e1 - e2), 0.0);
  float a = 0.125 * sum.a;
  if (a <= 1e-4) { o = cur; return; }
  float add = min(need, uRate * a);
  o = clamp(cur + add * vec4(sum.rgb / sum.a, 1.0), vec4(0.0), vec4(1.0));
}`;

const DISPLAY_FS = `#version 300 es
precision highp float;
precision highp int;
uniform samplerCube uDyeCube;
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
out vec4 o;
float tapPhase() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  vec3 ground = uDark > 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973);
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

  int taps = uOpen > 0.0 ? min(uTaps, 8) : 0;
  float ph = taps > 1 ? tapPhase() : 0.0;
  vec4 dye = vec4(0.0);
  if (taps > 1) {
    vec3 pBefore = normalize(uPicToDomPrev * pScreen);
    for (int j = 0; j < 8; j++) {
      if (j >= taps) break;
      dye += textureLod(uDyeCube, normalize(mix(pWorld, pBefore, uOpen * (float(j) + ph) / float(taps))), 0.0);
    }
    dye /= float(taps);
  } else {
    dye = textureLod(uDyeCube, pWorld, 0.0);
  }
  dye = clamp(dye, vec4(0.0), vec4(1.0));
  float globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));

  float inkAmt = clamp(dye.a, 0.0, 1.0);
  vec3 inkCol = inkAmt > 1e-4 ? clamp(dye.rgb / inkAmt, 0.0, 1.0) : vec3(0.0);
  float lum = dot(inkCol, vec3(0.299, 0.587, 0.114));
  float relief = max(dot(dye.rgb, vec3(0.299, 0.587, 0.114)), inkAmt * 0.35);
  float dx = dFdx(relief);
  float dy = dFdy(relief);
  vec3 nrm = normalize(vec3(-dx * 18.0, dy * 18.0, 1.0));
  float spec = pow(max(0.0, dot(nrm, normalize(vec3(0.45, 0.65, 0.85)))), 18.0);
  spec *= smoothstep(1.0, 3.0, -distRim * uDpr);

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

export function createSphereFluidGL(gl, { isPhone = false, emptyVao = null } = {}) {
  const SIM_RES = isPhone ? SPHERE_SIM_RES_PHONE : SPHERE_SIM_RES_DESKTOP;
  const DYE_RES = isPhone ? SPHERE_DYE_RES_PHONE : SPHERE_DYE_RES_DESKTOP;
  const PRESSURE_ITERS = isPhone ? 12 : 14;

  const splatQBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * MAX_SPHERE_SPLAT_COPIES * 3);
  const splatV3Buf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * MAX_SPHERE_SPLAT_COPIES * 3);
  const pktCopyCountBuf = new Int32Array(MAX_SPHERE_SPLAT_BATCH);
  const pktRadiusBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH);
  const pktColorBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 3);
  const pktParamsBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 2);
  const mat3Scratch = new Float32Array(9);

  function compileProgram(vsSrc, fsSrc) {
    const prog = gl.createProgram();
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(vs, vsSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(vs) || 'sphere vs compile error';
      gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteProgram(prog);
      throw new Error(msg);
    }
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(fs) || 'sphere fs compile error';
      gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteProgram(prog);
      throw new Error(msg);
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const msg = gl.getProgramInfoLog(prog) || 'sphere link error';
      gl.deleteProgram(prog);
      throw new Error(msg);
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

  function createCubeFbo(res, fmt) {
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
      gl.clear(gl.COLOR_BUFFER_BIT);
      fbos[face] = fbo;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    return {
      tex,
      fbos,
      res,
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
        return unit;
      },
    };
  }

  function createDoubleCubeFbo(res, fmt) {
    let a = createCubeFbo(res, fmt);
    let b = createCubeFbo(res, fmt);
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

  const rgba16f = probeCubeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
  const r16f = rgba16f && probeCubeFormat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR);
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
  const foldSimFmt = rgba16f2D
    ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
    : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
  const foldDyeFmt = r16f2D
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT }
    : foldSimFmt;

  const formatName = rgba16f ? (r16f ? 'R16F/RGBA16F' : 'RGBA16F') : 'RGBA8';

  const bakeFoldP = compileProgram(QUAD_VS, BAKE_FOLD_FS);
  const splatVelP = compileProgram(QUAD_VS, SPLAT_VEL_FS);
  const splatDyeP = compileProgram(QUAD_VS, SPLAT_DYE_FS);
  const syncVelP = compileProgram(QUAD_VS, SYNC_VEL_FS);
  const syncDyeP = compileProgram(QUAD_VS, SYNC_DYE_FS);
  const curlP = compileProgram(QUAD_VS, CURL_FS);
  const vorticityP = compileProgram(QUAD_VS, VORTICITY_FS);
  const divP = compileProgram(QUAD_VS, DIVERGENCE_FS);
  const pressureP = compileProgram(QUAD_VS, PRESSURE_FS);
  const gradSubP = compileProgram(QUAD_VS, GRAD_SUB_FS);
  const advectVelP = compileProgram(QUAD_VS, ADVECT_VEL_FS);
  const advectDyeP = compileProgram(QUAD_VS, ADVECT_DYE_FS);
  const macCormackDyeP = compileProgram(QUAD_VS, MACCORMACK_DYE_FS);
  const seepDyeP = compileProgram(QUAD_VS, SEEP_DYE_FS);
  const displayP = compileProgram(QUAD_VS, DISPLAY_FS);

  const ownedVao = emptyVao || gl.createVertexArray();
  const velCube = createDoubleCubeFbo(SIM_RES, vecFmt);
  const dyeCube = createDoubleCubeFbo(DYE_RES, vecFmt);
  const dyeTmpCube = createCubeFbo(DYE_RES, vecFmt);
  const pressureCube = createDoubleCubeFbo(SIM_RES, scalarFmt);
  const divCube = createCubeFbo(SIM_RES, scalarNearestFmt);
  const curlCube = createCubeFbo(SIM_RES, scalarFmt);

  // Lazily allocated on first domain with |G| > 1 so bare sphere `1` allocates zero fold LUTs.
  let foldSimFaces = null;
  let foldDyeFaces = null;
  let groupTex = null;
  let bakedDomainKey = null;
  let currentDomain = null;
  let groupSize = 1;
  let idIdx = 0;

  function setPassState() {
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(ownedVao);
  }

  function blitCube(cubeTarget, faceLoc, onFace = null) {
    const res = cubeTarget.res;
    gl.viewport(0, 0, res, res);
    for (let face = 0; face < 6; face++) {
      gl.uniform1i(faceLoc, face);
      if (onFace) onFace(face);
      gl.bindFramebuffer(gl.FRAMEBUFFER, cubeTarget.fbos[face]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  function clearCube(cube) {
    gl.viewport(0, 0, cube.res, cube.res);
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
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function ensureFoldResources() {
    if (!groupTex) {
      groupTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, groupTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    if (!foldSimFaces) foldSimFaces = createFace2DFbos(SIM_RES, foldSimFmt);
    if (!foldDyeFaces) foldDyeFaces = createFace2DFbos(DYE_RES, foldDyeFmt);
  }

  function attachGroupTex(unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, groupTex);
    return unit;
  }

  function bakeGroupAndFolds(domain) {
    const group = Array.isArray(domain.group) && domain.group.length > 0
      ? domain.group
      : [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
    const G = Math.min(MAX_SPHERE_GROUP, group.length);
    groupSize = G;

    if (G <= 1) {
      idIdx = 0;
      return;
    }

    ensureFoldResources();
    if (bakedDomainKey === domain.key) return;
    bakedDomainKey = domain.key;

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

    setPassState();
    gl.useProgram(bakeFoldP.prog);
    gl.uniform1i(bakeFoldP.u.uGroupTex, attachGroupTex(0));
    gl.uniform1i(bakeFoldP.u.uGroupSize, G);
    gl.uniform1i(bakeFoldP.u.uIdIdx, idIdx);

    // Bake foldSimFaces[0..5]
    gl.uniform1i(bakeFoldP.u.uRes, SIM_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 1);
    gl.viewport(0, 0, SIM_RES, SIM_RES);
    for (let face = 0; face < 6; face++) {
      gl.uniform1i(bakeFoldP.u.uFace, face);
      gl.bindFramebuffer(gl.FRAMEBUFFER, foldSimFaces[face].fbo);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Bake foldDyeFaces[0..5]
    gl.uniform1i(bakeFoldP.u.uRes, DYE_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 0);
    gl.viewport(0, 0, DYE_RES, DYE_RES);
    for (let face = 0; face < 6; face++) {
      gl.uniform1i(bakeFoldP.u.uFace, face);
      gl.bindFramebuffer(gl.FRAMEBUFFER, foldDyeFaces[face].fbo);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function runSyncVel() {
    if (groupSize <= 1) return;
    gl.useProgram(syncVelP.prog);
    gl.uniform1i(syncVelP.u.uVelocity, velCube.read.attach(0));
    gl.uniform1i(syncVelP.u.uGroupTex, attachGroupTex(2));
    gl.uniform1i(syncVelP.u.uIdIdx, idIdx);
    gl.uniform1i(syncVelP.u.uRes, SIM_RES);
    blitCube(velCube.write, syncVelP.u.uFace, (face) => {
      gl.uniform1i(syncVelP.u.uFoldFace, foldSimFaces[face].attach(1));
    });
    velCube.swap();
  }

  function runSyncDye(srcCube, dstCube) {
    if (groupSize <= 1) return;
    gl.useProgram(syncDyeP.prog);
    gl.uniform1i(syncDyeP.u.uDye, srcCube.attach(0));
    gl.uniform1i(syncDyeP.u.uGroupTex, attachGroupTex(2));
    gl.uniform1i(syncDyeP.u.uIdIdx, idIdx);
    gl.uniform1i(syncDyeP.u.uRes, DYE_RES);
    blitCube(dstCube, syncDyeP.u.uFace, (face) => {
      gl.uniform1i(syncDyeP.u.uFoldFace, foldDyeFaces[face].attach(1));
    });
  }

  function applySplatPackets(splats) {
    if (!splats || !splats.length || !currentDomain) return;
    const useFold = groupSize > 1 ? 1 : 0;

    // Collect valid sphere packets and process in batches of MAX_SPHERE_SPLAT_BATCH (4).
    // Velocity push packets and dye packets are batched separately so inkOnly wells never
    // trigger velocity passes and 3-4 simultaneous jets execute in a single cubemap pass.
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

    for (let off = 0; off < velPkts.length; off += MAX_SPHERE_SPLAT_BATCH) {
      const n = Math.min(MAX_SPHERE_SPLAT_BATCH, velPkts.length - off);
      for (let m = 0; m < n; m++) {
        const pkt = velPkts[off + m];
        const copies = pkt.splats || pkt.copies || [];
        const cnt = Math.min(MAX_SPHERE_SPLAT_COPIES, copies.length);
        pktCopyCountBuf[m] = cnt;
        pktRadiusBuf[m] = pkt.radius || currentDomain.splatRadius || 0.14;
        const base = m * MAX_SPHERE_SPLAT_COPIES * 3;
        for (let j = 0; j < cnt; j++) {
          const cp = copies[j];
          splatQBuf[base + j * 3] = cp.p[0];
          splatQBuf[base + j * 3 + 1] = cp.p[1];
          splatQBuf[base + j * 3 + 2] = cp.p[2];
          splatV3Buf[base + j * 3] = cp.v[0];
          splatV3Buf[base + j * 3 + 1] = cp.v[1];
          splatV3Buf[base + j * 3 + 2] = cp.v[2];
        }
      }
      gl.useProgram(splatVelP.prog);
      gl.uniform1i(splatVelP.u.uTarget, velCube.read.attach(0));
      gl.uniform1i(splatVelP.u.uFoldFace, 1);
      gl.uniform1i(splatVelP.u.uGroupTex, useFold ? attachGroupTex(2) : 2);
      gl.uniform1i(splatVelP.u.uUseFold, useFold);
      gl.uniform1i(splatVelP.u.uIdIdx, idIdx);
      gl.uniform1i(splatVelP.u.uRes, SIM_RES);
      gl.uniform3fv(splatVelP.u.uSplatQ, splatQBuf);
      gl.uniform3fv(splatVelP.u.uSplatV3, splatV3Buf);
      gl.uniform1i(splatVelP.u.uPktCount, n);
      gl.uniform1iv(splatVelP.u.uPktCopyCount, pktCopyCountBuf);
      gl.uniform1fv(splatVelP.u.uPktRadius, pktRadiusBuf);
      blitCube(velCube.write, splatVelP.u.uFace, useFold ? (face) => {
        gl.uniform1i(splatVelP.u.uFoldFace, foldSimFaces[face].attach(1));
      } : null);
      velCube.swap();
    }

    for (let off = 0; off < dyePkts.length; off += MAX_SPHERE_SPLAT_BATCH) {
      const n = Math.min(MAX_SPHERE_SPLAT_BATCH, dyePkts.length - off);
      for (let m = 0; m < n; m++) {
        const pkt = dyePkts[off + m];
        const copies = pkt.splats || pkt.copies || [];
        const cnt = Math.min(MAX_SPHERE_SPLAT_COPIES, copies.length);
        const radius = pkt.radius || currentDomain.splatRadius || 0.14;
        const dyeRadius = pkt.dyeRadius || radius;
        const color = pkt.color || [0.3, 0.85, 0.8];
        pktCopyCountBuf[m] = cnt;
        pktColorBuf[m * 3] = color[0];
        pktColorBuf[m * 3 + 1] = color[1];
        pktColorBuf[m * 3 + 2] = color[2];
        pktParamsBuf[m * 2] = dyeRadius;
        pktParamsBuf[m * 2 + 1] = pkt.inkOnly ? 1.0 : 0.0;
        const base = m * MAX_SPHERE_SPLAT_COPIES * 3;
        for (let j = 0; j < cnt; j++) {
          const cp = copies[j];
          splatQBuf[base + j * 3] = cp.p[0];
          splatQBuf[base + j * 3 + 1] = cp.p[1];
          splatQBuf[base + j * 3 + 2] = cp.p[2];
        }
      }
      gl.useProgram(splatDyeP.prog);
      gl.uniform1i(splatDyeP.u.uTarget, dyeCube.read.attach(0));
      gl.uniform1i(splatDyeP.u.uFoldFace, 1);
      gl.uniform1i(splatDyeP.u.uGroupTex, useFold ? attachGroupTex(2) : 2);
      gl.uniform1i(splatDyeP.u.uUseFold, useFold);
      gl.uniform1i(splatDyeP.u.uIdIdx, idIdx);
      gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
      gl.uniform3fv(splatDyeP.u.uSplatQ, splatQBuf);
      gl.uniform1i(splatDyeP.u.uPktCount, n);
      gl.uniform1iv(splatDyeP.u.uPktCopyCount, pktCopyCountBuf);
      gl.uniform3fv(splatDyeP.u.uPktColor, pktColorBuf);
      gl.uniform2fv(splatDyeP.u.uPktParams, pktParamsBuf);
      blitCube(dyeCube.write, splatDyeP.u.uFace, useFold ? (face) => {
        gl.uniform1i(splatDyeP.u.uFoldFace, foldDyeFaces[face].attach(1));
      } : null);
      dyeCube.swap();
    }
  }

  return {
    simFaceRes: SIM_RES,
    dyeFaceRes: DYE_RES,
    dyeRes: 2 * DYE_RES,
    pressureIters: PRESSURE_ITERS,
    format: formatName,

    setDomain(domain, { preserve = false } = {}) {
      if (!domain || domain.kind !== 'S') return;
      currentDomain = domain;
      bakeGroupAndFolds(domain);
      setPassState();
      if (preserve) {
        if (groupSize > 1) {
          runSyncVel();
          runSyncDye(dyeCube.read, dyeCube.write);
          dyeCube.swap();
        }
      } else {
        clearAll();
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
    },

    clear() {
      clearAll();
    },

    step({ dt = 1 / 60, splats = null, velFade = 0.985, dyeFade = 0.9975, curlStrength = 28.0, seepRate = 0, seepCap = 0.7, seepReach = 2 } = {}) {
      if (!currentDomain) return false;
      setPassState();

      if (splats && splats.length > 0) {
        applySplatPackets(splats);
      }

      // 1. Curl on S^2
      gl.useProgram(curlP.prog);
      gl.uniform1i(curlP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(curlP.u.uRes, SIM_RES);
      blitCube(curlCube, curlP.u.uFace);

      // 2. Vorticity confinement on S^2
      gl.useProgram(vorticityP.prog);
      gl.uniform1i(vorticityP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(vorticityP.u.uCurl, curlCube.attach(1));
      gl.uniform1i(vorticityP.u.uRes, SIM_RES);
      gl.uniform1f(vorticityP.u.uCurlStrength, curlStrength);
      gl.uniform1f(vorticityP.u.uDt, dt);
      blitCube(velCube.write, vorticityP.u.uFace);
      velCube.swap();

      // 3. Covariant divergence on S^2
      gl.useProgram(divP.prog);
      gl.uniform1i(divP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(divP.u.uRes, SIM_RES);
      blitCube(divCube, divP.u.uFace);

      // 4. Full-sphere damped Jacobi pressure solve (warm-start 0.8 on iter 0, NO domain-copy freeze)
      gl.useProgram(pressureP.prog);
      gl.uniform1i(pressureP.u.uDivergence, divCube.attach(1));
      gl.uniform1i(pressureP.u.uRes, SIM_RES);
      gl.uniform1f(pressureP.u.uOmega, PRESSURE_OMEGA);
      for (let i = 0; i < PRESSURE_ITERS; i++) {
        gl.uniform1f(pressureP.u.uScale, i === 0 ? 0.8 : 1.0);
        gl.uniform1i(pressureP.u.uPressure, pressureCube.read.attach(0));
        blitCube(pressureCube.write, pressureP.u.uFace);
        pressureCube.swap();
      }

      // 5. Pressure gradient subtraction
      gl.useProgram(gradSubP.prog);
      gl.uniform1i(gradSubP.u.uPressure, pressureCube.read.attach(0));
      gl.uniform1i(gradSubP.u.uVelocity, velCube.read.attach(1));
      gl.uniform1i(gradSubP.u.uRes, SIM_RES);
      blitCube(velCube.write, gradSubP.u.uFace);
      velCube.swap();

      // 6. Velocity RK2 geodesic advection + exact parallel transport
      const velDissip = Math.pow(velFade, dt * 60.0);
      gl.useProgram(advectVelP.prog);
      gl.uniform1i(advectVelP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(advectVelP.u.uRes, SIM_RES);
      gl.uniform1f(advectVelP.u.uDt, dt);
      gl.uniform1f(advectVelP.u.uDissip, velDissip);
      blitCube(velCube.write, advectVelP.u.uFace);
      velCube.swap();

      // 7. Orbifold symmetry sync ONCE per step after advectVel (skipped when |G| == 1)
      if (groupSize > 1) runSyncVel();

      // 8. Dye RK2 advection predictor -> dyeTmpCube (with syncDye if |G| > 1)
      const dyeDissip = Math.pow(dyeFade, dt * 60.0);
      gl.useProgram(advectDyeP.prog);
      gl.uniform1i(advectDyeP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(advectDyeP.u.uDye, dyeCube.read.attach(1));
      gl.uniform1i(advectDyeP.u.uRes, DYE_RES);
      gl.uniform1f(advectDyeP.u.uDt, dt);
      gl.uniform1f(advectDyeP.u.uDissip, 1.0);
      if (groupSize > 1) {
        blitCube(dyeCube.write, advectDyeP.u.uFace);
        runSyncDye(dyeCube.write, dyeTmpCube);
      } else {
        blitCube(dyeTmpCube, advectDyeP.u.uFace);
      }

      // 9. MacCormack dye correction clamped against local geodesic neighborhood around pBack
      gl.useProgram(macCormackDyeP.prog);
      gl.uniform1i(macCormackDyeP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(macCormackDyeP.u.uDye, dyeCube.read.attach(1));
      gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpCube.attach(2));
      gl.uniform1i(macCormackDyeP.u.uRes, DYE_RES);
      gl.uniform1f(macCormackDyeP.u.uDt, dt);
      gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
      blitCube(dyeCube.write, macCormackDyeP.u.uFace);
      dyeCube.swap();

      // 10. Geodesic 8-tap seep into bare ground (Jets print)
      if (seepRate > 0 && seepCap > 0) {
        const effRate = 1.0 - Math.pow(1.0 - seepRate, dt * 60.0);
        const reachRad = seepReach * (Math.PI / 512.0);
        gl.useProgram(seepDyeP.prog);
        gl.uniform1i(seepDyeP.u.uDye, dyeCube.read.attach(0));
        gl.uniform1i(seepDyeP.u.uRes, DYE_RES);
        gl.uniform1f(seepDyeP.u.uRate, effRate);
        gl.uniform1f(seepDyeP.u.uCap, seepCap);
        gl.uniform1f(seepDyeP.u.uReachRad, reachRad);
        blitCube(dyeCube.write, seepDyeP.u.uFace);
        dyeCube.swap();
      }

      // 11. Final dye symmetry sync (skipped when |G| == 1)
      if (groupSize > 1) {
        runSyncDye(dyeCube.read, dyeCube.write);
        dyeCube.swap();
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return true;
    },

    render({ wPx, hPx, W, H, cx, cy, Rpx, dark = false, picToDom = null, before = null, nTaps = 0, open = 0, turn = 0 } = {}) {
      if (!currentDomain) return false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      setPassState();

      gl.useProgram(displayP.prog);
      gl.uniform1i(displayP.u.uDyeCube, dyeCube.read.attach(0));
      gl.uniform2f(displayP.u.uCenter, cx, cy);
      gl.uniform1f(displayP.u.uRpx, Rpx);
      gl.uniform1f(displayP.u.uDpr, wPx / W);
      gl.uniform2f(displayP.u.uSize, W, H);
      gl.uniform2f(displayP.u.uInvPxScale, W / wPx, H / hPx);
      gl.uniform1f(displayP.u.uDark, dark ? 1.0 : 0.0);
      gl.uniform1i(displayP.u.uTaps, nTaps);
      gl.uniform1f(displayP.u.uOpen, open);
      gl.uniform1f(displayP.u.uTurn, turn);

      const V = (picToDom && picToDom.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const Vt = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];
      gl.uniformMatrix3fv(displayP.u.uPicToDom, false, toColMajor3(Vt, mat3Scratch));
      if (nTaps > 1 && before && before.view) {
        const B = before.view;
        const Bt = [B[0], B[3], B[6], B[1], B[4], B[7], B[2], B[5], B[8]];
        gl.uniformMatrix3fv(displayP.u.uPicToDomPrev, false, toColMajor3(Bt, mat3Scratch));
      }

      gl.bindVertexArray(ownedVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      return true;
    },

    destroy() {
      const delCube = (c) => {
        if (!c) return;
        for (let i = 0; i < 6; i++) gl.deleteFramebuffer(c.fbos[i]);
        gl.deleteTexture(c.tex);
      };
      delCube(velCube.read); delCube(velCube.write);
      delCube(dyeCube.read); delCube(dyeCube.write);
      delCube(dyeTmpCube);
      delCube(pressureCube.read); delCube(pressureCube.write);
      delCube(divCube); delCube(curlCube);
      if (foldSimFaces) for (const f of foldSimFaces) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
      if (foldDyeFaces) for (const f of foldDyeFaces) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
      if (groupTex) gl.deleteTexture(groupTex);
      for (const p of [bakeFoldP, splatVelP, splatDyeP, syncVelP, syncDyeP, curlP, vorticityP, divP, pressureP, gradSubP, advectVelP, advectDyeP, macCormackDyeP, seepDyeP, displayP]) {
        gl.deleteProgram(p.prog);
      }
    },
  };
}
