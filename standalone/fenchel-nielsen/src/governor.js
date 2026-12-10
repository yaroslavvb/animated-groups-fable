// governor.js — adaptive reduced-quality tier governor for low-tier mobile GPUs and sustained GPU drops.
//
// Hardware-validated policy (Pixel 6 Pro Mali-G78 & Pixel 9 Pro XL Mali-G715):
// - Desktop GPUs (`!isTouch` discrete/Apple M) stay locked at Tier 0 (full quality, zero degradation).
// - Desktop iGPUs (`Intel UHD/HD/Iris`, `Mesa Intel`, `SwiftShader`, `llvmpipe` when `!isPhone`)
//   start & floor cleanly at Tier 1 (`startTier = floorTier = 1`, `maxTier = 2`) and step down to Tier 2
//   via a fast 20-frame warmup tripwire (`>= 3` skips) or sustained 60-frame skips (still honoring `?tier=0`).
// - Low-tier mobile GPUs (`Mali-G78`, `Mali-G70..G77`, `Mali-G6x/G5x`, `Adreno 5xx/6xx`, `PowerVR Rogue`)
//   start cleanly at Tier 2 (uniform 14–17 FBOs/frame across all scenes, `stepRate: 1`, `drsScale: 1`)
//   with zero warmup drop burst and zero mid-session thrashing.
// - Mid/high mobile GPUs (`Mali-G715`, `PowerVR DXT`, `Adreno 7xx/8xx`, Apple GPU on iPhone/iPad)
//   start at Tier 0 and adaptively step down (including an early 20-frame / `>= 3` skip warmup gate)
//   with cooldown + 2-drop latch.
// - Never overrides explicit `?q=` forced knobs (applies presets exclusively via `setKnobs()`).
// - Zero per-frame allocations in `sample()` (500 ms throttled sampling, preallocated 6-bucket ring).

import { defineFlag, flag, onFlagsChange } from './flags.js';
import { setKnob, setKnobs, knobDefs } from './knobs.js';

defineFlag('perf.governor', true, {
  desc: 'Adaptive reduced-quality tier governor for low-tier mobile GPUs and sustained GPU drops',
});

const APPLE_M_RE = /Apple M\d/i;
const APPLE_GPU_RE = /^Apple GPU$/i;
const DESKTOP_IGPU_RE = /Intel.*(?:UHD|HD|Iris)|Mesa Intel|SwiftShader|llvmpipe/i;
const MOBILE_LOW_RE = /Mali-G78\b|Mali-G7[0-7]\b|Mali-G6\d\b|Mali-G5\d\b|Adreno.* [56]\d\d\b|PowerVR Rogue/i;

export const GOVERNOR_CONSTANTS = Object.freeze({
  SAMPLE_INTERVAL_MS: 500,
  WINDOW_BUCKETS: 6,
  GRACE_MS: 1000,
  TRANSITION_SUPPRESS_MS: 1500,
  STALE_GAP_MS: 3000,
  MIN_WINDOW_FRAMES: 60,
  MIN_WINDOW_GPU_SKIPS: 4,
  WARMUP_MIN_FRAMES: 20,
  WARMUP_MIN_GPU_SKIPS: 3,
  STEP_DOWN_SHOWN_RATE: 0.06,
  STEP_DOWN_HANDOVER_RATE: 0.15,
  STEP_DOWN_IGPU_RATE: 0.06,
  STEP_DOWN_CLOCK_RATE: 0.06,
  EXTREME_GPU_SKIP_RATE: 0.18,
  STEP_UP_MAX_RATE: 0.008,
  STEP_UP_CALM_FRAMES: 900,
  COOLDOWN_DROP1_MS: 20000,
  COOLDOWN_DROP2_MS: 60000,
  LATCH_DROPS: 2,
  REST_RECOVER_MS: 4000,
});

function defaultNow() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function readLocationPart(part) {
  try {
    if (typeof location !== 'undefined' && location && typeof location[part] === 'string') {
      return location[part];
    }
  } catch { /* plain Node or restricted context */ }
  return '';
}

/** Detect coarse/phone/high-res-tablet device characteristics matching fluid-gl.js. Safe in plain Node. */
export function detectGovernorDevice(win, gl) {
  const w = win !== undefined ? win : (typeof window !== 'undefined' ? window : undefined);
  const nav = w && w.navigator ? w.navigator : (typeof navigator !== 'undefined' ? navigator : null);
  const ua = nav && typeof nav.userAgent === 'string' ? nav.userAgent : '';
  const maxTouchPoints = nav && Number.isFinite(nav.maxTouchPoints) ? Number(nav.maxTouchPoints) : 0;
  const ipadOs = /\biPad\b/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  const coarse = !!w
    && typeof w.matchMedia === 'function'
    && w.matchMedia('(pointer: coarse)').matches;
  const minScreen = typeof screen !== 'undefined'
    ? Math.min(screen.width || 9999, screen.height || 9999)
    : 9999;
  const smallScreen = minScreen <= 500;
  const minViewport = w
    ? Math.min(w.innerWidth || 9999, w.innerHeight || 9999)
    : 9999;
  const smallViewport = minViewport <= 500;
  const isPhone = smallScreen || (coarse && !ipadOs && smallViewport);
  const isTouch = coarse || isPhone || ipadOs;
  const dpr = (w && Number(w.devicePixelRatio)) || 1;
  let maxTextureSize = 0;
  if (gl && typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined) {
    try { maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0; } catch { maxTextureSize = 0; }
  }
  const highResTablet = !isPhone && isTouch && (ipadOs || (minScreen >= 820 && dpr >= 2) || maxTextureSize >= 16384);
  return { isPhone, isTouch, maxTextureSize, highResTablet };
}

