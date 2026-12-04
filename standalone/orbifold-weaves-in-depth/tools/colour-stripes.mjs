// tools/colour-stripes.mjs — lib/draw.mjs's layoutWeave with STRIPED bands and coloured marks, for the fig-colour panels.
//
//   const { svg, facts, layout } = stripedPanel(S, rule, { styleOf, dots, names, ...panel options })
//
// lib/draw.mjs paints a band's body in one colour, and its helpers (meetOf, corner, rangeOver, patchOn) are not
// exported, so this file copies layoutWeave (lib/draw.mjs at the time of writing) and changes only how a band is painted:
//   - a band's body is cut along its length into stripes, styleOf(line, i) -> { key, edge, stripes: [{ lo, hi,
//     colour }] }, lo and hi signed fractions of the half-width (-1..1, + on the side <n, x> > 0); one stripe from -1 to
//     1 is the page's plain band. Each stripe is a lune between two equidistant curves, cut where the patches' sides
//     begin and end, and a patch of an upper band is striped as the band is (a stripe's patch has its middle point at
//     the stripe's middle offset, not at the line, so that the arc along the lower band's side runs the short way);
//   - the dark edge of a band is style.edge (one colour per band), not the page's mix of the band's colour;
//   - cone dots may have their own fill, ringed in ink; names may have their own fill (written by stripedPanel).
// What is NOT changed: the widths, the crossings, the base order, which crossings are patched and the patches' extent,
// the halos of the gap. stripedPanel takes all of these from lib/draw.mjs panel(S, rule, opts) and lays out the very
// same crossings in the very same base order, so its stats must equal panel's (checked: facts.sameAsPanel).

import { panel, svgOf, bytesOf, GROUND, INK, RIM, DISC_SHARE, SIZE, GAP } from '../lib/draw.mjs';
import { nearestCopies } from '../lib/engine.mjs';

const FLAT = 2e-4, SIN_MIN = 0.08;
const mdot = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2];
const mcross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], -(u[0] * v[1] - u[1] * v[0])];

// (copied from lib/draw.mjs: render-svg.mjs's exact helpers)
function meetOf(a, b) {
  const g = mdot(a, b), D = 1 - g * g;
  if (!(D > 1e-12)) return null;
  const q = mcross(a, b), k = (q[2] < 0 ? -1 : 1) / Math.sqrt(D);
  return { c: [q[0] * k, q[1] * k, q[2] * k], g, D };
}
function corner(c, a, b, g, D, A, B) {
  const y = (A - g * B) / D, z = (B - g * A) / D, x = Math.sqrt(1 + (A * A + B * B - 2 * g * A * B) / D);
  return [x * c[0] + y * a[0] + z * b[0], x * c[1] + y * a[1] + z * b[1], x * c[2] + y * a[2] + z * b[2]];
}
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
 * lib/draw.mjs layoutWeave with striped bands. scene { lines: [{ n, k, half }], pile, styleOf(i) -> { key, edge,
 * stripes } }; crossings [{ i, j, over }]; marks { cones: [{ p, r?, fill? }], lines: [n], names: [{ p, text, fill? }] }.
 */
