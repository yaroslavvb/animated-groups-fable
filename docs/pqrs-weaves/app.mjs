// app.mjs — 60 Hz Interactive Controller, Trackpad Poincaré Controls, Diagnostics & Shareable URLs for PQRS Weaves

import {
  PRESETS, CARD_KEYS, PART_HEX, GH, GE, hypToDisc, discToHyp,
  recentreCameraV, kindOf, keyOf, featureLabel, featureOrder, featureName,
  ordersOf, signatureOf, triangle, toHash, fromHash, lengthText, twistText,
  invH, psuI, psuMul, psuToSO21, so21ToPSU, I3, mul, apply, inv, det,
} from './pqrs-engine.mjs';

import {
  SOLUTIONS,
  createWeaveState,
  stepWeaveOrders,
  setWeaveOrders,
  getWeaveCards,
  applyWeaveInput,
  getWeaveTiles,
  buildWeaveScene,
  isWeaveStateSafe,
  computeSafeTwistRange,
  computeOptimalTwistLength,
  clampWeaveStateToSafe,
} from './weave-math.mjs';

import { PALETTES, renderWeaveScene } from './weave-renderer.mjs';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const rawState = (ws) => ws?.baseState || ws?.state || ws;
const useLockMarking = (sol) => !!sol && !sol.isBaseline && !!sol.supportsExtendedTwist;
const usePeriodicReanchor = (sol) => !!sol && !sol.isBaseline && !sol.supportsExtendedTwist;

function psuBoostVec(vx, vy) {
  const d = Math.hypot(vx, vy);
  if (!(d > 1e-12)) return psuI();
  const ch = Math.cosh(0.5 * d);
  const sh = Math.sinh(0.5 * d);
  return [ch, 0, sh * (vx / d), sh * (vy / d), 0];
}

const LAYER_ORDER_OPTIONS = [
  { value: '2,1,0', label: 'Blue > Orange > Purple', order: [2, 1, 0] },
  { value: '0,2,1', label: 'Orange > Purple > Blue', order: [0, 2, 1] },
  { value: '1,0,2', label: 'Purple > Blue > Orange', order: [1, 0, 2] },
];

const CONE_ORDER_OPTIONS = [
  { value: '3,2,1,0', label: 'P > Q > R > S', order: [3, 2, 1, 0] },
  { value: '0,3,2,1', label: 'Q > R > S > P', order: [0, 3, 2, 1] },
  { value: '1,0,3,2', label: 'R > S > P > Q', order: [1, 0, 3, 2] },
  { value: '2,1,0,3', label: 'S > P > Q > R', order: [2, 1, 0, 3] },
];

const MATRIX_ROWS = [
  {
    id: 'voronoi-chainmail',
    name: 'Voronoi Chainmail',
    jump0: ['Zero', 'ok'],
    periodic: ['Yes (tw ± 1)', 'ok'],
    extended: ['N/A (Periodic)', 'no'],
    cardFlip: ['100% Invariant', 'ok'],
    alwaysTop: ['Top Cone Tier', 'ok'],
    true3D: ['4-Tier Collars', 'ok'],
    triple2233: ['Safe (Metric)', 'ok'],
  },
  {
    id: 'stratified',
    name: 'Stratified Stack',
    jump0: ['Zero', 'ok'],
    periodic: ['No (locked)', 'no'],
    extended: ['Yes (±1.25)', 'ok'],
    cardFlip: ['Continuous', 'ok'],
    alwaysTop: ['Yes (User)', 'ok'],
    true3D: ['Stacked planes', 'no'],
    triple2233: ['Safe (Δz ≥ 1)', 'ok'],
  },
  {
    id: 'plain-cloth',
    name: '3D Plain Cloth',
    jump0: ['Zero', 'ok'],
    periodic: ['No (locked)', 'no'],
    extended: ['Yes (±1.25)', 'ok'],
    cardFlip: ['Continuous', 'ok'],
    alwaysTop: ['Top Binder', 'ok'],
    true3D: ['Yes (Over/Under)', 'ok'],
    triple2233: ['Safe (Binder)', 'ok'],
  },
  {
    id: 'kagome-offset',
    name: 'Offset Kagome',
    jump0: ['Zero', 'ok'],
    periodic: ['No (locked)', 'no'],
    extended: ['Yes (±1.25)', 'ok'],
    cardFlip: ['Continuous', 'ok'],
    alwaysTop: ['Cyclic 3-braid', 'no'],
    true3D: ['Yes (Triaxial)', 'ok'],
    triple2233: ['Safe (Split δ)', 'ok'],
  },
  {
    id: 'modular-fan',
    name: 'Modular Fan',
    jump0: ['Zero', 'ok'],
    periodic: ['Yes (tw ± 1)', 'ok'],
    extended: ['N/A (Periodic)', 'no'],
    cardFlip: ['100% Invariant', 'ok'],
    alwaysTop: ['Yes (User)', 'ok'],
    true3D: ['Stratified twins', 'no'],
    triple2233: ['Safe (Δz ≥ 0.4)', 'ok'],
  },
  {
    id: 'baseline',
    name: 'Original (Jumps)',
    jump0: ['⚠ Jumps @ 0', 'bad'],
    periodic: ['Yes (tw ± 1)', 'ok'],
    extended: ['No (Shears)', 'bad'],
    cardFlip: ['Flips', 'no'],
    alwaysTop: ['No', 'no'],
    true3D: ['2D Clip Hack', 'bad'],
    triple2233: ['⚠ Melts @ 2233', 'bad'],
  },
];

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  for (const ch of children) {
    if (ch == null || ch === false) continue;
    node.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch);
  }
  return node;
}

function parseOrderList(str, expectedLen, fallback) {
  const parts = String(str || '').split(',').map((x) => parseInt(x, 10));
  if (parts.length === expectedLen && new Set(parts).size === expectedLen && parts.every((v) => v >= 0 && v < expectedLen)) {
    return parts;
  }
  return fallback.slice();
}

