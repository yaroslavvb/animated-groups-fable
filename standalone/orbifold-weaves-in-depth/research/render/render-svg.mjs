// render-svg.mjs — an over-and-under weave of bands in the Poincaré disc, as static SVG (and as fills for a canvas).
//
// A band is the strip within `half` of a line of the hyperbolic plane, drawn as the Fenchel–Nielsen page draws it
// (standalone/fenchel-nielsen/src/disc.js, `weave`): a dark edge 1.34 times as wide under the band's own colour, on
// the page's ground, inside the page's rim. Here two bands that cross can also be told which is on top.
// No import: the module runs in node and in a browser alike.
//
//   const { svg, stats } = renderWeave(scene, crossings, marks, opts)
//   weaveSvg(scene, crossings, marks, opts)      the SVG string alone
//   renderRow(panels, opts)                      several discs side by side in one SVG, each with a line of text
//   layoutWeave(scene, crossings, marks, opts)   the same picture as a list of fills
//   paintWeave(ctx, layout)                      those fills on a 2D canvas (pathOnto: one path of them)
//
//   scene      { lines: [{ n, k, half }], colors, pile }
//                lines   n: the line's unit normal in the hyperboloid model (n0^2 + n1^2 - n2^2 = 1; a point p has
//                        p0^2 + p1^2 - p2^2 = -1 and is drawn at (p0, p1) / (1 + p2)); k: its class; half: half the
//                        band's width, a distance (if left out: scene.half[k])
//                colors  the colour of class k: colors[k] or colors.get(k), '#rrggbb'
//                pile    the base order, bottom first: [[k, ...], ...]. The classes of one group are one fill (their
//                        bands run into one another where they cross, as bands of one colour do on the page); a
//                        later group lies over the earlier ones. Left out: one group a class, by number.
//   crossings  [{ i, j, over }]: the lines i and j (indices into scene.lines) cross, and `over` (i or j) is on top.
//              Two bands with no entry lie as the pile has them.
//   marks      { cones: [p, ...], centres: [p, ...], lines: [n, ...] }: points of the hyperboloid model (or { p })
//              and normals of lines (or { n }). Cone points are dots as on the page, hidden centres small rings,
//              lines thin (the page draws a pattern's mirrors so). All of them lie over the bands.
//   opts       size (the side of the square pane, px: the disc's radius is 0.94 of half of it, as on the page) or
//              width, height, cx, cy, Rpx; dark; arcs ('A': SVG arcs, exact and short; 'C': cubic curves, within
//              `tol` px of the circles); digits (decimals of a coordinate); weaveMin (px: a crossing where either
//              band is narrower than this is left as the pile has it); margin (px: how far a patch runs on beyond
//              the band it covers); inset (px); minRoom (px); bandMin, markScale, id, label.
//
// THE DISC. The curve at the distance d from the line n on n's side is the points p with <n, p> = sinh d. In the
// disc it is an arc of the circle about (n0, n1) / (n2 - s) of radius cosh d / |n2 - s|, s = sinh d, and every such
// circle passes through the line's two ends on the rim. So a band is a lune: from one end of the line to the other
// along the curve at +half and back along the curve at -half. Two arcs, exact, and no part of it outside the disc.
//
// OVER AND UNDER. Every band is drawn whole, group by group in the base order (a group: the dark edges of all its
// bands, then the bands). That is a pile. Then, at each crossing where the pile has the wrong band on top, the piece
// of the upper band U that lies over the lower band L is drawn again: a PATCH. A patch is cut out of U by curves
// equidistant from L's line, so its outline is circular arcs (U's own edge curves, and curves equidistant from L
// or from U), whose corners are known in closed form (corner, below). No clip path is used.
//   - The dark of U is patched exactly as far as L's own edge, and from there on, `inset` px narrower than U, a
//     margin beyond L; the patch of U's colour (four sides) runs a margin farther still. So every end of a patch
//     lies on the same colour in the picture under it (dark on U's own dark edge, colour on U's own colour, and the
//     dark patch's end across U is covered by the colour patch): no seam, at any enlargement, and U's outer edge is
//     painted a second time nowhere but under L.
//   - A PATCH'S SIDES ARE THE BAND'S OWN ARCS. The outline of a band is cut at the corners of its patches, and both
//     the band and the patch are written from cut to cut: the same arcs, with the same numbers. A renderer may draw
//     a curve a quarter of a pixel off (Chrome does), but it draws the same arc the same way twice, so the edge of
//     a patch cannot be told from the edge of its band.
//   - ONE OUTLINE A PATCH, AND NO TWO OUTLINES THAT OVERLAP IN ONE PATH ELEMENT. The dark of a patch is one outline,
//     a cross of twelve sides (the wide piece over L and the narrower piece that runs on at either end), not two
//     pieces laid over one another. Bands of one group that overlap are written into different path elements (all
//     the group's dark edges still come before all its bands), and so are patches of one colour whose boxes overlap.
//     The reason is Chrome: of an SVG path element that holds many outlines it does not always fill the union of
//     two that overlap; on the pixel row where the edge of one passes inside the other, the other's cover can be
//     lost, which showed as a streak one device pixel high at a patch's corner (overlap-probe.mjs shows it).
//   - What is left: at the four corners of a patch, a pixel through which both L's edge and U's edge pass mixes two
//     darks a little wrongly; and on the second margin the colour patch paints the soft inner edge of U (colour
//     against its own dark) twice, up to a quarter of a pixel's cover too heavy there.
//   - A patch may not reach into a band that lies over U (it would hide it). Where such a band C comes near, W stops
//     short of it: the least distance from L's line of any point common to U and C is found exactly (rangeOver).
//   - THREE BANDS OVER ONE POINT. If C lies over part of the crossing itself (less than minRoom px of room), the
//     patch covers C there, and C's own patch over U (made even where the pile had C over U already) is painted
//     after it. If the three are a pile (U over L, C over both) this is right everywhere. If they are a cycle (U over
//     L, L over C, C over U: every triangle of an alternating weave is one, and this is a triangle smaller than its
//     bands) no order of painting shows all three: ONE crossing of the cycle, the one whose bands are narrowest, is
//     left as the pile has it, the rest is planned again, and the crossing is listed in stats.unresolved. So of a
//     cycle's three crossings two are drawn as asked.
//   - Also left as the pile has them, and listed: a crossing sharper than asin 0.08 whose patch would be many widths
//     long ('sharp'); a patch that would run into a band of U's own group ('merged'), or into a band over U that
//     runs beside U without crossing it ('uncrossed').
//   - NEAR THE RIM a crossing where either band is narrower than weaveMin px (2 by default) is left as the pile has
//     it: with the page's widths that is beyond about 0.93 (Rpx 282) to 0.97 (Rpx 564) of the disc's radius.
// Patches of one colour that no order parts and that do not overlap are one path element: a figure is a dozen or
// two elements whatever the number of bands and crossings.

