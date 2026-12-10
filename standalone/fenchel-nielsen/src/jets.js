// jets.js — the Jets print: the Fluid simulation, fed by the surface's own features and by nothing else.
//
// His ask (Fri 4 Dec 2026): "Implement a new pattern type called "Jets" for the fenchel-nielsen-cut.html page. The
// idea is that I have a few strategically placed Jets which are constantly producing stuff, it's a variation on
// "Fluid" pattern, except I don't have a way of drawing, except there are some predetermined Jets which are always
// streaming, and I can use my finger to navigate on the orbifold. Find some way to make this visually appealing. Use
// nice colors and come up with a way to place them on all of the pre-coded orbifolds: everything in the famous
// orbifold list and also the ones which are listed at the top in the orbifold selector".
//
// And the same afternoon, once he had looked at them: "Redo the jets placement in Jets pattern of the Fenchel-Nielsen
// visualizer to ideally avoid any black space. So they should be aimed so that fluid eventually fills everything, if
// possible. Check this for all the famous orbifolds." With two notes of that day: on 238, "there's big black holes
// around generators ... the generators three and two are fine, but the generator eight, there's a kind of a hole
// there"; on *333, it "looks suspiciously symmetric ... need to make sure that for the jets visualization that,
// things are offset when possible".
//
// WHY THERE WAS BLACK. Four reasons, and aim alone answers none of them in full:
//   1. the ink faded, so ground far from every nozzle went dark again;
//   2. a flow with a turn of order n about a point is at rest AT the point, and its speed towards it grows as
//      r^(n-1) (two mirrors meeting at pi/n do the same to their corner): ink closes in on a point of order 2 in
//      a second or two, on one of order 3 slowly, on one of order 8 hardly at all, however the stream is aimed.
//      The hole is the larger the higher the order;
//   3. a cusp and a funnel's flare run on for ever, and a stream's push dies in two or three seconds;
//   4. where the streams of a symmetric surface part (midway between its pinwheels) none of them arrives.
// So the placement below aims the streams apart and along the mirrors, the ink no longer fades (JET_ENGINE.dyeFade),
// a WELL stands where no stream can come, and what is left takes ink by the SEEP.
//
// THE RULE: every feature of the surface carries a jet (a cusp, a handle and a funnel two), in the feature's own
// colour, and it blows from the feature into the body of the surface.
//
//   a cone point of order n     beside the point, blowing away from it and round it: the group's rotations make it a
//                               pinwheel of n streams. The n streams share TUNE.share nozzle widths between them,
//                               so the eight of an order 8 are thin and leave one another a way out. The nozzle
//                               stands off the frame's axis (the line to a neighbouring feature) by about a quarter
//                               of pi/n, or three quarters, by the feature's number: never nearer than 0.15 of that
//                               angle to a line a mirror could lie on, or to the line midway between two of them.
//                               ON the point, a well
//   a corner of order n         TUNE.lean of the way across one wedge, from the mirror that has the surface on its
//                               left as one leaves the corner, blowing out and a little into the wedge. The mirrors
//                               make it one stream in every wedge; and since every corner starts from the mirror on
//                               the same hand, the corners of a kaleidoscope send one current round its boundary:
//                               each mirror of a triangle has one corner's stream beside it. On the corner, a well
//   a cusp                      two jets by its horocycle of length 1. One stands just inside it and blows up the
//                               cusp and a little round it: what goes up a dead end comes back down beside it. The
//                               other stands half a turn further on, just outside, and blows out into the body.
//                               Up the cusp, above the first, TUNE.deep wells one above another
//   a corner at infinity        the same, in the middle of a strip between two of its mirror's lines
//   a handle                    two jets, one in the colour of each of its mouths: one on the waist, blowing through
//                               it, and one half the waist further on, blowing round it
//   a mirror, a crosscap        beside its line, blowing away from it: the mirror shows the stream twice, back to
//                               back; a crosscap's glide shows it on alternate sides. A line that is all the surface
//                               has (the sphere's * and x) carries three jets, each in its own colour; two where
//                               the surface has one other feature
//   a funnel                    two jets in its colour: one on its cuff, blowing into the surface, and one beyond
//                               the cuff, blowing out along the flare (TUNE.out). A surface that is all funnel
//                               (ff, 22f) has no body: there the jets blow along the core, opposite ways on its two
//                               sides, each turned TUNE.splay out into the flare
//   a frieze's open end         at the edge of the band, blowing into it
//   a rosette's dot             the plane of a rosette (n•, ∗n•) runs off for ever, and the dot is where to: its jets
//                               stand on a ring round the kept point, at the edge of sight, and blow IN, turned the
//                               other way round than the point's own pinwheel blows out, so that the two colours meet
//                               and roll up between them. With mirrors, the corner's stream goes out beside one mirror
//                               of its wedge and the dot's comes in beside the other. The plane with one mirror (∗•):
//                               the mirror's jet at the middle, and the dot's come in along the line from above and
//                               from below. The plane with nothing (•): three jets, each in its own colour, unevenly
//                               round the middle, each blowing past it
//   nothing at all              the torus: two jets either side of the marked point, each blowing past the other.
//                               The bare sphere: four, at the corners of a tetrahedron
//
// A WELL gives ink and no push: a disc of ink with an edge, laid once in TUNE.every frames, in its feature's colour
// as it drifts between the two tones (WELL_SEC). On a cone point or a corner it is TUNE.well nozzle radii wide. Up a
// cusp the wells are TUNE.bore wide in the surface's own units, alternate tones, the lowest where the cusp is
// TUNE.brim nozzle radii round.
//
// THE SEEP is the engine's (fluid-gl.js, SEEP_DYE_FS; its numbers are JET_ENGINE's): ground that holds less ink than
// seepCap takes thin ink UNDER what it holds, in the colour of the ink a few cells round it. It is what fills the far
// side of a funnel's flare, the top of a cusp, the points where streams part and the coarse cells by the rim, in about
// twenty seconds. Ink that a stream carries is full ink, so the streams stay the brightest thing in the picture.
// Measured on the 105 pre-coded surfaces (tools/jets-gallery.mjs): 20 s after they open 103 have no bare ground, and
// a minute after none has more than 0.4 % of its picture bare (23f, thin creases in its flare).
//
// HOW WIDE. On a hyperbolic surface, by the room each jet has: the body's area and the funnels' flare (out to
// TUNE.flare from their cuffs) are shared out among the jets, and a nozzle's radius is TUNE.room of the side of its
// share. On the plane and the sphere, and where the surface is all funnel, by the Fluid print's own brush.
//
// HOW FAR FROM THE FEATURE. Streams that start side by side shut one another's way out, so a nozzle stands TUNE.apart
// of its radii from its nearest copy (round a cone point of order n that is a distance; in a wedge, a depth). Where
// the feature has no room for that the nozzle is made narrower first.
//
// HOW HARD. A stream settles at TUNE.speed nozzle radii a second, whatever the surface's size: a small surface has
// thin slow jets, a large one wide fast ones, and the pictures look alike.
//
// WHERE THE GRID IS TOO COARSE. The fluid lives on a grid laid over the Poincare disc, and its cells grow towards
// the rim. On a surface of many handles some features stand out there, where no stream can be carried: such a
// feature lends its colour to a jet on a ring round the middle of the fluid's domain instead (`moved`).
//
// A nozzle is a frame: its origin is where the ink enters, its x axis the way it blows. It is built in the frame the
// page's scene gives the feature (the frames the Commas print ties its commas to: they move continuously under a
// Length or a Twist), then carried into the fluid's fundamental domain and folded. test/jets.test.js checks, for
// every pre-coded surface, that every feature has its jets and its wells, that they are finite, and that no nozzle
// stands on a copy of itself.
//
// A nozzle stays where it is. What moves is the way it blows: it sways from side to side (in the frame's own sense,
// so that a mirror image sways as a mirror image should), its push comes in slow waves, and its ink alternates
// between two tones of its colour, which is what draws the bands that the flow then winds up.
//
// TWO LOOKS (JET_LOOKS). The one above is `fill`: ink that stays, so that no ground is bare. A day later he wrote of
// it (Sat 5 Dec 2026): "I found it more artistically pleasing when I had some black spots. The thing I asked Fable to
// refactor to cover no black spots because some of the black spots were static. There were some constant circles
// around some of the high-order generators ... But the downside is that when I'm using the jets pattern setting,
// there's less contrast, so find a way to improve contrast and keep it aesthetically pleasing. Maybe I need to add a
// control"; and, of the simulation the Fluid print began from: "when I click, there are bright flashes of light, and
// then it fades out, so I want this kind of contrast. Current jets: things are kind of just static brightness. I need
// more contrast happening." So the page opens the Jets in the other look, `glow`, and a key in the picture goes back
// to `fill`:
//   the ink FADES again (dyeFade: to a third in four seconds), so a stream is brightest where it leaves its nozzle
//   and goes dark as it ages: the dark is what the streams have not just crossed, and it moves as they do;
//   every jet comes in FLASHES (jetFlash): a burst every few seconds, each jet in its own time, when it pushes more
//   than twice as hard, its thread of ink widens and the ink is hot, white in its colour; between two bursts it
//   streams on, weaker. So the brightness of the picture goes round from jet to jet;
//   a WELL flashes too: it gives its ink for a second, hot at first, and then nothing for five, while what it gave
//   fades. The points no stream comes to (the "constant circles") are lit and go dark by turns, and none of them is a
//   black hole that stays;
//   the SEEP keeps a floor of thin ink (seepCap 0.1 where `fill` has 0.7): ground that nothing reaches is dim, in the
//   colour of what is nearest, and never quite bare.
// On a light page the ink is not made white (TUNE.hot 0): white would be the colour of the ground there.
//
// Pure module: no DOM, no WebGL. The packets it makes are the Fluid engine's own (fluid-gl.js, queueSplat).

import { mul, apply, mdot, toDisc, horo, rot, coordOn, det, dist, frameToward, ORIGIN } from './hyp.js';
import { scene, cornerFrame } from './pattern.js';
import { TileSet, coshGap, tileHere } from './tree.js';
import { featuresOf, sigOf } from './model.js';
import { chiOf } from './signature.js';
import { ROSETTE_CELL } from './euclidean.js';
import { picToDomMatrix, foldPoint, foldSpherePoint, nearbySplatCopies, nearbySplatCopiesS, nearbySplatCopies2, nearbySplatCopiesS2, tangentBasis, MAX_SPLAT_COPIES } from './fluid-domain.js';
import { slotsFor, permCode } from './color-sym.js';

/** At most this many jets on one surface (each costs the engine two passes a frame). */
export const MAX_JETS = 12;
/** And at most this many wells (each costs one pass, once in TUNE.every frames). */
export const MAX_WELLS = 24;

/** The look, in one place. */
export const TUNE = {
  speed: 28,      // how hard a jet pushes: its stream settles at about this many nozzle radii a second
  apart: 6,       // how far a nozzle stands from its nearest copy, in nozzle radii
  thin: 0.45,     // how much narrower a nozzle may be made to fit its feature's room
  tilt: 0.9,      // how far a cone point's nozzle is turned from straight away from the point (radians)
  ink: 1,         // the ink's thread, as a part of the nozzle's width
  band: 0.55,     // how long one band of a tone lasts (seconds)
  sway: 1,        // how far the jets sway (1: as each kind of feature sets it)
  wide: 1,        // the nozzle's width (1: as the surface's room sets it)
  room: 0.056,    // a nozzle's radius, as a part of the side of the square of surface each jet has to itself
  cusp: 'both',   // a cusp's jets: 'in' (up the cusp), 'out' (into the surface), or 'both'
  pitch: 0.6,     // how far a cusp's jet is turned from straight into the cusp (radians)
  depth: 0.25,    // how far inside its horocycle of length 1 a cusp's nozzle stands
  few: 3,         // a surface of one line and nothing else gets this many jets along it
  up: 1.5,        // a jet that blows up a cusp is at least this fast (the surface's units a second): a cusp is as
                  // deep on a small surface as on a large one
  coarse: 1.0,    // no nozzle where the fluid's grid is coarser than this many nozzle radii
  flare: 1.0,     // how far out from its cuff a funnel counts as room for the jets (the surface's units)
  well: 1.5,      // the well of ink on a point feature: its radius, in nozzle radii (0: no wells)
  wellCoarse: 2,  // no well on a point where a cell of the fluid's grid is wider than this many of the well's radii
  every: 1,       // a well gives its ink once in this many frames (1: every frame, with gentle deposition, no 15 Hz strobe)
  share: 3.2,     // the n streams of a point of order n are 1/n of this many nozzles wide each (never wider than one)
  lean: 0.25,     // where in its wedge a corner's nozzle stands: this part of the way from one mirror to the other
  slant: 0.2,     // how far a corner's nozzle is turned from straight out of the corner, into the wedge (radians)
  spin: 1,        // whether a cone point's nozzle stands off the lines that join the point to its neighbours
  deep: 0,        // cusps fade naturally before infinity: zero synthetic deep wells up the cusp
  bore: 0.6,      // how wide each is (the surface's units: a cusp is the same on every surface)
  brim: 6,        // and where the lowest of them begins: where the cusp is this many nozzle radii round
  out: 1,         // whether a funnel has a second jet, out along its flare
  splay: 0.75,    // on a surface that is all funnel: how far the jets are turned from along the core, out into the flare (radians)
  flash: 0,       // the look: 0 the streams are even (`fill`), 1 they come in flashes (`glow`); setJetLook sets it
  hot: 0.6,       // how white the ink of a flash is at its peak (0: its own colour; the page sets 0 on a light ground)
  sparks: 60,     // in a flash a jet throws off sparks: this many a second at the peak (0: none). The `glow` look only
  sparkKick: 0.9, // how hard they are thrown, as a part of the stream's own speed
  sparkSpread: 1.1, // and how far to either side of the stream (radians)
  sparkWell: 16,  // a well throws this many a second, outwards, while its ink is at its hottest (0: none)
  sparkWellKick: 12, // how hard: this many of the well's radii a second
  sparkSize: 0.19, // a spark's radius, as a part of its nozzle's
  sparkWhite: 0.72, // a spark's colour: this far from its jet's towards white
  sparkDay: 0,    // on a light ground white would not show: the page sets 1 there, and a spark is a drop of its jet's ink
  sparkOff: 0,    // the page sets 1 at its lowest level of quality: none are thrown there (a step is about a fifth dearer with them)
  specks: 5,      // specks afloat in the ink (his note of Sat 5 Dec 2026, 17:22): this many to a unit of the area of the piece of surface the ink is kept on, never more than the engine keeps (0: none)
  speckSize: 0.2, // a speck's radius, as a part of a nozzle's (held between a least and a most, in the surface's units: fluid-loop.js)
  speckLife: 40,  // how long one stays before it comes up at another place (seconds; more or less from one to the next)
  darkPlume: 0.9, // out-of-sync dark-ink contrast plume strength in the quiet valley between bright flashes (Hi-Q 2026-12-05 15:49)
};
/**
 * What the fluid runs on under the jets (fluid-gl.js, setTuning), for each of the two looks. `fill`: the ink does not
 * fade, and what a jet has filled stays filled; ground that holds little takes thin ink up to seepCap. `glow`: the ink
 * fades to a third in four seconds (0.9955 a sixtieth of a second), and the seep keeps a dim floor under it.
 */
