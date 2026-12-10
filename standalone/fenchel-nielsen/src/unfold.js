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
// The colouring scheme of that note ("maybe keep the coloring scheme of the folding page") is superseded by his asks
// of Sun 6 Dec 2026. Typed, about 12:30: "For the Folding/Unfolding integrations, try to match the style of existing
// surfaces". Spoken, 17:23: "Right now when I do the cut, it kind of switches to a different view. I think it would be
// nicer if the fold unfold would actually stay in the same view, so maybe it would nicely transform from, uh, the
// sphere to the pillow and then do the cut and then do the tiling." So, since that day:
//   - the sheet has the colours of the page's own Surface figure (pageLook): its teal outside, its sand inside, in two
//     quiet tones; the seams in colours that no feature of a flat surface has; a mirror in the page's red;
//   - a first leg stands before the fold (placeOnFigure, mapLead, layoutOf with a lead): from the page's figure as it
//     stands in the Surface's stage to the surface The Folding cuts. A sphere with cone points becomes the pillow by a
//     motion; a plate of mirrors becomes the tile; where the two figures cannot be matched point for point, The
//     Folding's surface stands in the figure's place, at its size, and the view fades from one to the other;
//   - the eye is the page's own (eyeFor): The Folding's coordinates are laid on the figure by one similarity, and the
//     view shows them through the Surface's camera.
// The Folding's default print (Paisley) stays: it is what shows the pattern's symmetry at the end.
//
// Since Tue 8 Dec 2026 a hyperbolic surface that is a kaleidoscope's cell doubled (a sphere with cone points, a
// kaleidoscope, cone points inside one mirror) unfolds too: unfold-hyp.js makes its scene from The Folding:
// hyperbolic, in this file's shape, and this file plays it (the first leg, the look, the layout, the eye), handing
// over to that file where the plane's own modules are asked (the fold, the copies, their lines and words).
//
// Pure: no DOM, no WebGL (test/unfold.test.js runs it in node).
//
//   UNFOLD_IDS                    the seventeen flat surfaces, as The Folding writes them ('o', '2222', '*632' ...)
//   canUnfold(id)                 is it one of them, or a hyperbolic surface's key (unfold-hyp.js: 'h:2.3.7')?
//   buildUnfold(id)            -> a scene: everything that does not depend on the time (null for another surface)
//   mapUnfold(scene, t)           t = 1 the surface, t = 0 the flat tile: fills scene.pos, the lines, the marks
//   unfoldLines(scene, k, look)   the lines for the renderer; unfoldMarkers(scene, k, look) the cone points
//   unfoldPoints(scene)           the same points for a view that draws the page's marks itself
//   paperOf(scene, t, look, tone) the renderer's style for the sheet at t (look: pageLook; without one, The Folding's)
//   pageLook(theme, dark)         the colours of the page's Surface figure, for the lines and the sheet
//   layoutOf(scene, lead)      -> { lay, stops, lam }: the scrubber of journey.js for this fold and this tile's copies,
//                                 with `lead` seconds of first leg before the fold; stateWithLead(L, j) -> { t, tile, w }
//   placeOnFigure(scene, fig)  -> where The Folding's coordinates lie on the page's figure, and how the first leg goes
//   mapLead(scene, place, w)      the first leg at w (0 the page's figure, 1 the surface that is cut)
//   leadLook(place, w)            how much of each picture shows at w, and how strong the print is
//   eyeFor(place, cam, aspect, R) the renderer's view for the page's camera; frameFor(place, pos, n, pad) what both hold
//   frameOverPattern(scene, place, pad, u)  the same over the pattern: the eye backs away along one line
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
import { buildTiling3D, mapTiling3D, copyPlace, placePoint } from '../../the-folding/src/tiling3d.js';
import { journeyLayout, journeyStops } from '../../the-folding/src/journey.js';
import { classColor, hexToRgb, CREASE_COLOR, RECUT_COLOR, PRINT_FRONT, PRINT_BACK, PRINT_OPACITY, SURFACE_FRONT, SURFACE_BACK, SURFACE_OPACITY } from '../../the-folding/src/palette.js';
// (a hyperbolic surface's scene is made and moved by unfold-hyp.js, from The Folding: hyperbolic; it has this file's
// shape of scene, with `hyp` set, and the functions below that cannot play it as it is hand it over at their doors)
import { canUnfoldHyp, buildUnfoldHyp, mapUnfoldHyp, tilingOfHyp, mapTilingHyp, tilingLinesHyp, wordsAtHyp, frameOverPatternHyp } from './unfold-hyp.js';

export { journeyOf, stateOf, stopOf, nextTarget, segmentSeconds, normalizeState, AT_STOP } from '../../the-folding/src/journey.js';

const clamp01 = (v) => { const x = Number(v); return x > 0 ? (x < 1 ? x : 1) : 0; };
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** The seventeen, in The Folding's order. */
export const UNFOLD_IDS = Object.freeze(GROUPS.map((g) => g.id));
export const canUnfold = (id) => typeof id === 'string' && (Object.prototype.hasOwnProperty.call(BY_ID, id) || canUnfoldHyp(id));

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

// ---- the page's look (his ask of Sun 6 Dec 2026: "try to match the style of existing surfaces") -------------------
/** The page's red for a mirror (gl3.js, mirrorCol). */
export const PAGE_MIRROR = Object.freeze([0.85, 0.23, 0.2]);
/**
 * The seams' colours on the page: the classes of zipped edges take them in order. None is a colour a feature of a
 * flat surface has (signature.js, COLORS: such a surface has four features at most, the palette's first four), and
 * each stands off both the teal and the sand of the sheet.
 */
export const PAGE_SEAMS = Object.freeze(['#CC79A7', '#332288', '#994F00', '#56B4E9', '#BB5566', '#5D3A9B', '#117733', '#6699CC'].map((h) => Object.freeze(hexToRgb(h))));
/** The darker of the print's two tones, as a share of the lighter: quiet, the picture is the figure's and not the print's. */
export const PRINT_TONE = 0.87;
const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/**
 * The look of the page's Surface figure, for the sheet and its lines.
 *   theme   { front, back, ink } as page.js hands them to the Surface's stage (stage.setTheme): the figure's outside,
 *           its inside, the ink
 *   dark    is the page dark now (the gray of a re-cut tile's cut and of the copies' outlines follows)
 * -> { ink, cut, copy, mirror, seams, outside: [light, dark], inside: [light, dark] }
 */
export function pageLook(theme, dark = false) {
  const two = (c) => [[c[0], c[1], c[2]], [c[0] * PRINT_TONE, c[1] * PRINT_TONE, c[2] * PRINT_TONE]];
  const seams = dark ? PAGE_SEAMS.map((c) => mix3(c, [1, 1, 1], 0.22)) : PAGE_SEAMS;
  return {
    ink: theme.ink, cut: dark ? [0.66, 0.66, 0.7] : CUT_RGB, copy: dark ? [0.5, 0.5, 0.56] : COPY_RGB,
    mirror: PAGE_MIRROR, seams, outside: two(theme.front), inside: two(theme.back),
  };
}
/** The colour of a seam: the page's for its class where the look has them, else The Folding's own. */
const seamColour = (look, e) => (look && look.seams && e.seam >= 0 ? look.seams[e.seam % look.seams.length] : e.color);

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
  if (canUnfoldHyp(id)) {
    // (a hyperbolic surface: unfold-hyp.js makes the scene; it is left closed, as the view opens on it)
    const sc = buildUnfoldHyp(id);
    if (!sc) return null;
    mapUnfold(sc, 1);
    sc.seenTop = seenTop(sc);
    return sc;
  }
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
    edges.push({ edge: b.edge, mirror, color: mirror ? null : colourOf(e), seam: mirror ? -1 : Math.max(0, seamCls.indexOf(e.cls)), pts: b.pts, cells: b.cells, out: new Float32Array(3 * (b.pts.length >> 1)) });
  }
  const seamOf = new Map(edges.map((e) => [e.edge, e.seam]));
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

  const scene = {
    id, group, domain, fold, M, n, size, print, anchor, seamOf, printU: null,
    pos: new Float32Array(3 * n), edges, creases, cuts, cutsFlat, cones,
    stops: fold.stops || [], duration: fold.still ? 0 : fold.duration,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
  };
  // (it is left closed, as the view opens on it)
  mapUnfold(scene, 1);
  scene.seenTop = seenTop(scene);
  return scene;
}

/**
 * Of what the eye sees of the closed surface (the scene as it is mapped, seen from far along +z, the side its seams
 * open on), the share that is the TOP of the sheet: the side that faces +z when the tile lies flat. Near 0 for a
 * surface that closes over its top (a pillow: its flaps fold over, and what is seen is their underside); 1 for a
 * tile that does not fold; and for a one-sided surface whichever side happens to lie in front.
 * By a small depth map: each cell of a G x G grid over the surface takes the triangle that is frontmost at its middle.
 */
