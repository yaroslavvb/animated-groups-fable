// tools/fig-dynamics.mjs — fig-dynamics (SPEC section 8): what moving the page's sliders does to a weave.
//
//   node tools/fig-dynamics.mjs [event] [enter] [five] [crowd]      (no argument: all four; run from the study folder)
//
// Panels (figures/<name>.svg, facts in figures/<name>.json):
//   event-before, event-at, event-after   2345, four classes, at a triple point of a Twist sweep near the SPEC's
//                                         state k=2345&p=01a.a23&c=2.69872_-0.1428_0, alternating. The triangle that
//                                         turns inside out is far smaller than a pixel of the disc (inradius under
//                                         2.1e-3 wherever the four classes are in sight), so before and after are
//                                         magnified windows round the copy nearest the middle, strands drawn narrow;
//                                         the middle panel is the whole disc at the event, every copy ringed.
//   event-cycle-before, event-cycle-after the same two windows under cycle(+1): nothing changes.
//   enter-before, enter-after             2345's opening Length sweep (Twist 0): a vermilion class comes into sight;
//                                         alternating, sign kept to agree with before at the most old crossings of the
//                                         picture; the old crossings that change and are drawn woven in both are ringed.
//   five-pile, five-tiers, five-fail      33333 at a generic state, the page's widths: the page's pile, tiers(2), and
//                                         the cyclic rule of five features (RES scout/iris5.mjs) with a triangle of
//                                         types {ij, jk, ki} smaller than its bands ringed and tinted.
//   crowd-2345                            the smallest three-colour triangle near the cone point of order 2 (and its
//                                         twin under the half turn there) at the state of least clearance of the
//                                         cyclic rule (exact, the page's widths), ringed and tinted.
//
// Every count in the facts is computed here from lib/ (engine, geometry, rules, draw); the research's counts
// (RES results/dynamics.md: 21 of 99, 9 of 15, 32 of 41, 15 of 56) are recomputed from lib at their own states.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sceneOf } from '../lib/engine.mjs';
import { crossingsOf, triplesOf, clearance, clearanceFirstOrder, alternate, verticesOf, side, meet, dist, mdot, det3, unitPt } from '../lib/geometry.mjs';
import { alternating, cycle, pile, tiers, answersOf, contradictionsOf, widthFor, FUSED } from '../lib/rules.mjs';
import { panel, GROUND, INK, RIM, RIM_INK, edgeOf, bytesOf, SIZE, DISC_SHARE } from '../lib/draw.mjs';
import * as MD from '../../fenchel-nielsen/src/model.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), STUDY = path.resolve(HERE, '..'), FIG = path.join(STUDY, 'figures');
const TOOL = 'tools/fig-dynamics.mjs';
const Rpx = (DISC_SHARE * SIZE) / 2, CX = SIZE / 2, CY = SIZE / 2;
const r4 = (v) => +v.toFixed(4), r6 = (v) => +v.toFixed(6);
const cosh = Math.cosh;

// ---------------------------------------------------------------------------------------------------------------
// helpers

