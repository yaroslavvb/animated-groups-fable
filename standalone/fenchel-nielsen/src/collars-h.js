// collars-h.js — hyperbolic Voronoi rims (rims, around) and hit-testing (pick), extracted from pattern.js.
//
// Re-exported verbatim from pattern.js so all existing importers remain unbroken.

import { I3, mul, apply, inv, mdot, dist, frameToward, footOn, tx, rot, ty, horo, horoMark, horoDist, ORIGIN } from './hyp.js';
import { TileSet, inCollar } from './tree.js';
import { Heap, gapTo, _segStart as segStart } from './carve.js';
import { pickEuclid } from './euclidean.js';
import { pickSphere } from './sphere.js';

/** Bound ring vertex count safely for large p (e.g. p = 30, 99) while preserving exact p-fold symmetry. */
export const ringCount = (p, target) => (p <= 24 ? p * Math.max(1, Math.round(target / p)) : p * Math.max(1, Math.floor(120 / p)));

export const OVERLAP = 1.08, OWN = 0.84;

let _softA = new Float64Array(256), _softB = new Float64Array(256);
/** Closed-ring Gaussian blur using reused ping-pong Float64Array buffers. */
export function softenArr(rs, v, fast = false) {
  const n = rs.length;
  if (!(v > 0) || n <= 1) return Array.from(rs);
  const maxBlocks = fast ? 4 : 40;
  const P = 12 * Math.max(1, Math.min(maxBlocks, Math.ceil(v / 6)));
  const w = Math.min(0.25, v / (2 * P)), c = 1 - 2 * w;
  if (_softA.length < n) {
    let cap = _softA.length;
    while (cap < n) cap <<= 1;
    _softA = new Float64Array(cap);
    _softB = new Float64Array(cap);
  }
  let a = _softA, b = _softB;
  for (let i = 0; i < n; i++) a[i] = rs[i];
  for (let p = 0; p < P; p++) {
    b[0] = w * a[n - 1] + c * a[0] + w * a[1];
    for (let i = 1; i < n - 1; i++) b[i] = w * a[i - 1] + c * a[i] + w * a[i + 1];
    b[n - 1] = w * a[n - 2] + c * a[n - 1] + w * a[0];
    const tmp = a; a = b; b = tmp;
  }
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = a[i];
  return out;
}

/** The cone point's own frame on its pair of pants: at the corner, heading along the hexagon's side that leaves it. */
export function cornerFrame(geo, f) {
  const h = geo.home[f], H = geo.hex[h.y], P = H.end[h.i].P;
  if (H.end[h.i].kind === 'cusp') return H.end[h.i].K;                    // (a cusp: its frame on its horocycle)
  let k = H.verts.indexOf(P), q = P;
  for (let s = 1; s <= H.verts.length && dist(q, P) < 1e-9; s++) q = H.verts[(k + s) % H.verts.length];
  return frameToward(P, q);
}

/** A corner's base frame on pants y end i (reuses geo._sceneMeta when present, else computes identically). */
function cornerEndFrame(geo, st, y, i) {
  const cached = geo._sceneMeta && geo._sceneMeta[y] && geo._sceneMeta[y].ends[i];
  if (cached) return geo.hex[y].end[i].kind === 'cusp' ? cached.cuspCornerF : cached.cornerT;
  const H = geo.hex[y], top = !!st.pants[y][1].twin;
  if (H.end[i].kind === 'cusp') return top ? mul(H.end[i].K, horo(0.25)) : H.end[i].K;
  const P = H.end[i].P;
  if (top) return frameToward(P, ORIGIN);
  const idx = H.verts.indexOf(P);
  let q = P;
  for (let s = 1; s <= H.verts.length && dist(q, P) < 1e-9; s++) q = H.verts[(idx + s) % H.verts.length];
  return dist(q, P) > 1e-9 ? frameToward(P, q) : I3.slice();
}

/** A rim stands this far from its feature at most: where nothing else comes as near for longer, it runs at this distance. */
export const RMAX = 4;
/** How many points a cone point's ring has (about: a multiple of its order), and how round its corners are (radians). */
export const RING = 72, ROUND = 0.192;
/**
 * How many points one turn of a band has, whatever its length, and how round its corners are (a distance). The
 * number is fixed: while it followed the length (16 a unit), every sixteenth of a unit on a waist's own Length slider
 * the points were dealt out anew, and the corners of its rim shifted by up to 0.04 at a stroke.
 */
export const BAND = 64, SOFT = 0.0765;
/**
 * A cusp's rim is measured from its horocycle of length 1/2, this much deeper than the one of length 1 (to the cusp
 * itself everything is infinitely far, so some horocycle must stand for it). The one of length 1 is the largest
 * that lies inside every pair of pants, but on 23∞ the cone point of order 2 lies ON it, and a rim measured from
 * there is pinched to nothing at that point; from the one half as long everything keeps ln 2 away or more, and 23∞
 * is a mail of even links.
 */
export const CUSP_DEEP = Math.LN2;
/**
 * An open funnel's rim is measured from the curve that runs this far beyond its cuff, inside the funnel (a
 * hypercycle: the curve at one distance from the cuff's line), as a cusp's is from a horocycle inside it. Measured
 * from the cuff itself, a cone point ON the cuff would have no cell at all, and with two cone points of order 2 and a
 * funnel (22f) both are: the cuff is the segment between them, there and back. From ln 2 deeper every feature keeps
 * ln 2 away or more, and 22f is a chain of two links by turns with the funnel's ribbon along either side.
 */
export const FUNNEL_DEEP = Math.LN2;
/**
 * A crown whose neck runs through cone points is measured from within its collar too (his question of Wed 2 Dec 2026,
 * with a picture of 22*22 in the chainmail: "why does the Voronoi diagram have everything the same color, is it a
 * bug?"). With two cone points of order 2 and a crown and nothing else (22*3, 22*22, 22*∞), the pair of pants outside
 * the neck is flat: the neck is the segment between the two cone points, there and back, and both lie ON it. Measured
 * from its neck, the crown then left the cone points no cell at all, and the crown's band, held back by nothing but
 * its own mirror image, filled the collar: one colour everywhere. So there the crown is measured from the curve that
 * runs this share of the way from the neck to the mirror, where the mirror comes nearest (a hypercycle, as an open
 * funnel's rim is measured from one beyond its cuff), and FUNNEL_DEEP at most: the cone points keep that far from
 * it, and 22*N is a chain of links along the neck with the crown's ribbon along either side, as 22f is.
 */