const TAU = 2 * Math.PI;
/** The page's own: the ground, the ink of the dots, the dark a band's edge is mixed with and by how much, the edge's width, the least width of a band (px), the disc's share of its pane, the rim's ink. */
export const GROUND = '#f3faf8', INK = '#22222a', EDGE = '#1d1d24', EDGE_MIX = 0.62, RIM = 1.34, BAND_MIN = 0.6, DISC_SHARE = 0.94, RIM_INK = '#7d8a87';
const DAY = { ground: GROUND, ink: INK, edge: EDGE, rimInk: RIM_INK, lineInk: '#465468', lineAlpha: 0.75 };
const NIGHT = { ground: '#172220', ink: '#e8e8ee', edge: '#0c1211', rimInk: '#5d6b68', lineInk: '#d2dee8', lineAlpha: 0.8 };
/** An arc is written as curves instead (in SVG and on a canvas) when its radius is beyond this (px): renderers work arcs out in single precision. */
const ARC_RADIUS_MAX = 2e4;
/** An arc that leaves its chord by less than this (px) is written as a straight line. */
const FLAT = 2e-4;
/** A crossing at a sharper angle than this (its sine) is not patched: its patch would be many widths long. */
const SIN_MIN = 0.08;

const mdot = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2];
const mcross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], -(u[0] * v[1] - u[1] * v[0])];
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
/** The colour a share t of the way from a to b ('#rrggbb'). */
export const mixHex = (a, b, t) => { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16), ch = (s) => hex2(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t); return '#' + ch(16) + ch(8) + ch(0); };

/** Where two crossing lines meet (a point of the hyperboloid), g = <a, b> (the cosine of their angle, up to sign) and D = 1 - g^2; null if they do not cross. */
function meetOf(a, b) {
  const g = mdot(a, b), D = 1 - g * g;
  if (!(D > 1e-12)) return null;
  const q = mcross(a, b), k = (q[2] < 0 ? -1 : 1) / Math.sqrt(D);
  return { c: [q[0] * k, q[1] * k, q[2] * k], g, D };
}
/**
 * The point at the signed distances asinh(A) from the line a and asinh(B) from the line b, which cross at c:
 * x c + y a + z b with y + g z = A, g y + z = B and -x^2 + y^2 + z^2 + 2 g y z = -1.
 */
function corner(c, a, b, g, D, A, B) {
  const y = (A - g * B) / D, z = (B - g * A) / D, x = Math.sqrt(1 + (A * A + B * B - 2 * g * A * B) / D);
  return [x * c[0] + y * a[0] + z * b[0], x * c[1] + y * a[1] + z * b[1], x * c[2] + y * a[2] + z * b[2]];
}
/**
 * The least and the greatest of <nL, p> over the points p common to two crossing bands: within asinh(a) of the line
 * nU and within asinh(b) of the line nC. That region is four-sided; <nL, .> has no turning point inside it, and on a
 * side (a curve equidistant from one of the two lines) it is k (lam cosh t + beta sinh t) + const, with one turning
 * point at most: so the four corners and those turning points are all there is to look at. Exact. Null if the two
 * lines do not cross.
 */
function rangeOver(nL, nU, a, nC, b) {
  const X = meetOf(nU, nC);
  if (!X) return null;
  const { c, g, D } = X, lam = mdot(nL, c), mu = mdot(nL, nU), nu = mdot(nL, nC);
  let lo = Infinity, hi = -Infinity;
  const take = (v) => { if (v < lo) lo = v; if (v > hi) hi = v; };
  for (const A of [-a, a]) for (const B of [-b, b]) take(lam * Math.sqrt(1 + (A * A + B * B - 2 * g * A * B) / D) + (mu * (A - g * B) + nu * (B - g * A)) / D);
  // (along the curve at s from the line n, between the two curves at -+w from the line m: t runs along n from c)
  const side = (n, s, m, w, off) => {
    const v = mcross(n, c), beta = mdot(nL, v), ch = Math.sqrt(1 + s * s), kap = mdot(m, v) * ch;
    if (!(Math.abs(beta) < Math.abs(lam)) || !(Math.abs(kap) > 1e-12)) return;
    const t = Math.atanh(-beta / lam), t1 = Math.asinh((-w - s * g) / kap), t2 = Math.asinh((w - s * g) / kap);
    if (t > Math.min(t1, t2) && t < Math.max(t1, t2)) take(ch * Math.sign(lam) * Math.sqrt(lam * lam - beta * beta) + s * off);
  };
  for (const s of [-a, a]) side(nU, s, nC, b, mu);
  for (const s of [-b, b]) side(nC, s, nU, a, nu);
  return [lo, hi];
}

