// chainmail.js — the Voronoi chainmail of PQRS weaves, for this page's states. Pure: no DOM.
//
// His ask (Sun 29 Nov 2026, 09:52, from the page's Session tab): 'add a checkbox called "Voronoi chainmail" which for
// the pattern, impplements Voronoi chainmail from https://spacesheep.dev/@yaroslavvb/pqrs-weaves'. This is that
// page's solution 5, "Intrinsic Voronoi Chainmail Collars" (docs/pqrs-weaves/weave-math.mjs computeVoronoiPrototypes),
// built again on this page's own engine imports:
//
// Round every copy of every cone point lies a COLLAR: the rim of that copy's Voronoi cell among ALL copies of all
// four cone points, pushed out by OVERLAP toward cone points of another name (so neighbouring collars lie over one
// another and link like mail) and held back to OWN from copies of its own name (two collars of one colour never
// touch). The cell is worked out in the chart round the cone point in which straight lines are geodesics (the Klein
// disc of the hyperbolic plane; the plane itself for 2222), where it is a convex polygon cut by one line a neighbour.
// It depends on the orbifold's shape alone: not on which loop is the engine's cut, and it moves continuously with
// every Length and Twist. Each cone point has one colour and one tier, P over Q over R over S.
//
//   const C = chainmailOf(state);              state: the engine's (state.js)
//   C.kind                 'H' | 'E'
//   C.cones[f]             by feature 0..3 (P, Q, R, S):
//       f, slot, order
//       centre             the cone point's home point in the engine's PAIR FRAME of `state` (hyperboloid [x, y, z];
//                          2222: the plane point [x, y, 1])
//       ring               the collar: N = order * m points of the pair frame, counter-clockwise round the centre,
//                          closed (the last joins the first); the cone point's own turn carries point i to i + m, so
//                          points 0 .. m are ONE closed ring on the orbifold
//       m                  points a turn of the cone point
//       fine               the same collar as a smooth curve through those points, FINE points for each (point i of
//                          `ring` is point FINE i of `fine`): for a large drawing, and for the solid
//       cell               the Voronoi cell itself: its corners, in the pair frame
//       reach              how far the collar reaches from the centre (a distance)
//       exact              every cone point near enough to cut the collar was looked at
//   C.copies(focus, radius)   the copies of the four cone points within `radius` of `focus` (a point of the pair
//                          frame): [{ f, M }], M the motion of the pair frame (row-major 9) that carries cone point
//                          f's home ring and cell onto that copy's. Each copy once.
//   C.tiles(focus, radius)    every motion of the pattern near that place: [M], one a tile (the orbifold's whole
//                          group, as far as it reaches there): what is not a ring round one cone point is drawn by them
//   C.pieces(path)         (the hyperbolic plane only) a chain of points of the pair frame, cut where it leaves a
//                          tile, each piece brought home into the first tile:
//                          { list: [{ pts: [[x, y, z], …], first, last }], reach }   (first, last: the chain's own ends)
//                          Under every motion of C.tiles(focus, radius + reach) the pieces are the chain under every
//                          motion of the pattern, each stretch once, and none within `radius` of the focus is missed
//
// INTERLINKED: chainmailOf(state, { link: true }). His question (Sun 29 Nov 2026): "Is it possible to make the
// chainmail interlinked and have the twists proceed without breaking the chain? This would certainly require making
// the individual rings larger."
//
// WHAT CANNOT BE. Let the cut's Twist go round once. The orbifold is the one it was, and so is every picture of it;
// but in the plane every copy on one side of a lift of the cut's loop has slid by one whole period of the loop against
// the copies on its other side (that is what a Twist is). Two collars that are linked stay linked for as long as
// neither is broken, wherever their cone points go. So a collar linked with a collar across the loop would, after n
// turns, be linked with a collar n periods away: no ring of any size does that for ever, and if the picture is to
// be the same after every turn it has to be linked with all the copies along the loop, or with none. NOTHING CAN BE
// LINKED ACROSS THE LOOP THAT IS TWISTED, however large the rings. (And any two of the four cone points are parted
// by one of the three loops: nothing can stay linked under the Twists of all three cards.)
//
// WHAT CAN. The copies that do not slide against one another are those of one PILLOW of the loop (its two cone
// points and all their copies inside one lift of the pillow). So the two collars of each pillow of the cut are
// linked, for ever: each collar reaches LINK (1.4) of the half distance toward its mate instead of 1.08 (the rings
// are larger there, as he foresaw), the two lie over one another round the middle of the seal, and each goes under
// and then over its mate. The two pillows are two layers: the pillow of P lies over the other everywhere, and a Twist
// slides one layer over the other. The cut is the loop whose slider moved last; when another card's slider moves the
// links are those of that card's pillows.
//   C.link.pairs           [{ x, y, free, ok }] the cut's two pillows, the pillow of P last (on top); x < y its names
//       free               its two collars can stay linked all the way round the Twist (freeToLink: with a long
//                          loop the two cone points of a pillow stand so far apart that copies of their own name
//                          come between them, and collars of one colour never touch; then the pillow's collars are
//                          the plain ones, one lying on the other). It depends on the Length alone, never on the Twist
//       ok                 they are linked (they cross twice)
//       clean              [forward, back]: the piece of y's collar ends, either way, where only the collar is seen
//   C.cones[y].over        [{ edge, body, full, band, centre }] one for each of y's mates: the stretch of y's collar
//                          that lies OVER x's (chains of points of the pair frame). Drawn after x's collar; everywhere
//                          else x's collar is on top. `full` is to be painted only on that mate's ribbon (`band`: the
//                          stretch of its collar there; `centre`: its cone point); `edge` and `body` (`edge` and a
//                          little more at both ends) are cut to be laid down as they are (overPieces says where)

import { fourConeCentered, psuI, psuInv, psuMul, psuApplyDisc, discDist } from '../../two-features-two-handles/src/handles.js';
import { tilesPSU, locateTilePSU } from '../../two-features-two-handles/src/pattern-ext.js';
import { layout } from './flips.js';

