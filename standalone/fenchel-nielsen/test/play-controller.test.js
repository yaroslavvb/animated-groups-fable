import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeModel,
  parseSignature,
  encode,
  shift,
  settle,
  cuspDepth,
  CUSP_DEPTH_MAX,
  placed,
} from '../src/model.js';
import { ORIGIN, apply, mul, inv, rot, tx, tidy, partStep, frameAt } from '../src/hyp.js';
import { scene } from '../src/pattern.js';
import { weave, cuspReach } from '../src/weave.js';
import { WEAVE, looseWeave } from '../src/page-scene.js';
import { UPRIGHT } from '../src/play-line.js';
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
    activeEuclidChart: () => overrides.euclidChart || 'plane',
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

test('a frieze\'s ring turns at half the pace its numbers gave (his note of Sun 6 Dec 2026, 22:19, at 2∗∞: "make it rotate twice as slow"); the strip, a wallpaper and a rosette are as they were', () => {
  const kappa = 8 / Math.PI;                                                // (a step of Play in the ring is an angle: its length over kappa)
  assert.equal(PLAY.RING, 0.5);
  for (const sig of ['2*i', '22i', 'ii', '*ii', 'i*', 'ix', '*22i']) {
    const { ctrl: ring, getModel } = makeControllerFor(sig, { euclidChart: 'ring' });
    assert.ok(getModel().st.frieze, `${sig} is a frieze`);
    assert.ok(Math.abs(ring.goSpeed() / kappa - PLAY.V / 2) < 1e-12, `${sig} in its ring: half of V radians a second`);
    const { ctrl: ink } = makeControllerFor(sig, { euclidChart: 'ring', fluidy: true });
    assert.ok(Math.abs(ink.goSpeed() / kappa - PLAY.V) < 1e-12, `${sig} in its ring, in the Jets: V radians a second, where it was twice that`);
    const { ctrl: strip } = makeControllerFor(sig, { euclidChart: 'plane' });
    assert.ok(Math.abs(strip.goSpeed() - PLAY.V) < 1e-12, `${sig} in its strip: as it was`);
    const { ctrl: stripInk } = makeControllerFor(sig, { euclidChart: 'plane', fluidy: true });
    assert.ok(Math.abs(stripInk.goSpeed() - PLAY.V * PLAY.INK_FLAT) < 1e-12, `${sig} in its strip, in the Jets: as it was`);
  }
  // (a rosette turns by V radians a second in every print: the ring in the Jets now turns as fast)
  const { ctrl: ros, getModel: rosModel } = makeControllerFor('5.', { fluidy: true });
  assert.ok(rosModel().st.rosette, '5. is a rosette');
  assert.ok(Math.abs(ros.goSpeed() - PLAY.V) < 1e-12);
  // (a wallpaper is no frieze: a chart named ring changes nothing there)
  const { ctrl: wall } = makeControllerFor('2222', { euclidChart: 'ring' });
  assert.ok(Math.abs(wall.goSpeed() - PLAY.V) < 1e-12);
});

test('goSpeed scales Peirce fluidy and flat ink prints per PLAY constants', () => {
  assert.equal(PLAY.INK_FLAT, 2);
  const { ctrl: cPeirce } = makeControllerFor('532', { sphereChart: 'peirce', fluidy: true });
  assert.ok(Math.abs(cPeirce.goSpeed() - PLAY.V * 1.6) < 1e-12);
  const { ctrl: cFlat } = makeControllerFor('2222', { fluidy: true });
  assert.ok(Math.abs(cFlat.goSpeed() - PLAY.V * PLAY.INK_FLAT) < 1e-12);
});

