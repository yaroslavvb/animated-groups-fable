// address.js — the address of PQRS kernel fields: PQRS pillows' keys for the orbifold and the view (state.js toHash,
// fromHash: k, m, l, tw, tri, v), then this page's own:
//   st   the style (print | contours | glass)          pal  the palette (of that style)
//   a    Decay alpha      w   Frequency omega      b   Swirl beta      mu   Arms mu          (3 decimals at most)
//   ln=1 the partition lines are drawn
//   pv   the Pattern pane's view, where it is not the orbifold's first: its two parts V and base, each a spinor
//        ar,ai,br,bi (2222: a motion angle,tx,ty)
//   q    the solid's pose where it is not level: a quaternion w,x,y,z;   cr  the Surface camera's radius with it
//   th   the four cone points' angles (the engine's thetas, carried by every press; the cone marks are drawn by them)
//        where they are not the ones the orbifold's keys give (pillows' linked print of m)
// Only what differs from the defaults is written: "#" alone is 3333 at its opening, the opening look (Pinwheels),
// no lines, the default view. A palette is written only when it is not its style's first. Characters written:
// [A-Za-z0-9_.=%&/-] (the spacesheep viewer takes no others: classification-of-surfaces/src/sharehash.js).
//
// THE SAME PICTURE AGAIN (verification round, Sun 29 Nov 2026: verify/jumps reload-not-same-picture). A reload of the
// page's own address after any slider move gave 68 % of the Pattern pane's pixels and 19 % of the Surface's other: the
// numbers were written rounded (l to 3 decimals, tw to 4; pillows' rule even read a number that prints as the opening's
// AS the opening's), the pattern's view and the solid's pose (both carried continuously, so a function of the path)
// were not written, and the turntable's angles were written to 0.1 degree. Now l and tw are written exactly where they
// are not on the slider's grid (the shortest text that reads back as the number) and read as written; v has 4 decimals (and the zoom, when it is
// not 1, as a third number); pv, q, cr carry the view and the pose. A pillows address still opens here (its keys are
// these keys) and an address of this page still opens on pillows (it reads k, m, l, tw, tri; v when it has two numbers).
//
//   toHash(state, ui, look) -> '#…'     ui = { az, el, zoom (only when the reader has turned the solid), lines,
//                                              pv: [8] | [6] (the pattern's view; [4] | [3]: V alone), q: [4] (the pose), cr }
//   fromHash(text) -> { state, ui, look, bad }
//        never null: an address whose orbifold cannot be read is 3333 at its opening (bad: true), and its look and
//        lines are still read. ui = { az, el, lines } (az, el: DEFAULT_UI's where the address has no v), plus zoom,
//        pv, q, cr when the address has them.
// Pure: no DOM.

import { toHash as pillowsToHash, fromHash as pillowsFromHash, stateFor, kindOf, DEFAULT_UI } from '../../pqrs-pillows/src/state.js';
import { triangle, triText } from '../../pqrs-pillows/src/flips.js';
import { KERNEL_KEYS, DEFAULT_LOOK, normalizeLook } from './kf/params.js';

/** The address's name of each kernel number. */
export const LOOK_KEYS = Object.freeze({ alpha: 'a', omega: 'w', beta: 'b', mu: 'mu' });

/** A number as the address writes it: `dec` decimals at most, no trailing zeros, never "-0" (as state.js writes). */
const num = (x, dec) => { const n = Number(Number(x).toFixed(dec)); return Object.is(n, -0) || n === 0 ? '0' : String(n); };
/** A number written so that it reads back as itself: `dec` decimals when that is exact (the sliders' grid), else the
 *  shortest text that does (JavaScript's own, up to 17 digits). */
const exact = (x, dec) => { const r = num(x, dec); if (Number(r) === x || (x === 0 && r === '0')) return r; return Object.is(x, -0) ? '0' : String(x); };
const sig = (x, n) => { const t = Number(Number(x).toPrecision(n)); return Object.is(t, -0) || t === 0 ? '0' : String(t); };
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
/** Pillows' hard ranges of a Length (state.js HARD_RANGE) and the Twist's. */
const HARD = { H: [0.05, 16], E: [0.2, 5] };
const wrapDeg = (a) => a - 360 * Math.ceil(a / 360 - 0.5);

/**
 * The carried triangle as the address needs it at the state's own numbers (pillows' triForAddress, which takes the
 * rounded numbers): '' where a reload without it shows the same three cards.
 */
