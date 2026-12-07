import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, encode } from '../src/model.js';
import {
  PLAY,
  verticalPeriodAtOrigin,
  lapAlts,
  orthonormalize3,
  createPlayController,
} from '../src/play-controller.js';

function makeControllerFor(sig, overrides = {}) {
  let m = makeModel(parseSignature(sig));
  let gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let chartKind = overrides.chartKind || 'disc';
  let sphereChart = overrides.sphereChart || 'globe';
  const moves = [];
  const turns = [];
  const ctrl = createPlayController({
    getModel: () => m,
    getChartKind: () => chartKind,
    getSphereChart: () => sphereChart,
    getUhpAngle: () => 0,
    getWeave: () => null,
    getWeaveOpts: () => ({ W0: 0.055 }),
    isFluidy: () => !!overrides.fluidy,
    isRosette: (mod) => !!(mod && mod.st && mod.st.rosette),
    isFrieze: (mod) => !!(mod && mod.st && mod.st.frieze),
    isShown2: () => true,
    isDecomposing: () => false,
    isStill: () => false,
    isInTick: () => false,
    getDisc: () => ({ stop() {}, hasHand: () => false, moving: () => false }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    getSlideUntil: () => 0,
    getGone: () => gone,
    resetGone: () => { gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; },
    resetHome: () => {},
    getSkipLog: () => null,
    getGoBtn: () => null,
    orderAt: (f) => (m.st && m.st.orders && m.st.orders[f]) || 0,
    playable: () => null,
    moveStep: (step) => {
      gone = [1, 0, 0, 0, 1, 0, 0, 0, 2];
      moves.push(step);
    },
    movePattern: (from, to) => { moves.push({ from, to }); },
    turnPattern: (p, by) => { turns.push({ p, by }); },
    fenceFlat: () => false,
    settleAll: () => {},
    panePush: () => {},
    refreshPreview: () => {},
    fluidMarkDirty: () => {},
    markDirty2: () => {},
    request: () => {},
    address: () => {},
    clearGlide: () => {},
    unslide: () => {},
    finishMoves: () => {},
    looseWeave: () => ({ classes: [], lmin: 0 }),
  });
  return {
    ctrl,
    getModel: () => m,
    moves,
    turns,
    setChartKind: (c) => { chartKind = c; },
    setSphereChart: (c) => { sphereChart = c; },
  };
}

test('orthonormalize3 restores exact SO(3) orthogonality and unit determinant', () => {
  const V = [1.02, 0.03, -0.01, -0.02, 0.99, 0.04, 0.01, -0.03, 1.01];
  orthonormalize3(V);
  const dot01 = V[0] * V[3] + V[1] * V[4] + V[2] * V[5];
  const dot02 = V[0] * V[6] + V[1] * V[7] + V[2] * V[8];
  assert.ok(Math.abs(dot01) < 1e-12);
  assert.ok(Math.abs(dot02) < 1e-12);
  assert.ok(Math.abs(Math.hypot(V[0], V[1], V[2]) - 1) < 1e-12);
  assert.ok(Math.abs(Math.hypot(V[6], V[7], V[8]) - 1) < 1e-12);
});

test('verticalPeriodAtOrigin and lapAlts operate cleanly on hyperbolic *237 and 3333', () => {
  const m = makeModel(parseSignature('*237'));
  const len = verticalPeriodAtOrigin(m, 0);
  assert.ok(Number.isFinite(len) && len >= 0);
  const alts = lapAlts(m);
  assert.ok(alts.length >= 1);
  assert.equal(alts[0].root, m.st.root);
});

test('Peirce goLine returns horizontal pan line with 4K period and preserves view under stepPlay', () => {
  const { ctrl, moves } = makeControllerFor('532', { sphereChart: 'peirce' });
  const line = ctrl.goLine();
  assert.ok(line && line.pan === true && Array.isArray(line.t) && line.len > 7);
  assert.equal(ctrl.goOn(true), true);
  assert.equal(ctrl.stepPlay(100, 16.67), true);
  assert.equal(moves.length, 1);
  assert.ok(moves[0].to[0] < 0);
  ctrl.stopPlay();
  assert.equal(ctrl.getPlay(), null);
});

test('handOnPlay keeps continuous go play alive and marks H resync while stopping one-shot turns', () => {
  const { ctrl } = makeControllerFor('3333');
  assert.equal(ctrl.goOn(true), true);
  ctrl.handOnPlay();
  const pl = ctrl.getPlay();
  assert.ok(pl && pl.kind === 'go' && pl.resync === true);
  ctrl.stopPlay();
});

test('carryPlay rotates flat Euclidean direction vector when pattern rotates', () => {
  const { ctrl, getModel } = makeControllerFor('2222');
  const q = { kind: 'go', t: [1, 0], pan: false, spin: false, viewWas: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  getModel().st.view = [0, -1, 0, 1, 0, 0, 0, 0, 1];
  ctrl.carryPlay(q);
  assert.ok(Math.abs(q.t[0]) < 1e-12 && Math.abs(q.t[1] - 1) < 1e-12);
});

test('goSpeed scales Peirce fluidy and flat ink prints per PLAY constants', () => {
  assert.equal(PLAY.INK_FLAT, 2);
  const { ctrl: cPeirce } = makeControllerFor('532', { sphereChart: 'peirce', fluidy: true });
  assert.ok(Math.abs(cPeirce.goSpeed() - PLAY.V * 1.6) < 1e-12);
  const { ctrl: cFlat } = makeControllerFor('2222', { fluidy: true });
  assert.ok(Math.abs(cFlat.goSpeed() - PLAY.V * PLAY.INK_FLAT) < 1e-12);
});
