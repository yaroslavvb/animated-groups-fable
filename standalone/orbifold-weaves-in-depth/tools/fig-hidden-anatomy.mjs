#!/usr/bin/env node
// tools/fig-hidden-anatomy.mjs — the panels of SPEC section 8 "fig-hidden-anatomy": spheres with four point features.
//
//   node tools/fig-hidden-anatomy.mjs [--out DIR] [--only a,b,...]
//        writes DIR/<panel>.svg and DIR/<panel>.json for each panel (DIR defaults to the study's figures/); about 5 s
//
// Panels (every one through lib/: engine.mjs sceneOf, rules.mjs, draw.mjs panel; the gap 1.3; cone dots as the page)
//   anatomy-pile, anatomy-cycle, anatomy-direction, anatomy-binder
//        3333 at generic seed 1, one class of each type (sceneOf classes 'shortestPerType'), the page's view of that
//        state: the same three bands under the page's pile, cycle(+1), direction(+1) and clothAndBinder(2, top, +1),
//        all four at one half-width (the least of their 'auto' widths: 0.11). The binder is purple (PS|QR), the pile's
//        lowest colour, so that the four pictures differ at a glance; PQRS Weaves' Plain Cloth makes PQ|RS (blue) the
//        binder, as clothAndBinder(0) would (the facts say so).
//   hidden-3333        the same three classes, piled as the page piles them; every crossing near the middle ringed as a
//                      hidden centre (the half-turn test below), P Q R S named
//   hidden-3333-four   the four shortest classes (the fourth a second class of the third one's type), piled; every
//                      hidden centre ringed, and the points where three lines meet marked by a second, wider ring;
//                      no names (SPEC section 5: names only where the caption needs them, and its captions do not)
//   hidden-3344        3344 at seed 1, one class of each type, piled: only two of the six crossings of a fundamental
//                      domain are hidden centres
//   hidden-2233        2233 at seed 1, one class of each type, piled, the picture slid to put the point where the seal
//                      and the two closed classes cross in the middle; the hidden centres ringed
//   direction-3333-p   3333 at seed 1 under direction(+1), slid to put a cyclic empty triangle in the middle, P named,
//                      every cyclic triangle tinted under the bands; half-width 0.085, the least SPEC allows, since at
//                      0.11 the bands cover the triangle (inradius about 0.19 against a drawn reach of 0.16)
//   binder-2233        2233 as in hidden-2233, cloth and binder with the seal (type PQ|RS) the binder on top; the
//                      points where three lines meet ringed; no names (its captions do not need them)
//   uniform-3333       k=3333&p=01a.a23&c=2.85668_0.25_0, the three shortest classes alone (one of each type, one
//                      length), cycle(+1), slid to put a cone point in the middle: the uniform tiling 3.9.3.9
//
// Facts (DIR/<panel>.json: SPEC section 3's keys, and per panel):
//   defects (alternation defects along the lines, rules.mjs defectsOf), unresolved, leastRho (the least clearance of
//   an inconsistent triple at the drawn width, null if none; and of any three pairwise crossing bands), the over and
//   under along every band near the middle, the multiple points and their orbits per fundamental domain (geometry.mjs
//   orbitsOf, counted among the points within 1.5, 1.7 and 1.9 of the middle: equal counts say every orbit is met;
//   the empty triangles by incentre within 1.9, 2.0 and 2.1, as the one opposite a cone point in the middle lies 1.86 out),
//   and for every ringed point THE HALF-TURN TEST, made here on a scene of the same state listed out to R 5.2 (so that
//   a centre 2.6 from the middle has every line and cone point within 2.45 of it tested): the half turn about the
//   point carries every listed line whose image comes within 5.05 of the middle onto a listed line of the same class,
//   and every listed cone point whose image comes within 5.05 onto a listed cone point of the same order (the letters
//   it exchanges are recorded), and it is no motion of the group (engine.mjs isMotion). The test also records which
//   classes pass through the centres of each half turn.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sceneOf, isMotion, nearestCopies } from '../lib/engine.mjs';
import { crossingsOf, verticesOf, orbitsOf, triplesOf, clearance, halfTurn, apply, side, unitPt, LineIndex, PointIndex, dist, mdot, mcross, footOf } from '../lib/geometry.mjs';
import { pile, cycle, direction, clothAndBinder, answersOf, consistent, contradictionsOf } from '../lib/rules.mjs';
import { panel, GAP, DISC_SHARE, SIZE, bytesOf } from '../lib/draw.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), STUDY = path.resolve(HERE, '..');
const args = process.argv.slice(2);
let OUT = path.join(STUDY, 'figures'), ONLY = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') OUT = path.resolve(args[++i]);
  else if (args[i] === '--only') ONLY = new Set(args[++i].split(','));
  else { console.error('unknown argument ' + args[i]); process.exit(1); }
}
fs.mkdirSync(OUT, { recursive: true });
const want = (name) => !ONLY || ONLY.has(name);

