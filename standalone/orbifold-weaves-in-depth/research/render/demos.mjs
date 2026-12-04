// demos.mjs — the figures drawn with render-svg.mjs from the Fenchel–Nielsen page's own bands, into out/.
//
//   node demos.mjs            writes out/<name>.svg, out/<name>.check.json (what check-png.mjs reads) and out/demos.json
//   node shoot.mjs out/a-2345.svg out/b-3333.svg out/c-o33.svg out/d-23xx.svg out/e-3333-centres.svg     the PNGs
//
// (a) 2345 at a generic state, its three shortest classes: the pile as the page draws it, beside the alternating weave
// (b) 3333, one class of each of the three ways of pairing the cone points: pile, alternating, one over and two linked
// (c) o33 at a generic state, its two shortest classes: the biaxial alternating weave
// (d) 23** at a generic state, every class the page shows: alternating, the mirrors' own bands gray
// (e) the three bands of (b) alternating, large, with a ring at every crossing that is the centre of a half turn of
//     the three bands
//
// A state is made by page-scene.mjs `generic` (the recipe's dbg2.mjs: cut into pants, Lengths and Twists moved by a
// seeded generator) and then read back from its address, so that the picture stands as the page stands it there.
// (c) and (d) are slid so that a crossing stands in the middle: their addresses carry that view (&v=).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crossings, alternate, alternationDefects, decode } from './weavelab.mjs';
import { generic, pageScene, centredOn, encode } from './page-scene.mjs';
import { renderWeave, renderRow } from './render-svg.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(HERE, 'out');
const mdot = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2];

/** The page's Weave of a surface at the seeded generic state, for a disc of radius Rpx. */
export const pageAt = (sig, seed, Rpx, keep = null) => pageScene(decode(encode(generic(sig, seed))), { Rpx, keep });
/** The same, slid so that the point pick(P) of the picture P stands in the middle (and read back from its address). */
export function pageCentred(sig, seed, Rpx, keep, pick) {
  const P0 = pageAt(sig, seed, Rpx, keep), slid = pageScene(centredOn(decode(P0.state), pick(P0)), { Rpx, keep });
  return pageScene(decode(slid.address), { Rpx, keep });
}
/**
 * The classes a figure of the surface shows: (class, k) -> whether, or null for every class the page shows. On 3333
 * one class of each of the three ways of pairing the four cone points (the shortest of each; .ks: the three, .top:
 * the blue one), on o33 the two shortest.
 */
