// wheel-kind.js — is a wheel event a mouse's wheel, or two fingers on a trackpad?
//
// His note of Mon 7 Dec 2026, 10:14: "If I'm using the mouse, the mouse button should zoom in and out. Right now
// it's scrolling up and down in the pattern view, but it should zoom in and out instead." A browser sends both as
// `wheel` and does not say which. What tells them apart:
//   - a mouse's wheel turns in notches. Chrome and Safari tell of them in the old `wheelDeltaY`, 120 to the notch,
//     whatever `deltaY` says (on a Mac it is a few pixels, sped up by the system; elsewhere 100). Firefox counts in
//     lines (`deltaMode` 1).
//   - two fingers on a trackpad come in pixels, with `wheelDeltaY` three times `deltaY` the other way, and sooner or
//     later a little sideways.
// One swipe is one stream (events less than GAP ms apart): once anything in it has looked like a trackpad it is a
// trackpad to its end, so a fast swipe whose numbers happen to fall on a notch does not start to zoom.
// A mouse whose top is a touch surface (a Magic Mouse) sends what a trackpad sends, and is taken for one.
export const WHEEL = Object.freeze({ gap: 220, notch: 120, zoom: 0.14, most: 0.42 });

/** One event alone: 'mouse', or 'pad'. */
export function wheelLooks(ev) {
  if (ev.deltaMode === 1 || ev.deltaMode === 2) return ev.deltaX ? 'pad' : 'mouse';
  if (ev.deltaX) return 'pad';
  const w = ev.wheelDeltaY;
  if (!Number.isFinite(w) || w % WHEEL.notch !== 0) return 'pad';
  // (the old count goes against deltaY; an event made by a script, whose two counts need not agree, is no mouse)
  if (w * ev.deltaY >= 0) return 'pad';
  // (a trackpad's are three to the pixel: 40 px make a "notch" by chance)
  if (Math.abs(Math.abs(w) - 3 * Math.abs(ev.deltaY)) < 0.5) return 'pad';
  return 'mouse';
}

/** How many notches a mouse's event is, up (away from the hand) positive. */
export function wheelNotches(ev) {
  if (ev.deltaMode === 1) return -ev.deltaY / 3;
  if (ev.deltaMode === 2) return -ev.deltaY;
  const w = ev.wheelDeltaY;
  return Number.isFinite(w) && w ? w / WHEEL.notch : -ev.deltaY / 100;
}

/** The zoom a mouse's event asks for, in log units: up zooms in. */
export function wheelZoom(ev) {
  return Math.max(-WHEEL.most, Math.min(WHEEL.most, wheelNotches(ev) * WHEEL.zoom));
}

/** A reader of a stream of wheel events: `kind(ev, t)` says 'mouse' or 'pad' for each. */
export function createWheelKind() {
  let last = -1e9, pad = false;
  return {
    kind(ev, t = Number.isFinite(ev.timeStamp) ? ev.timeStamp : 0) {
      if (t - last > WHEEL.gap) pad = false;
      last = t;
      if (wheelLooks(ev) === 'pad') pad = true;
      return pad ? 'pad' : 'mouse';
    },
  };
}