function triAt(state) {
  const t = state.tri;
  if (!t || !Number.isInteger(t.k)) return '';
  if (typeof t.L === 'number' && (Math.abs(t.L - state.L) > 1e-12 * Math.max(1, state.L) || Math.abs(t.tw - state.tw) > 1e-12)) return '';
  try {
    const shown = triangle(state).tri, { tri, ...bare } = state, byRule = triangle(bare).tri;
    return byRule.k === shown.k && byRule.lo === shown.lo && byRule.hi === shown.hi ? '' : triText(shown);
  } catch (err) { return triText(t); }
}

/** The thetas a reload of k, m gives (pillows' fromHash: the opening's, or the linked print's), memoised. */
const thetaMemo = new Map();
function thetasOf(k, perm) {
  const key = `${k}|${perm}`;
  if (!thetaMemo.has(key)) {
    let th = null;
    try { const got = pillowsFromHash(`#k=${k}&m=${perm}`); th = got && Array.isArray(got.state.thetas) ? got.state.thetas.slice() : null; } catch (err) { th = null; }
    thetaMemo.set(key, th);
  }
  return thetaMemo.get(key);
}
const sameThetas = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= 1e-12 * Math.max(1, Math.abs(x)));

/** The orbifold's keys: pillows' k, m, l, tw, tri, with the numbers exact (and th); none for 3333 exactly at its opening. */
function orbifoldParts(state) {
  const open = stateFor(state.k), perm = state.perm.join(''), tri = triAt(state);
  const th = Array.isArray(state.thetas) && state.thetas.length === 4 && state.thetas.every(Number.isFinite) && !sameThetas(state.thetas, thetasOf(state.k, perm)) ? state.thetas : null;
  const home = state.k === '3333' && open && perm === open.perm.join('') && state.L === open.L && state.tw === open.tw && !tri && !th;
  if (home) return [];
  const parts = [`k=${state.k}`, `m=${perm}`, `l=${exact(state.L, 3)}`, `tw=${exact(state.tw, 4)}`];
  if (tri) parts.push(`tri=${tri}`);
  if (th) parts.push(`th=${list(th.map((x) => sig(x, 15)))}`);
  return parts;
}

const list = (a) => a.join('%2C');
const numbersOf = (text, n) => {
  if (text == null || text === '') return null;
  const v = String(text).split(',').map((s) => (s.trim() === '' ? NaN : Number(s)));
  return (Array.isArray(n) ? n.includes(v.length) : v.length === n) && v.every(Number.isFinite) ? v : null;
};
/** A rotation (9 numbers, row-major) from a unit quaternion w, x, y, z, and back (w >= 0). */
export function quatToR([w, x, y, z]) {
  const n = Math.hypot(w, x, y, z) || 1;
  w /= n; x /= n; y /= n; z /= n;
  return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)];
}
export function rToQuat(R) {
  const t = R[0] + R[4] + R[8];
  let w, x, y, z;
  if (t > 0) { const s = 2 * Math.sqrt(t + 1); w = s / 4; x = (R[7] - R[5]) / s; y = (R[2] - R[6]) / s; z = (R[3] - R[1]) / s; }
  else if (R[0] > R[4] && R[0] > R[8]) { const s = 2 * Math.sqrt(1 + R[0] - R[4] - R[8]); w = (R[7] - R[5]) / s; x = s / 4; y = (R[1] + R[3]) / s; z = (R[2] + R[6]) / s; }
  else if (R[4] > R[8]) { const s = 2 * Math.sqrt(1 + R[4] - R[0] - R[8]); w = (R[2] - R[6]) / s; x = (R[1] + R[3]) / s; y = s / 4; z = (R[5] + R[7]) / s; }
  else { const s = 2 * Math.sqrt(1 + R[8] - R[0] - R[4]); w = (R[3] - R[1]) / s; x = (R[2] + R[6]) / s; y = (R[5] + R[7]) / s; z = s / 4; }
  const n = Math.hypot(w, x, y, z) || 1, sg = w < 0 ? -1 : 1;
  return [sg * w / n, sg * x / n, sg * y / n, sg * z / n];
}

