import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, cutsOf, setTw, setLen } from '../src/model.js';
import { FIRST, SECOND, thetaOf, laid } from './_chain-steady-helpers.js';

test('in the picture no piece of the chainmail comes or goes near the middle when a slider moves a little', () => {
  const SEEN = 3.2, NEAR = 0.2, zSeen = Math.cosh(SEEN), zNear = Math.cosh(NEAR), zAll = Math.cosh(SEEN + NEAR + 0.05);
  let tried = 0;
  for (const [name, addr] of [['his first state', FIRST], ['his second state', SECOND]]) {
    const theta = thetaOf(addr), base = decode(addr);
    for (const c of cutsOf(base)) {
      for (const [what, set, vals, step] of [['Twist', setTw, [-0.4, c.tw, 0.3], 0.0004], ['Length', setLen, [Math.max(1, c.len - 1.5), c.len], 0.001]]) {
        for (const v of vals) {
          const a = { kind: base.kind, st: structuredClone(base.st), geo: null };
          const b = { kind: base.kind, st: structuredClone(base.st), geo: null };
          set(a, c.id, v); set(b, c.id, v + step);
          const A = laid(a, theta), B = laid(b, theta);
          for (const key of Object.keys(A)) for (const [X, Y, way] of [[A, B, 'goes'], [B, A, 'comes']]) {
            const near = Y[key].filter((q) => q[2] <= zAll);
            for (let i = 0; i < X[key].length; i += 5) {
              const p = X[key][i];
              if (p[2] > zSeen) continue;
              let best = Infinity;
              for (const q of near) { const d = p[2] * q[2] - p[0] * q[0] - p[1] * q[1]; if (d < best) best = d; }
              tried++;
              assert.ok(best < zNear, `${name}: ${what} of cut ${c.id} at ${v.toFixed(3)}: a piece of the rim of ${key}, ${Math.acosh(p[2]).toFixed(2)} from the middle, ${way} (nothing of it within ${Math.acosh(Math.max(1, best)).toFixed(2)} a step on)`);
            }
          }
        }
      }
    }
  }
  assert.ok(tried > 5000, tried + ' points of rims looked for');
});
