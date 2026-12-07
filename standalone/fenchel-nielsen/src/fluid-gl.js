// fluid-gl.js — WebGL2 symmetric Navier–Stokes fluid simulator & chart-aware renderer
// for hyperbolic orbifolds (Dirichlet fold LUTs + wall UBO) and flat 2222 (p2 torus),
// supporting Poincaré disc, upper half-plane, and Klein disc charts.

import { chartGeom, unproject as unprojectHyp } from './chart.js';
import { sphereChartGeom, PEIRCE_TILE, PEIRCE_PERIOD } from './sphere-chart.js';
import { euclidChartGeom, defaultRiemannView, clampLpPanY } from './euclid-chart.js';
import { defineFlag, flag } from './flags.js';
import { knob, knobDefs } from './knobs.js';
import { mul as hypMul, rot as hypRot, ty as hypTy, inv as hypInv, toDisc as hypToDisc } from './hyp.js';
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
import { unimodularLatticeRemap } from './fluid-domain.js';
import { so21StepToPSU, genLog, psuMaxTravel } from '../../two-features-two-handles/src/motion-60hz.js';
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
  CHILD_PPT_THRESHOLD,
  SPHERE_CHILD_PPT_THRESHOLD,
  computeHypChildPlan,
  computeSphereChildPlan,
  computeViewportPptGrid,
} from './fluid-quality.js';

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

function detectDevice() {
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const smallScreen = typeof screen !== 'undefined' && Math.min(screen.width || 9999, screen.height || 9999) <= 500;
  const smallViewport = typeof window !== 'undefined' && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500;
  const isPhone = smallScreen || (coarse && smallViewport);
  const isTouch = coarse || isPhone;
  return { isPhone, isTouch };
}

function resolveMaxRenderArea(gpuClass, tier) {
  if (gpuClass === 'desktop_high') return tier === 0 ? 12.0e6 : 1.0e6;
  if (gpuClass === 'desktop_igpu') return tier === 0 ? 1.65e6 : 1.0e6;
  if (gpuClass === 'mobile_mid') return 1.45e6;
  return tier === 0 ? 1.45e6 : 0.95e6;
}

function applyMat3H(M, p) {
  return [
    M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
    M[3] * p[0] + M[4] * p[1] + M[5] * p[2],
    M[6] * p[0] + M[7] * p[1] + M[8] * p[2],
  ];
}

function toColMajor3(M, out) {
  out[0] = M[0]; out[1] = M[3]; out[2] = M[6];
  out[3] = M[1]; out[4] = M[4]; out[5] = M[7];
  out[6] = M[2]; out[7] = M[5]; out[8] = M[8];
  return out;
}