const Rpx = (DISC_SHARE * SIZE) / 2, CX = SIZE / 2, CY = SIZE / 2;
const r4 = (v) => (Number.isFinite(v) ? +v.toFixed(4) : null);
const RT = 5.2, DELTA = 0.15;   // the test scenes' radius, and the margin within it
const RING = 2.45;              // points are ringed out to this distance from the middle (a ring there is 1.7 units wide)
const TINT = '#ffd84d';

// ---------------------------------------------------------------------------------------------------------------
// the scenes: the drawing's (R 4.3) and the test's (R 5.2), of one state

function scenes(sigOrState, opts) {
  const S = sceneOf(sigOrState, opts), T = sceneOf(sigOrState, { ...opts, R: RT });
  if (S.address !== T.address) throw new Error('the two scenes differ: ' + S.address + ' / ' + T.address);
  // (one search, so one numbering of the classes: checked, since the test names classes by the drawing's k)
  for (const c of S.classes) { const d = T.classes.find((x) => x.k === c.k); if (!d || Math.abs(d.len - c.len) > 1e-9 || d.type !== c.type) throw new Error('the two scenes number their classes differently'); }
  return { S, T };
}

// ---------------------------------------------------------------------------------------------------------------
// geometry

/** The half turn about c, tested on the whole test scene T (head comment). */
function halfTurnTest(T, c) {
  const H = halfTurn(c), shIn = Math.sinh(T.R - DELTA), zIn = Math.cosh(T.R - DELTA);
  if (!T._lidx) { T._lidx = new LineIndex(); T.lines.forEach((l, i) => T._lidx.add(l.n, i)); T._pidx = new PointIndex(); T.cones.forEach((q, i) => T._pidx.add(q.p, i)); }
  let lt = 0, lk = 0;
  const through = new Set();
  for (const l of T.lines) {
    const d = mdot(l.n, c);
    if (Math.abs(d) < 1e-7 * c[2]) { through.add(l.k); continue; }
    if (Math.abs(l.n[2]) > shIn) continue;
    const im = apply(H, l.n);
    if (Math.abs(im[2]) > shIn) continue;
    lt++;
    const j = T._lidx.find(im);
    if (j >= 0 && T.lines[j].k === l.k) lk++;
  }
  let ct = 0, ck = 0;
  const swap = new Map();
  for (const q of T.cones) {
    if (q.p[2] > zIn) continue;
    const im = apply(H, q.p);
    if (im[2] > zIn) continue;
    ct++;
    const hit = T._pidx.near(im, 1e-6);
    if (hit.length && T.cones[hit[0].id].order === q.order) { ck++; swap.set(q.letter, T.cones[hit[0].id].letter); }
  }
  // the letters exchanged, as cycles ('(PQ)(RS)'): read only when every letter was seen, and one way only
  const letters = [...new Set(T.cones.map((q) => q.letter))].sort();
  const whole = letters.every((a) => swap.has(a)) && [...swap].every(([a, b]) => swap.get(b) === a);
  let perm = '';
  if (whole) { const done = new Set(); for (const a of letters) { const b = swap.get(a); if (done.has(a) || a === b) { done.add(a); continue; } done.add(a); done.add(b); perm += `(${a}${b})`; } }
  return { keeps: lt > 0 && lk === lt && ck === ct, own: isMotion(T, H, c), lines: { tested: lt, kept: lk }, cones: { tested: ct, kept: ck }, perm: whole ? perm || 'identity' : 'not every letter seen', through: [...through].sort((a, b) => a - b) };
}

/** The vertices of the arrangement of the scene's lines within Rx: [{ p, lines (line indices), d }]. */
function verticesWithin(S, Rx) {
  return verticesOf(crossingsOf(S.lines, Rx)).V.map((v) => ({ p: v.p, lines: v.lines, d: Math.acosh(Math.max(1, v.p[2])) }));
}

