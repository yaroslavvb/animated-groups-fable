// pattern-glue.test.js — the parts of src/pattern/glue.js that need no browser: the overlay's model (the engine's,
// with the four cone points marked alike, no print, no paper, the seals only behind the box) and the camera handed to
// the field's layer: a model point the pane draws at device px (x, y) is the model point the layer's pixel convention
// takes there (w = ((x - cx) / R, (cy - y) / R) at pixel centres -> Vinv), to rounding, for H and for 2222.
// (In the browser: dev/pattern/checks/check-align.mjs measures the drawn marks against the field's rotation centres.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPatternModel } from '../../two-features-two-handles/src/handles.js';
import { stateFor, withNumbers, activate, cardsOf } from '../../pqrs-pillows/src/state.js';
import { apply, mul } from '../../classification-of-surfaces/src/sym/geom.js';
import { overlayModel, cameraOf } from '../src/pattern/glue.js';
import { toScreen } from '../src/pattern/copies.js';

test('the overlay model: the engine\'s, marks on all four cone points, no print, no paper, seals only when asked', () => {
  for (const sig of ['2222', '3333', '2345', '2223']) {
    let st = withNumbers(stateFor(sig), { tw: 0.17 });
    st = activate(st, '02|13').state;
    const own = buildPatternModel(st), m = overlayModel(st), ml = overlayModel(st, { lines: true });
    const cones = own.A.classes.filter((c) => c.n > 1 && c.kind === 'cone').map((c) => c.id);
    assert.deepEqual([...m.marks].sort(), cones.sort());
    assert.equal(cones.length, 4);
    assert.deepEqual(m.design(m.D), []);
    assert.equal(m.paper, false);
    assert.deepEqual(m.lines, []);
    assert.ok(ml.lines.length >= 6 && ml.lines.every((l) => l.role === 'seal'));
    for (const k of ['maps', 'classes', 'cls']) assert.deepEqual(m.A[k], own.A[k]);
    assert.deepEqual(m.home, own.home);
    if (own.D.G.kind === 'E') {
      // 2222: the room the pane sizes marks by is the orbifold's own (half the shortest seal, as pillows), not the tile's
      let least = Infinity;
      for (const c of cardsOf(st)) for (const [a, b] of c.seals) least = Math.min(least, Math.hypot(a[0] - b[0], a[1] - b[1]));
      assert.ok(Math.abs(m.D.clear - 0.495 * least) < 1e-12, '2222: the orbifold\'s own room');
    }
  }
});

test('the camera: the layer\'s pixel at the pane\'s projection of a point is that point', () => {
  const frames = [
    { sig: '3333', V: null }, { sig: '2345', V: null }, { sig: '2222', V: null },
  ];
  for (const fr of frames) {
    const st = withNumbers(stateFor(fr.sig), { tw: 0.29 }), m = buildPatternModel(st), kind = m.D.G.kind;
    // a view: a slide and a turn of the model (any motion will do)
    const c = Math.cos(0.7), s = Math.sin(0.7), rot = [c, -s, 0, s, c, 0, 0, 0, 1];
    const V = kind === 'H' ? mul(rot, m.D.G.translate(m.home[1], m.D.G.origin)) : mul(rot, [1, 0, -0.3, 0, 1, 0.2, 0, 0, 1]);
    for (const dpr of [1, 2]) {
      const W = 444, H = 444, cx = W / 2, cy = H / 2, R = kind === 'H' ? 0.94 * (W / 2) : 60;
      const f = { kind, W, H, dpr, cx, cy, R, V };
      const cam = cameraOf(f);
      assert.equal(cam.W, W * dpr); assert.equal(cam.cx, cx * dpr); assert.equal(cam.R, R * dpr);
      const I = mul(Array.from(cam.Vinv), V);
      assert.ok(I.every((x, i) => Math.abs(x - [1, 0, 0, 0, 1, 0, 0, 0, 1][i]) < 1e-12), 'Vinv is the inverse of the pane\'s view');
      for (const p of m.home) {
        const [xc, yc] = toScreen(f, p), x = xc * dpr, y = yc * dpr;            // device px, continuous
        const w = [(x - cam.cx) / cam.R, (cam.cy - y) / cam.R];
        const v = kind === 'H' ? (() => { const r2 = w[0] * w[0] + w[1] * w[1]; return [2 * w[0] / (1 - r2), 2 * w[1] / (1 - r2), (1 + r2) / (1 - r2)]; })() : [w[0], w[1], 1];
        const q = apply(Array.from(cam.Vinv), v);
        const err = kind === 'H' ? Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) : Math.hypot(q[0] - p[0], q[1] - p[1]);
        assert.ok(err < 1e-9, `${fr.sig} dpr ${dpr}: the point comes back (${err})`);
      }
    }
  }
});
