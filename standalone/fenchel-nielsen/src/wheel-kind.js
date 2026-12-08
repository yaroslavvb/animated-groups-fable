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
//
// His note of Mon 7 Dec 2026, 21:28, at 2∗2 on the globe: "the scroll wheel on two star two is sometimes zooming in
// out, and other times it's scrolling, it's rotating the [planet] instead". A Mac speeds a mouse's notches up when
// they come fast. Chrome tells of a slow notch as 4 px (a tenth of a line, at 40 px to the line), of one ten times
// as fast as 40 px, and counts 120 for the notch either way (Chromium, components/input/
// web_input_event_builders_mac.mm). 40 px against 120 is what a trackpad's 40 px looks like, three to the pixel:
// that notch was taken for a trackpad, and the rest of the spin with it, so the wheel turned the globe. The second
// notch of a quick spin is already such a one (the page's record of that minute has a spin of 44 px in 16 ms: 4 px
// and 40).
//
// So one event alone is a 'mouse', a 'pad', or 'either': a notch's count with three to the pixel and nothing
// sideways. An 'either' is what its stream is. Where its stream is nothing yet, it is what the last event that
// told was (a hand does not go from a wheel to a trackpad between two notches), and where none has told, a mouse:
// two fingers do not begin at 40 px with nothing sideways, and a wheel's first notch after a rest is a slow one,
// which tells.
export const WHEEL = Object.freeze({ gap: 220, notch: 120, zoom: 0.14, most: 0.42 });

/** One event alone: 'mouse', 'pad', or 'either' (it could be the one or the other). */
export function wheelLooks(ev) {
  if (ev.deltaMode === 1 || ev.deltaMode === 2) return ev.deltaX ? 'pad' : 'mouse';
  if (ev.deltaX) return 'pad';
  const w = ev.wheelDeltaY;
  if (!Number.isFinite(w) || w % WHEEL.notch !== 0) return 'pad';
  // (the old count goes against deltaY; an event made by a script, whose two counts need not agree, is no mouse)
  if (w * ev.deltaY >= 0) return 'pad';
  // (three to the pixel exactly, on a notch: a trackpad's 40 px, which counts whole pixels, or a mouse's notch sped
  // up tenfold. Anything else on a notch is a mouse's: 4.0002 px, 80 px for one notch, and 40.0024 px, a notch sped
  // up that carries the system's fixed-point dust)
  if (Math.abs(w) === 3 * Math.abs(ev.deltaY)) return 'either';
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

/**
 * A reader of a stream of wheel events: `kind(ev, t)` says 'mouse' or 'pad' for each.
 * `told()` is what the last event that told by itself was ('mouse', 'pad', or '' before any).
 */
export function createWheelKind() {
  let last = -1e9, stream = '', told = '';
  return {
    kind(ev, t = Number.isFinite(ev.timeStamp) ? ev.timeStamp : 0) {
      if (t - last > WHEEL.gap) stream = '';
      last = t;
      const looks = wheelLooks(ev);
      if (looks === 'pad') stream = told = 'pad';                               // (a trackpad to the stream's end)
      else if (looks === 'mouse') { if (stream !== 'pad') stream = told = 'mouse'; }
      else if (!stream) stream = told || 'mouse';
      return stream;
    },
    told: () => told,
  };
}
