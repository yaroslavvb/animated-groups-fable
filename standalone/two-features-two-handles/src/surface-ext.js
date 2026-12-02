// surface-ext.js — extends classification-of-surfaces/src/sym/surface.js for orbifolds with ∞
// (ideal cusp horns and zero-angle infinity-mirror corners) without modifying classification-of-surfaces.

import { Scene, addCell, roundHole, noHole, ringPoints, mod, TAU } from '../../classification-of-surfaces/src/geo/scene.js';
import { ball, flatPatch, SIZES } from '../../classification-of-surfaces/src/geo/layouts.js';
import { flatSite } from '../../classification-of-surfaces/src/geo/sites.js';
import { addEmpty, addCrosscapFeature, addTube } from '../../classification-of-surfaces/src/geo/features.js';
import { BLUE, RED } from '../../classification-of-surfaces/src/sym/pattern.js';
import { buildSurface, roomFor } from '../../classification-of-surfaces/src/sym/surface.js';

const PAIRS = [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11]];

const hasInfPart = (parts) => parts.some(
  (p) => (p.t === 'cone' && !Number.isFinite(p.n))
    || (p.t === 'star' && Array.isArray(p.corners) && p.corners.some((c) => !Number.isFinite(c))),
);

/** Finite cone point of order n at site s (identical to surface.js addCone). */
function addCone(scene, L, s, order) {
  const { site, boundary } = L.sites[s], n = L.n, R = L.R || 1;
  const slope = Math.sqrt(order * order - 1), hmax = 0.6 * R;
  const r0 = Math.min(0.25 * R, 0.8 * L.Rs, (1.5 * hmax) / slope), h = (r0 * slope) / 1.5;
  const cell = addCell(scene, { site, boundary, Rs: L.Rs, hole: roundHole(r0), ni: 3 });
  const m = 8, base = scene.alloc((m - 1) * n + 1), apex = base + (m - 1) * n;
  const idx = (i, j) => (i === m ? cell.rim(mod(j, n)) : base + (i - 1) * n + mod(j, n));
  for (let j = 0; j < n; j++) scene.tri(apex, idx(1, j), idx(1, j + 1));
  for (let i = 1; i < m; i++) for (let j = 0; j < n; j++) scene.quad(idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1));
  scene.onUpdate((P) => {
    for (let i = 1; i < m; i++) {
      const t = i / m, rad = r0 * t, z = h * Math.pow(1 - t, 1.5);
      for (let j = 0; j < n; j++) { const th = (TAU * j) / n; site.toWorld(rad * Math.cos(th), rad * Math.sin(th), z, P, 3 * idx(i, j)); }
    }
    site.toWorld(0, 0, h, P, 3 * apex);
  });
  return { apex, cell, tip: () => site.point(0, 0, h + 0.02 * R) };
}

/** Open hyperbolic cusp horn (order ∞): exponential flare rising to a slender open blue-rimmed mouth. */
function addCuspHorn(scene, L, s) {
  const { site, boundary } = L.sites[s], n = L.n, R = L.R || 1;
  const r0 = Math.min(0.24 * R, 0.78 * L.Rs);
  const h = 0.64 * R;
  const cell = addCell(scene, { site, boundary, Rs: L.Rs, hole: roundHole(r0), ni: 3 });
  const m = 10, base = scene.alloc(m * n);
  const idx = (i, j) => (i === m ? cell.rim(mod(j, n)) : base + i * n + mod(j, n));
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) scene.quad(idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1));
  scene.onUpdate((P) => {
    for (let i = 0; i < m; i++) {
      const u = 1 - i / m; // 1 at open tip, 0 at base rim
      const rad = r0 * (0.06 + 0.94 * Math.exp(-3.1 * u));
      const z = h * Math.pow(u, 1.15);
      for (let j = 0; j < n; j++) {
        const th = (TAU * j) / n;
        site.toWorld(rad * Math.cos(th), rad * Math.sin(th), z, P, 3 * idx(i, j));
      }
    }
  });
  scene.addLines((S) => ({ points: ringPoints(S, (j) => idx(0, j), n, 0, n), color: BLUE, width: 2.2, xray: 0.45 }));
  return { cell, tip: () => site.point(0, 0, h + 0.03 * R) };
}

