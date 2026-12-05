// renderer.js — Ultra-fast WebGL2 analytic reflection-folding renderer for 238 Voronoi chainmail
// with three motion-blur modes: Sharp (Off), Exact single-pass shader temporal integration,
// and 2-pass 144-moment Lie-group Flow Blur (matching fenchel-nielsen's SRGB8_ALPHA8 pipeline).

import { mul, psuToSO21, genExp, genDelta, psuMaxTravel } from './hyp.js';
import { M3_X, M3_Y, M3_Z, RIB, PALETTES, bakeVoronoi238Sdf } from './voronoi-238.js';
import { chartGeom, uhpMaxTravelPx } from './chart.js';

const FULLSCREEN_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const SRGB_GLSL = `
vec3 linToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = 12.92 * c;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}
vec3 srgbToLin(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}
`;

// Shared GLSL helpers for both sharp and exact-temporal Voronoi folding shaders
const VORONOI_COMMON_GLSL = `
uniform sampler2D uSdf;
uniform vec4 uSdfBox;      // (uMin, vMin, 1/(uMax-uMin), 1/(vMax-vMin))
uniform vec2 uSize;        // (W, H) CSS px
uniform vec2 uDstInv;      // (1/dstW, 1/dstH)
uniform float uDpr;
uniform vec2 uCenter;      // (cx, cy) CSS px (Y-down)
uniform float uRpx;
uniform int uChart;        // 0: disc, 1: uhp, 2: klein
uniform vec4 uUhp;         // (y0, S, cosA, sinA)
uniform mat3 uView;        // screen hyperboloid -> canonical T

uniform vec3 uGround;      // linear RGB
uniform vec3 uCol0;        // P2 blue (linear)
uniform vec3 uCol1;        // Q3 orange (linear)
uniform vec3 uCol2;        // R8 green (linear)
uniform vec3 uBord0;       // P2 border (linear)
uniform vec3 uBord1;       // Q3 border (linear)
uniform vec3 uBord2;       // R8 border (linear)
uniform vec4 uMarkCol;     // mark (linear RGB, alpha)
uniform vec4 uRimCol;      // outer boundary ring (linear RGB, alpha)
uniform int uShowMarks;
uniform int uOutLinear;    // 1: output linear into SRGB8_ALPHA8 FBO; 0: encode sRGB to screen

out vec4 o;

const float M3X = ${M3_X.toFixed(10)};
const float M3Y = ${M3_Y.toFixed(10)};
const float M3Z = ${M3_Z.toFixed(10)};
const vec3 M3 = vec3(M3X, M3Y, M3Z);
const float RIB0_2 = ${(2 * RIB[0]).toFixed(10)};
const float RIB1_2 = ${(2 * RIB[1]).toFixed(10)};
const float RIB2_2 = ${(2 * RIB[2]).toFixed(10)};

${SRGB_GLSL}

bool unprojectCss(vec2 cssPos, out vec3 p, out float k) {
  if (uChart == 1) {
    float v = (uUhp.x - cssPos.y) / uUhp.y;
    if (v <= 1e-5) { p = vec3(0.0, 0.0, 1.0); k = 0.0; return false; }
    float u = (cssPos.x - uCenter.x) / uUhp.y;
    float iv = 0.5 / v;
    float s = u * u + v * v;
    p = vec3(u / v, (s - 1.0) * iv, (s + 1.0) * iv);
    k = uUhp.y * v;
    return true;
  }
  vec2 q = vec2((cssPos.x - uCenter.x) / uRpx, (uCenter.y - cssPos.y) / uRpx);
  float r2 = dot(q, q);
  if (r2 >= 0.9998) { p = vec3(0.0, 0.0, 1.0); k = 0.0; return false; }
  if (uChart == 2) {
    float invZ = sqrt(1.0 - r2);
    float z = 1.0 / invZ;
    p = vec3(q * z, z);
    k = uRpx * invZ * sqrt(invZ);
    return true;
  }
  float inv1 = 1.0 / (1.0 - r2);
  p = vec3(2.0 * q * inv1, (1.0 + r2) * inv1);
  k = 0.5 * uRpx * (1.0 - r2);
  return true;
}

vec3 shadeCanonical(vec3 pCanon, float k) {
  vec3 p = pCanon;
  for (int it = 0; it < 24; it++) {
    p.xy = abs(p.xy);
    float d = p.x * M3X + p.y * M3Y - p.z * M3Z;
    if (d <= 0.0) break;
    p -= (2.0 * d) * M3;
  }
  vec2 klein = p.xy / p.z;
  vec2 uv = (klein - uSdfBox.xy) * uSdfBox.zw;
  vec4 sdf = texture(uSdf, uv);

  vec3 col = uGround;
  float visK = smoothstep(1.05, 1.28, k);

  // Tier 2 (bottom): R8 green
  {
    float w0 = RIB2_2 * k;
    float w = clamp(w0, 0.5, 11.0);
    float vis = visK * min(1.0, w0 * 2.0);
    if (vis > 0.002) {
      float addB = max(w * 0.34, min(1.1, 0.55 * w0));
      float dPx = abs(sdf.b) * k;
      float aB = clamp(0.5 - (dPx - 0.5 * (w + addB)) * uDpr, 0.0, 1.0) * vis;
      float aF = clamp(0.5 - (dPx - 0.5 * w) * uDpr, 0.0, 1.0) * vis;
      col = mix(col, uBord2, aB);
      col = mix(col, uCol2, aF);
    }
  }
  // Tier 1 (middle): Q3 orange
  {
    float w0 = RIB1_2 * k;
    float w = clamp(w0, 0.5, 11.0);
    float vis = visK * min(1.0, w0 * 2.0);
    if (vis > 0.002) {
      float addB = max(w * 0.34, min(1.1, 0.55 * w0));
      float dPx = abs(sdf.g) * k;
      float aB = clamp(0.5 - (dPx - 0.5 * (w + addB)) * uDpr, 0.0, 1.0) * vis;
      float aF = clamp(0.5 - (dPx - 0.5 * w) * uDpr, 0.0, 1.0) * vis;
      col = mix(col, uBord1, aB);
      col = mix(col, uCol1, aF);
    }
  }
  // Tier 0 (top): P2 blue
  {
    float w0 = RIB0_2 * k;
    float w = clamp(w0, 0.5, 11.0);
    float vis = visK * min(1.0, w0 * 2.0);
    if (vis > 0.002) {
      float addB = max(w * 0.34, min(1.1, 0.55 * w0));
      float dPx = abs(sdf.r) * k;
      float aB = clamp(0.5 - (dPx - 0.5 * (w + addB)) * uDpr, 0.0, 1.0) * vis;
      float aF = clamp(0.5 - (dPx - 0.5 * w) * uDpr, 0.0, 1.0) * vis;
      col = mix(col, uBord0, aB);
      col = mix(col, uCol0, aF);
    }
  }

  if (uShowMarks == 1) {
    float mUnit = klein.y > 0.35 ? 0.08 : 0.04543999;
    float mR = clamp(mUnit * k, 0.7, 5.0);
    float mVis = smoothstep(2.0, 4.0, k);
    float mCov = clamp(0.5 - (sdf.a * k - mR) * uDpr, 0.0, 1.0) * mVis * uMarkCol.a;
    col = mix(col, uMarkCol.rgb, mCov);
  }
  return col;
}

void writeFinal(vec3 col, float rimCov, float rimLine) {
  vec3 outRgb = col * rimCov;
  float outA = rimCov;
  if (uOutLinear == 0 && rimLine > 0.002) {
    outRgb = mix(outRgb, uRimCol.rgb, rimLine);
    outA = max(outA, rimLine);
  }
  if (uOutLinear == 1) {
    o = vec4(outRgb, outA);
  } else {
    vec3 unpremul = outA > 1e-4 ? outRgb / outA : vec3(0.0);
    o = vec4(linToSrgb(unpremul) * outA, outA);
  }
}
`;

