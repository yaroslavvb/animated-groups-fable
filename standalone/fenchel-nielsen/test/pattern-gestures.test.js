import test from 'node:test';
import assert from 'node:assert/strict';
import { attachPatternGestures } from '../src/pattern-gestures.js';
import { makeModel, parseSignature, shift, settle, restand, cuspDepth, CUSP_DEPTH_MAX } from '../src/model.js';
import { weave, linesOf } from '../src/weave.js';
import { scene } from '../src/pattern.js';
import { tilesWithin } from '../src/tree.js';
import { lapOf } from '../src/play.js';
import { ORIGIN, apply, mul, inv, det, footOn, mcross, frameAt, tx, tidy } from '../src/hyp.js';

function makeMockCanvas() {
  const listeners = new Map();
  const canvas = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    setPointerCapture() {},
    emit(type, ev) {
      const fns = listeners.get(type) || [];
      for (const fn of fns) fn(ev);
    },
  };
  return canvas;
}

function makeGestureRig(opts = {}) {
  const canvas = makeMockCanvas();
  const pans = [];
  const zooms = [];
  const turns = [];
  const taps = [];
  const events = [];
  let panEnds = 0;
  let motions = 0;
  const paintStarts = [];
  const paintMoves = [];
  const paintEnds = [];
  const D = {
    kind: opts.kind || 'E',
    chart: opts.chart || 'disc',
    scaleE: 100,
    lockY: !!opts.lockY,
    toPoint: opts.toPoint || ((x, y) => {
      const u = (x - 200) / 100;
      const v = -(y - 200) / 100;
      return { z: [u, v], p: [u, v, 1] };
    }),
  };
  const rect = opts.rect || { left: 10, top: 20, width: 400, height: 400 };
  attachPatternGestures(
    canvas,
    D,
    {
      getRect: () => rect,
      getWheelRect: opts.getWheelRect || (() => rect),
      invalidateRect: () => {},
      getRpx: () => 200,
      getCx: () => 200,
      getCy: () => 200,
      geom: () => ({ S: 100, Rpx: 200, cx: 200, y0: 200, originScale: 100 }),
      scaleAt: () => 100,
    },
    {
      onTap: (p, u) => { taps.push({ p, u }); events.push({ type: 'tap', p, u }); },
      onPan: (from, to) => { pans.push({ from: from.slice(), to: to.slice() }); events.push({ type: 'pan', from: from.slice(), to: to.slice() }); },
      onPanEnd: () => { panEnds++; events.push({ type: 'panEnd' }); },
      onTurn: (p, angle) => { turns.push({ p, angle }); events.push({ type: 'turn', p, angle }); },
      onZoom: (factor, x, y) => { zooms.push({ factor, x, y }); events.push({ type: 'zoom', factor, x, y }); },
      onMotion: () => { motions++; },
      isWheelZoomKey: () => !!opts.wheelZoomKey,
      isPainting: () => !!opts.painting,
      onPaintStart: (at, id, localXY) => paintStarts.push({ at, id, localXY }),
      onPaintMove: (fromPt, toPt, id, localXY) => paintMoves.push({ fromPt, toPt, id, localXY }),
      onPaintEnd: (id, tap, at, unit, xy) => paintEnds.push({ id, tap, at, unit, xy }),
    },
  );
  return {
    canvas,
    D,
    pans,
    zooms,
    turns,
    taps,
    events,
    get panEnds() { return panEnds; },
    get motions() { return motions; },
    paintStarts,
    paintMoves,
    paintEnds,
  };
}

