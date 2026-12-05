// renderer.js — Ultra-fast WebGL2 analytic icosahedral (*532) reflection-folding renderer on S^2
// with three motion-blur modes: Sharp (Off), 2-pass 144-moment SO(3) Flow Blur,
// and single-pass Exact analytic SO(3) temporal integration (limb-exact!).

import { mul, transp, rodrigues } from './sph.js';
import { M3_X, M3_Y, M3_Z, RIB, PALETTES, bakeVoronoiStar532Sdf } from './voronoi-star532.js';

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
`;

const STAR532_COMMON_GLSL = `
uniform sampler2D uSdf;
uniform vec4 uSdfBox;      // (uMin, vMin, 1/(uMax-uMin), 1/(vMax-vMin))
uniform vec2 uSize;        // (W, H) CSS px
uniform vec2 uDstInv;      // (1/dstW, 1/dstH)
uniform float uDpr;
uniform vec2 uCenter;      // (cx, cy) CSS px (Y-down)
uniform float uRpx;
uniform int uChart;        // 0: globe (orthographic), 1: stereographic
uniform mat3 uView;        // screen S^2 -> canonical S^2

uniform vec3 uGroundHi;    // linear RGB
uniform vec3 uGroundMid;   // linear RGB
uniform vec3 uGroundLo;    // linear RGB
uniform vec3 uCol0;        // *5 blue (linear, top tier)
uniform vec3 uCol1;        // *3 orange (linear, middle tier)
uniform vec3 uCol2;        // *2 green (linear, bottom tier)
uniform vec3 uBord0;       // *5 border (linear)
uniform vec3 uBord1;       // *3 border (linear)
uniform vec3 uBord2;       // *2 border (linear)
uniform vec4 uMirrorCol;   // 15 mirror great circles (linear RGB, alpha)
uniform vec4 uMarkCol;     // crystallographer marks (linear RGB, alpha)
uniform vec4 uRimCol;      // outer globe ring (linear RGB, alpha)
uniform float uLimbShade;  // subtle 3D limb darkening strength
uniform int uShowMarks;
uniform int uOutLinear;    // 1: linear into SRGB8_ALPHA8 sharp FBO; 0: sRGB to screen

out vec4 o;

const float M3X = ${M3_X.toFixed(10)};
const float M3Y = ${M3_Y.toFixed(10)};
const float M3Z = ${M3_Z.toFixed(10)};
const vec3 M3 = vec3(M3X, M3Y, M3Z);
const float RIB0 = ${RIB[0].toFixed(10)};
const float RIB1 = ${RIB[1].toFixed(10)};
const float RIB2 = ${RIB[2].toFixed(10)};

${SRGB_GLSL}

// Unproject CSS pixel (Y-down) -> unit sphere point p and local CSS px/radian scale k.
bool unprojectCss(vec2 cssPos, out vec3 p, out float k) {
  if (uChart == 1) {
    float sc = 0.52 * uRpx;
    vec2 q = vec2((cssPos.x - uCenter.x) / sc, (uCenter.y - cssPos.y) / sc);
    float r2 = dot(q, q);
    float inv1 = 1.0 / (1.0 + r2);
    p = vec3(2.0 * q * inv1, (1.0 - r2) * inv1);
    k = 0.5 * sc * (1.0 + r2);
    return true;
  }
  vec2 q = vec2((cssPos.x - uCenter.x) / uRpx, (uCenter.y - cssPos.y) / uRpx);
  float r2 = dot(q, q);
  if (r2 >= 1.0) { p = vec3(0.0, 0.0, 1.0); k = 0.0; return false; }
  float z = sqrt(1.0 - r2);
  p = vec3(q.x, q.y, z);
  k = uRpx;
  return true;
}

vec3 globeGround(vec2 cssPos) {
  if (uChart == 1) return uGroundMid;
  // Soft top-left radial gradient matching fenchel-nielsen's globe backdrop
  vec2 hiCenter = uCenter - vec2(0.30 * uRpx, 0.30 * uRpx);
  float t = clamp((length(cssPos - hiCenter) - 0.06 * uRpx) / (0.98 * uRpx), 0.0, 1.0);
  if (t < 0.72) return mix(uGroundHi, uGroundMid, t / 0.72);
  return mix(uGroundMid, uGroundLo, (t - 0.72) / 0.28);
}

struct ShadeParams {
  float pxScale;
  vec3 halfF;
  vec3 halfB;
  float halfM;
  float mRad;
};