export const OVERLAP = 1.08;            // a collar toward a cone point of another name: this share of the half distance
export const OWN = 0.84;                // ... toward a copy of its own name
export const RING_POINTS = 36;          // about this many points a collar
const SMOOTH_PASSES = 2;
export const FINE = 3;                  // the same collar as a smooth curve: this many points for each (for a large drawing)
// INTERLINKED (see the head of the file): toward the cone point it shares a pillow with, a collar reaches this share
// of the half distance, so that the two lie well over one another and can be linked
export const LINK = 1.4;
const LINK_SIDE = 0.3;                  // ... and no cone point of another name cuts into it within this share of the seal to either side
const LINK_SIDE_LEAST = 0.07;           // the two are linked only where both keep this share of the seal to either side of its middle
const PIECE_WIDTH = 0.13;               // the widest a ribbon is, in the pattern's own lengths (a phone's pane)
const PIECE_STEP = 0.015;               // a collar is walked in steps of this, from a crossing outward
const PIECE_PAD = 0.02;                 // a piece ends this far clear of every ribbon it must not paint over
const PIECE_MORE = 0.06;                // its colour runs this much past its dark edge at both ends
const PIECE_FAR = 1.5;                  // the farthest a piece is looked for, from its crossing
const NO_COMMAS = [null, null, null, null];
const TAU = 2 * Math.PI;
const WALKS = [3.4, 4.6, 5.8, 6.8];     // how far the cone points round one are looked for (hyperbolic), tried in turn
const SEED_H = 0.9995, SEED_SIDES = 16;
const CELL_PIECES = 6;                  // a side of a hyperbolic cell is handed over in this many pieces

const mul3 = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) C[3 * r + k] = A[3 * r] * B[k] + A[3 * r + 1] * B[3 + k] + A[3 * r + 2] * B[6 + k]; return C; };
const app = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
/** The slide of the hyperbolic plane that takes the point p to the origin (0, 0, 1), and the one that takes the origin to p. */
const slideTo0 = (p) => { const [x, y, z] = p, k = 1 / (z + 1); return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z]; };
const slideFrom0 = (p) => { const [x, y, z] = p, k = 1 / (z + 1); return [1 + x * x * k, x * y * k, x, x * y * k, 1 + y * y * k, y, x, y, z]; };
const onH = (v) => [v[0], v[1], Math.sqrt(1 + v[0] * v[0] + v[1] * v[1])];

/**
 * The part of a convex polygon with x . u <= rhs. A corner within `tol` of the line counts as on it: so the same line
 * a second time (a cone point is met through several tiles, to rounding) cuts nothing and leaves no corner.
 */
function clip(poly, ux, uy, rhs, tol = 0) {
  const out = [], n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], da = a[0] * ux + a[1] * uy - rhs, db = b[0] * ux + b[1] * uy - rhs;
    if (da <= tol) out.push(a);
    if ((da < -tol && db > tol) || (da > tol && db < -tol)) { const t = da / (da - db); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
  }
  return out;
}
/** A polygon with every side cut into k equal pieces (in the Klein disc a side's points are the geodesic's). */
function pieces(poly, k) {
  const out = [], n = poly.length;
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; for (let s = 0; s < k; s++) out.push([a[0] + (s / k) * (b[0] - a[0]), a[1] + (s / k) * (b[1] - a[1])]); }
  return out;
}
/** A polygon without the corners that fall on the one before (a line through a corner leaves two). */
function tidy(poly, eps) {
  const out = [];
  for (const v of poly) { const p = out[out.length - 1]; if (!p || Math.hypot(v[0] - p[0], v[1] - p[1]) > eps) out.push(v); }
  while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= eps) out.pop();
  return out;
}
/** Nearest first; of equally far ones, by direction (so that a cone point met twice stands next to itself). */
const byDistance = (a, b) => (Math.abs(a.d - b.d) > 1e-10 ? a.d - b.d : (a.ux - b.ux) || (a.uy - b.uy));
const reachOf = (poly) => { let m = 0; for (const v of poly) m = Math.max(m, Math.hypot(v[0], v[1])); return m; };
function seed(big) {
  const poly = [];
  for (let a = 0; a < SEED_SIDES; a++) { const t = (TAU * a) / SEED_SIDES; poly.push([big * Math.cos(t), big * Math.sin(t)]); }
  return poly;
}

/**
 * The cell and the collar round the origin of a chart whose straight lines are geodesics, from the other cone points
 * there, nearest first: [{ f, ux, uy, d }] (the unit direction to one, and its distance). chartOf maps a distance from
 * the origin to the chart's radius (tanh for the Klein disc, the identity for the plane). Returns the two polygons and
 * `need`: the chart radius out to which a cone point's half distance could still have cut either.
 */
function cellAndCollar(f, nbrs, chartOf, big, overlap, mate = null) {
  const own = Math.min(OWN, overlap), least = Math.min(own, overlap, 1);
  let cell = seed(big), ring = seed(big), rc = big, rr = big, prev = null, guard = null;
  if (mate) {
    // INTERLINKED, first round: the sides toward the mates, and the copies of the collar's own name (two collars of
    // one colour never touch). What is left of it between its mate's side and its own (mate.strip) is where the two
    // lie over one another: no cone point of another name may cut in there.
    for (const u of mate.dirs) ring = clip(ring, u[0], u[1], mate.side, 0);
    rr = reachOf(ring);
    for (const q of nbrs) {
      if (q.f !== f) continue;
      const rhs = chartOf((own * q.d) / 2);
      if (rhs >= rr) break;
      ring = clip(ring, q.ux, q.uy, rhs, 1e-11 * rr);
      if (ring.length < 3) break;
      rr = reachOf(ring);
    }
    guard = mate.guardOf(ring);
  }
  for (const q of nbrs) {
    if (chartOf((least * q.d) / 2) >= Math.max(rc, rr)) break;          // (nearest first: no later one cuts either)
    // (the same cone point again, met through another tile)
    if (prev && Math.abs(q.d - prev.d) < 1e-9 && Math.abs(q.ux - prev.ux) + Math.abs(q.uy - prev.uy) < 1e-9) continue;
    prev = q;
    const tol = 1e-11 * Math.min(big, Math.max(rc, rr));
    cell = clip(cell, q.ux, q.uy, chartOf(q.d / 2), tol);
    if (cell.length < 3) break;
    rc = reachOf(cell);
    if (mate && (q.f === f || mate.is(q))) continue;                    // (cut in the first round; a mate's side is there already)
    let rhs = chartOf(((q.f === f ? own : overlap) * q.d) / 2);
    if (guard) rhs = Math.max(rhs, guard(q.ux, q.uy));
    ring = clip(ring, q.ux, q.uy, rhs, tol);
    if (ring.length < 3) break;
    rr = reachOf(ring);
  }
  const eps = 1e-7 * Math.max(rc, rr);
  return { cell: tidy(cell, eps), ring: tidy(ring, eps), need: Math.max(rc, rr), least };
}