export const JET_LOOKS = {
  fill: { velFade: 0.992, dyeFade: 1, curl: 6, viscosity: 0.5, seep: 0.1, seepCap: 0.7, seepReach: 2 },
  glow: { velFade: 0.992, dyeFade: 0.9955, curl: 6, viscosity: 0.5, seep: 0.1, seepCap: 0.1, seepReach: 2 },
};
/** The engine's numbers as they stand (the look that is on; tools may change them: fluid-loop.js, jetsTune). This module opens with `fill`, the look its own tests measure; the page opens with `glow` (fluid-loop.js). */
export const JET_ENGINE = { ...JET_LOOKS.fill };
/** Put a look on: the engine's numbers and the way the jets stream. Gives back the look's name (`glow` unless `fill` is asked). */
export function setJetLook(name) {
  const k = name === 'fill' ? 'fill' : 'glow';
  Object.assign(JET_ENGINE, JET_LOOKS[k]);
  TUNE.flash = k === 'glow' ? 1 : 0;
  return k;
}
/** The look that is on. */
export const jetLook = () => (TUNE.flash > 0 ? 'glow' : 'fill');

/**
 * The inks, in the order of the page's feature colours (blue, vermilion, green, purple, amber, sky, pink, olive),
 * each as two tones: the jet alternates between them.
 */
export const JET_INKS = [
  { name: 'azure',     a: [0.05, 0.47, 0.95], b: [0.20, 0.78, 1.00] },
  { name: 'vermilion', a: [0.98, 0.30, 0.10], b: [1.00, 0.62, 0.16] },
  { name: 'emerald',   a: [0.00, 0.66, 0.46], b: [0.42, 0.88, 0.50] },
  { name: 'violet',    a: [0.58, 0.20, 0.86], b: [0.90, 0.38, 0.92] },
  { name: 'amber',     a: [1.00, 0.70, 0.05], b: [1.00, 0.88, 0.36] },
  { name: 'cyan',      a: [0.04, 0.72, 0.86], b: [0.46, 0.94, 0.92] },
  { name: 'rose',      a: [0.96, 0.22, 0.50], b: [1.00, 0.56, 0.68] },
  { name: 'lime',      a: [0.52, 0.76, 0.06], b: [0.82, 0.92, 0.30] },
];

const TAU = 2 * Math.PI, I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const transpose = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
const invE = (M) => { const a = M[0], b = M[1], x = M[2], c = M[3], d = M[4], y = M[5]; return [a, c, -(a * x + c * y), b, d, -(b * x + d * y), 0, 0, 1]; };
const wrap01 = (x) => { const r = x - Math.floor(x); return r >= 1 || r < 0 ? 0 : r; };
const det3 = (M) => M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/** One step along a frame's heading, in each geometry (a frame's columns: its heading, its left, its place). */
const STEP = {
  H: (d) => { const c = Math.cosh(d), s = Math.sinh(d); return [c, 0, s, 0, 1, 0, s, 0, c]; },
  E: (d) => [1, 0, d, 0, 1, 0, 0, 0, 1],
  S: (d) => { const c = Math.cos(d), s = Math.sin(d); return [c, 0, s, 0, 1, 0, -s, 0, c]; },
};
const SINE = { H: Math.sinh, E: (x) => x, S: Math.sin }, ASINE = { H: Math.asinh, E: (x) => x, S: (x) => Math.asin(Math.min(1, x)) };

/** How far out the scene is listed, in turn, until it holds every feature (hyperbolic surfaces). */
const SCENE_REACH = [3.0, 4.4, 5.8, 7.2];
/** The fluid's grid on a hyperbolic domain, as the engine lays it (fluid-gl.js: 128 cells across on a phone, 160 elsewhere). */
const GRID = 128;
/** How large one cell of that grid is at the point z of the domain's disc, in the surface's own measure. */
export const cellAt = (domain, z) => {
  const h = domain.domHalf || [domain.rBox || 0.9, domain.rBox || 0.9];
  return ((h[0] + h[1]) / GRID) * (2 / (1 - Math.min(0.985, z[0] * z[0] + z[1] * z[1])));
};

/**
 * A rosette's nozzle: its radius, and the ring its dot's jets stand on. A square picture of the plain plane shows 2.04
 * to each side of the point and 2.88 to its corners (euclidean.js, ROSETTE_VIEW), and the ring is 0.79 of the way to
 * its side, where it stood in the picture that showed the whole pool (1.95 of 2.5). (A rosette kept by its point
 * opens whole since Mon 7 Dec 2026, 3.2 to the nearer side: the ring is half-way out.)
 */
export const ROSETTE_NOZZLE = 0.13, ROSETTE_RING = 1.6;

/** The fluid's scale on a surface: the radius of a nozzle (how wide its stream starts). */
export function jetRadius(domain) {
  if (!domain) return 0.05;
  if (domain.kind === 'S') return clamp(0.42 * domain.splatRadius, 0.016, 0.1);
  // (a rosette's fluid is one square, six units wide, with the whole picture on it: a nozzle as wide on the fluid's
  // grid as a wallpaper's, which is about as wide on the screen as the brush of the simulation the Fluid print began from)
  if (domain.kind === 'E' && domain.rosette) return ROSETTE_NOZZLE;
  if (domain.kind === 'E') return clamp(0.4 * domain.splatRadius, 0.03, 0.06);
  // (a small domain, as a triangle group's: by its size; a large one: by the brush the Fluid print paints with)
  const base = domain.rMaxP > 0.05 && domain.rMaxP < 0.45 ? Math.max(0.03, Math.min(domain.splatRadius, 0.165 * domain.rMaxP)) : domain.splatRadius;
  return clamp(0.42 * base, 0.012, 0.075);
}

/**
 * The radius of a nozzle on a surface that carries `count` jets. On a hyperbolic surface with a body, by the room
 * each jet has: the surface's area shared out among the jets (a square of side L each), the radius TUNE.room of L.
 * Elsewhere (the plane, the sphere, a surface that is all funnel), by the fluid's own brush.
 */
export function jetBase(model, domain, count, more = 0) {
  const r = jetRadius(domain);
  if (!domain || domain.kind !== 'H' || !model || model.kind !== 'H') return r;
  const area = bodyArea(model);
  // (a surface that is all funnel has the whole disc for its tile, and the fluid's grid is laid over all of it:
  // a stream narrower than the Fluid print's own brush does not carry there)
  if (!(area > 0.01)) return clamp(domain.splatRadius || r, 0.05, 0.11);
  return clamp(TUNE.room * Math.sqrt((area + Math.max(0, more)) / Math.max(1, count)), 0.012, 0.13);
}

/** The area of a hyperbolic surface's body (its funnels cut off at their cuffs): 0 where it is all funnel, as ff and 22f. */
export function bodyArea(model) {
  if (!model || model.kind !== 'H') return 0;
  try { const chi = chiOf(sigOf(model)); return Math.max(0, -TAU * (chi[0] / chi[1])); } catch { return 0; }
}

/**
 * Two points of a hyperbolic surface's picture that stand nearer than this are one point (h: the point's height on
 * the hyperboloid). A distance is the root of twice an error: a point that the scene lists twice is 1e-6 from
 * itself at best, and 2e-4 where it stands at h = 40 after a long drag of a slider. No two features of a surface
 * this page draws stand a fiftieth of a unit apart: at a Length's low end of 0.6 two cone points are 0.3 apart.
 */
const SELF = (h) => Math.max(0.02, 3e-5 * h);

const FLIP_X = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
const BESIDE = [0, Math.sinh(0.5), Math.cosh(0.5)];

// Reusable scratch buffers for fast hyperbolic anchor extraction (avoids full scene() + segs/lines/funnels work)
const _jtPool = [];
function acquireJetTileSet(cap = 512) {
  const ts = _jtPool.pop();
  if (ts) { ts.clear(); return ts; }
  return new TileSet(cap);
}
function releaseJetTileSet(ts) {
  if (_jtPool.length < 10) _jtPool.push(ts);
}
let _jwCap = 2048;
let _jwY = new Int32Array(_jwCap);
let _jwPar = new Uint8Array(_jwCap);
let _jwIn3 = new Uint8Array(_jwCap);
let _jwMc = new Float64Array(_jwCap * 9);
function ensureJwCap(need) {
  if (need <= _jwCap) return;
  let cap = _jwCap;
  while (cap < need) cap <<= 1;
  const nY = new Int32Array(cap), nP = new Uint8Array(cap), nI = new Uint8Array(cap), nM = new Float64Array(cap * 9);
  nY.set(_jwY); nP.set(_jwPar); nI.set(_jwIn3); nM.set(_jwMc);
  _jwCap = cap; _jwY = nY; _jwPar = nP; _jwIn3 = nI; _jwMc = nM;
}
let _jwPtBuf = new Float64Array(3072);
function ensureJwPtCap(needFloats) {
  if (needFloats <= _jwPtBuf.length) return;
  let cap = _jwPtBuf.length;
  while (cap < needFloats) cap <<= 1;
  const nb = new Float64Array(cap);
  nb.set(_jwPtBuf);
  _jwPtBuf = nb;
}
const _jwTmpMc = new Float64Array(9);
const _jwV3 = new Float64Array(3);

/** Precompute centre-frame local point & frame descriptors per (pants y, par, end i) on geo._jetMeta. */
function getJetMeta(geo, st) {
  if (geo._jetMeta) return geo._jetMeta;
  const nP = st.pants.length;
  const meta = new Array(nP);
  const allMirSeams = st.mirrorDouble === 'poly' || st.mirrorDouble === 'half-funnel';
  for (let y = 0; y < nP; y++) {
    const H = geo.hex[y], pp = st.pants[y], Ci = geo.Ci[y];
    const top = !!pp[1].twin, collar = top || allMirSeams || pp.some((e) => e.k !== undefined);
    const byPar = [[], []];
    for (let i = 0; i < 3; i++) {
      const e = pp[i];
      const twinCone = !!(e.twin && e.f !== undefined);
      const twinBorder = !!(e.twin && st.mirrorDouble === 'two-border' && e.c !== undefined && (st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined));
      if (e.twin && !twinCone && !twinBorder) continue;
      const end = H.end[i];
      const refl = H.refl[(i + 1) % 3];
      const cut = e.c !== undefined ? st.cuts[e.c] : null;
      const isMir = !!(cut && cut.mir !== undefined);
      const isCr = !!(cut && cut.cross !== undefined);
      const edgeOk = !collar || st.mirrorDouble === 'half-funnel' || (st.mirrorDouble === 'two-border' && (isMir || isCr));
      const isRow = e.s !== undefined;
      const isEdge = e.c !== undefined && edgeOk && (isMir || cut.crown !== undefined || isCr);
      const halfLenLim = cut ? cut.len / 2 + 0.6 : 0;

      let cornerT = null, cuspCornerF = null;
      if (e.k !== undefined) {
        if (end.kind === 'cusp') {
          cuspCornerF = top ? mul(end.K, horo(0.25)) : end.K;
        } else {
          const P = end.P;
          if (top) {
            cornerT = frameToward(P, ORIGIN);
          } else {
            const idx = H.verts.indexOf(P);
            let q = P;
            for (let s = 1; s <= H.verts.length && dist(q, P) < 1e-9; s++) q = H.verts[(idx + s) % H.verts.length];
            cornerT = dist(q, P) > 1e-9 ? frameToward(P, q) : I3.slice();
          }
        }
      }

      for (let par = 0; par < 2; par++) {
        const evenM = par === 0 ? Ci : mul(Ci, refl);
        if (e.k !== undefined && end.kind === 'cusp') {
          const F = mul(top ? evenM : Ci, cuspCornerF);
          byPar[par].push({ kind: 4, k: e.k, F, p0: F[2], p1: F[5], p2: F[8] });
          continue;
        }
        if (e.k !== undefined) {
          const T = mul(top ? evenM : Ci, cornerT);
          byPar[par].push({ kind: 3, k: e.k, F: T, p0: T[2], p1: T[5], p2: T[8] });
          continue;
        }
        if (isRow) {
          const F = mul(evenM, end.K);
          byPar[par].push({ kind: 5, c: e.c, cNum: Number(e.c), cStr: String(e.c), s: e.s, halfLenLim, F, p0: F[2], p1: F[5], p2: F[8] });
        } else if (isEdge) {
          const F = mul(evenM, end.K);
          const bs = apply(F, BESIDE);
          byPar[par].push({ kind: 6, c: e.c, cNum: Number(e.c), cStr: String(e.c), halfLenLim, flip: det(F) < 0 ? 1 : 0, b0: bs[0], b1: bs[1], b2: bs[2], F, p0: F[2], p1: F[5], p2: F[8] });
        }
        if (twinCone) {
          const Te = mul(evenM, FLIP_X), E0 = H.end[0];
          if (E0.kind === 'cusp') {
            const F = mul(Te, E0.K);
            byPar[par].push({ kind: 2, f: e.f, F, p0: F[2], p1: F[5], p2: F[8] });
          } else {
            const p = apply(Te, E0.P);
            byPar[par].push({ kind: 1, f: e.f, F: Te, p0: p[0], p1: p[1], p2: p[2] });
          }
        } else if (e.f !== undefined && end.kind === 'cusp') {
          const F = mul(evenM, end.K);
          byPar[par].push({ kind: 2, f: e.f, F, p0: F[2], p1: F[5], p2: F[8] });
        } else if (e.f !== undefined) {
          const p = apply(evenM, end.P);
          byPar[par].push({ kind: 1, f: e.f, F: evenM, p0: p[0], p1: p[1], p2: p[2] });
        }
      }
    }
    meta[y] = byPar;
  }
  geo._jetMeta = meta;
  return meta;
}

