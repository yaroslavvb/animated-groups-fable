// lib/draw.mjs — a weave of bands in the Poincaré disc as one static SVG panel (SPEC section 5), and its facts.
//
//   const { svg, facts } = panel(S, rule, opts)     S: lib/engine.mjs sceneOf; rule: lib/rules.mjs
//   const { svg, facts } = panelPile(S, opts)       the page's own picture: its pile, its widths, no gap
//   layoutWeave(scene, crossings, marks, opts)      the picture as a list of fills (what panel draws)
//   svgOf(layout, opts)                             a layout as an <svg> string
//
// The renderer is RES/design/render/render-svg.mjs (exact SVG arcs; a band drawn whole as a lune, group by group in a
// base order; at a crossing where the base order has the wrong band on top, a PATCH of the upper band whose sides are
// the band's own arcs; one outline a patch; three bands in a cycle over one point left as the base order has them and
// listed). Its head comment explains every choice; what is new here:
//   - LOOPS OF PATCHES: wherever patches would have to lie in a loop, each over the next (three bands in a cycle whose
//     drawn bands share a point; or a small face whose over-and-under runs round it, every triple consistent, as
//     2345's hexagons under direction), one crossing of the loop is left as the base order has it and listed with its
//     loop (stats.unresolved[].loop); panel's 'auto' width then narrows the bands until no loop is left.
//   - THE GAP (opts.gap, px at the middle of the disc; the distance it stands for is the same everywhere, so it
//     narrows toward the rim as the bands do): every band of a group that lies over another band is drawn on a halo,
//     a lune in the ground's colour reaching gap beyond its dark edge, laid before the group's edges; so the band
//     under it is cut on either side, as in a knot diagram. A patch (U over L) has a halo too, a four-sided piece in
//     the ground's colour, gap beyond U's edge and as far across as L's halo; U's dark is patched across L's halo at
//     full width, its colour a margin farther. The planner reckons with the halos (a patch stops short of the halo of
//     a band that lies over it).
//   - THE BASE ORDER: the classes that the rule fuses anywhere are one group (one fill); the groups are put in the
//     order that needs the fewest patches (every order tried for up to 8 groups; else by wins, then swaps of
//     neighbours). For pile() that is the pile itself, with no patch.
//   - MARKS: cone points as the page dots them (size by place only; opts.cones 'order' also sizes them by order),
//     names of point features (13 units), hidden centres as small open rings, tinted triangles (under the bands or
//     over them), mirrors as thin lines. Cusps are on the rim: no mark.
// A panel is 360 units square (viewBox "0 0 360 360", no width or height: the page's stylesheet sizes it), the disc
// 0.94 of it, coordinates with two decimals, role="img" and a one-sentence aria-label.

import { crossingsOf, alternationDefects, triplesOf, toDisc, meet, unitPt } from './geometry.mjs';
import { answersOf, contradictionsOf, widthFor, pile, classesByK } from './rules.mjs';
import { nearestCopies, hiddenCentres, colourName } from './engine.mjs';

const TAU = 2 * Math.PI;
/** The page's own: the ground, the ink of the dots, the dark a band's edge is mixed with and by how much, the edge's width (times the half-width), the least width of a band the page draws (px), the disc's share of its pane, the rim's ink. */
export const GROUND = '#f3faf8', INK = '#22222a', EDGE = '#1d1d24', EDGE_MIX = 0.62, RIM = 1.34, BAND_MIN = 0.6, DISC_SHARE = 0.94, RIM_INK = '#7d8a87';
const LINE_INK = '#465468', LINE_ALPHA = 0.75;
/** A panel's side (units), the default gap (px at the middle; chosen after looking at figures/sample-*: lib/README.md). */
export const SIZE = 360, GAP = 1.3;
const ARC_RADIUS_MAX = 2e4, FLAT = 2e-4, SIN_MIN = 0.08;

const mdot = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2];
const mcross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], -(u[0] * v[1] - u[1] * v[0])];
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
/** The colour a share t of the way from a to b ('#rrggbb'). */
export const mixHex = (a, b, t) => { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16), ch = (s) => hex2(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t); return '#' + ch(16) + ch(8) + ch(0); };
/** The dark of a band's edge, as the page mixes it. */
export const edgeOf = (colour) => mixHex(colour, EDGE, EDGE_MIX);

