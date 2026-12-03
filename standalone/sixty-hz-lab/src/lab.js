// lab.js — 60 Hz motion lab: one pattern, one clock, several ways of drawing a frame, side by side.
//
// His ask (Wed 2 Dec 2026): "I'm considering standardizing on 60 Hz … research … techniques that can be used to
// improve visual appearance of a 60 Hz animation applied to quickly scrolling … prototype some solutions and let me
// compare them side by side, maybe for showing how two-features-two-handles#debug looks like when scrolling fast",
// and, the same hour: "when I rapidly spin things while my eyes stationary, I'm seeing several ghost images of the
// same edge". And, an hour on, with a link to the Weave on 2222 of the Fenchel–Nielsen page: "if I scroll fast, I
// just see unpleasant flickering, I'm guessing it's due to 60 hz stuff".
//
// Every pane shows the SAME motion at the SAME moments: there is one requestAnimationFrame loop and one count of
// display refreshes (ticks). A pane at "60 Hz" on a 120 Hz display is drawn on every second tick, and so on. What
// differs between panes is only how a frame is made (lab-gl.js renderPane).

import { createLabGL } from './lab-gl.js';
import { gen, genExp, genLog, genZero, genIsZero, travel } from './lie.js';
import { SCENES, sceneLabel, buildScene, glOptions, firstView, recentre, GH, psuI, psuMul } from './model.js';
import { eI, eMul, eExp, eLog, eIsId, eTravel } from './plane.js';
import { buildWeave } from './weave-scene.js';
import { so21ToPSU } from '../../two-features-two-handles/src/handles.js';
import { wheelPanTransform } from '../../two-features-two-handles/src/pattern-ext.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// ---- what a pane can be
export const TECHS = {
  sharp: { kind: 'sharp', label: 'Sharp frames (as the page draws now)', short: 'Sharp frames', cost: '1 picture a frame' },
  flow: { kind: 'flow', passes: 2, taps: 8, label: 'Shutter blur: one picture, smeared along the motion', short: 'Blur along the motion', cost: '1 picture + 2 light passes' },
  flow2: { kind: 'flow', passes: 2, taps: 8, sh: '2', label: 'The same smear, two frames long', short: 'Blur, 2 frames', cost: '1 picture + 2 light passes' },
  flowT: { kind: 'flow', passes: 2, taps: 8, sh: 'tent', label: 'The same smear, a tent over two frames', short: 'Blur, tent', cost: '1 picture + 3 light passes' },
  edge: { kind: 'edge', label: 'Shutter blur by rule: each band\'s edge as soft as its move (the Weave only)', short: 'Soft edges by rule', cost: '1 picture a frame' },
  acc8: { kind: 'acc', n: 8, label: 'Shutter blur: 8 pictures averaged', short: '8 pictures averaged', cost: '8 pictures a frame' },
  acc32: { kind: 'acc', n: 32, label: 'Shutter blur: 32 pictures averaged (the reference)', short: '32 pictures averaged', cost: '32 pictures a frame' },
  dither1: { kind: 'dither', n: 1, label: 'Shutter blur as grain: each pixel at its own moment', short: 'Grain, 1 picture', cost: '1 picture a frame' },
  dither4: { kind: 'dither', n: 4, label: 'Shutter blur as grain: 4 pictures', short: 'Grain, 4 pictures', cost: '4 pictures a frame' },
  trail: { kind: 'trail', alpha: 0.5, label: 'Trail: half of the last frame left under the new one', short: 'Trail', cost: '1 picture + 1 light pass' },
  warp: { kind: 'warp', label: 'Re-posed: shaded every other frame, carried along in between', short: 'Re-posed', cost: '1 picture every 2 frames' },
};
const RATES = ['full', 'base', 'half'];
const DEFAULT_PANES = [['base', 'sharp'], ['base', 'flow'], ['full', 'sharp'], ['base', 'acc32'], ['base', 'dither1'], ['base', 'trail']];
// the shutter: how long it is open, in frames, and whether it opens and shuts at once (box) or evenly (tent)
const SHUTTERS = { 0.3: { open: 0.3, shape: 'box' }, 0.5: { open: 0.5, shape: 'box' }, 1: { open: 1, shape: 'box' }, 2: { open: 2, shape: 'box' }, tent: { open: 2, shape: 'tent' } };
const WEAVE = 'weave', ALL_SCENES = [...SCENES, WEAVE];
const labelOf = (k) => (k === WEAVE ? 'Weave on 2222 (the plane)' : sceneLabel(k));
// settings worth a look, one tap each
const PRESETS = {
  spin: { scene: '3333', look: 'page', motion: 'spin', turns: 1.2, sh: '1', gate: 0, res: 'auto', count: 3, panes: [['base', 'sharp'], ['base', 'flow'], ['full', 'sharp']] },
  lines: { scene: '3333', look: 'lines', width: 1.6, motion: 'spin', turns: 1.2, sh: '1', gate: 0, res: 'auto', count: 3, panes: [['base', 'sharp'], ['base', 'flow'], ['full', 'sharp']] },
  weave: { scene: WEAVE, motion: 'slide', slide: 24.5, sh: '1', gate: 0, res: 'auto', count: 6, panes: [['base', 'sharp'], ['base', 'flow'], ['base', 'flow2'], ['full', 'sharp'], ['full', 'flow'], ['base', 'flowT']] },
  slow: { scene: '3333', look: 'page', motion: 'slide', slide: 1.2, sh: '1', gate: 0, res: 'auto', count: 3, panes: [['base', 'sharp'], ['base', 'flow'], ['full', 'sharp']] },
};

