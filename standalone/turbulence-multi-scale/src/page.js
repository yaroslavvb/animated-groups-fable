import '../../fenchel-nielsen/src/frame-clock.js';
import {
  SLIDER_MAX_LOG2_ZOOM,
  createCamera,
  clampCamera,
  viewportLocalSize,
  zoomByLog2AtScreenPoint,
  selectInfiniteLevels,
  formatInfiniteZoom,
} from './math.js';
import { DEFAULT_CONFIG, createFluidSolver } from './solver.js';
import { attachFluidGestures } from './gestures.js';

const canvas = document.getElementById('sim-canvas');
const readoutEl = document.getElementById('readout');
const regimePillEl = document.getElementById('regime-pill');
const regimeTextEl = document.getElementById('regime-text');
const badgeResetBtn = document.getElementById('badge-reset');
const speedSliderEl = document.getElementById('speed-slider');
const speedValEl = document.getElementById('speed-val');
const speedChipEls = [...document.querySelectorAll('.regime-chip[data-speed]')];
const zoomValEl = document.getElementById('zoom-val');
const modeStirBtn = document.getElementById('mode-stir');
const modePanBtn = document.getElementById('mode-pan');
const zoomOutBtn = document.getElementById('zoom-out');
const zoomSliderEl = document.getElementById('zoom-slider');
const zoomResetBtn = document.getElementById('zoom-reset');
const zoomInBtn = document.getElementById('zoom-in');
const diveBtn = document.getElementById('btn-dive');
const edgeBtn = document.getElementById('btn-edge');
const pulseBtn = document.getElementById('btn-pulse');
const pauseBtn = document.getElementById('btn-pause');
const settingsBtn = document.getElementById('btn-settings');
const closeSettingsBtn = document.getElementById('btn-close-settings');
const drawerEl = document.getElementById('settings-drawer');
const diveSpeedInput = document.getElementById('ctrl-diveSpeed');
const diveSpeedValEl = document.getElementById('val-diveSpeed');
const statEls = {
  split: document.querySelector('#stats-panel [data-stat="split"]'),
  fractalDim: document.querySelector('#stats-panel [data-stat="fractalDim"]'),
  spectrumSlope: document.querySelector('#stats-panel [data-stat="spectrumSlope"]'),
  bimodality: document.querySelector('#stats-panel [data-stat="bimodality"]'),
};
const hintToastEl = document.getElementById('hint-toast');

// Cached viewport/canvas size updated by ResizeObserver & pointerdown/resize (never inside rAF)
const size = {
  cssW: Math.max(1, window.innerWidth || 800),
  cssH: Math.max(1, window.innerHeight || 600),
  left: 0,
  top: 0,
  dpr: Math.min(2, window.devicePixelRatio || 1),
};

function refreshSizeFromRect() {
  const rect = canvas.getBoundingClientRect();
  size.cssW = Math.max(1, Math.round(rect.width) || window.innerWidth || 800);
  size.cssH = Math.max(1, Math.round(rect.height) || window.innerHeight || 600);
  size.left = rect.left || 0;
  size.top = rect.top || 0;
  size.dpr = Math.min(2, window.devicePixelRatio || 1);
}

const cam = createCamera();
const solver = createFluidSolver(canvas, { ...DEFAULT_CONFIG });
refreshSizeFromRect();
solver.resize(size.cssW, size.cssH, size.dpr);

let pointerMode = 'stir';
let trackEdge = true;
let trackFrameCounter = 0;
let lastTrackBaseOctave = cam.baseOctave || 0;
let diveActive = false;
let diveSpeed = 0.55;
const diveVel = { x: 0, y: 0 };
const diveAnchor = { u: 0.5, v: 0.5 };
const diveTargetAnchor = { u: 0.5, v: 0.5 };
let diveSampleCounter = 0;
let cachedViewFracA = 0.5;
let cachedSplitAt = -1e9;
let diveEmergency = false;
let lastStats = null;
let lastStatsAt = -1e9;
const pendingSplats = [];
let fpsSmoothed = 60;
let lastHudAt = 0;
let prevRafTime = null;
let lastFrameDt = 1 / 60;
let rafId = 0;
let manualClock = false;

// Hint auto-fade after 6s or on first interaction
let hintDismissed = false;
const hintTimer = setTimeout(() => dismissHint(), 6000);
function dismissHint() {
  if (hintDismissed) return;
  hintDismissed = true;
  clearTimeout(hintTimer);
  hintToastEl.classList.add('is-hidden');
}

