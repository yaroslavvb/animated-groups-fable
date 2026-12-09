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
import { createGpuFenceTracker } from './gpu-monitor.js';
import { unimodularLatticeRemap } from './fluid-domain.js';
import {
  MAX_FLUID_WALLS,
  MAX_SPLAT_COPIES,
  MAX_BATCH_COPIES,
  MAX_BATCH_JETS,
  QUAD_VS,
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
  DISPLAY_FS,
  DISPLAY_H_FS,
  DISPLAY_H_FAST_FS,
  FLOW_FLUID_H_FS,
  BAKE_DISPLAY_UV_FS,
  DISPLAY_CACHED_H_FS,
  DISPLAY_E_FS,
  DISPLAY_S_FS,
  FLUID_SHADERS,
  SPARK_SHADERS,
} from './fluid-shaders-display.js';
import { FLOW_PLANE_FAST_FS } from './chain-gl-shaders.js';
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
  jsOctEncode,
  jsOctDecode,
  jsOctBasis,
  det3,
  DEFAULT_E_SYMS,
  buildFallbackBurst,
  stageProgramSpec as stageProgramSpecGl,
  finalizeStagedProgram as finalizeStagedProgramGl,
  cleanupStagedPrograms as cleanupStagedProgramsGl,
  compileProgramBatch as compileProgramBatchGl,
  compileProgram as compileProgramGl,
  probeFormat as probeFormatGl,
  createFbo as createFboGl,
  createDoubleFbo as createDoubleFboGl,
} from './fluid-gl-programs.js';
import {
  createCuspState,
  readCuspCadence as readCuspCadenceRaw,
  anyCuspZoomed as anyCuspZoomedState,
  buildCuspPacing as buildCuspPacingState,
  isPureCuspWell,
} from './fluid-gl-cusps.js';
import {
  renderSphericalBranch,
  renderLegacyDisplayBranch,
  renderEuclideanBranch,
  renderLegacySphereFastBranch,
  renderHyperbolicBranch,
  finishTwoDRender,
} from './fluid-gl-render.js';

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
defineFlag('fluid.fastDisplay', true, { desc: 'Optimized mode-specialized DISPLAY_FS with disc/UHP bounding mesh, tile clear, inradius early-out, and static uvDom cache' });
defineFlag('fluid.fastDomainBake', true, { desc: 'Accelerate BAKE_FOLD_LUT_FS and REMAP_FS using inradius early-out and prior fold LUT' });
defineFlag('fluid.fastShutter', true, { desc: 'Zero-array dual-point differential hyperbolic shutter with convexity fast path, incremental marching, bilinear shutter sampling, and adaptive tap scaling' });
defineFlag('fluid.motionSurrogate', true, { desc: 'Decouple 60 Hz presentation from full PDE cost during fast motion and restore C2 smoothly at rest' });
defineFlag('fluid.swipeSurrogate', true, { desc: 'Use half-cadence 2D PDE stepping and hold cusp/zoom child PDEs steady during fast swipes while presenting 60 Hz motion-blurred frames' });