function jsOctEncode(p) {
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

function jsOctDecode(u, v) {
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

function jsOctBasis(p) {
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

function det3(M) {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

const DEFAULT_E_SYMS = [
  { M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1], det: 1 },
  { M: [-1, 0, 0, -1], t: [0, 0], A: [-1, 0, 0, -1], det: 1 },
];

function buildFallbackBurst(domain) {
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
  const TUNING = { velFade: 0.985, dyeFade: 0.9975, curl: 28.0, seep: 0, seepCap: 0.7, seepReach: 2 };
  let velFade = TUNING.velFade, dyeFade = TUNING.dyeFade, curlStrength = TUNING.curl;
  let seepRate = TUNING.seep, seepCap = TUNING.seepCap, seepReach = TUNING.seepReach;
  let stepCount = 0;
  let drsScale = 1.0;
  let gpuClass = opts && opts.gpuClass ? opts.gpuClass : (isTouch ? 'mobile_mid' : 'desktop_high');
  let lastRenderTier = 0;
  let emaFrameMs = 16.67;
  const splatQueue = [];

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
      dyeRes: isSphere ? 2 * SPHERE_DYE_FACE_RES : DYE_RES,
      pressureIters: isSphere ? (sphereGL ? sphereGL.pressureIters : (isPhone ? 12 : 14)) : PRESSURE_ITERS,
      maxFoldSteps: MAX_FOLD_STEPS,
      ...(isSphere ? {
        sphereSolver: 'cubemap',
        sphereSimFaceRes: sphereGL ? sphereGL.simFaceRes : SPHERE_SIM_FACE_RES,
        sphereDyeFaceRes: SPHERE_DYE_FACE_RES,
        sphereMrtWidth: sphereGL && typeof sphereGL.mrtWidth === 'function' ? sphereGL.mrtWidth() : 0,
      } : {}),
      domCenter: box ? [box.cx, box.cy] : null,
      domHalf: box ? [box.hx, box.hy] : null,
      drsScale,
      isPhone,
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
      setTuning: () => ({ velFade, dyeFade, curl: curlStrength, seep: seepRate, seepCap, seepReach }),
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
  let displayP, displayHP, displayHFastP, bakeDisplayUvP, displayCachedHP, displayEP, displaySP, flowFluidHP = null;
  let velFbo, dyeFbo, dyeTmpFbo, pressureFbo, divFbo, curlFbo, foldSimFbo, foldDyeFbo;
  let shutSharpFbo = null, shutTmpFbo = null, shutTmpSrgb = false;
  const flowTapsBuf = new Float32Array(24 * 4);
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
  let displayUvFbo = null;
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
  let bakedDomainSeq = -1;
  let staticUvStreak = 0;
  let staticUvValid = false;
  let resources2DReady = false;
  let rgba32fNearestCap = false;
  let srgbFboCap = false;
  let glGpuClass = 'desktop_high';
  let parallelExt = null;
  let hasParallelCompile = false;
  let lazyPending = [];
  let lazyWarmQueued = false;
  const staticUvKey = new Float64Array(22);
  let cuspVisValid = false;
  let cuspWarmupFrames = 0;
  let cuspTick = 0;
  const cuspVisMaxS = new Float32Array(4);
  const cuspVisCov60 = new Float32Array(4);
  const cuspVisCov45 = new Float32Array(4);
  const cuspPacingScratch = [0, 1, 2, 3].map(() => ({
    stepVel: true,
    stepDye: true,
    dtVel: 1 / 60,
    dtDye: 1 / 60,
    velScale: 1,
    dyeAdvect: null,
  }));
  let sphereFoldSimTex = null;
  let sphereFoldDyeTex = null;
  let sphereFoldDomainKey = null;

  function stageProgramSpec([vsSrc, fsSrc, uboOpts = false]) {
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

  function finalizeStagedProgram(st) {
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

  function cleanupStagedPrograms(staged) {
    for (const st of staged) {
      if (!st) continue;
      if (st.vs) { try { gl.deleteShader(st.vs); } catch { /* ignore */ } }
      if (st.fs) { try { gl.deleteShader(st.fs); } catch { /* ignore */ } }
      if (st.prog) { try { gl.deleteProgram(st.prog); } catch { /* ignore */ } }
    }
  }

  function compileProgramBatch(specs) {
    const staged = specs.map(stageProgramSpec);
    const out = [];
    try {
      for (let s = 0; s < staged.length; s++) {
        out.push(finalizeStagedProgram(staged[s]));
      }
    } catch (err) {
      cleanupStagedPrograms(staged);
      throw err;
    }
    return out;
  }

  function compileProgram(vsSrc, fsSrc, uboOpts = false) {
    return compileProgramBatch([[vsSrc, fsSrc, uboOpts]])[0];
  }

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

  function warmLazyProgramsStep() {
    if (!gl || !ready || lost) return;
    if (hasParallelCompile) {
      if (!lazyWarmQueued) {
        lazyWarmQueued = true;
        for (let i = 0; i < LAZY_WARM_LIST.length; i++) {
          const entry = LAZY_WARM_LIST[i];
          if (entry.get() || lazyPending.some((it) => it.entry === entry)) continue;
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
  const ensureRemapP = () => (remapP || ensureLazyProgram(9));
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
        flowFluidHP = ensureLazyProgram(8);
      } catch {
        flowFluidHP = null;
      }
    }
    return flowFluidHP;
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
  function invO21Mul(M, B) {
    // M^{-1} = J M^T J for any M in O^+(2,1) (det = +1 or -1); S = M^{-1} * B is in SO^+(2,1).
    const i0 = M[0], i1 = M[3], i2 = -M[6];
    const i3 = M[1], i4 = M[4], i5 = -M[7];
    const i6 = -M[2], i7 = -M[5], i8 = M[8];
    return [
      i0 * B[0] + i1 * B[3] + i2 * B[6], i0 * B[1] + i1 * B[4] + i2 * B[7], i0 * B[2] + i1 * B[5] + i2 * B[8],
      i3 * B[0] + i4 * B[3] + i5 * B[6], i3 * B[1] + i4 * B[4] + i5 * B[7], i3 * B[2] + i4 * B[5] + i5 * B[8],
      i6 * B[0] + i7 * B[3] + i8 * B[6], i6 * B[1] + i7 * B[4] + i8 * B[7], i6 * B[2] + i7 * B[5] + i8 * B[8],
    ];
  }
  function fillFlowTapMatsH(X, tau0, tau1, taps, isUhp, cosA, sinA) {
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
        flowTapsBuf[o] = g0 + pi;
        flowTapsBuf[o + 1] = pr + g1;
        flowTapsBuf[o + 2] = pr - g1;
        flowTapsBuf[o + 3] = g0 - pi;
      } else {
        flowTapsBuf[o] = g0;
        flowTapsBuf[o + 1] = g1;
        flowTapsBuf[o + 2] = g2;
        flowTapsBuf[o + 3] = g3;
      }
    }
  }
  function uhpFlowTravelPx(G, W, H, X, open) {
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
    const probes = [[0, Math.min(1, 0.5 * vTop)], [0, 0.9 * vTop], [-0.85 * uSpan, 0.85 * vTop], [0.85 * uSpan, 0.85 * vTop]];
    let best = 0;
    for (let i = 0; i < probes.length; i++) {
      const u = probes[i][0], v = probes[i][1];
      const dr = m2 * u + m3, di = m2 * v, den = dr * dr + di * di;
      if (!(den > 1e-12)) continue;
      const nr = m0 * u + m1;
      const dist = Math.hypot((nr * dr + m0 * v * di) / den - u, v / den - v) * G.S;
      if (dist > best && Number.isFinite(dist)) best = dist;
    }
    return best;
  }
  const ensureDisplaySP = () => ensureLazyProgram(7);

  function probeFormat(internalFormat, format, type, filter) {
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

  function createFbo(w, h, internalFormat, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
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
    curVpW = w;
    curVpH = h;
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

  function createDoubleFbo(w, h, internalFormat, format, type, filter, wrap = gl.CLAMP_TO_EDGE) {
    let a = createFbo(w, h, internalFormat, format, type, filter, wrap);
    let b = createFbo(w, h, internalFormat, format, type, filter, wrap);
    return {
      w,
      h,
      get read() { return a; },
      get write() { return b; },
      swap() { const t = a; a = b; b = t; },
    };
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
    staticUvValid = false;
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
    return wantAdaptiveSimResCfg(domain, chart, {
      baseSimRes: BASE_SIM_RES,
      isPhone,
      domHx,
      domHy,
      displayFilter,
      stepRate,
    });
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
    if (!(opts && opts.gpuClass)) {
      gpuClass = classifyGpu(readGlRenderer(gl), { isPhone, isTouch }).gpuClass;
    }

    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
    hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');
    glGpuClass = classifyGpu(readGlRenderer(gl), { isPhone, isTouch }).gpuClass;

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
    displayP = displayHP = displayHFastP = bakeDisplayUvP = displayCachedHP = displayEP = displaySP = flowFluidHP = null;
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
    lastSceneTex = null;
    displayUvFbo = null;
    staticUvStreak = 0;
    staticUvValid = false;
    bakedDomainSeq = -1;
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
  function ensure2DResources() {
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
    [
      bakeFoldP, remapP, batchSplatVelP, batchSplatDyeP, syncVelP,
      curlP, vorticityP, divP, pressureP, gradSubP,
      advectVelP, advectDyeP, macCormackDyeP,
      displayHFastP, flowFluidHP, bakeDisplayUvP, displayCachedHP, displayEP,
    ] = compileProgramBatch(coreSpecs);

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
      if (flowFluidHP && displayHFastP && remapP && ensureShutFbos(2, 2)) {
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(emptyVao);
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
      const childDyeRes = (glGpuClass === 'desktop_high' && !isPhone && !isTouch) ? 2048 : undefined;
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
      const childDyeRes = (glGpuClass === 'desktop_high' && !isPhone && !isTouch) ? 2048 : undefined;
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
      bloomPass = createFluidBloomPass(gl, emptyVao, { isPhone, perf: perfHooks });
    } catch {
      bloomPass = null;
    }
    return bloomPass;
  }

  function ensureZoomGL({ staggered = false } = {}) {
    if (zoomGL || !gl || !ready || lost) return zoomGL;
    try {
      const childDyeRes = (glGpuClass === 'desktop_high' && !isPhone && !isTouch) ? 2048 : undefined;
      zoomGL = createFluidZoomGL(gl, {
        isPhone,
        dyeRes: childDyeRes,
        velFmt: velFmtNow,
        dyeFmt: dyeFmtNow,
        scalarFmt: scalarFmtNow,
        staggered,
        perf: perfHooks,
      });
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
        velFmt: velFmtNow,
        dyeFmt: dyeFmtNow,
        scalarFmt: scalarFmtNow,
        lutFmt: lutFmtNow,
        emptyVao,
        maxFoldSteps: MAX_FOLD_STEPS,
        perf: perfHooks,
      });
      cuspGL.setTuning({ velFade, dyeFade, curl: curlStrength, seep: seepRate, seepCap, seepReach });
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
    lastSceneTex = null;
    remapP = splatVelP = splatDyeP = syncDyeP = clearP = seepDyeP = displayP = displayHP = displaySP = flowFluidHP = null;
    sphereFoldSimTex = null;
    sphereFoldDyeTex = null;
    sphereFoldDomainKey = null;
    displayUvFbo = null;
    shutSharpFbo = shutTmpFbo = null;
    shutTmpSrgb = false;
    staticUvValid = false;
    staticUvStreak = 0;
    bakedDomainSeq = -1;
    cuspVisValid = false;
    cuspWarmupFrames = 0;
    lastWrittenFbo = null;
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

  function updateCuspVisibility(domain, G, cx, cy, Rpx, W, H, M) {
    const cusps = domain && domain.cusps;
    const nC = cusps ? Math.min(4, cusps.length) : 0;
    for (let i = 0; i < 4; i++) {
      cuspVisMaxS[i] = -1e9;
      cuspVisCov60[i] = 0;
      cuspVisCov45[i] = 0;
    }
    if (nC === 0 || !(W > 0) || !(H > 0)) {
      cuspVisValid = false;
      return;
    }
    const walls = domain.walls || [];
    const wallCount = Math.min(MAX_FLUID_WALLS, walls.length);
    const chartId = G.chartId;
    const N = 15;
    let validSamples = 0;

    for (let iy = 0; iy < N; iy++) {
      const py = ((iy + 0.5) / N) * H;
      if (chartId === 1 && py >= G.y0) continue;
      for (let ix = 0; ix < N; ix++) {
        const px = ((ix + 0.5) / N) * W;
        let qPicX, qPicY, qPicZ;
        if (chartId === 1) {
          const ux = (px - cx) / G.S;
          const uy = Math.max(0.002, (G.y0 - py) / G.S);
          const r2 = ux * ux + uy * uy;
          const rx = ux / uy;
          const ry = (r2 - 1) / (2 * uy);
          qPicZ = (r2 + 1) / (2 * uy);
          qPicX = G.cosA * rx + G.sinA * ry;
          qPicY = -G.sinA * rx + G.cosA * ry;
        } else if (chartId === 2) {
          const kx = (px - cx) / Rpx;
          const ky = -(py - cy) / Rpx;
          const r2 = kx * kx + ky * ky;
          if (r2 >= 0.998) continue;
          qPicZ = 1 / Math.sqrt(1 - r2);
          qPicX = kx * qPicZ;
          qPicY = ky * qPicZ;
        } else {
          const zx = (px - cx) / Rpx;
          const zy = -(py - cy) / Rpx;
          const r2 = zx * zx + zy * zy;
          if (r2 >= 0.998) continue;
          const k = 1 / (1 - r2);
          qPicX = 2 * zx * k;
          qPicY = 2 * zy * k;
          qPicZ = (1 + r2) * k;
        }
        validSamples++;
        let qx = M[0] * qPicX + M[1] * qPicY + M[2] * qPicZ;
        let qy = M[3] * qPicX + M[4] * qPicY + M[5] * qPicZ;
        let qz = Math.sqrt(1 + qx * qx + qy * qy);
        for (let step = 0; step < MAX_FOLD_STEPS && qz > inradiusCosh; step++) {
          let best = -1;
          let bestZn = qz * (1 - 1e-5);
          for (let wi = 0; wi < wallCount; wi++) {
            const w = walls[wi].w;
            const zn = qz * w[2] - qx * w[0] - qy * w[1];
            if (zn < bestZn) {
              bestZn = zn;
              best = wi;
            }
          }
          if (best < 0) break;
          const g = walls[best].gInv;
          const nx = g[0] * qx + g[1] * qy + g[2] * qz;
          const ny = g[3] * qx + g[4] * qy + g[5] * qz;
          qx = nx;
          qy = ny;
          qz = Math.sqrt(1 + nx * nx + ny * ny);
        }
        let bestC = -1;
        let bestS = -1e9;
        for (let ci = 0; ci < nC; ci++) {
          const m = cusps[ci].Finv;
          const ply = m[3] * qx + m[4] * qy + m[5] * qz;
          const plz = m[6] * qx + m[7] * qy + m[8] * qz;
          const den = ply + plz;
          if (den > 1e-6) {
            const s = -Math.log(den);
            if (s > bestS) {
              bestS = s;
              bestC = ci;
            }
          }
        }
        if (bestC >= 0) {
          if (bestS > cuspVisMaxS[bestC]) cuspVisMaxS[bestC] = bestS;
          if (bestS > 0.60) cuspVisCov60[bestC]++;
          if (bestS > 0.45) cuspVisCov45[bestC]++;
        }
      }
    }

    const invValid = validSamples > 0 ? 1 / validSamples : 0;
    for (let ci = 0; ci < nC; ci++) {
      cuspVisCov60[ci] *= invValid;
      cuspVisCov45[ci] *= invValid;
    }

    // Also project each cusp's canonical s = ln(2.5) ~ 0.916 interior point through M^-1 = J M^T J
    // so a small on-screen cusp spike that lands between grid probes is never misclassified as off-screen.
    const lx = 0.1;
    const ly = 1.0625;
    const lz = 1.4625;
    for (let ci = 0; ci < nC; ci++) {
      const F = cusps[ci].F;
      if (!F) continue;
      const dx = F[0] * lx + F[1] * ly + F[2] * lz;
      const dy = F[3] * lx + F[4] * ly + F[5] * lz;
      const dz = F[6] * lx + F[7] * ly + F[8] * lz;
      const pxH = M[0] * dx + M[3] * dy - M[6] * dz;
      const pyH = M[1] * dx + M[4] * dy - M[7] * dz;
      const pzH = -M[2] * dx - M[5] * dy + M[8] * dz;
      if (!(pzH >= 1)) continue;
      let sx = -1;
      let sy = -1;
      if (chartId === 1) {
        const rx = G.cosA * pxH - G.sinA * pyH;
        const ry = G.sinA * pxH + G.cosA * pyH;
        const den = pzH - ry;
        if (den > 1e-6) {
          const uy = 1 / den;
          const ux = rx * uy;
          sx = cx + ux * G.S;
          sy = G.y0 - uy * G.S;
        }
      } else if (chartId === 2) {
        sx = cx + (pxH / pzH) * Rpx;
        sy = cy - (pyH / pzH) * Rpx;
      } else {
        const inv = 1 / (1 + pzH);
        sx = cx + pxH * inv * Rpx;
        sy = cy - pyH * inv * Rpx;
      }
      if (sx >= 0 && sx <= W && sy >= 0 && sy <= H) {
        if (cuspVisMaxS[ci] < 0.92) cuspVisMaxS[ci] = 0.92;
      }
    }
    cuspVisValid = true;
  }

  function updateMovingTouchState(optsObj = null) {
    if (optsObj && 'movingTouch' in optsObj) {
      activeMovingTouch = !!(isTouch && optsObj.movingTouch);
    }
    return activeMovingTouch;
  }

  function readCuspCadence(optsObj = null) {
    const raw = optsObj && optsObj.cuspCadence ? optsObj.cuspCadence : readKnob('fluid.cuspCadence');
    const base = (raw === 'half' || raw === 'zoom' || raw === 'off') ? raw : 'auto';
    const touchOn = optsObj && 'movingTouch' in optsObj ? !!(isTouch && optsObj.movingTouch) : activeMovingTouch;
    if (touchOn && base === 'auto') return 'half';
    if (isPhone && base === 'auto' && cuspGL && cuspGL.count() >= 2) return 'half';
    return base;
  }

  function isCuspZoomed(ci) {
    return cuspVisValid && cuspVisCov60[ci] >= 0.55 && cuspVisMaxS[ci] >= 3.2;
  }

  function anyCuspZoomed() {
    const nC = cuspGL ? Math.min(4, cuspGL.count()) : 0;
    if (nC <= 0 || !cuspVisValid) return false;
    for (let ci = 0; ci < nC; ci++) {
      if (cuspVisCov60[ci] >= 0.55 && cuspVisMaxS[ci] >= 3.2) return true;
    }
    return false;
  }

  function buildCuspPacing(dt, cuspCadence = 'auto', highMotion = false, holdCusps = false) {
    const nC = cuspGL ? cuspGL.count() : 0;
    if (nC <= 0) return null;
    if (cuspCadence === 'off') return null;
    if (cuspCadence === 'zoom') {
      // Only reached when at least one cusp is zoomed close on screen (cov60 >= 0.25 && maxS >= 2.2).
      for (let ci = 0; ci < nC; ci++) {
        const pc = cuspPacingScratch[ci];
        if (isCuspZoomed(ci)) {
          pc.stepVel = true;
          pc.stepDye = true;
          pc.dtVel = dt;
          pc.dtDye = dt;
          pc.velScale = 1;
          pc.dyeAdvect = highMotion ? 'semilag' : null;
        } else if (!holdCusps && !highMotion && cuspVisMaxS[ci] > 0.45) {
          const doVel = ((cuspTick + ci) % 3) === 0;
          pc.stepVel = doVel;
          pc.stepDye = true;
          pc.dtVel = Math.min(1 / 20, dt * 3);
          pc.dtDye = dt;
          pc.velScale = 3;
          pc.dyeAdvect = 'semilag';
        } else {
          pc.stepVel = false;
          pc.stepDye = false;
          pc.dtVel = dt;
          pc.dtDye = dt;
          pc.velScale = 1;
          pc.dyeAdvect = 'semilag';
        }
      }
      return cuspPacingScratch;
    }
    const useLazy = !!(flag('fluid.lazyCusp') && cuspVisValid && cuspWarmupFrames >= 6);
    if (cuspCadence === 'half') {
      // Round-robin stagger: at most 1 cusp steps velocity+pressure per frame (stride = max(2, nC)),
      // keeping semilag+seep dye at full rate on visible cusps so there are zero FBO spikes or 30 Hz strobes.
      const rrStride = Math.max(2, nC);
      const activeSlot = cuspTick % rrStride;
      for (let ci = 0; ci < nC; ci++) {
        const pc = cuspPacingScratch[ci];
        const maxS = useLazy ? cuspVisMaxS[ci] : 1.0;
        if (holdCusps && !isCuspZoomed(ci)) {
          pc.stepVel = false;
          pc.stepDye = maxS > 0.45;
          pc.dtVel = dt;
          pc.dtDye = dt;
          pc.velScale = 1;
          pc.dyeAdvect = 'semilag';
        } else if (highMotion && useLazy && maxS <= 0.55) {
          pc.stepVel = false;
          pc.stepDye = false;
          pc.dtVel = dt;
          pc.dtDye = dt;
          pc.velScale = 1;
          pc.dyeAdvect = 'semilag';
        } else if (maxS > 0.45) {
          const doVel = activeSlot === ci;
          pc.stepVel = doVel;
          pc.stepDye = true;
          pc.dtVel = Math.min(1 / 20, dt * rrStride);
          pc.dtDye = dt;
          pc.velScale = rrStride;
          pc.dyeAdvect = 'semilag';
        } else {
          const doWarm = activeSlot === ci && ((Math.floor(cuspTick / rrStride) & 1) === 0);
          pc.stepVel = doWarm;
          pc.stepDye = doWarm;
          pc.dtVel = Math.min(1 / 20, dt * rrStride * 2);
          pc.dtDye = Math.min(1 / 20, dt * rrStride * 2);
          pc.velScale = 1;
          pc.dyeAdvect = 'semilag';
        }
      }
      return cuspPacingScratch;
    }
    if (!useLazy && !highMotion && !holdCusps) return null;
    const visKnown = !!(cuspVisValid && lastViewH);
    for (let ci = 0; ci < nC; ci++) {
      const pc = cuspPacingScratch[ci];
      const maxS = visKnown ? cuspVisMaxS[ci] : 1.0;
      const cov60 = visKnown ? cuspVisCov60[ci] : 1.0;
      if (holdCusps && !isCuspZoomed(ci)) {
        pc.stepVel = false;
        pc.stepDye = maxS > 0.45 && cov60 >= 0.025;
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = 'semilag';
      } else if (highMotion && visKnown && (maxS <= 0.55 || cov60 < 0.025)) {
        // Pause offscreen/sub-threshold cusp sub-solvers during fast motion; crisp settle resumes smoothly.
        pc.stepVel = false;
        pc.stepDye = false;
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = 'semilag';
      } else if (maxS > 0.45 && cov60 >= 0.06) {
        // Prominently visible cusp (e.g. 23i, 25i UHP): full 1x velocity + MacCormack dye every frame.
        pc.stepVel = true;
        pc.stepDye = true;
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = highMotion ? 'semilag' : null;
      } else if (useLazy && maxS > 0.45) {
        // Peripheral/small cusp (e.g. iii, *iii, iiii, 22*i): stagger velocity+pressure across frames
        // while keeping 60 Hz dye advection (semilag + fused seep) so there is zero 30 Hz strobe.
        const velStride = (nC >= 3 || cov60 < 0.025) ? 3 : 2;
        const doVel = ((cuspTick + ci) % velStride) === 0;
        pc.stepVel = doVel;
        pc.stepDye = true;
        pc.dtVel = Math.min(1 / 20, dt * velStride);
        pc.dtDye = dt;
        pc.velScale = velStride;
        pc.dyeAdvect = 'semilag';
      } else if (useLazy) {
        // Completely off-screen cusp: slow keep-warm cadence (every 4th frame).
        const doWarm = ((cuspTick + ci) % 4) === 0;
        pc.stepVel = doWarm;
        pc.stepDye = doWarm;
        pc.dtVel = Math.min(1 / 20, dt * 4);
        pc.dtDye = Math.min(1 / 20, dt * 4);
        pc.velScale = 1;
        pc.dyeAdvect = 'semilag';
      } else {
        pc.stepVel = true;
        pc.stepDye = true;
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = highMotion ? 'semilag' : null;
      }
    }
    return cuspPacingScratch;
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
      if (cuspsForCull && !push && pkt.deep > 0) {
        const nC = Math.min(4, cuspsForCull.length);
        const sCutoff = 1.0 + dyeRadius;
        let allPureCusp = true;
        for (let i = 0; i < count; i++) {
          const cq = copies[i].q;
          let maxS = -1e9;
          for (let ci = 0; ci < nC; ci++) {
            const m = cuspsForCull[ci].Finv;
            const den = (m[3] * cq[0] + m[4] * cq[1] + m[5] * cq[2])
              + (m[6] * cq[0] + m[7] * cq[1] + m[8] * cq[2]);
            if (den > 1e-6) {
              const s = -Math.log(den);
              if (s > maxS) maxS = s;
            }
          }
          if (!(maxS > sCutoff)) {
            allPureCusp = false;
            break;
          }
        }
        if (allPureCusp) continue;
      }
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

  const api = {
    canvas: glCanvas,
    get gl() { return ready && !lost ? gl : null; },
    isReady: () => ready && !lost,
    isActive: () => active && ready && !lost,
    setPerf: bindPerf,
    setKnobGetter(fn) { knobsGetter = typeof fn === 'function' ? fn : null; },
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
        if (!ensure2DResources()) return;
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
      staticUvValid = false;
      staticUvStreak = 0;
      cuspVisValid = false;
      if (!canPreserveH) {
        cuspWarmupFrames = 0;
        cuspTick = 0;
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
        const lowTier = readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && readKnob('fluid.displayFilter') === 'bilinear');
        if (sg) sg.setDomain(domain, { preserve: canPreserveS, lowTier });
        curVpW = 0;
        curVpH = 0;
        if (!canPreserveS) {
          splatQueue.length = 0;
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
      seepRate = num(t && t.seep, TUNING.seep, 0, 1);
      seepCap = num(t && t.seepCap, TUNING.seepCap, 0, 1);
      seepReach = Math.round(num(t && t.seepReach, TUNING.seepReach, 1, 8));
      const out = { velFade, dyeFade, curl: curlStrength, seep: seepRate, seepCap, seepReach };
      if (cuspGL) cuspGL.setTuning(out);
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
          cuspWarmupFrames = 0;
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
      updateMovingTouchState(stepOpts);
      updateDrs(stepOpts);
      const dt = Math.max(1 / 240, Math.min(1 / 20, Number.isFinite(dtSec) ? dtSec : 1 / 60));
      const surrogateOn = flag('fluid.motionSurrogate') !== false;
      const mAlpha = surrogateOn && stepOpts && Number.isFinite(stepOpts.motionAlpha)
        ? Math.max(0, Math.min(1, stepOpts.motionAlpha))
        : 0;
      const tierNow = stepOpts && Number.isFinite(stepOpts.tier) ? Math.max(0, Math.round(stepOpts.tier)) : 0;
      const forceStep = !!(stepOpts && stepOpts.forceStep);
      lastStepDt = dt;
      simTime += dt;

      if (currentDomain.kind === 'S') {
        const sg = ensureSphereGL();
        if (!sg) return false;
        const gpuClassS = (stepOpts && stepOpts.gpuClass) || glGpuClass;
        const isZoomingS = !!(stepOpts && stepOpts.zooming);
        const swipeFastS = !isZoomingS && !!(stepOpts && stepOpts.swipeFast);
        const isTouchOrPhoneS = isPhone || !!(stepOpts && stepOpts.movingTouch);
        const disableTier0S = gpuClassS === 'desktop_high' && tierNow === 0 && !isTouchOrPhoneS;
        const holdSphereChild = flag('fluid.swipeSurrogate') !== false && surrogateOn && !isZoomingS && !disableTier0S
          && (mAlpha > 0.35 || (swipeFastS && mAlpha > 0.20));
        let kItersS = stepOpts && Number.isFinite(stepOpts.pressureIters) ? stepOpts.pressureIters : undefined;
        if (kItersS === undefined) {
          const rawK = readKnob('fluid.pressureIters');
          if (Number.isFinite(rawK)) {
            const kd = knobDefs()['fluid.pressureIters'];
            // On phone, fluid.pressureIters defaults to H/E baseIters (10); keep Sphere's native 12 at Tier 0 unless overridden.
            const unchangedPhoneDef = isPhone && kd && !kd.isForced && rawK === kd.def && rawK === PRESSURE_ITERS;
            if (!unchangedPhoneDef) kItersS = rawK;
          }
        }
        const kAdvS = stepOpts && stepOpts.dyeAdvect
          ? stepOpts.dyeAdvect
          : readKnob('fluid.dyeAdvect');
        const useFuseS = !!flag('fluid.fusePasses');
        const hadSplats = splatQueue.length > 0;
        if (perfHooks) {
          perfHooks.startSpan(spanAdvect);
          if (hadSplats) perfHooks.addCount('fluidSplats', splatQueue.length);
        }
        let ok = false;
        try {
          ok = sg.step({
            dt,
            splats: hadSplats ? splatQueue : null,
            velFade,
            dyeFade,
            curlStrength,
            seepRate,
            seepCap,
            seepReach,
            pressureIters: kItersS,
            dyeAdvect: kAdvS,
            useFuse: useFuseS,
            motionAlpha: mAlpha,
            tier: tierNow,
            gpuClass: gpuClassS,
            swipeFast: swipeFastS,
            zooming: isZoomingS,
            forceStep,
          });
          curVpW = 0;
          curVpH = 0;
          lastWrittenFbo = typeof sg.lastWrittenFbo === 'function' ? sg.lastWrittenFbo() : null;
          lastWrittenIsFloat = !!sg.isFloat;
        } finally {
          if (perfHooks) perfHooks.endSpan(spanAdvect, finishFluidGl);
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
          if (lastViewS) {
            sphereZoomGL.syncWindow(currentDomain, {
              B: lastViewS.B,
              wantHalfR: lastViewS.wantHalfR,
              zoom: lastViewS.zoom,
              parentPpt: lastViewS.parentPpt,
              parentDyeTex: sParentTex,
              simTime,
              dt,
              forceFadeOut: !!lastViewS.forceFadeOut,
            });
            const tr = typeof sphereZoomGL.didTransition === 'function' ? sphereZoomGL.didTransition() : null;
            if (tr) pendingTransitions.push(tr);
          }
          if (sphereZoomGL.isActive() && !holdSphereChild) {
            sphereZoomGL.step({
              dt,
              simTime,
              velFade,
              dyeFade,
              curlStrength,
              parentDyeTex: sParentTex,
              dyeAdvect: kAdvS,
              pressureIters: kItersS,
            });
            curVpW = 0;
            curVpH = 0;
          }
        }
        energy *= Math.pow(0.995, dt * 60.0);
        if (energy < 0.01) energy = 0;
        stepCount++;
        return ok;
      }

      if (currentDomain.kind !== 'S' && !ensure2DResources()) return false;
      setPassState();

      const gpuClassNow = (stepOpts && stepOpts.gpuClass) || glGpuClass;
      const isTouchOrPhone = isPhone || !!(stepOpts && stepOpts.movingTouch);
      const isZooming = !!(stepOpts && stepOpts.zooming);
      const disableTier0Surrogate = gpuClassNow === 'desktop_high' && tierNow === 0 && !isTouchOrPhone;
      const swipeFast = !isZooming && !!(stepOpts && stepOpts.swipeFast);
      const px60 = stepOpts && Number.isFinite(stepOpts.px60) ? stepOpts.px60 : 0;
      const swipeSurrogateOn = flag('fluid.swipeSurrogate') !== false && surrogateOn && !isZooming;
      const swipeSurrogateActive = swipeSurrogateOn && (
        (!disableTier0Surrogate && (mAlpha > 0.28 || (swipeFast && mAlpha > 0.15)))
        || (disableTier0Surrogate && swipeFast && px60 >= 12 && mAlpha > 0.55)
      );
      lastSwipeSurrogateActive = swipeSurrogateActive;
      if (swipeSurrogateActive) swipeSurrogateFrames++;
      if (swipeSurrogateActive && !forceStep && (surrogate2DTick++ & 1) === 1) {
        surrogate2DAccumDt = Math.min(1 / 20, surrogate2DAccumDt + dt);
        if (splatQueue.length > 48) splatQueue.splice(0, splatQueue.length - 48);
        energy *= Math.pow(0.995, dt * 60.0);
        if (energy < 0.01) energy = 0;
        stepCount++;
        return modeOfDomain(currentDomain) >= 0;
      }
      const effDt2D = surrogate2DAccumDt > 0 ? Math.min(1 / 20, dt + surrogate2DAccumDt) : dt;
      surrogate2DAccumDt = 0;

      const kIters = stepOpts && Number.isFinite(stepOpts.pressureIters)
        ? stepOpts.pressureIters
        : readKnob('fluid.pressureIters');
      let pressureIters = Number.isFinite(kIters) && kIters >= 1 ? Math.round(kIters) : PRESSURE_ITERS;
      const highMotion = surrogateOn && !disableTier0Surrogate && mAlpha > 0.35;
      const holdChildPde = swipeSurrogateActive && mAlpha > 0.35;
      if (highMotion && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
        pressureIters = Math.min(pressureIters, 5);
      }
      if (isPhone && currentDomain.kind === 'E' && currentDomain.rosette && SIM_RES > BASE_SIM_RES
        && !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && readKnob('fluid.stepRate') !== 2 && !highMotion) {
        pressureIters = Math.max(pressureIters, 16);
      }
      const kAdv = stepOpts && stepOpts.dyeAdvect
        ? stepOpts.dyeAdvect
        : (highMotion ? 'semilag' : readKnob('fluid.dyeAdvect'));
      const dyeAdvect = kAdv === 'semilag' ? 'semilag' : 'maccormack';
      const cuspCadence = readCuspCadence(stepOpts);
      lastCuspCadence = cuspCadence;
      const useBatchSplat = !!flag('fluid.batchSplat');
      const useFuse = !!flag('fluid.fusePasses');
      const mode = modeOfDomain(currentDomain);
      const hasCuspsOnDomain = mode === 0 && !!(cuspGL && cuspGL.count() > 0);
      const cuspBypassed = !hasCuspsOnDomain || cuspCadence === 'off' || (cuspCadence === 'zoom' && !anyCuspZoomed());
      const hasActiveCusps = hasCuspsOnDomain && !cuspBypassed;
      const cuspPacing = hasActiveCusps ? buildCuspPacing(dt, cuspCadence, highMotion, holdChildPde && isPhone) : null;
      if (hasActiveCusps) {
        cuspTick++;
        cuspWarmupFrames++;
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
            hypZoomGL.applySplatBatch(splatQueue);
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
        gl.uniform1f(vorticityP.u.uCurlStrength, curlStrength * (SIM_RES / BASE_SIM_RES));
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
        const velDissip = Math.pow(velFade, effDt2D * 60.0);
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
          cuspGL.step(effDt2D, velFbo.read, dyeFbo.read, DYE_RES, {
            useFuse,
            pressureIters: kIters,
            dyeAdvect,
            pacing: cuspPacing,
          });
          curVpW = 0;
          curVpH = 0;
          lastWrittenFbo = (typeof cuspGL.lastWrittenFbo === 'function' && cuspGL.lastWrittenFbo()) || dyeFbo.read.fbo;
          lastWrittenIsFloat = simIsFloat;
        }
        if (mode === 0 && hypZoomGL && hypZoomGL.isActive()) {
          if (lastViewH) {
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
            });
            const tr = typeof hypZoomGL.didTransition === 'function' ? hypZoomGL.didTransition() : null;
            if (tr) pendingTransitions.push(tr);
          }
          if (hypZoomGL.isActive() && !holdChildPde) {
            hypZoomGL.step({
              dt: effDt2D,
              simTime,
              velFade,
              dyeFade,
              curlStrength,
              parentVelTex: velFbo.read,
              parentDyeTex: dyeFbo.read,
              parentDyeRes: DYE_RES,
              dyeAdvect,
              pressureIters: kIters,
            });
            curVpW = 0;
            curVpH = 0;
            lastWrittenFbo = hypZoomGL.lastWrittenFbo() || dyeFbo.read.fbo;
            lastWrittenIsFloat = simIsFloat;
          }
        }
        if (mode === 1 && zoomGL && zoomGL.isActive()) {
          if (lastViewE) {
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
          if (zoomGL.isActive() && !holdChildPde) {
            zoomGL.step({
              dt: effDt2D,
              simTime,
              velFade,
              dyeFade,
              curlStrength,
              parentVelTex: velFbo.read,
              parentDyeTex: dyeFbo.read,
              parentDyeRes: DYE_RES,
              dyeAdvect,
              pressureIters: kIters,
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
      return mode >= 0;
    },

    render(args) {
      if (!ready || lost || !active || !currentDomain || !args) return false;
      // (a frame drawn again, after a resize or a context that came back, is drawn sharp: its shutter is not kept)
      lastRenderArgs = args.before ? { ...args, before: null, open: 0, taps: 0 } : args;
      const { W, H, dpr = 1, chart = 'disc', uhpAngle = 0, picToDom = null, dark = false, before = null, open = 0, taps = 0 } = args;
      if (!(W > 0) || !(H > 0)) return false;

      if (perfHooks) perfHooks.startSpan(spanRender);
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
        if (currentDomain.kind !== 'S' && !ensure2DResources()) return false;
        setPassState();
        if (currentDomain.kind !== 'S' && !zooming) {
          const prevSim = SIM_RES;
          const prevDye = DYE_RES;
          const wantSimRes = wantAdaptiveSimRes(currentDomain, chart);
          const wantDyeRes = wantAdaptiveDyeRes(currentDomain, chart, zoom, tierR);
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
        const mAlphaR = surrogateOnR && Number.isFinite(args.motionAlpha) ? Math.max(0, Math.min(1, args.motionAlpha)) : 0;
        const shutFilter = (useBilinear || (shut && useFastShutter && (tierR >= 1 || (isPhone && (activeMovingTouch || mAlphaR >= 0.40))))) ? 1 : 0;
        const bloomLevels = (isPhone || gpuClassNow === 'mobile_low') ? 2 : (gpuClassNow === 'desktop_high' ? 4 : 3);
        const cuspCadenceR = readCuspCadence(args);
        lastCuspCadence = cuspCadenceR;
        const baseShutScale = 1.0;
        if (activeMovingTouch) {
          if (!isPhone) {
            curShutScale = 0.75;
          } else {
            const phoneTarget = mAlphaR <= 0.15 ? 1.0 : Math.max(0.67, 1.0 - 0.33 * Math.min(1, (mAlphaR - 0.15) / 0.55));
            const diff = phoneTarget - curShutScale;
            curShutScale = Math.abs(diff) <= 0.02 ? phoneTarget : curShutScale + 0.35 * diff;
          }
        } else if (shut) {
          const diff = baseShutScale - curShutScale;
          curShutScale = Math.abs(diff) <= 0.02 ? baseShutScale : curShutScale + 0.35 * diff;
        } else {
          curShutScale = baseShutScale;
        }

        if (kindNow === 'S') {
          lastSceneTex = null;
          const sg = ensureSphereGL();
          if (!sg) return false;
          const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
          const lowTierS = readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
          const spPlan = computeSphereChildPlan(chart, {
            W,
            H,
            zoom,
            peircePan: picToDom && picToDom.peircePan,
            view: picToDom && picToDom.view,
            Gs,
          });
          const parentGridS = computeViewportPptGrid(currentDomain, chart, {
            W,
            H,
            zoom,
            dpr: 1.0,
            dyeRes: 2 * SPHERE_DYE_FACE_RES,
            peircePan: picToDom && picToDom.peircePan,
            view: picToDom && picToDom.view,
          });
          let sphereChildOn = false;
          const sphereFlagOn = !!flag('fluid.sphereZoom');
          const sphereWasActive = !!(sphereZoomGL && sphereZoomGL.isActive());
          const wantSphereEnter = !lowTierS && sphereFlagOn && (zoom >= 1.48 || parentGridS.worstPpt > Math.max(SPHERE_CHILD_PPT_THRESHOLD, 1.85));
          if (wantSphereEnter || (sphereFlagOn && !lowTierS && sphereWasActive)) {
            const szReady = !!(sphereZoomGL && (sphereZoomGL.isReady() || (hasParallelCompile && sphereZoomGL.pollReady())));
            const deferColdChildS = !szReady && (zooming || ((isPhone || isTouch) && (renderCount < 6 || activeMovingTouch || shut || (isPhone && (renderCount & 1) === 1))));
            if (deferColdChildS) {
              if (!sphereZoomGL && hasParallelCompile && !(isPhone || isTouch)) ensureSphereZoomGL();
              lastViewS = null;
              sphereChildOn = !!(sphereZoomGL && sphereZoomGL.isActive());
            } else {
              lastViewS = {
                B: spPlan.B,
                wantHalfR: spPlan.wantHalfR,
                zoom,
                parentPpt: parentGridS.worstPpt,
                forceFadeOut: false,
              };
              const szg = sphereZoomGL || ensureSphereZoomGL({ staggered: isPhone || isTouch });
              if (szg) {
                if (!szg.isReady()) szg.warmStep(1);
                if (szg.isReady()) {
                  if (renderCount >= 6 && !shut && !activeMovingTouch && !zooming && typeof szg.isSplatReady === 'function' && !szg.isSplatReady()) {
                    szg.warmStep(1);
                  }
                  const sParentTex = typeof sg.dyeTex === 'function' ? sg.dyeTex() : null;
                  sphereChildOn = szg.syncWindow(currentDomain, {
                    B: spPlan.B,
                    wantHalfR: spPlan.wantHalfR,
                    zoom,
                    parentPpt: parentGridS.worstPpt,
                    parentDyeTex: sParentTex,
                    simTime,
                    dt: lastStepDt,
                  });
                  const tr = typeof szg.didTransition === 'function' ? szg.didTransition() : null;
                  if (tr) pendingTransitions.push(tr);
                  curVpW = 0;
                  curVpH = 0;
                }
              }
            }
          } else {
            if (sphereZoomGL && sphereZoomGL.isActive()) {
              if (!sphereFlagOn) {
                lastViewS = null;
                const prevBlend = typeof sphereZoomGL.blendWeight === 'function' ? sphereZoomGL.blendWeight() : 0;
                if (prevBlend > 0.15) {
                  pendingTransitions.push({
                    kind: 'child-drop',
                    prevBlend: +prevBlend.toFixed(3),
                    tier: tierR,
                    abrupt: prevBlend >= 0.45 && lowTierS,
                    score: Math.min(0.95, 0.35 + prevBlend * 0.4),
                  });
                }
                sphereZoomGL.invalidate();
              } else {
                const sParentTex = typeof sg.dyeTex === 'function' ? sg.dyeTex() : null;
                lastViewS = {
                  B: spPlan.B,
                  wantHalfR: spPlan.wantHalfR,
                  zoom,
                  parentPpt: parentGridS.worstPpt,
                  forceFadeOut: true,
                };
                sphereChildOn = sphereZoomGL.syncWindow(currentDomain, {
                  B: spPlan.B,
                  wantHalfR: spPlan.wantHalfR,
                  zoom,
                  parentPpt: parentGridS.worstPpt,
                  parentDyeTex: sParentTex,
                  simTime,
                  dt: lastStepDt,
                  forceFadeOut: true,
                });
                const tr = typeof sphereZoomGL.didTransition === 'function' ? sphereZoomGL.didTransition() : null;
                if (tr) pendingTransitions.push(tr);
                curVpW = 0;
                curVpH = 0;
              }
            } else {
              lastViewS = null;
            }
            if (!lowTierS && sphereFlagOn && renderCount >= 6 && !zooming && !shut && !activeMovingTouch && (!isPhone || (renderCount & 1) === 0)) {
              const szg = sphereZoomGL || ensureSphereZoomGL({ staggered: true });
              if (szg && (!szg.isReady() || (typeof szg.isSplatReady === 'function' && !szg.isSplatReady()))) szg.warmStep(1);
            }
          }
          if (!zooming && !shut && !activeMovingTouch && renderCount >= (isPhone || isTouch ? 6 : 2) && typeof sg.warmStep === 'function') {
            sg.warmStep(1);
          }

          const bp = flag('fluid.bloom') ? ensureBloomPass() : null;
          const bloomActive = !!(bp && bp.beginScene(wPx, hPx));
          const targetFbo = bloomActive ? bp.sceneFbo() : null;
          const ok = sg.render({
            wPx,
            hPx,
            W,
            H,
            cx,
            cy,
            Rpx,
            chart,
            zoom,
            dark,
            picToDom,
            before,
            nTaps,
            open: shutOpen,
            turn: turnVal,
            filter: useBilinear,
            simTime,
            targetFbo,
            tier: tierR,
          });
          if (ok && sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && sphereZoomGL.blendWeight() > 0.002) {
            sphereZoomGL.composite({
              targetFbo: targetFbo ? targetFbo.fbo : null,
              wPx,
              hPx,
              W,
              H,
              cx,
              cy,
              Rpx,
              curDpr,
              chart,
              zoom,
              dark,
              picToDom,
              simTime,
              filter: shutFilter,
              open: shutOpen,
            });
            curVpW = 0;
            curVpH = 0;
          }
          if (ok && bloomActive) {
            bp.endAndComposite({ dark, wPx, hPx, levels: bloomLevels, motionAlpha: mAlphaR });
            lastSceneTex = bp.sceneTex();
          }
          const sChildBlendRaw = (sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && typeof sphereZoomGL.blendWeight === 'function')
            ? sphereZoomGL.blendWeight()
            : 0;
          const sChildActive = !!(sphereChildOn && sphereZoomGL && sphereZoomGL.isActive()
            && (prevRenderInfo.childActive ? sChildBlendRaw > 0.02 : sChildBlendRaw > 0.15));
          const fidelityGridS = computeViewportPptGrid(currentDomain, chart, {
            W,
            H,
            zoom,
            dpr: curDpr,
            dyeRes: 2 * SPHERE_DYE_FACE_RES,
            peircePan: picToDom && picToDom.peircePan,
            view: picToDom && picToDom.view,
            sphereChild: sChildActive
              ? {
                  active: true,
                  B: lastViewS ? lastViewS.B : spPlan.B,
                  halfR: sphereZoomGL.halfR(),
                  dyeRes: sphereZoomGL.dyeRes,
                  blendWeight: sphereZoomGL.blendWeight(),
                }
              : null,
          });
          const sFilterName = useBilinear ? 'bilinear' : 'catmull';
          const sEffBloom = bloomActive ? bloomLevels : 0;
          const sChildBlend = (sChildActive && sphereZoomGL && typeof sphereZoomGL.blendWeight === 'function')
            ? sphereZoomGL.blendWeight()
            : 0;
          const sDyeRes = 2 * SPHERE_DYE_FACE_RES;
          const sSimRes = sg.simFaceRes || SPHERE_SIM_FACE_RES;
          const sSimPpt = fidelityGridS.worstPpt * (sDyeRes / Math.max(32, sSimRes));
          if (renderCount >= 2 && prevRenderInfo.domainSeq === domainSeq) {
            const prevArea = prevRenderInfo.wPx * prevRenderInfo.hPx;
            const curArea = wPx * hPx;
            if (prevArea > 0 && prevRenderInfo.W === W && prevRenderInfo.H === H && Math.max(curArea / prevArea, prevArea / curArea) >= 1.20) {
              pendingTransitions.push({
                kind: 'render-res',
                fromPx: `${prevRenderInfo.wPx}x${prevRenderInfo.hPx}`,
                toPx: `${wPx}x${hPx}`,
                areaRatio: +(curArea / prevArea).toFixed(2),
                tier: tierR,
                abrupt: false,
              });
            }
            if ((prevRenderInfo.displayFilter && prevRenderInfo.displayFilter !== sFilterName)
              || (prevRenderInfo.bloomLevels && prevRenderInfo.bloomLevels !== sEffBloom)) {
              pendingTransitions.push({
                kind: 'quality-switch',
                fromTier: prevRenderInfo.tier,
                toTier: tierR,
                fromFilter: prevRenderInfo.displayFilter,
                toFilter: sFilterName,
                fromBloom: prevRenderInfo.bloomLevels,
                toBloom: sEffBloom,
                abrupt: false,
              });
            }
            if (!prevRenderInfo.childActive && sChildActive && !pendingTransitions.some((x) => x && x.kind === 'child-init')) {
              pendingTransitions.push({
                kind: 'child-init',
                tier: tierR,
                prevBlend: +prevRenderInfo.childBlend.toFixed(3),
                toBlend: +sChildBlend.toFixed(3),
                initial: rendersSinceDomain <= 45,
                abrupt: false,
              });
            } else if (prevRenderInfo.childActive && !sChildActive && !pendingTransitions.some((x) => x && x.kind === 'child-drop')) {
              pendingTransitions.push({
                kind: 'child-drop',
                tier: tierR,
                prevBlend: +prevRenderInfo.childBlend.toFixed(3),
                abrupt: false,
              });
            }
          }
          prevRenderInfo.W = W; prevRenderInfo.H = H;
          prevRenderInfo.wPx = wPx; prevRenderInfo.hPx = hPx;
          prevRenderInfo.dyeRes = sDyeRes;
          prevRenderInfo.simRes = sSimRes;
          prevRenderInfo.tier = tierR;
          prevRenderInfo.displayFilter = sFilterName;
          prevRenderInfo.bloomLevels = sEffBloom;
          prevRenderInfo.drsScale = activeDrs;
          prevRenderInfo.childActive = sChildActive;
          prevRenderInfo.childBlend = sChildBlend;
          prevRenderInfo.domainSeq = domainSeq;

          lastFidelityMetrics = {
            ppt: fidelityGridS.worstPpt,
            centerPpt: fidelityGridS.centerPpt,
            worstPpt: fidelityGridS.worstPpt,
            simPpt: sSimPpt,
            simRes: sSimRes,
            dyeRes: sDyeRes,
            drsScale: activeDrs,
            canvasW: wPx,
            canvasH: hPx,
            displayFilter: sFilterName,
            bloomLevels: sEffBloom,
            tier: tierR,
            childActive: sChildActive,
            childSpan: sChildActive ? 2 * sphereZoomGL.halfR() : 0,
            childBlend: sChildBlend,
            wPx,
            hPx,
            source: 'fluid-s',
          };
          curVpW = wPx;
          curVpH = hPx;
          lastWrittenFbo = null;
          lastWrittenIsFloat = false;
          return ok;
        }

        lastSceneTex = null;
        const bindHypChildDisplay = (u, hypOn = false) => {
          if (!u) return;
          if (hypOn && hypZoomGL && hypZoomGL.isActive()) {
            const hr = hypZoomGL.halfR();
            const bw = hypZoomGL.blendWeight();
            if (u.uHypChildDye !== undefined && u.uHypChildDye !== null) {
              gl.uniform1i(u.uHypChildDye, hypZoomGL.dyeTex().attach(6));
            }
            if (u.uHypChildParams !== undefined && u.uHypChildParams !== null) {
              gl.uniform2f(u.uHypChildParams, hr > 0 ? 0.5 / hr : 0, bw);
            }
            if (u.uHypChildDyeRes !== undefined && u.uHypChildDyeRes !== null) {
              gl.uniform1f(u.uHypChildDyeRes, hypZoomGL.dyeRes);
            }
            if (u.uHypChildInvC !== undefined && u.uHypChildInvC !== null) {
              const invC = typeof hypZoomGL.childInvC === 'function' ? hypZoomGL.childInvC() : [1, 0, 0, 0, 1, 0, 0, 0, 1];
              gl.uniformMatrix3fv(u.uHypChildInvC, false, toColMajor3(invC, mat3Scratch));
            }
          } else {
            if (u.uHypChildDye !== undefined && u.uHypChildDye !== null) gl.uniform1i(u.uHypChildDye, 0);
            if (u.uHypChildParams !== undefined && u.uHypChildParams !== null) gl.uniform2f(u.uHypChildParams, 0, 0);
            if (u.uHypChildDyeRes !== undefined && u.uHypChildDyeRes !== null) gl.uniform1f(u.uHypChildDyeRes, 0);
            if (u.uHypChildInvC !== undefined && u.uHypChildInvC !== null) {
              gl.uniformMatrix3fv(u.uHypChildInvC, false, toColMajor3([1, 0, 0, 0, 1, 0, 0, 0, 1], mat3Scratch));
            }
          }
        };

        const hasCusps = kindNow === 'H' && !!(cuspGL && cuspGL.count() > 0);
        const bindCuspDisplay = (u, show = true) => {
          if (hasCusps && show) {
            cuspGL.bindForDisplay(u, 0);
          } else {
            if (u.uCuspCount !== undefined && u.uCuspCount !== null) gl.uniform1i(u.uCuspCount, 0);
            for (const name of ['uCuspDye0', 'uCuspDye1', 'uCuspDye2', 'uCuspDye3']) {
              if (u[name] !== undefined && u[name] !== null) gl.uniform1i(u[name], 0);
            }
          }
        };

        const bindEuclidChartUniforms = (u) => {
          if (!u) return;
          if (u.uEuclidChart !== undefined && u.uEuclidChart !== null) {
            gl.uniform1i(u.uEuclidChart, euclidChartId);
          }
          if (u.uRpx !== undefined && u.uRpx !== null) gl.uniform1f(u.uRpx, Ge ? Ge.Rpx : Rpx);
          if (u.uDpr !== undefined && u.uDpr !== null) gl.uniform1f(u.uDpr, curDpr);
          if (u.uCenter !== undefined && u.uCenter !== null) gl.uniform2f(u.uCenter, Ge ? Ge.cx : cx, Ge ? Ge.cy : cy);
          if (u.uEuclidParam !== undefined && u.uEuclidParam !== null && Ge) {
            if (euclidChartId === 1) gl.uniform4f(u.uEuclidParam, Ge.projR, 0, 0, 0);
            else if (euclidChartId === 2) gl.uniform4f(u.uEuclidParam, Ge.stereoR, 0, 0, 0);
            else if (euclidChartId === 3) gl.uniform4f(u.uEuclidParam, Ge.ringKappa, Ge.ringMid, 0, 0);
            else if (euclidChartId === 4) gl.uniform4f(u.uEuclidParam, Ge.lpScale, Ge.lpLogCenter, 0, 0);
            else gl.uniform4f(u.uEuclidParam, 0, 0, 0, 0);
          }
          if (u.uRiemannT !== undefined && u.uRiemannT !== null) {
            mat3Scratch.set((Ge && Ge.riemannView) || defaultRiemannView(subtypeE || 'wallpaper'));
            gl.uniformMatrix3fv(u.uRiemannT, false, mat3Scratch);
          }
          if (u.uRiemannTPrev !== undefined && u.uRiemannTPrev !== null) {
            const rvPrev = (shut && before && Array.isArray(before.riemannView) && before.riemannView.length === 9)
              ? before.riemannView
              : ((Ge && Ge.riemannView) || defaultRiemannView(subtypeE || 'wallpaper'));
            mat3Scratch.set(rvPrev);
            gl.uniformMatrix3fv(u.uRiemannTPrev, false, mat3Scratch);
          }
          if (u.uLpPanYPrev !== undefined && u.uLpPanYPrev !== null) {
            const lpCenterCur = Ge ? Ge.lpLogCenter : 0;
            const lpCenterPrev = (Ge && shut && before && Number.isFinite(before.lpPanY))
              ? Ge.lpLogR0 + clampLpPanY(before.lpPanY)
              : lpCenterCur;
            gl.uniform1f(u.uLpPanYPrev, lpCenterPrev);
          }
        };

        if (!flag('fluid.fastDisplay')) {
          ensureDisplayP();
          const bp = flag('fluid.bloom') ? ensureBloomPass() : null;
          const bloomActive = !!(bp && bp.beginScene(wPx, hPx));
          if (!bloomActive) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            if (curVpW !== wPx || curVpH !== hPx) {
              gl.viewport(0, 0, wPx, hPx);
              curVpW = wPx;
              curVpH = hPx;
            }
          } else {
            curVpW = 0;
            curVpH = 0;
          }
          if (kindNow === 'E' && (currentDomain.frieze || euclidChartId !== 0)) {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }
          gl.useProgram(displayP.prog);
          gl.uniform1i(displayP.u.uDye, shownDye().attach(0));
          setDomainModeUniforms(displayP.u);
          gl.uniform1i(displayP.u.uDyeRes, DYE_RES);
          gl.uniform1i(displayP.u.uChart, G.chartId);
          gl.uniform4f(displayP.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
          gl.uniform2f(displayP.u.uCenter, cx, cy);
          gl.uniform1f(displayP.u.uRpx, Rpx);
          gl.uniform1f(displayP.u.uDpr, curDpr);
          gl.uniform2f(displayP.u.uSize, W, H);
          gl.uniform2f(displayP.u.uInvPxScale, W / wPx, H / hPx);
          gl.uniform1f(displayP.u.uDark, dark ? 1.0 : 0.0);
          if (displayP.u.uFilter !== undefined && displayP.u.uFilter !== null) {
            gl.uniform1i(displayP.u.uFilter, useBilinear);
          }
          gl.uniform1i(displayP.u.uTaps, nTaps);
          gl.uniform1f(displayP.u.uOpen, shutOpen);
          gl.uniform1f(displayP.u.uTurn, turnVal);

          if (kindNow === 'E') {
            const Vi = (picToDom && picToDom.Vi) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
            bindEuclidChartUniforms(displayP.u);
            gl.uniform1f(displayP.u.uScaleE, scaleE);
            gl.uniform4f(displayP.u.uVi0, Vi[0], Vi[1], Vi[2], 0);
            gl.uniform4f(displayP.u.uVi1, Vi[3], Vi[4], Vi[5], 0);
            if (shut) {
              const Vp = before.Vi || Vi;
              gl.uniform4f(displayP.u.uVi0p, Vp[0], Vp[1], Vp[2], 0);
              gl.uniform4f(displayP.u.uVi1p, Vp[3], Vp[4], Vp[5], 0);
            }
          } else if (kindNow === 'S') {
            const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
            const V = (picToDom && picToDom.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
            const Vt = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];
            gl.uniform1i(displayP.u.uSphereChart, Gs.chartId);
            gl.uniform1f(displayP.u.uSphereScale, Gs.S);
            gl.uniform2f(displayP.u.uPeircePan, Gs.ox, Gs.oy);
            gl.uniformMatrix3fv(displayP.u.uPicToDom, false, toColMajor3(Vt, mat3Scratch));
            if (shut) {
              const B = before.view;
              gl.uniformMatrix3fv(displayP.u.uPicToDomPrev, false, toColMajor3([B[0], B[3], B[6], B[1], B[4], B[7], B[2], B[5], B[8]], mat3Scratch));
              const bp = before.peircePan || [Gs.ox, Gs.oy];
              let dux = bp[0] - Gs.ox, duy = bp[1] - Gs.oy;
              if (dux > PEIRCE_TILE) dux -= PEIRCE_PERIOD; else if (dux < -PEIRCE_TILE) dux += PEIRCE_PERIOD;
              if (duy > PEIRCE_TILE) duy -= PEIRCE_PERIOD; else if (duy < -PEIRCE_TILE) duy += PEIRCE_PERIOD;
              gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox + dux, Gs.oy + duy);
            } else {
              gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox, Gs.oy);
            }
          } else {
            const M = (picToDom && picToDom.M) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
            const wallCount = Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0);
            gl.uniformMatrix3fv(displayP.u.uPicToDom, false, toColMajor3(M, mat3Scratch));
            if (shut) gl.uniformMatrix3fv(displayP.u.uPicToDomPrev, false, toColMajor3(before.M, mat3Scratch));
            gl.uniform1i(displayP.u.uWallCount, wallCount);
            gl.uniform1i(displayP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
          }

          if (kindNow === 'H' && hasCusps && cuspCadenceR === 'zoom') {
            const M = (picToDom && picToDom.M) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
            updateCuspVisibility(currentDomain, G, cx, cy, Rpx, W, H, M);
          }
          const showCuspsFallback = hasCusps && cuspCadenceR !== 'off' && (cuspCadenceR !== 'zoom' || anyCuspZoomed());
          bindCuspDisplay(displayP.u, showCuspsFallback);

          gl.bindVertexArray(emptyVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          if (bloomActive) {
            bp.endAndComposite({ dark, wPx, hPx });
            curVpW = 0;
            curVpH = 0;
            lastSceneTex = bp.sceneTex();
          }
          gl.bindVertexArray(null);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, null);
          lastWrittenFbo = null;
          lastWrittenIsFloat = false;
          return true;
        }

        const COS_PI_12 = 0.9659258262890683;
        const setMeshUniforms = (u, meshMode, meshR, meshYMax) => {
          gl.uniform1i(u.uMeshMode, meshMode);
          gl.uniform2f(u.uCenter, cx, cy);
          gl.uniform2f(u.uSize, W, H);
          if (u.uMeshR !== undefined && u.uMeshR !== null) gl.uniform1f(u.uMeshR, meshR);
          if (u.uMeshYMax !== undefined && u.uMeshYMax !== null) gl.uniform1f(u.uMeshYMax, meshYMax);
        };

        let fidelityPpt = 1.0;
        let fidelityCenterPpt = 1.0;
        let fidelityWorstPpt = 1.0;
        let fidelityChildActive = false;
        let fidelityChildSpan = 0;
        let bloomActive = false;
        let bloomPassRef = null;

        if (kindNow === 'E') {
          const Vi = (picToDom && picToDom.Vi) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
          const lowTierE = readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
          const eMax = Math.max(
            Math.hypot(currentDomain.e1[0], currentDomain.e1[1]),
            Math.hypot(currentDomain.e2[0], currentDomain.e2[1])
          );
          const camX = Vi[2];
          const camY = Vi[5];
          const rotated = Math.abs(Vi[1]) > 0.05;
          const wantSpan = euclidChartId === 0
            ? (rotated ? Math.hypot(W, H) * 1.06 : Math.max(W, H) * 1.12) / Math.max(1e-4, scaleE)
            : Math.max(0.25, Math.min(eMax * 0.92, (0.75 * Math.hypot(W, H)) / Math.max(1e-4, Ge ? Ge.originScale : scaleE)));
          const parentGridE = computeViewportPptGrid(currentDomain, chart, {
            W,
            H,
            zoom,
            dpr: curDpr,
            dyeRes: DYE_RES,
            cx,
            cy,
            Rpx,
            scaleE,
            subtype: subtypeE,
            cellScale: args.cellScale || 1,
            riemannView: args.riemannView,
            lpPanY: args.lpPanY || 0,
            Vi,
          });
          const canChildE = euclidChartId !== 0 || zoom > 1.25 || wantSpan < eMax * 0.92;
          const canStayChildE = euclidChartId !== 0 || zoom > 1.12 || wantSpan < eMax * 1.04;
          const zoomWasActive = !!(zoomGL && zoomGL.isActive());
          const wantChildE = !lowTierE && canChildE && (zoom > 1.25 || parentGridE.worstPpt > CHILD_PPT_THRESHOLD || (euclidChartId === 0 && currentDomain.rosette && wantSpan < eMax * 0.92));
          let zoomChildOn = false;
          if (wantChildE || (!lowTierE && zoomWasActive && canStayChildE)) {
            const needChild = zoomGL || canChildE;
            const zgReady = !!(zoomGL && (zoomGL.isReady() || (hasParallelCompile && zoomGL.pollReady())));
            const deferColdChildE = !zgReady && (zooming || ((isPhone || isTouch) && (renderCount < 6 || activeMovingTouch || shut || (isPhone && (renderCount & 1) === 1))));
            if (deferColdChildE) {
              // Hold cold zoom child FBO creation/reseeds steady during active pinch/wheel zoom.
              // If KHR_parallel_shader_compile is available, start compiling the 9 child shaders off the main thread.
              if (needChild && !zoomGL && hasParallelCompile && !(isPhone || isTouch)) {
                ensureZoomGL();
              }
              lastViewE = null;
              if (zoomGL && zoomGL.isActive()) {
                const rc = zoomGL.rect();
                const halfS = 0.5 * rc.span;
                zoomChildOn = rc.span > 0
                  && wantSpan <= rc.span * 0.98
                  && Math.abs(camX - (rc.originX + halfS)) + 0.5 * wantSpan <= halfS
                  && Math.abs(camY - (rc.originY + halfS)) + 0.5 * wantSpan <= halfS;
              }
            } else {
              lastViewE = { camX, camY, wantSpan, zoom, forceFadeOut: false };
              if (needChild) {
                const zg = zoomGL || ensureZoomGL({ staggered: isPhone || isTouch });
                if (zg) {
                  if (!zg.isReady()) {
                    if (hasParallelCompile && !isPhone && !isTouch) zg.pollReady();
                    else zg.warmStep(1);
                  }
                  if (zg.isReady()) {
                    if (renderCount >= 6 && !shut && !activeMovingTouch && !zooming && typeof zg.isSplatReady === 'function' && !zg.isSplatReady()) {
                      zg.warmStep(1);
                    }
                    zoomChildOn = zg.syncWindow(currentDomain, {
                      camX,
                      camY,
                      wantSpan,
                      zoom,
                      parentVelTex: velFbo.read,
                      parentDyeTex: shownDye(),
                      parentDyeRes: DYE_RES,
                      simTime,
                      dt: lastStepDt,
                    });
                    const tr = typeof zg.didTransition === 'function' ? zg.didTransition() : null;
                    if (tr) pendingTransitions.push(tr);
                    curVpW = 0;
                    curVpH = 0;
                  }
                }
              }
            }
          } else {
            if (zoomGL && zoomGL.isActive()) {
              lastViewE = { camX, camY, wantSpan, zoom, forceFadeOut: true };
              zoomChildOn = zoomGL.syncWindow(currentDomain, {
                camX,
                camY,
                wantSpan,
                zoom,
                parentVelTex: velFbo.read,
                parentDyeTex: shownDye(),
                parentDyeRes: DYE_RES,
                simTime,
                dt: lastStepDt,
                forceFadeOut: true,
              });
              const tr = typeof zoomGL.didTransition === 'function' ? zoomGL.didTransition() : null;
              if (tr) pendingTransitions.push(tr);
              curVpW = 0;
              curVpH = 0;
            } else {
              lastViewE = null;
            }
            if (!lowTierE && renderCount >= 6 && !zooming && !shut && !activeMovingTouch && (!isPhone || (renderCount & 1) === 0)) {
              const zg = zoomGL || ensureZoomGL({ staggered: true });
              if (zg && (!zg.isReady() || (typeof zg.isSplatReady === 'function' && !zg.isSplatReady()))) zg.warmStep(1);
            }
          }
          bloomPassRef = flag('fluid.bloom') ? ensureBloomPass() : null;
          bloomActive = !!(bloomPassRef && bloomPassRef.beginScene(wPx, hPx));
          if (!bloomActive) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            if (curVpW !== wPx || curVpH !== hPx) {
              gl.viewport(0, 0, wPx, hPx);
              curVpW = wPx;
              curVpH = hPx;
            }
            if (currentDomain.frieze || euclidChartId !== 0) {
              gl.clearColor(0, 0, 0, 0);
              gl.clear(gl.COLOR_BUFFER_BIT);
            }
          } else {
            curVpW = 0;
            curVpH = 0;
          }
          const invE = currentDomain.inv;
          const invPxX = W / wPx;
          const invPxY = H / hPx;
          const sx = invPxX / scaleE;
          const ox = -cx / scaleE;
          const sy = invPxY / scaleE;
          const oy = (cy - H) / scaleE;
          const ax = invE[0] * Vi[0] + invE[1] * Vi[3];
          const ay = invE[0] * Vi[1] + invE[1] * Vi[4];
          const at = invE[0] * Vi[2] + invE[1] * Vi[5];
          const bx = invE[2] * Vi[0] + invE[3] * Vi[3];
          const by = invE[2] * Vi[1] + invE[3] * Vi[4];
          const bt = invE[2] * Vi[2] + invE[3] * Vi[5];
          const skipSymFold = !!(flag('fluid.fusePasses') && !currentDomain.frieze);
          gl.useProgram(displayEP.prog);
          setMeshUniforms(displayEP.u, 0, 0, H);
          bindEuclidChartUniforms(displayEP.u);
          gl.uniform1i(displayEP.u.uDye, shownDye().attach(0));
          setDomainModeUniforms(displayEP.u, skipSymFold);
          gl.uniform1i(displayEP.u.uDyeRes, DYE_RES);
          gl.uniform2f(displayEP.u.uInvPxScale, invPxX, invPxY);
          gl.uniform1f(displayEP.u.uDark, dark ? 1.0 : 0.0);
          gl.uniform1i(displayEP.u.uFilter, shutFilter);
          if (displayEP.u.uSimTime !== undefined && displayEP.u.uSimTime !== null) gl.uniform1f(displayEP.u.uSimTime, simTime);
          gl.uniform1f(displayEP.u.uScaleE, scaleE);
          gl.uniform4f(displayEP.u.uVi0, Vi[0], Vi[1], Vi[2], 0);
          gl.uniform4f(displayEP.u.uVi1, Vi[3], Vi[4], Vi[5], 0);
          gl.uniform1i(displayEP.u.uTaps, nTaps);
          gl.uniform1f(displayEP.u.uOpen, shutOpen);
          gl.uniform1f(displayEP.u.uTurn, turnVal);
          if (displayEP.u.uScreenToUvX !== undefined && displayEP.u.uScreenToUvX !== null) {
            gl.uniform3f(displayEP.u.uScreenToUvX, ax * sx, ay * sy, ax * ox + ay * oy + at);
          }
          if (displayEP.u.uScreenToUvY !== undefined && displayEP.u.uScreenToUvY !== null) {
            gl.uniform3f(displayEP.u.uScreenToUvY, bx * sx, by * sy, bx * ox + by * oy + bt + (currentDomain.frieze ? 0.5 : 0.0));
          }
          if (shut) {
            const Vp = before.Vi || Vi;
            gl.uniform4f(displayEP.u.uVi0p, Vp[0], Vp[1], Vp[2], 0);
            gl.uniform4f(displayEP.u.uVi1p, Vp[3], Vp[4], Vp[5], 0);
            const axp = invE[0] * Vp[0] + invE[1] * Vp[3];
            const ayp = invE[0] * Vp[1] + invE[1] * Vp[4];
            const atp = invE[0] * Vp[2] + invE[1] * Vp[5];
            const bxp = invE[2] * Vp[0] + invE[3] * Vp[3];
            const byp = invE[2] * Vp[1] + invE[3] * Vp[4];
            const btp = invE[2] * Vp[2] + invE[3] * Vp[5];
            if (displayEP.u.uScreenToUvXp !== undefined && displayEP.u.uScreenToUvXp !== null) {
              gl.uniform3f(displayEP.u.uScreenToUvXp, axp * sx, ayp * sy, axp * ox + ayp * oy + atp);
            }
            if (displayEP.u.uScreenToUvYp !== undefined && displayEP.u.uScreenToUvYp !== null) {
              gl.uniform3f(displayEP.u.uScreenToUvYp, bxp * sx, byp * sy, bxp * ox + byp * oy + btp + (currentDomain.frieze ? 0.5 : 0.0));
            }
          }
          if (displayEP.u.uSkipSymFold !== undefined && displayEP.u.uSkipSymFold !== null) {
            gl.uniform1i(displayEP.u.uSkipSymFold, skipSymFold ? 1 : 0);
          }
          if (displayEP.u.uChildRect !== undefined && displayEP.u.uChildRect !== null) {
            if (zoomChildOn && zoomGL && zoomGL.isActive()) {
              const rc = zoomGL.rect();
              gl.uniform1i(displayEP.u.uChildDye, zoomGL.dyeTex().attach(1));
              gl.uniform4f(displayEP.u.uChildRect, rc.originX, rc.originY, rc.invSpan, zoomGL.blendWeight());
              gl.uniform1f(displayEP.u.uChildDyeRes, zoomGL.dyeRes);
            } else {
              gl.uniform1i(displayEP.u.uChildDye, 0);
              gl.uniform4f(displayEP.u.uChildRect, 0, 0, 0, 0);
              gl.uniform1f(displayEP.u.uChildDyeRes, 0);
            }
          }
          gl.bindVertexArray(emptyVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          const eChildBlendRaw = (zoomChildOn && zoomGL && zoomGL.isActive()) ? zoomGL.blendWeight() : 0;
          const eChildActive = !!(zoomChildOn && zoomGL && zoomGL.isActive()
            && (prevRenderInfo.childActive ? eChildBlendRaw > 0.02 : eChildBlendRaw > 0.15));
          const fidelityGridE = eChildActive
            ? computeViewportPptGrid(currentDomain, chart, {
                W,
                H,
                zoom,
                dpr: curDpr,
                dyeRes: DYE_RES,
                cx,
                cy,
                Rpx,
                scaleE,
                subtype: subtypeE,
                cellScale: args.cellScale || 1,
                riemannView: args.riemannView,
                lpPanY: args.lpPanY || 0,
                Vi,
                euclidChild: {
                  active: true,
                  ...zoomGL.rect(),
                  dyeRes: zoomGL.dyeRes,
                  blendWeight: zoomGL.blendWeight(),
                },
              })
            : parentGridE;
          fidelityChildActive = eChildActive;
          fidelityChildSpan = eChildActive ? zoomGL.rect().span : 0;
          fidelityCenterPpt = fidelityGridE.centerPpt;
          fidelityWorstPpt = fidelityGridE.worstPpt;
          fidelityPpt = fidelityWorstPpt;
        } else if (kindNow === 'S') {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          if (curVpW !== wPx || curVpH !== hPx) {
            gl.viewport(0, 0, wPx, hPx);
            curVpW = wPx;
            curVpH = hPx;
          }
          const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
          if (Gs.chartId === 0) {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }
          const V = (picToDom && picToDom.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
          mat3Scratch.set(V);
          const meshR = (Rpx + 3.0 / curDpr) / COS_PI_12;
          ensureDisplaySP();
          gl.useProgram(displaySP.prog);
          setMeshUniforms(displaySP.u, Gs.chartId === 0 ? 1 : 0, meshR, H);
          gl.uniform1i(displaySP.u.uDye, dyeFbo.read.attach(0));
          gl.uniform1i(displaySP.u.uDyeRes, DYE_RES);
          gl.uniform1i(displaySP.u.uSphereChart, Gs.chartId);
          gl.uniform1f(displaySP.u.uSphereScale, Gs.S);
          gl.uniform2f(displaySP.u.uPeircePan, Gs.ox, Gs.oy);
          gl.uniform1f(displaySP.u.uRpx, Rpx);
          gl.uniform1f(displaySP.u.uDpr, curDpr);
          gl.uniform2f(displaySP.u.uInvPxScale, W / wPx, H / hPx);
          gl.uniformMatrix3fv(displaySP.u.uPicToDom, false, mat3Scratch);
          gl.uniform1i(displaySP.u.uTaps, nTaps);
          gl.uniform1f(displaySP.u.uOpen, shutOpen);
          gl.uniform1f(displaySP.u.uTurn, turnVal);
          if (shut) {
            mat3Scratch.set(before.view);
            gl.uniformMatrix3fv(displaySP.u.uPicToDomPrev, false, mat3Scratch);
            const bp = before.peircePan || [Gs.ox, Gs.oy];
            let dux = bp[0] - Gs.ox, duy = bp[1] - Gs.oy;
            if (dux > PEIRCE_TILE) dux -= PEIRCE_PERIOD; else if (dux < -PEIRCE_TILE) dux += PEIRCE_PERIOD;
            if (duy > PEIRCE_TILE) duy -= PEIRCE_PERIOD; else if (duy < -PEIRCE_TILE) duy += PEIRCE_PERIOD;
            gl.uniform2f(displaySP.u.uPeircePanPrev, Gs.ox + dux, Gs.oy + duy);
          } else {
            gl.uniform2f(displaySP.u.uPeircePanPrev, Gs.ox, Gs.oy);
          }
          gl.uniform1f(displaySP.u.uDark, dark ? 1.0 : 0.0);
          gl.uniform1i(displaySP.u.uFilter, shutFilter);
          if (displaySP.u.uSimTime !== undefined && displaySP.u.uSimTime !== null) gl.uniform1f(displaySP.u.uSimTime, simTime);
          gl.bindVertexArray(emptyVao);
          gl.drawArrays(gl.TRIANGLES, 0, Gs.chartId === 0 ? 30 : 3);
        } else {
          const M = (picToDom && picToDom.M) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
          const wallCount = Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0);
          const lowTierH = readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
          const maxDH = Math.max(domHx, domHy);
          let hypPlan = computeHypChildPlan(chart, { W, H, uhpAngle, zoom, G });
          if (G.chartId === 1) {
            const vBot = Math.max(0.04, (G.y0 - H) / Math.max(10, G.S));
            const vTop = Math.max(vBot + 0.25, (G.y0 - 4) / Math.max(10, G.S));
            const vCenter = Math.max(1.0, Math.sqrt(vBot * vTop), (!isPhone && zoom <= 1.25 ? 0.76 : 0.72) * vTop);
            const C = hypMul(hypRot(-G.uhpAngle), hypTy(Math.log(vCenter)));
            const Cinv = hypInv(C);
            const probes = [
              [0.5 * W, 6],
              [0.02 * W, 6],
              [0.98 * W, 6],
              [0.02 * W, 0.35 * H],
              [0.98 * W, 0.35 * H],
              ...(!isPhone && zoom <= 1.25 ? [[0.02 * W, 0.50 * H], [0.98 * W, 0.50 * H]] : []),
              [0.5 * W, Math.min(H - 6, G.y0 - 6)],
            ];
            let maxCoord = 0.22;
            for (let i = 0; i < probes.length; i++) {
              const unp = unprojectHyp(G, probes[i][0], probes[i][1]);
              if (!unp) continue;
              const vPt = (G.y0 - probes[i][1]) / Math.max(10, G.S);
              if (vPt < 0.25 * vCenter) continue;
              const qL = applyMat3H(Cinv, unp.p);
              qL[2] = Math.hypot(1, qL[0], qL[1]);
              const zL = hypToDisc(qL);
              const m = Math.max(Math.abs(zL[0]), Math.abs(zL[1]));
              if (m > maxCoord) maxCoord = m;
            }
            const wantHalfR = Math.max(0.015, Math.min(0.92, maxCoord * 1.05));
            hypPlan = { C, Cinv, wantHalfR, vCenter, discPxScale: 2 * G.S * vCenter };
          }
          const wantHalfR = hypPlan.wantHalfR;
          const parentGridH = computeViewportPptGrid(currentDomain, chart, {
            W,
            H,
            zoom,
            uhpAngle,
            dpr: curDpr,
            dyeRes: DYE_RES,
            M,
            maxFoldSteps: MAX_FOLD_STEPS,
          });
          const parentPhysPptH = parentGridH.worstPpt;
          const hypFlagOn = !!flag('fluid.hypZoom');
          const hypWasActive = !!(hypZoomGL && hypZoomGL.isActive());
          const wantHypEnter = !lowTierH && hypFlagOn && (zoom > 1.25 || maxDH >= 0.90 || parentGridH.worstPpt > CHILD_PPT_THRESHOLD);
          let hypChildOn = false;
          if (wantHypEnter || (hypFlagOn && !lowTierH && hypWasActive)) {
            const hzgReady = !!(hypZoomGL && (hypZoomGL.isReady() || (hasParallelCompile && hypZoomGL.pollReady())));
            const deferColdChildH = !hzgReady && (zooming || ((isPhone || isTouch) && (renderCount < 6 || activeMovingTouch || shut || (isPhone && (renderCount & 1) === 1))));
            if (deferColdChildH) {
              if (!hypZoomGL && hasParallelCompile && !(isPhone || isTouch)) {
                ensureHypZoomGL();
              }
              lastViewH = null;
              hypChildOn = !!(hypZoomGL && hypZoomGL.isActive());
            } else {
              lastViewH = {
                M,
                C: hypPlan.C,
                Cinv: hypPlan.Cinv,
                wantHalfR,
                zoom,
                parentPhysPpt: Math.max(parentPhysPptH, maxDH >= 0.90 ? 2.0 : 0),
              };
              const hzg = hypZoomGL || ensureHypZoomGL({ staggered: isPhone || isTouch });
              if (hzg) {
                if (!hzg.isReady()) hzg.warmStep(1);
                if (hzg.isReady()) {
                  if (renderCount >= 6 && !shut && !activeMovingTouch && !zooming && typeof hzg.isSplatReady === 'function' && !hzg.isSplatReady()) {
                    hzg.warmStep(1);
                  }
                  hypChildOn = hzg.syncWindow(currentDomain, {
                    M,
                    C: hypPlan.C,
                    Cinv: hypPlan.Cinv,
                    wantHalfR,
                    zoom,
                    parentPpt: lastViewH.parentPhysPpt,
                    parentVelTex: velFbo.read,
                    parentDyeTex: shownDye(),
                    parentDyeRes: DYE_RES,
                    simTime,
                    dt: lastStepDt,
                  });
                  const tr = typeof hzg.didTransition === 'function' ? hzg.didTransition() : null;
                  if (tr) pendingTransitions.push(tr);
                  curVpW = 0;
                  curVpH = 0;
                }
              }
            }
          } else {
            if (hypZoomGL && hypZoomGL.isActive()) {
              if (!hypFlagOn) {
                lastViewH = null;
                const prevBlend = typeof hypZoomGL.blendWeight === 'function' ? hypZoomGL.blendWeight() : 0;
                if (prevBlend > 0.15) {
                  pendingTransitions.push({
                    kind: 'child-drop',
                    prevBlend: +prevBlend.toFixed(3),
                    tier: tierR,
                    abrupt: prevBlend >= 0.45 && lowTierH,
                    score: Math.min(0.95, 0.35 + prevBlend * 0.4),
                  });
                }
                hypZoomGL.invalidate();
              } else {
                lastViewH = {
                  M,
                  C: hypPlan.C,
                  Cinv: hypPlan.Cinv,
                  wantHalfR,
                  zoom: 1.0,
                  parentPhysPpt: 0,
                };
                hypChildOn = hypZoomGL.syncWindow(currentDomain, {
                  M,
                  C: hypPlan.C,
                  Cinv: hypPlan.Cinv,
                  wantHalfR,
                  zoom: 1.0,
                  parentPpt: 0,
                  parentVelTex: velFbo.read,
                  parentDyeTex: shownDye(),
                  parentDyeRes: DYE_RES,
                  simTime,
                  dt: lastStepDt,
                });
                const tr = typeof hypZoomGL.didTransition === 'function' ? hypZoomGL.didTransition() : null;
                if (tr) pendingTransitions.push(tr);
                curVpW = 0;
                curVpH = 0;
              }
            } else {
              lastViewH = null;
            }
            if (!lowTierH && hypFlagOn && renderCount >= 6 && !zooming && !shut && !activeMovingTouch && (!isPhone || (renderCount & 1) === 0)) {
              const hzg = hypZoomGL || ensureHypZoomGL({ staggered: true });
              if (hzg && (!hzg.isReady() || (typeof hzg.isSplatReady === 'function' && !hzg.isSplatReady()))) hzg.warmStep(1);
            }
          }
          const isUhp = G.chartId === 1;
          const meshMode = isUhp ? 2 : 1;
          const meshR = isUhp ? 0 : (Rpx + 3.0 / curDpr) / COS_PI_12;
          const meshYMax = isUhp ? Math.max(0, Math.min(H, G.y0 + 3.0 / curDpr)) : H;
          const drawVerts = isUhp ? 6 : 30;

          // Check whether hyperbolic screen->domain folding map is identical to previous frame
          const sameKey = !shut &&
            staticUvKey[0] === domainSeq &&
            staticUvKey[1] === wPx && staticUvKey[2] === hPx &&
            staticUvKey[3] === W && staticUvKey[4] === H &&
            staticUvKey[5] === G.chartId &&
            staticUvKey[6] === G.y0 && staticUvKey[7] === G.S &&
            staticUvKey[8] === G.cosA && staticUvKey[9] === G.sinA &&
            staticUvKey[10] === cx && staticUvKey[11] === cy && staticUvKey[12] === Rpx &&
            staticUvKey[13] === M[0] && staticUvKey[14] === M[1] && staticUvKey[15] === M[2] &&
            staticUvKey[16] === M[3] && staticUvKey[17] === M[4] && staticUvKey[18] === M[5] &&
            staticUvKey[19] === M[6] && staticUvKey[20] === M[7] && staticUvKey[21] === M[8];
          if (sameKey) {
            staticUvStreak++;
          } else {
            staticUvKey[0] = domainSeq;
            staticUvKey[1] = wPx; staticUvKey[2] = hPx;
            staticUvKey[3] = W; staticUvKey[4] = H;
            staticUvKey[5] = G.chartId;
            staticUvKey[6] = G.y0; staticUvKey[7] = G.S;
            staticUvKey[8] = G.cosA; staticUvKey[9] = G.sinA;
            staticUvKey[10] = cx; staticUvKey[11] = cy; staticUvKey[12] = Rpx;
            staticUvKey[13] = M[0]; staticUvKey[14] = M[1]; staticUvKey[15] = M[2];
            staticUvKey[16] = M[3]; staticUvKey[17] = M[4]; staticUvKey[18] = M[5];
            staticUvKey[19] = M[6]; staticUvKey[20] = M[7]; staticUvKey[21] = M[8];
            staticUvStreak = 0;
            staticUvValid = false;
          }

          if (hasCusps && (!sameKey || !cuspVisValid)) {
            updateCuspVisibility(currentDomain, G, cx, cy, Rpx, W, H, M);
          }
          const showCusps = hasCusps && cuspCadenceR !== 'off' && (cuspCadenceR !== 'zoom' || anyCuspZoomed());
          let anyCuspVis = false;
          if (showCusps) {
            if (!cuspVisValid) {
              anyCuspVis = true;
            } else {
              const nC = Math.min(4, cuspGL.count());
              for (let ci = 0; ci < nC; ci++) {
                if (cuspVisMaxS[ci] > 0.55) { anyCuspVis = true; break; }
              }
            }
          }
          const needCuspUv = showCusps && !!displayUvCuspFmt;
          const canCacheUv = !showCusps
            ? !!displayUvFmt
            : (needCuspUv || (!anyCuspVis && !!displayUvFmt));
          const activeUvFmt = needCuspUv ? displayUvCuspFmt : displayUvFmt;
          if (displayUvFbo && displayUvFbo.isCusp !== needCuspUv) staticUvValid = false;

          if (!shut && canCacheUv && (staticUvStreak >= 1 || bakedDomainSeq !== domainSeq) && !staticUvValid && (!isUhp || meshYMax > 0)) {
            if (!displayUvFbo || displayUvFbo.w !== wPx || displayUvFbo.h !== hPx || displayUvFbo.isCusp !== needCuspUv) {
              if (displayUvFbo) {
                gl.deleteFramebuffer(displayUvFbo.fbo);
                gl.deleteTexture(displayUvFbo.tex);
              }
              displayUvFbo = createFbo(wPx, hPx, activeUvFmt.internal, activeUvFmt.format, activeUvFmt.type, gl.NEAREST);
              displayUvFbo.isCusp = needCuspUv;
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, displayUvFbo.fbo);
            if (curVpW !== wPx || curVpH !== hPx) {
              gl.viewport(0, 0, wPx, hPx);
              curVpW = wPx;
              curVpH = hPx;
            }
            gl.useProgram(bakeDisplayUvP.prog);
            setMeshUniforms(bakeDisplayUvP.u, meshMode, meshR, meshYMax);
            gl.uniform1i(bakeDisplayUvP.u.uChart, G.chartId);
            gl.uniform4f(bakeDisplayUvP.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
            gl.uniform1f(bakeDisplayUvP.u.uRpx, Rpx);
            gl.uniform1f(bakeDisplayUvP.u.uDpr, curDpr);
            gl.uniform2f(bakeDisplayUvP.u.uInvPxScale, W / wPx, H / hPx);
            gl.uniformMatrix3fv(bakeDisplayUvP.u.uPicToDom, false, toColMajor3(M, mat3Scratch));
            gl.uniform1i(bakeDisplayUvP.u.uWallCount, wallCount);
            gl.uniform1i(bakeDisplayUvP.u.uMaxFoldSteps, MAX_FOLD_STEPS);
            gl.uniform1f(bakeDisplayUvP.u.uInradiusCosh, inradiusCosh);
            gl.uniform2f(bakeDisplayUvP.u.uDomCenter, domCx, domCy);
            gl.uniform2f(bakeDisplayUvP.u.uDomHalf, domHx, domHy);
            if (needCuspUv && typeof cuspGL.bindBakeUniforms === 'function') {
              cuspGL.bindBakeUniforms(bakeDisplayUvP.u);
            } else if (bakeDisplayUvP.u.uCuspCount !== undefined && bakeDisplayUvP.u.uCuspCount !== null) {
              gl.uniform1i(bakeDisplayUvP.u.uCuspCount, 0);
            }
            gl.bindVertexArray(emptyVao);
            gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
            if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
            staticUvValid = true;
            bakedDomainSeq = domainSeq;
            // Pre-allocate full-size shutter FBOs while at rest so the very first fast swipe/turn
            // never stalls deleting and reallocating two full-resolution Retina textures mid-gesture.
            ensureShutFbos(Math.max(64, wPx), Math.max(64, hPx));
          }

          bloomPassRef = flag('fluid.bloom') ? ensureBloomPass() : null;
          bloomActive = !!(bloomPassRef && bloomPassRef.beginScene(wPx, hPx));
          const mainOutFbo = bloomActive ? bloomPassRef.sceneFbo().fbo : null;
          if (!bloomActive) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            if (curVpW !== wPx || curVpH !== hPx) {
              gl.viewport(0, 0, wPx, hPx);
              curVpW = wPx;
              curVpH = hPx;
            }
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          } else {
            curVpW = 0;
            curVpH = 0;
          }

          if (!isUhp || meshYMax > 0) {
            if (!shut && canCacheUv && staticUvValid && displayUvFbo && displayUvFbo.isCusp === needCuspUv) {
              gl.useProgram(displayCachedHP.prog);
              setMeshUniforms(displayCachedHP.u, meshMode, meshR, meshYMax);
              gl.uniform1i(displayCachedHP.u.uDye, shownDye().attach(0));
              if (needCuspUv) {
                bindCuspDisplay(displayCachedHP.u);
              } else {
                if (displayCachedHP.u.uCuspCount !== undefined && displayCachedHP.u.uCuspCount !== null) {
                  gl.uniform1i(displayCachedHP.u.uCuspCount, 0);
                }
                for (const name of ['uCuspDye0', 'uCuspDye1', 'uCuspDye2', 'uCuspDye3']) {
                  if (displayCachedHP.u[name] !== undefined && displayCachedHP.u[name] !== null) {
                    gl.uniform1i(displayCachedHP.u[name], 0);
                  }
                }
              }
              bindHypChildDisplay(displayCachedHP.u, hypChildOn);
              gl.uniform1i(displayCachedHP.u.uDisplayUv, displayUvFbo.attach(5));
              gl.uniform1i(displayCachedHP.u.uChart, G.chartId);
              gl.uniform4f(displayCachedHP.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
              gl.uniform1f(displayCachedHP.u.uRpx, Rpx);
              gl.uniform1f(displayCachedHP.u.uDpr, curDpr);
              gl.uniform2f(displayCachedHP.u.uInvPxScale, W / wPx, H / hPx);
              gl.uniform1f(displayCachedHP.u.uDark, dark ? 1.0 : 0.0);
              gl.uniform1i(displayCachedHP.u.uDyeRes, DYE_RES);
              gl.uniform1i(displayCachedHP.u.uFilter, useBilinear);
              if (displayCachedHP.u.uSimTime !== undefined && displayCachedHP.u.uSimTime !== null) gl.uniform1f(displayCachedHP.u.uSimTime, simTime);
            } else {
              let flowX = null;
              let flowTravelPx = 0;
              if (shut && useFastShutter && before && before.M && M) {
                const Sstep = invO21Mul(M, before.M);
                flowX = genLog(so21StepToPSU(Sstep), 1.0);
                flowTravelPx = G.chartId === 1
                  ? uhpFlowTravelPx(G, W, H, flowX, shutOpen)
                  : psuMaxTravel(flowX, shutOpen) * Rpx;
              }
              const lowBlur = isPhone || tapCap <= 4 || tierR >= 1 || readKnob('fluid.displayFilter') === 'bilinear' || readKnob('fluid.stepRate') === 2;
              // Allocate shutter FBOs at full device baseline (baseShutScale) once at rest and scale the active
              // viewport + uSrcScale during movingTouch (0.75x on tablet, 0.67x on phone) for zero FBO reallocation
              // and smooth restoration at rest without any pixel-intensity discontinuity.
              const baseW = Math.max(64, Math.round(wPx * baseShutScale));
              const baseH = Math.max(64, Math.round(hPx * baseShutScale));
              const shutW = Math.max(64, Math.min(baseW, Math.round(wPx * curShutScale)));
              const shutH = Math.max(64, Math.min(baseH, Math.round(hPx * curShutScale)));
              const canFlowBlur = !!(
                shut && useFastShutter && flowX && flowTravelPx >= 0.35
                && ensureFlowFluidHP() && ensureShutFbos(baseW, baseH)
              );
              if (canFlowBlur) {
                // 1. Render ONE sharp frame (single fold/px) with opaque disc interior into shutSharpFbo.
                gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
                if (curVpW !== shutW || curVpH !== shutH) {
                  gl.viewport(0, 0, shutW, shutH);
                  curVpW = shutW;
                  curVpH = shutH;
                }
                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT);
                const dispH = displayHFastP;
                gl.useProgram(dispH.prog);
                setMeshUniforms(dispH.u, meshMode, meshR, meshYMax);
                gl.uniform1i(dispH.u.uDye, shownDye().attach(0));
                gl.uniform1i(dispH.u.uChart, G.chartId);
                gl.uniform4f(dispH.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
                gl.uniform1f(dispH.u.uRpx, Rpx);
                gl.uniform1f(dispH.u.uDpr, curDpr * (shutW / Math.max(1, wPx)));
                gl.uniform2f(dispH.u.uInvPxScale, W / shutW, H / shutH);
                gl.uniformMatrix3fv(dispH.u.uPicToDom, false, toColMajor3(M, mat3Scratch));
                gl.uniform1i(dispH.u.uTaps, 0);
                gl.uniform1f(dispH.u.uOpen, 0.0);
                gl.uniform1f(dispH.u.uTurn, 0.0);
                gl.uniform1f(dispH.u.uDark, dark ? 1.0 : 0.0);
                gl.uniform1i(dispH.u.uWallCount, wallCount);
                gl.uniform1i(dispH.u.uMaxFoldSteps, MAX_FOLD_STEPS);
                gl.uniform1f(dispH.u.uInradiusCosh, inradiusCosh);
                gl.uniform2f(dispH.u.uDomCenter, domCx, domCy);
                gl.uniform2f(dispH.u.uDomHalf, domHx, domHy);
                gl.uniform1i(dispH.u.uDyeRes, DYE_RES);
                gl.uniform1i(dispH.u.uFilter, shutFilter);
                if (dispH.u.uOpaqueRim !== undefined && dispH.u.uOpaqueRim !== null) gl.uniform1f(dispH.u.uOpaqueRim, 1.0);
                if (dispH.u.uFlowGen !== undefined && dispH.u.uFlowGen !== null) gl.uniform4f(dispH.u.uFlowGen, 0, 0, 0, 0);
                if (dispH.u.uSimTime !== undefined && dispH.u.uSimTime !== null) gl.uniform1f(dispH.u.uSimTime, simTime);
                bindCuspDisplay(dispH.u, showCusps);
                bindHypChildDisplay(dispH.u, hypChildOn);
                gl.bindVertexArray(emptyVao);
                gl.drawArrays(gl.TRIANGLES, 0, drawVerts);

                // 2. Coprime 2-pass exact Lie-group tent blur (PSU(1,1) Disc/Klein, PSL(2,R) UHP).
                const tentT = shutOpen > 1.25 ? 0.5 * shutOpen : shutOpen;
                const tentTravel = flowTravelPx * (tentT / Math.max(1e-6, shutOpen));
                let n1 = 5;
                if (tentTravel >= 60) n1 = lowBlur ? 13 : 20;
                else if (tentTravel >= 18) n1 = lowBlur ? 7 : 11;
                else if (tentTravel >= 9.5) n1 = lowBlur ? 5 : 11;
                else if (tentTravel >= 4) n1 = lowBlur ? 5 : 7;
                const n2 = n1 + 1;
                lastFlowTaps = { n1, n2, total: n1 + n2, tentTravel };
                const fp = flowFluidHP;
                const fu = fp.u;
                const isUhpF = G.chartId === 1;
                const srcScaleX = shutW / baseW;
                const srcScaleY = shutH / baseH;
                gl.useProgram(fp.prog);
                gl.uniform1i(fu.uChart, G.chartId);
                gl.uniform4f(fu.uRect, cx, H - cy, Rpx, 0);
                gl.uniform4f(fu.uUhp, H - G.y0, G.S, G.cosA, G.sinA);
                gl.uniform2f(fu.uCssSize, W, H);
                gl.uniform2f(fu.uDstInv, 1 / shutW, 1 / shutH);
                if (fu.uSrcScale !== undefined && fu.uSrcScale !== null) gl.uniform2f(fu.uSrcScale, srcScaleX, srcScaleY);
                gl.uniform1f(fu.uDpr, curDpr);
                gl.uniform1f(fu.uSrcFlipY, 0.0);

                // Pass 1: [-0.5*T, +0.5*T] -> shutTmpFbo (at shutW x shutH)
                gl.bindFramebuffer(gl.FRAMEBUFFER, shutTmpFbo.fbo);
                gl.uniform1i(fu.uSrc, shutSharpFbo.attach(0));
                gl.uniform1f(fu.uSrcLinear, 0.0);
                gl.uniform1f(fu.uDstLinear, shutTmpSrgb ? 1.0 : 0.0);
                gl.uniform1f(fu.uApplyRim, 0.0);
                gl.uniform1i(fu.uTaps, n1);
                fillFlowTapMatsH(flowX, -0.5 * tentT, 0.5 * tentT, n1, isUhpF, G.cosA, G.sinA);
                gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
                gl.drawArrays(gl.TRIANGLES, 0, 3);

                // Pass 2: [0, T] -> mainOutFbo (bloom scene FBO or screen null, full wPx x hPx)
                gl.bindFramebuffer(gl.FRAMEBUFFER, mainOutFbo);
                if (curVpW !== wPx || curVpH !== hPx) {
                  gl.viewport(0, 0, wPx, hPx);
                  curVpW = wPx;
                  curVpH = hPx;
                }
                gl.uniform2f(fu.uDstInv, 1 / wPx, 1 / hPx);
                gl.uniform1i(fu.uSrc, shutTmpFbo.attach(0));
                gl.uniform1f(fu.uSrcLinear, shutTmpSrgb ? 1.0 : 0.0);
                gl.uniform1f(fu.uDstLinear, 0.0);
                gl.uniform1f(fu.uApplyRim, 1.0);
                gl.uniform1i(fu.uTaps, n2);
                fillFlowTapMatsH(flowX, 0, tentT, n2, isUhpF, G.cosA, G.sinA);
                gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
                gl.drawArrays(gl.TRIANGLES, 0, 3);
                if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 2);
              } else {
                const dispH = useFastShutter ? displayHFastP : ensureDisplayHP();
                gl.useProgram(dispH.prog);
                setMeshUniforms(dispH.u, meshMode, meshR, meshYMax);
                gl.uniform1i(dispH.u.uDye, shownDye().attach(0));
                gl.uniform1i(dispH.u.uChart, G.chartId);
                gl.uniform4f(dispH.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
                gl.uniform1f(dispH.u.uRpx, Rpx);
                gl.uniform1f(dispH.u.uDpr, curDpr);
                gl.uniform2f(dispH.u.uInvPxScale, W / wPx, H / hPx);
                gl.uniformMatrix3fv(dispH.u.uPicToDom, false, toColMajor3(M, mat3Scratch));
                gl.uniform1i(dispH.u.uTaps, nTaps);
                gl.uniform1f(dispH.u.uOpen, shutOpen);
                gl.uniform1f(dispH.u.uTurn, turnVal);
                if (shut) gl.uniformMatrix3fv(dispH.u.uPicToDomPrev, false, toColMajor3(before.M, mat3Scratch));
                gl.uniform1f(dispH.u.uDark, dark ? 1.0 : 0.0);
                gl.uniform1i(dispH.u.uWallCount, wallCount);
                gl.uniform1i(dispH.u.uMaxFoldSteps, MAX_FOLD_STEPS);
                gl.uniform1f(dispH.u.uInradiusCosh, inradiusCosh);
                gl.uniform2f(dispH.u.uDomCenter, domCx, domCy);
                gl.uniform2f(dispH.u.uDomHalf, domHx, domHy);
                gl.uniform1i(dispH.u.uDyeRes, DYE_RES);
                gl.uniform1i(dispH.u.uFilter, shutFilter);
                if (dispH.u.uOpaqueRim !== undefined && dispH.u.uOpaqueRim !== null) gl.uniform1f(dispH.u.uOpaqueRim, 0.0);
                if (dispH.u.uFlowGen !== undefined && dispH.u.uFlowGen !== null) {
                  if (flowX) {
                    const fd = flowX.br * flowX.br + flowX.bi * flowX.bi - flowX.k * flowX.k;
                    gl.uniform4f(dispH.u.uFlowGen, flowX.k || 0, flowX.br || 0, flowX.bi || 0, fd);
                  } else {
                    gl.uniform4f(dispH.u.uFlowGen, 0, 0, 0, 0);
                  }
                }
                if (dispH.u.uSimTime !== undefined && dispH.u.uSimTime !== null) gl.uniform1f(dispH.u.uSimTime, simTime);
                bindCuspDisplay(dispH.u, showCusps);
                bindHypChildDisplay(dispH.u, hypChildOn);
                gl.bindVertexArray(emptyVao);
                gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
              }
            }
            if (!shut && canCacheUv && staticUvValid && displayUvFbo && displayUvFbo.isCusp === needCuspUv) {
              gl.bindVertexArray(emptyVao);
              gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
            }
          }
          const hChildBlendRaw = (hypChildOn && hypZoomGL && hypZoomGL.isActive()) ? hypZoomGL.blendWeight() : 0;
          const hChildActive = !!(hypChildOn && hypZoomGL && hypZoomGL.isActive()
            && (prevRenderInfo.childActive ? hChildBlendRaw > 0.02 : hChildBlendRaw > 0.15));
          const fidelityGridH = hChildActive
            ? computeViewportPptGrid(currentDomain, chart, {
                W,
                H,
                zoom,
                uhpAngle,
                dpr: curDpr,
                dyeRes: DYE_RES,
                M,
                maxFoldSteps: MAX_FOLD_STEPS,
                hypChild: {
                  active: true,
                  halfR: hypZoomGL.halfR(),
                  dyeRes: hypZoomGL.dyeRes,
                  blendWeight: hypZoomGL.blendWeight(),
                  invC: typeof hypZoomGL.childInvC === 'function' ? hypZoomGL.childInvC() : hypPlan.Cinv,
                },
              })
            : parentGridH;
          fidelityChildActive = hChildActive;
          fidelityChildSpan = hChildActive ? 2 * hypZoomGL.halfR() : 0;
          fidelityCenterPpt = fidelityGridH.centerPpt;
          fidelityWorstPpt = fidelityGridH.worstPpt;
          fidelityPpt = fidelityWorstPpt;
        }

        if (bloomActive && bloomPassRef) {
          bloomPassRef.endAndComposite({ dark, wPx, hPx, levels: bloomLevels, motionAlpha: mAlphaR });
          curVpW = 0;
          curVpH = 0;
          lastSceneTex = bloomPassRef.sceneTex();
        }
        if (!resized2D && renderCount >= 6 && !zooming && !shut && !activeMovingTouch) {
          warmLazyProgramsStep();
          if (renderCount >= 8 && kindNow !== 'S' && (!shutSharpFbo || !shutTmpFbo || shutSharpFbo.w < wPx || shutSharpFbo.h < hPx)) {
            ensureShutFbos(Math.max(64, wPx), Math.max(64, hPx));
          }
        }
        const filterName = useBilinear ? 'bilinear' : 'catmull';
        const effBloom = bloomActive ? bloomLevels : 0;
        const curChildBlend = fidelityChildActive
          ? (kindNow === 'H' && hypZoomGL && typeof hypZoomGL.blendWeight === 'function'
            ? hypZoomGL.blendWeight()
            : (kindNow === 'E' && zoomGL && typeof zoomGL.blendWeight === 'function' ? zoomGL.blendWeight() : 0))
          : 0;
        if (renderCount >= 2 && prevRenderInfo.domainSeq === domainSeq) {
          const prevArea = prevRenderInfo.wPx * prevRenderInfo.hPx;
          const curArea = wPx * hPx;
          if (prevArea > 0 && prevRenderInfo.W === W && prevRenderInfo.H === H && Math.max(curArea / prevArea, prevArea / curArea) >= 1.20) {
            pendingTransitions.push({
              kind: 'render-res',
              fromPx: `${prevRenderInfo.wPx}x${prevRenderInfo.hPx}`,
              toPx: `${wPx}x${hPx}`,
              areaRatio: +(curArea / prevArea).toFixed(2),
              tier: tierR,
              abrupt: false,
            });
          }
          if ((prevRenderInfo.displayFilter && prevRenderInfo.displayFilter !== filterName)
            || (prevRenderInfo.bloomLevels && prevRenderInfo.bloomLevels !== effBloom)) {
            pendingTransitions.push({
              kind: 'quality-switch',
              fromTier: prevRenderInfo.tier,
              toTier: tierR,
              fromFilter: prevRenderInfo.displayFilter,
              toFilter: filterName,
              fromBloom: prevRenderInfo.bloomLevels,
              toBloom: effBloom,
              abrupt: false,
            });
          }
          if (!prevRenderInfo.childActive && fidelityChildActive && !pendingTransitions.some((x) => x && x.kind === 'child-init')) {
            pendingTransitions.push({
              kind: 'child-init',
              tier: tierR,
              prevBlend: +prevRenderInfo.childBlend.toFixed(3),
              toBlend: +curChildBlend.toFixed(3),
              initial: rendersSinceDomain <= 45,
              abrupt: false,
            });
          } else if (prevRenderInfo.childActive && !fidelityChildActive && !pendingTransitions.some((x) => x && x.kind === 'child-drop')) {
            pendingTransitions.push({
              kind: 'child-drop',
              tier: tierR,
              prevBlend: +prevRenderInfo.childBlend.toFixed(3),
              abrupt: false,
            });
          }
        }
        prevRenderInfo.W = W; prevRenderInfo.H = H;
        prevRenderInfo.wPx = wPx; prevRenderInfo.hPx = hPx;
        prevRenderInfo.dyeRes = DYE_RES;
        prevRenderInfo.simRes = SIM_RES;
        prevRenderInfo.tier = tierR;
        prevRenderInfo.displayFilter = filterName;
        prevRenderInfo.bloomLevels = effBloom;
        prevRenderInfo.drsScale = activeDrs;
        prevRenderInfo.childActive = fidelityChildActive;
        prevRenderInfo.childBlend = curChildBlend;
        prevRenderInfo.domainSeq = domainSeq;

        lastFidelityMetrics = {
          ppt: fidelityPpt,
          centerPpt: fidelityCenterPpt,
          worstPpt: fidelityWorstPpt,
          simPpt: fidelityWorstPpt * (DYE_RES / Math.max(32, SIM_RES)),
          simRes: SIM_RES,
          dyeRes: DYE_RES,
          drsScale: activeDrs,
          canvasW: wPx,
          canvasH: hPx,
          displayFilter: filterName,
          bloomLevels: effBloom,
          tier: tierR,
          childActive: fidelityChildActive,
          childSpan: fidelityChildSpan,
          childBlend: curChildBlend,
          wPx,
          hPx,
          source: kindNow === 'H' ? 'fluid-h' : 'fluid-e',
        };

        gl.bindVertexArray(null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, null);
        lastWrittenFbo = null;
        lastWrittenIsFloat = false;
        return true;
      } finally {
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