const ro = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const cr = entry.contentRect;
    if (cr.width > 0 && cr.height > 0) {
      size.cssW = Math.round(cr.width);
      size.cssH = Math.round(cr.height);
      size.dpr = Math.min(2, window.devicePixelRatio || 1);
      clampCamera(cam, size.cssW / Math.max(1, size.cssH));
      solver.resize(size.cssW, size.cssH, size.dpr);
    }
  }
});
ro.observe(canvas);

window.addEventListener('resize', () => {
  refreshSizeFromRect();
  clampCamera(cam, size.cssW / Math.max(1, size.cssH));
  solver.resize(size.cssW, size.cssH, size.dpr);
});

const gestures = attachFluidGestures(
  canvas,
  cam,
  () => size,
  {
    getMode: () => pointerMode,
    getPreset: () => solver.getConfig().preset,
    getSplatRadius: () => solver.getConfig().splatRadius,
    getSplatForce: () => solver.getConfig().splatForce,
    onUserSplat: (splat) => pendingSplats.push(splat),
    onCameraChange: () => updateHud(true),
    onManualCameraMove: () => {
      if (diveActive) setDive(false);
      if ((cam.log2Zoom || 0) > 0.07 && trackEdge) setTrackEdge(false);
    },
    onInteract: dismissHint,
    onRefreshSize: refreshSizeFromRect,
  }
);

let zoomSliderDragging = false;

function log2ZoomToSliderVal(log2Zoom) {
  const t = Math.max(0, Math.min(1, (log2Zoom || 0) / SLIDER_MAX_LOG2_ZOOM));
  return Math.round(t * 2000);
}

function syncZoomSlider() {
  if (!zoomSliderEl || zoomSliderDragging) return;
  zoomSliderEl.value = String(log2ZoomToSliderVal(cam.log2Zoom));
}

function formatSplitShort(split) {
  if (!split) return '50/50';
  const fracA = Math.max(0, Math.min(1, Number(split.fracA) || 0));
  const fracB = Math.max(0, Math.min(1, Number(split.fracB) || 0));
  const a = Math.round(fracA * 100);
  const b = (fracA + fracB > 0.98) ? Math.max(0, 100 - a) : Math.round(fracB * 100);
  return `${a}/${b}`;
}

function renderStatsPanel(stats) {
  if (!stats || drawerEl.hidden) return;
  const sp = stats.split;
  if (statEls.split && sp) {
    const fracA = Math.max(0, Math.min(1, Number(sp.fracA) || 0));
    const fracB = Math.max(0, Math.min(1, Number(sp.fracB) || 0));
    const a = Math.round(fracA * 100);
    const b = (fracA + fracB > 0.98) ? Math.max(0, 100 - a) : Math.round(fracB * 100);
    statEls.split.textContent = `${a}% / ${b}%`;
  }
  if (statEls.fractalDim && stats.fractal) {
    const df = stats.fractal.dimension;
    statEls.fractalDim.textContent = Number.isFinite(df) ? df.toFixed(2) : '—';
  }
  if (statEls.spectrumSlope && stats.spectrum) {
    const sl = stats.spectrum.slope;
    statEls.spectrumSlope.textContent = Number.isFinite(sl) ? sl.toFixed(2) : '—';
  }
  if (statEls.bimodality && sp) {
    const bm = sp.bimodality;
    statEls.bimodality.textContent = Number.isFinite(bm) ? bm.toFixed(2) : '—';
  }
}

function refreshLiveStats(now = performance.now(), forceStats = false) {
  if (!forceStats && drawerEl.hidden) {
    if (!diveActive && now - cachedSplitAt >= 1200) {
      cachedSplitAt = now;
      const probe = solver.sampleDiveSteering(cam, diveAnchor);
      if (Number.isFinite(probe.viewFracA)) {
        cachedViewFracA = probe.viewFracA;
      }
    }
    return {
      split: {
        fracA: cachedViewFracA,
        fracB: 1 - cachedViewFracA,
      },
    };
  }
  if (!forceStats && lastStats && now - lastStatsAt < 480) return lastStats;
  lastStatsAt = now;
  lastStats = solver.measureStatistics(cam);
  if (lastStats?.split && Number.isFinite(lastStats.split.fracA)) {
    cachedViewFracA = lastStats.split.fracA;
    cachedSplitAt = now;
  }
  renderStatsPanel(lastStats);
  return lastStats;
}

