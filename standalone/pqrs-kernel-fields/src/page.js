// page.js — PQRS kernel fields: the controller. A fork of PQRS pillows' page.js (main 53a75d1c, Sun 29 Nov 2026):
// ONE state (pillows' state.js: the engine's state of four cone points), ONE look (the kernel's: kf/params.js), ONE
// ui ({ az, el: the turntable; lines: the partition lines }), and ONE door for every change of the state:
//
//   apply(next, { flip, cold, dragging, moved, play })
//       pattern   pattern/glue.js    (a flip: still(invQ) and nothing is drawn; the field is the orbifold's own, so
//                                     the next picture, drawn from the new cut, is the same picture)
//       cards     pillows' cards.js  (each Length slider runs over its card's track: region.js rangesOf)
//       surface   surface/show.js    (the solid, eased where it is flat; printed with the same field: surface/pane.js setField)
//       address   address.js         (toHash -> history.replaceState + shareHash, for the spacesheep viewer)
//
//   setLook(look)    the kernel panel (panel.js): both panes are redrawn, nothing else; the look goes into the address
//   setLines(on)     the partition lines of the Pattern pane (the box "Partition lines", off when the page opens)
//
// THE REGION (region.js; decision 3 of the lead). Every slider input goes through limit(state, want): a Length stops
// at the ends of its card's track, a Twist at a Length off its track stops at the region's edge. Play is
// playStep(state, play, dt), frame after frame: it first glides a Length that is off its track onto it, then turns
// the Twist round and round, never stopping, never reversing. A press on any card's slider stops Play.
//
// Dropped from pillows: the journey, the table of pillows, the commas' bake, the Voronoi chainmail. A slider's input
// is drawn once a frame (several inputs in one frame are one draw); a flip, a preset, a typed signature and a link
// are drawn at once, in the task that asked.

import {
  PRESETS, DEFAULT_UI, CARD_KEYS, stateFor, kindOf, keyOf, cardsOf, lengthText, twistText,
} from '../../pqrs-pillows/src/state.js';
import { flip } from '../../pqrs-pillows/src/flips.js';
import { createCards } from '../../pqrs-pillows/src/cards.js';
import { shareHash } from '../../classification-of-surfaces/src/sharehash.js';
import { isIosThirdPartyWebKit } from '../../two-features-two-handles/src/ios-120hz.js';
import { DEFAULT_LOOK, normalizeLook } from './kf/params.js';
import { fieldData } from './kf/data.js';
import { createPatternGlue } from './pattern/glue.js';
import { createSurfaceModel } from './surface/model.js';
import { createSurfacePane } from './surface/pane.js';
import { showSurface, resetSurface } from './surface/show.js';
import { tracksOf, allowed, limit, playStep, rangesOf, admit, turn, otherEnd } from './region.js';
import { createCardDisplay } from './card-display.js';
import { createPanel, sameLook } from './panel.js';
import { toHash, fromHash, quatToR, rToQuat } from './address.js';
import { relativeSliders } from './slider-drag.js';

/** THE SWITCH: false shows the quiet "surface loading" line instead of the 3D pane; everything else works. */
const SURFACE = true;

const $ = (id) => document.getElementById(id);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const now = () => (window.performance ? window.performance.now() : Date.now());
const warn = (...a) => { if (typeof console !== 'undefined') console.warn('PQRS kernel fields:', ...a); };
// iPadOS / iOS Chrome, Firefox, Edge (a WKWebView): one CSS transition or animation locks the page to 60 Hz for good
// (two-features-two-handles/src/ios-120hz.js); the class switches every one of them off (two-features' page.css)
if (isIosThirdPartyWebKit()) document.documentElement.classList.add('ios-wk-120');

// ---- the one state, the one look, the one ui ------------------------------------------------------------------------
let state = null;
let look = normalizeLook(DEFAULT_LOOK);
const ui = { az: DEFAULT_UI.az, el: DEFAULT_UI.el, lines: false };
let tab = 'play';
/** What the page had to correct on its own (an opening outside the region): for the checks, and said in the console. */
const notes = [];

const glue = createPatternGlue($('pattern'), { tip: $('tip'), look, lines: ui.lines, onView: () => scheduleHash() });
// On a narrow screen (a phone, an 11-inch iPad upright) the legend is one row under the Pattern pane's disc instead of
// a corner over it (verify/visual phone-legend-over-disc: 2.6 % of a phone's 170 px disc and the rosettes there).
{
  const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 900px)') : null;
  const placeLegend = () => {
    const lg = glue.legend, wrap = $('pat-wrap'), pane = $('pane2');
    if (!lg || !wrap || !pane) return;
    if (mq && mq.matches) { if (lg.parentNode !== pane) { pane.insertBefore(lg, wrap.nextSibling); lg.classList.add('kf-legend-out'); } }
    else if (lg.parentNode !== wrap) { wrap.appendChild(lg); lg.classList.remove('kf-legend-out'); }
  };
  placeLegend();
  if (mq) { if (typeof mq.addEventListener === 'function') mq.addEventListener('change', placeLegend); else if (typeof mq.addListener === 'function') mq.addListener(placeLegend); }
}
const cards = createCards($('cards'), {
  onActivate: (key) => activateCard(key),
  onInput: (key, numbers, meta) => inputCard(key, numbers, meta),
  onPlay: (key) => togglePlay(key),
  onGrab: () => stopPlay(),
  format: { length: lengthText, twist: twistText },
});

// the kernel panel: its four TeX symbols were typeset at build time in the template's hidden bank
const symbols = {};
for (const e of document.querySelectorAll('#kf-syms [data-sym]')) symbols[e.dataset.sym] = e;
const panel = createPanel($('kf-panel'), {
  look,
  lines: ui.lines,
  symbols,
  onLook: (next, meta) => setLook(next, { from: 'panel', dragging: !!(meta && meta.dragging) }),
  onLines: (on) => setLines(on, { from: 'panel' }),
});
// every slider of the page follows the pointer's motion, not its position (slider-drag.js): a press changes nothing
relativeSliders($('cards'), { wraps: '.pq-swrap', thumb: 22, valueAt: (input) => cardValue(input) });
relativeSliders($('kf-panel'), { wraps: '.kf-swrap', thumb: 22 });