test('lockY enforces horizontal-only motion for frieze drag, wheel, and swipe', () => {
  const { canvas, D, pans } = makeGestureRig({ kind: 'E', lockY: true });

  // Mouse drag diagonally: only horizontal delta passes through
  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 210, clientY: 220, target: canvas });
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 260, clientY: 310, target: canvas });
  D.step(16, 16);
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'mouse', button: 0, clientX: 260, clientY: 310, target: canvas });
  assert.ok(pans.length >= 1, 'drag produced a pan');
  for (const p of pans) {
    assert.equal(p.to[1] - p.from[1], 0, 'mouse drag dy must be strictly 0 under lockY');
  }
  assert.ok(Math.abs(pans[0].to[0] - pans[0].from[0]) > 0.2, 'mouse drag dx preserved');

  // Pure vertical wheel is prevented (captured) without moving the strip
  pans.length = 0;
  let prevented = false;
  const taken = D.wheel({
    clientX: 210,
    clientY: 220,
    deltaMode: 0,
    deltaX: 0,
    deltaY: 120,
    ctrlKey: false,
    timeStamp: 100,
    preventDefault() { prevented = true; },
  });
  assert.equal(taken, true);
  assert.equal(prevented, true);
  assert.equal(D.moving(), false, 'pure vertical wheel starts no motion under lockY');

  // Diagonal wheel produces strictly horizontal motion
  D.wheel({
    clientX: 210,
    clientY: 220,
    deltaMode: 0,
    deltaX: 80,
    deltaY: 140,
    ctrlKey: false,
    timeStamp: 120,
    preventDefault() {},
  });
  for (let i = 1; i <= 30; i++) D.step(120 + i * 16, 16);
  assert.ok(pans.length > 0, 'diagonal wheel produced horizontal steps');
  for (const p of pans) {
    assert.equal(p.to[1] - p.from[1], 0, 'wheel dy must be strictly 0 under lockY');
  }
});

test('pattern canvas suppresses contextmenu, selectstart, and direct canvas touchstart', () => {
  const { canvas } = makeGestureRig();

  let ctxPrevented = false;
  canvas.emit('contextmenu', { target: canvas, preventDefault() { ctxPrevented = true; } });
  assert.equal(ctxPrevented, true, 'contextmenu prevented');

  let selPrevented = false;
  canvas.emit('selectstart', { target: canvas, preventDefault() { selPrevented = true; } });
  assert.equal(selPrevented, true, 'selectstart prevented');

  let touchCanvasPrevented = false;
  canvas.emit('touchstart', { target: canvas, preventDefault() { touchCanvasPrevented = true; } });
  assert.equal(touchCanvasPrevented, true, 'touchstart on canvas prevented');

  let touchOtherPrevented = false;
  canvas.emit('touchstart', { target: { tagName: 'BUTTON' }, preventDefault() { touchOtherPrevented = true; } });
  assert.equal(touchOtherPrevented, false, 'touchstart on non-canvas target untouched');
});

test('painting forwards localXY coordinates on start and move', () => {
  const { canvas, paintStarts, paintMoves } = makeGestureRig({ painting: true });
  canvas.emit('pointerdown', { pointerId: 7, pointerType: 'pen', button: 0, clientX: 160, clientY: 180, target: canvas });
  assert.equal(paintStarts.length, 1);
  assert.deepEqual(paintStarts[0].localXY, [150, 160]);
  canvas.emit('pointermove', { pointerId: 7, pointerType: 'pen', button: 0, clientX: 190, clientY: 210, target: canvas });
  assert.equal(paintMoves.length, 1);
  assert.deepEqual(paintMoves[0].localXY, [180, 190]);
});

