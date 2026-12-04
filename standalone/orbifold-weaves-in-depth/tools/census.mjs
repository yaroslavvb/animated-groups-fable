// tools/census.mjs — the census of the cyclic rule (SPEC section 8, "census").
//
// Every sphere with four point features the Fenchel–Nielsen page reads (orders 2..9 and i for a cusp, as multisets:
// 495, the flat 2222 left out: 494), over the (Length, Twist) plane of its one cut. At each state the bands are the
// page's own: the classes its Weave shows (lib/engine.mjs sceneOf 'window': up to 1.9 times the shortest, a class
// drawn narrower than 0.6 px everywhere in the 541 px pane left out) at the page's half-widths (0.055, fading from
// 1.35 to 1.9 times the shortest, times min(1, 0.032 lmin / 0.055)), and again with every band at the full 0.055.
// Under cycle(+1) (type 0 over 1, 1 over 2, 2 over 0; one type fused) the only inconsistent triples are three
// pairwise crossing lines of the three types, and a picture of the rule can be laid without contradiction iff no such
// triple has clearance rho <= 1 (SPEC section 4: rho = min_q max_i d(q, l_i) / w_i; rho <= 1 iff the three bands
// share a point).
//
// What is searched: the whole orbifold, not a window of the picture. The lines of one class are one orbit of the
// group, and a translation of the class's length along any of its lines is in the group; so every triangle of lines
// of classes A, B, C (A the shortest of the three) has a copy whose A-B corner lies on ONE line a of A, within half
// A's length of the foot of the middle on a. For every choice of one class of each type, the census takes that
// stretch of the line of A nearest the middle, every line of B that crosses it there, and every line of C that can
// pass within reach of the crossing (lib/geometry.mjs triplesOf's exact pruning, at rho <= RHO_MAX with every band
// at the full width: a superset of the page's). The scene must list every line that can matter: the stretch is
// within acosh(cosh d0 cosh(len_A / 2)) of the middle (d0: the line's distance) and a crossing's reach beyond it;
// where that exceeds the radius lines were listed to, the state is listed again farther out (3.4, then 4.3, 5.2,
// 6.1); a state still short is counted as incomplete.
//
// The clearance is EXACT (the convex minimum). For three pairwise crossing lines its least value is where the three
// weighted distances are equal, inside the triangle (KKT: the gradients of the three distances there are the
// directions away from the three sides, which span the plane positively; on two lines that cross the third kind of
// place, lib/geometry.mjs clearance's (b), cannot arise). With the signs s_i of the inside, q = M^-1 b(rho),
// b_i = s_i sinh(rho w_i), and <q, q> = -1 has exactly one positive root (two would be two minima of a convex
// function at different values); it is found by a safeguarded Newton iteration to machine precision
// (`clearanceOfTriangle`). Nearly concurrent lines (|det M| tiny) go to lib/geometry.mjs clearance itself. The
// solver is checked against lib/geometry.mjs clearance (`check`, and at every surface's least value in the run).
// Beside it, as a second column, the first-order formula of RES/scout/rps-census.mjs, 2A / (w_a s_a + w_b s_b +
// w_c s_c) (Heron on the hyperbolic sides), on the same triangles; and, as a third, the old census's whole method
// (lines within 3.0, the 0-1 corner within 1.7 of the middle, the third line within sinh 1.2 of it, every side at
// most 1.2, the first-order formula) on today's classes and widths, to say what its cuts and its formula missed.
//
// The scene of a state: lib/engine.mjs sceneOf costs about 9 ms a state on the Intel (a new walk for the classes,
// tiles out to 4.9, P-sides, the group's steps), 14,000 s for the 1.5 million states of the 61 x 51 grid. The census
// makes the same scene with less work (`leanScene`): the page's weave carried along each Twist row as the page
// carries it while a slider moves (weave(m, prev), and a new walk as soon as W.stale reaches 1: weave.js says no
// class can come into sight before that), tiles only as far as the search needs, and no P-sides or motions. It copies
// sceneOf's 'window' branch for the classes, their types, colours and widths; where its shorter reach cannot settle
// one of them (a point feature with no copy within reach, a class with no line within reach, a listing capped) the
// state goes to sceneOf itself. `check` compares the two at sampled states: classes, lengths, types, colours,
// half-widths and lines must agree.
//
//   node tools/census.mjs worker <nL> <nT> <sig> ...            one JSON line a surface on stdout
//   node tools/census.mjs all [--workers 8] [--grid 61x51] [--out FILE] [--sigs a,b,...] [--resume]
//   node tools/census.mjs check [--per 3] [--rows 3333,2345,2233,iiii] [--out FILE]
//   node tools/census.mjs oldcarry FILE.jsonl [--old RES/scout/rps-census.jsonl] [--n 5] [--out FILE]
//   node tools/census.mjs summary FILE.jsonl [--check FILE] [--old FILE] [--oldcarry FILE] [--log FILE]
//                                                               -> data/facts/census.json, figures/census.svg + .json
//
// Run the grid on the mini (SPEC section 6): it keeps several cores busy for minutes (3.4 min on 8 workers there,
// Thu 3 Dec 2026). `oldcarry` asks, on the Twist rows where the old census's least values moved most, whether its
// classes were the page's (its carried weave against a new walk). `summary` reads the run's lines, the check, the old
// file and oldcarry's answer, and writes the facts, the chart and the chart's facts.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sceneOf, generic, pageRadius, PAGE, colourName } from '../lib/engine.mjs';
import { clearance, clearanceFirstOrder, meet, side, footOf, mdot, mcross, unitLn, det3, dist } from '../lib/geometry.mjs';
import { weave, linesOf, bandOf } from '../../fenchel-nielsen/src/weave.js';
import { partOf, rankOf, colorOf, PARTS, PLAIN } from '../../fenchel-nielsen/src/weaving.js';
import { featuresOf, setLen, setTw, refresh, encode, decode } from '../../fenchel-nielsen/src/model.js';
import { centreView, reroot } from '../../fenchel-nielsen/src/tree.js';
import { scene as patternScene } from '../../fenchel-nielsen/src/pattern.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const STUDY = path.resolve(HERE, '..');
export const RES = process.env.ORBIFOLD_WEAVES_RES || path.join(process.env.HOME || '', 'drive.unsynced/artifacts/orbifold-weaves');

/** The half-width of a band at the page's full width (page.js WEAVE.W0). */
export const W_FULL = PAGE.WEAVE.W0;
/** Triangles are looked for up to this clearance (at the full width): every surface's least value lies far below it. */
export const RHO_MAX = 6;
/** The radii the lines are listed to, in turn, until the search is complete (the lib's R_DEFAULT is 4.3). */
export const RADII = [3.4, 4.3, 5.2, 6.1];
/** The grid: Lengths L0..L1 in nL steps evenly in log, Twists -0.5..0.5 in nT steps (both ends: one full twist apart, the same surface). */
export const L0 = 0.7, L1 = 6.5;
/** The old census's cuts (RES/scout/rps-census.mjs): lines within 3.0, the 0-1 corner within 1.7, the third line within sinh 1.2 of it, sides at most 1.2. */
export const OLD = Object.freeze({ R: 3.0, Rx: 1.7, near: 1.2 });
const NAMES3 = ['blue', 'vermilion', 'purple'];

// ---------------------------------------------------------------------------------------------------------------
// surfaces and states

/** The 494 signatures: four orders from 2..9 and i (a cusp), as multisets, 2222 (flat) left out; the old census's order. */
export function surfaces() {
  const ord = '23456789i', out = [];
  for (let a = 0; a < 9; a++) for (let b = a; b < 9; b++) for (let c = b; c < 9; c++) for (let d = c; d < 9; d++) {
    const s = ord[a] + ord[b] + ord[c] + ord[d];
    if (s !== '2222') out.push(s);
  }
  return out;
}
export const twosOf = (sig) => [...sig].filter((c) => c === '2').length;

/** The grid's Lengths and Twists, rounded to the address's five decimals (so that a state is its address). */
export function gridOf(nL, nT) {
  const r5 = (v) => Math.round(v * 1e5) / 1e5;
  const lens = Array.from({ length: nL }, (_, i) => r5(L0 * Math.pow(L1 / L0, nL > 1 ? i / (nL - 1) : 0)));
  const tws = Array.from({ length: nT }, (_, j) => r5(nT > 1 ? -0.5 + j / (nT - 1) : 0));
  return { lens, tws };
}

/** A surface cut into its pair of pants as the page cuts it (lib/engine.mjs generic, seed 0), and the id of its one cut. */
export function cutSurface(sig) {
  const m = generic(sig, 0);
  const ids = Object.entries(m.st.cuts).filter(([, c]) => c.arc === undefined).map(([i]) => i);
  if (ids.length !== 1) throw new Error(`${sig}: ${ids.length} cuts`);
  return { m, id: ids[0] };
}
/**
 * Set the model to (Length, Twist) of its cut, standing as the page stands when it opens that address (model.js
 * decode: the middle of the cone points in the middle of the picture, the tree on the tile under it; without this the
 * view stays where it was at the first state and drifts off as the numbers move); its address.
 */
export function stateTo(m, id, len, tw) {
  setLen(m, id, len, true);
  setTw(m, id, tw, true);
  m.st.root = 0;
  centreView(m.st);
  reroot(m.st);
  refresh(m);
  return encode(m);
}

/**
 * The page's weave at the model's present numbers, carried on from the weave of the state before (page.js weaveOf
 * while a slider moves): weave(m, prev) reads prev's classes again for the new numbers, and as soon as W.stale
 * reaches 1 (a class the last walk did not keep may then be in sight) a new walk is made. prev null: a new walk.
 */
export function pageWeaveOn(m, prev) {
  if (prev) {
    const W = weave(m, prev, PAGE.WEAVE);
    if (W.stale < 1 && W.lmin > 0) return { W, walked: false };
  }
  return { W: weave(m, null, PAGE.WEAVE), walked: true };
}

// ---------------------------------------------------------------------------------------------------------------
// the scene, lean: lib/engine.mjs sceneOf's 'window' branch, with the tiles only as far as R