ShadeParams makeShadeParams(float k, float zFront) {
  ShadeParams sp;
  float kAA = (uChart == 0) ? k * max(0.22, sqrt(max(0.0, zFront))) : k;
  sp.pxScale = kAA * uDpr;
  float invK = 1.0 / max(1e-4, k);
  vec3 wPx = clamp(vec3(2.0 * RIB0, 2.0 * RIB1, 2.0 * RIB2) * k, vec3(1.0), vec3(11.0));
  sp.halfF = 0.5 * wPx * invK;
  sp.halfB = 0.5 * (wPx + max(vec3(1.1), wPx * 0.34)) * invK;
  sp.halfM = 0.70 / max(1e-4, kAA);
  float foreshort = (uChart == 0) ? (0.65 + 0.35 * max(0.0, zFront)) : 1.0;
  float mRpx = clamp(clamp(0.08 * k * 0.72, 0.7, 5.0) * foreshort, 1.6, 6.0);
  sp.mRad = mRpx * invK;
  return sp;
}

vec3 shadeCanonical(vec3 pCanon, ShadeParams sp, vec3 groundCol) {
  // Exact icosahedral folding into Delta(pi/2, pi/3, pi/5) — proven <= 5 reflections on all of S^2
  vec3 p = pCanon;
  for (int it = 0; it < 5; it++) {
    p.xy = abs(p.xy);
    float d = dot(p, M3);
    if (d <= 0.0) break;
    p -= (2.0 * d) * M3;
  }
  p.xy = abs(p.xy);
  vec2 gnom = p.xy / max(1e-5, p.z);
  vec2 uv = (gnom - uSdfBox.xy) * uSdfBox.zw;
  vec4 sdf = texture(uSdf, uv);

  vec3 col = groundCol;
  vec3 ad = abs(sdf.rgb);
  vec3 aB = clamp(0.5 - (ad - sp.halfB) * sp.pxScale, 0.0, 1.0);
  vec3 aF = clamp(0.5 - (ad - sp.halfF) * sp.pxScale, 0.0, 1.0);

  // Tier 2 (bottom): *2 green ovals
  col = mix(col, uBord2, aB.z);
  col = mix(col, uCol2, aF.z);
  // Tier 1 (middle): *3 orange triangles
  col = mix(col, uBord1, aB.y);
  col = mix(col, uCol1, aF.y);
  // Tier 0 (top): *5 blue pentagons
  col = mix(col, uBord0, aB.x);
  col = mix(col, uCol0, aF.x);

  // 15 icosahedral mirror great circles + 62 crystallographer's marks (toggleable via Marks)
  if (uShowMarks == 1) {
    // sin(d) == d to < 1e-8 within mirror line width — zero transcendental asin()
    float dMirror = min(p.x, min(p.y, max(0.0, -dot(p, M3))));
    float mLine = clamp(0.5 - (dMirror - sp.halfM) * sp.pxScale, 0.0, 1.0) * uMirrorCol.a;
    col = mix(col, uMirrorCol.rgb, mLine);

    float mCov = clamp(0.5 - (sdf.a - sp.mRad) * sp.pxScale, 0.0, 1.0) * uMarkCol.a;
    col = mix(col, uMarkCol.rgb, mCov);
  }

  return col;
}

