// quasi.mjs <nnnn> — the special shapes of a sphere with four equal cone points (3333, 4444, ..., iiii), with the
// page's own engine:
//   (1) the DEFAULT shape (Twist 0): which line system the classes in sight make;
//   (2) the shape where the three shortest classes are equally long (found by moving the one Length and the one
//       Twist): is it the quasiregular tiling 3.3n.3.3n?
// Prints lengths, crossing angles, the spacing of the crossings along a line, the faces, and the same numbers from
// the triangle group (2, 3, 3n) for comparison.
//
//   node quasi.mjs 3333      node quasi.mjs 4444      node quasi.mjs iiii

import { build, arrange, xmatrix, faces, gaps, areaD, modelOf, weave, encode, bandOf, setLen, setTw, refresh, mdot, mcross, footOf, isCentre } from './orb.mjs';

const sig = process.argv[2] || '3333';
const f5 = (x) => (Number.isFinite(x) ? x.toFixed(5) : String(x));
const deg = (x) => ((x * 180) / Math.PI).toFixed(3) + '°';

function shapeOf(L, tw) {
  const m = modelOf(sig), id = Object.keys(m.st.cuts)[0];
  if (L !== null) { setLen(m, id, L, true); setTw(m, id, tw, true); refresh(m); }
  return m;
}
const lensOf = (m, opts = { W0: 0.055, CUT: 2.6, FADE0: 2.5 }) => weave(m, null, opts).classes.filter((c) => c.simple).map((c) => c.len).sort((a, b) => a - b);

/** The arrangement of the classes ks: angles at the crossings, spacing along the lines, faces. */
function describe(m, W, ks, label) {
  let S = build(m, { R: 3, W, only: ks });
  S = build(m, { R: S.Rf + 1.6, W, only: ks });
  const sel = (k) => ks.includes(k), A = arrange(S, sel, S.Rf + 1.0), M = xmatrix(S, A);
  const angles = new Map(), spacing = new Map();
  for (const v of A.verts) { if (v.lost) continue; const a = Math.min(v.angle, Math.PI - v.angle); const key = (a * 180 / Math.PI).toFixed(3); angles.set(key, (angles.get(key) || 0) + 1); }
  // spacing: along every line, the distances between neighbouring crossing points (well inside the window)
  const along = new Map();
  A.verts.forEach((v) => { if (v.lost) return; for (const i of v.lines) { let a = along.get(i); if (!a) along.set(i, a = []); a.push(v.p); } });
  for (const [i, pts] of along) {
    const n = S.lines[i].n, f = footOf(n), T = mcross(n, f), pos = pts.map((p) => Math.atanh(mdot(T, p) / -mdot(f, p))).sort((a, b) => a - b);
    for (let q = 1; q < pos.length; q++) { if (Math.abs(pos[q]) > S.Rf + 0.3 || Math.abs(pos[q - 1]) > S.Rf + 0.3) continue; const d = pos[q] - pos[q - 1]; if (d < 1e-7) continue; const key = d.toFixed(5); spacing.set(key, (spacing.get(key) || 0) + 1); }
  }
  const F = faces(S, sel, { Rx: S.R - 0.15 });
  const t = new Map();
  for (const f of F.faces) { const key = f.kind === 'cone' ? `disc round a cone point of order ${f.order}, ${f.sides} sides (${f.sides * f.order} in the plane)` : f.kind === 'cusp' ? `disc round a cusp, ${f.sides} sides` : f.kind === 'disc' ? `disc, ${f.sides} sides` : f.kind; t.set(key, (t.get(key) || 0) + 1); }
  let centres = 0;
  for (const o of M.orbits.values()) if (isCentre(S, o.rep.p, sel, 0.8)) centres++;
  console.log(`  ${label}: classes ${ks.join(',')} (lengths ${ks.map((k) => f5(W.classes[k].len)).join(', ')})`);
  console.log(`    orbits of crossing points ${M.V} (${centres} at centres of half turns of the picture); general position ${M.general}${M.multi.length ? '; ' + M.multi.map((e) => e.mult + ' lines through a point, classes ' + e.classes.join(',') + ': ' + e.n + ' orbit(s)').join('; ') : ''}`);
  console.log(`    X: ${[...M.X].map(([k, v]) => k + ':' + v).join(' ')}`);
  console.log(`    crossing angles (the smaller one): ${[...angles].sort().map(([a, n]) => a + '° x' + n).join(', ')}`);
  console.log(`    distances between neighbouring crossings along a line: ${[...spacing].sort().map(([d, n]) => d + ' x' + n).join(', ')}`);
  console.log(`    faces on the orbifold: ${F.ok ? [...t].map(([k, v]) => v + ' x ' + k).join('; ') + '; area ' + (F.area === null ? '-' : f5(F.area)) + ' of ' + f5(areaD(S)) : 'undecided (' + F.why + ')'}`);
  const g = ks.map((k) => gaps(S, k));
  console.log(`    half the least distance between two lines of a class: ${g.map((x) => f5(x.gap / 2)).join(', ')}; least distance from a line to a cone point off it: ${g.map((x) => f5(x.clear)).join(', ')}`);
}

