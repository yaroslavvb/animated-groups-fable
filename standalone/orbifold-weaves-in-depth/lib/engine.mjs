// lib/engine.mjs — the Fenchel–Nielsen page's own bands as a SCENE: the classes in sight, their lines, types,
// colours, widths, P-sides, the copies of the point features, the page's pile, and the tiles the group's motions are
// read from. Everything is asked of the page's modules, unchanged, by relative path (standalone/fenchel-nielsen/src at
// 80d2ecee); what page.js does inside its DOM code is copied here, with the line it comes from:
//   page.js 619-644  WEAVE, WEAVE_LOOSE, LOOSE_WIDE, LOOSE_NEXT, LOOSE_SEEN, looseWeave, WEAVE_NARROW
//   page.js 648-653  throughOf (which handles a class runs through)
//   page.js 654-689  weaveOf: the colours (weaving.js groupsOf, with page.js's options; `own` gives a mirror's or an
//                    open funnel's cut the feature's own colour, as at 80d2ecee), the lines in sight, the narrowing
//   disc.js 117-130  radius, sightOf, BAND_MIN
//
//   const S = sceneOf('3333')                               the default state, cut into pants
//   const S = sceneOf('2345', { seed: 1, classes: 'shortestPerType', widths: 0.1 })
//   const S = sceneOf('k=3333&p=01a.a23&c=2.85668_0.25_0')  an address of the page
//   S.classes, S.lines, S.points, S.pile, S.mirrors, S.state, S.address ... (see sceneOf)
//   hiddenCentres(S, X)                                     crossings that are centres of half turns keeping the lines

import { weave, linesOf, bandOf, kindOf, crossingsOf as cutCrossings } from '../../fenchel-nielsen/src/weave.js';
import { groupsOf, partOf, rankOf, PARTS, PLAIN, ALONE, THROUGH, RAMPS, RAMP_STEPS } from '../../fenchel-nielsen/src/weaving.js';
import { makeModel, parseSignature, decode, encode, viewToken, featuresOf, piecesOf, doCut, setLen, setTw, refresh, pan, settle, LETTERS, orderText } from '../../fenchel-nielsen/src/model.js';
import { scene as patternScene } from '../../fenchel-nielsen/src/pattern.js';
import { mul, inv, apply, matDiff, I3, halfTurn } from '../../fenchel-nielsen/src/hyp.js';
import { side, footOf, meet, basePoint, LineIndex, PointIndex, crossingsOf, halfTurnKeeps, mdot } from './geometry.mjs';

export { PARTS, PLAIN, ALONE, THROUGH, encode, decode };

/** The page's own numbers (page.js and disc.js at 80d2ecee). */
export const PAGE = Object.freeze({
  WEAVE: { W0: 0.055 },
  WEAVE_LOOSE: { simple: false, CUT: 1.4, FADE0: 1.15 },
  LOOSE_WIDE: { simple: false, CUT: 2.2, FADE0: 2.1 },
  LOOSE_NEXT: { CUT: 1.12, FADE0: 1.02 },
  LOOSE_SEEN: 0.25,
  WEAVE_NARROW: 0.032,
  BAND_MIN: 0.6,
  /**
   * The pattern pane the page's Weave is read at by default (css px, the shorter side of its canvas): 541, the pane at
   * a 1440 x 900 window (canvas 798 x 541, Rpx 254.27), where audit-today read the page (data/facts/today.json
   * `window`). Two things depend on it (sceneOf `pane`): which faint classes are shown (at 600 px 234567 shows two
   * more, of half-widths 0.0028 and 0.0022), and how far out the page reads its colours (pageRadius: 4.513 at 541 px
   * for a band of half-width 0.055, 4.619 at 600 px), which decides some colours (3333 and 2345 at Length 7: gray at
   * 541 px, vermilion at 4.6). The disc's share of the pane: disc.js.
   */
  PANE: 541,
  DISC_SHARE: 0.94,
});
/**
 * How far out the page lists the Weave's lines and reads their colours, at a pane of `pane` css px (page.js weaveOf:
 * R = min(sceneRadius(), disc.sightOf(W0 * wide)); disc.js radius and sightOf; sceneRadius() is the disc's radius
 * for the Weave print). half: the band's half-width before narrowing times the narrowing (W0 * wide).
 */
