// card-display.js — PQRS kernel fields: the Twist each card SHOWS (its thumb and its number), made from the state's own
// numbers. Pure: no DOM (page.js paints it). Verification round 2, Sun 29 Nov 2026; his rules "NOTHING may change when I
// switch between sliders, the only change will be when I'm actually moving the slider" and "no sudden jumps".
//
//   const D = createCardDisplay({ reduced });
//   D.paint(cards, state, t, { cold })  -> per card (the fixed order) { rep, n, shown, gliding }
//   D.valueAt(i, own, active)            the number a drag or a key of card i starts from (its chart's, no glide)
//   D.nOf(i, own, active)                the chart's shift n: a slider's value v asks for the Twist v - n
//
// A card's own Twist is a point of a circle (+1/2 and -1/2 are one Twist), and its slider a segment. Three things are
// shown as they are, and only these three move a thumb otherwise than with its number:
//
// 1. A TWIN EXCHANGE. Where the cut's Twist passes 0 or +-1/2, an inactive card's loop may give way to its twin (the
//    other loop of its partition, equally long there; region.js carry counts it in state.ex): its Length goes on
//    through a cusp, its Twist becomes another number (3333: +1/4 -> -1/4). The thumb then GLIDES from where it is to
//    the new number in GLIDE_MS (a cosine ease of an offset that decays while the number goes on moving: the thumb
//    follows its number and catches up), and only then. Every other change of a card's Twist, however fast, is the same
//    loop moving and is shown exactly (round 1 glided at any change over 0.05 turn a frame, and a brisk drag left the
//    other cards' thumbs standing still, up to 0.37 turn behind their numbers, for 0.2 s after the hand stopped:
//    verify/revisual-1 inactive-card-twist-lags, verify/rejumps-1 C). An exchange to a twin next to the thumb across
//    the ends (within SEAM on the circle) is shown as a wrap is (3).
// 2. A PRESS CHANGES NOTHING. A glide under way goes on under a press, a key or the Play button (round 1 ended it there:
//    the thumb leapt 85 css px at a press, verify/rejumps-1 A), and a drag or a key starts from the card's own number
//    (round 1's keys started from the gliding thumb: 0.45 turn at an ArrowRight, both panes, verify/rejumps-1 B).
// 3. THE ENDS. A thumb keeps the end it came from while its card's Twist is within BAND past it (the chart own + n,
//    n = +-1, its number written past the half: "+0.503"); further on it is shown at the other end at once (a wrap, as
//    Play's own). So an inactive card whose Twist grazes +-1/2 (2345 after a flick: by 2e-5, twice a turn in Play)
//    no longer flashes its thumb across the whole slider and back (verify/rejumps-1 I). The cut never starts such a
//    chart (its Twist is the slider's own), but keeps one it had when it was pressed; dragged on from there, the page
//    writes the state from the other end (region.js otherEnd) and the thumb moves on from the end it is shown at.

import { keyOf } from '../../pqrs-pillows/src/state.js';
import { exchanges } from './region.js';

export const GLIDE_MS = 220, SEAM = 0.05, BAND = 0.005;

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const wrapT = (x) => x - Math.round(x);
const easeCos = (u) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(u, 0, 1));

export function createCardDisplay(o = {}) {
  const glideMs = o.glideMs || GLIDE_MS, seam = o.seam || SEAM, band = o.band || BAND;
  const reduced = typeof o.reduced === 'function' ? o.reduced : () => false;
  const disp = [];            // per card: { rep (own + n), n, shown, off (the glide's offset at t0), t0 }
  let base = null;            // { cut, k, ex } of the state painted last

  /** The chart's shift for a card's own Twist: continuity on the circle with the last one shown, within band of an end. */
  function chart(own, d, open) {
    if (!d || !Number.isFinite(own)) return 0;
    let n = open ? Math.round(d.rep - own) : d.n;
    if (!(n === 1 || n === -1)) return 0;
    return Math.abs(own + n) <= 0.5 + band ? n : 0;
  }

  function paint(cards, st, t, { cold = false } = {}) {
    if (cold) { disp.length = 0; base = null; }
    const cut = keyOf(st), ex = exchanges(st), same = !!base && base.cut === cut && base.k === st.k;
    const out = cards.map((c, i) => {
      const own = c.tw;
      let d = disp[i];
      if (!d || !Number.isFinite(d.rep)) d = disp[i] = { rep: own, n: 0, shown: own, off: 0, t0: 0 };
      if (same && !c.active && ex[i] !== base.ex[i]) {
        // the card's loop gave way to its twin: the thumb glides from where it is, unless the twin is next to it across
        // the ends (shown as a wrap)
        const across = Math.abs(own - d.shown) > 0.5 && Math.abs(wrapT(own - d.shown)) < seam;
        if (across) { d.n = chart(own, { rep: d.shown, n: 0 }, true); d.off = 0; }
        else { d.n = 0; d.off = reduced() ? 0 : d.shown - own; d.t0 = t; }
      } else d.n = chart(own, d, !c.active);
      d.rep = own + d.n;
      let shown = d.rep;
      if (d.off) {
        const u = (t - d.t0) / glideMs;
        if (u < 1 && !reduced()) shown = d.rep + d.off * (1 - easeCos(u));
        else d.off = 0;
      }
      // a thumb never goes past an end of its slider but where its own chart is (3)
      d.shown = clamp(shown, Math.min(-0.5, d.rep), Math.max(0.5, d.rep));
      return { rep: d.rep, n: d.n, shown: d.shown, gliding: !!d.off };
    });
    base = { cut, k: st.k, ex: ex.slice() };
    return out;
  }

  return {
    paint,
    valueAt: (i, own, active) => own + chart(own, disp[i], !active),
    nOf: (i, own, active) => chart(own, disp[i], !active),
    reset() { disp.length = 0; base = null; },
    /** For checks: what each card shows, its chart and its glide. */
    read: () => disp.map((d) => ({ ...d })),
  };
}
