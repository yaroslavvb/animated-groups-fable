// page.js — Standalone 238 Voronoi fast-scrolling playground entry point.
// Loaded first: WebKit cross-origin 120 Hz frame clock relay.
import './frame-clock.js';

import {
  I3, ORIGIN, mul, inv, apply, tx, ty, tidy,
  straightStep, uhpStep, rotateAbout,
  psuI, psuMul, so21ToPSU, genLog, genIsZero, psuMaxTravel,
} from './hyp.js';
import { V_INIT, reanchorCamera } from './voronoi-238.js';
import { CHARTS, CHART_NAMES } from './chart.js';
import { createVoronoi238Renderer } from './renderer.js';
import { attachGestures } from './gestures.js';
import { requestFrame, cancelFrame, onHandover, onClock, setFramesAhead } from './ahead.js';
import { createPacer } from './pacer.js';
import { createSyncMonitor } from './vsync.js';

const $ = (id) => document.getElementById(id);

// Parse URL hash / query overrides cleanly
function readParams() {
  const out = {
    chart: 'disc',
    rate: 'native',
    blur: 0,
    blurMode: 'flow',
    palette: 'bright',
    theme: null, // null = follow prefers-color-scheme
    marks: true,
    speed: 2.5,
    play: false,
    sync: 'ahead',
  };
  const applyRaw = (raw) => {
    if (!raw) return;
    let q;
    try { q = new URLSearchParams(String(raw).replace(/^[?#]/, '')); } catch { return; }
    const ch = q.get('chart');
    if (ch === 'disc' || ch === 'uhp' || ch === 'klein') out.chart = ch;
    const rate = q.get('rate');
    if (rate === 'native' || rate === '120' || rate === '120hz') out.rate = 'native';
    else if (rate === '60' || rate === '60hz') out.rate = '60hz';
    else if (rate === '30' || rate === '30hz') out.rate = '30hz';
    const blur = q.get('blur');
    if (blur !== null && blur !== '') {
      const n = Number(blur);
      if (Number.isFinite(n)) out.blur = Math.max(0, Math.min(2, Math.round(n)));
    }
    const bm = q.get('mode') || q.get('bmode');
    if (bm === 'flow' || bm === 'exact') out.blurMode = bm;
    const pal = q.get('palette') || q.get('pal');
    if (pal === 'bright' || pal === 'classic') out.palette = pal;
    const th = q.get('theme');
    if (th === 'dark' || th === 'light') out.theme = th;
    const mk = q.get('marks');
    if (mk === '0' || mk === 'false') out.marks = false;
    else if (mk === '1' || mk === 'true') out.marks = true;
    const sp = q.get('speed');
    if (sp !== null && sp !== '') {
      const n = Number(sp);
      if (Number.isFinite(n)) out.speed = Math.max(0.2, Math.min(10, n));
    }
    const pl = q.get('play');
    if (pl === '1' || pl === 'true') out.play = true;
    const sy = q.get('sync');
    if (sy === 'direct') out.sync = 'direct';
  };
  if (typeof location !== 'undefined') {
    applyRaw(location.search);
    applyRaw(location.hash);
  }
  return out;
}

const initCfg = readParams();
if (initCfg.sync === 'direct') setFramesAhead(false);

const mqDark = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-color-scheme: dark)') : null;

const state = {
  chart: initCfg.chart,
  rate: initCfg.rate,
  blur: initCfg.blur,
  blurMode: initCfg.blurMode,
  palette: initCfg.palette,
  themeOverride: initCfg.theme,
  marks: initCfg.marks,
  speed: initCfg.speed,
  playing: initCfg.play,
  view: V_INIT.slice(),
  ref: ORIGIN.slice(),
};

const isDark = () => (state.themeOverride ? state.themeOverride === 'dark' : !!(mqDark && mqDark.matches));

function applyThemeAttr() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
}
applyThemeAttr();

// DOM references
const glCanvas = $('gl');
const fpsCanvas = $('fps-c');
const fpsCtx = fpsCanvas.getContext('2d');
const fpsBtn = $('fps-meter');
const chartLabelEl = $('chart-label');
const chartBtn = $('chart-btn');
const playBtn = $('play-btn');
const resetBtn = $('reset-btn');
const speedIn = $('speed-in');
const speedValEl = $('speed-val');
const blurModeSeg = $('blur-mode-seg');
const marksBtn = $('marks-btn');
const themeBtn = $('theme-btn');

const renderer = createVoronoi238Renderer(glCanvas);
const pacer = createPacer({ rate: state.rate, shutter: state.blur });
const syncMon = createSyncMonitor();

onClock((t) => syncMon.clock(t));
onHandover((t, tookMs) => syncMon.handed(t, tookMs));

// Camera motion accumulation within the current frame (for exact Lie-group motion blur)
let frameAccH = psuI();
let frameMoved = false;
let dirty = true;
let lastFrameBlurred = false;
let rafId = 0;
let speedPxSec = 0;
let frameCount = 0;
let lastActiveAt = 0;
let idleTicks = 0;

// Trace buffer (opt-in via window.v238.trace.start() for automated 120 Hz audits)
const trace = {
  on: false,
  frames: [],
  start() { this.frames.length = 0; this.on = true; },
  stop() { this.on = false; return this.frames.slice(); },
};

function applyScreenMotion(S) {
  // Screen point p_prev moved to p_now = S * p_prev, so view (screen -> canonical) updates as view * inv(S)
  state.view = reanchorCamera(mul(state.view, inv(S)));
  frameAccH = psuMul(so21ToPSU(S), frameAccH);
  frameMoved = true;
  dirty = true;
}

const gestures = attachGestures(glCanvas, {
  getChart: () => state.chart,
  onPan(from, to, _batch, anew) {
    // Stop auto-play if user actively grabs/scrolls
    if (state.playing && (gestures.hasHand() || !anew)) {
      setPlaying(false);
    }
    if (state.chart === 'uhp') {
      const S = uhpStep(from[0], from[1], to[0], to[1]);
      applyScreenMotion(S);
      state.ref = ORIGIN.slice();
      return;
    }
    if (anew) state.ref = ORIGIN.slice();
    const res = straightStep(from, to, state.ref);
    const S = res && res.S ? res.S : res;
    if (res && res.ref) state.ref = res.ref;
    applyScreenMotion(S);
  },
  onPanEnd() {
    state.ref = ORIGIN.slice();
  },
  onTurn(pt, angle) {
    if (state.playing) setPlaying(false);
    const S = rotateAbout(pt, angle);
    applyScreenMotion(S);
    state.ref = ORIGIN.slice();
  },
  onReset() {
    resetView();
  },
  onMotion() {
    request();
  },
  onResize() {
    dirty = true;
    request();
  },
});

function writeHash() {
  if (typeof history === 'undefined' || !history.replaceState) return;
  const p = new URLSearchParams();
  if (state.chart !== 'disc') p.set('chart', state.chart);
  if (state.rate !== 'native') p.set('rate', state.rate);
  if (state.blur !== 0) p.set('blur', String(state.blur));
  if (state.blurMode !== 'flow') p.set('mode', state.blurMode);
  if (state.palette !== 'bright') p.set('palette', state.palette);
  if (state.themeOverride) p.set('theme', state.themeOverride);
  if (!state.marks) p.set('marks', '0');
  if (Math.abs(state.speed - 2.5) > 0.05) p.set('speed', state.speed.toFixed(1));
  if (state.playing) p.set('play', '1');
  const qs = p.toString();
  const next = qs ? '#' + qs : location.pathname + location.search;
  try { history.replaceState(null, '', next); } catch {}
}

function syncUI() {
  chartBtn.dataset.chart = state.chart;
  chartLabelEl.textContent = CHART_NAMES[state.chart];
  playBtn.setAttribute('aria-pressed', String(state.playing));
  marksBtn.setAttribute('aria-pressed', String(state.marks));
  themeBtn.setAttribute('aria-pressed', String(isDark()));
  speedIn.value = String(state.speed);
  speedValEl.textContent = `${state.speed.toFixed(1)} u/s`;
  blurModeSeg.dataset.dim = state.blur === 0 ? '1' : '0';

  for (const el of document.querySelectorAll('[data-rate]')) {
    el.setAttribute('aria-pressed', String(el.dataset.rate === state.rate));
  }
  for (const el of document.querySelectorAll('[data-blur]')) {
    el.setAttribute('aria-pressed', String(Number(el.dataset.blur) === state.blur));
  }
  for (const el of document.querySelectorAll('[data-bmode]')) {
    el.setAttribute('aria-pressed', String(el.dataset.bmode === state.blurMode));
  }
  for (const el of document.querySelectorAll('[data-pal]')) {
    el.setAttribute('aria-pressed', String(el.dataset.pal === state.palette));
  }
}

function setChart(ch) {
  if (!CHARTS.includes(ch)) return;
  state.chart = ch;
  state.ref = ORIGIN.slice();
  dirty = true;
  syncUI();
  writeHash();
  request();
}

function setRate(r) {
  state.rate = r === '60hz' || r === '30hz' ? r : 'native';
  pacer.setRate(state.rate);
  dirty = true;
  syncUI();
  writeHash();
  request();
}

function setBlur(b) {
  state.blur = Math.max(0, Math.min(2, Math.round(Number(b) || 0)));
  pacer.setShutter(state.blur);
  dirty = true;
  syncUI();
  writeHash();
  request();
}

function setBlurMode(m) {
  state.blurMode = m === 'exact' ? 'exact' : 'flow';
  dirty = true;
  syncUI();
  writeHash();
  request();
}

function setPalette(p) {
  state.palette = p === 'classic' ? 'classic' : 'bright';
  dirty = true;
  syncUI();
  writeHash();
  request();
}

function setTheme(t) {
  state.themeOverride = t === 'dark' || t === 'light' ? t : null;
  applyThemeAttr();
  dirty = true;
  syncUI();
  writeHash();
  request();
}

function setMarks(v) {
  state.marks = !!v;
  dirty = true;
  syncUI();
  writeHash();
  request();
}

function setSpeed(v) {
  const n = Math.max(0.2, Math.min(10, Number(v) || 2.5));
  state.speed = Math.round(n * 10) / 10;
  speedValEl.textContent = `${state.speed.toFixed(1)} u/s`;
  speedIn.value = String(state.speed);
  writeHash();
  dirty = true;
  request();
}

function setPlaying(v) {
  state.playing = !!v;
  if (state.playing) gestures.stop();
  syncUI();
  writeHash();
  dirty = true;
  request();
}

function resetView() {
  gestures.stop();
  state.view = V_INIT.slice();
  state.ref = ORIGIN.slice();
  dirty = true;
  request();
}

// Coalesced slider scrub on rAF (preserves 120 Hz zero-jank invariant)
let pendingSpeed = null;
speedIn.addEventListener('input', () => {
  pendingSpeed = Number(speedIn.value);
  speedValEl.textContent = `${pendingSpeed.toFixed(1)} u/s`;
  request();
});
speedIn.addEventListener('change', () => {
  if (pendingSpeed !== null) { setSpeed(pendingSpeed); pendingSpeed = null; }
});

chartBtn.addEventListener('click', () => {
  const idx = (CHARTS.indexOf(state.chart) + 1) % CHARTS.length;
  setChart(CHARTS[idx]);
});
playBtn.addEventListener('click', () => setPlaying(!state.playing));
resetBtn.addEventListener('click', resetView);
marksBtn.addEventListener('click', () => setMarks(!state.marks));
themeBtn.addEventListener('click', () => setTheme(isDark() ? 'light' : 'dark'));
fpsBtn.addEventListener('click', () => { syncMon.reset(); drawMeter(performance.now(), true); });

for (const el of document.querySelectorAll('[data-rate]')) {
  el.addEventListener('click', () => setRate(el.dataset.rate));
}
for (const el of document.querySelectorAll('[data-blur]')) {
  el.addEventListener('click', () => setBlur(Number(el.dataset.blur)));
}
for (const el of document.querySelectorAll('[data-bmode]')) {
  el.addEventListener('click', () => setBlurMode(el.dataset.bmode));
}
for (const el of document.querySelectorAll('[data-pal]')) {
  el.addEventListener('click', () => setPalette(el.dataset.pal));
}

if (mqDark) {
  mqDark.addEventListener('change', () => {
    if (!state.themeOverride) {
      applyThemeAttr();
      dirty = true;
      syncUI();
      request();
    }
  });
}

// Keyboard shortcuts
window.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const tag = ev.target && ev.target.tagName;
  if (tag === 'INPUT' && ev.key !== ' ' && ev.key !== 'Escape') return;
  if (ev.key === ' ') { ev.preventDefault(); setPlaying(!state.playing); }
  else if (ev.key === 'r' || ev.key === 'R' || ev.key === '0') resetView();
  else if (ev.key === 'c' || ev.key === 'C') {
    const idx = (CHARTS.indexOf(state.chart) + 1) % CHARTS.length;
    setChart(CHARTS[idx]);
  }
  else if (ev.key === 'b' || ev.key === 'B') setBlur((state.blur + 1) % 3);
  else if (ev.key === 'f' || ev.key === 'F') {
    const order = ['native', '60hz', '30hz'];
    setRate(order[(order.indexOf(state.rate) + 1) % order.length]);
  }
  else if (ev.key === 'p' || ev.key === 'P') setPalette(state.palette === 'bright' ? 'classic' : 'bright');
  else if (ev.key === 'm' || ev.key === 'M') setMarks(!state.marks);
  else if (ev.key === 't' || ev.key === 'T') setTheme(isDark() ? 'light' : 'dark');
  else if (ev.key === ']' || ev.key === '+' || ev.key === '=') setSpeed(state.speed + 0.5);
  else if (ev.key === '[' || ev.key === '-') setSpeed(state.speed - 0.5);
  else if (ev.key === 'ArrowLeft') { ev.preventDefault(); gestures.injectWheel(120, 0); }
  else if (ev.key === 'ArrowRight') { ev.preventDefault(); gestures.injectWheel(-120, 0); }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); gestures.injectWheel(0, 120); }
  else if (ev.key === 'ArrowDown') { ev.preventDefault(); gestures.injectWheel(0, -120); }
});