/** Write a panel and its facts (bytes added). */
function save(name, svg, facts) {
  if (svg.includes('\\(')) throw new Error(name + ': a TeX opening inside the SVG');
  fs.writeFileSync(path.join(FIG, name + '.svg'), svg);
  const out = { file: name + '.svg', ...facts, bytes: bytesOf(svg), made: `${TOOL} (fig-dynamics)` };
  fs.writeFileSync(path.join(FIG, name + '.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`  ${name}: ${out.bytes} bytes${out.unresolved !== undefined ? `, unresolved ${out.unresolved}` : ''}`);
  return out;
}
const SX = (p) => CX + (Rpx * p[0]) / (1 + p[2]), SY = (p) => CY - (Rpx * p[1]) / (1 + p[2]);
const pxPerUnit = (p) => Rpx / (1 + p[2]);
const f2 = (v) => { const s = v.toFixed(2); return s.indexOf('.') < 0 ? s : s.replace(/\.?0+$/, '').replace(/^-0$/, '0'); };
/** Rings (open circles in ink on a halo of the ground) at disc points, radius in px; inserted over the bands, under the rim. */
function ringsInto(svg, rings) {
  if (!rings.length) return svg;
  const circ = (x, y, r) => `M${f2(x + r)} ${f2(y)}a${f2(r)} ${f2(r)} 0 1 1 ${f2(-2 * r)} 0a${f2(r)} ${f2(r)} 0 1 1 ${f2(2 * r)} 0Z`;
  const d = rings.map(({ x, y, r, double }) => circ(x, y, r) + (double ? circ(x, y, r + 4) : '')).join('');
  const add = `<path fill="none" stroke="${GROUND}" stroke-width="4" d="${d}"/>\n<path fill="none" stroke="${INK}" stroke-width="2" d="${d}"/>\n`;
  const at = svg.lastIndexOf('</g>\n<circle');
  if (at < 0) throw new Error('no place for the rings');
  return svg.slice(0, at) + add + svg.slice(at);
}
/** A ring round a crossing of two bands of half-width h at p (disc px), clear of the overlap. */
const ringAt = (p, h, angle = Math.PI / 2) => { const w = h * pxPerUnit(p); return { x: SX(p), y: SY(p), r: Math.max(5, Math.min(16, (1.34 * w) / Math.sin(Math.max(angle, 0.35) / 2) + 3)) }; };

const norm3 = (n) => { const s = Math.hypot(n[0], n[1], n[2]); return [n[0] / s, n[1] / s, n[2] / s]; };
const nd = (a, b) => { const A = norm3(a), B = norm3(b); return Math.min(Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), Math.hypot(A[0] + B[0], A[1] + B[1], A[2] + B[2])); };
const keyOf = (i, j) => (i < j ? i + ':' + j : j + ':' + i);
const clsOfLine = (S, l) => S.classes.find((c) => c.k === l.k);

/**
 * Follow lines from scene to scene (small steps of one slider): each line goes to the nearest line (normals up to
 * sign) of the class of the same colour and the nearest length. -> per scene, an array: old index -> new index (-1 lost).
 */
function follow(S0, scenes, idx = S0.lines.map((l, i) => i)) {
  let cur = idx.map((i) => ({ n: S0.lines[i].n, colour: clsOfLine(S0, S0.lines[i]).colour, len: clsOfLine(S0, S0.lines[i]).len })), worst = 0;
  const maps = [];
  for (const S of scenes) {
    // every pair (followed line, line of a class of its colour within 0.05 of its length: at a Twist of 0 mirror
    // images have one length) nearer than 0.02, taken nearest first, each line once; a line left without one is lost
    const cand = [];
    for (let t = 0; t < cur.length; t++) {
      const c = cur[t];
      if (!c) continue;
      const ks = new Set(S.classes.filter((x) => x.colour === c.colour && Math.abs(x.len - c.len) <= 0.05).map((x) => x.k));
      S.lines.forEach((l, j) => { if (ks.has(l.k)) { const d = nd(l.n, c.n); if (d <= 0.02) cand.push([d, t, j]); } });
    }
    cand.sort((a, b) => a[0] - b[0]);
    const map = new Array(cur.length).fill(-1), used = new Set();
    for (const [d, t, j] of cand) {
      if (map[t] >= 0 || used.has(j)) continue;
      map[t] = j; used.add(j); worst = Math.max(worst, d);
    }
    for (let t = 0; t < cur.length; t++) {
      const c = cur[t];
      if (!c) continue;
      if (map[t] < 0) { cur[t] = null; continue; }
      // (the normal kept with the sign nearest the one before, so that sides can be compared along the way)
      const m = S.lines[map[t]].n, sg = m[0] * c.n[0] + m[1] * c.n[1] + m[2] * c.n[2] < 0 ? -1 : 1;
      cur[t] = { n: [sg * m[0], sg * m[1], sg * m[2]], colour: c.colour, len: clsOfLine(S, S.lines[map[t]]).len };
    }
    maps.push(map);
  }
  return { maps, last: maps[maps.length - 1], worst, normals: cur.map((c) => (c ? c.n : null)) };
}
/** The crossings of a scene by the pair of lines. */
const crossIndex = (X) => new Map(X.map((x, q) => [keyOf(x.i, x.j), q]));

/** The nearest copy of the point feature of highest order (never on a line of a class that is not a seal there). */
function highBase(S) {
  const top = Math.max(...S.cones.map((q) => q.order));
  return S.cones.filter((q) => q.order === top).sort((a, b) => a.p[2] - b.p[2])[0];
}

// ---------------------------------------------------------------------------------------------------------------
// a magnified window: straight strips in the page's look

/** The isometry of the hyperboloid taking p to the middle (0, 0, 1), then turning by phi. Rows act on column vectors. */
function toMiddle(p, phi = 0) {
  const d = Math.acosh(Math.max(1, p[2])), s = Math.sinh(d), th = s > 1e-15 ? Math.atan2(p[1], p[0]) : 0;
  const rot = (a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
  const boost = [[Math.cosh(d), 0, -s], [0, 1, 0], [-s, 0, Math.cosh(d)]];
  const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  return mul(rot(phi), mul(rot(th), mul(boost, rot(-th))));
}
const applyM = (M, v) => [0, 1, 2].map((i) => M[i][0] * v[0] + M[i][1] * v[1] + M[i][2] * v[2]);

/**
 * A window of the plane round the middle (after an isometry), half-size W (a distance), as a square panel: the
 * lines are straight there (their bending over the window is under 1e-5 of it). strands: [{ n, colour, group }]
 * (one group: one fill, as the page draws bands of one colour); tops: Map keyOf(a, b) -> a | b | -1 (fused);
 * rings: [[a, b], ...] crossings to ring; tint: [a, b, c] or null. Strand half-width hw px, dark edge 1.34 hw, halo g px.
 */
function windowSvg({ strands, tops, W, rings = [], tint = null, hw = 7.5, g = 2, label, id }) {
  const k = SIZE / 2 / W, P = (u, v) => [CX + k * u, CY - k * v];
  // a strand: the line n0 u + n1 v = n2 in the window's coordinates (u, v) = (x0, x1) near the middle
  const geo = strands.map((s) => {
    const a = s.n[0], b = s.n[1], c = s.n[2], L = Math.hypot(a, b), nu = a / L, nv = b / L, off = c / L;
    return { ...s, nu, nv, off, foot: [nu * off, nv * off], dir: [-nv, nu] };
  });
  const quad = (s, half, along = null) => {
    // the strip |dist| <= half (px) along the strand; with `along` = { t: other strand, half: H } only its part in the
    // slab |dist to the other strand's line| <= H (an exact parallelogram: each side of the strip cut by both sides
    // of the slab)
    const fx = s.foot[0] * k, fy = s.foot[1] * k, dx = s.dir[0], dy = s.dir[1], ox = s.nu, oy = s.nv;
    const at = (t, e) => P((fx + t * dx + e * ox) / k, (fy + t * dy + e * oy) / k);
    let pts;
    if (!along) pts = [at(-2 * SIZE, -half), at(2 * SIZE, -half), at(2 * SIZE, half), at(-2 * SIZE, half)];
    else {
      const o = along.t, den = dx * o.nu + dy * o.nv, c = ox * o.nu + oy * o.nv, base = fx * o.nu + fy * o.nv - o.off * k;
      // (the point f + t d + e n of the strip lies on the slab's side sigma where base + t den + e c = sigma H)
      const T = (e, sg) => (sg * along.half - base - e * c) / den;
      pts = [at(T(-half, -1), -half), at(T(-half, 1), -half), at(T(half, 1), half), at(T(half, -1), half)];
    }
    // (the window's y axis points up: P turns it; screen points from here on)
    return 'M' + pts.map((q) => f2(q[0]) + ' ' + f2(q[1])).join('L') + 'Z';
  };
  // the base order: groups bottom first, the order needing the fewest patches
  const groups = [...new Set(geo.map((s) => s.group))];
  const pairs = [];
  for (let a = 0; a < geo.length; a++) for (let b = a + 1; b < geo.length; b++) {
    const t = tops.get(keyOf(a, b));
    if (t === undefined || t < 0) continue;
    const den = geo[a].dir[0] * geo[b].nu + geo[a].dir[1] * geo[b].nv;
    if (Math.abs(den) < 1e-9) continue;
    pairs.push({ a, b, over: t, under: t === a ? b : a });
  }
  const perms = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));
  let order = groups, cost = Infinity;
  for (const o of perms(groups)) {
    const z = new Map(o.map((gid, i) => [gid, i]));
    const c = pairs.filter((q) => z.get(geo[q.over].group) < z.get(geo[q.under].group)).length;
    if (c < cost) { cost = c; order = o; }
  }
  const zOf = new Map(order.map((gid, i) => [gid, i]));
  const reach = (s) => RIM * hw + g;
  let body = '';
  if (tint) {
    const [a, b, c] = tint.map((i) => geo[i]);
    const meetPx = (s, t) => { const det = s.nu * t.nv - s.nv * t.nu; const u = (s.off * t.nv - t.off * s.nv) / det, v = (s.nu * t.off - t.nu * s.off) / det; return P(u, v); };
    const cs = [meetPx(a, b), meetPx(b, c), meetPx(c, a)];
    body += `<path fill="#ffd84d" d="M${cs.map((q) => f2(q[0]) + ' ' + f2(q[1])).join('L')}Z"/>\n`;
  }
  for (const gid of order) {
    const mine = geo.filter((s) => s.group === gid);
    body += `<path fill="${GROUND}" d="${mine.map((s) => quad(s, reach(s))).join('')}"/>\n`;
    body += `<path fill="${edgeOf(mine[0].colour)}" d="${mine.map((s) => quad(s, RIM * hw)).join('')}"/>\n`;
    body += `<path fill="${mine[0].colour}" d="${mine.map((s) => quad(s, hw)).join('')}"/>\n`;
  }
  // patches: the upper strand redrawn across the lower one where the base order has it under
  let patched = 0;
  for (const q of pairs) {
    if (zOf.get(geo[q.over].group) > zOf.get(geo[q.under].group)) continue;
    // (the halo cut to the lower strand's reach and a pixel more; edge and body a little longer, so that no seam of
    // the ground shows where the patch ends on its own strand)
    const s = geo[q.over], along = { t: geo[q.under], half: reach(geo[q.under]) + 1 }, longer = { t: geo[q.under], half: reach(geo[q.under]) + 3 };
    body += `<path fill="${GROUND}" d="${quad(s, reach(s), along)}"/>\n<path fill="${edgeOf(s.colour)}" d="${quad(s, RIM * hw, longer)}"/>\n<path fill="${s.colour}" d="${quad(s, hw, longer)}"/>\n`;
    patched++;
  }
  // rings round crossings
  let rd = '';
  for (const [a, b] of rings) {
    const s = geo[a], t = geo[b], det = s.nu * t.nv - s.nv * t.nu;
    const u = (s.off * t.nv - t.off * s.nv) / det, v = (s.nu * t.off - t.nu * s.off) / det, [x, y] = P(u, v);
    const r = 4 * hw;
    rd += `M${f2(x + r)} ${f2(y)}a${f2(r)} ${f2(r)} 0 1 1 ${f2(-2 * r)} 0a${f2(r)} ${f2(r)} 0 1 1 ${f2(2 * r)} 0Z`;
  }
  if (rd) body += `<path fill="none" stroke="${GROUND}" stroke-width="4.4" d="${rd}"/>\n<path fill="none" stroke="${INK}" stroke-width="2.2" d="${rd}"/>\n`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="${label.replace(/"/g, '&quot;')}">\n`
    + `<defs><clipPath id="${id}"><rect x="1" y="1" width="${SIZE - 2}" height="${SIZE - 2}" rx="14"/></clipPath></defs>\n`
    + `<rect x="1" y="1" width="${SIZE - 2}" height="${SIZE - 2}" rx="14" fill="${GROUND}"/>\n<g clip-path="url(#${id})">\n${body}</g>\n`
    + `<rect x="1" y="1" width="${SIZE - 2}" height="${SIZE - 2}" rx="14" fill="none" stroke="${RIM_INK}" stroke-width="1.2" stroke-dasharray="6 4"/>\n</svg>\n`;
  return { svg, patched, order };
}

// ---------------------------------------------------------------------------------------------------------------
// the event: a triple point on 2345's Twist sweep at Length 2.69872

const EV = { len: 2.69872, near: -0.1428, delta: 0.005 };
const evAddr = (tw, len = EV.len) => `k=2345&p=01a.a23&c=${len}_${tw}_0`;