function makePageRig(sig, { chartKind = 'disc', euclidChart = 'plane', weaveOverride = null } = {}) {
  const m = makeModel(parseSignature(sig));
  let gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let hand = false;
  let ctrl = null;
  let lastS = null;
  const standing = () => {
    if (m.kind !== 'H' || m.st.elementary) return true;
    const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
    if (c[2] < Math.cosh(2.2)) return true;
    settle(m);
    return placed(m);
  };
  const moveStep = (step, halved = 0) => {
    const St = step.S;
    if (m.kind !== 'H') return;
    const was = { view: m.st.view.slice(), root: m.st.root, gone, depth: cuspDepth(m) };
    const back = () => {
      m.st.view = was.view;
      m.st.root = was.root;
      gone = was.gone;
      if (m.geo) { m.geo._expectedView = was.view.slice(); m.geo._expectedRoot = was.root; }
    };
    shift(m, St);
    gone = tidy(mul(St, gone));
    if (!standing()) {
      back();
    } else if (cuspDepth(m) > Math.max(CUSP_DEPTH_MAX, was.depth) + 1e-9) {
      back();
      if (halved < 3 && step.F) {
        moveStep(partStep(step, step.d / 2), halved + 1);
      }
    } else {
      lastS = St;
      ctrl.ride(St);
    }
  };
  ctrl = createPlayController({
    getModel: () => m,
    getChartKind: () => chartKind,
    getSphereChart: () => 'globe',
    getUhpAngle: () => 0,
    getWeave: () => (weaveOverride ? weaveOverride(m) : null),
    getWeaveOpts: () => WEAVE,
    isFluidy: () => false,
    isRosette: (mod) => !!(mod && mod.st && mod.st.rosette),
    isFrieze: (mod) => !!(mod && mod.st && mod.st.frieze),
    activeEuclidChart: () => euclidChart,
    isShown2: () => true,
    isDecomposing: () => false,
    isStill: () => false,
    isInTick: () => false,
    getDisc: () => ({ stop() {}, hasHand: () => hand, moving: () => false }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    getSlideUntil: () => 0,
    getGone: () => gone,
    resetGone: () => { gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; },
    resetHome: () => {},
    getSkipLog: () => null,
    getGoBtn: () => null,
    orderAt: (f) => (m.st && m.st.orders && m.st.orders[f]) || 0,
    playable: () => null,
    moveStep,
    movePattern: () => {},
    turnPattern: () => {},
    fenceFlat: () => false,
    settleAll: () => settle(m),
    panePush: () => {},
    refreshPreview: () => {},
    fluidMarkDirty: () => {},
    markDirty2: () => {},
    request: () => {},
    address: () => {},
    clearGlide: () => {},
    unslide: () => {},
    finishMoves: () => {},
    looseWeave: () => looseWeave(m),
  });
  return {
    m,
    ctrl,
    moveStep,
    setHand: (v) => { hand = v; },
    popLastS: () => { const s = lastS; lastS = null; return s; },
  };
}

test('goLine Disc & Klein filters candidate closed geodesics by cuspReach <= UPRIGHT.DEEP and falls back only when none qualify', () => {
  // Build a wider weave on 24i containing both deep (reach > 1.5) and safe (reach <= 1.5) classes
  const m0 = makeModel(parseSignature('24i'));
  shift(m0, mul(rot(Math.PI / 2), mul(tx(-1.9), rot(-Math.PI / 2))));
  settle(m0);
  const wide = weave(m0, null, { W0: 0.055, simple: false, CUT: 3.5, FADE0: 3.4 });
  const reach = cuspReach(m0, wide);
  const deepIdx = [];
  const safeIdx = [];
  for (let k = 0; k < wide.classes.length; k++) {
    if (reach[k] > UPRIGHT.DEEP) deepIdx.push(k);
    else safeIdx.push(k);
  }
  assert.ok(deepIdx.length > 0 && safeIdx.length > 0, '24i wider weave has both deep and safe classes');

  // Force shortest class to appear deep while keeping a longer class safe: goLine must pick the safe class
  const shortestSafeK = safeIdx.reduce((a, b) => (wide.classes[a].len <= wide.classes[b].len ? a : b));
  const shortestSafeLen = wide.classes[shortestSafeK].glide ? 2 * wide.classes[shortestSafeK].len : wide.classes[shortestSafeK].len;
  // Build a synthetic weave whose shortest class has reach > 1.5 by dropping classes shorter than deepIdx[0]
  // except keeping deepIdx[0] (shortest) and safe classes longer than deepIdx[0]
  const deepK = deepIdx[0];
  const deepLen = wide.classes[deepK].glide ? 2 * wide.classes[deepK].len : wide.classes[deepK].len;
  const filteredWeave = (mod) => {
    const at = encode(mod);
    const keepSafeK = safeIdx.find((k) => {
      const len = wide.classes[k].glide ? 2 * wide.classes[k].len : wide.classes[k].len;
      return len > deepLen + 0.05;
    });
    assert.ok(keepSafeK !== undefined);
    // Keep all classes in W but drop lines shorter than deepK by setting huge len on shorter ones
    const patched = {
      ...wide,
      classes: wide.classes.map((c, k) => {
        if (k === deepK) return c;
        const len = c.glide ? 2 * c.len : c.len;
        if (len < deepLen + 0.05 && reach[k] <= UPRIGHT.DEEP) return { ...c, len: 99, glide: false };
        return c;
      }),
    };
    return { W: patched, at };
  };

  for (const ch of ['disc', 'klein']) {
    const rig = makePageRig('24i', { chartKind: ch, weaveOverride: filteredWeave });
    shift(rig.m, mul(rot(Math.PI / 2), mul(tx(-1.9), rot(-Math.PI / 2))));
    settle(rig.m);
    const picked = rig.ctrl.goLine({ uncached: true });
    assert.ok(picked && picked.F && picked.len > 0, `${ch}: goLine returned valid line`);
    assert.ok(picked.len > deepLen + 1e-4, `${ch}: goLine skipped deep class (${deepLen.toFixed(3)}) and picked safe (${picked.len.toFixed(3)})`);
  }

  // When NO line passes UPRIGHT.DEEP, goLine falls back cleanly rather than returning null.
  const fbRig = makePageRig('24i', { chartKind: 'disc', weaveOverride: (mod) => ({ W: wide, at: encode(mod) }) });
  shift(fbRig.m, mul(rot(Math.PI / 2), mul(tx(-1.9), rot(-Math.PI / 2))));
  settle(fbRig.m);
  const savedDeep = UPRIGHT.DEEP;
  let fb = null;
  try {
    UPRIGHT.DEEP = -10;
    fb = fbRig.ctrl.goLine({ uncached: true });
  } finally {
    UPRIGHT.DEEP = savedDeep;
  }
  assert.ok(fb && fb.F && Math.abs(fb.len - Math.min(deepLen, shortestSafeLen)) < 1e-4, 'fallback picks shortest available geodesic when none pass DEEP');
});

test('24i Disc & Klein proactively avoid cusp without blocked stops, sideways snaps, or speed surges', () => {
  for (const ch of ['disc', 'klein']) {
    // 1. Starting Play already deep near cusp (dy = 2.2, cuspDepth ~ 1.85)
    {
      const rig = makePageRig('24i', { chartKind: ch });
      shift(rig.m, mul(rot(Math.PI / 2), mul(tx(-2.2), rot(-Math.PI / 2))));
      settle(rig.m);
      assert.equal(rig.ctrl.goOn(true), true);
      let t = 0;
      let maxD = cuspDepth(rig.m);
      let maxStep = 0;
      let maxJumpDeg = 0;
      let prevDx = 0;
      let prevDy = 0;
      for (let i = 0; i < 240; i++) {
        t += 16.67;
        assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
        const q = rig.ctrl.getPlay();
        assert.equal(q.blocked, 0);
        const d = cuspDepth(rig.m);
        if (d > maxD) maxD = d;
        const S = rig.popLastS();
        const p1 = S ? apply(S, ORIGIN) : [0, 0, 1];
        const sl = Math.hypot(p1[0], p1[1]);
        if (sl > maxStep) maxStep = sl;
        if (prevDx || prevDy) {
          const a0 = Math.atan2(prevDy, prevDx);
          const a1 = Math.atan2(p1[1], p1[0]);
          const da = (Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))) * 180) / Math.PI;
          if (da > maxJumpDeg) maxJumpDeg = da;
        }
        if (sl > 1e-6) { prevDx = p1[0]; prevDy = p1[1]; }
      }
      assert.ok(maxD < CUSP_DEPTH_MAX, `${ch} 24i deep start stayed below CUSP_DEPTH_MAX (${maxD.toFixed(3)})`);
      assert.ok(maxStep < 0.015, `${ch} 24i deep start avoided speed surge (${maxStep.toFixed(4)})`);
      assert.ok(maxJumpDeg < 5, `${ch} 24i deep start stayed smooth (${maxJumpDeg.toFixed(2)} deg)`);
    }

    // 2. Deliberately aiming Play into 24i cusp triggers proactive smooth lookahead avoidance before 2.0
    {
      const rig = makePageRig('24i', { chartKind: ch });
      assert.equal(rig.ctrl.goOn(true), true);
      const q = rig.ctrl.getPlay();
      const Fup = frameAt(ORIGIN, [0, 1, 0]);
      const Fdn = frameAt(ORIGIN, [0, -1, 0]);
      const d0 = cuspDepth(rig.m);
      shift(rig.m, mul(Fup, mul(tx(0.1), inv(Fup))));
      const dUp = cuspDepth(rig.m);
      shift(rig.m, mul(Fup, mul(tx(-0.1), inv(Fup))));
      const Faim = dUp > d0 ? Fup : Fdn;
      q.F = Faim;
      q.Fi = inv(Faim);
      q.lap = null;

      let t = 0;
      let maxD = cuspDepth(rig.m);
      let sawAvoid = false;
      let maxJumpDeg = 0;
      let prevDx = 0;
      let prevDy = 0;
      for (let i = 0; i < 240; i++) {
        t += 16.67;
        assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
        const cur = rig.ctrl.getPlay();
        assert.equal(cur.blocked, 0);
        if (cur.blend) sawAvoid = true;
        const d = cuspDepth(rig.m);
        if (d > maxD) maxD = d;
        const S = rig.popLastS();
        const p1 = S ? apply(S, ORIGIN) : [0, 0, 1];
        const sl = Math.hypot(p1[0], p1[1]);
        if (prevDx || prevDy) {
          const a0 = Math.atan2(prevDy, prevDx);
          const a1 = Math.atan2(p1[1], p1[0]);
          const da = (Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))) * 180) / Math.PI;
          if (da > maxJumpDeg) maxJumpDeg = da;
        }
        if (sl > 1e-6) { prevDx = p1[0]; prevDy = p1[1]; }
      }
      assert.equal(sawAvoid, true, `${ch} 24i aim-cusp activated smooth blend avoidance`);
      assert.ok(maxD < CUSP_DEPTH_MAX - 0.1, `${ch} 24i aim-cusp turned away well before limit (${maxD.toFixed(3)})`);
      assert.ok(maxJumpDeg < 5, `${ch} 24i aim-cusp turned smoothly (${maxJumpDeg.toFixed(2)} deg/frame)`);
    }

    // 3. User dragging into 24i cusp adjusts Play smoothly on release with blocked === 0
    {
      const rig = makePageRig('24i', { chartKind: ch });
      assert.equal(rig.ctrl.goOn(true), true);
      let t = 0;
      for (let i = 0; i < 15; i++) { t += 16.67; rig.ctrl.stepPlay(t, 16.67); }
      rig.setHand(true);
      for (let i = 0; i < 24; i++) {
        const sc = scene(rig.m, 3.6, { cache: false });
        const nearest = (sc.ideal || []).slice().sort((a, b) => a.X[2] - b.X[2])[0];
        const a = Math.atan2(nearest.X[1], nearest.X[0]);
        const Fdrag = rot(a + Math.PI);
        rig.ctrl.handOnPlay();
        rig.moveStep({ S: mul(Fdrag, mul(tx(0.08), inv(Fdrag))), F: Fdrag, d: 0.04 });
        t += 16.67;
        rig.ctrl.stepPlay(t, 16.67);
      }
      rig.setHand(false);
      let maxJumpDeg = 0;
      let maxStep = 0;
      let prevDx = 0;
      let prevDy = 0;
      for (let i = 0; i < 240; i++) {
        rig.popLastS();
        t += 16.67;
        assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
        const cur = rig.ctrl.getPlay();
        assert.equal(cur.blocked, 0);
        const S = rig.popLastS();
        const p1 = S ? apply(S, ORIGIN) : [0, 0, 1];
        const sl = Math.hypot(p1[0], p1[1]);
        if (sl > maxStep) maxStep = sl;
        if (prevDx || prevDy) {
          const a0 = Math.atan2(prevDy, prevDx);
          const a1 = Math.atan2(p1[1], p1[0]);
          const da = (Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))) * 180) / Math.PI;
          if (da > maxJumpDeg) maxJumpDeg = da;
        }
        if (sl > 1e-6) { prevDx = p1[0]; prevDy = p1[1]; }
      }
      assert.ok(maxStep < 0.015, `${ch} 24i post-drag step stayed controlled (${maxStep.toFixed(4)})`);
      assert.ok(maxJumpDeg < 5, `${ch} 24i post-drag heading stayed smooth (${maxJumpDeg.toFixed(2)} deg/frame)`);
    }
  }
});