export function layoutStriped(scene, crossings = [], marks = {}, opts = {}) {
  const o = { size: SIZE, weaveMin: 2.5, margin: 1, inset: 1, minRoom: 0.3, bandMin: 1, markScale: 1, gap: 0, fine: 6, ...opts };
  const width = o.size, height = o.size, cx = width / 2, cy = height / 2, Rpx = (DISC_SHARE * Math.min(width, height)) / 2;
  const hGap = o.gap > 0 ? o.gap / (Rpx / 2) : 0;
  const SX = (p) => cx + (Rpx * p[0]) / (1 + p[2]), SY = (p) => cy - (Rpx * p[1]) / (1 + p[2]), S = (p) => [SX(p), SY(p)];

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
    const style = scene.styleOf(i);
    bands.push({ id: bands.length, line: i, n: l.n, k: l.k, half, rim: RIM * half, sh: Math.sinh(half), sr: Math.sinh(RIM * half), ext: RIM * half + hGap, layer: layerOf.get(l.k), color: style.key, style });
  });
  const N = bands.length;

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
  /** A stripe's patch: patchOn's plain case, its sides along the lower band's offsets passing through the stripe's middle offset. */
  const patchStripe = (G, nL, Ep, Em, b, [tp, tm]) => {
    const nU = Ep.n, mid = (Ep.s + Em.s) / 2, K = (A, B) => S(corner(G.c, nU, nL, G.g, G.D, A, B)), out = { P: [], M: [], circ: [] };
    const side = (P, M, circ) => { out.P.push(P); out.M.push(M); out.circ.push(circ); };
    side(edgeAt(Ep, tp[1]), K(mid, b), circleOf(nL, b));
    run(Em, tm[1], tm[0], out);
    side(edgeAt(Em, tm[0]), K(mid, -b), circleOf(nL, -b));
    run(Ep, tp[0], tp[1], out);
    return loop(out.P, out.M, out.circ);
  };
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
  const stats = { bands: N, leftOut, groups: 0, crossings: 0, agree: 0, patched: 0, forced: 0, nearRim: 0, unresolved: [], levels: 0, passes: 0, gap: o.gap, haloDistance: hGap, stripes: 0 };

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

  // ---- the patches (unchanged from lib/draw.mjs)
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
    const giveUp = (P, why, loopOf = null) => { P.x.woven = false; stats.unresolved.push({ i: bands[P.x.U].line, j: bands[P.x.L].line, why, ...(loopOf ? { loop: loopOf } : {}) }); given++; };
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

  // ---- edges and stripe boundaries, cut where the patches' sides begin and end
  for (const b of bands) {
    const span = spanOf(b.n);
    b.span = span;
    b.edge = [edgeOfLine(b.n, b.sr, span), edgeOfLine(b.n, -b.sr, span)];
    const fr = [...new Set([-1, 1, ...b.style.stripes.flatMap((s) => [s.lo, s.hi])])].sort((u, v) => u - v);
    b.fr = fr;
    b.bounds = fr.map((f) => edgeOfLine(b.n, f === 1 ? b.sh : f === -1 ? -b.sh : Math.sinh(f * b.half), span));
    b.stripeAt = b.style.stripes.map((s) => ({ colour: s.colour, hi: fr.indexOf(s.hi), lo: fr.indexOf(s.lo) }));
    stats.stripes += b.stripeAt.length;
  }
  for (const P of patches) {
    const U = bands[P.x.U], L = bands[P.x.L], sc = Rpx / (1 + P.x.G.c[2]);
    P.dEnd = hGap > 0 ? Math.min(L.ext + 0.5 / sc, Math.max(L.ext, P.wr)) : L.ext;
    P.simple = (2 * Math.min(U.half, L.half) * sc) < o.fine;
    P.dark = sidesOf(P.x.G, U.n, L.n, U.edge[0], U.edge[1], Math.sinh(P.dEnd));
    P.cutsAt = U.bounds.map((E) => sidesOf(P.x.G, U.n, L.n, E, E, Math.sinh(P.wb))[0]);
    U.edge.forEach((E, j) => E.cuts.push(...P.dark[j]));
    U.bounds.forEach((E, j) => E.cuts.push(...P.cutsAt[j]));
  }
  for (const b of bands) for (const E of [...b.edge, ...b.bounds]) E.cuts = E.cuts.sort((u, v) => u - v).filter((t, j, all) => !j || t - all[j - 1] > 1e-9);

  // ---- the base order: group by group, the halos (gap), the dark edges, the stripes
  const groups = new Map();
  for (const b of bands) { let g = groups.get(b.layer); if (!g) groups.set(b.layer, g = new Map()); let c = g.get(b.color); if (!c) g.set(b.color, c = []); c.push(b); }
  const bandsMeet = (a, b) => Math.abs(mdot(a.n, b.n)) < Math.cosh(a.rim + b.rim);
  const halosMeet = (a, b) => Math.abs(mdot(a.n, b.n)) < Math.cosh(a.ext + b.ext);
  for (const layer of [...groups.keys()].sort((a, b) => a - b)) {
    const parts = [];
    for (const [color, list] of groups.get(layer)) for (const part of apartLists(list, bandsMeet)) parts.push({ color, part });
    if (hGap > 0) {
      const lower = bands.filter((c) => c.layer < layer), list = [];
      for (const [, l] of groups.get(layer)) for (const b of l) if (2 * b.half * Rpx >= o.weaveMin * (1 + Math.sqrt(1 + b.n[2] * b.n[2])) && lower.some((c) => Math.abs(mdot(b.n, c.n)) < Math.cosh(b.ext + c.rim))) list.push(b);
      for (const part of apartLists(list, halosMeet)) fills.push({ role: 'halo', fill: GROUND, lines: part.map((b) => b.line), paths: part.map((b) => lune(edgeOfLine(b.n, Math.sinh(b.ext), b.span), edgeOfLine(b.n, -Math.sinh(b.ext), b.span))) });
    }
    for (const { part } of parts) fills.push({ role: 'edge', fill: part[0].style.edge, lines: part.map((b) => b.line), paths: part.map((b) => lune(b.edge[0], b.edge[1])) });
    // (the stripes of one colour in this group: one fill, its pieces kept apart as the bands are)
    const byColour = new Map();
    for (const { part } of parts) for (const b of part) for (const s of b.stripeAt) { let l = byColour.get(s.colour); if (!l) byColour.set(s.colour, l = []); l.push({ b, s }); }
    for (const [colour, list] of byColour) for (const piece of apartLists(list, (u, v) => u.b !== v.b && bandsMeet(u.b, v.b))) fills.push({ role: 'band', fill: colour, lines: piece.map((q) => q.b.line), paths: piece.map((q) => lune(q.b.bounds[q.s.hi], q.b.bounds[q.s.lo])) });
    stats.groups++;
  }

  // ---- the patches, from the highest down; one height, one style: halos, edges, then each stripe
  const batches = new Map();
  for (const P of patches) {
    const U = bands[P.x.U], L = bands[P.x.L], G = P.x.G;
    if (P.forced) stats.forced++; else stats.patched++;
    const id = String(1e6 - P.height).padStart(8, '0') + U.color;
    let b = batches.get(id);
    if (!b) batches.set(id, b = { style: U.style, list: [] });
    const narrow = U.rim - (Math.max(0.01, o.inset) * (1 + G.c[2])) / Rpx;
    const edge = patchOn(G, L.n, U.edge[0], U.edge[1], Math.sinh(P.dEnd), P.dark, narrow > 0 && !P.simple ? Math.sinh(narrow) : 0, Math.sinh(P.wr));
    const stripes = U.stripeAt.map((s) => patchStripe(G, L.n, U.bounds[s.hi], U.bounds[s.lo], Math.sinh(P.wb), [P.cutsAt[s.hi], P.cutsAt[s.lo]]));
    const halo = hGap > 0 ? quad(G, U.n, L.n, Math.sinh(U.rim + hGap), Math.sinh(L.ext)) : null;
    let box = boxOf(edge, halo ? boxOf(halo) : undefined);
    for (const s of stripes) box = boxOf(s, box);
    b.list.push({ edge, stripes, halo, box: [box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1] });
    if (P.height + 1 > stats.levels) stats.levels = P.height + 1;
  }
  const boxesMeet = (p, q) => p.box[0] < q.box[2] && q.box[0] < p.box[2] && p.box[1] < q.box[3] && q.box[1] < p.box[3];
  for (const id of [...batches.keys()].sort()) {
    const b = batches.get(id), parts = apartLists(b.list, boxesMeet);
    if (hGap > 0) for (const part of parts) fills.push({ role: 'patch-halo', fill: GROUND, paths: part.map((q) => q.halo) });
    for (const part of parts) fills.push({ role: 'patch-edge', fill: b.style.edge, paths: part.map((q) => q.edge) });
    for (const part of parts) b.style.stripes.forEach((s, j) => fills.push({ role: 'patch-band', fill: s.colour, paths: part.map((q) => q.stripes[j]) }));
  }

  // ---- over the bands: thin lines, dots (by fill, ringed in ink when coloured), names
  const ring = (x, y, r) => [['M', x + r, y], ['A', r, 1, 1, x - r, y, x, y], ['A', r, 1, 1, x + r, y, x, y]];
  const dotAt = (p) => o.markScale * Math.max(0.7, Math.min(4.2, (0.045 * Rpx) / (1 + p[2])));
  const thin = [], byFill = new Map(), rings = [], names = [];
  for (const n of marks.lines || []) { const E = edgeOfLine(n, 0); thin.push([['M', E.ends[0][0], E.ends[0][1]], arc(E.ends[0], E.ends[1], edgeAt(E, 0), E.circ)]); }
  for (const q of marks.cones || []) {
    if (dotAt(q.p) < 0.9) continue;
    const r = dotAt(q.p) * (q.r || 1), f = q.fill || INK;
    let l = byFill.get(f); if (!l) byFill.set(f, l = []); l.push(ring(SX(q.p), SY(q.p), r));
    if (q.fill) rings.push(ring(SX(q.p), SY(q.p), r));
  }
  if (thin.length) fills.push({ role: 'lines', stroke: '#465468', opacity: 0.75, width: 1.3 * o.markScale, open: true, paths: thin });
  for (const [f, paths] of byFill) fills.push({ role: 'cones', fill: f, paths });
  if (rings.length) fills.push({ role: 'cone-rings', stroke: INK, width: 0.8, paths: rings });
  for (const q of marks.names || []) {
    const x = SX(q.p), y = SY(q.p), r = dotAt(q.p) * (q.r || 1), dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy), ux = d > 1 ? dx / d : 0.6, uy = d > 1 ? dy / d : -0.8;
    names.push({ x: x + ux * (r + 8), y: y + uy * (r + 8) + 5, text: q.text, fill: q.fill });
  }
  const status = givenAs.map((y) => (!y ? null : y.woven ? 'woven' : y.near ? 'nearRim' : 'unresolved'));
  const drawn = scene.lines.map((l, i) => at[i] >= 0);
  return { fills, names, frame: { width, height, cx, cy, Rpx, ground: GROUND, rimInk: '#7d8a87', ink: INK }, stats, status, drawn, hGap };
}

