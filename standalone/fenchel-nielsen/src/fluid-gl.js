// fluid-gl.js — WebGL2 symmetric Navier–Stokes fluid simulator & chart-aware renderer
// for hyperbolic orbifolds (Dirichlet fold LUTs + wall UBO) and flat 2222 (p2 torus),
// supporting Poincaré disc, upper half-plane, and Klein disc charts.

import { chartGeom } from './chart.js';
import { euclidChartGeom } from './euclid-chart.js';
import { defineFlag, flag } from './flags.js';
import { knob, knobDefs } from './knobs.js';
import { classifyGpu, readGlRenderer } from './governor.js';
import {
  createSphereFluidGL,
  SPHERE_SIM_RES_DESKTOP,
  SPHERE_SIM_RES_PHONE,
  SPHERE_DYE_RES_DESKTOP,
  SPHERE_DYE_RES_PHONE,
} from './fluid-sphere-gl.js';
import { createFluidCuspGL } from './fluid-cusp-gl.js';
import { createFluidZoomGL } from './fluid-zoom-gl.js';
import { createFluidHypZoomGL } from './fluid-hyp-zoom-gl.js';
import { createFluidSphereZoomGL } from './fluid-sphere-zoom-gl.js';
import { createFluidBloomPass } from './fluid-bloom-gl.js';
import { createGpuFrameMonitor } from './gpu-monitor.js';
import {
  QUAD_VS,
  probeFormat as probeFormatGl,
  createFbo as createFboGl,
  createDoubleFbo as createDoubleFboGl,
  deleteFbo as deleteFboGl,
  deleteDoubleFbo as deleteDoubleFboGl,
  stageProgramSpec as stageProgramSpecGl,
  finalizeStagedProgram as finalizeStagedProgramGl,
  cleanupStagedPrograms as cleanupStagedProgramsGl,
  compileProgramBatch as compileProgramBatchGl,
  compileProgram as compileProgramGl,
} from './gl-utils.js';
import { unimodularLatticeRemap } from './fluid-domain.js';
import {
  MAX_FLUID_WALLS,
  MAX_SPLAT_COPIES,
  MAX_BATCH_COPIES,
  MAX_BATCH_JETS,
  BAKE_FOLD_LUT_FS,
  REMAP_FS,
  SPLAT_VEL_FS,
  SPLAT_DYE_FS,
  BATCH_SPLAT_VEL_FS,
  BATCH_SPLAT_DYE_FS,
  SYNC_VEL_FS,
  SYNC_DYE_FS,
  CURL_FS,
  VORTICITY_FS,
  DIVERGENCE_FS,
  CLEAR_PRESSURE_FS,
  PRESSURE_FS,
  GRAD_SUB_FS,
  ADVECT_VEL_FS,
  ADVECT_DYE_FS,
  MACCORMACK_DYE_FS,
  SEEP_DYE_FS,
} from './fluid-shaders-sim.js';
import {
  DISPLAY_VS,
  DISPLAY_H_FS,
  DISPLAY_H_FAST_FS,
  FLOW_FLUID_H_FS,
  BAKE_DISPLAY_UV_FS,
  DISPLAY_CACHED_H_FS,
  DISPLAY_E_FS,
  FLUID_SHADERS,
  SPARK_SHADERS,
} from './fluid-shaders-display.js';
import { FLOW_PLANE_FAST_FS, FLOW_MAX_TAPS } from './chain-gl-shaders.js';
import {
  SPARK_N,
  SPECK_N,
  SPARK_EMITTERS,
  SPARK_LOOK,
  SPECK_LOOK,
  ROSETTE_INK_OUT,
  sparkLifePart,
  speckLifePart,
  createSparkSystem,
} from './fluid-sparks-gl.js';
import {
  wantAdaptiveSimRes as wantAdaptiveSimResCfg,
  wantAdaptiveDyeRes as wantAdaptiveDyeResCfg,
  resolveViscosityTuning,
} from './fluid-quality.js';
import {
  detectDevice,
  resolveMaxRenderArea,
  toColMajor3,
  DEFAULT_E_SYMS,
  buildFallbackBurst,
} from './fluid-gl-programs.js';
import {
  createCuspState,
  readCuspCadence as readCuspCadenceRaw,
} from './fluid-gl-cusps.js';
import {
  renderSphericalBranch,
  renderEuclideanBranch,
  renderHyperbolicBranch,
  finishTwoDRender,
} from './fluid-gl-render.js';
import {
  uploadWalls,
  bakeFold,
  runRemap,
  runRemapE,
  runSyncVel,
  runSyncDye,
  warmInitial2DPso,
  stepFluidFrame,
} from './fluid-gl-step.js';

export {
  MAX_FLUID_WALLS,
  MAX_SPLAT_COPIES,
  MAX_BATCH_COPIES,
  MAX_BATCH_JETS,
  FLUID_SHADERS,
  SPARK_SHADERS,
  SPARK_N,
  SPECK_N,
  SPARK_EMITTERS,
  SPARK_LOOK,
  SPECK_LOOK,
  sparkLifePart,
  speckLifePart,
};

defineFlag('fluid.batchSplat', true, { desc: 'Batch multi-jet velocity and dye splats into 1 vel + 1 dye pass with fused symmetry sync' });
defineFlag('fluid.fusePasses', true, { desc: 'Fuse clearP and fold-LUT symmetry sync passes into simulation shaders' });
defineFlag('fluid.fastShutter', true, { desc: 'Zero-array dual-point differential hyperbolic shutter with convexity fast path, incremental marching, bilinear shutter sampling, and adaptive tap scaling' });
defineFlag('fluid.motionSurrogate', true, { desc: 'Decouple 60 Hz presentation from full PDE cost during fast motion and restore C2 smoothly at rest' });
defineFlag('fluid.swipeSurrogate', true, { desc: 'Use half-cadence 2D PDE stepping and hold cusp/zoom child PDEs steady during fast swipes while presenting 60 Hz motion-blurred frames' });

