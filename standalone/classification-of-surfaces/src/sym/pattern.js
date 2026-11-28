// pattern.js — the pattern pane of the Symmetries tab: a 2D canvas that draws one repeating pattern in the geometry
// it lives in, and lets you slide it about by the motions of that geometry.
//
//   sphere            seen from far away (orthographic): a ball; a drag turns it, the point you took stays under the finger
//   plane             as it is; a drag slides it
//   hyperbolic plane  the Poincare disc (angles true, straight lines drawn as arcs square to the rim); a drag slides
//                     the pattern along a hyperbolic line, so every tile can be brought to the middle
//
// What is drawn, tile by tile (orbifold.js tiles()):
//   the tile itself     one tone for every tile. Until Tue 17 Nov 2026 a mirror-image tile was sand and a copy teal;
//                       Chaim Goodman-Strauss's note on the page that day: "*pqr's show two colors, and break the
//                       symmetry, to be pqr!". He is right: a reflection then swapped the two tones, so what was
//                       drawn under *632 had only the symmetries of 632. The picture has to have the signature's
//                       symmetry and no less, so nothing may tell a tile from its mirror image but the print
//   the print           a family of commas on every tile (motifs.js: Paisley), in a darker tone; in a mirror-image
//                       tile it is the mirror image. It has no symmetry of its own, so the pattern has exactly the
//                       signature's
//   red lines           mirrors (one colour of the book's signature: what reflects)        dashed: a glide's axis
//   blue / red marks    gyration points (blue) and the points where mirrors cross (red): a lens for order 2, then
//                       a triangle, a square, a pentagon ... as crystallographers draw them
// One tile is outlined: the one the surface in the other pane is folded from. The two edges of each glued pair are
// drawn alike: one colour and one number of arrowheads a pair (pairs.js; the Zip it up tab zips the tile up in the same colours).
// They carried letters at first; his notes, Mon 16 Nov 2026: "I don't understand what a,b mean in the leftmost
// diagram", then "instead of using letters a,b, use colors or edge styling to indicate edges which are matched up".
// A pointer on a glued edge (or a tap) brings out the pair and says what it is, in opts.tip.
// When a drag has carried the outlined tile out of sight (off the pane, toward the disc's rim, behind the ball), the
// outline goes to the tile nearest the middle of the view as the hand lets go: his second note, "dragging the fd
// away to infinity, it could snap back". Any tile is as good a fundamental domain as another.
//
// Smooth scrolling (Fri 27 Nov 2026, week 48; his note: "improve scrolling … I see a bit of jitteriness", with the
// report Smooth Hyperbolic Animation on the animated-groups-fable site). What made a two-finger scroll jerk:
//   · every frame of a hyperbolic pattern walked up to 4,200 tiles in JavaScript: *237 took a frame of some 25 ms on
//     an Apple M4 and 60 ms on the Intel, drew fewer tiles while the hand moved, and filled the rim in after it;
//   · every frame of a pattern on the plane built and filled some ninety tiles' paths: 4 to 8 ms on the M4, 5 to 16
//     on the Intel, too long for a 120 Hz screen;
//   · each wheel event moved the pattern at once, and a trackpad sends none, one, two or three to a frame;
//   · the scroll was taken about the point under the pointer, which on a curved plane turns the pattern a little
//     at every change of direction, and the pane took a wheel that was scrolling the page.
// Now a hyperbolic pattern is drawn by the graphics card, pixel by pixel (gl/pattern-gl.js, the renderer of Two
// features, two handles, with the few changes listed at its top): this canvas lies over it, see-through, and draws
// only the outlined tile, its glued edges and the rim. A pattern on the plane is drawn once, on a sheet, and the
// sheet is slid ("the plane's sheet" below; its arithmetic is sheet.js). A wheel is gathered and let out over a few
// frames (wheel-smooth.js), about the middle of the pane, in every geometry; and a wheel that is scrolling the page
// keeps scrolling the page. The ball has a card of its own since that evening (gl/sphere-gl.js, its geometry built
// once in gl/sphere-mesh.js): the tiles, the print, the edges, the mirrors and the glide axes behind this canvas, which
// keeps the outlined tile, the marks, the limb and the rim (on the Intel MacBook's built-in graphics *532 had scrolled
// at 46 to 52 frames a second). Where there is no WebGL 2, or the card's picture is lost, the ball and the disc are
// drawn here, tile by tile: pixel for pixel what the pane drew before (tools/same-check.mjs, tools/sphere-behave.mjs),
// but for the marks. Since Sat 28 Nov 2026 the disc's have one rim each, as wide as the disc's card draws it, and the
// ball's are one to a point, card or not (putMark and MARK_BINS below).
//
//   const P = createPattern(canvas, { tip });   tip: an element inside the canvas's pane, for the note on a glued edge
//   P.set({ D, A, binding, tokens })    a new pattern (the view starts over); P.set(null): none, the pane is cleared
//   P.select(i | null)                  bring out what the i-th character of the signature stands for
//   P.resetView()   P.draw()   P.state()   for the tests; P.direct(true): every pattern drawn here, tile by tile (no
//   card, no sheet); state() says what drew the last frame: { gl (the disc's card), sphereGL (the ball's), sheet, direct }

import { mul, apply, det, inv, I3 } from './geom.js';
import { tiles as makeTiles } from './orbifold.js';
import { design } from './motifs.js';
import { PRINT_FRONT, hexToRgb } from '../vendor/the-folding/palette.js';
import { pairStyle } from './pairs.js';
import { createHyperbolicGL } from './gl/pattern-gl.js';
import { createSphereGL } from './gl/sphere-gl.js';
import { so21ToPSU, smoothClosedPath, locateTilePSU, wheelPanTransform } from './gl/psu.js';
import { createPanFilter } from './wheel-smooth.js';
import { periods, periodsOnScreen, sheetOffset, sheetMargin, nearerTile } from './sheet.js';
import { viewAnchor } from './anchor.js';

const TAU = 2 * Math.PI;
export const BLUE = [0, 0.447, 0.698], RED = [0.835, 0.369, 0];
const DARK = [0.08, 0.09, 0.12];
// the paper of The Folding's prints: teal, a light tone for the tile and a dark one for what is printed on it
const FRONT = hexToRgb(PRINT_FRONT[0]), FRONT_INK = hexToRgb(PRINT_FRONT[1]);
const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
// A mark is at most this large on the screen (its radius in px; half as much again for the chosen character's), and
// 0.24 of its tile's room where that is less.
const MARK_PX = 6.5;
// The strokes, by the bucket of a tile's room on the screen (b: 20 px or more, 7 or more, less): a tile edge's width
// and darkness, and a mirror's or glide axis's width (1.7 times as wide when chosen). The pane's canvas and the
// sphere's card (gl/sphere-gl.js) both draw by these.
const EDGE_STYLE = [[0.9, 0.2], [0.7, 0.16], [0.5, 0.12]], LINE_W = [2.1, 1.4, 0.8];
/** A marked point's shape, added to a path: a lens for order 2 (its long axis along `ang`), else a regular n-gon with a corner along `ang`. */
function markShape(path, n, x, y, r, ang) {
  if (n === 2) {
    const ux = Math.cos(ang), uy = Math.sin(ang), a1 = 1.25 * r, w = 0.95 * r;
    path.moveTo(x + a1 * ux, y + a1 * uy);
    path.quadraticCurveTo(x - w * uy, y + w * ux, x - a1 * ux, y - a1 * uy);
    path.quadraticCurveTo(x + w * uy, y - w * ux, x + a1 * ux, y + a1 * uy);
  } else {
    const rr = r * (n === 3 ? 1.25 : 1.08);
    for (let k = 0; k < n; k++) { const a = ang + (TAU * k) / n, qx = x + rr * Math.cos(a), qy = y + rr * Math.sin(a); if (k) path.lineTo(qx, qy); else path.moveTo(qx, qy); }
  }
  path.closePath();
}
const discToH = (w) => { const r2 = w[0] * w[0] + w[1] * w[1], k = 1 / Math.max(1e-12, 1 - r2); return [2 * w[0] * k, 2 * w[1] * k, (1 + r2) * k]; };