/**
 * Fast exact hyperbolic anchor extraction when `jetNozzles` is called without a prebuilt scene.
 * Preserves the exact tile order, deduplication, nearest-copy selection, and room measurements of
 * calling `scene(model, SCENE_REACH[k], { cache: false })` + `jetAnchors(model, sc)`, while skipping
 * unused scene features (`segs`, `lines`, `funnels`, `ideal`, `tips`), avoiding per-tile matrix
 * multiplications for non-winning copies, and avoiding the wasted R=3.0 walk whenever R=4.4 proves
 * every feature is already present within R=3.0.
 */
function hyperbolicAnchors(model) {
  const { st, geo } = model;
  const feats = featuresOf(model);
  const meta = getJetMeta(geo, st);
  const start = tileHere(geo) || { y: st.root, par: 0, M: geo.M[st.root] };

  // Build descriptor slots matching jetAnchors(model, sc) feature order
  const slots = [];
  const coneSlot = new Map(), cuspSlot = new Map(), rowSlot = new Map(), edgeSlot = new Map(), cornerSlot = new Map();
  let hasPointFeat = false;
  for (let fi = 0; fi < feats.length; fi++) {
    const x = feats[fi], e = x.end || {};
    if (x.kind === 'cone') {
      hasPointFeat = true;
      const idx = slots.length;
      slots.push({ x, kind: 'cone', f: e.f, order: x.order, fi: x.i, cf: cornerFrame(geo, e.f) });
      coneSlot.set(e.f, idx);
    } else if (x.kind === 'cusp') {
      const idx = slots.length;
      slots.push({ x, kind: 'cusp', f: e.f, fi: x.i });
      cuspSlot.set(e.f, idx);
    } else if (x.kind === 'port') {
      const cut = st.cuts && st.cuts[e.c];
      const cStr = String(e.c);
      const idx = slots.length;
      slots.push({ x, kind: e.s === 0 ? 'port' : 'round', cStr, fi: x.i, len: cut ? cut.len : 0 });
      const prev = rowSlot.get(cStr);
      if (prev) prev.push(idx); else rowSlot.set(cStr, [idx]);
    } else if (x.kind === 'mirror' || x.kind === 'cross' || x.kind === 'funnel' || x.kind === 'halfFunnel') {
      const cut = st.cuts && st.cuts[e.c];
      const cStr = String(e.c);
      const idx = slots.length;
      slots.push({ x, kind: x.kind, cStr, fi: x.i, len: cut ? cut.len : 0, side: e.s });
      const prev = edgeSlot.get(cStr);
      if (prev) prev.push(idx); else edgeSlot.set(cStr, [idx]);
    } else if (x.kind === 'crown') {
      const cs = x.corners || [];
      for (let j = 0; j < cs.length; j++) {
        const k = cs[j];
        const ord = (x.orders && x.orders[j]) || 2;
        if (st.corners[k] !== Infinity) hasPointFeat = true;
        const idx = slots.length;
        slots.push({ x, kind: 'corner', k, ord, fi: x.i, sub: j });
        cornerSlot.set(k, idx);
      }
    } else if (x.kind === 'corner' || x.kind === 'ideal-corner') {
      if (x.kind === 'corner' && st.corners[e.k] !== Infinity) hasPointFeat = true;
      const idx = slots.length;
      slots.push({ x, kind: 'corner', k: e.k, ord: x.order, fi: x.i, sub: undefined });
      cornerSlot.set(e.k, idx);
    }
  }

  const nSlots = slots.length;
  const bestZ = new Float64Array(nSlots);
  const bestPx = new Float64Array(nSlots);
  const bestPy = new Float64Array(nSlots);
  const bestIdeal = new Uint8Array(nSlots);
  const bestTileIdx = new Int32Array(nSlots);
  const bestItem = new Array(nSlots);
  const foundInCheckR = new Uint8Array(nSlots);

  const collectAt = (R, checkR = 0) => {
    const zmax = Math.cosh(R), shmax = Math.sqrt(Math.max(0, zmax * zmax - 1));
    const zCuspLim = Math.cosh(R + 1.1);
    const checkZ = checkR > 0 ? Math.cosh(checkR) : 0;
    const checkCuspZ = checkR > 0 ? Math.cosh(checkR + 1.1) : 0;
    const coshLimCache = new Map();
    const getCoshLim = (lim) => { let v = coshLimCache.get(lim); if (v === undefined) { v = Math.cosh(R + lim); coshLimCache.set(lim, v); } return v; };
    const checkLimCache = checkR > 0 ? new Map() : null;
    const getCheckLim = (lim) => { let v = checkLimCache.get(lim); if (v === undefined) { v = Math.cosh(checkR + lim); checkLimCache.set(lim, v); } return v; };

    bestZ.fill(Infinity);
    bestTileIdx.fill(-1);
    bestIdeal.fill(0);
    foundInCheckR.fill(0);
    let ptCount = 0;

    const tileSeen = acquireJetTileSet(512);
    const seenP = acquireJetTileSet(256);
    const seenK = acquireJetTileSet(256);
    const seenC = acquireJetTileSet(64);
    const seenR = acquireJetTileSet(64);
    const seenE = acquireJetTileSet(64);

    try {
      // Seed walk identically to tilesNear(geo, R, { from: start })
      const m0 = start.M, c0 = geo.C[start.y];
      _jwMc[0] = m0[0] * c0[0] + m0[1] * c0[3] + m0[2] * c0[6];
      _jwMc[1] = m0[0] * c0[1] + m0[1] * c0[4] + m0[2] * c0[7];
      _jwMc[2] = m0[0] * c0[2] + m0[1] * c0[5] + m0[2] * c0[8];
      _jwMc[3] = m0[3] * c0[0] + m0[4] * c0[3] + m0[5] * c0[6];
      _jwMc[4] = m0[3] * c0[1] + m0[4] * c0[4] + m0[5] * c0[7];
      _jwMc[5] = m0[3] * c0[2] + m0[4] * c0[5] + m0[5] * c0[8];
      _jwMc[6] = m0[6] * c0[0] + m0[7] * c0[3] + m0[8] * c0[6];
      _jwMc[7] = m0[6] * c0[1] + m0[7] * c0[4] + m0[8] * c0[7];
      _jwMc[8] = m0[6] * c0[2] + m0[7] * c0[5] + m0[8] * c0[8];
      _jwY[0] = start.y;
      _jwPar[0] = start.par;
      _jwIn3[0] = checkR > 0 ? 1 : 0;
      _jwV3[0] = _jwMc[2]; _jwV3[1] = _jwMc[5]; _jwV3[2] = _jwMc[8];
      tileSeen.add(start.y, start.par, _jwV3);

      let qLen = 1;
      for (let q = 0; q < qLen && qLen < 60000; q++) {
        const ty = _jwY[q], tpar = _jwPar[q], tin3 = _jwIn3[q];
        const off = q * 9;
        const a0 = _jwMc[off], a1 = _jwMc[off + 1], a2 = _jwMc[off + 2];
        const a3 = _jwMc[off + 3], a4 = _jwMc[off + 4], a5 = _jwMc[off + 5];
        const a6 = _jwMc[off + 6], a7 = _jwMc[off + 7], a8 = _jwMc[off + 8];

        // Extract features for tile q in exact scene() order
        const items = meta[ty][tpar];
        for (let ii = 0; ii < items.length; ii++) {
          const it = items[ii];
          const pz = a6 * it.p0 + a7 * it.p1 + a8 * it.p2;
          const knd = it.kind;
          if (knd === 1) {
            // cone
            if (pz > zmax) continue;
            const px = a0 * it.p0 + a1 * it.p1 + a2 * it.p2;
            const py = a3 * it.p0 + a4 * it.p1 + a5 * it.p2;
            _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
            if (!seenP.add(it.f, 0, _jwV3)) continue;
            const pOff = ptCount * 3;
            if (pOff + 3 > _jwPtBuf.length) ensureJwPtCap(pOff + 3);
            _jwPtBuf[pOff] = px; _jwPtBuf[pOff + 1] = py; _jwPtBuf[pOff + 2] = pz;
            ptCount++;
            const sl = coneSlot.get(it.f);
            if (sl !== undefined) {
              if (tin3 && pz <= checkZ) foundInCheckR[sl] = 1;
              if (pz < bestZ[sl]) { bestZ[sl] = pz; bestPx[sl] = px; bestPy[sl] = py; bestTileIdx[sl] = q; bestItem[sl] = it; }
            }
          } else if (knd === 3) {
            // finite corner
            if (pz > zmax) continue;
            const px = a0 * it.p0 + a1 * it.p1 + a2 * it.p2;
            const py = a3 * it.p0 + a4 * it.p1 + a5 * it.p2;
            _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
            if (!seenK.add(it.k, 0, _jwV3)) continue;
            const pOff = ptCount * 3;
            if (pOff + 3 > _jwPtBuf.length) ensureJwPtCap(pOff + 3);
            _jwPtBuf[pOff] = px; _jwPtBuf[pOff + 1] = py; _jwPtBuf[pOff + 2] = pz;
            ptCount++;
            const sl = cornerSlot.get(it.k);
            if (sl !== undefined) {
              if (tin3 && pz <= checkZ) foundInCheckR[sl] = 1;
              if (pz < bestZ[sl]) { bestZ[sl] = pz; bestPx[sl] = px; bestPy[sl] = py; bestIdeal[sl] = 0; bestTileIdx[sl] = q; bestItem[sl] = it; }
            }
          } else if (knd === 4) {
            // ideal corner
            if (pz > zCuspLim) continue;
            const px = a0 * it.p0 + a1 * it.p1 + a2 * it.p2;
            const py = a3 * it.p0 + a4 * it.p1 + a5 * it.p2;
            _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
            if (!seenK.add(it.k, 0, _jwV3)) continue;
            const sl = cornerSlot.get(it.k);
            if (sl !== undefined) {
              if (tin3 && pz <= checkCuspZ) foundInCheckR[sl] = 1;
              if (pz < bestZ[sl]) { bestZ[sl] = pz; bestPx[sl] = px; bestPy[sl] = py; bestIdeal[sl] = 1; bestTileIdx[sl] = q; bestItem[sl] = it; }
            }
          } else if (knd === 2) {
            // cusp
            if (pz > zCuspLim) continue;
            const px = a0 * it.p0 + a1 * it.p1 + a2 * it.p2;
            const py = a3 * it.p0 + a4 * it.p1 + a5 * it.p2;
            _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
            if (!seenC.add(it.f, 0, _jwV3)) continue;
            const sl = cuspSlot.get(it.f);
            if (sl !== undefined) {
              if (tin3 && pz <= checkCuspZ) foundInCheckR[sl] = 1;
              if (pz < bestZ[sl]) { bestZ[sl] = pz; bestPx[sl] = px; bestPy[sl] = py; bestTileIdx[sl] = q; bestItem[sl] = it; }
            }
          } else if (knd === 5) {
            // row (handle waist)
            if (pz > getCoshLim(it.halfLenLim)) continue;
            const px = a0 * it.p0 + a1 * it.p1 + a2 * it.p2;
            const py = a3 * it.p0 + a4 * it.p1 + a5 * it.p2;
            _jwV3[0] = px; _jwV3[1] = py; _jwV3[2] = pz;
            if (!seenR.add(it.cNum, it.s, _jwV3)) continue;
            if (it.s === 0) {
              const sls = rowSlot.get(it.cStr);
              if (sls) {
                const in3Ok = tin3 && pz <= getCheckLim(it.halfLenLim);
                for (let si = 0; si < sls.length; si++) {
                  const sl = sls[si];
                  if (in3Ok) foundInCheckR[sl] = 1;
                  if (pz < bestZ[sl]) { bestZ[sl] = pz; bestPx[sl] = px; bestPy[sl] = py; bestTileIdx[sl] = q; bestItem[sl] = it; }
                }
              }
            }
          } else {
            // edge (mirror / cross / funnel / halfFunnel)
            if (pz > getCoshLim(it.halfLenLim)) continue;
            const px = a0 * it.p0 + a1 * it.p1 + a2 * it.p2;
            const py = a3 * it.p0 + a4 * it.p1 + a5 * it.p2;
            _jwV3[0] = a0 * it.b0 + a1 * it.b1 + a2 * it.b2;
            _jwV3[1] = a3 * it.b0 + a4 * it.b1 + a5 * it.b2;
            _jwV3[2] = a6 * it.b0 + a7 * it.b1 + a8 * it.b2;
            if (!seenE.add(it.cNum, it.flip, _jwV3)) continue;
            const sls = edgeSlot.get(it.cStr);
            if (sls) {
              const in3Ok = tin3 && pz <= getCheckLim(it.halfLenLim);
              for (let si = 0; si < sls.length; si++) {
                const sl = sls[si];
                if (in3Ok) foundInCheckR[sl] = 1;
                if (pz < bestZ[sl]) { bestZ[sl] = pz; bestPx[sl] = px; bestPy[sl] = py; bestTileIdx[sl] = q; bestItem[sl] = it; }
              }
            }
          }
        }

        // Expand neighbors identically to tilesNear(geo, R), computing cz & row-2 before full 3x3 mul
        const list = geo.nb[ty][tpar];
        for (let k = 0; k < list.length; k++) {
          const r = list[k], rM = r.Mc, H = geo.hc[r.y];
          const b2 = rM[2], b5 = rM[5], b8 = rM[8];
          const cz = a6 * b2 + a7 * b5 + a8 * b8;
          if (H.maxCoshR !== undefined && cz > (zmax * H.maxCoshR + shmax * H.maxSinhR) * (1 + 1e-9)) continue;
          const b0 = rM[0], b1 = rM[1], b3 = rM[3], b4 = rM[4], b6 = rM[6], b7 = rM[7];
          _jwTmpMc[6] = a6 * b0 + a7 * b3 + a8 * b6;
          _jwTmpMc[7] = a6 * b1 + a7 * b4 + a8 * b7;
          _jwTmpMc[8] = cz;
          const gap = coshGap(H, _jwTmpMc, zmax, shmax);
          if (!(gap <= zmax)) continue;
          const cx = a0 * b2 + a1 * b5 + a2 * b8;
          const cy = a3 * b2 + a4 * b5 + a5 * b8;
          _jwV3[0] = cx; _jwV3[1] = cy; _jwV3[2] = cz;
          if (!tileSeen.add(r.y, r.par, _jwV3, TileSet.slack(cz))) continue;
          if (qLen >= _jwCap) ensureJwCap(qLen + 1);
          const nOff = qLen * 9;
          _jwMc[nOff]     = a0 * b0 + a1 * b3 + a2 * b6;
          _jwMc[nOff + 1] = a0 * b1 + a1 * b4 + a2 * b7;
          _jwMc[nOff + 2] = cx;
          _jwMc[nOff + 3] = a3 * b0 + a4 * b3 + a5 * b6;
          _jwMc[nOff + 4] = a3 * b1 + a4 * b4 + a5 * b7;
          _jwMc[nOff + 5] = cy;
          _jwMc[nOff + 6] = _jwTmpMc[6];
          _jwMc[nOff + 7] = _jwTmpMc[7];
          _jwMc[nOff + 8] = cz;
          _jwY[qLen] = r.y;
          _jwPar[qLen] = r.par;
          _jwIn3[qLen] = tin3 && gap <= checkZ ? 1 : 0;
          qLen++;
          if (qLen >= 60000) break;
        }
      }

      let missing = 0, missingInCheck = 0;
      for (let sl = 0; sl < nSlots; sl++) {
        if (bestTileIdx[sl] < 0) missing++;
        if (!foundInCheckR[sl]) missingInCheck++;
      }

      const buildResult = () => {
        const out = [];
        out.missing = missing;
        const roomOf = (px, py, pz) => {
          const chOwn = Math.cosh(SELF(pz));
          let bestCh = Infinity;
          const n3 = ptCount * 3;
          for (let j = 0; j < n3; j += 3) {
            const ch = pz * _jwPtBuf[j + 2] - px * _jwPtBuf[j] - py * _jwPtBuf[j + 1];
            if (ch > chOwn && ch < bestCh) bestCh = ch;
          }
          return bestCh < Infinity ? Math.acosh(Math.max(1, bestCh)) : Infinity;
        };
        for (let sl = 0; sl < nSlots; sl++) {
          const tIdx = bestTileIdx[sl];
          if (tIdx < 0) continue;
          const s = slots[sl], it = bestItem[sl];
          const off = tIdx * 9;
          const Mc = [_jwMc[off], _jwMc[off + 1], _jwMc[off + 2], _jwMc[off + 3], _jwMc[off + 4], _jwMc[off + 5], _jwMc[off + 6], _jwMc[off + 7], _jwMc[off + 8]];
          const F = mul(Mc, it.F);
          if (s.kind === 'cone') {
            out.push({ kind: 'cone', order: s.order, B: mul(F, s.cf), fi: s.fi, room: roomOf(bestPx[sl], bestPy[sl], bestZ[sl]) });
          } else if (s.kind === 'cusp') {
            out.push({ kind: 'cusp', order: Infinity, B: F, fi: s.fi });
          } else if (s.kind === 'port' || s.kind === 'round') {
            out.push({ kind: s.kind, B: F, fi: s.fi, len: s.len });
          } else if (s.kind === 'corner') {
            const ideal = !!bestIdeal[sl];
            const rec = { kind: ideal ? 'ideal-corner' : 'corner', order: ideal ? Infinity : s.ord, B: F, fi: s.fi, room: ideal ? Infinity : roomOf(bestPx[sl], bestPy[sl], bestZ[sl]) };
            if (s.sub !== undefined) rec.sub = s.sub;
            out.push(rec);
          } else {
            out.push({ kind: s.kind, B: F, fi: s.fi, len: s.len, side: s.side });
          }
        }
        return out;
      };

      return { missing, missingInCheck, buildResult };
    } finally {
      releaseJetTileSet(tileSeen);
      releaseJetTileSet(seenP);
      releaseJetTileSet(seenK);
      releaseJetTileSet(seenC);
      releaseJetTileSet(seenR);
      releaseJetTileSet(seenE);
    }
  };

  if (hasPointFeat) {
    // Almost every surface finds all features within R=3.0 and then steps to R=4.4 for roomOf;
    // check R=4.4 directly while proving R=3.0 coverage in the same single walk!
    const r1 = collectAt(SCENE_REACH[1], SCENE_REACH[0]);
    if (r1.missing === 0 && r1.missingInCheck === 0) return r1.buildResult();
    if (r1.missing === 0) {
      // Rare: all found at 4.4, check if 3.0 actually missed any (if so, step to 5.8)
      let anyBeyond3 = false;
      const z3 = Math.cosh(SCENE_REACH[0]);
      for (let sl = 0; sl < nSlots; sl++) {
        if (!foundInCheckR[sl] && slots[sl].kind === 'cone' && bestZ[sl] > z3) { anyBeyond3 = true; break; }
      }
      if (!anyBeyond3) {
        const r0 = collectAt(SCENE_REACH[0]);
        if (r0.missing === 0) return collectAt(SCENE_REACH[1]).buildResult();
      }
      return collectAt(SCENE_REACH[2]).buildResult();
    }
    // Missing at 4.4 too -> continue from k = 2 (5.8, 7.2)
    for (let k = 2; k < SCENE_REACH.length; k++) {
      const rk = collectAt(SCENE_REACH[k]);
      if (rk.missing === 0) {
        if (k + 1 < SCENE_REACH.length) return collectAt(SCENE_REACH[k + 1]).buildResult();
        return rk.buildResult();
      }
      if (k === SCENE_REACH.length - 1) return rk.buildResult();
    }
  }

  let last = null;
  for (let k = 0; k < SCENE_REACH.length; k++) {
    last = collectAt(SCENE_REACH[k]);
    if (last.missing === 0) return last.buildResult();
  }
  return last ? last.buildResult() : Object.assign([], { missing: nSlots });
}

