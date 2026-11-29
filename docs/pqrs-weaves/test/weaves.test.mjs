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

test('14. Voronoi chainmail interlink: Hopf-linked crossings, continuity, and warm quick speed across all 7 signatures', () => {
  const sol = SOLUTIONS.find((s) => s.id === 'voronoi-chainmail');
  assert.equal(sol?.supportsInterlinkToggle, true);
  for (const s of SOLUTIONS) {
    if (s.id !== 'voronoi-chainmail') assert.equal(s.supportsInterlinkToggle, false);
  }

  const sigOrders = {
    '2222': [2, 2, 2, 2],
    '3333': [3, 3, 3, 3],
    '3332': [3, 3, 3, 2],
    '2223': [2, 2, 2, 3],
    '2233': [2, 2, 3, 3],
    '2345': [2, 3, 4, 5],
    '4444': [4, 4, 4, 4],
  };

  const to2D = (pt, kind) => (kind === 'E' ? [pt[0], pt[1]] : [pt[0] / (1 + pt[2]), pt[1] / (1 + pt[2])]);
  const segInt = (a, b, c, d) => {
    const dx1 = b[0] - a[0], dy1 = b[1] - a[1];
    const dx2 = d[0] - c[0], dy2 = d[1] - c[1];
    const den = dx1 * dy2 - dy1 * dx2;
    if (Math.abs(den) < 1e-12) return null;
    const s = ((c[0] - a[0]) * dy2 - (c[1] - a[1]) * dx2) / den;
    const t = ((c[0] - a[0]) * dy1 - (c[1] - a[1]) * dx1) / den;
    return s >= 0 && s <= 1 && t >= 0 && t <= 1 ? { s, t } : null;
  };

  const verifyTopology = (sig, tw, collarOverlap) => {
    let ws = createWeaveState(sigOrders[sig]);
    const key = getWeaveCards(ws)[0].key;
    ws = applyWeaveInput(ws, key, { tw }).wState;
    const tiles = getWeaveTiles(ws);
    const scene = buildWeaveScene('voronoi-chainmail', ws, tiles, { interlink: true, collarOverlap });

    assert.equal(scene.mode, 'z-sorted', `${sig} tw=${tw} mode`);
    assert.equal(scene.metrics.interlinked, true, `${sig} tw=${tw} interlinked`);
    assert.ok(scene.metrics.minClearanceZ >= 0.35, `${sig} tw=${tw} ovl=${collarOverlap} minClearanceZ=${scene.metrics.minClearanceZ}`);
    assert.equal(scene.metrics.sameLayerConflicts, 0, `${sig} tw=${tw} ovl=${collarOverlap} sameLayerConflicts`);
    assert.equal(scene.metrics.escherCycles, 0, `${sig} tw=${tw} ovl=${collarOverlap} escherCycles`);

    const skel = scene.ribbons.find((r) => r.familyKind === 'skeleton');
    assert.ok(skel && Math.abs(skel.zs[0] + 2.4) < 1e-5, `${sig} skeleton at z=-2.4`);

    const cones = scene.ribbons.filter((r) => r.familyKind === 'cone');
    assert.ok(cones.length > 0 && cones.every((r) => r.closed && r.layerIndex === 0 && r.centerPt));

    const rMax = scene.kind === 'E' ? 3.8 : 0.85;
    const pts2d = cones.map((r) => r.pts.map((p) => to2D(p, scene.kind)));
    const boxes = pts2d.map((arr) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [x, y] of arr) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      return [minX, maxX, minY, maxY];
    });

    let hopfPairs = 0;
    for (let i = 0; i < cones.length; i++) {
      const bi = boxes[i];
      for (let j = i + 1; j < cones.length; j++) {
        const bj = boxes[j];
        if (bi[1] < bj[0] || bj[1] < bi[0] || bi[3] < bj[2] || bj[3] < bi[2]) continue;
        const hits = [];
        for (let a = 0; a < pts2d[i].length - 1; a++) {
          for (let b = 0; b < pts2d[j].length - 1; b++) {
            const hit = segInt(pts2d[i][a], pts2d[i][a + 1], pts2d[j][b], pts2d[j][b + 1]);
            if (!hit) continue;
            const x = pts2d[i][a][0] + hit.s * (pts2d[i][a + 1][0] - pts2d[i][a][0]);
            const y = pts2d[i][a][1] + hit.s * (pts2d[i][a + 1][1] - pts2d[i][a][1]);
            const zi = cones[i].zs[a] + hit.s * (cones[i].zs[a + 1] - cones[i].zs[a]);
            const zj = cones[j].zs[b] + hit.t * (cones[j].zs[b + 1] - cones[j].zs[b]);
            hits.push({ dz: zi - zj, r: Math.hypot(x, y) });
          }
        }
        if (hits.length > 0 && hits.every((h) => h.r <= rMax)) {
          assert.equal(hits.length, 2, `${sig} tw=${tw} pair (${i},${j}) hits=${hits.length}`);
          if (hits[0].dz * hits[1].dz < 0) {
            hopfPairs++;
          } else {
            // Soft tier-slide crossing on narrow/short Voronoi edge must preserve distinct cone tiers
            assert.notEqual(cones[i].family, cones[j].family, `${sig} tw=${tw} same-cone overlap`);
            assert.ok(
              Math.abs(hits[0].dz) >= 0.35 && Math.abs(hits[1].dz) >= 0.35,
              `${sig} tw=${tw} pair (${i},${j}) tier-slide dz=(${hits[0].dz.toFixed(3)}, ${hits[1].dz.toFixed(3)})`
            );
          }
        }
      }
    }
    assert.ok(hopfPairs > 0, `${sig} tw=${tw} must have Hopf-linked crossing pairs`);
  };

  for (const sig of Object.keys(sigOrders)) {
    verifyTopology(sig, 0, 1.08);
    verifyTopology(sig, 0.25, 1.08);

    const buildAt = (tw) => {
      let ws = createWeaveState(sigOrders[sig]);
      ws = applyWeaveInput(ws, getWeaveCards(ws)[0].key, { tw }).wState;
      return buildWeaveScene('voronoi-chainmail', ws, getWeaveTiles(ws), { interlink: true });
    };
    const kind = sig === '2222' ? 'E' : 'H';
    const jump0 = measureSceneJump(buildAt(-0.002), buildAt(0.002), kind);
    const jumpSeam = measureSceneJump(buildAt(0.498), buildAt(-0.498), kind);
    assert.ok(jump0 < 0.06, `${sig} tw=-0.002->0.002 jump=${jump0.toFixed(5)} < 0.06`);
    assert.ok(jumpSeam < 0.06, `${sig} tw=0.498->-0.498 jump=${jumpSeam.toFixed(5)} < 0.06`);
  }

  for (const sig of ['2222', '3332']) {
    verifyTopology(sig, 0, 1.25);
    verifyTopology(sig, 0.25, 1.25);
  }

  for (const sig of ['3332', '2222']) {
    const ws = createWeaveState(sigOrders[sig]);
    const tiles = getWeaveTiles(ws);
    const opts = { interlink: true, skipDiagnostics: true, tilesCenteredAtCamera: true };
    buildWeaveScene('voronoi-chainmail', ws, tiles, opts);
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) {
      buildWeaveScene('voronoi-chainmail', ws, tiles, opts);
    }
    const avgMs = (performance.now() - t0) / 10;
    assert.ok(avgMs < 15, `${sig} warm interlink quick avg=${avgMs.toFixed(3)} ms < 15 ms`);
  }
});

