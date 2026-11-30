// symbols.test.js — the four cone points' symbols (src/symbols.js): their outlines, the embossed picture the page
// draws in place of "P3", and the stud that lies on the round sphere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SYMBOL_NAMES, outlineOf, symbolSvg, symbolHtml, studOf, STUD_TINT, STUD_EDGE, STUD_PALETTE, STUD_SIZE, STUD_HEIGHT } from '../src/symbols.js';
import { CHAIN_PALETTE, MARK_DISC, MARK_CORNERS } from '../src/chainmail-layer.js';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const area = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - a[1] * b[0]; } return s / 2; };

test('four symbols: a disc, a square, a lozenge, a triangle, counter-clockwise round their middle', () => {
  assert.deepEqual(SYMBOL_NAMES, ['disc', 'square', 'diamond', 'triangle']);
  for (let f = 0; f < 4; f++) {
    const O = outlineOf(f, 4);
    assert.equal(O.length, f === 0 ? 32 : 4 * MARK_CORNERS[f].length);
    assert.ok(area(O) > 1.5, `${SYMBOL_NAMES[f]}: counter-clockwise, of a size (${area(O)})`);
    // its middle is the cone point itself
    const cx = O.reduce((s, p) => s + p[0], 0) / O.length, cy = O.reduce((s, p) => s + p[1], 0) / O.length;
    assert.ok(Math.abs(cx) < 1e-9 && Math.abs(cy) < 0.02, `${SYMBOL_NAMES[f]}: centred (${cx}, ${cy})`);
    for (const p of O) assert.ok(Math.hypot(p[0], p[1]) <= 1.33 && Math.hypot(p[0], p[1]) >= 0.5);
  }
  // the disc is round; the triangle points up
  for (const p of outlineOf(0, 3)) assert.ok(Math.abs(Math.hypot(p[0], p[1]) - MARK_DISC) < 1e-12);
  assert.deepEqual(MARK_CORNERS[3][0], [0, 1.18]);
  // the lozenge is no square on its corner: it is half again as tall as it is wide, so it is told from the square
  // whichever way a stud of it lies on the sphere
  const [bottom, right] = MARK_CORNERS[2];
  assert.ok(Math.abs(bottom[1]) / right[0] >= 1.4);
});

test('a symbol as the page draws it: an embossed picture in the cone point\'s colour, its name kept as text', () => {
  for (let f = 0; f < 4; f++) {
    const svg = symbolSvg(f);
    assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>') && svg.includes('aria-hidden="true"'));
    assert.ok(svg.includes(`var(--pq-cone-${f},${CHAIN_PALETTE.light.cones[f]})`), 'the sheet\'s colour, or the palette\'s');
    assert.ok(svg.includes(CHAIN_PALETTE.light.shadow) && svg.includes(CHAIN_PALETTE.light.lit) && svg.includes(CHAIN_PALETTE.light.shade), 'a shadow, a lit line, a shaded line');
    assert.equal((svg.match(/<path /g) || []).length, 4);
    assert.ok(!/NaN|undefined|url\(/.test(svg));
    assert.ok(symbolSvg(f, { dark: true }).includes(CHAIN_PALETTE.dark.cones[f]));
    const html = symbolHtml(f, `${'PQRS'[f]}3`);
    assert.match(html, new RegExp(`^<span class="pq-sym" data-cone="${f}" title="${'PQRS'[f]}3"><svg .*</svg><span class="pq-vh">${'PQRS'[f]}3</span></span>$`));
  }
  // the four pictures are four different ones
  assert.equal(new Set([0, 1, 2, 3].map((f) => symbolSvg(f))).size, 4);
  assert.ok(symbolHtml(1, 'a<b&"c').includes('a&lt;b&amp;&quot;c'), 'a name is written as text');
});

test('a stud: the symbol as a raised plate lying on the sphere, every triangle facing outward', () => {
  for (const c of [[0, -0.74, -0.67], [0.6, 0.2, 0.77], [-0.3, 0.9, 0.1], [0, 0, 1], [0.02, 0, -1]]) for (let f = 0; f < 4; f++) {
    const R = 1.7, S = studOf(f, c, R), P = S.positions, T = S.triangles, n = Math.hypot(...c), u = c.map((x) => x / n);
    assert.equal(S.tints.length, T.length / 3);
    assert.deepEqual([...new Set(S.tints)].sort((a, b) => a - b), [STUD_TINT + f, STUD_EDGE]);
    assert.ok(Math.max(...T) === P.length / 3 - 1 && Math.min(...T) === 0);
    let highest = 0;
    for (let v = 0; v < P.length; v += 3) {
      const r = Math.hypot(P[v], P[v + 1], P[v + 2]);
      assert.ok(r > R && r <= R * (1 + 1.2 * STUD_HEIGHT), `on the sphere or a little above it (${r / R})`);
      highest = Math.max(highest, r);
      // within the mark's reach of the cone point
      assert.ok(Math.acos(Math.min(1, dot([P[v] / r, P[v + 1] / r, P[v + 2] / r], u))) < 1.75 * STUD_SIZE);
    }
    assert.ok(highest > R * (1 + 0.9 * STUD_HEIGHT), 'its top stands above the sphere');
    for (let t = 0; t < T.length; t += 3) {
      const a = [P[3 * T[t]], P[3 * T[t] + 1], P[3 * T[t] + 2]], b = [P[3 * T[t + 1]], P[3 * T[t + 1] + 1], P[3 * T[t + 1] + 2]], d = [P[3 * T[t + 2]], P[3 * T[t + 2] + 1], P[3 * T[t + 2] + 2]];
      const nrm = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0], d[1] - a[1], d[2] - a[2]]);
      assert.ok(dot(nrm, a) > 0, `${SYMBOL_NAMES[f]}: a triangle faces outward`);
    }
    // its outlines: the rim round its foot, on the sphere, and the crown round its top; closed chains of its shape
    assert.equal(S.rim.length, S.crown.length);
    assert.ok(S.rim.length >= 3 * 12);
    for (let i = 0; i < S.rim.length; i += 3) assert.ok(Math.hypot(S.rim[i], S.rim[i + 1], S.rim[i + 2]) < Math.hypot(S.crown[i], S.crown[i + 1], S.crown[i + 2]));
    assert.ok(Math.hypot(S.centre[0] - R * u[0], S.centre[1] - R * u[1], S.centre[2] - R * u[2]) < 1e-12);
  }
  // a triangle points to the pole: its apex is its northernmost point (away from the poles themselves)
  const S = studOf(3, [0.6, 0.2, 0.3], 1), top = [];
  for (let i = 0; i < S.crown.length; i += 3) top.push(S.crown[i + 2]);
  assert.equal(top.indexOf(Math.max(...top)), 0, 'the outline begins at the apex, and the apex is highest');
  // the renderer's palette: the four cone colours, then the dark rim
  assert.equal(STUD_PALETTE.length, 5);
  assert.deepEqual(STUD_PALETTE[0].front.map((x) => Math.round(255 * x)), [0, 114, 178]);
  assert.equal(STUD_EDGE - STUD_TINT, 4);
});