/**
 * The picture as a list of fills, in the order they are painted:
 *   { fills: [{ role, fill | stroke, width, opacity, open, paths: [[seg, ...], ...] }], frame: { width, height, cx, cy, Rpx, ground, rimInk, ink }, stats }
 * A path is closed unless its fill says `open`; its segments are ['M', x, y], ['L', x, y] and
 * ['A', r, large, sweep, x, y, cx, cy] (an arc of the circle about (cx, cy) to (x, y), with SVG's two flags), in px.
 * The roles, in order: 'edge' and 'band' for every group of the pile (each path a whole band; such a fill also has
 * lines[j], the index in scene.lines of the line whose band paths[j] is); 'patch-edge' and 'patch-band'; 'lines',
 * 'centres', 'cones'.
 * stats: bands, leftOut (lines whose band is too thin to draw), groups; crossings (those given, between bands that
 * are drawn) = nearRim + agree + patched + unresolved.length; forced (patches that repaint a band a patch covered),
 * levels (how many rounds of patches), passes (how often the patches were planned), unresolved [{ i, j, why }].
 */
export function layoutWeave(scene, crossings = [], marks = {}, opts = {}) {
  const o = { size: 600, dark: false, weaveMin: 2, margin: 1, inset: 1, minRoom: 0.3, bandMin: BAND_MIN, markScale: 1, ...opts };
  const width = o.width || o.size, height = o.height || o.size, cx = o.cx === undefined ? width / 2 : o.cx, cy = o.cy === undefined ? height / 2 : o.cy;
  const Rpx = o.Rpx || Math.max(10, (DISC_SHARE * Math.min(width, height)) / 2);
  const look = o.dark ? NIGHT : DAY;
  const colorOf = (k) => (scene.colors instanceof Map ? scene.colors.get(k) : scene.colors[k]) || '#56646f';
  const SX = (p) => cx + (Rpx * p[0]) / (1 + p[2]), SY = (p) => cy - (Rpx * p[1]) / (1 + p[2]), S = (p) => [SX(p), SY(p)];

  // ---- the bands: every line whose band is bandMin px wide somewhere (disc.js: the same test)
  const layerOf = new Map();
  (scene.pile || []).forEach((g, j) => { for (const k of g) layerOf.set(k, j); });
  const rest = [...new Set(scene.lines.map((l) => l.k))].filter((k) => !layerOf.has(k)).sort((a, b) => a - b);
  rest.forEach((k, j) => layerOf.set(k, (scene.pile || []).length + j));
  const bands = [], at = new Array(scene.lines.length).fill(-1);
  let leftOut = 0;
  scene.lines.forEach((l, i) => {
    const half = l.half !== undefined ? l.half : scene.half ? scene.half[l.k] : 0;
    if (!(half > 0)) return;
    if (2 * half * Rpx < o.bandMin * (1 + Math.sqrt(1 + l.n[2] * l.n[2]))) { leftOut++; return; }
    at[i] = bands.length;
    bands.push({ id: bands.length, line: i, n: l.n, k: l.k, half, rim: RIM * half, sh: Math.sinh(half), sr: Math.sinh(RIM * half), layer: layerOf.get(l.k), color: colorOf(l.k) });
  });
  const N = bands.length;

  // ---- arcs. The curve <n, p> = s as a circle of the picture (null: a straight line), and an arc of it from P to Q by way of M.
  const circleOf = (n, s) => { const q = n[2] - s; return Math.abs(q) < 1e-13 ? null : { x: cx + (Rpx * n[0]) / q, y: cy - (Rpx * n[1]) / q, r: (Rpx * Math.sqrt(1 + s * s)) / Math.abs(q) }; };
  const arc = (P, Q, M, circ) => {
    const ux = Q[0] - P[0], uy = Q[1] - P[1], off = ux * (M[1] - P[1]) - uy * (M[0] - P[0]);
    if (!circ || Math.abs(off) < FLAT * Math.hypot(ux, uy)) return ['L', Q[0], Q[1]];
    const turn = (M[0] - P[0]) * (Q[1] - M[1]) - (M[1] - P[1]) * (Q[0] - M[0]);
    // (the long way round: the circle's middle lies on the arc's side of its chord)
    return ['A', circ.r, (ux * (circ.y - P[1]) - uy * (circ.x - P[0])) * off > 0 ? 1 : 0, turn > 0 ? 1 : 0, Q[0], Q[1], circ.x, circ.y];
  };
  /** A closed path through corners P[j], each side an arc on circ[j] by way of M[j], run the way round that makes its area positive on the screen (so that paths of one fill that overlap add up, and never cancel). */
  const loop = (P, M, circ) => {
    const m = P.length;
    let area = 0;
    for (let j = 0; j < m; j++) { const a = P[j], b = M[j], c = P[(j + 1) % m]; area += a[0] * b[1] - a[1] * b[0] + b[0] * c[1] - b[1] * c[0]; }
    const path = [['M', P[0][0], P[0][1]]];
    if (area >= 0) for (let j = 0; j < m; j++) path.push(arc(P[j], P[(j + 1) % m], M[j], circ[j]));
    else for (let j = m - 1; j >= 0; j--) path.push(arc(P[(j + 1) % m], P[j], M[j], circ[j]));
    return path;
  };
  /** A line as it is run along: f, its point nearest the disc's middle; T, its direction there; its two ends on the rim. */
  const spanOf = (n) => {
    const w = Math.sqrt(1 + n[2] * n[2]), f = [(n[2] * n[0]) / w, (n[2] * n[1]) / w, w], T = mcross(n, f);
    const end = (e) => [cx + (Rpx * (f[0] + e * T[0])) / (f[2] + e * T[2]), cy - (Rpx * (f[1] + e * T[1])) / (f[2] + e * T[2])];
    return { f, T, ends: [end(-1), end(1)] };
  };
  /**
   * An EDGE: the curve at asinh(s) from the line n, with t the distance run along the line from f (so t runs from
   * -Infinity at one end on the rim to Infinity at the other). `cuts` are the places where a patch's side begins or
   * ends on it; every path that runs along the edge is written from cut to cut (run), so that a patch's side is,
   * arc for arc, a piece of the band's own outline.
   */
  const edgeOf = (n, s, span = spanOf(n)) => ({ n, s, ch: Math.sqrt(1 + s * s), circ: circleOf(n, s), f: span.f, T: span.T, ends: span.ends, cuts: [] });
  const edgeAt = (E, t) => {
    if (t === -Infinity) return E.ends[0];
    if (t === Infinity) return E.ends[1];
    const a = E.ch * Math.cosh(t), b = E.ch * Math.sinh(t);
    return S([a * E.f[0] + b * E.T[0] + E.s * E.n[0], a * E.f[1] + b * E.T[1] + E.s * E.n[1], a * E.f[2] + b * E.T[2] + E.s * E.n[2]]);
  };
  /** Where along its edge the point p of the edge is. */
  const along = (E, p) => Math.atanh(mdot(E.T, p) / -mdot(E.f, p));
  /** Add to `out` ({ P, M, circ }: corners, the points the sides pass through, their circles) the sides that run along E from t1 to t2, cut by cut. */
  const run = (E, t1, t2, out) => {
    const up = t2 > t1, stops = [t1];
    for (const t of up ? E.cuts : [...E.cuts].reverse()) if (up ? t > t1 && t < t2 : t < t1 && t > t2) stops.push(t);
    stops.push(t2);
    for (let j = 0; j + 1 < stops.length; j++) {
      const a = stops[j], b = stops[j + 1], fa = Number.isFinite(a), fb = Number.isFinite(b);
      out.P.push(edgeAt(E, a)); out.M.push(edgeAt(E, fa && fb ? (a + b) / 2 : fa ? a + Math.sign(b) : fb ? b + Math.sign(a) : 0)); out.circ.push(E.circ);
    }
  };
  /** The band between two edges of one line: a lune from one end of the line to the other. */
  const lune = (Ep, Em) => { const out = { P: [], M: [], circ: [] }; run(Ep, -Infinity, Infinity, out); run(Em, Infinity, -Infinity, out); return loop(out.P, out.M, out.circ); };
  /**
   * Where the piece of a band (between its edges Ep at +a and Em at -a from the line nU) that lies within asinh(b)
   * of the line nL (they cross at G) begins and ends on the two edges: [[on Ep at -b, at +b], [on Em at -b, at +b]].
   */
  const sidesOf = (G, nU, nL, Ep, Em, b) => [Ep, Em].map((E) => [-b, b].map((B) => along(E, corner(G.c, nU, nL, G.g, G.D, E.s, B))));
  /**
   * That piece as one outline, its two sides along the band written from cut to cut of the edges Ep and Em ([tp, tm]:
   * what sidesOf gave). With a > 0 and w > b the outline goes on at either end, as far as asinh(w) from nL, by the
   * narrower piece within asinh(a) of the band's line (a less than the band's own): a cross of twelve sides, or more
   * where other patches cut the two edges between its corners. One outline, not two pieces that overlap: see the
   * head of the file.
   */
  const patchOn = (G, nL, Ep, Em, b, [tp, tm], a = 0, w = 0) => {
    const nU = Ep.n, K = (A, B) => S(corner(G.c, nU, nL, G.g, G.D, A, B)), out = { P: [], M: [], circ: [] };
    const side = (P, M, circ) => { out.P.push(P); out.M.push(M); out.circ.push(circ); };
    // (one end: from the corner `first` on the edge at e2 times the band's half width, round by the side of nL at e b, to the other edge)
    const end = (e, e2, first) => {
      const B = e * b;
      if (!(a > 0 && w > b)) { side(first, K(0, B), circleOf(nL, B)); return; }
      const A = e2 * a, W = e * w, mid = (e2 * (Ep.s + a)) / 2;
      side(first, K(mid, B), circleOf(nL, B));
      side(K(A, B), K(A, (B + W) / 2), circleOf(nU, A));
      side(K(A, W), K(0, W), circleOf(nL, W));
      side(K(-A, W), K(-A, (B + W) / 2), circleOf(nU, -A));
      side(K(-A, B), K(-mid, B), circleOf(nL, B));
    };
    end(1, 1, edgeAt(Ep, tp[1]));
    run(Em, tm[1], tm[0], out);
    end(-1, -1, edgeAt(Em, tm[0]));
    run(Ep, tp[0], tp[1], out);
    return loop(out.P, out.M, out.circ);
  };
  /** Things in as few lists as it takes for no two of one list to overlap (hit(a, b)): what goes into one path element. */
  const apartLists = (things, hit) => {
    const lists = [];
    for (const t of things) { let l = lists.find((q) => !q.some((other) => hit(other, t))); if (!l) lists.push(l = []); l.push(t); }
    return lists;
  };
  /** A box [x0, y0, x1, y1] that holds a path (and `box`, if given): its corners, each with room for how far the arcs at it leave their chords. */
  const boxOf = (path, box = [Infinity, Infinity, -Infinity, -Infinity]) => {
    const take = (x, y, h) => { if (x - h < box[0]) box[0] = x - h; if (y - h < box[1]) box[1] = y - h; if (x + h > box[2]) box[2] = x + h; if (y + h > box[3]) box[3] = y + h; };
    let px = 0, py = 0;
    for (const q of path) {
      const isArc = q[0] === 'A', x = isArc ? q[4] : q[1], y = isArc ? q[5] : q[2];
      // (an arc leaves its chord by r - sqrt(r^2 - (chord / 2)^2); the long way round, by less than 2 r)
      const h = !isArc ? 0 : q[2] ? 2 * q[1] : q[1] - Math.sqrt(Math.max(0, q[1] * q[1] - ((x - px) ** 2 + (y - py) ** 2) / 4));
      if (h > 0) take(px, py, h);
      take(x, y, h);
      px = x; py = y;
    }
    return box;
  };

  const fills = [];
  const stats = { bands: N, leftOut, groups: 0, crossings: 0, agree: 0, patched: 0, forced: 0, nearRim: 0, unresolved: [], levels: 0, passes: 0 };

  // ---- the crossings that were given: where they are, and whether the picture weaves them
  const key = (a, b) => (a < b ? a * N + b : b * N + a), X = new Map();
  for (const x of crossings) {
    const a = at[x.i], b = at[x.j], top = at[x.over];
    if (!(a >= 0) || !(b >= 0) || a === b || (top !== a && top !== b)) continue;
    const G = meetOf(bands[a].n, bands[b].n);
    if (!G) continue;
    const y = { U: top, L: top === a ? b : a, G, woven: true, px: (2 * Math.min(bands[a].half, bands[b].half) * Rpx) / (1 + G.c[2]) };
    X.set(key(a, b), y);
    stats.crossings++;
    if (y.px < o.weaveMin) { y.woven = false; stats.nearRim++; }
    else if (G.D < SIN_MIN * SIN_MIN && bands[y.U].layer <= bands[y.L].layer) { y.woven = false; stats.unresolved.push({ i: bands[y.U].line, j: bands[y.L].line, why: 'sharp' }); }
  }
  /** 1 if the picture is to show the band C over the band U, -1 if under, 0 if the two are of one group and no woven crossing says. */
  const above = (C, U) => { const x = X.get(key(C, U)); return x && x.woven ? (x.U === C ? 1 : -1) : Math.sign(bands[C].layer - bands[U].layer); };

  // ---- the patches. Each: its crossing, the patches that must be painted after it (deps), how far it runs (wr, wb),
  // and its height: 0 if nothing must follow it, else one more than the highest of its deps. They are painted from
  // the highest down. A patch left without a height cannot be painted: it is lost, or in a cycle, or before one.
  const plan = () => {
    const patches = [], queue = [], of = new Map(), repaint = new Map();
    const want = (x, forced) => { let P = of.get(x); if (!P) { of.set(x, P = { x, deps: [], lost: null, forced, height: -1, wr: 0, wb: 0 }); patches.push(P); queue.push(P); } return P; };
    for (const x of X.values()) if (x.woven && bands[x.U].layer <= bands[x.L].layer) want(x, false);
    while (queue.length) {
      const P = queue.pop(), x = P.x, U = bands[x.U], L = bands[x.L], G = x.G;
      if (G.D < SIN_MIN * SIN_MIN) { P.lost = 'sharp'; continue; }
      const scale = Rpx / (1 + G.c[2]), m = o.margin / scale, far = Math.sinh(L.rim + 2 * m);
      // (how far from the crossing the largest patch reaches: its farthest corner)
      const reach = Math.acosh(Math.sqrt(1 + (U.sr * U.sr + far * far + 2 * Math.abs(G.g) * U.sr * far) / G.D));
      let limit = Infinity;
      for (let C = 0; C < N && !P.lost; C++) {
        if (C === x.U || C === x.L) continue;
        const B = bands[C];
        if (Math.abs(mdot(B.n, G.c)) > Math.sinh(B.rim + reach)) continue;
        const rel = above(C, x.U);
        if (rel < 0) continue;
        const r = rangeOver(L.n, U.n, U.sr, B.n, B.sr);
        // (a band that runs beside U without crossing it, near enough for the two to overlap: no patch of its own could put it back)
        if (!r) { if (Math.abs(mdot(U.n, B.n)) < Math.cosh(U.rim + B.rim)) P.lost = 'uncrossed'; continue; }
        const w = r[0] <= 0 && r[1] >= 0 ? 0 : Math.min(Math.abs(r[0]), Math.abs(r[1]));
        if (w >= far) continue;
        if (w > Math.sinh(L.rim + o.minRoom / scale)) { limit = Math.min(limit, w); continue; }
        // C lies over part of the crossing itself. A band of U's own group cannot be parted from U; any other is painted again, after
        if (rel === 0) { P.lost = 'merged'; continue; }
        let y = X.get(key(C, x.U));
        if (!y || !y.woven) { y = repaint.get(key(C, x.U)); if (!y) repaint.set(key(C, x.U), y = { U: C, L: x.U, G: meetOf(B.n, U.n), px: 0 }); }
        P.deps.push(want(y, true));
      }
      const room = Math.asinh(limit) - L.rim;
      P.wr = L.rim + Math.min(m, 0.4 * room);
      P.wb = L.rim + Math.min(2 * m, 0.8 * room);
    }
    for (let more = true; more;) {
      more = false;
      for (const P of patches) {
        if (P.height >= 0 || P.lost) continue;
        let h = 0;
        for (const d of P.deps) { if (d.height < 0) { h = -1; break; } if (d.height + 1 > h) h = d.height + 1; }
        if (h >= 0) { P.height = h; more = true; }
      }
    }
    return patches;
  };
  // Plan; while some patch cannot be painted, give up one crossing for each cause found (it is left as the pile has
  // it, which changes what the patches near it may cover) and plan again.
  let patches = [];
  for (let pass = 0; ; pass++) {
    patches = plan();
    stats.passes = pass + 1;
    const open = patches.filter((P) => P.height < 0);
    if (!open.length) break;
    let given = 0;
    const giveUp = (P, why) => { P.x.woven = false; stats.unresolved.push({ i: bands[P.x.U].line, j: bands[P.x.L].line, why }); given++; };
    for (const P of open) if (P.lost && !P.forced) giveUp(P, P.lost);
    if (!given) {
      // walk from patch to a patch that must follow it: the walk ends at a lost patch, or comes round on itself
      const seen = new Set();
      for (const start of open) {
        if (start.forced || seen.has(start)) continue;
        const walk = [];
        let P = start;
        while (P && !seen.has(P)) { seen.add(P); walk.push(P); P = P.lost ? null : P.deps.find((d) => d.height < 0); }
        const last = walk[walk.length - 1];
        if (last.lost) { for (let j = walk.length - 1; j >= 0; j--) if (!walk[j].forced) { giveUp(walk[j], last.lost); break; } continue; }
        const from = walk.indexOf(P);
        if (from < 0) continue;
        // (a cycle: of its crossings that were asked for, the one whose bands are narrowest on the screen)
        let pick = null;
        for (let j = from; j < walk.length; j++) if (!walk[j].forced && (!pick || walk[j].x.px < pick.x.px)) pick = walk[j];
        if (pick) giveUp(pick, 'cycle');
      }
    }
    if (!given) { for (const P of open) if (!P.forced) giveUp(P, P.lost || 'cycle'); if (!given) { patches = patches.filter((P) => P.height >= 0); break; } }
  }
  for (const x of X.values()) if (x.woven && bands[x.U].layer > bands[x.L].layer) stats.agree++;

  // ---- the edges of every band, cut where its patches' sides begin and end
  for (const b of bands) { const span = spanOf(b.n); b.edge = [edgeOf(b.n, b.sr, span), edgeOf(b.n, -b.sr, span)]; b.body = [edgeOf(b.n, b.sh, span), edgeOf(b.n, -b.sh, span)]; }
  for (const P of patches) {
    const U = bands[P.x.U], L = bands[P.x.L];
    P.dark = sidesOf(P.x.G, U.n, L.n, U.edge[0], U.edge[1], L.sr);
    P.fill = sidesOf(P.x.G, U.n, L.n, U.body[0], U.body[1], Math.sinh(P.wb));
    U.edge.forEach((E, j) => E.cuts.push(...P.dark[j]));
    U.body.forEach((E, j) => E.cuts.push(...P.fill[j]));
  }
  for (const b of bands) for (const E of [...b.edge, ...b.body]) E.cuts = E.cuts.sort((u, v) => u - v).filter((t, j, all) => !j || t - all[j - 1] > 1e-9);

  // ---- the pile: group by group, the dark edges of a group's bands and then the bands
  const groups = new Map();
  for (const b of bands) { let g = groups.get(b.layer); if (!g) groups.set(b.layer, g = new Map()); let c = g.get(b.color); if (!c) g.set(b.color, c = []); c.push(b); }
  const bandsMeet = (a, b) => Math.abs(mdot(a.n, b.n)) < Math.cosh(a.rim + b.rim);
  for (const layer of [...groups.keys()].sort((a, b) => a - b)) {
    const parts = [];
    for (const [color, list] of groups.get(layer)) for (const part of apartLists(list, bandsMeet)) parts.push({ color, part });
    for (const { color, part } of parts) fills.push({ role: 'edge', fill: mixHex(color, look.edge, EDGE_MIX), lines: part.map((b) => b.line), paths: part.map((b) => lune(b.edge[0], b.edge[1])) });
    for (const { color, part } of parts) fills.push({ role: 'band', fill: color, lines: part.map((b) => b.line), paths: part.map((b) => lune(b.body[0], b.body[1])) });
    stats.groups++;
  }

  // ---- the patches, from the highest down; those of one height and one colour that do not overlap are one fill
  const batches = new Map();
  for (const P of patches) {
    const U = bands[P.x.U], L = bands[P.x.L], G = P.x.G;
    if (P.forced) stats.forced++; else stats.patched++;
    const id = String(1e6 - P.height).padStart(8, '0') + U.color;
    let b = batches.get(id);
    if (!b) batches.set(id, b = { color: U.color, list: [] });
    // U's dark as far as L's own edge and on from there, narrower than U, to a margin beyond L; U's colour a margin farther
    const narrow = U.rim - (Math.max(0.01, o.inset) * (1 + G.c[2])) / Rpx;
    const edge = patchOn(G, L.n, U.edge[0], U.edge[1], L.sr, P.dark, narrow > 0 ? Math.sinh(narrow) : 0, Math.sinh(P.wr));
    const band = patchOn(G, L.n, U.body[0], U.body[1], Math.sinh(P.wb), P.fill);
    const box = boxOf(band, boxOf(edge));
    b.list.push({ edge, band, box: [box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1] });
    if (P.height + 1 > stats.levels) stats.levels = P.height + 1;
  }
  const boxesMeet = (p, q) => p.box[0] < q.box[2] && q.box[0] < p.box[2] && p.box[1] < q.box[3] && q.box[1] < p.box[3];
  for (const id of [...batches.keys()].sort()) {
    const b = batches.get(id), parts = apartLists(b.list, boxesMeet);
    for (const part of parts) fills.push({ role: 'patch-edge', fill: mixHex(b.color, look.edge, EDGE_MIX), paths: part.map((q) => q.edge) });
    for (const part of parts) fills.push({ role: 'patch-band', fill: b.color, paths: part.map((q) => q.band) });
  }

  // ---- the marks: thin lines, hidden centres as rings, cone points as the page dots them
  const ptOf = (q) => (Array.isArray(q) ? q : q.p), ring = (x, y, r) => [['M', x + r, y], ['A', r, 1, 1, x - r, y, x, y], ['A', r, 1, 1, x + r, y, x, y]];
  const dotAt = (p) => o.markScale * Math.max(0.7, Math.min(4.2, (0.045 * Rpx) / (1 + p[2])));
  const thin = [], rings = [], dots = [];
  for (const q of marks.lines || []) { const E = edgeOf(Array.isArray(q) ? q : q.n, 0); thin.push([['M', E.ends[0][0], E.ends[0][1]], arc(E.ends[0], E.ends[1], edgeAt(E, 0), E.circ)]); }
  for (const q of marks.centres || []) { const p = ptOf(q), r = dotAt(p); if (r >= 0.9) rings.push(ring(SX(p), SY(p), 1.5 * r)); }
  for (const q of marks.cones || []) { const p = ptOf(q), r = dotAt(p); if (r >= 0.9) dots.push(ring(SX(p), SY(p), r)); }
  if (thin.length) fills.push({ role: 'lines', stroke: look.lineInk, opacity: look.lineAlpha, width: 1.3 * o.markScale, open: true, paths: thin });
  if (rings.length) fills.push({ role: 'centres', stroke: look.ink, width: Math.max(0.6, 0.9 * o.markScale), paths: rings });
  if (dots.length) fills.push({ role: 'cones', fill: look.ink, paths: dots });
  return { fills, frame: { width, height, cx, cy, Rpx, ground: look.ground, rimInk: look.rimInk, ink: look.ink }, stats };
}