export function createPattern(canvas, opts = {}) {
  const ctx = canvas.getContext('2d'), tipEl = opts.tip || null;
  let W = 0, H = 0, dpr = 1;
  let model = null, G = null, V = I3.slice(), base = I3.slice(), sel = null, quick = false;
  // Does V turn the plane over? Does base? Kept as facts (each flips when the middle of the view crosses onto a
  // mirror-image neighbour; base's is set when the outline moves), never read back off a determinant: a long way
  // out on the hyperbolic plane a determinant is rounding. fix() is told them.
  let vRev = false, bRev = false;
  const vHand = () => (vRev ? -1 : 1), bHand = () => (bRev ? -1 : 1);
  let pulse = -1e9;                 // when the outline last moved to another tile (performance.now()): it glows for a moment
  const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let budget = 1500, cache = new Map(), des = [], reach = 1, area = 1, stats = { tiles: 0, drawn: 0 };
  let raf = 0;
  let hots = [], hot = null, home = null;      // the outlined tile's glued edges on the screen, the pair a pointer is on (a, b, ...), the tile's middle
  // The graphics card's canvas, behind this one (null where there is no WebGL 2: then every pattern is drawn here).
  // The renderer makes this canvas position: relative with a z-index of 1. The page lays the canvas out absolutely in
  // its pane, and the pane's reset button, hint and "no pattern" panel lie over it by coming after it: with the
  // z-index the canvas lay over them (the rim ran through the hint, and the button took no click). Both are undone;
  // the card's canvas comes before this one in the pane, so it is still the one behind.
  const gl = createHyperbolicGL(canvas);
  canvas.style.position = ''; canvas.style.zIndex = '';
  let usingGL = false;              // this pattern is the renderer's: hyperbolic, and a tile it takes
  let markScale = 0.75;             // the size the renderer draws its marks at (set(): 0.08 of this is a mark's radius on the plane)
  let ownMarks = [];                // the renderer's marks at the tile's own corners: { P, Q (a little way along its direction), order, cls }
  // The graphics card can drop its picture (a phone does, to a page left in the background). The pattern is then drawn
  // here, as without a card, until the card is back; then it is handed the pattern again (toCard(), in draw()).
  let glLost = false;
  if (gl && canvas.parentElement) {
    const card = canvas.parentElement.querySelector('canvas.pat-gl');
    if (card) {
      card.addEventListener('webglcontextlost', () => { glLost = true; if (model) schedule(); });
      card.addEventListener('webglcontextrestored', () => { if (model) schedule(); });
    }
  }
  // The ball has a card of its own (gl/sphere-gl.js, Fri 27 Nov 2026): the tiles' tone, the print, the tile edges, the
  // mirrors and the glide axes, on a canvas behind this one, made the first time a pattern on the ball comes (undefined
  // until then; null where there is no WebGL 2). This canvas keeps the outlined tile, the marks, the limb and the rim.
  // It too can drop its picture, and gets the pattern back when it is restored. It was made while the page was idle
  // at first, on every load: a third WebGL context that a page showing no ball never used, holding 30 MB of buffers
  // from the first ball on (the judges, Sat 28 Nov 2026). Now it is made when the first ball comes (some 15 ms more for
  // that first ball on the Intel MacBook), and it gives its buffers back while no ball is shown (sphere-gl.js release()).
  let sph, usingSph = false, sphLost = false, sphDrew = false, gpuTimingOn = false;
  // direct(true), for the checks: every pattern drawn here, tile by tile, as before there were cards and sheets
  let forceDirect = false;
  function sphCard() {
    if (sph === undefined) {
      sph = createSphereGL(canvas);
      if (sph) {
        sph.canvas.addEventListener('webglcontextlost', () => { sphLost = true; sph.setVisible(false); if (model) schedule(); });
        sph.canvas.addEventListener('webglcontextrestored', () => { if (model) schedule(); });
        if (gpuTimingOn) sph.setGpuTiming(true);
      }
    }
    return sph;
  }
  /** Hand a pattern on the ball to its card (every one: its group is finite and every tile is drawn). Else it is drawn
   *  here, and the card gives back its buffers. Whether the card's canvas shows is settled frame by frame, in draw(). */
  function toSph() {
    usingSph = false;
    if (model && G.kind === 'S' && !forceDirect && !sphLost) {
      const card = sphCard();
      if (card && card.isReady()) { try { usingSph = card.setModel({ D: model.D, A: model.A, tiles: tileList(), des }); } catch (err) { usingSph = false; } }
    }
    if (sph && !usingSph) sph.release();
  }
  /** Hand the pattern in hand to the graphics card, if it is one for it: hyperbolic, and a tile its renderer takes (up
   *  to 32 edges, and no more commas, glide axes and marks round the tile than its tables hold). Else it is drawn here. */
  function toCard() {
    usingGL = false; ownMarks = [];
    const m = model;
    if (gl && m && G.kind === 'H' && m.D.n > 0 && m.D.n <= 32 && gl.isReady() && !forceDirect) {
      const desAt = des.map((sh) => {
        if (!sh.pts || !sh.pts.length) return m.D.at;
        const c = [0, 0, 0];
        for (const q of sh.pts) { c[0] += q[0]; c[1] += q[1]; c[2] += q[2]; }
        return G.norm(c);
      });
      const desRad = des.map((sh, i) => (sh.pts && sh.pts.length ? Math.max(...sh.pts.map((q) => G.dist(desAt[i], q))) : 0));
      // the renderer's scales, set to what this pane has always drawn: a line's width goes by the tile's room
      // (D.clear) times the pixels to a unit there, as `px` in draw(); a mark's radius is 0.24 of that, MARK_PX at
      // most (3 x 0.08 = 0.24; the 1.95 keeps the largest mark inside what the renderer gathers round a tile)
      markScale = Math.min(1.95, 3 * m.D.clear);
      try { usingGL = !!gl.setModel(m, { des, desAt, desRad, area, smoothClosedPath, locateTile: locateTilePSU, hScale: m.D.clear, markScale, markCap: MARK_PX, halo: false }); } catch (err) { usingGL = false; }
      if (usingGL) for (const mk of gl.marks()) {
        const P = discToH(mk.p);
        if (!m.D.verts.some((v) => G.dist(v, P) < 1e-3)) continue;        // a neighbour's: nothing of this canvas is over it
        const e = 0.02 * (1 - mk.p[0] * mk.p[0] - mk.p[1] * mk.p[1]);
        ownMarks.push({ P, Q: discToH([mk.p[0] + e * mk.u[0], mk.p[1] + e * mk.u[1]]), order: mk.order, cls: mk.cls });
      }
    }
    if (gl) gl.setVisible(usingGL);
  }
  const times = [];                 // the last frames' drawing times in ms, for state().perf
  let drawCount = 0;                // and how many frames were drawn in all (the checks tell from it whether a frame was drawn)

  function size() {
    const r = canvas.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);      // 2 is sharp enough, and a 3x phone fills 2.25 times fewer pixels
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  // what a unit of the geometry is on the screen, and where its origin goes
  const lay = () => {
    const half = Math.min(W, H) / 2;
    // on the plane: a tile is about as large on a phone as on a desk, so a small pane shows fewer of them
    if (G.kind === 'E') return { cx: W / 2, cy: H / 2, R: half / (Math.max(2.1, Math.min(3.1, half / 88)) * Math.sqrt(area)), half };
    return { cx: W / 2, cy: H / 2, R: half * 0.94, half };
  };
  /** Under a pointer: the point of the geometry (in view coordinates). */
  function unproject(x, y) {
    const L = lay(), u = (x - L.cx) / L.R, v = -(y - L.cy) / L.R, d2 = u * u + v * v;
    if (G.kind === 'E') return [u, v, 1];
    if (G.kind === 'S') { if (d2 >= 1) { const l = Math.sqrt(d2); return [u / l, v / l, 0]; } return [u, v, Math.sqrt(1 - d2)]; }
    const m = Math.min(1, 0.93 / Math.sqrt(d2 || 1e-12)), a = u * m, b = v * m, q = a * a + b * b;     // not too near the rim: the slide stays gentle
    return [(2 * a) / (1 - q), (2 * b) / (1 - q), (1 + q) / (1 - q)];
  }

  function firstView() {
    base = I3.slice(); vRev = false; bRev = false;
    if (G.kind === 'S') {
      // the tile's own middle faces the eye, tipped a little so that no mirror hides on the rim
      const a = -0.42, b = 0.34, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const Rx = [1, 0, 0, 0, ca, -sa, 0, sa, ca], Ry = [cb, 0, sb, 0, 1, 0, -sb, 0, cb];
      V = mul(mul(Rx, Ry), G.translate(model.D.face || model.D.at, G.origin));
    } else V = G.translate(model.D.at, G.origin);
  }
  /** Keep the tile nearest the middle of the view the one the list of tiles is centred on (the pattern does not move). */
  function recentre(V0) {
    // on the ball nothing is recentred; a view that stopped being a number starts over there too (the check at the end
    // was never reached on the ball, and a ball left blank stayed so until the reset button: the review, Sat 28 Nov 2026)
    if (G.kind === 'S') { if (!V.every(Number.isFinite) || !base.every(Number.isFinite)) { firstView(); return V0 ? V.slice() : V0; } return V0; }
    const { D, A } = model, far = (M) => { const p = apply(M, D.at); return p[0] * p[0] + p[1] * p[1]; };
    // On the hyperbolic plane: exactly the tile under the middle of the view (anchor.js). The walk below, to the
    // neighbour whose middle is nearer, stood still on tiles like 2323's, and a fast scroll then ran off to infinity
    // and left the pane blank (his note, Sat 28 Nov 2026).
    if (G.kind === 'H') {
      const a = viewAnchor(V, D, A);
      if (a) {
        V = mul(V, a.M); base = mul(a.Minv, base);
        if (a.flip) { vRev = !vRev; bRev = !bRev; }
        if (V0) V0 = mul(V0, a.M);
      }
    } else for (let guard = 0; guard < 400; guard++) {
      let best = -1, bd = far(V) - 1e-9;
      for (let i = 0; i < D.n; i++) { const d = far(mul(V, A.maps[i])); if (d < bd) { bd = d; best = i; } }
      if (best < 0) break;
      const h = A.maps[best], hi = A.maps[D.edges[best].mirror ? best : D.edges[best].to];     // the neighbour's own way back
      V = mul(V, h); base = mul(hi, base);
      if (det(h) < 0) { vRev = !vRev; bRev = !bRev; }          // h is one of the tile's own gluings: small and exact
      if (V0) V0 = mul(V0, h);
    }
    // On the plane that walk, from a tile to the nearest of the tiles across its edges, can stand still while the
    // middle of the view is tiles away: after a fast two-finger flick on 3*3 or 333 it did, and the pane was left
    // part blank until the hand came back (found Fri 27 Nov 2026, when the sheet and the tile-by-tile drawing were
    // compared in mid-slide). Then the nearest of all the tiles in the list is taken, and so on until none is nearer.
    if (G.kind === 'E' && W > 1) for (let guard = 0; guard < 40; guard++) {
      const near = nearerTile(V, tileList(), D.at);
      if (!near) break;
      const back = inv(near);
      V = mul(V, near); base = mul(back, base);
      if (det(near) < 0) { vRev = !vRev; bRev = !bRev; }
      if (V0) V0 = mul(V0, near);
    }
    // A long way out on the hyperbolic plane the outlined tile's place is a matrix with entries of the size
    // e^distance: some 18 units out they are noise, and putting it "back onto the group" made it not-a-number for
    // good. Well before that (about 10 units, long after the tile has shrunk out of sight at the rim, and only if
    // one stroke goes that far: the outline comes back anyway when the hand lets go, settle() below) the outline
    // moves to the tile in the middle of the view.
    if (G.kind === 'H' && Math.max(...base.map(Math.abs)) > 2e4) { base = I3.slice(); bRev = false; }
    V = G.fix(V, vHand()); base = G.fix(base, bHand());
    // Should a view ever stop being a number, the pattern starts over from its first view rather than leave a blank pane.
    if (!V.every(Number.isFinite) || !base.every(Number.isFinite)) { firstView(); return V0 ? V.slice() : V0; }
    return V0 ? G.fix(V0, vHand()) : V0;
  }
  /** Is the outlined tile still to be seen? Not once it has slid off the pane, shrunk toward the disc's rim, or gone behind the ball. */
  function outlineSeen() {
    const D = model.D;
    if (!D.n) return true;
    const c = apply(mul(V, base), D.at);
    if (!(Number.isFinite(c[0]) && Number.isFinite(c[1]) && Number.isFinite(c[2]))) return false;
    if (G.kind === 'S') return c[2] > 0.12;
    if (G.kind === 'H') return c[2] < 4;                  // within two units of the middle (0.77 of the disc's radius): farther out it is a speck
    const L = lay(), x = L.cx + L.R * c[0], y = L.cy - L.R * c[1];
    return x > 0 && x < W && y > 0 && y < H;
  }
  /** If the outlined tile is out of sight, the outline goes to the tile nearest the middle of the view. Returns whether it moved. */
  function settle() {
    if (!model || !model.D.n || outlineSeen()) return false;
    if (G.kind === 'S') {
      let best = null, bz = -Infinity;
      for (const t of tileList()) { const z = apply(mul(V, t.M), model.D.at)[2]; if (z > bz) { bz = z; best = t; } }
      if (!best) return false;
      base = best.M.slice(); bRev = !!best.flip;
    } else { base = I3.slice(); bRev = false; }          // recentre() keeps the list centred on that tile
    pulse = performance.now();
    return true;
  }

  /** The tiles to draw. On the plane: those that reach a window mx and my px wider than the pane on each side (the sheet's). */
  function tileList(mx = 0, my = 0) {
    const { D, A } = model;
    let radius = Infinity, max = 4200;
    // on the plane: every tile that reaches the window. A tile's middle is within `reach` of all of it, and the list is
    // centred on the tile the middle of the pane is in, whose own middle is as far off as that again (it was `reach`
    // once, not twice, until Fri 27 Nov 2026: at some places that left a corner of the pane white)
    if (G.kind === 'E') { const L = lay(); radius = (Math.hypot(W + 2 * mx, H + 2 * my) / 2) / L.R + 2 * reach; }
    if (G.kind === 'H') radius = 5 + 2 * reach;          // the middle of the view is within `reach` of the first tile
    const key = G.kind + ':' + radius.toFixed(2) + ':' + max;
    if (!cache.has(key)) { if (cache.size > 3) cache.clear(); cache.set(key, makeTiles(D, A, { radius, max })); }
    const all = cache.get(key);
    // while the hand moves, on the hyperbolic plane: only the nearest tiles, as many as were drawn in time last time
    return quick && G.kind === 'H' && all.length > budget ? all.slice(0, budget) : all;
  }

  // ---- the plane's sheet
  // A slide of a pattern on the plane moves the picture and changes nothing in it. So the pattern is drawn once, on a
  // canvas of its own that is wider than the pane by half a period on every side, and each frame lays that sheet down
  // where the pattern now is: one copy of a picture, where there were some ninety tiles' paths to build and fill (4 to
  // 8 ms a frame on an Apple M4, 5 to 16 on the Intel: too long for a 120 Hz screen). The pattern repeats, so however
  // far it has slid, the sheet is never more than half a period from where it is needed. While the hand moves the
  // sheet lies between pixels and is a little soft; once it rests it lies pixel on pixel, and is sharp. The marks are
  // not on the sheet: they belong over the outlined tile, and are drawn each frame.
  let sheet = null;                 // { key, canvas, mx, my (its margins, in canvas px), Vc (the view it was drawn for), s (the pattern's two periods on the screen, px), tiles, drawn }
  let lattice;                      // the pattern's translations: { v1, v2, reps } (undefined: not looked for; null: none found, no sheet)
  let onSheet = false, sheetMiss = 0, noSheet = false;
  /** The pattern's periods, found once among the tiles of the pane (sheet.js); null: none found, and no sheet. */
  function latticeOf() {
    if (lattice === undefined) lattice = periods(tileList());
    return lattice;
  }
  /** The sheet, and where to lay it (canvas px): { canvas, x, y, tiles, drawn }; null: no sheet, draw the tiles. h: draw()'s own R, gather, paintTiles. */
  function sheetAt(h) {
    if (typeof document === 'undefined' || noSheet || sheetMiss > 3) return null;
    const lat = latticeOf();
    if (!lat) return null;
    const key = W + 'x' + H + '@' + dpr + ':' + sel;
    const fits = sheet && sheet.key === key;
    let off = fits ? sheetOffset(V, sheet.Vc, sheet.s, lat.reps, h.R) : null;
    if (fits && !off) sheetMiss++;                   // a view the sheet cannot be laid for: drawn afresh; if that keeps happening, no sheet
    if (off && !quick) {
      // The hand rests. The pattern goes the last fraction of a canvas pixel to where the sheet lies pixel on pixel:
      // what rests is then as sharp as if it had been drawn there, and nothing is drawn again. (The sheet was drawn
      // afresh at every rest at first: 20 to 60 ms each time the hand paused.)
      const rx = Math.round(off[0] * dpr) / dpr, ry = Math.round(off[1] * dpr) / dpr;
      if (Math.abs(rx - off[0]) + Math.abs(ry - off[1]) > 1e-6) { V = V.slice(); V[2] += (rx - off[0]) / h.R; V[5] -= (ry - off[1]) / h.R; }
      off = [rx, ry];
    }
    if (!off) {
      // drawn: for a new pattern, pane or chosen character
      const s = periodsOnScreen(lat, V, h.R), room = sheetMargin(s);
      const mx = Math.ceil(room[0] * dpr), my = Math.ceil(room[1] * dpr);
      const w = Math.round(W * dpr) + 2 * mx, hh = Math.round(H * dpr) + 2 * my;
      if (!(w * hh <= 12e6)) { sheet = null; lattice = null; return null; }     // too large a sheet (a very long period, a very large pane): the tiles are drawn
      const cv = sheet ? sheet.canvas : document.createElement('canvas');
      if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; }
      const c = cv.getContext('2d');
      if (!c) { sheet = null; lattice = null; return null; }
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, hh);
      c.setTransform(dpr, 0, 0, dpr, mx, my);
      c.lineJoin = 'round'; c.lineCap = 'round';
      const ex = mx / dpr, ey = my / dpr, big = tileList(ex, ey), S = h.gather(big, -ex, -ey, W + ex, H + ey);
      h.paintTiles(c, S);                              // without the marks: draw() puts them over the outlined tile
      sheet = { key, canvas: cv, mx, my, Vc: V.slice(), s, tiles: big.length, drawn: S.drawn };
      off = [0, 0];
    }
    sheet.at = off;
    return { canvas: sheet.canvas, x: off[0] * dpr - sheet.mx, y: off[1] * dpr - sheet.my, tiles: sheet.tiles, drawn: sheet.drawn };
  }

  // ---- drawing
  function draw() {
    raf = 0;
    if (!model) return;
    const t0 = performance.now();
    size();
    const { D, A, binding } = model, kind = G.kind, L = lay(), { cx, cy, R } = L;
    if (glLost && gl.isReady()) { glLost = false; toCard(); }       // the card is back: it gets the pattern again
    if (sphLost && sph && sph.isReady()) { sphLost = false; toSph(); }
    const onGL = usingGL && gl.isReady();
    let onSph = !onGL && usingSph && !!sph && sph.isReady();
    if (usingSph && !onSph && sph) sph.setVisible(false);          // lost, and its event not come yet: drawn here, nothing stale under it
    const n = D.n, list = onGL ? [] : tileList();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (kind !== 'E') { ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip(); }
    if (kind === 'H' && !onGL) {
      // the hyperbolic disc has infinitely many tiles toward its rim and only some thousands are drawn: what is left
      // of the rim gets the colour the tiles there would blur to, not the page's white
      const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const bg = A.stars.length ? mixc(FRONT, RED, 0.35) : FRONT;
      ctx.fillStyle = css(bg); ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    }

    const X = (p) => (kind === 'H' ? cx + (R * p[0]) / (1 + p[2]) : cx + R * p[0]);
    const Y = (p) => (kind === 'H' ? cy - (R * p[1]) / (1 + p[2]) : cy - R * p[1]);
    const lerp = (a, b, t) => G.norm([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    // a small shape that need not be convex (the comma): on the sphere, whatever of it is behind the ball is pressed
    // onto the rim (the exact cut below pairs each way out with the next way in, which is only right for a convex tile)
    const blob = (path, pts) => {
      if (kind !== 'S') { path.moveTo(X(pts[0]), Y(pts[0])); for (let i = 1; i < pts.length; i++) path.lineTo(X(pts[i]), Y(pts[i])); path.closePath(); return; }
      let front = 0;
      for (const p of pts) if (p[2] >= 0) front++;
      if (front < 3) return;
      pts.forEach((p, i) => {
        let x = p[0], y = p[1];
        if (p[2] < 0) { const l = Math.hypot(x, y) || 1; x /= l; y /= l; }
        if (i) path.lineTo(cx + R * x, cy - R * y); else path.moveTo(cx + R * x, cy - R * y);
      });
      path.closePath();
    };
    // a closed CONVEX outline given by points of the geometry, added to a path (on the sphere: only what faces the eye)
    const closed = (path, pts, flip) => {
      const m = pts.length;
      if (kind !== 'S') { path.moveTo(X(pts[0]), Y(pts[0])); for (let i = 1; i < m; i++) path.lineTo(X(pts[i]), Y(pts[i])); path.closePath(); return; }
      let any = false, all = true;
      for (const p of pts) { if (p[2] >= 0) any = true; else all = false; }
      if (!any) return;
      if (all) { path.moveTo(X(pts[0]), Y(pts[0])); for (let i = 1; i < m; i++) path.lineTo(X(pts[i]), Y(pts[i])); path.closePath(); return; }
      const rim = (a, b) => { const t = a[2] / (a[2] - b[2]), x = a[0] + t * (b[0] - a[0]), y = a[1] + t * (b[1] - a[1]), l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
      let i0 = 0;
      while (!(pts[(i0 + m - 1) % m][2] < 0 && pts[i0][2] >= 0)) i0++;
      const e0 = rim(pts[(i0 + m - 1) % m], pts[i0]);
      path.moveTo(cx + R * e0[0], cy - R * e0[1]);
      let out = null;
      for (let k = 0; k < m; k++) {
        const p = pts[(i0 + k) % m], q = pts[(i0 + k + 1) % m];
        if (p[2] >= 0) {
          if (out) { const e = rim(pts[(i0 + k + m - 1) % m], p); path.arc(cx, cy, R, -Math.atan2(out[1], out[0]), -Math.atan2(e[1], e[0]), !flip); out = null; }
          path.lineTo(cx + R * p[0], cy - R * p[1]);
          if (q[2] < 0) { out = rim(q, p); path.lineTo(cx + R * out[0], cy - R * out[1]); }
        }
      }
      if (out) path.arc(cx, cy, R, -Math.atan2(out[1], out[0]), -Math.atan2(e0[1], e0[0]), !flip);
      path.closePath();
    };
    // an open line: a -> b along the geometry's straight line, in `steps` pieces (on the sphere: the visible part)
    const line = (path, a, b, steps) => {
      let on = false;
      for (let s = 0; s <= steps; s++) {
        const p = s === 0 ? a : s === steps ? b : lerp(a, b, s / steps);
        if (kind === 'S' && p[2] < 0) { on = false; continue; }
        if (!on) { path.moveTo(X(p), Y(p)); on = true; } else path.lineTo(X(p), Y(p));
      }
    };
    const stepsFor = (a, b) => {
      if (kind === 'E') return 1;
      if (kind === 'S') return Math.max(2, Math.ceil(G.dist(a, b) / 0.11));
      return Math.max(1, Math.min(12, Math.ceil(Math.hypot(X(a) - X(b), Y(a) - Y(b)) / 9)));
    };

    // which corner class, star, glide the selected character stands for
    const pick = sel !== null && binding[sel] ? binding[sel] : null;
    const dim = pick ? 0.38 : 1;
    // a boundary's mirrors and a glide's axis, on tiles of bucket b: bold when chosen; a mirror one of whose corners is
    // chosen stays at full strength, since that corner is where these mirrors cross; anything else is faint
    const starStyle = (k, b) => {
      const on = pick && pick.t === '*' && pick.star === k, near = pick && pick.t === 'd' && pick.role === 'corner' && pick.star === k;
      return { w: LINE_W[b] * (on ? 1.7 : 1), a: on || near || !pick ? 1 : dim };
    };
    const glideStyle = (k, b) => {
      const on = pick && pick.t === 'x' && pick.k % A.glides.length === k;
      return { w: LINE_W[b] * (on ? 1.7 : 1), a: on || !pick ? 1 : dim, dash: [LINE_W[b] * 3.2, LINE_W[b] * 3] };
    };
    // the whole pattern, by the graphics card: every tile, the print, the mirrors, the glide axes and the marks, out to
    // the rim, at any speed. While the hand moves it draws at three quarters of the resolution, and sharp once it rests.
    if (onGL) gl.render({ W, H, dpr, cx, cy, R, vPsu: so21ToPSU(V, vRev), pick, interactive: quick });
    // a pattern on the ball, by its card: the tiles, the print, the edges, the mirrors and the glide axes, as gather()
    // and paintTiles() below would draw them. On the ball every tile has the same room on the screen, so one bucket.
    if (onSph) {
      const px = D.clear * R, b = px >= 20 ? 0 : px >= 7 ? 1 : 2;
      let ok = false;
      try {
        ok = sph.render({
          W, H, dpr, cx, cy, R, V, px, b,
          edge: { w: EDGE_STYLE[b][0], a: EDGE_STYLE[b][1] },
          stars: A.stars.map((s, k) => starStyle(k, b)),
          glides: A.glides.map((g, k) => glideStyle(k, b)),
        });
      } catch (err) { ok = false; }        // (the print's triangles are made at the first frame: a comma wider than half the ball throws)
      if (!ok) { onSph = false; usingSph = false; sph.release(); }              // it cannot: drawn here
    }
    if (sph && usingSph) sph.setVisible(onSph);
    // a comma of the print, carried to a tile; on a small tile it keeps every second or third of its points
    const print = (path, sh, M, b) => {
      const skip = b ? Math.min(2 * b + 1, Math.max(1, Math.floor(sh.pts.length / 8))) : 1, pts = [];
      for (let i = 0; i < sh.pts.length; i += skip) pts.push(apply(M, sh.pts[i]));
      blob(path, pts);
    };
    // each class's marks in bins by size, so that the white rim round a mark shrinks with it (his note, Thu 26 Nov
    // 2026: near the disc's edge a constant 1 px rim left the small triangles "basically white"); the smallest get none.
    // On the ball and the plane four bins. In the disc ten, each rimmed as the disc's card rims a mark of the bin's middle
    // size (pattern-gl.js: min(1, max(0.25, 0.24 r)) px wide, faded in from r = 1.2 to 3 px): since a disc's mark is
    // sized where it is (putMark), most are 1.2 to 4 px, and by the four bins they had no rim, or one of 0.35 px, and
    // were lost red on the red mirrors that cross there (the review, Sat 28 Nov 2026)
    const MARK_BINS = kind === 'H' ? [6, 5, 4, 3.4, 2.9, 2.5, 2.1, 1.7, 1.2, 0] : [6, 4, 2.5, 0];
    const binMid = MARK_BINS.map((t, i) => (!t ? 0 : i ? (t + MARK_BINS[i - 1]) / 2 : MARK_PX));
    const MARK_RIM = kind === 'H' ? binMid.map((t) => (t ? Math.min(1, Math.max(0.25, 0.24 * t)) : 0)) : [1, 0.6, 0.35, 0];
    const MARK_RIM_A = kind === 'H' ? binMid.map((t) => { const u = Math.max(0, Math.min(1, (t - 1.2) / 1.8)); return u * u * (3 - 2 * u); }) : [1, 1, 1, 0];
    // (on the ball, each class's points marked so far: done[class], see putMark)
    const newMarks = () => { const m = A.classes.map(() => MARK_BINS.map(() => new Path2D())); m.done = A.classes.map(() => []); return m; };
    const starOf = new Array(n).fill(-1);
    A.stars.forEach((s, k) => s.edges.forEach((e) => { starOf[e] = k; }));
    // the corner classes that get a mark, and from which corner each is drawn
    const marked = A.classes.filter((c) => c.n > 1).map((c) => {
      const v = c.verts[0];
      let toward = null;
      if (c.kind === 'corner') { const en = c.ends[0]; toward = en.side === 'start' ? (en.e + 1) % n : en.e; }
      return { c, v, toward };
    });
    /** One tile's mark of a class, added to that class's paths. P: the tile's corners; c: its middle; px: its room on the screen; at: only if it is there (x, y). */
    const putMark = (marks, mk, P, c, px, at) => {
      const p = P[mk.v];
      if (kind === 'S' && p[2] < 0.05) return;
      const x = X(p), y = Y(p);
      if (at && !at(x, y)) return;
      const to = mk.toward === null ? c : P[mk.toward], q = lerp(p, to, 0.06);
      const ang = Math.atan2(Y(q) - y, X(q) - x), on = pick && pick.t === 'd' && pick.cls === mk.c.id;
      // in the disc, a mark's room is where the mark is, not at its tile's middle: every tile round a corner draws
      // that corner's mark, and sized by each tile's own middle they came out nested, rim inside rim (seen in WebKit
      // and Chrome alike whenever the disc is drawn here, Fri 27 Nov 2026); the card sizes its marks this way too
      const room = kind === 'H' ? (D.clear * R) / (1 + p[2]) : px;
      const r = Math.min(on ? 9.5 : MARK_PX, (on ? 0.34 : 0.24) * room);
      if (r < 1.1) return;
      // On the ball, one mark to a point. Every tile round a point draws its mark, turned by that tile's own edge on the
      // screen, and the ball seen from far away does not keep angles: off its middle the copies came out turned against
      // each other, a triangle as a six- or nine-pointed star, a pentagon as a cog (the review, Sat 28 Nov 2026). The
      // first tile's is drawn: every tile round a point that faces the eye is drawn, so it is the same one while the ball
      // turns. (On the plane and in the disc the copies are one shape.)
      if (kind === 'S') {
        const done = marks.done[mk.c.id];
        if (done.some((s) => Math.abs(s[0] - p[0]) + Math.abs(s[1] - p[1]) + Math.abs(s[2] - p[2]) < 1e-6)) return;
        done.push(p);
      }
      markShape(marks[mk.c.id][MARK_BINS.findIndex((m) => r >= m)], mk.c.n, x, y, r, ang);
    };
    /** The paths of a list's tiles: the tiles, the print (the darker tone), their edges, mirrors, glide axes and marks. On the plane, only the tiles that show in the window x0..x1, y0..y1 of the screen (px). */
    const gather = (tl, x0, y0, x1, y1) => {
      const fill = new Path2D(), edge = [0, 1, 2].map(() => new Path2D()), ink = new Path2D();
      const mirrors = A.stars.map(() => [0, 1, 2].map(() => new Path2D())), glides = A.glides.map(() => [0, 1, 2].map(() => new Path2D()));
      const marks = newMarks();
      let drawn = 0;
      const P = new Array(n);
      for (const t of tl) {
        const M = mul(V, t.M), c = apply(M, D.at);
        const ppu = kind === 'H' ? R / (1 + c[2]) : R, px = D.clear * ppu;
        for (let i = 0; i < n; i++) P[i] = apply(M, D.verts[i]);
        if (kind === 'S') { let vis = c[2] > 0; for (let i = 0; i < n && !vis; i++) if (P[i][2] > 0) vis = true; if (!vis) continue; }
        if (kind === 'E') { const m = reach * R + 4; if (!(X(c) > x0 - m && X(c) < x1 + m && Y(c) > y0 - m && Y(c) < y1 + m)) continue; }
        // too far out to show: by where the tile's NEAREST point is (a large tile far away still reaches in from the rim)
        if (kind === 'H') { const near = Math.acosh(Math.max(1, c[2])) - reach; if (near > 5 || (px < 0.35 && near > 4)) continue; }
        drawn++;
        const b = px >= 20 ? 0 : px >= 7 ? 1 : 2;
        // the outline, edge by edge
        const pts = [];
        for (let i = 0; i < n; i++) {
          const a = P[i], q = P[(i + 1) % n], st = stepsFor(a, q);
          pts.push(a);
          for (let s = 1; s < st; s++) pts.push(lerp(a, q, s / st));
        }
        if (n) { closed(fill, pts, t.flip); closed(edge[b], pts, t.flip); }
        else fill.arc(cx, cy, R, 0, TAU);              // no edges: the one tile is the whole sphere
        for (let i = 0; i < n; i++) if (starOf[i] >= 0) line(mirrors[starOf[i]][b], P[i], P[(i + 1) % n], stepsFor(P[i], P[(i + 1) % n]));
        A.glides.forEach((g, k) => { if (g.seg) { const a = apply(M, g.seg[0]), q = apply(M, g.seg[1]); line(glides[k][b], a, q, kind === 'E' ? 1 : Math.max(2, stepsFor(a, q))); } });
        if (px >= 1.2) {
          for (const sh of des) if (px >= sh.min) print(ink, sh, M, b);
        }
        if (px >= 4.5) for (const mk of marked) putMark(marks, mk, P, c, px, null);
      }
      return { fill, edge, ink, mirrors, glides, marks, drawn };
    };
    /** Paint what gather() found, but for the marks, on a canvas (this one, or the plane's sheet). */
    const paintTiles = (c, S) => {
      c.fillStyle = css(FRONT); c.fill(S.fill);
      c.fillStyle = css(FRONT_INK); c.fill(S.ink);
      EDGE_STYLE.forEach(([w, a], b) => { c.lineWidth = w; c.strokeStyle = css(DARK, a); c.stroke(S.edge[b]); });
      // mirrors and glide axes: red (starStyle, glideStyle above)
      A.stars.forEach((s, k) => {
        c.strokeStyle = css(RED, starStyle(k, 0).a);
        S.mirrors[k].forEach((p, b) => { c.lineWidth = starStyle(k, b).w; c.stroke(p); });
      });
      A.glides.forEach((g, k) => {
        c.strokeStyle = css(RED, glideStyle(k, 0).a);
        S.glides[k].forEach((p, b) => { const st = glideStyle(k, b); c.lineWidth = st.w; c.setLineDash(st.dash); c.stroke(p); });
        c.setLineDash([]);
      });
    };
    // the marked points: blue inside the surface (gyrations), red on a mirror. Drawn last, over the outlined tile,
    // whose coloured edges would otherwise cover the marks at its corners
    const paintMarks = (c, marks) => {
      for (const mk of marked) {
        const on = pick && pick.t === 'd' && pick.cls === mk.c.id, col = mk.c.kind === 'cone' ? BLUE : RED;
        c.fillStyle = css(col, on || !pick ? 1 : dim);
        const rimA = on || !pick ? 0.95 : 0.5;
        marks[mk.c.id].forEach((path, b) => {
          c.fill(path);
          if (MARK_RIM[b]) { c.strokeStyle = `rgba(255,255,255,${rimA * MARK_RIM_A[b]})`; c.lineWidth = MARK_RIM[b] * (on ? 1.6 : 1); c.stroke(path); }
        });
      }
    };

    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // Without the graphics card. On the plane a slide moves the whole picture just as it is: it is drawn once on a
    // sheet wider than the pane, and the sheet is laid down where the pattern now is (sheetAt() below), so no tile is
    // drawn again while the hand moves. On the ball without its card, and in the disc without one, every tile is drawn
    // every frame.
    let S = null, laid = null;
    if (!onGL && !onSph) {
      if (kind === 'E') laid = sheetAt({ R, gather, paintTiles });
      if (laid) {
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(laid.canvas, laid.x, laid.y); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        stats = { tiles: laid.tiles, drawn: laid.drawn };
      } else { S = gather(list, 0, 0, W, H); paintTiles(ctx, S); stats = { tiles: list.length, drawn: S.drawn }; }
    } else if (onSph) stats = { tiles: list.length, drawn: 0 };      // the ball's card: every tile; how many face the eye, below
    else stats = { tiles: 0, drawn: 0 };           // on the graphics card: none listed, every tile drawn out to the rim
    onSheet = !!laid;
    sphDrew = onSph;

    // ---- the tile the surface is folded from
    const found = [];
    home = null;
    {
      const M = mul(V, base), Q = D.verts.map((v) => apply(M, v)), c = apply(M, D.at);
      const ppu = kind === 'H' ? R / (1 + c[2]) : R, px = D.clear * ppu;
      const visible = kind !== 'S' || c[2] > -0.2;
      if (n && visible && px > 3) {
        home = [X(c), Y(c), px];          // its middle on the screen, and its room there in px
        const flip = M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]) < 0;
        const pts = [];
        for (let i = 0; i < n; i++) { const a = Q[i], q = Q[(i + 1) % n], st = stepsFor(a, q); pts.push(a); for (let s = 1; s < st; s++) pts.push(lerp(a, q, s / st)); }
        const out = new Path2D();
        closed(out, pts, flip);
        const glow = calm ? 0 : Math.max(0, 1 - (performance.now() - pulse) / 420);      // Shepherd, Thu 26 Nov 09:22: the snap-back flash toned down
        ctx.fillStyle = `rgba(255,255,255,${0.22 + 0.12 * glow * glow})`; ctx.fill(out);
        if (glow > 0) schedule();
        ctx.lineWidth = 2.6; ctx.strokeStyle = css(DARK, 0.95); ctx.stroke(out);
        // mirrors of the tile on top of its outline, in red
        for (let i = 0; i < n; i++) if (starOf[i] >= 0) { const p = new Path2D(); line(p, Q[i], Q[(i + 1) % n], stepsFor(Q[i], Q[(i + 1) % n])); const on = pick && pick.t === '*' && pick.star === starOf[i]; ctx.strokeStyle = css(RED, on || !pick ? 1 : 0.6); ctx.lineWidth = on ? 4.4 : 3; ctx.stroke(p); }
        // glued edges: the two of a pair alike, in the pair's colour and with its number of arrowheads (pairs.js)
        const glued = [];
        for (let i = 0; i < n; i++) {
          const e = D.edges[i];
          if (e.mirror) continue;
          const a = Q[i], q = Q[(i + 1) % n], mid = lerp(a, q, 0.5), m2 = lerp(a, q, 0.56), st = stepsFor(a, q);
          const path = new Path2D(), poly = [];
          line(path, a, q, st);
          for (let j = 0; j <= st; j++) { const p = j === 0 ? a : j === st ? q : lerp(a, q, j / st); if (kind !== 'S' || p[2] >= 0) poly.push([X(p), Y(p)]); }
          if (poly.length < 2) continue;                                      // the whole edge is behind the ball
          const style = pairStyle(A.letter[i].charCodeAt(0) - 97), g = { key: A.letter[i], path, color: style.color, on: hot === A.letter[i], heads: [] };
          const lenPx = Math.hypot(X(a) - X(q), Y(a) - Y(q)), x = X(mid), y = Y(mid), facing = kind !== 'S' || mid[2] >= 0.02;
          if (facing && lenPx >= 16) {
            let dx = X(m2) - x, dy = Y(m2) - y;
            const l = Math.hypot(dx, dy) || 1;
            dx /= l; dy /= l;
            const along = e.to > i || e.rev ? 1 : -1;        // a ... a^-1: the second arrow runs against the outline
            const tx = dx * along, ty = dy * along, s = Math.min(8, lenPx / (2.6 + 1.4 * style.heads));
            if (s >= 2.4) for (let h = 0; h < style.heads; h++) { const off = (h - (style.heads - 1) / 2) * s * 1.3; g.heads.push([x + tx * off, y + ty * off, tx, ty, s]); }
          }
          glued.push(g);
          found.push({ letter: g.key, x: facing ? x : poly[0][0], y: facing ? y : poly[0][1], poly, color: style.color, heads: g.heads.length });
        }
        const chevron = (h) => { const [x, y, tx, ty, s] = h; ctx.beginPath(); ctx.moveTo(x - tx * s - ty * s * 0.75, y - ty * s + tx * s * 0.75); ctx.lineTo(x + tx * s * 0.7, y + ty * s * 0.7); ctx.lineTo(x - tx * s + ty * s * 0.75, y - ty * s - tx * s * 0.75); ctx.stroke(); };
        // white under every coloured stroke, so that a colour reads the same on a teal tile, a sand one and the print
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        for (const g of glued) { ctx.lineWidth = g.on ? 10 : 6.6; ctx.stroke(g.path); }
        ctx.lineWidth = 5.4;
        for (const g of glued) g.heads.forEach(chevron);
        for (const g of glued) { ctx.strokeStyle = css(g.color, 1); ctx.lineWidth = g.on ? 5.8 : 3.4; ctx.stroke(g.path); ctx.lineWidth = 2.6; g.heads.forEach(chevron); }
        // a wonder-ring chosen: its two wanderings, out of the tile across one glued edge and across the other
        if (pick && pick.t === 'o') {
          const turns = A.pairs.filter((p) => !p.rev).slice(2 * pick.k, 2 * pick.k + 2);
          ctx.strokeStyle = css(BLUE, 1); ctx.lineWidth = 2.6; ctx.setLineDash([2, 6]);
          for (const pr of turns) for (const i of [pr.i, pr.j]) {
            const mid = lerp(Q[i], Q[(i + 1) % n], 0.5), far = apply(mul(M, A.maps[i]), D.at), p = new Path2D();
            line(p, c, mid, Math.max(2, stepsFor(c, mid))); line(p, mid, far, Math.max(2, stepsFor(mid, far)));
            ctx.stroke(p);
          }
          ctx.setLineDash([]);
        }
      }
    }
    if (S) paintMarks(ctx, S.marks);
    else if (laid) {
      // the sheet has no marks: they are drawn here, each frame, over the outlined tile as ever (a few small shapes to
      // a tile: no work to speak of, and they stay sharp while the sheet slides)
      const px = D.clear * R;
      if (marked.length && px >= 4.5) {
        const marks = newMarks(), P = new Array(n), m = reach * R + 4;
        for (const t of list) {
          const M = mul(V, t.M), c = apply(M, D.at), x = X(c), y = Y(c);
          if (!(x > -m && x < W + m && y > -m && y < H + m)) continue;
          for (let i = 0; i < n; i++) P[i] = apply(M, D.verts[i]);
          for (const mk of marked) putMark(marks, mk, P, c, px, null);
        }
        paintMarks(ctx, marks);
      }
    } else if (onSph) {
      // the ball's card has drawn the tiles: the marks are drawn here, over the outlined tile, tile by tile as gather()
      // finds them (the same shapes in the same order, so the same pixels); a few small shapes a tile
      const px = D.clear * R, marks = marked.length && px >= 4.5 ? newMarks() : null, P = new Array(n);
      let drawn = 0;
      for (const t of list) {
        const M = mul(V, t.M), c = apply(M, D.at);
        for (let i = 0; i < n; i++) P[i] = apply(M, D.verts[i]);
        let vis = c[2] > 0;
        for (let i = 0; i < n && !vis; i++) if (P[i][2] > 0) vis = true;
        if (!vis) continue;
        drawn++;
        if (marks) for (const mk of marked) putMark(marks, mk, P, c, px, null);
      }
      stats.drawn = drawn;
      if (marks) paintMarks(ctx, marks);
    } else if (home) {
      // The marks are the renderer's, under this canvas. Where the outlined tile's own strokes would cover one (at its
      // corners), this canvas is cut away over it: a hole of the mark's own shape, where and as large as the renderer
      // draws it (pattern-gl.js: a mark's radius on the plane is 0.08 of its scale, 0.125 when it is the chosen one,
      // and no more than MARK_PX on the screen), and its white rim wider.
      const M = mul(V, base);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000'; ctx.strokeStyle = '#000'; ctx.lineJoin = 'round';
      for (const mk of ownMarks) {
        const a = apply(M, mk.P), q = apply(M, mk.Q), x = X(a), y = Y(a);
        const on = pick && pick.t === 'd' && pick.cls === mk.cls, k = on ? 0.125 : 0.08;
        const unit = R / (1 + a[2]);                               // px to a unit of length where the mark is
        const r = 2 * unit * Math.tanh(0.5 * Math.min(k * markScale, ((k / 0.08) * MARK_PX) / unit));
        if (!(r >= 1.2)) continue;                                 // too small to be covered by anything
        const hole = new Path2D();
        markShape(hole, mk.order, x, y, r, Math.atan2(Y(q) - y, X(q) - x));
        ctx.fill(hole); ctx.lineWidth = on ? 3.8 : 2.6; ctx.stroke(hole);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
    hots = found;
    placeTip();

    // the edge of the world: the ball's limb, the disc's rim
    if (kind !== 'E') {
      if (kind === 'S') {
        const g = ctx.createRadialGradient(cx - 0.3 * R, cy - 0.35 * R, 0.1 * R, cx, cy, R);
        g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(10,20,30,0.3)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.lineWidth = 1.2; ctx.strokeStyle = css(DARK, 0.55); ctx.stroke();
    }
    const ms = performance.now() - t0;
    times.push(ms); if (times.length > 240) times.shift();
    drawCount++;
    // without the graphics card: a moving hand wants some 25 frames a second: fewer tiles next time if this took longer, more if there was time to spare
    if (quick && kind === 'H' && !onGL) budget = Math.round(Math.max(350, Math.min(2200, budget * Math.max(0.6, Math.min(1.3, 34 / Math.max(1, ms))))));
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(draw); };
  /** Draw in this frame (a step of a scroll or a glide has just moved the pattern: no frame is lost waiting for the next). */
  const drawNow = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; } draw(); };

  // ---- the note on a glued edge of the outlined tile
  /** The glued edge that passes within r px of a point of the canvas, or null. */
  function spotAt(x, y, r) {
    let best = null, bd = r;
    for (const h of hots) for (let i = 0; i + 1 < h.poly.length; i++) {
      const p = h.poly[i], q = h.poly[i + 1], vx = q[0] - p[0], vy = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * vx + (y - p[1]) * vy) / (vx * vx + vy * vy || 1)));
      const d = Math.hypot(x - p[0] - t * vx, y - p[1] - t * vy);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }
  function placeTip() {
    if (!tipEl) return;
    const all = hot === null ? [] : hots.filter((h) => h.letter === hot);
    if (!all.length) { tipEl.hidden = true; if (hot !== null && !hots.some((h) => h.letter === hot)) hot = null; return; }
    const h = all.reduce((a, b) => (b.y < a.y ? b : a));                // the upper of its edges: the note sits above it
    tipEl.textContent = all.length > 1 ? 'These two edges are glued to each other, arrow onto arrow, when the pattern folds up.' : 'This edge is glued to the other one of its colour, arrow onto arrow, when the pattern folds up.';
    tipEl.hidden = false;
    const half = Math.min(118, W / 2 - 6), below = h.y < 96;
    tipEl.style.left = canvas.offsetLeft + Math.max(half + 6, Math.min(W - half - 6, h.x)) + 'px';
    tipEl.style.top = canvas.offsetTop + h.y + 'px';
    tipEl.toggleAttribute('data-below', below);
  }
  function setHot(letter) {
    if (letter === hot) return;
    hot = letter;
    schedule();
  }

  // ---- sliding the pattern about
  let drag = null, lastTap = 0, still = 0;
  // The pointers down on the canvas. Two at once are a pinch, which does nothing here: the slide the first finger began
  // ends where it is (no coast), and no finger slides the pattern until all are up. Before, each new pointer took the
  // slide over: a pinch slid the pattern with the second finger and flung it as that finger lifted (the review, Sat 28
  // Nov 2026).
  const fingers = new Set();
  let pinch = false;
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  // A slide coasts on a little once the hand lets go, and slows to a stop (his ask, Sat 21 Nov 2026 10:47: "add slight
  // inertia for when I slide things"). Shepherd, the page's own agent, added it to the live page at 10:49 by editing the
  // built file; this is that glide in the source, with its numbers: the speed is the hand's over its last 90 ms, none
  // below 0.12 px per ms or once the hand rested 70 ms before letting go, at most 2.5 px per ms, and it falls to a third
  // in about a fifth of a second. Each frame moves the point under the place the hand let go, as one more step of the
  // drag would. A new touch, a wheel, a key, a reset or a pattern from another screen stops it; reduced motion has none.
  let coast = 0;
  const FADE = 200, MIN_SPEED = 0.12, MAX_SPEED = 2.5;      // ms; px per ms
  // A two-finger scroll is gathered and let out over a few frames (wheel-smooth.js), about the middle of the pane.
  const pan = createPanFilter();
  let wheelRaf = 0, wPrev = 0;
  const stopWheel = () => { if (wheelRaf) { cancelAnimationFrame(wheelRaf); wheelRaf = 0; } pan.clear(); };
  const stopCoast = () => { if (coast) { cancelAnimationFrame(coast); coast = 0; } stopWheel(); };
  function stepWheel(now) {
    wheelRaf = 0;
    if (!model) { pan.clear(); return; }
    const done = pan.rest() < 0.05;
    const [dx, dy] = done ? pan.flush() : pan.step(now - wPrev);
    wPrev = now;
    if (dx || dy) {
      // about the middle of the pane, not the pointer: on the ball and in the disc a slide about another point also
      // turns the pattern a little, and a scroll up and back down would leave it turned
      V = G.fix(mul(wheelPanTransform(G, lay().R, dx, dy), V), vHand());
      recentre(null);
    }
    clearTimeout(still);
    if (!done) { quick = true; drawNow(); wheelRaf = requestAnimationFrame(stepWheel); return; }
    still = setTimeout(() => { settle(); quick = false; schedule(); }, 140);     // it rests: the outline comes back, the picture is drawn in full
    drawNow();
  }
  // A wheel that is scrolling the page goes on scrolling the page when the pattern slides in under the pointer: for
  // 450 ms after the last such scroll, and until the pointer itself moves, a wheel here is the page's (the same latch
  // as the 3D pane's, turning.js; the report's "scroll hijacking").
  const PAGE_SCROLL_HOLD_MS = 450;
  let pageScrollLatched = false, pageScrollUntil = 0, lastPtrX = NaN, lastPtrY = NaN, scrollPtrX = NaN, scrollPtrY = NaN;
  const markPageScroll = () => { pageScrollLatched = true; pageScrollUntil = performance.now() + PAGE_SCROLL_HOLD_MS; scrollPtrX = lastPtrX; scrollPtrY = lastPtrY; };
  if (typeof window.addEventListener === 'function') window.addEventListener('scroll', markPageScroll, { passive: true });
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('wheel', (e) => { if (e.target !== canvas) markPageScroll(); }, { capture: true, passive: true });
    document.addEventListener('pointermove', (e) => {
      const moved = !Number.isFinite(scrollPtrX) || Math.hypot(e.clientX - scrollPtrX, e.clientY - scrollPtrY) > 6;
      lastPtrX = e.clientX; lastPtrY = e.clientY;
      if (pageScrollLatched && moved && performance.now() > pageScrollUntil && e.target === canvas) pageScrollLatched = false;
    }, { capture: true, passive: true });
  }
  function release(was, t) {
    const pts = was.trail;
    if (calm || !pts || pts.length < 2 || typeof requestAnimationFrame !== 'function') return false;
    const last = pts[pts.length - 1];
    if (t - last.t > 70) return false;                         // the hand stopped before it let go
    let first = last;
    for (let i = pts.length - 2; i >= 0 && last.t - pts[i].t <= 90; i--) first = pts[i];
    const dt = last.t - first.t;
    if (dt < 8) return false;
    let vx = (last.x - first.x) / dt, vy = (last.y - first.y) / dt;
    const s = Math.hypot(vx, vy);
    if (s < MIN_SPEED) return false;
    if (s > MAX_SPEED) { vx *= MAX_SPEED / s; vy *= MAX_SPEED / s; }
    const x = last.x, y = last.y;
    let prev = performance.now();
    const step = (now) => {
      coast = 0;
      if (!model) return;
      const dt2 = Math.min(50, Math.max(0, now - prev)), k = Math.exp(-dt2 / FADE);
      prev = now;
      const dx = vx * FADE * (1 - k), dy = vy * FADE * (1 - k);
      vx *= k; vy *= k;
      if (dx || dy) {
        V = G.fix(mul(G.translate(unproject(x, y), unproject(x + dx, y + dy)), V), vHand());
        recentre(null);
      }
      if (Math.hypot(vx, vy) > 0.02) { quick = true; drawNow(); coast = requestAnimationFrame(step); return; }
      settle();                                                 // the outlined tile went out of sight: it comes back
      clearTimeout(still); quick = false; drawNow();
    };
    coast = requestAnimationFrame(step);
    return true;
  }
  canvas.addEventListener('pointerdown', (e) => {
    // A scroll being let out (trackpad momentum too) or a glide, stopped by this press, comes to rest unless a slide
    // takes over (pointermove clears `still`): a tap, a right click or a pinch set no rest timer of their own, so the
    // frame at rest never came and the disc's frame loop ran on (found by the final review, Sat 28 Nov 2026)
    const moving = !!(coast || wheelRaf);
    stopCoast();
    if (moving) { clearTimeout(still); still = setTimeout(() => { settle(); quick = false; schedule(); }, 140); }
    pageScrollLatched = false; pageScrollUntil = 0;
    if (e.isPrimary) { fingers.clear(); pinch = false; }       // a mouse, or the first finger of a touch: nothing else is down
    fingers.add(e.pointerId);
    if (fingers.size > 1) {
      if (drag) { drag = null; clearTimeout(still); quick = false; settle(); schedule(); }
      pinch = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* a synthetic pointer */ }
      return;
    }
    if (!model || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const [x, y] = local(e);
    drag = { id: e.pointerId, p0: unproject(x, y), V0: V.slice(), x, y, moved: false, trail: [{ x, y, t: performance.now() }] };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* a synthetic pointer: no capture, the drag still works */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) {
      // a mouse resting on a glued edge of the outlined tile: say what it is
      if (model && e.pointerType === 'mouse') { const [hx, hy] = local(e), h = spotAt(hx, hy, 9); setHot(h ? h.letter : null); }
      return;
    }
    if (drag.id !== e.pointerId) return;
    const [x, y] = local(e);
    const t = performance.now();
    drag.trail.push({ x, y, t });
    while (drag.trail.length > 2 && t - drag.trail[0].t > 120) drag.trail.shift();
    if (Math.hypot(x - drag.x, y - drag.y) > 3) drag.moved = true;
    if (!drag.moved) return;
    setHot(null);
    const p = unproject(x, y);
    V = G.fix(mul(G.translate(drag.p0, p), drag.V0), vHand());
    drag.V0 = recentre(drag.V0);
    // a very long stroke: start afresh from here, so that no huge slide has to be undone by a huge view
    if (G.kind === 'H' && G.dist(drag.p0, p) > 2.6) { drag.p0 = p; drag.V0 = V.slice(); }
    quick = true; clearTimeout(still);
    schedule();
  });
  const up = (e) => {
    fingers.delete(e.pointerId);
    if (pinch) { if (!fingers.size) pinch = false; return; }
    if (!drag || drag.id !== e.pointerId) return;
    const was = drag;
    drag = null;
    if (!was.moved) {
      // a tap on a glued edge: its note, and off again on the next tap
      const h = spotAt(was.x, was.y, 20);
      if (e.pointerType !== 'mouse') setHot(h && h.letter !== hot ? h.letter : null);
      const now = performance.now();
      if (now - lastTap < 320) { api.resetView(); lastTap = 0; } else lastTap = now;
      return;
    }
    if (e.type === 'pointerup' && release(was, performance.now())) return;     // it coasts, and settles when it stops
    if (settle()) schedule();                                           // the outlined tile was dragged out of sight: it comes back
    still = setTimeout(() => { quick = false; schedule(); }, 140);      // the far rim is filled in once the hand is still
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  // A trackpad's two-finger swipe slides the pattern as well (Shepherd's change on the live page, Sat 21 Nov 2026
  // 20:15, for his note that on the MacBook's trackpad a finger drag only zoomed): a wheel without ctrl slides the
  // pattern by the scroll, the way the fingers go with natural scrolling; a mouse wheel slides it too. A trackpad's
  // pinch (a wheel with ctrl) does nothing here: the browser zooms the page (a pinch on a touch screen does nothing
  // either: pointerdown above). Since Fri 27 Nov 2026 the scroll is let out evenly, frame by frame (stepWheel above).
  canvas.addEventListener('wheel', (e) => {
    if (!model || e.ctrlKey) return;
    if (pageScrollLatched) { pageScrollUntil = performance.now() + PAGE_SCROLL_HOLD_MS; return; }       // the page's scroll
    e.preventDefault();
    if (coast) { cancelAnimationFrame(coast); coast = 0; }
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 30; dy *= 30; } else if (e.deltaMode === 2) { dx *= 300; dy *= 300; }
    dx = Math.max(-240, Math.min(240, dx)); dy = Math.max(-240, Math.min(240, dy));
    if (!dx && !dy) return;
    setHot(null);
    pan.push(dx, dy);
    if (!wheelRaf) { wPrev = performance.now() - 16; wheelRaf = requestAnimationFrame(stepWheel); }
  }, { passive: false });
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !drag) setHot(null); });
  canvas.addEventListener('keydown', (e) => {
    if (!model) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (e.key === '0' || e.key === 'Home') { api.resetView(); e.preventDefault(); return; }
    if (!d) return;
    e.preventDefault();
    stopCoast();
    const step = G.kind === 'E' ? 0.5 * Math.sqrt(area) : G.kind === 'S' ? 0.2 : 0.35;
    V = G.fix(mul(G.translate(G.origin, G.polar(step, Math.atan2(d[1], d[0]))), V), vHand());
    recentre(null);
    settle();
    // a held key is a slide: drawn as one (the plane's sheet is laid, not drawn afresh at each step), and in full once it rests
    quick = true; clearTimeout(still);
    still = setTimeout(() => { quick = false; schedule(); }, 140);
    schedule();
  });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (model) schedule(); }).observe(canvas);
  // A change of the screen's pixel ratio alone (the window taken to a screen of another density; a browser zoom that
  // leaves the pane's box as it was) changes no size the observer sees, and nothing else redraws: the canvas and the
  // cards stayed at the old resolution, soft, until the next motion (the review, Sat 28 Nov 2026). A media query on the
  // ratio says when it changes, and is asked again for the new one each time.
  const watchRatio = () => {
    const q = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    const on = () => {
      if (q.removeEventListener) q.removeEventListener('change', on); else if (q.removeListener) q.removeListener(on);
      if (model) schedule();
      try { watchRatio(); } catch (err) { /* as before */ }
    };
    if (q.addEventListener) q.addEventListener('change', on); else if (q.addListener) q.addListener(on);
  };
  if (typeof window.matchMedia === 'function') try { watchRatio(); } catch (err) { /* no such query here: as before */ }

  /** The drawing time of the last frames, in ms: { last, p50, max, n, count } (for the checks; count: every frame drawn so far). */
  const perfOf = () => {
    if (!times.length) return { last: 0, p50: 0, max: 0, n: 0, count: drawCount };
    const sorted = times.slice().sort((a, b) => a - b);
    return { last: times[times.length - 1], p50: sorted[sorted.length >> 1], max: sorted[sorted.length - 1], n: times.length, count: drawCount };
  };
  const api = {
    set(m) {
      stopCoast();
      hot = null; hots = []; home = null; if (tipEl) tipEl.hidden = true;
      if (!m) { usingGL = false; ownMarks = []; usingSph = false; sphDrew = false; sheet = null; lattice = undefined; onSheet = false; if (gl) gl.setVisible(false); if (sph) sph.release(); model = null; G = null; sel = null; stats = { tiles: 0, drawn: 0 }; size(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); return; }      // a signature no pattern has
      model = m; G = m.D.G; sel = null; quick = false;
      cache = new Map(); sheet = null; lattice = undefined; sheetMiss = 0; onSheet = false;
      reach = m.D.n ? Math.max(...m.D.verts.map((v) => G.dist(v, m.D.at))) : 0;
      area = m.D.n ? Math.abs(G.area(m.D.verts)) || 1 : 1;
      des = design(m.D);
      toCard();                     // a hyperbolic pattern goes to the graphics card, when there is one
      toSph();                      // and a pattern on the ball to its own
      size(); firstView(); draw();
    },
    select(i) { sel = i; schedule(); },
    resetView() { stopCoast(); if (!model) return; firstView(); quick = false; schedule(); },
    /** Where the pattern and its outlined tile are on the screen, to hand to another screen: { V, base, turned } (turned: base turns the plane over; null: no pattern). */
    getView() { return model ? { V: V.slice(), base: base.slice(), turned: bRev } : null; },
    /** Put the pattern where another screen has it (what its getView() gave). Anything else is left alone. */
    setView(v) {
      const nine = (m) => Array.isArray(m) && m.length === 9 && m.every(Number.isFinite);
      if (!model || !v || !nine(v.V) || !nine(v.base)) return false;
      stopCoast();
      vRev = det(v.V) < 0; bRev = !!v.turned;              // V is always near the middle of the view: its determinant can be trusted
      V = G.fix(v.V, vHand()); base = G.fix(v.base, bHand());
      quick = false; schedule();
      return true;
    },
    draw, redraw: schedule,
    /** For the checks: time the graphics card (true), where its timer is offered; gpuTimes() then gives and empties the times gathered, in ms (null: no card, or no timer). Both cards: the disc's and the ball's. */
    gpuTiming(on) {
      gpuTimingOn = !!on;
      let ok = false;
      if (gl) { gl.setGpuTiming(!!on); ok = gl.gpuTimerSupported(); }
      if (sph) { sph.setGpuTiming(!!on); ok = sph.gpuTimerSupported() || ok; }
      return ok;
    },
    gpuTimes: () => {
      let any = false;
      const out = [];
      if (gl && gl.gpuTimerSupported()) { any = true; out.push(...gl.consumeGpuSamples()); }
      if (sph && sph.gpuTimerSupported()) { any = true; out.push(...sph.consumeGpuSamples()); }
      return any ? out : null;
    },
    /** For the tests: draw every pattern here, tile by tile, every frame, as before there were cards and sheets (true): the ball and the disc without their cards, the plane without its sheet; or as usual again (false). */
    direct(on) { noSheet = !!on; forceDirect = !!on; if (model) { toCard(); toSph(); draw(); } },
    /** For the checks: the ball's card, if one was made: { samples a pixel, the card's name, its canvas in px, lost }. */
    sphereInfo: () => (sph ? sph.info() : null),
    /** For the checks: the ball's card draws the next frame afresh even if nothing moved (it otherwise keeps the picture it has). */
    redrawCard() { if (sph) sph.invalidate(); schedule(); },
    /** For the tests: the plane's sheet in hand: the view it was drawn for, the pattern's two periods on the screen, its margins, and where it was last laid. */
    sheetInfo: () => (sheet ? { Vc: sheet.Vc.slice(), s: sheet.s.map((v) => v.slice()), mx: sheet.mx, my: sheet.my, at: sheet.at ? sheet.at.slice() : null, size: [sheet.canvas.width, sheet.canvas.height] } : null),
    /** For the tests: bring out a glued pair as a pointer on it does. Pairs are named a, b, ... in the order they are met going round the tile (null: none). */
    point(letter) { setHot(letter); if (model) draw(); },
    // gl: the disc's card has the pattern; sphereGL: the ball's card drew the last frame; sheet: the plane's sheet did; direct: direct(true) is on
    state: () => ({ kind: G && G.kind, ...stats, gl: usingGL, sphereGL: sphDrew, sheet: onSheet, direct: forceDirect, perf: perfOf(), V: V.slice(), base: base.slice(), sel, turned: bRev, shapes: des.length, home: home && home.slice(), hot, edges: hots.map((h) => ({ letter: h.letter, x: Math.round(h.x), y: Math.round(h.y), color: css(h.color), heads: h.heads })) }),
  };
  return api;
}
