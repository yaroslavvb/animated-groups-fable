import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BASE_DOMAIN_H,
  LEVEL_RATIO,
  WINDOW_SLOTS,
  SLIDER_MAX_LOG2_ZOOM,
  COV_MIN,
  createCamera,
  syncLegacyCamera,
  syncCameraFromLegacy,
  clampCamera,
  localDomainSize,
  viewportLocalSize,
  selectInfiniteLevels,
  selectDisplayLevels,
  rebaseCameraAndSlots,
  computeSlotDomainInBase,
  snapSlotCenterInBase,
  computeChildToParentUV,
  computeCameraToSlotUV,
  zoomByLog2AtScreenPoint,
  panByScreenDelta,
  pinchTransform,
  screenToLocal,
  localToScreen,
  computeRelativeScaleDt,
  computeSubcycleSchedule,
  formatInfiniteZoom,
} from '../src/math.js';

test('infinite-zoom constants and legacy camera sync', () => {
  assert.equal(WINDOW_SLOTS, 6);
  assert.ok(Math.abs(SLIDER_MAX_LOG2_ZOOM - Math.log2(1_000_000)) < 1e-12);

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

  // Unbounded log2Zoom >= 1020 sets legacy zoom to Infinity without breaking
  cam.baseOctave = 1198;
  cam.log2Zoom = 1200;
  cam.relX = 0.05;
  cam.relY = -0.03;
  clampCamera(cam, 16 / 9);
  assert.equal(cam.log2Zoom, 1200);
  assert.equal(cam.zoom, Infinity);
  assert.equal(cam.relX, 0.05);
  assert.equal(cam.relY, -0.03);

  // syncCameraFromLegacy converts legacy { cx, cy, zoom } objects
  const legacy = { cx: 0.12, cy: -0.08, zoom: 64 };
  syncCameraFromLegacy(legacy);
  assert.equal(legacy.baseOctave, 0);
  assert.equal(legacy.log2Zoom, 6);
  assert.equal(legacy.relX, 0.12);
  assert.equal(legacy.relY, -0.08);
  syncLegacyCamera(legacy);
  assert.equal(legacy.zoom, 64);
});

test('selectInfiniteLevels maintains <= 5 active slots, C2 quintic blend over 0.92, and COV_MIN coverage at octave=1200', () => {
  const aspects = [16 / 9, 1.0, 390 / 844];
  for (let log2Zoom = 0; log2Zoom <= 1250; log2Zoom += 0.37) {
    const sel = selectInfiniteLevels(log2Zoom);
    assert.equal(sel.viewLevel, sel.hi);
    assert.equal(sel.maxActive, sel.hi + 2);
    assert.equal(sel.minActive, Math.max(0, sel.hi - 2));
    assert.equal(sel.baseOctave, sel.minActive);
    assert.ok(sel.maxActive - sel.minActive + 1 <= 5);
    assert.ok(sel.blend >= 0 && sel.blend <= 1);
    if (sel.hi === 0) assert.equal(sel.blend, 0);

    for (const aspect of aspects) {
      const vw = viewportLocalSize(aspect, log2Zoom - sel.baseOctave);
      const hiDom = computeSlotDomainInBase(sel.hi, sel.baseOctave, aspect);
      const loDom = computeSlotDomainInBase(sel.lo, sel.baseOctave, aspect);
      assert.ok(hiDom.w / vw.w >= COV_MIN - 1e-12);
      assert.ok(hiDom.h / vw.h >= COV_MIN - 1e-12);
      assert.ok(loDom.w / vw.w >= COV_MIN - 1e-12);
      assert.ok(loDom.h / vw.h >= COV_MIN - 1e-12);
    }
  }

  // Quintic blend ramp over 0.22 of octave at deep octave k = 1200
  const k = 1200;
  const contOffset = Math.log2(BASE_DOMAIN_H / COV_MIN);
  const log2AtBoundary = k - contOffset;
  const justBelow = selectInfiniteLevels(log2AtBoundary - 1e-6);
  const midBlend = selectInfiniteLevels(log2AtBoundary + 0.11);
  const nearEnd = selectInfiniteLevels(log2AtBoundary + 0.22);
  assert.equal(justBelow.hi, k - 1);
  assert.ok(justBelow.blend > 0.999999);
  assert.equal(midBlend.hi, k);
  assert.ok(Math.abs(midBlend.blend - 0.5) < 1e-12);
  assert.equal(nearEnd.blend, 1.0);

  // selectDisplayLevels delegates to selectInfiniteLevels
  const d = selectDisplayLevels(1024);
  const inf = selectInfiniteLevels(10);
  assert.deepEqual(d, inf);
});