/**
 * Parse `?tier=auto|0|1|2` from `search` and `hash` (hash overrides search, matching flags.js/knobs.js).
 */
export function parseTierConfig(search = readLocationPart('search'), hash = readLocationPart('hash')) {
  const out = { mode: 'auto', tier: null, explicit: false };
  const applyRaw = (raw) => {
    if (raw === null || raw === undefined) return;
    const s = String(raw).trim().toLowerCase();
    if (s === 'auto') {
      out.mode = 'auto';
      out.tier = null;
      out.explicit = true;
    } else if (s === '0' || s === '1' || s === '2') {
      out.mode = 'manual';
      out.tier = Number(s);
      out.explicit = true;
    }
  };
  const qs = String(search || '').replace(/^\?/, '');
  const hs = String(hash || '').replace(/^#/, '');
  if (qs) {
    const sp = new URLSearchParams(qs);
    for (const v of sp.getAll('tier')) applyRaw(v);
  }
  if (hs) {
    const hp = new URLSearchParams(hs);
    for (const v of hp.getAll('tier')) applyRaw(v);
  }
  return out;
}

/** Read `UNMASKED_RENDERER_WEBGL` (falling back to `RENDERER`) from an existing WebGL context without creating one. */
export function readGlRenderer(gl) {
  if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) return '';
  try {
    const ext = typeof gl.getExtension === 'function' ? gl.getExtension('WEBGL_debug_renderer_info') : null;
    if (ext && ext.UNMASKED_RENDERER_WEBGL !== undefined && typeof gl.getParameter === 'function') {
      const r = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof r === 'string' && r.trim()) return r.trim();
    }
    if (typeof gl.getParameter === 'function' && gl.RENDERER !== undefined) {
      const r = gl.getParameter(gl.RENDERER);
      if (typeof r === 'string' && r.trim()) return r.trim();
    }
  } catch { /* restricted or lost context */ }
  return '';
}

/**
 * Pure GPU classification:
 * - `desktop_high`: `/Apple M\d/i` or discrete/high non-touch desktop GPUs → locked at Tier 0 (never degrades).
 * - `desktop_igpu`: Intel UHD/HD/Iris, Mesa Intel, SwiftShader, llvmpipe (when `!isPhone`)
 *   → starts & floors at Tier 1 (`startTier = floorTier = 1`), adapts up to Tier 2 (`locked: false`) cleanly.
 * - `mobile_low`: `isTouch` and Mali-G78 / Mali-G70..G77 / Mali-G6x / Mali-G5x / Adreno 5xx-6xx / PowerVR Rogue
 *   → starts & stays cleanly at Tier 2 (`startTier = floorTier = maxTier = 2`).
 * - `mobile_mid`: all other touch GPUs (Mali-G715, PowerVR DXT, Adreno 7xx/8xx, Apple GPU on iPhone/iPad)
 *   → starts at Tier 0, steps down up to `maxTier` (2 on phones; 1 on tablets unless extreme >= 18% GPU skips).
 */
export function classifyGpu(renderer = '', device = {}) {
  const r = typeof renderer === 'string' ? renderer.trim() : '';
  const isPhone = !!(device && device.isPhone);
  const isTouch = !!(device && (device.isTouch || device.isPhone));
  const maxTextureSize = (device && Number(device.maxTextureSize)) || 0;
  const highResTablet = !!(device && (device.highResTablet || maxTextureSize >= 16384));

  if (APPLE_M_RE.test(r)) {
    return {
      gpuClass: 'desktop_high',
      startTier: 0,
      floorTier: 0,
      maxTier: 0,
      extremeMaxTier: 0,
      nonFluidMaxTier: 0,
      lockDrsTier0: true,
      locked: true,
    };
  }

  if (!isPhone && DESKTOP_IGPU_RE.test(r)) {
    return {
      gpuClass: 'desktop_igpu',
      startTier: 1,
      floorTier: 1,
      maxTier: 2,
      extremeMaxTier: 2,
      nonFluidMaxTier: 2,
      lockDrsTier0: false,
      locked: false,
    };
  }

  if (!isTouch) {
    return {
      gpuClass: 'desktop_high',
      startTier: 0,
      floorTier: 0,
      maxTier: 0,
      extremeMaxTier: 0,
      nonFluidMaxTier: 0,
      lockDrsTier0: true,
      locked: true,
    };
  }

  if (MOBILE_LOW_RE.test(r)) {
    return {
      gpuClass: 'mobile_low',
      startTier: 2,
      floorTier: 2,
      maxTier: 2,
      extremeMaxTier: 2,
      nonFluidMaxTier: 2,
      lockDrsTier0: false,
      locked: true,
    };
  }

  if (!isPhone && APPLE_GPU_RE.test(r) && highResTablet) {
    return {
      gpuClass: 'tablet_high',
      startTier: 0,
      floorTier: 0,
      maxTier: 1,
      extremeMaxTier: 2,
      nonFluidMaxTier: 1,
      lockDrsTier0: true,
      locked: false,
    };
  }

  return {
    gpuClass: 'mobile_mid',
    startTier: 0,
    floorTier: 0,
    maxTier: isPhone ? 2 : 1,
    extremeMaxTier: 2,
    nonFluidMaxTier: isPhone ? 2 : 1,
    lockDrsTier0: false,
    locked: false,
  };
}

