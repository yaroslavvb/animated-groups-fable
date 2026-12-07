// The print: commas of the orbifold, and the texture the renderer reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { form, apply, inv, dist, toDisc, fromDisc, fromKlein, onSheet } from '../src/h2.js';
import { ORBIFOLDS, buildOrbifold } from '../src/orbifolds.js';
import { buildDomain } from '../src/domain.js';
import { commaSpine, commaDiscs, marksOf, bakePrint, printSd, printBox, darkShare, GROWN, SHAPE, RANGE_TEXELS } from '../src/print.js';
import { sdfRead } from '../../src/render3d.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

test('the comma: a head, a tail that tapers, the same spine at every size', () => {
  for (const e of [0, 0.375, 1]) {
    const S = commaSpine(0.2, e, 0, 0, 144);
    near(S.R[0], 0.2, 1e-12, 'the head');
    for (let i = 1; i <= S.n; i++) assert.ok(S.R[i] <= S.R[i - 1] + 1e-12, 'the tail grows');
    near(S.R[S.n], 0.2 * SHAPE.tip, 1e-9, 'the tip');
    // steps of one length along the spine
    for (let i = 1; i <= S.n; i++) {
      const a = [S.c[3 * i - 3], S.c[3 * i - 2], S.c[3 * i - 1]], b = [S.c[3 * i], S.c[3 * i + 1], S.c[3 * i + 2]];
      near(form(b, b), -1, 1e-9); near(dist(a, b), S.length / S.n, 1e-9, 'a step of the spine');
    }
    // a small comma is the plane's: the end of its spine, in head radii, is where the Euclidean spine ends
    const T = commaSpine(1e-3, e, 0, 0, 144), end = [T.c[3 * T.n] / 1e-3, T.c[3 * T.n + 1] / 1e-3];
    const L = SHAPE.L0 + (SHAPE.L1 - SHAPE.L0) * e, Th = ((SHAPE.turn0 + (SHAPE.turn1 - SHAPE.turn0) * e) * Math.PI) / 180, m = SHAPE.late0 + (SHAPE.late1 - SHAPE.late0) * e;
    let x = 0, y = 0;
    for (let i = 0; i < 20000; i++) { const t = (i + 0.5) / 20000, a = Math.PI / 2 + Th * ((1 - m) * t + m * t * t); x += (L * Math.cos(a)) / 20000; y += (L * Math.sin(a)) / 20000; }
    near(end[0], x, 2e-3, 'the spine ends (x)'); near(end[1], y, 2e-3, 'the spine ends (y)');
  }
  // a blunter tip holds the sharper comma
  const a = commaSpine(0.1, 0.5, 1, 0), b = commaSpine(0.1, 0.5, 1, 0.3);
  for (let i = 0; i <= a.n; i++) assert.ok(b.R[i] >= a.R[i] - 1e-12);
});

