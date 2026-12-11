// "Time + Color": where the generator that is drawn carries points of the canvas (tc-over.js, `carry`), the map that
// tools/tc-period.mjs measures the film's symmetry with on every geometry.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createTcOverlay } from '../src/tc-over.js';
import { apply3, mul3, invIso } from '../src/tc-group.js';

const onH = (q) => [q[0], q[1], Math.hypot(1, q[0], q[1])];
const near = (a, b, tol, what) => assert.ok(a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < tol, `${what}: ${JSON.stringify(a)} against ${JSON.stringify(b)}`);

/** An overlay on a canvas that draws nothing, over a picture of the kind asked. */
function overlayOn({ kind, model, domain, group, disc, P }) {
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const canvas = { getContext: () => ctx, clientWidth: 400, clientHeight: 400, width: 400, height: 400, hidden: true };
  return createTcOverlay({
    canvas, getModel: () => model, getDomain: () => domain, getGroup: () => ({ kind, p0: group.p0, faces: [] }), getDisc: () => disc,
    picToDom: () => P, ink: () => ({ home: '#fff', image: '#ff0', halo: '#000' }),
  });
}

test('nothing is carried while no generator is drawn', () => {
  const disc = { toPoint: (x, y) => ({ p: [(x - 200) / 100, -(y - 200) / 100, 1] }), toScreen: (p) => [200 + 100 * p[0], 200 - 100 * p[1]] };
  const over = overlayOn({ kind: 'E', model: { kind: 'E', st: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, domain: { kind: 'E', inv: [1, 0, 0, 1], e1: [1, 0], e2: [0, 1] }, group: { p0: [0, 0, 1] }, disc, P: {} });
  assert.equal(over.carry([[10, 10]]), null);
});

test('the plane: a mirror, a quarter turn and a glide carry the canvas as they carry the plane, through a view that is turned and slid', () => {
  const c = Math.cos(0.4), s = Math.sin(0.4);
  const V = [c, -s, 0.23, s, c, -0.31, 0, 0, 1];             // (the picture's own turn and slide)
  const disc = { toPoint: (x, y) => ({ p: [(x - 200) / 100, -(y - 200) / 100, 1] }), toScreen: (p) => [200 + 100 * p[0], 200 - 100 * p[1]] };
  const model = { kind: 'E', st: { view: V } }, domain = { kind: 'E', inv: [1 / 3, 0, 0, 1 / 3], e1: [3, 0], e2: [0, 3] }, group = { p0: [0.1, 0.2, 1] };
  const over = overlayOn({ kind: 'E', model, domain, group, disc, P: {} });
  const toCanvas = (x) => disc.toScreen(apply3(V, x)), Vi = invIso('E', V), toPlane = (q) => apply3(Vi, disc.toPoint(q[0], q[1]).p);
  const pts = [[200, 200], [120, 260], [310, 90]];
  for (const [name, M] of [['mirror', [-1, 0, 0.6, 0, 1, 0, 0, 0, 1]], ['quarter turn', [0, -1, 1, 1, 0, 0, 0, 0, 1]], ['glide', [1, 0, 0.5, 0, -1, 0.2, 0, 0, 1]]]) {
    over.show(M);
    const got = over.carry(pts);
    // (the piece's copy nearest the middle is the one drawn: the generator is taken there by a slide of the grid of
    // symmetries that cost nothing, here by none, the middle of the picture standing in the piece's own cell)
    pts.forEach((q, i) => near(got[i], toCanvas(apply3(M, toPlane(q))), 1e-9, `${name}, point ${i}`));
    if (name === 'mirror') over.carry(got).forEach((q, i) => near(q, pts[i], 1e-9, `the mirror twice, point ${i}`));
    over.hide();
  }
});

test('the hyperbolic plane: a mirror of the disc carries the canvas by the disc\'s own map, twice is nothing, and what lies beyond the reach is left out', () => {
  // the Poincaré disc on a canvas of 400 px
  const disc = {
    toPoint: (x, y) => { const u = (x - 200) / 190, v = -(y - 200) / 190, r2 = u * u + v * v; if (!(r2 < 0.9998)) return null; const k = 2 / (1 - r2); return { p: [k * u, k * v, (1 + r2) / (1 - r2)] }; },
    toScreen: (p) => [200 + 190 * p[0] / (1 + p[2]), 200 - 190 * p[1] / (1 + p[2])],
  };
  // (the picture's frame against the domain's: a slide along x)
  const d = 0.3, PM = [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)];
  const over = overlayOn({ kind: 'H', model: { kind: 'H' }, domain: { kind: 'H' }, group: { p0: [0, 0, 1] }, disc, P: { M: PM } });
  // a mirror in the line at the distance 0.5 from the origin, across x: its normal n, the map x - 2 <x, n> n (Minkowski)
  const n = [Math.cosh(0.5), 0, Math.sinh(0.5)];
  const M = [1 - 2 * n[0] * n[0], -2 * n[0] * n[1], 2 * n[0] * n[2], -2 * n[1] * n[0], 1 - 2 * n[1] * n[1], 2 * n[1] * n[2], -2 * n[2] * n[0], -2 * n[2] * n[1], 1 + 2 * n[2] * n[2]];
  over.show(M);
  const pts = [[200, 200], [230, 170], [150, 240], [260, 260]];
  const got = over.carry(pts);
  const Pi = invIso('H', PM);
  pts.forEach((q, i) => {
    const x = onH(apply3(PM, disc.toPoint(q[0], q[1]).p)), want = disc.toScreen(onH(apply3(Pi, onH(apply3(M, x)))));
    near(got[i], want, 1e-7, `point ${i}`);
  });
  over.carry(got).forEach((q, i) => near(q, pts[i], 1e-6, `the mirror twice, point ${i}`));
  // the reach: a point near the rim is left out, and so is a point whose copy is near the rim
  const far = over.carry([[200, 200], [385, 200]], 1.2);
  assert.ok(far[1] === null, 'a point beyond the reach');
  const close = over.carry([[200, 200]], 0.05);
  assert.ok(close[0] === null, 'a point whose copy lies beyond the reach');
  assert.ok(mul3(M, M).every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-9), '(the mirror is one)');
});

