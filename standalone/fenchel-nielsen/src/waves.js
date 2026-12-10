// waves.js — the Ripples print: pebbles dropped into still water.
//
// His note, Wed 9 Dec 2026, 09:14, typed in the session: "Add a new pattern called "Ripples" which lets me visualize the
// surfaces better. Basically, have a simulation of water, where I can, the water on the surface and pebbles are
// periodically dropped, and the lines spread. Also, they should drop predictably in a schedule, in a properly
// offset way. Instead of all the pebbles starting at once, have some locations, then other locations. Find some
// artistically pleasing arrangement of pebble drop centers and timings, and it should go in a loop, and then the
// pebbles should spread. Maybe use multiple colors. Maybe the color should indicate what kind of generator it is.
// Use some way to select th ecolors"
//
// THE IDEA. The surface is a pond. A pebble falls on each of its features in turn, and from where it fell rings
// spread at one speed. A ring is the set of points at one distance from the pebble, so the picture is the
// surface's own measure of distance, drawn as it grows: round a cone point a ring closes on itself the sooner the
// sharper the cone, a mirror sends a ring back as a wall sends a wave, a cusp wraps it round, and where two
// features' rings meet at one moment is as far from one as from the other.
//
//   - WHERE. On the features themselves (the places the surface's own symmetries keep still):
//       a cone point, a corner     on the point
//       a line that closes         (a mirror with no corner, a crosscap, the cuff of a funnel, the waist of a
//                                  handle) TUNE.row pebbles on the line, evenly along it and all at one moment: a
//                                  row of rings whose common front runs beside the line. A handle's waist is one
//                                  line with two sides, each a feature of the page: the second side's pebbles
//                                  fall half way between the first side's.
//       a cusp                     no point of the surface is the cusp. Its pebble falls in its mouth, TUNE.mouth
//                                  out from its horocycle of length 1, and its rings go round the cusp and meet
//                                  themselves.
//       what is left               (the bare torus and sphere, the edge of a frieze, a rosette's far point) where
//                                  the Jets have a nozzle for it (jets.js, jetNozzles)
//   - WHEN. One feature at a time, in the page's own order of them (P, Q, R, ...), a steady beat apart, and round
//     again: a loop of as many beats as there are features (TUNE.beat, and no shorter than TUNE.loopLeast). In the
//     pattern a feature is many places, so the eye sees some places, then other places. A ring outlives its beat:
//     two or three features' rings are in the water at once, each a different age.
//   - WHAT COLOUR. By the kind of the symmetry that keeps the place still: a cone point of order 3 is one kind, a
//     corner of order 4 another, a mirror, a crosscap, a handle, a cusp. A kind has the colour of the first
//     feature of that kind, which is that feature's colour everywhere on the page (its mark, its jet). So on 237
//     three colours, each its own point's; on 3333 one colour, since the four points are of one kind, and the
//     schedule alone tells them apart.
//   - EXACT. Nothing is simulated step by step. A ring of radius r about a pebble at c is drawn where the distance
//     to c is r, and the surface's pattern has a ring about every copy of c (the method of images). The picture
//     at a time is a function of that time alone: the loop closes exactly, a slider moves the rings as it moves
//     the features, and a zoom finds the lines as fine as before.
//
// HOW IT IS DRAWN. waves-gl.js draws every pixel on its own: it finds the pixel's point of the surface as the
// fluid's display does (the chart, then the fold onto the fluid's ground), and adds up the rings that pass there.
// This file says which rings there are: for every pebble its copies that can reach the ground (buildWaves), and
// at a time those that are in the water (packWaves).
//
// Pure: no DOM, no WebGL (test/waves.test.js).
//
//   buildWaves(model, domain)      -> a set: { kind, loop, unit, gap, width, pad, speed, sites: [{ fi, kind, cls,
//                                     ink, slot, t0, P, reach, life, copies: [{ p, far }] }], jets: [], wells: [] }
//   stepWaves(set, dt)             the set's clock goes on (set.t, seconds into the loop)
//   dropsAt(set, t)                -> [{ site, age, r, amp }]: the pebbles whose rings are in the water
//   packWaves(set, t, A, B)        -> how many copies; A and B are filled for the shader (four numbers each a copy)
//   waveAt(set, t, x)              -> { a, rgb }: what the rings add up to at the point x of the ground
//   WAVE_TUNE