/** Names in their own fills: lib/draw.mjs svgOf writes every name in the ink of its group; a name with a fill gets it. */
function colourNames(svg, names) {
  let j = 0;
  return svg.replace(/<text ([^>]*)>([^<]*)<\/text>/g, (m, attrs, text) => {
    const q = names[j++];
    return q && q.fill ? `<text ${attrs} fill="${q.fill}">${text}</text>` : m;
  });
}

/**
 * A striped panel: lib/draw.mjs panel(S, rule, rest) for the widths, answers, base order and facts, laid out again with
 * stripes. opts.styleOf(line, i, cls) -> { key, edge, stripes }; opts.dots: (cone) -> { fill?, r? } | null (no dot);
 * opts.names: [{ letter, fill }] drawn at each feature's copy nearest the middle.
 */
export function stripedPanel(S, rule, opts = {}) {
  const { styleOf, dots = null, names = [], ...rest } = opts;
  const base = panel(S, rule, { ...rest, names: false });
  const { X, answers, lines, facts } = base;
  const crossings = [];
  X.forEach((x, q) => { if (answers.top[q] >= 0) crossings.push({ i: x.i, j: x.j, over: answers.top[q] }); });
  const byK = new Map(S.classes.map((c) => [c.k, c]));
  const marks = { cones: [], lines: rest.mirrors === false ? [] : S.mirrors.slice(), names: [] };
  if (rest.cones !== false) for (const q of S.cones) { const d = dots ? dots(q) : {}; if (d) marks.cones.push({ p: q.p, r: d.r || 1, fill: d.fill }); }
  const near = nearestCopies(S);
  for (const nm of names) { const q = near[nm.letter]; if (q && !q.cusp) marks.names.push({ p: q.p, text: nm.letter, fill: nm.fill, r: dots && dots(q) ? dots(q).r || 1 : 1 }); }
  const lo = { size: rest.size || SIZE, gap: rest.gap === undefined ? GAP : rest.gap };
  for (const k of ['weaveMin', 'bandMin', 'margin', 'inset', 'minRoom']) if (rest[k] !== undefined) lo[k] = rest[k];
  const layout = layoutStriped({ lines, pile: facts.base, styleOf: (i) => styleOf(lines[i], i, byK.get(lines[i].k)) }, crossings, marks, lo);
  const label = rest.label;
  const id = rest.id || 'striped';
  let { svg, elements } = svgOf(layout, { id, label });
  svg = colourNames(svg, layout.names);
  const a = base.layout.stats, b = layout.stats;
  const same = ['bands', 'leftOut', 'groups', 'crossings', 'agree', 'patched', 'forced', 'nearRim', 'levels'].every((k) => a[k] === b[k]) && a.unresolved.length === b.unresolved.length;
  return { svg, layout, base, facts: { ...facts, elements, bytes: bytesOf(svg), stripes: b.stripes, sameAsPanel: same, panelStats: { bands: a.bands, crossings: a.crossings, patched: a.patched, forced: a.forced, agree: a.agree, nearRim: a.nearRim, unresolved: a.unresolved.length }, stripedStats: { bands: b.bands, crossings: b.crossings, patched: b.patched, forced: b.forced, agree: b.agree, nearRim: b.nearRim, unresolved: b.unresolved.length } } };
}

