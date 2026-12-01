// sphere-surface.js — always-smooth 3D round sphere pane + pixel-exact ray-sphere picking for Draw on sphere.

import { createSurfacePane, LOOK } from '../../pqrs-pillows/src/surface-pane.js';
import { CARD_KEYS, featureOrder } from '../../pqrs-pillows/src/state.js';
import { studOf, symbolHtml } from '../../pqrs-pillows/src/symbols.js';
import { COLOR_RGB, COLOR_RGB_DARK } from './ribbon-layer.js';
import { sphereCircle } from './modes.js';

const SPHERE_RADIUS = 1.0;
const FRAME = { center: [0, 0, 0], radius: 1.15 };
const DARK_SPHERE = [0.22, 0.25, 0.31];
const DARK_EDGE = [0.04, 0.045, 0.06];
const DEG_RAD = Math.PI / 180;

const unit3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Quaternion [x, y, z, w] -> 3x3 rotation matrix (world -> camera space, matching render3d.js qToMat3). */
function qToMat3(q) {
  const [x, y, z, w] = q;
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  return [
    1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy),
    2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx),
    2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy),
  ];
}

export function createSphereSurface(canvas, opts = {}) {
  const mq = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const isDark = () => !!(mq && mq.matches);

  // Cache canvas dimensions so per-frame two-finger wheel rotation performs zero layout reads (120 Hz clean).
  let surfW = canvas.clientWidth || 400;
  let surfH = canvas.clientHeight || 400;
  const measureCanvas = () => {
    const r = canvas.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) { surfW = r.width; surfH = r.height; }
  };
  let sizeRo = null;
  if (typeof ResizeObserver === 'function') {
    sizeRo = new ResizeObserver(measureCanvas);
    sizeRo.observe(canvas);
  }
  measureCanvas();

  let focusRaf = 0;
  const stopFocus = () => { if (focusRaf) { cancelAnimationFrame(focusRaf); focusRaf = 0; } };

  // Container-aware two-finger trackpad rotation & page-scroll latch registered BEFORE createSurfacePane
  // so wheel events over overlay circle handles (.sp-handle) inside #surf-wrap rotate the sphere instead of
  // scrolling the page or poisoning surface-pane.js's canvas-only scroll latch, and clicking to place/edit
  // a circle always unlatches cleanly even when page.js stops propagation on canvas pointerdown.
  const host = canvas.parentElement;
  const inPane = (target) => !!(target && (target === canvas || (host && host.contains(target))));
  const HOLD = 450;
  let pane = null;
  let latched = false, until = 0, lastX = NaN, lastY = NaN, scrollX = NaN, scrollY = NaN, lastPaneDownAt = -1e9;
  const markScroll = () => { latched = true; until = performance.now() + HOLD; scrollX = lastX; scrollY = lastY; };
  const onPaneDown = () => { latched = false; until = 0; lastPaneDownAt = performance.now(); stopFocus(); };
  const onWinScroll = () => {
    // Ignore layout-shift scroll clamps triggered right after clicking inside the sphere pane (e.g. placing a circle)
    if (performance.now() - lastPaneDownAt < 300) return;
    markScroll();
  };
  const onDocMove = (e) => {
    const moved = !Number.isFinite(scrollX) || Math.hypot(e.clientX - scrollX, e.clientY - scrollY) > 6;
    lastX = e.clientX; lastY = e.clientY;
    if (latched && moved && performance.now() > until && inPane(e.target)) latched = false;
  };
  const onDocWheel = (e) => {
    if (!inPane(e.target)) {
      if (!e.ctrlKey) markScroll();
      return;
    }
    // Pinch-to-zoom (ctrl + wheel): let canvas handle natively; if over an overlay handle, zoom directly
    if (e.ctrlKey) {
      if (e.target === canvas) return;
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
      if (!pane || !pane.ok) return;
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 30; else if (e.deltaMode === 2) dy *= 300;
      const v = pane.getView();
      if (!v || !dy) return;
      stopFocus();
      pane.setView({ az: v.az, el: v.el, zoom: Math.max(0.45, Math.min(3.5, v.zoom * Math.exp(-dy * 0.004))) });
      pane.render();
      return;
    }
    // Uncancellable wheel means the browser already committed a page scroll before the sphere slid under the pointer
    if (!e.cancelable) {
      markScroll();
      e.stopImmediatePropagation();
      return;
    }
    const tNow = performance.now();
    if (latched) {
      if (tNow <= until) {
        until = tNow + HOLD;
        e.stopImmediatePropagation();
        return;
      }
      // Prior page scroll stopped > HOLD ms ago: next two-finger gesture over the sphere is intentional rotation
      latched = false;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!pane || !pane.ok || (e.buttons & 1)) return;
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 30; dy *= 30; } else if (e.deltaMode === 2) { dx *= 300; dy *= 300; }
    dx = Math.max(-240, Math.min(240, dx));
    dy = Math.max(-240, Math.min(240, dy));
    if (!dx && !dy) return;
    stopFocus();
    const v = pane.getView();
    if (!v) return;
    const minDim = Math.max(1, Math.min(surfW || canvas.clientWidth || 400, surfH || canvas.clientHeight || 400));
    const k = (Math.min(0.011, Math.max(0.0045, Math.PI / (0.85 * minDim))) * 180) / Math.PI;
    pane.setView({ az: v.az + dx * k, el: Math.max(-90, Math.min(90, v.el - dy * k)) });
    pane.render();
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('wheel', onDocWheel, { capture: true, passive: false });
    document.addEventListener('pointermove', onDocMove, { capture: true, passive: true });
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('scroll', onWinScroll, { passive: true });
  }
  if (host) {
    host.addEventListener('pointerdown', onPaneDown, { capture: true, passive: true });
  } else {
    canvas.addEventListener('pointerdown', onPaneDown, { capture: true, passive: true });
  }

  pane = createSurfacePane(canvas, {
    labelLayer: opts.labelLayer || null,
    view: opts.view || { az: 55, el: 16, zoom: 1 },
    opacity: 1,
    wheel: 'turn',
    symbol: symbolHtml,
  });

  function syncTheme() {
    if (!pane.ok) return;
    try {
      const dark = isDark();
      pane.R.setStyle({
        background: null,
        opacity: 1,
        front: dark ? DARK_SPHERE : LOOK.paper,
        back: dark ? [0.16, 0.18, 0.23] : LOOK.paper,
      });
    } catch (err) { /* ignore */ }
  }
  syncTheme();
  if (mq && typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', () => { syncTheme(); pane.render(); });
  }

  let meshKey = '';
  let meshVersion = 1;
  let cornersVersion = 0;
  let studded = null;

  /**
   * Render the smooth sphere `Sm` with `pattern.sphereCurves` and 3D embossed cone-point studs.
   * `selectedIdx`: index into `pattern.sphereCurves` to highlight with a crisp selection halo (for Draw editor).
   */
  function show(state, Sm, pattern, { cutKey = '01|23', widthMul = 1, showMarks = true, showEquator = true, selectedIdx = -1 } = {}) {
    if (!pane.ok || !Sm) return;
    const mesh = Sm.mesh();
    const topoKey = `${mesh.key}|${showMarks ? 1 : 0}`;
    if (topoKey !== meshKey) { meshKey = topoKey; meshVersion++; studded = null; }
    cornersVersion++;

    const curves = [];
    const cutPart = Math.max(0, CARD_KEYS.indexOf(cutKey));

    // Faint equator so the user sees the active cut's twist seam (front side only — opaque sphere)
    if (showEquator && Sm.equator) {
      curves.push({
        id: 'loop',
        part: cutPart,
        key: cutKey,
        points: Sm.equator,
        closed: true,
        width: 1.5,
        fade: 0.55,
        xray: 0,
      });
    }

    // Curves drawn back-to-front so curve 0 sits on top, matching the Pattern pane (no x-ray through sphere)
    const dark = isDark();
    const paletteRgb = dark ? COLOR_RGB_DARK : COLOR_RGB;
    const edgeCol = dark ? DARK_EDGE : LOOK.ringEdge.color;
    const list = (pattern && pattern.sphereCurves) || [];
    for (let i = list.length - 1; i >= 0; i--) {
      const sc = list[i];
      if (!sc || !sc.points || sc.points.length < 6) continue;
      const ws = (sc.widthScale ?? 1) * widthMul;
      const isSel = selectedIdx >= 0 && sc.strokeIndex === selectedIdx;
      const wEdge = Math.max(2.4, LOOK.ringEdge.width * ws) + (isSel ? 2.4 : 0);
      const wFill = Math.max(1.5, LOOK.ring.width * ws) + (isSel ? 0.6 : 0);
      const rgb = paletteRgb[sc.color % paletteRgb.length] || paletteRgb[0];
      if (isSel) {
        curves.push({
          id: 'ring-edge',
          feature: sc.color,
          points: sc.points,
          closed: !!sc.closed,
          width: wEdge + 3.2,
          color: dark ? [1, 1, 1] : [0.09, 0.09, 0.11],
          alpha: dark ? 0.85 : 0.72,
          xray: 0,
        });
      }
      curves.push({
        id: 'ring-edge',
        feature: sc.color,
        points: sc.points,
        closed: !!sc.closed,
        width: wEdge,
        color: isSel ? (dark ? [0.07, 0.08, 0.1] : [1, 1, 1]) : edgeCol,
        xray: 0,
      });
      curves.push({
        id: 'ring',
        feature: sc.color,
        points: sc.points,
        closed: !!sc.closed,
        width: wFill,
        color: rgb,
        xray: 0,
      });
    }

    const nV = mesh.positions.length / 3, nT = mesh.triangles.length / 3;
    let positions, triangles, pillow, corners, totalV;
    if (showMarks) {
      // 3D raised bevelled symbol studs (circle, square, lozenge, triangle) lying on the smooth sphere
      const studs = [0, 1, 2, 3].map((f) => {
        const c = Sm.cones.find((x) => x.feature === f);
        return studOf(f, [c.p[0] / Sm.radius, c.p[1] / Sm.radius, c.p[2] / Sm.radius], Sm.radius);
      });
      if (!studded || studded.key !== topoKey || studded.nT !== nT) {
        let more = 0, verts = nV;
        for (const s of studs) more += s.tints.length;
        const tris = new Uint32Array(3 * (nT + more));
        const tints = new Uint8Array(nT + more);
        const crn = new Float64Array(9 * (nT + more));
        tris.set(mesh.triangles);
        let t0 = nT;
        for (const s of studs) {
          for (let i = 0; i < s.triangles.length; i++) tris[3 * t0 + i] = verts + s.triangles[i];
          tints.set(s.tints, t0);
          verts += s.positions.length / 3;
          t0 += s.tints.length;
        }
        studded = { key: topoKey, nT, triangles: tris, tints, corners: crn, nV: verts };
      }
      studded.corners.set(mesh.corners);
      positions = new Float32Array(3 * studded.nV);
      positions.set(mesh.positions);
      let o = 3 * nV;
      for (const s of studs) { positions.set(s.positions, o); o += s.positions.length; }
      triangles = studded.triangles;
      pillow = studded.tints;
      corners = studded.corners;
      totalV = studded.nV;
      studs.forEach((s, f) => {
        curves.push(
          { id: 'stud-edge', feature: f, points: s.rim, closed: true, color: edgeCol, xray: 0 },
          { id: 'stud', feature: f, points: s.crown, closed: true, color: paletteRgb[f] || COLOR_RGB[f], xray: 0 },
        );
      });
    } else {
      positions = Float32Array.from(mesh.positions);
      triangles = mesh.triangles;
      pillow = new Uint8Array(nT);
      corners = mesh.corners;
      totalV = nV;
    }

    const marks = Sm.cones.map((c) => {
      const ord = featureOrder(state, c.feature);
      return {
        id: 'PQRS'[c.feature],
        feature: c.feature,
        order: ord,
        label: '',
        name: `${'PQRS'[c.feature]}${ord}`,
        p: c.p.slice(),
        size: 9,
        alpha: 0,
        xray: 0,
        stud: true,
      };
    }).sort((a, b) => a.feature - b.feature);

    pane.showFrame({
      version: meshVersion,
      cornersVersion,
      nVertices: totalV,
      positions,
      triangles,
      pillow,
      corners,
      curves,
      marks,
      chain: true,
      smooth: true,
      frame: { center: FRAME.center.slice(), radius: FRAME.radius },
    }, { uv: null, render: true });
  }

  /**
   * Calibrate live perspective camera geometry from `pane.R.getView()` + 3-point projective probes.
   * Returns `{ rx, ry, rz, d, horizon, p0, fx, fy }` where `rz` points origin -> eye,
   * `d` is camera distance from origin, and `horizon = SPHERE_RADIUS / d` is the exact front-silhouette cosine.
   */
  function cameraMetrics() {
    if (!pane.ok) return null;
    const R = pane.R;
    const view = R.getView();
    if (!view || !view.q) return null;
    const rot = qToMat3(view.q);
    const rx = [rot[0], rot[1], rot[2]];
    const ry = [rot[3], rot[4], rot[5]];
    const rz = [rot[6], rot[7], rot[8]];

    const p0 = R.project([0, 0, 0]);
    const p1 = R.project([SPHERE_RADIUS * rx[0], SPHERE_RADIUS * rx[1], SPHERE_RADIUS * rx[2]]);
    const p2 = R.project([
      SPHERE_RADIUS * rx[0] + 0.5 * SPHERE_RADIUS * rz[0],
      SPHERE_RADIUS * rx[1] + 0.5 * SPHERE_RADIUS * rz[1],
      SPHERE_RADIUS * rx[2] + 0.5 * SPHERE_RADIUS * rz[2],
    ]);
    const pY = R.project([SPHERE_RADIUS * ry[0], SPHERE_RADIUS * ry[1], SPHERE_RADIUS * ry[2]]);

    const s1 = p1[0] - p0[0];
    const s2 = p2[0] - p0[0];
    const sy1 = p0[1] - pY[1];
    if (!(Math.abs(s2 - s1) > 1e-6) || !(Math.abs(s1) > 1e-6) || !(Math.abs(sy1) > 1e-6)) return null;

    const d = (0.5 * SPHERE_RADIUS * s2) / (s2 - s1);
    const fx = (s1 * d) / SPHERE_RADIUS;
    const fy = (sy1 * d) / SPHERE_RADIUS;
    const horizon = d > SPHERE_RADIUS ? SPHERE_RADIUS / d : 0.25;
    return { rx, ry, rz, d, horizon, p0, fx, fy };
  }

  /**
   * Pixel-exact ray-sphere intersection from client coordinates `(clientX, clientY)` onto the unit sphere S^2.
   * Uses the live camera quaternion `q` and 3-point projective calibration from `pane.R.project` (exact for any zoom/FOV).
   * Returns `[ux, uy, uz]` on the front hemisphere of S^2, or `null` if the pointer misses the sphere.
   */
  function screenToSphere(clientX, clientY) {
    const cam = cameraMetrics();
    if (!cam) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const { rx, ry, rz, d, p0, fx, fy } = cam;

    // Ray in camera space: O = (0, 0, d), dir = (dx, dy, -1)
    const dx = (mx - p0[0]) / fx;
    const dy = (p0[1] - my) / fy;
    const a = dx * dx + dy * dy + 1;
    const b = -2 * d;
    const c = d * d - SPHERE_RADIUS * SPHERE_RADIUS;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;

    const t = (-b - Math.sqrt(disc)) / (2 * a); // nearer (front-hemisphere) hit
    const cx = t * dx;
    const cy = t * dy;
    const cz = d - t;

    return unit3([
      cx * rx[0] + cy * ry[0] + cz * rz[0],
      cx * rx[1] + cy * ry[1] + cz * rz[1],
      cx * rx[2] + cy * ry[2] + cz * rz[2],
    ]);
  }

  /** Current camera world-space basis { rx, ry, rz } (rz points from origin toward eye). */
  function cameraBasis() {
    if (!pane.ok) return null;
    const view = pane.R.getView();
    if (!view || !view.q) return null;
    const rot = qToMat3(view.q);
    return {
      rx: [rot[0], rot[1], rot[2]],
      ry: [rot[3], rot[4], rot[5]],
      rz: [rot[6], rot[7], rot[8]],
    };
  }

  /** Project a unit vector u on S^2 into canvas CSS pixels + exact perspective front-cap visibility flag. */
  function projectPoint(u) {
    if (!pane.ok || !u) return null;
    const cam = cameraMetrics();
    if (!cam) return null;
    const p = [SPHERE_RADIUS * u[0], SPHERE_RADIUS * u[1], SPHERE_RADIUS * u[2]];
    const pr = pane.R.project(p);
    const dotEye = u[0] * cam.rz[0] + u[1] * cam.rz[1] + u[2] * cam.rz[2];
    return { x: pr[0], y: pr[1], visible: pr[2] && dotEye > cam.horizon + 0.025, dotEye, horizon: cam.horizon };
  }

  /**
   * Smoothly rotate the turntable camera so unit vector `u` faces the viewer.
   * Cancels automatically if the user starts dragging or scrolling the sphere pane.
   */
  function focusPoint(u, { animate = true } = {}) {
    if (!pane.ok || !u) return;
    stopFocus();
    const n = unit3(u);
    const targetAz = Math.atan2(n[0], -n[1]) / DEG_RAD;
    const targetEl = Math.max(-72, Math.min(72, Math.asin(Math.max(-1, Math.min(1, n[2]))) / DEG_RAD));
    const v0 = pane.getView();
    if (!v0 || !animate || pane.R.reducedMotion) {
      pane.setView({ az: targetAz, el: targetEl, zoom: v0 ? v0.zoom : 1 });
      pane.render();
      return;
    }
    let dAz = targetAz - v0.az;
    dAz -= 360 * Math.round(dAz / 360);
    const dEl = targetEl - v0.el;
    if (Math.hypot(dAz, dEl) < 1) return;
    const t0 = performance.now();
    const dur = 260;
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - t0) / dur));
      const e = t * t * (3 - 2 * t);
      pane.setView({ az: v0.az + dAz * e, el: v0.el + dEl * e, zoom: v0.zoom });
      pane.render();
      focusRaf = t < 1 ? requestAnimationFrame(step) : 0;
    };
    focusRaf = requestAnimationFrame(step);
  }

  /**
   * Hit-test existing circle strokes in `strokes` at canvas client coordinates `(clientX, clientY)`.
   * Checks screen-space distance to each visible front-hemisphere rim segment first (`rimPx` threshold),
   * then optionally interior containment if `allowInterior` is true.
   * Returns `{ index, part: 'rim' | 'interior', distPx }` or `null`.
   */
  function hitTestCircles(clientX, clientY, strokes, { rimPx = 16, allowInterior = false } = {}) {
    if (!pane.ok || !Array.isArray(strokes) || !strokes.length) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const cam = cameraMetrics();
    if (!cam) return null;
    const { rz, horizon } = cam;

    let bestRim = null;
    // Test in visual top-to-bottom order (index 0 is topmost!)
    for (let i = 0; i < strokes.length; i++) {
      const st = strokes[i];
      if (!st || st.kind !== 'circle' || !st.center) continue;
      const pts = sphereCircle(st.center, Math.max(2, Math.min(89, st.radiusDeg || 32)) * DEG_RAD, 64);
      let minD = Infinity;
      let prev = null, prevVis = false;
      for (let k = 0; k <= pts.length; k++) {
        const u = pts[k % pts.length];
        const vis = (u[0] * rz[0] + u[1] * rz[1] + u[2] * rz[2]) > horizon - 0.01;
        const pr = vis ? pane.R.project([SPHERE_RADIUS * u[0], SPHERE_RADIUS * u[1], SPHERE_RADIUS * u[2]]) : null;
        if (vis && prevVis && pr && prev) {
          const ex = pr[0] - prev[0], ey = pr[1] - prev[1], l2 = ex * ex + ey * ey;
          const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((mx - prev[0]) * ex + (my - prev[1]) * ey) / l2)) : 0;
          const d = Math.hypot(prev[0] + t * ex - mx, prev[1] + t * ey - my);
          if (d < minD) minD = d;
        }
        prev = pr;
        prevVis = vis;
      }
      if (minD <= rimPx && (!bestRim || minD < bestRim.distPx - 1.5)) {
        bestRim = { index: i, part: 'rim', distPx: minD };
      }
    }
    if (bestRim) return bestRim;

    if (allowInterior) {
      const hit = screenToSphere(clientX, clientY);
      if (hit) {
        let bestIn = null;
        for (let i = 0; i < strokes.length; i++) {
          const st = strokes[i];
          if (!st || st.kind !== 'circle' || !st.center) continue;
          const c = unit3(st.center);
          const ang = Math.acos(Math.max(-1, Math.min(1, hit[0] * c[0] + hit[1] * c[1] + hit[2] * c[2])));
          const rad = (st.radiusDeg || 32) * DEG_RAD;
          if (ang <= rad) {
            // Prefer the tightest enclosing circle (smallest radius) when nested
            if (!bestIn || rad < bestIn.rad) bestIn = { index: i, part: 'interior', distPx: 0, rad };
          }
        }
        if (bestIn) return { index: bestIn.index, part: 'interior', distPx: 0 };
      }
    }
    return null;
  }

  return {
    pane,
    ok: pane.ok,
    show,
    screenToSphere,
    cameraBasis,
    projectPoint,
    focusPoint,
    hitTestCircles,
    getView: () => pane.getView(),
    setView: (v) => pane.setView(v),
    onView: (cb) => pane.onView(cb),
    resize: () => pane.resize(),
    render: () => pane.render(),
    destroy: () => {
      stopFocus();
      if (sizeRo) sizeRo.disconnect();
      if (typeof document !== 'undefined') {
        document.removeEventListener('wheel', onDocWheel, { capture: true });
        document.removeEventListener('pointermove', onDocMove, { capture: true });
      }
      if (typeof window !== 'undefined') window.removeEventListener('scroll', onWinScroll);
      if (host) host.removeEventListener('pointerdown', onPaneDown, { capture: true });
      else canvas.removeEventListener('pointerdown', onPaneDown, { capture: true });
      pane.destroy();
    },
  };
}
