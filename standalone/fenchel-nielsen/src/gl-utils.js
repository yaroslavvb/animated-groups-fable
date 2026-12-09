// gl-utils.js — Shared WebGL2 shader/program compilation, FBO management, and GLSL snippets.

/** Fullscreen triangle vertex shader using gl_VertexID (zero VBO needed). */
export const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

/** sRGB <-> linear color conversion GLSL helpers. */
export const SRGB_GLSL = `
vec3 srgbToLin(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(hi, lo, lessThanEqual(c, vec3(0.04045)));
}
vec3 linToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = 12.92 * c;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return clamp(mix(hi, lo, lessThanEqual(c, vec3(0.0031308))), 0.0, 1.0);
}`;

/** Smooth hyperbolic outer-boundary fade GLSL helper matching chain-gl-shaders.js. */
export const HYP_EDGE_FADE_GLSL = `
float hypEdgeFade() {
  if (uChart == 1 || uChart == 3 || !(uFadeZ.y > uFadeZ.x)) return 1.0;
  vec2 dd = (vCssPos - uCenter) / max(1.0, uRpx);
  float r2 = min(dot(dd, dd), 0.999999);
  float z = uChart == 2 ? inversesqrt(max(1e-6, 1.0 - r2)) : (1.0 + r2) / max(1e-6, 1.0 - r2);
  return 1.0 - smoothstep(uFadeZ.x, uFadeZ.y, z);
}`;

function deleteShaderSafe(gl, shader) {
  if (!gl || !shader || typeof gl.deleteShader !== 'function') return;
  try { gl.deleteShader(shader); } catch { /* ignore */ }
}

function deleteProgramSafe(gl, prog) {
  if (!gl || !prog || typeof gl.deleteProgram !== 'function') return;
  try { gl.deleteProgram(prog); } catch { /* ignore */ }
}

function formatError(label, msg) {
  return label ? `${label}: ${msg}` : msg;
}

/**
 * Compile a single WebGL2 shader stage, guarding optional mock methods.
 */
export function compileShader(gl, type, src, label = '') {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error(formatError(label, 'createShader failed'));
  }
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (typeof gl.getShaderParameter === 'function' && !gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = typeof gl.getShaderInfoLog === 'function' ? gl.getShaderInfoLog(shader) : '';
    deleteShaderSafe(gl, shader);
    throw new Error(formatError(label, log || 'shader compile error'));
  }
  return shader;
}

/**
 * Compile (if given source strings) and link a WebGL2 program, returning the WebGLProgram.
 */
