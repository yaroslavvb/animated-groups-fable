// seams.mjs — the field on both sides of every seal of the real mesh, in float64 (src/kf/data.js evalField, or the
// stand-in with KF=proto). For each border edge of a face, its twin edge on the face across (matched by position),
// the field at 0, 1/4, 1/2, 3/4, 1 of the way along both, from the vertices' pair-frame points interpolated LINEARLY
// and normalised (exactly what the fragment shader does). Also the three copies of each cone point.
//   node seams.mjs [sig[:L:tw[:card]] ...]
import { stateFor, withNumbers, activate, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { solidOf } from '../../../pqrs-pillows/src/solid.js';

const KF = process.env.KF === 'proto' ? await import('./kf-proto/data.js') : await import('../../src/kf/data.js');
const P = await import(process.env.KF === 'proto' ? './kf-proto/params.js' : '../../src/kf/params.js');

export function normal(kind, y) {
  if (kind === 'E') return [y[0] / y[2], y[1] / y[2], 1];
  const n = Math.sqrt(y[2] * y[2] - y[0] * y[0] - y[1] * y[1]);
  return [y[0] / n, y[1] / n, y[2] / n];
}
export function seamCheck(state, look, { levels = 5 } = {}) {
  const S = solidOf(state), M = S.mesh(levels), fd = KF.fieldData(state, look), kind = S.kind;
  const nV = M.positions.length / 3, perFace = M.perFace, n = M.n;
  const faceOf = (v) => Math.floor(v / perFace);
  // border edges: an edge of a triangle used once within its face
  const count = new Map(), key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (let t = 0; t < M.triangles.length; t += 3) for (let c = 0; c < 3; c++) { const a = M.triangles[t + c], b = M.triangles[t + (c + 1) % 3]; const k = key(a, b); count.set(k, (count.get(k) || 0) + 1); }
  const border = [...count].filter(([, c]) => c === 1).map(([k]) => k.split(',').map(Number));
  // vertices by position (the twin of a border vertex on the face across)
  const pos = (v) => [M.positions[3 * v], M.positions[3 * v + 1], M.positions[3 * v + 2]];
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-9;
  const twinsOf = (v) => { const p = pos(v), out = []; for (let u = 0; u < nV; u++) if (u !== v && faceOf(u) !== faceOf(v) && near(pos(u), p)) out.push(u); return out; };
  const twinCache = new Map(), twins = (v) => { if (!twinCache.has(v)) twinCache.set(v, twinsOf(v)); return twinCache.get(v); };
  const ch = (v) => [M.chart[3 * v], M.chart[3 * v + 1], M.chart[3 * v + 2]];
  const F = (y) => KF.evalField(fd, normal(kind, y));
  let worst = 0, sum2 = 0, cnt = 0, edges = 0, otherLift = 0, rms2 = 0, rmsN = 0;
  for (const [a, b] of border) {
    const ta = twins(a), tb = twins(b);
    let pair = null;
    for (const a2 of ta) for (const b2 of tb) if (faceOf(a2) === faceOf(b2) && count.get(key(a2, b2)) === 1) pair = [a2, b2];
    if (!pair || faceOf(a) > faceOf(pair[0])) continue;              // each seal edge once
    edges++;
    const [a2, b2] = pair, ya = ch(a), yb = ch(b), ya2 = ch(a2), yb2 = ch(b2);
    if (Math.hypot(ya[0] - ya2[0], ya[1] - ya2[1], ya[2] - ya2[2]) > 1e-9) otherLift++;
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const y1 = [0, 1, 2].map((e) => (1 - t) * ya[e] + t * yb[e]), y2 = [0, 1, 2].map((e) => (1 - t) * ya2[e] + t * yb2[e]);
      const f1 = F(y1), f2 = F(y2), d = Math.hypot(f1[0] - f2[0], f1[1] - f2[1]);
      worst = Math.max(worst, d); sum2 += d * d; cnt++; rms2 += f1[0] * f1[0] + f1[1] * f1[1]; rmsN++;
    }
  }
  // the cone points: the vertex copies at each of the four
  let coneWorst = 0, copies = 0;
  for (let f = 0; f < 4; f++) {
    const p = S.place ? null : null;
    void p;
  }
  for (let v = 0; v < nV; v++) {
    const tw = twins(v);
    if (tw.length < 2) continue;                                       // a cone point lies on three faces
    copies++;
    const f0 = F(ch(v));
    for (const u of tw) { const f1 = F(ch(u)); coneWorst = Math.max(coneWorst, Math.hypot(f0[0] - f1[0], f0[1] - f1[1])); }
  }
  return { edges, otherLift, worst, rms: Math.sqrt(sum2 / cnt), fieldRms: Math.sqrt(rms2 / rmsN), points: cnt, coneCopies: copies, coneWorst, atoms: fd.stats && fd.stats.atoms };
}

if (process.argv[1] && process.argv[1].endsWith('seams.mjs')) {
  const specs = process.argv.slice(2).length ? process.argv.slice(2) : ['3333', '3333:3.2:0.18', '2345', '2345:2.6:-0.31:1', '2223', '4444:2.4:0.4:2', '2222', '2222:1.1:0.27'];
  for (const spec of specs) {
    const [sig, L, tw, card] = spec.split(':');
    let st = stateFor(sig);
    if (card) st = activate(st, CARD_KEYS[Number(card)]).state;
    if (L) st = withNumbers(st, { L: Number(L), tw: Number(tw) });
    const t0 = performance.now(), r = seamCheck(st, P.DEFAULT_LOOK);
    console.log(`${spec.padEnd(18)} seal edges ${r.edges} (${r.otherLift} on another lift), ${r.points} points: worst ${r.worst.toExponential(2)}, rms ${r.rms.toExponential(2)} (field rms ${r.fieldRms.toFixed(3)}); cone-point copies ${r.coneCopies}: worst ${r.coneWorst.toExponential(2)}; atoms ${r.atoms}; ${(performance.now() - t0).toFixed(0)} ms`);
  }
}