test('rebaseCameraAndSlots preserves exact geometry at octave=1200 (10^361x)', () => {
  const aspect = 16 / 10;
  const simW = 204;
  const simH = 128;

  const cam = createCamera();
  cam.baseOctave = 1198;
  cam.log2Zoom = 1200.6;
  cam.relX = 0.08234;
  cam.relY = -0.04112;
  syncLegacyCamera(cam);
  assert.equal(cam.zoom, Infinity);

  const slots = [];
  for (let oct = 1198; oct <= 1202; oct++) {
    const dom = computeSlotDomainInBase(oct, cam.baseOctave, aspect);
    const snap = snapSlotCenterInBase(cam.relX, cam.relY, oct, cam.baseOctave, aspect, simW, simH);
    slots.push({ octave: oct, cx: snap.cx, cy: snap.cy, w: dom.w, h: dom.h });
  }

  // Compute screen UV -> child slot UV before rebase
  const childSlotBefore = slots[3]; // octave 1201
  const parentSlotBefore = slots[2]; // octave 1200
  const camToChildBefore = computeCameraToSlotUV(cam, aspect, childSlotBefore);
  const childToParentBefore = computeChildToParentUV(childSlotBefore, parentSlotBefore);

  // Rebase from 1198 -> 1200 centered at slots[2] (octave 1200)
  const newBase = 1200;
  const newBaseSlot = slots[2];
  const surviving = slots.filter((s) => s.octave >= newBase);
  rebaseCameraAndSlots(cam, surviving, newBase, newBaseSlot.cx, newBaseSlot.cy);

  assert.equal(cam.baseOctave, 1200);
  assert.equal(newBaseSlot.cx, 0);
  assert.equal(newBaseSlot.cy, 0);
  const expectedNewDom = localDomainSize(aspect);
  assert.ok(Math.abs(newBaseSlot.w - expectedNewDom.w) < 1e-13);
  assert.ok(Math.abs(newBaseSlot.h - expectedNewDom.h) < 1e-13);

  const camToChildAfter = computeCameraToSlotUV(cam, aspect, surviving[1]);
  const childToParentAfter = computeChildToParentUV(surviving[1], surviving[0]);

  for (const key of ['offsetX', 'offsetY', 'scaleX', 'scaleY']) {
    assert.ok(Math.abs(camToChildAfter[key] - camToChildBefore[key]) < 1e-13, `camToChild ${key} mismatch`);
    assert.ok(Math.abs(childToParentAfter[key] - childToParentBefore[key]) < 1e-13, `childToParent ${key} mismatch`);
  }
});

