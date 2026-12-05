// collars.test.js — unit tests for scene({ onlyLines: true }), _featCache compaction on tiler eviction,
// collars-h.js rims parity (optimized wantedFor/upTo/absorb vs exact everything:true), and weave.js flat Feet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, shift, refresh } from '../src/model.js';
import { scene, rims, setUhpViewport } from '../src/pattern.js';
import { tx } from '../src/hyp.js';
import { weave, linesOf } from '../src/weave.js';

test('scene(m, R, { onlyLines: true }) returns exact lines & funnels while skipping cones/corners/rows/edges/cusps/segs', () => {
  for (const sig of ['*2223', '3333', 'o33', 'of', '23i', '2222', '2*2', 'ff']) {
    const mFull = makeModel(parseSignature(sig));
    const mLines = makeModel(parseSignature(sig));

    // Both uncached and cached modes
    for (const cache of [false, true]) {
      const full = scene(mFull, 3.8, { cache });
      const slim = scene(mLines, 3.8, { cache, onlyLines: true });
      assert.equal(slim.kind, full.kind, `${sig} (cache=${cache}): kind matches`);
      assert.equal(slim.cones.length, 0, `${sig} (cache=${cache}): cones skipped`);
      assert.equal(slim.cusps.length, 0, `${sig} (cache=${cache}): cusps skipped`);
      assert.equal(slim.rows.length, 0, `${sig} (cache=${cache}): rows skipped`);
      assert.equal(slim.edges.length, 0, `${sig} (cache=${cache}): edges skipped`);
      assert.equal(slim.corners.length, 0, `${sig} (cache=${cache}): corners skipped`);
      assert.equal(slim.segs.length, 0, `${sig} (cache=${cache}): segs skipped`);
      assert.equal(slim.ideal.length, 0, `${sig} (cache=${cache}): ideal skipped`);
      assert.equal(slim.tips.length, 0, `${sig} (cache=${cache}): tips skipped`);
      assert.equal(slim.lines.length, full.lines.length, `${sig} (cache=${cache}): lines count matches exactly`);
      assert.equal((slim.funnels || []).length, (full.funnels || []).length, `${sig} (cache=${cache}): funnels count matches exactly`);
      for (let i = 0; i < full.lines.length; i++) {
        assert.equal(slim.lines[i].c, full.lines[i].c);
        assert.equal(!!slim.lines[i].mirror, !!full.lines[i].mirror);
        assert.equal(!!slim.lines[i].cross, !!full.lines[i].cross);
        assert.equal(!!slim.lines[i].arc, !!full.lines[i].arc);
      }
    }

    // Switching seamlessly from onlyLines:true back to full scene() on the SAME model must populate full features!
    if (mLines.kind === 'H' && !mLines.st.elementary) {
      const fullAfterSlim = scene(mLines, 3.8, { cache: true });
      const fullRef = scene(mFull, 3.8, { cache: true });
      assert.equal(fullAfterSlim.cones.length, fullRef.cones.length, `${sig}: full scene after onlyLines matches cones`);
      assert.equal(fullAfterSlim.corners.length, fullRef.corners.length, `${sig}: full scene after onlyLines matches corners`);
      assert.equal(fullAfterSlim.lines.length, fullRef.lines.length, `${sig}: full scene after onlyLines matches lines`);
    }
  }
});

test('model._featCache compacts stale entries when incremental tiler evicts tiles without per-frame UHP/weave thrashing', () => {
  // 1. Long steady pan stays bounded on 23i
  const m = makeModel(parseSignature('23i'));
  let maxCacheRatio = 0;
  for (let step = 0; step < 60; step++) {
    shift(m, tx(0.18));
    refresh(m);
    const sc = scene(m, 4.2, { cache: true });
    const fc = m._featCache;
    assert.ok(fc, 'incremental scene must initialize _featCache');
    const cached = fc.cones.length + fc.cusps.length + fc.ideal.length;
    const emitted = Math.max(1, sc.cones.length + sc.cusps.length + sc.ideal.length);
    maxCacheRatio = Math.max(maxCacheRatio, cached / emitted);
  }
  assert.ok(maxCacheRatio < 4.0, `_featCache must stay bounded during long pans (max cached/emitted ratio=${maxCacheRatio.toFixed(2)})`);

  // 2. 180-frame UHP Play loop (heavy frustum culling) must NOT thrash _featCache resets
  const mUhp = makeModel(parseSignature('23i'));
  setUhpViewport({ W: 1024, H: 1366, cx: 512, cy: 683, S: 420, cosA: 1, sinA: 0 });
  try {
    let uhpResets = 0, lastEp = -1;
    for (let i = 0; i < 180; i++) {
      shift(mUhp, tx(i % 60 < 30 ? 0.03 : -0.03));
      scene(mUhp, 6.2, { cache: true, uhpCull: { cosA: 1, sinA: 0, uMax: 1.5, maxDen: 420 } });
      const ep = mUhp._featCache.epoch;
      if (lastEp !== -1 && ep !== lastEp) uhpResets++;
      lastEp = ep;
    }
    assert.ok(uhpResets <= 8, `uhp-23i-chain-play 180f must not thrash _featCache (got ${uhpResets} resets)`);
  } finally {
    setUhpViewport(null);
  }

  // 3. 180-frame weave-22222 Play pan must NOT trigger spurious _featCache resets
  const mWeave = makeModel(parseSignature('22222'));
  let weaveResets = 0, lastWep = -1;
  for (let i = 0; i < 180; i++) {
    shift(mWeave, tx(0.04));
    scene(mWeave, 4.6, { cache: true });
    const ep = mWeave._featCache.epoch;
    if (lastWep !== -1 && ep !== lastWep) weaveResets++;
    lastWep = ep;
  }
  assert.ok(weaveResets <= 5, `weave-22222-play 180f must not thrash _featCache (got ${weaveResets} resets)`);
});

test('collars-h.js optimized wantedFor/upTo/absorb matches unpruned everything:true bit-close across cone, waist, mirror, cusp, corner', () => {
  for (const sig of ['3333', 'oooo', '23i', '*2223', 'o33']) {
    const m = makeModel(parseSignature(sig));
    const pruned = rims(m, {}, undefined, { fast: false, raw: true });
    const exact = rims(m, {}, undefined, { fast: false, raw: true, everything: true });
    assert.deepEqual(Object.keys(pruned).sort(), Object.keys(exact).sort(), `${sig}: identical feature keys`);
    for (const k of Object.keys(exact)) {
      const a = pruned[k].pts, b = exact[k].pts;
      assert.equal(a.length, b.length, `${sig} ${k}: point count matches`);
      let maxDiff = 0;
      for (let i = 0; i < a.length; i++) {
        for (let c = 0; c < 3; c++) maxDiff = Math.max(maxDiff, Math.abs(a[i][c] - b[i][c]));
      }
      assert.ok(maxDiff < 1e-12, `${sig} ${k}: pruned vs exact maxDiff=${maxDiff}`);
    }
  }
});

test('weave.js flat open-addressing Feet deduplicates linesOf identically across repeated calls and large radii', () => {
  const m = makeModel(parseSignature('22222'));
  const W = weave(m, null, { W0: 0.055 });
  const sc = scene(m, 4.6, { cache: false });
  const a = linesOf(m, W, sc.tiles, 4.6);
  const b = linesOf(m, W, sc.tiles, 4.6);
  assert.equal(a.length, b.length);
  assert.ok(a.length > 200);
  for (let i = 0; i < a.length; i++) {
    assert.equal(a[i].k, b[i].k);
    assert.deepEqual(a[i].n, b[i].n);
  }
});