/** Orbits of points under the group (geometry.mjs orbitsOf on the test scene: reach about 2.6), counted among the points within each of the radii. */
function orbitCounts(T, items, kindOf, radii = [1.5, 1.7, 1.9]) {
  const out = {};
  let reach = null;
  for (const r of radii) {
    const pts = items.filter((it) => it.p[2] <= Math.cosh(r));
    if (!pts.length) { out[r] = { orbits: 0, byKind: {} }; continue; }
    const O = orbitsOf(T, pts.map((it) => it.p));
    reach = r4(O.reach);
    const seen = new Set(), byKind = {};
    pts.forEach((it, i) => { const o = O.orbit[i]; if (seen.has(o)) return; seen.add(o); const k = kindOf(it); byKind[k] = (byKind[k] || 0) + 1; });
    out[r] = { orbits: O.count, byKind };
  }
  const counts = radii.map((r) => out[r].orbits);
  return { radii, counts, stable: counts.every((c) => c === counts[0]), orbits: counts[counts.length - 1], byKind: out[radii[radii.length - 1]].byKind, reach };
}

/** Every vertex within Rx tested as the centre of a hidden half turn (on the test scene). */
function testedVertices(S, T, Rx) {
  return verticesWithin(S, Rx).map((v) => ({ ...v, t: halfTurnTest(T, v.p) }));
}
const isHidden = (v) => v.t.keeps && !v.t.own;
/** The classes through a vertex, by colour ('blue × purple'; a class's k added when two classes share a colour). */
function classesAt(S, v) {
  return v.lines.map((i) => S.lines[i].k).sort((a, b) => a - b).map((k) => {
    const c = S.classes.find((x) => x.k === k);
    return c.colourName + (S.classes.filter((x) => x.colourName === c.colourName).length > 1 ? ` (k${k})` : '');
  }).join(' × ');
}

/** The facts of the ringed points and of the vertices per fundamental domain. */
function hiddenFacts(S, T, V, ringed) {
  const name = (k) => { const c = S.classes.find((x) => x.k === k); return c ? `${c.typeName || 'k' + k} ${c.colourName}` : 'k' + k; };
  const H = V.filter(isHidden), perms = {}, passes = {}, byClasses = {};
  for (const v of H) {
    perms[v.t.perm] = (perms[v.t.perm] || 0) + 1;
    const key = v.t.perm;
    passes[key] = passes[key] || {};
    for (const k of v.t.through) passes[key][name(k)] = (passes[key][name(k)] || 0) + 1;
  }
  for (const v of V) { const key = classesAt(S, v); byClasses[key] = byClasses[key] || { vertices: 0, hidden: 0 }; byClasses[key].vertices++; if (isHidden(v)) byClasses[key].hidden++; }
  const byLines = (list) => list.reduce((o, v) => { o[v.lines.length] = (o[v.lines.length] || 0) + 1; return o; }, {});
  // per fundamental domain: every vertex within 2 tested, its orbit counted
  const V2 = testedVertices(S, T, 2.0);
  const perDomain = orbitCounts(T, V2, (v) => `${classesAt(S, v)}${isHidden(v) ? ', hidden centre' : ''}`);
  return {
    hiddenCentres: {
      within: RING, vertices: V.length, verticesByLines: byLines(V), byClasses, ringed: ringed.length, hidden: H.length, hiddenByLines: byLines(H),
      notHidden: V.length - H.length, ownMotions: V.filter((v) => v.t.keeps && v.t.own).length,
      test: {
        what: `half turn about the point, on the same state listed out to R ${RT}: every listed line whose image comes within ${RT - DELTA} of the middle goes to a listed line of its class; every listed cone point whose image comes within ${RT - DELTA} to a listed cone point of its order; and it is no motion of the group (engine.mjs isMotion)`,
        linesTested: H.length ? [Math.min(...H.map((v) => v.t.lines.tested)), Math.max(...H.map((v) => v.t.lines.tested))] : null,
        conesTested: H.length ? [Math.min(...H.map((v) => v.t.cones.tested)), Math.max(...H.map((v) => v.t.cones.tested))] : null,
        allKept: H.every((v) => v.t.lines.kept === v.t.lines.tested && v.t.cones.kept === v.t.cones.tested),
        exchanges: perms,
        classesThroughTheCentresOf: passes,
        notHiddenFailBy: V.filter((v) => !isHidden(v)).slice(0, 8).map((v) => ({ d: r4(v.d), lines: v.lines.length, linesKept: `${v.t.lines.kept}/${v.t.lines.tested}`, conesKept: `${v.t.cones.kept}/${v.t.cones.tested}` })),
      },
      points: ringed.map((v) => [r4(v.d), v.lines.length, v.t.lines.tested, v.t.cones.tested, v.t.perm]),
      pointsKey: ['distance from the middle', 'lines through it', 'lines tested', 'cone points tested', 'cone points exchanged'],
    },
    perDomain,
  };
}

