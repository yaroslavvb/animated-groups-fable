// page.js — Standalone *532 spherical Voronoi fast-scrolling playground entry point.
// Loaded first: WebKit cross-origin 120 Hz frame clock relay.
import './frame-clock.js';

import { I3, mul, transp, fixSO3, rodrigues, rot3Log, rot3IsZero } from './sph.js';
import { V_INIT } from './voronoi-star532.js';
import { createStar532Renderer } from './renderer.js';
import { attachSphereGestures } from './gestures.js';
import { requestFrame, onHandover, onClock, setFramesAhead } from './ahead.js';
import { createPacer } from './pacer.js';
import { createSyncMonitor } from './vsync.js';

const $ = (id) => document.getElementById(id);

const CHARTS = ['globe', 'stereo'];
const CHART_NAMES = { globe: 'Globe', stereo: 'Stereographic' };

function readParams() {
  const out = {
    chart: 'globe',
    rate: 'native',
    blur: 0,
    blurMode: 'exact',
    palette: 'bright',
    theme: null,
    marks: true,
    speed: 1.6,
    play: false,
    sync: 'ahead',
  };
  const applyRaw = (raw) => {
    if (!raw) return;
    let q;
    try { q = new URLSearchParams(String(raw).replace(/^[?#]/, '')); } catch { return; }
    const ch = q.get('chart');
    if (ch === 'globe' || ch === 'stereo') out.chart = ch;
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
      if (Number.isFinite(n)) out.speed = Math.max(0.2, Math.min(6.0, n));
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
};

const isDark = () => (state.themeOverride ? state.themeOverride === 'dark' : !!(mqDark && mqDark.matches));
function applyThemeAttr() { document.documentElement.dataset.theme = isDark() ? 'dark' : 'light'; }
applyThemeAttr();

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

const renderer = createStar532Renderer(glCanvas);
const pacer = createPacer({ rate: state.rate, shutter: state.blur });
const syncMon = createSyncMonitor();

onClock((t) => syncMon.clock(t));
onHandover((t, tookMs) => syncMon.handed(t, tookMs));

let frameAccR = I3.slice();
let frameMoved = false;
let dirty = true;
let lastFrameBlurred = false;
let rafId = 0;
let speedPxSec = 0;
let frameCount = 0;
let lastActiveAt = 0;
let idleTicks = 0;

const trace = {
  on: false,
  frames: [],
  start() { this.frames.length = 0; this.on = true; },
  stop() { this.on = false; return this.frames.slice(); },
};

function applyScreenRotation(R) {
  // Screen point p_prev moved to p_now = R * p_prev => view (screen -> canonical) updates as view * R^T
  state.view = fixSO3(mul(state.view, transp(R)));
  frameAccR = mul(R, frameAccR);
  frameMoved = true;
  dirty = true;
}

const gestures = attachSphereGestures(glCanvas, {
  getChart: () => state.chart,
  onRotate(R, fromAutoFling) {
    if (state.playing && (!fromAutoFling || gestures.hasHand())) setPlaying(false);
    applyScreenRotation(R);
  },
  onReset: () => resetView(),
  onMotion: () => request(),
  onResize: () => { dirty = true; request(); },
});

function writeHash() {
  if (typeof history === 'undefined' || !history.replaceState) return;
  const p = new URLSearchParams();
  if (state.chart !== 'globe') p.set('chart', state.chart);
  if (state.rate !== 'native') p.set('rate', state.rate);
  if (state.blur !== 0) p.set('blur', String(state.blur));
  if (state.blurMode !== 'exact') p.set('mode', state.blurMode);
  if (state.palette !== 'bright') p.set('palette', state.palette);
  if (state.themeOverride) p.set('theme', state.themeOverride);
  if (!state.marks) p.set('marks', '0');
  if (Math.abs(state.speed - 1.6) > 0.05) p.set('speed', state.speed.toFixed(1));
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
  speedValEl.textContent = `${state.speed.toFixed(1)} r/s`;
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
  dirty = true;
  syncUI(); writeHash(); request();
}
function setRate(r) {
  state.rate = r === '60hz' || r === '30hz' ? r : 'native';
  pacer.setRate(state.rate);
  dirty = true;
  syncUI(); writeHash(); request();
}
function setBlur(b) {
  state.blur = Math.max(0, Math.min(2, Math.round(Number(b) || 0)));
  pacer.setShutter(state.blur);
  dirty = true;
  syncUI(); writeHash(); request();
}
function setBlurMode(m) {
  state.blurMode = m === 'flow' ? 'flow' : 'exact';
  dirty = true;
  syncUI(); writeHash(); request();
}
function setPalette(p) {
  state.palette = p === 'classic' ? 'classic' : 'bright';
  dirty = true;
  syncUI(); writeHash(); request();
}
function setTheme(t) {
  state.themeOverride = t === 'dark' || t === 'light' ? t : null;
  applyThemeAttr();
  dirty = true;
  syncUI(); writeHash(); request();
}
function setMarks(v) {
  state.marks = !!v;
  dirty = true;
  syncUI(); writeHash(); request();
}
function setSpeed(v) {
  const n = Math.max(0.2, Math.min(6.0, Number(v) || 1.6));
  state.speed = Math.round(n * 10) / 10;
  speedValEl.textContent = `${state.speed.toFixed(1)} r/s`;
  speedIn.value = String(state.speed);
  writeHash(); dirty = true; request();
}
function setPlaying(v) {
  state.playing = !!v;
  if (state.playing) gestures.stop();
  syncUI(); writeHash(); dirty = true; request();
}
function resetView() {
  gestures.stop();
  state.view = V_INIT.slice();
  dirty = true;
  request();
}

let pendingSpeed = null;
speedIn.addEventListener('input', () => {
  pendingSpeed = Number(speedIn.value);
  speedValEl.textContent = `${pendingSpeed.toFixed(1)} r/s`;
  request();
});
speedIn.addEventListener('change', () => {
  if (pendingSpeed !== null) { setSpeed(pendingSpeed); pendingSpeed = null; }
});

chartBtn.addEventListener('click', () => setChart(CHARTS[(CHARTS.indexOf(state.chart) + 1) % CHARTS.length]));
playBtn.addEventListener('click', () => setPlaying(!state.playing));
resetBtn.addEventListener('click', resetView);
marksBtn.addEventListener('click', () => setMarks(!state.marks));
themeBtn.addEventListener('click', () => setTheme(isDark() ? 'light' : 'dark'));
fpsBtn.addEventListener('click', () => { syncMon.reset(); drawMeter(performance.now(), true); });

for (const el of document.querySelectorAll('[data-rate]')) el.addEventListener('click', () => setRate(el.dataset.rate));
for (const el of document.querySelectorAll('[data-blur]')) el.addEventListener('click', () => setBlur(Number(el.dataset.blur)));
for (const el of document.querySelectorAll('[data-bmode]')) el.addEventListener('click', () => setBlurMode(el.dataset.bmode));
for (const el of document.querySelectorAll('[data-pal]')) el.addEventListener('click', () => setPalette(el.dataset.pal));

if (mqDark) {
  mqDark.addEventListener('change', () => {
    if (!state.themeOverride) { applyThemeAttr(); dirty = true; syncUI(); request(); }
  });
}

window.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const tag = ev.target && ev.target.tagName;
  if (tag === 'INPUT' && ev.key !== ' ' && ev.key !== 'Escape') return;
  if (ev.key === ' ') { ev.preventDefault(); setPlaying(!state.playing); }
  else if (ev.key === 'r' || ev.key === 'R' || ev.key === '0') resetView();
  else if (ev.key === 'c' || ev.key === 'C') setChart(CHARTS[(CHARTS.indexOf(state.chart) + 1) % CHARTS.length]);
  else if (ev.key === 'b' || ev.key === 'B') setBlur((state.blur + 1) % 3);
  else if (ev.key === 'f' || ev.key === 'F') {
    const order = ['native', '60hz', '30hz'];
    setRate(order[(order.indexOf(state.rate) + 1) % order.length]);
  }
  else if (ev.key === 'p' || ev.key === 'P') setPalette(state.palette === 'bright' ? 'classic' : 'bright');
  else if (ev.key === 'm' || ev.key === 'M') setMarks(!state.marks);
  else if (ev.key === 't' || ev.key === 'T') setTheme(isDark() ? 'light' : 'dark');
  else if (ev.key === ']' || ev.key === '+' || ev.key === '=') setSpeed(state.speed + 0.4);
  else if (ev.key === '[' || ev.key === '-') setSpeed(state.speed - 0.4);
  else if (ev.key === 'ArrowLeft') { ev.preventDefault(); gestures.injectWheel(120, 0); }
  else if (ev.key === 'ArrowRight') { ev.preventDefault(); gestures.injectWheel(-120, 0); }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); gestures.injectWheel(0, 120); }
  else if (ev.key === 'ArrowDown') { ev.preventDefault(); gestures.injectWheel(0, -120); }
});

let lastMeterAt = -1e9, meterW = 0, meterH = 0, meterDpr = 0;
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
    fpsCanvas.width = pw; fpsCanvas.height = ph;
    fpsCanvas.style.width = wCss + 'px'; fpsCanvas.style.height = hCss + 'px';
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
  if (s.recentSkip) { fpsCtx.fillStyle = '#ff3b30'; fpsCtx.fill(); }
  else if (s.moving) { fpsCtx.fillStyle = '#22c55e'; fpsCtx.fill(); }
  else { fpsCtx.strokeStyle = dark ? '#7e8fa6' : '#738296'; fpsCtx.lineWidth = 1.4; fpsCtx.stroke(); }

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
    state.speed = Math.round(Math.max(0.2, Math.min(6.0, pendingSpeed)) * 10) / 10;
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

  frameAccR = I3.slice();
  frameMoved = false;
  const dtMs = p.stepSec * 1000;
  const gestMore = gestures.step(t, isAutonomous ? dtMs : NaN);

  if (state.playing && p.stepSec > 0) {
    // Clean horizontal equatorial spin (front moves left, matching fenchel-nielsen Play)
    const R = rodrigues(0, -state.speed * p.stepSec, 0);
    applyScreenRotation(R);
  }

  let motion = null;
  const sz = gestures.getSize();
  const Rpx = gestures.getRpx();
  if (frameMoved && p.stepSec > 1e-6) {
    const omega = rot3Log(frameAccR, p.stepSec);
    if (!rot3IsZero(omega)) {
      const pxPerSec = Math.hypot(omega.wx, omega.wy, omega.wz) * Rpx;
      speedPxSec = speedPxSec > 0 ? 0.7 * speedPxSec + 0.3 * pxPerSec : pxPerSec;
      if (p.openSec > 0) motion = { omega, open: p.openSec, frameT: p.frameT };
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

window.star532 = {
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
  setChart, setRate, setBlur, setBlurMode, setPalette, setTheme, setMarks, setSpeed, setPlaying, resetView,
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