// (1) the default shape
{
  const m = modelOf(sig), W = weave(m, null, { W0: 0.055 });
  const sight = W.classes.map((c, k) => k).filter((k) => bandOf(W, k).half > 0);
  console.log(`## ${sig}, the default shape ${encode(m)}`);
  console.log(`  classes in sight: ${sight.map((k) => f5(W.classes[k].len)).join(', ')}`);
  describe(m, W, sight.slice(0, 2), 'the two shortest');
  if (sight.length > 2) describe(m, W, sight.slice(0, 3), 'the three shortest');
  if (sight.length > 3) describe(m, W, sight.slice(0, 4), 'all four in sight');
}

// (2) the shape with three equally long shortest classes. At a given Length the second and third shortest classes are
// equally long at some Twist t*(L) (bisection on the difference of the two shortest transversals); then L is moved
// until that common length is L.
{
  const id = '1';
  const trans = (L, tw) => { const m = shapeOf(L, tw), W = weave(m, null, { W0: 0.055, CUT: 3, FADE0: 2.9 }); const cutLen = m.st.cuts[Object.keys(m.st.cuts)[0]].len; const rest = W.classes.filter((c) => c.simple && c.cut === undefined).map((c) => c.len).sort((a, b) => a - b); return { cutLen, rest }; };
  // scan the Twist at the default Length: where do the two shortest transversals tie?
  const L0 = modelOf(sig).st.cuts[Object.keys(modelOf(sig).st.cuts)[0]].len;
  console.log(`\n## ${sig}: the Twist at which the two shortest transversals are equally long (Length ${f5(L0)})`);
  for (const tw of [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5]) { const r = trans(L0, tw); console.log(`  Twist ${tw.toFixed(2)}: transversals ${r.rest.slice(0, 3).map(f5).join(', ')}`); }
  // the tie is at Twist 1/4 (checked to 1e-9 below); the Length where the tie equals the cut
  const tieAt = (L) => { const r = trans(L, 0.25); return r.rest[0] - L; };
  let lo = 1.2, hi = 6;
  for (let i = 0; i < 70; i++) { const mid = (lo + hi) / 2; if (tieAt(mid) > 0) lo = mid; else hi = mid; }
  const L = (lo + hi) / 2, r = trans(L, 0.25);
  console.log(`  at Twist 0.25 the two shortest transversals are ${f5(r.rest[0])} and ${f5(r.rest[1])} (difference ${Math.abs(r.rest[0] - r.rest[1]).toExponential(2)}); they equal the cut at Length ${L.toFixed(6)}`);
  const m = shapeOf(L, 0.25), W = weave(m, null, { W0: 0.055 });
  const sight = W.classes.map((c, k) => k).filter((k) => bandOf(W, k).half > 0);
  console.log(`\n## ${sig}, the shape with three equally long classes ${encode(m)}`);
  console.log(`  classes in sight: ${sight.map((k) => f5(W.classes[k].len)).join(', ')}; kept ${W.classes.length}: ${W.classes.map((c) => f5(c.len)).join(', ')}`);
  describe(m, W, sight.slice(0, 3), 'the three shortest');
  if (sight.length > 3) describe(m, W, sight, 'all in sight');
  // the triangle group (2, 3, 3n): the tiling 3.3n.3.3n
  const n = sig[0] === 'i' ? Infinity : Number(sig[0]), q = 3 * n, p = 3;
  const cq = Number.isFinite(q) ? Math.cos(Math.PI / q) : 1, sq = Number.isFinite(q) ? Math.sin(Math.PI / q) : 0;
  const ap = Math.acosh(cq / Math.sin(Math.PI / p)), s = 2 * Math.asinh(Math.sinh(ap) * Math.sin(Math.PI / p));
  // the triangle's corner: sin(alpha/2) = cos(pi/p) / cosh(s/2)
  const alpha = 2 * Math.asin(Math.cos(Math.PI / p) / Math.cosh(s / 2));
  // the q-gon: from its middle to a corner a_q (cosh a_q = cos(pi/p) / sin(pi/q)), to a side r (tanh r = tanh a_q cos(pi/q))
  const aq = Number.isFinite(q) ? Math.acosh(Math.cos(Math.PI / p) / sq) : Infinity, inQ2 = Number.isFinite(q) ? Math.atanh(Math.tanh(aq) * cq) : Infinity;
  console.log(`  theory, the tiling 3.${Number.isFinite(q) ? q : '∞'}.3.${Number.isFinite(q) ? q : '∞'} (triangle group 2 3 ${Number.isFinite(q) ? q : '∞'}): edge s = ${f5(s)}, 4 s = ${f5(4 * s)}, 3 s = ${f5(3 * s)}; the triangle's corner ${deg(alpha)} (the other angle at a crossing ${deg(Math.PI - alpha)}); from the middle of a ${Number.isFinite(q) ? q : '∞'}-gon to its corners ${f5(aq)}, to its sides ${f5(inQ2)}`);
}