export function pageRadius(half, pane = PAGE.PANE) {
  const Rpx = Math.max(10, (PAGE.DISC_SHARE * pane) / 2);
  const disc = Math.min(6.6, 2 * Math.atanh(Math.max(0.5, 1 - 3.2 / Rpx)));
  return Math.min(disc, Math.acosh(Math.max(1.01, (2 * half * Rpx) / PAGE.BAND_MIN - 1)));
}
/** The colours' names (weaving.js PARTS, PLAIN; THROUGH and the features' colours are among PARTS; the dark ends of the handles' ramps, RAMPS). */
export const COLOUR_NAMES = Object.freeze({ '#0072B2': 'blue', '#D55E00': 'vermilion', '#882E72': 'purple', '#009E73': 'green', '#E69F00': 'amber', '#56B4E9': 'sky', '#CC79A7': 'pink', '#8C6D1F': 'brown', '#56646f': 'gray', '#332288': 'indigo', '#AA4499': 'magenta', '#5E1A4B': 'plum' });
const NAME_OF = new Map(Object.entries(COLOUR_NAMES).map(([h, n]) => [h.toUpperCase(), n]));
// (a band through a handle is shaded by length along its handle's ramp, weaving.js shadeOf: a blend of two of the
// ramp's colours, named as audit-today names it, 'amber→vermilion 25%')
const rgbOf = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
for (const r of RAMPS) for (let i = 0; i + 1 < r.length; i++) for (let s = 1; s < RAMP_STEPS; s++) {
  const t = s / RAMP_STEPS, A = rgbOf(r[i]), B = rgbOf(r[i + 1]);
  const h = '#' + A.map((x, j) => Math.max(0, Math.min(255, Math.round(x + (B[j] - x) * t))).toString(16).padStart(2, '0')).join('').toUpperCase();
  if (!NAME_OF.has(h)) NAME_OF.set(h, `${NAME_OF.get(r[i].toUpperCase())}→${NAME_OF.get(r[i + 1].toUpperCase())} ${Math.round(t * 100)}%`);
}
/** A colour's name: 'blue', 'amber→vermilion 25%' (a ramp's blend), or the hex itself. */
export const colourName = (hex) => NAME_OF.get(String(hex).toUpperCase()) || String(hex);
/** How far lines are listed by default: far enough for a 360-unit panel with bands of half-width up to 0.11 (lib/draw.mjs). */
export const R_DEFAULT = 4.3;
/**
 * How far out (at least) types and P-sides are read: 4.6 (RES/audit/fn-weave/table.mjs R_COLOUR). The colours are
 * read where the page reads them, pageRadius (4.513 at the default pane): reading them at 4.6 instead paints the one
 * class of 3333 and of 2345 at Length 7 vermilion where the page paints it gray (data/facts/today.json sweeps).
 */
export const R_COLOUR = 4.6;

// ---------------------------------------------------------------------------------------------------------------
// surfaces and states

/** A model from a signature ('3333', 'o33', '23**', '23i') or from an address ('k=3333&p=...'). */
export function modelOf(sig) {
  if (typeof sig !== 'string') return sig;
  if (/=/.test(sig)) { const m = decode(sig); if (!m) throw new Error('not an address: ' + sig); return m; }
  const p = parseSignature(sig);
  if (p.error !== undefined) throw new Error(sig + ': ' + p.error);
  return makeModel(p);
}

/**
 * A surface at a generic state (RES/design/render/page-scene.mjs `generic`, the recipe's dbg2.mjs): cut into pairs of
 * pants (Cut on the first two ends of every piece with four ends or more), then every Length times a factor in
 * 0.75..1.25 (held to 1..4.2) and every Twist (not a mirror's) set in -0.35..0.35, from a seeded generator.
 * seed 0: the page's default state, cut the same way. The model is read back from its address, so that the picture
 * stands as the page stands it there.
 */