const state = {
  pieces: 1,           // "soft edges by rule" on the Weave: pieces of the shutter (the checks ask for 16)
  motion: 'spin',          // spin | slide | both | hand
  turns: 1.2,              // turns a second (counter-clockwise)
  slide: 6,                // units a second (the disc: hyperbolic units; the plane: half-widths of the pane, the same speed on the screen)
  sh: '1',                 // the shutter, a key of SHUTTERS: frames it is open (0.3, 0.5, 1, 2) or 'tent'
  gate: 0,                 // blur only where a frame moves the picture more than this many CSS px (0: everywhere)
  scene: '3333',
  look: 'page',            // page | lines
  width: 1.6,              // line width of the 'lines' look, CSS px
  res: 'auto',             // auto (the page's own reduction while moving) | full | half
  count: 3,
  panes: DEFAULT_PANES.map((p) => p.slice()),
  dot: false,              // a dot to rest the eye on
  running: true,
};

// ---- the clock: display refreshes counted from requestAnimationFrame's own timestamps
const pacer = { T: 1000 / 60, nominal: 1000 / 60, hz: 60, last: 0, ring: [], sinceEst: 0, late: 0, frames: 0, known: false, fixed: false };
const STANDARD = [24, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240, 360];
function pace(ts) {
  if (pacer.fixed) return 1;
  if (!pacer.last) { pacer.last = ts; return 1; }
  const dt = ts - pacer.last;
  pacer.last = ts;
  if (!(dt > 0)) return 1;
  if (dt > 250) { pacer.ring.length = 0; return 1; }           // the tab was away
  pacer.ring.push(dt);
  if (pacer.ring.length > 120) pacer.ring.shift();
  if (++pacer.sinceEst >= (pacer.known ? 30 : 8) && pacer.ring.length >= 8) {
    pacer.sinceEst = 0;
    const s = pacer.ring.slice().sort((a, b) => a - b), med = s[s.length >> 1];
    let hz = 1000 / med;
    const near = STANDARD.reduce((b, v) => (Math.abs(v - hz) < Math.abs(b - hz) ? v : b), 60);
    if (Math.abs(near - hz) / near < 0.03) hz = near;
    if (!pacer.known || Math.abs(hz - pacer.hz) / pacer.hz > 0.08) {
      const was = pacer.hz;
      pacer.hz = hz; pacer.nominal = 1000 / hz; pacer.known = pacer.ring.length >= 20;
      if (Math.abs(was - hz) / hz > 0.08) onRateKnown();
    }
    pacer.T = med;
  }
  const ticks = Math.max(1, Math.min(12, Math.round(dt / pacer.nominal)));
  if (ticks > 1 && pacer.known && state.running) pacer.late += ticks - 1;
  pacer.frames++;
  return ticks;
}
/** How many display refreshes one frame of a pane lasts. base: as near 60 Hz as the display divides. */
const baseDiv = () => Math.max(1, Math.round(pacer.hz / 60));
const divOf = (rate) => (rate === 'full' ? 1 : rate === 'half' ? 2 * baseDiv() : baseDiv());
const hzOf = (rate) => pacer.hz / divOf(rate);
const fmtHz = (hz) => (Math.abs(hz - Math.round(hz)) < 0.05 ? String(Math.round(hz)) : hz.toFixed(1));

// ---- the pattern and how it is looked at
let lab = null, model = null, vPsu = psuI();
// The picture's geometry. The disc: a view is a spinor of PSU(1,1) (lie.js). The plane: a turn and a shift (plane.js).
// Either way a steady motion is { k, br, bi }, and one step of it exp(t X).
const isIdDisc = (g) => Math.abs(Math.abs(g[0]) - 1) < 1e-13 && Math.hypot(g[1], g[2], g[3]) < 1e-13;
const DISC = { I: psuI, mul: psuMul, exp: genExp, log: genLog, isId: isIdDisc, travel, turn: (a) => [Math.cos(a / 2), Math.sin(a / 2), 0, 0, 0] };
const PLANE = { I: eI, mul: eMul, exp: eExp, log: eLog, isId: eIsId, travel: eTravel, turn: (a) => [Math.cos(a), Math.sin(a), 0, 0] };
let G = DISC, plane = null;
/** Units of the pane (its disc's radius) to one unit of the plane's print. */
const kappa = () => { const S = panes[0] && panes[0].gl.S ? panes[0].gl.S : 400; return plane.unit(S) / lab.radiusOf(S); };
/** The same picture, held near the middle: the disc's view by the page's own rule, the plane's by a shift of the print's lattice. */
function recentreView(g) {
  if (!plane) return recentre(model, g);
  const k = kappa(), [e1x, e1y, e2x, e2y] = plane.lattice, det = e1x * e2y - e1y * e2x;
  const px = -(g[0] * g[2] + g[1] * g[3]) / k, py = -(g[0] * g[3] - g[1] * g[2]) / k;      // the print's point at the pane's middle
  const a = Math.round((e2y * px - e2x * py) / det), b = Math.round((e1x * py - e1y * px) / det);
  if (!a && !b) return g;
  const lx = a * e1x + b * e2x, ly = a * e1y + b * e2y;
  return [g[0], g[1], g[2] + k * (g[0] * lx - g[1] * ly), g[3] + k * (g[1] * lx + g[0] * ly)];
}
let tick = 0, frameNo = 0;
let frozenGen = genZero();           // the motion of the last step, kept so that a paused frame can be redrawn another way
const panes = [];                    // { el, disc, rateSel, techSel, note, gl, rate, tech, div, lastTick, acc, force, visible, rect }

