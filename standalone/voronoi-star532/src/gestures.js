// gestures.js — Ultra-smooth SO(3) spherical scrolling, trackball drag, fling, two-finger touch,
// and Safari trackpad gesture controller for standalone/voronoi-star532.
//
// Preserves all 120 Hz smoothness invariants:
//   - Linear spherical wheel mapping (-dx / Rpx, dy / Rpx) smoothed via 2-stage exponential
//     tangent-space filter (WHEEL_TAU = 28 ms), seeding frame-1 dt from prior rAF intervals
//   - Exact SO(3) Rodrigues steps rodrigues(-sy, sx, 0) for arbitrarily fast swipes/flings
//   - Exact 1:1 arcball drag on S^2 via panRotation(a, b) + high-speed fling inertia (RUN_MAX = 8 px/ms)
//   - Two-finger touch pan + twist & Safari trackpad gesture* twist
//   - Cached canvas bounds across ResizeObserver/resize/scroll (zero per-frame getBoundingClientRect)

import { sdist, panRotation, rodrigues, unprojectS2 } from './sph.js';

export function attachSphereGestures(
  canvas,
  {
    getChart = () => 'globe',
    onRotate = () => {},
    onReset = () => {},
    onMotion = () => {},
    onResize = () => {},
  } = {},
) {
  const RUN_TAU = 500;
  const RUN_MIN = 0.08;
  const RUN_MAX = 8.0;
  const RUN_END = 0.015;
  const WHEEL_TAU = 28;
  const WHEEL_EPS = 4e-5;
  const HOLD_MS = 80;

  let W = 2, H = 2, dpr = 1;
  let rectLeft = 0, rectTop = 0;
  let sizeDirty = true, rectDirty = true;

  function syncRect() {
    const r = canvas.getBoundingClientRect();
    rectLeft = r.left;
    rectTop = r.top;
    rectDirty = false;
    const nextDpr = Math.min(2, window.devicePixelRatio || 1);
    if (sizeDirty || Math.abs(r.width - W) > 0.25 || Math.abs(r.height - H) > 0.25 || nextDpr !== dpr) {
      W = Math.max(2, r.width);
      H = Math.max(2, r.height);
      dpr = nextDpr;
      sizeDirty = false;
      onResize({ W, H, dpr });
    }
  }

  function getSize() {
    if (sizeDirty || W <= 2 || H <= 2) syncRect();
    return { W, H, dpr };
  }

  function getRect() {
    if (rectDirty || sizeDirty || W <= 2 || H <= 2) syncRect();
    return { left: rectLeft, top: rectTop, width: W, height: H };
  }

  const getRpx = () => {
    const s = getSize();
    return Math.max(10, (0.94 * Math.min(s.W, s.H)) / 2);
  };

  const getScale = () => {
    const Rpx = getRpx();
    return getChart() === 'stereo' ? 0.52 * Rpx : Rpx;
  };

  const toPoint = (x, y) => {
    const s = getSize();
    return unprojectS2(getChart(), s.W, s.H, x, y);
  };

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => { sizeDirty = true; rectDirty = true; onMotion(); }).observe(canvas);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => { sizeDirty = true; rectDirty = true; onMotion(); }, { passive: true });
    window.addEventListener('scroll', () => { rectDirty = true; }, { passive: true });
  }

  const local = (ev) => { const r = getRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };

  const pts = new Map();
  let moved = 0, last = null, pend = null, trail = [], run = null;
  let twin = null, many = false, heldAt = -1e9;

  // Wheel / touch-swipe 2-stage tangent-space filter
  let rem = [0, 0], lead = [0, 0], wPrev = 0, frameMs = 8.3333, frameN = 0, wheeling = false;

  // Safari trackpad twist
  const TWIST_LEAP = 40;
  const gest = { runs: 0, rot: 0, turn: 0, x: 0, y: 0 };
  const gForget = () => { gest.runs = 0; gest.rot = 0; };

  const flush = () => {
    if (!pend) return false;
    const p = pend; pend = null;
    onRotate(panRotation(p.from, p.to), false);
    return true;
  };

  const swipe = (dx, dy) => {
    const sc = getScale();
    let vx = -dx / sc;
    let vy = dy / sc;
    const vd = Math.hypot(vx, vy);
    if (vd > 12) { vx *= 12 / vd; vy *= 12 / vd; }
    rem[0] += vx;
    rem[1] += vy;
    if (!wheeling) { wheeling = true; wPrev = 0; onMotion(); }
  };

  const stepTwin = () => {
    if (!twin || !twin.dirty) return false;
    twin.dirty = false;
    const a = pts.get(twin.ids[0]), b = pts.get(twin.ids[1]);
    if (!a || !b) return false;
    const was = twin.was, now = [[a.x, a.y], [b.x, b.y]];
    twin.was = now;
    const dx = (now[0][0] + now[1][0] - was[0][0] - was[1][0]) / 2;
    const dy = (now[0][1] + now[1][1] - was[0][1] - was[1][1]) / 2;
    const ux = was[1][0] - was[0][0], uy = was[1][1] - was[0][1];
    const vx = now[1][0] - now[0][0], vy = now[1][1] - now[0][1];
    const turn = Math.hypot(ux, uy) > 24 && Math.hypot(vx, vy) > 24
      ? -Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) : 0;
    if (!dx && !dy && !turn) return false;
    const sc = getScale();
    if (dx || dy) {
      const sx = dx / sc, sy = -dy / sc;
      onRotate(rodrigues(-sy, sx, 0), false);
    }
    if (turn) {
      const r = getRect();
      const at = toPoint((now[0][0] + now[1][0]) / 2 - r.left, (now[0][1] + now[1][1]) / 2 - r.top);
      const ax = at ? at.p : [0, 0, 1];
      onRotate(rodrigues(ax[0] * turn, ax[1] * turn, ax[2] * turn), false);
    }
    return true;
  };

  const stepGesture = () => {
    if (!gest.turn) return false;
    const a = gest.turn;
    gest.turn = 0;
    const at = toPoint(gest.x, gest.y);
    const ax = at ? at.p : [0, 0, 1];
    onRotate(rodrigues(ax[0] * a, ax[1] * a, ax[2] * a), false);
    return true;
  };

  const fling = (direct = false) => {
    if (trail.length < 2) return false;
    const end = trail[trail.length - 1];
    if (performance.now() - end.t > 70) return false;
    let first = end;
    for (let i = trail.length - 2; i >= 0 && end.t - trail[i].t <= 90; i--) first = trail[i];
    if (first === end) first = trail[trail.length - 2];
    const dt = end.t - first.t;
    if (dt < 6) return false;
    let vx = (end.x - first.x) / dt, vy = (end.y - first.y) / dt;
    let s = Math.hypot(vx, vy);
    if (s < RUN_MIN) return false;
    if (direct && first.p && end.p) {
      const sc = getScale();
      const dScr = Math.hypot(end.x - first.x, end.y - first.y) / sc;
      const dSph = sdist(first.p, end.p);
      if (dScr > 1e-6 && Number.isFinite(dSph)) {
        const gain = Math.max(0.5, Math.min(2.2, dSph / dScr));
        vx *= gain; vy *= gain;
        s = Math.hypot(vx, vy);
      }
    }
    if (s > RUN_MAX) { vx *= RUN_MAX / s; vy *= RUN_MAX / s; }
    run = { vx, vy, prev: 0, direct };
    onMotion();
    return true;
  };

  const stepRun = (now, dtOverrideMs = NaN) => {
    if (!run) return false;
    const dt = Number.isFinite(dtOverrideMs) && dtOverrideMs > 0
      ? Math.min(50, Math.max(2, dtOverrideMs))
      : (run.prev ? Math.min(50, Math.max(2, now - run.prev)) : frameMs);
    run.prev = now;
    const k = Math.exp(-dt / RUN_TAU), far = RUN_TAU * (1 - k);
    if (run.direct) {
      const sc = getScale();
      const sx = (run.vx * far) / sc;
      const sy = (-run.vy * far) / sc;
      if (sx || sy) onRotate(rodrigues(-sy, sx, 0), true);
      run.vx *= k; run.vy *= k;
      if (Math.hypot(run.vx, run.vy) < RUN_END) { run = null; return false; }
      return true;
    }
    swipe(-run.vx * far, -run.vy * far);
    run.vx *= k; run.vy *= k;
    if (Math.hypot(run.vx, run.vy) < RUN_END) run = null;
    return true;
  };

  const stepWheel = (now, dtOverrideMs = NaN) => {
    if (!wheeling) return false;
    let dt = frameMs;
    if (Number.isFinite(dtOverrideMs) && dtOverrideMs > 0) {
      dt = Math.min(50, Math.max(2, dtOverrideMs));
    } else if (wPrev) {
      const raw = now - wPrev;
      if (raw >= 3 && raw <= 35) {
        const k = frameN < 6 ? 0.5 : 0.15;
        frameMs = frameN === 0 ? raw : frameMs * (1 - k) + raw * k;
        frameN++;
      }
      dt = raw > 0 ? Math.min(40, Math.max(2, raw)) : frameMs;
    }
    wPrev = now;
    const a = 1 - Math.exp(-dt / WHEEL_TAU);
    const mx = rem[0] * a, my = rem[1] * a;
    rem[0] -= mx; rem[1] -= my;
    lead[0] += mx; lead[1] += my;
    let sx = lead[0] * a, sy = lead[1] * a;
    lead[0] -= sx; lead[1] -= sy;
    const more = Math.hypot(rem[0], rem[1]) >= WHEEL_EPS || Math.hypot(lead[0], lead[1]) >= WHEEL_EPS;
    if (!more) {
      sx += rem[0] + lead[0]; sy += rem[1] + lead[1];
      rem = [0, 0]; lead = [0, 0];
    }
    if (sx || sy) onRotate(rodrigues(-sy, sx, 0), false);
    if (!more) { wheeling = false; wPrev = 0; }
    return more;
  };

  const onDown = (ev) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const soft = ev.pointerType === 'touch' || ev.pointerType === 'pen';
    if (run || wheeling) { run = null; wheeling = false; rem = [0, 0]; lead = [0, 0]; wPrev = 0; }
    try { canvas.setPointerCapture(ev.pointerId); } catch {}
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, soft });
    if (pts.size === 1) {
      moved = 0; pend = null; many = false; twin = null;
      const [x, y] = local(ev), t = performance.now();
      if (soft) {
        last = null;
        trail = [{ x: ev.clientX, y: ev.clientY, t }];
      } else {
        const at = toPoint(x, y);
        last = at ? at.p : null;
        trail = last ? [{ x, y, t, p: last }] : [];
      }
      heldAt = t;
      onMotion();
    } else {
      flush(); last = null; trail = []; many = true;
      if (pts.size === 2 && [...pts.values()].every((q) => q.soft)) {
        const ids = [...pts.keys()];
        twin = { ids, was: ids.map((id) => [pts.get(id).x, pts.get(id).y]), dirty: false };
        heldAt = performance.now();
        onMotion();
      }
    }
  };

  const onMove = (ev) => {
    const p = pts.get(ev.pointerId);
    if (!p) return;
    const ddx = ev.clientX - p.x, ddy = ev.clientY - p.y;
    moved += Math.abs(ddx) + Math.abs(ddy);
    p.x = ev.clientX; p.y = ev.clientY;
    if (pts.size !== 1) {
      last = null;
      if (twin && twin.ids.includes(ev.pointerId)) {
        twin.dirty = true;
        heldAt = performance.now();
        onMotion();
      }
      return;
    }
    if (moved <= 3) return;
    const t = performance.now();
    if (p.soft) {
      heldAt = t;
      trail.push({ x: p.x, y: p.y, t });
      while (trail.length > 2 && t - trail[0].t > 120) trail.shift();
      swipe(-ddx, -ddy);
      return;
    }
    const [x, y] = local(ev), at = toPoint(x, y);
    const nowP = at ? at.p : null;
    if (last && nowP) {
      heldAt = t;
      const fromP = pend ? pend.from : last;
      trail.push({ x, y, t, p: nowP });
      while (trail.length > 2 && t - trail[0].t > 120) trail.shift();
      pend = { from: fromP, to: nowP };
      onMotion();
    } else if (nowP) {
      heldAt = t;
      trail = [{ x, y, t, p: nowP }];
    }
    last = nowP;
  };

  const onUp = (ev) => {
    const p = pts.get(ev.pointerId);
    pts.delete(ev.pointerId);
    if (!p) return;
    flush();
    if (twin && twin.ids.includes(ev.pointerId)) { stepTwin(); twin = null; }
    if (pts.size) { last = null; trail = []; return; }
    if (many) { if (ev.type === 'pointerup' && p.soft && moved > 5) fling(false); return; }
    if (moved <= 5) return;
    if (p.soft) { if (ev.type === 'pointerup') fling(false); }
    else if (ev.type === 'pointerup') fling(true);
  };

  const onWheel = (ev) => {
    const r = wheeling ? { left: rectLeft, top: rectTop, width: W, height: H } : getRect();
    const at = toPoint(ev.clientX - r.left, ev.clientY - r.top);
    if (!at || ev.ctrlKey) return;
    ev.preventDefault();
    const unit = ev.deltaMode === 1 ? 30 : ev.deltaMode === 2 ? 300 : 1;
    const dx = Math.max(-2500, Math.min(2500, ev.deltaX * unit));
    const dy = Math.max(-2500, Math.min(2500, ev.deltaY * unit));
    if (!dx && !dy) return;
    run = null;
    swipe(dx, dy);
  };

  const onGesture = (ev) => {
    const r = getRect();
    const has = Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY) && (ev.clientX || ev.clientY);
    const x = has ? ev.clientX - r.left : W / 2;
    const y = has ? ev.clientY - r.top : H / 2;
    if (!toPoint(x, y)) return;
    ev.preventDefault();
    if (pts.size) return;
    if (ev.type === 'gesturestart') { if (gest.runs <= 0) { gest.runs = 0; gest.rot = 0; } gest.runs++; return; }
    if (ev.type === 'gestureend') { gest.runs = Math.max(0, gest.runs - 1); return; }
    const ro = Number.isFinite(ev.rotation) && ev.rotation !== 0 ? ev.rotation : null;
    if (gest.runs <= 0) { gest.runs = 1; gest.rot = ro || 0; return; }
    if (ro === null) return;
    const d = ro - gest.rot;
    gest.rot = ro;
    if (!d || Math.abs(d) >= TWIST_LEAP) return;
    gest.turn -= (d * Math.PI) / 180;
    gest.x = x; gest.y = y;
    onMotion();
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    canvas.addEventListener(type, onGesture, { passive: false });
  }
  canvas.addEventListener('pointerleave', gForget);
  if (typeof window !== 'undefined') window.addEventListener('blur', gForget);
  canvas.addEventListener('dblclick', () => onReset());
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('selectstart', (e) => e.preventDefault());
  canvas.addEventListener('touchstart', (e) => { if (e.target === canvas) e.preventDefault(); }, { passive: false });

  return {
    getSize,
    getRect,
    getRpx,
    step(now, dtOverrideMs = NaN) {
      flush();
      const tw = stepTwin(), gs = stepGesture();
      const g = stepRun(now, dtOverrideMs), w = stepWheel(now, dtOverrideMs);
      return g || w || tw || gs || ((pts.size === 1 || !!twin) && performance.now() - heldAt < HOLD_MS);
    },
    stop() {
      pend = null; last = null; run = null;
      wheeling = false; rem = [0, 0]; lead = [0, 0]; wPrev = 0;
      if (twin) twin.dirty = false;
      gest.turn = 0;
    },
    injectWheel(dx, dy) { run = null; swipe(dx, dy); },
    injectFling(vx, vy) { run = { vx, vy, prev: 0, direct: true }; onMotion(); },
    moving: () => wheeling || !!pend || !!run || !!(twin && twin.dirty) || !!gest.turn,
    holding: () => (pts.size === 1 || !!twin) && performance.now() - heldAt < HOLD_MS,
    hasHand: () => pts.size > 0,
    isAutonomous: () => !!run && pts.size === 0 && !pend,
    invalidate() { sizeDirty = true; rectDirty = true; },
  };
}
