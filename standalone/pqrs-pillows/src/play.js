// play.js — the pace of a Twist that plays round and round (page.js runs it; state.js turnTwist moves the Twist).
// Pure: no DOM.
//
// His ask (Sun 29 Nov 2026): "the twist controls should have a button which plays the twist in a loop, like was done
// for the https://spacesheep.dev/@yaroslavvb/pqrs-weaves animation". As there the Twist rises by PLAY_TURNS a second
// (0.16: a whole turn in 6.25 s) and, a Twist being read up to whole turns, comes in again at -1/2 past +1/2.
//
// ONE THING IS THIS PAGE'S OWN. At Twist 0 and at 1/2 the solid is flat, and its thickness grows like the square
// root of the Twist's distance from there: at an even pace it would go through the flat state in three frames (a
// sixth of its size in one of them). So within PLAY_EASE of a flat Twist the pace is that of the square root: the
// solid closes and opens at an even speed, and the Twist is slower for a moment (the stretch takes 0.15 s instead of
// 0.075 s; a half turn 3.2 s instead of 3.125 s). Everywhere else the pace is even.
//
//   halfTime()            seconds a half turn takes (flat state to flat state)
//   twistAt(tau)          how far the Twist is past the flat state it left, 0 .. 1/2, at the clock tau in [0, halfTime()]
//   clockOf(x)            the clock at which it is x past: twistAt's inverse
//   advance(p, dt)        p = { tau, x } moved on by dt seconds, in place; returns the step for turnTwist (>= 0)
//   startAt(tw)           the { tau, x } of a play that begins at the Twist tw

export const PLAY_TURNS = 0.16;         // turns a second, away from the flat states
export const PLAY_EASE = 0.006;         // turns: within this of a flat Twist the pace is the square root's

const HALF = 0.5;
/** The seconds the eased stretch at either end takes. */
const edgeTime = (v, e) => (2 * e) / v;
export const halfTime = (v = PLAY_TURNS, e = PLAY_EASE) => (HALF - 2 * e) / v + 2 * edgeTime(v, e);

export function twistAt(tau, v = PLAY_TURNS, e = PLAY_EASE) {
  const T = halfTime(v, e), te = edgeTime(v, e), t = Math.min(T, Math.max(0, tau));
  if (!(e > 0)) return Math.min(HALF, v * t);
  if (t <= te) return (v * t) * (v * t) / (4 * e);                    // leaving the flat state: x = (v t)^2 / 4e, e at te
  if (t >= T - te) { const r = v * (T - t); return HALF - (r * r) / (4 * e); }          // coming to the next
  return e + v * (t - te);
}

export function clockOf(x, v = PLAY_TURNS, e = PLAY_EASE) {
  const T = halfTime(v, e), te = edgeTime(v, e), y = Math.min(HALF, Math.max(0, x));
  if (!(e > 0)) return y / v;
  if (y <= e) return (2 * Math.sqrt(e * y)) / v;
  if (y >= HALF - e) return T - (2 * Math.sqrt(e * (HALF - y))) / v;
  return te + (y - e) / v;
}

/** How far a Twist tw stands past the last flat state below it: tw - floor(2 tw) / 2, in [0, 1/2). */
export function pastFlat(tw) {
  const x = tw - Math.floor(2 * tw + 1e-12) / 2;
  return x < 0 ? 0 : x >= HALF ? 0 : x;
}

export function startAt(tw, v = PLAY_TURNS, e = PLAY_EASE) {
  const x = pastFlat(tw);
  return { tau: clockOf(x, v, e), x };
}

/** The play's clock moved on by dt seconds (in place); returns how far the Twist rises meanwhile, in turns. */
export function advance(p, dt, v = PLAY_TURNS, e = PLAY_EASE) {
  const T = halfTime(v, e);
  let tau = p.tau + Math.max(0, dt), step = 0;
  for (let guard = 0; guard < 8 && tau >= T; guard++) { step += HALF - p.x; p.x = 0; tau -= T; }          // through a flat state
  const x = twistAt(tau, v, e);
  step += x - p.x;
  p.tau = tau; p.x = x;
  return Math.max(0, step);
}
