import test from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, cardsOf, fromHash, featureOrder, activate, turnTwist } from '../../pqrs-pillows/src/state.js';
import { smoothWithDiscs, createSphereLifter } from '../src/sphere-lift.js';
import { computePattern, defaultModeParams, sphereCircle, DRAW_PRESETS } from '../src/modes.js';

const unit3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const ang3 = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));

test('sphereToPair inverts smoothOf.place across 3333, 2222, 2223, 2345, 4444', () => {
  const cases = [
    fromHash('#k=3333&m=1203&l=3.85&tw=0.25').state,
    fromHash('#k=2222&l=1.1&tw=0.22').state,
    fromHash('#k=2223&l=2.4&tw=0.18').state,
    fromHash('#k=2345&l=3.1&tw=-0.15').state,
    fromHash('#k=4444&l=4.2&tw=0.31').state,
  ];
  // Deterministic Fibonacci sphere samples (avoiding exact poles/equator singularities)
  const samples = [];
  const N = 120;
  const gr = (1 + Math.sqrt(5)) / 2;
  for (let i = 0; i < N; i++) {
    const z = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const th = (2 * Math.PI * i) / gr;
    samples.push([r * Math.cos(th), r * Math.sin(th), z]);
  }

  for (const st of cases) {
    const card = cardsOf(st).find((c) => c.active);
    const Sm = smoothWithDiscs(st, card, { radius: 1, memo: {} });
    const lifter = createSphereLifter(st, Sm);
    let worst = 0;
    for (const u of samples) {
      const p = lifter.sphereToPair(u);
      const back = Sm.place(p);
      assert.ok(back, `${st.k}: Sm.place returned null`);
      const err = ang3(u, unit3(back));
      if (err > worst) worst = err;
    }
    assert.ok(worst < 0.03, `${st.k}: round-trip error ${worst} too large`);
  }
});

test('liftCurve classifies bubble, collar (order & feature), and equator wave accurately', () => {
  const cases = [
    fromHash('#k=3333&m=1203&l=3.85&tw=0.25').state,
    fromHash('#k=2345&l=3.1&tw=0.2').state,
    fromHash('#k=2222&l=1.15&tw=0.25').state,
    fromHash('#k=2223&l=2.5&tw=0.2').state,
  ];
  for (const st of cases) {
    const card = cardsOf(st).find((c) => c.active);
    const Sm = smoothWithDiscs(st, card, { radius: 1, memo: {} });
    const lifter = createSphereLifter(st, Sm);

    // 1. Small circle around each cone point -> collar of exact order and feature!
    for (const c of Sm.cones) {
      const ring = sphereCircle(unit3(c.p), 0.14, 48);
      const lifted = lifter.liftCurve(ring, true);
      assert.ok(lifted, `${st.k} cone ${c.feature}: lift failed`);
      assert.equal(lifted.monodromy.type, 'collar', `${st.k} cone ${c.feature}: expected collar, got ${JSON.stringify(lifted.monodromy)}`);
      assert.equal(lifted.monodromy.order, featureOrder(st, c.feature), `${st.k} cone ${c.feature}: wrong order`);
      assert.equal(lifted.monodromy.feature, c.feature, `${st.k} cone ${c.feature}: wrong feature`);
    }

    // 2. Small circle far from all cone points -> bubble (order 1)
    let farPt = [0, 0, 1];
    let bestMin = 0;
    for (let i = 0; i < 60; i++) {
      const z = -0.8 + (1.6 * i) / 59, r = Math.sqrt(Math.max(0, 1 - z * z)), th = i * 2.39996;
      const cand = [r * Math.cos(th), r * Math.sin(th), z];
      const d = Math.min(...Sm.cones.map((c) => ang3(cand, unit3(c.p))));
      if (d > bestMin) { bestMin = d; farPt = cand; }
    }
    const bubble = lifter.liftCurve(sphereCircle(farPt, Math.min(0.12, bestMin * 0.4), 36), true);
    assert.equal(bubble.monodromy.type, 'bubble', `${st.k}: expected bubble, got ${JSON.stringify(bubble.monodromy)}`);

    // 3. Equator (non-degenerate only) -> infinite wave of length == cuff!
    if (!Sm.degenerate[0] && !Sm.degenerate[1]) {
      const eq = sphereCircle([0, 0, 1], Math.PI / 2, 72);
      const liftedEq = lifter.liftCurve(eq, true);
      assert.equal(liftedEq.monodromy.type, 'wave', `${st.k}: equator should be wave, got ${JSON.stringify(liftedEq.monodromy)}`);
      assert.ok(Math.abs(liftedEq.monodromy.length - Sm.cuff) < 0.05, `${st.k}: equator length ${liftedEq.monodromy.length} vs cuff ${Sm.cuff}`);
    }
  }
});