const autoGen = () => {
  const turn = state.motion === 'spin' || state.motion === 'both' ? state.turns * 2 * Math.PI : 0;
  const v = state.motion === 'slide' || state.motion === 'both' ? state.slide : 0;
  return gen(turn, v, 0);
};

// ---- by hand: a drag slides, a drag with Shift (or a second finger) turns, a wheel slides; a flick runs on
const hand = { steps: [], trail: [], coast: null, ptr: new Map(), last: null };
const SLIDE_FADE = 0.2, TURN_FADE = 0.5;                       // seconds: the page's own glide falls to a third in about a fifth of a second
function unproject(pane, x, y) {
  const S = pane.gl.S, R = lab.radiusOf(S);
  const u = (x - S / 2) / R, v = -(y - S / 2) / R, d2 = u * u + v * v;
  const m = Math.min(1, 0.93 / Math.sqrt(d2 || 1e-12)), a = u * m, b = v * m, q = a * a + b * b;
  return [(2 * a) / (1 - q), (2 * b) / (1 - q), (1 + q) / (1 - q)];
}
function handPush(step) {
  hand.steps.push(step);
  const now = performance.now();
  hand.trail.push({ t: now, step });
  while (hand.trail.length && now - hand.trail[0].t > 120) hand.trail.shift();
}
function handRelease() {
  const now = performance.now(), recent = hand.trail.filter((e) => now - e.t <= 90);
  hand.trail.length = 0;
  if (recent.length < 2 || now - recent[recent.length - 1].t > 70) return;
  let g = G.I();
  for (const e of recent) g = G.mul(e.step, g);
  const dur = Math.max(0.016, (recent[recent.length - 1].t - recent[0].t) / 1000 + 0.008);
  const X = G.log(g, dur);
  const R = panes[0] ? lab.radiusOf(panes[0].gl.S) : 200;
  const vMax = (2 * 2500) / R, tMax = 3 * 2 * Math.PI;         // the page lets a flick run at 2.5 px a millisecond at most
  const v = 2 * Math.hypot(X.br, X.bi), t = 2 * Math.abs(X.k);
  if (v > vMax) { X.br *= vMax / v; X.bi *= vMax / v; }
  if (t > tMax) X.k *= tMax / t;
  if (2 * Math.hypot(X.br, X.bi) * R * 0.5 < 120 && 2 * Math.abs(X.k) < 0.6) return;      // too slow to run on
  hand.coast = X;
}
function handStep(dtSec) {
  let g = G.I();
  if (hand.steps.length) {
    for (const s of hand.steps) g = G.mul(s, g);
    hand.steps.length = 0;
  } else if (hand.coast && !hand.ptr.size) {
    const X = hand.coast;
    g = G.exp(X, dtSec);
    const ks = Math.exp(-dtSec / SLIDE_FADE), kt = Math.exp(-dtSec / TURN_FADE);
    X.br *= ks; X.bi *= ks; X.k *= kt;
    if (2 * Math.hypot(X.br, X.bi) < 0.05 && 2 * Math.abs(X.k) < 0.05) hand.coast = null;
  }
  return g;
}
const isId = (g) => G.isId(g);

// ---- one step of the clock
function advance(n) {
  const dt = (n * pacer.nominal) / 1000;
  const step = state.motion === 'hand' ? handStep(dt) : G.exp(autoGen(), dt);
  const moved = !isId(step);
  if (moved) vPsu = recentreView(G.mul(step, vPsu));
  frozenGen = moved ? G.log(step, dt) : genZero();
  for (const p of panes) {
    if (moved) { p.acc = G.mul(step, p.acc); if (p.gl.since) p.gl.since = G.mul(step, p.gl.since); }
    p.accTicks += n;
  }
  tick += n;
  let any = false;
  for (const p of panes) {
    if (!p.visible) continue;
    if (tick - p.lastTick >= p.div || p.force) { drawPane(p, false); any = true; }
  }
  return any;
}
function drawPane(p, frozen) {
  const tech = TECHS[p.tech];
  const nominal = (p.div * pacer.nominal) / 1000;
  let X, frameT;
  if (frozen) { X = frozenGen; frameT = nominal; }
  else {
    const ticks = Math.max(1, p.accTicks);
    frameT = (ticks * pacer.nominal) / 1000;
    // a pane that was out of sight for a while starts afresh; else the blur is as long as the frame really was
    X = ticks > 4 * p.div || isId(p.acc) ? genZero() : G.log(p.acc, frameT);
  }
  frameNo++;
  const sh = SHUTTERS[tech.sh || state.sh] || SHUTTERS[1];
  lab.renderPane(p.gl, {
    vPsu, X, frameT, tech, shutter: sh.open, shape: sh.shape, moving: !genIsZero(X),
    seed: (frameNo * 5.588238) % 64, gate: state.gate, pieces: state.pieces,
  });
  p.acc = G.I(); p.accTicks = 0; p.lastTick = tick; p.force = false;
  p.drawn++;
}

