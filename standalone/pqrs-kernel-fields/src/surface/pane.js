// pane.js — the Surface pane of PQRS kernel fields: the exact solid of the orbifold (pqrs-pillows' surface model),
// printed with the kernel field. A fork of standalone/pqrs-pillows/src/surface-pane.js (Sun 29 Nov 2026, main
// 53a75d1c) with the print path replaced:
//   · the renderer is render3d-field.gen.js, The Folding's renderer with a field hook (make-render3d.mjs), not the
//     comma print of print3d.js: no bake, no texture over a chart, no chart, no 512 / 1024 sizes, no late frame;
//   · every vertex carries its point of the PAIR FRAME of the state the mesh was made for (surface-model's
//     frame.corners) as a vec3; the fragment shader interpolates it linearly, normalises it (H: onto the hyperboloid;
//     E: to [x, y, 1]) and evaluates the field there: kfColour(kfField(p)) (src/kf/glsl.js), lit as The Folding lights
//     its paper. A group element is linear on these vectors, so the two sides of a seal, which carry y and g y, name
//     the same point of the orbifold at every fragment: there is no seam to hide;
//   · setField(fd, look): the field's data (src/kf/data.js fieldData) of the state the mesh was made for;
//   · gone with the journey and the chainmail: setPrint, the pane's `chart`, the rings' look, setPaper('chain').
// The rest (the look of curves and marks, picking, home, wheel, turn) is pillows' code as it was.
//
//   const pane = createSurfacePane(canvas, { labelLayer, view, opacity, front, back, sides, tint, tintMix, reach, wheel, fast, look, maxDpr, antialias, fieldBack });
//   pane.setField(fd, look)          fd = fieldData(sm.state, look) (null: the plain paper); look: the kernel panel's look
//   pane.showFrame(frame, { y, orders, labels, immediate, render })
//       frame = surface-model's sm.frame(0), whole. y: 9 numbers a triangle, each corner's point of the pair frame of
//       the state the mesh was made for (default: frame.corners); null: no field on this frame. A new mesh is laid
//       (setMesh) only when frame.version changes or a vertex's corners stop agreeing; else positions and y move.
//   pane.turn(rotation, seconds = 0.5, { inverse, shift })   as pillows (the reset's eased turn)
//   pane.setMesh({ positions, triangles, pillow?, y? })      y: 9 numbers a triangle (per corner)
//   pane.setPositions(positions, y?)  pane.setOffsets(o)  pane.setCurves(list)  pane.setMarks(list)  pane.setPaper(rgb)
//   pane.setLoops(on)                 the partitions' thin loops on the faces (off unless opts.loops: the lines box)
//   pane.setFrame(f, immediate)  pane.setView(v)  pane.getView()  pane.resetView()  pane.markAt(id)  pane.pickAt(x, y)
//   pane.onPick(cb)  pane.onView(cb)  pane.render()  pane.resize()  pane.destroy()  pane.ok  pane.R
//   pane.turning, pane.charted (the frame shown carries a field), pane.field (the fd shown, its look)
//   pane.debug(mode)  0 the picture; 1..4 the raw field / point, 24 bits a value, unlit (checks only: see FIELD_TEXT)
//
// In the page this file sits at standalone/pqrs-kernel-fields/src/surface/, so the imports below are the real ones.

import { createRenderer } from './render3d-field.gen.js';
import { KF_GLSL, kfLocations, kfBind } from '../kf/glsl.js';
import { paperOf } from '../kf/params.js';
import { PART_RGB, INK_RGB } from '../../../pqrs-pillows/src/colors.js';

const INK = INK_RGB;
/**
 * The page's look (pillows'). A curve takes the colour of its PARTITION (colors.js: PQ|RS blue, PR|QS vermillion,
 * PS|QR purple), whichever card is active; a seal is drawn bold, a loop thin. The four cone points are ink dots of
 * one size: a pair is shown by the seal that joins it.
 */
export const LOOK = {
  parts: PART_RGB,
  seal: { width: 3, xray: 0.3 },
  loop: { width: 1.3, alpha: 0.75, xray: 0.1 },
  mark: { color: INK, size: 9, labelColor: '' },
};

const DEFAULTS = {
  view: { az: 70, el: 14, zoom: 1 },
  opacity: 0.96,                                   // printed paper, not glass (The Folding's PRINT_OPACITY)
  front: [0.56, 0.80, 0.77], back: [0.93, 0.85, 0.63],
  sides: 'tint',
  tint: INK, tintMix: 0.11,
  reach: { mark: 30, curve: 16, finger: 6 },       // css px: how near a tap must be; a finger gets `finger` more
  wheel: 'turn',                                   // 'turn': a wheel without ctrl turns the view (his note of 21 Nov 2026)
  // The paper's thickness (pillows'): every vertex is drawn this share of the frame's radius OUTSIDE its place, along
  // the mesh's own outward normal there, so two sheets that lie on each other (a flat solid) do not fight for depth.
  puff: 0.0015,
  maxDpr: 2,
  antialias: true,
};