function updateRegimeBadge() {
  const regime = solver.getRegime();
  if (regimePillEl && regimeTextEl) {
    regimePillEl.dataset.regime = regime.name;
    regimeTextEl.textContent =
      regime.name === 'free' ? 'Free Draw' : `${regime.label} · Re ${regime.reynolds}`;
  }
  const activeSpeed =
    regime.name === 'laminar' ? '0.35' :
    regime.name === 'transitional' ? '1.05' :
    regime.name === 'turbulent' ? '2.15' : null;
  for (const btn of speedChipEls) {
    const active = activeSpeed !== null && btn.dataset.speed === activeSpeed;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function updateHud(force = false, now = performance.now()) {
  syncZoomSlider();
  const zoomStr = formatInfiniteZoom(cam.log2Zoom || 0);
  if (zoomValEl) zoomValEl.textContent = zoomStr;
  if (!force && now - lastHudAt < 250) return;
  lastHudAt = now;
  const stats = refreshLiveStats(now, false);
  const cfg = solver.getConfig();
  const { viewLevel } = selectInfiniteLevels(cam.log2Zoom || 0);
  const splitStr = formatSplitShort(stats?.split);
  const fpsStr = cfg.paused ? 'paused' : `${Math.round(fpsSmoothed)} fps`;
  readoutEl.textContent = `${zoomStr} · L${viewLevel} · ${splitStr} · ${fpsStr}`;
  updateRegimeBadge();
}

function setMode(nextMode) {
  pointerMode = nextMode === 'pan' ? 'pan' : 'stir';
  const isStir = pointerMode === 'stir';
  modeStirBtn.classList.toggle('is-active', isStir);
  modeStirBtn.setAttribute('aria-pressed', String(isStir));
  modePanBtn.classList.toggle('is-active', !isStir);
  modePanBtn.setAttribute('aria-pressed', String(!isStir));
}

function toggleDrawer(forceOpen) {
  const open = typeof forceOpen === 'boolean' ? forceOpen : drawerEl.hidden;
  drawerEl.hidden = !open;
  settingsBtn.classList.toggle('is-active', open);
  settingsBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    refreshLiveStats(performance.now(), true);
  }
}

// Slider bindings
const SLIDER_FIELDS = [
  { id: 'flowSpeed', digits: 2 },
  { id: 'viscosity', digits: 2 },
  { id: 'perturbation', digits: 2 },
  { id: 'cascadeDetail', digits: 2 },
  { id: 'curl', digits: 0 },
  { id: 'streamlines', digits: 2 },
  { id: 'splatRadius', digits: 2 },
  { id: 'bloomIntensity', digits: 2 },
];

const TOGGLE_FIELDS = [
  'sharpAdvection',
  'shading',
  'bloom',
  'sunrays',
  'showLevels',
];

function syncSpeedBar(flowSpeed) {
  const v = Number(flowSpeed);
  if (speedSliderEl) speedSliderEl.value = String(v);
  if (speedValEl) speedValEl.textContent = v.toFixed(2);
}

function syncControlsFromConfig() {
  const cfg = solver.getConfig();
  syncSpeedBar(cfg.flowSpeed);

  for (const { id, digits } of SLIDER_FIELDS) {
    const input = document.getElementById(`ctrl-${id}`);
    const valEl = document.getElementById(`val-${id}`);
    const v = Number(cfg[id]);
    if (input) input.value = String(v);
    if (valEl) valEl.textContent = v.toFixed(digits);
  }

  for (const id of TOGGLE_FIELDS) {
    const input = document.getElementById(`ctrl-${id}`);
    if (input) input.checked = Boolean(cfg[id]);
  }

  for (const btn of document.querySelectorAll('#preset-chips [data-preset]')) {
    const active = btn.dataset.preset === cfg.preset;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  for (const btn of document.querySelectorAll('[data-timescale]')) {
    const active = btn.dataset.timescale === cfg.timeScale;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  for (const btn of document.querySelectorAll('[data-quality]')) {
    const active = btn.dataset.quality === cfg.quality;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  pauseBtn.textContent = cfg.paused ? 'Resume' : 'Pause';
  pauseBtn.classList.toggle('is-active', Boolean(cfg.paused));
  pauseBtn.setAttribute('aria-pressed', String(Boolean(cfg.paused)));
  setDiveSpeed(diveSpeed);
  updateRegimeBadge();
}

for (const { id, digits } of SLIDER_FIELDS) {
  const input = document.getElementById(`ctrl-${id}`);
  const valEl = document.getElementById(`val-${id}`);
  if (!input) continue;
  input.addEventListener('input', () => {
    const v = parseFloat(input.value);
    if (valEl) valEl.textContent = v.toFixed(digits);
    solver.setConfig({ [id]: v });
    if (id === 'flowSpeed') syncSpeedBar(v);
    updateRegimeBadge();
    dismissHint();
  });
}

if (speedSliderEl) {
  speedSliderEl.addEventListener('input', () => {
    const v = parseFloat(speedSliderEl.value);
    solver.setConfig({ flowSpeed: v });
    const ctrl = document.getElementById('ctrl-flowSpeed');
    const valEl = document.getElementById('val-flowSpeed');
    if (ctrl) ctrl.value = String(v);
    if (valEl) valEl.textContent = v.toFixed(2);
    syncSpeedBar(v);
    updateRegimeBadge();
    dismissHint();
  });
}

for (const btn of speedChipEls) {
  btn.addEventListener('click', () => {
    const v = parseFloat(btn.dataset.speed);
    solver.setConfig({ flowSpeed: v });
    const ctrl = document.getElementById('ctrl-flowSpeed');
    const valEl = document.getElementById('val-flowSpeed');
    if (ctrl) ctrl.value = String(v);
    if (valEl) valEl.textContent = v.toFixed(2);
    syncSpeedBar(v);
    updateRegimeBadge();
    dismissHint();
  });
}

for (const id of TOGGLE_FIELDS) {
  const input = document.getElementById(`ctrl-${id}`);
  if (!input) continue;
  input.addEventListener('change', () => {
    solver.setConfig({ [id]: input.checked });
    dismissHint();
  });
}

document.getElementById('preset-chips').addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-preset]');
  if (!btn) return;
  solver.setConfig({ preset: btn.dataset.preset });
  syncControlsFromConfig();
  dismissHint();
});

for (const btn of document.querySelectorAll('[data-timescale]')) {
  btn.addEventListener('click', () => {
    solver.setConfig({ timeScale: btn.dataset.timescale });
    syncControlsFromConfig();
    dismissHint();
  });
}

for (const btn of document.querySelectorAll('[data-quality]')) {
  btn.addEventListener('click', () => {
    solver.setConfig({ quality: btn.dataset.quality });
    solver.resize(size.cssW, size.cssH, size.dpr);
    syncControlsFromConfig();
    dismissHint();
  });
}

modeStirBtn.addEventListener('click', () => {
  setMode('stir');
  dismissHint();
});

modePanBtn.addEventListener('click', () => {
  setMode('pan');
  dismissHint();
});

function bindHoldZoomButton(btn, dir) {
  let holdTimer = 0;
  let held = false;

  const stop = (doTap) => {
    clearTimeout(holdTimer);
    holdTimer = 0;
    if (held) {
      gestures.stopContinuousZoom();
      held = false;
    } else if (doTap) {
      gestures.animateZoomBy(dir > 0 ? 1.45 : 1 / 1.45, size.cssW * 0.5, size.cssH * 0.5);
    }
  };

  btn.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    dismissHint();
    held = false;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      held = true;
      gestures.startContinuousZoom(dir, size.cssW * 0.5, size.cssH * 0.5);
    }, 160);
  });
  btn.addEventListener('pointerup', () => stop(true));
  btn.addEventListener('pointercancel', () => stop(false));
  btn.addEventListener('pointerleave', () => stop(false));
  btn.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      gestures.animateZoomBy(dir > 0 ? 1.45 : 1 / 1.45, size.cssW * 0.5, size.cssH * 0.5);
      dismissHint();
    }
  });
}