export function linkProgram(gl, vsOrSrc, fsOrSrc, label = '') {
  const ownsVs = typeof vsOrSrc === 'string';
  const ownsFs = typeof fsOrSrc === 'string';
  const prog = gl.createProgram();
  if (!prog) {
    throw new Error(formatError(label, 'createProgram failed'));
  }
  let vs = ownsVs ? null : vsOrSrc;
  let fs = ownsFs ? null : fsOrSrc;
  try {
    if (ownsVs) {
      vs = gl.createShader(gl.VERTEX_SHADER);
      if (!vs) throw new Error(formatError(label, 'createShader(VERTEX_SHADER) failed'));
      gl.shaderSource(vs, vsOrSrc);
      gl.compileShader(vs);
    }
    if (ownsFs) {
      fs = gl.createShader(gl.FRAGMENT_SHADER);
      if (!fs) throw new Error(formatError(label, 'createShader(FRAGMENT_SHADER) failed'));
      gl.shaderSource(fs, fsOrSrc);
      gl.compileShader(fs);
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (typeof gl.getProgramParameter === 'function' && !gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const vsOk = typeof gl.getShaderParameter === 'function' ? gl.getShaderParameter(vs, gl.COMPILE_STATUS) : true;
      const fsOk = typeof gl.getShaderParameter === 'function' ? gl.getShaderParameter(fs, gl.COMPILE_STATUS) : true;
      const msg = !vsOk
        ? ((typeof gl.getShaderInfoLog === 'function' && gl.getShaderInfoLog(vs)) || 'vs compile error')
        : !fsOk
          ? ((typeof gl.getShaderInfoLog === 'function' && gl.getShaderInfoLog(fs)) || 'fs compile error')
          : ((typeof gl.getProgramInfoLog === 'function' && gl.getProgramInfoLog(prog)) || 'link error');
      throw new Error(formatError(label, msg));
    }
    if (ownsVs) deleteShaderSafe(gl, vs);
    if (ownsFs) deleteShaderSafe(gl, fs);
    return prog;
  } catch (err) {
    if (ownsVs) deleteShaderSafe(gl, vs);
    if (ownsFs) deleteShaderSafe(gl, fs);
    deleteProgramSafe(gl, prog);
    throw err;
  }
}

/**
 * Compile and link a WebGL2 program from vertex and fragment source strings.
 */
export function createProgram(gl, vsSrc, fsSrc, label = '') {
  return linkProgram(gl, vsSrc, fsSrc, label);
}

/**
 * Stage a [vsSrc, fsSrc, uboOpts] program spec for parallel shader compilation.
 */
export function stageProgramSpec(gl, [vsSrc, fsSrc, uboOpts = false]) {
  const usesWallUbo = typeof uboOpts === 'boolean' ? uboOpts : !!(uboOpts && uboOpts.wall);
  const usesSplatUbo = !!(uboOpts && typeof uboOpts === 'object' && uboOpts.splat);
  const label = (uboOpts && typeof uboOpts === 'object' && uboOpts.label) ? uboOpts.label : '';
  const prog = gl.createProgram();
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!prog || !vs || !fs) {
    deleteShaderSafe(gl, vs);
    deleteShaderSafe(gl, fs);
    deleteProgramSafe(gl, prog);
    throw new Error(formatError(label, 'createProgram/createShader failed'));
  }
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  return { prog, vs, fs, usesWallUbo, usesSplatUbo, label };
}

/**
 * Finalize a staged program: verify link/compile status, delete intermediate shaders,
 * bind UBOs if configured, and collect active uniform locations into `{ prog, u }`.
 */
export function finalizeStagedProgram(gl, st) {
  const { prog, vs, fs, usesWallUbo, usesSplatUbo, label } = st;
  const linked = typeof gl.getProgramParameter === 'function'
    ? gl.getProgramParameter(prog, gl.LINK_STATUS)
    : true;
  if (!linked) {
    const vsOk = typeof gl.getShaderParameter === 'function' ? gl.getShaderParameter(vs, gl.COMPILE_STATUS) : true;
    const fsOk = typeof gl.getShaderParameter === 'function' ? gl.getShaderParameter(fs, gl.COMPILE_STATUS) : true;
    const msg = !vsOk
      ? ((typeof gl.getShaderInfoLog === 'function' && gl.getShaderInfoLog(vs)) || 'vs compile error')
      : !fsOk
        ? ((typeof gl.getShaderInfoLog === 'function' && gl.getShaderInfoLog(fs)) || 'fs compile error')
        : ((typeof gl.getProgramInfoLog === 'function' && gl.getProgramInfoLog(prog)) || 'link error');
    throw new Error(formatError(label, msg));
  }
  deleteShaderSafe(gl, vs);
  deleteShaderSafe(gl, fs);
  st.vs = null;
  st.fs = null;
  if (usesWallUbo && typeof gl.getUniformBlockIndex === 'function' && typeof gl.uniformBlockBinding === 'function') {
    const idx = gl.getUniformBlockIndex(prog, 'WallBlock');
    if (idx !== gl.INVALID_INDEX && idx !== undefined) gl.uniformBlockBinding(prog, idx, 0);
  }
  if (usesSplatUbo && typeof gl.getUniformBlockIndex === 'function' && typeof gl.uniformBlockBinding === 'function') {
    const idx = gl.getUniformBlockIndex(prog, 'SplatBlock');
    if (idx !== gl.INVALID_INDEX && idx !== undefined) gl.uniformBlockBinding(prog, idx, 1);
  }
  const u = {};
  const count = typeof gl.getProgramParameter === 'function'
    ? (gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) || 0)
    : 0;
  if (typeof gl.getActiveUniform === 'function' && typeof gl.getUniformLocation === 'function') {
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (!info) continue;
      const base = info.name.replace(/\[0\]$/, '');
      u[base] = gl.getUniformLocation(prog, info.name);
      if (info.name !== base) u[info.name] = u[base];
    }
  }
  return { prog, u };
}