// ---- the field's text in the surface shader ----------------------------------------------------------------------
// fieldBase(y): y is the vertex vectors interpolated linearly; normalised here (H: onto the hyperboloid z^2 - x^2 -
// y^2 = 1; E: to [x, y, 1]), it is a model point of the pair frame of the state the mesh was made for, which is what
// kfField takes (src/kf/glsl.js). fieldRaw: the checks' read-back (pane.debug): one number in 24 bits of R, G, B,
// unlit, alpha 1; mode 1, 2 the field's re, im over [-8, 8]; 3, 4 the point's Poincare disc x, y (E: the plane's,
// over [-8, 8]) in the pair frame, over [-1, 1].
const FIELD_TEXT = `
${KF_GLSL}
uniform int uFieldFlat;
vec3 fieldPoint(vec3 y) {
  if (uFieldFlat == 1) return vec3(y.xy / y.z, 1.0);
  return y * inversesqrt(max(y.z * y.z - dot(y.xy, y.xy), 1e-20));
}
vec3 fieldBase(vec3 y) { return kfColour(kfField(fieldPoint(y))); }
vec4 fieldCode(float v, float lo, float hi) {
  float u = floor(clamp((v - lo) / (hi - lo), 0.0, 1.0) * 16777215.0 + 0.5);
  float r = floor(u / 65536.0), g = floor((u - r * 65536.0) / 256.0), b = u - r * 65536.0 - g * 256.0;
  return vec4(r / 255.0, g / 255.0, b / 255.0, 1.0);
}
vec4 fieldRaw(vec3 y, int mode) {
  vec3 p = fieldPoint(y);
  if (mode == 1 || mode == 2) { vec2 F = kfField(p); return fieldCode(mode == 1 ? F.x : F.y, -8.0, 8.0); }
  vec2 w = uFieldFlat == 1 ? p.xy : p.xy / (1.0 + p.z);
  float s = uFieldFlat == 1 ? 8.0 : 1.0;
  return fieldCode(mode == 3 ? w.x : w.y, -s, s);
}
`;
/** The decoding of fieldCode (for the checks): 3 bytes -> the number. */
export function fieldDecode(r, g, b, lo, hi) { return lo + ((r * 65536 + g * 256 + b) / 16777215) * (hi - lo); }

const to9 = (M) => (M && M.length === 9 ? Array.from(M, Number) : M && M.length === 3 && M[0] && M[0].length === 3 ? [...M[0], ...M[1], ...M[2]].map(Number) : null);
/** The axis and angle of a rotation matrix (row-major 9). */
function axisAngle(M) {
  const c = Math.max(-1, Math.min(1, (M[0] + M[4] + M[8] - 1) / 2)), angle = Math.acos(c);
  let x = M[7] - M[5], y = M[2] - M[6], z = M[3] - M[1], l = Math.hypot(x, y, z);
  if (l < 1e-6) {                                  // no turn, or a half turn: the axis from the symmetric part
    if (angle < 1) return { axis: [0, 0, 1], angle: 0 };
    x = Math.sqrt(Math.max(0, (M[0] + 1) / 2)); y = Math.sqrt(Math.max(0, (M[4] + 1) / 2)); z = Math.sqrt(Math.max(0, (M[8] + 1) / 2));
    if (x >= y && x >= z) { y = M[1] < 0 ? -y : y; z = M[2] < 0 ? -z : z; } else if (y >= z) { x = M[1] < 0 ? -x : x; z = M[5] < 0 ? -z : z; } else { x = M[2] < 0 ? -x : x; y = M[5] < 0 ? -y : y; }
    l = Math.hypot(x, y, z) || 1;
  }
  return { axis: [x / l, y / l, z / l], angle };
}
function rotationOf(axis, angle) {
  const [x, y, z] = axis, c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}

/**
 * The split of a mesh for the renderer (pure; exported for the tests): one render vertex for each (vertex, pillow)
 * and, with y, for each different y it has there (the solid's faces share no vertices, so in practice none is split).
 * Returns { src, pil, idx, yOf } with yOf[k] = the corner (3 t + c) whose y render vertex k takes.
 */
export function splitMesh(nSrc, triangles, pillow = null, y = null, paper = false) {
  const m = (triangles.length / 3) | 0;
  const first = new Int32Array(2 * nSrc).fill(-1);
  const srcL = [], pilL = [], yOf = [], next = [], idx = new Uint32Array(3 * m);
  const same = (k, o) => {
    const a = yOf[k] * 3;
    for (let e = 0; e < 3; e++) { const u = y[a + e], v = y[o + e]; if (Math.abs(u - v) > 1e-12 * (1 + Math.abs(u))) return false; }
    return true;
  };
  for (let t = 0; t < m; t++) {
    const p = pillow ? (pillow[t] ? 1 : 0) : 0;
    for (let c = 0; c < 3; c++) {
      const v = triangles[3 * t + c], slot = 2 * v + p, o = 3 * (3 * t + c);
      let k = first[slot];
      if (y) {
        while (k >= 0 && !same(k, o)) k = next[k];
        if (k < 0) { k = srcL.length; srcL.push(v); pilL.push(p); yOf.push(3 * t + c); next.push(first[slot]); first[slot] = k; }
      } else if (k < 0) { k = srcL.length; first[slot] = k; srcL.push(v); pilL.push(p); yOf.push(3 * t + c); next.push(-1); }
      idx[3 * t + (paper && p === 1 && c > 0 ? 3 - c : c)] = k;
    }
  }
  return { src: Uint32Array.from(srcL), pil: Uint8Array.from(pilL), idx, yOf: Uint32Array.from(yOf) };
}

