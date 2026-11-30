// glue.js — the Pattern pane of PQRS kernel fields: the two-features-two-handles pane (generated copy, pane.gen.js)
// drawing only its OVERLAY (the cone marks, the partition lines when asked for, the rim), with the kernel field
// drawn UNDER it on a canvas of its own (src/kf/layer.js), in the same frame and with exactly the pane's camera.
//
//   const glue = createPatternGlue(canvas, { tip, look, lines, labels });   labels: 'legend' (default) | 'pills' | 'none'
//   glue.show(state, { keepView })   draw the state (keepView: a slider moved; without it the pattern's first view)
//   glue.still(invQ)                 a flip: NOTHING is drawn; the next show() lays the new cut where the picture is
//   glue.reset()                     the pattern's first view
//   glue.redraw()                    after the pane was hidden (a tab) or resized
//   glue.setLook(look)               the kernel panel moved: the same view, the field of the look
//   glue.setLines(on)                the "Partition lines" box (off at first); the view stays bit for bit (no pixel of
//                                    the pane changes but the lines themselves)
//   glue.camera                      the camera of the last frame, in the layer's form (device px)
//   glue.probe()                     for checks: per cone point, where the pane draws the copy nearest the view's
//                                    middle (device px) and the field's colour there
//   glue.pattern, glue.model, glue.kind, glue.waiting, glue.shownState, glue.fd, glue.look, glue.lines, glue.fieldCanvas
//
// THE STACK in the pane's wrap, bottom to top: canvas.kf-field (the field: WebGL2, the whole pane, its buffer the
// pane's own size), canvas.pat-gl (the pane's per-pixel overlay on the hyperbolic plane: marks, lines, rim, on a
// transparent ground), #pattern (the pane's 2D canvas: on 2222 the marks and lines; it takes every pointer event),
// div.kf-legend (which mark is which label; or div.kf-pills, the option of pills on the copies). The field is drawn from inside the pane's own draw() (pane.gen.js onFrame), before
// the overlay, in the same task: a coast, the eased wheel or a drag can never show the field one frame behind.
//
// WHAT IS DRAWN FOR WHICH STATE. Everything (the overlay's model, the field's data, the pills' copies) belongs to
// the state the pane's model was made for (`shownState`). After a press on another card the page's state is a flip
// ahead and nothing is drawn (still); the next slider move draws the new cut's state, laid where the picture was
// (view <- view . invQ, as PQRS pillows does). So a press without a move changes no pixel.
import { buildPatternModel, invH, so21ToPSU, psuToSO21, psuMul } from '../../../two-features-two-handles/src/handles.js';
import { createPattern } from './pane.gen.js';
import { carriedView, layModelFor } from './carry.js';
import { mul, inv, I3, det } from '../../../classification-of-surfaces/src/sym/geom.js';
import { fieldData, evalField, colourOf } from '../kf/data.js';
import { createFieldLayer } from '../kf/layer.js';
import { normalizeLook, DEFAULT_LOOK } from '../kf/params.js';
import { sealLines } from './seals.js';
import { createPillTracker, createPillLayer } from './pills.js';
import { createLegend } from './legend.js';
import { featureClasses, copiesNear, toScreen, viewMiddle } from './copies.js';
import { featureLabel, cardsOf, keyOf } from '../../../pqrs-pillows/src/state.js';

/** The model the pane is fed: the engine's, with the four cone points marked alike, no print, no paper. */
export function overlayModel(state, { lines = false } = {}) {
  const model = buildPatternModel(state, { dark: false });
  const cones = model.A.classes.filter((c) => c.n > 1 && c.kind === 'cone').map((c) => c.id);
  let D = model.D;
  // 2222: the pane sizes a mark by the tile's room D.clear, and the engine's tile is another polygon for every cut;
  // PQRS pillows hands over the orbifold's own room (half the shortest seal) so that a press changes no mark.
  if (D.G.kind === 'E') {
    const least = shortestSeal(state);
    if (Number.isFinite(least) && least > 0) D = { ...D, clear: 0.495 * least };
  }
  const out = { ...model, D, marks: cones, lines: [], dots: [], design: () => [], paper: false };
  // 2222: the marks at 0.55 of the pane's size (an order-2 lens 9 css px long instead of 16), the weight of the
  // hyperbolic patterns' marks, so that a rosette's eye stays visible (verify/visual 2222-lenses-heavy, Sun 29 Nov 2026)
  if (D.G.kind === 'E') out.markScaleE = 0.55;
  if (lines) out.lines = sealLines(state, out);
  return out;
}
/** The shortest of the cards' own seals (whole, untrimmed), as PQRS pillows measures the room on 2222. */
function shortestSeal(state) {
  let least = Infinity;
  try {
    for (const card of cardsOf(state)) for (const [a, b] of card.seals || []) least = Math.min(least, Math.hypot(a[0] - b[0], a[1] - b[1]));
  } catch (err) { least = Infinity; }
  return least;
}