// Zero-DOM-churn canvas sync telemetry bar (updated at <= 10 Hz unless forced)
let lastMeterAt = -1e9;
let meterW = 0, meterH = 0, meterDpr = 0;

function drawMeter(now, force = false) {
  if (!force && now - lastMeterAt < 100) return;
  lastMeterAt = now;
  const s = syncMon.get(now);
  const dark = isDark();
  const fpsStr = s.moving && s.fps > 0 ? `${s.fps} fps` : '— fps';
  const hzStr = `${s.clockHz} Hz`;
  const skipStr = s.skips === 1 ? '1 skip' : `${s.skips} skips`;
  const spdStr = s.moving && speedPxSec >= 10 ? ` · ${Math.round(speedPxSec)} px/s` : '';
  const msStr = s.moving && s.jsMs > 0 ? ` · ${s.jsMs.toFixed(2)} ms` : '';
  const text = `${fpsStr} · ${hzStr} · ${skipStr}${spdStr}${msStr}`;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const wCss = 340, hCss = 18;
  const pw = Math.round(wCss * dpr), ph = Math.round(hCss * dpr);
  if (meterW !== pw || meterH !== ph || meterDpr !== dpr) {
    fpsCanvas.width = pw;
    fpsCanvas.height = ph;
    fpsCanvas.style.width = wCss + 'px';
    fpsCanvas.style.height = hCss + 'px';
    meterW = pw; meterH = ph; meterDpr = dpr;
  }

  fpsCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fpsCtx.clearRect(0, 0, wCss, hCss);
  fpsCtx.font = '500 12px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif';
  fpsCtx.textBaseline = 'middle';
  fpsCtx.textAlign = 'right';
  const tw = fpsCtx.measureText(text).width;
  const dotX = Math.max(6, wCss - tw - 11);

  fpsCtx.beginPath();
  fpsCtx.arc(dotX, hCss / 2, 3.6, 0, 2 * Math.PI);
  if (s.recentSkip) {
    fpsCtx.fillStyle = '#ff3b30';
    fpsCtx.fill();
  } else if (s.moving) {
    fpsCtx.fillStyle = '#22c55e';
    fpsCtx.fill();
  } else {
    fpsCtx.strokeStyle = dark ? '#7e8fa6' : '#738296';
    fpsCtx.lineWidth = 1.4;
    fpsCtx.stroke();
  }

  fpsCtx.fillStyle = dark ? '#b9c8dc' : '#4a5768';
  fpsCtx.fillText(text, wCss - 1, hCss / 2 + 0.5);
}

