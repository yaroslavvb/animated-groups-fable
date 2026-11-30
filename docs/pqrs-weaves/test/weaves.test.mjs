import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CARD_KEYS, GH, GE, keyOf, signatureOf, kindOf, apply, mul, hypToDisc,
  psuBoostX, psuRotate, psuMul, psuToSO21, getTiles, invH, inv,
} from '../pqrs-engine.mjs';
import {
  SOLUTIONS,
  createWeaveState,
  stepWeaveOrders,
  setWeaveOrders,
  getWeaveCards,
  applyWeaveInput,
  getWeaveTiles,
  buildWeaveScene,
  measureSceneJump,
  isWeaveStateSafe,
  computeSafeTwistRange,
  computeOptimalTwistLength,
  clampWeaveStateToSafe,
} from '../weave-math.mjs';

const SIGNATURES = ['2222', '3333', '2223', '2233', '2345', '4444'];
const ALL_SIGNATURES = ['2222', '3333', '3332', '2223', '2233', '2345', '4444'];
const PROTOTYPES = ['stratified', 'plain-cloth', 'kagome-offset', 'modular-fan', 'voronoi-chainmail'];

function transformScene(scene, M, kind) {
  const G = kind === 'H' ? GH : GE;
  return {
    ...scene,
    ribbons: scene.ribbons.map((r) => ({
      ...r,
      pts: r.pts.map((p) => G.norm(apply(M, p))),
    })),
  };
}

test('SOLUTIONS metadata matches contract', () => {
  assert.deepEqual(
    SOLUTIONS.map((s) => s.id),
    ['stratified', 'plain-cloth', 'kagome-offset', 'modular-fan', 'voronoi-chainmail', 'baseline'],
  );
  for (const s of SOLUTIONS) {
    assert.equal(typeof s.short, 'string');
    assert.equal(typeof s.title, 'string');
    assert.equal(typeof s.summary, 'string');
    assert.equal(typeof s.supportsExtendedTwist, 'boolean');
    assert.equal(typeof s.isBaseline, 'boolean');
  }
});

test('createWeaveState, stepWeaveOrders, setWeaveOrders, and getWeaveCards work across signatures', () => {
  let ws = createWeaveState([2, 2, 2, 2]);
  assert.equal(signatureOf(ws), '2222');
  assert.equal(kindOf(ws), 'E');

  ws = stepWeaveOrders(ws, 3, +1);
  assert.equal(signatureOf(ws), '2223');
  assert.equal(kindOf(ws), 'H');

  ws = setWeaveOrders(ws, [2, 3, 4, 5]);
  assert.equal(signatureOf(ws), '2345');

  const cards = getWeaveCards(ws);
  assert.equal(cards.length, 3);
  assert.deepEqual(cards.map((c) => c.key), CARD_KEYS);
  assert.equal(cards.filter((c) => c.active).length, 1);
});

test('All 5 prototypes satisfy minClearanceZ > 0.25, sameLayerConflicts === 0, escherCycles === 0 across all 6 signatures', () => {
  for (const sig of SIGNATURES) {
    const ws = createWeaveState(sig.split('').map(Number));
    const tiles = getWeaveTiles(ws, { radius: kindOf(ws) === 'H' ? 4.4 : 6.5, max: 350 });
    for (const solId of PROTOTYPES) {
      const scene = buildWeaveScene(solId, ws, tiles, {});
      assert.equal(scene.solutionId, solId);
      assert.ok(scene.ribbons.length > 0, `${solId} on ${sig} should emit ribbons`);
      assert.ok(
        scene.metrics.minClearanceZ > 0.25,
        `${solId} on ${sig} minClearanceZ=${scene.metrics.minClearanceZ} should be > 0.25`,
      );
      assert.equal(
        scene.metrics.sameLayerConflicts,
        0,
        `${solId} on ${sig} should have 0 sameLayerConflicts (got ${scene.metrics.sameLayerConflicts})`,
      );
      assert.equal(
        scene.metrics.escherCycles,
        0,
        `${solId} on ${sig} should have 0 escherCycles`,
      );
    }

    // Also test at tw = -0.25 and tw = +0.25
    for (const tw of [-0.25, 0.25]) {
      const wsTw = applyWeaveInput(ws, keyOf(ws), { tw }, { lockMarking: true }).wState;
      const tilesTw = getWeaveTiles(wsTw, { radius: kindOf(wsTw) === 'H' ? 4.4 : 6.5, max: 350 });
      for (const solId of PROTOTYPES) {
        const scene = buildWeaveScene(solId, wsTw, tilesTw, {});
        assert.ok(scene.metrics.minClearanceZ > 0.25, `${solId} ${sig} tw=${tw} minClearanceZ=${scene.metrics.minClearanceZ}`);
        assert.equal(scene.metrics.sameLayerConflicts, 0, `${solId} ${sig} tw=${tw} conflicts=${scene.metrics.sameLayerConflicts}`);
        assert.equal(scene.metrics.escherCycles, 0, `${solId} ${sig} tw=${tw} escher`);
      }
    }
  }
});