export function generic(sig, seed = 1) {
  let s = (seed * 2654435761) % 4294967296;
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const m = modelOf(sig);
  if (m.kind !== 'H') throw new Error(sig + ': flat (lib/flat.mjs)');
  for (let k = 0; k < 8; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; doCut(m, open.ends[0], open.ends[1]); }
  if (seed) {
    for (const [id, cut] of Object.entries(m.st.cuts)) {
      if (cut.arc !== undefined) continue;
      setLen(m, id, Math.min(4.2, Math.max(1, cut.len * (1 + (rnd() - 0.5) * 0.5))), true);
      if (cut.mir === undefined) setTw(m, id, (rnd() - 0.5) * 0.7, true);
    }
    refresh(m);
  }
  return decode(encode(m));
}

/** Slide the picture so that its point p (of the hyperboloid) comes to the middle, as a drag on the page does; the model is read back from its address with the view (&v=). */
export function centredOn(m, p) {
  pan(m, [p[0] / (1 + p[2]), p[1] / (1 + p[2])], [0, 0]);
  settle(m);
  return decode(addressOf(m));
}
export const stateOf = (m) => encode(m);
export const addressOf = (m) => encode(m) + '&v=' + viewToken(m);

// ---------------------------------------------------------------------------------------------------------------
// the page's weave

/** page.js looseWeave (80d2ecee): the shortest closed geodesics of a surface with no simple one. */
function looseWeave(m) {
  const { WEAVE, WEAVE_LOOSE, LOOSE_WIDE, LOOSE_NEXT, LOOSE_SEEN } = PAGE;
  const all = weave(m, null, { ...WEAVE, ...WEAVE_LOOSE });
  if (!(all.lmin > 0) || m.kind !== 'H' || Object.keys(m.st.cuts).length) return all;
  const longer = (c, W) => c.len / W.lmin > 1 + 1e-6;
  if (all.classes.some((c, k) => longer(c, all) && bandOf(all, k).half >= LOOSE_SEEN * (all.W0 || WEAVE.W0))) return all;
  const wide = weave(m, null, { ...WEAVE, ...LOOSE_WIDE });
  let x2 = Infinity;
  if (wide.lmin > 0) for (const c of wide.classes) if (longer(c, wide) && c.len / wide.lmin < x2) x2 = c.len / wide.lmin;
  if (!(x2 <= LOOSE_WIDE.FADE0)) return all;
  const next = weave(m, null, { ...WEAVE, simple: false, CUT: x2 * LOOSE_NEXT.CUT, FADE0: x2 * LOOSE_NEXT.FADE0 });
  return next.lmin > 0 ? next : all;
}
/** The weave as page.js weaveOf makes it at a first look: { W, loose, wide (the narrowing factor) }. */
export function pageWeave(m) {
  let W = weave(m, null, PAGE.WEAVE), loose = false;
  if (!(W.lmin > 0)) { const all = looseWeave(m); if (all.lmin > 0) { W = all; loose = true; } }
  const wide = m.kind === 'H' && W.lmin > 0 ? Math.min(1, (PAGE.WEAVE_NARROW * W.lmin) / (W.W0 || PAGE.WEAVE.W0)) : 1;
  return { W, loose, wide };
}
/** page.js throughOf: which handles a class runs through, as bits (it crosses that handle's waist an odd number of times). */
export function throughOf(m, c) {
  if (m.kind !== 'H' || !c.word) return 0;
  let bits = 0, n = null;
  for (const [id, q] of Object.entries(m.st.cuts)) if (q.o !== undefined) { n = n || cutCrossings(m, c); if ((n[id] || 0) & 1) bits |= 1 << q.o; }
  return bits;
}

// ---------------------------------------------------------------------------------------------------------------
// the scene