// ---- the Surface pane: mountSurface(host) once, then surface/show.js on every change --------------------------------
// The surface is the solid of the orbifold (surface/model.js: pillows' surface-model.js at j = 0, eased where it is flat), the
// same whichever card is active. So an activation (a flip) draws nothing there: the picture stays as it is, pixel
// for pixel. The pane is printed with the field of the state its mesh was made for (surface.sm.state).
const surface = {
  on: false, sm: null, pane: null, started: false, fresh: true, info: null, fails: 0, error: null, userView: false,
  ms: { show: 0, look: 0 },
};
/** The field of a state in a look (the current look when none is given): src/kf/data.js, memoised there. */
const fdOf = (st, lk = look) => fieldData(st, lk);

function surfaceNote(text) {
  const el = $('surf-wait');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
}
function surfaceFailed(err) {
  surface.error = String(err && err.message ? err.message : err);
  surface.fails += 1;
  surface.fresh = true;                            // the next change starts cold
  if (surface.fails === 1) warn('the surface could not be drawn:', err);
  if (surface.fails >= 6) surface.on = false;      // give up quietly; the page works without it
  surfaceNote(surface.on ? 'surface not drawn for these numbers' : 'surface not available');
}

function mountSurface(host) {
  if (!SURFACE || typeof createSurfaceModel !== 'function' || typeof createSurfacePane !== 'function') return false;
  try {
    surface.sm = createSurfaceModel({ levels: 5 });
    surface.pane = createSurfacePane(host.canvas, { labelLayer: host.labels, view: { az: ui.az, el: ui.el, zoom: 1 }, loops: ui.lines });
    if (surface.pane && surface.pane.ok === false) throw new Error('no WebGL2 for the surface');
    if (typeof surface.pane.onView === 'function') {
      surface.pane.onView(() => {
        const v = surface.pane.getView ? surface.pane.getView() : null;
        if (!v || !Number.isFinite(v.az) || !Number.isFinite(v.el)) return;
        const zoom = Number.isFinite(v.zoom) && v.zoom > 0 ? v.zoom : 1;
        if (v.az === ui.az && v.el === ui.el && zoom === (ui.zoom || 1)) return;
        // the view as it is (the address writes it to 1e-4 degree: a reload gives the same picture); the reader has
        // turned the solid once it moved by 0.05 degree or zoomed
        const real = Math.abs(v.az - ui.az) >= 0.05 || Math.abs(v.el - ui.el) >= 0.05 || Math.abs(zoom - (ui.zoom || 1)) >= 1e-3;
        ui.az = v.az; ui.el = v.el; ui.zoom = zoom;
        if (real && !surface.userView) { surface.userView = true; syncReset(); }
        scheduleHash();
      });
    }
    surface.on = true;
    host.reset.hidden = false;
    host.hint.hidden = hintGone['view-hint'];
    surfaceNote('');
  } catch (err) {
    surface.on = false;
    surface.error = String(err && err.message ? err.message : err);
    warn('the surface pane could not start:', err);
    surfaceNote('surface not available');
  }
  return surface.on;
}

/**
 * The surface for a state. flip: an activation, which draws nothing; dragging: a slider is moving; cold: a new
 * signature or a link; steady: a Twist is playing (the solid is posed by its state alone, so a turn ends where it began).
 */
function drawSurface(st, { flip = null, dragging = false, cold = false, moved = null, steady = false } = {}) {
  const S = surface;
  if (!S.on) return;
  if (flip && S.started && !cold) { S.ms.show = 0; return; }
  const t0 = now(), coldNow = cold || S.fresh, pose = coldNow ? S.pose : null;
  try {
    const info = showSurface(S.pane, S.sm, st, fdOf, look, { flip, cold: coldNow, dragging, moved, steady, ...(pose ? { pose } : {}) });
    if (info && typeof info === 'object' && info.drawn !== false) {
      const fr = info.frame || {};
      S.info = { kind: fr.kind, flat: fr.flat, thick: fr.thick, swaps: fr.swaps, edges: fr.edges, exact: fr.exact, ease: info.ease || fr.ease || null, fd: info.fd ? info.fd.key : null };
    }
    S.started = true; S.fresh = false; S.fails = 0;
    S.level = coldNow && !pose;                    // a cold draw lays the solid level (a link may pose it); a slider's draw turns it as little as can be
    syncReset();
    surfaceNote('');
  } catch (err) {
    surfaceFailed(err);
  }
  S.ms.show = now() - t0;
}
/**
 * The Surface pane's reset is dimmed (aria-disabled) while there is nothing to reset: the solid level and the view the
 * opening's (verify/visual surface-reset-looks-active: it looked active at the opening, beside the Kernel's dimmed one).
 * It still works when pressed.
 */
function syncReset() {
  const b = $('reset-view');
  if (!b) return;
  const v = String(!!(surface.level && !surface.userView));
  if (b.getAttribute('aria-disabled') !== v) b.setAttribute('aria-disabled', v);
}
/** The lines box: the Surface pane's thin loops follow it (its edges and labels stay); drawn at once. */
function surfaceLoops() {
  if (!surface.on || !surface.pane || typeof surface.pane.setLoops !== 'function') return;
  try { surface.pane.setLoops(ui.lines); } catch (err) { /* drawn with the next change */ }
}
/** The look changed: the solid's print only (the model is not called: the mesh, the pose and the view stay). */
function surfaceLook() {
  const S = surface;
  if (!S.on || !S.started || !S.sm || !S.sm.state) return;
  const t0 = now();
  try {
    showSurface(S.pane, S.sm, S.sm.state, fdOf, look, { lookOnly: true });
  } catch (err) { surfaceFailed(err); }
  S.ms.look = now() - t0;
}

