// print.js — the print on the paper: The Folding's Paisley in the hyperbolic plane. Pure: no DOM.
//
// A pattern of the ORBIFOLD: a few commas (`marks`) and all their copies under the group. A comma is the union of
// the hyperbolic discs of radius sigma · w(t) along a spine, w falling from 1 at the head to a round tip: the comma of
// src/patterns/paisley.js with its spine drawn in the hyperbolic plane (the same length and the same turning, step by
// step), so two commas of one size and curl are congruent wherever they lie. An isometry carries a disc onto a disc, and
// in the Poincaré disc a hyperbolic disc is a round disc: so every copy of a comma, however far out, is a union of round
// discs in the picture, and the signed distance to the print is
//     sd(q) = min over the discs (c, r) near q of |q − c| − r        (negative inside a comma: the dark tone).
//
// The renderer (src/render3d.js, a shape print: mode 3) wants one signed-distance texture and paper coordinates. Every
// copy of the tile carries the TILE's own Poincaré coordinates as its paper coordinates (mesh.js uv), so one texture
// over a square that holds the tile prints the whole pattern, and it is the group's by construction.
//
//   marksOf(O)                      the orbifold's commas: [{ x, y, turn, sigma, e, stout, tip }] in its own frame
//   commaDiscs(mark, n)             its discs: [{ c: [x, y, w], R }]  (hyperbolic centre and radius)
//   printDiscs(O, box, pad, marks)  the round discs [x, y, r, …] of every copy that comes near the square `box`
//                                   (marks: other commas than the orbifold's own, for the tool that grows them)
//   bakePrint(O, D, { size })       -> setStyle's print: { mode: 3, A, I, O, tex: { size, data, range }, box }
//   printSd(O, q)                   the signed distance at the paper point q = [x, y] (exact, slow: for tests)

import { fromDisc, toDisc, apply, mul, boost, rotation, onSheet, fromKlein } from './h2.js';

const RAD = Math.PI / 180;
/** The comma's cut, in head radii (src/patterns/paisley.js KNOBS.shape and .stout). */
export const SHAPE = Object.freeze({ L0: 4.2, L1: 5.8, turn0: 180, turn1: 70, late0: 0.4, late1: 0, taper: 1.7, tip: 0.08 });
export const STOUT = Object.freeze({ L0: 3.1, L1: 3.9, turn0: 170, turn1: 85, late0: 0.45, late1: 0.25, taper: 1.3, tip: 0.11 });

/**
 * The spine of the comma of head radius sigma (hyperbolic), curl e, in its own frame: the head's centre at the origin,
 * the tail leaving upward (+y) and curling to the left. -> { n, c: Float64Array(3 (n + 1)) hyperboloid points,
 * R: Float64Array(n + 1) hyperbolic radii, length }
 *   tip   the tip's radius in head radii, when it is to be blunter than the cut's own
 */
export function commaSpine(sigma, e, stout = 0, tip = 0, n = 144) {
  const K = stout ? STOUT : SHAPE;
  const L = K.L0 + (K.L1 - K.L0) * e, Th = (K.turn0 + (K.turn1 - K.turn0) * e) * RAD, m = K.late0 + (K.late1 - K.late0) * e, q = K.taper;
  const cEnd = Math.acos(Math.pow(K.tip, 1 / q));
  const tipB = Math.min(0.6, Math.max(K.tip, tip)), lift = (1 - tipB) / (1 - K.tip);
  const w = (t) => tipB + lift * (Math.pow(Math.cos(cEnd * t), q) - K.tip);
  const th = (t) => Math.PI / 2 + Th * ((1 - m) * t + m * t * t);
  const c = new Float64Array(3 * (n + 1)), R = new Float64Array(n + 1);
  // the frame F: the spine's point is F · origin and its heading F · (the x direction). A step: half the turn, the
  // step's length straight on, the other half of the turn.
  const d = (sigma * L) / n, ch = Math.cosh(d), sh = Math.sinh(d);
  let F = rotation(th(0));
  c[0] = 0; c[1] = 0; c[2] = 1; R[0] = sigma * w(0);
  for (let i = 1; i <= n; i++) {
    const half = (th(i / n) - th((i - 1) / n)) / 2, co = Math.cos(half), si = Math.sin(half);
    // S = Rot(half) · T(d) · Rot(half), written out
    const S = [
      co * ch * co - si * si, -co * ch * si - si * co, co * sh,
      si * ch * co + co * si, -si * ch * si + co * co, si * sh,
      sh * co, -sh * si, ch,
    ];
    F = mul(F, S);
    if (i % 24 === 0) F = tidy(F);
    c[3 * i] = F[2]; c[3 * i + 1] = F[5]; c[3 * i + 2] = F[8]; R[i] = sigma * w(i / n);
  }
  return { n, c, R, length: sigma * L };
}
// an isometry put back in shape after many products: its last column on the sheet is all the spine needs
function tidy(F) {
  const p = onSheet([F[2], F[5], F[8]]);
  F[2] = p[0]; F[5] = p[1]; F[8] = p[2];
  return F;
}

