// page.js — Spherical pillow playground: controller wiring the 6 spherical-surface tabs,
// smooth round sphere, interactive 3D circle editor (click to select + move & resize handles),
// lifted Poincaré disk ribbon renderer, and coupled PQRS partition cards.

import {
  PRESETS, DEFAULT_UI, CARD_KEYS, stateFor, kindOf, keyOf, featureLabel, cardsOf,
  activate, withNumbers, turnTwist, toHash, fromHash, lengthText, twistText,
} from '../../pqrs-pillows/src/state.js';
import { createCards } from '../../pqrs-pillows/src/cards.js';
import { symbolHtml } from '../../pqrs-pillows/src/symbols.js';
import { advance as playAdvance, startAt as playStartAt } from '../../pqrs-pillows/src/play.js';
import { shareHash } from '../../classification-of-surfaces/src/sharehash.js';
import { smoothWithDiscs } from './sphere-lift.js';
import { MODE_TABS, POLYHEDRA, DRAW_PRESETS, defaultModeParams, computePattern } from './modes.js';
import { createPatternHost } from './pattern-host.js';
import { createSphereSurface } from './sphere-surface.js';
import { PLAY_PALETTE } from './ribbon-layer.js';

const DEFAULT_HASH = '#k=3333&m=1203&l=3.85&tw=0.25';
const $ = (id) => document.getElementById(id);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const now = () => (window.performance ? window.performance.now() : Date.now());
const unit3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const ang3 = (a, b) => Math.acos(clamp(dot3(a, b), -1, 1));
const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

/** Rotate unit vector `v` by the minimal SO(3) rotation carrying `fromU` onto `toU`. */
function rotateUnit(v, fromU, toU) {
  const axis = cross3(fromU, toU);
  const s = Math.hypot(axis[0], axis[1], axis[2]);
  if (s < 1e-8) return unit3(v);
  const c = clamp(dot3(fromU, toU), -1, 1);
  const k = [axis[0] / s, axis[1] / s, axis[2] / s];
  const kv = dot3(k, v);
  const kxv = cross3(k, v);
  return unit3([
    c * v[0] + s * kxv[0] + (1 - c) * kv * k[0],
    c * v[1] + s * kxv[1] + (1 - c) * kv * k[1],
    c * v[2] + s * kxv[2] + (1 - c) * kv * k[2],
  ]);
}

/** Build 4 screen-aligned cardinal rim points (E, N, W, S) on a spherical circle. */
function circleRimPoints(center, radiusDeg, basis) {
  const c = unit3(center);
  const rx = basis ? basis.rx : [1, 0, 0];
  const ry = basis ? basis.ry : [0, 1, 0];
  let d = dot3(rx, c);
  let t1 = [rx[0] - d * c[0], rx[1] - d * c[1], rx[2] - d * c[2]];
  if (Math.hypot(t1[0], t1[1], t1[2]) < 0.15) {
    d = dot3(ry, c);
    t1 = [ry[0] - d * c[0], ry[1] - d * c[1], ry[2] - d * c[2]];
  }
  t1 = unit3(t1);
  const t2 = unit3(cross3(c, t1));
  const r = clamp(radiusDeg || 32, 4, 88) * RAD;
  const cr = Math.cos(r), sr = Math.sin(r);
  const dirs = [
    t1,
    t2,
    [-t1[0], -t1[1], -t1[2]],
    [-t2[0], -t2[1], -t2[2]],
  ];
  return dirs.map((dir) => unit3([
    cr * c[0] + sr * dir[0],
    cr * c[1] + sr * dir[1],
    cr * c[2] + sr * dir[2],
  ]));
}

const mqDark = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const isDark = () => !!(mqDark && mqDark.matches);
const colorHex = (idx) => {
  const pal = isDark() ? PLAY_PALETTE.dark.colors : PLAY_PALETTE.light.colors;
  return pal[idx % pal.length];
};

// ---- App state ------------------------------------------------------------------------------------------------------
let state = null;
let smoothModel = null;
let currentPattern = null;
const smoothMemo = {};
const modeParams = defaultModeParams();

const ui = {
  mode: 'fixed',
  az: DEFAULT_UI.az,
  el: DEFAULT_UI.el,
  userView: false,
  widthMul: 1.0,
  showMarks: true,
  showEquator: true,
  spinOn: false,
};

function getSelectedCircle() {
  if (ui.mode !== 'draw') return null;
  const p = modeParams.draw;
  const idx = p.selected;
  if (!Number.isInteger(idx) || idx < 0 || idx >= p.strokes.length) return null;
  const st = p.strokes[idx];
  return st && st.kind === 'circle' ? { index: idx, stroke: st } : null;
}

function selectedSphereIdx() {
  const sel = getSelectedCircle();
  if (!sel) return -1;
  const tool = modeParams.draw.tool;
  return tool === 'orbit' || tool === 'draw' ? -1 : sel.index;
}

// ---- Draw on sphere multi-step Undo / Redo stack (Ctrl+Z / Cmd+Z, Ctrl+Shift+Z / Cmd+Shift+Z / Ctrl+Y) --------------
const MAX_DRAW_HISTORY = 80;
const drawUndoStack = [];
const drawRedoStack = [];

function cloneStrokes(list) {
  return list.map((st) => {
    if (!st) return st;
    if (st.kind === 'circle') {
      return { kind: 'circle', center: st.center.slice(), radiusDeg: st.radiusDeg, color: st.color };
    }
    return {
      kind: st.kind,
      pts: (st.pts || []).map((pt) => pt.slice()),
      closed: !!st.closed,
      color: st.color,
    };
  });
}

function cloneDrawState() {
  const p = modeParams.draw;
  return { selected: p.selected, strokes: cloneStrokes(p.strokes) };
}

function pushDrawUndo(snap = null) {
  drawUndoStack.push(snap || cloneDrawState());
  if (drawUndoStack.length > MAX_DRAW_HISTORY) drawUndoStack.shift();
  drawRedoStack.length = 0;
}

function canUndoDraw() {
  return drawUndoStack.length > 0 || modeParams.draw.strokes.length > 0;
}

function restoreDrawState(snap) {
  const p = modeParams.draw;
  p.strokes = cloneStrokes(snap.strokes);
  p.selected = snap.selected >= 0 && snap.selected < p.strokes.length ? snap.selected : -1;
  if (p.selected >= 0 && p.strokes[p.selected]) p.color = p.strokes[p.selected].color;
  buildModeControls();
  syncShell();
  renderModeOnly();
}

function undoDraw() {
  const p = modeParams.draw;
  if (drawUndoStack.length > 0) {
    drawRedoStack.push(cloneDrawState());
    if (drawRedoStack.length > MAX_DRAW_HISTORY) drawRedoStack.shift();
    restoreDrawState(drawUndoStack.pop());
    return true;
  }
  if (p.strokes.length > 0) {
    drawRedoStack.push(cloneDrawState());
    if (drawRedoStack.length > MAX_DRAW_HISTORY) drawRedoStack.shift();
    p.strokes.pop();
    if (p.selected >= p.strokes.length) p.selected = -1;
    buildModeControls();
    syncShell();
    renderModeOnly();
    return true;
  }
  return false;
}

function redoDraw() {
  if (!drawRedoStack.length) return false;
  drawUndoStack.push(cloneDrawState());
  if (drawUndoStack.length > MAX_DRAW_HISTORY) drawUndoStack.shift();
  restoreDrawState(drawRedoStack.pop());
  return true;
}

// ---- Panes & cards --------------------------------------------------------------------------------------------------
const patHost = createPatternHost($('pattern'), { tip: $('tip') });
const surf = createSphereSurface($('view'), {
  labelLayer: $('labels'),
  view: { az: ui.az, el: ui.el, zoom: 1 },
});

if (surf.ok) {
  surf.onView(() => {
    syncSphereHandles();
    const v = surf.getView();
    if (!v || !Number.isFinite(v.az) || !Number.isFinite(v.el)) return;
    if (Math.abs(v.az - ui.az) < 0.05 && Math.abs(v.el - ui.el) < 0.05) return;
    ui.az = v.az;
    ui.el = v.el;
    ui.userView = true;
    scheduleHash();
  });
} else {
  $('surf-wait').textContent = '3D sphere requires WebGL2';
  $('surf-wait').hidden = false;
}

const cards = createCards($('cards'), {
  onActivate: (key) => activateCard(key),
  onInput: (key, numbers, meta) => inputCard(key, numbers, meta),
  onPlay: (key) => togglePlay(key),
  onGrab: () => stopPlay(),
  symbolOf: symbolHtml,
  format: { length: lengthText, twist: twistText },
});

// ---- 3D Circle Editor Overlay Handles (Move center + 4 rim Resize knobs + dashed radius guide) ----------------------
const handlesHost = $('sphere-handles');
const MOVE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12M2 8h12M6 4l2-2 2 2M6 12l2 2 2-2M4 6L2 8l2 2M12 6l2 2-2 2"/></svg>';
let handleUI = null;
let handleDrag = null; // { id, kind: 'move' | 'size', sizeIdx, el, dir }