test('All 5 prototypes are continuous across tw = -0.002 -> +0.002 while baseline jumps', () => {
  for (const sig of SIGNATURES) {
    const ws0 = createWeaveState(sig.split('').map(Number));
    const key = keyOf(ws0);
    const kind = kindOf(ws0);
    const tileOpts = { radius: kind === 'H' ? 4.4 : 6.5, max: 350 };

    const wsMinus = applyWeaveInput(ws0, key, { tw: -0.002 }, { lockMarking: true }).wState;
    const wsPlus = applyWeaveInput(ws0, key, { tw: +0.002 }, { lockMarking: true }).wState;
    const tilesM = getWeaveTiles(wsMinus, tileOpts);
    const tilesP = getWeaveTiles(wsPlus, tileOpts);

    for (const solId of PROTOTYPES) {
      const sceneM = buildWeaveScene(solId, wsMinus, tilesM, {});
      const sceneP = buildWeaveScene(solId, wsPlus, tilesP, {});
      const jump = measureSceneJump(sceneM, sceneP, kind);
      assert.ok(
        jump < 0.08,
        `${solId} on ${sig} jumped across tw=0: jump=${jump.toFixed(4)}`,
      );
    }

    // Baseline uses lockMarking: false and natural triangle twin-swap at tw=0
    const bMinus = applyWeaveInput(ws0, key, { tw: -0.002 }, { lockMarking: false }).wState;
    const bPlus = applyWeaveInput(ws0, key, { tw: +0.002 }, { lockMarking: false }).wState;
    const baseSceneM = buildWeaveScene('baseline', bMinus, getWeaveTiles(bMinus, tileOpts), {});
    const baseSceneP = buildWeaveScene('baseline', bPlus, getWeaveTiles(bPlus, tileOpts), {});
    const baseJump = measureSceneJump(baseSceneM, baseSceneP, kind);
    assert.ok(
      baseJump > 0.25,
      `baseline on ${sig} expected to jump at tw=0, got jump=${baseJump.toFixed(4)}`,
    );
  }
});

test('21-step Twist sweep in [-0.5, +0.5] is smooth for all 5 prototypes, and [-1.2, +1.2] for Solutions 1-3', () => {
  for (const sig of SIGNATURES) {
    const ws0 = createWeaveState(sig.split('').map(Number));
    const key = keyOf(ws0);
    const kind = kindOf(ws0);
    const tileOpts = { radius: kind === 'H' ? 4.2 : 6.2, max: 300 };

    // 21-step sweep in [-0.5, +0.5] for all 5 prototypes
    for (const solId of PROTOTYPES) {
      let prevScene = null;
      for (let step = 0; step <= 20; step++) {
        const tw = -0.5 + (step / 20) * 1.0;
        const ws = applyWeaveInput(ws0, key, { tw }, { lockMarking: true }).wState;
        const scene = buildWeaveScene(solId, ws, getWeaveTiles(ws, tileOpts), {});
        if (prevScene) {
          const jump = measureSceneJump(prevScene, scene, kind);
          assert.ok(
            jump < 0.55,
            `${solId} on ${sig} step=${step} (tw=${tw.toFixed(2)}) jump=${jump.toFixed(4)}`,
          );
        }
        prevScene = scene;
      }
    }

    // Extended twist [-1.25, +1.25] (respecting safe clamping) for Solutions 1-3 (48 steps)
    const extTileOpts = { radius: kind === 'H' ? 5.0 : 6.2, max: 750 };
    for (const solId of ['stratified', 'plain-cloth', 'kagome-offset']) {
      let prevScene = null;
      for (let step = 0; step <= 48; step++) {
        const tw = -1.25 + (step / 48) * 2.5;
        const res = applyWeaveInput(ws0, key, { tw }, { lockMarking: true, extendedTwist: true });
        const ws = res.wState;
        assert.ok(isWeaveStateSafe(ws, { lockMarking: true, extendedTwist: true }), `${solId} ${sig} ext tw=${tw.toFixed(2)} safe`);
        const scene = buildWeaveScene(solId, ws, getWeaveTiles(ws, extTileOpts), {});
        assert.equal(scene.metrics.sameLayerConflicts, 0, `${solId} ${sig} ext tw=${tw.toFixed(2)} conflict`);
        assert.ok(scene.metrics.minClearanceZ > 0.25, `${solId} ${sig} ext tw=${tw.toFixed(2)} dz=${scene.metrics.minClearanceZ}`);
        if (prevScene) {
          const jump = measureSceneJump(prevScene, scene, kind);
          assert.ok(
            jump < 0.75,
            `${solId} extended on ${sig} tw=${tw.toFixed(2)} jump=${jump.toFixed(4)}`,
          );
        }
        prevScene = scene;
      }
    }
  }
});