void writeFinal(vec3 col, vec2 cssPos, float rimCov, float rimLine) {
  // Subtle 3D rim shading overlay in Globe mode (matches disc.js lines 836-840)
  if (uChart == 0 && uOutLinear == 0) {
    vec2 shadeCenter = uCenter - vec2(0.18 * uRpx, 0.18 * uRpx);
    float st = clamp((length(cssPos - shadeCenter) - 0.55 * uRpx) / (0.45 * uRpx), 0.0, 1.0);
    col *= (1.0 - uLimbShade * st * st);
  }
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

// Fast sharp shader (minimal register footprint for maximum 120 Hz throughput)
const STAR532_SHARP_FS = `#version 300 es
precision highp float;
precision highp int;
${STAR532_COMMON_GLSL}
void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = vec2(uv0.x * uSize.x, (1.0 - uv0.y) * uSize.y);

  float dRim = (uChart == 0) ? (length(cssPos - uCenter) - uRpx) : -100.0;
  float rimCov = (uChart == 0) ? clamp(0.5 - dRim * uDpr, 0.0, 1.0) : 1.0;
  float rimLine = (uChart == 0) ? clamp(0.5 - (abs(dRim) - 0.65) * uDpr, 0.0, 1.0) * uRimCol.a : 0.0;
  if (rimCov <= 0.002 && rimLine <= 0.002) {
    o = vec4(0.0);
    return;
  }

  vec3 gCol = globeGround(cssPos);
  vec3 p0;
  float k0;
  vec3 col = gCol;
  if (unprojectCss(cssPos, p0, k0)) {
    bool needSS = (uChart == 0 && p0.z < 0.35) || (uChart == 1 && k0 * uDpr < 20.0);
    if (needSS) {
      float stepCss = 1.0 / max(1.0, uDpr);
      vec2 offs[4];
      offs[0] = vec2( 0.375,  0.125) * stepCss;
      offs[1] = vec2(-0.125,  0.375) * stepCss;
      offs[2] = vec2(-0.375, -0.125) * stepCss;
      offs[3] = vec2( 0.125, -0.375) * stepCss;
      vec3 acc = vec3(0.0);
      for (int s = 0; s < 4; s++) {
        vec3 ps; float ks;
        if (unprojectCss(cssPos + offs[s], ps, ks)) {
          acc += shadeCanonical(uView * ps, makeShadeParams(ks, ps.z), gCol);
        } else {
          acc += gCol;
        }
      }
      col = acc * 0.25;
    } else {
      col = shadeCanonical(uView * p0, makeShadeParams(k0, p0.z), gCol);
    }
  }
  writeFinal(col, cssPos, rimCov, rimLine);
}`;

// Single-pass Exact analytic SO(3) temporal integration shader along V * exp(tau * [omega]_x)
// Uses incremental canonical mat3 step S = V * R(dt*w) * V^T (zero uniform-array indexing, zero trig!)
const STAR532_EXACT_FS = `#version 300 es
precision highp float;
precision highp int;
${STAR532_COMMON_GLSL}
uniform int uTaps;
uniform mat3 uStepCan;       // V * R(dt * omega) * V^T
uniform vec3 uOmega;         // angular velocity (rad/s)
uniform vec3 uJit;           // (jitOn, jitTurn, dTau)

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = vec2(uv0.x * uSize.x, (1.0 - uv0.y) * uSize.y);

  float dRim = (uChart == 0) ? (length(cssPos - uCenter) - uRpx) : -100.0;
  float rimCov = (uChart == 0) ? clamp(0.5 - dRim * uDpr, 0.0, 1.0) : 1.0;
  float rimLine = (uChart == 0) ? clamp(0.5 - (abs(dRim) - 0.65) * uDpr, 0.0, 1.0) * uRimCol.a : 0.0;
  if (rimCov <= 0.002 && rimLine <= 0.002) {
    o = vec4(0.0);
    return;
  }

  vec3 gCol = globeGround(cssPos);
  vec3 p0;
  float k0;
  vec3 col = gCol;
  if (unprojectCss(cssPos, p0, k0)) {
    vec3 pj = p0;
    if (uJit.x > 0.5) {
      float ph = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uJit.y, vec2(0.06711056, 0.00583715))));
      vec3 rv = uOmega * (ph * uJit.z);
      pj = normalize(p0 + cross(rv, p0));
    }
    ShadeParams sp = makeShadeParams(k0, p0.z);
    vec3 pCan = uView * pj;
    vec3 acc = vec3(0.0);
    for (int j = 0; j < 24; j++) {
      if (j >= uTaps) break;
      acc += shadeCanonical(pCan, sp, gCol);
      pCan = uStepCan * pCan;
    }
    col = acc / float(uTaps);
  }
  writeFinal(col, cssPos, rimCov, rimLine);
}`;

// 2-pass 144-moment SRGB8_ALPHA8 SO(3) Rodrigues Flow Blur across Globe / Stereographic S^2
const FLOW_S2_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform int uChart;        // 0: globe, 1: stereographic
uniform vec4 uRect;        // (cx, H - cy, Rpx, 0) in Y-up CSS px
uniform vec2 uCssSize;     // (W, H) CSS px
uniform vec2 uDstInv;      // (1/dstW, 1/dstH)
uniform int uTaps;
uniform int uDstLinear;    // 1: pass 1 -> tmpFbo (linear); 0: pass 2 -> screen (sRGB + rim/shade)
uniform mat3 uStartRot;    // R((tau0 + 0.5*dt) * omega)
uniform mat3 uStepRot;     // R(dt * omega)
uniform vec4 uRimCol;
uniform float uLimbShade;
uniform float uDpr;
out vec4 o;

${SRGB_GLSL}

void main() {
  vec2 uv0 = gl_FragCoord.xy * uDstInv;
  vec2 cssPos = uv0 * uCssSize; // Y-up CSS px
  float dRim = (uChart == 0) ? (length(cssPos - uRect.xy) - uRect.z) : -100.0;
  float rimCov = (uChart == 0) ? clamp(0.5 - dRim * uDpr, 0.0, 1.0) : 1.0;
  float rimLine = (uChart == 0 && uDstLinear == 0) ? clamp(0.5 - (abs(dRim) - 0.65) * uDpr, 0.0, 1.0) * uRimCol.a : 0.0;
  if (rimCov <= 0.002 && rimLine <= 0.002) {
    o = vec4(0.0);
    return;
  }

  vec2 invCss = 1.0 / uCssSize;
  vec4 col;
  if (uChart == 0) {
    vec2 q = (cssPos - uRect.xy) / uRect.z;
    float r2 = dot(q, q);
    if (r2 >= 0.9998) {
      col = texture(uSrc, uv0);
    } else {
      vec3 pj = uStartRot * vec3(q.x, q.y, sqrt(1.0 - r2));
      vec4 acc = vec4(0.0);
      float wSum = 0.0;
      for (int j = 0; j < 12; j++) {
        if (j >= uTaps) break;
        if (pj.z > 0.002) {
          vec2 posj = uRect.xy + pj.xy * uRect.z;
          acc += texture(uSrc, clamp(posj * invCss, vec2(0.0), vec2(1.0)));
          wSum += 1.0;
        }
        pj = uStepRot * pj;
      }
      col = wSum > 0.0 ? acc / wSum : texture(uSrc, uv0);
    }
  } else {
    float sc = 0.52 * uRect.z;
    vec2 q = (cssPos - uRect.xy) / sc;
    float r2 = dot(q, q);
    float inv1 = 1.0 / (1.0 + r2);
    vec3 pj = uStartRot * vec3(2.0 * q * inv1, (1.0 - r2) * inv1);
    vec4 acc = vec4(0.0);
    float wSum = 0.0;
    for (int j = 0; j < 12; j++) {
      if (j >= uTaps) break;
      float den = 1.0 + pj.z;
      if (den > 0.02) {
        vec2 posj = uRect.xy + (pj.xy / den) * sc;
        if (posj.x >= 0.0 && posj.x <= uCssSize.x && posj.y >= 0.0 && posj.y <= uCssSize.y) {
          acc += texture(uSrc, clamp(posj * invCss, vec2(0.0), vec2(1.0)));
          wSum += 1.0;
        }
      }
      pj = uStepRot * pj;
    }
    col = wSum > 0.0 ? acc / wSum : texture(uSrc, uv0);
  }

  if (uDstLinear == 1) {
    o = col;
  } else {
    vec3 rgb = col.rgb;
    if (uChart == 0) {
      vec2 shadeCenter = uRect.xy + vec2(-0.18 * uRect.z, 0.18 * uRect.z);
      float st = clamp((length(cssPos - shadeCenter) - 0.55 * uRect.z) / (0.45 * uRect.z), 0.0, 1.0);
      rgb *= (1.0 - uLimbShade * st * st);
    }
    rgb *= rimCov;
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
function rgbaToLin(rgba) {
  return [srgbToLinChan(rgba[0]), srgbToLinChan(rgba[1]), srgbToLinChan(rgba[2]), rgba[3]];
}
function rowMajorToColMajor(M, out, off = 0) {
  out[off] = M[0]; out[off + 1] = M[3]; out[off + 2] = M[6];
  out[off + 3] = M[1]; out[off + 4] = M[4]; out[off + 5] = M[7];
  out[off + 6] = M[2]; out[off + 7] = M[5]; out[off + 8] = M[8];
  return out;
}

export function createStar532Renderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return { ready: false, error: 'WebGL2 unavailable' };

  function compile(vsSrc, fsSrc) {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) throw new Error('VS: ' + gl.getShaderInfoLog(vs));
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error('FS: ' + gl.getShaderInfoLog(fs));
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(prog));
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

  const sharpP = compile(FULLSCREEN_VS, STAR532_SHARP_FS);
  const exactP = compile(FULLSCREEN_VS, STAR532_EXACT_FS);
  const flowP = compile(FULLSCREEN_VS, FLOW_S2_FS);
  const emptyVao = gl.createVertexArray();

  // Bake 192x192 RGBA16F exact *532 spherical SDF texture
  const sdfInfo = bakeVoronoiStar532Sdf(192, 0.036);
  const sdfTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, sdfTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, sdfInfo.width, sdfInfo.height, 0, gl.RGBA, gl.FLOAT, sdfInfo.data);
  gl.bindTexture(gl.TEXTURE_2D, null);

  // Lazy SRGB8_ALPHA8 FBO pair for 2-pass SO(3) Flow Blur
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

  const timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const queryQueue = [];
  let lastGpuMs = 0;
  function pollGpuTimer() {
    if (!timerExt || !queryQueue.length) return;
    while (queryQueue.length) {
      const q = queryQueue[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      queryQueue.shift();
      if (!gl.getParameter(timerExt.GPU_DISJOINT_EXT)) {
        lastGpuMs = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      }
      gl.deleteQuery(q);
    }
  }

  const viewMat3 = new Float32Array(9);
  const stepMat3 = new Float32Array(9);
  const startMat3 = new Float32Array(9);
  let jitTurn = 0;
  let lastInfo = { blurActive: false, blurMode: 'off', taps: 1, passes: 0, travelPx: 0, gpuMs: 0 };

  function resolveColors(paletteName, dark) {
    const pal = (PALETTES[paletteName] || PALETTES.bright)[dark ? 'dark' : 'light'];
    const eRgb = parseHexRgb(pal.edge);
    const c0 = parseHexRgb(pal.colors[0]);
    const c1 = parseHexRgb(pal.colors[1]);
    const c2 = parseHexRgb(pal.colors[2]);
    return {
      groundHi: rgbToLin(parseHexRgb(pal.groundHi)),
      groundMid: rgbToLin(parseHexRgb(pal.groundMid)),
      groundLo: rgbToLin(parseHexRgb(pal.groundLo)),
      col0: rgbToLin(c0),
      col1: rgbToLin(c1),
      col2: rgbToLin(c2),
      bord0: rgbToLin(mixRgb(c0, eRgb, pal.borderMix)),
      bord1: rgbToLin(mixRgb(c1, eRgb, pal.borderMix)),
      bord2: rgbToLin(mixRgb(c2, eRgb, pal.borderMix)),
      mirror: rgbaToLin(pal.mirror),
      mark: rgbaToLin(pal.mark),
      rim: rgbaToLin(pal.rimInk),
      limbShade: dark ? 0.34 : 0.14,
    };
  }

  const colorCache = {
    'bright:0': resolveColors('bright', false),
    'bright:1': resolveColors('bright', true),
    'classic:0': resolveColors('classic', false),
    'classic:1': resolveColors('classic', true),
  };

  function runFlowPass(srcTex, dstFbo, dstW, dstH, W, H, cx, cy, Rpx, chartId, dpr, omega, tau0, tau1, taps, dstLinear, cols) {
    const u = flowP.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    gl.useProgram(flowP.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(u.uSrc, 0);
    gl.uniform1i(u.uChart, chartId);
    gl.uniform4f(u.uRect, cx, H - cy, Rpx, 0);
    gl.uniform2f(u.uCssSize, W, H);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    gl.uniform1i(u.uTaps, taps);
    gl.uniform1i(u.uDstLinear, dstLinear ? 1 : 0);
    gl.uniform4f(u.uRimCol, cols.rim[0], cols.rim[1], cols.rim[2], cols.rim[3]);
    gl.uniform1f(u.uLimbShade, cols.limbShade);
    gl.uniform1f(u.uDpr, dpr);
    const dt = (tau1 - tau0) / taps;
    const Rstart = rodrigues(omega.wx * (tau0 + 0.5 * dt), omega.wy * (tau0 + 0.5 * dt), omega.wz * (tau0 + 0.5 * dt));
    const Rstep = rodrigues(omega.wx * dt, omega.wy * dt, omega.wz * dt);
    gl.uniformMatrix3fv(u.uStartRot, false, rowMajorToColMajor(Rstart, startMat3));
    gl.uniformMatrix3fv(u.uStepRot, false, rowMajorToColMajor(Rstep, stepMat3));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let lost = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; });

  function render({
    W, H, dpr,
    chart = 'globe',
    view,
    palette = 'bright',
    dark = false,
    marks = true,
    motion = null,
    blurMode = 'exact', // 'exact' (limb-exact single-pass SO(3)) | 'flow' (2-pass 144-moment)
  }) {
    if (lost || !(W > 2) || !(H > 2)) return false;
    pollGpuTimer();

    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    if (canvas.width !== wPx || canvas.height !== hPx) {
      canvas.width = wPx;
      canvas.height = hPx;
    }

    const cx = W / 2, cy = H / 2;
    const Rpx = Math.max(10, (0.94 * Math.min(W, H)) / 2);
    const chartId = chart === 'stereo' ? 1 : 0;
    const cols = colorCache[`${palette === 'classic' ? 'classic' : 'bright'}:${dark ? 1 : 0}`];

    let travelPx = 0;
    if (motion && motion.open > 0 && motion.omega) {
      const wMag = Math.hypot(motion.omega.wx, motion.omega.wy, motion.omega.wz);
      travelPx = wMag * motion.open * Rpx;
    }
    const useBlur = !!(motion && motion.open > 0 && motion.omega && travelPx >= 0.35);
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

    const progObj = useExact ? exactP : sharpP;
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
    gl.uniform2f(u.uCenter, cx, cy);
    gl.uniform1f(u.uRpx, Rpx);
    gl.uniform1i(u.uChart, chartId);
    gl.uniformMatrix3fv(u.uView, false, rowMajorToColMajor(view, viewMat3));

    gl.uniform3f(u.uGroundHi, cols.groundHi[0], cols.groundHi[1], cols.groundHi[2]);
    gl.uniform3f(u.uGroundMid, cols.groundMid[0], cols.groundMid[1], cols.groundMid[2]);
    gl.uniform3f(u.uGroundLo, cols.groundLo[0], cols.groundLo[1], cols.groundLo[2]);
    gl.uniform3f(u.uCol0, cols.col0[0], cols.col0[1], cols.col0[2]);
    gl.uniform3f(u.uCol1, cols.col1[0], cols.col1[1], cols.col1[2]);
    gl.uniform3f(u.uCol2, cols.col2[0], cols.col2[1], cols.col2[2]);
    gl.uniform3f(u.uBord0, cols.bord0[0], cols.bord0[1], cols.bord0[2]);
    gl.uniform3f(u.uBord1, cols.bord1[0], cols.bord1[1], cols.bord1[2]);
    gl.uniform3f(u.uBord2, cols.bord2[0], cols.bord2[1], cols.bord2[2]);
    gl.uniform4f(u.uMirrorCol, cols.mirror[0], cols.mirror[1], cols.mirror[2], cols.mirror[3]);
    gl.uniform4f(u.uMarkCol, cols.mark[0], cols.mark[1], cols.mark[2], cols.mark[3]);
    gl.uniform4f(u.uRimCol, cols.rim[0], cols.rim[1], cols.rim[2], cols.rim[3]);
    gl.uniform1f(u.uLimbShade, cols.limbShade);
    gl.uniform1i(u.uShowMarks, marks ? 1 : 0);
    gl.uniform1i(u.uOutLinear, useFlow ? 1 : 0);

    let taps = 1;
    let passes = 0;

    if (useExact) {
      taps = Math.max(4, Math.min(24, Math.ceil(travelPx * 1.15)));
      const dt = motion.open / taps;
      jitTurn = (jitTurn + 1) & 63;
      const w = motion.omega;
      const Rstep = rodrigues(w.wx * dt, w.wy * dt, w.wz * dt);
      const Sstep = mul(mul(view, Rstep), transp(view));
      gl.uniform1i(u.uTaps, taps);
      gl.uniformMatrix3fv(u.uStepCan, false, rowMajorToColMajor(Sstep, stepMat3));
      gl.uniform3f(u.uOmega, w.wx, w.wy, w.wz);
      gl.uniform3f(u.uJit, 1, jitTurn, dt);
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
      runFlowPass(sharpTex, tmpFbo, wPx, hPx, W, H, cx, cy, Rpx, chartId, dpr, motion.omega, 0, motion.open, taps1, true, cols);
      runFlowPass(tmpTex, null, wPx, hPx, W, H, cx, cy, Rpx, chartId, dpr, motion.omega, -half, half, taps2, false, cols);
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