function initSphereHandles() {
  if (!handlesHost || handleUI) return;
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'sp-handle-svg');
  svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(svgNS, 'line');
  line.setAttribute('class', 'sp-guide-line');
  line.style.display = 'none';
  svg.appendChild(line);

  const moveBtn = document.createElement('button');
  moveBtn.type = 'button';
  moveBtn.className = 'sp-handle sp-handle-move';
  moveBtn.dataset.handle = 'move';
  moveBtn.setAttribute('aria-label', 'Move circle location');
  moveBtn.title = 'Drag to move circle';
  moveBtn.innerHTML = `<span class="sp-hdot">${MOVE_ICON}</span>`;
  moveBtn.hidden = true;

  const sizeBtns = [0, 1, 2, 3].map((idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sp-handle sp-handle-size';
    b.dataset.handle = `size-${idx}`;
    b.setAttribute('aria-label', 'Resize circle');
    b.title = 'Drag to resize circle';
    b.innerHTML = '<span class="sp-hdot"></span>';
    b.hidden = true;
    return b;
  });

  const badge = document.createElement('span');
  badge.className = 'sp-handle-badge';
  badge.hidden = true;

  handlesHost.append(svg, moveBtn, ...sizeBtns, badge);
  handleUI = { svg, line, moveBtn, sizeBtns, badge };

  const startDrag = (btn, kind, sizeIdx) => (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const sel = getSelectedCircle();
    if (!sel) return;
    e.stopPropagation();
    e.preventDefault();
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    handleDrag = { id: e.pointerId, kind, sizeIdx, el: btn, dir: null, snap: cloneDrawState(), dirty: false };
    btn.classList.add('is-active');
    $('surf-wrap').dataset.draggingCircle = '1';
    syncSphereHandles();
  };

  const moveDrag = (e) => {
    if (!handleDrag || e.pointerId !== handleDrag.id) return;
    const sel = getSelectedCircle();
    if (!sel) return;
    e.stopPropagation();
    const hit = surf.screenToSphere(e.clientX, e.clientY);
    if (!hit) return;
    const st = sel.stroke;
    if (!handleDrag.dirty) {
      handleDrag.dirty = true;
      pushDrawUndo(handleDrag.snap);
      const undo = $('btn-undo');
      if (undo) undo.disabled = false;
    }
    if (handleDrag.kind === 'move') {
      st.center = hit;
    } else {
      const c = unit3(st.center);
      const rDeg = clamp(Math.round(ang3(c, hit) * DEG * 2) / 2, 4, 88);
      st.radiusDeg = rDeg;
      const d = dot3(hit, c);
      const tang = [hit[0] - d * c[0], hit[1] - d * c[1], hit[2] - d * c[2]];
      if (Math.hypot(tang[0], tang[1], tang[2]) > 1e-5) handleDrag.dir = unit3(tang);
      // Sync live inspector radius slider & readout without rebuilding DOM
      const rIn = document.getElementById('sel-radius');
      const rOut = document.getElementById('sel-radius-val');
      if (rIn) rIn.value = String(rDeg);
      if (rOut) rOut.textContent = `${rDeg.toFixed(1)}°`;
    }
    scheduleModeRender();
    syncSphereHandles();
  };

  const endDrag = (e) => {
    if (!handleDrag || e.pointerId !== handleDrag.id) return;
    e.stopPropagation();
    try { handleDrag.el.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    handleDrag.el.classList.remove('is-active');
    handleDrag = null;
    delete $('surf-wrap').dataset.draggingCircle;
    renderModeOnly();
    refreshSelectedCirclePill();
  };

  moveBtn.addEventListener('pointerdown', startDrag(moveBtn, 'move', -1));
  moveBtn.addEventListener('pointermove', moveDrag);
  moveBtn.addEventListener('pointerup', endDrag);
  moveBtn.addEventListener('pointercancel', endDrag);

  sizeBtns.forEach((b, idx) => {
    b.addEventListener('pointerdown', startDrag(b, 'size', idx));
    b.addEventListener('pointermove', moveDrag);
    b.addEventListener('pointerup', endDrag);
    b.addEventListener('pointercancel', endDrag);
  });
}

function syncSphereHandles() {
  if (!handleUI) return;
  const sel = getSelectedCircle();
  const showIdx = selectedSphereIdx();
  if (!sel || showIdx < 0 || !surf.ok) {
    handleUI.moveBtn.hidden = true;
    for (const b of handleUI.sizeBtns) b.hidden = true;
    handleUI.line.style.display = 'none';
    handleUI.badge.hidden = true;
    return;
  }

  const st = sel.stroke;
  const col = colorHex(st.color);
  const basis = surf.cameraBasis();
  const cProj = surf.projectPoint(st.center);
  const rimPts = circleRimPoints(st.center, st.radiusDeg, basis);

  // Move center handle
  handleUI.moveBtn.style.setProperty('--hcol', col);
  if (cProj && cProj.visible) {
    handleUI.moveBtn.hidden = false;
    handleUI.moveBtn.style.left = `${cProj.x.toFixed(1)}px`;
    handleUI.moveBtn.style.top = `${cProj.y.toFixed(1)}px`;
  } else {
    handleUI.moveBtn.hidden = true;
  }

  // Resize rim handles (4 cardinal knobs; during active drag, pin dragged handle along cursor azimuth)
  let guideTarget = null;
  let badgePos = null;
  handleUI.sizeBtns.forEach((b, idx) => {
    b.style.setProperty('--hcol', col);
    let u = rimPts[idx];
    const isDragged = handleDrag && handleDrag.kind === 'size' && handleDrag.sizeIdx === idx && handleDrag.dir;
    if (isDragged) {
      const c = unit3(st.center), r = clamp(st.radiusDeg || 32, 4, 88) * RAD;
      u = unit3([
        Math.cos(r) * c[0] + Math.sin(r) * handleDrag.dir[0],
        Math.cos(r) * c[1] + Math.sin(r) * handleDrag.dir[1],
        Math.cos(r) * c[2] + Math.sin(r) * handleDrag.dir[2],
      ]);
    }
    const pr = surf.projectPoint(u);
    if (pr && pr.visible) {
      b.hidden = false;
      b.style.left = `${pr.x.toFixed(1)}px`;
      b.style.top = `${pr.y.toFixed(1)}px`;
      if (isDragged) { guideTarget = pr; badgePos = pr; }
      else if (!guideTarget) guideTarget = pr;
    } else {
      b.hidden = true;
    }
  });

  // Dashed guide line from center to active (or first visible) rim handle
  if (cProj && cProj.visible && guideTarget) {
    handleUI.line.style.display = '';
    handleUI.line.setAttribute('x1', cProj.x.toFixed(1));
    handleUI.line.setAttribute('y1', cProj.y.toFixed(1));
    handleUI.line.setAttribute('x2', guideTarget.x.toFixed(1));
    handleUI.line.setAttribute('y2', guideTarget.y.toFixed(1));
  } else {
    handleUI.line.style.display = 'none';
  }

  // Live degree badge while actively resizing
  if (handleDrag && handleDrag.kind === 'size' && badgePos) {
    handleUI.badge.hidden = false;
    handleUI.badge.textContent = `${Number(st.radiusDeg).toFixed(1)}°`;
    handleUI.badge.style.left = `${badgePos.x.toFixed(1)}px`;
    handleUI.badge.style.top = `${badgePos.y.toFixed(1)}px`;
  } else {
    handleUI.badge.hidden = true;
  }
}

function refreshSelectedCirclePill() {
  const sel = getSelectedCircle();
  if (!sel) return;
  const pill = modePanelHost.querySelector(`.sp-cpill[data-sel="${sel.index}"]`);
  if (pill) {
    const lbl = pill.querySelector('.sp-cpill-r');
    if (lbl) lbl.textContent = `${Math.round(sel.stroke.radiusDeg)}°`;
  }
}

function selectStroke(idx, { rebuild = true, focus = false } = {}) {
  const p = modeParams.draw;
  if (idx >= 0 && idx < p.strokes.length && p.strokes[idx] && p.strokes[idx].kind === 'circle') {
    p.selected = idx;
    p.color = p.strokes[idx].color;
    if (focus) {
      const pr = surf.projectPoint(p.strokes[idx].center);
      if (!pr || pr.dotEye < 0.55) surf.focusPoint(p.strokes[idx].center);
    }
  } else {
    p.selected = -1;
  }
  if (rebuild && ui.mode === 'draw') buildModeControls();
  syncShell();
  renderModeOnly();
}

initSphereHandles();

// ---- Core recompute & render ----------------------------------------------------------------------------------------
function buildSmoothFor(st, { cold = false, steady = false } = {}) {
  const activeCard = cardsOf(st).find((c) => c.active) || cardsOf(st)[0];
  const hold = activeCard && activeCard.pairs && activeCard.pairs[0] ? activeCard.pairs[0] : null;
  return smoothWithDiscs(st, activeCard, { radius: 1, memo: smoothMemo, cold, steady, hold });
}

function formatMonodromy(m, st) {
  if (!m) return { html: '', kind: 'none' };
  if (m.type === 'bubble') return { html: 'bubble', kind: 'bubble' };
  if (m.type === 'collar') {
    const who = m.feature >= 0 ? symbolHtml(m.feature, featureLabel(st, m.feature)) : `${m.order}-fold`;
    return { html: `collar ${who}`, kind: 'collar' };
  }
  if (m.type === 'wave') return { html: '∞ wave', kind: 'wave' };
  return { html: 'open arc', kind: 'open' };
}

