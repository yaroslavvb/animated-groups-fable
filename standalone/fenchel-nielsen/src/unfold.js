// unfold.js — a flat surface unfolded into its tile, and the tile into its pattern: The Folding's journey.
//
// His note, Sat 5 Dec 2026, 23:29, with the page open: "I should incorporate the unfold functionality. So, in the
// surface view right now ... I have a cut button that should be moved in the lower corner, and in the upper right
// corner there should be an unfold button with an appropriate icon. And for that, make use of the previous unfolding
// functionality. So, for instance, the twist of O has a really nice unfolding, and generally there is the most
// up-to-date view is called the folding. So the folding has the unfolding for all the wallpaper group [orbifolds],
// so incorporate it into this app. ... when I click it, it will just unfold, show how it unfolds and forms a tile.
// I just need to do unfolding, don't need to do the tiling, but maybe keep the coloring scheme of the folding page
// ... Yeah, maybe there should be a way to go next and do the tile."
//
// So nothing of the motion is made here. The tile, its mesh, its fold, its print and the copies that make the
// pattern are The Folding's own modules (standalone/the-folding/src: groups, domain, mesh, folds/, pattern,
// replicate, tiling3d, journey), bundled into this page unchanged, and drawn by its renderer, which the page has
// already (Zip it up draws on it). What is here is what that page's app.js does between those modules and the
// renderer (buildScene, mapScene, sceneLines, sceneMarkers, tilingLines, the paper's colours and the words over the
// pane): app.js is the whole of that page and cannot be taken in. It is done for the one cut each group opens on,
// with The Folding's default print, and with an ink that can be the night's.
//
// Pure: no DOM, no WebGL (test/unfold.test.js runs it in node).
//
//   UNFOLD_IDS                    the seventeen flat surfaces, as The Folding writes them ('o', '2222', '*632' ...)
//   canUnfold(id)                 is it one of them?
//   buildUnfold(id)            -> a scene: everything that does not depend on the time (null for another surface)
//   mapUnfold(scene, t)           t = 1 the surface, t = 0 the flat tile: fills scene.pos, the lines, the marks
//   unfoldLines(scene, k, look)   the lines for the renderer; unfoldMarkers(scene, k, look) the cone points
//   paperOf(scene, t)             the renderer's style for the sheet at t
//   layoutOf(scene)            -> { lay, stops }: the scrubber of journey.js for this fold and this tile's copies
//   tilingOf(scene)            -> the pattern in the 3D pane (tiling3d.js), made when it is first asked for
//   mapTiling(scene, u)           u = 0 the tile alone, 1 the pattern
//   tilingLines(scene, u, k, look), tilingMarkers(scene, k, look)
//   wordsAt(scene, st, short)     what is being done at the state { t, tile }: '' where the picture needs no words

import { BY_ID, GROUPS, latticeCoords } from '../../the-folding/src/groups.js';
import { apply } from '../../the-folding/src/geom.js';
import { buildDomain, makeWarp } from '../../the-folding/src/domain.js';
import { buildMesh } from '../../the-folding/src/mesh.js';
import { createFold, foldMeshOptions } from '../../the-folding/src/folds/index.js';
import { printFor, printUniforms, DEFAULT_PATTERN } from '../../the-folding/src/pattern.js';
import { replicationPlan, planCaption } from '../../the-folding/src/replicate.js';
import { buildTiling3D, mapTiling3D } from '../../the-folding/src/tiling3d.js';
import { journeyLayout, journeyStops } from '../../the-folding/src/journey.js';
import { classColor, hexToRgb, CREASE_COLOR, RECUT_COLOR, PRINT_FRONT, PRINT_BACK, PRINT_OPACITY, SURFACE_FRONT, SURFACE_BACK, SURFACE_OPACITY } from '../../the-folding/src/palette.js';

export { journeyOf, stateOf, stopOf, nextTarget, segmentSeconds, normalizeState, AT_STOP } from '../../the-folding/src/journey.js';

const clamp01 = (v) => { const x = Number(v); return x > 0 ? (x < 1 ? x : 1) : 0; };
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** The seventeen, in The Folding's order. */
export const UNFOLD_IDS = Object.freeze(GROUPS.map((g) => g.id));
export const canUnfold = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(BY_ID, id);

