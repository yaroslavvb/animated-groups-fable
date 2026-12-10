// wheel-tail.js — Trackpad momentum-tail detector: distinguishes continuing flick momentum from reversal or fresh push.

export const TAIL = Object.freeze({
  back: 8,         // px against the swipe that was taken: a new swipe, the other way
  rise: 2.5,       // the pace, of the lowest since the top: a new push
  grow: 1.8,       // ... and the step, of the smallest since
  step: 4,         // ... in steps of no less than this many px
  gapMin: 4,       // ms: a shorter wait between two events counts as this
  over: 3,         // the pace is taken over this many events
  live: 0.1,       // px a millisecond: a tail at this pace or more is still running
  late: 0.25,      // an event after a wait that carries this much of the tail's pace over the wait is the tail's own,
                   // late (a tail that fades by a twentieth an event has a third of its pace left, taken over 0.6 s)
});

/**
 * The tail of a swipe that was taken.
 *   begin(dir, t)   a swipe was taken toward dir (1: deltaX above zero; -1: below) at time t (ms)
 *   paused(dx, t, ms)  asked BEFORE told, of the same event: whether the stream had stopped before it, for `ms` or
 *                   more by the events' own times (and the event is not the tail's own, handed over late). Changes
 *                   nothing. Before any begin: true
 *   anew(dx, t)     the stream had stopped: this event is a new swipe's first. Returns true
 *   told(dx, t)     one more event across: its deltaX and its time. Returns whether a new swipe has shown itself
 *                   (and goes on saying so until the next begin)
 *   fresh()         the same, asked again
 *   carried()       what the new swipe has come to so far, in deltaX's own sign (0 until there is one)
 *   pace()          the pace of the last events, px a millisecond
 *   at()            the last event's time (the time given to begin, until there is one)
 */
export function createWheelTail(P = TAIL) {
  let dir = 0, lastT = -1e9, top = 0, low = Infinity, lowPx = Infinity, back = 0, fresh = false, carried = 0, pace = 0, last = [];
  return {
    begin(d, t) { dir = d < 0 ? -1 : 1; lastT = t; top = 0; low = Infinity; lowPx = Infinity; back = 0; fresh = false; carried = 0; pace = 0; last = []; },
    paused(dx, t, ms) {
      const gap = t - lastT;
      if (!dir) return true;
      if (!(gap >= ms)) return false;
      // (the tail's own, late: it was running, and this carries what its pace brings over the wait, the same way)
      return !(!fresh && dx * dir > 0 && pace >= P.live && Math.abs(dx) / gap >= P.late * pace);
    },
    anew(dx, t) { lastT = t; fresh = true; carried = Number.isFinite(dx) ? dx : 0; back = 0; last = []; pace = Math.abs(carried) / 16; return true; },
    told(dx, t) {
      if (!dir || !Number.isFinite(dx) || !dx) return fresh;
      const dt = Math.max(P.gapMin, t - lastT), px = Math.abs(dx);
      lastT = t;
      if (fresh) { carried += dx; pace = px / dt; return true; }
      if (dx * dir < 0) {
        // (the other way: a tail never turns)
        back += px; last = []; pace = px / dt;
        if (back >= P.back) { fresh = true; carried = -dir * back; }
        return fresh;
      }
      back = 0;
      last.push([px, dt]); if (last.length > P.over) last.shift();
      pace = last.reduce((a, e) => a + e[0], 0) / last.reduce((a, e) => a + e[1], 0);
      // (a push: the pace had come down, and rises again)
      if (px >= P.step && pace >= P.rise * low && px >= P.grow * lowPx) { fresh = true; carried = dx; return true; }
      if (pace > top) { top = pace; low = pace; lowPx = px; }                // (still gathering pace: one stroke)
      else { if (pace < low) low = pace; if (px < lowPx) lowPx = px; }
      return false;
    },
    fresh: () => fresh,
    carried: () => carried,
    pace: () => pace,
    at: () => lastT,
  };
}
