// lib/rules.mjs — interlacing rules (SPEC section 4): which of two bands is on top where their lines cross, and
// whether a rule can be laid in space (consistency of three bands, with their clearance).
//
// A rule is a function (scene, crossing) -> answer, where the scene is lib/engine.mjs sceneOf's and the crossing is
// one of lib/geometry.mjs crossingsOf(scene.lines, ...): { i, j, p } (i, j index scene.lines). The answer is
//   { over: i }      the band of line i is on top (i is x.i or x.j)
//   { fused: true }  the two bands are one fill there (they run into one another, as bands of one colour on the page)
//   { undefined: true, why }   the rule says nothing here (drawings fall back to the page's pile, and count it)
// Each rule also carries name (a short text: 'cycle(+1)'), needs (what it asks of the scene, in words), applies(S) ->
// { ok, why } and words (a phrase for a picture's description).
//
//   pile(order)                     groups of classes bottom first (default: the page's, scene.pile); one group fused
//   cycle(sign)                     four point features: type 0 over 1, 1 over 2, 2 over 0 (sign +1); one type fused
//   direction(sign, fuseSameType)   P-sides on the left: i over j iff (t_i, t_j) is positively oriented (sign +1)
//   alternating(base, sign)         the checkerboard rule
//   clothAndBinder(binderType, top, sign)
//   tiers(size)                     tiers by rising length, alternating within, the shorter tiers over
//   wovenPair()                     the two shortest classes that cross alternate; the rest the page's pile, under them
//
//   answersOf(S, rule, X)           the answers at every crossing, the pile where the rule says nothing
//   consistent(...)                 can three bands with these answers be laid in space?
//   contradictionsOf(S, top, X)     the inconsistent triples, with their clearance (exact)
//   widthFor(S, rule)               the widest equal half-width (0.085 to 0.11) with no inconsistent triple at rho <= 1.15
//   leaves(S, i, j, p)              whether line i, run with its P-side on its left, leaves the P-side of line j at p

import { alternateAt, basePoint, side, det3, tangentAt, triplesOf, crossingsOf, alternationDefects } from './geometry.mjs';

export const FUSED = Object.freeze({ fused: true });
const und = (why) => ({ undefined: true, why });
const sgn = (s) => (s < 0 ? '-1' : '+1');

/** The scene's classes by k (cached). */
const byKCache = new WeakMap();
export function classesByK(S) {
  let m = byKCache.get(S);
  if (!m) { m = new Map(S.classes.map((c) => [c.k, c])); byKCache.set(S, m); }
  return m;
}
const clsOf = (S, i) => classesByK(S).get(S.lines[i].k);

/** Make a rule: at (S, x) -> answer, with its name, needs, applies and words. */
function rule(name, needs, applies, words, at) {
  const f = (S, x) => at(S, x);
  Object.defineProperty(f, 'name', { value: name });
  f.needs = needs; f.applies = applies; f.words = words;
  return f;
}
const always = () => ({ ok: true, why: '' });

/** Why a class has no P-side (its lines are not two-sided), in words. */
function noSide(c) {
  if (!c) return 'a line of no listed class';
  if (c.twoSided) return 'its P-sides could not be read (' + (c.pSides || 'no copy of P') + ')';
  if (c.mirror) return 'a mirror\'s own band has no P-side';
  if (c.through) return 'a band through a handle parts nothing';
  if (c.type === null) return 'a loose class (no simple closed geodesic) parts nothing';
  if (c.separating && c.on) return 'its lines pass through a point feature (a seal): no P-side';
  return 'it parts nothing (type ' + c.type + ')';
}

// ---------------------------------------------------------------------------------------------------------------
// the rules

/**
 * pile(order): the classes in groups, bottom first ([[k, ...], ...]; default the page's own, scene.pile, weaving.js
 * TIER): the later group is over the earlier; two classes of one group are fused (one fill).
 */