/** The triangular faces with every corner within Rf: three lines pairwise crossing, no other line through the inside; with the rule's answers (top) at their corners. */
function triangularFaces(S, X, top, Rf) {
  const N = S.lines.length, key = (i, j) => (i < j ? i * N + j : j * N + i), at = new Map();
  X.forEach((x, q) => at.set(key(x.i, x.j), q));
  const zf = Math.cosh(Rf), out = [];
  X.forEach((x, q) => {
    if (x.p[2] > zf) return;
    const a = x.i, b = x.j;
    for (let c = b + 1; c < N; c++) {
      const qac = at.get(key(a, c)), qbc = at.get(key(b, c));
      if (qac === undefined || qbc === undefined) continue;
      const P = [x.p, X[qac].p, X[qbc].p];
      if (P.some((p) => p[2] > zf)) continue;
      if (dist(P[0], P[1]) < 1e-9 || dist(P[0], P[2]) < 1e-9) continue; // three lines through one point
      let face = true;
      for (let l = 0; l < N && face; l++) {
        if (l === a || l === b || l === c) continue;
        const s = P.map((p) => side(S.lines[l].n, p));
        if (s.some((v) => v > 1e-9) && s.some((v) => v < -1e-9)) face = false;
      }
      if (!face) continue;
      const t = [top[q], top[qac], top[qbc]], fused = t.filter((v) => v < 0).length;
      const wins = [a, b, c].map((i) => t.filter((v) => v === i).length);
      const opp = { [a]: X[qbc].p, [b]: X[qac].p, [c]: x.p };
      const inside = S.cones.filter((cq) => [a, b, c].every((i) => side(S.lines[i].n, cq.p) * side(S.lines[i].n, opp[i]) > 0)).length;
      const q0 = clearance([a, b, c].map((i) => S.lines[i].n), [1, 1, 1]).q; // the incentre
      const onP = [a, b, c].map((i) => (S.lines[i].pSide ? (S.lines[i].pSide * side(S.lines[i].n, q0) > 0 ? 1 : 0) : null));
      out.push({ lines: [a, b, c], corners: P, mid: q0, cyclic: fused === 0 && wins.every((w) => w === 1), consistent: consistent(a, b, c, t[0], t[1], t[2]), inside, onPSide: onP.includes(null) ? null : onP.reduce((s, v) => s + v, 0), sides: [dist(P[0], P[1]), dist(P[0], P[2]), dist(P[1], P[2])] });
    }
  });
  return out;
}
/** The triangular faces with every corner within Rf, and their orbits counted by incentre among those within each of
 *  the radii (2.1 at most: within the test scenes' reach, and far enough that a view centred on a cone point meets the
 *  triangle opposite it, whose nearest copy lies 1.86 from P on the uniform panel). */
function facesFacts(S, T, lines, X, top, { Rf = 2.8, radii = [1.9, 2.0, 2.1] } = {}) {
  const F = triangularFaces({ ...S, lines }, X, top, Rf);
  const kind = (f) => `${f.cyclic ? 'cyclic' : 'acyclic'}, ${f.inside ? 'round a cone point' : 'empty'}${f.onPSide === null ? '' : `, on the P-side of ${f.onPSide} of its lines`}`;
  const zr = Math.cosh(radii[radii.length - 1]);
  return { within: Rf, count: F.length, empty: F.filter((f) => !f.inside).length, cyclic: F.filter((f) => f.cyclic).length, orbits: orbitCounts(T, F.filter((f) => f.mid[2] <= zr).map((f) => ({ p: f.mid, ...f })), kind, radii) };
}

/** Over and under along every band within Rx: the runs of O (over) and U (under) along each line, fused crossings left out. */
function alongBands(S, lines, X, top, Rx = 2.6) {
  const zx = Math.cosh(Rx), by = lines.map(() => []);
  X.forEach((x, q) => { if (x.p[2] <= zx) { by[x.i].push(q); by[x.j].push(q); } });
  const runs = {}, seqs = [];
  by.forEach((list, i) => {
    if (list.length < 2) return;
    const n = lines[i].n, f = footOf(n), T = mcross(n, f), at = (p) => Math.atanh(mdot(T, p) / -mdot(f, p));
    list.sort((u, v) => at(X[u].p) - at(X[v].p));
    const s = list.map((q) => (top[q] < 0 ? '=' : top[q] === i ? 'O' : 'U')).join('').replace(/=/g, '');
    seqs.push({ i, k: lines[i].k, s, d: Math.asinh(Math.abs(n[2])) });
    const r = s.match(/O+|U+/g) || [];
    r.slice(1, -1).forEach((x) => { runs[x.length] = (runs[x.length] || 0) + 1; });
  });
  const mid = seqs.reduce((a, b) => (a && a.d <= b.d ? a : b), null);
  return { within: Rx, lines: seqs.length, interiorRunsByLength: runs, middleBand: mid ? { k: mid.k, colour: S.classes.find((c) => c.k === mid.k).colourName, distance: r4(mid.d), sequence: mid.s } : null };
}

