// geodesics.js — the Geodesics print: travellers that go straight.
//
// His note, Tue 8 Dec 2026, 22:40, typed in the session: "come up with an idea for another interesting parameterized
// pattern. Like Voronoi. Maybe it's animated, like things traveling in a surface appropriate grid or something, add
// it to the list of patterns. The idea is to have something that lets me understand how the surface behaves."
//
// THE IDEA. How a surface behaves is how its straight lines behave. So: from every feature of the surface travellers
// set out together, each along a geodesic, all at one speed, and at a steady beat more set out after them. Each
// lays a thread of ink that fades behind it.
//
//   - The travellers of one start stand on a circle about their point, and the circles of one start about two
//     neighbouring points meet on the line that is as far from one as from the other: the Voronoi wall. The grid is
//     the surface's own: the rays and the circles about its special points.
//   - Past the wall nothing stops them, and there the surface shows itself. Two neighbours stay side by side on a
//     flat surface, draw together on a sphere (what leaves a great circle squarely meets at its pole), and part
//     faster and faster on a hyperbolic one. A mirror sends them back, as a wall a ball. A cusp sends them down
//     side by side from one point at infinity. A handle's waist is drawn as a line with a comb on either side, and
//     a Twist slides one comb along the other.
//   - A traveller's place is a continuous function of every Length and Twist: nothing leaps while a slider moves
//     (tools/geodesics-sweep.mjs sweeps every slider of every pre-coded surface for that).
//   - What it is NOT: the same however the surface is cut. A point's star is the surface's own. A handle is drawn
//     by its waist as the page has cut it (as the Jets' two nozzles of a handle are), and the bare torus and the
//     bare sphere, which have no feature at all, by the Jets' own nozzles for them.
//
// THE RULE. Travellers set out from the features of the surface themselves, and from each in the one way that
// feature has:
//   a cone point of order n     from the point, evenly round it: in the surface's own corner of 2 pi / n there are
//                               ceil(TUNE.round / n) rays, so round every copy of the point in the pattern at least
//                               TUNE.round. The first stands TUNE.off of a gap from the frame's own axis, which runs
//                               to a neighbouring feature: a ray into a cone point has no way on.
//   a corner of order n         from the corner, evenly across its wedge between the two mirrors and as far from
//                               each as from one another: the mirrors make them even round the corner too
//   a line                      (a mirror with no corner, a crosscap, the cuff of a funnel, the waist of a handle,
//                               the edge of a frieze) square to the line and evenly along it, TUNE.comb of them. A
//                               cuff sends them both ways, into the surface and out along the flare; a handle's
//                               waist too, each side in the colour of that side's feature. And along the line
//                               itself, once round it each way: the line is seen, and what is square to it is
//                               seen to be.
//   a cusp                      down from its point at infinity, evenly across it: square to its horocycles, and
//                               begun TUNE.up above the horocycle of length 1. A corner at infinity the same,
//                               across its strip between the two mirrors.
//   what is left                (the bare torus and sphere, a rosette's dot) is no place to set out from. The Jets
//                               have nozzles for it that look into the surface (jets.js, jetNozzles): from each a
//                               fan of TUNE.fan rays, TUNE.spread wide in all.
// So the travellers of one start stand on the three kinds of curve a constant distance from something: circles
// about the points, the curves beside the lines, horocycles under the cusps.
// A traveller goes TUNE.reach radii of the disc that has its feature's share of the PATTERN: of the surface, an
// equal share each, and of a point of order n the n copies of it that meet there (2 n at a corner, 2 on a mirror).
// The star of a point of order 7 is larger than that of a point of order 2, as its cell in the pattern is.
//
// A traveller's place is worked out from where it set out, which way, and how far it has gone: P cosh s + T sinh s
// on a hyperbolic surface, P + s T on a flat one, P cos s + T sin s on a sphere. All that is carried from frame to
// frame is one number, the set's phase (stepRays).
//
// WHICH COPY. A feature's frame is one of its copies in the plane, and which one is the picture's business: after a
// step of a slider it may be another, turned about or mirrored. What is laid must not depend on it. So a point's
// rays are taken in the copy that heads home (buildRays, `same`), a line's comb stands evenly about the frame's own
// place and the line is travelled both ways, a crosscap's comb is even in number, a line's and a cusp's rays stand
// in the stretch of the line nearest the middle of the fluid's ground (a line that closes is the same place once
// round), and every ray of a hyperbolic surface begins on that ground.
//
// HOW IT IS DRAWN. By the fluid of the Jets print, standing still (RAY_ENGINE: no eddies, no seep, ink that
// fades): a traveller is a small disc of ink laid where it is, in its feature's colour, in every frame (ink alone,
// as a well of the Jets). The engine shows the surface's symmetry of whatever is laid, in
// every chart, and a zoom has its window. fluid-loop.js runs it as it runs the Jets, with this file's set in place
// of the jets'. What it costs the engine is counted in copies (rayPackets, rayPlan): two or three passes a frame.
//
// Pure: no DOM, no WebGL (test/geodesics.test.js).
//
//   buildRays(model, domain)       -> a set: { kind, key, radius, step, unit, rays: [{ index, fi, from, ink, P, T, reach }], jets: [], wells: [] }
//   stepRays(set, dt, domain)      the set's clock goes on (set.phase)
//   rayPackets(set, domain)        -> the ink of this frame: the travellers that are on their way, as packets
//   travellerPlace(set, ray, s)    -> where the ray's traveller stands that has gone s, in the fluid's own coordinates
//   rayPlace(set, ray, s)          -> the point s along the ray from its start
//   rayPlan(set, domain)           -> { gap, speed, most }: how the travellers come
//   travellersAt(set)              -> [{ ray, s, u, k }]: who is on the way, how far each has gone, and
//                                     how much of its way that is
//   RAY_TUNE, RAY_ENGINE