export function pile(order = null) {
  const cache = new WeakMap();
  const layer = (S) => {
    let L = cache.get(S);
    if (!L) { L = new Map(); (order || S.pile).forEach((g, z) => g.forEach((k) => L.set(k, z))); cache.set(S, L); }
    return L;
  };
  return rule(order ? 'pile ' + JSON.stringify(order) : 'pile', 'a pile: groups of classes, bottom first (the page\'s own: scene.pile)', always,
    order ? 'piled in the order given' : 'piled as the page piles them (one colour a layer)',
    (S, x) => {
      const L = layer(S), a = L.get(S.lines[x.i].k), b = L.get(S.lines[x.j].k);
      if (a === undefined || b === undefined) return und('a class not in the pile');
      return a === b ? FUSED : { over: a > b ? x.i : x.j };
    });
}

/** The type 0, 1 or 2 of a line's class on a sphere with four point features (separating, no handle), else null. */
function type3(S, i) {
  const c = clsOf(S, i);
  return S.nF === 4 && c && c.separating && c.type >= 0 && c.type <= 2 ? c.type : null;
}
const cycleApplies = (S) => (S.nF !== 4 ? { ok: false, why: 'not four point features (' + S.nF + ')' } : S.classes.some((c) => c.separating && c.type >= 0 && c.type <= 2) ? always() : { ok: false, why: 'no class of type 0, 1 or 2' });

/**
 * cycle(sign): four point features; type s over type t iff (s - t + 3) % 3 === 2 for sign +1 (0 over 1, 1 over 2,
 * 2 over 0: blue over vermilion over purple over blue), the reverse for -1; two bands of one type fused.
 */
export function cycle(sign = 1) {
  return rule('cycle(' + sgn(sign) + ')', 'four point features; classes of the types 0 (PQ|RS), 1 (PR|QS), 2 (PS|QR)', cycleApplies,
    sign > 0 ? 'woven by the cyclic rule (blue over vermilion, vermilion over purple, purple over blue)' : 'woven by the cyclic rule (vermilion over blue, purple over vermilion, blue over purple)',
    (S, x) => {
      const s = type3(S, x.i), t = type3(S, x.j);
      if (s === null || t === null) return und('a class of no type 0, 1, 2 (four point features, parted two and two)');
      if (s === t) return FUSED;
      return { over: ((s - t + 3) % 3 === 2) === (sign > 0) ? x.i : x.j };
    });
}

/**
 * direction(sign, fuseSameType): both lines have a P-side (their classes are two-sided); run each with its P-side on
 * its left (tangents t_i, t_j at the crossing p); i is over j iff det[t_i, t_j, p] > 0, i.e. (t_i, t_j) is positively
 * oriented (sign +1; -1 the reverse). Equivalently (lib/README.md; test/rules.test.mjs checks it at every crossing):
 * for sign +1 the band on top is the one LEAVING the other's P-side. With fuseSameType two bands of one type are fused.
 */
export function direction(sign = 1, fuseSameType = false) {
  return rule('direction(' + sgn(sign) + (fuseSameType ? ', fused within a type' : '') + ')', 'both classes two-sided: separating, no point feature on their lines (their P-sides are read)',
    (S) => (S.classes.filter((c) => c.twoSided && c.pSides === 'read').length >= 2 ? always() : { ok: false, why: 'fewer than two classes with P-sides' }),
    (sign > 0 ? 'woven by direction (the band leaving the other\'s P-side is on top)' : 'woven by direction (the band entering the other\'s P-side is on top)') + (fuseSameType ? ', bands of one type fused' : ''),
    (S, x) => {
      const li = S.lines[x.i], lj = S.lines[x.j];
      if (fuseSameType) { const a = clsOf(S, x.i), b = clsOf(S, x.j); if (a && b && a.type !== null && a.type === b.type && a.separating && b.separating) return FUSED; }
      if (!li.pSide) return und(noSide(clsOf(S, x.i)));
      if (!lj.pSide) return und(noSide(clsOf(S, x.j)));
      const d = det3(tangentAt(li.n, li.pSide, x.p), tangentAt(lj.n, lj.pSide, x.p), x.p);
      return { over: (d > 0) === (sign > 0) ? x.i : x.j };
    });
}

