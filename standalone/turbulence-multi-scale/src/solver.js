import {
  LEVEL_RATIO,
  MAX_LEVELS,
  CASCADE_ALPHA,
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
import { evaluateJets, generatePavelColor } from './jets.js';
import {
  QUAD_VS,
  COPY_FS,
  SHIFT_AND_INIT_FS,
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
  preset: 'twin',
  jetStrength: 1.0,
  jetSway: 1.0,
  colorCycle: true,
  cascadeDetail: 1.0,
  sharpAdvection: true,
  timeScale: 'auto',
  curl: 30,
  densityDissipation: 0.26,
  velocityDissipation: 0.2,
  pressure: 0.8,
  pressureIterations: 16,
  splatRadius: 0.25,
  splatForce: 6000,
  shading: true,
  bloom: true,
  bloomIntensity: 0.75,
  bloomThreshold: 0.6,
  bloomSoftKnee: 0.7,
  sunrays: true,
  sunraysWeight: 0.9,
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

  function runShiftAndInit(doubleFbo, parentTex, shiftX, shiftY, forceInit, hasParent, childToParent, isVel, noiseOrigin) {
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
    gl.uniform2f(u.uSimSize, simW, simH);
    gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
    gl.uniform1f(u.uTime, simTime);
    blit(doubleFbo.write);
    doubleFbo.swap();
  }

  function syncLevels(cam) {
    const sel = selectDisplayLevels(cam.zoom);
    const maxActive = sel.maxActive;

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
          clearFBO(lvl.vel.read);
          clearFBO(lvl.vel.write);
          clearFBO(lvl.dye.read);
          clearFBO(lvl.dye.write);
          clearFBO(lvl.pressure.read);
          clearFBO(lvl.pressure.write);
        } else {
          const c2p = computeChildToParentUV(childRect, parentRect);
          const nOrg = [wrapMod256(lvl.ix), wrapMod256(lvl.iy)];
          runShiftAndInit(lvl.vel, parent.vel.read, 0, 0, true, true, c2p, true, nOrg);
          runShiftAndInit(lvl.dye, parent.dye.read, 0, 0, true, true, c2p, false, nOrg);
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
          runShiftAndInit(lvl.vel, parent.vel.read, shiftX, shiftY, false, true, c2p, true, nOrg);
          runShiftAndInit(lvl.dye, parent.dye.read, shiftX * dyeMult, shiftY * dyeMult, false, true, c2p, false, nOrg);
          runShiftAndInit(lvl.pressure, zeroScalarFBO, shiftX, shiftY, false, false, c2p, false, nOrg);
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

  function collectLevelSplats(lvl, jets, userSplats, dtAdv, userVelScale) {
    const out = [];
    const halfW = 0.5 * lvl.w;
    const halfH = 0.5 * lvl.h;
    const minJetRad = (0.65 / simH) * lvl.h;
    const minUserRad = (0.5 / simH) * lvl.h;

    for (let i = 0; i < jets.length; i++) {
      const j = jets[i];
      const rad = Math.max(j.radius, minJetRad);
      const margin = 3.5 * rad;
      if (
        Math.abs(j.x - lvl.cx) > halfW + margin ||
        Math.abs(j.y - lvl.cy) > halfH + margin
      ) {
        continue;
      }
      const rNorm = rad / lvl.h;
      out.push({
        u: (j.x - lvl.cx) / lvl.w + 0.5,
        v: (j.y - lvl.cy) / lvl.h + 0.5,
        r2: rNorm * rNorm,
        vx: j.vx * dtAdv * 4.5,
        vy: j.vy * dtAdv * 4.5,
        r: j.r * dtAdv * 3.6,
        g: j.g * dtAdv * 3.6,
        b: j.b * dtAdv * 3.6,
      });
    }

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

  function advectField(targetDouble, velTex, parentTex, tempA, tempB, dtAdv, dtEddy, detailWeight, invDomX, invDomY, dissipation, isChild, isDye, c2p, noiseOrigin, useMacCormack) {
    if (useMacCormack) {
      // Predictor: +dtAdv, zero dissipation
      let u = useProg(programs.advectSL);
      gl.uniform1i(u.uVelocity, bindTex(0, velTex));
      gl.uniform1i(u.uSource, bindTex(1, targetDouble.read));
      gl.uniform1i(u.uParent, bindTex(2, parentTex || zeroScalarFBO));
      gl.uniform1f(u.uDt, dtAdv);
      gl.uniform1f(u.uDtEddy, dtEddy);
      gl.uniform1f(u.uDetailWeight, detailWeight);
      gl.uniform2f(u.uInvDomainSize, invDomX, invDomY);
      gl.uniform2f(u.uDyeTexelSize, targetDouble.texelSizeX, targetDouble.texelSizeY);
      gl.uniform1f(u.uDissipation, 0.0);
      gl.uniform1i(u.uIsChild, isChild);
      gl.uniform1i(u.uIsDye, isDye);
      gl.uniform1i(u.uSharpen, 0);
      gl.uniform2f(u.uParentOffset, c2p.offsetX, c2p.offsetY);
      gl.uniform2f(u.uParentScale, c2p.scaleX, c2p.scaleY);
      gl.uniform2f(u.uSimSize, simW, simH);
      gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
      gl.uniform1f(u.uTime, simTime);
      blit(tempA);

      // Reverse step: -dtAdv, zero dissipation
      u = useProg(programs.advectSL);
      gl.uniform1i(u.uVelocity, bindTex(0, velTex));
      gl.uniform1i(u.uSource, bindTex(1, tempA));
      gl.uniform1i(u.uParent, bindTex(2, parentTex || zeroScalarFBO));
      gl.uniform1f(u.uDt, -dtAdv);
      gl.uniform1f(u.uDtEddy, dtEddy);
      gl.uniform1f(u.uDetailWeight, detailWeight);
      gl.uniform2f(u.uInvDomainSize, invDomX, invDomY);
      gl.uniform2f(u.uDyeTexelSize, targetDouble.texelSizeX, targetDouble.texelSizeY);
      gl.uniform1f(u.uDissipation, 0.0);
      gl.uniform1i(u.uIsChild, isChild);
      gl.uniform1i(u.uIsDye, isDye);
      gl.uniform1i(u.uSharpen, 0);
      gl.uniform2f(u.uParentOffset, c2p.offsetX, c2p.offsetY);
      gl.uniform2f(u.uParentScale, c2p.scaleX, c2p.scaleY);
      gl.uniform2f(u.uSimSize, simW, simH);
      gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
      gl.uniform1f(u.uTime, simTime);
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
      gl.uniform2f(u.uInvDomainSize, invDomX, invDomY);
      gl.uniform2f(u.uDyeTexelSize, targetDouble.texelSizeX, targetDouble.texelSizeY);
      gl.uniform1f(u.uDissipation, dissipation);
      gl.uniform1i(u.uIsChild, isChild);
      gl.uniform1i(u.uIsDye, isDye);
      gl.uniform2f(u.uParentOffset, c2p.offsetX, c2p.offsetY);
      gl.uniform2f(u.uParentScale, c2p.scaleX, c2p.scaleY);
      gl.uniform2f(u.uSimSize, simW, simH);
      gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
      gl.uniform1f(u.uTime, simTime);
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
      gl.uniform2f(u.uInvDomainSize, invDomX, invDomY);
      gl.uniform2f(u.uDyeTexelSize, targetDouble.texelSizeX, targetDouble.texelSizeY);
      gl.uniform1f(u.uDissipation, dissipation);
      gl.uniform1i(u.uIsChild, isChild);
      gl.uniform1i(u.uIsDye, isDye);
      gl.uniform1i(u.uSharpen, isDye);
      gl.uniform2f(u.uParentOffset, c2p.offsetX, c2p.offsetY);
      gl.uniform2f(u.uParentScale, c2p.scaleX, c2p.scaleY);
      gl.uniform2f(u.uSimSize, simW, simH);
      gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
      gl.uniform1f(u.uTime, simTime);
      blit(targetDouble.write);
      targetDouble.swap();
    }
  }

  function stepLevel(lvl, dtWorld, dtMult, sel, jets, userSplats, userVelScale) {
    const L = lvl.level;
    const isChild = L > 0 ? 1 : 0;
    const parent = L > 0 ? levels[L - 1] : null;
    const lvlRect = { cx: lvl.cx, cy: lvl.cy, w: lvl.w, h: lvl.h };
    const parentRect = parent ? { cx: parent.cx, cy: parent.cy, w: parent.w, h: parent.h } : lvlRect;
    const c2p = isChild ? computeChildToParentUV(lvlRect, parentRect) : { offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };

    const dtAdv = Math.min(dtWorld * dtMult, 0.25 * lvl.h);
    const dtEddy = Math.min(computeEddyDt(dtWorld, L) * dtMult, 0.045);
    const detailWeight = computeLevelDetailWeight(L, sel.cont);
    const invDomX = 1 / lvl.w;
    const invDomY = 1 / lvl.h;
    const domAspect = lvl.w / lvl.h;
    const noiseOrigin = [wrapMod256(lvl.ix), wrapMod256(lvl.iy)];

    // 1. Splats (jets + user interaction)
    const splats = collectLevelSplats(lvl, jets, userSplats, dtAdv, userVelScale);
    if (splats.length > 0) {
      const nozzleRipple = L >= 2 ? Math.min(0.45, 0.12 * L) : 0.0;
      applySplatBatches(lvl.vel, splats, domAspect, true, nozzleRipple, noiseOrigin);
      applySplatBatches(lvl.dye, splats, domAspect, false, 0.0, noiseOrigin);
    }

    // 2. Curl
    let u = useProg(programs.curl);
    gl.uniform1i(u.uVelocity, bindTex(0, lvl.vel.read));
    gl.uniform2f(u.uTexelSize, lvl.vel.texelSizeX, lvl.vel.texelSizeY);
    blit(curlFBO);

    // 3. Vorticity confinement + shear/dye-gradient curl-noise cascade + low-freq anchoring
    const cascadeAmp = (isChild ? (7.0 * (0.25 + 0.75 * detailWeight)) : 1.3) * config.cascadeDetail * Math.pow(LEVEL_RATIO, -0.15 * L);
    const velDamp = isChild ? (0.20 + config.velocityDissipation * 0.4) : 0.0;
    u = useProg(programs.vorticityCascade);
    gl.uniform1i(u.uVelocity, bindTex(0, lvl.vel.read));
    gl.uniform1i(u.uCurl, bindTex(1, curlFBO));
    gl.uniform1i(u.uDye, bindTex(2, lvl.dye.read));
    gl.uniform1i(u.uParentVel, bindTex(3, parent ? parent.vel.read : lvl.vel.read));
    gl.uniform2f(u.uTexelSize, lvl.vel.texelSizeX, lvl.vel.texelSizeY);
    gl.uniform2f(u.uDyeTexelSize, lvl.dye.texelSizeX, lvl.dye.texelSizeY);
    gl.uniform2f(u.uSimSize, simW, simH);
    gl.uniform1f(u.uCurlStrength, config.curl);
    gl.uniform1f(u.uDtEddy, dtEddy);
    gl.uniform1f(u.uCascadeFreq, 0.0625);
    gl.uniform1f(u.uCascadeAmp, cascadeAmp);
    gl.uniform2f(u.uNoiseOrigin, noiseOrigin[0], noiseOrigin[1]);
    gl.uniform1f(u.uTime, simTime);
    gl.uniform1i(u.uIsChild, isChild);
    gl.uniform2f(u.uParentOffset, c2p.offsetX, c2p.offsetY);
    gl.uniform2f(u.uParentScale, c2p.scaleX, c2p.scaleY);
    gl.uniform1f(u.uVelDamp, velDamp);
    gl.uniform1f(u.uMaxVel, 12.0);
    blit(lvl.vel.write);
    lvl.vel.swap();

    // 4. Divergence
    u = useProg(programs.divergence);
    gl.uniform1i(u.uVelocity, bindTex(0, lvl.vel.read));
    gl.uniform2f(u.uTexelSize, lvl.vel.texelSizeX, lvl.vel.texelSizeY);
    gl.uniform1i(u.uIsChild, isChild);
    blit(divFBO);

    // 5. Clear pressure
    u = useProg(programs.clear);
    gl.uniform1i(u.uTexture, bindTex(0, lvl.pressure.read));
    gl.uniform1f(u.uValue, config.pressure);
    blit(lvl.pressure.write);
    lvl.pressure.swap();

    // 6. Jacobi pressure solve
    const iters = Math.max(1, Math.round(config.pressureIterations));
    u = useProg(programs.pressure);
    gl.uniform1i(u.uDivergence, bindTex(1, divFBO));
    gl.uniform2f(u.uTexelSize, lvl.pressure.texelSizeX, lvl.pressure.texelSizeY);
    gl.uniform2i(u.uSize, simW, simH);
    gl.uniform1i(u.uIsChild, isChild);
    for (let i = 0; i < iters; i++) {
      gl.uniform1i(u.uPressure, bindTex(0, lvl.pressure.read));
      blit(lvl.pressure.write);
      lvl.pressure.swap();
    }

    // 7. Gradient subtract (exact projection)
    u = useProg(programs.gradSub);
    gl.uniform1i(u.uPressure, bindTex(0, lvl.pressure.read));
    gl.uniform1i(u.uVelocity, bindTex(1, lvl.vel.read));
    gl.uniform2f(u.uTexelSize, lvl.pressure.texelSizeX, lvl.pressure.texelSizeY);
    blit(lvl.vel.write);
    lvl.vel.swap();

    // 8. Advect velocity (smooth semi-Lagrangian keeps velocity field free of grid-scale checkerboard modes)
    const velDiss = isChild ? 0.0 : config.velocityDissipation;
    advectField(
      lvl.vel,
      lvl.vel.read,
      parent ? parent.vel.read : null,
      velTempA,
      velTempB,
      dtAdv,
      dtEddy,
      detailWeight,
      invDomX,
      invDomY,
      velDiss,
      isChild,
      0,
      c2p,
      noiseOrigin,
      false
    );

    // 9. Advect dye (crisp MacCormack on dye grid + low-freq parent anchor + zero-mean sharpen)
    const dyeDiss = config.densityDissipation * (isChild ? 0.35 : 1.0);
    advectField(
      lvl.dye,
      lvl.vel.read,
      parent ? parent.dye.read : null,
      dyeTempA,
      dyeTempB,
      dtAdv,
      dtEddy,
      detailWeight,
      invDomX,
      invDomY,
      dyeDiss,
      isChild,
      1,
      c2p,
      noiseOrigin,
      config.sharpAdvection
    );

    // 10. Gentle fine-to-coarse restriction into parent interior with smooth fade-in (only for L <= sel.hi)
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
    const clampedDt = clamp(dtFrame || 1 / 60, 0.001, 0.05);
    const sel = syncLevels(cam);

    if (config.paused) {
      if (userSplats && userSplats.length > 0) {
        const dtWorld = computeScaleTimeStep(clampedDt, cam.zoom, config.timeScale);
        const userVelScale = Math.min(clampedDt / Math.max(dtWorld, 1e-9), 4096);
        const startLvl = Math.max(0, sel.lo);
        for (let L = startLvl; L <= sel.maxActive; L++) {
          const lvl = levels[L];
          if (!lvl) continue;
          const splats = collectLevelSplats(lvl, [], userSplats, dtWorld, userVelScale);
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

    const jets = evaluateJets(config.preset, simTime, {
      strength: config.jetStrength,
      sway: config.jetSway,
      colorCycle: config.colorCycle,
    });
    const userVelScale = Math.min(clampedDt / Math.max(dtWorld, 1e-9), 4096);
    const schedule = computeSubcycleSchedule(frameIndex, sel.maxActive, sel.viewLevel, sel.lo);

    for (let i = 0; i < schedule.length; i++) {
      const { level: L, dtMult } = schedule[i];
      const lvl = levels[L];
      if (lvl) {
        stepLevel(lvl, dtWorld, dtMult, sel, jets, userSplats, userVelScale);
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

  function splatBurst(count = 10, cam = null) {
    if (destroyed) return;
    const c = cam || lastCam;
    const sel = syncLevels(c);
    const { w: vw, h: vh } = viewportWorldSize(aspect, c.zoom);
    const minSpan = Math.min(vw, vh);
    const bursts = [];

    for (let i = 0; i < count; i++) {
      const col = generatePavelColor(1.0);
      const boost = 5.5;
      const angle = Math.random() * Math.PI * 2;
      const speed = (1.6 + Math.random() * 2.4) * minSpan;
      bursts.push({
        x: c.cx + (Math.random() - 0.5) * vw * 0.72,
        y: c.cy + (Math.random() - 0.5) * vh * 0.72,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: (0.025 + Math.random() * 0.022) * (config.splatRadius / 0.25) * minSpan,
        r: col.r * boost,
        g: col.g * boost,
        b: col.b * boost,
      });
    }

    const startLvl = Math.max(0, sel.lo);
    for (let L = startLvl; L <= sel.maxActive; L++) {
      const lvl = levels[L];
      if (!lvl) continue;
      const splats = collectLevelSplats(lvl, [], bursts, 1 / 60, 1.0);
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
    for (let L = 0; L < MAX_LEVELS; L++) {
      const lvl = levels[L];
      if (!lvl) continue;
      clearFBO(lvl.vel.read);
      clearFBO(lvl.vel.write);
      clearFBO(lvl.dye.read);
      clearFBO(lvl.dye.write);
      clearFBO(lvl.pressure.read);
      clearFBO(lvl.pressure.write);
    }
    if (viewHDR) clearFBO(viewHDR);
    lastGlError = gl.getError();
  }

  function setConfig(patch = {}) {
    if (!patch || typeof patch !== 'object') return;
    Object.assign(config, patch);
  }

  function getConfig() {
    return { ...config };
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
        gradSum += Math.hypot(gx, gy);
        lapSum += Math.abs(4 * c - rx - lx - ty - by);
      }
    }

    const gradEnergy = gradSum / inner;
    const highFreqRatio = (lapSum / inner) / (stdLuma + 1e-4);

    lastGlError = gl.getError();
    return {
      meanLuma,
      maxLuma,
      stdLuma,
      gradEnergy,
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
    for (const key of Object.keys(programs)) {
      gl.deleteProgram(programs[key].program);
    }
    gl.deleteVertexArray(quadVao);
  }

  // Initial sizing + 80-frame preroll so Frame 1 shows rich colliding turbulent plumes
  resize(cssW, cssH, dpr);
  preroll(80);

  return {
    resize,
    step,
    render,
    splatBurst,
    clear,
    setConfig,
    getConfig,
    getStats,
    sampleSharpness,
    destroy,
  };
}