function eventSection() {
  console.log('event');
  const S0 = sceneOf(evAddr(EV.near));
  // the triple of lines nearest the middle whose triangle is smallest (three lines nearly through one point)
  const X0 = crossingsOf(S0.lines, 2.5);
  const T0 = triplesOf(S0.lines, X0, { widths: () => 1, rhoMax: 1e-3 }).sort((u, v) => u.q[2] - v.q[2]);
  if (!T0.length) throw new Error('no triple point near the SPEC state');
  const t0 = T0[0];
  // the Twist of the event: side(n_c, meet(n_a, n_b)) = 0, the three lines followed from the SPEC's state
  const at = (tw, from = S0, idx = [t0.a, t0.b, t0.c]) => {
    const S = sceneOf(evAddr(tw));
    const steps = [];
    const tw0 = Number(/c=[^_]+_([^_]+)_/.exec(from.state)[1]);
    const n = Math.max(1, Math.ceil(Math.abs(tw - tw0) / 0.0025));
    for (let s = 1; s < n; s++) steps.push(sceneOf(evAddr(tw0 + ((tw - tw0) * s) / n)));
    steps.push(S);
    const F = follow(from, steps, idx);
    // (the normals with their signs carried from the SPEC's state along the way)
    const ns = F.normals.map((n, t) => { const s = from.lines[idx[t]].n; return n; });
    return { S, lines: F.last, ns, g: side(ns[2], meet(ns[0], ns[1])), worst: F.worst };
  };
  let lo = EV.near - 0.01, hi = EV.near + 0.01, glo = at(lo).g;
  if (Math.sign(glo) === Math.sign(at(hi).g)) throw new Error('no sign change of the triple');
  for (let it = 0; it < 60 && hi - lo > 1e-15; it++) { const m = (lo + hi) / 2, gm = at(m).g; if (Math.sign(gm) === Math.sign(glo)) { lo = m; glo = gm; } else hi = m; }
  const twStar = (lo + hi) / 2;
  const before = +(twStar - EV.delta).toFixed(5), after = +(twStar + EV.delta).toFixed(5);
  console.log(`  event at Twist ${twStar.toPrecision(15)}; before ${before}, after ${after}`);
  const SA = sceneOf(evAddr(twStar)), SB = sceneOf(evAddr(before)), SC = sceneOf(evAddr(after));
  for (const [nm, S] of [['at', SA], ['before', SB], ['after', SC]]) console.log(`  ${nm}: ${S.state} classes ${S.classes.map((c) => c.colourName + ' ' + c.len.toFixed(4) + ' (' + c.pageHalf.toFixed(4) + ')').join(', ')}`);
  // (the same four classes before and after: the same colours, lengths within 0.05 as follow() matches them; over a
  // Twist step of 0.005 they move by up to 0.024)
  const sameClasses = [SB, SC].every((S) => S.classes.length === SA.classes.length && S.classes.every((c) => SA.classes.some((d) => d.colour === c.colour && Math.abs(d.len - c.len) < 0.05)));

  // every line of the event's scene followed to before and after (steps of 0.00025 in the Twist)
  const stepsTo = (tw) => { const out = [], n = Math.ceil(Math.abs(tw - twStar) / 0.00025); for (let s = 1; s <= n; s++) out.push(s === n ? (tw === before ? SB : SC) : sceneOf(evAddr(twStar + ((tw - twStar) * s) / n))); return out; };
  const FB = follow(SA, stepsTo(before)), FC = follow(SA, stepsTo(after));
  console.log(`  lines followed: worst step ${Math.max(FB.worst, FC.worst).toExponential(2)}, lost ${FB.last.filter((j) => j < 0).length} / ${FC.last.filter((j) => j < 0).length} of ${SA.lines.length}`);

  // the base point: the nearest copy of the cone point of order 5 (no line ever passes through it), followed
  const baseA = highBase(SA), baseB = SB.cones.filter((q) => q.order === baseA.order).sort((a, b) => dist(a.p, baseA.p) - dist(b.p, baseA.p))[0], baseC = SC.cones.filter((q) => q.order === baseA.order).sort((a, b) => dist(a.p, baseA.p) - dist(b.p, baseA.p))[0];
  // the copies of the triple point at the event
  const XA = crossingsOf(SA.lines, 4.0), VA = verticesOf(XA, 1e-7);
  const triple = VA.multi.filter((v) => v.lines.length === 3);
  const tripleSet = new Set(triple.flatMap((v) => v.xs));
  console.log(`  triple points within 4.0: ${triple.length} (most lines through a point ${VA.most}); nearest at ${Math.min(...triple.map((v) => Math.acosh(v.p[2]))).toFixed(5)}`);

  // the whole-disc panel at the event: alternating, the pile where three lines pass through a point
  const half = Number(process.env.EVENT_HALF || 0.03), gap = Number(process.env.EVENT_GAP || 0);
  const ruleA = alternating(baseA.p, 1);
  const PA = panel(SA, ruleA, { half, gap, label: 'x' });
  const drawn = PA.layout.drawn;
  // the crossings of the picture: both bands drawn, within the disc where a band is 1 px wide or more
  const inPic = (S, x, dr) => dr[x.i] && dr[x.j] && 2 * half * pxPerUnit(x.p) >= 1;
  // tops before and after (alternating with the base followed, sign +1) and under cycle(+1), compared crossing by crossing
  const XB = crossingsOf(SB.lines, 4.3), XC = crossingsOf(SC.lines, 4.3), iB = crossIndex(XB), iC = crossIndex(XC);
  const tB = alternate(SB.lines, XB, { base: baseB.p, sign: 1 }).top, tC = alternate(SC.lines, XC, { base: baseC.p, sign: 1 }).top;
  const tBm = alternate(SB.lines, XB, { base: baseB.p, sign: -1 }).top;
  const cB = answersOf(SB, cycle(1), XB).top, cC = answersOf(SC, cycle(1), XC).top;
  let common = 0, flips = 0, flipsAtTriple = 0, flipsElse = 0, agreeOther = 0, cycleChanged = 0, cycleCommon = 0, within25 = 0, flips25 = 0;
  const flipPts = [];
  XA.forEach((x, q) => {
    if (!inPic(SA, x, drawn)) return;
    const bi = FB.last[x.i], bj = FB.last[x.j], ci = FC.last[x.i], cj = FC.last[x.j];
    if (bi < 0 || bj < 0 || ci < 0 || cj < 0) return;
    const qb = iB.get(keyOf(bi, bj)), qc = iC.get(keyOf(ci, cj));
    if (qb === undefined || qc === undefined) return;
    common++;
    const topB = tB[qb] === bi ? x.i : x.j, topC = tC[qc] === ci ? x.i : x.j;
    if (tB[qb] < 0 || tC[qc] < 0) return;
    if ((tBm[qb] === bi ? x.i : x.j) === topC) agreeOther++;
    const near = x.p[2] <= cosh(2.5);
    if (near) within25++;
    if (topB !== topC) { flips++; if (near) flips25++; flipPts.push(x); if (tripleSet.has(q)) flipsAtTriple++; else flipsElse++; }
    cycleCommon++;
    const cb = cB[qb] < 0 ? -1 : cB[qb] === bi ? x.i : x.j, cc = cC[qc] < 0 ? -1 : cC[qc] === ci ? x.i : x.j;
    if (cb !== cc) cycleChanged++;
  });
  const tripleDrawn = triple.filter((v) => v.xs.some((q) => inPic(SA, XA[q], drawn)));
  const tripleCrossDrawn = [...tripleSet].filter((q) => inPic(SA, XA[q], drawn)).length;
  console.log(`  picture (half ${half}, gap ${gap}): ${common} crossings followed; alternating: ${flips} change (${flipsAtTriple} at the copies, ${flipsElse} elsewhere), the other sign would agree at ${agreeOther}; cycle: ${cycleChanged} of ${cycleCommon} change; within 2.5: ${flips25} of ${within25}; copies drawn ${tripleDrawn.length}, their crossings drawn ${tripleCrossDrawn}`);

  const counts = { common, flips, flipsAtTriple, flipsElse, agreeOther, cycleChanged, cycleCommon, within25, flips25 };

  // ---- the three lines of the copy nearest the middle, before and after, in a window round the crossing of two of them
  const tri = (tw, S, X, tAlt, tCyc) => {
    const r = at(tw);
    if (r.S.state !== S.state || r.lines.some((j, t) => nd(r.S.lines[j].n, S.lines[j].n) > 1e-12)) throw new Error('scenes differ');
    const ix = crossIndex(X), [a, b, c] = r.lines, q = [keyOf(a, b), keyOf(a, c), keyOf(b, c)].map((k) => ix.get(k));
    if (q.some((v) => v === undefined)) throw new Error('a crossing of the triple is missing');
    const cl = r.lines.map((j) => clsOfLine(S, S.lines[j]));
    const cr = clearance(r.ns, [1, 1, 1]), fo = clearanceFirstOrder(r.ns, [1, 1, 1]);
    const pageW = cl.map((c) => c.pageHalf);
    return { r, lines: r.lines, ns: r.ns, cl, X, q, alt: q.map((v) => tAlt[v]), cyc: q.map((v) => tCyc[v]), inradius: cr.rho, sides: fo.sides, q0: cr.q, rhoPage: clearance(r.ns, pageW).rho, rhoPanel: clearance(r.ns, [half, half, half]).rho };
  };
  const TB = tri(before, SB, XB, tB, cB), TC = tri(after, SC, XC, tC, cC);
  // the frame: the crossing of the two lines that meet at the widest angle in the middle (it stays put; the third
  // line passes through it), the first of the two turned to run at 20 degrees
  const angle = (u, v) => Math.acos(Math.min(1, Math.abs(mdot(u, v))));
  const angles = [[0, 1], [0, 2], [1, 2]].map(([i, j]) => angle(TB.ns[i], TB.ns[j]) * (180 / Math.PI));
  const [fa, fb] = [[0, 1], [0, 2], [1, 2]][angles.indexOf(Math.max(...angles))];
  const frameOf = (T) => {
    const p = meet(T.ns[fa], T.ns[fb]), M0 = toMiddle(p, 0), n0 = applyM(M0, T.ns[fa]), psi = Math.atan2(n0[0], -n0[1]);
    return toMiddle(p, (20 * Math.PI) / 180 - psi);
  };
  const MB = frameOf(TB), MC = frameOf(TC);
  const corners = (T, M) => [[0, 1], [0, 2], [1, 2]].map(([i, j]) => applyM(M, meet(T.ns[i], T.ns[j])));
  const cb = corners(TB, MB), cc = corners(TC, MC);
  const reachW = Math.max(...[...cb, ...cc].map((p) => Math.hypot(p[0], p[1])));
  const W = 1.3 * reachW;
  console.log(`  triangle before: inradius ${TB.inradius.toExponential(3)}, sides ${TB.sides.map((s) => s.toExponential(3)).join(' ')}; after: ${TC.inradius.toExponential(3)}, sides ${TC.sides.map((s) => s.toExponential(3)).join(' ')}; angles ${angles.map((a) => a.toFixed(1)).join(' ')} deg; window half-size ${W.toExponential(3)}`);
  console.log(`  rho at the page's widths before/after ${TB.rhoPage.toFixed(4)} / ${TC.rhoPage.toFixed(4)}; at the panel's ${half}: ${TB.rhoPanel.toFixed(4)} / ${TC.rhoPanel.toFixed(4)}`);
  console.log(`  tops (ab, ac, bc) alternating before ${TB.alt.map((t) => TB.lines.indexOf(t)).join(',')} after ${TC.alt.map((t) => TC.lines.indexOf(t)).join(',')}; cycle before ${TB.cyc.map((t) => TB.lines.indexOf(t)).join(',')} after ${TC.cyc.map((t) => TC.lines.indexOf(t)).join(',')}`);

  const nearest = triple.slice().sort((u, v) => u.p[2] - v.p[2])[0];
  const zoom = (Rpx * 0 + SIZE / 2 / W) / pxPerUnit(nearest.p);
  const strandsOf = (T, M, byColour) => T.ns.map((n, t) => ({ n: applyM(M, n), colour: T.cl[t].colour, group: byColour ? T.cl[t].colour : 't' + t }));
  const topsOf = (T, which) => { const m = new Map(); [[0, 1], [0, 2], [1, 2]].forEach(([i, j], s) => { const v = T[which][s]; m.set(keyOf(i, j), v < 0 ? -1 : T.lines.indexOf(v)); }); return m; };
  const cyclic = (T, which) => { const t = topsOf(T, which), w = [0, 1, 2].map((i) => [0, 1, 2].filter((j) => j !== i && t.get(keyOf(i, j)) === i).length); return w.every((v) => v === 1); };
  const names = (T) => T.cl.map((c) => `${c.colourName} ${c.len.toFixed(3)}`);
  const facts0 = (T, S, which) => ({
    sig: '2345', state: S.state, rule: which === 'alt' ? 'alternating' : 'cycle(+1)',
    view: `a window of half-size ${W.toExponential(2)} (a distance) round the crossing of the ${names(T)[fa]} and ${names(T)[fb]} lines (held in the middle; the ${names(T)[3 - fa - fb]} line passes through it at the event) at the copy of the triple point nearest the middle (${Math.acosh(nearest.p[2]).toFixed(4)} from it), magnified ${Math.round(zoom)} times against event-at; strands drawn narrow, not to scale (in the disc the three bands overlap there)`,
    mover: names(T)[3 - fa - fb],
    strands: names(T), magnification: Math.round(zoom), windowHalf: +W.toPrecision(4),
    inradius: +T.inradius.toPrecision(4), sides: T.sides.map((s) => +s.toPrecision(4)),
    rhoPage: r4(T.rhoPage), rhoAtPanelWidth: r4(T.rhoPanel), panelHalf: half,
    tops: Object.fromEntries([[0, 1], [0, 2], [1, 2]].map(([i, j], s) => { const v = T[which][s]; return [`${names(T)[i]} x ${names(T)[j]}`, v < 0 ? 'fused' : names(T)[T.lines.indexOf(v)]]; })),
    cyclic: cyclic(T, which),
  });
  const altChanged = [0, 1, 2].filter((s) => TB.lines.indexOf(TB.alt[s]) !== TC.lines.indexOf(TC.alt[s])).length;
  const cycChanged = [0, 1, 2].filter((s) => TB.lines.indexOf(TB.cyc[s]) !== TC.lines.indexOf(TC.cyc[s])).length;
  const ring3 = [[0, 1], [0, 2], [1, 2]];
  const common3 = { flipsInPicture: flips, copiesInPicture: tripleDrawn.length, crossingsInPicture: common };
  let w;
  w = windowSvg({ strands: strandsOf(TB, MB, false), tops: topsOf(TB, 'alt'), W, rings: ring3, id: 'evb', label: 'A magnified window of 2345 just before a triple point: three strands, blue and two vermilion, woven alternately round a small triangle, each over the next in a cycle, with the three crossings ringed.' });
  save('event-before', w.svg, { ...facts0(TB, SB, 'alt'), ringed: 3, changeAtRings: altChanged, ...common3, patched: w.patched, note: 'the three ringed crossings are the corners of the triangle that turns inside out; all three change at the event' });
  w = windowSvg({ strands: strandsOf(TC, MC, false), tops: topsOf(TC, 'alt'), W, rings: ring3, id: 'eva', label: 'The same window just after the triple point: the third strand has passed through the crossing of the other two, the triangle has turned inside out and all three ringed crossings have changed hands.' });
  save('event-after', w.svg, { ...facts0(TC, SC, 'alt'), ringed: 3, changeAtRings: altChanged, ...common3, patched: w.patched, note: 'the three ringed crossings changed their top band; in the whole picture of event-at the alternating weave changes at ' + flips + ' crossings, the corners of the ' + tripleDrawn.length + ' copies drawn, and nowhere else' });
  w = windowSvg({ strands: strandsOf(TB, MB, true), tops: topsOf(TB, 'cyc'), W, id: 'ecb', label: 'The same window before the triple point under the cyclic rule: the blue strand lies over both vermilion strands, which are one fill.' });
  save('event-cycle-before', w.svg, { ...facts0(TB, SB, 'cyc'), changeAtCorners: cycChanged, cycleChangedInPicture: counts.cycleChanged, ...common3, patched: w.patched, note: 'under cycle(+1) a crossing\'s top depends on the two types only: nothing changes at the event' });
  w = windowSvg({ strands: strandsOf(TC, MC, true), tops: topsOf(TC, 'cyc'), W, id: 'eca', label: 'The same window after the triple point under the cyclic rule: the triangle has turned inside out, and the blue strand still lies over both vermilion strands.' });
  save('event-cycle-after', w.svg, { ...facts0(TC, SC, 'cyc'), changeAtCorners: cycChanged, cycleChangedInPicture: counts.cycleChanged, ...common3, patched: w.patched, note: 'under cycle(+1) a crossing\'s top depends on the two types only: nothing changes at the event' });

  // ---- the whole disc at the event, every copy of the triple point drawn ringed
  const rings = tripleDrawn.map((v) => { const xs = v.xs.map((q) => XA[q]); return { ...ringAt(v.p, half, Math.min(...xs.map((x) => x.angle))), double: v === nearest }; }).filter((r) => Math.hypot(r.x - CX, r.y - CY) < Rpx - 3);
  const PA2 = panel(SA, ruleA, { half, gap, label: `2345 at the moment three lines pass through one point: the whole disc, four classes as bands of half-width ${half} woven alternately, the ${rings.length} copies of the triple point ringed (the rule has no answer there; the page's pile is drawn).` });
  const svgAt = ringsInto(PA2.svg, rings);
  save('event-at', svgAt, {
    ...pick(PA2.facts), state: SA.state, stateExact: `k=2345&p=01a.a23&c=${EV.len}_${twStar.toPrecision(15)}_0`, twist: twStar, specState: S0.state,
    base: `the copy of the cone point of order 5 nearest the middle, followed along the sweep (no line passes through it); sign +1 throughout`,
    triplePoints: { within4: triple.length, inPicture: tripleDrawn.length, crossingsInPicture: tripleCrossDrawn, nearest: r4(Math.acosh(nearest.p[2])), ringed: rings.length },
    flips: { before: SB.state, after: SC.state, crossingsCompared: common, changed: flips, atTheCopies: flipsAtTriple, elsewhere: flipsElse, ifTheSignWereTurned: common - agreeOther, within25: { compared: within25, changed: flips25 }, cycleChanged: counts.cycleChanged },
    sameClasses, linesFollowedWorstStep: +Math.max(FB.worst, FC.worst).toExponential(2),
    note: `${PA2.facts.note ? PA2.facts.note + '; ' : ''}no gap: with it the widest width with no inconsistent triple within the margin is under 0.03 (an inconsistent triple elsewhere has clearance ${PA2.facts.halfAuto ? '' : ''}${(contradictionsOf(SA, PA2.answers.top, PA2.X, { rhoMax: 0.2, widths: () => 1 }).least).toFixed(4)} at width 1)`,
  });
  return { S0, twStar, before, after, SA, SB, SC, counts, TB, TC, W, zoom };
}
/** What a lib panel did at each crossing, by the pair of lines: 'woven' (drawn as the rule asks), 'nearRim' (a band under weaveMin px: left to the base order), 'unresolved', or null (a band not drawn); fused crossings are not listed. */
function statusOf(Pn) {
  const out = new Map();
  let t = 0;
  Pn.X.forEach((x, q) => { if (Pn.answers.top[q] >= 0) out.set(keyOf(x.i, x.j), Pn.layout.status[t++]); });
  return out;
}
/** The facts of a lib panel worth keeping. */
const pick = (f) => ({ sig: f.sig, state: f.state, address: f.address, rule: f.rule, ruleWords: f.ruleWords, half: f.half, halfAuto: f.halfAuto, gap: f.gap, classes: f.classes.map((c) => ({ len: c.len, type: c.type, typeName: c.typeName, colour: c.colour, colourName: c.colourName, lines: c.lines })), crossings: f.crossings, woven: f.woven, fused: f.fused, leftAsPile: f.leftAsPile, unresolved: f.unresolved, unresolvedWhy: f.unresolvedWhy, defects: f.defects, contradictions: f.contradictions, note: f.note });