function meetOf(a, b) {
  const g = mdot(a, b), D = 1 - g * g;
  if (!(D > 1e-12)) return null;
  const q = mcross(a, b), k = (q[2] < 0 ? -1 : 1) / Math.sqrt(D);
  return { c: [q[0] * k, q[1] * k, q[2] * k], g, D };
}
/** The point at the signed distances asinh(A) from the line a and asinh(B) from the line b, which cross at c (render-svg.mjs corner). */
function corner(c, a, b, g, D, A, B) {
  const y = (A - g * B) / D, z = (B - g * A) / D, x = Math.sqrt(1 + (A * A + B * B - 2 * g * A * B) / D);
  return [x * c[0] + y * a[0] + z * b[0], x * c[1] + y * a[1] + z * b[1], x * c[2] + y * a[2] + z * b[2]];
}
/** The least and the greatest of <nL, p> over the points common to two crossing bands (within asinh(a) of nU and asinh(b) of nC). Exact (render-svg.mjs rangeOver). */
function rangeOver(nL, nU, a, nC, b) {
  const X = meetOf(nU, nC);
  if (!X) return null;
  const { c, g, D } = X, lam = mdot(nL, c), mu = mdot(nL, nU), nu = mdot(nL, nC);
  let lo = Infinity, hi = -Infinity;
  const take = (v) => { if (v < lo) lo = v; if (v > hi) hi = v; };
  for (const A of [-a, a]) for (const B of [-b, b]) take(lam * Math.sqrt(1 + (A * A + B * B - 2 * g * A * B) / D) + (mu * (A - g * B) + nu * (B - g * A)) / D);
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
 * The picture as a list of fills, in the order they are painted (render-svg.mjs layoutWeave, with the gap):
 *   { fills: [{ role, fill | stroke, width, opacity, open, paths, lines? }], frame, stats }
 * scene { lines: [{ n, k, half }], colors (Map or object k -> '#rrggbb'), pile: [[k, ...], ...] (the base order,
 *   bottom first; one group one fill) }; crossings [{ i, j, over }]; marks { cones: [{ p, r? }], centres: [p],
 *   lines: [n], names: [{ p, text }], tints: [{ corners: [p, p, p], lines: [n, n, n], fill, opacity, above }] }.
 * opts: size (360), gap (px at the middle, 0: none), weaveMin (2: a crossing where a band is narrower is left as the
 * base order has it), bandMin (1: a band narrower than this everywhere is left out), margin, inset, minRoom, markScale.
 * stats: bands, leftOut, groups, crossings (given, between drawn bands) = nearRim + agree + patched + unresolved.length,
 * forced, levels, passes, unresolved [{ i, j, why, loop? }] (why 'cycle' from a loop found: loop [{ over, under,
 * forced }], the scene lines of each patch in it).
 */
export function layoutWeave(scene, crossings = [], marks = {}, opts = {}) {
  const o = { size: SIZE, weaveMin: 2.5, margin: 1, inset: 1, minRoom: 0.3, bandMin: 1, markScale: 1, gap: 0, fine: 6, ...opts };
  const width = o.size, height = o.size, cx = width / 2, cy = height / 2, Rpx = (DISC_SHARE * Math.min(width, height)) / 2;
  const hGap = o.gap > 0 ? o.gap / (Rpx / 2) : 0;
  const colorOf = (k) => (scene.colors instanceof Map ? scene.colors.get(k) : scene.colors[k]) || '#56646f';
  const SX = (p) => cx + (Rpx * p[0]) / (1 + p[2]), SY = (p) => cy - (Rpx * p[1]) / (1 + p[2]), S = (p) => [SX(p), SY(p)];

  // ---- the bands
  const layerOf = new Map();
  (scene.pile || []).forEach((g, j) => { for (const k of g) layerOf.set(k, j); });
  const rest = [...new Set(scene.lines.map((l) => l.k))].filter((k) => !layerOf.has(k)).sort((a, b) => a - b);
  rest.forEach((k, j) => layerOf.set(k, (scene.pile || []).length + j));
  const bands = [], at = new Array(scene.lines.length).fill(-1);
  let leftOut = 0;
  scene.lines.forEach((l, i) => {
    const half = l.half;
    if (!(half > 0)) return;
    if (2 * half * Rpx < o.bandMin * (1 + Math.sqrt(1 + l.n[2] * l.n[2]))) { leftOut++; return; }
    at[i] = bands.length;
    bands.push({ id: bands.length, line: i, n: l.n, k: l.k, half, rim: RIM * half, sh: Math.sinh(half), sr: Math.sinh(RIM * half), ext: RIM * half + hGap, layer: layerOf.get(l.k), color: colorOf(l.k) });
  });
  const N = bands.length;

  // ---- arcs (render-svg.mjs)
  const circleOf = (n, s) => { const q = n[2] - s; return Math.abs(q) < 1e-13 ? null : { x: cx + (Rpx * n[0]) / q, y: cy - (Rpx * n[1]) / q, r: (Rpx * Math.sqrt(1 + s * s)) / Math.abs(q) }; };
  const arc = (P, Q, M, circ) => {
    const ux = Q[0] - P[0], uy = Q[1] - P[1], off = ux * (M[1] - P[1]) - uy * (M[0] - P[0]);
    if (!circ || Math.abs(off) < FLAT * Math.hypot(ux, uy)) return ['L', Q[0], Q[1]];
    const turn = (M[0] - P[0]) * (Q[1] - M[1]) - (M[1] - P[1]) * (Q[0] - M[0]);
    return ['A', circ.r, (ux * (circ.y - P[1]) - uy * (circ.x - P[0])) * off > 0 ? 1 : 0, turn > 0 ? 1 : 0, Q[0], Q[1], circ.x, circ.y];
  };
  const loop = (P, M, circ) => {
    const m = P.length;
    let area = 0;
    for (let j = 0; j < m; j++) { const a = P[j], b = M[j], c = P[(j + 1) % m]; area += a[0] * b[1] - a[1] * b[0] + b[0] * c[1] - b[1] * c[0]; }
    const path = [['M', P[0][0], P[0][1]]];
    if (area >= 0) for (let j = 0; j < m; j++) path.push(arc(P[j], P[(j + 1) % m], M[j], circ[j]));
    else for (let j = m - 1; j >= 0; j--) path.push(arc(P[(j + 1) % m], P[j], M[j], circ[j]));
    return path;
  };
  const spanOf = (n) => {
    const w = Math.sqrt(1 + n[2] * n[2]), f = [(n[2] * n[0]) / w, (n[2] * n[1]) / w, w], T = mcross(n, f);
    const end = (e) => [cx + (Rpx * (f[0] + e * T[0])) / (f[2] + e * T[2]), cy - (Rpx * (f[1] + e * T[1])) / (f[2] + e * T[2])];
    return { f, T, ends: [end(-1), end(1)] };
  };
  const edgeOfLine = (n, s, span = spanOf(n)) => ({ n, s, ch: Math.sqrt(1 + s * s), circ: circleOf(n, s), f: span.f, T: span.T, ends: span.ends, cuts: [] });
  const edgeAt = (E, t) => {
    if (t === -Infinity) return E.ends[0];
    if (t === Infinity) return E.ends[1];
    const a = E.ch * Math.cosh(t), b = E.ch * Math.sinh(t);
    return S([a * E.f[0] + b * E.T[0] + E.s * E.n[0], a * E.f[1] + b * E.T[1] + E.s * E.n[1], a * E.f[2] + b * E.T[2] + E.s * E.n[2]]);
  };
  const along = (E, p) => Math.atanh(mdot(E.T, p) / -mdot(E.f, p));
  const run = (E, t1, t2, out) => {
    const up = t2 > t1, stops = [t1];
    for (const t of up ? E.cuts : [...E.cuts].reverse()) if (up ? t > t1 && t < t2 : t < t1 && t > t2) stops.push(t);
    stops.push(t2);
    for (let j = 0; j + 1 < stops.length; j++) {
      const a = stops[j], b = stops[j + 1], fa = Number.isFinite(a), fb = Number.isFinite(b);
      out.P.push(edgeAt(E, a)); out.M.push(edgeAt(E, fa && fb ? (a + b) / 2 : fa ? a + Math.sign(b) : fb ? b + Math.sign(a) : 0)); out.circ.push(E.circ);
    }
  };
  const lune = (Ep, Em) => { const out = { P: [], M: [], circ: [] }; run(Ep, -Infinity, Infinity, out); run(Em, Infinity, -Infinity, out); return loop(out.P, out.M, out.circ); };
  const sidesOf = (G, nU, nL, Ep, Em, b) => [Ep, Em].map((E) => [-b, b].map((B) => along(E, corner(G.c, nU, nL, G.g, G.D, E.s, B))));
  const patchOn = (G, nL, Ep, Em, b, [tp, tm], a = 0, w = 0) => {
    const nU = Ep.n, K = (A, B) => S(corner(G.c, nU, nL, G.g, G.D, A, B)), out = { P: [], M: [], circ: [] };
    const side = (P, M, circ) => { out.P.push(P); out.M.push(M); out.circ.push(circ); };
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
  /** The four-sided piece within asinh(A) of nU and asinh(B) of nL (a patch's halo). */
  const quad = (G, nU, nL, A, B) => {
    const K = (a, b) => S(corner(G.c, nU, nL, G.g, G.D, a, b));
    return loop([K(A, -B), K(A, B), K(-A, B), K(-A, -B)], [K(A, 0), K(0, B), K(-A, 0), K(0, -B)], [circleOf(nU, A), circleOf(nL, B), circleOf(nU, -A), circleOf(nL, -B)]);
  };
  const apartLists = (things, hit) => {
    const lists = [];
    for (const t of things) { let l = lists.find((q) => !q.some((other) => hit(other, t))); if (!l) lists.push(l = []); l.push(t); }
    return lists;
  };
  const boxOf = (path, box = [Infinity, Infinity, -Infinity, -Infinity]) => {
    const take = (x, y, h) => { if (x - h < box[0]) box[0] = x - h; if (y - h < box[1]) box[1] = y - h; if (x + h > box[2]) box[2] = x + h; if (y + h > box[3]) box[3] = y + h; };
    let px = 0, py = 0;
    for (const q of path) {
      const isArc = q[0] === 'A', x = isArc ? q[4] : q[1], y = isArc ? q[5] : q[2];
      const h = !isArc ? 0 : q[2] ? 2 * q[1] : q[1] - Math.sqrt(Math.max(0, q[1] * q[1] - ((x - px) ** 2 + (y - py) ** 2) / 4));
      if (h > 0) take(px, py, h);
      take(x, y, h);
      px = x; py = y;
    }
    return box;
  };

  const fills = [];
  const stats = { bands: N, leftOut, groups: 0, crossings: 0, agree: 0, patched: 0, forced: 0, nearRim: 0, unresolved: [], levels: 0, passes: 0, gap: o.gap, haloDistance: hGap };

  // ---- the crossings given
  const key = (a, b) => (a < b ? a * N + b : b * N + a), X = new Map(), givenAs = [];
  for (const x of crossings) {
    const a = at[x.i], b = at[x.j], top = at[x.over];
    if (!(a >= 0) || !(b >= 0) || a === b || (top !== a && top !== b)) { givenAs.push(null); continue; }
    const G = meetOf(bands[a].n, bands[b].n);
    if (!G) { givenAs.push(null); continue; }
    const y = { U: top, L: top === a ? b : a, G, woven: true, near: false, px: (2 * Math.min(bands[a].half, bands[b].half) * Rpx) / (1 + G.c[2]) };
    givenAs.push(y);
    X.set(key(a, b), y);
    stats.crossings++;
    if (y.px < o.weaveMin) { y.woven = false; y.near = true; stats.nearRim++; }
    else if (G.D < SIN_MIN * SIN_MIN && bands[y.U].layer <= bands[y.L].layer) { y.woven = false; stats.unresolved.push({ i: bands[y.U].line, j: bands[y.L].line, why: 'sharp' }); }
  }
  const above = (C, U) => { const x = X.get(key(C, U)); return x && x.woven ? (x.U === C ? 1 : -1) : Math.sign(bands[C].layer - bands[U].layer); };

  // ---- the patches (render-svg.mjs plan; L's extent across U and U's own reach include the halos)
  const plan = () => {
    const patches = [], queue = [], of = new Map(), repaint = new Map();
    const want = (x, forced) => { let P = of.get(x); if (!P) { of.set(x, P = { x, deps: [], lost: null, forced, height: -1, wr: 0, wb: 0 }); patches.push(P); queue.push(P); } return P; };
    for (const x of X.values()) if (x.woven && bands[x.U].layer <= bands[x.L].layer) want(x, false);
    while (queue.length) {
      const P = queue.pop(), x = P.x, U = bands[x.U], L = bands[x.L], G = x.G;
      if (G.D < SIN_MIN * SIN_MIN) { P.lost = 'sharp'; continue; }
      const scale = Rpx / (1 + G.c[2]), m = o.margin / scale, far = Math.sinh(L.ext + 2 * m), uW = Math.sinh(U.rim + hGap);
      const reach = Math.acosh(Math.sqrt(1 + (uW * uW + far * far + 2 * Math.abs(G.g) * uW * far) / G.D));
      let limit = Infinity;
      for (let C = 0; C < N && !P.lost; C++) {
        if (C === x.U || C === x.L) continue;
        const B = bands[C];
        if (Math.abs(mdot(B.n, G.c)) > Math.sinh(B.ext + reach)) continue;
        const rel = above(C, x.U);
        if (rel < 0) continue;
        const r = rangeOver(L.n, U.n, uW, B.n, Math.sinh(B.ext));
        if (!r) { if (Math.abs(mdot(U.n, B.n)) < Math.cosh(U.rim + B.rim)) P.lost = 'uncrossed'; continue; }
        const w = r[0] <= 0 && r[1] >= 0 ? 0 : Math.min(Math.abs(r[0]), Math.abs(r[1]));
        if (w >= far) continue;
        if (w > Math.sinh(L.ext + o.minRoom / scale)) { limit = Math.min(limit, w); continue; }
        if (rel === 0) { P.lost = 'merged'; continue; }
        let y = X.get(key(C, x.U));
        if (!y || !y.woven) { y = repaint.get(key(C, x.U)); if (!y) repaint.set(key(C, x.U), y = { U: C, L: x.U, G: meetOf(B.n, U.n), px: 0 }); }
        P.deps.push(want(y, true));
      }
      const room = Math.asinh(limit) - L.ext;
      P.wr = L.ext + Math.min(m, 0.4 * room);
      P.wb = L.ext + Math.min(2 * m, 0.8 * room);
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
  let patches = [];
  for (let pass = 0; ; pass++) {
    patches = plan();
    stats.passes = pass + 1;
    const open = patches.filter((P) => P.height < 0);
    if (!open.length) break;
    let given = 0;
    const giveUp = (P, why, loop = null) => { P.x.woven = false; stats.unresolved.push({ i: bands[P.x.U].line, j: bands[P.x.L].line, why, ...(loop ? { loop } : {}) }); given++; };
    for (const P of open) if (P.lost && !P.forced) giveUp(P, P.lost);
    if (!given) {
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
        let pick = null;
        for (let j = from; j < walk.length; j++) if (!walk[j].forced && (!pick || walk[j].x.px < pick.x.px)) pick = walk[j];
        if (pick) giveUp(pick, 'cycle', walk.slice(from).map((Q) => ({ over: bands[Q.x.U].line, under: bands[Q.x.L].line, forced: Q.forced })));
      }
    }
    if (!given) { for (const P of open) if (!P.forced) giveUp(P, P.lost || 'cycle'); if (!given) { patches = patches.filter((P) => P.height >= 0); break; } }
  }
  for (const x of X.values()) if (x.woven && bands[x.U].layer > bands[x.L].layer) stats.agree++;

  // ---- edges cut where the patches' sides begin and end
  for (const b of bands) { const span = spanOf(b.n); b.span = span; b.edge = [edgeOfLine(b.n, b.sr, span), edgeOfLine(b.n, -b.sr, span)]; b.body = [edgeOfLine(b.n, b.sh, span), edgeOfLine(b.n, -b.sh, span)]; }
  for (const P of patches) {
    const U = bands[P.x.U], L = bands[P.x.L], sc = Rpx / (1 + P.x.G.c[2]);
    // (with a gap, U's dark runs on at full width half a pixel past L's halo, so that no light seam shows where the
    // halo's edge crosses U's own; small crossings get a four-sided dark patch, whose seams no one can see)
    P.dEnd = hGap > 0 ? Math.min(L.ext + 0.5 / sc, Math.max(L.ext, P.wr)) : L.ext;
    P.simple = (2 * Math.min(U.half, L.half) * sc) < o.fine;
    P.dark = sidesOf(P.x.G, U.n, L.n, U.edge[0], U.edge[1], Math.sinh(P.dEnd));
    P.fill = sidesOf(P.x.G, U.n, L.n, U.body[0], U.body[1], Math.sinh(P.wb));
    U.edge.forEach((E, j) => E.cuts.push(...P.dark[j]));
    U.body.forEach((E, j) => E.cuts.push(...P.fill[j]));
  }
  for (const b of bands) for (const E of [...b.edge, ...b.body]) E.cuts = E.cuts.sort((u, v) => u - v).filter((t, j, all) => !j || t - all[j - 1] > 1e-9);

  // ---- tints under the bands
  const tintPath = (t) => { const P = t.corners.map(S), M = [0, 1, 2].map((j) => S(unitPt(t.corners[j].map((v, q) => v + t.corners[(j + 1) % 3][q])))); return loop(P, M, [0, 1, 2].map((j) => circleOf(t.lines[j], 0))); };
  for (const t of marks.tints || []) if (!t.above) fills.push({ role: 'tint', fill: t.fill, opacity: t.opacity === undefined ? 1 : t.opacity, paths: [tintPath(t)] });

  // ---- the base order: group by group, the halos (gap), the dark edges, the bands
  const groups = new Map();
  for (const b of bands) { let g = groups.get(b.layer); if (!g) groups.set(b.layer, g = new Map()); let c = g.get(b.color); if (!c) g.set(b.color, c = []); c.push(b); }
  const bandsMeet = (a, b) => Math.abs(mdot(a.n, b.n)) < Math.cosh(a.rim + b.rim);
  const halosMeet = (a, b) => Math.abs(mdot(a.n, b.n)) < Math.cosh(a.ext + b.ext);
  for (const layer of [...groups.keys()].sort((a, b) => a - b)) {
    const parts = [];
    for (const [color, list] of groups.get(layer)) for (const part of apartLists(list, bandsMeet)) parts.push({ color, part });
    if (hGap > 0) {
      // (a halo for each band that comes near a band lower in the order, and is weaveMin wide somewhere: under that
      // every crossing is left as the base order has it, and a gap could not be seen)
      const lower = bands.filter((c) => c.layer < layer), list = [];
      for (const [, l] of groups.get(layer)) for (const b of l) if (2 * b.half * Rpx >= o.weaveMin * (1 + Math.sqrt(1 + b.n[2] * b.n[2])) && lower.some((c) => Math.abs(mdot(b.n, c.n)) < Math.cosh(b.ext + c.rim))) list.push(b);
      for (const part of apartLists(list, halosMeet)) fills.push({ role: 'halo', fill: GROUND, lines: part.map((b) => b.line), paths: part.map((b) => lune(edgeOfLine(b.n, Math.sinh(b.ext), b.span), edgeOfLine(b.n, -Math.sinh(b.ext), b.span))) });
    }
    for (const { color, part } of parts) fills.push({ role: 'edge', fill: edgeOf(color), lines: part.map((b) => b.line), paths: part.map((b) => lune(b.edge[0], b.edge[1])) });
    for (const { color, part } of parts) fills.push({ role: 'band', fill: color, lines: part.map((b) => b.line), paths: part.map((b) => lune(b.body[0], b.body[1])) });
    stats.groups++;
  }

  // ---- the patches, from the highest down; one height, one colour, no overlap: one fill
  const batches = new Map();
  for (const P of patches) {
    const U = bands[P.x.U], L = bands[P.x.L], G = P.x.G;
    if (P.forced) stats.forced++; else stats.patched++;
    const id = String(1e6 - P.height).padStart(8, '0') + U.color;
    let b = batches.get(id);
    if (!b) batches.set(id, b = { color: U.color, list: [] });
    const narrow = U.rim - (Math.max(0.01, o.inset) * (1 + G.c[2])) / Rpx;
    const edge = patchOn(G, L.n, U.edge[0], U.edge[1], Math.sinh(P.dEnd), P.dark, narrow > 0 && !P.simple ? Math.sinh(narrow) : 0, Math.sinh(P.wr));
    const band = patchOn(G, L.n, U.body[0], U.body[1], Math.sinh(P.wb), P.fill);
    const halo = hGap > 0 ? quad(G, U.n, L.n, Math.sinh(U.rim + hGap), Math.sinh(L.ext)) : null;
    const box = boxOf(band, boxOf(edge, halo ? boxOf(halo) : undefined));
    b.list.push({ edge, band, halo, box: [box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1] });
    if (P.height + 1 > stats.levels) stats.levels = P.height + 1;
  }
  const boxesMeet = (p, q) => p.box[0] < q.box[2] && q.box[0] < p.box[2] && p.box[1] < q.box[3] && q.box[1] < p.box[3];
  for (const id of [...batches.keys()].sort()) {
    const b = batches.get(id), parts = apartLists(b.list, boxesMeet);
    if (hGap > 0) for (const part of parts) fills.push({ role: 'patch-halo', fill: GROUND, paths: part.map((q) => q.halo) });
    for (const part of parts) fills.push({ role: 'patch-edge', fill: edgeOf(b.color), paths: part.map((q) => q.edge) });
    for (const part of parts) fills.push({ role: 'patch-band', fill: b.color, paths: part.map((q) => q.band) });
  }

  // ---- over the bands: tints, thin lines, rings, dots, names
  for (const t of marks.tints || []) if (t.above) fills.push({ role: 'tint', fill: t.fill, opacity: t.opacity === undefined ? 0.35 : t.opacity, paths: [tintPath(t)] });
  const ring = (x, y, r) => [['M', x + r, y], ['A', r, 1, 1, x - r, y, x, y], ['A', r, 1, 1, x + r, y, x, y]];
  const dotAt = (p) => o.markScale * Math.max(0.7, Math.min(4.2, (0.045 * Rpx) / (1 + p[2])));
  const thin = [], rings = [], dots = [], names = [];
  for (const n of marks.lines || []) { const E = edgeOfLine(n, 0); thin.push([['M', E.ends[0][0], E.ends[0][1]], arc(E.ends[0], E.ends[1], edgeAt(E, 0), E.circ)]); }
  for (const p of marks.centres || []) { const r = dotAt(p); if (r >= 0.9) rings.push(ring(SX(p), SY(p), 1.5 * r)); }
  for (const q of marks.cones || []) { const r = dotAt(q.p) * (q.r || 1); if (dotAt(q.p) >= 0.9) dots.push(ring(SX(q.p), SY(q.p), r)); }
  if (thin.length) fills.push({ role: 'lines', stroke: LINE_INK, opacity: LINE_ALPHA, width: 1.3 * o.markScale, open: true, paths: thin });
  if (rings.length) fills.push({ role: 'centres', stroke: INK, width: Math.max(0.6, 0.9 * o.markScale), paths: rings });
  if (dots.length) fills.push({ role: 'cones', fill: INK, paths: dots });
  for (const q of marks.names || []) {
    const x = SX(q.p), y = SY(q.p), r = dotAt(q.p), dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy), ux = d > 1 ? dx / d : 0.6, uy = d > 1 ? dy / d : -0.8;
    names.push({ x: x + ux * (r + 8), y: y + uy * (r + 8) + 5, text: q.text });
  }
  // what became of each crossing given ('woven': drawn as asked; 'nearRim'; 'unresolved'; null: a band not drawn)
  const status = givenAs.map((y) => (!y ? null : y.woven ? 'woven' : y.near ? 'nearRim' : 'unresolved'));
  const drawn = scene.lines.map((l, i) => at[i] >= 0);
  return { fills, names, frame: { width, height, cx, cy, Rpx, ground: GROUND, rimInk: RIM_INK, ink: INK }, stats, status, drawn, hGap };
}

// ---------------------------------------------------------------------------------------------------------------
// writing it out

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
const num = (v, digits = 2) => { const s = v.toFixed(digits); return (s.indexOf('.') < 0 ? s : s.replace(/\.?0+$/, '')).replace(/^-0$/, '0'); };
/** An integer number of hundredths as the shortest decimal ('-3.2', '12', '0.05'). */
const hund = (h) => { const a = Math.abs(h), i = Math.floor(a / 100), f = a % 100; return (h < 0 ? '-' : '') + i + (f ? '.' + (f % 10 ? String(f).padStart(2, '0') : String(f / 10)) : ''); };
/**
 * One path of a layout as SVG path data: arcs as SVG arcs (as cubic curves beyond a radius of 2e4), every point
 * rounded to hundredths of a unit and written relative to the point before it as a whole number of hundredths, so
 * that the points are exactly the rounded ones (a patch's side and its band's arc still end on the same points).
 */
export function pathText(path, open = false) {
  const H = (v) => Math.round(v * 100);
  let d = '', X = 0, Y = 0, px = 0, py = 0;
  const to = (x, y) => { const nx = H(x), ny = H(y), s = hund(nx - X) + (ny - Y < 0 ? '' : ' ') + hund(ny - Y); X = nx; Y = ny; return s; };
  for (const s of path) {
    if (s[0] === 'M') { X = H(s[1]); Y = H(s[2]); d += 'M' + hund(X) + ' ' + hund(Y); px = s[1]; py = s[2]; continue; }
    if (s[0] === 'L') { d += 'l' + to(s[1], s[2]); px = s[1]; py = s[2]; continue; }
    if (s[1] <= ARC_RADIUS_MAX) { const r = hund(Math.max(1, H(s[1]))); d += 'a' + r + ' ' + r + ' 0 ' + s[2] + ' ' + s[3] + ' ' + to(s[4], s[5]); }
    else for (const c of curvesOf(px, py, s, 1e-3)) {
      const x0 = X, y0 = Y, rel = (x, y) => { const nx = H(x) - x0, ny = H(y) - y0; return hund(nx) + (ny < 0 ? '' : ' ') + hund(ny); };
      d += 'c' + rel(c[0], c[1]) + ' ' + rel(c[2], c[3]) + ' ' + rel(c[4], c[5]);
      X = H(c[4]); Y = H(c[5]);
    }
    px = s[4]; py = s[5];
  }
  return open ? d : d + 'Z';
}
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const bytesOf = (text) => new TextEncoder().encode(text).length;

/** A layout as a whole <svg>: { svg, elements }. opts.id: the clip path's id (unique in a document); opts.label: the aria-label. */
export function svgOf(layout, { id = 'disc', label = '' } = {}) {
  const { fills, frame: F } = layout, circle = `cx="${num(F.cx)}" cy="${num(F.cy)}" r="${num(F.Rpx)}"`;
  let body = '', elements = 0;
  for (const fl of fills) {
    const d = fl.paths.map((p) => pathText(p, fl.open)).join('');
    if (fl.stroke) body += `<path fill="none" stroke="${fl.stroke}" stroke-width="${num(fl.width)}"${fl.opacity < 1 ? ` stroke-opacity="${fl.opacity}"` : ''} d="${d}"/>\n`;
    else body += `<path fill="${fl.fill}"${fl.opacity !== undefined && fl.opacity < 1 ? ` fill-opacity="${fl.opacity}"` : ''} d="${d}"/>\n`;
    elements++;
  }
  let text = '';
  for (const q of layout.names || []) text += `<text x="${num(q.x)}" y="${num(q.y)}" text-anchor="middle">${esc(q.text)}</text>\n`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${F.width} ${F.height}" role="img" aria-label="${esc(label)}">\n`
    + `<defs><clipPath id="${id}"><circle ${circle}/></clipPath></defs>\n`
    + `<circle ${circle} fill="${F.ground}"/>\n<g clip-path="url(#${id})">\n${body}</g>\n<circle ${circle} fill="none" stroke="${F.rimInk}" stroke-width="1.2"/>\n`
    + (text ? `<g font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="600" fill="${F.ink}" stroke="${F.ground}" stroke-width="3" stroke-linejoin="round" paint-order="stroke">\n${text}</g>\n` : '')
    + '</svg>\n';
  return { svg, elements: elements + 3 + (text ? 1 : 0) };
}

// ---------------------------------------------------------------------------------------------------------------
// panels from a scene and a rule

/** A short stable name from text (for clip ids). */
function hashOf(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

/**
 * The base order: the classes that the answers fuse anywhere are one group; the groups in the order (bottom first)
 * that needs the fewest patches (every order for up to 8 groups; else by wins, then swaps of neighbours), ties
 * broken by the page's pile. -> { pile: [[k, ...], ...], patches (crossings against the order) }
 */
export function baseOrder(S, X, top, weigh = () => 1) {
  const ks = S.classes.map((c) => c.k), up = new Map(ks.map((k) => [k, k]));
  const find = (k) => { while (up.get(k) !== k) { up.set(k, up.get(up.get(k))); k = up.get(k); } return k; };
  X.forEach((x, q) => { if (top[q] === -1) { const a = find(S.lines[x.i].k), b = find(S.lines[x.j].k); if (a !== b) up.set(a, b); } });
  const roots = [...new Set(ks.map(find))], gid = new Map(roots.map((r, j) => [r, j])), n = roots.length;
  const W = Array.from({ length: n }, () => new Float64Array(n));
  X.forEach((x, q) => {
    if (top[q] < 0) return;
    const lo = top[q] === x.i ? x.j : x.i, A = gid.get(find(S.lines[top[q]].k)), B = gid.get(find(S.lines[lo].k));
    if (A !== B) W[A][B] += weigh(q);
  });
  // (the page's pile: where each group's first class stands, for ties)
  const pz = new Map();
  S.pile.forEach((g, z) => g.forEach((k) => pz.set(k, z)));
  const zOf = (j) => Math.min(...ks.filter((k) => gid.get(find(k)) === j).map((k) => (pz.has(k) ? pz.get(k) : 99)));
  const tie = Array.from({ length: n }, (_, j) => zOf(j));
  const cost = (ord) => { let s = 0; for (let a = 0; a < ord.length; a++) for (let b = a + 1; b < ord.length; b++) s += W[ord[a]][ord[b]]; return s; };
  const tieCost = (ord) => { let s = 0; for (let a = 0; a < ord.length; a++) for (let b = a + 1; b < ord.length; b++) if (tie[ord[a]] > tie[ord[b]]) s++; return s; };
  let best = Array.from({ length: n }, (_, j) => j).sort((a, b) => tie[a] - tie[b]), bc = cost(best), bt = tieCost(best);
  if (n <= 8) {
    const perm = (arr, l) => {
      if (l === arr.length) { const c = cost(arr); if (c < bc || (c === bc && tieCost(arr) < bt)) { best = arr.slice(); bc = c; bt = tieCost(arr); } return; }
      for (let i = l; i < arr.length; i++) { [arr[l], arr[i]] = [arr[i], arr[l]]; perm(arr, l + 1); [arr[l], arr[i]] = [arr[i], arr[l]]; }
    };
    perm(best.slice(), 0);
  } else {
    const wins = Array.from({ length: n }, (_, a) => { let s = 0; for (let b = 0; b < n; b++) s += W[a][b] - W[b][a]; return s; });
    best = best.slice().sort((a, b) => wins[a] - wins[b] || tie[a] - tie[b]); bc = cost(best);
    for (let more = true; more;) { more = false; for (let j = 0; j + 1 < n; j++) { const t = best.slice(); [t[j], t[j + 1]] = [t[j + 1], t[j]]; const c = cost(t); if (c < bc) { best = t; bc = c; more = true; } } }
  }
  return { pile: best.map((j) => ks.filter((k) => gid.get(find(k)) === j)), patches: bc };
}

/** The cone points' sizes by order (opts.cones 'order'): times the page's size. */
export const orderSize = (order) => Math.min(1.6, 0.55 + 0.15 * order);

/** 'auto' widths: never narrower than this (a band 5 units wide at the middle); narrowed by steps of 0.9 down to 0.45 of rules.mjs widthFor's width when the renderer leaves a loop of patches unresolved. */
export const HALF_MIN = 0.03, NARROW_STEP = 0.9, NARROW_MOST = 0.45;

/**
 * One panel: the scene's bands interlaced by a rule, in the look of SPEC section 5. -> { svg, facts, layout, X, answers }
 *   S      lib/engine.mjs sceneOf (its lines must reach where bands are 1 unit wide: R 4.3 does at 360 units)
 *   rule   lib/rules.mjs (where it says nothing, the page's pile: counted in facts.leftAsPile)
 *   opts.half     'auto' (default for a rule other than the pile): one half-width for every band, the widest in
 *                 0.085..0.11 with no inconsistent triple at rho <= 1.15 (rules.mjs widthFor), but never under
 *                 HALF_MIN (0.03: below it nothing could be seen; an inconsistent triple that no width resolves,
 *                 as three lines through one point, is then left to the renderer, which counts it unresolved);
 *                 and where the renderer leaves crossings unresolved for a loop of patches (round a face small
 *                 against the bands' reach, as 2345's hexagons under direction: every triple consistent, the
 *                 face's over-and-under cyclic) the width is narrowed by steps of 0.9, down to 0.45 of it, to the
 *                 first that leaves none (facts.halfAuto.narrowed says from what); 'scene': the scene's own (the
 *                 page's widths, for sceneOf's default); a number; (cls) -> half-width
 *   opts.gap      px at the middle (default GAP = 1.3; 0: none)
 *   opts.colours  Map / object k -> '#rrggbb' or (cls) -> colour (default: the page's)
 *   opts.cones    true (default: dots as the page draws them) | 'order' (also sized by order) | false
 *   opts.names    false (default) | true (every point feature, at its copy nearest the middle) | ['P', 'R']
 *   opts.centres  false | 'hidden' (engine.mjs hiddenCentres of the scene's crossings within 2.5, own: false: not
 *                 the group's own half turns, as at an order-2 cone point) | [p, ...]
 *   opts.tints    [{ lines: [i, j, k] (scene line indices), fill, opacity, above }]: the triangle of three lines
 *   opts.mirrors  true (default, as the page) | false: the scene's mirrors as thin lines
 *   opts.label    the aria-label (one sentence; default made from the scene and the rule)
 *   opts.id       the clip path's id (default from the address, rule and options)
 *   opts.size, weaveMin, bandMin, margin, markScale: as layoutWeave
 */
export function panel(S, rule, opts = {}) {
  const isPile = /^pile/.test(rule.name);
  const o = { half: isPile ? 'scene' : 'auto', gap: GAP, cones: true, names: false, centres: false, tints: [], mirrors: true, size: SIZE, ...opts };
  const notes = [];
  // the widths ('auto': the margin 1.15 on the drawn reach, 1.34 h + the gap's halo: rules.mjs widthFor)
  const Rpx = (DISC_SHARE * o.size) / 2, hGap = o.gap > 0 ? o.gap / (Rpx / 2) : 0;
  let half = o.half, auto = null;
  if (half === 'auto') {
    auto = widthFor(S, rule, { edge: RIM, plus: hGap }); half = auto.half;
    if (auto.belowLo) notes.push(`half-width ${auto.half.toFixed(4)}, under 0.085: an inconsistent triple has clearance ${auto.least.toFixed(4)} at width 1`);
    if (half < HALF_MIN) { notes.push(`drawn at ${HALF_MIN} all the same: narrower bands would not be seen; the crossings no width resolves are counted unresolved`); half = HALF_MIN; auto.floored = true; }
  }
  const byK = classesByK(S);
  // the colours and marks (the same at every width)
  const colours = new Map(S.classes.map((c) => [c.k, typeof o.colours === 'function' ? o.colours(c) : o.colours instanceof Map ? o.colours.get(c.k) || c.colour : o.colours && o.colours[c.k] ? o.colours[c.k] : c.colour]));
  const marks = { cones: [], centres: [], lines: [], names: [], tints: [] };
  if (o.cones) for (const q of S.cones) marks.cones.push({ p: q.p, r: o.cones === 'order' ? orderSize(q.order) : 1 });
  if (o.names) { const near = nearestCopies(S); for (const [letter, q] of Object.entries(near)) if (!q.cusp && (o.names === true || o.names.includes(letter))) marks.names.push({ p: q.p, text: letter }); }
  if (o.centres === 'hidden') marks.centres = hiddenCentres(S, crossingsOf(S.lines, 2.5)).filter((c) => !c.own).map((c) => c.p);
  else if (Array.isArray(o.centres)) marks.centres = o.centres;
  if (o.mirrors) marks.lines = S.mirrors.slice();
  for (const t of o.tints || []) {
    const [a, b, c] = t.lines.map((i) => S.lines[i].n), corners = [meet(a, b), meet(b, c), meet(c, a)];
    if (corners.some((p) => !p)) { notes.push('a tinted triple does not cross pairwise'); continue; }
    // (corner j to corner j + 1 runs along the line both lie on: b, then c, then a)
    marks.tints.push({ corners, lines: [b, c, a], fill: t.fill || '#ffd84d', opacity: t.opacity, above: !!t.above });
  }
  const lo = { size: o.size, gap: o.gap };
  for (const k of ['weaveMin', 'bandMin', 'margin', 'inset', 'minRoom', 'markScale']) if (o[k] !== undefined) lo[k] = o[k];
  /** The bands at a width, their crossings and answers, the base order and the picture. */
  const build = (half) => {
    const halfOf = typeof half === 'number' ? () => half : typeof half === 'function' ? (l) => half(byK.get(l.k)) : (l) => l.half;
    const lines = S.lines.map((l) => ({ ...l, half: halfOf(l) }));
    const S2 = { ...S, lines };
    const X = crossingsOf(lines), ans = answersOf(S2, rule, X);
    const pxAt = (q) => (2 * Math.min(lines[X[q].i].half, lines[X[q].j].half) * Rpx) / (1 + X[q].p[2]);
    const order = baseOrder(S2, X, ans.top, (q) => (pxAt(q) >= (o.weaveMin || 2.5) ? 1 : 0.001));
    // (fused crossings are given to nobody: their bands are one group)
    const crossings = [], given = [];
    X.forEach((x, q) => { if (ans.top[q] >= 0) { crossings.push({ i: x.i, j: x.j, over: ans.top[q] }); given.push(q); } });
    const layout = layoutWeave({ lines, colors: colours, pile: order.pile }, crossings, marks, lo);
    return { half, halfOf, lines, S2, X, ans, order, given, layout };
  };
  let B = build(half);
  const loops = (b) => b.layout.stats.unresolved.filter((u) => u.why === 'cycle').length;
  if (auto && loops(B) > 0) {
    // (a loop of patches round a small face: narrower bands leave the face room)
    const from = half, was = B.layout.stats.unresolved.length;
    for (let h = half * NARROW_STEP; h >= Math.max(HALF_MIN, NARROW_MOST * from) - 1e-12; h *= NARROW_STEP) {
      const T = build(h);
      if (loops(T) === 0) { B = T; half = h; auto.narrowed = { from: +from.toFixed(4), unresolved: was }; notes.push(`narrowed from ${from.toFixed(4)}: at that width ${was} crossing${was === 1 ? ' was' : 's were'} left unresolved by a loop of patches round a small face`); break; }
    }
    if (!auto.narrowed) notes.push(`${was} crossing${was === 1 ? '' : 's'} left unresolved by a loop of patches (three bands in a cycle over one place, or round a small face): no width down to ${Math.max(HALF_MIN, NARROW_MOST * from).toFixed(4)} resolves ${was === 1 ? 'it' : 'them'}`);
  }
  const { halfOf, lines, S2, X, ans, order, given, layout } = B;
  const hmax = Math.max(...lines.map((l) => l.half));
  if (Math.acosh(Math.max(1, hmax * Rpx - 1)) > S.R - 0.1) notes.push(`the scene's radius ${S.R} may not list every line whose crossings are woven (R ${Math.acosh(Math.max(1, hmax * Rpx - 1)).toFixed(2)} wanted)`);
  const label = o.label || defaultLabel(S, rule, half, o);
  const id = o.id || 'w' + hashOf(S.address + rule.name + JSON.stringify([half, o.gap, o.cones, o.names, o.size]));
  const { svg, elements } = svgOf(layout, { id, label });
  // the facts
  const status = new Map(given.map((q, t) => [q, layout.status[t]]));
  let cr = 0, fused = 0, asPile = 0, woven = 0;
  X.forEach((x, q) => {
    if (!layout.drawn[x.i] || !layout.drawn[x.j]) return;
    cr++;
    if (!ans.asked[q]) asPile++;
    else if (ans.top[q] < 0) fused++;
    else if (status.get(q) === 'woven') woven++;
  });
  const st = layout.stats, unresolvedWhy = {};
  for (const u of st.unresolved) unresolvedWhy[u.why] = (unresolvedWhy[u.why] || 0) + 1;
  const inX = X.map((x, q) => q).filter((q) => X[q].p[2] <= Math.cosh(S.R - 0.3));
  const Xin = inX.map((q) => X[q]), topIn = Int32Array.from(inX.map((q) => ans.top[q]));
  const defects = alternationDefects(lines, Xin, topIn), contra = contradictionsOf(S2, topIn, Xin, { rhoMax: 1.5 });
  const unresolved = st.unresolved.length;
  const facts = {
    sig: S.sig, state: S.state, address: S.address, rule: rule.name, ruleWords: rule.words,
    half: typeof half === 'number' ? +half.toFixed(4) : half === 'scene' ? 'scene' : 'by class', halfAuto: auto ? { least: Number.isFinite(auto.least) ? +auto.least.toFixed(4) : null, belowLo: auto.belowLo, floored: !!auto.floored, narrowed: auto.narrowed || null } : null,
    gap: o.gap,
    classes: S.classes.map((c) => ({ k: c.k, len: +c.len.toFixed(4), type: c.type, typeName: c.typeName, colour: colours.get(c.k), colourName: colourName(colours.get(c.k)), half: +halfOf({ k: c.k, half: c.half }).toFixed(4), lines: c.lines })),
    base: order.pile, bands: st.bands, leftOut: st.leftOut,
    crossings: cr, woven, fused, leftAsPile: asPile, nearRim: st.nearRim, unresolved, unresolvedWhy,
    patched: st.patched, forced: st.forced, agree: st.agree,
    defects: { bad: defects.bad, pairs: defects.pairs },
    contradictions: { least: Number.isFinite(contra.least) ? +contra.least.toFixed(4) : null, within: contra.within, near: contra.near },
    elements, bytes: bytesOf(svg), note: notes.join('; '),
  };
  return { svg, facts, layout, X, answers: ans, lines };
}
function defaultLabel(S, rule, half, o) {
  const n = S.classes.length, cl = n === 1 ? 'one class' : `${n} classes`;
  const w = typeof half === 'number' ? `, bands of half-width ${half.toFixed(3)}` : '';
  return `${S.sig}: the lines of ${cl} as bands in the Poincaré disc, ${rule.words}${w}${o.gap > 0 && !/^pile/.test(rule.name) ? ', each band cut where it passes under another' : ''}.`;
}

/** The page's own picture: the page's pile and the scene's widths (the page's), no gap. Options as panel. */
export function panelPile(S, opts = {}) {
  return panel(S, pile(), { half: 'scene', gap: 0, label: `${S.sig}: the bands of the Fenchel–Nielsen page's Weave, piled as the page piles them, one colour a layer.`, ...opts });
}
