// release.js — the speed a picture sets out with when the hand that moved it lets go. releaseKeep is pure: no DOM,
// no clock.
//
// A picture that is let go while it moves runs on (pattern-gestures.js and gl3.js: `fling`). Its speed was the hand's
// mean speed over its last 90 ms, whenever the hand had made its last move less than 70 ms before it let go. Two
// kinds of hand that are no throw were sent on by that rule:
//   - one that slows down to where it wants the picture and then lets go: its mean speed over 90 ms is still half
//     of what it came in at, and the picture, which had all but stopped under it, set out again at that;
//   - one that stops, stands for a few frames, and lets go: the picture stood with it, and then ran at the speed of
//     before.
// His note of Sun 6 Dec 2026, 13:03, of a drag let go on 22∞: "When I drag and release, there is a little jerk, so
// it basically stops and then starts going again. So this jerk is kind of noticeable, so I need to get rid of it".
//
// So the run keeps a share of that mean speed, the product of two:
//   - by the hand's speed AT THE END against its mean: of the parabola that lies nearest (least squares) to its last
//     places along its way, the slope at the last of them. A hand at one speed keeps all; one that slows steadily to
//     a stop keeps none; one that speeds up keeps all and no more (as before). SLOW_SLACK of slowing is no slowing.
//   - by how long it STOOD before it let go, told by the events' own times: nothing is lost for one step of the
//     hand's own samples and a quarter (REST_SLACK: a hand that moves is heard of once a frame, so its last move is
//     up to a step old when it lets go); beyond that the share falls evenly, to none REST_RAMP ms on.
// The events' own times, not the times the page came to hear of them: a frame that takes long is then no rest, and a
// rest is not lost in one.
export const REST_SLACK = 1.25, REST_RAMP = 30, SLOW_SLACK = 0.85, STEP_MIN = 4, STEP_MAX = 20, FIT_MIN = 4, FIT_SPAN = 30;

/** An event's own time (ms, on the page's clock); the clock's, where an event tells none. */
export const stampOf = (ev) => (ev && ev.timeStamp > 0 ? ev.timeStamp : (typeof performance !== 'undefined' ? performance.now() : 0));

/**
 * The share of its mean speed that a run sets out with.
 *   trail: the hand's last places, oldest first, each { x, y, s } (css px; s: the event's own time in ms; t is read
 *          where a place has no s);
 *   from:  the index of the oldest place the mean speed is taken over (to the last of the trail);
 *   up:    when the hand let go (the event's own time); not a number: it let go as it made its last move.
 * → { keep, rest, step, slope }: keep is the share, 0 to 1. The others say how it came about: the ms the hand had
 *   stood, the step of its samples, and its speed at the end as a share of its mean (below 0: it had turned back).
 */
export function releaseKeep(trail, from, up, opts = null) {
  const n = trail ? trail.length : 0, whole = { keep: 1, rest: 0, step: 0, slope: 1 };
  if (n < 2 || !(from >= 0) || from > n - 2) return whole;
  const when = (q) => (Number.isFinite(q.s) ? q.s : q.t), end = trail[n - 1], first = trail[from], tEnd = when(end);
  const gaps = [];
  for (let i = from + 1; i < n; i++) gaps.push(when(trail[i]) - when(trail[i - 1]));
  gaps.sort((a, b) => a - b);
  const stepFloor = opts && Number.isFinite(opts.stepFloor) ? opts.stepFloor : STEP_MIN;
  const step = Math.min(STEP_MAX, Math.max(stepFloor, gaps[gaps.length >> 1]));
  const rest = Number.isFinite(up) ? Math.max(0, up - tEnd) : 0;
  const byRest = Math.max(0, 1 - Math.max(0, rest - REST_SLACK * step) / REST_RAMP);
  let slope = 1;
  const dx = end.x - first.x, dy = end.y - first.y, far = Math.hypot(dx, dy), span = tEnd - when(first);
  if (n - from >= FIT_MIN && span >= FIT_SPAN && far > 0) {
    // q = a + b u + c u²: u the time from the last place, in spans (-1 at the first, 0 at the last); q the way gone
    // along the line from the first place to the last, in px from the last. The mean speed is `far` a span; b is the
    // speed at the end in the same unit.
    const ux = dx / far, uy = dy / far;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, q0 = 0, q1 = 0, q2 = 0;
    for (let i = from; i < n; i++) {
      const p = trail[i], u = (when(p) - tEnd) / span, q = (p.x - end.x) * ux + (p.y - end.y) * uy, uu = u * u;
      s0 += 1; s1 += u; s2 += uu; s3 += uu * u; s4 += uu * uu; q0 += q; q1 += q * u; q2 += q * uu;
    }
    const det = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s3 * s2) + s2 * (s1 * s3 - s2 * s2);
    if (Math.abs(det) > 1e-9) slope = (s0 * (q1 * s4 - s3 * q2) - q0 * (s1 * s4 - s3 * s2) + s2 * (s1 * q2 - q1 * s2)) / det / far;
  }
  const bySlope = Math.max(0, Math.min(1, slope / SLOW_SLACK));
  return { keep: byRest * bySlope, rest, step, slope };
}

/**
 * A pencil's letting go is heard of late: its last move can be a few frames old when the page hears that it has left
 * the glass, and by releaseKeep that is a hand that stood. So a pencil which releaseKeep leaves all but nothing runs
 * on all the same, at its speed over its last PEN_SPAN ms, where over those it still went the way of its stroke at
 * `runMin` px a ms or more (the other session's rule of Tue 8 Dec 2026, for his note of 13:55: "I'm controlling the
 * surface with my pencil right now. There should be some inertia").
 *
 * Not where it had stood PEN_LIFT ms or more since its last move: no lift is heard of that late, and that is a hand
 * which stopped, stood and let go. The rule came without this bound, and a pencil held still for half a second and
 * then lifted sent the figure off at the speed it had before it stopped (found Wed 9 Dec 2026: a check of this page
 * had failed since the rule came).
 *
 *   trail, from, up: as for releaseKeep.
 * → the index of the place the run's speed is to be taken from (to the last of the trail); -1: no run of this kind.
 */
export const PEN_LIFT = 100, PEN_SPAN = 35;
export function penThrowFrom(trail, from, up, runMin = 0) {
  const n = trail ? trail.length : 0;
  if (n < 2 || !(from >= 0) || from > n - 2) return -1;
  const when = (q) => (Number.isFinite(q.s) ? q.s : q.t), end = trail[n - 1], first = trail[from], tEnd = when(end);
  if (Number.isFinite(up) && up - tEnd >= PEN_LIFT) return -1;
  let w = n - 1;
  for (let i = n - 2; i >= 0 && tEnd - when(trail[i]) <= PEN_SPAN; i--) w = i;
  if (w === n - 1) w = n - 2;                                              // (places that come far apart: the one before the last)
  const dt = tEnd - when(trail[w]), dx = end.x - trail[w].x, dy = end.y - trail[w].y;
  if (!(dt >= 4) || Math.hypot(dx, dy) / dt < runMin) return -1;
  return (end.x - first.x) * dx + (end.y - first.y) * dy > 0 ? w : -1;
}
