// wheel-route.js — Locks a trackpad slide stream's mode at start (preventing mid-coast Ctrl zoom takeover),
// tracks live modifier keydown/keyup state so stuck OS/Chrome modifier flags (e.g. Alt/Option) never hijack
// two-finger trackpad navigation into zoom, and passes real browser pinches.
export const WHEEL_ROUTE = Object.freeze({ gap: 220 });

const MOD_KEYS = {
  ctrl: (k) => k === 'Control',
  alt: (k) => k === 'Alt' || k === 'AltGraph',
  meta: (k) => k === 'Meta' || k === 'OS',
  shift: (k) => k === 'Shift',
};
const MOD_FLAG = { ctrl: 'ctrlKey', alt: 'altKey', meta: 'metaKey', shift: 'shiftKey' };

/**
 * Track live modifier key presses on a window/document so trusted WheelEvents carrying a stuck OS/browser
 * modifier bit (without an observed keydown while focused) are ignored instead of hijacking trackpad panning.
 */
export function createModifierTracker(
  win = typeof window !== 'undefined' ? window : null,
  doc = typeof document !== 'undefined' ? document : null,
) {
  const down = { ctrl: false, alt: false, meta: false, shift: false };
  let watching = false;
  const clearAll = () => { down.ctrl = down.alt = down.meta = down.shift = false; };
  function watch() {
    if (watching || !win || typeof win.addEventListener !== 'function') return;
    watching = true;
    win.addEventListener('keydown', (ev) => {
      if (!ev) return;
      const k = ev.key;
      if (MOD_KEYS.ctrl(k)) down.ctrl = true;
      else if (MOD_KEYS.alt(k)) down.alt = true;
      else if (MOD_KEYS.meta(k)) down.meta = true;
      else if (MOD_KEYS.shift(k)) down.shift = true;
    }, true);
    win.addEventListener('keyup', (ev) => {
      if (!ev) return;
      const k = ev.key;
      if (MOD_KEYS.ctrl(k) || !ev.ctrlKey) down.ctrl = false;
      if (MOD_KEYS.alt(k) || !ev.altKey) down.alt = false;
      if (MOD_KEYS.meta(k) || !ev.metaKey) down.meta = false;
      if (MOD_KEYS.shift(k) || !ev.shiftKey) down.shift = false;
    }, true);
    win.addEventListener('pointerdown', (ev) => {
      if (!ev || ev.isTrusted !== true) return;
      if (!ev.ctrlKey) down.ctrl = false;
      if (!ev.altKey) down.alt = false;
      if (!ev.metaKey) down.meta = false;
      if (!ev.shiftKey) down.shift = false;
    }, { capture: true, passive: true });
    win.addEventListener('blur', clearAll);
    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', () => { if (doc.hidden) clearAll(); });
    }
  }
  function held(mod) { watch(); return !!down[mod]; }
  function wheelMod(ev, mod, override) {
    watch();
    if (!ev) return false;
    const flag = !!ev[MOD_FLAG[mod]];
    if (!flag) {
      if (ev.isTrusted === true) down[mod] = false;
      return false;
    }
    if (ev.isTrusted !== true) return true;
    return override !== undefined ? !!override : !!down[mod];
  }
  return { watch, held, wheelMod, clear: clearAll };
}

const mods = createModifierTracker();
/** Ensure live modifier keydown/keyup/blur listeners are attached (once; in a browser). */
export const watchModifiers = () => mods.watch();
/** Is each modifier key currently down, as far as the focused page has observed? */
export const ctrlHeld = () => mods.held('ctrl');
export const altHeld = () => mods.held('alt');
export const metaHeld = () => mods.held('meta');
export const shiftHeld = () => mods.held('shift');
/**
 * Whether `mod` ('ctrl' | 'alt' | 'meta' | 'shift') should count as actively held on wheel event `ev`.
 * Untrusted synthetic events honor their modifier bit directly; trusted browser events require an observed keydown.
 */
export const wheelModHeld = (ev, mod, override) => mods.wheelMod(ev, mod, override);

/**
 * Is this wheel event the browser's own pinch (ctrl that no key gave), and so no part of a slide?
 * `held`: whether the Control key is down, where the event itself does not tell.
 */
export function wheelIsPinch(ev, held = ctrlHeld()) {
  if (!ev.ctrlKey || ev.deltaMode === 1 || ev.deltaMode === 2) return false;
  const dx = ev.deltaX || 0, dy = ev.deltaY || 0, wy = ev.wheelDeltaY, wx = Number.isFinite(ev.wheelDeltaX) ? ev.wheelDeltaX : -3 * dx;
  if (dx) return false;
  if (Number.isFinite(wy) && (wy || wx)) {
    // (one whole notch whatever the size, nothing sideways: Chrome's pinch; a wheel's notch with Control is the
    //  same to look at, and is no slide either. 40 px is the one size at which a slide has a whole notch too)
    if (!wx && Math.abs(wy) === 120 && Math.abs(dy) !== 40) return true;
    // (three to the pixel, both ways, a slide that goes straight across included: the ctrl on it is a key's)
    if (wy === -3 * dy && wx === -3 * dx) return false;
  }
  return !held;
}

/**
 * A reader of a pane's slides: `of(want, t)` says what the event at time t does, where `want` is what the keys held
 * now ask for ('slide', 'zoom', 'turn'): `want` itself where the stream began so or begins here; 'slide' where a
 * slide's stream goes on under a key that came down part-way; 'none' where the key of a zoom or a turn was let go.
 */
export function createWheelRoute({ gap = WHEEL_ROUTE.gap } = {}) {
  watchModifiers();
  let last = -1e9, began = '';
  return {
    of(want, t) {
      const fresh = !(t - last <= gap);
      last = t;
      if (fresh || !began) began = want;
      if (want === began) return want;
      return began === 'slide' ? 'slide' : 'none';
    },
    /** What the stream under way began as ('' where none is). */
    began: (t) => (t - last <= gap ? began : ''),
    stop() { last = -1e9; began = ''; },
  };
}