// ---------------------------------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------------------------------
// the research's flip counts, recomputed from lib at their own states (RES math/dynamics data/event_flip.txt, appear.txt)

const addrOf = (state, len, tw) => state.replace(/c=([^_&]+)_([^_&]+)_/, `c=${len}_${tw === undefined ? '$2' : tw}_`);
/**
 * The alternating interlacing of every line in sight, base point the copy of the cone point of highest order nearest
 * the middle (no line passes through it, so it may be followed), sign +1, at two states of one slider: how many of
 * the crossings within Rx present at both ends have another band on top at the end. Lines followed in `steps` steps.
 */
function flipsAlong(state, len0, len1, { classes, steps = 80, Rx = 2.5 } = {}) {
  const at = (L) => sceneOf(addrOf(state, L), { classes });
  const SA = at(len0), path = [];
  for (let s = 1; s <= steps; s++) path.push(at(len0 + ((len1 - len0) * s) / steps));
  const SB = path[path.length - 1], F = follow(SA, path);
  const bA = highBase(SA), bB = SB.cones.filter((q) => q.order === bA.order).sort((a, b) => dist(a.p, bA.p) - dist(b.p, bA.p))[0];
  const XA = crossingsOf(SA.lines, Rx), XB = crossingsOf(SB.lines, Rx), iB = crossIndex(XB);
  const tA = alternate(SA.lines, XA, { base: bA.p }).top, tB = alternate(SB.lines, XB, { base: bB.p }).top;
  let common = 0, changed = 0;
  XA.forEach((x, q) => {
    const i = F.last[x.i], j = F.last[x.j];
    if (i < 0 || j < 0) return;
    const qb = iB.get(keyOf(i, j));
    if (qb === undefined || tA[q] < 0 || tB[qb] < 0) return;
    common++;
    if ((tA[q] === x.i) !== (tB[qb] === i)) changed++;
  });
  return { SA, SB, common, changed, classesA: SA.classes.length, classesB: SB.classes.length, worst: F.worst, base: bA.order };
}
/**
 * A class coming into sight with the old classes `old` (keys of `S`, the scene after), the newcomer `neu`: the old
 * crossings within Rx (both lines old), and how many are parted from the base point by an odd number of the
 * newcomer's lines (they change hands at the entry, the sign held); min(s, 1 - s) changes if the sign is chosen.
 */