/** Least clearance at the drawn widths: of an inconsistent triple (the answers top), and of any three pairwise crossing bands. */
function leastRho(S, lines, X, top) {
  const zin = Math.cosh(S.R - 0.3), inX = X.map((x, q) => q).filter((q) => X[q].p[2] <= zin);
  const Xin = inX.map((q) => X[q]), tin = Int32Array.from(inX.map((q) => top[q]));
  const bad = contradictionsOf({ ...S, lines }, tin, Xin, { rhoMax: 12 });
  let any = Infinity, kind = null;
  for (const t of triplesOf(lines, Xin, { rhoMax: 3 })) if (t.rho < any) { any = t.rho; kind = t.kind; }
  return { inconsistent: Number.isFinite(bad.least) ? r4(bad.least) : null, inconsistentWithin1: bad.within, any: Number.isFinite(any) ? r4(any) : null, anyKind: kind, within: r4(S.R - 0.3) };
}

// ---------------------------------------------------------------------------------------------------------------
// marks added to a panel (draw.mjs rings are 1.5 times the dot; these are wider, with a halo of the ground)

const SX = (p) => CX + (Rpx * p[0]) / (1 + p[2]), SY = (p) => CY - (Rpx * p[1]) / (1 + p[2]);
const dotAt = (p) => Math.max(0.7, Math.min(4.2, (0.045 * Rpx) / (1 + p[2])));
const n2 = (v) => { const s = v.toFixed(2); return (s.indexOf('.') < 0 ? s : s.replace(/\.?0+$/, '')).replace(/^-0$/, '0'); };
function wideRings(points, { scale = 2.6, width = 1.4, halo = 1.2 } = {}) {
  let d = '';
  for (const p of points) {
    const r = dotAt(p), x = SX(p), y = SY(p), R = scale * r;
    d += `M${n2(x + R)} ${n2(y)}a${n2(R)} ${n2(R)} 0 1 1 ${n2(-2 * R)} 0a${n2(R)} ${n2(R)} 0 1 1 ${n2(2 * R)} 0`;
  }
  return d ? `<path fill="none" stroke="#f3faf8" stroke-width="${n2(width + 2 * halo)}" d="${d}"/>\n<path fill="none" stroke="#22222a" stroke-width="${n2(width)}" d="${d}"/>\n` : '';
}
/** Marks inside the panel's clip group, over the bands and under the names. */
function withMarks(svg, marks) {
  const at = svg.lastIndexOf('</g>\n<circle');
  if (at < 0) throw new Error('withMarks: no clip group');
  return svg.slice(0, at) + marks + svg.slice(at);
}

// ---------------------------------------------------------------------------------------------------------------
// one panel

function make(name, S, T, rule, opts, extra = () => ({})) {
  const made = panel(S, rule, { gap: GAP, cones: true, id: 'fha-' + name, ...opts });
  const f = made.facts, top = made.answers.top;
  const more = extra(made) || {};
  let svg = made.svg;
  if (more.marks) svg = withMarks(svg, more.marks);
  delete more.marks;
  const facts = {
    file: name + '.svg', sig: f.sig, state: f.state, address: f.address, view: opts.view || 'the page\'s view of the state', rule: f.rule, ruleWords: f.ruleWords,
    half: f.half, halfAuto: f.halfAuto, gap: f.gap, classes: f.classes,
    crossings: f.crossings, woven: f.woven, fused: f.fused, leftAsPile: f.leftAsPile, nearRim: f.nearRim, unresolved: f.unresolved, unresolvedWhy: f.unresolvedWhy,
    patched: f.patched, defects: f.defects, leastRho: leastRho(S, made.lines, made.X, top), contradictions: f.contradictions,
    alongBands: alongBands(S, made.lines, made.X, top),
    ...more,
    elements: f.elements + (svg !== made.svg ? 2 : 0), bytes: bytesOf(svg), note: f.note,
  };
  write(name, svg, facts);
  return { svg, facts, made };
}
function write(name, svg, facts) {
  fs.writeFileSync(path.join(OUT, name + '.svg'), svg);
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(facts, null, 1) + '\n');
  const lr = facts.leastRho;
  console.log(`${name}: half ${facts.half}, ${facts.crossings} crossings, ${facts.woven} woven, unresolved ${facts.unresolved}, defects ${facts.defects.bad}/${facts.defects.pairs}, least rho ${lr.inconsistent} (any ${lr.any}), ${facts.bytes} bytes${facts.note ? ' — ' + facts.note : ''}`);
}