export function toHash(state, ui = {}, look = DEFAULT_LOOK) {
  const parts = orbifoldParts(state);
  if (ui && Number.isFinite(ui.az) && Number.isFinite(ui.el)) {
    const az = num(wrapDeg(ui.az), 4), el = num(clamp(ui.el, -90, 90), 4), zoom = Number.isFinite(ui.zoom) && ui.zoom > 0 ? num(ui.zoom, 4) : '1';
    if (az !== num(DEFAULT_UI.az, 4) || el !== num(DEFAULT_UI.el, 4) || zoom !== '1') parts.push(`v=${list(zoom === '1' ? [az, el] : [az, el, zoom])}`);
  }
  const L = normalizeLook(look);
  if (L.style !== DEFAULT_LOOK.style) parts.push(`st=${L.style}`);
  if (L.palette !== normalizeLook({ ...L, palette: null }).palette) parts.push(`pal=${L.palette}`);
  for (const k of KERNEL_KEYS) {
    const t = num(L[k], 3);
    if (t !== num(DEFAULT_LOOK[k], 3)) parts.push(`${LOOK_KEYS[k]}=${t}`);
  }
  if (ui && ui.lines) parts.push('ln=1');
  if (ui && Array.isArray(ui.pv) && [3, 4, 6, 8].includes(ui.pv.length) && ui.pv.every(Number.isFinite)) parts.push(`pv=${list(ui.pv.map((x) => sig(x, 12)))}`);
  if (ui && Array.isArray(ui.q) && ui.q.length === 4 && ui.q.every(Number.isFinite)) {
    parts.push(`q=${list(ui.q.map((x) => sig(x, 12)))}`);
    if (Number.isFinite(ui.cr) && ui.cr > 0) parts.push(`cr=${sig(ui.cr, 12)}`);
  }
  return '#' + parts.join('&');
}

export function fromHash(text) {
  const raw = String(text == null ? '' : text), at = raw.indexOf('#'), body = at >= 0 ? raw.slice(at + 1) : raw;
  let got = null, bad = false;
  try { got = pillowsFromHash(raw); } catch (err) { got = null; }
  if (!got) { got = pillowsFromHash('#'); bad = true; }
  let params;
  try { params = new URLSearchParams(body); } catch (err) { params = new URLSearchParams(''); }
  // the numbers as written (pillows reads a Length that prints as the opening's AS the opening's: not here)
  if (!bad) {
    const st = got.state, Lt = parseFloat(params.get('l')), Tt = parseFloat(params.get('tw')), hard = HARD[kindOf(st) === 'E' ? 'E' : 'H'];
    let moved = false;
    if (Number.isFinite(Lt)) { const v = clamp(Lt, hard[0], hard[1]); if (v !== st.L) { st.L = v; moved = true; } }
    if (Number.isFinite(Tt)) { const v = clamp(Tt, -0.5, 0.5); if (v !== st.tw) { st.tw = v; moved = true; } }
    if (moved && st.tri) {
      const tri = { k: st.tri.k, lo: st.tri.lo, hi: st.tri.hi, L: st.L, tw: st.tw };
      try { const tr = triangle({ ...st, tri }); st.tri = tr.loops.every((lp) => Number.isFinite(lp.L) && lp.L > 0) ? tri : undefined; } catch (err) { st.tri = undefined; }
      if (!st.tri) delete st.tri;
    }
  }
  if (!bad) { const th = numbersOf(params.get('th'), 4); if (th) got.state.thetas = th; }
  const want = { style: params.get('st'), palette: params.get('pal') };
  for (const k of KERNEL_KEYS) {
    const v = params.get(LOOK_KEYS[k]);
    if (v !== null && v !== '') want[k] = parseFloat(v);
  }
  const look = normalizeLook(want);
  // a number that prints as its default IS the default (the address rounds to 3 decimals)
  for (const k of KERNEL_KEYS) if (num(look[k], 3) === num(DEFAULT_LOOK[k], 3)) look[k] = DEFAULT_LOOK[k];
  const ui = { az: got.ui.az, el: got.ui.el, lines: params.get('ln') === '1' };
  // the view: pillows reads v with two numbers; this page writes a third (the zoom) when it is not 1
  const v = numbersOf(params.get('v'), [2, 3]);
  if (v) { ui.az = wrapDeg(v[0]); ui.el = clamp(v[1], -90, 90); if (v.length === 3 && v[2] > 0) ui.zoom = v[2]; }
  const pv = numbersOf(params.get('pv'), [3, 4, 6, 8]), q = numbersOf(params.get('q'), 4), cr = parseFloat(params.get('cr'));
  if (pv) ui.pv = pv;
  if (q && Math.hypot(...q) > 0.5) { ui.q = q; if (Number.isFinite(cr) && cr > 0) ui.cr = cr; }
  return { state: got.state, ui, look, bad };
}
