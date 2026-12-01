// pattern-glue.js — the Pattern pane of PQRS pillows: Two features, two handles' pane as it is (createPattern fed
// buildPatternModel(state)), with ALL THREE partitions drawn on it at all times, and the stillness of a flip.
//
//   const glue = createPatternGlue(canvas, { tip });
//   glue.show(state, { keepView })     draw the state (keepView: a slider moved; without it the pattern's first view).
//                                      With keepView the pillow UNDER THE MIDDLE OF THE VIEW stays where it is on the
//                                      screen (hold.js; his ask of Mon 30 Nov 2026), whatever the pane's outline is on
//   glue.still(invQ, null, { now })    a flip happened: NOTHING is drawn (the pane keeps the model it shows), the motion
//                                      is remembered, and the next show() lays the new cut's model where the picture
//                                      is (view <- view . invQ, as Two features, two handles' page.js pickPair does).
//                                      now: the state as the flip left it (the same picture, the new cut's frame)
//   glue.held                          what the last show() left still: { part: 'first' | 'second', names, ends, tile,
//                                      by } or null (names: the pillow's two cone points; ends: where they are in the
//                                      pane, css px)
//   glue.coneAt(f, x, y)               (the chainmail on) where the copy of cone point f nearest a place of the pane is
//   glue.reset()                       the pattern's first view
//   glue.redraw()                      after the pane was hidden (a tab), or resized
//   glue.pattern                       the createPattern object (state(), getView(), readPatch(): for checks)
//   glue.setChain(on)                  the "Voronoi chainmail" box: the chainmail of PQRS weaves in place of the commas
//                                      (drawn over the pane; see below)
//
// What is changed in the model (pairModel), and nothing else:
//   lines   for each of the three cards (state.js cardsOf), in the partition's own colour (colors.js): its two seals
//           bold and its loop thin. They are the same geodesics of the orbifold whichever partition is the cut, so a
//           flip redraws them where they were (his ask, Fri 27 Nov 2026, 22:55: the lines keep their colours, and
//           switching between sliders changes nothing).
//   marks   the four cone points alike: the pane's blue marks, all four brought out. (A pair is shown by its seal.)
//   D.clear 2222 only: the tile's room, by which the pane sizes marks and thins lines, is made the orbifold's own (below)
//   dots    none.

import {
  buildPatternModel, GE, psuMul, psuInv, psuApplyDisc, psuToSO21, so21ToPSU, invH,
} from '../../two-features-two-handles/src/handles.js';
import { createPattern, locateTilePSU } from '../../two-features-two-handles/src/pattern-ext.js';
import { mul, apply, det, inv, I3 } from '../../classification-of-surfaces/src/sym/geom.js';
import { cardsOf, CARD_KEYS } from './state.js';
import { PART_RGB } from './colors.js';
import { chainmailOf } from './chainmail.js';
import { createChainmailLayer, CHAIN_PALETTE } from './chainmail-layer.js';
import { holdFor } from './hold.js';

export const SEAL_WIDTH = 2, LOOP_WIDTH = 1, LOOP_ALPHA = 0.6;

/** The engine's model of a state with this page's marks and lines (see the head of the file). Pure. */
export function pairModel(state, { dark = false } = {}) {
  const model = buildPatternModel(state, { dark });
  const A = model.A, cones = A.classes.filter((c) => c.n > 1 && c.kind === 'cone').map((c) => c.id);
  const loops = [], seals = [];
  let cards = [];
  try { cards = cardsOf(state); } catch (err) { cards = []; }
  for (const card of cards) {
    const part = CARD_KEYS.indexOf(card.key), color = PART_RGB[part];
    if (!card.onTree && card.seg) loops.push({ a: card.seg[0], b: card.seg[1], color, width: LOOP_WIDTH, alpha: LOOP_ALPHA, steps: 8, role: 'loop', part });
    for (const seal of card.seals || []) seals.push({ a: seal[0], b: seal[1], color, width: SEAL_WIDTH, alpha: 1, steps: 6, role: 'seal', part });
  }
  // 2222 (the pane's canvas path): the pane sizes a mark, and thins a line, by the tile's own room D.clear, and the
  // engine's tile is another polygon for every cut (0.50, 0.47, 0.41 for one and the same 2222). So the marks would
  // change size when another card is touched. The room handed over is the orbifold's own instead: half the shortest
  // seal, which is 0.495 of it at the opening state, as the engine's tile has it there.
  let D = model.D;
  if (D.G.kind === 'E' && cards.length) {
    let least = Infinity;
    for (const card of cards) for (const seal of card.seals || []) least = Math.min(least, Math.hypot(seal[0][0] - seal[1][0], seal[0][1] - seal[1][1]));
    if (Number.isFinite(least) && least > 0) D = { ...D, clear: 0.495 * least };
  }
  return { ...model, D, marks: cones, lines: [...loops, ...seals], dots: [] };
}

