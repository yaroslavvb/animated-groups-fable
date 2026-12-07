import {
  LEVEL_RATIO,
  WINDOW_SLOTS,
  MAX_ZOOM,
  clampCamera,
  localDomainSize,
  viewportLocalSize,
  selectInfiniteLevels,
  computeLevelDetailWeight,
  computeSlotDomainInBase,
  snapSlotCenterInBase,
  rebaseCameraAndSlots,
  computeChildToParentUV,
  computeCameraToSlotUV,
  computeRelativeScaleDt,
  computeSubcycleSchedule,
} from './math.js';
import {
  findBalancedBoundaryFromBuffer,
  computeDiveSteeringFromBuffer,
  analyzePhiField,
} from './stats.js';
import {
  FLOW_PRESETS,
  computeFlowRegime,
  computeBaseSpeed,
  computeKinematicViscosity,
  generateTwoFluidSplatColor,
} from './flow.js';
import {
  QUAD_VS,
  COPY_FS,
  SHIFT_AND_INIT_FS,
  INIT_CHANNEL_FS,
  CHANNEL_BC_FS,
  VISCOSITY_FS,
  SPLAT_FS,
  VEL_MEAN_FS,
  VEL_RENORM_FS,
  CURL_FS,
  VORTICITY_CASCADE_FS,
  DIVERGENCE_FS,
  CLEAR_FS,
  PRESSURE_FS,
  GRADIENT_SUBTRACT_FS,
  ADVECTION_SL_FS,
  MACCORMACK_FS,
  RESTRICT_FS,
  COMPOSITE_FS,
  EDGE_SAMPLE_FS,
  BLOOM_PREFILTER_FS,
  BLOOM_BLUR_FS,
  BLOOM_FINAL_FS,
  SUNRAYS_MASK_FS,
  SUNRAYS_FS,
  BLUR_1D_FS,
  FINAL_DISPLAY_FS,
  SHARPNESS_SAMPLE_FS,
} from './shaders.js';

export const DEFAULT_CONFIG = {
  preset: 'mixing',
  flowSpeed: 1.05,
  viscosity: 1.0,
  perturbation: 1.0,
  streamlines: 0.75,
  cascadeDetail: 1.0,
  sharpAdvection: true,
  timeScale: 'auto',
  curl: 26,
  densityDissipation: 0.25,
  velocityDissipation: 0.18,
  pressure: 0.8,
  pressureIterations: 18,
  splatRadius: 0.25,
  splatForce: 6000,
  shading: true,
  bloom: true,
  bloomIntensity: 0.28,
  bloomThreshold: 0.72,
  bloomSoftKnee: 0.65,
  sunrays: false,
  sunraysWeight: 0.85,
  quality: 'auto',
  showLevels: false,
  paused: false,
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapMod256(n) {
  return ((n % 256) + 256) % 256;
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(`WebGL2 shader compile failed:\n${info}`);
  }
  return shader;
}

function createProgram(gl, vsShader, fsSource) {
  const fsShader = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  gl.attachShader(program, vsShader);
  gl.attachShader(program, fsShader);
  gl.linkProgram(program);
  gl.deleteShader(fsShader);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || 'Unknown program link error';
    gl.deleteProgram(program);
    throw new Error(`WebGL2 program link failed:\n${info}`);
  }

  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (!info) continue;
    const loc = gl.getUniformLocation(program, info.name);
    uniforms[info.name] = loc;
    if (info.name.endsWith('[0]')) {
      uniforms[info.name.slice(0, -3)] = loc;
    }
  }
  return { program, uniforms };
}

function supportRenderTextureFormat(gl, internalFormat, format, type) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, format, type, null);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.deleteFramebuffer(fbo);
  gl.deleteTexture(tex);
  // Drain any driver probe error so subsequent runtime calls start clean
  while (gl.getError() !== gl.NO_ERROR) {
    // noop
  }
  return status === gl.FRAMEBUFFER_COMPLETE;
}

function detectFormats(gl) {
  gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');

  const rgba8 = { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, isFloat: false };
  const rgba16f = supportRenderTextureFormat(gl, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT)
    ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, isFloat: true }
    : rgba8;
  const rg16f = supportRenderTextureFormat(gl, gl.RG16F, gl.RG, gl.HALF_FLOAT)
    ? { internalFormat: gl.RG16F, format: gl.RG, type: gl.HALF_FLOAT, isFloat: true }
    : rgba16f;
  const r16f = supportRenderTextureFormat(gl, gl.R16F, gl.RED, gl.HALF_FLOAT)
    ? { internalFormat: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, isFloat: true }
    : rgba16f;

  return {
    dye: rgba16f,
    vel: rg16f,
    scalar: r16f,
    rgba8,
    floatSupported: rgba16f.isFloat,
  };
}

function isLikelyMobile(cssW, cssH) {
  if (typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return true;
  }
  return Math.min(cssW, cssH) < 600;
}

/**
 * Create a multi-scale WebGL2 turbulent fluid solver bound to `canvas`.
 * @param {HTMLCanvasElement} canvas
 * @param {Partial<typeof DEFAULT_CONFIG>} [initialConfig]
 */