test('Continuity across card switch (01|23 -> 02|13 -> 03|12) for all 5 prototypes', () => {
  for (const sig of SIGNATURES) {
    const ws0 = applyWeaveInput(createWeaveState(sig.split('').map(Number)), null, { tw: 0.14 }, { lockMarking: true }).wState;
    const kind = kindOf(ws0);
    const tileOpts = { radius: kind === 'H' ? 5.2 : 7.0, max: 1200 };

    const res1 = applyWeaveInput(ws0, '02|13', {}, { lockMarking: true });
    const res2 = applyWeaveInput(res1.wState, '03|12', {}, { lockMarking: true });

    const tiles0 = getWeaveTiles(ws0, tileOpts);
    const tiles1 = getWeaveTiles(res1.wState, tileOpts);
    const tiles2 = getWeaveTiles(res2.wState, tileOpts);

    for (const solId of PROTOTYPES) {
      const s0 = buildWeaveScene(solId, ws0, tiles0, {});
      const s1 = transformScene(buildWeaveScene(solId, res1.wState, tiles1, {}), res1.invQ, kind);
      // Note: invQ2 maps res2 -> res1, and res1.invQ maps res1 -> ws0
      const s2raw = buildWeaveScene(solId, res2.wState, tiles2, {});
      const s2in1 = transformScene(s2raw, res2.invQ, kind);
      const s2 = transformScene(s2in1, res1.invQ, kind);

      const j01 = measureSceneJump(s0, s1, kind);
      const j02 = measureSceneJump(s0, s2, kind);
      assert.ok(j01 < 0.05, `${solId} on ${sig} card switch 0->1 jump=${j01.toFixed(4)}`);
      assert.ok(j02 < 0.05, `${solId} on ${sig} card switch 0->2 jump=${j02.toFixed(4)}`);
    }
  }
});

test('Twist periodicity (tw = -0.5 vs tw = +0.5) for Solutions 4 & 5', () => {
  for (const sig of SIGNATURES) {
    const ws0 = createWeaveState(sig.split('').map(Number));
    const key = keyOf(ws0);
    const kind = kindOf(ws0);
    const tileOpts = { radius: kind === 'H' ? 4.4 : 6.5, max: 350 };

    const wsM = applyWeaveInput(ws0, key, { tw: -0.5 }, { lockMarking: true }).wState;
    const wsP = applyWeaveInput(ws0, key, { tw: +0.5 }, { lockMarking: true }).wState;
    const tilesM = getWeaveTiles(wsM, tileOpts);
    const tilesP = getWeaveTiles(wsP, tileOpts);

    for (const solId of ['modular-fan', 'voronoi-chainmail']) {
      const sceneM = buildWeaveScene(solId, wsM, tilesM, {});
      const sceneP = buildWeaveScene(solId, wsP, tilesP, {});
      const jump = measureSceneJump(sceneM, sceneP, kind);
      assert.ok(
        jump < 0.05,
        `${solId} on ${sig} periodicity (-0.5 vs +0.5) jump=${jump.toFixed(4)}`,
      );
    }
  }
});

test('Twist & Length boundary fuzz test across 7 signatures keeps states safe and conflict-free', () => {
  for (const sig of ALL_SIGNATURES) {
    let ws = createWeaveState(sig.split('').map(Number));
    const kind = kindOf(ws);
    const tileOpts = { radius: kind === 'H' ? 5.0 : 7.0, max: 750 };

    // Chained extreme drags + card switches + order steppers
    const actions = [
      { key: '01|23', input: { L: 0.2, tw: 0.48 }, lockMarking: true, extendedTwist: false },
      { key: '02|13', input: { L: 9.0, tw: -0.48 }, lockMarking: true, extendedTwist: false },
      { key: '03|12', input: { L: 0.3, tw: 1.25 }, lockMarking: true, extendedTwist: true },
      { key: '01|23', input: { L: 8.5, tw: -1.25 }, lockMarking: true, extendedTwist: true },
      { key: '03|12', input: { L: 0.4, tw: 0.45 }, lockMarking: false, periodicReanchor: true },
      { key: '02|13', input: { L: 7.5, tw: -0.45 }, lockMarking: false, periodicReanchor: true },
    ];

    for (const act of actions) {
      const res = applyWeaveInput(ws, act.key, act.input, {
        lockMarking: act.lockMarking,
        extendedTwist: act.extendedTwist,
        periodicReanchor: Boolean(act.periodicReanchor),
      });
      ws = res.wState;
      assert.ok(
        isWeaveStateSafe(ws, { lockMarking: act.lockMarking, extendedTwist: act.extendedTwist }),
        `${sig} after ${act.key} ${JSON.stringify(act.input)} must remain safe`,
      );

      const tiles = getWeaveTiles(ws, tileOpts);
      const sols = act.extendedTwist
        ? ['stratified', 'plain-cloth', 'kagome-offset']
        : PROTOTYPES;
      for (const solId of sols) {
        const scene = buildWeaveScene(solId, ws, tiles, {});
        assert.equal(scene.metrics.sameLayerConflicts, 0, `${sig} ${solId} fuzz conflict`);
        assert.ok(scene.metrics.minClearanceZ > 0.25, `${sig} ${solId} fuzz dz=${scene.metrics.minClearanceZ}`);
      }
    }

    // Order steppers from an extreme state stay safe
    const stepped = stepWeaveOrders(ws, 0, +1);
    assert.ok(isWeaveStateSafe(stepped, { lockMarking: true, extendedTwist: false }), `${sig} stepped safe`);
    // Clamp unsafe manual state back to safe
    const bad = { ...ws, baseState: { ...ws.baseState, L: 0.1 }, L: 0.1 };
    const clamped = clampWeaveStateToSafe(bad, { lockMarking: true, extendedTwist: false });
    assert.ok(isWeaveStateSafe(clamped, { lockMarking: true, extendedTwist: false }), `${sig} clampWeaveStateToSafe`);
  }
});