/**
 * INTERLINKED: what a collar needs to know of its mates, in its own chart. `u0` the unit direction to one mate, `s`
 * its distance (the seal), `order` the cone point's own (its mates stand evenly round it), `reach` the share of the
 * half distance the collar reaches toward a mate. Returns { dirs, side, strip, is(q), guardOf(polygon) }:
 *   side      the chart radius of the collar's side toward a mate
 *   strip     the chart radius of the MATE's side toward the collar: between the two the collars lie over one another
 *   guardOf   for the collar as its mates and its own name leave it: guard(ux, uy), the least a cone point of another
 *             name in the direction u may cut at, so that it cuts nothing of the collar between those two sides
 *             within LINK_SIDE of the seal to either side of it
 */
function matesOf(mateName, u0, s, order, chartOf, point, reach = LINK) {
  const dirs = [];
  for (let k = 0; k < order; k++) { const c = Math.cos((TAU * k) / order), sn = Math.sin((TAU * k) / order); dirs.push([c * u0[0] - sn * u0[1], sn * u0[0] + c * u0[1]]); }
  const side = chartOf((reach * s) / 2), strip = chartOf((1 - reach / 2) * s);
  // how far to either side of the seal the place is kept: LINK_SIDE of the seal (measured at the seal's middle)
  const beside = point(s / 2, LINK_SIDE * s)[1];
  return {
    dirs, side, strip, beside,
    is: (q) => q.f === mateName && Math.abs(q.d - s) < 1e-7 * (1 + s) && dirs.some((u) => Math.abs(u[0] - q.ux) + Math.abs(u[1] - q.uy) < 1e-6),
    guardOf(poly) {
      const pts = [];
      for (const u of dirs) {
        let part = clip(poly, -u[0], -u[1], -strip, 0);
        part = clip(clip(part, -u[1], u[0], beside, 0), u[1], -u[0], beside, 0);
        for (const v of part) pts.push(v);
      }
      return (ux, uy) => { let g = -Infinity; for (const e of pts) g = Math.max(g, e[0] * ux + e[1] * uy); return g * (1 + 1e-9); };
    },
  };
}

const FREE_TWISTS = 24;                 // the Twists tried, round a whole turn
const freeMemo = new Map();
/**
 * INTERLINKED: for each of the cut's two pillows (slots 0, 1 and 2, 3): can its two collars stay linked ALL THE WAY
 * ROUND the cut's Twist? Where the two lie over one another (between their two mate sides) a collar is cut back only
 * by copies of its own name (cellAndCollar). Those inside its own pillow do not move with the Twist; the nearest
 * others are its cone point turned about a cone point of the other pillow, across the loop, and they slide by as the
 * Twist goes round. So the Twists round a whole turn are tried (the Length kept): a pillow is free if at every one
 * of them both collars keep the two points LINK_SIDE_LEAST of the seal to either side of the seal's middle. It
 * depends on the orbifold and on the cut's Length alone: a Twist can therefore never undo a link, and never make one.
 */
function freeToLink(state, reach) {
  const flat = state.orders.every((n) => n === 2), key = `${state.orders.join('')}|${state.L}|${reach}`;
  if (freeMemo.has(key)) return freeMemo.get(key);
  const o = state.orders, chartOf = flat ? (x) => x : Math.tanh, point = flat ? (a, b) => [a, b] : (a, b) => [Math.tanh(a), Math.tanh(b) / Math.cosh(a)];
  // a point as the chart round Z has it: { ux, uy, d }; Z turned about W by the angle th
  const seen = (Z, p) => { if (flat) { const x = p[0] - Z[0], y = p[1] - Z[1], d = Math.hypot(x, y); return { ux: x / d, uy: y / d, d }; } const q = app(slideTo0(Z), p), rho = Math.hypot(q[0], q[1]); return { ux: q[0] / rho, uy: q[1] / rho, d: Math.asinh(rho) }; };
  const turned = (W, th, Z) => {
    const c = Math.cos(th), s = Math.sin(th);
    if (flat) { const x = Z[0] - W[0], y = Z[1] - W[1]; return [W[0] + c * x - s * y, W[1] + s * x + c * y, 1]; }
    const q = app(slideTo0(W), Z);
    return onH(app(slideFrom0(W), [c * q[0] - s * q[1], s * q[0] + c * q[1], q[2]]));
  };
  const free = [true, true];
  for (let t = 0; t < FREE_TWISTS && (free[0] || free[1]); t++) {
    const { tri, ...rest } = state, K = layout({ ...rest, tw: -0.5 + (t + 0.5) / FREE_TWISTS }), near = [], far = [];
    for (let j = -5; j <= 6; j++) { const e = ((j % 2) + 2) % 2; near.push({ p: K.X(j), n: o[e] }); far.push({ p: K.Y(j), n: o[2 + e] }); }
    const pillows = [[K.X(0), K.X(1), o[0], o[1], far], [K.Y(0), K.Y(1), o[2], o[3], near]];
    pillows.forEach(([A, B, na, nb, others], which) => {
      if (!free[which]) return;
      for (const [Z, M, n, nm] of [[A, B, na, nb], [B, A, nb, na]]) {
        const m = seen(Z, M), side = chartOf((reach * m.d) / 2);
        // the two points beside the seal's middle, in Z's chart
        const tests = [1, -1].map((sg) => { const [cx, cy] = point(m.d / 2, sg * LINK_SIDE_LEAST * m.d); return [cx * m.ux - cy * m.uy, cx * m.uy + cy * m.ux]; });
        const inside = (q, rhs) => tests.every((e) => e[0] * q.ux + e[1] * q.uy <= rhs);
        // the sides toward the other mates
        for (let k = 1; k < n && free[which]; k++) { const c = Math.cos((TAU * k) / n), s = Math.sin((TAU * k) / n); if (!inside({ ux: c * m.ux - s * m.uy, uy: s * m.ux + c * m.uy }, side)) free[which] = false; }
        // the copies of Z's name: inside the pillow (Z turned about each mate), and across the loop (about the others)
        const about = [];
        for (let k = 0; k < n; k++) about.push({ p: turned(Z, (TAU * k) / n, M), n: nm });
        for (const W of [...about, ...others]) for (let i = 1; i < W.n && free[which]; i++) {
          const q = seen(Z, turned(W.p, (TAU * i) / W.n, Z));
          if (!inside(q, chartOf((Math.min(OWN, 1) * q.d) / 2) * 0.985)) free[which] = false;
        }
      }
    });
  }
  if (freeMemo.size > 24) freeMemo.clear();
  freeMemo.set(key, free);
  return free;
}

