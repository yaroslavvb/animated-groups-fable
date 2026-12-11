// tc-store.js — the colouring and the timing that are on ("Time + Color"), in one place.
//
// The fluid's domain (fluid-domain.js), the jets (jets.js), the page's dialog (tc-ui.js) and the address
// (page-address.js) all read this. An assignment belongs to one surface (its `sig`, tcSigOf) and one set of its
// generators (`set`: 0 the standard one, 1 a smaller one where there is one); on any other surface it is not looked at.
//
//   n        how many colours (1: no colouring)
//   generic  false: each generator shifts the colours round by its offset `col[i]` (a cyclic colouring);
//            true: each generator permutes them by `perms[i]` (perms[i][c] is what the colour c becomes)
//   m        into how many parts the period is cut (1: no timing)
//   time     each generator's offset in time, in m-th parts of the period

const fresh = () => ({ sig: '', set: 0, n: 1, generic: false, col: [], perms: [], m: 1, time: [] });
let state = fresh(), rev = 0, uid = 1;
const listeners = new Set();

/** The assignment that is on (do not change it in place: tcSet). */
export const tcGet = () => state;
/** How many times it has changed. */
export const tcRev = () => rev;
/**
 * Which assignment is on, as a number: every change that someone made (tcSet) is a new one. The same assignment said
 * in other generators (tcRewrite: the surface was reshaped, and its generators are other ones) keeps its number.
 */
export const tcUid = () => uid;
const tidyCounts = () => {
  state.n = Math.max(1, Math.min(8, Math.round(state.n) || 1));
  state.m = Math.max(1, Math.min(12, Math.round(state.m) || 1));
};
/** Change it: the fields given replace the old ones. */
export function tcSet(patch) {
  state = { ...state, ...patch };
  tidyCounts();
  rev++; uid++;
  for (const f of listeners) { try { f(state, { rewrite: false }); } catch { /* a listener's own trouble */ } }
  return state;
}
/**
 * The same assignment, said anew: the surface's generators have changed under it (a slider reshaped the surface), and
 * the offsets are given for the new ones. Nothing of the picture changes; the listeners are told a moment later
 * (this is called while the fluid's piece of surface is being built), with `rewrite: true`.
 */
export function tcRewrite(patch) {
  state = { ...state, ...patch };
  tidyCounts();
  rev++;
  const at = state;
  Promise.resolve().then(() => { if (state !== at) return; for (const f of listeners) { try { f(state, { rewrite: true }); } catch { /* a listener's own trouble */ } } });
  return state;
}
/** Nothing on. */
export const tcClear = () => tcSet(fresh());

// (an assignment is the Jets' own: while the page draws another print, the fluid's domain is the surface's as it was.
// The page says which print is up; where nothing was said, as in a test, an assignment is always looked at.)
let liveTest = null;
export const tcSetLiveTest = (f) => { liveTest = typeof f === 'function' ? f : null; };
export const tcLive = () => !liveTest || !!liveTest();
/** Be told of every change; gives back a function that stops it. */
export function tcListen(f) { listeners.add(f); return () => listeners.delete(f); }

const mod = (x, n) => ((x % n) + n) % n;

/** What each generator does, as { p, t }: a permutation of the n colours and an offset in Z/m. `k`: how many generators. */
export function tcImages(a = state, k = Math.max(a.col.length, a.time.length, a.perms.length)) {
  const n = a.n, m = a.m, out = [];
  for (let i = 0; i < k; i++) {
    let p;
    if (a.generic && Array.isArray(a.perms[i]) && a.perms[i].length === n) p = a.perms[i].slice();
    else { const d = mod(a.col[i] || 0, n); p = Array.from({ length: n }, (_, c) => (c + d) % n); }
    out.push({ p, t: mod(a.time[i] || 0, m) });
  }
  return out;
}

/** Whether the assignment changes nothing: every generator keeps every colour and costs no time. */
export function tcIsPlain(a = state) {
  if (a.n <= 1 && a.m <= 1) return true;
  return tcImages(a).every((v) => v.t === 0 && v.p.every((x, i) => x === i));
}

/**
 * The assignment as a short text, for keys and for the address: "" if nothing is on. A half that changes nothing
 * (colours that no generator moves, a period that no generator shifts) is left out.
 */
export function tcText(a = state) {
  if (tcIsPlain(a)) return '';
  const k = Math.max(a.col.length, a.time.length, a.perms.length), im = tcImages(a, k);
  const parts = [];
  if (a.set) parts.push('g' + a.set);
  if (a.n > 1 && im.some((v) => v.p.some((x, i) => x !== i))) {
    if (a.generic) parts.push('p' + a.n + '.' + Array.from({ length: k }, (_, i) => (Array.isArray(a.perms[i]) && a.perms[i].length === a.n ? a.perms[i].join('') : Array.from({ length: a.n }, (_, c) => c).join(''))).join('.'));
    else parts.push('c' + a.n + '.' + Array.from({ length: k }, (_, i) => mod(a.col[i] || 0, a.n)).join('.'));
  }
  if (a.m > 1 && im.some((v) => v.t)) parts.push('t' + a.m + '.' + Array.from({ length: k }, (_, i) => mod(a.time[i] || 0, a.m)).join('.'));
  return parts.join('_');
}

/** Read tcText back: the fields of an assignment (without `sig`), or null if the text is not one. */
export function tcParse(text) {
  if (typeof text !== 'string' || !text) return null;
  const out = { set: 0, n: 1, generic: false, col: [], perms: [], m: 1, time: [] };
  for (const part of text.split('_')) {
    const kind = part[0], rest = part.slice(1).split('.');
    if (kind === 'g') { out.set = Math.max(0, Math.min(3, parseInt(rest[0], 10) || 0)); continue; }
    const size = parseInt(rest[0], 10);
    if (!(size >= 2 && size <= 12)) return null;
    const vals = rest.slice(1);
    if (kind === 'c') { if (size > 8) return null; out.n = size; out.generic = false; out.col = vals.map((v) => mod(parseInt(v, 10) || 0, size)); }
    else if (kind === 'p') {
      if (size > 8) return null;
      out.n = size; out.generic = true;
      out.perms = vals.map((v) => v.split('').map((ch) => parseInt(ch, 10)));
      if (!out.perms.every((p) => p.length === size && p.slice().sort((x, y) => x - y).every((x, i) => x === i))) return null;
    } else if (kind === 't') { out.m = size; out.time = vals.map((v) => mod(parseInt(v, 10) || 0, size)); }
    else return null;
  }
  return out;
}

/** The period of the jets while a timing or a colouring is on (seconds): every part of it is a whole number of sixtieths. */
export const TC_PERIOD = 6;

// ---------------------------------------------------------------------------------------------------------------
// what the fluid's domain says back (for the dialog)

let info = { sig: '', problem: '', index: 1, gens: 0 };
/** The last thing the domain's builder had to say about the assignment: { sig, problem, index, gens }. */
export const tcInfo = () => info;
export const tcSetInfo = (i) => { info = { ...info, ...i }; };