export const NECK_SHARE = 0.84;
/**
 * How far within its collar the crown with the neck `id` is measured from: 0 for every crown but one whose neck has
 * a flat pair of pants outside it. The curve must lie inside the collar, short of the mirror all along: the collar
 * is convex (the neck, and the mirror's stretches meeting at corners of less than a half turn), so nothing of the
 * mirror is nearer to the neck than the nearest of its stretches' whole lines. In the collar's top pair of pants
 * [neck, the neck's mirror image, the rest] the mirror is the line midway between the two, and whatever other
 * stretches there are lie beyond the third end (an arc square to the mirror, which a straight way from the neck to
 * them must cross): so min(to that middle line, to the arc's line) is never more than the way to the mirror, and
 * with the arcs as the page makes them it is the way itself. Both are smooth in the neck's Length.
 */
export function neckDepth(model, id) {
  const { st, geo } = model, cut = st.cuts[id];
  if (!cut || cut.crown === undefined) return 0;
  const sides = geo.sides[id] || [], out = sides.find((x) => x && !inCollar(st.pants[x.y])), top = sides.find((x) => x && inCollar(st.pants[x.y]));
  if (!out || !top || !geo.hex[out.y].flat) return 0;
  const H = geo.hex[top.y], n = H.end[top.i].n, E = H.end[2];
  let w = Math.acosh(Math.max(1, Math.abs(n[0])));                        // (to the line x = 0, the top pants' own mirror)
  if (E.kind === 'cuff') w = Math.min(w, Math.acosh(Math.max(1, Math.abs(mdot(n, E.n)))));
  return Math.min(FUNNEL_DEEP, NECK_SHARE * w);
}

/**
 * The features round one of them, as that one sees them: in its own coordinates (it is the origin, or lies along the
 * x axis with its own side above), found by walking the tiles outward from it, nearest first. So whatever lies
 * within a given distance of the feature has been met, wherever the picture stands and however long the cuts are.
 * (Until Mon 30 Nov 2026 the neighbours were taken from one list made round the middle of the picture. A feature
 * whose nearest copy stood 3.6 from the middle then found none on its far side, and its rim ran 4.5 off it, across
 * the whole disc, coming and going with every small move: his reports of that day, "the orange things just pop out
 * of nowhere" and "golden ribbons in the center appear and disappear randomly".)
 *   key: the feature's name; start: it as a point or a stretch of line; from: the tile it is an end of;
 *   oneSide: the walk stays on the feature's own side of its line (nothing across it is nearer than the line);
 *   ownCut: the cut a line feature is (its own line is met again along it, and is no neighbour);
 *   deeps: deepCuts(model).
 * A cusp sets out from one turn of the horocycle its rim is measured from (CUSP_DEEP), which lies within
 * start.slack of the origin (the middle of that turn): start is then that point, with cusp: true, and every
 * distance is taken that much shorter.
 * Returns { pts: [{ p, own }], lines: [{ n, own }], horos: [{ X, own }], next(), upTo(rho, wanted) }: n points to the
 * feature's side of the line (a line with deep, ch, sh: it stands for the curve `deep` beyond it, on the side n
 * points away from, and ch, sh are that depth's cosh and sinh); X: a cusp, or a crown's corner at infinity, as the horocycle a cusp's rim is measured
 * from; own: another copy of the feature itself. upTo walks on until every tile within rho of the start has been
 * looked at; wanted(tile, corners) may say that a tile cannot matter (it is then dropped, with all that lies behind
 * it). next(): how far off the nearest tile not yet looked at is.
 */