function request() {
  if (!rafId) rafId = requestFrame(tick);
}

function tick(t) {
  rafId = 0;
  const tStart = performance.now();

  if (pendingSpeed !== null) {
    state.speed = Math.round(Math.max(0.2, Math.min(10, pendingSpeed)) * 10) / 10;
    pendingSpeed = null;
  }

  const animating = state.playing || gestures.moving() || gestures.holding();
  const needRestSnap = !animating && lastFrameBlurred;
  const hasWork = animating || dirty || needRestSnap;
  const isAutonomous = (state.playing || gestures.isAutonomous()) && !gestures.hasHand();

  const p = pacer.step(t, {
    force: !animating && dirty && !needRestSnap,
    policy: isAutonomous ? 'step' : 'catch',
  });

  if (!p.draw) {
    const grace = lastActiveAt > 0 && t - lastActiveAt < 45;
    if (hasWork || grace) request();
    else { syncMon.idle(); drawMeter(t, true); }
    return;
  }

  if (!hasWork) {
    if (lastActiveAt > 0 && idleTicks < 2 && t - lastActiveAt < 45) {
      idleTicks++;
      request();
    } else {
      syncMon.idle();
      pacer.resetCadence();
      drawMeter(t, true);
    }
    return;
  }

  // Step motion
  frameAccH = psuI();
  frameMoved = false;
  const dtMs = p.stepSec * 1000;
  const gestMore = gestures.step(t, isAutonomous ? dtMs : NaN);

  if (state.playing && p.stepSec > 0) {
    const stepLen = state.speed * p.stepSec;
    // Slide horizontally left in Disc / Klein, or zoom smoothly downward in UHP
    const S = state.chart === 'uhp' ? ty(-stepLen) : tx(-stepLen);
    applyScreenMotion(S);
  }

  // Build exact Lie-group motion descriptor for blur
  let motion = null;
  const sz = gestures.getSize();
  const G = gestures.geom();
  if (frameMoved && p.stepSec > 1e-6) {
    const X = genLog(frameAccH, p.stepSec);
    if (!genIsZero(X)) {
      const pxPerSec = psuMaxTravel(X, 1 / 60) * 60 * (G.chartId === 1 ? G.S : G.Rpx);
      speedPxSec = speedPxSec > 0 ? 0.7 * speedPxSec + 0.3 * pxPerSec : pxPerSec;
      if (p.openSec > 0) {
        motion = { X, open: p.openSec, frameT: p.frameT };
      }
    }
  } else {
    speedPxSec *= 0.5;
    if (speedPxSec < 2) speedPxSec = 0;
  }

  if (dirty || needRestSnap || frameMoved) {
    dirty = false;
    renderer.render({
      W: sz.W,
      H: sz.H,
      dpr: sz.dpr,
      chart: state.chart,
      view: state.view,
      palette: state.palette,
      dark: isDark(),
      marks: state.marks,
      motion,
      blurMode: state.blurMode,
    });
    const rInfo = renderer.info();
    lastFrameBlurred = !!rInfo.blurActive;
    frameCount++;

    const workMs = performance.now() - tStart;
    if (frameMoved || needRestSnap) {
      syncMon.frame(t, { dueMs: p.frameT * 1000, workMs, div: p.div, hz: p.hz });
      lastActiveAt = t;
      idleTicks = 0;
    }

    if (trace.on) {
      trace.frames.push({
        t,
        workMs,
        stepSec: p.stepSec,
        div: p.div,
        hz: p.hz,
        blurActive: rInfo.blurActive,
        taps: rInfo.taps,
        travelPx: rInfo.travelPx,
        gpuMs: rInfo.gpuMs,
        speedPxSec,
        viewZ: state.view[8],
      });
    }
  }

  drawMeter(t);

  const keepGoing = state.playing || gestMore || gestures.moving() || gestures.holding() || lastFrameBlurred || (lastActiveAt > 0 && idleTicks < 2 && t - lastActiveAt < 45);
  if (keepGoing) request();
  else {
    pacer.resetCadence();
    drawMeter(t, true);
  }
}

