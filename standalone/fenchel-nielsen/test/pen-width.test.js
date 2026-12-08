// The pencil's width on a flat pattern (his note of Mon 7 Dec 2026, 16:04, painting 632 with a finger on a phone:
// "it's way too thick"): no wider than an eighth of the tile's inradius, as on the small hyperbolic tiles.
// The wallpapers of high order (632, 3*3, *333, 4*2, *442, *632) have a narrower bound of their own, the other
// session's of the same evening (viewSplatRadius, "High-order Euclidean wallpapers"; tested in fluid-gl.test.js):
// there that one rules, and this one everywhere else on a flat pattern, where one stroke flooded the tiles as well.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFluidDomain, viewSplatRadius, strokeSplats, FLAT_PEN, flatTileInradius } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { fromDisc } from '../src/hyp.js';

const WALLPAPERS = ['o', '2222', '333', '442', '632', '**', '*x', 'xx', '22*', '22x', '2*22', '*2222', '3*3', '*333', '4*2', '*442', '*632'];
const HIGH = ['632', '3*3', '*333', '4*2', '*442', '*632'];      // (the wallpapers whose own, narrower bound rules)
const dom = (sig) => buildFluidDomain(makeModel(parseSignature(sig)));
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
// (the scale a wallpaper opens with on a phone's picture, 426 px across: 45 px to the unit; the screen asks for a
// brush of 11 px there, and the pencil of the Jets is 0.7 of the brush)
const OPEN = { targetPx: 11, scaleE: 45 }, JETS = 0.7;

test('every wallpaper\'s tile has one area, and its inradius is taken as 0.4 of the square root of it', () => {
  for (const sig of WALLPAPERS) {
    const d = dom(sig);
    assert.equal(d.kind, 'E', sig);
    const cell = Math.abs(d.e1[0] * d.e2[1] - d.e1[1] * d.e2[0]), n = Math.max(1, d.syms.length);
    assert.ok(near(cell / n, 2, 1e-9), `${sig}: a tile of area ${cell / n}`);
    assert.ok(near(flatTileInradius(d), 0.4 * Math.SQRT2, 1e-9), `${sig}: inradius ${flatTileInradius(d)}`);
  }
  // (what the 0.4 stands for: the inradius of the shapes a tile of area 2 has)
  const right = (a, b) => (a + b - Math.hypot(a, b)) / 2;
  const a632 = Math.sqrt(4 / Math.sqrt(3)), a442 = 2, side333 = Math.sqrt(8 / Math.sqrt(3));
  const real = [right(a632, a632 * Math.sqrt(3)), right(a442, a442), side333 / (2 * Math.sqrt(3)), 0.5];
  for (const r of real) assert.ok(Math.abs(r - 0.4 * Math.SQRT2) < 0.09, `a real tile's inradius ${r.toFixed(3)} is near ${(0.4 * Math.SQRT2).toFixed(3)}`);
});

test('as a wallpaper opens, the brush is an eighth of the tile\'s inradius at most, not the screen\'s 11 px; the pencil of the Jets 0.7 of the brush', () => {
  for (const sig of WALLPAPERS) {
    const d = dom(sig), cap = FLAT_PEN * flatTileInradius(d);
    const brush = viewSplatRadius(d, [0.3, 0.2, 1], OPEN), pencil = viewSplatRadius(d, [0.3, 0.2, 1], { ...OPEN, radiusScale: JETS });
    assert.ok(near(pencil, JETS * brush), `${sig}: the pencil ${pencil} is 0.7 of the brush ${brush}`);
    if (HIGH.includes(sig)) {
      // (the narrower bound of the high orders: under this one, and still a brush)
      assert.ok(brush < cap && brush > 0.02, `${sig}: the brush ${brush} is under the tile's bound ${cap}`);
    } else {
      assert.ok(near(brush, cap), `${sig}: the brush ${brush} is the tile's bound ${cap}`);
      // on the screen: 3.2 px and 2.2 px of radius, where the screen asked for 11 and 7.7
      assert.ok(brush * OPEN.scaleE < 3.3 && pencil * OPEN.scaleE < 2.3 && pencil * OPEN.scaleE > 2);
    }
    // against the tile: a stroke's ink, some three radii and a half wide, is a sixth of the tile's breadth at most (it was over half)
    const tile = Math.SQRT2;
    assert.ok((3.4 * brush) / tile < 0.18, `${sig}: the stroke is ${(3.4 * brush / tile).toFixed(2)} of the tile`);
    assert.ok((3.4 * (OPEN.targetPx / OPEN.scaleE)) / tile > 0.5, 'the screen\'s brush would be over half the tile');
  }
});