// ---- the cards: pillows' cards, each Length slider over its card's track ---------------------------------------------
/**
 * A Length slider's range on the sliders' grid of 0.001, rounded inward (a float's last digits never reach the DOM):
 * a range input snaps its value to min + k step, so a min off the grid would shift every value it shows, and two
 * computations of one track that differ in the 15th digit would write a new min on a press that moves nothing.
 */
function sliderRange(r) {
  const lo = Math.ceil(r[0] * 1000 - 1e-6) / 1000, hi = Math.floor(r[1] * 1000 + 1e-6) / 1000;
  return lo <= hi ? [lo, hi] : [Math.round(r[0] * 1000) / 1000, Math.round(r[1] * 1000) / 1000];
}
/** The three cards of a state, in the fixed order, each with its slider's range and its track (region.js). */
function cardsShown(st) {
  const list = cardsOf(st);
  let ranges = null;
  try { ranges = rangesOf(st, list); } catch (err) { ranges = null; }
  return list.map((c, i) => {
    const r = ranges ? (ranges.find((x) => x && x.key === c.key) || ranges[i]) : null;
    if (!r || !r.L) return c;                       // (no range from the region: pillows' own range stays)
    // off its track: as the region says, beyond the slider grid's half step (a Length a rounding past the end of its
    // track, as 2345's PR|QS at its opening, is not shown as off)
    const off = !!r.off && !!r.track && (c.L < r.track[0] - 5e-4 || c.L > r.track[1] + 5e-4);
    return { ...c, lRange: sliderRange(r.L), track: r.track ? r.track.slice() : null, off };
  });
}
/**
 * Each card's track on its Length slider. A card whose Length is off its track (another card's Twist carried it
 * there, or, for some signatures with two 2s, the region itself at the opening: region.js README) says so: data-off="1" on the card (page.css draws the part of the rail outside the track lighter, and the
 * number muted), and the slider's range reaches the Length, so it can only move back toward the track.
 */
function markTracks(list) {
  const roots = $('cards').children;
  list.forEach((c, i) => {
    const root = roots[i];
    if (!root) return;
    const off = c.off ? '1' : '0';
    if (root.dataset.off !== off) root.dataset.off = off;
    const input = root.querySelector('label.pq-srow input[type="range"]');
    if (!input || !c.track) return;
    const lo = parseFloat(input.min), hi = parseFloat(input.max), span = hi - lo;
    const t0 = (span > 0 ? clamp((c.track[0] - lo) / span, 0, 1) : 0).toFixed(4), t1 = (span > 0 ? clamp((c.track[1] - lo) / span, 0, 1) : 1).toFixed(4);
    if (input.style.getPropertyValue('--t0') !== t0) input.style.setProperty('--t0', t0);
    if (input.style.getPropertyValue('--t1') !== t1) input.style.setProperty('--t1', t1);
    // the track's ends on the rail (page.css): at the slider's own end, the rail's end (no light stub there)
    const at = (t) => `calc(11px + (100% - 22px) * ${t})`;
    const s0 = Number(t0) <= 1e-4 ? '0px' : at(t0), s1 = Number(t1) >= 1 - 1e-4 ? '100%' : at(t1);
    if (input.style.getPropertyValue('--s0') !== s0) input.style.setProperty('--s0', s0);
    if (input.style.getPropertyValue('--s1') !== s1) input.style.setProperty('--s1', s1);
    // a tick under the rail at the end of the track the card is beyond: visible beside the thumb
    const wrap = input.parentNode;
    let tick = wrap ? wrap.querySelector('.kf-trackend') : null;
    if (!tick && wrap && c.off) { tick = document.createElement('i'); tick.className = 'kf-trackend'; tick.setAttribute('aria-hidden', 'true'); wrap.appendChild(tick); }
    if (tick) {
      const beyondTop = c.L > c.track[1], left = c.off ? (beyondTop ? at(t1) : at(t0)) : '';
      if (tick.hidden !== !c.off) tick.hidden = !c.off;
      if (c.off && tick.style.left !== left) tick.style.left = left;
    }
    const title = c.off ? `Off its track ${lengthText(c.track[0])} to ${lengthText(c.track[1])}: the other cards' numbers hold this Length here; its slider can only move it back toward the track` : '';
    const row = input.closest('label.pq-srow');
    if (row && (row.getAttribute('title') || '') !== title) { if (title) row.setAttribute('title', title); else row.removeAttribute('title'); }
  });
}
// ---- the cards as shown: a card's thumb moves with its number, glides at a twin exchange, keeps its end ------------
// (verification rounds, Sun 29 Nov 2026; his rules "NOTHING may change when I switch between sliders" and "no sudden
// jumps".) Each card shows its partition's shortest loop. card-display.js makes the Twist each card shows from the
// state's own numbers: where another card's loop gives way to its twin (region.js counts it) its thumb and number glide
// to the twin's Twist in 0.22 s and follow it from there; every other change is shown exactly, however fast; a press,
// a key or the Play button changes nothing (a glide under way goes on); a thumb keeps the end it came from while its
// Twist is a hair past it. The cards' own numbers stay on their outputs (data-value, the checks' precise numbers),
// and every drag and key starts from them.
const display = createCardDisplay({ reduced: reducedMotion });
let shownList = null, shownSt = null, glideRaf = 0;
/** The cards as shown now; a frame more while a thumb glides. */
function paintCards() {
  if (!shownList) return;
  const shown = display.paint(shownList, shownSt, now());
  // cards.js gets each card's chart (its keys step from it); the thumb and the text of a gliding card show the glide
  cards.update(shownList.map((c, i) => (shown[i].rep === c.tw ? c : { ...c, tw: shown[i].rep })), shownSt);
  const roots = $('cards').children;
  let gliding = false;
  shownList.forEach((c, i) => {
    const root = roots[i], s = shown[i];
    if (!root || !s) return;
    const o = root.querySelectorAll('.pq-sval')[1], input = root.querySelectorAll('input[type="range"]')[1];
    if (o && o.dataset.value !== String(c.tw)) o.dataset.value = String(c.tw);
    if (s.gliding) gliding = true;
    if (s.shown === s.rep || !o || !input) return;
    const v = String(Math.round(clamp(s.shown, -0.5, 0.5) * 1000) / 1000), text = twistText(s.shown), num = o.firstChild;
    if (input.value !== v) input.value = v;
    if (num && num.textContent !== text) num.textContent = text;
  });
  if (gliding && !glideRaf) glideRaf = requestAnimationFrame(() => { glideRaf = 0; paintCards(); });
}
function showCards(st, { cold = false } = {}) {
  const list = cardsShown(st);
  if (cold) display.reset();                       // another orbifold: nothing glides from the last one's numbers
  shownList = list; shownSt = st;
  paintCards();
  markTracks(list);
}
/** A card's slider and which of its two (for slider-drag.js). */
function cardOfInput(input) {
  const root = input.closest('.pq-card'), i = root ? Array.prototype.indexOf.call($('cards').children, root) : -1;
  return { i, which: input.closest('label.pq-srow') ? 'L' : 'tw' };
}
/** The cards' own numbers in the page's state now (memoised by the state: it changes with every input, synchronously). */
let ownMemo = null;
function ownCards() {
  if (!state) return null;
  if (!ownMemo || ownMemo.st !== state) { let list = null; try { list = cardsOf(state); } catch (err) { list = null; } ownMemo = { st: state, list }; }
  return ownMemo.list;
}
/** The number a drag of this slider starts from and is measured against: the card's own (a Twist in its thumb's chart). */
function cardValue(input) {
  const { i, which } = cardOfInput(input), list = ownCards(), c = list && list[i];
  if (!c) return parseFloat(input.value);
  return which === 'L' ? c.L : display.valueAt(i, c.tw, c.active);
}