export function seenTop(scene, G = 56) {
  const { pos, M, n } = scene, tri = M.tri, xy = M.xy;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < 3 * n; k += 3) { x0 = Math.min(x0, pos[k]); x1 = Math.max(x1, pos[k]); y0 = Math.min(y0, pos[k + 1]); y1 = Math.max(y1, pos[k + 1]); }
  if (!(x1 > x0) || !(y1 > y0)) return 1;
  const kx = G / (x1 - x0), ky = G / (y1 - y0), depth = new Float32Array(G * G).fill(-Infinity), side = new Int8Array(G * G);
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    const ax = (pos[3 * a] - x0) * kx, ay = (pos[3 * a + 1] - y0) * ky, bx = (pos[3 * b] - x0) * kx, by = (pos[3 * b + 1] - y0) * ky, cx = (pos[3 * c] - x0) * kx, cy = (pos[3 * c + 1] - y0) * ky;
    const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(det) < 1e-9) continue;                                    // (seen edge on)
    // (the same triangle on the flat tile: which way round it goes there)
    const flat = (xy[2 * b] - xy[2 * a]) * (xy[2 * c + 1] - xy[2 * a + 1]) - (xy[2 * b + 1] - xy[2 * a + 1]) * (xy[2 * c] - xy[2 * a]);
    const top = det > 0 === flat > 0 ? 1 : -1;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(G - 1, Math.floor(Math.max(ax, bx, cx)));
    const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), j1 = Math.min(G - 1, Math.floor(Math.max(ay, by, cy)));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5, py = j + 0.5;
        const l1 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / det, l2 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / det, l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        const z = l1 * pos[3 * a + 2] + l2 * pos[3 * b + 2] + l3 * pos[3 * c + 2], q = j * G + i;
        if (z > depth[q]) { depth[q] = z; side[q] = top; }
      }
    }
  }
  let seen = 0, tops = 0;
  for (let q = 0; q < G * G; q++) if (side[q]) { seen++; if (side[q] > 0) tops++; }
  return seen ? tops / seen : 1;
}

/** The bounding sphere of n points: about the middle of their box. */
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
  if (scene.hyp) return mapUnfoldHyp(scene, t);
  t = clamp01(t);
  const F = scene.fold.at(t), out = [0, 0, 0];
  const { M, n, pos } = scene, xy = M.xy, cellOf = M.cell;
  let bad = 0;
  for (let v = 0, j = 0, k = 0; v < n; v++, j += 2, k += 3) {
    const x = xy[j], y = xy[j + 1];
    out[0] = out[1] = out[2] = NaN;
    F(x, y, cellOf[v], out);
    let px = out[0], py = out[1], pz = out[2];
    if (!Number.isFinite(px + py + pz)) { bad++; px = x; py = y; pz = 0; }
    pos[k] = px; pos[k + 1] = py; pos[k + 2] = pz;
  }
  scene.frame = frameOf(pos, n, scene.size);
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
  for (const e of scene.edges) if (!e.mirror) lines.push({ points: e.out, color: seamColour(look, e), width: WIDTHS.edge * k, xray: EDGE_XRAY });
  const mx = scene.group.fold === 'disc' ? KALEIDO_EDGE_XRAY : EDGE_XRAY;
  for (const e of scene.edges) if (e.mirror) lines.push({ points: e.out, color: look.mirror || ink, width: WIDTHS.edge * k, xray: mx });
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

/**
 * The marked points of the mapped scene for a view that draws the page's own marks (marks.js: a lens, a triangle, a
 * square ...) and no digits: every copy of a cone point or of a mirror's corner that does not lie on an earlier copy
 * of the same point. alpha: 1 for the first copy of a point; a later copy comes up by degrees as it leaves an
 * earlier one (as its label does in The Folding), so that two marks never stand half on each other.
 * -> [{ p, order, onMirror, cls, alpha }]
 */