test('all 6 modes and sub-variants compute cleanly without jumps or NaNs', () => {
  const st = fromHash('#k=3333&m=1203&l=3.85&tw=0.25').state;
  const card = cardsOf(st).find((c) => c.active);
  const memo = {};
  const Sm = smoothWithDiscs(st, card, { radius: 1, memo });
  const base = defaultModeParams();

  const configs = [
    ['fixed', { ...base.fixed, poly: 'tetra' }],
    ['fixed', { ...base.fixed, poly: 'octa', radius: 48 }],
    ['fixed', { ...base.fixed, poly: 'cube', radius: 38 }],
    ['fixed', { ...base.fixed, poly: 'icosa', radius: 34 }],
    ['cones', { ...base.cones, space: 'sphere', rings: 2 }],
    ['cones', { ...base.cones, space: 'disk', rings: 2 }],
    ['voronoi', { ...base.voronoi, metric: 'disk' }],
    ['voronoi', { ...base.voronoi, metric: 'sphere' }],
    ['bands', { ...base.bands, family: 'great' }],
    ['bands', { ...base.bands, family: 'lat' }],
    ['bands', { ...base.bands, family: 'grid' }],
    ['bands', { ...base.bands, family: 'caps' }],
    ['waves', { ...base.waves, style: 'tennis' }],
    ['waves', { ...base.waves, style: 'wave' }],
    ['waves', { ...base.waves, style: 'spiral' }],
    ['waves', { ...base.waves, style: 'rose' }],
    ['draw', { ...base.draw, strokes: DRAW_PRESETS.starter() }],
    ['draw', { ...base.draw, strokes: DRAW_PRESETS.seam() }],
    ['draw', { ...base.draw, strokes: DRAW_PRESETS.belt() }],
  ];

  const distH = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
  for (const [mode, params] of configs) {
    const t0 = performance.now();
    const res = computePattern(st, Sm, mode, params);
    const ms = performance.now() - t0;
    assert.ok(res.curves.length > 0, `${mode}: no curves`);
    assert.ok(res.sphereCurves.length > 0, `${mode}: no sphereCurves`);
    for (const sc of res.sphereCurves) {
      assert.ok(sc.points.length >= 6, `${mode}: sphere curve too short`);
      for (let i = 0; i < sc.points.length; i++) assert.ok(Number.isFinite(sc.points[i]), `${mode}: non-finite sphere point`);
    }
    if (!res.nativeChain) {
      for (const c of res.curves) {
        assert.ok(c.chunks && c.chunks.length > 0, `${mode}: missing chunks`);
        for (const ch of c.chunks) {
          for (let i = 1; i < ch.pts.length; i++) {
            const d = distH(ch.pts[i - 1], ch.pts[i]);
            assert.ok(Number.isFinite(d) && d < 0.65, `${mode}: lifted step jump d=${d}`);
          }
        }
      }
    }
    assert.ok(ms < 250, `${mode}: took ${ms.toFixed(1)} ms`);
  }
});