/** The discs of a mark in the orbifold's frame: [{ c, R }]. */
export function commaDiscs(mark, n = 144) {
  const S = commaSpine(mark.sigma, mark.e, mark.stout, mark.tip || 0, n);
  const B = mul(boost(fromDisc(mark.x, mark.y)), rotation(mark.turn)), out = [];
  for (let i = 0; i <= S.n; i++) out.push({ c: onSheet(apply(B, [S.c[3 * i], S.c[3 * i + 1], S.c[3 * i + 2]])), R: S.R[i] });
  return out;
}

/**
 * The commas of each orbifold, grown by dev/grow-print.mjs in its default tile (the first preset's) and pinned here,
 * so that every engine draws the same print: [x, y (the head, Poincaré coordinates in the kaleidoscope's frame before
 * its `turn`), turn, sigma (the head's hyperbolic radius), e (curl), stout, tip (head radii; 0: the cut's own)].
 */
export const GROWN = {
  '237': [
    [-0.09451676969, -0.01983140016, 4.207693874, 0.09171197122, 0.375, 0, 0.08434692543],
    [-0.04023405693, 0.06050568813, 3.701128078, 0.04661133888, 0, 0, 0.1659601072],
  ],
  '2223': [
    [-0.01596331307, -0.1489210765, 5.358173643, 0.226159367, 0.375, 0, 0.09049607112],
    [-0.09325691828, 0.07888019462, 1.636460327, 0.1349367272, 0.25, 0, 0.1516750449],
  ],
  '3*4': [
    [-0.001525899017, 0.1374703882, 2.338754037, 0.1266381995, 0.5, 0, 0.08080711127],
    [0.03641257961, 0.002635041334, 2.657725198, 0.04670097651, 1, 1, 0.2191231928],
    [0.04823263311, 0.2410405176, 2.445452552, 0.03448163295, 0, 1, 0.2967744333],
  ],
  '*237': [
    [-0.05317074208, -0.01015968582, 4.336074453, 0.0610127733, 0.375, 0, 0.08965190469],
    [-0.1053926536, -0.03031635217, 0.7575423109, 0.03234399367, 0, 1, 0.1691167576],
    [-0.01450560023, 0.03362683839, 4.714375688, 0.02310052917, 1, 1, 0.2367872743],
  ],
};

const markCache = new Map();
export function marksOf(O) {
  if (markCache.has(O.id)) return markCache.get(O.id);
  const rows = GROWN[O.id] || fallback(O), t = O.turn || 0, co = Math.cos(t), si = Math.sin(t);
  // the rows are in the kaleidoscope's frame before it is turned (orbifolds.js `turn`): the print turns with it
  const marks = rows.map((r) => ({ x: co * r[0] - si * r[1], y: si * r[0] + co * r[1], turn: r[2] + t, sigma: r[3], e: r[4], stout: r[5] || 0, tip: r[6] || 0 }));
  markCache.set(O.id, marks);
  return marks;
}
/** An orbifold nobody grew a print for: one comma in the middle of its kaleidoscope's cell. */
function fallback(O) {
  const p = toDisc(O.K.inCentre), t = -(O.turn || 0), co = Math.cos(t), si = Math.sin(t);
  return [[co * p[0] - si * p[1], si * p[0] + co * p[1], 0.6 + t, 0.42 * O.K.inradius, 0.75, 0, 0]];
}

const discCache = new Map();
function discsOf(O) {
  if (!discCache.has(O.id)) discCache.set(O.id, marksOf(O).map((m) => commaDiscs(m)));
  return discCache.get(O.id);
}

/**
 * The round discs of the print near a square of the paper. box = [x0, y0, side]; pad: how far beyond it a disc still
 * counts. -> Float64Array of (x, y, r) triples.
 *   near   { centre: [x, y, w], radius }: only the copies within this hyperbolic disc are looked at (a large tile's
 *          square reaches the rim of the Poincaré disc, where the copies are without number, and the tile reads none
 *          of them: bakePrint)
 */
