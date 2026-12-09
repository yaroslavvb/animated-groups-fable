// fluid-shaders-display.js — GLSL ES 3.00 display, shutter, flow-blur, and spark/speck shaders for fluid-gl.js.

import { PEIRCE_GLSL } from './sphere-chart.js';
import { SRGB_LINEAR_GLSL } from '../../two-features-two-handles/src/motion-60hz.js';
import {
  MAX_FLUID_WALLS,
  MAX_SPLAT_COPIES,
  MAX_BATCH_COPIES,
  MAX_BATCH_JETS,
  SPARK_EMITTERS,
  SPECK_N,
  QUAD_VS,
  ROSETTE_GLSL,
  HYP_GLSL,
  OCT_GLSL,
  WALL_UBO_GLSL,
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
} from './fluid-shaders-sim.js';

export const CUSP_DISPLAY_UNIFORMS_GLSL = `
uniform int uCuspCount;
uniform mat3 uCuspInv[4];
uniform vec2 uCuspSRange;
uniform vec2 uCuspDyeSize;
uniform sampler2D uCuspDye0;
uniform sampler2D uCuspDye1;
uniform sampler2D uCuspDye2;
uniform sampler2D uCuspDye3;`;

export const CUSP_DISPLAY_GLSL = `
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
// How much of what blendCuspInkH has given this pixel is a cusp's own ink: its weights summed, and how many times it
// was asked (once a tap of the shutter). The zoom window of the hyperbolic display stands aside by their mean
// (applyHypChild): up a cusp the picture is the cusp's own solver's, which the window knows nothing of.
float gCuspWSum = 0.0;
float gCuspWCount = 0.0;
float cuspInkShare() {
  return gCuspWCount > 0.0 ? clamp(gCuspWSum / gCuspWCount, 0.0, 1.0) : 0.0;
}
vec4 blendCuspInkH(vec4 base, vec3 q) {
  gCuspWCount += 1.0;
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
  vec4 cInk = vec4(0.0);
  if (bestS < uCuspSRange.y) {
    float epsY = 0.5 / max(1.0, uCuspDyeSize.y);
    float v = clamp((bestS - uCuspSRange.x) / max(1e-5, uCuspSRange.y - uCuspSRange.x), epsY, 1.0 - epsY);
    cInk = sampleCuspDye(bestC, vec2(fract(bestX), v)) * smoothstep(uCuspSRange.y, uCuspSRange.y - 0.65, bestS);
  }
  float w = smoothstep(0.60, 0.95, bestS);
  gCuspWSum += w;
  return mix(base, cInk, w);
}`;

export const SPARK_UPDATE_FS = `#version 300 es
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
uniform int uHasFunnel;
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
      if (uv.x < 0.003 || uv.x > 0.997 || uv.y < 0.003 || uv.y > 0.997 || dot(z, z) > (uHasFunnel != 0 ? 0.90 : 0.985)) lay = true;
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
      if (dot(z, z) > (uHasFunnel != 0 ? 0.84 : 0.9)) bad = true;
      else if (uHasFunnel != 0 && length(texture(uVelocity, uv).xy) < 0.04) bad = true;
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

export const SPARK_DRAW_VS = `#version 300 es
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

export const SPARK_DRAW_FS = `#version 300 es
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
export const SPARK_FADE_FS = `#version 300 es
precision highp float;
precision highp int;
out vec4 o;
void main() {
  o = vec4(0.0);
}`;

/** The ink with the sparks over it: what the picture is drawn from while there are any. */
export const SPARK_LIT_FS = `#version 300 es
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

export const DISPLAY_FS = `#version 300 es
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
uniform int uHasFunnel;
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
  vec2 zH = toDisc(q);
  vec2 uvH = (zH - uDomCenter) / (2.0 * uDomHalf) + 0.5;
  if (uHasFunnel != 0 && (uvH.x < 0.0 || uvH.x > 1.0 || uvH.y < 0.0 || uvH.y > 1.0)) {
    return blendCuspInkH(vec4(0.0), q);
  }
  vec4 base = sampleDyeFilter(uDye, zToUv(zH, uDomCenter, uDomHalf), float(uDyeRes), 0);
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

export const DISPLAY_VS = `#version 300 es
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