/**
 * Return the exact hardware-validated knob preset for Tier 0 (`full`), Tier 1 (`balanced`), or Tier 2 (`smooth`).
 * Keeps `fluid.stepRate: 1` and `fluid.drsScale: 1` across all tiers (no Mali-G78 saw-tooth or blur degradation)
 * and keeps nested zoom solvers active.
 */
export function tierPreset(tier, { baseIters = 14, isPhone = false } = {}) {
  const iters0 = Number.isFinite(baseIters) && baseIters > 0 ? baseIters : (isPhone ? 10 : 14);
  if (tier === 2) {
    return {
      'fluid.pressureIters': 5,
      'fluid.dyeAdvect': 'semilag',
      'fluid.shutterTaps': 4,
      'fluid.stepRate': 1,
      'fluid.drsScale': 1,
      'fluid.displayFilter': 'bilinear',
      'fluid.cuspCadence': 'zoom',
      'chain.blurPasses': 1,
      'chain.blurTaps': 6,
      'gl3.meshLod': 'coarse',
    };
  }
  if (tier === 1) {
    return {
      'fluid.pressureIters': 6,
      'fluid.dyeAdvect': 'semilag',
      'fluid.shutterTaps': 4,
      'fluid.stepRate': 1,
      'fluid.drsScale': 1,
      'fluid.displayFilter': 'catmull',
      'fluid.cuspCadence': 'half',
      'chain.blurPasses': 1,
      'chain.blurTaps': 8,
      'gl3.meshLod': 'coarse',
    };
  }
  return {
    'fluid.pressureIters': iters0,
    'fluid.dyeAdvect': 'maccormack',
    'fluid.shutterTaps': 8,
    'fluid.stepRate': 1,
    'fluid.drsScale': 1,
    'fluid.displayFilter': 'catmull',
    'fluid.cuspCadence': 'auto',
    'chain.blurPasses': 2,
    'chain.blurTaps': 12,
    'gl3.meshLod': 'full',
  };
}

function initialAutoReason(gpuInfo) {
  if (gpuInfo.gpuClass === 'desktop_high') return 'gpu-desktop-high';
  if (gpuInfo.gpuClass === 'desktop_igpu') return 'gpu-desktop-igpu';
  if (gpuInfo.gpuClass === 'mobile_low') return 'gpu-mobile-low';
  return 'init';
}

function parseLiveTierArg(next) {
  if (next === 0 || next === 1 || next === 2) return { ok: true, mode: 'manual', tier: next };
  if (typeof next === 'string') {
    const s = next.trim().toLowerCase();
    if (s === 'auto') return { ok: true, mode: 'auto', tier: null };
    if (s === '0' || s === '1' || s === '2') return { ok: true, mode: 'manual', tier: Number(s) };
  }
  return { ok: false };
}

/**
 * Create the adaptive reduced-quality tier governor instance.
 */