function updateTopoKey() {
  const host = $('topo-key');
  if (!host || !currentPattern || !state) return;
  const curves = currentPattern.curves || [];
  if (!curves.length) {
    host.innerHTML = '<span class="sp-topo-tag">No curves on sphere yet — tap or drag on the sphere to add one.</span>';
    return;
  }
  let html = '';
  if (curves.length <= 6) {
    html = curves.map((c, idx) => {
      const m = formatMonodromy(c.monodromy, state);
      const lbl = c.label || `Curve ${idx + 1}`;
      const col = colorHex(c.color);
      return `<span class="sp-topo-pill"><i class="sp-topo-dot" style="background:${col}"></i><span>${lbl}</span><span class="sp-topo-tag" data-kind="${m.kind}">· ${m.html}</span></span>`;
    }).join('');
  } else {
    let collars = 0, waves = 0, bubbles = 0, open = 0;
    for (const c of curves) {
      const t = c.monodromy && c.monodromy.type;
      if (t === 'collar') collars++;
      else if (t === 'wave') waves++;
      else if (t === 'bubble') bubbles++;
      else open++;
    }
    const parts = [];
    if (collars) parts.push(`<span class="sp-topo-pill"><span>${collars} collar${collars > 1 ? 's' : ''}</span></span>`);
    if (waves) parts.push(`<span class="sp-topo-pill"><span class="sp-topo-tag" data-kind="wave">${waves} ∞ wave${waves > 1 ? 's' : ''}</span></span>`);
    if (bubbles) parts.push(`<span class="sp-topo-pill"><span>${bubbles} bubble${bubbles > 1 ? 's' : ''}</span></span>`);
    if (open) parts.push(`<span class="sp-topo-pill"><span>${open} open</span></span>`);
    html = `<span class="sp-topo-tag">${curves.length} curves on S²:</span>` + parts.join('');
  }
  if (host.innerHTML !== html) host.innerHTML = html;
}

const perf = { lastMs: 0, patternMs: 0, renderMs: 0 };

function renderModeOnly() {
  if (!state || !smoothModel) return;
  const t0 = now();
  currentPattern = computePattern(state, smoothModel, ui.mode, modeParams[ui.mode]);
  const t1 = now();
  patHost.updatePattern(currentPattern, { width: ui.widthMul, marks: ui.showMarks });
  surf.show(state, smoothModel, currentPattern, {
    cutKey: keyOf(state),
    widthMul: ui.widthMul,
    showMarks: ui.showMarks,
    showEquator: ui.showEquator,
    selectedIdx: selectedSphereIdx(),
  });
  syncSphereHandles();
  updateTopoKey();
  const t2 = now();
  perf.patternMs = t1 - t0;
  perf.renderMs = t2 - t1;
  perf.lastMs = t2 - t0;
}

let modeRaf = 0;
function scheduleModeRender() {
  if (modeRaf) return;
  modeRaf = requestAnimationFrame(() => {
    modeRaf = 0;
    renderModeOnly();
  });
}

function drawState(next, { flip = null, cold = false, dragging = false, play: playing = false } = {}) {
  const t0 = now();
  state = next;
  if (flip && !cold) {
    patHost.still(flip.invQ, { now: state });
    cards.update(cardsOf(state), state);
    syncShell();
    writeHash();
    return;
  }
  smoothModel = buildSmoothFor(state, { cold, steady: !!playing });
  const t1 = now();
  currentPattern = computePattern(state, smoothModel, ui.mode, modeParams[ui.mode]);
  const t2 = now();
  patHost.show(state, currentPattern, { keepView: !cold, width: ui.widthMul, marks: ui.showMarks });
  surf.show(state, smoothModel, currentPattern, {
    cutKey: keyOf(state),
    widthMul: ui.widthMul,
    showMarks: ui.showMarks,
    showEquator: ui.showEquator,
    selectedIdx: selectedSphereIdx(),
  });
  syncSphereHandles();
  cards.update(cardsOf(state), state);
  updateTopoKey();
  syncShell();
  if (dragging) scheduleHash(); else writeHash();
  const t3 = now();
  perf.patternMs = t2 - t1;
  perf.renderMs = t3 - t2;
  perf.lastMs = t3 - t0;
}

let pendingState = null, stateRaf = 0;
function flushState() {
  if (!stateRaf) return;
  cancelAnimationFrame(stateRaf);
  stateRaf = 0;
  const p = pendingState;
  pendingState = null;
  if (p) drawState(p.state, p.opts);
}

function applyState(next, opts = {}) {
  if (!next) return;
  if (play && !opts.play) haltPlay();
  if (next === state && !opts.flip && !opts.cold) {
    if (!opts.dragging) writeHash();
    return;
  }
  if (opts.flip || opts.cold || opts.now) {
    flushState();
    drawState(next, opts);
    return;
  }
  pendingState = { state: next, opts: { dragging: !!opts.dragging } };
  state = next;
  if (!stateRaf) {
    stateRaf = requestAnimationFrame(() => {
      stateRaf = 0;
      const p = pendingState;
      pendingState = null;
      if (p) drawState(p.state, p.opts);
    });
  }
}

// ---- Play Twist loop ------------------------------------------------------------------------------------------------
let play = null;
function haltPlay() {
  if (!play) return false;
  cancelAnimationFrame(play.raf);
  play = null;
  cards.setPlaying(null);
  return true;
}
function stopPlay() {
  if (!haltPlay()) return false;
  applyState(state, { dragging: false });
  return true;
}
function playStep(ts) {
  if (!play) return;
  play.raf = requestAnimationFrame(playStep);
  const dt = play.last ? Math.min(0.05, Math.max(0, (ts - play.last) / 1000)) : 1 / 60;
  play.last = ts;
  if (document.hidden || !state) return;
  if (keyOf(state) !== play.key) { stopPlay(); return; }
  const step = playAdvance(play.clock, dt);
  if (!(step > 0)) return;
  let next;
  try { next = turnTwist(state, step); } catch (err) { stopPlay(); return; }
  applyState(next, { now: true, dragging: true, play: true });
}
function startPlay(key) {
  stopPlay();
  if (!state || !CARD_KEYS.includes(key)) return false;
  if (key !== keyOf(state)) activateCard(key);
  flushState();
  play = { key, raf: 0, last: 0, clock: playStartAt(state.tw) };
  cards.setPlaying(key);
  play.raf = requestAnimationFrame(playStep);
  return true;
}
function togglePlay(key) {
  if (play && play.key === key) return !stopPlay();
  return startPlay(key);
}

// ---- Optional Pattern Auto-Spin (for Fixed circles, Bands, Waves) ---------------------------------------------------
let spinRaf = 0, spinLast = 0;
function stopSpin() {
  if (!ui.spinOn && !spinRaf) return;
  ui.spinOn = false;
  if (spinRaf) { cancelAnimationFrame(spinRaf); spinRaf = 0; }
  spinLast = 0;
  const btn = document.querySelector('.sp-spin');
  if (btn) btn.setAttribute('aria-pressed', 'false');
}
function spinStep(ts) {
  if (!ui.spinOn) return;
  spinRaf = requestAnimationFrame(spinStep);
  const dt = spinLast ? Math.min(0.05, Math.max(0, (ts - spinLast) / 1000)) : 1 / 60;
  spinLast = ts;
  if (document.hidden) return;
  const p = modeParams[ui.mode];
  const key = ui.mode === 'waves' ? 'phase' : 'spin';
  if (p && typeof p[key] === 'number') {
    let v = p[key] + dt * 28;
    if (v > 180) v -= 360;
    p[key] = v;
    const inp = document.querySelector(`[data-param="${key}"]`);
    const out = document.querySelector(`[data-val="${key}"]`);
    if (inp) inp.value = String(Math.round(v));
    if (out) out.textContent = `${Math.round(v)}°`;
    renderModeOnly();
  }
}
function toggleSpin() {
  if (ui.spinOn) { stopSpin(); return; }
  ui.spinOn = true;
  spinLast = 0;
  const btn = document.querySelector('.sp-spin');
  if (btn) btn.setAttribute('aria-pressed', 'true');
  spinRaf = requestAnimationFrame(spinStep);
}

// ---- Card callbacks -------------------------------------------------------------------------------------------------
function activateCard(key) {
  const r = activate(state, key);
  if (!r.changed) return false;
  applyState(r.state, { flip: { invQ: r.invQ, Q: r.Q, before: r.before } });
  return true;
}
function inputCard(key, numbers, meta = {}) {
  if (key !== keyOf(state)) activateCard(key);
  const next = withNumbers(state, numbers, meta.range && Number.isFinite(numbers.L) ? { lRange: meta.range } : {});
  applyState(next, { dragging: !!meta.dragging });
}

