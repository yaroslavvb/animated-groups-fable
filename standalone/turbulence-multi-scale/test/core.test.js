import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BASE_DOMAIN_H,
  LEVEL_RATIO,
  MAX_LEVELS,
  MIN_ZOOM,
  MAX_ZOOM,
  COV_MIN,
  TIME_BETA,
  CASCADE_ALPHA,
  viewportWorldSize,
  levelDomainSize,
  createCamera,
  clampCamera,
  screenToWorld,
  worldToScreen,
  zoomAtScreenPoint,
  panByScreenDelta,
  pinchTransform,
  selectDisplayLevels,
  computeLevelDetailWeight,
  snapLevelCenter,
  computeChildToParentUV,
  computeCameraToLevelUV,
  computeScaleTimeStep,
  computeEddyDt,
  computeSubcycleSchedule,
} from '../src/math.js';

import {
  FLOW_PRESETS,
  RE_CRITICAL,
  RE_TURBULENT,
  computeFlowRegime,
  computeBaseSpeed,
  computeKinematicViscosity,
  hsvToRgb,
  generateTwoFluidSplatColor,
} from '../src/flow.js';

test('math constants match 1,000,000x (21-level) specification', () => {
  assert.equal(BASE_DOMAIN_H, 1.24);
  assert.equal(LEVEL_RATIO, 2.0);
  assert.equal(MAX_LEVELS, 21);
  assert.equal(MIN_ZOOM, 1.0);
  assert.equal(MAX_ZOOM, 1_000_000.0);
  assert.equal(COV_MIN, 1.06);
  assert.equal(TIME_BETA, 1.0);
  assert.equal(CASCADE_ALPHA, 0.0);
  assert.ok(Math.abs(TIME_BETA + CASCADE_ALPHA - 1.0) < 1e-15);
});

test('screenToWorld / worldToScreen roundtrip at zoom 500,000 for landscape and portrait', () => {
  const cases = [
    { cssW: 1440, cssH: 900, cx: 0.17, cy: -0.09, zoom: 500_000 },
    { cssW: 390, cssH: 844, cx: -0.11, cy: 0.23, zoom: 500_000 },
    { cssW: 1280, cssH: 720, cx: 0.0, cy: 0.0, zoom: 1 },
  ];

  for (const c of cases) {
    const cam = { cx: c.cx, cy: c.cy, zoom: c.zoom };
    for (const [sx, sy] of [[0, 0], [c.cssW * 0.27, c.cssH * 0.63], [c.cssW, c.cssH]]) {
      const w = screenToWorld(cam, sx, sy, c.cssW, c.cssH);
      const s2 = worldToScreen(cam, w.x, w.y, c.cssW, c.cssH);
      const w2 = screenToWorld(cam, s2.x, s2.y, c.cssW, c.cssH);
      assert.ok(Math.hypot(w2.x - w.x, w2.y - w.y) < 1e-11, `world roundtrip failed at zoom=${c.zoom}`);
      assert.ok(Math.abs(s2.x - sx) / c.cssW < 1e-11, `norm screen X roundtrip failed at zoom=${c.zoom}`);
      assert.ok(Math.abs(s2.y - sy) / c.cssH < 1e-11, `norm screen Y roundtrip failed at zoom=${c.zoom}`);
    }
  }
});

test('zoomAtScreenPoint keeps world anchor fixed (< 1e-11) at zoom 500,000', () => {
  for (const [cssW, cssH] of [[1440, 900], [390, 844]]) {
    const cam = { cx: 0.123, cy: -0.087, zoom: 500_000 };
    const sx = cssW * 0.37;
    const sy = cssH * 0.68;
    const before = screenToWorld(cam, sx, sy, cssW, cssH);
    zoomAtScreenPoint(cam, 1.35, sx, sy, cssW, cssH);
    const after = screenToWorld(cam, sx, sy, cssW, cssH);
    assert.ok(Math.abs(cam.zoom - 675_000) < 1e-6);
    assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 1e-11);

    const beforeOut = screenToWorld(cam, sx, sy, cssW, cssH);
    zoomAtScreenPoint(cam, 1 / 1.35, sx, sy, cssW, cssH);
    const afterOut = screenToWorld(cam, sx, sy, cssW, cssH);
    assert.ok(Math.hypot(afterOut.x - beforeOut.x, afterOut.y - beforeOut.y) < 1e-11);
  }
});