// ---- the address ---------------------------------------------------------------------------------------------------
let hashTimer = 0, lastHash = null;
/**
 * What the address holds besides the state and the look (verification round, Sun 29 Nov 2026: a reload gives back the
 * same picture): the turntable's view once the reader turned it, the pattern's view where it is not the orbifold's
 * first (firstPv: taken at every cold draw), and the solid's pose and camera radius where the solid is not level.
 */
let firstPv = null;
const sameCode = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= 1e-9 * Math.max(1, Math.abs(x)));
function hashNow() {
  const u = { lines: ui.lines };
  if (surface.userView) { u.az = ui.az; u.el = ui.el; u.zoom = ui.zoom || 1; }
  let pv = null;
  try { pv = glue.viewCode(state); } catch (err) { pv = null; }
  if (pv && firstPv && !sameCode(pv, firstPv)) u.pv = pv;
  if (surface.on && surface.started && surface.sm && surface.level === false) {
    try { const p = poseFor(state); if (p) { u.q = rToQuat(p.R); u.cr = p.radius; } } catch (err) { /* the level pose */ }
  }
  return toHash(state, u, look);
}
/**
 * The solid's pose for `state`: the model's own, or, after a press not yet drawn (the model still holds the old cut),
 * the pose the next move would take for the new cut, the one that lays its cone points on the ones shown (a model of
 * its own, set at the shown pose and moved to the new cut: sm.update's least turn). Memoised for the press.
 */
let poseMemo = null;
function poseFor(st) {
  const sm = surface.sm;
  if (!sm || !sm.state) return null;
  if (keyOf(sm.state) === keyOf(st)) return { R: sm.rotation, radius: sm.radius };
  if (poseMemo && poseMemo.from === sm.state && poseMemo.to === st) return poseMemo.pose;
  const dry = createSurfaceModel({ levels: 1 });
  dry.set(sm.state, { pose: sm.rotation, radius: sm.radius });
  dry.update(st, {});
  poseMemo = { from: sm.state, to: st, pose: { R: dry.rotation, radius: dry.radius } };
  return poseMemo.pose;
}
function writeHash() {
  clearTimeout(hashTimer);
  hashTimer = 0;
  if (!state) return;
  const h = hashNow();
  if (h === lastHash) return;
  lastHash = h;
  try { if (window.location.hash !== h && !(h === '#' && window.location.hash === '')) window.history.replaceState(null, '', h); } catch (err) { /* a sandboxed frame may refuse */ }
  shareHash(h);
}
function scheduleHash() {
  clearTimeout(hashTimer);
  hashTimer = setTimeout(writeHash, 80);
}

// ---- the one door ----------------------------------------------------------------------------------------------------
let pending = null, frame = 0;
/** Script time of the last draw, part by part (ms), and the sums over the slider frames since perfReset(): for the checks. */
const perf = { last: null, drag: null, look: null };
function perfReset() { perf.drag = { n: 0, pattern: 0, cards: 0, surface: 0, rest: 0, total: 0, worst: 0 }; }
perfReset();
function draw(next, { flip = null, cold = false, dragging = false, moved = null, play: playing = false } = {}) {
  const t0 = now();
  state = next;
  // a flip moves nothing: the Pattern pane is left exactly as it is (the motion is remembered for the next slider
  // move), and so is the Surface pane. Only what a slider changes is redrawn.
  if (flip && !cold) glue.still(flip.invQ);
  else glue.show(state, { keepView: !cold });
  if (cold) { try { firstPv = glue.viewCode(state); } catch (err) { firstPv = null; } }
  const t1 = now();
  showCards(state, { cold });
  const t2 = now();
  drawSurface(state, { flip, cold, dragging, moved, steady: !!playing });
  const t3 = now();
  syncShell();
  if (dragging) scheduleHash(); else writeHash();
  const t4 = now();
  perf.last = { kind: flip ? 'flip' : cold ? 'cold' : dragging ? 'drag' : 'step', pattern: t1 - t0, cards: t2 - t1, surface: t3 - t2, rest: t4 - t3, total: t4 - t0 };
  if (!flip && !cold) {
    const d = perf.drag;
    d.n += 1; d.pattern += t1 - t0; d.cards += t2 - t1; d.surface += t3 - t2; d.rest += t4 - t3; d.total += t4 - t0;
    if (t4 - t0 > d.worst) d.worst = t4 - t0;
  }
}
function flush() {
  if (!frame) return;
  cancelAnimationFrame(frame);
  frame = 0;
  const p = pending;
  pending = null;
  if (p) draw(p.state, p.opts);
}
/**
 * Every change of the state comes through here. opts.flip = { invQ, before } (an activation), opts.cold (another
 * orbifold, a link), opts.dragging (a slider under the finger), opts.play (Play's own step). Nothing is done when
 * nothing changed.
 */