// ---- Two-finger trackpad scroll on Twist controls (sideways swipe scrubs Twist continuously around ±0.5) ------------
{
  const cardsHost = $('cards');
  let way = null;        // 'along' (horizontal twist scrub) | 'across' (vertical page scroll) | null
  let lastTs = -1e9;
  let activeKey = null;
  let trackW = 200;
  let owed = 0;
  let raf = 0;
  let restTimer = 0;
  let moved = false;

  function flushOwed() {
    const step = owed;
    owed = 0;
    if (!step || !state || !activeKey) return;
    if (activeKey !== keyOf(state)) activateCard(activeKey);
    let next;
    try { next = turnTwist(state, step); } catch (err) { return; }
    moved = true;
    applyState(next, { now: true, dragging: true });
  }

  const commitRest = () => {
    restTimer = 0;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    flushOwed();
    const didMove = moved;
    way = null;
    activeKey = null;
    owed = 0;
    moved = false;
    if (didMove && state) applyState(state, { dragging: false });
  };

  cardsHost.addEventListener('wheel', (e) => {
    if (e.ctrlKey || !e.cancelable) return; // pinch-to-zoom or already-committed page scroll
    const row = e.target && e.target.closest ? e.target.closest('.pq-srow') : null;
    if (!row || !row.querySelector('.pq-play')) return; // Twist rows only
    const cardEl = row.closest('.pq-card');
    const key = cardEl && cardEl.dataset.key;
    if (!key || !CARD_KEYS.includes(key)) return;

    const t = now();
    const switched = activeKey !== null && key !== activeKey;
    const fresh = t - lastTs > 180 || switched;
    lastTs = t;

    const input = row.querySelector('input[type="range"]');
    if (fresh) trackW = (input && input.clientWidth) || 200;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? trackW : 1;
    const dx = e.deltaX * unit;
    const dy = e.deltaY * unit;
    const ax = Math.abs(dx), ay = Math.abs(dy);

    if (fresh || !way) {
      if (!ax && !ay) return;
      way = ax > ay ? 'along' : 'across';
    } else if (way === 'across' && ax > 3 * ay && ax >= 3) {
      way = 'along';
      trackW = (input && input.clientWidth) || trackW;
    } else if (way === 'along' && ay > 3 * ax && ay >= 3) {
      way = 'across';
    }
    if (way !== 'along') return; // vertical swipe stays the page's own scroll

    // Take every sideways event while scrubbing so Safari/Chrome never triggers browser swipe-back navigation
    e.preventDefault();
    clearTimeout(restTimer);
    restTimer = setTimeout(commitRest, 180);

    if (switched && owed) flushOwed();
    // Follow the fingers: with macOS natural scrolling (default), moving fingers right sends negative deltaX
    const withFingers = e.webkitDirectionInvertedFromDevice !== false ? -dx : dx;
    owed += withFingers / Math.max(40, trackW - 16);
    activeKey = key;
    if (play) haltPlay();

    if (owed && !raf) {
      raf = requestAnimationFrame(() => {
        raf = 0;
        flushOwed();
      });
    }
  }, { passive: false });
}

// ---- Orbifold presets & custom field --------------------------------------------------------------------------------
const sigIn = $('sig-in'), sigPop = $('sig-pop');
let popTimer = 0;
function refuse(text) {
  sigPop.textContent = text;
  sigPop.hidden = false;
  clearTimeout(popTimer);
  popTimer = setTimeout(() => { sigPop.hidden = true; }, 2600);
}
function openSignature(text, { fromField = false } = {}) {
  const st = stateFor(text);
  if (!st) return false;
  const lifted = st.tw === 0 ? withNumbers(st, { tw: 0.18 }) : st;
  if (!fromField) sigIn.value = PRESETS.includes(lifted.k) ? '' : lifted.k;
  sigPop.hidden = true;
  if (state && lifted.k === state.k && fromField) { syncShell(); return true; }
  applyState(lifted, { cold: true });
  return true;
}
function readField({ final = false } = {}) {
  const s = sigIn.value.replace(/[\s,;·]+/g, '');
  if (!s) { sigPop.hidden = true; return; }
  if (/^[2-9]{4}$/.test(s)) {
    if (!openSignature(s, { fromField: true })) refuse(`No pattern for ${s}: four orders from 2 to 9.`);
    return;
  }
  if (/[^2-9]/.test(s) || s.length > 4 || final) refuse('Enter four orders from 2 to 9, e.g. 2346.');
}
sigIn.addEventListener('input', () => readField());
sigIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); readField({ final: true }); } });
for (const b of document.querySelectorAll('.chip[data-sig]')) {
  b.addEventListener('click', () => openSignature(b.dataset.sig));
}

function syncShell() {
  if (!state) return;
  const k = state.k, preset = PRESETS.includes(k);
  for (const b of document.querySelectorAll('.chip[data-sig]')) {
    b.setAttribute('aria-pressed', String(b.dataset.sig === k));
  }
  if (!preset && document.activeElement !== sigIn && sigIn.value.replace(/[\s,;·]+/g, '') !== k) sigIn.value = k;
  sigIn.dataset.on = !preset && sigIn.value.replace(/[\s,;·]+/g, '') === k ? '1' : '0';
  $('pat-sub').textContent = kindOf(state) === 'E' ? 'Euclidean plane' : 'Poincaré disc';
  const active = cardsOf(state).find((c) => c.active);
  const eqName = active ? active.pairs.map((pr) => pr.map((f) => featureLabel(state, f)).join('')).join('|') : '';
  const viewHint = $('view-hint');
  if (ui.mode === 'draw') {
    const t = modeParams.draw.tool;
    $('surf-sub').textContent = t === 'edit'
      ? 'click a circle to edit · drag handles to move/resize'
      : t === 'circle'
        ? 'drag to add circle · click any rim to edit'
        : t === 'draw'
          ? 'drag on sphere to sketch ribbon'
          : `continuous sphere · cut ${eqName}`;
    if (viewHint) {
      viewHint.textContent = t === 'edit'
        ? 'Click circle to edit · two-finger swipe to rotate'
        : t === 'circle'
          ? 'Click/drag to add circle · two-finger swipe to rotate'
          : t === 'draw'
            ? 'Drag on sphere to draw · two-finger swipe to rotate'
            : 'Drag or two-finger swipe to rotate';
    }
  } else {
    $('surf-sub').textContent = `continuous sphere · cut ${eqName}`;
    if (viewHint) viewHint.textContent = 'Drag to turn';
  }
  $('surf-wrap').dataset.drawMode = ui.mode === 'draw' ? modeParams.draw.tool : 'orbit';
  if (ui.mode === 'cones') {
    for (let f = 0; f < 4; f++) {
      const b = document.getElementById(`cone-lbl-${f}`);
      if (b) b.textContent = featureLabel(state, f);
    }
  }
}

// ---- Mode Tabs & Dynamic Controls Panel -----------------------------------------------------------------------------
const modeTabsHost = $('mode-tabs');
const modePanelHost = $('mode-panel');

function buildModeTabs() {
  modeTabsHost.innerHTML = MODE_TABS.map((t) =>
    `<button class="sp-mtab" type="button" role="tab" data-mode="${t.id}" aria-selected="${t.id === ui.mode}">${t.label}</button>`
  ).join('');
  for (const btn of modeTabsHost.querySelectorAll('.sp-mtab')) {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  }
}

function setMode(nextMode) {
  if (!MODE_TABS.some((t) => t.id === nextMode)) return;
  if (ui.mode !== nextMode) stopSpin();
  ui.mode = nextMode;
  for (const btn of modeTabsHost.querySelectorAll('.sp-mtab')) {
    btn.setAttribute('aria-selected', String(btn.dataset.mode === ui.mode));
  }
  buildModeControls();
  syncShell();
  renderModeOnly();
  writeHash();
}

function sliderHtml(id, label, min, max, step, value, fmt) {
  return `<label class="sp-srow">
    <span class="sp-slabel">${label}</span>
    <input type="range" data-param="${id}" min="${min}" max="${max}" step="${step}" value="${value}">
    <output class="sp-sval" data-val="${id}">${fmt(value)}</output>
  </label>`;
}

