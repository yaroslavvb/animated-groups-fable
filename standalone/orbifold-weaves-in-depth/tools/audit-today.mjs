// audit-today.mjs — what the Fenchel–Nielsen page's Weave draws today, at the worktree's commit.
//
// The page's own modules are read unchanged (../../fenchel-nielsen/src). page.js needs a DOM, so its weaveOf is
// repeated here call for call (its constants and the options of its groupsOf call are copied, page.js:619-689); the
// copy is checked against the built page in a browser, class by class and colour by colour on the screen.
//
//   node tools/audit-today.mjs                  everything: the 23 surfaces, the sweeps, the built page in Chrome,
//                                               the pictures, the prints of the site, the notes
//   node tools/audit-today.mjs --no-browser     the node part only, against the last browser results if any (kept whole
//                                               in the scratch folder, build/audit-today/live-raw.json)
//   node tools/audit-today.mjs --only 3333,o33  the node part on a few surfaces, printed short; nothing written
//                                               (--sweep adds the sweeps of those of them that have one)
//
// Writes (paths from the study folder):
//   data/facts/today.json        the facts: words, window, the 23 surfaces, the sweeps, the live check, the prints
//   data/tables/today.html       the table of the 23 surfaces
//   data/tables/prints.html      the weave-like prints of the site, each re-read at this commit
//   data/facts/audit-notes.json  where a code comment or README says other than what the code does, still true here
//   figures/today-<sig>.webp     the page's own Weave on six surfaces, 720 px square (+ figures/today-<sig>.json, whose
//                                "alt" is the picture's alt, written by pictureAlt from the facts beside it)
//
// Words. A CLASS is a closed geodesic the engine keeps (weave.js); it is IN SIGHT if its band has a width and at least
// one of its lines is drawn (disc.js leaves out a band under BAND_MIN = 0.6 px where it is widest). A class's TYPE is
// what its colour says before the shading by length: the branch of weaving.js groupsOf and colorOf that coloured it (a
// funnel's or a mirror's own colour, its place in a loose list, the handles it runs through, a handle's waist, or what
// it parts: a way of parting the point features, one point feature alone on a side, none on a side, or nothing). The
// facts keep the word; the tables call it the band's KIND, since the page's text keeps "type" for a way of parting
// the point features, two or more a side (the keys "parts:"). The COLOURS SHOWN are the colours painted, after
// shading; the facts name them as the engine does (lib/engine.mjs COLOUR_NAMES), the tables and alts as the page's
// text does (colourWord). The DEFAULT STATE is the state the page opens a surface in (the page's word; not "opening").
//
// Needs: node 18+, Chrome (CHROME_BIN), Playwright (PLAYWRIGHT_MJS, else `playwright`, else the codex runtime's copy),
// cwebp and dwebp (CWEBP_BIN, DWEBP_BIN). Nothing is written under standalone/fenchel-nielsen.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STUDY = path.resolve(HERE, '..');
const ROOT = path.resolve(STUDY, '../..');
const FN = path.join(ROOT, 'standalone/fenchel-nielsen/src');
const SITE = path.join(ROOT, 'standalone/fenchel-nielsen/site');
const RES = process.env.ORBIFOLD_WEAVES_RES || path.join(os.homedir(), 'drive.unsynced/artifacts/orbifold-weaves');
const SCRATCH = process.env.AUDIT_SCRATCH || path.join(RES, 'build/audit-today');
const BASE = '80d2ecee';                                                      // the commit the order names
const rel = (p) => path.relative(ROOT, p);
const resRel = (p) => (p.startsWith('RES/') ? p : p.startsWith(RES + path.sep) ? 'RES/' + path.relative(RES, p) : path.basename(p)); // written out without the home folder
const mod = (f) => import(pathToFileURL(path.join(FN, f)).href);

const { weave, linesOf, bandOf, crossingsOf } = await mod('weave.js');
const { partOf, rankOf, groupsOf, PARTS, RAMPS, RAMP_STEPS } = await mod('weaving.js');
const { decode, encode, featuresOf, piecesOf, doCut, cutsOf, setLen, setTw, refresh } = await mod('model.js');
const { scene } = await mod('pattern.js');
const { mdot, mcross, dist } = await mod('hyp.js');
const { LEN_MIN, LEN_MAX } = await mod('tree.js');

// ---- page.js and disc.js, copied (page.js:619-644, :674, :710-714; disc.js:89, :95, :117, :130, :349) -----------
const WEAVE = { W0: 0.055 };
const WEAVE_LOOSE = { simple: false, CUT: 1.4, FADE0: 1.15 };
const LOOSE_WIDE = { simple: false, CUT: 2.2, FADE0: 2.1 }, LOOSE_NEXT = { CUT: 1.12, FADE0: 1.02 }, LOOSE_SEEN = 0.25;
const WEAVE_NARROW = 0.032, BAND_MIN = 0.6, SCENE_MAX = 7.4;

// The 23 surfaces of the page's list (SPEC section 3), as the page's address writes them (i for a cusp).
export const SURFACES = ['3333', '2233', '2223', '2345', '22222', '234567', '237', 'o33', 'o3', 'oo', 'o2222', '333*', '33*', '23**', 'o*', '33*23', '22*22', '23i', 'iiii', '22f', 'of', 'fff', '2222'];
const SWEEP = ['3333', '2223', '2345', '22222', 'o3', 'o33', 'o*', '23**'];
const SHOTS = ['3333', '2345', '22222', 'o33', '23**', '237'];
const VIEW = { width: 1440, height: 900, dpr: 2 };                          // the browser window (as the earlier live check)
const CANVAS0 = { w: 798, h: 541 };              // canvas c2 in that window as Chrome read it at 80d2ecee; used only with no browser results

/** A name for files and keys: 23** -> 23ss, 33*23 -> 33s23, o* -> os. */
export const slug = (sig) => sig.replace(/\*/g, 's');
/** The signature as the study writes it: the star U+2217, the cusp ∞. */
export const sigText = (sig) => sig.replace(/\*/g, '∗').replace(/i/g, '∞');

// ---- colours ----------------------------------------------------------------------------------------------------
const HEX_NAMES = { '#0072B2': 'blue', '#D55E00': 'vermilion', '#882E72': 'purple', '#009E73': 'green', '#E69F00': 'amber', '#56B4E9': 'sky', '#CC79A7': 'pink', '#8C6D1F': 'brown', '#56646F': 'gray', '#332288': 'indigo', '#AA4499': 'magenta', '#5E1A4B': 'plum' };
const up = (h) => (h ? h.toUpperCase() : h);
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const hexOf = (c) => '#' + c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('').toUpperCase();
const bits = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };
/** The blends of the handles' ramps (weaving.js shadeOf), each with a name: its two ends and how far along. */
const BLENDS = new Map();
for (const r of RAMPS) for (let i = 0; i + 1 < r.length; i++) for (let s = 1; s < RAMP_STEPS; s++) {
  const t = s / RAMP_STEPS, A = rgb(r[i]), B = rgb(r[i + 1]), h = hexOf(A.map((x, j) => x + (B[j] - x) * t));
  if (!BLENDS.has(h)) BLENDS.set(h, `${HEX_NAMES[up(r[i])]}→${HEX_NAMES[up(r[i + 1])]} ${Math.round(t * 100)}%`);
}
export function colourName(hex) {
  if (!hex) return null;
  return HEX_NAMES[up(hex)] || BLENDS.get(up(hex)) || up(hex);
}
// The words the page's text uses for some colours (prose/today.html: grey and ochre; dark red for the blend #A23E4C,
// on o33, o2222 and oo, and dark blue for #223D96, on oo), so that a table, an alt and the caption under its picture
// name a band alike. The facts keep the engine's names (lib/engine.mjs COLOUR_NAMES, which test/review.test.mjs reads,
// and its blends 'vermilion→purple 67%'), and HEX_NAMES above stays equal to them.
const SAY = { gray: 'grey', brown: 'ochre' };
const SAY_HEX = { '#A23E4C': 'dark red', '#223D96': 'dark blue' };
/** A colour as the page's text names it: grey, ochre, dark red, dark blue, else the engine's name (colourName), a
 *  blend of a handle's ramp that the text does not name by its two ends ('amber-vermilion'). */
export function colourWord(hex, name = colourName(hex)) {
  if (!name) return name;
  return SAY_HEX[up(hex || '')] || SAY[name] || String(name).replace(/^(\w+)→(\w+) \d+%$/, '$1-$2');
}

// ---- the disc of the page for a canvas of W x H css pixels (disc.js) --------------------------------------------
export function discOf(cssW, cssH) {
  const Rpx = Math.max(10, (0.94 * Math.min(cssW, cssH)) / 2), scaleE = Rpx / 2.35;
  return {
    cssW, cssH, Rpx, scaleE,
    radius: (kind) => (kind === 'H' ? Math.min(6.6, 2 * Math.atanh(Math.max(0.5, 1 - 3.2 / Rpx))) : Math.hypot(cssW, cssH) / (2 * scaleE) + 0.5),
    sightOf: (half) => Math.acosh(Math.max(1.01, (2 * half * Rpx) / BAND_MIN - 1)),
    drawn: (kind, l, half) => kind !== 'H' || !(2 * half * Rpx < BAND_MIN * (1 + Math.sqrt(1 + l.n[2] * l.n[2]))),
    widestPx: (kind, l, half) => (kind === 'H' ? (2 * half * Rpx) / (1 + Math.sqrt(1 + l.n[2] * l.n[2])) : 2 * half * scaleE),
  };
}