test('22*∞ long-running Play relap with orientation-flipped standing tile stays drift- and cusp-free over 150 units', () => {
  const m = makeModel(parseSignature('22*i'));
  const W = weave(m, null, { W0: 0.055 });
  const lines = linesOf(m, W, scene(m, 3.6, { cache: false }).tiles || [], 3.2);
  let best = null;
  for (const l of lines) {
    const c = W.classes[l.k], len = c.glide ? 2 * c.len : c.len, off = Math.abs(l.n[2]);
    if (!best || len < best.len - 1e-6 || (len < best.len + 1e-6 && off < best.off)) best = { len, off, n: l.n };
  }
  assert.ok(best && best.len > 0);
  const foot = footOn(ORIGIN, best.n);
  let T = mcross(foot, best.n);
  if (T[0] > 1e-9 || (Math.abs(T[0]) <= 1e-9 && T[1] < 0)) T = [-T[0], -T[1], -T[2]];
  const F = frameAt(foot, T), Fi = inv(F);

  const s0 = det(m.st.view) < 0 ? -1 : 1;
  let flip = null;
  for (const t of tilesWithin(m.geo, 4.0)) {
    if (t.par !== 0 || (det(t.M) < 0 ? -1 : 1) === s0) continue;
    if (!flip || t.M[8] < flip.z) flip = { z: t.M[8], view: t.M.slice(), root: t.y };
  }
  assert.ok(flip, 'found orientation-flipped standing tile for 22*∞');

  const lap = { view: m.st.view.slice(), root: m.st.root, flip, at: 0, next: best.len, miss: 0, len: best.len };
  let totalLaps = 0, maxCusp = 0;
  const ds = 0.05;
  const stepS = mul(F, mul(tx(ds), Fi));
  for (let i = 0; i < 3000; i++) {
    shift(m, stepS);
    const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
    if (c[2] >= Math.cosh(2.2)) settle(m);
    const cd = cuspDepth(m);
    if (cd > maxCusp) maxCusp = cd;
    assert.ok(cd < CUSP_DEPTH_MAX, `cuspDepth ${cd} stayed below ${CUSP_DEPTH_MAX} at step ${i}`);
    lap.at += ds;
    if (lap.at >= lap.next) {
      const { laps, into } = lapOf(lap.at, lap.len);
      const Sinto = mul(F, mul(tx(into), Fi));
      let ok = restand(m, tidy(mul(Sinto, lap.view)), lap.root);
      if (!ok) ok = restand(m, tidy(mul(Sinto, lap.flip.view)), lap.flip.root);
      assert.equal(ok, true, `relap succeeded at lap ${totalLaps + laps}`);
      lap.at = into;
      lap.next = lap.len;
      totalLaps += laps;
    }
  }
  assert.ok(totalLaps >= 60, `completed ${totalLaps} exact laps (150 units)`);
  assert.ok(maxCusp < CUSP_DEPTH_MAX - 0.5, `max cuspDepth ${maxCusp.toFixed(3)} stayed well clear of fence`);
});

test('two-finger touch pinch zooms 1:1 per frame around midpoint and supports simultaneous pan+pinch+twist', () => {
  const rig = makeGestureRig({ kind: 'E' });
  const { canvas, D, zooms, pans, turns, events, taps } = rig;

  // Two fingers down at (170, 220) and (250, 220): d0 = 80, midpoint client (210, 220) -> local (200, 200)
  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 170, clientY: 220, target: canvas });
  canvas.emit('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 250, clientY: 220, target: canvas });
  assert.equal(D.twin(), true);

  // Pure pinch outward: (150, 220) and (270, 220) -> d1 = 120, ratio = 1.5
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 150, clientY: 220, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 270, clientY: 220, target: canvas });
  D.step(16, 16);
  assert.equal(zooms.length, 1);
  assert.ok(Math.abs(zooms[0].factor - 1.5) < 1e-9, `factor=${zooms[0].factor}`);
  assert.equal(zooms[0].x, 200);
  assert.equal(zooms[0].y, 200);
  assert.equal(pans.length, 0);
  assert.equal(turns.length, 0);

  // Simultaneous pan (+20, -10), pinch (120 -> 144, ratio 1.2), and 90-degree CCW twist (in screen y-down, vector rotates -90 deg)
  events.length = 0;
  // Previous was (150, 220) and (270, 220) -> mid (210, 220), vec (120, 0).
  // New mid (230, 210), vec (0, -144) -> endpoints (230, 282) and (230, 138)
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 230, clientY: 282, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 230, clientY: 138, target: canvas });
  D.step(32, 16);
  assert.deepEqual(events.map((e) => e.type), ['pan', 'zoom', 'turn']);
  assert.ok(Math.abs(pans[0].to[0] - pans[0].from[0] - 0.2) < 1e-9);
  assert.ok(Math.abs(pans[0].to[1] - pans[0].from[1] - 0.1) < 1e-9);
  assert.ok(Math.abs(zooms[1].factor - 1.2) < 1e-9);
  assert.equal(zooms[1].x, 220);
  assert.equal(zooms[1].y, 190);
  assert.ok(Math.abs(turns[0].angle - Math.PI / 2) < 1e-9, `turn=${turns[0].angle}`);

  // Extreme single-frame jump clamps dLogZ to [-0.5, 0.5]
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 230, clientY: 410, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 230, clientY: 10, target: canvas });
  D.step(48, 16);
  assert.ok(Math.abs(zooms[2].factor - Math.exp(0.5)) < 1e-9);

  canvas.emit('pointerup', { type: 'pointerup', pointerId: 2, pointerType: 'touch', clientX: 230, clientY: 10, target: canvas });
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'touch', clientX: 230, clientY: 410, target: canvas });
  assert.equal(taps.length, 0);
});