export function createFluidGL(overlayCanvas, opts = {}) {
  const { isPhone, isTouch } = detectDevice();
  const isMobile = isTouch;
  const BASE_SIM_RES = isPhone ? 128 : 160;
  let SIM_RES = BASE_SIM_RES;
  // The ink's grid. A sphere is one texture from pole to pole (an octahedron's map), and the half of it that faces
  // the eye fills the picture: at the grid every other surface has, one texel of ink was three pixels of the picture
  // across, six on a screen of two pixels to the point. His note of Fri 4 Dec 2026, of 2*2 in the Jets: "The two star
  // two is a circle, so the jets are kind of low resolution. I think it can be improved". So a sphere's ink has twice
  // the grid each way (setDyeGrid, from setDomain). The flow's grid is left as it is: the streams are tuned to it.
  const DYE_RES_FLAT = isPhone ? 256 : 512, DYE_RES_SPHERE = 2 * DYE_RES_FLAT;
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

  const GPU_QUERY_RING_SIZE = 6;
  const GPU_MS_HISTORY_SIZE = 32;
  let timerExt = null;
  const gpuQueries = [null, null, null, null, null, null];
  const gpuQueryInFlight = [false, false, false, false, false, false];
  let gpuQueryWriteIdx = 0;
  let gpuQueryActive = false;
  let gpuBoundFbo = null;
  let frameCountersActive = false;
  let frameFboPasses = 0;
  let frameDrawCalls = 0;
  let frameCompiles = 0;
  let frameFboAllocs = 0;
  let totalCompilesCount = 0;
  let totalFboAllocsCount = 0;
  const gpuMsRing = new Float64Array(GPU_MS_HISTORY_SIZE);
  const gpuSortScratch = new Float64Array(GPU_MS_HISTORY_SIZE);
  let gpuMsRingCount = 0;
  let gpuMsRingHead = 0;
  let lastGpuMs = 0;
  let lastGpuMsP95 = 0;
  let lastGpuMsMax = 0;
  let gpuSampleSeq = 0;
  let gpuFence = null;
  let lastGpuInFlight = 0;
  let lastGpuQueueMs = 0;
  const gpuMetricsScratch = {
    source: 'fluid-gl',
    gpuMs: 0,
    gpuMsP95: 0,
    gpuMsMax: 0,
    gpuSampleSeq: 0,
    gpuInFlight: 0,
    gpuQueueMs: 0,
    gpuQueueMsMax: 0,
    gpuFenceSeq: 0,
    fboPasses: 0,
    drawCalls: 0,
    renderW: 0,
    renderH: 0,
    simRes: 0,
    dyeRes: 0,
    childActive: false,
    childRes: 0,
    cuspCount: 0,
    bloomLevels: 0,
    shutTaps: 0,
    compiledThisFrame: 0,
    fboAllocThisFrame: 0,
    totalCompiles: 0,
    totalFboAllocs: 0,
  };

  function installGlMetricsHooks(targetGl) {
    if (!targetGl || targetGl.__fnMetricsHooked) return;
    targetGl.__fnMetricsHooked = true;
    gpuBoundFbo = null;
    if (typeof targetGl.bindFramebuffer === 'function') {
      const origBindFramebuffer = targetGl.bindFramebuffer;
      targetGl.bindFramebuffer = function (target, framebuffer) {
        gpuBoundFbo = framebuffer || null;
        return origBindFramebuffer.call(this, target, framebuffer);
      };
    }
    if (typeof targetGl.drawArrays === 'function') {
      const origDrawArrays = targetGl.drawArrays;
      targetGl.drawArrays = function () {
        frameDrawCalls++;
        if (gpuBoundFbo !== null) frameFboPasses++;
        return origDrawArrays.apply(this, arguments);
      };
    }
    if (typeof targetGl.drawElements === 'function') {
      const origDrawElements = targetGl.drawElements;
      targetGl.drawElements = function () {
        frameDrawCalls++;
        if (gpuBoundFbo !== null) frameFboPasses++;
        return origDrawElements.apply(this, arguments);
      };
    }
    if (typeof targetGl.linkProgram === 'function') {
      const origLinkProgram = targetGl.linkProgram;
      targetGl.linkProgram = function () {
        frameCompiles++;
        totalCompilesCount++;
        return origLinkProgram.apply(this, arguments);
      };
    }
    if (typeof targetGl.createFramebuffer === 'function') {
      const origCreateFramebuffer = targetGl.createFramebuffer;
      targetGl.createFramebuffer = function () {
        frameFboAllocs++;
        totalFboAllocsCount++;
        return origCreateFramebuffer.apply(this, arguments);
      };
    }
  }

  function initGpuTimer(targetGl) {
    gpuQueryActive = false;
    gpuQueryWriteIdx = 0;
    gpuMsRingCount = 0;
    gpuMsRingHead = 0;
    lastGpuMs = 0;
    lastGpuMsP95 = 0;
    lastGpuMsMax = 0;
    gpuSampleSeq = 0;
    lastGpuInFlight = 0;
    lastGpuQueueMs = 0;
    if (gpuFence) gpuFence.onContextLost();
    gpuFence = createGpuFenceTracker(targetGl);
    for (let i = 0; i < GPU_QUERY_RING_SIZE; i++) {
      gpuQueries[i] = null;
      gpuQueryInFlight[i] = false;
    }
    timerExt = targetGl && typeof targetGl.getExtension === 'function'
      ? targetGl.getExtension('EXT_disjoint_timer_query_webgl2')
      : null;
    if (
      timerExt
      && typeof targetGl.createQuery === 'function'
      && typeof targetGl.beginQuery === 'function'
      && typeof targetGl.endQuery === 'function'
      && typeof targetGl.getQueryParameter === 'function'
      && typeof timerExt.TIME_ELAPSED_EXT === 'number'
    ) {
      try {
        for (let i = 0; i < GPU_QUERY_RING_SIZE; i++) {
          gpuQueries[i] = targetGl.createQuery();
        }
      } catch {
        timerExt = null;
      }
    } else {
      timerExt = null;
    }
  }

  function pollGpuTimerRing() {
    if (!gl || !timerExt || !gl.QUERY_RESULT_AVAILABLE || !gl.QUERY_RESULT) return;
    const disjoint = typeof timerExt.GPU_DISJOINT_EXT === 'number'
      ? !!gl.getParameter(timerExt.GPU_DISJOINT_EXT)
      : false;
    if (disjoint) {
      for (let i = 0; i < GPU_QUERY_RING_SIZE; i++) gpuQueryInFlight[i] = false;
      return;
    }
    let updated = false;
    for (let i = 0; i < GPU_QUERY_RING_SIZE; i++) {
      if (!gpuQueryInFlight[i] || !gpuQueries[i]) continue;
      const avail = gl.getQueryParameter(gpuQueries[i], gl.QUERY_RESULT_AVAILABLE);
      if (!avail) continue;
      const ns = gl.getQueryParameter(gpuQueries[i], gl.QUERY_RESULT);
      gpuQueryInFlight[i] = false;
      if (Number.isFinite(ns) && ns >= 0) {
        const ms = ns * 1e-6;
        if (ms <= 5000) {
          lastGpuMs = ms;
          gpuSampleSeq += 1;
          gpuMsRing[gpuMsRingHead] = ms;
          gpuMsRingHead = (gpuMsRingHead + 1) % GPU_MS_HISTORY_SIZE;
          if (gpuMsRingCount < GPU_MS_HISTORY_SIZE) gpuMsRingCount++;
          updated = true;
        }
      }
    }
    if (updated && gpuMsRingCount > 0) {
      let mx = 0;
      for (let k = 0; k < gpuMsRingCount; k++) {
        const v = gpuMsRing[k];
        gpuSortScratch[k] = v;
        if (v > mx) mx = v;
      }
      for (let a = 1; a < gpuMsRingCount; a++) {
        const key = gpuSortScratch[a];
        let b = a - 1;
        while (b >= 0 && gpuSortScratch[b] > key) {
          gpuSortScratch[b + 1] = gpuSortScratch[b];
          b--;
        }
        gpuSortScratch[b + 1] = key;
      }
      const p95Idx = Math.min(gpuMsRingCount - 1, Math.floor((gpuMsRingCount - 1) * 0.95));
      lastGpuMsP95 = gpuSortScratch[p95Idx];
      lastGpuMsMax = mx;
    }
  }

  function beginGpuFrameCounters() {
    if (frameCountersActive) return;
    frameCountersActive = true;
    frameFboPasses = 0;
    frameDrawCalls = 0;
    frameCompiles = 0;
    frameFboAllocs = 0;
    pollGpuTimerRing();
    if (gpuFence) {
      const fs = gpuFence.poll();
      lastGpuInFlight = fs.inFlight;
      lastGpuQueueMs = fs.queueMs;
    }
    if (gl && timerExt && !gpuQueryActive && !gpuQueryInFlight[gpuQueryWriteIdx] && gpuQueries[gpuQueryWriteIdx]) {
      try {
        gl.beginQuery(timerExt.TIME_ELAPSED_EXT, gpuQueries[gpuQueryWriteIdx]);
        gpuQueryActive = true;
      } catch {
        gpuQueryActive = false;
      }
    }
  }

  function snapshotGpuMetrics(fromRender = false) {
    if (fromRender && gl && timerExt && gpuQueryActive) {
      try {
        gl.endQuery(timerExt.TIME_ELAPSED_EXT);
        gpuQueryInFlight[gpuQueryWriteIdx] = true;
        gpuQueryWriteIdx = (gpuQueryWriteIdx + 1) % GPU_QUERY_RING_SIZE;
      } catch { /* ignore */ }
      gpuQueryActive = false;
    }
    if (fromRender) pollGpuTimerRing();
    if (fromRender && gpuFence) gpuFence.push();
    const fst = gpuFence ? gpuFence.stats() : null;
    const isSphere = !!(currentDomain && currentDomain.kind === 'S');
    const childKind = currentDomain ? currentDomain.kind : 'H';
    const childObj = childKind === 'S' ? sphereZoomGL : (childKind === 'H' ? hypZoomGL : zoomGL);
    const childOn = !!(childObj && typeof childObj.isActive === 'function' && childObj.isActive());
    const fm = lastFidelityMetrics;
    gpuMetricsScratch.source = 'fluid-gl';
    gpuMetricsScratch.gpuMs = +lastGpuMs.toFixed(3);
    gpuMetricsScratch.gpuMsP95 = +lastGpuMsP95.toFixed(3);
    gpuMetricsScratch.gpuMsMax = +lastGpuMsMax.toFixed(3);
    gpuMetricsScratch.gpuSampleSeq = gpuSampleSeq;
    gpuMetricsScratch.gpuInFlight = lastGpuInFlight;
    gpuMetricsScratch.gpuQueueMs = +lastGpuQueueMs.toFixed(2);
    gpuMetricsScratch.gpuQueueMsMax = fst ? +fst.queueMsMax.toFixed(2) : 0;
    gpuMetricsScratch.gpuFenceSeq = fst ? fst.fenceSeq : 0;
    gpuMetricsScratch.fboPasses = frameFboPasses;
    gpuMetricsScratch.drawCalls = frameDrawCalls;
    gpuMetricsScratch.renderW = lastCanvasW;
    gpuMetricsScratch.renderH = lastCanvasH;
    gpuMetricsScratch.simRes = isSphere ? (sphereGL ? sphereGL.simFaceRes : SPHERE_SIM_FACE_RES) : SIM_RES;
    gpuMetricsScratch.dyeRes = isSphere ? 2 * (sphereGL ? sphereGL.dyeFaceRes : SPHERE_DYE_FACE_RES) : DYE_RES;
    gpuMetricsScratch.childActive = fm ? !!fm.childActive : childOn;
    gpuMetricsScratch.childRes = childOn && Number.isFinite(childObj.dyeRes) ? childObj.dyeRes : 0;
    gpuMetricsScratch.cuspCount = cuspGL ? cuspGL.count() : 0;
    gpuMetricsScratch.bloomLevels = fm ? (fm.bloomLevels || 0) : 0;
    gpuMetricsScratch.shutTaps = lastFlowTaps ? (lastFlowTaps.total || 0) : (lastShut ? (lastShut.taps || 0) : 0);
    gpuMetricsScratch.compiledThisFrame = frameCompiles;
    gpuMetricsScratch.fboAllocThisFrame = frameFboAllocs;
    gpuMetricsScratch.totalCompiles = totalCompilesCount;
    gpuMetricsScratch.totalFboAllocs = totalFboAllocsCount;
    if (fromRender) frameCountersActive = false;
  }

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
      setTuning: () => ({ velFade, dyeFade, curl: curlStrength, viscosity, seep: seepRate, seepCap, seepReach, multiscale }),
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
      getGpuMetrics: () => gpuMetricsScratch,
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
  let shutTurn = 0, renderCount = 0, shutCount = 0, lastShut = null;      // (the shutter: fluid-gl's render, `before`)
  let velFmtNow = null, scalarFmtNow = null, dyeFmtNow = null, lutFmtNow = null; // (the formats the grids were made in)
  let lastCanvasW = 0;
  let lastCanvasH = 0;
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
  const splatV3Buf = new Float32Array(MAX_SPLAT_COPIES * 3);
  const symMBuf = new Float32Array(12 * 4);
  const symTBuf = new Float32Array(12 * 2);
  const symABuf = new Float32Array(12 * 4);
  const mat3Scratch = new Float32Array(9);

  let bakeFoldP, remapP, splatVelP, splatDyeP, batchSplatVelP, batchSplatDyeP, syncVelP, syncDyeP;
  let curlP, vorticityP, divP, clearP, pressureP, gradSubP, advectVelP, advectDyeP, macCormackDyeP, seepDyeP;
  let displayP, displayHP, displayHFastP, bakeDisplayUvP, displayCachedHP, displayEP, displaySP, flowFluidHP = null, flowPlaneFastP = null;
  let velFbo, dyeFbo, dyeTmpFbo, pressureFbo, divFbo, curlFbo, foldSimFbo, foldDyeFbo;
  let shutSharpFbo = null, shutTmpFbo = null, shutTmpSrgb = false;
  const flowTapsBuf = new Float32Array(32 * 4);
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
    attachFoldDye: (unit) => attachFoldDye(unit),
    attachFoldSim: (unit) => attachFoldSim(unit),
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
  let parallelExt = null;
  let hasParallelCompile = false;
  let lazyPending = [];
  let lazyWarmQueued = false;
  let corePending = [];
  let lazyFlowPlanePending = null;
  const cuspState = createCuspState();
  let sphereFoldSimTex = null;
  let sphereFoldDyeTex = null;
  let sphereFoldDomainKey = null;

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
    { key: 'displayP', spec: [QUAD_VS, DISPLAY_FS, { wall: true }], get: () => displayP, assign: (p) => { displayP = p; } },
    { key: 'displayHP', spec: [DISPLAY_VS, DISPLAY_H_FS, { wall: true }], get: () => displayHP, assign: (p) => { displayHP = p; } },
    { key: 'displaySP', spec: [DISPLAY_VS, DISPLAY_S_FS, false], get: () => displaySP, assign: (p) => { displaySP = p; } },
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
  const ensureRemapP = () => (remapP || finalizeCoreKey('remapP') || ensureLazyProgram(9));
  const ensureSplatVelP = () => ensureLazyProgram(0);
  const ensureSplatDyeP = () => ensureLazyProgram(1);
  const ensureSyncDyeP = () => ensureLazyProgram(2);
  const ensureClearP = () => ensureLazyProgram(3);
  const ensureSeepDyeP = () => ensureLazyProgram(4);
  const ensureDisplayP = () => ensureLazyProgram(5);
  const ensureDisplayHP = () => ensureLazyProgram(6);
  function ensureFlowFluidHP() {
    if (!flowFluidHP) {
      try {
        flowFluidHP = finalizeCoreKey('flowFluidHP') || ensureLazyProgram(8);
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
    if (shutSharpFbo) { gl.deleteFramebuffer(shutSharpFbo.fbo); gl.deleteTexture(shutSharpFbo.tex); shutSharpFbo = null; }
    if (shutTmpFbo) { gl.deleteFramebuffer(shutTmpFbo.fbo); gl.deleteTexture(shutTmpFbo.tex); shutTmpFbo = null; }
    shutSharpFbo = createFbo(wPx, hPx, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    const useSrgb = !!srgbFboCap;
    shutTmpSrgb = useSrgb;
    shutTmpFbo = createFbo(wPx, hPx, useSrgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    return !!(shutSharpFbo && shutTmpFbo);
  }
  const ensureDisplaySP = () => ensureLazyProgram(7);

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
      for (const f of [dyeFbo.write, dyeTmpFbo, foldDyeFbo]) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
    } else {
      for (const f of [dyeFbo.read, dyeFbo.write, dyeTmpFbo, foldDyeFbo]) { gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex); }
    }
    lastWrittenFbo = null;
    lastWrittenIsFloat = false;
    uvCache.valid = false;
    DYE_RES = res;
    dyeFbo = createDoubleFbo(DYE_RES, DYE_RES, dyeFmtNow.internal, dyeFmtNow.format, dyeFmtNow.type, dyeFmtNow.filter);
    dyeTmpFbo = createFbo(DYE_RES, DYE_RES, dyeFmtNow.internal, dyeFmtNow.format, dyeFmtNow.type, dyeFmtNow.filter);
    foldDyeFbo = createFbo(DYE_RES, DYE_RES, lutFmtNow.internal, lutFmtNow.format, lutFmtNow.type, gl.NEAREST);
    const oldSparkInk = sparks.resizeGridFbos(canKeep, DYE_RES, dyeFmtNow);
    sphereFoldDomainKey = null;                       // (the sphere's table of images is as large as the grid)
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
      gl.deleteFramebuffer(oldDyeRead.fbo);
      gl.deleteTexture(oldDyeRead.tex);
      bakeFoldDyeOnly(currentDomain);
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
      for (const f of [velFbo.write, pressureFbo.read, pressureFbo.write, divFbo, curlFbo, foldSimFbo]) {
        gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex);
      }
    } else {
      for (const f of [velFbo.read, velFbo.write, pressureFbo.read, pressureFbo.write, divFbo, curlFbo, foldSimFbo]) {
        gl.deleteFramebuffer(f.fbo); gl.deleteTexture(f.tex);
      }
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
      gl.deleteFramebuffer(oldVelRead.fbo);
      gl.deleteTexture(oldVelRead.tex);
      // Clear pressure buffers on grid change so SOR starts cleanly at the new resolution
      gl.clearColor(0, 0, 0, 0);
      for (const pf of [pressureFbo.read, pressureFbo.write]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, pf.fbo);
        gl.viewport(0, 0, SIM_RES, SIM_RES);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      curVpW = SIM_RES; curVpH = SIM_RES;
      bakeFoldSimOnly(currentDomain);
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

  const wantAdaptiveDyeRes = (domain, chart = 'disc', zoom = 1, tier = lastRenderTier) => {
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
    });
    if (
      domain
      && (
        (domain.kind === 'H' && ((chart === 'uhp' && lastCanvasW >= 1200 && lastCanvasH >= 1000) || (chart === 'disc' && lastCanvasW >= 2500 && lastCanvasH >= 1900)))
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
      && isPhone && tier <= 1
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
    if (!(opts && opts.gpuClass)) {
      gpuClass = classifyGpu(readGlRenderer(gl), { isPhone, isTouch, maxTextureSize }).gpuClass;
    }

    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
    hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');
    glGpuClass = classifyGpu(readGlRenderer(gl), { isPhone, isTouch, maxTextureSize }).gpuClass;
    installGlMetricsHooks(gl);
    initGpuTimer(gl);

    const rgba16f = probeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
    const rg16f = rgba16f && probeFormat(gl.RG16F, gl.RG, gl.HALF_FLOAT, gl.LINEAR);
    const r16f = rgba16f && probeFormat(gl.R16F, gl.RED, gl.HALF_FLOAT, gl.LINEAR);
    const rgba32fNearest = probeFormat(gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
    const rg32fNearest = gl.RG32F ? probeFormat(gl.RG32F, gl.RG, gl.FLOAT, gl.NEAREST) : false;
    const rgba16fNearest = rgba16f || probeFormat(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST);
    srgbFboCap = probeFormat(gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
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
    displayP = displayHP = displayHFastP = bakeDisplayUvP = displayCachedHP = displayEP = displaySP = flowFluidHP = flowPlaneFastP = null;
    velFbo = dyeFbo = dyeTmpFbo = pressureFbo = divFbo = curlFbo = foldSimFbo = foldDyeFbo = null;
    shutSharpFbo = shutTmpFbo = null;
    shutTmpSrgb = false;
    curShutScale = 1.0;
    activeMovingTouch = false;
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
    lastSceneTex = null;
    uvCache.fbo = null;
    uvCache.streak = 0;
    uvCache.valid = false;
    uvCache.bakedDomainSeq = -1;
    lastWrittenFbo = null;
    lastWrittenIsFloat = false;
    resetPrevRenderInfo();
    sphereFoldSimTex = null;
    sphereFoldDyeTex = null;
    sphereFoldDomainKey = null;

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
    // Warm up Apple Metal / ANGLE PSOs for FLOW_FLUID_H_FS, DISPLAY_H_FAST_FS (RGBA8), and REMAP_FS (RGBA16F)
    // with 2x2 dummy draws so Safari never blocks 60+ ms compiling a Metal PSO on the first scroll or zoom.
    try {
      if (kindHint !== 'E' && flowFluidHP && displayHFastP && ensureShutFbos(2, 2)) {
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(emptyVao);
        if (remapP) {
          // 1. Warm REMAP_FS on dyeFmtNow (2x2 viewport into dyeTmpFbo)
          gl.bindFramebuffer(gl.FRAMEBUFFER, dyeTmpFbo.fbo);
          gl.viewport(0, 0, 2, 2);
          gl.useProgram(remapP.prog);
          if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) gl.uniform1i(remapP.u.uMode, 1);
          if (remapP.u.uEuclidU !== undefined && remapP.u.uEuclidU !== null) gl.uniform4f(remapP.u.uEuclidU, 1, 0, 0, 1);
          gl.uniform1i(remapP.u.uIsVel, 0);
          gl.uniform1i(remapP.u.uRes, 2);
          gl.uniform1i(remapP.u.uSrc, dyeFbo.read.attach(0));
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        // 2. Warm FLOW_FLUID_H_FS on both shutTmpFbo (SRGB8_ALPHA8/RGBA8) and shutSharpFbo (RGBA8)
        gl.useProgram(flowFluidHP.prog);
        gl.uniform1i(flowFluidHP.u.uChart, 0);
        gl.uniform4f(flowFluidHP.u.uRect, 1, 1, 1, 0);
        gl.uniform4f(flowFluidHP.u.uUhp, 1, 1, 1, 0);
        gl.uniform2f(flowFluidHP.u.uCssSize, 2, 2);
        gl.uniform2f(flowFluidHP.u.uDstInv, 0.5, 0.5);
        if (flowFluidHP.u.uSrcScale !== undefined && flowFluidHP.u.uSrcScale !== null) gl.uniform2f(flowFluidHP.u.uSrcScale, 1, 1);
        gl.uniform1f(flowFluidHP.u.uDpr, 1);
        gl.uniform1f(flowFluidHP.u.uSrcFlipY, 0);
        gl.uniform1f(flowFluidHP.u.uSrcLinear, 0);
        gl.uniform1f(flowFluidHP.u.uDstLinear, shutTmpSrgb ? 1 : 0);
        gl.uniform1f(flowFluidHP.u.uApplyRim, 0);
        gl.uniform1i(flowFluidHP.u.uTaps, 1);
        flowTapsBuf[0] = 1; flowTapsBuf[1] = 0; flowTapsBuf[2] = 0; flowTapsBuf[3] = 0;
        gl.uniform4fv(flowFluidHP.u.uTapsMat, flowTapsBuf);
        gl.bindFramebuffer(gl.FRAMEBUFFER, shutTmpFbo.fbo);
        gl.uniform1i(flowFluidHP.u.uSrc, shutSharpFbo.attach(0));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
        gl.uniform1i(flowFluidHP.u.uSrc, shutTmpFbo.attach(0));
        gl.uniform1f(flowFluidHP.u.uSrcLinear, shutTmpSrgb ? 1 : 0);
        gl.uniform1f(flowFluidHP.u.uDstLinear, 0);
        gl.uniform1f(flowFluidHP.u.uApplyRim, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        // 3. Also warm FLOW_FLUID_H_FS on the default swapchain framebuffer (null) under a 1x1 scissor
        // so Metal compiles the swapchain PSO at startup instead of stalling 5+ ms on the first UHP/Disc swipe!
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, 2, 2);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, 1, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.SCISSOR_TEST);
        gl.bindVertexArray(null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, null);
        curVpW = 0;
        curVpH = 0;
      }
    } catch { /* ignore warmup errors on mock/minimal GL */ }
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
      const childDyeRes = (glGpuClass === 'desktop_high' && !isPhone && !isTouch) ? 1792 : undefined;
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
    lastSceneTex = null;
    remapP = splatVelP = splatDyeP = syncDyeP = clearP = seepDyeP = displayP = displayHP = displaySP = flowFluidHP = null;
    sphereFoldSimTex = null;
    sphereFoldDyeTex = null;
    sphereFoldDomainKey = null;
    uvCache.fbo = null;
    shutSharpFbo = shutTmpFbo = null;
    shutTmpSrgb = false;
    uvCache.valid = false;
    uvCache.streak = 0;
    uvCache.bakedDomainSeq = -1;
    cuspState.visValid = false;
    cuspState.warmupFrames = 0;
    lastWrittenFbo = null;
    gpuQueryActive = false;
    frameCountersActive = false;
    for (let i = 0; i < GPU_QUERY_RING_SIZE; i++) gpuQueryInFlight[i] = false;
    timerExt = null;
    lastGpuInFlight = 0;
    lastGpuQueueMs = 0;
    if (gpuFence) { gpuFence.onContextLost(); gpuFence = null; }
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

  function readCuspCadence(optsObj = null) {
    return readCuspCadenceRaw(optsObj, readKnob, isTouch, isPhone, activeMovingTouch, cuspGL ? cuspGL.count() : 0);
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

  function uploadWalls(walls) {
    const count = Math.min(MAX_FLUID_WALLS, walls ? walls.length : 0);
    wallBuf.fill(0);
    const stride0 = 0;
    const stride1 = MAX_FLUID_WALLS * 4;
    const stride2 = MAX_FLUID_WALLS * 8;
    const stride3 = MAX_FLUID_WALLS * 12;
    let minWz = Infinity;
    for (let i = 0; i < count; i++) {
      const wall = walls[i];
      const o = i * 4;
      const w = wall.w;
      const gInv = wall.gInv;
      if (w[2] < minWz) minWz = w[2];
      wallBuf[stride0 + o] = w[0];
      wallBuf[stride0 + o + 1] = w[1];
      wallBuf[stride0 + o + 2] = w[2];
      wallBuf[stride0 + o + 3] = wall.flip ? -1.0 : 1.0;

      wallBuf[stride1 + o] = gInv[0];
      wallBuf[stride1 + o + 1] = gInv[3];
      wallBuf[stride1 + o + 2] = gInv[6];
      wallBuf[stride1 + o + 3] = 0.0;

      wallBuf[stride2 + o] = gInv[1];
      wallBuf[stride2 + o + 1] = gInv[4];
      wallBuf[stride2 + o + 2] = gInv[7];
      wallBuf[stride2 + o + 3] = 0.0;

      wallBuf[stride3 + o] = gInv[2];
      wallBuf[stride3 + o + 1] = gInv[5];
      wallBuf[stride3 + o + 2] = gInv[8];
      wallBuf[stride3 + o + 3] = 0.0;
    }
    inradiusCosh = count === 0
      ? 1e9
      : Math.max(1.0, Math.sqrt(0.5 * (1.0 + Math.max(1.0, minWz))) - 1e-3);
    gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallBuf);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    return count;
  }

  function bakeFoldLuts(domain) {
    const isE = domain.kind === 'E';
    const wallCount = isE ? 0 : Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0);
    const fastBake = !!flag('fluid.fastDomainBake');
    gl.useProgram(bakeFoldP.prog);
    setDomainModeUniforms(bakeFoldP.u);
    gl.uniform1i(bakeFoldP.u.uWallCount, wallCount);
    gl.uniform1i(bakeFoldP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
    if (bakeFoldP.u.uInradiusCosh !== undefined && bakeFoldP.u.uInradiusCosh !== null) {
      gl.uniform1f(bakeFoldP.u.uInradiusCosh, fastBake ? inradiusCosh : 0.0);
    }

    gl.uniform1i(bakeFoldP.u.uRes, SIM_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 1);
    blit(foldSimFbo.fbo, SIM_RES, SIM_RES);

    gl.uniform1i(bakeFoldP.u.uRes, DYE_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 0);
    blit(foldDyeFbo.fbo, DYE_RES, DYE_RES);
  }

  function bakeFoldSimOnly(domain) {
    const isE = domain.kind === 'E';
    const wallCount = isE ? 0 : Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0);
    const fastBake = !!flag('fluid.fastDomainBake');
    gl.useProgram(bakeFoldP.prog);
    setDomainModeUniforms(bakeFoldP.u);
    gl.uniform1i(bakeFoldP.u.uWallCount, wallCount);
    gl.uniform1i(bakeFoldP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
    if (bakeFoldP.u.uInradiusCosh !== undefined && bakeFoldP.u.uInradiusCosh !== null) {
      gl.uniform1f(bakeFoldP.u.uInradiusCosh, fastBake ? inradiusCosh : 0.0);
    }
    gl.uniform1i(bakeFoldP.u.uRes, SIM_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 1);
    blit(foldSimFbo.fbo, SIM_RES, SIM_RES);
  }

  function bakeFoldDyeOnly(domain) {
    const isE = domain.kind === 'E';
    const wallCount = isE ? 0 : Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0);
    const fastBake = !!flag('fluid.fastDomainBake');
    gl.useProgram(bakeFoldP.prog);
    setDomainModeUniforms(bakeFoldP.u);
    gl.uniform1i(bakeFoldP.u.uWallCount, wallCount);
    gl.uniform1i(bakeFoldP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
    if (bakeFoldP.u.uInradiusCosh !== undefined && bakeFoldP.u.uInradiusCosh !== null) {
      gl.uniform1f(bakeFoldP.u.uInradiusCosh, fastBake ? inradiusCosh : 0.0);
    }
    gl.uniform1i(bakeFoldP.u.uRes, DYE_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 0);
    blit(foldDyeFbo.fbo, DYE_RES, DYE_RES);
  }

  function runRemap(oldDomain, newDomain, remapM) {
    ensureRemapP();
    const oldWallCount = Math.min(MAX_FLUID_WALLS, oldDomain.walls ? oldDomain.walls.length : 0);
    const oldBox = domainBox(oldDomain);
    const newBox = domainBox(newDomain);
    const M = remapM || [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const fastBake = !!flag('fluid.fastDomainBake');
    gl.useProgram(remapP.prog);
    if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) {
      gl.uniform1i(remapP.u.uMode, 0);
    }
    gl.uniform1i(remapP.u.uWallCount, oldWallCount);
    gl.uniform1i(remapP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
    if (remapP.u.uOldInradiusCosh !== undefined && remapP.u.uOldInradiusCosh !== null) {
      gl.uniform1f(remapP.u.uOldInradiusCosh, fastBake ? inradiusCosh : 0.0);
    }
    if (remapP.u.uOldFoldDye !== undefined && remapP.u.uOldFoldDye !== null) {
      gl.uniform1i(remapP.u.uOldFoldDye, foldDyeFbo.attach(1));
    }
    if (remapP.u.uUseOldFold !== undefined && remapP.u.uUseOldFold !== null) {
      gl.uniform1i(remapP.u.uUseOldFold, fastBake ? 1 : 0);
    }
    gl.uniform2f(remapP.u.uNewDomCenter, newBox.cx, newBox.cy);
    gl.uniform2f(remapP.u.uNewDomHalf, newBox.hx, newBox.hy);
    gl.uniform2f(remapP.u.uOldDomCenter, oldBox.cx, oldBox.cy);
    gl.uniform2f(remapP.u.uOldDomHalf, oldBox.hx, oldBox.hy);
    gl.uniformMatrix3fv(remapP.u.uRemapM, false, toColMajor3(M, mat3Scratch));

    gl.uniform1i(remapP.u.uSrc, velFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, SIM_RES);
    gl.uniform1i(remapP.u.uIsVel, 1);
    blit(velFbo.write.fbo, SIM_RES, SIM_RES);
    velFbo.swap();

    gl.uniform1i(remapP.u.uSrc, dyeFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, DYE_RES);
    gl.uniform1i(remapP.u.uIsVel, 0);
    blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
    dyeFbo.swap();
  }

  function runRemapSpecks(oldDomain, newDomain, remapM) {
    sparks.remapH(oldDomain, newDomain, remapM, mat3Scratch);
  }

  function runRemapE(remap) {
    if (!remap) return;
    ensureRemapP();
    if (!remapP) return;
    const { U, Uinv } = remap;
    gl.useProgram(remapP.prog);
    if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) {
      gl.uniform1i(remapP.u.uMode, 1);
    }
    if (remapP.u.uEuclidU !== undefined && remapP.u.uEuclidU !== null) {
      gl.uniform4f(remapP.u.uEuclidU, U[0], U[1], U[2], U[3]);
    }

    // Velocity is stored in world Cartesian (vx, vy), so only torus UV coordinates remap.
    gl.uniform1i(remapP.u.uSrc, velFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, SIM_RES);
    gl.uniform1i(remapP.u.uIsVel, 1);
    blit(velFbo.write.fbo, SIM_RES, SIM_RES);
    velFbo.swap();

    gl.uniform1i(remapP.u.uSrc, pressureFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, SIM_RES);
    gl.uniform1i(remapP.u.uIsVel, 1);
    blit(pressureFbo.write.fbo, SIM_RES, SIM_RES);
    pressureFbo.swap();

    gl.uniform1i(remapP.u.uSrc, dyeFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, DYE_RES);
    gl.uniform1i(remapP.u.uIsVel, 0);
    blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
    dyeFbo.swap();

    sparks.remapE(remapP, Uinv, DYE_RES, dyeTmpFbo);
  }

  function ensureSphereFoldTextures() {
    if (!gl) return;
    const makeTex = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    if (!sphereFoldSimTex) sphereFoldSimTex = makeTex();
    if (!sphereFoldDyeTex) sphereFoldDyeTex = makeTex();
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function bakeSphereFoldLuts(domain) {
    if (!gl || !domain || domain.kind !== 'S') return;
    ensureSphereFoldTextures();
    if (sphereFoldDomainKey === domain.key) return;
    sphereFoldDomainKey = domain.key;

    const group = Array.isArray(domain.group) && domain.group.length > 0
      ? domain.group
      : [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
    const G = group.length;
    const p0raw = domain.p0 || [0.17, 0.31, 0.935];
    const p0Len = Math.hypot(p0raw[0], p0raw[1], p0raw[2]) || 1;
    const p0x = p0raw[0] / p0Len, p0y = p0raw[1] / p0Len, p0z = p0raw[2] / p0Len;

    let idIdx = -1;
    let bestIdErr = 1e-4;
    const qxArr = new Float64Array(G);
    const qyArr = new Float64Array(G);
    const qzArr = new Float64Array(G);
    const detArr = new Float64Array(G);
    for (let k = 0; k < G; k++) {
      const g = group[k];
      const err = Math.abs(g[0] - 1) + Math.abs(g[4] - 1) + Math.abs(g[8] - 1) +
        Math.abs(g[1]) + Math.abs(g[2]) + Math.abs(g[3]) + Math.abs(g[5]) + Math.abs(g[6]) + Math.abs(g[7]);
      if (err < bestIdErr) { bestIdErr = err; idIdx = k; }
      const x = g[0] * p0x + g[1] * p0y + g[2] * p0z;
      const y = g[3] * p0x + g[4] * p0y + g[5] * p0z;
      const z = g[6] * p0x + g[7] * p0y + g[8] * p0z;
      const l = Math.hypot(x, y, z) || 1;
      qxArr[k] = x / l;
      qyArr[k] = y / l;
      qzArr[k] = z / l;
      detArr[k] = det3(g) >= 0 ? 1 : -1;
    }

    const NCELL = 16;
    const cells = new Array(NCELL * NCELL);
    for (let cy = 0; cy < NCELL; cy++) {
      const v0 = cy / NCELL, v1 = (cy + 1) / NCELL;
      for (let cx = 0; cx < NCELL; cx++) {
        const u0 = cx / NCELL, u1 = (cx + 1) / NCELL;
        const pc = jsOctDecode((u0 + u1) * 0.5, (v0 + v1) * 0.5);
        const c00 = jsOctDecode(u0, v0), c10 = jsOctDecode(u1, v0);
        const c01 = jsOctDecode(u0, v1), c11 = jsOctDecode(u1, v1);
        const cellRad = Math.max(
          Math.hypot(pc[0] - c00[0], pc[1] - c00[1], pc[2] - c00[2]),
          Math.hypot(pc[0] - c10[0], pc[1] - c10[1], pc[2] - c10[2]),
          Math.hypot(pc[0] - c01[0], pc[1] - c01[1], pc[2] - c01[2]),
          Math.hypot(pc[0] - c11[0], pc[1] - c11[1], pc[2] - c11[2])
        ) + 1e-3;
        let dBest = Infinity;
        for (let k = 0; k < G; k++) {
          const d = Math.hypot(pc[0] - qxArr[k], pc[1] - qyArr[k], pc[2] - qzArr[k]);
          if (d < dBest) dBest = d;
        }
        const dCut = dBest + 2 * cellRad;
        const cands = [];
        for (let k = 0; k < G; k++) {
          const d = Math.hypot(pc[0] - qxArr[k], pc[1] - qyArr[k], pc[2] - qzArr[k]);
          if (d <= dCut) cands.push(k);
        }
        cells[cy * NCELL + cx] = cands;
      }
    }

    const fillLut = (res, isVel) => {
      const out = new Float32Array(res * res * 4);
      for (let j = 0; j < res; j++) {
        const v = (j + 0.5) / res;
        const cy = Math.min(NCELL - 1, ((j * NCELL) / res) | 0);
        const rowOff = cy * NCELL;
        for (let i = 0; i < res; i++) {
          const u = (i + 0.5) / res;
          const cx = Math.min(NCELL - 1, ((i * NCELL) / res) | 0);
          const p = jsOctDecode(u, v);
          const cands = cells[rowOff + cx];
          let bestK = cands[0];
          let bestDot = -2;
          for (let c = 0; c < cands.length; c++) {
            const k = cands[c];
            const d = p[0] * qxArr[k] + p[1] * qyArr[k] + p[2] * qzArr[k];
            if (d > bestDot) {
              bestDot = d;
              bestK = k;
            }
          }
          const idx = (j * res + i) * 4;
          if (bestK === idIdx) {
            out[idx] = u;
            out[idx + 1] = v;
            out[idx + 2] = isVel ? 0.0 : 1.0;
            out[idx + 3] = 0.0;
          } else {
            const g = group[bestK];
            const qx = g[0] * p[0] + g[3] * p[1] + g[6] * p[2];
            const qy = g[1] * p[0] + g[4] * p[1] + g[7] * p[2];
            const qz = g[2] * p[0] + g[5] * p[1] + g[8] * p[2];
            const uvQ = jsOctEncode([qx, qy, qz]);
            const uQ = Math.min(1 - 1e-4, Math.max(1e-4, uvQ[0]));
            const vQ = Math.min(1 - 1e-4, Math.max(1e-4, uvQ[1]));
            if (!isVel) {
              out[idx] = uQ;
              out[idx + 1] = vQ;
              out[idx + 2] = 0.0;
              out[idx + 3] = 0.0;
            } else {
              const [e1p] = jsOctBasis(p);
              const [e1q, e2q] = jsOctBasis([qx, qy, qz]);
              const ge1x = g[0] * e1q[0] + g[1] * e1q[1] + g[2] * e1q[2];
              const ge1y = g[3] * e1q[0] + g[4] * e1q[1] + g[5] * e1q[2];
              const ge1z = g[6] * e1q[0] + g[7] * e1q[1] + g[8] * e1q[2];
              const ge2x = g[0] * e2q[0] + g[1] * e2q[1] + g[2] * e2q[2];
              const ge2y = g[3] * e2q[0] + g[4] * e2q[1] + g[5] * e2q[2];
              const ge2z = g[6] * e2q[0] + g[7] * e2q[1] + g[8] * e2q[2];
              let c = e1p[0] * ge1x + e1p[1] * ge1y + e1p[2] * ge1z;
              let s = e1p[0] * ge2x + e1p[1] * ge2y + e1p[2] * ge2z;
              const len = Math.hypot(c, s);
              if (len > 1e-6) {
                c /= len;
                s /= len;
              } else {
                c = 1.0;
                s = 0.0;
              }
              out[idx] = detArr[bestK] * uQ;
              out[idx + 1] = vQ;
              out[idx + 2] = c;
              out[idx + 3] = s;
            }
          }
        }
      }
      return out;
    };

    const simData = fillLut(SIM_RES, true);
    gl.bindTexture(gl.TEXTURE_2D, sphereFoldSimTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SIM_RES, SIM_RES, 0, gl.RGBA, gl.FLOAT, simData);

    const dyeData = fillLut(DYE_RES, false);
    gl.bindTexture(gl.TEXTURE_2D, sphereFoldDyeTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, DYE_RES, DYE_RES, 0, gl.RGBA, gl.FLOAT, dyeData);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function attachFoldSim(unit) {
    if (currentDomain && currentDomain.kind === 'S' && sphereFoldSimTex) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, sphereFoldSimTex);
      return unit;
    }
    return foldSimFbo.attach(unit);
  }

  function attachFoldDye(unit) {
    if (currentDomain && currentDomain.kind === 'S' && sphereFoldDyeTex) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, sphereFoldDyeTex);
      return unit;
    }
    return foldDyeFbo.attach(unit);
  }

  function modeOfDomain(domain) {
    if (!domain) return 0;
    return domain.kind === 'S' ? 2 : domain.kind === 'E' ? 1 : 0;
  }

  function runSyncVel() {
    const mode = modeOfDomain(currentDomain);
    gl.useProgram(syncVelP.prog);
    gl.uniform1i(syncVelP.u.uVelocity, velFbo.read.attach(0));
    gl.uniform1i(syncVelP.u.uFoldSim, attachFoldSim(1));
    setDomainModeUniforms(syncVelP.u);
    gl.uniform1i(syncVelP.u.uMode, mode);
    gl.uniform1i(syncVelP.u.uRes, SIM_RES);
    blit(velFbo.write.fbo, SIM_RES, SIM_RES);
    velFbo.swap();
  }

  function runSyncDye() {
    ensureSyncDyeP();
    const mode = modeOfDomain(currentDomain);
    gl.useProgram(syncDyeP.prog);
    gl.uniform1i(syncDyeP.u.uDye, dyeFbo.read.attach(0));
    gl.uniform1i(syncDyeP.u.uFoldDye, attachFoldDye(1));
    setDomainModeUniforms(syncDyeP.u);
    gl.uniform1i(syncDyeP.u.uMode, mode);
    gl.uniform1i(syncDyeP.u.uRes, DYE_RES);
    blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
    dyeFbo.swap();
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

  function applySplatPacket(pkt) {
    if (!pkt || !currentDomain || pkt.kind !== currentDomain.kind) return;
    ensureSplatVelP();
    ensureSplatDyeP();
    const radius = pkt.radius || currentDomain.splatRadius || 0.14;
    const color = pkt.color || [0.3, 0.85, 0.8];
    // (a jet's ink is a finer thread than the push that carries it)
    const dyeRadius = pkt.dyeRadius || radius;
    // (a packet of ink alone, as a well of the Jets print: it has no push, so the velocity is left as it is)
    const push = !pkt.inkOnly;

    if (pkt.kind === 'E') {
      const uv = pkt.uv || [0.5, 0.5];
      const v = pkt.v || [0, 0];

      if (push) {
      gl.useProgram(splatVelP.prog);
      gl.uniform1i(splatVelP.u.uTarget, velFbo.read.attach(0));
      gl.uniform1i(splatVelP.u.uFoldSim, attachFoldSim(1));
      gl.uniform1i(splatVelP.u.uRes, SIM_RES);
      setDomainModeUniforms(splatVelP.u);
      gl.uniform1f(splatVelP.u.uSplatRadius, radius);
      gl.uniform2f(splatVelP.u.uSplatUV, uv[0], uv[1]);
      gl.uniform2f(splatVelP.u.uSplatVelE, v[0], v[1]);
      blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();
      }

      gl.useProgram(splatDyeP.prog);
      gl.uniform1i(splatDyeP.u.uTarget, dyeFbo.read.attach(0));
      gl.uniform1i(splatDyeP.u.uFoldDye, attachFoldDye(1));
      gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
      setDomainModeUniforms(splatDyeP.u);
      gl.uniform1f(splatDyeP.u.uSplatRadius, dyeRadius);
      gl.uniform2f(splatDyeP.u.uSplatUV, uv[0], uv[1]);
      gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
      gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
      blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
      dyeFbo.swap();
      return;
    }

    if (pkt.kind === 'S') {
      const copies = pkt.splats || pkt.copies || [];
      const count = Math.min(MAX_SPLAT_COPIES, copies.length);
      if (count === 0) return;
      for (let i = 0; i < count; i++) {
        const cp = copies[i];
        splatQBuf[i * 3] = cp.p[0];
        splatQBuf[i * 3 + 1] = cp.p[1];
        splatQBuf[i * 3 + 2] = cp.p[2];
        splatV3Buf[i * 3] = cp.v[0];
        splatV3Buf[i * 3 + 1] = cp.v[1];
        splatV3Buf[i * 3 + 2] = cp.v[2];
      }

      if (push) {
      gl.useProgram(splatVelP.prog);
      gl.uniform1i(splatVelP.u.uTarget, velFbo.read.attach(0));
      gl.uniform1i(splatVelP.u.uFoldSim, attachFoldSim(1));
      gl.uniform1i(splatVelP.u.uRes, SIM_RES);
      setDomainModeUniforms(splatVelP.u);
      gl.uniform3fv(splatVelP.u.uSplatQ, splatQBuf);
      gl.uniform3fv(splatVelP.u.uSplatV3, splatV3Buf);
      gl.uniform1i(splatVelP.u.uSplatCount, count);
      gl.uniform1f(splatVelP.u.uSplatRadius, radius);
      blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();
      }

      gl.useProgram(splatDyeP.prog);
      gl.uniform1i(splatDyeP.u.uTarget, dyeFbo.read.attach(0));
      gl.uniform1i(splatDyeP.u.uFoldDye, attachFoldDye(1));
      gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
      setDomainModeUniforms(splatDyeP.u);
      gl.uniform3fv(splatDyeP.u.uSplatQ, splatQBuf);
      gl.uniform1i(splatDyeP.u.uSplatCount, count);
      gl.uniform1f(splatDyeP.u.uSplatRadius, dyeRadius);
      gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
      gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
      blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
      dyeFbo.swap();
      return;
    }

    const copies = pkt.copies || [];
    const count = Math.min(MAX_SPLAT_COPIES, copies.length);
    if (count === 0) return;
    for (let i = 0; i < count; i++) {
      const cp = copies[i];
      splatQBuf[i * 3] = cp.q[0];
      splatQBuf[i * 3 + 1] = cp.q[1];
      splatQBuf[i * 3 + 2] = cp.q[2];
      splatVBuf[i * 2] = cp.v[0];
      splatVBuf[i * 2 + 1] = cp.v[1];
    }

    if (push) {
      gl.useProgram(splatVelP.prog);
      gl.uniform1i(splatVelP.u.uTarget, velFbo.read.attach(0));
      gl.uniform1i(splatVelP.u.uRes, SIM_RES);
      setDomainModeUniforms(splatVelP.u);
      gl.uniform3fv(splatVelP.u.uSplatQ, splatQBuf);
      gl.uniform2fv(splatVelP.u.uSplatV, splatVBuf);
      gl.uniform1i(splatVelP.u.uSplatCount, count);
      gl.uniform1f(splatVelP.u.uSplatRadius, radius);
      blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();
    }

    gl.useProgram(splatDyeP.prog);
    gl.uniform1i(splatDyeP.u.uTarget, dyeFbo.read.attach(0));
    gl.uniform1i(splatDyeP.u.uRes, DYE_RES);
    setDomainModeUniforms(splatDyeP.u);
    gl.uniform3fv(splatDyeP.u.uSplatQ, splatQBuf);
    gl.uniform1i(splatDyeP.u.uSplatCount, count);
    gl.uniform1f(splatDyeP.u.uSplatRadius, dyeRadius);
    gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
      gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
    blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
    dyeFbo.swap();
  }

  function applySplatBatch(queue, fuseSync) {
    if (!currentDomain || !queue || queue.length === 0) return false;
    const kind = currentDomain.kind;
    const mode = modeOfDomain(currentDomain);
    const OFF_Q = 0;
    const OFF_V = MAX_BATCH_COPIES * 4;
    const OFF_COL = MAX_BATCH_COPIES * 8;
    const OFF_RNG = OFF_COL + MAX_BATCH_JETS * 4;

    const flushChunk = (jetCount, copyCount, hasPush) => {
      if (jetCount <= 0) return;
      gl.bindBuffer(gl.UNIFORM_BUFFER, splatUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, splatUboBuf);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, splatUbo);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);

      if (hasPush) {
        gl.useProgram(batchSplatVelP.prog);
        gl.uniform1i(batchSplatVelP.u.uTarget, velFbo.read.attach(0));
        gl.uniform1i(batchSplatVelP.u.uFoldSim, attachFoldSim(1));
        gl.uniform1i(batchSplatVelP.u.uRes, SIM_RES);
        gl.uniform1i(batchSplatVelP.u.uBatchCount, copyCount);
        gl.uniform1i(batchSplatVelP.u.uJetCount, jetCount);
        gl.uniform1i(batchSplatVelP.u.uFuseSync, fuseSync ? 1 : 0);
        setDomainModeUniforms(batchSplatVelP.u);
        blit(velFbo.write.fbo, SIM_RES, SIM_RES);
        velFbo.swap();
      }

      gl.useProgram(batchSplatDyeP.prog);
      gl.uniform1i(batchSplatDyeP.u.uTarget, dyeFbo.read.attach(0));
      gl.uniform1i(batchSplatDyeP.u.uFoldDye, attachFoldDye(1));
      gl.uniform1i(batchSplatDyeP.u.uRes, DYE_RES);
      gl.uniform1i(batchSplatDyeP.u.uJetCount, jetCount);
      gl.uniform1i(batchSplatDyeP.u.uFuseSync, fuseSync ? 1 : 0);
      setDomainModeUniforms(batchSplatDyeP.u);
      blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
      dyeFbo.swap();
    };

    let didAny = false;
    let jetCount = 0;
    let copyCount = 0;
    let hasPush = false;

    if (kind === 'E') {
      const syms = Array.isArray(currentDomain.syms) && currentDomain.syms.length > 0 ? currentDomain.syms : DEFAULT_E_SYMS;
      const symCount = Math.min(12, syms.length);
      const isFrieze = !!currentDomain.frieze;
      for (let qIdx = 0; qIdx < queue.length; qIdx++) {
        const pkt = queue[qIdx];
        if (!pkt || pkt.kind !== 'E') continue;
        if (jetCount >= MAX_BATCH_JETS || copyCount + symCount > MAX_BATCH_COPIES) {
          flushChunk(jetCount, copyCount, hasPush);
          didAny = true;
          jetCount = 0;
          copyCount = 0;
          hasPush = false;
        }
        const push = !pkt.inkOnly;
        if (push) hasPush = true;
        const radius = pkt.radius || currentDomain.splatRadius || 0.14;
        const dyeRadius = pkt.dyeRadius || radius;
        const colorRaw = pkt.color || [0.3, 0.85, 0.8];
        const color = colorRaw;
        const uv = pkt.uv || [0.5, 0.5];
        const v = pkt.v || [0, 0];
        const startIdx = copyCount;
        for (let k = 0; k < symCount; k++) {
          const s = syms[k];
          let uvx = s.M[0] * uv[0] + s.M[1] * uv[1] + s.t[0];
          let uvy = s.M[2] * uv[0] + s.M[3] * uv[1] + s.t[1];
          uvx -= Math.floor(uvx);
          if (!isFrieze) uvy -= Math.floor(uvy);
          const vx = push ? (s.A[0] * v[0] + s.A[1] * v[1]) : 0;
          const vy = push ? (s.A[2] * v[0] + s.A[3] * v[1]) : 0;
          const o4 = copyCount * 4;
          splatUboBuf[OFF_Q + o4] = uvx;
          splatUboBuf[OFF_Q + o4 + 1] = uvy;
          splatUboBuf[OFF_Q + o4 + 2] = radius;
          splatUboBuf[OFF_Q + o4 + 3] = dyeRadius;
          splatUboBuf[OFF_V + o4] = vx;
          splatUboBuf[OFF_V + o4 + 1] = vy;
          splatUboBuf[OFF_V + o4 + 2] = 0;
          splatUboBuf[OFF_V + o4 + 3] = 0;
          copyCount++;
        }
        const j4 = jetCount * 4;
        splatUboBuf[OFF_COL + j4] = color[0];
        splatUboBuf[OFF_COL + j4 + 1] = color[1];
        splatUboBuf[OFF_COL + j4 + 2] = color[2];
        splatUboBuf[OFF_COL + j4 + 3] = push ? 0 : 1;
        splatUboBuf[OFF_RNG + j4] = startIdx;
        splatUboBuf[OFF_RNG + j4 + 1] = copyCount;
        splatUboBuf[OFF_RNG + j4 + 2] = radius;
        splatUboBuf[OFF_RNG + j4 + 3] = dyeRadius;
        jetCount++;
      }
      if (jetCount > 0) {
        flushChunk(jetCount, copyCount, hasPush);
        didAny = true;
      }
      return didAny && mode === 1;
    }

    const cuspsForCull = (kind === 'H' && cuspGL && cuspGL.count() > 0 && Array.isArray(currentDomain.cusps))
      ? currentDomain.cusps
      : null;

    for (let qIdx = 0; qIdx < queue.length; qIdx++) {
      const pkt = queue[qIdx];
      if (!pkt || pkt.kind !== kind) continue;
      const copies = kind === 'S' ? (pkt.splats || pkt.copies || []) : (pkt.copies || []);
      const count = Math.min(MAX_SPLAT_COPIES, copies.length);
      if (count === 0) continue;
      const push = !pkt.inkOnly;
      const radius = pkt.radius || currentDomain.splatRadius || 0.14;
      const dyeRadius = pkt.dyeRadius || radius;
      // Deep cusp wells strictly inside the pure-cusp region (s - dyeRadius > 1.0 > CUSP_S_BLEND_HI=0.95)
      // are never visible on or coupled from the main disc grid; cuspGL renders them at full cusp resolution.
      if (cuspsForCull && isPureCuspWell(pkt, cuspsForCull, count, dyeRadius)) continue;
      if (jetCount >= MAX_BATCH_JETS || copyCount + count > MAX_BATCH_COPIES) {
        flushChunk(jetCount, copyCount, hasPush);
        didAny = true;
        jetCount = 0;
        copyCount = 0;
        hasPush = false;
      }
      if (push) hasPush = true;
      const colorRaw = pkt.color || [0.3, 0.85, 0.8];
      const color = colorRaw;
      const startIdx = copyCount;
      for (let i = 0; i < count; i++) {
        const cp = copies[i];
        const o4 = copyCount * 4;
        if (kind === 'S') {
          splatUboBuf[OFF_Q + o4] = cp.p[0];
          splatUboBuf[OFF_Q + o4 + 1] = cp.p[1];
          splatUboBuf[OFF_Q + o4 + 2] = cp.p[2];
          splatUboBuf[OFF_Q + o4 + 3] = radius;
          splatUboBuf[OFF_V + o4] = push ? cp.v[0] : 0;
          splatUboBuf[OFF_V + o4 + 1] = push ? cp.v[1] : 0;
          splatUboBuf[OFF_V + o4 + 2] = push ? cp.v[2] : 0;
          splatUboBuf[OFF_V + o4 + 3] = dyeRadius;
        } else {
          splatUboBuf[OFF_Q + o4] = cp.q[0];
          splatUboBuf[OFF_Q + o4 + 1] = cp.q[1];
          splatUboBuf[OFF_Q + o4 + 2] = cp.q[2];
          splatUboBuf[OFF_Q + o4 + 3] = radius;
          splatUboBuf[OFF_V + o4] = push ? cp.v[0] : 0;
          splatUboBuf[OFF_V + o4 + 1] = push ? cp.v[1] : 0;
          splatUboBuf[OFF_V + o4 + 2] = dyeRadius;
          splatUboBuf[OFF_V + o4 + 3] = 0;
        }
        copyCount++;
      }
      const j4 = jetCount * 4;
      splatUboBuf[OFF_COL + j4] = color[0];
      splatUboBuf[OFF_COL + j4 + 1] = color[1];
      splatUboBuf[OFF_COL + j4 + 2] = color[2];
      splatUboBuf[OFF_COL + j4 + 3] = push ? 0 : 1;
      splatUboBuf[OFF_RNG + j4] = startIdx;
      splatUboBuf[OFF_RNG + j4 + 1] = copyCount;
      splatUboBuf[OFF_RNG + j4 + 2] = radius;
      splatUboBuf[OFF_RNG + j4 + 3] = dyeRadius;
      jetCount++;
    }
    if (jetCount > 0) {
      flushChunk(jetCount, copyCount, hasPush);
      didAny = true;
    }
    return didAny;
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
    shut: false, nTaps: 0, shutOpen: 0, turnVal: 0, mAlphaR: 0, shutFilter: 0,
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
  const renderCtx = {
    isPhone,
    isTouch,
    MAX_FOLD_STEPS,
    SPHERE_SIM_FACE_RES,
    SPHERE_DYE_FACE_RES,
    prevRenderInfo,
    pendingTransitions,
    uvCache,
    cuspState,
    mat3Scratch,
    flowTapsBuf,
    get gl() { return gl; },
    get emptyVao() { return emptyVao; },
    get perfHooks() { return perfHooks; },
    get hasParallelCompile() { return hasParallelCompile; },
    get currentDomain() { return currentDomain; },
    get domainSeq() { return domainSeq; },
    get renderCount() { return renderCount; },
    get rendersSinceDomain() { return rendersSinceDomain; },
    get activeMovingTouch() { return activeMovingTouch; },
    get curShutScale() { return curShutScale; },
    get lastStepDt() { return lastStepDt; },
    get simTime() { return simTime; },
    get SIM_RES() { return SIM_RES; },
    get DYE_RES() { return DYE_RES; },
    get multiscale() { return multiscale; },
    get paintShine() { return paintShinePts; },
    get domCx() { return domCx; },
    get domCy() { return domCy; },
    get domHx() { return domHx; },
    get domHy() { return domHy; },
    get inradiusCosh() { return inradiusCosh; },
    get velFbo() { return velFbo; },
    get dyeFbo() { return dyeFbo; },
    get shutSharpFbo() { return shutSharpFbo; },
    get shutTmpFbo() { return shutTmpFbo; },
    get shutTmpSrgb() { return shutTmpSrgb; },
    get displayUvFmt() { return displayUvFmt; },
    get displayUvCuspFmt() { return displayUvCuspFmt; },
    get sphereGL() { return sphereGL; },
    get cuspGL() { return cuspGL; },
    get zoomGL() { return zoomGL; },
    get hypZoomGL() { return hypZoomGL; },
    get sphereZoomGL() { return sphereZoomGL; },
    get displayP() { return displayP; },
    get displayHFastP() { return displayHFastP || finalizeCoreKey('displayHFastP'); },
    get bakeDisplayUvP() { return bakeDisplayUvP || finalizeCoreKey('bakeDisplayUvP'); },
    get displayCachedHP() { return displayCachedHP || finalizeCoreKey('displayCachedHP'); },
    get displayEP() { return displayEP || finalizeCoreKey('displayEP'); },
    get displaySP() { return displaySP; },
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
    readKnob,
    shownDye,
    setDomainModeUniforms,
    createFbo,
    ensureSphereGL,
    ensureSphereZoomGL,
    ensureZoomGL,
    ensureHypZoomGL,
    ensureBloomPass,
    ensureDisplayP,
    ensureDisplayHP,
    ensureDisplaySP,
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
      if (!canPreserveH && !canPreserveE && !canPreserveS) resetPrevRenderInfo();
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
          runRemap(oldDomain, domain, remapM);
        }
        currentDomain = domain;
        syncDomainCache(domain);
        setSimWrap(gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE);
        uploadWalls(domain.walls);
        bakeFoldLuts(domain);
        if (canPreserveH) {
          runSyncVel();
          runSyncDye();
          runRemapSpecks(oldDomain, domain, remapM);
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
        bakeFoldLuts(domain);
        if (canPreserveE) {
          const remapE = (!domain.frieze && !oldDomain.frieze)
            ? unimodularLatticeRemap(oldDomain, domain)
            : null;
          if (remapE) runRemapE(remapE);
          runSyncVel();
          runSyncDye();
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
      const out = { velFade, dyeFade, curl: curlStrength, viscosity, seep: seepRate, seepCap, seepReach, multiscale };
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

    step(dtSec = 1 / 60, stepOpts = null) {
      if (!ready || lost || !active || !currentDomain) return false;
      beginGpuFrameCounters();
      updateMovingTouchState(stepOpts);
      updateDrs(stepOpts);
      const dt = Math.max(1 / 240, Math.min(1 / 20, Number.isFinite(dtSec) ? dtSec : 1 / 60));
      const isPlaying = !!(stepOpts && stepOpts.playing);
      const isPainting = !!(stepOpts && stepOpts.painting);
      const playOrPaint = isPlaying || isPainting;
      const surrogateOn = flag('fluid.motionSurrogate') !== false;
      const mAlpha = surrogateOn && !playOrPaint && stepOpts && Number.isFinite(stepOpts.motionAlpha)
        ? Math.max(0, Math.min(1, stepOpts.motionAlpha))
        : 0;
      const tierNow = stepOpts && Number.isFinite(stepOpts.tier) ? Math.max(0, Math.round(stepOpts.tier)) : 0;
      const forceStep = !!(stepOpts && stepOpts.forceStep);
      lastStepDt = dt;
      simTime += dt;

      if (currentDomain.kind === 'S') {
        const sg = ensureSphereGL();
        if (!sg) {
          snapshotGpuMetrics(false);
          return false;
        }
        const gpuClassS = (stepOpts && stepOpts.gpuClass) || glGpuClass;
        const isZoomingS = !!(stepOpts && stepOpts.zooming);
        const swipeFastS = !isZoomingS && !playOrPaint && !!(stepOpts && stepOpts.swipeFast);
        const isTouchOrPhoneS = !playOrPaint && (isPhone || !!(stepOpts && stepOpts.movingTouch));
        const disableTier0S = gpuClassS === 'desktop_high' && tierNow === 0 && !isTouchOrPhoneS;
        const holdSphereChild = !playOrPaint && flag('fluid.swipeSurrogate') !== false && surrogateOn && !isZoomingS && !disableTier0S
          && (mAlpha > 0.35 || (swipeFastS && mAlpha > 0.20));
        let kItersS = stepOpts && Number.isFinite(stepOpts.pressureIters) ? stepOpts.pressureIters : undefined;
        if (kItersS === undefined) {
          const rawK = readKnob('fluid.pressureIters');
          if (Number.isFinite(rawK)) {
            const kd = knobDefs()['fluid.pressureIters'];
            // On phone, fluid.pressureIters defaults to H/E baseIters (10); keep Sphere's native 12 at Tier 0 unless overridden.
            const unchangedPhoneDef = isPhone && kd && !kd.isForced && rawK === kd.def && rawK === PRESSURE_ITERS;
            if (!unchangedPhoneDef) kItersS = (sg.simFaceRes >= 160 && (!kd || !kd.isForced)) ? Math.min(rawK, 10) : rawK;
          }
        }
        const kdAdvS = knobDefs()['fluid.dyeAdvect'];
        const advUnforcedS = !(stepOpts && stepOpts.dyeAdvect) && (!kdAdvS || !kdAdvS.isForced);
        const kAdvS = stepOpts && stepOpts.dyeAdvect
          ? stepOpts.dyeAdvect
          : ((advUnforcedS && (sg.dyeFaceRes || 512) >= 768) ? 'semilag' : readKnob('fluid.dyeAdvect'));
        const useFuseS = !!flag('fluid.fusePasses');
        const hadSplats = splatQueue.length > 0;
        const childCoveredS = !!(sphereZoomGL && sphereZoomGL.isActive() && sphereZoomGL.blendWeight() > 0.25 && !isPainting);
        const sphereChildDeep = !!(childCoveredS && sphereZoomGL.blendWeight() > 0.70);
        const runParentSphereStep = !childCoveredS || (sphereChildDeep ? (stepCount & 3) === 0 : (stepCount & 1) === 0) || forceStep;
        const parentSphereIters = sphereChildDeep
          ? Math.min(Number.isFinite(kItersS) ? kItersS : 10, 4)
          : (childCoveredS ? Math.min(Number.isFinite(kItersS) ? kItersS : 10, 6) : kItersS);
        const parentSphereDt = sphereChildDeep
          ? Math.min(1 / 20, dt * 4)
          : (childCoveredS ? Math.min(1 / 20, dt * 2) : dt);
        let ok = true;
        if (runParentSphereStep) {
          const parentSplats = pendingParentSphereSplats.length
            ? (hadSplats ? pendingParentSphereSplats.concat(splatQueue) : pendingParentSphereSplats.slice())
            : (hadSplats ? splatQueue : null);
          if (perfHooks) {
            perfHooks.startSpan(spanAdvect);
            if (parentSplats && parentSplats.length) perfHooks.addCount('fluidSplats', parentSplats.length);
          }
          try {
            ok = sg.step({
              dt: parentSphereDt,
              splats: parentSplats,
              velFade,
              dyeFade,
              curlStrength,
              viscosity,
              seepRate,
              seepCap,
              seepReach,
              pressureIters: parentSphereIters,
              dyeAdvect: kAdvS,
              useFuse: useFuseS,
              motionAlpha: mAlpha,
              tier: tierNow,
              gpuClass: gpuClassS,
              swipeFast: swipeFastS,
              zooming: isZoomingS,
              playing: isPlaying,
              painting: isPainting,
              forceStep,
            });
            pendingParentSphereSplats.length = 0;
            curVpW = 0;
            curVpH = 0;
            lastWrittenFbo = typeof sg.lastWrittenFbo === 'function' ? sg.lastWrittenFbo() : null;
            lastWrittenIsFloat = !!sg.isFloat;
          } finally {
            if (perfHooks) perfHooks.endSpan(spanAdvect, finishFluidGl);
          }
        } else if (hadSplats) {
          for (let i = 0; i < splatQueue.length; i++) {
            pendingParentSphereSplats.push(splatQueue[i]);
          }
          if (pendingParentSphereSplats.length > 32) {
            pendingParentSphereSplats.splice(0, pendingParentSphereSplats.length - 32);
          }
        }
        if (hadSplats) {
          if (sphereZoomGL && sphereZoomGL.isActive()) {
            sphereZoomGL.applySplatBatch(splatQueue);
          }
          splatQueue.length = 0;
          wake(18);
        }
        if (sphereZoomGL && sphereZoomGL.isActive()) {
          const sParentTex = typeof sg.dyeTex === 'function' ? sg.dyeTex() : null;
          const sParentVelTex = typeof sg.velTex === 'function' ? sg.velTex() : null;
          if (lastViewS) {
            sphereZoomGL.syncWindow(currentDomain, {
              B: lastViewS.B,
              wantHalfR: lastViewS.wantHalfR,
              zoom: lastViewS.zoom,
              parentPpt: lastViewS.parentPpt,
              parentVelTex: sParentVelTex,
              parentDyeTex: sParentTex,
              simTime,
              dt,
              forceFadeOut: !!lastViewS.forceFadeOut,
            });
            const tr = typeof sphereZoomGL.didTransition === 'function' ? sphereZoomGL.didTransition() : null;
            if (tr) pendingTransitions.push(tr);
          }
          const sphereMustStep = typeof sphereZoomGL.needsStep === 'function' && sphereZoomGL.needsStep();
          const staggerSkipChild = sphereChildDeep && runParentSphereStep && !forceStep && !playOrPaint && !sphereMustStep;
          if (staggerSkipChild) {
            skippedSphereChildDt = Math.min(1 / 20, skippedSphereChildDt + dt);
          } else if (sphereZoomGL.isActive() && (!holdSphereChild || sphereMustStep || playOrPaint)) {
            const childItersS = Math.min(
              Number.isFinite(kItersS) ? kItersS : 10,
              tierNow >= 2 ? 6 : (gpuClassS === 'desktop_igpu' || gpuClassS === 'mobile_mid' || gpuClassS === 'mobile_low' || tierNow >= 1 ? 6 : 8),
            );
            const childAdvectS = (holdSphereChild || isTouch || tierNow >= 1 || sphereZoomGL.dyeRes >= 1024) ? 'semilag' : kAdvS;
            const childStepDt = skippedSphereChildDt > 0 ? Math.min(1 / 20, dt + skippedSphereChildDt) : dt;
            skippedSphereChildDt = 0;
            sphereZoomGL.step({
              dt: childStepDt,
              simTime,
              velFade,
              dyeFade,
              curlStrength,
              viscosity,
              parentDyeTex: sParentTex,
              parentVelTex: sParentVelTex,
              parentSimRes: sg.simFaceRes,
              dyeAdvect: childAdvectS,
              pressureIters: childItersS,
            });
            curVpW = 0;
            curVpH = 0;
          }
        }
        energy *= Math.pow(0.995, dt * 60.0);
        if (energy < 0.01) energy = 0;
        stepCount++;
        snapshotGpuMetrics(false);
        return ok;
      }

      if (currentDomain.kind !== 'S' && !ensure2DResources()) {
        snapshotGpuMetrics(false);
        return false;
      }
      setPassState();

      const gpuClassNow = (stepOpts && stepOpts.gpuClass) || glGpuClass;
      const isTouchOrPhone = !playOrPaint && (isPhone || !!(stepOpts && stepOpts.movingTouch));
      const isZooming = !!(stepOpts && stepOpts.zooming);
      const disableTier0Surrogate = gpuClassNow === 'desktop_high' && tierNow === 0 && !isTouchOrPhone;
      const swipeFast = !isZooming && !playOrPaint && !!(stepOpts && stepOpts.swipeFast);
      const hasPx60 = !!(stepOpts && Number.isFinite(stepOpts.px60));
      const px60 = hasPx60 ? stepOpts.px60 : 0;
      const movingTouchNow = !!(stepOpts && stepOpts.movingTouch);
      if (!(movingTouchNow || swipeFast)) {
        fastTouchDragActive = false;
      } else if (!hasPx60 || px60 >= 5.5) {
        fastTouchDragActive = true;
      } else if (px60 <= 3.8) {
        fastTouchDragActive = false;
      }
      const fastTouchDrag = !hasPx60 || fastTouchDragActive;
      const swipeSurrogateOn = flag('fluid.swipeSurrogate') !== false && surrogateOn && !isZooming && !playOrPaint;
      const swipeSurrogateActive = swipeSurrogateOn && (
        (!disableTier0Surrogate && fastTouchDrag && (mAlpha > 0.42 || (swipeFast && mAlpha > 0.18)))
        || (disableTier0Surrogate && swipeFast && px60 >= 12 && mAlpha > 0.55)
      );
      lastSwipeSurrogateActive = swipeSurrogateActive;
      if (swipeSurrogateActive) swipeSurrogateFrames++;
      if (swipeSurrogateActive && !forceStep && (surrogate2DTick++ & 1) === 1) {
        surrogate2DAccumDt = Math.min(1 / 20, surrogate2DAccumDt + dt);
        if (splatQueue.length > 48) splatQueue.splice(0, splatQueue.length - 48);
        const modeEarly = modeOfDomain(currentDomain);
        if (modeEarly === 0 && hypZoomGL && hypZoomGL.isActive() && typeof hypZoomGL.needsStep === 'function' && hypZoomGL.needsStep()) {
          hypZoomGL.step({
            dt: Math.min(1 / 20, dt + surrogate2DAccumDt),
            simTime,
            velFade,
            dyeFade,
            curlStrength,
            viscosity,
            parentVelTex: velFbo.read,
            parentDyeTex: dyeFbo.read,
            parentDyeRes: DYE_RES,
            dyeAdvect: 'semilag',
            pressureIters: (gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low') && tierNow >= 1 ? (tierNow >= 2 ? 6 : 8) : undefined,
          });
          curVpW = 0;
          curVpH = 0;
        } else if (modeEarly === 1 && zoomGL && zoomGL.isActive() && typeof zoomGL.needsStep === 'function' && zoomGL.needsStep()) {
          zoomGL.step({
            dt: Math.min(1 / 20, dt + surrogate2DAccumDt),
            simTime,
            velFade,
            dyeFade,
            curlStrength,
            viscosity,
            parentVelTex: velFbo.read,
            parentDyeTex: dyeFbo.read,
            parentDyeRes: DYE_RES,
            dyeAdvect: 'semilag',
            pressureIters: (gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low') && tierNow >= 1 ? (tierNow >= 2 ? 6 : 8) : undefined,
          });
          curVpW = 0;
          curVpH = 0;
        }
        energy *= Math.pow(0.995, dt * 60.0);
        if (energy < 0.01) energy = 0;
        stepCount++;
        snapshotGpuMetrics(false);
        return modeEarly >= 0;
      }
      const effDt2D = surrogate2DAccumDt > 0 ? Math.min(1 / 20, dt + surrogate2DAccumDt) : dt;
      surrogate2DAccumDt = 0;

      const kIters = stepOpts && Number.isFinite(stepOpts.pressureIters)
        ? stepOpts.pressureIters
        : readKnob('fluid.pressureIters');
      let pressureIters = Number.isFinite(kIters) && kIters >= 1 ? Math.round(kIters) : PRESSURE_ITERS;
      const highMotion = !playOrPaint && surrogateOn && !disableTier0Surrogate && mAlpha > 0.35;
      const holdChildPde = !playOrPaint && swipeSurrogateActive && mAlpha > 0.35;
      if (highMotion && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
        pressureIters = Math.min(pressureIters, 5);
      }
      if ((gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low')
        && tierNow >= 1 && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
        pressureIters = Math.min(pressureIters, tierNow >= 2 ? 4 : 6);
      }
      const kdIters2D = knobDefs()['fluid.pressureIters'];
      const kdAdv2D = knobDefs()['fluid.dyeAdvect'];
      const unforcedIters2D = !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && (!kdIters2D || !kdIters2D.isForced);
      const unforcedAdv2D = !(stepOpts && stepOpts.dyeAdvect) && (!kdAdv2D || !kdAdv2D.isForced);
      const cuspCount = cuspGL ? cuspGL.count() : 0;
      const wallCount2D = currentDomain && currentDomain.walls ? currentDomain.walls.length : 0;
      const activeZoomChild = (hypZoomGL && hypZoomGL.isActive()) || (zoomGL && zoomGL.isActive());
      if (unforcedIters2D && gpuClassNow === 'tablet_high' && (cuspCount >= 1 || wallCount2D >= 10 || DYE_RES >= 1024 || SIM_RES >= 224)) {
        pressureIters = Math.min(pressureIters, 10);
      }
      if (unforcedIters2D && gpuClassNow === 'desktop_high' && cuspCount >= 2 && (SIM_RES >= 224 || DYE_RES >= 1024)) {
        pressureIters = Math.min(pressureIters, 10);
      }
      if (unforcedIters2D && isPhone && DYE_RES >= 384 && !!lastShut) {
        pressureIters = Math.min(pressureIters, 8);
      }
      if (activeZoomChild && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
        pressureIters = Math.min(pressureIters, (isTouch && cuspCount >= 1) ? 4 : ((isTouch || cuspCount >= 1 || SIM_RES >= 224) ? 6 : 8));
      }
      const childIters2D = Math.min(
        Number.isFinite(kIters) ? kIters : 10,
        tierNow >= 2 ? 6 : ((gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low' || tierNow >= 1) ? 6 : 8),
      );
      if (isPhone && currentDomain.kind === 'E' && currentDomain.rosette && SIM_RES > BASE_SIM_RES
        && !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && readKnob('fluid.stepRate') !== 2 && !highMotion) {
        pressureIters = Math.max(pressureIters, 16);
      }
      const activeMotion1024 = DYE_RES >= 1024 && (!!lastShut || mAlpha > 0.05 || highMotion);
      if (activeMotion1024 && unforcedIters2D) {
        pressureIters = Math.min(pressureIters, 10);
      }
      const parentSemilagWithChild = !!(((hypZoomGL && hypZoomGL.isActive()) || (zoomGL && zoomGL.isActive())) && DYE_RES >= 512 && !(stepOpts && stepOpts.dyeAdvect));
      const parentSemilagActive1024 = activeMotion1024 && unforcedAdv2D;
      const parentSemilagPhoneShut = !!(isPhone && DYE_RES >= 384 && !!lastShut && unforcedAdv2D);
      const kAdv = stepOpts && stepOpts.dyeAdvect
        ? stepOpts.dyeAdvect
        : ((highMotion || parentSemilagWithChild || parentSemilagActive1024 || parentSemilagPhoneShut) ? 'semilag' : readKnob('fluid.dyeAdvect'));
      const dyeAdvect = kAdv === 'semilag' ? 'semilag' : 'maccormack';
      const childBaseAdvect = stepOpts && stepOpts.dyeAdvect
        ? stepOpts.dyeAdvect
        : (highMotion ? 'semilag' : readKnob('fluid.dyeAdvect'));
      const childDyeAdvect = childBaseAdvect === 'semilag' ? 'semilag' : 'maccormack';
      const cuspCadence = readCuspCadence(stepOpts);
      lastCuspCadence = cuspCadence;
      const useBatchSplat = !!flag('fluid.batchSplat');
      const useFuse = !!flag('fluid.fusePasses');
      const mode = modeOfDomain(currentDomain);
      const hasCuspsOnDomain = mode === 0 && cuspCount > 0;
      const cuspBypassed = !hasCuspsOnDomain || cuspCadence === 'off' || (cuspCadence === 'zoom' && !anyCuspZoomedState(cuspState, cuspCount));
      const hasActiveCusps = hasCuspsOnDomain && !cuspBypassed;
      const sliderActive = !!(stepOpts && stepOpts.sliderActive);
      const cuspPacing = hasActiveCusps
        ? buildCuspPacingState(cuspState, dt, cuspCount, cuspCadence, highMotion, holdChildPde && isPhone, !!lastViewH, sliderActive, isTouch)
        : null;
      if (hasActiveCusps) {
        cuspState.tick++;
        cuspState.warmupFrames++;
      }

      if (splatQueue.length > 0) {
        if (tierNow >= 2) {
          sparks.kill();
        } else if (sparks.isOk()) {
          for (let i = 0; i < splatQueue.length; i++) {
            if (splatQueue[i].sparks > 0) sparks.spawn(splatQueue[i]);
          }
        }
        if (perfHooks) {
          perfHooks.startSpan(spanSplat);
          perfHooks.addCount('fluidSplats', splatQueue.length);
        }
        try {
          if (useBatchSplat) {
            applySplatBatch(splatQueue, useFuse);
            if (!useFuse) {
              runSyncVel();
              runSyncDye();
            }
          } else {
            for (let i = 0; i < splatQueue.length; i++) {
              applySplatPacket(splatQueue[i]);
            }
            runSyncVel();
            runSyncDye();
          }
          if (hasActiveCusps) {
            if (useBatchSplat && typeof cuspGL.applySplatBatch === 'function') {
              cuspGL.applySplatBatch(splatQueue, { useFuse, pacing: cuspPacing });
            } else {
              for (let i = 0; i < splatQueue.length; i++) {
                cuspGL.applySplatPacket(splatQueue[i], { useFuse });
              }
            }
            setPassState();
            curVpW = 0;
            curVpH = 0;
            if (typeof cuspGL.lastWrittenFbo === 'function') {
              lastWrittenFbo = cuspGL.lastWrittenFbo() || lastWrittenFbo;
              lastWrittenIsFloat = simIsFloat;
            }
          }
          if (mode === 0 && hypZoomGL && hypZoomGL.isActive()) {
            // (the window stands in for the disc's grid: it leaves out the wells far up a cusp that the grid leaves out)
            hypZoomGL.applySplatBatch(splatQueue, {
              cusps: cuspGL && cuspGL.count() > 0 && Array.isArray(currentDomain.cusps) ? currentDomain.cusps : null,
            });
          }
          if (mode === 1 && zoomGL && zoomGL.isActive()) {
            zoomGL.applySplatBatch(splatQueue);
          }
          splatQueue.length = 0;
          wake(18);
        } finally {
          if (perfHooks) perfHooks.endSpan(spanSplat, finishFluidGl);
        }
      }

      const vt2D = resolveViscosityTuning({ velFade, curl: curlStrength, viscosity, simRes: SIM_RES });
      if (perfHooks) perfHooks.startSpan(spanPressure);
      try {
        gl.useProgram(curlP.prog);
        gl.uniform1i(curlP.u.uVelocity, velFbo.read.attach(0));
        gl.uniform1i(curlP.u.uRes, SIM_RES);
        setDomainModeUniforms(curlP.u);
        blit(curlFbo.fbo, SIM_RES, SIM_RES);

        gl.useProgram(vorticityP.prog);
        gl.uniform1i(vorticityP.u.uVelocity, velFbo.read.attach(0));
        gl.uniform1i(vorticityP.u.uCurl, curlFbo.attach(1));
        if (vorticityP.u.uFoldSim !== undefined && vorticityP.u.uFoldSim !== null) {
          gl.uniform1i(vorticityP.u.uFoldSim, attachFoldSim(2));
        }
        if (vorticityP.u.uFuseSync !== undefined && vorticityP.u.uFuseSync !== null) {
          gl.uniform1i(vorticityP.u.uFuseSync, useFuse ? 1 : 0);
        }
        gl.uniform1i(vorticityP.u.uRes, SIM_RES);
        setDomainModeUniforms(vorticityP.u);
        gl.uniform1f(vorticityP.u.uCurlStrength, vt2D.curl);
        if (vorticityP.u.uVelSmooth !== undefined && vorticityP.u.uVelSmooth !== null) {
          gl.uniform1f(vorticityP.u.uVelSmooth, vt2D.velSmooth);
        }
        gl.uniform1f(vorticityP.u.uDt, dt);
        blit(velFbo.write.fbo, SIM_RES, SIM_RES);
        velFbo.swap();

        if (!useFuse) runSyncVel();

        gl.useProgram(divP.prog);
        gl.uniform1i(divP.u.uVelocity, velFbo.read.attach(0));
        gl.uniform1i(divP.u.uRes, SIM_RES);
        setDomainModeUniforms(divP.u);
        blit(divFbo.fbo, SIM_RES, SIM_RES);

        if (!useFuse) {
          ensureClearP();
          gl.useProgram(clearP.prog);
          gl.uniform1i(clearP.u.uPressure, pressureFbo.read.attach(0));
          gl.uniform1i(clearP.u.uRes, SIM_RES);
          gl.uniform1f(clearP.u.uValue, 0.8);
          blit(pressureFbo.write.fbo, SIM_RES, SIM_RES);
          pressureFbo.swap();
        }

        gl.useProgram(pressureP.prog);
        gl.uniform1i(pressureP.u.uDivergence, divFbo.attach(1));
        gl.uniform1i(pressureP.u.uFoldSim, attachFoldSim(2));
        if (pressureP.u.uFuseSync !== undefined && pressureP.u.uFuseSync !== null) {
          gl.uniform1i(pressureP.u.uFuseSync, useFuse ? 1 : 0);
        }
        gl.uniform1i(pressureP.u.uRes, SIM_RES);
        setDomainModeUniforms(pressureP.u);
        for (let i = 0; i < pressureIters; i++) {
          if (pressureP.u.uPrevScale !== undefined && pressureP.u.uPrevScale !== null) {
            gl.uniform1f(pressureP.u.uPrevScale, (useFuse && i === 0) ? 0.8 : 1.0);
          }
          gl.uniform1i(pressureP.u.uPressure, pressureFbo.read.attach(0));
          blit(pressureFbo.write.fbo, SIM_RES, SIM_RES);
          pressureFbo.swap();
        }

        gl.useProgram(gradSubP.prog);
        gl.uniform1i(gradSubP.u.uPressure, pressureFbo.read.attach(0));
        gl.uniform1i(gradSubP.u.uVelocity, velFbo.read.attach(1));
        if (gradSubP.u.uFoldSim !== undefined && gradSubP.u.uFoldSim !== null) {
          gl.uniform1i(gradSubP.u.uFoldSim, attachFoldSim(2));
        }
        if (gradSubP.u.uFuseSync !== undefined && gradSubP.u.uFuseSync !== null) {
          gl.uniform1i(gradSubP.u.uFuseSync, useFuse ? 1 : 0);
        }
        gl.uniform1i(gradSubP.u.uRes, SIM_RES);
        setDomainModeUniforms(gradSubP.u);
        blit(velFbo.write.fbo, SIM_RES, SIM_RES);
        velFbo.swap();

        if (!useFuse) runSyncVel();
      } finally {
        if (perfHooks) perfHooks.endSpan(spanPressure, finishFluidGl);
      }

      if (perfHooks) perfHooks.startSpan(spanAdvect);
      try {
        const velDissip = Math.pow(vt2D.velFade, effDt2D * 60.0);
        gl.useProgram(advectVelP.prog);
        gl.uniform1i(advectVelP.u.uVelocity, velFbo.read.attach(0));
        if (advectVelP.u.uFoldSim !== undefined && advectVelP.u.uFoldSim !== null) {
          gl.uniform1i(advectVelP.u.uFoldSim, attachFoldSim(1));
        }
        if (advectVelP.u.uFuseSync !== undefined && advectVelP.u.uFuseSync !== null) {
          gl.uniform1i(advectVelP.u.uFuseSync, useFuse ? 1 : 0);
        }
        gl.uniform1i(advectVelP.u.uRes, SIM_RES);
        setDomainModeUniforms(advectVelP.u);
        gl.uniform1f(advectVelP.u.uDt, effDt2D);
        gl.uniform1f(advectVelP.u.uDissip, velDissip);
        blit(velFbo.write.fbo, SIM_RES, SIM_RES);
        velFbo.swap();

        if (!useFuse) runSyncVel();

        const dyeDissip = Math.pow(dyeFade, effDt2D * 60.0);
        const effSeep = (seepRate > 0 && seepCap > 0) ? (1.0 - Math.pow(1.0 - seepRate, effDt2D * 60.0)) : 0.0;
        const reachScaled = Math.max(1, Math.round((seepReach * DYE_RES) / 512));      // (seepReach is in texels of a grid of 512)
        const fuseAdvectSeep = dyeAdvect === 'semilag' && useFuse;

        gl.useProgram(advectDyeP.prog);
        gl.uniform1i(advectDyeP.u.uVelocity, velFbo.read.attach(0));
        gl.uniform1i(advectDyeP.u.uDye, dyeFbo.read.attach(1));
        if (advectDyeP.u.uFoldDye !== undefined && advectDyeP.u.uFoldDye !== null) {
          gl.uniform1i(advectDyeP.u.uFoldDye, attachFoldDye(2));
        }
        if (advectDyeP.u.uFuseSync !== undefined && advectDyeP.u.uFuseSync !== null) {
          gl.uniform1i(advectDyeP.u.uFuseSync, useFuse ? 1 : 0);
        }
        gl.uniform1i(advectDyeP.u.uRes, DYE_RES);
        setDomainModeUniforms(advectDyeP.u);
        gl.uniform1f(advectDyeP.u.uDt, effDt2D);
        gl.uniform1f(advectDyeP.u.uDissip, dyeAdvect === 'semilag' ? dyeDissip : 1.0);
        if (advectDyeP.u.uSeepRate !== undefined && advectDyeP.u.uSeepRate !== null) {
          gl.uniform1f(advectDyeP.u.uSeepRate, fuseAdvectSeep ? effSeep : 0.0);
          gl.uniform1f(advectDyeP.u.uSeepCap, seepCap);
          gl.uniform1i(advectDyeP.u.uSeepReach, reachScaled);
        }

        if (dyeAdvect === 'semilag') {
          blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
          dyeFbo.swap();
        } else if (useFuse) {
          // Advected predictor is already fold-synced -> write directly into dyeTmpFbo, skipping syncDyeP!
          blit(dyeTmpFbo.fbo, DYE_RES, DYE_RES);

          gl.useProgram(macCormackDyeP.prog);
          gl.uniform1i(macCormackDyeP.u.uVelocity, velFbo.read.attach(0));
          gl.uniform1i(macCormackDyeP.u.uDye, dyeFbo.read.attach(1));
          gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
          if (macCormackDyeP.u.uFoldDye !== undefined && macCormackDyeP.u.uFoldDye !== null) {
            gl.uniform1i(macCormackDyeP.u.uFoldDye, attachFoldDye(3));
          }
          if (macCormackDyeP.u.uFuseSync !== undefined && macCormackDyeP.u.uFuseSync !== null) {
            gl.uniform1i(macCormackDyeP.u.uFuseSync, 1);
          }
          gl.uniform1i(macCormackDyeP.u.uRes, DYE_RES);
          setDomainModeUniforms(macCormackDyeP.u);
          gl.uniform1f(macCormackDyeP.u.uDt, effDt2D);
          gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
          if (macCormackDyeP.u.uSeepRate !== undefined && macCormackDyeP.u.uSeepRate !== null) {
            gl.uniform1f(macCormackDyeP.u.uSeepRate, effSeep);
            gl.uniform1f(macCormackDyeP.u.uSeepCap, seepCap);
            gl.uniform1i(macCormackDyeP.u.uSeepReach, reachScaled);
          }
          blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
          dyeFbo.swap();
        } else {
          blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);

          ensureSyncDyeP();
          gl.useProgram(syncDyeP.prog);
          gl.uniform1i(syncDyeP.u.uDye, dyeFbo.write.attach(0));
          gl.uniform1i(syncDyeP.u.uFoldDye, attachFoldDye(1));
          setDomainModeUniforms(syncDyeP.u);
          gl.uniform1i(syncDyeP.u.uMode, mode);
          gl.uniform1i(syncDyeP.u.uRes, DYE_RES);
          blit(dyeTmpFbo.fbo, DYE_RES, DYE_RES);

          gl.useProgram(macCormackDyeP.prog);
          gl.uniform1i(macCormackDyeP.u.uVelocity, velFbo.read.attach(0));
          gl.uniform1i(macCormackDyeP.u.uDye, dyeFbo.read.attach(1));
          gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
          if (macCormackDyeP.u.uFuseSync !== undefined && macCormackDyeP.u.uFuseSync !== null) {
            gl.uniform1i(macCormackDyeP.u.uFuseSync, 0);
          }
          gl.uniform1i(macCormackDyeP.u.uRes, DYE_RES);
          setDomainModeUniforms(macCormackDyeP.u);
          gl.uniform1f(macCormackDyeP.u.uDt, effDt2D);
          gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
          if (macCormackDyeP.u.uSeepRate !== undefined && macCormackDyeP.u.uSeepRate !== null) {
            gl.uniform1f(macCormackDyeP.u.uSeepRate, 0.0);
            gl.uniform1f(macCormackDyeP.u.uSeepCap, seepCap);
            gl.uniform1i(macCormackDyeP.u.uSeepReach, reachScaled);
          }
          blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
          dyeFbo.swap();
        }

        if (!useFuse && effSeep > 0) {
          ensureSeepDyeP();
          gl.useProgram(seepDyeP.prog);
          gl.uniform1i(seepDyeP.u.uDye, dyeFbo.read.attach(0));
          if (seepDyeP.u.uFoldDye !== undefined && seepDyeP.u.uFoldDye !== null) {
            gl.uniform1i(seepDyeP.u.uFoldDye, attachFoldDye(1));
          }
          if (seepDyeP.u.uFuseSync !== undefined && seepDyeP.u.uFuseSync !== null) {
            gl.uniform1i(seepDyeP.u.uFuseSync, 0);
          }
          setDomainModeUniforms(seepDyeP.u);
          gl.uniform1i(seepDyeP.u.uMode, mode);
          gl.uniform1i(seepDyeP.u.uRes, DYE_RES);
          gl.uniform1f(seepDyeP.u.uRate, effSeep);
          gl.uniform1f(seepDyeP.u.uCap, seepCap);
          gl.uniform1i(seepDyeP.u.uReach, reachScaled);
          blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
          dyeFbo.swap();
        }

        if (!useFuse) runSyncDye();

        if (tierNow < 2) sparks.step(effDt2D);
        else sparks.kill();

        if (hasActiveCusps) {
          const anyCuspZoomed = anyCuspZoomedState(cuspState, cuspCount);
          const baseCuspIters = Number.isFinite(kIters) ? kIters : (isPhone ? 6 : 10);
          const cuspIters = anyCuspZoomed ? baseCuspIters : Math.min(baseCuspIters, isTouch ? 4 : 8);
          const multiCuspIters = (cuspCount >= 2 && !anyCuspZoomed && !(stepOpts && Number.isFinite(stepOpts.pressureIters)))
            ? Math.min(cuspIters, isTouch ? 4 : 6)
            : cuspIters;
          const cuspAdvect = (anyCuspZoomed || (!highMotion && !isTouch && tierNow === 0)) ? dyeAdvect : 'semilag';
          cuspGL.step(effDt2D, velFbo.read, dyeFbo.read, DYE_RES, {
            useFuse,
            pressureIters: multiCuspIters,
            dyeAdvect: cuspAdvect,
            pacing: cuspPacing,
          });
          curVpW = 0;
          curVpH = 0;
          lastWrittenFbo = (typeof cuspGL.lastWrittenFbo === 'function' && cuspGL.lastWrittenFbo()) || dyeFbo.read.fbo;
          lastWrittenIsFloat = simIsFloat;
        }
        if (mode === 0 && hypZoomGL && hypZoomGL.isActive()) {
          if (lastViewH && !lastViewH.synced) {
            lastViewH.synced = true;
            hypZoomGL.syncWindow(currentDomain, {
              M: lastViewH.M,
              C: lastViewH.C,
              Cinv: lastViewH.Cinv,
              wantHalfR: lastViewH.wantHalfR,
              zoom: lastViewH.zoom,
              parentPpt: lastViewH.parentPhysPpt,
              parentVelTex: velFbo.read,
              parentDyeTex: dyeFbo.read,
              parentDyeRes: DYE_RES,
              simTime,
              dt: effDt2D,
              forceFadeOut: !!lastViewH.forceFadeOut,
            });
            const tr = typeof hypZoomGL.didTransition === 'function' ? hypZoomGL.didTransition() : null;
            if (tr) pendingTransitions.push(tr);
          }
          let cuspFullCov = false;
          if (hasActiveCusps && anyCuspZoomedState(cuspState, cuspCount) && cuspState.visCov60) {
            for (let ci = 0; ci < Math.min(4, cuspCount); ci++) {
              if (cuspState.visCov60[ci] >= 0.95) { cuspFullCov = true; break; }
            }
          }
          const hypMustStep = typeof hypZoomGL.needsStep === 'function' && hypZoomGL.needsStep();
          if (hypZoomGL.isActive() && !cuspFullCov && (!holdChildPde || hypMustStep || playOrPaint)) {
            hypZoomGL.step({
              dt: effDt2D,
              simTime,
              velFade,
              dyeFade,
              curlStrength,
              viscosity,
              parentVelTex: velFbo.read,
              parentDyeTex: dyeFbo.read,
              parentDyeRes: DYE_RES,
              dyeAdvect: (highMotion || isTouch || tierNow >= 1 || hypZoomGL.dyeRes >= 1536) ? 'semilag' : childDyeAdvect,
              pressureIters: Math.min(childIters2D, (isTouch && cuspCount >= 1) ? 4 : 5),
            });
            curVpW = 0;
            curVpH = 0;
            lastWrittenFbo = hypZoomGL.lastWrittenFbo() || dyeFbo.read.fbo;
            lastWrittenIsFloat = simIsFloat;
          }
        }
        if (mode === 1 && zoomGL && zoomGL.isActive()) {
          if (lastViewE && !lastViewE.synced) {
            lastViewE.synced = true;
            zoomGL.syncWindow(currentDomain, {
              camX: lastViewE.camX,
              camY: lastViewE.camY,
              wantSpan: lastViewE.wantSpan,
              zoom: lastViewE.zoom,
              parentVelTex: velFbo.read,
              parentDyeTex: dyeFbo.read,
              parentDyeRes: DYE_RES,
              simTime,
              dt: effDt2D,
              forceFadeOut: !!lastViewE.forceFadeOut,
            });
            const tr = typeof zoomGL.didTransition === 'function' ? zoomGL.didTransition() : null;
            if (tr) pendingTransitions.push(tr);
          }
          const zoomMustStep = typeof zoomGL.needsStep === 'function' && zoomGL.needsStep();
          if (zoomGL.isActive() && (!holdChildPde || zoomMustStep || playOrPaint)) {
            zoomGL.step({
              dt: effDt2D,
              simTime,
              velFade,
              dyeFade,
              curlStrength,
              viscosity,
              parentVelTex: velFbo.read,
              parentDyeTex: dyeFbo.read,
              parentDyeRes: DYE_RES,
              dyeAdvect: (highMotion || isTouch || tierNow >= 1) ? 'semilag' : childDyeAdvect,
              pressureIters: childIters2D,
            });
            curVpW = 0;
            curVpH = 0;
            lastWrittenFbo = zoomGL.lastWrittenFbo() || dyeFbo.read.fbo;
            lastWrittenIsFloat = simIsFloat;
          }
        }
      } finally {
        if (perfHooks) perfHooks.endSpan(spanAdvect, finishFluidGl);
      }

      energy *= Math.pow(0.995, dt * 60.0);
      if (energy < 0.01) energy = 0;
      stepCount++;
      snapshotGpuMetrics(false);
      return mode >= 0;
    },

    render(args) {
      if (!ready || lost || !active || !currentDomain || !args) return false;
      // (a frame drawn again, after a resize or a context that came back, is drawn sharp: its shutter is not kept)
      lastRenderArgs = args.before ? { ...args, before: null, open: 0, taps: 0 } : args;
      const { W, H, dpr = 1, chart = 'disc', uhpAngle = 0, picToDom = null, dark = false, before = null, open = 0, taps = 0 } = args;
      if (!(W > 0) || !(H > 0)) return false;

      if (perfHooks) perfHooks.startSpan(spanRender);
      beginGpuFrameCounters();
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
        let resized2D = false;
        if (currentDomain.kind !== 'S' && !ensure2DResources(currentDomain.kind)) return false;
        setPassState();
        if (currentDomain.kind !== 'S' && !zooming) {
          const prevSim = SIM_RES;
          const prevDye = DYE_RES;
          const wantSimRes = wantAdaptiveSimRes(currentDomain, chart);
          let wantDyeRes = wantAdaptiveDyeRes(currentDomain, chart, zoom, tierR);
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

        // The shutter: `before` is what picToDom was a frame ago (in this frame's copy of the domain), `open` the part
        // of the way back to it that the frame is exposed over, `taps` how many exposures are taken.
        const kindNow = currentDomain.kind;
        const useFastShutter = !!flag('fluid.fastShutter');
        const kShutterTaps = knobsGetter ? knobsGetter('fluid.shutterTaps') : undefined;
        const tapCap = Number.isFinite(kShutterTaps) ? Math.max(0, Math.min(8, Math.round(kShutterTaps))) : 8;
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
          if (travelPx > 12) nTaps = Math.max(nTaps, Math.min(16, Math.ceil(travelPx * 0.45)));
        }
        const turnVal = shut ? (shutTurn = (shutTurn + 1) % 64) : 0;
        renderCount++;
        rendersSinceDomain++;
        if (shut) shutCount++;
        lastShut = shut ? { taps: nTaps, open: shutOpen } : null;
        lastFlowTaps = null;
        updateMovingTouchState(args);
        const surrogateOnR = flag('fluid.motionSurrogate') !== false;
        const playOrPaintR = !!(args.playing || args.painting);
        const mAlphaR = surrogateOnR && !playOrPaintR && Number.isFinite(args.motionAlpha) ? Math.max(0, Math.min(1, args.motionAlpha)) : 0;
        const tierBilinearShut = (tierR >= 2 && (activeMovingTouch || mAlphaR >= 0.35 || nTaps >= 6 || shutOpen > 1.35))
          || (tierR === 1 && (activeMovingTouch || mAlphaR >= 0.35 || nTaps >= 6 || shutOpen > 1.35));
        const wideTabletUhpShut = !!(shut && currentDomain.kind === 'H' && chart === 'uhp' && !isPhone && (isTouch || gpuClassNow === 'tablet_high') && wPx * hPx > 2.2e6);
        const shutFilter = (useBilinear || wideTabletUhpShut || (shut && useFastShutter && (tierBilinearShut || (isPhone && (activeMovingTouch || mAlphaR >= 0.40))))) ? 1 : 0;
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
          const diff = 0.72 - curShutScale;
          curShutScale = Math.abs(diff) <= 0.02 ? 0.72 : curShutScale + 0.35 * diff;
        } else if (activeMovingTouch && currentDomain.kind === 'H') {
          if (!isPhone) {
            curShutScale = tierR >= 1 ? 0.75 : 1.0;
          } else {
            const phoneTarget = mAlphaR <= 0.15 ? 1.0 : Math.max(0.67, 1.0 - 0.33 * Math.min(1, (mAlphaR - 0.15) / 0.55));
            const diff = phoneTarget - curShutScale;
            curShutScale = Math.abs(diff) <= 0.02 ? phoneTarget : curShutScale + 0.35 * diff;
          }
        } else if (shut && currentDomain.kind === 'H' && wPx * hPx > 2.2e6 && mAlphaR > 0.20) {
          const deskTarget = Math.max(0.75, 1.0 - 0.25 * Math.min(1, (mAlphaR - 0.20) / 0.35));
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
        renderFrame.shutFilter = shutFilter;
        renderFrame.bloomLevels = bloomLevels;
        renderFrame.cuspCadenceR = cuspCadenceR;
        renderFrame.baseShutScale = baseShutScale;

        if (kindNow === 'S') {
          return renderSphericalBranch(renderCtx, renderFrame);
        }

        if (!flag('fluid.fastDisplay')) {
          return renderLegacyDisplayBranch(renderCtx, renderFrame);
        }

        renderOut.fidelityPpt = 1.0;
        renderOut.fidelityCenterPpt = 1.0;
        renderOut.fidelityWorstPpt = 1.0;
        renderOut.fidelityChildActive = false;
        renderOut.fidelityChildSpan = 0;
        renderOut.bloomActive = false;
        renderOut.bloomPassRef = null;

        if (kindNow === 'E') {
          renderEuclideanBranch(renderCtx, renderFrame, renderOut);
        } else if (kindNow === 'S') {
          renderLegacySphereFastBranch(renderCtx, renderFrame);
        } else {
          renderHyperbolicBranch(renderCtx, renderFrame, renderOut);
        }

        return finishTwoDRender(renderCtx, renderFrame, renderOut);
      } finally {
        snapshotGpuMetrics(true);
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
    getGpuMetrics: () => gpuMetricsScratch,
    resetGpuMonitor() { if (gpuFence) gpuFence.reset(); },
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
      swipeSurrogateActive: lastSwipeSurrogateActive,
      swipeSurrogateFrames,
      flowTaps: lastFlowTaps ? { ...lastFlowTaps } : null,
      ...sparks.getStats(currentDomain),
    }),
  };

  return api;
}