// ---------------------------------------------------------------------------------------------------------------
// writing it out

/**
 * An arc of a layout's path (the segment s, begun at (px, py)) as cubic curves within tol px of it:
 * [[x1, y1, x2, y2, x, y], ...]: its angle in so many equal parts that each curve keeps that near the circle.
 */
function curvesOf(px, py, s, tol) {
  const [, r, , sweep, x, y, ox, oy] = s, a0 = Math.atan2(py - oy, px - ox), out = [];
  let da = Math.atan2(y - oy, x - ox) - a0;
  da -= TAU * Math.round(da / TAU);
  if (sweep && da < 0) da += TAU;
  if (!sweep && da > 0) da -= TAU;
  const n = Math.max(1, Math.ceil(Math.abs(da) / 4 / Math.pow((27 * tol) / (2 * r), 1 / 6))), step = da / n, k = (4 / 3) * Math.tan(step / 4) * r;
  for (let j = 0; j < n; j++) {
    const t0 = a0 + j * step, t1 = t0 + step, c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
    out.push([ox + r * c0 - k * s0, oy + r * s0 + k * c0, ox + r * c1 + k * s1, oy + r * s1 - k * c1, j === n - 1 ? x : ox + r * c1, j === n - 1 ? y : oy + r * s1]);
  }
  return out;
}