/**
 * The scene of a surface at a state: what the rules and the drawings read.
 *   sigOrState  a signature ('3333'), an address ('k=3333&p=...', with or without &v=), or a model
 *   opts.seed     for a signature: 0 (default) the page's default state cut into pants, s > 0 the generic state s
 *   opts.R        how far from the middle lines are listed (R_DEFAULT = 4.3); types and P-sides are read out to
 *                 max(R, R_COLOUR); with 'window' the colours as far as the page reads them (pageRadius at the
 *                 pane: 4.513 at 541 px), with the other modes out to max(R, R_COLOUR) too
 *   opts.classes  'window' (default): the classes the page's Weave shows (its rule: up to 1.9 times the shortest,
 *                 fading from 1.35; a class whose band is narrower than 0.6 px everywhere in the pane is not shown);
 *                 'shortestPerType': the shortest class of each type that parts the point features (a search with
 *                 a wide window, CUT 30, as RES/scout/three-always.mjs; on a sphere with four point features: one
 *                 class of each of PQ|RS, PR|QS, PS|QR). Throws where no class parts the point features two and two
 *                 (o33, 23**, o*, ...) and on a surface with no simple closed geodesic (237, 23i);
 *                 a number n: the n shortest classes in sight (simple; on a surface with no simple one, the shortest
 *                 closed geodesics up to 3 times the shortest)
 *   opts.widths   'page' (default): the page's own half-widths (W0 = 0.055, fading from 1.35 to 1.9 times the
 *                 shortest, times min(1, 0.032 lmin / W0)); 'full': 0.055 for every class; a number: that half-width
 *                 for every class; a function (cls) -> half-width
 *   opts.pane     the page's pattern pane in css px (default PAGE.PANE, 541, as audit-today read the page): which
 *                 faint classes 'window' shows, and how far out colours are read (pageRadius)
 *   opts.keep     (cls) -> false to leave a class out
 *   opts.centre   a point (hyperboloid) or 'crossing' (the crossing nearest the middle among those whose narrower band
 *                 is widest): the picture is slid to put it in the middle (the address then carries &v=)
 * Returns {
 *   sig, kind, state (model.js encode), address (with the view), m, W (weave.js), loose, wide, R, mode,
 *   nF (point features: cone points and cusps), features: featuresOf(m) with letter (P, Q, ... for point features),
 *   classes: [{ k, key, len, simple, mirror, glide, cut, part ({ sep, mask } | null), type (weaving.js rankOf: 0.. a
 *     way of parting the point features with two or more on each side; -1 divides nothing; -2 leaves one or none on
 *     a side; null where not read: loose), typeName ('PQ|RS'), through (handle bits), colour (the page's, as drawn:
 *     memo.shown), colourName, pageHalf (the page's half-width), half (this scene's), separating (parts the point
 *     features and runs through no handle), on (point features lying on its lines, bits), twoSided (separating and no
 *     point feature on its lines: its lines have a P-side), lines (how many in the scene) }]   by length
 *   lines: [{ n, k, half, pSide }]   every line of a kept class within R; pSide +1 / -1: the P-side of the line is
 *     where pSide <n, x> > 0 (0 where not defined: not two-sided, or no copy of P in sight)
 *   points: [{ f, letter, order, p }]   copies of the point features within R (a cusp: its point on the horocycle of
 *     length 1, pattern.js); cones: the cone points among them (for marks)
 *   mirrors: [n]   the mirror lines within R (a crown's sides included), for thin lines
 *   pile: [[k, ...], ...]   the page's pile, bottom first: one group a colour (weaving.js groupsOf and TIER)
 *   groups: [{ colour, z, ks }]   the same with their colours and places
 *   tiles: [{ Mc, kind, y, par }], steps: [{ g }]   for lib/geometry.mjs motionsOf and orbitsOf: every tile whose
 *     reference point (Mc applied to the middle) lies within tileR = max(R, 4.6, pageR) + 0.3 is listed
 *   pageR: how far out the page lists its lines and reads its colours at the pane (pageRadius)
 * }
 */