// ---------------------------------------------------------------------------------------------------------------
// the panels

const ONE_EACH = { seed: 1, classes: 'shortestPerType' };

// ---- 3333 at seed 1, one class of each type
if (['anatomy-pile', 'anatomy-cycle', 'anatomy-direction', 'anatomy-binder', 'hidden-3333', 'direction-3333-p'].some(want)) {
  const { S, T } = scenes('3333', ONE_EACH);
  const rules = { 'anatomy-pile': pile(), 'anatomy-cycle': cycle(+1), 'anatomy-direction': direction(+1), 'anatomy-binder': clothAndBinder(2, true, +1) };
  const autos = {};
  for (const [name, rule] of Object.entries(rules)) autos[name] = panel(S, rule, { gap: GAP, half: 'auto' }).facts.half;
  const half = Math.min(...Object.values(autos));
  const labels = {
    'anatomy-pile': '3333 at a generic shape: one closed geodesic of each type as bands in the Poincaré disc, piled as the Fenchel–Nielsen page piles them, blue over vermilion over purple.',
    'anatomy-cycle': '3333 at a generic shape: the same three bands woven by the colour cycle, blue over vermilion, vermilion over purple and purple over blue, so that each band goes over and under by turns.',
    'anatomy-direction': '3333 at a generic shape: the same three bands woven by direction, the band leaving the other one\'s P-side on top, so that each band goes over, over, under, under.',
    'anatomy-binder': '3333 at a generic shape: the same three bands as cloth and binder, the purple binder over everything and blue and vermilion woven between themselves by direction.',
  };
  for (const [name, rule] of Object.entries(rules)) {
    if (!want(name)) continue;
    make(name, S, T, rule, { half, label: labels[name] }, (made) => ({
      sameHalfForTheFour: { half, autoOfEach: autos },
      ...(name === 'anatomy-binder' ? { binder: { type: 2, typeName: 'PS|QR', colour: 'purple', why: 'the pile\'s lowest colour, so that the four panels differ at a glance; PQRS Weaves\' 3D Plain Cloth makes PQ|RS (blue) its binder: clothAndBinder(0, true, +1)' } } : {}),
      triangularFaces: facesFacts(S, T, made.lines, made.X, made.answers.top),
    }));
  }
  if (want('hidden-3333')) {
    const V = testedVertices(S, T, RING), ringed = V.filter(isHidden);
    make('hidden-3333', S, T, pile(), {
      half, names: true, centres: ringed.map((v) => v.p),
      label: '3333 at a generic shape: one closed geodesic of each type piled as the page piles them, the cone points named P, Q, R and S, and every crossing but those nearest the rim ringed: each is the centre of a half turn that keeps the lines and the cone points but is no symmetry of the group.',
    }, () => hiddenFacts(S, T, V, ringed));
  }
  if (want('direction-3333-p')) {
    // slid to put the cyclic empty triangle nearest the middle in the middle
    const X = crossingsOf(S.lines), a = answersOf(S, direction(+1), X);
    const cyc = triangularFaces(S, X, a.top, 2.5).filter((f) => f.cyclic && !f.inside);
    const f0 = cyc.reduce((u, v) => (u.mid[2] < v.mid[2] ? u : v));
    const { S: Sd, T: Td } = scenes('3333', { ...ONE_EACH, centre: f0.mid });
    const Xd = crossingsOf(Sd.lines), ad = answersOf(Sd, direction(+1), Xd);
    const tinted = triangularFaces(Sd, Xd, ad.top, 3.2).filter((f) => f.cyclic);
    make('direction-3333-p', Sd, Td, direction(+1), {
      half: 0.085, names: ['P'], tints: tinted.map((f) => ({ lines: f.lines, fill: TINT, opacity: 1 })),
      view: `slid (as a drag on the page) to put in the middle the incentre of the cyclic empty triangle nearest the middle of the page's view, which lay ${Math.acosh(f0.mid[2]).toFixed(3)} from it`,
      label: '3333 at a generic shape woven by direction, the band leaving the other one\'s P-side on top, with the cone point P named and every empty triangle whose three bands lie each over the next tinted yellow: one triangle of each fundamental domain.',
    }, (made) => {
      const P = nearestCopies(Sd).P, mid = tinted.reduce((u, v) => (u.mid[2] < v.mid[2] ? u : v));
      return {
        tinted: {
          within: 3.2, triangles: tinted.length, allEmpty: tinted.every((f) => f.inside === 0), onThePSideOf: [...new Set(tinted.map((f) => f.onPSide))],
          middleOne: { distance: r4(Math.acosh(mid.mid[2])), sides: mid.sides.map(r4), inradius: r4(clearance(mid.lines.map((i) => Sd.lines[i].n), [1, 1, 1]).rho) },
        },
        triangularFaces: facesFacts(Sd, Td, made.lines, made.X, made.answers.top),
        P: { named: 'at its copy nearest the middle', distance: P ? r4(Math.acosh(P.p[2])) : null },
        whyNarrow: 'half-width 0.085 (SPEC section 5\'s least): at 0.11 the bands, 1.34 times their half-width with the dark edge and the gap\'s halo beyond, cover all but a sliver of the triangle, whose inradius is the clearance at width 1',
      };
    });
  }
}

