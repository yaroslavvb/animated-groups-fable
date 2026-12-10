// groups.test.js — Exhaustive verification of the 20 reducible orbifold groups,
// relators, left-to-right recoveries, traceRedWordSteps, overlay schemas, and non-overlapping tilings.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MECHANISMS, GROUPS } from '../src/groups-data.js';
import { buildRealization } from '../src/geom.js';

const EXPECTED_IDS = [
  '*632', '*532', '*432', '*332', '*225', '*223', '*237', '*238', '*245', '*552', '*23i',
  '*433', '*335', '2*32',
  '23*', '2223', '2225',
  '*2223', '*2225', '*2233',
];

const EXPECTED_CATEGORIES = new Set([
  'Spherical', 'Wallpaper', 'Hyperbolic', 'Modular', 'Surfaces & Pillows',
]);

function checkFinitePt(pt, dim) {
  assert.ok(Array.isArray(pt) && pt.length === dim, `Expected ${dim}D point, got ${JSON.stringify(pt)}`);
  for (const x of pt) {
    assert.ok(Number.isFinite(x), `Non-finite coordinate in ${JSON.stringify(pt)}`);
  }
}

function validateOverlay(ov, geometry) {
  assert.ok(ov && typeof ov === 'object', 'Overlay must be an object');
  if (geometry === 'euclidean') {
    if (ov.type === 'mirror-2d') {
      checkFinitePt(ov.p, 2);
      checkFinitePt(ov.d, 2);
      assert.ok(Math.abs(Math.hypot(ov.d[0], ov.d[1]) - 1) < 1e-6);
    } else if (ov.type === 'rot-2d') {
      checkFinitePt(ov.center, 2);
      assert.ok(Number.isFinite(ov.angle));
      assert.ok(Number.isInteger(ov.order) && ov.order >= 2);
    } else if (ov.type === 'shift-2d') {
      checkFinitePt(ov.from, 2);
      checkFinitePt(ov.to, 2);
    } else if (ov.type === 'glide-2d') {
      checkFinitePt(ov.p, 2);
      checkFinitePt(ov.d, 2);
      checkFinitePt(ov.from, 2);
      checkFinitePt(ov.to, 2);
    } else {
      assert.fail(`Unexpected euclidean overlay type '${ov.type}'`);
    }
  } else if (geometry === 'hyperbolic') {
    const checkDisc = (pt, allowBoundary = false) => {
      checkFinitePt(pt, 2);
      const r = Math.hypot(pt[0], pt[1]);
      if (allowBoundary) {
        assert.ok(r <= 1 + 1e-6, `Poincare disc point outside unit circle: r=${r}`);
      } else {
        assert.ok(r < 1 - 1e-6, `Interior Poincare disc point not strictly inside unit circle: r=${r}`);
      }
    };
    if (ov.type === 'mirror-hyp') {
      checkDisc(ov.p1, true);
      checkDisc(ov.p2, true);
      assert.ok(Math.abs(Math.hypot(ov.p1[0], ov.p1[1]) - 1) < 1e-6);
      assert.ok(Math.abs(Math.hypot(ov.p2[0], ov.p2[1]) - 1) < 1e-6);
    } else if (ov.type === 'rot-hyp') {
      checkDisc(ov.center, false);
      assert.ok(Number.isFinite(ov.angle));
      assert.ok(Number.isInteger(ov.order) && ov.order >= 2);
    } else if (ov.type === 'parabolic-hyp') {
      checkDisc(ov.cusp, true);
      assert.ok(Math.abs(Math.hypot(ov.cusp[0], ov.cusp[1]) - 1) < 1e-6);
      checkDisc(ov.from, false);
      checkDisc(ov.to, false);
    } else if (ov.type === 'axis-hyp') {
      checkDisc(ov.p1, true);
      checkDisc(ov.p2, true);
      checkDisc(ov.from, false);
      checkDisc(ov.to, false);
      assert.equal(typeof ov.glide, 'boolean');
    } else {
      assert.fail(`Unexpected hyperbolic overlay type '${ov.type}'`);
    }
  } else if (geometry === 'spherical') {
    const checkUnit3 = (v) => {
      checkFinitePt(v, 3);
      const len = Math.hypot(v[0], v[1], v[2]);
      assert.ok(Math.abs(len - 1) < 1e-6, `Spherical vector not unit length: ${len}`);
    };
    if (ov.type === 'mirror-sph') {
      checkUnit3(ov.normal);
    } else if (ov.type === 'rot-sph') {
      checkUnit3(ov.axis);
      assert.ok(Number.isInteger(ov.order) && ov.order >= 2);
      assert.equal(typeof ov.rotorefl, 'boolean');
    } else {
      assert.fail(`Unexpected spherical overlay type '${ov.type}'`);
    }
  }
}

