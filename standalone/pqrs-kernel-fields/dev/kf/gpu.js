// gpu.js — the field core's checks in a browser (driven by S/build/core/gpu-drive.mjs through tools/browser.mjs).
// window.kfTest: setup, stateOf, info, exact, twoFolds, film, time, picture. Every frame is drawn by src/kf/layer.js.
import { stateFor, withNumbers, activate, turnTwist, CARD_KEYS, keyOf } from '../../../pqrs-pillows/src/state.js';
import { layout } from '../../../pqrs-pillows/src/flips.js';
import { fieldData, evalField } from '../../src/kf/data.js';
import { createFieldLayer } from '../../src/kf/layer.js';
import { KF_GLSL, kfLocations, kfBind } from '../../src/kf/glsl.js';
import { colourOf } from '../../src/kf/colour.js';
import { DEFAULT_LOOK, normalizeLook } from '../../src/kf/params.js';

const canvas = document.getElementById('c');
const note = (t) => { document.getElementById('note').textContent = t; };
let layer = null, dprNow = 1;

/** A canvas of css W x H at a device pixel ratio, and a layer on it. */
function setup({ width = 444, height = 444, dpr = 2 } = {}) {
  canvas.style.width = width + 'px'; canvas.style.height = height + 'px';
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); dprNow = dpr;
  if (!layer) layer = createFieldLayer(canvas, { preserve: true });
  const gl = layer.gl, dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
  return { ok: layer.ok, error: layer.error, W: canvas.width, H: canvas.height, renderer: gl ? (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : null };
}

const I3 = () => new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const mul3 = (A, B) => { const C = new Float64Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]; return C; };
const boost = (c) => { const [x, y, z] = c, k = 1 / (1 + z); return new Float64Array([1 + x * x * k, x * y * k, x, x * y * k, 1 + y * y * k, y, x, y, z]); };
const shift = (c) => new Float64Array([1, 0, c[0], 0, 1, c[1], 0, 0, 1]);
const kindOf = (st) => (st.orders.every((n) => n === 2) ? 'E' : 'H');
/** The middle of the four home cone points (pair frame). */
function middleOf(st) {
  const L = layout(st), pts = [L.X(0), L.X(1), L.Y(0), L.Y(1)], s = [0, 1, 2].map((e) => pts.reduce((a, p) => a + p[e], 0) / 4);
  if (kindOf(st) === 'E') return [s[0], s[1], 1];
  const n = Math.sqrt(s[2] * s[2] - s[0] * s[0] - s[1] * s[1]); return [s[0] / n, s[1] / n, s[2] / n];
}
/** A camera whose view's middle is the pair-frame point c (default: the four home points' middle). */
function cameraFor(st, c = null, opts = {}) {
  const W = canvas.width, H = canvas.height, k = kindOf(st), m = c || middleOf(st);
  const R = k === 'E' ? Math.min(W, H) / 2 / (opts.half || 2.6) : Math.min(W, H) / 2 - 2;
  return { kind: k, Vinv: k === 'E' ? shift(m) : boost(m), cx: W / 2, cy: H / 2, R };
}

/** A state from a signature and a list of moves: ['press', key] | ['L', v] | ['tw', v] | ['turn', step]. T: old pair frame -> new. */
function stateOf(sig, moves = []) {
  let st = stateFor(sig), T = I3();
  for (const [what, v] of moves) {
    if (what === 'press') { const r = activate(st, v); st = r.state; T = mul3(new Float64Array(r.Q), T); }
    else if (what === 'L') st = withNumbers(st, { L: v });
    else if (what === 'tw') st = withNumbers(st, { tw: v });
    else if (what === 'turn') st = turnTwist(st, v);
  }
  return { st, T };
}

function info(sig, moves = [], look = DEFAULT_LOOK) {
  const { st } = stateOf(sig, moves), fd = fieldData(st, look);
  return { key: fd.key, kind: fd.kind, stats: fd.stats, card: keyOf(st), L: st.L, tw: st.tw };
}

/** The view point of pixel centre (i, j) (canvas rows top-down) as a model point of the view. */
function viewPoint(cam, i, j) {
  const wx = (i + 0.5 - cam.cx) / cam.R, wy = (cam.cy - (j + 0.5)) / cam.R;
  if (cam.kind === 'E') return [wx, wy, 1];
  const r2 = wx * wx + wy * wy; if (r2 >= 1) return null;
  const s = 2 / (1 - r2); return [s * wx, s * wy, (1 + r2) / (1 - r2)];
}
const apply3 = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2], M[3] * p[0] + M[4] * p[1] + M[5] * p[2], M[6] * p[0] + M[7] * p[1] + M[8] * p[2]];

