// kf-glsl.js — the render prototype's GLSL (WebGL2, GLSL ES 3.00). kf-cpu.mjs mirrors KF_CORE in float64.
//
// One pair of functions draws both panes: kfFold brings a point w of the FOLD FRAME home (hyperbolic: a point of
// its Poincare disc; 2222: of its plane), kfSum adds the atoms of the cell of the home tile that holds it.
//
// DATA: one RGBA32F texture, 256 texels wide, read with texelFetch (no filtering, no extension needed); its layout
// is kf-cpu.mjs buildData: the fold's elements, a grid of cells over the home tile, and per cell its atoms.
// Compile with "#define KF_FLAT 1" for 2222.

export const KF_CORE = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;

#define KF_MAX_IT 48
#define KF_MAX_LABELS 8

uniform sampler2D uData;
uniform int uNFold;                    // how many elements the fold scans (the tiles that touch the home tile)
uniform vec3 uFoldK;                   // (in2, once2, eps): see kf-cpu.mjs foldH
uniform mat2 uLatB, uLatBinv;          // 2222: a basis of the lattice of slides, and its inverse
uniform vec4 uGrid;                    // the cells: (lo.x, lo.y, cells per unit in x, in y)
uniform ivec2 uGridN;                  // (cells a side, the first cell's texel)
uniform vec3 uLab[KF_MAX_LABELS];      // per label: amplitude, phase, order n
uniform vec4 uKern;                    // alpha, kappa, rho, sinh^2(rho / 2)
uniform vec2 uMix;                     // a0, a1

vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }
vec4 kfTexel(int i) { return texelFetch(uData, ivec2(i & 255, i >> 8), 0); }
vec2 kfMob(vec4 g, vec2 w) {
  vec2 num = cmul(g.xy, w) + g.zw;
  vec2 den = vec2(g.z * w.x + g.w * w.y + g.x, g.z * w.y - g.w * w.x - g.y);
  return cdiv(num, den);
}

// The fold. Hyperbolic: nearest-image descent over the tiles that touch the home tile; every step brings w nearer
// to the middle; when no listed element does, w is in the Dirichlet domain of the middle.
// cost.x counts scans, cost.z names the word (for the debug views only).
vec2 kfFold(vec2 w, inout vec3 cost) {
#ifdef KF_FLAT
  vec2 t = uLatBinv * w;
  vec2 cell = floor(t + 0.5);
  cost.z = fract(dot(cell, vec2(0.6180339, 0.3247179)));
  return uLatB * (t - cell);
#else
  for (int it = 0; it < KF_MAX_IT; it++) {
    float r2 = dot(w, w);
    if (r2 <= uFoldK.x) break;
    float best = 1.0 - uFoldK.z;
    int bi = -1;
    for (int i = 0; i < uNFold; i++) {
      vec4 g = kfTexel(i);
      vec2 den = vec2(g.z * w.x + g.w * w.y + g.x, g.z * w.y - g.w * w.x - g.y);
      float q = dot(den, den);
      if (q < best) { best = q; bi = i; }
    }
    cost.x += 1.0;
    if (bi < 0) break;
    w = kfMob(kfTexel(bi), w);
    cost.z = fract(cost.z * 7.13 + float(bi + 1) * 0.6180339);
    if (r2 <= uFoldK.y) break;
    if (it == KF_MAX_IT - 1) cost.x = 99.0;          // never seen: the debug views paint it
  }
  return w;
#endif
}