/** Mirror hole on the ball whose corners may include ∞ (drawn with a sharper zero-angle pinch). */
function addMirrorHoleIdeal(scene, L, s, corners) {
  const k = corners.length;
  const { site, boundary } = L.sites[s], n = L.n, R = L.R || 1, R0 = 0.3 * R;
  const at = [];
  for (let i = 0; i < k; i++) at.push(Math.round((i * n) / k));
  const corner = (j) => { const th = (TAU * j) / n; return [R0 * Math.cos(th), R0 * Math.sin(th)]; };
  const hasInf = corners.some((c) => !Number.isFinite(c));
  const hole = (j, th, out) => {
    if (k === 0) { out[0] = 0.82 * R0 * Math.cos(th); out[1] = 0.82 * R0 * Math.sin(th); return; }
    if (k === 1) {
      const u = th;
      const exp = hasInf ? 1.55 : 0.75; // pinched cusp-tangent teardrop for ∗∞
      const w = Math.pow(Math.abs(Math.sin(u / 2)), exp);
      out[0] = R0 * (0.10 + 0.90 * Math.cos(u));
      out[1] = (hasInf ? 1.15 : 0.95) * R0 * Math.sin(u) * w;
      return;
    }
    let a = k - 1;
    while (a > 0 && at[a] > j) a--;
    const j0 = at[a], j1 = a + 1 < k ? at[a + 1] : n, t = (j - j0) / (j1 - j0), p = corner(j0), q = corner(j1);
    let x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
    if (k === 2) {
      const b = (hasInf ? 0.50 : 0.62) * R0 * Math.sin(Math.PI * t), sgn = a === 0 ? 1 : -1;
      y += sgn * b;
    }
    out[0] = x; out[1] = y;
  };
  const cell = addCell(scene, { site, boundary, Rs: L.Rs, hole });
  scene.addLines((S) => ({ points: ringPoints(S, cell.rim, n, 0, n), color: RED, width: 3.2, xray: 0.45 }));
  return { cell, corners: at.map((j) => () => scene.point(cell.rim(j))), middle: () => site.point(0, 0, 0) };
}

/** Plate outline safe when any corner order is ∞ (renders sharp acute tips for ∞ corners). */
function plateOutlineIdeal(orders, n) {
  const k = orders.length, poly = [], corners = [];
  const eff = orders.map((o) => (Number.isFinite(o) ? o : 12));
  const arc = (c, r, a0, a1, m) => { for (let i = 1; i < m; i++) { const a = a0 + ((a1 - a0) * i) / m; poly.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); } };
  if (k === 0) { arc([0, 0], 0.95, 0, TAU, 96); poly.push([0.95, 0]); }
  else if (k === 1) {
    const th = Number.isFinite(orders[0]) ? Math.max(0.7, Math.min(2.1, (1.6 * Math.PI) / orders[0])) : 0.46;
    const rho = 0.72, Lc = Math.min(1.55, rho / Math.sin(th / 2)), b = Math.PI / 2 - th / 2;
    corners.push([Lc, 0]); poly.push([Lc, 0]);
    arc([0, 0], rho, b, TAU - b, 72);
  } else if (k === 2) {
    const anyInf = orders.some((o) => !Number.isFinite(o));
    const th = anyInf ? 0.85 : Math.max(1.2, Math.min(2.2, (2.8 * Math.PI) / (eff[0] + eff[1])));
    const a = 1.25, R2 = a / Math.sin(th / 2), cy = R2 * Math.cos(th / 2);
    corners.push([a, 0]); poly.push([a, 0]);
    arc([0, -cy], R2, Math.PI / 2 - th / 2, Math.PI / 2 + th / 2, 40);
    corners.push([-a, 0]); poly.push([-a, 0]);
    arc([0, cy], R2, -Math.PI / 2 - th / 2, -Math.PI / 2 + th / 2, 40);
  } else {
    const w = eff.map((o) => 1 / o), W = w.reduce((s, x) => s + x, 0), ang = w.map((x) => ((k - 2) * Math.PI * x) / W);
    const r = Math.max(0.45, Math.min(0.65, 2.2 * Math.min(...ang.map((t) => Math.sin(t / 2)))));
    let a = -Math.PI / 2 - (Math.PI - ang[0]);
    for (let i = 0; i < k; i++) {
      const phi = Math.PI / 2 - ang[i] / 2;
      a += phi;
      const d = Math.min(1.65, r / Math.sin(ang[i] / 2));
      const p = [d * Math.cos(a), d * Math.sin(a)];
      corners.push(p); poly.push(p);
      a += phi;
    }
  }
  const mid = [0, 0], pts = [];
  for (let j = 0; j < n; j++) {
    const th = (TAU * j) / n, dx = Math.cos(th), dy = Math.sin(th);
    let best = 0;
    for (let i = 0; i < poly.length; i++) {
      const P = poly[i], Q = poly[(i + 1) % poly.length], ex = Q[0] - P[0], ey = Q[1] - P[1], den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((P[0] - mid[0]) * ey - (P[1] - mid[1]) * ex) / den, u = ((P[0] - mid[0]) * dy - (P[1] - mid[1]) * dx) / den;
      if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9 && t > best) best = t;
    }
    pts.push([mid[0] + best * dx, mid[1] + best * dy, 0]);
  }
  const at = corners.map((c) => { const j = mod(Math.round((Math.atan2(c[1], c[0]) / TAU) * n), n); pts[j] = [c[0], c[1], 0]; return j; });
  return { pts, at };
}