/** (b) the GPU field through a float target against the float64 evalField, every `step`-th pixel, by rings of disc radius. */
function exact(sig, moves = [], { look = DEFAULT_LOOK, step = 3, centre = null, fold = null } = {}) {
  const { st } = stateOf(sig, moves), fd = fieldData(st, look, fold || {}), cam = cameraFor(st, centre);
  const t0 = performance.now(), raw = layer.readField(fd, look, cam), tGpu = performance.now() - t0;
  const W = canvas.width, H = canvas.height, rings = [0.5, 0.8, 0.9, 0.95, 0.98, 0.985, 0.99, 0.9975, 2];
  const acc = rings.map(() => ({ n: 0, max: 0, ss: 0 }));
  let fss = 0, fn = 0;
  for (let j = 0; j < H; j += step) for (let i = 0; i < W; i += step) {
    const v = viewPoint(cam, i, j); if (!v) continue;
    const wx = (i + 0.5 - cam.cx) / cam.R, wy = (cam.cy - (j + 0.5)) / cam.R, rr = Math.hypot(wx, wy);
    if (cam.kind === 'H' && rr > 0.9975) continue;          // the shader clamps there; the rim is paper anyway
    const ref = evalField(fd, apply3(cam.Vinv, v)), o = 4 * ((H - 1 - j) * W + i), e = Math.hypot(raw[o] - ref[0], raw[o + 1] - ref[1]);
    const k = rings.findIndex((r) => (cam.kind === 'E' ? 0 : rr) < r);
    const a = acc[k]; a.n++; a.max = Math.max(a.max, e); a.ss += e * e;
    fss += ref[0] * ref[0] + ref[1] * ref[1]; fn++;
  }
  return { sig, moves, kind: cam.kind, W, H, tGpu, fieldRms: Math.sqrt(fss / fn), rings: acc.map((a, k) => ({ below: rings[k], n: a.n, max: a.max, rms: a.n ? Math.sqrt(a.ss / a.n) : 0 })) };
}

function pixels() {
  const gl = layer.gl, W = canvas.width, H = canvas.height, px = new Uint8Array(4 * W * H);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return px;
}
/** Per pixel the largest channel difference (both with alpha > 0); stats over the disc and its inner 0.85. */
function diffStats(a, b, cam) {
  const W = canvas.width, H = canvas.height;
  let sum = 0, n = 0, max = 0, over = 0, any = 0, sumIn = 0, nIn = 0, maxIn = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const o = 4 * (j * W + i);
    if (a[o + 3] === 0 && b[o + 3] === 0) continue;
    const d = Math.max(Math.abs(a[o] - b[o]), Math.abs(a[o + 1] - b[o + 1]), Math.abs(a[o + 2] - b[o + 2]), Math.abs(a[o + 3] - b[o + 3]));
    sum += d; n++; if (d > max) max = d; if (d > 8) over++; if (d > 0) any++;
    const rr = Math.hypot(i + 0.5 - cam.cx, (H - j - 0.5) - (H - cam.cy)) / cam.R;
    if (cam.kind === 'E' || rr < 0.85) { sumIn += d; nIn++; if (d > maxIn) maxIn = d; }
  }
  return { mean: sum / n, max, changed: over / n, any: any / n, meanIn: sumIn / Math.max(1, nIn), maxIn };
}

/** (b) two folds of one state, the same camera: the colour pixels compared. */
function twoFolds(sig, moves = [], { look = DEFAULT_LOOK, centreB = null, turnB = 0.7 } = {}) {
  const { st } = stateOf(sig, moves), cam = cameraFor(st);
  const fa = fieldData(st, look), fb = fieldData(st, look, { centre: centreB || (kindOf(st) === 'E' ? [0.31, -0.17] : [0.23, -0.11, Math.sqrt(1 + 0.23 * 0.23 + 0.11 * 0.11)]), turn: turnB });
  layer.draw(fa, look, cam); const A = pixels();
  layer.draw(fb, look, cam); const B = pixels();
  return { sig, moves, keyA: fa.key, keyB: fb.key, R: [fa.stats.cellRadius, fb.stats.cellRadius], ...diffStats(A, B, cam) };
}