const RPX_PANE = (PAGE.PANE * PAGE.DISC_SHARE) / 2;
/**
 * The scene of the census at radius R: { classes: [{ k, len, type, colour, colourName, pageHalf }], lines: [{ n, k }]
 * (every line of a class shown that passes within R), R, lmin, wide, Rp, path: 'lean' }, or { fail: why } where the
 * reach R cannot settle what sceneOf settles (then sceneOf is asked). W: the page's weave at m's numbers.
 * Why it agrees with sceneOf, step by step (engine.mjs line numbers at 80d2ecee):
 *  - classes in sight (248): bandOf(W, k).half > 0, and shown: some line of k within the page's radius Rp is drawn
 *    0.6 px wide or more. The widest is the line nearest the middle (the factor 1 / (1 + cosh d) falls with d), so
 *    the test needs only that line, provided it is within both R and Rp; a class with no line within min(R, Rp)
 *    fails over to sceneOf.
 *  - types (236-240): partOf on the class's lines and the copies of the point features. On a sphere a simple closed
 *    geodesic parts it in two, so every copy of a feature lies on one kind of region of the class's lines (the two
 *    kinds by turns), and the mask partOf reads is the same at every radius at which every feature has a copy: sceneOf
 *    reads it out to 4.6 at least, this out to R; where a feature has no copy within R - 0.05 (partOf's reach), the
 *    state fails over.
 *  - colours (270): groupsOf reads the same partOf at the page's radius Rp; for a four-point sphere (no handle, no
 *    mirror, no funnel) colorOf gives PARTS[type], or PLAIN where some feature has no copy within Rp - 0.05. Where
 *    every feature has a copy within min(R, Rp) - 0.05 the colour is PARTS[type]; otherwise the state fails over.
 *  - half-widths (276): bandOf(W, k).half times min(1, 0.032 lmin / W0).
 */
export function leanScene(m, W, R, pane = PAGE.PANE) {
  if (!(W.lmin > 0)) return { fail: 'no class' };
  if (W.capped) return { fail: 'W capped: ' + W.capped };
  const wide = Math.min(1, (PAGE.WEAVE_NARROW * W.lmin) / (W.W0 || PAGE.WEAVE.W0));
  const Rp = pageRadius((W.W0 || PAGE.WEAVE.W0) * wide, pane);
  const raw = patternScene(m, R + 0.3);
  const all = linesOf(m, W, raw.tiles, R);
  if (all.capped) return { fail: 'linesOf capped' };
  const feats = featuresOf(m), pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), nF = pointy.length;
  if (nF !== 4) return { fail: nF + ' point features' };
  const pointAt = new Map(pointy.map((x, j) => [x.i, j]));
  const lim = Math.cosh(R - 0.05), pts = [], wit = [];
  for (const c of raw.cones) { const j = pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const c of raw.cusps || []) { const j = pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  // every feature with a copy within min(R, Rp) - 0.05: the types read here are sceneOf's, and the colours the page's
  const limBoth = Math.cosh(Math.min(R, Rp) - 0.05), have = new Set();
  for (const q of pts) if (q.p[2] < limBoth) have.add(q.f);
  if (have.size < nF) return { fail: 'a feature with no copy within ' + Math.min(R, Rp).toFixed(2) };
  // the nearest line of each class in sight
  const nearest = new Map();
  for (const l of all) { const z = Math.abs(l.n[2]), was = nearest.get(l.k); if (was === undefined || z < was) nearest.set(l.k, z); }
  const shRp = Math.sinh(Math.min(R, Rp));
  const classes = [];
  for (let k = 0; k < W.classes.length; k++) {
    const half = bandOf(W, k).half;
    if (!(half > 0)) continue;
    const z = nearest.get(k);
    if (z === undefined || z > shRp) return { fail: `class ${k} has no line within ${Math.min(R, Rp).toFixed(2)}` };
    const px = (2 * half * wide * RPX_PANE) / (1 + Math.sqrt(1 + z * z));
    if (!(px >= PAGE.BAND_MIN)) continue;
    const c = W.classes[k];
    if (c.mirror || c.simple === false) return { fail: 'a mirror or a class that is not simple' };
    const part = partOf(all, k, pts, nF, wit);
    if (!part) return { fail: `class ${k}: nothing to tell its type by` };
    const type = rankOf(part, nF), colour = colorOf(part, nF, pointy.map((x) => x.color));
    classes.push({ k, len: c.len, type: part.sep ? type : null, colour, colourName: colourName(colour), pageHalf: half * wide });
  }
  classes.sort((a, b) => a.len - b.len || a.k - b.k);
  const kept = new Set(classes.map((c) => c.k));
  return { classes, lines: all.filter((l) => kept.has(l.k)).map((l) => ({ n: l.n, k: l.k })), R, lmin: W.lmin, wide, Rp, path: 'lean' };
}

/** The same from lib/engine.mjs sceneOf (the reference): lines within R. */
export function libScene(addr, R) {
  const S = sceneOf(addr, { R });
  return {
    classes: S.classes.map((c) => ({ k: c.k, len: c.len, type: c.separating ? c.type : null, colour: c.colour, colourName: c.colourName, pageHalf: c.pageHalf })),
    lines: S.lines.map((l) => ({ n: l.n, k: l.k })), R, lmin: S.W.lmin, wide: S.wide, Rp: S.pageR, path: 'sceneOf',
  };
}

// ---------------------------------------------------------------------------------------------------------------
// clearance of a triangle, exact

/**
 * The clearance of three pairwise crossing lines (unit normals ns) with half-widths ws: rho = min_q max_i
 * d(q, l_i) / w_i, and the point q. The three weighted distances are equal at q, inside the triangle: with s_i the
 * sign of <n_i, .> on the inside (that of the corner opposite line i), q(r) = M^-1 b(r), b_i = s_i sinh(r w_i),
 * M's rows (n_i0, n_i1, -n_i2), and h(r) = <q(r), q(r)> + 1 = 1 at r = 0 has exactly one positive root. Found by
 * Newton's method inside a bracket that bisection keeps. Returns null where M is nearly singular (three lines
 * nearly through one point: lib/geometry.mjs clearance has a compass search for those) or the root is not found.
 */
export function clearanceOfTriangle(ns, ws, corners = null) {
  const [na, nb, nc] = ns;
  const v = corners || [meet(nb, nc), meet(na, nc), meet(na, nb)];
  if (!v[0] || !v[1] || !v[2]) return null;
  const s0 = side(na, v[0]) > 0 ? 1 : -1, s1 = side(nb, v[1]) > 0 ? 1 : -1, s2 = side(nc, v[2]) > 0 ? 1 : -1;
  const M0 = [na[0], na[1], -na[2]], M1 = [nb[0], nb[1], -nb[2]], M2 = [nc[0], nc[1], -nc[2]];
  const D = det3(M0, M1, M2);
  const scale = Math.max(Math.abs(na[0]) + Math.abs(na[1]) + Math.abs(na[2]), Math.abs(nb[0]) + Math.abs(nb[1]) + Math.abs(nb[2]), Math.abs(nc[0]) + Math.abs(nc[1]) + Math.abs(nc[2]));
  if (!(Math.abs(D) > 1e-9 * scale * scale * scale)) return null;
  const cr = (u, w) => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const c0 = cr(M1, M2), c1 = cr(M2, M0), c2 = cr(M0, M1);
  // q = (c0 b0 + c1 b1 + c2 b2) / D; h(r) = q0^2 + q1^2 - q2^2 + 1, and its derivative
  const w0 = ws[0], w1 = ws[1], w2 = ws[2];
  const qOf = (r) => { const b0 = s0 * Math.sinh(r * w0), b1 = s1 * Math.sinh(r * w1), b2 = s2 * Math.sinh(r * w2); return [(c0[0] * b0 + c1[0] * b1 + c2[0] * b2) / D, (c0[1] * b0 + c1[1] * b1 + c2[1] * b2) / D, (c0[2] * b0 + c1[2] * b1 + c2[2] * b2) / D]; };
  const hd = (r) => {
    const b0 = s0 * Math.sinh(r * w0), b1 = s1 * Math.sinh(r * w1), b2 = s2 * Math.sinh(r * w2);
    const d0 = s0 * w0 * Math.cosh(r * w0), d1 = s1 * w1 * Math.cosh(r * w1), d2 = s2 * w2 * Math.cosh(r * w2);
    const q0 = (c0[0] * b0 + c1[0] * b1 + c2[0] * b2) / D, q1 = (c0[1] * b0 + c1[1] * b1 + c2[1] * b2) / D, q2 = (c0[2] * b0 + c1[2] * b1 + c2[2] * b2) / D;
    const p0 = (c0[0] * d0 + c1[0] * d1 + c2[0] * d2) / D, p1 = (c0[1] * d0 + c1[1] * d1 + c2[1] * d2) / D, p2 = (c0[2] * d0 + c1[2] * d1 + c2[2] * d2) / D;
    return [q0 * q0 + q1 * q1 - q2 * q2 + 1, 2 * (q0 * p0 + q1 * p1 - q2 * p2)];
  };
  // a bracket: lo with h > 0 (r = 0), hi with h < 0, found by doubling from the first-order guess (the side on line a
  // runs between its corners v1 = a∩c and v2 = a∩b, and so on)
  const da = Math.acosh(Math.max(1, -mdot(v[1], v[2]))), db = Math.acosh(Math.max(1, -mdot(v[0], v[2]))), dc = Math.acosh(Math.max(1, -mdot(v[0], v[1])));
  const sp = (da + db + dc) / 2, A = Math.sqrt(Math.max(0, sp * (sp - da) * (sp - db) * (sp - dc)));
  let guess = (2 * A) / (w0 * da + w1 * db + w2 * dc);
  if (!(guess > 0) || !Number.isFinite(guess)) guess = 1e-3 / Math.max(w0, w1, w2);
  let lo = 0, hi = guess, hHi = hd(hi)[0], it = 0;
  while (!(hHi < 0) && it < 200) { lo = hi; hi *= 2; hHi = hd(hi)[0]; it++; }
  if (!(hHi < 0)) return null;
  let r = 0.5 * (lo + hi);
  for (let k = 0; k < 200; k++) {
    const [h, dh] = hd(r);
    if (h > 0) lo = r; else hi = r;
    let next = r - h / dh;
    if (!(next > lo && next < hi)) next = 0.5 * (lo + hi);
    if (Math.abs(next - r) <= 1e-15 * (1 + r) || hi - lo <= 1e-15 * (1 + hi)) { r = next; break; }
    r = next;
  }
  const q = qOf(r), qq = q[0] * q[0] + q[1] * q[1] - q[2] * q[2];
  if (!(qq < 0) || !(q[2] > 0)) return null;
  const k1 = 1 / Math.sqrt(-qq);
  return { rho: r, q: [q[0] * k1, q[1] * k1, q[2] * k1] };
}
/** The exact clearance, by clearanceOfTriangle where it applies, else lib/geometry.mjs clearance. */
export function exactRho(ns, ws, corners) {
  const t = clearanceOfTriangle(ns, ws, corners);
  if (t) return { rho: t.rho, q: t.q, by: 'triangle' };
  const c = clearance(ns, ws);
  return { rho: c.rho, q: c.q, by: 'lib' };
}
/** The first-order clearance 2A / (w_a s_a + w_b s_b + w_c s_c) from the corners (RES/scout/rps-census.mjs; lib clearanceFirstOrder). corners: [v_a = b∩c, v_b = a∩c, v_c = a∩b]. */
export function firstOrder(ws, corners) {
  const [va, vb, vc] = corners;
  // (hyp.js dist, 2 asinh(|u - v| / 2): acosh(-<u, v>), as the old census wrote it, resolves a side only to about 1e-8)
  const sa = dist(vb, vc), sb = dist(va, vc), sc = dist(va, vb);
  const sp = (sa + sb + sc) / 2, A = Math.sqrt(Math.max(0, sp * (sp - sa) * (sp - sb) * (sp - sc))), den = ws[0] * sa + ws[1] * sb + ws[2] * sc;
  // (three lines through one point: no triangle, sides 0, and the formula's 0 / 0 is read as 0, as the exact value is)
  return { rho: den > 0 ? (2 * A) / den : 0, sides: [sa, sb, sc] };
}