/** One path of a layout as SVG path data. arcs: 'A' (SVG arcs) or 'C' (curves within tol px of each arc); open: no closing Z. */
export function pathText(path, { digits = 3, arcs = 'A', tol = 1e-3 } = {}, open = false) {
  const f = (v) => { const s = v.toFixed(digits); return (s.indexOf('.') < 0 ? s : s.replace(/\.?0+$/, '')).replace(/^-0$/, '0'); };
  let d = '', px = 0, py = 0;
  for (const s of path) {
    if (s[0] === 'M' || s[0] === 'L') { d += s[0] + f(s[1]) + ' ' + f(s[2]); px = s[1]; py = s[2]; continue; }
    if (arcs === 'A' && s[1] <= ARC_RADIUS_MAX) d += 'A' + f(s[1]) + ' ' + f(s[1]) + ' 0 ' + s[2] + ' ' + s[3] + ' ' + f(s[4]) + ' ' + f(s[5]);
    else for (const c of curvesOf(px, py, s, tol)) d += 'C' + f(c[0]) + ' ' + f(c[1]) + ' ' + f(c[2]) + ' ' + f(c[3]) + ' ' + f(c[4]) + ' ' + f(c[5]);
    px = s[4]; py = s[5];
  }
  return open ? d : d + 'Z';
}

