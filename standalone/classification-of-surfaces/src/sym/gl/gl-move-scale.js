// gl-move-scale.js — the scale at which the disc's renderer (pattern-gl.js, change 8) draws a frame while the hand
// moves. Made truthful Sat 28 Nov 2026 (week 48). The rule of the evening before took the card's timer at its word, and
// on the Intel MacBook's UHD 630 the timer reads 1.35 to 2.8 times the work of a frame drawn once per display frame (the
// card idles at a low clock between them), so every pattern moved at 1/2 there, blurrier than before, while the work at
// 3/4 fits a frame many times over. Now:
//   - never below the old rule's scale (3/4 on a 2x screen, less on a very large canvas: what the renderer did before
//     Fri 27 Nov 2026) on the timer's word alone;
//   - lower, a step at a time and to 1/2 at most, only when frames are actually late inside a gesture: two of its last
//     ten intervals of requestAnimationFrame over 1.5 display intervals (the renderer counts the screen's frames itself
//     while the hand moves, so a hand that pauses is not a late frame);
//   - higher, up to full resolution, when the timer shows clear headroom: a gesture starts at the largest step whose
//     frame is foreseen within 80% of the budget (5 ms, or 30% of the frame interval if less), so a fast card (the
//     Apple M4) moves at full resolution and never sharpens when the hand rests;
//   - inside a gesture the scale only goes down (the timer may take it down to the old rule's scale, lateness below);
//   - without a timer (Safari, Firefox) the renderer keeps the old rule and does not ask this at all.
// Pure: fed the card's times (time), the screen's frame intervals (gap) and the renderer's frames (frame, rest), it
// answers with a scale. test/hyper-move-scale.test.js drives it with made-up cards and screens.

export const MOVE_BUDGET_MS = 5;                        // the card's time for a moving frame (or 30% of the frame interval)
export const MOVE_STEPS = [1, 0.875, 0.75, 0.625, 0.5]; // the scales a moving frame may be drawn at
export const LATE_MIN = 0.5;        // lateness takes a moving frame no lower than this (nor below the old rule's scale if that is lower)
export const LATE_GAP = 1.5;        // a frame interval over this many display intervals is a late frame
export const LATE_WINDOW = 10;      // ... and LATE_COUNT of them among the last LATE_WINDOW intervals of a gesture
export const LATE_COUNT = 2;        //     take the scale one step down
export const LATE_SETTLE = 3;       // intervals not counted after a change of scale (frames drawn at the old one are still
                                    // in the card's queue, and the new target is made); 1 at a gesture's start
const GAPS_KEPT = 40;               // the screen's last intervals, at rest and moving: its display interval
const EST_KEPT = 12;                // the last frames timed by the card

const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
const EPS = 1e-9;

/**
 * The scale chooser. timer: the card's timer is offered (else the renderer keeps the old rule and calls nothing here).
 * Returns { time, gap, frame, rest, reset, preview, info, inGesture, scale, resetHist, setTimer }.
 */
