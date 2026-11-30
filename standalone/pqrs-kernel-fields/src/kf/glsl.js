// glsl.js — the field and its colour as GLSL ES 3.00 functions, for both panes; and how to feed them.
//
//   KF_GLSL                 text to paste into a fragment shader (after "#version 300 es"; it carries its own precision
//                           statements). Every name in it starts with kf (macros with KF_). It declares
//                           "uniform highp sampler2D kfData;" and its kf* uniforms, and defines
//                             vec2 kfField(vec3 p)       F at a model point p of the fd's PAIR frame: a vector on the ray of
//                                                        a hyperboloid point (any scale: it is normalised here), or [x, y, 1]
//                                                        on the plane (2222). Mesh points can be interpolated linearly.
//                             vec2 kfFieldFold(vec2 w)   F at a point of the FOLD frame (disc point; plane point)
//                             vec2 kfMob(vec4 g, vec2 w) the spinor g acting on a disc point
//                             vec3 kfColour(vec2 F)      the look's colour of F (Print, Contours, Glass); Contours and
//                                                        Glass take screen derivatives of F for their thin lines, so call
//                                                        it in uniform control flow
//                             vec3 kfPaper()             the colour a zero of F takes (the rim fades to it)
//   kfLocations(gl, program) -> locs
//   kfBind(gl, locs, fd, look = fd.look, unit = 0, opts = { px })
//                           binds kfData on texture unit `unit` (uploading only when the fd's state changed since the
//                           last upload on this context) and sets every kf uniform. px: how many device px make one
//                           pixel of line width (default 1: the thin lines of Contours and Glass are hairlines of one to
//                           one and a half device px, as in the style designer's rasters; 2 draws them twice as wide).
//   kfCreateTexture(gl)     the context's data texture (made once; kfBind makes it if needed)
//
// The sum is exact and complete (data.js): the fold brings a point into the Dirichlet domain D_c of the fold's centre
// (nearest-image descent over the tiles that touch D_c; its exit is a certificate), and the cell of a 12 x 12 grid
// that holds it lists every atom within reach of the cell. An atom out of reach adds exactly nothing, so no list
// length, order or fold choice can show. Points are disc points of the fold frame (PSU(1,1) spinors, Moebius maps):
// float32 keeps them to about 1e-7 e^d, against e^(2d) on the hyperboloid (S/design/render/DESIGN.md section 3).

import { fieldData, uniformsFor } from './data.js';
import { normalizeLook, lookKey } from './params.js';

export const KF_GLSL = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
#define KF_MAX_IT 48
#define KF_TAU 6.2831853

uniform highp sampler2D kfData;
uniform int kfFlat;
uniform int kfNFold;
uniform vec3 kfFoldK;
uniform mat2 kfLatB;
uniform mat2 kfLatBinv;
uniform vec4 kfGrid;
uniform ivec2 kfGridN;
uniform vec4 kfLab[4];
uniform vec4 kfLab2[4];
uniform vec4 kfKern;
uniform mat3 kfToFold;
uniform int kfStyle;
uniform vec3 kfInk[4];
uniform vec3 kfPaperC;
uniform vec3 kfNeutralC;
uniform vec3 kfLineC;
uniform float kfPx;

vec2 kfMul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 kfDiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }
vec4 kfTexel(int i) { return texelFetch(kfData, ivec2(i & 255, i >> 8), 0); }
vec2 kfMob(vec4 g, vec2 w) {
  vec2 num = kfMul(g.xy, w) + g.zw;
  vec2 den = vec2(g.z * w.x + g.w * w.y + g.x, g.z * w.y - g.w * w.x - g.y);
  return kfDiv(num, den);
}

// The fold: a point of the fold frame -> its image in the home tile D_c. Plane: one step into the lattice's cell.
// Disc: nearest-image descent over the tiles that touch D_c; no listed tile nearer = home (a certificate).
vec2 kfFold(vec2 w) {
  if (kfFlat == 1) {
    vec2 t = kfLatBinv * w;
    t -= floor(t + 0.5);
    return kfLatB * t;
  }
  for (int it = 0; it < KF_MAX_IT; it++) {
    float r2 = dot(w, w);
    if (r2 <= kfFoldK.x) break;
    float best = 1.0 - kfFoldK.z;
    int bi = -1;
    for (int i = 0; i < kfNFold; i++) {
      vec4 g = kfTexel(i);
      vec2 den = vec2(g.z * w.x + g.w * w.y + g.x, g.z * w.y - g.w * w.x - g.y);
      float q = dot(den, den);
      if (q < best) { best = q; bi = i; }
    }
    if (bi < 0) break;
    w = kfMob(kfTexel(bi), w);
    if (r2 <= kfFoldK.y) break;
  }
  return w;
}

