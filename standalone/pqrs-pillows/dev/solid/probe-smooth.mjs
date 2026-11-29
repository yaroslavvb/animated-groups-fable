// node dev/solid/probe-smooth.mjs [k ...] : the round sphere of smooth.js in numbers: its mesh (all triangles face
// outward?), where the cone points stand, how a Twist moves them, and that a point of the mesh is placed back where it is.
import { smoothOf } from '../../src/smooth.js';
import * as S from '../../src/state.js';
for (const k of process.argv.slice(2).length ? process.argv.slice(2) : ['3333', '2345', '2223', '2222']) for (const tw of [0, 0.2]) {
  const st = S.withNumbers(S.stateFor(k), { tw }), card = S.cardsOf(st).find((c) => c.active), t0 = performance.now(), M = smoothOf(st, card, { radius: 1 }), mesh = M.mesh(), ms = performance.now() - t0;
  let inward = 0, off = 0, worst = 0, n = 0;
  const P = mesh.positions, T = mesh.triangles;
  for (let t = 0; t < T.length; t += 3) {
    const a = [P[3 * T[t]], P[3 * T[t] + 1], P[3 * T[t] + 2]], b = [P[3 * T[t + 1]], P[3 * T[t + 1] + 1], P[3 * T[t + 1] + 2]], c = [P[3 * T[t + 2]], P[3 * T[t + 2] + 1], P[3 * T[t + 2] + 2]];
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const area = Math.hypot(nx, ny, nz), dot = nx * (a[0] + b[0] + c[0]) + ny * (a[1] + b[1] + c[1]) + nz * (a[2] + b[2] + c[2]);
    if (area > 1e-9 && dot < 0) inward++;
  }
  for (let v = 0; v < P.length / 3; v += 7) {
    // a corner's point of the pair frame, placed again: where the mesh has it
    const tri = Math.floor((v * 3) % (T.length)), corner = tri - (tri % 1);
    const y = [mesh.corners[3 * corner], mesh.corners[3 * corner + 1], mesh.corners[3 * corner + 2]], vi = T[corner], p = M.place(y);
    if (!p) { off++; continue; }
    worst = Math.max(worst, Math.hypot(p[0] - P[3 * vi], p[1] - P[3 * vi + 1], p[2] - P[3 * vi + 2])); n++;
  }
  console.log(`${k} tw ${tw}: ${P.length / 3} points, ${T.length / 3} triangles (${inward} face inward), ${ms.toFixed(1)} ms; ${n} corners placed again within ${worst.toExponential(1)} (${off} not placed); cones ${M.cones.map((c) => `${'PQRS'[c.feature]}(${c.p.map((x) => x.toFixed(2)).join(',')})`).join(' ')}; degenerate ${M.degenerate}`);
}