import { jetNozzles, jetFrames, jetRadius, cellAt, JET_INKS } from './jets.js';
import { pointSlots, permCode, mulPerm, invPerm } from './color-sym.js';
import { rippleStep, RIPPLES } from './prints.js';
import { sigText } from './model.js';
import { foldPoint, foldSpherePoint, nearbySplatCopies, nearbySplatCopiesS, MAX_SPLAT_COPIES, ROSETTE_RIM } from './fluid-domain.js';
import { mul, apply, rot, horo } from './hyp.js';

const TAU = 2 * Math.PI;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const wrap01 = (x) => { const r = x - Math.floor(x); return r >= 1 || r < 0 ? 0 : r; };

/**
 * The numbers of the print.
 *   round    rays round a point of the pattern, at least
 *   off      where the first of a cone point's rays stands, as a part of the gap between two (0: on the frame's axis)
 *   comb     rays along a line, on each side of it that has them; and across a cusp
 *   up       how far above its horocycle of length 1 a cusp's travellers begin; and `slim`: how wide they are
 *            there, of their full width (they come to that as they reach that horocycle)
 *   fan      rays of a nozzle that stands for a feature that is neither point nor line; spread: the fan's whole
 *            angle, radians
 *   reach    how far a traveller goes, in radii of the disc that has its feature's share of the pattern; the last
 *            `tail` of its way it thins to nothing
 *   speed    how far a traveller goes in a second, and `gap` how far behind one traveller of a ray the next one
 *            comes: both in the surface's own unit, which is the mean of those radii (wider apart where the
 *            engine cannot take so many: the rays keep their length, and the travellers come less often)
 *   head     the radius of a traveller's disc of ink, in nozzle radii (jets.js, jetRadius); and `grid`: in cells of
 *            the ink's grid at its finest, at least (a disc under a cell wide flickers)
 *   most     travellers at once at most. What the engine is handed in a frame is counted too: `packets` at most
 *            (its queue holds 64, and it lays twelve in a pass); and on a flat surface, where it lays a packet
 *            once for every symmetry it carries, twelve at most, `flat` of those in all.
 */
export const RAY_TUNE = {
  round: 6,
  off: 0.31,
  comb: 5,
  up: 1.6,
  slim: 0.3,
  fan: 3,
  spread: 0.6,
  reach: 2.0,
  tail: 0.35,
  speed: 0.4,
  gap: 0.5,
  head: 0.55,
  grid: 1.3,
  most: 110,
  flat: 240,
  packets: 44,
};

/** The fluid stands still under the travellers: no eddies of its own, no seep, and the ink fades (half of it in a second). */
export const RAY_ENGINE = { velFade: 0.9, dyeFade: 0.9885, curl: 0, viscosity: 0.5, seep: 0, seepCap: 0.1, seepReach: 2, dyeOnly: true };

/** One step along a frame's heading, in each geometry (a frame's columns: its heading, its left, its place). */
const STEP = {
  H: (d) => { const c = Math.cosh(d), sh = Math.sinh(d); return [c, 0, sh, 0, 1, 0, sh, 0, c]; },
  E: (d) => [1, 0, d, 0, 1, 0, 0, 0, 1],
  S: (d) => { const c = Math.cos(d), sn = Math.sin(d); return [c, 0, sn, 0, 1, 0, -sn, 0, c]; },
};
/**
 * How many steps a place may take to come home to the fluid's ground (fluid-domain.js, foldPoint, takes 48
 * unasked). A place on a corner of the ground, as a cone point is, may be turned about it until the steps run out:
 * every turn is the surface's own, and where it stops is as good a home as any.
 */
