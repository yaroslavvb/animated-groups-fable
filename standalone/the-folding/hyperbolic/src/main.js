// main.js — The Folding, hyperbolic: the page. It is The Folding's journey (src/app.js) for orbifolds of the hyperbolic
// plane, in one pane: the paper in the Poincaré ball.
//
//        SURFACE  ——— unfold ———>  TILE  ——— tile ———>  PATTERN
//        the orbifold: the tile       the tile, flat,        the copies of the tile the group makes,
//        with its zippers zipped      in the middle disc     out to the rim of the Poincaré disc
//
// What is the same as in the plane, on purpose: the renderer and its paper (src/render3d.js), the scrubber
// (src/timeline.js), the journey's one line and its two buttons (src/journey.js), the colours (src/palette.js), the
// fold's schedule (src/folds/hinge.js). What is new is the geometry under it (hyperbolic/src/*.js): a flap turns about
// a geodesic of hyperbolic space, a copy of the tile is made by a rigid motion of hyperbolic space, and the ball's
// middle disc, the paper, is the Poincaré disc.
//
// The pure half (buildScene … decodeHash) runs in node (test/page.test.js); start() wires the page.
//
// The URL: #g=<orbifold>&cut=<n>&j=<journey>&view=<az>/<el>/<zoom>   (g: 237, 2223, 3%2A4, %2A237; cut: the tile,
// 0 when absent; j: 0 the surface, 0.5 the flat tile, 1 the pattern, 1 when absent). The page writes it as the state
// changes (at most four times a second; at once when a play, a scrub or a turn ends), and tells a viewer that frames
// it (parent.postMessage({ type: 'ss-hash', hash })).
//
// window.__folding (for tools/shot.mjs and the checks): setOrbifold(id), setCut(i), setJourney(j), setView(az, el,
// zoom), play('surface' | 'pattern') -> promise, playTo(j) -> promise, flushHash(), getState(), ready, errors,
// renderer, scene().

import { createRenderer } from '../../src/render3d.js';
import { createTimeline } from '../../src/timeline.js';
import { journeyLayout, journeyOf, stateOf, journeyStops, stopOf, nextTarget, normalizeState, segmentSeconds, AT_STOP } from '../../src/journey.js';
import { classColor, hexToRgb, MIRROR_COLOR, CREASE_COLOR, INK, FAINT, PRINT_FRONT, PRINT_BACK, PRINT_OPACITY } from '../../src/palette.js';
import { ORBIFOLDS, BY_ID, DEFAULT_ID, buildOrbifold } from './orbifolds.js';
import { buildDomain, tilePoints } from './domain.js';
import { buildMesh } from './mesh.js';
import { createFold } from './fold.js';
import { buildPlan, buildTiling, mapTiling, planCaption } from './tiling.js';
import { bakePrint } from './print.js';

// ---------------------------------------------------------------------------------------------------------------
// Pure half: from a state to what is drawn
// ---------------------------------------------------------------------------------------------------------------

/** The page that makes Conway's chapter 8 playable; the caption's first words link into it. */
export const SURFACES_URL = 'https://spacesheep.dev/@yaroslavvb/classification-of-surfaces';
/** Mesh density of the tile that folds (mesh.js). */
export const DENSITY = 22;
/** Line widths in css px at a 520 px pane (The Folding's WIDTHS), and the rim of the Poincaré disc. */
export const WIDTHS = { edge: 4.5, crease: 1.6, copy: 1.1, copyMoving: 2.6, copyMirror: 1.9, rim: 1.3 };
export const EDGE_XRAY = 0.42, KALEIDO_EDGE_XRAY = 0.85, CREASE_GONE = 0.07;
const CREASE_FADE = [0.45, 1], LABEL_FADE = [0.12, 0.4], PATTERN_LABELS = [1.5, 2.6];
const INK_RGB = hexToRgb(MIRROR_COLOR), MARK_RGB = hexToRgb(INK), CREASE_RGB = hexToRgb(CREASE_COLOR), COPY_RGB = hexToRgb(FAINT);
const PRINT_FRONT_RGB = PRINT_FRONT.map(hexToRgb), PRINT_BACK_RGB = PRINT_BACK.map(hexToRgb);
const ZWSP = '​';
const clamp01 = (v) => { const x = Number(v); return x > 0 ? (x < 1 ? x : 1) : 0; };
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Which legend items an orbifold has. */
export function featuresOf(O) {
  const out = [];
  if (O.glued.some(Boolean)) out.push('seams');
  if (O.glued.some((g) => !g)) out.push('mirrors');
  if (O.features.some((f) => f && f.kind === 'cone')) out.push('cones');
  if (O.features.some((f) => f && f.kind === 'corner')) out.push('corners');
  return out;
}

/**
 * Everything the page draws of one orbifold and one cut: the tile, its mesh and fold, the print, the plan of the
 * pattern and its mesh. -> scene (mapScene fills its positions).
 */