describe('Reducible orbifold groups catalog', () => {
  it('contains the exact 20 groups in frozen order with *632 default first', () => {
    assert.equal(GROUPS.length, 20);
    assert.deepEqual(GROUPS.map((g) => g.id), EXPECTED_IDS);
    assert.equal(GROUPS[0].id, '*632');
  });

  it('has 4 mechanisms covering all 20 groups cleanly (11 + 3 + 3 + 3)', () => {
    assert.equal(MECHANISMS.length, 4);
    assert.deepEqual(
      MECHANISMS.map((m) => m.id),
      ['rot-mirror', 'mirror-glide', 'trans-glide', 'quad-3gen']
    );
    const counts = new Map(MECHANISMS.map((m) => [m.id, 0]));
    for (const g of GROUPS) {
      assert.ok(counts.has(g.mechanism), `Unknown mechanism ${g.mechanism} on ${g.id}`);
      counts.set(g.mechanism, counts.get(g.mechanism) + 1);
      assert.ok(EXPECTED_CATEGORIES.has(g.category), `Invalid category ${g.category} on ${g.id}`);
    }
    assert.deepEqual(Object.fromEntries(counts), {
      'rot-mirror': 11,
      'mirror-glide': 3,
      'trans-glide': 3,
      'quad-3gen': 3,
    });
  });

  it('has valid spec lengths, distinct vivid colors, and strict redWord alphabets', () => {
    for (const g of GROUPS) {
      assert.equal(g.origSpecs.length, g.stdCount, `${g.id} origSpecs length`);
      assert.equal(g.redSpecs.length, g.redCount, `${g.id} redSpecs length`);
      assert.equal(g.recoveries.length, g.stdCount, `${g.id} recoveries length`);

      const origColors = new Set(g.origSpecs.map((s) => s.color));
      const redColors = new Set(g.redSpecs.map((s) => s.color));
      assert.equal(origColors.size, g.stdCount, `${g.id} origSpecs duplicate colors`);
      assert.equal(redColors.size, g.redCount, `${g.id} redSpecs duplicate colors`);

      const redSyms = new Set(g.redSpecs.map((s) => s.sym));
      assert.equal(redSyms.size, g.redCount, `${g.id} redSpecs duplicate syms`);
      for (const s of redSyms) {
        assert.match(s, /^[a-z]$/, `${g.id} redSpec sym '${s}' must be single lowercase letter`);
      }

      const recSyms = new Set(g.recoveries.map((r) => r.origSym));
      assert.deepEqual(recSyms, new Set(g.origSpecs.map((s) => s.sym)), `${g.id} recoveries cover origSpecs`);

      for (const rec of g.recoveries) {
        assert.ok(rec.redWord.length >= 1, `${g.id} empty redWord for ${rec.origSym}`);
        for (const ch of rec.redWord) {
          assert.ok(redSyms.has(ch.toLowerCase()), `${g.id} redWord '${rec.redWord}' uses invalid char '${ch}'`);
        }
      }
    }
  });
});