const FOLDS = 96;
/** The radius of the disc that has `own` times the area of the disc of radius r0. */
function radiusOf(K, r0, own) {
  if (K === 'H') return Math.acosh(1 + own * (Math.cosh(r0) - 1));
  if (K === 'S') return Math.acos(Math.max(-1, 1 - own * (1 - Math.cos(Math.min(Math.PI, r0)))));
  return Math.sqrt(own) * r0;
}

/** The ray that leaves the frame F at the angle alpha from its axis: where from, and which way (a unit tangent). */
function rayOf(F, alpha) {
  const c = Math.cos(alpha), s = Math.sin(alpha);
  return { P: [F[2], F[5], F[8]], T: [c * F[0] + s * F[1], c * F[3] + s * F[4], c * F[6] + s * F[7]] };
}

/**
 * The rays of a surface: from each cone point and corner evenly round it, from each line square to it, from each
 * cusp down from its point at infinity, and from a nozzle of what is left a fan. `sc`: jets.js's scene, where the
 * caller has one. `prev`: the set these rays take the place of, where there is one (the same surface under a
 * slider): what it knew of the surface's corners is kept. Each ray: { index, fi, kind, from, ink, P, T, reach },
 * `reach` how far its travellers go.
 */
export function buildRays(model, domain, sc = null, prev = null) {
  const none = { kind: domain ? domain.kind : 'B', key: '', radius: 0, step: 0, unit: 0, rays: [], jets: [], wells: [] };
  if (!model || !domain || model.kind === 'B') return none;
  const K = domain.kind, step = STEP[K];
  let nozzles = [], frames = [];
  try { nozzles = jetNozzles(model, domain, sc) || []; } catch { nozzles = []; }
  try { frames = jetFrames(model, domain, sc) || []; } catch { frames = []; }
  const ripple = rippleStep(model), rays = [], seen = new Set();
  if (!(ripple > 0) || !nozzles.length) return none;
  // (the disc that has a feature's share of the surface: prints.js)
  const r0 = RIPPLES * ripple, radii = [];
  // (`same`: the other angles at which the frame has this very ray, as the surface has it: a point of order n has
  // each of its rays n times round, a corner 2 n times)
  const add = (F, alpha, o, from, own, same = null) => {
    const r = rayOf(F, alpha);
    if (![...r.P, ...r.T].every(Number.isFinite)) return;
    if (K === 'H') {
      // (a ray begins on the fluid's own ground: the feature's frame may stand far out in the plane, where a place
      // is known to fewer figures and takes many steps to bring home. The motion that brings its start home
      // carries its way with it.)
      const f = foldPoint(domain, r.P, FOLDS);
      r.P = f.q; r.T = apply(f.M, r.T);
      // (and of a point's equal rays, the one that heads most nearly home, to the middle of the ground. Far from
      // the middle the fluid has no ground, and what goes out there is not brought back: a ray that heads out is
      // lost to the picture, and its equal that heads in is all in it. Which of them a frame offers first is the
      // frame's, and may be another after a step of a slider: this choice is the same after it.)
      if (same) for (const a of same) { const t = apply(f.M, rayOf(F, a).T); if (t[2] < r.T[2] - 1e-9) r.T = t; }
      // (tidied: a unit way, square to the place)
      const pt = r.P[0] * r.T[0] + r.P[1] * r.T[1] - r.P[2] * r.T[2];
      r.T = [r.T[0] + pt * r.P[0], r.T[1] + pt * r.P[1], r.T[2] + pt * r.P[2]];
      const tl = Math.sqrt(Math.max(1e-300, r.T[0] * r.T[0] + r.T[1] * r.T[1] - r.T[2] * r.T[2]));
      r.T = [r.T[0] / tl, r.T[1] / tl, r.T[2] / tl];
      if (![...r.P, ...r.T].every(Number.isFinite)) return;
    }
    const R = radiusOf(K, r0, own);
    radii.push(R);
    rays.push({ index: rays.length, fi: o.fi, kind: o.kind, from, ink: ((o.fi % JET_INKS.length) + JET_INKS.length) % JET_INKS.length, P: r.P, T: r.T, own: R, reach: 0 });
  };
  const comb = Math.max(1, Math.round(RAY_TUNE.comb));
  // A line of a hyperbolic surface that closes after W is a line of the plane that the surface's own slide along it
  // carries W on, and a place on it is the same place W further. Of those, what is laid stands in the one stretch
  // of the line that is nearest the middle of the fluid's ground: a frame that stands far out on the line (after
  // a step of a slider it may) would have the comb out by the rim, where the fluid has no ground and nothing is
  // brought back. `mid`: how far along the frame's heading the line comes nearest the middle; `near(a)`: the
  // place a along the line, as it stands in that stretch.
  const midOf = (D) => (K === 'H' ? Math.atanh(clamp(-D[6] / D[8], -0.999999, 0.999999)) : 0);
  const wrapTo = (a, mid, W) => (K === 'H' && W > 0 ? mid + ((((a - mid + W / 2) % W) + W) % W) - W / 2 : a);
  // (square to a line: from the points `at` along it, to its left (side 1) or its right (-1))
  const square = (D, at, side, o, own, W = 0) => add(mul(D, mul(step(wrapTo(at, midOf(D), W)), rot(side * Math.PI / 2))), 0, o, 'line', own);
  // (along a line: its whole length, and both ways. Which way a line's frame heads is the frame's and not the
  // line's: another copy of it heads the other way. A traveller that has gone s from the frame's own place stands
  // s along the line from it, and is laid in the stretch nearest the middle: the ray begins at that stretch's
  // end, and `shift` is how far along it the frame's own place is.)
  const along = (D, length, o) => {
    const mid = midOf(D), lo = K === 'H' ? mid - length / 2 : 0, hi = K === 'H' ? mid + length / 2 : 0;
    for (const [from, turn, shift] of [[lo, 0, -lo], [hi, Math.PI, hi]]) {
      const before = rays.length;
      add(mul(D, step(from)), turn, o, 'along', 1);
      if (rays.length > before) { radii.pop(); rays[before].loop = length; rays[before].shift = (((shift % length) + length) % length); }
    }
  };
  // Where a corner's wedge lies about its frame's axis (the axis is one of its two mirrors, or the line between
  // them) is the surface's and does not change under a slider; jets.js reads it off the plane (a point beside the
  // axis and its image across it: are they one point of the surface?), and far from the middle that reading is
  // not sure: of 484 corners read on the pre-coded surfaces along their sliders 7 were read wrong, each beyond 4
  // from the middle. So the reading taken where the corner stood nearest is the one kept, from set to set.
  let topo = '';
  try { topo = `${model.kind}:${sigText(model)}`; } catch { topo = String(model.kind); }
  const wedges = new Map(prev && prev.topo === topo && prev.wedges ? prev.wedges : []);
  const lined = new Set();
  for (const f of frames) {
    const D = f.D, k = f.kind;
    if (k === 'cusp' || k === 'ideal-corner') {
      if (K !== 'H') continue;
      // (down from the point at infinity: square to the horocycle, begun `up` above the one of length 1. A corner at
      // infinity has the half of that horocycle that lies between its two mirrors.)
      // (one fewer than a line has: a cusp's turns stand close in the picture, and each brings its rays)
      const strip = k === 'cusp' ? 1 : 0.5, m = k === 'cusp' ? Math.max(2, comb - 1) : Math.max(1, Math.ceil(comb / 2));
      for (let i = 0; i < m; i++) {
        // (a cusp's horocycle of length 1 is a line that the cusp's own slide carries 1 on: its rays stand in the
        // stretch of it nearest the middle of the ground, as a line's do. A corner at infinity has no such slide.)
        let u = (strip * (i + 0.5)) / m;
        if (k === 'cusp') { const mid = -D[6] / Math.max(1e-9, D[8] - D[7]); u = mid + ((((u - mid + 0.5) % 1) + 1) % 1) - 0.5; }
        const F = mul(D, mul(horo(u), mul(rot(Math.PI / 2), step(-Math.max(0, RAY_TUNE.up)))));
        add(F, 0, f, 'cusp', 2);
        rays[rays.length - 1].lead = Math.max(0, RAY_TUNE.up);
      }
      lined.add(`${k}:${f.fi}:${f.sub || 0}`);
    } else if (f.whole > 0 && (k === 'mirror' || k === 'cross' || k === 'end' || k === 'port' || k === 'round' || k === 'funnel' || k === 'halfFunnel')) {
      // (evenly about the frame's own place, so that a frame that heads the other way has the same comb. A
      // crosscap's line has one side, which a point beside it comes back to after going the line's length twice,
      // the second time on its far side: an even comb is the same from either side.)
      const n = k === 'cross' ? 2 * Math.ceil(comb / 2) : comb, W = f.whole, at = (i) => (W * (i + 0.5)) / n;
      // (and along the line itself, once round it: the line is seen, and what is square to it is seen to be. A
      // handle's waist is one line with two sides: its first side's feature has it. The edge of a frieze is where
      // the picture of its band ends, and no line of the surface.)
      if (k !== 'round' && k !== 'end') along(D, W, f);
      for (let i = 0; i < n; i++) {
        if (k !== 'round') square(D, at(i), 1, f, k === 'mirror' ? 2 : 1, W);
        // (a cuff has the surface on one side and its flare on the other. The half of a cuff that lies between two
        // mirrors is laid as the whole cuff it is half of: the two mirrors carry it once round.)
        if (k === 'round' || k === 'funnel' || k === 'halfFunnel') square(D, at(i), -1, f, 1, W);
      }
      lined.add(`${k}:${f.fi}:0`);
    }
  }
  for (const nz of nozzles) {
    const point = (nz.kind === 'cone' || nz.kind === 'corner') ? (nz.wells || []).find((w) => w && !w.deep && w.J) : null;
    const id = `${nz.kind}:${nz.fi}:${nz.part || 0}`;
    if (point) {
      // (one spray for each point of the surface, however many nozzles stand by it)
      if (seen.has(id)) continue;
      seen.add(id);
      const n = Math.max(1, Math.round(nz.order) || 1);
      if (nz.kind === 'cone') {
        const m = Math.max(1, Math.ceil(RAY_TUNE.round / n)), gap = TAU / (n * m);
        for (let i = 0; i < m; i++) {
          const a = gap * (i + RAY_TUNE.off);
          add(point.J, a, nz, 'point', n, Array.from({ length: n - 1 }, (_, k) => a + ((k + 1) * TAU) / n));
        }
      } else {
        // (the wedge between the corner's two mirrors, in the frame's own measure: jets.js hands it on)
        const w = nz.wedge ? nz.wedge[1] : Math.PI / n;
        let lo = nz.wedge ? nz.wedge[0] : 0;
        if (K === 'H') {
          const z = point.J[8], had = wedges.get(id), kept = had && had.z <= z ? had : { lo: lo / w, z };
          wedges.set(id, kept);
          lo = kept.lo * w;
        }
        const m = Math.max(1, Math.ceil(RAY_TUNE.round / (2 * n)));
        for (let i = 0; i < m; i++) {
          // (its images: the n turns about the corner, and each mirrored in the wedge's first mirror)
          const a = lo + (w * (i + 0.5)) / m, same = [];
          for (let k = 0; k < n; k++) { if (k) same.push(a + (k * TAU) / n); same.push(2 * lo - a + (k * TAU) / n); }
          add(point.J, a, nz, 'point', 2 * n, same);
        }
      }
      continue;
    }
    // (a flat torus `o` has point-group order 1 and no cone/corner wells: radiate a full order-1 star around its
    // marked point in one ink instead of falling back to jets.js's two sheared off-center fluid nozzles)
    if (K === 'E' && nz.kind === 'free' && frames.some((fr) => fr.kind === 'free')) {
      const fr = frames.find((q) => q.kind === 'free' && q.fi === nz.fi) || frames.find((q) => q.kind === 'free');
      const fId = 'free:' + fr.fi;
      if (seen.has(fId)) continue;
      seen.add(fId);
      const m = Math.max(1, Math.round(RAY_TUNE.round)), gap = TAU / m;
      for (let i = 0; i < m; i++) {
        add(fr.D, gap * (i + RAY_TUNE.off), { fi: fr.fi, kind: 'free' }, 'point', 1);
      }
      continue;
    }
    // (a line or a cusp has its own rays, above, however many nozzles the Jets have for it: a line that is all the
    // surface has carries several, each under a number of its own)
    if (lined.has(id) || lined.has(`${nz.kind}:${nz.fi}:0`) || (frames.length === 1 && lined.has(`${nz.kind}:${frames[0].fi}:0`))) continue;
    const f = Math.max(1, Math.round(RAY_TUNE.fan));
    for (let i = 0; i < f; i++) add(nz.J, f > 1 ? RAY_TUNE.spread * (i / (f - 1) - 0.5) : 0, nz, 'nozzle', 1);
  }
  if (!rays.length) return none;
  // (the surface's own unit: the mean of its rays' radii; and how far each goes)
  const far = K === 'S' ? Math.PI : Infinity;
  if (!radii.length) radii.push(r0);
  const unit = radii.reduce((x, y) => x + y, 0) / radii.length;
  for (const r of rays) { r.reach = r.loop > 0 ? r.loop : Math.min(far, Math.max(0.05, RAY_TUNE.reach) * r.own) + (r.lead || 0); delete r.own; }
  // A colour symmetry (color-sym.js; his notes of Wed 9 Dec 2026): the three inks are slots that the walls permute.
  // A feature's rays are in the ink of one slot, `hue`, and each ray in that ink along all its way, across every
  // wall (rayPackets sees to that). The spray from a corner stands on the corner: its slot is one that both of the
  // corner's walls keep, where there is one, and the copies of the spray round the corner are then one star of one
  // colour.
  if (K === 'H' && domain.colorSym && domain.colorSym.inks) {
    const first = new Map();
    for (const r of rays) { const id = `${r.kind}:${r.fi}`; if (!first.has(id)) first.set(id, r); }
    const ids = [...first.keys()], slots = pointSlots(domain, ids.map((id) => first.get(id).P));
    for (const r of rays) { r.cslot = slots[ids.indexOf(`${r.kind}:${r.fi}`)]; r.hue = domain.colorSym.inks[r.cslot]; }
  }
  return { kind: K, key: domain.key || '', topo, wedges, radius: jetRadius(domain), step: ripple, unit, rays, jets: [], wells: [] };
}