const DEEP = Math.exp(CUSP_DEEP);
const CH5 = Math.cosh(0.5), SH5 = Math.sinh(0.5);
/** The cuts whose line is measured from a curve beyond it: { cut: how far beyond } (open funnels, and the necks of neckDepth). */
export function deepCuts(model) {
  const out = {};
  for (const id of Object.keys(model.st.cuts)) { const d = model.st.cuts[id].open ? FUNNEL_DEEP : neckDepth(model, id); if (d > 0) out[id] = d; }
  return out;
}
export function around(model, key, start, from, oneSide, ownCut = null, deeps = {}) {
  // (how near to the feature's own line another copy of that line can pass at most: two copies of a closed geodesic of
  // length L keep 2 asinh(1 / sinh(L / 2)) apart, the collar; a quarter of the sinh of half of that is the mark)
  const ownTol = ownCut === null ? 0 : 0.25 * (1 / Math.sinh(Math.max(0.05, model.st.cuts[ownCut].len) / 2));
  const { st, geo } = model, heap = new Heap(), seenT = new TileSet(), seenP = new TileSet(), seenL = new TileSet(), seenH = new TileSet(), pts = [], lines = [], horos = [];
  // (the start lies within `ext` of the origin: so a tile is no nearer to it than its centre is to the origin, less its
  // own radius and ext)
  const slack = start.slack || 0, ext = start.kind === 'pt' ? slack : start.len;
  // A tile is carried by the frame at its centre (geometry: Mc, hc), and told by where that centre lies; a place far
  // out is matched as loosely as rounding has left it. Of a neighbour the centre is looked at first, and its motion
  // worked out only if it is new.
  const add = (y, par, Mc, c) => {
    if ((oneSide && c[1] < -1e-9) || !seenT.add(y, par, c, TileSet.slack(c[2]))) return;
    const t = { y, par, Mc: Mc() };
    // The distance to a tile far off comes out of numbers that have lost their digits, and then it can come out as 0:
    // such a tile was looked at next, its neighbours after it, and the walk ran off towards the rim without end (seen
    // on his second state with a Length moved to 1). So no tile is taken for nearer than its centre allows; one
    // whose distance is no number is left out.
    t.lb = Math.max(gapTo(start, geo.hc[y], t.Mc) - slack, Math.acosh(Math.max(1, c[2])) - geo.hc[y].radius - ext);
    if (t.lb > -1e9) { if (t.lb < 0) t.lb = 0; heap.push(t); }
  };
  { const M0 = mul(from.M, geo.C[from.y]); add(from.y, from.par, () => M0, [M0[2], M0[5], M0[8]]); }
  let looked = 0;
  const upTo = (rho, wanted = null) => {
    // (no cell of a surface this page takes needs anywhere near 40000 tiles: more would be a walk gone wrong, and is not made)
    while (heap.size && heap.a[0].lb <= rho && looked++ < 40000) {
      const t = heap.pop(), H = geo.hc[t.y], pp = st.pants[t.y], M = t.Mc;
      if (wanted && !wanted(t, H.verts.map((v) => apply(M, v)))) continue;
      for (let i = 0; i < 3; i++) {
        const e = pp[i];
        const twinCone = !!(e.twin && e.f !== undefined);
        const twinBorder = !!(e.twin && st.mirrorDouble === 'two-border' && e.c !== undefined && (st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined));
        if (e.twin && !twinCone && !twinBorder) continue;
        if (e.k !== undefined) {
          // A corner at infinity holds a rim back as a cusp does, by the same horocycle. On mirror-double surfaces
          // (reflective polygons, cone+crown, two-border crowns, half-funnels), finite corners are features too.
          if (H.end[i].kind === 'cusp') {
            const X1 = apply(M, H.end[i].X), X = [DEEP * X1[0], DEEP * X1[1], DEEP * X1[2]], mine = 'k' + e.k === key;
            if (mine && start.cusp && Math.abs(X[0]) + Math.abs(X[1] + 1) + Math.abs(X[2] - 1) < 1e-6) continue;
            const q = horoMark(X);
            if (seenH.add(-(e.k + 1), 0, q, TileSet.slack(q[2]))) horos.push({ X, own: mine });
          } else if (st.mirrorDouble) {
            const p = apply(M, H.end[i].P), mine = 'k' + e.k === key;
            if ((!mine || p[2] > 1 + 1e-9) && seenP.add(-(e.k + 1), 0, p, TileSet.slack(p[2]))) pts.push({ p, own: mine });
          }
          continue;
        }
        if (e.f !== undefined && H.end[i].kind === 'cusp') {
          // (a cusp: the horocycle its rim is measured from, e^CUSP_DEEP times the null vector of the one of length 1.
          // Not the feature's own, which runs through the origin with its ideal point straight below)
          const X1 = apply(M, H.end[i].X), X = [DEEP * X1[0], DEEP * X1[1], DEEP * X1[2]], mine = 'f' + e.f === key;
          if (mine && start.cusp && Math.abs(X[0]) + Math.abs(X[1] + 1) + Math.abs(X[2] - 1) < 1e-6) continue;
          const q = horoMark(X);
          if (seenH.add(e.f, 0, q, TileSet.slack(q[2]))) horos.push({ X, own: mine });
          continue;
        }
        if (e.f !== undefined) {
          const p = apply(M, H.end[i].P);
          // (not the feature itself, which stands at the origin. Another feature's frame may stand AT a cone point: a
          // cuff's, with two cone points of order 2 on it (22f). That point is a neighbour like any other: left out,
          // the funnel's cell ran on over the cone point's own, on the stretch of the cuff the frame stood on and on
          // no other. A line that is measured from itself is held back by no point on it, wherever the frame stands.)
          const mine = 'f' + e.f === key;
          if ((!mine || p[2] > 1 + 1e-9) && seenP.add(e.f, 0, p, TileSet.slack(p[2]))) pts.push({ p, own: mine });
          continue;
        }
        const cut = st.cuts[e.c], waist = cut.o !== undefined;
        if (st.mirrorDouble === 'two-border' && cut.crown !== undefined) continue;
        if (!waist && cut.mir === undefined && cut.crown === undefined && cut.cross === undefined) continue;
        let n = apply(M, H.end[i].n);
        const dp = deeps[e.c];
        if (dp !== undefined) {
          // An open funnel. It lies beyond its cuff, on the side away from this tile, whichever side the feature is
          // on: n is not turned. (Its own line met again along it: the one whose tiles lie above it, as the
          // feature's own do. On 22f the same line is the cuff of the funnel's other copy too, with its tiles
          // below, which are the same segments: that one is a neighbour.) Told apart by a point half a unit beyond
          // the cuff, not by the foot of the origin on it: the two copies on one line have that foot in common.
          // A crown measured from within its collar (neckDepth) is the same, its collar in the funnel's place: the
          // curve lies beyond the neck from the flat pair of pants outside it. Met from a tile of the collar, that
          // is on the tile's own side: n is turned.
          if (!cut.open && inCollar(pp)) n = [-n[0], -n[1], -n[2]];
          if (ownCut !== null && String(e.c) === ownCut && Math.abs(n[2]) < ownTol && n[1] > 0) continue;
          const ft = footOn(ORIGIN, n), q = [ft[0] * CH5 - n[0] * SH5, ft[1] * CH5 - n[1] * SH5, ft[2] * CH5 - n[2] * SH5];
          if (!seenL.add(Number(e.c), 1, q, TileSet.slack(q[2]))) continue;
          lines.push({ n, own: 'c' + e.c === key, deep: dp, ch: Math.cosh(dp), sh: Math.sinh(dp) });
          continue;
        }
        // The feature's own line, met again along it: it passes through the origin. Told by the cut it belongs to
        // and by passing nearer to the origin than another copy of that line ever can (the collar: two copies of a
        // closed curve 7 long keep 0.12 apart), not by passing through it to seven digits: a tile 10 away along the
        // line has it right to five or six only. (Held to seven, the own line was taken for a neighbour there, and
        // the rim fell onto its own line.)
        if (ownCut !== null && String(e.c) === ownCut && Math.abs(n[2]) < ownTol) continue;
        const foot = footOn(ORIGIN, n);
        if (!seenL.add(Number(e.c), 0, foot, TileSet.slack(foot[2]))) continue;
        // n points to this tile's side of the line. Which end of a handle the line is depends on the side it is seen from.
        const here = n[2] < 0, face = waist ? 'c' + e.c + ((here ? e.s : 1 - e.s) ? '+' : '-') : 'c' + e.c;
        lines.push({ n: here ? n : [-n[0], -n[1], -n[2]], own: face === key });
      }
      for (const r of geo.nb[t.y][t.par]) { const R = r.Mc; add(r.y, r.par, () => mul(M, R), [M[0] * R[2] + M[1] * R[5] + M[2] * R[8], M[3] * R[2] + M[4] * R[5] + M[5] * R[8], M[6] * R[2] + M[7] * R[5] + M[8] * R[8]]); }
    }
  };
  return { pts, lines, horos, upTo, next: () => (heap.size && looked < 40000 ? heap.a[0].lb : Infinity) };
}

