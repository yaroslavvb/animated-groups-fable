import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CARD_KEYS, GH, GE, keyOf, signatureOf, kindOf, apply,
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
} from '../weave-math.mjs';

const SIGNATURES = ['2222', '3333', '2223', '2233', '2345', '4444'];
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

    // Extended twist [-1.2, +1.2] for Solutions 1-3 (48 steps -> Δtw = 0.05)
    const extTileOpts = { radius: kind === 'H' ? 5.0 : 6.2, max: 750 };
    for (const solId of ['stratified', 'plain-cloth', 'kagome-offset']) {
      let prevScene = null;
      for (let step = 0; step <= 48; step++) {
        const tw = -1.2 + (step / 48) * 2.4;
        const ws = applyWeaveInput(ws0, key, { tw }, { lockMarking: true, extendedTwist: true }).wState;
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
      const sceneOpts = solId === 'voronoi-chainmail' ? { showBelt: false } : {};
      const s0 = buildWeaveScene(solId, ws0, tiles0, sceneOpts);
      const s1 = transformScene(buildWeaveScene(solId, res1.wState, tiles1, sceneOpts), res1.invQ, kind);
      // Note: invQ2 maps res2 -> res1, and res1.invQ maps res1 -> ws0
      const s2raw = buildWeaveScene(solId, res2.wState, tiles2, sceneOpts);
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
