// node dev/solid/probe-smooth2.mjs [k ...] : the round sphere of smooth.js against the pattern: (1) is the print the
// right way round (a triangle that is counter-clockwise seen from outside: is it counter-clockwise in the pattern's
// plane too, as the solid's are?), (2) does every collar of the chainmail go round its own cone point and no other
// (the arc from its cone point to another one crosses it an odd number of times).
import { smoothOf } from '../../src/smooth.js';
import { solidOf } from '../../src/solid.js';
import { chainmailOf } from '../../src/chainmail.js';
import * as S from '../../src/state.js';
const det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const hand = (mesh) => {
  let pos = 0, neg = 0;
  const C = mesh.corners;
  for (let t = 0; t < C.length; t += 9) { const d = det([C[t], C[t + 1], C[t + 2]], [C[t + 3], C[t + 4], C[t + 5]], [C[t + 6], C[t + 7], C[t + 8]]); if (d > 1e-12) pos++; else if (d < -1e-12) neg++; }
  return `${pos} counter-clockwise in the plane, ${neg} clockwise`;
};
/** Do the arcs a-b and c-d of the unit sphere cross? */
const arcsCross = (a, b, c, d) => {
  const n1 = cross(a, b), n2 = cross(c, d);
  let t = cross(n1, n2);
  const l = Math.hypot(t[0], t[1], t[2]);
  if (l < 1e-14) return false;
  t = t.map((x) => x / l);
  const on = (p, q, n, x) => dot(cross(p, x), n) > 0 && dot(cross(x, q), n) > 0;
  return (on(a, b, n1, t) && on(c, d, n2, t)) || (on(a, b, n1, t.map((x) => -x)) && on(c, d, n2, t.map((x) => -x)));
};
for (const k of process.argv.slice(2).length ? process.argv.slice(2) : ['3333', '2345', '2223', '2222', '2246']) for (const tw of [0.07, 0.31]) {
  const st = S.withNumbers(S.stateFor(k), { tw }), card = S.cardsOf(st).find((c) => c.active), M = smoothOf(st, card, { radius: 1 });
  let line = `${k} tw ${tw}: sphere ${hand(M.mesh())}`;
  if (tw === 0.07) { const sol = solidOf(st); line += `; solid ${hand(sol.mesh(4))}`; }
  for (const link of [false, true]) {
    const C = chainmailOf(st, { link });
    const res = [];
    for (let f = 0; f < 4; f++) {
      const cone = C.cones[f];
      if (!cone || cone.ring.length < 3) { res.push(`${'PQRS'[f]}: no ring`); continue; }
      const ring = cone.fine && cone.fine.length >= 3 ? cone.fine : cone.ring, turn = ring.length / cone.order, pts = [];
      for (let i = 0; i < turn; i++) { const seg = M.trace(ring[i], ring[i + 1 === ring.length ? 0 : i + 1], 1); for (let q = 0; q + 2 < seg.length - 3; q += 3) pts.push([seg[q], seg[q + 1], seg[q + 2]]); }
      const me = M.cones.find((c) => c.feature === f).p, n = pts.length;
      const closing = Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1], pts[0][2] - pts[n - 1][2]);
      let longest = 0;
      for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; longest = Math.max(longest, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }
      const odd = M.cones.filter((c) => c.feature !== f).map((c) => { let x = 0; for (let i = 0; i < n; i++) if (arcsCross(pts[i], pts[(i + 1) % n], me, c.p)) x++; return `${'PQRS'[c.feature]}${x}`; });
      res.push(`${'PQRS'[f]}: ${n} pts, longest step ${longest.toFixed(3)}, crossings to ${odd.join(' ')}`);
    }
    line += `\n   ${link ? 'linked' : 'chain '}: ${res.join('; ')}`;
  }
  console.log(line);
}