test('15. Voronoi interlink finite-width 3D tube non-interpenetration & 3332 L=3.320 tw=0.418 regression', () => {
  const sigOrders = {
    '2222': [2, 2, 2, 2],
    '3333': [3, 3, 3, 3],
    '3332': [3, 3, 3, 2],
    '2223': [2, 2, 2, 3],
    '2233': [2, 2, 3, 3],
    '2345': [2, 3, 4, 5],
    '4444': [4, 4, 4, 4],
  };

  const to2D = (pt, kind) => (kind === 'E' ? [pt[0], pt[1]] : [pt[0] / (1 + pt[2]), pt[1] / (1 + pt[2])]);
  const segInt = (a, b, c, d) => {
    const dx1 = b[0] - a[0], dy1 = b[1] - a[1];
    const dx2 = d[0] - c[0], dy2 = d[1] - c[1];
    const den = dx1 * dy2 - dy1 * dx2;
    if (Math.abs(den) < 1e-12) return null;
    const s = ((c[0] - a[0]) * dy2 - (c[1] - a[1]) * dx2) / den;
    const t = ((c[0] - a[0]) * dy1 - (c[1] - a[1]) * dx1) / den;
    return s >= 0 && s <= 1 && t >= 0 && t <= 1 ? { s, t } : null;
  };
  const segDist2D = (a, b, c, d) => {
    const ux = b[0] - a[0], uy = b[1] - a[1];
    const vx = d[0] - c[0], vy = d[1] - c[1];
    const wx = a[0] - c[0], wy = a[1] - c[1];
    const A = ux * ux + uy * uy;
    const B = ux * vx + uy * vy;
    const C = vx * vx + vy * vy;
    const D = ux * wx + uy * wy;
    const E = vx * wx + vy * wy;
    const den = A * C - B * B;
    let sN, sD = den, tN, tD = den;
    if (den < 1e-12) { sN = 0; sD = 1; tN = E; tD = C; }
    else {
      sN = B * E - C * D;
      tN = A * E - B * D;
      if (sN < 0) { sN = 0; tN = E; tD = C; }
      else if (sN > sD) { sN = sD; tN = E + B; tD = C; }
    }
    if (tN < 0) {
      tN = 0;
      if (-D < 0) sN = 0;
      else if (-D > A) sN = sD;
      else { sN = -D; sD = A; }
    } else if (tN > tD) {
      tN = tD;
      if (-D + B < 0) sN = 0;
      else if (-D + B > A) sN = sD;
      else { sN = -D + B; sD = A; }
    }
    const sc = Math.abs(sN) < 1e-12 ? 0 : sN / sD;
    const tc = Math.abs(tN) < 1e-12 ? 0 : tN / tD;
    return { dist: Math.hypot(wx + sc * ux - tc * vx, wy + sc * uy - tc * vy), s: sc, t: tc };
  };

  const inspectTube = (scene, ribbonWidthPx) => {
    const isH = scene.kind === 'H';
    const minDim = 700;
    const scale = isH ? 0.46 * minDim : (0.46 * minDim) / 2.2;
    const rMax = isH ? 0.85 : 3.8;
    const localScaleAt = (x2, y2) => {
      if (!isH) return 0.85;
      return Math.max(0.18, Math.min(1.45, Math.max(0.10, Math.min(1, 1 - (x2 * x2 + y2 * y2)))));
    };
    const cones = scene.ribbons.filter((r) => r.familyKind === 'cone');
    const pts2d = cones.map((r) => r.pts.map((p) => to2D(p, scene.kind)));
    const hws = cones.map((r, idx) => {
      const c2 = r.centerPt ? to2D(r.centerPt, scene.kind) : pts2d[idx][0];
      return 0.5 * ribbonWidthPx * localScaleAt(c2[0], c2[1]);
    });
    const ptsPx = pts2d.map((arr) => arr.map(([x, y]) => [x * scale, y * scale]));
    const boxesPx = ptsPx.map((arr, idx) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [x, y] of arr) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      const pad = hws[idx] + 1;
      return [minX - pad, maxX + pad, minY - pad, maxY + pad];
    });

    let selfIntersections = 0;
    for (let i = 0; i < cones.length; i++) {
      const c2 = cones[i].centerPt ? to2D(cones[i].centerPt, scene.kind) : [0, 0];
      if (Math.hypot(c2[0], c2[1]) > rMax + 0.1) continue;
      const p = pts2d[i];
      const n = p.length - 1;
      for (let a = 0; a < n; a++) {
        for (let b = a + 2; b < n; b++) {
          if (a === 0 && b === n - 1) continue;
          if (segInt(p[a], p[a + 1], p[b], p[b + 1])) selfIntersections++;
        }
      }
    }

    let minDz = Infinity;
    let hopfPairs = 0;
    for (let i = 0; i < cones.length; i++) {
      const bi = boxesPx[i];
      for (let j = i + 1; j < cones.length; j++) {
        const bj = boxesPx[j];
        if (bi[1] < bj[0] || bj[1] < bi[0] || bi[3] < bj[2] || bj[3] < bi[2]) continue;
        const thresh = hws[i] + hws[j];
        const hits = [];
        for (let a = 0; a < ptsPx[i].length - 1; a++) {
          for (let b = 0; b < ptsPx[j].length - 1; b++) {
            const hit = segInt(pts2d[i][a], pts2d[i][a + 1], pts2d[j][b], pts2d[j][b + 1]);
            if (hit) {
              const x = pts2d[i][a][0] + hit.s * (pts2d[i][a + 1][0] - pts2d[i][a][0]);
              const y = pts2d[i][a][1] + hit.s * (pts2d[i][a + 1][1] - pts2d[i][a][1]);
              const zi = cones[i].zs[a] + hit.s * (cones[i].zs[a + 1] - cones[i].zs[a]);
              const zj = cones[j].zs[b] + hit.t * (cones[j].zs[b + 1] - cones[j].zs[b]);
              hits.push({ dz: zi - zj, r: Math.hypot(x, y) });
            }
            const sd = segDist2D(ptsPx[i][a], ptsPx[i][a + 1], ptsPx[j][b], ptsPx[j][b + 1]);
            if (sd.dist < thresh) {
              const x = pts2d[i][a][0] + sd.s * (pts2d[i][a + 1][0] - pts2d[i][a][0]);
              const y = pts2d[i][a][1] + sd.s * (pts2d[i][a + 1][1] - pts2d[i][a][1]);
              if (Math.hypot(x, y) <= rMax) {
                const zi = cones[i].zs[a] + sd.s * (cones[i].zs[a + 1] - cones[i].zs[a]);
                const zj = cones[j].zs[b] + sd.t * (cones[j].zs[b + 1] - cones[j].zs[b]);
                minDz = Math.min(minDz, Math.abs(zi - zj));
              }
            }
          }
        }
        if (hits.length === 2 && hits.every((h) => h.r <= rMax) && hits[0].dz * hits[1].dz < 0) {
          hopfPairs++;
        }
      }
    }
    return { selfIntersections, minDz, hopfPairs };
  };

  // Exact reported screenshot state: 3332, 02|13, L = 3.320, tw = 0.418
  {
    let ws = createWeaveState([3, 3, 3, 2]);
    ws = applyWeaveInput(ws, '02|13', { L: 3.320, tw: 0.418 }).wState;
    const tiles = getWeaveTiles(ws);
    const scene = buildWeaveScene('voronoi-chainmail', ws, tiles, { interlink: true, collarOverlap: 1.08 });
    const r11 = inspectTube(scene, 11);
    const r16 = inspectTube(scene, 16);
    assert.equal(r11.selfIntersections, 0, '3332 repro selfIntersections');
    assert.ok(r11.minDz >= 0.35, `3332 repro 11px minDz=${r11.minDz.toFixed(3)} >= 0.35`);
    assert.ok(r16.minDz >= 0.25, `3332 repro 16px minDz=${r16.minDz.toFixed(3)} >= 0.25`);
    assert.ok(r11.hopfPairs >= 6, `3332 repro hopfPairs=${r11.hopfPairs} >= 6`);
  }

  // Sweep all 7 signatures x twists [-0.41, 0, 0.25, 0.418] x overlaps [0.90, 1.00, 1.08, 1.25]
  for (const sig of Object.keys(sigOrders)) {
    for (const tw of [-0.41, 0, 0.25, 0.418]) {
      let ws = createWeaveState(sigOrders[sig]);
      ws = applyWeaveInput(ws, getWeaveCards(ws)[0].key, { tw }).wState;
      const tiles = getWeaveTiles(ws);
      for (const collarOverlap of [0.90, 1.00, 1.08, 1.25]) {
        const scene = buildWeaveScene('voronoi-chainmail', ws, tiles, { interlink: true, collarOverlap });
        const r11 = inspectTube(scene, 11);
        assert.equal(r11.selfIntersections, 0, `${sig} tw=${tw} ovl=${collarOverlap} selfIntersections`);
        assert.ok(r11.minDz >= 0.35, `${sig} tw=${tw} ovl=${collarOverlap} 11px minDz=${r11.minDz.toFixed(3)} >= 0.35`);
        if (collarOverlap === 1.08) {
          assert.ok(r11.hopfPairs > 0, `${sig} tw=${tw} ovl=1.08 hopfPairs=${r11.hopfPairs} > 0`);
        }
      }
    }
  }
});