/**
 * Where the traveller of a ray stands that has gone s. On a line travelled round (`loop`), s is how far it has gone
 * from the line's own frame, and it stands that far along the line as the ray has it: `shift` on, and once round is
 * the same place.
 */
export function travellerPlace(set, ray, s, out = [0, 0, 0]) {
  if (ray.loop > 0) return rayPlace(set, ray, (((s + (ray.shift || 0)) % ray.loop) + ray.loop) % ray.loop, out);
  return rayPlace(set, ray, s, out);
}

/** The point s along a ray from its start: of the hyperboloid, of the plane ([x, y, 1]) or of the sphere. */
export function rayPlace(set, ray, s, out = [0, 0, 0]) {
  const P = ray.P, T = ray.T;
  let a = 1, b = s;
  if (set.kind === 'H') { a = Math.cosh(s); b = Math.sinh(s); } else if (set.kind === 'S') { a = Math.cos(s); b = Math.sin(s); }
  out[0] = a * P[0] + b * T[0]; out[1] = a * P[1] + b * T[1]; out[2] = a * P[2] + b * T[2];
  return out;
}

const kindOf = (r) => `${r.ink}|${r.reach.toFixed(4)}|${r.loop > 0 ? 1 : 0}|${r.lead > 0 ? 1 : 0}`;
/**
 * How the travellers of a set come: { gap, speed, most }. `speed`: how far one goes in a second. `gap`: how far
 * behind one traveller of a ray the next one comes: RAY_TUNE.gap of the surface's unit, or wider where the engine
 * cannot take so many on this ground (`domain`; with none, RAY_TUNE.most travellers). The rays keep their length
 * then, and the travellers come less often.
 */
