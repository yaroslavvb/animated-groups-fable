// node dev/solid/probe-lift.mjs : spherelift.js against smooth.js: a collar of the chainmail is laid on the sphere and
// followed back into the pattern. (1) each point of the path lies on the sphere where it came from; (2) the path is in
// one piece (its steps are the collar's own steps); (3) round the collar as many times as its cone point's order, it
// closes. And the same with the sphere of ANOTHER Twist under the same curves (the "fix" box).
import { smoothOf } from '../../src/smooth.js';
import { createLift } from '../../src/spherelift.js';
import { chainmailOf } from '../../src/chainmail.js';
import * as S from '../../src/state.js';
const dH = (a, b) => 2 * Math.asinh(Math.sqrt(Math.max(0, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2) / 4));
const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
for (const k of process.argv.slice(2).length ? process.argv.slice(2) : ['3333', '2345', '2222', '2223', '4444']) {
  const st0 = S.withNumbers(S.stateFor(k), { tw: 0.11 }), card0 = S.cardsOf(st0).find((c) => c.active), M0 = smoothOf(st0, card0), C0 = chainmailOf(st0, { link: true }), d = M0.kind === 'H' ? dH : dE;
  for (const tw of [0.11, 0.3, -0.42]) {
    const st = S.withNumbers(S.stateFor(k), { tw }), M = smoothOf(st, S.cardsOf(st).find((c) => c.active)), t0 = performance.now(), L = createLift(M.mesh(), M.kind, M.jumps), made = performance.now() - t0;
    const out = [];
    let ms = 0;
    for (let f = 0; f < 4; f++) {
      const cone = C0.cones[f], ring = cone.fine, turn = ring.length / cone.order, pts = [];
      // the collar, laid on the sphere of the state it was made for; round it `order` times
      for (let lap = 0; lap < cone.order; lap++) for (let i = 0; i < turn; i++) { const seg = M0.trace(ring[i], ring[(i + 1) % ring.length], 1); for (let q = 0; q + 5 < seg.length; q += 3) pts.push(seg[q], seg[q + 1], seg[q + 2]); }
      pts.push(pts[0], pts[1], pts[2]);
      const t1 = performance.now(), path = L.path(pts);
      ms += performance.now() - t1;
      let back = 0, longest = 0;
      for (let i = 0; i < path.length; i++) {
        const p = M.place(path[i]);
        back = Math.max(back, p ? Math.hypot(p[0] - pts[3 * i], p[1] - pts[3 * i + 1], p[2] - pts[3 * i + 2]) : 9);
        if (i) longest = Math.max(longest, d(path[i], path[i - 1]));
      }
      out.push(`${'PQRS'[f]}: ${path.length} pts, back on the sphere within ${back.toExponential(1)}, longest step ${longest.toFixed(3)}, closes within ${d(path[0], path[path.length - 1]).toExponential(1)} (${L.stats.edges} sheets, ${L.stats.jumps} jumps, ${L.stats.searches} searches)`);
    }
    console.log(`${k} fixed at 0.11, now ${tw}: lift made in ${made.toFixed(1)} ms, four collars in ${ms.toFixed(1)} ms\n   ${out.join('\n   ')}`);
  }
}