export function createFluidGL(overlayCanvas, opts = {}) {
  const { isPhone, isTouch } = detectDevice();
  const isMobile = isTouch;
  const BASE_SIM_RES = isPhone ? 128 : 160;
  let SIM_RES = BASE_SIM_RES;
  const DYE_RES_FLAT = isPhone ? 256 : 512;
  let DYE_RES = DYE_RES_FLAT;
  const SPHERE_SIM_FACE_RES = isPhone ? SPHERE_SIM_RES_PHONE : SPHERE_SIM_RES_DESKTOP;
  const SPHERE_DYE_FACE_RES = isPhone ? SPHERE_DYE_RES_PHONE : SPHERE_DYE_RES_DESKTOP;
  const PRESSURE_ITERS = isPhone ? 10 : 14;
  const MAX_FOLD_STEPS = isPhone ? 28 : 40;

  let perfHooks = opts && opts.perf ? opts.perf : null;
  let onGlChange = opts && typeof opts.onGl === 'function' ? opts.onGl : null;
  let knobsGetter = opts && typeof opts.getKnob === 'function' ? opts.getKnob : null;
  let spanSplat = -1;
  let spanPressure = -1;
  let spanAdvect = -1;
  let spanRender = -1;

  let currentDomain = null;
  let pendingDomain = null;
  let sphereGL = null;
  let cuspGL = null;
  let zoomGL = null;
  let hypZoomGL = null;
  let sphereZoomGL = null;
  let bloomPass = null;
  let lastViewE = null;
  let lastViewH = null;
  let lastViewS = null;
  let lastStepDt = 1 / 60;
  let lastFidelityMetrics = null;
  let lastSceneTex = null;
  const pendingTransitions = [];
  const prevRenderInfo = {
    W: 0, H: 0, wPx: 0, hPx: 0,
    dyeRes: 0, simRes: 0, tier: -1,
    displayFilter: '', bloomLevels: 0, drsScale: 1,
    childActive: false, childBlend: 0, domainSeq: -1,
  };
  function resetPrevRenderInfo() {
    prevRenderInfo.W = 0; prevRenderInfo.H = 0;
    prevRenderInfo.wPx = 0; prevRenderInfo.hPx = 0;
    prevRenderInfo.dyeRes = 0; prevRenderInfo.simRes = 0;
    prevRenderInfo.tier = -1; prevRenderInfo.displayFilter = '';
    prevRenderInfo.bloomLevels = 0; prevRenderInfo.drsScale = 1;
    prevRenderInfo.childActive = false; prevRenderInfo.childBlend = 0;
    prevRenderInfo.domainSeq = -1;
  }
  let simTime = 0;
  let awakeUntilSim = 0;
  let energy = 0;
  // (what the Fluid print runs on; the Jets print sets its own with setTuning)
  const TUNING = { velFade: 0.985, dyeFade: 0.9975, curl: 28.0, viscosity: 0.5, seep: 0, seepCap: 0.7, seepReach: 2, multiscale: true };
  let velFade = TUNING.velFade, dyeFade = TUNING.dyeFade, curlStrength = TUNING.curl, viscosity = TUNING.viscosity;
  // (whether a window that follows a zoom makes eddies of its own, finer than the parent's: fluid-quality.js, ONE_SCALE.
  // A fluid told nothing is multiscale, as it was made; the page says which it wants with every tuning, and opens at
  // one scale: fluid-quality.js, MULTISCALE_DEFAULT)
  let multiscale = TUNING.multiscale;
  let dyeOnly = false;
  let seepRate = TUNING.seep, seepCap = TUNING.seepCap, seepReach = TUNING.seepReach;
  let stepCount = 0;
  let drsScale = 1.0;
  let gpuClass = opts && opts.gpuClass ? opts.gpuClass : (isTouch ? 'mobile_mid' : 'desktop_high');
  let lastRenderTier = 0;
  let emaFrameMs = 16.67;
  let paintShinePts = [];
  const splatQueue = [];
  const pendingParentSphereSplats = [];
  let skippedSphereChildDt = 0;

  function domainBox(domain) {
    if (!domain) return { cx: 0, cy: 0, hx: 0.96, hy: 0.96 };
    const r = domain.rBox || 0.96;
    const dc = domain.domCenter;
    const dh = domain.domHalf;
    return {
      cx: dc ? dc[0] : 0,
      cy: dc ? dc[1] : 0,
      hx: dh ? dh[0] : r,
      hy: dh ? dh[1] : r,
    };
  }

  let curShutScale = 1.0;
  let activeMovingTouch = false;
  let lastCuspCadence = 'auto';
  let lastFlowTaps = null;
  let surrogate2DTick = 0;
  let surrogate2DAccumDt = 0;
  let lastSwipeSurrogateActive = false;
  let swipeSurrogateFrames = 0;
  let gpuHot = false;
  let gpuHotCoolFrames = 0;

  let lastCanvasW = 0;
  let lastCanvasH = 0;
  let lastShut = null;
  const gpuDimsScratch = { w: 0, h: 0 };
  const gpuMetaScratch = {
    simRes: 0,
    dyeRes: 0,
    childActive: false,
    childRes: 0,
    cuspCount: 0,
    bloomLevels: 0,
    shutTaps: 0,
  };
  const gpuMonitor = createGpuFrameMonitor(null, {
    source: 'fluid-gl',
    ringSize: 6,
    historySize: 32,
    strictDrawCounts: true,
    getDims: () => {
      gpuDimsScratch.w = lastCanvasW;
      gpuDimsScratch.h = lastCanvasH;
      return gpuDimsScratch;
    },
    getMeta: () => {
      const isSphere = !!(currentDomain && currentDomain.kind === 'S');
      const childKind = currentDomain ? currentDomain.kind : 'H';
      const childObj = childKind === 'S' ? sphereZoomGL : (childKind === 'H' ? hypZoomGL : zoomGL);
      const childOn = !!(childObj && typeof childObj.isActive === 'function' && childObj.isActive());
      const fm = lastFidelityMetrics;
      gpuMetaScratch.simRes = isSphere ? (sphereGL ? sphereGL.simFaceRes : SPHERE_SIM_FACE_RES) : SIM_RES;
      gpuMetaScratch.dyeRes = isSphere ? 2 * (sphereGL ? sphereGL.dyeFaceRes : SPHERE_DYE_FACE_RES) : DYE_RES;
      gpuMetaScratch.childActive = fm ? !!fm.childActive : childOn;
      gpuMetaScratch.childRes = childOn && Number.isFinite(childObj.dyeRes) ? childObj.dyeRes : 0;
      gpuMetaScratch.cuspCount = cuspGL ? cuspGL.count() : 0;
      gpuMetaScratch.bloomLevels = fm ? (fm.bloomLevels || 0) : 0;
      gpuMetaScratch.shutTaps = lastFlowTaps ? (lastFlowTaps.total || 0) : (lastShut ? (lastShut.taps || 0) : 0);
      return gpuMetaScratch;
    },
  });

  const makeStats = (extra = {}) => {
    const isSphere = !!(currentDomain && currentDomain.kind === 'S');
    const box = currentDomain && currentDomain.kind === 'H' ? domainBox(currentDomain) : null;
    return {
      ready: false,
      active: false,
      lost: false,
      awake: false,
      mode: currentDomain ? currentDomain.kind : null,
      simRes: isSphere ? (sphereGL ? sphereGL.simFaceRes : SPHERE_SIM_FACE_RES) : SIM_RES,
      dyeRes: isSphere ? 2 * (sphereGL ? sphereGL.dyeFaceRes : SPHERE_DYE_FACE_RES) : DYE_RES,
      pressureIters: isSphere ? (sphereGL ? sphereGL.pressureIters : (isPhone ? 12 : 14)) : PRESSURE_ITERS,
      maxFoldSteps: MAX_FOLD_STEPS,
      ...(isSphere ? {
        sphereSolver: 'cubemap',
        sphereSimFaceRes: sphereGL ? sphereGL.simFaceRes : SPHERE_SIM_FACE_RES,
        sphereDyeFaceRes: sphereGL ? sphereGL.dyeFaceRes : SPHERE_DYE_FACE_RES,
        sphereMrtWidth: sphereGL && typeof sphereGL.mrtWidth === 'function' ? sphereGL.mrtWidth() : 0,
      } : {}),
      domCenter: box ? [box.cx, box.cy] : null,
      domHalf: box ? [box.hx, box.hy] : null,
      drsScale,
      isPhone,
      gpuClass,
      multiscale,
      dyeOnly,
      hypZoomActive: !!(hypZoomGL && hypZoomGL.isActive()),
      sphereZoomActive: !!(sphereZoomGL && sphereZoomGL.isActive()),
      bloomActive: !!flag('fluid.bloom'),
      isMobile,
      emaFrameMs,
      stepCount,
      queueLen: splatQueue.length,
      format: 'none',
      frames: 0,
      shutFrames: 0,
      shut: null,
      shutScale: curShutScale,
      cuspCadence: lastCuspCadence,
      movingTouch: activeMovingTouch,
      gpuHot,
      swipeSurrogateActive: lastSwipeSurrogateActive,
      swipeSurrogateFrames,
      flowTaps: lastFlowTaps ? { ...lastFlowTaps } : null,
      cuspCount: cuspGL ? cuspGL.count() : 0,
      zoomActive: !!(zoomGL && zoomGL.isActive()),
      zoomSpan: zoomGL && zoomGL.isActive() ? zoomGL.rect().span : 0,
      ...extra,
    };
  };

  if (typeof document === 'undefined' || !overlayCanvas) {
    return {
      canvas: null,
      get gl() { return null; },
      isReady: () => false,
      isActive: () => false,
      setVisible: () => {},
      setDomain: (domain) => { currentDomain = domain || null; },
      setTuning: () => ({ velFade, dyeFade, curl: curlStrength, viscosity, seep: seepRate, seepCap, seepReach, multiscale, dyeOnly }),
      setSparkLook: () => ({ ...SPARK_LOOK }),
      setSpecks: () => ({ ...SPECK_LOOK, tint: [...SPECK_LOOK.tint] }),
      readSpecks: () => [],
      setPerf: () => {},
      setKnobGetter: () => {},
      finishGl: () => {},
      queueSplat: () => {},
      burst: () => {},
      clear: () => {},
      step: () => false,
      render: () => false,
      redraw: () => false,
      isAwake: () => false,
      invalidateSize: () => {},
      getGpuMetrics: () => gpuMonitor.snapshot(false),
      resetGpuMonitor: () => {},
      stats: () => makeStats(),
    };
  }

  const glCanvas = document.createElement('canvas');
  glCanvas.className = 'fluid-gl';
  glCanvas.setAttribute('aria-hidden', 'true');
  glCanvas.setAttribute('data-ss-comments', 'off');
  glCanvas.style.visibility = 'hidden';
  if (overlayCanvas.parentElement) {
    overlayCanvas.parentElement.insertBefore(glCanvas, overlayCanvas);
  }

  let gl = null;
  let initTried = false;
  let ready = false;
  let lost = false;
  let active = false;
  let activeWant = false;
  let simFormatName = 'none';
  let lastRenderArgs = null;
  let lastRenderChart = 'disc';
  let lastRenderZoom = 1;
  let shutTurn = 0, renderCount = 0, shutCount = 0;      // (the shutter: fluid-gl's render, `before`)
  let velFmtNow = null, scalarFmtNow = null, dyeFmtNow = null, lutFmtNow = null; // (the formats the grids were made in)
  let curVpW = 0;
  let curVpH = 0;
  let lastStepPerfNow = 0;
  let slowStreak = 0;
  let fastStreak = 0;
  let fastTouchDragActive = false;
  let currentWrapS = 0;
  let currentWrapT = 0;

  let emptyVao = null;
  let wallUbo = null;
  let splatUbo = null;
  const wallBuf = new Float32Array(MAX_FLUID_WALLS * 4 * 4);
  const splatUboBuf = new Float32Array((MAX_BATCH_COPIES * 2 + MAX_BATCH_JETS * 2) * 4);
  const splatQBuf = new Float32Array(MAX_SPLAT_COPIES * 3);
  const splatVBuf = new Float32Array(MAX_SPLAT_COPIES * 2);
  const symMBuf = new Float32Array(12 * 4);
  const symTBuf = new Float32Array(12 * 2);
  const symABuf = new Float32Array(12 * 4);
  const mat3Scratch = new Float32Array(9);

  let bakeFoldP, remapP, splatVelP, splatDyeP, batchSplatVelP, batchSplatDyeP, syncVelP, syncDyeP;
  let curlP, vorticityP, divP, clearP, pressureP, gradSubP, advectVelP, advectDyeP, macCormackDyeP, seepDyeP;
  let displayHP, displayHFastP, bakeDisplayUvP, displayCachedHP, displayEP, flowFluidHP = null, flowPlaneFastP = null;
  let velFbo, dyeFbo, dyeTmpFbo, pressureFbo, divFbo, curlFbo, foldSimFbo, foldDyeFbo;
  let shutSharpFbo = null, shutTmpFbo = null, shutTmpSrgb = false;
  const flowTapsBuf = new Float32Array(FLOW_MAX_TAPS * 4);
  const sparks = createSparkSystem({
    getGl: () => gl,
    isLost: () => lost,
    isReady: () => ready,
    getDomain: () => currentDomain,
    getDomBox: () => ({ domCx, domCy, domHx, domHy }),
    getSimTime: () => simTime,
    getDyeRes: () => DYE_RES,
    getPerfHooks: () => perfHooks,
    getVelRead: () => velFbo.read,
    getDyeRead: () => dyeFbo.read,
    attachFoldDye: (unit) => foldDyeFbo.attach(unit),
    attachFoldSim: (unit) => foldSimFbo.attach(unit),
    setDomainModeUniforms: (u, skip) => setDomainModeUniforms(u, skip),
    blit: (targetFbo, w, h) => blit(targetFbo, w, h),
    setViewportCache: (w, h) => { curVpW = w; curVpH = h; },
    createFbo: (...a) => createFbo(...a),
    createDoubleFbo: (...a) => createDoubleFbo(...a),
    ensureRemapP: () => ensureRemapP(),
    domainBox: (d) => domainBox(d),
    getMaxFoldSteps: () => MAX_FOLD_STEPS,
    toColMajor3: (M, out) => toColMajor3(M, out),
  });
  const shownDye = () => sparks.shownDye(dyeFbo.read);
  const uvCache = {
    key: new Float64Array(22),
    streak: 0,
    valid: false,
    bakedDomainSeq: -1,
    fbo: null,
  };
  let displayUvFmt = null;
  let displayUvCuspFmt = null;
  let simIsFloat = false;
  let lastWrittenFbo = null;
  let lastWrittenIsFloat = false;
  let inradiusCosh = 1.0;
  let domCx = 0;
  let domCy = 0;
  let domHx = 0.96;
  let domHy = 0.96;
  let domainSeq = 0;
  let rendersSinceDomain = 0;
  let resources2DReady = false;
  let rgba32fNearestCap = false;
  let srgbFboCap = false;
  let glGpuClass = 'desktop_high';
  let glMaxTextureSize = 0;
  let parallelExt = null;
  let hasParallelCompile = false;
  let lazyPending = [];
  let lazyWarmQueued = false;
  let corePending = [];
  let lazyFlowPlanePending = null;
  const cuspState = createCuspState();

  const stageProgramSpec = (spec) => stageProgramSpecGl(gl, spec);
  const finalizeStagedProgram = (st) => finalizeStagedProgramGl(gl, st);
  const cleanupStagedPrograms = (staged) => cleanupStagedProgramsGl(gl, staged);
  const compileProgramBatch = (specs) => compileProgramBatchGl(gl, specs);
  const compileProgram = (vsSrc, fsSrc, uboOpts = false) => compileProgramGl(gl, vsSrc, fsSrc, uboOpts);

  const LAZY_WARM_LIST = [
    { key: 'splatVelP', spec: [QUAD_VS, SPLAT_VEL_FS, false], get: () => splatVelP, assign: (p) => { splatVelP = p; } },
    { key: 'splatDyeP', spec: [QUAD_VS, SPLAT_DYE_FS, false], get: () => splatDyeP, assign: (p) => { splatDyeP = p; } },
    { key: 'syncDyeP', spec: [QUAD_VS, SYNC_DYE_FS, false], get: () => syncDyeP, assign: (p) => { syncDyeP = p; } },
    { key: 'clearP', spec: [QUAD_VS, CLEAR_PRESSURE_FS, false], get: () => clearP, assign: (p) => { clearP = p; } },
    { key: 'seepDyeP', spec: [QUAD_VS, SEEP_DYE_FS, false], get: () => seepDyeP, assign: (p) => { seepDyeP = p; } },
    { key: 'displayHP', spec: [DISPLAY_VS, DISPLAY_H_FS, { wall: true }], get: () => displayHP, assign: (p) => { displayHP = p; } },
    { key: 'flowFluidHP', spec: [DISPLAY_VS, FLOW_FLUID_H_FS, false], get: () => flowFluidHP, assign: (p) => { flowFluidHP = p; } },
    { key: 'remapP', spec: [QUAD_VS, REMAP_FS, { wall: true }], get: () => remapP, assign: (p) => { remapP = p; } },
  ];

  function ensureLazyProgram(idx) {
    const entry = LAZY_WARM_LIST[idx];
    const cur = entry.get();
    if (cur) return cur;
    const pIdx = lazyPending.findIndex((item) => item.entry === entry);
    if (pIdx >= 0) {
      const item = lazyPending.splice(pIdx, 1)[0];
      try {
        const p = finalizeStagedProgram(item.st);
        entry.assign(p);
        return p;
      } catch (err) {
        cleanupStagedPrograms([item.st]);
        throw err;
      }
    }
    const p = compileProgram(entry.spec[0], entry.spec[1], entry.spec[2]);
    entry.assign(p);
    return p;
  }

  function finalizeCoreKey(key) {
    const idx = corePending.findIndex((it) => it.key === key);
    if (idx < 0) return null;
    const item = corePending.splice(idx, 1)[0];
    try {
      const p = finalizeStagedProgram(item.st);
      item.assign(p);
      return p;
    } catch (err) {
      cleanupStagedPrograms([item.st]);
      throw err;
    }
  }

  function warmCorePendingStep() {
    if (!gl || !ready || lost || !hasParallelCompile) return false;
    let linked = false;
    for (let i = corePending.length - 1; i >= 0; i--) {
      const item = corePending[i];
      if (!gl.getProgramParameter(item.st.prog, parallelExt.COMPLETION_STATUS_KHR)) continue;
      corePending.splice(i, 1);
      try {
        item.assign(finalizeStagedProgram(item.st));
      } catch {
        cleanupStagedPrograms([item.st]);
      }
      linked = true;
      break;
    }
    if (!linked && lazyFlowPlanePending && gl.getProgramParameter(lazyFlowPlanePending.prog, parallelExt.COMPLETION_STATUS_KHR)) {
      const st = lazyFlowPlanePending;
      lazyFlowPlanePending = null;
      try {
        flowPlaneFastP = finalizeStagedProgram(st);
      } catch {
        cleanupStagedPrograms([st]);
      }
      linked = true;
    }
    if (bloomPass && typeof bloomPass.pollReady === 'function') {
      bloomPass.pollReady();
    }
    return linked;
  }

  function warmLazyProgramsStep() {
    if (!gl || !ready || lost) return;
    if (hasParallelCompile) {
      if (!lazyWarmQueued) {
        lazyWarmQueued = true;
        for (let i = 0; i < LAZY_WARM_LIST.length; i++) {
          const entry = LAZY_WARM_LIST[i];
          if (entry.get() || lazyPending.some((it) => it.entry === entry) || corePending.some((it) => it.key === entry.key)) continue;
          lazyPending.push({ entry, st: stageProgramSpec(entry.spec) });
        }
        return;
      }
      if (lazyPending.length === 0) return;
      const item = lazyPending[0];
      if (!gl.getProgramParameter(item.st.prog, parallelExt.COMPLETION_STATUS_KHR)) return;
      lazyPending.shift();
      try {
        const p = finalizeStagedProgram(item.st);
        item.entry.assign(p);
      } catch {
        cleanupStagedPrograms([item.st]);
      }
      return;
    }
    for (let i = 0; i < LAZY_WARM_LIST.length; i++) {
      const entry = LAZY_WARM_LIST[i];
      if (!entry.get()) {
        try {
          entry.assign(compileProgram(entry.spec[0], entry.spec[1], entry.spec[2]));
        } catch {
          // ignore on minimal mocks
        }
        return;
      }
    }
  }

  // Lazy getters for legacy / non-fused / rare fallback shader programs (warmed asynchronously at idle)
  const ensureRemapP = () => (remapP || finalizeCoreKey('remapP') || ensureLazyProgram(7));
  const ensureSplatVelP = () => ensureLazyProgram(0);
  const ensureSplatDyeP = () => ensureLazyProgram(1);
  const ensureSyncDyeP = () => ensureLazyProgram(2);
  const ensureClearP = () => ensureLazyProgram(3);
  const ensureSeepDyeP = () => ensureLazyProgram(4);
  const ensureDisplayHP = () => ensureLazyProgram(5);
  function ensureFlowFluidHP() {
    if (!flowFluidHP) {
      try {
        flowFluidHP = finalizeCoreKey('flowFluidHP') || ensureLazyProgram(6);
      } catch {
        flowFluidHP = null;
      }
    }
    return flowFluidHP;
  }
  function stageFlowPlaneFastP() {
    if (!flowPlaneFastP && !lazyFlowPlanePending && gl && !lost && hasParallelCompile) {
      try {
        lazyFlowPlanePending = stageProgramSpec([DISPLAY_VS, FLOW_PLANE_FAST_FS, false]);
      } catch {
        lazyFlowPlanePending = null;
      }
    }
  }
  function ensureFlowPlaneFastP() {
    if (flowPlaneFastP) return flowPlaneFastP;
    if (!gl || lost) return null;
    if (lazyFlowPlanePending) {
      if (hasParallelCompile && !gl.getProgramParameter(lazyFlowPlanePending.prog, parallelExt.COMPLETION_STATUS_KHR)) {
        return null;
      }
      const st = lazyFlowPlanePending;
      lazyFlowPlanePending = null;
      try {
        flowPlaneFastP = finalizeStagedProgram(st);
      } catch {
        cleanupStagedPrograms([st]);
        flowPlaneFastP = null;
      }
      return flowPlaneFastP;
    }
    if (hasParallelCompile) {
      stageFlowPlaneFastP();
      return null;
    }
    try {
      flowPlaneFastP = compileProgram(DISPLAY_VS, FLOW_PLANE_FAST_FS, false);
    } catch {
      flowPlaneFastP = null;
    }
    return flowPlaneFastP;
  }
  function ensureShutFbos(wPx, hPx) {
    if (shutSharpFbo && shutTmpFbo && shutSharpFbo.w === wPx && shutSharpFbo.h === hPx) return true;
    if (shutSharpFbo) { deleteFboGl(gl, shutSharpFbo); shutSharpFbo = null; }
    if (shutTmpFbo) { deleteFboGl(gl, shutTmpFbo); shutTmpFbo = null; }
    const useSrgb = !!srgbFboCap;
    shutTmpSrgb = useSrgb;
    const shutFmt = useSrgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
    shutSharpFbo = createFbo(wPx, hPx, shutFmt, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    shutTmpFbo = createFbo(wPx, hPx, shutFmt, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    return !!(shutSharpFbo && shutTmpFbo);
  }

  const probeFormat = (internalFormat, format, type, filter) =>
    probeFormatGl(gl, internalFormat, format, type, filter);

  function createFbo(w, h, internalFormat, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
    const f = createFboGl(gl, w, h, internalFormat, format, type, filter, wrap);
    curVpW = w;
    curVpH = h;
    return f;
  }

  function createDoubleFbo(w, h, internalFormat, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
    const f = createDoubleFboGl(gl, w, h, internalFormat, format, type, filter, wrap);
    curVpW = w;
    curVpH = h;
    return f;
  }

  /** The ink's grid, made anew at another size (preserving live ink/sparks when `preserve` is true). True when it changed. */
  function setDyeGrid(res, preserve = false) {
    if (!gl || !ready || lost || res === DYE_RES) return false;
    if (!resources2DReady) {
      DYE_RES = res;
      return true;
    }
    if (preserve) ensureRemapP();
    const canKeep = !!(preserve && dyeFbo && remapP && currentDomain && (currentDomain.kind === 'H' || currentDomain.kind === 'E'));
    const oldDyeRead = canKeep ? dyeFbo.read : null;

    if (canKeep) {
      for (const f of [dyeFbo.write, dyeTmpFbo, foldDyeFbo]) deleteFboGl(gl, f);
    } else {
      for (const f of [dyeFbo.read, dyeFbo.write, dyeTmpFbo, foldDyeFbo]) deleteFboGl(gl, f);
    }
    lastWrittenFbo = null;
    lastWrittenIsFloat = false;
    uvCache.valid = false;
    DYE_RES = res;
    dyeFbo = createDoubleFbo(DYE_RES, DYE_RES, dyeFmtNow.internal, dyeFmtNow.format, dyeFmtNow.type, dyeFmtNow.filter);
    dyeTmpFbo = createFbo(DYE_RES, DYE_RES, dyeFmtNow.internal, dyeFmtNow.format, dyeFmtNow.type, dyeFmtNow.filter);
    foldDyeFbo = createFbo(DYE_RES, DYE_RES, lutFmtNow.internal, lutFmtNow.format, lutFmtNow.type, gl.NEAREST);
    const oldSparkInk = sparks.resizeGridFbos(canKeep, DYE_RES, dyeFmtNow);
    // (the new textures clamp at their edges; the others may wrap, for a flat surface: say so to all of them again)
    const ws = currentWrapS, wt = currentWrapT;
    currentWrapS = currentWrapT = -1;
    setSimWrap(ws, wt);
    curVpW = 0; curVpH = 0;

    if (canKeep && oldDyeRead) {
      setPassState();
      gl.useProgram(remapP.prog);
      if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) gl.uniform1i(remapP.u.uMode, 1);
      if (remapP.u.uEuclidU !== undefined && remapP.u.uEuclidU !== null) gl.uniform4f(remapP.u.uEuclidU, 1, 0, 0, 1);
      gl.uniform1i(remapP.u.uIsVel, 0);
      gl.uniform1i(remapP.u.uRes, DYE_RES);
      gl.uniform1i(remapP.u.uSrc, oldDyeRead.attach(0));
      blit(dyeFbo.read.fbo, DYE_RES, DYE_RES);
      sparks.remapOldInk(oldSparkInk, remapP, DYE_RES);
      deleteFboGl(gl, oldDyeRead);
      bakeFold(ctx, currentDomain, { sim: false, dye: true });
    }
    return true;
  }

  /** The velocity/pressure simulation grid, resized adaptively for wide rosettes and Klein domains. */
  function setSimGrid(res, preserve = false) {
    if (!gl || !ready || lost || res === SIM_RES) return false;
    if (!resources2DReady) {
      SIM_RES = res;
      return true;
    }
    if (preserve) ensureRemapP();
    const canKeep = !!(preserve && velFbo && remapP && currentDomain && (currentDomain.kind === 'H' || currentDomain.kind === 'E'));
    const oldVelRead = canKeep ? velFbo.read : null;

    if (canKeep) {
      for (const f of [velFbo.write, pressureFbo.read, pressureFbo.write, divFbo, curlFbo, foldSimFbo]) deleteFboGl(gl, f);
    } else {
      for (const f of [velFbo.read, velFbo.write, pressureFbo.read, pressureFbo.write, divFbo, curlFbo, foldSimFbo]) deleteFboGl(gl, f);
    }
    lastWrittenFbo = null;
    lastWrittenIsFloat = false;
    SIM_RES = res;
    velFbo = createDoubleFbo(SIM_RES, SIM_RES, velFmtNow.internal, velFmtNow.format, velFmtNow.type, velFmtNow.filter);
    pressureFbo = createDoubleFbo(SIM_RES, SIM_RES, scalarFmtNow.internal, scalarFmtNow.format, scalarFmtNow.type, scalarFmtNow.filter);
    divFbo = createFbo(SIM_RES, SIM_RES, scalarFmtNow.internal, scalarFmtNow.format, scalarFmtNow.type, gl.NEAREST);
    curlFbo = createFbo(SIM_RES, SIM_RES, scalarFmtNow.internal, scalarFmtNow.format, scalarFmtNow.type, scalarFmtNow.filter);
    foldSimFbo = createFbo(SIM_RES, SIM_RES, lutFmtNow.internal, lutFmtNow.format, lutFmtNow.type, gl.NEAREST);
    const ws = currentWrapS, wt = currentWrapT;
    currentWrapS = currentWrapT = -1;
    setSimWrap(ws, wt);
    curVpW = 0; curVpH = 0;

    if (canKeep && oldVelRead) {
      setPassState();
      gl.useProgram(remapP.prog);
      if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) gl.uniform1i(remapP.u.uMode, 1);
      if (remapP.u.uEuclidU !== undefined && remapP.u.uEuclidU !== null) gl.uniform4f(remapP.u.uEuclidU, 1, 0, 0, 1);
      gl.uniform1i(remapP.u.uIsVel, 1);
      gl.uniform1i(remapP.u.uRes, SIM_RES);
      gl.uniform1i(remapP.u.uSrc, oldVelRead.attach(0));
      blit(velFbo.read.fbo, SIM_RES, SIM_RES);
      deleteFboGl(gl, oldVelRead);
      // Clear pressure buffers on grid change so SOR starts cleanly at the new resolution
      gl.clearColor(0, 0, 0, 0);
      for (const pf of [pressureFbo.read, pressureFbo.write]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, pf.fbo);
        gl.viewport(0, 0, SIM_RES, SIM_RES);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      curVpW = SIM_RES; curVpH = SIM_RES;
      bakeFold(ctx, currentDomain, { sim: true, dye: false });
    }
    return true;
  }

  const wantAdaptiveSimRes = (domain, chart = 'disc') => {
    const stepRate = readKnob('fluid.stepRate');
    const govActive = flag('perf.governor') === true;
    const displayFilter = (govActive && stepRate !== 2) ? 'catmull' : readKnob('fluid.displayFilter');
    const baseSim = wantAdaptiveSimResCfg(domain, chart, {
      baseSimRes: BASE_SIM_RES,
      isPhone,
      domHx,
      domHy,
      displayFilter,
      stepRate,
    });
    if (
      domain && domain.kind === 'E' && !domain.frieze && chart === 'plane'
      && !isPhone && (gpuClass === 'desktop_high' || gpuClass === 'tablet_high')
      && lastRenderTier === 0 && displayFilter !== 'bilinear' && stepRate !== 2
    ) {
      const eMax = domain.e1 && domain.e2
        ? Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1]))
        : 0;
      if (eMax >= 3.5 || Math.min(lastCanvasW, lastCanvasH) >= 950) return Math.max(224, baseSim);
    }
    return baseSim;
  };

  const wantAdaptiveDyeRes = (domain, chart = 'disc', zoom = 1, tier = lastRenderTier, dyeOnlyNow = dyeOnly) => {
    const stepRate = readKnob('fluid.stepRate');
    const govActive = flag('perf.governor') === true;
    const displayFilter = (govActive && stepRate !== 2) ? 'catmull' : readKnob('fluid.displayFilter');
    const base = wantAdaptiveDyeResCfg(domain, chart, zoom, {
      dyeResFlat: DYE_RES_FLAT,
      currentDyeRes: DYE_RES,
      isPhone,
      domHx,
      domHy,
      displayFilter,
      stepRate,
      dyeOnly: dyeOnlyNow,
    });
    if (
      domain
      && (
        (domain.kind === 'H' && ((chart === 'uhp' && lastCanvasW >= 1200 && lastCanvasH >= 1000) || (chart === 'disc' && ((dyeOnlyNow && Math.min(lastCanvasW, lastCanvasH) >= 1000) || (lastCanvasW >= 2500 && lastCanvasH >= 1900)))))
        || (domain.kind === 'E' && domain.frieze && chart === 'ring' && lastCanvasW >= 1200 && lastCanvasH >= 1000)
      )
      && !isPhone && !isTouch && gpuClass === 'desktop_high' && tier === 0
      && displayFilter !== 'bilinear' && stepRate !== 2
    ) {
      return Math.max(1024, base);
    }
    if (
      domain && domain.kind === 'H' && chart === 'disc'
      && !isPhone && isTouch && tier <= 1
      && Math.min(lastCanvasW, lastCanvasH) >= 950
      && Math.max(domHx, domHy) >= 0.55
      && displayFilter !== 'bilinear' && stepRate !== 2
    ) {
      return Math.max(1024, base);
    }
    if (
      domain && domain.kind === 'H' && chart === 'klein'
      && isPhone && tier === 0
      && displayFilter !== 'bilinear' && stepRate !== 2
    ) {
      return Math.max(512, base);
    }
    if (
      domain && domain.kind === 'E' && !domain.frieze && chart === 'plane'
      && !isPhone && (gpuClass === 'desktop_high' || gpuClass === 'tablet_high')
      && tier <= 1 && displayFilter !== 'bilinear' && stepRate !== 2
    ) {
      const eMax = domain.e1 && domain.e2
        ? Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1]))
        : 0;
      if (eMax >= 3.5 || Math.min(lastCanvasW, lastCanvasH) >= 950) return Math.max(1024, base);
    }
    return base;
  };

  function setSimWrap(wrapS, wrapT = wrapS) {
    if (!gl || !ready || (currentWrapS === wrapS && currentWrapT === wrapT)) return;
    currentWrapS = wrapS;
    currentWrapT = wrapT;
    const list = [velFbo.read, velFbo.write, dyeFbo.read, dyeFbo.write, dyeTmpFbo, pressureFbo.read, pressureFbo.write, divFbo, curlFbo];
    sparks.wrapTextures(list);
    for (let i = 0; i < list.length; i++) {
      gl.bindTexture(gl.TEXTURE_2D, list[i].tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function clearAllFbos() {
    if (!gl || !ready || !resources2DReady) return;
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    const list = [velFbo.read, velFbo.write, dyeFbo.read, dyeFbo.write, dyeTmpFbo, pressureFbo.read, pressureFbo.write, divFbo, curlFbo];
    for (let i = 0; i < list.length; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, list[i].fbo);
      gl.viewport(0, 0, list[i].w, list[i].h);
      curVpW = list[i].w;
      curVpH = list[i].h;
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function clearPendingPrograms() {
    if (lazyPending.length) {
      cleanupStagedPrograms(lazyPending.map((it) => it.st));
      lazyPending.length = 0;
    }
    if (corePending.length) {
      cleanupStagedPrograms(corePending.map((it) => it.st));
      corePending.length = 0;
    }
    if (lazyFlowPlanePending) {
      cleanupStagedPrograms([lazyFlowPlanePending]);
      lazyFlowPlanePending = null;
    }
    lazyWarmQueued = false;
  }

  function initResources() {
    gl = glCanvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return false;
    const maxTextureSize = typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined
      ? (Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0)
      : 0;
    glMaxTextureSize = maxTextureSize;
    if (!(opts && opts.gpuClass)) {
      gpuClass = classifyGpu(readGlRenderer(gl), { isPhone, isTouch, maxTextureSize }).gpuClass;
    }

    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
    hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');
    glGpuClass = classifyGpu(readGlRenderer(gl), { isPhone, isTouch, maxTextureSize }).gpuClass;
    gpuMonitor.reinit(gl);

    const rgba16f = probeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
    const rg16f = rgba16f && probeFormat(gl.RG16F, gl.RG, gl.HALF_FLOAT, gl.LINEAR);
    const r16f = rgba16f && probeFormat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR);
    const rgba32fNearest = probeFormat(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
    const rg32fNearest = gl.RG32F ? probeFormat(gl.RG32F, gl.RG, gl.FLOAT, gl.NEAREST) : false;
    const rgba16fNearest = rgba16f || probeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);
    srgbFboCap = probeFormat(gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    clearPendingPrograms();

    const dyeFmt = rgba16f
      ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }
      : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR };
    const velFmt = rg16f
      ? { internal: gl.RG16F, format: gl.RG, type: gl.HALF_FLOAT, filter: gl.LINEAR }
      : dyeFmt;
    const scalarFmt = r16f
      ? { internal: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, filter: gl.LINEAR }
      : velFmt;
    const lutFmt = rgba32fNearest
      ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, filter: gl.NEAREST }
      : rgba16fNearest
        ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.NEAREST }
        : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.NEAREST };
    displayUvFmt = rg32fNearest
      ? { internal: gl.RG32F, format: gl.RG, type: gl.FLOAT, filter: gl.NEAREST }
      : rgba32fNearest
        ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, filter: gl.NEAREST }
        : null;
    displayUvCuspFmt = rgba32fNearest
      ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, filter: gl.NEAREST }
      : null;
    simIsFloat = rgba16f;

    simFormatName = rgba16f ? (rg16f && r16f ? 'R16F/RG16F/RGBA16F' : 'RGBA16F') : 'RGBA8';
    rgba32fNearestCap = rgba32fNearest;
    velFmtNow = velFmt; scalarFmtNow = scalarFmt; dyeFmtNow = dyeFmt; lutFmtNow = lutFmt;
    resources2DReady = false;
    sparks.resetOnInit();
    bakeFoldP = remapP = splatVelP = splatDyeP = batchSplatVelP = batchSplatDyeP = syncVelP = syncDyeP = null;
    curlP = vorticityP = divP = clearP = pressureP = gradSubP = advectVelP = advectDyeP = macCormackDyeP = seepDyeP = null;
    displayHP = displayHFastP = bakeDisplayUvP = displayCachedHP = displayEP = flowFluidHP = flowPlaneFastP = null;
    velFbo = dyeFbo = dyeTmpFbo = pressureFbo = divFbo = curlFbo = foldSimFbo = foldDyeFbo = null;
    shutSharpFbo = shutTmpFbo = null;
    shutTmpSrgb = false;
    curShutScale = 1.0;
    activeMovingTouch = false;
    gpuHot = false;
    gpuHotCoolFrames = 0;
    lastCuspCadence = 'auto';
    lastFlowTaps = null;

    emptyVao = gl.createVertexArray();
    wallUbo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
    gl.bufferData(gl.UNIFORM_BUFFER, wallBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
    splatUbo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, splatUbo);
    gl.bufferData(gl.UNIFORM_BUFFER, splatUboBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, splatUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);

    sphereGL = null;
    cuspGL = null;
    zoomGL = null;
    hypZoomGL = null;
    bloomPass = null;
    lastViewE = null;
    lastViewH = null;
    clearPendingPrograms();
    lastSceneTex = null;
    uvCache.fbo = null;
    uvCache.streak = 0;
    uvCache.valid = false;
    uvCache.bakedDomainSeq = -1;
    lastWrittenFbo = null;
    lastWrittenIsFloat = false;
    resetPrevRenderInfo();

    currentWrapS = gl.CLAMP_TO_EDGE;
    currentWrapT = gl.CLAMP_TO_EDGE;
    curVpW = 0;
    curVpH = 0;
    ready = true;
    if (perfHooks && typeof perfHooks.registerGl === 'function') perfHooks.registerGl('fluid', gl);
    if (onGlChange) onGlChange(gl);
    return true;
  }

  // Lazily compile active 2D (H/E) shaders in ONE parallel batch and allocate 2D FBOs only when entering H or E.
  // Opening a spherical orbifold in Fluid/Jets skips all 29 H/E shaders & 13 2D FBOs completely!
  function ensure2DResources(kindHint = currentDomain ? currentDomain.kind : 'H') {
    if (resources2DReady) return true;
    if (!gl || !ready || lost) return false;
    const velFmt = velFmtNow, scalarFmt = scalarFmtNow, dyeFmt = dyeFmtNow, lutFmt = lutFmtNow;
    const coreSpecs = [
      [QUAD_VS, BAKE_FOLD_LUT_FS, { wall: true }],
      [QUAD_VS, REMAP_FS, { wall: true }],
      [QUAD_VS, BATCH_SPLAT_VEL_FS, { splat: true }],
      [QUAD_VS, BATCH_SPLAT_DYE_FS, { splat: true }],
      [QUAD_VS, SYNC_VEL_FS],
      [QUAD_VS, CURL_FS],
      [QUAD_VS, VORTICITY_FS],
      [QUAD_VS, DIVERGENCE_FS],
      [QUAD_VS, PRESSURE_FS],
      [QUAD_VS, GRAD_SUB_FS],
      [QUAD_VS, ADVECT_VEL_FS],
      [QUAD_VS, ADVECT_DYE_FS],
      [QUAD_VS, MACCORMACK_DYE_FS],
      [DISPLAY_VS, DISPLAY_H_FAST_FS, { wall: true }],
      [DISPLAY_VS, FLOW_FLUID_H_FS],
      [DISPLAY_VS, BAKE_DISPLAY_UV_FS, { wall: true }],
      [DISPLAY_VS, DISPLAY_CACHED_H_FS],
      [DISPLAY_VS, DISPLAY_E_FS],
    ];
    const coreAssign = [
      (p) => { bakeFoldP = p; },
      (p) => { remapP = p; },
      (p) => { batchSplatVelP = p; },
      (p) => { batchSplatDyeP = p; },
      (p) => { syncVelP = p; },
      (p) => { curlP = p; },
      (p) => { vorticityP = p; },
      (p) => { divP = p; },
      (p) => { pressureP = p; },
      (p) => { gradSubP = p; },
      (p) => { advectVelP = p; },
      (p) => { advectDyeP = p; },
      (p) => { macCormackDyeP = p; },
      (p) => { displayHFastP = p; },
      (p) => { flowFluidHP = p; },
      (p) => { bakeDisplayUvP = p; },
      (p) => { displayCachedHP = p; },
      (p) => { displayEP = p; },
    ];
    const coreKeys = [
      'bakeFoldP', 'remapP', 'batchSplatVelP', 'batchSplatDyeP', 'syncVelP',
      'curlP', 'vorticityP', 'divP', 'pressureP', 'gradSubP',
      'advectVelP', 'advectDyeP', 'macCormackDyeP',
      'displayHFastP', 'flowFluidHP', 'bakeDisplayUvP', 'displayCachedHP', 'displayEP',
    ];
    if (hasParallelCompile) {
      const staged = coreSpecs.map((spec) => stageProgramSpec(spec));
      const isE = kindHint === 'E';
      try {
        for (let i = 0; i < staged.length; i++) {
          const defer = i === 1 || (isE ? (i >= 13 && i <= 16) : i === 17);
          if (defer) {
            corePending.push({ key: coreKeys[i], st: staged[i], assign: coreAssign[i] });
          } else {
            coreAssign[i](finalizeStagedProgram(staged[i]));
          }
        }
      } catch (err) {
        cleanupStagedPrograms(staged);
        corePending.length = 0;
        throw err;
      }
      if (isE) stageFlowPlaneFastP();
      if (flag('fluid.bloom')) ensureBloomPass();
    } else {
      const compiled = compileProgramBatch(coreSpecs);
      for (let i = 0; i < compiled.length; i++) coreAssign[i](compiled[i]);
    }

    sparks.initPrograms(rgba32fNearestCap, compileProgramBatch);

    velFbo = createDoubleFbo(SIM_RES, SIM_RES, velFmt.internal, velFmt.format, velFmt.type, velFmt.filter);
    dyeFbo = createDoubleFbo(DYE_RES, DYE_RES, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
    dyeTmpFbo = createFbo(DYE_RES, DYE_RES, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
    pressureFbo = createDoubleFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, scalarFmt.filter);
    divFbo = createFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, gl.NEAREST);
    curlFbo = createFbo(SIM_RES, SIM_RES, scalarFmt.internal, scalarFmt.format, scalarFmt.type, scalarFmt.filter);
    foldSimFbo = createFbo(SIM_RES, SIM_RES, lutFmt.internal, lutFmt.format, lutFmt.type, gl.NEAREST);
    foldDyeFbo = createFbo(DYE_RES, DYE_RES, lutFmt.internal, lutFmt.format, lutFmt.type, gl.NEAREST);
    sparks.initFbos(DYE_RES, dyeFmt);
    warmInitial2DPso(ctx, kindHint);
    resources2DReady = true;
    return true;
  }

  const syncPx = new Uint8Array(4);
  const syncPxF = new Float32Array(4);
  function finishFluidGl() {
    if (!gl || !ready || lost) return;
    try {
      if (!gl.isContextLost || !gl.isContextLost()) {
        if (typeof gl.finish === 'function') gl.finish();
        if (typeof gl.readPixels === 'function') {
          const prevFb = typeof gl.getParameter === 'function' ? gl.getParameter(gl.FRAMEBUFFER_BINDING) : null;
          const targetFb = lastWrittenFbo;
          if (prevFb !== targetFb) gl.bindFramebuffer(gl.FRAMEBUFFER, targetFb);
          if (targetFb && lastWrittenIsFloat) {
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, syncPxF);
          } else {
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, syncPx);
          }
          if (prevFb !== targetFb) gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
        }
      }
    } catch { /* context lost */ }
  }

  function bindPerf(p) {
    perfHooks = p || null;
    if (perfHooks) {
      spanSplat = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.splat') : -1;
      spanPressure = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.pressure') : -1;
      spanAdvect = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.advect') : -1;
      spanRender = typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('fluid.render') : -1;
      if (ready && !lost && gl && typeof perfHooks.registerGl === 'function') {
        perfHooks.registerGl('fluid', gl);
      }
    } else {
      spanSplat = spanPressure = spanAdvect = spanRender = -1;
    }
    if (sphereGL && typeof sphereGL.setPerf === 'function') sphereGL.setPerf(perfHooks);
    if (cuspGL && typeof cuspGL.setPerf === 'function') cuspGL.setPerf(perfHooks);
    if (zoomGL && typeof zoomGL.setPerf === 'function') zoomGL.setPerf(perfHooks);
    if (hypZoomGL && typeof hypZoomGL.setPerf === 'function') hypZoomGL.setPerf(perfHooks);
    if (sphereZoomGL && typeof sphereZoomGL.setPerf === 'function') sphereZoomGL.setPerf(perfHooks);
    if (bloomPass && typeof bloomPass.setPerf === 'function') bloomPass.setPerf(perfHooks);
  }
  if (perfHooks) bindPerf(perfHooks);

  function ensureHypZoomGL({ staggered = false } = {}) {
    if (hypZoomGL || !gl || !ready || lost) return hypZoomGL;
    try {
      const wantDeskHypRes = (glMaxTextureSize >= 256 && glMaxTextureSize < 2560) ? glMaxTextureSize : 2560;
      const childDyeRes = (glGpuClass === 'desktop_high' && !isPhone && !isTouch) ? wantDeskHypRes : undefined;
      hypZoomGL = createFluidHypZoomGL(gl, {
        isPhone,
        dyeRes: childDyeRes,
        velFmt: velFmtNow,
        dyeFmt: dyeFmtNow,
        scalarFmt: scalarFmtNow,
        emptyVao,
        staggered,
        perf: perfHooks,
      });
      if (hypZoomGL && typeof hypZoomGL.setTuning === 'function') {
        hypZoomGL.setTuning({ velFade, dyeFade, curl: curlStrength, viscosity, multiscale });
      }
      curVpW = 0;
      curVpH = 0;
    } catch {
      hypZoomGL = null;
    }
    return hypZoomGL;
  }

  function ensureSphereZoomGL({ staggered = false } = {}) {
    if (sphereZoomGL || !gl || !ready || lost) return sphereZoomGL;
    try {
      const childDyeRes = (glGpuClass === 'desktop_high' && !isPhone && !isTouch) ? 1280 : undefined;
      sphereZoomGL = createFluidSphereZoomGL(gl, {
        isPhone,
        dyeRes: childDyeRes,
        velFmt: velFmtNow,
        dyeFmt: dyeFmtNow,
        scalarFmt: scalarFmtNow,
        emptyVao,
        staggered,
        perf: perfHooks,
      });
      if (sphereZoomGL && typeof sphereZoomGL.setTuning === 'function') {
        sphereZoomGL.setTuning({ velFade, dyeFade, curl: curlStrength, viscosity, multiscale });
      }
      curVpW = 0;
      curVpH = 0;
    } catch {
      sphereZoomGL = null;
    }
    return sphereZoomGL;
  }

  function ensureBloomPass() {
    if (bloomPass || !gl || !ready || lost) return bloomPass;
    try {
      bloomPass = createFluidBloomPass(gl, emptyVao, { isPhone, isTouch, perf: perfHooks });
    } catch {
      bloomPass = null;
    }
    return bloomPass;
  }

  function ensureZoomGL({ staggered = false } = {}) {
    if (zoomGL || !gl || !ready || lost) return zoomGL;
    try {
      const childDyeRes = (glGpuClass === 'desktop_high' && !isPhone && !isTouch) ? 1280 : undefined;
      zoomGL = createFluidZoomGL(gl, {
        isPhone,
        dyeRes: childDyeRes,
        velFmt: velFmtNow,
        dyeFmt: dyeFmtNow,
        scalarFmt: scalarFmtNow,
        staggered,
        perf: perfHooks,
      });
      if (zoomGL && typeof zoomGL.setTuning === 'function') {
        zoomGL.setTuning({ velFade, dyeFade, curl: curlStrength, viscosity, multiscale });
      }
      curVpW = 0;
      curVpH = 0;
    } catch {
      zoomGL = null;
    }
    return zoomGL;
  }

  function ensureSphereGL() {
    if (!sphereGL && gl && ready && !lost) {
      sphereGL = createSphereFluidGL(gl, { isPhone, isTouch, gpuClass: glGpuClass, emptyVao, perf: perfHooks });
    }
    return sphereGL;
  }

  function ensureCuspGL() {
    if (cuspGL || !gl || !ready || lost) return cuspGL;
    try {
      cuspGL = createFluidCuspGL(gl, {
        isPhone,
        gpuClass: glGpuClass,
        velFmt: velFmtNow,
        dyeFmt: dyeFmtNow,
        scalarFmt: scalarFmtNow,
        lutFmt: lutFmtNow,
        emptyVao,
        maxFoldSteps: MAX_FOLD_STEPS,
        perf: perfHooks,
      });
      cuspGL.setTuning({ velFade, dyeFade, curl: curlStrength, viscosity, seep: seepRate, seepCap, seepReach });
      curVpW = 0;
      curVpH = 0;
    } catch {
      cuspGL = null;
    }
    return cuspGL;
  }

  function ensureGL() {
    if (ready && !lost) return true;
    if (initTried && !lost) return false;
    initTried = true;
    try {
      return initResources();
    } catch {
      ready = false;
      return false;
    }
  }

  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    ready = false;
    resources2DReady = false;
    active = false;
    sphereGL = null;
    cuspGL = null;
    zoomGL = null;
    hypZoomGL = null;
    sphereZoomGL = null;
    if (bloomPass) { try { bloomPass.dispose(); } catch { /* ignore */ } bloomPass = null; }
    lastViewE = null;
    lastViewH = null;
    lastViewS = null;
    clearPendingPrograms();
    lastSceneTex = null;
    remapP = splatVelP = splatDyeP = syncDyeP = clearP = seepDyeP = displayHP = flowFluidHP = null;
    uvCache.fbo = null;
    shutSharpFbo = shutTmpFbo = null;
    shutTmpSrgb = false;
    uvCache.valid = false;
    uvCache.streak = 0;
    uvCache.bakedDomainSeq = -1;
    cuspState.visValid = false;
    cuspState.warmupFrames = 0;
    lastWrittenFbo = null;
    gpuHot = false;
    gpuHotCoolFrames = 0;
    gpuMonitor.onContextLost();
    resetPrevRenderInfo();
    sparks.onContextLost();
    glCanvas.style.visibility = 'hidden';
    if (perfHooks && typeof perfHooks.unregisterGl === 'function') perfHooks.unregisterGl('fluid');
    if (onGlChange) onGlChange(null);
  });
  glCanvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    initTried = false;
    if (activeWant && ensureGL()) {
      active = true;
      glCanvas.style.visibility = '';
      if (currentDomain) {
        const d = currentDomain;
        currentDomain = null;
        api.setDomain(d, { preserve: false });
      }
      if (lastRenderArgs) api.render(lastRenderArgs);
    }
  });

  function updateMovingTouchState(optsObj = null) {
    if (optsObj && (optsObj.playing || optsObj.painting)) {
      activeMovingTouch = false;
    } else if (optsObj && 'movingTouch' in optsObj) {
      activeMovingTouch = !!(isTouch && optsObj.movingTouch);
    }
    return activeMovingTouch;
  }

  function updateGpuHot() {
    if ((glGpuClass !== 'desktop_high' && glGpuClass !== 'tablet_high') || isPhone) {
      gpuHot = false;
      gpuHotCoolFrames = 0;
      return gpuHot;
    }
    const gm = gpuMonitor.snapshot(false);
    const ms = gm ? (gm.gpuMs || 0) : 0;
    const qMs = gm ? (gm.gpuQueueMs || 0) : 0;
    if (ms > 13.0 || qMs > 14.5) {
      gpuHot = true;
      gpuHotCoolFrames = 0;
    } else if (gpuHot && ms > 0 && ms < 10.5 && qMs < 10.0) {
      gpuHotCoolFrames++;
      if (gpuHotCoolFrames >= 30) {
        gpuHot = false;
        gpuHotCoolFrames = 0;
      }
    }
    return gpuHot;
  }

  function readCuspCadence(optsObj = null) {
    return readCuspCadenceRaw(optsObj, readKnob, isTouch, isPhone, activeMovingTouch, cuspGL ? cuspGL.count() : 0, gpuHot);
  }

  function setPassState() {
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(emptyVao);
  }

  function blit(targetFbo, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
    if (curVpW !== w || curVpH !== h) {
      gl.viewport(0, 0, w, h);
      curVpW = w;
      curVpH = h;
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    lastWrittenFbo = targetFbo;
    lastWrittenIsFloat = targetFbo !== null && simIsFloat;
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  function modeOfDomain(domain) {
    return domain && domain.kind === 'E' ? 1 : 0;
  }

  function syncDomainCache(domain) {
    if (!domain) {
      domCx = 0; domCy = 0; domHx = 0.96; domHy = 0.96;
      return;
    }
    const r = domain.rBox || 0.96;
    const dc = domain.domCenter;
    const dh = domain.domHalf;
    domCx = dc ? dc[0] : 0;
    domCy = dc ? dc[1] : 0;
    domHx = dh ? dh[0] : r;
    domHy = dh ? dh[1] : r;
  }

  function setDomainModeUniforms(u, skipSymUpload = false) {
    const mode = modeOfDomain(currentDomain);
    const isE = mode === 1;
    if (u.uMode !== undefined && u.uMode !== null) gl.uniform1i(u.uMode, mode);
    if (u.uDomCenter !== undefined && u.uDomCenter !== null) gl.uniform2f(u.uDomCenter, domCx, domCy);
    if (u.uDomHalf !== undefined && u.uDomHalf !== null) gl.uniform2f(u.uDomHalf, domHx, domHy);
    if (u.uHasFunnel !== undefined && u.uHasFunnel !== null) {
      gl.uniform1i(u.uHasFunnel, mode === 0 && currentDomain && currentDomain.hasFunnel ? 1 : 0);
    }
    if (u.uMsCascade !== undefined && u.uMsCascade !== null) {
      gl.uniform1f(u.uMsCascade, multiscale ? 1.0 : 0.0);
    }
    if (u.uColorSym !== undefined && u.uColorSym !== null) {
      // (a colour symmetry, color-sym.js: its three inks, by which the dye's passes and the painter permute them.
      // Off on every other domain.)
      const basis = mode === 0 && currentDomain && currentDomain.colorSym ? currentDomain.colorSym.basis : null;
      gl.uniform1i(u.uColorSym, basis ? 1 : 0);
      if (basis && u.uInk !== undefined && u.uInk !== null) gl.uniformMatrix3fv(u.uInk, false, basis.M);
      if (basis && u.uInkInv !== undefined && u.uInkInv !== null) gl.uniformMatrix3fv(u.uInkInv, false, basis.Minv);
    }
    if (u.uRosette !== undefined && u.uRosette !== null) {
      // (a rosette: where its fluid ends and where its ink begins to thin, as radii in the measure of its square,
      // whose half side is 0.5; and how much ink goes in a step at the end. 0 0 0 on every other domain.)
      const ro = isE && currentDomain.rosette ? currentDomain.rosette : null;
      gl.uniform3f(u.uRosette, ro ? 0.5 * ro.rim : 0, ro ? 0.5 * ro.fade : 0, ro ? ROSETTE_INK_OUT : 0);
    }
    if (isE) {
      if (u.uE1 !== undefined && u.uE1 !== null) gl.uniform2f(u.uE1, currentDomain.e1[0], currentDomain.e1[1]);
      if (u.uE2 !== undefined && u.uE2 !== null) gl.uniform2f(u.uE2, currentDomain.e2[0], currentDomain.e2[1]);
      if (u.uInv !== undefined && u.uInv !== null) {
        const inv = currentDomain.inv;
        gl.uniform4f(u.uInv, inv[0], inv[1], inv[2], inv[3]);
      }
      if (u.uGinv !== undefined && u.uGinv !== null) {
        const g = currentDomain.Ginv;
        gl.uniform3f(u.uGinv, g[0], g[1], g[2]);
      }
      if (u.uFrieze !== undefined && u.uFrieze !== null) gl.uniform1i(u.uFrieze, currentDomain.frieze ? 1 : 0);
      if (u.uStripHalf !== undefined && u.uStripHalf !== null) gl.uniform1f(u.uStripHalf, currentDomain.stripHalf || 0);
      const syms = Array.isArray(currentDomain.syms) && currentDomain.syms.length > 0 ? currentDomain.syms : DEFAULT_E_SYMS;
      const symCount = Math.min(12, syms.length);
      if (u.uSymCount !== undefined && u.uSymCount !== null) gl.uniform1i(u.uSymCount, symCount);
      if (
        !skipSymUpload && (
          (u.uSymM !== undefined && u.uSymM !== null) ||
          (u.uSymT !== undefined && u.uSymT !== null) ||
          (u.uSymA !== undefined && u.uSymA !== null)
        )
      ) {
        symMBuf.fill(0);
        symTBuf.fill(0);
        symABuf.fill(0);
        for (let k = 0; k < symCount; k++) {
          const s = syms[k];
          const o4 = k * 4;
          const o2 = k * 2;
          symMBuf[o4] = s.M[0]; symMBuf[o4 + 1] = s.M[1]; symMBuf[o4 + 2] = s.M[2]; symMBuf[o4 + 3] = s.M[3];
          symTBuf[o2] = s.t[0]; symTBuf[o2 + 1] = s.t[1];
          symABuf[o4] = s.A[0]; symABuf[o4 + 1] = s.A[1]; symABuf[o4 + 2] = s.A[2]; symABuf[o4 + 3] = s.A[3];
        }
        if (u.uSymM !== undefined && u.uSymM !== null) gl.uniform4fv(u.uSymM, symMBuf);
        if (u.uSymT !== undefined && u.uSymT !== null) gl.uniform2fv(u.uSymT, symTBuf);
        if (u.uSymA !== undefined && u.uSymA !== null) gl.uniform4fv(u.uSymA, symABuf);
      }
    }
  }



  function wake(durationSec = 18) {
    energy = 1.0;
    awakeUntilSim = Math.max(awakeUntilSim, simTime + durationSec);
  }

  const readKnob = (name) => (knobsGetter ? knobsGetter(name) : knob(name));

  function updateDrs(stepOpts = null) {
    if (typeof performance === 'undefined') return;
    const now = performance.now();
    const kRate = stepOpts && Number.isFinite(stepOpts.stepRate)
      ? stepOpts.stepRate
      : readKnob('fluid.stepRate');
    const stepRate = Number.isFinite(kRate) && kRate > 1 ? kRate : 1;
    const governorOn = flag('perf.governor') === true;
    if (stepRate > 1 || governorOn) {
      slowStreak = 0;
      fastStreak = 0;
      if (governorOn) drsScale = 1.0;
      lastStepPerfNow = now;
      return;
    }
    if (lastStepPerfNow > 0) {
      const dtMs = now - lastStepPerfNow;
      if (dtMs > 3 && dtMs < 150) {
        emaFrameMs = 0.88 * emaFrameMs + 0.12 * dtMs;
        if (isMobile) {
          if (dtMs > 18.5) {
            slowStreak++;
            fastStreak = 0;
            if (slowStreak >= 8 && drsScale > 0.63) {
              drsScale = drsScale > 0.8 ? 0.75 : 0.62;
              slowStreak = 0;
            }
          } else {
            slowStreak = 0;
            if (emaFrameMs < 17.5 && drsScale < 1.0) {
              fastStreak++;
              if (fastStreak >= 30) {
                drsScale = drsScale < 0.7 ? 0.75 : 1.0;
                fastStreak = 0;
              }
            } else {
              fastStreak = 0;
            }
          }
        }
      }
    }
    lastStepPerfNow = now;
  }

  // Persistent zero-allocation render context & scratch bags passed to fluid-gl-render.js helpers.
  const renderFrame = {
    args: null, W: 0, H: 0, wPx: 0, hPx: 0, cx: 0, cy: 0, Rpx: 0, curDpr: 1, scaleE: 1,
    chart: 'disc', uhpAngle: 0, zoom: 1, G: null, Ge: null, euclidChartId: 0, subtypeE: null,
    picToDom: null, dark: false, before: null, useBilinear: 0, tierR: 0, activeDrs: 1,
    zooming: false, resized2D: false, kindNow: 'H', useFastShutter: true, tapCap: 8,
    shut: false, nTaps: 0, shutOpen: 0, turnVal: 0, mAlphaR: 0, fastTouchShut: false, shutFilter: 0,
    bloomLevels: 3, cuspCadenceR: 'auto', baseShutScale: 1.0,
  };
  const renderOut = {
    fidelityPpt: 1.0,
    fidelityCenterPpt: 1.0,
    fidelityWorstPpt: 1.0,
    fidelityChildActive: false,
    fidelityChildSpan: 0,
    bloomActive: false,
    bloomPassRef: null,
  };
  const ctx = {
    isPhone,
    isTouch,
    BASE_SIM_RES,
    PRESSURE_ITERS,
    MAX_FOLD_STEPS,
    SPHERE_SIM_FACE_RES,
    SPHERE_DYE_FACE_RES,
    prevRenderInfo,
    pendingTransitions,
    uvCache,
    cuspState,
    sparks,
    splatQueue,
    pendingParentSphereSplats,
    wallBuf,
    splatUboBuf,
    splatQBuf,
    splatVBuf,
    mat3Scratch,
    flowTapsBuf,
    gpuMonitor,
    get gl() { return gl; },
    get emptyVao() { return emptyVao; },
    get wallUbo() { return wallUbo; },
    get splatUbo() { return splatUbo; },
    get ready() { return ready; },
    get lost() { return lost; },
    get active() { return active; },
    get perfHooks() { return perfHooks; },
    get spanSplat() { return spanSplat; },
    get spanPressure() { return spanPressure; },
    get spanAdvect() { return spanAdvect; },
    get hasParallelCompile() { return hasParallelCompile; },
    get glGpuClass() { return glGpuClass; },
    get currentDomain() { return currentDomain; },
    get domainSeq() { return domainSeq; },
    get renderCount() { return renderCount; },
    get rendersSinceDomain() { return rendersSinceDomain; },
    get activeMovingTouch() { return activeMovingTouch; },
    get gpuHot() { return gpuHot; },
    get curShutScale() { return curShutScale; },
    get lastRenderChart() { return lastRenderChart; },
    get lastCanvasW() { return lastCanvasW; },
    get lastCanvasH() { return lastCanvasH; },
    get lastShut() { return lastShut; },
    get lastStepDt() { return lastStepDt; },
    set lastStepDt(v) { lastStepDt = v; },
    get simTime() { return simTime; },
    set simTime(v) { simTime = v; },
    get SIM_RES() { return SIM_RES; },
    get DYE_RES() { return DYE_RES; },
    get velFade() { return velFade; },
    get dyeFade() { return dyeFade; },
    get curlStrength() { return curlStrength; },
    get viscosity() { return viscosity; },
    get seepRate() { return seepRate; },
    get seepCap() { return seepCap; },
    get seepReach() { return seepReach; },
    get multiscale() { return multiscale; },
    get dyeOnly() { return dyeOnly; },
    set dyeOnly(v) { dyeOnly = !!v; },
    get paintShine() { return paintShinePts; },
    get domCx() { return domCx; },
    get domCy() { return domCy; },
    get domHx() { return domHx; },
    get domHy() { return domHy; },
    get inradiusCosh() { return inradiusCosh; },
    set inradiusCosh(v) { inradiusCosh = v; },
    get simIsFloat() { return simIsFloat; },
    get stepCount() { return stepCount; },
    set stepCount(v) { stepCount = v; },
    get lastCuspCadence() { return lastCuspCadence; },
    set lastCuspCadence(v) { lastCuspCadence = v; },
    get lastSwipeSurrogateActive() { return lastSwipeSurrogateActive; },
    set lastSwipeSurrogateActive(v) { lastSwipeSurrogateActive = v; },
    get swipeSurrogateFrames() { return swipeSurrogateFrames; },
    set swipeSurrogateFrames(v) { swipeSurrogateFrames = v; },
    get surrogate2DTick() { return surrogate2DTick; },
    set surrogate2DTick(v) { surrogate2DTick = v; },
    get surrogate2DAccumDt() { return surrogate2DAccumDt; },
    set surrogate2DAccumDt(v) { surrogate2DAccumDt = v; },
    get fastTouchDragActive() { return fastTouchDragActive; },
    set fastTouchDragActive(v) { fastTouchDragActive = v; },
    get skippedSphereChildDt() { return skippedSphereChildDt; },
    set skippedSphereChildDt(v) { skippedSphereChildDt = v; },
    get velFbo() { return velFbo; },
    get dyeFbo() { return dyeFbo; },
    get dyeTmpFbo() { return dyeTmpFbo; },
    get pressureFbo() { return pressureFbo; },
    get divFbo() { return divFbo; },
    get curlFbo() { return curlFbo; },
    get foldSimFbo() { return foldSimFbo; },
    get foldDyeFbo() { return foldDyeFbo; },
    get shutSharpFbo() { return shutSharpFbo; },
    get shutTmpFbo() { return shutTmpFbo; },
    get shutTmpSrgb() { return shutTmpSrgb; },
    get displayUvFmt() { return displayUvFmt; },
    get displayUvCuspFmt() { return displayUvCuspFmt; },
    get lastWrittenFbo() { return lastWrittenFbo; },
    get sphereGL() { return sphereGL; },
    get cuspGL() { return cuspGL; },
    get zoomGL() { return zoomGL; },
    get hypZoomGL() { return hypZoomGL; },
    get sphereZoomGL() { return sphereZoomGL; },
    get remapP() { return remapP; },
    get bakeFoldP() { return bakeFoldP; },
    get batchSplatVelP() { return batchSplatVelP; },
    get batchSplatDyeP() { return batchSplatDyeP; },
    get syncVelP() { return syncVelP; },
    get curlP() { return curlP; },
    get vorticityP() { return vorticityP; },
    get divP() { return divP; },
    get pressureP() { return pressureP; },
    get gradSubP() { return gradSubP; },
    get advectVelP() { return advectVelP; },
    get advectDyeP() { return advectDyeP; },
    get macCormackDyeP() { return macCormackDyeP; },
    get displayHFastP() { return displayHFastP || finalizeCoreKey('displayHFastP'); },
    get bakeDisplayUvP() { return bakeDisplayUvP || finalizeCoreKey('bakeDisplayUvP'); },
    get displayCachedHP() { return displayCachedHP || finalizeCoreKey('displayCachedHP'); },
    get displayEP() { return displayEP || finalizeCoreKey('displayEP'); },
    get flowFluidHP() { return flowFluidHP || finalizeCoreKey('flowFluidHP'); },
    get flowPlaneFastP() { return flowPlaneFastP; },
    get lastSceneTex() { return lastSceneTex; },
    set lastSceneTex(v) { lastSceneTex = v; },
    get lastFidelityMetrics() { return lastFidelityMetrics; },
    set lastFidelityMetrics(v) { lastFidelityMetrics = v; },
    get lastViewE() { return lastViewE; },
    set lastViewE(v) { lastViewE = v; },
    get lastViewH() { return lastViewH; },
    set lastViewH(v) { lastViewH = v; },
    get lastViewS() { return lastViewS; },
    set lastViewS(v) { lastViewS = v; },
    get lastFlowTaps() { return lastFlowTaps; },
    set lastFlowTaps(v) { lastFlowTaps = v; },
    setVp(w, h) { curVpW = w; curVpH = h; },
    syncViewport(w, h) {
      if (curVpW !== w || curVpH !== h) {
        gl.viewport(0, 0, w, h);
        curVpW = w;
        curVpH = h;
      }
    },
    setLastWritten(fbo, isFloat) {
      lastWrittenFbo = fbo;
      lastWrittenIsFloat = isFloat;
    },
    setPassState,
    blit,
    finishFluidGl,
    readKnob,
    readCuspCadence,
    updateMovingTouchState,
    updateGpuHot,
    updateDrs,
    wake,
    decayEnergy(dt) {
      energy *= Math.pow(0.995, dt * 60.0);
      if (energy < 0.01) energy = 0;
    },
    modeOfDomain,
    domainBox,
    shownDye,
    setDomainModeUniforms,
    createFbo,
    ensure2DResources,
    ensureSphereGL,
    ensureSphereZoomGL,
    ensureZoomGL,
    ensureHypZoomGL,
    ensureBloomPass,
    ensureRemapP,
    ensureSplatVelP,
    ensureSplatDyeP,
    ensureSyncDyeP,
    ensureClearP,
    ensureSeepDyeP,
    ensureDisplayHP,
    ensureFlowFluidHP,
    ensureFlowPlaneFastP,
    ensureShutFbos,
    warmCorePendingStep,
    warmLazyProgramsStep,
  };

  const api = {
    canvas: glCanvas,
    get gl() { return ready && !lost ? gl : null; },
    isReady: () => ready && !lost,
    isActive: () => active && ready && !lost,
    setPerf: bindPerf,
    setKnobGetter(fn) { knobsGetter = typeof fn === 'function' ? fn : null; },
    setPaintShine(pts) { paintShinePts = Array.isArray(pts) ? pts : []; },
    finishGl: finishFluidGl,

    setVisible(on) {
      activeWant = !!on;
      if (!activeWant) {
        active = false;
        lastStepPerfNow = 0;
        glCanvas.style.visibility = 'hidden';
        return;
      }
      if (!ensureGL()) return;
      active = true;
      slowStreak = 0;
      fastStreak = 0;
      lastStepPerfNow = 0;
      glCanvas.style.visibility = '';
      if (pendingDomain) {
        const { domain, opts } = pendingDomain;
        pendingDomain = null;
        api.setDomain(domain, opts);
      }
    },

    // (burst: false opens on a clean ground, with no starter ink: the Jets print brings its own)
    setDomain(domain, { preserve = false, remapM = null, burst = true } = {}) {
      if (!domain) return;
      if (!ready || lost) {
        pendingDomain = { domain, opts: { preserve, remapM, burst } };
        currentDomain = domain;
        syncDomainCache(domain);
        return;
      }
      const oldDomain = currentDomain;
      const canPreserveH = !!(preserve && oldDomain && oldDomain.kind === 'H' && domain.kind === 'H');
      const canPreserveE = !!(preserve && oldDomain && oldDomain.kind === 'E' && domain.kind === 'E');
      const canPreserveS = !!(preserve && oldDomain && oldDomain.kind === 'S' && domain.kind === 'S' && oldDomain.key === domain.key);
      if (domain.kind !== 'S') {
        if (!ensure2DResources(domain.kind)) return;
        if (domain.kind === 'E') stageFlowPlaneFastP();
        const wantSimRes = wantAdaptiveSimRes(domain, lastRenderChart);
        setSimGrid(wantSimRes, canPreserveH || canPreserveE);
        const wantDyeRes = wantAdaptiveDyeRes(domain, lastRenderChart, lastRenderZoom);
        setDyeGrid(wantDyeRes, canPreserveH || canPreserveE);
      }
      // (a slider keeps the specks where they are on the surface; the sparks it keeps on a flat one only)
      const keepsRow = canPreserveE && !!oldDomain.frieze === !!domain.frieze;
      if (!keepsRow) sparks.kill(canPreserveH);
      domainSeq++;
      rendersSinceDomain = 0;
      if (!canPreserveH && !canPreserveE && !canPreserveS) {
        resetPrevRenderInfo();
        gpuHot = false;
        gpuHotCoolFrames = 0;
      }
      uvCache.valid = false;
      uvCache.streak = 0;
      if (!canPreserveH) {
        cuspState.visValid = false;
        cuspState.warmupFrames = 0;
        cuspState.tick = 0;
      }
      setPassState();

      if (domain.kind === 'H') {
        if (zoomGL) zoomGL.invalidate();
        if (sphereZoomGL) sphereZoomGL.invalidate();
        if (hypZoomGL && !canPreserveH) hypZoomGL.invalidate();
        lastViewE = null;
        lastViewH = null;
        lastViewS = null;
        if (canPreserveH) {
          runRemap(ctx, oldDomain, domain, remapM);
        }
        currentDomain = domain;
        syncDomainCache(domain);
        setSimWrap(gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE);
        uploadWalls(ctx, domain.walls);
        bakeFold(ctx, domain);
        if (canPreserveH) {
          runSyncVel(ctx);
          runSyncDye(ctx);
          sparks.remapH(oldDomain, domain, remapM, mat3Scratch);
        } else {
          splatQueue.length = 0;
          pendingParentSphereSplats.length = 0;
          skippedSphereChildDt = 0;
          clearAllFbos();
          if (burst) api.burst();
        }
        const hasCusps = Array.isArray(domain.cusps) && domain.cusps.length > 0;
        if (hasCusps) {
          const cg = ensureCuspGL();
          if (cg) {
            cg.setDomain(domain, { preserve: canPreserveH, remapM, box: domainBox(domain) });
            curVpW = 0;
            curVpH = 0;
          }
        } else if (cuspGL) {
          cuspGL.setDomain(null);
        }
      } else if (domain.kind === 'S') {
        if (cuspGL) cuspGL.setDomain(null);
        if (zoomGL) zoomGL.invalidate();
        if (hypZoomGL) hypZoomGL.invalidate();
        if (sphereZoomGL && !canPreserveS) sphereZoomGL.invalidate();
        lastViewE = null;
        lastViewH = null;
        lastViewS = null;
        currentDomain = domain;
        syncDomainCache(domain);
        const sg = ensureSphereGL();
        const lowTier = readKnob('fluid.stepRate') === 2 || readKnob('fluid.displayFilter') === 'bilinear';
        if (sg) sg.setDomain(domain, { preserve: canPreserveS, lowTier });
        curVpW = 0;
        curVpH = 0;
        if (!canPreserveS) {
          splatQueue.length = 0;
          pendingParentSphereSplats.length = 0;
          skippedSphereChildDt = 0;
          if (burst) api.burst();
        }
      } else {
        if (cuspGL) cuspGL.setDomain(null);
        if (hypZoomGL) hypZoomGL.invalidate();
        if (sphereZoomGL) sphereZoomGL.invalidate();
        lastViewH = null;
        lastViewS = null;
        if (zoomGL && !canPreserveE) zoomGL.invalidate();
        currentDomain = domain;
        syncDomainCache(domain);
        setSimWrap(gl.REPEAT, domain.frieze ? gl.CLAMP_TO_EDGE : gl.REPEAT);
        bakeFold(ctx, domain);
        if (canPreserveE) {
          const remapE = (!domain.frieze && !oldDomain.frieze)
            ? unimodularLatticeRemap(oldDomain, domain)
            : null;
          if (remapE) runRemapE(ctx, remapE);
          runSyncVel(ctx);
          runSyncDye(ctx);
        } else {
          splatQueue.length = 0;
          pendingParentSphereSplats.length = 0;
          skippedSphereChildDt = 0;
          clearAllFbos();
          if (burst) api.burst();
        }
      }
    },

    /** How fast the flow and the ink fade (what is left after one frame of 1/60 s), how hard the eddies are
     * sharpened, and how ink seeps into bare ground (`seep`: how much of the ink round a texel it may take in a
     * frame, 0 for none; `seepCap`: how thin that ink stays; `seepReach`: from how many texels off, on a grid of 512: the same distance on any other).
     * Called with nothing, it puts back what the Fluid print runs on. */
    setTuning(t = null) {
      const num = (x, d, lo, hi) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);
      velFade = num(t && t.velFade, TUNING.velFade, 0.9, 1);
      dyeFade = num(t && t.dyeFade, TUNING.dyeFade, 0.9, 1);
      curlStrength = num(t && t.curl, TUNING.curl, 0, 60);
      viscosity = (t && Number.isFinite(t.viscosity)) ? num(t.viscosity, TUNING.viscosity, 0, 1) : (t == null ? TUNING.viscosity : viscosity);
      seepRate = num(t && t.seep, TUNING.seep, 0, 1);
      seepCap = num(t && t.seepCap, TUNING.seepCap, 0, 1);
      seepReach = Math.round(num(t && t.seepReach, TUNING.seepReach, 1, 8));
      multiscale = (t && typeof t.multiscale === 'boolean') ? t.multiscale : (t == null ? TUNING.multiscale : multiscale);
      dyeOnly = (t && typeof t.dyeOnly === 'boolean') ? t.dyeOnly : (t == null ? false : dyeOnly);
      const out = { velFade, dyeFade, curl: curlStrength, viscosity, seep: seepRate, seepCap, seepReach, multiscale, dyeOnly };
      if (cuspGL) cuspGL.setTuning(out);
      if (zoomGL && typeof zoomGL.setTuning === 'function') zoomGL.setTuning(out);
      if (hypZoomGL && typeof hypZoomGL.setTuning === 'function') hypZoomGL.setTuning(out);
      if (sphereZoomGL && typeof sphereZoomGL.setTuning === 'function') sphereZoomGL.setTuning(out);
      return out;
    },

    setSparkLook(o = null) {
      return sparks.setSparkLook(o);
    },

    setSpecks(o = null) {
      return sparks.setSpecks(o);
    },

    readSpecks() {
      return sparks.readSpecks();
    },

    queueSplat(packet) {
      if (!packet) return;
      if (splatQueue.length >= 64) splatQueue.shift();
      splatQueue.push(packet);
      wake(18);
    },

    burst(splats = null) {
      const explicit = Array.isArray(splats) && splats.length > 0;
      if (explicit) {
        for (let i = splatQueue.length - 1; i >= 0; i--) {
          if (splatQueue[i]._fallback) splatQueue.splice(i, 1);
        }
      }
      const list = explicit ? splats : buildFallbackBurst(currentDomain);
      for (let i = 0; i < list.length; i++) {
        const pkt = explicit ? list[i] : { ...list[i], _fallback: true };
        api.queueSplat(pkt);
      }
      wake(18);
    },

    clear() {
      splatQueue.length = 0;
      pendingParentSphereSplats.length = 0;
      skippedSphereChildDt = 0;
      energy = 0;
      awakeUntilSim = simTime;
      if (currentDomain && currentDomain.kind === 'S') {
        if (sphereGL) sphereGL.clear();
        if (sphereZoomGL) sphereZoomGL.invalidate();
        curVpW = 0;
        curVpH = 0;
      } else {
        clearAllFbos();
        sparks.kill();
        if (cuspGL) {
          cuspGL.clear();
          cuspState.warmupFrames = 0;
          curVpW = 0;
          curVpH = 0;
        }
        if (zoomGL) {
          zoomGL.invalidate();
          curVpW = 0;
          curVpH = 0;
        }
        if (hypZoomGL) {
          hypZoomGL.invalidate();
          curVpW = 0;
          curVpH = 0;
        }
      }
    },

    step: (dtSec = 1 / 60, stepOpts = null) => stepFluidFrame(ctx, dtSec, stepOpts),

    render(args) {
      if (!ready || lost || !active || !currentDomain || !args) return false;
      // (a frame drawn again, after a resize or a context that came back, is drawn sharp: its shutter is not kept)
      lastRenderArgs = args.before ? { ...args, before: null, open: 0, taps: 0 } : args;
      const { W, H, dpr = 1, chart = 'disc', uhpAngle = 0, picToDom = null, dark = false, before = null, open = 0, taps = 0 } = args;
      if (!(W > 0) || !(H > 0)) return false;

      if (perfHooks) perfHooks.startSpan(spanRender);
      gpuMonitor.beginGpuFrameCounters();
      try {
        const rawFilterKnob = knobsGetter ? knobsGetter('fluid.displayFilter') : undefined;
        const filterDef = knobDefs()['fluid.displayFilter'];
        const filterForced = Boolean(args.displayFilter || (filterDef && filterDef.isForced));
        const tierR = Number.isFinite(args.tier) ? Math.max(0, Math.round(args.tier)) : 0;
        lastRenderTier = tierR;
        const gpuClassNow = args.gpuClass || gpuClass;
        const keepSharpStatic = flag('perf.governor') === true && gpuClassNow !== 'mobile_low' && !filterForced;
        const kFilter = args.displayFilter || (keepSharpStatic ? 'catmull' : rawFilterKnob);
        const useBilinear = kFilter === 'bilinear' ? 1 : 0;
        const kDrs = Number.isFinite(args.drsScale)
          ? args.drsScale
          : (knobsGetter ? knobsGetter('fluid.drsScaleOverride') : undefined);
        const activeDrs = Number.isFinite(kDrs) && kDrs > 0 ? kDrs : drsScale;
        const maxArea = resolveMaxRenderArea(gpuClassNow, tierR);

        const rawArea = W * H * dpr * dpr;
        const areaScale = rawArea > maxArea ? Math.sqrt(maxArea / rawArea) : 1.0;
        const effDpr = dpr * areaScale * activeDrs;
        const wPx = Math.max(2, Math.round(W * effDpr));
        const hPx = Math.max(2, Math.round(H * effDpr));
        if (glCanvas.width !== wPx || glCanvas.height !== hPx || lastCanvasW !== wPx || lastCanvasH !== hPx) {
          glCanvas.width = wPx;
          glCanvas.height = hPx;
          lastCanvasW = wPx;
          lastCanvasH = hPx;
        }

        const zoom = Number.isFinite(args.zoom) && args.zoom > 0 ? args.zoom : 1;
        lastRenderChart = chart;
        lastRenderZoom = zoom;
        const G = chartGeom(chart, W, H, uhpAngle, zoom);
        const cx = args.cx ?? G.cx;
        const cy = args.cy ?? G.cy;
        const Rpx = args.Rpx ?? G.Rpx;
        const scaleE = args.scaleE ?? (G.Rpx / 2.35);
        const curDpr = wPx / W;
        const subtypeE = currentDomain.kind === 'E'
          ? (args.subtype || (currentDomain.rosette ? 'rosette' : currentDomain.frieze ? 'frieze' : 'wallpaper'))
          : null;
        const Ge = currentDomain.kind === 'E'
          ? euclidChartGeom(chart, W, H, {
              subtype: subtypeE,
              zoom,
              scaleE,
              cellScale: args.cellScale || 1,
              riemannView: args.riemannView,
              lpPanY: args.lpPanY || 0,
            })
          : null;
        if (Ge) {
          if (args.cx !== undefined) Ge.cx = args.cx;
          if (args.cy !== undefined) Ge.cy = args.cy;
          if (args.Rpx !== undefined) Ge.Rpx = args.Rpx;
        }
        const euclidChartId = Ge ? Ge.chartId : 0;

        const zooming = !!args.zooming;
        const dyeOnlyR = typeof args.dyeOnly === 'boolean' ? args.dyeOnly : dyeOnly;
        if (typeof args.dyeOnly === 'boolean') dyeOnly = args.dyeOnly;
        let resized2D = false;
        if (currentDomain.kind !== 'S' && !ensure2DResources(currentDomain.kind)) return false;
        setPassState();
        if (currentDomain.kind !== 'S' && !zooming) {
          const prevSim = SIM_RES;
          const prevDye = DYE_RES;
          const wantSimRes = wantAdaptiveSimRes(currentDomain, chart);
          let wantDyeRes = wantAdaptiveDyeRes(currentDomain, chart, zoom, tierR, dyeOnlyR);
          const childActiveNow = !!(
            (currentDomain.kind === 'H' && hypZoomGL && hypZoomGL.isActive() && hypZoomGL.blendWeight() > 0.15)
            || (currentDomain.kind === 'E' && zoomGL && zoomGL.isActive() && zoomGL.blendWeight() > 0.15)
          );
          if (childActiveNow && chart !== 'klein' && !(tierR >= 1 && wantDyeRes < DYE_RES)) {
            wantDyeRes = DYE_RES;
          }
          let resized = false;
          if (wantSimRes !== SIM_RES) { setSimGrid(wantSimRes, true); resized = true; }
          if (wantDyeRes !== DYE_RES) {
            setDyeGrid(wantDyeRes, true);
            resized = true;
            pendingTransitions.push({ kind: 'dye-res', fromRes: prevDye, toRes: DYE_RES, tier: tierR, abrupt: false });
          }
          if (resized) { resized2D = true; setPassState(); }
          if (wantSimRes !== prevSim && wantDyeRes === prevDye) {
            pendingTransitions.push({ kind: 'dye-res', fromRes: prevSim, toRes: SIM_RES, simOnly: true, tier: tierR, abrupt: false });
          }
        }

        updateMovingTouchState(args);
        const surrogateOnR = flag('fluid.motionSurrogate') !== false;
        const playOrPaintR = !!(args.playing || args.painting);
        const mAlphaR = surrogateOnR && !playOrPaintR && Number.isFinite(args.motionAlpha) ? Math.max(0, Math.min(1, args.motionAlpha)) : 0;
        const fastTouchShut = !playOrPaintR && !isPhone && isTouch && (activeMovingTouch || mAlphaR >= 0.40);

        // The shutter: `before` is what picToDom was a frame ago (in this frame's copy of the domain), `open` the part
        // of the way back to it that the frame is exposed over, `taps` how many exposures are taken.
        const kindNow = currentDomain.kind;
        const useFastShutter = !!flag('fluid.fastShutter');
        const kShutterTaps = knobsGetter ? knobsGetter('fluid.shutterTaps') : undefined;
        const rawTapCap = Number.isFinite(kShutterTaps) ? Math.max(0, Math.min(8, Math.round(kShutterTaps))) : 8;
        const tapCap = Math.min(rawTapCap, isPhone ? 4 : (fastTouchShut ? 6 : 8));
        const shut = !!(tapCap >= 2 && before && open > 0 && taps > 1 && picToDom
          && ((kindNow === 'E' && picToDom.Vi && (before.Vi || before.riemannView || Number.isFinite(before.lpPanY)))
            || (kindNow === 'S' && before.view && picToDom.view)
            || (kindNow === 'H' && before.M && picToDom.M)));
        let nTaps = shut ? Math.max(2, Math.min(tapCap, Math.round(taps))) : 0;
        const shutOpen = shut ? Math.min(3, open) : 0;
        if (shut && kindNow === 'S' && tapCap >= 8) {
          const V = picToDom.view, B = before.view;
          const tr = V[0] * B[0] + V[1] * B[1] + V[2] * B[2] + V[3] * B[3] + V[4] * B[4] + V[5] * B[5] + V[6] * B[6] + V[7] * B[7] + V[8] * B[8];
          const ang = Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1))));
          const travelPx = ang * Rpx * shutOpen;
          const sMaxTaps = (wPx * hPx > 1.8e6 || zoom >= 2) ? 8 : 10;
          if (travelPx > 12) nTaps = Math.max(nTaps, Math.min(sMaxTaps, Math.ceil(travelPx * 0.45)));
        }
        const turnVal = shut ? (shutTurn = (shutTurn + 1) % 64) : 0;
        renderCount++;
        rendersSinceDomain++;
        if (shut) shutCount++;
        lastShut = shut ? { taps: nTaps, open: shutOpen } : null;
        lastFlowTaps = null;
        const tierBilinearShut = (tierR >= 2 && (activeMovingTouch || mAlphaR >= 0.35 || nTaps >= 6 || shutOpen > 1.35))
          || (tierR === 1 && (activeMovingTouch || mAlphaR >= 0.35 || nTaps >= 6 || shutOpen > 1.35));
        const deskBilinearShut = nTaps >= 6 && (wPx * hPx > 1.35e6 || kindNow === 'S') && (mAlphaR >= 0.25 || kindNow === 'S');
        const tabletUhpShut = !!(shut && useFastShutter && currentDomain.kind === 'H' && chart === 'uhp' && !isPhone && (isTouch || gpuClassNow === 'tablet_high') && wPx * hPx > 1.2e6);
        const wideDeskUhpShut = !!(shut && useFastShutter && currentDomain.kind === 'H' && chart === 'uhp' && wPx * hPx > 3.2e6);
        const wideTabletUhpShut = !!(shut && currentDomain.kind === 'H' && chart === 'uhp' && !isPhone && (isTouch || gpuClassNow === 'tablet_high') && wPx * hPx > 2.2e6);
        const shutFilter = (useBilinear || wideTabletUhpShut || tabletUhpShut || wideDeskUhpShut || (shut && useFastShutter && (tierBilinearShut || deskBilinearShut || (isPhone && (activeMovingTouch || mAlphaR >= 0.40))))) ? 1 : 0;
        const tabletHeavyR = (gpuClassNow === 'tablet_high' || (!isPhone && isTouch))
          && ((cuspGL && cuspGL.count() > 0 && lastCuspCadence !== 'off')
            || currentDomain.kind === 'S'
            || tierR >= 1);
        const deskHeavyR = gpuClassNow === 'desktop_high'
          && (wPx * hPx > 2.2e6
            || currentDomain.kind === 'S'
            || (cuspGL && cuspGL.count() > 0 && lastCuspCadence !== 'off')
            || tierR >= 1);
        let bloomLevels = ((tierR >= 2 && gpuClassNow === 'mobile_low') || wPx * hPx > 6.0e6)
          ? 0
          : ((isPhone || gpuClassNow === 'mobile_low' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'desktop_igpu' || tabletHeavyR || deskHeavyR)
            ? 2
            : (gpuClassNow === 'desktop_high' && !deskHeavyR ? 3 : 2));
        const cuspCadenceR = readCuspCadence(args);
        lastCuspCadence = cuspCadenceR;
        const baseShutScale = 1.0;
        if (wideTabletUhpShut) {
          const diff = 0.68 - curShutScale;
          curShutScale = Math.abs(diff) <= 0.02 ? 0.68 : curShutScale + 0.35 * diff;
        } else if (activeMovingTouch && currentDomain.kind === 'H') {
          if (!isPhone) {
            curShutScale = tierR >= 1 ? 0.75 : 1.0;
          } else {
            const phoneTarget = mAlphaR <= 0.15 ? 1.0 : Math.max(0.67, 1.0 - 0.33 * Math.min(1, (mAlphaR - 0.15) / 0.55));
            const diff = phoneTarget - curShutScale;
            curShutScale = Math.abs(diff) <= 0.02 ? phoneTarget : curShutScale + 0.35 * diff;
          }
        } else if (shut && (currentDomain.kind === 'H' || currentDomain.kind === 'S') && wPx * hPx > 1.35e6 && mAlphaR > 0.20) {
          const deskTarget = Math.max(0.78, 1.0 - 0.22 * Math.min(1, (mAlphaR - 0.20) / 0.35));
          const diff = deskTarget - curShutScale;
          curShutScale = Math.abs(diff) <= 0.02 ? deskTarget : curShutScale + 0.35 * diff;
        } else if (shut) {
          const diff = baseShutScale - curShutScale;
          curShutScale = Math.abs(diff) <= 0.02 ? baseShutScale : curShutScale + 0.35 * diff;
        } else {
          curShutScale = baseShutScale;
        }

        renderFrame.args = args;
        renderFrame.W = W;
        renderFrame.H = H;
        renderFrame.wPx = wPx;
        renderFrame.hPx = hPx;
        renderFrame.cx = cx;
        renderFrame.cy = cy;
        renderFrame.Rpx = Rpx;
        renderFrame.curDpr = curDpr;
        renderFrame.scaleE = scaleE;
        renderFrame.chart = chart;
        renderFrame.uhpAngle = uhpAngle;
        renderFrame.zoom = zoom;
        renderFrame.G = G;
        renderFrame.Ge = Ge;
        renderFrame.euclidChartId = euclidChartId;
        renderFrame.subtypeE = subtypeE;
        renderFrame.picToDom = picToDom;
        renderFrame.dark = dark;
        renderFrame.before = before;
        renderFrame.useBilinear = useBilinear;
        renderFrame.tierR = tierR;
        renderFrame.gpuClassNow = gpuClassNow;
        renderFrame.activeDrs = activeDrs;
        renderFrame.zooming = zooming;
        renderFrame.playing = !!args.playing;
        renderFrame.painting = !!args.painting;
        renderFrame.resized2D = resized2D;
        renderFrame.kindNow = kindNow;
        renderFrame.useFastShutter = useFastShutter;
        renderFrame.tapCap = tapCap;
        renderFrame.shut = shut;
        renderFrame.nTaps = nTaps;
        renderFrame.shutOpen = shutOpen;
        renderFrame.turnVal = turnVal;
        renderFrame.mAlphaR = mAlphaR;
        renderFrame.fastTouchShut = fastTouchShut;
        renderFrame.shutFilter = shutFilter;
        renderFrame.bloomLevels = bloomLevels;
        renderFrame.cuspCadenceR = cuspCadenceR;
        renderFrame.baseShutScale = baseShutScale;

        if (kindNow === 'S') {
          return renderSphericalBranch(ctx, renderFrame);
        }

        renderOut.fidelityPpt = 1.0;
        renderOut.fidelityCenterPpt = 1.0;
        renderOut.fidelityWorstPpt = 1.0;
        renderOut.fidelityChildActive = false;
        renderOut.fidelityChildSpan = 0;
        renderOut.bloomActive = false;
        renderOut.bloomPassRef = null;

        if (kindNow === 'E') {
          renderEuclideanBranch(ctx, renderFrame, renderOut);
        } else {
          renderHyperbolicBranch(ctx, renderFrame, renderOut);
        }

        return finishTwoDRender(ctx, renderFrame, renderOut);
      } finally {
        gpuMonitor.snapshot(true);
        updateGpuHot();
        if (perfHooks) perfHooks.endSpan(spanRender, finishFluidGl);
      }
    },

    redraw() {
      if (active && ready && !lost && lastRenderArgs) {
        return api.render(lastRenderArgs);
      }
      return false;
    },

    isAwake: () => splatQueue.length > 0 || (simTime < awakeUntilSim && energy > 0.015),

    invalidateSize() {
      lastCanvasW = 0;
      lastCanvasH = 0;
    },

    getFidelityMetrics: () => lastFidelityMetrics,
    getGpuMetrics: () => gpuMonitor.snapshot(false),
    resetGpuMonitor() { gpuMonitor.fence.reset(); },
    getSceneTex: () => lastSceneTex,
    getGlContext: () => (ready && !lost && gl ? { gl, emptyVao } : null),
    consumeTransitions: () => (pendingTransitions.length ? pendingTransitions.splice(0, pendingTransitions.length) : []),

    stats: () => makeStats({
      ready,
      active,
      lost,
      awake: api.isAwake(),
      format: currentDomain && currentDomain.kind === 'S' && sphereGL ? sphereGL.format : simFormatName,
      frames: renderCount,           // (pictures drawn, and how many of them with the shutter open)
      shutFrames: shutCount,
      shut: lastShut ? { ...lastShut } : null,
      shutScale: curShutScale,
      cuspCadence: lastCuspCadence,
      movingTouch: activeMovingTouch,
      gpuHot,
      swipeSurrogateActive: lastSwipeSurrogateActive,
      swipeSurrogateFrames,
      flowTaps: lastFlowTaps ? { ...lastFlowTaps } : null,
      ...sparks.getStats(currentDomain),
    }),
  };

  return api;
}