// ---------------------------------------------------------------------------------------------------------------
// the triangles of three types, over the whole orbifold

const dO = (p) => Math.acosh(Math.max(1, p[2]));
/**
 * The least clearance of three bands of the three types at a state, over the whole orbifold (see the head of this
 * file), at the page's half-widths and at the full width, exact and by the first-order formula on the same
 * triangles. sc: a scene (leanScene or libScene). Returns { ex: [page, full], fo: [page, full] (Infinity: no triangle
 * within RHO_MAX), at: [page, full] (the least exact one's triangle), tris, combos, need (the radius the search
 * needed), incomplete (stretches or crossings whose reach went beyond sc.R), worstFo (the triangle where the
 * first-order formula is farthest from the exact value, among those with exact rho <= 3), libCalls }.
 */
export function cycleClearance(sc, rhoMax = RHO_MAX, collect = null) {
  const byType = [[], [], []], lines = new Map();
  for (const c of sc.classes) if (c.type === 0 || c.type === 1 || c.type === 2) byType[c.type].push(c);
  for (const l of sc.lines) { let a = lines.get(l.k); if (!a) lines.set(l.k, a = []); a.push(l.n); }
  const out = { ex: [Infinity, Infinity], fo: [Infinity, Infinity], at: [null, null], tris: 0, combos: 0, need: 0, incomplete: 0, worstFo: null, libCalls: 0 };
  const Af = Math.sinh(rhoMax * W_FULL), wf = [W_FULL, W_FULL, W_FULL];
  for (const c0 of byType[0]) for (const c1 of byType[1]) for (const c2 of byType[2]) {
    out.combos++;
    const [A, B, C] = [c0, c1, c2].sort((x, y) => x.len - y.len || x.k - y.k);
    const LA = lines.get(A.k), LB = lines.get(B.k), LC = lines.get(C.k);
    if (!LA || !LB || !LC) { out.incomplete++; continue; }
    let a = LA[0];
    for (const n of LA) if (Math.abs(n[2]) < Math.abs(a[2])) a = n;
    const f = footOf(a), u = unitLn(mcross(a, f)), half = A.len / 2;
    const reachA = Math.acosh(Math.cosh(Math.asinh(Math.abs(a[2]))) * Math.cosh(half));
    out.need = Math.max(out.need, reachA);
    if (reachA > sc.R) out.incomplete++;
    const wp = [A.pageHalf, B.pageHalf, C.pageHalf];
    for (const b of LB) {
      const p = meet(a, b);
      if (!p) continue;
      if (Math.abs(Math.asinh(mdot(u, p))) > half * (1 + 1e-12) + 1e-12) continue;
      const g = Math.abs(mdot(a, b)), Dg = 1 - g * g;
      if (!(Dg > 0)) continue;
      const reach = Math.acosh(Math.sqrt(1 + (2 * Af * Af * (1 + g)) / Dg)), bound = rhoMax * W_FULL + reach, dp = dO(p);
      out.need = Math.max(out.need, dp + bound);
      if (dp + bound > sc.R) out.incomplete++;
      const sb = Math.sinh(bound);
      for (const c of LC) {
        if (Math.abs(side(c, p)) > sb) continue;
        const pac = meet(a, c), pbc = meet(b, c);
        if (!pac || !pbc) continue;
        const ns = [a, b, c], corners = [pbc, pac, p];
        out.tris++;
        if (collect) collect.push({ ns, ws: [wp, wf], corners });
        const e = [exactRho(ns, wp, corners), exactRho(ns, wf, corners)];
        const fo = [firstOrder(wp, corners), firstOrder(wf, corners)];
        for (let w = 0; w < 2; w++) {
          if (e[w].by === 'lib') out.libCalls++;
          if (e[w].rho < out.ex[w]) { out.ex[w] = e[w].rho; out.at[w] = { lens: [A.len, B.len, C.len], types: [A.type, B.type, C.type], sides: fo[w].sides, q: dO(e[w].q || p), ns, ws: w ? wf : wp, fo: fo[w].rho }; }
          if (fo[w].rho < out.fo[w]) out.fo[w] = fo[w].rho;
        }
        if (e[0].rho <= 3 && e[0].rho >= 0.01) {
          const rel = Math.abs(fo[0].rho - e[0].rho) / e[0].rho;
          if (!out.worstFo || rel > out.worstFo.rel) out.worstFo = { rel, ex: e[0].rho, fo: fo[0].rho, sides: fo[0].sides };
        }
      }
    }
  }
  return out;
}

/**
 * The old census's whole method (RES/scout/rps-census.mjs) on a scene: lines within 3.0; for a of type 0 and b of
 * type 1 crossing within 1.7 of the middle, c of type 2 within sinh 1.2 of that crossing, every side at most 1.2;
 * the first-order formula. -> { fo: [page, full], ex: [page, full] (the exact clearance of the triangle the old
 * method found least), tris }.
 */
