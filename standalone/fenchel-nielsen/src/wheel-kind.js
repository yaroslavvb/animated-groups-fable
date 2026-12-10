// wheel-kind.js — Classifies wheel events into mouse notches vs two-finger trackpad streams (sticky per stream).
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