function apply(next, opts = {}) {
  if (!next) return;
  // anything but Play's own step ends a Twist that is playing: a slider moved, another card, another orbifold
  if (play && !opts.play) haltPlay();
  if (next === state && !opts.flip && !opts.cold) {
    // nothing changed. The end of a drag still says so: the frame not yet drawn is drawn at rest, and the address
    // is written
    if (opts.dragging) return;
    if (pending) pending.opts.dragging = false;
    else writeHash();
    return;
  }
  if (opts.flip || opts.cold || opts.now) { flush(); draw(next, opts); return; }
  pending = { state: next, opts: { dragging: !!opts.dragging, moved: opts.moved || null } };
  state = next;                                   // what the next input builds on
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; const p = pending; pending = null; if (p) draw(p.state, p.opts); });
}

// ---- Play: a card's Twist round and round ----------------------------------------------------------------------------
// As on PQRS pillows (his ask, Sun 29 Nov 2026: "the twist controls should have a button which plays the twist in a
// loop"): the mark beside a Twist's name. Here each step is region.js playStep: a Length off its card's track first
// glides onto it (about 0.4 s, eased), then the Twist goes round at pillows' pace and comes in at -1/2 past +1/2 (the
// same orbifold), for ever: it never stops or reverses by itself. One Twist plays at a time; a press on any card's
// slider, the same button, another orbifold or the Tutorial tab stops it. A change of the look does not.
let play = null;                                   // { key, raf, last, region } while a Twist plays
/** Play ends where it is; nothing is drawn. */
function haltPlay() {
  if (!play) return false;
  cancelAnimationFrame(play.raf);
  play = null;
  cards.setPlaying(null);
  return true;
}
/** Play ends, and the frame drawn last (in a hurry, as under a drag) is let settle; the address is written. */
function stopPlay() {
  if (!haltPlay()) return false;
  apply(state, { dragging: false });
  return true;
}
function playTick(ts) {
  if (!play) return;
  play.raf = requestAnimationFrame(playTick);
  // the first frame starts the clock and moves nothing: its interval is not known (1/60 s was twice a step at 120 Hz)
  const dt = play.last ? Math.min(0.05, Math.max(0, (ts - play.last) / 1000)) : 0;
  play.last = ts;
  if (document.hidden || tab !== 'play' || !state) return;
  if (keyOf(state) !== play.key) { stopPlay(); return; }
  let r;
  try { r = playStep(state, play.region, dt); } catch (err) { warn('Play stopped:', err); stopPlay(); return; }
  if (r && 'play' in r) play.region = r.play;
  const next = r && r.state ? r.state : state;
  if (next === state) return;
  apply(next, { now: true, dragging: true, moved: play.key, play: true });
}
function startPlay(key) {
  stopPlay();
  if (!state || !CARD_KEYS.includes(key)) return false;
  if (key !== keyOf(state)) activateCard(key);      // that card's loop becomes the cut: a flip, nothing changes on the page
  flush();
  dropHint('view-hint');
  play = { key, raf: 0, last: 0, region: null };
  cards.setPlaying(key);
  play.raf = requestAnimationFrame(playTick);
  return true;
}
function togglePlay(key) {
  if (play && play.key === key) return !stopPlay();
  return startPlay(key);
}

// ---- the cards' two doors: a press (activation), a move (limit) ------------------------------------------------------
/**
 * A press: pillows' state.js activate without its re-tie of the comma print, which this page never draws (that re-tie
 * is 40 to 110 ms a press on the Intel, the flip itself 0.1 to 0.2 ms: dev/integrate/press-cost.mjs). The state is
 * the same but for `print` (null: the engine's pattern model then lays the family's own commas, which the overlay
 * drops). Returns activate's { state, invQ, Q, before, changed }.
 */
