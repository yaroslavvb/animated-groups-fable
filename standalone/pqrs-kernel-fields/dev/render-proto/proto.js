// proto.js — the render prototype: a kernel field drawn per pixel through a fold and a fixed atom list.
// Address (all optional):  #data=3333-g&fold=A&list=touch&view=disc&mode=direct&dbg=0&size=640&dpr=2&rho=3&labels=4
//                           &cam=x,y,turn&red=1&alpha=1.6&kappa=7&bake=512&az=55&el=16&zoom=1&G=12
//   gen    1: the fold is made in the page by kf-group.mjs from the four home cone points (not read from the file)
//   G      cells a side of the grid that sorts the atoms (1: one list for the whole home tile)
//   data   a file of data/ (made by S/design/render/gen-data.mjs)      fold   A | B | C: three folds of that one state
//   list   touch (the tiles that touch the home tile) | full (every element within 2 R + delta)
//   view   disc (the Pattern pane) | solid (the Surface pane)          mode   direct | bake (field to a texture, then lookup)
//   dbg    0 picture, 2 scans of the fold, 3 atoms in reach, 4 which element folded the pixel
//   cam    the view's middle as a point of the pair frame's disc (2222: plane), and a turn;  red=0: the camera is not brought home
// window.kf: { ready, draw(), set(obj), time(frames), readField(), info } for the scripts in S/design/render/.
import { KF_CORE, DISC_VS, discFS, bakeFS, SOLID_VS, solidFS } from './kf-glsl.js';
import * as K from './kf-cpu.mjs';
import { groupH, groupE } from './kf-group.mjs';

const q = new URLSearchParams(location.hash.slice(1));
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
const opt = {
  data: q.get('data') || '3333-g', fold: q.get('fold') || 'A', list: q.get('list') || 'touch', view: q.get('view') || 'disc',
  mode: q.get('mode') || 'direct', dbg: num('dbg', 0), size: num('size', 640), dpr: num('dpr', window.devicePixelRatio || 1),
  rho: num('rho', 3.0), labels: num('labels', 4), G: num('G', 12), cam: (q.get('cam') || '0,0,0').split(',').map(Number), red: num('red', 1),
  alpha: num('alpha', K.DEFAULT_PARAMS.alpha), kappa: num('kappa', K.DEFAULT_PARAMS.kappa), bake: num('bake', 512),
  bakeFmt: num('bakeFmt', 16), az: num('az', 55), el: num('el', 16), zoom: num('zoom', 1), rmax: num('rmax', 0.9975), aspect: num('aspect', 1), gen: num('gen', 0),
};

const canvas = document.getElementById('c');
const say = (t) => { document.getElementById('note').textContent = t; };
const gl = canvas.getContext('webgl2', { alpha: true, antialias: opt.view === 'solid', premultipliedAlpha: true, preserveDrawingBuffer: true });

function program(vs, fs) {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n')); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}

const S = { D: null, fold: null, flat: false, progs: {}, dataTex: null, bakeTex: null, bakeFbo: null, floatFbo: null, mesh: null, info: {} };

/** Everything the shader reads, from (data, fold, parameters): no state is kept between frames. */
function uniformsOf() {
  const f = S.fold, flat = S.flat;
  const nScan = flat ? 0 : opt.list === 'full' ? f.elements.length : f.nTouch;
  const once2 = flat ? 0 : opt.list === 'full' ? f.onceFull2 : f.onceTouch2;
  const labels = Math.min(opt.labels, f.orders.length);
  const D = K.buildData(S.D.kind, f, { rho: opt.rho, G: opt.G, labels });
  const lab = new Float32Array(24);
  for (let i = 0; i < labels; i++) { lab[3 * i] = K.DEFAULT_PARAMS.amp[i]; lab[3 * i + 1] = K.DEFAULT_PARAMS.phase[i]; lab[3 * i + 2] = f.orders[i]; }
  return { nScan, once2, D, labels, lab, kern: [opt.alpha, opt.kappa, opt.rho, D.S2] };
}

function setCore(P, U) {
  const f = S.fold;
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.dataTex);
  gl.uniform1i(P.u.uData, 0);
  if (!S.flat) { gl.uniform1i(P.u.uNFold, U.nScan); gl.uniform3f(P.u.uFoldK, f.in2, U.once2, f.eps); }
  else { gl.uniformMatrix2fv(P.u.uLatB, false, [f.B[0], f.B[2], f.B[1], f.B[3]]); gl.uniformMatrix2fv(P.u.uLatBinv, false, [f.Binv[0], f.Binv[2], f.Binv[1], f.Binv[3]]); }
  gl.uniform4fv(P.u.uGrid, U.D.grid);
  gl.uniform2i(P.u.uGridN, U.D.G, U.D.head0);
  gl.uniform3fv(P.u.uLab, U.lab);
  gl.uniform4fv(P.u.uKern, U.kern);
  gl.uniform2f(P.u.uMix, K.DEFAULT_PARAMS.a0, K.DEFAULT_PARAMS.a1);
}