import { jetNozzles, jetFrames, jetRadius, JET_INKS } from './jets.js';
import { rippleStep, RIPPLES } from './prints.js';
import { sigText } from './model.js';
import { foldPoint } from './fluid-domain.js';
import { mul, rot, horo } from './hyp.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const wrap01 = (x) => { const r = x - Math.floor(x); return r >= 1 || r < 0 ? 0 : r; };

/**
 * The numbers of the print.
 *   beat       seconds from one feature's pebble to the next feature's
 *   loopLeast  the loop is no shorter than this (a surface of one or two features: its pebbles fall evenly through
 *              it); loopMost: nor longer (where there are more features than fit, they come quicker)
 *   reach      how far a ring goes, in radii of the disc that has its feature's share of the pattern (geodesics.js
 *              has the same measure: of a point of order n, the n copies of the surface that meet there)
 *   far        and no farther than this in a hyperbolic plane's own measure: beyond it the copies of a pebble that
 *              must be drawn multiply as e to the distance
 *   life       seconds a ring is in the water, on the mean of a surface's pebbles. All of a surface's rings go at
 *              one speed, as waves of one water do: the mean of their reaches in this time. So a ring that goes
 *              farther than the mean lasts longer.
 *   crests     rings a pebble sends out, one behind another; gap: from one to the next, in the surface's unit,
 *              which is the mean of those radii; width: half the width of one, in units; fall: each as strong as
 *              this part of the one before it. On a surface of few features the unit is large and the rings would
 *              be bands: for the rings' make the unit levels off at `level` (of the hyperbolic plane's measure, of
 *              a flat surface's, of a sphere's radians), which is some twenty-odd pixels from ring to ring.
 *   rise       seconds in which a pebble's splash comes up; fade: the last part of a ring's way over which it
 *              thins to nothing; ebb: how much of its strength it has lost by then to its growing alone
 *   row        pebbles along a line that closes
 *   mouth      how far out of a cusp, beyond its horocycle of length 1, its pebble falls
 *   most       copies of pebbles a frame is drawn from, at most (waves-gl.js has room for WAVE_ROOM). Where a
 *              surface would need more, all its rings go less far.
 *   px         a crest is drawn no wider than this many pixels of the page either side of its line, however far
 *              the picture is zoomed in: a zoom finds the lines as fine as before, and farther apart
 *   wake       how strongly the water a ring has passed over is lit, as a part of the ring's own strength: the
 *              disc a pebble's rings have covered shows faintly, and where two discs lie over one another, more
 *   gain       how strong the whole picture is drawn; scale: the part of the screen's own pixels it is drawn at;
 *              time: for measuring, a frame's time (fn.waves().gl.ms) is the graphics card's time over it
 *   inks       `kind`: a kind of feature has one colour (the first such feature's); `own`: every feature has its
 *              own, as its mark and its jet have
 */
export const WAVE_TUNE = {
  beat: 1.5,
  loopLeast: 4.5,
  loopMost: 13.5,
  reach: 2.1,
  far: 1.7,
  life: 4.2,
  crests: 3,
  gap: 0.27,
  width: 0.042,
  level: { H: 0.54, E: 0.63, S: 0.21 },
  fall: 0.58,
  rise: 0.09,
  fade: 0.55,
  ebb: 0.4,
  row: 2,
  mouth: 0.45,
  most: 240,
  px: 3.2,
  wake: 0.1,
  gain: 1,
  scale: 1,
  time: false,
  inks: 'kind',
};
/** How many copies the shader has room for (waves-gl.js). */
export const WAVE_ROOM = 256;