test('computeSafeTwistRange endpoints are safe and stepping outside triggers clamped: true', () => {
  for (const sig of ALL_SIGNATURES) {
    const ws0 = createWeaveState(sig.split('').map(Number));
    // Test at both default L and shortened L
    const wsShort = applyWeaveInput(ws0, keyOf(ws0), { L: ws0.L * 0.72 }, { lockMarking: true }).wState;
    for (const ws of [ws0, wsShort]) {
      for (const extendedTwist of [false, true]) {
        const lockMarking = true;
        const [sLo, sHi] = computeSafeTwistRange(ws, null, { lockMarking, extendedTwist });
        assert.ok(sLo <= sHi + 1e-9, `${sig} safe twist range valid`);

        const rLo = applyWeaveInput(ws, keyOf(ws), { tw: sLo }, { lockMarking, extendedTwist });
        const rHi = applyWeaveInput(ws, keyOf(ws), { tw: sHi }, { lockMarking, extendedTwist });
        assert.ok(isWeaveStateSafe(rLo.wState, { lockMarking, extendedTwist }), `${sig} sLo=${sLo} safe`);
        assert.ok(isWeaveStateSafe(rHi.wState, { lockMarking, extendedTwist }), `${sig} sHi=${sHi} safe`);

        // Stepping outside global limit or safe boundary triggers clamped: true
        const outHi = applyWeaveInput(ws, keyOf(ws), { tw: sHi + 0.15 }, { lockMarking, extendedTwist });
        assert.equal(outHi.clamped, true, `${sig} tw > sHi+0.15 should clamp`);
        const outLo = applyWeaveInput(ws, keyOf(ws), { tw: sLo - 0.15 }, { lockMarking, extendedTwist });
        assert.equal(outLo.clamped, true, `${sig} tw < sLo-0.15 should clamp`);
      }
    }
  }
});

test('Voronoi Chainmail closedness, all-4-quadrant coverage under panned cameraV, zero belt lines, and geodesic camera reach', () => {
  for (const sig of ['2222', '3333', '3332', '2233', '2345']) {
    const ws0 = createWeaveState(sig.split('').map(Number));
    const ws = applyWeaveInput(ws0, keyOf(ws0), { L: ws0.L * 0.8, tw: 0.28 }, { lockMarking: false }).wState;
    const kind = kindOf(ws);
    const tiles = getWeaveTiles(ws, { radius: kind === 'H' ? 5.2 : 7.5, max: 700 });

    const cameraV = kind === 'H'
      ? psuToSO21(psuMul(psuRotate([0, 0, 1], 0.4), psuBoostX(1.35)))
      : [1, 0, -2.2, 0, 1, 1.4, 0, 0, 1];

    const scene = buildWeaveScene('voronoi-chainmail', ws, tiles, { cameraV });
    assert.equal(scene.metrics.voronoiClosed, true, `${sig} voronoiClosed`);
    if (kind === 'H') {
      assert.ok(scene.metrics.maxKleinR < 0.985, `${sig} maxKleinR=${scene.metrics.maxKleinR}`);
    }

    // Verify 0 belt ribbons emitted on voronoi-chainmail
    const belts = scene.ribbons.filter((r) => r.familyKind === 'belt');
    assert.equal(belts.length, 0, `${sig} voronoi-chainmail should emit 0 belt ribbons`);

    // Verify cone collar centers cover all 4 quadrants in camera space
    const cones = scene.ribbons.filter((r) => r.familyKind === 'cone');
    assert.ok(cones.length >= 8, `${sig} should emit collars`);
    const quads = new Set();
    for (const r of cones) {
      let sx = 0, sy = 0;
      const n = r.pts.length - 1;
      for (let i = 0; i < n; i++) {
        const camPt = kind === 'H' ? GH.norm(apply(cameraV, r.pts[i])) : GE.norm(apply(cameraV, r.pts[i]));
        const p2 = kind === 'H' ? hypToDisc(camPt) : [camPt[0], camPt[1]];
        sx += p2[0] / n;
        sy += p2[1] / n;
      }
      quads.add(`${sx >= 0 ? '+' : '-'}${sy >= 0 ? '+' : '-'}`);
    }
    assert.equal(quads.size, 4, `${sig} all 4 camera quadrants covered (got ${[...quads].join(',')})`);

    // Verify camera-centered geodesic reach on stratified under panned cameraV
    const stratScene = buildWeaveScene('stratified', ws, tiles, { cameraV });
    let maxStratCamR = 0;
    for (const r of stratScene.ribbons) {
      for (const pt of r.pts) {
        const camPt = kind === 'H' ? GH.norm(apply(cameraV, pt)) : GE.norm(apply(cameraV, pt));
        const rad = kind === 'H' ? Math.hypot(...hypToDisc(camPt)) : Math.hypot(camPt[0], camPt[1]);
        if (rad > maxStratCamR) maxStratCamR = rad;
      }
    }
    if (kind === 'H') {
      assert.ok(maxStratCamR >= 0.95, `${sig} stratified max r_disc_cam=${maxStratCamR.toFixed(4)} >= 0.95`);
    } else {
      assert.ok(maxStratCamR >= 6.0, `${sig} stratified max r_cam=${maxStratCamR.toFixed(4)} >= 6.0`);
    }
  }
});