export function unfoldPoints(scene) {
  const eps = 2e-3 * scene.size, out = [], cones = scene.cones;
  for (let i = 0; i < cones.length; i++) {
    const c = cones[i];
    let d = Infinity;
    for (let j = 0; j < i; j++) {
      const o = cones[j];
      if (o.cls === c.cls) d = Math.min(d, Math.hypot(o.p[0] - c.p[0], o.p[1] - c.p[1], o.p[2] - c.p[2]));
    }
    if (d < eps) continue;
    out.push({ p: [c.p[0], c.p[1], c.p[2]], order: c.order, onMirror: c.onMirror, cls: c.cls, alpha: d === Infinity ? 1 : labelFade(d / scene.size) });
  }
  return out;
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
export function paperOf(scene, t = 1, look = null, tone = 1) {
  const m = paperMix(scene.fold, t), mix = (a, b) => a.map((c, i) => c * (1 - m) + b[i] * m);
  if (look && look.outside && look.inside) {
    // The page's look. The Folding's rule is kept (a sheet with two sides, and a tile that ends turned over swaps
    // them), its colours are not: the side of the sheet that the closed surface shows the eye is the figure's
    // outside, teal, as every figure of the page is, and the other side its inside, sand. So a surface that closes
    // over the top of its tile (the pillows, the torus, the tube, the bottle) opens to show sand, and its flat tile
    // and its pattern are sand; a tile that does not fold (a kaleidoscope's), and the one-sided surfaces whose sheet
    // lies top side out (the Moebius band, the cross-cap), stay teal. tone: how much of the print's second tone
    // shows (0 none: one colour).
    const topOut = (scene.seenTop > 0.5) !== (paperMix(scene.fold, 1) >= 0.5);
    const q = (pair) => [pair[0], mix3(pair[0], pair[1], clamp01(tone))];
    const top = q(topOut ? look.outside : look.inside), under = q(topOut ? look.inside : look.outside);
    const cols = { printFront: [mix(top[0], under[0]), mix(top[1], under[1])], printBack: [mix(under[0], top[0]), mix(under[1], top[1])] };
    const key = 'page|' + scene.id + '|' + m.toFixed(4) + '|' + clamp01(tone).toFixed(3) + '|' + [...top[0], ...under[0]].map((x) => x.toFixed(3)).join(',');
    if (scene.print) {
      if (!scene.printU) scene.printU = printUniforms(scene.print);
      return { key, printKey: 'print|' + scene.id, colours: { opacity: PRINT_OPACITY, ...cols }, style: { print: scene.printU, opacity: PRINT_OPACITY, ...cols } };
    }
    const plain = { opacity: PRINT_OPACITY, front: cols.printFront[0], back: cols.printBack[0] };
    return { key, printKey: 'plain|' + scene.id, colours: plain, style: { print: null, ...plain } };
  }
  if (scene.print) {
    return {
      key: 'print|' + scene.id + '|' + m.toFixed(4),
      style: {
        print: scene.printU || printUniforms(scene.print), opacity: PRINT_OPACITY,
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
  if (scene.hyp) return tilingOfHyp(scene);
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
  if (scene.hyp) return mapTilingHyp(scene, u);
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
  if (scene.hyp) return tilingLinesHyp(scene, u, k, look);
  const T = tilingOf(scene), lines = [], thin = Math.max(k, 0.85), ink = look.ink;
  const ca = creaseAlpha(scene, 0) * (1 - smooth(u / CREASE_GONE));
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  for (const L of T.outlines) {
    if (!L.shown || L.mirror) continue;
    const first = L.moving && L.depth <= 1;
    const own = look.seams && scene.seamOf.has(L.edge) && scene.seamOf.get(L.edge) >= 0 ? look.seams[scene.seamOf.get(L.edge) % look.seams.length] : L.color;
    lines.push({ points: L.out, color: first ? own : look.copy || COPY_RGB, width: (first ? WIDTHS.copyMoving : WIDTHS.copy) * thin, xray: L.under ? 0 : 0.25 });
  }
  for (const L of T.outlines) if (L.shown && L.mirror) lines.push({ points: L.out, color: look.mirror || ink, width: WIDTHS.copyMirror * thin, xray: L.under ? 0 : 0.3 });
  const mx = scene.group.fold === 'disc' ? KALEIDO_EDGE_XRAY : EDGE_XRAY;
  for (const e of scene.edges) if (!e.mirror) lines.push({ points: e.out, color: seamColour(look, e), width: WIDTHS.edge * k, xray: EDGE_XRAY });
  for (const e of scene.edges) if (e.mirror) lines.push({ points: e.out, color: look.mirror || ink, width: WIDTHS.edge * k, xray: mx });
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
export function layoutOf(scene, lead = 0) {
  const T = tilingOf(scene), plan = T.plan;
  if (!(lead > 0)) {
    const lay = journeyLayout(scene.duration, plan.T);
    return { lay, stops: journeyStops(lay, scene.stops, plan.stops), lam: 0 };
  }
  // With a first leg (the page's figure becomes the surface that is cut) the surface's half of the scrubber holds
  // the leg and then the fold, each as long as it takes; a kaleidoscope, which has no fold, has the leg alone, and
  // so three places like every other surface: its plate, its tile, its pattern.
  const fold = Math.max(0, scene.duration), lay = journeyLayout(fold + lead, plan.T), lam = lead / (fold + lead), a = lay.a;
  const stops = [{ t: 0, label: 'surface', main: true }, { t: a, label: 'tile', main: true }, { t: 1, label: 'pattern', main: true }];
  const far = (j) => stops.every((s) => Math.abs(s.t - j) >= STOP_GAP);
  // (where the figure has become the surface that is cut: a place the thumb finds, named by the shape)
  if (lam < 1 && far(a * lam)) stops.push({ t: a * lam, label: scene.group.shape || '' });
  for (const s of scene.stops || []) {
    const t = Number(s && s.t);
    if (!(t > 0 && t < 1) || !(lam < 1)) continue;
    const j = a * (lam + (1 - lam) * (1 - t));
    if (far(j)) stops.push({ t: j, label: (s && s.label) || '' });
  }
  for (const s of plan.stops || []) {
    const u = Number(s && s.t);
    if (!(u > 0 && u < 1)) continue;
    const j = a + (1 - a) * u;
    if (far(j)) stops.push({ t: j, label: (s && s.label) || '' });
  }
  return { lay, stops: stops.sort((p, q) => p.t - q.t), lam };
}
const STOP_GAP = 0.06;      // (journey.js: a stop nearer than this to another is left out)

/**
 * Where the scrubber stands, for a layout with a first leg: { t, tile, w }. w: 0 the page's own figure, 1 the surface
 * that is cut, and 1 from there on. With no leg it is journey.js's stateOf, and w is 1.
 */
export function stateWithLead(L, j) {
  const lay = L.lay, lam = L.lam || 0, x = clamp01(j), a = lay.a;
  if (!(lam > 0) || !(a > 0)) { const s = a > 0 && x < a ? { t: clamp01(1 - x / a), tile: 0 } : { t: 0, tile: a < 1 ? clamp01((x - a) / (1 - a)) : 1 }; return { t: s.t, tile: s.tile, w: 1 }; }
  if (x >= a) return { t: 0, tile: a < 1 ? clamp01((x - a) / (1 - a)) : 1, w: 1 };
  const f = x / a;
  if (lam >= 1) return { t: 0, tile: 0, w: clamp01(f) };                      // (a kaleidoscope: its tile lies flat all the way)
  if (f < lam) return { t: 1, tile: 0, w: clamp01(f / lam) };
  return { t: clamp01(1 - (f - lam) / (1 - lam)), tile: 0, w: 1 };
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
  if (scene.hyp) return wordsAtHyp(scene, st);
  if (st.t > 0) return foldWords(scene.fold, st.t, short);
  if (st.tile > 1e-4 && st.tile < 1 - 1e-4) { const plan = tilingOf(scene).plan; return planCaption(plan, clamp01(st.tile) * plan.T, short); }
  return foldWords(scene.fold, 0, short);
}

// ---- the first leg: The Folding's coordinates laid on the page's figure ---------------------------------------------
// His note, Sun 6 Dec 2026, 17:23: "I think it would be nicer if the fold unfold would actually stay in the same view,
// so maybe it would nicely transform from, uh, the sphere to the pillow and then do the cut and then do the tiling."
//
// figure.js lays a sphere's cone points on a ring in the plane y = 0 through the middle of its ball, and a plate of
// mirrors in that plane too, with y toward the eye at home. The Folding's tile lies in its plane z = 0 and folds up
// toward +z. So its x, y, z go to the figure's U, V, N below, turned in the plane as the corners ask: the flaps open
// toward the eye (his words on The twist of o, 28-29 Nov 2026: "I want the cut facing the camera, so that when it's
// cut I can see it being cut"). Nothing of The Folding's world is moved: the view looks at it through the page's
// camera (eyeFor), and only the first leg's points are made here.
const PLANE_U = [-1, 0, 0], PLANE_V = [0, 0, 1], PLANE_N = [0, 1, 0];
/** How long the first leg takes, seconds: a motion; and a fade from one figure to the other, which has less to show. */
export const LEAD_SECONDS = 2.4, FADE_SECONDS = 1.5;
/** The first leg's length for a place (0 with none: the journey is The Folding's, as it was). */
export const leadSecondsOf = (place) => (!place ? 0 : place.kind === 'fade' ? FADE_SECONDS : LEAD_SECONDS);
/** Of the page's frame, the share that a surface standing in for the figure fills (a figure the fold cannot be matched to). */
export const STAND_IN = 0.8;
/**
 * How a stand-in with no marked point is turned in the plane, by The Folding's fold: its tube lies along x, and the
 * page's stands upright.
 */
const STAND_TURN = Object.freeze({ cylinder: Math.PI / 2 });
/** The most ways of matching a stand-in's marked points to the figure's that are tried for its turn. */
const WAYS_MOST = 60000;
/** How bad a fit of corners to corners may be (the share of the targets' spread it leaves) before the two are not matched. */
const FIT_WORST = 0.4;
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];

/** The turn, scale and shift of the plane that best take the points a onto the points b (least squares, no mirror). */
export function fit2(a, b) {
  const n = a.length;
  let ax = 0, ay = 0, bx = 0, by = 0;
  for (let i = 0; i < n; i++) { ax += a[i][0]; ay += a[i][1]; bx += b[i][0]; by += b[i][1]; }
  ax /= n; ay /= n; bx /= n; by /= n;
  let re = 0, im = 0, aa = 0, bb = 0;
  for (let i = 0; i < n; i++) {
    const px = a[i][0] - ax, py = a[i][1] - ay, qx = b[i][0] - bx, qy = b[i][1] - by;
    re += px * qx + py * qy; im += px * qy - py * qx; aa += px * px + py * py; bb += qx * qx + qy * qy;
  }
  if (!(aa > 0) || !(bb > 0)) return null;
  return { s: Math.hypot(re, im) / aa, turn: Math.atan2(im, re), ca: [ax, ay], cb: [bx, by], err: Math.max(0, 1 - (re * re + im * im) / (aa * bb)) };
}
/** Like onto like (the same order), each once: the matching whose fit is best, and of equal fits the least turned. */
function bestMatch(src, dst) {
  const n = src.length;
  if (n !== dst.length || n < 3 || n > 6) return null;
  let best = null;
  const perm = new Array(n), used = new Array(n).fill(false);
  const walk = (k) => {
    if (k === n) {
      const f = fit2(src.map((s) => s.xy), perm.map((j) => dst[j].xy));
      if (f && (!best || f.err < best.fit.err - 1e-9 || (Math.abs(f.err - best.fit.err) <= 1e-9 && Math.abs(f.turn) < Math.abs(best.fit.turn) - 1e-9))) best = { perm: perm.slice(), fit: f };
      return;
    }
    for (let j = 0; j < n; j++) if (!used[j] && dst[j].order === src[k].order) { used[j] = true; perm[k] = j; walk(k + 1); used[j] = false; }
  };
  walk(0);
  return best && best.fit.err <= FIT_WORST ? best : null;
}
/** The unit quaternion [x, y, z, w] of the rotation whose columns are a, b, c (a right-handed orthonormal frame). */
export function quatOfFrame(a, b, c) {
  const m00 = a[0], m10 = a[1], m20 = a[2], m01 = b[0], m11 = b[1], m21 = b[2], m02 = c[0], m12 = c[1], m22 = c[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; }
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
/** a then b as one rotation: the quaternion b·a is qmul(b, a) (Hamilton's product, [x, y, z, w]). */
export function qmul(p, q) {
  return [
    p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1],
    p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0],
    p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3],
    p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2],
  ];
}

/** The points of the orbifold the fold marks, folded: one for each class, where its first copy lies at t = 1. */
function foldedCorners(scene) {
  const seen = new Map();
  for (const c of scene.cones) if (!seen.has(c.cls)) seen.set(c.cls, { cls: c.cls, order: c.order, onMirror: c.onMirror, xy: [c.p[0], c.p[1]], z: c.p[2] });
  return [...seen.values()];
}
/** Which side of the folded sheet each piece of the tile is on: +1 toward +z (a flap), -1 (the base). By the piece's mean height. */
function sidesOf(scene) {
  const sum = new Map(), cnt = new Map(), { M, n, pos } = scene;
  for (let v = 0; v < n; v++) { const c = M.cell[v]; sum.set(c, (sum.get(c) || 0) + pos[3 * v + 2]); cnt.set(c, (cnt.get(c) || 0) + 1); }
  const side = new Map();
  for (const [c, s] of sum) side.set(c, s / cnt.get(c) >= 0 ? 1 : -1);
  return side;
}
/**
 * A polygon by its corners (in the order given, about their mean, which must lie inside): for a point, the sector
 * it is in (between corner k and the next) and its weights there: point = mean + al (P_k - mean) + be (P_k+1 - mean).
 * al + be is 1 on the rim.
 */
function sectorsOf(pts) {
  const n = pts.length, c = [0, 0];
  for (const p of pts) { c[0] += p[0] / n; c[1] += p[1] / n; }
  const rel = pts.map((p) => [p[0] - c[0], p[1] - c[1]]);
  // (corners in counter-clockwise order about the mean)
  const order = rel.map((p, i) => ({ i, a: Math.atan2(p[1], p[0]) })).sort((p, q) => p.a - q.a).map((o) => o.i);
  const det = order.map((i, k) => cross2(rel[i], rel[order[(k + 1) % n]]));
  return {
    c, order, n, convex: det.every((d) => d > 1e-12),
    at(x, y, out) {
      const d = [x - c[0], y - c[1]];
      let bk = 0, bal = 0, bbe = 0, bm = -Infinity;
      for (let k = 0; k < n; k++) {
        const P = rel[order[k]], Q = rel[order[(k + 1) % n]];
        const al = cross2(d, Q) / det[k], be = cross2(P, d) / det[k], m = Math.min(al, be);
        if (m > bm) { bm = m; bk = k; bal = al; bbe = be; }
      }
      out.k = bk; out.al = Math.max(0, bal); out.be = Math.max(0, bbe);
      return out;
    },
  };
}

/**
 * Where The Folding's coordinates lie on the page's figure, and how the first leg goes.
 *   fig   { pose, feats }: figure.js's pose of the surface as the stage shows it ({ pieces, centre, radius }), and
 *         model.js's featuresOf ([{ i, kind, order, color }])
 * -> null with no figure; else {
 *      kind    'morph': a ball whose ends are the cone points becomes the pillow, corner on spike;
 *              'plate': a plate of mirrors becomes the tile, corner on corner;
 *              'fade': the folded surface stands in the figure's place and the view fades between them
 *      sc, turn, cf, cw    a point p of The Folding is the world's cw + sc Q (p - cf), Q: x, y, z to U, V, N turned
 *                          by `turn` in the plane
 *      q       Q as a quaternion; toWorld(p, out), toFold(X, out)
 *      home    { c, r }: the page's frame of its figure (world), which the first leg starts in
 *      match   for each class of marked points, the page's feature it is (its index), or -1
 *    }
 * It maps the scene at t = 1 (mapUnfold) and keeps, for a motion, where every point starts (from) and ends (to).
 */
/**
 * How far a plate's rim is from its middle along the direction theta: contour, the rim's points { u, v } in order,
 * closed, about the middle (figure.js). The nearest crossing; 1 where there is none.
 */
export function rimAlong(contour, theta) {
  const ux = Math.cos(theta), uy = Math.sin(theta);
  let best = Infinity;
  for (let i = 0; i < contour.length; i++) {
    const p0 = contour[i], p1 = contour[(i + 1) % contour.length];
    const sx = p1.u - p0.u, sy = p1.v - p0.v, det = sx * uy - sy * ux;
    if (Math.abs(det) < 1e-12) continue;
    // (the middle + t (ux, uy) = p0 + k (sx, sy))
    const t = (sx * p0.v - sy * p0.u) / det, k = (ux * p0.v - uy * p0.u) / det;
    if (k < -1e-9 || k > 1 + 1e-9 || !(t > 1e-9)) continue;
    if (t < best) best = t;
  }
  return Number.isFinite(best) ? best : 1;
}

export function placeOnFigure(scene, fig) {
  const pose = fig && fig.pose, feats = (fig && fig.feats) || [];
  if (!scene || !pose || !pose.pieces || !pose.pieces.length || !(pose.radius > 0)) return null;
  mapUnfold(scene, 1);
  const corners = foldedCorners(scene), home = { c: [pose.centre[0], pose.centre[1], pose.centre[2]], r: pose.radius };
  const one = pose.pieces.length === 1 ? pose.pieces[0] : null;
  const planar = (X, c) => [(X[0] - c[0]) * PLANE_U[0] + (X[1] - c[1]) * PLANE_U[1] + (X[2] - c[2]) * PLANE_U[2], (X[0] - c[0]) * PLANE_V[0] + (X[1] - c[1]) * PLANE_V[1] + (X[2] - c[2]) * PLANE_V[2]];
  const orderOf = (f) => (feats[f] && Number.isFinite(feats[f].order) ? feats[f].order : 0);
  let kind = 'fade', M = null, dst = null, ball = null, plate = null;
  if (one && !one.shape && scene.group.fold === 'hinge' && corners.every((c) => !c.onMirror && Math.abs(c.z) < 1e-6 * scene.size + 1e-9)
    && one.ends.length === corners.length && one.ends.every((e) => e.kind === 'spike' && Math.abs(e.dir[1]) < 1e-3)) {
    // a ball whose ends are cone points on its ring: each corner of the pillow goes to the tip of its spike
    dst = one.ends.map((e) => ({ order: orderOf(e.f), f: e.f, xy: planar([one.c[0] + (one.R + e.h) * e.dir[0], one.c[1] + (one.R + e.h) * e.dir[1], one.c[2] + (one.R + e.h) * e.dir[2]], one.c), end: e }));
    M = bestMatch(corners, dst);
    if (M) { kind = 'morph'; ball = one; }
  } else if (one && one.shape === 'plate' && one.plate && scene.group.fold === 'disc' && corners.every((c) => c.onMirror)) {
    const cps = (one.plate.cornerPts || []).filter((cp) => !cp.ideal);
    if (cps.length === corners.length && !(one.plate.interiorCones || []).length) {
      // (figure.js numbers a plate's corners as model.js numbers the features that are corners)
      const cornerFeats = feats.filter((x) => x.kind === 'corner');
      dst = cps.map((cp, i) => ({ order: cp.order, f: cornerFeats[cp.idx] ? cornerFeats[cp.idx].i : (cornerFeats[i] ? cornerFeats[i].i : -1), xy: planar([one.c[0] + cp.p[0], one.c[1] + cp.p[1], one.c[2] + cp.p[2]], one.c) }));
      M = bestMatch(corners, dst);
      if (M) { kind = 'plate'; plate = one; }
    }
  } else if (one && one.shape === 'plate' && one.plate && scene.group.fold === 'hinge') {
    const cps = (one.plate.cornerPts || []).filter((cp) => !cp.ideal);
    const ics = one.plate.interiorCones || [];
    const mirCorners = corners.filter((c) => c.onMirror);
    const coneCorners = corners.filter((c) => !c.onMirror);
    if (cps.length === 2 && ics.length === 1 && mirCorners.length === 2 && coneCorners.length === 1
      && cps.every((cp) => cp.order === mirCorners[0].order) && ics[0].order === coneCorners[0].order
      && one.plate.contour && one.plate.contour.length >= 3) {
      const cf = scene.frame.center, cw = home.c.slice();
      const sc = (STAND_IN * home.r) / scene.frame.radius;
      const ax = PLANE_U.slice(), ay = PLANE_V.slice(), az = PLANE_N;
      const toWorld = (p, out = [0, 0, 0]) => {
        const x = (p[0] - cf[0]) * sc, y = (p[1] - cf[1]) * sc, z = (p[2] - cf[2]) * sc;
        out[0] = cw[0] + x * ax[0] + y * ay[0] + z * az[0]; out[1] = cw[1] + x * ax[1] + y * ay[1] + z * az[1]; out[2] = cw[2] + x * ax[2] + y * ay[2] + z * az[2];
        return out;
      };
      const toFold = (X, out = [0, 0, 0]) => {
        const d = [X[0] - cw[0], X[1] - cw[1], X[2] - cw[2]];
        out[0] = cf[0] + dot3(d, ax) / sc; out[1] = cf[1] + dot3(d, ay) / sc; out[2] = cf[2] + dot3(d, az) / sc;
        return out;
      };
      const cornerFeats = feats.filter((x) => x.kind === 'corner');
      const cpSorted = cps.slice().sort((a, b) => b.u - a.u);
      const mirSorted = mirCorners.slice().sort((a, b) => b.z - a.z);
      const matchCP = new Map();
      mirSorted.forEach((c, k) => {
        const cp = cpSorted[k];
        const ft = cornerFeats[cp.idx] || cornerFeats[k];
        matchCP.set(c.cls, ft ? ft.i : -1);
      });
      matchCP.set(coneCorners[0].cls, ics[0].f);

      const cx0 = coneCorners[0].xy[0], cy0 = coneCorners[0].xy[1];
      const mx0 = mirCorners[0].xy[0], my0 = mirCorners[0].xy[1];
      const dx = mx0 - cx0, dy = my0 - cy0;
      if (Math.abs(dx) > 1e-9 && Math.abs(dy) > 1e-9) {
        const contour = one.plate.contour;
        // (the plate's own rim. Until Wed 9 Dec 2026 this was a circle of radius 1 whatever the plate: the crossing
        // was worked out with its sign wrong and the farthest was kept, so the sheet began as a disc wider than
        // the figure it stood on, and the figure showed through it as it faded)
        const rayR = (theta) => rimAlong(contour, theta);
        const ic = ics[0], dome = Number.isFinite(one.plate.dome) ? one.plate.dome : 0;
        const hemi = !!one.plate.hemisphere, side = sidesOf(scene);
        const sideOf = (cell, z) => (side.has(cell) ? side.get(cell) : z >= 0 ? 1 : -1);
        const tmp = [0, 0, 0], W = [0, 0, 0];
        const startCP = (x, y, sd, out) => {
          const s = Math.max(0, Math.min(1, (x - cx0) / dx));
          const t = Math.max(0, Math.min(1, (y - cy0) / dy));
          const r = Math.max(s, t);
          const alpha = r > 1e-12 ? (Math.PI / 2) * ((s - t) / r) : 0;
          const theta = sd >= 0 ? alpha : Math.PI - alpha;
          const rb = rayR(theta);
          const u = (1 - r) * ic.u + r * rb * Math.cos(theta);
          const v = (1 - r) * ic.v + r * rb * Math.sin(theta);
          const domeH = hemi ? dome * Math.sqrt(Math.max(0, 1 - r * r)) : dome * (1 - r * r);
          const dc = Math.hypot(u - ic.u, v - ic.v);
          const spikeH = dc < ic.r0 ? ic.h * Math.pow(1 - dc / ic.r0, 1.5) : 0;
          const h = domeH + spikeH;
          W[0] = one.c[0] + u * PLANE_U[0] + v * PLANE_V[0] + h * PLANE_N[0];
          W[1] = one.c[1] + u * PLANE_U[1] + v * PLANE_V[1] + h * PLANE_N[1];
          W[2] = one.c[2] + u * PLANE_U[2] + v * PLANE_V[2] + h * PLANE_N[2];
          return toFold(W, out);
        };
        const pairCP = (arr, cellAt) => {
          const to = Float32Array.from(arr), from = new Float32Array(arr.length);
          for (let k = 0, i = 0; k < arr.length; k += 3, i++) {
            startCP(arr[k], arr[k + 1], sideOf(cellAt(i), arr[k + 2]), tmp);
            from[k] = tmp[0]; from[k + 1] = tmp[1]; from[k + 2] = tmp[2];
          }
          return { arr, from, to };
        };
        const sets = [pairCP(scene.pos, (v) => scene.M.cell[v])];
        for (const e of scene.edges) sets.push(pairCP(e.out, (i) => (e.cells ? e.cells[i] : -1)));
        for (const c of scene.creases) sets.push(pairCP(c.out, () => c.cell));
        for (const c of scene.cuts) sets.push(pairCP(c.out, (i) => (c.cells ? c.cells[i] : -1)));
        for (const c of scene.cones) sets.push(pairCP(c.p, () => c.cell));
        return { kind: 'cone-plate', sc, turn: 0, cf: [cf[0], cf[1], 0], cw, q: quatOfFrame(ax, ay, az), toWorld, toFold, home, match: matchCP, id: scene.id, err: 0, sets };
      }
    }
  }
  const match = new Map();
  // The folded surface stands where the figure does, somewhat smaller than its frame: what the view fades to where
  // there is no matching. Its marked points take the features of their kind and order; and it is turned in the
  // plane, about its middle, so that they stand as near as a turn brings them to where the figure has those
  // features (the tips of its spikes, a plate's corners and the cone points on it). Of two points of one kind and
  // order, each takes the feature that asks the lesser turn of the whole. With nothing to go by: STAND_TURN.
  const standIn = () => {
    const F = scene.frame, sc = (STAND_IN * home.r) / F.radius, cf = F.center.slice(), cw = home.c.slice();
    const marks = [];
    for (const p of pose.pieces) {
      for (const e of p.ends || []) if (e.kind === 'spike' && Number.isInteger(e.f) && e.tip) marks.push({ f: e.f, kind: 'cone', order: orderOf(e.f), xy: planar(e.tip, cw) });
      if (!p.plate) continue;
      const cornerFeats = feats.filter((x) => x.kind === 'corner');
      (p.plate.cornerPts || []).forEach((cp, i) => {
        const ft = cornerFeats[cp.idx] || cornerFeats[i];
        if (!cp.ideal && ft) marks.push({ f: ft.i, kind: 'corner', order: cp.order, xy: planar([p.c[0] + cp.p[0], p.c[1] + cp.p[1], p.c[2] + cp.p[2]], cw) });
      });
      for (const ic of p.plate.interiorCones || []) if (Number.isInteger(ic.f) && ic.tip) marks.push({ f: ic.f, kind: 'cone', order: ic.order, xy: planar([p.c[0] + ic.tip[0], p.c[1] + ic.tip[1], p.c[2] + ic.tip[2]], cw) });
    }
    // (the figure's handles: each where the middle of its tube's line is, the far end of its loop; and the
    // surface's own, where it says they stand when it is closed: scene.anchors, unfold-handle.js. They take part in
    // the turn, and in nothing else.)
    for (const tb of pose.tubes || []) if (tb && tb.path && tb.path.length > 2) marks.push({ f: -1, kind: 'handle', order: 0, xy: planar(tb.path[tb.path.length >> 1], cw) });
    const src = corners.map((c) => ({ c, a: [(c.xy[0] - cf[0]) * sc, (c.xy[1] - cf[1]) * sc], want: c.onMirror ? 'corner' : 'cone' }));
    for (const h of scene.anchors || []) if (h && h.kind === 'handle') src.push({ c: { cls: -1, order: 0 }, a: [(h.xy[0] - cf[0]) * sc, (h.xy[1] - cf[1]) * sc], want: 'handle' });
    let best = null;
    const pick = new Array(src.length).fill(-1), used = new Array(marks.length).fill(false);
    /** One way of giving the points to the marks (pick), weighed: the turn it asks, and what the turn leaves. */
    const judge = () => {
      let S = 0, C = 0, aa = 0, bb = 0, got = 0;
      for (let i = 0; i < src.length; i++) {
        if (pick[i] < 0) continue;
        const a = src[i].a, b = marks[pick[i]].xy;
        S += cross2(a, b); C += a[0] * b[0] + a[1] * b[1]; aa += a[0] * a[0] + a[1] * a[1]; bb += b[0] * b[0] + b[1] * b[1]; got++;
      }
      // (what a turn can do nothing about counts for no turn: two points one over the other, a point in the middle)
      const lever = Math.hypot(S, C), turn = lever > 1e-6 * (aa + bb) + 1e-12 ? Math.atan2(S, C) : 0, err = aa + bb - 2 * lever;
      if (!best || got > best.got || (got === best.got && (err < best.err - 1e-9 || (Math.abs(err - best.err) <= 1e-9 && Math.abs(turn) < Math.abs(best.turn) - 1e-9)))) best = { got, err, turn, pick: pick.slice() };
    };
    const walk = (k) => {
      if (k === src.length) { judge(); return; }
      let any = false;
      for (let j = 0; j < marks.length; j++) {
        if (used[j] || marks[j].kind !== src[k].want || marks[j].order !== src[k].c.order) continue;
        any = true; used[j] = true; pick[k] = j; walk(k + 1); used[j] = false; pick[k] = -1;
      }
      if (!any) walk(k + 1);
    };
    // (every way of giving the points to the marks is tried: for a dozen points of one kind that is hundreds of
    // millions of ways. Past WAYS_MOST only the ways that keep the order round the middle are tried, one for each
    // step round: the points and the marks, each in the order they stand in, like onto like.)
    let ways = 1;
    const free = new Map();
    for (const sr of src) {
      const key = sr.want + ':' + sr.c.order, m = free.has(key) ? free.get(key) : marks.filter((x) => x.kind === sr.want && x.order === sr.c.order).length;
      ways *= Math.max(1, m); free.set(key, m - 1);
    }
    if (ways <= WAYS_MOST) walk(0);
    else if (src.length === marks.length) {
      const n = src.length, round = (list, at) => list.map((x, i) => ({ i, a: Math.atan2(at(x)[1], at(x)[0]) })).sort((p, q) => p.a - q.a).map((o) => o.i);
      const si = round(src, (x) => x.a), mi = round(marks, (x) => x.xy);
      for (let step = 0; step < n; step++) {
        let like = true;
        for (let i = 0; i < n && like; i++) { const sr = src[si[i]], mk = marks[mi[(i + step) % n]]; like = mk.kind === sr.want && mk.order === sr.c.order; pick[si[i]] = mi[(i + step) % n]; }
        if (like) judge();
      }
      pick.fill(-1);
    }
    match.clear();
    // (a point whose place on the figure is not known still takes a feature of its kind and order, for its colour)
    const left = feats.map((x) => x);
    if (best) src.forEach((sr, i) => { if (sr.want !== 'handle' && best.pick[i] >= 0) { const f = marks[best.pick[i]].f; match.set(sr.c.cls, f); const k = left.findIndex((x) => x && x.i === f); if (k >= 0) left[k] = null; } });
    for (const sr of src) {
      if (sr.want === 'handle' || match.has(sr.c.cls)) continue;
      const k = left.findIndex((x) => x && x.kind === sr.want && x.order === sr.c.order);
      match.set(sr.c.cls, k >= 0 ? left[k].i : -1);
      if (k >= 0) left[k] = null;
    }
    // (scene.standTurn: a surface that says how it stands itself: unfold-handle.js, its first handle on top)
    const turn = best && best.got ? best.turn : Number.isFinite(scene.standTurn) ? scene.standTurn : STAND_TURN[scene.group.fold] || 0;
    return similarity('fade', sc, turn, cf, cw);
  };
  const similarity = (kind2, sc, turn, cf, cw) => {
    const ct = Math.cos(turn), st = Math.sin(turn);
    const ax = [ct * PLANE_U[0] + st * PLANE_V[0], ct * PLANE_U[1] + st * PLANE_V[1], ct * PLANE_U[2] + st * PLANE_V[2]];
    const ay = [-st * PLANE_U[0] + ct * PLANE_V[0], -st * PLANE_U[1] + ct * PLANE_V[1], -st * PLANE_U[2] + ct * PLANE_V[2]];
    const az = PLANE_N;
    const toWorld = (p, out = [0, 0, 0]) => {
      const x = (p[0] - cf[0]) * sc, y = (p[1] - cf[1]) * sc, z = (p[2] - cf[2]) * sc;
      out[0] = cw[0] + x * ax[0] + y * ay[0] + z * az[0]; out[1] = cw[1] + x * ax[1] + y * ay[1] + z * az[1]; out[2] = cw[2] + x * ax[2] + y * ay[2] + z * az[2];
      return out;
    };
    const toFold = (X, out = [0, 0, 0]) => {
      const d = [X[0] - cw[0], X[1] - cw[1], X[2] - cw[2]];
      out[0] = cf[0] + dot3(d, ax) / sc; out[1] = cf[1] + dot3(d, ay) / sc; out[2] = cf[2] + dot3(d, az) / sc;
      return out;
    };
    return { kind: kind2, sc, turn, cf, cw, q: quatOfFrame(ax, ay, az), toWorld, toFold, home, match, id: scene.id, err: M ? M.fit.err : 0, sets: null };
  };
  // ---- a plate with one cone and one corner on its rim (4∗2, 3∗3). The folded sheet is a triangle of two leaves:
  // the cone O at one corner, the plate's corner V at another, and at the third, K, the fold O–K meets the mirror
  // K–V. The leaves are joined along the fold and zipped along O–V. On the plate the zip is the line from the cone
  // to the corner's tip, the fold the line from the cone to the rim across from the tip, and the mirror is the
  // rim: the base leaf starts on the half of the plate to the fold's side of that line, the flap on the other
  // half, and comes over. (His notes of Tue 8 Dec 2026, 13:57 and 14:30, the second on 4∗2: "the morphing from
  // that surface to when I start folding, the morphing is kind of bad". It was a cross-fade between two figures
  // of one place: the cone in the middle of the one and at a corner of the other.)
  if (!M && !scene.hyp && one && one.shape === 'plate' && one.plate && scene.group.fold === 'hinge') {
    const pl = one.plate, cps = (pl.cornerPts || []).filter((cp) => !cp.ideal), ics = pl.interiorCones || [], contour = pl.contour;
    const mir = corners.filter((c) => c.onMirror), con = corners.filter((c) => !c.onMirror);
    if (cps.length === 1 && ics.length === 1 && mir.length === 1 && con.length === 1 && cps[0].order === mir[0].order && ics[0].order === con[0].order
      && contour && contour.length >= 3 && !pl.round) {
      const O = con[0].xy, V = mir[0].xy, ex = V[0] - O[0], ey = V[1] - O[1], el = Math.hypot(ex, ey);
      // (K: the point of the sheet farthest from the line O–V)
      let kx = 0, ky = 0, far = 0;
      for (let v = 0; v < scene.n; v++) {
        const x = scene.pos[3 * v] - O[0], y = scene.pos[3 * v + 1] - O[1], d = Math.abs(ex * y - ey * x);
        if (d > far) { far = d; kx = x; ky = y; }
      }
      const det = ex * ky - ey * kx;
      if (el > 1e-9 && Math.abs(det) > 1e-6 * el * el) {
        // (where the sheet stands at the end: as the stand-in does, turned so that its two points are near the figure's)
        const base = standIn(), ic = ics[0], tip = Math.atan2(cps[0].v, cps[0].u), way = det > 0 ? 1 : -1;
        const side = sidesOf(scene), sideOf = (cell, z) => (side.has(cell) ? side.get(cell) : z >= 0 ? 1 : -1);
        const dome = Number.isFinite(pl.dome) ? pl.dome : 0, hemi = !!pl.hemisphere;
        let maxR2 = 0.25;
        for (const q of contour) maxR2 = Math.max(maxR2, q.u * q.u + q.v * q.v);
        const thMax = 1.28, sinMax = Math.sin(thMax), Rcap = 1 / sinMax, zOff = Rcap * Math.cos(thMax);
        const tmp = [0, 0, 0], W = [0, 0, 0];
        const start = (x, y, sd, out) => {
          // (the point is O + a (V - O) + b (K - O): a + b is 1 on the mirror, b / (a + b) goes from the zip to the fold)
          const px = x - O[0], py = y - O[1];
          const a = Math.max(0, (px * ky - py * kx) / det), b = Math.max(0, (ex * py - ey * px) / det);
          const r = Math.min(1, a + b), w = a + b > 1e-12 ? b / (a + b) : 0;
          // (the leaf toward the eye keeps its sense on the plate, and the leaf under it lies there turned over: both
          // show the side the figure shows)
          const theta = tip + (sd < 0 ? -way : way) * Math.PI * w, rb = rimAlong(contour, theta);
          const u = (1 - r) * ic.u + r * rb * Math.cos(theta), v = (1 - r) * ic.v + r * rb * Math.sin(theta);
          // (the plate's own height there, as its mesh has it: gl3-mesh.js; and the cone's spike)
          const dc = Math.hypot(u - ic.u, v - ic.v), spike = dc < ic.r0 ? ic.h * Math.pow(1 - dc / ic.r0, 1.5) : 0;
          const h = (hemi ? (Rcap * Math.cos(Math.asin(Math.min(1, r * sinMax))) - zOff) * (dome / Math.max(0.1, Rcap - zOff)) : dome * Math.max(0, 1 - 0.55 * ((u * u + v * v) / maxR2)) * (1 - Math.pow(r, 3.2))) + spike;
          W[0] = one.c[0] + u * PLANE_U[0] + v * PLANE_V[0] + h * PLANE_N[0];
          W[1] = one.c[1] + u * PLANE_U[1] + v * PLANE_V[1] + h * PLANE_N[1];
          W[2] = one.c[2] + u * PLANE_U[2] + v * PLANE_V[2] + h * PLANE_N[2];
          return base.toFold(W, out);
        };
        const pair = (arr, cellAt) => {
          const to = Float32Array.from(arr), from = new Float32Array(arr.length);
          for (let k = 0, i = 0; k < arr.length; k += 3, i++) { start(arr[k], arr[k + 1], sideOf(cellAt(i), arr[k + 2]), tmp); from[k] = tmp[0]; from[k + 1] = tmp[1]; from[k + 2] = tmp[2]; }
          return { arr, from, to };
        };
        const sets = [pair(scene.pos, (v) => scene.M.cell[v])];
        for (const e of scene.edges) sets.push(pair(e.out, (i) => (e.cells ? e.cells[i] : -1)));
        for (const c of scene.creases) sets.push(pair(c.out, () => c.cell));
        for (const c of scene.cuts) sets.push(pair(c.out, (i) => (c.cells ? c.cells[i] : -1)));
        for (const c of scene.cones) sets.push(pair(c.p, () => c.cell));
        return { ...base, kind: 'cone-plate', err: 0, sets };
      }
    }
  }
  if (!M) return standIn();
  const f = M.fit, o = ball ? ball.c : plate.c;
  corners.forEach((c, k) => match.set(c.cls, dst[M.perm[k]].f));
  const place = similarity(kind, f.s, f.turn, [f.ca[0], f.ca[1], 0], [o[0] + f.cb[0] * PLANE_U[0] + f.cb[1] * PLANE_V[0], o[1] + f.cb[0] * PLANE_U[1] + f.cb[1] * PLANE_V[1], o[2] + f.cb[0] * PLANE_U[2] + f.cb[1] * PLANE_V[2]]);
  const toFold = place.toFold;

  // ---- a motion: where every point of the folded sheet starts, on the page's figure
  const src = sectorsOf(corners.map((c) => c.xy)), at = { k: 0, al: 0, be: 0 };
  if (!src.convex) return standIn();
  const side = sidesOf(scene), tmp = [0, 0, 0], W = [0, 0, 0];
  // the targets of the corners, in the source's order round its rim
  const tgt = src.order.map((i) => dst[M.perm[i]]);
  let start;
  if (ball) {
    // On the ball a point of the pillow at the rim's share u of the way out, between corners k and k + 1, lies the
    // share u of a quarter circle from the pole (the front pole for a flap, the back for the base), at the azimuth
    // that is as far between the two spikes. The rim is the ring, and each corner its spike's tip.
    const psi = tgt.map((d) => Math.atan2(d.end.dir[0] * PLANE_V[0] + d.end.dir[1] * PLANE_V[1] + d.end.dir[2] * PLANE_V[2], d.end.dir[0] * PLANE_U[0] + d.end.dir[1] * PLANE_U[1] + d.end.dir[2] * PLANE_U[2]));
    const dpsi = psi.map((p, k) => { let d = psi[(k + 1) % psi.length] - p; while (d <= 0) d += 2 * Math.PI; return d; });
    if (Math.abs(dpsi.reduce((s, d) => s + d, 0) - 2 * Math.PI) > 1e-6) return standIn();      // (the spikes go round the other way)
    const spikes = ball.ends.map((e) => ({ dir: e.dir, th0: e.th0, h: e.h }));
    start = (x, y, sd, out) => {
      src.at(x, y, at);
      const u = Math.min(1, at.al + at.be), tau = at.al + at.be > 1e-12 ? at.be / (at.al + at.be) : 0;
      const az2 = psi[at.k] + tau * dpsi[at.k], th = (u * Math.PI) / 2, sn = Math.sin(th), cs = Math.cos(th) * (sd < 0 ? -1 : 1);
      const ca = Math.cos(az2), sa = Math.sin(az2);
      const d = [cs * PLANE_N[0] + sn * (ca * PLANE_U[0] + sa * PLANE_V[0]), cs * PLANE_N[1] + sn * (ca * PLANE_U[1] + sa * PLANE_V[1]), cs * PLANE_N[2] + sn * (ca * PLANE_U[2] + sa * PLANE_V[2])];
      let r = ball.R;
      for (const e of spikes) { const g = Math.acos(Math.max(-1, Math.min(1, dot3(d, e.dir)))); if (g < e.th0) r += e.h * Math.pow(1 - g / e.th0, 1.5); }
      W[0] = ball.c[0] + r * d[0]; W[1] = ball.c[1] + r * d[1]; W[2] = ball.c[2] + r * d[2];
      return toFold(W, out);
    };
  } else {
    // On the plate the tile's sectors go to the plate's own, corner to corner, and the plate's dome stands over them.
    const T = tgt.map((d) => d.xy), tc = [0, 0];
    for (const p of T) { tc[0] += p[0] / T.length; tc[1] += p[1] / T.length; }
    const dome = Number.isFinite(plate.plate.dome) ? plate.plate.dome : 0;
    start = (x, y, sd, out) => {
      src.at(x, y, at);
      const P = T[at.k], Q = T[(at.k + 1) % T.length], u = Math.min(1, at.al + at.be);
      const px = tc[0] + at.al * (P[0] - tc[0]) + at.be * (Q[0] - tc[0]), py = tc[1] + at.al * (P[1] - tc[1]) + at.be * (Q[1] - tc[1]), h = dome * (1 - u * u);
      W[0] = plate.c[0] + px * PLANE_U[0] + py * PLANE_V[0] + h * PLANE_N[0]; W[1] = plate.c[1] + px * PLANE_U[1] + py * PLANE_V[1] + h * PLANE_N[1]; W[2] = plate.c[2] + px * PLANE_U[2] + py * PLANE_V[2] + h * PLANE_N[2];
      return toFold(W, out);
    };
  }
  const sideOf = (cell, z) => (side.has(cell) ? side.get(cell) : z >= 0 ? 1 : -1);
  const pair = (arr, cellAt) => {
    const to = Float32Array.from(arr), from = new Float32Array(arr.length);
    for (let k = 0, i = 0; k < arr.length; k += 3, i++) { start(arr[k], arr[k + 1], sideOf(cellAt(i), arr[k + 2]), tmp); from[k] = tmp[0]; from[k + 1] = tmp[1]; from[k + 2] = tmp[2]; }
    return { arr, from, to };
  };
  const sets = [pair(scene.pos, (v) => scene.M.cell[v])];
  for (const e of scene.edges) sets.push(pair(e.out, (i) => (e.cells ? e.cells[i] : -1)));
  for (const c of scene.creases) sets.push(pair(c.out, () => c.cell));
  for (const c of scene.cuts) sets.push(pair(c.out, (i) => (c.cells ? c.cells[i] : -1)));
  for (const c of scene.cones) sets.push(pair(c.p, () => c.cell));
  place.sets = sets;
  return place;
}

/**
 * How much of each picture shows at w of the first leg, and how the sheet looks:
 *   shape   0 the page's figure, 1 the folded surface (a motion; a stand-in is always 1)
 *   guest   how strong The Folding's picture is;   page   how strong the page's own figure is
 *   tone    how much of the print's second tone shows
 * A motion: the sheet comes up on the figure, which it lies on point for point, and only then moves; the print comes
 * last, when the motifs are no longer stretched. A stand-in: one picture fades into the other, both nearly whole in
 * the middle so that the ground never shows through the two.
 */
export function leadLook(place, w) {
  const x = clamp01(w);
  if (!place) return { shape: 1, guest: 1, page: 0, tone: 1 };
  if (place.kind === 'fade') return { shape: 1, guest: smooth(x / 0.7), page: 1 - smooth((x - 0.3) / 0.7), tone: 1 };
  return { shape: smooth((x - 0.22) / 0.78), guest: smooth(x / 0.28), page: 1 - smooth((x - 0.1) / 0.3), tone: smooth((x - 0.55) / 0.45) };
}

/**
 * The first leg at w: the scene's points (its sheet, lines and marks) between the page's figure and the folded
 * surface. For a stand-in it is the folded surface throughout. Fills what mapUnfold fills.
 */
export function mapLead(scene, place, w) {
  if (scene.t !== 1) mapUnfold(scene, 1);                                    // (the lines' looks, the count of bad points: the folded scene's)
  if (!place || !place.sets) return scene;
  const s = leadLook(place, w).shape;
  for (const set of place.sets) {
    const { arr, from, to } = set;
    for (let k = 0; k < arr.length; k++) arr[k] = from[k] + (to[k] - from[k]) * s;
  }
  scene.frame = frameOf(scene.pos, scene.n, scene.size);
  return scene;
}

/**
 * What the Surface's camera is to hold, in the world's measure, while The Folding's picture stands in it: the page's
 * own frame of its figure, grown to hold every point of the picture with `pad` of room round it.
 *   pos, n   the picture's points, in The Folding's coordinates (a scene's pos, a tiling's)
 *   pad      how much wider than the picture the frame is to be where the picture is what widens it (1: none)
 * -> { c, r }
 * While the picture is inside the page's frame the answer is that frame, to the last digit: the eye does not move
 * when the view opens, nor through the first leg of a figure that fills its frame less than `pad` asks. Past that it
 * is the sphere about the middle of the box of the two together (the page's frame and the picture, in The Folding's
 * own axes) that holds both: as The Folding frames its own pictures, about the middle of their box, once the picture
 * has outgrown the figure. It is a continuous function of where the points are, whatever their order (the sheet and
 * the pattern are two meshes of one tile), and so of the scrubber alone: never of time.
 */
export function frameFor(place, pos, n, pad = 1) {
  const k = Math.max(1, pad), f = frameIn(place, pos, n, k);
  return f.home ? { c: place.home.c.slice(), r: place.home.r } : { c: place.toWorld(f.c), r: f.r * k * place.sc };
}
/** frameFor's sphere before its room is added, in The Folding's coordinates: { c, r, home: it is the page's own frame }. */
function frameIn(place, pos, n, k) {
  const c0 = place.toFold(place.home.c), r0 = place.home.r / (place.sc * k), e = 3 * n;
  let x0 = c0[0] - r0, x1 = c0[0] + r0, y0 = c0[1] - r0, y1 = c0[1] + r0, z0 = c0[2] - r0, z1 = c0[2] + r0, out = 0;
  for (let i = 0; i < e; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2], dx = x - c0[0], dy = y - c0[1], dz = z - c0[2];
    if (dx * dx + dy * dy + dz * dz > r0 * r0) out++;
    if (x < x0) x0 = x; else if (x > x1) x1 = x;
    if (y < y0) y0 = y; else if (y > y1) y1 = y;
    if (z < z0) z0 = z; else if (z > z1) z1 = z;
  }
  if (!out) return { c: c0, r: r0, home: true };
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  let d2 = 0;
  for (let i = 0; i < e; i += 3) {
    const dx = pos[i] - c[0], dy = pos[i + 1] - c[1], dz = pos[i + 2] - c[2], q = dx * dx + dy * dy + dz * dz;
    if (q > d2) d2 = q;
  }
  return { c, r: Math.max(Math.sqrt(d2), r0 + Math.hypot(c[0] - c0[0], c[1] - c0[1], c[2] - c0[2])), home: false };
}

