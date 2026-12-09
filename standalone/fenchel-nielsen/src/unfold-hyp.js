// unfold-hyp.js — Unfold for hyperbolic surfaces: a pillow of the hyperbolic plane opened into its tile, and the tile
// into its pattern in the Poincaré disc. The Folding: hyperbolic's journey, in the Surface's own box.
//
// His note, Tue 8 Dec 2026, 13:54, typed in the session: "can you follow along with a kind suggestion we had
// [in] a meeting today and get unfolding animations? Get the unfolding for the hyperbolic surfaces, so follow what
// I've done with folding and also get some of the hyperbolic surfaces in the mix and get the similar unfolding
// functionality implemented for them." (The suggestion, in the symmetry meeting of that day, was Chaim's: the
// unfolding of a flat surface makes sense for a hyperbolic one too, as an envelope of two hyperbolic pieces.)
//
// What unfold.js is to The Folding (standalone/the-folding/src), this is to The Folding: hyperbolic
// (standalone/the-folding/hyperbolic/src): nothing of the motion is made here. The tile, its mesh, its fold in
// hyperbolic space, its print and the copies that make the pattern are that page's own modules, bundled in. A scene
// made here has the shape of unfold.js's (the same fields, by the same names), so the view (unfoldview.js) and most
// of unfold.js play it as they play a flat one: the first leg from the page's figure, the page's look, the layout of
// the scrubber, the eye. unfold.js hands the rest over at its doors: mapUnfold, tilingOf, mapTiling, tilingLines,
// wordsAt, frameOverPattern. (This file imports nothing of unfold.js: unfold.js imports this one.)
//
// Which surfaces: those that are a kaleidoscope's cell doubled (the-folding/hyperbolic/src/orbifolds.js, defFor):
//   a sphere with cone points            237, 2223, 3333, 22222 …     every side of the cell glued: a pillow
//   a kaleidoscope                       ∗237, ∗2223, ∗3333 …         no side glued: the tile is the surface
//   cone points inside one mirror        3∗4, 23∗, 2∗23, 33∗22 …      where the mirror's corners lie evenly about a line
// with no cusp, no handle, no cross-cap, no funnel, and a cell that does not reach too far (RHO_MOST there).
// (A closed surface with handles, since Wed 9 Dec 2026: unfold-handle.js makes its scene and maps it, with keys of
// its own, 'h:o2', 'h:oo'; this file hands over to it and plays its pattern as it plays the others'.)
// The shape is the roundest the angles allow (the cell's sides touch one circle), not the shape the Length and Twist
// cards have set: as on a flat surface, Unfold shows the surface's kind.
//
// Pure: no DOM, no WebGL (test/unfold-hyp.test.js runs it in node).
//
//   hypUnfoldKey(sig)             the key of a surface by its signature (model.js, sigOf): 'h:2.3.7', 'h:3*4',
//                                 'h:*2.3.7'; null for a surface this cannot unfold
//   canUnfoldHyp(key)             is the key one of them?
//   buildUnfoldHyp(key)        -> a scene (unfold.js's shape, with `hyp` set), not yet mapped; null if it cannot be made
//   mapUnfoldHyp(scene, t)        t = 1 the surface, 0 the flat tile
//   tilingOfHyp(scene), mapTilingHyp(scene, u), tilingLinesHyp(scene, u, k, look)
//   wordsAtHyp(scene, st)
//   frameOverPatternHyp(scene, place, pad, u, frameIn)   the eye over the pattern (frameIn: unfold.js's own)

import { defFor, buildOrbifold } from '../../the-folding/hyperbolic/src/orbifolds.js';
import { buildDomain, tilePoints } from '../../the-folding/hyperbolic/src/domain.js';
import { buildMesh } from '../../the-folding/hyperbolic/src/mesh.js';
import { createFold } from '../../the-folding/hyperbolic/src/fold.js';
import { buildPlan, buildTiling, mapTiling, planCaption, START_S } from '../../the-folding/hyperbolic/src/tiling.js';
import { bakePrint } from '../../the-folding/hyperbolic/src/print.js';
import { classColor, hexToRgb, CREASE_COLOR } from '../../the-folding/src/palette.js';
import { handleUnfoldKey, canUnfoldHandle, buildUnfoldHandle } from './unfold-handle.js';