test('screenToLocal, zoomByLog2AtScreenPoint, panByScreenDelta, pinchTransform preserve anchor < 1e-12 at octave=1200', () => {
  const cssW = 1280;
  const cssH = 800;
  const cam = {
    baseOctave: 1200,
    log2Zoom: 1202.25,
    relX: 0.043,
    relY: -0.029,
    cx: 0,
    cy: 0,
    zoom: Infinity,
  };

  // Roundtrip screenToLocal <-> localToScreen
  for (const [sx, sy] of [[0, 0], [317, 519], [cssW, cssH]]) {
    const loc = screenToLocal(cam, sx, sy, cssW, cssH);
    const back = localToScreen(cam, loc.x, loc.y, cssW, cssH);
    assert.ok(Math.hypot(back.x - sx, back.y - sy) < 1e-11);
  }

  // zoomByLog2AtScreenPoint anchor invariance
  const ax = cssW * 0.33;
  const ay = cssH * 0.71;
  const anchorBefore = screenToLocal(cam, ax, ay, cssW, cssH);
  zoomByLog2AtScreenPoint(cam, 1.75, ax, ay, cssW, cssH);
  const anchorAfter = screenToLocal(cam, ax, ay, cssW, cssH);
  assert.ok(Math.abs(cam.log2Zoom - 1204.0) < 1e-12);
  assert.ok(Math.hypot(anchorAfter.x - anchorBefore.x, anchorAfter.y - anchorBefore.y) < 1e-12);

  // panByScreenDelta shifts local center accurately
  const pBefore = screenToLocal(cam, 600, 400, cssW, cssH);
  panByScreenDelta(cam, 120, -80, cssW, cssH);
  const pAfter = screenToLocal(cam, 720, 320, cssW, cssH);
  assert.ok(Math.hypot(pAfter.x - pBefore.x, pAfter.y - pBefore.y) < 1e-12);

  // pinchTransform preserves anchor at octave=1200
  const p0a = { x: 400, y: 300 };
  const p0b = { x: 700, y: 500 };
  const p1a = { x: 350, y: 240 };
  const p1b = { x: 850, y: 560 };
  const m0 = { x: 0.5 * (p0a.x + p0b.x), y: 0.5 * (p0a.y + p0b.y) };
  const m1 = { x: 0.5 * (p1a.x + p1b.x), y: 0.5 * (p1a.y + p1b.y) };
  const pinchBefore = screenToLocal(cam, m0.x, m0.y, cssW, cssH);
  pinchTransform(cam, p0a, p0b, p1a, p1b, cssW, cssH);
  const pinchAfter = screenToLocal(cam, m1.x, m1.y, cssW, cssH);
  assert.ok(Math.hypot(pinchAfter.x - pinchBefore.x, pinchAfter.y - pinchBefore.y) < 1e-12);
});

test('computeRelativeScaleDt and computeSubcycleSchedule are invariant up to octave=1200+', () => {
  const dt = 1 / 60;
  for (let rel = -2; rel <= 3; rel++) {
    const r = computeRelativeScaleDt(dt, rel, 'auto');
    assert.ok(r.dtAdv > 0 && r.dtEddy > 0);
  }
  const r0 = computeRelativeScaleDt(dt, 0, 'auto');
  const r1 = computeRelativeScaleDt(dt, 1, 'auto');
  assert.ok(Math.abs(r0.dtEddy - dt) < 1e-12);
  assert.ok(Math.abs(r1.dtEddy / r0.dtEddy - Math.pow(LEVEL_RATIO, 2 / 3)) < 1e-12);

  // Subcycle schedule over minActive=1198..maxActive=1202
  let total = 0;
  for (let f = 0; f < 64; f++) {
    const sched = computeSubcycleSchedule(f, 1202, 1200, 1199, 1198);
    total += sched.length;
    assert.ok(sched.every((s) => s.level >= 1198 && s.level <= 1202));
    for (const req of [1199, 1200, 1201, 1202]) {
      const item = sched.find((s) => s.level === req);
      assert.ok(item && item.dtMult === 1);
    }
  }
  assert.equal(total / 64, 4.5);
});

test('formatInfiniteZoom formats compact SI + Unicode superscript exponents without overflow', () => {
  assert.equal(formatInfiniteZoom(0), '1.0×');
  assert.equal(formatInfiniteZoom(Math.log2(1400)), '1.4k×');
  assert.equal(formatInfiniteZoom(Math.log2(2_000_000)), '2.0M×');
  assert.equal(formatInfiniteZoom(Math.log2(1.4e12)), '1.4×10¹²×');
  assert.equal(formatInfiniteZoom(1200), '1.7×10³⁶¹×');
  assert.equal(formatInfiniteZoom(100000), '1.0×10³⁰¹⁰³×');
});