/**
 * Points to read a panel back at (for a check in a browser): at every crossing drawn woven, a point inside both bands,
 * in a stripe of the upper band and a stripe of the lower band of other colours, clear of every other band's drawn
 * reach, of the dots and of the names, with the colour the upper band must show there. r: { X, answers, lines,
 * layout } of lib/draw.mjs panel or of stripedPanel (its base for X, answers and lines); stripesOf(i) -> [{ lo, hi,
 * colour }] of scene line i; cones: [p]. -> { samples: [{ at: [x, y], want, not }], tally }
 */
export function samplesOf(r, stripesOf, cones = [], { gap = GAP, size = SIZE } = {}) {
  const src = r.base || r, { X, answers, lines } = src, layout = r.layout;
  const Rpx = (DISC_SHARE * size) / 2, hGap = gap > 0 ? gap / (Rpx / 2) : 0, cx = size / 2, cy = size / 2;
  const unit = (p) => Rpx / (1 + p[2]), px = (p) => [cx + (Rpx * p[0]) / (1 + p[2]), cy - (Rpx * p[1]) / (1 + p[2])];
  const given = [];
  X.forEach((x, q) => { if (answers.top[q] >= 0) given.push(q); });
  const conePx = cones.map(px), names = (layout.names || []).map((q) => [q.x, q.y - 5]);
  const clear = (y, skip) => {
    const u = unit(y), [a, b] = px(y);
    for (let i = 0; i < lines.length; i++) if (!skip.includes(i) && layout.drawn[i] && Math.abs(Math.asinh(mdot(lines[i].n, y))) < RIM * lines[i].half + hGap + 1.5 / u) return false;
    return conePx.every(([c, d]) => Math.hypot(a - c, b - d) > 9) && names.every(([c, d]) => Math.hypot(a - c, b - d) > 14);
  };
  const samples = [], tally = { woven: 0, read: 0, covered: 0, same: 0 };
  given.forEach((q, t) => {
    if (layout.status[t] !== 'woven') return;
    tally.woven++;
    const x = X[q], U = answers.top[q], L = U === x.i ? x.j : x.i, nU = lines[U].n, nL = lines[L].n, c = x.p, u0 = unit(c);
    const g = mdot(nU, nL), D = 1 - g * g;
    const at = (A, B) => { const y = (A - g * B) / D, z = (B - g * A) / D, w = Math.sqrt(1 + (A * A + B * B - 2 * g * A * B) / D); return [0, 1, 2].map((k) => w * c[k] + y * nU[k] + z * nL[k]); };
    // (a 5 x 5 grid in each pair of stripes of other colours, 1 px inside the stripes' sides, nearest the crossing first)
    const cands = [], hU = lines[U].half, hL = lines[L].half, m = 1 / u0;
    let other = false;
    for (const sU of stripesOf(U)) for (const sL of stripesOf(L)) {
      if (sU.colour.toLowerCase() === sL.colour.toLowerCase()) continue;
      other = true;
      const rU = ((sU.hi - sU.lo) / 2) * hU - m, rL = ((sL.hi - sL.lo) / 2) * hL - m;
      if (rU < 0.2 * m || rL < 0.2 * m) continue;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) cands.push({ dU: ((sU.lo + sU.hi) / 2) * hU + (a / 2) * rU, dL: ((sL.lo + sL.hi) / 2) * hL + (b / 2) * rL, want: sU.colour, not: sL.colour });
    }
    if (!other) { tally.same++; return; }
    cands.sort((a, b) => Math.hypot(a.dU, a.dL) - Math.hypot(b.dU, b.dL));
    for (const cd of cands) {
      const y = at(Math.sinh(cd.dU), Math.sinh(cd.dL));
      if (!clear(y, [U, L])) continue;
      samples.push({ at: px(y), want: cd.want, not: cd.not, U, L });
      tally.read++;
      return;
    }
    tally.covered++;
  });
  return { samples, tally };
}