function buildDiscIdeal(parts) {
  const scene = new Scene(), anchors = new Array(parts.length);
  const si = parts.findIndex((p) => p.t === 'star'), cones = parts.map((p, i) => i).filter((i) => parts[i].t === 'cone');
  let L, outline, cornerAt = [];
  if (cones.length === 2) {
    L = flatPatch(2, { n: 80, ax: 1.3, ay: 0.92 });
    outline = L.outline;
    cones.forEach((pi, s) => {
      const c = Number.isFinite(parts[pi].n) ? addCone(scene, L, s, parts[pi].n) : addCuspHorn(scene, L, s);
      anchors[pi] = { at: c.tip, corners: [] };
    });
  } else {
    const n = 80, o = plateOutlineIdeal(parts[si].corners, n), site = flatSite([0, 0, 0]);
    let rin = Infinity;
    for (const p of o.pts) rin = Math.min(rin, Math.hypot(p[0], p[1]));
    L = { n, Rs: 0.8 * rin, sites: [{ site, boundary: o.pts, toward: new Map() }] };
    outline = o.pts; cornerAt = o.at;
    if (cones.length) {
      const pi = cones[0];
      const c = Number.isFinite(parts[pi].n) ? addCone(scene, L, 0, parts[pi].n) : addCuspHorn(scene, L, 0);
      anchors[pi] = { at: c.tip, corners: [] };
    } else {
      addCell(scene, { site, boundary: o.pts, Rs: L.Rs, hole: noHole });
    }
  }
  const m = outline.length, rim = new Float32Array(3 * (m + 1));
  for (let j = 0; j <= m; j++) { const p = outline[j % m]; rim[3 * j] = p[0]; rim[3 * j + 1] = p[1]; rim[3 * j + 2] = p[2] + 0.004; }
  scene.addLines(() => ({ points: rim, color: RED, width: 3.4, xray: 0.5 }));
  let jStar = 0, best = Infinity;
  for (let j = 0; j < m; j++) {
    const p = outline[j];
    let clear = Infinity;
    for (const c of cornerAt) clear = Math.min(clear, Math.hypot(p[0] - outline[c][0], p[1] - outline[c][1]));
    const score = p[1] - 0.6 * Math.min(clear, 1);
    if (score < best) { best = score; jStar = j; }
  }
  anchors[si] = { at: () => outline[jStar], corners: cornerAt.map((j) => () => outline[j]) };
  let cx = 0, cy = 0, far = 0;
  for (const p of outline) { cx += p[0] / m; cy += p[1] / m; }
  for (const p of outline) far = Math.max(far, Math.hypot(p[0] - cx, p[1] - cy));
  scene.sameBothSides = true;
  return { scene, frame: { center: [cx, cy, 0.12], radius: Math.max(1.05, far * 1.12) }, anchors, view: { az: 0, el: 52 } };
}

