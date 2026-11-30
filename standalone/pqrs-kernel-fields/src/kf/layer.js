// layer.js — the Pattern pane's field layer: one WebGL2 canvas that draws the field of a state through a camera.
//
//   createFieldLayer(canvas, opts?) -> { ok, draw(fd, look, camera), clear(), dispose() }   (+ for checks: gl, readField)
//   camera = { kind, Vinv, cx, cy, R }
//     Vinv  Float64Array(9), row-major: a model point of the VIEW (H: hyperboloid; E: [x, y, 1]) -> a model point of
//           the fd's pair frame
//     cx, cy  device px of the disc's centre (E: of the view plane's origin), from the canvas's top-left, y down
//     R     device px of the disc's radius (E: device px per unit of the view plane)
//   Pixel (x, y) -> view point w = ((x + 0.5 - cx) / R, (cy - (y + 0.5)) / R) (y up) -> H: the disc point w of the
//   view, E: [w.x, w.y, 1] -> Vinv -> kfField -> kfColour. Outside the disc: transparent (antialiased over one pixel);
//   over the disc's last 1.5 % of radius the colour fades to the look's paper. Output premultiplied.
//   opts: { preserve } (preserveDrawingBuffer, for tests that read the canvas back)
//
// A frame is a pure function of (fd, look, camera): nothing is kept between frames but the program, the buffers and
// the data texture (re-uploaded only when the fd's state changes). The resolution never changes in time.
// On the CPU the camera is composed with the fd's fold frame in float64 and brought home by the group (the view's
// middle into the fold's home tile), so the shader's Moebius map stays small: the picture is the same (F is
// invariant), only float32 is spared.

import { KF_GLSL, kfLocations, kfBind, kfCreateTexture } from './glsl.js';
import { spinorOf, reduceSpinor } from './group.js';

const VS = `#version 300 es
layout(location = 0) in vec2 kfPos;
void main() { gl_Position = vec4(kfPos, 0.0, 1.0); }
`;

const FS = `#version 300 es
${KF_GLSL}
uniform vec4 kfView;
uniform vec4 kfCam;
uniform mat2 kfCamA;
uniform vec2 kfCamB;
uniform int kfOut;
out vec4 kfFrag;
void main() {
  vec2 p = (gl_FragCoord.xy - kfView.xy) / kfView.z;
  float edge = 1.0, fade = 0.0;
  vec2 w;
  if (kfFlat == 1) {
    w = kfCamA * p + kfCamB;
  } else {
    float rr = length(p);
    edge = clamp((1.0 - rr) * kfView.z + 0.5, 0.0, 1.0);
    fade = smoothstep(0.985, 1.0, rr);
    w = kfMob(kfCam, p * min(1.0, kfView.w / max(rr, 1e-9)));
  }
  vec2 F = kfFieldFold(w);
  if (kfOut == 1) { kfFrag = vec4(F, 0.0, 1.0); return; }
  vec3 col = mix(kfColour(F), kfPaper(), fade);
  kfFrag = vec4(col * edge, edge);
}
`;

const mul3 = (A, B) => {
  const C = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j];
  return C;
};

/** The camera's uniforms for an fd: H the spinor (fold frame <- view), brought home; E the affine map, its shift reduced. */
export function cameraUniforms(fd, camera) {
  const C = mul3(fd.toFold, camera.Vinv), fold = fd.geometry.fold;
  if (fd.kind === 'H') return { cam: reduceSpinor(fold, spinorOf(C)) };
  const z = C[8], A = [C[0] / z, C[1] / z, C[3] / z, C[4] / z];
  let b0 = C[2] / z, b1 = C[5] / z;
  const [i00, i01, i10, i11] = fold.Binv, [b00, b01, b10, b11] = fold.B;
  let t0 = i00 * b0 + i01 * b1, t1 = i10 * b0 + i11 * b1;
  t0 -= Math.round(t0); t1 -= Math.round(t1);
  b0 = b00 * t0 + b01 * t1; b1 = b10 * t0 + b11 * t1;
  return { A, b: [b0, b1] };
}