export function mountPQRSWeaves(rootEl = document.getElementById('app') || document.body) {
  const root = rootEl;
  root.textContent = '';

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- App State ----
  let solutionId = 'voronoi-chainmail';
  let wState = createWeaveState([2, 2, 2, 2]);
  let extendedTwist = false;
  let showOverlay = true;
  let activeAnim = null; // null | { id, kind, key, which, phase, continuousTw, curTw, safeLenRange }

  const opts = {
    layerOrder: [2, 1, 0],
    coneOrder: [3, 2, 1, 0],
    ribbonWidth: 9.0,
    shadowStrength: 0.55,
    tiltDeg: 0,
    zSpacing: 18,
    showBinder: true,
    kagomeOffset: 0.075,
    fanCutoff: 1.0,
    collarOverlap: 1.08,
    palette: 'parchment',
  };

  const camera = {
    kind: kindOf(rawState(wState)),
    V: I3.slice(),
    vPsu: psuI(),
    zoom: 1.0,
  };

  function syncVPsuFromCameraV() {
    if (kindOf(rawState(wState)) === 'H') {
      camera.vPsu = so21ToPSU(camera.V, det(camera.V) < 0);
    } else {
      camera.vPsu = psuI();
    }
  }

  let cssW = 600, cssH = 600, dpr = 1;
  let activeCanvasDpr = 0;
  let stageRect = { left: 0, top: 0, width: 600, height: 600 };
  let rectDirty = true;
  let layoutReadCount = 0;

  let cachedTiles = [];
  let cachedTilesKey = '';
  let cachedTilesOrigin = null;
  let cachedTilesRadius = 0;

  let cachedScene = null;
  let cachedSceneKey = '';
  let cachedSceneOrigin = null;
  let cachedSceneQuick = false;
  let lastScene = null;
  let lastDiagKey = '';

  let pendingRender = false;
  let rafRenderId = 0;
  let animRafId = 0;
  let tiltAnimId = 0;
  let settleTimer = 0;
  let hashTimer = 0;
  let copyTimer = 0;
  let hadUrlParams = false;

  // Interactive motion / smoother state
  const WHEEL_TAU = 26;
  const WHEEL_STOP_EPS = 1.5e-4;
  const PAGE_SCROLL_HOLD_MS = 450;
  const FADE = 180, MIN_SPEED = 0.12, MAX_SPEED = 2.5;
  let drag = null;
  let coastRaf = 0;
  let wheelRaf = 0;
  let wPrev = 0;
  let estFrameMs = 16.67;
  let estFrameN = 0;
  let wRemX = 0, wRemY = 0, wLeadX = 0, wLeadY = 0;
  let panDist = 0;
  let lastStepRotDeg = 0;
  let sliderActive = false;
  let sliderIdleTimer = 0;
  let pinchActive = false;
  let pinchIdleTimer = 0;
  let lastSafariGestureTs = 0;
  let gestureState = null;

  let pageScrollLatched = false;
  let pageScrollUntil = 0;
  let lastPtrX = NaN, lastPtrY = NaN, scrollPtrX = NaN, scrollPtrY = NaN;

  let pendingCardEdit = null;
  let traceState = null;

  const isInteractive = () => !!(drag || coastRaf || wheelRaf || sliderActive || pinchActive || activeAnim);

  const recordFrameDt = (rawDt) => {
    if (rawDt >= 3 && rawDt <= 50) {
      const k = estFrameN < 6 ? 0.5 : 0.15;
      estFrameMs = estFrameN === 0 ? rawDt : estFrameMs * (1 - k) + rawDt * k;
      estFrameN++;
    }
  };

  // ---- Restore from URL Search + Hash (hash overrides search) ----
  if (typeof window !== 'undefined') {
    try {
      const combined = new URLSearchParams();
      if (window.location.search && window.location.search.length > 1) {
        hadUrlParams = true;
        for (const [pk, pv] of new URLSearchParams(window.location.search.slice(1))) {
          combined.set(pk, pv);
        }
      }
      if (window.location.hash && window.location.hash.length > 1) {
        hadUrlParams = true;
        for (const [pk, pv] of new URLSearchParams(window.location.hash.slice(1))) {
          combined.set(pk, pv);
        }
      }

      if (hadUrlParams) {
        const getP = (shortK, legacyK) => combined.get(shortK) ?? (legacyK ? combined.get(legacyK) : null);

        const sParam = combined.get('s');
        if (sParam && SOLUTIONS.some((s) => s.id === sParam)) {
          solutionId = sParam;
        }
        const solObj = SOLUTIONS.find((s) => s.id === solutionId) || SOLUTIONS.find((s) => s.id === 'voronoi-chainmail') || SOLUTIONS[0];
        if (combined.get('ext') === '1') extendedTwist = true;
        const ovParam = combined.get('ov');
        if (ovParam === '0' || ovParam === 'false') showOverlay = false;

        const useExt = extendedTwist && !!solObj.supportsExtendedTwist;
        const lockM = useLockMarking(solObj);

        if (combined.has('k') || combined.has('m') || combined.has('l') || combined.has('tw') || combined.has('tri')) {
          const forFromHash = new URLSearchParams();
          if (combined.has('k')) forFromHash.set('k', combined.get('k'));
          if (combined.has('m')) forFromHash.set('m', combined.get('m'));
          if (combined.has('l')) forFromHash.set('l', combined.get('l'));
          if (combined.has('tri')) forFromHash.set('tri', combined.get('tri'));
          const rawTw = parseFloat(combined.get('tw'));
          if (Number.isFinite(rawTw)) {
            const wrapped = clamp(rawTw - Math.round(rawTw), -0.5, 0.5);
            forFromHash.set('tw', String(Math.abs(rawTw) <= 0.5 ? rawTw : wrapped));
          }

          const parsed = fromHash('#' + forFromHash.toString());
          if (parsed && parsed.state) {
            let base = parsed.state;
            const twMaxLim = useExt ? 1.25 : 0.5;
            const twUnwrapped = Number.isFinite(rawTw)
              ? clamp(rawTw, -twMaxLim, twMaxLim)
              : base.tw;

            let lockedTri = null;
            const ltStr = combined.get('lt');
            const ltMatch = ltStr ? /^(-?\d+)\.(-?\d+)\.(-?\d+)$/.exec(ltStr.trim()) : null;
            if (ltMatch) {
              lockedTri = {
                k: parseInt(ltMatch[1], 10),
                lo: parseInt(ltMatch[2], 10),
                hi: parseInt(ltMatch[3], 10),
              };
            } else {
              const tr = triangle(base).tri;
              lockedTri = {
                k: Number.isInteger(tr.k) ? tr.k : 0,
                lo: Number.isInteger(tr.lo) ? tr.lo : 0,
                hi: Number.isInteger(tr.hi) ? tr.hi : 0,
              };
            }

            const wrapShift = Math.abs(twUnwrapped) <= 0.5 + 1e-12 ? 0 : Math.round(twUnwrapped);
            const twWrap = clamp(twUnwrapped - wrapShift, -0.5, 0.5);
            if (lockM) {
              const { tri: _drop, ...bare } = base;
              base = {
                ...bare,
                tw: twWrap,
                tri: {
                  k: lockedTri.k + 2 * wrapShift,
                  lo: lockedTri.lo,
                  hi: lockedTri.hi,
                  L: bare.L,
                  tw: twWrap,
                },
              };
            } else {
              const { tri: _drop, ...bare } = base;
              base = { ...bare, tw: clamp(twUnwrapped, -0.5, 0.5) };
            }
            wState = clampWeaveStateToSafe({
              ...base,
              baseState: base,
              twUnwrapped,
              lockedTri,
            }, { lockMarking: lockM, extendedTwist: useExt });
          }
        }

        const lo = getP('lo', 'a_layerOrder');
        if (lo) opts.layerOrder = parseOrderList(lo, 3, opts.layerOrder);
        const co = getP('co', 'a_coneOrder');
        if (co) opts.coneOrder = parseOrderList(co, 4, opts.coneOrder);

        const numKeys = [
          ['rw', 'a_ribbonWidth', 'ribbonWidth', 3, 18],
          ['sh', 'a_shadowStrength', 'shadowStrength', 0, 1],
          ['tilt', 'a_tiltDeg', 'tiltDeg', 0, 55],
          ['off', 'a_kagomeOffset', 'kagomeOffset', 0.02, 0.16],
          ['cut', 'a_fanCutoff', 'fanCutoff', 0.75, 1.55],
          ['ovl', 'a_collarOverlap', 'collarOverlap', 0.85, 1.25],
        ];
        for (const [sk, lk, ok, mn, mx] of numKeys) {
          const raw = getP(sk, lk);
          if (raw !== null) {
            const v = parseFloat(raw);
            if (Number.isFinite(v)) opts[ok] = clamp(v, mn, mx);
          }
        }
        const bindP = getP('bind', 'a_showBinder');
        if (bindP !== null) opts.showBinder = bindP !== '0' && bindP !== 'false';
        const pal = getP('pal', 'a_palette');
        if (pal && PALETTES[pal]) opts.palette = pal;

        camera.kind = kindOf(rawState(wState));
        const camStr = combined.get('cam');
        if (camStr) {
          const parts = camStr.split(',').map((x) => parseFloat(x));
          if (parts.length === 4 && parts.every(Number.isFinite)) {
            let [cx, cy, rot, zoom] = parts;
            camera.zoom = clamp(zoom, 0.35, 12);
            if (camera.kind === 'H') {
              const r = Math.hypot(cx, cy);
              if (r >= 0.992) {
                cx *= 0.992 / r;
                cy *= 0.992 / r;
              }
              const cHyp = discToHyp([cx, cy]);
              const B = GH.translate(cHyp, [0, 0, 1]);
              const cr = Math.cos(rot), sr = Math.sin(rot);
              const R = [cr, -sr, 0, sr, cr, 0, 0, 0, 1];
              camera.V = GH.fix(mul(R, B), 1);
            } else {
              const cr = Math.cos(rot), sr = Math.sin(rot);
              const R = [cr, -sr, 0, sr, cr, 0, 0, 0, 1];
              const T = [1, 0, -cx, 0, 1, -cy, 0, 0, 1];
              camera.V = GE.fix(mul(R, T), 1);
            }
          }
        }
        syncVPsuFromCameraV();
      }
    } catch (err) {
      wState = createWeaveState([2, 2, 2, 2]);
      camera.V = I3.slice();
      camera.vPsu = psuI();
      camera.zoom = 1.0;
    }
  }

  const getSolution = () => SOLUTIONS.find((s) => s.id === solutionId) || SOLUTIONS.find((s) => s.id === 'voronoi-chainmail') || SOLUTIONS[0];

  function invalidateSceneCache() {
    cachedScene = null;
    cachedSceneKey = '';
  }

  function invalidateAllCaches() {
    cachedTilesKey = '';
    cachedTilesOrigin = null;
    invalidateSceneCache();
  }

  function stopMotion(commit = false) {
    if (coastRaf) { cancelAnimationFrame(coastRaf); coastRaf = 0; }
    if (wheelRaf) { cancelAnimationFrame(wheelRaf); wheelRaf = 0; }
    if (commit && (wRemX || wRemY || wLeadX || wLeadY)) {
      applyWheelStep(wRemX + wLeadX, wRemY + wLeadY);
    }
    wRemX = 0;
    wRemY = 0;
    wLeadX = 0;
    wLeadY = 0;
    wPrev = 0;
  }

  function resetView() {
    stopMotion(false);
    camera.V = I3.slice();
    camera.vPsu = psuI();
    camera.zoom = 1.0;
    camera.kind = kindOf(rawState(wState));
    invalidateAllCaches();
  }

  function applyStillness(invQ, nextState) {
    if (!invQ) return;
    if (kindOf(nextState) === 'H') {
      camera.vPsu = psuMul(so21ToPSU(camera.V, det(camera.V) < 0), so21ToPSU(invQ, false));
      camera.V = psuToSO21(camera.vPsu);
    } else {
      camera.V = GE.fix(mul(camera.V, invQ), 1);
    }
    camera.V = recentreCameraV(camera.V, nextState);
    syncVPsuFromCameraV();
  }

  // ---- Top Navigation Bar ----
  const topbar = el('nav', { class: 'pqw-topbar', 'aria-label': 'Site navigation' },
    el('div', { class: 'pqw-nav-links' },
      el('a', { class: 'pqw-back', href: '../index.html' }, '← Spacetime Groups'),
      el('a', { class: 'pqw-ref-link', href: '../pqrs-visualizations/geodesic-weave.html' }, 'Original Geodesic Weave')
    )
  );

  // ---- Header ----
  const header = el('header', { class: 'pqw-header' },
    el('h1', { class: 'pqw-title' }, 'PQRS Weaves'),
    el('p', { class: 'pqw-subtitle' }, 'Jump-free continuous Twist and physically realizable 3D weave depth across 5 geometric constructions')
  );

  // ---- Solution Selector Bar ----
  const primarySol = SOLUTIONS.find((s) => s.id === 'voronoi-chainmail');
  const tabSolutions = primarySol
    ? [primarySol, ...SOLUTIONS.filter((s) => s.id !== 'voronoi-chainmail')]
    : SOLUTIONS;

  const solTabs = tabSolutions.map((sol) => {
    const isPrimary = sol.id === 'voronoi-chainmail';
    const label = sol.isBaseline
      ? 'Compare: Original (Jumps)'
      : sol.short.replace(/^\d+\.\s*/, '');
    return el('button', {
      class: 'pqw-sol-tab',
      type: 'button',
      role: 'tab',
      dataset: {
        sol: sol.id,
        primary: isPrimary ? 'true' : 'false',
        secondary: isPrimary ? 'false' : 'true',
        baseline: sol.isBaseline ? 'true' : 'false',
      },
      'aria-selected': sol.id === solutionId ? 'true' : 'false',
      onClick: () => selectSolution(sol.id),
    }, label);
  });

  const tabChildren = primarySol && solTabs.length > 1
    ? [solTabs[0], el('span', { class: 'pqw-sol-divider', 'aria-hidden': 'true' }), ...solTabs.slice(1)]
    : solTabs;

  const summaryTitle = el('span', { class: 'pqw-sol-summary-title' }, '');
  const summaryText = el('span', { class: 'pqw-sol-summary-text' }, '');
  const solBar = el('section', { class: 'pqw-sol-bar', 'aria-label': 'Weave prototypes' },
    el('div', { class: 'pqw-sol-tabs', role: 'tablist' }, ...tabChildren),
    el('div', { class: 'pqw-sol-summary' }, summaryTitle, summaryText)
  );

  // ---- Stage Toolbar & Canvas ----
  const badgeSig = el('span', {}, signatureOf(rawState(wState)));
  const badgeKind = el('span', { class: 'pqw-badge-kind' }, '');

  const isTiltIgnored = () => solutionId === 'voronoi-chainmail' && kindOf(rawState(wState)) !== 'E';
  const effectiveTiltDeg = () => (isTiltIgnored() ? 0 : opts.tiltDeg);

  const sweepBtn = el('button', {
    class: 'pqw-btn pqw-btn-primary',
    type: 'button',
    'aria-pressed': 'false',
    onClick: () => toggleSweep(),
  }, '▶ Sweep Twist');

  const reliefBtn = el('button', {
    class: 'pqw-btn',
    type: 'button',
    'aria-pressed': opts.tiltDeg > 0 ? 'true' : 'false',
    onClick: () => toggleRelief(),
  }, '3D Relief');

  const overlayBtn = el('button', {
    class: 'pqw-btn',
    type: 'button',
    title: 'Show/hide unique corner markers: P ●, Q ■, R ◆, S ▲',
    'aria-pressed': showOverlay ? 'true' : 'false',
    onClick: () => {
      showOverlay = !showOverlay;
      overlayBtn.setAttribute('aria-pressed', showOverlay ? 'true' : 'false');
      scheduleHash();
      scheduleRender('manual');
    },
  }, 'Centers');

  const resetBtn = el('button', {
    class: 'pqw-btn',
    type: 'button',
    onClick: () => {
      resetView();
      scheduleHash();
      scheduleRender('manual');
    },
  }, 'Reset View');

  const exportBtn = el('button', {
    class: 'pqw-btn',
    type: 'button',
    onClick: () => exportPNG(),
  }, 'Export PNG');

  const copyBtn = el('button', {
    class: 'pqw-btn',
    type: 'button',
    onClick: () => copyShareLink(),
  }, 'Copy Link');

  const canvas = el('canvas', { class: 'pqw-canvas' });
  const stageEl = el('div', {
    class: 'pqw-stage',
    tabindex: '0',
    'aria-label': 'PQRS Weave interactive canvas',
  },
    canvas,
    el('span', { class: 'pqw-hint' }, 'Drag or two-finger scroll to pan · Pinch to zoom · Double-click to reset')
  );

  // ---- Diagnostics Strip ----
  const diagContinuity = el('span', { class: 'pqw-dchip' }, '');
  const diagDepth = el('span', { class: 'pqw-dchip' }, '');
  const diagTop = el('span', { class: 'pqw-dchip' }, '');
  const diagClearance = el('span', { class: 'pqw-dchip' }, '');
  const diagConflicts = el('span', { class: 'pqw-dchip' }, '');
  const zProfileWrap = el('div', { class: 'pqw-zprofile', 'aria-label': 'Physical z-elevation profile' });

  const diagStrip = el('div', { class: 'pqw-diag' },
    el('div', { class: 'pqw-diag-chips' },
      diagContinuity, diagDepth, diagTop, diagClearance, diagConflicts
    ),
    zProfileWrap
  );

  const stagePanel = el('section', { class: 'pqw-stage-panel' },
    el('div', { class: 'pqw-toolbar' },
      el('div', { class: 'pqw-badge' }, badgeSig, badgeKind),
      el('div', { class: 'pqw-tool-btns' }, sweepBtn, reliefBtn, overlayBtn, resetBtn, exportBtn, copyBtn)
    ),
    stageEl,
    diagStrip
  );

  // ---- Trackpad Anti-Hijack Latch ----
  const markPageScroll = () => {
    pageScrollLatched = true;
    pageScrollUntil = performance.now() + PAGE_SCROLL_HOLD_MS;
    scrollPtrX = lastPtrX;
    scrollPtrY = lastPtrY;
  };

  // ---- Reusable Hover Two-Finger Trackpad Slider Scrubber ----
  const wheelCleanups = [];
  function attachSliderTrackpadWheel(containerEl, inputEl, { getRange, getValue, setValue, step, pixelsPerSpan, onStart, onIdle }) {
    inputEl.setAttribute('title', 'Drag or slide two fingers on trackpad to adjust');
    if (containerEl !== inputEl) {
      containerEl.setAttribute('title', 'Drag or slide two fingers on trackpad to adjust');
    }

    let accVal = null;
    let idleTimer = 0;

    const resetAcc = () => { accVal = null; };
    const onNativePointerDown = () => { resetAcc(); };
    const onNativeInput = () => { resetAcc(); };
    const onNativeChange = () => { resetAcc(); };

    inputEl.addEventListener('pointerdown', onNativePointerDown);
    inputEl.addEventListener('input', onNativeInput);
    inputEl.addEventListener('change', onNativeChange);

    const onWheel = (e) => {
      if (e.ctrlKey || inputEl.disabled) return;
      let dx = e.deltaX || 0;
      let dy = e.deltaY || 0;
      if (e.deltaMode === 1) { dx *= 30; dy *= 30; }
      else if (e.deltaMode === 2) { dx *= 300; dy *= 300; }
      dx = clamp(dx, -2000, 2000);
      dy = clamp(dy, -2000, 2000);
      if (!dx && !dy) return;

      const isHoriz = Math.abs(dx) >= Math.abs(dy) * 0.75 && Math.abs(dx) > 0;
      let scrollDeltaPx = 0;
      if (isHoriz) {
        scrollDeltaPx = -dx;
      } else if (e.target === inputEl) {
        if (pageScrollLatched) {
          const tNow = performance.now();
          if (tNow <= pageScrollUntil) {
            pageScrollUntil = tNow + PAGE_SCROLL_HOLD_MS;
            return;
          }
          pageScrollLatched = false;
        }
        if (Math.abs(dy) > 0) scrollDeltaPx = dy;
      } else {
        return;
      }

      if (!scrollDeltaPx) return;
      e.preventDefault();
      e.stopPropagation();

      const [mn, mx] = getRange();
      const span = Math.max(1e-9, mx - mn);
      if (accVal === null) accVal = getValue();
      accVal = clamp(accVal + (scrollDeltaPx / pixelsPerSpan) * span, mn, mx);

      const st = step > 0 ? step : 0.001;
      const quant = clamp(Math.round((accVal - mn) / st) * st + mn, mn, mx);

      onStart?.();
      setValue(quant, (actualVal) => {
        if (Number.isFinite(actualVal) && Math.abs(actualVal - quant) > 1e-6) {
          accVal = actualVal;
        }
      });

      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        idleTimer = 0;
        onIdle?.();
      }, 150);
    };

    containerEl.addEventListener('wheel', onWheel, { passive: false });

    const cleanup = () => {
      clearTimeout(idleTimer);
      inputEl.removeEventListener('pointerdown', onNativePointerDown);
      inputEl.removeEventListener('input', onNativeInput);
      inputEl.removeEventListener('change', onNativeChange);
      containerEl.removeEventListener('wheel', onWheel);
    };
    wheelCleanups.push(cleanup);
    return { resetAcc };
  }

  // ---- Reusable Play / Pause Button & Stepper SVG Helpers ----
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const playBtnEntries = [];
  function makePlayBtn(playId, ariaName, onClick) {
    const playSvg = document.createElementNS(SVG_NS, 'svg');
    playSvg.setAttribute('viewBox', '0 0 12 12');
    playSvg.setAttribute('class', 'pqw-ico-play');
    playSvg.setAttribute('aria-hidden', 'true');
    const tri = document.createElementNS(SVG_NS, 'polygon');
    tri.setAttribute('points', '3,1.8 10,6 3,10.2');
    playSvg.appendChild(tri);

    const pauseSvg = document.createElementNS(SVG_NS, 'svg');
    pauseSvg.setAttribute('viewBox', '0 0 12 12');
    pauseSvg.setAttribute('class', 'pqw-ico-pause');
    pauseSvg.setAttribute('aria-hidden', 'true');
    const barL = document.createElementNS(SVG_NS, 'rect');
    barL.setAttribute('x', '2.5');
    barL.setAttribute('y', '2');
    barL.setAttribute('width', '2.4');
    barL.setAttribute('height', '8');
    barL.setAttribute('rx', '0.6');
    const barR = document.createElementNS(SVG_NS, 'rect');
    barR.setAttribute('x', '7.1');
    barR.setAttribute('y', '2');
    barR.setAttribute('width', '2.4');
    barR.setAttribute('height', '8');
    barR.setAttribute('rx', '0.6');
    pauseSvg.append(barL, barR);

    const btn = el('button', {
      class: 'pqw-play-btn',
      type: 'button',
      'aria-pressed': 'false',
      dataset: { playId },
      'aria-label': `Play ${ariaName} loop`,
      title: `Play/pause ${ariaName} loop`,
      onClick,
    }, playSvg, pauseSvg);
    playBtnEntries.push({ btn, playId, ariaName });
    return btn;
  }

  // ---- Sidebar: Orbifold Orders ----
  const makeStepperMarkerSvg = (f) => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 12 12');
    svg.setAttribute('class', 'pqw-stepper-marker');
    svg.setAttribute('aria-hidden', 'true');
    let shape;
    if (f === 0) {
      shape = document.createElementNS(SVG_NS, 'circle');
      shape.setAttribute('cx', '6');
      shape.setAttribute('cy', '6');
      shape.setAttribute('r', '4.1');
    } else if (f === 1) {
      shape = document.createElementNS(SVG_NS, 'rect');
      shape.setAttribute('x', '2.2');
      shape.setAttribute('y', '2.2');
      shape.setAttribute('width', '7.6');
      shape.setAttribute('height', '7.6');
    } else if (f === 2) {
      shape = document.createElementNS(SVG_NS, 'polygon');
      shape.setAttribute('points', '6,1.2 10.8,6 6,10.8 1.2,6');
    } else {
      shape = document.createElementNS(SVG_NS, 'polygon');
      shape.setAttribute('points', '6,1.3 10.4,9.1 1.6,9.1');
    }
    shape.setAttribute('stroke-width', '1');
    shape.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(shape);
    return { svg, shape };
  };

  const stepperUI = [0, 1, 2, 3].map((f) => {
    const valSpan = el('span', { class: 'pqw-step-val' }, String(featureOrder(rawState(wState), f)));
    const { svg: markerSvg, shape: markerShape } = makeStepperMarkerSvg(f);
    const minusBtn = el('button', {
      class: 'pqw-step-btn',
      type: 'button',
      'aria-label': `Decrease ${featureName(f)} order`,
      onClick: () => handleOrderStep(f, -1),
    }, '−');
    const plusBtn = el('button', {
      class: 'pqw-step-btn',
      type: 'button',
      'aria-label': `Increase ${featureName(f)} order`,
      onClick: () => handleOrderStep(f, 1),
    }, '+');
    const wrap = el('div', { class: 'pqw-stepper' },
      el('span', { class: 'pqw-stepper-label' }, markerSvg, featureName(f)),
      el('div', { class: 'pqw-stepper-row' }, minusBtn, valSpan, plusBtn)
    );
    return { f, wrap, valSpan, minusBtn, plusBtn, markerShape };
  });

  const WEAVE_PRESETS = PRESETS.includes('2233')
    ? PRESETS
    : ['2222', '3333', '2223', '2233', '2345', '4444'];
  const presetChips = WEAVE_PRESETS.map((sig) =>
    el('button', {
      class: 'pqw-chip',
      type: 'button',
      dataset: { sig },
      'aria-pressed': signatureOf(rawState(wState)) === sig ? 'true' : 'false',
      onClick: () => handlePreset(sig),
    }, sig)
  );

  const orderSection = el('section', { class: 'pqw-section' },
    el('div', { class: 'pqw-sec-head' },
      el('h2', { class: 'pqw-sec-title' }, 'Orbifold Orders (PQRS)')
    ),
    el('div', { class: 'pqw-steppers' }, ...stepperUI.map((s) => s.wrap)),
    el('div', { class: 'pqw-presets', role: 'group', 'aria-label': 'Orbifold presets' }, ...presetChips)
  );

  // ---- Sidebar: Partitions (Length & Twist) ----
  const periodicBadge = el('span', { class: 'pqw-periodic-pill', hidden: true }, 'Twist Periodic (tw ± 1)');
  const extTwistToggle = el('button', {
    class: 'pqw-toggle',
    type: 'button',
    role: 'switch',
    'aria-checked': extendedTwist ? 'true' : 'false',
    onClick: () => {
      extendedTwist = !extendedTwist;
      extTwistToggle.setAttribute('aria-checked', extendedTwist ? 'true' : 'false');
      if (!extendedTwist) {
        const sol = getSolution();
        const k = keyOf(rawState(wState));
        const cards = getWeaveCards(wState, { lockMarking: useLockMarking(sol), extendedTwist: true });
        const act = cards.find((c) => c.active);
        if (act && Math.abs(act.tw) > 0.5) {
          const wrapped = act.tw - Math.round(act.tw);
          handleCardInputImmediate(k, { tw: wrapped });
          return;
        }
      }
      invalidateSceneCache();
      if (activeAnim && activeAnim.kind === 'card' && activeAnim.which === 'tw') {
        const curSol = getSolution();
        const curLockM = useLockMarking(curSol);
        const curUseExt = extendedTwist && !!curSol.supportsExtendedTwist;
        const optL = getCachedOptimalTwistLength(wState, keyOf(rawState(wState)), curLockM, curUseExt);
        activeAnim.targetL = optL && Number.isFinite(optL.L) ? optL.L : null;
        activeAnim.targetLWrapSafe = !!(optL && optL.wrapSafe);
      }
      refreshUI(null);
      scheduleHash();
      scheduleRender('state');
    },
  },
    el('span', {}, 'Extended Twist (±1.25)'),
    el('span', { class: 'pqw-switch', 'aria-hidden': 'true' })
  );

  function markSliderActive(active) {
    if (active) {
      sliderActive = true;
      clearTimeout(sliderIdleTimer);
      clearTimeout(settleTimer);
      settleTimer = 0;
    } else {
      clearTimeout(sliderIdleTimer);
      sliderIdleTimer = setTimeout(() => {
        sliderIdleTimer = 0;
        sliderActive = false;
        scheduleSettle(150);
      }, 150);
    }
  }

  const cardsContainer = el('div', { class: 'pqw-cards' });
  const cardSlots = CARD_KEYS.map((key, idx) => {
    const t1 = el('span', {}, '');
    const t2 = el('span', {}, '');
    const boundBadge = el('span', { class: 'pqw-bound-badge', hidden: true }, 'bound reached');
    const activeDot = el('span', { class: 'pqw-active-dot', title: 'Active partition' });

    const makeRow = (which) => {
      const ariaName = `${key} ${which === 'L' ? 'Length' : 'Twist'}`;
      const playId = `card:${key}:${which}`;
      const playBtn = makePlayBtn(playId, ariaName, () => toggleSliderAnim(playId));
      const input = el('input', {
        type: 'range',
        step: '0.001',
        min: which === 'tw' ? '-0.5' : '0.65',
        max: which === 'tw' ? '0.5' : '1.65',
        'aria-label': ariaName,
      });
      const out = el('output', { class: 'pqw-sval' }, '');
      const wrap = el('span', { class: which === 'tw' ? 'pqw-swrap pqw-swrap--twist' : 'pqw-swrap' }, input);
      const row = el('div', { class: 'pqw-srow' },
        playBtn,
        el('span', { class: 'pqw-slabel' }, which === 'L' ? 'Length' : 'Twist'),
        wrap,
        out
      );
      const slotState = {
        which,
        playBtn,
        input,
        wrap,
        out,
        row,
        held: false,
        range: [0, 1],
        value: 0,
        shownValue: 0,
        resetAcc: () => {},
      };

      const queueCardVal = (val, onApplied = null) => {
        if (Math.abs(val - slotState.value) < 1e-7 && Math.abs(val - slotState.shownValue) < 1e-6) return;
        pendingCardEdit = {
          key,
          input: which === 'L' ? { L: val } : { tw: val },
          onApplied,
        };
        scheduleRender('slider');
      };

      input.addEventListener('pointerdown', () => {
        slotState.held = true;
        sliderActive = true;
        clearTimeout(sliderIdleTimer);
        if (activeAnim) stopSliderAnim();
      });
      const release = () => {
        if (slotState.held) {
          slotState.held = false;
          markSliderActive(false);
        }
      };
      input.addEventListener('pointerup', release);
      input.addEventListener('pointercancel', release);
      window.addEventListener('pointerup', release);
      window.addEventListener('pointercancel', release);
      input.addEventListener('input', () => {
        const val = parseFloat(input.value);
        if (Number.isFinite(val)) {
          markSliderActive(true);
          queueCardVal(val);
        }
      });
      input.addEventListener('change', () => {
        slotState.held = false;
        const val = parseFloat(input.value);
        if (Number.isFinite(val)) {
          flushPendingCardEdit({ key, input: which === 'L' ? { L: val } : { tw: val } });
        }
        markSliderActive(false);
      });

      const scrubber = attachSliderTrackpadWheel(row, input, {
        getRange: () => slotState.range,
        getValue: () => slotState.value,
        setValue: (val, syncAcc) => {
          if (activeAnim) stopSliderAnim();
          queueCardVal(val, (appliedVal) => {
            if (syncAcc) syncAcc(appliedVal);
          });
        },
        step: 0.001,
        pixelsPerSpan: 320,
        onStart: () => {
          if (activeAnim) stopSliderAnim();
          markSliderActive(true);
        },
        onIdle: () => {
          sliderActive = false;
          scheduleSettle(150);
        },
      });
      slotState.resetAcc = scrubber.resetAcc;
      return slotState;
    };

    const lenRow = makeRow('L');
    const twRow = makeRow('tw');
    const cardBtn = el('button', {
      class: 'pqw-card-id',
      type: 'button',
      onClick: () => handleCardActivate(key),
    },
      el('i', { class: 'pqw-swatch', 'aria-hidden': 'true' }),
      t1,
      el('span', { class: 'pqw-sep' }, '|'),
      t2
    );

    const article = el('article', {
      class: 'pqw-card',
      dataset: { key, part: String(idx + 1), active: 'false' },
    },
      el('div', { class: 'pqw-card-head' },
        cardBtn,
        el('span', { class: 'pqw-card-status' }, boundBadge, activeDot)
      ),
      lenRow.row,
      twRow.row
    );

    const slot = {
      key,
      active: false,
      article,
      t1,
      t2,
      boundBadge,
      lenRow,
      twRow,
      boundTimer: 0,
    };
    cardsContainer.appendChild(article);
    return slot;
  });

  const cardsSection = el('section', { class: 'pqw-section' },
    el('div', { class: 'pqw-sec-head' },
      el('h2', { class: 'pqw-sec-title' }, 'Partitions (Length & Twist)'),
      periodicBadge
    ),
    cardsContainer,
    extTwistToggle
  );

  // ---- Sidebar: Weave Controls ----
  const optSliderMap = new Map();
  const makeSliderCtrl = (key, label, min, max, step, fmt, invalidatesScene = false) => {
    const valOut = el('span', { class: 'pqw-ctrl-val' }, fmt(opts[key]));
    const playId = `opt:${key}`;
    const playBtn = makePlayBtn(playId, label, () => toggleSliderAnim(playId));
    const input = el('input', {
      class: 'pqw-slider',
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(opts[key]),
      'aria-label': label,
    });
    const row = el('div', { class: 'pqw-ctrl-row' },
      el('div', { class: 'pqw-ctrl-head' }, el('span', {}, label), valOut),
      el('div', { class: 'pqw-ctrl-slider-row' }, playBtn, input)
    );

    let resetAccFn = () => {};
    const setOptVisual = (v) => {
      if (key === 'tiltDeg' && tiltAnimId) {
        cancelAnimationFrame(tiltAnimId);
        tiltAnimId = 0;
      }
      opts[key] = v;
      valOut.textContent = fmt(v);
      input.value = String(v);
      if (key === 'tiltDeg') {
        reliefBtn.setAttribute('aria-pressed', !isTiltIgnored() && v > 0.5 ? 'true' : 'false');
      }
      if (invalidatesScene) invalidateSceneCache();
    };
    const applyVal = (v) => {
      if (!Number.isFinite(v)) return;
      setOptVisual(v);
      scheduleRender('slider');
    };

    input.addEventListener('pointerdown', () => {
      sliderActive = true;
      clearTimeout(sliderIdleTimer);
      if (activeAnim) stopSliderAnim();
    });
    const endNative = () => {
      if (sliderActive) markSliderActive(false);
    };
    input.addEventListener('pointerup', endNative);
    input.addEventListener('pointercancel', endNative);
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      if (!Number.isFinite(v)) return;
      markSliderActive(true);
      applyVal(v);
    });
    input.addEventListener('change', () => {
      const v = parseFloat(input.value);
      if (Number.isFinite(v)) applyVal(v);
      markSliderActive(false);
    });

    const scrubber = attachSliderTrackpadWheel(row, input, {
      getRange: () => [min, max],
      getValue: () => opts[key],
      setValue: (v) => {
        if (activeAnim) stopSliderAnim();
        applyVal(v);
      },
      step,
      pixelsPerSpan: 280,
      onStart: () => {
        if (activeAnim) stopSliderAnim();
        markSliderActive(true);
      },
      onIdle: () => {
        sliderActive = false;
        scheduleSettle(150);
      },
    });
    resetAccFn = scrubber.resetAcc;

    const ctrlObj = {
      key,
      label,
      min,
      max,
      fmt,
      invalidatesScene,
      row,
      input,
      valOut,
      playBtn,
      setOptVisual,
      sync: (v) => {
        resetAccFn();
        input.value = String(v);
        valOut.textContent = fmt(v);
      },
    };
    optSliderMap.set(key, ctrlObj);
    return ctrlObj;
  };

  const makeToggleCtrl = (key, label, invalidatesScene = false) => {
    const btn = el('button', {
      class: 'pqw-toggle',
      type: 'button',
      role: 'switch',
      'aria-checked': opts[key] ? 'true' : 'false',
      onClick: () => {
        opts[key] = !opts[key];
        btn.setAttribute('aria-checked', opts[key] ? 'true' : 'false');
        if (invalidatesScene) invalidateSceneCache();
        scheduleHash();
        scheduleRender('manual');
      },
    },
      el('span', {}, label),
      el('span', { class: 'pqw-switch', 'aria-hidden': 'true' })
    );
    return { row: btn, sync: (v) => btn.setAttribute('aria-checked', v ? 'true' : 'false') };
  };

  const layerOrderSelect = el('select', { class: 'pqw-select', 'aria-label': 'Top / Layer Order' },
    ...LAYER_ORDER_OPTIONS.map((o) =>
      el('option', { value: o.value, selected: o.value === opts.layerOrder.join(',') }, o.label)
    )
  );
  layerOrderSelect.addEventListener('change', () => {
    const found = LAYER_ORDER_OPTIONS.find((o) => o.value === layerOrderSelect.value);
    if (found) opts.layerOrder = found.order.slice();
    invalidateSceneCache();
    scheduleHash();
    scheduleRender('manual');
  });
  const layerOrderRow = el('div', { class: 'pqw-ctrl-row' },
    el('div', { class: 'pqw-ctrl-head' }, el('span', {}, 'Top / Layer Order')),
    layerOrderSelect
  );

  const coneOrderSelect = el('select', { class: 'pqw-select', 'aria-label': 'Cone Tier Order' },
    ...CONE_ORDER_OPTIONS.map((o) =>
      el('option', { value: o.value, selected: o.value === opts.coneOrder.join(',') }, o.label)
    )
  );
  coneOrderSelect.addEventListener('change', () => {
    const found = CONE_ORDER_OPTIONS.find((o) => o.value === coneOrderSelect.value);
    if (found) opts.coneOrder = found.order.slice();
    invalidateSceneCache();
    scheduleHash();
    scheduleRender('manual');
  });
  const coneOrderRow = el('div', { class: 'pqw-ctrl-row' },
    el('div', { class: 'pqw-ctrl-head' }, el('span', {}, 'Cone Tier Order')),
    coneOrderSelect
  );

  const ribbonWidthCtrl = makeSliderCtrl('ribbonWidth', 'Ribbon Width', 3, 18, 0.5, (v) => `${Number(v).toFixed(1)} px`, false);
  const shadowCtrl = makeSliderCtrl('shadowStrength', 'Shadow & Depth', 0, 1, 0.05, (v) => Number(v).toFixed(2), false);
  const tiltCtrl = makeSliderCtrl('tiltDeg', '3D Tilt Angle (0°–55°)', 0, 55, 1, (v) => `${Math.round(v)}°`, false);

  const binderCtrl = makeToggleCtrl('showBinder', 'Top Binder Weave', true);
  const offsetCtrl = makeSliderCtrl('kagomeOffset', 'Kagome Offset δ', 0.02, 0.16, 0.005, (v) => Number(v).toFixed(3), true);
  const cutoffCtrl = makeSliderCtrl('fanCutoff', 'Fan Length Cutoff', 0.75, 1.55, 0.05, (v) => `${Number(v).toFixed(2)}×`, true);
  const overlapCtrl = makeSliderCtrl('collarOverlap', 'Collar Overlap ρ', 0.85, 1.25, 0.02, (v) => Number(v).toFixed(2), true);

  const paletteSelect = el('select', { class: 'pqw-select', 'aria-label': 'Color Palette' },
    ...Object.entries(PALETTES).map(([val, p]) =>
      el('option', { value: val, selected: val === opts.palette }, p.name)
    )
  );
  const syncStepperMarkers = () => {
    const pal = PALETTES[opts.palette] || PALETTES.parchment;
    const cones = pal.cones || PALETTES.parchment.cones;
    for (const s of stepperUI) {
      s.markerShape.setAttribute('fill', cones[s.f] || pal.ink);
      s.markerShape.setAttribute('stroke', pal.ink);
    }
  };

  paletteSelect.addEventListener('change', () => {
    opts.palette = paletteSelect.value;
    lastDiagKey = '';
    syncStepperMarkers();
    scheduleHash();
    scheduleRender('manual');
  });
  const paletteRow = el('div', { class: 'pqw-ctrl-row' },
    el('div', { class: 'pqw-ctrl-head' }, el('span', {}, 'Color Palette')),
    paletteSelect
  );

  const weaveSection = el('section', { class: 'pqw-section' },
    el('div', { class: 'pqw-sec-head' },
      el('h2', { class: 'pqw-sec-title' }, 'Weave Controls')
    ),
    el('div', { class: 'pqw-ctrl-list' },
      layerOrderRow,
      coneOrderRow,
      ribbonWidthCtrl.row,
      shadowCtrl.row,
      tiltCtrl.row,
      binderCtrl.row,
      offsetCtrl.row,
      cutoffCtrl.row,
      overlapCtrl.row,
      paletteRow
    )
  );

  const sidebar = el('aside', { class: 'pqw-sidebar' },
    orderSection,
    cardsSection,
    weaveSection
  );

  // ---- Trade-Off Comparison Matrix ----
  const matrixRows = MATRIX_ROWS.map((r) => {
    const cell = ([txt, tone]) =>
      el('td', { class: tone === 'ok' ? 'pqw-m-yes' : tone === 'bad' ? 'pqw-m-bad' : 'pqw-m-no' }, txt);
    const tr = el('tr', {
      dataset: { sol: r.id, baseline: r.id === 'baseline' ? 'true' : 'false' },
      'aria-selected': r.id === solutionId ? 'true' : 'false',
      tabindex: '0',
      onClick: () => selectSolution(r.id),
      onKeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectSolution(r.id);
        }
      },
    },
      el('td', {}, r.name),
      cell(r.jump0),
      cell(r.periodic),
      cell(r.extended),
      cell(r.cardFlip),
      cell(r.alwaysTop),
      cell(r.true3D),
      cell(r.triple2233)
    );
    return tr;
  });

  const matrixSection = el('section', { class: 'pqw-matrix-section', 'aria-label': 'Prototype trade-off comparison matrix' },
    el('div', { class: 'pqw-matrix-head' },
      el('h2', { class: 'pqw-matrix-title' }, 'Trade-Off Comparison Matrix'),
      el('p', { class: 'pqw-matrix-sub' }, 'Click any row to switch active prototype and inspect continuity & realizability')
    ),
    el('div', { class: 'pqw-table-wrap' },
      el('table', { class: 'pqw-matrix' },
        el('thead', {},
          el('tr', {},
            el('th', {}, 'Prototype'),
            el('th', {}, 'Twist Jump @ 0'),
            el('th', {}, 'Twist Periodic (tw ± 1)'),
            el('th', {}, 'Extended Twist'),
            el('th', {}, 'Card-Flip Continuous'),
            el('th', {}, 'Always-On-Top Weave'),
            el('th', {}, 'True 3D Over/Under'),
            el('th', {}, 'Triple-Point Safe (2233)')
          )
        ),
        el('tbody', {}, ...matrixRows)
      )
    )
  );

  const workspace = el('div', { class: 'pqw-workspace' }, stagePanel, sidebar);
  root.append(topbar, header, solBar, workspace, matrixSection);

  // ---- Canvas Projection, World-Space Tile & Scene Caching ----
  const ctx = canvas.getContext('2d');

  function screenMetrics() {
    const isH = kindOf(rawState(wState)) === 'H';
    const minDim = Math.max(1, Math.min(cssW, cssH));
    const radiusPx = isH ? 0.46 * minDim : (0.46 * minDim) / 2.2;
    return { isH, cxPx: cssW * 0.5, cyPx: cssH * 0.5, radiusPx, scale: camera.zoom * radiusPx };
  }

  function projectWorldPoint(q) {
    const { isH, cxPx, cyPx, scale } = screenMetrics();
    const c = apply(camera.V, q);
    const px = isH ? c[0] / (c[2] + 1) : c[0];
    const py = isH ? c[1] / (c[2] + 1) : c[1];
    return [cxPx + px * scale, cyPx - py * scale];
  }

  function screenToFlat(sx, sy) {
    const { cyPx } = screenMetrics();
    const tilt = effectiveTiltDeg();
    if (tilt <= 0.001) return [sx, sy];
    const cosT = Math.max(0.25, Math.cos((tilt * Math.PI) / 180));
    return [sx, cyPx + (sy - cyPx) / cosT];
  }

  function getCamOrigin(st, V) {
    const k = kindOf(st);
    if (k === 'H') {
      return GH.norm(apply(invH(V), [0, 0, 1]));
    }
    return apply(inv(V), [0, 0, 1]);
  }

  function ensureTiles(interactive) {
    const st = rawState(wState);
    const k = kindOf(st);
    const G = k === 'H' ? GH : GE;
    const camOrigin = getCamOrigin(st, camera.V);
    const minDim = Math.max(1, Math.min(cssW, cssH));
    const twWrap = Number.isFinite(wState.twUnwrapped)
      ? wState.twUnwrapped - Math.round(wState.twUnwrapped)
      : st.tw;
    const metricKey = `${st.k}|${st.perm.join('')}|${st.L.toFixed(6)}|${twWrap.toFixed(6)}|${k}`;

    let neededRadius;
    if (k === 'H') {
      const radiusPx = 0.46 * minDim;
      const rVis = Math.min(0.992, (Math.hypot(cssW, cssH) * 0.5) / Math.max(1, camera.zoom * radiusPx));
      neededRadius = Math.min(5.6, Math.max(2.6, 2 * Math.atanh(rVis) + 0.6));
    } else {
      const radiusPx = (0.46 * minDim) / 2.2;
      const halfDiag = (Math.hypot(cssW, cssH) * 0.5) / Math.max(1, camera.zoom * radiusPx);
      neededRadius = Math.min(35, Math.max(4, halfDiag + 1.5));
    }

    const distLim = interactive ? 1.8 : 0.25;
    if (
      cachedTiles.length > 0 &&
      cachedTilesKey === metricKey &&
      cachedTilesOrigin &&
      G.dist(camOrigin, cachedTilesOrigin) <= distLim &&
      cachedTilesRadius >= neededRadius - 0.15
    ) {
      return cachedTiles;
    }

    if (k === 'H') {
      const focus = hypToDisc(camOrigin);
      cachedTiles = getWeaveTiles(wState, { focus, radius: neededRadius, max: interactive ? 1800 : 2800 });
    } else {
      cachedTiles = getWeaveTiles(wState, { center: [camOrigin[0], camOrigin[1]], radius: neededRadius, max: interactive ? 650 : 900 });
    }
    cachedTilesKey = metricKey;
    cachedTilesOrigin = camOrigin;
    cachedTilesRadius = neededRadius;
    return cachedTiles;
  }

  function ensureScene(interactive, tiles) {
    const st = rawState(wState);
    const k = kindOf(st);
    const G = k === 'H' ? GH : GE;
    const sol = getSolution();
    const useExt = extendedTwist && !!sol.supportsExtendedTwist;
    const twWrap = Number.isFinite(wState.twUnwrapped)
      ? wState.twUnwrapped - Math.round(wState.twUnwrapped)
      : st.tw;

    const sceneKey = [
      solutionId,
      st.k,
      st.perm.join(''),
      st.L.toFixed(6),
      twWrap.toFixed(6),
      useExt ? (wState.twUnwrapped ?? st.tw).toFixed(6) : 'w',
      sol.supportsExtendedTwist && wState.lockedTri ? `${wState.lockedTri.k}.${wState.lockedTri.lo}.${wState.lockedTri.hi}` : 'nl',
      opts.layerOrder.join(','),
      opts.coneOrder.join(','),
      opts.showBinder ? 1 : 0,
      opts.kagomeOffset.toFixed(4),
      opts.fanCutoff.toFixed(3),
      opts.collarOverlap.toFixed(3),
    ].join('|');

    const camOrigin = getCamOrigin(st, camera.V);
    const distLim = interactive ? 2.0 : 0.25;

    if (
      cachedScene &&
      cachedSceneKey === sceneKey &&
      cachedSceneOrigin &&
      G.dist(camOrigin, cachedSceneOrigin) <= distLim &&
      !(!interactive && cachedSceneQuick)
    ) {
      return cachedScene;
    }

    const buildOpts = {
      layerOrder: opts.layerOrder,
      coneOrder: opts.coneOrder,
      showBinder: opts.showBinder,
      kagomeOffset: opts.kagomeOffset,
      fanCutoff: opts.fanCutoff,
      collarOverlap: opts.collarOverlap,
      lockMarking: useLockMarking(sol),
      extendedTwist: useExt,
      cameraV: camera.V,
      quick: interactive,
      skipDiagnostics: interactive,
      tilesCenteredAtCamera: true,
    };
    cachedScene = buildWeaveScene(solutionId, wState, tiles, buildOpts);
    cachedSceneKey = sceneKey;
    cachedSceneOrigin = camOrigin;
    cachedSceneQuick = interactive;
    return cachedScene;
  }

  // ---- SVG Layer Stack / Z-Profile Mini-Diagram ----
  function renderZProfileSVG(sol) {
    const pal = PALETTES[opts.palette] || PALETTES.parchment;
    const W = 170, H = 62;
    const parts = pal.parts;
    const cones = pal.cones;

    if (sol.isBaseline) {
      return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
        <line x1="12" y1="34" x2="${W - 12}" y2="34" stroke="${parts[0]}" stroke-width="4" stroke-linecap="round"/>
        <line x1="12" y1="34" x2="${W - 12}" y2="34" stroke="${parts[1]}" stroke-width="2.5" stroke-dasharray="10 8"/>
        <text x="${W / 2}" y="20" text-anchor="middle" font-size="10" font-weight="700" fill="currentColor">z = 0 (2D Clip Hack)</text>
        <text x="${W / 2}" y="52" text-anchor="middle" font-size="9" fill="#b45309">Twin-swap jump at tw = 0</text>
      </svg>`;
    }

    if (sol.id === 'stratified') {
      const ys = [48, 31, 14];
      const order = opts.layerOrder;
      const bars = order.map((fam, rank) =>
        `<rect x="14" y="${ys[rank] - 4}" width="${W - 44}" height="8" rx="4" fill="${parts[fam]}" stroke="${pal.border}" stroke-width="1"/>
         <text x="${W - 14}" y="${ys[rank] + 3}" text-anchor="end" font-size="9" font-weight="700" fill="currentColor">z=${rank - 1}</text>`
      ).join('');
      return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${bars}</svg>`;
    }

    if (sol.id === 'plain-cloth') {
      const pathWave = (phase, col) => {
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const x = 14 + (i / 24) * (W - 28);
          const y = 37 - 12 * Math.sin((i / 24) * 2 * Math.PI + phase);
          pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
        }
        return `<path d="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="3.2" stroke-linecap="round"/>`;
      };
      const binder = opts.showBinder
        ? `<rect x="14" y="9" width="${W - 28}" height="6" rx="3" fill="${parts[opts.layerOrder[2]]}" stroke="${pal.border}" stroke-width="1"/>`
        : '';
      const f0 = opts.layerOrder[0], f1 = opts.layerOrder[1];
      return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
        ${pathWave(0, parts[f0])}
        ${pathWave(Math.PI, parts[f1])}
        ${binder}
      </svg>`;
    }

    if (sol.id === 'kagome-offset') {
      const waves = [0, 1, 2].map((idx) => {
        const fam = opts.layerOrder[idx];
        const phase = (idx * 2 * Math.PI) / 3;
        const pts = [];
        for (let i = 0; i <= 28; i++) {
          const x = 14 + (i / 28) * (W - 28);
          const y = 31 - 16 * Math.sin((i / 28) * 2 * Math.PI + phase);
          pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
        }
        return `<path d="${pts.join(' ')}" fill="none" stroke="${parts[fam]}" stroke-width="3" stroke-linecap="round"/>`;
      }).join('');
      return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${waves}</svg>`;
    }

    if (sol.id === 'modular-fan') {
      const ys = [50, 33, 16];
      const bars = opts.layerOrder.map((fam, rank) => {
        const y = ys[rank];
        return `<line x1="14" y1="${y + 2.5}" x2="${W - 38}" y2="${y + 2.5}" stroke="${parts[fam]}" stroke-width="3" stroke-linecap="round" opacity="0.6"/>
                <line x1="18" y1="${y - 2.5}" x2="${W - 34}" y2="${y - 2.5}" stroke="${parts[fam]}" stroke-width="3" stroke-linecap="round"/>
                <text x="${W - 10}" y="${y + 3}" text-anchor="end" font-size="8.5" font-weight="700" fill="currentColor">z=${rank}+</text>`;
      }).join('');
      return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${bars}</svg>`;
    }

    const tierYs = [51, 38, 25, 12];
    const bars = opts.coneOrder.map((coneIdx, rank) => {
      const y = tierYs[rank];
      const lbl = ['P', 'Q', 'R', 'S'][coneIdx];
      return `<rect x="14" y="${y - 3.5}" width="${W - 44}" height="7" rx="3.5" fill="${cones[coneIdx]}" stroke="${pal.border}" stroke-width="0.8"/>
              <text x="${W - 12}" y="${y + 3}" text-anchor="end" font-size="8.5" font-weight="700" fill="currentColor">${lbl}</text>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${bars}</svg>`;
  }

  function updateDiagnostics(scene) {
    const sol = getSolution();
    const m = scene?.metrics || {};
    const isBase = !!sol.isBaseline;
    const minZ = Number.isFinite(m.minClearanceZ) ? m.minClearanceZ : 0;
    const cyc = m.escherCycles ?? 0;
    const conf = m.sameLayerConflicts ?? 0;

    const diagKey = [
      solutionId,
      m.continuityLabel || sol.continuity,
      m.depthModelLabel || sol.depthModel,
      m.topLayerLabel || sol.topModel,
      minZ.toFixed(2),
      cyc,
      conf,
      opts.palette,
      opts.layerOrder.join(','),
      opts.coneOrder.join(','),
      opts.showBinder ? 1 : 0,
    ].join('|');

    if (diagKey === lastDiagKey) return;
    lastDiagKey = diagKey;

    diagContinuity.textContent = m.continuityLabel || sol.continuity;
    diagContinuity.dataset.tone = isBase ? 'warn' : 'ok';

    diagDepth.textContent = m.depthModelLabel || sol.depthModel;
    diagDepth.dataset.tone = isBase ? 'warn' : 'neutral';

    diagTop.textContent = m.topLayerLabel || sol.topModel;
    diagTop.dataset.tone = 'neutral';

    diagClearance.textContent = `Min Δz ${minZ.toFixed(2)}`;
    diagClearance.dataset.tone = minZ >= 0.25 ? 'ok' : 'warn';

    diagConflicts.textContent = `${cyc} Escher Cycles · ${conf} Conflicts`;
    diagConflicts.dataset.tone = cyc === 0 && conf === 0 ? 'ok' : 'warn';

    zProfileWrap.innerHTML = renderZProfileSVG(sol);
  }

  // ---- UI Sync ----
  function refreshUI(boundCardKey = null) {
    const st = rawState(wState);
    const sig = signatureOf(st);
    const kind = kindOf(st);
    const sol = getSolution();
    const useExt = extendedTwist && sol.supportsExtendedTwist;

    badgeSig.textContent = sig;
    badgeKind.textContent = kind === 'E' ? 'Euclidean 2222' : 'Hyperbolic';

    summaryTitle.textContent = sol.title;
    summaryText.textContent = sol.summary;

    for (const tab of solTabs) {
      tab.setAttribute('aria-selected', tab.dataset.sol === solutionId ? 'true' : 'false');
    }
    for (const row of matrixRows) {
      row.setAttribute('aria-selected', row.dataset.sol === solutionId ? 'true' : 'false');
    }

    for (const s of stepperUI) {
      const ord = featureOrder(st, s.f);
      s.valSpan.textContent = String(ord);
      s.minusBtn.disabled = ord <= 2;
      s.plusBtn.disabled = ord >= 9;
    }
    syncStepperMarkers();
    for (const chip of presetChips) {
      chip.setAttribute('aria-pressed', chip.dataset.sig === sig ? 'true' : 'false');
    }

    const tiltOff = isTiltIgnored();
    reliefBtn.disabled = tiltOff;
    reliefBtn.setAttribute('aria-pressed', !tiltOff && opts.tiltDeg > 0.5 ? 'true' : 'false');
    reliefBtn.title = tiltOff ? '3D Relief tilt is only enabled on Euclidean (2222) for Voronoi Chainmail' : '';
    tiltCtrl.input.disabled = tiltOff;
    tiltCtrl.playBtn.disabled = tiltOff;
    tiltCtrl.row.dataset.disabled = tiltOff ? 'true' : 'false';
    tiltCtrl.valOut.textContent = tiltOff ? '2222 only' : `${Math.round(opts.tiltDeg)}°`;

    extTwistToggle.hidden = !sol.supportsExtendedTwist;
    extTwistToggle.setAttribute('aria-checked', useExt ? 'true' : 'false');
    periodicBadge.hidden = sol.supportsExtendedTwist;
    periodicBadge.textContent = sol.isBaseline ? 'Unlocked Twin-Swap' : 'Twist Periodic (tw ± 1)';

    const isConeMode = sol.id === 'voronoi-chainmail';
    layerOrderRow.hidden = !sol.supportsLayerOrder || isConeMode;
    coneOrderRow.hidden = !sol.supportsLayerOrder || !isConeMode;
    binderCtrl.row.hidden = !sol.supportsBinderToggle;
    offsetCtrl.row.hidden = !sol.supportsOffset;
    cutoffCtrl.row.hidden = !sol.supportsCutoff;
    overlapCtrl.row.hidden = !sol.supportsOverlap;

    const lockM = useLockMarking(sol);
    const cards = getWeaveCards(wState, { lockMarking: lockM, extendedTwist: useExt });
    const [safeLo, safeHi] = getCachedSafeTwistRange(wState, keyOf(st), lockM, useExt);

    cards.forEach((card, idx) => {
      const slot = cardSlots[idx];
      slot.active = card.active;
      slot.article.dataset.active = String(card.active);

      const p0 = card.pairs[0].slice().sort((a, b) => a - b);
      const p1 = card.pairs[1].slice().sort((a, b) => a - b);
      const leadFirst = p0.includes(0);
      const aPair = leadFirst ? p0 : p1;
      const bPair = leadFirst ? p1 : p0;
      slot.t1.textContent = aPair.map((f) => featureLabel(st, f)).join(' ');
      slot.t2.textContent = bPair.map((f) => featureLabel(st, f)).join(' ');

      const twRange = useExt && card.active ? [-1.25, 1.25] : card.twRange;
      if (card.active) {
        const span = Math.max(1e-6, twRange[1] - twRange[0]);
        const pctLo = clamp(((safeLo - twRange[0]) / span) * 100, 0, 100);
        const pctHi = clamp(((safeHi - twRange[0]) / span) * 100, 0, 100);
        slot.twRow.wrap.style.setProperty('--safe-lo', `${pctLo.toFixed(2)}%`);
        slot.twRow.wrap.style.setProperty('--safe-hi', `${pctHi.toFixed(2)}%`);
      } else {
        slot.twRow.wrap.style.setProperty('--safe-lo', '0%');
        slot.twRow.wrap.style.setProperty('--safe-hi', '100%');
      }

      const syncSlider = (S, val, range, text) => {
        const r = S.held ? S.range : range;
        S.range = r;
        S.value = val;
        S.input.min = String(r[0]);
        S.input.max = String(r[1]);
        const shown = clamp(val, r[0], r[1]).toFixed(3);
        if (!S.held) S.resetAcc();
        S.input.value = shown;
        S.shownValue = parseFloat(shown);
        S.out.textContent = text;
      };
      syncSlider(slot.lenRow, card.L, card.lRange, lengthText(card.L));
      syncSlider(slot.twRow, card.tw, twRange, twistText(card.tw));

      if (boundCardKey === card.key) {
        slot.boundBadge.hidden = false;
        clearTimeout(slot.boundTimer);
        slot.boundTimer = setTimeout(() => { slot.boundBadge.hidden = true; }, 1600);
      } else if (boundCardKey === null) {
        slot.boundBadge.hidden = true;
      }
    });
  }

  // ---- Card Input Flushing ----
  function flushPendingCardEdit(explicit = null) {
    const edit = explicit || pendingCardEdit;
    pendingCardEdit = null;
    if (!edit) return;
    const sol = getSolution();
    const res = applyWeaveInput(wState, edit.key, edit.input, {
      lockMarking: useLockMarking(sol),
      periodicReanchor: usePeriodicReanchor(sol),
      extendedTwist: extendedTwist && sol.supportsExtendedTwist,
    });
    if (!res) return;
    const nextWs = res.wState || (res.state ? { ...wState, baseState: res.state, ...res.state } : wState);
    if (res.changed && res.invQ) {
      applyStillness(res.invQ, rawState(nextWs));
    }
    wState = nextWs;
    invalidateSceneCache();
    refreshUI(res.clamped ? keyOf(rawState(wState)) : null);
    if (edit.onApplied) {
      const act = getWeaveCards(wState, {
        lockMarking: useLockMarking(sol),
        extendedTwist: extendedTwist && sol.supportsExtendedTwist,
      }).find((c) => c.active);
      if (act) {
        edit.onApplied('L' in edit.input ? act.L : act.tw);
      }
    }
  }

  // ---- Core Render & Settle Pipeline ----
  function ensureCanvasDpr(interactive) {
    const targetDpr = (interactive && solutionId !== 'voronoi-chainmail') ? Math.min(dpr, 1.0) : dpr;
    const targetW = Math.round(cssW * targetDpr);
    const targetH = Math.round(cssH * targetDpr);
    if (targetDpr !== activeCanvasDpr || canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      activeCanvasDpr = targetDpr;
    }
    return targetDpr;
  }

  function performRender(interactive = isInteractive(), source = 'manual', frameNow = performance.now()) {
    const t0 = performance.now();
    if (pendingCardEdit) flushPendingCardEdit();

    const targetDpr = ensureCanvasDpr(interactive);
    const tiles = ensureTiles(interactive);
    const scene = ensureScene(interactive, tiles);
    lastScene = scene;

    const renderStats = traceState ? { ribbons: 0, quads: 0 } : null;

    renderWeaveScene(ctx, scene, {
      width: cssW,
      height: cssH,
      dpr: targetDpr,
      camera,
      projectWorldPoint,
      palette: opts.palette,
      ribbonWidth: opts.ribbonWidth,
      shadowStrength: opts.shadowStrength,
      tiltDeg: effectiveTiltDeg(),
      zSpacing: opts.zSpacing,
      showOverlay,
      wState,
      tiles,
      quick: interactive,
      statsOut: renderStats,
    });

    if (!interactive && !cachedSceneQuick) {
      updateDiagnostics(scene);
    }

    if (traceState && traceState.frames.length < traceState.maxFrames) {
      const dt = traceState.prevTs ? frameNow - traceState.prevTs : 0;
      traceState.prevTs = frameNow;
      const jsMs = +(performance.now() - t0).toFixed(3);
      const dPan = panDist - traceState.prevPan;
      traceState.prevPan = panDist;
      const rotDeg = lastStepRotDeg;
      lastStepRotDeg = 0;
      const layoutReads = layoutReadCount - traceState.prevLayoutReads;
      traceState.prevLayoutReads = layoutReadCount;
      traceState.frames.push({
        dt: +dt.toFixed(3),
        jsMs,
        dPan: +dPan.toFixed(6),
        rotDeg: +rotDeg.toFixed(6),
        layoutReads,
        dprScale: targetDpr,
        interactive,
        source,
        ribbons: renderStats ? renderStats.ribbons : 0,
        quads: renderStats ? renderStats.quads : 0,
      });
    }
  }

  let renderSource = 'manual';
  function scheduleRender(source = 'manual') {
    renderSource = source;
    if (pendingRender) return;
    pendingRender = true;
    if (rafRenderId) return;
    rafRenderId = requestAnimationFrame((now) => {
      rafRenderId = 0;
      pendingRender = false;
      performRender(isInteractive(), renderSource, now);
    });
  }

  function scheduleSettle(ms = 150) {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      settleTimer = 0;
      if (isInteractive()) return;
      performRender(false, 'settle', performance.now());
      writeHashNow();
    }, ms);
  }

  // ---- URL Hash Sync ----
  function writeHashNow() {
    clearTimeout(hashTimer);
    hashTimer = 0;
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const st = rawState(wState);
    const sol = getSolution();
    const useExt = extendedTwist && !!sol.supportsExtendedTwist;
    const params = new URLSearchParams();

    params.set('k', ordersOf(st).join(''));
    params.set('m', st.perm.join(''));
    params.set('l', st.L.toFixed(6));
    const twVal = useExt && Number.isFinite(wState.twUnwrapped) ? wState.twUnwrapped : st.tw;
    params.set('tw', twVal.toFixed(6));
    params.set('s', solutionId);

    if (sol.supportsExtendedTwist && wState.lockedTri) {
      params.set('lt', `${wState.lockedTri.k}.${wState.lockedTri.lo}.${wState.lockedTri.hi}`);
    }
    if (useExt) params.set('ext', '1');
    if (!showOverlay) params.set('ov', '0');

    let cx = 0, cy = 0, rot = 0;
    if (kindOf(st) === 'H') {
      const cHyp = apply(invH(camera.V), [0, 0, 1]);
      const d = hypToDisc(cHyp);
      cx = d[0];
      cy = d[1];
      const B = GH.translate(discToHyp(d), [0, 0, 1]);
      const Rmat = mul(camera.V, invH(B));
      rot = Math.atan2(Rmat[3], Rmat[0]);
    } else {
      const c = apply(inv(camera.V), [0, 0, 1]);
      cx = c[0];
      cy = c[1];
      rot = Math.atan2(camera.V[3], camera.V[0]);
    }
    if (Math.abs(cx) > 1e-3 || Math.abs(cy) > 1e-3 || Math.abs(rot) > 1e-3 || Math.abs(camera.zoom - 1) > 1e-3) {
      params.set('cam', `${cx.toFixed(6)},${cy.toFixed(6)},${rot.toFixed(6)},${camera.zoom.toFixed(6)}`);
    }

    if (opts.layerOrder.join(',') !== '2,1,0') params.set('lo', opts.layerOrder.join(','));
    if (opts.coneOrder.join(',') !== '3,2,1,0') params.set('co', opts.coneOrder.join(','));
    if (Math.abs(opts.ribbonWidth - 9.0) > 0.01) params.set('rw', String(opts.ribbonWidth));
    if (Math.abs(opts.shadowStrength - 0.55) > 0.005) params.set('sh', opts.shadowStrength.toFixed(2));
    if (Math.abs(opts.tiltDeg) > 0.1) params.set('tilt', String(Math.round(opts.tiltDeg)));
    if (!opts.showBinder) params.set('bind', '0');
    if (Math.abs(opts.kagomeOffset - 0.075) > 0.0005) params.set('off', opts.kagomeOffset.toFixed(3));
    if (Math.abs(opts.fanCutoff - 1.0) > 0.005) params.set('cut', opts.fanCutoff.toFixed(2));
    if (Math.abs(opts.collarOverlap - 1.08) > 0.005) params.set('ovl', opts.collarOverlap.toFixed(2));
    if (opts.palette !== 'parchment') params.set('pal', opts.palette);

    try {
      window.history.replaceState(null, '', '#' + params.toString());
    } catch (err) {}
  }

  function scheduleHash() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(writeHashNow, 120);
  }

  function copyShareLink() {
    stopMotion(true);
    sliderActive = false;
    pinchActive = false;
    invalidateAllCaches();
    performRender(false, 'manual', performance.now());
    writeHashNow();

    const canonicalMeta = document.querySelector('meta[name="pqw-canonical-url"]')?.getAttribute('content');
    const hash = window.location.hash || '';
    let shareUrl;
    if (canonicalMeta && canonicalMeta.trim()) {
      shareUrl = canonicalMeta.trim().replace(/#.*$/, '') + hash;
    } else if (window.location.origin && window.location.origin !== 'null') {
      shareUrl = window.location.origin + window.location.pathname + hash;
    } else {
      shareUrl = window.location.href.split('#')[0] + hash;
    }

    let copied = false;
    try {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      copied = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (err) {}

    if (!copied && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareUrl).catch(() => {});
    }

    copyBtn.dataset.copied = 'true';
    copyBtn.textContent = 'Copied ✓';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      delete copyBtn.dataset.copied;
      copyBtn.textContent = 'Copy Link';
    }, 1600);
  }

  // ---- State Handlers ----
  function handleCardInputImmediate(key, input) {
    const sol = getSolution();
    const res = applyWeaveInput(wState, key, input, {
      lockMarking: useLockMarking(sol),
      periodicReanchor: usePeriodicReanchor(sol),
      extendedTwist: extendedTwist && sol.supportsExtendedTwist,
    });
    if (!res) return;
    const nextWs = res.wState || (res.state ? { ...wState, baseState: res.state, ...res.state } : wState);
    if (res.changed && res.invQ) {
      applyStillness(res.invQ, rawState(nextWs));
    }
    wState = nextWs;
    invalidateSceneCache();
    refreshUI(res.clamped ? keyOf(rawState(wState)) : null);
    scheduleHash();
    scheduleRender('manual');
  }

  // ---- Safe-Range Helpers & Unified Indefinite Slider Loop Controller ----
  const safeTwistCache = new Map();
  function getCachedSafeTwistRange(ws, key, lockM, useExt) {
    const st = rawState(ws);
    const triKey = lockM
      ? (ws.lockedTri ? `${ws.lockedTri.k}.${ws.lockedTri.lo}.${ws.lockedTri.hi}` : '')
      : st.tw.toFixed(3);
    const cKey = `${st.k}|${st.perm.join('')}|${st.L.toFixed(5)}|${key}|${lockM}|${useExt}|${triKey}`;
    const hit = safeTwistCache.get(cKey);
    if (hit) {
      safeTwistCache.delete(cKey);
      safeTwistCache.set(cKey, hit);
      return hit;
    }
    const res = computeSafeTwistRange(ws, key, { lockMarking: lockM, extendedTwist: useExt });
    safeTwistCache.set(cKey, res);
    if (safeTwistCache.size > 32) {
      safeTwistCache.delete(safeTwistCache.keys().next().value);
    }
    return res;
  }

  const optimalTwistLenCache = new Map();
  function getCachedOptimalTwistLength(ws, key, lockM, useExt) {
    const st = rawState(ws);
    const triKey = lockM && ws.lockedTri ? `${ws.lockedTri.k}.${ws.lockedTri.lo}.${ws.lockedTri.hi}` : '';
    const cKey = `${signatureOf(st)}|${key}|${lockM}|${useExt}|${triKey}`;
    const hit = optimalTwistLenCache.get(cKey);
    if (hit) {
      optimalTwistLenCache.delete(cKey);
      optimalTwistLenCache.set(cKey, hit);
      return hit;
    }
    const res = computeOptimalTwistLength(ws, key, { lockMarking: lockM, extendedTwist: useExt });
    optimalTwistLenCache.set(cKey, res);
    if (optimalTwistLenCache.size > 32) {
      optimalTwistLenCache.delete(optimalTwistLenCache.keys().next().value);
    }
    return res;
  }

  function computeSafeLengthRange(ws, key, lockM, useExt, cardRange) {
    const curL = rawState(ws).L;
    const minL = cardRange ? cardRange[0] : Math.min(curL, 0.7);
    const maxL = cardRange ? cardRange[1] : Math.max(curL, 5.5);
    const checkState = (candL) => {
      const res = applyWeaveInput(ws, key, { L: candL }, {
        lockMarking: lockM,
        periodicReanchor: !lockM,
        extendedTwist: useExt,
      });
      const ok = !!(res && !res.clamped && isWeaveStateSafe(res.wState, { lockMarking: lockM, extendedTwist: useExt }));
      return { ok, wState: res?.wState };
    };
    const isLSafe = (candL) => checkState(candL).ok;
    const isLWrapSafe = (candL) => {
      const { ok, wState: nextWs } = checkState(candL);
      if (!ok || !nextWs) return false;
      const [sLo, sHi] = computeSafeTwistRange(nextWs, key, { lockMarking: false, extendedTwist: false });
      return sLo <= -0.495 && sHi >= 0.495;
    };
    const pred = !lockM && isLWrapSafe(curL) ? isLWrapSafe : isLSafe;

    let safeHi = curL;
    if (pred(maxL)) {
      safeHi = maxL;
    } else {
      let lo = curL, hi = maxL;
      for (let it = 0; it < 12; it++) {
        const mid = 0.5 * (lo + hi);
        if (pred(mid)) lo = mid;
        else hi = mid;
      }
      safeHi = lo;
    }

    let safeLo = curL;
    if (pred(minL)) {
      safeLo = minL;
    } else {
      let lo = minL, hi = curL;
      for (let it = 0; it < 12; it++) {
        const mid = 0.5 * (lo + hi);
        if (pred(mid)) hi = mid;
        else lo = mid;
      }
      safeLo = hi;
    }

    const margin = Math.max(0, safeHi - safeLo) * 0.02;
    return [safeLo + margin, safeHi - margin];
  }

  function syncPlayButtons() {
    for (let i = 0; i < playBtnEntries.length; i++) {
      const entry = playBtnEntries[i];
      const on = !!(activeAnim && activeAnim.id === entry.playId);
      entry.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      entry.btn.setAttribute('aria-label', `${on ? 'Pause' : 'Play'} ${entry.ariaName} loop`);
    }
    const twOn = !!(activeAnim && activeAnim.kind === 'card' && activeAnim.which === 'tw');
    sweepBtn.setAttribute('aria-pressed', twOn ? 'true' : 'false');
    sweepBtn.textContent = twOn ? '⏸ Pause Sweep' : '▶ Sweep Twist';
  }

  function stopSliderAnim(settle = true) {
    const hadAnim = !!activeAnim;
    activeAnim = null;
    if (animRafId) {
      cancelAnimationFrame(animRafId);
      animRafId = 0;
    }
    syncPlayButtons();
    if (hadAnim && settle) {
      scheduleSettle(0);
      scheduleHash();
    }
  }

  function startSliderAnim(id) {
    if (!id) return;
    let kind, key, which;
    if (id.startsWith('card:')) {
      const rest = id.slice(5);
      const sep = rest.lastIndexOf(':');
      if (sep <= 0) return;
      kind = 'card';
      key = rest.slice(0, sep);
      which = rest.slice(sep + 1);
      if (which !== 'tw' && which !== 'L') return;
    } else if (id.startsWith('opt:')) {
      kind = 'opt';
      key = id.slice(4);
      which = key;
      const ctrl = optSliderMap.get(key);
      if (!ctrl || ctrl.input.disabled || ctrl.row.hidden) return;
    } else {
      return;
    }

    if (animRafId) {
      cancelAnimationFrame(animRafId);
      animRafId = 0;
    }
    activeAnim = null;
    pendingCardEdit = null;
    clearTimeout(settleTimer);
    settleTimer = 0;

    if (kind === 'card') {
      const sol = getSolution();
      const useExt = extendedTwist && sol.supportsExtendedTwist;
      const lockM = useLockMarking(sol);
      if (keyOf(rawState(wState)) !== key) {
        handleCardInputImmediate(key, {});
      }
      const cards = getWeaveCards(wState, { lockMarking: lockM, extendedTwist: useExt });
      const act = cards.find((c) => c.active);
      if (which === 'tw') {
        const [sLo, sHi] = getCachedSafeTwistRange(wState, key, lockM, useExt);
        const optL = getCachedOptimalTwistLength(wState, key, lockM, useExt);
        const targetL = optL && Number.isFinite(optL.L) ? optL.L : null;
        const targetLWrapSafe = !!(optL && optL.wrapSafe);
        const curTw = act ? act.tw : rawState(wState).tw;
        const canWrap = !lockM && (targetLWrapSafe || (sLo <= -0.495 && sHi >= 0.495));
        const lo0 = sLo * 0.96, hi0 = sHi * 0.96;
        const mid0 = 0.5 * (lo0 + hi0), half0 = Math.max(0.01, 0.5 * (hi0 - lo0));
        const phase = Math.asin(clamp((curTw - mid0) / half0, -1, 1));
        activeAnim = {
          id,
          kind,
          key,
          which,
          phase,
          continuousTw: canWrap,
          curTw,
          safeLenRange: null,
          targetL,
          targetLWrapSafe,
        };
      } else {
        const curL = act ? act.L : rawState(wState).L;
        const cardRange = act ? act.lRange : [0.7, 5.5];
        const [lLo, lHi] = computeSafeLengthRange(wState, key, lockM, useExt, cardRange);
        if (lHi - lLo < 1e-4) {
          syncPlayButtons();
          return;
        }
        const mid0 = 0.5 * (lLo + lHi), half0 = Math.max(1e-4, 0.5 * (lHi - lLo));
        const phase = Math.asin(clamp((curL - mid0) / half0, -1, 1));
        activeAnim = { id, kind, key, which, phase, continuousTw: false, curTw: 0, safeLenRange: [lLo, lHi] };
      }
    } else {
      const ctrl = optSliderMap.get(key);
      const mid0 = 0.5 * (ctrl.min + ctrl.max);
      const half0 = Math.max(1e-6, 0.5 * (ctrl.max - ctrl.min));
      const phase = Math.asin(clamp((opts[key] - mid0) / half0, -1, 1));
      activeAnim = { id, kind, key, which, phase, continuousTw: false, curTw: 0, safeLenRange: null };
    }

    syncPlayButtons();

    let lastTs = 0;
    const tick = (ts) => {
      if (!activeAnim) return;
      animRafId = requestAnimationFrame(tick);
      if (document.hidden) { lastTs = ts; return; }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      if (activeAnim.kind === 'card') {
        const curSol = getSolution();
        const curUseExt = extendedTwist && curSol.supportsExtendedTwist;
        const curLockM = useLockMarking(curSol);
        const curKey = keyOf(rawState(wState));
        if (activeAnim.which === 'tw' && curKey !== activeAnim.key) {
          const optL = getCachedOptimalTwistLength(wState, curKey, curLockM, curUseExt);
          activeAnim.targetL = optL && Number.isFinite(optL.L) ? optL.L : null;
          activeAnim.targetLWrapSafe = !!(optL && optL.wrapSafe);
        }
        activeAnim.key = curKey;

        let inputPatch;
        if (activeAnim.which === 'tw') {
          const [sLo, sHi] = getCachedSafeTwistRange(wState, curKey, curLockM, curUseExt);
          const canWrap = !curLockM && (activeAnim.targetLWrapSafe || (sLo <= -0.495 && sHi >= 0.495));
          let nextTw;
          if (canWrap) {
            if (!activeAnim.continuousTw) {
              const cardsNow = getWeaveCards(wState, { lockMarking: curLockM, extendedTwist: curUseExt });
              const actNow = cardsNow.find((c) => c.active);
              activeAnim.curTw = actNow ? actNow.tw : rawState(wState).tw;
              activeAnim.continuousTw = true;
            }
            activeAnim.curTw += dt * 0.16;
            while (activeAnim.curTw > 0.5) activeAnim.curTw -= 1.0;
            while (activeAnim.curTw < -0.5) activeAnim.curTw += 1.0;
            nextTw = activeAnim.curTw;
          } else {
            const lo = sLo * 0.96, hi = sHi * 0.96;
            const mid = 0.5 * (lo + hi), half = Math.max(0.01, 0.5 * (hi - lo));
            if (activeAnim.continuousTw) {
              activeAnim.phase = Math.asin(clamp((activeAnim.curTw - mid) / half, -1, 1));
              activeAnim.continuousTw = false;
            }
            activeAnim.phase += dt * (curUseExt ? 0.95 : 1.25);
            nextTw = clamp(mid + half * Math.sin(activeAnim.phase), lo, hi);
            activeAnim.curTw = nextTw;
          }
          const curL = rawState(wState).L;
          if (Number.isFinite(activeAnim.targetL) && Math.abs(activeAnim.targetL - curL) > 1e-4) {
            const ease = 1 - Math.exp(-dt * 2.6);
            let nextL = curL + (activeAnim.targetL - curL) * ease;
            if (Math.abs(activeAnim.targetL - nextL) < 1e-4) nextL = activeAnim.targetL;
            inputPatch = { L: nextL, tw: nextTw };
          } else {
            inputPatch = { tw: nextTw };
          }
        } else {
          const [lLo, lHi] = activeAnim.safeLenRange;
          const mid = 0.5 * (lLo + lHi), half = Math.max(1e-4, 0.5 * (lHi - lLo));
          activeAnim.phase += dt * 0.9;
          const nextL = clamp(mid + half * Math.sin(activeAnim.phase), lLo, lHi);
          inputPatch = { L: nextL };
        }

        const applyOpts = {
          lockMarking: curLockM,
          periodicReanchor: usePeriodicReanchor(curSol),
          extendedTwist: curUseExt,
        };
        let res = applyWeaveInput(wState, curKey, inputPatch, applyOpts);
        if (
          activeAnim.which === 'tw'
          && res
          && res.clamped
          && Number.isFinite(activeAnim.targetL)
          && Math.abs(activeAnim.targetL - rawState(wState).L) > 1e-4
        ) {
          const startL = Number.isFinite(inputPatch.L) ? inputPatch.L : rawState(wState).L;
          const goalL = activeAnim.targetL;
          const desiredTw = inputPatch.tw;
          let lo = 0;
          let hi = 1;
          let bestRes = null;
          for (let it = 0; it < 10; it++) {
            const mid = 0.5 * (lo + hi);
            const tryL = startL + mid * (goalL - startL);
            const tryRes = applyWeaveInput(wState, curKey, { L: tryL, tw: desiredTw }, applyOpts);
            if (tryRes && !tryRes.clamped) {
              bestRes = tryRes;
              hi = mid;
            } else {
              lo = mid;
            }
          }
          if (!bestRes) {
            const fallbackRes = applyWeaveInput(wState, curKey, { L: goalL, tw: desiredTw }, applyOpts);
            if (fallbackRes && !fallbackRes.clamped) bestRes = fallbackRes;
          }
          if (bestRes) res = bestRes;
        }
        const nextWs = res?.wState || (res?.state ? { ...wState, baseState: res.state, ...res.state } : wState);
        if (res && res.changed && res.invQ) {
          applyStillness(res.invQ, rawState(nextWs));
        }
        wState = nextWs;
        invalidateSceneCache();
        refreshUI(null);
        performRender(true, 'sweep', ts);
      } else {
        const ctrl = optSliderMap.get(activeAnim.key);
        if (!ctrl || ctrl.input.disabled || ctrl.row.hidden) {
          stopSliderAnim();
          return;
        }
        const mid = 0.5 * (ctrl.min + ctrl.max);
        const half = Math.max(1e-6, 0.5 * (ctrl.max - ctrl.min));
        activeAnim.phase += dt * 0.85;
        const nextVal = clamp(mid + half * Math.sin(activeAnim.phase), ctrl.min, ctrl.max);
        ctrl.setOptVisual(nextVal);
        performRender(true, 'sweep', ts);
      }
    };
    animRafId = requestAnimationFrame(tick);
  }

  function toggleSliderAnim(id) {
    if (activeAnim && activeAnim.id === id) {
      stopSliderAnim();
    } else {
      startSliderAnim(id);
    }
  }

  function selectSolution(nextId) {
    if (!SOLUTIONS.some((s) => s.id === nextId)) return;
    pendingCardEdit = null;
    stopMotion(true);
    solutionId = nextId;
    const sol = getSolution();
    const lockM = useLockMarking(sol);
    const useExt = extendedTwist && sol.supportsExtendedTwist;

    if (!sol.supportsExtendedTwist && Number.isFinite(wState.twUnwrapped) && Math.abs(wState.twUnwrapped) > 0.5) {
      const wrappedTw = wState.twUnwrapped - Math.round(wState.twUnwrapped);
      const res = applyWeaveInput(wState, keyOf(rawState(wState)), { tw: wrappedTw }, {
        lockMarking: lockM,
        periodicReanchor: usePeriodicReanchor(sol),
        extendedTwist: false,
      });
      if (res?.wState) wState = res.wState;
    }
    wState = clampWeaveStateToSafe(wState, { lockMarking: lockM, extendedTwist: useExt });
    invalidateAllCaches();
    lastDiagKey = '';
    refreshUI(null);
    if (activeAnim) {
      if (activeAnim.kind === 'opt') {
        const ctrl = optSliderMap.get(activeAnim.key);
        if (!ctrl || ctrl.row.hidden || ctrl.input.disabled) {
          stopSliderAnim(false);
        }
      } else if (activeAnim.kind === 'card' && activeAnim.which === 'L') {
        const act = getWeaveCards(wState, { lockMarking: lockM, extendedTwist: useExt }).find((c) => c.active);
        const [lLo, lHi] = computeSafeLengthRange(wState, keyOf(rawState(wState)), lockM, useExt, act?.lRange);
        if (lHi - lLo < 1e-4) {
          stopSliderAnim(false);
        } else {
          activeAnim.safeLenRange = [lLo, lHi];
          const mid = 0.5 * (lLo + lHi), half = Math.max(1e-4, 0.5 * (lHi - lLo));
          activeAnim.phase = Math.asin(clamp(((act ? act.L : rawState(wState).L) - mid) / half, -1, 1));
        }
      } else if (activeAnim.kind === 'card' && activeAnim.which === 'tw') {
        const optL = getCachedOptimalTwistLength(wState, keyOf(rawState(wState)), lockM, useExt);
        activeAnim.targetL = optL && Number.isFinite(optL.L) ? optL.L : null;
        activeAnim.targetLWrapSafe = !!(optL && optL.wrapSafe);
      }
      syncPlayButtons();
    }
    scheduleHash();
    scheduleRender('manual');
  }

  function handleOrderStep(featIdx, delta) {
    pendingCardEdit = null;
    stopMotion(false);
    if (activeAnim) stopSliderAnim(false);
    const oldKind = kindOf(rawState(wState));
    const next = stepWeaveOrders(wState, featIdx, delta);
    if (next === wState) return;
    const sol = getSolution();
    wState = clampWeaveStateToSafe(next, {
      lockMarking: useLockMarking(sol),
      extendedTwist: extendedTwist && sol.supportsExtendedTwist,
    });
    if (kindOf(rawState(wState)) !== oldKind) resetView();
    invalidateAllCaches();
    lastDiagKey = '';
    refreshUI(null);
    scheduleHash();
    scheduleRender('manual');
  }

  function handlePreset(sig) {
    pendingCardEdit = null;
    stopMotion(false);
    if (activeAnim) stopSliderAnim(false);
    const oldKind = kindOf(rawState(wState));
    const orders = sig.split('').map(Number);
    const sol = getSolution();
    wState = clampWeaveStateToSafe(setWeaveOrders(wState, orders), {
      lockMarking: useLockMarking(sol),
      extendedTwist: extendedTwist && sol.supportsExtendedTwist,
    });
    if (kindOf(rawState(wState)) !== oldKind) resetView();
    invalidateAllCaches();
    lastDiagKey = '';
    refreshUI(null);
    scheduleHash();
    scheduleRender('manual');
  }

  function handleCardActivate(key) {
    handleCardInputImmediate(key, {});
  }

  function toggleSweep() {
    toggleSliderAnim(`card:${keyOf(rawState(wState))}:tw`);
  }

  // ---- Smooth 3D Relief Toggle ----
  function toggleRelief() {
    if (isTiltIgnored()) return;
    if (activeAnim && activeAnim.id === 'opt:tiltDeg') stopSliderAnim(false);
    if (tiltAnimId) {
      cancelAnimationFrame(tiltAnimId);
      tiltAnimId = 0;
    }
    const startTilt = opts.tiltDeg;
    const targetTilt = startTilt > 5 ? 0 : 42;
    reliefBtn.setAttribute('aria-pressed', targetTilt > 0 ? 'true' : 'false');

    const startTs = performance.now();
    const duration = prefersReducedMotion ? 0 : 260;
    if (duration === 0) {
      opts.tiltDeg = targetTilt;
      tiltCtrl.sync(targetTilt);
      performRender(false, 'manual', performance.now());
      scheduleHash();
      return;
    }
    const step = (now) => {
      const u = clamp((now - startTs) / duration, 0, 1);
      const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      opts.tiltDeg = startTilt + (targetTilt - startTilt) * ease;
      tiltCtrl.sync(Math.round(opts.tiltDeg));
      performRender(u < 1, 'manual', now);
      if (u < 1) {
        tiltAnimId = requestAnimationFrame(step);
      } else {
        tiltAnimId = 0;
        opts.tiltDeg = targetTilt;
        tiltCtrl.sync(targetTilt);
        performRender(false, 'manual', now);
        scheduleHash();
      }
    };
    tiltAnimId = requestAnimationFrame(step);
  }

  // ---- PNG Export ----
  function exportPNG() {
    stopMotion(true);
    performRender(false, 'manual', performance.now());
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `pqrs-weaves-${solutionId}-${signatureOf(rawState(wState))}.png`;
    a.click();
  }

  // ---- Camera Step Helpers (Wheel / Coast / Gesture) ----
  function applyWheelStep(vx, vy) {
    const d = Math.hypot(vx, vy);
    if (!(d > 1e-12)) return;
    panDist += d;
    const st = rawState(wState);
    if (kindOf(st) === 'H') {
      const stepPsu = psuBoostVec(vx, vy);
      lastStepRotDeg = 2 * Math.atan2(Math.abs(stepPsu[1]), Math.abs(stepPsu[0])) * (180 / Math.PI);
      camera.vPsu = psuMul(stepPsu, camera.vPsu);
      camera.V = psuToSO21(camera.vPsu);
    } else {
      lastStepRotDeg = 0;
      camera.V = GE.fix(mul([1, 0, vx, 0, 1, vy, 0, 0, 1], camera.V), 1);
    }
    camera.V = recentreCameraV(camera.V, st);
    syncVPsuFromCameraV();
  }

  function rotateCamera(dRad) {
    if (Math.abs(dRad) <= 1e-9) return;
    const c = Math.cos(dRad), s = Math.sin(dRad);
    const R = [c, -s, 0, s, c, 0, 0, 0, 1];
    const st = rawState(wState);
    if (kindOf(st) === 'H') {
      camera.vPsu = psuMul(so21ToPSU(R, false), camera.vPsu);
      camera.V = psuToSO21(camera.vPsu);
    } else {
      camera.V = GE.fix(mul(R, camera.V), 1);
    }
    camera.V = recentreCameraV(camera.V, st);
    syncVPsuFromCameraV();
  }

  function stepWheel(now) {
    wheelRaf = 0;
    let dt;
    if (!wPrev) {
      dt = estFrameMs;
    } else {
      const rawDt = now - wPrev;
      recordFrameDt(rawDt);
      dt = Math.min(40, Math.max(2, rawDt));
    }
    wPrev = now;
    const a = 1 - Math.exp(-dt / WHEEL_TAU);
    const midX = wRemX * a, midY = wRemY * a;
    wRemX -= midX;
    wRemY -= midY;
    wLeadX += midX;
    wLeadY += midY;
    const stepX = wLeadX * a, stepY = wLeadY * a;
    wLeadX -= stepX;
    wLeadY -= stepY;

    applyWheelStep(stepX, stepY);

    if (Math.hypot(wRemX, wRemY) >= WHEEL_STOP_EPS || Math.hypot(wLeadX, wLeadY) >= WHEEL_STOP_EPS) {
      clearTimeout(settleTimer);
      settleTimer = 0;
      if (rafRenderId) { cancelAnimationFrame(rafRenderId); rafRenderId = 0; pendingRender = false; }
      performRender(true, 'wheel', now);
      wheelRaf = requestAnimationFrame(stepWheel);
    } else {
      applyWheelStep(wRemX + wLeadX, wRemY + wLeadY);
      wRemX = 0;
      wRemY = 0;
      wLeadX = 0;
      wLeadY = 0;
      wPrev = 0;
      if (rafRenderId) { cancelAnimationFrame(rafRenderId); rafRenderId = 0; pendingRender = false; }
      performRender(false, 'wheel', now);
      writeHashNow();
    }
  }

  function unprojectFlat(sx, sy) {
    const { isH, cxPx, cyPx, scale } = screenMetrics();
    const [fx, fy] = screenToFlat(sx, sy);
    if (isH) {
      let x = (fx - cxPx) / scale;
      let y = -(fy - cyPx) / scale;
      const r = Math.hypot(x, y);
      if (r > 0.94) { x *= 0.94 / r; y *= 0.94 / r; }
      return discToHyp([x, y]);
    }
    return [(fx - cxPx) / scale, -(fy - cyPx) / scale, 1];
  }

  function releaseCoast(trail, t) {
    if (prefersReducedMotion || !trail || trail.length < 2) return false;
    const last = trail[trail.length - 1];
    if (t - last.t > 70) return false;
    let first = last;
    for (let i = trail.length - 2; i >= 0 && last.t - trail[i].t <= 90; i--) first = trail[i];
    const dt = last.t - first.t;
    if (dt < 8) return false;
    let vx = (last.x - first.x) / dt;
    let vy = (last.y - first.y) / dt;
    const s = Math.hypot(vx, vy);
    if (s < MIN_SPEED) return false;
    if (s > MAX_SPEED) { vx *= MAX_SPEED / s; vy *= MAX_SPEED / s; }

    const x = last.x, y = last.y;
    let prev = 0;
    const step = (now) => {
      coastRaf = 0;
      let dt2;
      if (!prev) {
        dt2 = estFrameMs;
      } else {
        const rawDt = now - prev;
        recordFrameDt(rawDt);
        dt2 = Math.min(50, Math.max(2, rawDt));
      }
      prev = now;
      const k = Math.exp(-dt2 / FADE);
      const dx = vx * FADE * (1 - k);
      const dy = vy * FADE * (1 - k);
      vx *= k;
      vy *= k;

      if (dx || dy) {
        const st = rawState(wState);
        if (kindOf(st) === 'H') {
          const p0 = unprojectFlat(x, y);
          const p1 = unprojectFlat(x + dx, y + dy);
          const T = GH.translate(p0, p1);
          const stepPsu = so21ToPSU(T, false);
          lastStepRotDeg = 2 * Math.atan2(Math.abs(stepPsu[1]), Math.abs(stepPsu[0])) * (180 / Math.PI);
          panDist += 2 * Math.asinh(Math.hypot(stepPsu[2], stepPsu[3]));
          camera.vPsu = psuMul(stepPsu, camera.vPsu);
          camera.V = psuToSO21(camera.vPsu);
        } else {
          const { scale } = screenMetrics();
          const [, fy0] = screenToFlat(x, y);
          const [, fy1] = screenToFlat(x + dx, y + dy);
          const wx = dx / scale;
          const wy = -(fy1 - fy0) / scale;
          panDist += Math.hypot(wx, wy);
          lastStepRotDeg = 0;
          camera.V = GE.fix(mul([1, 0, wx, 0, 1, wy, 0, 0, 1], camera.V), 1);
        }
        camera.V = recentreCameraV(camera.V, st);
        syncVPsuFromCameraV();
      }

      if (Math.hypot(vx, vy) > 0.02) {
        clearTimeout(settleTimer);
        settleTimer = 0;
        if (rafRenderId) { cancelAnimationFrame(rafRenderId); rafRenderId = 0; pendingRender = false; }
        performRender(true, 'coast', now);
        coastRaf = requestAnimationFrame(step);
      } else {
        if (rafRenderId) { cancelAnimationFrame(rafRenderId); rafRenderId = 0; pendingRender = false; }
        scheduleSettle(0);
      }
    };
    coastRaf = requestAnimationFrame(step);
    return true;
  }

  // ---- Pointer Pan / Pinch-Zoom / Hover Trackpad Pan & Pinch / Keyboard ----
  const pointers = new Map();
  let lastPinchDist = 0;
  let lastTapTs = 0;

  const localXY = (e) => [e.clientX - stageRect.left, e.clientY - stageRect.top];

  stageEl.addEventListener('pointerdown', (e) => {
    stopMotion(false);
    clearTimeout(settleTimer);
    settleTimer = 0;
    if (rectDirty) {
      layoutReadCount++;
      const r = stageEl.getBoundingClientRect();
      stageRect = { left: r.left, top: r.top, width: r.width, height: r.height };
      rectDirty = false;
    }
    stageEl.setPointerCapture(e.pointerId);
    const pt = localXY(e);
    pointers.set(e.pointerId, { x: pt[0], y: pt[1] });
    if (pointers.size === 1) {
      const now = performance.now();
      drag = {
        id: e.pointerId,
        x: pt[0],
        y: pt[1],
        moved: false,
        trail: [{ x: pt[0], y: pt[1], t: now }],
      };
    } else if (pointers.size === 2) {
      drag = null;
      const pts = Array.from(pointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });

  stageEl.addEventListener('pointermove', (e) => {
    const rec = pointers.get(e.pointerId);
    if (!rec) return;
    const pt = localXY(e);

    if (pointers.size === 1 && drag && drag.id === e.pointerId) {
      const now = performance.now();
      drag.trail.push({ x: pt[0], y: pt[1], t: now });
      while (drag.trail.length > 2 && now - drag.trail[0].t > 120) drag.trail.shift();
      if (Math.hypot(pt[0] - drag.x, pt[1] - drag.y) > 3) drag.moved = true;

      const st = rawState(wState);
      const { isH, cxPx, cyPx, scale } = screenMetrics();
      const [fx0, fy0] = screenToFlat(rec.x, rec.y);
      const [fx1, fy1] = screenToFlat(pt[0], pt[1]);

      if (isH) {
        let x0 = (fx0 - cxPx) / scale, y0 = -(fy0 - cyPx) / scale;
        let x1 = (fx1 - cxPx) / scale, y1 = -(fy1 - cyPx) / scale;
        const r0 = Math.hypot(x0, y0);
        if (r0 > 0.94) { x0 *= 0.94 / r0; y0 *= 0.94 / r0; }
        const r1 = Math.hypot(x1, y1);
        if (r1 > 0.94) { x1 *= 0.94 / r1; y1 *= 0.94 / r1; }
        const T = GH.translate(discToHyp([x0, y0]), discToHyp([x1, y1]));
        const stepPsu = so21ToPSU(T, false);
        lastStepRotDeg = 2 * Math.atan2(Math.abs(stepPsu[1]), Math.abs(stepPsu[0])) * (180 / Math.PI);
        panDist += 2 * Math.asinh(Math.hypot(stepPsu[2], stepPsu[3]));
        camera.vPsu = psuMul(stepPsu, camera.vPsu);
        camera.V = psuToSO21(camera.vPsu);
      } else {
        const wx = (fx1 - fx0) / scale;
        const wy = -(fy1 - fy0) / scale;
        panDist += Math.hypot(wx, wy);
        lastStepRotDeg = 0;
        camera.V = GE.fix(mul([1, 0, wx, 0, 1, wy, 0, 0, 1], camera.V), 1);
      }
      camera.V = recentreCameraV(camera.V, st);
      syncVPsuFromCameraV();

      rec.x = pt[0];
      rec.y = pt[1];
      scheduleRender('drag');
    } else if (pointers.size === 2) {
      rec.x = pt[0];
      rec.y = pt[1];
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist > 1 && dist > 1) {
        camera.zoom = clamp(camera.zoom * (dist / lastPinchDist), 0.35, 12);
        pinchActive = true;
        clearTimeout(pinchIdleTimer);
        pinchIdleTimer = setTimeout(() => { pinchActive = false; scheduleSettle(150); }, 150);
        scheduleRender('pinch');
      }
      lastPinchDist = dist;
    }
  });

  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = 0;
    if (drag && drag.id === e.pointerId) {
      const was = drag;
      drag = null;
      if (!was.moved) {
        const now = performance.now();
        if (e.pointerType !== 'mouse' && now - lastTapTs < 320) {
          resetView();
          scheduleHash();
          scheduleRender('manual');
          lastTapTs = 0;
        } else {
          lastTapTs = now;
        }
        return;
      }
      if (e.type === 'pointerup' && releaseCoast(was.trail, performance.now())) return;
      scheduleSettle(150);
    } else if (pointers.size === 0 && pinchActive) {
      pinchActive = false;
      scheduleSettle(150);
    }
  };
  stageEl.addEventListener('pointerup', endPointer);
  stageEl.addEventListener('pointercancel', endPointer);

  stageEl.addEventListener('wheel', (e) => {
    if (e.ctrlKey) {
      e.preventDefault();
      if (performance.now() - lastSafariGestureTs < 150) return;
      let dy = e.deltaY || 0;
      if (e.deltaMode === 1) dy *= 30;
      else if (e.deltaMode === 2) dy *= 300;
      camera.zoom = clamp(camera.zoom * Math.exp(-dy * 0.008), 0.35, 12);
      pinchActive = true;
      clearTimeout(pinchIdleTimer);
      pinchIdleTimer = setTimeout(() => {
        pinchIdleTimer = 0;
        pinchActive = false;
        scheduleSettle(150);
      }, 150);
      scheduleRender('pinch');
      return;
    }

    if (pageScrollLatched) {
      const tNow = performance.now();
      if (tNow <= pageScrollUntil) {
        pageScrollUntil = tNow + PAGE_SCROLL_HOLD_MS;
        return;
      }
      pageScrollLatched = false;
    }

    e.preventDefault();
    if (coastRaf) { cancelAnimationFrame(coastRaf); coastRaf = 0; }

    let dx = e.deltaX || 0;
    let dy = e.deltaY || 0;
    if (e.deltaMode === 1) { dx *= 30; dy *= 30; }
    else if (e.deltaMode === 2) { dx *= 300; dy *= 300; }
    dx = clamp(dx, -2000, 2000);
    dy = clamp(dy, -2000, 2000);
    if (!dx && !dy) return;

    const { isH, scale } = screenMetrics();
    const R = Math.max(1, scale);
    const factor = isH ? 2 : 1;
    const effTilt = effectiveTiltDeg();
    const dyFlat = effTilt > 0.001
      ? dy / Math.max(0.25, Math.cos((effTilt * Math.PI) / 180))
      : dy;
    let vx = (-factor * dx) / R;
    let vy = (factor * dyFlat) / R;
    const vd = Math.hypot(vx, vy);
    if (vd > 12) { vx *= 12 / vd; vy *= 12 / vd; }

    if (prefersReducedMotion) {
      applyWheelStep(vx, vy);
      scheduleRender('wheel');
      scheduleSettle(150);
      return;
    }

    wRemX += vx;
    wRemY += vy;
    clearTimeout(settleTimer);
    settleTimer = 0;
    if (!wheelRaf) {
      wPrev = 0;
      wheelRaf = requestAnimationFrame(stepWheel);
    }
  }, { passive: false });

  // Safari trackpad pinch / rotate gesture events
  const onGestureStart = (e) => {
    e.preventDefault();
    lastSafariGestureTs = performance.now();
    stopMotion(false);
    gestureState = { zoom0: camera.zoom, rot0: e.rotation || 0 };
  };
  const onGestureChange = (e) => {
    e.preventDefault();
    lastSafariGestureTs = performance.now();
    if (!gestureState) return;
    camera.zoom = clamp(gestureState.zoom0 * (e.scale || 1), 0.35, 12);
    const dRot = ((e.rotation || 0) - gestureState.rot0) * (Math.PI / 180);
    gestureState.rot0 = e.rotation || 0;
    if (Math.abs(dRot) > 1e-5) rotateCamera(-dRot);
    pinchActive = true;
    scheduleRender('pinch');
  };
  const onGestureEnd = (e) => {
    e.preventDefault();
    lastSafariGestureTs = performance.now();
    gestureState = null;
    pinchActive = false;
    scheduleSettle(150);
  };
  stageEl.addEventListener('gesturestart', onGestureStart, { passive: false });
  stageEl.addEventListener('gesturechange', onGestureChange, { passive: false });
  stageEl.addEventListener('gestureend', onGestureEnd, { passive: false });

  stageEl.addEventListener('dblclick', () => {
    resetView();
    scheduleHash();
    scheduleRender('manual');
  });

  stageEl.addEventListener('keydown', (e) => {
    if (e.key === '0' || e.key === 'Home') {
      e.preventDefault();
      resetView();
      scheduleHash();
      scheduleRender('manual');
      return;
    }
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!dir) return;
    e.preventDefault();
    stopMotion(false);
    const step = kindOf(rawState(wState)) === 'H' ? 0.16 / Math.max(0.5, camera.zoom) : 0.24 / Math.max(0.5, camera.zoom);
    applyWheelStep(dir[0] * step, dir[1] * step);
    scheduleRender('key');
    scheduleSettle(150);
  });

  // ---- Global Window/Document Listeners (Cached Bounds + Page-Scroll Latch) ----
  const onWindowScroll = () => {
    rectDirty = true;
    markPageScroll();
  };
  const onWindowResize = () => {
    rectDirty = true;
  };
  const onDocWheel = (e) => {
    if (e.target === stageEl || stageEl.contains(e.target)) return;
    if (e.target?.closest?.('input[type="range"], .pqw-srow, .pqw-ctrl-row')) return;
    markPageScroll();
  };
  const onDocPointerMove = (e) => {
    const movedFromScroll = !Number.isFinite(scrollPtrX) || Math.hypot(e.clientX - scrollPtrX, e.clientY - scrollPtrY) > 12;
    const movedSmall = !Number.isFinite(scrollPtrX) || Math.hypot(e.clientX - scrollPtrX, e.clientY - scrollPtrY) > 4;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    if (pageScrollLatched && (movedFromScroll || (movedSmall && performance.now() > pageScrollUntil))) {
      pageScrollLatched = false;
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('scroll', onWindowScroll, { passive: true });
    window.addEventListener('resize', onWindowResize, { passive: true });
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('wheel', onDocWheel, { capture: true, passive: true });
    document.addEventListener('pointermove', onDocPointerMove, { capture: true, passive: true });
  }

  // ---- Resize Observer ----
  function handleResize() {
    layoutReadCount++;
    const r = stageEl.getBoundingClientRect();
    stageRect = { left: r.left, top: r.top, width: r.width, height: r.height };
    rectDirty = false;
    cssW = Math.max(100, Math.round(r.width));
    cssH = Math.max(100, Math.round(r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    activeCanvasDpr = 0;
    scheduleRender('resize');
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
  if (ro) ro.observe(stageEl);

  // ---- Opt-In 60 Hz Trace & Inspection API (`window.__pqw`) ----
  const traceApi = {
    start(maxFrames = 240) {
      traceState = {
        maxFrames,
        frames: [],
        prevTs: 0,
        prevPan: panDist,
        prevLayoutReads: layoutReadCount,
      };
      return true;
    },
    stop() {
      if (!traceState) return null;
      const frames = traceState.frames;
      traceState = null;
      const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : 0);
      const dts = frames.slice(1).map((f) => f.dt).filter((d) => d > 0 && d < 250).sort((a, b) => a - b);
      const medDt = pct(dts, 0.5);
      const maxDt = dts.length ? dts[dts.length - 1] : 0;
      const hz = medDt > 0 ? +(1000 / medDt).toFixed(1) : 0;
      const drops60 = frames.slice(1).filter((f) => f.dt > 25).length;
      const jsArr = frames.map((f) => f.jsMs).sort((a, b) => a - b);
      const jsP50 = pct(jsArr, 0.5);
      const jsP95 = pct(jsArr, 0.95);
      const maxJsMs = jsArr.length ? jsArr[jsArr.length - 1] : 0;
      const maxStepRotDeg = frames.length ? Math.max(0, ...frames.map((f) => f.rotDeg)) : 0;
      const totalLayoutReads = frames.reduce((s, f) => s + f.layoutReads, 0);
      const scales = [...new Set(frames.map((f) => f.dprScale))];
      const active = frames.filter((f) => f.dPan > 1e-4);
      const mid = active.slice(Math.floor(active.length * 0.25), Math.floor(active.length * 0.75));
      const panMean = mid.length ? mid.reduce((s, f) => s + f.dPan, 0) / mid.length : 0;
      const panSd = mid.length ? Math.sqrt(mid.reduce((s, f) => s + (f.dPan - panMean) ** 2, 0) / mid.length) : 0;
      const panCV = panMean > 0 ? +(panSd / panMean).toFixed(4) : 0;
      return {
        frames,
        summary: {
          count: frames.length,
          hz,
          medDt: +medDt.toFixed(2),
          maxDt: +maxDt.toFixed(2),
          drops60,
          jsP50: +jsP50.toFixed(3),
          jsP95: +jsP95.toFixed(3),
          maxJsMs: +maxJsMs.toFixed(3),
          maxStepRotDeg: +maxStepRotDeg.toFixed(6),
          totalLayoutReads,
          scales,
          panCV,
        },
      };
    },
    active: () => !!traceState,
  };

  // Initial sync & render
  refreshUI(null);
  handleResize();
  performRender(false, 'init', performance.now());
  if (hadUrlParams) writeHashNow();

  const api = {
    getState: () => wState,
    getSolutionId: () => solutionId,
    selectSolution,
    getLastScene: () => lastScene,
    getCamera: () => ({ zoom: camera.zoom, V: camera.V.slice() }),
    getActiveAnim: () => (activeAnim ? activeAnim.id : null),
    getAnimState: () => (activeAnim
      ? {
          id: activeAnim.id,
          kind: activeAnim.kind,
          key: activeAnim.key,
          which: activeAnim.which,
          continuousTw: !!activeAnim.continuousTw,
          curTw: activeAnim.curTw,
          targetL: activeAnim.targetL ?? null,
          curL: rawState(wState).L,
        }
      : null),
    trace: traceApi,
    destroy: () => {
      if (ro) ro.disconnect();
      if (rafRenderId) cancelAnimationFrame(rafRenderId);
      if (animRafId) cancelAnimationFrame(animRafId);
      activeAnim = null;
      if (tiltAnimId) cancelAnimationFrame(tiltAnimId);
      if (coastRaf) cancelAnimationFrame(coastRaf);
      if (wheelRaf) cancelAnimationFrame(wheelRaf);
      clearTimeout(settleTimer);
      clearTimeout(sliderIdleTimer);
      clearTimeout(pinchIdleTimer);
      clearTimeout(hashTimer);
      clearTimeout(copyTimer);
      for (const cleanup of wheelCleanups) cleanup();
      if (typeof window !== 'undefined') {
        window.removeEventListener('scroll', onWindowScroll);
        window.removeEventListener('resize', onWindowResize);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('wheel', onDocWheel, { capture: true });
        document.removeEventListener('pointermove', onDocPointerMove, { capture: true });
      }
    },
  };

  if (typeof window !== 'undefined') {
    window.__pqw = api;
  }

  return api;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => mountPQRSWeaves());
  } else {
    mountPQRSWeaves();
  }
}