bindHoldZoomButton(zoomOutBtn, -1);
bindHoldZoomButton(zoomInBtn, 1);

if (zoomSliderEl) {
  zoomSliderEl.addEventListener('pointerdown', () => {
    zoomSliderDragging = true;
    dismissHint();
  });
  const endSliderDrag = () => {
    zoomSliderDragging = false;
  };
  zoomSliderEl.addEventListener('pointerup', endSliderDrag);
  zoomSliderEl.addEventListener('pointercancel', endSliderDrag);
  zoomSliderEl.addEventListener('change', endSliderDrag);
  zoomSliderEl.addEventListener('input', () => {
    const t = Math.max(0, Math.min(1, parseFloat(zoomSliderEl.value) / 2000));
    const targetLog2 = t * SLIDER_MAX_LOG2_ZOOM;
    if (diveActive && targetLog2 < (cam.log2Zoom || 0) - 0.02) {
      setDive(false);
    }
    gestures.setLogZoomSmooth(targetLog2, size.cssW * 0.5, size.cssH * 0.5);
    dismissHint();
  });
}

function performResetView() {
  if (diveActive) setDive(false);
  gestures.resetView();
  dismissHint();
}

zoomResetBtn.addEventListener('click', performResetView);
badgeResetBtn.addEventListener('click', performResetView);