// Lightweight sharp shader (minimal register footprint for maximum 120 Hz GPU throughput)
const VORONOI_SHARP_FS = `#version 300 es
precision highp float;
precision highp int;
${VORONOI_COMMON_GLSL}
void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = vec2(uv0.x * uSize.x, (1.0 - uv0.y) * uSize.y);

  float dRim = (uChart == 1) ? (cssPos.y - uUhp.x) : (length(cssPos - uCenter) - uRpx);
  float rimCov = clamp(0.5 - dRim * uDpr, 0.0, 1.0);
  float rimLine = clamp(0.5 - (abs(dRim) - 0.55) * uDpr, 0.0, 1.0) * uRimCol.a;
  if (rimCov <= 0.002 && rimLine <= 0.002) {
    o = vec4(0.0);
    return;
  }

  vec3 p0;
  float k0;
  vec3 col = uGround;
  if (unprojectCss(cssPos, p0, k0)) {
    if (k0 * uDpr < 18.0) {
      float stepCss = 1.0 / max(1.0, uDpr);
      vec2 offs[4];
      offs[0] = vec2( 0.375,  0.125) * stepCss;
      offs[1] = vec2(-0.125,  0.375) * stepCss;
      offs[2] = vec2(-0.375, -0.125) * stepCss;
      offs[3] = vec2( 0.125, -0.375) * stepCss;
      vec3 acc = vec3(0.0);
      for (int s = 0; s < 4; s++) {
        vec3 ps; float ks;
        if (unprojectCss(cssPos + offs[s], ps, ks)) acc += shadeCanonical(uView * ps, ks);
        else acc += uGround;
      }
      col = acc * 0.25;
    } else {
      col = shadeCanonical(uView * p0, k0);
    }
  }
  writeFinal(col, rimCov, rimLine);
}`;