export function sceneOf(sigOrState, opts = {}) {
  const { seed = 0, R = R_DEFAULT, classes: mode = 'window', widths = 'page', keep = null, centre = null, pane = PAGE.PANE } = opts;
  let m = typeof sigOrState === 'string' && !/=/.test(sigOrState) ? generic(sigOrState, seed) : modelOf(sigOrState);
  if (m.kind !== 'H') throw new Error('flat 2222: lib/flat.mjs draws the plane');
  if (centre) {
    const first = sceneOf(m, { ...opts, centre: null });
    const p = centre === 'crossing' ? bestCrossing(first) : centre;
    m = centredOn(m, p);
  }
  const page = pageWeave(m);
  let W = page.W, loose = page.loose;
  if (!(W.lmin > 0)) throw new Error('no class to show on ' + encode(m));
  const wide = page.wide;
  // (types and P-sides are read out to Rc; the colours where the page reads them, Rp: page.js weaveOf)
  const Rp = pageRadius((page.W.W0 || PAGE.WEAVE.W0) * wide, pane), Rc = Math.max(R, R_COLOUR, Rp);
  if (mode === 'shortestPerType' && loose) throw new Error(`shortestPerType: ${sigText(m)} has no simple closed geodesic, and its loose classes have no type (use 'window' or a number)`);
  if (mode !== 'window') W = weave(m, null, loose ? { ...PAGE.WEAVE, simple: false, CUT: 3, FADE0: 2.9 } : { ...PAGE.WEAVE, CUT: 30, FADE0: 29 });
  const raw = patternScene(m, Rc + 0.3);
  const allLines = linesOf(m, W, raw.tiles, Rc), pageLines = linesOf(m, W, raw.tiles, Rp);
  if (allLines.capped || pageLines.capped) throw new Error('linesOf capped at ' + encode(m));
  const feats = featuresOf(m), pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), nF = pointy.length;
  const pointAt = new Map(pointy.map((x, j) => [x.i, j])), featAt = new Map(feats.map((x) => [x.key, x]));
  for (const x of feats) if (pointAt.has(x.i)) x.letter = LETTERS[pointAt.get(x.i)];
  const lim = Math.cosh(Rc - 0.05), pts = [], wit = [];
  for (const c of raw.cones) { const j = pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const c of raw.cusps || []) { const j = pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p, cusp: true }); }
  for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  const limP = Math.cosh(Rp - 0.05), ptsP = pts.filter((q) => q.p[2] < limP).map(({ f, p }) => ({ f, p })), witP = wit.filter((r) => r.p[2] < limP);
  // the colours, as page.js weaveOf asks groupsOf for them
  const memo = new Map(), through = (c) => throughOf(m, c);
  const own = (c) => { const q = c.cut !== undefined ? m.st.cuts[c.cut] : null, x = q && (q.open || q.mir !== undefined) ? featAt.get('c' + c.cut) : null; return x ? x.color : null; };
  const plain = (c) => c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined;
  const linesForColour = mode === 'window' ? pageLines : null;
  // (a wide window lists many classes: their types are read class by class, and groupsOf only for those kept)
  const typeOf = (k) => {
    if (loose) return { part: null, type: null };
    const part = partOf(allLines, k, pts, nF, wit);
    return { part, type: part ? rankOf(part, nF) : null };
  };
  // which classes are kept
  let ks;
  const inSight = (k) => bandOf(W, k).half > 0;
  // (the page draws a band only where it is BAND_MIN px wide somewhere in its pane, disc.js sightOf: a class the
  // window keeps but fades to less than that, as two glides of 23** at its opening state, is not shown)
  const RpxPane = (pane * PAGE.DISC_SHARE) / 2;
  const shown = (k) => { const h = bandOf(W, k).half * wide; return pageLines.some((l) => l.k === k && (2 * h * RpxPane) / (1 + Math.sqrt(1 + l.n[2] * l.n[2])) >= PAGE.BAND_MIN); };
  if (mode === 'window') ks = W.classes.map((c, k) => k).filter((k) => inSight(k) && shown(k));
  else if (mode === 'shortestPerType') {
    const best = new Map();
    const present = new Set(allLines.map((l) => l.k));
    W.classes.forEach((c, k) => {
      if (!present.has(k) || !inSight(k) || c.mirror) return;
      if (through(c) > 0) return;
      const t = typeOf(k);
      if (t.type === null || t.type < 0) return;
      if (!best.has(t.type)) best.set(t.type, k);
    });
    ks = [...best.values()];
    if (!ks.length) throw new Error(`shortestPerType: no class of ${sigText(m)} parts its point features two and two (use 'window' or a number)`);
  } else if (typeof mode === 'number') {
    const present = new Set(allLines.map((l) => l.k));
    ks = W.classes.map((c, k) => k).filter((k) => present.has(k) && inSight(k)).slice(0, mode);
  } else throw new Error('classes: window | shortestPerType | n');
  ks.sort((a, b) => W.classes[a].len - W.classes[b].len || a - b);
  const kept = new Set(ks);
  // ('window': the colours the page paints, read where it reads them; the other modes list classes the page may not
  // show: the colour it would give each, read out to Rc, where a class's type is surely told)
  const colourLines = linesForColour || allLines.filter((l) => kept.has(l.k));
  const groups = groupsOf(W, colourLines, bandOf, linesForColour ? ptsP : pts, nF, memo, { colors: pointy.map((x) => x.color), loose, through, plain, own, wit: linesForColour ? witP : wit });
  const lineClass = new Map(colourLines.map((l) => [l.n, l.k]));
  // the classes
  const letters = (mask, side0) => { let s = ''; for (let f = 0; f < nF; f++) if (((mask >> f) & 1) === side0) s += LETTERS[f]; return s; };
  let classes = ks.map((k) => {
    const c = W.classes[k], t = typeOf(k), th = through(c), colour = (memo.shown && memo.shown.get(c.key)) || memo.get(c.key) || PLAIN;
    const pageHalf = mode === 'window' ? bandOf(W, k).half * wide : PAGE.WEAVE.W0 * wide;
    const sep = !!(t.part && t.part.sep) && th === 0 && !c.mirror && !loose;
    return {
      k, key: c.key, len: c.len, simple: c.simple !== false, mirror: !!c.mirror, glide: !!c.glide, cut: c.cut === undefined ? null : c.cut,
      part: t.part, type: t.type, typeName: t.part && t.part.sep && t.type !== null && t.type !== -1 ? letters(t.part.mask, 0) + '|' + letters(t.part.mask, 1) : null,
      through: th, colour, colourName: colourName(colour), pageHalf, half: 0, separating: sep, on: 0, twoSided: false, lines: 0,
    };
  });
  if (keep) classes = classes.filter((c) => keep(c));
  const byK = new Map(classes.map((c) => [c.k, c]));
  const groupList = groups.filter((g) => !g.on).map((g) => ({ colour: g.color, z: g.z, ks: [...new Set(g.lines.map((l) => lineClass.get(l.n)))].filter((k) => byK.has(k)) })).filter((g) => g.ks.length);
  // widths
  for (const c of classes) {
    c.half = widths === 'page' ? c.pageHalf : widths === 'full' ? PAGE.WEAVE.W0 : typeof widths === 'number' ? widths : typeof widths === 'function' ? widths(c) : NaN;
    if (!(c.half > 0)) throw new Error('widths: page | full | a number | (cls) -> half');
  }
  // the lines, and what lies on them
  const sh = Math.sinh(R), cones = [], points = [];
  for (const q of pts) if (q.p[2] <= Math.cosh(R)) points.push({ f: q.f, letter: LETTERS[q.f], order: m.st.orders[q.f], p: q.p, cusp: !!q.cusp });
  for (const q of points) if (!q.cusp) cones.push(q);
  for (const c of classes) {
    for (const l of allLines) if (l.k === c.k) for (const q of pts) if (!q.cusp && Math.abs(side(l.n, q.p)) < 1e-7 * Math.max(1, q.p[2])) c.on |= 1 << q.f;
    c.twoSided = c.separating && c.on === 0;
  }
  const P = pts.filter((q) => q.f === 0);
  const pSideOf = new Map();
  for (const c of classes) {
    if (!c.twoSided) continue;
    const got = pSides(allLines, c.k, P);
    c.pSides = got.length ? 'read' : P.length ? 'not read: copies of P on both kinds of region' : 'not read: no copy of P in sight';
    for (const [n, s] of got) pSideOf.set(n, s);
  }
  const lines = [];
  for (const l of allLines) {
    const c = byK.get(l.k);
    if (!c || Math.abs(l.n[2]) > sh) continue;
    c.lines++;
    lines.push({ n: l.n, k: l.k, half: c.half, pSide: pSideOf.get(l.n) || 0 });
  }
  // mirrors (thin lines): the mirror cuts' lines and a crown's sides
  const mirrors = [], midx = new LineIndex();
  const addMirror = (n) => { if (Math.abs(n[2]) <= sh && midx.find(n) < 0) { midx.add(n, mirrors.length); mirrors.push(n); } };
  for (const l of raw.lines || []) if (l.mirror) addMirror(l.n);
  for (const sg of raw.segs || []) { const [a, b] = sg, n = lineThrough(a, b); if (n) addMirror(n); }
  // tiles and the steps between them (for motions)
  const tiles = raw.tiles.map((t) => ({ Mc: t.Mc, y: t.y, par: t.par, kind: kindOf(m, t.y, t.par) }));
  const steps = stepsOf(m, tiles);
  return {
    sig: sigText(m), kind: m.kind, state: encode(m), address: addressOf(m), m, W, loose, wide, R, mode, pageR: Rp,
    nF, features: feats, classes, lines, points, cones, mirrors,
    pile: groupList.map((g) => g.ks), groups: groupList, tiles, tileR: Rc + 0.3, steps,
  };
}
const sigText = (m) => encode(m).split('&')[0].slice(2);
/** The line through two points (unit normal), or null. */
function lineThrough(a, b) {
  const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])], q = n[0] * n[0] + n[1] * n[1] - n[2] * n[2];
  if (!(q > 1e-24)) return null;
  const s = 1 / Math.sqrt(q);
  return [n[0] * s, n[1] * s, n[2] * s];
}