// The sum over the atoms of the cell that holds w (w is home already). cost.y counts atoms within the support.
vec2 kfSum(vec2 w, inout vec3 cost) {
  vec2 F = vec2(0.0);
  ivec2 c = clamp(ivec2(floor((w - uGrid.xy) * uGrid.zw)), ivec2(0), ivec2(uGridN.x - 1));
  vec4 h = kfTexel(uGridN.y + c.y * uGridN.x + c.x);
  int i0 = int(h.x), n = int(h.y);
#ifdef KF_FLAT
  float W1 = 1.0;
#else
  float W1 = 1.0 - dot(w, w);
#endif
  for (int j = 0; j < n; j++) {
    vec4 a = kfTexel(i0 + 2 * j);                                 // (x, y, K, label)
    vec2 dw = w - a.xy;
    float num = dot(dw, dw);
    if (num >= W1 * a.z) continue;                                // out of reach: exactly nothing
    vec4 b = kfTexel(i0 + 2 * j + 1);                             // e^(-i n theta)
    vec3 lab = uLab[int(a.w)];
#ifdef KF_FLAT
    float d = sqrt(num);
    vec2 T = dw;
#else
    float d = 2.0 * asinh(sqrt(num * uKern.w / (W1 * a.z)));      // sinh^2(d / 2) = |w - a|^2 / ((1 - |w|^2)(1 - |a|^2))
    vec2 T = cmul(dw, vec2(1.0 - dot(a.xy, w), a.x * w.y - a.y * w.x));   // a positive multiple of (w - a) / (1 - conj(a) w)
#endif
    cost.y += 1.0;
    float tl = length(T);
    vec2 u = tl > 1e-20 ? T / tl : vec2(1.0, 0.0);
    vec2 p = u;
    int nf = int(lab.z);
    for (int k = 1; k < nf; k++) p = cmul(p, u);
    vec2 g = cmul(p, b.xy);                                        // e^(i n phi)
    float x = d / uKern.z;
    float win = 1.0 - x * x;
    float amp = lab.x * exp(-uKern.x * d) * win * win * win;
    float s = d / (d + 0.16);
    float th = lab.y + uKern.y * d;
    F += amp * cmul(vec2(cos(th), sin(th)), vec2(uMix.x + uMix.y * s * g.x, uMix.y * s * g.y));
  }
  return F;
}
`;

// A stand-in colour map (the hub's "stained glass" idea), written so that it reads the field and its screen
// derivatives only: nothing in it can see a fold, a frame or a tile. Too fine for the pixel grid -> the mean tone.
export const KF_COLOR = /* glsl */ `
const vec3 KF_TONE = vec3(0.47, 0.53, 0.45);
vec3 kfPalette(float t) {
  t = fract(t) * 4.0;
  vec3 c0 = vec3(0.051, 0.278, 0.341), c1 = vec3(0.102, 0.549, 0.541), c2 = vec3(0.949, 0.941, 0.878), c3 = vec3(0.851, 0.478, 0.059);
  if (t < 1.0) return mix(c0, c1, t);
  if (t < 2.0) return mix(c1, c2, t - 1.0);
  if (t < 3.0) return mix(c2, c3, t - 2.0);
  return mix(c3, c0, t - 3.0);
}
// F: the field; Fx, Fy: its change per pixel to the right and upward
vec3 kfColor(vec2 F, vec2 Fx, vec2 Fy) {
  float m2 = dot(F, F) + 1e-12, m = sqrt(m2);
  float ph = atan(F.y, F.x) / 6.2831853 + 0.5;
  float gp = length(vec2(F.x * Fx.y - F.y * Fx.x, F.x * Fy.y - F.y * Fy.x)) / (6.2831853 * m2);   // turns of phase per pixel
  float l = log(1.0 + 2.4 * m);
  float gl = length(vec2(dot(F, Fx), dot(F, Fy))) / m * 2.4 / (1.0 + 2.4 * m);                     // change of l per pixel
  vec3 col = kfPalette(ph + 0.08 * l) * (0.42 + 0.58 * tanh(1.45 * m));
  float g1 = 6.0 * gp, g2 = 3.2 * gl;
  float line1 = (1.0 - smoothstep(0.55, 1.45, abs(fract(6.0 * ph - 0.5) - 0.5) / max(g1, 1e-6))) * (1.0 - smoothstep(0.22, 0.45, g1));
  float line2 = (1.0 - smoothstep(0.55, 1.45, abs(fract(3.2 * l - 0.5) - 0.5) / max(g2, 1e-6))) * (1.0 - smoothstep(0.22, 0.45, g2));
  col = mix(col, vec3(0.078, 0.078, 0.102), 0.72 * max(line1, 0.8 * line2));
  return mix(col, KF_TONE, smoothstep(0.10, 0.30, gp));
}
// the debug views: 2 scans of the fold, 3 atoms in reach, 4 the word that folded the pixel
vec3 kfDebug(int mode, vec3 cost) {
  if (mode == 2) return cost.x > 90.0 ? vec3(1.0, 0.0, 1.0) : vec3(cost.x / 8.0, cost.x / 4.0, 1.0 - cost.x / 6.0);
  if (mode == 3) return vec3(cost.y / 40.0);
  return cost.z == 0.0 ? vec3(0.93) : 0.5 + 0.45 * cos(6.2831853 * (cost.z * 5.0 + vec3(0.0, 0.33, 0.67)));
}
`;

// ---- the Pattern pane: one fragment per pixel of the disc (or of the rectangle, 2222) -------------------------------
export const DISC_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const discFS = (flat) => /* glsl */ `#version 300 es
${flat ? '#define KF_FLAT 1' : ''}
${KF_CORE}
${KF_COLOR}
uniform vec4 uGeom;        // cx, cy (buffer px, y upward), buffer px per unit of the view (H: the disc's radius), r_max
uniform vec4 uCam;         // H: the spinor fold frame <- view;  E: w = a p + b, (a, b) complex
uniform int uMode;         // 0 picture, 1 raw field (float target), 2 scans, 3 atoms in reach, 4 the word of the fold
uniform sampler2D uBake;   // the deferred variant: the field over the home square
uniform vec3 uBakeK;       // (on, half side t of the square in fold-frame units, texels)
out vec4 outColor;
void main() {
  vec2 p = (gl_FragCoord.xy - uGeom.xy) / uGeom.z;
  vec3 cost = vec3(0.0);
#ifdef KF_FLAT
  float edge = 1.0, rim = 0.0;
  vec2 w0 = cmul(uCam.xy, p) + uCam.zw;
#else
  float rr = length(p);
  vec2 pc = p * min(1.0, uGeom.w / max(rr, 1e-9));
  float edge = clamp((1.0 - rr) * uGeom.z + 0.5, 0.0, 1.0);
  // the hyperbolic length of one pixel here, in wavelengths of the kernel's rings: beyond a third of one, the mean tone
  float px = 2.0 / (uGeom.z * (1.0 - dot(pc, pc)));
  float rim = smoothstep(0.10, 0.30, px * abs(uKern.y) / 6.2831853);
  vec2 w0 = kfMob(uCam, pc);
#endif
  vec2 w = kfFold(w0, cost);
  vec2 F;
  if (uBakeK.x > 0.5) F = texture(uBake, w / (2.0 * uBakeK.y) + 0.5).xy;
  else F = kfSum(w, cost);
  if (uMode == 1) { outColor = vec4(F, cost.xy); return; }
  vec3 col;
  if (uMode == 0) col = mix(kfColor(F, dFdx(F), dFdy(F)), KF_TONE, rim);
  else col = kfDebug(uMode, cost);
  outColor = vec4(col * edge, edge);
}
`;

// ---- the deferred variant's first pass: the field over the square [-t, t]^2 of the fold frame, no fold ----------------
export const bakeFS = (flat) => /* glsl */ `#version 300 es
${flat ? '#define KF_FLAT 1' : ''}
${KF_CORE}
uniform vec3 uBakeK;
out vec4 outColor;
void main() {
  vec2 w = (gl_FragCoord.xy / uBakeK.z - 0.5) * 2.0 * uBakeK.y;
  vec3 cost = vec3(0.0);
  outColor = vec4(kfSum(w, cost), 0.0, 1.0);
}
`;

// ---- the Surface pane: the same two functions per fragment of the solid ------------------------------------------------
// aY: the vertex's point of the fold frame as a vector of R^(2,1) (hyperboloid; 2222: (x, y, 1)). It is interpolated
// LINEARLY and normalised here: a group element is linear on these vectors, so the two sides of a seal, which carry
// y and g y, name one orbifold point at every fragment.
export const SOLID_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aY;
uniform mat4 uMVP;
out vec3 vY;
out vec3 vPos;
void main() { vY = aY; vPos = aPos; gl_Position = uMVP * vec4(aPos, 1.0); }
`;