function setDiveSpeed(v) {
  const clamped = Math.max(0.20, Math.min(1.60, Number(v) || 0.55));
  diveSpeed = clamped;
  if (diveSpeedInput) diveSpeedInput.value = String(clamped);
  if (diveSpeedValEl) diveSpeedValEl.textContent = clamped.toFixed(2);
  return diveSpeed;
}

function setDive(next) {
  const want = Boolean(next);
  if (want === diveActive) return diveActive;
  diveActive = want;
  if (diveActive) {
    diveVel.x = 0;
    diveVel.y = 0;
    diveAnchor.u = 0.5;
    diveAnchor.v = 0.5;
    diveTargetAnchor.u = 0.5;
    diveTargetAnchor.v = 0.5;
    diveSampleCounter = 0;
    diveEmergency = false;
    gestures.cancelAnimations();
    if (solver.getConfig().paused) {
      solver.setConfig({ paused: false });
      syncControlsFromConfig();
    }
    if (!trackEdge) {
      setTrackEdge(true);
    }
    dismissHint();
  }
  if (diveBtn) {
    diveBtn.textContent = diveActive ? 'Stop' : 'Play';
    diveBtn.classList.toggle('is-active', diveActive);
    diveBtn.setAttribute('aria-pressed', String(diveActive));
  }
  updateHud(true);
  return diveActive;
}

function stepDive(dt) {
  if (!diveActive) return;
  const dtSafe = Math.max(0.001, Math.min(0.05, dt || 1 / 60));
  const cssW = Math.max(1, size.cssW || 1);
  const cssH = Math.max(1, size.cssH || 1);
  const aspect = cssW / cssH;

  if (diveSampleCounter % 4 === 0) {
    const steer = solver.sampleDiveSteering(cam, diveAnchor);
    if (Number.isFinite(steer.viewFracA)) {
      cachedViewFracA = steer.viewFracA;
      cachedSplitAt = performance.now();
    }
    diveEmergency = Boolean(steer.emergency);
    if (steer.found) {
      diveTargetAnchor.u = steer.u;
      diveTargetAnchor.v = steer.v;
    } else {
      diveTargetAnchor.u += (0.5 - diveTargetAnchor.u) * 0.2;
      diveTargetAnchor.v += (0.5 - diveTargetAnchor.v) * 0.2;
    }
  }
  diveSampleCounter = (diveSampleCounter + 1) % 64;

  const ka = 1 - Math.exp(-dtSafe / 0.22);
  diveAnchor.u += (diveTargetAnchor.u - diveAnchor.u) * ka;
  diveAnchor.v += (diveTargetAnchor.v - diveAnchor.v) * ka;

  let vDesX = 0;
  let vDesY = 0;
  if (trackEdge) {
    const zoomRate = diveSpeed * Math.LN2;
    const offU = diveAnchor.u - 0.5;
    const offV = diveAnchor.v - 0.5;
    const offX = offU * aspect;
    const offY = offV;
    const rScreen = Math.hypot(offU, offV);
    const softT = Math.max(0, Math.min(1, (rScreen - 0.04) / 0.12));
    const soft = diveEmergency ? 1.0 : (softT * softT * (3 - 2 * softT));
    const gain = diveEmergency ? (zoomRate + 1.30) : (zoomRate + 0.55);
    const vMax = diveEmergency ? 0.33 : 0.25;
    vDesX = offX * gain * soft;
    vDesY = offY * gain * soft;
    const vMag = Math.hypot(vDesX, vDesY);
    if (vMag > vMax) {
      vDesX *= vMax / vMag;
      vDesY *= vMax / vMag;
    }
  }

  const kv = 1 - Math.exp(-dtSafe / 0.22);
  let dvX = (vDesX - diveVel.x) * kv;
  let dvY = (vDesY - diveVel.y) * kv;
  const aMax = diveEmergency ? 0.80 : 0.46;
  const maxDv = aMax * dtSafe;
  const dvMag = Math.hypot(dvX, dvY);
  if (dvMag > maxDv) {
    dvX *= maxDv / dvMag;
    dvY *= maxDv / dvMag;
  }
  diveVel.x += dvX;
  diveVel.y += dvY;

  zoomByLog2AtScreenPoint(
    cam,
    diveSpeed * dtSafe,
    cssW * 0.5,
    cssH * 0.5,
    cssW,
    cssH
  );
  const dOct = Math.max(0, (cam.log2Zoom || 0) - (cam.baseOctave || 0));
  const { h: vh } = viewportLocalSize(aspect, dOct);
  cam.relX += diveVel.x * vh * dtSafe;
  cam.relY += diveVel.y * vh * dtSafe;
  clampCamera(cam, aspect);
}