export function createFieldLayer(canvas, opts = {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: !!opts.preserve });
  const layer = { ok: false, gl, error: null };
  let prog = null, locs = null, extra = null, vao = null, buf = null, floatTarget = null;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const msg = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error('kf layer: ' + msg); }
    return s;
  }
  function init() {
    if (!gl) throw new Error('kf layer: no WebGL2');
    const hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!hp || hp.precision < 23) throw new Error('kf layer: highp float in fragment shaders has ' + (hp ? hp.precision : 0) + ' bits (23 wanted)');
    const vs = compile(gl.VERTEX_SHADER, VS), fs = compile(gl.FRAGMENT_SHADER, FS);
    prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'kfPos');
    gl.linkProgram(prog);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('kf layer: ' + gl.getProgramInfoLog(prog));
    locs = kfLocations(gl, prog);
    extra = { view: gl.getUniformLocation(prog, 'kfView'), cam: gl.getUniformLocation(prog, 'kfCam'), camA: gl.getUniformLocation(prog, 'kfCamA'), camB: gl.getUniformLocation(prog, 'kfCamB'), out: gl.getUniformLocation(prog, 'kfOut') };
    vao = gl.createVertexArray(); buf = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    kfCreateTexture(gl);
    layer.ok = true; layer.error = null;
  }
  try { init(); } catch (err) { layer.ok = false; layer.error = String(err.message || err); }

  /** The shape that is shaded: a 96-gon just round the disc (H), the whole canvas (E). */
  function geometry(fd, camera) {
    const W = canvas.width, H = canvas.height;
    if (fd.kind === 'E') return { verts: new Float32Array([-1, -1, 3, -1, -1, 3]), mode: gl.TRIANGLES, count: 3 };
    const n = 96, cx = camera.cx, cy = H - camera.cy, rad = (camera.R + 2) / Math.cos(Math.PI / n), v = new Float32Array(2 * (n + 2));
    v[0] = (2 * cx) / W - 1; v[1] = (2 * cy) / H - 1;
    for (let i = 0; i <= n; i++) { const a = (2 * Math.PI * i) / n; v[2 * (i + 1)] = (2 * (cx + rad * Math.cos(a))) / W - 1; v[2 * (i + 1) + 1] = (2 * (cy + rad * Math.sin(a))) / H - 1; }
    return { verts: v, mode: gl.TRIANGLE_FAN, count: n + 2 };
  }

  function render(fd, look, camera, target, out, px) {
    const W = canvas.width, H = canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    kfBind(gl, locs, fd, look, 0, px ? { px } : {});
    const cu = cameraUniforms(fd, camera);
    gl.uniform4f(extra.view, camera.cx, H - camera.cy, camera.R, 0.9975);
    if (fd.kind === 'H') gl.uniform4f(extra.cam, cu.cam[0], cu.cam[1], cu.cam[2], cu.cam[3]);
    else { gl.uniformMatrix2fv(extra.camA, false, new Float32Array([cu.A[0], cu.A[2], cu.A[1], cu.A[3]])); gl.uniform2f(extra.camB, cu.b[0], cu.b[1]); }
    gl.uniform1i(extra.out, out);
    const g = geometry(fd, camera);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, g.verts, gl.DYNAMIC_DRAW);
    gl.drawArrays(g.mode, 0, g.count);
    gl.bindVertexArray(null);
  }

  layer.draw = (fd, look, camera, o = {}) => {
    if (!layer.ok || !fd) return false;
    render(fd, look, camera, null, 0, o.px);
    return true;
  };
  layer.clear = () => { if (!gl) return; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); };
  /** For checks: the raw field of every pixel through a float target: Float32Array(4 W H) of (Re F, Im F, 0, 1), rows bottom-up. */
  layer.readField = (fd, look, camera) => {
    const W = canvas.width, H = canvas.height;
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('kf layer: no EXT_color_buffer_float');
    if (!floatTarget || floatTarget.W !== W || floatTarget.H !== H) {
      if (floatTarget) { gl.deleteFramebuffer(floatTarget.fbo); gl.deleteTexture(floatTarget.tex); }
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, W, H);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      floatTarget = { tex, fbo, W, H };
    }
    render(fd, look, camera, floatTarget.fbo, 1);
    const out = new Float32Array(4 * W * H);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  };
  layer.dispose = () => {
    if (!gl) return;
    if (prog) gl.deleteProgram(prog);
    if (buf) gl.deleteBuffer(buf);
    if (vao) gl.deleteVertexArray(vao);
    if (floatTarget) { gl.deleteFramebuffer(floatTarget.fbo); gl.deleteTexture(floatTarget.tex); }
    prog = null; layer.ok = false;
  };
  canvas.addEventListener?.('webglcontextlost', (e) => { e.preventDefault(); layer.ok = false; });
  canvas.addEventListener?.('webglcontextrestored', () => { floatTarget = null; try { init(); } catch (err) { layer.error = String(err.message || err); } });
  return layer;
}
