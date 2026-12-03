// skips.js — what becomes of a pane's frames when display refreshes are skipped, and what a still eye is left with.
//
// His ask (Wed 2 Dec 2026): "Extend this analysis to come up with a good way of dealing with frame skips, so suppose
// there's some I'm not in sync and there's some frame sync skips, develop a strategy and give me a way to visualize
// it. That uses the approximate time aliasing or other tricks to make frame skips less visually jarring."
//
// Time is counted in display refreshes (ticks). Two things can go wrong at a refresh, and they differ in what the
// page knows:
//
//   the page   gets no turn (its callback comes late): nothing new is handed over, and at its next turn the page
//              sees that more than one refresh has gone by;
//   the screen passes a refresh over: the page drew and handed its frame over on time, and the old picture is shown
//              once more. The page is not told. (Measured on the M5 with a second screen redrawing: one refresh in
//              five, all of one parity: docs/reports/120hz-shown-frames-report.html.)
//
// A pane hands over a frame every `div` refreshes, on the refreshes of its `phase`. A frame stands for a stretch of
// the motion: it ends at q (the motion's clock, in refreshes) and its shutter was open for `span` refreshes before
// that (0: a sharp frame). Nothing here knows of WebGL or of the page: lab.js asks it what to draw, build.mjs draws
// the reading's figure from it, test/skips.test.js holds it to the numbers the reading gives.

export const EASE = 0.75;                 // 'ease': a quarter of what a pane is behind is made up at each frame
const FRESH = 6;                          // more frames than this without a turn is not a skip: the pane starts afresh

export const SCHEDULES = ['none', 'sec', 'few', 'many', 'burst', 'grid'];

