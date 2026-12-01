// sphere-surface.js — always-smooth 3D round sphere pane + pixel-exact ray-sphere picking for Draw on sphere.

import { createSurfacePane, LOOK } from '../../pqrs-pillows/src/surface-pane.js';
import { CARD_KEYS, featureOrder } from '../../pqrs-pillows/src/state.js';
import { studOf, symbolHtml } from '../../pqrs-pillows/src/symbols.js';
import { COLOR_RGB, COLOR_RGB_DARK } from './ribbon-layer.js';

const SPHERE_RADIUS = 1.0;
const FRAME = { center: [0, 0, 0], radius: 1.15 };
const DARK_SPHERE = [0.22, 0.25, 0.31];
const DARK_EDGE = [0.04, 0.045, 0.06];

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

  const pane = createSurfacePane(canvas, {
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
   */
  function show(state, Sm, pattern, { cutKey = '01|23', widthMul = 1, showMarks = true, showEquator = true } = {}) {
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
      const wEdge = Math.max(2.4, LOOK.ringEdge.width * ws);
      const wFill = Math.max(1.5, LOOK.ring.width * ws);
      const rgb = paletteRgb[sc.color % paletteRgb.length] || paletteRgb[0];
      curves.push({
        id: 'ring-edge',
        feature: sc.color,
        points: sc.points,
        closed: !!sc.closed,
        width: wEdge,
        color: edgeCol,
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
   * Pixel-exact ray-sphere intersection from client coordinates `(clientX, clientY)` onto the unit sphere S^2.
   * Uses the live camera quaternion `q` and 3-point projective calibration from `pane.R.project` (exact for any zoom/FOV).
   * Returns `[ux, uy, uz]` on the front hemisphere of S^2, or `null` if the pointer misses the sphere.
   */
  function screenToSphere(clientX, clientY) {
    if (!pane.ok) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const R = pane.R;
    const view = R.getView();
    if (!view || !view.q) return null;

    // Camera basis in world space (rows of rot = qToMat3(q))
    const rot = qToMat3(view.q);
    const rx = [rot[0], rot[1], rot[2]];
    const ry = [rot[3], rot[4], rot[5]];
    const rz = [rot[6], rot[7], rot[8]]; // points from origin toward eye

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

  return {
    pane,
    ok: pane.ok,
    show,
    screenToSphere,
    getView: () => pane.getView(),
    setView: (v) => pane.setView(v),
    onView: (cb) => pane.onView(cb),
    resize: () => pane.resize(),
    render: () => pane.render(),
    destroy: () => pane.destroy(),
  };
}