/** Where two closed chains of points cross: [{ i, t, j, p }] (on the first: after point i by the share t; p the place). */
function crossings(A, B) {
  const out = [], n = A.length, m = B.length;
  for (let i = 0; i < n; i++) {
    const a = A[i], b = A[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1];
    for (let j = 0; j < m; j++) {
      const c = B[j], d = B[(j + 1) % m], fx = d[0] - c[0], fy = d[1] - c[1], den = ex * fy - ey * fx;
      if (Math.abs(den) < 1e-18) continue;
      const t = ((c[0] - a[0]) * fy - (c[1] - a[1]) * fx) / den, u = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / den;
      if (t >= 0 && t < 1 && u >= 0 && u < 1) out.push({ i, t, j, p: [a[0] + t * ex, a[1] + t * ey], sin: Math.abs(den) / (Math.hypot(ex, ey) * Math.hypot(fx, fy)) });
    }
  }
  return out;
}

/** The point of a closed chain nearest a chart point (as the chart measures: near its middle that is the nearest). */
function nearestOn(p, ring) {
  let best = Infinity, bx = p[0], by = p[1];
  for (let j = 0, m = ring.length; j < m; j++) {
    const a = ring[j], b = ring[j + 1 === m ? 0 : j + 1], ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey;
    let t = l2 > 0 ? ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const x = a[0] + t * ex, y = a[1] + t * ey, d2 = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
    if (d2 < best) { best = d2; bx = x; by = y; }
  }
  return [bx, by];
}

/**
 * INTERLINKED: the pieces of a collar that lie OVER its mates' collars. Y the collar (its smooth chain, in its own
 * chart, counter-clockwise), X one mate's collar in the same chart, u0 the direction to that mate, order the cone
 * point's own, lengthOf(p, q) the distance between two chart points, Xc the mate's cone point (a chart point). The
 * two collars cross twice, on the two sides of the seal; the collar is over at the crossing on its LEFT as it looks
 * to its mate (so both collars are over on their own left: each goes under, then over, every mate it meets on its way
 * round). A piece is the stretch of Y round that crossing which is drawn again, on top of the mate's collar.
 *
 * WHERE A PIECE ENDS (his report, Sun 29 Nov 2026, of 2223 at Length 1.925, Twist 0.29: "You can see blue and mauve
 * links intersecting each other"). A piece is cut square, and its cut shows unless the collar itself is what one sees
 * at that place: there the piece only paints its own collar again. What is drawn between a collar and its pieces are
 * the collars of the mate's NAME, all of them: the mate, the other mates round the cone point, and whatever other
 * copies of that name stand near (`others`, in the same chart). Till that day a piece was as long as the ribbon is
 * wide over the crossing's sine, 0.16 to 0.46, wherever that led: at an order 3 its far end lay ON the next mate's
 * collar, where the collar passes under, and the cut showed in the middle of that ribbon. Now the collar is walked
 * from the crossing, both ways (into the lens the two collars make: no farther than the lens's middle), and a piece
 * comes in two cuts:
 *   full          until the mate's ribbon lies clear of the collar (`covered`: PIECE_WIDTH away) and a little on,
 *                 whatever else is near: for a drawing that paints the piece ONLY ON THE MATE'S RIBBON (`band`: the
 *                 stretch of the mate's collar round the crossing; chainmail-layer.js clips to it). Exact however
 *                 crowded the place is.
 *   edge, body    the same, but ended before any ribbon of the mate's name comes onto the collar again (`blocked`):
 *                 for a drawing that can only lay the piece down as it is (the lines of the solid). Where no clear
 *                 place is left between the mate's ribbon and the next (clean: false; 3 pillows in 100) it ends
 *                 between the two, and covers less than the crossing.
 *
 * Returns { tips: [left, right] chart points, pieces: [{ edge, body, full, band, centre }] one a mate, clean, … }
 * (chains of chart points; `body` is `edge` and a little more at both ends), or null where the two do not cross twice.
 */