/** Whether line i, run with its P-side on its left, leaves the P-side of line j at their crossing p (null if either has no P-side). */
export function leaves(S, i, j, p) {
  const li = S.lines[i], lj = S.lines[j];
  if (!li.pSide || !lj.pSide) return null;
  const t = tangentAt(li.n, li.pSide, p);
  return lj.pSide * (t[0] * lj.n[0] + t[1] * lj.n[1] - t[2] * lj.n[2]) < 0;
}

/** The checkerboard data of a sub-family of the scene's lines: { idx (scene line indices), at (scene index -> sub index), lines, so (the base point's sides) }. */
function family(S, idx, base) {
  const lines = idx.map((i) => S.lines[i]), o = base || basePoint(lines);
  return { idx, at: new Map(idx.map((i, a) => [i, a])), lines, so: lines.map((l) => side(l.n, o) > 0), base: o };
}
/** The checkerboard rule within a family F at the crossing x of two of its lines: { over } or undefined. */
function checker(F, x, sign) {
  const a = F.at.get(x.i), b = F.at.get(x.j);
  const r = alternateAt(F.lines, F.so, { i: a, j: b, p: x.p }, sign);
  return r.top < 0 ? und('three lines through the crossing (no checkerboard rule there)') : { over: F.idx[r.top] };
}

/**
 * alternating(base, sign): the checkerboard rule on all the scene's lines (geometry.mjs alternate): the faces are
 * 2-coloured by the parity of the lines that part them from the base point (default: a point near the middle on no
 * line); sign -1 is the other alternating interlacing. Undefined where three lines pass through one point.
 */
export function alternating(base = null, sign = 1) {
  const cache = new WeakMap();
  return rule('alternating' + (sign < 0 ? '(-1)' : ''), 'lines in general position (two through a point at most)', always,
    'woven alternately over and under (the checkerboard rule)',
    (S, x) => {
      let F = cache.get(S);
      if (!F) cache.set(S, F = family(S, S.lines.map((l, i) => i), base));
      return checker(F, x, sign);
    });
}

/**
 * clothAndBinder(binderType, top, sign): four point features; the binder's type lies over everything (top true) or
 * under everything; the two other types by direction(sign) between each other; fused within a type.
 */
export function clothAndBinder(binderType = 0, top = true, sign = 1) {
  const dir = direction(sign);
  return rule(`clothAndBinder(${binderType}, ${top ? 'top' : 'bottom'}, ${sgn(sign)})`, 'four point features, classes of the types 0, 1, 2; the two cloth types with P-sides', cycleApplies,
    `woven as cloth and binder (type ${binderType} ${top ? 'over' : 'under'} all, the other two by direction)`,
    (S, x) => {
      const s = type3(S, x.i), t = type3(S, x.j);
      if (s === null || t === null) return und('a class of no type 0, 1, 2 (four point features, parted two and two)');
      if (s === t) return FUSED;
      if (s === binderType) return { over: top ? x.i : x.j };
      if (t === binderType) return { over: top ? x.j : x.i };
      return dir(S, x);
    });
}

/**
 * tiers(size): the classes by rising length (then by k), in tiers of `size`; within a tier the lines alternate among
 * themselves (the checkerboard rule on the tier's lines alone); a shorter tier lies over a longer one.
 */
