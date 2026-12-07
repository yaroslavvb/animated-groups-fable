// scene.js — where a solid's faces fall on the picture. No canvas here: draw3d.js paints this on a canvas, and
// tools/figures.mjs writes it as SVG for the drawings that stand still.
//
// The eye is on the z axis at CAMERA (the solid's corners are at distance 1), x to the right, y up. A face of a convex
// solid is seen whole or not at all: it is seen when its outer side is turned to the eye.

import { mul3, apply3, rotation } from './group.js';
import { sub, add, scale, cross, dot, unit } from './solids.js';

export const CAMERA = 5.2;
// the turntable: a turn about the upright axis, then a tilt of the top towards the eye
export const viewMatrix = (yaw, pitch) => mul3(rotation([1, 0, 0], pitch), rotation([0, 1, 0], yaw));
export const project = (q) => { const k = CAMERA / (CAMERA - q[2]); return [q[0] * k, q[1] * k]; };
// is a point of the surface, with the surface's outward direction n there, turned to the eye?
export const faces = (q, n) => dot(n, sub([0, 0, CAMERA], q)) > 1e-9;

export function layout(solid, VM) {
  const pts = solid.verts.map((v) => apply3(VM, v));
  return solid.faces.map((f, i) => {
    const c = apply3(VM, solid.centres[i]), n = unit(cross(sub(pts[f[1]], pts[f[0]]), sub(pts[f[2]], pts[f[0]])));
    const seen = faces(c, n);
    // the frame of a digit painted on the face: where its middle is, and where one unit to its right and one unit
    // up fall on the picture
    let frame = null;
    if (seen) {
      const up = apply3(VM, solid.ups[i]), right = cross(up, n), o = project(c), e = 0.01;
      const r = project(add(c, scale(right, e))), u = project(add(c, scale(up, e)));
      frame = { o, right: [(r[0] - o[0]) / e, (r[1] - o[1]) / e], up: [(u[0] - o[0]) / e, (u[1] - o[1]) / e] };
    }
    return { i, seen, n, depth: c[2], path: f.map((k) => project(pts[k])), frame };
  });
}

// a light from the upper left, a little in front: how bright a face with outward direction n is, 0.8 to 1
const LIGHT = unit([-0.45, 0.65, 0.62]);
export const brightness = (n) => 0.8 + 0.2 * Math.max(0, dot(n, LIGHT));

export function shade(hex, k) {
  const v = parseInt(hex.slice(1), 16), c = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((x) => Math.round(x * k));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// the view (yaw, pitch) that turns a direction of space straight to the eye
export function facing(d) {
  const rho = Math.hypot(d[0], d[2]);
  return { yaw: Math.atan2(-d[0], d[2]), pitch: Math.max(-1.25, Math.min(1.25, Math.atan2(d[1], rho))) };
}