/** The camera: fold frame <- view. The view's middle shows the pair-frame point opt.cam[0..1], turned by opt.cam[2]. */
function cameraOf() {
  const f = S.fold, [x, y, turn] = opt.cam;
  if (S.flat) {
    // view p (units) -> pair frame z = e^(i turn) p + (x, y) -> fold frame w = e^(i f.turn) (z - c)
    const t = turn + f.turn, a = [Math.cos(t), Math.sin(t)];
    const dx = x - f.c[0], dy = y - f.c[1], c = Math.cos(f.turn), s = Math.sin(f.turn);
    return [a[0], a[1], c * dx - s * dy, s * dx + c * dy];
  }
  // pair frame <- view: slide the middle to (x, y), after a turn;  fold frame <- pair frame: f.Cpsu
  let cam = K.smul(f.Cpsu, K.smul(K.sfrom0([x, y]), K.srot(turn)));
  if (opt.red) cam = K.reduceCamera({ elements: f.elements.slice(0, f.nTouch) }, cam);
  return cam;
}

function ensureProg(name, vs, fs) { if (!S.progs[name]) S.progs[name] = program(vs, fs); return S.progs[name]; }

function uploadData(U) {
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.dataTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, U.D.rows, 0, gl.RGBA, gl.FLOAT, U.D.data);
}

function bakePass(U) {
  const f = S.fold, n = opt.bake;
  const P = ensureProg('bake' + S.flat, DISC_VS, bakeFS(S.flat));
  if (opt.bakeFmt === 32) { gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear'); }
  if (!S.bakeTex || S.bakeN !== n) {
    S.bakeTex = gl.createTexture(); S.bakeN = n;
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, S.bakeTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, opt.bakeFmt === 32 ? gl.RGBA32F : gl.RGBA16F, n, n);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    S.bakeFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.bakeFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, S.bakeTex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('RGBA16F is not renderable here');
  }
  // the square holds the home ball (the home tile lies inside it), with two texels to spare for the bilinear tap
  const half = S.flat ? f.R * (1 + 4 / n) : Math.tanh((f.R + f.margin / 2) / 2) * (1 + 4 / n);
  gl.bindFramebuffer(gl.FRAMEBUFFER, S.bakeFbo);
  gl.viewport(0, 0, n, n);
  gl.useProgram(P.p); setCore(P, U);
  gl.uniform3f(P.u.uBakeK, 1, half, n);
  gl.bindVertexArray(S.quad); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return half;
}

function drawDisc(target = null, mode = opt.dbg) {
  const U = uniformsOf();
  uploadData(U);
  const W = canvas.width, H = canvas.height;
  let half = 0;
  if (opt.mode === 'bake') { if (S.skipBake && S.bakeHalf) half = S.bakeHalf; else half = S.bakeHalf = bakePass(U); }
  const P = ensureProg('disc' + S.flat, DISC_VS, discFS(S.flat));
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(P.p); setCore(P, U);
  // the pane's layout: hyperbolic R = 0.94 half the smaller side; 2222: pixels per unit as pattern-ext.js lay()
  const halfPx = Math.min(W, H) / 2;
  const R = S.flat ? halfPx / (Math.min(3.1, Math.max(2.1, halfPx / opt.dpr / 88)) * Math.SQRT2) * opt.zoom : 0.94 * halfPx;
  gl.uniform4f(P.u.uGeom, W / 2, H / 2, R, opt.rmax);
  gl.uniform4fv(P.u.uCam, cameraOf());
  gl.uniform1i(P.u.uMode, mode);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, S.bakeTex);
  gl.uniform1i(P.u.uBake, 1);
  gl.uniform3f(P.u.uBakeK, opt.mode === 'bake' ? 1 : 0, half || 1, opt.bake);
  gl.disable(gl.DEPTH_TEST);
  if (S.flat) { gl.bindVertexArray(S.quad); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  else { // a polygon round the disc: the corners of the square are never shaded
    const n = 96, rad = (R + 2) / Math.cos(Math.PI / n), v = new Float32Array(2 * (n + 2));
    for (let i = 0; i <= n; i++) { v[2 * (i + 1)] = rad * Math.cos(2 * Math.PI * i / n) / (W / 2); v[2 * (i + 1) + 1] = rad * Math.sin(2 * Math.PI * i / n) / (H / 2); }
    gl.bindVertexArray(S.fan); gl.bindBuffer(gl.ARRAY_BUFFER, S.fanBuf); gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLE_FAN, 0, n + 2);
  }
  S.info.layout = { W, H, R };
}