function overPieces(Y, X, u0, order, lengthOf, others = [], Xc = null) {
  const hits = crossings(Y, X);
  if (hits.length < 2) return null;
  const side = (h) => u0[0] * h.p[1] - u0[1] * h.p[0];
  let left = hits[0], right = hits[0];
  for (const h of hits) { if (side(h) > side(left)) left = h; if (side(h) < side(right)) right = h; }
  if (!(side(left) > 0 && side(right) < 0)) return null;
  const n = Y.length, at = (i) => Y[((i % n) + n) % n], m = X.length, xat = (j) => X[((j % m) + m) % m];
  // how far it is along Y, forward, from one crossing to the other
  const gap = (from, to) => {
    if (from.i === to.i && to.t > from.t) return lengthOf(from.p, to.p);
    let L = lengthOf(from.p, at(from.i + 1));
    for (let i = (from.i + 1) % n; i !== to.i; i = (i + 1) % n) L += lengthOf(at(i), at(i + 1));
    return L + lengthOf(at(to.i), to.p);
  };
  const fwdRoom = gap(left, right), backRoom = gap(right, left);
  /**
   * A closed chain walked from the left crossing, forward (1) or backward (-1): `first` the index of its first point
   * that way. Returns at(s): the point s along it (s rising from call to call), and chain(len): its points as far as len.
   */
  const walk = (ring, first, dir) => {
    const size = ring.length, pick = (i) => ring[((i % size) + size) % size];
    let i = first, p = left.p, done = 0;
    return {
      at(s) {
        for (let g = 0; g < 4 * size; g++) {
          const q = pick(i), step = lengthOf(p, q);
          if (done + step >= s) { const t = step > 0 ? (s - done) / step : 0; return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]; }
          done += step; p = q; i += dir;
        }
        return p;
      },
      chain(len) {
        const pts = [];
        let j = first, a = left.p, gone = 0;
        for (let g = 0; g < size; g++) {
          const q = pick(j), step = lengthOf(a, q);
          if (gone + step >= len) { const t = step > 0 ? (len - gone) / step : 0; pts.push([a[0] + t * (q[0] - a[0]), a[1] + t * (q[1] - a[1])]); break; }
          pts.push(q); gone += step; a = q; j += dir;
        }
        return pts;
      },
    };
  };
  const off = (p, ring) => lengthOf(p, nearestOn(p, ring));
  // only the collars that come anywhere near this crossing can matter
  const nearby = others.filter((O) => off(left.p, O) < PIECE_FAR + PIECE_WIDTH);
  /**
   * How far the piece goes one way: { full, body, edge, clean, covered, blocked }. limit: the farthest it may go;
   * inLens: that way lies the lens (the mate's ring is all round: nothing else of its name can come in).
   */
  const reachOut = (dir, limit, inLens) => {
    const w = walk(Y, dir > 0 ? left.i + 1 : left.i, dir);
    let covered = -1, blocked = -1;
    for (let s = PIECE_STEP; s <= limit + 1e-9; s += PIECE_STEP) {
      const p = w.at(s), dX = off(p, X);
      if (covered < 0) { if (dX >= PIECE_WIDTH) covered = s; } else if (blocked < 0 && dX < PIECE_WIDTH) blocked = s;          // the mate again
      if (blocked < 0 && !inLens) for (const O of nearby) if (off(p, O) < PIECE_WIDTH) { blocked = s; break; }
      if (covered >= 0 && (blocked >= 0 || s > covered + PIECE_PAD + PIECE_MORE + PIECE_STEP)) break;          // (nothing farther matters)
    }
    const full = covered < 0 ? limit : Math.min(limit, covered + PIECE_PAD + PIECE_MORE);
    const far = blocked < 0 ? limit : Math.max(0, blocked - PIECE_PAD);
    let body, clean = false;
    if (covered < 0) body = blocked < 0 ? limit : far;          // a thin lens (to its middle), or another ribbon comes first (to before it)
    else if (far >= covered + PIECE_PAD) { body = Math.min(covered + PIECE_PAD + PIECE_MORE, far); clean = true; }
    else body = Math.max(far, Math.min(covered, 0.5 * (covered + Math.max(0, blocked))));          // between the two
    const edge = clean ? Math.max(body - PIECE_MORE, Math.min(body, covered + PIECE_PAD)) : Math.max(0.5 * body, body - PIECE_MORE);
    return { full, body, edge, clean, covered, blocked };
  };
  const fwd = reachOut(1, Math.min(0.45 * fwdRoom, PIECE_FAR), false), back = reachOut(-1, 0.5 * backRoom, true);
  const piece = (which) => [...walk(Y, left.i, -1).chain(back[which]).reverse(), left.p, ...walk(Y, left.i + 1, 1).chain(fwd[which])];
  // the mate's collar round the crossing: as far either way as the piece is long, and two ribbons' widths more
  const span = Math.max(fwd.full, back.full) + 2 * PIECE_WIDTH;
  const band = [...walk(X, left.j, -1).chain(span).reverse(), left.p, ...walk(X, left.j + 1, 1).chain(span)];
  const one = { edge: piece('edge'), body: piece('body'), full: piece('full'), band }, out = [];
  for (let k = 0; k < order; k++) {
    const c = Math.cos((TAU * k) / order), s = Math.sin((TAU * k) / order), turn = (pts) => pts.map((q) => [c * q[0] - s * q[1], s * q[0] + c * q[1]]);
    out.push({ edge: turn(one.edge), body: turn(one.body), full: turn(one.full), band: turn(one.band), centre: Xc ? turn([Xc])[0] : null });
  }
  return { tips: [left.p, right.p], pieces: out, clean: [fwd.clean, back.clean], walked: [fwd, back], rooms: [fwdRoom, backRoom], sin: left.sin };
}

/**
 * A convex polygon round the origin as N points evenly spaced along it, from the point where the ray in the direction
 * phi0 leaves it, rounded off by a few passes of averaging; then made the same under the turn by TAU / order exactly
 * (the polygon is, up to rounding; N is a multiple of the order).
 */
function ringOf(poly, order, phi0) {
  const n = poly.length, m = Math.max(4, Math.round(RING_POINTS / order)), N = order * m;
  if (n < 3) return { pts: [], m, fine: [] };
  // the start: where the ray leaves the polygon
  const dx = Math.cos(phi0), dy = Math.sin(phi0);
  let at = 0, start = poly[0], best = Infinity;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-14) continue;
    const t = (a[0] * ey - a[1] * ex) / den, u = (a[0] * dy - a[1] * dx) / den;
    if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) { best = t; at = i; start = [t * dx, t * dy]; }
  }
  const path = [start];
  for (let k = 1; k <= n; k++) path.push(poly[(at + k) % n]);
  path.push(start);
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const total = cum[cum.length - 1];
  if (!(total > 1e-12)) return { pts: [], m, fine: [] };
  let pts = [], seg = 1;
  for (let k = 0; k < N; k++) {
    const want = (k / N) * total;
    while (seg < path.length - 1 && cum[seg] < want) seg++;
    const span = Math.max(1e-15, cum[seg] - cum[seg - 1]), t = Math.min(1, Math.max(0, (want - cum[seg - 1]) / span)), a = path[seg - 1], b = path[seg];
    pts.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
  }
  for (let p = 0; p < SMOOTH_PASSES; p++) pts = pts.map((c, i) => { const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N]; return [0.25 * a[0] + 0.5 * c[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * c[1] + 0.25 * b[1]]; });
  for (let j = 1; j < order; j++) {
    const c = Math.cos((TAU * j) / order), s = Math.sin((TAU * j) / order);
    for (let k = 0; k < m; k++) pts[j * m + k] = [c * pts[k][0] - s * pts[k][1], s * pts[k][0] + c * pts[k][1]];
  }
  return { pts, m, fine: finer(pts, FINE) };
}
/** A closed ring with k points for each one: the smooth curve through its points (Catmull and Rom's), point i at k i. */
function finer(pts, k) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n];
    for (let s = 0; s < k; s++) {
      const t = s / k, t2 = t * t, t3 = t2 * t;
      const wa = -0.5 * t3 + t2 - 0.5 * t, wb = 1.5 * t3 - 2.5 * t2 + 1, wc = -1.5 * t3 + 2 * t2 + 0.5 * t, wd = 0.5 * t3 - 0.5 * t2;
      out.push([wa * a[0] + wb * b[0] + wc * c[0] + wd * d[0], wa * a[1] + wb * b[1] + wc * c[1] + wd * d[1]]);
    }
  }
  return out;
}

// ---- the hyperbolic plane -------------------------------------------------------------------------------------------

