#!/usr/bin/env node
// tools/availability.mjs — what is available for which group (SPEC section 8, availability): one row for each of the
// 23 surfaces of the audit and for the four chips of the page that are not among them (33333, 222222, 22∗∞, 222f),
// in two tables, placement and interlacing, with a legend, and every value with its source in data/facts/avail.json.
//
//   node tools/availability.mjs          (from the study's folder; about 15 seconds on one core)
//
// Writes data/facts/avail.json, data/tables/avail-placement.html, data/tables/avail-interlacing.html and
// data/tables/avail-legend.html. Then run tools/avail-overview.mjs, which reads avail.json.
//
// The dots. A cell that a column of the overview summarises (general position, and every column of the interlacing
// table) takes that column's mark as its dot, from the overview's own rules (tools/avail-marks.mjs marksOf, read on
// the row as avail.json holds it): ● class "yes", ◐ "part", ○ "no", – and nc "todo" (grey italic). The other cells
// (counts, places, the hidden symmetry) have no dot; "todo" there means not computed or nothing in sight. A row whose
// words fit no rule of the overview stops this tool before it writes anything.
//
// Computed here, through lib/ (the page's own modules at 80d2ecee), at the default state (d: generic(sig, 0), the
// opening state cut into pants) and at the generic states 1 and 2 (s1, s2): the classes the page's Weave shows
// (sceneOf 'window', the page's widths, a 541 px pane), how many lines pass through one point (verticesOf, within
// R = 4.3) and where such points lie (at a cone point; at the centre of a half turn that keeps the lines near it,
// hidden or the group's own; elsewhere), seals and mirror classes, how many times two classes cross on the orbifold
// (orbits of their crossing points under the group, lib/geometry.mjs orbitsOf, checked by a count along one line
// over one period), whether the alternating interlacing of two classes, of each tier and of everything in sight
// descends (det kappa on the group's generators, actionOf), and every rule's answers with the clearance of its
// inconsistent triples (answersOf, contradictionsOf). The characters of the four other chips are computed with
// research/characters (make_tables.surface, orbichar.py). The rest is read from the other agents' facts files and the
// research digests, named in avail.json `sources`; where two sources say different things, avail.json
// `disagreements` lists both.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { sceneOf, hiddenCentres, isMotion } from '../lib/engine.mjs';
import { crossingsOf, verticesOf, orbitsOf, motionsOf, actionOf, halfTurnKeeps, classify, tangentAt, footOf, mdot, meet, halfTurn, apply, PointIndex, LineIndex } from '../lib/geometry.mjs';
import { pile, tiers, direction, cycle, alternating, wovenPair, answersOf, contradictionsOf, pairOf } from '../lib/rules.mjs';
import { marksOf, COLUMNS as OVERVIEW, DOT, Stop } from './avail-marks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)} s]`, ...a);
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const r4 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? x : Math.round(x * 1e4) / 1e4);
const tally = (xs) => xs.reduce((o, x) => ((o[x] = (o[x] || 0) + 1), o), {});
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------------------------------------------------------
// the rows