export function oldMethod(sc) {
  const { R, Rx, near } = OLD, sh = Math.sinh(R), zx = Math.cosh(Rx), sn = Math.sinh(near);
  const type = new Map(sc.classes.map((c) => [c.k, c])), by = [[], [], []];
  for (const l of sc.lines) { const c = type.get(l.k); if (c && (c.type === 0 || c.type === 1 || c.type === 2) && Math.abs(l.n[2]) <= sh) by[c.type].push({ n: l.n, w: c.pageHalf }); }
  const out = { fo: [Infinity, Infinity], ex: [Infinity, Infinity], tris: 0 };
  const best = [null, null];
  for (const a of by[0]) for (const b of by[1]) {
    const pab = meet(a.n, b.n);
    if (!pab || pab[2] > zx) continue;
    for (const c of by[2]) {
      if (Math.abs(side(c.n, pab)) > sn) continue;
      const pac = meet(a.n, c.n), pbc = meet(b.n, c.n);
      if (!pac || !pbc) continue;
      const corners = [pbc, pac, pab], ws = [[a.w, b.w, c.w], [W_FULL, W_FULL, W_FULL]];
      const f0 = firstOrder(ws[0], corners);
      if (Math.max(...f0.sides) > near) continue;
      out.tris++;
      for (let w = 0; w < 2; w++) {
        const rho = w ? firstOrder(ws[1], corners).rho : f0.rho;
        if (rho < out.fo[w]) { out.fo[w] = rho; best[w] = { ns: [a.n, b.n, c.n], ws: ws[w], corners }; }
      }
    }
  }
  for (let w = 0; w < 2; w++) if (best[w]) out.ex[w] = exactRho(best[w].ns, best[w].ws, best[w].corners).rho;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// one surface over the grid

/** The scene of a state for the census: lean at the first radius that completes the search, else sceneOf; and the search. */
export function stateOf(m, W, addr, { radii = RADII, lean = true } = {}) {
  let last = null;
  for (const R of radii) {
    let sc = lean ? leanScene(m, W, R) : null, why = null;
    if (!sc || sc.fail) { why = sc ? sc.fail : null; sc = libScene(addr, R); sc.why = why; }
    const cc = cycleClearance(sc);
    last = { sc, cc };
    if (cc.incomplete === 0) return last;
  }
  return last;
}

const fix = (x, d = 5) => (Number.isFinite(x) ? +x.toFixed(d) : null);
/** The census of one surface over the grid -> one record (see summary for what it carries). */
export function censusOf(sig, nL, nT, { lean = true } = {}) {
  const t0 = performance.now();
  const { lens, tws } = gridOf(nL, nT);
  const { m, id } = cutSurface(sig);
  const rec = {
    sig, twos: twosOf(sig), grid: [nL, nT], states: 0, failed: 0, err: null,
    three: 0, threeColours: 0, colours: {}, walks: 0, paths: {}, radii: {}, incomplete: 0, need: 0, libCalls: 0, tris: 0,
    ex: { page: null, full: null }, fo: { page: null, full: null }, old: { page: null, full: null }, oldEx: { page: null, full: null },
    over: { ex: [0, 0], fo: [0, 0], old: [0, 0] }, withTri: { ex: [0, 0], old: [0, 0] },
    // states where the verdict (rho <= 1: the three bands share a point) of the first-order formula (same triangles)
    // or of the old method differs from the exact one: an overlap missed, or one claimed that is not there
    disagree: { missedByFo: [0, 0], falseByFo: [0, 0], missedByOld: [0, 0], falseByOld: [0, 0], examples: { fo: [], old: [] } },
    worstFo: null, rows: [],
  };
  const least = { ex: [Infinity, Infinity], fo: [Infinity, Infinity], old: [Infinity, Infinity], oldEx: [Infinity, Infinity] };
  const atLeast = { ex: [null, null] };
  for (let i = 0; i < lens.length; i++) {
    let prev = null;
    const row = { len: lens[i], exPage: Infinity, exFull: Infinity, three: 0 };
    for (let j = 0; j < tws.length; j++) {
      let addr = null;
      try {
        addr = stateTo(m, id, lens[i], tws[j]);
        const pw = pageWeaveOn(m, prev);
        prev = pw.W;
        if (pw.walked) rec.walks++;
        const { sc, cc } = stateOf(m, pw.W, addr, { lean });
        rec.states++;
        rec.paths[sc.path] = (rec.paths[sc.path] || 0) + 1;
        if (sc.why) rec.paths['why: ' + sc.why.replace(/[0-9.]+/g, '#')] = (rec.paths['why: ' + sc.why.replace(/[0-9.]+/g, '#')] || 0) + 1;
        rec.radii[sc.R] = (rec.radii[sc.R] || 0) + 1;
        if (cc.incomplete) rec.incomplete++;
        rec.need = Math.max(rec.need, cc.need);
        rec.libCalls += cc.libCalls;
        rec.tris += cc.tris;
        const types = new Set(sc.classes.filter((c) => c.type === 0 || c.type === 1 || c.type === 2).map((c) => c.type));
        const cols = new Set(sc.classes.map((c) => c.colourName));
        if (types.size === 3) { rec.three++; row.three++; }
        if (NAMES3.every((x) => cols.has(x))) rec.threeColours++;
        const ckey = [...cols].sort().join('+') || 'none';
        rec.colours[ckey] = (rec.colours[ckey] || 0) + 1;
        const old = oldMethod(sc);
        for (let w = 0; w < 2; w++) {
          const ex = cc.ex[w], fo = cc.fo[w], od = old.fo[w];
          if (ex < Infinity) rec.withTri.ex[w]++;
          if (od < Infinity) rec.withTri.old[w]++;
          if (ex <= 1) rec.over.ex[w]++;
          if (fo <= 1) rec.over.fo[w]++;
          if (od <= 1) rec.over.old[w]++;
          const D = rec.disagree, wn = w ? 'full' : 'page';
          if (ex <= 1 && !(fo <= 1)) { D.missedByFo[w]++; if (D.examples.fo.length < 4) D.examples.fo.push({ kind: 'missed by the first-order formula', w: wn, state: addr, ex: fix(ex, 6), fo: fix(fo, 6) }); }
          if (fo <= 1 && !(ex <= 1)) { D.falseByFo[w]++; if (D.examples.fo.length < 4) D.examples.fo.push({ kind: 'first-order formula only', w: wn, state: addr, ex: fix(ex, 6), fo: fix(fo, 6) }); }
          if (ex <= 1 && !(od <= 1)) { D.missedByOld[w]++; if (D.examples.old.length < 4) D.examples.old.push({ kind: 'missed by the old method', w: wn, state: addr, ex: fix(ex, 6), old: fix(od, 6) }); }
          if (od <= 1 && !(ex <= 1)) { D.falseByOld[w]++; if (D.examples.old.length < 4) D.examples.old.push({ kind: 'old method only', w: wn, state: addr, ex: fix(ex, 6), old: fix(od, 6) }); }
          if (ex < least.ex[w]) { least.ex[w] = ex; atLeast.ex[w] = { state: addr, len: lens[i], tw: tws[j], ...cc.at[w] }; }
          if (fo < least.fo[w]) least.fo[w] = fo;
          if (od < least.old[w]) { least.old[w] = od; least.oldEx[w] = old.ex[w]; }
        }
        row.exPage = Math.min(row.exPage, cc.ex[0]);
        row.exFull = Math.min(row.exFull, cc.ex[1]);
        if (cc.worstFo && (!rec.worstFo || cc.worstFo.rel > rec.worstFo.rel)) rec.worstFo = { ...cc.worstFo, state: addr };
      } catch (e) {
        rec.failed++;
        prev = null;
        if (!rec.err) rec.err = String(addr) + ': ' + String(e && e.message).slice(0, 200);
      }
    }
    rec.rows.push([row.len, fix(row.exPage, 4), fix(row.exFull, 4), row.three]);
  }
  // the least exact values again, by lib/geometry.mjs clearance itself (the reported numbers rest on the library's own)
  for (let w = 0; w < 2; w++) {
    const k = w ? 'full' : 'page', at = atLeast.ex[w];
    rec.ex[k] = fix(least.ex[w]);
    rec.fo[k] = fix(least.fo[w]);
    rec.old[k] = fix(least.old[w]);
    rec.oldEx[k] = fix(least.oldEx[w]);
    if (at) {
      const lib = clearance(at.ns, at.ws);
      rec.ex[k + 'At'] = { state: at.state, len: at.len, tw: at.tw, lens: at.lens.map((x) => fix(x, 4)), types: at.types, sides: at.sides.map((x) => fix(x, 4)), q: fix(at.q, 3), fo: fix(at.fo), lib: fix(lib.rho, 9), libKind: lib.kind, solver: fix(least.ex[w], 9) };
    }
  }
  rec.ms = Math.round(performance.now() - t0);
  return rec;
}

async function worker(nL, nT, sigs, opts) {
  for (const sig of sigs) {
    let rec;
    try { rec = censusOf(sig, nL, nT, opts); } catch (e) { rec = { sig, err: String(e && e.message).slice(0, 300) }; }
    process.stdout.write(JSON.stringify(rec) + '\n');
  }
}

async function all(args) {
  const workers = Number(args.workers || 8), [nL, nT] = String(args.grid || '61x51').split('x').map(Number);
  const out = args.out || path.join(RES, 'build/census/census.jsonl');
  // --resume: keep the surfaces the file already holds whole (a run stopped by its time limit), do the rest
  const kept = [];
  if (args.resume && fs.existsSync(out)) {
    for (const line of fs.readFileSync(out, 'utf8').split('\n')) {
      let r = null;
      try { r = line.trim() ? JSON.parse(line) : null; } catch { r = null; }
      if (r && r.sig && r.states > 0 && Array.isArray(r.grid) && r.grid[0] === nL && r.grid[1] === nT) kept.push(r);
    }
  }
  const have = new Set(kept.map((r) => r.sig));
  const sigs = (args.sigs ? args.sigs.split(',') : surfaces()).filter((s) => !have.has(s));
  // longest first (cusps and large orders cost more), dealt round the workers
  const cost = (s) => [...s].reduce((t, c) => t + (c === 'i' ? 12 : Number(c)), 0);
  const order = [...sigs].sort((a, b) => cost(b) - cost(a));
  const chunks = Array.from({ length: workers }, () => []);
  order.forEach((s, i) => chunks[i % workers].push(s));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, kept.map((r) => JSON.stringify(r) + '\n').join(''));
  if (kept.length) console.error(`resuming: ${kept.length} surfaces kept, ${sigs.length} to do`);
  const outS = fs.createWriteStream(out, { flags: 'a' }), t0 = Date.now();
  let done = 0;
  await Promise.all(chunks.map((ch) => new Promise((res) => {
    if (!ch.length) return res();
    const pr = spawn(process.execPath, [fileURLToPath(import.meta.url), 'worker', String(nL), String(nT), ...(args.lib ? ['--lib'] : []), ...ch], { stdio: ['ignore', 'pipe', 'inherit'] });
    let buf = '';
    pr.stdout.on('data', (d) => {
      buf += d;
      let k;
      while ((k = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, k + 1); buf = buf.slice(k + 1); outS.write(line); done++; if (done % 25 === 0) console.error(`${done} of ${sigs.length} surfaces, ${((Date.now() - t0) / 1000).toFixed(0)} s`); }
    });
    pr.on('close', () => { if (buf) outS.write(buf); res(); });
  })));
  outS.end();
  await new Promise((r) => outS.on('finish', r));
  console.log(`${done} surfaces, grid ${nL} x ${nT}, ${workers} workers, ${((Date.now() - t0) / 1000).toFixed(1)} s -> ${out}`);
}

// ---------------------------------------------------------------------------------------------------------------
// check: the lean scene against sceneOf, the carried weave against a new walk, the solver against lib clearance

function sameScene(a, b) {
  const why = [];
  if (a.classes.length !== b.classes.length) why.push(`classes ${a.classes.length} vs ${b.classes.length}`);
  else a.classes.forEach((c, i) => {
    const d = b.classes[i];
    if (Math.abs(c.len - d.len) > 1e-9 * (1 + c.len)) why.push(`length ${c.len} vs ${d.len}`);
    if (c.type !== d.type) why.push(`type ${c.type} vs ${d.type}`);
    if (c.colour.toUpperCase() !== d.colour.toUpperCase()) why.push(`colour ${c.colourName} vs ${d.colourName}`);
    if (Math.abs(c.pageHalf - d.pageHalf) > 1e-12) why.push(`half ${c.pageHalf} vs ${d.pageHalf}`);
  });
  // lines: the same count within the smaller radius, and each line of one found in the other (by its normal, either sign)
  const R = Math.min(a.R, b.R), sh = Math.sinh(R - 1e-9);
  const la = a.lines.filter((l) => Math.abs(l.n[2]) <= sh), lb = b.lines.filter((l) => Math.abs(l.n[2]) <= sh);
  if (la.length !== lb.length) why.push(`lines within ${R}: ${la.length} vs ${lb.length}`);
  else {
    const lenOfA = new Map(a.classes.map((c) => [c.k, c.len])), lenOfB = new Map(b.classes.map((c) => [c.k, c.len]));
    let miss = 0;
    for (const l of la) {
      const hit = lb.some((x) => Math.abs(lenOfA.get(l.k) - lenOfB.get(x.k)) < 1e-9 * (1 + lenOfA.get(l.k)) && [1, -1].some((s) => Math.abs(l.n[0] - s * x.n[0]) + Math.abs(l.n[1] - s * x.n[1]) + Math.abs(l.n[2] - s * x.n[2]) < 1e-7 * (1 + Math.abs(l.n[2]))));
      if (!hit) miss++;
    }
    if (miss) why.push(`${miss} lines not found`);
  }
  return why;
}

