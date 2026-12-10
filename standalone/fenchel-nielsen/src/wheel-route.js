// wheel-route.js — Locks a trackpad slide stream's mode at start (preventing mid-coast Ctrl zoom takeover) while passing real browser pinches.
export const WHEEL_ROUTE = Object.freeze({ gap: 220 });

let ctrlDown = false, watching = false;
/** Watch the Control key (once; in a browser). */
function watchCtrl() {
  if (watching || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  watching = true;
  const see = (ev) => { ctrlDown = !!ev.ctrlKey || ev.key === 'Control'; };
  window.addEventListener('keydown', see, true);
  window.addEventListener('keyup', (ev) => { ctrlDown = !!ev.ctrlKey && ev.key !== 'Control'; }, true);
  window.addEventListener('blur', () => { ctrlDown = false; });
}
/** Is the Control key down, as far as the page has seen? */
export const ctrlHeld = () => ctrlDown;

/**
 * Is this wheel event the browser's own pinch (ctrl that no key gave), and so no part of a slide?
 * `held`: whether the Control key is down, where the event itself does not tell.
 */
export function wheelIsPinch(ev, held = ctrlDown) {
  if (!ev.ctrlKey || ev.deltaMode === 1 || ev.deltaMode === 2) return false;
  const dx = ev.deltaX || 0, dy = ev.deltaY || 0, wy = ev.wheelDeltaY, wx = Number.isFinite(ev.wheelDeltaX) ? ev.wheelDeltaX : -3 * dx;
  if (Number.isFinite(wy) && (wy || wx)) {
    // (one whole notch whatever the size, nothing sideways: Chrome's pinch; a wheel's notch with Control is the
    //  same to look at, and is no slide either. 40 px is the one size at which a slide has a whole notch too)
    if (!dx && !wx && Math.abs(wy) === 120 && Math.abs(dy) !== 40) return true;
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
  watchCtrl();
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
