import {
  clampCamera,
  viewportLocalSize,
  screenToLocal,
  zoomByLog2AtScreenPoint,
  panByScreenDelta,
  pinchTransform,
} from './math.js';
import { generateTwoFluidSplatColor } from './flow.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Attach unified pointer, touch pinch+pan, mouse, trackpad, wheel, and Safari
 * gesture controls to the fluid simulation canvas.
 *
 * Never calls getBoundingClientRect() inside rAF or pointermove.
 */
export function attachFluidGestures(canvas, cam, getSize, callbacks) {
  const {
    getMode = () => 'stir',
    getPreset = () => 'mixing',
    getSplatRadius = () => 0.25,
    getSplatForce = () => 6000,
    onUserSplat = () => {},
    onCameraChange = () => {},
    onManualCameraMove = () => {},
    onInteract = () => {},
    onRefreshSize = null,
  } = callbacks || {};

  let strokeIndex = 0;
  function nextStrokeColor() {
    if (getPreset() !== 'none') {
      return { r: 0, g: 0, b: 0.35 };
    }
    const c = generateTwoFluidSplatColor(strokeIndex++);
    return { r: c.r * 1.15, g: c.g * 1.15, b: c.b * 1.15 };
  }

  const pointers = new Map();
  let touchForcePan = false;
  let activeStirId = null;
  let lastTap = { time: 0, x: 0, y: 0 };
  let lastClickMoved = false;
  let spaceDown = false;

  // Unbounded log2 zoom spring, pan inertia/filter, continuous hold-zoom, local boundary pan target, and reset animation state
  const zoomSpring = { active: false, targetLog2Zoom: Math.max(0, cam.log2Zoom || 0), sx: 0, sy: 0, tau: 0.045 };
  const panRem = { x: 0, y: 0, tau: 0.028 };
  const panTarget = { active: false, relX: 0, relY: 0, baseOctave: cam.baseOctave || 0, tau: 0.065 };
  const holdZoom = { dir: 0, sx: 0, sy: 0 };
  let resetAnim = false;

  // Per-gesture wheel classifier (250ms idle reset)
  const wheelState = { kind: null, lastTime: 0 };
  let lastCtrlWheelTime = -1e9;
  let safariGestureScale = 1;
  let safariGestureActive = false;

  function cancelAnimations() {
    zoomSpring.active = false;
    zoomSpring.targetLog2Zoom = Math.max(0, cam.log2Zoom || 0);
    panRem.x = 0;
    panRem.y = 0;
    panTarget.active = false;
    holdZoom.dir = 0;
    resetAnim = false;
  }

  function pushZoomDelta(dLog2, sx, sy, tau = 0.045) {
    const sz = getSize();
    const cx = sx ?? (sz.cssW || 1) * 0.5;
    const cy = sy ?? (sz.cssH || 1) * 0.5;
    const baseLog2 = zoomSpring.active ? zoomSpring.targetLog2Zoom : Math.max(0, cam.log2Zoom || 0);
    zoomSpring.targetLog2Zoom = Math.max(0, baseLog2 + dLog2);
    zoomSpring.sx = cx;
    zoomSpring.sy = cy;
    zoomSpring.tau = tau;
    zoomSpring.active = true;
    resetAnim = false;
  }

  function toLocal(clientX, clientY) {
    const sz = getSize();
    const cssW = Math.max(1, sz.cssW || 1);
    const cssH = Math.max(1, sz.cssH || 1);
    const left = sz.left || 0;
    const top = sz.top || 0;
    return {
      sx: clientX - left,
      sy: clientY - top,
      cssW,
      cssH,
      aspect: cssW / cssH,
    };
  }

  function emitSplat(sx, sy, dxPx, dyPx, cssW, cssH, color) {
    if (dxPx === 0 && dyPx === 0) return;
    const aspect = cssW / Math.max(1, cssH);
    const dOct = (cam.log2Zoom || 0) - (cam.baseOctave || 0);
    const { w: vw, h: vh } = viewportLocalSize(aspect, dOct);
    const local = screenToLocal(cam, sx, sy, cssW, cssH);

    // Local displacement scales inversely with 2^dOct (vw, vh already include 2^-dOct).
    // Convert px delta -> local impulse scaled by splatForce while keeping zoomed-in stirs fine.
    const forceNorm = getSplatForce() / 6000;
    const dLocalX = (dxPx / cssW) * vw;
    const dLocalY = -(dyPx / cssH) * vh;
    const velScale = 48.0 * forceNorm;
    const vx = dLocalX * velScale;
    const vy = dLocalY * velScale;

    // Local radius scaled inversely with 2^dOct
    const radius = getSplatRadius() * 0.09 * Math.min(vw, vh);

    onUserSplat({
      x: local.x,
      y: local.y,
      vx,
      vy,
      radius,
      r: color.r,
      g: color.g,
      b: color.b,
    });
  }

  function getTouchPointers() {
    const out = [];
    for (const p of pointers.values()) {
      if (p.pointerType === 'touch') out.push(p);
    }
    return out;
  }

  function cancelStir() {
    activeStirId = null;
  }

  function onPointerDown(ev) {
    if (onRefreshSize) onRefreshSize();
    onInteract();

    const { sx, sy } = toLocal(ev.clientX, ev.clientY);
    const isTouch = ev.pointerType === 'touch';

    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch {
      // Ignore if pointer capture unsupported
    }

    const entry = {
      id: ev.pointerId,
      pointerType: ev.pointerType || 'mouse',
      button: ev.button,
      buttons: ev.buttons,
      x: sx,
      y: sy,
      prevX: sx,
      prevY: sy,
      downX: sx,
      downY: sy,
      moved: false,
      color: nextStrokeColor(),
    };
    pointers.set(ev.pointerId, entry);

    if (isTouch) {
      const touches = getTouchPointers();
      if (touches.length >= 2) {
        // 2+ fingers: immediately cancel any 1-finger stir stroke and lock into pan/pinch until all lift
        cancelStir();
        touchForcePan = true;
        cancelAnimations();
      } else if (touches.length === 1) {
        if (!touchForcePan && getMode() === 'stir') {
          activeStirId = ev.pointerId;
        } else {
          cancelAnimations();
        }
      }
    } else {
      // Mouse / pen
      const wantPan =
        ev.button === 1 ||
        ev.button === 2 ||
        (ev.buttons & 2) !== 0 ||
        (ev.buttons & 4) !== 0 ||
        ev.shiftKey ||
        spaceDown ||
        getMode() === 'pan';

      if (wantPan) {
        cancelStir();
        cancelAnimations();
      } else if (ev.button === 0) {
        activeStirId = ev.pointerId;
      }
    }
  }

  function onPointerMove(ev) {
    const p = pointers.get(ev.pointerId);
    if (!p) return;

    const { sx, sy, cssW, cssH } = toLocal(ev.clientX, ev.clientY);
    const dx = sx - p.x;
    const dy = sy - p.y;
    if (dx === 0 && dy === 0) return;

    p.prevX = p.x;
    p.prevY = p.y;
    p.x = sx;
    p.y = sy;
    if (!p.moved && Math.hypot(sx - p.downX, sy - p.downY) > 4) {
      p.moved = true;
    }

    if (p.pointerType === 'touch') {
      const touches = getTouchPointers();
      if (touches.length === 2) {
        cancelStir();
        touchForcePan = true;
        cancelAnimations();
        const a = touches[0];
        const b = touches[1];
        const p0a = a.id === p.id ? { x: a.prevX, y: a.prevY } : { x: a.x, y: a.y };
        const p0b = b.id === p.id ? { x: b.prevX, y: b.prevY } : { x: b.x, y: b.y };
        const p1a = { x: a.x, y: a.y };
        const p1b = { x: b.x, y: b.y };
        pinchTransform(cam, p0a, p0b, p1a, p1b, cssW, cssH);
        onManualCameraMove();
        onCameraChange();
        onInteract();
        return;
      }
      if (touches.length >= 3) {
        return;
      }
      // 1 finger
      if (touchForcePan || getMode() === 'pan') {
        cancelAnimations();
        panByScreenDelta(cam, dx, dy, cssW, cssH);
        onManualCameraMove();
        onCameraChange();
        onInteract();
      } else if (activeStirId === p.id) {
        emitSplat(sx, sy, dx, dy, cssW, cssH, p.color);
        onInteract();
      }
      return;
    }

    // Mouse / pen
    const isRightOrMiddle =
      p.button === 1 ||
      p.button === 2 ||
      (ev.buttons & 2) !== 0 ||
      (ev.buttons & 4) !== 0;
    const wantPan = isRightOrMiddle || ev.shiftKey || spaceDown || getMode() === 'pan';

    if (wantPan) {
      cancelAnimations();
      panByScreenDelta(cam, dx, dy, cssW, cssH);
      onManualCameraMove();
      onCameraChange();
      onInteract();
    } else if (activeStirId === p.id && (ev.buttons & 1 || p.pointerType === 'pen')) {
      emitSplat(sx, sy, dx, dy, cssW, cssH, p.color);
      onInteract();
    }
  }

  function onPointerUpOrCancel(ev) {
    const p = pointers.get(ev.pointerId);
    if (!p) return;

    try {
      if (canvas.hasPointerCapture(ev.pointerId)) {
        canvas.releasePointerCapture(ev.pointerId);
      }
    } catch {
      // Ignore
    }

    lastClickMoved = p.moved;
    pointers.delete(ev.pointerId);
    if (activeStirId === ev.pointerId) {
      activeStirId = null;
    }

    if (p.pointerType === 'touch') {
      const touches = getTouchPointers();
      if (touches.length === 0) {
        touchForcePan = false;
        // Support touch double-tap to zoom in when quick without drag
        if (ev.type === 'pointerup' && !p.moved) {
          const now = performance.now();
          if (now - lastTap.time < 300 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 28) {
            animateZoomBy(2.2, p.x, p.y);
            lastTap.time = 0;
          } else {
            lastTap = { time: now, x: p.x, y: p.y };
          }
        }
      }
      // If 1 touch remains after a 2-finger pinch, keep touchForcePan = true until all lift
    }
  }

  function onDblClick(ev) {
    if (lastClickMoved) return;
    ev.preventDefault();
    if (onRefreshSize) onRefreshSize();
    const { sx, sy } = toLocal(ev.clientX, ev.clientY);
    const factor = ev.shiftKey ? 1 / 2.2 : 2.2;
    animateZoomBy(factor, sx, sy);
    onInteract();
  }

  function onContextMenu(ev) {
    ev.preventDefault();
  }

  function onWheel(ev) {
    ev.preventDefault();
    const { sx, sy, cssH } = toLocal(ev.clientX, ev.clientY);
    const now = performance.now();

    if (ev.ctrlKey) {
      lastCtrlWheelTime = now;
      const dLog2 = clamp(-ev.deltaY * 0.0055 * Math.LOG2E, -0.5, 0.5);
      pushZoomDelta(dLog2, sx, sy, 0.025);
      onInteract();
      return;
    }

    if (now - wheelState.lastTime > 250) {
      wheelState.kind = null;
    }
    wheelState.lastTime = now;

    let dx = ev.deltaX;
    let dy = ev.deltaY;
    if (ev.deltaMode === 1) {
      dx *= 16;
      dy *= 16;
    } else if (ev.deltaMode === 2) {
      dx *= cssH;
      dy *= cssH;
    }

    if (wheelState.kind === null) {
      const isDiscreteWheel =
        ev.deltaMode !== 0 || (dx === 0 && Math.abs(dy) >= 48);
      if (isDiscreteWheel) {
        wheelState.kind = 'wheel-zoom';
      } else if ((cam.log2Zoom || 0) > 0.007 || Math.abs(dx) > 0) {
        wheelState.kind = 'trackpad-pan';
      } else {
        wheelState.kind = 'trackpad-zoom';
      }
    }

    if (wheelState.kind === 'trackpad-pan') {
      resetAnim = false;
      panRem.x += -dx;
      panRem.y += -dy;
      onManualCameraMove();
    } else if (wheelState.kind === 'wheel-zoom') {
      const dLog2 = clamp(-dy * 0.0018 * Math.LOG2E, -0.4, 0.4);
      pushZoomDelta(dLog2, sx, sy, 0.065);
    } else {
      const dLog2 = clamp(-dy * 0.0022 * Math.LOG2E, -0.4, 0.4);
      pushZoomDelta(dLog2, sx, sy, 0.035);
    }

    onInteract();
  }

  function onGestureStart(ev) {
    ev.preventDefault();
    if (getTouchPointers().length > 0) return;
    safariGestureActive = true;
    safariGestureScale = ev.scale || 1;
    resetAnim = false;
  }

  function onGestureChange(ev) {
    ev.preventDefault();
    if (!safariGestureActive || getTouchPointers().length > 0) return;
    if (performance.now() - lastCtrlWheelTime < 60) return;

    const scale = ev.scale || 1;
    const prev = safariGestureScale || 1;
    safariGestureScale = scale;
    const factor = clamp(scale / prev, 0.65, 1.5);
    if (Math.abs(factor - 1) < 1e-5) return;

    const { sx, sy } = toLocal(ev.clientX, ev.clientY);
    pushZoomDelta(Math.log2(factor), sx, sy, 0.025);
    onInteract();
  }

  function onGestureEnd(ev) {
    ev.preventDefault();
    safariGestureActive = false;
    safariGestureScale = 1;
  }

  function onKeyDown(ev) {
    if (ev.code === 'Space') spaceDown = true;
  }

  function onKeyUp(ev) {
    if (ev.code === 'Space') spaceDown = false;
  }

  function animateZoomBy(factor, sx, sy) {
    pushZoomDelta(Math.log2(Math.max(1e-6, factor)), sx, sy, 0.065);
  }

  function setLogZoomSmooth(targetLog2Zoom, sx, sy) {
    const sz = getSize();
    const cx = sx ?? (sz.cssW || 1) * 0.5;
    const cy = sy ?? (sz.cssH || 1) * 0.5;
    zoomSpring.targetLog2Zoom = Math.max(0, Number(targetLog2Zoom) || 0);
    zoomSpring.sx = cx;
    zoomSpring.sy = cy;
    zoomSpring.tau = 0.030;
    zoomSpring.active = true;
    resetAnim = false;
  }

  function setZoomSmooth(targetZoom, sx, sy) {
    setLogZoomSmooth(Math.log2(Math.max(1, targetZoom)), sx, sy);
  }

  function startContinuousZoom(dir, sx, sy) {
    const sz = getSize();
    holdZoom.dir = dir > 0 ? 1 : dir < 0 ? -1 : 0;
    holdZoom.sx = sx ?? (sz.cssW || 1) * 0.5;
    holdZoom.sy = sy ?? (sz.cssH || 1) * 0.5;
    resetAnim = false;
  }

  function stopContinuousZoom() {
    holdZoom.dir = 0;
  }

  function animatePanLocal(relX, relY, tau = 0.065) {
    panRem.x = 0;
    panRem.y = 0;
    panTarget.relX = relX;
    panTarget.relY = relY;
    panTarget.baseOctave = cam.baseOctave || 0;
    panTarget.tau = Math.max(0.01, tau || 0.065);
    panTarget.active = true;
    resetAnim = false;
  }

  function animatePanTo(wx, wy, tau = 0.065) {
    animatePanLocal(wx, wy, tau);
  }

  function resetView() {
    panRem.x = 0;
    panRem.y = 0;
    panTarget.active = false;
    holdZoom.dir = 0;
    zoomSpring.active = false;
    const sz = getSize();
    const aspect = (sz.cssW || 1) / Math.max(1, sz.cssH || 1);
    if (
      (cam.baseOctave || 0) > 0 ||
      (cam.log2Zoom || 0) > 21 ||
      ((cam.log2Zoom || 0) < 1e-4 && Math.hypot(cam.relX || 0, cam.relY || 0) < 1e-5)
    ) {
      cam.baseOctave = 0;
      cam.log2Zoom = 0;
      cam.relX = 0;
      cam.relY = 0;
      cam.cx = 0;
      cam.cy = 0;
      cam.zoom = 1.0;
      clampCamera(cam, aspect);
      resetAnim = false;
      onCameraChange();
      return;
    }
    resetAnim = true;
  }

  function stepAnimation(dt) {
    const dtSafe = clamp(dt || 1 / 60, 0.001, 0.05);
    const sz = getSize();
    const cssW = Math.max(1, sz.cssW || 1);
    const cssH = Math.max(1, sz.cssH || 1);
    const aspect = cssW / cssH;
    let changed = false;

    if (holdZoom.dir !== 0) {
      pushZoomDelta(holdZoom.dir * (1.35 * Math.LOG2E) * dtSafe, holdZoom.sx, holdZoom.sy, 0.035);
    }

    if (zoomSpring.active) {
      const k = 1 - Math.exp(-dtSafe / Math.max(0.005, zoomSpring.tau));
      const log2Cur = Math.max(0, cam.log2Zoom || 0);
      const log2Tgt = zoomSpring.targetLog2Zoom;
      const delta = log2Tgt - log2Cur;
      if (Math.abs(delta) < 3e-4) {
        zoomByLog2AtScreenPoint(cam, log2Tgt - (cam.log2Zoom || 0), zoomSpring.sx, zoomSpring.sy, cssW, cssH);
        zoomSpring.active = false;
      } else {
        const maxStep = 13.0 * dtSafe;
        const step = Math.sign(delta) * Math.min(Math.abs(delta) * k, maxStep);
        zoomByLog2AtScreenPoint(cam, step, zoomSpring.sx, zoomSpring.sy, cssW, cssH);
      }
      changed = true;
    }

    if (panTarget.active) {
      if (panTarget.baseOctave !== (cam.baseOctave || 0)) {
        panTarget.active = false;
      } else {
        const kPan = 1 - Math.exp(-dtSafe / panTarget.tau);
        const dOct = Math.max(0, (cam.log2Zoom || 0) - (cam.baseOctave || 0));
        const dxPan = (panTarget.relX - cam.relX) * kPan;
        const dyPan = (panTarget.relY - cam.relY) * kPan;
        const maxPanStep = 0.20 * Math.pow(2, -dOct);
        const panLen = Math.hypot(dxPan, dyPan);
        const panScale = panLen > maxPanStep ? maxPanStep / panLen : 1;
        cam.relX += dxPan * panScale;
        cam.relY += dyPan * panScale;
        if (Math.hypot(panTarget.relX - cam.relX, panTarget.relY - cam.relY) < 1e-4 * Math.pow(2, -dOct)) {
          cam.relX = panTarget.relX;
          cam.relY = panTarget.relY;
          panTarget.active = false;
        }
        clampCamera(cam, aspect);
        changed = true;
      }
    }

    if (Math.hypot(panRem.x, panRem.y) > 0.05) {
      const kp = 1 - Math.exp(-dtSafe / panRem.tau);
      const stepX = panRem.x * kp;
      const stepY = panRem.y * kp;
      panRem.x -= stepX;
      panRem.y -= stepY;
      panByScreenDelta(cam, stepX, stepY, cssW, cssH);
      changed = true;
    } else if (panRem.x !== 0 || panRem.y !== 0) {
      panByScreenDelta(cam, panRem.x, panRem.y, cssW, cssH);
      panRem.x = 0;
      panRem.y = 0;
      changed = true;
    }

    if (resetAnim) {
      if ((cam.baseOctave || 0) > 0) {
        cam.baseOctave = 0;
        cam.log2Zoom = 0;
        cam.relX = 0;
        cam.relY = 0;
        cam.cx = 0;
        cam.cy = 0;
        cam.zoom = 1.0;
        resetAnim = false;
      } else {
        const k = 1 - Math.exp(-14 * dtSafe);
        cam.log2Zoom = Math.max(0, (cam.log2Zoom || 0) * (1 - k));
        cam.relX *= 1 - k;
        cam.relY *= 1 - k;
        if (cam.log2Zoom < 5e-4 && Math.hypot(cam.relX, cam.relY) < 1e-4) {
          cam.log2Zoom = 0;
          cam.relX = 0;
          cam.relY = 0;
          resetAnim = false;
        }
      }
      clampCamera(cam, aspect);
      changed = true;
    }

    if (changed) onCameraChange();
    return changed;
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUpOrCancel);
  canvas.addEventListener('pointercancel', onPointerUpOrCancel);
  canvas.addEventListener('dblclick', onDblClick);
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('gesturestart', onGestureStart, { passive: false });
  canvas.addEventListener('gesturechange', onGestureChange, { passive: false });
  canvas.addEventListener('gestureend', onGestureEnd, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    stepAnimation,
    animateZoomBy,
    animatePanLocal,
    animatePanTo,
    setLogZoomSmooth,
    setZoomSmooth,
    startContinuousZoom,
    stopContinuousZoom,
    cancelAnimations,
    resetView,
    isZooming: () => Boolean(zoomSpring.active || holdZoom.dir !== 0),
    destroy() {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUpOrCancel);
      canvas.removeEventListener('pointercancel', onPointerUpOrCancel);
      canvas.removeEventListener('dblclick', onDblClick);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('gesturestart', onGestureStart);
      canvas.removeEventListener('gesturechange', onGestureChange);
      canvas.removeEventListener('gestureend', onGestureEnd);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      pointers.clear();
    },
  };
}