test('Voronoi Chainmail prototype LRU cache reuse under panned cameraV on 3332 and 2222', () => {
  for (const sig of ['3332', '2222']) {
    const ws = createWeaveState(sig.split('').map(Number));
    const kind = kindOf(ws);
    const camTransforms = kind === 'H'
      ? [
          [1, 0, 0, 0, 1, 0, 0, 0, 1],
          psuToSO21(psuMul(psuRotate([0, 0, 1], 0.35), psuBoostX(1.25))),
          psuToSO21(psuMul(psuRotate([0, 0, 1], -0.9), psuBoostX(1.55))),
        ]
      : [
          [1, 0, 0, 0, 1, 0, 0, 0, 1],
          [1, 0, -2.1, 0, 1, 1.3, 0, 0, 1],
          [1, 0, 1.8, 0, 1, -2.4, 0, 0, 1],
        ];

    for (let ci = 0; ci < camTransforms.length; ci++) {
      const cameraV = camTransforms[ci];
      const camOrigin = kind === 'H' ? GH.norm(apply(invH(cameraV), [0, 0, 1])) : GE.norm(apply(inv(cameraV), [0, 0, 1]));
      const camTiles = kind === 'H'
        ? getWeaveTiles(ws, { focus: hypToDisc(camOrigin), radius: 5.5, max: 900 })
        : getWeaveTiles(ws, { center: [camOrigin[0], camOrigin[1]], radius: 9.0, max: 450 });

      const t0 = performance.now();
      const scene = buildWeaveScene('voronoi-chainmail', ws, camTiles, { cameraV, tilesCenteredAtCamera: true });
      const elapsed = performance.now() - t0;

      assert.ok(scene.ribbons.length > 0, `${sig} pan#${ci} non-empty ribbons`);
      assert.equal(scene.metrics.voronoiClosed, true, `${sig} pan#${ci} voronoiClosed`);
      assert.ok(scene.metrics.minClearanceZ >= 1.0, `${sig} pan#${ci} minClearanceZ=${scene.metrics.minClearanceZ}`);
      assert.equal(scene.metrics.sameLayerConflicts, 0, `${sig} pan#${ci} 0 conflicts`);

      for (const r of scene.ribbons) {
        for (const p of r.pts) {
          assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]), `${sig} pan#${ci} finite pt`);
        }
        for (let k = 0; k < r.zs.length; k++) {
          assert.ok(Number.isFinite(r.zs[k]), `${sig} pan#${ci} finite z`);
        }
      }

      const cones = scene.ribbons.filter((r) => r.familyKind === 'cone');
      const quads = new Set();
      for (const r of cones) {
        let sx = 0, sy = 0;
        const n = r.pts.length - 1;
        for (let i = 0; i < n; i++) {
          const camPt = kind === 'H' ? GH.norm(apply(cameraV, r.pts[i])) : GE.norm(apply(cameraV, r.pts[i]));
          const p2 = kind === 'H' ? hypToDisc(camPt) : [camPt[0], camPt[1]];
          sx += p2[0] / n;
          sy += p2[1] / n;
        }
        quads.add(`${sx >= 0 ? '+' : '-'}${sy >= 0 ? '+' : '-'}`);
      }
      assert.equal(quads.size, 4, `${sig} pan#${ci} covers all 4 camera quadrants`);

      // Warm cache hit on panned builds should avoid prototype rebuild
      if (ci > 0) {
        assert.ok(elapsed < 40, `${sig} pan#${ci} cached voronoi build took ${elapsed.toFixed(2)}ms`);
      }
    }
  }
});