/** One step along a frame's heading, in each geometry (a frame's columns: its heading, its left, its place). */
const STEP = {
  H: (d) => { const c = Math.cosh(d), sh = Math.sinh(d); return [c, 0, sh, 0, 1, 0, sh, 0, c]; },
  E: (d) => [1, 0, d, 0, 1, 0, 0, 0, 1],
  S: (d) => { const c = Math.cos(d), sn = Math.sin(d); return [c, 0, sn, 0, 1, 0, -sn, 0, c]; },
};
/** How many steps a place may take to come home to the fluid's ground (geodesics.js, FOLDS). */
const FOLDS = 96;
/** The radius of the disc that has `own` times the area of the disc of radius r0. */
function radiusOf(K, r0, own) {
  if (K === 'H') return Math.acosh(1 + own * (Math.cosh(r0) - 1));
  if (K === 'S') return Math.acos(Math.max(-1, 1 - own * (1 - Math.cos(Math.min(Math.PI, r0)))));
  return Math.sqrt(own) * r0;
}
const placeOf = (F) => [F[2], F[5], F[8]];

// ---- how far a point is beyond the fluid's ground -------------------------------------------------------------------
// A hyperbolic fluid's ground is the points no farther from the middle than from any image of it (fluid-domain.js: a
// wall's w is that image). A point's distance beyond one wall is exact; beyond the ground it is at least the
// greatest of those (it is more only past a corner), which is all that is asked: a copy kept that is not needed
// costs a little, a copy dropped that is needed is a ring with a piece missing.
//
// A ground that closes (no cusp, no funnel) lies within the circle about the middle through its farthest corner
// (fluid-domain.js, rMaxP). The walls the fluid keeps are those that cut its own box, and out by the rim of the plane
// they leave strips between them that no wall closes: places there pass for ground and are not. So a point is also
// as far beyond the ground as it is beyond that circle.
function beyondH(domain, x) {
  let worst = 0;
  for (const wl of domain.walls || []) {
    const w = wl.w, out = x[2] - (x[2] * w[2] - x[0] * w[0] - x[1] * w[1]);
    if (out > 0) { const s = out / Math.sqrt(Math.max(1e-300, 2 * (w[2] - 1))); if (s > worst) worst = s; }
  }
  const far = Math.asinh(worst), core = coreOf(domain);
  return core < Infinity ? Math.max(far, Math.acosh(Math.max(1, x[2])) - core) : far;
}
/** How far from its middle a hyperbolic ground reaches, where it closes (Infinity where it has a cusp or a funnel, or is not known). */
function coreOf(domain) {
  if (!domain || domain.hasIdeal || domain.hasFunnel || !(domain.rMaxP > 0) || !(domain.rMaxP < 0.999)) return Infinity;
  return 2 * Math.atanh(domain.rMaxP) + 1e-6;
}

/**
 * Points of the hyperbolic plane kept once each. Two are one point when they are nearer than SAME, and far from the
 * middle than that many times the square of how far out they stand: a copy is reached by many ways, and out there,
 * where a motion's entries are in the hundreds, the ways disagree in the sixth decimal on three handles and in the
 * third on four. (Two copies that are truly two are a closed line's length apart, or a turn about a cone point.)
 */
const SAME = 1e-4;
function keeper() {
  const map = new Map(), cell = 2e-3;
  const key = (i, j) => i * 2097143 + j;
  return (p) => {
    const k = 1 / (1 + p[2]), i = Math.round((p[0] * k) / cell), j = Math.round((p[1] * k) / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = map.get(key(i + a, j + b));
      if (!list) continue;
      for (const q of list) {
        const dx = p[0] - q[0], dy = p[1] - q[1], dz = (dx * (p[0] + q[0]) + dy * (p[1] + q[1])) / (p[2] + q[2]);
        const same = SAME * Math.max(1, p[2] * p[2]);
        if (0.5 * (dx * dx + dy * dy - dz * dz) < 0.5 * same * same) return false;
      }
    }
    const at = key(i, j), list = map.get(at);
    if (list) list.push(p); else map.set(at, [p]);
    return true;
  };
}

/** The most copies one pebble is looked for: a ground that is not exact could hand back copies without end. */
const COPIES_MOST = 400;

/**
 * The copies of the point P of a hyperbolic fluid's ground that stand within `need` of that ground: P itself and
 * its images under the surface's own motions. A disc about P is convex, so the copies of the ground it touches hang
 * together wall to wall: the search goes from a copy across every wall and stops where a copy is too far.
 */