function buildModeControls() {
  const m = ui.mode;
  const p = modeParams[m];
  const meta = MODE_TABS.find((t) => t.id === m);
  let body = '';

  if (m === 'fixed') {
    const poly = POLYHEDRA[p.poly] || POLYHEDRA.tetra;
    const polyChips = Object.entries(POLYHEDRA).map(([k, v]) =>
      `<button type="button" class="sp-chip" data-set="poly" data-v="${k}" aria-pressed="${p.poly === k}">${v.label}</button>`
    ).join('');
    body = `
      <div class="sp-panel-head">
        <p class="sp-panel-desc">${meta.short}</p>
        <div class="sp-chip-row">
          <div class="sp-chip-group" role="group" aria-label="Equidistant circle count">${polyChips}</div>
          <button type="button" class="sp-chip sp-action" id="btn-kiss" title="Set radius just past kissing (${poly.kissDeg.toFixed(1)}°)">Chainmail (${(poly.kissDeg + 4).toFixed(0)}°)</button>
          <button type="button" class="sp-chip sp-spin" id="btn-spin" aria-pressed="${ui.spinOn}">▶ Spin rings</button>
        </div>
      </div>
      <div class="sp-sliders">
        ${sliderHtml('radius', 'Radius', 10, 88, 0.5, p.radius, (v) => `${Number(v).toFixed(1)}°`)}
        ${sliderHtml('tilt', 'Tilt', -90, 90, 1, p.tilt, (v) => `${Math.round(v)}°`)}
        ${sliderHtml('spin', 'Spin', -180, 180, 1, p.spin, (v) => `${Math.round(v)}°`)}
      </div>`;
  } else if (m === 'cones') {
    const names = state ? [0, 1, 2, 3].map((f) => featureLabel(state, f)) : ['P', 'Q', 'R', 'S'];
    const radFmt = p.space === 'sphere'
      ? (v) => `${Number(v).toFixed(0)}°`
      : (v) => `r=${(0.14 + ((v - 8) / 77) * 2.15).toFixed(2)}`;
    const coneCells = [0, 1, 2, 3].map((f) => {
      const k = `s${f}`, col = colorHex(f);
      return `<label class="sp-cone-cell">
        <span class="sp-cone-badge" id="cone-lbl-${f}" style="background:${col}">${names[f]}</span>
        <input type="range" data-param="${k}" min="0.2" max="1.8" step="0.02" value="${p[k]}" style="accent-color:${col}">
        <output class="sp-sval" data-val="${k}">${Number(p[k]).toFixed(2)}×</output>
      </label>`;
    }).join('');
    body = `
      <div class="sp-panel-head">
        <p class="sp-panel-desc">${meta.short}</p>
        <div class="sp-chip-row">
          <div class="sp-chip-group" role="group" aria-label="Circle metric">
            <span class="sp-chip-label">Circle in</span>
            <button type="button" class="sp-chip" data-set="space" data-v="sphere" aria-pressed="${p.space === 'sphere'}">Round sphere</button>
            <button type="button" class="sp-chip" data-set="space" data-v="disk" aria-pressed="${p.space === 'disk'}">Poincaré disk</button>
          </div>
          <div class="sp-chip-group" role="group" aria-label="Concentric rings">
            <span class="sp-chip-label">Rings</span>
            ${[1, 2, 3].map((n) => `<button type="button" class="sp-chip" data-set="rings" data-v="${n}" aria-pressed="${p.rings === n}">${n}</button>`).join('')}
          </div>
          <button type="button" class="sp-chip sp-action" id="btn-equal">Reset equal</button>
        </div>
      </div>
      <div class="sp-sliders">
        ${sliderHtml('radius', 'Master size', 8, 85, 0.5, p.radius, radFmt)}
      </div>
      <div class="sp-cone-grid" aria-label="Per-center circle scale">${coneCells}</div>`;
  } else if (m === 'voronoi') {
    body = `
      <div class="sp-panel-head">
        <p class="sp-panel-desc">${meta.short}</p>
        <div class="sp-chip-row">
          <div class="sp-chip-group" role="group" aria-label="Voronoi metric">
            <span class="sp-chip-label">Voronoi on</span>
            <button type="button" class="sp-chip" data-set="metric" data-v="disk" aria-pressed="${p.metric === 'disk'}">Intrinsic (disk)</button>
            <button type="button" class="sp-chip" data-set="metric" data-v="sphere" aria-pressed="${p.metric === 'sphere'}">Round sphere (S²)</button>
          </div>
          <label class="sp-inline-check" for="v-cells"><input id="v-cells" type="checkbox" ${p.showCells ? 'checked' : ''}><span>Cell rims</span></label>
          <button type="button" class="sp-chip sp-action" id="btn-vdef">Default 1.08</button>
        </div>
      </div>
      <div class="sp-sliders">
        ${sliderHtml('overlap', 'Overlap', 0.50, 1.45, 0.01, p.overlap, (v) => `${Number(v).toFixed(2)}×`)}
      </div>`;
  } else if (m === 'bands') {
    const fams = [
      ['great', 'Great circles'],
      ['lat', 'Latitude rings'],
      ['grid', 'Globe grid'],
      ['caps', 'Polar caps'],
    ];
    body = `
      <div class="sp-panel-head">
        <p class="sp-panel-desc">${meta.short}</p>
        <div class="sp-chip-row">
          <div class="sp-chip-group" role="group" aria-label="Band family">
            ${fams.map(([k, lbl]) => `<button type="button" class="sp-chip" data-set="family" data-v="${k}" aria-pressed="${p.family === k}">${lbl}</button>`).join('')}
          </div>
          <button type="button" class="sp-chip sp-spin" id="btn-spin" aria-pressed="${ui.spinOn}">▶ Spin axis</button>
        </div>
      </div>
      <div class="sp-sliders">
        ${sliderHtml('count', 'Count', 2, 8, 1, p.count, (v) => `${Math.round(v)}`)}
        ${sliderHtml('tilt', 'Axis tilt', 0, 90, 1, p.tilt, (v) => `${Math.round(v)}°`)}
        ${sliderHtml('spin', 'Axis spin', -180, 180, 1, p.spin, (v) => `${Math.round(v)}°`)}
        ${sliderHtml('offset', 'Spread', -35, 35, 1, p.offset, (v) => `${v >= 0 ? '+' : ''}${Math.round(v)}°`)}
      </div>`;
  } else if (m === 'waves') {
    const styles = [
      ['tennis', 'Tennis seam'],
      ['wave', 'Equatorial wave'],
      ['spiral', 'Spiral braid'],
      ['rose', 'Spherical rose'],
    ];
    body = `
      <div class="sp-panel-head">
        <p class="sp-panel-desc">${meta.short}</p>
        <div class="sp-chip-row">
          <div class="sp-chip-group" role="group" aria-label="Wave style">
            ${styles.map(([k, lbl]) => `<button type="button" class="sp-chip" data-set="style" data-v="${k}" aria-pressed="${p.style === k}">${lbl}</button>`).join('')}
          </div>
          <button type="button" class="sp-chip sp-spin" id="btn-spin" aria-pressed="${ui.spinOn}">▶ Glide phase</button>
        </div>
      </div>
      <div class="sp-sliders">
        ${sliderHtml('lobes', 'Lobes', 2, 6, 1, p.lobes, (v) => `${Math.round(v)}`)}
        ${sliderHtml('amp', 'Amplitude', 0.05, 0.95, 0.01, p.amp, (v) => `${Math.round(v * 100)}%`)}
        ${sliderHtml('strands', 'Strands', 1, 4, 1, p.strands, (v) => `${Math.round(v)}`)}
        ${sliderHtml('phase', 'Phase', -180, 180, 1, p.phase, (v) => `${Math.round(v)}°`)}
        ${sliderHtml('tilt', 'Tilt', 0, 90, 1, p.tilt, (v) => `${Math.round(v)}°`)}
      </div>`;
  } else if (m === 'draw') {
    const tools = [
      ['edit', 'Edit circle'],
      ['circle', 'Add circle'],
      ['draw', 'Draw ribbon'],
      ['orbit', 'Orbit'],
    ];
    const sel = getSelectedCircle();
    const activeColor = sel ? sel.stroke.color : p.color;
    const swatches = [0, 1, 2, 3].map((c) =>
      `<button type="button" class="sp-swatch-btn" data-color="${c}" aria-pressed="${activeColor === c}" aria-label="${sel ? 'Recolor selected circle' : 'Ribbon color'} ${c + 1}" style="background:${colorHex(c)}"></button>`
    ).join('');

    const circlePills = p.strokes.map((st, idx) => {
      if (!st || st.kind !== 'circle') return '';
      const isSel = sel && sel.index === idx;
      return `<button type="button" class="sp-cpill" data-sel="${idx}" aria-pressed="${isSel}"><i class="sp-topo-dot" style="background:${colorHex(st.color)}"></i><span>Circle ${idx + 1}</span><span class="sp-topo-tag sp-cpill-r">${Math.round(st.radiusDeg)}°</span></button>`;
    }).filter(Boolean).join('');

    const editorSection = sel
      ? `<div class="sp-editor-bar">
          ${circlePills ? `<div class="sp-circle-list" role="group" aria-label="Editable circles"><span class="sp-chip-label">Circles</span>${circlePills}</div>` : ''}
          <div class="sp-editor-row">
            <label class="sp-srow sp-editor-slider">
              <span class="sp-slabel">Circle ${sel.index + 1}</span>
              <input id="sel-radius" type="range" min="4" max="88" step="0.5" value="${sel.stroke.radiusDeg}" style="accent-color:${colorHex(sel.stroke.color)}">
              <output class="sp-sval" id="sel-radius-val">${Number(sel.stroke.radiusDeg).toFixed(1)}°</output>
            </label>
            <div class="sp-chip-row">
              <button type="button" class="sp-chip sp-action" id="btn-dup">Duplicate</button>
              <button type="button" class="sp-chip sp-danger" id="btn-del">Delete</button>
              <button type="button" class="sp-chip" id="btn-desel">Done</button>
            </div>
          </div>
        </div>`
      : `<div class="sp-editor-bar">
          ${circlePills ? `<div class="sp-circle-list" role="group" aria-label="Click a circle to edit"><span class="sp-chip-label">Edit a circle</span>${circlePills}</div>` : ''}
          ${p.tool === 'circle' ? `<div class="sp-sliders">${sliderHtml('circleRadius', 'New circle', 8, 75, 1, p.circleRadius, (v) => `${Math.round(v)}°`)}</div>` : ''}
        </div>`;

    body = `
      <div class="sp-panel-head">
        <div class="sp-chip-row">
          <div class="sp-chip-group" role="group" aria-label="Sphere tool">
            ${tools.map(([k, lbl]) => `<button type="button" class="sp-chip" data-set="tool" data-v="${k}" aria-pressed="${p.tool === k}">${lbl}</button>`).join('')}
          </div>
          <div class="sp-swatches" role="group" aria-label="Color">${swatches}</div>
          ${p.tool === 'draw' ? `<label class="sp-inline-check" for="d-close"><input id="d-close" type="checkbox" ${p.closeLoop ? 'checked' : ''}><span>Close loop</span></label>` : ''}
        </div>
        <div class="sp-chip-row">
          <button type="button" class="sp-chip sp-action" id="btn-undo" title="Undo (Ctrl+Z)" ${canUndoDraw() ? '' : 'disabled'}>Undo</button>
          <button type="button" class="sp-chip sp-action" id="btn-clear" ${p.strokes.length ? '' : 'disabled'}>Clear</button>
          <button type="button" class="sp-chip sp-action" data-preset="starter">4 rings</button>
          <button type="button" class="sp-chip sp-action" data-preset="seam">Seam + poles</button>
          <button type="button" class="sp-chip sp-action" data-preset="belt">Belt</button>
        </div>
      </div>
      ${editorSection}
      <p class="sp-draw-tip">Click any circle on the sphere (or pick one above) to show its <strong>move</strong> and <strong>resize</strong> handles — drag the center handle or rim to move it, or any square rim handle to resize it. In <strong>Edit circle</strong>, drag empty space to turn the sphere.</p>`;
  }

  modePanelHost.innerHTML = body;
  wireModeControls();
}