function focusNearestEdgeSmooth(fast = false) {
  const findFn = solver.findBalancedBoundary || solver.findNearestBoundary;
  const res = findFn(cam);
  if (res && res.found) {
    const rx = typeof res.relX === 'number' ? res.relX : res.wx;
    const ry = typeof res.relY === 'number' ? res.relY : res.wy;
    gestures.animatePanLocal(rx, ry, fast ? 0.038 : 0.075);
  }
}

function setTrackEdge(next) {
  trackEdge = Boolean(next);
  trackFrameCounter = 0;
  lastTrackBaseOctave = cam.baseOctave || 0;
  if (edgeBtn) {
    edgeBtn.classList.toggle('is-active', trackEdge);
    edgeBtn.setAttribute('aria-pressed', String(trackEdge));
  }
  if (trackEdge && (cam.log2Zoom || 0) > 0.07) {
    focusNearestEdgeSmooth(false);
  }
}

function stepBoundaryTrack() {
  if (!trackEdge || diveActive) return;
  if ((cam.log2Zoom || 0) <= 0.07) {
    trackFrameCounter = 0;
    lastTrackBaseOctave = cam.baseOctave || 0;
    return;
  }
  const curBase = cam.baseOctave || 0;
  const rebased = curBase !== lastTrackBaseOctave;
  if (rebased) {
    lastTrackBaseOctave = curBase;
  }
  const zooming = diveActive || gestures.isZooming();
  const period = diveActive ? 1 : (zooming ? 2 : 4);
  if (rebased || trackFrameCounter % period === 0) {
    focusNearestEdgeSmooth(zooming);
  }
  trackFrameCounter = (trackFrameCounter + 1) % 60;
}

if (diveBtn) {
  diveBtn.addEventListener('click', () => {
    setDive(!diveActive);
    dismissHint();
  });
}

if (diveSpeedInput) {
  diveSpeedInput.addEventListener('input', () => {
    setDiveSpeed(parseFloat(diveSpeedInput.value));
    dismissHint();
  });
}

if (edgeBtn) {
  edgeBtn.addEventListener('click', () => {
    setTrackEdge(!trackEdge);
    dismissHint();
  });
}

if (pulseBtn) {
  pulseBtn.addEventListener('click', () => {
    solver.splatBurst(10, cam);
    updateHud(true);
    dismissHint();
  });
}

pauseBtn.addEventListener('click', () => {
  const next = !solver.getConfig().paused;
  if (next && diveActive) setDive(false);
  solver.setConfig({ paused: next });
  syncControlsFromConfig();
  updateHud(true);
  dismissHint();
});

settingsBtn.addEventListener('click', () => {
  toggleDrawer();
  dismissHint();
});

closeSettingsBtn.addEventListener('click', () => toggleDrawer(false));

document.getElementById('act-burst').addEventListener('click', () => {
  solver.splatBurst(12, cam);
  dismissHint();
});

document.getElementById('act-clear').addEventListener('click', () => {
  solver.clear();
  dismissHint();
});

document.getElementById('act-reset').addEventListener('click', performResetView);

window.addEventListener('keydown', (ev) => {
  const tag = ev.target && ev.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  if (ev.code === 'Space') {
    ev.preventDefault();
    solver.splatBurst(10, cam);
    dismissHint();
  } else if (ev.key === 'z' || ev.key === 'Z') {
    setDive(!diveActive);
    dismissHint();
  } else if (ev.key === 'p' || ev.key === 'P') {
    const next = !solver.getConfig().paused;
    if (next && diveActive) setDive(false);
    solver.setConfig({ paused: next });
    syncControlsFromConfig();
    updateHud(true);
    dismissHint();
  } else if (ev.key === '+' || ev.key === '=') {
    gestures.animateZoomBy(1.5, size.cssW * 0.5, size.cssH * 0.5);
    dismissHint();
  } else if (ev.key === '-' || ev.key === '_') {
    gestures.animateZoomBy(1 / 1.5, size.cssW * 0.5, size.cssH * 0.5);
    dismissHint();
  } else if (ev.key === '0' || ev.key === 'r' || ev.key === 'R') {
    performResetView();
  } else if (ev.key === 'g' || ev.key === 'G') {
    toggleDrawer();
    dismissHint();
  } else if (ev.key === 'e' || ev.key === 'E') {
    setTrackEdge(!trackEdge);
    dismissHint();
  } else if (ev.key === 'l' || ev.key === 'L') {
    solver.setConfig({ showLevels: !solver.getConfig().showLevels });
    syncControlsFromConfig();
    dismissHint();
  }
});