/** Two features, two handles' page.js recentreStartView, copied: the view times the symmetry that brings the tile under the middle of the view home. */
function recentreStartView(Vstart, model) {
  const { D, A } = model, kind = D.G.kind;
  if (kind === 'E') {
    let Vc = Vstart.slice();
    const far = (M) => { const p = apply(M, D.at); return p[0] * p[0] + p[1] * p[1]; };
    for (let guard = 0; guard < 120; guard++) {
      let best = -1, bd = far(Vc) - 1e-9;
      for (let i = 0; i < D.n; i++) { const d = far(mul(Vc, A.maps[i])); if (d < bd) { bd = d; best = i; } }
      if (best < 0) break;
      Vc = mul(Vc, A.maps[best]);
    }
    return GE.fix(Vc, 1);
  }
  if (kind !== 'H') return Vstart;
  let vPsu = so21ToPSU(Vstart, det(Vstart) < 0);
  const { g } = locateTilePSU(D, A, psuApplyDisc(psuInv(vPsu), [0, 0]));
  vPsu = psuMul(vPsu, g);
  return psuToSO21(vPsu);
}

export function createPatternGlue(canvas, opts = {}) {
  const pattern = createPattern(canvas, opts.tip ? { tip: opts.tip } : {});
  const mq = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const isDark = () => !!(mq && mq.matches);
  let model = null, kind = null;
  // Flips since the picture was last drawn: the motion from the frame the pane draws in to the frame of the state
  // that will be shown next (the product of the flips' invQ, in order). A FLIP DRAWS NOTHING: the pane goes on
  // showing the model it has, untouched, so no pixel can change when another card is touched. The motion is used
  // when a slider next moves: the new cut's model is then laid where the picture was (view <- view . pending), at
  // the reader's view as it is at that moment (they may have slid the pattern meanwhile).
  let pending = null, pendingState = null, held = null;
  // Is the pattern under a finger or the mouse just now? (On the plane the view is put right behind the pane's back,
  // and the pane's own drag knows nothing of it: while a drag is under way the plane keeps the pane's own rule.)
  let pressed = false;
  canvas.addEventListener('pointerdown', () => { pressed = true; });
  if (typeof window !== 'undefined') for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, () => { pressed = false; });

  /** A flip happened (invQ: the new state's frame carried back to the old one's). Nothing is drawn. o.now: the state as it is after the flip. */
  function still(invQ, nextState = null, o = {}) {
    if (invQ && kind) { pending = pending ? mul(pending, invQ) : invQ.slice(); pendingState = o.now || null; }
    if (nextState) show(nextState, o);
  }
  /** Two states of one cut of one orbifold: a slider's numbers apart. */
  const sameCut = (a, b) => !!a && !!b && a.k === b.k && String(a.perm) === String(b.perm) && String(a.orders) === String(b.orders);
  const same3 = (M) => Math.abs(M[0] - 1) + Math.abs(M[1]) + Math.abs(M[2]) + Math.abs(M[3]) + Math.abs(M[4] - 1) + Math.abs(M[5]) + Math.abs(M[6]) + Math.abs(M[7]) + Math.abs(M[8] - 1) < 1e-12;

  // ---- the Voronoi chainmail (his ask, Sun 29 Nov 2026: a checkbox "Voronoi chainmail"; chainmail.js) ---------------
  // It is drawn over the pane on a canvas of its own (chainmail-layer.js), opaque where the pane draws; the pane goes
  // on underneath as it is, so its view, its slide and the stillness of a flip are untouched, and unticking the box
  // shows the commas exactly as they were. The collars are those of `shownState`, the state the pane last DREW (after
  // a flip that is still the old cut's: nothing is redrawn here either), laid by the pane's own view, which is read
  // every frame while the box is ticked (the pane has no word for "the view moved").
  let chainOn = false, chainLink = false, chainCanvas = null, layer = null, chain = null, chainOf = null, shownState = null, drawnKey = '', poll = 0, chainError = null;
  // FIXED (the "fix" box): fixedOf(state) -> the chain held still on the sphere, as curves of that state's pattern
  // (fixed.js liftChain; page.js hands the function over). They are drawn in place of the state's own collars.
  let fixedOf = null, fixedFor = null, fixedCurves = null, fixedTurn = 0;
  /** The pane's own layout, read off the pane: where the middle of the view is on the canvas, and a unit in css px. */
  function paneLayout(view) {
    const M = mul(view.V, view.base);
    if (kind === 'H') {
      const Mi = invH(M), a = 2 * Math.atanh(0.5);
      const o = pattern.projectTile(apply(Mi, [0, 0, 1])), u = pattern.projectTile(apply(Mi, [Math.sinh(a), 0, Math.cosh(a)]));
      return { cx: o[0], cy: o[1], R: 2 * (u[0] - o[0]) };
    }
    const Mi = inv(M), o = pattern.projectTile(apply(Mi, [0, 0, 1])), u = pattern.projectTile(apply(Mi, [1, 0, 1]));
    return { cx: o[0], cy: o[1], R: u[0] - o[0] };
  }
  /** Draw the chainmail if the box is ticked and anything it depends on changed (or `force`). */
  function drawChain(force = false) {
    if (!chainOn || !layer || !model || !shownState || (kind !== 'H' && kind !== 'E')) return false;
    const view = pattern.getView();
    if (!view || !view.V) return false;
    let L;
    try { L = paneLayout(view); } catch (err) { return false; }
    if (!(L.R > 0) || !Number.isFinite(L.cx) || !Number.isFinite(L.cy)) return false;
    const dark = isDark(), rect = chainCanvas.getBoundingClientRect();
    const key = view.V.map((x) => x.toFixed(9)).join(',') + '|' + [L.cx, L.cy, L.R, Math.round(rect.width), Math.round(rect.height), dark ? 1 : 0, chainLink ? 1 : 0, window.devicePixelRatio || 1, fixedTurn].join(',');
    if (!force && key === drawnKey && chainOf === shownState) return false;
    try {
      if (chainOf !== shownState || !chain || !!chain.link !== chainLink) { chain = chainmailOf(shownState, { link: chainLink }); chainOf = shownState; }
      let fixed = null;
      if (fixedOf) {
        if (fixedFor !== shownState || !fixedCurves) { fixedCurves = fixedOf(shownState) || null; fixedFor = shownState; }
        fixed = fixedCurves;
      }
      layer.draw({ kind, chain, V: view.V, cx: L.cx, cy: L.cy, R: L.R, dark, fixed });
      chainError = null;
    } catch (err) {
      // (numbers the chainmail cannot be worked out for: the pane's own print shows instead)
      chain = null; chainOf = shownState; chainError = String(err && err.message ? err.message : err);
      layer.clear();
    }
    drawnKey = key;
    return true;
  }
  const tick = () => { poll = requestAnimationFrame(tick); drawChain(); };
  /**
   * The box: on, the chainmail lies over the pane's print; off, the pane is as it was. link: INTERLINKED, the two
   * collars of each pillow of the cut linked (chainmail.js).
   */
  function setChain(on, { link = chainLink } = {}) {
    on = !!on;
    if (!!link !== chainLink) { chainLink = !!link; chain = null; drawnKey = ''; if (on && on === chainOn) drawChain(true); }
    if (on === chainOn) return;
    chainOn = on;
    if (on) {
      if (!layer) {
        chainCanvas = document.createElement('canvas');
        chainCanvas.className = 'pq-chain';
        chainCanvas.setAttribute('aria-hidden', 'true');
        canvas.parentNode.insertBefore(chainCanvas, canvas.nextSibling);
        layer = createChainmailLayer(chainCanvas);
      }
      chainCanvas.style.display = 'block';
      drawnKey = '';
      drawChain(true);
      if (!poll && typeof requestAnimationFrame === 'function') poll = requestAnimationFrame(tick);
    } else {
      if (poll) cancelAnimationFrame(poll);
      poll = 0;
      if (chainCanvas) { layer.clear(); chainCanvas.style.display = 'none'; }
    }
  }

  /** The chain held still on the sphere: fn(state) -> its curves in that state's pattern; null: the state's own collars again. */
  function setFixed(fn) {
    fixedOf = typeof fn === 'function' ? fn : null;
    fixedFor = null; fixedCurves = null; fixedTurn++;
    if (chainOn) drawChain(true);
  }

  function show(state, { keepView = false } = {}) {
    const next = pairModel(state, { dark: isDark() }), nextKind = next.D.G.kind, keep = !!keepView && nextKind === kind;
    const before = keep ? pattern.getView() : null;
    let done = false;
    held = null;
    if (before && before.V) {
      const isH = kind === 'H';
      // the view of the frame the picture is in: after a flip the new cut's (the view times the flips' motion)
      const Vf = !pending ? before.V : isH
        ? psuToSO21(psuMul(so21ToPSU(before.V, det(before.V) < 0), so21ToPSU(pending, false)))
        : GE.fix(mul(before.V, pending), 1);
      // THE PILLOW UNDER THE MIDDLE OF THE VIEW STAYS (hold.js): the view goes on by K
      const from = pending ? pendingState : shownState;
      let hold = null;
      if (sameCut(from, state)) {
        try {
          const t0 = performance.now(), fromModel = pending ? buildPatternModel(from, {}) : model;
          hold = holdFor(fromModel, next, apply(isH ? invH(Vf) : inv(Vf), [0, 0, 1]));
          if (hold && !hold.K.every(Number.isFinite)) hold = null;
          if (hold) held = { part: hold.part, names: [state.perm[hold.slot], state.perm[hold.slot + 1]], tile: !same3(hold.tile), by: performance.now() - t0, ends: null };
        } catch (err) { hold = null; }
      }
      // (for the checks: where the seal that stays is in the pane, once the model is set: the new state's own seal
      // of that pair, seen by the view gone on by K)
      const noteEnds = () => {
        if (!held || !hold) return;
        try {
          const L = paneLayout(pattern.getView()), Vh = isH ? psuToSO21(psuMul(so21ToPSU(Vf, det(Vf) < 0), so21ToPSU(hold.K, false))) : mul(Vf, hold.K);
          held.ends = [0, 1].map((n) => { const q = apply(Vh, next.home[hold.slot + n]), k = isH ? 1 / (1 + q[2]) : 1; return [L.cx + L.R * q[0] * k, L.cy - L.R * q[1] * k]; });
        } catch (err) { held.ends = null; }
      };
      if (pending) {
        let V = hold ? (isH ? psuToSO21(psuMul(so21ToPSU(Vf, det(Vf) < 0), so21ToPSU(hold.K, false))) : GE.fix(mul(Vf, hold.K), 1)) : Vf;
        // both draws happen in this task, so no frame shows the view the model starts with
        pattern.set(next);
        try { V = recentreStartView(V, next); } catch (err) { /* the bookkeeping is then done on the next set */ }
        pattern.setView({ V, base: I3.slice(), turned: false }, { moving: false, sync: true });
        done = true; noteEnds();
      } else if (hold && isH) {
        // the pane's own word for it: the new pattern's frame differs from the last one's by `carry`, and the view
        // (and a drag under way) goes with it. The pane lays the new model where its OUTLINED tile was (view . base):
        // that is undone first.
        const carry = psuMul(so21ToPSU(invH(before.base), !!before.turned), so21ToPSU(hold.K, false));
        pattern.set(next, { keepView: true, carry });
        done = true; noteEnds();
      } else if (hold && pressed) {
        // (the plane, the pattern being dragged: as the pane has it)
        held = null;
      } else if (hold && (!same3(hold.K) || !same3(before.base))) {
        // the plane: the pane has no such word there. The model is set as ever, and the view put right after it
        // (both draws in this task: no frame shows the first).
        pattern.set(next, { keepView: true });
        let V = GE.fix(mul(before.V, hold.K), 1);
        try { V = recentreStartView(V, next); } catch (err) { /* as above */ }
        pattern.setView({ V, base: I3.slice(), turned: false }, { moving: false, sync: true });
        done = true; noteEnds();
      } else if (hold) {
        pattern.set(next, { keepView: true });
        done = true; noteEnds();
      }
    }
    if (!done) pattern.set(next, { keepView: keep });
    pending = null; pendingState = null;
    model = next; kind = nextKind;
    shownState = state;
    if (chainOn) drawChain(true);
  }

  return {
    show,
    still,
    reset() { pending = null; pendingState = null; held = null; pattern.resetView(); },
    /** What the last show() left still: the pillow under the middle of the view ({ part, tile: was it another tile than the view's own, by: ms }), or null. */
    get held() { return held ? { ...held } : null; },
    /**
     * For the checks (the chainmail on): where the copy of cone point f that is nearest a place of the pane (css px
     * in the canvas) is, by the chainmail's own copies and the pane's own projection: [x, y], or null.
     */
    coneAt(f, x, y) {
      if (!chainOn || !chain || !model) return null;
      const view = pattern.getView();
      if (!view) return null;
      const isH = kind === 'H', Vi = isH ? invH(view.V) : inv(view.V), Bi = isH ? invH(view.base) : inv(view.base);
      let best = null, near = Infinity;
      for (const cp of chain.copies(apply(Vi, [0, 0, 1]), isH ? 4.2 : 6)) {
        if (cp.f !== f) continue;
        const xy = pattern.projectTile(apply(Bi, apply(cp.M, chain.cones[f].centre))), d = Math.hypot(xy[0] - x, xy[1] - y);
        if (d < near) { near = d; best = xy; }
      }
      return best;
    },
    redraw() { pattern.draw(); if (chainOn) drawChain(true); },
    setChain,
    setFixed,
    get chainOn() { return chainOn; },
    /** The chainmail's own canvas (null until the box is first ticked), its last error, and what it last drew. */
    get chainCanvas() { return chainCanvas; },
    /**
     * For the checks: for each cone point, its copy nearest the middle of the view; where the PANE has that point
     * (its own projection, css px in the canvas), and the chainmail's own picture there: of the pixels within one css
     * pixel of that place, the one nearest the cone point's colour (a small mark's own middle pixel may lie under
     * its dark outline), and `off`, how far that pixel is from the colour (the worst channel, of 255).
     */
    chainProbe() {
      if (!chainOn || !chain || !chainCanvas || !model) return null;
      const view = pattern.getView();
      if (!view) return null;
      const isH = kind === 'H', Vi = isH ? invH(view.V) : inv(view.V), Bi = isH ? invH(view.base) : inv(view.base);
      const c2 = chainCanvas.getContext('2d'), k = chainCanvas.width / Math.max(1, chainCanvas.clientWidth);
      const near = [null, null, null, null];
      for (const cp of chain.copies(apply(Vi, [0, 0, 1]), 3)) {
        const p = apply(cp.M, chain.cones[cp.f].centre), q = apply(view.V, p), far = isH ? q[2] : Math.hypot(q[0], q[1]);
        if (!near[cp.f] || far < near[cp.f].far) near[cp.f] = { far, p, M: cp.M };
      }
      const cones = (isDark() ? CHAIN_PALETTE.dark : CHAIN_PALETTE.light).cones.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
      /** Of the pixels within one css pixel of a place of the pane, the one nearest cone point f's colour. */
      const read = (xy, f) => {
        const reach = Math.max(1, Math.round(k)), side = 2 * reach + 1;
        const img = c2.getImageData(Math.round(xy[0] * k) - reach, Math.round(xy[1] * k) - reach, side, side).data;
        let best = null;
        for (let i = 0; i < img.length; i += 4) {
          const off = img[i + 3] < 250 ? 255 : Math.max(Math.abs(img[i] - cones[f][0]), Math.abs(img[i + 1] - cones[f][1]), Math.abs(img[i + 2] - cones[f][2]));
          if (!best || off < best.off) best = { off, rgb: [img[i], img[i + 1], img[i + 2]], alpha: img[i + 3] };
        }
        return best;
      };
      const out = near.map((n, f) => {
        if (!n) return { f, x: NaN, y: NaN, rgb: [0, 0, 0], alpha: 0, off: 255 };
        const xy = pattern.projectTile(apply(Bi, n.p));
        return { f, x: xy[0], y: xy[1], ...read(xy, f) };
      });
      // INTERLINKED: for each linked pair, the two places where the collar of its second name crosses its mate's, on
      // the copy nearest the middle of the view: `over` (the second name's collar is on top: how far the picture is
      // from ITS colour there) and `under` (the mate's is on top: how far from the mate's colour)
      if (chain.link && !fixedOf) {
        out.links = chain.link.pairs.filter((pr) => pr.ok && chain.cones[pr.y].tips && near[pr.y]).map((pr) => {
          const M = near[pr.y].M, [left, right] = chain.cones[pr.y].tips.map((t) => pattern.projectTile(apply(Bi, apply(M, t))));
          return { x: pr.x, y: pr.y, clean: pr.clean, over: { x: left[0], y: left[1], ...read(left, pr.y) }, under: { x: right[0], y: right[1], ...read(right, pr.x) } };
        });
      }
      return out;
    },
    get chainInfo() { return { on: chainOn, link: chainLink, fixed: !!fixedOf, curves: fixedOf && fixedCurves ? fixedCurves.length : 0, linked: chain && chain.link ? chain.link.pairs.map((p) => ({ x: p.x, y: p.y, ok: p.ok, free: p.free })) : null, error: chainError, stats: layer ? { ...layer.stats } : null, exact: chain ? chain.cones.map((c) => !!(c && c.exact)) : null }; },
    pattern,
    get model() { return model; },
    get kind() { return kind; },
    /** Is a flip waiting for the next slider move (the pane still shows the cut it drew last)? */
    get waiting() { return !!pending; },
  };
}