/**
 * Clean up any staged shaders and programs after a batch failure or cancellation.
 */
export function cleanupStagedPrograms(gl, staged) {
  if (!staged || !gl) return;
  for (const st of staged) {
    if (!st) continue;
    deleteShaderSafe(gl, st.vs);
    deleteShaderSafe(gl, st.fs);
    deleteProgramSafe(gl, st.prog);
  }
}

/**
 * Compile and finalize a batch of `[vsSrc, fsSrc, uboOpts]` specs in two passes
 * so drivers with parallel shader compile can process all shaders concurrently.
 */
export function compileProgramBatch(gl, specs) {
  const staged = specs.map((spec) => stageProgramSpec(gl, spec));
  const out = [];
  try {
    for (let s = 0; s < staged.length; s++) {
      out.push(finalizeStagedProgram(gl, staged[s]));
    }
  } catch (err) {
    cleanupStagedPrograms(gl, staged);
    throw err;
  }
  return out;
}

/**
 * Compile a program and collect its uniform locations into `{ prog, u }`.
 */
export function compileProgramWithUniforms(gl, vsSrc, fsSrc, opts = false) {
  const uboOpts = typeof opts === 'string' ? { label: opts } : opts;
  return compileProgramBatch(gl, [[vsSrc, fsSrc, uboOpts]])[0];
}

/**
 * Compatibility alias for `compileProgramWithUniforms(gl, vsSrc, fsSrc, uboOpts)`.
 */
export function compileProgram(gl, vsSrc, fsSrc, uboOpts = false) {
  return compileProgramBatch(gl, [[vsSrc, fsSrc, uboOpts]])[0];
}

/**
 * Probe whether a 2D texture internalFormat/format/type/filter is FBO-complete.
 */
export function probeFormat(gl, internalFormat, format, type, filter = gl.LINEAR) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, format, type, null);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = typeof gl.checkFramebufferStatus === 'function'
    ? gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
    : true;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  if (typeof gl.deleteFramebuffer === 'function') { try { gl.deleteFramebuffer(fbo); } catch { /* ignore */ } }
  if (typeof gl.deleteTexture === 'function') { try { gl.deleteTexture(tex); } catch { /* ignore */ } }
  return ok;
}

/**
 * Create a single 2D color-attachment FBO cleared to transparent black.
 */
export function createFbo(gl, w, h, internalFormat, format, type, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) {
  const wrapS = Array.isArray(wrap) ? wrap[0] : wrap;
  const wrapT = Array.isArray(wrap) ? wrap[1] : wrap;
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return {
    tex,
    fbo,
    w,
    h,
    attach(unit) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      return unit;
    },
  };
}

/**
 * Create a ping-pong pair of FBOs with `.read`, `.write`, and `.swap()`.
 */
export function createDoubleFbo(gl, w, h, internalFormat, format, type, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) {
  let a = createFbo(gl, w, h, internalFormat, format, type, filter, wrap);
  let b = createFbo(gl, w, h, internalFormat, format, type, filter, wrap);
  return {
    w,
    h,
    get read() { return a; },
    get write() { return b; },
    swap() { const t = a; a = b; b = t; },
  };
}

/**
 * Delete a single FBO created by `createFbo`, guarding missing methods or null entries.
 */
export function deleteFbo(gl, fbo) {
  if (!gl || !fbo) return;
  if (fbo.fbo && typeof gl.deleteFramebuffer === 'function') {
    try { gl.deleteFramebuffer(fbo.fbo); } catch { /* ignore */ }
  }
  if (fbo.tex && typeof gl.deleteTexture === 'function') {
    try { gl.deleteTexture(fbo.tex); } catch { /* ignore */ }
  }
}

/**
 * Delete both halves of a ping-pong FBO created by `createDoubleFbo`.
 */
export function deleteDoubleFbo(gl, dbl) {
  if (!gl || !dbl) return;
  const r = dbl.read;
  const w = dbl.write;
  deleteFbo(gl, r);
  if (w && w !== r) deleteFbo(gl, w);
}