/** A layout as SVG markup with no <svg> round it: { defs, body, elements }. opts.id: a name no other disc of the document has. */
export function layoutMarkup(layout, opts = {}) {
  const { fills, frame: F } = layout, id = opts.id || 'disc', n3 = (v) => String(Math.round(v * 1000) / 1000);
  const circle = `cx="${n3(F.cx)}" cy="${n3(F.cy)}" r="${n3(F.Rpx)}"`;
  let body = `<circle ${circle} fill="${F.ground}"/>\n<g clip-path="url(#${id})">\n`, elements = 3;
  for (const fl of fills) {
    const d = fl.paths.map((p) => pathText(p, opts, fl.open)).join('');
    body += fl.stroke ? `<path fill="none" stroke="${fl.stroke}" stroke-width="${n3(fl.width)}"${fl.opacity < 1 ? ` stroke-opacity="${fl.opacity}"` : ''} d="${d}"/>\n` : `<path fill="${fl.fill}" d="${d}"/>\n`;
    elements++;
  }
  body += `</g>\n<circle ${circle} fill="none" stroke="${F.rimInk}" stroke-width="1.2"/>\n`;
  return { defs: `<clipPath id="${id}"><circle ${circle}/></clipPath>`, body, elements };
}

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const bytesOf = (text) => new TextEncoder().encode(text).length;
/** What a layout comes to: its stats, and how many elements, paths, arcs and bytes. */
function tally(layout, markup, bytes) {
  let paths = 0, arcs = 0;
  for (const fl of layout.fills) { paths += fl.paths.length; for (const p of fl.paths) arcs += p.length - 1; }
  return { ...layout.stats, elements: markup.elements, paths, arcs, bytes };
}