/** The picture's frame of every feature that carries a jet: [{ kind, order, B, fi, len? }]. */
export function jetAnchors(model, sc) {
  const K = model.kind, out = [];
  if (K === 'B' || !sc) return out;
  const height = K === 'H' ? (c) => c.p[2] : K === 'E' ? (c) => Math.hypot(c.p[0], c.p[1]) : (c) => -c.p[2];
  // (the copy nearest the picture's middle: every copy would do, and this one is the best conditioned)
  const nearest = (list, ok) => { let best = null, hb = Infinity; for (const c of list || []) { if (!ok(c)) continue; const h = height(c); if (h < hb) { hb = h; best = c; } } return best; };
  const eq = (a, b) => String(a) === String(b);
  // (how far the nearest other point feature stands, or the nearest other copy of this one. The scene lists a
  // point once for every tile that meets it, so the point itself is in the list too, and it must be told from a
  // neighbour by its distance: 0 in exact numbers, but on the hyperboloid a point that stands at the height h is
  // some 2e-6 h from itself once a slider has been dragged for long (the picture's frame is then off by 1e-12, the
  // product of two such points by 1e-12 h^2, and a distance is the root of twice that). A far cone point of 234567
  // stands at h = 40 and read 1e-4 to 2e-4 from itself. So: under SELF(h) is the point itself.)
  const roomOf = K === 'H'
    ? (p) => {
      const p0 = p[0], p1 = p[1], p2 = p[2], chOwn = Math.cosh(SELF(p2));
      let bestCh = Infinity;
      for (const list of [sc.cones, sc.corners]) {
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const q = list[i];
          if (q.ideal) continue;
          const qp = q.p, ch = p2 * qp[2] - p0 * qp[0] - p1 * qp[1];
          if (ch > chOwn && ch < bestCh) bestCh = ch;
        }
      }
      return bestCh < Infinity ? Math.acosh(Math.max(1, bestCh)) : Infinity;
    }
    : K === 'E'
    ? (p) => {
      let best = Infinity;
      for (const q of sc.cones || []) {
        if (q.ideal) continue;
        const d = Math.hypot(p[0] - q.p[0], p[1] - q.p[1]);
        if (d > 1e-5 && d < best) best = d;
      }
      return best;
    }
    : (p) => {
      const cosOwn = Math.cos(1e-5);
      let bestDot = -Infinity;
      for (const q of sc.cones || []) {
        if (q.ideal) continue;
        const dp = clamp(p[0] * q.p[0] + p[1] * q.p[1] + p[2] * q.p[2], -1, 1);
        if (dp < cosOwn && dp > bestDot) bestDot = dp;
      }
      return bestDot > -Infinity ? Math.acos(bestDot) : Infinity;
    };
  out.missing = 0;
  if (K === 'H') {
    const st = model.st, feats = featuresOf(model);
    const take = (c, a) => { if (c) out.push(a(c)); else out.missing++; };
    for (const x of feats) {
      const e = x.end || {};
      if (x.kind === 'cone') {
        take(nearest(sc.cones, (q) => q.f === e.f), (c) => ({ kind: 'cone', order: x.order, B: st.elementary ? c.T : mul(c.T, cornerFrame(model.geo, e.f)), fi: x.i, room: roomOf(c.p) }));
      } else if (x.kind === 'cusp') {
        take(nearest(sc.cusps, (q) => q.f === e.f), (c) => ({ kind: 'cusp', order: Infinity, B: c.F, fi: x.i }));
      } else if (x.kind === 'port') {
        // (a handle is two ports and two jets, both laid from the frame of its first side: one blows through the
        // waist, the other round it, half the waist further on)
        const cut = st.cuts && st.cuts[e.c];
        take(nearest(sc.rows, (q) => eq(q.c, e.c) && q.s === 0), (r) => ({ kind: e.s === 0 ? 'port' : 'round', B: r.F, fi: x.i, len: cut ? cut.len : 0 }));
      } else if (x.kind === 'mirror' || x.kind === 'cross' || x.kind === 'funnel' || x.kind === 'halfFunnel') {
        const cut = st.cuts && st.cuts[e.c];
        take(nearest(sc.edges, (q) => eq(q.c, e.c) && (e.s === undefined || q.s === undefined || q.s === e.s)), (r) => ({ kind: x.kind, B: r.F, fi: x.i, len: cut ? cut.len : 0, side: e.s }));
      } else if (x.kind === 'crown') {
        (x.corners || []).forEach((k, j) => {
          take(nearest(sc.corners, (q) => q.k === k), (c) => ({ kind: c.ideal ? 'ideal-corner' : 'corner', order: c.ideal ? Infinity : (x.orders && x.orders[j]) || 2, B: c.T, fi: x.i, sub: j, room: c.ideal ? Infinity : roomOf(c.p) }));
        });
      } else if (x.kind === 'corner' || x.kind === 'ideal-corner') {
        take(nearest(sc.corners, (q) => q.k === e.k), (c) => ({ kind: c.ideal ? 'ideal-corner' : 'corner', order: c.ideal ? Infinity : x.order, B: c.T, fi: x.i, room: c.ideal ? Infinity : roomOf(c.p) }));
      }
    }
    return out;
  }
  // (the plane and the sphere: the scene lists the point features as `cones`, the line features as `rims`, and
  // their `f` is the feature's own number)
  const seenP = new Set(), seenR = new Set(), orders = (model.st && model.st.orders) || [];
  const points = [], lines = [];
  const ro = K === 'E' && sc.rosette ? sc.rosette : null;
  for (const c of sc.cones || []) if (!seenP.has(c.f)) { seenP.add(c.f); points.push(c.f); }
  for (const c of sc.rims || []) if (!seenR.has(c.f)) { seenR.add(c.f); lines.push(c.f); }
  for (const f of points) {
    const c = nearest(sc.cones, (q) => q.f === f);
    // (the plain plane, •: its one point is the picture's own and no point of the group. The dot's jets are all it has.)
    if (ro && c.port) continue;
    const order = c.order || orders[f] || 1;
    // (the flat 2222 of flat.js lists a cone point with its tile's frame: its own frame is at the point)
    const B = K === 'E' && !model.euclid ? [1, 0, c.p[0], 0, 1, c.p[1], 0, 0, 1] : c.T;
    out.push({ kind: c.corner ? 'corner' : c.port || !(order >= 2) ? 'free' : 'cone', order, B, fi: f, room: roomOf(c.p) });
  }
  for (const f of lines) {
    const c = nearest(sc.rims, (q) => q.f === f);
    // (on the sphere the scene's frame of a line stands at the line's pole, the line being its equator: the frame
    // on the line itself, heading along it with that pole to its left, is this one)
    out.push({ kind: c.kind === 'cross' ? 'cross' : c.kind === 'end' ? 'end' : 'mirror', B: K === 'S' ? mul(c.T, [0, 0, 1, 1, 0, 0, 0, 1, 0]) : c.T, fi: f });
  }
  if (ro) {
    // (a rosette's dot: it stands nowhere in the plane, so its frame is the kept point's, with the model's own axes)
    const end = featuresOf(model).find((x) => x.kind === 'end'), c = 0.5 * ROSETTE_CELL;
    if (end) out.push({ kind: 'dot', order: Infinity, B: mul(model.st.view, [1, 0, c, 0, 1, c, 0, 0, 1]), fi: end.i, n: ro.n || 1, mirror: !!ro.mirror });
  }
  out.sort((a, b) => a.fi - b.fi);
  return out;
}

