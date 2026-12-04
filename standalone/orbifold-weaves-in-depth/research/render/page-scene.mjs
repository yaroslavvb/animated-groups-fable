// page-scene.mjs — the Weave of the Fenchel–Nielsen page for one surface and one state, as data for render-svg.mjs.
//
// Everything here is asked of the page's own modules, unchanged (through the recipe, weavelab.mjs): the classes and
// their lines (weave.js), each band's width (bandOf and the page's own narrowing on small surfaces), each class's
// colour and the order of the pile (weaving.js groupsOf, with the options page.js gives it), and the copies of the
// cone points (pattern.js scene). Nothing is drawn here.
//
//   const m = generic('2345', 1)                 the surface cut into pants, its Lengths and Twists moved off the
//                                                symmetric default (the recipe's dbg2.mjs, seeded)
//   centredOn(m, p)                              the picture slid so that its point p stands in the middle
//   const P = pageScene(m, { Rpx: 282 })         what the page would draw in a disc of that radius (css px)
//     P.classes   [{ k, key, len, color, half, mirror, cut, simple, part, rank }]  the classes in sight, by length
//     P.lines     [{ n, k, half }]               every line of them within the page's sight of the middle
//     P.pile      [[k, ...], ...]                the page's pile, bottom first: one group a colour
//     P.cones     [{ p, f, order }]              copies of the cone points (hyperboloid points)
//     P.mirrors   [n, ...]                       the mirror lines the page draws thin over every print
//     P.state     the address of the state (model.js encode); P.address: the same with where the picture stands (&v=)

import path from 'node:path';
import { modelOf, weave, linesOf, bandOf, crossingsOf } from './weavelab.mjs';

// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
const REPO = process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
const { featuresOf, piecesOf, doCut, setLen, setTw, refresh, encode, pan, settle, viewToken } = await import(path.join(FN, 'model.js'));
const { groupsOf, partOf, rankOf, PARTS, PLAIN } = await import(path.join(FN, 'weaving.js'));
const { scene } = await import(path.join(FN, 'pattern.js'));

export { PARTS, PLAIN, encode, modelOf };

/** page.js: WEAVE, WEAVE_LOOSE, WEAVE_NARROW; disc.js: BAND_MIN, the disc's share of its pane, how far a scene is asked for. */
const WEAVE = { W0: 0.055 }, WEAVE_LOOSE = { simple: false, CUT: 1.4, FADE0: 1.15 }, WEAVE_NARROW = 0.032, BAND_MIN = 0.6;
const discRadius = (Rpx) => Math.min(6.6, 2 * Math.atanh(Math.max(0.5, 1 - 3.2 / Rpx)));
const sightOf = (half, Rpx) => Math.acosh(Math.max(1.01, (2 * half * Rpx) / BAND_MIN - 1));

/**
 * A surface at a generic state: cut into pairs of pants (the first two ends of every piece that can still be cut),
 * then every Length scaled by up to a quarter either way and every Twist set within 0.35 of none, from a seeded
 * generator (the recipe's dbg2.mjs). seed 0: the page's default state, cut the same way.
 */
export function generic(sig, seed = 1) {
  let s = (seed * 2654435761) % 4294967296;
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const m = modelOf(sig);
  for (let k = 0; k < 8; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; doCut(m, open.ends[0], open.ends[1]); }
  if (seed) {
    for (const [id, cut] of Object.entries(m.st.cuts)) {
      if (cut.arc !== undefined) continue;
      setLen(m, id, Math.min(4.2, Math.max(1, cut.len * (1 + (rnd() - 0.5) * 0.5))), true);
      if (cut.mir === undefined) setTw(m, id, (rnd() - 0.5) * 0.7, true);
    }
    refresh(m);
  }
  return m;
}

