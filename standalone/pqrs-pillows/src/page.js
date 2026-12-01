// page.js — PQRS pillows: the controller. ONE state (state.js: the engine's state of four cone points), ONE ui
// ({ j: the journey 0..2, az, el: the turntable }), and ONE door for every change:
//
//   apply(next, { flip, cold, dragging })
//       pattern   pattern-glue.js   (a flip: still(invQ) first, so no pixel of the print moves)
//       cards     cards.js          (the three partitions, all refreshed: they stay true at every moment)
//       surface   showSurface()     (surface-model.js + surface-pane.js + print3d.js, behind ONE switch: SURFACE)
//       table     the two pillows in numbers
//       address   toHash -> history.replaceState + shareHash (the spacesheep viewer)
//
// A slider's input is drawn once a frame (several inputs in one frame are one draw); a flip, a preset, a typed
// signature and a link are drawn at once, in the task that asked.

import {
  PRESETS, DEFAULT_UI, CARD_KEYS, stateFor, kindOf, keyOf, featureLabel, cardsOf, activate, withNumbers, turnTwist, toHash, fromHash, pillowsOf,
  pillowsByPartition, lengthText, twistText,
} from './state.js';
import { createPatternGlue } from './pattern-glue.js';
import { createCards } from './cards.js';
import { advance as playAdvance, startAt as playStartAt } from './play.js';
import { createTimeline } from '../../classification-of-surfaces/src/vendor/the-folding/timeline.js';
import { shareHash } from '../../classification-of-surfaces/src/sharehash.js';
// ---- the Surface pane's three modules (SPEC 3.3, 3.4) ----
import { createSurfaceModel } from './surface-model.js';
import { createSurfacePane } from './surface-pane.js';
import { symbolHtml } from './symbols.js';
import { fixedChain, liftChain } from './fixed.js';
import { createPrint3d } from './print3d.js';

/** THE SWITCH: false shows the quiet "surface loading" line instead of the 3D pane; everything else works. */
const SURFACE = true;

const $ = (id) => document.getElementById(id);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const now = () => (window.performance ? window.performance.now() : Date.now());

// ---- the one state, the one ui -------------------------------------------------------------------------------------
let state = null;
// (chain, link, smooth: what the boxes show. They are false until the first address is opened, which ticks them as
// it says: a plain link ticks the Voronoi chainmail and "smooth", DEFAULT_UI's since 1 Dec 2026.)
const ui = { j: DEFAULT_UI.j, jp: 0, az: DEFAULT_UI.az, el: DEFAULT_UI.el, chain: false, link: false, smooth: false, fix: null };      // jp: the partition the journey parts along (0..2); chain: the "Voronoi chainmail" box
let tab = 'play';

const glue = createPatternGlue($('pattern'), { tip: $('tip') });
const cards = createCards($('cards'), {
  onActivate: (key) => activateCard(key),
  onInput: (key, numbers, meta) => inputCard(key, numbers, meta),
  onPlay: (key) => togglePlay(key),
  onGrab: () => stopPlay(),
  format: { length: lengthText, twist: twistText },
  symbolOf: (f, name) => symbolHtml(f, name),
});
// ---- the symbols (his ask, Sun 29 Nov 2026, about 15:00: "Use the symbols as much as possible instead of P3, Q3, R3,
// S3, I want to have a legend, and then in many other places, just use the symbols"). The legend under the Pattern
// pane says which symbol is which cone point; everywhere else on this tab a cone point is drawn as its symbol
// (symbols.js symbolHtml: the name stays in it as hidden text). The template's own ones are dressed here, once.
// (the legend's own carry no name: the name stands beside them, in words)
for (const el of document.querySelectorAll('i.pq-sym[data-cone]')) { const f = Number(el.dataset.cone); el.outerHTML = symbolHtml(f, el.dataset.name === undefined ? 'PQRS'[f] : el.dataset.name); }
/** A cone point as the page draws it: its symbol. */
const sym = (f) => symbolHtml(f, state ? featureLabel(state, f) : 'PQRS'[f]);

// ---- the Surface pane: mountSurface(host) once, showSurface(state, { flip, dragging }) on every change ---------------
// The surface is the solid of solid.js: exact, and the same whichever card is active. So an activation (a flip) does
// NOT come here at all: the picture stays as it is, pixel for pixel (his ask, Fri 27 Nov 2026, 22:55). Everything
// drawn is made for surface.sm.state, the state the picture was last made for; its pair frame is the print's chart.
const surface = {
  on: false, sm: null, pane: null, print: null,
  started: false, version: null, exact: null, info: null, fails: 0, error: null,
  lastBake: -1e9, bakeMs: 0, bakeTimer: 0, baked: '', bakedFor: null, charted: false, userView: false,
  ms: { model: 0, bake: 0, baked: false, chart: 0, pane: 0 },      // the last frame's script time, part by part (for the checks)
};

function surfaceNote(text) {
  const el = $('surf-wait');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
}
function surfaceFailed(err) {
  surface.error = String(err && err.message ? err.message : err);
  surface.fails += 1;
  surface.started = false;                       // the next change starts cold
  if (surface.fails === 1 && typeof console !== 'undefined') console.warn('PQRS pillows: the surface could not be drawn:', err);
  if (surface.fails >= 6) surface.on = false;      // give up quietly; the page works without it
  surfaceNote(surface.on ? 'surface not drawn for these numbers' : 'surface not available');
}