function press(st, key) {
  if (!CARD_KEYS.includes(key) || key === keyOf(st)) return { state: st, changed: false };
  const r = flip(st, key);
  return { state: { ...r.state, print: null }, invQ: r.invQ, Q: r.Q, before: st, changed: true };
}
function activateCard(key) {
  const r = press(state, key);
  if (!r.changed) return false;
  // (pillows drops the "Drag to turn" hint here; this page does not: a press changes no pixel)
  apply(r.state, { flip: { invQ: r.invQ, Q: r.Q, before: r.before } });
  return true;
}
let lastStop = null;
function inputCard(key, numbers, meta = {}) {
  const pressed = key !== keyOf(state) && activateCard(key);         // a slider of another card: that card first
  const want = {};
  if (Number.isFinite(numbers.L)) want.L = numbers.L;
  if (Number.isFinite(numbers.tw)) {
    // the slider's value is in its thumb's chart: the Twist it asks for is that value less the chart's shift (0 but for
    // a card shown at the end its thumb came from while its Twist is a hair past it: card-display.js)
    const i = CARD_KEYS.indexOf(key), list = ownCards(), c = list && list[i];
    want.tw = numbers.tw - (c ? display.nOf(i, c.tw, c.active) : 0);
  }
  // A let-go (a range's 'change': the end of a drag, a key) asking for the state's own number rounded onto the
  // slider's grid of 0.001 is no move: after a stop the thumb shows the stopped number rounded, and the let-go read that
  // back and moved the state by up to half a step after the release (verify/jumps letgo-nudge-after-stop: 2229 PR|QS
  // 0.43323 -> 0.433, 28 % of the Pattern's pixels; 2222 another card's thumb across its whole slider)
  if (!meta.dragging) {
    if ('L' in want && Math.abs(want.L - state.L) < 5e-4) delete want.L;
    if ('tw' in want && Math.abs(want.tw - state.tw) < 5e-4) delete want.tw;
  }
  let r;
  try {
    if ('tw' in want && (want.tw > 0.5 || want.tw < -0.5)) {
      // past the end the thumb is shown at (its chart's shift): to that end, checked; there the state is written from
      // the other end (the same orbifold, region.js otherEnd), and on from it
      const end = want.tw > 0 ? 0.5 : -0.5, r1 = limit(state, { ...want, tw: end });
      r = r1.state.tw === end ? limit(otherEnd(r1.state), { tw: want.tw - 2 * end }) : r1;
    } else r = limit(state, want);
  } catch (err) { warn('a move the region could not take:', err); r = { state, stopped: 'error' }; }
  const next = r && r.state ? r.state : state;
  lastStop = r ? r.stopped || null : null;
  if (next !== state) dropHint('view-hint');
  apply(next, { dragging: !!meta.dragging, moved: key });
  // A move that stopped (a track's end, the region's edge): the thumb goes back to the number the state has, at once,
  // in this very event, so that it stays at the stop while the pointer goes on past it. And the first move of a card
  // pressed in this very event (a finger, whose press waits for the first movement; a key; an input and its change at
  // once): the press redrew the cards with the old numbers, so the slider would read the old number back on its
  // 'change' and undo the move. (Integrator, Sun 29 Nov 2026: dev/integrate/probe-set.mjs.) And a let-go with no frame
  // left to draw: the slider was held with the range it was grabbed with (cards.js), and is laid afresh now, while the
  // hand leaves it (an off-track card dragged back onto its track kept its stretched range, and a later press anywhere
  // re-laid it: its thumb moved 9.6 css px at a press, verify/rejumps-1 G).
  if (lastStop || pressed || (!meta.dragging && !pending)) showCards(state);
}

// ---- presets, the typed orders ---------------------------------------------------------------------------------------
/**
 * A state the page opens. A link may hold any state the page can reach (a card off its track included): region.js
 * admit() returns it as it is, and brings a state the page could not have reached (outside the region, a cut longer
 * than its twin) inside. Every preset and typed signature opens inside the region with its cut's Length on its track
 * (region.js says so of its floors); should one not, its cut's Length is moved onto its track. Either correction is
 * said in the console and kept for the checks (window.__pqrs.notes()).
 */
function opening(st, { link = false } = {}) {
  let next = st;
  try {
    const r = admit(st);
    if (r && r.state) next = r.state;
    if (r && r.changed) { const text = `${st.k}: ${link ? 'the link' : 'the opening'} was corrected (${r.why || 'not admitted'})`; notes.push(text); warn(text); }
    if (!link) {
      const i = CARD_KEYS.indexOf(keyOf(next)), tr = tracksOf(next)[i];
      if (next.L < tr.lmin - 5e-4 || next.L > tr.lmax + 5e-4) {
        const m = limit(next, { L: clamp(next.L, tr.lmin, tr.lmax) });
        const text = `${st.k}: the opening's Length ${lengthText(next.L)} was off its track [${lengthText(tr.lmin)}, ${lengthText(tr.lmax)}]; moved to ${lengthText(m.state.L)}`;
        notes.push(text); warn(text);
        next = m.state;
      }
    }
  } catch (err) {
    warn('the region could not be asked about this state:', err);
  }
  return next;
}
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
  if (!fromField) sigIn.value = PRESETS.includes(st.k) ? '' : st.k;
  sigPop.hidden = true;
  if (state && st.k === state.k && fromField) { syncShell(); return true; }      // already shown: nothing moves
  apply(opening(st), { cold: true });
  return true;
}
function readField({ final = false } = {}) {
  const raw = sigIn.value, s = raw.replace(/[\s,;·]+/g, '');
  if (!s) { sigPop.hidden = true; return; }
  if (/^[2-9]{4}$/.test(s)) {
    if (!openSignature(s, { fromField: true })) refuse(`No pattern for ${s} here: four orders from 2 to 9.`);
    return;
  }
  const bad = /[^2-9]/.test(s) || s.length > 4;
  if (bad || final) refuse('Four cone points only: four orders, each from 2 to 9, such as 2346.');
}
sigIn.addEventListener('input', () => readField());
sigIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); readField({ final: true }); } });
for (const b of document.querySelectorAll('.chip[data-sig]')) b.addEventListener('click', () => openSignature(b.dataset.sig));

function syncShell() {
  const k = state.k, preset = PRESETS.includes(k);
  for (const b of document.querySelectorAll('.chip[data-sig]')) {
    const on = b.dataset.sig === k, v = String(on), title = on ? `Back to the opening numbers of ${k}` : `Open ${b.dataset.sig}`;
    if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v);
    // the chip already shown resets the numbers to its opening (a jump he asks for): its title says so
    if (b.title !== title) b.title = title;
  }
  if (!preset && document.activeElement !== sigIn && sigIn.value.replace(/[\s,;·]+/g, '') !== k) sigIn.value = k;
  const on = !preset && sigIn.value.replace(/[\s,;·]+/g, '') === k ? '1' : '0';
  if (sigIn.dataset.on !== on) sigIn.dataset.on = on;
  const flat = kindOf(state) === 'E';
  const sub = flat ? 'Euclidean plane' : 'Poincaré disc', surf = flat ? 'the solid' : 'the solid, in the Poincaré ball';
  if ($('pat-sub').textContent !== sub) $('pat-sub').textContent = sub;
  if ($('surf-sub').textContent !== surf) $('surf-sub').textContent = surf;
}