function copiesH(domain, P, need) {
  const out = [{ p: [P[0], P[1], P[2]], far: 0 }], fresh = keeper(), walls = domain.walls || [];
  fresh(out[0].p);
  for (let at = 0; at < out.length && out.length < COPIES_MOST; at++) {
    const x = out[at].p;
    for (const wl of walls) {
      const g = wl.g;
      const y0 = g[0] * x[0] + g[1] * x[1] + g[2] * x[2], y1 = g[3] * x[0] + g[4] * x[1] + g[5] * x[2];
      const y = [y0, y1, Math.hypot(1, y0, y1)];
      if (!Number.isFinite(y[2])) continue;
      const far = beyondH(domain, y);
      if (far > need || !fresh(y)) continue;
      out.push({ p: y, far });
      if (out.length >= COPIES_MOST) break;
    }
  }
  return out;
}

/**
 * The same on a flat surface. A place is told in the fluid's own cell: (U, V) there, and U e1 + V e2 in the plane
 * (the cell's corner is the origin). The copies are the images under the surface's symmetries in the cell, and
 * those a lattice step or more away that stand within `need` of the cell. A frieze has steps along its band only,
 * a rosette none.
 */
function copiesE(domain, P, need) {
  const [a, b, c, d] = domain.inv, e1 = domain.e1, e2 = domain.e2;
  const U0 = a * P[0] + b * P[1], V0 = c * P[0] + d * P[1] + (domain.frieze ? 0.5 : 0);
  const syms = Array.isArray(domain.syms) && domain.syms.length ? domain.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }];
  const area = Math.abs(e1[0] * e2[1] - e1[1] * e2[0]) || 1;
  const hU = area / (Math.hypot(e2[0], e2[1]) || 1), hV = area / (Math.hypot(e1[0], e1[1]) || 1);
  const base = [];
  for (const sy of syms) {
    let U = sy.M[0] * U0 + sy.M[1] * V0 + sy.t[0], V = sy.M[2] * U0 + sy.M[3] * V0 + sy.t[1];
    if (!domain.rosette) { U = wrap01(U); if (!domain.frieze) V = wrap01(V); }
    let dup = false;
    for (const q of base) {
      let du = U - q[0], dv = V - q[1];
      if (!domain.rosette) { du -= Math.round(du); if (!domain.frieze) dv -= Math.round(dv); }
      if (Math.hypot(du * e1[0] + dv * e2[0], du * e1[1] + dv * e2[1]) < 1e-7 * Math.sqrt(area)) { dup = true; break; }
    }
    if (!dup) base.push([U, V]);
  }
  const out = [];
  const ni = domain.rosette ? 0 : Math.min(6, Math.ceil(need / hU) + 1), nj = domain.rosette || domain.frieze ? 0 : Math.min(6, Math.ceil(need / hV) + 1);
  for (const q of base) {
    for (let i = -ni; i <= ni; i++) for (let j = -nj; j <= nj; j++) {
      const U = q[0] + i, V = q[1] + j;
      let far = 0;
      if (!domain.rosette) {
        far = Math.max(0, -U * hU, (U - 1) * hU);
        if (!domain.frieze) far = Math.max(far, -V * hV, (V - 1) * hV);
      }
      if (far > need) continue;
      out.push({ p: [U * e1[0] + V * e2[0], U * e1[1] + V * e2[1], 1], far });
    }
  }
  return out;
}

