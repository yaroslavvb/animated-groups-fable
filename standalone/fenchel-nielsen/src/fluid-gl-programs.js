// fluid-gl-programs.js — Device detection, pure matrix/flow/octahedral math helpers,
// and WebGL2 program staging/compilation & FBO creation utilities for fluid-gl.js.

export function detectDevice() {
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const smallScreen = typeof screen !== 'undefined' && Math.min(screen.width || 9999, screen.height || 9999) <= 500;
  const smallViewport = typeof window !== 'undefined' && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500;
  const isPhone = smallScreen || (coarse && smallViewport);
  const isTouch = coarse || isPhone;
  return { isPhone, isTouch };
}

export function resolveMaxRenderArea(gpuClass, tier) {
  if (gpuClass === 'desktop_high') return tier === 0 ? 12.0e6 : 1.0e6;
  if (gpuClass === 'desktop_igpu') return tier === 0 ? 1.65e6 : 1.0e6;
  if (gpuClass === 'mobile_mid') return 1.45e6;
  return tier === 0 ? 1.45e6 : 0.95e6;
}

export function applyMat3H(M, p) {
  return [
    M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
    M[3] * p[0] + M[4] * p[1] + M[5] * p[2],
    M[6] * p[0] + M[7] * p[1] + M[8] * p[2],
  ];
}

export function toColMajor3(M, out) {
  out[0] = M[0]; out[1] = M[3]; out[2] = M[6];
  out[3] = M[1]; out[4] = M[4]; out[5] = M[7];
  out[6] = M[2]; out[7] = M[5]; out[8] = M[8];
  return out;
}

export function jsOctEncode(p) {
  const s = Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]);
  const invS = 1 / Math.max(1e-6, s);
  let ux = p[0] * invS;
  let uy = p[1] * invS;
  if (p[2] < 0) {
    const nx = (1 - Math.abs(uy)) * (ux >= 0 ? 1 : -1);
    const ny = (1 - Math.abs(ux)) * (uy >= 0 ? 1 : -1);
    ux = nx;
    uy = ny;
  }
  return [0.5 * ux + 0.5, 0.5 * uy + 0.5];
}

export function jsOctDecode(u, v) {
  const fx = u * 2 - 1;
  const fy = v * 2 - 1;
  let x = fx;
  let y = fy;
  const z = 1 - Math.abs(fx) - Math.abs(fy);
  if (z < 0) {
    const t = -z;
    x += x >= 0 ? -t : t;
    y += y >= 0 ? -t : t;
  }
  const invLen = 1 / Math.max(1e-12, Math.hypot(x, y, z));
  return [x * invLen, y * invLen, z * invLen];
}

export function jsOctBasis(p) {
  const d = Math.max(1e-4, 1 + p[2]);
  let e1x = 1 - (p[0] * p[0]) / d, e1y = -(p[0] * p[1]) / d, e1z = -p[0];
  let e2x = -(p[0] * p[1]) / d, e2y = 1 - (p[1] * p[1]) / d, e2z = -p[1];
  const l1 = Math.hypot(e1x, e1y, e1z) || 1;
  const l2 = Math.hypot(e2x, e2y, e2z) || 1;
  return [
    [e1x / l1, e1y / l1, e1z / l1],
    [e2x / l2, e2y / l2, e2z / l2],
  ];
}

export function det3(M) {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

export const DEFAULT_E_SYMS = [
  { M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1], det: 1 },
  { M: [-1, 0, 0, -1], t: [0, 0], A: [-1, 0, 0, -1], det: 1 },
];