function tick(now) {
  if (manualClock) {
    rafId = null;
    return;
  }
  let dt = lastFrameDt;
  if (prevRafTime !== null) {
    const raw = (now - prevRafTime) / 1000;
    if (raw > 0.001 && raw < 0.25) {
      dt = raw;
      lastFrameDt = raw;
    }
  }
  prevRafTime = now;

  const instFps = 1 / Math.max(0.001, dt);
  fpsSmoothed = fpsSmoothed * 0.9 + instFps * 0.1;

  stepDive(dt);
  stepBoundaryTrack();
  gestures.stepAnimation(dt);
  const splats = pendingSplats.length ? pendingSplats.splice(0, pendingSplats.length) : [];
  solver.step(dt, cam, splats);
  solver.render(cam);
  updateHud(false, now);

  rafId = requestAnimationFrame(tick);
}

setTrackEdge(true);
syncControlsFromConfig();
updateHud(true);
rafId = requestAnimationFrame(tick);

function snapshotCam() {
  return {
    baseOctave: cam.baseOctave || 0,
    log2Zoom: cam.log2Zoom || 0,
    relX: cam.relX || 0,
    relY: cam.relY || 0,
    cx: cam.cx,
    cy: cam.cy,
    zoom: cam.zoom,
  };
}

window.__turbulence = {
  state() {
    const config = solver.getConfig();
    return {
      cam: snapshotCam(),
      log2Zoom: cam.log2Zoom || 0,
      baseOctave: cam.baseOctave || 0,
      diveActive,
      diveSpeed,
      diveVel: { x: diveVel.x, y: diveVel.y },
      split: lastStats?.split || null,
      stats: solver.getStats(cam),
      regime: solver.getRegime(),
      fps: Math.round(fpsSmoothed * 10) / 10,
      mode: pointerMode,
      trackEdge,
      preset: config.preset,
      config,
    };
  },
  setDive(active) {
    const res = setDive(active);
    solver.render(cam);
    updateHud(true);
    return res;
  },
  setDiveSpeed(v) {
    return setDiveSpeed(v);
  },
  setManualClock(enabled) {
    manualClock = Boolean(enabled);
    if (manualClock) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    } else if (rafId === null) {
      prevRafTime = null;
      rafId = requestAnimationFrame(tick);
    }
    return manualClock;
  },
  setLogZoom(log2Zoom) {
    gestures.cancelAnimations();
    const target = Math.max(0, Number(log2Zoom) || 0);
    const aspect = size.cssW / Math.max(1, size.cssH);
    const sel = selectInfiniteLevels(target);
    if (target === 0) {
      cam.baseOctave = 0;
      cam.log2Zoom = 0;
      cam.relX = 0;
      cam.relY = 0;
    } else if (Math.abs(target - (cam.log2Zoom || 0)) > 8 || sel.baseOctave !== (cam.baseOctave || 0)) {
      cam.log2Zoom = target;
    } else {
      zoomByLog2AtScreenPoint(
        cam,
        target - (cam.log2Zoom || 0),
        size.cssW * 0.5,
        size.cssH * 0.5,
        size.cssW,
        size.cssH
      );
    }
    clampCamera(cam, aspect);
    solver.render(cam);
    refreshLiveStats(performance.now(), true);
    updateHud(true);
    return snapshotCam();
  },
  measureStatistics() {
    return refreshLiveStats(performance.now(), true);
  },
  setTrackEdge(next) {
    setTrackEdge(next);
    solver.render(cam);
    updateHud(true);
    return trackEdge;
  },
  focusBoundary() {
    gestures.cancelAnimations();
    const findFn = solver.findBalancedBoundary || solver.findNearestBoundary;
    const res = findFn(cam);
    if (res && res.found) {
      if (typeof res.relX === 'number') cam.relX = res.relX;
      else if (typeof res.wx === 'number' && (cam.baseOctave || 0) === 0) cam.relX = res.wx;
      if (typeof res.relY === 'number') cam.relY = res.relY;
      else if (typeof res.wy === 'number' && (cam.baseOctave || 0) === 0) cam.relY = res.wy;
      clampCamera(cam, size.cssW / Math.max(1, size.cssH));
      solver.render(cam);
      updateHud(true);
    }
    return { ...res, ...snapshotCam() };
  },
  setCamera(patch = {}) {
    gestures.cancelAnimations();
    if (typeof patch.baseOctave === 'number') {
      cam.baseOctave = Math.max(0, Math.floor(patch.baseOctave));
    }
    if (typeof patch.log2Zoom === 'number') {
      cam.log2Zoom = Math.max(0, patch.log2Zoom);
    } else if (typeof patch.zoom === 'number') {
      cam.log2Zoom = Math.log2(Math.max(1, patch.zoom));
      if (cam.log2Zoom < 1e-6) {
        cam.baseOctave = 0;
      }
    }
    if (typeof patch.relX === 'number') {
      cam.relX = patch.relX;
    } else if (typeof patch.cx === 'number' && (cam.baseOctave || 0) === 0) {
      cam.relX = patch.cx;
    }
    if (typeof patch.relY === 'number') {
      cam.relY = patch.relY;
    } else if (typeof patch.cy === 'number' && (cam.baseOctave || 0) === 0) {
      cam.relY = patch.cy;
    }
    clampCamera(cam, size.cssW / Math.max(1, size.cssH));
    solver.render(cam);
    refreshLiveStats(performance.now(), true);
    updateHud(true);
    return snapshotCam();
  },
  zoomAt(factor, sx, sy) {
    gestures.cancelAnimations();
    const cx = sx ?? size.cssW * 0.5;
    const cy = sy ?? size.cssH * 0.5;
    zoomByLog2AtScreenPoint(cam, Math.log2(Math.max(1e-6, factor)), cx, cy, size.cssW, size.cssH);
    solver.render(cam);
    updateHud(true);
    return snapshotCam();
  },
  setPreset(name) {
    solver.setConfig({ preset: name });
    syncControlsFromConfig();
    return solver.getConfig().preset;
  },
  setConfig(patch) {
    solver.setConfig(patch);
    syncControlsFromConfig();
    updateHud(true);
    return solver.getConfig();
  },
  stepFrames(n, dt = 1 / 60) {
    const count = Math.max(0, Math.floor(n));
    for (let i = 0; i < count; i++) {
      stepDive(dt);
      stepBoundaryTrack();
      gestures.stepAnimation(dt);
      const splats = pendingSplats.length ? pendingSplats.splice(0, pendingSplats.length) : [];
      solver.step(dt, cam, splats);
    }
    solver.render(cam);
    refreshLiveStats(performance.now(), true);
    updateHud(true);
    return this.state();
  },
  splat(wx, wy, vx, vy, rgb = { r: 0.2, g: 0.9, b: 1.0 }, radius) {
    const r = Array.isArray(rgb) ? rgb[0] : (rgb?.r ?? 0.2);
    const g = Array.isArray(rgb) ? rgb[1] : (rgb?.g ?? 0.9);
    const b = Array.isArray(rgb) ? rgb[2] : (rgb?.b ?? 1.0);
    const dOct = (cam.log2Zoom || 0) - (cam.baseOctave || 0);
    const rad = typeof radius === 'number' ? radius : solver.getConfig().splatRadius * 0.09 * Math.pow(2, -dOct);
    pendingSplats.push({ x: wx, y: wy, vx, vy, radius: rad, r, g, b });
  },
  burst(n = 10) {
    solver.splatBurst(n, cam);
    solver.render(cam);
    updateHud(true);
  },
  clear() {
    pendingSplats.length = 0;
    solver.clear();
    solver.render(cam);
    updateHud(true);
  },
  resetView() {
    if (diveActive) setDive(false);
    gestures.cancelAnimations();
    cam.baseOctave = 0;
    cam.log2Zoom = 0;
    cam.relX = 0;
    cam.relY = 0;
    cam.cx = 0;
    cam.cy = 0;
    cam.zoom = 1.0;
    clampCamera(cam, size.cssW / Math.max(1, size.cssH));
    solver.render(cam);
    refreshLiveStats(performance.now(), true);
    updateHud(true);
    return snapshotCam();
  },
  sampleSharpness() {
    return solver.sampleSharpness();
  },
  sampleTransitionSeam() {
    return solver.sampleTransitionSeam(cam);
  },
};
