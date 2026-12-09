import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBlurPlan } from '../src/chain-gl.js';

test('resolveBlurPlan bounds 2D Euclidean tent span below lattice Nyquist collapse while keeping low-speed shutter=2 intact', () => {
  const frameT = 1 / 60;
  const open = 2 * frameT;

  // 442 lattice at zoom=1 (~176 px) and zoom=0.5 (~88 px), plus 4*2 (~124.6 px)
  const lat442 = { mode: 2, e1: [176, 0], e2: [0, 176], inv: [1 / 176, 0, 0, 1 / 176] };
  const lat442Zoom05 = { mode: 2, e1: [88, 0], e2: [0, 88], inv: [1 / 88, 0, 0, 1 / 88] };
  const lat4s2 = { mode: 2, e1: [124.6, 0], e2: [0, 124.6], inv: [1 / 124.6, 0, 0, 1 / 124.6] };
  const lat2222 = { mode: 2, e1: [240, 0], e2: [0, 240], inv: [1 / 240, 0, 0, 1 / 240] };

  // Moderate scroll on *2222 (43.5 px/f -> travelPx = 87 px under shutter=2) stays completely uncapped
  const p2222 = resolveBlurPlan({ kind: 'E', open, frameT, tent: true, lattice: lat2222 }, 87);
  assert.equal(p2222.passes, 2);
  assert.equal(p2222.tent, true);
  assert.ok(Math.abs(p2222.tentT - frameT) < 1e-12, 'moderate *2222 scroll keeps full 1-frame tentT');

  // Fast diagonal fling on 442 (travelPx = 220 px -> 110 px/f) caps tentTravel at <= 0.48 * 176 + eps
  const p442Fling = resolveBlurPlan({ kind: 'E', open, frameT, tent: true, lattice: lat442 }, 220);
  assert.equal(p442Fling.tent, true);
  assert.ok(220 * (p442Fling.tentT / open) <= 0.48 * 176 + 1e-6, '442 fling tent span capped cleanly');
  assert.ok(p442Fling.taps1 >= 11 && p442Fling.taps2 >= 12);

  // Zoomed-out 442 scroll (travelPx = 100 px at zoom=0.5, lattice=88 px) caps tentTravel <= 0.48 * 88
  const p442Z05 = resolveBlurPlan({ kind: 'E', open, frameT, tent: true, lattice: lat442Zoom05 }, 100);
  assert.ok(100 * (p442Z05.tentT / open) <= 0.48 * 88 + 1e-6, '442 zoom=0.5 scroll capped cleanly');

  // 4*2 fast scroll (lattice=124.6 px) caps tentTravel <= 0.48 * 124.6
  const p4s2 = resolveBlurPlan({ kind: 'E', open, frameT, tent: true, lattice: lat4s2 }, 156);
  assert.ok(156 * (p4s2.tentT / open) <= 0.48 * 124.6 + 1e-6, '4*2 fast scroll capped cleanly');

  // Low-tier 1-pass mode also caps openEff on periodic Euclidean lattices
  const p1 = resolveBlurPlan({ kind: 'E', open, frameT, passes: 1, lattice: lat4s2 }, 156);
  assert.equal(p1.passes, 1);
  assert.ok(156 * (p1.openEff / open) <= 0.60 * 124.6 + 1e-6, '1-pass mode caps blur span on 4*2');

  // Hyperbolic / non-lattice motion is never capped by Euclidean lattice period
  const pH = resolveBlurPlan({ kind: 'H', open, frameT, tent: true, lattice: null }, 220);
  assert.ok(Math.abs(pH.tentT - frameT) < 1e-12, 'hyperbolic tentT remains uncapped');
});

test('resolveBlurPlan adaptive tent scales taps above 12 so fast 24-48 px/f scrolls keep tapGap <= 1.5 px while respecting low-tier kTaps', () => {
  const frameT = 1 / 60;
  const open = 2 * frameT;
  const latO = { mode: 2, e1: [221, 0], e2: [0, 221], inv: [1 / 221, 0, 0, 1 / 221] };

  for (const stepPx of [24, 36, 40]) {
    const plan = resolveBlurPlan(
      { kind: 'E', open, frameT, tent: true, taps: 12, lattice: latO },
      2 * stepPx,
      { kTaps: 12, kPasses: 2, adaptive: true, allowTent: true },
    );
    assert.equal(plan.passes, 2);
    assert.equal(plan.tent, true);
    assert.ok(plan.taps1 > 12, `step=${stepPx}: expected taps1 > 12, got ${plan.taps1}`);
    assert.equal(plan.taps2, plan.taps1 + 1);
    assert.ok(stepPx / plan.taps1 <= 1.5, `step=${stepPx}: Pass-1 tapGap=${(stepPx / plan.taps1).toFixed(2)} must be <= 1.5 px`);
    assert.ok(stepPx / plan.taps2 <= 1.5, `step=${stepPx}: Pass-2 tapGap=${(stepPx / plan.taps2).toFixed(2)} must be <= 1.5 px`);
  }

  // Tier 1/2 low-budget knob (kTaps < 12) stays bounded by kTaps
  const lowTier = resolveBlurPlan(
    { kind: 'E', open, frameT, tent: true, taps: 12, lattice: latO },
    80,
    { kTaps: 8, kPasses: 2, adaptive: true, allowTent: true },
  );
  assert.ok(lowTier.taps1 <= 8 && lowTier.taps2 <= 9, `low-tier kTaps=8 must stay bounded (got ${lowTier.taps1}/${lowTier.taps2})`);
});