export function createGovernor(opts = {}) {
  const C = GOVERNOR_CONSTANTS;
  const nowFn = typeof opts.now === 'function' ? opts.now : defaultNow;
  const getGl = typeof opts.getGl === 'function' ? opts.getGl : null;
  const onTierChange = typeof opts.onTierChange === 'function' ? opts.onTierChange : null;
  const knobsApi = {
    setKnob: opts.knobs && typeof opts.knobs.setKnob === 'function' ? opts.knobs.setKnob : setKnob,
    setKnobs: opts.knobs && typeof opts.knobs.setKnobs === 'function' ? opts.knobs.setKnobs : setKnobs,
    knobDefs: opts.knobs && typeof opts.knobs.knobDefs === 'function' ? opts.knobs.knobDefs : knobDefs,
  };

  const detected = (opts.isPhone === undefined || opts.isTouch === undefined)
    ? detectGovernorDevice()
    : { isPhone: !!opts.isPhone, isTouch: !!opts.isTouch, maxTextureSize: 0, highResTablet: false };
  const isPhone = opts.isPhone !== undefined ? !!opts.isPhone : detected.isPhone;
  const isTouch = opts.isTouch !== undefined ? (!!opts.isTouch || isPhone) : (detected.isTouch || isPhone);
  let maxTextureSize = Number.isFinite(opts.maxTextureSize) ? Number(opts.maxTextureSize) : (detected.maxTextureSize || 0);
  let highResTablet = opts.highResTablet !== undefined ? !!opts.highResTablet : !!detected.highResTablet;
  let touchActive = false;
  const effectiveIsTouch = () => isTouch || touchActive;
  const deviceCtx = () => ({ isPhone, isTouch: effectiveIsTouch(), maxTextureSize, highResTablet });

  const resolveBaseIters = () => {
    if (Number.isFinite(opts.baseIters) && opts.baseIters > 0) return opts.baseIters;
    try {
      const defs = knobsApi.knobDefs();
      if (defs && defs['fluid.pressureIters'] && Number.isFinite(defs['fluid.pressureIters'].def)) {
        return defs['fluid.pressureIters'].def;
      }
    } catch { /* fallback */ }
    return isPhone ? 10 : 14;
  };

  let renderer = typeof opts.renderer === 'string' ? opts.renderer.trim() : '';
  let glProbed = typeof opts.renderer === 'string' || !getGl;
  if (!glProbed) {
    const gl = getGl();
    if (gl && !(typeof gl.isContextLost === 'function' && gl.isContextLost())) {
      renderer = readGlRenderer(gl);
      if (!maxTextureSize && typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined) {
        try { maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0; } catch { /* ignore */ }
      }
      glProbed = true;
    }
  }

  let gpuInfo = classifyGpu(renderer, deviceCtx());
  const urlCfg = parseTierConfig(
    opts.search !== undefined ? opts.search : readLocationPart('search'),
    opts.hash !== undefined ? opts.hash : readLocationPart('hash'),
  );

  let tier = 0;
  let mode = 'auto';
  let reason = 'init';
  let transitions = 0;
  let dropCount = 0;
  let latched = false;
  let cooldownUntil = 0;
  let recentGpuSkipPct = 0;

  // Preallocated 6-bucket sliding window (zero per-frame allocations)
  const CAP = C.WINDOW_BUCKETS;
  const bFrames = new Int32Array(CAP);
  const bDenom = new Int32Array(CAP);
  const bSkips = new Int32Array(CAP);
  const bGpuSkips = new Int32Array(CAP);
  const bClockSkips = new Int32Array(CAP);
  let ringHead = 0;
  let ringCount = 0;
  let calmFrames = 0;

  let baselineSynced = true;
  let prevFrames = 0;
  let prevShown = 0;
  let prevSkips = 0;
  let prevInTimeSkips = 0;
  let prevGpuShownSkips = 0;
  let prevClockSkips = 0;
  let prevBy = '';
  let lastSampleAt = -Infinity;
  let graceUntil = -Infinity;
  let suppressUntil = -Infinity;

  // Motion-aware adaptive recovery (Hi-Q 2026-12-05 11:08):
  // Learn per-workload motion tiers on mobile_mid / desktop_igpu (auto) so hard motions (e.g. UHP diagonal scroll on *552)
  // drop proactively while moving and restore to crisp High quality (floorTier) as soon as motion stops.
  const hardWorkloads = new Map();
  let curWorkloadKey = '';
  let lastMotionAt = -Infinity;
  let lastCalmRecoveryAt = -Infinity;
  let suppressLearnedUntil = -Infinity;
  let motionFlipWindowStart = -Infinity;
  let motionFlipCount = 0;
  let anticipatedDuringMotion = false;
  let motionOnlyDrop = false;

  function clearRing() {
    ringHead = 0;
    ringCount = 0;
    bFrames.fill(0);
    bDenom.fill(0);
    bSkips.fill(0);
    bGpuSkips.fill(0);
    bClockSkips.fill(0);
  }

  function applyKnobsForTier(targetTier) {
    const preset = tierPreset(targetTier, { baseIters: resolveBaseIters(), isPhone });
    let defs = null;
    try { defs = knobsApi.knobDefs(); } catch { defs = null; }
    const patch = {};
    for (const [name, val] of Object.entries(preset)) {
      if (name === 'fluid.cuspCadence' && defs && !Object.prototype.hasOwnProperty.call(defs, name)) {
        continue;
      }
      patch[name] = val;
    }
    try {
      knobsApi.setKnobs(patch);
    } catch {
      for (const [name, val] of Object.entries(patch)) {
        try { knobsApi.setKnob(name, val); } catch { /* ignore unknown knob */ }
      }
    }
  }

  function resolveAutoState(autoReason = null) {
    if (flag('perf.governor') !== true) {
      return { tier: 0, mode: 'locked', reason: 'flag-disabled' };
    }
    return {
      tier: gpuInfo.startTier,
      mode: gpuInfo.locked ? 'locked' : 'auto',
      reason: autoReason || initialAutoReason(gpuInfo),
    };
  }

  // Initial tier resolution
  if (urlCfg.mode === 'manual' && urlCfg.tier !== null) {
    tier = urlCfg.tier;
    mode = 'manual';
    reason = 'url-tier';
    applyKnobsForTier(tier);
  } else {
    const st = resolveAutoState();
    tier = st.tier;
    mode = st.mode;
    reason = st.reason;
    if (tier !== 0 || urlCfg.explicit) {
      applyKnobsForTier(tier);
    }
  }

  function maybeProbeGl() {
    if (glProbed || !getGl) return false;
    const gl = getGl();
    if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) return false;
    renderer = readGlRenderer(gl);
    if (!maxTextureSize && typeof gl.getParameter === 'function' && gl.MAX_TEXTURE_SIZE !== undefined) {
      try { maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0; } catch { /* ignore */ }
    }
    glProbed = true;
    const nextInfo = classifyGpu(renderer, deviceCtx());
    const changedClass = nextInfo.gpuClass !== gpuInfo.gpuClass || nextInfo.maxTier !== gpuInfo.maxTier;
    gpuInfo = nextInfo;
    if (changedClass && mode !== 'manual' && transitions === 0) {
      const prevTier = tier;
      const st = resolveAutoState();
      tier = st.tier;
      mode = st.mode;
      reason = st.reason;
      if (tier !== prevTier) {
        applyKnobsForTier(tier);
        if (onTierChange) onTierChange(snapshot());
      }
    }
    return true;
  }

  function snapshot() {
    maybeProbeGl();
    const learnedTier = curWorkloadKey && hardWorkloads.has(curWorkloadKey) ? hardWorkloads.get(curWorkloadKey) : 0;
    return {
      tier,
      mode,
      gpuClass: gpuInfo.gpuClass,
      renderer,
      reason,
      floorTier: gpuInfo.floorTier,
      maxTier: gpuInfo.maxTier,
      recentGpuSkipPct,
      transitions,
      latched,
      learnedMotionTier: learnedTier,
      motionAnticipated: anticipatedDuringMotion,
      touchActive,
      isTouch: effectiveIsTouch(),
    };
  }

  function setTier(next) {
    maybeProbeGl();
    const parsed = parseLiveTierArg(next);
    if (!parsed.ok) return snapshot();

    const prevTier = tier;
    clearRing();
    calmFrames = 0;
    recentGpuSkipPct = 0;
    motionOnlyDrop = false;

    if (parsed.mode === 'manual') {
      mode = 'manual';
      tier = parsed.tier;
      reason = 'manual';
      applyKnobsForTier(tier);
      if (tier !== prevTier) {
        transitions++;
        if (onTierChange) onTierChange(snapshot());
      }
      return snapshot();
    }

    // Returning to 'auto': reset latch & hysteresis state cleanly.
    dropCount = 0;
    latched = false;
    cooldownUntil = 0;
    suppressUntil = -Infinity;
    hardWorkloads.clear();
    lastCalmRecoveryAt = -Infinity;
    suppressLearnedUntil = -Infinity;
    motionFlipWindowStart = -Infinity;
    motionFlipCount = 0;
    anticipatedDuringMotion = false;
    motionOnlyDrop = false;
    const autoReason = (gpuInfo.gpuClass === 'mobile_mid' || gpuInfo.gpuClass === 'desktop_igpu') ? 'auto-reset' : null;
    const st = resolveAutoState(autoReason);
    tier = st.tier;
    mode = st.mode;
    reason = st.reason;
    applyKnobsForTier(tier);
    if (tier !== prevTier) {
      transitions++;
      if (onTierChange) onTierChange(snapshot());
    }
    return snapshot();
  }

  function resetWindow(t = nowFn()) {
    const ts = Number.isFinite(t) ? t : nowFn();
    clearRing();
    calmFrames = 0;
    recentGpuSkipPct = 0;
    baselineSynced = false;
    lastSampleAt = -Infinity;
    graceUntil = Math.max(graceUntil, ts + C.GRACE_MS);
  }

  /**
   * Suppress motion/skip downgrades for `ms` (default 1500 ms) across zoom start, orbifold change, and chart switch
   * so transient child-FBO warmups or resolution settles never trigger a false drop to Tier 1/2.
   */
  function suppressMotionAdaptation(ms = C.TRANSITION_SUPPRESS_MS, t = nowFn()) {
    const ts = Number.isFinite(t) ? t : nowFn();
    const dur = Number.isFinite(ms) && ms > 0 ? ms : 0;
    suppressUntil = Math.max(suppressUntil, ts + dur);
    clearRing();
    calmFrames = 0;
    recentGpuSkipPct = 0;
    baselineSynced = false;
    lastSampleAt = -Infinity;
  }

  function sample(t, syncMon, { isFluid = true } = {}) {
    if (!glProbed) maybeProbeGl();
    if (mode === 'manual' || mode === 'locked' || flag('perf.governor') !== true) return false;
    if (!syncMon) return false;

    const ts = Number.isFinite(t) ? t : nowFn();
    if (ts < graceUntil || ts < suppressUntil) return false;
    if (baselineSynced && lastSampleAt > -Infinity && ts - lastSampleAt < C.SAMPLE_INTERVAL_MS) {
      return false;
    }

    const st = typeof syncMon.stats === 'function' ? syncMon.stats() : syncMon;
    if (!st) return false;

    const curFrames = st.frames | 0;
    const curShown = st.shown | 0;
    const curSkips = st.skips | 0;
    const curInTime = st.inTimeSkips | 0;
    const curGpuShown = Number.isFinite(st.gpuShownSkips) ? (st.gpuShownSkips | 0) : curInTime;
    const curClockSkips = Number.isFinite(st.clockSkips)
      ? (st.clockSkips | 0)
      : (st.causes && Number.isFinite(st.causes.clock) ? (st.causes.clock | 0) : 0);
    const curBy = typeof st.by === 'string' ? st.by : '';

    if (!baselineSynced) {
      prevFrames = curFrames;
      prevShown = curShown;
      prevSkips = curSkips;
      prevInTimeSkips = curInTime;
      prevGpuShownSkips = curGpuShown;
      prevClockSkips = curClockSkips;
      prevBy = curBy;
      baselineSynced = true;
      lastSampleAt = ts;
      return false;
    }

    // Handle syncMon.reset() cleanly without negative deltas.
    if (curFrames < prevFrames || curSkips < prevSkips || curShown < prevShown || curClockSkips < prevClockSkips) {
      prevFrames = curFrames;
      prevShown = curShown;
      prevSkips = curSkips;
      prevInTimeSkips = curInTime;
      prevGpuShownSkips = curGpuShown;
      prevClockSkips = curClockSkips;
      prevBy = curBy;
      clearRing();
      calmFrames = 0;
      lastSampleAt = ts;
      return false;
    }

    // If measurement mode changed or a long idle pause (> 3 s) occurred, clear stale buckets.
    if ((prevBy && curBy && curBy !== prevBy) || (lastSampleAt > -Infinity && ts - lastSampleAt > C.STALE_GAP_MS)) {
      clearRing();
    }

    const dFrames = curFrames - prevFrames;
    const dShown = curShown - prevShown;
    const dSkips = curSkips - prevSkips;
    // Note: vsync.js can decrement inTimeSkips/gpuShownSkips by 1 when a late/heavy witness merges into an existing skip.
    const dInTimeSkips = curInTime > prevInTimeSkips ? curInTime - prevInTimeSkips : 0;
    const dGpuShownSkips = curGpuShown > prevGpuShownSkips ? curGpuShown - prevGpuShownSkips : 0;
    const dClockSkips = curClockSkips > prevClockSkips ? curClockSkips - prevClockSkips : 0;

    prevFrames = curFrames;
    prevShown = curShown;
    prevSkips = curSkips;
    prevInTimeSkips = curInTime;
    prevGpuShownSkips = curGpuShown;
    prevClockSkips = curClockSkips;
    prevBy = curBy;
    lastSampleAt = ts;

    if (dFrames <= 0 && dShown <= 0) return false;

    const byShown = curBy === 'shown';
    const byHandover = curBy === 'handover';
    const touchNow = effectiveIsTouch();
    const isDesktopIgpu = gpuInfo.gpuClass === 'desktop_igpu';
    const allowClock = !byShown && (touchNow || isDesktopIgpu);
    const bucketDenom = byShown ? Math.max(dShown, dFrames) : dFrames;
    const bucketClockSkips = allowClock ? dClockSkips : 0;
    const bucketGpuSkips = byShown
      ? dGpuShownSkips
      : ((touchNow || isDesktopIgpu) ? (byHandover ? Math.max(dSkips, dClockSkips) : dClockSkips) : 0);

    bFrames[ringHead] = dFrames;
    bDenom[ringHead] = bucketDenom;
    bSkips[ringHead] = dSkips;
    bGpuSkips[ringHead] = bucketGpuSkips;
    bClockSkips[ringHead] = bucketClockSkips;
    ringHead = (ringHead + 1) % CAP;
    if (ringCount < CAP) ringCount++;

    let winFrames = 0;
    let winDenom = 0;
    let winSkips = 0;
    let winGpuSkips = 0;
    let winClockSkips = 0;
    for (let i = 0; i < ringCount; i++) {
      winFrames += bFrames[i];
      winDenom += bDenom[i];
      winSkips += bSkips[i];
      winGpuSkips += bGpuSkips[i];
      winClockSkips += bClockSkips[i];
    }

    const canTrigger = byShown || ((touchNow || isDesktopIgpu) && (byHandover || winClockSkips > 0));
    const gpuSkipRate = canTrigger && winDenom > 0 ? winGpuSkips / winDenom : 0;
    const clockSkipRate = allowClock && winDenom > 0 ? winClockSkips / winDenom : 0;
    recentGpuSkipPct = Math.round(Math.max(gpuSkipRate, clockSkipRate) * 10000) / 100;

    const stepDownThresh = byShown ? C.STEP_DOWN_SHOWN_RATE : (isDesktopIgpu ? C.STEP_DOWN_IGPU_RATE : C.STEP_DOWN_HANDOVER_RATE);
    const baseMaxTier = gpuSkipRate >= C.EXTREME_GPU_SKIP_RATE ? gpuInfo.extremeMaxTier : gpuInfo.maxTier;
    const effMaxTier = !isFluid && Number.isFinite(gpuInfo.nonFluidMaxTier)
      ? Math.min(baseMaxTier, gpuInfo.nonFluidMaxTier)
      : baseMaxTier;
    const isWarmupWindow = winFrames >= C.WARMUP_MIN_FRAMES && winFrames < C.MIN_WINDOW_FRAMES;
    const minWindowSkips = isWarmupWindow ? C.WARMUP_MIN_GPU_SKIPS : C.MIN_WINDOW_GPU_SKIPS;
    const hasMinFrames = winFrames >= C.WARMUP_MIN_FRAMES;
    const gpuTriggered = winGpuSkips >= minWindowSkips && gpuSkipRate >= stepDownThresh;
    const clockTriggered = allowClock && winClockSkips >= minWindowSkips && clockSkipRate >= C.STEP_DOWN_CLOCK_RATE;

    // Fast Step-Down (includes early warmup tripwire at 20-59 frames / >= 3 skips)
    if (
      canTrigger
      && tier < effMaxTier
      && hasMinFrames
      && (gpuTriggered || clockTriggered)
    ) {
      const nextTier = tier + 1;
      const extreme = nextTier > gpuInfo.maxTier;
      tier = nextTier;
      motionOnlyDrop = false;
      transitions++;
      dropCount = extreme ? Math.max(dropCount + 1, C.LATCH_DROPS) : (dropCount + 1);
      cooldownUntil = ts + (dropCount >= C.LATCH_DROPS ? C.COOLDOWN_DROP2_MS : C.COOLDOWN_DROP1_MS);
      if (dropCount >= C.LATCH_DROPS) latched = true;
      reason = extreme ? 'gpu-skips-extreme' : (byShown ? 'gpu-skips' : (clockTriggered && !gpuTriggered ? 'clock-skips' : 'handover-skips'));
      if (curWorkloadKey) {
        const prevLearned = hardWorkloads.get(curWorkloadKey) || 0;
        const learnedCap = Math.min(1, gpuInfo.maxTier);
        const nextLearned = Math.min(tier, learnedCap);
        if (nextLearned > prevLearned) hardWorkloads.set(curWorkloadKey, nextLearned);
      }
      clearRing();
      calmFrames = 0;
      applyKnobsForTier(tier);
      if (onTierChange) onTierChange(snapshot());
      return true;
    }

    // Track continuous calm motion for Slow Step-Up
    if (tier > gpuInfo.floorTier) {
      if (gpuSkipRate < C.STEP_UP_MAX_RATE) {
        calmFrames += dFrames;
      } else {
        calmFrames = 0;
      }

      if (
        !latched
        && ts >= cooldownUntil
        && calmFrames >= C.STEP_UP_CALM_FRAMES
        && gpuSkipRate < C.STEP_UP_MAX_RATE
      ) {
        tier = tier - 1;
        transitions++;
        reason = 'calm-recovery';
        lastCalmRecoveryAt = ts;
        suppressLearnedUntil = Math.max(suppressLearnedUntil, ts + 8000);
        if (tier <= gpuInfo.floorTier && curWorkloadKey) {
          hardWorkloads.delete(curWorkloadKey);
        }
        clearRing();
        calmFrames = 0;
        applyKnobsForTier(tier);
        if (onTierChange) onTierChange(snapshot());
        return true;
      }
    } else {
      calmFrames = 0;
    }

    return false;
  }

  const unsubFlags = onFlagsChange((changed) => {
    if (!changed || !Object.prototype.hasOwnProperty.call(changed, 'perf.governor')) return;
    if (mode === 'manual') return;
    const prevTier = tier;
    clearRing();
    calmFrames = 0;
    recentGpuSkipPct = 0;
    motionOnlyDrop = false;
    const st = resolveAutoState();
    tier = st.tier;
    mode = st.mode;
    reason = st.reason;
    applyKnobsForTier(tier);
    if (tier !== prevTier) {
      transitions++;
      if (onTierChange) onTierChange(snapshot());
    }
  });

  /**
   * Inform the governor of active motion on a workload (`workloadKey`, optional `hardMotion` hint).
   * On `mobile_mid` in `auto` mode, proactively engages the learned or anticipated motion tier
   * BEFORE skips happen; never modifies locked desktop/mobile_low or manual `?tier=` modes.
   */
  function noteMotion(t = nowFn(), ctx = {}) {
    if (!glProbed) maybeProbeGl();
    const ts = Number.isFinite(t) ? t : nowFn();
    lastMotionAt = ts;
    if (ctx && typeof ctx.workloadKey === 'string') {
      if (ctx.workloadKey !== curWorkloadKey) {
        curWorkloadKey = ctx.workloadKey;
        motionFlipWindowStart = ts;
        motionFlipCount = 0;
        suppressLearnedUntil = -Infinity;
      }
    }
    if (mode === 'manual' || mode === 'locked' || flag('perf.governor') !== true) return false;
    if (ts < suppressUntil) return false;

    const hardHint = !!(ctx && ctx.hardMotion);
    const isSteadyPlay = !!(ctx && ctx.playing);
    if (ts < suppressLearnedUntil && !hardHint) return false;
    if (isSteadyPlay && lastCalmRecoveryAt > -Infinity && ts - lastCalmRecoveryAt < 10000 && !hardHint) {
      return false;
    }
    if (motionFlipWindowStart <= -Infinity || ts - motionFlipWindowStart > 30000) {
      motionFlipWindowStart = ts;
      motionFlipCount = 0;
    }
    if (isSteadyPlay && motionFlipCount >= 6) return false;

    const maxTierNow = (ctx && ctx.isFluid === false && Number.isFinite(gpuInfo.nonFluidMaxTier))
      ? Math.min(gpuInfo.maxTier, gpuInfo.nonFluidMaxTier)
      : gpuInfo.maxTier;
    const learned = curWorkloadKey && hardWorkloads.has(curWorkloadKey) ? hardWorkloads.get(curWorkloadKey) : 0;
    const predicted = (hardHint && (isPhone || touchActive || gpuInfo.gpuClass === 'desktop_igpu')) ? Math.min(maxTierNow, Math.max(1, ctx.hardTier || 1)) : 0;
    const wantTier = Math.min(maxTierNow, Math.max(learned, predicted));
    if (wantTier > tier) {
      if (tier === gpuInfo.floorTier && dropCount === 0) motionOnlyDrop = true;
      tier = wantTier;
      anticipatedDuringMotion = true;
      transitions++;
      motionFlipCount++;
      reason = learned >= predicted && learned > 0 ? 'motion-learned' : 'motion-anticipate';
      clearRing();
      calmFrames = 0;
      applyKnobsForTier(tier);
      if (onTierChange) onTierChange(snapshot());
      return true;
    }
    return false;
  }

  /**
   * Inform the governor that the user has stopped moving and the view is resting.
   * After `REST_RECOVER_MS` of rest, restores `mobile_mid` (auto) back up to crisp `floorTier` (0 = High),
   * while remembering the workload's motion tier so the next hard scroll stays smooth without skips.
   */
  function noteRest(t = nowFn(), { force = false } = {}) {
    if (!glProbed) maybeProbeGl();
    if (mode === 'manual' || mode === 'locked' || flag('perf.governor') !== true) return false;
    if (tier <= gpuInfo.floorTier) return false;
    const ts = Number.isFinite(t) ? t : nowFn();
    if (!force && latched) return false;
    if (!force && !motionOnlyDrop && ts < cooldownUntil) return false;
    const reqRestMs = motionFlipCount >= 2 ? Math.max(C.REST_RECOVER_MS, 12000) : C.REST_RECOVER_MS;
    if (!force && lastMotionAt > -Infinity && ts - lastMotionAt < reqRestMs) return false;

    if (curWorkloadKey) {
      const prevLearned = hardWorkloads.get(curWorkloadKey) || 0;
      const learnedCap = Math.min(1, gpuInfo.maxTier);
      const nextLearned = Math.min(tier, learnedCap);
      if (nextLearned > prevLearned) hardWorkloads.set(curWorkloadKey, nextLearned);
    }
    tier = gpuInfo.floorTier;
    anticipatedDuringMotion = false;
    motionOnlyDrop = false;
    transitions++;
    if (motionFlipWindowStart <= -Infinity || ts - motionFlipWindowStart > 30000) {
      motionFlipWindowStart = ts;
      motionFlipCount = 1;
    } else {
      motionFlipCount++;
    }
    reason = 'rest-recovery';
    clearRing();
    calmFrames = 0;
    applyKnobsForTier(tier);
    if (onTierChange) onTierChange(snapshot());
    return true;
  }

  /**
   * Clear transient 2-drop latch/cooldown and return to floorTier when switching prints or orbifolds in auto mode,
   * so a latch incurred during heavy fluid/jets work never sticks on a lightweight non-fluid print.
   */
  function resetForSwitch() {
    dropCount = 0;
    latched = false;
    cooldownUntil = 0;
    anticipatedDuringMotion = false;
    motionOnlyDrop = false;
    clearRing();
    calmFrames = 0;
    recentGpuSkipPct = 0;
    if (mode !== 'auto' || flag('perf.governor') !== true) return false;
    if (tier > gpuInfo.floorTier) {
      tier = gpuInfo.floorTier;
      transitions++;
      reason = 'switch-reset';
      applyKnobsForTier(tier);
      if (onTierChange) onTierChange(snapshot());
      return true;
    }
    return false;
  }

  /**
   * Re-classify GPU once WebGL initializes (or renderer changes) and update auto tier/knobs.
   */
  function reclassify(nextRenderer, patch = null) {
    let nextStr = typeof nextRenderer === 'string' ? nextRenderer.trim() : '';
    if (!nextStr && nextRenderer && typeof nextRenderer === 'object') {
      nextStr = readGlRenderer(nextRenderer);
      if (!maxTextureSize && typeof nextRenderer.getParameter === 'function' && nextRenderer.MAX_TEXTURE_SIZE !== undefined) {
        try { maxTextureSize = Number(nextRenderer.getParameter(nextRenderer.MAX_TEXTURE_SIZE)) || 0; } catch { /* ignore */ }
      }
    }
    if (patch && Number.isFinite(patch.maxTextureSize) && patch.maxTextureSize > 0) {
      maxTextureSize = patch.maxTextureSize;
    }
    if (patch && patch.highResTablet !== undefined) {
      highResTablet = !!patch.highResTablet;
    }
    if (!nextStr) return false;
    renderer = nextStr;
    glProbed = true;
    const prevClass = gpuInfo.gpuClass;
    const prevMaxTier = gpuInfo.maxTier;
    const prevTier = tier;
    const prevMode = mode;
    gpuInfo = classifyGpu(renderer, deviceCtx());
    const changedClass = gpuInfo.gpuClass !== prevClass || gpuInfo.maxTier !== prevMaxTier;
    if (!changedClass || mode === 'manual' || flag('perf.governor') !== true) {
      return changedClass;
    }
    const st = resolveAutoState(gpuInfo.gpuClass !== prevClass ? 'reclassify' : null);
    tier = st.tier;
    mode = st.mode;
    reason = st.reason;
    clearRing();
    calmFrames = 0;
    if (tier !== prevTier) {
      transitions++;
      applyKnobsForTier(tier);
    }
    if (onTierChange && (tier !== prevTier || mode !== prevMode)) {
      onTierChange(snapshot());
    }
    return true;
  }

  /**
   * Inform the governor when physical touch drag/pinch is active (`true`) or ended (`false`).
   * Ensures tablets/phones whose initial UA/pointer heuristic reported `!isTouch` (e.g. iPad with
   * keyboard/trackpad or desktop-mode UA) still get touch-tier scaling/cadence during touch
   * gestures without ever penalizing desktop mouse/trackpad or Apple M-series desktop GPUs.
   */
  function noteTouchActive(active) {
    const nextTouch = !!active;
    if (nextTouch === touchActive) return false;
    touchActive = nextTouch;
    if (!glProbed) maybeProbeGl();

    const prevClass = gpuInfo.gpuClass;
    const prevMaxTier = gpuInfo.maxTier;
    const prevTier = tier;
    const prevMode = mode;
    const nextInfo = classifyGpu(renderer, deviceCtx());
    const changedClass = nextInfo.gpuClass !== prevClass || nextInfo.maxTier !== prevMaxTier;
    gpuInfo = nextInfo;

    if (!changedClass || mode === 'manual' || flag('perf.governor') !== true) {
      return false;
    }

    const st = resolveAutoState(nextTouch ? 'touch-active' : null);
    tier = st.tier;
    mode = st.mode;
    reason = st.reason;
    anticipatedDuringMotion = false;
    motionOnlyDrop = false;
    clearRing();
    calmFrames = 0;
    if (tier !== prevTier) {
      transitions++;
      applyKnobsForTier(tier);
    }
    if (onTierChange && (tier !== prevTier || mode !== prevMode)) {
      onTierChange(snapshot());
    }
    return tier !== prevTier || mode !== prevMode;
  }

  function dispose() {
    unsubFlags();
  }

  return {
    snapshot,
    reclassify,
    setTier,
    sample,
    noteMotion,
    noteRest,
    noteTouchActive,
    resetWindow,
    resetForSwitch,
    suppressMotionAdaptation,
    dispose,
    get tier() { return tier; },
    get mode() { return mode; },
  };
}