// ---- 3333 at seed 1, the four shortest classes
if (want('hidden-3333-four')) {
  const { S, T } = scenes('3333', { seed: 1, classes: 4 });
  const V = testedVertices(S, T, RING), ringed = V.filter(isHidden), triple = ringed.filter((v) => v.lines.length >= 3);
  make('hidden-3333-four', S, T, pile(), {
    half: 'auto', centres: ringed.map((v) => v.p),
    label: '3333 at a generic shape with a fourth closed geodesic, a second one of the vermilion type: every crossing but those nearest the rim is still ringed as a hidden centre, and the points where three bands meet carry a second, wider ring.',
  }, () => ({
    marks: wideRings(triple.map((v) => v.p)),
    triplePointsMarked: triple.length,
    fourth: (() => { const c = S.classes[3]; const same = S.classes.slice(0, 3).find((x) => x.type === c.type); return { len: r4(c.len), typeName: c.typeName, colour: c.colourName, sameTypeAs: same ? { len: r4(same.len), rank: S.classes.indexOf(same) + 1 } : null }; })(),
    ...hiddenFacts(S, T, V, ringed),
  }));
}

// ---- 3344 at seed 1, one class of each type
if (want('hidden-3344')) {
  const { S, T } = scenes('3344', ONE_EACH);
  const V = testedVertices(S, T, RING), ringed = V.filter(isHidden);
  make('hidden-3344', S, T, pile(), {
    half: 'auto', names: true, cones: 'order', centres: ringed.map((v) => v.p),
    label: '3344 at a generic shape: one closed geodesic of each type piled as the page piles them, P and Q of order 3, R and S of order 4, the dots sized by order; only the crossings of vermilion and purple are ringed as centres of the hidden half turn, two of the six of each fundamental domain.',
  }, () => ({ orders: { P: 3, Q: 3, R: 4, S: 4 }, cones: 'sized by order (draw.mjs cones: order)', ...hiddenFacts(S, T, V, ringed) }));
}

// ---- 2233 at seed 1, one class of each type, slid to put the triple point nearest the middle in the middle
if (['hidden-2233', 'binder-2233'].some(want)) {
  const first = sceneOf('2233', ONE_EACH);
  const v0 = verticesWithin(first, 2.5).filter((v) => v.lines.length === 3).reduce((u, v) => (u.p[2] < v.p[2] ? u : v));
  const view = `slid (as a drag on the page) to put in the middle the point where the seal and the two closed classes cross nearest the middle of the page's view, which lay ${v0.d.toFixed(3)} from it`;
  const { S, T } = scenes('2233', { ...ONE_EACH, centre: v0.p });
  const seal = S.classes.find((c) => c.on);
  const V = testedVertices(S, T, RING);
  if (want('hidden-2233')) {
    const ringed = V.filter(isHidden);
    make('hidden-2233', S, T, pile(), {
      half: 'auto', names: true, cones: 'order', centres: ringed.map((v) => v.p), view,
      label: '2233 at a generic shape: the seal from P to Q, blue, and one closed geodesic of each other type, piled as the page piles them; the rings are the centres of the hidden half turn, and at the one in the middle the seal and both closed geodesics cross.',
    }, () => ({ seal: { k: seal.k, typeName: seal.typeName, colour: seal.colourName, throughConePoints: 'P and Q (order 2)' }, orders: { P: 2, Q: 2, R: 3, S: 3 }, ...hiddenFacts(S, T, V, ringed) }));
  }
  if (want('binder-2233')) {
    const triple = V.filter((v) => v.lines.length === 3);
    make('binder-2233', S, T, clothAndBinder(seal.type, true, +1), {
      half: 'auto', cones: 'order', centres: triple.map((v) => v.p), view,
      label: '2233 at a generic shape as cloth and binder: the seal from P to Q, blue, lies over everything and the two closed geodesics are woven between themselves by direction; the rings mark the points where all three cross, where the seal on top still leaves an order.',
    }, (made) => {
      const N = made.lines.length, key = (i, j) => (i < j ? i * N + j : j * N + i), at = new Map();
      made.X.forEach((x, q) => at.set(key(x.i, x.j), q));
      let ordered = 0, sealOnTop = 0, closedByDirection = 0;
      const dir = direction(+1);
      for (const v of triple) {
        const [a, b, c] = v.lines.slice().sort((u, w) => u - w), t = (i, j) => made.answers.top[at.get(key(i, j))];
        if (consistent(a, b, c, t(a, b), t(a, c), t(b, c))) ordered++;
        const s = [a, b, c].find((i) => made.lines[i].k === seal.k), rest = [a, b, c].filter((i) => i !== s);
        if (s !== undefined && rest.every((i) => t(s, i) === s)) sealOnTop++;
        const x = made.X[at.get(key(rest[0], rest[1]))], d = dir({ ...S, lines: made.lines }, x);
        if (!d.undefined && d.over === t(rest[0], rest[1])) closedByDirection++;
      }
      return {
        binder: { k: seal.k, typeName: seal.typeName, colour: seal.colourName, throughConePoints: 'P and Q (order 2)', top: true },
        triplePoints: { within: RING, ringed: triple.length, ordered, sealOnTop, closedPairByDirection: closedByDirection },
        perDomain: orbitCounts(T, testedVertices(S, T, 2.0), (v) => `${classesAt(S, v)}${isHidden(v) ? ', hidden centre' : ''}`),
      };
    });
  }
}