export function buildFallbackBurst(domain) {
  if (!domain) return [];
  const palette = [
    [0.96, 0.34, 0.46],
    [0.18, 0.88, 0.78],
    [0.98, 0.74, 0.22],
    [0.54, 0.44, 0.98],
  ];
  if (domain.kind === 'E') {
    const r = domain.splatRadius || 0.14;
    const pts = domain.frieze
      ? [[0.22, 0.34], [0.76, 0.32], [0.35, 0.64], [0.68, 0.68]]
      : [[0.22, 0.28], [0.76, 0.22], [0.35, 0.65], [0.68, 0.74]];
    const vels = [[2.8, 3.6], [-3.4, 2.5], [3.2, -2.9], [-2.7, -3.5]];
    return pts.map((uv, i) => ({ kind: 'E', uv, v: vels[i], color: palette[i], radius: r }));
  }
  if (domain.kind === 'S') {
    const r = domain.splatRadius || 0.14;
    const p0raw = domain.p0 || [0.17, 0.31, 0.935];
    const p0Len = Math.hypot(p0raw[0], p0raw[1], p0raw[2]) || 1;
    const p0 = [p0raw[0] / p0Len, p0raw[1] / p0Len, p0raw[2] / p0Len];
    const [e1, e2] = jsOctBasis(p0);
    const rad = Math.min(0.28, r * 1.9);
    const ca = Math.cos(rad), sa = Math.sin(rad);
    const out = [];
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.35;
      const cx = Math.cos(a), sy = Math.sin(a);
      const tx = cx * e1[0] + sy * e2[0];
      const ty = cx * e1[1] + sy * e2[1];
      const tz = cx * e1[2] + sy * e2[2];
      const p = [ca * p0[0] + sa * tx, ca * p0[1] + sa * ty, ca * p0[2] + sa * tz];
      const bx = -sy * e1[0] + cx * e2[0];
      const by = -sy * e1[1] + cx * e2[1];
      const bz = -sy * e1[2] + cx * e2[2];
      // Project onto tangent plane of p so velocity is purely tangential on S^2.
      const dotP = bx * p[0] + by * p[1] + bz * p[2];
      const vx = (bx - dotP * p[0]) * 4.0;
      const vy = (by - dotP * p[1]) * 4.0;
      const vz = (bz - dotP * p[2]) * 4.0;
      const sp = { p, v: [vx, vy, vz] };
      out.push({ kind: 'S', splats: [sp], copies: [sp], color: palette[i], radius: r });
    }
    return out;
  }
  const r = domain.splatRadius || 0.14;
  const rad = Math.min(0.28, (domain.rBox || 0.9) * 0.22);
  const out = [];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.35;
    const x = rad * Math.cos(a);
    const y = rad * Math.sin(a);
    const r2 = x * x + y * y;
    const k = 1 / Math.max(1e-6, 1 - r2);
    const q = [2 * x * k, 2 * y * k, (1 + r2) * k];
    const v = [-4.2 * Math.sin(a), 4.2 * Math.cos(a)];
    out.push({ kind: 'H', copies: [{ q, v }], color: palette[i], radius: r });
  }
  return out;
}

export function invO21Mul(M, B, out = null) {
  // M^{-1} = J M^T J for any M in O^+(2,1) (det = +1 or -1); S = M^{-1} * B is in SO^+(2,1).
  const i0 = M[0], i1 = M[3], i2 = -M[6];
  const i3 = M[1], i4 = M[4], i5 = -M[7];
  const i6 = -M[2], i7 = -M[5], i8 = M[8];
  const dst = out || new Array(9);
  dst[0] = i0 * B[0] + i1 * B[3] + i2 * B[6];
  dst[1] = i0 * B[1] + i1 * B[4] + i2 * B[7];
  dst[2] = i0 * B[2] + i1 * B[5] + i2 * B[8];
  dst[3] = i3 * B[0] + i4 * B[3] + i5 * B[6];
  dst[4] = i3 * B[1] + i4 * B[4] + i5 * B[7];
  dst[5] = i3 * B[2] + i4 * B[5] + i5 * B[8];
  dst[6] = i6 * B[0] + i7 * B[3] + i8 * B[6];
  dst[7] = i6 * B[1] + i7 * B[4] + i8 * B[7];
  dst[8] = i6 * B[2] + i7 * B[5] + i8 * B[8];
  return dst;
}

export function fillFlowTapMatsH(outBuf, X, tau0, tau1, taps, isUhp, cosA, sinA) {
  const dt = (tau1 - tau0) / taps;
  const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
  const delta = br * br + bi * bi - k * k;
  for (let j = 0; j < taps; j++) {
    const tau = tau0 + (j + 0.5) * dt;
    const d = delta * tau * tau;
    let c, s;
    if (d > 1e-7) { const th = Math.sqrt(d); c = Math.cosh(th); s = Math.sinh(th) / th; }
    else if (d < -1e-7) { const th = Math.sqrt(-d); c = Math.cos(th); s = Math.sin(th) / th; }
    else { c = 1 + 0.5 * d; s = 1 + d / 6; }
    s *= tau;
    const g0 = c, g1 = s * k, g2 = s * br, g3 = s * bi;
    const o = j * 4;
    if (isUhp) {
      const pr = cosA * g2 - sinA * g3;
      const pi = sinA * g2 + cosA * g3;
      outBuf[o] = g0 + pi;
      outBuf[o + 1] = pr + g1;
      outBuf[o + 2] = pr - g1;
      outBuf[o + 3] = g0 - pi;
    } else {
      outBuf[o] = g0;
      outBuf[o + 1] = g1;
      outBuf[o + 2] = g2;
      outBuf[o + 3] = g3;
    }
  }
}

const uhpProbeScratch = new Float64Array(8);