test('zoomed in, where the tile is large on the screen, the screen\'s measure rules again; the bound never widens a brush', () => {
  const d = dom('442'), cap = FLAT_PEN * flatTileInradius(d);
  // the two measures meet where 11 px is the bound: 11 / cap px to the unit
  const meet = OPEN.targetPx / cap;
  assert.ok(meet > 150 && meet < 160, `they meet at ${meet.toFixed(0)} px to the unit`);
  for (const k of [20, 45, 100, 150]) assert.ok(near(viewSplatRadius(d, [0, 0, 1], { targetPx: 11, scaleE: k }), cap), `at ${k} px to the unit the tile's bound rules`);
  for (const k of [160, 240, 400, 900]) assert.ok(near(viewSplatRadius(d, [0, 0, 1], { targetPx: 11, scaleE: k }), 11 / k), `at ${k} px to the unit the screen's 11 px rule`);
  // (the pencil of the Jets: 0.7 of either)
  assert.ok(near(viewSplatRadius(d, [0, 0, 1], { targetPx: 11, scaleE: 400, radiusScale: JETS }), (JETS * 11) / 400));
  // (far in, the least a brush is still holds)
  assert.equal(viewSplatRadius(d, [0, 0, 1], { targetPx: 11, scaleE: 1e5 }), 0.006);
  // a brush asked wider than the print's own, the splash of a tap: the bound is wider by as much
  assert.ok(near(viewSplatRadius(d, [0, 0, 1], { ...OPEN, radiusScale: 1.5 }), 1.5 * cap));
});

test('a frieze has the bound too; a rosette, whose fluid is one square, has none', () => {
  for (const sig of ['ii', '22i', '*ii', '*22i', 'i*', 'ix', '2*i']) {
    const d = dom(sig);
    assert.equal(d.kind, 'E', sig);
    const rin = flatTileInradius(d);
    assert.ok(rin > 0.3 && rin < 1.2, `${sig}: inradius ${rin}`);
    assert.ok(near(viewSplatRadius(d, [0.1, 0.1, 1], OPEN), FLAT_PEN * rin), `${sig}: the brush is the tile's bound`);
  }
  for (const sig of ['5.', '*5.']) {
    const d = dom(sig);
    assert.ok(d.rosette, `${sig} is a rosette`);
    assert.equal(flatTileInradius(d), 0);
    // (as it was: the screen's measure, held under the print's own most)
    const most = Math.min(0.32, Math.max(d.splatRadius * 1.8, 0.16));
    assert.ok(near(viewSplatRadius(d, [0.1, 0.1, 1], OPEN), Math.min(most, OPEN.targetPx / OPEN.scaleE)), `${sig}: no bound of a tile`);
  }
  assert.equal(flatTileInradius(null), 0);
  assert.equal(flatTileInradius(dom('3333')), 0);
  assert.equal(flatTileInradius(dom('532')), 0);
});

test('a stroke on a wallpaper is laid with the bounded brush, and one on a large hyperbolic tile as it was', () => {
  const m = makeModel(parseSignature('442')), d = buildFluidDomain(m), cap = FLAT_PEN * flatTileInradius(d);
  const pk = strokeSplats(m, d, { z: [0, 0], p: [0, 0, 1] }, { z: [0.5, 0.2], p: [0.5, 0.2, 1] }, [1, 0.5, 0.1], { ...OPEN, radiusScale: JETS });
  assert.ok(pk.length >= 2 && pk.every((p) => near(p.radius, JETS * cap)), `442: ${pk.length} splats of radius ${pk[0].radius}`);
  // (a stroke of half a unit takes more splats than the wide brush's two or three did: the splats stand 0.45 of a radius apart, eight to a move at most)
  assert.equal(pk.length, 8);
  const mh = makeModel(parseSignature('3333')), dh = buildFluidDomain(mh);
  const rh = viewSplatRadius(dh, fromDisc(0.05, 0.02), { targetPx: 11, scaleAt: () => 102 });
  assert.ok(near(rh, 11 / 102), `3333: the brush is the screen's 11 px (${rh})`);
});