/**
 * The P-sides of the lines of a two-sided class k: [[n, +1 | -1], ...] (n the line's normal, as listed), or [] if they
 * cannot be read. The lines of the class part the plane into regions of two kinds by turns (whether an even or an odd
 * number of them part a point from a base point); the copies of P (P: the point features' first) are all of one kind,
 * and a line's P-side is the side whose region next to it is of that kind, so holds copies of P.
 */
export function pSides(allLines, k, P) {
  const own = allLines.filter((l) => l.k === k);
  if (!own.length || !P.length) return [];
  const base = basePoint(own), sb = own.map((l) => side(l.n, base) > 0);
  const parityAt = (x, skip = -1) => { let par = 0; own.forEach((l, j) => { if (j !== skip && (side(l.n, x) > 0) !== sb[j]) par ^= 1; }); return par; };
  let parP = -1;
  for (const q of P) {
    if (own.some((l) => Math.abs(side(l.n, q.p)) < 1e-7 * Math.max(1, q.p[2]))) return [];
    const par = parityAt(q.p);
    if (parP < 0) parP = par; else if (par !== parP) return [];
  }
  return own.map((l, j) => {
    const q = footOf(l.n), par0 = parityAt(q, j);
    // the region next to the line on its + side has parity par0, flipped if the base point is on the - side
    const parPlus = par0 ^ (sb[j] ? 0 : 1);
    return [l.n, parPlus === parP ? 1 : -1];
  });
}