const clamp01 = (v) => { const x = Number(v); return x > 0 ? (x < 1 ? x : 1) : 0; };
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Mesh density of the tile that folds (The Folding: hyperbolic's DENSITY). */
export const DENSITY = 22;
/** The print's texture, texels a side: a large tile's square takes in most of the disc, and is baked finer. */
export const PRINT_SIZE = Object.freeze({ small: 512, large: 1024 });
// (as unfold.js draws, by the same numbers: its WIDTHS, its x-ray shares, its fades; and the rim of the Poincaré
// disc, which only this has)
const WIDTHS = Object.freeze({ edge: 4.5, crease: 1.6, copy: 1.1, copyMoving: 2.6, copyMirror: 2.2, rim: 1.3 });
const EDGE_XRAY = 0.42, KALEIDO_EDGE_XRAY = 0.85, CREASE_GONE = 0.07;
const CREASE_RGB = hexToRgb(CREASE_COLOR), COPY_RGB = hexToRgb('#8a8a93');
const RIM = (() => { const n = 240, p = new Float32Array(3 * (n + 1)); for (let i = 0; i <= n; i++) { const a = (2 * Math.PI * i) / n; p[3 * i] = Math.cos(a); p[3 * i + 1] = Math.sin(a); } return p; })();

// ---- the key ---------------------------------------------------------------------------------------------------------
const KEY = /^h:((?:\d+(?:\.\d+)*)?)(?:\*((?:\d+(?:\.\d+)*)?))?$/;
const listOf = (s) => (s ? s.split('.').map(Number) : []);
function partsOf(key) {
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  if (!m) return null;
  return { cones: listOf(m[1]), corners: m[2] === undefined ? null : listOf(m[2]) };
}
const defs = new Map();
function defOf(key) {
  if (defs.has(key)) return defs.get(key);
  const parts = partsOf(key);
  let def = null;
  try { def = parts ? defFor(parts) : null; } catch { def = null; }
  defs.set(key, def);
  return def;
}
/**
 * The key of the surface with the signature `sig` (model.js, sigOf: { orders, handles, mirrors, cross, funnels }),
 * or null: a cross-cap, a funnel, a cusp (an order that is not a number), two mirrors, or a surface that is not a
 * kaleidoscope's cell doubled. A surface with handles has the key unfold-handle.js gives it, or none.
 */
export function hypUnfoldKey(sig) {
  // (a surface with handles: unfold-handle.js, which has its own keys, 'h:o2', 'h:oo')
  if (sig && sig.handles) return handleUnfoldKey(sig);
  if (!sig || sig.bad || sig.cross || sig.funnels || sig.trivial) return null;
  const whole = (list) => Array.isArray(list) && list.every((x) => Number.isInteger(x) && x >= 2);
  const orders = sig.orders || [], mirrors = sig.mirrors || [];
  if (!whole(orders) || mirrors.length > 1 || (mirrors.length && !whole(mirrors[0]))) return null;
  const key = 'h:' + orders.join('.') + (mirrors.length ? '*' + mirrors[0].join('.') : '');
  return defOf(key) ? key : null;
}
export const canUnfoldHyp = (key) => typeof key === 'string' && key.charCodeAt(0) === 104 && key.charCodeAt(1) === 58 && (!!defOf(key) || canUnfoldHandle(key));

// ---- the scene -------------------------------------------------------------------------------------------------------
function frameOf(pos, n, size) {
  if (!n) return null;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let k = 0; k < 3 * n; k += 3) {
    const px = pos[k], py = pos[k + 1], pz = pos[k + 2];
    if (px < x0) x0 = px; if (px > x1) x1 = px;
    if (py < y0) y0 = py; if (py > y1) y1 = py;
    if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  let r2 = 0;
  for (let k = 0; k < 3 * n; k += 3) {
    const dx = pos[k] - cx, dy = pos[k + 1] - cy, dz = pos[k + 2] - cz, d = dx * dx + dy * dy + dz * dz;
    if (d > r2) r2 = d;
  }
  return { center: [cx, cy, cz], radius: Math.sqrt(r2) || size };
}

/**
 * Everything of a hyperbolic surface's unfolding that does not depend on the time, in the shape of unfold.js's scene:
 * the tile round the middle of the kaleidoscope's cell (the envelope: the cell and a flap over each glued side), its
 * mesh in pieces, its fold, its print, and the points of every line and mark with the piece each belongs to.
 * null where the key is not one of these surfaces, or the tile cannot be made. It is not mapped: unfold.js maps it.
 */
export function buildUnfoldHyp(key) {
  if (canUnfoldHandle(key)) return buildUnfoldHandle(key);
  const def = canUnfoldHyp(key) ? defOf(key) : null;
  if (!def) return null;
  let O, D, mesh, fold;
  try {
    O = buildOrbifold(def);
    D = buildDomain(O, O.seedOf(def.presets[0]));
    mesh = buildMesh(O, D, { density: DENSITY });
    fold = createFold(O, D, mesh);
  } catch { return null; }
  const K = O.K, n = mesh.n;
  // the seams' colours, as The Folding gives them: the zippers in their order take the palette's colours in theirs
  const seamCls = [...new Set(D.edges.filter((e) => e.kind !== 'mirror').map((e) => e.cls))].sort((a, b) => a - b);
  const seamOf = new Map(), x = [0, 0, 0];
  const edges = mesh.boundary.map((b) => {
    const k = b.X.length / 3, h = new Float64Array(k), mirror = b.kind === 'mirror', seam = mirror ? -1 : Math.max(0, seamCls.indexOf(b.cls));
    for (let i = 0; i < k; i++) { x[0] = b.X[3 * i]; x[1] = b.X[3 * i + 1]; x[2] = b.X[3 * i + 2]; h[i] = fold.heightOf(x, b.piece[i]); }
    seamOf.set(b.edge, seam);
    return { edge: b.edge, mirror, color: mirror ? null : hexToRgb(classColor(seam)), seam, X: b.X, cells: b.piece, h, out: new Float32Array(3 * k) };
  });
  const creases = mesh.creases.map((c) => ({ X: c.X, cell: c.b, out: new Float32Array(c.X.length) }));
  // The marked points. One class for each point of the ORBIFOLD: a corner of the cell is one point of it, but a
  // corner between two mirrors of a cell that has glued sides too is two, one on the front copy and one on the back
  // (they are swapped by the mirror line the glued sides lie on, which is no element of the group).
  const twoSided = (i) => { const a = O.glued[(i + K.k - 1) % K.k], b = O.glued[i]; return !a && !b && O.glued.some(Boolean); };
  const cones = tilePoints(D).map((c) => {
    const piece = mesh.pieceOf(c.p);
    let cls = c.vertex;
    if (twoSided(c.vertex)) { let par = 0; for (const s of K.fold(c.p).word) if (O.glued[s]) par ^= 1; if (par) cls += K.k; }
    return { q: c.p, cell: piece, h: fold.heightOf(c.p, piece), order: c.order, onMirror: c.kind === 'corner', label: c.label, cls, p: [0, 0, 0] };
  });
  let print = null;
  try {
    const flatR = Math.tanh((Math.acosh(Math.max(1, D.centre[2])) + D.radius) / 2);
    print = bakePrint(O, D, { size: flatR > 0.55 ? PRINT_SIZE.large : PRINT_SIZE.small });
    print.kind = 'shapes';                                  // (as the plane's prints name themselves: a print of shapes, by their distance)
  } catch { print = null; }
  const scene = {
    id: key,
    // (what unfold.js asks a group: how it folds, and the name of its shape)
    group: { id: key, fold: O.kaleidoscope ? 'disc' : 'hinge', shape: def.shape || '' },
    domain: D, fold: { still: fold.still, stops: fold.stops, duration: fold.still ? 0 : fold.duration },
    M: { tri: mesh.tri, xy: mesh.uv, cell: mesh.piece }, n, size: 1, print, printU: print, anchor: null, seamOf,
    pos: new Float32Array(3 * n), edges, creases, cuts: [], cutsFlat: [], cones,
    stops: fold.stops || [], duration: fold.still ? 0 : fold.duration,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
    hyp: { O, D, mesh, fold, def, flat: null },
  };
  // (the flat tile's frame: the measure of the labels' fades, and the frame the pattern's eye sets out from)
  mapUnfoldHyp(scene, 0);
  scene.hyp.flat = { center: scene.frame.center.slice(), radius: scene.frame.radius };
  scene.size = scene.frame.radius / 0.7;
  return scene;
}

/**
 * The scene at t (1 the surface, 0 the flat tile), in the Poincaré ball: fills scene.pos, every line's `out`, every
 * mark's `p` and scene.frame. The flat tile lies in the ball's middle disc, which is the Poincaré disc.
 */
export function mapUnfoldHyp(scene, t) {
  if (scene.hyp.map) return scene.hyp.map(scene, t);         // (a surface with handles: its own map)
  t = clamp01(t);
  const { fold } = scene.hyp, { pos, n } = scene, x = [0, 0, 0];
  fold.fill(t, pos);
  const pose = fold.poser(t);
  let bad = 0;
  for (let k = 0; k < 3 * n; k++) if (!Number.isFinite(pos[k])) { bad++; pos[k] = 0; }
  scene.frame = frameOf(pos, n, scene.size);
  const put = (X, i, piece, h, out, o) => {
    x[0] = X[3 * i]; x[1] = X[3 * i + 1]; x[2] = X[3 * i + 2];
    pose(x, piece, h, out, o);
    if (!Number.isFinite(out[o] + out[o + 1] + out[o + 2])) { bad++; out[o] = out[o + 1] = out[o + 2] = 0; }
  };
  for (const e of scene.edges) for (let i = 0, k = e.h.length; i < k; i++) put(e.X, i, e.cells[i], e.h[i], e.out, 3 * i);
  for (const c of scene.creases) for (let i = 0, k = c.X.length / 3; i < k; i++) put(c.X, i, c.cell, 0, c.out, 3 * i);
  for (const c of scene.cones) { pose(c.q, c.cell, c.h, c.p, 0); if (!Number.isFinite(c.p[0] + c.p[1] + c.p[2])) { bad++; c.p[0] = c.p[1] = c.p[2] = 0; } }
  scene.axis = [];
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

// ---- the pattern -----------------------------------------------------------------------------------------------------
/** The pattern of a scene, made at the first call: the plan of the tile's copies out to the rim of the disc, and their mesh. */
export function tilingOfHyp(scene) {
  if (scene.tiling) return scene.tiling;
  const { O, D, mesh, flat } = scene.hyp;
  const plan = buildPlan(O, D, scene.hyp.limits || {});
  const T = buildTiling(O, D, plan, { tileMesh: mesh, tileDisc: [flat.center[0], flat.center[1], flat.radius], meshOf: scene.hyp.meshOf });
  T.radius = flat.radius;                                   // (unfold.js, tilingMarkers: how far the eye has backed off, in tiles)
  T.copies = plan.copies; T.layers = plan.layers;           // (by the names the plane's pattern has them under: unfoldview.js, state)
  scene.tiling = T;
  return T;
}
/** The pattern at u (0 the tile alone, 1 every copy made); the tile's own lines and marks are the flat scene's. */
export function mapTilingHyp(scene, u) {
  const T = tilingOfHyp(scene);
  if (scene.t !== 0) mapUnfoldHyp(scene, 0);
  mapTiling(T, clamp01(u));
  return T;
}
/**
 * The pattern's lines, bottom to top: the rim of the Poincaré disc as the pattern nears it, the creases of the fold
 * to come (gone as the first copies are made), the outlines of the nearer copies (a seam thin and gray, in its
 * zipper's colour while a copy of the first layer is on its way; a mirror in the page's red; an outline fades as its
 * copy shrinks toward the rim), and last the tile's own bold edges. look: unfold.js's pageLook.
 */
export function tilingLinesHyp(scene, u, k = 1, look = {}) {
  const T = tilingOfHyp(scene), lines = [], thin = Math.max(k, 0.85), ink = look.ink || [0.1, 0.1, 0.12];
  const seamColour = (e) => (look.seams && e.seam >= 0 ? look.seams[e.seam % look.seams.length] : e.color);
  const fr = T.frame, rim = fr ? smooth((1.1 * fr.radius - (1 + Math.hypot(fr.center[0], fr.center[1]))) / 0.08 + 1) : 0;
  if (rim > 0.004) lines.push({ points: RIM, color: look.copy || COPY_RGB, width: WIDTHS.rim * thin, alpha: 0.8 * rim, xray: 0 });
  const ca = scene.fold.still ? 0 : 1 - smooth(u / CREASE_GONE);
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  const byEdge = new Map(scene.edges.map((e) => [e.edge, e]));
  for (const L of T.outlines) {
    if (!L.shown || L.kind === 'mirror') continue;
    const first = L.moving && L.first;
    if (!first && L.alpha <= 0.004) continue;
    const e = byEdge.get(L.edge);
    lines.push({ points: L.out, color: first && e ? seamColour(e) : look.copy || COPY_RGB, width: (first ? WIDTHS.copyMoving : WIDTHS.copy) * thin, alpha: first ? 1 : L.alpha, xray: L.under ? 0 : 0.25 });
  }
  // (a mirror far out is the mirror of a small copy: its line thins with it)
  for (const L of T.outlines) if (L.shown && L.kind === 'mirror' && L.alpha > 0.004) lines.push({ points: L.out, color: look.mirror || ink, width: WIDTHS.copyMirror * thin * (0.5 + 0.5 * L.alpha), alpha: L.alpha, xray: L.under ? 0 : 0.3 });
  const mx = scene.group.fold === 'disc' ? KALEIDO_EDGE_XRAY : EDGE_XRAY;
  for (const e of scene.edges) if (!e.mirror) lines.push({ points: e.out, color: seamColour(e), width: WIDTHS.edge * k, xray: EDGE_XRAY });
  for (const e of scene.edges) if (e.mirror) lines.push({ points: e.out, color: look.mirror || ink, width: WIDTHS.edge * k, xray: mx });
  return lines;
}

/** What is being done at the state { t, tile }: on the pattern's half, the motion that makes the copies now. */
export function wordsAtHyp(scene, st) {
  if (!scene || !st || st.t > 0) return '';
  if (st.tile > 1e-4 && st.tile < 1 - 1e-4) { const plan = tilingOfHyp(scene).plan; return planCaption(plan, clamp01(st.tile) * plan.T); }
  return '';
}

// ---- the eye over the pattern ----------------------------------------------------------------------------------------
// As unfold.js has it for the plane ("the eye over the pattern"): a function of the scrubber alone, along one line of
// nested spheres from the frame of the flat tile to the frame of the whole pattern, never forward of what has to be
// held, and never faster than a set pace. What has to be held here is the disc of the Poincaré picture that holds
// the copies made so far (tiling.js gives every copy its disc, and a copy on its way counts by how far it has come),
// so nothing of the mesh is measured.
/** unfold.js's EYE_PACE, EYE_STEPS and EYE_START. */
const EYE_PACE = 2.2, EYE_STEPS = 240, EYE_START = 0.015;

/** The disc of the paper that holds the pattern at u: [x, y, radius] (tiling.js, mapTiling's frame, without the mesh). */
export function patternDisc(T, u) {
  const plan = T.plan, copies = plan.copies, discs = T.discs, tau = clamp01(u) * plan.T, K = copies.length;
  const S = new Float32Array(K);
  for (let k = 0; k < K; k++) {
    const c = copies[k];
    let s = 1;
    if (k > 0) {
      if (tau <= c.t0) s = 0;
      else if (tau < c.t1) { s = smooth((tau - c.t0) / (c.t1 - c.t0)); if (!(s > START_S)) s = 0; }
    }
    S[k] = s;
  }
  const reach = (k, cx, cy) => { const d = discs[k]; return Math.hypot(d[0] - cx, d[1] - cy) + d[2]; };
  const most = (cx, cy) => {
    let m = 0;
    for (let k = 0; k < K; k++) {
      const s = S[k];
      if (!(s > 0)) continue;
      const c = copies[k], own = reach(k, cx, cy);
      m = Math.max(m, c.parent < 0 || s >= 1 ? own : (1 - s) * reach(c.parent, cx, cy) + s * own);
    }
    return m;
  };
  const ext = most(0, 0), e0 = reach(0, 0, 0), q = e0 < 1 ? clamp01((ext - e0) / (1 - e0)) : 1;
  const cx = discs[0][0] * (1 - q), cy = discs[0][1] * (1 - q);
  return [cx, cy, most(cx, cy)];
}

const eyes = new WeakMap();
/**
 * The eye's way over the pattern of a scene standing at `place`, with `pad` of room; made once for a place and a pad.
 * -> { F0: { c, r, home }, dc, dr, rho, g: Float32Array(EYE_STEPS + 1), k }
 *   frameIn   unfold.js's: (place, pos, n, k) -> the sphere, in the fold's coordinates, that holds the page's own
 *             frame of its figure and the points given
 */
export function eyeOverPatternHyp(scene, place, pad, frameIn) {
  const k = Math.max(1, pad), was = eyes.get(place);
  if (was && was.k === k && was.scene === scene) return was;
  const T = tilingOfHyp(scene);
  if (scene.t !== 0) mapUnfoldHyp(scene, 0);
  const F0 = frameIn(place, scene.pos, scene.n, k);
  // the pattern whole: the page's frame and the disc of the whole picture, as points of its rim
  const ring = (d, m = 48) => { const p = new Float32Array(3 * m); for (let i = 0; i < m; i++) { const a = (2 * Math.PI * i) / m; p[3 * i] = d[0] + d[2] * Math.cos(a); p[3 * i + 1] = d[1] + d[2] * Math.sin(a); } return p; };
  const last = ring(patternDisc(T, 1)), F1 = frameIn(place, last, last.length / 3, k);
  const dc = [F1.c[0] - F0.c[0], F1.c[1] - F0.c[1], F1.c[2] - F0.c[2]], dl = Math.hypot(dc[0], dc[1], dc[2]);
  const dr = Math.max(F1.r, F0.r + dl) - F0.r, rho = (F0.r + dr) / F0.r, g = new Float32Array(EYE_STEPS + 1);
  const eye = { scene, k, F0, dc, dr, rho, g };
  eyes.set(place, eye);
  if (!(dr > 1e-9 * F0.r)) return eye;                                       // (a pattern no wider than its tile: the eye stays)
  // the least sphere of the family that holds a disc of the paper: the disc's farthest point from the sphere's middle
  const holds = (x, d) => {
    const cx = F0.c[0] + x * dc[0], cy = F0.c[1] + x * dc[1], cz = F0.c[2] + x * dc[2], r = F0.r + x * dr;
    return Math.hypot(Math.hypot(d[0] - cx, d[1] - cy) + d[2], cz) <= r * (1 + 1e-9);
  };
  const lg = Math.log(rho), need = new Float64Array(EYE_STEPS + 1);
  for (let i = 0; i <= EYE_STEPS; i++) {
    const d = patternDisc(T, i / EYE_STEPS);
    let x = 0;
    if (!holds(0, d)) {
      if (!holds(1, d)) x = 1;
      else { let lo = 0, hi = 1; for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; if (holds(mid, d)) hi = mid; else lo = mid; } x = hi; }
    }
    need[i] = x;
  }
  // (The disc that holds the tile is wider than the tile, which the first sphere holds point for point: measured by
  // discs, the tile alone would already ask for a sphere some way along, and the eye would leap as the first copy
  // stirs. What the discs ask is counted from what the tile's own asks, so that the way begins at the tile's frame
  // and ends where the whole pattern's disc is held.)
  const x0 = need[0], x1 = need[EYE_STEPS];
  for (let i = 1; i <= EYE_STEPS; i++) {
    const x = x1 - x0 > 1e-9 ? Math.max(0, need[i] - (x0 * (x1 - need[i])) / (x1 - x0)) : 0;
    g[i] = Math.max(g[i - 1], Math.log(1 + Math.min(1, x) * (rho - 1)) / lg);
  }
  const raw = Float32Array.from(g);
  for (let i = EYE_STEPS - 1; i >= 0; i--) g[i] = Math.max(g[i], g[i + 1] - EYE_PACE / EYE_STEPS);
  // (it leaves the tile's frame from rest, at the least steady pace that holds every copy: unfold.js)
  let M = 0;
  for (let i = 1; i <= EYE_STEPS; i++) { const u = i / EYE_STEPS; M = Math.max(M, (raw[i] * (u + EYE_START)) / (u * u)); }
  for (let i = 0; i <= EYE_STEPS; i++) { const u = i / EYE_STEPS; g[i] = Math.min(g[i], (M * u * u) / (u + EYE_START)); }
  eye.pace = M;
  return eye;
}
/** unfold.js's frameOverPattern for a hyperbolic scene: { c, r } in the world's measure at u of the pattern. */
export function frameOverPatternHyp(scene, place, pad, u, frameIn) {
  const E = eyeOverPatternHyp(scene, place, pad, frameIn), x = clamp01(u) * EYE_STEPS, i = Math.min(EYE_STEPS - 1, Math.floor(x));
  const g = E.g[i] + (E.g[i + 1] - E.g[i]) * (x - i);
  if (!(g > 0)) return E.F0.home ? { c: place.home.c.slice(), r: place.home.r } : { c: place.toWorld(E.F0.c), r: E.F0.r * E.k * place.sc };
  const lam = E.rho > 1 + 1e-9 ? (Math.pow(E.rho, g) - 1) / (E.rho - 1) : g;
  return { c: place.toWorld([E.F0.c[0] + lam * E.dc[0], E.F0.c[1] + lam * E.dc[1], E.F0.c[2] + lam * E.dc[2]]), r: (E.F0.r + lam * E.dr) * E.k * place.sc };
}
