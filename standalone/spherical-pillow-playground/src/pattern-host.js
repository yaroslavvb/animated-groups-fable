// pattern-host.js — hosts the interactive Poincaré disk / Euclidean plane pan-zoom canvas
// underneath our 2D braided ribbon layer (ribbon-layer.js), preserving smooth 120 Hz panning,
// zooming, zero-jump partition flips, and center-stationary Twist/Length framing (holdFor).

import {
  buildPatternModel, GE, psuMul, psuInv, psuApplyDisc, psuToSO21, so21ToPSU, invH,
} from '../../two-features-two-handles/src/handles.js';
import { createPattern, locateTilePSU } from '../../two-features-two-handles/src/pattern-ext.js';
import { mul, apply, det, inv, I3 } from '../../classification-of-surfaces/src/sym/geom.js';
import { holdFor } from '../../pqrs-pillows/src/hold.js';
import { createRibbonLayer } from './ribbon-layer.js';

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

export function createPatternHost(canvas, opts = {}) {
  const pattern = createPattern(canvas, opts.tip ? { tip: opts.tip } : {});
  const mq = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const isDark = () => !!(mq && mq.matches);

  const ribbonCanvas = document.createElement('canvas');
  ribbonCanvas.className = 'pq-chain sp-ribbon-canvas';
  ribbonCanvas.setAttribute('aria-hidden', 'true');
  canvas.parentNode.insertBefore(ribbonCanvas, canvas.nextSibling);
  const layer = createRibbonLayer(ribbonCanvas);

  let model = null, kind = null, shownState = null;
  let pending = null, pendingState = null, held = null;
  let currentPattern = null, widthMul = 1, showMarks = true;
  let drawnKey = '', poll = 0;
  let cachedW = 0, cachedH = 0;
  let pressed = false;
  const onPointerDown = () => { pressed = true; };
  const onPointerUp = () => { pressed = false; };
  canvas.addEventListener('pointerdown', onPointerDown);
  if (typeof window !== 'undefined') {
    for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, onPointerUp);
  }
  const sameCut = (a, b) => !!a && !!b && a.k === b.k && String(a.perm) === String(b.perm) && String(a.orders) === String(b.orders);
  const same3 = (M) => Math.abs(M[0] - 1) + Math.abs(M[1]) + Math.abs(M[2]) + Math.abs(M[3]) + Math.abs(M[4] - 1) + Math.abs(M[5]) + Math.abs(M[6]) + Math.abs(M[7]) + Math.abs(M[8] - 1) < 1e-12;

  function syncSize() {
    layer.measure();
    const r = ribbonCanvas.getBoundingClientRect();
    cachedW = Math.max(1, Math.round(r.width));
    cachedH = Math.max(1, Math.round(r.height));
  }
  syncSize();
  let ro = null;
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(() => { syncSize(); drawnKey = ''; drawLayer(true); });
    ro.observe(canvas);
  }
  if (mq && typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', () => { drawnKey = ''; drawLayer(true); });
  }

  function paneLayout(view) {
    const M = mul(view.V, view.base);
    if (kind === 'H') {
      const Mi = invH(M), a = 2 * Math.atanh(0.5);
      const o = pattern.projectTile(apply(Mi, [0, 0, 1]));
      const u = pattern.projectTile(apply(Mi, [Math.sinh(a), 0, Math.cosh(a)]));
      return { cx: o[0], cy: o[1], R: 2 * (u[0] - o[0]) };
    }
    const Mi = inv(M);
    const o = pattern.projectTile(apply(Mi, [0, 0, 1]));
    const u = pattern.projectTile(apply(Mi, [1, 0, 1]));
    return { cx: o[0], cy: o[1], R: u[0] - o[0] };
  }

  function drawLayer(force = false) {
    if (!currentPattern || !model || (kind !== 'H' && kind !== 'E')) return false;
    const view = pattern.getView();
    if (!view || !view.V) return false;
    let L;
    try { L = paneLayout(view); } catch (err) { return false; }
    if (!(L.R > 0) || !Number.isFinite(L.cx) || !Number.isFinite(L.cy)) return false;
    const dark = isDark();
    const key = view.V.map((x) => x.toFixed(8)).join(',') + '|' +
      [L.cx.toFixed(2), L.cy.toFixed(2), L.R.toFixed(2), cachedW, cachedH, dark ? 1 : 0, widthMul.toFixed(3), showMarks ? 1 : 0, (window.devicePixelRatio || 1)].join(',');
    if (!force && key === drawnKey) return false;
    try {
      layer.draw({ kind, pattern: currentPattern, V: view.V, cx: L.cx, cy: L.cy, R: L.R, dark, widthMul, showMarks });
    } catch (err) {
      console.warn('Spherical pillow playground: ribbon draw error:', err);
    }
    drawnKey = key;
    return true;
  }

  const tick = () => {
    poll = requestAnimationFrame(tick);
    drawLayer(false);
  };
  if (typeof requestAnimationFrame === 'function') poll = requestAnimationFrame(tick);

  function still(invQ, o = {}) {
    if (invQ && kind) {
      pending = pending ? mul(pending, invQ) : invQ.slice();
      pendingState = o.now || null;
    }
  }

  function show(state, patObj, { keepView = false, width = widthMul, marks = showMarks } = {}) {
    widthMul = width;
    showMarks = marks;
    currentPattern = patObj;
    const next = buildPatternModel(state, { dark: isDark() });
    // Strip lines & dots from the underlying hidden canvas to keep it super light while handling pan/zoom
    const lightModel = { ...next, marks: [], lines: [], dots: [] };
    const nextKind = lightModel.D.G.kind;
    const keep = !!keepView && nextKind === kind;
    const before = keep ? pattern.getView() : null;
    let done = false;
    held = null;

    if (before && before.V) {
      const isH = kind === 'H';
      // View of the frame the picture is in (after a card flip, carried into the new cut's frame)
      const Vf = !pending ? before.V : isH
        ? psuToSO21(psuMul(so21ToPSU(before.V, det(before.V) < 0), so21ToPSU(pending, false)))
        : GE.fix(mul(before.V, pending), 1);

      // Re-anchor the reference frame to the pillow currently under the middle of the Poincaré disk / plane
      const from = pending ? pendingState : shownState;
      let hold = null;
      if (sameCut(from, state)) {
        try {
          const t0 = performance.now();
          const fromModel = pending ? buildPatternModel(from, {}) : model;
          hold = holdFor(fromModel, next, apply(isH ? invH(Vf) : inv(Vf), [0, 0, 1]));
          if (hold && !hold.K.every(Number.isFinite)) hold = null;
          if (hold) {
            held = {
              part: hold.part,
              names: [state.perm[hold.slot], state.perm[hold.slot + 1]],
              tile: !same3(hold.tile),
              by: performance.now() - t0,
              ends: null,
            };
          }
        } catch (err) { hold = null; }
      }

      const noteEnds = (Vref = Vf) => {
        if (!held || !hold) return;
        try {
          const L = paneLayout(pattern.getView());
          const Vh = isH
            ? psuToSO21(psuMul(so21ToPSU(Vref, det(Vref) < 0), so21ToPSU(hold.K, false)))
            : mul(Vref, hold.K);
          held.ends = [0, 1].map((n) => {
            const q = apply(Vh, next.home[hold.slot + n]);
            const k = isH ? 1 / (1 + q[2]) : 1;
            return [L.cx + L.R * q[0] * k, L.cy - L.R * q[1] * k];
          });
        } catch (err) { held.ends = null; }
      };

      if (pending) {
        let V = hold
          ? (isH ? psuToSO21(psuMul(so21ToPSU(Vf, det(Vf) < 0), so21ToPSU(hold.K, false))) : GE.fix(mul(Vf, hold.K), 1))
          : Vf;
        pattern.set(lightModel);
        try { V = recentreStartView(V, lightModel); } catch (err) { /* ignore */ }
        pattern.setView({ V, base: I3.slice(), turned: false }, { moving: false, sync: true });
        done = true;
        noteEnds();
      } else if (hold && isH) {
        // Hyperbolic plane: hand `carry` directly to createPattern so the view and any ongoing drag follow the centered pillow
        const carry = psuMul(so21ToPSU(invH(before.base), !!before.turned), so21ToPSU(hold.K, false));
        pattern.set(lightModel, { keepView: true, carry });
        done = true;
        noteEnds();
      } else if (hold && pressed) {
        // Euclidean plane during an active pointer drag: wait until release so we do not fight the pointer anchor
        held = null;
      } else if (hold && (!same3(hold.K) || !same3(before.base))) {
        // Euclidean plane: preserve any wheel pan committed by stopMotion(true) inside pattern.set()
        pattern.set(lightModel, { keepView: true });
        const after = pattern.getView();
        const Vbase = after && after.V ? mul(mul(after.V, after.base), inv(before.base)) : before.V;
        let V = GE.fix(mul(Vbase, hold.K), 1);
        try { V = recentreStartView(V, lightModel); } catch (err) { /* ignore */ }
        pattern.setView({ V, base: I3.slice(), turned: false }, { moving: false, sync: true });
        done = true;
        noteEnds(Vbase);
      } else if (hold) {
        pattern.set(lightModel, { keepView: true });
        done = true;
        noteEnds();
      }
    }

    if (!done) pattern.set(lightModel, { keepView: keep });
    pending = null;
    pendingState = null;
    model = lightModel;
    kind = nextKind;
    shownState = state;
    drawnKey = '';
    drawLayer(true);
  }

  /** Screen coordinates (CSS px in the pattern canvas) of the copy of cone point `f` nearest `(x, y)` (defaults to center). */
  function coneAt(f, x = null, y = null) {
    if (!currentPattern || !model || (kind !== 'H' && kind !== 'E')) return null;
    const view = pattern.getView();
    if (!view || !view.V) return null;
    let L;
    try { L = paneLayout(view); } catch (err) { return null; }
    const tx = Number.isFinite(x) ? x : L.cx;
    const ty = Number.isFinite(y) ? y : L.cy;
    const isH = kind === 'H', V = view.V;
    const focus = isH
      ? [-V[6], -V[7], V[8]]
      : [-(V[0] * V[2] + V[3] * V[5]), -(V[1] * V[2] + V[4] * V[5]), 1];
    const radius = isH ? 4.4 : 6.0;
    const project = (p) => {
      const vx = V[0] * p[0] + V[1] * p[1] + V[2] * p[2];
      const vy = V[3] * p[0] + V[4] * p[1] + V[5] * p[2];
      const vz = isH ? V[6] * p[0] + V[7] * p[1] + V[8] * p[2] : 1;
      const k = isH ? L.R / (1 + vz) : L.R;
      return isH ? [L.cx + vx * k, L.cy - vy * k] : [L.cx + L.R * vx, L.cy - L.R * vy];
    };
    let best = null, near = Infinity;
    if (currentPattern.nativeChain) {
      const chain = currentPattern.nativeChain;
      for (const cp of chain.copies(focus, radius)) {
        if (cp.f !== f) continue;
        const xy = project(apply(cp.M, chain.cones[f].centre));
        const d = Math.hypot(xy[0] - tx, xy[1] - ty);
        if (d < near) { near = d; best = xy; }
      }
      return best;
    }
    if (currentPattern.tiler) {
      for (const cp of currentPattern.tiler.coneCopies(focus, radius)) {
        if (cp.f !== f) continue;
        const xy = project(cp.p);
        const d = Math.hypot(xy[0] - tx, xy[1] - ty);
        if (d < near) { near = d; best = xy; }
      }
      return best;
    }
    return null;
  }

  function updatePattern(patObj, { width = widthMul, marks = showMarks } = {}) {
    currentPattern = patObj;
    widthMul = width;
    showMarks = marks;
    drawnKey = '';
    drawLayer(true);
  }

  function redraw() {
    syncSize();
    pattern.draw();
    drawnKey = '';
    drawLayer(true);
  }

  function reset() {
    pending = null;
    pendingState = null;
    held = null;
    pattern.resetView();
    drawnKey = '';
    drawLayer(true);
  }

  function destroy() {
    if (poll) cancelAnimationFrame(poll);
    if (ro) ro.disconnect();
    canvas.removeEventListener('pointerdown', onPointerDown);
    if (typeof window !== 'undefined') {
      for (const type of ['pointerup', 'pointercancel', 'blur']) window.removeEventListener(type, onPointerUp);
    }
    layer.destroy();
  }

  return {
    show,
    still,
    updatePattern,
    redraw,
    reset,
    destroy,
    coneAt,
    pattern,
    ribbonCanvas,
    get held() { return held ? { ...held, names: held.names ? held.names.slice() : null, ends: held.ends ? held.ends.map((p) => p.slice()) : null } : null; },
    get stats() { return { ...layer.stats }; },
    get kind() { return kind; },
  };
}