// ---- the solid ----------------------------------------------------------------------------------------------------------
function buildMesh() {
  const m = S.D.mesh, f = S.fold;
  if (!m) throw new Error('this data file has no mesh');
  const nT = m.triangles.length / 3, pos = new Float32Array(9 * nT), y = new Float32Array(9 * nT);
  for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) {
    const v = m.triangles[3 * t + k], c = [m.corners[9 * t + 3 * k], m.corners[9 * t + 3 * k + 1], m.corners[9 * t + 3 * k + 2]];
    pos.set([m.positions[3 * v], m.positions[3 * v + 1], m.positions[3 * v + 2]], 9 * t + 3 * k);
    let yy;
    if (S.flat) { const x = c[0] - f.c[0], yv = c[1] - f.c[1], cs = Math.cos(f.turn), sn = Math.sin(f.turn); yy = [cs * x - sn * yv, sn * x + cs * yv, 1]; }
    else { const C = f.C; yy = [C[0] * c[0] + C[1] * c[1] + C[2] * c[2], C[3] * c[0] + C[4] * c[1] + C[5] * c[2], C[6] * c[0] + C[7] * c[1] + C[8] * c[2]]; }
    y.set(yy, 9 * t + 3 * k);
  }
  let reach = 0;
  if (!S.flat) for (let i = 2; i < y.length; i += 3) reach = Math.max(reach, Math.acosh(y[i]));
  S.info.meshReach = reach;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  for (const [loc, arr] of [[0, pos], [1, y]]) {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
  }
  S.mesh = { vao, n: 3 * nT, radius: m.radius };
}

function mat4mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[4 * k + r] * b[4 * c + k]; o[4 * c + r] = s; } return o; }
function drawSolid(target = null, mode = opt.dbg) {
  if (!S.mesh) buildMesh();
  const U = uniformsOf();
  uploadData(U);
  const P = ensureProg('solid' + S.flat, SOLID_VS, solidFS(S.flat));
  const W = canvas.width, H = canvas.height;
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
  gl.useProgram(P.p); setCore(P, U);
  // a turntable: z up, the eye at azimuth az and elevation el, an orthographic box that holds the solid
  const az = opt.az * Math.PI / 180, el = opt.el * Math.PI / 180, r = S.mesh.radius / opt.zoom;
  const e = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
  const rt = [-Math.sin(az), Math.cos(az), 0], up = [-Math.sin(el) * Math.cos(az), -Math.sin(el) * Math.sin(az), Math.cos(el)];
  const view = new Float32Array([rt[0], up[0], e[0], 0, rt[1], up[1], e[1], 0, rt[2], up[2], e[2], 0, 0, 0, 0, 1]);
  const asp = W / H, proj = new Float32Array([1 / (r * asp), 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -1 / (4 * r), 0, 0, 0, 0, 1]);
  gl.uniformMatrix4fv(P.u.uMVP, false, mat4mul(proj, view));
  gl.uniform3f(P.u.uLight, 0.35, -0.45, 0.82);
  gl.uniform1i(P.u.uMode, mode);
  gl.bindVertexArray(S.mesh.vao);
  gl.drawArrays(gl.TRIANGLES, 0, S.mesh.n);
}

function draw(target = null, mode = opt.dbg) { if (opt.view === 'solid') drawSolid(target, mode); else drawDisc(target, mode); }