/**
 * The chainmail: a rim for EVERY feature (his note from the page's board, Mon 30 Nov 2026, on oo2: "I only have a
 * single color of the chainmail, and I have the commas also. For the chainmail, I don't need the commas"). A
 * feature's cell is what lies nearer to it than to any other feature:
 *   a cone point is a point; an end of a handle is its waist, on that end's side of it; a mirror is its line; a
 *   crown is its neck, seen from outside; a cusp is its horocycle of length 1, seen from outside (to the cusp itself
 *   everything is infinitely far: its horocycle of length 1 is the largest that lies inside every pair of pants).
 * Between a point and a line the border of a cell is no straight line in any chart, so the cells are not clipped (as
 * collarsH does among cone points) but measured along rays from the feature. Along the ray that leaves the point a
 * in the direction v, another point p becomes as near as the feature at the distance r with
 *   tanh r = (cosh d(a, p) - 1) / <v, p>,     and a line n (n towards the feature) at    tanh r = <a, n> / (1 - <v, n>):
 * no search along the ray, and each a smooth function of the shape. The rim is the nearest of these, pushed out by
 * `overlap` where the neighbour is another feature (so that neighbouring rims link like mail) and held back (OWN)
 * where it is another copy of the same. The two are taken apart, rim = min(OWN r_own, overlap r_other): a rim that
 * took its factor from whichever was nearest would jump where the two change places.
 * So every rim moves continuously with every Length and Twist (his words, the same day: "when moving handles, I need
 * to make sure there are no abrupt changes").
 *
 * What is looked at: a neighbour can hold the ray's rim back to R only if it lies within R of the ray's point at R,
 * that is in a disc that touches the feature at the ray's foot. Those discs, over all rays, make a region that is
 * star-shaped from the feature, so a walk outward that drops every tile outside it loses nothing; and it is no
 * larger than the cell itself asks for, where a walk to a fixed distance takes e^distance tiles.
 *   starts: { key: where the rim's points are counted from } (the page gives where that feature's comma stands, which
 *           no slider jerks and no Cut moves: so the same points are drawn however the surface is cut): for a cone
 *           point an angle from its corner's frame, for a line a distance along it.
 * Returns { key: { pts, open, reach } }: for a cone point a closed ring in the standard position of its pair of
 * pants (the frame T of its scene entry); for the others the turn of the rim that belongs to one point of the line,
 * half a turn to either side of it, in the frame F of a row (or an edge) of the scene, open: it ends where the next
 * row's begins. reach: how far the rim stands off its feature at most.
 */