test('Quick interactive mode across all 5 prototypes and < 25ms warm benchmark on 3332', () => {
  for (const sig of ['3332', '2222']) {
    const ws = createWeaveState(sig.split('').map(Number));
    const tiles = getWeaveTiles(ws);
    for (const id of PROTOTYPES) {
      const opts = { quick: true, skipDiagnostics: true, tilesCenteredAtCamera: true };
      const scene = buildWeaveScene(id, ws, tiles, opts);
      assert.ok(scene.ribbons.length > 0, `${sig}/${id} quick non-empty`);
      assert.ok(scene.metrics.minClearanceZ >= 0.4, `${sig}/${id} minClearanceZ=${scene.metrics.minClearanceZ}`);
      for (const r of scene.ribbons) {
        for (const p of r.pts) {
          assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]), `${sig}/${id} finite pt`);
        }
        for (let k = 0; k < r.zs.length; k++) {
          assert.ok(Number.isFinite(r.zs[k]), `${sig}/${id} finite z`);
        }
      }
    }
  }

  const ws3332 = createWeaveState([3, 3, 3, 2]);
  const tiles3332 = getWeaveTiles(ws3332);
  const opts = { quick: true, skipDiagnostics: true, tilesCenteredAtCamera: true };
  for (const id of PROTOTYPES) {
    // Warm up caches & JIT
    buildWeaveScene(id, ws3332, tiles3332, opts);
    let totalMs = 0;
    const runs = 5;
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      buildWeaveScene(id, ws3332, tiles3332, opts);
      totalMs += performance.now() - t0;
    }
    const avgMs = totalMs / runs;
    assert.ok(avgMs < 25, `3332/${id} warm quick-mode avg=${avgMs.toFixed(2)}ms < 25ms`);
  }
});

test('Voronoi Chainmail centerPt, identical quick/settled collars (33 pts), and smooth Twist width scaling', () => {
  for (const sig of ['3332', '2222']) {
    const ws0 = createWeaveState(sig.split('').map(Number));
    const kind = kindOf(ws0);
    const key = keyOf(ws0);
    const tiles0 = getWeaveTiles(ws0);

    const scFull = buildWeaveScene('voronoi-chainmail', ws0, tiles0, { quick: false, skipDiagnostics: true, tilesCenteredAtCamera: true });
    const scQuick = buildWeaveScene('voronoi-chainmail', ws0, tiles0, { quick: true, skipDiagnostics: true, tilesCenteredAtCamera: true });

    const fullCones = scFull.ribbons.filter((r) => r.familyKind === 'cone');
    const quickCones = scQuick.ribbons.filter((r) => r.familyKind === 'cone');
    assert.equal(quickCones.length, fullCones.length, `${sig} quick/settled collar count matches`);
    assert.ok(fullCones.length >= 8, `${sig} emits collars`);

    for (let i = 0; i < fullCones.length; i++) {
      const a = fullCones[i];
      const b = quickCones[i];
      assert.equal(a.pts.length, 33, `${sig} collar[${i}] has 33 pts (32 smooth + close)`);
      assert.equal(b.pts.length, 33, `${sig} quick collar[${i}] has 33 pts`);
      assert.ok(Array.isArray(a.centerPt) && a.centerPt.length === 3 && a.centerPt.every(Number.isFinite), `${sig} finite centerPt`);
      assert.ok(Array.isArray(b.centerPt) && b.centerPt.length === 3 && b.centerPt.every(Number.isFinite), `${sig} quick finite centerPt`);
      for (let k = 0; k < a.pts.length; k++) {
        for (let c = 0; c < 3; c++) {
          assert.ok(Math.abs(a.pts[k][c] - b.pts[k][c]) < 1e-12, `${sig} quick vs settled collar[${i}] matches`);
        }
      }
    }

    const fullSkels = scFull.ribbons.filter((r) => r.familyKind === 'skeleton');
    for (const s of fullSkels) {
      assert.ok(Array.isArray(s.centerPt) && s.centerPt.length === 3 && s.centerPt.every(Number.isFinite), `${sig} skel finite centerPt`);
    }

    // Twist sweep tw = -0.40 .. +0.40 in 0.02 steps: track inner collars & verify smooth conformal scale (1 - r^2)
    let prevInner = null;
    let maxDeltaScale = 0;
    let maxCenterStep = 0;
    const G = kind === 'H' ? GH : GE;
    for (let step = -20; step <= 20; step++) {
      const tw = +(step * 0.02).toFixed(4);
      const ws = applyWeaveInput(ws0, key, { tw }, { lockMarking: false }).wState;
      const tiles = getWeaveTiles(ws, { radius: kind === 'H' ? 4.2 : 6.0, max: 400 });
      const sc = buildWeaveScene('voronoi-chainmail', ws, tiles, { quick: true, skipDiagnostics: true, tilesCenteredAtCamera: true });
      const cones = sc.ribbons.filter((r) => r.familyKind === 'cone');
      const curInner = [];
      for (const r of cones) {
        const d2 = kind === 'H' ? hypToDisc(r.centerPt) : [r.centerPt[0], r.centerPt[1]];
        const r2 = d2[0] * d2[0] + d2[1] * d2[1];
        const inside = kind === 'H' ? r2 < 0.72 * 0.72 : Math.hypot(d2[0], d2[1]) < 3.2;
        if (inside) {
          curInner.push({ fam: r.family, centerPt: r.centerPt, scale: kind === 'H' ? Math.max(0, 1 - r2) : 1 });
        }
      }
      assert.ok(curInner.length >= 4, `${sig} tw=${tw} has inner collars`);
      if (prevInner) {
        for (const p of prevInner) {
          let best = null;
          let bestD = Infinity;
          for (const c of curInner) {
            if (c.fam !== p.fam) continue;
            const d = G.dist(p.centerPt, c.centerPt);
            if (d < bestD) {
              bestD = d;
              best = c;
            }
          }
          if (best && bestD < 0.35) {
            maxCenterStep = Math.max(maxCenterStep, bestD);
            maxDeltaScale = Math.max(maxDeltaScale, Math.abs(best.scale - p.scale));
          }
        }
      }
      prevInner = curInner;
    }
    assert.ok(maxDeltaScale < 0.04, `${sig} maxDeltaScale=${maxDeltaScale.toFixed(5)} < 0.04`);
    assert.ok(maxCenterStep < 0.25, `${sig} maxCenterStep=${maxCenterStep.toFixed(5)} < 0.25`);
  }
});