test('pinchTransform preserves world anchor (< 1e-11) at zoom 500,000 and handles pan/clamp', () => {
  const cssW = 1280;
  const cssH = 800;
  const cam = { cx: -0.14, cy: 0.09, zoom: 500_000 };
  const p0a = { x: 400, y: 300 };
  const p0b = { x: 700, y: 500 };
  const p1a = { x: 350, y: 240 };
  const p1b = { x: 800, y: 540 };
  const m0 = { x: 0.5 * (p0a.x + p0b.x), y: 0.5 * (p0a.y + p0b.y) };
  const m1 = { x: 0.5 * (p1a.x + p1b.x), y: 0.5 * (p1a.y + p1b.y) };

  const worldBefore = screenToWorld(cam, m0.x, m0.y, cssW, cssH);
  pinchTransform(cam, p0a, p0b, p1a, p1b, cssW, cssH);
  const worldAfter = screenToWorld(cam, m1.x, m1.y, cssW, cssH);

  assert.ok(cam.zoom > 500_000 && cam.zoom <= MAX_ZOOM);
  assert.ok(Math.hypot(worldAfter.x - worldBefore.x, worldAfter.y - worldBefore.y) < 1e-11);

  const zBefore = cam.zoom;
  pinchTransform(cam, { x: 500, y: 400 }, { x: 504, y: 403 }, { x: 520, y: 410 }, { x: 524, y: 413 }, cssW, cssH);
  assert.equal(cam.zoom, zBefore);
});

test('panByScreenDelta and clampCamera keep viewport inside Level 0', () => {
  const cam = createCamera();
  assert.deepEqual(cam, {
    baseOctave: 0,
    log2Zoom: 0,
    relX: 0,
    relY: 0,
    cx: 0,
    cy: 0,
    zoom: 1.0,
  });

  const cssW = 1000;
  const cssH = 500;
  const aspect = cssW / cssH;
  panByScreenDelta(cam, 100000, -100000, cssW, cssH);
  const { w: w0, h: h0 } = levelDomainSize(0, aspect);
  const { w: vw, h: vh } = viewportWorldSize(aspect, cam.zoom);
  assert.ok(cam.cx - vw * 0.5 >= -w0 * 0.5 - 1e-12);
  assert.ok(cam.cx + vw * 0.5 <= w0 * 0.5 + 1e-12);
  assert.ok(cam.cy - vh * 0.5 >= -h0 * 0.5 - 1e-12);
  assert.ok(cam.cy + vh * 0.5 <= h0 * 0.5 + 1e-12);

  cam.zoom = 9999999;
  clampCamera(cam, aspect);
  assert.ok(Math.abs(cam.zoom - 9999999) < 1e-3);
  assert.ok(cam.log2Zoom > Math.log2(MAX_ZOOM));
  cam.zoom = 0.1;
  clampCamera(cam, aspect);
  assert.equal(cam.zoom, MIN_ZOOM);
  assert.equal(cam.log2Zoom, 0);
});

test('selectDisplayLevels guarantees full viewport coverage >= COV_MIN (1.06) across zoom 1..1,000,000', () => {
  const aspects = [16 / 9, 1.0, 390 / 844];
  for (let i = 0; i <= 400; i++) {
    const zoom = Math.pow(MAX_ZOOM, i / 400);
    const sel = selectDisplayLevels(zoom);
    assert.ok(sel.hi >= 0 && sel.hi < MAX_LEVELS);
    assert.ok(sel.lo >= 0 && sel.lo <= sel.hi);
    assert.equal(sel.viewLevel, sel.hi);
    assert.equal(sel.maxActive, sel.hi + 2);
    assert.equal(sel.minActive, Math.max(0, sel.hi - 2));
    assert.ok(sel.maxActive - sel.minActive + 1 <= 5);
    assert.ok(sel.blend >= 0 && sel.blend <= 1);
    if (sel.hi === 0) assert.equal(sel.blend, 0);

    for (const aspect of aspects) {
      const vw = viewportWorldSize(aspect, zoom);
      const hiDom = levelDomainSize(sel.hi, aspect);
      const loDom = levelDomainSize(sel.lo, aspect);
      assert.ok(hiDom.w / vw.w >= COV_MIN - 1e-12, `hi w coverage failed at zoom=${zoom}`);
      assert.ok(hiDom.h / vw.h >= COV_MIN - 1e-12, `hi h coverage failed at zoom=${zoom}`);
      assert.ok(loDom.w / vw.w >= COV_MIN - 1e-12, `lo w coverage failed at zoom=${zoom}`);
      assert.ok(loDom.h / vw.h >= COV_MIN - 1e-12, `lo h coverage failed at zoom=${zoom}`);
    }
  }
});