export function rayPlan(set, domain = null) {
  if (!set || !set.rays || !set.rays.length || !(set.unit > 0)) return { gap: 1, speed: 0, most: 0 };
  const unit = set.unit, room = Math.max(1, Math.round(RAY_TUNE.packets));
  // (what the engine can take: on a flat surface so many travellers, each a packet that it lays once for every
  // symmetry; elsewhere so many starts, each of which is a packet for every kind of ray the surface has, or two
  // where a kind has more rays than a packet has room for)
  let most = Math.max(1, RAY_TUNE.most), starts = Infinity;
  if (domain && domain.kind === 'E') most = Math.min(most, room, Math.floor(RAY_TUNE.flat / Math.max(1, Math.min(12, (domain.syms || []).length || 1))));
  else if (domain) {
    const count = new Map();
    for (const r of set.rays) { const k = kindOf(r); count.set(k, (count.get(k) || 0) + 1); }
    let per = 0;
    for (const n of count.values()) per += Math.ceil((1.3 * n) / MAX_SPLAT_COPIES);
    starts = Math.max(1, Math.floor(room / Math.max(1, per)));
  }
  let whole = 0, longest = 0;
  for (const r of set.rays) { whole += r.reach; if (r.reach > longest) longest = r.reach; }
  // (a ray of the length l holds l / gap travellers, one more or less)
  const gap = Math.max(0.05 * unit, RAY_TUNE.gap * unit, whole / Math.max(1, most - set.rays.length), longest / starts);
  return { gap, speed: Math.max(0.01, RAY_TUNE.speed) * unit, most };
}

