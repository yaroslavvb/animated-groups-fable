// Play's path: how fast, which way, and (on a wallpaper) along which closed line the pattern slides on. Pure.
//
// His note of Sun 6 Dec 2026, 18:41: "If somebody finds a good animation, they should be able to share it. And
// actually for the play, maybe add another interface, maybe like double click on the play button or long hold or
// something that's not obvious, which allows me to specify the play trajectory ... It should be encoded in the URL."
//
// A path is { rate, dir }.
//   rate  the pace as a multiple of the page's own, 0.25 to 16; negative: the other way along the same line.
//   dir   on a wallpaper, the way the pattern goes on the screen, in degrees counter-clockwise from "to the right";
//         null: the page's own choice (the shortest closed line). Play takes the closed line whose direction is the
//         nearest to it, so the slide still comes round.
// In the address: rate=1.5 and dir=40, each only when it is not the page's own.

export const PATH = { min: 0.25, max: 16, detent: 0.07, hold: 500 };
export const PATH0 = Object.freeze({ rate: 1, dir: null });

const r2 = (x) => Math.round(x * 100) / 100;

/** Any input made a path: the pace within its bounds, never 0; the direction a whole degree in [0, 360), or null. */
export function normPath(p) {
  let rate = p && Number.isFinite(Number(p.rate)) && Number(p.rate) !== 0 ? Number(p.rate) : 1;
  rate = r2(Math.sign(rate) * Math.min(PATH.max, Math.max(PATH.min, Math.abs(rate))));
  const d = p && p.dir !== null && p.dir !== undefined && p.dir !== '' && Number.isFinite(Number(p.dir)) ? Number(p.dir) : null;
  return { rate, dir: d === null ? null : ((Math.round(d) % 360) + 360) % 360 };
}

export const isOwnPath = (p) => !p || (p.rate === 1 && p.dir === null);

/** The path's words in an address: none for the page's own. */
export function pathTokens(p) {
  const out = [];
  if (p && p.rate !== 1) out.push('rate=' + p.rate);
  if (p && p.dir !== null) out.push('dir=' + p.dir);
  return out;
}

/** The path an address names (get: a name → its value or null). */
export const pathOf = (get) => normPath({ rate: get('rate'), dir: get('dir') });

/**
 * The pace slider: every half of its unit doubles the pace. It runs from -1, a quarter of the page's pace, to 2,
 * sixteen times it, with the page's own at 0, held there over a stretch.
 *
 * His note of Wed 9 Dec 2026, 13:41: "when I do the long press on play, it lets me control the speed ... Right now,
 * it's maximum times four. Make it maximum times sixteen." The slider's scale is as it was (four times is still at
 * 1, and an address's rate= means what it meant); its track goes on from there to 2.
 */
export const RATE_SLIDER = Object.freeze({ min: Math.log2(PATH.min) / 2, max: Math.log2(PATH.max) / 2 });
export function rateOfSlider(x) {
  const u = Math.min(RATE_SLIDER.max, Math.max(RATE_SLIDER.min, Number(x) || 0));
  return Math.abs(u) < PATH.detent ? 1 : r2(2 ** (2 * u));
}
export const sliderOfRate = (rate) => Math.min(RATE_SLIDER.max, Math.max(RATE_SLIDER.min, Math.log2(Math.abs(rate) || 1) / 2));

/**
 * What a path may set for the picture in front. ctx: { kind: 'H' | 'E' | 'S', uhp, rosette, frieze }.
 * The half-plane's slide is the chart's own zoom along an upright line, and a rosette turns about its one point:
 * neither is turned round here. A direction is a wallpaper's.
 */
export function pathCan(ctx) {
  const ok = !!ctx && (ctx.kind === 'H' || ctx.kind === 'E' || ctx.kind === 'S');
  return { rate: ok, reverse: ok && !(ctx.kind === 'H' && ctx.uhp) && !ctx.rosette, dir: ok && ctx.kind === 'E' && !ctx.rosette && !ctx.frieze };
}

const angOf = (t) => (((Math.atan2(t[1], t[0]) * 180) / Math.PI) % 360 + 360) % 360;
const apart = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/** Of the closed lines' directions (dirs: [{ t: [x, y] of length 1, len }]), the one nearest the asked angle; of equals, the shortest. */
export function pickDir(dirs, deg) {
  let best = null;
  for (const d of dirs || []) {
    const off = apart(angOf(d.t), deg);
    if (!best || off < best.off - 1e-6 || (off < best.off + 1e-6 && d.len < best.len)) best = { off, t: d.t, len: d.len };
  }
  return best;
}

/** The angles a dial may stand at, in whole degrees, in order, each once. */
export function dirTicks(dirs) {
  return [...new Set((dirs || []).map((d) => Math.round(angOf(d.t)) % 360))].sort((a, b) => a - b);
}

/**
 * The line Play takes, as the path has it. line: what the page chose ({ F, Fi, len } on a hyperbolic surface,
 * { t, len } on a flat one, { axis, len } on a sphere, with spin or pan). Returns a line of its own; the one given is
 * not changed.
 *   The other way, on a hyperbolic surface: the frame turned by a half turn about its own point, so that a step
 *   along it is the step back along the same line.
 */
export function applyPath(line, path, ctx) {
  if (!line || isOwnPath(path)) return line;
  const can = pathCan(ctx);
  let out = line;
  if (can.dir && path.dir !== null && line.t && !line.spin && !line.pan) {
    const pick = pickDir(ctx.dirs, path.dir);
    if (pick) out = { ...out, t: [pick.t[0], pick.t[1]], len: pick.len };
  }
  if (can.reverse && path.rate < 0) {
    if (out.F && out.Fi) {
      const F = out.F.slice(), Fi = out.Fi.slice();
      for (let i = 0; i < 3; i++) { F[i * 3] = -F[i * 3] + 0; F[i * 3 + 1] = -F[i * 3 + 1] + 0; }
      for (let j = 0; j < 3; j++) { Fi[j] = -Fi[j] + 0; Fi[3 + j] = -Fi[3 + j] + 0; }
      out = { ...out, F, Fi };
    } else if (out.axis) out = { ...out, axis: out.axis.map((v) => -v + 0) };
    else if (out.t) out = { ...out, t: out.t.map((v) => -v + 0) };
  }
  return out;
}