test('Fluid Draw 2-finger pinch switches from paint stroke to pinch zoom cleanly', () => {
  const rig = makeGestureRig({ kind: 'E', painting: true });
  const { canvas, D, zooms, paintStarts, paintMoves, paintEnds } = rig;

  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 160, clientY: 220, target: canvas });
  assert.equal(paintStarts.length, 1);
  // Second finger arrives -> stops painting and enters twin
  canvas.emit('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 260, clientY: 220, target: canvas });
  assert.equal(paintEnds.length, 1);
  assert.equal(paintEnds[0].tap, false);
  assert.equal(D.twin(), true);

  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 140, clientY: 220, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 280, clientY: 220, target: canvas });
  D.step(16, 16);
  assert.equal(paintMoves.length, 0);
  assert.equal(zooms.length, 1);
  assert.ok(Math.abs(zooms[0].factor - 1.4) < 1e-6);
});

test('Safari gesture events support pure pinch, pure twist, deadzone arbitration, leap guards, and outside-toPoint fallback', () => {
  // Pure pinch activates zoom immediately and smooths to exact target scale
  {
    const { canvas, D, zooms, turns } = makeGestureRig({ kind: 'E' });
    D.gesture({ type: 'gesturestart', clientX: 160, clientY: 170, preventDefault() {} });
    D.gesture({ type: 'gesturechange', clientX: 160, clientY: 170, scale: 1.4, rotation: 0, preventDefault() {} });
    D.gesture({ type: 'gestureend', clientX: 160, clientY: 170, preventDefault() {} });
    for (let i = 1; i <= 40; i++) D.step(i * 16, 16);
    const total = zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(total - 1.4) < 1e-4, `total=${total}`);
    assert.equal(zooms[0].x, 150);
    assert.equal(zooms[0].y, 150);
    assert.equal(turns.length, 0);
  }

  // Pure twist activates turn immediately
  {
    const { D, zooms, turns } = makeGestureRig({ kind: 'E' });
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, preventDefault() {} });
    D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1, rotation: 15, preventDefault() {} });
    D.step(16, 16);
    assert.equal(zooms.length, 0);
    assert.equal(turns.length, 1);
    assert.ok(Math.abs(turns[0].angle + (15 * Math.PI) / 180) < 1e-9);
  }

  // Competing pinch + twist: small jitter held below G_ZM_DEAD (0.045) / G_RO_DEAD (4), flushed on crossing
  {
    const { D, zooms, turns } = makeGestureRig({ kind: 'E' });
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, preventDefault() {} });
    D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1.02, rotation: 2, preventDefault() {} });
    D.step(16, 16);
    assert.equal(zooms.length, 0, 'below G_ZM_DEAD');
    assert.equal(turns.length, 0, 'below G_RO_DEAD');
    // Cross G_ZM_DEAD -> flushes full accumulated log(1.06), while rotation (2 + 3 = 5 < G_RO_LOCKED=7) stays gated
    D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1.06, rotation: 5, preventDefault() {} });
    for (let i = 2; i <= 40; i++) D.step(i * 16, 16);
    const total = zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(total - 1.06) < 1e-4, `flushed full pendZm=${total}`);
    assert.equal(turns.length, 0, 'rotation held below G_RO_LOCKED=7 while zmOn');
    // Cross G_RO_LOCKED (5 + 3 = 8 >= 7) -> flushes full 8 degrees
    D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1.06, rotation: 8, preventDefault() {} });
    D.step(700, 16);
    assert.equal(turns.length, 1);
    assert.ok(Math.abs(turns[0].angle + (8 * Math.PI) / 180) < 1e-9);
  }

  // Leap guard ignores single-step jumps >= PINCH_LEAP (0.35) or >= TWIST_LEAP (40)
  {
    const { D, zooms, turns } = makeGestureRig({ kind: 'E' });
    D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, preventDefault() {} });
    D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 2.0, rotation: 45, preventDefault() {} });
    D.step(16, 16);
    assert.equal(zooms.length, 0);
    assert.equal(turns.length, 0);
  }

  // Outside D.toPoint but inside canvas bounds: anchors zoom at (getCx(), getCy()) and skips twist
  {
    const { D, zooms, turns } = makeGestureRig({
      kind: 'H',
      toPoint: (x, y) => (Math.hypot(x - 200, y - 200) < 100 ? { z: [0, 0], p: [0, 0, 1] } : null),
    });
    let prevented = false;
    const taken = D.gesture({ type: 'gesturestart', clientX: 25, clientY: 35, preventDefault() { prevented = true; } });
    assert.equal(taken, true);
    assert.equal(prevented, true);
    D.gesture({ type: 'gesturechange', clientX: 25, clientY: 35, scale: 1.25, rotation: 20, preventDefault() {} });
    for (let i = 1; i <= 40; i++) D.step(i * 16, 16);
    const total = zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(total - 1.25) < 1e-4);
    assert.equal(zooms[0].x, 200);
    assert.equal(zooms[0].y, 200);
    assert.equal(turns.length, 0);
    assert.equal(D.gesture({ type: 'gesturestart', clientX: 500, clientY: 500, preventDefault() {} }), false);
  }
});