// ---- layout: the cards are laid out by CSS; the one canvas lies under them and each disc's place is read off
const stage = $('#stage'), grid = $('#grid');
let dpr = 1, layoutDirty = true, compositeDirty = true;
const scaleFor = (S) => {
  if (state.res === 'full') return 1;
  if (state.res === 'half') return 0.5;
  if (plane) return 1;                                         // (the Fenchel–Nielsen page draws its 2D canvas at full size, moving or not)
  const px = S * dpr * S * dpr;                                // the page's own rule (pattern-gl.js render), for one disc
  return dpr > 1.25 || px > 1_200_000 ? Math.min(0.68, Math.max(0.40, Math.sqrt(750_000 / Math.max(1, px)))) : 1;
};
function layout() {
  layoutDirty = false;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const sr = stage.getBoundingClientRect();
  lab.resizeCanvas(Math.round(sr.width), Math.round(sr.height), dpr);
  for (const p of panes) {
    const r = p.disc.getBoundingClientRect();
    const S = Math.max(40, Math.floor(Math.min(r.width, r.height)));
    const scale = scaleFor(S);
    if (p.gl.resize(S, dpr, scale)) p.force = true;
    p.rect = { pane: p.gl, x: Math.round((r.left - sr.left) * dpr), y: Math.round((r.top - sr.top) * dpr), side: Math.round(S * dpr) };
    p.scale = scale;
    const vis = r.bottom > -40 && r.top < window.innerHeight + 40 && r.width > 0;
    if (vis && !p.visible) p.force = true;
    p.visible = vis;
  }
  compositeDirty = true;
  readout();           // how far a frame moves the picture depends on the panes' size
}
function columns() {
  const W = grid.clientWidth || 800, n = state.count;
  if (n === 1) return 1;
  const fit = Math.max(1, Math.floor((W + 12) / 252));
  if (n <= 2) return n;
  if (n === 3) return fit >= 3 ? 3 : 2;
  if (n === 4) return fit >= 4 ? 4 : 2;
  return fit >= 6 ? 6 : fit >= 3 ? 3 : 2;
}
function buildPanes() {
  for (const p of panes) { p.gl.dispose(); p.el.remove(); }
  panes.length = 0;
  for (let i = 0; i < state.count; i++) {
    const [rate, tech] = state.panes[i] || DEFAULT_PANES[i % DEFAULT_PANES.length];
    const el = document.createElement('section');
    el.className = 'pane';
    el.innerHTML = `
      <header>
        <select class="rate" aria-label="How often pane ${i + 1} is drawn"></select>
        <select class="tech" aria-label="How pane ${i + 1} makes a frame"></select>
      </header>
      <div class="disc" tabindex="0" role="img" aria-label="The pattern in motion"><span class="dot" hidden></span></div>
      <p class="note"></p>`;
    grid.appendChild(el);
    const p = {
      el, disc: $('.disc', el), rateSel: $('.rate', el), techSel: $('.tech', el), note: $('.note', el), dotEl: $('.dot', el),
      gl: lab.createPane(), rate, tech: TECHS[tech] ? tech : 'sharp', div: 1, lastTick: -1e9, acc: G.I(), accTicks: 0,
      force: true, visible: true, rect: null, scale: 1, drawn: 0, index: i,
    };
    // the short names (the table under the lab says what each is); the long one on hover
    for (const [k, t] of Object.entries(TECHS)) { const o = new Option(t.short, k, false, k === p.tech); o.title = t.label; p.techSel.add(o); }
    p.techSel.addEventListener('change', () => { p.tech = p.techSel.value; state.panes[i] = [p.rate, p.tech]; p.force = true; p.gl.shadeAge = 0; paneNote(p); saveHash(); });
    p.rateSel.addEventListener('change', () => { p.rate = p.rateSel.value; state.panes[i] = [p.rate, p.tech]; p.div = divOf(p.rate); p.force = true; paneNote(p); saveHash(); });
    bindPointer(p);
    p.disc.classList.toggle('plane', !!plane);
    panes.push(p);
    state.panes[i] = [p.rate, p.tech];
  }
  fillRates();
  grid.style.setProperty('--cols', columns());
  layoutDirty = true;
}
function fillRates() {
  for (const p of panes) {
    const seen = new Set();
    p.rateSel.length = 0;
    for (const r of RATES) {
      const hz = hzOf(r), key = fmtHz(hz);
      if (seen.has(key)) continue;                             // on a 60 Hz display "the display's rate" and "60 Hz" are one
      seen.add(key);
      const label = r === 'full' && divOf('full') !== divOf('base') ? `${key} Hz (every refresh)` : `${key} Hz`;
      p.rateSel.add(new Option(label, r));
    }
    if (![...p.rateSel.options].some((o) => o.value === p.rate)) p.rate = p.rate === 'full' ? 'base' : p.rate;
    p.rateSel.value = p.rate;
    if (p.rateSel.value !== p.rate) { p.rate = p.rateSel.options[0].value; p.rateSel.value = p.rate; }
    p.div = divOf(p.rate);
    paneNote(p);
  }
}
function paneNote(p) {
  const t = TECHS[p.tech], hz = hzOf(p.rate);
  if (plane) {
    // the Weave is drawn by the lab's own shader: every technique is one draw, of 1 to 64 moments of the frame
    const n = t.kind === 'acc' || t.kind === 'dither' ? t.n : t.kind === 'flow' ? 64 : 1;
    const how = t.kind === 'edge' ? ' · no moments: each band spread over its move' : t.kind === 'warp' ? ' · the same as sharp here'
      : n > 1 ? ` · ${n} moments of each${t.kind === 'acc' ? '' : ', staggered from pixel to pixel'}` : t.kind === 'dither' ? ' · each pixel at its own moment' : '';
    p.note.textContent = `${Math.round(hz)} frames a second${how}`;
    return;
  }
  let cost = t.cost;
  if (t.kind === 'dither' && !lab.hasDither()) cost = 'not available here: drawn sharp';
  if (t.kind === 'edge') cost = 'for the Weave; here: the smear';
  const perSec = t.kind === 'acc' || t.kind === 'dither' ? t.n * hz : t.kind === 'warp' ? hz / 2 : hz;
  p.note.textContent = `${cost} · ${Math.round(perSec)} pictures a second`;
}
function onRateKnown() {
  if (!panes.length) return;
  fillRates();
  for (const p of panes) p.force = true;
  hud();
  readout();
}

