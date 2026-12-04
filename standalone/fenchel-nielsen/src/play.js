// play.js — motions the page plays by itself, as plain motions of the plane (page.js: goOn, stepPlay).
//
//   leadUpright(F, up)   how a line is brought upright through the middle of the picture, before the half-plane's
//                        slide that goes on: { F0, F1, h, turn, ms, frame(e), at(e), step(e0, e1) }
//   lapOf(at, len)       where a slide that has gone `at` along a closed line of length `len` stands in its lap

import { ORIGIN, apply, mul, inv, tx, ty, rot } from './hyp.js';

/** An angle, brought into (-pi, pi]. */
const wrap = (a) => { const w = Math.atan2(Math.sin(a), Math.cos(a)); return w <= -Math.PI ? Math.PI : w; };

/**
 * In the half-plane the slide that goes on is a zoom (his note of Fri 4 Dec 2026: "When I press play in the half
 * plane, there, it should be an interesting animation which goes down zooming in"). A slide along the upright line
 * through the middle is, in that chart, the picture growing out of the point of the rim under the middle, and
 * nothing else: so the closed line the page slides along is first brought there, in one eased motion, and then the
 * slide is the zoom. The eye goes down that upright line for ever, and after each length of the closed line the
 * picture is the one it was.
 *
 * F: a frame on the line (its place a point of the line, its heading along it). up: the direction, at the middle, that
 * the chart shows as straight up (the half-plane's point at infinity: chart.js, [sin A, cos A, 0] for the angle A).
 * The line is taken the way round that needs the smaller turn (it is the same line, and a slide along it either way
 * comes back to the picture after the same length).
 *
 * -> F0        the frame the lead sets out from: on the line, at the foot of the middle, heading the way chosen
 *    F1        the frame it ends on: at the middle, heading up (exactly: no product of the steps on the way)
 *    h, turn   how far the line is slid sideways to come through the middle, and by what angle it is turned
 *    ms        how long the lead takes; 0 if the line is upright through the middle already
 *    frame(e)  the line's frame when the part e (0 to 1) of the lead is made: slid by e h, turned by e turn
 *    at(e)     the motion of the picture from the start to there
 *    step(e0, e1)   the motion from the part e0 to the part e1 (e1 = 1: onto F1 itself)
 */
export function leadUpright(F, up) {
  const o = apply(inv(F), ORIGIN);                                         // (the middle as the frame sees it: the line is its x-axis)
  let F0 = mul(F, tx(Math.atanh(Math.max(-1 + 1e-16, Math.min(1 - 1e-16, o[0] / o[2])))));
  let h = Math.asinh(o[1]);
  const G = mul(F0, ty(h)), want = Math.atan2(up[1], up[0]);               // (G: that frame carried to the middle, straight across)
  let turn = wrap(want - Math.atan2(G[3], G[0]));
  if (Math.abs(turn) > Math.PI / 2) { F0 = mul(F0, rot(Math.PI)); h = -h; turn = wrap(turn - Math.PI); }
  const F1 = rot(want), F0i = inv(F0);
  const frame = (e) => (e >= 1 ? F1.slice() : mul(F0, mul(ty(e * h), rot(e * turn))));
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