/** The steps of the walk between the tiles nearest the middle (one of each kind) and their neighbours: they generate the group (lab.mjs groupOf). */
function stepsOf(m, tiles) {
  const geo = m.geo, D = new Map(), out = [];
  for (const t of tiles) { const cur = D.get(t.kind); if (!cur || t.Mc[8] < cur.Mc[8] - 1e-12) D.set(t.kind, t); }
  for (const T of D.values()) {
    for (const r of geo.nb[T.y][T.par]) {
      const T1 = D.get(kindOf(m, r.y, r.par));
      if (!T1) continue;
      const g = mul(mul(T.Mc, r.Mc), inv(T1.Mc));
      if (matDiff(g, I3) > 1e-8) out.push({ g });
    }
  }
  return out;
}

/** The crossing nearest the middle among those whose narrower band is widest (demos.mjs bestCrossing): where a picture of the weave is best centred. */
export function bestCrossing(S, Rx = Math.min(S.R - 1, 2.5)) {
  const X = crossingsOf(S.lines, Rx);
  if (!X.length) throw new Error('no crossing within ' + Rx);
  const w = (x) => Math.min(S.lines[x.i].half, S.lines[x.j].half), top = Math.max(...X.map(w));
  return X.filter((x) => w(x) > 0.999 * top).reduce((a, b) => (a.p[2] < b.p[2] ? a : b)).p;
}