/** The 23 surfaces of the audit (SPEC section 3), in its order. */
const LIST23 = ['3333', '2233', '2223', '2345', '22222', '234567', '237', 'o33', 'o3', 'oo', 'o2222', '333*', '33*', '23**', 'o*', '33*23', '22*22', '23i', 'iiii', '22f', 'of', 'fff', '2222'];
/** The page's 20 chips at 80d2ecee (standalone/fenchel-nielsen/src/page.template.html), typed as the page reads them. */
const CHIPS = ['3333', '2222', '2223', '2345', '22222', '33333', '222222', '234567', '23i', 'iiii', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*i', '22f', 'of', '222f'];
const EXTRA = CHIPS.filter((s) => !LIST23.includes(s));
const ROWS = [...LIST23, ...EXTRA];
const SEEDS = [0, 1, 2];
const SEED_NAME = ['d', 's1', 's2'];
/** A signature as the page shows it: ∗ for *, ∞ for i; in a text, only the words that are signatures. */
const SIG_WORD = /^[0-9oif*∗∞]+$/;
const show = (s) => String(s).split(/(\s+|[(),;:])/).map((w) => (SIG_WORD.test(w) ? w.replace(/\*/g, '∗').replace(/i/g, '∞') : w)).join('');
const isChip = (sig) => CHIPS.includes(sig);
const todayKey = (sig) => sig.replace(/\*/g, 's');

/** Points, handles, mirrors (with corners) and funnels, from the signature. */
function featuresOf(sig) {
  const [head, ...tails] = sig.split('*');
  const pts = [...head.replace(/[of]/g, '')];
  const cusps = pts.filter((c) => c === 'i').length;
  return {
    points: pts.length, cones: pts.length - cusps, cusps, orders: pts.map((c) => (c === 'i' ? '∞' : c)),
    handles: (head.match(/o/g) || []).length, funnels: (head.match(/f/g) || []).length,
    mirrors: tails.length, corners: tails.map((t) => [...t].map((c) => (c === 'i' ? '∞' : c))),
  };
}
/** Ways of parting n point features with two or more on each side: 2^(n-1) - 1 - n (on a sphere with point features only). */
const partings = (n) => (n >= 4 ? 2 ** (n - 1) - 1 - n : 0);
const onlyPoints = (f) => !f.handles && !f.mirrors && !f.funnels;

// ---------------------------------------------------------------------------------------------------------------
// the engine, state by state

/** What colours a class (the branch of weaving.js groupsOf, as far as the scene tells it). */
function kindOf(c) {
  const typed = c.type !== null && c.type !== undefined;
  if (!c.simple && !typed) return 'loose:' + c.colourName;
  if (c.mirror) return 'mirror:' + c.colourName;
  if (c.through) return 'through:' + c.through;
  if (typed && c.type >= 0) return 'parts:' + c.typeName;
  if (c.type === -2) return 'lone:' + (c.typeName || c.colourName);
  return 'plain:' + c.colourName;
}
const letters = (S, bits) => { let s = ''; for (let f = 0; f < S.nF; f++) if ((bits >> f) & 1) s += 'PQRSTUVW'[f]; return s; };
const samePoint = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-6 * Math.max(1, a[2]);

/**
 * Where a point of several lines lies: at a cone point (with its order), at the centre of a half turn keeping the
 * lines near it (the group's own, or hidden: then only if the whole window bears it out, verdict(p) !== false), or
 * elsewhere.
 */
function whereOf(S, p, byK, verdict) {
  for (const q of S.points) if (samePoint(q.p, p)) return q.cusp ? 'cusp' : 'cone ' + q.order;
  const t = halfTurnKeeps(S.lines, p, { r: 1.5, match: 'length', classes: byK, cones: S.cones });
  if (t.keeps) return isMotion(S, halfTurn(p), p) ? 'own half turn' : verdict(p) === false ? 'elsewhere' : 'hidden centre';
  return 'elsewhere';
}

/** The radius out to which a state is listed again to test a hidden centre over the whole window (sceneOf keeps the same classes at any R). */
const BIG_R = 6.6;
/**
 * A hidden centre found by hiddenCentres (a test of the lines within 1.5 of it), tested over the whole window: the half
 * turn about c must carry every line of the classes in sight within BIG_R - |c| - 0.1 of c to a listed line of the
 * same length, and every copy of a cone point there to one of the same order, in the state listed out to BIG_R (B).
 */
function verifyCentre(B, c) {
  const byK = [];
  for (const cl of B.classes) byK[cl.k] = cl;
  const r = BIG_R - Math.acosh(Math.max(1, c[2])) - 0.1;
  const t = halfTurnKeeps(B.lines, c, { r, match: 'length', classes: byK, cones: B.cones });
  // (and the mirror lines there, to mirror lines: halfTurnKeeps reads the classes' lines and the cone points only)
  const ML = new LineIndex(), sh = Math.sinh(r), mirrors = { tested: 0, kept: 0 };
  B.mirrors.forEach((n, i) => ML.add(n, i));
  for (const n of B.mirrors) {
    const d = mdot(n, c);
    if (Math.abs(d) > sh) continue;
    mirrors.tested++;
    if (ML.find([-n[0] - 2 * d * c[0], -n[1] - 2 * d * c[1], -n[2] - 2 * d * c[2]]) >= 0) mirrors.kept++;
  }
  return { keeps: t.keeps && mirrors.kept === mirrors.tested, tested: t.tested, kept: t.kept, cones: t.cones, mirrors, r: r4(r) };
}

/** The alternating interlacing of the lines of the classes ks (null: all): does it descend (det kappa = +1 on every generator)? */
function descendsOf(S, ks) {
  const F = ks ? S.lines.filter((l) => ks.includes(l.k)) : S.lines;
  let unknown = 0;
  const turned = [];
  for (const st of S.steps) {
    const a = actionOf({ lines: F, R: S.R }, [], new Int32Array(0), st.g);
    if (!a.kappa) { unknown++; continue; }
    if (a.det * a.kappa < 0) turned.push(classify(st.g).type);
  }
  return { descends: turned.length ? false : unknown ? null : true, generators: S.steps.length, unknown, turnedBy: tally(turned) };
}

/** Crossings of the line of class ka nearest the middle with lines of class kb over one period of ka (its length): the crossing number, where only translations keep that line. */
function periodCount(S, ka, kb, len) {
  const own = S.lines.filter((l) => l.k === ka);
  if (!own.length) return null;
  const la = own.reduce((a, b) => (Math.abs(a.n[2]) <= Math.abs(b.n[2]) ? a : b));
  const f = footOf(la.n), t = tangentAt(la.n, 1, f), tn = Math.sqrt(mdot(t, t)), u = t.map((x) => x / tn);
  // (every line through a point of the period is listed if both its ends lie within R: distance from the middle is convex along a line)
  for (const s of [-len / 2, len / 2]) if (Math.cosh(s) * f[2] + Math.sinh(s) * u[2] > Math.cosh(S.R) * (1 - 1e-9)) return null;
  let n = 0;
  for (const lb of S.lines) {
    if (lb.k !== kb) continue;
    const p = meet(la.n, lb.n);
    if (!p) continue;
    const s = Math.asinh(mdot(p, u));
    if (s >= -len / 2 + 1e-9 && s < len / 2 + 1e-9) n++;
  }
  return n;
}

/**
 * Points sorted into orbits of the group of scene T: each is first brought as near the middle as the group's motions
 * take it (descent over every motion geometry.mjs motionsOf lists for T, until none brings it nearer), copies that
 * meet are merged (orbitsOf never joins two of its points by the identity), and orbitsOf sorts the rest. A point left
 * beyond orbitsOf's reach is not sorted (orbitOf -1, counted in `beyond`).
 */
function sortOut(T, pts) {
  let d0 = Infinity;
  for (const t of T.tiles) d0 = Math.min(d0, Math.acosh(Math.max(1, t.Mc[8])));
  const reach = (T.tileR - d0) / 2, zReach = Math.cosh(reach) * (1 - 1e-9);
  const M = motionsOf(T, { far: T.tileR, most: Infinity, steps: true });
  const idx = new PointIndex(), reps = [], repOf = new Int32Array(pts.length).fill(-1);
  let beyond = 0, farthest = 0;
  pts.forEach((p, i) => {
    let q = p;
    for (let round = 0; round < 40; round++) {
      const q0 = q;
      for (const m of M) { const r = apply(m.g, q0); if (r[2] < q[2] - 1e-12) q = r; }
      if (q === q0) break;
    }
    farthest = Math.max(farthest, Math.acosh(Math.max(1, q[2])));
    if (q[2] > zReach) { beyond++; return; }
    const h = idx.near(q, 1e-5);
    if (h.length) { repOf[i] = h[0].id; return; }
    repOf[i] = reps.length; idx.add(q, reps.length); reps.push(q);
  });
  const O = reps.length ? orbitsOf(T, reps, { tol: 1e-5 }) : { orbit: [], count: 0 };
  return { reach, beyond, farthest, count: O.count, orbitOf: Int32Array.from(repOf, (r) => (r < 0 ? -1 : O.orbit[r])) };
}

/** One state of one surface: the scene and everything the two tables read from it. */
function probe(sig, seed) {
  let S;
  try { S = sceneOf(sig, { seed }); } catch (e) { return { seed, error: e.message.replace(/\s+/g, ' ') }; }
  const byK = [];
  for (const c of S.classes) byK[c.k] = c;
  const kinds = S.classes.map((c) => kindOf(c));
  const classes = S.classes.map((c, i) => ({
    k: c.k, len: r4(c.len), colour: c.colourName, kind: kinds[i], simple: c.simple, mirror: c.mirror, glide: c.glide,
    type: c.type, typeName: c.typeName, through: c.through, throughPoints: letters(S, c.on), twoSided: c.twoSided, lines: c.lines,
  }));
  const X = crossingsOf(S.lines, S.R), V = verticesOf(X);
  // hidden centres among the points where lines cross (lib/engine.mjs hiddenCentres, lengths matched: a test of the
  // lines within 1.5 of the point); one of each orbit of them is then tested over the whole window (verifyCentre, the
  // same state listed out to BIG_R), and the verdict holds for its orbit
  const hc = hiddenCentres(S, V.V.map((v) => ({ p: v.p })), { r: 1.5, match: 'length' });
  const hcHidden = hc.filter((h) => !h.own), vIdx = new PointIndex(), vOf = [];
  let bigS = null, hiddenOrbits = 0, refutedOrbits = 0;
  const checked = [];
  if (hcHidden.length) {
    bigS = sceneOf(sig, { seed, R: BIG_R });
    if (bigS.state !== S.state) throw new Error(`${sig} ${seed}: the scene at R ${BIG_R} is of another state`);
    // (orbits sorted with the motions of the state listed out to BIG_R, whose reach takes in every centre tested)
    const so = sortOut(bigS, hcHidden.map((h) => h.p)), first = new Map();
    hcHidden.forEach((h, i) => { const o = so.orbitOf[i]; if (o >= 0 && (!first.has(o) || h.p[2] < first.get(o).p[2])) first.set(o, h); });
    const verdictOf = new Map();
    for (const [o, h] of first) {
      const v = verifyCentre(bigS, h.p);
      verdictOf.set(o, v.keeps);
      if (v.keeps) hiddenOrbits++; else refutedOrbits++;
      checked.push({ at: r4(Math.acosh(Math.max(1, h.p[2]))), ...v });
    }
    hcHidden.forEach((h, i) => {
      let v = so.orbitOf[i] < 0 ? undefined : verdictOf.get(so.orbitOf[i]);
      if (v === undefined) { const t = verifyCentre(bigS, h.p); v = t.keeps; checked.push({ at: r4(Math.acosh(Math.max(1, h.p[2]))), unsorted: true, ...t }); }
      vIdx.add(h.p, vOf.length); vOf.push(v);
    });
  }
  const verdict = (p) => { const h = vIdx.near(p, 1e-6); return h.length ? vOf[h[0].id] : null; };
  const hidden = {
    tested: V.V.filter((v) => v.p[2] <= Math.cosh(S.R - 1.6)).length, own: hc.filter((h) => h.own).length,
    local: hcHidden.length, hidden: vOf.filter((x) => x === true).length, refuted: vOf.filter((x) => x === false).length,
    unsorted: vOf.filter((x) => x === null).length, orbits: hiddenOrbits, refutedOrbits, checked,
  };
  // points of three lines or more, and where they lie (within R - 1.6, where the half turn's test sees every line it needs)
  const zr = Math.cosh(S.R - 1.6), multi = {};
  let multiTested = 0;
  for (const v of V.multi) {
    if (v.p[2] > zr) continue;
    multiTested++;
    const w = whereOf(S, v.p, byK, verdict), m = multi[w] || (multi[w] = { points: 0, lines: {} });
    m.points++;
    m.lines[v.lines.length] = (m.lines[v.lines.length] || 0) + 1;
  }
  // crossing numbers: orbits of the crossing points under the group, pair by pair (sortOut). Where a point stays
  // beyond orbitsOf's reach after the descent (the orbifold's fundamental domain reaches further than the motions of
  // the page's scene can sort), the motions of the same state listed out to a larger R are used (the same group).
  const pts = V.V.map((v) => v.p);
  let so = sortOut(S, pts), orbitsR = S.R;
  for (const Rb of [5.4, 6.0, 6.6]) {
    if (!so.beyond) break;
    const big = sceneOf(sig, { seed, R: Rb });
    if (big.state !== S.state) throw new Error(`${sig} ${seed}: the scene at R ${Rb} is of another state`);
    so = sortOut(big, pts); orbitsR = Rb;
  }
  const key = (a, b) => (a < b ? a + ',' + b : b + ',' + a);
  const crossing = new Set();
  for (const x of X) { const a = S.lines[x.i].k, b = S.lines[x.j].k; if (a !== b) crossing.add(key(a, b)); }
  // (Xinner: from the points within R - 1 only, as a check that the orbits found do not hang on the edge of the picture)
  const orbitsBy = new Map(), orbitsIn = new Map(), add = (m, k, o) => { let s = m.get(k); if (!s) m.set(k, s = new Set()); s.add(o); };
  const zIn = Math.cosh(S.R - 1);
  V.V.forEach((v, i) => {
    if (so.orbitOf[i] < 0) return;
    const o = so.orbitOf[i], ks = [...new Set(v.lines.map((l) => S.lines[l].k))];
    for (let a = 0; a < ks.length; a++) for (let b = a + 1; b < ks.length; b++) {
      add(orbitsBy, key(ks[a], ks[b]), o);
      if (v.p[2] <= zIn) add(orbitsIn, key(ks[a], ks[b]), o);
    }
  });
  const orientable = !S.steps.some((st) => classify(st.g).det < 0);
  const pairs = [...crossing].map((kk) => {
    const [a, b] = kk.split(',').map(Number), A = byK[a], B = byK[b];
    const Xab = orbitsBy.has(kk) ? orbitsBy.get(kk).size : 0, Xin = orbitsIn.has(kk) ? orbitsIn.get(kk).size : 0;
    // along a line over one period, where only translations keep that line (an orientable group, no cone point on it)
    let period = null, periodOf = null;
    for (const [p, q] of [[A, B], [B, A]]) if (period === null && orientable && p.simple && !p.on && !p.mirror) { period = periodCount(S, p.k, q.k, p.len); periodOf = r4(p.len); }
    const d = descendsOf(S, [a, b]);
    // (the classes' colours and kinds are in `classes`, by k)
    const q = { ka: a, kb: b, a: r4(A.len), b: r4(B.len), loose: !A.simple || !B.simple, X: Xab, stable: Xab === Xin, period, periodOf, descends: d.descends };
    if (Xab !== Xin) q.Xinner = Xin;
    if (Object.keys(d.turnedBy).length) q.turnedBy = d.turnedBy;
    if (d.unknown) q.unknown = d.unknown;
    return q;
  }).sort((u, v) => u.a - v.a || u.b - v.b);
  const simplePairs = pairs.filter((p) => !p.loose && p.X > 0);
  const pr = pairOf(S);
  const shortest = pr ? pairs.find((p) => (p.ka === pr[0] && p.kb === pr[1]) || (p.ka === pr[1] && p.kb === pr[0])) || null : null;
  // tiers of two by rising length (lib/rules.mjs tiers): does the alternation within each tier whose lines cross descend?
  const order = [...S.classes].sort((u, v) => u.len - v.len || u.k - v.k), tierList = [];
  for (let t = 0; t < order.length; t += 2) {
    const ks = order.slice(t, t + 2).map((c) => c.k);
    const own = S.lines.filter((l) => ks.includes(l.k));
    const crosses = X.some((x) => ks.includes(S.lines[x.i].k) && ks.includes(S.lines[x.j].k));
    if (crosses) tierList.push({ lens: ks.map((k) => r4(byK[k].len)), lines: own.length, ...descendsOf(S, ks) });
  }
  const tiersDescend = tierList.some((t) => t.descends === false) ? false : tierList.some((t) => t.descends === null) ? null : true;
  // the rules at this state
  const rules = {};
  const run = (name, rl) => {
    const ap = rl.applies(S);
    if (!ap.ok) { rules[name] = { applies: false, why: ap.why }; return; }
    const A = answersOf(S, rl, X), C = contradictionsOf(S, A.top, X, { rhoMax: 2 });
    rules[name] = { applies: true, crossings: X.length, fellBack: A.fellBack, fused: A.fused, least: C.least === Infinity ? null : r4(C.least), within: C.within, near: C.near, why: A.why };
  };
  run('pile', pile()); run('tiers', tiers(2)); run('direction', direction(1)); run('cycle', cycle(1)); run('alternating', alternating()); run('wovenPair', wovenPair());
  // the pile's layers, and crossing classes of one layer (fused there)
  const layerOf = new Map();
  S.pile.forEach((g, z) => g.forEach((k) => layerOf.set(k, z)));
  const fusedPairs = [...crossing].filter((kk) => { const [a, b] = kk.split(',').map(Number); return layerOf.get(a) === layerOf.get(b); }).length;
  const fam = V.most <= 2 ? descendsOf(S, null) : { descends: null, why: 'not in general position' };
  const typed = S.classes.filter((c) => c.type >= 0 && !c.through && !c.mirror);
  const byColour = {};
  for (const c of typed) (byColour[c.colourName] || (byColour[c.colourName] = new Set())).add(c.typeName);
  return {
    seed, state: S.state, address: S.address, inSight: S.classes.length, simple: S.classes.filter((c) => c.simple).length,
    loose: S.classes.filter((c) => !c.simple).length, seals: S.classes.filter((c) => c.simple && c.on && !c.mirror).length,
    mirrors: S.classes.filter((c) => c.mirror).length, glides: S.classes.filter((c) => c.glide).length,
    throughHandles: S.classes.filter((c) => c.through).length, twoSided: S.classes.filter((c) => c.twoSided).length,
    kinds: [...new Set(kinds)].length, kindList: tally(kinds), colours: [...new Set(S.classes.map((c) => c.colourName))].length,
    partTypes: new Set(typed.map((c) => c.type)).size,
    hueShared: Object.entries(byColour).filter(([, s]) => s.size > 1).map(([colour, s]) => ({ colour, types: [...s] })),
    lines: S.lines.length, crossings: X.length, most: V.most, generalPosition: V.most <= 2, multiTested, multi,
    hidden, reach: r4(so.reach), orbitsR, unreduced: so.beyond, crossingOrbits: so.count, orientable, pairs, leastX: simplePairs.length ? Math.min(...simplePairs.map((p) => p.X)) : null,
    shortestPair: shortest, tiers: tierList, tiersDescend, layers: S.pile.length, fusedPairs, family: fam, rules, classes,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// the other sources

const today = readJson('data/facts/today.json');
const hiddenF = readJson('data/facts/hidden.json');
const charsF = readJson('data/facts/characters.json');
const censusF = readJson('data/facts/census.json');
const rulesF = readJson('data/facts/rules.json');
const flat2222 = readJson('data/facts/flat2222.json');
const fiveFail = readJson('figures/five-fail.json');
const fivePile = readJson('figures/five-pile.json');
const fiveTiers = readJson('figures/five-tiers.json');
const todayOf = (sig) => today.surfaces[todayKey(sig)] || today.surfaces[sig] || null;
const hiddenOf = (sig) => hiddenF.surfaces[sig] || null;
const charsOf = (sig) => charsF.surfaces[sig] || null;
const sweepOf = (rule, sig) => (rulesF.rules[rule] && rulesF.rules[rule].bySurface && rulesF.rules[rule].bySurface[sig]) || null;
const jumpsOf = (rule, sig) => { const j = rulesF.rules[rule] && rulesF.rules[rule].jumps && rulesF.rules[rule].jumps[sig]; return j ? { at: j.stepsWithAJump, of: j.steps, byCause: j.byCause } : null; };
const SWEPT = Object.keys(rulesF.rules.pile.bySurface || {});
const SWEEP_STATES = SWEPT.length ? rulesF.rules.pile.bySurface[SWEPT[0]].states : null;
const fiveInconsistent = (f, rule) => (f.inconsistent && f.inconsistent[rule] ? f.inconsistent[rule].within1 : null);

/** A markdown table of research/sidedness-hyperbolic/census.md (the research at 19c6a428): its rows, cells split on unescaped bars. */
function mdTable(text, heading) {
  const at = text.indexOf('\n## ' + heading);
  if (at < 0) return [];
  const rest = text.slice(at + 1), end = rest.indexOf('\n## ', 3), body = end < 0 ? rest : rest.slice(0, end);
  return body.split('\n').filter((l) => /^\| `/.test(l)).map((l) => l.slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|').replace(/^`|`$/g, '')));
}
const censusMd = fs.readFileSync(path.join(ROOT, 'research/sidedness-hyperbolic/census.md'), 'utf8');
const resB = mdTable(censusMd, 'B. All classes in sight'), resD = mdTable(censusMd, 'D. The two shortest classes that cross');
const RES_STATE = { 0: 'default', 1: 'g1', 2: 'g2' };

/**
 * The numbers of results/placement.md (research digest of math/placement, the page's family "all simple classes up to
 * 1.9 times the shortest" at the research's commit), transcribed from its findings "NUMBERS, family (a) at the default
 * shapes", "NUMBERS: pairs that cross and their X, default shapes" and "The page's family (a) is NOT in general
 * position at the default shape ...".
 */
const PLACEMENT_MD = {
  simple: { 3333: 4, 2233: 4, 2223: 4, 2345: 4, 22222: 15, 234567: 25, o33: 6, o3: 4, oo: 9, o2222: 5, '333*': 3, '33*': 2, '23**': 8, 'o*': 5, '33*23': 2, '22*22': 5, iiii: 4, of: 5, fff: 3, '22f': 0, 237: 0, '23i': 0 },
  seals: { 2233: 1, 2223: 4, 22222: 15, o2222: 1, '23**': 3, '22*22': 5 },
  mirrors: { '333*': 1, '33*': 1, '23**': 2, 'o*': 1, '22*22': 1 },
  mostD: { 3333: 3, 2233: 4, 2223: 3, 22222: 6, o33: 4, o3: 3, oo: 3, o2222: 3, '23**': 3, 'o*': 3, '22*22': 3, iiii: 3, of: 3, 2345: 2, 234567: 2, '333*': 2, '33*': 2, '33*23': 2, fff: 2 },
  gpGeneric: { 2233: 'neither', 22222: 'neither', o33: 'neither', o3: 'neither', 'o*': 'neither', of: 'neither', '22*22': 'neither', oo: 'one', 3333: 'both', 2223: 'both', o2222: 'both', '23**': 'both', iiii: 'both' },
  leastX: { 3333: 2, 2233: 1, 2223: 1, 2345: 2, 22222: 1, 234567: 2, o33: 1, o3: 1, oo: 1, o2222: 1, '333*': 2, '33*': 2, '23**': 1, 'o*': 1, '33*23': null, '22*22': 1, iiii: 2, of: 1, fff: null },
};

/** The characters of the four other chips: research/characters make_tables.surface (orbichar.py), run here. */
function charactersOf(sigs) {
  const dir = path.join(ROOT, 'research/characters');
  const code = [
    'import sys, json',
    `sys.path.insert(0, ${JSON.stringify(dir)})`,
    'import make_tables as M',
    'out = {}',
    `for n in ${JSON.stringify(sigs)}:`,
    '    d = M.surface(n)',
    "    keep = {k: d[k] for k in ('symbol', 'geometry', 'chi', 'r', 'characters', 'nontrivial', 'types_nontrivial', 'types_by_status', 'characters_by_status', 'trivial_alt', 'formula_terms')}",
    "    keep['trivial_notes'] = d['types'][0]['alt_notes']",
    "    keep['trivial_needs'] = d['types'][0]['alt_needs']",
    '    out[n] = keep',
    'print(json.dumps(out, default=str))',
  ].join('\n');
  try {
    return { ok: true, by: JSON.parse(execFileSync('python3', ['-B', '-E', '-s', '-c', code], { cwd: dir, encoding: 'utf8', timeout: 120000 })) };
  } catch (e) { return { ok: false, why: String(e.message).slice(0, 400), by: {} }; }
}

// ---------------------------------------------------------------------------------------------------------------
// run

log(`${ROWS.length} rows (${LIST23.length} surfaces of the audit, ${EXTRA.length} chips beside them), seeds ${SEEDS.join(', ')}`);
const engine = {};
for (const sig of ROWS) {
  if (sig === '2222') { engine[sig] = SEEDS.map((seed) => ({ seed, error: 'flat 2222: lib/engine.mjs reads hyperbolic surfaces only (lib/ has no decoder of the page\'s flat states)' })); continue; }
  engine[sig] = SEEDS.map((seed) => probe(sig, seed));
  const e = engine[sig];
  log(show(sig).padEnd(8), e.map((p) => (p.error ? 'error: ' + p.error.slice(0, 40) : `${p.inSight} in sight, most ${p.most}, least X ${p.leastX}, ${p.crossings} crossings`)).join(' | '));
}
const extraChars = charactersOf(EXTRA);
log('characters of', EXTRA.map(show).join(', '), extraChars.ok ? 'computed' : 'FAILED: ' + extraChars.why);
const ok = (sig) => engine[sig].filter((p) => !p.error);
/** One shape: generic(sig, s) is the default state at every seed (a triangle group, or 23∞). */
const oneShape = (sig) => { const e = ok(sig); return e.length === 3 && e.every((p) => p.state === e[0].state); };

// ---------------------------------------------------------------------------------------------------------------
// disagreements between sources

const disagreements = [];
const disagree = (what, a, b, why) => disagreements.push({ what, a, b, why });

// audit-today against the engine at d (the same modules: they should agree)
for (const sig of LIST23) {
  if (sig === '2222') continue;
  const d = engine[sig][0], t = todayOf(sig);
  if (!t) continue;
  if (d.error) {
    if (t.inSight > 0) disagree(`${show(sig)}: classes in sight at d`, { source: 'data/facts/today.json', value: t.inSight }, { source: 'lib/engine.mjs sceneOf', value: d.error }, 'the library throws where the audit reads a weave');
    continue;
  }
  if (t.inSight !== d.inSight) disagree(`${show(sig)}: classes in sight at d`, { source: 'data/facts/today.json', value: t.inSight }, { source: 'tools/availability.mjs (sceneOf, seed 0)', value: d.inSight }, '');
  if (t.colours !== d.colours) disagree(`${show(sig)}: colours in sight at d`, { source: 'data/facts/today.json', value: t.colours }, { source: 'tools/availability.mjs', value: d.colours }, '');
  if (t.types !== d.kinds) disagree(`${show(sig)}: types in sight at d`, { source: 'data/facts/today.json (by the branch of groupsOf that coloured each band)', value: t.types }, { source: 'tools/availability.mjs kindOf (from the scene\'s class fields)', value: d.kinds }, 'two readings of a class\'s type');
  if (t.mostLinesThroughAPoint !== (d.crossings ? d.most : Math.min(1, d.lines))) disagree(`${show(sig)}: most lines through one point at d`, { source: `data/facts/today.json (within ${t.R}, where a band is 0.6 px wide)`, value: t.mostLinesThroughAPoint }, { source: 'tools/availability.mjs (within R = 4.3)', value: d.most }, 'counted within different radii');
}
for (const sig of EXTRA) {
  const x = today.extraSurfaces && today.extraSurfaces[sig], d = engine[sig][0];
  if (!x || d.error) continue;
  if (x.inSight !== d.inSight || x.colours !== d.colours) disagree(`${show(sig)}: classes and colours in sight at d`, { source: 'data/facts/today.json extraSurfaces', value: `${x.inSight}, ${x.colours}` }, { source: 'tools/availability.mjs', value: `${d.inSight}, ${d.colours}` }, '');
}
// the research's placement digest (its default shapes, its family) against the engine now
const ZERO = (o, sig) => (o[sig] === undefined ? 0 : o[sig]);
const PM = 'results/placement.md (research digest: the family "all simple classes up to 1.9 times the shortest", before the page\'s 0.6 px rule)';
for (const sig of LIST23) {
  if (sig === '2222') continue;
  const d = engine[sig][0];
  if (d.error) { if ((PLACEMENT_MD.simple[sig] || 0) > 0) disagree(`${show(sig)}: simple classes in sight at d`, { source: PM, value: PLACEMENT_MD.simple[sig] }, { source: 'lib/engine.mjs', value: d.error }, ''); continue; }
  const simpleNow = d.loose ? 0 : d.simple, same = PLACEMENT_MD.simple[sig] === simpleNow;
  if (PLACEMENT_MD.simple[sig] !== undefined && !same) disagree(`${show(sig)}: simple classes in sight at d`, { source: PM, value: PLACEMENT_MD.simple[sig] }, { source: 'tools/availability.mjs (sceneOf window)', value: simpleNow }, 'since d06ca5ae the page leaves out a class narrower than 0.6 px everywhere in its pane (disc.js sightOf), and lib/engine.mjs does as the page does');
  const famWhy = same ? (sig === '22*22' ? 'as many classes, not the same ones: results/placement.md (c1) counts the mirror line through the two corners as a class of 22∗22; lib/engine.mjs lists no mirror class at d' : 'as many classes, not the same ones') : 'a different family in sight';
  if (!d.loose && ZERO(PLACEMENT_MD.seals, sig) !== d.seals) disagree(`${show(sig)}: seals at d`, { source: PM, value: ZERO(PLACEMENT_MD.seals, sig) }, { source: 'tools/availability.mjs (class.on)', value: d.seals }, famWhy);
  if (!d.loose && ZERO(PLACEMENT_MD.mirrors, sig) !== d.mirrors) disagree(`${show(sig)}: mirror classes at d`, { source: PM, value: ZERO(PLACEMENT_MD.mirrors, sig) }, { source: 'tools/availability.mjs (class.mirror)', value: d.mirrors }, famWhy);
  if (PLACEMENT_MD.mostD[sig] !== undefined && PLACEMENT_MD.mostD[sig] !== Math.max(2, d.most)) disagree(`${show(sig)}: most lines through one point at d`, { source: PM, value: PLACEMENT_MD.mostD[sig] }, { source: 'tools/availability.mjs', value: d.most }, same ? '' : 'a different family in sight');
  const g = PLACEMENT_MD.gpGeneric[sig];
  if (g && !engine[sig][1].error) {
    const n = [1, 2].filter((s) => engine[sig][s].generalPosition).length, now = n === 2 ? 'both' : n === 1 ? 'one' : 'neither';
    if (now !== g) disagree(`${show(sig)}: general position at s1 and s2`, { source: PM + ' ("two seeded shapes")', value: g }, { source: 'tools/availability.mjs', value: now }, 'the families in sight differ, or the research\'s seeded shapes are not lib\'s generic 1 and 2');
  }
  if (sig in PLACEMENT_MD.leastX && !d.loose) {
    const a = PLACEMENT_MD.leastX[sig], b = d.leastX;
    if (a !== b) disagree(`${show(sig)}: least crossing number of two classes in sight at d`, { source: PM, value: a === null ? 'no two cross' : a }, { source: 'tools/availability.mjs (orbitsOf)', value: b === null ? 'no two cross' : b }, same ? '' : 'a different family in sight');
  }
}
// the research's census (census.md B and D, 19c6a428) against the engine now
const resRow = (Tb, sig, st) => Tb.filter((r) => r[0] === sig && r[1] === st);
for (const sig of LIST23) {
  if (sig === '2222') continue;
  for (const seed of SEEDS) {
    const p = engine[sig][seed];
    if (p.error) continue;
    const B = resRow(resB, sig, RES_STATE[seed])[0];
    if (!B) continue;
    const nB = B[2].split(';').filter((x) => /\d+:/.test(x)).length, gpB = B[6] === 'yes';
    const why = sig === '237' ? 'page.js looseWeave (after 19c6a428) shows a second loose class on 237' : 'the research (19c6a428) counted every class the window keeps; since d06ca5ae the page leaves out a class narrower than 0.6 px everywhere in its pane, and lib/engine.mjs does as the page does';
    if (nB !== p.inSight) disagree(`${show(sig)} ${SEED_NAME[seed]}: classes in sight`, { source: 'research/sidedness-hyperbolic/census.md B', value: nB }, { source: 'tools/availability.mjs', value: p.inSight }, why);
    if (gpB !== p.generalPosition) disagree(`${show(sig)} ${SEED_NAME[seed]}: general position of the classes in sight`, { source: 'research/sidedness-hyperbolic/census.md B', value: gpB ? 'yes' : 'no' }, { source: 'tools/availability.mjs', value: p.generalPosition ? 'yes' : `no (${p.most} lines)` }, nB !== p.inSight ? 'a different family in sight (row above)' : '');
    const D = resRow(resD, sig, RES_STATE[seed])[0];
    if (D && p.shortestPair && /^\d+$/.test(D[3])) {
      const xr = Number(D[3]);
      if (xr !== p.shortestPair.X) disagree(`${show(sig)} ${SEED_NAME[seed]}: crossings on the orbifold of the two shortest classes that cross`, { source: 'research/sidedness-hyperbolic/census.md D', value: `${xr} (${D[2]})` }, { source: 'tools/availability.mjs (orbitsOf, lib/rules.mjs pairOf)', value: `${p.shortestPair.X} (${p.shortestPair.a}, ${p.shortestPair.b})` }, '');
      const dr = D[5] === 'yes' ? true : D[5] === 'no' ? false : null;
      if (dr !== null && p.shortestPair.descends !== null && dr !== p.shortestPair.descends) disagree(`${show(sig)} ${SEED_NAME[seed]}: the two shortest classes that cross, alternating, descend`, { source: 'research/sidedness-hyperbolic/census.md D', value: D[5] }, { source: 'tools/availability.mjs (det kappa on the generators)', value: p.shortestPair.descends ? 'yes' : 'no' }, '');
    }
  }
}
// "two classes that cross once never descend" (results/sidedness-hyperbolic.md) against every pair computed here
for (const sig of ROWS) for (const p of ok(sig)) for (const q of p.pairs) if (!q.loose && q.X === 1 && q.stable && q.descends === true) disagree(`${show(sig)} ${SEED_NAME[p.seed]}: classes ${q.a} and ${q.b} cross once, yet their alternation descends`, { source: 'results/sidedness-hyperbolic.md', value: 'never descends' }, { source: 'tools/availability.mjs', value: 'descends' }, '');
// the crossing numbers by orbits against the count along a line, and against a smaller reach
for (const sig of ROWS) for (const p of ok(sig)) for (const q of p.pairs) {
  if (q.period !== null && q.period !== q.X) disagree(`${show(sig)} ${SEED_NAME[p.seed]}: crossings of classes ${q.a} and ${q.b}`, { source: 'tools/availability.mjs: orbits of the crossing points (orbitsOf)', value: q.X }, { source: `tools/availability.mjs: crossings along one line over one period (${q.periodOf})`, value: q.period }, 'two counts in this tool');
  else if (!q.stable) disagree(`${show(sig)} ${SEED_NAME[p.seed]}: crossings of classes ${q.a} and ${q.b}`, { source: 'tools/availability.mjs: orbits of the points within R', value: q.X }, { source: 'tools/availability.mjs: orbits of the points within R - 1', value: q.Xinner }, 'an orbit seen only near the edge of the picture: the count may hang on it');
}
// hidden symmetry: hidden.json against hiddenCentres at the generic states
const hiddenNotes = [];
for (const sig of LIST23) {
  if (sig === '2222') continue;
  const h = hiddenOf(sig), e = engine[sig];
  if (!h || e[1].error) continue;
  const saysHidden = (h.rotations_index || 1) > 1;
  const found = e[1].hidden.hidden + e[2].hidden.hidden;
  if (!saysHidden && found > 0) disagree(`${show(sig)}: hidden half turns at s1, s2`, { source: 'data/facts/hidden.json', value: h.larger ? `${show(h.larger)}, index ${h.index}, no hidden rotation` : 'none' }, { source: `lib/engine.mjs hiddenCentres at s1, s2, borne out over the whole window (R ${BIG_R})`, value: `${found} centres at crossings` }, '');
  const atD = hiddenF.default_states && hiddenF.default_states[sig];
  if (!saysHidden && !atD && e[0].hidden && e[0].hidden.hidden > 0) disagree(`${show(sig)}: hidden half turns at the default state`, { source: 'data/facts/hidden.json', value: `${h.larger ? `${show(h.larger)}, no hidden rotation` : 'index 1'} (${(h.evidence || []).join('; ') || 'no evidence listed'}); no entry in default_states` }, { source: `lib/engine.mjs hiddenCentres at d, borne out over the whole window (R ${BIG_R}: lines, cone points and mirrors)`, value: `half turns about ${e[0].hidden.hidden} crossings, ${plural(e[0].hidden.orbits, 'orbit')}` }, 'hidden.json read states near the default; the default itself may have a symmetry the states near it lack');
  hiddenNotes.push({ sig, hiddenJson: saysHidden ? `rotations index ${h.rotations_index}, ${h.hidden_centres} orbits of centres` : 'none', foundAtCrossings: Object.fromEntries(e.map((p) => [SEED_NAME[p.seed], { borneOut: p.hidden.hidden, orbits: p.hidden.orbits, localOnly: p.hidden.refuted }])) });
}
// hiddenCentres' test reads the lines within 1.5 of a crossing: where the whole window refutes a centre it found
const localOnly = [];
for (const sig of ROWS) for (const p of ok(sig)) if (p.hidden.refuted) localOnly.push({ sig, seed: SEED_NAME[p.seed], centres: p.hidden.refuted, orbits: p.hidden.refutedOrbits, tests: p.hidden.checked.filter((c) => !c.keeps) });
// the cyclic rule: the census (whole orbifold, 61 x 51) against rules-sweep (the page's window, 31 x 25)
for (const sig of Object.keys(censusF.pageList)) {
  const c = censusF.pageList[sig], r = sweepOf('cycle', sig);
  if (!c || !r) continue;
  const cl = c.least.page, rl = r.least;
  if ((rl === null && cl <= 2) || (rl !== null && Math.abs(rl - cl) > 0.01)) disagree(`${show(sig)}: least clearance of an inconsistent triple under the cyclic rule`, { source: 'data/facts/census.json (the whole orbifold, 61 × 51 states)', value: cl }, { source: 'data/facts/rules.json (the page\'s window, 31 × 25 states, clearance up to 2)', value: rl === null ? 'none up to 2' : rl }, 'two grids of states, neither inside the other, and two windows');
}
// "tiers never jump", "two classes never jump" (results/dynamics.md) against the jumps rules-sweep counts
for (const [rule, digest] of [['tiers', 'tiers never jump'], ['wovenPair', 'two classes never jump']]) {
  const J = rulesF.rules[rule] && rulesF.rules[rule].jumps;
  if (!J) continue;
  const withJumps = Object.entries(J).filter(([, j]) => j.stepsWithAJump > 0);
  if (withJumps.length) disagree(`${rule} under the sliders`, { source: 'results/dynamics.md', value: digest + ' (at a triple point)' }, { source: `data/facts/rules.json rules.${rule}.jumps (every step of the sweep)`, value: withJumps.map(([s, j]) => `${show(s)} ${j.stepsWithAJump}`).join(', ') + ' steps with a jump' }, `not a contradiction: rules-sweep counts every cause (its byCause: ${Object.keys(withJumps[0][1].byCause).join(', ')}): a class coming into sight or leaving, two classes swapping their order by length; the digest speaks of a triple point only, a cause rules.json does not list for this rule`);
}
// characters: research/characters/table.json (which holds 222222 among its list "hidden") against the run here
try {
  const tab = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/characters/table.json'), 'utf8'));
  for (const sig of EXTRA) {
    const t = tab.surfaces && tab.surfaces[sig], m = extraChars.by[sig];
    if (t && m && (t.r !== m.r || t.trivial_alt !== m.trivial_alt)) disagree(`${show(sig)}: sidedness characters`, { source: 'research/characters/table.json', value: `r ${t.r}, ${t.trivial_alt}` }, { source: 'make_tables.surface, run here', value: `r ${m.r}, ${m.trivial_alt}` }, '');
  }
} catch { /* table.json is optional */ }
// everything in sight, alternating: the research's verdict, transcribed from RES math/dynamics/data/epsilon.txt (not
// copied into research/; its report, math/dynamics/report.md 2.9: "a picture on the orbifold" or "NOT a picture on the
// orbifold" for everything in sight at its seeds 0, 1, 2, with the classes it counted in sight), against the engine's at
// the states where the page's classes are in general position (where three of its lines meet the alternation is
// undefined, and says nothing either way)
const DYNAMICS_ALL = {
  2345: [[4, true], [3, true], [3, true]], 3333: [[4, true], [3, true], [3, true]], 2223: [[4, false], [3, true], [3, true]],
  22222: [[15, true], [11, false], [11, false]], o33: [[6, false], [4, false], [4, false]], oo: [[9, false], [6, true], [7, false]],
  '23**': [[8, false], [6, false], [4, false]], 234567: [[25, true], [14, true], [14, true]],
};
for (const [sig, res] of Object.entries(DYNAMICS_ALL)) {
  const e = engine[sig];
  const off = SEEDS.filter((i) => !e[i].error && e[i].crossings > 0 && e[i].generalPosition && typeof e[i].family.descends === 'boolean' && e[i].family.descends !== res[i][1]);
  if (!off.length) continue;
  const word = (p) => (p.crossings === 0 ? 'no crossing' : !p.generalPosition ? 'undefined' : p.family.descends ? 'yes' : 'no');
  const yn = (v) => (v ? 'yes' : 'no');
  const theirs = res.every((x) => x[1] === res[0][1]) ? `${yn(res[0][1])} at its three states` : res.map((x, i) => `${yn(x[1])} at ${RES_STATE[i]}`).join(', ');
  // the cause: the items above about the classes in sight, and their general position, at those states
  const cause = disagreements.map((d, k) => (off.some((i) => [`${show(sig)} ${SEED_NAME[i]}: classes in sight`, `${show(sig)} ${SEED_NAME[i]}: general position of the classes in sight`].includes(d.what)) ? k + 1 : null)).filter(Boolean);
  const undef = SEEDS.filter((i) => !e[i].error && e[i].crossings > 0 && !e[i].generalPosition).map((i) => SEED_NAME[i]);
  disagree(`${show(sig)}: everything in sight alternating, a picture on the orbifold`,
    { source: 'RES math/dynamics/data/epsilon.txt (the research\'s report, math/dynamics/report.md 2.9: everything in sight at its seeds 0, 1, 2)', value: `${theirs} (${res.map((x) => x[0]).join(', ')} classes in sight)` },
    { source: 'tools/availability.mjs (the page\'s window; descent: det kappa on the generators, actionOf)', value: `${grouped(sig, e, word)} (${e.map((p) => p.inSight).join(', ')} classes in sight)` },
    `other classes in sight${cause.length ? ` (items ${cause.join(', ')})` : ''}: ${off.map((i) => `at ${SEED_NAME[i]} the research read ${res[i][0]} classes, the page's window holds ${e[i].inSight}`).join('; ')}${undef.length ? `; at ${undef.join(', ')} three of the page's lines meet, where the alternation is undefined` : ''}`);
}
log(`${disagreements.length} disagreements between sources`);

// ---------------------------------------------------------------------------------------------------------------
// cells: a short word and, where computed, the number

const T = (s) => `\\(${s}\\)`;
// (a cell's class: here only "n", a number set right, and "todo", grey italic: not computed, or nothing in sight; the
// dot of a cell that the overview summarises is its mark, given when the tables are written)
const cell = (text, cls = '') => ({ text, cls });
/** an orbifold symbol in a cell's words, set bold in the tables (two marks that esc leaves alone; strip drops them) */
const SYM = (s) => `\u0001${s}\u0002`;
const NOT = 'not computed';
/** points · handles · mirrors, kept on one line (no-break spaces) */
const DOTS3 = (a, b, c) => `${a} · ${b} · ${c}`;

function featuresCell(sig) {
  const f = featuresOf(sig);
  let pts = String(f.points);
  if (f.cusps) pts += f.cusps === f.points ? ' (cusps)' : ` (${plural(f.cusps, 'cusp')})`;
  let mir = String(f.mirrors);
  const corners = f.corners.filter((c) => c.length);
  if (corners.length) mir += ` (corner${corners.flat().length > 1 ? 's' : ''} ${corners.map((c) => c.join(', ')).join('; ')})`;
  return cell(`${DOTS3(pts, f.handles, mir)}${f.funnels ? `, ${plural(f.funnels, 'funnel')}` : ''}${sig === '2222' ? ' (flat)' : ''}`);
}

function hiddenCell(sig) {
  if (EXTRA.includes(sig)) {
    // (only what hiddenCentres gives: hidden half turns about crossings, borne out over the whole window)
    const e = ok(sig).filter((p) => p.crossings > 0);
    const at = e.filter((p) => p.hidden.hidden > 0), none = e.filter((p) => !p.hidden.hidden).map((p) => SEED_NAME[p.seed]);
    if (!at.length) return cell(`${NOT}; no hidden half turn about a crossing (${none.join(', ')})`, 'todo');
    const words = at.map((p) => `${SEED_NAME[p.seed]} (${plural(p.hidden.hidden, 'crossing')}, ${plural(p.hidden.orbits, 'orbit')})`);
    return cell(`half turns about crossings at ${words.join('; ')}${none.length ? `; none at ${none.join(', ')}` : ''}`);
  }
  const h = hiddenOf(sig);
  if (!h) return cell(NOT, 'todo');
  if (h.index === null) return cell('open', 'todo');
  const atD = hiddenF.default_states && hiddenF.default_states[sig];
  const d0 = sig === '2222' ? null : engine[sig][0];
  const engineD = !atD && (h.rotations_index || 1) === 1 && d0 && !d0.error && d0.hidden.hidden > 0 ? `; at d: half turns about ${plural(d0.hidden.hidden, 'crossing')} (${plural(d0.hidden.orbits, 'orbit')}, computed)` : '';
  const dNote = (atD && atD.rotations_index > (h.rotations_index || 1) ? `; at d: index ${atD.index}` : '') + engineD;
  if ((h.rotations_index || 1) > 1) return cell(`yes: ${SYM(show(h.larger))}, index ${h.index_is_lower_bound ? '≥ ' : ''}${h.index}${dNote}`);
  if (h.index > 1) return cell(`a reflection only (${SYM(show(h.larger))})${dNote}`);
  return cell(`none${dNote}`);
}

function simpleCell(sig) {
  if (sig === '2222') return cell(String(todayOf('2222').inSight), 'n');
  const d = engine[sig][0];
  if (d.error) return cell('0 (none in sight)');
  if (d.loose) return cell(`0 (${plural(d.loose, 'loose class', 'loose classes')})`);
  return cell(String(d.simple), 'n');
}

function gpCell(sig) {
  if (sig === '2222') return cell(`no (${todayOf('2222').mostLinesThroughAPoint}) · s1, s2 ${NOT}`);
  const e = engine[sig];
  if (e.every((p) => p.error)) return cell('nothing in sight');
  const word = (p) => (p.error ? '—' : p.crossings === 0 ? 'yes: no crossing' : p.generalPosition ? 'yes' : `no (${p.most})`);
  if (oneShape(sig)) return cell(`${word(e[0])}, one shape`);
  const ws = e.map(word);
  return cell(ws.every((w) => w === ws[0]) ? `${ws[0]} (d, s1, s2)` : ws.join(' · '));
}

/** One word a state, grouped: "w (d, s1, s2)" where all agree, else "w1 at d; w2 at s1, s2"; one shape: "w, one shape". */
function grouped(sig, e, wordOf) {
  const words = e.map(wordOf);
  if (oneShape(sig)) return `${words[0]}, one shape`;
  const g = new Map();
  e.forEach((p, i) => { if (!g.has(words[i])) g.set(words[i], []); g.get(words[i]).push(SEED_NAME[p.seed]); });
  if (g.size === 1) return `${words[0]} (${[...g.values()][0].join(', ')})`;
  return [...g.entries()].map(([w, s]) => `${w} at ${s.join(', ')}`).join('; ');
}

const WHERE_WORD = { 'hidden centre': 'hidden centres', 'own half turn': 'centres of the group\'s own half turns', elsewhere: 'elsewhere, not pinned' };
function pinnedCell(sig) {
  if (sig === '2222') return cell('at the order-2 cone points (4 lines at d)');
  const e = ok(sig);
  if (!e.length) return cell('nothing in sight', 'todo');
  const kinds = new Map();
  for (const p of e) for (const [w, m] of Object.entries(p.multi)) {
    const word = w.startsWith('cone') ? `order-${w.slice(5)} cone points` : w === 'cusp' ? 'cusps' : WHERE_WORD[w];
    const k = kinds.get(word) || { states: [], most: 0 };
    k.states.push(SEED_NAME[p.seed]);
    k.most = Math.max(k.most, ...Object.keys(m.lines).map(Number));
    kinds.set(word, k);
  }
  if (!kinds.size) return cell('none');
  const at = (k) => (oneShape(sig) ? '' : k.states.length === e.length ? '; d, s1, s2' : '; ' + k.states.join(', '));
  return cell([...kinds.entries()].map(([w, k]) => `${w} (${k.most} lines${at(k)})`).join('; '));
}

function sealsCell(sig) {
  if (sig === '2222') return cell('4 of 4: every line passes through cone points');
  const d = engine[sig][0];
  if (d.error) return cell('nothing in sight', 'todo');
  if (d.loose) { const through = d.classes.filter((c) => c.throughPoints).length; return cell(`0 (${through} loose through cone points)`); }
  return cell(d.seals ? `${d.seals} of ${d.inSight}` : '0');
}

function mirrorsCell(sig) {
  if (sig === '2222') return cell('0', 'n');
  const d = engine[sig][0];
  if (d.error) return cell('0', 'n');
  return cell(String(d.mirrors), 'n');
}

function leastXCell(sig) {
  if (sig === '2222') return cell('2 (neighbours cross twice)');
  const e = ok(sig);
  if (!e.length) return cell('nothing in sight', 'todo');
  if (e[0].loose) {
    const xs = e[0].pairs.filter((p) => p.X > 0).map((p) => p.X);
    return cell(xs.length ? `loose: ${Math.min(...xs)}${oneShape(sig) ? ', one shape' : ''}` : 'no two cross');
  }
  if (e.every((p) => p.leastX === null)) return cell('no two cross');
  return cell(grouped(sig, e, (p) => (p.leastX === null ? 'no two cross' : String(p.leastX))));
}

// interlacing: each cell a word first (yes, no, laid, fails, clean, ...), then the numbers
const jumpWord = (j) => (j ? (j.at ? `jumps at ${j.at} of ${j.of} steps` : 'no jump') : '');

function pileCell(sig) {
  if (sig === '2222') return cell('yes');
  const d = engine[sig][0];
  if (d.error) return cell('nothing to pile');
  let text = `yes: ${plural(d.layers, 'layer')}${d.fusedPairs ? `, ${plural(d.fusedPairs, 'pair')} in one fill` : ''}`;
  const j = jumpsOf('pile', sig);
  if (j) text += ` · ${jumpWord(j)}`;
  // (figures/five-pile.json: the five-feature figures' generic state of 33333, beside d, s1, s2)
  if (sig === '33333' && fiveInconsistent(fivePile, 'pile') === 0) text += ' · at another generic state: no inconsistent triple';
  return cell(text);
}

function tiersCell(sig) {
  if (sig === '2222') return cell(NOT);
  const e = ok(sig);
  if (!e.length) return cell('nothing in sight');
  const within = e.reduce((s, p) => s + ((p.rules.tiers && p.rules.tiers.within) || 0), 0);
  const sw = sweepOf('tiers', sig), j = jumpsOf('tiers', sig);
  const desc = e.map((p) => p.tiersDescend);
  const none = e.every((p) => !p.tiers.length);
  const off = e.filter((p) => p.tiersDescend === false).map((p) => SEED_NAME[p.seed]);
  const onOrb = none ? 'no tier crosses itself' : off.length ? `not on the orbifold${oneShape(sig) || off.length === e.length ? '' : ` at ${off.join(', ')}`}` : desc.every((x) => x === true) ? 'on the orbifold' : 'on the orbifold: not decided';
  const failing = sw ? sw.failing : within;
  if (failing) return cell(`fails${sw ? ` at ${failing} of ${sw.applies} states` : ` (${plural(within, 'triple')})`}`);
  const laid = `laid${sw ? ` (${sw.applies} states)` : ''}`;
  // (figures/five-tiers.json: the five-feature figures' generic state of 33333)
  const five = sig === '33333' && fiveInconsistent(fiveTiers, 'tiers2') === 0 ? ' · at another generic state: no inconsistent triple' : '';
  return cell(`${laid} · ${onOrb}${j ? ' · ' + jumpWord(j) : ''}${five}`);
}

function twoCell(sig) {
  // (flat 2222: data/facts/flat2222.json flat2222-square, the two shortest classes laid half way between at the square
  // shape, which is the default's; the page's own lines, through the cone points, were not read)
  if (sig === '2222') return cell(`half way between, at the square shape of the default: yes, the plain weave; through the cone points: ${NOT}`);
  const e = oneShape(sig) ? ok(sig).slice(0, 1) : ok(sig);
  if (!e.length) return cell('nothing in sight');
  const sh = e.map((p) => p.shortestPair).filter(Boolean);
  if (!sh.length) return cell('no two cross');
  const all = e.flatMap((p) => p.pairs.filter((q) => q.X > 0));
  const good = all.filter((q) => q.descends === true);
  const xs = [...new Set(sh.map((q) => q.X))].sort((a, b) => a - b).join(', ');
  const times = xs === '1' ? 'once' : xs === '2' ? 'twice' : `${xs} times`;
  const who = e[0].loose ? 'the two loose classes' : 'the shortest two';
  const of = all.length === 1 ? (good.length ? 'the one pair descends' : 'the one pair does not descend') : `${good.length} of ${all.length} pairs descend`;
  // (333∗: research/sidedness-hyperbolic/census.md D)
  if (sig === '333*') return cell(`yes, not by descent: ${who} cross ${times}; ${of}; the shadow is not connected (the research's census)`);
  const word = sh.every((q) => q.descends === true) ? 'yes' : sh.every((q) => q.descends === false) ? 'no' : `at ${e.filter((p) => p.shortestPair && p.shortestPair.descends).map((p) => SEED_NAME[p.seed]).join(', ')}`;
  return cell(`${word}: ${who} cross ${times}; ${of}`);
}

function cycleCell(sig) {
  const f = featuresOf(sig);
  if (sig === '2222') return cell(`through the cone points: no, three lines at each (tetrahedral shape); half way between: yes, the kagome weave, ${T('\\rho \\ge ' + flat2222.panels['flat2222-kagome'].rho.least.toFixed(2))}`);
  if (sig === '33333') {
    const seen = fiveFail.seeds.filter((x) => x.leastRho !== null && x.leastRho !== undefined), s = seen.map((x) => x.leastRho);
    return cell(`n/a; the five-feature cycle: a triangle smaller than its bands at ${seen.length} of ${fiveFail.seeds.length} states (least ${T('\\rho')} ${Math.min(...s)} to ${Math.max(...s)})`);
  }
  // (figures/five-fail.json twoTwoTwoTwoTwo: the generic states 1 to 8 of 22222)
  if (sig === '22222') return cell(`n/a; the five-feature cycle: no triangle smaller than its bands at any of ${fiveFail.twoTwoTwoTwoTwo.seeds.length} generic states (${T('\\rho \\ge 4')})`);
  if (sig === '222222') return cell(`n/a; six features: ${NOT}`);
  if (!(f.points === 4 && onlyPoints(f))) return cell('n/a');
  const c = censusF.pageList[sig];
  if (!c) return cell(NOT);
  const of = censusF.grid.statesEach;
  if (c.least.page === 0) return cell(`no: three lines through one point at ${c.overlapStates.page} of ${of} states`);
  if (c.overlapStates.page > 0) return cell(`crowded: overlaps at ${c.overlapStates.page} of ${of} states; least ${T('\\rho = ' + c.least.pageReady)}`);
  return cell(`clean: least ${T('\\rho = ' + c.least.pageReady)} (${of} states)`);
}

function directionCell(sig) {
  if (sig === '2222') return cell(NOT);
  const e = ok(sig);
  if (!e.length) return cell('nothing in sight');
  const turned = e.some((p) => !p.orientable) ? ' · turned over by reflections' : '';
  const sw = sweepOf('direction', sig);
  if (sw && sw.applies) {
    const share = sw.undefShare ? `; ${Math.round(sw.undefShare * 100)}% of crossings left to the pile` : '';
    return cell(sw.failing ? `fails at ${sw.failing} of ${sw.applies} states${share}${turned}` : `laid at all ${sw.applies} states${share}${turned}`);
  }
  const ap = e.filter((p) => p.rules.direction && p.rules.direction.applies);
  if (!ap.length) return cell('n/a: fewer than two two-sided classes');
  // (33∗23: the rule applies, but no two bands cross, so there is nothing to lay)
  if (e.every((p) => p.crossings === 0)) return cell(grouped(sig, e, () => 'no crossing'));
  const within = ap.reduce((s, p) => s + p.rules.direction.within, 0);
  const fell = ap.reduce((s, p) => s + p.rules.direction.fellBack, 0), all = ap.reduce((s, p) => s + p.rules.direction.crossings, 0);
  const share = fell ? `; ${Math.round((100 * fell) / all)}% of crossings left to the pile` : '';
  const names = (ps) => ps.map((p) => SEED_NAME[p.seed]).join(', ');
  const fails = ap.filter((p) => p.rules.direction.within), laid = ap.filter((p) => !p.rules.direction.within);
  return cell(within ? `fails at ${names(fails)} (${plural(within, 'triple')})${laid.length ? `; laid at ${names(laid)}` : ''}${turned}` : `laid at ${names(ap)}${share}${turned}`);
}

function allCell(sig) {
  // (flat 2222: data/facts/today.json, the page's lines through the cone points at the default, four at each; and
  // data/facts/flat2222.json flat2222-kagome, the three shortest classes laid half way between at the tetrahedral shape,
  // whose cyclic weave is the alternating one; the page's own window was not laid half way between)
  if (sig === '2222') return cell('through the cone points: undefined; half way between, at the tetrahedral shape (the three shortest classes, the kagome weave): yes');
  const e = ok(sig);
  if (!e.length) return cell('nothing in sight');
  // (undefined where three lines or more meet: the placement table gives how many)
  const word = (p) => (p.crossings === 0 ? 'no crossing' : !p.generalPosition ? 'undefined' : p.family.descends === true ? 'yes' : p.family.descends === false ? 'no' : 'not decided');
  let text = grouped(sig, e, word);
  const sw = sweepOf('alternating', sig), j = jumpsOf('alternating', sig);
  if (sw && sw.failing) text += ` · overlaps at ${sw.failing} of ${sw.applies} states`;
  if (j) text += ` · ${jumpWord(j)}`;
  return cell(text);
}

const ALT_TEXT = { A: 'yes', B2: 'only with a strand through each order-2 cone point that turns over', B4: 'only with two strands crossing at each order-4 cone point that turns over', O: 'only with open strands', N: 'never' };
function charactersCell(sig) {
  if (EXTRA.includes(sig)) {
    const c = extraChars.by[sig];
    if (!c) return cell(NOT);
    const notes = c.trivial_notes && c.trivial_notes.length ? `, ${c.trivial_notes.join('; ').replace(/^side i–i of mirror \*i$/, 'the mirror a strand')}` : '';
    return cell(`${ALT_TEXT[c.trivial_alt] || c.trivial_alt}${notes}; rank ${c.r}`);
  }
  const c = charsOf(sig);
  if (!c) return cell(NOT);
  return cell(`${c.trivial_text}; rank ${c.r}`);
}

function typesCell(sig) {
  const f = featuresOf(sig), P = onlyPoints(f) ? partings(f.points) : null;
  const head = P ? `${P} possible${P > 8 ? ', over 8' : ''}; ` : '';
  if (sig === '2222') { const t = todayOf('2222'); return cell(`${head}${t.types} in sight, ${plural(t.colours, 'colour')}`); }
  const d = engine[sig][0];
  if (d.error) return cell(`${head}none in sight`);
  const t = LIST23.includes(sig) ? todayOf(sig) : null;
  const types = t ? t.types : d.kinds, colours = t ? t.colours : d.colours;
  const shared = d.hueShared.length ? `; ${plural(d.hueShared.length, 'hue')} shared` : '';
  // (bands through g handles are typed by the waists they cross: 2^g - 1 sets, the colour table's C1)
  const through = f.handles ? `; through the handle${f.handles > 1 ? 's' : ''}: ${plural(2 ** f.handles - 1, 'set')} of waists` : '';
  return cell(`${head}${types} in sight, ${plural(colours, 'colour')}${shared}${through}`);
}

const PLACEMENT_COLS = [
  ['features', DOTS3('points', 'handles', 'mirrors'), featuresCell],
  ['hidden', 'hidden symmetry', hiddenCell],
  ['simple', 'simple classes in sight (d)', simpleCell],
  ['gp', 'general position, d · s1 · s2 (most lines through a point)', gpCell],
  ['pinned', 'where three lines or more meet', pinnedCell],
  ['seals', 'seals (d)', sealsCell],
  ['mirrors', 'mirror classes (d)', mirrorsCell],
  ['leastX', 'least crossing number of two classes', leastXCell],
];
const INTERLACING_COLS = [
  ['pile', 'pile (the page\'s)', pileCell],
  ['tiers', 'tiers of two', tiersCell],
  ['two', 'two classes alternating', twoCell],
  ['cycle', 'three colours in a cycle', cycleCell],
  ['direction', 'by direction', directionCell],
  ['all', 'everything in sight alternating', allCell],
  ['characters', 'any alternating weave on the orbifold', charactersCell],
  ['types', 'types against the 8 hues', typesCell],
];

// ---------------------------------------------------------------------------------------------------------------
// the rows as avail.json holds them, and their marks

const strip = (s) => s.replace(/\\\(|\\\)|[\u0001\u0002]/g, '');
const rowsOut = ROWS.map((sig) => ({
  sig, text: show(sig), chip: isChip(sig), inAudit: LIST23.includes(sig), features: featuresOf(sig),
  placement: Object.fromEntries(PLACEMENT_COLS.map(([k, , f]) => [k, strip(f(sig).text)])),
  interlacing: Object.fromEntries(INTERLACING_COLS.map(([k, , f]) => [k, strip(f(sig).text)])),
  hidden: EXTRA.includes(sig) ? null : hiddenOf(sig),
  characters: EXTRA.includes(sig) ? extraChars.by[sig] || null : (() => { const c = charsOf(sig); return c ? { r: c.r, trivial_alt: c.trivial_alt, trivial_text: c.trivial_text, types_by_status: c.types_by_status } : null; })(),
  census: censusF.pageList[sig] || null,
  sweep: Object.fromEntries(Object.keys(rulesF.rules).filter((r) => sweepOf(r, sig)).map((r) => { const b = sweepOf(r, sig); return [r, { applies: b.applies, undefShare: r4(b.undefShare), least: b.least, failing: b.failing, jumps: jumpsOf(r, sig) }]; })),
  states: engine[sig],
}));
// the overview's marks of each row (tools/avail-marks.mjs), read on the row as avail.json will hold it (a JSON round
// trip), so that tools/avail-overview.mjs, which reads avail.json, finds the same; a row the rules cannot mark stops here
const DETAIL = new Map(OVERVIEW.filter((c) => c.detail).map((c) => [c.detail, c.key]));
for (const [field, key] of DETAIL) {
  const [table, k] = field.split('.');
  if (!(table === 'placement' ? PLACEMENT_COLS : INTERLACING_COLS).some(([x]) => x === k)) throw new Error(`the overview's ${key} summarises ${field}, a column the tables do not have`);
}
let marksBySig;
try {
  marksBySig = Object.fromEntries(rowsOut.map((r) => [r.sig, marksOf(JSON.parse(JSON.stringify(r)))]));
} catch (err) {
  if (!(err instanceof Stop)) throw err;
  console.error(`availability: STOP: ${err.message}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------------------------------------------
// the tables

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** a cell's or a head's words as HTML: escaped, its orbifold symbols (SYM) bold, and a no-break space before each " · "
 * so that a dot may end a line but never start one (the words as avail.json holds them keep plain spaces) */
const cellHtml = (s) => esc(s).replace(/\u0001/g, '<b>').replace(/\u0002/g, '</b>').replace(/ · /g, '\u00a0· ');
const MARK = '<span class="chip-mark">◆</span>';   // styled by page.css (.chip-mark), as in the overview
const href = (sig) => `../fenchel-nielsen-cut.html#k=${sig}&amp;print=weave`;
const rowHead = (sig) => `<th scope="row"><a href="${href(sig)}"><b>${esc(show(sig))}</b></a>${isChip(sig) ? MARK : ''}</th>`;
/** A cell's class: where a column of the overview summarises the cell, the overview's mark as its dot; else the
 * cell's own ("n", "todo"), never a dot. */
function classOf(sig, field, c) {
  const key = DETAIL.get(field);
  if (key) return DOT[marksBySig[sig][key].m];
  if (c.cls && c.cls !== 'n' && c.cls !== 'todo') throw new Error(`${sig} ${field}: the class "${c.cls}" on a cell the overview does not summarise`);
  return c.cls;
}
function tableHtml(name, caption, cols, table) {
  const head = `<thead><tr><th scope="col">surface</th>${cols.map(([, h]) => `<th scope="col">${cellHtml(h)}</th>`).join('')}</tr></thead>`;
  const fam = (t) => `<tr class="family"><th colspan="${cols.length + 1}">${esc(t)}</th></tr>`;
  const body = [];
  for (const sig of ROWS) {
    if (sig === LIST23[0]) body.push(fam('The 23 surfaces of the audit'));
    if (sig === EXTRA[0]) body.push(fam('Chips of the page not among the 23'));
    body.push(`<tr>${rowHead(sig)}${cols.map(([k, , f]) => { const c = f(sig), cls = classOf(sig, `${table}.${k}`, c); return `<td${cls ? ` class="${cls}"` : ''}>${cellHtml(c.text)}</td>`; }).join('')}</tr>`);
  }
  return `<table class="grid avail" id="${name}">\n  <caption>${caption}</caption>\n  ${head}\n  <tbody>\n    ${body.join('\n    ')}\n  </tbody>\n</table>\n`;
}

const capPlacement = `What each group allows for <b>placement</b>: the page's Weave (its window, widths and 541 px pane at <code>80d2ecee</code>) at the default state (d) and at the generic states 1 and 2 (s1, s2). ◆: a chip of the page. Computed by <code>tools/availability.mjs</code> from the page's modules through <code>lib/</code>, except where the legend below names another source.`;
const capInterlacing = `What each group allows for <b>interlacing</b>: whether a rule can be laid with no three bands in a contradiction (clearance ${T('\\rho \\le 1')}), whether the result is a picture on the orbifold, and what happens under the sliders. Same states and marks as the placement table; sources in the legend below.`;

const placementHtml = tableHtml('avail-placement', capPlacement, PLACEMENT_COLS, 'placement');
const interlacingHtml = tableHtml('avail-interlacing', capInterlacing, INTERLACING_COLS, 'interlacing');

// (surface names in running text are bold)
const sweepList = SWEPT.filter((s) => ROWS.includes(s)).map((s) => `<b>${esc(show(s))}</b>`).join(', ');
const allPairs = ROWS.flatMap((sig) => ok(sig).flatMap((p) => p.pairs));
const lineChecked = allPairs.filter((q) => q.period !== null), lineAgree = lineChecked.filter((q) => q.period === q.X);
const CHECK_LINE = `${lineAgree.length} of ${lineChecked.length} pairs agree`;
const once = allPairs.filter((q) => !q.loose && q.X === 1), onceDesc = once.filter((q) => q.descends === true);
const CHECK_ONCE = `${onceDesc.length} of the ${once.length} pairs here that cross once descend`;
const legendHtml = `<div class="avail-legend note">
<p><b>Marks.</b> ◆ after a surface: a chip of the page (20 chips: 16 of the 23 surfaces, and the four rows at the foot). In the placement table's general position and in every column of the interlacing table, the dot is the overview's mark for the surface, by the overview's own rule: filled, yes at every state checked; half filled, in part (at some states only, or laid but no picture on the orbifold, or crowded, or hues shared between types); open, no, at none of the states checked; grey italic, does not apply or not computed. The other columns give counts and places, with no dot; grey italic there: not computed, or nothing in sight. d: the default state; s1, s2: the generic states 1 and 2 (<code>lib/engine.mjs generic</code>: cut into pants, every Length times a factor in [0.75, 1.25], every Twist set in [−0.35, 0.35]). <b>237</b> and <b>23∞</b> have one shape. A crossing number counts the points where two classes cross on the orbifold.</p>
<p><b>Placement.</b> <i>Features</i>: ${DOTS3('points', 'handles', 'mirrors')}, from the signature. <i>Hidden symmetry</i>: <code>data/facts/hidden.json</code> (a larger group and its index; "at d": the index at the default state, where it is larger). For the four other chips only what <code>hiddenCentres</code> gives: a half turn about a crossing that keeps the lines within 1.5 of it and is no motion of the group, kept here only where it also carries every line within ${T('6.5 - |c|')} of its centre ${T('c')} to a line of the same length (the same state listed out to ${T('R = 6.6')}); a hidden centre need not lie on a crossing, so finding none is no answer. On <b>23∗∗</b>, "computed": half turns of that kind found at d, which <code>hidden.json</code> does not list.</p>
<p><i>Simple classes</i>, <i>seals</i> (classes whose lines pass through cone points) and <i>mirror classes</i>: the classes the page shows at d. <i>General position</i>: at most two lines through a point within ${T('R = 4.3')}. <i>Where three lines or more meet</i>: every such point within 2.7 of the middle is located: at a cone point, at a hidden centre (borne out as above) or at the centre of one of the group's own half turns. Such a point is pinned, since a third line passes through a half turn's centre at every shape or at none (<code>results/dynamics.md</code>); one elsewhere moves away under the sliders.</p>
<p><i>Least crossing number</i>: over the pairs of simple classes in sight that cross, the orbits of their crossing points under the group: each point brought as near the middle as the group's motions take it, then sorted by <code>orbitsOf</code>, with the motions of the same state listed out to ${T('R = 5.4')} to ${T('6.6')} where the orbifold reaches beyond the sorting's reach. Checked along one line over one period where only translations keep it: ${CHECK_LINE}. Flat <b>2222</b>: <code>data/facts/today.json</code>, <code>data/facts/flat2222.json</code> and <code>results/placement.md</code>, at the page's two placements of its lines (<code>weave.js</code>): through the cone points, its default, and half way between them. There classes of slopes ${T('p/q')} and ${T('r/s')} cross ${T('2D')} times, ${T('D = |ps - qr|')} (<a href="#placement-thm-octahedral">placement</a>), so neighbours, ${T('D = 1')}, cross twice, the least. <code>lib/</code> has no decoder of the page's flat states, so s1 and s2 are ${NOT} there.</p>
<p><b>Interlacing.</b> <i>Pile</i>: the page's, one layer a colour (<code>sceneOf</code> pile); <i>in one fill</i>: pairs of crossing classes in one layer, whose bands run into one fill where they cross. <i>Laid</i>: no inconsistent triple with ${T('\\rho \\le 1')} (exact clearance, <code>contradictionsOf</code>): over the ${SWEEP_STATES} states of <code>data/facts/rules.json</code> on ${sweepList}, elsewhere at d, s1 and s2 here; on <b>33333</b> the pile and tiers also at another generic state, the five-feature figures' (<code>figures/five-pile.json</code>, <code>figures/five-tiers.json</code>). <i>On the orbifold</i>: the alternation descends, ${T('\\varepsilon = \\det\\cdot\\kappa = +1')} on every generator of the group (<code>actionOf</code>); a pile and the cycle always do, a rule by direction is turned over by every reflection. <i>Jumps</i>: steps of the sliders' grid at which a crossing changes its top band, from every cause.</p>
<p><i>Two classes alternating</i>: yes or no, whether the alternation of the two shortest classes that cross descends (<code>pairOf</code>; on <b>237</b> and <b>23∞</b> the two loose classes); then how often they cross, and how many of the crossing pairs in sight descend. A no is half filled: the pair is laid, with no inconsistent triple, but is no picture on the orbifold. Two simple classes that cross once never descend (<code>results/sidedness-hyperbolic.md</code>): ${CHECK_ONCE}. On <b>333∗</b> the shadow is not connected, so a weave lies on the orbifold though ${T('\\varepsilon \\not\\equiv 1')} (the research's census: <code>research/sidedness-hyperbolic/census.md</code>, part D). Flat <b>2222</b>: the two shortest classes laid half way between at the square shape, the default's, where they make the plain weave (<code>data/facts/flat2222.json</code>). <i>Three colours in a cycle</i>: the census of the cyclic rule, <code>data/facts/census.json</code> (exact clearance over the whole orbifold, 61 × 51 states); clean: no overlap at the page's widths; crowded: overlaps at a few states; no: three lines through one point (${T('\\rho = 0')}); n/a off spheres with four point features. On <b>33333</b> and <b>22222</b>, the cycle of five features of <code>figures/five-fail.json</code> (of two types sharing a feature, the one turning anticlockwise round it on top), under which every triangle of types ${T('\\{ij, jk, ki\\}')} is a cycle; on <b>222222</b>, ${NOT}.</p>
<p><i>By direction</i>: at a crossing of two two-sided classes (separating, no point feature on their lines) the band leaving the other's P-side on top (<code>direction(+1)</code>); the other crossings are left to the pile; "no crossing": the rule applies, but no two bands cross at d, s1 or s2. <i>Everything in sight alternating</i>: undefined where three lines meet, else whether it descends; overlaps and jumps from <code>data/facts/rules.json</code>. Flat <b>2222</b>: through the cone points at the default; half way between at the tetrahedral shape, where the three shortest classes make the kagome weave (<code>data/facts/today.json</code>, <code>data/facts/flat2222.json</code>). <i>Any alternating weave on the orbifold</i>: whether some alternating weave has ${T('\\varepsilon \\equiv 1')}, by the sidedness characters (<code>data/facts/characters.json</code>; for the four other chips <code>research/characters/make_tables.py</code>, run by this tool); rank: ${T('r')}, with ${T('2^r')} characters. <i>Types</i>: on spheres with point features only, the ways of parting ${T('n')} of them two or more a side, ${T('2^{n-1}-n-1')}, against the page's 8 hues; then the types in sight at d and the colours they take (<code>data/facts/today.json</code>; <code>sceneOf</code> for the four other chips); a hue shared: one colour of the page on two types or more. Through ${T('g')} handles, the ${T('2^g-1')} sets of waists a band can cross, which the page colours apart (the colour table's C1). On the other surfaces, the kinds of class the page colours apart in sight at d, by the colour table's C3 and C7, so that C1 does not apply.</p>
<p><b>Where the sources disagree</b>: the paragraph after this legend.</p>
</div>
`;

// ---------------------------------------------------------------------------------------------------------------
// the facts file

const sources = {
  surface: 'the 23: SPEC section 3 (the audit\'s list); the chips: standalone/fenchel-nielsen/src/page.template.html at 80d2ecee',
  features: 'the signature (points, handles, mirrors and their corners, funnels)',
  hidden: 'data/facts/hidden.json (surfaces, default_states) for the 23; for the four other chips lib/engine.mjs hiddenCentres (r 1.5, lengths matched) at the crossings at d, s1 and s2, one centre of each orbit then tested with geometry.mjs halfTurnKeeps on the same state listed out to R 6.6 (tools/availability.mjs verifyCentre)',
  simple: 'lib/engine.mjs sceneOf (window, page widths, pane 541) at seed 0; flat 2222: data/facts/today.json',
  gp: 'lib/geometry.mjs crossingsOf + verticesOf on sceneOf\'s lines within R = 4.3, seeds 0, 1, 2; flat 2222: data/facts/today.json',
  pinned: 'verticesOf multi, located by tools/availability.mjs whereOf (cone points; geometry.mjs halfTurnKeeps, engine.mjs isMotion; a hidden centre borne out by verifyCentre at R 6.6); pinning: RES results/dynamics.md; flat 2222: data/facts/today.json',
  seals: 'sceneOf class.on at seed 0; flat 2222: results/placement.md (b3), data/facts/flat2222.json',
  mirrors: 'sceneOf class.mirror at seed 0',
  leastX: 'orbits of crossing points per pair of simple classes, seeds 0, 1, 2: each point brought nearest the middle by geometry.mjs motionsOf\'s motions, then geometry.mjs orbitsOf (tools/availability.mjs sortOut; the state listed out to R 5.4 to 6.6 where needed), checked by periodCount; flat 2222: RES results/placement.md (b3) and data/facts/flat2222.json (onThePillow)',
  pile: 'sceneOf pile (layers), crossings of classes of one layer; jumps: data/facts/rules.json rules.pile.jumps; 33333: figures/five-pile.json',
  tiers: 'lib/rules.mjs tiers(2) + contradictionsOf at seeds 0-2 and descent of each tier that crosses itself (actionOf); data/facts/rules.json rules.tiers (bySurface, jumps); 33333: figures/five-tiers.json',
  two: 'lib/rules.mjs pairOf and every pair of classes in sight that cross, seeds 0-2: orbitsOf and descent (actionOf); results/sidedness-hyperbolic.md; research/sidedness-hyperbolic/census.md D (333*); flat 2222: data/facts/flat2222.json (square)',
  cycle: 'data/facts/census.json pageList for the five spheres with four point features; figures/five-fail.json (seeds, twoTwoTwoTwoTwo) for 33333 and 22222; data/facts/flat2222.json for 2222',
  direction: 'data/facts/rules.json rules.direction where swept; else lib/rules.mjs direction(+1) + contradictionsOf at seeds 0-2',
  all: 'general position and descent of all lines in sight (actionOf), seeds 0-2; data/facts/rules.json rules.alternating (failing states, jumps); flat 2222: data/facts/today.json, data/facts/flat2222.json',
  characters: 'data/facts/characters.json (trivial_alt, trivial_text, r) for the 23; research/characters/make_tables.py surface() (orbichar.py), run by this tool, for the four other chips',
  types: 'the formula 2^(n-1) - n - 1; data/facts/today.json (types, colours) for the 23 at d; sceneOf for the four other chips; hues carrying two types: sceneOf at d',
};
const out = {
  what: 'what is available for which group: placement and interlacing, one row for each of the 23 surfaces of the audit and the four chips of the page beside them (SPEC section 8, availability)',
  tool: 'tools/availability.mjs',
  page: 'standalone/fenchel-nielsen at 80d2ecee, through lib/ (sceneOf window, page widths, pane 541 px, R 4.3)',
  seeds: { d: 'seed 0: the default state cut into pants', s1: 'generic seed 1', s2: 'generic seed 2' },
  rows23: LIST23, chips: CHIPS, extraChips: EXTRA,
  sources,
  checks: {
    pairs: allPairs.length,
    pairsCheckedAlongALine: allPairs.filter((q) => q.period !== null).length,
    pairsAgreeingAlongALine: allPairs.filter((q) => q.period !== null && q.period === q.X).length,
    pairsStableUnderReach: allPairs.filter((q) => q.stable).length,
    crossOnceAndDescend: allPairs.filter((q) => !q.loose && q.X === 1 && q.descends === true).length,
    crossOnce: allPairs.filter((q) => !q.loose && q.X === 1).length,
    looseCrossOnceAndDescend: allPairs.filter((q) => q.loose && q.X === 1 && q.descends === true).length,
    unreducedPoints: ROWS.reduce((s, sig) => s + ok(sig).reduce((t, p) => t + p.unreduced, 0), 0),
    pairsUndecided: allPairs.filter((q) => q.descends === null).length,
    extraCharacters: extraChars.ok ? 'computed' : extraChars.why,
    hiddenAtCrossings: hiddenNotes,
    hiddenCentresLocalOnly: localOnly,
  },
  disagreements,
  rows: rowsOut,
  seconds: Math.round((Date.now() - T0) / 100) / 10,
};
// (one line a row: the states' pairs and classes run long)
fs.writeFileSync(path.join(ROOT, 'data/facts/avail.json'), JSON.stringify({ ...out, rows: '__ROWS__' }, null, 1).replace('"__ROWS__"', () => '[\n  ' + out.rows.map((r) => JSON.stringify(r)).join(',\n  ') + '\n ]') + '\n');
fs.writeFileSync(path.join(ROOT, 'data/tables/avail-placement.html'), placementHtml);
fs.writeFileSync(path.join(ROOT, 'data/tables/avail-interlacing.html'), interlacingHtml);
fs.writeFileSync(path.join(ROOT, 'data/tables/avail-legend.html'), legendHtml);
log(`wrote data/facts/avail.json (${(fs.statSync(path.join(ROOT, 'data/facts/avail.json')).size / 1024).toFixed(0)} KB) and three tables; checks`, JSON.stringify({ ...out.checks, hiddenAtCrossings: undefined }));
