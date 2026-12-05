import {
  MIN_ZOOM,
  MAX_ZOOM,
  clampCamera,
  viewportWorldSize,
  screenToWorld,
  zoomAtScreenPoint,
  panByScreenDelta,
  pinchTransform,
} from './math.js';
import { generatePavelColor } from './jets.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function nextStrokeColor() {
  const c = generatePavelColor();
  // Boost Pavel's 0.15 dye swatch so interactive strokes are crisp across zoom levels
  const scale = 3.2;
  return { r: c.r * scale, g: c.g * scale, b: c.b * scale };
}

/**
 * Attach unified pointer, touch pinch+pan, mouse, trackpad, wheel, and Safari
 * gesture controls to the fluid simulation canvas.
 *
 * Never calls getBoundingClientRect() inside rAF or pointermove.
 */
export function attachFluidGestures(canvas, cam, getSize, callbacks) {
  const {
    getMode = () => 'stir',
    getSplatRadius = () => 0.25,
    getSplatForce = () => 6000,
    onUserSplat = () => {},
    onCameraChange = () => {},
    onInteract = () => {},
    onRefreshSize = null,
  } = callbacks || {};

  const pointers = new Map();
  let touchForcePan = false;
  let activeStirId = null;
  let lastTap = { time: 0, x: 0, y: 0 };
  let lastClickMoved = false;
  let spaceDown = false;

  // Smooth zoom / reset-view animation state
  let anim = null;

  // Per-gesture wheel classifier (250ms idle reset)
  const wheelState = { kind: null, lastTime: 0 };
  let lastCtrlWheelTime = -1e9;
  let safariGestureScale = 1;
  let safariGestureActive = false;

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
    const { w: vw, h: vh } = viewportWorldSize(aspect, cam.zoom);
    const world = screenToWorld(cam, sx, sy, cssW, cssH);

    // World displacement scales inversely with cam.zoom (vw, vh already include 1 / cam.zoom).
    // Convert px delta -> world impulse scaled by splatForce while keeping zoomed-in stirs fine.
    const forceNorm = getSplatForce() / 6000;
    const dWorldX = (dxPx / cssW) * vw;
    const dWorldY = -(dyPx / cssH) * vh;
    const velScale = 48.0 * forceNorm;
    const vx = dWorldX * velScale;
    const vy = dWorldY * velScale;

    // World radius scaled inversely with cam.zoom
    const radius = (getSplatRadius() * 0.09) / cam.zoom;

    onUserSplat({
      x: world.x,
      y: world.y,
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
        anim = null;
      } else if (touches.length === 1) {
        if (!touchForcePan && getMode() === 'stir') {
          activeStirId = ev.pointerId;
        } else {
          anim = null;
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
        anim = null;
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
        anim = null;
        const a = touches[0];
        const b = touches[1];
        const p0a = a.id === p.id ? { x: a.prevX, y: a.prevY } : { x: a.x, y: a.y };
        const p0b = b.id === p.id ? { x: b.prevX, y: b.prevY } : { x: b.x, y: b.y };
        const p1a = { x: a.x, y: a.y };
        const p1b = { x: b.x, y: b.y };
        pinchTransform(cam, p0a, p0b, p1a, p1b, cssW, cssH);
        onCameraChange();
        onInteract();
        return;
      }
      if (touches.length >= 3) {
        return;
      }
      // 1 finger
      if (touchForcePan || getMode() === 'pan') {
        anim = null;
        panByScreenDelta(cam, dx, dy, cssW, cssH);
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
      anim = null;
      panByScreenDelta(cam, dx, dy, cssW, cssH);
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
    const { sx, sy, cssW, cssH } = toLocal(ev.clientX, ev.clientY);
    const now = performance.now();
    anim = null;

    if (ev.ctrlKey) {
      lastCtrlWheelTime = now;
      const factor = Math.exp(clamp(-ev.deltaY * 0.01, -0.7, 0.7));
      zoomAtScreenPoint(cam, factor, sx, sy, cssW, cssH);
      onCameraChange();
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
      } else if (cam.zoom > 1.005 || Math.abs(dx) > 0) {
        wheelState.kind = 'trackpad-pan';
      } else {
        wheelState.kind = 'trackpad-zoom';
      }
    }

    if (wheelState.kind === 'trackpad-pan') {
      panByScreenDelta(cam, -dx, -dy, cssW, cssH);
    } else {
      const factor = Math.exp(clamp(-dy * 0.003, -0.5, 0.5));
      zoomAtScreenPoint(cam, factor, sx, sy, cssW, cssH);
    }

    onCameraChange();
    onInteract();
  }

  function onGestureStart(ev) {
    ev.preventDefault();
    if (getTouchPointers().length > 0) return;
    safariGestureActive = true;
    safariGestureScale = ev.scale || 1;
    anim = null;
  }

  function onGestureChange(ev) {
    ev.preventDefault();
    if (!safariGestureActive || getTouchPointers().length > 0) return;
    if (performance.now() - lastCtrlWheelTime < 60) return;

    const scale = ev.scale || 1;
    const prev = safariGestureScale || 1;
    safariGestureScale = scale;
    const factor = clamp(scale / prev, 0.5, 2.0);
    if (Math.abs(factor - 1) < 1e-5) return;

    const { sx, sy, cssW, cssH } = toLocal(ev.clientX, ev.clientY);
    zoomAtScreenPoint(cam, factor, sx, sy, cssW, cssH);
    onCameraChange();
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
    const sz = getSize();
    const cx = sx ?? (sz.cssW || 1) * 0.5;
    const cy = sy ?? (sz.cssH || 1) * 0.5;
    const baseZoom = anim && anim.type === 'zoom' ? anim.targetZoom : cam.zoom;
    const targetZoom = clamp(baseZoom * factor, MIN_ZOOM, MAX_ZOOM);
    anim = { type: 'zoom', targetZoom, sx: cx, sy: cy };
  }

  function resetView() {
    if (Math.abs(cam.zoom - 1.0) < 1e-4 && Math.hypot(cam.cx, cam.cy) < 1e-5) {
      const sz = getSize();
      cam.cx = 0;
      cam.cy = 0;
      cam.zoom = 1.0;
      clampCamera(cam, (sz.cssW || 1) / Math.max(1, sz.cssH || 1));
      anim = null;
      onCameraChange();
      return;
    }
    anim = { type: 'reset' };
  }

  function stepAnimation(dt) {
    if (!anim) return false;
    const sz = getSize();
    const cssW = Math.max(1, sz.cssW || 1);
    const cssH = Math.max(1, sz.cssH || 1);
    const aspect = cssW / cssH;
    const k = 1 - Math.exp(-14 * clamp(dt || 1 / 60, 0.001, 0.05));

    if (anim.type === 'zoom') {
      const logCur = Math.log(cam.zoom);
      const logTgt = Math.log(anim.targetZoom);
      if (Math.abs(logTgt - logCur) < 2e-4) {
        zoomAtScreenPoint(cam, anim.targetZoom / cam.zoom, anim.sx, anim.sy, cssW, cssH);
        anim = null;
      } else {
        const nextZoom = Math.exp(logCur + (logTgt - logCur) * k);
        zoomAtScreenPoint(cam, nextZoom / cam.zoom, anim.sx, anim.sy, cssW, cssH);
      }
      onCameraChange();
      return true;
    }

    if (anim.type === 'reset') {
      const logCur = Math.log(cam.zoom);
      const nextZoom = Math.exp(logCur * (1 - k));
      cam.zoom = nextZoom;
      cam.cx *= 1 - k;
      cam.cy *= 1 - k;
      if (Math.abs(cam.zoom - 1.0) < 5e-4 && Math.hypot(cam.cx, cam.cy) < 1e-4) {
        cam.cx = 0;
        cam.cy = 0;
        cam.zoom = 1.0;
        anim = null;
      }
      clampCamera(cam, aspect);
      onCameraChange();
      return true;
    }

    return false;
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
    resetView,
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