// The sum over the atoms of the cell that holds w (w home already):
// F = sum c_g E(x) [cis(2 pi omega s) + mu sigma(x) cis(2 pi (omega + beta) s) t^n A], x = d / r_g (data.js).
vec2 kfSum(vec2 w) {
  vec2 F = vec2(0.0);
  ivec2 c = clamp(ivec2(floor((w - kfGrid.xy) * kfGrid.zw)), ivec2(0), ivec2(kfGridN.x - 1));
  vec4 h = kfTexel(kfGridN.y + c.y * kfGridN.x + c.x);
  int i0 = int(h.x), n = int(h.y);
  float W1 = kfFlat == 1 ? 1.0 : 1.0 - dot(w, w);
  for (int j = 0; j < n; j++) {
    vec4 a = kfTexel(i0 + 2 * j);
    vec2 dw = w - a.xy;
    float num = dot(dw, dw);
    if (num >= W1 * a.z) continue;
    int g = int(a.w);
    vec4 lab = kfLab[g];
    float d;
    vec2 T;
    if (kfFlat == 1) {
      d = sqrt(num);
      T = dw;
    } else {
      d = 2.0 * asinh(sqrt(num * kfLab2[g].x / (W1 * a.z)));
      T = kfMul(dw, vec2(1.0 - dot(a.xy, w), a.x * w.y - a.y * w.x));
    }
    vec4 b = kfTexel(i0 + 2 * j + 1);
    float x = d * lab.x, x2 = x * x;
    float s = sqrt(x2 + 0.0144) - 0.12;
    float om = max(0.0, 1.0 - 0.16 * x2);
    float E = exp(-kfKern.x * s) * om * om * om;
    float tl = length(T);
    vec2 u = tl > 1e-30 ? T / tl : vec2(1.0, 0.0);
    vec2 p = u;
    int nf = int(lab.y);
    for (int k = 1; k < nf; k++) p = kfMul(p, u);
    float ph = KF_TAU * kfKern.y * s, pa = KF_TAU * (kfKern.y + kfKern.z) * s;
    float sg = kfKern.w * x2 / (x2 + 0.04);
    vec2 m = vec2(cos(ph), sin(ph)) + sg * kfMul(vec2(cos(pa), sin(pa)), kfMul(p, b.xy));
    F += E * kfMul(lab.zw, m);
  }
  return F;
}

vec2 kfFieldFold(vec2 w) { return kfSum(kfFold(w)); }

vec2 kfField(vec3 p) {
  vec3 q = kfToFold * p;
  vec2 w;
  if (kfFlat == 1) w = q.xy / q.z;
  else w = q.xy / (q.z + sqrt(max(q.z * q.z - dot(q.xy, q.xy), 1e-12)));
  return kfSum(kfFold(w));
}

vec3 kfPaper() { return kfPaperC; }

// Print: the inks eased at each stop; Contours and Glass: linear between the stops (the style designer's).
vec3 kfInkE(float t) {
  t = fract(t) * 4.0;
  int i = int(floor(t));
  float f = t - floor(t);
  f = f * f * (3.0 - 2.0 * f);
  return mix(kfInk[i & 3], kfInk[(i + 1) & 3], f);
}
vec3 kfInkL(float t) {
  t = fract(t) * 4.0;
  int i = int(floor(t));
  return mix(kfInk[i & 3], kfInk[(i + 1) & 3], t - floor(t));
}
// a thin line at the zero of g: full within 0.55 line px of it, gone at 1.45 (kfPx device px a line px)
float kfLine(float g) { return 1.0 - smoothstep(0.55, 1.45, abs(g) / max(fwidth(g) * kfPx, 1e-9)); }

