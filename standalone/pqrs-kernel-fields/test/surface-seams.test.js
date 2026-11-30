// surface-seams.test.js — the print has no seam: on the REAL mesh of the solid (surface model, levels 5), the field
// (src/kf/data.js evalField, float64) on both sides of every seal agrees at 0, 1/4, 1/2, 3/4 and 1 of every border
// edge, the two sides' vertex vectors interpolated LINEARLY and normalised as the fragment shader does it; so do the
// three copies of each cone point. Half the seal edges carry points of another lift (y on one side, g y on the other):
// a linear interpolation of the vector commutes with g, so the two sides name one point of the orbifold.
// Measured (dev/surface/seams.mjs): worst 1.5e-13 over 8 states, field rms 0.52-0.57. Bound here: 1e-10.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, withNumbers, activate, CARD_KEYS } from '../../pqrs-pillows/src/state.js';
import { solidOf } from '../../pqrs-pillows/src/solid.js';
import { fieldData, evalField } from '../src/kf/data.js';
import { DEFAULT_LOOK } from '../src/kf/params.js';

const normal = (kind, y) => {
  if (kind === 'E') return [y[0] / y[2], y[1] / y[2], 1];
  const n = Math.sqrt(y[2] * y[2] - y[0] * y[0] - y[1] * y[1]);
  return [y[0] / n, y[1] / n, y[2] / n];
};
function seams(state) {
  const S = solidOf(state), M = S.mesh(5), fd = fieldData(state, DEFAULT_LOOK), kind = S.kind, perFace = M.perFace;
  const faceOf = (v) => Math.floor(v / perFace), nV = M.positions.length / 3;
  const count = new Map(), key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (let t = 0; t < M.triangles.length; t += 3) for (let c = 0; c < 3; c++) { const k = key(M.triangles[t + c], M.triangles[t + (c + 1) % 3]); count.set(k, (count.get(k) || 0) + 1); }
  const border = [...count].filter(([, c]) => c === 1).map(([k]) => k.split(',').map(Number));
  const borderV = new Set(border.flat());
  const pos = (v) => [M.positions[3 * v], M.positions[3 * v + 1], M.positions[3 * v + 2]];
  const byPos = new Map();
  for (const v of borderV) { const p = pos(v), k = p.map((x) => Math.round(x * 1e7)).join(','); if (!byPos.has(k)) byPos.set(k, []); byPos.get(k).push(v); }
  const twins = (v) => { const p = pos(v), k = p.map((x) => Math.round(x * 1e7)).join(','); return (byPos.get(k) || []).filter((u) => u !== v && faceOf(u) !== faceOf(v)); };
  const ch = (v) => [M.chart[3 * v], M.chart[3 * v + 1], M.chart[3 * v + 2]];
  const F = (y) => evalField(fd, normal(kind, y));
  let worst = 0, edges = 0, lifts = 0;
  for (const [a, b] of border) {
    let pair = null;
    for (const a2 of twins(a)) for (const b2 of twins(b)) if (faceOf(a2) === faceOf(b2) && count.get(key(a2, b2)) === 1) pair = [a2, b2];
    if (!pair || faceOf(a) > faceOf(pair[0])) continue;
    edges++;
    const [ya, yb, ya2, yb2] = [a, b, ...pair].map(ch);
    if (Math.hypot(ya[0] - ya2[0], ya[1] - ya2[1], ya[2] - ya2[2]) > 1e-9) lifts++;
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const f1 = F([0, 1, 2].map((e) => (1 - t) * ya[e] + t * yb[e])), f2 = F([0, 1, 2].map((e) => (1 - t) * ya2[e] + t * yb2[e]));
      worst = Math.max(worst, Math.hypot(f1[0] - f2[0], f1[1] - f2[1]));
    }
  }
  // the cone points: every vertex at one of the four, all its copies
  let cone = 0, copies = 0;
  for (const V of S.vertex0) {
    const at = [];
    for (let v = 0; v < nV; v++) if (Math.hypot(...pos(v).map((x, e) => x - V[e])) < 1e-7) at.push(v);
    copies += at.length;
    const f0 = F(ch(at[0]));
    for (const u of at) { const f = F(ch(u)); cone = Math.max(cone, Math.hypot(f[0] - f0[0], f[1] - f0[1])); }
  }
  return { worst, edges, lifts, cone, copies };
}