function wireModeControls() {
  const m = ui.mode;
  const p = modeParams[m];

  // Range sliders
  for (const inp of modePanelHost.querySelectorAll('input[type="range"][data-param]')) {
    const key = inp.dataset.param;
    const out = modePanelHost.querySelector(`[data-val="${key}"]`);
    const updateVal = (v) => {
      p[key] = v;
      if (out) {
        if (key === 'overlap') out.textContent = `${v.toFixed(2)}×`;
        else if (key.startsWith('s') && m === 'cones') out.textContent = `${v.toFixed(2)}×`;
        else if (key === 'amp') out.textContent = `${Math.round(v * 100)}%`;
        else if (key === 'count' || key === 'lobes' || key === 'strands') out.textContent = `${Math.round(v)}`;
        else if (key === 'radius' && m === 'cones' && p.space === 'disk') out.textContent = `r=${(0.14 + ((v - 8) / 77) * 2.15).toFixed(2)}`;
        else if (key === 'radius' && m === 'fixed') out.textContent = `${v.toFixed(1)}°`;
        else if (key === 'offset') out.textContent = `${v >= 0 ? '+' : ''}${Math.round(v)}°`;
        else out.textContent = `${Math.round(v)}°`;
      }
      scheduleModeRender();
    };
    inp.addEventListener('input', () => updateVal(parseFloat(inp.value)));
    inp.addEventListener('change', () => { updateVal(parseFloat(inp.value)); writeHash(); });
  }

  // Option chips (data-set / data-v)
  for (const btn of modePanelHost.querySelectorAll('.sp-chip[data-set]')) {
    btn.addEventListener('click', () => {
      const k = btn.dataset.set;
      let v = btn.dataset.v;
      if (k === 'rings') v = Number(v);
      p[k] = v;
      if (m === 'fixed' && k === 'poly') {
        const poly = POLYHEDRA[v];
        if (poly) p.radius = Number((poly.kissDeg + 4).toFixed(1));
      }
      if (m === 'draw' && k === 'tool' && (v === 'draw' || v === 'orbit')) {
        p.selected = -1;
      }
      buildModeControls();
      syncShell();
      renderModeOnly();
      writeHash();
    });
  }

  // Color swatches (Draw tab: also recolors selected circle live!)
  for (const btn of modePanelHost.querySelectorAll('.sp-swatch-btn[data-color]')) {
    btn.addEventListener('click', () => {
      const c = Number(btn.dataset.color);
      p.color = c;
      const sel = getSelectedCircle();
      if (sel) {
        if (sel.stroke.color !== c) pushDrawUndo();
        sel.stroke.color = c;
        buildModeControls();
        renderModeOnly();
        return;
      }
      for (const b of modePanelHost.querySelectorAll('.sp-swatch-btn[data-color]')) {
        b.setAttribute('aria-pressed', String(Number(b.dataset.color) === c));
      }
    });
  }

  // Circle selector pills (Draw tab — auto-frames circles on the far side of the sphere)
  for (const btn of modePanelHost.querySelectorAll('.sp-cpill[data-sel]')) {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.sel);
      if (p.tool === 'draw' || p.tool === 'orbit') p.tool = 'edit';
      selectStroke(p.selected === idx ? -1 : idx, { focus: true });
    });
  }

  // Selected circle live radius slider, Duplicate, Delete, Done
  const selRad = $('sel-radius');
  if (selRad) {
    const selOut = $('sel-radius-val');
    let radPushed = false;
    selRad.addEventListener('input', () => {
      const sel = getSelectedCircle();
      if (!sel) return;
      const v = clamp(parseFloat(selRad.value), 4, 88);
      if (!radPushed && Math.abs(v - sel.stroke.radiusDeg) > 1e-6) {
        pushDrawUndo();
        radPushed = true;
        const undo = $('btn-undo');
        if (undo) undo.disabled = false;
      }
      sel.stroke.radiusDeg = v;
      if (selOut) selOut.textContent = `${v.toFixed(1)}°`;
      refreshSelectedCirclePill();
      scheduleModeRender();
      syncSphereHandles();
    });
    const endRad = () => { radPushed = false; };
    selRad.addEventListener('change', endRad);
    selRad.addEventListener('pointerup', endRad);
    selRad.addEventListener('blur', endRad);
  }
  const btnDup = $('btn-dup');
  if (btnDup) {
    btnDup.addEventListener('click', () => {
      const sel = getSelectedCircle();
      if (!sel) return;
      pushDrawUndo();
      const c = unit3(sel.stroke.center);
      const basis = surf.cameraBasis();
      const shift = basis ? basis.rx : [0.3, 0.2, 0];
      const nextCenter = unit3([c[0] + 0.28 * shift[0], c[1] + 0.28 * shift[1], c[2] + 0.28 * shift[2]]);
      p.strokes.push({
        kind: 'circle',
        center: nextCenter,
        radiusDeg: sel.stroke.radiusDeg,
        color: (sel.stroke.color + 1) % 4,
      });
      selectStroke(p.strokes.length - 1);
    });
  }
  const btnDel = $('btn-del');
  if (btnDel) {
    btnDel.addEventListener('click', () => deleteSelectedCircle());
  }
  const btnDesel = $('btn-desel');
  if (btnDesel) {
    btnDesel.addEventListener('click', () => selectStroke(-1));
  }

  // Preset buttons (Draw tab)
  for (const btn of modePanelHost.querySelectorAll('[data-preset]')) {
    btn.addEventListener('click', () => {
      const fn = DRAW_PRESETS[btn.dataset.preset];
      if (!fn) return;
      pushDrawUndo();
      p.strokes = fn();
      p.selected = -1;
      buildModeControls();
      renderModeOnly();
    });
  }

  // Special buttons & checkboxes
  const kiss = $('btn-kiss');
  if (kiss) {
    kiss.addEventListener('click', () => {
      const poly = POLYHEDRA[p.poly] || POLYHEDRA.tetra;
      p.radius = Number((poly.kissDeg + 4).toFixed(1));
      buildModeControls();
      renderModeOnly();
      writeHash();
    });
  }
  const spinBtn = $('btn-spin');
  if (spinBtn) spinBtn.addEventListener('click', () => toggleSpin());

  const eqBtn = $('btn-equal');
  if (eqBtn) {
    eqBtn.addEventListener('click', () => {
      p.s0 = 1; p.s1 = 1; p.s2 = 1; p.s3 = 1;
      buildModeControls();
      renderModeOnly();
      writeHash();
    });
  }

  const vCells = $('v-cells');
  if (vCells) {
    vCells.addEventListener('change', () => {
      p.showCells = vCells.checked;
      renderModeOnly();
    });
  }
  const vDef = $('btn-vdef');
  if (vDef) {
    vDef.addEventListener('click', () => {
      p.overlap = 1.08;
      buildModeControls();
      renderModeOnly();
      writeHash();
    });
  }

  const dClose = $('d-close');
  if (dClose) {
    dClose.addEventListener('change', () => { p.closeLoop = dClose.checked; });
  }
  const btnUndo = $('btn-undo');
  if (btnUndo) {
    btnUndo.addEventListener('click', () => { undoDraw(); });
  }
  const btnClear = $('btn-clear');
  if (btnClear) {
    btnClear.addEventListener('click', () => {
      if (!p.strokes.length) return;
      pushDrawUndo();
      p.strokes = [];
      p.selected = -1;
      buildModeControls();
      renderModeOnly();
    });
  }
}

function deleteSelectedCircle() {
  const sel = getSelectedCircle();
  if (!sel) return false;
  pushDrawUndo();
  const p = modeParams.draw;
  p.strokes.splice(sel.index, 1);
  p.selected = -1;
  buildModeControls();
  renderModeOnly();
  return true;
}