test('circle grazing a cone point transitions cleanly from bubble to collar at 0.005 rad', () => {
  const st = fromHash('#k=3333&m=1203&l=3.85&tw=0.25').state;
  const card = cardsOf(st).find((c) => c.active);
  const Sm = smoothWithDiscs(st, card, { radius: 1, memo: {} });
  const lifter = createSphereLifter(st, Sm);
  const c = Sm.cones[0], cu = unit3(c.p);
  const ref = Math.abs(cu[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = unit3([cu[1] * ref[2] - cu[2] * ref[1], cu[2] * ref[0] - cu[0] * ref[2], cu[0] * ref[1] - cu[1] * ref[0]]);
  // Center offset by 0.25 rad from cone point: radius 0.245 misses cone (bubble), radius 0.255 encloses cone (collar)!
  const center = unit3([Math.cos(0.25) * cu[0] + Math.sin(0.25) * e1[0], Math.cos(0.25) * cu[1] + Math.sin(0.25) * e1[1], Math.cos(0.25) * cu[2] + Math.sin(0.25) * e1[2]]);
  const justOut = lifter.liftCurve(sphereCircle(center, 0.245, 72), true);
  const justIn = lifter.liftCurve(sphereCircle(center, 0.255, 72), true);
  assert.equal(justOut.monodromy.type, 'bubble');
  assert.equal(justIn.monodromy.type, 'collar');
  assert.equal(justIn.monodromy.order, 3);
  assert.equal(justIn.monodromy.feature, c.feature);
});

test('switching between all three Twisters has zero marker jump and continuous motion across tw=0', () => {
  const memo = {};
  const build = (st, opts = {}) => {
    const card = cardsOf(st).find((c) => c.active);
    return smoothWithDiscs(st, card, { radius: 1, memo, hold: card.pairs[0], ...opts });
  };
  const coneMap = (Sm) => [0, 1, 2, 3].map((f) => unit3(Sm.cones.find((c) => c.feature === f).p));
  const maxMove = (a, b) => Math.max(...[0, 1, 2, 3].map((f) => ang3(a[f], b[f]) * 180 / Math.PI));

  // 1. Multi-twister tour on 3333: move Twister 1 -> switch to Twister 2 -> move -> switch to Twister 3 -> switch back!
  let st = fromHash('#k=3333&m=1203&l=3.85&tw=0.25').state;
  let prev = coneMap(build(st, { cold: true }));

  // Move Twister 1 (03|12)
  st = turnTwist(st, 0.08);
  prev = coneMap(build(st));

  // Switch to Twister 2 (01|23): zero jump!
  st = activate(st, '01|23').state;
  let cur = coneMap(build(st));
  assert.ok(maxMove(prev, cur) < 1e-4, `switch 03|12 -> 01|23 jumped ${maxMove(prev, cur)} deg`);
  prev = cur;

  // Move Twister 2 smoothly in small steps
  for (let i = 0; i < 6; i++) {
    st = turnTwist(st, 0.02);
    cur = coneMap(build(st));
    assert.ok(maxMove(prev, cur) < 8, `step on 01|23 jumped ${maxMove(prev, cur)} deg`);
    prev = cur;
  }

  // Switch to Twister 3 (02|13): zero jump!
  st = activate(st, '02|13').state;
  cur = coneMap(build(st));
  assert.ok(maxMove(prev, cur) < 1e-4, `switch 01|23 -> 02|13 jumped ${maxMove(prev, cur)} deg`);
  prev = cur;

  // Move Twister 3 backward, then switch back to Twister 1 (03|12): zero jump!
  st = turnTwist(st, -0.05);
  prev = coneMap(build(st));
  st = activate(st, '03|12').state;
  cur = coneMap(build(st));
  assert.ok(maxMove(prev, cur) < 1e-4, `switch 02|13 -> 03|12 jumped ${maxMove(prev, cur)} deg`);

  // 2. Smooth continuity across tw = 0 (flat doubled-quadrilateral twin flip)
  let stFlat = fromHash('#k=3333&m=0123&l=2.634&tw=-0.015').state;
  const memoFlat = {};
  const buildFlat = (s, opts = {}) => {
    const card = cardsOf(s).find((c) => c.active);
    return smoothWithDiscs(s, card, { radius: 1, memo: memoFlat, hold: card.pairs[0], ...opts });
  };
  let pFlat = coneMap(buildFlat(stFlat, { cold: true }));
  for (let i = 0; i < 6; i++) {
    stFlat = turnTwist(stFlat, 0.005);
    const cFlat = coneMap(buildFlat(stFlat));
    assert.ok(maxMove(pFlat, cFlat) < 2.5, `tw=${stFlat.tw} across 0 jumped ${maxMove(pFlat, cFlat)} deg`);
    pFlat = cFlat;
  }

  // 3. Steady Play returns to exact starting marker pose after 1.000 full turn
  let stPlay = fromHash('#k=3333&m=1203&l=3.85&tw=0.25').state;
  const memoPlay = {};
  const buildPlay = (s, opts = {}) => {
    const card = cardsOf(s).find((c) => c.active);
    return smoothWithDiscs(s, card, { radius: 1, memo: memoPlay, hold: card.pairs[0], ...opts });
  };
  const startCones = coneMap(buildPlay(stPlay, { cold: true }));
  for (let i = 0; i < 20; i++) {
    stPlay = turnTwist(stPlay, 0.05);
    buildPlay(stPlay, { steady: true });
  }
  const endCones = coneMap(buildPlay(stPlay, { steady: true }));
  assert.ok(maxMove(startCones, endCones) < 0.05, `steady play drifted ${maxMove(startCones, endCones)} deg over 1 turn`);
});