test('wheel zoom supports ctrl/alt/meta/isWheelZoomKey with trackpad pinch vs mouse notch sensitivity and wheelRect without width', () => {
  // Trackpad pinch (ctrlKey + deltaMode 0 + |dy| < 40) -> dLogZ = -dy * 0.01
  {
    const rig = makeGestureRig({
      kind: 'E',
      getWheelRect: () => ({ left: 10, top: 20 }), // matches disc.js cached wheel rect without width/height
    });
    const { D, zooms } = rig;
    let prevented = false;
    const taken = D.wheel({
      clientX: 160,
      clientY: 170,
      deltaMode: 0,
      deltaX: 0,
      deltaY: -15,
      ctrlKey: true,
      altKey: false,
      metaKey: false,
      preventDefault() { prevented = true; },
    });
    assert.equal(taken, true);
    assert.equal(prevented, true);
    // Second wheel event while zooming exercises getWheelRect() without width/height
    assert.equal(
      D.wheel({
        clientX: 160,
        clientY: 170,
        deltaMode: 0,
        deltaX: 0,
        deltaY: -5,
        ctrlKey: true,
        preventDefault() {},
      }),
      true,
    );
    for (let i = 1; i <= 40; i++) D.step(i * 16, 16);
    const total = zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(total - Math.exp(0.2)) < 1e-4, `total=${total}`);
    assert.equal(zooms[0].x, 150);
    assert.equal(zooms[0].y, 150);
    assert.equal(rig.panEnds, 1);
  }

  // Discrete mouse wheel / altKey / metaKey / isWheelZoomKey -> dLogZ clamped to +-0.28 via -dy * 0.0025
  for (const mod of [
    { altKey: true },
    { metaKey: true },
    { wheelZoomKey: true },
  ]) {
    const { D, zooms, pans } = makeGestureRig({ kind: 'E', wheelZoomKey: !!mod.wheelZoomKey });
    const taken = D.wheel({
      clientX: 210,
      clientY: 220,
      deltaMode: 0,
      deltaX: 0,
      deltaY: -200,
      ctrlKey: false,
      altKey: !!mod.altKey,
      metaKey: !!mod.metaKey,
      preventDefault() {},
    });
    assert.equal(taken, true);
    for (let i = 1; i <= 40; i++) D.step(i * 16, 16);
    const total = zooms.reduce((p, z) => p * z.factor, 1);
    assert.ok(Math.abs(total - Math.exp(0.28)) < 1e-4, `clamped total=${total}`);
    assert.equal(pans.length, 0);
  }

  // Outside canvas returns false; inside canvas but outside toPoint anchors at center
  {
    const { D, zooms } = makeGestureRig({
      kind: 'H',
      toPoint: (x, y) => (Math.hypot(x - 200, y - 200) < 80 ? { z: [0, 0], p: [0, 0, 1] } : null),
    });
    assert.equal(D.wheel({ clientX: 500, clientY: 500, deltaMode: 0, deltaY: -10, ctrlKey: true, preventDefault() {} }), false);
    assert.equal(D.wheel({ clientX: 20, clientY: 30, deltaMode: 0, deltaY: -20, ctrlKey: true, preventDefault() {} }), true);
    for (let i = 1; i <= 40; i++) D.step(i * 16, 16);
    assert.ok(zooms.length > 0);
    assert.equal(zooms[0].x, 200);
    assert.equal(zooms[0].y, 200);
  }
});

