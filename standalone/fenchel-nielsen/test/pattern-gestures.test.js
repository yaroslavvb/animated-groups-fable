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
  const paintStarts = [];
  const paintMoves = [];
  const paintEnds = [];
  const D = {
    kind: opts.kind || 'E',
    chart: opts.chart || 'disc',
    scaleE: 100,
    lockY: !!opts.lockY,
    toPoint(x, y) {
      const u = (x - 200) / 100;
      const v = -(y - 200) / 100;
      return { z: [u, v], p: [u, v, 1] };
    },
  };
  const rect = { left: 10, top: 20, width: 400, height: 400 };
  attachPatternGestures(
    canvas,
    D,
    {
      getRect: () => rect,
      getWheelRect: () => rect,
      invalidateRect: () => {},
      getRpx: () => 200,
      getCx: () => 200,
      getCy: () => 200,
      geom: () => ({ S: 100, Rpx: 200, cx: 200, y0: 200, originScale: 100 }),
      scaleAt: () => 100,
    },
    {
      onPan: (from, to) => pans.push({ from: from.slice(), to: to.slice() }),
      isPainting: () => !!opts.painting,
      onPaintStart: (at, id, localXY) => paintStarts.push({ at, id, localXY }),
      onPaintMove: (fromPt, toPt, id, localXY) => paintMoves.push({ fromPt, toPt, id, localXY }),
      onPaintEnd: (id, tap, at, unit, xy) => paintEnds.push({ id, tap, at, unit, xy }),
    },
  );
  return { canvas, D, pans, paintStarts, paintMoves, paintEnds };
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