/** The class of a line, and its type: small helpers the rules use. */
export const classOf = (S, i) => S.classes.find((c) => c.k === S.lines[i].k);

/**
 * The crossings of the scene that are centres of half turns keeping the lines near them (RES/design/render/
 * half-turns.mjs): every line within r of the crossing and not through it must be carried to a listed line of its own
 * class (match 'class') or of a class of the same length (match 'length'), and, with cones: true, every copy of a cone
 * point within r to a copy of the same order. Crossings are taken within R - r - 0.1 of the middle, so that every
 * image is listed. A centre is HIDDEN when its half turn is no motion of the group (own: false): every crossing of
 * 3333 with one class per type; OWN when it is one (own: true), as at a copy of a cone point of even order, where the
 * group's own rotation turns by a half turn (2223, 2233). Only hidden centres are symmetries the group does not show.
 *   -> [{ x (index into X), p, tested, cones, own }]
 */
export function hiddenCentres(S, X, { r = 1.5, match = 'class', cones = true } = {}) {
  const zmax = Math.cosh(S.R - r - 0.1), out = [], classes = [];
  for (const c of S.classes) classes[c.k] = c;
  X.forEach((x, q) => {
    if (x.p[2] > zmax) return;
    const t = halfTurnKeeps(S.lines, x.p, { r, match, classes, cones: cones ? S.cones : null });
    if (t.keeps) out.push({ x: q, p: x.p, tested: t.tested, cones: t.cones, own: isMotion(S, halfTurn(x.p), x.p) });
  });
  return out;
}

/**
 * Whether the motion g is one of the group's: it carries the scene's tile nearest the point `at` (by the tile's
 * reference point, Mc applied to the middle) onto a listed tile of the same kind, frame and all (the group carries a
 * tile onto every tile of its kind and onto no other: lib/geometry.mjs motionsOf). Give for `at` a point g moves
 * little (a rotation's centre), so that the image tile is within the listed ones; false where it is not listed.
 */
export function isMotion(S, g, at = [0, 0, 1]) {
  let A = null, best = Infinity;
  for (const t of S.tiles) { const d = t.Mc[8] * at[2] - t.Mc[2] * at[0] - t.Mc[5] * at[1]; if (d < best) { best = d; A = t; } }
  if (!A) return false;
  const image = mul(g, A.Mc);
  return S.tiles.some((B) => B.kind === A.kind && matDiff(B.Mc, image) < 1e-6);
}

/** The copy of each point feature nearest the middle: { [letter]: point } (for names in a picture). */
export function nearestCopies(S) {
  const out = {};
  for (const q of S.points) if (!out[q.letter] || q.p[2] < out[q.letter].p[2]) out[q.letter] = q;
  return out;
}

export { side, meet, mdot, PointIndex, LineIndex };