export function printDiscs(O, box, pad = 0, own = null, near = null) {
  const K = O.K, marks = own ? own.map((m) => commaDiscs(m)) : discsOf(O), out = [];
  const cx = box[0] + box[2] / 2, cy = box[1] + box[2] / 2, half = box[2] / 2 + pad;
  // how far the square reaches: the hyperbolic distance from its middle to its farthest corner (kept inside the disc)
  const lim = 0.9995;
  let reach = 0;
  const mid = fromDisc(clampDisc(cx, cy, lim)[0], clampDisc(cx, cy, lim)[1]);
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const q = clampDisc(cx + sx * half, cy + sy * half, lim), p = fromDisc(q[0], q[1]);
    reach = Math.max(reach, Math.acosh(Math.max(1, -(p[0] * mid[0] + p[1] * mid[1] - p[2] * mid[2]))));
  }
  // every mark lies within `far` of the kaleidoscope's middle (the origin), and a cell is named by where it takes it
  let far = 0;
  for (const discs of marks) for (const d of discs) far = Math.max(far, Math.acosh(Math.max(1, d.c[2])) + d.R);
  const cells = (near ? K.cellsNear(near.centre, near.radius + far + 1e-6) : K.cellsNear(mid, reach + far + 1e-6)).filter((c) => O.inG(c));
  for (const cell of cells) {
    for (const discs of marks) for (const d of discs) {
      const c = apply(cell.M, d.c), w = c[2] > 1 ? c[2] : 1, dc = Math.acosh(w), a = Math.tanh((dc - d.R) / 2), b = Math.tanh((dc + d.R) / 2);
      const l = Math.hypot(c[0], c[1]), mm = (a + b) / 2, r = (b - a) / 2, x = l > 1e-300 ? (c[0] / l) * mm : 0, y = l > 1e-300 ? (c[1] / l) * mm : 0;
      if (Math.abs(x - cx) > half + r || Math.abs(y - cy) > half + r) continue;
      out.push(x, y, r);
    }
  }
  return Float64Array.from(out);
}
function clampDisc(x, y, lim) { const l = Math.hypot(x, y); return l > lim ? [(x / l) * lim, (y / l) * lim] : [x, y]; }

/** The square of the paper a tile's print is baked over: [x0, y0, side], the tile's own box and a margin all round. */
export function printBox(D, margin = 0.09) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const n = D.poly.length;
  for (let i = 0; i < n; i++) {
    const a = D.poly[i], b = D.poly[(i + 1) % n];
    for (let k = 0; k < 24; k++) {
      const t = k / 24, d = toDisc(fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])));
      if (d[0] < x0) x0 = d[0]; if (d[0] > x1) x1 = d[0]; if (d[1] < y0) y0 = d[1]; if (d[1] > y1) y1 = d[1];
    }
  }
  const side = Math.max(x1 - x0, y1 - y0) * (1 + 2 * margin);
  return [(x0 + x1) / 2 - side / 2, (y0 + y1) / 2 - side / 2, side];
}

/** How many texels the texture's field reaches from an outline before it saturates. */
export const RANGE_TEXELS = 6;
/** A print's square whose corners lie within this of the middle of the Poincaré disc is baked whole. */
export const BOX_WHOLE = 0.9;
/** A tile that reaches the rim (domain.js, D.cusped): how far beyond its corners in the plane its commas are baked. */
export const PRINT_DEEP = 3.4;

/**
 * The print of the orbifold for the tile D, as the renderer's shape print: a signed-distance texture over printBox(D).
 * (The texture repeats outside its square; the tile lies inside it, a margin away from its sides.)
 */