export function tiers(size = 2) {
  const cache = new WeakMap();
  const prep = (S) => {
    const order = [...S.classes].sort((a, b) => a.len - b.len || a.k - b.k), tierOf = new Map(order.map((c, r) => [c.k, Math.floor(r / size)]));
    const fams = new Map();
    return { tierOf, fam: (t) => { let F = fams.get(t); if (!F) fams.set(t, F = family(S, S.lines.map((l, i) => i).filter((i) => tierOf.get(S.lines[i].k) === t))); return F; } };
  };
  return rule('tiers(' + size + ')', 'nothing (lines of one tier in general position)', always, `woven in tiers of ${size} by length (the shorter over, alternating within a tier)`,
    (S, x) => {
      let T = cache.get(S);
      if (!T) cache.set(S, T = prep(S));
      const a = T.tierOf.get(S.lines[x.i].k), b = T.tierOf.get(S.lines[x.j].k);
      if (a === undefined || b === undefined) return und('a class not in the scene');
      if (a !== b) return { over: a < b ? x.i : x.j };
      return checker(T.fam(a), x, 1);
    });
}

/** The two shortest classes of the scene whose lines cross: the shortest class that crosses another, with the shortest class it crosses. -> [k1, k2] or null. */
export function pairOf(S) {
  const order = [...S.classes].sort((a, b) => a.len - b.len || a.k - b.k), linesOfK = new Map();
  for (const l of S.lines) { let a = linesOfK.get(l.k); if (!a) linesOfK.set(l.k, a = []); a.push(l.n); }
  const cross = (u, v) => { const c = u[0] * v[0] + u[1] * v[1] - u[2] * v[2]; return Math.abs(c) < 1 - 1e-12; };
  const meets = (k1, k2) => (linesOfK.get(k1) || []).some((u) => (linesOfK.get(k2) || []).some((v) => cross(u, v)));
  for (const c1 of order) for (const c2 of order) if (c2 !== c1 && meets(c1.k, c2.k)) return [c1.k, c2.k];
  return null;
}
/** wovenPair(): the two shortest classes that cross alternate (among their own lines); everything else is the page's pile, under them. */
export function wovenPair() {
  const cache = new WeakMap(), base = pile();
  return rule('wovenPair', 'two classes that cross', (S) => (pairOf(S) ? always() : { ok: false, why: 'no two classes cross' }), 'the two shortest crossing classes woven alternately, the rest piled under them',
    (S, x) => {
      let T = cache.get(S);
      if (!T) { const pr = pairOf(S); cache.set(S, T = { pr, F: pr ? family(S, S.lines.map((l, i) => i).filter((i) => pr.includes(S.lines[i].k))) : null }); }
      if (!T.pr) return base(S, x);
      const a = T.pr.includes(S.lines[x.i].k), b = T.pr.includes(S.lines[x.j].k);
      if (a && b) return checker(T.F, x, 1);
      if (a) return { over: x.i };
      if (b) return { over: x.j };
      return base(S, x);
    });
}

/** Every rule by name, for tools that sweep them. */
export const RULES = Object.freeze({ pile, cycle, direction, alternating, clothAndBinder, tiers, wovenPair });

// ---------------------------------------------------------------------------------------------------------------
// answers, consistency, clearance

/**
 * The answers of a rule at the crossings X (crossingsOf(S.lines, ...)), with `fallback` (default: the page's pile)
 * where the rule says nothing.
 *   -> { top: Int32Array (the line on top at each crossing; -1 where fused), asked: Uint8Array (1 where the rule
 *        answered, 0 where it fell back), fused (how many), fellBack (how many), why: { reason: count } }
 */
export function answersOf(S, rl, X, { fallback = pile() } = {}) {
  const top = new Int32Array(X.length), asked = new Uint8Array(X.length), why = {};
  let fused = 0, fellBack = 0;
  X.forEach((x, q) => {
    let a = rl(S, x);
    if (a.undefined) {
      why[a.why] = (why[a.why] || 0) + 1;
      fellBack++;
      a = fallback(S, x);
      if (a.undefined) a = FUSED;
    } else asked[q] = 1;
    if (a.fused) { top[q] = -1; fused++; } else top[q] = a.over;
  });
  return { top, asked, fused, fellBack, why };
}

