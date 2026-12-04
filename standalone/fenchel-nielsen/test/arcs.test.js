// A line of the pattern is laid into its path as the arc of a circle it is (arcs.js): his note of Thu 3 Dec 2026,
// "when scrolling, my lines are kind of broken ... keep lines looking smooth and round without sacrificing speed".
import test from 'node:test';
import assert from 'node:assert/strict';
import { arcOn, discLine, traceDiscLine, FLAT } from '../src/arcs.js';

/** A path that keeps what is laid into it. */
const rec = () => { const ops = []; return { ops, moveTo: (x, y) => ops.push(['M', x, y]), lineTo: (x, y) => ops.push(['L', x, y]), quadraticCurveTo: (a, b, x, y) => ops.push(['Q', a, b, x, y]), arc: (x, y, r, a0, a1, ccw) => ops.push(['A', x, y, r, a0, a1, !!ccw]) }; };
/** A normal of a line: at the distance d from the middle, its nearest point in the direction phi. */
const normal = (d, phi) => [Math.cosh(d) * Math.cos(phi), Math.cosh(d) * Math.sin(phi), Math.sinh(d)];
/** The point of the hyperboloid over a point of the screen. */
const lift = (x, y, cx, cy, Rpx) => { const u = (x - cx) / Rpx, v = -(y - cy) / Rpx, r2 = u * u + v * v; return [(2 * u) / (1 - r2), (2 * v) / (1 - r2), (1 + r2) / (1 - r2)]; };
const mdot = (n, p) => n[0] * p[0] + n[1] * p[1] - n[2] * p[2];
/** Points along what was laid from (x0, y0): [x, y] at k places of each piece. */
function along(x0, y0, op, k = 24) {
  const out = [];
  if (op[0] === 'L') for (let i = 0; i <= k; i++) out.push([x0 + ((op[1] - x0) * i) / k, y0 + ((op[2] - y0) * i) / k]);
  if (op[0] === 'Q') for (let i = 0; i <= k; i++) { const t = i / k, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; out.push([a * x0 + b * op[1] + c * op[3], a * y0 + b * op[2] + c * op[4]]); }
  if (op[0] === 'A') {
    const [, x, y, r, a0, a1, ccw] = op;
    let sweep = a1 - a0;
    if (!ccw) { while (sweep < 0) sweep += 2 * Math.PI; } else { while (sweep > 0) sweep -= 2 * Math.PI; }
    for (let i = 0; i <= k; i++) { const a = a0 + (sweep * i) / k; out.push([x + r * Math.cos(a), y + r * Math.sin(a)]); }
  }
  return out;
}

const CX = 410, CY = 590, R = 600;

test('a line in the disc: its ends are on the rim, its circle meets the rim at right angles', () => {
  for (const d of [0.01, 0.3, 1, 2.5, 5]) for (const phi of [0, 0.7, 2.1, -1.3, Math.PI]) {
    const L = discLine(normal(d, phi), CX, CY, R);
    for (const [x, y] of [[L.ax, L.ay], [L.bx, L.by]]) {
      assert.ok(Math.abs(Math.hypot(x - CX, y - CY) - R) < 1e-7, `an end on the rim (d ${d}, phi ${phi})`);
      assert.ok(Math.abs(Math.hypot(x - L.Cx, y - L.Cy) - L.R) < 1e-6 * Math.max(1, L.R), 'and on the circle');
    }
    const cc = (L.Cx - CX) ** 2 + (L.Cy - CY) ** 2;
    assert.ok(Math.abs(cc - (R * R + L.R * L.R)) < 1e-6 * cc, 'the circle meets the rim at right angles');
  }
});

test('the whole line as it is laid: every point of it is a point of the line, at rest or not (one piece, no corners)', () => {
  for (const d of [1e-7, 0.002, 0.05, 0.3, 1, 2.5, 4]) for (const phi of [0.2, 1.9, -2.6]) {
    const n = normal(d, phi), p = rec(), kind = traceDiscLine(p, n, CX, CY, R);
    assert.equal(p.ops.length, 2, 'a move and one piece');
    assert.equal(p.ops[0][0], 'M');
    assert.ok(['line', 'quad', 'arc'].includes(kind));
    let worst = 0;
    for (const [x, y] of along(p.ops[0][1], p.ops[0][2], p.ops[1], 64).slice(1, -1)) {
      const r = Math.hypot(x - CX, y - CY);
      assert.ok(r < R + 1e-6, 'inside the disc: the short way round');
      // (how far from the line, in px of the screen: the hyperbolic distance times the scale of the disc there)
      const P = lift(x, y, CX, CY, R), off = Math.abs(Math.asinh(mdot(n, P))) * (R / (1 + P[2]));
      if (off > worst) worst = off;
    }
    assert.ok(worst < 0.03, `within a thirtieth of a pixel of the line (d ${d}: ${kind}, ${worst.toExponential(1)} px)`);
  }
});

test('a line through the middle is straight; one a hair off it is a parabola, one further off the arc itself', () => {
  const kinds = [0, 1e-7, 0.01, 0.5].map((d) => traceDiscLine(rec(), normal(d, 0.4), CX, CY, R));
  assert.deepEqual(kinds, ['line', 'quad', 'quad', 'arc']);
  // (the middle's line: from rim to rim through the middle)
  const p = rec(); traceDiscLine(p, normal(0, 0.4), CX, CY, R);
  const [, ax, ay] = p.ops[0], [, bx, by] = p.ops[1];
  assert.ok(Math.abs((ax + bx) / 2 - CX) < 1e-9 && Math.abs((ay + by) / 2 - CY) < 1e-9);
});