export function rims(model, starts = {}, overlap = OVERLAP, opts = {}) {
  if (model.kind !== 'H') return {};
  const { st, geo } = model, out = {}, hold = Math.min(opts.own === undefined ? OWN : opts.own, overlap), TMAX = Math.tanh(RMAX), STEP = 0.4;
  // (for the tests. raw: the rim as measured, its corners not rounded; everything: no tile is dropped from the walk)
  const raw = !!opts.raw, everything = !!opts.everything, fast = !!opts.fast, deeps = deepCuts(model);
  const ringTarget = fast ? Math.max(24, RING >> 1) : RING;
  const bandN = fast ? Math.max(24, BAND >> 1) : BAND;
  const ringFor = (p) => (fast && p > 24 ? p * Math.max(1, Math.floor(60 / p)) : ringCount(p, ringTarget));
  const make = opts.make || null;
  if (st.elementary) {
    // Elementary 2-funnel cylinder / 1-funnel tubes: periodic ribbon along the closed waist geodesic
    const len = st.cuts[1].len, N = bandN, h = len / N, deep = FUNNEL_DEEP;
    const baseR = deep + Math.min(0.65, Math.max(0.28, 0.28 * len));
    const buildElem = (key) => {
      const u0 = starts[key] || 0, first = u0 + h * Math.ceil((-len / 2 - u0) / h - 1e-9);
      const rs = new Array(N);
      for (let k = 0; k < N; k++) {
        const u = first + h * k;
        rs[k] = baseR + 0.08 * Math.min(0.6, len * 0.25) * Math.cos((2 * Math.PI * u) / len);
      }
      const at = (u, r) => { const q = r - deep; return [Math.sinh(u) * Math.cosh(q), Math.sinh(q), Math.cosh(u) * Math.cosh(q)]; };
      const i0 = Math.ceil((-len / 2 - u0) / h - 1e-9);
      if (make) {
        return make({ kind: 'band', key, n: N, open: true, rs, round: (a) => a, gap: (r) => h * Math.cosh(r - deep), reach: (r) => Math.abs(r - deep), i0, floor: 0, deep, pt: (k, r) => at(first + h * k, r) });
      }
      const pts = [];
      for (let k = 0; k <= N; k++) pts.push(at(first + h * k, rs[k % N]));
      const room = { own: baseR - deep, oth: baseR - deep, hold, overlap };
      return { open: true, room, reach: Math.max(...rs.map((r) => Math.abs(r - deep))), h, i0, pts, prev: at(first - h, rs[N - 1]), next: at(first + h * (N + 1), rs[1 % N]), off: rs, deep };
    };
    out['c1'] = buildElem('c1');
    if (st.elementary === 'ff') { out['c1-'] = buildElem('c1-'); out['c1+'] = buildElem('c1+'); }
    return out;
  }
  /**
   * How far the rim stands off along each of n rays. A, V: the rays' feet and directions; G: the feature's
   * neighbours; bins(k) -> which stretch of the rays the ray k belongs to (of nb); wanted(T) -> the test a tile must
   * pass, given T[b]: tanh of how far the rays of stretch b can still be held back from.
   */
  const feel = (G, n, A, V, nb, binOf, wantedFor, extra = 0) => {
    const tOwn = new Float64Array(n).fill(TMAX), tOth = new Float64Array(n).fill(TMAX), rs = new Float64Array(n), T = new Float64Array(nb);
    let nP = 0, nL = 0, nH = 0, top = RMAX;
    const absorb = () => {
      const P = G.pts, L = G.lines, Hc = G.horos;
      if (nP < P.length || nL < L.length || nH < Hc.length) for (let k = 0; k < n; k++) {
        const a = A[k], v = V[k];
        let own = tOwn[k], oth = tOth[k];
        // A feature may lie ON another's line: with two cone points of order 2 and a crown (22*3, 22*∞) the crown's
        // neck is the segment between the two, there and back, and runs through both. Then nothing is nearer to the
        // cone point than to that line: its rim is the point itself, on every ray. And the point holds the line's
        // rim back nowhere but straight above itself, which is no stretch of it: it is left out. (Both came out as
        // 0 / 0 before: the ray across the line, and the one foot under the point, were whatever rounding made of
        // them, and a blob at the cone point and a notch in the crown's rim came and went as the Length moved.)
        for (let i = nP; i < P.length; i++) {
          const p = P[i].p, B = v[0] * p[0] + v[1] * p[1] - v[2] * p[2];
          if (!(B > 1e-9)) continue;
          const t = (a[2] * p[2] - a[0] * p[0] - a[1] * p[1] - 1) / B;
          if (P[i].own) { if (t < own) own = t; } else if (t < oth) oth = t;
        }
        for (let i = nL; i < L.length; i++) {
          if (L[i].deep) {
            // (an open funnel, by the hypercycle d = FUNNEL_DEEP beyond its cuff n, or a crown by the one neckDepth
            // within its collar: the ray's point is as far from that as from its own feature at
            // tanh r = (<a, n> + sinh d) / (cosh d - <v, n>).
            // A crown's curve is met from its far side too: a mirror image of the crown, across its mirror, turns
            // its collar this way, and the ray sets out beyond that curve from its line. From there the curve is
            // nearer than the line by d: tanh r = -(<a, n> + sinh d) / (cosh d + <v, n>). Taken for the near side,
            // such an image counted as touching the ray's foot, and a cone point lost its whole rim as soon as its
            // walk reached that far: with a neck 4 long, one of the two on 22*22 and not the other.)
            const m = L[i].n, B = v[0] * m[0] + v[1] * m[1] - v[2] * m[2], s = a[0] * m[0] + a[1] * m[1] - a[2] * m[2] + L[i].sh;
            const D = s < 0 ? L[i].ch + B : L[i].ch - B;
            if (!(D > 0)) continue;
            const t = Math.abs(s) / D;
            if (L[i].own) { if (t < own) own = t; } else if (t < oth) oth = t;
            continue;
          }
          const m = L[i].n, D = 1 - (v[0] * m[0] + v[1] * m[1] - v[2] * m[2]), A = Math.max(0, a[0] * m[0] + a[1] * m[1] - a[2] * m[2]);
          if (!(A < 1e-9) && !(D > 0)) continue;
          const t = A < 1e-9 ? 0 : A / D;
          if (L[i].own) { if (t < own) own = t; } else if (t < oth) oth = t;
        }
        // (a cusp, by its horocycle of length 1: the ray's point is as far from that as from its own feature at
        // tanh r = (-<a, X> - 1) / (1 + <v, X>))
        for (let i = nH; i < Hc.length; i++) {
          const X = Hc[i].X, D = 1 + (v[0] * X[0] + v[1] * X[1] - v[2] * X[2]);
          if (!(D > 0)) continue;
          const t = Math.max(0, a[2] * X[2] - a[0] * X[0] - a[1] * X[1] - 1) / D;
          if (Hc[i].own) { if (t < own) own = t; } else if (t < oth) oth = t;
        }
        tOwn[k] = own; tOth[k] = oth;
      }
      nP = P.length; nL = L.length; nH = Hc.length;
      T.fill(0); top = 0;
      for (let k = 0; k < n; k++) {
        rs[k] = Math.min(hold * (tOwn[k] < TMAX ? Math.atanh(tOwn[k]) : RMAX), overlap * (tOth[k] < TMAX ? Math.atanh(tOth[k]) : RMAX));
        // (nothing farther than this along the ray can hold its rim back any more, whichever kind it is)
        const R = Math.min(RMAX, rs[k] / hold), b = binOf(k);
        if (R > top) top = R;
        const th = Math.tanh(R);
        if (th > T[b]) T[b] = th;
      }
    };
    absorb();
    const wanted = everything ? null : wantedFor(T);
    for (let guard = 0; guard < 400; guard++) {
      const at = G.next();
      // (what is farther than twice the reach cannot hold anything back; `extra`: the rays set out that far behind
      // the line the walk counts its distances from)
      if (!(at <= 2 * top + extra)) break;
      G.upTo(Math.min(2 * top + extra, at + STEP), wanted);
      absorb();
    }
    // (room: how near the nearest wall of the cell comes, to another feature and to another copy of this one.
    // What a ribbon's width is taken from: ribOf, below)
    const res = Array.from(rs);
    let own = TMAX, oth = TMAX;
    for (let k = 0; k < n; k++) { if (tOwn[k] < own) own = tOwn[k]; if (tOth[k] < oth) oth = tOth[k]; }
    res.room = { own: own < TMAX ? Math.atanh(own) : RMAX, oth: oth < TMAX ? Math.atanh(oth) : RMAX, hold, overlap };
    return res;
  };
  /**
   * Round the corners of a closed run of numbers: a blur of the variance v (in steps squared), as passes of
   * [w, 1 - 2 w, w]. v need be no whole number of passes, so the rounding changes smoothly with the spacing of the points.
   */
  const soften = (rs, v) => {
    if (raw || !(v > 0)) return rs;
    return softenArr(rs, v, fast);
  };
  // ---- cone points: a ring, its rays counted from the direction the cone point's comma is turned to
  for (let f = 0; f < st.orders.length; f++) {
    if (st.orders[f] === Infinity) continue;                              // (a cusp: below)
    const h = geo.home[f], key = 'f' + f, Phi = mul(cornerFrame(geo, f), rot(starts[key] || 0));
    const G = around(model, key, { kind: 'pt', p: ORIGIN }, { y: h.y, par: 0, M: inv(Phi) }, false, null, deeps);
    const p = st.orders[f], n = ringFor(p), dirs = [], feet = [], NB = 24, w = (2 * Math.PI) / NB;
    for (let k = 0; k < n; k++) { const a = (2 * Math.PI * k) / n; dirs.push([Math.cos(a), Math.sin(a), 0]); feet.push(ORIGIN); }
    // A tile seen from the cone point between two directions, the nearest of it lb away: a point of it at the
    // distance D in the direction phi holds the ray phi_k back to r with tanh r = tanh(D / 2) / cos(phi - phi_k).
    const wantedFor = (T) => (t, corners) => {
      const th = Math.tanh(t.lb / 2);
      let lo = Infinity, hi = -Infinity, base = null;
      for (const v of corners) { const a = Math.atan2(v[1], v[0]); if (base === null) base = a; let d = a - base; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); if (d < lo) lo = d; if (d > hi) hi = d; }
      const mid = base + (lo + hi) / 2, half = (hi - lo) / 2;
      for (let b = 0; b < NB; b++) {
        if (T[b] < th) continue;
        let d = mid - (b + 0.5) * w; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
        const gap = Math.max(0, Math.abs(d) - half - w / 2);
        if (gap < Math.PI / 2 && T[b] * Math.cos(gap) >= th) return true;
      }
      return false;
    };
    const felt = feel(G, n, feet, dirs, NB, (k) => Math.min(NB - 1, Math.floor((k * NB) / n)), wantedFor), blur = ((ROUND * n) / (2 * Math.PI)) ** 2;
    if (make) {
      out[key] = make({ kind: 'cone', key, order: p, n, open: false, rs: felt, round: (a) => soften(a, blur), gap: (r) => ((2 * Math.PI) / n) * Math.sinh(r), reach: (r) => r,
        pt: (k, r) => { const a = (2 * Math.PI * k) / n; return apply(Phi, [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]); } });
      continue;
    }
    const rs = soften(felt, blur), reach = Math.max(...rs);
    // (h: about how far apart its points stand, for whoever draws it small)
    out[key] = { open: false, reach, room: felt.room, h: ((2 * Math.PI) / n) * Math.sinh(0.7 * reach), pts: rs.map((r, k) => apply(Phi, [Math.sinh(r) * dirs[k][0], Math.sinh(r) * dirs[k][1], Math.cosh(r)])) };
  }
  // ---- the ends of handles, mirrors and necks: beside the line, on the feature's side of it
  // An OPEN FUNNEL's rays (deep = FUNNEL_DEEP) set out from the hypercycle that far beyond its cuff, straight towards
  // the cuff and on (and so do those of a crown that is measured from within its collar, deep = neckDepth): the ray at u along the line leaves [sinh u cosh d, -sinh d, cosh u cosh d] in the direction
  // [-sinh u sinh d, cosh d, -cosh u sinh d], and its point at the distance r stands r - d above the line (below it,
  // in the funnel, while r < d).
  const UP = [0, 1, 0];
  const along = (key, c, sd, deep = 0) => {
    const K = geo.hex[sd.y].end[sd.i].K, len = st.cuts[c].len, N = bandN, h = len / N, chd = Math.cosh(deep), shd = Math.sinh(deep);
    // (the points stand at u0 + k h along the line; a row draws those from half a turn before its own point to half a turn after)
    const u0 = starts[key] || 0, first = u0 + h * Math.ceil((-len / 2 - u0) / h - 1e-9), feet = [], ups = [];
    for (let k = 0; k < N; k++) {
      const u = first + h * k;
      if (deep) { feet.push([Math.sinh(u) * chd, -shd, Math.cosh(u) * chd]); ups.push([-Math.sinh(u) * shd, chd, -Math.cosh(u) * shd]); }
      else { feet.push([Math.sinh(u), 0, Math.cosh(u)]); ups.push(UP); }
    }
    const at = (u, r) => { const q = r - deep; return [Math.sinh(u) * Math.cosh(q), Math.sinh(q), Math.cosh(u) * Math.cosh(q)]; };
    const G = around(model, key, segStart(tx(-len / 2), len + h), { y: sd.y, par: 0, M: inv(K) }, true, String(c), deeps);
    // A point u along the line and y = sinh(its height) off it holds the ray at u_k back to r with
    // tanh r = (cosh(u - u_k) cosh h - 1) / sinh h: so only if cosh(u - u_k) <= (1 + T y) / sqrt(1 + y^2), T = tanh r.
    // (From the hypercycle d below the line: only if cosh(u - u_k) <= (k + T2 y) / sqrt(1 + y^2), with
    // k = cosh r / cosh(r - d) = 1 / (cosh d - T sinh d) and T2 = tanh(r - d); d = 0 gives the line above.)
    const NB = Math.max(1, Math.ceil(len / 0.25)), wb = len / NB;
    const wantedFor = (T) => (t, corners) => {
      let u1 = Infinity, u2 = -Infinity, ymin = Infinity;
      for (let j = 0; j < corners.length; j++) {
        const p = corners[j], q = corners[(j + 1) % corners.length], u = Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, p[0] / p[2])));
        if (u < u1) u1 = u;
        if (u > u2) u2 = u;
        // (the lowest point of the side from p to q: an end of it, or where it turns)
        const C = p[2] * q[2] - p[0] * q[0] - p[1] * q[1], S = Math.sqrt(Math.max(0, C * C - 1));
        let low = Math.min(p[1], q[1]);
        if (S > 1e-12) { const be = (q[1] - p[1] * C) / S; if (be < 0 && -be * C < p[1] * S) low = Math.sqrt(Math.max(0, p[1] * p[1] - be * be)); }
        if (low < ymin) ymin = low;
      }
      ymin = Math.max(0, ymin);
      for (let b = 0; b < NB; b++) {
        const Tb = T[b];
        if (!(Tb > 0)) continue;
        const kk = 1 / (chd - Tb * shd), T2 = (Tb * chd - shd) * kk;
        const most = T2 > 0 && ymin * kk <= T2 ? Math.hypot(kk, T2) : (kk + T2 * ymin) / Math.sqrt(1 + ymin * ymin);
        if (most < 1) continue;
        const gap = Math.max(0, u1 - (first + (b + 1) * wb), first + b * wb - u2);
        if (Math.cosh(gap) <= most) return true;
      }
      return false;
    };
    const felt = feel(G, N, feet, ups, NB, (k) => Math.min(NB - 1, Math.floor((k * NB) / N)), wantedFor, deep);
    if (make) {
      // (an open funnel's distances are counted from the hypercycle its rim is measured from, `deep` beyond its cuff:
      // the floor of its cell is that curve)
      out[key] = make({ kind: 'band', key, n: N, open: true, rs: felt, round: (a) => soften(a, (SOFT / h) ** 2), gap: (r) => h * Math.cosh(r - deep), reach: (r) => Math.abs(r - deep), i0: Math.ceil((-len / 2 - u0) / h - 1e-9), floor: 0, deep,
        pt: (k, r) => at(first + h * k, r) });
      return;
    }
    const rs = soften(felt, (SOFT / h) ** 2), pts = [];
    for (let k = 0; k <= N; k++) pts.push(at(first + h * k, rs[k % N]));
    // (i0: which point of the rim's own row of points the first one is, counted from u0. A picture that draws a
    // small copy with fewer points takes every second, fourth or eighth by THAT count, so that it draws the same
    // points wherever a turn of the rim begins: a Cut moves where the turns begin, and must not move a pixel)
    out[key] = { open: true, room: felt.room, reach: Math.max(...rs.map((r) => Math.abs(r - deep))), h, i0: Math.ceil((-len / 2 - u0) / h - 1e-9), pts, prev: at(first - h, rs[N - 1]), next: at(first + h * (N + 1), rs[1 % N]), ...(deep ? { off: rs, deep } : {}) };
  };
  // ---- cusps: beside the horocycle the rim is measured from (CUSP_DEEP inside the one of length 1), outside it.
  // In the frame Kr on that horocycle straight below the frame K of the cusp's end (the origin on the horocycle, the
  // cusp straight below): the point s along it is horo(s) O, the ray there leaves it straight outward, and one turn
  // about the cusp is half a unit (a whole one along the horocycle of length 1: the rim is counted in those, u = 2 s).
  for (let f = 0; f < st.orders.length; f++) {
    if (st.orders[f] !== Infinity) continue;
    const hm = geo.home[f], key = 'f' + f, N = bandN, turn = Math.exp(-CUSP_DEEP), h = turn / N, Kr = mul(geo.hex[hm.y].end[hm.i].K, ty(-CUSP_DEEP)), down = ty(-CUSP_DEEP);
    const s0 = (starts[key] || 0) * turn, first = s0 + h * Math.ceil((-turn / 2 - s0) / h - 1e-9), feet = [], outs = [];
    for (let k = 0; k < N; k++) { const u = first + h * k, q = (u * u) / 2; feet.push([u, -q, 1 + q]); outs.push([u, 1 - q, q]); }
    // (the turn it sets out from lies within 0.27 of the origin: 2 asinh of an eighth and a bit)
    const G = around(model, key, { kind: 'pt', p: ORIGIN, slack: 0.27, cusp: true }, { y: hm.y, par: 0, M: inv(Kr) }, false, null, deeps);
    // In the half plane where the cusp is at infinity and that horocycle is the line y = 1 (a point p of the walk
    // stands at x = p0 / (p1 + p2), y = 1 / (p1 + p2)): the point (x, y) holds the ray at u back to r only if
    // (x - u)^2 <= (y - E)(1 - y), E = e^(-2 r). A tile's x runs between its corners', its y from its lowest corner
    // to the top of its highest side.
    const NB = 4, wb = turn / NB;
    const wantedFor = (T) => (t, corners) => {
      let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = 0;
      const m = corners.length, xs = new Array(m), ys = new Array(m);
      for (let j = 0; j < m; j++) { const p = corners[j], lam = p[1] + p[2]; xs[j] = p[0] / lam; ys[j] = 1 / lam; if (xs[j] < x1) x1 = xs[j]; if (xs[j] > x2) x2 = xs[j]; if (ys[j] < y1) y1 = ys[j]; }
      for (let j = 0; j < m; j++) {
        const i2 = (j + 1) % m, dx = xs[j] - xs[i2];
        let top = Math.max(ys[j], ys[i2]);
        if (Math.abs(dx) > 1e-12) { const c = (xs[j] * xs[j] + ys[j] * ys[j] - xs[i2] * xs[i2] - ys[i2] * ys[i2]) / (2 * dx); if ((c - xs[j]) * (c - xs[i2]) < 0) top = Math.hypot(xs[j] - c, ys[j]); }
        if (top > y2) y2 = top;
      }
      for (let b = 0; b < NB; b++) {
        const Tb = T[b];
        if (!(Tb > 0)) continue;
        const E = (1 - Tb) / (1 + Tb), lo = Math.max(y1, E), hi = Math.min(y2, 1);
        if (lo > hi) continue;
        const ym = Math.max(lo, Math.min(hi, (1 + E) / 2)), most = (ym - E) * (1 - ym);
        const gap = Math.max(0, x1 - (first + (b + 1) * wb), first + b * wb - x2);
        if (gap * gap <= most) return true;
      }
      return false;
    };
    const felt = feel(G, N, feet, outs, NB, (k) => Math.min(NB - 1, Math.floor((k * NB) / N)), wantedFor);
    if (make) {
      // (a cusp's distances are counted from the horocycle its rim is measured from: far below that is the cusp itself)
      out[key] = make({ kind: 'cusp', key, n: N, open: true, rs: felt, round: (a) => soften(a, (SOFT / (h / turn)) ** 2), gap: (r) => h * Math.exp(r), reach: (r) => Math.max(0, r - CUSP_DEEP), i0: Math.ceil((-turn / 2 - s0) / h - 1e-9), floor: -9,
        pt: (k, r) => { const u = first + h * k, e = Math.exp(r), q = (u * u * e) / 2; return apply(down, [u * e, Math.sinh(r) - q, Math.cosh(r) + q]); } });
      continue;
    }
    const rs = soften(felt, (SOFT / (h / turn)) ** 2), pts = [];
    const atCusp = (k) => { const u = first + h * k, r = rs[((k % N) + N) % N], e = Math.exp(r), q = (u * u * e) / 2; return apply(down, [u * e, Math.sinh(r) - q, Math.cosh(r) + q]); };
    // (the points, in the frame K: what a scene's entry for the cusp is laid by)
    for (let k = 0; k <= N; k++) pts.push(atCusp(k));
    // (reach: how far the rim stands off the horocycle of length 1, which is what a scene lists a cusp by)
    // (i0: which point of the rim's own row of points the first one is, counted from where the cusp's comma stands: see `along`)
    out[key] = { open: true, cusp: true, room: felt.room, reach: Math.max(0, Math.max(...rs) - CUSP_DEEP), off: rs, h: h / turn, i0: Math.ceil((-turn / 2 - s0) / h - 1e-9), pts, prev: atCusp(-1), next: atCusp(N + 1) };
  }
  // ---- corners on mirror-double surfaces (reflective polygons, cone+crown, two-border crowns, half-funnels with corners)
  if (st.mirrorDouble && st.corners && st.corners.length) {
    for (let k = 0; k < st.corners.length; k++) {
      const hm = geo.corner[k];
      if (!hm) continue;
      const key = 'k' + k, p = st.corners[k];
      if (p === Infinity) {
        const baseF = cornerEndFrame(geo, st, hm.y, hm.i);
        const N = bandN, turn = Math.exp(-CUSP_DEEP), h = turn / N, Kr = mul(baseF, ty(-CUSP_DEEP)), down = ty(-CUSP_DEEP);
        const s0 = (starts[key] || 0) * turn, first = s0 + h * Math.ceil((-turn / 2 - s0) / h - 1e-9), feet = [], outs = [];
        for (let j = 0; j < N; j++) { const u = first + h * j, q = (u * u) / 2; feet.push([u, -q, 1 + q]); outs.push([u, 1 - q, q]); }
        const G = around(model, key, { kind: 'pt', p: ORIGIN, slack: 0.27, cusp: true }, { y: hm.y, par: 0, M: inv(Kr) }, false, null, deeps);
        const NB = 4, wb = turn / NB;
        const wantedFor = (T) => (t, corners) => {
          let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = 0;
          const m = corners.length, xs = new Array(m), ys = new Array(m);
          for (let j = 0; j < m; j++) { const pt = corners[j], lam = pt[1] + pt[2]; xs[j] = pt[0] / lam; ys[j] = 1 / lam; if (xs[j] < x1) x1 = xs[j]; if (xs[j] > x2) x2 = xs[j]; if (ys[j] < y1) y1 = ys[j]; }
          for (let j = 0; j < m; j++) {
            const i2 = (j + 1) % m, dx = xs[j] - xs[i2];
            let top = Math.max(ys[j], ys[i2]);
            if (Math.abs(dx) > 1e-12) { const c = (xs[j] * xs[j] + ys[j] * ys[j] - xs[i2] * xs[i2] - ys[i2] * ys[i2]) / (2 * dx); if ((c - xs[j]) * (c - xs[i2]) < 0) top = Math.hypot(xs[j] - c, ys[j]); }
            if (top > y2) y2 = top;
          }
          for (let b = 0; b < NB; b++) {
            const Tb = T[b];
            if (!(Tb > 0)) continue;
            const E = (1 - Tb) / (1 + Tb), lo = Math.max(y1, E), hi = Math.min(y2, 1);
            if (lo > hi) continue;
            const ym = Math.max(lo, Math.min(hi, (1 + E) / 2)), most = (ym - E) * (1 - ym);
            const gap = Math.max(0, x1 - (first + (b + 1) * wb), first + b * wb - x2);
            if (gap * gap <= most) return true;
          }
          return false;
        };
        const felt = feel(G, N, feet, outs, NB, (j) => Math.min(NB - 1, Math.floor((j * NB) / N)), wantedFor);
        if (make) {
          out[key] = make({ kind: 'cusp', key, n: N, open: true, rs: felt, round: (a) => soften(a, (SOFT / (h / turn)) ** 2), gap: (r) => h * Math.exp(r), reach: (r) => Math.max(0, r - CUSP_DEEP), i0: Math.ceil((-turn / 2 - s0) / h - 1e-9), floor: -9,
            pt: (j, r) => { const u = first + h * j, e = Math.exp(r), q = (u * u * e) / 2; return apply(down, [u * e, Math.sinh(r) - q, Math.cosh(r) + q]); } });
          continue;
        }
        const rs = soften(felt, (SOFT / (h / turn)) ** 2), pts = [];
        const atCusp = (j) => { const u = first + h * j, r = rs[((j % N) + N) % N], e = Math.exp(r), q = (u * u * e) / 2; return apply(down, [u * e, Math.sinh(r) - q, Math.cosh(r) + q]); };
        for (let j = 0; j <= N; j++) pts.push(atCusp(j));
        out[key] = { open: true, cusp: true, room: felt.room, reach: Math.max(0, Math.max(...rs) - CUSP_DEEP), off: rs, h: h / turn, i0: Math.ceil((-turn / 2 - s0) / h - 1e-9), pts, prev: atCusp(-1), next: atCusp(N + 1) };
      } else {
        const baseF = cornerEndFrame(geo, st, hm.y, hm.i), sAng = starts[key] || 0, Phi = mul(baseF, rot(sAng));
        const G = around(model, key, { kind: 'pt', p: ORIGIN }, { y: hm.y, par: 0, M: inv(Phi) }, false, null, deeps);
        const n = ringFor(p), dirs = [], feet = [], NB = 24, w = (2 * Math.PI) / NB;
        for (let j = 0; j < n; j++) { const a = (2 * Math.PI * j) / n; dirs.push([Math.cos(a), Math.sin(a), 0]); feet.push(ORIGIN); }
        const wantedFor = (T) => (t, corners) => {
          const th = Math.tanh(t.lb / 2);
          let lo = Infinity, hi = -Infinity, base = null;
          for (const v of corners) { const a = Math.atan2(v[1], v[0]); if (base === null) base = a; let d = a - base; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); if (d < lo) lo = d; if (d > hi) hi = d; }
          const mid = base + (lo + hi) / 2, half = (hi - lo) / 2;
          for (let b = 0; b < NB; b++) {
            if (T[b] < th) continue;
            let d = mid - (b + 0.5) * w; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
            const gap = Math.max(0, Math.abs(d) - half - w / 2);
            if (gap < Math.PI / 2 && T[b] * Math.cos(gap) >= th) return true;
          }
          return false;
        };
        const felt = feel(G, n, feet, dirs, NB, (j) => Math.min(NB - 1, Math.floor((j * NB) / n)), wantedFor), blur = ((ROUND * n) / (2 * Math.PI)) ** 2;
        const Rloc = rot(sAng);
        if (make) {
          out[key] = make({ kind: 'cone', key, order: p, n, open: false, rs: felt, round: (a) => soften(a, blur), gap: (r) => ((2 * Math.PI) / n) * Math.sinh(r), reach: (r) => r,
            pt: (j, r) => { const a = (2 * Math.PI * j) / n; return apply(Rloc, [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]); } });
          continue;
        }
        const rs = soften(felt, blur), reach = Math.max(...rs);
        out[key] = { open: false, reach, room: felt.room, h: ((2 * Math.PI) / n) * Math.sinh(0.7 * reach), pts: rs.map((r, j) => apply(Rloc, [Math.sinh(r) * dirs[j][0], Math.sinh(r) * dirs[j][1], Math.cosh(r)])) };
      }
    }
  }
  const collar = (y) => st.pants[y].some((e) => e.k !== undefined || e.twin);
  for (const id of Object.keys(st.cuts)) {
    const cut = st.cuts[id], sides = geo.sides[id] || [];
    if (cut.o !== undefined) { for (const s of [0, 1]) if (sides[s]) along('c' + id + (s ? '+' : '-'), id, sides[s]); }
    else if (cut.mir !== undefined || cut.cross !== undefined || (cut.crown !== undefined && st.mirrorDouble !== 'two-border')) {
      const sd = st.mirrorDouble === 'half-funnel' || st.mirrorDouble === 'two-border' ? sides[0] : sides.find((x) => x && !collar(x.y));
      if (sd) along('c' + id, id, sd, deeps[id] || 0);
    }
  }
  return out;
}

