import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import {
  computeCenterPpt,
  scoreCenterFidelity,
  measureRoiPixelation,
  auditAllFamousAnalytic,
} from '../tools/perf/jets-fidelity-audit.mjs';

test('jets-fidelity-audit: computes exact center ppt across H/S/E charts and catches Klein 2x center stretch', () => {
  const m = makeModel(parseSignature('*iii'));
  const d = buildFluidDomain(m);
  const disc = computeCenterPpt(d, 'disc', { width: 1280, height: 800, dpr: 2, dyeRes: 512, simRes: 160 });
  const klein = computeCenterPpt(d, 'klein', { width: 1280, height: 800, dpr: 2, dyeRes: 512, simRes: 160 });
  assert.ok(Math.abs(klein.dyePpt / disc.dyePpt - 2.0) < 1e-6, 'Klein stretches center by 2x vs Poincaré disc');
  // Baseline unoptimized 512 grid on full [-0.98, 0.98] domain must flag severe/pixelated center in Klein!
  const fakeWide = { ...d, domHalf: [0.98, 0.737] };
  const wideKlein = computeCenterPpt(fakeWide, 'klein', { width: 1280, height: 800, dpr: 2, dyeRes: 512, simRes: 160 });
  const ev = scoreCenterFidelity(wideKlein);
  assert.ok(ev.grade === 'severe' || ev.grade === 'pixelated', `expected *iii Klein baseline to flag pixelation, got ${ev.grade} (score=${ev.score}, ppt=${wideKlein.dyePpt})`);

  // Doubling dyeRes + tightening domHalf dramatically improves center fidelity score
  const tightKlein = computeCenterPpt({ ...d, domHalf: [0.71, 0.55] }, 'klein', { width: 1280, height: 800, dpr: 2, dyeRes: 1024, simRes: 160 });
  const evAfter = scoreCenterFidelity(tightKlein, { multiScale: true });
  assert.ok(evAfter.score > ev.score + 35, `expected major fidelity jump (${ev.score} -> ${evAfter.score})`);
});

test('jets-fidelity-audit: flags *532 low velocity cells/tile at 96^2 and rewards higher sphere simRes', () => {
  const d = buildFluidDomain(makeModel(parseSignature('*532')));
  const lo = computeCenterPpt(d, 'globe', { width: 1280, height: 800, dpr: 2, dyeRes: 512, simRes: 96 });
  const hi = computeCenterPpt(d, 'globe', { width: 1280, height: 800, dpr: 2, dyeRes: 512, simRes: 160 });
  assert.ok(lo.fundSimCells < 20, `*532 at simRes=96 has <20 velocity cells/tile (got ${lo.fundSimCells.toFixed(1)})`);
  assert.ok(hi.fundSimCells > lo.fundSimCells * 1.5, 'higher simRes scales cells/tile proportionally');
  assert.ok(scoreCenterFidelity(hi).score > scoreCenterFidelity(lo).score + 10);
});

test('jets-fidelity-audit: measureRoiPixelation distinguishes crisp fine detail from blurry upsampled patches', () => {
  const S = 64;
  const crisp = new Uint8ClampedArray(S * S * 4);
  const blurry = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const fine = Math.round(128 + 110 * Math.sin(x * 1.1 + y * 0.9));
      const coarse = Math.round(128 + 110 * Math.sin(x * 0.18 + y * 0.15));
      crisp[i] = crisp[i + 1] = crisp[i + 2] = fine; crisp[i + 3] = 255;
      blurry[i] = blurry[i + 1] = blurry[i + 2] = coarse; blurry[i + 3] = 255;
    }
  }
  const mc = measureRoiPixelation(crisp, S, S);
  const mb = measureRoiPixelation(blurry, S, S);
  assert.ok(mc.hfRatio > mb.hfRatio * 3, `crisp hfRatio (${mc.hfRatio.toFixed(3)}) should greatly exceed blurry (${mb.hfRatio.toFixed(3)})`);
  assert.ok(mc.gradMean > mb.gradMean * 3, 'crisp fine detail has much stronger 1-px gradient');
});

test('jets-fidelity-audit: sweeps all 99 famous orbifolds across every supported chart cleanly', () => {
  const rows = auditAllFamousAnalytic({ width: 1280, height: 800, dpr: 2 });
  assert.ok(rows.length >= 200, `expected >= 200 orbifold x chart combinations, got ${rows.length}`);
  assert.ok(rows.some((r) => r.ascii === '*iii' && r.chart === 'klein'), 'includes *iii/klein');
  assert.ok(rows.some((r) => r.ascii === '*532' && r.chart === 'globe'), 'includes *532/globe');
  assert.ok(rows.some((r) => r.ascii === '3*3' && r.chart === 'plane'), 'includes 3*3/plane');
});