test('snapLevelCenter locks level 0 to origin and snaps level >= 1 to integer texels up to L20', () => {
  assert.deepEqual(snapLevelCenter(0.5, -0.5, 0, 1.6, 128, 128), { cx: 0, cy: 0, ix: 0, iy: 0 });

  const aspect = 16 / 9;
  const simW = 224;
  const simH = 128;
  for (let level = 1; level < MAX_LEVELS; level++) {
    const { w, h } = levelDomainSize(level, aspect);
    const { w: w0, h: h0 } = levelDomainSize(0, aspect);
    const cellW = w / simW;
    const cellH = h / simH;
    const snapped = snapLevelCenter(0.123456, -0.098765, level, aspect, simW, simH);
    assert.ok(Number.isInteger(snapped.ix));
    assert.ok(Number.isInteger(snapped.iy));
    assert.ok(Math.abs(snapped.cx - snapped.ix * cellW) < 1e-15);
    assert.ok(Math.abs(snapped.cy - snapped.iy * cellH) < 1e-15);
    assert.ok(Math.abs(snapped.cx) <= 0.5 * (w0 - w) + cellW * 0.5 + 1e-12);
    assert.ok(Math.abs(snapped.cy) <= 0.5 * (h0 - h) + cellH * 0.5 + 1e-12);
  }
});

test('computeChildToParentUV and computeCameraToLevelUV preserve float64 precision at zoom 500,000', () => {
  const aspect = 1.6;
  const cam = { cx: 0.21345, cy: -0.04567, zoom: 500_000 };
  const { lo, hi } = selectDisplayLevels(cam.zoom);
  const loDom = levelDomainSize(lo, aspect);
  const hiDom = levelDomainSize(hi, aspect);
  const loSnap = snapLevelCenter(cam.cx, cam.cy, lo, aspect, 204, 128);
  const hiSnap = snapLevelCenter(cam.cx, cam.cy, hi, aspect, 204, 128);

  const childRect = { cx: hiSnap.cx, cy: hiSnap.cy, w: hiDom.w, h: hiDom.h };
  const parentRect = { cx: loSnap.cx, cy: loSnap.cy, w: loDom.w, h: loDom.h };
  const uvMap = computeChildToParentUV(childRect, parentRect);

  for (const [u, v] of [[0, 0], [0.5, 0.5], [1, 1], [0.23, 0.81]]) {
    const wxChild = childRect.cx + (u - 0.5) * childRect.w;
    const wyChild = childRect.cy + (v - 0.5) * childRect.h;
    const pu = uvMap.offsetX + uvMap.scaleX * u;
    const pv = uvMap.offsetY + uvMap.scaleY * v;
    const wxParent = parentRect.cx + (pu - 0.5) * parentRect.w;
    const wyParent = parentRect.cy + (pv - 0.5) * parentRect.h;
    assert.ok(Math.hypot(wxParent - wxChild, wyParent - wyChild) < 1e-15);
  }

  const camUV = computeCameraToLevelUV(cam, aspect, childRect);
  const vw = viewportWorldSize(aspect, cam.zoom);
  for (const [u, v] of [[0, 0], [0.5, 0.5], [1, 1]]) {
    const wxCam = cam.cx + (u - 0.5) * vw.w;
    const wyCam = cam.cy + (v - 0.5) * vw.h;
    const lu = camUV.offsetX + camUV.scaleX * u;
    const lv = camUV.offsetY + camUV.scaleY * v;
    const wxLvl = childRect.cx + (lu - 0.5) * childRect.w;
    const wyLvl = childRect.cy + (lv - 0.5) * childRect.h;
    assert.ok(Math.hypot(wxLvl - wxCam, wyLvl - wyCam) < 1e-15);
  }
});

test('computeScaleTimeStep and computeEddyDt enforce exact scale invariance across 21 levels', () => {
  assert.equal(computeScaleTimeStep(0.5, 100, 'realtime'), 0.025);
  assert.equal(computeScaleTimeStep(0.0001, 100, 'realtime'), 0.001);

  const dtFrame = 1 / 60;
  for (let level = 0; level < MAX_LEVELS; level++) {
    const zoom = Math.pow(LEVEL_RATIO, level);
    const dtWorld = computeScaleTimeStep(dtFrame, zoom, 'auto');
    const eddyDt = computeEddyDt(dtWorld, level);
    assert.ok(Math.abs(eddyDt - dtFrame) < 1e-12, `scale invariance failed at level ${level}`);
  }

  assert.equal(computeEddyDt(0.025, 20), 0.032);
});