// ---- the eye over the pattern ---------------------------------------------------------------------------------------
// The copies come out of one another through the air (a mirror's copy turns over under the paper, a turn's swings
// round its point), a layer at a time, so the sphere about what is shown swells and sinks and shifts with every copy:
// held as it is, the picture would shake (a tenth of its size from one frame to the next at its worst, and three
// times the way it has to go in all). The Folding eases its camera after that sphere in time. Here the eye is a
// function of the scrubber alone (nothing may move while the thumb is still, and the same place of the rail is the
// same picture whichever way one came to it), so the way is made smooth in the scrubber instead:
//   - one line: from the frame of the flat tile to the frame of the whole pattern, the spheres between nested, each
//     in the next (the centre goes as the radius grows);
//   - never forward: the eye is where the least sphere of that family is that has held every copy so far;
//   - a pace with a limit: it sets out before a layer does, so that it need never go faster than EYE_PACE of the
//     whole way in the pattern's half of the scrubber. The way is measured as the eye sees it, by the logarithm of
//     the radius: equal steps are equal changes of the picture's size.
/** The most of the eye's whole way over the pattern that it goes in the pattern's half of the scrubber, were it kept up. */
export const EYE_PACE = 2.2;
/** In how many steps the pattern's half is measured, and the share of it over which the eye takes up its pace from rest. */
const EYE_STEPS = 240, EYE_START = 0.015;
const REST_PLACE = Object.freeze({ A: Object.freeze({ a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }), kind: 'rest', s: 1, lift: 0, axis: null });
/** The corners of the convex hull of n points of the plane (x0, y0, x1, y1, ...): what of a tile can be outermost. */
function hullOf(xy, n) {
  const idx = Array.from({ length: n }, (_, i) => i).sort((p, q) => xy[2 * p] - xy[2 * q] || xy[2 * p + 1] - xy[2 * q + 1]);
  const cr = (o, a, b) => (xy[2 * a] - xy[2 * o]) * (xy[2 * b + 1] - xy[2 * o + 1]) - (xy[2 * a + 1] - xy[2 * o + 1]) * (xy[2 * b] - xy[2 * o]);
  const lower = [], upper = [];
  for (const i of idx) { while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], i) <= 0) lower.pop(); lower.push(i); }
  for (let j = idx.length - 1; j >= 0; j--) { const i = idx[j]; while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], i) <= 0) upper.pop(); upper.push(i); }
  lower.pop(); upper.pop();
  return lower.concat(upper).map((i) => [xy[2 * i], xy[2 * i + 1]]);
}
const eyes = new WeakMap();
/**
 * The eye's way over the pattern of a scene standing at `place`, with `pad` of room: made once for a place and a pad.
 * -> { F0: { c, r }, dc, dr, rho, g: Float32Array(EYE_STEPS + 1), k }: the frame of the tile, the way to the frame of
 *    the pattern, and how far along it (0 .. 1, by the logarithm of the radius) the eye is at each step of u.
 * A copy is the image of the tile by a map that is affine on it (its turn or slide seen from above, and a height
 * that is a share of its distance from an axis it lies on one side of), so what is outermost of it is the image of a
 * corner of the tile's hull: those are the points measured, not the mesh.
 */