/**
 * The set's clock goes on by dt. It is a phase: the part of a gap the youngest traveller of every ray has gone. A
 * time would do while the gap stood still; under a slider the gap changes, and a phase goes on from where it was.
 */
export function stepRays(set, dt, domain = null) {
  if (!set || !set.rays) return 0;
  const plan = rayPlan(set, domain);
  set.phase = wrap01((set.phase || 0) + (Math.max(0, dt) * plan.speed) / plan.gap);
  return set.phase;
}

/**
 * Who is on the way: on every ray one traveller for each gap of its way, the youngest first. All the rays of a
 * surface keep one time and one speed: the travellers of one start stand on circles about their points (and beside
 * their lines, and on horocycles under their cusps).
 * -> [{ ray, s, u, k }], s how far it has gone, u that as a part of its whole way, k which start it is of (0: the
 * youngest).
 */
export function travellersAt(set, phase = null, gap = null) {
  const out = [];
  if (!set || !set.rays || !set.rays.length || !(set.unit > 0)) return out;
  const g = gap > 0 ? gap : rayPlan(set).gap, ph = wrap01(phase === null || phase === undefined ? (set.phase || 0) : phase);
  let longest = 0;
  for (const r of set.rays) if (r.reach > longest) longest = r.reach;
  for (let k = 0; (ph + k) * g <= longest; k++) {
    const s = (ph + k) * g;
    for (const ray of set.rays) if (s <= ray.reach) out.push({ ray, s, u: s / ray.reach, k });
  }
  return out;
}