function entryCount(S, oldKs, newK, base, Rx = 2.5) {
  const X = crossingsOf(S.lines, Rx).filter((x) => oldKs.includes(S.lines[x.i].k) && oldKs.includes(S.lines[x.j].k));
  const neu = S.lines.filter((l) => l.k === newK);
  const odd = X.filter((x) => neu.reduce((s, l) => s ^ ((side(l.n, x.p) > 0) !== (side(l.n, base) > 0) ? 1 : 0), 0)).length;
  return { old: X.length, odd, s: X.length ? odd / X.length : 0, min: Math.min(odd, X.length - odd) };
}
function researchCounts() {
  console.log('research counts, recomputed from lib');
  const seed0 = sceneOf('2345').state;
  // (a) RES data/event_flip.txt: '2345 seed 0 Length 1 from 2.597647 to 2.623247: ... crossings within 2.5 on both sides 99; with another band on top after: 21'
  const ev = flipsAlong(seed0, 2.597647, 2.623247, { classes: 'window' });
  const ev4 = flipsAlong(seed0, 2.597647, 2.623247, { classes: 4 });
  console.log(`  event (window): ${ev.changed} of ${ev.common} change (classes ${ev.classesA} and ${ev.classesB}); with the 4 shortest: ${ev4.changed} of ${ev4.common}`);
  // (b) RES data/appear.txt: 2345 seed 0 Length sweep, R 2.5, the research's sight (up to 1.9 times the shortest,
  // no pixel threshold), base point the copy of P nearest the middle; at Length 2.0560 'class 3' then 'class 2'
  // (two vermilion classes of equal length, mirror images at Twist 0) come into sight. Its picture is the opening
  // model with the slider moved on the same model (appear.mjs: 800 steps from 0.6 up; the view is the model's, not
  // the one an address opens with), so the sweep is made the same way here; an address opened afresh is the second line.
  const appearAt = (S, label) => {
    const P = S.points.filter((q) => q.f === 0).sort((a, b) => a.p[2] - b.p[2])[0];
    const [c0, c1, v1, v2] = S.classes.map((c) => c.k);
    const orders = [[v1, v2], [v2, v1]].map(([first, second]) => {
      const e1 = entryCount(S, [c0, c1], first, P.p), e2 = entryCount(S, [c0, c1, first], second, P.p);
      return { first: { old: e1.old, odd: e1.odd, min: e1.min }, second: { old: e2.old, odd: e2.odd, min: e2.min }, mustChange: e1.min + e2.min, of: e1.old + e2.old };
    });
    orders.forEach((o, t) => console.log(`  appear (${label}), order ${t}: first ${o.first.odd} of ${o.first.old} (min ${o.first.min}), second ${o.second.odd} of ${o.second.old} (min ${o.second.min}); must change ${o.mustChange} of ${o.of}`));
    return { address: S.address, classes: S.classes.map((c) => ({ len: r4(c.len), colourName: c.colourName, typeName: c.typeName })), mirrorLengthsEqual: Math.abs(S.classes[2].len - S.classes[3].len) < 1e-9, orders };
  };
  const m = MD.makeModel(MD.parseSignature('2345'));
  for (let k = 0; k < 8; k++) { const open = MD.piecesOf(m).find((q) => q.ends.length >= 4); if (!open) break; MD.doCut(m, open.ends[0], open.ends[1]); }
  MD.refresh(m);
  const cut = Object.keys(m.st.cuts)[0];
  let slid = null;
  for (let i = 0; i <= 800; i++) {
    const v = 0.6 + ((7 - 0.6) * i) / 800;
    MD.setLen(m, cut, v, true); MD.refresh(m);
    if (Math.abs(v - 2.056) < 1e-9) { slid = appearAt(sceneOf(m, { classes: 4 }), 'slid as appear.mjs'); break; }
  }
  const fresh = appearAt(sceneOf(addrOf(seed0, 2.056), { classes: 4 }), 'the address opened afresh');
  return {
    event: { source: 'RES math/dynamics/data/event_flip.txt: 21 of 99 (2345 seed 0, Length 2.597647 to 2.623247, R 2.5)', state: seed0, window: { compared: ev.common, changed: ev.changed, classes: [ev.classesA, ev.classesB] }, fourShortest: { compared: ev4.common, changed: ev4.changed } },
    appear: { source: 'RES math/dynamics/data/appear.txt: 9 of 15, then 32 of 41; must change 15 of 56 (2345 seed 0 Length sweep at 2.0560, R 2.5, base the copy of P nearest the middle, the four shortest classes)', slid, fresh,
      note: 'order 1 (the second vermilion first) is the research\'s; the two vermilion classes are mirror images of one length at Twist 0, so which comes first is a tie' },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// a class comes into sight on 2345's opening Length sweep

function enterSection(research) {
  console.log('enter');
  const seed0 = sceneOf('2345').state, at = (L) => sceneOf(addrOf(seed0, L));
  // the first change of the window on the way down from the opening Length where a class comes in with crossings to change
  const n = (L) => at(L).classes.length;
  let lo = 2.10, hi = 2.13;
  if (!(n(lo) === 2 && n(hi) >= 3)) throw new Error(`no entry in [${lo}, ${hi}]: ${n(lo)} -> ${n(hi)}`);
  for (let it = 0; it < 60 && hi - lo > 1e-13; it++) { const m = (lo + hi) / 2; if (n(m) === 2) lo = m; else hi = m; }
  const Le = (lo + hi) / 2;
  let lo2 = hi, hi2 = 2.2;
  for (let it = 0; it < 60 && hi2 - lo2 > 1e-13; it++) { const m = (lo2 + hi2) / 2; if (n(m) <= 3) lo2 = m; else hi2 = m; }
  const before = Math.floor(Le * 1e5) / 1e5, after = Math.ceil(Le * 1e5) / 1e5;
  console.log(`  entry at Length ${Le.toFixed(9)}; the next at ${((lo2 + hi2) / 2).toFixed(9)}; panels at ${before} and ${after}`);
  const SB = at(before), SA = at(after);
  if (SB.classes.length !== 2 || SA.classes.length !== 3) throw new Error('not one class coming in');
  const newC = SA.classes.find((c) => !SB.classes.some((d) => d.colour === c.colour && Math.abs(d.len - c.len) < 1e-3));
  console.log(`  before ${SB.classes.map((c) => c.colourName + ' ' + c.len.toFixed(4)).join(', ')}; newcomer ${newC.colourName} ${newC.len.toFixed(4)} (${newC.typeName}), page half-width ${newC.pageHalf.toExponential(2)}`);
  // old lines matched (the two states are 1e-5 apart)
  const F = follow(SB, [SA]);
  const P = SA.points.filter((q) => q.f === 0).sort((a, b) => a.p[2] - b.p[2])[0], PB = SB.points.filter((q) => q.f === 0).sort((a, b) => dist(a.p, P.p) - dist(b.p, P.p))[0];
  // the sign after: the one that agrees with before at more old crossings (base point: the copy of P nearest the middle)
  const XB = crossingsOf(SB.lines, 4.3), XA = crossingsOf(SA.lines, 4.3), iA = crossIndex(XA);
  const tB = alternate(SB.lines, XB, { base: PB.p, sign: 1 }).top;
  const tA = [1, -1].map((sign) => alternate(SA.lines, XA, { base: P.p, sign }).top);
  const agree = [0, 0], changedAt = [[], []];
  XB.forEach((x, q) => {
    const i = F.last[x.i], j = F.last[x.j];
    if (i < 0 || j < 0) return;
    const qa = iA.get(keyOf(i, j));
    if (qa === undefined) return;
    for (const s of [0, 1]) { if ((tB[q] === x.i) === (tA[s][qa] === i)) agree[s]++; else changedAt[s].push({ qb: q, qa }); }
  });
  // one width for both panels: the narrower of the two 'auto' widths (alternating, the gap; the sign does not change it)
  const ruleB = alternating(PB.p, 1);
  const wB = panel(SB, ruleB).facts.half, wA = panel(SA, alternating(P.p, 1)).facts.half, half = Math.min(wB, wA);
  // the old crossings of the picture: both bands drawn in both panels and at least a pixel wide there
  let PBn = panel(SB, ruleB, { half, label: 'x' }), PAn = panel(SA, alternating(P.p, 1), { half, label: 'x' });
  const inPic = (Pn, x) => Pn.layout.drawn[x.i] && Pn.layout.drawn[x.j] && 2 * half * pxPerUnit(x.p) >= 1;
  const pic = (qb, qa) => inPic(PBn, XB[qb]) && inPic(PAn, XA[qa]);
  // the sign after: the one that changes the fewest old crossings of the picture
  const inPicChanged = changedAt.map((list) => list.filter(({ qb, qa }) => pic(qb, qa)).length);
  const sIdx = inPicChanged[0] <= inPicChanged[1] ? 0 : 1, sign = sIdx === 0 ? 1 : -1, ruleA = alternating(P.p, sign);
  console.log(`  widths: before ${wB}, after ${wA}: ${half}; sign after ${sign} (old crossings of the picture changed: ${inPicChanged[sIdx]}, with the other sign ${inPicChanged[1 - sIdx]}; over all ${agree[0] + agree[1] - agree[sIdx] + changedAt[sIdx].length} matched within 4.3: ${changedAt[sIdx].length} change)`);
  PAn = panel(SA, ruleA, { half, label: 'x' });
  // ringed where both panels draw the crossing woven (a crossing where a band is under 2.5 px is left to the base order)
  const sB = statusOf(PBn), sA = statusOf(PAn);
  let oldIn = 0, oldIn25 = 0;
  XB.forEach((x, q) => { const i = F.last[x.i], j = F.last[x.j]; if (i < 0 || j < 0 || iA.get(keyOf(i, j)) === undefined) return; if (inPic(PBn, x) && inPic(PAn, XA[iA.get(keyOf(i, j))])) { oldIn++; if (x.p[2] <= cosh(2.5)) oldIn25++; } });
  const ch = changedAt[sIdx].filter(({ qb, qa }) => pic(qb, qa));
  const ch25 = ch.filter(({ qb }) => XB[qb].p[2] <= cosh(2.5)).length;
  const seen = ch.filter(({ qb, qa }) => sB.get(keyOf(XB[qb].i, XB[qb].j)) === 'woven' && sA.get(keyOf(XA[qa].i, XA[qa].j)) === 'woven');
  const ringsB = seen.map(({ qb }) => ringAt(XB[qb].p, half, XB[qb].angle)), ringsA = seen.map(({ qa }) => ringAt(XA[qa].p, half, XA[qa].angle));
  console.log(`  changed and drawn woven in both panels (ringed): ${seen.length}`);
  // the rule's own count against the parity count (old crossings parted from the base point by an odd number of new lines)
  const ec = entryCount(SA, SA.classes.filter((c) => c !== newC).map((c) => c.k), newC.k, P.p, 2.5);
  console.log(`  old crossings in the picture ${oldIn} (within 2.5: ${oldIn25}); changed ${ch.length} (within 2.5: ${ch25}); parity count within 2.5: ${ec.odd} of ${ec.old} odd, min ${ec.min}`);
  // the changed crossings not ringed: what the two panels did there
  const notRinged = {};
  for (const { qb, qa } of ch) { const b = sB.get(keyOf(XB[qb].i, XB[qb].j)), a = sA.get(keyOf(XA[qa].i, XA[qa].j)); if (b === 'woven' && a === 'woven') continue; const k = `${b} before, ${a} after`; notRinged[k] = (notRinged[k] || 0) + 1; }
  console.log(`  changed, not ringed: ${JSON.stringify(notRinged)}`);
  const why = `the other ${ch.length - seen.length} changed crossings are where a band is drawn under ${2.5} px wide in one panel or both, which the picture leaves to the base order`;
  PBn = panel(SB, ruleB, { half, label: `2345 just before a vermilion class comes into sight on the Length sweep from the default Length: two classes as bands of half-width ${half.toFixed(3)} woven alternately; ${ch.length} of the ${oldIn} crossings in the picture will change, and the ${seen.length} of them drawn wide enough to show it are ringed.` });
  PAn = panel(SA, ruleA, { half, label: `2345 just after the vermilion class has come into sight: three classes woven alternately at half-width ${half.toFixed(3)}; ${ch.length} of the ${oldIn} old crossings in the picture changed hands, and the ${seen.length} of them drawn wide enough to show it are ringed.` });
  const common = { newcomer: { len: r4(newC.len), colourName: newC.colourName, typeName: newC.typeName, pageHalf: +newC.pageHalf.toExponential(3), drawnAt: half }, entryLength: +Le.toFixed(9), nextEntryLength: +((lo2 + hi2) / 2).toFixed(9), base: 'the copy of P (order 2) nearest the middle', signAfter: sign,
    oldCrossingsInPicture: oldIn, changedInPicture: ch.length, changedWithTheOtherSign: inPicChanged[1 - sIdx], changedAndDrawnWoven: seen.length, changedNotRinged: notRinged, within25: { old: oldIn25, changed: ch25, parity: ec }, research: research ? research.appear : null };
  save('enter-before', ringsInto(PBn.svg, ringsB), { ...pick(PBn.facts), ...common, ringed: ringsB.length, note: (PBn.facts.note ? PBn.facts.note + '; ' : '') + `ringed: the old crossings whose top band changes when the class comes into sight (the sign after chosen to change the fewest); ${why}` });
  save('enter-after', ringsInto(PAn.svg, ringsA), { ...pick(PAn.facts), ...common, ringed: ringsA.length, note: (PAn.facts.note ? PAn.facts.note + '; ' : '') + `the newcomer drawn at the panel's half-width ${half.toFixed(3)} (on the page it fades in from ${newC.pageHalf.toExponential(2)}); ringed: the old crossings that changed hands; ${why}` });
  return { Le, half, ch: ch.length, oldIn };
}

// ---------------------------------------------------------------------------------------------------------------
// five point features: the page's pile, tiers of two, and the cyclic rule of five features failing

const bits = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };
const LETTERS = 'PQRSTUVW';
/** The pair of point features a separating class carves off (as bits), 0 if none (five features: one side has two). */
const pairOfClass = (c, nF) => { const full = (1 << nF) - 1; if (!c || !c.part || !c.part.sep) return 0; const m = c.part.mask & full; return bits(m) === 2 ? m : bits(~m & full) === 2 ? ~m & full : 0; };
const pairName = (m) => [...Array(8).keys()].filter((f) => (m >> f) & 1).map((f) => LETTERS[f]).join('');
/**
 * The cyclic rule of five point features (RES scout/iris5.mjs, the 'iris' rule): a band's type is the pair {i, j} it
 * carves off; of two types sharing the feature j, {i, j} is on top of {j, k} iff i, j, k run counterclockwise round a
 * circle on which the features stand in order P, Q, R, S, T; one type fused; types sharing no feature: the lower
 * bits on top (the scout's fallback). Every triangle of types {ij, jk, ki} is then a cycle.
 */
function iris() {
  const ccw = (i, j, k) => (i < j && j < k) || (j < k && k < i) || (k < i && i < j);
  const f = (S, x) => {
    const a = pairOfClass(clsOfLine(S, S.lines[x.i]), S.nF), b = pairOfClass(clsOfLine(S, S.lines[x.j]), S.nF);
    if (!a || !b) return { undefined: true, why: 'a class that does not carve off two point features' };
    if (a === b) return FUSED;
    const sh = a & b;
    if (!sh) return { over: a < b ? x.i : x.j };
    const j = Math.log2(sh), i = Math.log2(a ^ sh), k = Math.log2(b ^ sh);
    return { over: ccw(i, j, k) ? x.i : x.j };
  };
  Object.defineProperty(f, 'name', { value: 'iris' });
  f.needs = 'five point features; separating classes (each carves off two)';
  f.applies = (S) => (S.nF === 5 ? { ok: true, why: '' } : { ok: false, why: 'not five point features' });
  f.words = 'woven by the cyclic rule of five features (of two types sharing a feature, the one turning counterclockwise round it on top)';
  return f;
}

function fiveSection() {
  console.log('five');
  const sig = '33333', SEEDS = 40, MOST = 12, RX = 2.6;
  /** The triangles of types {ij, jk, ki} (three bands whose carved-off pairs share one feature each), with their exact clearance at `widths` (default: the page's). */
  const isTri3 = (S) => { const P = new Map(S.classes.map((c) => [c.k, pairOfClass(c, S.nF)])); return (a, b, c) => { const A = P.get(S.lines[a].k), B = P.get(S.lines[b].k), C = P.get(S.lines[c].k); return !!(A && B && C && A !== B && B !== C && A !== C && bits(A | B | C) === 3); }; };
  const trianglesOf = (S, { rhoMax = 1, Rx = RX, widths = (i) => S.lines[i].half } = {}) =>
    triplesOf(S.lines, crossingsOf(S.lines, Rx), { widths, rhoMax, only: isTri3(S) }).map((t) => {
      const ix = [t.a, t.b, t.c];
      return { ...t, types: ix.map((i) => pairOfClass(clsOfLine(S, S.lines[i]), S.nF)), hues: ix.map((i) => clsOfLine(S, S.lines[i]).colour), halves: ix.map((i) => S.lines[i].half), inradius: clearance(ix.map((i) => S.lines[i].n), [1, 1, 1]).rho };
    });
  // the seed and the triangle: of the generic states 1..40 with at most 12 classes in the window, the triangle of three
  // hues smaller than its bands at the page's widths (exact rho <= 1, crossings within 2.6) with the largest inradius
  let best = null;
  const bySeed = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const S = sceneOf(sig, { seed }), T = trianglesOf(S);
    bySeed.push({ seed, classes: S.classes.length, smallerThanBands: T.length, leastRho: T.length ? r4(Math.min(...T.map((t) => t.rho))) : null });
    if (S.classes.length > MOST) continue;
    for (const t of T) if (new Set(t.hues).size === 3 && (!best || t.inradius > best.t.inradius)) best = { seed, t };
  }
  console.log(`  chosen: seed ${best.seed}, types ${best.t.types.map(pairName).join(' ')}, rho ${best.t.rho.toFixed(4)} at the page's widths, inradius ${best.t.inradius.toFixed(4)}`);
  // 22222 for comparison: its least clearance of such a triangle at width 1 (rho at the page's 0.055 is that over 0.055)
  const two = [];
  for (let seed = 1; seed <= 8; seed++) { const S2 = sceneOf('22222', { seed }), T2 = trianglesOf(S2, { rhoMax: 0.6, widths: () => 1 }); two.push({ seed, leastClearanceAtWidth1: T2.length ? r4(Math.min(...T2.map((t) => t.rho))) : null }); }
  console.log(`  22222 seeds 1-8: least clearance at width 1 ${two.map((t) => t.leastClearanceAtWidth1).join(' ')}`);
  // slid so that the triangle stands in the middle (as a drag on the page does); the same triangle found again there
  const S = sceneOf(sig, { seed: best.seed, centre: best.t.q });
  const typesKey = (t) => t.types.slice().sort((u, v) => u - v).join();
  const T = trianglesOf(S, { Rx: 1.2 }).filter((t) => typesKey(t) === typesKey(best.t)).sort((u, v) => u.q[2] - v.q[2])[0];
  if (!T || Math.acosh(T.q[2]) > 0.02 || Math.abs(T.rho - best.t.rho) > 1e-6) throw new Error('five: the chosen triangle is not found again in the middle');
  const typesAll = S.classes.map((c) => pairOfClass(c, S.nF));
  const hueOf = new Map();
  S.classes.forEach((c, t) => { if (!hueOf.has(c.colour)) hueOf.set(c.colour, new Set()); hueOf.get(c.colour).add(pairName(typesAll[t])); });
  const collisions = [...hueOf.entries()].filter(([, s]) => s.size > 1).map(([h, s]) => ({ colour: h, colourName: S.classes.find((c) => c.colour === h).colourName, types: [...s] }));
  const sameType = [...new Set(typesAll)].filter((m) => typesAll.filter((x) => x === m).length > 1).map(pairName);
  const nameOfHue = (h) => S.classes.find((c) => c.colour === h).colourName;
  console.log(`  ${S.address}: ${S.classes.length} classes, ${new Set(typesAll).size} types (more than one class: ${sameType.join(' ') || 'none'}); hues shared by two types: ${collisions.length}; the triangle: ${T.types.map(pairName).join(' ')} in ${T.hues.map(nameOfHue).join(', ')}, rho ${T.rho.toFixed(4)}, inradius ${T.inradius.toFixed(4)} (${(T.inradius * pxPerUnit(T.q)).toFixed(1)} px)`);
  const R1 = pile(), R2 = tiers(2), R3 = iris();
  // every {ij, jk, ki} triangle smaller than its bands in the picture, and the inconsistent triples of each rule (the page's widths, crossings within R - 0.3)
  const Rin = S.R - 0.3, Xin = crossingsOf(S.lines, Rin), tri3 = isTri3(S);
  const smaller = trianglesOf(S, { Rx: Rin });
  const conOf = (rl) => { const ans = answersOf(S, rl, Xin), con = contradictionsOf(S, ans.top, Xin, { rhoMax: 1.15 }); return { within1: con.within, within115: con.near, least: Number.isFinite(con.least) ? r4(con.least) : null, ijJkKi: con.triples.filter((t) => t.rho <= 1 && tri3(t.a, t.b, t.c)).length }; };
  const cPile = conOf(R1), cTiers = conOf(R2), cIris = conOf(R3);
  console.log(`  {ij,jk,ki} triangles smaller than their bands within ${Rin.toFixed(1)}: ${smaller.length}; inconsistent triples at rho <= 1: pile ${cPile.within1}, tiers(2) ${cTiers.within1}, iris ${cIris.within1} (of them {ij,jk,ki}: ${cIris.ijJkKi})`);
  const common = { sig, seed: best.seed, view: 'slid so that the triangle tinted in five-fail stands in the middle (as a drag on the page does)', widths: "the page's own (sceneOf's; 0.055 fading for the longer classes)", types: new Set(typesAll).size, typesWithTwoClasses: sameType, hueCollisions: collisions,
    classesWithPairs: S.classes.map((c) => ({ len: r4(c.len), pair: pairName(pairOfClass(c, S.nF)), colourName: c.colourName, half: r4(c.half) })),
    choice: `of the generic states 1-${SEEDS} of ${sig} with at most ${MOST} classes in the window, the triangle of types {ij, jk, ki} in three hues smaller than its bands at the page's widths (exact rho <= 1, crossings within ${RX}) with the largest inradius`,
    seeds: bySeed, twoTwoTwoTwoTwo: { seeds: two, note: "22222's least clearance of a triangle of types {ij, jk, ki} at width 1, crossings within 2.6: at the page's 0.055 that is rho of 4 and more, so none is smaller than its bands" },
    trianglesSmallerThanBands: smaller.length, within: r4(Rin), inconsistent: { pile: cPile, tiers2: cTiers, iris: cIris } };
  const n = S.classes.length;
  const p1 = panel(S, R1, { half: 'scene', gap: 0, label: `33333 at a generic state: ${n} classes as bands at the page's widths, piled as the page piles them, one colour a layer.` });
  save('five-pile', p1.svg, { ...pick(p1.facts), ...common });
  const p2 = panel(S, R2, { half: 'scene', label: `33333 at the same state, the same bands woven in tiers of two by length: the two shortest classes alternate over everything else, the next two under them, and so on.` });
  save('five-tiers', p2.svg, { ...pick(p2.facts), ...common });
  const p3 = panel(S, R3, { half: 'scene', tints: [{ lines: [T.a, T.b, T.c], fill: '#ffd84d', opacity: 0.7, above: true }], label: `33333 at the same state woven by a cyclic rule of five features: the ringed and tinted triangle, three bands whose pairs of features share one feature each, is smaller than its bands, so the three, each over the next, cannot be laid.` });
  const fo = clearanceFirstOrder([T.a, T.b, T.c].map((i) => S.lines[i].n), T.halves);
  // what the rule asks at the triangle's corners, and what the picture could draw there
  const st3 = statusOf(p3), byPair = new Map(p3.X.map((x, q) => [keyOf(x.i, x.j), q]));
  const corners = [[T.a, T.b], [T.b, T.c], [T.c, T.a]].map(([i, j]) => {
    const q = byPair.get(keyOf(i, j)), top = p3.answers.top[q], nm = (l) => clsOfLine(S, S.lines[l]).colourName;
    return { pair: [nm(i), nm(j)], asks: top < 0 ? 'fused' : `${nm(top)} over ${nm(top === i ? j : i)}`, drawn: st3.get(keyOf(i, j)) || null, p: p3.X[q].p };
  });
  // one ring round the triangle and the overlap of its three bands
  const ox = SX(T.q), oy = SY(T.q), rr = Math.max(...corners.map((c) => Math.hypot(SX(c.p) - ox, SY(c.p) - oy))) + RIM * Math.max(...T.halves) * pxPerUnit(T.q) + 5;
  save('five-fail', ringsInto(p3.svg, [{ x: ox, y: oy, r: rr }]), { ...pick(p3.facts), ...common,
    tinted: { types: T.types.map(pairName), colours: T.hues.map(nameOfHue), halves: T.halves.map(r4), rho: r4(T.rho), rhoFirstOrder: fo ? r4(fo.rho) : null, inradius: r4(T.inradius), inradiusPx: +(T.inradius * pxPerUnit(T.q)).toFixed(1), sides: fo ? fo.sides.map(r4) : null, cycle: !!tri3(T.a, T.b, T.c), corners: corners.map(({ pair, asks, drawn }) => ({ pair, asks, drawn })), ringPx: +rr.toFixed(1) },
    note: (p3.facts.note ? p3.facts.note + '; ' : '') + `every triangle of types {ij, jk, ki} is a cycle under this rule; ${smaller.length} of them within ${Rin.toFixed(1)} of the middle are smaller than their bands at the page's widths, and the renderer leaves a crossing of each such loop as the base order has it (unresolved): at the ringed triangle ${corners.filter((c) => c.drawn !== 'woven').map((c) => c.pair.join('/') + ' (' + c.asks + ' asked, ' + c.drawn + ')').join(', ') || 'none'}` });
  console.log(`  the ringed triangle: ${corners.map((c) => `${c.asks} (${c.drawn})`).join('; ')}; ring ${rr.toFixed(1)} px`);
  return { S, T };
}