for (const def of ORBIFOLDS) {
  test(`${def.id}: the commas lie whole in the default tile, a channel apart`, () => {
    const O = buildOrbifold(def), D = buildDomain(O, O.seedOf(O.presets[0])), size = Math.sqrt(D.area);
    assert.ok(GROWN[def.id], 'no commas were grown for it');
    const marks = marksOf(O).map((m) => commaDiscs(m, 96));
    assert.ok(marks.length >= 1 && marks.length <= 4);
    marks.forEach((discs, a) => {
      for (const d of discs) for (const e of D.edges) assert.ok(Math.asinh(form(d.c, e.normal)) - d.R > 0.025 * size, `comma ${a} comes too near an edge of the tile`);
      for (let b = a + 1; b < marks.length; b++) for (const d of discs) for (const f of marks[b]) assert.ok(dist(d.c, f.c) - d.R - f.R > 0.06 * size, `commas ${a} and ${b} nearly touch`);
    });
    const dark = darkShare(O, D);
    assert.ok(dark > 0.4 && dark < 0.62, `dark share ${dark}`);
  });

  test(`${def.id}: the print is the group's`, () => {
    const O = buildOrbifold(def), K = O.K, r = rng(5);
    const cells = K.cellsNear([0, 0, 1], 2.2).filter((c) => O.inG(c) && c.word.length > 0);
    assert.ok(cells.length > 10);
    let tested = 0;
    for (let i = 0; i < 260; i++) {
      const rad = 0.6 * Math.sqrt(r()), ang = 2 * Math.PI * r(), x = fromDisc(rad * Math.cos(ang), rad * Math.sin(ang));
      const q = toDisc(x), sd = printSd(O, q), f = (1 - q[0] * q[0] - q[1] * q[1]) / 2;
      const g = cells[Math.floor(r() * cells.length)].M, y = onSheet(apply(g, x)), p = toDisc(y), sd2 = printSd(O, p), f2 = (1 - p[0] * p[0] - p[1] * p[1]) / 2;
      // the chart's distance over the chart's scale is the hyperbolic distance to the outline, near it
      const h1 = sd / f, h2 = sd2 / f2;
      if (Math.abs(h1) < 0.05 && Math.abs(h2) < 0.05) { near(h1, h2, 4e-3 + 0.06 * Math.abs(h1), 'the distance to the outline at a point and at its copy'); tested++; }
      else assert.equal(Math.sign(h1), Math.sign(h2), 'a point and its copy in different tones');
    }
    assert.ok(tested > 20);
  });

  test(`${def.id}: the texture of a tile's print`, () => {
    const O = buildOrbifold(def);
    for (const pr of O.presets) {
      const D = buildDomain(O, O.seedOf(pr)), P = bakePrint(O, D, { size: 256 }), box = P.box, tex = P.tex, r = rng(9);
      assert.equal(P.mode, 3); assert.equal(tex.data.length, 256 * 256);
      near(tex.range, (RANGE_TEXELS * box[2]) / 256, 1e-12);
      near(P.O[0], box[0], 1e-6); near(P.O[1], box[1], 1e-6); near(P.I[0], 1 / box[2], 1e-3 / box[2]);
      const read = (q) => sdfRead(tex, (q[0] - box[0]) / box[2], (q[1] - box[1]) / box[2]);
      // the tile lies inside the square, the field's reach away from its sides
      const n = D.poly.length;
      for (let i = 0; i < n; i++) for (let k = 0; k < 8; k++) {
        const a = D.poly[i], b = D.poly[(i + 1) % n], t = k / 8, q = toDisc(fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])));
        for (const c of [0, 1]) assert.ok(q[c] - box[c] > 2 * tex.range && box[c] + box[2] - q[c] > 2 * tex.range, `${pr.name}: the tile touches the side of its print's square`);
      }
      // texel centres hold the true distance, up to the texture's own step; and both tones are there
      let dark = 0, light = 0;
      for (let k = 0; k < 400; k++) {
        const i = Math.floor(r() * 256), j = Math.floor(r() * 256), q = [box[0] + ((i + 0.5) / 256) * box[2], box[1] + ((j + 0.5) / 256) * box[2]];
        const v = tex.data[j * 256 + i], sd = printSd(O, q), want = Math.max(1, Math.min(255, Math.round(128 + (127 * sd) / tex.range)));
        assert.ok(Math.abs(v - want) <= 1, `${pr.name}: texel ${i}, ${j} holds ${v}, the print says ${want}`);
        if (v < 128) dark++; else light++;
      }
      assert.ok(dark > 60 && light > 60, `${pr.name}: ${dark} dark and ${light} light texels`);
      // along a zipper the two sides read the same tone: the print goes across the seam
      let seams = 0;
      D.edges.forEach((e, i) => {
        if (e.kind !== 'cut') return;
        const a = D.poly[i], b = D.poly[(i + 1) % n], gi = inv(e.g);
        for (let k = 1; k < 24; k++) {
          const t = k / 24, x = fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])), y = onSheet(apply(gi, x));
          const s1 = read(toDisc(x)), s2 = read(toDisc(y));
          if (Math.abs(s1) < 0.35 * tex.range || Math.abs(s2) < 0.35 * tex.range) continue;
          assert.equal(Math.sign(s1), Math.sign(s2), `${pr.name}: the print breaks at a zipper`);
          seams++;
        }
      });
      assert.ok(D.classes === 0 || seams > 10, `${pr.name}: only ${seams} points of the seams were away from an outline`);
    }
  });
}

test('baking a print is quick', () => {
  for (const def of ORBIFOLDS) {
    const O = buildOrbifold(def), D = buildDomain(O, O.seedOf(O.presets[0]));
    bakePrint(O, D);
    const t0 = performance.now(), P = bakePrint(O, D), ms = performance.now() - t0;
    console.log(`  ${def.id}: 512², ${P.discs} discs, ${ms.toFixed(0)} ms; square ${printBox(D).map((x) => x.toFixed(3)).join(' ')}`);
    assert.ok(ms < 1500);
  }
});