// ---- page.js weaveOf, for a page opened fresh on the model m ----------------------------------------------------
function looseWeave(m) {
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

/** What the page draws in print=weave for the model m, freshly opened, in the given disc. */
export function pageWeave(m, disc) {
  const t0 = performance.now(), hyp = m.kind === 'H';
  let W = weave(m, null, WEAVE), loose = false;
  if (W.fresh && !(W.lmin > 0)) { const all = looseWeave(m); if (all.lmin > 0) { W = all; loose = true; } }
  const tSearch = performance.now() - t0;
  const feats = featuresOf(m), featAt = new Map(feats.map((x) => [x.key, x]));
  const pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), pointAt = new Map(pointy.map((x, j) => [x.i, j])), colors = pointy.map((x) => x.color);
  const wide = W.kind === 'H' && W.lmin > 0 ? Math.min(1, (WEAVE_NARROW * W.lmin) / (W.W0 || WEAVE.W0)) : 1;
  const sceneR = Math.min(SCENE_MAX, disc.radius(m.kind));
  const R = hyp ? Math.min(sceneR, disc.sightOf((W.W0 || WEAVE.W0) * wide)) : disc.radius(m.kind);
  const raw = scene(m, sceneR);
  const lines = hyp ? linesOf(m, W, raw.tiles || [], R) : linesOf(m, W, null, R);
  const lim = Math.cosh(R - 0.05), pts = [], wit = [];
  for (const c of raw.cones) { const j = pointAt.get(c.f); if (j !== undefined && (!hyp || c.p[2] < lim)) pts.push({ f: j, p: c.p }); }
  for (const c of raw.cusps || []) { const j = pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  if (hyp) for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  const throughOf = (c) => {
    if (!hyp || !c.word) return 0;
    let b = 0, n = null;
    for (const [id, q] of Object.entries(m.st.cuts)) if (q.o !== undefined) { n = n || crossingsOf(m, c); if ((n[id] || 0) & 1) b |= 1 << q.o; }
    return b;
  };
  const plain = (c) => hyp && c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined;
  const ownFeat = (c) => { const q = hyp && c.cut !== undefined ? m.st.cuts[c.cut] : null; return q && (q.open || q.mir !== undefined) ? featAt.get('c' + c.cut) || null : null; };
  const own = (c) => { const x = ownFeat(c); return x ? x.color : null; };
  const memo = new Map(), grow = wide < 1 ? () => wide : null;
  const groups = groupsOf(W, lines, bandOf, pts, pointAt.size, memo, { colors, loose, through: throughOf, plain, own, wit, grow });
  const tAll = performance.now() - t0;
  const byK = new Map();
  for (const l of lines) { let a = byK.get(l.k); if (!a) byK.set(l.k, (a = [])); a.push(l); }
  const letter = (j) => (pointy[j] ? pointy[j].name[0] : '?');
  function typeOf(c, k) {
    const x = ownFeat(c);
    if (x) return { key: 'own:' + x.name, says: `the ${x.kind === 'funnel' ? 'funnel' : 'mirror'} ${x.name} itself, in its own colour` };
    if (loose) return { key: 'loose:' + (k % PARTS.length), says: 'a shortest closed geodesic of a rigid sphere, coloured by its place in the list' };
    if (c.mirror) return { key: 'mirror', says: 'a mirror with no colour of its own' };
    const b = memo.fam ? memo.fam.get(c.key) || 0 : 0;
    if (b > 0) return { key: 'through:' + b, says: 'runs through handle' + (bits(b) > 1 ? 's ' : ' ') + [...Array(8).keys()].filter((i) => (b >> i) & 1).map((i) => i + 1).join(' and ') };
    if (plain(c)) return { key: 'plain', says: 'a handle\'s waist: divides nothing' };
    const part = partOf(lines, k, pts, pointAt.size, wit);
    if (!part) return { key: 'untold', says: 'nothing in sight to tell it by' };
    if (!part.sep) return { key: 'plain', says: 'divides nothing, through no handle' };
    const r = rankOf(part, pointAt.size), nF = pointAt.size, full = (1 << nF) - 1;
    const A = [...Array(nF).keys()].filter((j) => !((part.mask >> j) & 1)), B = [...Array(nF).keys()].filter((j) => (part.mask >> j) & 1);
    if (r >= 0) return { key: 'parts:' + A.map(letter).join('') + '|' + B.map(letter).join(''), says: 'parts the point features ' + A.map(letter).join('') + ' | ' + B.map(letter).join(''), rank: r };
    const mm = part.mask, lone = bits(mm) === 1 ? mm : bits(~mm & full) === 1 ? ~mm & full : 0;
    if (lone) { const j = Math.round(Math.log2(lone)); return { key: 'lone:' + (pointy[j] ? pointy[j].name : j), says: 'one point feature alone on a side, ' + (pointy[j] ? pointy[j].name : j) }; }
    return { key: 'alone', says: 'no point feature on one side' };
  }
  const classes = W.classes.map((c, k) => {
    const half0 = bandOf(W, k).half, half = half0 * (grow ? wide : 1), ls = byK.get(k) || [];
    const drawnLines = half > 0 ? ls.filter((l) => disc.drawn(m.kind, l, half)) : [];
    const painted = memo.shown ? memo.shown.get(c.key) || null : null, kind = memo.get(c.key) || null;
    return { k, key: c.key, len: c.len, ratio: W.lmin > 0 ? c.len / W.lmin : null, half0, half, simple: c.simple !== false, mirror: !!c.mirror, cut: c.cut === undefined ? null : c.cut, listed: ls.length, drawn: drawnLines.length, widestPx: drawnLines.reduce((a, l) => Math.max(a, disc.widestPx(m.kind, l, half)), 0), painted, kind, type: half > 0 ? typeOf(c, k) : null, lines: drawnLines };
  });
  const shown = classes.filter((c) => c.drawn > 0);
  return { m, W, loose, wide, R, sceneR, raw, lines, pts, wit, memo, groups, classes, shown, pointy, feats, tSearch, tAll };
}

// ---- where the drawn lines cross ----------------------------------------------------------------------------------
/** The drawn lines and every point where two of them meet within the picture: { drawn, X }, X of { i, j, p }. */
function meetsOf(P, disc) {
  const { m } = P, hyp = m.kind === 'H', drawn = [];
  for (const c of P.shown) for (const l of c.lines) drawn.push({ ...l, k: c.k, colour: c.painted });
  const X = [];
  if (hyp) {
    const zmax = Math.cosh(P.R);
    for (let i = 0; i < drawn.length; i++) for (let j = i + 1; j < drawn.length; j++) {
      const a = drawn[i].n, b = drawn[j].n;
      if (!(Math.abs(mdot(a, b)) < 1 - 1e-9)) continue;
      const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
      if (!(s > 0)) continue;
      const kk = (q[2] < 0 ? -1 : 1) / Math.sqrt(s), p = [q[0] * kk, q[1] * kk, q[2] * kk];
      if (p[2] > zmax) continue;
      X.push({ i, j, p });
    }
  } else {
    const hx = disc.cssW / (2 * disc.scaleE), hy = disc.cssH / (2 * disc.scaleE);   // the plane fills the canvas
    for (let i = 0; i < drawn.length; i++) for (let j = i + 1; j < drawn.length; j++) {
      const a = drawn[i], b = drawn[j], d = a.t[0] * b.t[1] - a.t[1] * b.t[0];
      if (Math.abs(d) < 1e-9) continue;
      const s = ((b.p[0] - a.p[0]) * b.t[1] - (b.p[1] - a.p[1]) * b.t[0]) / d, p = [a.p[0] + s * a.t[0], a.p[1] + s * a.t[1], 1];
      if (Math.abs(p[0]) > hx || Math.abs(p[1]) > hy) continue;
      X.push({ i, j, p });
    }
  }
  return { drawn, X };
}
export function arrangement(P, disc, { nearestPair = true } = {}) {
  const { m } = P, hyp = m.kind === 'H', { drawn, X } = meetsOf(P, disc);
  const D = hyp ? dist : (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const TOL = 1e-6, CELL = 1e-4, grid = new Map(), clusters = [];
  for (const x of X) {
    const u = hyp ? x.p[0] / (1 + x.p[2]) : x.p[0], v = hyp ? x.p[1] / (1 + x.p[2]) : x.p[1], iu = Math.floor(u / CELL), iv = Math.floor(v / CELL);
    let hit = null;
    for (let a = -1; a <= 1 && !hit; a++) for (let b = -1; b <= 1 && !hit; b++) {
      const cell = grid.get(iu + a + ':' + (iv + b));
      if (cell) for (const cl of cell) if (D(cl.p, x.p) < TOL) { hit = cl; break; }
    }
    if (hit) { hit.lines.add(x.i); hit.lines.add(x.j); hit.n++; hit.spread = Math.max(hit.spread, D(hit.p, x.p)); continue; }
    const cl = { p: x.p, lines: new Set([x.i, x.j]), n: 1, spread: 0 };
    clusters.push(cl);
    const key = iu + ':' + iv, cell = grid.get(key);
    if (cell) cell.push(cl); else grid.set(key, [cl]);
  }
  const orders = m.st.orders;
  const cones = P.raw.cones.map((c) => ({ p: hyp ? c.p : [c.p[0], c.p[1], 1], order: orders ? orders[c.f] : 2 }));
  const corners = (P.raw.corners || []).filter((c) => c.p).map((c) => ({ p: c.p }));
  const whereOf = (p) => { for (const c of cones) if (D(c.p, p) < 1e-6) return 'at a cone point of order ' + c.order; for (const c of corners) if (D(c.p, p) < 1e-6) return 'at a corner'; return 'off the features'; };
  let most = drawn.length ? (X.length ? 2 : 1) : 0, multi = 0, sameClass = 0, sameColour = 0, spread = 0, nearest = Infinity;
  const where = {}, hist = {};
  for (const cl of clusters) {
    const k = cl.lines.size;
    hist[k] = (hist[k] || 0) + 1;
    if (k > most) most = k;
    if (k >= 3) { multi++; spread = Math.max(spread, cl.spread); const w = k + ' lines ' + whereOf(cl.p); where[w] = (where[w] || 0) + 1; }
  }
  // (how far apart two distinct meeting points come: a cluster that is merely close would show here)
  if (nearestPair && clusters.length < 4000) for (let i = 0; i < clusters.length; i++) for (let j = i + 1; j < clusters.length; j++) { const d = D(clusters[i].p, clusters[j].p); if (d < nearest) nearest = d; }
  for (const x of X) { if (drawn[x.i].k === drawn[x.j].k) sameClass++; if (drawn[x.i].colour === drawn[x.j].colour) sameColour++; }
  return { linesDrawn: drawn.length, crossings: X.length, crossingsOfTwoClasses: X.length - sameClass, crossingsOfOneClass: sameClass, crossingsOfOneColour: sameColour, points: clusters.length, linesThroughAPoint: hist, mostLinesThroughAPoint: most, pointsWithThreeOrMore: multi, generalPosition: multi === 0, whereThreeOrMore: where, spreadOfMultiplePoints: multi ? +spread.toExponential(2) : null, nearestTwoPoints: Number.isFinite(nearest) ? +nearest.toExponential(3) : null, within: hyp ? 'the radius R about the middle' : 'the canvas' };
}
/** Three drawn lines whose three crossings lie within `tol` of one another but not at one point: a triple point
 *  missed. Returns how many such triples the picture holds and, for the one nearest the middle (where the picture is
 *  largest): the colours of its three lines (the engine's names), how far apart its crossings lie on the surface and on
 *  the canvas (css px, as the page draws it), how far it lies from the middle, and the point feature nearest it. null
 *  if there is none, or on the flat plane. */
export function nearMissOf(P, disc, tol = 0.01) {
  if (P.m.kind !== 'H') return null;
  const { drawn, X } = meetsOf(P, disc), at = new Map(), byLine = new Map();
  for (const x of X) {
    at.set(x.i + ':' + x.j, x);
    for (const i of [x.i, x.j]) { let a = byLine.get(i); if (!a) byLine.set(i, (a = [])); a.push(x); }
  }
  const disk = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
  const px = (p, q) => { const a = disk(p), b = disk(q); return disc.Rpx * Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const found = new Map();
  for (const [i, xs] of byLine) for (let s = 0; s < xs.length; s++) for (let t = s + 1; t < xs.length; t++) {
    const x = xs[s], y = xs[t], a = x.i === i ? x.j : x.i, b = y.i === i ? y.j : y.i;
    if (a === b) continue;
    const z = at.get(Math.min(a, b) + ':' + Math.max(a, b)), key = [i, a, b].sort((u, v) => u - v).join(':');
    if (!z || found.has(key)) continue;
    const sides = [dist(x.p, y.p), dist(x.p, z.p), dist(y.p, z.p)].sort((u, v) => u - v);
    if (!(sides[0] > 1e-6 && sides[2] < tol)) continue;          // (three through one point are arrangement's triple points)
    const sum = [0, 1, 2].map((k) => x.p[k] + y.p[k] + z.p[k]), n = Math.sqrt(sum[2] * sum[2] - sum[0] * sum[0] - sum[1] * sum[1]);
    const mid = sum.map((v) => v / n);
    found.set(key, { lines: key.split(':').map(Number), sides, mid, px: [px(x.p, y.p), px(x.p, z.p), px(y.p, z.p)].sort((u, v) => u - v) });
  }
  if (!found.size) return null;
  const T = [...found.values()].sort((u, v) => u.mid[2] - v.mid[2])[0];
  let beside = null;
  for (const q of P.pts) { const d = dist(q.p, T.mid); if (!beside || d < beside.d) beside = { feature: P.pointy[q.f] ? P.pointy[q.f].name : String(q.f), d }; }
  const hexes = T.lines.map((j) => up(drawn[j].colour));
  return { tol, triples: found.size, colours: hexes.map(colourName), hexes, sides: T.sides.map((v) => +v.toFixed(6)), fromMiddle: +Math.acosh(T.mid[2]).toFixed(3), pxApart: T.px.map((v) => +v.toFixed(2)), beside: beside ? { feature: beside.feature, distance: +beside.d.toFixed(4) } : null };
}

// ---- the models -----------------------------------------------------------------------------------------------------
/** The model a page opened on the bare address #k=<sig> shows. */
export function bareModel(sig) { const m = decode('k=' + sig); if (!m) throw new Error('the page cannot open ' + sig); return m; }
/** The same surface cut into pairs of pants, every cut made (RES/design/render/page-scene.mjs generic(sig, 0)). */
export function pantsModel(sig) {
  const m = bareModel(sig);
  for (let k = 0; k < 8; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; doCut(m, open.ends[0], open.ends[1]); }
  return m;
}
/** The first card that has both a Length and a Twist (a mirror, a funnel's cuff and a crown's neck have no Twist). */
function firstTwistable(m) {
  if (m.kind === 'E') return cutsOf(m)[0] || null;
  return cutsOf(m).find((c) => c.mir === undefined && c.crown === undefined && !c.open) || null;
}

// ---- one surface at its default state ---------------------------------------------------------------------------------
const sortedSig = (P) => JSON.stringify(P.classes.filter((c) => c.half > 0).map((c) => [+c.len.toFixed(6), up(c.painted || c.kind || '')]).sort());
export function surfaceFacts(sig, disc) {
  const m = bareModel(sig), P = pageWeave(m, disc), A = arrangement(P, disc);
  const Pp = pageWeave(pantsModel(sig), disc);
  const types = new Map(), colours = new Map();
  for (const c of P.shown) {
    if (c.type) { const t = types.get(c.type.key) || { key: c.type.key, says: c.type.says, classes: 0, colours: new Set() }; t.classes++; t.colours.add(c.painted); types.set(c.type.key, t); }
    const col = colours.get(c.painted) || { hex: up(c.painted), name: colourName(c.painted), classes: 0, lines: 0, widestPx: 0, types: new Set() };
    col.classes++; col.lines += c.drawn; col.widestPx = Math.max(col.widestPx, c.widestPx); if (c.type) col.types.add(c.type.key);
    colours.set(c.painted, col);
  }
  const pile = [];
  for (const g of P.groups) if (P.shown.some((c) => c.painted === g.color)) pile.push({ hex: up(g.color), name: colourName(g.color), z: +(+g.z).toFixed(4) });
  // (other window sizes: does a band's colour depend on how much of the pattern is in sight?)
  const sizes = {};
  for (const [name, w, h] of [['phone', 358, 358], ['large', 900, 900]]) {
    const Q = pageWeave(bareModel(sig), discOf(w, h)), at = new Map(Q.classes.map((c) => [c.key, c]));
    const differ = P.classes.filter((c) => c.half > 0 && at.has(c.key) && at.get(c.key).half > 0 && up(at.get(c.key).painted) !== up(c.painted) && at.get(c.key).drawn > 0 && c.drawn > 0);
    sizes[name] = { canvas: [w, h], inSight: Q.shown.length, colours: new Set(Q.shown.map((c) => c.painted)).size, differ: differ.map((c) => ({ key: c.key, len: +c.len.toFixed(5), here: colourName(c.painted), there: colourName(at.get(c.key).painted), typeHere: c.type && c.type.key, typeThere: at.get(c.key).type && at.get(c.key).type.key })) };
  }
  return {
    sig, text: sigText(sig), slug: slug(sig), kind: m.kind, address: encode(m), pantsAddress: encode(Pp.m), sameWeaveCutIntoPants: sortedSig(P) === sortedSig(Pp),
    features: P.feats.map((x) => ({ name: x.name, kind: x.kind, colour: up(x.color), colourName: colourName(x.color) })), pointFeatures: P.pointy.length, loose: P.loose,
    lmin: P.W.lmin, cutInForce: P.W.cut || null, fade0InForce: P.W.fade0 || null, capped: P.W.capped || null, narrow: +P.wide.toFixed(5), halfWidth: +(WEAVE.W0 * P.wide).toFixed(5), R: +P.R.toFixed(4), sceneR: +P.sceneR.toFixed(4),
    kept: P.W.classes.length, withWidth: P.classes.filter((c) => c.half > 0).length, inSight: P.shown.length,
    colours: colours.size, colourList: [...colours.values()].map((c) => ({ ...c, widestPx: +c.widestPx.toFixed(2), types: [...c.types] })),
    types: types.size, typeList: [...types.values()].map((t) => ({ ...t, colours: [...t.colours].map(colourName) })),
    colourCollisions: [...colours.values()].filter((c) => c.types.size > 1).map((c) => ({ colour: c.name, types: [...c.types] })),
    pile,
    classes: P.classes.filter((c) => c.half > 0).map((c) => ({ key: c.key, len: +c.len.toFixed(5), ratio: c.ratio === null ? null : +c.ratio.toFixed(4), half: +c.half.toFixed(5), simple: c.simple, mirror: c.mirror, cut: c.cut, listed: c.listed, drawn: c.drawn, widestPx: +c.widestPx.toFixed(2), colour: up(c.painted), colourName: colourName(c.painted), type: c.type ? c.type.key : null })),
    ...A,
    otherWindows: sizes,
    msNode: { search: +P.tSearch.toFixed(1), page: +P.tAll.toFixed(1) },
  };
}

// ---- the sweeps: the first card's Length x Twist ------------------------------------------------------------------------
export const LENGTHS = Array.from({ length: 9 }, (_, i) => +(LEN_MIN * Math.pow(LEN_MAX / LEN_MIN, i / 8)).toFixed(4));
export const TWISTS = Array.from({ length: 10 }, (_, i) => +(-0.5 + i / 10).toFixed(1));
export function sweepFacts(sig, disc) {
  const base = pantsModel(sig), card = firstTwistable(base);
  if (!card) throw new Error(sig + ': no card with a Twist');
  const no = cutsOf(base).findIndex((c) => c.id === card.id) + 1, states = [];
  for (const L of LENGTHS) for (const T of TWISTS) {
    const m = pantsModel(sig);
    setLen(m, card.id, L, true); setTw(m, card.id, T, true); refresh(m);
    const addr = encode(m), P = pageWeave(decode(addr), disc);
    const cols = [...new Set(P.shown.map((c) => up(c.painted)))], types = [...new Set(P.shown.map((c) => c.type && c.type.key))].sort();
    const A = arrangement(P, disc, { nearestPair: false });
    states.push({ L, T, address: addr, lmin: P.W.lmin > 0 ? +P.W.lmin.toFixed(4) : null, loose: P.loose, inSight: P.shown.length, colours: cols.length, colourNames: cols.map(colourName), types: types.length, typeKeys: types, crossingsOfTwoClasses: A.crossingsOfTwoClasses, most: A.mostLinesThroughAPoint, generalPosition: A.generalPosition });
  }
  return { sig, card: { no, id: card.id, kind: card.o !== undefined ? 'a handle\'s waist' : 'a cut', len0: +(+card.len).toFixed(4), tw0: card.tw }, states };
}
/** The types a sphere with point features alone can show: every way of parting them, two or more a side. */
function partitionTypes(sig) {
  const m = bareModel(sig), feats = featuresOf(m), pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), nF = pointy.length;
  if (m.kind !== 'H' || pointy.length !== feats.length) return null;
  const out = [], full = (1 << nF) - 1;
  for (let mask = 2; mask < full; mask += 2) {
    const b = bits(mask);
    if (Math.min(b, nF - b) < 2) continue;
    const A = [...Array(nF).keys()].filter((j) => !((mask >> j) & 1)), B = [...Array(nF).keys()].filter((j) => (mask >> j) & 1);
    out.push('parts:' + A.map((j) => pointy[j].name[0]).join('') + '|' + B.map((j) => pointy[j].name[0]).join(''));
  }
  return out.sort();
}
function sweepSummary(sw, expect) {
  const S = sw.states, seen = [...new Set(S.flatMap((s) => s.typeKeys))].sort(), all = expect || seen;
  const hist = {};
  for (const s of S) hist[s.colours] = (hist[s.colours] || 0) + 1;
  return {
    sig: sw.sig, text: sigText(sw.sig), card: sw.card, states: S.length, lengths: LENGTHS, twists: TWISTS,
    oneColour: S.filter((s) => s.colours === 1).length, oneType: S.filter((s) => s.types === 1).length, noBand: S.filter((s) => s.inSight === 0).length,
    allTypes: S.filter((s) => all.every((t) => s.typeKeys.includes(t))).length, typesCounted: all,
    typesCountedFrom: expect ? 'every way of parting the point features, two or more a side' : 'every type seen in the 90 states',
    typesSeen: seen, coloursHistogram: hist, mostColours: Math.max(...S.map((s) => s.colours)), mostTypes: Math.max(...S.map((s) => s.types)),
    generalPosition: S.filter((s) => s.inSight > 0 && s.generalPosition).length, mostLinesThroughAPoint: Math.max(...S.map((s) => s.most)), bandsCross: S.filter((s) => s.crossingsOfTwoClasses > 0).length,
    oneColourByLength: LENGTHS.map((L) => S.filter((s) => s.L === L && s.colours === 1).length),
    allTypesByLength: LENGTHS.map((L) => S.filter((s) => s.L === L && all.every((t) => s.typeKeys.includes(t))).length),
  };
}

// ---- the node part --------------------------------------------------------------------------------------------------
export async function nodePart({ sigs = SURFACES, sweeps = SWEEP, canvas = CANVAS0, quiet = false } = {}) {
  const disc = discOf(canvas.w, canvas.h), surfaces = {}, sweep = {};
  for (const sig of sigs) {
    const t0 = performance.now(), f = (surfaces[slug(sig)] = surfaceFacts(sig, disc));
    if (!quiet) process.stderr.write(`${sig.padEnd(7)} kept ${String(f.kept).padStart(3)}  in sight ${String(f.inSight).padStart(3)}  colours ${f.colours}  types ${f.types}  most ${f.mostLinesThroughAPoint}  crossings ${f.crossings} (${(performance.now() - t0).toFixed(0)} ms)\n`);
  }
  for (const sig of sweeps) {
    const t0 = performance.now(), sw = sweepFacts(sig, disc), S = sweepSummary(sw, partitionTypes(sig));
    sweep[slug(sig)] = { ...S, stateList: sw.states };
    if (!quiet) process.stderr.write(`sweep ${sig.padEnd(6)} card ${S.card.no}  one colour ${S.oneColour}/90  all types ${S.allTypes}/90 of ${S.typesCounted.length}  (${((performance.now() - t0) / 1000).toFixed(1)} s)\n`);
  }
  return { disc, canvas, surfaces, sweep };
}

// ---- the built page in Chrome ----------------------------------------------------------------------------------------
async function loadPlaywright() {
  const tries = [process.env.PLAYWRIGHT_MJS, 'playwright', path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')];
  for (const t of tries) {
    if (!t) continue;
    try { return { pw: await import(t.startsWith('/') ? pathToFileURL(t).href : t), from: t.startsWith('/') ? t.replace(os.homedir(), '~') : t }; } catch { /* the next */ }
  }
  return null;
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
function serve(dir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]), p = path.join(dir, u === '/' ? 'index.html' : u);
      if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(p).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, close: () => new Promise((r) => { server.closeAllConnections && server.closeAllConnections(); server.close(r); }) }));
  });
}
// (counts the colours of a picture, in the page: the picture as a PNG; the plates of the names and what lies outside
// the disc left out)
const HISTOGRAM = async ({ b64, masks, disc }) => {
  const img = new Image();
  img.src = 'data:image/png;base64,' + b64;
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(img, 0, 0);
  const W = cv.width, H = cv.height, d = cx.getImageData(0, 0, W, H).data, hist = new Map();
  let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (disc && (x - disc.x) * (x - disc.x) + (y - disc.y) * (y - disc.y) > disc.r * disc.r) continue;
    let out = false;
    for (const m of masks) if (x >= m.x0 && x < m.x1 && y >= m.y0 && y < m.y1) { out = true; break; }
    if (out) continue;
    const i = 4 * (y * W + x), key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    hist.set(key, (hist.get(key) || 0) + 1); n++;
  }
  return { W, H, n, top: [...hist.entries()].filter(([, c]) => c >= 6).sort((a, b) => b[1] - a[1]).slice(0, 4000) };
};
// (the same picture, for a few colours: the pixels within `tol` of each, and their 8-connected blobs, largest first;
// tells a small mark at a cone point from a comma)
const BLOBS = async ({ b64, masks, disc, colours, tol }) => {
  const img = new Image();
  img.src = 'data:image/png;base64,' + b64;
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(img, 0, 0);
  const W = cv.width, H = cv.height, d = cx.getImageData(0, 0, W, H).data, out = {};
  const kept = (x, y) => !(disc && (x - disc.x) * (x - disc.x) + (y - disc.y) * (y - disc.y) > disc.r * disc.r) && !masks.some((m) => x >= m.x0 && x < m.x1 && y >= m.y0 && y < m.y1);
  for (const hex of colours) {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16), on = new Uint8Array(W * H);
    let px = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (Math.abs(d[4 * i] - r) <= tol && Math.abs(d[4 * i + 1] - g) <= tol && Math.abs(d[4 * i + 2] - b) <= tol && kept(x, y)) { on[i] = 1; px++; }
    }
    const blobs = [], seen = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      if (!on[i] || seen[i]) continue;
      const stack = [i];
      seen[i] = 1;
      let n = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
      while (stack.length) {
        const q = stack.pop(), x = q % W, y = (q - x) / W;
        n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy, j = Y * W + X;
          if (X >= 0 && Y >= 0 && X < W && Y < H && on[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
        }
      }
      blobs.push({ px: n, across: Math.max(x1 - x0, y1 - y0) + 1, at: [(x0 + x1) >> 1, (y0 + y1) >> 1] });
    }
    blobs.sort((a, b2) => b2.px - a.px);
    out[hex] = { px, blobs: blobs.length, widest: blobs.reduce((a, q) => Math.max(a, q.across), 0), largest: blobs.slice(0, 6) };
  }
  return out;
};
const HIDE = '#cut, #lane-hint, .lane-hint { visibility: hidden !important; }';
async function openPrint(ctx, port, hash, print) {
  const page = await ctx.newPage(), errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('page error: ' + String(e.message).slice(0, 300)));
  const url = `http://127.0.0.1:${port}/index.html#${hash}` + (print === 'chain' ? '' : `&print=${print}`);
  await page.goto(url, { waitUntil: 'load' });
  const ok = await page.waitForFunction((p) => window.fn && window.fn.state && window.fn.state().print === p, print, { timeout: 20000 }).then(() => true, () => false);
  await page.addStyleTag({ content: HIDE });
  // (at rest: nothing moving, the names come in)
  const rest = await page.waitForFunction(() => { const s = window.fn.state(); return !s.moving && !s.settling; }, null, { timeout: 8000, polling: 100 }).then(() => true, () => false);
  await page.waitForTimeout(400);
  return { page, errors, ok, rest, url };
}
async function histogramOf(page, rect, opts) {
  const png = await page.screenshot({ clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h } });
  return { png, ...(await page.evaluate(HISTOGRAM, { b64: png.toString('base64'), ...opts })) };
}
const platesOf = (names, dpr) => names.filter((t) => t.seen > 0.004).map((t) => ({ x0: dpr * (t.x - 34), x1: dpr * (t.x + 34), y0: dpr * (t.y - 12), y1: dpr * (t.y + 12) }));
// (what the page shows in print=weave, read from the page: its own weave, its canvas, and the colours on the screen)
async function readWeave(page, rest) {
  const info = await page.evaluate(() => {
    const r = document.getElementById('c2').getBoundingClientRect(), s = window.fn.state(), w = window.fn.weave();
    return { rect: { x: r.x, y: r.y, w: r.width, h: r.height }, state: { sig: s.sig, kind: s.kind, address: s.address, print: s.print, pane: s.pane, chainGL: s.chainGL, listed: s.listed }, weave: w, radius: window.fn.disc.radius(), Rpx: window.fn.disc.Rpx(), names: window.fn.names() };
  });
  const masks = platesOf(info.names, VIEW.dpr);
  const disc = info.state.kind === 'H' ? { x: (VIEW.dpr * info.rect.w) / 2, y: (VIEW.dpr * info.rect.h) / 2, r: VIEW.dpr * info.Rpx - 3 } : null;
  const h = await histogramOf(page, info.rect, { masks, disc });
  return { rest, ...info, names: undefined, plates: masks.length, histogram: { W: h.W, H: h.H, n: h.n, top: h.top } };
}
/** One Chrome and a static server for the run; closed by close(). */
export async function openBrowser() {
  const got = await loadPlaywright();
  if (!got) return null;
  const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const server = await serve(SITE);
  const browser = await got.pw.chromium.launch({ executablePath: fs.existsSync(CHROME) ? CHROME : undefined, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--force-color-profile=srgb'] });
  const ctx = await browser.newContext({ viewport: { width: VIEW.width, height: VIEW.height }, deviceScaleFactor: VIEW.dpr, colorScheme: 'light', serviceWorkers: 'block' });
  fs.mkdirSync(SCRATCH, { recursive: true });
  const B = {
    info: { ran: true, playwrightFrom: got.from, chrome: browser.version(), page: rel(path.join(SITE, 'index.html')), served: 'a static server on 127.0.0.1 for the run, service workers blocked', viewport: VIEW },
    /** The 23 surfaces at their default state, with a picture of those in `shots`. */
    async defaults(sigs = SURFACES, shots = SHOTS) {
      const surfaces = {}, pictures = {};
      for (const sig of sigs) {
        const t0 = Date.now(), { page, errors, ok, rest } = await openPrint(ctx, server.port, 'k=' + sig, 'weave');
        const rec = { ok, errors, ...(await readWeave(page, rest)) };
        rec.ms = Date.now() - t0;
        if (shots.includes(sig)) {
          const side = Math.min(rec.rect.w, rec.rect.h), clip = { x: rec.rect.x + (rec.rect.w - side) / 2, y: rec.rect.y + (rec.rect.h - side) / 2, width: side, height: side };
          const file = path.join(SCRATCH, `today-${slug(sig)}.png`);
          fs.writeFileSync(file, await page.screenshot({ clip }));
          pictures[slug(sig)] = { png: file, clipCss: clip };
        }
        surfaces[slug(sig)] = rec;
        process.stderr.write(`live ${sig.padEnd(7)} ${ok ? 'weave' : 'NO WEAVE'} ${rest ? 'at rest' : 'NOT AT REST'} classes ${rec.weave ? rec.weave.classes.length : '-'} errors ${errors.length} (${rec.ms} ms)\n`);
        await page.close();
      }
      return { surfaces, shots: pictures };
    },
    /** States of the sweeps, opened from their addresses. */
    async states(list) {
      const out = {};
      for (const { key, address } of list) {
        const { page, errors, ok, rest } = await openPrint(ctx, server.port, address, 'weave');
        out[key] = { ok, errors, address, ...(await readWeave(page, rest)) };
        process.stderr.write(`live ${key}: ${ok ? 'weave' : 'NO WEAVE'} classes ${out[key].weave ? out[key].weave.classes.length : '-'}\n`);
        await page.close();
      }
      return out;
    },
    /** Other prints, for the notes: who draws Rings (WebGL or the 2D canvas), and the colours of the commas. */
    async prints(list = [['3333', 'rings'], ['o33', 'rings'], ['3333', 'chain'], ['3333', 'commas']]) {
      const out = {};
      for (const [sig, print] of list) {
        const { page, errors, ok, rest } = await openPrint(ctx, server.port, 'k=' + sig, print);
        const info = await page.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(), s = window.fn.state(); return { rect: { x: r.x, y: r.y, w: r.width, h: r.height }, state: { print: s.print, pane: s.pane, chainGL: s.chainGL, listed: s.listed, address: s.address }, Rpx: window.fn.disc.Rpx(), names: window.fn.names() }; });
        const disc = { x: (VIEW.dpr * info.rect.w) / 2, y: (VIEW.dpr * info.rect.h) / 2, r: VIEW.dpr * info.Rpx - 3 };
        const masks = platesOf(info.names, VIEW.dpr), h = await histogramOf(page, info.rect, { masks, disc });
        fs.writeFileSync(path.join(SCRATCH, `print-${slug(sig)}-${print}.png`), h.png);
        const ink = h.top.length > 1 ? hexOf([(h.top[1][0] >> 16) & 255, (h.top[1][0] >> 8) & 255, h.top[1][0] & 255]) : null; // the commonest colour after the ground
        const blobs = print === 'commas' ? await page.evaluate(BLOBS, { b64: h.png.toString('base64'), masks, disc, colours: FEATURE_HEX.concat(ink ? [ink] : []), tol: TOL_PX }) : undefined;
        out[`${slug(sig)}-${print}`] = { ok, rest, errors, ...info, names: undefined, histogram: { W: h.W, H: h.H, n: h.n, top: h.top.slice(0, 400) }, blobs };
        process.stderr.write(`live ${sig} ${print}: opened ${ok} chainGL ${info.state.chainGL} pane ${info.state.pane}\n`);
        await page.close();
      }
      return out;
    },
    async close() { await ctx.close(); await browser.close(); await server.close(); },
  };
  return B;
}

