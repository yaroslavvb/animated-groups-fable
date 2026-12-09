// fluid-sphere-gl.js — Dedicated sphere-first WebGL2 cubemap Navier-Stokes fluid solver
// and renderer for S^2 and all finite spherical orbifolds G subset O(3).
//
// Stores 3D extrinsic tangent velocity v in T_p S^2 subset R^3 on seamless hardware-filtered
// RGBA16F cubemaps (zero poles, zero chart singularities, zero Christoffel terms), uses
// isotropic 4-point geodesic stencils everywhere on S^2, solves pressure on the full sphere
// via damped Jacobi (no mirror-copy freeze), and enforces orbifold symmetry G via GPU-baked
// per-face fold LUTs with exact mirror/cone stabilizer projection.
//
// Performance architecture:
//   - WebGL2 MRT (fluid.sphereMrt): attaches all 6 cubemap faces to COLOR_ATTACHMENT0..5 of a
//     single framebuffer (or 2x3 faces when MAX_DRAW_BUFFERS is 3..5, falling back cleanly to 6x1
//     when MRT/2D_ARRAY is absent) and stores fold LUTs in a 6-layer TEXTURE_2D_ARRAY, reducing
//     6 separate FBO binds + draws per pass down to 1.
//   - Pass fusion (fluid.fusePasses): fuses syncVel into advectVel, syncDye into advectDye, and
//     macCormack + seep + syncDye into a single 512x512 dye pass, plus dense 8-packet/64-copy
//     splat batching.

import { defineFlag, flag } from './flags.js';
import { readGlRenderer, classifyGpu } from './governor.js';
import { sphereChartGeom, createPeirceLut, PEIRCE_TILE, PEIRCE_PERIOD } from './sphere-chart.js';
import { resolveViscosityTuning } from './fluid-quality.js';
import {
  MAX_SPHERE_SPLAT_COPIES,
  MAX_SPHERE_SPLAT_BATCH,
  MAX_SPHERE_BATCH_COPIES,
  MAX_SPHERE_GROUP,
  QUAD_VS,
  SPHERE_DISPLAY_VS,
  buildFaceShader,
  BAKE_FOLD_SPEC,
  BAKE_FOLD_DYE_SPEC,
  SPLAT_VEL_SPEC,
  SPLAT_DYE_SPEC,
  SYNC_VEL_SPEC,
  SYNC_DYE_SPEC,
  CURL_SPEC,
  VORTICITY_SPEC,
  DIVERGENCE_SPEC,
  PRESSURE_SPEC,
  GRAD_SUB_SPEC,
  ADVECT_VEL_SPEC,
  ADVECT_DYE_SPEC,
  MACCORMACK_DYE_SPEC,
  SEEP_DYE_SPEC,
  BAKE_FOLD_FS,
  BAKE_FOLD_DYE_FS,
  SPLAT_VEL_FS,
  SPLAT_DYE_FS,
  SYNC_VEL_FS,
  SYNC_DYE_FS,
  CURL_FS,
  VORTICITY_FS,
  DIVERGENCE_FS,
  PRESSURE_FS,
  GRAD_SUB_FS,
  ADVECT_VEL_FS,
  ADVECT_DYE_FS,
  MACCORMACK_DYE_FS,
  SEEP_DYE_FS,
  DISPLAY_FS,
  SPHERE_FLUID_SHADERS,
  TENT_PASS1_FS,
  TENT_PASS2_FS,
  buildSphereMrtShader,
} from './fluid-sphere-shaders.js';

export {
  MAX_SPHERE_SPLAT_COPIES,
  MAX_SPHERE_SPLAT_BATCH,
  MAX_SPHERE_BATCH_COPIES,
  MAX_SPHERE_GROUP,
  SPHERE_FLUID_SHADERS,
  buildSphereMrtShader,
};

defineFlag('fluid.sphereMrt', true, { desc: 'Render all 6 sphere cubemap faces in 1 WebGL2 MRT drawBuffers pass instead of 6 separate FBO binds' });
defineFlag('fluid.sphereDyeMrt', 0, { type: 'number', desc: 'Override MRT width (0=auto, 1, 3, or 6) for 512x512 sphere dye passes' });
defineFlag('fluid.fusePasses', true, { desc: 'Fuse clearP and fold-LUT symmetry sync passes into simulation shaders' });

export const SPHERE_SIM_RES_DESKTOP = 96;
export const SPHERE_SIM_RES_PHONE = 64;
export const SPHERE_DYE_RES_DESKTOP = 512;
export const SPHERE_DYE_RES_PHONE = 256;

const PRESSURE_OMEGA = 0.85;