// Single-pass Exact analytic temporal integration shader along V * exp(tau * X)
const VORONOI_EXACT_FS = `#version 300 es
precision highp float;
precision highp int;
${VORONOI_COMMON_GLSL}
uniform int uTaps;
uniform mat3 uTapsView[16];
uniform vec4 uLabGen;      // (k, br, bi, |b|^2 - k^2)
uniform vec3 uJit;         // (jitOn, jitTurn, dTau)

vec3 applyExpX(float tau, vec3 p) {
  float d = uLabGen.w * tau * tau;
  float c, s;
  if (d > 1e-7) { float th = sqrt(d); c = cosh(th); s = sinh(th) / th; }
  else if (d < -1e-7) { float th = sqrt(-d); c = cos(th); s = sin(th) / th; }
  else { c = 1.0 + 0.5 * d; s = 1.0 + d / 6.0; }
  s *= tau;
  float ar = c, ai = s * uLabGen.x, br = s * uLabGen.y, bi = s * uLabGen.z;
  float ar2 = ar * ar, ai2 = ai * ai, br2 = br * br, bi2 = bi * bi;
  mat3 M = mat3(
    ar2 - ai2 + br2 - bi2, 2.0 * (ar * ai + br * bi), 2.0 * (ar * br + ai * bi),
    2.0 * (br * bi - ar * ai), ar2 - ai2 - br2 + bi2, 2.0 * (ar * bi - ai * br),
    2.0 * (ar * br - ai * bi), 2.0 * (ar * bi + ai * br), ar2 + ai2 + br2 + bi2
  );
  return M * p;
}

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = vec2(uv0.x * uSize.x, (1.0 - uv0.y) * uSize.y);

  float dRim = (uChart == 1) ? (cssPos.y - uUhp.x) : (length(cssPos - uCenter) - uRpx);
  float rimCov = clamp(0.5 - dRim * uDpr, 0.0, 1.0);
  float rimLine = clamp(0.5 - (abs(dRim) - 0.55) * uDpr, 0.0, 1.0) * uRimCol.a;
  if (rimCov <= 0.002 && rimLine <= 0.002) {
    o = vec4(0.0);
    return;
  }

  vec3 p0;
  float k0;
  vec3 col = uGround;
  if (unprojectCss(cssPos, p0, k0)) {
    vec3 pj = p0;
    if (uJit.x > 0.5) {
      float ph = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715))));
      pj = applyExpX(ph * uJit.z, p0);
    }
    vec3 acc = vec3(0.0);
    for (int j = 0; j < 16; j++) {
      if (j >= uTaps) break;
      acc += shadeCanonical(uTapsView[j] * pj, k0);
    }
    col = acc / float(uTaps);
  }
  writeFinal(col, rimCov, rimLine);
}`;