/** Slide the picture so that its point p (of the hyperboloid) comes to the middle, as a drag on the page does (model.js pan, settle). */
export function centredOn(m, p) { pan(m, [p[0] / (1 + p[2]), p[1] / (1 + p[2])], [0, 0]); settle(m); return m; }

/**
 * What the page's Weave shows of the model m in a disc of radius Rpx css pixels.
 *   opts.R     how far from the middle lines are listed (default: the page's own rule, as far as a band is 0.6 px wide)
 *   opts.keep  (class, k) -> false to leave a class out (the page shows them all)
 */
export function pageScene(m, { Rpx = 282, R = null, keep = null } = {}) {
  if (m.kind !== 'H') throw new Error('flat: the page draws 2222 in the plane');
  let W = weave(m, null, WEAVE), loose = false;
  if (!(W.lmin > 0)) { const all = weave(m, null, { ...WEAVE, ...WEAVE_LOOSE }); if (all.lmin > 0) { W = all; loose = true; } }
  if (!(W.lmin > 0)) throw new Error('no class to show');
  const wide = Math.min(1, (WEAVE_NARROW * W.lmin) / W.W0);
  const sight = R === null ? Math.min(discRadius(Rpx), sightOf(W.W0 * wide, Rpx)) : R;
  const raw = scene(m, Math.max(sight, discRadius(Rpx)));
  let lines = linesOf(m, W, raw.tiles, sight);
  const feats = featuresOf(m), pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp');
  const pointAt = new Map(pointy.map((x, j) => [x.i, j])), featAt = new Map(feats.map((x) => [x.key, x]));
  const lim = Math.cosh(sight - 0.05), pts = [], wit = [];
  for (const c of raw.cones) { const j = pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const c of raw.cusps || []) { const j = pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  const through = (c) => {
    if (!c.word) return 0;
    let bits = 0, n = null;
    for (const [id, q] of Object.entries(m.st.cuts)) if (q.o !== undefined) { n = n || crossingsOf(m, c); if ((n[id] || 0) & 1) bits |= 1 << q.o; }
    return bits;
  };
  const memo = new Map();
  // (page.js weaveOf: the same call, less what belongs to a moving picture: grow, lit)
  const groups = groupsOf(W, lines, bandOf, pts, pointAt.size, memo, {
    colors: pointy.map((x) => x.color), loose, through,
    plain: (c) => c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined,
    own: (c) => { const q = c.cut !== undefined ? m.st.cuts[c.cut] : null, x = q && q.open ? featAt.get('c' + c.cut) : null; return x ? x.color : null; },
    wit, grow: wide < 1 ? () => wide : null,
  });
  const classes = [];
  W.classes.forEach((c, k) => {
    const half = bandOf(W, k).half * wide;
    if (!(half > 0) || (keep && !keep(c, k))) return;
    const part = loose ? null : partOf(lines, k, pts, pointAt.size, wit);
    classes.push({ k, key: c.key, len: c.len, color: memo.get(c.key) || PLAIN, half, mirror: !!c.mirror, cut: c.cut, simple: c.simple !== false, part, rank: part ? rankOf(part, pointAt.size) : null });
  });
  const shown = new Map(classes.map((c) => [c.k, c]));
  lines = lines.filter((l) => shown.has(l.k)).map((l) => ({ n: l.n, k: l.k, half: shown.get(l.k).half }));
  // the pile: the page's groups, bottom first; a group is a colour, here as the classes of that colour
  const pile = groups.filter((g) => !g.on).map((g) => classes.filter((c) => c.color === g.color).map((c) => c.k)).filter((g) => g.length);
  const orders = m.st.orders;
  const cones = raw.cones.map((c) => ({ p: c.p, f: c.f, order: orders[c.f] }));
  const mirrors = (raw.lines || []).filter((l) => l.mirror).map((l) => l.n);
  return { m, W, loose, wide, sight, Rpx, classes, lines, pile, cones, mirrors, state: encode(m), address: encode(m) + '&v=' + viewToken(m) };
}