export function buildScene(O, cut = 0, opts = {}) {
  const index = cut >= 0 && cut < O.presets.length ? Math.round(cut) : 0, preset = O.presets[index];
  const D = buildDomain(O, O.seedOf(preset));
  const mesh = buildMesh(O, D, { density: opts.density || DENSITY });
  const fold = createFold(O, D, mesh);
  const edges = mesh.boundary.map((b) => {
    const k = b.X.length / 3, h = new Float64Array(k), mirror = b.kind === 'mirror';
    for (let i = 0; i < k; i++) h[i] = fold.heightOf([b.X[3 * i], b.X[3 * i + 1], b.X[3 * i + 2]], b.piece[i]);
    return { edge: b.edge, mirror, cls: b.cls, color: mirror ? INK_RGB : hexToRgb(classColor(b.cls)), X: b.X, piece: b.piece, h, out: new Float32Array(3 * k) };
  });
  const creases = mesh.creases.map((c) => ({ X: c.X, piece: c.b, out: new Float32Array(c.X.length) }));
  const cones = tilePoints(D).map((c) => {
    const piece = mesh.pieceOf(c.p);
    return { p: c.p, kind: c.kind, order: c.order, label: c.label, vertex: c.vertex, piece, h: fold.heightOf(c.p, piece), out: [0, 0, 0] };
  });
  const scene = { O, cut: index, preset, D, mesh, fold, n: mesh.n, pos: new Float32Array(3 * mesh.n), edges, creases, cones, t: -1, frame: null };
  mapScene(scene, 0);
  scene.flat = { center: scene.frame.center.slice(), radius: scene.frame.radius };
  scene.size = scene.flat.radius / 0.7;                     // a tile size in the ball's units, for the labels' fades
  if (opts.pattern !== false) {
    scene.print = bakePrint(O, D, { size: opts.printSize || 512 });
    scene.plan = buildPlan(O, D, opts.limits);
    // the pattern's mesh: the tile as it is folded, every copy as fine as its size in the disc asks (tiling.js)
    scene.T = buildTiling(O, D, scene.plan, { tileMesh: mesh, tileDisc: [scene.flat.center[0], scene.flat.center[1], scene.flat.radius] });
  }
  return scene;
}