export function uhpFlowTravelPx(G, W, H, X, open) {
  const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
  const d = (br * br + bi * bi - k * k) * open * open;
  let c, s;
  if (d > 1e-7) { const th = Math.sqrt(d); c = Math.cosh(th); s = Math.sinh(th) / th; }
  else if (d < -1e-7) { const th = Math.sqrt(-d); c = Math.cos(th); s = Math.sin(th) / th; }
  else { c = 1 + 0.5 * d; s = 1 + d / 6; }
  s *= open;
  const pr = G.cosA * (s * br) - G.sinA * (s * bi);
  const pi = G.sinA * (s * br) + G.cosA * (s * bi);
  const m0 = c + pi, m1 = pr + s * k, m2 = pr - s * k, m3 = c - pi;
  const uSpan = W / (2 * G.S), vTop = Math.max(0.2, (G.y0 - 4) / G.S);
  uhpProbeScratch[0] = 0;             uhpProbeScratch[1] = Math.min(1, 0.5 * vTop);
  uhpProbeScratch[2] = 0;             uhpProbeScratch[3] = 0.9 * vTop;
  uhpProbeScratch[4] = -0.85 * uSpan; uhpProbeScratch[5] = 0.85 * vTop;
  uhpProbeScratch[6] = 0.85 * uSpan;  uhpProbeScratch[7] = 0.85 * vTop;
  let best = 0;
  for (let i = 0; i < 8; i += 2) {
    const u = uhpProbeScratch[i], v = uhpProbeScratch[i + 1];
    const dr = m2 * u + m3, di = m2 * v, den = dr * dr + di * di;
    if (!(den > 1e-12)) continue;
    const nr = m0 * u + m1;
    const dist = Math.hypot((nr * dr + m0 * v * di) / den - u, v / den - v) * G.S;
    if (dist > best && Number.isFinite(dist)) best = dist;
  }
  return best;
}

export function stageProgramSpec(gl, [vsSrc, fsSrc, uboOpts = false]) {
  const usesWallUbo = typeof uboOpts === 'boolean' ? uboOpts : !!(uboOpts && uboOpts.wall);
  const usesSplatUbo = !!(uboOpts && typeof uboOpts === 'object' && uboOpts.splat);
  const prog = gl.createProgram();
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  return { prog, vs, fs, usesWallUbo, usesSplatUbo };
}

export function finalizeStagedProgram(gl, st) {
  const { prog, vs, fs, usesWallUbo, usesSplatUbo } = st;
  const linked = gl.getProgramParameter(prog, gl.LINK_STATUS);
  if (!linked) {
    const vsOk = gl.getShaderParameter(vs, gl.COMPILE_STATUS);
    const fsOk = gl.getShaderParameter(fs, gl.COMPILE_STATUS);
    const msg = !vsOk ? (gl.getShaderInfoLog(vs) || 'vs compile error')
      : !fsOk ? (gl.getShaderInfoLog(fs) || 'fs compile error')
      : (gl.getProgramInfoLog(prog) || 'link error');
    throw new Error(msg);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  st.vs = null;
  st.fs = null;
  if (usesWallUbo) {
    const idx = gl.getUniformBlockIndex(prog, 'WallBlock');
    if (idx !== gl.INVALID_INDEX && idx !== undefined) gl.uniformBlockBinding(prog, idx, 0);
  }
  if (usesSplatUbo) {
    const idx = gl.getUniformBlockIndex(prog, 'SplatBlock');
    if (idx !== gl.INVALID_INDEX && idx !== undefined) gl.uniformBlockBinding(prog, idx, 1);
  }
  const u = {};
  const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(prog, i);
    if (!info) continue;
    const base = info.name.replace(/\[0\]$/, '');
    u[base] = gl.getUniformLocation(prog, info.name);
    if (info.name !== base) u[info.name] = u[base];
  }
  return { prog, u };
}

export function cleanupStagedPrograms(gl, staged) {
  if (!staged) return;
  for (const st of staged) {
    if (!st) continue;
    if (st.vs) { try { gl.deleteShader(st.vs); } catch { /* ignore */ } }
    if (st.fs) { try { gl.deleteShader(st.fs); } catch { /* ignore */ } }
    if (st.prog) { try { gl.deleteProgram(st.prog); } catch { /* ignore */ } }
  }
}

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

export function compileProgram(gl, vsSrc, fsSrc, uboOpts = false) {
  return compileProgramBatch(gl, [[vsSrc, fsSrc, uboOpts]])[0];
}

export function probeFormat(gl, internalFormat, format, type, filter) {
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
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.deleteFramebuffer(fbo);
  gl.deleteTexture(tex);
  return ok;
}

export function createFbo(gl, w, h, internalFormat, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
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

export function createDoubleFbo(gl, w, h, internalFormat, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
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