/** Whether two points of the domain's own plane are the group's images of one another. */
function sameOrbit(domain, a, b) {
  if (domain.kind === 'H') {
    const fa = foldPoint(domain, a).q, fb = foldPoint(domain, b).q;
    return Math.hypot(fa[0] - fb[0], fa[1] - fb[1]) < 2e-5 * (1 + fa[2]);
  }
  if (domain.kind === 'S') {
    const fa = foldSpherePoint(domain, a).q, fb = foldSpherePoint(domain, b).q;
    return Math.hypot(fa[0] - fb[0], fa[1] - fb[1], fa[2] - fb[2]) < 2e-5;
  }
  const [ia, ib, ic, id] = domain.inv;
  const uv = (p) => [ia * p[0] + ib * p[1], (domain.frieze ? 0.5 : 0) + ic * p[0] + id * p[1]];
  const ua = uv(a), ub = uv(b);
  for (const s of domain.syms) {
    let du = s.M[0] * ua[0] + s.M[1] * ua[1] + s.t[0] - ub[0], dv = s.M[2] * ua[0] + s.M[3] * ua[1] + s.t[1] - ub[1];
    // (a rosette has no translation: its square is not rolled up)
    if (!domain.rosette) du -= Math.round(du);
    if (!domain.frieze && !domain.rosette) dv -= Math.round(dv);
    if (Math.hypot(du * domain.e1[0] + dv * domain.e2[0], du * domain.e1[1] + dv * domain.e2[1]) < 2e-5) return true;
  }
  return false;
}

/**
 * Whether the point x of the domain's own plane lies in a mirror image of the fluid's home ground: the group's
 * element that carries x home turns the plane over. (Home: the fundamental polygon of a hyperbolic surface; on the
 * sphere and the plane, the points nearer the domain's own marked point than any image of it.)
 */
function mirrored(domain, x) {
  if (domain.kind === 'H') return !!foldPoint(domain, x).flip;
  if (domain.kind === 'S') return !!foldSpherePoint(domain, x).flip;
  const [ia, ib, ic, id] = domain.inv, u = ia * x[0] + ib * x[1], v = (domain.frieze ? 0.5 : 0) + ic * x[0] + id * x[1], c = domain.uv0 || [0.5, 0.5];
  let best = Infinity, flip = false;
  for (const s of domain.syms || []) {
    let du = s.M[0] * u + s.M[1] * v + s.t[0] - c[0], dv = s.M[2] * u + s.M[3] * v + s.t[1] - c[1];
    if (!domain.rosette) du -= Math.round(du);
    if (!domain.frieze && !domain.rosette) dv -= Math.round(dv);
    const d = Math.hypot(du * domain.e1[0] + dv * domain.e2[0], du * domain.e1[1] + dv * domain.e2[1]);
    if (d < best - 1e-9) { best = d; flip = (s.det !== undefined ? s.det : s.M[0] * s.M[3] - s.M[1] * s.M[2]) < 0; }
  }
  return flip;
}

/** Whether a point of the plane is its own image under a symmetry other than the identity (it lies on a mirror, or is a centre of rotation). */
function fixedBySymmetry(domain, p) {
  if (domain.kind !== 'E' || !domain.syms) return false;
  const [ia, ib, ic, id] = domain.inv, u = ia * p[0] + ib * p[1], v = (domain.frieze ? 0.5 : 0) + ic * p[0] + id * p[1];
  let n = 0;
  for (const s of domain.syms) {
    let du = s.M[0] * u + s.M[1] * v + s.t[0] - u, dv = s.M[2] * u + s.M[3] * v + s.t[1] - v;
    if (!domain.rosette) du -= Math.round(du);
    if (!domain.frieze && !domain.rosette) dv -= Math.round(dv);
    if (Math.hypot(du * domain.e1[0] + dv * domain.e2[0], du * domain.e1[1] + dv * domain.e2[1]) < 2e-5) n++;
  }
  return n > 1;
}

/**
 * The frame of every feature that carries a jet, as the picture has it (jetAnchors), and the motion that takes the
 * picture to the fluid's own ground.
 */
function anchorsIn(model, domain, sc = null) {
  const K = domain.kind;
  let anchors = null;
  if (sc) anchors = jetAnchors(model, sc);
  else if (K !== 'H') anchors = jetAnchors(model, scene(model, 3.2, { cache: false }));
  else if (model.st && model.st.elementary) {
    let k = 0;
    for (; k < SCENE_REACH.length; k++) { anchors = jetAnchors(model, scene(model, SCENE_REACH[k], { cache: false })); if (!anchors.missing) break; }
  } else {
    anchors = hyperbolicAnchors(model);
  }
  const P2D = K === 'H' ? picToDomMatrix(model, domain).M : K === 'E' ? invE(model.st.view) : transpose(model.st.view || I3);
  return { anchors, P2D };
}

/**
 * Every feature's own frame on the fluid's ground, for a print that sets out from the features themselves
 * (geodesics.js): [{ kind, fi, order, sub, D, len, side, whole }].
 *   D      the frame (its columns: heading, left, place). A point's stands on the point. A line's (a mirror, a
 *          crosscap, a cuff, the waist of a handle, the edge of a frieze) stands on the line and heads along it,
 *          with the surface to its left. A cusp's stands on its horocycle of length 1 and heads along it, the cusp
 *          to its right.
 *   whole  a line's length before it closes on itself: where a point beside it comes back to itself (0 where it
 *          does not, or is not known)
 */
export function jetFrames(model, domain, sc = null) {
  if (!model || !domain || model.kind === 'B') return [];
  const K = domain.kind, step = STEP[K];
  const { anchors, P2D } = anchorsIn(model, domain, sc);
  const out = [];
  const lined = (k) => k === 'mirror' || k === 'cross' || k === 'funnel' || k === 'halfFunnel' || k === 'port' || k === 'round' || k === 'end';
  // (a point beside the line: `along` it from the frame's origin, then `off` to its left)
  const beside = (F, along, off) => apply(mul(F, mul(step(along), mul(rot(Math.PI / 2), step(off)))), [0, 0, 1]);
  for (const a of anchors || []) {
    const D = mul(P2D, a.B);
    if (!D.every(Number.isFinite)) continue;
    let whole = 0;
    if (lined(a.kind)) {
      // (the line's own length where the surface says it; on a flat surface the shortest translation along it; on
      // a sphere a great circle. A crosscap's glide brings a point back to its own side after twice its length,
      // and a mirror that a half turn stands on after half.)
      let base = a.len > 0 ? a.len : 0;
      if (K === 'S') base = TAU;
      else if (K === 'E' && !(base > 0)) {
        const tx = D[0], ty = D[3], tl = Math.hypot(tx, ty) || 1;
        let best = Infinity;
        for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
          if (!i && !j) continue;
          const vx = i * domain.e1[0] + j * domain.e2[0], vy = i * domain.e1[1] + j * domain.e2[1], l = Math.hypot(vx, vy);
          if (Math.abs(vx * ty - vy * tx) / tl < 1e-6 * (1 + l) && l < best) best = l;
        }
        base = best < Infinity ? best : 0;
      }
      // (a hyperbolic surface says how long each of its lines is, and that is where a point beside it comes back:
      // asked of the plane instead, far out where places are not known so well, the answer came out double at
      // one Length of a slider and the line's comb leapt)
      if (K === 'H' && base > 0) whole = base;
      else if (base > 0) {
        const off = K === 'S' ? 0.05 : Math.min(0.08, 0.05 * base), home = beside(D, 0, off);
        // (a great circle that a turn of the sphere slides along itself closes after a part of its round)
        const tries = K === 'S' ? Array.from({ length: 12 }, (_, i) => TAU / (12 - i)) : [0.5, 1, 2].map((k) => k * base);
        // (where none of them is found to close it, far out in the plane where places are not known so well, the
        // line's own length stands)
        whole = tries.find((w) => sameOrbit(domain, home, beside(D, w, off))) || (K === 'S' ? TAU : base);
      }
    }
    out.push({ kind: a.kind, fi: a.fi, order: a.order, sub: a.sub || 0, D, len: a.len || 0, side: a.side, whole });
  }
  return out;
}

/**
 * The nozzles of a surface, as frames in the plane the fluid's domain is drawn in (before folding): each
 * { kind, fi, J, sway, tilt, gain } with J the frame (origin where the ink enters, x axis the way it blows).
 */