// ---- the look, the lines ---------------------------------------------------------------------------------------------
// A change of the look redraws both panes and nothing else (no card, no state); several changes in one frame are one
// draw. The address follows (at rest at once, under a drag 80 ms after the last move).
let lookFrame = 0, lookDragging = false;
function drawLook() {
  if (lookFrame) { cancelAnimationFrame(lookFrame); lookFrame = 0; }
  const t0 = now();
  glue.setLook(look);
  const t1 = now();
  surfaceLook();
  perf.look = { pattern: t1 - t0, surface: now() - t1, total: now() - t0 };
  if (lookDragging) scheduleHash(); else writeHash();
}
function setLook(next, { from = null, dragging = false, now: at = false } = {}) {
  const L = normalizeLook(next);
  lookDragging = !!dragging;
  if (sameLook(L, look)) {
    if (from !== 'panel') panel.set(look);
    if (!dragging) { if (lookFrame) drawLook(); else writeHash(); }
    return false;
  }
  look = L;
  if (from !== 'panel') panel.set(look);
  if (at) drawLook();
  else if (!lookFrame) lookFrame = requestAnimationFrame(() => { lookFrame = 0; drawLook(); });
  return true;
}
function setLines(on, { from = null } = {}) {
  const v = !!on;
  if (from !== 'panel') panel.setLines(v);
  if (v === ui.lines) return false;
  ui.lines = v;
  glue.setLines(v);
  surfaceLoops();
  writeHash();
  return true;
}

// ---- the Pattern pane, full screen -----------------------------------------------------------------------------------
// As PQRS pillows got it (his ask there, Sun 29 Nov 2026, 13:26 PST: "add a functional full screen icon to the poincare
// disk"; pillows' page.js, main 285eab4a): the button in the Pattern pane's corner. The pane takes the whole screen by
// the browser's own full screen where that is allowed; where it is not (the spacesheep viewer's sandboxed frame has no
// full-screen permission, an iPhone) the pane is laid over the whole page instead, so the button always does
// something. The same button, or Esc, brings the pane back. The shared sheets dress it (two-features' #pane2.pane-fs,
// #pane2:fullscreen; pillows' .pq-fs). The field's canvas and the overlay are drawn from one frame of the pane at its
// new size (glue.redraw: the field inside the pane's own draw), so they stay in register entering and leaving it.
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
  // the pane has another size: drawn now, and again once the browser has laid it out
  try { glue.redraw(); } catch (err) { /* drawn on the next change */ }
  requestAnimationFrame(() => { try { glue.redraw(); } catch (err) { /* likewise */ } });
}
async function togglePatternFs() {
  if (!fsPane) return;
  if (isPatternFs()) {
    fallbackFs = false;
    if (nativeFsEl() === fsPane) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) { try { const r = exit.call(document); if (r && typeof r.then === 'function') await r; } catch (err) { /* the browser keeps it: Esc leaves */ } }
    }
    syncFs();
    return;
  }
  const req = fsPane.requestFullscreen || fsPane.webkitRequestFullscreen;
  if (req && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
    try {
      const r = req.call(fsPane);
      if (r && typeof r.then === 'function') await r;
      fallbackFs = false;
      syncFs();
      return;
    } catch (err) { /* refused (a frame without the permission): the pane over the whole page instead */ }
  }
  fallbackFs = true;
  syncFs();
}
if (fsBtn) fsBtn.addEventListener('click', () => { togglePatternFs(); });
const onFsChange = () => { if (nativeFsEl() !== fsPane) fallbackFs = false; syncFs(); };
document.addEventListener('fullscreenchange', onFsChange);
document.addEventListener('webkitfullscreenchange', onFsChange);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && fallbackFs) { fallbackFs = false; syncFs(); } });