/** Build the 3D orbifold surface, safely handling ∞ cone cusps and ∞ mirror corners. */
export function buildSurfaceExt(parts) {
  if (!hasInfPart(parts)) return buildSurface(parts);
  const stars = parts.filter((p) => p.t === 'star'), cones = parts.filter((p) => p.t === 'cone');
  if (stars.length === 1 && stars.length + cones.length === parts.length && (cones.length <= 1 || (cones.length === 2 && stars[0].corners.length === 0))) {
    return buildDiscIdeal(parts);
  }
  const xs = parts.filter((p) => p.t === 'x').length;
  if ((stars.length === 2 && parts.length === 2) || (stars.length === 1 && xs === 1 && parts.length === 2 && stars[0].corners.length === 0)) {
    const safe = parts.map((p) => (p.t === 'star' ? { ...p, corners: p.corners.map((c) => (Number.isFinite(c) ? c : 12)) } : p));
    return buildSurface(safe);
  }
  if (!roomFor(parts)) throw new Error('buildSurfaceExt: more pieces than the ball has places');

  const taken = new Set(), place = new Array(parts.length);
  let pi = 0;
  parts.forEach((p, i) => { if (p.t === 'o') { place[i] = PAIRS[pi++]; place[i].forEach((s) => taken.add(s)); } });
  parts.forEach((p, i) => { if (p.t !== 'o') { let s = 0; while (taken.has(s)) s++; taken.add(s); place[i] = [s]; } });
  const tops = parts.flatMap((p, i) => (p.t === 'x' || p.t === 'o' ? place[i] : []));
  let L = null, high = -Infinity;
  for (let k = 0; k < (tops.length ? 10 : 1); k++) {
    const cand = ball({ n: 40, aim: [...taken], spin: (k * TAU) / 10 });
    const h = tops.reduce((s, site) => s + cand.sites[site].site.n[2], 0);
    if (h > high + 1e-9) { high = h; L = cand; }
  }
  const scene = new Scene(), anchors = new Array(parts.length), one = () => 1;
  const used = new Map();
  parts.forEach((p, i) => place[i].forEach((s) => used.set(s, i)));
  for (let s = 0; s < 12; s++) if (!used.has(s)) addEmpty(scene, L, s);
  parts.forEach((p, i) => {
    const [a, b] = place[i], R = L.R || 1;
    if (p.t === 'o') {
      const tube = addTube(scene, L, a, b, { cross: false, progress: one, color: BLUE });
      anchors[i] = { at: () => tube.curve.at(tube.meet).p, corners: [] };
    } else if (p.t === 'x') {
      addCrosscapFeature(scene, L, a, { progress: one, color: RED, axis: 0.6 });
      const site = L.sites[a].site;
      anchors[i] = { at: () => site.point(0, 0, (SIZES.H + SIZES.k) * R), corners: [] };
    } else if (p.t === 'cone') {
      const cone = Number.isFinite(p.n) ? addCone(scene, L, a, p.n) : addCuspHorn(scene, L, a);
      anchors[i] = { at: cone.tip, corners: [] };
    } else {
      const hole = addMirrorHoleIdeal(scene, L, a, p.corners || []);
      anchors[i] = { at: hole.middle, corners: hole.corners };
    }
  });
  const tall = parts.some((p) => p.t === 'o' || p.t === 'x' || (p.t === 'cone' && !Number.isFinite(p.n)));
  return { scene, frame: { center: L.frame.center, radius: (tall ? 1.6 : 1.42) * (L.R || 1) }, anchors, layout: L, view: { az: -14, el: 30 } };
}
