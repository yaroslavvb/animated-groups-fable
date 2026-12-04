// small.mjs — bands have a width: how small do the triangles get that a rule leaves CYCLIC? (Thu 3 Dec 2026)
//   node small.mjs <sig> <seed> [<cut> <len|tw> | all] [--steps 300] [--R 2.5]
//
// Three bands that cross pairwise have a point in common as soon as the triangle of their middle lines is small
// enough: for bands of one half-width w, as soon as the triangle's inradius is at most w. At such a point one band
// is on top of the two others, so the three crossings cannot be cyclic there: a rule that makes the triangle cyclic
// cannot be drawn with flat bands from then on, well before the triangle is a point.
//
// The test (exact). Let the triangle's corners be V1, V2, V3 (points of the hyperboloid) and l_i(x) = +-<x, n_i> the
// three linear forms, signed so that l_i(V_i) > 0. Every x is sum(lambda_i V_i) and l_i(x) = lambda_i l_i(V_i); a
// point of the plane has Q(x) = -<x, x> = 1, and Q(sum lambda_i V_i) = sum lambda_i^2 + 2 sum lambda_i lambda_j
// cosh d(V_i, V_j) grows with every |lambda_i|. A point within w_i of line i for i = 1, 2, 3 has |lambda_i| <=
// sinh(w_i) / l_i(V_i), so such a point exists exactly when Q(u) >= 1 for the far corner u of that box: the u with
// l_i(u) = sinh(w_i). For equal widths this is "inradius <= w". Printed as the SLACK 1 / sqrt(Q(u)): the factor
// (to first order in the widths) by which the three bands could be widened before they have a point in common;
// below 1, they have one.
//
// Along each sweep, for every triangle of three lines in sight (three classes, the corners within R), with the
// half-widths the page gives the bands at that moment (the engine's bandOf, times the page's narrowing
// min(1, 0.032 lmin / 0.055): page.js weaveOf):
//   (A) the ALTERNATING interlacing of everything in sight: the steps at which some cyclic triangle's three bands
//       have a point in common, and how many such triangles at a step;
//   (B) on a sphere with four points, the rule "the colours in a cycle" (cyclic exactly on the triangles of three
//       colours): the least inradius and the least slack of a triangle of three colours, among everything in sight
//       and among the three shortest classes alone; the same if all three bands had their full width; and, for the
//       record, the least inradius of a triangle with two classes of one colour (acyclic under that rule).
import { surface, sliders, Follower, triangles, meet, det3, mdot, setLen, setTw, refresh, rangeOf, partOf, rankOf, WEAVE } from './dyn.mjs';

const sgn = (v) => (v < 0 ? -1 : 1);
const p0 = [Math.sinh(0.123) * Math.cos(0.7), Math.sinh(0.123) * Math.sin(0.7), Math.cosh(0.123)];
const NARROW = 0.032;                                                      // (page.js WEAVE_NARROW)
/** Line ia over line ib at their crossing, in the alternating interlacing of all the lines (one of the two): 0 / 1, null if a third line passes through the crossing. */
function over(all, ia, ib) {
  const a = all[ia].n, b = all[ib].n, X = meet(a, b), s = sgn(det3(X, a, b));
  let c = (mdot(p0, a) < 0 ? 1 : 0) ^ (-s * mdot(p0, b) < 0 ? 1 : 0);
  for (let k = 0; k < all.length; k++) { if (k === ia || k === ib) continue; const u = mdot(X, all[k].n); if (Math.abs(u) < 1e-9) return null; if (u * mdot(p0, all[k].n) < 0) c ^= 1; }
  return c;
}
/** q with <q, n_i> = v_i (the form x x + y y - w w): Cramer. */
function solve(n, v) {
  const M = n.map((r) => [r[0], r[1], -r[2]]), D = det3(M[0], M[1], M[2]);
  if (Math.abs(D) < 1e-14) return null;
  const col = (j) => det3(...M.map((r, i) => r.map((x, k) => (k === j ? v[i] : x)))) / D;
  return [col(0), col(1), col(2)];
}
/** The inradius of the triangle of three lines; the slack of three bands of half-widths w about them (below 1: a point in common). */
function inside(n, w, full) {
  const V = [meet(n[1], n[2]), meet(n[0], n[2]), meet(n[0], n[1])], s = [0, 1, 2].map((i) => sgn(mdot(V[i], n[i])));
  const q = solve(n, s);
  if (!q) return { r: 0, slack: 0, slackFull: 0 };
  const qq = -mdot(q, q), r = qq > 0 ? Math.asinh(1 / Math.sqrt(qq)) : Infinity;
  const u = solve(n, s.map((x, i) => x * Math.sinh(w[i]))), uu = -mdot(u, u);
  return { r, slack: uu > 0 ? 1 / Math.sqrt(uu) : Infinity, slackFull: r / full };
}
const least = () => ({ v: Infinity, x: null, cls: null });
const put = (m, v, x, cls) => { if (v < m.v) { m.v = v; m.x = x; m.cls = cls; } };
const show = (m, d = 4) => (Number.isFinite(m.v) ? m.v.toFixed(d) + ' at ' + m.x.toFixed(4) + (m.cls ? ' (classes ' + m.cls.join(' ') + ')' : '') : 'none');