test('the field agrees across every seal and at every cone point (float64)', () => {
  const specs = [['3333'], ['3333', 3.2, 0.18], ['2345'], ['2345', 2.6, -0.31, 1], ['2223'], ['4444', 2.4, 0.4, 2], ['2222', 1.1, 0.27]];
  for (const [sig, L, tw, card] of specs) {
    let st = stateFor(sig);
    if (card) st = activate(st, CARD_KEYS[card]).state;
    if (L) st = withNumbers(st, { L, tw });
    const r = seams(st);
    assert.equal(r.edges, 192, `${sig}: 6 seals of 32 edges`);
    assert.ok(r.lifts > 60, `${sig}: seals on another lift (${r.lifts})`);
    assert.ok(r.worst < 1e-10, `${sig} ${L} ${tw} ${card}: seam mismatch ${r.worst}`);
    assert.ok(r.copies >= 12 && r.cone < 1e-10, `${sig}: cone points ${r.cone} over ${r.copies} copies`);
  }
});

// The same orbifold point wherever it is drawn: the Pattern pane shows the copy of a cone point nearest its view's
// middle, the solid one of its lifts. Around each home cone point P (pair frame), the field is invariant under the
// turn by 2 pi / n about P: F(R^k p) = F(p) on rings of 0.05 .. 0.6 own radii, every k. (The GPU halves of the check,
// each pane against this same float64 function, are dev/surface/drive.mjs readback and cone.)
import { layout } from '../../pqrs-pillows/src/flips.js';
import { radiiOf } from '../src/kf/data.js';
test('around each cone point the field is invariant under its turn (float64)', () => {
  for (const [sig, L, tw] of [['3333', 3.0, 0.17], ['2345', 2.6, 0.31], ['2223'], ['2222', 1.1, 0.21], ['4444', 2.4, 0.4]]) {
    let st = stateFor(sig);
    if (L) st = withNumbers(st, { L, tw });
    const fd = fieldData(st, DEFAULT_LOOK), lay = layout(st), slots = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)];
    const flat = fd.kind === 'E', orders = [0, 1, 2, 3].map((f) => st.orders[st.perm.indexOf(f)]), radii = radiiOf(fd.kind, orders);
    let worst = 0;
    for (let f = 0; f < 4; f++) {
      const P = slots[st.perm.indexOf(f)], n = orders[f];
      // B: the boost (E: the slide) taking the origin to P; a point at distance d and angle a from P is B (polar d, a)
      const B = flat ? (v) => [v[0] + P[0], v[1] + P[1], 1]
        : (v) => { const [x, y, z] = P, k = 1 / (1 + z); return [(1 + x * x * k) * v[0] + x * y * k * v[1] + x * v[2], x * y * k * v[0] + (1 + y * y * k) * v[1] + y * v[2], x * v[0] + y * v[1] + z * v[2]]; };
      const at = (d, a) => B(flat ? [d * Math.cos(a), d * Math.sin(a), 1] : [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)]);
      for (const share of [0.05, 0.2, 0.6]) for (let j = 0; j < 7; j++) {
        const d = share * radii[f], a = 0.3 + (2 * Math.PI * j) / 7, F0 = evalField(fd, at(d, a));
        for (let k = 1; k < n; k++) { const F1 = evalField(fd, at(d, a + (2 * Math.PI * k) / n)); worst = Math.max(worst, Math.hypot(F1[0] - F0[0], F1[1] - F0[1])); }
      }
    }
    assert.ok(worst < 1e-10, `${sig}: ${worst}`);
  }
});