// ---- as The Folding's app.js draws (its constants, by their names there) -------------------------------------------
export const WIDTHS = Object.freeze({ edge: 4.5, crease: 1.6, axis: 2.2, cut: 1.9, copy: 1.1, copyMoving: 2.6, copyMirror: 2.2 });
const EDGE_XRAY = 0.42, KALEIDO_EDGE_XRAY = 0.85;
const CREASE_SAMPLES = 13, CREASE_GONE = 0.07;
const CREASE_FADE = { hinge: [0.45, 1], crosscap: [0.2, 0.47] };
/** A copy of a point of the orbifold loses its label as it nears an earlier copy (3D distance, in tile sizes). */
export const LABEL_FADE = Object.freeze([0.12, 0.4]);
/** ... and every label goes as the eye backs off to hold the pattern (the frame's radius in tile radii). */
export const PATTERN_LABELS = Object.freeze([1.5, 2.6]);
const ZWSP = '​';       // tags the label of a copy (invisible): the view finds the label by it and sets its strength
const PATTERN_TAG = 24;      // the tags of the pattern's labels start here
/** How many invisible tags a label's text ends with. */
export const tagOf = (s) => { let n = 0; while (n < s.length && s.charCodeAt(s.length - 1 - n) === 0x200b) n++; return n; };

const CREASE_RGB = hexToRgb(CREASE_COLOR), CUT_RGB = hexToRgb(RECUT_COLOR), COPY_RGB = hexToRgb('#8a8a93');
const PRINT_FRONT_RGB = PRINT_FRONT.map(hexToRgb), PRINT_BACK_RGB = PRINT_BACK.map(hexToRgb);
/** The day's look: The Folding's own ink. look.ink is what a mirror edge, a mark and the double line are drawn in. */
export const DAY_LOOK = Object.freeze({ ink: Object.freeze(hexToRgb('#1a1a1f')) });