/** The vertices on a border of the mesh: on an edge that only one triangle uses (each face of the solid's mesh is its own patch). */
export function borderOf(triangles, nSrc) {
  const count = new Map();
  for (let t = 0; t + 2 < triangles.length; t += 3) for (let c = 0; c < 3; c++) {
    const a = triangles[t + c], b = triangles[t + ((c + 1) % 3)], k = a < b ? a * nSrc + b : b * nSrc + a;
    count.set(k, (count.get(k) || 0) + 1);
  }
  const out = new Set();
  for (const [k, c] of count) if (c === 1) { out.add(Math.floor(k / nSrc)); out.add(k % nSrc); }
  return Uint32Array.from([...out].sort((x, y) => x - y));
}

export function createSurfacePane(canvas, opts = {}) {
  const O = { ...DEFAULTS, ...opts, reach: { ...DEFAULTS.reach, ...(opts.reach || {}) } };
  const look = { ...LOOK, ...(opts.look || {}) };
  const labelLayer = O.labelLayer || null;

  // ---- the field hook of the renderer ----
  let fd = null, fdLook = null, locs = null, flatLoc = null;
  const field = {
    glsl: FIELD_TEXT,
    init(gl, prog) { locs = kfLocations(gl, prog); flatLoc = gl.getUniformLocation(prog, 'uFieldFlat'); },
    apply(gl) {
      if (!fd || !locs || !shown.y) return false;
      // unit 1: unit 0 is the renderer's own. px 1: the thin lines of Contours and Glass are hairlines of one to one and
      // a half device px, as the Pattern pane's field layer draws them (one width in both panes; integrator, Sun 29 Nov
      // 2026: in css px they came out twice as heavy on the solid as in the pattern)
      kfBind(gl, locs, fd, fdLook, 1, { px: 1 });
      gl.uniform1i(flatLoc, fd.kind === 'E' ? 1 : 0);
      return true;
    },
  };
  // (opts.renderer: another factory with createRenderer's signature, for the tests' spy; the page never passes one)
  const R = (typeof O.renderer === 'function' ? O.renderer : createRenderer)(canvas, { labelLayer, fast: !!O.fast, field, maxDpr: O.maxDpr, antialias: O.antialias });
  R.setStyle({ front: O.front, back: O.back, opacity: O.opacity, ghost: O.tint, ghostMix: O.tintMix });
  R.setView(O.view);

  // ---- the mesh, split for the renderer ----
  let nSrc = 0, nR = 0;
  let src = new Uint32Array(0), pil = new Uint8Array(0), P = new Float32Array(0), Y = new Float32Array(0), yOf = new Uint32Array(0), idxR = new Uint32Array(0);
  let lastPos = null;
  const off = [[0, 0, 0], [0, 0, 0]];
  let srcTri = new Uint32Array(0), nrm = new Float32Array(0), frameR = 1;   // for the paper's thickness (puff)
  let border = new Uint32Array(0), welded = new Uint8Array(0);              // the source vertices on a face's border
  let Q = null;                                    // the turn the solid is shown with (row-major 9), or null: as the model has it
  let Qs = null;                                   // ... and the shift taken off before it (shown = Q (x - Qs)); null: none
  let hold = false;                                // showFrame: curves and marks are laid once, at its end

  function setMesh({ positions, triangles, pillow = null, y = null }) {
    nSrc = (positions.length / 3) | 0;
    const sp = splitMesh(nSrc, triangles, pillow, y, O.sides === 'paper');
    src = sp.src; pil = sp.pil; yOf = sp.yOf; idxR = sp.idx; nR = src.length;
    P = new Float32Array(3 * nR);
    Y = y ? new Float32Array(3 * nR) : new Float32Array(0);
    srcTri = Uint32Array.from(triangles); nrm = new Float32Array(3 * nSrc);
    border = borderOf(triangles, nSrc); welded = new Uint8Array(nSrc);
    scatter(positions);
    if (y) gatherY(y);
    R.setSurface({ positions: P, indices: idxR, tint: O.sides === 'paper' ? undefined : pil, y: y ? Y : undefined });
    place();
    return { vertices: nR, triangles: (triangles.length / 3) | 0, split: nR - nSrc };
  }
  /** The y of every render vertex, from the corners' y; false if two corners of one render vertex now disagree. */
  function gatherY(y) {
    for (let k = 0; k < nR; k++) { const o = 3 * yOf[k]; Y[3 * k] = y[o]; Y[3 * k + 1] = y[o + 1]; Y[3 * k + 2] = y[o + 2]; }
    for (let i = 0; i < idxR.length; i++) {
      const k = idxR[i], o = 3 * i;
      if (Math.abs(Y[3 * k] - y[o]) + Math.abs(Y[3 * k + 1] - y[o + 1]) + Math.abs(Y[3 * k + 2] - y[o + 2]) > 1e-6 * (1 + Math.abs(y[o + 2]))) return false;
    }
    return true;
  }
  /** The mesh's outward unit normal at every source vertex (triangles are counter-clockwise seen from outside), times the paper's thickness. */
  function thicken(positions) {
    const eps = O.puff > 0 ? O.puff * frameR : 0;
    if (!(eps > 0)) { if (nrm.length) nrm.fill(0); return; }
    nrm.fill(0);
    for (let t = 0; t + 2 < srcTri.length; t += 3) {
      const a = 3 * srcTri[t], b = 3 * srcTri[t + 1], c = 3 * srcTri[t + 2];
      const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
      const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      nrm[a] += nx; nrm[a + 1] += ny; nrm[a + 2] += nz; nrm[b] += nx; nrm[b + 1] += ny; nrm[b + 2] += nz; nrm[c] += nx; nrm[c + 1] += ny; nrm[c + 2] += nz;
    }
    weld(positions);
    for (let v = 0; v + 2 < nrm.length; v += 3) {
      const l = Math.hypot(nrm[v], nrm[v + 1], nrm[v + 2]), k = l > 1e-20 ? eps / l : 0;
      nrm[v] *= k; nrm[v + 1] *= k; nrm[v + 2] *= k;
    }
  }
  /**
   * The copies of one point of the solid (a seal's vertex lies on two faces, a cone point on three; the faces share no
   * vertex) take ONE puff direction, the sum of their faces' normals: pushed apart along their own normals the two
   * faces of a seal would open a crack along it (measured: a pale line 3 device px wide at zoom 3.2, the far side's
   * tone seen through it). Border vertices only, matched by position each frame (sort + sweep, about 400 of them).
   */
  function weld(positions) {
    const n = border.length;
    if (n < 2) return;
    const ord = Array.from(border).sort((a, b) => positions[3 * a] - positions[3 * b]);
    const tol = 1e-6 * (frameR || 1);
    welded.fill(0);
    const group = [];
    for (let i = 0; i < n; i++) {
      const a = ord[i];
      if (welded[a]) continue;
      const ax = positions[3 * a], ay = positions[3 * a + 1], az = positions[3 * a + 2];
      group.length = 0; group.push(a);
      for (let j = i + 1; j < n && positions[3 * ord[j]] - ax <= tol; j++) {
        const b = ord[j];
        if (!welded[b] && Math.abs(positions[3 * b + 1] - ay) <= tol && Math.abs(positions[3 * b + 2] - az) <= tol) group.push(b);
      }
      if (group.length < 2) continue;
      let sx = 0, sy = 0, sz = 0;
      for (const v of group) { sx += nrm[3 * v]; sy += nrm[3 * v + 1]; sz += nrm[3 * v + 2]; }
      for (const v of group) { nrm[3 * v] = sx; nrm[3 * v + 1] = sy; nrm[3 * v + 2] = sz; welded[v] = 1; }
    }
  }
  function scatter(positions) {
    lastPos = positions;
    thicken(positions);
    const o0 = off[0], o1 = off[1], m = Q;
    for (let k = 0, q = 0; k < nR; k++, q += 3) {
      const s = 3 * src[k], o = pil[k] ? o1 : o0;
      const x = positions[s] + o[0] + nrm[s], y = positions[s + 1] + o[1] + nrm[s + 1], z = positions[s + 2] + o[2] + nrm[s + 2];
      if (m) {
        const a = Qs ? x - Qs[0] : x, b = Qs ? y - Qs[1] : y, c = Qs ? z - Qs[2] : z;
        P[q] = m[0] * a + m[1] * b + m[2] * c; P[q + 1] = m[3] * a + m[4] * b + m[5] * c; P[q + 2] = m[6] * a + m[7] * b + m[8] * c;
      } else { P[q] = x; P[q + 1] = y; P[q + 2] = z; }
    }
  }
  /** The same topology, new positions (and, with y, new field points): every frame of a drag. */
  function setPositions(positions, y = null) {
    if (!nR || positions.length < 3 * nSrc) return;
    scatter(positions);
    if (y && Y.length === 3 * nR) {
      if (!gatherY(y)) return setMesh({ positions, triangles: srcTri, pillow: null, y });   // the corners of a vertex parted: split anew
      R.updatePositions(P, Y);
    } else R.updatePositions(P);
    place();
  }
  function setOffsets(o) {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) off[i][j] = o && o[i] ? +o[i][j] || 0 : 0;
    if (lastPos && nR) { scatter(lastPos); R.updatePositions(P); place(); }
  }
  /** Where source vertex v is, as pillow p has it (p undefined: wherever it is, unshifted). */
  function vertexPoint(v, p, out, o) {
    const s = 3 * v, d = p === 0 || p === 1 ? off[p] : null;
    out[o] = lastPos[s] + (d ? d[0] : 0) + nrm[s]; out[o + 1] = lastPos[s + 1] + (d ? d[1] : 0) + nrm[s + 1]; out[o + 2] = lastPos[s + 2] + (d ? d[2] : 0) + nrm[s + 2];
    if (Q) turned(out, o);
  }
  function turned(a, o) {
    const x = Qs ? a[o] - Qs[0] : a[o], y = Qs ? a[o + 1] - Qs[1] : a[o + 1], z = Qs ? a[o + 2] - Qs[2] : a[o + 2];
    a[o] = Q[0] * x + Q[1] * y + Q[2] * z; a[o + 1] = Q[3] * x + Q[4] * y + Q[5] * z; a[o + 2] = Q[6] * x + Q[7] * y + Q[8] * z;
  }

  // ---- the field ----
  /** The field's data and look. fd must be the data of the state the mesh shown was made for (sm.state). */
  function setField(data, lk) {
    fd = data || null; fdLook = lk || null;
    // the far side, seen through the front at 1 - opacity: one flat tone, the paper's, a little darker
    let paper = null;
    try { paper = fd && lk ? paperOf(lk) : null; } catch (err) { paper = null; }
    R.setStyle({ fieldBack: O.fieldBack || (typeof paper === 'string' && /^#[0-9a-f]{6}$/i.test(paper) ? darker(paper) : null) });
  }
  const darker = (hex) => [1, 3, 5].map((i) => 0.82 * (parseInt(hex.slice(i, i + 2), 16) / 255));
  /** The paper's colour where no field lies on it: [r, g, b] in 0..1; null: the pane's own. */
  function setPaper(rgb) { R.setStyle({ front: rgb || O.front }); }

  // ---- curves and marks: kept as given, laid on the current positions by place() ----
  let curves = [], marks = [], laid = [], labelLooks = [];
  // The thin loops (each partition's loop across the solid's faces, id 'loop') follow the page's "Partition lines"
  // box, as the Pattern pane's lines do: off until it is ticked (polish round, Sun 29 Nov 2026: "visualizing centers is
  // sufficient"). The solid's six edges (its creases, in the partitions' colours) and the labels always stay.
  let loopsOn = O.loops === true;
  function setCurves(list) { curves = (list || []).filter(Boolean); place(); }
  /** The loops on (true) or off; drawn at once when they change. */
  function setLoops(on) { const v = !!on; if (v === loopsOn) return false; loopsOn = v; place(); render(); return true; }
  function setMarks(list) { marks = (list || []).filter(Boolean); place(); }
  function place() {
    if (hold) return;
    if (!lastPos && (curves.some((c) => c.chain) || marks.some((k) => k.vertex != null))) return;
    const lines = [];
    laid = [];
    for (const c of curves) {
      if (c.id === 'loop' && !loopsOn) continue;
      let pts = c.points;
      if (c.chain) { pts = new Float32Array(3 * c.chain.length); for (let i = 0; i < c.chain.length; i++) vertexPoint(c.chain[i], c.pillow, pts, 3 * i); }
      else if (pts && Q) { pts = Float32Array.from(pts); for (let i = 0; i + 2 < pts.length; i += 3) turned(pts, i); }
      if (!pts || pts.length < 3) continue;
      lines.push({ points: pts, color: c.color, width: c.width == null ? 3.6 : c.width, alpha: c.alpha == null ? 1 : c.alpha, xray: c.xray == null ? 0.3 : c.xray, loop: !!c.closed, dashed: !!c.dashed });
      if (c.pick) laid.push({ kind: 'curve', id: c.id, pts, closed: !!c.closed });
    }
    const ms = [], tmp = [0, 0, 0];
    labelLooks = [];
    for (const k of marks) {
      let p = k.p;
      if (k.vertex != null) { vertexPoint(k.vertex, k.pillow, tmp, 0); p = tmp.slice(); }
      else if (p && Q) { p = [p[0], p[1], p[2]]; turned(p, 0); }
      if (!p) continue;
      ms.push({ p, color: k.color, size: k.size == null ? 10 : k.size, shape: k.shape || 'dot', label: k.label, xray: k.xray == null ? 0.45 : k.xray });
      if (k.label != null && k.label !== '') labelLooks.push(k.labelColor || '');
      if (k.pick) laid.push({ kind: 'mark', id: k.id, p });
    }
    R.setLines(lines);
    R.setMarkers(ms);
  }
  /** Where a mark is on the screen now, turn and all: [css x, css y, in front of the eye] in the canvas, or null. */
  function markAt(id) {
    const k = marks.find((m) => m.id === id);
    if (!k) return null;
    let p = k.p ? [k.p[0], k.p[1], k.p[2]] : null;
    if (k.vertex != null) { if (!lastPos) return null; p = [0, 0, 0]; vertexPoint(k.vertex, k.pillow, p, 0); } else if (p && Q) turned(p, 0);
    return p ? R.project(p) : null;
  }
  /** A label takes its mark's colour: the renderer writes them all in ink, one span a labelled mark, in the marks' order. */
  function styleLabels() {
    if (!labelLayer) return;
    const els = labelLayer.querySelectorAll('.r3d-label');
    for (let i = 0; i < els.length; i++) { const c = labelLooks[i] || ''; if (els[i].style.color !== c) els[i].style.color = c; }
  }
  function render() { R.render(); styleLabels(); }

  // ---- a frame of the surface model, whole ----
  const shown = { version: undefined, cornersVersion: undefined, y: false, frameKey: '', frameR: 0 };
  function showFrame(f, o = {}) {
    if (!f || !f.positions || !f.triangles) return null;
    const same = shown.version !== undefined && shown.version === f.version;
    let y = o.y === undefined ? f.corners || null : o.y;
    if (y && y.length !== 3 * f.triangles.length) y = null;            // not this mesh's points: no field rather than a wrong one
    const fresh = !same || !!y !== shown.y;
    let info = null;
    if (f.frame && f.frame.radius > 0) frameR = f.frame.radius;      // (before the mesh is laid: the paper's thickness goes by it)
    hold = true;
    try {
      if (fresh) info = setMesh({ positions: f.positions, triangles: f.triangles, pillow: f.pillow || null, y });
      else setPositions(f.positions, y);
      shown.version = f.version; shown.cornersVersion = f.cornersVersion; shown.y = !!y;
      curves = (f.curves || []).filter((c) => c && (c.chain || c.points)).map((c) => {
        const color = look.parts[c.part] || INK, st = c.id === 'loop' ? look.loop : look.seal;
        return { color, ...st, ...c, alpha: (c.alpha ?? st.alpha ?? 1) * (c.fade ?? 1) };
      });
      const labels = o.labels, orders = o.orders || f.orders;
      marks = (f.marks || []).filter(Boolean).map((k) => {
        let label = k.label;
        if (label == null) label = typeof labels === 'function' ? labels(k) : labels && labels[k.id] != null ? labels[k.id] : orders && orders[k.feature] != null ? String(k.id) + orders[k.feature] : k.id;
        return { ...look.mark, ...k, label };
      });
    } finally { hold = false; }
    place();
    if (f.frame && f.frame.center) {
      const key = [f.frame.center[0], f.frame.center[1], f.frame.center[2], f.frame.radius].join(',');
      // (a small change of the radius, the model's continuous clamp under a slider, is taken at once, so that a frame is
      // a function of the state and the view; a large one, another orbifold, is eased by the renderer as on pillows)
      const small = shown.frameR > 0 && Math.abs(f.frame.radius - shown.frameR) < 0.1 * shown.frameR;
      if (key !== shown.frameKey) { R.setFrame({ center: Array.from(f.frame.center), radius: f.frame.radius }, o.immediate == null ? shown.frameKey === '' || small : !!o.immediate); shown.frameKey = key; shown.frameR = f.frame.radius; }
    }
    if (o.render !== false) render();
    return { fresh, ...(info || {}) };
  }

  // ---- the turn after a reset: the solid shown turned by a rotation that eases to none ----
  let turnRaf = 0;
  function relay() { if (lastPos && nR) { scatter(lastPos); R.updatePositions(P); } place(); render(); }
  function stopTurn() { if (turnRaf) { cancelAnimationFrame(turnRaf); turnRaf = 0; } }
  function turn(rotation, seconds = 0.5, o = {}) {
    stopTurn();
    const rest = () => { if (Q || Qs) { Q = null; Qs = null; relay(); } return false; };
    let M = to9(rotation);
    if (!M || M.some((x) => !Number.isFinite(x))) return rest();
    if (o.inverse) M = [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
    const sh = o.shift && o.shift.length === 3 && o.shift.every((x) => Number.isFinite(+x)) ? [+o.shift[0], +o.shift[1], +o.shift[2]] : null;
    const { axis, angle } = axisAngle(M), far = sh ? Math.hypot(sh[0], sh[1], sh[2]) : 0;
    if ((!(angle > 1e-6) && !(far > 1e-9)) || !(seconds > 0) || R.reducedMotion) return rest();
    const t0 = performance.now();
    const at = (e) => { Q = rotationOf(axis, angle * (1 - e)); Qs = sh ? [sh[0] * (1 - e), sh[1] * (1 - e), sh[2] * (1 - e)] : null; };
    at(0); relay();                                // now, in this task: no frame shows the new pose unturned
    const step = (now) => {
      const u = Math.min(1, Math.max(0, (now - t0) / (1000 * seconds))), e = u * u * (3 - 2 * u);
      if (u < 1) at(e); else { Q = null; Qs = null; }
      turnRaf = u < 1 ? requestAnimationFrame(step) : 0;
      relay();
    };
    turnRaf = requestAnimationFrame(step);
    return true;
  }

  // ---- picking: the nearest mark within reach, else the nearest curve within reach (screen distance, css px) ----
  function pickAt(x, y, pointerType = 'mouse') {
    const extra = pointerType === 'mouse' ? 0 : O.reach.finger;
    let best = null, bd = O.reach.mark + extra;
    for (const it of laid) {
      if (it.kind !== 'mark') continue;
      const q = R.project(it.p), d = Math.hypot(q[0] - x, q[1] - y);
      if (d < bd) { bd = d; best = { kind: 'mark', id: it.id, distance: d }; }
    }
    if (best) return best;
    bd = O.reach.curve + extra;
    for (const it of laid) {
      if (it.kind !== 'curve') continue;
      const pts = it.pts, k = (pts.length / 3) | 0, n = it.closed ? k : k - 1;
      let a = R.project([pts[0], pts[1], pts[2]]);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % k, b = R.project([pts[3 * j], pts[3 * j + 1], pts[3 * j + 2]]);
        const ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey;
        const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / l2)) : 0;
        const d = Math.hypot(a[0] + u * ex - x, a[1] + u * ey - y);
        if (d < bd) { bd = d; best = { kind: 'curve', id: it.id, distance: d, at: (i + u) / n }; }
        a = b;
      }
    }
    return best;
  }
  // ---- home: the pane's own view (pillows': the renderer's own reset goes to az 0 / el 55, not this pane's) ----
  let homeRaf = 0;
  const stopHome = () => { if (homeRaf) { cancelAnimationFrame(homeRaf); homeRaf = 0; } };
  function goHome() {
    stopHome(); stopWheel();
    const h = O.view;
    if (R.reducedMotion) { R.setView({ az: h.az, el: h.el, zoom: h.zoom || 1 }); render(); return; }
    const v0 = R.getView();
    R.setView({ az: v0.az, el: v0.el });
    let dAz = h.az - v0.az; dAz -= 360 * Math.round(dAz / 360);
    const z0 = v0.zoom, z1 = h.zoom || 1, t0 = performance.now();
    const step = (now) => {
      const u = Math.min(1, (now - t0) / 350), e = u * u * (3 - 2 * u);
      R.setView({ az: v0.az + dAz * e, el: v0.el + (h.el - v0.el) * e, zoom: z0 * Math.pow(z1 / z0, e) });
      render();
      homeRaf = u < 1 ? requestAnimationFrame(step) : 0;
    };
    homeRaf = requestAnimationFrame(step);
  }

  const pickers = new Set();
  let down = null, pointers = 0, lastTap = null;
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function onDown(e) {
    pointers++;
    stopHome(); stopWheel();
    latched = false; until = 0;
    if (e.pointerType === 'mouse' && e.button !== 0) { down = null; return; }
    down = pointers === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false, view: R.getView() } : null;
    if (pointers > 1) lastTap = null;
  }
  function onMove(e) {
    if (down && down.id === e.pointerId) { if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > (e.pointerType === 'mouse' ? 4 : 10)) down.moved = true; return; }
    if (e.pointerType === 'mouse' && !e.buttons) { const [x, y] = local(e); canvas.style.cursor = pickAt(x, y, 'mouse') ? 'pointer' : 'grab'; }
  }
  function onUp(e) {
    pointers = Math.max(0, pointers - 1);
    const d = down;
    if (!d || d.id !== e.pointerId) return;
    down = null;
    const now = performance.now();
    if (e.type !== 'pointerup' || d.moved || now - d.t > 600) { lastTap = null; return; }
    const quick = now - d.t < 320, second = quick && lastTap && now - lastTap.t < 380 && Math.hypot(d.x - lastTap.x, d.y - lastTap.y) < 36;
    lastTap = quick && !second ? { t: now, x: d.x, y: d.y } : null;
    if (second) R.setView({ az: d.view.az, el: d.view.el, zoom: d.view.zoom });
    const [x, y] = local(e), hit = pickAt(x, y, e.pointerType);
    if (hit) {
      if (second) render();
      for (const cb of pickers) { try { cb({ ...hit, x, y, pointerType: e.pointerType }); } catch (err) { console.error(err); } }
    } else if (second) goHome();
  }
  function onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Home' || e.key === '0') goHome();
  }
  // ---- the wheel (pillows': a wheel without ctrl turns the view; a wheel that was scrolling the page stays the page's) ----
  const host = canvas.parentElement, HOLD = 450;
  let latched = false, until = 0, lastX = NaN, lastY = NaN, scrollX = NaN, scrollY = NaN;
  const markScroll = () => { latched = true; until = performance.now() + HOLD; scrollX = lastX; scrollY = lastY; };
  const onDocWheel = (e) => { if (e.target !== canvas) markScroll(); };
  const onDocMove = (e) => {
    const moved = !Number.isFinite(scrollX) || Math.hypot(e.clientX - scrollX, e.clientY - scrollY) > 6;
    lastX = e.clientX; lastY = e.clientY;
    if (latched && moved && performance.now() > until && e.target === canvas) latched = false;
  };
  function onWheel(e) {
    if (e.target !== canvas || e.ctrlKey) return;
    if (!e.cancelable) { markScroll(); e.stopPropagation(); return; }
    if (latched) { until = performance.now() + HOLD; e.stopPropagation(); return; }
    if (O.wheel !== 'turn') return;
    e.preventDefault(); e.stopPropagation();
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 30; dy *= 30; } else if (e.deltaMode === 2) { dx *= 300; dy *= 300; }
    dx = Math.max(-240, Math.min(240, dx)); dy = Math.max(-240, Math.min(240, dy));
    if ((!dx && !dy) || down) return;
    stopHome();
    const b = canvas.getBoundingClientRect();
    const k = (Math.min(0.011, Math.max(0.0045, Math.PI / (0.85 * Math.max(1, Math.min(b.width, b.height))))) * 180) / Math.PI;
    // the turn a wheel asks for is eased in, as the Pattern pane eases its wheel (two-features' two-stage smoother,
    // tau 30 ms, at the screen's own rate): a mouse's notch (deltaY 100) turned the solid 24 degrees in one frame
    // (round 2, verify/rejumps-1 F); a trackpad's small deltas come out as they did, a frame or two later
    wRemAz += dx * k; wRemEl -= dy * k;
    if (R.reducedMotion) { stepWheelAll(); return; }
    if (!wRaf && typeof requestAnimationFrame === 'function') wRaf = requestAnimationFrame(stepWheel);
    else if (!wRaf) stepWheelAll();
  }
  // ---- the wheel's glide: what is left of the asked turn (rem) feeds a lead, the lead feeds the view (two-features'
  // stepWheel); the elevation stays within [-90, 90] as before
  const WHEEL_TAU = 30, WHEEL_EPS = 1e-3;               // ms; degrees
  let wRemAz = 0, wRemEl = 0, wLeadAz = 0, wLeadEl = 0, wPrev = 0, wRaf = 0;
  function turnBy(dAz, dEl) {
    if (!dAz && !dEl) return;
    const v = R.getView();
    R.setView({ az: v.az + dAz, el: Math.max(-90, Math.min(90, v.el + dEl)) });
    render();
  }
  function stepWheelAll() {
    const a = wRemAz + wLeadAz, e = wRemEl + wLeadEl;
    wRemAz = wRemEl = wLeadAz = wLeadEl = 0; wPrev = 0;
    turnBy(a, e);
  }
  function stepWheel(now) {
    wRaf = 0;
    const dt = wPrev ? Math.min(40, Math.max(2, now - wPrev)) : 1000 / 120;
    wPrev = now;
    const a = 1 - Math.exp(-dt / WHEEL_TAU);
    const mAz = wRemAz * a, mEl = wRemEl * a;
    wRemAz -= mAz; wRemEl -= mEl; wLeadAz += mAz; wLeadEl += mEl;
    const sAz = wLeadAz * a, sEl = wLeadEl * a;
    wLeadAz -= sAz; wLeadEl -= sEl;
    if (Math.hypot(wRemAz, wRemEl) + Math.hypot(wLeadAz, wLeadEl) < WHEEL_EPS) { wRemAz += sAz; wRemEl += sEl; stepWheelAll(); return; }
    turnBy(sAz, sEl);
    wRaf = requestAnimationFrame(stepWheel);
  }
  /** A press, a drag or the reset stops the wheel's glide where it is (what is left of it is dropped). */
  function stopWheel() {
    if (wRaf) { cancelAnimationFrame(wRaf); wRaf = 0; }
    wRemAz = wRemEl = wLeadAz = wLeadEl = 0; wPrev = 0;
  }
  const turning = !!host;
  if (turning) {
    host.addEventListener('wheel', onWheel, { capture: true, passive: false });
    window.addEventListener('scroll', markScroll, { passive: true });
    document.addEventListener('wheel', onDocWheel, { capture: true, passive: true });
    document.addEventListener('pointermove', onDocMove, { capture: true, passive: true });
  }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('keydown', onKey);

  function destroy() {
    stopHome(); stopTurn(); stopWheel();
    if (turning) {
      host.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('scroll', markScroll);
      document.removeEventListener('wheel', onDocWheel, { capture: true });
      document.removeEventListener('pointermove', onDocMove, { capture: true });
    }
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('keydown', onKey);
    pickers.clear();
    R.dispose();
  }

  return {
    ok: R.ok, R,
    setMesh, setPositions, setOffsets, setField, setPaper, setCurves, setMarks, setLoops, render,
    showFrame, turn, markAt,
    get loops() { return loopsOn; },
    get turning() { return !!turnRaf; },
    get charted() { return !!(shown.y && fd); },  // the frame shown carries a field
    get field() { return { fd, look: fdLook }; },
    debug(mode = 0) { R.setStyle({ fieldRaw: [1, 2, 3, 4].includes(mode) ? mode : 0 }); },
    setFrame: (f, immediate) => { if (f && f.radius > 0) frameR = f.radius; return R.setFrame(f, immediate); },
    setView: (v) => { stopWheel(); return R.setView(v); },
    getView: () => R.getView(),
    resetView: goHome,
    onPick(cb) { pickers.add(cb); return () => pickers.delete(cb); },
    onView: (cb) => R.onChange(cb),
    pickAt,
    resize: () => R.resize(),
    destroy,
  };
}