/**
 * (c) a film: frames made as the page makes them. spec: { sig, pre: moves before, frames: [moves of each frame relative
 * to the state before], look }. The camera starts at the four home points' middle and is held in the moving card's pair
 * frame; a press carries it by Q (the page's view <- view . invQ). Returns one row a frame: the change against the frame
 * before, the engine's bookkeeping (cut, tri, tw), and ms.
 */
function film(spec) {
  const look = spec.look || DEFAULT_LOOK;
  let { st, T } = stateOf(spec.sig, spec.pre || []);
  const start = stateFor(spec.sig), cam = cameraFor(start);
  let Vinv = mul3(T, cam.Vinv);
  const rows = [];
  let prev = null;
  for (let i = 0; i < spec.frames.length; i++) {
    for (const [what, v] of spec.frames[i]) {
      if (what === 'press') { const r = activate(st, v); st = r.state; Vinv = mul3(new Float64Array(r.Q), Vinv); }
      else if (what === 'L') st = withNumbers(st, { L: v });
      else if (what === 'tw') st = withNumbers(st, { tw: v });
      else if (what === 'turn') st = turnTwist(st, v);
    }
    const t0 = performance.now(), fd = fieldData(st, look), t1 = performance.now();
    layer.draw(fd, look, { ...cam, Vinv });
    const px = pixels(), t2 = performance.now();
    const row = { i, card: keyOf(st), L: st.L, tw: st.tw, tri: st.tri ? [st.tri.k, st.tri.lo, st.tri.hi].join('.') : '', msData: t1 - t0, msAll: t2 - t0, R: fd.stats.cellRadius, atoms: fd.stats.atoms };
    if (prev) Object.assign(row, diffStats(prev, px, cam));
    rows.push(row); prev = px;
  }
  return { name: spec.name, sig: spec.sig, rows };
}

