// wheel-tail.js — after a swipe of two fingers on a trackpad has been taken: what still comes of it, and the next
// swipe that begins in it.
//
// His note of Wed 9 Dec 2026, 10:56, of the catalog's boards on a computer: "The swipes for the catalog cards. The
// swipes only work if I'm, uh, on empty space and if I'm hovering. Uh, well, now it's working. Now it's not working.
// So the swipes are inconsistent. I just swiped right on my iPad, and then when I swiped l- left, it didn't respond,
// so that needs to be fixed".
//
// A swipe on a trackpad is a stream of wheel events, and the stream goes on after the swipe has been taken: the rest
// of the stroke, and then what the trackpad sends once the fingers have left, a flick's momentum, fading for a
// second and more. None of that is a second swipe, and the catalog waits it out (famous.js, lockWheel). Until this
// file it waited for the stream to stop, for 120 ms, and for 380 ms at the least: and fingers that come down again
// stop the momentum and begin their own stream within a few hundredths of a second, so the next swipe was read as
// more of the tail, and its own momentum after it. A gentle swipe fared no better: it is taken as its tail runs
// out, a second after the fingers left, which is about when the next one is made, inside the 380 ms. Measured in
// Chrome on the mini with a trackpad's own timing (tools/check.mjs, the section of this note): a swipe back 40 ms
// after the tail was stopped did nothing, wherever the tail was stopped (150 to 900 ms in), and of 28 such courses
// 13 went as meant. Whether a swipe answered depended on how long ago the last one was: "now it's working. Now it's
// not working".
//
// So the tail is read for what it is. One stroke and its momentum have one hump: the pace rises, then falls, and
// goes on falling. A new swipe shows in one of two ways:
//   - it goes the other way (a tail never turns): TAIL.back px against the swipe that was taken;
//   - it pushes: after the pace has come down from its top, it rises again, to TAIL.rise times the lowest it has
//     been since, in steps TAIL.grow times the smallest since and of TAIL.step px at least. (However slowly: two
//     fingers that begin to drag in the last of a tail are a push as well.)
// The pace is that of the last three events together (their px over their time), so that one slow event, as
// fingers that leave the trackpad make before the momentum sets in at the stroke's pace, is not a pace that came
// down. The pace and the step are both asked for: a browser that hands over two events as one doubles the step and
// not the pace, and a stream that stalls and catches up raises the pace and not the step. (A page that was busy
// for a tenth of a second is handed the events of that time as one, late: its px over its time are the tail's pace
// still.) And the crumbs at a tail's end, a pixel or two now and then, are under the least step however they bunch.
//
// And a tail that has stopped is over: the next event, whatever it is, is a new swipe's first (paused, anew). The
// stop is read off the events' own times, which a trackpad stamps whatever the page is doing, and not off a timer
// of the page's: a page that was busy for longer than its timer heard the timer first and the tail's waiting events
// after it, as a swipe. One thing looks like a stop and is none: the same busy page is handed the tail's events of
// that time as one, stamped with the last one's time. It is told by what it carries: the tail's own pace over the
// wait (TAIL.late of it or more, of a tail that was still running at TAIL.live), the same way.
//
// Pure: the catalog hands in each event's deltaX and time, and asks.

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
