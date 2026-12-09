// wheel-route.js — what a slide of two fingers does is settled where it begins
//
// His note of Wed 9 Dec 2026, 10:31, at the Surface of 2222 on the laptop: "I can spin it, and, uh, when I release
// ... the trackpad on my laptop and I press down Control, it, uh, zooms in rapidly, even though I'm not holding, I'm
// not touching the trackpad anymore ... The zoom must only happen when I'm holding, when I'm touching the trackpad.
// If I'm not touching, the Control should not zoom it in."
//
// Two fingers that leave a trackpad leave a coast behind them: for a second or so the system goes on sending the
// slide's events, smaller and smaller, each with the keys held at that moment. The page read every event by the keys
// it carried, so a key that came down during the coast turned what was left of the slide into a zoom (Ctrl, Alt, Cmd,
// Z) or, on the pattern, into a turn (Shift).
//
// A browser does not say where the fingers are. So the rule is about the stream: the events of one slide come less
// than GAP ms apart, and the stream does what its first event asked for, with the keys held then.
//   - a key pressed part-way changes nothing: the slide, and its coast, go on as a slide;
//   - a key let go part-way ends the zoom or the turn it began: what is left of the stream moves nothing (it would
//     otherwise go on as a slide, at the speed of a zoom's coast).
// A hand that wants the key's move pauses for GAP ms, or has the key down before the fingers come.
//
// A pinch is not part of any slide's stream. Chrome and Firefox send a trackpad's pinch as a wheel with ctrl that
// nobody pressed, in among the slide's events when the fingers do both. It must zoom whenever it comes, so it has to
// be told from a slide that carries a real Control key:
//   - Chrome builds a pinch's event with one whole notch in the old wheelDeltaY, 120, whatever its size (Chromium,
//     components/input/touchpad_pinch_event_queue.cc: wheel_ticks_y is 1 or -1), and a slide's with three times
//     deltaY the other way (wheel-kind.js). Safari's slide is as Chrome's, and its pinch is no wheel at all;
//   - where the event does not tell (Firefox, a page that is zoomed, an event a script made), the Control key
//     itself does: the page watches it go down and up, and a ctrl with no key down is a pinch.
// A mouse's wheel has no coast and is not read here: its notches do what the keys say, each as it comes.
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