test('B kind supports touch pinch, Safari gesture zoom, and wheel zoom without pan, turn, or tap', () => {
  const rig = makeGestureRig({ kind: 'B' });
  const { canvas, D, zooms, pans, turns, taps } = rig;

  // Single touch tap/drag does nothing
  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 210, clientY: 220, target: canvas });
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 240, clientY: 250, target: canvas });
  D.step(16, 16);
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'touch', clientX: 240, clientY: 250, target: canvas });
  assert.equal(taps.length, 0);
  assert.equal(pans.length, 0);

  // Two-finger pinch zooms cleanly and does not tap on release
  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 160, clientY: 220, target: canvas });
  canvas.emit('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 260, clientY: 220, target: canvas });
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 140, clientY: 250, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 290, clientY: 200, target: canvas });
  D.step(32, 16);
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 2, pointerType: 'touch', clientX: 290, clientY: 200, target: canvas });
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'touch', clientX: 140, clientY: 250, target: canvas });
  assert.ok(zooms.length === 1 && zooms[0].factor > 1.3);
  assert.equal(pans.length, 0);
  assert.equal(turns.length, 0);
  assert.equal(taps.length, 0);

  // Safari gesturechange with both scale and rotation zooms only
  zooms.length = 0;
  D.gesture({ type: 'gesturestart', clientX: 210, clientY: 220, preventDefault() {} });
  D.gesture({ type: 'gesturechange', clientX: 210, clientY: 220, scale: 1.3, rotation: 25, preventDefault() {} });
  for (let i = 1; i <= 40; i++) D.step(50 + i * 16, 16);
  const total = zooms.reduce((p, z) => p * z.factor, 1);
  assert.ok(Math.abs(total - 1.3) < 1e-4);
  assert.equal(turns.length, 0);
  assert.equal(pans.length, 0);

  // Wheel with ctrlKey zooms in B
  zooms.length = 0;
  assert.equal(D.wheel({ clientX: 210, clientY: 220, deltaMode: 0, deltaY: -10, ctrlKey: true, preventDefault() {} }), true);
  for (let i = 1; i <= 40; i++) D.step(800 + i * 16, 16);
  assert.ok(zooms.length > 0);
});