export function sweep(sig, seed, cutId, kind, { nSteps = 300, R = 2.5 } = {}) {
  const m = surface(sig, { seed }), F = new Follower(m), nF = m.st.orders.length, sphere = !(m.st.H || 0) && !(m.st.B || 0), four = nF === 4 && sphere;
  F.deep();
  const range = kind === 'len' ? rangeOf(m) : { lo: -0.5, hi: 0.5 };
  const types = new Map();
  const typeOf = (id) => {
    if (!types.has(id)) { const Rt = 4.2, own = F.lines([id], Rt).lines.map((l) => ({ n: l.n, k: l.c })); F.tiles.grow(Rt + 0.3); const part = partOf(own, id, F.tiles.points(Rt - 0.05), nF); types.set(id, part ? rankOf(part, nF) : -9 - id); }
    return types.get(id);
  };
  const o = { steps: nSteps + 1, steps3: 0, stepsTri: 0, stepsBad: 0, most: 0, perBad: [], cyc: least(), nullBits: 0,
    c3r: least(), c3s: least(), c3f: least(), c3bad: 0, c3badFull: 0, t3r: least(), t3s: least(), t3bad: 0, t3badFull: 0, t3steps: 0, c2r: least(), widthMin: Infinity, widthMax: 0 };
  for (let i = 0; i <= nSteps; i++) {
    const v = range.lo + ((range.hi - range.lo) * i) / nSteps;
    if (kind === 'len') setLen(m, cutId, v, true); else setTw(m, cutId, v, true);
    refresh(m); F.step();
    const sight = F.inSight();
    if (sight.length < 3) continue;
    o.steps3++;
    const lens = F.lens(), wide = Math.min(1, (NARROW * F.W.lmin) / WEAVE.W0), full = WEAVE.W0 * wide;
    o.widthMin = Math.min(o.widthMin, full); o.widthMax = Math.max(o.widthMax, full);
    const top = new Set(sight.slice().sort((a, b) => lens[a] - lens[b]).slice(0, 3));
    const { lines } = F.lines(sight, R), half = new Map(sight.map((id) => [id, F.half(id) * wide]));
    const tri = triangles(lines, R);
    if (tri.length) o.stepsTri++;
    let bad = 0, b3 = 0, b3f = 0, bt = 0, btf = 0, topTri = 0;
    for (const t of tri) {
      const L = [lines[t.a], lines[t.b], lines[t.c]], cls = L.map((l) => l.c);
      if (Math.abs(t.d) <= 1e-8 * t.scale) continue;                     // three lines through one point: no triangle
      const g = inside(L.map((l) => l.n), cls.map((c) => half.get(c)), full);
      if (four) {
        const three = new Set(cls.map(typeOf)).size === 3, isTop = cls.every((c) => top.has(c));
        if (three) {
          put(o.c3r, g.r, v, cls); put(o.c3s, g.slack, v, cls); put(o.c3f, g.slackFull, v, cls);
          if (g.slack < 1) b3++; if (g.slackFull < 1) b3f++;
          if (isTop) { topTri++; put(o.t3r, g.r, v, cls); put(o.t3s, g.slack, v, cls); if (g.slack < 1) bt++; if (g.slackFull < 1) btf++; }
        } else put(o.c2r, g.r, v, cls);
      }
      if (!(g.slack < 1) && !(g.r < 0.12)) continue;
      const ov = [over(lines, t.a, t.b), over(lines, t.b, t.c), over(lines, t.c, t.a)];
      if (ov.includes(null)) { o.nullBits++; continue; }
      const cyclic = ov[0] === ov[1] && ov[1] === ov[2];
      if (cyclic) put(o.cyc, g.r, v, null);
      if (cyclic && g.slack < 1) bad++;
    }
    if (bad) { o.stepsBad++; o.most = Math.max(o.most, bad); o.perBad.push(bad); }
    if (b3) o.c3bad++; if (b3f) o.c3badFull++; if (bt) o.t3bad++; if (btf) o.t3badFull++; if (topTri) o.t3steps++;
  }
  const pb = o.perBad.sort((a, b) => a - b), pct = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : 'n/a');
  const text = [`${sig} seed ${seed} ${kind === 'len' ? 'Length' : 'Twist'} ${cutId}: ${o.steps} steps; three classes or more in sight at ${o.steps3}; a triangle in the picture at ${o.stepsTri}; a band's full half-width ${o.steps3 ? o.widthMin.toFixed(4) + (o.widthMax > o.widthMin + 1e-6 ? ' to ' + o.widthMax.toFixed(4) : '') : 'n/a'}`,
    `  A  alternating, everything in sight: steps at which a cyclic triangle's three bands have a point in common ${o.stepsBad} (${pct(o.stepsBad, o.stepsTri)} of the steps with a triangle, ${pct(o.stepsBad, o.steps)} of all); such triangles at such a step: median ${pb.length ? pb[Math.floor(pb.length / 2)] : 0}, most ${o.most}; the least inradius of a cyclic triangle ${show(o.cyc)}; small triangles left unjudged because another line passes through a corner (the alternating rule says nothing there): ${o.nullBits}`];
  if (four) text.push(`  B  three colours, everything in sight: least inradius ${show(o.c3r)}; least slack ${show(o.c3s, 3)}; steps with a point in common ${o.c3bad}; if all three had the full width: least slack ${show(o.c3f, 3)}, steps with a point in common ${o.c3badFull}`,
    `     three colours, the three shortest: steps with such a triangle ${o.t3steps}; least inradius ${show(o.t3r)}; least slack ${show(o.t3s, 3)}; steps with a point in common ${o.t3bad}; at full width ${o.t3badFull}`,
    `     two classes of one colour: least inradius ${show(o.c2r)}`);
  return { ...o, text: text.join('\n') };
}

if (process.argv[1] && process.argv[1].endsWith('small.mjs')) {
  const args = process.argv.slice(2), opt = (name, d) => { const j = args.indexOf('--' + name); if (j < 0) return d; const v = args[j + 1]; args.splice(j, 2); return v; };
  const nSteps = Number(opt('steps', 300)), R = Number(opt('R', 2.5));
  const [sig, seedText, which, kindArg] = args, seed = Number(seedText || 0);
  const todo = !which || which === 'all' ? sliders(surface(sig, { seed })) : [{ id: which, kind: kindArg }];
  for (const s of todo) {
    try { console.log(sweep(sig, seed, s.id, s.kind, { nSteps, R }).text); }
    catch (e) { console.log(`${sig} seed ${seed} ${s.kind} ${s.id}: FAILED ${String(e && e.message || e)}`); }
  }
}