/** How wide a traveller is at the part u of its way, as a share of its full width: full, then thinning to nothing. */
export const rayWidth = (u) => 1 - smooth((u - (1 - RAY_TUNE.tail)) / Math.max(1e-6, RAY_TUNE.tail));

/**
 * Whether a disc about the point p of a hyperbolic fluid's plane touches the fluid's ground: the points no farther
 * from the middle than from any image of it (fluid-domain.js: a wall's w is that image). The engine keeps what is
 * laid on the ground and nothing else (fluid-shaders-sim.js: every other cell of its grid reads its own image
 * there), and of a disc's copies it hands back as many as stand in its box: twelve for one that counts.
 */
function onGroundH(domain, p, sinhR) {
  for (const wl of domain.walls || []) {
    const w = wl.w, far = p[2] - (p[2] * w[2] - p[0] * w[0] - p[1] * w[1]);
    if (far > 0 && far > sinhR * Math.sqrt(Math.max(0, 2 * (w[2] - 1))) + 1e-9) return false;
  }
  return true;
}
/** Whether that disc lies on the ground whole: then it is its own one copy, and nothing is asked of the fluid. */
function wholeOnGroundH(domain, p, sinhR) {
  for (const wl of domain.walls || []) {
    const w = wl.w, near = (p[2] * w[2] - p[0] * w[0] - p[1] * w[1]) - p[2];
    if (!(near > sinhR * Math.sqrt(Math.max(0, 2 * (w[2] - 1))) + 1e-9)) return false;
  }
  return true;
}
/** The same on a sphere: its ground is the points nearer the fluid's own marked point than any image of it. */
const NORMALS = new WeakMap();
function normalsS(domain) {
  let n = NORMALS.get(domain);
  if (n) return n;
  n = [];
  const p0 = domain.p0 || [0, 0, 1];
  for (const g of domain.group || []) {
    const x = g[0] * p0[0] + g[1] * p0[1] + g[2] * p0[2] - p0[0], y = g[3] * p0[0] + g[4] * p0[1] + g[5] * p0[2] - p0[1], z = g[6] * p0[0] + g[7] * p0[1] + g[8] * p0[2] - p0[2];
    const l = Math.hypot(x, y, z);
    if (l > 1e-6) n.push([x / l, y / l, z / l]);
  }
  NORMALS.set(domain, n);
  return n;
}
function onGroundS(domain, p, sinR) {
  for (const n of normalsS(domain)) if (p[0] * n[0] + p[1] * n[1] + p[2] * n[2] > sinR + 1e-9) return false;
  return true;
}
function wholeOnGroundS(domain, p, sinR) {
  for (const n of normalsS(domain)) if (!(p[0] * n[0] + p[1] * n[1] + p[2] * n[2] < -sinR - 1e-9)) return false;
  return true;
}

const X = [0, 0, 0];
/**
 * The ink of one frame, as the fluid takes a well's (jets.js, jetPackets): packets of ink alone.
 * On a hyperbolic surface and on a sphere the travellers of one start and one feature are one packet (they are of
 * one colour and one width): its copies are their places, each with the copies of its disc that touch the fluid's
 * ground. The engine lays as many copies in a pass as it has room for, whatever packets they are in. On a flat
 * surface a packet is one traveller, its place on the fluid's torus (its band, its pool): there the engine lays a
 * packet once for every symmetry.
 */
