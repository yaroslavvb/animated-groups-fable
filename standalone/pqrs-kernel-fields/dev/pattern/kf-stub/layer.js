// STAND-IN for src/kf/layer.js (dev/pattern only): createFieldLayer(canvas) -> { ok, draw(fd, look, camera), clear(),
// dispose() } with the fixed interface's camera: { kind, Vinv (a VIEW model point -> a model point of fd's pair frame),
// cx, cy (device px of the disc centre / plane origin from the canvas's top-left, y down), R (device px of the disc's
// radius; E: device px per unit) }. Pixel (x, y) -> w = ((x + 0.5 - cx) / R, (cy - (y + 0.5)) / R) -> Vinv -> fold ->
// sum -> colour. The fold and sum are the render prototype's KF_CORE; the camera goes to the shader as ONE spinor
// (fold frame <- view, brought home on the CPU), as the render design asks. Transparent outside the disc; the rim
// fades to paper over the last 1.5 % of the radius. The canvas's buffer size is the caller's (never changed here).
import { KF_CORE } from '../../render-proto/kf-glsl.js';
import * as K from '../../render-proto/kf-cpu.mjs';
import { so21ToPSU } from '../../../../two-features-two-handles/src/handles.js';
import { normalizeLook, PALETTES } from './params.js';

const VS = `#version 300 es
layout(location = 0) in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;
const FS = (flat) => `#version 300 es
${flat ? '#define KF_FLAT 1' : ''}
${KF_CORE}
uniform vec4 uGeom;     // cx, cy (device px from the top-left, y down), R, buffer height
uniform vec4 uCam;      // H: spinor fold frame <- view;  E: w = a p + b
uniform vec3 uPaper;
uniform vec3 uInk[4];
out vec4 outColor;
float sstep(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
vec3 kfColour(vec2 F) {
  float m = length(F), p = atan(F.y, F.x) / 6.2831853 + 0.5;
  float t = fract(p) * 4.0, fi = floor(t), f = sstep(0.0, 1.0, t - fi);
  int i = int(fi) % 4;
  vec3 ink = mix(uInk[i], uInk[(i + 1) % 4], f);
  float a = (0.10 + 0.86 * sstep(0.06, 0.34, m)) * tanh(4.0 * m);
  return mix(uPaper, ink, a);
}
void main() {
  vec2 p = vec2(gl_FragCoord.x - uGeom.x, uGeom.y - (uGeom.w - gl_FragCoord.y)) / uGeom.z;
  vec3 cost = vec3(0.0);
#ifdef KF_FLAT
  float edge = 1.0, fade = 0.0;
  vec2 w0 = cmul(uCam.xy, p) + uCam.zw;
#else
  float rr = length(p);
  vec2 pc = p * min(1.0, 0.9975 / max(rr, 1e-9));
  float edge = clamp((1.0 - rr) * uGeom.z + 0.5, 0.0, 1.0);
  float fade = sstep(0.985, 1.0, rr);
  vec2 w0 = kfMob(uCam, pc);
#endif
  vec2 F = kfSum(kfFold(w0, cost), cost);
  vec3 col = mix(kfColour(F), uPaper, fade);
  outColor = vec4(col * edge, edge);
}
`;

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const mul3 = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[3 * r + c] = A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c]; return o; };

export function createFieldLayer(canvas, opts = {}) {
  let gl = null;
  try { gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: !!opts.preserve }); } catch (err) { gl = null; }
  if (!gl) return { ok: false, draw() {}, clear() {}, dispose() {} };
  const progs = {};
  const program = (flat) => {
    if (progs[flat]) return progs[flat];
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FS(flat)));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, a.name); }
    return (progs[flat] = { p, u });
  };
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const vao = gl.createVertexArray(), buf = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  let uploaded = null;
  const stats = { draws: 0, uploads: 0 };
  function draw(fd, look, cam) {
    if (!fd || !cam) return;
    const flat = fd.kind === 'E', P = program(flat), U = fd.uniforms, L = normalizeLook(look), W = canvas.width, H = canvas.height;
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    if (uploaded !== fd.tex.data) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, fd.tex.height, 0, gl.RGBA, gl.FLOAT, fd.tex.data); uploaded = fd.tex.data; stats.uploads++; }
    gl.uniform1i(P.u.uData, 0);
    if (!flat) { gl.uniform1i(P.u.uNFold, U.nFold); gl.uniform3f(P.u.uFoldK, U.foldK[0], U.foldK[1], U.foldK[2]); }
    else { const B = U.latB, Bi = U.latBinv; gl.uniformMatrix2fv(P.u.uLatB, false, [B[0], B[2], B[1], B[3]]); gl.uniformMatrix2fv(P.u.uLatBinv, false, [Bi[0], Bi[2], Bi[1], Bi[3]]); }
    gl.uniform4fv(P.u.uGrid, U.grid); gl.uniform2i(P.u.uGridN, U.gridN[0], U.gridN[1]);
    gl.uniform3fv(P.u.uLab, U.lab); gl.uniform4fv(P.u.uKern, U.kern); gl.uniform2f(P.u.uMix, U.mix[0], U.mix[1]);
    const pal = PALETTES[L.style].find((q) => q.key === L.palette);
    gl.uniform3fv(P.u.uPaper, rgbOf(pal.paper)); gl.uniform3fv(P.u.uInk, pal.inks.flatMap(rgbOf));
    gl.uniform4f(P.u.uGeom, cam.cx, cam.cy, cam.R, H);
    // the camera: fold frame <- view, one spinor (H) or w = a p + b (E), made in float64
    const M = mul3(fd.toFold, cam.Vinv);
    let c;
    if (flat) c = [M[0], M[3], M[2], M[5]];
    else { c = so21ToPSU(M, false).slice(0, 4); c = K.reduceCamera({ elements: fd._fold.elements.slice(0, fd._fold.nTouch) }, c); }
    gl.uniform4f(P.u.uCam, c[0], c[1], c[2], c[3]);
    let v;
    if (flat) v = new Float32Array([-1, -1, 3, -1, -1, 3]);
    else {
      const n = 96, rad = (cam.R + 2) / Math.cos(Math.PI / n), cxN = (2 * cam.cx) / W - 1, cyN = 1 - (2 * cam.cy) / H;
      v = new Float32Array(2 * (n + 2)); v[0] = cxN; v[1] = cyN;
      for (let i = 0; i <= n; i++) { v[2 * (i + 1)] = cxN + (2 * rad * Math.cos((2 * Math.PI * i) / n)) / W; v[2 * (i + 1) + 1] = cyN + (2 * rad * Math.sin((2 * Math.PI * i) / n)) / H; }
    }
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    gl.disable(gl.BLEND);
    gl.drawArrays(flat ? gl.TRIANGLES : gl.TRIANGLE_FAN, 0, flat ? 3 : 98);
    stats.draws++;
  }
  return {
    ok: true, stats,
    draw,
    clear() { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); },
    dispose() { gl.deleteTexture(tex); for (const k of Object.keys(progs)) gl.deleteProgram(progs[k].p); },
  };
}