// ---- tabs ----------------------------------------------------------------------------------------------------------
function showTab(next) {
  tab = next === 'tutorial' ? 'tutorial' : 'play';
  if (tab !== 'play') stopPlay();
  if (tab !== 'play' && isPatternFs()) togglePatternFs();
  for (const b of document.querySelectorAll('.tab2[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  $('play').hidden = tab !== 'play';
  $('tutorial').hidden = tab !== 'tutorial';
  if (tab === 'play') {
    // the canvases had no size while hidden
    glue.redraw();
    if (surface.on) { try { surface.pane.resize(); surface.pane.render(); } catch (err) { /* drawn on the next change */ } }
  }
}
for (const b of document.querySelectorAll('.tab2[data-tab]')) b.addEventListener('click', () => showTab(b.dataset.tab));

// ---- small things ----------------------------------------------------------------------------------------------------
// the two hints go at the first touch of their pane; the Surface's also once a slider moves (it lies over the foot
// of the pane, where a cone point may stand). A press that moves nothing leaves them.
const hintGone = { 'pat-hint': false, 'view-hint': false };
function dropHint(id) { if (hintGone[id]) return; hintGone[id] = true; $(id).hidden = true; }
for (const [wrapId, hintId] of [['pat-wrap', 'pat-hint'], ['surf-wrap', 'view-hint']]) {
  const wrap = $(wrapId);
  wrap.addEventListener('pointerdown', () => dropHint(hintId), { once: true });
  wrap.addEventListener('keydown', () => dropHint(hintId), { once: true });
}
$('reset-view').addEventListener('click', () => {
  if (!surface.on) return;
  try { surface.pane.setView({ az: DEFAULT_UI.az, el: DEFAULT_UI.el, zoom: 1 }); surface.pane.render(); } catch (err) { /* the view stays */ }
  // As on pillows: the solid is turned as little as can be while the sliders move, so after a while it may stand any
  // way up. The reset lays it level again, turning it there over half a second (surface/show.js resetSurface).
  try {
    if (surface.started) resetSurface(surface.pane, surface.sm, fdOf, look, { reducedMotion: reducedMotion() });
  } catch (err) { surfaceFailed(err); }
  ui.az = DEFAULT_UI.az; ui.el = DEFAULT_UI.el; surface.userView = false;
  surface.level = true;
  syncReset();
  scheduleHash();
});
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(() => { if (surface.on && tab === 'play') { try { surface.pane.resize(); surface.pane.render(); } catch (err) { /* next change */ } } }).observe($('surf-wrap'));
}

// ---- links -----------------------------------------------------------------------------------------------------------
function openAddress(raw, { initial = false } = {}) {
  const text = String(raw || '');
  if (/^#?tutorial$/.test(text)) { if (!state) apply(opening(stateFor('3333')), { cold: true }); showTab('tutorial'); return; }
  const got = fromHash(text);
  const u = got.ui;
  const zoom = Number.isFinite(u.zoom) && u.zoom > 0 ? u.zoom : 1;
  const viewed = Number.isFinite(u.az) && Number.isFinite(u.el) && (u.az !== DEFAULT_UI.az || u.el !== DEFAULT_UI.el || zoom !== 1);
  ui.az = Number.isFinite(u.az) ? u.az : DEFAULT_UI.az;
  ui.el = Number.isFinite(u.el) ? u.el : DEFAULT_UI.el;
  ui.zoom = zoom;
  surface.userView = viewed;
  if (surface.on && (viewed || !initial)) { try { surface.pane.setView({ az: ui.az, el: ui.el, zoom }); } catch (err) { /* the view stays */ } }
  // the look and the lines first, drawn by the cold apply below together with the orbifold
  look = normalizeLook(got.look);
  panel.set(look);
  glue.setLook(look);
  ui.lines = !!u.lines;
  panel.setLines(ui.lines);
  glue.setLines(ui.lines);
  surfaceLoops();
  if (lookFrame) { cancelAnimationFrame(lookFrame); lookFrame = 0; }
  sigIn.value = PRESETS.includes(got.state.k) ? '' : got.state.k;
  lastHash = null;
  // the solid's pose and the pattern's view the address names, for the state it names (not for one the region corrected)
  const opened = opening(got.state, { link: true }), same = opened === got.state;
  surface.pose = same && u.q ? { R: quatToR(u.q), radius: u.cr } : null;
  apply(opened, { cold: true });
  surface.pose = null;
  if (same && u.pv) { try { if (glue.setViewCode(u.pv)) writeHash(); } catch (err) { /* the first view stays */ } }
  if (tab !== 'play') showTab('play');
}
window.addEventListener('hashchange', () => {
  if (window.location.hash === lastHash || (lastHash === '#' && window.location.hash === '')) return;
  openAddress(window.location.hash);
});

// ---- start -----------------------------------------------------------------------------------------------------------
{
  // the view an address asks for is known before the pane is made
  const first = fromHash(window.location.hash);
  if (first && first.ui && Number.isFinite(first.ui.az) && Number.isFinite(first.ui.el)) { ui.az = first.ui.az; ui.el = first.ui.el; }
}
mountSurface({ canvas: $('view'), labels: $('labels'), reset: $('reset-view'), hint: $('view-hint') });
openAddress(window.location.hash, { initial: true });

// ---- for checks (the gate's tools) and for the console -----------------------------------------------------------------
/** The canvases of a pane drawn onto one canvas in this task (a WebGL canvas is read before it is composited), 1 px a css px. */
function panePixels(wrapId, redraw) {
  redraw();
  const wrap = $(wrapId), W = wrap.clientWidth, H = wrap.clientHeight, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  for (const cv of wrap.querySelectorAll('canvas')) {
    if (cv.style.display === 'none' || cv.hidden || !cv.clientWidth) continue;
    ctx.drawImage(cv, cv.offsetLeft, cv.offsetTop, cv.clientWidth, cv.clientHeight);
  }
  return ctx.getImageData(0, 0, W, H);
}
const patternPixels = () => panePixels('pat-wrap', () => glue.redraw());
const surfacePixels = () => panePixels('surf-wrap', () => { if (surface.on) surface.pane.render(); });
/** The stand-ins of the build round (src/stubs/) were deleted at integration: the page runs on its real parts only. */
const stubs = [];
window.__pqrs = {
  state: () => ({ ...state, key: keyOf(state), kind: kindOf(state), hash: hashNow(), ui: { ...ui }, tab, look: { ...look }, allowed: allowed(state), stop: lastStop }),
  cards: () => cardsShown(state).map((c) => ({ key: c.key, active: c.active, L: c.L, tw: c.tw, length: c.length, pairs: c.pairs, lRange: c.lRange, track: c.track, off: c.off })),
  shown: () => cards.read(),
  tracks: () => tracksOf(state),
  ranges: () => rangesOf(state),
  open: (text) => openSignature(String(text)),
  activate: (key) => { const done = activateCard(key); flush(); return done; },
  set: (numbers = {}, { key = null, dragging = false } = {}) => { inputCard(key || keyOf(state), numbers, { dragging }); flush(); return window.__pqrs.state(); },
  look: (next) => { if (next !== undefined) setLook({ ...look, ...next }, { now: true }); return { ...look }; },
  lines: (on) => { if (on !== undefined) setLines(!!on); return ui.lines; },
  tab: (t) => { showTab(t); return tab; },
  play: (key) => { if (key === null) stopPlay(); else if (key !== undefined) togglePlay(key); return play ? play.key : null; },
  turn: (step) => { apply(turn(state, Number(step) || 0), { now: true, moved: keyOf(state) }); return window.__pqrs.state(); },
  flush,
  perf: () => ({ last: perf.last && { ...perf.last }, drag: { ...perf.drag }, look: perf.look && { ...perf.look }, surface: { ...surface.ms } }),
  perfReset,
  pattern: glue.pattern,
  glue,
  camera: () => glue.camera,
  probe: () => (typeof glue.probe === 'function' ? glue.probe() : null),
  fd: () => { const fd = fieldData(state, look); return { kind: fd.kind, key: fd.key, stats: fd.stats && { ...fd.stats } }; },
  patternPixels,
  surfacePixels,
  surface: () => ({ on: surface.on, started: surface.started, error: surface.error, fails: surface.fails, info: surface.info, view: surface.on && surface.pane.getView ? surface.pane.getView() : null, shown: surface.sm && surface.sm.shown }),
  pane: () => surface.pane,
  model: () => surface.sm,
  fullscreen: () => ({ on: isPatternFs(), native: nativeFsEl() === fsPane, fallback: fallbackFs }),
  toggleFullscreen: () => togglePatternFs(),
  panel,
  notes: () => notes.slice(),
  stubs,
};