test('14. Sequential Twist1->Twist2->Twist3 animations wrap [-0.5,+0.5] forward with 0 reversals across all 7 signatures', () => {
  for (const sig of ALL_SIGNATURES) {
    const orders = sig.split('').map(Number);
    const ws0 = createWeaveState(orders);

    // 1) All 3 cards at default L allow full periodic [-0.5, +0.5] wrap with 0 interior unsafe holes
    for (const key of CARD_KEYS) {
      const wsAct = applyWeaveInput(ws0, key, {}, { lockMarking: false, periodicReanchor: true }).wState;
      const [sLo, sHi] = computeSafeTwistRange(wsAct, key, { lockMarking: false, extendedTwist: false });
      assert.ok(
        sLo <= -0.495 && sHi >= 0.495,
        `${sig} card ${key} default wrap range=[${sLo.toFixed(4)}, ${sHi.toFixed(4)}]`,
      );
      for (let k = -10; k <= 10; k++) {
        const tw = k * 0.05;
        const { tri: _d, ...bare } = wsAct.baseState;
        assert.ok(
          isWeaveStateSafe({ ...bare, tw }, { lockMarking: false }),
          `${sig} card ${key} interior tw=${tw.toFixed(2)} safe`,
        );
      }
    }

    // 2) Sequential Twist1 -> Twist2 -> Twist3 chains across stop phases [-0.4, -0.15, +0.15, +0.4]
    for (const tw1 of [-0.4, -0.15, 0.15, 0.4]) {
      const ws1 = applyWeaveInput(ws0, '01|23', { tw: tw1 }, { lockMarking: false, periodicReanchor: true }).wState;
      const ws2Base = applyWeaveInput(ws1, '02|13', {}, { lockMarking: false, periodicReanchor: true }).wState;
      const [lo2, hi2] = computeSafeTwistRange(ws2Base, '02|13', { lockMarking: false });
      assert.ok(lo2 <= -0.495 && hi2 >= 0.495, `${sig} after tw1=${tw1} card2 wrap=[${lo2.toFixed(3)},${hi2.toFixed(3)}]`);

      for (const tw2 of [-0.4, -0.15, 0.15, 0.4]) {
        const ws2 = applyWeaveInput(ws2Base, '02|13', { tw: tw2 }, { lockMarking: false, periodicReanchor: true }).wState;
        const ws3Base = applyWeaveInput(ws2, '03|12', {}, { lockMarking: false, periodicReanchor: true }).wState;
        const [lo3, hi3] = computeSafeTwistRange(ws3Base, '03|12', { lockMarking: false });
        assert.ok(
          lo3 <= -0.495 && hi3 >= 0.495,
          `${sig} after (tw1=${tw1}, tw2=${tw2}) card3 wrap=[${lo3.toFixed(3)},${hi3.toFixed(3)}]`,
        );
        for (let k = -8; k <= 8; k++) {
          const tw3 = k * 0.06;
          const { tri: _d, ...bare } = ws3Base.baseState;
          assert.ok(
            isWeaveStateSafe({ ...bare, tw: tw3 }, { lockMarking: false }),
            `${sig} card3 (${tw1},${tw2},${tw3.toFixed(2)}) safe`,
          );
        }
        if (Math.abs(tw1) === 0.4 && Math.abs(tw2) === 0.4) {
          const { tri: _d, ...bare } = ws3Base.baseState;
          const wsCheck = { ...ws3Base, baseState: { ...bare, tw: 0.48 }, twUnwrapped: 0.48 };
          const sc = buildWeaveScene('voronoi-chainmail', wsCheck, getWeaveTiles(wsCheck), { skipDiagnostics: false });
          assert.equal(sc.metrics.voronoiClosed, true, `${sig} card3 voronoiClosed at tw=0.48`);
          assert.equal(sc.metrics.sameLayerConflicts, 0, `${sig} card3 0 conflicts at tw=0.48`);
        }
      }
    }

    // 3) Connected interval guarantee even at extreme L (zero interior holes inside [sLo, sHi])
    const card0 = getWeaveCards(ws0, { lockMarking: false })[0];
    const wsExtL = applyWeaveInput(ws0, card0.key, { L: card0.lRange[0] }, { lockMarking: false, periodicReanchor: true }).wState;
    const [eLo, eHi] = computeSafeTwistRange(wsExtL, card0.key, { lockMarking: false });
    const { tri: _d, ...bareExt } = wsExtL.baseState;
    for (let i = 0; i <= 10; i++) {
      const tw = eLo + (i / 10) * (eHi - eLo);
      assert.ok(isWeaveStateSafe({ ...bareExt, tw }, { lockMarking: false }), `${sig} extreme-L interior tw=${tw.toFixed(3)} safe`);
    }
  }
});