export function bakePrint(O, D, opts = {}) {
  const size = opts.size || 512, box = printBox(D, opts.margin ?? 0.09), side = box[2], texel = side / size, range = RANGE_TEXELS * texel;
  // A large tile (a pillow with five cone points, say): its square reaches out to the rim, and the copies near the
  // rim are without number. The texture is read on the tile alone, so there only the copies that come within the
  // field's reach of the tile are baked. (A small tile's square is baked whole, as it always was.)
  const corner = Math.hypot(Math.abs(box[0] + side / 2) + side / 2, Math.abs(box[1] + side / 2) + side / 2);
  let near = null;
  if (D.cusped) {
    // A tile that reaches the rim: its needle is thinner than a texel long before the rim, and the copies along it
    // are without number. The commas are baked as far as PRINT_DEEP beyond the tile's corners in the plane.
    near = { centre: D.centre, radius: D.body + PRINT_DEEP };
  } else if (corner > BOX_WHOLE) {
    const rt = Math.tanh((Math.acosh(Math.max(1, D.centre[2])) + D.radius) / 2);
    near = { centre: D.centre, radius: D.radius + 2 * (Math.atanh(Math.min(0.99995, rt + range)) - Math.atanh(rt)) };
  }
  const discs = printDiscs(O, box, range, opts.marks || null, near), nd = discs.length / 3;
  // a grid of buckets: the discs that can be within `range` of a point of the bucket
  const G = 48, cell = side / G, hd = (cell * Math.SQRT2) / 2, start = new Int32Array(G * G + 1), count = new Int32Array(G * G);
  const span = (k) => {
    const x = discs[3 * k], y = discs[3 * k + 1], r = discs[3 * k + 2] + range;
    return [Math.max(0, Math.floor((x - r - box[0]) / cell)), Math.min(G - 1, Math.floor((x + r - box[0]) / cell)), Math.max(0, Math.floor((y - r - box[1]) / cell)), Math.min(G - 1, Math.floor((y + r - box[1]) / cell))];
  };
  const touches = (k, i, j) => {
    const mx = box[0] + (i + 0.5) * cell, my = box[1] + (j + 0.5) * cell;
    return Math.hypot(mx - discs[3 * k], my - discs[3 * k + 1]) - discs[3 * k + 2] < range + hd;
  };
  for (let k = 0; k < nd; k++) { const [i0, i1, j0, j1] = span(k); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (touches(k, i, j)) count[j * G + i]++; }
  for (let b = 0; b < G * G; b++) start[b + 1] = start[b] + count[b];
  const list = new Int32Array(start[G * G]), fill = start.slice(0, G * G);
  for (let k = 0; k < nd; k++) { const [i0, i1, j0, j1] = span(k); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (touches(k, i, j)) list[fill[j * G + i]++] = k; }
  const data = new Uint8Array(size * size), per = size / G;
  for (let j = 0; j < size; j++) {
    const y = box[1] + (j + 0.5) * texel, bj = Math.min(G - 1, Math.floor(j / per));
    for (let i = 0; i < size; i++) {
      const x = box[0] + (i + 0.5) * texel, b = bj * G + Math.min(G - 1, Math.floor(i / per));
      let sd = range;
      for (let a = start[b], z = start[b + 1]; a < z; a++) {
        const k = 3 * list[a], dx = x - discs[k], dy = y - discs[k + 1], d = Math.sqrt(dx * dx + dy * dy) - discs[k + 2];
        if (d < sd) sd = d;
      }
      const v = Math.round(128 + (127 * sd) / range);
      data[j * size + i] = v < 1 ? 1 : v > 255 ? 255 : v;
    }
  }
  return {
    mode: 3, A: new Float32Array([side, 0, 0, side]), I: new Float32Array([1 / side, 0, 0, 1 / side]), O: new Float32Array([box[0], box[1], range]),
    tex: { size, data, range }, box, discs: nd,
  };
}

/** The signed distance to the print at the paper point q = [x, y] (Poincaré coordinates, the orbifold's frame). */
export function printSd(O, q) {
  const eps = 1e-3, discs = printDiscs(O, [q[0] - eps, q[1] - eps, 2 * eps], 0.25 * (1 - q[0] * q[0] - q[1] * q[1]));
  let sd = Infinity;
  for (let k = 0; k < discs.length; k += 3) sd = Math.min(sd, Math.hypot(q[0] - discs[k], q[1] - discs[k + 1]) - discs[k + 2]);
  return sd;
}

/** The dark share of the print: the part of a tile its commas cover (a grid of the Klein picture, weighed by area). */
export function darkShare(O, D, n = 140, marks = null) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of D.poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const pts = [];
  let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const kx = x0 + ((i + 0.5) / n) * (x1 - x0), ky = y0 + ((j + 0.5) / n) * (y1 - y0);
    if (kx * kx + ky * ky >= 1) continue;
    const p = fromKlein(kx, ky);
    if (!D.contains(p)) continue;
    const d = toDisc(p), wgt = p[2] ** 3;                    // the Klein picture's area element is w³ dkx dky
    pts.push(d[0], d[1], wgt);
    bx0 = Math.min(bx0, d[0]); bx1 = Math.max(bx1, d[0]); by0 = Math.min(by0, d[1]); by1 = Math.max(by1, d[1]);
  }
  const side = Math.max(bx1 - bx0, by1 - by0) + 1e-6, discs = printDiscs(O, [bx0, by0, side], 0, marks);
  let dark = 0, all = 0;
  for (let k = 0; k < pts.length; k += 3) {
    all += pts[k + 2];
    for (let a = 0; a < discs.length; a += 3) {
      const dx = pts[k] - discs[a], dy = pts[k + 1] - discs[a + 1];
      if (dx * dx + dy * dy < discs[a + 2] * discs[a + 2]) { dark += pts[k + 2]; break; }
    }
  }
  return all > 0 ? dark / all : 0;
}