function chainmailH(state, overlap, link) {
  const c = fourConeCentered(state.orders, state.L, state.tw, { commas: NO_COMMAS }), home = c.home.map(onH);
  const disc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
  const walk = (focus, radius, max, ms) => tilesPSU(c.D, c.A, { focus: disc(focus), radius, max, ms });
  const cones = new Array(4), charts = new Array(4);
  // the Klein disc round a cone point: a point `a` along the first axis and then `b` square to it; a distance in it
  const point = (a, b) => [Math.tanh(a), Math.tanh(b) / Math.cosh(a)];
  const up = ([u, v]) => { const s = 1 / Math.sqrt(Math.max(1e-12, 1 - u * u - v * v)); return [u * s, v * s, s]; };
  const lengthOf = (p, q) => { const a = up(p), b = up(q); return 2 * Math.asinh(Math.sqrt(Math.max(0, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2) / 4)); };
  const free = link ? freeToLink(state, link) : [false, false];
  for (let slot = 0; slot < 4; slot++) {
    const f = state.perm[slot], order = state.orders[slot], centre = home[slot], F = slideTo0(centre), Fi = slideFrom0(centre);
    // interlinked: the mate is the cone point of the same pillow of the cut (slots 0, 1 and 2, 3), a seal away
    const m0 = app(F, home[slot ^ 1]), rho0 = Math.hypot(m0[0], m0[1]), u0 = [m0[0] / rho0, m0[1] / rho0], seal = Math.asinh(rho0);
    let got = null, exact = false;
    for (const r of WALKS) {
      const nbrs = [];
      for (const t of walk(centre, r, 6000, 200)) {
        const FM = mul3(F, t.M);
        for (let s = 0; s < 4; s++) {
          const q = app(FM, home[s]), rho = Math.hypot(q[0], q[1]);
          if (rho < 1e-6) continue;                                        // the cone point itself
          nbrs.push({ f: state.perm[s], ux: q[0] / rho, uy: q[1] / rho, d: Math.asinh(rho) });
        }
      }
      nbrs.sort(byDistance);
      const mate = free[slot >> 1] ? matesOf(state.perm[slot ^ 1], u0, seal, order, Math.tanh, point, link) : null;
      got = cellAndCollar(f, nbrs, Math.tanh, SEED_H, overlap, mate);
      got.first = mate ? Math.atan2(u0[1], u0[0]) : nbrs.length ? Math.atan2(nbrs[0].uy, nbrs[0].ux) : 0;
      // a cone point cuts only if its (shortened) half distance is under the reach: all those lie within `far`
      const far = (2 * Math.atanh(Math.min(0.999999, got.need))) / got.least;
      exact = got.need < SEED_H - 1e-9 && far + 0.3 <= r;
      if (exact) break;
    }
    const toFrame = ([u, v]) => { const s = 1 / Math.sqrt(Math.max(1e-12, 1 - u * u - v * v)); return onH(app(Fi, [u * s, v * s, s])); };
    const ring = ringOf(got.ring, order, got.first);
    cones[f] = {
      f, slot, order, centre, m: ring.m, exact,
      ring: ring.pts.map(toFrame), fine: ring.fine.map(toFrame), cell: got.cell.length >= 3 ? pieces(got.cell, CELL_PIECES).map(toFrame) : [],
      reach: Math.atanh(Math.min(0.999999, reachOf(ring.pts))),
    };
    charts[slot] = { fine: ring.fine, u0, order, toFrame, toChart: (p) => { const q = app(F, p); return [q[0] / q[2], q[1] / q[2]]; } };
  }
  /**
   * INTERLINKED: the collars of every copy of cone point x near the cone point of slot sy, in that cone point's
   * chart; its mate along the seal left out (the other mates, round it, are among them).
   */
  const around = (sy, x) => {
    const sx = state.perm.indexOf(x), ch = charts[sy], F = slideTo0(home[sy]), out = [], seen = [], mate = app(F, home[sy ^ 1]);
    const far = cones[state.perm[sy]].reach + cones[x].reach + PIECE_WIDTH + 0.1;
    for (const t of walk(home[sy], Math.max(WALKS[0], far + 1), 6000, 200)) {
      const q = app(mul3(F, t.M), home[sx]);
      if (Math.asinh(Math.hypot(q[0], q[1])) > far || Math.abs(q[0] - mate[0]) + Math.abs(q[1] - mate[1]) < 1e-6) continue;
      if (seen.some((w) => Math.abs(w[0] - q[0]) + Math.abs(w[1] - q[1]) < 1e-6)) continue;          // (met through another tile)
      seen.push(q);
      out.push(cones[x].fine.map((p) => ch.toChart(app(t.M, p))));
    }
    return out;
  };
  const linked = link ? linkUp(state, cones, charts, lengthOf, free, around) : null;

  // the copies near a place: the tiles round it, each cone point of each tile once
  // (asked again from a place nearby, the list made last will do: it is made with room to spare, little the first time,
  // when a slider is moving and the next state is another, more once the view itself slides)
  let last = null, asked = 0;
  function copies(focus, radius) {
    const fo = onH(focus);
    if (last && Math.acosh(Math.max(1, last.focus[2] * fo[2] - last.focus[0] * fo[0] - last.focus[1] * fo[1])) + radius <= last.radius + 1e-9) return last.list;
    const R = radius + (asked++ ? 0.7 : 0.15), F = slideTo0(fo), list = [], seen = new Map(), K = 2048, zMax = Math.cosh(R);
    for (const t of walk(fo, R, 9000, 400)) {
      const FM = mul3(F, t.M);
      for (let s = 0; s < 4; s++) {
        const q = app(FM, home[s]), z = Math.sqrt(1 + q[0] * q[0] + q[1] * q[1]);
        if (z > zMax) continue;                                            // (a tile reaches farther than its nearest point)
        const k = 1 / (1 + z), x = q[0] * k, y = q[1] * k;
        const gx = Math.round(x * K), gy = Math.round(y * K), tol = 0.2 / K;
        let dup = false;
        for (let a = -1; a <= 1 && !dup; a++) for (let b = -1; b <= 1 && !dup; b++) {
          const cell = seen.get(s * 1e8 + (gx + a + 5000) * 10000 + (gy + b + 5000));
          if (cell) for (const w of cell) if (Math.abs(w[0] - x) < tol && Math.abs(w[1] - y) < tol) { dup = true; break; }
        }
        if (dup) continue;
        const key = s * 1e8 + (gx + 5000) * 10000 + (gy + 5000), cell = seen.get(key);
        if (cell) cell.push([x, y]); else seen.set(key, [[x, y]]);
        list.push({ f: state.perm[s], M: t.M });
      }
    }
    last = { focus: fo, radius: R, list };
    return list;
  }
  // every motion of the pattern near a place, one a tile: for what is drawn tile by tile (the "fix" box's curves).
  // A tile is in the list when one of its own marks (its middle, its corners) is within the radius. (Room to spare
  // as in copies(): little the first time.)
  let lastTiles = null, askedTiles = 0;
  function tiles(focus, radius) {
    const fo = onH(focus);
    if (lastTiles && Math.acosh(Math.max(1, lastTiles.focus[2] * fo[2] - lastTiles.focus[0] * fo[0] - lastTiles.focus[1] * fo[1])) + radius <= lastTiles.radius + 1e-9) return lastTiles.list;
    const R = radius + (askedTiles++ ? 0.6 : 0.1), list = walk(fo, R, 9000, 400).map((t) => t.M);
    lastTiles = { focus: fo, radius: R, list };
    return list;
  }
  // ---- a chain of points of the pair frame, tile by tile (the "fix" box's curves) ----------------------------------
  // A curve that is no ring round one cone point may run a long way from where it began (a held ring that two cone
  // points have walked into is an endless line). Drawn whole under every motion of the pattern, it needs the motions
  // of every tile it passes through anywhere, far beyond what is in sight: thousands, each frame. So it is CUT where
  // it leaves a tile, and each piece is brought home, into the tile the walk starts from. Laid under each motion of
  // tiles(), the pieces are the curve under every motion of the pattern, each stretch of it once, and the tiles in
  // sight are enough.
  //   a piece has one point more at either end where the curve goes on: the two that meet there share that step, so
  //   no gap shows between them. first, last: the piece has the chain's own first point, its last.
  //   reach: how far a point of a piece lies from the nearest of its tile's own marks.
  const tileMarks = [c.D.at, ...c.D.verts].map(disc);
  const up2 = (w) => { const r2 = w[0] * w[0] + w[1] * w[1], k = 1 / Math.max(1e-12, 1 - r2); return [2 * w[0] * k, 2 * w[1] * k, (1 + r2) * k]; };
  function cutByTile(path) {
    const list = [];
    let gi = psuI(), run = null, before = null, reach = 0;          // gi: brings the tile the chain is in home
    let count = 0;
    const add = (q) => {
      if (count++ % 3 === 0) {                                        // (every third point: they are close together)
        let near = Infinity;
        for (const m of tileMarks) { const d = discDist(q, m); if (d < near) near = d; }
        if (near > reach) reach = near;
      }
      return up2(q);
    };
    for (const p of path) {
      const w = disc(p);
      let q = psuApplyDisc(gi, w);
      const at = locateTilePSU(c.D, c.A, q, 80);
      // (a step that came back to the tile it left is no step: the motion is the identity, to a sign)
      if (at.steps > 0 && (Math.abs(Math.abs(at.g[0]) - 1) > 1e-12 || Math.hypot(at.g[1], at.g[2], at.g[3]) > 1e-12)) {
        if (run) run.push(add(q));                                  // (the point over the border, as this tile has it)
        gi = psuMul(psuInv(at.g), gi);
        q = psuApplyDisc(gi, w);
        run = before ? [add(psuApplyDisc(gi, before)), add(q)] : [add(q)];
        list.push({ pts: run, first: !before, last: false });
      } else if (run) run.push(add(q));
      else { run = [add(q)]; list.push({ pts: run, first: true, last: false }); }
      before = w;
    }
    if (list.length) list[list.length - 1].last = true;
    return { list, reach: reach + 0.08 };          // (and a little for the points not looked at)
  }
  return { kind: 'H', cones, copies, tiles, pieces: cutByTile, link: linked };
}