export function shownOn(sig, seed, Rpx) {
  if (sig === 'o33') return (c, k) => k <= 1;
  if (sig !== '3333') return null;
  const first = new Map();
  for (const c of pageAt(sig, seed, Rpx).classes) if (c.rank >= 0 && !first.has(c.rank)) first.set(c.rank, c.k);
  const ks = [...first.values()];
  return Object.assign((c, k) => ks.includes(k), { ks, top: first.get(0) });
}
/** The page's Weave as the figures show it: the classes of shownOn; o33 and 23** slid so that a crossing stands in the middle. */
export function figureScene(sig, seed = 1, Rpx = 282) {
  const keep = shownOn(sig, seed, Rpx);
  return sig === 'o33' || sig === '23**' ? pageCentred(sig, seed, Rpx, keep, bestCrossing) : pageAt(sig, seed, Rpx, keep);
}
/** A scene for the renderer: the page's lines and colours, in the pile given (the page's own if none). */
export const sceneOf = (P, pile = P.pile) => ({ lines: P.lines, colors: new Map(P.classes.map((c) => [c.k, c.color])), pile });
/** Every class a group of its own, in the page's order (bottom first). */
export const apart = (P) => P.pile.flat().map((k) => [k]);
/** The alternating interlacing of the lines of the classes in `ks` (all, if none given): [{ i, j, over, p }], indices into P.lines; and how well it alternates. */
export function alternating(P, ks = null) {
  const idx = [];
  P.lines.forEach((l, i) => { if (!ks || ks.includes(l.k)) idx.push(i); });
  const sub = idx.map((i) => P.lines[i]), X = crossings(sub, P.sight);
  alternate(sub, X);
  const d = alternationDefects(sub, X.filter((x) => x.p[2] <= Math.cosh(P.sight - 1.2)));
  return { X: X.map((x) => ({ i: idx[x.i], j: idx[x.j], over: idx[x.over], p: x.p })), defects: d };
}
/** The crossing nearest the middle among those whose narrower band is widest: where a picture of the weave is best centred. */
export function bestCrossing(P) {
  const X = crossings(P.lines, P.sight - 1), w = (x) => Math.min(P.lines[x.i].half, P.lines[x.j].half), top = Math.max(...X.map(w));
  return X.filter((x) => w(x) > 0.999 * top).reduce((a, b) => (a.p[2] < b.p[2] ? a : b)).p;
}
/** How many pairs of the crossings share a point (three lines through one point). */
const shared = (X) => { let n = 0; for (let a = 0; a < X.length; a++) for (let b = a + 1; b < X.length; b++) { const u = X[a].p, v = X[b].p; if (u[2] * v[2] - u[0] * v[0] - u[1] * v[1] < 1 + 1e-10) n++; } return n; };
/** Is the half turn about the point c a symmetry of the lines that pass within r of it? (each must go to a line of its own class) */
export function halfTurnKeeps(lines, c, r = 1) {
  for (const l of lines) {
    const d = mdot(l.n, c);
    if (Math.abs(d) > Math.sinh(r)) continue;
    const im = [-l.n[0] - 2 * d * c[0], -l.n[1] - 2 * d * c[1], -l.n[2] - 2 * d * c[2]];
    if (!lines.some((q) => q.k === l.k && (Math.hypot(q.n[0] - im[0], q.n[1] - im[1], q.n[2] - im[2]) < 1e-6 || Math.hypot(q.n[0] + im[0], q.n[1] + im[1], q.n[2] + im[2]) < 1e-6))) return false;
  }
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(OUT, { recursive: true });
  const report = {};
  /** What check-png.mjs needs to know of one disc: what was asked, and which crossings the renderer says it left to the pile. */
  const discSpec = (panel, layout) => ({
    frame: { cx: layout.frame.cx, cy: layout.frame.cy, Rpx: layout.frame.Rpx }, weaveMin: 2, pile: panel.scene.pile, lines: panel.scene.lines,
    colors: Object.fromEntries(panel.scene.colors), crossings: (panel.crossings || []).map(({ i, j, over }) => ({ i, j, over })),
    unresolved: layout.stats.unresolved, cones: (panel.marks && panel.marks.cones) || [], rings: (panel.marks && panel.marks.centres) || [],
  });
  const save = (name, svg, width, panels, layouts) => {
    fs.writeFileSync(path.join(OUT, name + '.svg'), svg);
    fs.writeFileSync(path.join(OUT, name + '.check.json'), JSON.stringify({ width, discs: panels.map((p, j) => discSpec(p, layouts[j])) }));
  };
  const note = (name, P, extra) => { report[name] = { address: P.address, state: P.state, Rpx: P.Rpx, sight: +P.sight.toFixed(3), lines: P.lines.length, classes: P.classes.map((c) => ({ k: c.k, len: +c.len.toFixed(4), half: +c.half.toFixed(4), color: c.color, mirror: c.mirror, rank: c.rank })), ...extra }; };
  const row = (name, P, panels, opts, extra) => { const r = renderRow(panels, opts); save(name, r.svg, panels.length * opts.size, panels, r.layouts); note(name, P, { ...extra, bytes: r.bytes, panels: r.stats }); };
  const one = (name, P, panel, opts, extra) => { const r = renderWeave(panel.scene, panel.crossings, panel.marks, opts); save(name, r.svg, opts.size, [panel], [r.layout]); note(name, P, { ...extra, bytes: r.stats.bytes, panels: [r.stats] }); };

  // ---- (a) 2345: the pile beside the alternating weave
  {
    const P = figureScene('2345', 1, 282), A = alternating(P), marks = { cones: P.cones.map((c) => c.p) };
    row('a-2345', P, [
      { scene: sceneOf(P), marks, text: '2345: the pile, as the page draws it' },
      { scene: sceneOf(P, apart(P)), crossings: A.X, marks, text: 'the same bands, alternating' },
    ], { size: 600, label: 'The three shortest simple closed geodesics of 2345 as bands in the Poincaré disc: as a pile, and woven over and under by turns.' },
    { crossings: A.X.length, sharedPoints: shared(A.X), defects: A.defects });
  }

  // ---- (b) 3333: one class of each of the three ways of pairing the four cone points; (e) the same, large, with its hidden centres
  {
    const keep = shownOn('3333', 1, 188), { ks, top } = keep, P = figureScene('3333', 1, 188), marks = { cones: P.cones.map((c) => c.p) };
    const A = alternating(P), B = alternating(P, ks.filter((k) => k !== top));
    // (one over, two linked: the blue class over both others everywhere; the other two alternate with each other)
    const linked = B.X.concat(A.X.filter((x) => P.lines[x.i].k === top || P.lines[x.j].k === top).map((x) => ({ ...x, over: P.lines[x.i].k === top ? x.i : x.j })));
    row('b-3333', P, [
      { scene: sceneOf(P), marks, text: '3333, one band of each kind: the pile' },
      { scene: sceneOf(P, apart(P)), crossings: A.X, marks, text: 'alternating: the Borromean rings' },
      { scene: sceneOf(P, apart(P)), crossings: linked, marks, text: 'blue over both, the other two linked' },
    ], { size: 400, label: 'Three bands on 3333, one for each way of pairing the four cone points: as a pile, alternating, and with one band over two that are linked.' },
    { crossings: A.X.length, sharedPoints: shared(A.X), defects: A.defects, defectsLinked: B.defects });

    const E = figureScene('3333', 1, 564), AE = alternating(E), near = AE.X.filter((x) => x.p[2] < Math.cosh(E.sight - 1.6)), centres = near.filter((x) => halfTurnKeeps(E.lines, x.p));
    one('e-3333-centres', E, { scene: sceneOf(E, apart(E)), crossings: AE.X, marks: { cones: E.cones.map((c) => c.p), centres: centres.map((x) => x.p) } },
      { size: 1200, label: 'The three bands on 3333 woven over and under by turns; a ring marks each crossing that is the centre of a half turn of the three bands.' },
      { crossings: AE.X.length, sharedPoints: shared(AE.X), defects: AE.defects, halfTurns: { crossingsTested: near.length, centres: centres.length } });
  }

  // ---- (c) o33: the two shortest classes, alternating, a crossing in the middle
  {
    const P = figureScene('o33', 1, 564), A = alternating(P);
    one('c-o33', P, { scene: sceneOf(P, apart(P)), crossings: A.X, marks: { cones: P.cones.map((c) => c.p) } },
      { size: 1200, label: 'The two shortest simple closed geodesics of o33 as bands in the Poincaré disc, woven over and under by turns.' },
      { crossings: A.X.length, sharedPoints: shared(A.X), defects: A.defects });
  }

  // ---- (d) 23**: every class the page shows, alternating; the mirrors' own bands are gray
  {
    const P = figureScene('23**', 1, 564), A = alternating(P);
    one('d-23xx', P, { scene: sceneOf(P, apart(P)), crossings: A.X, marks: { cones: P.cones.map((c) => c.p) } },
      { size: 1200, label: 'The bands the page shows on 23**, woven over and under by turns; the two mirrors are the gray bands.' },
      { crossings: A.X.length, sharedPoints: shared(A.X), defects: A.defects });
  }

  fs.writeFileSync(path.join(OUT, 'demos.json'), JSON.stringify(report, null, 1));
  for (const [name, r] of Object.entries(report)) {
    console.log(name, r.address, '| lines', r.lines, 'crossings', r.crossings, 'at shared points', r.sharedPoints, '| not alternating', r.defects.bad, 'of', r.defects.pairs, '| bytes', r.bytes, r.halfTurns ? '| half turns ' + JSON.stringify(r.halfTurns) : '');
    r.panels.forEach((s, j) => console.log('   panel', j, JSON.stringify({ ...s, unresolved: s.unresolved.length })));
  }
}