// Fast 2-pass Flow Blur for Poincaré disc (CPU-precomputed PSU(1,1) taps)
const FLOW_DISC_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform vec4 uRect;      // (cx, H - cy, Rpx, 0) in Y-up CSS px
uniform vec2 uCssSize;   // (W, H) CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform int uTaps;
uniform int uDstLinear;  // 1: pass 1 -> SRGB8 tmpFbo (output linear); 0: pass 2 -> screen (encode sRGB)
uniform vec4 uTapsMat[16];
uniform vec4 uRimCol;    // linear RGB, alpha
uniform float uDpr;
out vec4 o;

${SRGB_GLSL}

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
  float dRim = length(cssPos - uRect.xy) - uRect.z;
  float rimCov = clamp(0.5 - dRim * uDpr, 0.0, 1.0);
  float rimLine = (uDstLinear == 0) ? clamp(0.5 - (abs(dRim) - 0.55) * uDpr, 0.0, 1.0) * uRimCol.a : 0.0;
  if (rimCov <= 0.002 && rimLine <= 0.002) {
    o = vec4(0.0);
    return;
  }

  vec2 w = (cssPos - uRect.xy) / uRect.z;
  vec4 col;
  if (dot(w, w) >= 0.9998) {
    col = texture(uSrc, uv0);
  } else {
    vec2 invCss = 1.0 / uCssSize;
    vec2 uvOrigin = uRect.xy * invCss;
    vec2 uvScale = vec2(uRect.z) * invCss;
    vec4 acc = vec4(0.0);
    for (int j = 0; j < 16; j++) {
      if (j >= uTaps) break;
      vec2 wj = labApply(uTapsMat[j], w);
      acc += texture(uSrc, clamp(uvOrigin + wj * uvScale, vec2(0.0), vec2(1.0)));
    }
    col = acc / float(uTaps);
  }

  if (uDstLinear == 1) {
    o = col;
  } else {
    vec3 rgb = col.rgb * rimCov;
    float a = rimCov;
    if (rimLine > 0.002) {
      rgb = mix(rgb, uRimCol.rgb, rimLine);
      a = max(a, rimLine);
    }
    vec3 unpremul = a > 1e-4 ? rgb / a : vec3(0.0);
    o = vec4(linToSrgb(unpremul) * a, a);
  }
}`;

// Fast 2-pass Flow Blur for Upper Half-Plane (uChart == 1) and Klein disc (uChart == 2)
const FLOW_CHART_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform int uChart;      // 1: UHP, 2: Klein
uniform vec4 uRect;      // (cx, H - cy, Rpx, 0) in Y-up CSS px
uniform vec4 uUhp;       // (H - y0, S, cosA, sinA) in Y-up CSS px
uniform vec2 uCssSize;   // (W, H) CSS px
uniform vec2 uDstInv;    // (1/dstW, 1/dstH)
uniform int uTaps;
uniform int uDstLinear;
uniform vec4 uTapsMat[16];
uniform vec4 uRimCol;
uniform float uDpr;
out vec4 o;

${SRGB_GLSL}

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

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize;
  float dRim = (uChart == 1) ? (uUhp.x - cssPos.y) : (length(cssPos - uRect.xy) - uRect.z);
  float rimCov = clamp(0.5 - dRim * uDpr, 0.0, 1.0);
  float rimLine = (uDstLinear == 0) ? clamp(0.5 - (abs(dRim) - 0.55) * uDpr, 0.0, 1.0) * uRimCol.a : 0.0;
  if (rimCov <= 0.002 && rimLine <= 0.002) {
    o = vec4(0.0);
    return;
  }

  vec2 invCss = 1.0 / uCssSize;
  vec4 col;
  if (uChart == 1) {
    vec2 uhp = (cssPos - vec2(uRect.x, uUhp.x)) / uUhp.y;
    if (uhp.y <= 0.0001) {
      col = texture(uSrc, uv0);
    } else {
      vec4 acc = vec4(0.0);
      float wSum = 0.0;
      vec2 origin = vec2(uRect.x, uUhp.x);
      for (int j = 0; j < 16; j++) {
        if (j >= uTaps) break;
        vec2 posj = origin + uhpMobApply(uTapsMat[j], uhp) * uUhp.y;
        if (posj.x >= 0.0 && posj.x <= uCssSize.x && posj.y >= uUhp.x && posj.y <= uCssSize.y) {
          acc += texture(uSrc, clamp(posj * invCss, vec2(0.0), vec2(1.0)));
          wSum += 1.0;
        }
      }
      col = wSum > 0.0 ? acc / wSum : texture(uSrc, uv0);
    }
  } else {
    vec2 q = (cssPos - uRect.xy) / uRect.z;
    float r2 = dot(q, q);
    if (r2 >= 0.9998) {
      col = texture(uSrc, uv0);
    } else {
      vec2 w = q / (1.0 + sqrt(max(0.0, 1.0 - r2)));
      vec4 acc = vec4(0.0);
      for (int j = 0; j < 16; j++) {
        if (j >= uTaps) break;
        vec2 wj = labApply(uTapsMat[j], w);
        vec2 posj = uRect.xy + ((2.0 * wj) / (1.0 + dot(wj, wj))) * uRect.z;
        acc += texture(uSrc, clamp(posj * invCss, vec2(0.0), vec2(1.0)));
      }
      col = acc / float(uTaps);
    }
  }

  if (uDstLinear == 1) {
    o = col;
  } else {
    vec3 rgb = col.rgb * rimCov;
    float a = rimCov;
    if (rimLine > 0.002) {
      rgb = mix(rgb, uRimCol.rgb, rimLine);
      a = max(a, rimLine);
    }
    vec3 unpremul = a > 1e-4 ? rgb / a : vec3(0.0);
    o = vec4(linToSrgb(unpremul) * a, a);
  }
}`;