/**
 * Can three bands a, b, c (pairwise crossing) with these answers be laid in space? tab, tac, tbc: the line on top at
 * the crossing of a and b, of a and c, of b and c (-1 fused). All three fused: yes. Two fused: no (two pairs at one
 * height put the third pair at one height too; SPEC section 4 does not list this case). One fused: yes iff the third
 * band is over both or under both. None fused: yes iff the three are not a cycle.
 */
export function consistent(a, b, c, tab, tac, tbc) {
  const f = (tab < 0) + (tac < 0) + (tbc < 0);
  if (f === 3) return true;
  if (f === 2) return false;
  if (f === 1) {
    if (tab < 0) return (tac === c) === (tbc === c);
    if (tac < 0) return (tab === b) === (tbc === b);
    return (tab === a) === (tac === a);
  }
  const wa = (tab === a) + (tac === a), wb = (tab === b) + (tbc === b), wc = (tac === c) + (tbc === c);
  return !(wa === 1 && wb === 1 && wc === 1);
}

/**
 * The triples whose answers are inconsistent, with their clearance rho (exact, geometry.mjs clearance) up to rhoMax.
 * The answers are laid without contradiction iff no inconsistent triple has rho <= 1.
 *   top     answersOf(...).top at the crossings X
 *   widths  (line index) -> half-width (default: the scene's)
 *   -> { triples: [{ a, b, c, xs, rho, q, kind }] (by rho), least (Infinity if none), within (how many rho <= 1), near (rho <= 1.15) }
 */
export function contradictionsOf(S, top, X, { rhoMax = 2, widths = (i) => S.lines[i].half } = {}) {
  const only = (a, b, c, xs) => !consistent(a, b, c, top[xs[0]], top[xs[1]], top[xs[2]]);
  const triples = triplesOf(S.lines, X, { widths, rhoMax, only }).sort((u, v) => u.rho - v.rho);
  return { triples, least: triples.length ? triples[0].rho : Infinity, within: triples.filter((t) => t.rho <= 1).length, near: triples.filter((t) => t.rho <= 1.15).length };
}

/**
 * The widest equal half-width for a picture of the rule (SPEC section 5): in [lo, hi] if the picture allows it, and
 * never so wide that an inconsistent triple has rho <= margin. With one half-width w for every band rho = D / w, D the
 * triple's clearance at width 1, so the width is min(hi, least D / margin), below lo where the picture asks it.
 * A drawn band reaches farther than its half-width: edge times it (lib/draw.mjs: the dark edge, 1.34) and plus
 * beyond (the gap's halo, a distance). Three bands in a cycle whose DRAWN bands share a point cannot be painted (the
 * renderer leaves one of their crossings as the base order has it), so a panel asks the margin of the drawn reach:
 * D > margin (edge w + plus), i.e. w = (D / margin - plus) / edge. edge 1, plus 0 (the defaults) is SPEC's rule as
 * written; lib/draw.mjs panel passes edge 1.34 and its gap.
 *   X   the crossings to look at (default: crossingsOf(S.lines, S.R - 0.3))
 *   -> { half, least (the least D of an inconsistent triple; Infinity if none within reach), by ({ a, b, c } or null), belowLo, answers }
 */
export function widthFor(S, rl, { lo = 0.085, hi = 0.11, margin = 1.15, edge = 1, plus = 0, X = null } = {}) {
  const XX = X || crossingsOf(S.lines, S.R - 0.3), ans = answersOf(S, rl, XX);
  const c = contradictionsOf(S, ans.top, XX, { rhoMax: margin * (edge * hi + plus), widths: () => 1 });
  const D = c.least, half = Math.max(0, Math.min(hi, (D / margin - plus) / edge)) * (D < Infinity ? 1 - 1e-9 : 1);
  return { half, least: D, by: c.triples.length ? { a: c.triples[0].a, b: c.triples[0].b, c: c.triples[0].c } : null, belowLo: half < lo, answers: ans };
}

/** How far the answers are from alternating along the lines (geometry.mjs alternationDefects; fused crossings not counted). */
export const defectsOf = (S, X, top) => alternationDefects(S.lines, X, top);
