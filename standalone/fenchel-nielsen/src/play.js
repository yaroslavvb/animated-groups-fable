// play.js — Pure hyperbolic Play helpers: leadUpright (pan/zoom + minimal turn onto UHP upright axis) and lapOf.

import { ORIGIN, apply, mul, inv, tx, ty, rot, mdot, tangentToward, frameAt } from './hyp.js';

/** An angle, brought into (-pi, pi]. */
const wrap = (a) => { const w = Math.atan2(Math.sin(a), Math.cos(a)); return w <= -Math.PI ? Math.PI : w; };

/** Bring frame F upright through origin along `up` via screen pan/zoom plus minimal rotation `turn`. */
export function leadUpright(F, up) {
  const o = apply(inv(F), ORIGIN);                                         // (the middle as the frame sees it: the line is its x-axis)
  let F0 = mul(F, tx(Math.atanh(Math.max(-1 + 1e-16, Math.min(1 - 1e-16, o[0] / o[2])))));
  let h = Math.asinh(o[1]);
  const top = [up[0], up[1], 1], want = Math.atan2(up[1], up[0]);          // (top: the half-plane's point at infinity)
  // (the screen's upright at the foot: the way to that point. turn: the angle from the line's heading to it)
  const v = tangentToward([F0[2], F0[5], F0[8]], top);
  let turn = Math.atan2(mdot(v, [F0[1], F0[4], F0[7]]), mdot(v, [F0[0], F0[3], F0[6]]));
  if (Math.abs(turn) > Math.PI / 2) { F0 = mul(F0, rot(Math.PI)); h = -h; turn = wrap(turn - Math.PI); }
  const F1 = rot(want), F0i = inv(F0);
  const frame = (e) => {
    if (e >= 1) return F1.slice();
    if (!(e > 0)) return F0.slice();
    const Q = mul(F0, ty(e * h)), q = [Q[2], Q[5], Q[8]];                  // (the foot, the part e of the way to the middle)
    return mul(frameAt(q, tangentToward(q, top)), rot(-(1 - e) * turn));
  };
  const still = Math.abs(h) < 1e-9 && Math.abs(turn) < 1e-9;
  return {
    F0, F1, h, turn,
    ms: still ? 0 : Math.min(1500, 360 + 520 * (Math.abs(turn) / (Math.PI / 2)) + 200 * Math.min(3, Math.abs(h))),
    frame,
    at: (e) => mul(frame(e), F0i),
    step: (e0, e1) => mul(frame(e1), inv(frame(e0))),
  };
}

/**
 * A slide has gone `at` along a closed line of length `len` since it last stood where it set out: how many whole
 * lengths that is, and how far into the next it stands. { laps, into }, with 0 <= into < len.
 */
export function lapOf(at, len) {
  if (!(len > 0) || !(at >= 0) || !Number.isFinite(at)) return { laps: 0, into: at > 0 ? at : 0 };
  const laps = Math.floor(at / len), into = at - laps * len;
  // (a hair under a whole length, by rounding: that is the whole length)
  return into >= len ? { laps: laps + 1, into: 0 } : { laps, into: Math.max(0, into) };
}