async function check(args) {
  const per = Number(args.per || 3), rowsOf = (args.rows || '3333,2345,2233,iiii').split(','), nL = 61, nT = 51;
  const { lens, tws } = gridOf(nL, nT);
  const res = { sceneStates: 0, sceneMismatch: 0, sceneExamples: [], fellOver: 0, carried: { states: 0, mismatch: 0, examples: [] }, solver: { triangles: 0, maxRel: 0, at: null, nulls: 0 }, firstOrderLib: { triangles: 0, maxRel: 0 }, census: { states: 0, mismatch: 0, lean: 0, examples: [] }, view: { states: 0, mismatch: 0 } };
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const compareSolver = (sc) => {
    // every triangle the census evaluates at this state (at most 80): the solver against lib clearance, both widths;
    // the first-order formula against lib clearanceFirstOrder
    const tris = [];
    cycleClearance(sc, RHO_MAX, tris);
    for (const t of tris.slice(0, 80)) for (const ws of t.ws) {
      const mine = clearanceOfTriangle(t.ns, ws, t.corners), lib = clearance(t.ns, ws);
      res.solver.triangles++;
      if (!mine) { res.solver.nulls++; continue; }
      const rel = Math.abs(mine.rho - lib.rho) / Math.max(1e-12, lib.rho);
      if (rel > res.solver.maxRel) { res.solver.maxRel = rel; res.solver.at = { solver: mine.rho, lib: lib.rho, kind: lib.kind, guarded: lib.guarded }; }
      res.solver.maxDq = Math.max(res.solver.maxDq || 0, lib.q ? Math.acosh(Math.max(1, -mdot(mine.q, lib.q))) : 0);
      const fl = clearanceFirstOrder(t.ns, ws), fm = firstOrder(ws, t.corners);
      res.firstOrderLib.triangles++;
      res.firstOrderLib.maxRel = Math.max(res.firstOrderLib.maxRel, Math.abs(fl.rho - fm.rho) / Math.max(1e-12, fl.rho));
      // (is the first-order value ever below the exact one? the census found no state where it reports an overlap
      // that is not there)
      const B = res.firstOrderBelow || (res.firstOrderBelow = { triangles: 0, below: 0, worst: 0 }), gap = (mine.rho - fm.rho) / Math.max(1e-12, mine.rho);
      B.triangles++;
      if (gap > 1e-9) { B.below++; B.worst = Math.max(B.worst, gap); }
    }
  };
  // (1) sampled states of every surface: lean (at every radius) against sceneOf
  for (const sig of surfaces()) {
    const { m, id } = cutSurface(sig);
    for (let s = 0; s < per; s++) {
      const len = lens[Math.floor(rnd() * nL)], tw = tws[Math.floor(rnd() * nT)], addr = stateTo(m, id, len, tw);
      const W = weave(m, null, PAGE.WEAVE);
      for (const R of [RADII[0], RADII[1]]) {
        const a = leanScene(m, W, R);
        res.sceneStates++;
        if (a.fail) { res.fellOver++; continue; }
        const b = libScene(addr, R), why = sameScene(a, b);
        if (why.length) { res.sceneMismatch++; if (res.sceneExamples.length < 12) res.sceneExamples.push({ state: addr, R, why: why.slice(0, 4) }); }
        if (R === RADII[0]) compareSolver(b);
      }
      // (the model as the census holds it, against the same state read back from its address)
      const A = leanScene(m, W, RADII[1]), md = decode(addr), B = leanScene(md, weave(md, null, PAGE.WEAVE), RADII[1]);
      if (!A.fail && !B.fail) { res.view.states++; if (sameScene(A, B).length) res.view.mismatch++; }
    }
  }
  // (2) whole Twist rows: the weave carried along the row against a new walk at every state, and the census's own
  //     numbers at the state against those from sceneOf
  for (const sig of rowsOf) {
    const { m, id } = cutSurface(sig);
    for (const i of [0, 15, 30, 45, 60]) {
      let prev = null;
      for (let j = 0; j < nT; j++) {
        const addr = stateTo(m, id, lens[i], tws[j]), pw = pageWeaveOn(m, prev);
        prev = pw.W;
        const fresh = weave(m, null, PAGE.WEAVE);
        const inSight = (W) => W.classes.map((c, k) => (bandOf(W, k).half > 0 ? c.len : null)).filter((x) => x !== null).sort((x, y) => x - y);
        const a = inSight(pw.W), b = inSight(fresh);
        res.carried.states++;
        if (a.length !== b.length || a.some((x, q) => Math.abs(x - b[q]) > 1e-9 * (1 + x))) { res.carried.mismatch++; if (res.carried.examples.length < 8) res.carried.examples.push({ state: addr, carried: a.map((x) => +x.toFixed(4)), fresh: b.map((x) => +x.toFixed(4)) }); }
        const S1 = stateOf(m, pw.W, addr), S2 = stateOf(m, pw.W, addr, { lean: false });
        res.census.states++;
        // (the same least clearance, exact, at both widths: to 1e-9, absolute below 1, relative above; Infinity: none)
        const off = (x, y) => (x === Infinity || y === Infinity ? x !== y : Math.abs(x - y) > 1e-9 * Math.max(1, y));
        if ([0, 1].some((w) => off(S1.cc.ex[w], S2.cc.ex[w]) || off(S1.cc.fo[w], S2.cc.fo[w]))) { res.census.mismatch++; if (res.census.examples.length < 8) res.census.examples.push({ state: addr, lean: S1.cc.ex, lib: S2.cc.ex, R: [S1.sc.R, S2.sc.R] }); }
        res.census.lean += S1.sc.path === 'lean' ? 1 : 0;
      }
    }
  }
  const out = args.out || path.join(RES, 'build/census/check.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(res, null, 1));
  console.log(JSON.stringify(res, null, 1).slice(0, 4000));
}

// ---------------------------------------------------------------------------------------------------------------
// oldcarry: where the old census's least values differ most, were its classes those the page shows?

/**
 * Along one Twist row (Length len, nT Twists from -0.5 to 0.5), the classes in sight as RES/scout/rps-census.mjs had
 * them (a new walk at Twist -0.5, then weave(m, prev) carried along the row and never walked again; the model moved
 * by setLen / setTw / refresh, the view left where it was) against a new walk at each state (what the page shows at
 * rest). -> { states, differ (states where the two lists of lengths in sight differ), at: both lists at Twist tw }.
 */
export function oldCarryRow(sig, len, nT, tw) {
  const { m, id } = cutSurface(sig), { tws } = gridOf(2, nT);
  const inSight = (W) => W.classes.map((c, k) => (bandOf(W, k).half > 0 ? c.len : null)).filter((x) => x !== null).sort((a, b) => a - b);
  let prev = null, differ = 0, at = null;
  for (const t of tws) {
    setLen(m, id, len, true);
    setTw(m, id, t, true);
    refresh(m);
    const Wold = weave(m, prev, { W0: W_FULL });
    prev = Wold;
    const a = inSight(Wold), b = inSight(weave(m, null, PAGE.WEAVE));
    if (!(a.length === b.length && a.every((v, q) => Math.abs(v - b[q]) < 1e-9 * (1 + v)))) differ++;
    if (Math.abs(t - tw) < 1e-9) at = { tw: t, old: a.map((x) => +x.toFixed(4)), now: b.map((x) => +x.toFixed(4)) };
  }
  return { sig, len, states: tws.length, differ, at };
}
/** The n surfaces whose least value at the page's widths fell most from the old file, each at the row of its least state. */
function oldcarry(args) {
  const recs = readLines(args._[0] || path.join(RES, 'build/census/census.jsonl')), old = new Map(readLines(args.old || path.join(RES, 'scout/rps-census.jsonl')).map((r) => [r.sig, r]));
  const n = Number(args.n || 5);
  const pick = recs.filter((r) => r.ex.pageAt && old.has(r.sig) && old.get(r.sig).minRho > 0)
    .map((r) => ({ r, ratio: r.ex.page / old.get(r.sig).minRho })).sort((a, b) => a.ratio - b.ratio).slice(0, n);
  const rows = pick.map(({ r, ratio }) => {
    const at = r.ex.pageAt, row = oldCarryRow(r.sig, at.len, r.grid[1], at.tw);
    const missing = at.lens.filter((x) => !row.at.old.some((y) => Math.abs(y - x) < 2e-4));
    return { ...row, state: at.state, least: { now: r.ex.page, old: old.get(r.sig).minRho, ratio: +ratio.toFixed(3) }, triangle: at.lens, missingFromOld: missing };
  });
  // the other way: where the old file has an overlap at full width and the census none, does the old least triangle
  // use a class the page does not show at that state (lib/engine.mjs sceneOf)? (the old file's lengths have 3 decimals)
  const wide = [];
  for (const r of recs) {
    const o = old.get(r.sig);
    if (!o || !(o.overWide > 0) || r.over.ex[1] > 0 || !o.atWide) continue;
    const S = sceneOf(o.atWide.state), shown = S.classes.map((c) => c.len);
    const notShown = o.atWide.lens.filter((x) => !shown.some((y) => Math.abs(y - x) < 2e-3));
    wide.push({ sig: r.sig, state: o.atWide.state, oldLeast: o.minWide, oldTriangle: o.atWide.lens, shown: shown.map((x) => +x.toFixed(4)), lmin: +S.W.lmin.toFixed(4), notShown });
  }
  const out = args.out || path.join(RES, 'build/census/oldcarry.json');
  fs.writeFileSync(out, JSON.stringify({ what: 'the classes in sight under the old census carrying against a new walk, on the Twist row of the least state of the surfaces whose least value fell most from RES/scout/rps-census.jsonl; and, where the old file has an overlap at full width that the census does not find, whether its least triangle uses a class the page does not show', rows, wide }, null, 1) + '\n');
  for (const x of rows) console.log(`${x.sig} Length ${x.len}: the old carrying differs from a new walk at ${x.differ} of ${x.states} Twists; at Twist ${x.at.tw} old ${x.at.old.join(' ')} | now ${x.at.now.join(' ')}; the least triangle's classes ${x.triangle.join(' ')}, missing from the old: ${x.missingFromOld.join(' ') || 'none'}`);
  console.log(`${wide.filter((x) => x.notShown.length).length} of ${wide.length} old overlaps at full width that the census does not find use a class the page does not show there`);
}

// ---------------------------------------------------------------------------------------------------------------
// summary: the run's lines -> data/facts/census.json, figures/census.svg, figures/census.json

/** The four-point spheres of the page's own list of 23 (SPEC section 3). */
export const PAGE_LIST = ['3333', '2233', '2223', '2345', 'iiii'];
/** A signature as the page shows it (a cusp is typed i and shown as ∞). */
const shownSig = (s) => s.replace(/i/g, '∞');
/** rho read as 0: three lines through one point (the solver's value there is 0 to its 9 decimals). */
const isZero = (x) => x !== null && x !== undefined && x < 5e-7;
/** rho for prose: 0, or three significant figures (four within 1% of 1, where the verdict turns). */
function rhoText(x) {
  if (x === null || x === undefined) return `above ${RHO_MAX}`;
  if (isZero(x)) return '0';
  return x.toPrecision(Math.abs(x - 1) < 0.01 ? 4 : 3);
}
const pctOf = (a, b) => (b > 0 ? (100 * a) / b : 0);
const pctText = (a, b) => { const v = pctOf(a, b); return (v > 0 && v < 0.05 ? 'under 0.1' : v.toFixed(1)) + '%'; };
const intText = (n) => n.toLocaleString('en-US');
const listText = (sigs) => (sigs.length ? sigs.map(shownSig).join(', ') : 'none');
const sumOf = (rs, f) => rs.reduce((t, r) => t + f(r), 0);
const bySig = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
function readLines(file) {
  return fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
}

/** The least of a column over surfaces: { lo: { sigs, rho }, hi: { sig, rho }, above (surfaces with none within RHO_MAX), ready }. */
function rangeOf(rs, get) {
  const vals = rs.map((r) => ({ sig: r.sig, rho: get(r) })).filter((x) => x.rho !== null).sort((a, b) => a.rho - b.rho || bySig(a.sig, b.sig));
  const above = rs.filter((r) => get(r) === null).map((r) => r.sig);
  if (!vals.length) return { lo: null, hi: null, above, ready: `above ${RHO_MAX} on every surface` };
  const lo = vals[0], hi = vals[vals.length - 1], loSigs = vals.filter((x) => (isZero(lo.rho) ? isZero(x.rho) : x.rho === lo.rho)).map((x) => x.sig);
  const loName = loSigs.length > 2 ? `${loSigs.length} surfaces: ${listText(loSigs)}` : listText(loSigs);
  const hiPart = above.length ? `above ${RHO_MAX} (${listText(above)})` : `${rhoText(hi.rho)} (${shownSig(hi.sig)})`;
  return { lo: { sigs: loSigs, rho: lo.rho, text: rhoText(lo.rho) }, hi: { sig: hi.sig, rho: hi.rho, text: rhoText(hi.rho) }, above, ready: `${rhoText(lo.rho)} (${loName}) to ${hiPart}` };
}

function summarize(recs, old, chk, run, carry = null) {
  const states = sumOf(recs, (r) => r.states), WN = ['page', 'full'];
  const radii = {}, why = {};
  for (const r of recs) {
    for (const [k, v] of Object.entries(r.radii)) radii[k] = (radii[k] || 0) + v;
    for (const [k, v] of Object.entries(r.paths)) if (k.startsWith('why: ')) why[k.slice(5)] = (why[k.slice(5)] || 0) + v;
  }
  const lean = sumOf(recs, (r) => r.paths.lean || 0), viaLib = sumOf(recs, (r) => r.paths.sceneOf || 0), incomplete = sumOf(recs, (r) => r.incomplete);
  const need = Math.max(...recs.map((r) => r.need));
  const [nL, nT] = recs[0].grid;
  const out = {
    about: 'The census of the cyclic rule cycle(+1) (blue PQ|RS over vermilion PR|QS, vermilion over purple PS|QR, purple over blue; one type fused) on every sphere with four point features of orders 2..9 and cusps, flat 2222 left out. A state has an overlap when three bands of the three types, pairwise crossing, share a point: exact clearance rho <= 1.',
    tool: 'tools/census.mjs (all, then summary)',
    run: run || null,
    rule: 'cycle(+1)',
    grid: {
      nL, nT, statesEach: nL * nT, lengths: [L0, L1], twists: [-0.5, 0.5],
      which: nL === 61 && nT === 51 ? '61 x 51: it fitted in 15 min on the mini' : `${nL} x ${nT}`,
      ready: `${nL} Lengths from ${L0} to ${L1}, evenly in log, by ${nT} Twists from −0.5 to 0.5`,
    },
    widths: {
      page: "the page's half-widths: 0.055, fading from 1.35 to 1.9 times the shortest class in sight, times min(1, 0.032 x shortest / 0.055)",
      full: 0.055,
      classes: "the classes the page's Weave shows at the state (up to 1.9 times the shortest; a class drawn narrower than 0.6 px everywhere in the 541 px pane is not shown), at both widths",
    },
    window: {
      searched: 'the whole orbifold',
      ready: `the whole orbifold, not a window of the picture: every triangle of three lines of the three types has a copy with a corner on the line of its shortest class nearest the middle, within half that class's length of the foot; lines were listed out to ${RADII[0]} from the middle (farther where a triangle could reach beyond: ${intText(states - (radii[RADII[0]] || 0))} states), and no state was left incomplete`,
      radii, incomplete, needMax: +need.toFixed(3), rhoMax: RHO_MAX,
      scene: { lean, sceneOf: viaLib, why },
      note: `triangles were sought up to rho ${RHO_MAX} at the full width (a superset of those up to ${RHO_MAX} at the page's widths); every least value reported here lies below that`,
    },
    all: null, byTwos: {}, methods: null, oldCensus: null, check: null, notable: null, surfaces: null,
  };
  const groupOf = (rs) => {
    const st = sumOf(rs, (r) => r.states), three = sumOf(rs, (r) => r.threeColours), types = sumOf(rs, (r) => r.three);
    const radiiG = {};
    for (const r of rs) for (const [k, v] of Object.entries(r.radii)) radiiG[k] = (radiiG[k] || 0) + v;
    const g = {
      surfaces: rs.length, states: st, statesReady: intText(st), failed: sumOf(rs, (r) => r.failed),
      threeColours: { states: three, share: +pctOf(three, st).toFixed(3), ready: pctText(three, st) },
      threeTypes: { states: types, share: +pctOf(types, st).toFixed(3), ready: pctText(types, st) },
      // the search (see window): the radius lines were listed to, states at each; states left incomplete
      window: { radii: radiiG, incomplete: sumOf(rs, (r) => r.incomplete), needMax: +Math.max(...rs.map((r) => r.need)).toFixed(3) },
      least: {}, overlap: {},
    };
    for (let w = 0; w < 2; w++) {
      g.least[WN[w]] = rangeOf(rs, (r) => r.ex[WN[w]]);
      const list = rs.filter((r) => r.over.ex[w] > 0).map((r) => r.sig).sort(bySig);
      const ov = sumOf(rs, (r) => r.over.ex[w]);
      // (statesShare in per cent, and as prose writes it: 1.1%, 30.2%, 0% where there is none)
      g.overlap[WN[w]] = { surfaces: list.length, list, listReady: listText(list), states: ov, statesShare: +pctOf(ov, st).toFixed(3), statesShareReady: ov ? pctText(ov, st) : '0%', ready: `${list.length} of ${rs.length}` };
    }
    return g;
  };
  out.all = groupOf(recs);
  for (let n = 0; n <= 3; n++) out.byTwos[n] = groupOf(recs.filter((r) => r.twos === n));
  // the first-order formula on the same triangles, and the old method's cuts with it, against the exact clearance
  const methodOf = (key, missed, falsely, least) => {
    const m = { statesMissed: {}, statesFalse: {}, surfacesMissed: {}, surfacesFalse: {}, statesMissedOn: {}, examples: [] };
    for (let w = 0; w < 2; w++) {
      m.statesMissed[WN[w]] = sumOf(recs, (r) => r.disagree[missed][w]);
      m.statesFalse[WN[w]] = sumOf(recs, (r) => r.disagree[falsely][w]);
      // surfaces with an overlap that this method would not have seen at any state, and the reverse
      m.surfacesMissed[WN[w]] = recs.filter((r) => r.over.ex[w] > 0 && !(r.over[key][w] > 0)).map((r) => r.sig).sort(bySig);
      m.surfacesFalse[WN[w]] = recs.filter((r) => r.over[key][w] > 0 && !(r.over.ex[w] > 0)).map((r) => r.sig).sort(bySig);
      // [surface, states where this method missed an overlap], most first
      m.statesMissedOn[WN[w]] = recs.filter((r) => r.disagree[missed][w] > 0).map((r) => [r.sig, r.disagree[missed][w]]).sort((a, b) => b[1] - a[1] || bySig(a[0], b[0]));
    }
    m.statesMissedOnReady = { page: `${m.statesMissedOn.page.length} surfaces`, full: `${m.statesMissedOn.full.length} surfaces` };
    const ratio = recs.filter((r) => r.ex.page > 0.01 && r[least].page !== null).map((r) => ({ sig: r.sig, q: r[least].page / r.ex.page })).sort((a, b) => a.q - b.q);
    m.leastRatioPage = { lo: { sig: ratio[0].sig, ratio: +ratio[0].q.toFixed(5) }, hi: { sig: ratio[ratio.length - 1].sig, ratio: +ratio[ratio.length - 1].q.toFixed(5) } };
    return m;
  };
  const fo = methodOf('fo', 'missedByFo', 'falseByFo', 'fo');
  fo.what = '2A / (w_a s_a + w_b s_b + w_c s_c), Heron on the hyperbolic sides (RES/scout/rps-census.mjs; lib/geometry.mjs clearanceFirstOrder), on the same triangles as the exact clearance';
  fo.examples = recs.flatMap((r) => r.disagree.examples.fo.map((e) => ({ sig: r.sig, ...e }))).sort((a, b) => b.fo - b.ex - (a.fo - a.ex)).slice(0, 6);
  const worst = recs.filter((r) => r.worstFo).sort((a, b) => b.worstFo.rel - a.worstFo.rel)[0];
  fo.worstTriangle = worst ? { sig: worst.sig, state: worst.worstFo.state, ex: +worst.worstFo.ex.toFixed(5), fo: +worst.worstFo.fo.toFixed(5), rel: +worst.worstFo.rel.toFixed(5), sides: worst.worstFo.sides.map((x) => +x.toFixed(4)), among: 'triangles with exact rho from 0.01 to 3 at the page widths' } : null;
  fo.ready = `the first-order formula missed an overlap at ${intText(fo.statesMissed.page)} states at the page's widths and ${intText(fo.statesMissed.full)} at full width (it never reported one that is not there); a whole surface's overlap was missed on ${fo.surfacesMissed.page.length} surfaces at the page's widths (${listText(fo.surfacesMissed.page)}) and ${fo.surfacesMissed.full.length} at full width (${listText(fo.surfacesMissed.full)}); its least values are ${((fo.leastRatioPage.lo.ratio - 1) * 100).toFixed(1)}% to ${((fo.leastRatioPage.hi.ratio - 1) * 100).toFixed(1)}% above the exact ones`;
  const oldM = methodOf('old', 'missedByOld', 'falseByOld', 'old');
  oldM.what = `the whole method of RES/scout/rps-census.mjs on today's classes and widths: lines within ${OLD.R} of the middle, the blue-vermilion corner within ${OLD.Rx}, the purple line within sinh ${OLD.near} of it, every side at most ${OLD.near}, the first-order formula (with sides by the library's dist; the old script's acosh(-<u, v>) resolves a side only to about 1e-8)`;
  oldM.examples = recs.flatMap((r) => r.disagree.examples.old.map((e) => ({ sig: r.sig, ...e }))).slice(0, 6);
  oldM.ready = `its cuts and formula on today's classes missed an overlap at ${intText(oldM.statesMissed.page)} states at the page's widths and ${intText(oldM.statesMissed.full)} at full width, and a whole surface's on ${oldM.surfacesMissed.page.length} and ${oldM.surfacesMissed.full.length} surfaces`;
  out.methods = { firstOrder: fo, oldMethod: oldM };
  // the old census's file
  if (old) {
    const byOld = new Map(old.map((r) => [r.sig, r]));
    const oc = { file: 'RES/scout/rps-census.jsonl', grid: old[0].grid, states: sumOf(old, (r) => r.states), byTwos: {}, verdictChanged: {}, largestChanges: [] };
    oc.threeShare = +pctOf(sumOf(old, (r) => r.three), oc.states).toFixed(3);
    oc.threeReady = pctText(sumOf(old, (r) => r.three), oc.states);
    for (let n = 0; n <= 3; n++) {
      const rs = old.filter((r) => twosOf(r.sig) === n);
      oc.byTwos[n] = {
        surfaces: rs.length,
        least: { page: rangeOf(rs, (r) => r.minRho).ready, full: rangeOf(rs, (r) => r.minWide).ready },
        overlap: { page: rs.filter((r) => r.over > 0).length, full: rs.filter((r) => r.overWide > 0).length },
        threeReady: pctText(sumOf(rs, (r) => r.three), sumOf(rs, (r) => r.states)),
      };
    }
    for (let w = 0; w < 2; w++) {
      const was = (s) => { const o = byOld.get(s); return !!o && (w ? o.overWide : o.over) > 0; };
      oc.verdictChanged[WN[w]] = {
        nowOverlap: recs.filter((r) => r.over.ex[w] > 0 && !was(r.sig)).map((r) => r.sig).sort(bySig),
        noLongerOverlap: recs.filter((r) => !(r.over.ex[w] > 0) && was(r.sig)).map((r) => r.sig).sort(bySig),
      };
    }
    oc.largestChanges = recs.filter((r) => byOld.has(r.sig) && byOld.get(r.sig).minRho !== null && r.ex.page !== null)
      .map((r) => ({ sig: r.sig, now: r.ex.page, was: byOld.get(r.sig).minRho, ratio: r.ex.page / Math.max(1e-9, byOld.get(r.sig).minRho) }))
      .filter((x) => x.was > 0).sort((a, b) => a.ratio - b.ratio).slice(0, 5).map((x) => ({ ...x, ratio: +x.ratio.toFixed(3) }));
    oc.why = "the old census carried one walk of the weave along each Twist row from Twist -0.5 and never walked again (classes that come into sight were missed, and lmin read from the carried classes), stood the view where the first state left it, read the page's widths without the narrowing min(1, 0.032 lmin / 0.055), looked only at triangles near the middle with sides at most 1.2, and used the first-order formula; the old method applied to today's classes (methods.oldMethod) gives the same verdicts as the first-order formula on every triangle at every state, so its cuts lose nothing and the rest of the difference is its classes";
    if (carry) {
      oc.evidence = carry.rows.map((x) => ({ sig: x.sig, state: x.state, leastNow: x.least.now, leastOld: x.least.old, rowDiffers: `${x.differ} of ${x.states}`, oldInSight: x.at.old, nowInSight: x.at.now, triangle: x.triangle, missingFromOld: x.missingFromOld }));
      oc.evidenceReady = `on the Twist rows of the ${carry.rows.length} least states that moved most, the old carrying's classes in sight differ from a new walk at ${carry.rows.map((x) => x.differ).join(', ')} of ${carry.rows[0].states} Twists, and at the least state itself ${carry.rows.filter((x) => x.missingFromOld.length).length} of the ${carry.rows.length} least triangles use a class the old carrying did not have`;
      if (carry.wide) {
        oc.evidenceWide = carry.wide;
        oc.evidenceWideReady = `${carry.wide.filter((x) => x.notShown.length).length} of the ${carry.wide.length} surfaces where the old file has an overlap at full width and the census none: the old least triangle uses a class the page does not show at that state (its carried weave had lost the shortest class, so its window reached longer ones)`;
      }
    }
    out.oldCensus = oc;
  }
  if (chk) {
    out.check = {
      scene: { states: chk.sceneStates, mismatch: chk.sceneMismatch, fellOverToSceneOf: chk.fellOver, what: 'the lean scene against lib/engine.mjs sceneOf at 3 random grid states of every surface, radii 3.4 and 4.3: classes, lengths, types, colours, half-widths and lines' },
      view: { states: chk.view.states, mismatch: chk.view.mismatch, what: "the model as the census holds it against the same state read back from its address (model.js decode)" },
      carried: { states: chk.carried.states, mismatch: chk.carried.mismatch, what: 'the weave carried along whole Twist rows (3333, 2345, 2233, iiii at five Lengths) against a new walk at every state: the classes in sight' },
      census: { states: chk.census.states, mismatch: chk.census.mismatch, what: 'the least exact and first-order values at both widths, by the lean scene and by sceneOf, on the same rows' },
      solver: { triangles: chk.solver.triangles, maxRel: chk.solver.maxRel, toLib: chk.solver.nulls, what: 'the triangle solver against lib/geometry.mjs clearance (nearly concurrent lines go to the library itself)' },
      firstOrder: { triangles: chk.firstOrderLib.triangles, maxRel: chk.firstOrderLib.maxRel, below: chk.firstOrderBelow || null, what: 'the first-order column against lib/geometry.mjs clearanceFirstOrder' },
    };
  }
  // the least values once more by lib/geometry.mjs clearance at each surface's least triangle
  const libRel = recs.flatMap((r) => WN.map((k) => r.ex[k + 'At']).filter(Boolean).map((a) => Math.abs(a.lib - a.solver) / Math.max(1e-9, Math.abs(a.lib))));
  out.leastByLib = { triangles: libRel.length, maxRel: Math.max(...libRel), what: "every surface's least value at both widths recomputed by lib/geometry.mjs clearance at its triangle" };
  // per surface: [order-2 points, least exact page, least exact full, least first-order page, least first-order full, % states with three colours, states with an overlap page, full]
  out.surfaces = { columns: ['twos', 'exPage', 'exFull', 'foPage', 'foFull', 'threeColoursPct', 'overPageStates', 'overFullStates'], rows: {} };
  for (const r of [...recs].sort((a, b) => bySig(a.sig, b.sig))) out.surfaces.rows[r.sig] = [r.twos, r.ex.page, r.ex.full, r.fo.page, r.fo.full, +pctOf(r.threeColours, r.states).toFixed(2), r.over.ex[0], r.over.ex[1]];
  out.pageList = Object.fromEntries(PAGE_LIST.map((s) => { const r = recs.find((x) => x.sig === s); return [s, r ? { twos: r.twos, least: { page: r.ex.page, full: r.ex.full, pageReady: rhoText(r.ex.page), fullReady: rhoText(r.ex.full) }, at: { page: r.ex.pageAt && r.ex.pageAt.state, full: r.ex.fullAt && r.ex.fullAt.state }, overlapStates: { page: r.over.ex[0], full: r.over.ex[1] }, threeColours: pctText(r.threeColours, r.states) } : null]; }));
  // from the per-surface rows (column exPage): the least at the page's widths over the spheres with two points of order
  // 2 other than the eight 22uu, where it is 0 (three colours meet at a seal's middle), with its surface; and each
  // sphere's least at the page's widths as prose writes it ({{census.leastPageReady.2237}})
  {
    const rows = Object.entries(out.surfaces.rows), is22uu = (s) => { const u = [...s].filter((c) => c !== '2'); return u.length === 2 && u[0] === u[1]; };
    const beyond = rows.filter(([s, r]) => r[0] === 2 && !is22uu(s) && r[1] !== null).sort((x, y) => x[1][1] - y[1][1] || bySig(x[0], y[0]));
    if (beyond.length) {
      const [sig, r] = beyond[0];
      out.byTwos[2].leastBeyond22uu = { surfaces: beyond.length, of22uu: rows.filter(([s, x]) => x[0] === 2 && is22uu(s)).length, sig, shown: shownSig(sig), rho: r[1], text: rhoText(r[1]), ready: `${rhoText(r[1])} (${shownSig(sig)})` };
    }
    out.leastPageReady = Object.fromEntries(rows.map(([s, r]) => [s, rhoText(r[1])]));
  }
  return out;
}

// the chart: least rho of each surface at the page's widths, by number of order-2 points (log scale, rho = 1 marked)
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const CH = { INK: '#22222a', INK2: '#5b626b', GRID: '#e3e6e9', GREY: '#a3aab2', ACCENT: '#c2362b', GROUND: '#ffffff' };
const f2 = (x) => x.toFixed(2);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Rough width of a label at size px (as the system sans draws it: digits about 0.56 em, ∞ 0.9 em, … 1 em, a thin space 0.2 em). */
const textWidth = (s, px) => [...s].reduce((t, c) => t + (c === '∞' ? 0.9 : c === '…' ? 1 : c === ' ' ? 0.28 : c === ' ' ? 0.2 : /[0-9]/.test(c) ? 0.56 : 0.6), 0) * px;
/** A signature for a label: ∞ for a cusp, and a thin space between two ∞ (drawn touching they read as a longer chain). */
const labelSig = (s) => shownSig(s).replace(/∞(?=∞)/g, '∞ ');

export function chartOf(recs) {
  const W = 360, L = 48, R = 352, T = 24, B = 268, Z = 290, colW = (R - L) / 4, pad = 9, rDot = 3.2, FS = 13;
  const pos = recs.map((r) => r.ex.page).filter((x) => x !== null && !isZero(x));
  const zeros = recs.filter((r) => isZero(r.ex.page));
  const lo = Math.min(...pos), hi = Math.max(...pos);
  const yMin = lo / 1.25, yMax = hi * 1.1;
  const y = (v) => B - ((Math.log(v) - Math.log(yMin)) / (Math.log(yMax) - Math.log(yMin))) * (B - T);
  const ticks = [];
  for (let e = Math.floor(Math.log10(yMin)); e <= Math.ceil(Math.log10(yMax)); e++) for (const m of [1, 3]) { const v = m * Math.pow(10, e); if (v >= yMin && v <= yMax) ticks.push(v); }
  // dots: in each column sorted by rho (the zeros on their own row, spread over the column)
  const dots = [];
  for (let g = 0; g < 4; g++) {
    const cl = L + g * colW, rs = recs.filter((r) => r.twos === g).sort((a, b) => (a.ex.page ?? Infinity) - (b.ex.page ?? Infinity) || bySig(a.sig, b.sig));
    const zs = rs.filter((r) => isZero(r.ex.page)), nz = rs.filter((r) => !isZero(r.ex.page));
    const spread = (list, at) => list.forEach((r, i) => {
      const x = cl + pad + (list.length === 1 ? 0.5 : i / (list.length - 1)) * (colW - 2 * pad);
      dots.push({ sig: r.sig, g, x, y: at(r), rho: r.ex.page, full: r.ex.full, over: r.ex.page !== null && r.ex.page <= 1 });
    });
    spread(zs, () => Z);
    spread(nz, (r) => (r.ex.page === null ? T : y(r.ex.page)));
  }
  // labels: the least and the greatest of each column (the zeros as one label), and the page's own surfaces
  const want = [];
  for (let g = 0; g < 4; g++) {
    const ds = dots.filter((d) => d.g === g), nz = ds.filter((d) => !isZero(d.rho)), zs = ds.filter((d) => isZero(d.rho));
    if (zs.length) want.push({ text: zs.length > 1 ? `${labelSig(zs[0].sig)} … ${labelSig(zs[zs.length - 1].sig)}` : labelSig(zs[0].sig), at: zs, zeroRow: true });
    if (nz.length) {
      if (!zs.length) want.push({ text: labelSig(nz[0].sig), at: [nz[0]], end: 'low' });
      want.push({ text: labelSig(nz[nz.length - 1].sig), at: [nz[nz.length - 1]], end: 'high' });
    }
  }
  for (const s of PAGE_LIST) { const d = dots.find((x) => x.sig === s); if (d && !want.some((w) => w.at.includes(d))) want.push({ text: labelSig(s), at: [d], end: 'mid' }); }
  // place each label where it covers no dot, no other text and nothing outside the plot: the first free candidate.
  // (In a column the dots rise to the right, so below-right and above-left of a dot are free of its own column.)
  const boxes = dots.map((d) => [d.x - rDot - 1, d.y - rDot - 1, d.x + rDot + 1, d.y + rDot + 1]);
  const fixed = [[2, 2, 4 + textWidth('least ρ', FS) + 2, T - 6], [R - textWidth('ρ = 1', FS) - 2, y(1) - 17, R + 2, y(1) - 2]];
  const placed = [], hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  for (const wl of want) {
    const w = textWidth(wl.text, FS), xs = wl.at.map((d) => d.x), ys = wl.at.map((d) => d.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), yc = ys[0], cx = (x0 + x1) / 2;
    const rb = [x0 + 6, yc + 16], la = [x0 - 6 - w, yc - 8], r = [x0 + 8, yc + 4.5], l = [x0 - 8 - w, yc + 4.5], ab = [cx - w / 2, yc - 9], be = [cx - w / 2, yc + 19];
    const cands = wl.zeroRow ? [[cx - w / 2, yc + 20], [x1 + 8, yc + 4.5]]
      : wl.end === 'high' ? [la, ab, l, r, rb, [x0 - 6 - w, yc - 20]]
      : wl.end === 'low' ? [rb, l, be, r, la]
      : [rb, la, r, l, be, ab, [x0 + 6, yc + 28], [x0 - 6 - w, yc - 20]];
    let best = null;
    for (const [tx, ty] of cands) {
      const box = [tx - 2, ty - 11, tx + w + 2, ty + 3.5];
      const inside = box[0] >= L + 1 && box[2] <= W - 2 && box[1] >= 2 && box[3] <= 318;
      const bad = (inside ? 0 : 100) + boxes.filter((b) => hit(b, box)).length + 50 * (placed.filter((p) => hit(p.box, box)).length + fixed.filter((f) => hit(f, box)).length);
      if (!best || bad < best.bad) best = { tx, ty, box, bad };
      if (bad === 0) break;
    }
    placed.push({ ...wl, ...best });
  }
  // the picture
  const out = [];
  const overN = (g) => dots.filter((d) => d.g === g && d.over).length, nOf = (g) => dots.filter((d) => d.g === g).length;
  // (one sentence under 300 characters: the counts of the columns that cross the line rho = 1 and the row of zeros)
  const aria = `Log-scale dot chart of the least clearance ρ of the cyclic rule at the page's widths for ${recs.length} spheres with four point features, grouped by their number of cone points of order 2: ${overN(1)} of the ${nOf(1)} with one and ${overN(2)} of the ${nOf(2)} with two reach ρ ≤ 1, ${overN(0) + overN(3) === 0 ? 'none' : overN(0) + overN(3)} of the other ${nOf(0) + nOf(3)}${zeros.length ? `; ${zeros.length} sit at 0 on their own row` : ''}.`;
  if ([...aria].length >= 300) process.stderr.write(`census: the chart's aria-label is ${[...aria].length} characters (keep it under 300)\n`);
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360" role="img" aria-label="${esc(aria)}" font-family="${esc(FONT)}">`);
  out.push(`<rect x="0.00" y="0.00" width="360.00" height="360.00" fill="${CH.GROUND}"/>`);
  // grid and ticks
  out.push(`<g stroke="${CH.GRID}" stroke-width="1">`);
  for (const t of ticks) if (t !== 1) out.push(`<line x1="${f2(L)}" y1="${f2(y(t))}" x2="${f2(R)}" y2="${f2(y(t))}"/>`);
  if (zeros.length) out.push(`<line x1="${f2(L)}" y1="${f2(Z)}" x2="${f2(R)}" y2="${f2(Z)}"/>`);
  out.push('</g>');
  out.push(`<g font-size="${FS}" fill="${CH.INK2}" text-anchor="end">`);
  for (const t of ticks) out.push(`<text x="${f2(L - 6)}" y="${f2(y(t) + 4.5)}">${String(Number(t.toPrecision(2)))}</text>`);
  if (zeros.length) out.push(`<text x="${f2(L - 6)}" y="${f2(Z + 4.5)}">0</text>`);
  out.push('</g>');
  // the break between the log scale and the row of zeros
  if (zeros.length) { const yb = (B + Z) / 2 + 1; out.push(`<path d="M${f2(L - 4)} ${f2(yb + 2)}L${f2(L + 4)} ${f2(yb - 2)}M${f2(L - 4)} ${f2(yb + 6)}L${f2(L + 4)} ${f2(yb + 2)}" stroke="${CH.INK2}" stroke-width="1.2" fill="none"/>`); }
  // rho = 1
  out.push(`<line x1="${f2(L)}" y1="${f2(y(1))}" x2="${f2(R)}" y2="${f2(y(1))}" stroke="${CH.INK}" stroke-width="1.3"/>`);
  out.push(`<text x="${f2(R)}" y="${f2(y(1) - 6)}" font-size="${FS}" fill="${CH.INK}" text-anchor="end">ρ = 1</text>`);
  // dots: grey, then the accent (an overlap at the page's widths) on top; each with its numbers on hover
  const dotEl = (d) => `<circle cx="${f2(d.x)}" cy="${f2(d.y)}" r="${f2(rDot)}"><title>${esc(shownSig(d.sig))}: least ρ ${rhoText(d.rho)} at the page's widths, ${rhoText(d.full)} at full width</title></circle>`;
  out.push(`<g fill="${CH.GREY}">`); for (const d of dots) if (!d.over) out.push(dotEl(d)); out.push('</g>');
  out.push(`<g fill="${CH.ACCENT}">`); for (const d of dots) if (d.over) out.push(dotEl(d)); out.push('</g>');
  // labelled dots get a ring; labels in ink
  out.push(`<g fill="none" stroke="${CH.INK}" stroke-width="1.2">`);
  for (const p of placed) for (const d of p.at) out.push(`<circle cx="${f2(d.x)}" cy="${f2(d.y)}" r="${f2(rDot + 1.6)}"/>`);
  out.push('</g>');
  out.push(`<g font-size="${FS}" fill="${CH.INK}">`);
  for (const p of placed) out.push(`<text x="${f2(p.tx)}" y="${f2(p.ty)}">${esc(p.text)}</text>`);
  out.push('</g>');
  // columns: the number of order-2 points
  out.push(`<g font-size="15" fill="${CH.INK}" text-anchor="middle">`);
  for (let g = 0; g < 4; g++) out.push(`<text x="${f2(L + (g + 0.5) * colW)}" y="${f2(332)}">${g}</text>`);
  out.push('</g>');
  out.push(`<text x="${f2((L + R) / 2)}" y="${f2(352)}" font-size="${FS}" fill="${CH.INK2}" text-anchor="middle">cone points of order 2</text>`);
  out.push(`<text x="${f2(4)}" y="${f2(T - 3)}" font-size="${FS}" fill="${CH.INK2}">least ρ</text>`);
  out.push('</svg>');
  const svg = out.join('\n') + '\n';
  const facts = {
    file: 'census.svg', rule: 'cycle(+1)', what: "each dot a surface: its least exact clearance rho over the census's grid at the page's widths; columns by the number of cone points of order 2, dots in each column sorted by rho; log scale; rho = 0 (three lines through one point) on its own row below a break",
    widths: 'page', scale: { min: +yMin.toPrecision(3), max: +yMax.toPrecision(3), ticks: ticks.map((t) => +t.toPrecision(2)), zeroRow: zeros.length > 0 },
    labels: 'signatures as the page shows them (a cusp as ∞), with a thin space between two ∞ (at 13 px the glyphs touch and read as a longer chain)',
    groups: [0, 1, 2, 3].map((g) => ({ twos: g, surfaces: nOf(g), overlapPage: overN(g) })),
    zeros: zeros.map((r) => r.sig).sort(bySig),
    labelled: placed.map((p) => ({ text: p.text, sigs: p.at.map((d) => d.sig), rho: p.at.map((d) => d.rho), clashes: p.bad })),
    colours: { accent: CH.ACCENT, grey: CH.GREY, ink: CH.INK, accentMeans: "least rho 1 or below at the page's widths (an overlap at some state)" },
    hover: 'every dot carries a title with its signature and its least rho at both widths',
    aria,
  };
  return { svg, facts };
}

async function summary(args) {
  const file = args._[0] || path.join(RES, 'build/census/census.jsonl');
  const recs = readLines(file).filter((r) => r.sig && r.states > 0);
  const bad = readLines(file).filter((r) => !(r.sig && r.states > 0));
  if (bad.length) console.error(`${bad.length} lines without a census: ${bad.map((r) => r.sig + ' ' + r.err).join('; ')}`);
  const oldFile = args.old || path.join(RES, 'scout/rps-census.jsonl'), chkFile = args.check || path.join(RES, 'build/census/check.json');
  const old = fs.existsSync(oldFile) ? readLines(oldFile) : null, chk = fs.existsSync(chkFile) ? JSON.parse(fs.readFileSync(chkFile, 'utf8')) : null;
  let run = null;
  if (args.log && fs.existsSync(args.log)) {
    const t = fs.readFileSync(args.log, 'utf8'), m = t.match(/(\d+) surfaces, grid (\d+) x (\d+), (\d+) workers, ([\d.]+) s/), cpu = t.match(/^Apple .*$/m);
    if (m) run = { host: 'the mini' + (cpu ? ` (${cpu[0].trim()})` : ''), workers: +m[4], wallSeconds: +m[5], cpuSeconds: Math.round(sumOf(recs, (r) => r.ms) / 1000), ready: `${(+m[5] / 60).toFixed(1)} min on the mini with ${m[4]} workers` };
  }
  const carryFile = args.oldcarry || path.join(RES, 'build/census/oldcarry.json');
  const carry = fs.existsSync(carryFile) ? JSON.parse(fs.readFileSync(carryFile, 'utf8')) : null;
  const facts = summarize(recs, old, chk, run, carry);
  const { svg, facts: figFacts } = chartOf(recs);
  figFacts.bytes = Buffer.byteLength(svg);
  figFacts.weight = `${(figFacts.bytes / 1024).toFixed(1)} KB`;
  facts.figure = { file: 'figures/census.svg', bytes: figFacts.bytes };
  const outFacts = args.out || path.join(STUDY, 'data/facts/census.json'), outSvg = args.svg || path.join(STUDY, 'figures/census.svg');
  fs.mkdirSync(path.dirname(outFacts), { recursive: true });
  fs.mkdirSync(path.dirname(outSvg), { recursive: true });
  fs.writeFileSync(outFacts, JSON.stringify(facts, null, 1) + '\n');
  fs.writeFileSync(outSvg, svg);
  fs.writeFileSync(outSvg.replace(/\.svg$/, '.json'), JSON.stringify(figFacts, null, 1) + '\n');
  console.log(`${recs.length} surfaces, ${facts.all.states} states -> ${outFacts}, ${outSvg} (${figFacts.weight})`);
  for (let n = 0; n <= 3; n++) { const g = facts.byTwos[n]; console.log(`${n}: ${g.surfaces} surfaces; least page ${g.least.page.ready}; full ${g.least.full.ready}; overlap page ${g.overlap.page.ready}, full ${g.overlap.full.ready}; three colours ${g.threeColours.ready}`); }
  console.log('labels:', figFacts.labelled.map((l) => `${l.text}${l.clashes ? ' (clashes ' + l.clashes + ')' : ''}`).join(', '));
}

// ---------------------------------------------------------------------------------------------------------------

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const k = a.slice(2); if (i + 1 < argv.length && !argv[i + 1].startsWith('--') && k !== 'lib') out[k] = argv[++i]; else out[k] = true; } else out._.push(a);
  }
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const mode = process.argv[2], args = parseArgs(process.argv.slice(3));
  if (mode === 'worker') await worker(Number(args._[0]), Number(args._[1]), args._.slice(2), { lean: !args.lib });
  else if (mode === 'all') await all(args);
  else if (mode === 'check') await check(args);
  else if (mode === 'summary') await summary(args);
  else if (mode === 'oldcarry') oldcarry(args);
  else console.log('usage: node tools/census.mjs worker <nL> <nT> <sig> ... | all [--workers 8] [--grid 61x51] [--out F] [--resume] | check [--out F] | summary F.jsonl [--check F] [--old F] [--log F]');
}
