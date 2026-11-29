import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, doCut, setTw, setLen, piecesOf, cutsOf } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { commaPolys, sizesFor, framesOf, retie } from '../src/commas.js';
import { apply, mul, dist } from '../src/hyp.js';
import { rng } from './support.js';

/** One marked point of every comma within reach of the centre (the first corner of each comma's outline), by cone point. */
function commaPoints(m, theta, size, R = 3) {
  const sc = scene(m, R + 1.2), C = framesOf(m, theta), out = m.st.orders.map(() => []);
  for (const c of sc.cones) {
    const polys = commaPolys(m.st.orders[c.f], size[c.f], m.kind), M = mul(c.T, C[c.f]);
    for (const poly of polys) { const p = apply(M, poly[0]); if (m.kind === 'H' ? p[2] < Math.cosh(R) : Math.hypot(p[0], p[1]) < R) out[c.f].push(p); }
  }
  return out;
}
const far = (kind, p, q) => (kind === 'H' ? dist(p, q) : Math.hypot(p[0] - q[0], p[1] - q[1]));
function same(kind, A, B, Rin, tol) {
  for (const [X, Y] of [[A, B], [B, A]]) for (let f = 0; f < X.length; f++) for (const p of X[f]) {
    if (kind === 'H' ? p[2] > Math.cosh(Rin) : Math.hypot(p[0], p[1]) > Rin) continue;
    let best = Infinity;
    for (const q of Y[f]) best = Math.min(best, far(kind, p, q));
    if (best > tol) return `cone point ${f}: a comma moved by ${best.toExponential(2)}`;
  }
  return null;
}

test('a cone point of order p carries p commas, each a closed outline that keeps clear of the point', () => {
  for (const p of [2, 3, 5, 9]) for (const kind of ['H', 'E']) {
    const polys = commaPolys(p, 0.5, kind);
    assert.equal(polys.length, p);
    for (const poly of polys) { assert.ok(poly.length > 20); for (const q of poly) { const r = kind === 'H' ? Math.asinh(Math.hypot(q[0], q[1])) : Math.hypot(q[0], q[1]); assert.ok(r > 0.05 && r < 0.5, 'within the comma\'s size: ' + r); } }
  }
});

test('a Cut does not move a comma; a Twist and a Length carry the commas with their cone points', () => {
  const R = rng(23);
  for (const sig of [[3, 3, 3, 3], [2, 2, 2, 3], [2, 3, 4, 5], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6], [2, 2, 2, 2]]) {
    const m = makeModel(sig), size = sizesFor(m);
    let theta = sig.map(() => 0);
    assert.ok(size.every((s) => s >= 0.16 && s <= 0.66));
    for (let step = 0; step < 5; step++) {
      const big = piecesOf(m).filter((p) => p.ends.length >= 4);
      if (!big.length) break;
      const piece = big[Math.floor(R() * big.length)], x = piece.ends[Math.floor(R() * piece.ends.length)];
      let y = piece.ends[Math.floor(R() * piece.ends.length)];
      while (y === x) y = piece.ends[Math.floor(R() * piece.ends.length)];
      const before = { kind: m.kind, st: m.st, geo: m.geo }, A = commaPoints(m, theta, size);
      const r = doCut(m, x, y);
      theta = retie(before, m, theta);
      assert.equal(same(m.kind, A, commaPoints(m, theta, size), 2.6, 1e-5), null, `${sig.join('')} step ${step}`);
      // moving the new cut: every comma keeps its distance from its own cone point (it is carried, not reshaped)
      setTw(m, r.id, 0.3 * (R() - 0.5)); setLen(m, r.id, cutsOf(m).find((c) => c.id === r.id).len * (0.9 + 0.2 * R()));
      const sc = scene(m, 2.5), C = framesOf(m, theta);
      for (const c of sc.cones.slice(0, 30)) { const p = apply(mul(c.T, C[c.f]), commaPolys(sig[c.f], size[c.f], m.kind)[0][0]); const d = far(m.kind, p, c.p), want = far(m.kind, commaPolys(sig[c.f], size[c.f], m.kind)[0][0], m.kind === 'H' ? [0, 0, 1] : [0, 0, 1]); assert.ok(Math.abs(d - want) < 1e-7); }
    }
  }
});