/** The layer's camera from one of the pane's frames: device px, and the view -> pair frame map. */
export function cameraOf(f) {
  const Vinv = Float64Array.from(f.kind === 'H' ? invH(f.V) : inv(f.V));
  return { kind: f.kind, Vinv, cx: f.cx * f.dpr, cy: f.cy * f.dpr, R: f.R * f.dpr, W: Math.max(1, Math.round(f.W * f.dpr)), H: Math.max(1, Math.round(f.H * f.dpr)), dpr: f.dpr };
}

export function createPatternGlue(canvas, opts = {}) {
  const wrap = canvas.parentNode;
  const doc = canvas.ownerDocument;
  let look = normalizeLook(opts.look || DEFAULT_LOOK), linesOn = !!opts.lines;
  let shownState = null, shownFd = null, model = null, kind = null, pending = null, muted = false;
  let camera = null, lastFrame = null, frames = 0, fieldError = null;

  // ---- the field's canvas: first in the wrap, under everything the pane makes
  const fieldCanvas = doc.createElement('canvas');
  fieldCanvas.className = 'kf-field';
  fieldCanvas.setAttribute('aria-hidden', 'true');
  fieldCanvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:0;';
  wrap.insertBefore(fieldCanvas, wrap.firstChild);
  let layer = null;
  try { layer = createFieldLayer(fieldCanvas, opts.preserve ? { preserve: true } : {}); } catch (err) { layer = null; fieldError = String(err && err.message ? err.message : err); }
  if (layer && !layer.ok && layer.error) fieldError = layer.error;
  // a lost context comes back blank: the layer makes its program again, and the pane draws the frame again here. The
  // overlay's context (canvas.pat-gl, below) makes its programs again but not the model's data, which only set()
  // uploads: so the model is set again, exactly (the view bit for bit), and drawn (verify/code F5: after a restore the
  // Pattern pane had no cone marks until the next slider move)
  const restored = () => { setTimeout(() => { if (!shownState) return; if (model) pattern.set(model, { keepView: true, exact: true }); pattern.draw(); }, 0); };
  fieldCanvas.addEventListener('webglcontextrestored', restored);

  // ---- the labels: a small fixed legend (never hops; the default), or pills on the copies (opts.labels: 'pills')
  const labels = opts.labels === 'pills' || opts.labels === 'none' ? opts.labels : 'legend';
  const tracker = createPillTracker();
  const pillLayer = labels === 'pills' ? createPillLayer(wrap) : null;
  const legend = labels === 'legend' ? createLegend(wrap) : null;
  let lastPills = null, restTimer = 0;

  function drawField(f) {
    if (!layer || !layer.ok || !shownFd) return;
    const cam = cameraOf(f);
    if (fieldCanvas.width !== cam.W) fieldCanvas.width = cam.W;
    if (fieldCanvas.height !== cam.H) fieldCanvas.height = cam.H;
    try { layer.draw(shownFd, look, cam); fieldError = null; } catch (err) { fieldError = String(err && err.message ? err.message : err); }
    camera = cam;
  }
  function placePills(f, { fade = false } = {}) {
    if (!pillLayer || !shownState) return;
    try {
      lastPills = tracker.frame(f, shownState, f.model);
      pillLayer.update(lastPills, { fade });
    } catch (err) { lastPills = null; pillLayer.clear(); }
    // a label that has faded away comes back only once the picture rests
    clearTimeout(restTimer);
    if (lastPills && lastPills.some((p) => !(p.alpha > 0.001))) restTimer = setTimeout(atRest, 320);
  }
  function atRest() {
    restTimer = 0;
    const f = lastFrame;
    if (!f || !lastPills || pattern.isUserInteracting()) { if (f && lastPills) restTimer = setTimeout(atRest, 320); return; }
    const gone = lastPills.filter((p) => !(p.alpha > 0.001)).map((p) => p.f);
    if (!gone.length) return;
    tracker.repick(f, shownState, f.model, gone);
    placePills(f, { fade: true });
  }

  const pattern = createPattern(canvas, {
    ...(opts.tip ? { tip: opts.tip } : {}),
    gl: { fixedScale: true, preserve: !!opts.preserve },
    onFrame(f) {
      if (muted) return;
      frames++;
      if (opts.onView) { try { opts.onView(); } catch (err) { /* the page's */ } }
      // the pane's live arrays: copied before anything keeps them
      lastFrame = { ...f, V: f.V.slice(), vPsu: f.vPsu ? f.vPsu.slice() : null };
      drawField(lastFrame);
      placePills(lastFrame);
    },
    onRight(g, k) { if (!muted) tracker.right(g, k); },
    onReset() { if (!muted) tracker.reset(); },
    afterFrame: opts.afterFrame || null,
  });
  { const ov = wrap.querySelector('canvas.pat-gl'); if (ov) ov.addEventListener('webglcontextrestored', restored); }

  /** The field's data of a state in the look; a state the field cannot be made for leaves the field blank (never stale). */
  function fieldOf(state) {
    try { return fieldData(state, look); } catch (err) {
      fieldError = String(err && err.message ? err.message : err);
      try { if (layer && layer.ok) layer.clear(); } catch (e) { /* nothing to clear */ }
      return null;
    }
  }

  /** A flip happened (invQ: the new state's frame carried back to the old one's). Nothing is drawn. */
  function still(invQ, nextState = null, o = {}) {
    if (invQ && kind) pending = pending ? mul(pending, invQ) : invQ.slice();
    if (nextState) show(nextState, o);
  }

  function show(state, { keepView = false } = {}) {
    const next = overlayModel(state, { lines: linesOn }), nextKind = next.D.G.kind;
    const before = pending && keepView && nextKind === kind ? pattern.getView() : null;
    // what the pane's draws below read: the new state, its field, its model
    const prevState = shownState;
    shownState = state; shownFd = fieldOf(state); model = next;
    if (before && before.V) {
      // both draws happen in this task, so no frame shows the view the model starts with; the first is muted
      const lay = layModelFor(prevState, state) || next;           // (carry.js: the copy held still is the near one)
      muted = true;
      // carryMotion / keepMotion: a coast or the eased wheel under way goes on through the carry (it moves the view on
      // the left, the carry is on the right): the first step after a press stopped it dead (verify/rejumps-1 E)
      try { pattern.set(next, { carryMotion: true }); } finally { muted = false; }
      const V = carriedView(before.V, pending, lay, kind);
      tracker.carry(before.V, V, nextKind);
      pattern.setView({ V, base: I3.slice(), turned: false }, { moving: false, sync: true, keepMotion: true });
    } else {
      // keepMotion: a coast or the eased wheel under way goes on through a slider's frame (Play calls this every
      // frame; without it each frame stopped a coast dead and landed the wheel's whole glide at once: verify/code F2)
      pattern.set(next, { keepView: !!keepView && nextKind === kind, keepMotion: true });
    }
    pending = null;
    kind = nextKind;
    fillLegend();
  }

  /** The legend: per label, the field's colour at its cone point (the rosette's middle), its order. */
  function fillLegend() {
    if (!legend || !shownState || !shownFd || !model) return;
    try {
      const C = featureClasses(shownState, model);
      legend.update([0, 1, 2, 3].map((f) => {
        const home = model.home[shownState.perm.indexOf(f)], rgb = colourOf(evalField(shownFd, home), look).map((c) => Math.max(0, Math.min(255, Math.round(255 * c))));
        return { f, label: featureLabel(shownState, f), n: C.orderOf[f], rgb };
      }));
    } catch (err) { legend.clear(); }
  }

  function setLook(next) {
    const L = normalizeLook(next);
    if (JSON.stringify(L) === JSON.stringify(look)) return false;
    look = L;
    // drawn NOW, in the caller's task (pane.draw: the field from inside the pane's own draw, then the overlay), as the
    // Surface pane and the legend are: pattern.redraw() is the pane's schedule(), a frame later when asked from inside
    // a frame (the page's setLook runs in one), and every look change showed one frame with the solid and the legend in
    // the new look and the disc in the old (verify/jumps look-switch-half-frame, Sun 29 Nov 2026)
    if (shownState) { shownFd = fieldOf(shownState); pattern.draw(); fillLegend(); }
    return true;
  }
  function setLines(on) {
    on = !!on;
    if (on === linesOn) return false;
    linesOn = on;
    // the same pattern with other furniture: the pane keeps its view bit for bit (pane.gen.js set exact: no fold of
    // the base into the view, no recentring), so a box ticked and unticked gives back the very same pixels. (With a
    // plain keepView the view was re-folded to another copy, the same picture in exact arithmetic, but the overlay's
    // float32 marks came out a few levels off: the gate's lines check, Sun 29 Nov 2026.)
    if (shownState) { model = overlayModel(shownState, { lines: linesOn }); pattern.set(model, { keepView: true, exact: true }); }
    return true;
  }

  /**
   * The pattern's view as the address writes it (verification round, Sun 29 Nov 2026: a reload of the page's own
   * address gave the pattern's first view, 68 % of its pixels other: verify/jumps reload-not-same-picture), in the frame
   * of `state` (the page's: after a press not yet drawn, the new cut's, as the next show() would lay it). The pane keeps
   * its view as two parts, V and base (the outlined tile's place, which the overlay's marks are drawn by); both are
   * written: on the hyperbolic plane two spinors [ar, ai, br, bi] (|a|^2 - |b|^2 = 1, ar >= 0), on the plane (2222)
   * two motions [angle, tx, ty]. null when there is no pattern.
   */
  function viewCode(state = shownState) {
    const v = pattern.getView();
    if (!v || !kind) return null;
    let V = v.V, base = v.base;
    if (pending && state && shownState && keyOf(state) !== keyOf(shownState)) {
      const lay = layModelFor(shownState, state) || overlayModel(state);
      V = carriedView(v.V, pending, lay, kind); base = I3.slice();
    }
    const code = (M) => {
      if (kind === 'H') {
        let g = so21ToPSU(M, det(M) < 0).slice(0, 4);
        if (g[0] < 0 || (g[0] === 0 && g[1] < 0)) g = g.map((x) => -x);
        return g;
      }
      return [Math.atan2(M[3], M[0]), M[2], M[5]];
    };
    const out = [...code(V), ...code(base)];
    return out.every(Number.isFinite) ? out : null;
  }
  /** Put the pattern at a view the address wrote (viewCode's form; or the whole view alone, base the identity). */
  function setViewCode(c) {
    if (!Array.isArray(c) || !kind || !c.every(Number.isFinite)) return false;
    const m = (part) => {
      if (kind === 'H' && part.length === 4) {
        const [ar, ai, br, bi] = part, n2 = ar * ar + ai * ai - br * br - bi * bi;
        if (!(n2 > 0)) return null;
        const k = 1 / Math.sqrt(n2);
        return psuToSO21([ar * k, ai * k, br * k, bi * k, 0]);
      }
      if (kind === 'E' && part.length === 3) { const [a, tx, ty] = part; return [Math.cos(a), -Math.sin(a), tx, Math.sin(a), Math.cos(a), ty, 0, 0, 1]; }
      return null;
    };
    const n = kind === 'H' ? 4 : 3;
    if (c.length !== n && c.length !== 2 * n) return false;
    const V = m(c.slice(0, n)), base = c.length === 2 * n ? m(c.slice(n)) : I3.slice();
    if (!V || !base) return false;
    pending = null;
    return pattern.setView({ V, base, turned: false }, { moving: false, sync: true });
  }

  /** For the checks: each cone point's copy nearest the middle of the view, its device px, the field's colour there. */
  function probe() {
    const f = lastFrame;
    if (!f || !shownState || !shownFd) return null;
    const C = featureClasses(shownState, f.model), mid = viewMiddle(f);
    let gl2 = null;
    try { gl2 = opts.preserve ? fieldCanvas.getContext('webgl2') : null; } catch (err) { gl2 = null; }
    return [0, 1, 2, 3].map((feat) => {
      const near = copiesNear(f.model, C.classOf[feat], mid, 2)[0];
      if (!near) return { f: feat, x: NaN, y: NaN };
      const [x, y] = toScreen(f, near.q), F = evalField(shownFd, near.q), rgb = colourOf(F, look);
      const out = { f: feat, n: C.orderOf[feat], q: near.q, x: x * f.dpr, y: y * f.dpr, css: [x, y], F, rgb: rgb.map((c) => Math.round(255 * c)) };
      if (gl2) {
        const px = new Uint8Array(4), X = Math.floor(x * f.dpr), Y = Math.floor(y * f.dpr);
        gl2.readPixels(X, fieldCanvas.height - 1 - Y, 1, 1, gl2.RGBA, gl2.UNSIGNED_BYTE, px);
        out.pixel = Array.from(px);
      }
      return out;
    });
  }

  return {
    show,
    still,
    // (a flip waiting for the next slider move stays waiting: the cut shown is the same, and the next show() lays the
    // new cut where the reset picture is)
    reset() { pattern.resetView(); },
    redraw() { pattern.draw(); },
    setLook,
    setLines,
    probe,
    viewCode,
    setViewCode,
    pattern,
    fieldCanvas,
    get layer() { return layer; },
    get camera() { return camera ? { ...camera, Vinv: camera.Vinv.slice() } : null; },
    get frame() { return lastFrame; },
    get frames() { return frames; },
    get model() { return model; },
    get kind() { return kind; },
    get shownState() { return shownState; },
    get fd() { return shownFd; },
    get look() { return { ...look }; },
    get lines() { return linesOn; },
    get labels() { return labels; },
    get legend() { return legend ? legend.el : null; },
    get pills() { return lastPills ? lastPills.map((p) => ({ ...p })) : null; },
    get pillStats() { return { ...tracker.stats }; },
    get fieldError() { return fieldError; },
    /** Is a flip waiting for the next slider move (the pane still shows the cut it drew last)? */
    get waiting() { return !!pending; },
  };
}