test('computeOptimalTwistLength minimizes perceptual distortion and guarantees wrap-safe Twist across all presets', () => {
  const relSwingAt = (ws, L) => {
    const { tri: _d, ...bare } = ws.baseState;
    const oL0 = [];
    const oL1 = [];
    for (let j = 0; j < 8; j++) {
      const tw = -0.5 + j / 8;
      const cards = getWeaveCards({ ...ws, baseState: { ...bare, L, tw } }, { lockMarking: false });
      const others = cards.filter((c) => !c.active);
      oL0.push(others[0].L);
      oL1.push(others[1].L);
    }
    const r = (a) => (Math.max(...a) - Math.min(...a)) / Math.max(1e-6, 0.5 * (Math.max(...a) + Math.min(...a)));
    return 0.5 * (r(oL0) + r(oL1));
  };

  for (const sig of ALL_SIGNATURES) {
    const ws0 = createWeaveState(sig.split('').map(Number));
    for (const key of CARD_KEYS) {
      const opt = computeOptimalTwistLength(ws0, key, { lockMarking: false, extendedTwist: false });
      assert.equal(opt.wrapSafe, true, `${sig} ${key} opt.wrapSafe`);
      assert.ok(opt.maxRatio <= 1.55, `${sig} ${key} maxRatio=${opt.maxRatio.toFixed(3)} <= 1.55`);
      const wsOpt = applyWeaveInput(ws0, key, { L: opt.L }, { lockMarking: false, periodicReanchor: true }).wState;
      const [sLo, sHi] = computeSafeTwistRange(wsOpt, key, { lockMarking: false });
      assert.ok(sLo <= -0.495 && sHi >= 0.495, `${sig} ${key} range at L*=[${sLo.toFixed(3)},${sHi.toFixed(3)}]`);
    }
  }

  for (const [sig, key] of [['2222', '03|12'], ['3333', '03|12'], ['4444', '02|13']]) {
    const ws0 = createWeaveState(sig.split('').map(Number));
    const wsAct = applyWeaveInput(ws0, key, {}, { lockMarking: false, periodicReanchor: true }).wState;
    const defL = wsAct.baseState.L;
    const defSwing = relSwingAt(wsAct, defL);
    const opt = computeOptimalTwistLength(wsAct, key, { lockMarking: false, extendedTwist: false });
    assert.ok(opt.avgOtherLSwing < defSwing, `${sig} ${key} L* avgOtherLSwing ${opt.avgOtherLSwing.toFixed(3)} < def ${defSwing.toFixed(3)}`);
  }

  for (const sig of ['4444', '2345']) {
    const ws0 = createWeaveState(sig.split('').map(Number));
    const ws1 = applyWeaveInput(ws0, '01|23', { tw: 0 }, { lockMarking: false, periodicReanchor: true }).wState;
    const ws2 = applyWeaveInput(ws1, '02|13', { tw: 0 }, { lockMarking: false, periodicReanchor: true }).wState;
    const ws3 = applyWeaveInput(ws2, '03|12', {}, { lockMarking: false, periodicReanchor: true }).wState;
    const opt = computeOptimalTwistLength(ws3, '03|12', { lockMarking: false, extendedTwist: false });
    assert.equal(opt.wrapSafe, true, `${sig} post-(tw1=0,tw2=0) 03|12 wrapSafe`);
    assert.ok(opt.maxRatio <= 1.55, `${sig} post-(tw1=0,tw2=0) 03|12 maxRatio=${opt.maxRatio.toFixed(3)} <= 1.55`);
  }
});