export const SHADE_FLUID_GLSL = `
uniform float uMsCascade;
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
  vec2 uvRot = mat2(0.8, -0.6, 0.6, 0.8) * uv;
  vec2 p2 = uvRot * (period * 2.0) + vec2(-0.17 * t, 0.13 * t);
  float e = 0.08;
  float c0 = msGradNoise(p1, period) + 0.45 * msGradNoise(p2, period * 2.0);
  float cx = msGradNoise(p1 + vec2(e, 0.0), period) + 0.45 * msGradNoise(p2 + vec2(2.0 * e, 0.0), period * 2.0);
  float cy = msGradNoise(p1 + vec2(0.0, e), period) + 0.45 * msGradNoise(p2 + vec2(0.0, 2.0 * e), period * 2.0);
  return vec3((cy - c0) / e, -(cx - c0) / e, c0);
}
vec3 msCascade(vec2 uv, float res, float ppt, float simTime, float activity) {
  float fade = smoothstep(2.2, 3.2, ppt) * activity;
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

export const SAMPLE_CLAMPED_GLSL = `
uniform int uHasFunnel;
vec4 sampleDyeClamped(sampler2D tex, vec2 uv, float res, int filt, float mag, float ppt, float simTime) {
  if (uHasFunnel != 0 && (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)) return vec4(0.0);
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
    if (uMsCascade > 0.5 && ppt > 2.2) {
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
}
float hypConformalLod(vec2 pos, int chart, vec4 uhp, vec2 center, float rpx, float dpr, vec2 uvDom, vec2 domCenter, vec2 domHalf, float res) {
  float screenMetric;
  if (chart == 1) {
    screenMetric = 1.0 / max(1.0, uhp.x - pos.y);
  } else {
    vec2 p = (pos - center) / max(1.0, rpx);
    float r2 = min(dot(p, p), 0.9995);
    screenMetric = (chart == 2 ? 1.0 : 2.0) / (max(1e-3, 1.0 - r2) * max(1.0, rpx));
  }
  vec2 zDom = domCenter + (uvDom * 2.0 - 1.0) * domHalf;
  float domScaleZ = 0.5 * max(1e-4, 1.0 - min(dot(zDom, zDom), 0.9995));
  float texPerCss = screenMetric * domScaleZ * res / (2.0 * max(1e-3, min(domHalf.x, domHalf.y)));
  float texPerPhys = texPerCss / max(1.0, dpr);
  return texPerPhys > 1.0 ? clamp(log2(texPerPhys), 0.0, 5.5) : 0.0;
}
vec4 sampleDyeClampedLod(sampler2D tex, vec2 uv, float res, int filt, float mag, float ppt, float simTime, float lod, float useMip) {
  if (uHasFunnel != 0 && (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)) return vec4(0.0);
  if (useMip > 0.5 && lod > 0.15) {
    float epsM = min(0.25, (0.5 * exp2(min(lod, 4.0))) / res);
    vec4 mipCol = clamp(textureLod(tex, clamp(uv, vec2(epsM), vec2(1.0 - epsM)), lod), vec4(0.0), vec4(1.0));
    if (lod >= 0.75 || filt == 1) return mipCol;
    vec4 baseCol = sampleDyeClamped(tex, uv, res, filt, mag, ppt, simTime);
    return mix(baseCol, mipCol, smoothstep(0.15, 0.75, lod));
  }
  return sampleDyeClamped(tex, uv, res, filt, mag, ppt, simTime);
}`;

export const FOLD_H_DISPLAY_GLSL = `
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

export const HYP_CHILD_UNIFORMS_GLSL = `
uniform sampler2D uHypChildDye;
uniform vec2 uHypChildParams; // (halfR > 0 ? 1/(2*halfR) : 0, blendWeight)
uniform float uHypChildDyeRes;
uniform mat3 uHypChildInvC;
`;
export const HYP_CHILD_SAMPLE_GLSL = `
vec2 screenToZPicH(vec2 pos, int chart, vec4 uhpParam, vec2 center, float rpx) {
  if (chart == 1) {
    vec2 uhp = vec2((pos.x - center.x) / uhpParam.y, max(0.002, (uhpParam.x - pos.y) / uhpParam.y));
    float r2 = dot(uhp, uhp);
    float rx = uhp.x / uhp.y;
    float ry = (r2 - 1.0) / (2.0 * uhp.y);
    float pz = (r2 + 1.0) / (2.0 * uhp.y);
    vec3 qPic = vec3(uhpParam.z * rx + uhpParam.w * ry, -uhpParam.w * rx + uhpParam.z * ry, pz);
    vec3 qChild = uHypChildInvC * qPic;
    return qChild.xy / max(1.0, 1.0 + qChild.z);
  }
  vec2 zPic;
  if (chart == 2) {
    vec2 k = vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx);
    float r2 = min(0.9995, dot(k, k));
    zPic = k / (1.0 + sqrt(max(1e-4, 1.0 - r2)));
  } else {
    zPic = vec2((pos.x - center.x) / rpx, -(pos.y - center.y) / rpx);
  }
  float zp2 = min(0.9995, dot(zPic, zPic));
  float denom = 1.0 / max(5e-4, 1.0 - zp2);
  vec3 qPic = vec3(2.0 * zPic * denom, (1.0 + zp2) * denom);
  vec3 qChild = uHypChildInvC * qPic;
  return qChild.xy / max(1.0, 1.0 + qChild.z);
}
vec4 applyHypChild(vec4 baseDye, vec2 pos, float mag) {
  if (uHypChildParams.y > 0.001 && uHypChildParams.x > 0.0 && uHypChildDyeRes > 1.0) {
    // (up a cusp the base picture is the cusp's own solver's ink, and the window stands aside for it by as much as
    // that ink was blended in. The window is fed by the disc's grid alone, which has no flow up a cusp and none of
    // the cusp's ink: left over it, the cusp's wells stood as flat discs, one inside another, with a seam where the
    // window ended. His note of Tue 8 Dec 2026, on 24 with a cusp.)
    float keep = 1.0 - cuspInkShare();
    if (keep <= 0.002) return baseDye;
    vec2 zChild = screenToZPicH(pos, uChart, uUhp, uCenter, uRpx);
    vec2 cUv = zChild * uHypChildParams.x + 0.5;
    float edgeMin = min(min(cUv.x, 1.0 - cUv.x), min(cUv.y, 1.0 - cUv.y));
    if (edgeMin > 0.004) {
      float t = clamp((edgeMin - 0.004) / 0.085, 0.0, 1.0);
      float edge = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
      float cMag = uFilter == 0 ? viewMagFromUv(cUv, uHypChildDyeRes) : 0.0;
      float cPpt = uFilter == 0 ? viewPptFromUv(cUv, uHypChildDyeRes) : 0.0;
      vec4 childCol = sampleDyeClamped(uHypChildDye, cUv, uHypChildDyeRes, uFilter, max(mag, cMag), cPpt, uSimTime);
      return mix(baseDye, childCol, edge * uHypChildParams.y * keep);
    }
  }
  return baseDye;
}
`;

export const DISPLAY_H_FS = `#version 300 es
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
uniform float uUseMip;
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
      vec2 uvTap = uHasFunnel != 0 ? ((toDisc(qs) - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(toDisc(qs), uDomCenter, uDomHalf);
      float lodTap = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvTap, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
      dye += blendCuspInkH(sampleDyeClampedLod(uDye, uvTap, float(uDyeRes), uFilter, 0.0, 0.0, 0.0, lodTap, uUseMip), qs);
    }
    dye /= float(taps);
    dye = applyHypChild(dye, pos, 0.0);
  } else {
    vec3 q = foldHypQ(pos, uChart, uUhp, uCenter, uRpx, uPicToDom, uWallCount, uMaxFoldSteps, uInradiusCosh);
    vec2 uvDom = uHasFunnel != 0 ? ((toDisc(q) - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(toDisc(q), uDomCenter, uDomHalf);
    float mag = uFilter == 0 ? viewMagFromUv(uvDom, float(uDyeRes)) : 0.0;
    float ppt = uFilter == 0 ? viewPptFromUv(uvDom, float(uDyeRes)) : 0.0;
    float lod = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvDom, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
    dye = blendCuspInkH(sampleDyeClampedLod(uDye, uvDom, float(uDyeRes), uFilter, mag, ppt, uSimTime, lod, uUseMip), q);
    dye = applyHypChild(dye, pos, mag);
    float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
    o = shadeFluid(dye, uDark, rimCov, rimSoft, 1.0, specMask, mag);
    return;
  }
  float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  o = shadeFluid(dye, uDark, rimCov, rimSoft, 1.0, specMask, 0.0);
}`;

export const DISPLAY_H_FAST_FS = `#version 300 es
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
uniform float uUseMip;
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
      vec2 uvOnce = uHasFunnel != 0 ? ((toDisc(q) - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(toDisc(q), uDomCenter, uDomHalf);
      float lodOnce = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvOnce, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
      dye = blendCuspInkH(sampleDyeClampedLod(uDye, uvOnce, float(uDyeRes), uFilter, 0.0, 0.0, 0.0, lodOnce, uUseMip), q);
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
          vec2 uvTap = uHasFunnel != 0 ? ((zTap - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(zTap, uDomCenter, uDomHalf);
          float lodTap = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvTap, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
          dye += blendCuspInkH(sampleDyeClampedLod(uDye, uvTap, float(uDyeRes), uFilter, 0.0, 0.0, 0.0, lodTap, uUseMip), v / s);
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
          vec2 uvTap = uHasFunnel != 0 ? ((toDisc(qj) - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(toDisc(qj), uDomCenter, uDomHalf);
          float lodTap = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvTap, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
          dye += blendCuspInkH(sampleDyeClampedLod(uDye, uvTap, float(uDyeRes), uFilter, 0.0, 0.0, 0.0, lodTap, uUseMip), qj);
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
          vec2 uvTap = uHasFunnel != 0 ? ((toDisc(q) - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(toDisc(q), uDomCenter, uDomHalf);
          float lodTap = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvTap, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
          dye += blendCuspInkH(sampleDyeClampedLod(uDye, uvTap, float(uDyeRes), uFilter, 0.0, 0.0, 0.0, lodTap, uUseMip), q);
        }
      }
      dye *= invTaps;
    }
    dye = applyHypChild(dye, pos, 0.0);
  } else {
    vec3 q = foldHypQ(pos, uChart, uUhp, uCenter, uRpx, uPicToDom, uWallCount, uMaxFoldSteps, uInradiusCosh);
    vec2 uvDom = uHasFunnel != 0 ? ((toDisc(q) - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(toDisc(q), uDomCenter, uDomHalf);
    float mag = uFilter == 0 ? viewMagFromUv(uvDom, float(uDyeRes)) : 0.0;
    float ppt = uFilter == 0 ? viewPptFromUv(uvDom, float(uDyeRes)) : 0.0;
    float lod = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvDom, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
    dye = blendCuspInkH(sampleDyeClampedLod(uDye, uvDom, float(uDyeRes), uFilter, mag, ppt, uSimTime, lod, uUseMip), q);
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
export const FLOW_FLUID_H_FS = `#version 300 es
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

export const BAKE_DISPLAY_UV_FS = `#version 300 es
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
uniform int uHasFunnel;
out vec4 o;
` + HYP_GLSL + FOLD_H_DISPLAY_GLSL + `
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float distRim = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
  float rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;
  vec3 q = foldHypQ(pos, uChart, uUhp, uCenter, uRpx, uPicToDom, uWallCount, uMaxFoldSteps, uInradiusCosh);
  vec2 uvDom = uHasFunnel != 0 ? ((toDisc(q) - uDomCenter) / (2.0 * uDomHalf) + 0.5) : zToUv(toDisc(q), uDomCenter, uDomHalf);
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

export const DISPLAY_CACHED_H_FS = `#version 300 es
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
uniform float uUseMip;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;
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
  float lod = uUseMip > 0.5 ? hypConformalLod(pos, uChart, uUhp, uCenter, uRpx, uDpr, uvRec.xy, uDomCenter, uDomHalf, float(uDyeRes)) : 0.0;
  vec4 dye;
  if (uCuspCount > 0 && uvRec.z >= 0.0) {
    int cIdx = clamp(int(floor(uvRec.z)), 0, 3);
    float uCusp = clamp(uvRec.z - float(cIdx), 0.0, 0.99999);
    float bestS = uvRec.w;
    vec4 cInk = vec4(0.0);
    if (bestS < uCuspSRange.y) {
      float epsY = 0.5 / max(1.0, uCuspDyeSize.y);
      float vCusp = clamp((bestS - uCuspSRange.x) / max(1e-5, uCuspSRange.y - uCuspSRange.x), epsY, 1.0 - epsY);
      cInk = sampleCuspDye(cIdx, vec2(uCusp, vCusp)) * smoothstep(uCuspSRange.y, uCuspSRange.y - 0.65, bestS);
    }
    float w = smoothstep(0.60, 0.95, bestS);
    gCuspWSum = w;
    gCuspWCount = 1.0;
    if (w >= 0.9999) {
      dye = cInk;
    } else {
      vec4 base = sampleDyeClampedLod(uDye, uvRec.xy, float(uDyeRes), uFilter, mag, ppt, uSimTime, lod, uUseMip);
      dye = mix(base, cInk, w);
    }
  } else {
    dye = sampleDyeClampedLod(uDye, uvRec.xy, float(uDyeRes), uFilter, mag, ppt, uSimTime, lod, uUseMip);
  }
  dye = applyHypChild(dye, pos, mag);
  float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
  o = shadeFluid(dye, uDark, rimCov, rimSoft, 1.0, specMask, mag);
}`;

export const DISPLAY_E_FS = `#version 300 es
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
uniform float uUseMip;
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
    resCol = clamp(resCol + (0.14 * mag) * (t2 - nbAvg), nbMin, nbMax);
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
  if (uUseMip > 0.5 && uEuclidChart == 2 && ppt > 0.0 && ppt < 0.78) {
    float lodE = clamp(log2(1.0 / max(0.02, ppt)), 0.0, 4.0);
    vec4 mipCol = clamp(textureLod(tex, uv, lodE), vec4(0.0), vec4(1.0));
    resCol = mix(resCol, mipCol, smoothstep(0.78, 0.42, ppt));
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
          vec2 xmJ = mix(xm0J, xmPJ, tFrac);
          vec4 tc = evalDyeAtXm(xmJ, uFrieze, uFilter, 0.0, 0.0, 0.0);
          if (uChildRect.w > 0.001) tc = applyChildDyeE(tc, xmJ, 0.0);
          dye += tc * fadeJ;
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
          vec2 xmJ = mix(xm0J, xmPJ, tFrac);
          vec4 tc = evalDyeAtXm(xmJ, 0, uFilter, 0.0, 0.0, 0.0);
          if (uChildRect.w > 0.001) tc = applyChildDyeE(tc, xmJ, 0.0);
          dye += tc;
        }
      } else {
        vec2 xp = vec2(uVi0p.x * wp.x + uVi0p.y * wp.y + uVi0p.z, uVi1p.x * wp.x + uVi1p.y * wp.y + uVi1p.z);
        for (int j = 0; j < 8; j++) {
          if (j >= taps) break;
          vec2 xmJ = mix(xm, xp, uOpen * (float(j) + ph) / float(taps));
          vec4 tc = evalDyeAtXm(xmJ, uFrieze, uFilter, 0.0, 0.0, 0.0);
          if (uChildRect.w > 0.001) tc = applyChildDyeE(tc, xmJ, 0.0);
          dye += tc * infFade;
        }
      }
      dye /= float(taps);
    } else {
      dye = evalDyeAtXm(xm, uFrieze, uFilter, magC, pptC, uSimTime);
      if (uChildRect.w > 0.001 && uChildDyeRes > 1.0) {
        dye = applyChildDyeE(dye, xm, magC);
      }
      dye *= infFade;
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

export const DISPLAY_S_FS = `#version 300 es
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
uniform float uSimTime;
out vec4 o;
` + OCT_GLSL + PEIRCE_GLSL + SHADE_FLUID_GLSL + `
float tapPhaseS() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}
vec4 sampleDyeOct(sampler2D tex, vec2 uv, float res, int filt, float mag, float ppt, float simTime) {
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
  vec4 t0 = textureLod(tex, octWrapUV(vec2(tc0.x, tc12.y)), 0.0);
  vec4 t1 = textureLod(tex, octWrapUV(vec2(tc12.x, tc0.y)), 0.0);
  vec4 t2 = textureLod(tex, octWrapUV(tc12), 0.0);
  vec4 t3 = textureLod(tex, octWrapUV(vec2(tc12.x, tc3.y)), 0.0);
  vec4 t4 = textureLod(tex, octWrapUV(vec2(tc3.x, tc12.y)), 0.0);
  float tppC = float(uDyeRes) * invScalePx * latInvMin;
  vec4 resCol = (s0 * t0 + s1 * t1 + s2 * t2 + s3 * t3 + s4 * t4) / max(1e-5, s0 + s1 + s2 + s3 + s4);
  if (mag > 0.01) {
    vec4 nbMin = min(t2, min(min(t0, t4), min(t1, t3)));
    vec4 nbMax = max(t2, max(max(t0, t4), max(t1, t3)));
    vec4 nbAvg = 0.25 * (t0 + t1 + t3 + t4);
    resCol = clamp(resCol + (0.52 * mag) * (t2 - nbAvg), nbMin, nbMax);
    if (uMsCascade > 0.5 && ppt > 2.2) {
      float dyeGrad = length(t4.rgb - t0.rgb) + length(t3.rgb - t1.rgb) + abs(t4.a - t0.a) + abs(t3.a - t1.a);
      float edgeFade = smoothstep(0.0, 0.025, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
      float act = smoothstep(0.03, 0.26, dyeGrad) * edgeFade;
      if (act > 0.004) {
        vec3 ms = msCascade(uv, res, ppt, simTime, act);
        if (dot(ms.xy, ms.xy) > 1e-12) {
          vec4 adv = textureLod(tex, octWrapUV(uv + ms.xy), 0.0);
          resCol = mix(resCol, adv, 0.65);
          if (resCol.a > 0.04) resCol.rgb = clamp(resCol.rgb * (1.0 + 0.14 * ms.z), vec3(0.0), vec3(1.0));
        }
      }
    }
  }
  return clamp(resCol, vec4(0.0), vec4(1.0));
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
    float mag = 0.0;
    if (taps > 1) {
      float ph = tapPhaseS();
      vec3 pBefore = normalize(uPicToDomPrev * pScreen);
      for (int j = 0; j < 8; j++) {
        if (j >= taps) break;
        dye += sampleDyeOct(uDye, octEncode(normalize(mix(pWorld, pBefore, uOpen * (float(j) + ph) / float(taps)))), float(uDyeRes), uFilter, 0.0, 0.0, 0.0);
      }
      dye /= float(taps);
    } else {
      vec2 octUv = octEncode(pWorld);
      mag = uFilter == 0 ? viewMagFromUv(octUv, float(uDyeRes)) : 0.0;
      float ppt = uFilter == 0 ? viewPptFromUv(octUv, float(uDyeRes)) : 0.0;
      dye = sampleDyeOct(uDye, octUv, float(uDyeRes), uFilter, mag, ppt, uSimTime);
    }
    float globeShade = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
    float specMask = smoothstep(1.0, 3.0, -distRim * uDpr);
    o = shadeFluid(dye, uDark, rimCov, rimSoft, globeShade, specMask, mag);
    return;
  }
  if (uSphereChart == 1) {
    vec2 uv = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    float r2 = dot(uv, uv);
    vec3 pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
    vec3 pWorld = normalize(uPicToDom * pScreen);
    float mag = 0.0;
    if (taps > 1) {
      float ph = tapPhaseS();
      vec3 pBefore = normalize(uPicToDomPrev * pScreen);
      for (int j = 0; j < 8; j++) {
        if (j >= taps) break;
        dye += sampleDyeOct(uDye, octEncode(normalize(mix(pWorld, pBefore, uOpen * (float(j) + ph) / float(taps)))), float(uDyeRes), uFilter, 0.0, 0.0, 0.0);
      }
      dye /= float(taps);
    } else {
      vec2 octUv = octEncode(pWorld);
      mag = uFilter == 0 ? viewMagFromUv(octUv, float(uDyeRes)) : 0.0;
      float ppt = uFilter == 0 ? viewPptFromUv(octUv, float(uDyeRes)) : 0.0;
      dye = sampleDyeOct(uDye, octUv, float(uDyeRes), uFilter, mag, ppt, uSimTime);
    }
    o = shadeFluid(dye, uDark, 1.0, 1.0, 1.0, 1.0, mag);
    return;
  }
  vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
  float mag = 0.0;
  if (taps > 1) {
    float ph = tapPhaseS();
    for (int j = 0; j < 8; j++) {
      if (j >= taps) break;
      float f = uOpen * (float(j) + ph) / float(taps);
      vec3 pSc = peirceToS2(baseZ - mix(uPeircePan, uPeircePanPrev, f));
      vec3 pW = normalize(mix(normalize(uPicToDom * pSc), normalize(uPicToDomPrev * pSc), f));
      dye += sampleDyeOct(uDye, octEncode(pW), float(uDyeRes), uFilter, 0.0, 0.0, 0.0);
    }
    dye /= float(taps);
  } else {
    vec3 pWorld = normalize(uPicToDom * peirceToS2(baseZ - uPeircePan));
    vec2 octUv = octEncode(pWorld);
    mag = uFilter == 0 ? viewMagFromUv(octUv, float(uDyeRes)) : 0.0;
    float ppt = uFilter == 0 ? viewPptFromUv(octUv, float(uDyeRes)) : 0.0;
    dye = sampleDyeOct(uDye, octUv, float(uDyeRes), uFilter, mag, ppt, uSimTime);
  }
  o = shadeFluid(dye, uDark, 1.0, 1.0, 1.0, 1.0, mag);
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