// ---- pointer: all panes are one picture, so a drag in any of them moves them all
function bindPointer(p) {
  const d = p.disc;
  const local = (e) => { const r = d.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  d.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (state.motion !== 'hand') setMotion('hand');
    hand.coast = null; hand.trail.length = 0;
    const [x, y] = local(e);
    hand.ptr.set(e.pointerId, { x, y, pane: p });
    try { d.setPointerCapture(e.pointerId); } catch {}
    e.preventDefault();
  });
  d.addEventListener('pointermove', (e) => {
    const h = hand.ptr.get(e.pointerId);
    if (!h || h.pane !== p) return;
    const [x, y] = local(e);
    const S = p.gl.S, c = S / 2;
    if (hand.ptr.size >= 2) {
      // two fingers: the turn of the line between them (each finger's move gives half of it), about the disc's middle
      const other = [...hand.ptr.entries()].find(([id]) => id !== e.pointerId)[1];
      const a0 = Math.atan2(-(h.y - other.y), h.x - other.x), a1 = Math.atan2(-(y - other.y), x - other.x);
      let da = a1 - a0; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (da) handPush(G.turn(da));
    } else if (e.shiftKey) {
      const a0 = Math.atan2(-(h.y - c), h.x - c), a1 = Math.atan2(-(y - c), x - c);
      let da = a1 - a0; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (da) handPush(G.turn(da));
    } else if (x !== h.x || y !== h.y) {
      if (plane) { const R = lab.radiusOf(S); handPush([1, 0, (x - h.x) / R, -(y - h.y) / R]); }
      else handPush(so21ToPSU(GH.translate(unproject(p, h.x, h.y), unproject(p, x, y)), false));
    }
    h.x = x; h.y = y;
  });
  const up = (e) => {
    if (!hand.ptr.delete(e.pointerId)) return;
    if (!hand.ptr.size) handRelease();
  };
  d.addEventListener('pointerup', up);
  d.addEventListener('pointercancel', up);
  d.addEventListener('wheel', (e) => {
    if (e.ctrlKey) return;
    e.preventDefault();
    if (state.motion !== 'hand') setMotion('hand');
    hand.coast = null;
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 320 : 1;
    const R = lab.radiusOf(p.gl.S);
    if (plane) handPush([1, 0, (-e.deltaX * k) / R, (e.deltaY * k) / R]);
    else handPush(so21ToPSU(wheelPanTransform(GH, R, -e.deltaX * k, -e.deltaY * k), false));
  }, { passive: false });
}

