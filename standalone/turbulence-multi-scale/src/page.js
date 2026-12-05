import '../../fenchel-nielsen/src/frame-clock.js';
import {
  MAX_ZOOM,
  createCamera,
  clampCamera,
  zoomAtScreenPoint,
  selectDisplayLevels,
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
const edgeBtn = document.getElementById('btn-edge');
const pulseBtn = document.getElementById('btn-pulse');
const pauseBtn = document.getElementById('btn-pause');
const settingsBtn = document.getElementById('btn-settings');
const closeSettingsBtn = document.getElementById('btn-close-settings');
const drawerEl = document.getElementById('settings-drawer');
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
const pendingSplats = [];
let fpsSmoothed = 60;
let lastHudAt = 0;
let prevRafTime = null;
let lastFrameDt = 1 / 60;
let rafId = 0;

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
      if (cam.zoom > 1.05 && trackEdge) setTrackEdge(false);
    },
    onInteract: dismissHint,
    onRefreshSize: refreshSizeFromRect,
  }
);

function formatZoom(z) {
  if (z >= 999500) return `${(z / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M×`;
  if (z >= 1000) return `${(z / 1000).toFixed(z >= 10000 ? 0 : 1)}k×`;
  if (z >= 10) return `${Math.round(z)}×`;
  return `${z.toFixed(1)}×`;
}

const LOG_MAX_ZOOM = Math.log(MAX_ZOOM);
let zoomSliderDragging = false;

function zoomToSliderVal(z) {
  return Math.round((Math.log(Math.max(1, z)) / LOG_MAX_ZOOM) * 2000);
}

function syncZoomSlider() {
  if (!zoomSliderEl || zoomSliderDragging) return;
  zoomSliderEl.value = String(zoomToSliderVal(cam.zoom));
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
  if (zoomValEl) zoomValEl.textContent = formatZoom(cam.zoom);
  if (!force && now - lastHudAt < 250) return;
  lastHudAt = now;
  const cfg = solver.getConfig();
  const { viewLevel } = selectDisplayLevels(cam.zoom);
  const fpsStr = cfg.paused ? 'paused' : `${Math.round(fpsSmoothed)} fps`;
  readoutEl.textContent = `${formatZoom(cam.zoom)} · L${viewLevel} · ${fpsStr}`;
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
    const targetZ = Math.pow(MAX_ZOOM, t);
    gestures.setZoomSmooth(targetZ, size.cssW * 0.5, size.cssH * 0.5);
    dismissHint();
  });
}

zoomResetBtn.addEventListener('click', () => {
  gestures.resetView();
  dismissHint();
});

badgeResetBtn.addEventListener('click', () => {
  gestures.resetView();
  dismissHint();
});

function focusNearestEdgeSmooth(fast = false) {
  const res = solver.findNearestBoundary(cam);
  if (res.found) {
    gestures.animatePanTo(res.wx, res.wy, fast ? 0.032 : 0.065);
  }
}

function setTrackEdge(next) {
  trackEdge = Boolean(next);
  trackFrameCounter = 0;
  if (edgeBtn) {
    edgeBtn.classList.toggle('is-active', trackEdge);
    edgeBtn.setAttribute('aria-pressed', String(trackEdge));
  }
  if (trackEdge && cam.zoom > 1.05) {
    focusNearestEdgeSmooth(false);
  }
}

function stepBoundaryTrack() {
  if (!trackEdge) return;
  if (cam.zoom <= 1.05) {
    trackFrameCounter = 0;
    return;
  }
  const zooming = gestures.isZooming();
  const period = zooming ? 2 : 4;
  if (trackFrameCounter % period === 0) {
    focusNearestEdgeSmooth(zooming);
  }
  trackFrameCounter = (trackFrameCounter + 1) % 60;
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

document.getElementById('act-reset').addEventListener('click', () => {
  gestures.resetView();
  dismissHint();
});

window.addEventListener('keydown', (ev) => {
  const tag = ev.target && ev.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  if (ev.code === 'Space') {
    ev.preventDefault();
    solver.splatBurst(10, cam);
    dismissHint();
  } else if (ev.key === 'p' || ev.key === 'P') {
    solver.setConfig({ paused: !solver.getConfig().paused });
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
    gestures.resetView();
    dismissHint();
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

window.__turbulence = {
  state() {
    const config = solver.getConfig();
    return {
      cam: { cx: cam.cx, cy: cam.cy, zoom: cam.zoom },
      stats: solver.getStats(cam),
      regime: solver.getRegime(),
      fps: Math.round(fpsSmoothed * 10) / 10,
      mode: pointerMode,
      trackEdge,
      preset: config.preset,
      config,
    };
  },
  setTrackEdge(next) {
    setTrackEdge(next);
    solver.render(cam);
    updateHud(true);
    return trackEdge;
  },
  focusBoundary() {
    gestures.cancelAnimations();
    const res = solver.findNearestBoundary(cam);
    if (res.found) {
      cam.cx = res.wx;
      cam.cy = res.wy;
      clampCamera(cam, size.cssW / Math.max(1, size.cssH));
      solver.render(cam);
      updateHud(true);
    }
    return { ...res, cx: cam.cx, cy: cam.cy, zoom: cam.zoom };
  },
  setCamera(patch = {}) {
    gestures.cancelAnimations();
    if (typeof patch.cx === 'number') cam.cx = patch.cx;
    if (typeof patch.cy === 'number') cam.cy = patch.cy;
    if (typeof patch.zoom === 'number') cam.zoom = patch.zoom;
    clampCamera(cam, size.cssW / Math.max(1, size.cssH));
    solver.render(cam);
    updateHud(true);
    return { cx: cam.cx, cy: cam.cy, zoom: cam.zoom };
  },
  zoomAt(factor, sx, sy) {
    gestures.cancelAnimations();
    const cx = sx ?? size.cssW * 0.5;
    const cy = sy ?? size.cssH * 0.5;
    zoomAtScreenPoint(cam, factor, cx, cy, size.cssW, size.cssH);
    solver.render(cam);
    updateHud(true);
    return { cx: cam.cx, cy: cam.cy, zoom: cam.zoom };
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
      stepBoundaryTrack();
      gestures.stepAnimation(dt);
      const splats = pendingSplats.length ? pendingSplats.splice(0, pendingSplats.length) : [];
      solver.step(dt, cam, splats);
    }
    solver.render(cam);
    updateHud(true);
    return this.state();
  },
  splat(wx, wy, vx, vy, rgb = { r: 0.2, g: 0.9, b: 1.0 }, radius) {
    const r = Array.isArray(rgb) ? rgb[0] : (rgb?.r ?? 0.2);
    const g = Array.isArray(rgb) ? rgb[1] : (rgb?.g ?? 0.9);
    const b = Array.isArray(rgb) ? rgb[2] : (rgb?.b ?? 1.0);
    const rad = typeof radius === 'number' ? radius : (solver.getConfig().splatRadius * 0.09) / cam.zoom;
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
    gestures.cancelAnimations();
    cam.cx = 0;
    cam.cy = 0;
    cam.zoom = 1.0;
    clampCamera(cam, size.cssW / Math.max(1, size.cssH));
    solver.render(cam);
    updateHud(true);
    return { cx: cam.cx, cy: cam.cy, zoom: cam.zoom };
  },
  sampleSharpness() {
    return solver.sampleSharpness();
  },
};