function hash01(n) {
  let x = Math.imul(n | 0, 0x9E3779B1);
  x ^= x >>> 15; x = Math.imul(x, 0x85EBCA6B);
  x ^= x >>> 13; x = Math.imul(x, 0xC2B2AE35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
const mod = (a, n) => ((a % n) + n) % n;

/**
 * Is the refresh `tick` a skipped one? `hz`: the display's rate (a schedule is told in seconds).
 *   sec    one a second            few   4 in 100, at random        many   15 in 100, at random
 *   burst  three in a row, every second and a half
 *   grid   every other refresh at most, three in eight of those: 22 a second at 120 Hz, as measured on the M5
 *   eN     every Nth (for the checks)
 */
export function missedAt(schedule, tick, hz = 60) {
  if (!schedule || schedule === 'none') return false;
  if (/^e\d+$/.test(schedule)) { const n = +schedule.slice(1); return n > 1 && mod(tick, n) === n - 1; }
  const sec = Math.max(8, Math.round(hz));
  switch (schedule) {
    case 'sec': return mod(tick, sec) === sec - 1;
    case 'few': return hash01(tick) < 0.04;
    case 'many': return hash01(tick) < 0.15;
    case 'burst': return mod(tick, Math.round(1.5 * sec)) < 3;
    case 'grid': return (tick & 1) === 0 && hash01(tick) < 0.375;
    default: return false;
  }
}

export const newClock = () => ({ lastTick: -1e9, lag: 0, q: 0, started: false });
const gridIndex = (t, spec) => Math.floor((t - (spec.phase || 0)) / spec.div);

/**
 * A pane's turn at the refresh `tick`.
 *   spec      { div, phase, policy, span, open, shape, sharp, immune }
 *               policy  'catch': a frame shows where the motion is now, so after a skip it jumps;
 *                       'step':  a frame is one step on from the last, however late (never jumps; it falls behind,
 *                                and makes that up only by a frame that comes sooner than usual);
 *                       'ease':  as 'step', and a quarter of what it is behind is made up at each frame
 *               span    'fix':  the shutter is `open` frames long whatever happened;
 *                       'gap':  `open` times the stretch from the last frame to this one (pose to pose)
 *               sharp   no shutter at all;   immune  skips pass it by (the comparison)
 *   pageMiss  the page gets no turn at this refresh
 *   force     draw whether due or not (a setting changed)
 * Returns the frame handed over: { tick, q, span, shape, gap, moved, fresh, shown: -1, lost: false }, or null.
 */
export function paneTurn(pc, tick, spec, pageMiss = false, force = false) {
  const due = !pc.started || gridIndex(tick, spec) > gridIndex(pc.lastTick, spec);
  if (!due && !force) return null;
  if (pageMiss && !spec.immune) return null;
  const div = spec.div, gap = pc.started ? tick - pc.lastTick : div;
  const fresh = !pc.started || gap > FRESH * div;
  let lag = 0;
  if (!fresh) {
    if (spec.policy === 'step') lag = Math.max(0, pc.lag + gap - div);
    else if (spec.policy === 'ease') { lag = Math.max(0, (pc.lag + gap - div) * EASE); if (lag < 0.02) lag = 0; }
  }
  const q = tick - lag, moved = fresh ? div : Math.max(0, q - pc.q);
  const span = spec.sharp ? 0 : spec.open * (spec.span === 'gap' ? moved : div);
  pc.lag = lag; pc.q = q; pc.lastTick = tick; pc.started = true;
  return { tick, q, span, shape: spec.shape || 'box', policy: spec.policy || 'catch', gap, moved, fresh, shown: -1, lost: false };
}

/**
 * The screen at the refresh `tick`: unless it passes the refresh over, it takes the pane's newest frame. A frame
 * still waiting when a newer one is taken is lost. Returns the frame that is new on the screen, or null.
 */
export function screenTurn(log, tick, screenMiss = false) {
  if (screenMiss || !log.length) return null;
  const e = log[log.length - 1];
  if (e.shown >= 0) return null;
  e.shown = tick;
  for (let i = log.length - 2; i >= 0 && log[i].shown < 0; i--) log[i].lost = true;
  return e;
}

/** The frames that reached the screen, oldest first, each with the refreshes [from, to) it stood for. */
export function shownOf(log, now) {
  const out = [];
  for (const e of log) if (e.shown >= 0) out.push({ q: e.q, span: e.span, shape: e.shape, from: e.shown, to: now + 1, tick: e.tick, n: e.n || 0 });
  for (let i = 0; i + 1 < out.length; i++) out[i].to = out[i + 1].from;
  return out;
}

/**
 * What a still eye was shown of each stretch of the path between the clock's lo and hi, `per` samples a refresh:
 * E = 1 is the even smear of a whole-frame shutter with nothing skipped. Sharp frames are spikes: { q, w } with w
 * the frames each stood for.
 */
export function exposure(shown, lo, hi, per, div) {
  const n = Math.max(1, Math.round((hi - lo) * per)), E = new Float32Array(n), spikes = [];
  for (const f of shown) {
    const stood = (f.to - f.from) / div;
    if (!(f.span > 0)) { if (f.q > lo && f.q <= hi) spikes.push({ q: f.q, w: stood }); continue; }
    const a = f.q - f.span, dens = div / f.span;
    for (let i = Math.max(0, Math.floor((a - lo) * per)); i < n; i++) {
      const p = lo + (i + 0.5) / per;
      if (p > f.q) break;
      if (p <= a) continue;
      const u = (p - a) / f.span;
      E[i] += stood * dens * (f.shape === 'tent' ? 2 * (1 - Math.abs(2 * u - 1)) : 1);
    }
  }
  return { E, spikes };
}

/**
 * Three numbers for a run of shown frames, all in frames of the pane:
 *   gap    the widest stretch of the path that no frame covered (sharp frames: how far apart two copies came)
 *   hold   the longest one picture stood
 *   jump   the largest step from one picture to the next
 */
export function measures(shown, div) {
  let gap = 0, hold = 0, jump = 0;
  for (let i = 1; i < shown.length; i++) {
    const a = shown[i - 1], b = shown[i];
    gap = Math.max(gap, b.q - (b.span || 0) - a.q);
    jump = Math.max(jump, b.q - a.q);
    hold = Math.max(hold, a.to - a.from);
  }
  return { gap: gap / div, hold: hold / div, jump: jump / div };
}

/** A pane run alone for `ticks` refreshes (the reading's figure, and the tests). page(t), screen(t): is refresh t skipped. */
export function simulate(spec, { ticks = 24, from = 0, page = () => false, screen = () => false } = {}) {
  const pc = newClock(), log = [];
  let n = 0;
  for (let t = from; t < from + ticks; t++) {
    const e = paneTurn(pc, t, spec, page(t));
    if (e) { e.n = n++; log.push(e); }
    screenTurn(log, t, screen(t) && !spec.immune);
  }
  const now = from + ticks - 1;
  return { log, shown: shownOf(log, now), lag: pc.lag, now };
}