// ---- node against the live page -----------------------------------------------------------------------------------------
const TOL_PX = 3, MIN_PX = 40, WIDE_PX = 2;
const FEATURE_HEX = ['#0072B2', '#D55E00', '#009E73', '#882E72'];            // P, Q, R, S on 3333: the colours of their names
const near =(a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
/** Which of the candidate colours a histogram holds: each histogram colour goes to the nearest candidate within TOL_PX. */
function coloursIn(hist, candidates) {
  const C = [...new Set(candidates.map(up))].map((h) => ({ hex: h, c: rgb(h), px: 0 }));
  for (const [key, n] of hist.top) {
    const c = [(key >> 16) & 255, (key >> 8) & 255, key & 255];
    let best = null, bd = Infinity;
    for (const x of C) { const d = near(c, x.c); if (d < bd) { bd = d; best = x; } }
    if (best && bd <= TOL_PX) best.px += n;
  }
  return C.filter((x) => x.px > 0).map((x) => ({ hex: x.hex, name: colourName(x.hex), px: x.px })).sort((a, b) => b.px - a.px);
}
function compareLive(sig, liveRec, disc, m = bareModel(sig)) {
  const P = pageWeave(m, disc);
  const nodeCls = P.W.classes.map((c, k) => ({ key: c.key, len: +c.len.toFixed(6), half: +bandOf(P.W, k).half.toFixed(6), colour: up((P.memo.shown && P.memo.shown.get(c.key)) || P.memo.get(c.key) || '') }));
  const liveCls = (liveRec.weave ? liveRec.weave.classes : []).map((c) => ({ key: c.key, len: +c.len.toFixed(6), half: +c.half.toFixed(6), colour: up(c.color || '') }));
  const S = (a) => a.map((c) => `${c.len}|${c.half}|${c.colour}`).sort();
  const sn = S(nodeCls), sl = S(liveCls), only = (a, b) => a.filter((x) => !b.includes(x));
  const classesAgree = sn.length === sl.length && sn.every((x, i) => x === sl[i]);
  const predicted = [...new Set(P.shown.map((c) => up(c.painted)))];
  const predictedWide = [...new Set(P.shown.filter((c) => c.widestPx >= WIDE_PX).map((c) => up(c.painted)))];
  const featureColours = P.feats.map((x) => up(x.color));
  const found = coloursIn(liveRec.histogram, [...Object.keys(HEX_NAMES), ...predicted, ...featureColours]);
  const onScreen = found.filter((x) => x.px >= MIN_PX).map((x) => x.hex);
  const cuffs = P.feats.filter((x) => x.kind === 'funnel').map((x) => up(x.color));   // (a funnel's cuff is drawn in its colour)
  const missing = predictedWide.filter((h) => !onScreen.includes(h)), unexpected = onScreen.filter((h) => !predicted.includes(h) && !cuffs.includes(h));
  return {
    sig, address: liveRec.state.address, print: liveRec.state.print, opened: liveRec.ok, atRest: liveRec.rest, errors: liveRec.errors,
    canvasCss: [liveRec.rect.w, liveRec.rect.h], RpxLive: liveRec.Rpx, RpxNode: disc.Rpx, radiusLive: liveRec.radius, radiusNode: disc.radius(m.kind),
    classesLive: liveCls.length, classesNode: nodeCls.length, classesAgree, onlyNode: only(sn, sl).slice(0, 6), onlyLive: only(sl, sn).slice(0, 6), keysAgree: JSON.stringify(nodeCls.map((c) => c.key).sort()) === JSON.stringify(liveCls.map((c) => c.key).sort()),
    screen: {
      pixelsCounted: liveRec.histogram.n, platesLeftOut: liveRec.plates, tolerance: TOL_PX, atLeastPx: MIN_PX,
      found: found.filter((x) => x.px >= MIN_PX), faint: found.filter((x) => x.px < MIN_PX),
      predicted: predicted.map(colourName), predictedWide: predictedWide.map(colourName), cuffs: cuffs.map(colourName),
      missing: missing.map(colourName), unexpected: unexpected.map(colourName), agree: missing.length === 0 && unexpected.length === 0,
    },
    agree: classesAgree && missing.length === 0 && unexpected.length === 0,
  };
}

// ---- pictures ---------------------------------------------------------------------------------------------------------
const CWEBP = process.env.CWEBP_BIN || '/usr/local/bin/cwebp', DWEBP = process.env.DWEBP_BIN || '/usr/local/bin/dwebp', MAX_BYTES = 60 * 1024;
function toWebp(png, out) {
  for (const q of [82, 76, 70, 64, 58, 52, 46]) {
    execFileSync(CWEBP, ['-quiet', '-q', String(q), '-m', '6', '-resize', '720', '720', png, '-o', out]);
    const bytes = fs.statSync(out).size;
    if (bytes <= MAX_BYTES) return { bytes, quality: q };
  }
  // (a picture dense with lines: let cwebp find the quality that fits, sharper colour edges)
  execFileSync(CWEBP, ['-quiet', '-size', String(MAX_BYTES - 2000), '-pass', '10', '-m', '6', '-sharp_yuv', '-resize', '720', '720', png, '-o', out]);
  const bytes = fs.statSync(out).size;
  return { bytes, quality: `size-targeted (-size ${MAX_BYTES - 2000} -pass 10 -sharp_yuv)`, over: bytes > MAX_BYTES };
}

// ---- reading the sources at this commit -------------------------------------------------------------------------------
const MISSING = [];
const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT }).toString().trim(); } catch { return null; } };
/** The first line of a file (from the repo's root) that matches: file:line, or a record of the miss. */
function cite(file, pattern) {
  const re = pattern instanceof RegExp ? pattern : new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const abs = path.join(ROOT, file);
  if (!fs.existsSync(abs)) { MISSING.push(`${file} (no such file)`); return { at: `${file} (missing)`, found: false }; }
  const lines = fs.readFileSync(abs, 'utf8').split('\n'), i = lines.findIndex((l) => re.test(l));
  if (i < 0) { MISSING.push(`${file} ${re}`); return { at: `${file} (not found: ${re})`, found: false }; }
  return { at: `${file}:${i + 1}`, file, line: i + 1, found: true };
}
const lastChange = (file) => git('log', '-1', '--format=%h %cs', '--', file);
const mtime = (p) => (fs.existsSync(p) ? fs.statSync(p).mtime.toISOString().slice(0, 10) : null);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const short = (at) => at.replace(/^standalone\/fenchel-nielsen\/src\//, '').replace(/^standalone\/fenchel-nielsen\//, 'fenchel-nielsen/').replace(/^standalone\//, '');

// ---- the prints of the site ---------------------------------------------------------------------------------------------
// A row that decides some crossings over and under, not by a pile, has overUnder (the name the caption gives it), and
// ruleJumps if its rule jumps (Original (Jumps); the Geodesic Weave, which has its rule; the interlinked chainmail,
// which lets its link go past a Length); the caption counts them.
// An orbifold symbol in a row's words is written **3333**: it is set bold.
function printsRows(N, live) {
  const vals = Object.values(N.surfaces), crossOn = vals.filter((f) => f.crossingsOfTwoClasses > 0).length;
  const most = Math.max(...vals.map((f) => f.mostLinesThroughAPoint)), mostAt = vals.filter((f) => f.mostLinesThroughAPoint === most).map((f) => f.text);
  const rings = live && live.ran ? live.prints['3333-rings'] : null, lab = N.lab;
  const FNS = 'standalone/fenchel-nielsen/src/', PP = 'standalone/pqrs-pillows/src/', PW = 'docs/pqrs-weaves/', PV = 'docs/pqrs-visualizations/', PG = 'standalone/spherical-pillow-playground/src/', LAB = 'standalone/sixty-hz-lab/src/';
  const rows = [
    { page: 'Fenchel–Nielsen', href: '../fenchel-nielsen-cut.html#k=3333&print=weave', print: 'Weave', strands: 'a band along each closed geodesic the engine keeps: the simple ones up to 1.9 times the shortest, narrowing to nothing from 1.35 times; on a sphere with three features the shortest closed geodesics, which cross themselves', crossing: 'a pile: each colour is one fill, laid over the colours before it in a fixed order; within a colour no band is on top', colour: 'what the band parts (one colour for each way of dividing the point features); the handles it runs through, shaded along a ramp by length; a mirror\'s or funnel\'s own colour; grey for none', remark: `computed today: at the default state bands of two classes cross on ${crossOn} of 23 surfaces, up to ${most} lines meet at one point (${mostAt.map((t) => `**${t}**`).join(', ')}), and no crossing is decided band by band`, status: 'computed', cites: [[FNS + 'weave.js', /export const CUT = 1\.9, FADE0 = 1\.35/], [FNS + 'weaving.js', /Why a pile and not a weave/], [FNS + 'disc.js', /BAND_MIN \* \(1 \+ Math\.sqrt/], [FNS + 'page.js', /const WEAVE = \{ W0: 0\.055 \}/]] },
    { page: 'Fenchel–Nielsen', href: '../fenchel-nielsen-cut.html#k=3333&print=chain', print: 'Voronoi chainmail (the default print)', strands: 'a closed collar round each copy of every feature: the rim of its Voronoi cell, pushed out to 1.08 of the half distance toward another feature', crossing: 'a pile by feature: the tiers are drawn from the last feature to the first, so the first-named is on top at every crossing; no two collars are linked', colour: 'the feature\'s own, with a dark edge', remark: 'the header of pattern.js calls the overlapping collars linked; they lie in a pile (see the notes)', status: 'observed', cites: [[FNS + 'pattern.js', /link like mail/], [FNS + 'disc.js', /for \(let f = n - 1; f >= 0; f--\)/], [FNS + 'chain-gl.js', /gl\.disable\(gl\.DEPTH_TEST\)/]] },
    { page: 'Fenchel–Nielsen', href: '../fenchel-nielsen-cut.html#k=3333&print=rings', print: 'Rings (by address only)', strands: 'one ring round each copy of every feature: the largest circle, hypercycle or horocycle at one distance from it inside its cell', crossing: 'the chainmail\'s pile; two rings cross only for near-equal nearest neighbours, twice', colour: 'the feature\'s own', remark: `no longer in the list of prints, but an address that names it opens it${rings ? ` (checked: ${rings.state.print === 'rings' ? 'it opened' : 'it did not open'}, drawn by ${rings.state.chainGL ? 'WebGL' : 'the 2D canvas'})` : ''}; the earlier table's “nothing crosses” holds for Pebbles and Ripples, not for Rings`, status: rings ? 'observed' : 'open', cites: [[FNS + 'prints.js', /make: ringOf/], [FNS + 'page.js', /Rings and Ripples left it/]] },
    { page: 'PQRS pillows', href: '../pqrs-pillows.html', print: 'Chainmail (plain)', strands: 'a collar round each copy of the four cone points: the rim of its Voronoi cell, 1.08 of the half distance toward another name, at most 0.84 toward its own', crossing: 'a pile, S lowest and P on top', colour: 'the cone point\'s own; studs embossed', remark: 'the Fenchel–Nielsen chainmail is this print carried over', status: 'observed', cites: [[PP + 'chainmail.js', /export const OVERLAP = 1\.08/], [PP + 'chainmail-layer.js', /for \(let f = 3; f >= 0; f--\) collars\(f\)/]] },
    { page: 'PQRS pillows', href: '../pqrs-pillows.html', print: 'Chainmail, interlinked', strands: 'as the plain chainmail, but the two collars of each pillow of the cut reach 1.4 of the half distance toward each other', crossing: 'over and under: in each pillow of the cut a collar is over its mate at one crossing and under it at the other (linked); the pillow of P lies over the other; the rest is the pile', colour: 'as the plain chainmail', remark: 'the only print of the site whose closed strands are linked; past a Length (bisected at 4.260 on **3333**) the link is let go, a jump; nothing can stay linked across the twisted loop', status: 'observed', overUnder: 'the interlinked chainmail', ruleJumps: true, cites: [[PP + 'chainmail.js', /export const LINK = 1\.4/], [PP + 'chainmail.js', /^function overPieces/], [PP + 'chainmail.js', /the pillow of P last: on top/]] },
    { page: 'PQRS weaves', href: '../pqrs-weaves/index.html', print: 'Voronoi Chainmail', strands: 'collars round the four cone points, as on PQRS pillows', crossing: 'a pile in four tiers by cone point, in an order the reader picks', colour: 'the cone point\'s', remark: '', status: 'observed', cites: [[PW + 'weave-math.mjs', /^function buildVoronoiChainmailScene/]] },
    { page: 'PQRS weaves', href: '../pqrs-weaves/index.html', print: 'Stratified Stack', strands: 'every lift of the three loops of one marked Farey triangle', crossing: 'a pile: three planes by type, in an order the reader picks', colour: 'the type (PQ|RS, PR|QS, PS|QR)', remark: '', status: 'observed', cites: [[PW + 'weave-math.mjs', /^function buildStratifiedScene/]] },
    { page: 'PQRS weaves', href: '../pqrs-weaves/index.html', print: '3D Plain Cloth', strands: 'the same three loops', crossing: 'two types woven over and under by the sign of the oriented crossing (alternating along each strand); the third type a binder on top of both', colour: 'the type', remark: 'the one alternating weave of two types on the site', status: 'observed', overUnder: 'the 3D Plain Cloth', cites: [[PW + 'weave-math.mjs', /^function buildPlainClothScene/]] },
    { page: 'PQRS weaves', href: '../pqrs-weaves/index.html', print: 'Offset Kagome', strands: 'each of the three loops moved off along a hypercycle toward its P side, which opens triple points into triangles', crossing: 'cyclic by type: A over B, B over C, C over A at every crossing', colour: 'the type', remark: 'alternating along every strand on **2222**, **3333**, **2233**, **2345**, **4444** but not on **2223**', status: 'observed', overUnder: 'the Offset Kagome', cites: [[PW + 'weave-math.mjs', /^function buildKagomeOffsetScene/]] },
    { page: 'PQRS weaves', href: '../pqrs-weaves/index.html', print: 'Modular Fan', strands: 'several loops of each type, up to a length cutoff, faded toward it', crossing: 'a pile: by type, then by a parity of the loop\'s index', colour: 'the type', remark: 'over and under flip when a Length passes a value (bisected on **3333**); under the Twist nothing flips', status: 'observed', cites: [[PW + 'weave-math.mjs', /^function buildModularFanScene/]] },
    { page: 'PQRS weaves', href: '../pqrs-weaves/index.html', print: 'Original (Jumps)', strands: 'the three loops of the natural Farey triangle', crossing: 'cyclic by type between two types, else the sign of the crossing on the screen; drawn as bridges', colour: 'the type', remark: 'kept by the page as the reference that jumps at Twist 0', status: 'observed', overUnder: 'Original (Jumps)', ruleJumps: true, cites: [[PW + 'weave-math.mjs', /^function buildBaselineScene/], [PW + 'app.mjs', /name: 'Original \(Jumps\)'/]] },
    { page: 'PQRS visualizations', href: '../pqrs-visualizations/geodesic-weave.html', print: 'Geodesic Weave (Loops, Strapwork, Loops + Seals, Gears)', strands: 'the three loops, the six seals between cone points, collars and toothed gears, bent by a swirl', crossing: 'cyclic by type between loops; otherwise the sign of the oriented crossing; a toggle gives the other hand', colour: 'the type; the cone point for collars and gears', remark: 'the rule of Original (Jumps)', status: 'observed', overUnder: 'the Geodesic Weave', ruleJumps: true, cites: [[PV + 'viz-weave.mjs', /const isStrandAOver = /]] },
    { page: 'Spherical pillow playground', href: '../spherical-pillow-playground.html#tab=bands', print: 'Fixed circles, Cone circles, Voronoi, Bands & rings, Waves & spirals, Draw', strands: 'closed curves on the round sphere: circles at a polyhedron\'s vertices or round the cone points, Voronoi collars, great circles, seams and spirals, strokes by hand', crossing: 'a pile by curve: each curve\'s ribbons are stroked whole, one curve after another', colour: 'the curve\'s number (four colours), or the cone point', remark: 'placement is conformal (circles of the round sphere), not by the orbifold\'s metric', status: 'observed', cites: [[PG + 'ribbon-layer.js', /strokeRibbons\(\[\.\.\.buckets\.values\(\)\], pal\.colors\[curve\.color/], [PG + 'modes.js', /export const MODE_TABS = /]] },
    { page: '60 Hz motion lab', href: '../60hz-motion-lab.html', print: 'the Weave, as a shader', strands: 'the Weave of flat **2222**: each class a family of parallel lines', crossing: 'the Weave\'s pile', colour: 'the Weave\'s', remark: lab ? `computed today: the lab's colours for **2222** at Length 2, Twist 0 ${lab.agree ? 'are' : 'are not'} the page's (${lab.families} families, in ${listAnd(lab.colours.map((n) => colourWord(null, n)))})` : 'not re-run', status: lab ? 'computed' : 'open', cites: [[LAB + 'weave-scene.js', /^export function buildWeave/], [LAB + 'weave-scene.js', /const groups = groupsOf\(/]] },
  ];
  for (const r of rows) {
    r.cited = r.cites.map(([f, re]) => cite(f, re));
    r.lastChanged = [...new Set(r.cites.map(([f]) => f))].map((f) => ({ file: f, commit: lastChange(f) }));
  }
  const dropped = [
    { page: 'Fenchel–Nielsen', print: 'Pebbles, Ripples', why: 'no crossings by construction: cells drawn in, and level curves that meet end to end at the walls', cites: [[FNS + 'prints.js', /kind === 'pebbles'/], [FNS + 'prints.js', /kind === 'ripples'/]] },
    { page: 'Fenchel–Nielsen', print: 'Commas', why: 'separate rigid motifs: nothing closes round anything', cites: [] },
    { page: 'PQRS visualizations', print: 'Quadratic Foliation, “Orthogonal Weave”', why: 'a texture of two families of leaves: no strand is ever over another', cites: [[PV + 'viz-foliation.mjs', /Orthogonal Weave/]] },
    { page: 'The Folding', print: 'Rings', why: 'rings that do not cross, on a page with no address in docs', cites: [] },
    { page: 'Weave Monochrome; Showcase and Monochrome', print: 'the “Woven …” and “Interwoven …” waves', why: 'a field coloured by a sign, no strands: they share the name only', cites: [] },
  ];
  for (const d of dropped) d.cited = d.cites.map(([f, re]) => cite(f, re));
  return { rows, dropped };
}
// (a row's words are escaped, and an orbifold symbol written **3333** in them is set bold, as the page writes it)
const cellOf = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
/** The caption's count of the rows that decide some crossings over and under (overUnder, the name the caption
 *  gives the print), those by a rule that jumps (ruleJumps) last, each page's named once; the rest lie in a pile. */
function overUnderWords(rows) {
  const over = rows.filter((r) => r.overUnder), byPage = (list) => {
    const at = new Map();
    for (const r of list) { if (!at.has(r.page)) at.set(r.page, []); at.get(r.page).push(r.overUnder); }
    return [...at].map(([page, names]) => `${listAnd(names)} of ${page}`);
  };
  const steady = byPage(over.filter((r) => !r.ruleJumps)), jumps = byPage(over.filter((r) => r.ruleJumps)), n = numberWord(over.length);
  const which = jumps.length ? `${steady.join(', ')}, and, by a rule that jumps, ${listAnd(jumps)}` : listAnd(steady);
  return `${n[0].toUpperCase() + n.slice(1)} decide some crossings over and under: ${which}. The other ${numberWord(rows.length - over.length)} lie in a pile.`;
}
function printsHtml(P, commit) {
  const body = P.rows.map((r) => `    <tr><td><a href="${esc(r.href)}">${esc(r.page)}</a></td><td>${esc(r.print)}</td><td>${cellOf(r.strands)}</td><td>${cellOf(r.crossing)}</td><td>${cellOf(r.colour)}</td><td>${r.remark ? cellOf(r.remark) + '. ' : ''}<span class="tag ${esc(r.status)}">${esc(r.status)}</span>: ${r.cited.map((c) => `<code>${esc(short(c.at)).replace(/\//g, '/<wbr>')}</code>`).join(', ')}</td></tr>`).join('\n');
  const left = P.dropped.map((d) => `${esc(d.page)}, ${esc(d.print)} (${esc(d.why)})`).join('; ');
  return `<table class="grid prints">
  <caption>The weave-like prints of the site, re-read at <code>${esc(commit)}</code>: what the strands are, how a crossing is decided, and the colour; line references are to this commit. ${esc(overUnderWords(P.rows))}</caption>
  <thead><tr><th scope="col">page</th><th scope="col">print</th><th scope="col">strands</th><th scope="col">crossing</th><th scope="col">colour</th><th scope="col">remark and source</th></tr></thead>
  <tbody>
${body}
  </tbody>
  <tfoot><tr><td colspan="6">Left out, sharing the name or the look only: ${left}.</td></tr></tfoot>
</table>
`;
}

// ---- the table of the 23 surfaces ----------------------------------------------------------------------------------------
function todayHtml(N, L, commit) {
  const sw = (h, n) => `<span class="sw" style="background:${esc(h)}" title="${esc(n)}"></span>`;
  const rows = SURFACES.map((sig) => {
    const f = N.surfaces[slug(sig)], s = N.sweep[slug(sig)], l = L && L.compare ? L.compare[slug(sig)] : null;
    // (a swatch and its name held on one line, "dark red" too: page.css .nb; the lines break between colours only)
    const cols = f.colourList.length ? f.colourList.map((c) => { const w = colourWord(c.hex, c.name); return `<span class="nb">${sw(c.hex, w)}${esc(w)}</span>`; }).join(' ') : '—';
    const where = [...new Set(Object.keys(f.whereThreeOrMore).map((w) => w.replace(/^\d+ lines /, '')))].join('; ');
    const most = f.inSight === 0 ? '—' : f.crossings === 0 ? '1 (no two lines meet)' : f.mostLinesThroughAPoint + (f.generalPosition ? ' (general position)' : ` (${where})`);
    const cross = f.inSight === 0 ? 'no band' : f.crossingsOfTwoClasses > 0 ? `yes, ${f.crossingsOfTwoClasses}` : f.crossingsOfOneClass > 0 ? `a class with itself only, ${f.crossingsOfOneClass}` : 'no';
    const live = !l ? '—' : l.agree ? 'agrees' : `differs${l.classesAgree ? '' : ' (classes)'}${l.screen.agree ? '' : ' (screen)'}`;
    return `    <tr><th scope="row"><a href="../fenchel-nielsen-cut.html#k=${esc(sig)}&amp;print=weave"><b>${esc(sigText(sig))}</b></a></th><td class="n">${f.kept}</td><td class="n">${f.inSight}</td><td class="n">${f.colours}</td><td>${cols}</td><td class="n">${f.types}</td><td>${esc(most)}</td><td>${esc(cross)}</td><td class="n">${s ? s.oneColour : '—'}</td><td class="n">${s ? `${s.allTypes}${s.typesCountedFrom.startsWith('every type seen') ? '*' : ''}` : '—'}</td><td class="n">${s ? s.noBand : '—'}</td><td>${esc(live)}</td></tr>`;
  }).join('\n');
  const agreeN = L && L.compare ? Object.values(L.compare).filter((c) => c.agree).length : 0, liveN = L && L.compare ? Object.keys(L.compare).length : 0;
  const stN = L && L.compareStates ? Object.keys(L.compareStates).length : 0, stA = L && L.compareStates ? Object.values(L.compareStates).filter((c) => c.agree).length : 0;
  // (the surfaces with three point features, whose bands are coloured by their place in the list: 237 and 23∞)
  const looseOn = listAnd(SURFACES.filter((sig) => N.surfaces[slug(sig)].loose).map((sig) => `<b>${esc(sigText(sig))}</b>`));
  return `<table class="grid today">
  <caption>What the Weave of Fenchel–Nielsen draws today (<code>${esc(commit)}</code>), at each surface's default state in a ${VIEW.width} × ${VIEW.height} window: the classes the engine keeps, those in sight, the colours painted, the kinds of band in sight, the most band lines through one point, and whether bands of two classes cross, with the number of pairs of their lines that meet (within the radius where a full band is still 0.6 px wide; on <b>2222</b>, within the canvas). A band's kind is what coloured it: a type (a way of parting the point features, two or more a side); one point feature alone on a side, or none; parting nothing; the handles it runs through; a feature's own curve (a mirror, a funnel's cuff); or, on ${looseOn}, its place in the list. For eight surfaces the next three columns count, over 90 states of the first cut or waist with a Twist (9 Lengths × 10 Twists), the states of one colour only, those showing every kind at once (every type; * every kind seen in the 90 states, where the surface has handles or mirrors), and those with no band in sight. Computed from the page's own modules by <code>tools/audit-today.mjs</code>. Observed: the last column compares with the built page in Chrome, class by class and colour by colour on the screen (${agreeN} of ${liveN} agree; of ${stN} states of the sweeps opened there too, ${stA} agree).</caption>
  <thead><tr><th scope="col">surface</th><th scope="col">kept</th><th scope="col">in sight</th><th scope="col" colspan="2">colours shown</th><th scope="col">kinds</th><th scope="col">most lines through a point</th><th scope="col">bands cross</th><th scope="col">one colour (of 90)</th><th scope="col">all kinds (of 90)</th><th scope="col">no band (of 90)</th><th scope="col">built page</th></tr></thead>
  <tbody>
${rows}
  </tbody>
</table>
`;
}

// ---- the notes: what a comment or README says against what the code does ------------------------------------------------
function auditNotes(N, L, extra) {
  const FNS = 'standalone/fenchel-nielsen/src/', FR = 'standalone/fenchel-nielsen/README.md', S = N.surfaces, notes = [], resolved = [];
  const add = (o) => (o.stillTrue ? notes : resolved).push(o);
  const pr = (k) => (L && L.ran ? L.prints[k] || null : null), c3333 = pr('3333-commas'), r3333 = pr('3333-rings'), ro33 = pr('o33-rings');
  // 1. link like mail
  add({ id: 'fn-link-like-mail', where: [cite(FNS + 'pattern.js', /link like mail/).at, cite(FNS + 'pattern.js', /neighbouring rims link like mail/).at], says: 'the collars of neighbouring features are pushed out so that they link like the rings of mail', does: 'they overlap in a pile: every tier is drawn whole, from the last feature to the first, so one collar is above the other at both crossings and no two are linked', evidence: [cite(FNS + 'disc.js', /for \(let f = n - 1; f >= 0; f--\)/).at, cite(FNS + 'chain-gl.js', /gl\.disable\(gl\.DEPTH_TEST\)/).at, 'RES/results/fn-rings.md (the pile, read in both renderers and seen on 3333)'], status: 'observed', stillTrue: cite(FNS + 'pattern.js', /link like mail/).found });
  // 2. BELT
  const belt = cite(FNS + 'pattern.js', /is a BELT along its geodesic/);
  add({ id: 'fn-belt-header', where: [belt.at], says: 'a cut that has been made is drawn as a belt along its geodesic, above all collars', does: 'no belt is drawn: the header of disc.js says the dark belts were taken out', evidence: [cite(FNS + 'disc.js', /dark belts on top/).at], status: 'observed', stillTrue: belt.found });
  // 3. WebGL draws the chainmail and nothing else
  const glNote = cite(FR, /that renderer draws the chainmail and nothing else/);
  add({ id: 'fn-webgl-only-chainmail', where: [glNote.at], says: 'the WebGL renderer draws the chainmail and nothing else', does: r3333 ? `${r3333.state.chainGL ? 'it draws Rings too: ' : ''}on the built page fn.state().chainGL is ${r3333.state.chainGL} for #k=3333&print=rings and ${ro33 ? ro33.state.chainGL : '?'} for #k=o33&print=rings (Rings opened by address), and ${pr('3333-chain') ? pr('3333-chain').state.chainGL : '?'} for the chainmail of 3333` : 'not checked in the browser this run', evidence: ['live: data/facts/today.json, live.prints'], status: r3333 ? 'observed' : 'open', stillTrue: glNote.found && !!(r3333 && r3333.state.chainGL) });
  // 4. commas in its colour
  if (c3333) {
    const hx = (k) => hexOf([(k >> 16) & 255, (k >> 8) & 255, k & 255]), top = c3333.histogram.top, bl = c3333.blobs || {};
    const ground = top[0] ? hx(top[0][0]) : '?', ink = top[1] ? hx(top[1][0]) : '?', inkB = bl[ink] || null;
    const feat = FEATURE_HEX.map((h) => ({ name: colourName(h), ...(bl[h] || { px: 0, blobs: 0, widest: 0 }) }));
    const featPx = feat.reduce((a, x) => a + x.px, 0), featBlobs = feat.reduce((a, x) => a + x.blobs, 0), featWidest = feat.reduce((a, x) => Math.max(a, x.widest), 0);
    const cn = cite(FR, /choose `Commas` from the list of prints/), measured = !!c3333.blobs;
    add({ id: 'fn-commas-colour', where: [cn.at], says: 'commas: round every copy of a cone point a pinwheel of commas in its colour', does: measured ? `on 3333 the commas are printed by the pane (fn.state().pane ${c3333.state.pane}) in one ink, ${ink} (${top[1][1]} device px${inkB ? `, blobs up to ${inkB.widest} px across` : ''}), on the ground ${ground} (${top[0][1]} px); the four cone points' own colours cover ${featPx} device px (${feat.filter((x) => x.px).map((x) => `${x.name} ${x.px}`).join(', ') || 'none'}) in ${featBlobs} blobs at most ${featWidest} px across, which are the small marks at the cone points: no comma is in a cone point's colour` : 'not measured this run', evidence: ['live: data/facts/today.json, live.prints["3333-commas"] (histogram and blobs; names masked)', 'RES/results/fn-rings.md (commas in the feature colours only on 2222, with cusps or funnels)'], status: measured ? 'observed' : 'open', stillTrue: cn.found && measured && featWidest < 40 /* device px: a mark, not a comma */ });
  }
  // 5. one colour for each way of dividing: more ways than colours
  const s5 = N.sweep['22222'], f5 = S['22222'], fiveSeen = s5 ? s5.typesSeen.filter((t) => t.startsWith('parts:')) : [];
  const others = Object.values(S).filter((f) => f.sig !== '22222' && f.colourCollisions.length);
  add({ id: 'fn-colour-per-way', where: [cite(FNS + 'weaving.js', /a band's colour is the way its geodesic/).at, cite(FNS + 'weaving.js', /^export const PARTS = /).at], says: 'a band\'s colour is the way its geodesic divides the point features in two', does: `there are eight colours for the ways and five point features have ten (rankOf modulo eight); on 22222 the default state paints ${f5.types} types in ${f5.colours} colours${f5.colourCollisions.length ? ' (' + f5.colourCollisions.map((c) => c.colour + ' for ' + c.types.join(' and ')).join('; ') + ')' : ''}, and its sweep shows ${fiveSeen.length} ways. Two types share a colour at the default state on ${others.length} more surface${others.length === 1 ? '' : 's'}: ${others.map((f) => f.text + ' (' + f.colourCollisions.map((c) => c.colour + ' for ' + c.types.join(' and ')).join('; ') + ')').join('; ') || 'none'}`, evidence: ['computed: data/facts/today.json, surfaces[*].colourCollisions, sweep["22222"]', cite(FNS + 'weaving.js', /return PARTS\[r % PARTS\.length\]/).at, cite(FNS + 'weaving.js', /^export const ALONE = /).at], status: 'computed', stillTrue: f5.colourCollisions.length > 0 || others.length > 0 });
  // 6. one feature alone on each side
  const lonely = Object.values(S).filter((f) => f.pointFeatures === 2 && f.typeList.some((t) => t.key.startsWith('lone:')));
  add({ id: 'fn-lone-feature-colour', where: [cite(FNS + 'weaving.js', /One feature alone on a side/).at], says: 'one feature alone on a side: that feature\'s own colour', does: `with two point features a band that parts them has one alone on each side; the code takes the one whose bit is set in the mask, and the comment does not say which: ${lonely.map((f) => `${f.text}: ${f.typeList.filter((t) => t.key.startsWith('lone:')).map((t) => t.key.slice(5) + ' (' + t.colours.join(', ') + ')').join(', ')}`).join('; ') || 'no such band in sight'}`, evidence: [cite(FNS + 'weaving.js', /lone = bits\(m\) === 1 \? m/).at, 'computed: data/facts/today.json, surfaces[*].typeList'], status: 'computed', stillTrue: lonely.length > 0, kind: 'silent' });
  // 7. page.js: the next lengths 1.76 and 1.37
  const e = extra || {}, n237 = e['237'] ? e['237'].next : null, n23i = e['23i'] ? e['23i'].next : null, nx = cite(FNS + 'page.js', /the next are 1\.76 and 1\.37 times as long/);
  add({ id: 'fn-next-lengths', where: [nx.at], says: 'on 237 and 23∞ the next lengths are 1.76 and 1.37 times the shortest', does: `computed: ${n237 === null ? '?' : n237.toFixed(4)} on 237 and ${n23i === null ? '?' : n23i.toFixed(4)} on 23∞`, evidence: ['computed: audit-notes.json extra'], status: 'computed', stillTrue: nx.found && !(n237 !== null && Math.abs(n237 - 1.76) < 0.006 && n23i !== null && Math.abs(n23i - 1.37) < 0.006) });
  // 8. README: classes on three-feature spheres
  const three = cite(FR, /1 class with a width on 237 and 23∞, 6 on 555, 9 on ∞∞∞/), w = (k) => (e[k] ? e[k].withWidth : null), cl = (k) => (e[k] ? e[k].colours : null);
  add({ id: 'fn-readme-three-features', where: [three.at, cite(FR, /take in the next length too and show two colours/).at], says: '1 class with a width on 237 and 23∞, 6 on 555, 9 on ∞∞∞; since 3 Dec 237 and 23∞ take in the next length and show two colours', does: `computed with the page's weaveOf: ${w('237')} on 237, ${w('23i')} on 23∞, ${w('555')} on 555, ${w('iii')} on ∞∞∞ classes with a width, in ${cl('237')}, ${cl('23i')}, ${cl('555')}, ${cl('iii')} colours`, evidence: ['computed: audit-notes.json extra'], status: 'computed', stillTrue: three.found && !(w('555') === 6 && w('iii') === 9 && cl('237') === 2 && cl('23i') === 2) });
  // 9. README Not built: one colour on 22*i, 33*23, 23f, 222f; no band on 22f
  const nb = cite(FR, /More than one colour in the weave of/), many = ['22*i', '33*23', '23f', '222f'].filter((k) => e[k] && e[k].colours > 1);
  add({ id: 'fn-readme-one-colour', where: [nb.at], says: 'not built: more than one colour in the weave of 22∗∞, 33∗23, 23f and 222f, and any band on 22f', does: `computed at the default state: ${['22*i', '33*23', '23f', '222f', '22f'].map((k) => `${sigText(k)} ${e[k] ? e[k].colours : '?'} colour${e[k] && e[k].colours === 1 ? '' : 's'} (${e[k] ? e[k].names.join(', ') || 'no band' : '?'})`).join('; ')}`, evidence: ['computed: audit-notes.json extra'], status: 'computed', stillTrue: nb.found && many.length > 0 });
  // 10. colour by window size
  const bySize = Object.values(S).filter((f) => Object.values(f.otherWindows).some((o) => o.differ.length));
  add({ id: 'fn-colour-window', where: [cite(FNS + 'weaving.js', /be the same for one surface however it was reached/).at, cite(FNS + 'weaving.js', /A band's colour must be a matter of the surface alone/).at], says: 'a band\'s colour is a matter of the surface alone', does: bySize.length ? `a band painted in the 1440 × 900 window is painted otherwise in a phone's (358 px) or a larger (900 px) canvas: ${bySize.map((f) => Object.entries(f.otherWindows).filter(([, o]) => o.differ.length).map(([k, o]) => `${f.text} ${k}: ${o.differ.slice(0, 3).map((d) => d.here + ' → ' + d.there).join(', ')}`).join('; ')).join('; ')}` : `no band changed colour with the canvas (${+N.canvas.w.toFixed(1)} × ${+N.canvas.h.toFixed(1)}, 358 × 358 and 900 × 900 css px) on the 23 surfaces at their default states`, evidence: ['computed: data/facts/today.json, surfaces[*].otherWindows'], status: 'computed', stillTrue: bySize.length > 0 });
  // 11. PQRS pillows README thresholds
  const pth = cite('standalone/pqrs-pillows/README.md', /On 3333 a pillow is linked up to Length 4\.25/);
  add({ id: 'pillows-thresholds', where: [pth.at, cite('standalone/pqrs-pillows/README.md', /on 2222 up to 1\.69/).at], says: 'a pillow is linked up to Length 4.25 on 3333 and 1.69 on 2222; beyond, its two collars are the plain ones', does: 'bisected to 1e-3 in the pillows audit: 4.260 on 3333 and 1.697 on 2222 (4.25 and 1.69 are the last free points of the probe\'s grid); letting go of the link is a jump of the collars\' shape (0.42 on 3333 at 4.26), which the README does not call one', evidence: [`RES/audit/pillows-chainmail/link.out and continuity.out (made ${mtime(path.join(RES, 'audit/pillows-chainmail/link.out')) || '?'}; not re-run)`, `standalone/pqrs-pillows/src/chainmail.js last changed ${lastChange('standalone/pqrs-pillows/src/chainmail.js')}`], status: 'computed', stillTrue: pth.found });
  // 12. PQRS weaves: jump-free
  const jf = cite('docs/pqrs-weaves/app.mjs', /Jump-free continuous Twist/);
  add({ id: 'pqrs-weaves-jump-free', where: [jf.at], says: 'jump-free continuous Twist across five constructions', does: 'true of the Twist; under a Length the Modular Fan flips over and under at once (14 of 47 crossings on 3333 at Length 3.8904, PQRS weaves audit), which the page does not say', evidence: [`RES/audit/pqrs-weaves/fan-jump.out.txt (made ${mtime(path.join(RES, 'audit/pqrs-weaves/fan-jump.out.txt')) || '?'}; not re-run)`, `docs/pqrs-weaves/weave-math.mjs last changed ${lastChange('docs/pqrs-weaves/weave-math.mjs')}`], status: 'computed', stillTrue: jf.found, kind: 'silent' });
  return { notes, resolved };
}

// ---- a picture's alt: one plain sentence, the surface, the print and what is seen, from the picture's facts ------------
const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const numberWord = (n) => NUMBER[n] || String(n);
const listAnd = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** The surface in words, from its signature: o33 -> "a torus with two cone points of order 3", 23** -> "a sphere with
 *  two mirror boundaries and cone points of orders 2 and 3". */
export function surfaceWords(sig) {
  const [head, ...bounds] = sig.split('*');
  const h = (head.match(/o/g) || []).length, c = (head.match(/x/g) || []).length;
  const cones = [...head].filter((ch) => /\d/.test(ch)), cusps = (head.match(/i/g) || []).length, funnels = (head.match(/f/g) || []).length;
  const pointsOf = (list, what) => {
    const orders = [...new Set(list)];
    if (orders.length > 1) return `${what}s of orders ${listAnd(list)}`;
    return list.length === 1 ? `a ${what} of order ${orders[0]}` : `${numberWord(list.length)} ${what}s of order ${orders[0]}`;
  };
  const parts = [];
  if (bounds.length) {
    const corners = bounds.flatMap((b) => [...b].filter((ch) => /\d/.test(ch)));
    parts.push((bounds.length === 1 ? 'a mirror boundary' : `${numberWord(bounds.length)} mirror boundaries`) + (corners.length ? ` with ${pointsOf(corners, 'corner')}` : ''));
  }
  if (cones.length) parts.push(pointsOf(cones, 'cone point'));
  if (cusps) parts.push(cusps === 1 ? 'a cusp' : `${numberWord(cusps)} cusps`);
  if (funnels) parts.push(funnels === 1 ? 'a funnel' : `${numberWord(funnels)} funnels`);
  const base = h ? (h === 1 ? 'a torus' : `a surface with ${numberWord(h)} handles`) : c ? (c === 1 ? 'a projective plane' : `a sphere with ${numberWord(c)} crosscaps`) : 'a sphere';
  return parts.length ? `${base} with ${listAnd(parts)}` : base;
}
/** The three lines of a missed triple point (nearMissOf) in words: 'a blue and two vermilion lines'. */
function nearLines(nm) {
  const groups = [];
  nm.hexes.forEach((h, i) => { const w = colourWord(h, nm.colours[i]), g = groups.find((x) => x.w === w); if (g) g.n++; else groups.push({ w, n: 1 }); });
  groups.sort((a, b) => a.n - b.n);
  const items = groups.map((g) => (g.n === 1 ? `${/^[aeiou]/.test(g.w) ? 'an' : 'a'} ${g.w}` : `${numberWord(g.n)} ${g.w}`));
  return `${listAnd(items)} line${groups[groups.length - 1].n > 1 ? 's' : ''}`;
}
const pixelsWords = (px) => (px < 0.5 ? 'under half a pixel' : px < 1.5 ? 'about a pixel' : `about ${Math.round(px)} pixels`);
/** The alt of figures/today-<sig>.webp, from the facts written beside it (figures/today-<sig>.json): the bands in
 *  sight, their colours from the top of the pile down (in the page's words, colourWord), the mirrors drawn in their
 *  own colours, the most bands that meet at one point, and where no three meet, a triple point missed by a hair
 *  (nearMiss: within 0.01 on the surface). */
export function pictureAlt(f) {
  const hexOf = Object.fromEntries((f.colours || []).map((c) => [c.name, c.hex]));
  const word = (name, hex = hexOf[name]) => colourWord(hex, name);
  const head = `The Weave print of ${f.text}, ${surfaceWords(f.sig)}, at its default state`;
  if (!f.inSight) return `${head}: no band in sight.`;
  const pile = f.pile.slice().sort((a, b) => b.z - a.z).map((p) => word(p.name, p.hex));
  const colours = pile.length === 1 ? `in ${pile[0]}` : pile.length <= 4 ? `in ${listAnd(pile)}, piled in that order from the top`
    : `in ${numberWord(pile.length)} colours, piled with ${pile[0]} on top and ${pile[pile.length - 1]} at the bottom`;
  const own = f.types.filter((t) => /^own:/.test(t.key)).flatMap((t) => t.colours.map(word));
  const mirrors = !own.length ? '' : own.length === 1 ? `; one is a mirror, in ${own[0]}` : `; ${numberWord(own.length)} are mirrors, in ${listAnd(own)}`;
  let meet;
  if (!f.crossings) meet = 'none crossing';
  else if (f.generalPosition) {
    const nm = f.nearMiss;
    meet = 'crossing two at a time' + (nm && nm.beside ? `, though beside ${nm.beside.feature} ${nearLines(nm)} cross within ${nm.tol} of one another, ${pixelsWords(Math.max(...nm.pxApart))} apart` : '');
  } else {
    const at = Object.keys(f.whereThreeOrMore).map((k) => k.match(/^(\d+) lines (.+)$/)).filter(Boolean).map((m) => ({ n: Number(m[1]), where: m[2] }));
    const most = Math.max(...at.map((x) => x.n));
    const where = [...new Set(at.filter((x) => x.n === most).map((x) => x.where.replace(/^at an? (.+?) point\b/, 'at the $1 points').replace(/^at a corner$/, 'at the corners').replace(/^off the features$/, 'at points off the features')))];
    meet = `with ${at.some((x) => x.n < most) ? 'up to ' : ''}${numberWord(most)} bands meeting ${listAnd(where)}`;
  }
  return `${head}: the bands of ${numberWord(f.inSight)} closed geodesics ${colours}, ${meet}${mirrors}.`;
}

// ---- writing ------------------------------------------------------------------------------------------------------------
const OUT = { facts: path.join(STUDY, 'data/facts/today.json'), table: path.join(STUDY, 'data/tables/today.html'), prints: path.join(STUDY, 'data/tables/prints.html'), notes: path.join(STUDY, 'data/facts/audit-notes.json'), figures: path.join(STUDY, 'figures') };
const writeJson = (p, o) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o, null, 1) + '\n'); };
// (the browser's results as read: whole histograms go to scratch, where --no-browser finds them; today.json keeps the
// eight commonest colours of each picture, the comparisons in live.compare being made from the whole ones)
const RAW = path.join(SCRATCH, 'live-raw.json');
const histOf = (h, whole) => (whole ? h : { W: h.W, H: h.H, n: h.n, top: h.top.slice(0, 8).map(([k, n]) => [hexOf([(k >> 16) & 255, (k >> 8) & 255, k & 255]), n]) });
const rawOf = (L, whole) => ({
  ...L,
  shots: L.shots ? Object.fromEntries(Object.entries(L.shots).map(([k, v]) => [k, { ...v, png: resRel(v.png) }])) : undefined,
  surfaces: Object.fromEntries(Object.entries(L.surfaces).map(([k, v]) => [k, { ...v, histogram: histOf(v.histogram, whole) }])),
  states: Object.fromEntries(Object.entries(L.states || {}).map(([k, v]) => [k, { ...v, histogram: histOf(v.histogram, whole) }])),
  prints: whole ? L.prints : undefined,
  compare: undefined, compareStates: undefined,
});

async function main() {
  const argv = process.argv.slice(2), flag = (f) => argv.includes(f), opt = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };
  if (opt('--only')) {
    const sigs = opt('--only').split(','), N = await nodePart({ sigs, sweeps: flag('--sweep') ? sigs.filter((s) => SWEEP.includes(s)) : [] });
    for (const f of Object.values(N.surfaces)) {
      console.log(`\n${f.text} ${f.kind} ${f.address} loose ${f.loose} lmin ${f.lmin} R ${f.R} narrow ${f.narrow} same cut into pants ${f.sameWeaveCutIntoPants}`);
      for (const c of f.classes) console.log(`  ${String(c.len).padEnd(8)} x${String(c.ratio).padEnd(7)} half ${String(c.half).padEnd(8)} drawn ${String(c.drawn).padStart(4)} widest ${String(c.widestPx).padStart(6)}px  ${String(c.colourName).padEnd(22)} ${c.type}`);
      console.log(`  arrangement: lines ${f.linesDrawn} crossings ${f.crossings} (two classes ${f.crossingsOfTwoClasses}) points ${f.points} hist ${JSON.stringify(f.linesThroughAPoint)} where ${JSON.stringify(f.whereThreeOrMore)}`);
      console.log(`  collisions ${JSON.stringify(f.colourCollisions)} windows ${JSON.stringify(Object.fromEntries(Object.entries(f.otherWindows).map(([k, o]) => [k, o.differ.length])))}`);
    }
    for (const s of Object.values(N.sweep)) console.log(`\nsweep ${s.text}: card ${JSON.stringify(s.card)} one colour ${s.oneColour} one type ${s.oneType} all types ${s.allTypes} of ${JSON.stringify(s.typesCounted)} hist ${JSON.stringify(s.coloursHistogram)} by length ${s.oneColourByLength} seen ${JSON.stringify(s.typesSeen)}`);
    return;
  }
  const commit = git('rev-parse', '--short=8', 'HEAD'), same = git('diff', '--stat', BASE, '--', 'standalone/fenchel-nielsen') === '';
  // (1) the built page at the 23 default states, unless asked not to; its canvas size is the size the node part then works in
  let L = null, B = null;
  if (!flag('--no-browser')) {
    B = await openBrowser();
    L = B ? { ...B.info, ...(await B.defaults()) } : { ran: false, why: 'Playwright could not be imported (PLAYWRIGHT_MJS, playwright, the codex runtime copy)' };
  } else if (fs.existsSync(RAW)) L = JSON.parse(fs.readFileSync(RAW, 'utf8'));   // the last browser results, histograms whole
  const first = L && L.ran ? Object.values(L.surfaces)[0] : null, canvas = first ? { w: first.rect.w, h: first.rect.h } : CANVAS0;
  // (2) the node part
  const N = await nodePart({ canvas });
  // (2b) states of the sweeps on the built page too: those with no band or an untold one, the most colourful, and one more
  if (B) {
    try {
      const list = [];
      for (const [k, s] of Object.entries(N.sweep)) {
        const S = s.stateList, pick = new Set([4 * TWISTS.length + 3]);
        let best = 0;
        S.forEach((x, i) => { if (x.inSight === 0 || x.typeKeys.includes('untold')) pick.add(i); if (x.colours > S[best].colours) best = i; });
        pick.add(best);
        for (const i of [...pick].sort((a, b) => a - b)) list.push({ key: `${k}@L${S[i].L}@T${S[i].T}`, address: S[i].address, sig: s.sig });
      }
      L.states = await B.states(list);
      for (const x of list) L.states[x.key].sig = x.sig;
      L.prints = await B.prints();
    } finally { await B.close(); }
  }
  // (3) the lab's Weave on 2222 against the page's
  try {
    const { buildWeave } = await import(pathToFileURL(path.join(ROOT, 'standalone/sixty-hz-lab/src/weave-scene.js')).href);
    const B = buildWeave({ len: 2, tw: 0 }), labC = [...new Set(B.families.map((x) => up(x.color)))].sort(), pageC = [...new Set(N.surfaces['2222'].classes.filter((c) => c.drawn > 0).map((c) => c.colour))].sort();
    N.lab = { families: B.families.length, colours: labC.map(colourName), pageColours: pageC.map(colourName), agree: JSON.stringify(labC) === JSON.stringify(pageC) };
  } catch (err) { N.lab = null; process.stderr.write('lab: ' + err.message + '\n'); }
  // (4) the live comparison
  if (L && L.ran) {
    L.compare = {};
    for (const sig of SURFACES) if (L.surfaces[slug(sig)]) L.compare[slug(sig)] = compareLive(sig, L.surfaces[slug(sig)], N.disc);
    L.compareStates = {};
    for (const [k, rec] of Object.entries(L.states || {})) L.compareStates[k] = compareLive(rec.sig, rec, N.disc, decode(rec.address));
  }
  // (5) the pictures
  const figures = [];
  if (L && L.ran && L.shots) for (const sig of SHOTS) {
    const s = L.shots[slug(sig)], png = s && (s.png.startsWith('RES/') ? path.join(RES, s.png.slice(4)) : s.png);
    if (!s || !fs.existsSync(png)) continue;
    fs.mkdirSync(OUT.figures, { recursive: true });
    const webp = path.join(OUT.figures, `today-${slug(sig)}.webp`), enc = toWebp(png, webp);
    execFileSync(DWEBP, ['-quiet', webp, '-o', path.join(SCRATCH, `look-${slug(sig)}.png`)]);
    const f = N.surfaces[slug(sig)], c = L.compare[slug(sig)];
    const facts = {
      figure: `today-${slug(sig)}`, file: `figures/today-${slug(sig)}.webp`, alt: '', sig, text: f.text, page: `../fenchel-nielsen-cut.html#k=${sig}&print=weave`, address: f.address, commit,
      what: 'the Pattern pane of the built page (standalone/fenchel-nielsen/site/index.html) in print=weave at the default state: canvas c2 cut to a square about the disc, the Cut button and the scroll hint hidden, the names of the features kept', window: VIEW, canvasCss: [L.surfaces[slug(sig)].rect.w, L.surfaces[slug(sig)].rect.h], clipCss: s.clipCss, Rpx: L.surfaces[slug(sig)].Rpx,
      webp: { size: [720, 720], bytes: enc.bytes, quality: enc.quality, overLimit: !!enc.over },
      kept: f.kept, inSight: f.inSight, colours: f.colourList.map((x) => ({ name: x.name, hex: x.hex, classes: x.classes, widestPx: x.widestPx })), types: f.typeList.map((t) => ({ key: t.key, says: t.says, classes: t.classes, colours: t.colours })), pile: f.pile,
      crossings: f.crossings, crossingsOfTwoClasses: f.crossingsOfTwoClasses, mostLinesThroughAPoint: f.mostLinesThroughAPoint, generalPosition: f.generalPosition, whereThreeOrMore: f.whereThreeOrMore,
      // (where no three lines meet: three that miss a triple point by under 0.01, the copy nearest the middle)
      nearMiss: f.generalPosition && f.crossings ? nearMissOf(pageWeave(bareModel(sig), N.disc), N.disc) : null,
      interlacing: 'a pile: each colour one fill, over the colours before it; within a colour no band is on top', onScreen: c ? c.screen.found.map((x) => x.name) : null, nodeAgreesWithPage: c ? c.agree : null, status: 'observed (the picture), computed (the numbers)',
    };
    facts.alt = pictureAlt(facts);                       // (the key stays where the literal put it, after file)
    writeJson(path.join(OUT.figures, `today-${slug(sig)}.json`), facts);
    figures.push({ figure: facts.figure, bytes: enc.bytes, quality: enc.quality, look: resRel(path.join(SCRATCH, `look-${slug(sig)}.png`)) });
  }
  // (6) prints and notes
  const extra = {};
  for (const sig of ['237', '23i', '555', 'iii', '22*i', '33*23', '23f', '222f', '22f']) {
    try {
      const P = pageWeave(bareModel(sig), N.disc), cols = [...new Set(P.shown.map((c) => up(c.painted)))], r = P.classes.map((c) => c.ratio).filter((x) => x > 1 + 1e-6).sort((a, b) => a - b);
      extra[sig] = { withWidth: P.classes.filter((c) => c.half > 0).length, inSight: P.shown.length, colours: cols.length, names: cols.map(colourName), loose: P.loose, lmin: P.W.lmin, next: r.length ? +r[0].toFixed(5) : null };
    } catch (err) { extra[sig] = { error: err.message }; }
  }
  const P = printsRows(N, L), notes = auditNotes(N, L, extra);
  // (7) write
  const liveOut = L && L.ran ? { ran: true, playwrightFrom: L.playwrightFrom, chrome: L.chrome, page: L.page, served: L.served, viewport: L.viewport, agree: Object.values(L.compare).filter((c) => c.agree).length, of: Object.keys(L.compare).length, statesAgree: Object.values(L.compareStates).filter((c) => c.agree).length, statesOf: Object.keys(L.compareStates).length, compare: L.compare, compareStates: L.compareStates, prints: Object.fromEntries(Object.entries(L.prints).map(([k, v]) => [k, { ...v, histogram: { n: v.histogram.n, top: v.histogram.top.slice(0, 12).map(([key, n]) => [hexOf([(key >> 16) & 255, (key >> 8) & 255, key & 255]), n]) } }])) } : { ran: false, why: L ? L.why : 'run with --no-browser and no earlier result' };
  const facts = {
    order: 'audit-today', commit, base: BASE, pageFilesAsAtBase: same, tool: 'tools/audit-today.mjs', node: process.version,
    words: { class: 'a closed geodesic the engine keeps (weave.js)', inSight: 'a class whose band has a width and at least one drawn line (disc.js leaves out a band narrower than 0.6 px where it is widest)', type: 'the branch of weaving.js groupsOf that coloured the band, before the shading by length (the tables call it the band\'s kind; the page keeps "type" for a way of parting the point features, the keys "parts:")', coloursShown: 'the colours painted on the bands in sight, after shading', default: 'the page opened on the bare address #k=<sig>&print=weave; cut into pairs of pants (generic(sig, 0)) the page shows the same classes in the same colours (sameWeaveCutIntoPants)', crossings: 'pairs of drawn band lines meeting within the radius R about the middle (on 2222 within the canvas); points where three or more meet are counted with where they lie', sweep: '9 Lengths log-spaced over the slider (0.6 to 7) x 10 Twists (-0.5 to 0.4) of the first cut or waist with a Twist, from the surface cut into pairs of pants, each state opened fresh from its address' },
    window: { viewport: VIEW, canvasCss: [canvas.w, canvas.h], Rpx: N.disc.Rpx, discRadius: N.disc.radius('H'), source: L && L.ran ? 'read from the built page' : 'the size the earlier live check read (no browser this run)' },
    surfaces: N.surfaces,
    sweep: N.sweep,
    lab: N.lab,
    live: liveOut,
    liveRaw: L && L.ran ? { ...rawOf(L, false), wholeHistogramsIn: resRel(RAW) } : null,
    figures,
    prints: { rows: P.rows.map((r) => ({ page: r.page, print: r.print, href: r.href, status: r.status, overUnder: r.overUnder || null, ruleJumps: !!r.ruleJumps, cited: r.cited.map((c) => c.at), lastChanged: r.lastChanged })), caption: overUnderWords(P.rows), dropped: P.dropped.map((d) => ({ page: d.page, print: d.print, why: d.why, cited: d.cited.map((c) => c.at) })) },
    extraSurfaces: extra,
    citesNotFound: MISSING,
  };
  writeJson(OUT.facts, facts);
  if (B && L && L.ran) fs.writeFileSync(RAW, JSON.stringify(rawOf(L, true)) + '\n');
  fs.mkdirSync(path.dirname(OUT.table), { recursive: true });
  fs.writeFileSync(OUT.table, todayHtml(N, L && L.ran ? { compare: L.compare, compareStates: L.compareStates } : null, commit));
  fs.writeFileSync(OUT.prints, printsHtml(P, commit));
  writeJson(OUT.notes, { order: 'audit-today', commit, base: BASE, note: 'Each entry: where the text is (file:line at this commit), what it says (in my words), what the code does, the evidence, and the status. kind "silent": the text is not false but leaves out what the code does. "resolved" holds the audits\' items that are no longer true.', notes: notes.notes, resolved: notes.resolved, extra });
  process.stderr.write(`wrote ${rel(OUT.facts)}, ${rel(OUT.table)}, ${rel(OUT.prints)}, ${rel(OUT.notes)}, ${figures.length} figures; cites not found: ${MISSING.length}\n`);
  if (MISSING.length) process.stderr.write(MISSING.join('\n') + '\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