/**
 * INTERLINKED: the two collars of each pillow of the cut are linked. For each pillow (the state's slots 0, 1 and
 * 2, 3): its two names { x, y } (x the lower), and on y's collar the pieces that lie over x's (cones[y].over, one a
 * mate; x is over at the other crossing of each pair, drawn whole on top). The pillow of P comes last: it lies over
 * the other one everywhere. free: the pillow's collars can stay linked all the way round the Twist (freeToLink: if
 * not, they are the plain collars, one lying on the other); ok: they are linked here (they cross twice).
 */
function linkUp(state, cones, charts, lengthOf, free, around = null) {
  const pairs = [];
  for (const [s0, s1] of [[0, 1], [2, 3]]) {
    const f0 = state.perm[s0], f1 = state.perm[s1], x = Math.min(f0, f1), y = Math.max(f0, f1), sy = f0 === y ? s0 : s1, ch = charts[sy];
    let got = null;
    if (free[s0 >> 1]) {
      const X = cones[x].fine.map(ch.toChart);
      try { got = ch.fine.length >= 3 && X.length >= 3 ? overPieces(ch.fine, X, ch.u0, ch.order, lengthOf, around ? around(sy, x) : [], ch.toChart(cones[x].centre)) : null; } catch (err) { got = null; }
    }
    cones[y].over = got ? got.pieces.map((p) => ({ edge: p.edge.map(ch.toFrame), body: p.body.map(ch.toFrame), full: p.full.map(ch.toFrame), band: p.band.map(ch.toFrame), centre: p.centre ? ch.toFrame(p.centre) : null })) : [];
    cones[x].over = [];
    cones[y].tips = got ? got.tips.map(ch.toFrame) : null;
    cones[x].mate = y; cones[y].mate = x;
    pairs.push({ x, y, ok: !!got, free: !!free[s0 >> 1], clean: got ? got.clean.slice() : null, walked: got ? got.walked : null, rooms: got ? got.rooms : null, sin: got ? got.sin : null });
  }
  pairs.sort((a, b) => (a.x === 0 ? 1 : 0) - (b.x === 0 ? 1 : 0));          // the pillow of P last: on top
  return { pairs };
}

// ---- 2222: the plane ---------------------------------------------------------------------------------------------------

