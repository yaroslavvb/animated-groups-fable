// where a lifted path breaks: 2345 fixed at Twist 0.11, the sphere at 0.3, the collar of S
import { smoothOf } from '../../src/smooth.js';
import { createLift } from '../../src/spherelift.js';
import { chainmailOf } from '../../src/chainmail.js';
import * as S from '../../src/state.js';
const d = (a, b) => 2 * Math.asinh(Math.sqrt(Math.max(0, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2) / 4));
const [k, tw0, tw, f] = [process.argv[2] || '2345', Number(process.argv[3] || 0.11), Number(process.argv[4] || 0.3), Number(process.argv[5] || 3)];
const st0 = S.withNumbers(S.stateFor(k), { tw: tw0 }), M0 = smoothOf(st0, S.cardsOf(st0).find((c) => c.active)), C0 = chainmailOf(st0, { link: true });
const st = S.withNumbers(S.stateFor(k), { tw }), M = smoothOf(st, S.cardsOf(st).find((c) => c.active)), L = createLift(M.mesh(), M.kind, M.jumps);
const cone = C0.cones[f], ring = cone.fine, turn = ring.length / cone.order, pts = [];
const laps = Number(process.argv[6] || 1);
for (let lap = 0; lap < laps; lap++) for (let i = 0; i < turn; i++) { const seg = M0.trace(ring[i], ring[(i + 1) % ring.length], 1); for (let q = 0; q + 5 < seg.length; q += 3) pts.push(seg[q], seg[q + 1], seg[q + 2]); }
const path = L.path(pts);
console.log('cones now', M.cones.map((c) => 'PQRS'[c.feature] + '(' + c.p.map((x) => x.toFixed(3)).join(',') + ')').join(' '));
for (let i = 1; i < path.length; i++) {
  const step = d(path[i], path[i - 1]), p = M.place(path[i]), off = p ? Math.hypot(p[0] - pts[3 * i], p[1] - pts[3 * i + 1], p[2] - pts[3 * i + 2]) : 9;
  if (step > 0.2 || off > 0.01) console.log(`i ${i} (lap ${Math.floor(i / (pts.length / 3 / laps))}, far ${Math.acosh(path[i][2]).toFixed(1)}): sphere (${[pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]].map((x) => x.toFixed(4)).join(', ')}) step ${step.toFixed(3)} off ${off.toExponential(1)}; before (${[pts[3 * i - 3], pts[3 * i - 2], pts[3 * i - 1]].map((x) => x.toFixed(4)).join(', ')}); nearest cone ${Math.min(...M.cones.map((c) => Math.hypot(c.p[0] - pts[3 * i], c.p[1] - pts[3 * i + 1], c.p[2] - pts[3 * i + 2]))).toFixed(4)}`);
}
console.log(path.length, 'points', JSON.stringify(L.stats));