// ---- controls
function setMotion(m) {
  state.motion = m;
  hand.steps.length = 0; hand.coast = null;
  for (const b of $$('[data-motion]')) b.setAttribute('aria-pressed', String(b.dataset.motion === m));
  $('#turns').disabled = !(m === 'spin' || m === 'both');
  $('#slide').disabled = !(m === 'slide' || m === 'both');
  $('#hand-hint').hidden = m !== 'hand';
  readout();
  saveHash();
}
const logMap = (lo, hi) => ({ to: (u) => lo * Math.pow(hi / lo, u), from: (v) => Math.log(v / lo) / Math.log(hi / lo) });
const TURNS = logMap(0.05, 4), SLIDE = logMap(0.3, 120);
function readout() {
  $('#turns-out').textContent = `${state.turns < 1 ? state.turns.toFixed(2) : state.turns.toFixed(1)} turns a second`;
  $('#slide-out').textContent = `${state.slide < 10 ? state.slide.toFixed(1) : Math.round(state.slide)} a second`;
  const out = $('#jump-out');
  if (state.motion === 'hand' || !panes.length || !panes[0].gl.S) { out.textContent = ''; return; }
  // how far the fastest part of the picture moves in one 60 Hz frame, in CSS px
  const R = lab.radiusOf(panes[0].gl.S), X = autoGen();
  let far = 0;
  const base = hzOf('base');
  for (const w of [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9], [0.5, 0.5]]) far = Math.max(far, G.travel(X, 1 / base, w) * R);
  const px = (v) => (v < 10 ? v.toFixed(1) : String(Math.round(v)));
  let text = `The fastest part of the picture moves ${px(far)} px in one ${fmtHz(base)} Hz frame: that is how far apart the copies of an edge are.`;
  if (plane && (state.motion === 'slide' || state.motion === 'both')) {
    // the bands the slide crosses repeat every `period` px along it: sharp frames show them flickering at half of that a frame, and standing still at all of it
    const period = plane.periodAlong([vPsu[0], -vPsu[1]]) * plane.unit(panes[0].gl.S), step = (Math.hypot(X.br, X.bi) * R) / base;
    text = `One ${fmtHz(base)} Hz frame slides the print ${px(step)} px, and its bands repeat every ${px(period)} px: ${(step / period).toFixed(2)} of a step a frame. Sharp frames flicker worst near 0.5 and seem to stand still at 1.`;
  }
  out.textContent = text;
}
function hud() {
  const d = baseDiv(), el = $('#hud');
  const rate = pacer.known ? `This display refreshes ${fmtHz(pacer.hz)} times a second` : 'Measuring the display';
  const how = !pacer.known ? '' : d > 1 ? `; a ${fmtHz(hzOf('base'))} Hz pane is drawn on every ${d === 2 ? 'second' : d + 'th'} refresh` : pacer.hz < 100 ? '; it cannot show 120 Hz, so the panes below are 60 and 30' : '';
  const late = pacer.late ? ` · ${pacer.late} late ${pacer.late === 1 ? 'refresh' : 'refreshes'} so far` : '';
  // Safari gives a page framed from another site half the frames until it is tapped (a scroll or a drag does not do)
  const framed = pacer.known && pacer.hz < 40 && window.parent !== window ? ' If this page is shown inside another, tap a pane: until then Safari gives it half the frames.' : '';
  el.textContent = `${rate}${how}.${late}${framed}`;
  el.classList.toggle('warn', pacer.late > 30);
}
function setRunning(on) {
  state.running = on;
  $('#pause').textContent = on ? 'Pause' : 'Play';
  $('#pause').setAttribute('aria-pressed', String(!on));
  $('#step').disabled = on;
  pacer.last = 0;
}
function setScene() {
  let ok;
  if (state.scene === WEAVE) {
    plane = buildWeave(); model = null; G = PLANE;
    ok = lab.setPlane(plane);
    if (ok) { const k = kappa(); vPsu = [1, 0, -0.32 * k, -0.21 * k]; }
  } else {
    plane = null; G = DISC;
    model = buildScene(state.scene, { look: state.look, width: state.width });
    ok = lab.setModel(model, glOptions(model));
    if (ok) vPsu = recentre(model, firstView(model));
  }
  layoutDirty = true;                                          // (the page's renderer sized the canvas for its own first frame)
  if (!ok) { $('#fail').hidden = false; $('#fail').textContent = 'This picture could not be drawn by WebGL here.'; return; }
  $('#fail').hidden = true;
  hand.steps.length = 0; hand.coast = null; frozenGen = genZero();
  for (const p of panes) { p.force = true; p.acc = G.I(); p.accTicks = 0; p.gl.shadeAge = 0; p.gl.since = null; p.disc.classList.toggle('plane', !!plane); paneNote(p); }
  $('#width-wrap').hidden = !!plane || state.look !== 'lines';
  for (const b of $$('[data-look]')) b.disabled = !!plane;
  readout();
}
const syncers = [];
/** Every control shows what `state` holds. */
function syncControls() {
  for (const f of syncers) f();
  for (const b of $$('[data-motion]')) b.setAttribute('aria-pressed', String(b.dataset.motion === state.motion));
  $('#turns').value = TURNS.from(state.turns); $('#slide').value = SLIDE.from(state.slide);
  $('#turns').disabled = !(state.motion === 'spin' || state.motion === 'both');
  $('#slide').disabled = !(state.motion === 'slide' || state.motion === 'both');
  $('#hand-hint').hidden = state.motion !== 'hand';
  $('#scene').value = state.scene;
  $('#width').value = state.width; $('#width-out').textContent = `${state.width.toFixed(1)} px`;
  $('#dot').checked = state.dot;
  showDots();
  readout();
}
function applyPreset(name) {
  const p = PRESETS[name];
  if (!p) return;
  Object.assign(state, { ...p, panes: p.panes.map((x) => x.slice()) });
  if (!state.running) setRunning(true);
  setScene();
  buildPanes();
  setMotion(state.motion);
  syncControls();
  saveHash();
}
function bindControls() {
  for (const b of $$('[data-motion]')) b.addEventListener('click', () => setMotion(b.dataset.motion));
  const turns = $('#turns'), slide = $('#slide');
  turns.value = TURNS.from(state.turns); slide.value = SLIDE.from(state.slide);
  turns.addEventListener('input', () => { state.turns = TURNS.to(+turns.value); readout(); saveHash(); });
  slide.addEventListener('input', () => { state.slide = SLIDE.to(+slide.value); readout(); saveHash(); });
  const seg = (name, key, parse = (v) => v, after = () => {}) => {
    const set = (v) => { for (const b of $$(`[data-${name}]`)) b.setAttribute('aria-pressed', String(parse(b.dataset[name]) === v)); };
    for (const b of $$(`[data-${name}]`)) b.addEventListener('click', () => { state[key] = parse(b.dataset[name]); set(state[key]); for (const p of panes) p.force = true; after(); saveHash(); });
    set(state[key]);
    syncers.push(() => set(state[key]));
  };
  for (const b of $$('[data-preset]')) b.addEventListener('click', () => applyPreset(b.dataset.preset));
  seg('shutter', 'sh', String);
  seg('gate', 'gate', Number);
  seg('res', 'res', String, () => { layoutDirty = true; });
  seg('look', 'look', String, setScene);
  seg('count', 'count', Number, () => { buildPanes(); });
  const scene = $('#scene');
  for (const k of ALL_SCENES) scene.add(new Option(labelOf(k), k, false, k === state.scene));
  scene.addEventListener('change', () => { state.scene = scene.value; setScene(); saveHash(); });
  const width = $('#width');
  width.value = state.width;
  width.addEventListener('input', () => { state.width = +width.value; $('#width-out').textContent = `${state.width.toFixed(1)} px`; setScene(); saveHash(); });
  $('#width-out').textContent = `${state.width.toFixed(1)} px`;
  $('#pause').addEventListener('click', () => setRunning(!state.running));
  $('#step').addEventListener('click', () => { if (!state.running) stepOnce(); });
  const dot = $('#dot');
  dot.checked = state.dot;
  dot.addEventListener('change', () => { state.dot = dot.checked; showDots(); saveHash(); });
  document.addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range') return;
    if (e.key === ' ') { e.preventDefault(); setRunning(!state.running); }
    else if (e.key === '.' && !state.running) stepOnce();
  });
}
const showDots = () => { for (const p of panes) p.dotEl.hidden = !state.dot; };
/** While paused: one frame of the slowest pane on (each pane is drawn as often as it would have been). */
function stepOnce() {
  const n = Math.max(...panes.map((p) => p.div));
  if (state.motion === 'hand') { advance(n); } else for (let i = 0; i < n; i++) advance(1);
  compositeDirty = true;
}