// ---- Interactive 3D Sphere Drawing, Clicking to Select, & Rim-Drag Editing (Draw on sphere tab) ---------------------
{
  const viewCanvas = $('view');
  const surfWrap = $('surf-wrap');
  let activeDraw = null; // { id, tool: 'new-circle' | 'move-circle' | 'draw', stroke, moved, startX, startY, startHit?, startCenter? }
  let emptyTap = null;   // { id, x, y, moved } — clicking empty space in Edit mode deselects without blocking orbit

  viewCanvas.addEventListener('pointerdown', (e) => {
    if (ui.mode !== 'draw') return;
    const p = modeParams.draw;
    if (p.tool === 'orbit' || e.shiftKey || (e.pointerType === 'mouse' && e.button !== 0)) return;

    // 1. Edit tool: click any circle (rim or interior) to select & drag; drag empty space to orbit
    if (p.tool === 'edit') {
      const hitC = surf.hitTestCircles(e.clientX, e.clientY, p.strokes, { rimPx: 18, allowInterior: true });
      if (!hitC) {
        emptyTap = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
        return; // let camera turntable orbit smoothly!
      }
      const st = p.strokes[hitC.index];
      const hitU = surf.screenToSphere(e.clientX, e.clientY);
      e.stopImmediatePropagation();
      e.preventDefault();
      try { viewCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      p.selected = hitC.index;
      p.color = st.color;
      buildModeControls();
      syncShell();
      renderModeOnly();
      if (hitU) {
        activeDraw = {
          id: e.pointerId, tool: 'move-circle', stroke: st, moved: false,
          startX: e.clientX, startY: e.clientY, startHit: hitU, startCenter: unit3(st.center),
          snap: cloneDrawState(), dirty: false,
        };
        surfWrap.dataset.draggingCircle = '1';
      }
      return;
    }

    // 2. Add circle tool: clicking an existing circle's rim makes it editable & draggable; empty sphere adds a new circle!
    if (p.tool === 'circle') {
      const hitRim = surf.hitTestCircles(e.clientX, e.clientY, p.strokes, { rimPx: 14, allowInterior: false });
      if (hitRim) {
        const st = p.strokes[hitRim.index];
        const hitU = surf.screenToSphere(e.clientX, e.clientY);
        e.stopImmediatePropagation();
        e.preventDefault();
        try { viewCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        p.selected = hitRim.index;
        p.color = st.color;
        buildModeControls();
        syncShell();
        renderModeOnly();
        if (hitU) {
          activeDraw = {
            id: e.pointerId, tool: 'move-circle', stroke: st, moved: false,
            startX: e.clientX, startY: e.clientY, startHit: hitU, startCenter: unit3(st.center),
            snap: cloneDrawState(), dirty: false,
          };
          surfWrap.dataset.draggingCircle = '1';
        }
        return;
      }

      const hit = surf.screenToSphere(e.clientX, e.clientY);
      if (!hit) return; // missed sphere: allow camera orbit from background
      e.stopImmediatePropagation();
      e.preventDefault();
      try { viewCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      pushDrawUndo();
      const stroke = { kind: 'circle', center: hit, radiusDeg: p.circleRadius, color: p.color };
      p.strokes.push(stroke);
      p.selected = p.strokes.length - 1;
      activeDraw = { id: e.pointerId, tool: 'new-circle', stroke, moved: false, startX: e.clientX, startY: e.clientY };
      buildModeControls();
      syncShell();
      scheduleModeRender();
      return;
    }

    // 3. Draw ribbon tool (freehand sketching)
    if (p.tool === 'draw') {
      const hit = surf.screenToSphere(e.clientX, e.clientY);
      if (!hit) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      try { viewCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const preSnap = cloneDrawState();
      p.selected = -1;
      const stroke = { kind: 'free', pts: [hit], closed: false, color: p.color };
      p.strokes.push(stroke);
      activeDraw = { id: e.pointerId, tool: 'draw', stroke, moved: false, startX: e.clientX, startY: e.clientY, snap: preSnap };
      const undo = $('btn-undo'), clr = $('btn-clear');
      if (undo) undo.disabled = false;
      if (clr) clr.disabled = false;
      scheduleModeRender();
    }
  }, { capture: true });

  viewCanvas.addEventListener('pointermove', (e) => {
    if (emptyTap && e.pointerId === emptyTap.id) {
      if (Math.hypot(e.clientX - emptyTap.x, e.clientY - emptyTap.y) > 5) emptyTap.moved = true;
      return;
    }
    if (!activeDraw) {
      // Hover affordance over clickable circles
      if (ui.mode === 'draw' && e.pointerType === 'mouse' && !e.buttons) {
        const t = modeParams.draw.tool;
        if (t === 'edit' || t === 'circle') {
          const hit = surf.hitTestCircles(e.clientX, e.clientY, modeParams.draw.strokes, {
            rimPx: t === 'edit' ? 18 : 14,
            allowInterior: t === 'edit',
          });
          surfWrap.dataset.hoverCircle = hit ? '1' : '0';
        } else {
          surfWrap.dataset.hoverCircle = '0';
        }
      }
      return;
    }
    if (e.pointerId !== activeDraw.id) return;
    e.stopImmediatePropagation();
    const hit = surf.screenToSphere(e.clientX, e.clientY);
    if (!hit) return;
    const distPx = Math.hypot(e.clientX - activeDraw.startX, e.clientY - activeDraw.startY);
    if (distPx > 5) activeDraw.moved = true;

    if (activeDraw.tool === 'move-circle' && activeDraw.moved) {
      if (!activeDraw.dirty) {
        activeDraw.dirty = true;
        pushDrawUndo(activeDraw.snap);
        const undo = $('btn-undo');
        if (undo) undo.disabled = false;
      }
      activeDraw.stroke.center = rotateUnit(activeDraw.startCenter, activeDraw.startHit, hit);
      scheduleModeRender();
      syncSphereHandles();
    } else if (activeDraw.tool === 'new-circle' && activeDraw.moved) {
      const rDeg = clamp(Math.round(ang3(activeDraw.stroke.center, hit) * DEG * 2) / 2, 5, 85);
      activeDraw.stroke.radiusDeg = rDeg;
      const rIn = $('sel-radius'), rOut = $('sel-radius-val');
      if (rIn) rIn.value = String(rDeg);
      if (rOut) rOut.textContent = `${rDeg.toFixed(1)}°`;
      scheduleModeRender();
      syncSphereHandles();
    } else if (activeDraw.tool === 'draw') {
      const pts = activeDraw.stroke.pts;
      if (ang3(pts[pts.length - 1], hit) >= 0.04) {
        pts.push(hit);
        scheduleModeRender();
      }
    }
  }, { capture: true });

  const endDraw = (e) => {
    if (emptyTap && e.pointerId === emptyTap.id) {
      const wasTap = !emptyTap.moved;
      emptyTap = null;
      if (wasTap && modeParams.draw.selected >= 0) selectStroke(-1);
      return;
    }
    if (!activeDraw || e.pointerId !== activeDraw.id) return;
    e.stopImmediatePropagation();
    try { viewCanvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    delete surfWrap.dataset.draggingCircle;
    const p = modeParams.draw;
    if (activeDraw.tool === 'draw') {
      if (activeDraw.stroke.pts.length < 2) {
        p.strokes.pop();
        buildModeControls();
      } else {
        activeDraw.stroke.closed = !!p.closeLoop && activeDraw.stroke.pts.length >= 3;
        if (activeDraw.snap) pushDrawUndo(activeDraw.snap);
      }
    } else if (activeDraw.tool === 'new-circle' || activeDraw.tool === 'move-circle') {
      refreshSelectedCirclePill();
    }
    activeDraw = null;
    renderModeOnly();
  };
  viewCanvas.addEventListener('pointerup', endDraw, { capture: true });
  viewCanvas.addEventListener('pointercancel', endDraw, { capture: true });
}

// ---- Global display options -----------------------------------------------------------------------------------------
const optWidth = $('opt-width'), optMarks = $('opt-marks'), optEq = $('opt-eq');
optWidth.addEventListener('input', () => {
  ui.widthMul = parseFloat(optWidth.value);
  scheduleModeRender();
});
optMarks.addEventListener('change', () => {
  ui.showMarks = optMarks.checked;
  renderModeOnly();
});
optEq.addEventListener('change', () => {
  ui.showEquator = optEq.checked;
  renderModeOnly();
});

// ---- Pattern full screen & editor keyboard shortcuts ----------------------------------------------------------------
const fsBtn = $('fs2'), fsPane = $('pane2');
const nativeFsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
let fallbackFs = false;
const isPatternFs = () => !!fsPane && (nativeFsEl() === fsPane || fallbackFs);
function syncFs() {
  if (!fsPane) return;
  const on = isPatternFs();
  fsPane.classList.toggle('pane-fs', on);
  document.documentElement.style.overflow = fallbackFs ? 'hidden' : '';
  if (fsBtn) {
    fsBtn.setAttribute('aria-pressed', String(on));
    fsBtn.setAttribute('aria-label', on ? 'Leave full screen' : 'Pattern, full screen');
    fsBtn.title = on ? 'Leave full screen (Esc)' : 'Full screen';
  }
  try { patHost.redraw(); } catch (err) { /* ignore */ }
  requestAnimationFrame(() => { try { patHost.redraw(); } catch (err) { /* ignore */ } });
}
async function togglePatternFs() {
  if (!fsPane) return;
  if (isPatternFs()) {
    fallbackFs = false;
    if (nativeFsEl() === fsPane) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) { try { await exit.call(document); } catch (err) { /* ignore */ } }
    }
    syncFs();
    return;
  }
  const req = fsPane.requestFullscreen || fsPane.webkitRequestFullscreen;
  if (req && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
    try {
      await req.call(fsPane);
      fallbackFs = false;
      syncFs();
      return;
    } catch (err) { /* fallback */ }
  }
  fallbackFs = true;
  syncFs();
}
fsBtn.addEventListener('click', () => togglePatternFs());
document.addEventListener('fullscreenchange', () => { if (nativeFsEl() !== fsPane) fallbackFs = false; syncFs(); });
document.addEventListener('webkitfullscreenchange', () => { if (nativeFsEl() !== fsPane) fallbackFs = false; syncFs(); });
document.addEventListener('keydown', (e) => {
  const active = document.activeElement;
  const tag = active && active.tagName;
  const inTextInput = tag === 'TEXTAREA' || (tag === 'INPUT' && active.type !== 'range' && active.type !== 'checkbox');

  if (e.key === 'Escape') {
    if (fallbackFs) { fallbackFs = false; syncFs(); return; }
    if (ui.mode === 'draw' && modeParams.draw.selected >= 0) { selectStroke(-1); return; }
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && ui.mode === 'draw' && !inTextInput) {
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) {
      e.preventDefault();
      undoDraw();
      return;
    }
    if ((k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey)) {
      e.preventDefault();
      redoDraw();
      return;
    }
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && ui.mode === 'draw' && modeParams.draw.selected >= 0) {
    if (inTextInput) return;
    e.preventDefault();
    deleteSelectedCircle();
  }
});

// ---- Hints, Reset 3D view, ResizeObserver ---------------------------------------------------------------------------
for (const [wrapId, hintId] of [['pat-wrap', 'pat-hint'], ['surf-wrap', 'view-hint']]) {
  const wrap = $(wrapId), hint = $(hintId);
  if (wrap && hint) {
    wrap.addEventListener('pointerdown', () => { hint.hidden = true; }, { once: true });
  }
}
$('reset-view').addEventListener('click', () => {
  if (!surf.ok) return;
  surf.setView({ az: DEFAULT_UI.az, el: DEFAULT_UI.el, zoom: 1 });
  surf.render();
  syncSphereHandles();
  ui.az = DEFAULT_UI.az;
  ui.el = DEFAULT_UI.el;
  ui.userView = false;
  scheduleHash();
});
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(() => {
    if (surf.ok) { try { surf.resize(); surf.render(); syncSphereHandles(); } catch (err) { /* ignore */ } }
  }).observe($('surf-wrap'));
}
if (mqDark && typeof mqDark.addEventListener === 'function') {
  mqDark.addEventListener('change', () => {
    buildModeControls();
    updateTopoKey();
    syncSphereHandles();
  });
}

// ---- URL Hash persistence -------------------------------------------------------------------------------------------
let hashTimer = 0, lastHash = null;
function buildHash() {
  if (!state) return '#';
  const base = toHash(state, ui.userView ? { az: ui.az, el: ui.el } : {});
  const body = base.startsWith('#') ? base.slice(1) : base;
  const params = new URLSearchParams(body);
  if (ui.mode !== 'fixed') params.set('tab', ui.mode);
  const p = modeParams[ui.mode];
  if (ui.mode === 'fixed') {
    if (p.poly !== 'tetra') params.set('poly', p.poly);
    if (Math.abs(p.radius - 59) > 0.1) params.set('r', String(p.radius));
  } else if (ui.mode === 'cones') {
    if (p.space !== 'sphere') params.set('space', p.space);
    if (Math.abs(p.radius - 42) > 0.1) params.set('r', String(p.radius));
    if (p.rings !== 1) params.set('rings', String(p.rings));
  } else if (ui.mode === 'voronoi') {
    if (p.metric !== 'disk') params.set('metric', p.metric);
    if (Math.abs(p.overlap - 1.08) > 0.005) params.set('ov', p.overlap.toFixed(2));
  } else if (ui.mode === 'bands') {
    if (p.family !== 'great') params.set('fam', p.family);
    if (p.count !== 3) params.set('n', String(p.count));
  } else if (ui.mode === 'waves') {
    if (p.style !== 'tennis') params.set('style', p.style);
    if (p.lobes !== 2) params.set('lobes', String(p.lobes));
  }
  const str = params.toString();
  return str ? `#${str}` : '#';
}
function writeHash() {
  clearTimeout(hashTimer);
  hashTimer = 0;
  const h = buildHash();
  if (h === lastHash) return;
  lastHash = h;
  try { if (window.location.hash !== h) window.history.replaceState(null, '', h); } catch (err) { /* ignore */ }
  shareHash(h);
}
function scheduleHash() {
  clearTimeout(hashTimer);
  hashTimer = setTimeout(writeHash, 90);
}

function openAddress(raw) {
  const text = raw && raw.length > 1 ? raw : DEFAULT_HASH;
  const got = fromHash(text) || fromHash(DEFAULT_HASH);
  const body = text.includes('#') ? text.slice(text.indexOf('#') + 1) : text;
  const params = new URLSearchParams(body);

  const tab = params.get('tab');
  if (tab && MODE_TABS.some((t) => t.id === tab)) ui.mode = tab;
  const p = modeParams[ui.mode];
  if (ui.mode === 'fixed') {
    if (params.get('poly') && POLYHEDRA[params.get('poly')]) p.poly = params.get('poly');
    if (Number.isFinite(parseFloat(params.get('r')))) p.radius = clamp(parseFloat(params.get('r')), 10, 88);
  } else if (ui.mode === 'cones') {
    if (params.get('space') === 'disk' || params.get('space') === 'sphere') p.space = params.get('space');
    if (Number.isFinite(parseFloat(params.get('r')))) p.radius = clamp(parseFloat(params.get('r')), 8, 85);
    if (Number.isFinite(parseInt(params.get('rings'), 10))) p.rings = clamp(parseInt(params.get('rings'), 10), 1, 3);
  } else if (ui.mode === 'voronoi') {
    if (params.get('metric') === 'sphere' || params.get('metric') === 'disk') p.metric = params.get('metric');
    if (Number.isFinite(parseFloat(params.get('ov')))) p.overlap = clamp(parseFloat(params.get('ov')), 0.5, 1.45);
  } else if (ui.mode === 'bands') {
    if (['great', 'lat', 'grid', 'caps'].includes(params.get('fam'))) p.family = params.get('fam');
    if (Number.isFinite(parseInt(params.get('n'), 10))) p.count = clamp(parseInt(params.get('n'), 10), 2, 8);
  } else if (ui.mode === 'waves') {
    if (['tennis', 'wave', 'spiral', 'rose'].includes(params.get('style'))) p.style = params.get('style');
    if (Number.isFinite(parseInt(params.get('lobes'), 10))) p.lobes = clamp(parseInt(params.get('lobes'), 10), 2, 6);
  }

  const u = got.ui || DEFAULT_UI;
  if (Number.isFinite(u.az) && Number.isFinite(u.el)) {
    ui.az = u.az;
    ui.el = u.el;
    ui.userView = u.az !== DEFAULT_UI.az || u.el !== DEFAULT_UI.el;
    if (surf.ok) surf.setView({ az: ui.az, el: ui.el });
  }
  buildModeTabs();
  buildModeControls();
  lastHash = null;
  applyState(got.state, { cold: true });
}

window.addEventListener('hashchange', () => {
  if (window.location.hash === lastHash) return;
  openAddress(window.location.hash);
});

openAddress(window.location.hash);

// ---- Inspection / test hook -----------------------------------------------------------------------------------------
window.__playground = {
  state: () => ({ ...state, key: keyOf(state), kind: kindOf(state), mode: ui.mode, params: { ...modeParams[ui.mode] }, hash: buildHash() }),
  cones: () => (smoothModel ? smoothModel.cones.map((c) => ({ feature: c.feature, p: c.p.slice() })) : []),
  activateCard: (key) => activateCard(key),
  setMode: (m) => setMode(m),
  setParams: (patch) => { Object.assign(modeParams[ui.mode], patch); buildModeControls(); renderModeOnly(); },
  selectStroke: (idx) => selectStroke(idx),
  open: (sig) => openSignature(sig),
  setNumbers: (nums) => { inputCard(keyOf(state), nums, { dragging: false }); flushState(); },
  turn: (delta) => { if (!state) return; applyState(turnTwist(state, delta), { now: true, dragging: true }); },
  playTwist: (key) => startPlay(key || keyOf(state)),
  stopTwist: () => stopPlay(),
  held: () => patHost.held,
  coneAt: (f, x, y) => patHost.coneAt(f, x, y),
  sphereView: () => (surf.ok ? surf.getView() : null),
  resetPattern: () => patHost.reset(),
  perf: () => ({ ...perf, ribbon: patHost.stats }),
  monodromies: () => (currentPattern ? currentPattern.curves.map((c) => ({ label: c.label, ...c.monodromy })) : []),
};