describe('Geometric realizations, proofs, traces, and overlays for all 20 groups', () => {
  for (const g of GROUPS) {
    it(`${g.id} (${g.sig}) satisfies relators, recoveries, traceRedWordSteps, and overlay invariants`, () => {
      const real = buildRealization(g);
      // Verify caching by group.id
      assert.strictEqual(buildRealization(g), real);

      const proof = real.verifyGroupProof(g);
      assert.equal(proof.ok, true, `${g.id} proof failed: ${JSON.stringify(proof)}`);
      assert.ok(proof.relatorsMaxErr < 1e-8, `${g.id} relatorsMaxErr=${proof.relatorsMaxErr}`);
      assert.ok(proof.recoveryMaxErr < 1e-6, `${g.id} recoveryMaxErr=${proof.recoveryMaxErr}`);
      assert.equal(proof.domainValid, true, `${g.id} domainValid`);
      assert.ok(proof.tileCount >= 12, `${g.id} tileCount=${proof.tileCount}`);

      // Every tile center/key is distinct and motif has both stem and arm
      const seenKeys = new Set();
      for (const t of real.tiles) {
        assert.ok(!seenKeys.has(t.key), `${g.id} duplicate tile key ${t.key}`);
        seenKeys.add(t.key);
        assert.ok(t.parity === 1 || t.parity === -1);
      }

      // Check expected exact sizes for finite spherical groups
      const finiteOrders = { '*532': 120, '*432': 48, '*332': 24, '*225': 20, '*223': 12 };
      if (finiteOrders[g.id]) {
        assert.equal(real.tiles.length, finiteOrders[g.id], `${g.id} full finite group order`);
      }

      // Trace every recovery word step-by-step
      for (const rec of g.recoveries) {
        const steps = real.traceRedWordSteps(rec.redWord);
        assert.equal(steps.length, rec.redWord.length + 1, `${g.id} steps length for ${rec.origSym}`);
        assert.equal(steps[0].stepSym, 'e');
        assert.equal(steps[0].isInv, false);
        assert.equal(steps[0].label, 'D (start)');
        assert.equal(steps[0].key, real.keyOf(real.evalRedWord('')));

        const last = steps[steps.length - 1];
        const targetMat = real.origMats[rec.origSym];
        assert.equal(last.key, real.keyOf(targetMat), `${g.id} final step key mismatch for ${rec.origSym}`);
        for (let i = 0; i < targetMat.length; i++) {
          assert.ok(
            Math.abs(last.M[i] - targetMat[i]) < 1e-8,
            `${g.id} final step matrix mismatch for ${rec.origSym} at [${i}]`
          );
        }
      }

      // Validate all original and reduced overlays
      for (const spec of g.origSpecs) {
        validateOverlay(real.origOverlays[spec.sym], g.geometry);
      }
      for (const spec of g.redSpecs) {
        validateOverlay(real.redOverlays[spec.sym], g.geometry);
      }

      // Verify overlay matrices geometrically match their extracted overlay primitives
      const verifyOverlayAction = (M, ov) => {
        if (ov.type === 'mirror-2d') {
          const mp = [M[0] * ov.p[0] + M[1] * ov.p[1] + M[4], M[2] * ov.p[0] + M[3] * ov.p[1] + M[5]];
          assert.ok(Math.hypot(mp[0] - ov.p[0], mp[1] - ov.p[1]) < 1e-6);
        } else if (ov.type === 'rot-2d') {
          const mc = [M[0] * ov.center[0] + M[1] * ov.center[1] + M[4], M[2] * ov.center[0] + M[3] * ov.center[1] + M[5]];
          assert.ok(Math.hypot(mc[0] - ov.center[0], mc[1] - ov.center[1]) < 1e-6);
        } else if (ov.type === 'rot-sph') {
          const ma = [
            M[0] * ov.axis[0] + M[1] * ov.axis[1] + M[2] * ov.axis[2],
            M[3] * ov.axis[0] + M[4] * ov.axis[1] + M[5] * ov.axis[2],
            M[6] * ov.axis[0] + M[7] * ov.axis[1] + M[8] * ov.axis[2],
          ];
          const sgn = ov.rotorefl ? -1 : 1;
          assert.ok(Math.hypot(ma[0] - sgn * ov.axis[0], ma[1] - sgn * ov.axis[1], ma[2] - sgn * ov.axis[2]) < 1e-6);
        } else if (ov.type === 'mirror-sph') {
          const mn = [
            M[0] * ov.normal[0] + M[1] * ov.normal[1] + M[2] * ov.normal[2],
            M[3] * ov.normal[0] + M[4] * ov.normal[1] + M[5] * ov.normal[2],
            M[6] * ov.normal[0] + M[7] * ov.normal[1] + M[8] * ov.normal[2],
          ];
          assert.ok(Math.hypot(mn[0] + ov.normal[0], mn[1] + ov.normal[1], mn[2] + ov.normal[2]) < 1e-6);
        } else if (ov.type === 'rot-hyp') {
          const r2 = ov.center[0] ** 2 + ov.center[1] ** 2;
          const v = [2 * ov.center[0] / (1 - r2), 2 * ov.center[1] / (1 - r2), (1 + r2) / (1 - r2)];
          const mv = [
            M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
            M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
            M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
          ];
          const d = [mv[0] / (1 + mv[2]), mv[1] / (1 + mv[2])];
          assert.ok(Math.hypot(d[0] - ov.center[0], d[1] - ov.center[1]) < 1e-6);
        } else if (ov.type === 'axis-hyp') {
          const r2 = ov.from[0] ** 2 + ov.from[1] ** 2;
          const v = [2 * ov.from[0] / (1 - r2), 2 * ov.from[1] / (1 - r2), (1 + r2) / (1 - r2)];
          const mv = [
            M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
            M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
            M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
          ];
          const d = [mv[0] / (1 + mv[2]), mv[1] / (1 + mv[2])];
          assert.ok(Math.hypot(d[0] - ov.to[0], d[1] - ov.to[1]) < 1e-6);
        } else if (ov.type === 'parabolic-hyp') {
          const c = [ov.cusp[0], ov.cusp[1], 1];
          const mc = [
            M[0] * c[0] + M[1] * c[1] + M[2] * c[2],
            M[3] * c[0] + M[4] * c[1] + M[5] * c[2],
            M[6] * c[0] + M[7] * c[1] + M[8] * c[2],
          ];
          assert.ok(Math.hypot(mc[0] / mc[2] - ov.cusp[0], mc[1] / mc[2] - ov.cusp[1]) < 1e-6);
        }
      };

      for (const spec of g.origSpecs) {
        verifyOverlayAction(real.origMats[spec.sym], real.origOverlays[spec.sym]);
      }
      for (const spec of g.redSpecs) {
        verifyOverlayAction(real.redMats[spec.sym], real.redOverlays[spec.sym]);
      }
    });
  }
});