test('selectDisplayLevels C2 continuity up to k=20 and computeLevelDetailWeight monotonicity', () => {
  for (let k = 1; k < MAX_LEVELS; k++) {
    const zBoundary = (Math.pow(2, k) * COV_MIN) / BASE_DOMAIN_H;
    const below = selectDisplayLevels(zBoundary * (1 - 1e-6));
    const above = selectDisplayLevels(zBoundary * (1 + 1e-6));
    assert.equal(below.hi, k - 1);
    assert.equal(above.hi, k);
    assert.equal(above.lo, k - 1);
    if (k === 1) {
      assert.equal(below.blend, 0);
    } else {
      assert.ok(below.blend > 0.999999, `below blend should approach 1 at k=${k}, got ${below.blend}`);
    }
    assert.ok(above.blend < 1e-12, `above blend should start at 0 at k=${k}, got ${above.blend}`);
  }

  assert.equal(computeLevelDetailWeight(0, 5.0), 0.0);
  for (let level = 1; level < MAX_LEVELS; level++) {
    let prev = -1;
    for (let c = level - 1.5; c <= level + 0.5; c += 0.1) {
      const w = computeLevelDetailWeight(level, c);
      assert.ok(w >= 0 && w <= 1);
      assert.ok(w >= prev - 1e-15);
      prev = w;
    }
    assert.equal(computeLevelDetailWeight(level, level - 1.2), 0);
    assert.equal(computeLevelDetailWeight(level, level + 0.04), 0);
    assert.equal(computeLevelDetailWeight(level, level + 0.8), 1);
  }
});

test('computeSubcycleSchedule handles viewLevel=19 without bit-shift overflow and averages <= 4.5 levels', () => {
  const viewLevel = 19;
  const loLevel = 18;
  const maxActive = 20;
  let totalStepped = 0;
  const cycleFrames = 64;

  for (let f = 0; f < cycleFrames; f++) {
    const sched = computeSubcycleSchedule(f, maxActive, viewLevel, loLevel);
    totalStepped += sched.length;
    for (let i = 1; i < sched.length; i++) {
      assert.ok(sched[i].level > sched[i - 1].level);
    }
    for (const level of [18, 19, 20]) {
      const found = sched.find((s) => s.level === level);
      assert.ok(found && found.dtMult === 1, `displayed/lookahead level ${level} must step every frame`);
    }
    for (const item of sched) {
      if (item.level >= loLevel) {
        assert.equal(item.dtMult, 1);
      } else {
        const diff = loLevel - item.level;
        assert.equal(item.dtMult, diff >= 6 ? 64 : (1 << diff));
      }
    }
  }

  const avgStepped = totalStepped / cycleFrames;
  assert.ok(avgStepped <= 4.5, `expected avg <= 4.5, got ${avgStepped}`);
});

test('flow presets, Reynolds regime classification, and two-fluid swatch helpers', () => {
  assert.deepEqual(Object.keys(FLOW_PRESETS), ['mixing', 'counter', 'wake', 'none']);
  assert.equal(RE_CRITICAL, 720);
  assert.equal(RE_TURBULENT, 1650);

  const lam = computeFlowRegime(0.35, 1.0, 'mixing');
  assert.equal(lam.name, 'laminar');
  assert.equal(lam.turbFactor, 0);
  assert.ok(lam.reynolds < RE_CRITICAL);

  const trans = computeFlowRegime(1.05, 1.0, 'mixing');
  assert.equal(trans.name, 'transitional');
  assert.ok(trans.turbFactor > 0.3 && trans.turbFactor < 0.6);
  assert.ok(trans.reynolds >= RE_CRITICAL && trans.reynolds < 1500);

  const turb = computeFlowRegime(2.15, 1.0, 'mixing');
  assert.equal(turb.name, 'turbulent');
  assert.equal(turb.turbFactor, 1);
  assert.ok(turb.reynolds >= RE_TURBULENT);

  let prevTurb = -1;
  for (let s = 0; s <= 3.0; s += 0.1) {
    const r = computeFlowRegime(s, 1.0, 'mixing');
    assert.ok(r.turbFactor >= prevTurb - 1e-15);
    prevTurb = r.turbFactor;
  }

  const free = computeFlowRegime(0.35, 1.0, 'none');
  assert.equal(free.name, 'free');
  assert.equal(free.turbFactor, 1.0);

  assert.ok(Math.abs(computeBaseSpeed(1.0) - 0.48) < 1e-12);
  assert.ok(Math.abs(computeKinematicViscosity(1.0) - 0.0015) < 1e-12);

  const red = hsvToRgb(0, 1, 1);
  assert.deepEqual(red, { r: 1, g: 0, b: 0 });
  const c0 = generateTwoFluidSplatColor(0);
  const c1 = generateTwoFluidSplatColor(1);
  assert.ok(c0.r > 0.8 && c0.g === 1.0);
  assert.ok(c1.r < -0.8 && c1.g === 1.0);
});
