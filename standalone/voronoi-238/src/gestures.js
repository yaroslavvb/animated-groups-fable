// gestures.js — Ultra-responsive scrolling, drag, fling, wheel, touch, and Safari trackpad gesture controller
// for the standalone 238 Voronoi fast-scrolling playground.
//
// Preserves all 120 Hz smoothness invariants:
//   - Linear hyperbolic wheel mapping (-2 * dx / Rpx, 2 * dy / Rpx)
//   - 2-stage exponential tangent-space filter (WHEEL_TAU) with prior-rAF dt estimation
//   - Straight-vs-curved swipe detection (wayGoes): zero Thomas-precession wiggle on straight swipes,
//     zero holonomy rotation drift on circular drags
//   - High-speed geodesic fling inertia (RUN_MAX = 8 px/ms so fast flicks truly fly!)
//   - Two-finger touch pan + rotate & Safari trackpad gesture* twist
//   - Cached canvas bounds across ResizeObserver/resize/scroll (zero per-frame getBoundingClientRect)

import { dist, fromDisc } from './hyp.js';
import { chartGeom, unproject } from './chart.js';

export function attachGestures(
  canvas,
  {
    getChart = () => 'disc',
    onPan = () => {},
    onPanEnd = () => {},
    onTurn = () => {},
    onReset = () => {},
    onMotion = () => {},
    onResize = () => {},
  } = {},
) {
  const RUN_TAU = 500;
  const RUN_MIN = 0.08;
  const RUN_MAX = 8.0; // High ceiling for fast-scrolling playground flicks
  const RUN_END = 0.015;
  const WHEEL_TAU = 28; // ms per stage of 2-stage tangent-space filter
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

  const geom = () => {
    const s = getSize();
    return chartGeom(getChart(), s.W, s.H, 0);
  };

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => { sizeDirty = true; rectDirty = true; onMotion(); }).observe(canvas);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => { sizeDirty = true; rectDirty = true; onMotion(); }, { passive: true });
    window.addEventListener('scroll', () => { rectDirty = true; }, { passive: true });
  }

  const toPoint = (x, y) => unproject(geom(), x, y);
  const local = (ev) => { const r = getRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  const fingerAt = (v) => {
    const d = Math.hypot(v[0], v[1]);
    if (d < 1e-12) return [0, 0, 1];
    const r = Math.tanh(d / 2) / d;
    return fromDisc(v[0] * r, v[1] * r);
  };

  // Straight-vs-curved swipe classifier (wayGoes from fenchel-nielsen)
  const WAY_PX = 160, WAY_HAIR = 1.5, WAY_REST = 1200, WAY_MOST = 400;
  const way = { steps: [], at: -1e9, straight: false, fresh: false };
  const wayGoes = (dx, dy, t) => {
    const L = Math.hypot(dx, dy);
    if (!(L > 0)) return;
    if (t - way.at > WAY_REST) { way.steps.length = 0; way.fresh = true; }
    way.at = t;
    way.steps.push([dx, dy, L]);
    const need = Math.min(WAY_PX, Math.max(60, 0.4 * geom().Rpx));
    let len = 0, i = way.steps.length;
    while (i > 0 && len < need && way.steps.length - i < WAY_MOST) { i--; len += way.steps[i][2]; }
    if (i > 0) way.steps.splice(0, i);
    way.straight = false;
    if (len < need) return;
    let X = 0, Y = 0;
    for (let k = 0; k < way.steps.length; k++) { X += way.steps[k][0]; Y += way.steps[k][1]; }
    const C = Math.hypot(X, Y);
    if (!(C > 0.5 * len)) return;
    let x = 0, y = 0, off = 0;
    for (let k = 0; k < way.steps.length; k++) {
      x += way.steps[k][0]; y += way.steps[k][1];
      off = Math.max(off, Math.abs(x * Y - y * X) / C);
    }
    way.straight = off <= WAY_HAIR;
  };
  const wayEnds = () => { way.steps.length = 0; way.at = -1e9; way.straight = false; way.fresh = false; };

  const pts = new Map();
  let moved = 0, last = null, pend = null, trail = [], run = null;
  let twin = null, many = false, heldAt = -1e9;

  // Wheel / swipe 2-stage tangent-space filter state
  let acc = [0, 0], lastWheel = -1e9, rem = [0, 0], lead = [0, 0];
  let wPrev = 0, frameMs = 8.3333, frameN = 0, wheeling = false, wheelChart = 'disc';

  // Safari trackpad two-finger gesture rotation
  const TWIST_LEAP = 40;
  const gest = { runs: 0, rot: 0, turn: 0, x: 0, y: 0, made: false, over: false };
  const gForget = () => { gest.runs = 0; gest.rot = 0; if (gest.made && !gest.over) { gest.over = true; onMotion(); } };

  const flush = () => {
    if (!pend) return false;
    const p = pend; pend = null;
    wayEnds();
    onPan(p.from, p.to, false, false);
    return true;
  };

  const swipe = (dx, dy, when) => {
    const ch = getChart();
    if (wheelChart !== ch) { rem = [0, 0]; lead = [0, 0]; acc = [0, 0]; wheelChart = ch; }
    if (!wheeling && when - lastWheel > 250) acc = [0, 0];
    lastWheel = when;
    const G = geom();
    wayGoes(dx, dy, when);
    let vx, vy;
    if (ch === 'uhp') {
      vx = -dx / G.S; vy = dy / G.S;
    } else if (ch === 'klein') {
      vx = -dx / G.Rpx; vy = dy / G.Rpx;
    } else {
      vx = (-2 * dx) / G.Rpx; vy = (2 * dy) / G.Rpx;
    }
    const vd = Math.hypot(vx, vy);
    if (vd > 18) { vx *= 18 / vd; vy *= 18 / vd; }
    rem[0] += vx; rem[1] += vy;
    if (!wheeling) { wheeling = true; wPrev = 0; onMotion(); }
  };

  const slideBy = (dx, dy) => {
    if (!dx && !dy) return;
    const G = geom();
    if (G.chartId === 1) {
      onPan([0, 1], [dx / G.S, Math.exp(-dy / G.S)], true, true);
      return;
    }
    const k = (G.chartId === 2 ? 1 : 2) / G.Rpx;
    let sx = dx * k, sy = -dy * k;
    const sd = Math.hypot(sx, sy);
    if (sd > 4) { sx *= 4 / sd; sy *= 4 / sd; }
    const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy)));
    for (let i = 0; i < parts; i++) {
      onPan([0, 0, 1], fingerAt([sx / parts, sy / parts]), true, true);
    }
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
    wayEnds();
    slideBy(dx, dy);
    if (turn) {
      const r = getRect();
      const at = toPoint((now[0][0] + now[1][0]) / 2 - r.left, (now[0][1] + now[1][1]) / 2 - r.top);
      if (at) onTurn(at.p, turn);
    }
    return true;
  };

  const stepGesture = () => {
    let any = false;
    if (gest.turn) {
      const a = gest.turn, at = toPoint(gest.x, gest.y);
      gest.turn = 0;
      if (at) { run = null; wayEnds(); onTurn(at.p, a); gest.made = true; any = true; }
    }
    if (gest.over) { gest.over = false; if (gest.made) { gest.made = false; onPanEnd(); } }
    return any;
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
      const G = geom();
      const dScr = Math.hypot(end.x - first.x, end.y - first.y) / G.originScale;
      const dHyp = dist(first.p, end.p);
      if (dScr > 1e-6 && Number.isFinite(dHyp)) {
        const gain = Math.max(G.chartId === 1 ? 0.4 : 1, Math.min(2.5, dHyp / dScr));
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
      const G = geom();
      let sx = (run.vx * far) / G.originScale, sy = (-run.vy * far) / G.originScale;
      const sd = Math.hypot(sx, sy);
      if (sd > 16) { sx *= 16 / sd; sy *= 16 / sd; }
      if (sx || sy) {
        if (G.chartId === 1) {
          onPan([0, 1], [sx, Math.exp(sy)], false, true);
        } else {
          const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy)));
          for (let i = 0; i < parts; i++) {
            onPan([0, 0, 1], fingerAt([sx / parts, sy / parts]), i + 1 < parts, true);
          }
        }
      }
      run.vx *= k; run.vy *= k;
      if (Math.hypot(run.vx, run.vy) < RUN_END) {
        run = null;
        onPanEnd();
        return false;
      }
      return true;
    }
    swipe(-run.vx * far, -run.vy * far, now);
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
    if (wheelChart === 'uhp') {
      if (sx || sy) onPan([0, 1], [sx, Math.exp(sy)], false, true);
    } else if (sx || sy) {
      const parts = Math.max(1, Math.ceil(Math.hypot(sx, sy)));
      const anew = way.fresh || way.straight;
      way.fresh = false;
      for (let i = 0; i < parts; i++) {
        if (anew) acc = [0, 0];
        const next = [acc[0] + sx / parts, acc[1] + sy / parts];
        onPan(fingerAt(acc), fingerAt(next), i + 1 < parts, anew);
        acc = anew || Math.hypot(next[0], next[1]) > 2.6 ? [0, 0] : next;
      }
    }
    if (!more) { wheeling = false; wPrev = 0; onPanEnd(); }
    return more;
  };

  // Pointer listeners
  const onDown = (ev) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const soft = ev.pointerType === 'touch' || ev.pointerType === 'pen';
    const busy = !!run || wheeling;
    const endDirect = !!(run && run.direct) && !wheeling;
    if (busy) { run = null; rem = [0, 0]; lead = [0, 0]; if (endDirect) onPanEnd(); }
    try { canvas.setPointerCapture(ev.pointerId); } catch {}
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, soft });
    if (pts.size === 1) {
      moved = 0; pend = null; rectDirty = true; many = false; twin = null;
      const [x, y] = local(ev), t = performance.now();
      if (soft) {
        last = null; acc = [0, 0];
        trail = [{ x: ev.clientX, y: ev.clientY, t }];
      } else {
        const at = toPoint(x, y);
        last = at ? { z: at.z, p: at.p } : null;
        trail = last ? [{ x, y, t, z: last.z, p: last.p }] : [];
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
      swipe(-ddx, -ddy, t);
      return;
    }
    const [x, y] = local(ev), at = toPoint(x, y);
    const now = at ? { z: at.z, p: at.p } : null;
    if (last && now) {
      heldAt = t;
      const isUhp = getChart() === 'uhp';
      const valFrom = pend ? pend.from : (isUhp ? last.z : last.p);
      const valTo = isUhp ? now.z : now.p;
      trail.push({ x, y, t, z: now.z, p: now.p });
      while (trail.length > 2 && t - trail[0].t > 120) trail.shift();
      pend = { from: valFrom, to: valTo };
      onMotion();
    } else if (now) {
      heldAt = t;
      trail = [{ x, y, t, z: now.z, p: now.p }];
    }
    last = now;
  };

  const onUp = (ev) => {
    const p = pts.get(ev.pointerId);
    pts.delete(ev.pointerId);
    if (!p) return;
    flush();
    if (twin && twin.ids.includes(ev.pointerId)) { stepTwin(); twin = null; wayEnds(); onPanEnd(); }
    if (pts.size) { last = null; trail = []; return; }
    if (many) {
      if (ev.type === 'pointerup' && p.soft && moved > 5) fling(false);
      else onPanEnd();
      return;
    }
    if (moved <= 5) {
      onPanEnd();
    } else if (p.soft) {
      if (ev.type === 'pointerup') fling(false);
    } else if (!(ev.type === 'pointerup' && fling(true))) {
      onPanEnd();
    }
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
    swipe(dx, dy, Number.isFinite(ev.timeStamp) ? ev.timeStamp : performance.now());
  };

  const onGesture = (ev) => {
    const r = getRect();
    const has = Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY) && (ev.clientX || ev.clientY);
    const G = geom();
    const x = has ? ev.clientX - r.left : G.cx;
    const y = has ? ev.clientY - r.top : G.cy;
    if (!toPoint(x, y)) return;
    ev.preventDefault();
    if (pts.size) return;
    if (ev.type === 'gesturestart') { if (gest.runs <= 0) { gest.runs = 0; gest.rot = 0; } gest.runs++; return; }
    if (ev.type === 'gestureend') { gest.runs = Math.max(0, gest.runs - 1); if (!gest.runs && gest.made) { gest.over = true; onMotion(); } return; }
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
    geom,
    step(now, dtOverrideMs = NaN) {
      flush();
      const tw = stepTwin(), gs = stepGesture();
      const g = stepRun(now, dtOverrideMs), w = stepWheel(now, dtOverrideMs);
      return g || w || tw || gs || ((pts.size === 1 || !!twin) && performance.now() - heldAt < HOLD_MS);
    },
    stop() {
      pend = null; last = null; run = null;
      wheeling = false; rem = [0, 0]; lead = [0, 0]; acc = [0, 0]; wPrev = 0;
      if (twin) twin.dirty = false;
      gest.turn = 0; gest.made = false; gest.over = false;
      wayEnds();
    },
    injectWheel(dx, dy) {
      run = null;
      swipe(dx, dy, performance.now());
    },
    injectFling(vx, vy) {
      run = { vx, vy, prev: 0, direct: true };
      onMotion();
    },
    moving: () => wheeling || !!pend || !!run || !!(twin && twin.dirty) || !!gest.turn || gest.over,
    holding: () => (pts.size === 1 || !!twin) && performance.now() - heldAt < HOLD_MS,
    hasHand: () => pts.size > 0,
    isAutonomous: () => !!run && pts.size === 0 && !pend,
    invalidate() { sizeDirty = true; rectDirty = true; },
  };
}