export function eyeOverPattern(scene, place, pad = 1) {
  const k = Math.max(1, pad), was = eyes.get(place);
  if (was && was.k === k && was.scene === scene) return was;
  const T = tilingOf(scene), plan = T.plan;
  if (scene.t !== 0) mapUnfold(scene, 0);
  const F0 = frameIn(place, scene.pos, scene.n, k);                         // (the frame at the flat tile, as frameFor has it)
  if (!T.hull) T.hull = hullOf(T.xy, T.nv);
  const H = T.hull, buf = new Float32Array(3 * T.copies.length * H.length), out = [0, 0, 0];
  const at = (u) => {
    const tau = clamp01(u) * plan.T;
    let m = 0;
    for (const c of T.copies) {
      const pl = c.index === 0 ? REST_PLACE : copyPlace(plan, c, tau, T.size, T.dipOf);
      if (!pl) continue;
      for (const h of H) { placePoint(pl, h[0], h[1], out); buf[m++] = out[0]; buf[m++] = out[1]; buf[m++] = out[2]; }
    }
    return m;
  };
  const F1 = frameIn(place, buf, at(1) / 3, k);
  const dc = [F1.c[0] - F0.c[0], F1.c[1] - F0.c[1], F1.c[2] - F0.c[2]], dl = Math.hypot(dc[0], dc[1], dc[2]);
  const dr = Math.max(F1.r, F0.r + dl) - F0.r, rho = (F0.r + dr) / F0.r, g = new Float32Array(EYE_STEPS + 1);
  const eye = { scene, k, F0, dc, dr, rho, g };
  eyes.set(place, eye);
  if (!(dr > 1e-9 * F0.r)) return eye;                                       // (a pattern no wider than its tile: the eye stays)
  // the least sphere of the family that holds a point: (dl^2 - dr^2) x^2 - 2 B x + C = 0, its root from 0 on
  const A = dl * dl - dr * dr, c0 = F0.c, r0 = F0.r, lg = Math.log(rho);
  for (let i = 1; i <= EYE_STEPS; i++) {
    const m = at(i / EYE_STEPS);
    let x = 0;
    for (let o = 0; o < m; o += 3) {
      const px = buf[o] - c0[0], py = buf[o + 1] - c0[1], pz = buf[o + 2] - c0[2], C = px * px + py * py + pz * pz - r0 * r0;
      if (C <= 0) continue;
      const B = px * dc[0] + py * dc[1] + pz * dc[2] + r0 * dr, den = B + Math.sqrt(Math.max(0, B * B - A * C)), q = den > 0 ? C / den : 1;
      if (q > x) x = q;
    }
    // (a copy in the air may pass the last sphere: the eye does not go past the pattern for it)
    g[i] = Math.max(g[i - 1], Math.log(1 + Math.min(1, x) * (rho - 1)) / lg);
  }
  const raw = Float32Array.from(g);
  for (let i = EYE_STEPS - 1; i >= 0; i--) g[i] = Math.max(g[i], g[i + 1] - EYE_PACE / EYE_STEPS);
  // It leaves the tile's frame from rest. The first copies double the picture, which is a good part of the whole
  // way, and no pace within the limit is ahead of them from a standing start: so from the tile the eye goes at the
  // least steady pace that holds every copy (M u, taken up softly over EYE_START: M u^2 / (u + EYE_START)), until
  // that meets the way laid above.
  let M = 0;
  for (let i = 1; i <= EYE_STEPS; i++) { const u = i / EYE_STEPS; M = Math.max(M, (raw[i] * (u + EYE_START)) / (u * u)); }
  for (let i = 0; i <= EYE_STEPS; i++) { const u = i / EYE_STEPS; g[i] = Math.min(g[i], (M * u * u) / (u + EYE_START)); }
  eye.pace = M;
  return eye;
}
/** frameFor over the pattern at u (0 the tile alone, 1 every copy made): { c, r } in the world's measure. */
export function frameOverPattern(scene, place, pad, u) {
  if (scene.hyp) return frameOverPatternHyp(scene, place, pad, u, frameIn);
  const E = eyeOverPattern(scene, place, pad), x = clamp01(u) * EYE_STEPS, i = Math.min(EYE_STEPS - 1, Math.floor(x));
  const g = E.g[i] + (E.g[i + 1] - E.g[i]) * (x - i);
  if (!(g > 0)) return E.F0.home ? { c: place.home.c.slice(), r: place.home.r } : { c: place.toWorld(E.F0.c), r: E.F0.r * E.k * place.sc };
  const lam = E.rho > 1 + 1e-9 ? (Math.pow(E.rho, g) - 1) / (E.rho - 1) : g;
  return { c: place.toWorld([E.F0.c[0] + lam * E.dc[0], E.F0.c[1] + lam * E.dc[1], E.F0.c[2] + lam * E.dc[2]]), r: (E.F0.r + lam * E.dr) * E.k * place.sc };
}
/**
 * The renderer's view of The Folding's world for the page's camera, so that a point of it is seen where the page's
 * camera sees the point of the figure it lies on.
 *   cam     the Surface's camera now (gl3.js, S.camera): { q, target, radius, zoom, fov, margin }
 *   aspect  the picture's width over its height
 *   R       the renderer's own numbers: { fovY, margin, zoomMin, zoomMax } (render3d.js)
 * -> { q, zoom, center, radius }: for R.setView({ q, zoom }) and R.setFrame({ center, radius }, true)
 * The two cameras hold a frame differently (the page's sphere fills 1/1.02 of the smaller side at half an angle of
 * 0.25, the renderer's 1/1.1 at 14 degrees); the radius asked of the renderer is the one that shows the plane
 * through the target at the page's scale. Their angles differ by a fortieth, so a point a radius nearer the eye than
 * the target is drawn within a hundredth of where the page draws it.
 */