/** One disc as a whole SVG: { svg, stats, layout }. opts.label: a line of text for people who cannot see it. */
export function renderWeave(scene, crossings = [], marks = {}, opts = {}) {
  const layout = layoutWeave(scene, crossings, marks, opts), M = layoutMarkup(layout, opts), F = layout.frame;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${F.width} ${F.height}" width="${F.width}" height="${F.height}" role="img"${opts.label ? ` aria-label="${esc(opts.label)}"` : ''}>\n<defs>${M.defs}</defs>\n${M.body}</svg>\n`;
  return { svg, stats: tally(layout, M, bytesOf(svg)), layout };
}
export const weaveSvg = (scene, crossings, marks, opts) => renderWeave(scene, crossings, marks, opts).svg;

/**
 * Several discs in a row, one SVG: panels [{ scene, crossings, marks, text, opts }], each in a square of `size` px,
 * `gap` apart, with its text under it. { svg, stats: [one per panel], layouts: [one per panel], bytes }.
 */
export function renderRow(panels, opts = {}) {
  const size = opts.size || 400, gap = opts.gap === undefined ? 0 : opts.gap, textH = panels.some((p) => p.text) ? 30 : 0;
  const width = panels.length * size + (panels.length - 1) * gap, height = size + textH, ink = opts.dark ? NIGHT.ink : INK;
  let defs = '', body = '';
  const stats = [], layouts = [];
  panels.forEach((p, j) => {
    const x0 = j * (size + gap), po = { ...opts, ...(p.opts || {}), size, width: size, height: size, cx: x0 + size / 2, cy: size / 2, id: (opts.id || 'disc') + j };
    const layout = layoutWeave(p.scene, p.crossings || [], p.marks || {}, po), M = layoutMarkup(layout, po);
    defs += M.defs; body += M.body;
    if (p.text) body += `<text x="${x0 + size / 2}" y="${size + 19}" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="14" fill="${ink}">${esc(p.text)}</text>\n`;
    stats.push(tally(layout, M, bytesOf(M.body)));
    layouts.push(layout);
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img"${opts.label ? ` aria-label="${esc(opts.label)}"` : ''}>\n<defs>${defs}</defs>\n${body}</svg>\n`;
  return { svg, stats, layouts, bytes: bytesOf(svg) };
}

// ---------------------------------------------------------------------------------------------------------------
// the same on a canvas

/** One path of a layout laid onto a Path2D or a 2D context (moveTo, lineTo, arc, bezierCurveTo, closePath). */
export function pathOnto(ctx, path, open = false) {
  let px = 0, py = 0;
  for (const s of path) {
    if (s[0] === 'M') ctx.moveTo(s[1], s[2]);
    else if (s[0] === 'L') ctx.lineTo(s[1], s[2]);
    else if (s[1] <= ARC_RADIUS_MAX) ctx.arc(s[6], s[7], s[1], Math.atan2(py - s[7], px - s[6]), Math.atan2(s[5] - s[7], s[4] - s[6]), !s[3]);
    else for (const c of curvesOf(px, py, s, 1e-3)) ctx.bezierCurveTo(c[0], c[1], c[2], c[3], c[4], c[5]);
    px = s[0] === 'A' ? s[4] : s[1]; py = s[0] === 'A' ? s[5] : s[2];
  }
  if (!open) ctx.closePath();
}
/** A layout painted on a 2D canvas context (whose units are the layout's px): the ground, the fills inside the disc, the rim. */
export function paintWeave(ctx, layout) {
  const F = layout.frame;
  ctx.save();
  ctx.beginPath(); ctx.arc(F.cx, F.cy, F.Rpx, 0, TAU);
  ctx.fillStyle = F.ground; ctx.fill();
  ctx.clip();
  for (const fl of layout.fills) {
    ctx.beginPath();
    for (const p of fl.paths) pathOnto(ctx, p, fl.open);
    if (fl.stroke) { ctx.globalAlpha = fl.opacity === undefined ? 1 : fl.opacity; ctx.lineWidth = fl.width; ctx.strokeStyle = fl.stroke; ctx.stroke(); ctx.globalAlpha = 1; } else { ctx.fillStyle = fl.fill; ctx.fill(); }
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(F.cx, F.cy, F.Rpx, 0, TAU);
  ctx.lineWidth = 1.2; ctx.strokeStyle = F.rimInk; ctx.stroke();
}