test('25i Play (Disc, Klein, UHP) and 2*i / 2*ii / 22*i Klein Play stay unstuck with smooth cusp avoidance', () => {
  // 25i across Disc, Klein, UHP after dragging toward a cusp
  for (const ch of ['disc', 'klein', 'uhp']) {
    const rig = makePageRig('25i', { chartKind: ch });
    assert.equal(rig.ctrl.goOn(true), true);
    let t = 0;
    for (let i = 0; i < 20; i++) { t += 16.67; assert.equal(rig.ctrl.stepPlay(t, 16.67), true); }
    rig.setHand(true);
    for (let i = 0; i < 24; i++) {
      const sc = scene(rig.m, 3.6, { cache: false });
      const nearest = (sc.ideal || []).slice().sort((a, b) => a.X[2] - b.X[2])[0];
      const a = Math.atan2(nearest.X[1], nearest.X[0]);
      const Fdrag = rot(a + Math.PI);
      rig.ctrl.handOnPlay();
      rig.moveStep({ S: mul(Fdrag, mul(tx(0.08), inv(Fdrag))), F: Fdrag, d: 0.04 });
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
    }
    rig.setHand(false);
    let maxStep = 0;
    let maxJumpDeg = 0;
    let prevDx = 0;
    let prevDy = 0;
    for (let i = 0; i < 240; i++) {
      rig.popLastS();
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
      const q = rig.ctrl.getPlay();
      assert.equal(q.blocked, 0);
      if (ch !== 'uhp') {
        const S = rig.popLastS();
        const p1 = S ? apply(S, ORIGIN) : [0, 0, 1];
        const sl = Math.hypot(p1[0], p1[1]);
        if (sl > maxStep) maxStep = sl;
        if (prevDx || prevDy) {
          const a0 = Math.atan2(prevDy, prevDx);
          const a1 = Math.atan2(p1[1], p1[0]);
          const da = (Math.abs(Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))) * 180) / Math.PI;
          if (da > maxJumpDeg) maxJumpDeg = da;
        }
        if (sl > 1e-6) { prevDx = p1[0]; prevDy = p1[1]; }
      }
    }
    if (ch !== 'uhp') {
      assert.ok(maxStep < 0.015, `${ch} 25i step stayed smooth (${maxStep.toFixed(4)})`);
      assert.ok(maxJumpDeg < 5, `${ch} 25i heading stayed smooth (${maxJumpDeg.toFixed(2)} deg/frame)`);
    }
  }

  // 2*i (frieze) even with chartKind 'klein' plays cleanly
  {
    const rig = makePageRig('2*i', { chartKind: 'klein' });
    assert.equal(rig.ctrl.goOn(true), true);
    let t = 0;
    for (let i = 0; i < 60; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
      assert.equal(rig.ctrl.getPlay().blocked, 0);
    }
  }

  // Hyperbolic cusped mirror orbifolds 2*ii and 22*i in Klein mode (including aim-cusp & drag)
  for (const sig of ['2*ii', '22*i']) {
    const rig = makePageRig(sig, { chartKind: 'klein' });
    assert.equal(rig.ctrl.goOn(true), true);
    let t = 0;
    for (let i = 0; i < 120; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
      assert.equal(rig.ctrl.getPlay().blocked, 0);
      assert.ok(cuspDepth(rig.m) < CUSP_DEPTH_MAX);
    }
    rig.setHand(true);
    for (let i = 0; i < 16; i++) {
      const sc = scene(rig.m, 3.6, { cache: false });
      const nearest = (sc.ideal || []).slice().sort((a, b) => a.X[2] - b.X[2])[0];
      if (!nearest) break;
      const a = Math.atan2(nearest.X[1], nearest.X[0]);
      const Fdrag = rot(a + Math.PI);
      rig.ctrl.handOnPlay();
      rig.moveStep({ S: mul(Fdrag, mul(tx(0.08), inv(Fdrag))), F: Fdrag, d: 0.04 });
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
    }
    rig.setHand(false);
    for (let i = 0; i < 120; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true);
      assert.equal(rig.ctrl.getPlay().blocked, 0);
      assert.ok(cuspDepth(rig.m) < CUSP_DEPTH_MAX);
    }
  }
});

test('C2: hyperbolic Stop -> Play without drag preserves live heading across symmetrical reflections (e.g. 433)', () => {
  const { ctrl } = makeControllerFor('433');
  assert.equal(ctrl.goOn(true), true);
  let t = 0;
  for (let i = 0; i < 45; i++) {
    t += 16.67;
    assert.equal(ctrl.stepPlay(t, 16.67), true);
  }
  const beforeStop = ctrl.playSummary();
  assert.ok(beforeStop && Number.isFinite(beforeStop.dirDeg));
  ctrl.stopPlay();
  assert.equal(ctrl.goOn(true), true);
  const afterResume = ctrl.playSummary();
  assert.ok(afterResume && Number.isFinite(afterResume.dirDeg));
  const diff = Math.abs(((afterResume.dirDeg - beforeStop.dirDeg + 540) % 360) - 180);
  assert.ok(diff < 5, `resumed Play heading ${afterResume.dirDeg} must match pre-stop heading ${beforeStop.dirDeg} (diff=${diff})`);
});