// Programmatic API for automated testing, 120 Hz audits, and interactive console experiments
window.v238 = {
  state: () => ({
    chart: state.chart,
    rate: state.rate,
    blur: state.blur,
    blurMode: state.blurMode,
    palette: state.palette,
    dark: isDark(),
    marks: state.marks,
    speed: state.speed,
    playing: state.playing,
    moving: state.playing || gestures.moving(),
    frames: frameCount,
    speedPxSec,
    view: state.view.slice(),
    renderer: renderer.info(),
    sdfBakeMs: renderer.sdfBakeMs,
  }),
  sync: () => syncMon.get(),
  resetSkips: () => { syncMon.reset(); drawMeter(performance.now(), true); },
  setChart,
  setRate,
  setBlur,
  setBlurMode,
  setPalette,
  setTheme,
  setMarks,
  setSpeed,
  setPlaying,
  resetView,
  wheel: (dx, dy) => gestures.injectWheel(dx, dy),
  fling: (vx, vy) => gestures.injectFling(vx, vy),
  renderNow: () => {
    const sz = gestures.getSize();
    return renderer.render({
      W: sz.W, H: sz.H, dpr: sz.dpr,
      chart: state.chart, view: state.view,
      palette: state.palette, dark: isDark(), marks: state.marks,
      motion: null, blurMode: state.blurMode,
    });
  },
  trace,
};

syncUI();
drawMeter(performance.now(), true);
request();