// ---- the address: every setting, so that a comparison can be linked
const RATE_CODE = { full: 'f', base: 'b', half: 'h' }, CODE_RATE = { f: 'full', b: 'base', h: 'half' };
let hashQuiet = true;
function hashOf() {
  const q = new URLSearchParams();
  q.set('m', state.motion); q.set('tu', state.turns.toFixed(3)); q.set('sl', state.slide.toFixed(2));
  q.set('sh', state.sh); q.set('g', String(state.gate)); q.set('sc', state.scene.replace('*', 's')); q.set('lk', state.look);
  if (state.look === 'lines') q.set('w', state.width.toFixed(1));
  q.set('res', state.res); q.set('n', String(state.count));
  q.set('p', state.panes.slice(0, state.count).map(([r, t]) => `${RATE_CODE[r]}.${t}`).join('_'));
  if (state.dot) q.set('dot', '1');
  return '#' + q.toString();
}
function saveHash() {
  if (hashQuiet) return;
  const h = hashOf();
  try { history.replaceState(null, '', h); } catch {}
  try { if (window.parent !== window) window.parent.postMessage({ type: 'ss-hash', hash: h }, '*'); } catch {}
}
function readHash() {
  const q = new URLSearchParams(decodeURIComponent(location.hash.replace(/^#/, '')));
  const num = (k, lo, hi, d) => { const v = parseFloat(q.get(k)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
  if (['spin', 'slide', 'both', 'hand'].includes(q.get('m'))) state.motion = q.get('m');
  state.turns = num('tu', 0.05, 4, state.turns); state.slide = num('sl', 0.3, 120, state.slide);
  if (SHUTTERS[q.get('sh')]) state.sh = q.get('sh');
  state.gate = [0, 3, 8].includes(+q.get('g')) && q.get('g') !== null ? +q.get('g') : state.gate;
  const sc = q.get('sc') === WEAVE ? WEAVE : (q.get('sc') || '').replace('s', '*');
  if (ALL_SCENES.includes(sc)) state.scene = sc;
  if (['page', 'lines'].includes(q.get('lk'))) state.look = q.get('lk');
  state.width = num('w', 0.6, 5, state.width);
  if (['auto', 'full', 'half'].includes(q.get('res'))) state.res = q.get('res');
  if ([1, 2, 3, 4, 6].includes(+q.get('n'))) state.count = +q.get('n');
  const ps = (q.get('p') || '').split('_').filter(Boolean).map((s) => s.split('.'));
  ps.forEach(([r, t], i) => { if (CODE_RATE[r] && TECHS[t] && i < 6) state.panes[i] = [CODE_RATE[r], t]; });
  state.dot = q.get('dot') === '1';
}

// ---- the loop
let raf = 0;
function frame(ts) {
  raf = requestAnimationFrame(frame);
  const ticks = pace(ts);
  if (!lab.isReady()) return;
  if (layoutDirty) layout();
  let any = false;
  if (state.running) any = advance(ticks);
  else for (const p of panes) if (p.force && p.visible) { drawPane(p, true); any = true; }
  if (any || compositeDirty) { lab.composite(panes.filter((p) => p.visible).map((p) => p.rect)); compositeDirty = false; }
}

function start() {
  lab = createLabGL($('#canvas-host'));
  if (!lab) { $('#fail').hidden = false; $('#fail').textContent = 'This lab needs WebGL2, which this browser did not give.'; return; }
  readHash();
  bindControls();
  buildPanes();
  setScene();
  setMotion(state.motion);
  syncControls();
  hud();
  hashQuiet = false;
  const relayout = () => { grid.style.setProperty('--cols', columns()); layoutDirty = true; };
  if (typeof ResizeObserver === 'function') new ResizeObserver(relayout).observe(stage);
  window.addEventListener('resize', relayout, { passive: true });
  window.addEventListener('scroll', () => { layoutDirty = true; }, { passive: true });
  document.addEventListener('visibilitychange', () => { pacer.last = 0; });
  setInterval(hud, 1000);
  raf = requestAnimationFrame(frame);
}

// ---- for the checks (tools/check.mjs): the clock by hand, and a pane's pixels
window.__lab = {
  state, pacer, panes, TECHS, PRESETS, preset: (name) => applyPreset(name),
  ready: () => !!(lab && lab.isReady() && panes.length && panes.every((p) => p.drawn > 0)),
  info: () => ({
    hz: pacer.hz, known: pacer.known, late: pacer.late, dither: lab.hasDither(), ditherWhy: lab.ditherWhy(), floatMean: lab.floatMean(),
    plane: lab.isPlane(), planeWhy: lab.planeWhy(), canvas: [lab.canvas.width, lab.canvas.height],
    R: panes[0] ? lab.radiusOf(panes[0].gl.S) : 0, unit: plane && panes[0] ? plane.unit(panes[0].gl.S) : 0,
    panes: panes.map((p) => ({ rate: p.rate, tech: p.tech, div: p.div, S: p.gl.S, w: p.gl.w, scale: p.scale, drawn: p.drawn, visible: p.visible })),
    tick, vPsu: vPsu.slice(),
  }),
  /** Stop the display's clock and take the lab's by hand: `hz` is the display the lab is to believe in. */
  manual(hz = 120) {
    cancelAnimationFrame(raf); raf = 0;
    pacer.fixed = true; pacer.known = true; pacer.hz = hz; pacer.nominal = 1000 / hz; pacer.T = 1000 / hz;
    fillRates();
    for (const p of panes) { p.force = true; p.acc = G.I(); p.accTicks = 0; p.lastTick = -1e9; p.gl.shadeAge = 0; p.gl.since = null; }
    state.running = true;
    if (layoutDirty) layout();
  },
  set(patch) {
    Object.assign(state, patch);
    if (patch.scene || patch.look || patch.width) setScene();
    if (patch.panes || patch.count || patch.scene) buildPanes();
    if (patch.res) layoutDirty = true;
    for (const p of panes) p.force = true;
    if (layoutDirty) layout();
  },
  /** n display refreshes on, one at a time; then the canvas is composed. */
  ticks(n = 1) {
    if (layoutDirty) layout();
    for (let i = 0; i < n; i++) advance(1);
    lab.composite(panes.map((p) => p.rect));
    lab.finish();
  },
  pixels(i) {
    lab.composite(panes.map((p) => p.rect));
    return { side: panes[i].rect.side, data: lab.readRect(panes[i].rect) };
  },
  /** Mean and largest difference of two panes' pictures (0..255 per channel), over the disc. */
  diff(i, j, { blurPx = 0 } = {}) {
    const a = this.pixels(i), b = this.pixels(j);
    if (a.side !== b.side) return { error: 'sizes differ', a: a.side, b: b.side };
    const n = a.side, box = (src) => {
      if (!blurPx) return src;
      const out = new Float32Array(src.length), r = blurPx;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) {
        let s = 0, m = 0;
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          const yy = y + dy, xx = x + dx;
          if (yy < 0 || yy >= n || xx < 0 || xx >= n) continue;
          s += src[(yy * n + xx) * 4 + c]; m++;
        }
        out[(y * n + x) * 4 + c] = s / m;
      }
      return out;
    };
    const A = box(a.data), B = box(b.data);
    let sum = 0, max = 0, cnt = 0, over = 0;
    const c0 = n / 2, R2 = (n / 2 - 16) ** 2;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if ((x - c0) ** 2 + (y - c0) ** 2 > R2) continue;
      for (let c = 0; c < 3; c++) {
        const d = Math.abs(A[(y * n + x) * 4 + c] - B[(y * n + x) * 4 + c]);
        sum += d; cnt++; if (d > max) max = d; if (d > 24) over++;
      }
    }
    return { mean: sum / cnt, max, over: over / cnt };
  },
  /** How much fine detail a pane's picture has: the mean absolute difference of horizontal neighbours, over the disc. */
  detail(i) {
    const a = this.pixels(i), n = a.side, c0 = n / 2, R2 = (n / 2 - 16) ** 2;
    let sum = 0, cnt = 0, ink = 0;
    for (let y = 0; y < n; y++) for (let x = 1; x < n; x++) {
      if ((x - c0) ** 2 + (y - c0) ** 2 > R2) continue;
      const k = (y * n + x) * 4;
      sum += Math.abs(a.data[k] - a.data[k - 4]) + Math.abs(a.data[k + 1] - a.data[k - 3]) + Math.abs(a.data[k + 2] - a.data[k - 2]);
      ink += a.data[k + 3]; cnt++;
    }
    return { detail: sum / (3 * cnt), alpha: ink / cnt };
  },
};

start();
