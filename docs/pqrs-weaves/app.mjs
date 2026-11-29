// app.mjs — Interactive controller, diagnostics, Z-profile diagram & trade-off matrix for PQRS Weaves

import {
  PRESETS, CARD_KEYS, PART_HEX, GH, GE, hypToDisc, discToHyp,
  recentreCameraV, kindOf, keyOf, featureLabel, featureOrder, featureName,
  ordersOf, signatureOf, triangle, toHash, fromHash, lengthText, twistText,
  invH, psuMul, psuToSO21, so21ToPSU, I3, mul, apply, inv, det,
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
  clampWeaveStateToSafe,
} from './weave-math.mjs';

import { PALETTES, renderWeaveScene } from './weave-renderer.mjs';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const rawState = (ws) => ws?.baseState || ws?.state || ws;
const useLockMarking = (sol) => !!sol && !sol.isBaseline && !!sol.supportsExtendedTwist;
const usePeriodicReanchor = (sol) => !!sol && !sol.isBaseline && !sol.supportsExtendedTwist;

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
    id: 'stratified',
    name: '1. Stratified Stack',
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
    name: '2. 3D Plain Cloth',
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
    name: '3. Offset Kagome',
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
    name: '4. Modular Fan',
    jump0: ['Zero', 'ok'],
    periodic: ['Yes (tw ± 1)', 'ok'],
    extended: ['N/A (Periodic)', 'no'],
    cardFlip: ['100% Invariant', 'ok'],
    alwaysTop: ['Yes (User)', 'ok'],
    true3D: ['Stratified twins', 'no'],
    triple2233: ['Safe (Δz ≥ 0.4)', 'ok'],
  },
  {
    id: 'voronoi-chainmail',
    name: '5. Voronoi Chainmail',
    jump0: ['Zero', 'ok'],
    periodic: ['Yes (tw ± 1)', 'ok'],
    extended: ['N/A (Periodic)', 'no'],
    cardFlip: ['100% Invariant', 'ok'],
    alwaysTop: ['Cut Belt / Cone', 'ok'],
    true3D: ['4-Tier Collars', 'ok'],
    triple2233: ['Safe (Metric)', 'ok'],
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

  // ---- App State ----
  let solutionId = SOLUTIONS[0]?.id || 'stratified';
  let wState = createWeaveState([2, 2, 2, 2]);
  let extendedTwist = false;
  let showOverlay = true;
  let sweeping = false;
  let sweepPhase = 0;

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
    showBelt: true,
    palette: 'parchment',
  };

  const camera = {
    kind: kindOf(rawState(wState)),
    V: I3.slice(),
    zoom: 1.0,
  };
  let cssW = 600, cssH = 600, dpr = 1;
  let cachedTiles = [];
  let cachedTilesKey = '';
  let lastScene = null;
  let pendingRender = false;
  let rafRenderId = 0;
  let sweepRafId = 0;
  let tiltAnimId = 0;
  let hashTimer = 0;
  let copyTimer = 0;
  let hadUrlParams = false;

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
        const solObj = SOLUTIONS.find((s) => s.id === solutionId) || SOLUTIONS[0];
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
        const beltP = getP('belt', 'a_showBelt');
        if (beltP !== null) opts.showBelt = beltP !== '0' && beltP !== 'false';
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
      }
    } catch (err) {
      wState = createWeaveState([2, 2, 2, 2]);
      camera.V = I3.slice();
      camera.zoom = 1.0;
    }
  }

  const getSolution = () => SOLUTIONS.find((s) => s.id === solutionId) || SOLUTIONS[0];

  function resetView() {
    camera.V = I3.slice();
    camera.zoom = 1.0;
    camera.kind = kindOf(rawState(wState));
  }

  function applyStillness(invQ, nextState) {
    if (!invQ) return;
    if (kindOf(nextState) === 'H') {
      camera.V = psuToSO21(psuMul(so21ToPSU(camera.V, det(camera.V) < 0), so21ToPSU(invQ, false)));
    } else {
      camera.V = GE.fix(mul(camera.V, invQ), 1);
    }
    camera.V = recentreCameraV(camera.V, nextState);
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
  const solTabs = SOLUTIONS.map((sol) =>
    el('button', {
      class: 'pqw-sol-tab',
      type: 'button',
      role: 'tab',
      dataset: { sol: sol.id, baseline: sol.isBaseline ? 'true' : 'false' },
      'aria-selected': sol.id === solutionId ? 'true' : 'false',
      onClick: () => selectSolution(sol.id),
    }, sol.isBaseline ? 'Compare: Original (Jumps)' : sol.short)
  );

  const summaryTitle = el('span', { class: 'pqw-sol-summary-title' }, '');
  const summaryText = el('span', { class: 'pqw-sol-summary-text' }, '');
  const solBar = el('section', { class: 'pqw-sol-bar', 'aria-label': 'Weave prototypes' },
    el('div', { class: 'pqw-sol-tabs', role: 'tablist' }, ...solTabs),
    el('div', { class: 'pqw-sol-summary' }, summaryTitle, summaryText)
  );

  // ---- Stage Toolbar & Canvas ----
  const badgeSig = el('span', {}, signatureOf(rawState(wState)));
  const badgeKind = el('span', { class: 'pqw-badge-kind' }, '');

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
    'aria-pressed': showOverlay ? 'true' : 'false',
    onClick: () => {
      showOverlay = !showOverlay;
      overlayBtn.setAttribute('aria-pressed', showOverlay ? 'true' : 'false');
      scheduleHash();
      scheduleRender();
    },
  }, 'Overlay');

  const resetBtn = el('button', {
    class: 'pqw-btn',
    type: 'button',
    onClick: () => {
      resetView();
      cachedTilesKey = '';
      scheduleHash();
      scheduleRender();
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
    el('span', { class: 'pqw-hint' }, 'Drag to pan · Scroll/pinch to zoom · Double-click to reset')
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

  // ---- Sidebar: Orbifold Orders ----
  const stepperUI = [0, 1, 2, 3].map((f) => {
    const valSpan = el('span', { class: 'pqw-step-val' }, String(featureOrder(rawState(wState), f)));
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
      el('span', { class: 'pqw-stepper-label' }, featureName(f)),
      el('div', { class: 'pqw-stepper-row' }, minusBtn, valSpan, plusBtn)
    );
    return { f, wrap, valSpan, minusBtn, plusBtn };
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
          handleCardInput(k, { tw: wrapped });
          return;
        }
      }
      refreshUI(null);
      scheduleHash();
      scheduleRender();
    },
  },
    el('span', {}, 'Extended Twist (±1.25)'),
    el('span', { class: 'pqw-switch', 'aria-hidden': 'true' })
  );

  const cardsContainer = el('div', { class: 'pqw-cards' });
  const cardSlots = CARD_KEYS.map((key, idx) => {
    const t1 = el('span', {}, '');
    const t2 = el('span', {}, '');
    const boundBadge = el('span', { class: 'pqw-bound-badge', hidden: true }, 'bound reached');
    const activeDot = el('span', { class: 'pqw-active-dot', title: 'Active partition' });

    const makeRow = (which) => {
      const input = el('input', {
        type: 'range',
        step: '0.001',
        min: which === 'tw' ? '-0.5' : '0.65',
        max: which === 'tw' ? '0.5' : '1.65',
        'aria-label': `${key} ${which === 'L' ? 'Length' : 'Twist'}`,
      });
      const out = el('output', { class: 'pqw-sval' }, '');
      const wrap = el('span', { class: which === 'tw' ? 'pqw-swrap pqw-swrap--twist' : 'pqw-swrap' }, input);
      const row = el('label', { class: 'pqw-srow' },
        el('span', { class: 'pqw-slabel' }, which === 'L' ? 'Length' : 'Twist'),
        wrap,
        out
      );
      const slotState = { which, input, wrap, out, row, held: false, range: [0, 1], value: 0, shownValue: 0 };

      input.addEventListener('pointerdown', () => {
        slotState.held = true;
        if (sweeping) setSweeping(false);
      });
      const release = () => { slotState.held = false; };
      input.addEventListener('pointerup', release);
      input.addEventListener('pointercancel', release);
      input.addEventListener('input', () => {
        const val = parseFloat(input.value);
        if (Number.isFinite(val)) {
          handleCardInput(key, which === 'L' ? { L: val } : { tw: val });
        }
      });
      input.addEventListener('change', () => {
        slotState.held = false;
        const val = parseFloat(input.value);
        if (Number.isFinite(val)) {
          handleCardInput(key, which === 'L' ? { L: val } : { tw: val });
        }
      });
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
  const makeSliderCtrl = (key, label, min, max, step, fmt) => {
    const valOut = el('span', { class: 'pqw-ctrl-val' }, fmt(opts[key]));
    const input = el('input', {
      class: 'pqw-slider',
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(opts[key]),
      'aria-label': label,
    });
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      if (!Number.isFinite(v)) return;
      if (key === 'tiltDeg' && tiltAnimId) {
        cancelAnimationFrame(tiltAnimId);
        tiltAnimId = 0;
      }
      opts[key] = v;
      valOut.textContent = fmt(v);
      if (key === 'tiltDeg') {
        reliefBtn.setAttribute('aria-pressed', v > 0.5 ? 'true' : 'false');
      }
      scheduleHash();
      scheduleRender();
    });
    const row = el('div', { class: 'pqw-ctrl-row' },
      el('div', { class: 'pqw-ctrl-head' }, el('span', {}, label), valOut),
      input
    );
    return { row, input, valOut, sync: (v) => { input.value = String(v); valOut.textContent = fmt(v); } };
  };

  const makeToggleCtrl = (key, label) => {
    const btn = el('button', {
      class: 'pqw-toggle',
      type: 'button',
      role: 'switch',
      'aria-checked': opts[key] ? 'true' : 'false',
      onClick: () => {
        opts[key] = !opts[key];
        btn.setAttribute('aria-checked', opts[key] ? 'true' : 'false');
        scheduleHash();
        scheduleRender();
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
    scheduleHash();
    scheduleRender();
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
    scheduleHash();
    scheduleRender();
  });
  const coneOrderRow = el('div', { class: 'pqw-ctrl-row' },
    el('div', { class: 'pqw-ctrl-head' }, el('span', {}, 'Cone Tier Order')),
    coneOrderSelect
  );

  const ribbonWidthCtrl = makeSliderCtrl('ribbonWidth', 'Ribbon Width', 3, 18, 0.5, (v) => `${Number(v).toFixed(1)} px`);
  const shadowCtrl = makeSliderCtrl('shadowStrength', 'Shadow & Depth', 0, 1, 0.05, (v) => Number(v).toFixed(2));
  const tiltCtrl = makeSliderCtrl('tiltDeg', '3D Tilt Angle (0°–55°)', 0, 55, 1, (v) => `${Math.round(v)}°`);

  const binderCtrl = makeToggleCtrl('showBinder', 'Top Binder Weave');
  const offsetCtrl = makeSliderCtrl('kagomeOffset', 'Kagome Offset δ', 0.02, 0.16, 0.005, (v) => Number(v).toFixed(3));
  const cutoffCtrl = makeSliderCtrl('fanCutoff', 'Fan Length Cutoff', 0.75, 1.55, 0.05, (v) => `${Number(v).toFixed(2)}×`);
  const overlapCtrl = makeSliderCtrl('collarOverlap', 'Collar Overlap ρ', 0.85, 1.25, 0.02, (v) => Number(v).toFixed(2));
  const beltCtrl = makeToggleCtrl('showBelt', 'Top Cut Belt');

  const paletteSelect = el('select', { class: 'pqw-select', 'aria-label': 'Color Palette' },
    ...Object.entries(PALETTES).map(([val, p]) =>
      el('option', { value: val, selected: val === opts.palette }, p.name)
    )
  );
  paletteSelect.addEventListener('change', () => {
    opts.palette = paletteSelect.value;
    scheduleHash();
    scheduleRender();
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
      beltCtrl.row,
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

  // ---- Canvas Projection & Tiling ----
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
    if (opts.tiltDeg <= 0.001) return [sx, sy];
    const cosT = Math.max(0.25, Math.cos((opts.tiltDeg * Math.PI) / 180));
    return [sx, cyPx + (sy - cyPx) / cosT];
  }

  function ensureTiles() {
    const st = rawState(wState);
    const k = kindOf(st);
    const invV = k === 'H' ? invH(camera.V) : inv(camera.V);
    const centerPt = apply(invV, [0, 0, 1]);
    const minDim = Math.max(1, Math.min(cssW, cssH));

    const twWrap = Number.isFinite(wState.twUnwrapped)
      ? wState.twUnwrapped - Math.round(wState.twUnwrapped)
      : st.tw;

    if (k === 'H') {
      const focus = hypToDisc(centerPt);
      const radiusPx = 0.46 * minDim;
      const rVis = Math.min(0.992, (Math.hypot(cssW, cssH) * 0.5) / Math.max(1, camera.zoom * radiusPx));
      const radius = Math.min(5.6, Math.max(2.6, 2 * Math.atanh(rVis) + 0.6));
      const key = `${st.k}|${st.perm.join('')}|${st.L.toFixed(4)}|${twWrap.toFixed(4)}|H|${focus[0].toFixed(2)},${focus[1].toFixed(2)}|${radius.toFixed(2)}`;
      if (key !== cachedTilesKey) {
        cachedTiles = getWeaveTiles(wState, { focus, radius, max: 2800 });
        cachedTilesKey = key;
      }
    } else {
      const radiusPx = (0.46 * minDim) / 2.2;
      const halfDiag = (Math.hypot(cssW, cssH) * 0.5) / Math.max(1, camera.zoom * radiusPx);
      const radius = Math.min(35, Math.max(4, halfDiag + 1.5));
      const key = `${st.k}|${st.perm.join('')}|${st.L.toFixed(4)}|${twWrap.toFixed(4)}|E|${centerPt[0].toFixed(2)},${centerPt[1].toFixed(2)}|${radius.toFixed(2)}`;
      if (key !== cachedTilesKey) {
        cachedTiles = getWeaveTiles(wState, { center: [centerPt[0], centerPt[1]], radius, max: 900 });
        cachedTilesKey = key;
      }
    }
    return cachedTiles;
  }

  // ---- SVG Layer Stack / Z-Profile Mini-Diagram ----
  function renderZProfileSVG(sol, scene) {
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

    // voronoi-chainmail
    const tierYs = [51, 41, 31, 21];
    const bars = opts.coneOrder.map((coneIdx, rank) => {
      const y = tierYs[rank];
      const lbl = ['P', 'Q', 'R', 'S'][coneIdx];
      return `<rect x="14" y="${y - 3}" width="${W - 42}" height="6" rx="3" fill="${cones[coneIdx]}" stroke="${pal.border}" stroke-width="0.8"/>
              <text x="${W - 12}" y="${y + 3}" text-anchor="end" font-size="8.5" font-weight="700" fill="currentColor">${lbl}</text>`;
    }).join('');
    const belt = opts.showBelt
      ? `<rect x="14" y="7" width="${W - 42}" height="5" rx="2.5" fill="${pal.belt}"/><text x="${W - 12}" y="12" text-anchor="end" font-size="8" font-weight="700" fill="currentColor">Belt</text>`
      : '';
    return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${bars}${belt}</svg>`;
  }

  function updateDiagnostics(scene) {
    const sol = getSolution();
    const m = scene?.metrics || {};
    const isBase = !!sol.isBaseline;

    diagContinuity.textContent = m.continuityLabel || sol.continuity;
    diagContinuity.dataset.tone = isBase ? 'warn' : 'ok';

    diagDepth.textContent = m.depthModelLabel || sol.depthModel;
    diagDepth.dataset.tone = isBase ? 'warn' : 'neutral';

    diagTop.textContent = m.topLayerLabel || sol.topModel;
    diagTop.dataset.tone = 'neutral';

    const minZ = Number.isFinite(m.minClearanceZ) ? m.minClearanceZ : 0;
    diagClearance.textContent = `Min Δz ${minZ.toFixed(2)}`;
    diagClearance.dataset.tone = minZ >= 0.25 ? 'ok' : 'warn';

    const cyc = m.escherCycles ?? 0;
    const conf = m.sameLayerConflicts ?? 0;
    diagConflicts.textContent = `${cyc} Escher Cycles · ${conf} Conflicts`;
    diagConflicts.dataset.tone = cyc === 0 && conf === 0 ? 'ok' : 'warn';

    zProfileWrap.innerHTML = renderZProfileSVG(sol, scene);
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
    for (const chip of presetChips) {
      chip.setAttribute('aria-pressed', chip.dataset.sig === sig ? 'true' : 'false');
    }

    extTwistToggle.hidden = !sol.supportsExtendedTwist;
    extTwistToggle.setAttribute('aria-checked', useExt ? 'true' : 'false');
    periodicBadge.hidden = sol.supportsExtendedTwist;
    periodicBadge.textContent = sol.isBaseline ? 'Unlocked Twin-Swap' : 'Twist Periodic (tw ± 1)';

    // Contextual Weave Controls
    const isConeMode = sol.id === 'voronoi-chainmail';
    layerOrderRow.hidden = !sol.supportsLayerOrder || isConeMode;
    coneOrderRow.hidden = !sol.supportsLayerOrder || !isConeMode;
    binderCtrl.row.hidden = !sol.supportsBinderToggle;
    offsetCtrl.row.hidden = !sol.supportsOffset;
    cutoffCtrl.row.hidden = !sol.supportsCutoff;
    overlapCtrl.row.hidden = !sol.supportsOverlap;
    beltCtrl.row.hidden = !sol.supportsBeltToggle;

    const lockM = useLockMarking(sol);
    const cards = getWeaveCards(wState, { lockMarking: lockM, extendedTwist: useExt });
    const [safeLo, safeHi] = computeSafeTwistRange(wState, keyOf(st), {
      lockMarking: lockM,
      extendedTwist: useExt,
    });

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

  // ---- Render Loop ----
  function performRender() {
    const tiles = ensureTiles();
    const sol = getSolution();
    const buildOpts = {
      layerOrder: opts.layerOrder,
      coneOrder: opts.coneOrder,
      showBinder: opts.showBinder,
      kagomeOffset: opts.kagomeOffset,
      fanCutoff: opts.fanCutoff,
      collarOverlap: opts.collarOverlap,
      showBelt: opts.showBelt,
      lockMarking: useLockMarking(sol),
      extendedTwist: extendedTwist && sol.supportsExtendedTwist,
      cameraV: camera.V,
    };
    const scene = buildWeaveScene(solutionId, wState, tiles, buildOpts);
    lastScene = scene;

    renderWeaveScene(ctx, scene, {
      width: cssW,
      height: cssH,
      dpr,
      camera,
      projectWorldPoint,
      palette: opts.palette,
      ribbonWidth: opts.ribbonWidth,
      shadowStrength: opts.shadowStrength,
      tiltDeg: opts.tiltDeg,
      zSpacing: opts.zSpacing,
      showOverlay,
      wState,
      tiles,
    });

    updateDiagnostics(scene);
  }

  function scheduleRender() {
    if (pendingRender) return;
    pendingRender = true;
    if (rafRenderId) return;
    rafRenderId = requestAnimationFrame(() => {
      rafRenderId = 0;
      pendingRender = false;
      performRender();
    });
  }

  // ---- URL Hash Sync ----
  function writeHashNow() {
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
    if (!opts.showBelt) params.set('belt', '0');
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
  function applyInputResult(res, boundCheck = false) {
    if (!res) return;
    const nextWs = res.wState || (res.state ? { ...wState, baseState: res.state, ...res.state } : wState);
    if (res.changed && res.invQ) {
      applyStillness(res.invQ, rawState(nextWs));
    }
    wState = nextWs;
    cachedTilesKey = '';
    refreshUI(boundCheck && res.clamped ? keyOf(rawState(wState)) : null);
    scheduleHash();
    scheduleRender();
  }

  function selectSolution(nextId) {
    if (!SOLUTIONS.some((s) => s.id === nextId)) return;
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
    cachedTilesKey = '';
    refreshUI(null);
    scheduleHash();
    scheduleRender();
  }

  function handleOrderStep(featIdx, delta) {
    const oldKind = kindOf(rawState(wState));
    const next = stepWeaveOrders(wState, featIdx, delta);
    if (next === wState) return;
    const sol = getSolution();
    wState = clampWeaveStateToSafe(next, {
      lockMarking: useLockMarking(sol),
      extendedTwist: extendedTwist && sol.supportsExtendedTwist,
    });
    if (kindOf(rawState(wState)) !== oldKind) resetView();
    cachedTilesKey = '';
    refreshUI(null);
    scheduleHash();
    scheduleRender();
  }

  function handlePreset(sig) {
    const oldKind = kindOf(rawState(wState));
    const orders = sig.split('').map(Number);
    const sol = getSolution();
    wState = clampWeaveStateToSafe(setWeaveOrders(wState, orders), {
      lockMarking: useLockMarking(sol),
      extendedTwist: extendedTwist && sol.supportsExtendedTwist,
    });
    if (kindOf(rawState(wState)) !== oldKind) resetView();
    cachedTilesKey = '';
    refreshUI(null);
    scheduleHash();
    scheduleRender();
  }

  function handleCardActivate(key) {
    const sol = getSolution();
    const res = applyWeaveInput(wState, key, {}, {
      lockMarking: useLockMarking(sol),
      periodicReanchor: usePeriodicReanchor(sol),
      extendedTwist: extendedTwist && sol.supportsExtendedTwist,
    });
    applyInputResult(res, true);
  }

  function handleCardInput(key, input) {
    const slot = cardSlots[CARD_KEYS.indexOf(key)];
    if (slot) {
      if ('L' in input && Math.abs(input.L - slot.lenRow.shownValue) < 1e-6) return;
      if ('tw' in input && Math.abs(input.tw - slot.twRow.shownValue) < 1e-6) return;
    }
    const sol = getSolution();
    const res = applyWeaveInput(wState, key, input, {
      lockMarking: useLockMarking(sol),
      periodicReanchor: usePeriodicReanchor(sol),
      extendedTwist: extendedTwist && sol.supportsExtendedTwist,
    });
    applyInputResult(res, true);
  }

  // ---- Sweep Twist Animation ----
  function setSweeping(active) {
    const wasSweeping = sweeping;
    sweeping = !!active;
    sweepBtn.setAttribute('aria-pressed', sweeping ? 'true' : 'false');
    sweepBtn.textContent = sweeping ? '⏸ Pause Sweep' : '▶ Sweep Twist';

    if (sweepRafId) {
      cancelAnimationFrame(sweepRafId);
      sweepRafId = 0;
    }
    if (!sweeping) {
      if (wasSweeping) scheduleHash();
      return;
    }

    const sol = getSolution();
    const useExt = extendedTwist && sol.supportsExtendedTwist;
    const lockM = useLockMarking(sol);
    const cards = getWeaveCards(wState, { lockMarking: lockM, extendedTwist: useExt });
    const act = cards.find((c) => c.active);
    const [initLo, initHi] = computeSafeTwistRange(wState, keyOf(rawState(wState)), {
      lockMarking: lockM,
      extendedTwist: useExt,
    });
    const lo0 = initLo * 0.96, hi0 = initHi * 0.96;
    const mid0 = 0.5 * (lo0 + hi0), half0 = Math.max(0.01, 0.5 * (hi0 - lo0));
    const initSin = clamp(((act ? act.tw : 0) - mid0) / half0, -1, 1);
    sweepPhase = Math.asin(initSin);

    let lastTs = 0;
    const tick = (ts) => {
      if (!sweeping) return;
      sweepRafId = requestAnimationFrame(tick);
      if (document.hidden) { lastTs = ts; return; }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      const curSol = getSolution();
      const curUseExt = extendedTwist && curSol.supportsExtendedTwist;
      const curLockM = useLockMarking(curSol);
      const [sLo, sHi] = computeSafeTwistRange(wState, keyOf(rawState(wState)), {
        lockMarking: curLockM,
        extendedTwist: curUseExt,
      });
      const lo = sLo * 0.96;
      const hi = sHi * 0.96;
      const mid = 0.5 * (lo + hi);
      const half = Math.max(0.01, 0.5 * (hi - lo));

      sweepPhase += dt * (curUseExt ? 0.95 : 1.25);
      const nextTw = clamp(mid + half * Math.sin(sweepPhase), lo, hi);

      const res = applyWeaveInput(wState, keyOf(rawState(wState)), { tw: nextTw }, {
        lockMarking: curLockM,
        periodicReanchor: usePeriodicReanchor(curSol),
        extendedTwist: curUseExt,
      });
      const nextWs = res?.wState || (res?.state ? { ...wState, baseState: res.state, ...res.state } : wState);
      if (res && res.changed && res.invQ) {
        applyStillness(res.invQ, rawState(nextWs));
      }
      wState = nextWs;
      cachedTilesKey = '';
      refreshUI(null);
      performRender();
    };
    sweepRafId = requestAnimationFrame(tick);
  }

  function toggleSweep() {
    setSweeping(!sweeping);
  }

  // ---- Smooth 3D Relief Toggle ----
  function toggleRelief() {
    if (tiltAnimId) {
      cancelAnimationFrame(tiltAnimId);
      tiltAnimId = 0;
    }
    const startTilt = opts.tiltDeg;
    const targetTilt = startTilt > 5 ? 0 : 42;
    reliefBtn.setAttribute('aria-pressed', targetTilt > 0 ? 'true' : 'false');

    const startTs = performance.now();
    const duration = 260;
    const step = (now) => {
      const u = clamp((now - startTs) / duration, 0, 1);
      const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      opts.tiltDeg = startTilt + (targetTilt - startTilt) * ease;
      tiltCtrl.sync(Math.round(opts.tiltDeg));
      performRender();
      if (u < 1) {
        tiltAnimId = requestAnimationFrame(step);
      } else {
        tiltAnimId = 0;
        opts.tiltDeg = targetTilt;
        tiltCtrl.sync(targetTilt);
        scheduleHash();
        scheduleRender();
      }
    };
    tiltAnimId = requestAnimationFrame(step);
  }

  // ---- PNG Export ----
  function exportPNG() {
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `pqrs-weaves-${solutionId}-${signatureOf(rawState(wState))}.png`;
    a.click();
  }

  // ---- Pointer Pan / Pinch-Zoom / Wheel ----
  const pointers = new Map();
  let lastPinchDist = 0;

  const localXY = (e) => {
    const r = stageEl.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  let pointerDidMove = false;
  stageEl.addEventListener('pointerdown', (e) => {
    stageEl.setPointerCapture(e.pointerId);
    const pt = localXY(e);
    pointers.set(e.pointerId, { x: pt[0], y: pt[1] });
    pointerDidMove = false;
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });

  stageEl.addEventListener('pointermove', (e) => {
    const rec = pointers.get(e.pointerId);
    if (!rec) return;
    const pt = localXY(e);
    if (Math.hypot(pt[0] - rec.x, pt[1] - rec.y) > 0.5) pointerDidMove = true;

    if (pointers.size === 1) {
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
        camera.V = GH.fix(mul(T, camera.V), 1);
      } else {
        const wx = (fx1 - fx0) / scale;
        const wy = -(fy1 - fy0) / scale;
        camera.V = mul([1, 0, wx, 0, 1, wy, 0, 0, 1], camera.V);
      }
      rec.x = pt[0];
      rec.y = pt[1];
      scheduleRender();
    } else if (pointers.size === 2) {
      rec.x = pt[0];
      rec.y = pt[1];
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist > 1 && dist > 1) {
        camera.zoom = clamp(camera.zoom * (dist / lastPinchDist), 0.35, 12);
        scheduleRender();
      }
      lastPinchDist = dist;
    }
  });

  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = 0;
    if (pointerDidMove) {
      pointerDidMove = false;
      scheduleHash();
    }
  };
  stageEl.addEventListener('pointerup', endPointer);
  stageEl.addEventListener('pointercancel', endPointer);

  stageEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0015);
    camera.zoom = clamp(camera.zoom * factor, 0.35, 12);
    scheduleHash();
    scheduleRender();
  }, { passive: false });

  stageEl.addEventListener('dblclick', () => {
    resetView();
    cachedTilesKey = '';
    scheduleHash();
    scheduleRender();
  });

  // ---- Resize Observer ----
  function handleResize() {
    const r = stageEl.getBoundingClientRect();
    cssW = Math.max(100, Math.round(r.width));
    cssH = Math.max(100, Math.round(r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    scheduleRender();
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
  if (ro) ro.observe(stageEl);

  // Initial sync & render
  refreshUI(null);
  handleResize();
  performRender();
  if (hadUrlParams) writeHashNow();

  return {
    getState: () => wState,
    getSolutionId: () => solutionId,
    selectSolution,
    getLastScene: () => lastScene,
    destroy: () => {
      if (ro) ro.disconnect();
      if (rafRenderId) cancelAnimationFrame(rafRenderId);
      if (sweepRafId) cancelAnimationFrame(sweepRafId);
      if (tiltAnimId) cancelAnimationFrame(tiltAnimId);
    },
  };
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => mountPQRSWeaves());
  } else {
    mountPQRSWeaves();
  }
}
