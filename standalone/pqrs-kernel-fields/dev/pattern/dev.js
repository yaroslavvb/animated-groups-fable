// dev.js — the Pattern pane alone, on a dev page: the glue (src/pattern/glue.js) fed by PQRS pillows' state.js the way
// the page will feed it (one door: a flip is still(), a slider move is show(keepView) once a frame). window.__pat is
// for the checks (dev/pattern/checks/*.mjs).
import { createPatternGlue } from '../../src/pattern/glue.js';
import { stateFor, cardsOf, activate, withNumbers, turnTwist, keyOf, CARD_KEYS, featureLabel } from '../../../pqrs-pillows/src/state.js';
import { LOOK_PRESETS, DEFAULT_LOOK } from '../../src/kf/params.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
if (q.get('pane')) document.documentElement.style.setProperty('--pane', `${Number(q.get('pane'))}px`);
const glue = createPatternGlue($('pattern'), { tip: $('tip'), preserve: q.get('preserve') !== '0', lines: q.get('lines') === '1', labels: q.get('labels') || 'legend', afterFrame: () => afterFrame() });
let state = null, raf = 0, pendingState = null, frameHook = null;
const SIGS = ['2222', '3333', '2223', '2345', '4444', '2346', '9999'];

function draw(next, { flip = null, cold = false } = {}) {
  state = next;
  if (flip && !cold) glue.still(flip.invQ);
  else glue.show(state, { keepView: !cold });
  syncCards();
}
function apply(next, o = {}) {
  if (!next || (next === state && !o.flip && !o.cold)) return;
  if (o.flip || o.cold || o.now) { cancelAnimationFrame(raf); raf = 0; pendingState = null; draw(next, o); return; }
  pendingState = next; state = next;
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; const p = pendingState; pendingState = null; if (p) draw(p); });
}
function flush() { if (raf) { cancelAnimationFrame(raf); raf = 0; const p = pendingState; pendingState = null; if (p) draw(p); } }
function activateCard(key) {
  const r = activate(state, key);
  if (!r.changed) return false;
  apply(r.state, { flip: { invQ: r.invQ } });
  return true;
}
function inputCard(key, numbers, range) {
  if (key !== keyOf(state)) activateCard(key);
  apply(withNumbers(state, numbers, range ? { lRange: range } : {}));
}

// ---- the dev controls
const sigs = $('sigs');
for (const s of SIGS) { const b = document.createElement('button'); b.textContent = s; b.dataset.sig = s; b.onclick = () => open(s); sigs.appendChild(b); }
function open(sig) { const st = stateFor(sig); if (!st) return false; apply(st, { cold: true }); for (const b of sigs.children) b.setAttribute('aria-pressed', String(b.dataset.sig === sig)); return true; }
const cardsEl = $('cards'), rows = {};
for (const key of CARD_KEYS) {
  const el = document.createElement('div'); el.className = 'card'; el.dataset.key = key;
  el.innerHTML = `<h3></h3><label>Length <input type="range" data-n="L" step="0.001"><span></span></label><label>Twist <input type="range" data-n="tw" min="-0.5" max="0.5" step="0.001"><span></span></label><button data-play>Play</button>`;
  cardsEl.appendChild(el);
  const [Lr, Tr] = el.querySelectorAll('input');
  let grabbed = null;
  for (const inp of [Lr, Tr]) {
    inp.addEventListener('pointerdown', () => { stopPlay(); grabbed = { range: [Number(Lr.min), Number(Lr.max)] }; if (key !== keyOf(state)) activateCard(key); });
    inp.addEventListener('input', () => inputCard(key, inp.dataset.n === 'L' ? { L: Number(inp.value) } : { tw: Number(inp.value) }, inp.dataset.n === 'L' && grabbed ? grabbed.range : null));
    inp.addEventListener('change', () => { grabbed = null; });
  }
  el.querySelector('[data-play]').onclick = () => togglePlay(key);
  rows[key] = { el, Lr, Tr, h: el.querySelector('h3'), Lt: Lr.nextElementSibling, Tt: Tr.nextElementSibling };
}
function syncCards() {
  const cs = cardsOf(state);
  for (const c of cs) {
    const r = rows[c.key], name = (pr) => pr.map((f) => featureLabel(state, f)).join(' ');
    r.h.textContent = `${name(c.pairs[0])} | ${name(c.pairs[1])}`;
    r.el.dataset.active = c.active ? '1' : '0';
    if (document.activeElement !== r.Lr) { r.Lr.min = String(c.lRange[0]); r.Lr.max = String(c.lRange[1]); r.Lr.value = String(c.L); }
    if (document.activeElement !== r.Tr) r.Tr.value = String(c.tw);
    r.Lt.textContent = c.L.toFixed(3); r.Tt.textContent = c.tw.toFixed(3);
  }
}
// play: as pillows (0.16 turns a second, round and round)
let play = null;
function stopPlay() { if (play) { cancelAnimationFrame(play.raf); play = null; } }
function togglePlay(key) {
  if (play && play.key === key) { stopPlay(); return; }
  stopPlay();
  if (key !== keyOf(state)) activateCard(key);
  flush();
  play = { key, last: 0, raf: 0 };
  const step = (ts) => {
    if (!play) return;
    play.raf = requestAnimationFrame(step);
    const dt = play.last ? Math.min(0.05, (ts - play.last) / 1000) : 1 / 60;
    play.last = ts;
    apply(turnTwist(state, 0.16 * dt), { now: true });
  };
  play.raf = requestAnimationFrame(step);
}
const lookSel = $('look');
for (const p of LOOK_PRESETS) { const o = document.createElement('option'); o.value = p.key; o.textContent = p.label; lookSel.appendChild(o); }
lookSel.onchange = () => glue.setLook(LOOK_PRESETS.find((p) => p.key === lookSel.value).look);
$('kf-lines').checked = glue.lines;
$('kf-lines').onchange = () => glue.setLines($('kf-lines').checked);
$('reset').onclick = () => glue.reset();

// ---- for the checks
const capture = { on: false, list: [], max: 0, crop: null };
function afterFrame() {
  if (frameHook) { try { frameHook(); } catch (err) { console.warn(err); } }
}
window.__pat = {
  glue, kf: window.__kfSource,
  state: () => ({ k: state.k, perm: state.perm.slice(), L: state.L, tw: state.tw, key: keyOf(state) }),
  open, flush,
  press: (key) => { const done = activateCard(key); flush(); return done; },
  set: (numbers, key = null) => { inputCard(key || keyOf(state), numbers, null); flush(); return window.__pat.state(); },
  turn: (step) => { apply(turnTwist(state, step), { now: true }); return window.__pat.state(); },
  play: togglePlay, stopPlay,
  setLook: (l) => glue.setLook(l), setLines: (on) => glue.setLines(on),
  probe: () => glue.probe(),
  camera: () => glue.camera,
  pills: () => glue.pills, pillStats: () => glue.pillStats,
  frames: () => glue.frames,
  onAfterFrame: (fn) => { frameHook = fn; },
  paneState: () => { const s = glue.pattern.state(); return { kind: s.kind, gl: s.gl, glScale: s.glScale, glInfo: s.glInfo, panDist: s.panDist }; },
};
open(q.get('sig') || '3333');
