// kf-proto/glsl.js — DEV ONLY: a stand-in for src/kf/glsl.js (another builder's) with the fixed names: the round-1
// render prototype's fold and sum (dev/render-proto/kf-glsl.js), every identifier prefixed kf, H and E in one text
// (a uniform picks), and a print-like colour map. Not shipped.
import { paletteOf, normalizeLook } from './params.js';

export const KF_GLSL = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
#define KF_MAX_IT 48
#define KF_MAX_LABELS 8
uniform highp sampler2D kfData;
uniform mat3 kfToFold;
uniform int kfFlat;
uniform int kfNFold;
uniform vec3 kfFoldK;
uniform mat2 kfLatB, kfLatBinv;
uniform vec4 kfGrid;
uniform ivec2 kfGridN;
uniform vec3 kfLab[KF_MAX_LABELS];
uniform vec4 kfKern;
uniform vec2 kfMix;
uniform vec3 kfPaperC;
uniform vec3 kfInks[4];
vec2 kfCmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 kfCdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }
vec4 kfTexel(int i) { return texelFetch(kfData, ivec2(i & 255, i >> 8), 0); }
vec2 kfMob(vec4 g, vec2 w) {
  vec2 num = kfCmul(g.xy, w) + g.zw;
  vec2 den = vec2(g.z * w.x + g.w * w.y + g.x, g.z * w.y - g.w * w.x - g.y);
  return kfCdiv(num, den);
}
vec2 kfFold(vec2 w) {
  if (kfFlat == 1) { vec2 t = kfLatBinv * w; return kfLatB * (t - floor(t + 0.5)); }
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
    vec4 b = kfTexel(i0 + 2 * j + 1);
    vec3 lab = kfLab[int(a.w)];
    float d;
    vec2 T;
    if (kfFlat == 1) { d = sqrt(num); T = dw; }
    else { d = 2.0 * asinh(sqrt(num * kfKern.w / (W1 * a.z))); T = kfCmul(dw, vec2(1.0 - dot(a.xy, w), a.x * w.y - a.y * w.x)); }
    float tl = length(T);
    vec2 u = tl > 1e-20 ? T / tl : vec2(1.0, 0.0);
    vec2 p = u;
    int nf = int(lab.z);
    for (int k = 1; k < nf; k++) p = kfCmul(p, u);
    vec2 g = kfCmul(p, b.xy);
    float x = d / kfKern.z;
    float win = 1.0 - x * x;
    float amp = lab.x * exp(-kfKern.x * d) * win * win * win;
    float s = d / (d + 0.16);
    float th = lab.y + kfKern.y * d;
    F += amp * kfCmul(vec2(cos(th), sin(th)), vec2(kfMix.x + kfMix.y * s * g.x, kfMix.y * s * g.y));
  }
  return F;
}
vec2 kfField(vec3 p) {
  vec3 q = kfToFold * p;
  vec2 w0 = kfFlat == 1 ? q.xy / q.z : q.xy / (1.0 + q.z);
  return kfSum(kfFold(w0));
}
vec3 kfPaper() { return kfPaperC; }
vec3 kfColour(vec2 F) {
  float m = length(F);
  float p = atan(F.y, F.x) / 6.2831853 + 0.5;
  float t = mod(p * 4.0, 4.0);
  int i0 = int(floor(t)) - 4 * (int(floor(t)) / 4);
  int i1 = i0 == 3 ? 0 : i0 + 1;
  float u = fract(t), e = u * u * (3.0 - 2.0 * u);
  vec3 ink = mix(kfInks[i0], kfInks[i1], e);
  return mix(kfPaperC, ink, tanh(4.0 * m));
}
`;

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
export function kfCreateTexture(gl) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
export function kfLocations(gl, program) {
  const u = (n) => gl.getUniformLocation(program, n);
  return {
    data: u('kfData'), toFold: u('kfToFold'), flat: u('kfFlat'), nFold: u('kfNFold'), foldK: u('kfFoldK'), latB: u('kfLatB'), latBinv: u('kfLatBinv'),
    grid: u('kfGrid'), gridN: u('kfGridN'), lab: u('kfLab'), kern: u('kfKern'), mix: u('kfMix'), paper: u('kfPaperC'), inks: u('kfInks'),
    tex: null, key: null, gl,
  };
}
export function kfBind(gl, locs, fd, look, unit = 0) {
  if (!locs.tex || locs.gl !== gl) { locs.tex = kfCreateTexture(gl); locs.gl = gl; locs.key = null; }
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, locs.tex);
  if (locs.key !== fd.key || locs.data !== fd.tex.data) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, fd.tex.width, fd.tex.height, 0, gl.RGBA, gl.FLOAT, fd.tex.data);
    locs.key = fd.key; locs.data = fd.tex.data;
  }
  gl.uniform1i(locs.data, unit);
  const U = fd.uniforms, M = fd.toFold;
  gl.uniformMatrix3fv(locs.toFold, false, [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]);
  gl.uniform1i(locs.flat, U.flat); gl.uniform1i(locs.nFold, U.nFold); gl.uniform3fv(locs.foldK, U.foldK);
  gl.uniformMatrix2fv(locs.latB, false, U.latB); gl.uniformMatrix2fv(locs.latBinv, false, U.latBinv);
  gl.uniform4fv(locs.grid, U.grid); gl.uniform2i(locs.gridN, U.gridN[0], U.gridN[1]);
  gl.uniform3fv(locs.lab, U.lab); gl.uniform4fv(locs.kern, U.kern); gl.uniform2fv(locs.mix, U.mix);
  const pal = paletteOf(normalizeLook(look));
  gl.uniform3fv(locs.paper, hex(pal.paper)); gl.uniform3fv(locs.inks, pal.inks.flatMap(hex));
}