export function createMoveScale(timer = true) {
  const st = {
    timer: !!timer,
    scale: 1,             // the scale chosen last
    floor: 1,             // the old rule's scale for the canvas of the last moving frame
    inGesture: false,
    est: [],              // the last frames timed: { ms, px } (px: their share of a full frame's pixels)
    recent: [],           // this gesture's frames timed at the scale in use (ms)
    since: 0,             // moving frames since the scale last changed in this gesture
    budget: MOVE_BUDGET_MS,
    gaps: [],             // the screen's last frame intervals (ms)
    late: [],             // this gesture's last LATE_WINDOW counted intervals: true where late
    settle: 0,            // intervals still to pass before lateness is counted again
    hist: {},             // moving frames drawn at each scale (for the checks)
    drops: { timer: 0, late: 0 },      // steps down inside gestures, by the timer and by late frames (for the checks)
    lateSeen: 0,          // late intervals counted in gestures (for the checks)
    gestures: 0,
  };

  /** The display's interval in ms: the second smallest of the screen's last intervals (a late frame only lengthens
   *  one; a screen held at 30 frames a second shows 33 ms in all of them), 1000/60 before eight are in hand. */
  function vsync() {
    if (st.gaps.length < 8) return 1000 / 60;
    const s = st.gaps.slice().sort((a, b) => a - b);
    return Math.max(1000 / 240, s[1]);
  }

  /** A full-resolution frame's ms as foreseen from the last frames timed (each one's time over its share of the
   *  pixels; the middle one), or null before any. */
  function fullEstimate() {
    if (!st.est.length) return null;
    return median(st.est.map((e) => e.ms / Math.max(0.2, e.px)));
  }

  function budgetNow() {
    const hz = Math.max(60, 1000 / vsync());      // a screen slower than 60 Hz (or frames all late) does not raise the budget
    return Math.min(MOVE_BUDGET_MS, (0.3 * 1000) / hz);
  }

  /** The largest step whose frame is foreseen within 80% of the budget (the smallest step if none). */
  const fit = (tFull, budget) => MOVE_STEPS.find((s) => tFull * s * s <= 0.8 * budget) || MOVE_STEPS[MOVE_STEPS.length - 1];
  /** The step below s (the lowest bound lo if none is above it). */
  const below = (s, lo) => Math.max(lo, MOVE_STEPS.find((x) => x < s - EPS) ?? lo);

  /** The scale a gesture would start at now, on a canvas whose old-rule scale is `legacy` (no state changes). */
  function startScale(legacy, budget) {
    const t = fullEstimate();
    return t === null ? legacy : Math.max(fit(t, budget), legacy);
  }

  const api = {
    /** A frame timed by the card: ms, px (its share of a full frame's pixels), drawn while the hand moved, at scale. */
    time(ms, px, interactive, scale) {
      if (!(Number.isFinite(ms) && ms > 0)) return;
      st.est.push({ ms, px: px > 0 ? px : 1 });
      if (st.est.length > EST_KEPT) st.est.shift();
      if (interactive && st.inGesture && Math.abs(scale - st.scale) < EPS) st.recent.push(ms);
    },

    /** An interval between two of the screen's frames (ms, requestAnimationFrame's own clock). */
    gap(dt) {
      if (!(Number.isFinite(dt) && dt > 0)) return;
      if (dt < 100) { st.gaps.push(dt); if (st.gaps.length > GAPS_KEPT) st.gaps.shift(); }
      if (!st.inGesture) return;
      if (st.settle > 0) { st.settle--; return; }
      const late = dt > LATE_GAP * vsync();
      if (late) st.lateSeen++;
      st.late.push(late);
      if (st.late.length > LATE_WINDOW) st.late.shift();
    },

    /** The scale of a frame drawn while the hand moves, on a canvas whose old-rule scale is `legacy`. */
    frame(legacy) {
      st.floor = legacy;
      st.budget = budgetNow();
      const lo = Math.min(LATE_MIN, legacy);
      if (!st.inGesture) {
        st.inGesture = true;
        st.gestures++;
        st.recent = [];
        st.since = 0;
        st.late = [];
        st.settle = 1;      // the first interval holds the first moving frame's own setting up (its target is made)
        st.scale = startScale(legacy, st.budget);
      } else {
        st.since++;
        if (st.late.filter(Boolean).length >= LATE_COUNT && st.scale > lo + EPS) {
          // frames came late: a step down, to LATE_MIN at most
          st.scale = below(st.scale, lo);
          st.drops.late++;
          st.late = []; st.settle = LATE_SETTLE; st.recent = []; st.since = 0;
        } else if (st.since >= 6 && st.recent.length >= 5 && st.scale > legacy + EPS) {
          // the timer: over the budget, a step or more down, never below the old rule's scale on its word alone
          const mid = median(st.recent.slice(-5));
          if (mid > st.budget) {
            const next = Math.max(legacy, Math.min(below(st.scale, lo), fit(mid / (st.scale * st.scale), st.budget)));
            if (next < st.scale - EPS) {
              st.scale = next;
              st.drops.timer++;
              st.late = []; st.settle = LATE_SETTLE;
            }
            st.recent = []; st.since = 0;
          }
        }
      }
      st.hist[st.scale] = (st.hist[st.scale] || 0) + 1;
      return st.scale;
    },

    /** A frame drawn at rest: the gesture is over. */
    rest() { st.inGesture = false; },

    /** Another pattern: its cost is its own (the screen's intervals are kept). */
    reset() { st.est = []; st.inGesture = false; st.recent = []; st.late = []; },

    /** The scale the next gesture would start at on a canvas whose old-rule scale is `legacy`, nothing changed. */
    preview(legacy) { return startScale(legacy, budgetNow()); },

    setTimer(on) { st.timer = !!on; st.est = []; },
    inGesture: () => st.inGesture,
    scale: () => st.scale,
    resetHist() { st.hist = {}; st.drops = { timer: 0, late: 0 }; st.lateSeen = 0; st.gestures = 0; },

    /** For the checks: by the timer or not, the scale chosen last, the old rule's scale (the floor), the budget, the
     *  display's interval, a full frame's ms as foreseen, moving frames per scale, steps down by cause, late intervals. */
    info: () => ({
      timer: st.timer, scale: st.scale, floor: +st.floor.toFixed(3), budget: +st.budget.toFixed(2), vsync: +vsync().toFixed(2),
      full: fullEstimate(), hist: { ...st.hist }, drops: { ...st.drops }, late: st.lateSeen, gestures: st.gestures,
    }),
  };
  return api;
}