export const solidFS = (flat) => /* glsl */ `#version 300 es
${flat ? '#define KF_FLAT 1' : ''}
${KF_CORE}
${KF_COLOR}
uniform int uMode;
uniform vec3 uLight;
in vec3 vY;
in vec3 vPos;
out vec4 outColor;
void main() {
  vec3 cost = vec3(0.0);
#ifdef KF_FLAT
  vec2 w0 = vY.xy / vY.z;
#else
  vec2 w0 = vY.xy / (vY.z + sqrt(max(vY.z * vY.z - dot(vY.xy, vY.xy), 1e-12)));
#endif
  vec3 nrm = normalize(cross(dFdx(vPos), dFdy(vPos)));
  float shade = 0.80 + 0.20 * abs(dot(nrm, uLight));
  if (!gl_FrontFacing) { outColor = vec4(KF_TONE * 0.85 * shade, 1.0); return; }
  vec2 w = kfFold(w0, cost);
  vec2 F = kfSum(w, cost);
  if (uMode == 1) { outColor = vec4(F, cost.xy); return; }
  vec3 col;
  if (uMode == 0) col = kfColor(F, dFdx(F), dFdy(F));
  else col = kfDebug(uMode, cost);
  outColor = vec4(col * shade, 1.0);
}
`;