function chainmailE(state, overlap, link) {
  const K = layout(state), home = [K.X(0), K.X(1), K.Y(0), K.Y(1)], charts = new Array(4);
  // the cone points are the lattice A + i a + j b; (i, j) even-even is A's name, odd-even B's, even-odd C's, odd-odd D's
  const A = home[0], a = [home[1][0] - A[0], home[1][1] - A[1]], b = [home[2][0] - A[0], home[2][1] - A[1]];
  const area = Math.abs(a[0] * b[1] - a[1] * b[0]), la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
  const slotOf = (i, j) => (j & 1 ? 2 : 0) + (i & 1 ? 1 : 0), at = [[0, 0], [1, 0], [0, 1], [1, 1]];
  const rows = Math.min(area / la, area / lb);                  // lattice lines are at least this far apart
  const cones = new Array(4), free = link ? freeToLink(state, link) : [false, false];
  for (let slot = 0; slot < 4; slot++) {
    const f = state.perm[slot], centre = home[slot], [i0, j0] = at[slot];
    const mx = home[slot ^ 1][0] - centre[0], my = home[slot ^ 1][1] - centre[1], seal = Math.hypot(mx, my), u0 = [mx / seal, my / seal];
    let got = null, exact = false;
    for (let span = 4; span <= 64; span *= 2) {
      const nbrs = [];
      for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) {
        if (!i && !j) continue;
        const x = i * a[0] + j * b[0], y = i * a[1] + j * b[1], d = Math.hypot(x, y);
        nbrs.push({ f: state.perm[slotOf(i0 + i, j0 + j)], ux: x / d, uy: y / d, d });
      }
      nbrs.sort(byDistance);
      const mate = free[slot >> 1] ? matesOf(state.perm[slot ^ 1], u0, seal, 2, (x) => x, (p, q) => [p, q], link) : null;
      got = cellAndCollar(f, nbrs, (x) => x, 40 * Math.max(la, lb), overlap, mate);
      got.first = mate ? Math.atan2(u0[1], u0[0]) : Math.atan2(nbrs[0].uy, nbrs[0].ux);
      exact = (2 * got.need) / got.least <= (span + 1) * rows;      // (every lattice point left out lies farther than that)
      if (exact) break;
    }
    const toFrame = ([u, v]) => [centre[0] + u, centre[1] + v, 1];
    const ring = ringOf(got.ring, 2, got.first);
    cones[f] = { f, slot, order: 2, centre: centre.slice(), m: ring.m, exact, ring: ring.pts.map(toFrame), fine: ring.fine.map(toFrame), cell: got.cell.map(toFrame), reach: reachOf(ring.pts) };
    charts[slot] = { fine: ring.fine, u0, order: 2, toFrame, toChart: (p) => [p[0] - centre[0], p[1] - centre[1]] };
  }
  /** INTERLINKED: the collars of every copy of cone point x near the cone point of slot sy, in its chart; the mate left out. */
  const around = (sy, x) => {
    const sx = state.perm.indexOf(x), c = home[sy], out = [], far = cones[state.perm[sy]].reach + cones[x].reach + PIECE_WIDTH + 0.1;
    const span = Math.ceil((far + Math.hypot(home[sx][0] - c[0], home[sx][1] - c[1])) / (2 * rows)) + 1;
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) {
      if (!i && !j) continue;                                            // the mate itself
      const tx = 2 * (i * a[0] + j * b[0]), ty = 2 * (i * a[1] + j * b[1]);
      if (Math.hypot(home[sx][0] + tx - c[0], home[sx][1] + ty - c[1]) > far) continue;
      out.push(cones[x].fine.map((p) => [p[0] + tx - c[0], p[1] + ty - c[1]]));
    }
    return out;
  };
  const linked = link ? linkUp(state, cones, charts, (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), free, around) : null;
  function copies(focus, radius) {
    const list = [], det = a[0] * b[1] - a[1] * b[0];
    const u0 = ((focus[0] - A[0]) * b[1] - (focus[1] - A[1]) * b[0]) / det, v0 = (a[0] * (focus[1] - A[1]) - a[1] * (focus[0] - A[0])) / det;
    const du = (radius * lb) / area + 1, dv = (radius * la) / area + 1;
    for (let i = Math.ceil(u0 - du); i <= Math.floor(u0 + du); i++) for (let j = Math.ceil(v0 - dv); j <= Math.floor(v0 + dv); j++) {
      const x = A[0] + i * a[0] + j * b[0], y = A[1] + i * a[1] + j * b[1];
      if (Math.hypot(x - focus[0], y - focus[1]) > radius) continue;
      const s = slotOf(i, j);
      list.push({ f: state.perm[s], M: [1, 0, x - home[s][0], 0, 1, y - home[s][1], 0, 0, 1] });
    }
    return list;
  }
  // every motion of the plane's pattern near a place: the slides by two steps of the lattice, each with and without
  // the half turn about the first cone point
  function tiles(focus, radius) {
    const list = [], det = a[0] * b[1] - a[1] * b[0];
    const u0 = ((focus[0] - A[0]) * b[1] - (focus[1] - A[1]) * b[0]) / det, v0 = (a[0] * (focus[1] - A[1]) - a[1] * (focus[0] - A[0])) / det;
    const du = (radius * lb) / area + 3, dv = (radius * la) / area + 3;
    for (let i = Math.ceil((u0 - du) / 2); i <= Math.floor((u0 + du) / 2); i++) for (let j = Math.ceil((v0 - dv) / 2); j <= Math.floor((v0 + dv) / 2); j++) {
      const tx = 2 * (i * a[0] + j * b[0]), ty = 2 * (i * a[1] + j * b[1]);
      list.push([1, 0, tx, 0, 1, ty, 0, 0, 1], [-1, 0, 2 * A[0] + tx, 0, -1, 2 * A[1] + ty, 0, 0, 1]);
    }
    return list;
  }
  return { kind: 'E', cones, copies, tiles, link: linked };
}

/**
 * The chainmail of a state: see the head of the file. Asked again for the SAME state object (the Pattern pane and the
 * solid both ask, every frame of a slider), the one made is handed back.
 */
const made = new WeakMap(), madeLinked = new WeakMap();
export function chainmailOf(state, { overlap = OVERLAP, link = false } = {}) {
  if (!state || !state.orders || state.orders.length !== 4) throw new Error('chainmail: a state of four cone points is wanted');
  const reach = link === true ? LINK : Number(link) > 1 ? Number(link) : 0;          // (a number: another reach toward the mate, for tests)
  const keep = overlap === OVERLAP && (reach === 0 || reach === LINK), store = reach ? madeLinked : made, hit = keep ? store.get(state) : null;
  if (hit) return hit;
  const C = state.orders.every((n) => n === 2) ? chainmailE(state, overlap, reach) : chainmailH(state, overlap, reach);
  if (keep) store.set(state, C);
  return C;
}