/** Milliseconds per frame. Each draw is made to finish by reading one pixel back; after `warm` frames, `batches`
 *  batches of `frames` frames are timed and the best and the median batch are returned (a GPU that was idle
 *  speeds up over the first frames). With mode=bake, `lookup` is the frame without the bake (a camera move). */
function time(frames = 30, batches = 4, warm = 30) {
  const px = new Uint8Array(4);
  const run = (n, f) => { const t0 = performance.now(); for (let i = 0; i < n; i++) { f(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return (performance.now() - t0) / n; };
  run(warm, draw);
  const all = [];
  for (let b = 0; b < batches; b++) all.push(run(frames, draw));
  all.sort((x, y) => x - y);
  const out = { best: all[0], median: all[Math.floor(all.length / 2)] };
  if (opt.mode === 'bake' && opt.view !== 'solid') { S.skipBake = true; const l = []; for (let b = 0; b < batches; b++) l.push(run(frames, draw)); S.skipBake = false; l.sort((x, y) => x - y); out.lookup = l[0]; }
  return out;
}

/** Mean scans of the fold, candidate tests and atoms in reach per shaded pixel (from the float read-back). */
function costs() {
  const f = readField(), W = canvas.width;
  let n = 0, scans = 0, near = 0, cap = 0, smax = 0;
  for (let k = 0; k < f.length; k += 4) {
    if (f[k + 2] === 0 && f[k + 3] === 0 && f[k] === 0) continue;       // not shaded (outside the disc / off the solid)
    n++; if (f[k + 2] > 90) cap++; else { scans += f[k + 2]; smax = Math.max(smax, f[k + 2]); } near += f[k + 3];
  }
  void W;
  return { shaded: n, scans: scans / n, scansMax: smax, capped: cap, near: near / n };
}

/** The raw field of the whole canvas: Float32Array(4 W H) of (Re F, Im F, scans, atoms in reach), rows bottom-up. */
function readField() {
  const W = canvas.width, H = canvas.height;
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no EXT_color_buffer_float');
  if (!S.floatFbo || S.floatW !== W || S.floatH !== H) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, W, H);
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
    S.floatFbo = gl.createFramebuffer(); S.floatW = W; S.floatH = H;
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.floatFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  }
  draw(S.floatFbo, 1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, S.floatFbo);
  const out = new Float32Array(4 * W * H);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, out);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  draw();
  return out;
}

/**
 * A film: every frame's fold is made HERE from the frame's four home cone points (kf-group.mjs), drawn, and
 * compared with the frame before, pixel by pixel. Returns one row a frame: the mean and largest change (0..255,
 * the largest channel), the share of pixels changed by more than 8, the fold's bookkeeping (corners of the home
 * tile, touching elements, atoms listed), the engine's events, and the milliseconds the fold's data took.
 * keep: frame indices whose pictures are returned as PNG data URLs. only: draw just these frames.
 */
async function film(name, { keep = [], every = 1, only = null } = {}) {
  const Fm = await (await fetch('data/film-' + name + '.json')).json();
  S.D = { kind: Fm.kind, folds: {} }; S.flat = Fm.kind === 'E'; S.mesh = null;
  const W = canvas.width, H = canvas.height;
  let prev = null, cur = new Uint8Array(4 * W * H);
  const rows = [], pictures = {};
  for (let i = 0; i < Fm.frames.length; i += every) {
    if (only && !only.includes(i)) continue;                    // (only: these frames alone, each drawn from nothing)
    const fr = Fm.frames[i], t0 = performance.now();
    S.fold = S.flat ? groupE({ cone: [0, 1, 2, 3].map((f) => fr.slots[fr.feats.indexOf(f)]), rho: opt.rho })
      : groupH({ slots: fr.slots, orders: fr.orders, feats: fr.feats, rho: opt.rho });
    const tGroup = performance.now() - t0;
    draw();
    const tAll = performance.now() - t0;
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, cur);
    const row = { i, t: fr.t, events: fr.events, R: S.fold.R, corners: S.fold.corners || 0, nTouch: S.fold.nTouch || 0, atoms: S.fold.start[Math.min(opt.labels, S.fold.start.length - 1)], tGroup, tAll };
    if (prev) {
      let sum = 0, max = 0, over = 0, n = 0;
      for (let k = 0; k < cur.length; k += 4) {
        if (cur[k + 3] === 0 && prev[k + 3] === 0) continue;
        const d = Math.max(Math.abs(cur[k] - prev[k]), Math.abs(cur[k + 1] - prev[k + 1]), Math.abs(cur[k + 2] - prev[k + 2]));
        sum += d; n++; if (d > max) max = d; if (d > 8) over++;
      }
      row.mean = sum / n; row.max = max; row.changed = over / n;
    }
    rows.push(row);
    if (keep.includes(i)) pictures[i] = canvas.toDataURL('image/png');
    const t = prev || new Uint8Array(4 * W * H); prev = cur; cur = t;
  }
  return { name, kind: Fm.kind, what: Fm.what, from: Fm.from, to: Fm.to, rows, pictures };
}