test('the sphere: a turn carries the globe\'s near side, and a point whose copy is on the far side is left out', () => {
  // a globe seen straight on: the picture's point p is drawn at (p0, p1) when p2 > 0
  const disc = {
    toPoint: (x, y) => { const u = (x - 200) / 180, v = -(y - 200) / 180, r2 = u * u + v * v; return r2 < 1 ? { p: [u, v, Math.sqrt(1 - r2)] } : null; },
    toScreen: (p) => (p[2] < 0 ? null : [200 + 180 * p[0], 200 - 180 * p[1]]),
  };
  const view = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const over = overlayOn({ kind: 'S', model: { kind: 'S' }, domain: { kind: 'S', group: [[1, 0, 0, 0, 1, 0, 0, 0, 1]] }, group: { p0: [0, 0, 1] }, disc, P: { view } });
  // a third of a turn about the axis towards the eye
  const a = 2 * Math.PI / 3, Mz = [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
  over.show(Mz);
  const got = over.carry([[200, 200], [290, 200]]);
  near(got[0], [200, 200], 1e-9, 'the pole stays');
  near(got[1], [200 + 90 * Math.cos(a), 200 - 90 * Math.sin(a)], 1e-9, 'a point a third of the way round');
  over.hide();
  // half a turn about the upright axis: the near side goes to the far side
  over.show([-1, 0, 0, 0, 1, 0, 0, 0, -1]);
  assert.deepEqual(over.carry([[230, 200], [10, 10]]), [null, null], 'a copy on the far side, and a point off the globe');
});
