// play-line.js — Selects the least-cost upright closed geodesic in the upper half-plane (avoiding deep cusps and excess length).

import { ORIGIN, mcross, footOn, frameAt } from './hyp.js';
import { linesOf, cuspReach } from './weave.js';
import { leadUpright } from './play.js';

export const UPRIGHT = {
  TURN: 3,           // a radian of turn costs as much as this many units of slide
  FINE: 0.3,         // a lead that costs no more is taken from the weave's own lines
  COARSE: 0.75,      // one that costs more, after the wider look, is looked for wider yet
  WIDE: 3.2,         // the wider look: classes up to this many times the shortest,
  LONG: 5,           //   and at least this long
  WIDER: 4.5,        // the look wider yet,
  LONGER: 7,         //   likewise
  NEAR: 3.2,         // the weave's own lines are tried within this of the middle (as the disc's slide does),
  NEAR_WIDE: 1.5,    //   the wider looks' within this: a line further off costs more than one of those
  DEEP: 1.5,         // no line that climbs a cusp deeper than this (model.js, cuspDepth; the page's limit is 2)
  LEN_MAX: 12,       // nor one longer than this (a glide's line counts twice its class's length)
  STILL: 1e-6,       // a lead that costs less is none: the line stands upright through the middle already
};

/**
 * A frame on the line of unit normal n: at the foot of the middle on it, heading the way the pattern will go (to
 * the left of the picture; a line that runs straight up and down: up).
 */
export function frameOn(n) {
  const foot = footOn(ORIGIN, n);
  let T = mcross(foot, n);
  if (T[0] > 1e-9 || (Math.abs(T[0]) <= 1e-9 && T[1] < 0)) T = [-T[0], -T[1], -T[2]];
  return frameAt(foot, T);
}

/** What a lead costs the eye: its turn on the screen, weighed, and how far the line's foot is from the middle. */
export function leadCost(L) { return UPRIGHT.TURN * Math.abs(L.turn) + Math.abs(L.h); }

/**
 * Of the lines given, the one whose lead costs least; of two that cost the same, the shorter.
 * cands: [{ F, len }], F a frame on the line (its place a point of the line, its heading along it), len its length.
 * up: the direction, at the middle, that the chart shows as straight up.
 * -> { F, len, lead, cost, reach }, or null where there is none (a line with no length is none). reach: the line's
 * own, where it says one (candidates).
 */
export function leastLead(cands, up) {
  let best = null;
  for (const c of cands || []) {
    if (!c || !c.F || !(c.len > 0)) continue;
    const lead = leadUpright(c.F, up), cost = leadCost(lead);
    if (!Number.isFinite(cost)) continue;
    if (!best || cost < best.cost - 1e-9 || (cost <= best.cost + 1e-9 && c.len < best.len - 1e-9)) best = { F: c.F, len: c.len, lead, cost, reach: c.reach };
  }
  return best;
}

/**
 * The lines of a weave that pass within R of the middle, as leastLead takes them: [{ F, len, reach }]. (Along a
 * line the pattern is slid along and turned over by, a glide's, the picture is itself again after twice the
 * length.) reach: how deep the line climbs a cusp (weave.js, cuspReach).
 * deep, lenMax: lines that climb a cusp deeper, or are longer, are left out (Infinity: none is).
 */
export function candidates(model, W, tiles, R, deep = UPRIGHT.DEEP, lenMax = UPRIGHT.LEN_MAX) {
  if (!W || !W.classes || !W.classes.length) return [];
  const out = [], reach = cuspReach(model, W);
  for (const l of linesOf(model, W, tiles, R)) {
    const c = W.classes[l.k];
    if (!c || !l.n) continue;
    const len = c.glide ? 2 * c.len : c.len;
    if (reach[l.k] > deep || len > lenMax) continue;
    out.push({ F: frameOn(l.n), len, reach: reach[l.k] });
  }
  return out;
}

/**
 * The closed line the half-plane's Play takes: the one that needs the least to come upright through the middle.
 * W: the weave the page shows, or the looser one where the surface has no simple closed line (page.js, goLine).
 * tiles: the tiles of the picture (pattern.js, scene). up: the chart's up at the middle.
 * wider(cut, kept): a weave of every class, simple or not, up to `cut` times the shortest. It is asked to make one
 * only where the lines so far need much. Where they do not it is asked with `kept` for one it has made before for
 * this surface (null if it has none), and of that one only a line that stands upright through the middle already
 * is taken (a lead that costs less than STILL): the line Play slid along last, found again while it stands there,
 * so that Play, stopped and set going again, makes no second lead. Any other picture gets the line it would get
 * had nothing been asked before. Without `wider` the weave's own lines are all there is.
 * -> { F, len, lead, cost, reach, look }, or null. look: 0 the weave's own lines, 1 the wider look, 2 the look
 * wider yet, -1 a line that climbs a cusp too deep or is too long, taken because there was no other.
 */
export function uprightLine(model, W, tiles, up, wider = null) {
  let best = leastLead(candidates(model, W, tiles, UPRIGHT.NEAR), up);
  if (best) best.look = 0;
  const looks = [[UPRIGHT.FINE, UPRIGHT.WIDE, UPRIGHT.LONG], [UPRIGHT.COARSE, UPRIGHT.WIDER, UPRIGHT.LONGER]];
  for (let i = 0; i < looks.length && wider && W && W.lmin > 0; i++) {
    const [enough, times, long] = looks[i], kept = !!best && best.cost <= enough;
    const Ww = wider(Math.max(times, long / W.lmin), kept);
    const b2 = Ww && Ww.lmin > 0 ? leastLead(candidates(model, Ww, tiles, UPRIGHT.NEAR_WIDE), up) : null;
    if (b2 && (!best || b2.cost < best.cost - 1e-9) && (!kept || b2.cost < UPRIGHT.STILL)) { best = b2; best.look = i + 1; }
  }
  if (!best) { best = leastLead(candidates(model, W, tiles, UPRIGHT.NEAR, Infinity, Infinity), up); if (best) best.look = -1; }
  return best;
}