/** The scene at the fold's time t (0 flat .. 1 the surface): positions, the lines' and the marks' places, the frame. */
export function mapScene(scene, t) {
  t = clamp01(t);
  const { fold, pos, n } = scene, x = [0, 0, 0];
  fold.fill(t, pos);
  const pose = fold.poser(t);
  let bad = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let k = 0; k < 3 * n; k += 3) {
    const px = pos[k], py = pos[k + 1], pz = pos[k + 2];
    if (!Number.isFinite(px + py + pz)) { bad++; continue; }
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
  scene.frame = { center: [cx, cy, cz], radius: Math.sqrt(r2) };
  const put = (X, i, piece, h, out, o) => { x[0] = X[3 * i]; x[1] = X[3 * i + 1]; x[2] = X[3 * i + 2]; pose(x, piece, h, out, o); };
  for (const e of scene.edges) for (let i = 0, k = e.h.length; i < k; i++) put(e.X, i, e.piece[i], e.h[i], e.out, 3 * i);
  for (const c of scene.creases) for (let i = 0, k = c.X.length / 3; i < k; i++) put(c.X, i, c.piece, 0, c.out, 3 * i);
  for (const c of scene.cones) pose(c.p, c.piece, c.h, c.out, 0);
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

/** Opacity of the creases at the fold's time t: 1 while the tile bends there, 0 when the fold is complete. */
export function creaseAlpha(t) { return 1 - smooth((t - CREASE_FADE[0]) / (CREASE_FADE[1] - CREASE_FADE[0])); }
export function labelFade(d) { return smooth((d - LABEL_FADE[0]) / (LABEL_FADE[1] - LABEL_FADE[0])); }
export function patternLabelFade(zoomOut) { return 1 - smooth((zoomOut - PATTERN_LABELS[0]) / (PATTERN_LABELS[1] - PATTERN_LABELS[0])); }
/** Widths follow the pane: 1 at 520 px, down to 0.72 on a phone, up to 1.1 (The Folding's lineScale). */
export function lineScale(cssW, cssH) { return Math.max(0.72, Math.min(1.1, Math.min(cssW || 520, cssH || 520) / 520)); }

/** The lines of the mapped scene, bottom to top: creases, the zippers in their colours, the mirrors in ink. */
export function sceneLines(scene, k = 1) {
  const lines = [], thin = Math.max(k, 0.85), ca = scene.fold.still ? 0 : creaseAlpha(scene.t);
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  for (const e of scene.edges) if (!e.mirror) lines.push({ points: e.out, color: e.color, width: WIDTHS.edge * k, xray: EDGE_XRAY });
  const mx = scene.O.kaleidoscope ? KALEIDO_EDGE_XRAY : EDGE_XRAY;
  for (const e of scene.edges) if (e.mirror) lines.push({ points: e.out, color: e.color, width: WIDTHS.edge * k, xray: mx });
  return lines;
}

const RIM = (() => { const n = 240, p = new Float32Array(3 * (n + 1)); for (let i = 0; i <= n; i++) { const a = (2 * Math.PI * i) / n; p[3 * i] = Math.cos(a); p[3 * i + 1] = Math.sin(a); } return p; })();

/**
 * The lines of the PATTERN (the scene mapped at t = 0, T mapped at u), bottom to top: the rim of the Poincaré disc as
 * the pattern nears it, the creases of the fold to come (fading as the first copies are made), the outlines of the
 * nearer copies (a zipper thin and grey, in its colour while a copy of the first layer is on its way; a mirror in
 * ink; a copy turning under the paper does not show through it; an outline fades as its copy shrinks toward the rim),
 * and last the tile's own bold edges.
 */
export function tilingLines(scene, T, u, k = 1) {
  const lines = [], thin = Math.max(k, 0.85);
  // the rim comes in when the eye has backed off far enough to hold all of it (the pane shows about a tenth more than
  // the frame)
  const fr = T.frame, rim = fr ? smooth((1.1 * fr.radius - (1 + Math.hypot(fr.center[0], fr.center[1]))) / 0.08 + 1) : 0;
  if (rim > 0.004) lines.push({ points: RIM, color: COPY_RGB, width: WIDTHS.rim * thin, alpha: 0.8 * rim, xray: 0 });
  const ca = scene.fold.still ? 0 : creaseAlpha(0) * (1 - smooth(u / CREASE_GONE));
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  for (const L of T.outlines) {
    if (!L.shown || L.kind === 'mirror') continue;
    const first = L.moving && L.first;
    if (!first && L.alpha <= 0.004) continue;
    lines.push({ points: L.out, color: first ? scene.edges[L.edge].color : COPY_RGB, width: (first ? WIDTHS.copyMoving : WIDTHS.copy) * thin, alpha: first ? 1 : L.alpha, xray: L.under ? 0 : 0.25 });
  }
  // (a mirror far out is a mirror of a small copy: its line thins with it)
  for (const L of T.outlines) if (L.shown && L.kind === 'mirror' && L.alpha > 0.004) lines.push({ points: L.out, color: INK_RGB, width: WIDTHS.copyMirror * thin * (0.5 + 0.5 * L.alpha), alpha: L.alpha, xray: L.under ? 0 : 0.3 });
  for (const e of scene.edges) if (!e.mirror) lines.push({ points: e.out, color: e.color, width: WIDTHS.edge * k, xray: EDGE_XRAY });
  const mx = scene.O.kaleidoscope ? KALEIDO_EDGE_XRAY : EDGE_XRAY;
  for (const e of scene.edges) if (e.mirror) lines.push({ points: e.out, color: e.color, width: WIDTHS.edge * k, xray: mx });
  return lines;
}

/**
 * The marked points of the mapped scene: a dot labelled with its order for a cone point, a ring labelled ∗n for a
 * corner of the mirror rim. One label per point of the orbifold: the first copy keeps it; a later copy keeps its dot
 * while its label fades as it nears an earlier copy, and is merged into it when they have met (The Folding's
 * sceneMarkers).
 */
export function sceneMarkers(scene, k = 1) {
  const eps = 2e-3 * scene.size, first = [], later = [], cones = scene.cones;
  for (let i = 0; i < cones.length; i++) {
    const c = cones[i];
    let d = Infinity;
    for (let j = 0; j < i; j++) {
      const o = cones[j];
      if (o.vertex === c.vertex) d = Math.min(d, Math.hypot(o.out[0] - c.out[0], o.out[1] - c.out[1], o.out[2] - c.out[2]));
    }
    if (d < eps) continue;
    const ring = c.kind === 'corner';
    const m = { p: [c.out[0], c.out[1], c.out[2]], color: MARK_RGB, size: (ring ? 12 : 11) * Math.max(k, 0.8), shape: ring ? 'ring' : 'dot', label: c.label };
    if (d === Infinity) { first.push(m); continue; }
    const a = labelFade(d / scene.size);
    m.labelAlpha = a;
    m.label = a < 0.02 ? '' : c.label + ZWSP.repeat(i + 1);
    later.push(m);
  }
  return first.concat(later);
}

// ---- the URL --------------------------------------------------------------------------------------------------
const NUM_RE = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/;
const num = (s) => (typeof s === 'string' && NUM_RE.test(s) ? Number(s) : NaN);
const fmt = (v, digits) => { const s = Number(v).toFixed(digits).replace(/\.?0+$/, ''); return s === '-0' ? '0' : s; };
export const DEFAULT_VIEW = Object.freeze({ az: 0, el: 55, zoom: 1 });
/** { g, cut, j, view: { az, el, zoom } | null } -> '#g=…' (only the viewer's characters: ∗ is written %2A). */
export function encodeHash(u) {
  const parts = ['g=' + String(u.g).replace(/\*/g, '%2A')];
  if (u.cut > 0) parts.push('cut=' + Math.round(u.cut));
  const j = fmt(clamp01(u.j === undefined || u.j === null ? 1 : u.j), 3);
  if (j !== '1') parts.push('j=' + j);
  if (u.view) {
    const az = fmt(((((u.view.az || 0) + 180) % 360) + 360) % 360 - 180, 1), el = fmt(Math.max(-90, Math.min(90, u.view.el)), 1), z = fmt(Math.max(0.5, Math.min(3.2, u.view.zoom > 0 ? u.view.zoom : 1)), 2);
    if (!(az === '0' && el === '55' && z === '1')) parts.push('view=' + az + '/' + el + '/' + z);
  }
  return '#' + parts.join('&');
}
/** The state a hash asks for, or null when it names no orbifold of the page. */
export function decodeHash(raw) {
  const text = String(raw || '').replace(/^#/, '');
  if (!text) return null;
  const u = { g: null, cut: 0, j: 1, view: null };
  for (const part of text.split('&')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i);
    let val = part.slice(i + 1);
    try { val = decodeURIComponent(val); } catch (e) { /* as written */ }
    if (key === 'g') { const id = val.replace(/∗/g, '*'); if (BY_ID.has(id)) u.g = id; }
    else if (key === 'cut') { const c = num(val); if (c >= 0 && c < 32) u.cut = Math.round(c); }
    else if (key === 'j') { const j = num(val); if (j >= 0 && j <= 1) u.j = j; }
    else if (key === 'view') {
      const [az, el, zoom] = val.split('/').map(num);
      if (Number.isFinite(az) && Number.isFinite(el)) u.view = { az, el: Math.max(-90, Math.min(90, el)), zoom: zoom > 0 ? Math.max(0.5, Math.min(3.2, zoom)) : 1 };
    }
  }
  return u.g ? u : null;
}

/**
 * How often the address may be written (The Folding's throttle, src/app.js). While the state keeps changing the hash
 * is written at most once in HASH_THROTTLE_MS, at once when a gesture ends. Safari refuses history.replaceState beyond
 * 100 calls in 30 s (and a viewer that frames the page calls it once per ss-hash message): the page never writes more
 * than `calls` times in `ms`, and the interval grows with the writes of the last `ms` beyond `from` (by one interval
 * per `step` writes), so a long play slows the writes down instead of running into the cap.
 */
export const HASH_THROTTLE_MS = 250;
export const HASH_BUDGET = Object.freeze({ calls: 90, ms: 30000, from: 30, step: 15 });
export function hashInterval(n) { return HASH_THROTTLE_MS * (1 + Math.max(0, n - HASH_BUDGET.from) / HASH_BUDGET.step); }
/** How long a hash write must wait (ms, 0 = now). `writes`: the times of the writes in the last HASH_BUDGET.ms, oldest first. */
export function hashWriteDelay(now, writes, urgent = false) {
  const n = writes.length;
  if (n >= HASH_BUDGET.calls) return Math.max(1, writes[0] + HASH_BUDGET.ms - now);
  if (urgent || !n) return 0;
  return Math.max(0, writes[n - 1] + hashInterval(n) - now);
}

// ---------------------------------------------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------------------------------------------

const GATHER = 3.2, KALEIDO_GATHER = 1.5, REPLAY_GATHER = 7, TURN_MIN_DEG = 2;

function start(doc, win) {
  const $ = (id) => doc.getElementById(id);
  const el = {
    app: $('app'), orbifolds: $('orbifolds'), caption: $('caption'), presets: $('presets'),
    foldCanvas: $('fold-canvas'), foldLabels: $('fold-labels'), foldBtn: $('fold-btn'), nextBtn: $('next-btn'), scrubber: $('scrubber'),
    scrubBox: $('scrub'), foldControls: $('fold-controls'), resetView: $('reset-view'),
  };
  const missing = Object.entries(el).filter(([, node]) => !node).map(([k]) => k);
  if (missing.length) throw new Error('The Folding, hyperbolic: the page lacks ' + missing.join(', '));
  const turnHint = $('turn-hint'), foldCap = $('fold-caption');

  const state = { id: null, cut: 0, t: 0, tile: 1 };
  const errors = [], counters = { rebuilds: 0, draws: 0, hashWrites: 0, hashPosts: 0, drawMs: 0, drawMax: 0, buildMs: 0 };
  let scene = null, loaded = null, lastError = '', turned = false, turnFrom = null, quiet = 0;
  const scenes = new Map();                       // 'id|cut' -> scene: a cut seen once is there at once

  function report(where, e) {
    const text = where + ': ' + (e && e.stack ? String(e.stack).split('\n').slice(0, 3).join(' | ') : String(e));
    if (text !== lastError) { console.error('The Folding, hyperbolic — ' + text); lastError = text; }
    if (errors.length < 50) errors.push(text);
  }

  const R = createRenderer(el.foldCanvas, { labelLayer: el.foldLabels });
  const later = typeof win.queueMicrotask === 'function' ? (f) => win.queueMicrotask(f) : (f) => Promise.resolve().then(f);

  // ---- the journey: one scrubber, a button at either end (src/app.js, 15 Nov 2026) ---------------------------------
  let lay = journeyLayout(0, 1), going = null, lead = 'surface', route = [], leg = null;
  const timeline = createTimeline({
    slider: el.scrubber, button: null,
    toggle: () => { if (timeline.isPlaying()) pausePlay(); else playToward(restLead()); },
    onChange: (j) => { onJourney(j); scheduleHash(); },
    onState: (st) => { if (st !== 'pause') later(afterPlay); else syncTransport(); },
  });
  function restLead() {
    const j = timeline.get();
    if (j <= AT_STOP) return 'pattern';
    if (j >= 1 - AT_STOP) return 'surface';
    return lead;
  }
  function startLeg(target, gather = 1) {
    const j = timeline.get();
    if (Math.abs(target - j) < 1e-9) return false;
    timeline.setDuration(Math.max(0.2, segmentSeconds(lay, j, target, gather)) / Math.abs(target - j));
    leg = target;
    timeline.play(target);
    return true;
  }
  function stepRoute() {
    while (route.length) {
      const nx = route.shift();
      if (startLeg(nx.j, nx.gather)) { syncTransport(); return; }
    }
    going = null; leg = null;
    syncTransport();
    writeHash();
  }
  function playRoute(points, toward) { route = points.slice(); going = toward; lead = toward; stepRoute(); }
  function afterPlay() {
    if (timeline.isPlaying()) return;
    if (leg !== null && Math.abs(timeline.get() - leg) < 1e-9) { stepRoute(); return; }
    route = []; going = null; leg = null;
    syncTransport();
    writeHash();
  }
  function pausePlay() { route = []; timeline.stop(); }
  /** Fold (toward 'surface': all the way) or Unfold / Tile (toward 'pattern': to the next stop; at the pattern: again). */
  function playToward(dir) {
    const j = timeline.get(), a = lay.a;
    if (dir === 'surface') {
      if (j <= AT_STOP) return;
      const pts = [];
      if (j > a + AT_STOP) pts.push({ j: a, gather: a > 0 ? GATHER : KALEIDO_GATHER });
      if (a > 0) pts.push({ j: 0, gather: 1 });
      playRoute(pts, 'surface');
      return;
    }
    if (j >= 1 - AT_STOP) { playRoute([{ j: a, gather: REPLAY_GATHER }, { j: 1, gather: 1 }], 'pattern'); return; }
    playRoute([{ j: nextTarget(lay, j, 'pattern'), gather: 1 }], 'pattern');
  }
  function playTo(jt) {
    const j = timeline.get(), a = lay.a, pts = [], back = jt < j;
    if (a > 0 && ((j < a - AT_STOP && jt > a + AT_STOP) || (j > a + AT_STOP && jt < a - AT_STOP))) pts.push({ j: a, gather: back ? GATHER : 1 });
    pts.push({ j: jt, gather: back && jt >= a - AT_STOP ? (a > 0 ? GATHER : KALEIDO_GATHER) : 1 });
    playRoute(pts, back ? 'surface' : 'pattern');
  }
  const journeyBusy = () => timeline.isPlaying() || route.length > 0;
  function syncTransport() {
    const j = timeline.get(), a = lay.a, playing = timeline.isPlaying();
    const foldPlays = playing && going === 'surface', nextPlays = playing && going === 'pattern';
    const label = (btn, text) => { const l = btn.querySelector('[data-label]') || btn; if (l.textContent !== text) l.textContent = text; };
    const attr = (node, k, v) => { if (v === null) { if (node.hasAttribute(k)) node.removeAttribute(k); } else if (node.getAttribute(k) !== v) node.setAttribute(k, v); };
    const solid = playing && going ? going : restLead();
    label(el.foldBtn, foldPlays ? 'Pause' : 'Fold');
    attr(el.foldBtn, 'data-state', foldPlays ? 'pause' : 'fold');
    attr(el.foldBtn, 'data-quiet', solid === 'surface' ? null : '');
    const done = !foldPlays && j <= AT_STOP;
    if (el.foldBtn.disabled !== done) el.foldBtn.disabled = done;
    attr(el.foldBtn, 'aria-label', foldPlays ? 'Pause the folding' : a > 0 ? 'Fold: gather the pattern onto the tile and zip the tile up into its surface' : 'Fold the pattern along its mirrors onto the tile');
    const onFold = a > 0 && j < a - AT_STOP;
    label(el.nextBtn, nextPlays ? 'Pause' : onFold ? 'Unfold' : 'Tile');
    attr(el.nextBtn, 'data-state', nextPlays ? 'pause' : onFold ? 'unfold' : 'tile');
    attr(el.nextBtn, 'data-quiet', solid === 'pattern' ? null : '');
    attr(el.nextBtn, 'aria-label', nextPlays ? 'Pause' : onFold ? 'Unfold the surface into the flat tile' : j >= 1 - AT_STOP ? 'Tile again: make the copies of the tile once more' : 'Tile: make the copies of the tile');
    attr(el.foldControls, 'data-lead', solid);
  }
  function onJourney(j) {
    const now = stateOf(lay, j);
    state.t = now.t; state.tile = now.tile;
    draw(false);
    syncTransport();
  }
  el.foldBtn.addEventListener('click', () => { if (going === 'surface' && timeline.isPlaying()) pausePlay(); else playToward('surface'); });
  el.nextBtn.addEventListener('click', () => { if (going === 'pattern' && timeline.isPlaying()) pausePlay(); else playToward('pattern'); });
  el.scrubber.addEventListener('change', () => { writeHash(); });

  function syncJourney() {
    if (!scene) return;
    const next = journeyLayout(scene.fold.still ? 0 : scene.fold.duration, scene.plan.T), moved = next.a !== lay.a;
    lay = next;
    timeline.setStops(journeyStops(lay, scene.fold.stops, scene.plan.stops));
    el.scrubBox.style.setProperty('--a', String(lay.a));
    if (moved && !timeline.isPlaying()) timeline.set(journeyOf(lay, state.t, state.tile));
    syncTransport();
  }
  function setJourneyState(t, tile) {
    route = []; going = null; leg = null;
    const want = normalizeState(t, tile);
    timeline.set(journeyOf(lay, want.t, want.tile));
    const now = stateOf(lay, timeline.get());
    state.t = now.t; state.tile = now.tile;
    syncTransport();
  }

  // ---- drawing --------------------------------------------------------------------------------------------------
  // A later copy of an orbifold point carries its label with a tag of invisible U+200B (sceneMarkers); labelAlpha maps
  // the tag's length to the opacity the label is drawn with (the renderer's labels are spans with no opacity of
  // their own).
  const labelAlpha = new Map();
  const tagOf = (s) => { let n = 0; while (n < s.length && s.charCodeAt(s.length - 1 - n) === 0x200b) n++; return n; };
  function applyLabelAlpha() {
    const spans = el.foldLabels.getElementsByClassName('r3d-label');
    for (let i = 0; i < spans.length; i++) {
      const s = spans[i], n = tagOf(s.textContent || ''), a = n ? labelAlpha.get(n) : undefined;
      const v = a === undefined || a >= 0.999 ? '' : String(Math.round(a * 1000) / 1000);
      if (s.style.opacity !== v) s.style.opacity = v;
    }
  }
  if (win.MutationObserver) new win.MutationObserver(applyLabelAlpha).observe(el.foldLabels, { childList: true, characterData: true, subtree: true });
  const PATTERN_TAG = 24;

  const tileOpen = () => state.t === 0 && state.tile > 1e-4 && state.tile < 1 - 1e-4;
  function syncCaption() {
    if (!foldCap) return;
    const text = scene && tileOpen() ? planCaption(scene.plan, state.tile * scene.plan.T) : '';
    if (foldCap.textContent !== text) foldCap.textContent = text;
    foldCap.hidden = !text;
  }

  function drawTiling(T, immediate) {
    if (scene.t !== 0) mapScene(scene, 0);
    mapTiling(T, state.tile);
    const k = lineScale(el.foldCanvas.clientWidth, el.foldCanvas.clientHeight);
    if (loaded !== T) { R.setSurface({ positions: T.pos, indices: T.tri, uv: T.uv }); loaded = T; } else R.updatePositions(T.pos);
    if (T.frame) R.setFrame(T.frame, immediate);
    R.setLines(tilingLines(scene, T, state.tile, k));
    // the tile's points keep their marks; their labels fade as the eye backs off to hold the pattern
    const marks = sceneMarkers(scene, k), fade = patternLabelFade(T.frame ? T.frame.radius / scene.flat.radius : 1);
    labelAlpha.clear();
    marks.forEach((m, i) => {
      if (!m.label) return;
      const a = (m.labelAlpha === undefined ? 1 : m.labelAlpha) * fade;
      if (a < 0.02) { m.label = ''; return; }
      const bare = m.label.slice(0, m.label.length - tagOf(m.label)), tag = PATTERN_TAG + i;
      m.label = bare + ZWSP.repeat(tag);
      labelAlpha.set(tag, a);
    });
    R.setMarkers(marks);
    R.render();
    applyLabelAlpha();
  }
  /** Draw the state: the fold at state.t, or (the tile flat, copies under way) the pattern at state.tile. */
  function draw(immediate) {
    if (!scene) return;
    counters.draws++;
    const t0 = win.performance ? win.performance.now() : 0;
    try { drawNow(immediate); } finally {
      const ms = win.performance ? win.performance.now() - t0 : 0;
      counters.drawMs = ms; if (ms > counters.drawMax) counters.drawMax = ms;
    }
  }
  function drawNow(immediate) {
    try {
      if (state.t === 0 && state.tile > 0 && scene.T && R.ok !== false) { drawTiling(scene.T, immediate); syncCaption(); return; }
      mapScene(scene, state.t);
      if (scene.nonFinite) report(`fold ${scene.O.id} at t = ${state.t}`, `${scene.nonFinite} points are not finite`);
      const k = lineScale(el.foldCanvas.clientWidth, el.foldCanvas.clientHeight);
      if (loaded !== scene) { R.setSurface({ positions: scene.pos, indices: scene.mesh.tri, uv: scene.mesh.uv }); loaded = scene; } else R.updatePositions(scene.pos);
      if (scene.frame) R.setFrame(scene.frame, immediate);
      R.setLines(sceneLines(scene, k));
      const marks = sceneMarkers(scene, k);
      labelAlpha.clear();
      for (const m of marks) if (m.label && m.labelAlpha !== undefined) labelAlpha.set(tagOf(m.label), m.labelAlpha);
      R.setMarkers(marks);
      R.render();
      applyLabelAlpha();
      syncCaption();
    } catch (e) { report(`drawing ${scene.O.id} at t = ${state.t}, tile = ${state.tile}`, e); }
  }

  /** The scene of the state's orbifold and cut (built once, kept). Returns false, keeping the old picture, if that fails. */
  function rebuild(immediate = true) {
    const key = state.id + '|' + state.cut;
    let next = scenes.get(key);
    if (!next) {
      const t0 = win.performance ? win.performance.now() : 0;
      try { next = buildScene(buildOrbifold(state.id), state.cut); }
      catch (e) { report(`building ${state.id}, cut ${state.cut}`, e); return false; }
      counters.buildMs = win.performance ? win.performance.now() - t0 : 0;
      scenes.set(key, next);
      counters.rebuilds++;
    }
    scene = next;
    loaded = null;
    R.setStyle({ print: scene.print, printFront: PRINT_FRONT_RGB, printBack: PRINT_BACK_RGB, opacity: PRINT_OPACITY });
    syncJourney();
    draw(immediate);
    return true;
  }

  // ---- the shell --------------------------------------------------------------------------------------------------
  el.orbifolds.replaceChildren(...ORBIFOLDS.map((def) => {
    const chip = doc.createElement('button');
    chip.type = 'button'; chip.className = 'chip chip-orb'; chip.textContent = def.label;
    chip.setAttribute('role', 'radio'); chip.setAttribute('aria-checked', 'false'); chip.dataset.id = def.id;
    chip.title = `${def.label}: ${def.topology}`;
    chip.setAttribute('aria-label', `Orbifold ${def.label}: ${def.topology}`);
    chip.addEventListener('click', () => { setOrbifold(def.id); writeHash(); });
    return chip;
  }));
  function fillShell(O) {
    for (const chip of el.orbifolds.children) chip.setAttribute('aria-checked', String(chip.dataset.id === O.id));
    const tidy = O.topology.startsWith('a punched sphere') ? 'a punched sphere' : O.topology.startsWith('a sphere') ? 'a sphere' : '';
    const tail = O.topology.slice(tidy.length) + '. Drawn in the Poincaré ball: the paper is its middle disc.';
    if (tidy) {
      const a = doc.createElement('a');
      a.className = 'cap-link'; a.textContent = tidy; a.href = SURFACES_URL; a.target = '_blank'; a.rel = 'noopener';
      a.title = `${tidy} — in Classification of Surfaces`;
      el.caption.replaceChildren(a, doc.createTextNode(tail));
    } else el.caption.textContent = O.topology + tail;
    el.presets.replaceChildren(...O.presets.map((p, i) => {
      const chip = doc.createElement('button');
      chip.type = 'button'; chip.className = 'chip'; chip.textContent = p.name; chip.title = `Cut the surface open into the tile "${p.name}"`;
      chip.setAttribute('aria-pressed', 'false');
      chip.addEventListener('click', () => { setCut(i); writeHash(); });
      return chip;
    }));
    el.app.setAttribute('data-fold', O.kaleidoscope ? 'disc' : 'hinge');
    el.app.setAttribute('data-features', featuresOf(O).join(' '));
    el.app.setAttribute('data-print', 'shapes');
    el.app.setAttribute('data-pattern', 'paisley');
    doc.title = `The Folding: hyperbolic — ${O.label}`;
  }
  const syncPresets = () => { [...el.presets.children].forEach((chip, i) => chip.setAttribute('aria-pressed', String(i === state.cut))); };

  // ---- the URL ----------------------------------------------------------------------------------------------------
  let inFrame = false;
  try { inFrame = win.parent != null && win.parent !== win; } catch (e) { inFrame = true; }
  let lastWritten = null, lastPosted = null, hashTimer = 0;
  const writeTimes = [];                               // of the replaceState calls in the last HASH_BUDGET.ms
  const nowMs = () => (win.performance ? win.performance.now() : Date.now());
  const currentHash = () => { try { return win.location.hash || ''; } catch (e) { return ''; } };
  const viewNow = () => { const v = R.getView ? R.getView() : null; return v ? { az: v.az, el: v.el, zoom: v.zoom } : null; };
  /** Write the hash of what is shown (and tell the viewer): now when urgent (a gesture ended, a click), else as soon as the throttle allows. */
  function writeHash(urgent = true) {
    if (hashTimer) { win.clearTimeout(hashTimer); hashTimer = 0; }
    if (quiet || !state.id || !scene) return;          // in the middle of a change: its end writes
    const h = encodeHash({ g: state.id, cut: state.cut, j: timeline.get(), view: viewNow() });
    if (h !== currentHash()) {
      const now = nowMs();
      while (writeTimes.length && now - writeTimes[0] >= HASH_BUDGET.ms) writeTimes.shift();
      const wait = hashWriteDelay(now, writeTimes, urgent);
      if (wait > 0) { hashTimer = win.setTimeout(() => { hashTimer = 0; writeHash(urgent); }, wait); return; }
      writeTimes.push(now);
      lastWritten = h;
      counters.hashWrites++;
      try { win.history.replaceState(win.history.state, '', h); } catch (e) { try { win.location.replace(h); } catch (e2) { /* a host without a history */ } }
    }
    if (inFrame && h !== lastPosted) { lastPosted = h; counters.hashPosts++; try { win.parent.postMessage({ type: 'ss-hash', hash: h }, '*'); } catch (e) { /* nobody to tell */ } }
  }
  /** The state keeps changing (a play, a scrub, the camera): the address follows, throttled. */
  function scheduleHash() { if (!hashTimer) writeHash(false); }

  // ---- state changes ----------------------------------------------------------------------------------------------
  function setOrbifold(id, cut = 0, j = 1) {
    if (!BY_ID.has(id)) return false;
    const before = { id: state.id, cut: state.cut };
    pausePlay();
    state.id = id;
    const O = buildOrbifold(id);
    state.cut = cut >= 0 && cut < O.presets.length ? cut : 0;
    quiet++;
    try {
      const s = stateOf(journeyLayout(O.kaleidoscope ? 0 : 6, 1), j);
      state.t = s.t; state.tile = s.tile;
      if (!rebuild(true)) { state.id = before.id; state.cut = before.cut; return false; }
      fillShell(O);
      syncPresets();
      setJourneyState(state.t, state.tile);
      draw(true);
    } finally { quiet--; }
    return true;
  }
  function setCut(i) {
    const O = buildOrbifold(state.id);
    if (!(i >= 0 && i < O.presets.length) || i === state.cut) return false;
    const before = state.cut;
    pausePlay();
    state.cut = i;
    if (!rebuild(false)) { state.cut = before; return false; }
    syncPresets();
    setJourneyState(state.t, state.tile);
    draw(false);
    return true;
  }
  function applyUrl(u) {
    quiet++;
    try {
      if (!setOrbifold(u.g, u.cut, u.j)) return false;
      const s = stateOf(lay, u.j);
      setJourneyState(s.t, s.tile);
      // (a link that names no view asks for the view the page opens with, as in The Folding)
      const v = u.view || DEFAULT_VIEW;
      if (R.setView) R.setView({ az: v.az, el: v.el, zoom: v.zoom });
      draw(true);
    } finally { quiet--; }
    return true;
  }

  el.resetView.addEventListener('click', () => { turnFrom = null; R.resetView(); });
  const qAngle = (a, b) => { const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); return (2 * Math.acos(Math.min(1, d)) * 180) / Math.PI; };
  const handOn = () => { if (!turned && R.getView) turnFrom = R.getView().q; };
  el.foldCanvas.addEventListener('pointerdown', handOn, { capture: true, passive: true });
  el.foldCanvas.addEventListener('keydown', handOn, { capture: true, passive: true });
  for (const type of ['pointerup', 'pointercancel']) el.foldCanvas.addEventListener(type, () => { writeHash(); });
  // (the camera moved: a turn, its momentum, a zoom, the reset. The address follows.)
  R.onChange(() => {
    if (!turned && turnFrom && qAngle(R.getView().q, turnFrom) > TURN_MIN_DEG) { turned = true; turnFrom = null; if (turnHint) turnHint.hidden = true; }
    scheduleHash();
  });
  win.addEventListener('hashchange', () => {
    const raw = currentHash();
    if (raw === lastWritten) return;
    const u = decodeHash(raw);
    if (u) applyUrl(u);
    lastPosted = null;
    writeHash();
  });
  if (win.ResizeObserver) {
    let k0 = 0;
    new win.ResizeObserver(() => {
      const k = lineScale(el.foldCanvas.clientWidth, el.foldCanvas.clientHeight);
      if (k !== k0) { k0 = k; draw(true); }
    }).observe(el.foldCanvas);
  }
  if (R.ok === false) { el.resetView.disabled = true; if (turnHint) turnHint.hidden = true; }

  // ---- go -----------------------------------------------------------------------------------------------------------
  const frames = () => new Promise((resolve) => {
    let done = false;
    const fin = () => { if (!done) { done = true; resolve(); } };
    win.requestAnimationFrame(() => win.requestAnimationFrame(fin));
    win.setTimeout(fin, 300);
  });
  const whenIdle = () => new Promise((resolve) => { const poll = () => { if (journeyBusy()) win.setTimeout(poll, 30); else resolve(getState()); }; poll(); });
  function getState() {
    const j = timeline.get(), v = viewNow();
    return {
      g: state.id, cut: state.cut, cutName: scene ? scene.preset.name : null, j, t: state.t, tile: state.tile, stop: stopOf(lay, j),
      playing: timeline.isPlaying(), going, tileAt: lay.a, seconds: { fold: lay.fold, tile: lay.tile },
      copies: scene && scene.plan ? scene.plan.copies.length : 0, layers: scene && scene.plan ? scene.plan.layers : 0,
      vertices: scene && scene.T ? scene.T.n : 0, shown: scene && scene.T ? scene.T.shown : 0,
      caption: foldCap && !foldCap.hidden ? foldCap.textContent : '', view: v, webgl: R.ok !== false,
      stats: R.stats ? { ...R.stats } : null, url: encodeHash({ g: state.id, cut: state.cut, j, view: v }), hash: currentHash(),
      errors: errors.slice(), counters: { ...counters },
    };
  }
  const api = {
    setOrbifold(id, cut = 0, j = 1) { const ok = setOrbifold(id, cut, j); writeHash(); return ok && getState(); },
    setCut(i) { setCut(i); writeHash(); return getState(); },
    setJourney(j) { const s = stateOf(lay, j); quiet++; try { setJourneyState(s.t, s.tile); draw(true); } finally { quiet--; } writeHash(); return getState(); },
    setView(az, elv, zoom) { R.setView({ az, el: elv, zoom: zoom || 1 }); R.render(); writeHash(); return getState(); },
    play(toward = 'pattern') { playToward(toward); return whenIdle(); },
    playTo(j) { playTo(clamp01(j)); return whenIdle(); },
    pause() { pausePlay(); return getState(); },
    flushHash() { lastPosted = null; writeHash(true); return getState(); },
    getState, errors, counters, renderer: R, timeline, scene: () => scene,
  };
  win.__folding = api;

  quiet++;
  try {
    const first = decodeHash(currentHash());
    if (!first || !applyUrl(first)) setOrbifold(DEFAULT_ID);
  } finally { quiet--; }
  writeHash();
  api.ready = frames().then(() => getState());
  return api;
}

if (typeof document !== 'undefined' && typeof window !== 'undefined' && document.getElementById('app')) {
  try { start(document, window); } catch (e) { console.error('The Folding, hyperbolic cannot start: ' + (e && e.stack ? e.stack : e)); }
}