export function jetNozzles(model, domain, sc = null) {
  if (!model || !domain || model.kind === 'B') return [];
  const K = domain.kind, step = STEP[K], sn = SINE[K], asn = ASINE[K];
  // (a feature far from the picture's middle, as a handle of a surface of many: the scene is listed further out
  // until it holds a copy of every feature. And then one step further where a feature is a point: its room is the
  // distance to its nearest neighbour in the list, and a list that ends just beyond the feature has that
  // neighbour at some lengths of a slider and not at others. On 33∗23 a corner's room read 1.37 and 2.71 by turns
  // while a Length ran from 4.26 to 4.52, and its jet changed width by a third at a stroke, twice.)
  const { anchors, P2D } = anchorsIn(model, domain, sc);
  // (how many jets there will be. A mirror or a crosscap that is all the surface has gets several along its
  // line, and two where there is one other feature; a featureless surface gets two or three; a cusp has two.)
  const isLine = (a) => a.kind === 'mirror' || a.kind === 'cross';
  const bodiless = K === 'H' && ((model.st && !!model.st.elementary) || !(bodyArea(model) > 0.01));
  const onLine = (a) => (!isLine(a) ? 1 : anchors.length === 1 ? Math.max(1, Math.round(TUNE.few)) : anchors.length === 2 && K === 'H' && a.len > 0 ? 2 : 1);
  const twice = (a) => ((a.kind === 'cusp' || a.kind === 'ideal-corner') && TUNE.cusp === 'both') || ((a.kind === 'funnel' || a.kind === 'halfFunnel') && TUNE.out && !bodiless && K === 'H');
  const count = anchors.reduce((n, a) => n + (a.kind === 'free' ? (K === 'S' ? 4 : 2) : twice(a) ? 2 : onLine(a)), 0);
  // (a funnel is room too: its flare, out to TUNE.flare from its cuff)
  const flare = K !== 'H' ? 0 : anchors.reduce((s, a) => s + ((a.kind === 'funnel' || a.kind === 'halfFunnel') && a.len > 0 ? (a.kind === 'halfFunnel' ? 0.5 : 1) * a.len * Math.sinh(TUNE.flare) : 0), 0);
  const r0 = jetBase(model, domain, count, flare) * TUNE.wide, out = [];
  const at = (F, rho, phi) => apply(mul(F, mul(rot(phi), step(rho))), [0, 0, 1]);
  const polar = (F, rho, phi, tilt = 0) => mul(F, mul(rot(phi), mul(step(rho), rot(tilt))));
  // (beside a line: `along` it from the frame's origin, then `off` to its left, heading away from it)
  const beside = (F, along, off, tilt = 0) => mul(F, mul(step(along), mul(rot(off >= 0 ? Math.PI / 2 : -Math.PI / 2), mul(step(Math.abs(off)), rot(tilt)))));
  for (const a of anchors) {
    const D = mul(P2D, a.B);
    if (!D.every(Number.isFinite)) continue;
    // (as wide as the fluid's grid can carry where the feature stands: its cells grow towards the rim of the disc)
    const r = K === 'H' ? Math.min(2.2 * r0, Math.max(r0, 1.3 * cellAt(domain, toDisc(foldPoint(domain, [D[2], D[5], D[8]]).q)))) : r0;
    // (`part`: which corner of its crown this is. Two corners of one crown share the crown's number, and a name
    // must tell them apart whichever of them is on the surface's own ground and whichever is stood in for.)
    const push = (J, more) => out.push({ kind: a.kind, fi: a.fi, order: a.order, part: (a.kind === 'corner' || a.kind === 'ideal-corner') && a.sub ? a.sub : 0, J, radius: r, base: r0, sway: 0.45, gain: 1, ...more });
    // (the well on a point feature: ink and no push, on the point itself. Round a centre of order n the fluid can
    // only turn, and what crosses it does so n ways at once, slower than any power below n - 1 of the distance:
    // no stream, however it is aimed, carries ink onto the point. So the point has ink of its own.)
    const well = TUNE.well > 0 ? [{ J: D, radius: TUNE.well * r }] : [];
    // (the n streams round a point of order n share TUNE.share nozzles' width between them)
    const slim = (n) => r * clamp(TUNE.share / Math.max(1, n), TUNE.thin, 1);
    // Streams that start side by side push one another's way out shut (a ring of them is a source, and the fluid
    // is incompressible): a nozzle stands APART nozzle radii from its nearest copy, so that the fluid can come
    // back in between. Where the feature has no room for that (40% of the way to the next one), the nozzle is
    // made narrower instead, down to THIN of its width, and only then set closer.
    const fit = (half, from = r) => {
      const cap = sn(Math.min(0.42 * (a.room || Infinity), K === 'S' ? 1.2 : 2.2));
      let rj = from, sh = (TUNE.apart * sn(rj)) / (2 * half);
      if (sh > cap) { rj = Math.max(TUNE.thin * r, Math.min(rj, (cap * 2 * half) / TUNE.apart)); sh = Math.min(cap, (TUNE.apart * sn(rj)) / (2 * half)); }
      return { rj, rho: asn(Math.max(sh, 1.2 * sn(rj))) };
    };
    // (a cusp has no end, and a stream that goes up it turns back where the cusp is as narrow as the stream: the
    // wells stand beyond that, one above another, each as wide as the cusp is there)
    // (`width`: how wide the cusp is on that horocycle: 1, or the half of it that lies between two mirrors. The
    // wells begin where the cusp is TUNE.brim nozzle radii round, which is as far up as a stream goes before it
    // turns back, and are in the ink's two tones in turn.)
    const deepWells = (F, width = 1) => {
      if (!(TUNE.well > 0)) return [];
      const d0 = Math.max(0.5, Math.log(width / Math.max(1e-6, TUNE.brim * r))), R = TUNE.bore, n = Math.max(0, Math.round(TUNE.deep));
      return Array.from({ length: n }, (_, k) => ({ J: mul(F, step(d0 + R * (1 + 1.5 * k))), radius: R, deep: k === n - 1 ? 2 : 1, tone: k % 2 }));
    };
    if (a.kind === 'cone') {
      // n nozzles round the point: 2 sinh(rho) sin(pi / n) from one to the next
      const n = a.order, { rj, rho } = fit(Math.sin(Math.PI / n), slim(n));
      // (where round the point: the frame's own axis runs to a neighbour, and nozzles that all stand on such
      // lines, or midway between two of them, make a picture with mirrors the surface does not have. The n
      // nozzles are a turn / n apart, so the lines a mirror could lie on are half of that apart, and the lines
      // midway between those a quarter: each nozzle stands near a quarter or three quarters of the way from one
      // line to the next, a little more or less by the feature's number, and so 0.15 of the way or more from all.)
      const phi = TUNE.spin ? (Math.PI / n) * ((a.fi % 2 ? 0.75 : 0.25) + 0.2 * (wrap01(0.37 + 0.618034 * a.fi) - 0.5)) : 0;
      push(polar(D, rho, phi, TUNE.tilt), { radius: rj, sway: 0.4, turn: 1, wells: well });
    } else if (a.kind === 'corner') {
      // the middle of a wedge: is the frame's x axis a mirror (it is, on a crown), or a bisector (two borders)?
      const n = a.order, w = Math.PI / n, probe = Math.max(2.5 * r, 0.02);
      const onMirror = sameOrbit(domain, at(D, probe, 0.31 * w), at(D, probe, -0.31 * w));
      // (the wedge runs from the angle lo to lo + w in the frame's own measure. A nozzle on its bisector, blowing
      // out along it, makes a picture that the bisector mirrors too, and every corner keeps its ink to itself.
      // So it stands TUNE.lean of the way across, and blows out beside the nearer mirror and a little into the
      // wedge: what comes back comes back along the other mirror, and brings the next corner's ink with it.)
      const lo = onMirror ? 0 : -w / 2, lean = clamp(TUNE.lean, 0.12, 0.5);
      // (which mirror: the one that has the surface on its left as one leaves the corner, on the fluid's home
      // ground. Every corner of a kaleidoscope then sends its stream along the mirror to the next corner, the
      // streams follow one another round the boundary, and each corner is swept by the stream of the one before.
      // The frame may be a mirror image, and so may the copy of the ground this wedge is: both are asked.)
      const turned = mirrored(domain, at(D, probe, lo + w / 2)) !== (det3(D) < 0);
      // (a spherical corner of order 2 has mirrors at right angles: setting effLean away from the nearest mirror
      // avoids collapsing the two mirrored jets onto each other at the corner well — fixing the 2*2 / 3*2 saddle pinch.)
      const effLean = K === 'S' && n === 2 ? Math.max(lean, 0.44) : lean;
      const { rj, rho } = fit(Math.sin((1 - effLean) * w), slim(n));
      // (`wedge`: where the corner's wedge lies in the frame's own measure, from lo to lo + w: geodesics.js sends its rays across it)
      push(polar(D, rho, lo + (turned ? 1 - effLean : effLean) * w, (turned ? -1 : 1) * (effLean < 0.5 ? TUNE.slant : 0)), { radius: rj, sway: Math.min(0.55, 0.42 * w + 0.12), gain: 1, wells: well, wedge: [lo, w] });
    } else if (a.kind === 'cusp' && K === 'H') {
      // Two jets. One stands inside the horocycle of length 1, where no other feature can (the turns are e^-d
      // apart there), and blows up the cusp and a little round it; what goes up a dead end comes back down beside
      // it. The other stands half a turn further on and just outside that horocycle, and blows out into the
      // body of the surface.
      if (TUNE.cusp !== 'out') {
        const d = clamp(TUNE.depth, 0, Math.max(0, -Math.log(Math.min(1, TUNE.apart * r))));
        push(mul(D, mul(rot(-Math.PI / 2), mul(step(d), rot(TUNE.pitch)))), { sway: 0.45, gain: 1.1, up: 1, wells: deepWells(mul(D, rot(-Math.PI / 2))) });
      }
      if (TUNE.cusp !== 'in') {
        const h = Math.max(0.12, Math.log(Math.max(1, 3.2 * r)));
        push(mul(D, mul(horo(0.5), mul(rot(Math.PI / 2), mul(step(h), rot(0.35))))), { sway: 0.45, sub: 1 });
      }
    } else if (a.kind === 'ideal-corner' && K === 'H') {
      // The same two in the middle of the strip ahead of the line the frame stands on (the strips are half a unit
      // wide on that horocycle, and 0.5 e^h wide h outside it): one blows into the corner, one out of it.
      const h = Math.max(0, Math.log(Math.max(1, 2 * TUNE.apart * r)));
      if (TUNE.cusp !== 'out') push(mul(D, mul(horo(0.25), mul(rot(Math.PI / 2), mul(step(h), rot(Math.PI))))), { sway: 0.3, up: 1, wells: deepWells(mul(D, mul(horo(0.25), rot(-Math.PI / 2))), 0.5) });
      if (TUNE.cusp !== 'in') push(mul(D, mul(horo(0.25), mul(rot(Math.PI / 2), step(h + Math.max(0.3, 5 * r))))), { sway: 0.3, gain: 0.85, sub: 1 });
    } else if (a.kind === 'port') {
      // on the waist, blowing through it and a little along it
      push(mul(D, rot(Math.PI / 2 - 0.5)), { sway: 0.4, gain: 1.15 });
    } else if (a.kind === 'round') {
      // half the waist further on, blowing along it and a little off it: round the handle
      push(mul(D, mul(step(0.5 * (a.len || 2)), rot(-0.35))), { sway: 0.4, gain: 1.15 });
    } else if (a.kind === 'mirror' || a.kind === 'cross') {
      const n = onLine(a);
      if (n > 1) {
        // (jets evenly along the line; a crosscap's glide shows each again half the line further on, on the
        // other side. How long the line is before it closes: the first of these that brings a point beside it
        // back onto itself.)
        const off = 1.6 * r, home = at(beside(D, 0, off, 0), 0, 0);
        const whole = K === 'S' ? TAU : [0.5, 1, 2].map((k) => k * (a.len || 2)).find((w) => sameOrbit(domain, home, at(beside(D, w, off, 0), 0, 0))) || a.len || 2;
        for (let k = 0; k < n; k++) out.push({ kind: a.kind, fi: a.fi + k, order: a.order, J: beside(D, (whole * k) / n, off, 0.55), radius: r, base: r0, sway: 0.5, gain: 1 });
      } else push(beside(D, 0, 1.3 * r, 0), { sway: a.kind === 'mirror' ? 0.75 : 0.55 });
    } else if (a.kind === 'funnel' && bodiless) {
      // (a surface that is all funnel: there is no body to blow into. Its jets blow along the core instead: on
      // ff one each side of it, opposite ways and half the core apart, so that the two sides slide past one
      // another all the way round.)
      // (where the core carries cone points, as on 22f, the jet stands midway between two of them: a quarter of
      // the cuff on from the FIRST cone point, along the frame's own heading. Which copy of that point the scene
      // lists makes no difference then, the copies being a whole cuff apart; midway between the two listed points
      // would be one of two places, mirror images of one another, and the choice would flip under a slider.)
      const on = anchors.filter((b) => b.kind === 'cone').map((b) => { const E = mul(P2D, b.B); return coordOn(D, [E[2], E[5], E[8]]); }).filter(Number.isFinite);
      const cuff = a.len > 0 ? a.len : on.length >= 2 ? 2 * Math.abs(on[1] - on[0]) : 2.4;
      const mid = on.length >= 2 ? on[0] + 0.25 * cuff : a.side ? 0.5 * (a.len || 2.4) : 0;
      push(beside(D, mid, 1.5 * r, -(Math.PI / 2 - clamp(TUNE.splay, 0, 1.2))), { sway: 0.35 });
    } else if (a.kind === 'funnel') {
      push(beside(D, 0, 0.5 * r, 0.4), { sway: 0.45 });
      // (and one half the cuff further on, on its other side, blowing out along the flare: the flare is as much
      // of the surface as the body is, and what the first jet sends into the body does not come out here)
      if (twice(a)) push(beside(D, 0.5 * (a.len || 2.4), -0.5 * r, -0.4), { sway: 0.45, sub: 1, up: 1 });
    } else if (a.kind === 'halfFunnel') {
      // (the cuff runs between two mirrors, a quarter of its doubled length each way from the middle of its half)
      push(beside(D, 0.25 * (a.len || 2.4), 0.5 * r, 0), { sway: 0.5, gain: 0.85 });
      if (twice(a)) push(beside(D, 0.25 * (a.len || 2.4), -1.2 * r, -0.3), { sway: 0.5, gain: 0.85, sub: 1, up: 1 });
    } else if (a.kind === 'dot') {
      // A rosette's dot. D stands at the kept point with the model's own axes; the upright mirror, where there are
      // mirrors, is its y axis.
      const n = a.n || 1, ring = ROSETTE_RING, plain = (rho, phi, tilt, more) => push(polar(D, rho, phi, tilt), { sway: 0.4, gain: 1, ...more });
      if (a.mirror && n >= 2) {
        // (the corner's own stream goes out TUNE.lean of the way across the wedge, from the mirror that has the
        // ground on its left; the dot's comes in as far from the wedge's other mirror, and a little into the wedge)
        const Dc = mul(D, rot(Math.PI / 2)), w = Math.PI / n, lean = clamp(TUNE.lean, 0.12, 0.5), probe = Math.max(2.5 * r, 0.02);
        const turned = mirrored(domain, at(Dc, probe, w / 2)) !== (det3(Dc) < 0);
        push(polar(Dc, ring, (turned ? lean : 1 - lean) * w, Math.PI + (turned ? 1 : -1) * 0.3), { sway: Math.min(0.5, 0.42 * w + 0.12), gain: 1 });
      } else if (a.mirror) {
        // (one mirror: down the line from above and up it from below, a little off it, not alike)
        plain(ring, Math.PI / 2 + 0.2, Math.PI + 0.25, { sway: 0.45 });
        plain(0.9 * ring, -Math.PI / 2 - 0.27, Math.PI - 0.35, { sway: 0.45, sub: 1 });
      } else if (n >= 2) {
        // (the point's pinwheel blows out and round one way; the dot's jets come in turned the other way, from
        // between two of its arms as they stand at the ring. A half turn has two of them: its arms are far apart.)
        const turn = (2 * Math.PI) / n;
        plain(ring, 0.62 * turn, Math.PI + 0.8, {});
        if (n === 2) plain(0.82 * ring, 0.17 * turn, Math.PI + 0.65, { sub: 1 });
      } else {
        // (nothing but the plane: three jets, each in its own colour, unevenly round the middle, each blowing past it.
        // They stand about the ring, so that their ink goes across the whole picture: it is all plane since his note
        // of Sat 5 Dec 2026, 17:03. While the picture showed a round pool they stood at 0.6 to 0.74 of the ring, and
        // in the picture that is all plane they left a third of it bare.)
        const three = [[1.0, 1.31, 0.62], [1.1, 3.32, 0.7], [0.92, 5.76, 0.55]];
        three.forEach(([rho, phi, past], k) => out.push({ kind: 'dot', fi: a.fi + k, order: a.order, part: 0, J: polar(D, rho * ring, phi, Math.PI - past), radius: r, base: r0, sway: 0.5, gain: 1 }));
      }
    } else if (a.kind === 'end') {
      // (where the edge's frame stands on a mirror, as on the frieze 2*∞, a jet there would be two jets in one,
      // swaying against one another: it stands half of APART radii to one side, and its image as far to the other)
      const J = beside(D, 0, 2.2 * r, 0.3);
      push(fixedBySymmetry(domain, [J[2], J[5]]) ? beside(D, 0.5 * TUNE.apart * r, 2.2 * r, 0.3) : J, { sway: 0.5 });
    } else if (a.kind === 'free') {
      // nothing to stand by. The torus: two jets either side of the marked point, each blowing past the other.
      // The bare sphere: four, at the corners of a tetrahedron that has the marked point over the middle of an
      // edge. The two nearer the point blow one way round and towards the equator, the two beyond it the other
      // way round and towards it too: where they meet the two halves slide past one another and roll up.
      const n = K === 'S' ? 4 : 2, TET = Math.acos(1 / Math.sqrt(3));
      for (let k = 0; k < n; k++) {
        const J = K === 'S' ? polar(D, k % 2 ? Math.PI - TET : TET, 0.4 + (Math.PI * k) / 2, k % 2 ? Math.PI + 1.2 : 1.2) : polar(D, 0.42 * Math.sqrt(domain.area || 2), 0.4 + Math.PI * k, 1.75);
        out.push({ kind: 'free', fi: a.fi + k, order: 1, J, radius: r, base: r0, sway: 0.5, gain: 1 });
      }
    }
  }
  return out;
}

/**
 * The jets of a surface, ready to emit: each nozzle folded into the fluid's domain, with the copies the engine
 * needs for its two basis directions (ahead, and to the frame's own left).
 */