// ---------------------------------------------------------------------------------------------------------------
// crowding on 2345: the smallest three-colour triangle at the state where it is smallest

function crowdSection() {
  console.log('crowd');
  // the state of least clearance (found by a 31 x 25 grid, Length 0.7-6.5 geometric x Twist -0.5..0.5, best 1.27012;
  // a 41 x 41 grid round it, Length 2.9-3.4 x Twist 0.09-0.18, best 1.25698; then a pattern search; Twist -T by mirror)
  const L = 3.1957237207031253, TW = 0.1405029296875, state = (len, tw) => `k=2345&p=01a.a23&c=${len}_${tw}_0`;
  const typeOf = (S) => new Map(S.classes.map((c) => [c.k, c.separating && c.type >= 0 && c.type <= 2 ? c.type : -1]));
  /** The triangles of one line of each type 0, 1, 2 (each a cycle under cycle(+1)), exact clearance at widths (default the page's), least first. */
  const threeColour = (S, { widths = (i) => S.lines[i].half, rhoMax = 3, Rx = 2.4 } = {}) => {
    const ty = typeOf(S);
    return triplesOf(S.lines, crossingsOf(S.lines, Rx), { widths, rhoMax, only: (a, b, c) => { const t = [a, b, c].map((x) => ty.get(S.lines[x].k)); return !t.some((v) => v < 0) && new Set(t).size === 3; } }).sort((u, v) => u.rho - v.rho);
  };
  const leastAt = (len, tw) => { const T = threeColour(sceneOf(state(len, tw), { R: 3.2 })); return T.length ? T[0].rho : Infinity; };
  const rho0 = leastAt(L, TW), rhoMirror = leastAt(L, -TW);
  // a local minimum: the eight neighbours a small step away are all higher
  const around = [];
  for (const [dL, dT] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) around.push(leastAt(L + dL * 0.002, TW + dT * 0.0005));
  console.log(`  least rho ${rho0.toFixed(5)} (mirror state ${rhoMirror.toFixed(5)}); neighbours ${around.map((v) => v.toFixed(5)).join(' ')}`);
  // centred on the order-2 point P (its copy nearest the middle)
  const S0 = sceneOf(state(L, TW), { R: 3.2 });
  const P0 = S0.cones.filter((q) => q.order === 2).sort((a, b) => a.p[2] - b.p[2])[0];
  const S = sceneOf(state(L, TW), { centre: P0.p });
  const P = S.cones.filter((q) => q.order === 2).sort((a, b) => a.p[2] - b.p[2])[0];
  const near = threeColour(S, { Rx: 1.6 }).filter((t) => t.rho <= rho0 + 1e-6);
  const pair = near.sort((u, v) => dist(u.q, P.p) - dist(v.q, P.p)).slice(0, 2);
  if (pair.length < 2) throw new Error('crowd: the least triangle and its twin are not both in sight');
  const half = (p) => [-p[0], -p[1], p[2]];
  const twinErr = dist(half(pair[0].q), pair[1].q);
  const t0 = pair[0], ix = [t0.a, t0.b, t0.c], ns = ix.map((i) => S.lines[i].n), ws = ix.map((i) => S.lines[i].half);
  const full = clearance(ns, [0.055, 0.055, 0.055]).rho, D = clearance(ns, [1, 1, 1]).rho, fo = clearanceFirstOrder(ns, ws);
  const pn = panel(S, cycle(1), { names: ['P'], tints: pair.map((t) => ({ lines: [t.a, t.b, t.c], fill: '#ffd84d', opacity: 0.6, above: true })), label: `2345 at the state where a three-colour triangle comes closest to being smaller than its bands, woven by the cyclic rule round the cone point P of order 2: the smallest triangle and its twin under the half turn about P ringed and tinted.` });
  const hp = pn.facts.half, atPanel = typeof hp === 'number' ? clearance(ns, [hp, hp, hp]).rho : null;
  // a ring round each of the two triangles and the overlap of their bands
  const ringOf = (t) => { const cs = [[t.a, t.b], [t.b, t.c], [t.c, t.a]].map(([i, j]) => meet(S.lines[i].n, S.lines[j].n)), ox = SX(t.q), oy = SY(t.q); return { x: ox, y: oy, r: Math.max(...cs.map((p) => Math.hypot(SX(p) - ox, SY(p) - oy))) + RIM * hp * pxPerUnit(t.q) + 5 }; };
  const rings = pair.map(ringOf);
  console.log(`  ${S.address}: P ${dist(P.p, [0, 0, 1]).toExponential(1)} from the middle; triangle ${dist(t0.q, P.p).toFixed(4)} from P (twin ${dist(pair[1].q, P.p).toFixed(4)}, half turn off by ${twinErr.toExponential(1)}); rho ${t0.rho.toFixed(5)}, first order ${fo ? fo.rho.toFixed(5) : '-'}, at 0.055 ${full.toFixed(5)}, clearance at width 1 ${D.toFixed(5)}, at the panel's ${hp} ${atPanel ? atPanel.toFixed(3) : '-'}`);
  const colours = ix.map((i) => clsOfLine(S, S.lines[i]));
  save('crowd-2345', ringsInto(pn.svg, rings), { ...pick(pn.facts), ringsPx: rings.map((r) => +r.r.toFixed(1)),
    leastState: { length: L, twist: TW, mirror: { twist: -TW, rho: r6(rhoMirror) } },
    triangle: { types: colours.map((c) => c.type), colours: colours.map((c) => c.colourName), halves: ws.map(r4), rho: r6(t0.rho), rhoFirstOrder: fo ? r6(fo.rho) : null, rhoAtFullWidth: r6(full), clearanceAtWidth1: r6(D), rhoAtPanelWidth: atPanel ? r4(atPanel) : null, kind: t0.kind, toP: r4(dist(t0.q, P.p)), twinToP: r4(dist(pair[1].q, P.p)), twinIsHalfTurnImage: twinErr < 1e-4, twinOffHalfTurn: +twinErr.toExponential(1) },
    addressRounds: 'the address carries the state to 5 decimals (Length 3.19572, Twist 0.1405); the panel is drawn at the unrounded state',
    localMinimum: { steps: { length: 0.002, twist: 0.0005 }, neighbours: around.map(r6), allHigher: around.every((v) => v > rho0) },
    search: { coarse: { grid: '31 x 25', length: [0.7, 6.5], lengthSpacing: 'geometric', twist: [-0.5, 0.5], best: 1.27012 }, fine: { grid: '41 x 41', length: [2.9, 3.4], twist: [0.09, 0.18], best: 1.25698 }, pattern: r6(rho0), where: 'the page\'s window and widths; sceneOf R 3.2, crossings within 2.4; the grid scripts are in the build scratch, not in the study' },
    note: (pn.facts.note ? pn.facts.note + '; ' : '') + `the three bands at the page's widths come within ${t0.rho.toFixed(3)} band-widths of a shared point: their dark edges (${RIM} times the half-width) overlap, so this weave is drawn at the widest half-width the renderer can paint (${hp}), where rho is ${atPanel ? atPanel.toFixed(2) : '-'}` });
  return { S, rho: t0.rho };
}

const want = process.argv.slice(2);
const all = !want.length;
let research = null;
if (all || want.includes('event') || want.includes('enter')) research = researchCounts();
if (all || want.includes('event')) eventSection();
if (all || want.includes('enter')) enterSection(research);
if (all || want.includes('five')) fiveSection();
if (all || want.includes('crowd')) crowdSection();