export function createFluidSolver(canvas, initialConfig = {}) {
  const config = { ...DEFAULT_CONFIG, ...initialConfig };

  const gl = canvas.getContext('webgl2', {
    alpha: false,
    depth: false,
    stencil: false,
    antialias: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  if (!gl) {
    throw new Error('WebGL2 is required for turbulence-multi-scale');
  }

  const formats = detectFormats(gl);
  const quadVao = gl.createVertexArray();
  gl.bindVertexArray(quadVao);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.STENCIL_TEST);
  gl.disable(gl.BLEND);

  const vsShader = compileShader(gl, gl.VERTEX_SHADER, QUAD_VS);
  const programs = {
    copy: createProgram(gl, vsShader, COPY_FS),
    shiftInit: createProgram(gl, vsShader, SHIFT_AND_INIT_FS),
    initChannel: createProgram(gl, vsShader, INIT_CHANNEL_FS),
    channelBC: createProgram(gl, vsShader, CHANNEL_BC_FS),
    viscosity: createProgram(gl, vsShader, VISCOSITY_FS),
    splat: createProgram(gl, vsShader, SPLAT_FS),
    velMean: createProgram(gl, vsShader, VEL_MEAN_FS),
    velRenorm: createProgram(gl, vsShader, VEL_RENORM_FS),
    curl: createProgram(gl, vsShader, CURL_FS),
    vorticityCascade: createProgram(gl, vsShader, VORTICITY_CASCADE_FS),
    divergence: createProgram(gl, vsShader, DIVERGENCE_FS),
    clear: createProgram(gl, vsShader, CLEAR_FS),
    pressure: createProgram(gl, vsShader, PRESSURE_FS),
    gradSub: createProgram(gl, vsShader, GRADIENT_SUBTRACT_FS),
    advectSL: createProgram(gl, vsShader, ADVECTION_SL_FS),
    maccormack: createProgram(gl, vsShader, MACCORMACK_FS),
    restrict: createProgram(gl, vsShader, RESTRICT_FS),
    composite: createProgram(gl, vsShader, COMPOSITE_FS),
    edgeSample: createProgram(gl, vsShader, EDGE_SAMPLE_FS),
    bloomPrefilter: createProgram(gl, vsShader, BLOOM_PREFILTER_FS),
    bloomBlur: createProgram(gl, vsShader, BLOOM_BLUR_FS),
    bloomFinal: createProgram(gl, vsShader, BLOOM_FINAL_FS),
    sunraysMask: createProgram(gl, vsShader, SUNRAYS_MASK_FS),
    sunrays: createProgram(gl, vsShader, SUNRAYS_FS),
    blur1d: createProgram(gl, vsShader, BLUR_1D_FS),
    finalDisplay: createProgram(gl, vsShader, FINAL_DISPLAY_FS),
    sharpnessSample: createProgram(gl, vsShader, SHARPNESS_SAMPLE_FS),
  };
  gl.deleteShader(vsShader);

  function createFBO(w, h, fmt, filter = gl.LINEAR) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internalFormat, w, h, 0, fmt.format, fmt.type, null);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    return {
      texture: tex,
      fbo,
      width: w,
      height: h,
      texelSizeX: 1 / w,
      texelSizeY: 1 / h,
    };
  }

  function destroyFBO(target) {
    if (!target) return;
    gl.deleteFramebuffer(target.fbo);
    gl.deleteTexture(target.texture);
  }

  function createDoubleFBO(w, h, fmt, filter = gl.LINEAR) {
    let fbo1 = createFBO(w, h, fmt, filter);
    let fbo2 = createFBO(w, h, fmt, filter);
    return {
      width: w,
      height: h,
      texelSizeX: 1 / w,
      texelSizeY: 1 / h,
      get read() {
        return fbo1;
      },
      get write() {
        return fbo2;
      },
      swap() {
        const tmp = fbo1;
        fbo1 = fbo2;
        fbo2 = tmp;
      },
      destroy() {
        destroyFBO(fbo1);
        destroyFBO(fbo2);
      },
    };
  }

  function clearFBO(target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.width, target.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function blit(target, w, h) {
    gl.bindVertexArray(quadVao);
    if (target === null) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, target.width, target.height);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function bindTex(unit, fboOrTex) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, fboOrTex.texture || fboOrTex);
    return unit;
  }

  function useProg(prog) {
    gl.useProgram(prog.program);
    return prog.uniforms;
  }

  function copyFBO(src, dst) {
    const u = useProg(programs.copy);
    gl.uniform1i(u.uTexture, bindTex(0, src));
    blit(dst);
  }

  // Solver state
  let destroyed = false;
  let cssW = Math.max(1, canvas.clientWidth || canvas.width || 800);
  let cssH = Math.max(1, canvas.clientHeight || canvas.height || 600);
  let dpr = Math.min(2, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1);
  let aspect = cssW / cssH;

  let simW = 0;
  let simH = 0;
  let dyeW = 0;
  let dyeH = 0;
  let dyeMult = 5;
  let viewW = 0;
  let viewH = 0;

  let frameIndex = 0;
  let simTime = 0;
  let inletPhase = 0;
  let lastSteppedCount = 0;
  let lastGlError = 0;
  const smoothRenorm = { sweepX: 0, sweepY: 0, gain: 1.0 };
  let lastCam = {
    baseOctave: 0,
    log2Zoom: 0,
    relX: 0,
    relY: 0,
    cx: 0,
    cy: 0,
    zoom: 1.0,
  };

  // Shared scratch & post-process targets
  let zeroScalarFBO = createFBO(4, 4, formats.scalar, gl.NEAREST);
  let curlFBO = null;
  let divFBO = null;
  let velTempA = null;
  let velTempB = null;
  let dyeTempA = null;
  let dyeTempB = null;

  let viewHDR = null;
  let bloomBase = null;
  let bloomMips = [];
  let sunraysFBO = null;
  let sunraysTempFBO = null;

  const velMeanFBO = createFBO(8, 8, formats.rgba8, gl.NEAREST);
  const velMeanPixels = new Uint8Array(8 * 8 * 4);
  const sharpnessFBO = createFBO(256, 256, formats.rgba8, gl.NEAREST);
  const sharpPixels = new Uint8Array(256 * 256 * 4);
  const edgeFBO = createFBO(128, 128, formats.rgba8, gl.NEAREST);
  const edgePixels = new Uint8Array(128 * 128 * 4);
  const diveEdgeFBO = createFBO(64, 64, formats.rgba8, gl.NEAREST);
  const diveEdgePixels = new Uint8Array(64 * 64 * 4);
  const seamPhiLo = new Float32Array(64 * 64);
  const seamPhiHi = new Float32Array(64 * 64);
  const phiStatsBuf = new Float32Array(128 * 128);

  // Preallocated splat uniform batch buffers
  const splatPointsBuf = new Float32Array(16);
  const splatRadiiBuf = new Float32Array(8);
  const splatValuesBuf = new Float32Array(32);

  // O(1)-VRAM architecture: pinnedRoot (octave 0) + 6-slot recyclable GPU ring
  let pinnedRoot = null;
  const slotPool = [];
  const activeSlots = new Map();
  const freeSlots = [];

  function computeGridDims(wCss, hCss) {
    const asp = wCss / Math.max(1, hCss);
    let mode = config.quality;
    if (mode === 'auto') {
      mode = isLikelyMobile(wCss, hCss) ? 'medium' : 'high';
    }
    const simMin = mode === 'medium' ? 96 : 128;
    const mult = mode === 'medium' ? 4 : 5;
    let sW;
    let sH;
    if (asp >= 1) {
      sH = simMin;
      sW = Math.min(320, Math.max(simMin, Math.round(simMin * asp)));
    } else {
      sW = simMin;
      sH = Math.min(320, Math.max(simMin, Math.round(simMin / asp)));
    }
    return { simW: sW, simH: sH, dyeW: sW * mult, dyeH: sH * mult, dyeMult: mult };
  }

  function createSlot(slotId) {
    return {
      slotId,
      octave: -1,
      level: -1,
      initialized: false,
      age: 0,
      eddyTime: 0,
      ix: 0,
      iy: 0,
      noiseX: 0,
      noiseY: 0,
      cx: 0,
      cy: 0,
      w: 0,
      h: 0,
      vel: createDoubleFBO(simW, simH, formats.vel, gl.LINEAR),
      dye: createDoubleFBO(dyeW, dyeH, formats.dye, gl.LINEAR),
      pressure: createDoubleFBO(simW, simH, formats.scalar, gl.NEAREST),
    };
  }

  function destroySlot(slot) {
    if (!slot) return;
    slot.vel.destroy();
    slot.dye.destroy();
    slot.pressure.destroy();
  }

  function ensureRingAllocated() {
    if (!pinnedRoot) {
      pinnedRoot = createSlot(-1);
      pinnedRoot.octave = 0;
      pinnedRoot.level = 0;
    }
    if (slotPool.length === 0) {
      for (let i = 0; i < WINDOW_SLOTS; i++) {
        const slot = createSlot(i);
        slotPool.push(slot);
        freeSlots.push(slot);
      }
    }
  }

  function getSlot(L) {
    if (L === 0) return pinnedRoot;
    return activeSlots.get(L) || null;
  }

  function recycleSlot(L) {
    if (L === 0) return; // Never recycle pinnedRoot
    const slot = activeSlots.get(L);
    if (!slot) return;
    activeSlots.delete(L);
    slot.octave = -1;
    slot.level = -1;
    slot.initialized = false;
    slot.age = 0;
    freeSlots.push(slot);
  }

  function acquireSlot(L) {
    if (L === 0) return pinnedRoot;
    if (activeSlots.has(L)) return activeSlots.get(L);
    let slot = freeSlots.pop();
    if (!slot) {
      let farOct = -1;
      let farDist = -1;
      for (const k of activeSlots.keys()) {
        const d = Math.abs(k - L);
        if (d > farDist) {
          farDist = d;
          farOct = k;
        }
      }
      if (farOct >= 0) {
        recycleSlot(farOct);
        slot = freeSlots.pop();
      }
    }
    slot.octave = L;
    slot.level = L;
    slot.initialized = false;
    activeSlots.set(L, slot);
    return slot;
  }

  function getActiveLevelCount() {
    return (pinnedRoot && pinnedRoot.initialized ? 1 : 0) + activeSlots.size;
  }

  function normalizeCam(cam) {
    if (!cam) return lastCam;
    if (typeof cam.log2Zoom !== 'number' || !Number.isFinite(cam.log2Zoom)) {
      cam.baseOctave = typeof cam.baseOctave === 'number' ? cam.baseOctave : 0;
      cam.log2Zoom = Math.log2(Math.max(1, cam.zoom || 1));
      cam.relX = typeof cam.relX === 'number' ? cam.relX : (cam.cx || 0);
      cam.relY = typeof cam.relY === 'number' ? cam.relY : (cam.cy || 0);
    }
    clampCamera(cam, aspect);
    lastCam = {
      baseOctave: cam.baseOctave,
      log2Zoom: cam.log2Zoom,
      relX: cam.relX,
      relY: cam.relY,
      cx: cam.cx || 0,
      cy: cam.cy || 0,
      zoom: cam.zoom || 1.0,
    };
    return cam;
  }

  function destroyScratch() {
    destroyFBO(curlFBO); curlFBO = null;
    destroyFBO(divFBO); divFBO = null;
    destroyFBO(velTempA); velTempA = null;
    destroyFBO(velTempB); velTempB = null;
    destroyFBO(dyeTempA); dyeTempA = null;
    destroyFBO(dyeTempB); dyeTempB = null;
  }

  function allocateScratch() {
    destroyScratch();
    curlFBO = createFBO(simW, simH, formats.scalar, gl.NEAREST);
    divFBO = createFBO(simW, simH, formats.scalar, gl.NEAREST);
    velTempA = createFBO(simW, simH, formats.vel, gl.LINEAR);
    velTempB = createFBO(simW, simH, formats.vel, gl.LINEAR);
    dyeTempA = createFBO(dyeW, dyeH, formats.dye, gl.LINEAR);
    dyeTempB = createFBO(dyeW, dyeH, formats.dye, gl.LINEAR);
  }

  function destroyPostFBOs() {
    destroyFBO(viewHDR); viewHDR = null;
    destroyFBO(bloomBase); bloomBase = null;
    for (const f of bloomMips) destroyFBO(f);
    bloomMips = [];
    destroyFBO(sunraysFBO); sunraysFBO = null;
    destroyFBO(sunraysTempFBO); sunraysTempFBO = null;
  }

  function allocatePostFBOs(vW, vH) {
    destroyPostFBOs();
    viewHDR = createFBO(vW, vH, formats.dye, gl.LINEAR);

    const asp = vW / Math.max(1, vH);
    const bBase = 256;
    const bW = asp >= 1 ? Math.round(bBase * asp) : bBase;
    const bH = asp >= 1 ? bBase : Math.round(bBase / asp);
    bloomBase = createFBO(Math.max(4, bW), Math.max(4, bH), formats.dye, gl.LINEAR);

    let mw = Math.max(4, bW >> 1);
    let mh = Math.max(4, bH >> 1);
    for (let i = 0; i < 7; i++) {
      if (mw < 4 || mh < 4) break;
      bloomMips.push(createFBO(mw, mh, formats.dye, gl.LINEAR));
      mw >>= 1;
      mh >>= 1;
    }

    const sBase = 196;
    const sW = asp >= 1 ? Math.round(sBase * asp) : sBase;
    const sH = asp >= 1 ? sBase : Math.round(sBase / asp);
    sunraysFBO = createFBO(Math.max(8, sW), Math.max(8, sH), formats.scalar, gl.LINEAR);
    sunraysTempFBO = createFBO(Math.max(8, sW), Math.max(8, sH), formats.scalar, gl.LINEAR);
  }

  function initLevelZero(lvl) {
    const preset = FLOW_PRESETS[config.preset] || FLOW_PRESETS.mixing;
    const regime = computeFlowRegime(config.flowSpeed, config.viscosity, config.preset);
    const baseSpeed = computeBaseSpeed(config.flowSpeed);

    if (preset.presetId === 0) {
      clearFBO(lvl.vel.read);
      clearFBO(lvl.vel.write);
      clearFBO(lvl.dye.read);
      clearFBO(lvl.dye.write);
    } else {
      const u = useProg(programs.initChannel);
      gl.uniform1i(u.uPresetId, preset.presetId);
      gl.uniform1f(u.uBaseSpeed, baseSpeed);
      gl.uniform2f(u.uDomainSize, lvl.w, lvl.h);
      gl.uniform1f(u.uInletPhase, inletPhase);
      gl.uniform1f(u.uStreamlines, config.streamlines);
      gl.uniform1f(u.uTurbFactor, regime.turbFactor);
      gl.uniform1f(u.uPerturbation, config.perturbation);

      gl.uniform1i(u.uIsVel, 1);
      blit(lvl.vel.write);
      lvl.vel.swap();
      copyFBO(lvl.vel.read, lvl.vel.write);

      useProg(programs.initChannel);
      gl.uniform1i(u.uIsVel, 0);
      blit(lvl.dye.write);
      lvl.dye.swap();
      copyFBO(lvl.dye.read, lvl.dye.write);
    }
    clearFBO(lvl.pressure.read);
    clearFBO(lvl.pressure.write);
    lvl.eddyTime = simTime % 1024;
  }

  function applyChannelBC(lvl, regime, preset, baseSpeed, velOnly = false) {
    const u = useProg(programs.channelBC);
    gl.uniform1i(u.uPresetId, preset.presetId);
    gl.uniform1f(u.uBaseSpeed, baseSpeed);
    gl.uniform2f(u.uDomainSize, lvl.w, lvl.h);
    gl.uniform1f(u.uInletPhase, inletPhase);
    gl.uniform1f(u.uStreamlines, config.streamlines);
    gl.uniform1f(u.uTurbFactor, regime.turbFactor);
    gl.uniform1f(u.uPerturbation, config.perturbation);

    gl.uniform1i(u.uIsVel, 1);
    gl.uniform1i(u.uTexture, bindTex(0, lvl.vel.read));
    blit(lvl.vel.write);
    lvl.vel.swap();

    if (!velOnly) {
      gl.uniform1i(u.uIsVel, 0);
      gl.uniform1i(u.uTexture, bindTex(0, lvl.dye.read));
      blit(lvl.dye.write);
      lvl.dye.swap();
    }
  }

  function applyViscosity(lvl, alpha, iters) {
    copyFBO(lvl.vel.read, velTempA);
    const u = useProg(programs.viscosity);
    gl.uniform1i(u.uVel0, bindTex(1, velTempA));
    gl.uniform2f(u.uTexelSize, lvl.vel.texelSizeX, lvl.vel.texelSizeY);
    gl.uniform1f(u.uAlpha, alpha);
    for (let i = 0; i < iters; i++) {
      gl.uniform1i(u.uVel, bindTex(0, lvl.vel.read));
      blit(lvl.vel.write);
      lvl.vel.swap();
    }
  }

  function runShiftAndInit(doubleFbo, parentTex, shiftX, shiftY, forceInit, hasParent, childToParent, isVel, channelMode, noiseOrigin, eddyTime, turbFactor, seedSharpen = false) {
    const u = useProg(programs.shiftInit);
    gl.uniform1i(u.uSelf, bindTex(0, doubleFbo.read));
    gl.uniform1i(u.uParent, bindTex(1, parentTex || zeroScalarFBO));
    gl.uniform2i(u.uSize, doubleFbo.width, doubleFbo.height);
    gl.uniform2i(u.uShiftTexels, shiftX, shiftY);
    gl.uniform1i(u.uForceInit, forceInit ? 1 : 0);
    gl.uniform1i(u.uHasParent, hasParent ? 1 : 0);
    gl.uniform2f(u.uParentOffset, childToParent.offsetX, childToParent.offsetY);
    gl.uniform2f(u.uParentScale, childToParent.scaleX, childToParent.scaleY);
    gl.uniform1i(u.uIsVel, isVel ? 1 : 0);
    gl.uniform1i(u.uChannelMode, channelMode);
    gl.uniform1f(u.uTurbFactor, turbFactor);
    gl.uniform2f(u.uSimSize, simW, simH);
    gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
    gl.uniform1f(u.uTime, eddyTime);
    gl.uniform1i(u.uSeedSharpen, seedSharpen ? 1 : 0);
    blit(doubleFbo.write);
    doubleFbo.swap();
  }

  function measureSlotVelocityStats(slot) {
    const velRange = 12.0;
    const u = useProg(programs.velMean);
    gl.uniform1i(u.uVelocity, bindTex(0, slot.vel.read));
    gl.uniform1f(u.uVelRange, velRange);
    blit(velMeanFBO);

    gl.bindFramebuffer(gl.FRAMEBUFFER, velMeanFBO.fbo);
    gl.readPixels(0, 0, 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, velMeanPixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    let sumVx = 0;
    let sumVy = 0;
    let sumE = 0;
    const n = 64;
    for (let i = 0; i < n; i++) {
      const idx = i * 4;
      const vx = ((velMeanPixels[idx] / 255) * 2 - 1) * velRange;
      const vy = ((velMeanPixels[idx + 1] / 255) * 2 - 1) * velRange;
      const e = (velMeanPixels[idx + 2] / 255) * velRange * velRange;
      sumVx += vx;
      sumVy += vy;
      sumE += e;
    }
    const meanVx = sumVx / n;
    const meanVy = sumVy / n;
    const meanE = sumE / n;
    const varV = Math.max(0, meanE - (meanVx * meanVx + meanVy * meanVy));
    return { meanVx, meanVy, rms: Math.sqrt(varV) };
  }

  function applyVelRenorm(slot, sweepX, sweepY, gain, maxVel = 12.0) {
    const u = useProg(programs.velRenorm);
    gl.uniform1i(u.uVelocity, bindTex(0, slot.vel.read));
    gl.uniform2f(u.uSweep, sweepX, sweepY);
    gl.uniform1f(u.uGain, gain);
    gl.uniform1f(u.uMaxVel, maxVel);
    blit(slot.vel.write);
    slot.vel.swap();
  }

  function computeRenormParams(vStats, turbFactor) {
    const targetRms = 0.55;
    const rawGain = vStats.rms > 0.04 ? clamp(targetRms / vStats.rms, 0.78, 1.32) : 1.0;
    const gain = turbFactor > 0.001 ? 1.0 + (rawGain - 1.0) * turbFactor : 1.0;
    return { sweepX: vStats.meanVx, sweepY: vStats.meanVy, gain };
  }

  function renderEdgeSampleTo(targetFBO, targetPixels, N, loSlot, hiSlot, loUV, hiUV, blend, hasHi) {
    const u = useProg(programs.edgeSample);
    gl.uniform1i(u.uLoTex, bindTex(0, loSlot.dye.read));
    gl.uniform1i(u.uHiTex, bindTex(1, hiSlot.dye.read));
    gl.uniform2f(u.uLoOffset, loUV.offsetX, loUV.offsetY);
    gl.uniform2f(u.uLoScale, loUV.scaleX, loUV.scaleY);
    gl.uniform2f(u.uHiOffset, hiUV.offsetX, hiUV.offsetY);
    gl.uniform2f(u.uHiScale, hiUV.scaleX, hiUV.scaleY);
    gl.uniform2f(u.uSampleTexel, 1 / N, 1 / N);
    gl.uniform1f(u.uBlend, blend);
    gl.uniform1i(u.uHasHi, hasHi ? 1 : 0);
    blit(targetFBO);

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFBO.fbo);
    gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, targetPixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function renderEdgeSample(loSlot, hiSlot, loUV, hiUV, blend, hasHi) {
    renderEdgeSampleTo(edgeFBO, edgePixels, 128, loSlot, hiSlot, loUV, hiUV, blend, hasHi);
  }

  function findSlotBoundaryUV(slot) {
    const idUV = { offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };
    renderEdgeSample(slot, slot, idUV, idUV, 0, false);
    return findBalancedBoundaryFromBuffer(edgePixels, 128, 128);
  }

  function seedBaseSlotFromSource(seedSlot, newBase, channelMode, turbFactor) {
    let srcSlot = seedSlot;
    let bnd = findSlotBoundaryUV(srcSlot);
    if (!bnd.found && srcSlot !== pinnedRoot && pinnedRoot && pinnedRoot.initialized) {
      srcSlot = pinnedRoot;
      bnd = findSlotBoundaryUV(srcSlot);
    }
    const uB = bnd.found ? bnd.u : 0.5;
    const vB = bnd.found ? bnd.v : 0.5;
    const dJump = Math.max(1, newBase - srcSlot.octave);
    const zoomSub = Math.pow(2, -Math.min(2, dJump));
    const offX = clamp(uB - 0.5 * zoomSub, 0, 1 - zoomSub);
    const offY = clamp(vB - 0.5 * zoomSub, 0, 1 - zoomSub);
    const c2pSeed = { offsetX: offX, offsetY: offY, scaleX: zoomSub, scaleY: zoomSub };

    const baseSlot = acquireSlot(newBase);
    const dom = computeSlotDomainInBase(newBase, newBase, aspect);
    baseSlot.cx = 0;
    baseSlot.cy = 0;
    baseSlot.ix = 0;
    baseSlot.iy = 0;
    baseSlot.noiseX = 0;
    baseSlot.noiseY = 0;
    baseSlot.w = dom.w;
    baseSlot.h = dom.h;
    baseSlot.eddyTime = srcSlot.eddyTime % 1024;

    runShiftAndInit(baseSlot.vel, srcSlot.vel.read, 0, 0, true, true, c2pSeed, true, channelMode, [0, 0], baseSlot.eddyTime, turbFactor, false);
    runShiftAndInit(baseSlot.dye, srcSlot.dye.read, 0, 0, true, true, c2pSeed, false, channelMode, [0, 0], baseSlot.eddyTime, turbFactor, true);
    clearFBO(baseSlot.pressure.read);
    clearFBO(baseSlot.pressure.write);
    baseSlot.initialized = true;
    baseSlot.age = 0;

    const vStats = measureSlotVelocityStats(baseSlot);
    const { sweepX, sweepY, gain } = computeRenormParams(vStats, turbFactor);
    applyVelRenorm(baseSlot, sweepX, sweepY, gain, 12.0);
    return baseSlot;
  }

  function ensurePinnedRootInitialized() {
    ensureRingAllocated();
    if (!pinnedRoot.initialized) {
      const dom0 = localDomainSize(aspect);
      pinnedRoot.octave = 0;
      pinnedRoot.level = 0;
      pinnedRoot.cx = 0;
      pinnedRoot.cy = 0;
      pinnedRoot.ix = 0;
      pinnedRoot.iy = 0;
      pinnedRoot.noiseX = 0;
      pinnedRoot.noiseY = 0;
      pinnedRoot.w = dom0.w;
      pinnedRoot.h = dom0.h;
      initLevelZero(pinnedRoot);
      pinnedRoot.initialized = true;
    } else {
      const dom0 = localDomainSize(aspect);
      pinnedRoot.w = dom0.w;
      pinnedRoot.h = dom0.h;
    }
  }

  function syncLevels(cam) {
    normalizeCam(cam);
    ensurePinnedRootInitialized();

    const sel = selectInfiniteLevels(cam.log2Zoom);
    const newBase = sel.baseOctave;
    const oldBase = cam.baseOctave | 0;
    const preset = FLOW_PRESETS[config.preset] || FLOW_PRESETS.mixing;
    const channelMode = preset.presetId > 0 ? 1 : 0;
    const regime = computeFlowRegime(config.flowSpeed, config.viscosity, config.preset);
    const turbFactor = channelMode ? regime.turbFactor : 1.0;

    if (newBase > oldBase) {
      const newBaseSlot = activeSlots.get(newBase);
      if (newBaseSlot && newBaseSlot.initialized) {
        // Incremental rebase up: rebase coordinates without discrete velocity jumps (smoothRenorm handles drift continuously)
        const survivingSlots = [];
        for (const [oct, slot] of activeSlots.entries()) {
          if (oct >= newBase && slot.initialized) {
            survivingSlots.push(slot);
          }
        }
        survivingSlots.sort((a, b) => a.octave - b.octave);
        const anchorX = newBaseSlot.cx;
        const anchorY = newBaseSlot.cy;
        rebaseCameraAndSlots(cam, survivingSlots, newBase, anchorX, anchorY);
        for (const slot of survivingSlots) {
          const dom = computeSlotDomainInBase(slot.octave, newBase, aspect);
          slot.w = dom.w;
          slot.h = dom.h;
          const snapped = snapSlotCenterInBase(slot.cx, slot.cy, slot.octave, newBase, aspect, simW, simH);
          slot.ix = snapped.ix;
          slot.iy = snapped.iy;
        }
        for (const oct of [...activeSlots.keys()]) {
          if (oct < newBase) recycleSlot(oct);
        }
      } else {
        // Deep direct jump (e.g. setLogZoom(65) or 1100): seed newBase from finest existing slot (or pinnedRoot)
        let seedSlot = pinnedRoot;
        let maxFound = 0;
        for (const [oct, slot] of activeSlots.entries()) {
          if (slot.initialized && oct > maxFound) {
            maxFound = oct;
            seedSlot = slot;
          }
        }
        for (const oct of [...activeSlots.keys()]) {
          if (oct !== seedSlot.octave) recycleSlot(oct);
        }
        cam.baseOctave = newBase;
        cam.relX = 0;
        cam.relY = 0;
        clampCamera(cam, aspect);
        seedBaseSlotFromSource(seedSlot, newBase, channelMode, turbFactor);
        if (seedSlot !== pinnedRoot && seedSlot.octave !== newBase) {
          recycleSlot(seedSlot.octave);
        }
      }
    } else if (newBase < oldBase) {
      if (newBase === 0) {
        // Return smoothly to pinnedRoot
        const surviving = [];
        for (const [oct, slot] of activeSlots.entries()) {
          if (oct > 0 && oct <= sel.maxActive && slot.initialized) {
            surviving.push(slot);
          } else {
            recycleSlot(oct);
          }
        }
        if (oldBase <= 4 && surviving.length > 0 && typeof cam.cx === 'number' && Number.isFinite(cam.cx)) {
          cam.baseOctave = 0;
          cam.relX = cam.cx;
          cam.relY = cam.cy;
          clampCamera(cam, aspect);
          for (const slot of surviving) {
            recycleSlot(slot.octave);
          }
        } else {
          for (const slot of surviving) {
            recycleSlot(slot.octave);
          }
          cam.baseOctave = 0;
          cam.relX = typeof cam.cx === 'number' && Number.isFinite(cam.cx) ? cam.cx : 0;
          cam.relY = typeof cam.cy === 'number' && Number.isFinite(cam.cy) ? cam.cy : 0;
          clampCamera(cam, aspect);
        }
      } else if (oldBase - newBase <= 4 && activeSlots.has(oldBase) && activeSlots.get(oldBase).initialized) {
        // Zooming out partway: rebase surviving slots down to newBase and synthesize missing coarse parents
        const surviving = [];
        for (const [oct, slot] of activeSlots.entries()) {
          if (oct >= oldBase && oct <= sel.maxActive && slot.initialized) {
            surviving.push(slot);
          } else {
            recycleSlot(oct);
          }
        }
        surviving.sort((a, b) => a.octave - b.octave);
        const anchor = activeSlots.get(oldBase);
        const anchorX = anchor ? anchor.cx : cam.relX;
        const anchorY = anchor ? anchor.cy : cam.relY;
        rebaseCameraAndSlots(cam, surviving, newBase, anchorX, anchorY);
        for (const slot of surviving) {
          const dom = computeSlotDomainInBase(slot.octave, newBase, aspect);
          slot.w = dom.w;
          slot.h = dom.h;
          const snapped = snapSlotCenterInBase(slot.cx, slot.cy, slot.octave, newBase, aspect, simW, simH);
          slot.ix = snapped.ix;
          slot.iy = snapped.iy;
        }
        for (let L = oldBase - 1; L >= newBase; L--) {
          const child = getSlot(L + 1);
          const coarse = acquireSlot(L);
          const dom = computeSlotDomainInBase(L, newBase, aspect);
          const snapped = snapSlotCenterInBase(cam.relX, cam.relY, L, newBase, aspect, simW, simH);
          coarse.cx = snapped.cx;
          coarse.cy = snapped.cy;
          coarse.ix = snapped.ix;
          coarse.iy = snapped.iy;
          coarse.noiseX = wrapMod256(snapped.ix);
          coarse.noiseY = wrapMod256(snapped.iy);
          coarse.w = dom.w;
          coarse.h = dom.h;
          if (child && child.initialized) {
            const coarseRect = { cx: coarse.cx, cy: coarse.cy, w: coarse.w, h: coarse.h };
            const childRect = { cx: child.cx, cy: child.cy, w: child.w, h: child.h };
            const c2c = computeChildToParentUV(coarseRect, childRect);
            coarse.eddyTime = child.eddyTime % 1024;
            runShiftAndInit(coarse.vel, child.vel.read, 0, 0, true, true, c2c, true, channelMode, [coarse.noiseX, coarse.noiseY], coarse.eddyTime, turbFactor);
            runShiftAndInit(coarse.dye, child.dye.read, 0, 0, true, true, c2c, false, channelMode, [coarse.noiseX, coarse.noiseY], coarse.eddyTime, turbFactor);
            clearFBO(coarse.pressure.read);
            clearFBO(coarse.pressure.write);
            coarse.initialized = true;
          }
        }
      } else {
        // Large zoom-out jump to intermediate octave: re-seed from pinnedRoot
        for (const oct of [...activeSlots.keys()]) {
          recycleSlot(oct);
        }
        cam.baseOctave = newBase;
        cam.relX = 0;
        cam.relY = 0;
        clampCamera(cam, aspect);
        seedBaseSlotFromSource(pinnedRoot, newBase, channelMode, turbFactor);
      }
    }

    // Recycle any slots outside [minKeep..sel.hi] so lookahead slots never pre-diverge before birth
    const minKeep = Math.min(cam.baseOctave, sel.minActive);
    for (const oct of [...activeSlots.keys()]) {
      if (oct < minKeep || oct > sel.hi) {
        recycleSlot(oct);
      }
    }

    // Ensure [startLoop..sel.hi] are allocated, initialized on demand, and integer-snapped in cam.baseOctave frame
    const startLoop = Math.max(0, Math.min(cam.baseOctave, sel.minActive));
    for (let L = startLoop; L <= sel.hi; L++) {
      if (L === 0) {
        ensurePinnedRootInitialized();
        continue;
      }
      const slot = acquireSlot(L);
      const dom = computeSlotDomainInBase(L, cam.baseOctave, aspect);
      const snapped = snapSlotCenterInBase(cam.relX, cam.relY, L, cam.baseOctave, aspect, simW, simH);
      const parent = L > cam.baseOctave ? getSlot(L - 1) : null;
      const hasParent = Boolean(parent && parent.initialized);
      const parentRect = hasParent ? { cx: parent.cx, cy: parent.cy, w: parent.w, h: parent.h } : null;
      const childRect = { cx: snapped.cx, cy: snapped.cy, w: dom.w, h: dom.h };

      if (!slot.initialized) {
        slot.ix = snapped.ix;
        slot.iy = snapped.iy;
        slot.noiseX = wrapMod256(snapped.ix);
        slot.noiseY = wrapMod256(snapped.iy);
        slot.cx = snapped.cx;
        slot.cy = snapped.cy;
        slot.w = dom.w;
        slot.h = dom.h;
        if (hasParent) {
          slot.eddyTime = parent.eddyTime % 1024;
          const c2p = computeChildToParentUV(childRect, parentRect);
          const nOrg = [slot.noiseX, slot.noiseY];
          runShiftAndInit(slot.vel, parent.vel.read, 0, 0, true, true, c2p, true, channelMode, nOrg, slot.eddyTime, turbFactor);
          runShiftAndInit(slot.dye, parent.dye.read, 0, 0, true, true, c2p, false, channelMode, nOrg, slot.eddyTime, turbFactor);
          clearFBO(slot.pressure.read);
          clearFBO(slot.pressure.write);
          slot.age = 0;
          slot.initialized = true;
        } else {
          seedBaseSlotFromSource(pinnedRoot, L, channelMode, turbFactor);
        }
      } else if (snapped.ix !== slot.ix || snapped.iy !== slot.iy) {
        const shiftX = snapped.ix - slot.ix;
        const shiftY = snapped.iy - slot.iy;
        slot.ix = snapped.ix;
        slot.iy = snapped.iy;
        slot.noiseX = wrapMod256(slot.noiseX + shiftX);
        slot.noiseY = wrapMod256(slot.noiseY + shiftY);
        slot.cx = snapped.cx;
        slot.cy = snapped.cy;
        slot.w = dom.w;
        slot.h = dom.h;
        const nOrg = [slot.noiseX, slot.noiseY];
        const c2p = hasParent ? computeChildToParentUV(childRect, parentRect) : { offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };
        const pVel = hasParent ? parent.vel.read : zeroScalarFBO;
        const pDye = hasParent ? parent.dye.read : zeroScalarFBO;
        runShiftAndInit(slot.vel, pVel, shiftX, shiftY, false, hasParent, c2p, true, channelMode, nOrg, slot.eddyTime, turbFactor);
        runShiftAndInit(slot.dye, pDye, shiftX * dyeMult, shiftY * dyeMult, false, hasParent, c2p, false, channelMode, nOrg, slot.eddyTime, turbFactor);
        runShiftAndInit(slot.pressure, zeroScalarFBO, shiftX, shiftY, false, false, c2p, false, 0, nOrg, slot.eddyTime, turbFactor);
      } else {
        slot.cx = snapped.cx;
        slot.cy = snapped.cy;
        slot.w = dom.w;
        slot.h = dom.h;
      }
    }

    lastCam = {
      baseOctave: cam.baseOctave,
      log2Zoom: cam.log2Zoom,
      relX: cam.relX,
      relY: cam.relY,
      cx: cam.cx || 0,
      cy: cam.cy || 0,
      zoom: cam.zoom || 1.0,
    };

    return sel;
  }

  function applySplatBatches(doubleFbo, batchList, domainAspect, isVel, nozzleRipple, noiseOrigin) {
    if (batchList.length === 0) return;
    const u = useProg(programs.splat);
    gl.uniform1f(u.uAspect, domainAspect);
    gl.uniform1i(u.uIsVel, isVel ? 1 : 0);
    gl.uniform1f(u.uNozzleRipple, nozzleRipple);
    gl.uniform1f(u.uTime, simTime);
    gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
    gl.uniform2f(u.uSimSize, simW, simH);

    for (let start = 0; start < batchList.length; start += 8) {
      const count = Math.min(8, batchList.length - start);
      splatPointsBuf.fill(0);
      splatRadiiBuf.fill(1);
      splatValuesBuf.fill(0);

      for (let i = 0; i < count; i++) {
        const s = batchList[start + i];
        splatPointsBuf[i * 2] = s.u;
        splatPointsBuf[i * 2 + 1] = s.v;
        splatRadiiBuf[i] = s.r2;
        if (isVel) {
          splatValuesBuf[i * 4] = s.vx;
          splatValuesBuf[i * 4 + 1] = s.vy;
        } else {
          splatValuesBuf[i * 4] = s.r;
          splatValuesBuf[i * 4 + 1] = s.g;
          splatValuesBuf[i * 4 + 2] = s.b;
          splatValuesBuf[i * 4 + 3] = 0;
        }
      }

      gl.uniform1i(u.uTarget, bindTex(0, doubleFbo.read));
      gl.uniform1i(u.uCount, count);
      gl.uniform2fv(u.uPoints, splatPointsBuf);
      gl.uniform1fv(u.uRadii, splatRadiiBuf);
      gl.uniform4fv(u.uValues, splatValuesBuf);
      blit(doubleFbo.write);
      doubleFbo.swap();
    }
  }

  function collectLevelSplats(lvl, userSplats, userVelScale) {
    const out = [];
    const halfW = 0.5 * lvl.w;
    const halfH = 0.5 * lvl.h;
    const minUserRad = (0.5 / simH) * lvl.h;

    for (let i = 0; i < userSplats.length; i++) {
      const s = userSplats[i];
      const rawRad = Math.max(1e-7, s.radius);
      // Skip tiny sub-grid user strokes on much coarser levels
      if (lvl.level === 0 || rawRad >= 0.25 * (lvl.h / simH)) {
        const rad = Math.max(rawRad, minUserRad);
        const margin = 3.5 * rad;
        if (
          Math.abs(s.x - lvl.cx) > halfW + margin ||
          Math.abs(s.y - lvl.cy) > halfH + margin
        ) {
          continue;
        }
        const rNorm = rad / lvl.h;
        const maxImp = 8.0;
        const vx = clamp(s.vx * userVelScale, -maxImp, maxImp);
        const vy = clamp(s.vy * userVelScale, -maxImp, maxImp);
        out.push({
          u: (s.x - lvl.cx) / lvl.w + 0.5,
          v: (s.y - lvl.cy) / lvl.h + 0.5,
          r2: rNorm * rNorm,
          vx,
          vy,
          r: s.r * 1.4,
          g: s.g * 1.4,
          b: s.b * 1.4,
        });
      }
    }
    return out;
  }

  function advectField(targetDouble, velTex, parentTex, tempA, tempB, dtAdv, dtEddy, detailWeight, turbFactor, channelMode, invDomX, invDomY, dissipation, isChild, hasParent, isDye, c2p, noiseOrigin, eddyTime, useMacCormack) {
    const dtInvDomX = dtAdv * invDomX;
    const dtInvDomY = dtAdv * invDomY;
    if (useMacCormack) {
      // Predictor: +dtAdv, zero dissipation
      let u = useProg(programs.advectSL);
      gl.uniform1i(u.uVelocity, bindTex(0, velTex));
      gl.uniform1i(u.uSource, bindTex(1, targetDouble.read));
      gl.uniform1i(u.uParent, bindTex(2, parentTex || zeroScalarFBO));
      gl.uniform1f(u.uDt, dtAdv);
      gl.uniform1f(u.uDtEddy, dtEddy);
      gl.uniform1f(u.uDetailWeight, detailWeight);
      gl.uniform1f(u.uTurbFactor, turbFactor);
      gl.uniform1i(u.uChannelMode, channelMode);
      gl.uniform2f(u.uDtInvDom, dtInvDomX, dtInvDomY);
      gl.uniform2f(u.uDyeTexelSize, targetDouble.texelSizeX, targetDouble.texelSizeY);
      gl.uniform1f(u.uDissipation, 0.0);
      gl.uniform1i(u.uIsChild, isChild);
      gl.uniform1i(u.uHasParent, hasParent);
      gl.uniform1i(u.uIsDye, isDye);
      gl.uniform1i(u.uSharpen, 0);
      gl.uniform2f(u.uParentOffset, c2p.offsetX, c2p.offsetY);
      gl.uniform2f(u.uParentScale, c2p.scaleX, c2p.scaleY);
      gl.uniform2f(u.uSimSize, simW, simH);
      gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
      gl.uniform1f(u.uTime, eddyTime);
      blit(tempA);

      // Reverse step: -dtAdv, zero dissipation
      u = useProg(programs.advectSL);
      gl.uniform1i(u.uVelocity, bindTex(0, velTex));
      gl.uniform1i(u.uSource, bindTex(1, tempA));
      gl.uniform1i(u.uParent, bindTex(2, parentTex || zeroScalarFBO));
      gl.uniform1f(u.uDt, -dtAdv);
      gl.uniform1f(u.uDtEddy, dtEddy);
      gl.uniform1f(u.uDetailWeight, detailWeight);
      gl.uniform1f(u.uTurbFactor, turbFactor);
      gl.uniform1i(u.uChannelMode, channelMode);
      gl.uniform2f(u.uDtInvDom, -dtInvDomX, -dtInvDomY);
      gl.uniform2f(u.uDyeTexelSize, targetDouble.texelSizeX, targetDouble.texelSizeY);
      gl.uniform1f(u.uDissipation, 0.0);
      gl.uniform1i(u.uIsChild, isChild);
      gl.uniform1i(u.uHasParent, hasParent);
      gl.uniform1i(u.uIsDye, isDye);
      gl.uniform1i(u.uSharpen, 0);
      gl.uniform2f(u.uParentOffset, c2p.offsetX, c2p.offsetY);
      gl.uniform2f(u.uParentScale, c2p.scaleX, c2p.scaleY);
      gl.uniform2f(u.uSimSize, simW, simH);
      gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
      gl.uniform1f(u.uTime, eddyTime);
      blit(tempB);

      // MacCormack correction + limiter + dissipation + parent dye anchor & zero-mean sharpen
      u = useProg(programs.maccormack);
      gl.uniform1i(u.uVelocity, bindTex(0, velTex));
      gl.uniform1i(u.uSource, bindTex(1, targetDouble.read));
      gl.uniform1i(u.uPhiHat, bindTex(2, tempA));
      gl.uniform1i(u.uPhiBack, bindTex(3, tempB));
      gl.uniform1i(u.uParent, bindTex(4, parentTex || zeroScalarFBO));
      gl.uniform1f(u.uDt, dtAdv);
      gl.uniform1f(u.uDtEddy, dtEddy);
      gl.uniform1f(u.uDetailWeight, detailWeight);
      gl.uniform1f(u.uTurbFactor, turbFactor);
      gl.uniform1i(u.uChannelMode, channelMode);
      gl.uniform2f(u.uDtInvDom, dtInvDomX, dtInvDomY);
      gl.uniform2f(u.uDyeTexelSize, targetDouble.texelSizeX, targetDouble.texelSizeY);
      gl.uniform1f(u.uDissipation, dissipation);
      gl.uniform1i(u.uIsChild, isChild);
      gl.uniform1i(u.uHasParent, hasParent);
      gl.uniform1i(u.uIsDye, isDye);
      gl.uniform2f(u.uParentOffset, c2p.offsetX, c2p.offsetY);
      gl.uniform2f(u.uParentScale, c2p.scaleX, c2p.scaleY);
      gl.uniform2f(u.uSimSize, simW, simH);
      gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
      gl.uniform1f(u.uTime, eddyTime);
      blit(targetDouble.write);
      targetDouble.swap();
    } else {
      const u = useProg(programs.advectSL);
      gl.uniform1i(u.uVelocity, bindTex(0, velTex));
      gl.uniform1i(u.uSource, bindTex(1, targetDouble.read));
      gl.uniform1i(u.uParent, bindTex(2, parentTex || zeroScalarFBO));
      gl.uniform1f(u.uDt, dtAdv);
      gl.uniform1f(u.uDtEddy, dtEddy);
      gl.uniform1f(u.uDetailWeight, detailWeight);
      gl.uniform1f(u.uTurbFactor, turbFactor);
      gl.uniform1i(u.uChannelMode, channelMode);
      gl.uniform2f(u.uDtInvDom, dtInvDomX, dtInvDomY);
      gl.uniform2f(u.uDyeTexelSize, targetDouble.texelSizeX, targetDouble.texelSizeY);
      gl.uniform1f(u.uDissipation, dissipation);
      gl.uniform1i(u.uIsChild, isChild);
      gl.uniform1i(u.uHasParent, hasParent);
      gl.uniform1i(u.uIsDye, isDye);
      gl.uniform1i(u.uSharpen, isDye);
      gl.uniform2f(u.uParentOffset, c2p.offsetX, c2p.offsetY);
      gl.uniform2f(u.uParentScale, c2p.scaleX, c2p.scaleY);
      gl.uniform2f(u.uSimSize, simW, simH);
      gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
      gl.uniform1f(u.uTime, eddyTime);
      blit(targetDouble.write);
      targetDouble.swap();
    }
  }

  function stepLevel(lvl, clampedDt, dtMult, sel, cam, userSplats, userVelScale, regime) {
    const L = lvl.octave;
    const isChild = L > 0 ? 1 : 0;
    const parent = L > 0 ? getSlot(L - 1) : null;
    const hasParent = (isChild && parent && parent.initialized) ? 1 : 0;
    const lvlRect = { cx: lvl.cx, cy: lvl.cy, w: lvl.w, h: lvl.h };
    const parentRect = hasParent ? { cx: parent.cx, cy: parent.cy, w: parent.w, h: parent.h } : lvlRect;
    const c2p = hasParent ? computeChildToParentUV(lvlRect, parentRect) : { offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };

    const dOctCam = Math.max(0, cam.log2Zoom - cam.baseOctave);
    const relScale = computeRelativeScaleDt(clampedDt, L - sel.lo, config.timeScale);
    const baseDtAdv = config.timeScale === 'realtime'
      ? clampedDt
      : clampedDt * Math.pow(LEVEL_RATIO, -dOctCam);
    const dtAdv = Math.min(baseDtAdv * dtMult, 0.25 * lvl.h);
    const dtEddy = Math.min(relScale.dtEddy * dtMult, 0.045);
    lvl.eddyTime = (lvl.eddyTime + dtEddy) % 1024;
    lvl.age = (lvl.age || 0) + clampedDt * dtMult;
    const blendGate = L === sel.hi ? clamp((sel.blend - 0.02) / 0.53, 0, 1) : 1.0;
    const blendSmooth = blendGate * blendGate * (3 - 2 * blendGate);
    const ageT = clamp(((lvl.age || 0) - 0.10) / 0.45, 0, 1);
    const ageWeight = ageT * ageT * (3 - 2 * ageT);
    const geoWeight = computeLevelDetailWeight(L, sel.cont);
    const detailWeight = L <= 0 ? 0.0 : (L < sel.hi ? 1.0 : Math.max(geoWeight, ageWeight) * blendSmooth);
    const invDomX = 1 / lvl.w;
    const invDomY = 1 / lvl.h;
    const domAspect = lvl.w / lvl.h;
    const noiseOrigin = [wrapMod256(lvl.noiseX), wrapMod256(lvl.noiseY)];

    const preset = FLOW_PRESETS[config.preset] || FLOW_PRESETS.mixing;
    const isChannel = preset.presetId > 0 ? 1 : 0;
    const turbFactor = isChannel ? regime.turbFactor : 1.0;
    const openMode = isChild ? 0 : preset.openMode;
    const baseSpeed = computeBaseSpeed(config.flowSpeed);

    // 1. User interaction splats
    const splats = collectLevelSplats(lvl, userSplats, userVelScale);
    if (splats.length > 0) {
      applySplatBatches(lvl.vel, splats, domAspect, true, 0.0, noiseOrigin);
      applySplatBatches(lvl.dye, splats, domAspect, false, 0.0, noiseOrigin);
    }

    // 2. Open-channel BCs & physical implicit Laplacian viscosity
    if (isChannel && !isChild) {
      applyChannelBC(lvl, regime, preset, baseSpeed);
      const nu = computeKinematicViscosity(config.viscosity);
      const dx = lvl.w / simW;
      const viscAlpha = clamp((nu * dtAdv) / Math.max(1e-8, dx * dx), 0, 1.5);
      if (viscAlpha > 1e-6) {
        applyViscosity(lvl, viscAlpha, 6);
        applyChannelBC(lvl, regime, preset, baseSpeed);
      }
    } else if (isChannel && isChild) {
      const lamVisc = 0.25 * clamp(config.viscosity, 0.15, 4.0) * Math.pow(1.0 - turbFactor, 2.0);
      const eddyVisc = 0.145 * turbFactor * clamp(config.viscosity, 0.25, 2.0);
      const childAlpha = Math.max(lamVisc, eddyVisc);
      if (childAlpha > 1e-4) {
        applyViscosity(lvl, childAlpha, 4);
      }
    }

    // 3. Curl
    let u = useProg(programs.curl);
    gl.uniform1i(u.uVelocity, bindTex(0, lvl.vel.read));
    gl.uniform2f(u.uTexelSize, lvl.vel.texelSizeX, lvl.vel.texelSizeY);
    blit(curlFBO);

    // 4. Vorticity confinement + shear/interface K41 curl-noise cascade + low-freq anchoring (gated cleanly by detailWeight)
    const cascadeAmp =
      (isChild ? (1.70 * detailWeight) : 0.45) *
      config.cascadeDetail *
      turbFactor;
    const velDamp = isChild ? (0.26 + (isChannel ? 0.06 : config.velocityDissipation * 0.4)) : 0.0;
    const effectiveCurl = (isChild ? (0.42 * detailWeight) : 1.0) * config.curl * turbFactor;
    u = useProg(programs.vorticityCascade);
    gl.uniform1i(u.uVelocity, bindTex(0, lvl.vel.read));
    gl.uniform1i(u.uCurl, bindTex(1, curlFBO));
    gl.uniform1i(u.uDye, bindTex(2, lvl.dye.read));
    gl.uniform1i(u.uParentVel, bindTex(3, hasParent ? parent.vel.read : lvl.vel.read));
    gl.uniform2f(u.uTexelSize, lvl.vel.texelSizeX, lvl.vel.texelSizeY);
    gl.uniform2f(u.uDyeTexelSize, lvl.dye.texelSizeX, lvl.dye.texelSizeY);
    gl.uniform2f(u.uSimSize, simW, simH);
    gl.uniform1f(u.uCurlStrength, effectiveCurl);
    gl.uniform1f(u.uDtEddy, dtEddy);
    gl.uniform1f(u.uCascadeFreq, 0.026);
    gl.uniform1f(u.uCascadeAmp, cascadeAmp);
    gl.uniform1f(u.uTurbFactor, turbFactor);
    gl.uniform1i(u.uChannelMode, isChannel);
    gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
    gl.uniform1f(u.uTime, lvl.eddyTime);
    gl.uniform1i(u.uIsChild, isChild);
    gl.uniform1i(u.uHasParent, hasParent);
    gl.uniform2f(u.uParentOffset, c2p.offsetX, c2p.offsetY);
    gl.uniform2f(u.uParentScale, c2p.scaleX, c2p.scaleY);
    gl.uniform1f(u.uVelDamp, velDamp);
    gl.uniform1f(u.uMaxVel, (isChannel && !isChild) ? Math.max(3.2, baseSpeed * 3.8) : 12.0);
    gl.uniform1f(u.uDetailWeight, detailWeight);
    blit(lvl.vel.write);
    lvl.vel.swap();

    // 5. Divergence
    u = useProg(programs.divergence);
    gl.uniform1i(u.uVelocity, bindTex(0, lvl.vel.read));
    gl.uniform2f(u.uTexelSize, lvl.vel.texelSizeX, lvl.vel.texelSizeY);
    gl.uniform1i(u.uIsChild, isChild);
    gl.uniform1i(u.uOpenMode, openMode);
    blit(divFBO);

    // 6. Clear pressure
    u = useProg(programs.clear);
    gl.uniform1i(u.uTexture, bindTex(0, lvl.pressure.read));
    gl.uniform1f(u.uValue, config.pressure);
    blit(lvl.pressure.write);
    lvl.pressure.swap();

    // 7. Jacobi pressure solve
    const iters = Math.max(1, Math.round(config.pressureIterations));
    u = useProg(programs.pressure);
    gl.uniform1i(u.uDivergence, bindTex(1, divFBO));
    gl.uniform2f(u.uTexelSize, lvl.pressure.texelSizeX, lvl.pressure.texelSizeY);
    gl.uniform2i(u.uSize, simW, simH);
    gl.uniform1i(u.uIsChild, isChild);
    gl.uniform1i(u.uOpenMode, openMode);
    for (let i = 0; i < iters; i++) {
      gl.uniform1i(u.uPressure, bindTex(0, lvl.pressure.read));
      blit(lvl.pressure.write);
      lvl.pressure.swap();
    }

    // 8. Gradient subtract (exact projection)
    u = useProg(programs.gradSub);
    gl.uniform1i(u.uPressure, bindTex(0, lvl.pressure.read));
    gl.uniform1i(u.uVelocity, bindTex(1, lvl.vel.read));
    gl.uniform2f(u.uTexelSize, lvl.pressure.texelSizeX, lvl.pressure.texelSizeY);
    blit(lvl.vel.write);
    lvl.vel.swap();

    // Re-enforce no-backflow velocity boundary before semi-Lagrangian advection
    if (isChannel && !isChild) {
      applyChannelBC(lvl, regime, preset, baseSpeed, true);
    }

    // 9. Advect velocity (smooth semi-Lagrangian keeps velocity field free of grid-scale checkerboard modes)
    const velDiss = (isChannel || isChild) ? 0.0 : config.velocityDissipation;
    advectField(
      lvl.vel,
      lvl.vel.read,
      hasParent ? parent.vel.read : null,
      velTempA,
      velTempB,
      dtAdv,
      dtEddy,
      detailWeight,
      turbFactor,
      isChannel,
      invDomX,
      invDomY,
      velDiss,
      isChild,
      hasParent,
      0,
      c2p,
      noiseOrigin,
      lvl.eddyTime,
      false
    );

    // 10. Advect dye (crisp MacCormack on dye grid + low-freq parent anchor + interface sharpen)
    const dyeDiss = isChannel ? 0.0 : config.densityDissipation * (isChild ? 0.35 : 1.0);
    advectField(
      lvl.dye,
      lvl.vel.read,
      hasParent ? parent.dye.read : null,
      dyeTempA,
      dyeTempB,
      dtAdv,
      dtEddy,
      detailWeight,
      turbFactor,
      isChannel,
      invDomX,
      invDomY,
      dyeDiss,
      isChild,
      hasParent,
      1,
      c2p,
      noiseOrigin,
      lvl.eddyTime,
      config.sharpAdvection
    );

    // 11. Re-enforce channel BCs on L0 after advection so inlet/walls remain clean
    if (isChannel && !isChild) {
      applyChannelBC(lvl, regime, preset, baseSpeed);
    }

    // 12. Fine-to-coarse restriction keeps lo coupled to hi smoothly gated by sel.blend on newborn hi
    if (hasParent && L <= sel.hi) {
      const restrictAlpha = L === sel.hi ? (0.50 * sel.blend) : 0.45;
      if (restrictAlpha > 0.002) {
        const p2c = computeChildToParentUV(parentRect, lvlRect);
        u = useProg(programs.restrict);
        gl.uniform1i(u.uParent, bindTex(0, parent.vel.read));
        gl.uniform1i(u.uChild, bindTex(1, lvl.vel.read));
        gl.uniform2f(u.uParentToChildOffset, p2c.offsetX, p2c.offsetY);
        gl.uniform2f(u.uParentToChildScale, p2c.scaleX, p2c.scaleY);
        gl.uniform2f(u.uChildTexelSize, lvl.vel.texelSizeX, lvl.vel.texelSizeY);
        gl.uniform1f(u.uAlpha, restrictAlpha);
        blit(parent.vel.write);
        parent.vel.swap();

        gl.uniform1i(u.uParent, bindTex(0, parent.dye.read));
        gl.uniform1i(u.uChild, bindTex(1, lvl.dye.read));
        gl.uniform2f(u.uChildTexelSize, lvl.dye.texelSizeX, lvl.dye.texelSizeY);
        gl.uniform1f(u.uAlpha, restrictAlpha);
        blit(parent.dye.write);
        parent.dye.swap();
      }
    }
  }

  function applyBloom(srcFBO, dstFBO) {
    if (bloomMips.length < 2) {
      clearFBO(dstFBO);
      return;
    }

    const knee = config.bloomThreshold * config.bloomSoftKnee + 0.0001;
    const curve0 = config.bloomThreshold - knee;
    const curve1 = knee * 2;
    const curve2 = 0.25 / knee;

    let u = useProg(programs.bloomPrefilter);
    gl.uniform1i(u.uTexture, bindTex(0, srcFBO));
    gl.uniform3f(u.uCurve, curve0, curve1, curve2);
    gl.uniform1f(u.uThreshold, config.bloomThreshold);
    blit(dstFBO);

    let last = dstFBO;
    u = useProg(programs.bloomBlur);
    for (let i = 0; i < bloomMips.length; i++) {
      const dest = bloomMips[i];
      gl.uniform2f(u.uTexelSize, last.texelSizeX, last.texelSizeY);
      gl.uniform1i(u.uTexture, bindTex(0, last));
      blit(dest);
      last = dest;
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);

    u = useProg(programs.bloomBlur);
    for (let i = bloomMips.length - 2; i >= 0; i--) {
      const baseTex = bloomMips[i];
      gl.uniform2f(u.uTexelSize, last.texelSizeX, last.texelSizeY);
      gl.uniform1i(u.uTexture, bindTex(0, last));
      blit(baseTex);
      last = baseTex;
    }

    u = useProg(programs.bloomFinal);
    gl.uniform2f(u.uTexelSize, last.texelSizeX, last.texelSizeY);
    gl.uniform1i(u.uTexture, bindTex(0, last));
    gl.uniform1f(u.uIntensity, config.bloomIntensity);
    blit(dstFBO);

    gl.disable(gl.BLEND);
  }

  function applySunrays(srcFBO, dstFBO, tmpFBO) {
    let u = useProg(programs.sunraysMask);
    gl.uniform1i(u.uTexture, bindTex(0, srcFBO));
    blit(tmpFBO);

    u = useProg(programs.sunrays);
    gl.uniform1i(u.uTexture, bindTex(0, tmpFBO));
    gl.uniform1f(u.uWeight, config.sunraysWeight);
    blit(dstFBO);

    // Separable 1D blur pass
    u = useProg(programs.blur1d);
    gl.uniform1i(u.uTexture, bindTex(0, dstFBO));
    gl.uniform2f(u.uTexelSize, dstFBO.texelSizeX, 0.0);
    blit(tmpFBO);

    gl.uniform1i(u.uTexture, bindTex(0, tmpFBO));
    gl.uniform2f(u.uTexelSize, 0.0, dstFBO.texelSizeY);
    blit(dstFBO);
  }

  function resize(nextCssW, nextCssH, nextDpr = 1) {
    if (destroyed) return;
    cssW = Math.max(1, Math.round(nextCssW));
    cssH = Math.max(1, Math.round(nextCssH));
    dpr = Math.min(2, Math.max(1, nextDpr || 1));
    aspect = cssW / cssH;

    const nextViewW = Math.max(1, Math.round(cssW * dpr));
    const nextViewH = Math.max(1, Math.round(cssH * dpr));
    if (nextViewW !== canvas.width || nextViewH !== canvas.height) {
      canvas.width = nextViewW;
      canvas.height = nextViewH;
    }
    if (nextViewW !== viewW || nextViewH !== viewH) {
      viewW = nextViewW;
      viewH = nextViewH;
      allocatePostFBOs(viewW, viewH);
    }

    const nextGrid = computeGridDims(cssW, cssH);
    if (nextGrid.simW !== simW || nextGrid.simH !== simH || nextGrid.dyeMult !== dyeMult) {
      const prevRoot = pinnedRoot;
      simW = nextGrid.simW;
      simH = nextGrid.simH;
      dyeW = nextGrid.dyeW;
      dyeH = nextGrid.dyeH;
      dyeMult = nextGrid.dyeMult;

      allocateScratch();

      // Preserve pinnedRoot across window resizes when possible; recycle ring slots
      let savedVel = null;
      let savedDye = null;
      if (prevRoot && prevRoot.initialized) {
        savedVel = createFBO(simW, simH, formats.vel, gl.LINEAR);
        savedDye = createFBO(dyeW, dyeH, formats.dye, gl.LINEAR);
        copyFBO(prevRoot.vel.read, savedVel);
        copyFBO(prevRoot.dye.read, savedDye);
      }

      destroySlot(pinnedRoot);
      pinnedRoot = null;
      for (const s of slotPool) destroySlot(s);
      slotPool.length = 0;
      activeSlots.clear();
      freeSlots.length = 0;

      ensureRingAllocated();

      if (savedVel && savedDye) {
        const { w, h } = localDomainSize(aspect);
        pinnedRoot.octave = 0;
        pinnedRoot.level = 0;
        pinnedRoot.cx = 0;
        pinnedRoot.cy = 0;
        pinnedRoot.ix = 0;
        pinnedRoot.iy = 0;
        pinnedRoot.noiseX = 0;
        pinnedRoot.noiseY = 0;
        pinnedRoot.w = w;
        pinnedRoot.h = h;
        copyFBO(savedVel, pinnedRoot.vel.read);
        copyFBO(savedDye, pinnedRoot.dye.read);
        pinnedRoot.initialized = true;
        destroyFBO(savedVel);
        destroyFBO(savedDye);
      }
    }

    lastGlError = gl.getError();
  }

  function step(dtFrame, cam, userSplats = []) {
    if (destroyed) return;
    const c = normalizeCam(cam);
    const clampedDt = clamp(dtFrame || 1 / 60, 0.001, 0.033);
    const sel = syncLevels(c);
    const regime = computeFlowRegime(config.flowSpeed, config.viscosity, config.preset);
    const dOct = Math.max(0, c.log2Zoom - sel.lo);

    if (config.paused) {
      if (userSplats && userSplats.length > 0) {
        const userVelScale = config.timeScale === 'realtime' ? 1.0 : Math.min(Math.pow(2, dOct), 64);
        const startLvl = Math.max(sel.minActive, sel.lo);
        for (let L = startLvl; L <= sel.hi; L++) {
          const lvl = getSlot(L);
          if (!lvl || !lvl.initialized) continue;
          const splats = collectLevelSplats(lvl, userSplats, userVelScale);
          if (splats.length > 0) {
            const noiseOrigin = [wrapMod256(lvl.noiseX), wrapMod256(lvl.noiseY)];
            applySplatBatches(lvl.vel, splats, lvl.w / lvl.h, true, 0.0, noiseOrigin);
            applySplatBatches(lvl.dye, splats, lvl.w / lvl.h, false, 0.0, noiseOrigin);
          }
        }
      }
      lastSteppedCount = 0;
      return;
    }

    const relZero = computeRelativeScaleDt(clampedDt, 0, config.timeScale);
    const dtAdvancePhase = relZero.dtEddy;
    simTime += dtAdvancePhase;
    inletPhase = (inletPhase + dtAdvancePhase * Math.max(0.05, config.flowSpeed)) % 1024;

    if (c.baseOctave > 0) {
      const preset = FLOW_PRESETS[config.preset] || FLOW_PRESETS.mixing;
      const channelMode = preset.presetId > 0 ? 1 : 0;
      const turbFactor = channelMode ? regime.turbFactor : 1.0;
      if (frameIndex % 12 === 0) {
        const refSlot = getSlot(sel.hi) || getSlot(sel.lo) || getSlot(c.baseOctave);
        if (refSlot && refSlot.initialized) {
          const vStats = measureSlotVelocityStats(refSlot);
          const targetRenorm = computeRenormParams(vStats, turbFactor);
          smoothRenorm.sweepX += (targetRenorm.sweepX - smoothRenorm.sweepX) * 0.25;
          smoothRenorm.sweepY += (targetRenorm.sweepY - smoothRenorm.sweepY) * 0.25;
          smoothRenorm.gain += (targetRenorm.gain - smoothRenorm.gain) * 0.25;
        }
      }
      const rateSweep = Math.min(0.15, 1.4 * clampedDt);
      const rateGain = Math.min(0.15, 0.55 * clampedDt);
      const sweepStepX = smoothRenorm.sweepX * rateSweep;
      const sweepStepY = smoothRenorm.sweepY * rateSweep;
      const gainStep = 1.0 + (smoothRenorm.gain - 1.0) * rateGain;
      if (Math.hypot(sweepStepX, sweepStepY) > 1e-5 || Math.abs(gainStep - 1.0) > 1e-5) {
        for (let L = Math.max(1, sel.minActive); L <= sel.hi; L++) {
          const slot = getSlot(L);
          if (slot && slot.initialized) {
            applyVelRenorm(slot, sweepStepX, sweepStepY, gainStep, 12.0);
          }
        }
      }
    } else {
      smoothRenorm.sweepX = 0;
      smoothRenorm.sweepY = 0;
      smoothRenorm.gain = 1.0;
    }

    const userVelScale = config.timeScale === 'realtime' ? 1.0 : Math.min(Math.pow(2, dOct), 64);
    const schedule = computeSubcycleSchedule(frameIndex, sel.hi, sel.viewLevel, sel.lo, sel.minActive);

    for (let i = 0; i < schedule.length; i++) {
      const { level: L, dtMult } = schedule[i];
      const lvl = getSlot(L);
      if (lvl && lvl.initialized) {
        stepLevel(lvl, clampedDt, dtMult, sel, c, userSplats, userVelScale, regime);
      }
    }

    lastSteppedCount = schedule.length;
    frameIndex++;
    lastGlError = gl.getError();
  }

  function render(cam) {
    if (destroyed) return;
    const c = normalizeCam(cam);
    const sel = syncLevels(c);
    const loLvl = getSlot(sel.lo) || getSlot(c.baseOctave) || pinnedRoot;
    const hiLvl = getSlot(sel.hi) || loLvl;
    if (!loLvl || !loLvl.initialized) return;

    const loRect = { cx: loLvl.cx, cy: loLvl.cy, w: loLvl.w, h: loLvl.h };
    const loUV = computeCameraToSlotUV(c, aspect, loRect);
    const hasHi = hiLvl && hiLvl !== loLvl && sel.blend > 0.001;
    const hiRect = hasHi ? { cx: hiLvl.cx, cy: hiLvl.cy, w: hiLvl.w, h: hiLvl.h } : loRect;
    const hiUV = hasHi ? computeCameraToSlotUV(c, aspect, hiRect) : loUV;

    // 1. Composite lo + hi into viewHDR
    let u = useProg(programs.composite);
    gl.uniform1i(u.uLoTex, bindTex(0, loLvl.dye.read));
    gl.uniform1i(u.uHiTex, bindTex(1, (hiLvl || loLvl).dye.read));
    gl.uniform2f(u.uLoOffset, loUV.offsetX, loUV.offsetY);
    gl.uniform2f(u.uLoScale, loUV.scaleX, loUV.scaleY);
    gl.uniform2f(u.uHiOffset, hiUV.offsetX, hiUV.offsetY);
    gl.uniform2f(u.uHiScale, hiUV.scaleX, hiUV.scaleY);
    gl.uniform2f(u.uViewTexel, 1 / viewW, 1 / viewH);
    gl.uniform1f(u.uBlend, sel.blend);
    gl.uniform1i(u.uHasHi, hasHi ? 1 : 0);
    blit(viewHDR);

    // 2. Bloom & Sunrays
    if (config.bloom) {
      applyBloom(viewHDR, bloomBase);
    }
    if (config.sunrays) {
      applySunrays(viewHDR, sunraysFBO, sunraysTempFBO);
    }

    // 3. Final display pass to canvas
    u = useProg(programs.finalDisplay);
    gl.uniform1i(u.uTexture, bindTex(0, viewHDR));
    gl.uniform1i(u.uBloom, bindTex(1, config.bloom ? bloomBase : zeroScalarFBO));
    gl.uniform1i(u.uSunrays, bindTex(2, config.sunrays ? sunraysFBO : zeroScalarFBO));
    gl.uniform2f(u.uTexelSize, viewHDR.texelSizeX, viewHDR.texelSizeY);
    gl.uniform2f(u.uScreenTexel, 1 / viewW, 1 / viewH);
    gl.uniform1i(u.uShading, config.shading ? 1 : 0);
    gl.uniform1i(u.uBloomEnabled, config.bloom ? 1 : 0);
    gl.uniform1i(u.uSunraysEnabled, config.sunrays ? 1 : 0);
    gl.uniform1i(u.uShowLevels, config.showLevels ? 1 : 0);
    const showHiBox = Boolean(hiLvl && hiLvl !== loLvl);
    gl.uniform1i(u.uHasHi, showHiBox ? 1 : 0);
    gl.uniform2f(u.uLoOffset, loUV.offsetX, loUV.offsetY);
    gl.uniform2f(u.uLoScale, loUV.scaleX, loUV.scaleY);
    const boxHiUV = showHiBox
      ? computeCameraToSlotUV(c, aspect, { cx: hiLvl.cx, cy: hiLvl.cy, w: hiLvl.w, h: hiLvl.h })
      : hiUV;
    gl.uniform2f(u.uHiOffset, boxHiUV.offsetX, boxHiUV.offsetY);
    gl.uniform2f(u.uHiScale, boxHiUV.scaleX, boxHiUV.scaleY);
    gl.uniform1i(u.uNanCheck, 0);
    blit(null, viewW, viewH);

    lastGlError = gl.getError();
  }

  function sampleBoundaryAtLogZoom(c, searchLog2Zoom) {
    const sc = {
      baseOctave: c.baseOctave,
      log2Zoom: Math.max(c.baseOctave, searchLog2Zoom),
      relX: c.relX,
      relY: c.relY,
      cx: c.cx || 0,
      cy: c.cy || 0,
      zoom: c.zoom || 1.0,
    };
    const sel = selectInfiniteLevels(sc.log2Zoom);
    let loLvl = getSlot(sel.lo);
    if (!loLvl || !loLvl.initialized) {
      for (let L = sel.lo; L >= sc.baseOctave; L--) {
        const s = getSlot(L);
        if (s && s.initialized) {
          loLvl = s;
          break;
        }
      }
    }
    if (!loLvl || !loLvl.initialized) {
      loLvl = getSlot(sc.baseOctave) || pinnedRoot;
    }
    if (!loLvl || !loLvl.initialized) {
      return { found: false, relX: c.relX, relY: c.relY, wx: c.cx || 0, wy: c.cy || 0, balanceFA: 0.5, mixVal: 0 };
    }
    const hiCandidate = getSlot(sel.hi);
    const hiLvl = hiCandidate && hiCandidate.initialized ? hiCandidate : loLvl;

    const loRect = { cx: loLvl.cx, cy: loLvl.cy, w: loLvl.w, h: loLvl.h };
    const loUV = computeCameraToSlotUV(sc, aspect, loRect);
    const hasHi = hiLvl !== loLvl && sel.blend > 0.001;
    const hiRect = hasHi ? { cx: hiLvl.cx, cy: hiLvl.cy, w: hiLvl.w, h: hiLvl.h } : loRect;
    const hiUV = hasHi ? computeCameraToSlotUV(sc, aspect, hiRect) : loUV;

    renderEdgeSample(loLvl, hiLvl, loUV, hiUV, sel.blend, hasHi);
    const res = findBalancedBoundaryFromBuffer(edgePixels, 128, 128);
    if (!res.found) {
      return { found: false, relX: c.relX, relY: c.relY, wx: c.cx || 0, wy: c.cy || 0, balanceFA: res.balanceFA ?? 0.5, mixVal: 0 };
    }

    const { w: vw, h: vh } = viewportLocalSize(aspect, sc.log2Zoom - sc.baseOctave);
    const relX = sc.relX + (res.u - 0.5) * vw;
    const relY = sc.relY + (res.v - 0.5) * vh;
    const worldScale = sc.baseOctave < 1000 ? Math.pow(2, -sc.baseOctave) : 0;
    const wx = relX * worldScale;
    const wy = relY * worldScale;

    return {
      found: true,
      relX,
      relY,
      wx,
      wy,
      balanceFA: res.balanceFA,
      balanceFA2: res.balanceFA2,
      zeroCross: res.zeroCross,
      score: res.score,
      mixVal: res.zeroCross ?? Math.max(0.25, 1 - Math.abs(2 * (res.balanceFA ?? 0.5) - 1)),
    };
  }

  function findNearestBoundary(cam) {
    if (destroyed) return { found: false, relX: 0, relY: 0, wx: 0, wy: 0, balanceFA: 0.5, mixVal: 0 };
    const c = normalizeCam(cam || lastCam);
    syncLevels(c);

    let res = sampleBoundaryAtLogZoom(c, c.log2Zoom);
    let searchLog2 = c.log2Zoom;
    while (!res.found && searchLog2 > c.baseOctave) {
      searchLog2 = Math.max(c.baseOctave, searchLog2 - 2.0);
      res = sampleBoundaryAtLogZoom(c, searchLog2);
      if (searchLog2 <= c.baseOctave) break;
    }
    if (!res.found && c.baseOctave > 0 && pinnedRoot && pinnedRoot.initialized) {
      const rootBnd = findSlotBoundaryUV(pinnedRoot);
      if (rootBnd.found) {
        return {
          found: true,
          relX: c.relX,
          relY: c.relY,
          wx: (rootBnd.u - 0.5) * pinnedRoot.w,
          wy: (rootBnd.v - 0.5) * pinnedRoot.h,
          balanceFA: rootBnd.balanceFA,
          balanceFA2: rootBnd.balanceFA2,
          zeroCross: rootBnd.zeroCross,
          score: rootBnd.score,
          mixVal: rootBnd.zeroCross ?? 0.5,
        };
      }
    }
    return res;
  }

  const findBalancedBoundary = findNearestBoundary;

  function sampleDiveSteering(cam, prevAnchor = { u: 0.5, v: 0.5 }) {
    if (destroyed) {
      return { found: false, u: 0.5, v: 0.5, viewFracA: 0.5, coreFracA: 0.5, emergency: false, score: 0 };
    }
    const c = normalizeCam(cam || lastCam);
    const sel = syncLevels(c);
    const loLvl = getSlot(sel.lo) || getSlot(c.baseOctave) || pinnedRoot;
    const hiCandidate = getSlot(sel.hi);
    const hiLvl = hiCandidate && hiCandidate.initialized ? hiCandidate : loLvl;
    if (!loLvl || !loLvl.initialized) {
      return { found: false, u: 0.5, v: 0.5, viewFracA: 0.5, coreFracA: 0.5, emergency: false, score: 0 };
    }
    const loRect = { cx: loLvl.cx, cy: loLvl.cy, w: loLvl.w, h: loLvl.h };
    const loUV = computeCameraToSlotUV(c, aspect, loRect);
    const hasHi = hiLvl !== loLvl && sel.blend > 0.001;
    const hiRect = hasHi ? { cx: hiLvl.cx, cy: hiLvl.cy, w: hiLvl.w, h: hiLvl.h } : loRect;
    const hiUV = hasHi ? computeCameraToSlotUV(c, aspect, hiRect) : loUV;
    renderEdgeSampleTo(diveEdgeFBO, diveEdgePixels, 64, loLvl, hiLvl, loUV, hiUV, sel.blend, hasHi);
    const steer = computeDiveSteeringFromBuffer(diveEdgePixels, 64, 64, prevAnchor);

    if (!steer.found || Math.abs(steer.viewFracA - 0.5) > 0.26) {
      let searchLog2 = c.log2Zoom;
      while (searchLog2 > c.baseOctave) {
        searchLog2 = Math.max(c.baseOctave, searchLog2 - 1.5);
        const sc = { ...c, log2Zoom: searchLog2 };
        const wSel = selectInfiniteLevels(searchLog2);
        let wLo = getSlot(wSel.lo);
        if (!wLo || !wLo.initialized) {
          for (let sOct = wSel.lo; sOct >= c.baseOctave; sOct--) {
            const cand = getSlot(sOct);
            if (cand && cand.initialized) {
              wLo = cand;
              break;
            }
          }
        }
        if (!wLo || !wLo.initialized) {
          wLo = getSlot(c.baseOctave) || pinnedRoot;
        }
        if (wLo && wLo.initialized) {
          const wHiCand = getSlot(wSel.hi);
          const wHi = wHiCand && wHiCand.initialized ? wHiCand : wLo;
          const wLoRect = { cx: wLo.cx, cy: wLo.cy, w: wLo.w, h: wLo.h };
          const wLoUV = computeCameraToSlotUV(sc, aspect, wLoRect);
          const wHasHi = wHi !== wLo && wSel.blend > 0.001;
          const wHiRect = wHasHi ? { cx: wHi.cx, cy: wHi.cy, w: wHi.w, h: wHi.h } : wLoRect;
          const wHiUV = wHasHi ? computeCameraToSlotUV(sc, aspect, wHiRect) : wLoUV;
          renderEdgeSampleTo(diveEdgeFBO, diveEdgePixels, 64, wLo, wHi, wLoUV, wHiUV, wSel.blend, wHasHi);
          const wideRes = findBalancedBoundaryFromBuffer(diveEdgePixels, 64, 64);
          if (wideRes.found) {
            const scale = Math.pow(2, c.log2Zoom - searchLog2);
            return {
              found: true,
              u: 0.5 + clamp((wideRes.u - 0.5) * scale, -1.5, 1.5),
              v: 0.5 + clamp((wideRes.v - 0.5) * scale, -1.5, 1.5),
              viewFracA: steer.viewFracA,
              coreFracA: steer.coreFracA,
              emergency: true,
              score: wideRes.score,
            };
          }
        }
        if (searchLog2 <= c.baseOctave) break;
      }

      const baseSlot = getSlot(c.baseOctave) || pinnedRoot;
      if (baseSlot && baseSlot.initialized) {
        const slotRes = findSlotBoundaryUV(baseSlot);
        if (slotRes.found) {
          const targetRelX = baseSlot.cx + (slotRes.u - 0.5) * baseSlot.w;
          const targetRelY = baseSlot.cy + (slotRes.v - 0.5) * baseSlot.h;
          const { w: vw, h: vh } = viewportLocalSize(aspect, c.log2Zoom - c.baseOctave);
          return {
            found: true,
            u: 0.5 + clamp((targetRelX - c.relX) / Math.max(1e-9, vw), -1.5, 1.5),
            v: 0.5 + clamp((targetRelY - c.relY) / Math.max(1e-9, vh), -1.5, 1.5),
            viewFracA: steer.viewFracA,
            coreFracA: steer.coreFracA,
            emergency: true,
            score: slotRes.score,
          };
        }
      }
    }

    return steer;
  }

  function sampleTransitionSeam(cam) {
    const c = normalizeCam(cam || lastCam);
    const sel = syncLevels(c);
    const loLvl = getSlot(sel.lo) || getSlot(c.baseOctave) || pinnedRoot;
    const hiCandidate = getSlot(sel.hi);
    const hiLvl = hiCandidate && hiCandidate.initialized ? hiCandidate : loLvl;
    const hasHi = Boolean(!destroyed && loLvl && loLvl.initialized && hiLvl && hiLvl !== loLvl);
    if (!hasHi) {
      return {
        hasHi: false,
        blend: sel.blend,
        lo: sel.lo,
        hi: sel.hi,
        rmsPhiDiff: 0,
        maxPhiDiff: 0,
        edgeAppearFrac: 0,
      };
    }
    const loRect = { cx: loLvl.cx, cy: loLvl.cy, w: loLvl.w, h: loLvl.h };
    const hiRect = { cx: hiLvl.cx, cy: hiLvl.cy, w: hiLvl.w, h: hiLvl.h };
    const loUV = computeCameraToSlotUV(c, aspect, loRect);
    const hiUV = computeCameraToSlotUV(c, aspect, hiRect);

    renderEdgeSampleTo(diveEdgeFBO, diveEdgePixels, 64, loLvl, hiLvl, loUV, hiUV, 0.0, false);
    const N = 64 * 64;
    for (let i = 0; i < N; i++) {
      seamPhiLo[i] = (diveEdgePixels[i * 4] / 255) * 2 - 1;
    }

    renderEdgeSampleTo(diveEdgeFBO, diveEdgePixels, 64, hiLvl, hiLvl, hiUV, hiUV, 0.0, false);
    let sqSum = 0;
    let maxPhiDiff = 0;
    let appearCount = 0;
    for (let i = 0; i < N; i++) {
      const phiLo = seamPhiLo[i];
      const phiHi = (diveEdgePixels[i * 4] / 255) * 2 - 1;
      seamPhiHi[i] = phiHi;
      const d = Math.abs(phiHi - phiLo);
      sqSum += d * d;
      if (d > maxPhiDiff) maxPhiDiff = d;
      if (Math.abs(phiLo) > 0.7 && (Math.abs(phiHi) < 0.3 || phiLo * phiHi < -0.25)) {
        appearCount++;
      }
    }
    lastGlError = gl.getError();
    return {
      hasHi: true,
      blend: sel.blend,
      lo: sel.lo,
      hi: sel.hi,
      rmsPhiDiff: Math.sqrt(sqSum / N),
      maxPhiDiff,
      edgeAppearFrac: appearCount / N,
    };
  }

  function measureStatistics(cam) {
    const c = normalizeCam(cam || lastCam);
    const sel = syncLevels(c);
    const loLvl = getSlot(sel.lo) || getSlot(c.baseOctave) || pinnedRoot;
    const hiCandidate = getSlot(sel.hi);
    const hiLvl = hiCandidate && hiCandidate.initialized ? hiCandidate : loLvl;

    if (destroyed || !loLvl || !loLvl.initialized) {
      return {
        log2Zoom: c.log2Zoom,
        baseOctave: c.baseOctave,
        viewLevel: sel.viewLevel,
        activeLevels: getActiveLevelCount(),
        glError: lastGlError,
        split: { fracA: 0.5, fracB: 0.5, mixedFrac: 0, bimodality: 0 },
        fractal: { dimension: 1.0, r2: 0, scales: [], counts: [] },
        spectrum: { slope: 0, r2: 0, kBins: [], power: [] },
        intermittency: { kurtosis: 0, gradRms: 0 },
      };
    }

    const loRect = { cx: loLvl.cx, cy: loLvl.cy, w: loLvl.w, h: loLvl.h };
    const loUV = computeCameraToSlotUV(c, aspect, loRect);
    const hasHi = hiLvl !== loLvl && sel.blend > 0.001;
    const hiRect = hasHi ? { cx: hiLvl.cx, cy: hiLvl.cy, w: hiLvl.w, h: hiLvl.h } : loRect;
    const hiUV = hasHi ? computeCameraToSlotUV(c, aspect, hiRect) : loUV;

    renderEdgeSample(loLvl, hiLvl, loUV, hiUV, sel.blend, hasHi);
    for (let i = 0; i < 128 * 128; i++) {
      phiStatsBuf[i] = (edgePixels[i * 4] / 255) * 2 - 1;
    }
    const stats = analyzePhiField(phiStatsBuf, 128, 128);
    lastGlError = gl.getError();

    return {
      log2Zoom: c.log2Zoom,
      baseOctave: c.baseOctave,
      viewLevel: sel.viewLevel,
      activeLevels: getActiveLevelCount(),
      glError: lastGlError,
      ...stats,
    };
  }

  function splatBurst(count = 10, cam = null) {
    if (destroyed) return;
    const c = normalizeCam(cam || lastCam);
    const sel = syncLevels(c);
    const { w: vw, h: vh } = viewportLocalSize(aspect, c.log2Zoom - c.baseOctave);
    const minSpan = Math.min(vw, vh);
    const preset = FLOW_PRESETS[config.preset] || FLOW_PRESETS.mixing;
    const bursts = [];

    if (preset.presetId > 0) {
      const edge = findNearestBoundary(c);
      const bx = edge.found ? edge.relX : c.relX;
      const by = edge.found ? edge.relY : c.relY;
      const nPulses = Math.max(4, Math.min(8, count));
      for (let i = 0; i < nPulses; i++) {
        const angle = (i / nPulses) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
        const speed = (0.75 + Math.random() * 0.85) * minSpan;
        bursts.push({
          x: bx + (Math.random() - 0.5) * vw * 0.25,
          y: by + (Math.random() - 0.5) * vh * 0.14,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: (0.028 + Math.random() * 0.018) * (config.splatRadius / 0.25) * minSpan,
          r: 0,
          g: 0,
          b: 0.45,
        });
      }
    } else {
      for (let i = 0; i < count; i++) {
        const col = generateTwoFluidSplatColor(i);
        const angle = Math.random() * Math.PI * 2;
        const speed = (1.6 + Math.random() * 2.4) * minSpan;
        bursts.push({
          x: c.relX + (Math.random() - 0.5) * vw * 0.72,
          y: c.relY + (Math.random() - 0.5) * vh * 0.72,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: (0.025 + Math.random() * 0.022) * (config.splatRadius / 0.25) * minSpan,
          r: col.r * 1.2,
          g: col.g * 1.2,
          b: col.b * 1.2,
        });
      }
    }

    const startLvl = Math.max(sel.minActive, sel.lo);
    for (let L = startLvl; L <= sel.hi; L++) {
      const lvl = getSlot(L);
      if (!lvl || !lvl.initialized) continue;
      const splats = collectLevelSplats(lvl, bursts, 1.0);
      if (splats.length > 0) {
        const noiseOrigin = [wrapMod256(lvl.noiseX), wrapMod256(lvl.noiseY)];
        applySplatBatches(lvl.vel, splats, lvl.w / lvl.h, true, 0.0, noiseOrigin);
        applySplatBatches(lvl.dye, splats, lvl.w / lvl.h, false, 0.0, noiseOrigin);
      }
    }
    lastGlError = gl.getError();
  }

  function clear() {
    if (destroyed) return;
    smoothRenorm.sweepX = 0;
    smoothRenorm.sweepY = 0;
    smoothRenorm.gain = 1.0;
    for (const oct of [...activeSlots.keys()]) {
      recycleSlot(oct);
    }
    if (pinnedRoot && pinnedRoot.initialized) {
      initLevelZero(pinnedRoot);
    }
    if (viewHDR) clearFBO(viewHDR);
    lastGlError = gl.getError();
  }

  function setConfig(patch = {}) {
    if (!patch || typeof patch !== 'object') return;
    const prevPreset = config.preset;
    Object.assign(config, patch);
    if (patch.preset && patch.preset !== prevPreset) {
      clear();
    }
  }

  function getConfig() {
    return { ...config };
  }

  function getRegime() {
    return computeFlowRegime(config.flowSpeed, config.viscosity, config.preset);
  }

  function getStats(cam) {
    const c = normalizeCam(cam || lastCam);
    const sel = selectInfiniteLevels(c.log2Zoom);
    return {
      ...sel,
      baseOctave: c.baseOctave,
      log2Zoom: c.log2Zoom,
      activeLevels: getActiveLevelCount(),
      simW,
      simH,
      dyeW,
      dyeH,
      viewW,
      viewH,
      steppedLevels: lastSteppedCount,
      glError: lastGlError,
      floatSupported: formats.floatSupported,
      simTime,
      frameIndex,
    };
  }

  function sampleSharpness() {
    if (destroyed || !viewHDR) {
      return {
        meanLuma: 0,
        maxLuma: 0,
        stdLuma: 0,
        gradEnergy: 0,
        highFreqRatio: 0,
        nonZeroFrac: 0,
        nanCount: 0,
      };
    }

    const u = useProg(programs.sharpnessSample);
    gl.uniform1i(u.uTexture, bindTex(0, viewHDR));
    gl.uniform2f(u.uCropScale, 0.85, 0.85);
    blit(sharpnessFBO);

    gl.bindFramebuffer(gl.FRAMEBUFFER, sharpnessFBO.fbo);
    gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, sharpPixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const W = 256;
    const H = 256;
    const N = W * H;
    const luma = new Float32Array(N);
    let sum = 0;
    let sumSq = 0;
    let maxLuma = 0;
    let nonZero = 0;
    let nanCount = 0;

    for (let i = 0; i < N; i++) {
      const idx = i * 4;
      const r = sharpPixels[idx];
      const g = sharpPixels[idx + 1];
      const b = sharpPixels[idx + 2];
      const a = sharpPixels[idx + 3];
      if (a < 128) nanCount++;
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      luma[i] = l;
      sum += l;
      sumSq += l * l;
      if (l > maxLuma) maxLuma = l;
      if (r > 2 || g > 2 || b > 2) nonZero++;
    }

    const meanLuma = sum / N;
    const stdLuma = Math.sqrt(Math.max(0, sumSq / N - meanLuma * meanLuma));

    let gradSum = 0;
    let gxSum = 0;
    let gySum = 0;
    let lapSum = 0;
    const inner = (W - 2) * (H - 2);
    for (let y = 1; y < H - 1; y++) {
      const row = y * W;
      for (let x = 1; x < W - 1; x++) {
        const c = luma[row + x];
        const rx = luma[row + x + 1];
        const lx = luma[row + x - 1];
        const ty = luma[row + W + x];
        const by = luma[row - W + x];
        const gx = rx - c;
        const gy = ty - c;
        gxSum += Math.abs(gx);
        gySum += Math.abs(gy);
        gradSum += Math.hypot(gx, gy);
        lapSum += Math.abs(4 * c - rx - lx - ty - by);
      }
    }

    const gradEnergy = gradSum / inner;
    const horizGradEnergy = gxSum / inner;
    const vertGradEnergy = gySum / inner;
    const highFreqRatio = (lapSum / inner) / (stdLuma + 1e-4);

    lastGlError = gl.getError();
    return {
      meanLuma,
      maxLuma,
      stdLuma,
      gradEnergy,
      horizGradEnergy,
      vertGradEnergy,
      highFreqRatio,
      nonZeroFrac: nonZero / N,
      nanCount,
    };
  }

  function preroll(frames = 80) {
    const cam0 = { baseOctave: 0, log2Zoom: 0, relX: 0, relY: 0, cx: 0, cy: 0, zoom: 1.0 };
    const savedPaused = config.paused;
    config.paused = false;
    for (let i = 0; i < frames; i++) {
      step(1 / 60, cam0, []);
    }
    config.paused = savedPaused;
    render(cam0);
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    destroySlot(pinnedRoot);
    pinnedRoot = null;
    for (const s of slotPool) destroySlot(s);
    slotPool.length = 0;
    activeSlots.clear();
    freeSlots.length = 0;
    destroyScratch();
    destroyPostFBOs();
    destroyFBO(zeroScalarFBO); zeroScalarFBO = null;
    destroyFBO(velMeanFBO);
    destroyFBO(sharpnessFBO);
    destroyFBO(edgeFBO);
    destroyFBO(diveEdgeFBO);
    for (const key of Object.keys(programs)) {
      gl.deleteProgram(programs[key].program);
    }
    gl.deleteVertexArray(quadVao);
  }

  // Initial sizing + 80-frame preroll so Frame 1 shows two-fluid flow
  resize(cssW, cssH, dpr);
  preroll(80);

  return {
    resize,
    step,
    render,
    splatBurst,
    findNearestBoundary,
    findBalancedBoundary,
    sampleDiveSteering,
    sampleTransitionSeam,
    measureStatistics,
    clear,
    setConfig,
    getConfig,
    getRegime,
    getStats,
    sampleSharpness,
    destroy,
  };
}
