// pattern-host.js — hosts the interactive Poincaré disk / Euclidean plane pan-zoom canvas
// underneath our 2D braided ribbon layer (ribbon-layer.js), preserving smooth 120 Hz panning,
// zooming, and zero-jump partition flips.

import {
  buildPatternModel, GE, psuMul, psuInv, psuApplyDisc, psuToSO21, so21ToPSU, invH,
} from '../../two-features-two-handles/src/handles.js';
import { createPattern, locateTilePSU } from '../../two-features-two-handles/src/pattern-ext.js';
import { mul, apply, det, inv, I3 } from '../../classification-of-surfaces/src/sym/geom.js';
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

  let model = null, kind = null, pending = null;
  let currentPattern = null, widthMul = 1, showMarks = true;
  let drawnKey = '', poll = 0;
  let cachedW = 0, cachedH = 0;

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

  function still(invQ) {
    if (invQ && kind) pending = pending ? mul(pending, invQ) : invQ.slice();
  }

  function show(state, patObj, { keepView = false, width = widthMul, marks = showMarks } = {}) {
    widthMul = width;
    showMarks = marks;
    currentPattern = patObj;
    const next = buildPatternModel(state, { dark: isDark() });
    // Strip lines & dots from the underlying hidden canvas to keep it super light while handling pan/zoom
    const lightModel = { ...next, marks: [], lines: [], dots: [] };
    const nextKind = lightModel.D.G.kind;
    const before = pending && keepView && nextKind === kind ? pattern.getView() : null;
    if (before && before.V) {
      let V = kind === 'H'
        ? psuToSO21(psuMul(so21ToPSU(before.V, det(before.V) < 0), so21ToPSU(pending, false)))
        : GE.fix(mul(before.V, pending), 1);
      pattern.set(lightModel);
      try { V = recentreStartView(V, lightModel); } catch (err) { /* ignore */ }
      pattern.setView({ V, base: I3.slice(), turned: false }, { moving: false, sync: true });
    } else {
      pattern.set(lightModel, { keepView: !!keepView && nextKind === kind });
    }
    pending = null;
    model = lightModel;
    kind = nextKind;
    drawnKey = '';
    drawLayer(true);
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
    pattern.resetView();
    drawnKey = '';
    drawLayer(true);
  }

  function destroy() {
    if (poll) cancelAnimationFrame(poll);
    if (ro) ro.disconnect();
    layer.destroy();
  }

  return {
    show,
    still,
    updatePattern,
    redraw,
    reset,
    destroy,
    pattern,
    ribbonCanvas,
    get stats() { return { ...layer.stats }; },
    get kind() { return kind; },
  };
}