function srgbToLinChan(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function parseHexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mixRgb(a, b, t) {
  return [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t];
}

function rgbToLin(rgb) {
  return [srgbToLinChan(rgb[0]), srgbToLinChan(rgb[1]), srgbToLinChan(rgb[2])];
}

function parseRgbaCss(str) {
  const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/.exec(str);
  if (!m) return [0.5, 0.5, 0.5, 0.25];
  return [
    srgbToLinChan(Number(m[1]) / 255),
    srgbToLinChan(Number(m[2]) / 255),
    srgbToLinChan(Number(m[3]) / 255),
    m[4] !== undefined ? Number(m[4]) : 1,
  ];
}

function rowMajorToColMajor(M, out, off = 0) {
  out[off] = M[0]; out[off + 1] = M[3]; out[off + 2] = M[6];
  out[off + 3] = M[1]; out[off + 4] = M[4]; out[off + 5] = M[7];
  out[off + 6] = M[2]; out[off + 7] = M[5]; out[off + 8] = M[8];
  return out;
}

export function createVoronoi238Renderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  if (!gl) {
    return { ready: false, error: 'WebGL2 unavailable' };
  }

  function compile(vsSrc, fsSrc) {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      throw new Error('VS compile error: ' + gl.getShaderInfoLog(vs));
    }
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      throw new Error('FS compile error: ' + gl.getShaderInfoLog(fs));
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('Program link error: ' + gl.getProgramInfoLog(prog));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    const u = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (!info) continue;
      const name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(prog, name);
    }
    return { prog, u };
  }

  const voronoiSharpP = compile(FULLSCREEN_VS, VORONOI_SHARP_FS);
  const voronoiExactP = compile(FULLSCREEN_VS, VORONOI_EXACT_FS);
  const flowDiscP = compile(FULLSCREEN_VS, FLOW_DISC_FS);
  const flowChartP = compile(FULLSCREEN_VS, FLOW_CHART_FS);
  const emptyVao = gl.createVertexArray();

  // Bake exact (2,3,8) Voronoi SDF texture (192x192 RGBA16F, core WebGL2 LINEAR-filterable)
  const sdfInfo = bakeVoronoi238Sdf(192, 0.032);
  const sdfTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, sdfTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, sdfInfo.width, sdfInfo.height, 0, gl.RGBA, gl.FLOAT, sdfInfo.data);
  gl.bindTexture(gl.TEXTURE_2D, null);

  // SRGB8_ALPHA8 offscreen FBO pair for 2-pass 144-moment Flow Blur (allocated lazily on first flow-blur frame)
  let fboW = 0, fboH = 0;
  let sharpFbo = null, sharpTex = null, tmpFbo = null, tmpTex = null;

  function ensureBlurFbos(w, h) {
    if (fboW === w && fboH === h && sharpFbo && tmpFbo) return;
    if (sharpTex) gl.deleteTexture(sharpTex);
    if (tmpTex) gl.deleteTexture(tmpTex);
    if (sharpFbo) gl.deleteFramebuffer(sharpFbo);
    if (tmpFbo) gl.deleteFramebuffer(tmpFbo);
    const makeTarget = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fbo };
    };
    const s = makeTarget();
    const t = makeTarget();
    sharpTex = s.tex; sharpFbo = s.fbo;
    tmpTex = t.tex; tmpFbo = t.fbo;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    fboW = w; fboH = h;
  }

  // Optional GPU timer query (non-blocking ring)
  const timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const queryQueue = [];
  let lastGpuMs = 0;

  function pollGpuTimer() {
    if (!timerExt || !queryQueue.length) return;
    while (queryQueue.length) {
      const q = queryQueue[0];
      const avail = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE);
      const disjoint = gl.getParameter(timerExt.GPU_DISJOINT_EXT);
      if (!avail) break;
      queryQueue.shift();
      if (!disjoint) {
        lastGpuMs = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      }
      gl.deleteQuery(q);
    }
  }

  // Pre-allocated uniform scratch buffers (zero per-frame allocations!)
  const viewMat3 = new Float32Array(9);
  const tapsViewMat3 = new Float32Array(16 * 9);
  const tapsMat4 = new Float32Array(16 * 4);
  let jitTurn = 0;
  let lastInfo = { blurActive: false, blurMode: 'off', taps: 1, passes: 0, travelPx: 0, gpuMs: 0 };

  function resolveColors(paletteName, dark) {
    const pal = (PALETTES[paletteName] || PALETTES.bright)[dark ? 'dark' : 'light'];
    const gRgb = parseHexRgb(pal.ground);
    const eRgb = parseHexRgb(pal.edge);
    const c0 = parseHexRgb(pal.colors[0]);
    const c1 = parseHexRgb(pal.colors[1]);
    const c2 = parseHexRgb(pal.colors[2]);
    return {
      ground: rgbToLin(gRgb),
      col0: rgbToLin(c0),
      col1: rgbToLin(c1),
      col2: rgbToLin(c2),
      bord0: rgbToLin(mixRgb(c0, eRgb, pal.borderMix)),
      bord1: rgbToLin(mixRgb(c1, eRgb, pal.borderMix)),
      bord2: rgbToLin(mixRgb(c2, eRgb, pal.borderMix)),
      mark: [srgbToLinChan(pal.mark[0]), srgbToLinChan(pal.mark[1]), srgbToLinChan(pal.mark[2]), pal.mark[3]],
      rim: parseRgbaCss(pal.rimInk),
    };
  }

  // Precompute palette cache
  const colorCache = {
    'bright:0': resolveColors('bright', false),
    'bright:1': resolveColors('bright', true),
    'classic:0': resolveColors('classic', false),
    'classic:1': resolveColors('classic', true),
  };

  function fillFlowTaps(X, tau0, tau1, taps, isUhp, cosA, sinA) {
    const dt = (tau1 - tau0) / taps;
    for (let j = 0; j < taps; j++) {
      const tau = tau0 + (j + 0.5) * dt;
      const g = genExp(X, tau);
      const o = j * 4;
      if (isUhp) {
        const pr = cosA * g[2] - sinA * g[3];
        const pi = sinA * g[2] + cosA * g[3];
        tapsMat4[o] = g[0] + pi;
        tapsMat4[o + 1] = pr + g[1];
        tapsMat4[o + 2] = pr - g[1];
        tapsMat4[o + 3] = g[0] - pi;
      } else {
        tapsMat4[o] = g[0];
        tapsMat4[o + 1] = g[1];
        tapsMat4[o + 2] = g[2];
        tapsMat4[o + 3] = g[3];
      }
    }
  }

  function runFlowPass(srcTex, dstFbo, dstW, dstH, G, dpr, X, tau0, tau1, taps, dstLinear, rimCol) {
    const isDisc = G.chartId === 0;
    const isUhp = G.chartId === 1;
    const progObj = isDisc ? flowDiscP : flowChartP;
    const u = progObj.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    gl.useProgram(progObj.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(u.uSrc, 0);
    gl.uniform4f(u.uRect, G.cx, G.H - G.cy, G.Rpx, 0);
    gl.uniform2f(u.uCssSize, G.W, G.H);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    gl.uniform1i(u.uTaps, taps);
    gl.uniform1i(u.uDstLinear, dstLinear ? 1 : 0);
    gl.uniform4f(u.uRimCol, rimCol[0], rimCol[1], rimCol[2], rimCol[3]);
    gl.uniform1f(u.uDpr, dpr);
    if (!isDisc) {
      gl.uniform1i(u.uChart, G.chartId);
      gl.uniform4f(u.uUhp, G.H - G.y0, G.S, G.cosA, G.sinA);
    }
    fillFlowTaps(X, tau0, tau1, taps, isUhp, G.cosA, G.sinA);
    gl.uniform4fv(u.uTapsMat, tapsMat4);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let lost = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; });

  function render({
    W, H, dpr,
    chart = 'disc',
    view,
    palette = 'bright',
    dark = false,
    marks = true,
    motion = null,
    blurMode = 'flow', // 'flow' (2-pass 144-tap) | 'exact' (single-pass analytic)
  }) {
    if (lost || !(W > 2) || !(H > 2)) return false;
    pollGpuTimer();

    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    if (canvas.width !== wPx || canvas.height !== hPx) {
      canvas.width = wPx;
      canvas.height = hPx;
    }

    const G = chartGeom(chart, W, H, 0);
    const cols = colorCache[`${palette === 'classic' ? 'classic' : 'bright'}:${dark ? 1 : 0}`];

    let travelPx = 0;
    if (motion && motion.open > 0 && motion.X) {
      const discTravel = psuMaxTravel(motion.X, motion.open) * (G.chartId === 1 ? G.S : G.Rpx);
      travelPx = G.chartId === 1 ? Math.max(discTravel, uhpMaxTravelPx(G, motion.X, motion.open)) : discTravel;
    }
    const useBlur = !!(motion && motion.open > 0 && motion.X && travelPx >= 0.35);
    const useFlow = useBlur && blurMode === 'flow';
    const useExact = useBlur && blurMode === 'exact';

    let activeQuery = null;
    if (timerExt && queryQueue.length < 4) {
      activeQuery = gl.createQuery();
      gl.beginQuery(timerExt.TIME_ELAPSED_EXT, activeQuery);
    }

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    if (useFlow) {
      ensureBlurFbos(wPx, hPx);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sharpFbo);
      gl.viewport(0, 0, wPx, hPx);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
    }

    const progObj = useExact ? voronoiExactP : voronoiSharpP;
    const u = progObj.u;
    gl.useProgram(progObj.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sdfTex);
    gl.uniform1i(u.uSdf, 0);
    gl.uniform4f(
      u.uSdfBox,
      sdfInfo.uMin,
      sdfInfo.vMin,
      1 / (sdfInfo.uMax - sdfInfo.uMin),
      1 / (sdfInfo.vMax - sdfInfo.vMin)
    );
    gl.uniform2f(u.uSize, W, H);
    gl.uniform2f(u.uDstInv, 1 / wPx, 1 / hPx);
    gl.uniform1f(u.uDpr, dpr);
    gl.uniform2f(u.uCenter, G.cx, G.cy);
    gl.uniform1f(u.uRpx, G.Rpx);
    gl.uniform1i(u.uChart, G.chartId);
    gl.uniform4f(u.uUhp, G.y0, G.S, G.cosA, G.sinA);
    if (!useExact) gl.uniformMatrix3fv(u.uView, false, rowMajorToColMajor(view, viewMat3));

    gl.uniform3f(u.uGround, cols.ground[0], cols.ground[1], cols.ground[2]);
    gl.uniform3f(u.uCol0, cols.col0[0], cols.col0[1], cols.col0[2]);
    gl.uniform3f(u.uCol1, cols.col1[0], cols.col1[1], cols.col1[2]);
    gl.uniform3f(u.uCol2, cols.col2[0], cols.col2[1], cols.col2[2]);
    gl.uniform3f(u.uBord0, cols.bord0[0], cols.bord0[1], cols.bord0[2]);
    gl.uniform3f(u.uBord1, cols.bord1[0], cols.bord1[1], cols.bord1[2]);
    gl.uniform3f(u.uBord2, cols.bord2[0], cols.bord2[1], cols.bord2[2]);
    gl.uniform4f(u.uMarkCol, cols.mark[0], cols.mark[1], cols.mark[2], cols.mark[3]);
    gl.uniform4f(u.uRimCol, cols.rim[0], cols.rim[1], cols.rim[2], cols.rim[3]);
    gl.uniform1i(u.uShowMarks, marks ? 1 : 0);
    gl.uniform1i(u.uOutLinear, useFlow ? 1 : 0);

    let taps = 1;
    let passes = 0;

    if (useExact) {
      taps = Math.max(4, Math.min(16, Math.ceil(travelPx * 1.15)));
      const dt = motion.open / taps;
      jitTurn = (jitTurn + 1) & 63;
      const X = motion.X;
      gl.uniform1i(u.uTaps, taps);
      gl.uniform4f(u.uLabGen, X.k, X.br, X.bi, genDelta(X));
      gl.uniform3f(u.uJit, 1, jitTurn, dt);
      for (let j = 0; j < taps; j++) {
        const tau = j * dt;
        const expM = psuToSO21(genExp(X, tau));
        const Vj = mul(view, expM);
        rowMajorToColMajor(Vj, tapsViewMat3, j * 9);
      }
      gl.uniformMatrix3fv(u.uTapsView, false, tapsViewMat3);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      passes = 1;
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    if (useFlow) {
      const taps1 = Math.max(4, Math.min(12, Math.ceil(travelPx * 1.25)));
      const stepPx = travelPx / taps1;
      const taps2 = Math.max(2, Math.min(taps1, Math.ceil(stepPx * 2.0)));
      const half = motion.open / (2 * taps1);
      runFlowPass(sharpTex, tmpFbo, wPx, hPx, G, dpr, motion.X, 0, motion.open, taps1, true, cols.rim);
      runFlowPass(tmpTex, null, wPx, hPx, G, dpr, motion.X, -half, half, taps2, false, cols.rim);
      taps = taps1 * taps2;
      passes = 2;
    }

    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (activeQuery && timerExt) {
      gl.endQuery(timerExt.TIME_ELAPSED_EXT);
      queryQueue.push(activeQuery);
    }

    lastInfo = {
      blurActive: useBlur,
      blurMode: useBlur ? blurMode : 'off',
      taps,
      passes,
      travelPx,
      gpuMs: lastGpuMs,
    };
    return true;
  }

  return {
    ready: true,
    gl,
    sdfBakeMs: sdfInfo.bakeMs,
    render,
    info: () => lastInfo,
    dispose() {
      if (sdfTex) gl.deleteTexture(sdfTex);
      if (sharpTex) gl.deleteTexture(sharpTex);
      if (tmpTex) gl.deleteTexture(tmpTex);
      if (sharpFbo) gl.deleteFramebuffer(sharpFbo);
      if (tmpFbo) gl.deleteFramebuffer(tmpFbo);
    },
  };
}
