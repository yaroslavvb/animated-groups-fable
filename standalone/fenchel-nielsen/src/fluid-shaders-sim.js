// fluid-shaders-sim.js — GLSL ES 3.00 simulation shaders & shared math snippets for fluid-gl.js.

export const MAX_FLUID_WALLS = 48;
export const MAX_SPLAT_COPIES = 12;
export const MAX_BATCH_COPIES = 80;
export const MAX_BATCH_JETS = 12;

export const SPARK_N = 512;
export const SPARK_EMITTERS = 40;
export const SPECK_N = 48;

export const QUAD_VS = `#version 300 es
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
export const ROSETTE_GLSL = `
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

export const HYP_GLSL = `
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

export const OCT_GLSL = `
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

export const WALL_UBO_GLSL = `
layout(std140) uniform WallBlock {
  vec4 uWallW[48];
  vec4 uWallInv0[48];
  vec4 uWallInv1[48];
  vec4 uWallInv2[48];
};`;

export const BAKE_FOLD_LUT_FS = `#version 300 es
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

export const REMAP_FS = `#version 300 es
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

export const SPLAT_VEL_FS = `#version 300 es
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

export const SPLAT_DYE_FS = `#version 300 es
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

// (The block is as long as fluid-gl.js fills it: MAX_BATCH_COPIES places, then as many pushes, then MAX_BATCH_JETS
// colours and ranges. The lengths are written from the constants, here and in the loops below. With the constant at
// 80 and the lengths still spelled 64, the shader read its colours and ranges 16 places early and every batch laid
// nothing: the Jets had no ink on a hyperbolic or a flat surface, from 94e768eb until this.)
export const SPLAT_UBO_GLSL = `
layout(std140) uniform SplatBlock {
  vec4 uBatchQ[${MAX_BATCH_COPIES}];
  vec4 uBatchV[${MAX_BATCH_COPIES}];
  vec4 uJetColor[${MAX_BATCH_JETS}];
  vec4 uJetRange[${MAX_BATCH_JETS}];
};`;

export const BATCH_SPLAT_VEL_FS = `#version 300 es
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
    for (int i = 0; i < ${MAX_BATCH_COPIES}; i++) {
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
    for (int i = 0; i < ${MAX_BATCH_COPIES}; i++) {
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
    for (int i = 0; i < ${MAX_BATCH_COPIES}; i++) {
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

export const BATCH_SPLAT_DYE_FS = `#version 300 es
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
      for (int i = iStart; i < iEnd && i < ${MAX_BATCH_COPIES}; i++) {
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
      for (int i = iStart; i < iEnd && i < ${MAX_BATCH_COPIES}; i++) {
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
      for (int i = iStart; i < iEnd && i < ${MAX_BATCH_COPIES}; i++) {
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

export const SYNC_VEL_FS = `#version 300 es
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

export const SYNC_DYE_FS = `#version 300 es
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
    vec4 col = (bestK == 0) ? texelFetch(uDye, ij, 0) : textureLod(uDye, bestUv, 0.0);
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
  o = textureLod(uDye, f.xy, 0.0);
}`;

export const CURL_FS = `#version 300 es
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

export const VORTICITY_FS = `#version 300 es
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
uniform float uVelSmooth;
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
  if (uVelSmooth > 1e-4) {
    vec2 vL = texture(uVelocity, uv - vec2(h, 0.0)).xy;
    vec2 vR = texture(uVelocity, uv + vec2(h, 0.0)).xy;
    vec2 vB = texture(uVelocity, uv - vec2(0.0, h)).xy;
    vec2 vT = texture(uVelocity, uv + vec2(0.0, h)).xy;
    vel = mix(vel, 0.25 * (vL + vR + vB + vT), clamp(uVelSmooth, 0.0, 0.25));
  }
  float sp = length(vel);
  if (sp > 28.0) vel *= 28.0 / sp;
  if (isFolded) {
    float sigma = fSim.x < 0.0 ? -1.0 : 1.0;
    vel = vec2(fSim.z * vel.x + fSim.w * vel.y, sigma * (-fSim.w * vel.x + fSim.z * vel.y));
  }
  o = vec4(vel, 0.0, 1.0);
}`;

export const DIVERGENCE_FS = `#version 300 es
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

export const CLEAR_PRESSURE_FS = `#version 300 es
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

export const PRESSURE_FS = `#version 300 es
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

export const GRAD_SUB_FS = `#version 300 es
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

export const ADVECT_VEL_FS = `#version 300 es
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

export const ADVECT_DYE_FS = `#version 300 es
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
uniform int uHasFunnel;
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
  bool isHome = true;
  if (uFuseSync != 0) {
    vec4 fDye = texelFetch(uFoldDye, ij, 0);
    if (fDye.z <= 0.5) {
      isHome = false;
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
  vec4 outC = uDissip * textureLod(uDye, uvPrev, 0.0);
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
  if (uMode == 0 && uHasFunnel != 0) {
    vec2 zF = uvToZ(uv, uDomCenter, uDomHalf);
    float r2F = dot(zF, zF);
    float fMask = smoothstep(0.935, 0.84, r2F);
    if (isHome) {
      float bEdge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
      fMask *= smoothstep(0.002, 0.025, bEdge);
    }
    outC *= fMask;
  }
  o = outC;
}`;

export const MACCORMACK_DYE_FS = `#version 300 es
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
uniform int uHasFunnel;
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
  bool isHome = true;
  if (uFuseSync != 0) {
    vec4 fDye = texelFetch(uFoldDye, ij, 0);
    if (fDye.z <= 0.5) {
      isHome = false;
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

  vec4 phi0 = textureLod(uDye, uv, 0.0);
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
  if (uMode == 0 && uHasFunnel != 0) {
    vec2 zF = uvToZ(uv, uDomCenter, uDomHalf);
    float r2F = dot(zF, zF);
    float fMask = smoothstep(0.935, 0.84, r2F);
    if (isHome) {
      float bEdge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
      fMask *= smoothstep(0.002, 0.025, bEdge);
    }
    outC *= fMask;
  }
  o = outC;
}`;

// Ink seeps into bare ground (the Jets print; off in the Fluid print). A texel that holds less ink than uCap takes
// thin ink UNDER what it holds, in the colour of the ink a few texels round it, at most uRate of that ink a frame:
// what no stream reaches (the far side of a funnel, the top of a cusp, a line beside a mirror, the fluid's grid where
// it is too coarse to carry a stream) fills from its edge, a few texels a second, and what a stream has inked is
// left as it is.
export const SEEP_DYE_FS = `#version 300 es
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
  vec4 cur = folded ? textureLod(uDye, uvFold, 0.0) : texelFetch(uDye, ij, 0);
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