export function rayPackets(set, domain) {
  if (!set || !domain || !set.rays || !set.rays.length) return [];
  const K = set.kind, out = [], r0 = set.radius || jetRadius(domain);
  const room = Math.max(1, Math.round(RAY_TUNE.packets)), plan = rayPlan(set, domain);
  const least = K === 'H' ? RAY_TUNE.grid * cellAt(domain, [0, 0]) : 0;
  const open = new Map();
  for (const tr of travellersAt(set, set.phase || 0, plan.gap)) {
    // (once round a line: no end to thin towards)
    let wide = tr.ray.loop > 0 ? 1 : rayWidth(tr.u);
    // (down a cusp the travellers of one start come out of one place, as narrow as the cusp is there)
    if (tr.ray.lead > 0) wide *= RAY_TUNE.slim + (1 - RAY_TUNE.slim) * smooth(tr.s / tr.ray.lead);
    if (!(wide > 0.04)) continue;
    travellerPlace(set, tr.ray, tr.s, X);
    if (!Number.isFinite(X[0] + X[1] + X[2])) continue;
    const ink = tr.ray.hue || JET_INKS[tr.ray.ink], ib = ink.b, ia = ink.a;
    // (the brighter of the ink's two tones as it sets out, the deeper as it goes)
    const c = tr.ray.loop > 0 ? 0.25 : smooth(clamp(tr.u / 0.6, 0, 1)), color = [ib[0] + (ia[0] - ib[0]) * c, ib[1] + (ia[1] - ib[1]) * c, ib[2] + (ia[2] - ib[2]) * c];
    const R = Math.max(RAY_TUNE.head * r0 * wide, least * Math.min(1, wide + 0.35));
    if (K === 'E') {
      const [ia2, ib2, ic2, id2] = domain.inv, u = ia2 * X[0] + ib2 * X[1], v = ic2 * X[0] + id2 * X[1];
      let uv;
      if (domain.rosette) {
        // (a rosette's plane has no end and its fluid has: a round pool about the kept point, which is the middle
        // of the fluid's square. A traveller that leaves the pool is gone.)
        if (Math.hypot(u - 0.5, v - 0.5) > 0.5 * ROSETTE_RIM) continue;
        uv = [u, v];
      } else if (domain.frieze) {
        // (a frieze's band has two edges)
        if (Math.abs(v) > 0.48) continue;
        uv = [wrap01(u), clamp(0.5 + v, 0.02, 0.98)];
      } else uv = [wrap01(u), wrap01(v)];
      if (out.length >= room) break;
      out.push({ kind: 'E', uv, v: [0, 0], color, radius: R, dyeRadius: R, inkOnly: true });
      continue;
    }
    const copies = [];
    if (K === 'H') {
      const home = foldPoint(domain, [X[0], X[1], Math.hypot(1, X[0], X[1])], FOLDS), q = home.q, sinhR = Math.sinh(R), near = Math.cosh(0.5 * R);
      // (most stand well inside the ground: the search for copies is for those by a wall of it)
      const cs = wholeOnGroundH(domain, q, sinhR) ? [] : nearbySplatCopies(domain, q, [0, 0], R, MAX_SPLAT_COPIES);
      for (const cp of cs) {
        const a = cp.q;
        if (!onGroundH(domain, a, sinhR)) continue;
        // (a ground that is not exact hands a place back more than once: each is laid once)
        let dup = false;
        for (const kept of copies) { const b = kept.q; if (a[2] * b[2] - a[0] * b[0] - a[1] * b[1] < near) { dup = true; break; } }
        if (!dup) copies.push({ q: a, v: [0, 0] });
      }
      if (!copies.length) copies.push({ q, v: [0, 0] });
      // (a colour symmetry: the traveller is in its ray's ink where it stands, in whatever copy of the ground that
      // is. The fluid keeps its ink as the home ground would show it: so the ink is laid under the permutation that
      // takes the traveller's place home, undone, and each copy of its disc across a wall under that wall's too.)
      if (home.colorPerm && tr.ray.hue) { const back = invPerm(home.colorPerm); for (const cp of copies) cp.c = permCode(mulPerm(foldPoint(domain, cp.q).colorPerm, back)); }
    } else {
      const n = Math.hypot(X[0], X[1], X[2]) || 1, p = [X[0] / n, X[1] / n, X[2] / n];
      const sinR = Math.sin(Math.min(R, 1.5)), near = Math.cos(0.5 * R), q = foldSpherePoint(domain, p).q;
      // (most stand well inside the ground, and are their own one copy: the search is for those by an edge of it)
      const cs = wholeOnGroundS(domain, q, sinR) ? [{ p: q }] : nearbySplatCopiesS(domain, p, [0, 0, 0], R, MAX_SPLAT_COPIES);
      for (const cp of cs) {
        const a = cp.p;
        if (!onGroundS(domain, a, sinR)) continue;
        let dup = false;
        for (const kept of copies) { const b = kept.p; if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > near) { dup = true; break; } }
        if (!dup) copies.push({ p: a, v: [0, 0, 0] });
      }
      if (!copies.length && cs.length) copies.push({ p: cs[0].p, v: [0, 0, 0] });
      if (!copies.length) continue;
    }
    // (into the packet of its start and its kind, while that has room; else a new one)
    const key = `${tr.k}|${tr.ray.ink}|${R.toFixed(6)}|${c.toFixed(4)}`;
    let pk = open.get(key);
    if (!pk || pk.copies.length + copies.length > MAX_SPLAT_COPIES) {
      if (out.length >= room) continue;
      pk = K === 'H'
        ? { kind: 'H', copies: [], color, radius: R, dyeRadius: R, inkOnly: true, deep: 0 }
        : { kind: 'S', splats: null, copies: [], color, radius: R, dyeRadius: R, inkOnly: true };
      if (K === 'S') pk.splats = pk.copies;
      open.set(key, pk);
      out.push(pk);
    }
    for (const cp of copies) pk.copies.push(cp);
  }
  return out;
}