vec3 kfColour(vec2 F) {
  if (kfStyle == 0) {
    float m = length(F);
    float p = m > 1e-30 ? atan(F.y, F.x) / KF_TAU + 0.5 : 0.0;
    float a = (0.10 + 0.86 * smoothstep(0.06, 0.34, m)) * tanh(4.0 * m);
    return mix(kfPaperC, kfInkE(p), a);
  }
  vec2 G = 0.6 * F;
  float m = length(G), l = log(1.0 + 2.4 * m);
  if (kfStyle == 1) {
    float u = 0.5 + 0.48 * tanh(1.35 * G.x);
    vec3 col = kfInkL(0.75 * u + 0.06 * (1.0 + G.y * m / (m * m + 0.001225)));
    float w = max(0.3 * kfLine(sin(3.1415927 * 5.5 * l)), 0.75 * kfLine(G.x));
    return mix(col, kfLineC, 0.5 * w);
  }
  vec2 uv = m > 1e-30 ? G / m : vec2(1.0, 0.0);
  float p = m > 1e-30 ? atan(G.y, G.x) / KF_TAU + 0.5 : 0.0;
  vec3 col = kfInkL(p + 0.08 * l) * (0.5 + 0.5 * tanh(2.2 * m));
  float sw = m * m / (m * m + 0.001225);
  col = mix(kfNeutralC, col, sw);
  float w = max(0.9 * kfLine(3.0 * uv.x * uv.x * uv.y - uv.y * uv.y * uv.y), 0.45 * kfLine(sin(3.1415927 * 3.2 * l)));
  return mix(col, kfLineC, 0.38 * w * sw);
}
`;

const NAMES = ['kfData', 'kfFlat', 'kfNFold', 'kfFoldK', 'kfLatB', 'kfLatBinv', 'kfGrid', 'kfGridN', 'kfLab', 'kfLab2', 'kfKern',
  'kfToFold', 'kfStyle', 'kfInk', 'kfPaperC', 'kfNeutralC', 'kfLineC', 'kfPx'];

/** The locations of every kf uniform of a linked program (null for one the compiler dropped). */
export function kfLocations(gl, program) {
  const locs = {};
  for (const n of NAMES) locs[n] = gl.getUniformLocation(program, n);
  return locs;
}

const textures = new WeakMap();          // gl -> { tex, key }

/** The context's data texture: RGBA32F, NEAREST, read with texelFetch only. */
export function kfCreateTexture(gl) {
  let t = textures.get(gl);
  if (t && gl.isTexture(t.tex)) return t.tex;
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  t = { tex, key: null };
  textures.set(gl, t);
  return tex;
}

/** A row-major 3 x 3 as GLSL's column-major array. */
const colMajor3 = (M) => new Float32Array([M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]);
const colMajor2 = (B) => new Float32Array([B[0], B[2], B[1], B[3]]);

/** Bind the fd's data and set every kf uniform (the program must be in use). */
export function kfBind(gl, locs, fd, look = null, unit = 0, opts = {}) {
  kfCreateTexture(gl);
  const T = textures.get(gl);
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, T.tex);
  if (T.key !== fd.texKey) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, fd.tex.width, fd.tex.height, 0, gl.RGBA, gl.FLOAT, fd.tex.data);
    T.key = fd.texKey;
  }
  const U = look && lookKey(look) !== lookKey(fd.look) ? uniformsFor(fd, normalizeLook(look)) : fd.uniforms;
  const px = opts.px ?? 1;
  const L = locs;
  gl.uniform1i(L.kfData, unit);
  gl.uniform1i(L.kfFlat, U.flat);
  gl.uniform1i(L.kfNFold, U.nFold);
  gl.uniform3f(L.kfFoldK, U.foldK[0], U.foldK[1], U.foldK[2]);
  gl.uniformMatrix2fv(L.kfLatB, false, colMajor2(U.latB));
  gl.uniformMatrix2fv(L.kfLatBinv, false, colMajor2(U.latBinv));
  gl.uniform4fv(L.kfGrid, new Float32Array(U.grid));
  gl.uniform2i(L.kfGridN, U.gridN[0], U.gridN[1]);
  gl.uniform4fv(L.kfLab, U.lab);
  gl.uniform4fv(L.kfLab2, U.lab2);
  gl.uniform4f(L.kfKern, U.kern[0], U.kern[1], U.kern[2], U.kern[3]);
  gl.uniformMatrix3fv(L.kfToFold, false, colMajor3(U.toFold));
  gl.uniform1i(L.kfStyle, U.colour.style);
  gl.uniform3fv(L.kfInk, U.colour.inks);
  gl.uniform3fv(L.kfPaperC, U.colour.paper);
  gl.uniform3fv(L.kfNeutralC, U.colour.neutral);
  gl.uniform3fv(L.kfLineC, U.colour.lineInk);
  gl.uniform1f(L.kfPx, px);
}

export { fieldData };