function nearestSample(pts, x, y) {
  let best = 0, bd = Infinity;
  for (let k = 0, m = pts.length >> 1; k < m; k++) {
    const dx = pts[2 * k] - x, dy = pts[2 * k + 1] - y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

/** Which cone points of a tile are one point of the orbifold: an element of the group carries one onto the other. */
function coneClasses(group, cones) {
  const cls = new Array(cones.length).fill(-1), q = [0, 0], L = [0, 0];
  let k = 0;
  const same = (a, b) => {
    for (const r of group.reps) {
      apply(r, a.x, a.y, q);
      latticeCoords(group, q[0] - b.x, q[1] - b.y, L);
      if (Math.abs(L[0] - Math.round(L[0])) < 1e-6 && Math.abs(L[1] - Math.round(L[1])) < 1e-6) return true;
    }
    return false;
  };
  for (let i = 0; i < cones.length; i++) {
    if (cls[i] >= 0) continue;
    cls[i] = k;
    for (let j = i + 1; j < cones.length; j++) {
      if (cls[j] < 0 && cones[j].order === cones[i].order && !!cones[j].onMirror === !!cones[i].onMirror && same(cones[i], cones[j])) cls[j] = k;
    }
    k++;
  }
  return cls;
}

/**
 * Everything of a flat surface's unfolding that does not depend on the time: the tile of the cut the group opens on
 * in The Folding (its first preset), the mesh, the fold, the print, and the points of every line and mark with the
 * piece each belongs to. null for a surface that is not one of the seventeen.
 */
export function buildUnfold(id, { pattern = DEFAULT_PATTERN } = {}) {
  if (!canUnfold(id)) return null;
  const group = BY_ID[id];
  const p = (group.presets && group.presets[0]) || { seed: group.center };
  const ok = (a) => a && a.length >= 2 && Number.isFinite(+a[0]) && Number.isFinite(+a[1]);
  const seed = [+p.seed[0], +p.seed[1]], anchor = ok(p.anchor) ? [+p.anchor[0], +p.anchor[1]] : seed.slice();
  const domain = buildDomain(group, { seed, metric: p.metric ? p.metric.slice() : undefined, warp: makeWarp(group, 0) });
  const fold = createFold(group, domain, buildMesh(group, domain, foldMeshOptions(group)), { anchor, recut: true });
  const M = fold.mesh, n = M.n;                     // (draw from the fold's mesh: a fold may hand back a finer one)
  const size = domain.size || Math.sqrt(group.domainArea);
  let print = null;
  try { print = printFor(group, pattern) || null; } catch { print = null; }

  // the seams' colours, as the plane of The Folding gives them to a tile it sees for the first time: the classes of
  // glued edges in their order take the palette's colours in theirs
  const seamCls = [...new Set(domain.edges.filter((e) => e.kind === 'cut').map((e) => e.cls))].sort((a, b) => a - b);
  const colourOf = (e) => hexToRgb(classColor(Math.max(0, seamCls.indexOf(e.cls))));

  // the boundary: one line per edge of the tile (a re-cut tile: per run of an edge on one piece)
  const edges = [];
  for (const b of M.boundaryRuns || M.boundary) {
    if (!b || !b.pts || b.pts.length < 4) continue;
    const e = domain.edges[b.edge], mirror = !e || e.kind === 'mirror';
    edges.push({ edge: b.edge, mirror, color: mirror ? null : colourOf(e), pts: b.pts, cells: b.cells, out: new Float32Array(3 * (b.pts.length >> 1)) });
  }
  // the creases: where the tile bends on its way, each carried by the piece on its far side
  const creases = [];
  for (const c of M.creases || []) {
    if (!c || !c.pts || c.pts.length < 4) continue;
    const xy = new Float64Array(2 * CREASE_SAMPLES);
    for (let k = 0; k < CREASE_SAMPLES; k++) {
      const u = k / (CREASE_SAMPLES - 1);
      xy[2 * k] = (1 - u) * c.pts[0] + u * c.pts[2]; xy[2 * k + 1] = (1 - u) * c.pts[1] + u * c.pts[3];
    }
    creases.push({ xy, cell: c.b != null ? c.b : (c.a != null ? c.a : 0), out: new Float32Array(3 * CREASE_SAMPLES) });
  }
  // where a re-cut tile is cut (xx, 22x: recut.js), on the pieces, and once each on the flat tile
  const cuts = [], cutsFlat = [];
  for (const c of M.cuts || []) {
    if (!c || !c.pts || c.pts.length < 4) continue;
    cuts.push({ pts: c.pts, cells: c.cells, out: new Float32Array(3 * (c.pts.length >> 1)) });
  }
  for (const c of M.cutsFlat || []) {
    if (!c || !c.pts || c.pts.length < 4) continue;
    const k = c.pts.length >> 1, out = new Float32Array(3 * k);
    for (let i = 0; i < k; i++) { out[3 * i] = c.pts[2 * i]; out[3 * i + 1] = c.pts[2 * i + 1]; }
    cutsFlat.push({ pts: c.pts, out });
  }
  // the cone points and corners: each takes the piece of the nearest boundary sample
  const cones = (domain.conePoints || []).map((c) => {
    let cell = 0, bd = Infinity;
    for (const e of edges) {
      if (!e.cells) continue;
      const k = nearestSample(e.pts, c.x, c.y), d = Math.hypot(e.pts[2 * k] - c.x, e.pts[2 * k + 1] - c.y);
      if (d < bd) { bd = d; cell = e.cells[k]; }
    }
    if (bd === Infinity && typeof M.locate === 'function') cell = M.locate(c.x, c.y);
    return { x: c.x, y: c.y, cell, order: c.order, onMirror: !!c.onMirror, label: (c.onMirror ? '∗' : '') + c.order, p: [c.x, c.y, 0] };
  });
  coneClasses(group, cones).forEach((k, i) => { cones[i].cls = k; });

  return {
    id, group, domain, fold, M, n, size, print, anchor,
    pos: new Float32Array(3 * n), edges, creases, cuts, cutsFlat, cones,
    stops: fold.stops || [], duration: fold.still ? 0 : fold.duration,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null,
  };
}

function toPolylines(v) {
  if (!v) return [];
  if (ArrayBuffer.isView(v)) return v.length >= 6 ? [v] : [];
  if (Array.isArray(v)) {
    if (!v.length) return [];
    if (typeof v[0] === 'number') return v.length >= 6 ? [Float32Array.from(v)] : [];
    return v.flatMap(toPolylines);
  }
  return v.points ? toPolylines(v.points) : [];
}

/**
 * The scene at t (1 the surface, 0 the flat tile): fills scene.pos, every line's `out`, every cone's `p`, scene.axis
 * (the double line of the two shapes that pass through themselves) and scene.frame, the bounding sphere. A point the
 * fold gives as not a number stays at its flat place and is counted in scene.nonFinite.
 */
export function mapUnfold(scene, t) {
  t = clamp01(t);
  const F = scene.fold.at(t), out = [0, 0, 0];
  const { M, n, pos } = scene, xy = M.xy, cellOf = M.cell;
  let bad = 0;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let v = 0, j = 0, k = 0; v < n; v++, j += 2, k += 3) {
    const x = xy[j], y = xy[j + 1];
    out[0] = out[1] = out[2] = NaN;
    F(x, y, cellOf[v], out);
    let px = out[0], py = out[1], pz = out[2];
    if (!Number.isFinite(px + py + pz)) { bad++; px = x; py = y; pz = 0; }
    pos[k] = px; pos[k + 1] = py; pos[k + 2] = pz;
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
  scene.frame = n ? { center: [cx, cy, cz], radius: Math.sqrt(r2) || scene.size } : null;
  const put = (x, y, cell, arr, o) => {
    out[0] = out[1] = out[2] = NaN;
    F(x, y, cell, out);
    if (!Number.isFinite(out[0] + out[1] + out[2])) { bad++; out[0] = x; out[1] = y; out[2] = 0; }
    arr[o] = out[0]; arr[o + 1] = out[1]; arr[o + 2] = out[2];
  };
  for (const e of scene.edges) { const p = e.pts, c = e.cells; for (let k = 0, m = p.length >> 1; k < m; k++) put(p[2 * k], p[2 * k + 1], c ? c[k] : 0, e.out, 3 * k); }
  for (const c of scene.creases) for (let k = 0; k < CREASE_SAMPLES; k++) put(c.xy[2 * k], c.xy[2 * k + 1], c.cell, c.out, 3 * k);
  for (const c of scene.cones) put(c.x, c.y, c.cell, c.p, 0);
  for (const c of scene.cuts) { const p = c.pts, cl = c.cells; for (let k = 0, q = p.length >> 1; k < q; k++) put(p[2 * k], p[2 * k + 1], cl[k], c.out, 3 * k); }
  scene.axis = [];
  if (typeof scene.fold.doubleLine === 'function') {
    for (const pl of toPolylines(scene.fold.doubleLine(t))) {
      let ok = true;
      for (let i = 0; i < pl.length; i++) if (!Number.isFinite(pl[i])) { ok = false; break; }
      if (ok) scene.axis.push(pl); else bad++;
    }
  }
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

function creaseFade(foldType, fold) {
  const T = foldType === 'crosscap' && fold && fold.times;
  if (T && Number.isFinite(T.hingeEnd) && Number.isFinite(T.halfEnd) && T.hingeEnd > 0 && T.halfEnd > 0.5 * T.hingeEnd && T.halfEnd <= 1) return [0.5 * T.hingeEnd, T.halfEnd];
  return CREASE_FADE[foldType] || null;
}
/** How strong the creases are at t: 1 while the tile bends there, 0 when the fold is complete. */
export function creaseAlpha(scene, t) {
  if (typeof scene.fold.creaseAlpha === 'function') return scene.fold.creaseAlpha(t);
  const f = creaseFade(scene.group.fold, scene.fold);
  return f ? 1 - smooth((t - f[0]) / (f[1] - f[0])) : 1;
}

/**
 * The lines of the mapped scene, bottom to top: the creases, where a re-cut tile is cut, the seams in their zippers'
 * colours, the mirror edges in ink, and last the double line of a shape that passes through itself. k scales the
 * widths (lineScale).
 */
export function unfoldLines(scene, k = 1, look = DAY_LOOK) {
  const lines = [], thin = Math.max(k, 0.85), ink = look.ink;
  const ca = creaseAlpha(scene, scene.t);
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  if (scene.cuts.length && typeof scene.fold.cutStyle === 'function') {
    const cs = scene.fold.cutStyle(scene.t);
    const list = !(scene.t > 0) && scene.cutsFlat.length ? scene.cutsFlat : scene.cuts;
    if (cs && cs.alpha > 0.004) for (const c of list) lines.push({ points: c.out, color: look.cut || CUT_RGB, width: WIDTHS.cut * cs.width * thin, alpha: cs.alpha, dashed: !!cs.dashed, xray: 0.45 });
  }
  for (const e of scene.edges) if (!e.mirror) lines.push({ points: e.out, color: e.color, width: WIDTHS.edge * k, xray: EDGE_XRAY });
  const mx = scene.group.fold === 'disc' ? KALEIDO_EDGE_XRAY : EDGE_XRAY;
  for (const e of scene.edges) if (e.mirror) lines.push({ points: e.out, color: ink, width: WIDTHS.edge * k, xray: mx });
  for (const p of scene.axis) lines.push({ points: p, color: ink, width: WIDTHS.axis * thin, dashed: true, xray: 0.7 });
  return lines;
}

export const labelFade = (d) => smooth((d - LABEL_FADE[0]) / (LABEL_FADE[1] - LABEL_FADE[0]));

/**
 * The cone points of the mapped scene: a dot with its order; a ring with ∗n for a corner on a mirror. One label for
 * each point of the orbifold: the first copy of a point is always labelled; a later copy keeps its dot while its
 * label fades as it nears an earlier one (labelAlpha, and an invisible tag on its text for the view to find it by),
 * and is one mark with it once they have met.
 */
export function unfoldMarkers(scene, k = 1, look = DAY_LOOK) {
  const eps = 2e-3 * scene.size, first = [], later = [], cones = scene.cones;
  for (let i = 0; i < cones.length; i++) {
    const c = cones[i];
    let d = Infinity;
    for (let j = 0; j < i; j++) {
      const o = cones[j];
      if (o.cls === c.cls) d = Math.min(d, Math.hypot(o.p[0] - c.p[0], o.p[1] - c.p[1], o.p[2] - c.p[2]));
    }
    if (d < eps) continue;
    const m = { p: [c.p[0], c.p[1], c.p[2]], color: look.ink, size: (c.onMirror ? 12 : 11) * Math.max(k, 0.8), shape: c.onMirror ? 'ring' : 'dot', label: c.label };
    if (d === Infinity) { first.push(m); continue; }
    const a = labelFade(d / scene.size);
    m.labelAlpha = a;
    m.label = a < 0.02 ? '' : c.label + ZWSP.repeat(i + 1);
    later.push(m);
  }
  return first.concat(later);
}

/** How far the paper's two sides are swapped at t (a tile that ends up turned over; ** turns its page on the way). */
export function paperMix(fold, t = 1) {
  if (!fold) return 0;
  if (typeof fold.mirroredAt === 'function') return clamp01(fold.mirroredAt(clamp01(t)));
  return fold.mirrored === true ? 1 : 0;
}
/**
 * The renderer's style for the sheet at t. With a print: The Folding's paper, front teal and back sand in two tones
 * each, nearly opaque. Without one (a print that could not be made): its plain translucent sheet.
 */
export function paperOf(scene, t = 1) {
  const m = paperMix(scene.fold, t), mix = (a, b) => a.map((c, i) => c * (1 - m) + b[i] * m);
  if (scene.print) {
    return {
      key: 'print|' + scene.id + '|' + m.toFixed(4),
      style: {
        print: printUniforms(scene.print), opacity: PRINT_OPACITY,
        printFront: [mix(PRINT_FRONT_RGB[0], PRINT_BACK_RGB[0]), mix(PRINT_FRONT_RGB[1], PRINT_BACK_RGB[1])],
        printBack: [mix(PRINT_BACK_RGB[0], PRINT_FRONT_RGB[0]), mix(PRINT_BACK_RGB[1], PRINT_FRONT_RGB[1])],
      },
    };
  }
  return { key: 'plain|' + scene.id + '|' + m.toFixed(4), style: { print: null, opacity: SURFACE_OPACITY, front: mix(SURFACE_FRONT, SURFACE_BACK), back: mix(SURFACE_BACK, SURFACE_FRONT) } };
}

// ---- the pattern: the tile's copies round it (replicate.js, tiling3d.js) -------------------------------------------

/**
 * The pattern of a scene in the 3D pane, made at the first call: the plan of the tile's copies for the window The
 * Folding's plane shows of this group (a square of the group's viewHalf either side of its centre), and their mesh.
 */
export function tilingOf(scene) {
  if (scene.tiling) return scene.tiling;
  const { group, domain } = scene;
  const seedA = domain.seedActual || (domain.warp && typeof domain.warp.fwd === 'function' ? domain.warp.fwd(domain.seed[0], domain.seed[1]) : domain.seed);
  let reach = 0;
  for (const o of domain.outline(1e9)) for (let i = 0; i < o.pts.length; i += 2) reach = Math.max(reach, Math.hypot(o.pts[i] - seedA[0], o.pts[i + 1] - seedA[1]));
  const h = group.viewHalf || 1.2, c = group.center || [0, 0], E = 0.6 * h;
  const win = { cx: c[0], cy: c[1], hw: h, hh: h }, region = { cx: c[0], cy: c[1], hw: h + E, hh: h + E };
  const plan = replicationPlan(group, domain, { seedA, reach: reach || Math.sqrt(group.domainArea), region, window: win });
  // (tiling3d.js copies an outline's colour as it is: a mirror edge's is not used, the lines below draw it in ink)
  const T = buildTiling3D(group, domain, plan, { edges: scene.edges.map((e) => ({ edge: e.edge, mirror: e.mirror, color: e.color || DAY_LOOK.ink, pts: e.pts })) });
  scene.tiling = T;
  return T;
}

/** The pattern at u (0 the tile alone, 1 every copy made); the tile's own lines and marks are the flat scene's. */
export function mapTiling(scene, u) {
  const T = tilingOf(scene);
  if (scene.t !== 0) mapUnfold(scene, 0);
  mapTiling3D(T, clamp01(u));
  return T;
}

/**
 * The pattern's lines, bottom to top: the creases of the fold to come (gone as the first copies are made), the
 * outlines of the copies in the picture (a seam thin and gray, in its zipper's colour while a copy of the first
 * layer is on its way; a mirror edge in ink; a copy turning under the paper does not show through it), and last the
 * tile's own bold edges.
 */
export function tilingLines(scene, u, k = 1, look = DAY_LOOK) {
  const T = tilingOf(scene), lines = [], thin = Math.max(k, 0.85), ink = look.ink;
  const ca = creaseAlpha(scene, 0) * (1 - smooth(u / CREASE_GONE));
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  for (const L of T.outlines) {
    if (!L.shown || L.mirror) continue;
    const first = L.moving && L.depth <= 1;
    lines.push({ points: L.out, color: first ? L.color : look.copy || COPY_RGB, width: (first ? WIDTHS.copyMoving : WIDTHS.copy) * thin, xray: L.under ? 0 : 0.25 });
  }
  for (const L of T.outlines) if (L.shown && L.mirror) lines.push({ points: L.out, color: ink, width: WIDTHS.copyMirror * thin, xray: L.under ? 0 : 0.3 });
  const mx = scene.group.fold === 'disc' ? KALEIDO_EDGE_XRAY : EDGE_XRAY;
  for (const e of scene.edges) if (!e.mirror) lines.push({ points: e.out, color: e.color, width: WIDTHS.edge * k, xray: EDGE_XRAY });
  for (const e of scene.edges) if (e.mirror) lines.push({ points: e.out, color: ink, width: WIDTHS.edge * k, xray: mx });
  return lines;
}

/**
 * The tile's marks among its copies: the dots stay, the labels fade as the eye backs off to hold the pattern (they
 * name the points of the surface; among sixty copies they are small print in the way).
 */
export function tilingMarkers(scene, k = 1, look = DAY_LOOK) {
  const T = tilingOf(scene), marks = unfoldMarkers(scene, k, look);
  const zoomOut = T.frame ? T.frame.radius / T.radius : 1;
  const fade = 1 - smooth((zoomOut - PATTERN_LABELS[0]) / (PATTERN_LABELS[1] - PATTERN_LABELS[0]));
  marks.forEach((m, i) => {
    if (!m.label) return;
    const a = (m.labelAlpha === undefined ? 1 : m.labelAlpha) * fade;
    if (a < 0.02) { m.label = ''; return; }
    m.label = m.label.slice(0, m.label.length - tagOf(m.label)) + ZWSP.repeat(PATTERN_TAG + i);
    m.labelAlpha = a;
  });
  return marks;
}

/**
 * The scrubber of this scene (journey.js): the surface at its left end, the flat tile in its middle, the pattern at
 * its right end; a kaleidoscope's tile is its surface, at the left end. { lay, stops } for timeline.js.
 */
export function layoutOf(scene) {
  const T = tilingOf(scene), plan = T.plan;
  const lay = journeyLayout(scene.duration, plan.T);
  return { lay, stops: journeyStops(lay, scene.stops, plan.stops) };
}

// ---- the words over the pane (The Folding's app.js foldCaption, and replicate.js planCaption) ----------------------
const MOVE_WORDS = {
  flap: ['one end folds over: it will be the neck inside', 'one end folds over'],
  roll: ['the doubled sheet rolls up: a tube inside a tube', 'rolls up: a tube in a tube'],
  hook: ['the neck hooks round to its other end, behind the wall', 'the neck hooks round to the wall'],
  closed: ['the two ends are sewn through the wall (dashed)', 'sewn through the wall'],
};
function speakingFold(fold) {
  if (!fold || (fold.recut && fold.recut.movers > 0)) return null;
  const f = fold.homeFold || fold;
  return f.type === 'klein' && typeof f.stage === 'function' && f.times ? f : null;
}
function foldWords(fold, t, short) {
  const R = fold && fold.recut;
  if (!R || !(R.movers > 0) || typeof fold.stage !== 'function') {
    const f = speakingFold(fold);
    if (!f) return '';
    const st = f.stage(clamp01(t)), w = st && MOVE_WORDS[st.stage];
    return w ? w[short ? 1 : 0] : '';
  }
  const st = fold.stage(clamp01(t)), name = R.home.name;
  if (st.stage === 'flat') return short ? `re-cut into the ${name} first` : `Fold re-cuts the tile into the ${name} (dotted) first`;
  if (st.stage === 'recut') return short ? `re-cut ${st.piece}/${st.of}: ${st.text.replace(/^a /, '').replace(/(:| about ).*$/, '')}` : `re-cut, piece ${st.piece} of ${st.of}: ${st.text}`;
  if (st.stage === 'fold') return short ? `${name} folds: nothing passes through` : `the ${name} folds: its cut runs along the double line, so no paper passes through paper`;
  return '';
}
/**
 * What is being done at the state { t, tile }, in The Folding's words: on the fold's half, the moves of a fold that
 * names them (the Klein bottle, a tile that is re-cut first); on the pattern's half, the motion that makes the
 * copies now ("half-turn about a 2-fold centre"). '' where nothing needs saying.
 */
export function wordsAt(scene, st, short = false) {
  if (!scene || !st) return '';
  if (st.t > 0) return foldWords(scene.fold, st.t, short);
  if (st.tile > 1e-4 && st.tile < 1 - 1e-4) { const plan = tilingOf(scene).plan; return planCaption(plan, clamp01(st.tile) * plan.T, short); }
  return foldWords(scene.fold, 0, short);
}

/** Widths follow the pane as The Folding's do: 1 at 520 px, down to 0.72 on a phone, up to 1.1. */
export function lineScale(cssW, cssH) {
  const m = Math.min(cssW || 520, cssH || 520);
  return Math.max(0.72, Math.min(1.1, m / 520));
}
