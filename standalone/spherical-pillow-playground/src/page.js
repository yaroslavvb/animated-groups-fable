// page.js — Spherical pillow playground: controller wiring the 6 spherical-surface tabs,
// smooth round sphere, lifted Poincaré disk ribbon renderer, and coupled PQRS partition cards.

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
const ang3 = (a, b) => Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1));
const DEG = 180 / Math.PI;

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
  spinOn: false, // optional slow auto-spin for Fixed circles / Bands / Waves
};

// ---- Panes & cards --------------------------------------------------------------------------------------------------
const patHost = createPatternHost($('pattern'), { tip: $('tip') });
const surf = createSphereSurface($('view'), {
  labelLayer: $('labels'),
  view: { az: ui.az, el: ui.el, zoom: 1 },
});

if (surf.ok) {
  surf.onView(() => {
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

// ---- Core recompute & render ----------------------------------------------------------------------------------------
function buildSmoothFor(st) {
  const activeCard = cardsOf(st).find((c) => c.active) || cardsOf(st)[0];
  return smoothWithDiscs(st, activeCard, { radius: 1, memo: smoothMemo });
}

function formatMonodromy(m, st) {
  if (!m) return { html: '', kind: 'none' };
  if (m.type === 'bubble') return { html: 'bubble', kind: 'bubble' };
  if (m.type === 'collar') {
    const who = m.feature >= 0 ? symbolHtml(m.feature, featureLabel(st, m.feature)) : `${m.order}-fold`;
    return { html: `collar ${who}`, kind: 'collar' };
  }
  if (m.type === 'wave') {
    return { html: '∞ wave', kind: 'wave' };
  }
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
  // Summarize cleanly: up to 6 individual pills, otherwise group by monodromy type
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
  });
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

function drawState(next, { flip = null, cold = false, dragging = false } = {}) {
  const t0 = now();
  state = next;
  if (flip && !cold) {
    // Switching cards without moving a slider changes NOTHING on either pane
    patHost.still(flip.invQ);
    cards.update(cardsOf(state), state);
    syncShell();
    writeHash();
    return;
  }
  smoothModel = buildSmoothFor(state);
  const t1 = now();
  currentPattern = computePattern(state, smoothModel, ui.mode, modeParams[ui.mode]);
  const t2 = now();
  patHost.show(state, currentPattern, { keepView: !cold, width: ui.widthMul, marks: ui.showMarks });
  surf.show(state, smoothModel, currentPattern, {
    cutKey: keyOf(state),
    widthMul: ui.widthMul,
    showMarks: ui.showMarks,
    showEquator: ui.showEquator,
  });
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
  // Give newly chosen orbifolds a gentle twist so the smooth sphere isn't completely flat/symmetric unless desired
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
  $('surf-sub').textContent = ui.mode === 'draw' && modeParams.draw.tool !== 'orbit'
    ? (modeParams.draw.tool === 'draw' ? 'drag on sphere to sketch ribbon' : 'click or drag on sphere to place circle')
    : `round sphere · equator ${eqName}`;
  $('surf-wrap').dataset.drawMode = ui.mode === 'draw' ? modeParams.draw.tool : 'orbit';
  // Update per-cone badges if Cone circles tab is active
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
      ['circle', 'Place circle'],
      ['draw', 'Draw ribbon'],
      ['orbit', 'Orbit sphere'],
    ];
    const swatches = [0, 1, 2, 3].map((c) =>
      `<button type="button" class="sp-swatch-btn" data-color="${c}" aria-pressed="${p.color === c}" aria-label="Color ${c + 1}" style="background:${colorHex(c)}"></button>`
    ).join('');
    body = `
      <div class="sp-panel-head">
        <div class="sp-chip-row">
          <div class="sp-chip-group" role="group" aria-label="Sphere tool">
            ${tools.map(([k, lbl]) => `<button type="button" class="sp-chip" data-set="tool" data-v="${k}" aria-pressed="${p.tool === k}">${lbl}</button>`).join('')}
          </div>
          <div class="sp-swatches" role="group" aria-label="Ribbon color">${swatches}</div>
          <label class="sp-inline-check" for="d-close"><input id="d-close" type="checkbox" ${p.closeLoop ? 'checked' : ''}><span>Close loop</span></label>
        </div>
        <div class="sp-chip-row">
          <button type="button" class="sp-chip sp-action" id="btn-undo" ${p.strokes.length ? '' : 'disabled'}>Undo</button>
          <button type="button" class="sp-chip sp-action" id="btn-clear" ${p.strokes.length ? '' : 'disabled'}>Clear</button>
          <button type="button" class="sp-chip sp-action" data-preset="starter">4 rings</button>
          <button type="button" class="sp-chip sp-action" data-preset="seam">Seam + poles</button>
          <button type="button" class="sp-chip sp-action" data-preset="belt">Belt</button>
        </div>
      </div>
      <div class="sp-sliders">
        ${sliderHtml('circleRadius', 'Tap radius', 8, 75, 1, p.circleRadius, (v) => `${Math.round(v)}°`)}
      </div>
      <p class="sp-draw-tip">In <strong>Place circle</strong>, click to stamp or drag outward to size a circle on the 3D sphere. In <strong>Draw ribbon</strong>, drag directly on the sphere to sketch. Hold <kbd>Shift</kbd> or pick <strong>Orbit sphere</strong> to rotate the camera.</p>`;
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
      // Smart radius adjustment when switching polyhedron in Fixed circles
      if (m === 'fixed' && k === 'poly') {
        const poly = POLYHEDRA[v];
        if (poly) p.radius = Number((poly.kissDeg + 4).toFixed(1));
      }
      buildModeControls();
      syncShell();
      renderModeOnly();
      writeHash();
    });
  }

  // Color swatches (Draw tab)
  for (const btn of modePanelHost.querySelectorAll('.sp-swatch-btn[data-color]')) {
    btn.addEventListener('click', () => {
      p.color = Number(btn.dataset.color);
      for (const b of modePanelHost.querySelectorAll('.sp-swatch-btn[data-color]')) {
        b.setAttribute('aria-pressed', String(Number(b.dataset.color) === p.color));
      }
    });
  }

  // Preset buttons (Draw tab)
  for (const btn of modePanelHost.querySelectorAll('[data-preset]')) {
    btn.addEventListener('click', () => {
      const fn = DRAW_PRESETS[btn.dataset.preset];
      if (!fn) return;
      p.strokes = fn();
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
    btnUndo.addEventListener('click', () => {
      if (p.strokes.length) { p.strokes.pop(); buildModeControls(); renderModeOnly(); }
    });
  }
  const btnClear = $('btn-clear');
  if (btnClear) {
    btnClear.addEventListener('click', () => {
      p.strokes = [];
      buildModeControls();
      renderModeOnly();
    });
  }
}

// ---- Interactive 3D Sphere Drawing & Circle Placement (Draw on sphere tab) ------------------------------------------
{
  const viewCanvas = $('view');
  let activeDraw = null; // { id, tool, stroke, moved, startX, startY }

  viewCanvas.addEventListener('pointerdown', (e) => {
    if (ui.mode !== 'draw') return;
    const p = modeParams.draw;
    if (p.tool === 'orbit' || e.shiftKey || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const hit = surf.screenToSphere(e.clientX, e.clientY);
    if (!hit) return; // missed the sphere: let user orbit from the background!

    e.stopImmediatePropagation();
    e.preventDefault();
    try { viewCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }

    if (p.tool === 'circle') {
      const stroke = { kind: 'circle', center: hit, radiusDeg: p.circleRadius, color: p.color };
      p.strokes.push(stroke);
      activeDraw = { id: e.pointerId, tool: 'circle', stroke, moved: false, startX: e.clientX, startY: e.clientY };
    } else {
      const stroke = { kind: 'free', pts: [hit], closed: false, color: p.color };
      p.strokes.push(stroke);
      activeDraw = { id: e.pointerId, tool: 'draw', stroke, moved: false, startX: e.clientX, startY: e.clientY };
    }
    const undo = $('btn-undo'), clr = $('btn-clear');
    if (undo) undo.disabled = false;
    if (clr) clr.disabled = false;
    scheduleModeRender();
  }, { capture: true });

  viewCanvas.addEventListener('pointermove', (e) => {
    if (!activeDraw || e.pointerId !== activeDraw.id) return;
    e.stopImmediatePropagation();
    const hit = surf.screenToSphere(e.clientX, e.clientY);
    if (!hit) return;
    const distPx = Math.hypot(e.clientX - activeDraw.startX, e.clientY - activeDraw.startY);
    if (distPx > 6) activeDraw.moved = true;

    if (activeDraw.tool === 'circle' && activeDraw.moved) {
      const rDeg = clamp(ang3(activeDraw.stroke.center, hit) * DEG, 5, 85);
      activeDraw.stroke.radiusDeg = Math.round(rDeg * 2) / 2;
      scheduleModeRender();
    } else if (activeDraw.tool === 'draw') {
      const pts = activeDraw.stroke.pts;
      if (ang3(pts[pts.length - 1], hit) >= 0.04) {
        pts.push(hit);
        scheduleModeRender();
      }
    }
  }, { capture: true });

  const endDraw = (e) => {
    if (!activeDraw || e.pointerId !== activeDraw.id) return;
    e.stopImmediatePropagation();
    try { viewCanvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const p = modeParams.draw;
    if (activeDraw.tool === 'draw') {
      if (activeDraw.stroke.pts.length < 2) {
        // Tiny click in draw mode: remove empty stroke
        p.strokes.pop();
        buildModeControls();
      } else {
        activeDraw.stroke.closed = !!p.closeLoop && activeDraw.stroke.pts.length >= 3;
      }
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

// ---- Pattern full screen --------------------------------------------------------------------------------------------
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
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && fallbackFs) { fallbackFs = false; syncFs(); } });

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
  ui.az = DEFAULT_UI.az;
  ui.el = DEFAULT_UI.el;
  ui.userView = false;
  scheduleHash();
});
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(() => {
    if (surf.ok) { try { surf.resize(); surf.render(); } catch (err) { /* ignore */ } }
  }).observe($('surf-wrap'));
}
if (mqDark && typeof mqDark.addEventListener === 'function') {
  mqDark.addEventListener('change', () => {
    buildModeControls();
    updateTopoKey();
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
  setMode: (m) => setMode(m),
  setParams: (patch) => { Object.assign(modeParams[ui.mode], patch); buildModeControls(); renderModeOnly(); },
  open: (sig) => openSignature(sig),
  setNumbers: (nums) => { inputCard(keyOf(state), nums, { dragging: false }); flushState(); },
  playTwist: (key) => startPlay(key || keyOf(state)),
  stopTwist: () => stopPlay(),
  perf: () => ({ ...perf, ribbon: patHost.stats }),
  monodromies: () => (currentPattern ? currentPattern.curves.map((c) => ({ label: c.label, ...c.monodromy })) : []),
};