export function eyeFor(place, cam, aspect, R) {
  const a = aspect > 0 ? aspect : 1;
  const fit = Math.max(1, 1 / Math.min(1, a)), halfP = cam.fov / 2, halfR = R.fovY / 2, fitHalf = Math.min(halfR, Math.atan(Math.tan(halfR) * a));
  const zoom = Math.max(R.zoomMin, Math.min(R.zoomMax, cam.zoom));
  // the page: dist = radius fit margin / sin(halfP) / zoom, half a height at the target dist tan(halfP)
  // the renderer: dist = radius margin / sin(fitHalf) / zoom, half a height dist tan(halfR), in The Folding's measure
  const half = ((cam.radius * fit * cam.margin) / Math.sin(halfP) / cam.zoom) * Math.tan(halfP);
  const radius = ((half / place.sc) * Math.sin(fitHalf) * zoom) / (R.margin * Math.tan(halfR));
  return { q: qmul(cam.q, place.q), zoom, center: place.toFold(cam.target), radius };
}

/** Widths follow the pane as The Folding's do: 1 at 520 px, down to 0.72 on a phone, up to 1.1. */
export function lineScale(cssW, cssH) {
  const m = Math.min(cssW || 520, cssH || 520);
  return Math.max(0.72, Math.min(1.1, m / 520));
}