/** The same on a sphere: every image of the point under the surface's finite group. The sphere is not folded. */
function copiesS(domain, P) {
  const out = [], n = Math.hypot(P[0], P[1], P[2]) || 1, p = [P[0] / n, P[1] / n, P[2] / n];
  const group = Array.isArray(domain.group) && domain.group.length ? domain.group : [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
  for (const g of group) {
    const q = [g[0] * p[0] + g[1] * p[1] + g[2] * p[2], g[3] * p[0] + g[4] * p[1] + g[5] * p[2], g[6] * p[0] + g[7] * p[1] + g[8] * p[2]];
    let dup = false;
    for (const o of out) if (o.p[0] * q[0] + o.p[1] * q[1] + o.p[2] * q[2] > 1 - 1e-10) { dup = true; break; }
    if (!dup) out.push({ p: q, far: 0 });
  }
  return out;
}

/** The kind of the symmetry that keeps a feature still, as a word: features of one kind have one colour. */
function classOf(kind, order) {
  const k = kind === 'round' ? 'port' : kind;
  const n = order === Infinity ? 'inf' : Math.round(order) || 0;
  return k === 'cone' || k === 'corner' ? `${k}:${n}` : k;
}

/**
 * The pebbles of a surface. `sc`: jets.js's scene, where the caller has one. `prev`: the set these take the place
 * of, where there is one (the same surface under a slider): its clock goes on (carryWaves).
 */
export function buildWaves(model, domain, sc = null, prev = null) {
  const none = { kind: domain ? domain.kind : 'B', key: '', topo: '', radius: 0, step: 0, unit: 0, loop: 0, t: 0, gap: 0, width: 0, pad: 0, speed: 0, sites: [], count: 0, jets: [], wells: [], waves: true };
  if (!model || !domain || model.kind === 'B') return none;
  const K = domain.kind, step = STEP[K];
  let nozzles = [], frames = [];
  try { nozzles = jetNozzles(model, domain, sc) || []; } catch { nozzles = []; }
  try { frames = jetFrames(model, domain, sc) || []; } catch { frames = []; }
  const ripple = rippleStep(model);
  if (!(ripple > 0) || !nozzles.length) return none;
  // (the disc that has a feature's share of the surface: prints.js)
  const r0 = RIPPLES * ripple, sites = [];
  const add = (P, o, from, own) => {
    if (!P.every(Number.isFinite)) return;
    let Q = P;
    // (a pebble falls on the fluid's own ground: a feature's frame may stand far out in the plane)
    if (K === 'H') Q = foldPoint(domain, P, FOLDS).q;
    else if (K === 'S') { const n = Math.hypot(P[0], P[1], P[2]) || 1; Q = [P[0] / n, P[1] / n, P[2] / n]; }
    if (!Q.every(Number.isFinite)) return;
    sites.push({ index: sites.length, fi: o.fi, kind: o.kind, from, cls: classOf(o.kind, o.order), P: Q, own: radiusOf(K, r0, K === 'S' ? 1 : own) });
  };
  const row = Math.max(1, Math.round(WAVE_TUNE.row));
  const lined = new Set(), seen = new Set();
  for (const f of frames) {
    const D = f.D, k = f.kind;
    if (k === 'cusp' || k === 'ideal-corner') {
      if (K !== 'H') continue;
      // (in the cusp's mouth: on the far side of its horocycle of length 1 from the cusp, opposite the frame's own
      // place on it, which is the same place whichever copy of the frame this is. A corner at infinity has the
      // half of that horocycle between its two mirrors, and its pebble falls in the middle of that.)
      const u = k === 'cusp' ? 0.5 : 0.25;
      add(placeOf(mul(D, mul(horo(u), mul(rot(Math.PI / 2), step(Math.max(0, WAVE_TUNE.mouth)))))), f, 'cusp', 2);
      lined.add(`${k}:${f.fi}:${f.sub || 0}`);
    } else if (f.whole > 0 && (k === 'mirror' || k === 'cross' || k === 'port' || k === 'round' || k === 'funnel' || k === 'halfFunnel')) {
      // (evenly about the frame's own place, so that a frame that heads the other way has the same row. A handle's
      // second side has its pebbles half way between the first side's.)
      const W = f.whole, off = k === 'round' ? 0 : 0.5;
      for (let i = 0; i < row; i++) add(placeOf(mul(D, step((W * (i + off)) / row))), f, 'line', k === 'mirror' ? 2 : 1);
      lined.add(`${k}:${f.fi}:0`);
    }
  }
  for (const nz of nozzles) {
    const point = (nz.kind === 'cone' || nz.kind === 'corner') ? (nz.wells || []).find((w) => w && !w.deep && w.J) : null;
    const id = `${nz.kind}:${nz.fi}:${nz.part || 0}`;
    if (point) {
      // (one pebble for each point of the surface, however many nozzles stand by it)
      if (seen.has(id)) continue;
      seen.add(id);
      const n = Math.max(1, Math.round(nz.order) || 1);
      add(placeOf(point.J), nz, 'point', nz.kind === 'cone' ? n : 2 * n);
      continue;
    }
    if (lined.has(id) || lined.has(`${nz.kind}:${nz.fi}:0`) || (frames.length === 1 && lined.has(`${nz.kind}:${frames[0].fi}:0`))) continue;
    // (what is left: where the Jets' nozzle for it stands, once for each feature. The edge of a frieze is where
    // the picture of its band ends: its pebble falls a quarter of the band's width in from it.)
    const once = `${nz.kind}:${nz.fi}`;
    if (seen.has(once)) continue;
    seen.add(once);
    const inset = K === 'E' && domain.frieze && nz.kind === 'end' ? 0.5 * (domain.stripHalf || 0) : 0;
    add(placeOf(inset > 0 ? mul(nz.J, step(inset)) : nz.J), nz, 'nozzle', 1);
  }
  if (!sites.length) return none;

  // ---- the surface's own unit, and how the rings are made
  const unit = sites.reduce((s, x) => s + x.own, 0) / sites.length;
  const level = (WAVE_TUNE.level && WAVE_TUNE.level[K]) || Infinity, made = level < Infinity ? level * Math.tanh(unit / level) : unit;
  const gap = Math.max(1e-6, WAVE_TUNE.gap) * made, width = Math.min(0.45 * gap, Math.max(1e-6, WAVE_TUNE.width) * made);
  // (waves-gl.js draws a crest no wider than this either side of its line, however far off it is seen)
  const pad = 0.5 * gap;
  const farMost = K === 'H' ? Math.max(0.2, WAVE_TUNE.far) : K === 'S' ? Math.min(1.45, 0.50 * Math.PI) : Infinity;
  for (const s of sites) s.reach = Math.min(farMost, Math.max(0.05, WAVE_TUNE.reach) * s.own);

  // ---- the copies every pebble's rings are drawn from
  for (const s of sites) {
    const need = s.reach + pad;
    s.copies = K === 'H' ? copiesH(domain, s.P, need) : K === 'E' ? copiesE(domain, s.P, need) : copiesS(domain, s.P);
    s.copies.sort((x, y) => x.far - y.far);
    // (one pebble has no more than a quarter of the room: a ground that is not exact may hand back copies without end)
    if (s.copies.length > WAVE_ROOM / 4) s.copies.length = WAVE_ROOM / 4;
  }
  // Where there are more than the picture has room for, every ring goes less far, by one part for all: a copy at
  // the distance `far` beyond the ground is needed by a ring that reaches far - pad, so it is kept where
  // (far - pad) / reach is under that part, and the part is the least that leaves `most`. It changes evenly under a
  // slider, as the distances do. (A sphere's copies are all on its ground; so are the first of any surface's.)
  const most = Math.max(8, Math.min(WAVE_ROOM, Math.round(WAVE_TUNE.most)));
  let count = sites.reduce((n, s) => n + s.copies.length, 0), part = 1;
  if (count > most) {
    const ratios = [];
    for (const s of sites) for (const c of s.copies) ratios.push(Math.max(0, c.far - pad) / s.reach);
    ratios.sort((x, y) => x - y);
    part = Math.max(0.2, Math.min(1, ratios[most] * (1 - 1e-9)));
    for (const s of sites) {
      s.reach *= part;
      s.copies = s.copies.filter((c) => Math.max(0, c.far - pad) <= s.reach);
    }
    count = sites.reduce((n, s) => n + s.copies.length, 0);
    // (still too many: the surface has more places than the picture has room for. The last features go without.)
    while (count > most && sites.length > 1) { const s = sites.pop(); count -= s.copies.length; }
  }
  // (one speed for all the rings of a surface: the mean of their reaches in TUNE.life)
  const speed = sites.reduce((n, s) => n + s.reach, 0) / sites.length / Math.max(0.2, WAVE_TUNE.life);
  for (const s of sites) s.life = s.reach / speed;

  // ---- when: one feature at a time, in the page's order, evenly through the loop
  const fis = [...new Set(sites.map((s) => s.fi))].sort((x, y) => x - y);
  const beat = Math.min(Math.max(0.1, WAVE_TUNE.beat), WAVE_TUNE.loopMost / fis.length);
  const loop = Math.max(WAVE_TUNE.loopLeast, fis.length * beat);
  // ---- what colour: a kind has the colour of the first feature of that kind
  const first = new Map();
  for (const s of [...sites].sort((x, y) => x.fi - y.fi)) if (!first.has(s.cls)) first.set(s.cls, s.fi);
  for (const s of sites) {
    s.slot = fis.indexOf(s.fi);
    s.t0 = (s.slot * loop) / fis.length;
    s.ink = ((((WAVE_TUNE.inks === 'own' ? s.fi : first.get(s.cls)) % JET_INKS.length) + JET_INKS.length) % JET_INKS.length);
  }
  let topo = '';
  try { topo = `${model.kind}:${sigText(model)}`; } catch { topo = String(model.kind); }
  const set = { kind: K, key: domain.key || '', topo, radius: jetRadius(domain), step: ripple, unit, loop, beat: loop / fis.length, t: 0, gap, width, pad, speed, part, sites, count, jets: [], wells: [], waves: true };
  return carryWaves(prev, set);
}

/** A new set takes the old one's place: its clock goes on where the old one's was (a loop of another length, at the same part of it). */
export function carryWaves(prev, next) {
  if (!next || !next.waves) return next;
  if (prev && prev.waves && prev.loop > 0 && next.loop > 0 && prev.kind === next.kind) next.t = wrap01((prev.t || 0) / prev.loop) * next.loop;
  return next;
}

/** The set's clock goes on by dt seconds, round the loop. */
export function stepWaves(set, dt) {
  if (!set || !set.waves || !(set.loop > 0)) return 0;
  set.t = wrap01(((set.t || 0) + Math.max(0, dt)) / set.loop) * set.loop;
  return set.t;
}

/**
 * How strong a pebble's rings are at the age `age` of the `life` they have: up in TUNE.rise seconds, ebbing as they
 * grow, and thinning to nothing over the last TUNE.fade of their way.
 */
export function waveStrength(age, life) {
  if (!(age >= 0) || !(life > 0) || age >= life) return 0;
  const u = age / life, fade = clamp(WAVE_TUNE.fade, 0.01, 1);
  return smooth(age / Math.max(1e-3, WAVE_TUNE.rise)) * (1 - clamp(WAVE_TUNE.ebb, 0, 1) * u) * (1 - smooth((u - (1 - fade)) / fade));
}

/**
 * The pebbles whose rings are in the water at the time t of the loop: [{ site, age, r, amp }], `age` seconds since
 * it fell, `r` how far its first ring has gone, `amp` how strong its rings are. A ring that outlives the loop is
 * there twice, of two ages.
 */
export function dropsAt(set, t = null) {
  const out = [];
  if (!set || !set.waves || !(set.loop > 0)) return out;
  const now = t === null || t === undefined ? (set.t || 0) : t;
  for (const s of set.sites) {
    for (let age = wrap01((now - s.t0) / set.loop) * set.loop; age < s.life; age += set.loop) {
      const amp = waveStrength(age, s.life);
      if (amp > 1e-4) out.push({ site: s, age, r: set.speed * age, amp });
    }
  }
  return out;
}

/** The measure a ring is told in: of a distance d, what grows with it and needs no acosh, sqrt or acos to compare. */
function measureOf(K, d) {
  if (K === 'H') return Math.cosh(d) - 1;
  if (K === 'S') return 1 - Math.cos(Math.min(Math.PI, d));
  return d * d;
}

/**
 * This moment's rings, for the shader: for every copy that can reach the ground now, A gets [x, y, z, r] (where the
 * copy stands, and how far its pebble's first ring has gone) and B gets [lo, hi, amp, ink] (between which measures
 * of distance its rings are, how strong, which colour). -> how many.
 */
export function packWaves(set, t, A, B) {
  if (!set || !set.waves) return 0;
  const K = set.kind, room = Math.min(A.length, B.length) >> 2, crests = Math.max(1, Math.round(WAVE_TUNE.crests));
  let n = 0;
  const wake = WAVE_TUNE.wake > 0;
  for (const dr of dropsAt(set, t)) {
    // (with a wake, all that is nearer the pebble than its first ring is drawn; with none, the rings alone)
    const s = dr.site, lo = wake ? 0 : measureOf(K, Math.max(0, dr.r - (crests - 1) * set.gap - set.pad)), hi = measureOf(K, dr.r + set.pad);
    for (const c of s.copies) {
      if (c.far > dr.r + set.pad) break;
      if (n >= room) return n;
      const o = 4 * n;
      A[o] = c.p[0]; A[o + 1] = c.p[1]; A[o + 2] = c.p[2]; A[o + 3] = dr.r;
      B[o] = lo; B[o + 1] = hi; B[o + 2] = dr.amp; B[o + 3] = s.ink;
      n++;
    }
  }
  return n;
}

/** How strong the rings of one pebble are at the distance d from it, when its first ring has gone r: one crest, the nearest. */
export function crestAt(d, r, gap, width, crests = WAVE_TUNE.crests, fall = WAVE_TUNE.fall) {
  const x = r - d, k = clamp(Math.floor(x / gap + 0.5), 0, Math.max(1, Math.round(crests)) - 1);
  const e = (x - k * gap) / width;
  if (!(Math.abs(e) < 1)) return 0;
  const bump = (1 - e * e) * (1 - e * e);
  // (a crest comes up out of the place the pebble fell: it is not there before its radius is)
  return bump * Math.pow(fall, k) * smooth((r - k * gap) / (0.6 * gap));
}

/** The distance between two points, in each geometry (of the hyperboloid, of the plane, of the sphere). */
export function distOf(K, a, b) {
  if (K === 'H') {
    const dx = a[0] - b[0], dy = a[1] - b[1], dz = (dx * (a[0] + b[0]) + dy * (a[1] + b[1])) / (a[2] + b[2]);
    return 2 * Math.asinh(Math.sqrt(Math.max(0, 0.25 * (dx * dx + dy * dy - dz * dz))));
  }
  if (K === 'S') return 2 * Math.asin(Math.min(1, 0.5 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/**
 * What the rings add up to at the point x of the fluid's ground at the time t: { a, rgb }, `a` their strength and
 * `rgb` their colour times it (the brighter tone of each ink). What waves-gl.js draws, worked out here for the
 * tests; x as the copies are told (of the hyperboloid, of the cell's plane, of the sphere).
 */
export function waveAt(set, t, x) {
  const out = { a: 0, rgb: [0, 0, 0] };
  if (!set || !set.waves) return out;
  const K = set.kind;
  for (const dr of dropsAt(set, t)) {
    const ink = JET_INKS[dr.site.ink].b;
    for (const c of dr.site.copies) {
      if (c.far > dr.r + set.pad) break;
      const d = distOf(K, x, c.p);
      const w = dr.amp * (crestAt(d, dr.r, set.gap, set.width) + Math.max(0, WAVE_TUNE.wake || 0) * smooth((dr.r - d + set.width) / (2 * set.width)));
      if (w > 0) { out.a += w; out.rgb[0] += w * ink[0]; out.rgb[1] += w * ink[1]; out.rgb[2] += w * ink[2]; }
    }
  }
  return out;
}

/** The point of the fluid's ground that a point of its plane is a copy of, as the copies are told: for the tests and the checks. */
export function groundPoint(domain, p) {
  if (domain.kind === 'H') return foldPoint(domain, p, FOLDS).q;
  if (domain.kind === 'S') { const n = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / n, p[1] / n, p[2] / n]; }
  const [a, b, c, d] = domain.inv, e1 = domain.e1, e2 = domain.e2;
  let U = a * p[0] + b * p[1], V = c * p[0] + d * p[1] + (domain.frieze ? 0.5 : 0);
  if (!domain.rosette) { U = wrap01(U); if (!domain.frieze) V = wrap01(V); }
  return [U * e1[0] + V * e2[0], U * e1[1] + V * e2[1], 1];
}

export const WAVE_COPIES = { copiesH, copiesE, copiesS, beyondH };