// ---- the uniform tiling 3.9.3.9, slid to put a cone point in the middle
if (want('uniform-3333')) {
  const st = 'k=3333&p=01a.a23&c=2.85668_0.25_0', first = sceneOf(st, { classes: 'shortestPerType' });
  const c0 = first.cones.reduce((u, v) => (u.p[2] < v.p[2] ? u : v));
  const { S, T } = scenes(st, { classes: 'shortestPerType', centre: c0.p });
  make('uniform-3333', S, T, cycle(+1), {
    half: 'auto', view: `slid (as a drag on the page) to put in the middle the cone point nearest the middle of the page's view (${c0.letter}, ${Math.acosh(c0.p[2]).toFixed(3)} from it)`,
    label: '3333 at Length 2.85668 and Twist one quarter: the three shortest closed geodesics, one of each type and of one length, woven by the colour cycle; they are the edges of the uniform tiling with two triangles and two nonagons at every vertex, a nonagon round the cone point in the middle.',
  }, (made) => {
    const X = crossingsOf(S.lines, 2.2), by = S.lines.map(() => []);
    X.forEach((x) => { by[x.i].push(x.p); by[x.j].push(x.p); });
    const gaps = [];
    by.forEach((ps, i) => {
      if (ps.length < 2) return;
      const n = S.lines[i].n, f = footOf(n), Tg = mcross(n, f), at = (p) => Math.atanh(mdot(Tg, p) / -mdot(f, p));
      ps.sort((u, w) => at(u) - at(w));
      for (let j = 1; j < ps.length; j++) gaps.push(dist(ps[j - 1], ps[j]));
    });
    const angles = X.map((x) => (x.angle * 180) / Math.PI);
    const s = 2 * Math.acosh(Math.sqrt(Math.cos(Math.PI / 3) ** 2 + Math.cos(Math.PI / 9) ** 2));
    // the face round the middle cone point: the lines nearest it, by distance (a nonagon: nine lines at one distance)
    const ds = S.lines.map((l) => Math.asinh(Math.abs(l.n[2]))).sort((a, b) => a - b);
    const ring = ds.filter((d) => d < ds[0] + 1e-6).length;
    const V2 = testedVertices(S, T, 2.0);
    return {
      lengths: S.classes.map((c) => +c.len.toFixed(5)),
      edge: { least: +Math.min(...gaps).toFixed(5), most: +Math.max(...gaps).toFixed(5), quarterLength: +(S.classes[0].len / 4).toFixed(5), formula: +s.toFixed(5), formulaText: 'cosh^2(s/2) = cos^2(pi/3) + cos^2(pi/9)', gapsMeasured: gaps.length, within: 2.2 },
      anglesDeg: { least: +Math.min(...angles).toFixed(3), most: +Math.max(...angles).toFixed(3) },
      middleFace: { sides: ring, apothem: +ds[0].toFixed(5), what: 'lines at the least distance from the cone point in the middle: the sides of the face round it' },
      triangularFaces: facesFacts(S, T, made.lines, made.X, made.answers.top),
      perDomain: orbitCounts(T, V2, (v) => `${classesAt(S, v)}${isHidden(v) ? ', hidden centre' : ''}`),
    };
  });
}