/** The nearest thing to the point x of the picture: { f } or { c }, within the given reaches (distances); else null. */
export function pick(model, sc, x, reachCone, reachLine) {
  if (model.kind === 'B') return null;
  if (model.kind === 'S') return pickSphere(model.st, sc, x, reachCone);
  if (model.kind === 'E' && model.euclid) return pickEuclid(model.st, sc, x, reachCone, reachLine);
  let best = null;
  if (model.kind === 'H') {
    for (const c of sc.cones) { const d = dist(c.p, x); if (d < reachCone && (!best || d < best.d)) best = { d, hit: { f: c.f } }; }
    // (a cusp: anywhere in its horoball of length 1, or that near to it)
    for (const c of sc.ideal || []) { const d = Math.max(0, horoDist(x, c.X)); if (d < reachCone && (!best || d < best.d)) best = { d, hit: { f: c.f } }; }
    if (!best) for (const l of sc.lines) { const d = Math.abs(Math.asinh(mdot(x, l.n))); if (d < reachLine && (!best || d < best.d)) best = { d, hit: { c: l.c } }; }
    // (an open funnel: anywhere in it, or that near to its cuff)
    if (!best) for (const l of sc.funnels || []) { const d = Math.max(0, Math.asinh(mdot(x, l.n))); if (d < reachLine && (!best || d < best.d)) best = { d, hit: { c: l.c } }; }
  } else {
    for (const c of sc.cones) { const d = Math.hypot(c.p[0] - x[0], c.p[1] - x[1]); if (d < reachCone && (!best || d < best.d)) best = { d, hit: { f: c.f } }; }
    if (!best) for (const l of sc.lines) { const d = Math.abs((x[0] - l.p[0]) * -l.t[1] + (x[1] - l.p[1]) * l.t[0]); if (d < reachLine && (!best || d < best.d)) best = { d, hit: { c: l.c } }; }
  }
  return best ? best.hit : null;
}