test('D.zoomBy and D.stop manage queued zoom lifecycle', () => {
  const rig = makeGestureRig({ kind: 'E' });
  const { D, zooms } = rig;

  D.zoomBy(0.3, 120, 140);
  assert.equal(D.moving(), true);
  D.step(16, 16);
  assert.equal(zooms.length, 1);
  assert.equal(zooms[0].x, 120);
  assert.equal(zooms[0].y, 140);
  assert.equal(D.moving(), true);

  // D.stop() cancels remaining zoom immediately
  D.stop();
  assert.equal(D.moving(), false);
  const countAfterStop = zooms.length;
  assert.equal(D.step(32, 16), false);
  assert.equal(zooms.length, countAfterStop);

  // Letting D.zoomBy finish naturally calls onPanEnd
  zooms.length = 0;
  const endsBefore = rig.panEnds;
  D.zoomBy(-0.25);
  for (let i = 1; i <= 40; i++) D.step(100 + i * 16, 16);
  assert.equal(D.moving(), false);
  assert.equal(rig.panEnds, endsBefore + 1);
  const total = zooms.reduce((p, z) => p * z.factor, 1);
  assert.ok(Math.abs(total - Math.exp(-0.25)) < 1e-4);
  assert.equal(zooms[0].x, 200);
  assert.equal(zooms[0].y, 200);
});

test('frieze lockY keeps two-finger pan/pinch/gesture/wheel vertically centered without rotating', () => {
  const rig = makeGestureRig({ kind: 'E' });
  const { canvas, D, zooms, pans, turns } = rig;
  D.lockY = true;

  // Two-finger drag + twist + pinch: slides horizontally only, zooms at cy=200, never turns
  canvas.emit('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 160, clientY: 160, target: canvas });
  canvas.emit('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 240, clientY: 160, target: canvas });
  // Move midpoint right by +40, down by +60, widen span (pinch out), and rotate by ~45 deg
  canvas.emit('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 190, clientY: 170, target: canvas });
  canvas.emit('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 290, clientY: 270, target: canvas });
  D.step(16, 16);
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 2, pointerType: 'touch', clientX: 290, clientY: 270, target: canvas });
  canvas.emit('pointerup', { type: 'pointerup', pointerId: 1, pointerType: 'touch', clientX: 190, clientY: 170, target: canvas });

  assert.equal(turns.length, 0, 'frieze two-finger twist must not call onTurn');
  assert.equal(pans.length, 1, 'frieze two-finger drag should pan horizontally');
  assert.ok(Math.abs(pans[0].to[0] - pans[0].from[0]) > 1e-4, 'horizontal slide preserved');
  assert.ok(Math.abs(pans[0].to[1] - pans[0].from[1]) < 1e-12, 'vertical slide locked to zero');
  assert.equal(zooms.length, 1, 'frieze two-finger pinch should zoom');
  assert.ok(zooms[0].factor > 1.2, 'pinch out increases zoom factor');
  assert.equal(zooms[0].y, 200, 'pinch zoom anchors on strip centerline getCy()');

  // Safari trackpad gesturechange: zooms anchored at cy=200, ignores rotation
  zooms.length = 0;
  turns.length = 0;
  D.gesture({ type: 'gesturestart', clientX: 230, clientY: 110, preventDefault() {} });
  D.gesture({ type: 'gesturechange', clientX: 230, clientY: 110, scale: 1.4, rotation: 35, preventDefault() {} });
  for (let i = 1; i <= 40; i++) D.step(50 + i * 16, 16);
  assert.equal(turns.length, 0, 'frieze Safari gesture rotation must be ignored');
  assert.ok(zooms.length > 0 && zooms.every((z) => z.y === 200), 'Safari gesture zoom anchors at strip centerline');

  // Wheel zoom also anchors at strip centerline
  zooms.length = 0;
  assert.equal(D.wheel({ clientX: 250, clientY: 95, deltaMode: 0, deltaY: -12, ctrlKey: true, preventDefault() {} }), true);
  for (let i = 1; i <= 40; i++) D.step(800 + i * 16, 16);
  assert.ok(zooms.length > 0 && zooms.every((z) => z.y === 200), 'wheel zoom anchors at strip centerline');
});