export function buildJets(model, domain, sc = null) {
  if (!model || !domain || model.kind === 'B') return { kind: domain ? domain.kind : 'B', key: '', radius: 0, jets: [], wells: [] };
  const K = domain.kind, jets = [];
  // (which of a nozzle's copies are places of their own. A domain that is not exact, as that of oooo, hands the
  // nozzle itself back several times, a thousandth of its radius apart: five jets in one, and five times the push.)
  // (the nearest to the nozzle first, so that of the nozzle's own copies the exact one is the one kept)
  const distinctH = (copies, r, at) => {
    const n = copies.length, at0 = at[0], at1 = at[1], at2 = at[2];
    const order = new Array(n);
    const chAt = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      order[i] = i;
      const q = copies[i].q;
      chAt[i] = at2 * q[2] - at0 * q[0] - at1 * q[1];
    }
    order.sort((x, y) => chAt[x] - chAt[y]);
    const chLim = Math.cosh(0.5 * r);
    const keep = [];
    for (let oi = 0; oi < n; oi++) {
      const ci = copies[order[oi]], qi = ci.q;
      const q0 = qi[0], q1 = qi[1], q2 = qi[2];
      let dup = false;
      for (let j = 0; j < keep.length; j++) {
        const qk = keep[j].q;
        if (q2 * qk[2] - q0 * qk[0] - q1 * qk[1] < chLim) { dup = true; break; }
      }
      if (!dup) keep.push(ci);
    }
    return keep;
  };
  const distinctS = (copies, r, at) => {
    const n = copies.length, at0 = at[0], at1 = at[1], at2 = at[2];
    const order = new Array(n);
    const dotAt = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      order[i] = i;
      const p = copies[i].p;
      dotAt[i] = at0 * p[0] + at1 * p[1] + at2 * p[2];
    }
    order.sort((x, y) => dotAt[y] - dotAt[x]);
    const cosLim = Math.cos(0.5 * r);
    const keep = [];
    for (let oi = 0; oi < n; oi++) {
      const ci = copies[order[oi]], pi = ci.p;
      const p0 = pi[0], p1 = pi[1], p2 = pi[2];
      let dup = false;
      for (let j = 0; j < keep.length; j++) {
        const pk = keep[j].p;
        if (p0 * pk[0] + p1 * pk[1] + p2 * pk[2] > cosLim) { dup = true; break; }
      }
      if (!dup) keep.push(ci);
    }
    return keep;
  };
  const nozzles = jetNozzles(model, domain, sc);
  const lost = [];
  // (a colour symmetry, color-sym.js: a copy of a nozzle across the walls lays its ink with the slots permuted as
  // those walls permute them. `c` is the number of that permutation: the one that carries the copy home.)
  const sym = K === 'H' && domain.colorSym ? domain.colorSym : null;
  const coded = (copies) => {
    if (sym) for (const c of copies) c.c = permCode(foldPoint(domain, c.q).colorPerm);
    return copies;
  };
  // (a well: where its ink goes down, in the fluid's own domain. It has no push, so it needs no directions; and it
  // may stand where the grid is too coarse for a stream, as far up a cusp as the fluid's domain is drawn.)
  const wellAt = (wl) => {
    const J = wl.J, R = wl.radius;
    if (!(R > 0) || !(Number.isFinite(J[2]) && Number.isFinite(J[5]) && Number.isFinite(J[8]))) return null;
    if (K === 'H') {
      const q = foldPoint(domain, [J[2], J[5], J[8]]).q, z = toDisc(q);
      if (!(z[0] * z[0] + z[1] * z[1] < 0.9955)) return null;
      // (a point out by the rim, where one cell of the fluid's grid is wider than the well: the grid can show
      // nothing of it there, and a point that far out does not fold to one place, so that under a slider the
      // well would hop from one copy to another (234567, the sweep of Fri 4 Dec 2026). None there. A cusp's wells
      // stand up the cusp on purpose, and stay.)
      if (!wl.deep && cellAt(domain, z) > TUNE.wellCoarse * R) return null;
      const cs = nearbySplatCopies(domain, q, [0, 0], R, MAX_SPLAT_COPIES);
      // Deep cusp wells sit where the parabolic period e^-d is much smaller than 0.5*R: deduplicate only near-coincident copies so parabolic neighbors across the Dirichlet wall are preserved (no sawtooth edge).
      const dedupR = wl.deep ? 2e-3 : R;
      return { radius: R, deep: wl.deep || 0, tone: wl.tone || 0, copies: coded(distinctH(cs, dedupR, q).map((c) => ({ q: c.q, v: [0, 0] }))) };
    }
    if (K === 'E') {
      const [ia, ib, ic, id] = domain.inv, x = J[2], y = J[5];
      return { radius: R, deep: 0, uv: [wrap01(ia * x + ib * y), domain.frieze ? clamp(0.5 + ic * x + id * y, 0.02, 0.98) : wrap01(ic * x + id * y)] };
    }
    const p = [J[2], J[5], J[8]], cs = nearbySplatCopiesS(domain, p, [0, 0, 0], R, MAX_SPLAT_COPIES), home = cs.length ? cs[0].p : p;
    return { radius: R, deep: 0, copies: distinctS(cs, R, home).map((c) => ({ p: c.p, v: [0, 0, 0] })) };
  };
  // (a well belongs to its feature, not to the feature's jet: a feature out by the rim, whose jet a stand-in has
  // taken over, keeps its wells where it is)
  const keyOf = (o) => `${o.kind}:${o.fi}:${o.part || 0}`, wells = [];
  for (let ni = 0; ni < nozzles.length; ni++) {
    if (jets.length >= MAX_JETS) break;
    const nz = nozzles[ni], J = nz.J, r = nz.radius, i = jets.length;
    if (!(Number.isFinite(J[0]) && Number.isFinite(J[1]) && Number.isFinite(J[2]) && Number.isFinite(J[3]) && Number.isFinite(J[4]) && Number.isFinite(J[5]) && Number.isFinite(J[6]) && Number.isFinite(J[7]) && Number.isFinite(J[8]))) continue;
    const base = { index: i, kind: nz.kind, fi: nz.fi, order: nz.order, part: nz.part || 0, sway: nz.sway, gain: nz.gain, turn: nz.turn || 0, radius: r, base: nz.base || r, sub: nz.sub || 0, up: nz.up || 0 };
    if (K === 'H') {
      const f = foldPoint(domain, [J[2], J[5], J[8]]);
      const q = f.q, z = toDisc(q);
      // (out by the rim, where the fluid's grid ends, or where it is too coarse to carry a stream)
      if (!(z[0] * z[0] + z[1] * z[1] < 0.985) || cellAt(domain, z) > TUNE.coarse * (nz.base || r)) { lost.push(nz); continue; }
      const tb = tangentBasis(z), t = apply(f.M, [J[0], J[3], J[6]]), l = apply(f.M, [J[1], J[4], J[7]]);
      const ahead = [mdot(t, tb.e1), mdot(t, tb.e2)], left = [mdot(l, tb.e1), mdot(l, tb.e2)];
      const rawCopies = nearbySplatCopies2(domain, q, ahead, left, r, MAX_SPLAT_COPIES);
      jets.push({ ...base, q, ahead, left, copies: coded(distinctH(rawCopies, r, q)) });
    } else if (K === 'E') {
      const [ia, ib, ic, id] = domain.inv, x = J[2], y = J[5];
      const u = wrap01(ia * x + ib * y), vRaw = domain.frieze ? 0.5 + ic * x + id * y : wrap01(ic * x + id * y);
      const v = domain.frieze ? clamp(vRaw, 0.14, 0.86) : vRaw;
      const na = Math.hypot(J[0], J[3]) || 1, nl = Math.hypot(J[1], J[4]) || 1;
      jets.push({ ...base, uv: [u, v], ahead: [J[0] / na, J[3] / na], left: [J[1] / nl, J[4] / nl] });
    } else {
      const p = [J[2], J[5], J[8]], t = [J[0], J[3], J[6]], l = [J[1], J[4], J[7]];
      const rawCopies = nearbySplatCopiesS2(domain, p, t, l, r, MAX_SPLAT_COPIES);
      const home = rawCopies.length ? rawCopies[0].p : p;
      jets.push({ ...base, p: home, copies: distinctS(rawCopies, r, home) });
    }
  }
  // A surface of many handles: its tile runs out to the rim of the disc, where the fluid's grid cannot carry a
  // stream. A feature that stands out there lends its colour to a jet nearer the middle: on a ring round the
  // middle of the fluid's domain, well inside it, each as far from the others as the ring allows, blowing round.
  if (K === 'H' && lost.length && domain.walls && domain.walls.length) {
    const inr = 0.5 * Math.acosh(Math.max(1, domain.walls[0].w[2])), rho = clamp(0.62 * inr, 0.25, 1.2), step = STEP.H;
    const placed = jets.map((j) => j.q), N = 24;
    const far = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
    for (const nz of lost) {
      if (jets.length >= Math.min(MAX_JETS, 8)) break;
      let best = null, bd = -1, slot = 0;
      for (let k = 0; k < N; k++) {
        const F = mul(rot((TAU * k) / N), mul(step(rho), rot(Math.PI / 2 - 0.45))), q = [F[2], F[5], F[8]];
        let d = Infinity; for (const o of placed) d = Math.min(d, far(q, o));
        if (d > bd + 1e-9) { bd = d; best = F; slot = k; }
      }
      if (!best || !(bd > 4 * (nz.base || nz.radius))) break;
      const q = [best[2], best[5], best[8]], z = toDisc(q), r = nz.base || nz.radius;
      const tb = tangentBasis(z), t = [best[0], best[3], best[6]], l = [best[1], best[4], best[7]];
      const ahead = [mdot(t, tb.e1), mdot(t, tb.e2)], left = [mdot(l, tb.e1), mdot(l, tb.e2)];
      const rawCopies = nearbySplatCopies2(domain, q, ahead, left, r, MAX_SPLAT_COPIES);
      placed.push(q);
      jets.push({ index: jets.length, kind: nz.kind, fi: nz.fi, order: nz.order, part: nz.part || 0, sway: 0.45, gain: 1, turn: 0, radius: r, base: r, sub: 0, up: 0, moved: 1, slot, q, ahead, left, copies: distinctH(rawCopies, r, q) });
    }
  }
  // Normalize default-view screen turbulence speed across spheres, wallpapers, friezes, and hyperbolic
  // orbifolds relative to the wallpaper baseline (2222: base=0.056 at scaleE=R/2.35).
  // Rosettes keep their own calibrated open-plane reach so streams still light all four corners of the 2.88 plane.
  if (!(K === 'E' && domain.rosette)) {
    const screenScale = K === 'S' ? 1.0 : K === 'E' ? 1 / 2.35 : 0.5;
    const refProd = 0.056 / 2.35;
    for (const j of jets) {
      const prod = (j.base || j.radius) * screenScale;
      if (prod > 1e-6) {
        const norm = clamp(Math.pow(refProd / prod, 0.82), 0.28, j.up ? 1.0 : 1.85);
        if (Math.abs(norm - 1) >= 1e-3) j.gain *= norm;
      }
    }
  }
  // (the colours: a feature's own, in the order the page colours its features. The second jet of a cusp keeps its
  // first one's, and so does a jet that stands in for a feature out by the rim; jets that share a feature
  // otherwise, as the corners of one crown, take the next colours free.)
  const used = new Set(), own = new Map();
  for (const j of jets) {
    if ((j.sub || j.moved) && own.has(j.fi)) { j.ink = own.get(j.fi); continue; }
    let c = ((j.fi % JET_INKS.length) + JET_INKS.length) % JET_INKS.length;
    for (let s = 0; s < JET_INKS.length && used.has(c); s++) c = (c + 1) % JET_INKS.length;
    used.add(c);
    own.set(j.fi, c);
    j.ink = c;
  }
  // (the name a jet keeps from one laying to the next, carryJets: its feature, which corner of a crown, which of
  // the feature's jets it is, and for a stand-in its place on the ring)
  const told = new Map();
  for (const j of jets) {
    const stem = `${j.kind}:${j.fi}:${j.part ? 'c' + j.part : ''}${j.sub ? 's' : ''}${j.moved ? 'm' + j.slot : ''}`, n = told.get(stem) || 0;
    told.set(stem, n + 1);
    j.name = `${stem}:${n}`;
  }
  for (const nz of nozzles) for (const wl of nz.wells || []) {
    if (wells.length >= MAX_WELLS) break;
    const w = wellAt(wl);
    if (w && (w.uv || (w.copies && w.copies.length))) wells.push({ ...w, key: keyOf(nz), fi: nz.fi });
  }
  // (a well's ink is its feature's: that of the feature's first jet, or of the jet that stands in for it)
  const inkOf = new Map(), toldW = new Map();
  for (const j of jets) if (!inkOf.has(keyOf(j))) inkOf.set(keyOf(j), j.ink);
  wells.forEach((w, i) => {
    const n = toldW.get(w.key) || 0;
    toldW.set(w.key, n + 1);
    w.index = i;
    w.name = `well:${w.key}:${n}`;
    w.ink = inkOf.has(w.key) ? inkOf.get(w.key) : own.has(w.fi) ? own.get(w.fi) : ((w.fi % JET_INKS.length) + JET_INKS.length) % JET_INKS.length;
  });
  // A colour symmetry (color-sym.js; his notes of Wed 9 Dec 2026): the three inks are slots that the walls permute,
  // and a jet's own is one that the wall it runs beside keeps, so that the jet and its mirror image, side by side
  // along that wall, are one plume of one colour. `hue` is then the ink the jet is drawn in, in place of its own of
  // JET_INKS, and `cslot` its slot.
  if (sym && sym.inks) {
    const first = new Map();
    jets.forEach((j, i) => { if (!first.has(keyOf(j))) first.set(keyOf(j), i); });
    const slots = slotsFor(domain, jets, wells.map((w) => ({ copies: w.copies, radius: w.radius, of: first.has(w.key) ? first.get(w.key) : -1 })));
    jets.forEach((j, i) => { j.cslot = slots.jets[i]; j.beside = slots.walls[i]; j.hue = sym.inks[j.cslot]; });
    wells.forEach((w, i) => { w.cslot = slots.wells[i]; w.hue = sym.inks[w.cslot]; });
  }
  return { kind: K, key: domain.key || '', radius: jetRadius(domain), jets, wells };
}

/** The ink a jet or a well is drawn in: its own of JET_INKS, or under a colour symmetry the ink of its slot (buildJets). */
export const inkOfJet = (jet) => jet.hue || JET_INKS[jet.ink % JET_INKS.length];

/** How long a jet that has just appeared takes to come up to its full push, and how fast a nozzle's width follows a change (seconds). */
export const FADE_SEC = 0.8, WIDTH_SEC = 0.35;

/**
 * A new laying of the jets takes over from the one before. A slider moved, so the fluid's domain was built anew and
 * the jets with it: a jet that was streaming goes on at the strength and the width it had, and one that was not
 * there (the print has just opened; a feature came in from the rim, or went out to it and a stand-in took its
 * place) starts from nothing and comes up over FADE_SEC. Nothing of the jets changes at a stroke.
 */