/** A fold of the loaded state made here by kf-group.mjs from its four home cone points (and the stand-in seed);
 *  extra: { centre, turn } for another fold frame of the same state. */
function makeFold(extra = {}) {
  const D = S.D, perm = D.state.perm, wts = [0.47, 0.31, 0.22, 0.17];
  if (D.kind === 'E') {
    const tot = wts.reduce((a, b) => a + b, 0), sp = [0, 1].map((e) => D.cone.reduce((s, p, i) => s + wts[i] * p[e], 0) / tot);
    return groupE({ cone: D.cone, rho: 3.5, seeds: [{ p: sp, x: D.cone[0], n: 1 }], ...extra });
  }
  const v = [0, 1, 2].map((e) => D.cone.reduce((s, p, i) => s + wts[i] * p[e], 0)), n = Math.sqrt(v[2] * v[2] - v[0] * v[0] - v[1] * v[1]);
  return groupH({ slots: perm.map((f) => D.cone[f]), orders: perm.map((f) => D.orders[f]), feats: perm, rho: 3.5, seeds: [{ p: v.map((x) => x / n), x: D.cone[0], n: 1 }], ...extra });
}

async function init() {
  if (!gl) throw new Error('no WebGL2');
  canvas.style.width = opt.size * opt.aspect + 'px'; canvas.style.height = opt.size + 'px';
  canvas.width = Math.round(opt.size * opt.aspect * opt.dpr); canvas.height = Math.round(opt.size * opt.dpr);
  S.D = await (await fetch('data/' + opt.data + '.json')).json();
  S.flat = S.D.kind === 'E';
  if (opt.gen) { S.D.folds.G = makeFold(); opt.fold = 'G'; }
  S.fold = S.D.folds[opt.fold];
  S.dataTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.dataTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  S.quad = gl.createVertexArray(); gl.bindVertexArray(S.quad);
  const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  S.fan = gl.createVertexArray(); gl.bindVertexArray(S.fan);
  S.fanBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, S.fanBuf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  const U = uniformsOf();
  Object.assign(S.info, {
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    highp: { precision: hp.precision, rangeMin: hp.rangeMin, rangeMax: hp.rangeMax },
    floatTarget: !!gl.getExtension('EXT_color_buffer_float'), floatLinear: !!gl.getExtension('OES_texture_float_linear'),
    halfFloatTarget: !!gl.getExtension('EXT_color_buffer_half_float'), timerQuery: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
    maxFragUniformVectors: gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS), maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    canvas: [canvas.width, canvas.height], data: opt.data, fold: opt.fold, kind: S.D.kind,
    R: S.fold.R, nScan: U.nScan, labels: U.labels, atomsUsed: U.D.nAt, cells: U.D.cells, meanList: U.D.meanList, longestList: U.D.longest, texels: U.D.texels, opt,
  });
  draw();
  const err = gl.getError();
  if (err) throw new Error('GL error ' + err);
  say(`${opt.data} fold ${opt.fold} (${opt.list}) ${opt.view} ${opt.mode} · ${canvas.width}x${canvas.height} · scan ${U.nScan} · atoms ${U.D.nAt}, ${U.D.meanList.toFixed(1)} a cell (G ${U.D.G}) · ${S.info.renderer}`);
}

window.kf = {
  opt, S, K, draw, time, costs, readField, film, makeFold, info: S.info,
  set(o) { Object.assign(opt, o); if (o.fold) { S.fold = S.D.folds[opt.fold]; S.mesh = null; } draw(); },
  cameraOf, uniformsOf,
  ready: init().then(() => true, (e) => { say('ERROR ' + e.message); console.error(e); window.kf.error = String(e.message); return false; }),
};
