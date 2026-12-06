import {
  LEVEL_RATIO,
  MAX_LEVELS,
  MAX_ZOOM,
  CASCADE_ALPHA,
  clampCamera,
  viewportWorldSize,
  levelDomainSize,
  selectDisplayLevels,
  computeLevelDetailWeight,
  snapLevelCenter,
  computeChildToParentUV,
  computeCameraToLevelUV,
  computeScaleTimeStep,
  computeEddyDt,
  computeSubcycleSchedule,
} from './math.js';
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
  let lastCam = { cx: 0, cy: 0, zoom: 1.0 };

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

  const sharpnessFBO = createFBO(256, 256, formats.rgba8, gl.NEAREST);
  const sharpPixels = new Uint8Array(256 * 256 * 4);
  const edgeFBO = createFBO(128, 128, formats.rgba8, gl.NEAREST);
  const edgePixels = new Uint8Array(128 * 128 * 4);

  // Preallocated splat uniform batch buffers
  const splatPointsBuf = new Float32Array(16);
  const splatRadiiBuf = new Float32Array(8);
  const splatValuesBuf = new Float32Array(32);

  // Lazy level pool 0..MAX_LEVELS-1
  const levels = new Array(MAX_LEVELS).fill(null);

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

  function allocateLevel(L) {
    if (levels[L]) return levels[L];
    const lvl = {
      level: L,
      initialized: false,
      eddyTime: 0,
      ix: 0,
      iy: 0,
      cx: 0,
      cy: 0,
      w: 0,
      h: 0,
      vel: createDoubleFBO(simW, simH, formats.vel, gl.LINEAR),
      dye: createDoubleFBO(dyeW, dyeH, formats.dye, gl.LINEAR),
      pressure: createDoubleFBO(simW, simH, formats.scalar, gl.NEAREST),
    };
    levels[L] = lvl;
    return lvl;
  }

  function destroyLevel(L) {
    const lvl = levels[L];
    if (!lvl) return;
    lvl.vel.destroy();
    lvl.dye.destroy();
    lvl.pressure.destroy();
    levels[L] = null;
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

  function runShiftAndInit(doubleFbo, parentTex, shiftX, shiftY, forceInit, hasParent, childToParent, isVel, channelMode, noiseOrigin, eddyTime, turbFactor) {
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
    blit(doubleFbo.write);
    doubleFbo.swap();
  }

  function syncLevels(cam) {
    const sel = selectDisplayLevels(cam.zoom);
    const maxActive = sel.maxActive;
    const preset = FLOW_PRESETS[config.preset] || FLOW_PRESETS.mixing;
    const channelMode = preset.presetId > 0 ? 1 : 0;
    const regime = computeFlowRegime(config.flowSpeed, config.viscosity, config.preset);
    const turbFactor = channelMode ? regime.turbFactor : 1.0;

    // Evict levels beyond maxActive + 1 so VRAM never leaks on zoom-out
    for (let L = maxActive + 2; L < MAX_LEVELS; L++) {
      if (levels[L]) destroyLevel(L);
    }

    for (let L = 0; L <= maxActive; L++) {
      const lvl = allocateLevel(L);
      const { w, h } = levelDomainSize(L, aspect);
      const snapped = snapLevelCenter(cam.cx, cam.cy, L, aspect, simW, simH);
      const parent = L > 0 ? levels[L - 1] : null;
      const parentRect = parent ? { cx: parent.cx, cy: parent.cy, w: parent.w, h: parent.h } : null;
      const childRect = { cx: snapped.cx, cy: snapped.cy, w, h };

      if (!lvl.initialized) {
        lvl.ix = snapped.ix;
        lvl.iy = snapped.iy;
        lvl.cx = snapped.cx;
        lvl.cy = snapped.cy;
        lvl.w = w;
        lvl.h = h;
        if (L === 0) {
          initLevelZero(lvl);
        } else {
          lvl.eddyTime = (parent ? parent.eddyTime : simTime) % 1024;
          const c2p = computeChildToParentUV(childRect, parentRect);
          const nOrg = [wrapMod256(lvl.ix), wrapMod256(lvl.iy)];
          runShiftAndInit(lvl.vel, parent.vel.read, 0, 0, true, true, c2p, true, channelMode, nOrg, lvl.eddyTime, turbFactor);
          runShiftAndInit(lvl.dye, parent.dye.read, 0, 0, true, true, c2p, false, channelMode, nOrg, lvl.eddyTime, turbFactor);
          clearFBO(lvl.pressure.read);
          clearFBO(lvl.pressure.write);
        }
        lvl.initialized = true;
      } else if (snapped.ix !== lvl.ix || snapped.iy !== lvl.iy) {
        const shiftX = snapped.ix - lvl.ix;
        const shiftY = snapped.iy - lvl.iy;
        lvl.ix = snapped.ix;
        lvl.iy = snapped.iy;
        lvl.cx = snapped.cx;
        lvl.cy = snapped.cy;
        lvl.w = w;
        lvl.h = h;

        if (L > 0) {
          const c2p = computeChildToParentUV(childRect, parentRect);
          const nOrg = [wrapMod256(lvl.ix), wrapMod256(lvl.iy)];
          runShiftAndInit(lvl.vel, parent.vel.read, shiftX, shiftY, false, true, c2p, true, channelMode, nOrg, lvl.eddyTime, turbFactor);
          runShiftAndInit(lvl.dye, parent.dye.read, shiftX * dyeMult, shiftY * dyeMult, false, true, c2p, false, channelMode, nOrg, lvl.eddyTime, turbFactor);
          runShiftAndInit(lvl.pressure, zeroScalarFBO, shiftX, shiftY, false, false, c2p, false, 0, nOrg, lvl.eddyTime, turbFactor);
        }
      } else {
        lvl.w = w;
        lvl.h = h;
      }
    }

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

  function advectField(targetDouble, velTex, parentTex, tempA, tempB, dtAdv, dtEddy, detailWeight, turbFactor, channelMode, invDomX, invDomY, dissipation, isChild, isDye, c2p, noiseOrigin, eddyTime, useMacCormack) {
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

  function stepLevel(lvl, dtWorld, dtMult, sel, userSplats, userVelScale, regime) {
    const L = lvl.level;
    const isChild = L > 0 ? 1 : 0;
    const parent = L > 0 ? levels[L - 1] : null;
    const lvlRect = { cx: lvl.cx, cy: lvl.cy, w: lvl.w, h: lvl.h };
    const parentRect = parent ? { cx: parent.cx, cy: parent.cy, w: parent.w, h: parent.h } : lvlRect;
    const c2p = isChild ? computeChildToParentUV(lvlRect, parentRect) : { offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };

    const dtAdv = Math.min(dtWorld * dtMult, 0.25 * lvl.h);
    const dtEddy = Math.min(computeEddyDt(dtWorld, L) * dtMult, 0.045);
    lvl.eddyTime = (lvl.eddyTime + dtEddy) % 1024;
    const detailWeight = computeLevelDetailWeight(L, sel.cont);
    const invDomX = 1 / lvl.w;
    const invDomY = 1 / lvl.h;
    const domAspect = lvl.w / lvl.h;
    const noiseOrigin = [wrapMod256(lvl.ix), wrapMod256(lvl.iy)];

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
      const childAlpha = 0.25 * clamp(config.viscosity, 0.15, 4.0) * Math.pow(1.0 - turbFactor, 2.0);
      if (childAlpha > 1e-3) {
        applyViscosity(lvl, childAlpha, 4);
      }
    }

    // 3. Curl
    let u = useProg(programs.curl);
    gl.uniform1i(u.uVelocity, bindTex(0, lvl.vel.read));
    gl.uniform2f(u.uTexelSize, lvl.vel.texelSizeX, lvl.vel.texelSizeY);
    blit(curlFBO);

    // 4. Vorticity confinement + shear/interface curl-noise cascade + low-freq anchoring
    const scaleGain = Math.max(0.6, Math.pow(LEVEL_RATIO, -0.03 * L));
    const cascadeAmp =
      (isChild ? (5.6 * (0.25 + 0.75 * detailWeight)) : 0.35) *
      config.cascadeDetail *
      turbFactor *
      scaleGain;
    const velDamp = isChild ? (0.20 + (isChannel ? 0.05 : config.velocityDissipation * 0.4)) : 0.0;
    const effectiveCurl = config.curl * turbFactor;
    u = useProg(programs.vorticityCascade);
    gl.uniform1i(u.uVelocity, bindTex(0, lvl.vel.read));
    gl.uniform1i(u.uCurl, bindTex(1, curlFBO));
    gl.uniform1i(u.uDye, bindTex(2, lvl.dye.read));
    gl.uniform1i(u.uParentVel, bindTex(3, parent ? parent.vel.read : lvl.vel.read));
    gl.uniform2f(u.uTexelSize, lvl.vel.texelSizeX, lvl.vel.texelSizeY);
    gl.uniform2f(u.uDyeTexelSize, lvl.dye.texelSizeX, lvl.dye.texelSizeY);
    gl.uniform2f(u.uSimSize, simW, simH);
    gl.uniform1f(u.uCurlStrength, effectiveCurl);
    gl.uniform1f(u.uDtEddy, dtEddy);
    gl.uniform1f(u.uCascadeFreq, 0.0625);
    gl.uniform1f(u.uCascadeAmp, cascadeAmp);
    gl.uniform1f(u.uTurbFactor, turbFactor);
    gl.uniform1i(u.uChannelMode, isChannel);
    gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
    gl.uniform1f(u.uTime, lvl.eddyTime);
    gl.uniform1i(u.uIsChild, isChild);
    gl.uniform2f(u.uParentOffset, c2p.offsetX, c2p.offsetY);
    gl.uniform2f(u.uParentScale, c2p.scaleX, c2p.scaleY);
    gl.uniform1f(u.uVelDamp, velDamp);
    gl.uniform1f(u.uMaxVel, (isChannel && !isChild) ? Math.max(3.2, baseSpeed * 3.8) : 12.0);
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
      parent ? parent.vel.read : null,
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
      0,
      c2p,
      noiseOrigin,
      lvl.eddyTime,
      false
    );

    // 10. Advect dye (crisp MacCormack on dye grid + low-freq parent anchor + conservative/zero-mean sharpen)
    const dyeDiss = isChannel ? 0.0 : config.densityDissipation * (isChild ? 0.35 : 1.0);
    advectField(
      lvl.dye,
      lvl.vel.read,
      parent ? parent.dye.read : null,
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

    // 12. Gentle fine-to-coarse restriction into parent interior with smooth fade-in (only for L <= sel.hi)
    if (isChild && parent && L <= sel.hi) {
      const fade = L === sel.hi ? sel.blend : 1.0;
      if (fade > 0.001) {
        const p2c = computeChildToParentUV(parentRect, lvlRect);
        u = useProg(programs.restrict);
        gl.uniform1i(u.uParent, bindTex(0, parent.vel.read));
        gl.uniform1i(u.uChild, bindTex(1, lvl.vel.read));
        gl.uniform2f(u.uParentToChildOffset, p2c.offsetX, p2c.offsetY);
        gl.uniform2f(u.uParentToChildScale, p2c.scaleX, p2c.scaleY);
        gl.uniform2f(u.uChildTexelSize, lvl.vel.texelSizeX, lvl.vel.texelSizeY);
        gl.uniform1f(u.uAlpha, 0.08 * fade);
        blit(parent.vel.write);
        parent.vel.swap();

        gl.uniform1i(u.uParent, bindTex(0, parent.dye.read));
        gl.uniform1i(u.uChild, bindTex(1, lvl.dye.read));
        gl.uniform2f(u.uChildTexelSize, lvl.dye.texelSizeX, lvl.dye.texelSizeY);
        gl.uniform1f(u.uAlpha, 0.06 * fade);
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
      const prevL0 = levels[0];
      simW = nextGrid.simW;
      simH = nextGrid.simH;
      dyeW = nextGrid.dyeW;
      dyeH = nextGrid.dyeH;
      dyeMult = nextGrid.dyeMult;

      allocateScratch();

      // Preserve L0 across window resizes when possible; clear finer levels so they re-init cleanly
      let savedVel = null;
      let savedDye = null;
      if (prevL0 && prevL0.initialized) {
        savedVel = createFBO(simW, simH, formats.vel, gl.LINEAR);
        savedDye = createFBO(dyeW, dyeH, formats.dye, gl.LINEAR);
        copyFBO(prevL0.vel.read, savedVel);
        copyFBO(prevL0.dye.read, savedDye);
      }

      for (let L = 0; L < MAX_LEVELS; L++) {
        destroyLevel(L);
      }

      if (savedVel && savedDye) {
        const l0 = allocateLevel(0);
        const { w, h } = levelDomainSize(0, aspect);
        l0.cx = 0;
        l0.cy = 0;
        l0.ix = 0;
        l0.iy = 0;
        l0.w = w;
        l0.h = h;
        copyFBO(savedVel, l0.vel.read);
        copyFBO(savedDye, l0.dye.read);
        l0.initialized = true;
        destroyFBO(savedVel);
        destroyFBO(savedDye);
      }
    }

    lastGlError = gl.getError();
  }

  function step(dtFrame, cam, userSplats = []) {
    if (destroyed) return;
    if (cam) {
      lastCam = { cx: cam.cx, cy: cam.cy, zoom: cam.zoom };
    }
    const clampedDt = clamp(dtFrame || 1 / 60, 0.001, 0.033);
    const sel = syncLevels(cam);
    const regime = computeFlowRegime(config.flowSpeed, config.viscosity, config.preset);

    if (config.paused) {
      if (userSplats && userSplats.length > 0) {
        const dtWorld = computeScaleTimeStep(clampedDt, cam.zoom, config.timeScale);
        const userVelScale = Math.min(clampedDt / Math.max(dtWorld, 1e-12), MAX_ZOOM * 2);
        const startLvl = Math.max(0, sel.lo);
        for (let L = startLvl; L <= sel.maxActive; L++) {
          const lvl = levels[L];
          if (!lvl) continue;
          const splats = collectLevelSplats(lvl, userSplats, userVelScale);
          if (splats.length > 0) {
            const noiseOrigin = [wrapMod256(lvl.ix), wrapMod256(lvl.iy)];
            applySplatBatches(lvl.vel, splats, lvl.w / lvl.h, true, 0.0, noiseOrigin);
            applySplatBatches(lvl.dye, splats, lvl.w / lvl.h, false, 0.0, noiseOrigin);
          }
        }
      }
      lastSteppedCount = 0;
      return;
    }

    const dtWorld = computeScaleTimeStep(clampedDt, cam.zoom, config.timeScale);
    simTime += dtWorld;
    inletPhase = (inletPhase + dtWorld * Math.max(0.05, config.flowSpeed)) % 1024;

    const userVelScale = Math.min(clampedDt / Math.max(dtWorld, 1e-12), MAX_ZOOM * 2);
    const schedule = computeSubcycleSchedule(frameIndex, sel.maxActive, sel.viewLevel, sel.lo);

    for (let i = 0; i < schedule.length; i++) {
      const { level: L, dtMult } = schedule[i];
      const lvl = levels[L];
      if (lvl) {
        stepLevel(lvl, dtWorld, dtMult, sel, userSplats, userVelScale, regime);
      }
    }

    lastSteppedCount = schedule.length;
    frameIndex++;
    lastGlError = gl.getError();
  }

  function render(cam) {
    if (destroyed) return;
    if (cam) {
      lastCam = { cx: cam.cx, cy: cam.cy, zoom: cam.zoom };
    }
    const sel = syncLevels(cam);
    const loLvl = levels[sel.lo];
    const hiLvl = levels[sel.hi];
    if (!loLvl) return;

    const loRect = { cx: loLvl.cx, cy: loLvl.cy, w: loLvl.w, h: loLvl.h };
    const loUV = computeCameraToLevelUV(cam, aspect, loRect);
    const hasHi = hiLvl && sel.hi !== sel.lo && sel.blend > 0.001;
    const hiRect = hasHi ? { cx: hiLvl.cx, cy: hiLvl.cy, w: hiLvl.w, h: hiLvl.h } : loRect;
    const hiUV = hasHi ? computeCameraToLevelUV(cam, aspect, hiRect) : loUV;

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
    gl.uniform1i(u.uHasHi, hiLvl && sel.hi !== sel.lo ? 1 : 0);
    gl.uniform2f(u.uLoOffset, loUV.offsetX, loUV.offsetY);
    gl.uniform2f(u.uLoScale, loUV.scaleX, loUV.scaleY);
    const boxHiUV = (hiLvl && sel.hi !== sel.lo) ? computeCameraToLevelUV(cam, aspect, { cx: hiLvl.cx, cy: hiLvl.cy, w: hiLvl.w, h: hiLvl.h }) : hiUV;
    gl.uniform2f(u.uHiOffset, boxHiUV.offsetX, boxHiUV.offsetY);
    gl.uniform2f(u.uHiScale, boxHiUV.scaleX, boxHiUV.scaleY);
    gl.uniform1i(u.uNanCheck, 0);
    blit(null, viewW, viewH);

    lastGlError = gl.getError();
  }

  function sampleBoundaryAtZoom(c, searchZoom) {
    const N = 128;
    const sc = clampCamera({ cx: c.cx, cy: c.cy, zoom: searchZoom }, aspect);
    const sel = selectDisplayLevels(sc.zoom);
    let loLvl = levels[sel.lo];
    if (!loLvl) {
      for (let L = Math.min(sel.lo, MAX_LEVELS - 1); L >= 0; L--) {
        if (levels[L]) {
          loLvl = levels[L];
          break;
        }
      }
    }
    if (!loLvl) return { found: false, wx: c.cx, wy: c.cy, mixVal: 0 };
    const hiLvl = levels[sel.hi] || loLvl;

    const loRect = { cx: loLvl.cx, cy: loLvl.cy, w: loLvl.w, h: loLvl.h };
    const loUV = computeCameraToLevelUV(sc, aspect, loRect);
    const hasHi = hiLvl !== loLvl && sel.blend > 0.001;
    const hiRect = hasHi ? { cx: hiLvl.cx, cy: hiLvl.cy, w: hiLvl.w, h: hiLvl.h } : loRect;
    const hiUV = hasHi ? computeCameraToLevelUV(sc, aspect, hiRect) : loUV;

    const u = useProg(programs.edgeSample);
    gl.uniform1i(u.uLoTex, bindTex(0, loLvl.dye.read));
    gl.uniform1i(u.uHiTex, bindTex(1, hiLvl.dye.read));
    gl.uniform2f(u.uLoOffset, loUV.offsetX, loUV.offsetY);
    gl.uniform2f(u.uLoScale, loUV.scaleX, loUV.scaleY);
    gl.uniform2f(u.uHiOffset, hiUV.offsetX, hiUV.offsetY);
    gl.uniform2f(u.uHiScale, hiUV.scaleX, hiUV.scaleY);
    gl.uniform2f(u.uSampleTexel, 1 / N, 1 / N);
    gl.uniform1f(u.uBlend, sel.blend);
    gl.uniform1i(u.uHasHi, hasHi ? 1 : 0);
    blit(edgeFBO);

    gl.bindFramebuffer(gl.FRAMEBUFFER, edgeFBO.fbo);
    gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, edgePixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    let bestMetric = Infinity;
    let bestMix = 0;
    let bestSubX = N * 0.5;
    let bestSubY = N * 0.5;

    for (let py = 2; py < N - 2; py++) {
      for (let px = 2; px < N - 2; px++) {
        const idx = (py * N + px) * 4;
        const idxR = (py * N + px + 1) * 4;
        const idxT = ((py + 1) * N + px) * 4;
        const phi = (edgePixels[idx] / 255) * 2 - 1;
        const phiR = (edgePixels[idxR] / 255) * 2 - 1;
        const phiT = (edgePixels[idxT] / 255) * 2 - 1;
        const gradVal = edgePixels[idx + 2] / 255;

        let sx = px + 0.5;
        let sy = py + 0.5;
        let crossed = false;
        if (phi * phiR <= 0) {
          const t = Math.abs(phi) / Math.max(1e-6, Math.abs(phi) + Math.abs(phiR));
          sx = px + 0.5 + t;
          crossed = true;
        }
        if (phi * phiT <= 0) {
          const t = Math.abs(phi) / Math.max(1e-6, Math.abs(phi) + Math.abs(phiT));
          if (!crossed) {
            sy = py + 0.5 + t;
          } else {
            sx = px + 0.5 + 0.5 * Math.abs(phi) / Math.max(1e-6, Math.abs(phi) + Math.abs(phiR));
            sy = py + 0.5 + 0.5 * t;
          }
          crossed = true;
        }
        if (!crossed) continue;

        const nx = sx / N - 0.5;
        const ny = sy / N - 0.5;
        const metric = (nx * nx + ny * ny) / (0.35 + gradVal);
        if (metric < bestMetric) {
          bestMetric = metric;
          bestMix = Math.max(0.25, edgePixels[idx + 1] / 255);
          bestSubX = sx;
          bestSubY = sy;
        }
      }
    }

    if (!Number.isFinite(bestMetric)) {
      let bestScore = -1;
      for (let py = 2; py < N - 2; py++) {
        const ny = (py + 0.5) / N - 0.5;
        for (let px = 2; px < N - 2; px++) {
          const idx = (py * N + px) * 4;
          const zeroCross = edgePixels[idx + 1] / 255;
          if (zeroCross < 0.12) continue;
          const gradVal = edgePixels[idx + 2] / 255;
          const nx = (px + 0.5) / N - 0.5;
          const score = (zeroCross * (0.25 + gradVal)) / (0.12 + nx * nx + ny * ny);
          if (score > bestScore) {
            bestScore = score;
            bestMix = zeroCross;
            bestSubX = px + 0.5;
            bestSubY = py + 0.5;
          }
        }
      }
      if (bestScore < 0) {
        return { found: false, wx: c.cx, wy: c.cy, mixVal: 0 };
      }
    }

    const uvX = bestSubX / N - 0.5;
    const uvY = bestSubY / N - 0.5;
    const { w: vw, h: vh } = viewportWorldSize(aspect, sc.zoom);
    return {
      found: true,
      wx: sc.cx + uvX * vw,
      wy: sc.cy + uvY * vh,
      mixVal: bestMix,
    };
  }

  function findNearestBoundary(cam) {
    if (destroyed) return { found: false, wx: 0, wy: 0, mixVal: 0 };
    const c = cam || lastCam;
    syncLevels(c);
    let res = sampleBoundaryAtZoom(c, c.zoom);
    let searchZoom = c.zoom;
    while (!res.found && searchZoom > 1.0) {
      searchZoom = Math.max(1.0, searchZoom / 8);
      res = sampleBoundaryAtZoom(c, searchZoom);
      if (searchZoom <= 1.0) break;
    }
    return res;
  }

  function splatBurst(count = 10, cam = null) {
    if (destroyed) return;
    const c = cam || lastCam;
    const sel = syncLevels(c);
    const { w: vw, h: vh } = viewportWorldSize(aspect, c.zoom);
    const minSpan = Math.min(vw, vh);
    const preset = FLOW_PRESETS[config.preset] || FLOW_PRESETS.mixing;
    const bursts = [];

    if (preset.presetId > 0) {
      const edge = findNearestBoundary(c);
      const bx = edge.found ? edge.wx : c.cx;
      const by = edge.found ? edge.wy : 0;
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
          x: c.cx + (Math.random() - 0.5) * vw * 0.72,
          y: c.cy + (Math.random() - 0.5) * vh * 0.72,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: (0.025 + Math.random() * 0.022) * (config.splatRadius / 0.25) * minSpan,
          r: col.r * 1.2,
          g: col.g * 1.2,
          b: col.b * 1.2,
        });
      }
    }

    const startLvl = Math.max(0, sel.lo);
    for (let L = startLvl; L <= sel.maxActive; L++) {
      const lvl = levels[L];
      if (!lvl) continue;
      const splats = collectLevelSplats(lvl, bursts, 1.0);
      if (splats.length > 0) {
        const noiseOrigin = [wrapMod256(lvl.ix), wrapMod256(lvl.iy)];
        applySplatBatches(lvl.vel, splats, lvl.w / lvl.h, true, 0.0, noiseOrigin);
        applySplatBatches(lvl.dye, splats, lvl.w / lvl.h, false, 0.0, noiseOrigin);
      }
    }
    lastGlError = gl.getError();
  }

  function clear() {
    if (destroyed) return;
    for (let L = 1; L < MAX_LEVELS; L++) {
      destroyLevel(L);
    }
    const l0 = levels[0];
    if (l0 && l0.initialized) {
      initLevelZero(l0);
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
    const c = cam || { cx: 0, cy: 0, zoom: 1.0 };
    const sel = selectDisplayLevels(c.zoom);
    let activeLevels = 0;
    for (let L = 0; L < MAX_LEVELS; L++) {
      if (levels[L]) activeLevels++;
    }
    return {
      ...sel,
      activeLevels,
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
    const cam0 = { cx: 0, cy: 0, zoom: 1.0 };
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
    for (let L = 0; L < MAX_LEVELS; L++) {
      destroyLevel(L);
    }
    destroyScratch();
    destroyPostFBOs();
    destroyFBO(zeroScalarFBO); zeroScalarFBO = null;
    destroyFBO(sharpnessFBO);
    destroyFBO(edgeFBO);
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
    clear,
    setConfig,
    getConfig,
    getRegime,
    getStats,
    sampleSharpness,
    destroy,
  };
}