function mountSurface(host) {
  if (!SURFACE || typeof createSurfaceModel !== 'function' || typeof createSurfacePane !== 'function') return false;
  try {
    surface.sm = createSurfaceModel({ levels: 5 });
    surface.pane = createSurfacePane(host.canvas, { labelLayer: host.labels, view: { az: ui.az, el: ui.el, zoom: 1 }, symbol: (f, name) => symbolHtml(f, name) });
    if (surface.pane && surface.pane.ok === false) throw new Error('no WebGL2 for the surface');
    try { surface.print = typeof createPrint3d === 'function' ? createPrint3d() : null; } catch (err) { surface.print = null; }
    if (typeof surface.pane.onView === 'function') {
      surface.pane.onView(() => {
        const v = surface.pane.getView ? surface.pane.getView() : null;
        if (!v || !Number.isFinite(v.az) || !Number.isFinite(v.el)) return;
        if (Math.abs(v.az - ui.az) < 0.05 && Math.abs(v.el - ui.el) < 0.05) return;
        ui.az = v.az; ui.el = v.el; surface.userView = true;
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
    if (typeof console !== 'undefined') console.warn('PQRS pillows: the surface pane could not start:', err);
    surfaceNote('surface not available');
  }
  return surface.on;
}

/**
 * The print on the surface: the pattern's own commas, baked for the state the picture is made for (print3d.js).
 * Returns true when the texture now shown is that state's. A failure leaves the surface in its plain tone for good.
 */
function bakePrint(size) {
  const S = surface, st = S.sm.state;
  if (!S.on || !S.print || typeof S.print.bake !== 'function' || !st) return false;
  try {
    const t0 = now(), pr = S.print.bake(st, { size });
    S.bakeMs = now() - t0; S.lastBake = now();
    S.pane.setPrint(pr || null);
    S.baked = pr ? `${toHash(st, {})}@${size}` : '';
    S.bakedFor = pr ? st : null;                  // print3d's chartOf folds with THIS state's motions from here on
    return !!pr;
  } catch (err) {
    S.print = null;                               // the plain tone from here on
    try { S.pane.setPrint(null); } catch (e) { /* nothing to undo */ }
    if (typeof console !== 'undefined') console.warn('PQRS pillows: the print could not be baked; the surface keeps its plain tone:', err);
    return false;
  }
}

/**
 * One frame of the surface: the model's frame at the journey's place, handed to the pane.
 *   bake   'auto': the picture's state changed (a full print at once; while a slider is dragged a small one, every
 *          frame where a bake is quick, else at most every 90 ms, and the full one 200 ms after the last change);
 *          'full': that late full print; null: the state is the one drawn last (the journey moved).
 * The chart points go with the bake: print3d folds with the motions of the state baked last, so they are taken anew
 * only when a bake was made, or when the mesh itself is another.
 */
function drawSurfaceFrame({ dragging = false, bake = null } = {}) {
  // With the "Voronoi chainmail" box ticked the solid carries no print: plain paper, and the chainmail's four rings
  // in place of the partitions' lines (surface-model's frame(…, { chain })). Nothing is baked then.
  const S = surface, st = S.sm.state, tA = now(), chain = ui.chain, fr = S.sm.frame(clamp(ui.j, 0, 2), ui.jp, { chain, link: ui.link, smooth: ui.smooth, fixed: fixedNow() });
  let baked = false;
  if (S.print && bake && !chain) {
    // a bake is a few ms here: under a drag every frame gets a small one; where a bake is slow they are spaced out
    const slow = S.bakeMs > 90, quick = S.bakeMs < 12;
    if (bake === 'full') baked = bakePrint(1024);
    else if (!dragging && !slow) baked = bakePrint(1024);
    else if (quick || now() - S.lastBake >= (slow ? 240 : 90)) baked = bakePrint(512);
    clearTimeout(S.bakeTimer);
    if (bake === 'auto' && (dragging || slow)) {
      S.bakeTimer = setTimeout(() => {
        const at = S.sm.state;
        if (!S.on || !S.started || !S.print || !at || S.baked === `${toHash(at, {})}@1024`) return;
        try { drawSurfaceFrame({ bake: 'full' }); } catch (err) { surfaceFailed(err); }
      }, 200);
    }
  }
  // A new mesh needs a new chart, and a chart is only right beside the texture of ITS state: where this frame's bake
  // was skipped (a slow bake under a drag) and the corners changed, bake after all.
  const needChart = fr.version !== S.version || fr.cornersVersion !== S.cornersVersion || !S.charted;
  if (S.print && !chain && !baked && needChart && S.bakedFor !== st) baked = bakePrint(dragging ? 512 : 1024);
  // uv: undefined keeps the chart shown (the pane's rule), null is no print, an array is this state's chart
  const tB = now();
  let uv;
  if (!S.print || chain) { uv = null; S.charted = false; }
  else if (fr.corners && typeof S.print.chartOf === 'function' && (baked || needChart)) {
    try {
      uv = S.print.chartOf(fr.corners);
      S.charted = true;
    } catch (err) { uv = null; }
  }
  const tC = now();
  const o = { render: false };
  if (uv !== undefined) o.uv = uv;
  S.pane.showFrame(fr, o);
  S.version = fr.version; S.cornersVersion = fr.cornersVersion;
  S.exact = fr.exact;
  // (studs: the cone points drawn as studs lying on the sphere; letters: those that still have a label of their own;
  // rings: where the chainmail's rings are in the picture, in short, for the checks: a chain that is held does not move)
  const ringsAt = fr.curves.filter((c) => c.id === 'ring' && !c.piece).map((c) => `${c.feature}:${c.points.length}:${[0, 1, 2, 30, 31, 32].map((i) => (c.points[i] / (fr.frame && fr.frame.radius ? fr.frame.radius : 1)).toFixed(4)).join(',')}`).join('|');
  S.info = { kind: fr.kind, flat: fr.flat, thick: fr.thick, swaps: fr.swaps, edges: fr.edges, journey: fr.journey || null, smooth: !!fr.smooth, fixed: !!fr.fixed, rings: ringsAt, studs: fr.curves.filter((c) => c.id === 'stud').length, letters: fr.marks.filter((m) => m.label != null && m.label !== '').length };
  S.pane.render();
  S.ms.bake = baked ? tB - tA : 0; S.ms.baked = baked; S.ms.chart = tC - tB; S.ms.pane = now() - tC;
  return fr;
}

/**
 * The surface for a state. flip: an activation, which moves nothing: the picture is left as it is (and the model
 * keeps the state it was made for). dragging: a slider is moving (a small print); cold: a new signature or a link;
 * journey: only the journey moved.
 */
function showSurface(st, { flip = null, dragging = false, cold = false, journey = false, moved = null, steady = false } = {}) {
  const S = surface;
  if (!S.on) return;
  if (flip && S.started && !cold) { S.ms.model = 0; S.ms.bake = 0; S.ms.baked = false; S.ms.chart = 0; S.ms.pane = 0; return; }
  try {
    const tM = now();
    if (!journey || !S.started) {
      if (cold || !S.started) { S.sm.set(st); S.started = true; } else {
        // The card whose slider moved is the cut now: its first pair (the engine's picked pair, state.perm[0], [1]) is
        // the one the Pattern pane keeps in place while the numbers move. The solid holds the SAME pair still, so in
        // both panes a Twist shows as the other pair moving against it.
        // (steady: a Twist is playing; the model then poses the solid by its state alone, so that a turn ends where it began)
        S.sm.update(st, { hold: moved && moved === keyOf(st) ? [st.perm[0], st.perm[1]] : null, steady });
      }
    }
    S.ms.model = now() - tM;
    drawSurfaceFrame({ dragging, bake: journey && S.started ? null : 'auto' });
    S.fails = 0;
    surfaceNote('');
  } catch (err) {
    surfaceFailed(err);
  }
}

// ---- the table of the two pillows (SPEC 1.5) -------------------------------------------------------------------------
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
/** The cone angle 2 pi / n as text, reduced: π, 2π/3, π/2, 2π/5, π/3 … */
const cornerText = (n) => (n === 2 ? 'π' : n % 2 === 0 ? `π/${n / 2}` : `2π/${n}`);
/** The area 2 pi (1 - 1/p - 1/q) as a multiple of pi. */
function areaText(row) {
  if (row.kind === 'E') return row.area.toFixed(3);
  const [p, q] = row.orders, n = 2 * (p * q - p - q), d = p * q, g = gcd(n, d) || 1, a = n / g, b = d / g;
  if (a === 0) return '0';
  return `${a === 1 ? '' : a}π${b === 1 ? '' : `/${b}`}`;
}
/** A partition as the page writes it: the pair with P first, "P3 Q3 | R3 S3". */
function partitionName(card) {
  const name = (pr) => pr.slice().sort((x, y) => x - y).map((f) => featureLabel(state, f)).join(' ');
  const lead = card.pairs[0].includes(0) ? 0 : 1;
  return [name(card.pairs[lead]), name(card.pairs[1 - lead])];
}
/**
 * The table: for each of the three partitions, in the cards' fixed order, its two pillows (the pillow with P first).
 * It does not depend on which card is active, like everything else on the page.
 */
let tableHtml = null;
function fillTable() {
  const groups = pillowsByPartition(state), body = $('pillows-body');
  // a pillow's two cone points are written in the order P, Q, R, S
  const inOrder = (r) => (r.features[0] <= r.features[1] ? [0, 1] : [1, 0]);
  const nameOf = (r) => inOrder(r).map((i) => sym(r.features[i])).join(' ');
  const html = groups.map((g, gi) => g.rows.map((r, i) => {
    const o = inOrder(r);
    const cells = [
      `<span class="pq-tline" data-part="${gi + 1}"></span>${nameOf(r)}`,
      o.map((k) => cornerText(r.orders[k])).join(', '),
      i === 0 ? r.loop.toFixed(3) : '',
      r.seal.toFixed(3),
      o.map((k) => r.heights[k].toFixed(3)).join(', '),
      areaText(r),
    ];
    return `<tr data-part="${gi + 1}" data-pair="${i}"${i === 0 ? ' class="pq-tfirst"' : ''}>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  }).join('')).join('');
  // (compared with what was written last, not with the table: a browser writes a picture's markup back its own way)
  if (tableHtml !== html) { body.innerHTML = html; tableHtml = html; }
  const cards = cardsOf(state);
  cards.forEach((c, i) => {
    const el = $(`key-part-${i + 1}`), [x, y] = partitionName(c), text = `${x} | ${y}`;
    if (el && (el.textContent !== text || !el.firstElementChild)) {
      const lead = c.pairs[0].includes(0) ? 0 : 1, draw = (pr) => pr.slice().sort((p, q) => p - q).map(sym).join(' ');
      el.innerHTML = `${draw(c.pairs[lead])} | ${draw(c.pairs[1 - lead])}`;
    }
  });
  for (let f = 0; f < 4; f++) {
    const el = $(`key-cone-${f}`), text = featureLabel(state, f);
    if (el && el.textContent !== text) el.textContent = text;
  }
  fillChainKey();
  fillNote();
}
/** The one line under the table: what the solid is, and what it is doing now (flat; a loop that left its edges). */
function fillNote() {
  const kind = kindOf(state), parts = [], info = surface.on ? surface.info : null;
  if (info && info.smooth) parts.push('Smooth: the orbifold laid on a round sphere. The loop moved last is a parallel of it, each of its two pillows a cap with its seal over the pole, and a Twist turns one cap against the other. The great circle through the four cone points at Twist 0 is to scale; the rest is not.');
  if (info && info.smooth && info.fixed) parts.push('Fixed: the chainmail is left on the sphere where it was, and the Twist moves the cone points under it. The Pattern pane shows what those fixed curves are in the pattern now: a ring is a ring round its cone point only while the cone point is inside it.');
  else parts.push(kind === 'E'
    ? 'The solid is exact: the tetrahedron whose surface is this flat orbifold. Its six edges are the six seals.'
    : 'The solid is exact: the convex solid of hyperbolic space whose surface is this orbifold, shown in the Poincaré ball. Its six edges are the six seals.');
  if (info && !info.smooth && info.flat) parts.push('Here it is flat: a doubled quadrilateral.');
  if (info && !info.smooth && info.swaps > 0) parts.push('A loop here is longer than its twin: its seals no longer run along edges, they cross the faces.');
  const jn = info && ui.j > 0.004 ? info.journey : null;
  if (jn && jn.degenerate.some(Boolean)) parts.push('A pair of 2s has no pillow of its own: its pillow is its seal, lying on the loop.');
  if (jn && jn.opened > 0) parts.push(kind === 'E'
    ? 'The open pillows are exact too: each lies on a tube.'
    : jn.crownsExact ? 'The open crowns are exact too, in ordinary space: each lies on the surface of revolution r = (L / 2π) cosh s.' : 'The open crowns: a peak stands past the rim of the surface of revolution r = (L / 2π) cosh s; a level flange stands in for it there (parallels come out short).');
  const text = parts.join(' '), el = $('pillows-note');
  if (el.textContent !== text) el.textContent = text;
}

// ---- the address ---------------------------------------------------------------------------------------------------
let hashTimer = 0, lastHash = null;
// IN A VIEWER'S FRAME THE PAGE DOES NOT SPEAK FIRST. The viewer hands its #fragment down a moment after the page has
// loaded (1 to 2.5 s on spacesheep), and takes "#" from the page as "clear the fragment". A page that opens with no
// fragment, draws the opening state and says "#" at once can be heard before the viewer has handed anything down:
// the viewer's fragment is cleared, and a link to a state opens on 3333 (2 of 27 openings of the live page, and 2
// of 14, on 1 Dec 2026: the viewer's address bar had lost its fragment each time). So "#" is not said until the
// viewer has spoken (a hashchange) or the page has had something else to say (the reader changed something): there
// is nothing to clear before that.
let quietStart = typeof window !== 'undefined' && window.parent !== window && !window.location.hash;
const hashNow = () => toHash(state, surface.userView ? ui : { j: ui.j, jp: ui.jp, chain: ui.chain, link: ui.link, smooth: ui.smooth, fix: ui.fix });
function writeHash() {
  clearTimeout(hashTimer);
  hashTimer = 0;
  if (!state) return;
  const h = hashNow();
  if (h === lastHash) return;
  lastHash = h;
  try { if (window.location.hash !== h && !(h === '#' && window.location.hash === '')) window.history.replaceState(null, '', h); } catch (err) { /* a sandboxed frame may refuse */ }
  if (quietStart && h === '#') return;
  quietStart = false;
  shareHash(h);
}
function scheduleHash() {
  clearTimeout(hashTimer);
  hashTimer = setTimeout(writeHash, 80);
}

// ---- the one door ----------------------------------------------------------------------------------------------------
let pending = null, frame = 0;
/** Script time of the last draw, part by part (ms), and the sums over the slider frames since perfReset(): for the checks. */
const perf = { last: null, drag: null };
function perfReset() { perf.drag = { n: 0, pattern: 0, cards: 0, surface: 0, model: 0, bake: 0, bakes: 0, chart: 0, pane: 0, rest: 0, total: 0, worst: 0 }; }
perfReset();
function draw(next, { flip = null, cold = false, dragging = false, moved = null, play: playing = false } = {}) {
  const t0 = now();
  // a chain that is held still on the sphere belongs to one cut of one orbifold: it is let go when another card's
  // slider MOVES (not when it is pressed: a press changes nothing), and with another orbifold or address
  if (ui.fix && !flip && (cold || next.k !== ui.fix.k || keyOf(next) !== ui.fix.cut)) releaseFix();
  state = next;
  // a flip moves nothing: the Pattern pane is left exactly as it is (the motion is remembered for the next slider
  // move); so is the Surface pane (showSurface). Only what a slider changes is redrawn.
  if (flip && !cold) glue.still(flip.invQ, null, { now: state });
  else glue.show(state, { keepView: !cold });
  const t1 = now();
  cards.update(cardsOf(state), state);
  const t2 = now();
  showSurface(state, { flip, cold, dragging, moved, steady: !!playing });
  const t3 = now();
  fillTable();
  syncShell();
  if (dragging) scheduleHash(); else writeHash();
  const t4 = now(), m = surface.ms;
  perf.last = { kind: flip ? 'flip' : cold ? 'cold' : dragging ? 'drag' : 'step', pattern: t1 - t0, cards: t2 - t1, surface: t3 - t2, model: m.model, bake: m.bake, chart: m.chart, pane: m.pane, rest: t4 - t3, total: t4 - t0 };
  if (!flip && !cold) {
    const d = perf.drag;
    d.n += 1; d.pattern += t1 - t0; d.cards += t2 - t1; d.surface += t3 - t2; d.model += m.model; d.bake += m.bake; d.bakes += m.baked ? 1 : 0; d.chart += m.chart; d.pane += m.pane; d.rest += t4 - t3; d.total += t4 - t0;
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
 * orbifold, a link), opts.dragging (a slider under the finger). Nothing is done when nothing changed.
 */
function apply(next, opts = {}) {
  if (!next) return;
  // anything but the play's own step ends a Twist that is playing: a slider moved, another card, another orbifold
  if (play && !opts.play) haltPlay();
  if (next === state && !opts.flip && !opts.cold) {
    // nothing changed. The end of a drag still says so: the frame not yet drawn is drawn at rest, or the surface
    // (last drawn in a hurry) is let settle, and the address is written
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

// ---- play: a card's Twist round and round ---------------------------------------------------------------------------
// His ask (Sun 29 Nov 2026, from the Session tab): "the twist controls should have a button which plays the twist in
// a loop, like was done for the https://spacesheep.dev/@yaroslavvb/pqrs-weaves animation". As there: the Twist goes
// up by 0.16 turns a second (play.js has the pace) and, a Twist being read up to whole turns, comes in again at -1/2
// when it passes +1/2 (state.js turnTwist: at that moment nothing but the cut's own number changes); one Twist
// plays at a time; a press on the same button, a slider grabbed, another orbifold or another tab stops it. Every step
// is drawn as a slider's step is (the one door, dragging: true), so both panes, the cards and the table follow; the
// solid is posed by its state alone meanwhile (surface-model's `steady`), so that a turn ends where it began.
let play = null;                                   // { key, raf, last, clock } while a Twist plays
/** The play ends where it is; nothing is drawn. */
function haltPlay() {
  if (!play) return false;
  cancelAnimationFrame(play.raf);
  play = null;
  cards.setPlaying(null);
  return true;
}
/** The play ends, and the frame drawn last (in a hurry, as under a drag) settles; the address is written. */
function stopPlay() {
  if (!haltPlay()) return false;
  apply(state, { dragging: false });
  return true;
}
function playStep(ts) {
  if (!play) return;
  play.raf = requestAnimationFrame(playStep);
  const dt = play.last ? Math.min(0.05, Math.max(0, (ts - play.last) / 1000)) : 1 / 60;
  play.last = ts;
  if (document.hidden || tab !== 'play' || !state) return;
  if (keyOf(state) !== play.key) { stopPlay(); return; }
  const step = playAdvance(play.clock, dt);
  if (!(step > 0)) return;
  let next;
  try { next = turnTwist(state, step); } catch (err) { stopPlay(); return; }
  apply(next, { now: true, dragging: true, moved: play.key, play: true });
}
function startPlay(key) {
  stopPlay();
  if (!state || !CARD_KEYS.includes(key)) return false;
  if (key !== keyOf(state)) activateCard(key);      // that card's loop becomes the cut: a flip, nothing changes on the page
  flush();
  dropHint('view-hint');
  play = { key, raf: 0, last: 0, clock: playStartAt(state.tw) };
  cards.setPlaying(key);
  play.raf = requestAnimationFrame(playStep);
  return true;
}
function togglePlay(key) {
  if (play && play.key === key) return !stopPlay();
  return startPlay(key);
}

function activateCard(key) {
  const r = activate(state, key);
  if (!r.changed) return false;
  dropHint('view-hint');
  apply(r.state, { flip: { invQ: r.invQ, Q: r.Q, before: r.before } });
  return true;
}
function inputCard(key, numbers, meta = {}) {
  if (key !== keyOf(state)) activateCard(key);                      // a slider of another card: that card first
  const next = withNumbers(state, numbers, meta.range && Number.isFinite(numbers.L) ? { lRange: meta.range } : {});
  if (next !== state) dropHint('view-hint');
  apply(next, { dragging: !!meta.dragging, moved: key });
}

// ---- presets, the typed orders ---------------------------------------------------------------------------------------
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
  apply(st, { cold: true });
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
  for (const b of document.querySelectorAll('.chip[data-sig]')) b.setAttribute('aria-pressed', String(b.dataset.sig === k));
  if (!preset && document.activeElement !== sigIn && sigIn.value.replace(/[\s,;·]+/g, '') !== k) sigIn.value = k;
  sigIn.dataset.on = !preset && sigIn.value.replace(/[\s,;·]+/g, '') === k ? '1' : '0';
  $('pat-sub').textContent = kindOf(state) === 'E' ? 'Euclidean plane' : 'Poincaré disc';
  syncJourney();
}

// ---- the journey: surface -> open crowns, ONE move -------------------------------------------------------------------
// One press of Part runs the whole way (the pillows part while each opens along its seal); one press of Join runs back
// (his ask, Sat 28 Nov 2026, 22:05: "I should only want to click once to fully unzip"). The scrubber can be dragged to
// any place between. The loop is the one chosen HERE (three chips, ui.jp), never "the card touched last".
const jLeft = $('j-left'), jRight = $('j-right'), jStops = Array.from(document.querySelectorAll('.pq-jstops > span'));
const jChips = Array.from(document.querySelectorAll('.pq-jchip'));
function syncJourney() {
  const j = ui.j, e = 0.004;
  jLeft.disabled = j <= e;
  jRight.disabled = j >= 2 - e;
  jStops.forEach((s, i) => { s.dataset.at = Math.abs(j - 2 * i) <= e ? '1' : '0'; });
  jChips.forEach((b, i) => b.setAttribute('aria-checked', String(i === ui.jp)));
  if (state) {
    const flat = kindOf(state) === 'E';
    $('surf-sub').textContent = j <= e ? (ui.smooth ? (ui.fix && ui.chain ? 'smooth: the chainmail held still, the cone points turn' : 'smooth: a sphere, the loop moved last a parallel of it') : flat ? 'the exact solid' : 'the exact solid, in the Poincaré ball') : j < 2 - e ? 'two pillows, opening along their seals' : flat ? 'each pillow opened along its seal: a tube' : 'each pillow opened along its seal: a crown';
  }
}
function setJourney(j, { fromScrub = false } = {}) {
  const v = clamp(j, 0, 2);
  if (v === ui.j && fromScrub) return;
  ui.j = v;
  if (v > 0) dropHint('view-hint');
  if (!fromScrub) journey.set(v / 2);
  syncJourney();
  if (surface.on && state) { showSurface(state, { journey: true }); fillNote(); }
  scheduleHash();
}
const journey = createTimeline({ slider: $('j-range'), keyTarget: null, onChange: (t) => setJourney(2 * t, { fromScrub: true }) });
journey.setStops([{ t: 0, label: 'surface' }, { t: 1, label: 'open crowns' }]);
journey.setDuration(2);                            // the whole run, in one move
function journeyTo(target) {
  if (reducedMotion()) { setJourney(target); return; }
  journey.play(clamp(target, 0, 2) / 2);
}
jLeft.addEventListener('click', () => journeyTo(0));
jRight.addEventListener('click', () => journeyTo(2));
jChips.forEach((b, i) => b.addEventListener('click', () => {
  if (ui.jp === i) return;
  ui.jp = i;
  syncJourney();
  // on the closed surface the choice shows nothing yet; under way, the solid is parted along the new loop at once
  if (ui.j > 0 && surface.on && state) { showSurface(state, { journey: true }); fillNote(); }
  scheduleHash();
}));

// ---- the print: the commas, or the Voronoi chainmail ------------------------------------------------------------------
// His ask (Sun 29 Nov 2026, 09:52): 'add a checkbox called "Voronoi chainmail" which for the pattern, impplements
// Voronoi chainmail from https://spacesheep.dev/@yaroslavvb/pqrs-weaves'. Ticked, the Pattern pane shows that page's
// chainmail in place of the commas and the partitions' lines (pattern-glue.js setChain), and the solid carries the
// same four collars as rings round its cone points, on plain paper (drawSurfaceFrame). Unticked, everything is as it
// was. It is one more thing a flip does not touch.
const chainBox = $('chain'), linkBox = $('link');
/**
 * The line of the chainmail's key: what a collar is; interlinked, which collars are linked (those of each pillow of
 * the loop moved last), and which pillow has no room for it at this Length.
 */
function fillChainKey() {
  const el = $('chain-how');
  if (!el) return;
  let text = "collar: the rim of a cone point's Voronoi cell, pushed out to link", html = null;
  const info = ui.chain && ui.link && !ui.fix ? glue.chainInfo : null;
  if (ui.fix) text = `fixed: the chainmail as it was at Twist ${twistText(ui.fix.tw)}, held still on the sphere; the cone points go on under it`;
  if (info && info.linked) {
    // (written twice: in names, which is what the line says to a reader of its text, and in symbols, which is what is shown)
    const yes = info.linked.filter((p) => p.ok), no = info.linked.filter((p) => !p.ok);
    const line = (name) => { let out = yes.length ? `linked: ${yes.map(name).join(', ')} (the two pillows of the loop moved last; a Twist slides one over the other)` : 'linked: none'; if (no.length) out += `; ${no.map(name).join(', ')}: no room at this Length`; return out; };
    text = line((p) => `${featureLabel(state, p.x)} with ${featureLabel(state, p.y)}`);
    html = line((p) => `${sym(p.x)} with ${sym(p.y)}`);
  }
  if (el.textContent !== text || (html && !el.firstElementChild)) { if (html) el.innerHTML = html; else el.textContent = text; }
}
/** The box's state everywhere but the Surface's frame: ui, the box, the Pattern pane, the keys, the solid's paper. */
function applyChain(on, link = ui.link) {
  ui.chain = !!on;
  ui.link = !!link;
  if (chainBox) chainBox.checked = ui.chain;
  if (linkBox) linkBox.checked = ui.link;
  $('play').dataset.print = ui.chain ? (ui.link ? 'linked' : 'chain') : 'commas';
  glue.setChain(ui.chain, { link: ui.link });
  $('pat-key').hidden = ui.chain;
  $('chain-key').hidden = !ui.chain;
  if (surface.on && typeof surface.pane.setPaper === 'function') { try { surface.pane.setPaper(ui.chain ? 'chain' : null); } catch (err) { /* the paper stays */ } }
}
function setChain(on) {
  if (!!on === ui.chain) return;
  if (!on && ui.fix) releaseFix();                    // (no chainmail, nothing held)
  applyChain(on);
  if (surface.on && surface.started) {
    // back to the commas: the print's chart is taken anew (the bake itself is print3d's own, kept for this state)
    try { drawSurfaceFrame({ bake: ui.chain ? null : 'auto' }); } catch (err) { surfaceFailed(err); }
  }
  writeHash();
}
if (chainBox) chainBox.addEventListener('change', () => setChain(chainBox.checked));
/**
 * INTERLINKED (his question, Sun 29 Nov 2026: "Is it possible to make the chainmail interlinked and have the twists
 * proceed without breaking the chain?"). Not all of it: after a whole turn of a Twist every copy on one side of the
 * loop has slid by a whole period along it against the copies on the other side, so two collars on opposite sides
 * that were linked would have to stretch without end. What can stay linked for ever are the two collars of each
 * PILLOW of the loop that is twisted: chainmail.js links those (of the engine's cut: the loop whose slider moved
 * last), and the Twist slides the two pillows' collars over one another.
 */
function setLink(on) {
  if (!!on === ui.link) return;
  applyChain(ui.chain, !!on);
  if (ui.fix) applyFix();                             // (the chain that is held is that state's, linked or not: made again)
  if (surface.on && surface.started && ui.chain) { try { drawSurfaceFrame({ bake: null }); } catch (err) { surfaceFailed(err); } }
  fillChainKey();
  writeHash();
}
if (linkBox) linkBox.addEventListener('change', () => setLink(linkBox.checked));

// ---- smooth: the round sphere in place of the solid -------------------------------------------------------------------
// His ask (Sun 29 Nov 2026, about 13:00): 'add a checkbox called "smooth" to the surface pane vis which allows me to
// do a twist without experiencing any creases. I still want to see the corners as special feature points, and I want
// to see the chainmail drawn over there.' smooth.js lays the orbifold on a round sphere: the loop of the cut is its
// equator, each pillow a hemisphere, and a Twist turns one hemisphere against the other. The journey parts the solid:
// under way it is the solid's picture.
const smoothBox = $('smooth');
function applySmooth(on) {
  ui.smooth = !!on;
  if (smoothBox) smoothBox.checked = ui.smooth;
  $('play').dataset.surf = ui.smooth ? 'smooth' : 'solid';
}
function setSmooth(on) {
  if (!!on === ui.smooth) return;
  if (!on && ui.fix) releaseFix();                    // (it is held on the sphere)
  applySmooth(on);
  if (surface.on && surface.started) {
    surface.charted = false;                          // another mesh: its chart is taken anew
    try { drawSurfaceFrame({ bake: ui.chain ? null : 'auto' }); } catch (err) { surfaceFailed(err); }
  }
  syncJourney();
  fillNote();
  writeHash();
}
if (smoothBox) smoothBox.addEventListener('change', () => setSmooth(smoothBox.checked));

// ---- fix: the chainmail held still on the sphere ---------------------------------------------------------------------
// His ask (Sun 29 Nov 2026, about 16:15): 'Add a checkbox "fix" to the rightmost visualization which fixes the current
// state of chainmail on the sphere, that still allows the centers to rotate, and computues corresponding pattern
// accordingly'. Ticked, the chainmail is the one of the state shown at that moment, drawn on the sphere and left
// there (fixed.js fixedChain); the cut's Twist and Length go on moving the cone points under it, and the Pattern pane
// shows what those fixed curves are in the pattern now (liftChain: the page works from the sphere to the pattern
// there, the other way round from everywhere else). It needs the sphere and the chainmail, so it ticks both. It is
// let go by its own box, by "smooth" or the chainmail unticked, and when another card's slider moves, or another
// orbifold comes: the sphere is then laid by another loop, and the curves would mean nothing on it.
const fixBox = $('fix');
let fixCount = 0, fixedMade = null;
const liftMemo = {};
/** The chain that is held: fixed.js fixedChain of the state it was fixed at (made once for that state and "interlinked"). */
function fixedNow() {
  if (!ui.fix || !ui.smooth || !ui.chain) return null;
  const key = `${ui.fix.id}|${ui.link ? 1 : 0}`;
  if (!fixedMade || fixedMade.key !== key) {
    let chainNow = null;
    try { const st0 = ui.fix.state, card = cardsOf(st0).find((c) => c.active); chainNow = fixedChain(st0, card, { link: ui.link }); } catch (err) { chainNow = null; }
    fixedMade = { key, chain: chainNow };
  }
  return fixedMade.chain;
}
/** The box, the Pattern pane's hook, the page's flag: as ui.fix says. Nothing is drawn. */
function applyFix() {
  if (fixBox) fixBox.checked = !!ui.fix;
  $('play').dataset.fix = ui.fix ? 'on' : 'off';
  fixedMade = null;
  glue.setFixed(ui.fix ? (st) => {
    const held = fixedNow();
    if (!held) return null;
    try { return liftChain(held, st, cardsOf(st).find((c) => c.active), liftMemo); } catch (err) { return null; }
  } : null);
}
/** Let the chain go (nothing is drawn: who lets it go draws). */
function releaseFix() {
  if (!ui.fix) return;
  ui.fix = null;
  applyFix();
  syncJourney();
}
function setFix(on) {
  on = !!on;
  if (on === !!ui.fix) { if (fixBox) fixBox.checked = on; return; }
  if (on) {
    if (!state || !surface.on || !surface.started) { if (fixBox) fixBox.checked = false; return; }
    flush();
    if (!ui.smooth) setSmooth(true);
    if (!ui.chain) setChain(true);
    // the state the Surface shows: a card pressed and not yet moved has not changed it
    const st0 = surface.sm && surface.sm.state ? surface.sm.state : state;
    ui.fix = { state: st0, tw: st0.tw, L: st0.L, k: st0.k, cut: keyOf(st0), id: ++fixCount };
  } else ui.fix = null;
  applyFix();
  if (surface.on && surface.started) { try { drawSurfaceFrame({ bake: null }); } catch (err) { surfaceFailed(err); } }
  syncJourney();
  fillChainKey();
  fillNote();
  writeHash();
}
if (fixBox) fixBox.addEventListener('change', () => setFix(fixBox.checked));

// ---- the Pattern pane, full screen -----------------------------------------------------------------------------------
// His ask (Sun 29 Nov 2026, about 13:50): 'add a functional "full screen" icon to the poincare disk'. The button in the
// Pattern pane's corner: the pane takes the whole screen, by the browser's own full screen where that is allowed; where
// it is not (a sandboxed frame, an iPhone) the pane is laid over the whole page instead, so the button always does
// something. The same button, or Esc, brings the pane back. It is Two features, two handles' way (its page.js
// togglePatternFs), and the shared sheet dresses it (#pane2.pane-fs, #pane2:fullscreen).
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
// the two hints go at the first touch of their pane; the Surface's also once the reader works the cards or the
// journey (it lies over the foot of the pane, where a cone point may stand)
const hintGone = { 'pat-hint': false, 'view-hint': false };
function dropHint(id) { hintGone[id] = true; $(id).hidden = true; }
for (const [wrapId, hintId] of [['pat-wrap', 'pat-hint'], ['surf-wrap', 'view-hint']]) {
  const wrap = $(wrapId);
  wrap.addEventListener('pointerdown', () => dropHint(hintId), { once: true });
  wrap.addEventListener('keydown', () => dropHint(hintId), { once: true });
}
$('reset-view').addEventListener('click', () => {
  if (!surface.on) return;
  try { surface.pane.setView({ az: DEFAULT_UI.az, el: DEFAULT_UI.el, zoom: 1 }); surface.pane.render(); } catch (err) { /* the view stays */ }
  // The solid is turned as little as can be while the sliders move, so after a while it may stand any way up. The
  // reset lays it level again (the first pair below, its seal across), turning it there over half a second: the one
  // place where the solid turns by itself. relevel() hands the rotation that carries the new pose onto the old one;
  // the pane shows the solid turned by it and eases the turn to none.
  try {
    const turn = surface.started && typeof surface.sm.relevel === 'function' ? surface.sm.relevel() : null;
    if (turn) {
      drawSurfaceFrame({});
      if (typeof surface.pane.turn === 'function') surface.pane.turn(turn, reducedMotion() ? 0 : 0.5);
    }
  } catch (err) { surfaceFailed(err); }
  ui.az = DEFAULT_UI.az; ui.el = DEFAULT_UI.el; surface.userView = false;
  scheduleHash();
});
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(() => { if (surface.on && tab === 'play') { try { surface.pane.resize(); surface.pane.render(); } catch (err) { /* next change */ } } }).observe($('surf-wrap'));
}

// ---- links -----------------------------------------------------------------------------------------------------------
function openAddress(raw, { initial = false } = {}) {
  const text = String(raw || '');
  // (the Tutorial's own address: behind it the Play tab stands as a plain link opens it, the two boxes ticked)
  if (/^#?tutorial$/.test(text)) { if (!state) openAddress('#', { initial }); showTab('tutorial'); return; }
  const got = fromHash(text) || fromHash('#');
  const u = got.ui || DEFAULT_UI;
  ui.j = Number.isFinite(u.j) ? u.j : 0;
  ui.jp = u.jp === 1 || u.jp === 2 ? u.jp : 0;
  const viewed = Number.isFinite(u.az) && Number.isFinite(u.el) && (u.az !== DEFAULT_UI.az || u.el !== DEFAULT_UI.el);
  ui.az = Number.isFinite(u.az) ? u.az : DEFAULT_UI.az;
  ui.el = Number.isFinite(u.el) ? u.el : DEFAULT_UI.el;
  surface.userView = viewed;
  if (surface.on && (viewed || !initial)) { try { surface.pane.setView({ az: ui.az, el: ui.el }); } catch (err) { /* the view stays */ } }
  journey.set(ui.j / 2);
  syncJourney();
  applyChain(!!u.chain, !!u.link);
  applySmooth(!!u.smooth);
  sigIn.value = PRESETS.includes(got.state.k) ? '' : got.state.k;
  lastHash = null;
  apply(got.state, { cold: true });
  // an address that holds a chain still: the chain of this cut at the Twist and Length it names
  if (u.fix && ui.smooth && ui.chain && state) {
    try {
      const st0 = withNumbers(state, { L: u.fix.L, tw: u.fix.tw });
      ui.fix = { state: st0, tw: st0.tw, L: st0.L, k: st0.k, cut: keyOf(st0), id: ++fixCount };
      applyFix();
      if (surface.on && surface.started) drawSurfaceFrame({ bake: null });
      fillChainKey(); fillNote(); writeHash();
    } catch (err) { ui.fix = null; applyFix(); }
  }
  if (tab !== 'play') showTab('play');
}
window.addEventListener('hashchange', () => {
  quietStart = false;                                          // (the viewer has spoken)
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

// ---- for checks (tools/check.mjs) and for the console ----------------------------------------------------------------
/** The Pattern pane as pixels (its WebGL canvas and its overlay drawn onto one canvas, in this task), 1 px a css px. */
function patternPixels() {
  glue.redraw();
  const over = $('pattern'), prev = over.previousElementSibling, glc = prev && prev.classList && prev.classList.contains('pat-gl') ? prev : null;
  const W = over.clientWidth, H = over.clientHeight, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  if (glc && glc.style.display !== 'none') ctx.drawImage(glc, glc.offsetLeft, glc.offsetTop, glc.clientWidth, glc.clientHeight);
  ctx.drawImage(over, 0, 0, W, H);
  // the chainmail lies over both (its own canvas), when its box is ticked
  if (glue.chainOn && glue.chainCanvas) ctx.drawImage(glue.chainCanvas, 0, 0, W, H);
  return ctx.getImageData(0, 0, W, H);
}
/** The print's two tones: 'p' paper #9ad5cc, 'i' comma #4fa397, 'o' anything else (a line, a mark, the rim, the page). */
function toneOf(r, g, b) {
  const near = (c) => Math.abs(r - c[0]) + Math.abs(g - c[1]) + Math.abs(b - c[2]) < 24;
  return near([154, 213, 204]) ? 'p' : near([79, 163, 151]) ? 'i' : 'o';
}
/** The tone at every node of an n x n grid over the middle of the Pattern pane: a string of n * n letters. */
function patternGrid(n = 48, reach = 0.6) {
  const img = patternPixels(), W = img.width, H = img.height, half = Math.min(W, H) / 2;
  let s = '';
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const x = Math.round(W / 2 + reach * half * ((2 * (b + 0.5)) / n - 1)), y = Math.round(H / 2 + reach * half * ((2 * (a + 0.5)) / n - 1)), i = 4 * (y * W + x);
    s += toneOf(img.data[i], img.data[i + 1], img.data[i + 2]);
  }
  return s;
}
window.__pqrs = {
  state: () => ({ ...state, key: keyOf(state), kind: kindOf(state), hash: hashNow(), ui: { ...ui }, tab }),
  cards: () => cardsOf(state).map((c) => ({ key: c.key, active: c.active, L: c.L, tw: c.tw, length: c.length, pairs: c.pairs })),
  shown: () => cards.read(),
  pillows: () => pillowsOf(state),
  open: (text) => openSignature(String(text)),
  activate: (key) => { const done = activateCard(key); flush(); return done; },
  set: (numbers = {}, { key = null, dragging = false } = {}) => { inputCard(key || keyOf(state), numbers, { dragging }); flush(); return window.__pqrs.state(); },
  journey: (j, part) => { if (part === 0 || part === 1 || part === 2) { ui.jp = part; syncJourney(); } setJourney(j); if (surface.on && state) showSurface(state, { journey: true }); return ui.j; },
  tab: (t) => { showTab(t); return tab; },
  chain: (on) => { if (on !== undefined) setChain(!!on); return ui.chain; },
  link: (on) => { if (on !== undefined) setLink(!!on); return ui.link; },
  smooth: (on) => { if (on !== undefined) setSmooth(!!on); return ui.smooth; },
  fix: (on) => { if (on !== undefined) setFix(!!on); return ui.fix ? { tw: ui.fix.tw, L: ui.fix.L, cut: ui.fix.cut } : null; },
  fullscreen: () => ({ on: isPatternFs(), native: nativeFsEl() === fsPane, fallback: fallbackFs }),
  play: (key) => { if (key === null) stopPlay(); else if (key !== undefined) togglePlay(key); return play ? play.key : null; },
  turn: (step) => { apply(turnTwist(state, Number(step) || 0), { now: true, moved: keyOf(state) }); return window.__pqrs.state(); },
  chainInfo: () => glue.chainInfo,
  held: () => glue.held,
  coneAt: (f, x, y) => glue.coneAt(f, x, y),
  chainProbe: () => glue.chainProbe(),
  flush,
  perf: () => ({ last: perf.last && { ...perf.last }, drag: { ...perf.drag } }),
  perfReset,
  pattern: glue.pattern,
  patternGrid,
  patternPixels,
  surface: () => ({ on: surface.on, started: surface.started, error: surface.error, fails: surface.fails, info: surface.info, exact: surface.exact, version: surface.version, bakeMs: surface.bakeMs, print: !!surface.print, view: surface.on && surface.pane.getView ? surface.pane.getView() : null, shown: surface.sm && surface.sm.shown }),
  pane: () => surface.pane,
  model: () => surface.sm,
};