/** Pure JS reference of GLES 3.0 cubemap face direction for unit tests and verification. */
export function cubeDirJS(face, u, v) {
  const sx = u * 2 - 1;
  const sy = v * 2 - 1;
  let x, y, z;
  if (face === 0) { x = 1; y = -sy; z = -sx; }
  else if (face === 1) { x = -1; y = -sy; z = sx; }
  else if (face === 2) { x = sx; y = 1; z = sy; }
  else if (face === 3) { x = sx; y = -1; z = -sy; }
  else if (face === 4) { x = sx; y = -sy; z = 1; }
  else { x = -sx; y = -sy; z = -1; }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function det3(M) {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

function toColMajor3(M, out) {
  out[0] = M[0]; out[1] = M[3]; out[2] = M[6];
  out[3] = M[1]; out[4] = M[4]; out[5] = M[7];
  out[6] = M[2]; out[7] = M[5]; out[8] = M[8];
  return out;
}

function mul3(A, B) {
  return [
    A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
    A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
    A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
  ];
}

function expSO3(ux, uy, uz, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const t = 1 - c;
  return [
    c + t * ux * ux, t * ux * uy - s * uz, t * ux * uz + s * uy,
    t * uy * ux + s * uz, c + t * uy * uy, t * uy * uz - s * ux,
    t * uz * ux - s * uy, t * uz * uy + s * ux, c + t * uz * uz,
  ];
}

function chooseSphereFluidTentPlan(travelPx, lowBlur = false) {
  if (!(travelPx >= 0.35)) return null;
  if (lowBlur) {
    const n1 = travelPx >= 14 ? 7 : 5;
    return { n1, n2: n1 + 1 };
  }
  let n1 = 5;
  if (travelPx >= 18) n1 = 9;
  else if (travelPx >= 9) n1 = 8;
  else if (travelPx >= 4) n1 = 6;
  return { n1, n2: n1 + 1 };
}

export function createSphereFluidGL(gl, { isPhone = false, isTouch = false, gpuClass = undefined, highResTouch = undefined, emptyVao = null, perf = null } = {}) {
  const BASE_SIM_RES = isPhone ? SPHERE_SIM_RES_PHONE : SPHERE_SIM_RES_DESKTOP;
  let SIM_RES = BASE_SIM_RES;
  const BASE_DYE_RES = isPhone ? SPHERE_DYE_RES_PHONE : SPHERE_DYE_RES_DESKTOP;
  let DYE_RES = BASE_DYE_RES;
  const maxTextureSize = typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined
    ? (Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0)
    : 0;
  const glGpuClass = gpuClass || classifyGpu(readGlRenderer(gl), { isPhone, isTouch: isTouch || isPhone, maxTextureSize }).gpuClass;
  const parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');
  const isHighResTouch = highResTouch !== undefined
    ? !!highResTouch
    : !!(isTouch && !isPhone && (
      typeof window === 'undefined'
      || ((window.innerWidth || 1024) * (window.innerHeight || 1024) * Math.min(2, window.devicePixelRatio || 1) ** 2 > 2e6)
    ));
  const PRESSURE_ITERS = isPhone ? 12 : (isHighResTouch ? 10 : 14);

  let perfHooks = perf || null;
  let lastFbo = null;
  let lastBlurStats = null;

  const splatQBuf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);
  const splatV3Buf = new Float32Array(MAX_SPHERE_BATCH_COPIES * 3);
  const pktRangeBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 4);
  const pktColorBuf = new Float32Array(MAX_SPHERE_SPLAT_BATCH * 3);
  const mat3Scratch = new Float32Array(9);

  function countPass() {
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  function compileProgram(vsSrc, fsSrc) {
    return compileProgramBatch([[vsSrc, fsSrc]])[0];
  }

  function stageProgramBatch(specs) {
    return specs.map(([vsSrc, fsSrc]) => {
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
      return { prog, vs, fs };
    });
  }

  function linkStagedItem(st) {
    const { prog, vs, fs } = st;
    const linked = gl.getProgramParameter(prog, gl.LINK_STATUS);
    if (!linked) {
      const vsOk = gl.getShaderParameter(vs, gl.COMPILE_STATUS);
      const fsOk = gl.getShaderParameter(fs, gl.COMPILE_STATUS);
      const msg = !vsOk ? (gl.getShaderInfoLog(vs) || 'sphere vs compile error')
        : !fsOk ? (gl.getShaderInfoLog(fs) || 'sphere fs compile error')
        : (gl.getProgramInfoLog(prog) || 'sphere link error');
      throw new Error(msg);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    st.vs = null;
    st.fs = null;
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

  function cleanupStagedBatch(staged) {
    if (!staged) return;
    for (const st of staged) {
      if (!st) continue;
      if (st.vs) { try { gl.deleteShader(st.vs); } catch { /* ignore */ } }
      if (st.fs) { try { gl.deleteShader(st.fs); } catch { /* ignore */ } }
      if (st.prog) { try { gl.deleteProgram(st.prog); } catch { /* ignore */ } }
    }
  }

  // 2-pass parallel batch compiler: submits all compileShader + attachShader + linkProgram calls before
  // querying LINK_STATUS so ANGLE/Metal compiles all shaders concurrently across CPU cores.
  function compileProgramBatch(specs) {
    const staged = stageProgramBatch(specs);
    const out = [];
    try {
      for (let s = 0; s < staged.length; s++) {
        out.push(linkStagedItem(staged[s]));
      }
    } catch (err) {
      cleanupStagedBatch(staged);
      throw err;
    }
    return out;
  }

  function probeCubeFormat(internalFormat, format, type, filter) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    for (let face = 0; face < 6; face++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, internalFormat, 4, 4, 0, format, type, null);
    }
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return ok;
  }

  function probe2DFormat(internalFormat, format, type, filter) {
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

  function probeCubeMrt(facesPerPass, fmt) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    for (let face = 0; face < 6; face++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, fmt.internal, 4, 4, 0, fmt.format, fmt.type, null);
    }
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const bufs = [];
    for (let k = 0; k < facesPerPass; k++) {
      const att = gl.COLOR_ATTACHMENT0 + k;
      gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_CUBE_MAP_POSITIVE_X + k, tex, 0);
      bufs.push(att);
    }
    gl.drawBuffers(bufs);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return ok;
  }

  function probeArrayMrt(facesPerPass, fmt) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, fmt.internal, 4, 4, 6, 0, fmt.format, fmt.type, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const bufs = [];
    for (let k = 0; k < facesPerPass; k++) {
      const att = gl.COLOR_ATTACHMENT0 + k;
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, att, tex, 0, k);
      bufs.push(att);
    }
    gl.drawBuffers(bufs);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return ok;
  }

  const rgba16f = probeCubeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
  const r16f = rgba16f && probeCubeFormat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR);
  const rgba32f2D = probe2DFormat(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
  const rgba16f2D = probe2DFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);
  const r16f2D = rgba16f2D && probe2DFormat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.NEAREST);

  const vecFmt = rgba16f
    ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }
    : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR };
  const scalarFmt = r16f
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, filter: gl.LINEAR }
    : vecFmt;
  const scalarNearestFmt = r16f
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, filter: gl.NEAREST }
    : { ...vecFmt, filter: gl.NEAREST };
  // Keep 32-bit exact mirror normals on tiny 96x96x6 foldSim (884 KB), while packing 512x512x6 foldDye
  // (integer group index 0..511, exact in FP16) into R16F (3.1 MB instead of 25.2 MB — 8x less DRAM traffic!).
  const foldSimFmt = rgba32f2D
    ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT }
    : rgba16f2D
      ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
      : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
  const foldDyeFmt = r16f2D
    ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT }
    : foldSimFmt;

  // Probe WebGL2 MRT capability (6 faces in 1 pass when >= 6, else 2x3 when >= 3, else 6x1 fallback).
  // Decouple one-time fold-LUT baking width (RGBA32F x 6 = 96 B/px exceeds 64 B/px tile memory on
  // Apple7/M1/iPad/iPhone Metal GPUs!) from per-frame sim MRT width (RGBA16F x 6 = 48 B/px <= 64 B/px).
  let hwMrtWidth = 1;
  let foldSimArrMrtW = 1;
  let foldDyeArrMrtW = 1;
  const hasMrtApi = typeof gl.drawBuffers === 'function'
    && typeof gl.getParameter === 'function'
    && typeof gl.texImage3D === 'function'
    && typeof gl.framebufferTextureLayer === 'function'
    && gl.TEXTURE_2D_ARRAY !== undefined
    && gl.MAX_DRAW_BUFFERS !== undefined
    && gl.MAX_COLOR_ATTACHMENTS !== undefined;
  if (hasMrtApi) {
    const maxDraw = gl.getParameter(gl.MAX_DRAW_BUFFERS) || 0;
    const maxAtt = gl.getParameter(gl.MAX_COLOR_ATTACHMENTS) || 0;
    const cap = Math.min(maxDraw, maxAtt);
    const probeArrWidth = (fmt, maxW) => {
      if (maxW >= 6 && probeArrayMrt(6, fmt)) return 6;
      if (maxW >= 3 && probeArrayMrt(3, fmt)) return 3;
      if (probeArrayMrt(1, fmt)) return 1;
      return 0;
    };
    if (cap >= 6 && probeCubeMrt(6, vecFmt) && probeCubeMrt(6, scalarFmt)) {
      const fsW = probeArrWidth(foldSimFmt, 6);
      const fdW = probeArrWidth(foldDyeFmt, 6);
      if (fsW > 0 && fdW > 0) {
        hwMrtWidth = 6;
        foldSimArrMrtW = fsW;
        foldDyeArrMrtW = fdW;
      }
    }
    if (hwMrtWidth === 1 && cap >= 3 && probeCubeMrt(3, vecFmt) && probeCubeMrt(3, scalarFmt)) {
      const fsW = probeArrWidth(foldSimFmt, 3);
      const fdW = probeArrWidth(foldDyeFmt, 3);
      if (fsW > 0 && fdW > 0) {
        hwMrtWidth = 3;
        foldSimArrMrtW = fsW;
        foldDyeArrMrtW = fdW;
      }
    }
  }

  function currentMrtWidth() {
    return (hwMrtWidth > 1 && flag('fluid.sphereMrt') !== false) ? hwMrtWidth : 1;
  }

  function currentDyeMrtWidth(simMrtW = currentMrtWidth()) {
    if (simMrtW === 1) return 1;
    const ov = Number(flag('fluid.sphereDyeMrt')) || 0;
    if (ov === 1) return 1;
    if (ov === 3 && hwMrtWidth >= 3) return 3;
    if (ov === 6 && hwMrtWidth >= 6) return 6;
    // On TBDR GPUs (Apple Metal, Mali, PowerVR), 3x RGBA16F = 24 B/px fits in the fast 32 B/px tile tier
    // (6x RGBA16F = 48 B/px spills tile memory & doubles register pressure at 512x512).
    return simMrtW === 6 ? 3 : simMrtW;
  }

  function createCubeFbo(res, fmt, alsoMrt3 = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (gl.TEXTURE_WRAP_R !== undefined) {
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    }
    // Allocate all 6 faces before attaching/clearing FBOs so the cubemap is cube-complete.
    for (let face = 0; face < 6; face++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, fmt.internal, res, res, 0, fmt.format, fmt.type, null);
    }
    const fbos = new Array(6);
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, res, res);
    for (let face = 0; face < 6; face++) {
      const target = gl.TEXTURE_CUBE_MAP_POSITIVE_X + face;
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, target, tex, 0);
      if (hwMrtWidth === 1) gl.clear(gl.COLOR_BUFFER_BIT);
      fbos[face] = fbo;
    }
    let mrtFbos = null;
    if (hwMrtWidth > 1) {
      const passes = 6 / hwMrtWidth;
      mrtFbos = new Array(passes);
      for (let p = 0; p < passes; p++) {
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        const bufs = [];
        for (let k = 0; k < hwMrtWidth; k++) {
          const att = gl.COLOR_ATTACHMENT0 + k;
          gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_CUBE_MAP_POSITIVE_X + p * hwMrtWidth + k, tex, 0);
          bufs.push(att);
        }
        gl.drawBuffers(bufs);
        gl.clear(gl.COLOR_BUFFER_BIT);
        mrtFbos[p] = fbo;
      }
    }
    let mrt3Fbos = null;
    if (alsoMrt3 && hwMrtWidth === 6) {
      mrt3Fbos = new Array(2);
      for (let p = 0; p < 2; p++) {
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        const bufs = [];
        for (let k = 0; k < 3; k++) {
          const att = gl.COLOR_ATTACHMENT0 + k;
          gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_CUBE_MAP_POSITIVE_X + p * 3 + k, tex, 0);
          bufs.push(att);
        }
        gl.drawBuffers(bufs);
        mrt3Fbos[p] = fbo;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    return {
      tex,
      fbos,
      mrtFbos,
      mrt3Fbos,
      res,
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
        return unit;
      },
    };
  }

  function createDoubleCubeFbo(res, fmt, alsoMrt3 = false) {
    let a = createCubeFbo(res, fmt, alsoMrt3);
    let b = createCubeFbo(res, fmt, alsoMrt3);
    return {
      res,
      get read() { return a; },
      get write() { return b; },
      swap() { const t = a; a = b; b = t; },
    };
  }

  function createFace2DFbos(res, fmt) {
    const faces = new Array(6);
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, res, res);
    for (let face = 0; face < 6; face++) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, res, res, 0, fmt.format, fmt.type, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      faces[face] = {
        tex,
        fbo,
        res,
        attach(unit) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          return unit;
        },
      };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return faces;
  }

  function createFaceArrayFbo(res, fmt, bakeMrtW = hwMrtWidth) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, fmt.internal, res, res, 6, 0, fmt.format, fmt.type, null);
    const passes = 6 / bakeMrtW;
    const mrtFbos = new Array(passes);
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, res, res);
    for (let p = 0; p < passes; p++) {
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      const bufs = [];
      for (let k = 0; k < bakeMrtW; k++) {
        const att = gl.COLOR_ATTACHMENT0 + k;
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, att, tex, 0, p * bakeMrtW + k);
        bufs.push(att);
      }
      gl.drawBuffers(bufs);
      gl.clear(gl.COLOR_BUFFER_BIT);
      mrtFbos[p] = fbo;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    return {
      tex,
      mrtFbos,
      bakeMrtW,
      res,
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
        return unit;
      },
    };
  }

  const formatName = rgba16f ? (r16f ? 'R16F/RGBA16F' : 'RGBA16F') : 'RGBA8';

  const simProgSets = { 1: null, 3: null, 6: null };
  const dyeProgSets = { 1: null, 3: null, 6: null };
  const extraBakeFoldProgs = { 1: null, 3: null, 6: null };
  const extraBakeFoldDyeProgs = { 1: null, 3: null, 6: null };
  function getBakeFoldProg(w) {
    if (simProgSets[w] && simProgSets[w].bakeFoldP) return simProgSets[w].bakeFoldP;
    if (!extraBakeFoldProgs[w]) {
      extraBakeFoldProgs[w] = compileProgram(QUAD_VS, w === 1 ? BAKE_FOLD_FS : buildFaceShader(BAKE_FOLD_SPEC, w));
    }
    return extraBakeFoldProgs[w];
  }
  function getBakeFoldDyeProg(w) {
    if (!extraBakeFoldDyeProgs[w]) {
      extraBakeFoldDyeProgs[w] = compileProgram(QUAD_VS, w === 1 ? BAKE_FOLD_DYE_FS : buildFaceShader(BAKE_FOLD_DYE_SPEC, w));
    }
    return extraBakeFoldDyeProgs[w];
  }
  function makeSimSetFromCompiled(w, progs) {
    const set = {
      bakeFoldP: progs[0],
      splatVelP: progs[1],
      syncVelP: progs[2],
      curlP: progs[3],
      vorticityP: progs[4],
      divP: progs[5],
      pressureP: progs[6],
      gradSubP: progs[7],
      advectVelP: progs[8],
    };
    simProgSets[w] = set;
    return set;
  }
  function makeDyeSetFromCompiled(w, progs) {
    let _syncDyeP = null;
    let _seepDyeP = null;
    const set = {
      splatDyeP: progs[0],
      advectDyeP: progs[1],
      macCormackDyeP: progs[2],
      get syncDyeP() {
        if (!_syncDyeP) _syncDyeP = compileProgram(QUAD_VS, w === 1 ? SYNC_DYE_FS : buildFaceShader(SYNC_DYE_SPEC, w));
        return _syncDyeP;
      },
      get seepDyeP() {
        if (!_seepDyeP) _seepDyeP = compileProgram(QUAD_VS, w === 1 ? SEEP_DYE_FS : buildFaceShader(SEEP_DYE_SPEC, w));
        return _seepDyeP;
      },
      _lazy() { return [_syncDyeP, _seepDyeP].filter(Boolean); },
    };
    dyeProgSets[w] = set;
    return set;
  }
  function simSpecsFor(w) {
    const fs = (spec, fallback1) => (w === 1 ? fallback1 : buildFaceShader(spec, w));
    return [
      [QUAD_VS, fs(BAKE_FOLD_SPEC, BAKE_FOLD_FS)],
      [QUAD_VS, fs(SPLAT_VEL_SPEC, SPLAT_VEL_FS)],
      [QUAD_VS, fs(SYNC_VEL_SPEC, SYNC_VEL_FS)],
      [QUAD_VS, fs(CURL_SPEC, CURL_FS)],
      [QUAD_VS, fs(VORTICITY_SPEC, VORTICITY_FS)],
      [QUAD_VS, fs(DIVERGENCE_SPEC, DIVERGENCE_FS)],
      [QUAD_VS, fs(PRESSURE_SPEC, PRESSURE_FS)],
      [QUAD_VS, fs(GRAD_SUB_SPEC, GRAD_SUB_FS)],
      [QUAD_VS, fs(ADVECT_VEL_SPEC, ADVECT_VEL_FS)],
    ];
  }
  function dyeSpecsFor(w) {
    const fs = (spec, fallback1) => (w === 1 ? fallback1 : buildFaceShader(spec, w));
    return [
      [QUAD_VS, fs(SPLAT_DYE_SPEC, SPLAT_DYE_FS)],
      [QUAD_VS, fs(ADVECT_DYE_SPEC, ADVECT_DYE_FS)],
      [QUAD_VS, fs(MACCORMACK_DYE_SPEC, MACCORMACK_DYE_FS)],
    ];
  }
  function getSimProgs(w) {
    if (simProgSets[w]) return simProgSets[w];
    return makeSimSetFromCompiled(w, compileProgramBatch(simSpecsFor(w)));
  }
  function getDyeProgs(w) {
    if (dyeProgSets[w]) return dyeProgSets[w];
    return makeDyeSetFromCompiled(w, compileProgramBatch(dyeSpecsFor(w)));
  }

  // Compile all active initial programs + display shader in ONE parallel batch (lazy-compiling syncDye/seepDye only if unfused).
  let displayP;
  {
    const initSimW = currentMrtWidth();
    const initDyeW = currentDyeMrtWidth(initSimW);
    const bakeSimW = initSimW > 1 ? foldSimArrMrtW : 1;
    const bakeDyeW = initSimW > 1 ? foldDyeArrMrtW : 1;
    const batchSpecs = [
      ...simSpecsFor(initSimW),
      ...dyeSpecsFor(initDyeW),
      [SPHERE_DISPLAY_VS, DISPLAY_FS],
      [QUAD_VS, bakeDyeW === 1 ? BAKE_FOLD_DYE_FS : buildFaceShader(BAKE_FOLD_DYE_SPEC, bakeDyeW)],
    ];
    const needExtraSimBake = bakeSimW !== initSimW;
    if (needExtraSimBake) {
      batchSpecs.push([QUAD_VS, bakeSimW === 1 ? BAKE_FOLD_FS : buildFaceShader(BAKE_FOLD_SPEC, bakeSimW)]);
    }
    const compiled = compileProgramBatch(batchSpecs);
    makeSimSetFromCompiled(initSimW, compiled.slice(0, 9));
    makeDyeSetFromCompiled(initDyeW, compiled.slice(9, 12));
    displayP = compiled[12];
    extraBakeFoldDyeProgs[bakeDyeW] = compiled[13];
    if (needExtraSimBake) extraBakeFoldProgs[bakeSimW] = compiled[14];
  }

  const ownedVao = emptyVao || gl.createVertexArray();
  let peirceLut = null;
  let peirceLutTried = false;
  function ensurePeirceLut() {
    if (peirceLutTried) return peirceLut;
    peirceLutTried = true;
    peirceLut = createPeirceLut(gl, ownedVao);
    return peirceLut;
  }
  let velCube = createDoubleCubeFbo(SIM_RES, vecFmt);
  let dyeCube = createDoubleCubeFbo(DYE_RES, vecFmt, true);
  let dyeTmpCube = createCubeFbo(DYE_RES, vecFmt, true);
  const dyePool = new Map();
  dyePool.set(DYE_RES, { dyeCube, dyeTmpCube });
  let pressureCube = createDoubleCubeFbo(SIM_RES, scalarFmt);
  let divCube = createCubeFbo(SIM_RES, scalarNearestFmt);
  let curlCube = createCubeFbo(SIM_RES, scalarFmt);

  function deleteCube(c) {
    if (!c) return;
    for (let i = 0; i < 6; i++) gl.deleteFramebuffer(c.fbos[i]);
    if (c.mrtFbos) for (let i = 0; i < c.mrtFbos.length; i++) gl.deleteFramebuffer(c.mrtFbos[i]);
    if (c.mrt3Fbos) for (let i = 0; i < c.mrt3Fbos.length; i++) gl.deleteFramebuffer(c.mrt3Fbos[i]);
    gl.deleteTexture(c.tex);
  }

  // Pool per-SIM_RES velocity/pressure/div/curl cubemaps so switching between high-order (*532, 160)
  // and low-order (2*2, 96) spherical orbifolds avoids GPU texture delete/reallocate stalls.
  const simPool = new Map();
  simPool.set(SIM_RES, { velCube, pressureCube, divCube, curlCube });

  function setSimRes(wantRes) {
    if (wantRes === SIM_RES) return false;
    SIM_RES = wantRes;
    let entry = simPool.get(SIM_RES);
    if (!entry) {
      entry = {
        velCube: createDoubleCubeFbo(SIM_RES, vecFmt),
        pressureCube: createDoubleCubeFbo(SIM_RES, scalarFmt),
        divCube: createCubeFbo(SIM_RES, scalarNearestFmt),
        curlCube: createCubeFbo(SIM_RES, scalarFmt),
      };
      simPool.set(SIM_RES, entry);
    }
    velCube = entry.velCube;
    pressureCube = entry.pressureCube;
    divCube = entry.divCube;
    curlCube = entry.curlCube;
    if (foldSimFaces) {
      for (const f of foldSimFaces) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
      foldSimFaces = null;
    }
    foldSimArr = null;
    bakedSingleKey = null;
    bakedMrtKey = null;
    lastFbo = null;
    return true;
  }

  function setDyeRes(wantRes, preserve = true) {
    if (wantRes === DYE_RES) return false;
    const prevDyeCube = dyeCube;
    DYE_RES = wantRes;
    let entry = dyePool.get(DYE_RES);
    if (!entry) {
      entry = {
        dyeCube: createDoubleCubeFbo(DYE_RES, vecFmt, true),
        dyeTmpCube: createCubeFbo(DYE_RES, vecFmt, true),
      };
      dyePool.set(DYE_RES, entry);
    }
    dyeCube = entry.dyeCube;
    dyeTmpCube = entry.dyeTmpCube;
    if (foldDyeFaces) {
      for (const f of foldDyeFaces) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
      foldDyeFaces = null;
    }
    foldDyeArr = null;
    bakedSingleKey = null;
    bakedMrtKey = null;
    lastFbo = null;
    const mrtW = currentMrtWidth();
    const dyeMrtW = currentDyeMrtWidth(mrtW);
    if (currentDomain) {
      bakeGroupAndFolds(currentDomain, mrtW);
      if (dyeMrtW === 1 && mrtW > 1) bakeGroupAndFolds(currentDomain, 1);
    }
    setPassState();
    if (preserve && currentDomain && prevDyeCube) {
      const psDye = getDyeProgs(dyeMrtW);
      gl.useProgram(psDye.advectDyeP.prog);
      gl.uniform1i(psDye.advectDyeP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(psDye.advectDyeP.u.uDye, prevDyeCube.read.attach(1));
      if (psDye.advectDyeP.u.uFoldFace !== undefined && psDye.advectDyeP.u.uFoldFace !== null) gl.uniform1i(psDye.advectDyeP.u.uFoldFace, 2);
      if (psDye.advectDyeP.u.uFoldArr !== undefined && psDye.advectDyeP.u.uFoldArr !== null) gl.uniform1i(psDye.advectDyeP.u.uFoldArr, 2);
      gl.uniform1i(psDye.advectDyeP.u.uGrpTex, 3);
      gl.uniform1i(psDye.advectDyeP.u.uFuseFold, 0);
      gl.uniform1i(psDye.advectDyeP.u.uIdIdx, idIdx);
      gl.uniform1i(psDye.advectDyeP.u.uRes, DYE_RES);
      gl.uniform1f(psDye.advectDyeP.u.uDt, 0.0);
      gl.uniform1f(psDye.advectDyeP.u.uDissip, 1.0);
      gl.uniform1f(psDye.advectDyeP.u.uSeepRate, 0.0);
      gl.uniform1f(psDye.advectDyeP.u.uSeepCap, 0.0);
      gl.uniform2f(psDye.advectDyeP.u.uReachCS, 1.0, 0.0);
      blitCube(dyeCube.write, psDye.advectDyeP, dyeMrtW);
      dyeCube.swap();
    } else {
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      clearCube(dyeCube.read);
      clearCube(dyeCube.write);
      clearCube(dyeTmpCube);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    return true;
  }

  // LRU cache of baked MRT fold LUTs & group textures (keyed by `${domain.key}|${SIM_RES}`):
  // ~4 MB per sphere (3.1 MB R16F foldDye + 0.88 MB RGBA32F foldSim) -> 0.0 ms revisits while browsing!
  const MAX_FOLD_CACHE = isPhone ? 2 : 4;
  const mrtFoldCache = new Map();

  function deleteFaceArrayFbo(arr) {
    if (!arr) return;
    for (const fbo of arr.mrtFbos) gl.deleteFramebuffer(fbo);
    gl.deleteTexture(arr.tex);
  }

  // Lazily allocated on first domain with |G| > 1 so bare sphere `1` allocates zero fold LUTs.
  let foldSimFaces = null;
  let foldDyeFaces = null;
  let foldSimArr = null;
  let foldDyeArr = null;
  let groupTex = null;
  let uploadedGroupKey = null;
  let bakedSingleKey = null;
  let bakedMrtKey = null;
  let currentDomain = null;
  let curLowTier = false;
  let groupSize = 1;
  let idIdx = 0;
  let simTime = 0;
  let surrogateTick = 0;
  let surrogateAccumDt = 0;
  let surrogateSplats = [];
  let tentPass1P = null;
  let tentPass2P = null;
  let tentTmpFbo = null;
  let tentPending = null;
  let tentFailed = false;

  function ensureTentFbo(tmpSide) {
    if (!tentTmpFbo || tentTmpFbo.res !== tmpSide) {
      if (tentTmpFbo) {
        gl.deleteFramebuffer(tentTmpFbo.fbo);
        gl.deleteTexture(tentTmpFbo.tex);
        tentTmpFbo = null;
      }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, vecFmt.internal, tmpSide, tmpSide, 0, vecFmt.format, vecFmt.type, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      tentTmpFbo = {
        fbo,
        tex,
        res: tmpSide,
        attach(unit) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          return unit;
        },
      };
    }
    return tentTmpFbo;
  }

  function warmTentStep(budget = 1) {
    if (tentPass1P && tentPass2P && tentTmpFbo) return true;
    if (tentFailed) return false;
    try {
      if (!tentPending && (!tentPass1P || !tentPass2P)) {
        tentPending = stageProgramBatch([
          [QUAD_VS, TENT_PASS1_FS],
          [SPHERE_DISPLAY_VS, TENT_PASS2_FS],
        ]);
        return false;
      }
      if (tentPending && tentPending.length > 0) {
        const limit = Math.max(1, budget | 0);
        let linked = 0;
        while (tentPending.length > 0 && linked < limit) {
          const item = tentPending[0];
          if (hasParallelCompile && !gl.getProgramParameter(item.prog, parallelExt.COMPLETION_STATUS_KHR)) {
            return false;
          }
          tentPending.shift();
          const compiled = linkStagedItem(item);
          if (!tentPass1P) tentPass1P = compiled;
          else tentPass2P = compiled;
          linked++;
        }
        if (tentPending.length === 0) tentPending = null;
        if (!tentPass1P || !tentPass2P) return false;
        if (budget <= 1) return false;
      }
      if (!tentTmpFbo) ensureTentFbo(isPhone ? 512 : 1024);
      return !!(tentPass1P && tentPass2P && tentTmpFbo);
    } catch {
      tentFailed = true;
      cleanupStagedBatch(tentPending);
      tentPending = null;
      tentPass1P = tentPass2P = null;
      return false;
    }
  }

  function ensureTentResources(tmpSide) {
    if (!tentPass1P || !tentPass2P) {
      if (tentFailed) return false;
      if (hasParallelCompile) {
        if (!warmTentStep(2)) return false;
      } else {
        const batch = tentPending || stageProgramBatch([
          [QUAD_VS, TENT_PASS1_FS],
          [SPHERE_DISPLAY_VS, TENT_PASS2_FS],
        ]);
        tentPending = null;
        try {
          for (const item of batch) {
            const compiled = linkStagedItem(item);
            if (!tentPass1P) tentPass1P = compiled;
            else tentPass2P = compiled;
          }
        } catch {
          tentFailed = true;
          cleanupStagedBatch(batch);
          tentPass1P = tentPass2P = null;
          return false;
        }
      }
    }
    ensureTentFbo(tmpSide);
    return !!(tentPass1P && tentPass2P && tentTmpFbo);
  }

  function setPassState() {
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(ownedVao);
  }

  function blitCube(cubeTarget, prog, mrtW, foldSrc = null, foldUnit = 1) {
    const res = cubeTarget.res;
    gl.viewport(0, 0, res, res);
    const fboList = mrtW === 3
      ? (cubeTarget.mrt3Fbos || (hwMrtWidth === 3 ? cubeTarget.mrtFbos : null))
      : (mrtW === 6 ? cubeTarget.mrtFbos : null);
    if (mrtW > 1 && fboList) {
      if (foldSrc && prog.u.uFoldArr !== undefined && prog.u.uFoldArr !== null) {
        gl.uniform1i(prog.u.uFoldArr, foldSrc.attach(foldUnit));
      }
      const passes = fboList.length;
      for (let p = 0; p < passes; p++) {
        if (mrtW === 3 && prog.u.uFaceBase !== undefined && prog.u.uFaceBase !== null) {
          gl.uniform1i(prog.u.uFaceBase, p * 3);
        }
        const fbo = fboList[p];
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        lastFbo = fbo;
        countPass();
      }
      return;
    }
    for (let face = 0; face < 6; face++) {
      gl.uniform1i(prog.u.uFace, face);
      if (foldSrc && prog.u.uFoldFace !== undefined && prog.u.uFoldFace !== null) {
        gl.uniform1i(prog.u.uFoldFace, foldSrc[face].attach(foldUnit));
      }
      const fbo = cubeTarget.fbos[face];
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      lastFbo = fbo;
      countPass();
    }
  }

  function clearCube(cube) {
    gl.viewport(0, 0, cube.res, cube.res);
    if (cube.mrtFbos) {
      for (let p = 0; p < cube.mrtFbos.length; p++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, cube.mrtFbos[p]);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      return;
    }
    for (let face = 0; face < 6; face++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, cube.fbos[face]);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  function clearAll() {
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    clearCube(velCube.read);
    clearCube(velCube.write);
    clearCube(dyeCube.read);
    clearCube(dyeCube.write);
    clearCube(dyeTmpCube);
    clearCube(pressureCube.read);
    clearCube(pressureCube.write);
    clearCube(divCube);
    clearCube(curlCube);
    lastFbo = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function ensureGroupTex() {
    if (!groupTex) {
      groupTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, groupTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  function ensureFoldResources(mrtW) {
    ensureGroupTex();
    if (mrtW > 1) {
      if (!foldSimArr) foldSimArr = createFaceArrayFbo(SIM_RES, foldSimFmt, foldSimArrMrtW);
      if (!foldDyeArr) foldDyeArr = createFaceArrayFbo(DYE_RES, foldDyeFmt, foldDyeArrMrtW);
    } else {
      if (!foldSimFaces) foldSimFaces = createFace2DFbos(SIM_RES, foldSimFmt);
      if (!foldDyeFaces) foldDyeFaces = createFace2DFbos(DYE_RES, foldDyeFmt);
    }
  }

  function attachGroupTex(unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, groupTex);
    return unit;
  }

  function bakeGroupAndFolds(domain, mrtW = currentMrtWidth()) {
    const group = Array.isArray(domain.group) && domain.group.length > 0
      ? domain.group
      : [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
    const G = Math.min(MAX_SPHERE_GROUP, group.length);
    groupSize = G;

    if (G <= 1) {
      idIdx = 0;
      return;
    }

    // Fast LRU cache lookup for MRT fold LUTs (eliminates GPU re-bake when browsing between spheres!)
    const cacheKey = `${domain.key}|${SIM_RES}|${DYE_RES}`;
    if (mrtW > 1) {
      const cached = mrtFoldCache.get(cacheKey);
      if (cached) {
        mrtFoldCache.delete(cacheKey);
        mrtFoldCache.set(cacheKey, cached);
        foldSimArr = cached.foldSimArr;
        foldDyeArr = cached.foldDyeArr;
        groupTex = cached.groupTex;
        idIdx = cached.idIdx;
        groupSize = cached.groupSize;
        uploadedGroupKey = domain.key;
        bakedMrtKey = domain.key;
        return;
      }
      // Allocate or reuse evicted slot for this sphere
      let simArr = null, dyeArr = null, gTex = null;
      if (mrtFoldCache.size >= MAX_FOLD_CACHE) {
        const oldK = mrtFoldCache.keys().next().value;
        const old = mrtFoldCache.get(oldK);
        mrtFoldCache.delete(oldK);
        if (old) {
          if (old.foldSimArr && old.foldSimArr.res === SIM_RES) simArr = old.foldSimArr;
          else deleteFaceArrayFbo(old.foldSimArr);
          if (old.foldDyeArr && old.foldDyeArr.res === DYE_RES) dyeArr = old.foldDyeArr;
          else deleteFaceArrayFbo(old.foldDyeArr);
          gTex = old.groupTex;
        }
      }
      if (!simArr) simArr = createFaceArrayFbo(SIM_RES, foldSimFmt, foldSimArrMrtW);
      if (!dyeArr) dyeArr = createFaceArrayFbo(DYE_RES, foldDyeFmt, foldDyeArrMrtW);
      if (!gTex) {
        gTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, gTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      foldSimArr = simArr;
      foldDyeArr = dyeArr;
      groupTex = gTex;
      uploadedGroupKey = null;
    } else {
      ensureFoldResources(mrtW);
      if (bakedSingleKey === domain.key) return;
    }

    if (uploadedGroupKey !== domain.key) {
      uploadedGroupKey = domain.key;
      const p0raw = domain.p0 || [0.17, 0.31, 0.935];
      const p0Len = Math.hypot(p0raw[0], p0raw[1], p0raw[2]) || 1;
      const p0x = p0raw[0] / p0Len, p0y = p0raw[1] / p0Len, p0z = p0raw[2] / p0Len;

      let bestId = 0;
      let bestIdErr = Infinity;
      // 4 texels wide x G rows tall RGBA32F:
      //   x=0: row 0 of g_k, x=1: row 1 of g_k, x=2: row 2 of g_k, x=3: (g_k * p0, det(g_k))
      const gData = new Float32Array(4 * G * 4);
      for (let k = 0; k < G; k++) {
        const g = group[k];
        const err = Math.abs(g[0] - 1) + Math.abs(g[4] - 1) + Math.abs(g[8] - 1)
          + Math.abs(g[1]) + Math.abs(g[2]) + Math.abs(g[3])
          + Math.abs(g[5]) + Math.abs(g[6]) + Math.abs(g[7]);
        if (err < bestIdErr) { bestIdErr = err; bestId = k; }

        const qx = g[0] * p0x + g[1] * p0y + g[2] * p0z;
        const qy = g[3] * p0x + g[4] * p0y + g[5] * p0z;
        const qz = g[6] * p0x + g[7] * p0y + g[8] * p0z;
        const ql = Math.hypot(qx, qy, qz) || 1;
        const d = det3(g) >= 0 ? 1.0 : -1.0;

        const row = k * 16;
        gData[row] = g[0];      gData[row + 1] = g[1];  gData[row + 2] = g[2];  gData[row + 3] = 0.0;
        gData[row + 4] = g[3];  gData[row + 5] = g[4];  gData[row + 6] = g[5];  gData[row + 7] = 0.0;
        gData[row + 8] = g[6];  gData[row + 9] = g[7];  gData[row + 10] = g[8]; gData[row + 11] = 0.0;
        gData[row + 12] = qx / ql;
        gData[row + 13] = qy / ql;
        gData[row + 14] = qz / ql;
        gData[row + 15] = d;
      }
      idIdx = bestId;

      gl.bindTexture(gl.TEXTURE_2D, groupTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, G, 0, gl.RGBA, gl.FLOAT, gData);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }

    setPassState();
    const runBakeArr = (arr, res, isVel) => {
      const bp = isVel ? getBakeFoldProg(arr.bakeMrtW) : getBakeFoldDyeProg(arr.bakeMrtW);
      gl.useProgram(bp.prog);
      gl.uniform1i(bp.u.uGroupTex, attachGroupTex(0));
      gl.uniform1i(bp.u.uGroupSize, G);
      gl.uniform1i(bp.u.uIdIdx, idIdx);
      gl.uniform1i(bp.u.uRes, res);
      if (isVel && bp.u.uIsVel !== undefined && bp.u.uIsVel !== null) gl.uniform1i(bp.u.uIsVel, 1);
      gl.viewport(0, 0, res, res);
      for (let p = 0; p < arr.mrtFbos.length; p++) {
        if (arr.bakeMrtW === 1 && bp.u.uFace !== null) gl.uniform1i(bp.u.uFace, p);
        else if (arr.bakeMrtW === 3 && bp.u.uFaceBase !== null) gl.uniform1i(bp.u.uFaceBase, p * 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, arr.mrtFbos[p]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        countPass();
      }
    };

    if (mrtW > 1) {
      bakedMrtKey = domain.key;
      runBakeArr(foldSimArr, SIM_RES, 1);
      runBakeArr(foldDyeArr, DYE_RES, 0);
      mrtFoldCache.set(cacheKey, { foldSimArr, foldDyeArr, groupTex, idIdx, groupSize: G });
    } else {
      const ps = getSimProgs(1);
      gl.useProgram(ps.bakeFoldP.prog);
      gl.uniform1i(ps.bakeFoldP.u.uGroupTex, attachGroupTex(0));
      gl.uniform1i(ps.bakeFoldP.u.uGroupSize, G);
      gl.uniform1i(ps.bakeFoldP.u.uIdIdx, idIdx);
      bakedSingleKey = domain.key;
      // Bake foldSimFaces[0..5]
      gl.uniform1i(ps.bakeFoldP.u.uRes, SIM_RES);
      gl.uniform1i(ps.bakeFoldP.u.uIsVel, 1);
      gl.viewport(0, 0, SIM_RES, SIM_RES);
      for (let face = 0; face < 6; face++) {
        gl.uniform1i(ps.bakeFoldP.u.uFace, face);
        gl.bindFramebuffer(gl.FRAMEBUFFER, foldSimFaces[face].fbo);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        countPass();
      }
      // Bake foldDyeFaces[0..5] with lean dye-only shader
      const dp = getBakeFoldDyeProg(1);
      gl.useProgram(dp.prog);
      gl.uniform1i(dp.u.uGroupTex, attachGroupTex(0));
      gl.uniform1i(dp.u.uGroupSize, G);
      gl.uniform1i(dp.u.uIdIdx, idIdx);
      gl.uniform1i(dp.u.uRes, DYE_RES);
      gl.viewport(0, 0, DYE_RES, DYE_RES);
      for (let face = 0; face < 6; face++) {
        gl.uniform1i(dp.u.uFace, face);
        gl.bindFramebuffer(gl.FRAMEBUFFER, foldDyeFaces[face].fbo);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        countPass();
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function runSyncVel(ps, mrtW) {
    if (groupSize <= 1) return;
    gl.useProgram(ps.syncVelP.prog);
    gl.uniform1i(ps.syncVelP.u.uVelocity, velCube.read.attach(0));
    gl.uniform1i(ps.syncVelP.u.uGroupTex, attachGroupTex(2));
    gl.uniform1i(ps.syncVelP.u.uIdIdx, idIdx);
    gl.uniform1i(ps.syncVelP.u.uRes, SIM_RES);
    blitCube(velCube.write, ps.syncVelP, mrtW, mrtW > 1 ? foldSimArr : foldSimFaces, 1);
    velCube.swap();
  }

  function runSyncDye(srcCube, dstCube, ps, mrtW) {
    if (groupSize <= 1) return;
    gl.useProgram(ps.syncDyeP.prog);
    gl.uniform1i(ps.syncDyeP.u.uDye, srcCube.attach(0));
    gl.uniform1i(ps.syncDyeP.u.uGroupTex, attachGroupTex(2));
    gl.uniform1i(ps.syncDyeP.u.uIdIdx, idIdx);
    gl.uniform1i(ps.syncDyeP.u.uRes, DYE_RES);
    blitCube(dstCube, ps.syncDyeP, mrtW, mrtW > 1 ? foldDyeArr : foldDyeFaces, 1);
  }

  function applySplatPackets(splats, psSim, psDye, simMrtW, dyeMrtW) {
    if (!splats || !splats.length || !currentDomain) return;
    const useFold = groupSize > 1 ? 1 : 0;
    const simFold = useFold ? (simMrtW > 1 ? foldSimArr : foldSimFaces) : null;
    const dyeFold = useFold ? (dyeMrtW > 1 ? foldDyeArr : foldDyeFaces) : null;

    const velPkts = [];
    const dyePkts = [];
    for (let i = 0; i < splats.length; i++) {
      const pkt = splats[i];
      if (!pkt || pkt.kind !== 'S') continue;
      const copies = pkt.splats || pkt.copies || [];
      if (copies.length === 0) continue;
      dyePkts.push(pkt);
      if (!pkt.inkOnly) velPkts.push(pkt);
    }

    // Densely packed velocity splats (up to 8 packets / 64 copies per cubemap pass)
    const flushVel = (pktCount) => {
      if (pktCount <= 0) return;
      gl.useProgram(psSim.splatVelP.prog);
      gl.uniform1i(psSim.splatVelP.u.uTarget, velCube.read.attach(0));
      if (psSim.splatVelP.u.uFoldFace !== undefined && psSim.splatVelP.u.uFoldFace !== null) {
        gl.uniform1i(psSim.splatVelP.u.uFoldFace, 1);
      }
      if (psSim.splatVelP.u.uFoldArr !== undefined && psSim.splatVelP.u.uFoldArr !== null) {
        gl.uniform1i(psSim.splatVelP.u.uFoldArr, 1);
      }
      gl.uniform1i(psSim.splatVelP.u.uGrpTex, useFold ? attachGroupTex(2) : 2);
      gl.uniform1i(psSim.splatVelP.u.uUseFold, useFold);
      gl.uniform1i(psSim.splatVelP.u.uIdIdx, idIdx);
      gl.uniform1i(psSim.splatVelP.u.uRes, SIM_RES);
      gl.uniform3fv(psSim.splatVelP.u.uSplatQ, splatQBuf);
      gl.uniform3fv(psSim.splatVelP.u.uSplatV3, splatV3Buf);
      gl.uniform1i(psSim.splatVelP.u.uPktCount, pktCount);
      gl.uniform4fv(psSim.splatVelP.u.uPktRange, pktRangeBuf);
      blitCube(velCube.write, psSim.splatVelP, simMrtW, simFold, 1);
      velCube.swap();
    };

    let vPkts = 0, vCopies = 0;
    for (let i = 0; i < velPkts.length; i++) {
      const pkt = velPkts[i];
      const copies = pkt.splats || pkt.copies || [];
      const cnt = Math.min(MAX_SPHERE_SPLAT_COPIES, copies.length);
      if (vPkts >= MAX_SPHERE_SPLAT_BATCH || vCopies + cnt > MAX_SPHERE_BATCH_COPIES) {
        flushVel(vPkts);
        vPkts = 0;
        vCopies = 0;
      }
      const start = vCopies;
      const radius = pkt.radius || currentDomain.splatRadius || 0.14;
      for (let j = 0; j < cnt; j++) {
        const cp = copies[j];
        const o3 = vCopies * 3;
        splatQBuf[o3] = cp.p[0];
        splatQBuf[o3 + 1] = cp.p[1];
        splatQBuf[o3 + 2] = cp.p[2];
        splatV3Buf[o3] = cp.v[0];
        splatV3Buf[o3 + 1] = cp.v[1];
        splatV3Buf[o3 + 2] = cp.v[2];
        vCopies++;
      }
      const o4 = vPkts * 4;
      pktRangeBuf[o4] = start;
      pktRangeBuf[o4 + 1] = vCopies;
      pktRangeBuf[o4 + 2] = radius;
      pktRangeBuf[o4 + 3] = 0.0;
      vPkts++;
    }
    if (vPkts > 0) flushVel(vPkts);

    // Densely packed dye splats (up to 8 packets / 64 copies per cubemap pass — fits 3 jets + 3 wells in 1 pass!)
    const flushDye = (pktCount) => {
      if (pktCount <= 0) return;
      gl.useProgram(psDye.splatDyeP.prog);
      gl.uniform1i(psDye.splatDyeP.u.uTarget, dyeCube.read.attach(0));
      if (psDye.splatDyeP.u.uFoldFace !== undefined && psDye.splatDyeP.u.uFoldFace !== null) {
        gl.uniform1i(psDye.splatDyeP.u.uFoldFace, 1);
      }
      if (psDye.splatDyeP.u.uFoldArr !== undefined && psDye.splatDyeP.u.uFoldArr !== null) {
        gl.uniform1i(psDye.splatDyeP.u.uFoldArr, 1);
      }
      gl.uniform1i(psDye.splatDyeP.u.uGrpTex, useFold ? attachGroupTex(2) : 2);
      gl.uniform1i(psDye.splatDyeP.u.uUseFold, useFold);
      gl.uniform1i(psDye.splatDyeP.u.uIdIdx, idIdx);
      gl.uniform1i(psDye.splatDyeP.u.uRes, DYE_RES);
      gl.uniform3fv(psDye.splatDyeP.u.uSplatQ, splatQBuf);
      gl.uniform1i(psDye.splatDyeP.u.uPktCount, pktCount);
      gl.uniform4fv(psDye.splatDyeP.u.uPktRange, pktRangeBuf);
      gl.uniform3fv(psDye.splatDyeP.u.uPktColor, pktColorBuf);
      blitCube(dyeCube.write, psDye.splatDyeP, dyeMrtW, dyeFold, 1);
      dyeCube.swap();
    };

    let dPkts = 0, dCopies = 0;
    for (let i = 0; i < dyePkts.length; i++) {
      const pkt = dyePkts[i];
      const copies = pkt.splats || pkt.copies || [];
      const cnt = Math.min(MAX_SPHERE_SPLAT_COPIES, copies.length);
      if (dPkts >= MAX_SPHERE_SPLAT_BATCH || dCopies + cnt > MAX_SPHERE_BATCH_COPIES) {
        flushDye(dPkts);
        dPkts = 0;
        dCopies = 0;
      }
      const start = dCopies;
      const radius = pkt.radius || currentDomain.splatRadius || 0.14;
      const dyeRadius = pkt.dyeRadius || radius;
      const color = pkt.color || [0.3, 0.85, 0.8];
      for (let j = 0; j < cnt; j++) {
        const cp = copies[j];
        const o3 = dCopies * 3;
        splatQBuf[o3] = cp.p[0];
        splatQBuf[o3 + 1] = cp.p[1];
        splatQBuf[o3 + 2] = cp.p[2];
        dCopies++;
      }
      const o4 = dPkts * 4;
      pktRangeBuf[o4] = start;
      pktRangeBuf[o4 + 1] = dCopies;
      pktRangeBuf[o4 + 2] = dyeRadius;
      pktRangeBuf[o4 + 3] = pkt.inkOnly ? 1.0 : 0.0;
      pktColorBuf[dPkts * 3] = color[0];
      pktColorBuf[dPkts * 3 + 1] = color[1];
      pktColorBuf[dPkts * 3 + 2] = color[2];
      dPkts++;
    }
    if (dPkts > 0) flushDye(dPkts);
  }

  return {
    get simFaceRes() { return SIM_RES; },
    get dyeFaceRes() { return DYE_RES; },
    get dyeRes() { return 2 * DYE_RES; },
    pressureIters: PRESSURE_ITERS,
    format: formatName,
    isFloat: rgba16f,
    hwMrtWidth,
    mrtWidth: () => currentMrtWidth(),
    lastWrittenFbo: () => lastFbo,
    velTex: () => (velCube && velCube.read ? velCube.read.tex : null),
    dyeTex: () => (dyeCube && dyeCube.read ? dyeCube.read.tex : null),
    warmStep: warmTentStep,
    isTentReady: () => !!(tentPass1P && tentPass2P && tentTmpFbo),
    setPerf(p) { perfHooks = p || null; },

    setDomain(domain, { preserve = false, lowTier = false } = {}) {
      if (!domain || domain.kind !== 'S') return;
      curLowTier = !!lowTier;
      // High-order spherical orbifolds (|G| >= 24: *532, 532, *432, 432, *332, 3*2) get 160/96;
      // moderate spherical symmetry groups (|G| >= 4: 222, *222, 2*2, 332, 432) lift from 96/64 to 128/80
      // so spherical turbulence fidelity matches *432 and *237 while keeping bare sphere / lowTier at base res.
      const G = Array.isArray(domain.group) ? domain.group.length : 1;
      const hiDesk = !lowTier && !isPhone && !isTouch && glGpuClass === 'desktop_high';
      const hiTabSim = !lowTier && !isPhone && glGpuClass === 'tablet_high';
      const wantSimRes = !lowTier && G >= 24
        ? (isPhone ? 96 : (hiDesk ? 208 : (hiTabSim && G >= 60 ? 144 : 160)))
        : (!lowTier && G >= 4 ? (isPhone ? 80 : (hiDesk ? 160 : 128)) : BASE_SIM_RES);
      if (wantSimRes !== SIM_RES) {
        setSimRes(wantSimRes);
        preserve = false;
      }
      currentDomain = domain;
      const mrtW = currentMrtWidth();
      bakeGroupAndFolds(domain, mrtW);
      setPassState();
      if (preserve) {
        if (groupSize > 1) {
          const dyeMrtW = currentDyeMrtWidth(mrtW);
          if (dyeMrtW === 1 && mrtW > 1) bakeGroupAndFolds(domain, 1);
          runSyncVel(getSimProgs(mrtW), mrtW);
          runSyncDye(dyeCube.read, dyeCube.write, getDyeProgs(dyeMrtW), dyeMrtW);
          dyeCube.swap();
        }
      } else {
        clearAll();
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      if (mrtW > 1 && gl.TEXTURE_2D_ARRAY !== undefined) gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    },

    clear() {
      surrogateTick = 0;
      surrogateAccumDt = 0;
      surrogateSplats.length = 0;
      clearAll();
    },

    step({
      dt = 1 / 60,
      splats = null,
      velFade = 0.985,
      dyeFade = 0.9975,
      curlStrength = 28.0,
      viscosity = 0.5,
      seepRate = 0,
      seepCap = 0.7,
      seepReach = 2,
      pressureIters = undefined,
      dyeAdvect = undefined,
      useFuse = undefined,
      motionAlpha = 0,
      tier = 0,
      gpuClass = undefined,
      swipeFast = false,
      zooming = false,
      playing = false,
      painting = false,
      forceStep = false,
    } = {}) {
      if (!currentDomain) return false;
      const playOrPaint = !!(playing || painting);
      const surrogateOn = flag('fluid.motionSurrogate') !== false;
      const mAlpha = surrogateOn && !playOrPaint && Number.isFinite(motionAlpha) ? Math.max(0, Math.min(1, motionAlpha)) : 0;
      const tierNow = Number.isFinite(tier) ? Math.max(0, Math.round(tier)) : 0;
      const gpuClassNow = gpuClass || glGpuClass;
      const isZooming = !!zooming;
      const isSwipeFast = !isZooming && !playOrPaint && !!swipeFast;
      const disableTier0Surrogate = (gpuClassNow === 'desktop_high' || gpuClassNow === 'tablet_high') && tierNow === 0;
      const surrogateActive = surrogateOn && !isZooming && !playOrPaint && (
        (!disableTier0Surrogate && (mAlpha > 0.28 || (isSwipeFast && mAlpha > 0.15)))
        || tierNow >= 1
      );
      if (surrogateActive && !forceStep && (surrogateTick++ & 1) === 1) {
        surrogateAccumDt = Math.min(1 / 20, surrogateAccumDt + dt);
        if (splats && splats.length) {
          for (let i = 0; i < splats.length && surrogateSplats.length < 32; i++) surrogateSplats.push(splats[i]);
        }
        return true;
      }
      if (!surrogateActive) surrogateTick = 0;
      const effDt = surrogateAccumDt > 0 ? Math.min(1 / 20, dt + surrogateAccumDt) : dt;
      surrogateAccumDt = 0;
      let effSplats = splats;
      if (surrogateSplats.length > 0) {
        effSplats = splats && splats.length ? [...surrogateSplats, ...splats] : surrogateSplats.slice();
        surrogateSplats.length = 0;
      }
      const mrtW = currentMrtWidth();
      const dyeMrtW = currentDyeMrtWidth(mrtW);
      const fuse = useFuse !== undefined ? !!useFuse : flag('fluid.fusePasses') !== false;
      let iters = Number.isFinite(pressureIters) && pressureIters >= 1 ? Math.round(pressureIters) : PRESSURE_ITERS;
      if (surrogateActive && pressureIters === undefined) iters = Math.min(iters, 6);
      if ((gpuClassNow === 'tablet_high' || gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low')
        && tierNow >= 1 && pressureIters === undefined) {
        iters = Math.min(iters, tierNow >= 2 ? 6 : 8);
      }
      const advMode = (dyeAdvect === 'semilag' || (DYE_RES >= 768 && !dyeAdvect) || (surrogateOn && !disableTier0Surrogate && mAlpha > 0.35 && !dyeAdvect)) ? 'semilag' : 'maccormack';
      const useFold = groupSize > 1 ? 1 : 0;
      const skipSyncVel = surrogateOn && !disableTier0Surrogate && mAlpha > 0.28;

      // If fluid.sphereMrt / sphereDyeMrt was toggled live, ensure the matching fold LUT format is baked.
      if (useFold) {
        bakeGroupAndFolds(currentDomain, mrtW);
        if (dyeMrtW === 1 && mrtW > 1) bakeGroupAndFolds(currentDomain, 1);
      }

      const ps = getSimProgs(mrtW);
      const psDye = getDyeProgs(dyeMrtW);
      const simFold = useFold ? (mrtW > 1 ? foldSimArr : foldSimFaces) : null;
      const dyeFold = useFold ? (dyeMrtW > 1 ? foldDyeArr : foldDyeFaces) : null;
      setPassState();

      if (effSplats && effSplats.length > 0) {
        applySplatPackets(effSplats, ps, psDye, mrtW, dyeMrtW);
      }

      // 1. Curl on S^2
      gl.useProgram(ps.curlP.prog);
      gl.uniform1i(ps.curlP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(ps.curlP.u.uRes, SIM_RES);
      blitCube(curlCube, ps.curlP, mrtW);

      // 2. Vorticity confinement + shear-triggered spherical curl-noise turbulence on S^2
      const vt = resolveViscosityTuning({ velFade, curl: curlStrength, viscosity, simRes: SIM_RES });
      simTime += effDt;
      gl.useProgram(ps.vorticityP.prog);
      gl.uniform1i(ps.vorticityP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(ps.vorticityP.u.uCurl, curlCube.attach(1));
      gl.uniform1i(ps.vorticityP.u.uRes, SIM_RES);
      gl.uniform1f(ps.vorticityP.u.uCurlStrength, vt.curl);
      gl.uniform1f(ps.vorticityP.u.uDt, effDt);
      if (ps.vorticityP.u.uTime !== undefined && ps.vorticityP.u.uTime !== null) gl.uniform1f(ps.vorticityP.u.uTime, simTime);
      blitCube(velCube.write, ps.vorticityP, mrtW);
      velCube.swap();

      // 3. Covariant divergence on S^2
      gl.useProgram(ps.divP.prog);
      gl.uniform1i(ps.divP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(ps.divP.u.uRes, SIM_RES);
      blitCube(divCube, ps.divP, mrtW);

      // 4. Full-sphere damped Jacobi pressure solve (warm-start 0.8 on iter 0, NO domain-copy freeze)
      gl.useProgram(ps.pressureP.prog);
      gl.uniform1i(ps.pressureP.u.uDivergence, divCube.attach(1));
      gl.uniform1i(ps.pressureP.u.uRes, SIM_RES);
      gl.uniform1f(ps.pressureP.u.uOmega, PRESSURE_OMEGA);
      for (let i = 0; i < iters; i++) {
        gl.uniform1f(ps.pressureP.u.uScale, i === 0 ? 0.8 : 1.0);
        gl.uniform1i(ps.pressureP.u.uPressure, pressureCube.read.attach(0));
        blitCube(pressureCube.write, ps.pressureP, mrtW);
        pressureCube.swap();
      }

      // 5. Pressure gradient subtraction
      gl.useProgram(ps.gradSubP.prog);
      gl.uniform1i(ps.gradSubP.u.uPressure, pressureCube.read.attach(0));
      gl.uniform1i(ps.gradSubP.u.uVelocity, velCube.read.attach(1));
      gl.uniform1i(ps.gradSubP.u.uRes, SIM_RES);
      blitCube(velCube.write, ps.gradSubP, mrtW);
      velCube.swap();

      // 6. Velocity RK2 geodesic advection + exact parallel transport
      const velDissip = Math.pow(vt.velFade, effDt * 60.0);
      gl.useProgram(ps.advectVelP.prog);
      gl.uniform1i(ps.advectVelP.u.uVelocity, velCube.read.attach(0));
      if (ps.advectVelP.u.uFoldFace !== undefined && ps.advectVelP.u.uFoldFace !== null) gl.uniform1i(ps.advectVelP.u.uFoldFace, 1);
      if (ps.advectVelP.u.uFoldArr !== undefined && ps.advectVelP.u.uFoldArr !== null) gl.uniform1i(ps.advectVelP.u.uFoldArr, 1);
      gl.uniform1i(ps.advectVelP.u.uGrpTex, 2);
      gl.uniform1i(ps.advectVelP.u.uFuseFold, 0);
      gl.uniform1i(ps.advectVelP.u.uIdIdx, idIdx);
      gl.uniform1i(ps.advectVelP.u.uRes, SIM_RES);
      gl.uniform1f(ps.advectVelP.u.uDt, effDt);
      gl.uniform1f(ps.advectVelP.u.uDissip, velDissip);
      blitCube(velCube.write, ps.advectVelP, mrtW);
      velCube.swap();

      // 7. Orbifold velocity symmetry sync (skipped during high-velocity spin motion surrogate; restored cleanly at rest)
      if (useFold && !skipSyncVel) runSyncVel(ps, mrtW);

      // 8. Dye RK2 advection predictor (+ fused syncDye when fluid.fusePasses is on)
      const dyeDissip = Math.pow(dyeFade, effDt * 60.0);
      const fuseDyeSync = useFold && fuse ? 1 : 0;
      const effSeep = seepRate > 0 && seepCap > 0 ? 1.0 - Math.pow(1.0 - seepRate, effDt * 60.0) : 0.0;
      const reachRad = seepReach * (Math.PI / 512.0);

      const fuseSemilagSeep = advMode === 'semilag' && fuse;
      const reachCos = Math.cos(reachRad);
      const reachSin = Math.sin(reachRad);

      gl.useProgram(psDye.advectDyeP.prog);
      gl.uniform1i(psDye.advectDyeP.u.uVelocity, velCube.read.attach(0));
      gl.uniform1i(psDye.advectDyeP.u.uDye, dyeCube.read.attach(1));
      if (psDye.advectDyeP.u.uFoldFace !== undefined && psDye.advectDyeP.u.uFoldFace !== null) gl.uniform1i(psDye.advectDyeP.u.uFoldFace, 2);
      if (psDye.advectDyeP.u.uFoldArr !== undefined && psDye.advectDyeP.u.uFoldArr !== null) gl.uniform1i(psDye.advectDyeP.u.uFoldArr, 2);
      gl.uniform1i(psDye.advectDyeP.u.uGrpTex, fuseDyeSync ? attachGroupTex(3) : 3);
      gl.uniform1i(psDye.advectDyeP.u.uFuseFold, fuseDyeSync);
      gl.uniform1i(psDye.advectDyeP.u.uIdIdx, idIdx);
      gl.uniform1i(psDye.advectDyeP.u.uRes, DYE_RES);
      gl.uniform1f(psDye.advectDyeP.u.uDt, effDt);
      gl.uniform1f(psDye.advectDyeP.u.uDissip, advMode === 'semilag' ? dyeDissip : 1.0);
      gl.uniform1f(psDye.advectDyeP.u.uSeepRate, fuseSemilagSeep ? effSeep : 0.0);
      gl.uniform1f(psDye.advectDyeP.u.uSeepCap, seepCap);
      gl.uniform2f(psDye.advectDyeP.u.uReachCS, reachCos, reachSin);

      if (advMode === 'semilag') {
        blitCube(dyeCube.write, psDye.advectDyeP, dyeMrtW, fuseDyeSync ? dyeFold : null, 2);
        dyeCube.swap();
        if (!fuse) {
          if (effSeep > 0) {
            gl.useProgram(psDye.seepDyeP.prog);
            gl.uniform1i(psDye.seepDyeP.u.uDye, dyeCube.read.attach(0));
            if (psDye.seepDyeP.u.uFoldFace !== undefined && psDye.seepDyeP.u.uFoldFace !== null) gl.uniform1i(psDye.seepDyeP.u.uFoldFace, 1);
            if (psDye.seepDyeP.u.uFoldArr !== undefined && psDye.seepDyeP.u.uFoldArr !== null) gl.uniform1i(psDye.seepDyeP.u.uFoldArr, 1);
            gl.uniform1i(psDye.seepDyeP.u.uGrpTex, 2);
            gl.uniform1i(psDye.seepDyeP.u.uFuseFold, 0);
            gl.uniform1i(psDye.seepDyeP.u.uIdIdx, idIdx);
            gl.uniform1i(psDye.seepDyeP.u.uRes, DYE_RES);
            gl.uniform1f(psDye.seepDyeP.u.uRate, effSeep);
            gl.uniform1f(psDye.seepDyeP.u.uCap, seepCap);
            gl.uniform1f(psDye.seepDyeP.u.uReachRad, reachRad);
            blitCube(dyeCube.write, psDye.seepDyeP, dyeMrtW);
            dyeCube.swap();
          }
          if (useFold) {
            runSyncDye(dyeCube.read, dyeCube.write, psDye, dyeMrtW);
            dyeCube.swap();
          }
        }
      } else {
        if (useFold && !fuse) {
          blitCube(dyeCube.write, psDye.advectDyeP, dyeMrtW);
          runSyncDye(dyeCube.write, dyeTmpCube, psDye, dyeMrtW);
        } else {
          // Fused (or |G| == 1): advected predictor is already symmetric -> write directly to dyeTmpCube!
          blitCube(dyeTmpCube, psDye.advectDyeP, dyeMrtW, fuseDyeSync ? dyeFold : null, 2);
        }

        // 9+10+11. MacCormack dye correction (+ fused geodesic seep + fused dye splat + fused symmetry sync)
        gl.useProgram(psDye.macCormackDyeP.prog);
        gl.uniform1i(psDye.macCormackDyeP.u.uVelocity, velCube.read.attach(0));
        gl.uniform1i(psDye.macCormackDyeP.u.uDye, dyeCube.read.attach(1));
        gl.uniform1i(psDye.macCormackDyeP.u.uDyeHat, dyeTmpCube.attach(2));
        if (psDye.macCormackDyeP.u.uFoldFace !== undefined && psDye.macCormackDyeP.u.uFoldFace !== null) gl.uniform1i(psDye.macCormackDyeP.u.uFoldFace, 3);
        if (psDye.macCormackDyeP.u.uFoldArr !== undefined && psDye.macCormackDyeP.u.uFoldArr !== null) gl.uniform1i(psDye.macCormackDyeP.u.uFoldArr, 3);
        gl.uniform1i(psDye.macCormackDyeP.u.uGrpTex, fuseDyeSync ? attachGroupTex(4) : 4);
        gl.uniform1i(psDye.macCormackDyeP.u.uFuseFold, fuseDyeSync);
        gl.uniform1i(psDye.macCormackDyeP.u.uIdIdx, idIdx);
        gl.uniform1i(psDye.macCormackDyeP.u.uRes, DYE_RES);
        gl.uniform1f(psDye.macCormackDyeP.u.uDt, effDt);
        gl.uniform1f(psDye.macCormackDyeP.u.uDissip, dyeDissip);
        gl.uniform1f(psDye.macCormackDyeP.u.uSeepRate, fuse ? effSeep : 0.0);
        gl.uniform1f(psDye.macCormackDyeP.u.uSeepCap, seepCap);
        gl.uniform2f(psDye.macCormackDyeP.u.uReachCS, reachCos, reachSin);
        blitCube(dyeCube.write, psDye.macCormackDyeP, dyeMrtW, fuseDyeSync ? dyeFold : null, 3);
        dyeCube.swap();

        if (!fuse) {
          if (effSeep > 0) {
            gl.useProgram(psDye.seepDyeP.prog);
            gl.uniform1i(psDye.seepDyeP.u.uDye, dyeCube.read.attach(0));
            if (psDye.seepDyeP.u.uFoldFace !== undefined && psDye.seepDyeP.u.uFoldFace !== null) gl.uniform1i(psDye.seepDyeP.u.uFoldFace, 1);
            if (psDye.seepDyeP.u.uFoldArr !== undefined && psDye.seepDyeP.u.uFoldArr !== null) gl.uniform1i(psDye.seepDyeP.u.uFoldArr, 1);
            gl.uniform1i(psDye.seepDyeP.u.uGrpTex, 2);
            gl.uniform1i(psDye.seepDyeP.u.uFuseFold, 0);
            gl.uniform1i(psDye.seepDyeP.u.uIdIdx, idIdx);
            gl.uniform1i(psDye.seepDyeP.u.uRes, DYE_RES);
            gl.uniform1f(psDye.seepDyeP.u.uRate, effSeep);
            gl.uniform1f(psDye.seepDyeP.u.uCap, seepCap);
            gl.uniform1f(psDye.seepDyeP.u.uReachRad, reachRad);
            blitCube(dyeCube.write, psDye.seepDyeP, dyeMrtW);
            dyeCube.swap();
          }
          if (useFold) {
            runSyncDye(dyeCube.read, dyeCube.write, psDye, dyeMrtW);
            dyeCube.swap();
          }
        }
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      if (mrtW > 1 && gl.TEXTURE_2D_ARRAY !== undefined) gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      return true;
    },

    render({ wPx, hPx, W, H, cx, cy, Rpx, chart = 'globe', zoom = 1, dark = false, picToDom = null, before = null, nTaps = 0, open = 0, turn = 0, filter = 0, simTime = 0, targetFbo = null, tier = 0 } = {}) {
      if (!currentDomain) return false;
      const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
      const G = Array.isArray(currentDomain.group) ? currentDomain.group.length : 1;
      const hiDesk = !curLowTier && !isPhone && !isTouch && glGpuClass === 'desktop_high' && (tier || 0) <= 1;
      const hiTablet = !curLowTier && !isPhone && glGpuClass === 'tablet_high' && (tier || 0) === 0 && G < 60;
      const wantDyeRes = ((hiDesk || hiTablet) && Gs.chartId !== 2 && G >= 2 && (wPx || 0) >= 900) ? 768 : BASE_DYE_RES;
      if (wantDyeRes !== DYE_RES) {
        setDyeRes(wantDyeRes, true);
      }
      const lut = Gs.chartId === 2 ? ensurePeirceLut() : null;
      const outFbo = targetFbo && targetFbo.fbo ? targetFbo.fbo : null;
      const curDpr = wPx / W;
      const meshR = (Rpx + 3.0 / curDpr) / 0.9659258262890683;
      const V = (picToDom && picToDom.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const Vt = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];

      // Coprime 2-pass SO(3) tent shutter on Globe/Stereo (30..132 effective moments, 0 multi-imprint banding)
      lastBlurStats = null;
      if (nTaps > 1 && open > 0 && before && before.view && (Gs.chartId === 0 || Gs.chartId === 1)) {
        const B = before.view;
        const Bt = [B[0], B[3], B[6], B[1], B[4], B[7], B[2], B[5], B[8]];
        const Rrel = mul3(V, Bt); // Vt^T * Bt = V * Bt
        const cosTh = Math.max(-1, Math.min(1, 0.5 * (Rrel[0] + Rrel[4] + Rrel[8] - 1)));
        const sx = Rrel[7] - Rrel[5], sy = Rrel[2] - Rrel[6], sz = Rrel[3] - Rrel[1];
        const sLen = Math.hypot(sx, sy, sz);
        const th = Math.atan2(0.5 * sLen, cosTh);
        const tentT = open > 1.25 ? 0.5 * open : open;
        const spScale = Gs.chartId === 0 ? Rpx : Gs.S;
        const travelPx = th * spScale * tentT;
        const plan = chooseSphereFluidTentPlan(travelPx, isPhone || tier >= 1);
        const rMax = Gs.chartId === 0 ? 1.35 : 2.0;
        const tmpSide = isPhone ? 512 : 1024;
        if (plan && sLen > 1e-6 && ensureTentResources(tmpSide)) {
          const ux = sx / sLen, uy = sy / sLen, uz = sz / sLen;
          const dt1 = tentT / plan.n1;
          const tau01 = -0.5 * tentT + 0.5 * dt1;
          const startCan1 = mul3(Vt, expSO3(ux, uy, uz, tau01 * th));
          const stepCan1 = mul3(mul3(Vt, expSO3(ux, uy, uz, dt1 * th)), V);

          setPassState();
          gl.bindFramebuffer(gl.FRAMEBUFFER, tentTmpFbo.fbo);
          gl.viewport(0, 0, tmpSide, tmpSide);
          gl.useProgram(tentPass1P.prog);
          gl.uniform1i(tentPass1P.u.uDyeCube, dyeCube.read.attach(0));
          gl.uniformMatrix3fv(tentPass1P.u.uStartCan, false, toColMajor3(startCan1, mat3Scratch));
          gl.uniformMatrix3fv(tentPass1P.u.uStepCan, false, toColMajor3(stepCan1, mat3Scratch));
          gl.uniform1i(tentPass1P.u.uTaps, plan.n1);
          gl.uniform2f(tentPass1P.u.uDstInv, 1 / tmpSide, 1 / tmpSide);
          if (tentPass1P.u.uRmax) gl.uniform1f(tentPass1P.u.uRmax, rMax);
          gl.bindVertexArray(ownedVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          countPass();

          const dt2 = tentT / plan.n2;
          const tau02 = 0.5 * dt2;
          const startRot2 = expSO3(ux, uy, uz, tau02 * th);
          const stepRot2 = expSO3(ux, uy, uz, dt2 * th);

          gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
          gl.viewport(0, 0, wPx, hPx);
          if (Gs.chartId === 0 && !outFbo) {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }
          gl.useProgram(tentPass2P.prog);
          gl.uniform1i(tentPass2P.u.uMeshMode, Gs.chartId === 0 ? 1 : 0);
          gl.uniform1f(tentPass2P.u.uMeshR, meshR);
          gl.uniform1i(tentPass2P.u.uTmp, tentTmpFbo.attach(0));
          gl.uniform1i(tentPass2P.u.uDyeCube, dyeCube.read.attach(1));
          gl.uniform1i(tentPass2P.u.uSphereChart, Gs.chartId);
          gl.uniform1f(tentPass2P.u.uSphereScale, Gs.S);
          gl.uniform2f(tentPass2P.u.uCenter, cx, cy);
          gl.uniform1f(tentPass2P.u.uRpx, Rpx);
          gl.uniform1f(tentPass2P.u.uDpr, curDpr);
          gl.uniform2f(tentPass2P.u.uSize, W, H);
          gl.uniform2f(tentPass2P.u.uInvPxScale, W / wPx, H / hPx);
          gl.uniformMatrix3fv(tentPass2P.u.uPicToDom, false, toColMajor3(Vt, mat3Scratch));
          gl.uniformMatrix3fv(tentPass2P.u.uStartRot, false, toColMajor3(startRot2, mat3Scratch));
          gl.uniformMatrix3fv(tentPass2P.u.uStepRot, false, toColMajor3(stepRot2, mat3Scratch));
          gl.uniform1i(tentPass2P.u.uTaps, plan.n2);
          gl.uniform1f(tentPass2P.u.uDark, dark ? 1.0 : 0.0);
          if (tentPass2P.u.uInvSpan) gl.uniform1f(tentPass2P.u.uInvSpan, 0.5 / rMax);
          gl.drawArrays(gl.TRIANGLES, 0, Gs.chartId === 0 ? 30 : 3);
          countPass();
          gl.bindVertexArray(null);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, null);
          lastFbo = null;
          lastBlurStats = { n1: plan.n1, n2: plan.n2, total: plan.n1 + plan.n2, effective: plan.effective, passes: 2, jitter: false, tentTravel: travelPx };
          return true;
        }
      }
      if (nTaps > 1 && open > 0 && before) {
        lastBlurStats = { n1: nTaps, n2: 0, total: nTaps, effective: nTaps, passes: 1, jitter: true };
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
      gl.viewport(0, 0, wPx, hPx);
      if (Gs.chartId === 0 && !outFbo) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      setPassState();

      gl.useProgram(displayP.prog);
      gl.uniform1i(displayP.u.uMeshMode, Gs.chartId === 0 ? 1 : 0);
      gl.uniform1i(displayP.u.uDyeCube, dyeCube.read.attach(0));
      if (displayP.u.uPeirceLut !== undefined && displayP.u.uPeirceLut !== null) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, lut ? lut.tex : null);
        gl.uniform1i(displayP.u.uPeirceLut, 1);
      }
      if (displayP.u.uUsePeirceLut !== undefined && displayP.u.uUsePeirceLut !== null) {
        gl.uniform1i(displayP.u.uUsePeirceLut, lut ? lut.useLut() : 0);
      }
      gl.uniform1i(displayP.u.uSphereChart, Gs.chartId);
      gl.uniform1f(displayP.u.uSphereScale, Gs.S);
      gl.uniform2f(displayP.u.uPeircePan, Gs.ox, Gs.oy);
      gl.uniform2f(displayP.u.uCenter, cx, cy);
      gl.uniform1f(displayP.u.uRpx, Rpx);
      gl.uniform1f(displayP.u.uMeshR, meshR);
      gl.uniform1f(displayP.u.uDpr, curDpr);
      gl.uniform2f(displayP.u.uSize, W, H);
      gl.uniform2f(displayP.u.uInvPxScale, W / wPx, H / hPx);
      gl.uniform1f(displayP.u.uDark, dark ? 1.0 : 0.0);
      gl.uniform1i(displayP.u.uTaps, nTaps);
      gl.uniform1f(displayP.u.uOpen, open);
      gl.uniform1f(displayP.u.uTurn, turn);
      if (displayP.u.uDyeFaceRes !== undefined && displayP.u.uDyeFaceRes !== null) gl.uniform1f(displayP.u.uDyeFaceRes, DYE_RES);
      if (displayP.u.uFilter !== undefined && displayP.u.uFilter !== null) gl.uniform1i(displayP.u.uFilter, filter ? 1 : 0);
      if (displayP.u.uSimTime !== undefined && displayP.u.uSimTime !== null) gl.uniform1f(displayP.u.uSimTime, simTime);

      const Vt2 = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];
      gl.uniformMatrix3fv(displayP.u.uPicToDom, false, toColMajor3(Vt2, mat3Scratch));
      if (nTaps > 1 && before && before.view) {
        const B = before.view;
        const Bt = [B[0], B[3], B[6], B[1], B[4], B[7], B[2], B[5], B[8]];
        gl.uniformMatrix3fv(displayP.u.uPicToDomPrev, false, toColMajor3(Bt, mat3Scratch));
        const bp = before.peircePan || [Gs.ox, Gs.oy];
        let dux = bp[0] - Gs.ox, duy = bp[1] - Gs.oy;
        if (dux > PEIRCE_TILE) dux -= PEIRCE_PERIOD; else if (dux < -PEIRCE_TILE) dux += PEIRCE_PERIOD;
        if (duy > PEIRCE_TILE) duy -= PEIRCE_PERIOD; else if (duy < -PEIRCE_TILE) duy += PEIRCE_PERIOD;
        gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox + dux, Gs.oy + duy);
      } else {
        gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox, Gs.oy);
      }

      gl.bindVertexArray(ownedVao);
      gl.drawArrays(gl.TRIANGLES, 0, Gs.chartId === 0 ? 30 : 3);
      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      lastFbo = null;
      return true;
    },

    lastBlurStats: () => lastBlurStats,

    destroy() {
      const delCube = (c) => {
        if (!c) return;
        for (let i = 0; i < 6; i++) gl.deleteFramebuffer(c.fbos[i]);
        if (c.mrtFbos) for (let i = 0; i < c.mrtFbos.length; i++) gl.deleteFramebuffer(c.mrtFbos[i]);
        if (c.mrt3Fbos) for (let i = 0; i < c.mrt3Fbos.length; i++) gl.deleteFramebuffer(c.mrt3Fbos[i]);
        gl.deleteTexture(c.tex);
      };
      for (const entry of simPool.values()) {
        delCube(entry.velCube.read); delCube(entry.velCube.write);
        delCube(entry.pressureCube.read); delCube(entry.pressureCube.write);
        delCube(entry.divCube); delCube(entry.curlCube);
      }
      simPool.clear();
      for (const entry of dyePool.values()) {
        delCube(entry.dyeCube.read); delCube(entry.dyeCube.write);
        delCube(entry.dyeTmpCube);
      }
      dyePool.clear();
      if (foldSimFaces) for (const f of foldSimFaces) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
      if (foldDyeFaces) for (const f of foldDyeFaces) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
      const deletedTex = new Set();
      for (const entry of mrtFoldCache.values()) {
        deleteFaceArrayFbo(entry.foldSimArr);
        deleteFaceArrayFbo(entry.foldDyeArr);
        if (entry.groupTex && !deletedTex.has(entry.groupTex)) {
          gl.deleteTexture(entry.groupTex);
          deletedTex.add(entry.groupTex);
        }
      }
      mrtFoldCache.clear();
      if (groupTex && !deletedTex.has(groupTex)) gl.deleteTexture(groupTex);
      for (const w of [1, 3, 6]) {
        const ps = simProgSets[w];
        if (ps) {
          for (const p of Object.values(ps)) if (p && p.prog) gl.deleteProgram(p.prog);
          simProgSets[w] = null;
        }
        const pd = dyeProgSets[w];
        if (pd) {
          for (const k of ['splatDyeP', 'advectDyeP', 'macCormackDyeP']) {
            if (pd[k]) gl.deleteProgram(pd[k].prog);
          }
          for (const p of pd._lazy()) gl.deleteProgram(p.prog);
          dyeProgSets[w] = null;
        }
        const eb = extraBakeFoldProgs[w];
        if (eb) { gl.deleteProgram(eb.prog); extraBakeFoldProgs[w] = null; }
        const ebd = extraBakeFoldDyeProgs[w];
        if (ebd) { gl.deleteProgram(ebd.prog); extraBakeFoldDyeProgs[w] = null; }
      }
      gl.deleteProgram(displayP.prog);
      if (tentPending) { cleanupStagedBatch(tentPending); tentPending = null; }
      if (tentPass1P) { gl.deleteProgram(tentPass1P.prog); tentPass1P = null; }
      if (tentPass2P) { gl.deleteProgram(tentPass2P.prog); tentPass2P = null; }
      if (tentTmpFbo) { gl.deleteFramebuffer(tentTmpFbo.fbo); gl.deleteTexture(tentTmpFbo.tex); tentTmpFbo = null; }
      if (peirceLut) { peirceLut.dispose(); peirceLut = null; }
    },
  };
}