export function carryJets(prev, next) {
  if (!next || !next.jets) return next;
  const old = new Map();
  if (prev && prev.jets && prev.kind === next.kind) for (const j of prev.jets) old.set(j.name, j);
  for (const j of next.jets) {
    const o = old.get(j.name);
    j.live = o ? (o.live === undefined ? 1 : o.live) : 0;
    j.wide = o ? (o.wide === undefined ? o.radius : o.wide) : j.radius;
  }
  const oldW = new Map();
  if (prev && prev.wells && prev.kind === next.kind) for (const w of prev.wells) oldW.set(w.name, w);
  for (const w of next.wells || []) { const o = oldW.get(w.name); w.live = o ? (o.live === undefined ? 1 : o.live) : 0; }
  if (prev && prev.tick) next.tick = prev.tick;
  return next;
}

/** `dt` seconds of that: the jets that are coming up come up, and a width that changed follows. */
export function easeJets(set, dt) {
  if (!set || !set.jets || !(dt > 0)) return set;
  const k = 1 - Math.exp(-dt / WIDTH_SEC);
  for (const j of set.jets) {
    if (j.live !== undefined && j.live < 1) j.live = Math.min(1, j.live + dt / FADE_SEC);
    if (j.wide !== undefined && j.wide !== j.radius) {
      j.wide += (j.radius - j.wide) * k;
      if (Math.abs(j.wide - j.radius) < 1e-3 * j.radius) j.wide = j.radius;
    }
  }
  for (const w of set.wells || []) if (w.live !== undefined && w.live < 1) w.live = Math.min(1, w.live + dt / FADE_SEC);
  return set;
}

/** How long the waves of a jet's push and of its sway are (seconds). */
export const WAVE_SEC = 5.3, SWAY_SEC = 7.9;

const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (x) => x * x * (3 - 2 * x);

/** How long a well's ink takes to go from one tone of its colour to the other and back (seconds). */
export const WELL_SEC = 11;

/** The colour of a well at the time t: its feature's ink, drifting slowly between its two tones (a well that changed tone with the bands would blink). */
export function wellColor(jet, t) {
  const ink = inkOfJet(jet);
  return mix3(ink.a, ink.b, 0.5 + (jet.tone ? -0.5 : 0.5) * Math.sin((TAU * t) / (WELL_SEC + 0.7 * (jet.fi || 0)) + 1.3 * (jet.fi || 0)));
}

/** The colour a jet's ink has at the time t (seconds). */
export function jetColor(jet, t) {
  const ink = inkOfJet(jet);
  // two tones in turn, with a soft edge between the bands
  const ph = (t / TUNE.band + 0.37 * jet.index) % 2, tri = ph < 1 ? ph : 2 - ph;
  return mix3(ink.a, ink.b, smooth(clamp((tri - 0.3) / 0.4, 0, 1)));
}

/**
 * The flashes of the `glow` look. A jet flashes once in FLASH_SEC seconds, and a little more by its number, so that no
 * two keep step; the golden section sets them apart at the start. A flash comes up in FLASH_UP of that time and dies
 * away with FLASH_DOWN of it for its time constant. A well gives ink for WELL_ON of its own round (WELL_FLASH_SEC).
 */
export const FLASH_SEC = 4.6, FLASH_UP = 0.07, FLASH_DOWN = 0.2, WELL_FLASH_SEC = 6.2, WELL_ON = 0.16;
const GOLD = 0.6180339887498949, frac = (x) => x - Math.floor(x);
/** How far into its flash the jet of number k is at the time t (seconds): 0 between two flashes, 1 at the peak. */
export function jetFlash(k, t) {
  const ph = frac(t / (FLASH_SEC + 0.43 * (k % 5)) + GOLD * k);
  return ph < FLASH_UP ? smooth(ph / FLASH_UP) : Math.exp(-(ph - FLASH_UP) / FLASH_DOWN);
}
/**
 * Out-of-sync dark-ink contrast phase in [0, 1] for jet `k` at time `t` (Hi-Q 2026-12-05 15:49).
 * Active in the quiet mid-valley between bright flashes (ph in [0.54, 0.80]), so neighboring jets
 * weave colored glowing plumes and dark negative-space swirls out of sync for crisp contrast,
 * while leaving both the bright flash peak (ph = 0.07) and the pre-flash tail (ph -> 1.0) untouched.
 */
export function jetDarkMix(k, t) {
  const ph = frac(t / (FLASH_SEC + 0.43 * (k % 5)) + GOLD * k);
  if (ph <= 0.54 || ph >= 0.80) return 0;
  if (ph < 0.60) return smooth((ph - 0.54) / 0.06);
  if (ph > 0.74) return smooth((0.80 - ph) / 0.06);
  return 1;
}
/** A well throws sparks for this part of the time it gives ink (the first, while the ink is at its hottest). */
export const SPARK_WELL_ON = 0.35;
/** How many things can throw sparks at once (fluid-gl.js keeps a colour and a push for each): the jets, then the wells. */
export const SPARK_EMITTERS = 40;
/** The colour of a spark of this ink: nearly white on a dark ground; on a light one the ink's own deeper tone, whole (a drop of it). */
export function sparkTint(ink) {
  if (TUNE.sparkDay > 0) return [ink.a[0], ink.a[1], ink.a[2]];
  const w = clamp(TUNE.sparkWhite, 0, 1), c = ink.b;
  return [c[0] + (1 - c[0]) * w, c[1] + (1 - c[1]) * w, c[2] + (1 - c[2]) * w];
}
/** Where in its round the well of number i is at the time t: it gives ink while this is under WELL_ON. */
export const wellPhase = (i, t) => frac(t / (WELL_FLASH_SEC + 0.37 * (i % 7)) + GOLD * i + 0.31);

/**
 * What the jets add to the fluid in one frame: the engine's packets (fluid-gl.js, queueSplat).
 * `t` is the time since the print opened and `dt` the length of the frame, both in seconds.
 */
export function jetPackets(set, t, dt = 1 / 60) {
  if (!set || !set.jets || !(set.jets.length || (set.wells && set.wells.length))) return [];
  const jets = set.jets, nj = jets.length, kind = set.kind;
  const out = new Array(nj), step = clamp(dt, 1 / 240, 1 / 20);
  // (the wells give their ink once in TUNE.every frames, each in its own frame: they stand where the fluid is still)
  const every = Math.max(1, Math.round(TUNE.every)), tick = (set.tick = ((set.tick || 0) + 1) % 1048576);
  const speed = TUNE.speed, upMin = TUNE.up, swayTune = TUNE.sway, inkTune = TUNE.ink;
  const invBand = 1 / TUNE.band, tauT = TAU * t, invSway26 = 1 / (2.6 * SWAY_SEC);
  const flashing = TUNE.flash > 0, hot = flashing ? clamp(TUNE.hot, 0, 1) : 0;
  const sparking = flashing && !(TUNE.sparkOff > 0);
  const sparkRate = sparking ? Math.max(0, TUNE.sparks) : 0, sparkWell = sparking ? Math.max(0, TUNE.sparkWell) : 0;
  for (let ji = 0; ji < nj; ji++) {
    const j = jets[ji];
    // (a jet that is coming up, carryJets: its push from nothing, its ink from a third of its width)
    const k = j.index, r = j.wide === undefined ? j.radius : j.wide, live = j.live === undefined ? 1 : smooth(clamp(j.live, 0, 1));
    // the stream settles where what a frame adds is what the flow carries off: speed^2 / (2 r) a second
    const u0 = speed * (j.base || r);
    const u = (j.up && upMin > u0 ? upMin : u0) * j.gain;
    // (even: a slow swell. In flashes: weaker between two of them, more than twice as hard in one)
    const fl = flashing ? jetFlash(k, t) : 0;
    const wave = flashing ? 0.58 + 1.05 * fl : 0.78 + 0.22 * Math.sin(tauT / (WAVE_SEC + 0.61 * k) + 1.7 * k);
    const push = ((u * u) / (2 * r)) * step * wave * live;
    const ang = swayTune * j.sway * Math.sin(tauT / (SWAY_SEC + 0.83 * k) + 2.4 * k) + (j.turn ? 0.25 * j.turn * Math.sin(tauT * invSway26 + k) : 0);
    const ca = push * Math.cos(ang), sa = push * Math.sin(ang);
    const ink = inkOfJet(j);
    const ph = (t * invBand + 0.37 * k) % 2, tri = ph < 1 ? ph : 2 - ph;
    const ct = smooth(clamp((tri - 0.3) / 0.4, 0, 1));
    const ia = ink.a, ib = ink.b;
    const color = [ia[0] + (ib[0] - ia[0]) * ct, ia[1] + (ib[1] - ia[1]) * ct, ia[2] + (ib[2] - ia[2]) * ct];
    // (the ink of a flash is hot: white in its colour at the peak; and its thread is wider)
    const darkMix = (flashing && hot > 0 && TUNE.darkPlume > 0) ? clamp(TUNE.darkPlume, 0, 1) * jetDarkMix(k, t) : 0;
    if (darkMix > 0) {
      // Out-of-sync dark-ink contrast ribbon carving through neighboring colored plumes
      color[0] = color[0] + (0.016 - color[0]) * darkMix;
      color[1] = color[1] + (0.025 - color[1]) * darkMix;
      color[2] = color[2] + (0.030 - color[2]) * darkMix;
    } else if (hot > 0 && fl > 0) {
      const w = hot * fl * fl;
      color[0] += (1 - color[0]) * w; color[1] += (1 - color[1]) * w; color[2] += (1 - color[2]) * w;
    }
    const dyeRadius = inkTune * r * (0.34 + 0.66 * live) * (flashing ? (darkMix > 0 ? 0.72 + 0.14 * darkMix : 0.8 + 0.45 * fl) : 1);
    if (kind === 'H') {
      const jc = j.copies, nc = jc.length, copies = new Array(nc);
      for (let ci = 0; ci < nc; ci++) {
        const c = jc[ci];
        copies[ci] = { q: c.q, v: [ca * c.a[0] + sa * c.l[0], ca * c.a[1] + sa * c.l[1]] };
        // (under a colour symmetry: the permutation this copy lays its ink under, buildJets)
        if (c.c !== undefined) copies[ci].c = c.c;
      }
      out[ji] = { kind: 'H', copies, color, radius: r, dyeRadius };
    } else if (kind === 'E') {
      out[ji] = { kind: 'E', uv: j.uv, v: [ca * j.ahead[0] + sa * j.left[0], ca * j.ahead[1] + sa * j.left[1]], color, radius: r, dyeRadius };
    } else {
      const jc = j.copies, nc = jc.length, copies = new Array(nc);
      for (let ci = 0; ci < nc; ci++) {
        const c = jc[ci];
        copies[ci] = { p: c.p, v: [ca * c.a[0] + sa * c.l[0], ca * c.a[1] + sa * c.l[1], ca * c.a[2] + sa * c.l[2]] };
      }
      out[ji] = { kind: 'S', splats: copies, copies, color, radius: r, dyeRadius };
    }
    // (the sparks of a flash: more of them the nearer its peak. The engine keeps none on a sphere.)
    if (sparkRate > 0 && kind !== 'S' && fl > 0.15 && live > 0.5) {
      j.sparkAcc = (j.sparkAcc || 0) + sparkRate * fl * fl * step;
      const n = Math.floor(j.sparkAcc);
      if (n > 0) {
        j.sparkAcc -= n;
        const pk = out[ji];
        pk.sparks = n;
        pk.sparkFrom = ji;
        pk.sparkKick = TUNE.sparkKick * u;
        pk.sparkSpread = TUNE.sparkSpread;
        pk.sparkRho = 0.9 * r;
        pk.sparkSize = TUNE.sparkSize * (j.base || r);
        pk.sparkTint = sparkTint(ink);
      }
    }
  }
  for (const wl of set.wells || []) {
    if ((tick + 3 * wl.index) % every) continue;
    // (a well that is coming up widens from nothing, as a jet's ink does)
    const live = wl.live === undefined ? 1 : smooth(clamp(wl.live, 0, 1));
    if (!(live > 0)) continue;
    // (in flashes a well gives its ink for the first part of its round, hot at first, and then lets it fade)
    const wph = flashing ? wellPhase(wl.index, t) : 0;
    if (flashing && wph >= WELL_ON) continue;
    const R = wl.radius * (0.2 + 0.8 * live), color = wellColor(wl, t);
    if (hot > 0) { const hotScale = wl.deep > 0 ? 0.25 : 1; const w = hot * hotScale * 0.9 * (1 - wph / WELL_ON); color[0] += (1 - color[0]) * w; color[1] += (1 - color[1]) * w; color[2] += (1 - color[2]) * w; }
    if (set.kind === 'E') out.push({ kind: 'E', uv: wl.uv, v: [0, 0], color, radius: R, dyeRadius: R, inkOnly: true });
    else if (set.kind === 'H') out.push({ kind: 'H', copies: wl.copies, color, radius: R, dyeRadius: R, inkOnly: true, deep: wl.deep || 0 });
    else out.push({ kind: 'S', splats: wl.copies, copies: wl.copies, color, radius: R, dyeRadius: R, inkOnly: true });
    // (as its ink comes on, a well throws sparks outwards: all round the point it stands on. Not up a cusp, and not on a sphere.
    //  Last 4 emitter slots of SPARK_EMITTERS are reserved for interactive user paint strokes.)
    if (sparkWell > 0 && set.kind !== 'S' && !wl.deep && live > 0.5 && wph < SPARK_WELL_ON * WELL_ON && wl.index < SPARK_EMITTERS - MAX_JETS - 4) {
      wl.sparkAcc = (wl.sparkAcc || 0) + sparkWell * step * every;
      const n = Math.floor(wl.sparkAcc);
      if (n > 0) {
        wl.sparkAcc -= n;
        const pk = out[out.length - 1];
        pk.sparks = n;
        pk.sparkFrom = MAX_JETS + wl.index;
        pk.sparkRadial = 1;
        pk.sparkKick = TUNE.sparkWellKick * wl.radius;
        pk.sparkRho = 0.5 * wl.radius;
        pk.sparkSize = (TUNE.sparkSize * wl.radius) / Math.max(0.5, TUNE.well);
        pk.sparkTint = sparkTint(inkOfJet(wl));
      }
    }
  }
  return out;
}