/** (d) ms a frame: each draw finished by a one-pixel read; best and median batch after a warm-up. */
function time(sig, moves = [], { look = DEFAULT_LOOK, frames = 20, batches = 4, warm = 10, withData = false } = {}) {
  const gl = layer.gl, px = new Uint8Array(4), { st } = stateOf(sig, moves), cam = cameraFor(st);
  let fd = fieldData(st, look), k = 0;
  const one = () => {
    if (withData) { fd = fieldData(withNumbers(st, { tw: Math.max(-0.5, Math.min(0.5, st.tw + 1e-4 * (++k % 97))) }), look); }
    layer.draw(fd, look, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  };
  for (let i = 0; i < warm; i++) one();
  const all = [];
  for (let b = 0; b < batches; b++) { const t0 = performance.now(); for (let i = 0; i < frames; i++) one(); all.push((performance.now() - t0) / frames); }
  all.sort((a, b) => a - b);
  return { sig, W: canvas.width, H: canvas.height, best: all[0], median: all[Math.floor(all.length / 2)], atoms: fd.stats.atoms, meanList: fd.stats.meanList };
}

/** (e) a picture of the layer's own pixels, as a PNG data URL. */
function picture(sig, moves = [], look = DEFAULT_LOOK) {
  const { st } = stateOf(sig, moves), fd = fieldData(st, look), cam = cameraFor(st);
  layer.draw(fd, normalizeLook(look), cam);
  return canvas.toDataURL('image/png');
}

/** The colour the CPU gives the field at a few pixels, against the GPU's pixels there (Print has no lines). */
function colourCheck(sig, moves = [], look = DEFAULT_LOOK, step = 37) {
  const { st } = stateOf(sig, moves), fd = fieldData(st, look), cam = cameraFor(st);
  layer.draw(fd, look, cam); const px = pixels(), W = canvas.width, H = canvas.height;
  let max = 0, n = 0;
  for (let j = 0; j < H; j += step) for (let i = 0; i < W; i += step) {
    const v = viewPoint(cam, i, j); if (!v) continue;
    const rr = Math.hypot((i + 0.5 - cam.cx) / cam.R, (cam.cy - (j + 0.5)) / cam.R); if (cam.kind === 'H' && rr > 0.98) continue;
    const c = colourOf(evalField(fd, apply3(cam.Vinv, v)), look), o = 4 * ((H - 1 - j) * W + i);
    for (let k = 0; k < 3; k++) max = Math.max(max, Math.abs(px[o + k] - 255 * c[k]));
    n++;
  }
  return { sig, n, max };
}


/**
 * kfField(vec3) (the Surface pane's entry: a model point of the PAIR frame, any scale) on the GPU against evalField:
 * a pixel's view point -> its hyperboloid vector in float32 -> Vinv (a uniform) -> kfField. Points within view-disc
 * radius 0.9 (3 hyperbolic units from the view's middle: the solid's reach is 2.3 to 2.9).
 */
let pairGL = null;
function exactPair(sig, moves = [], { look = DEFAULT_LOOK, size = 300, step = 3, rmax = 0.9 } = {}) {
  if (!pairGL) {
    const c = document.createElement('canvas'); c.width = size; c.height = size;
    const gl = c.getContext('webgl2'); gl.getExtension('EXT_color_buffer_float');
    const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nlayout(location = 0) in vec2 aP;\nvoid main() { gl_Position = vec4(aP, 0.0, 1.0); }\n'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#version 300 es\n${KF_GLSL}\nuniform mat3 uVinv;\nuniform vec3 uView;\nout vec4 o;\nvoid main() {\n  vec2 p = (gl_FragCoord.xy - uView.xy) / uView.z;\n  vec3 h;\n  if (kfFlat == 1) h = vec3(p, 1.0);\n  else { float r2 = dot(p, p); if (r2 >= ${(rmax * rmax).toFixed(6)}) { o = vec4(0.0); return; } h = vec3(2.0 * p, 1.0 + r2) / (1.0 - r2); }\n  vec2 F = kfField(uVinv * h);\n  o = vec4(F, 0.0, 1.0);\n}\n`));
    gl.bindAttribLocation(prog, 0, 'aP'); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, size, size);
    const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    pairGL = { gl, prog, fbo, vao, size, locs: kfLocations(gl, prog), vinv: gl.getUniformLocation(prog, 'uVinv'), view: gl.getUniformLocation(prog, 'uView') };
  }
  const { gl, prog, fbo, vao, locs } = pairGL, N = pairGL.size, { st } = stateOf(sig, moves), fd = fieldData(st, look);
  const k = kindOf(st), m = middleOf(st), Vinv = k === 'E' ? shift(m) : boost(m), R = k === 'E' ? N / 2 / 2.6 : N / 2 - 2, cx = N / 2, cy = N / 2;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, N, N); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(prog); kfBind(gl, locs, fd, look, 0);
  gl.uniformMatrix3fv(pairGL.vinv, false, new Float32Array([Vinv[0], Vinv[3], Vinv[6], Vinv[1], Vinv[4], Vinv[7], Vinv[2], Vinv[5], Vinv[8]]));
  gl.uniform3f(pairGL.view, cx, cy, R);
  gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3);
  const raw = new Float32Array(4 * N * N); gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, raw);
  let max = 0, ss = 0, n = 0, fss = 0;
  for (let j = 0; j < N; j += step) for (let i = 0; i < N; i += step) {
    const wx = (i + 0.5 - cx) / R, wy = (j + 0.5 - cy) / R, r2 = wx * wx + wy * wy;          // GL rows (bottom-up), as the shader
    if (k === 'H' && r2 >= rmax * rmax * 0.999) continue;
    const v = k === 'E' ? [wx, wy, 1] : [2 * wx / (1 - r2), 2 * wy / (1 - r2), (1 + r2) / (1 - r2)];
    const ref = evalField(fd, apply3(Vinv, v)), o = 4 * (j * N + i), e = Math.hypot(raw[o] - ref[0], raw[o + 1] - ref[1]);
    max = Math.max(max, e); ss += e * e; n++; fss += ref[0] * ref[0] + ref[1] * ref[1];
  }
  return { sig, n, max, rms: Math.sqrt(ss / n), fieldRms: Math.sqrt(fss / n) };
}

/** A press, then a redraw through the new card's pair frame (camera carried by Q): what would change on the screen. */
function pressRedraw(sig, moves = [], look = DEFAULT_LOOK) {
  const { st } = stateOf(sig, moves), cam = cameraFor(st), out = [];
  layer.draw(fieldData(st, look), look, cam); const A = pixels();
  for (const key of CARD_KEYS) {
    if (key === keyOf(st)) continue;
    const r = activate(st, key), Vinv = mul3(new Float64Array(r.Q), cam.Vinv);
    layer.draw(fieldData(r.state, look), look, { ...cam, Vinv }); const B = pixels();
    out.push({ key, ...diffStats(A, B, cam) });
  }
  return { sig, presses: out };
}

window.kfTest = { setup, info, exact, exactPair, pressRedraw, twoFolds, film, time, picture, colourCheck, CARD_KEYS };
note('ready');
window.kfReady = true;