test('arcOn: the short way round, whichever way the two points are given', () => {
  const C = [300, 200], r = 150;
  for (let i = 0; i < 40; i++) {
    const a0 = (i * 0.61) % (2 * Math.PI), span = 0.2 + ((i * 0.37) % 2.7), a1 = a0 + (i % 2 ? span : -span);
    const A = [C[0] + r * Math.cos(a0), C[1] + r * Math.sin(a0)], B = [C[0] + r * Math.cos(a1), C[1] + r * Math.sin(a1)];
    const p = rec(), kind = arcOn(p, A[0], A[1], B[0], B[1], C[0], C[1], r);
    assert.equal(kind, 'arc');
    const pts = along(A[0], A[1], p.ops[0], 32);
    assert.ok(Math.hypot(pts[0][0] - A[0], pts[0][1] - A[1]) < 1e-9 && Math.hypot(pts[32][0] - B[0], pts[32][1] - B[1]) < 1e-9, 'from a to b');
    let len = 0;
    for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    assert.ok(len < r * (span + 1e-3) && len > r * span * 0.99, `the short way: ${span.toFixed(2)} of a turn's radius, not the rest of the circle`);
  }
});

test('arcOn: a chord under FLAT of the diameter is a parabola within a fortieth of a pixel of the circle, with the circle\'s tangents', () => {
  for (const r of [2e4, 1e6, 1e9, 1e13]) for (const chord of [40, 900, 2000]) {
    const q = chord / (2 * r);
    if (!(q < FLAT)) continue;
    const half = Math.asin(q), C = [500, 300 + r], A = [C[0] - r * Math.sin(half), C[1] - r * Math.cos(half)], B = [C[0] + r * Math.sin(half), C[1] - r * Math.cos(half)];
    const p = rec(), kind = arcOn(p, A[0], A[1], B[0], B[1], C[0], C[1], r);
    assert.equal(kind, q > 1e-9 ? 'quad' : 'line');
    let worst = 0;
    for (const [x, y] of along(A[0], A[1], p.ops[0], 40)) worst = Math.max(worst, Math.abs(Math.hypot(x - C[0], y - C[1]) - r));
    // (at 1e13 px the radius itself is known to a five-hundredth of a pixel only)
    assert.ok(worst < Math.max(0.025, r * 4e-16 * 8), `chord ${chord}, radius ${r}: ${worst.toExponential(1)} px off`);
    assert.ok(worst <= (chord * FLAT ** 3) / 16 + r * 4e-15 + 1e-9, 'and within chord · FLAT³ / 16');
  }
});

test('arcOn: numbers that are none lay a straight line (and never throw)', () => {
  for (const [Cx, Cy, r] of [[NaN, 0, Infinity], [Infinity, -Infinity, Infinity], [0, 0, NaN], [0, 0, 0], [10, 10, 1]]) {
    const p = rec();
    assert.equal(arcOn(p, 0, 0, 100, 40, Cx, Cy, r), 'line');
    assert.deepEqual(p.ops, [['L', 100, 40]]);
  }
  assert.equal(discLine([0, 0, 1], CX, CY, R), null, 'a timelike vector is the normal of no line');
  assert.equal(traceDiscLine(rec(), [1, 0, 1], CX, CY, R), null, 'nor is a null one');
});

test('a normal of any length gives the same line', () => {
  const n = normal(0.8, 1.1), a = discLine(n, CX, CY, R), b = discLine(n.map((v) => v * 7.5), CX, CY, R);
  for (const k of Object.keys(a)) assert.ok(Math.abs(a[k] - b[k]) < 1e-7, k);
});

test('the half-plane\'s and the Klein disc\'s blur takes each pixel\'s moments at its own places too (the one pass)', async () => {
  const { FLOW_CHART_SHADER: src } = await import('../src/chain-gl.js');
  assert.match(src, /uniform vec2 uJit;/);
  assert.match(src, /float ph = uJit\.x > 0\.5 \? fract\(52\.9829189 \* fract\(dot\(gl_FragCoord\.xy \+ 5\.588238 \* uJit\.y, vec2\(0\.06711056, 0\.00583715\)\)\)\) : 0\.5;/);
  assert.match(src, /\(float\(j\) \+ ph\) \* invN/);
  assert.doesNotMatch(src, /\(float\(j\) \+ 0\.5\) \* invN/);
});

test('the half-plane\'s and the Klein disc\'s blur averages in linear light with linear bilinear and premultiplied-alpha preservation', async () => {
  const { FLOW_CHART_SHADER: src } = await import('../src/chain-gl.js');
  assert.match(src, /uniform float uSrcLinear;/);
  assert.match(src, /uniform float uDstLinear;/);
  assert.match(src, /vec3 srgbToLin\(vec3 c\)/);
  assert.match(src, /vec3 linToSrgb\(vec3 c\)/);
  assert.match(src, /vec4 texelToLin\(ivec2 p, ivec2 mx\)/);
  assert.match(src, /vec4 sampleLin\(vec2 uv\)/);
  assert.match(src, /vec4 encodePremul\(vec4 lin\)/);
  assert.match(src, /vec4 encodeOut\(vec4 lin\)/);
  assert.match(src, /acc \+= sampleLin\(/);
  assert.match(src, /encodeOut\(/);
});
