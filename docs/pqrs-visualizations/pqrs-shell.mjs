// pqrs-shell.mjs — Shared interactive UI shell, camera & stillness controller, overlay & PNG export,
// URL hash sync, and responsive controls for all 6 PQRS pattern visualizers.

import {
  PRESETS, CARD_KEYS, PARTITION_COLORS, PART_HEX,
  createPQRSState, stepOrder, setOrders, getCards, applyCardInput,
  getTiles, solidOf, canonicalStar, recentreCameraV, kindOf, keyOf,
  featureLabel, featureOrder, featureName, ordersOf, signatureOf,
  GH, GE, hypToDisc, discToHyp, stateFor,
  toHash, fromHash, lengthText, twistText,
  invH, psuMul, psuToSO21, so21ToPSU, I3, mul, apply, inv, det,
} from './pqrs-engine.mjs';
import { createOrbifoldWebGLRenderer, cameraMatrix } from './orbifold-mesh.mjs';

const TAU = 2 * Math.PI;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export const VISUALIZERS = [
  { id: 'poincare-series', href: 'poincare-series.html', title: 'Poincaré Series' },
  { id: 'eigenmodes', href: 'eigenmodes.html', title: 'Eigenmodes' },
  { id: 'escher-tiles', href: 'escher-tiles.html', title: 'Escher Tiles' },
  { id: 'geodesic-weave', href: 'geodesic-weave.html', title: 'Geodesic Weave' },
  { id: 'orbifold-pde', href: 'orbifold-pde.html', title: 'Orbifold PDE' },
  { id: 'quadratic-foliation', href: 'quadratic-foliation.html', title: 'Quadratic Foliation' },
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

/**
 * Mounts a PQRS visualizer page inside `opts.root || document.body`.
 *
 * Options:
 *   id: string                 (matches VISUALIZERS[i].id)
 *   title: string
 *   subtitle?: string
 *   description?: string
 *   defaultOrders?: number[]   (default [2,2,2,2])
 *   artisticControls?: Array   ({ type: 'slider'|'select'|'segmented'|'toggle'|'button', key, label, ... })
 *   artisticPresets?: Array    ([{ label, values }])
 *   allowRandomize?: boolean   (default true if artisticControls has non-button controls)
 *   useWebGL?: boolean         (default false; when true, initializes createOrbifoldWebGLRenderer on base canvas)
 *   showOverlayDefault?: boolean (default true)
 *   onStateChange?: fn(ctx)    (called on init, state change, artistic change; also on render if onRender omitted)
 *   onRender?: fn(ctx)         (optional fast render callback called on camera pan/zoom/resize/manual trigger)
 *   onDrawOverlay?: fn(ctx)    (optional vector overlay callback on transparent 2D overlay canvas)
 *   onFrame?: fn(ctx)          (optional animation loop callback receiving { dt, time, ... })
 *   onCanvasPointer?: fn(evt)  (optional pointer hook for tap/drag interaction)
 */
export function mountVisualizer(opts = {}) {
  const {
    id = '',
    title = 'PQRS Visualizer',
    subtitle = '',
    description = '',
    defaultOrders = [2, 2, 2, 2],
    artisticControls = [],
    artisticPresets = null,
    allowRandomize = true,
    useWebGL = false,
    showOverlayDefault = true,
    onStateChange = null,
    onRender = null,
    onDrawOverlay = null,
    onFrame = null,
    onCanvasPointer = null,
  } = opts;

  const root = opts.root || document.body;
  root.textContent = '';

  // ---- Artistic state initialization ----
  const artisticDefaults = {};
  const artistic = {};
  for (const ctrl of artisticControls) {
    if (ctrl.type === 'button') continue;
    let def = ctrl.default;
    if (def === undefined) {
      if (ctrl.type === 'slider') def = ctrl.min ?? 0;
      else if (ctrl.type === 'toggle') def = false;
      else if ((ctrl.type === 'select' || ctrl.type === 'segmented') && ctrl.options?.length) {
        const first = ctrl.options[0];
        def = typeof first === 'object' ? first.value : first;
      }
    }
    artisticDefaults[ctrl.key] = def;
    artistic[ctrl.key] = def;
  }

  // ---- Initial state from URL hash or defaultOrders ----
  let state = createPQRSState(defaultOrders);
  if (typeof window !== 'undefined' && window.location.hash && window.location.hash.length > 1) {
    try {
      const parsed = fromHash(window.location.hash);
      if (parsed && parsed.state) {
        state = parsed.state;
      }
      const params = new URLSearchParams(window.location.hash.slice(1));
      for (const ctrl of artisticControls) {
        if (ctrl.type === 'button') continue;
        const raw = params.get('a_' + ctrl.key);
        if (raw === null) continue;
        if (ctrl.type === 'slider') {
          const num = parseFloat(raw);
          if (Number.isFinite(num)) artistic[ctrl.key] = clamp(num, ctrl.min, ctrl.max);
        } else if (ctrl.type === 'toggle') {
          artistic[ctrl.key] = raw === '1' || raw === 'true';
        } else {
          artistic[ctrl.key] = raw;
        }
      }
    } catch (err) {
      state = createPQRSState(defaultOrders);
    }
  }

  let showOverlay = !!showOverlayDefault;
  const camera = {
    kind: kindOf(state),
    V: I3.slice(),
    zoom: 1.0,
    cx: 0,
    cy: 0,
    rot: 0,
  };
  let cssW = 600, cssH = 600, dpr = 1;
  let cachedTiles = [];
  let cachedTilesKey = '';
  let pendingReason = null;
  let rafId = 0;
  let hashTimer = 0;

  function syncCameraDerived() {
    const k = kindOf(state);
    camera.kind = k;
    if (k === 'E') {
      const invV = inv(camera.V);
      const c = apply(invV, [0, 0, 1]);
      camera.cx = c[0];
      camera.cy = c[1];
      camera.rot = Math.atan2(camera.V[3], camera.V[0]);
    } else {
      const invV = invH(camera.V);
      const d = hypToDisc(apply(invV, [0, 0, 1]));
      camera.cx = d[0];
      camera.cy = d[1];
      camera.rot = Math.atan2(camera.V[3], camera.V[0]);
    }
  }

  function resetView() {
    camera.V = I3.slice();
    camera.zoom = 1.0;
    syncCameraDerived();
  }

  function applyStillness(invQ, nextState = state) {
    if (!invQ) return;
    if (kindOf(nextState) === 'H') {
      camera.V = psuToSO21(psuMul(so21ToPSU(camera.V, det(camera.V) < 0), so21ToPSU(invQ, false)));
    } else {
      camera.V = GE.fix(mul(camera.V, invQ), 1);
    }
    camera.V = recentreCameraV(camera.V, nextState);
    syncCameraDerived();
  }

  // ---- Build DOM ----
  const topbar = el('nav', { class: 'pqv-topbar', 'aria-label': 'PQRS Visualizations navigation' },
    el('div', { class: 'pqv-brand' },
      el('a', { class: 'pqv-back', href: './' }, '← PQRS Visualizations')
    ),
    el('div', { class: 'pqv-switcher' },
      ...VISUALIZERS.map((v) =>
        el('a', {
          class: 'pqv-navlink',
          href: v.href,
          'aria-current': v.id === id ? 'page' : null,
        }, v.title)
      )
    )
  );

  const header = el('header', { class: 'pqv-header' },
    el('h1', { class: 'pqv-title' }, title),
    subtitle ? el('p', { class: 'pqv-subtitle' }, subtitle) : null,
    description ? el('p', { class: 'pqv-desc' }, description) : null
  );

  const badgeSig = el('span', {}, signatureOf(state));
  const badgeKind = el('span', { class: 'pqv-badge-kind' }, kindOf(state) === 'E' ? 'Euclidean 2222' : 'Hyperbolic');
  const overlayBtn = el('button', {
    class: 'pqv-btn',
    type: 'button',
    'aria-pressed': showOverlay ? 'true' : 'false',
    onClick: () => {
      showOverlay = !showOverlay;
      overlayBtn.setAttribute('aria-pressed', showOverlay ? 'true' : 'false');
      scheduleRender('camera');
    },
  }, 'Overlay');

  const resetBtn = el('button', {
    class: 'pqv-btn',
    type: 'button',
    onClick: () => {
      resetView();
      cachedTilesKey = '';
      scheduleRender('camera');
    },
  }, 'Reset View');

  const exportBtn = el('button', {
    class: 'pqv-btn',
    type: 'button',
    onClick: () => exportPNG(),
  }, 'Export PNG');

  const baseCanvas = el('canvas', { class: 'pqv-base-canvas' });
  const overlayCanvas = el('canvas', { class: 'pqv-overlay-canvas' });
  const stageEl = el('div', { class: 'pqv-stage', tabindex: '0', 'aria-label': `${title} interactive canvas` },
    baseCanvas,
    overlayCanvas,
    el('span', { class: 'pqv-hint' }, 'Drag to pan · Scroll/pinch to zoom')
  );

  const stagePanel = el('section', { class: 'pqv-stage-panel' },
    el('div', { class: 'pqv-toolbar' },
      el('div', { class: 'pqv-badge' }, badgeSig, badgeKind),
      el('div', { class: 'pqv-tool-btns' }, overlayBtn, resetBtn, exportBtn)
    ),
    stageEl
  );

  // ---- Order steppers + Preset chips ----
  const stepperUI = [0, 1, 2, 3].map((f) => {
    const valSpan = el('span', { class: 'pqv-step-val' }, String(featureOrder(state, f)));
    const minusBtn = el('button', {
      class: 'pqv-step-btn',
      type: 'button',
      'aria-label': `Decrease ${featureName(f)} order`,
      onClick: () => handleOrderStep(f, -1),
    }, '−');
    const plusBtn = el('button', {
      class: 'pqv-step-btn',
      type: 'button',
      'aria-label': `Increase ${featureName(f)} order`,
      onClick: () => handleOrderStep(f, 1),
    }, '+');
    const wrap = el('div', { class: 'pqv-stepper' },
      el('span', { class: 'pqv-stepper-label' }, featureName(f)),
      el('div', { class: 'pqv-stepper-row' }, minusBtn, valSpan, plusBtn)
    );
    return { f, wrap, valSpan, minusBtn, plusBtn };
  });

  const presetChips = PRESETS.map((sig) =>
    el('button', {
      class: 'pqv-chip',
      type: 'button',
      dataset: { sig },
      'aria-pressed': signatureOf(state) === sig ? 'true' : 'false',
      onClick: () => handlePreset(sig),
    }, sig)
  );

  const orderSection = el('section', { class: 'pqv-section' },
    el('div', { class: 'pqv-sec-head' },
      el('h2', { class: 'pqv-sec-title' }, 'Orbifold Orders (PQRS)')
    ),
    el('div', { class: 'pqv-steppers' }, ...stepperUI.map((s) => s.wrap)),
    el('div', { class: 'pqv-presets', role: 'group', 'aria-label': 'Presets' }, ...presetChips)
  );

  // ---- 3 Partition Cards ----
  const cardsContainer = el('div', { class: 'pqv-cards' });
  const cardSlots = CARD_KEYS.map((key, idx) => {
    const t1 = el('span', {}, '');
    const t2 = el('span', {}, '');
    const boundBadge = el('span', { class: 'pqv-bound-badge', hidden: true }, 'bound reached');
    const activeDot = el('span', { class: 'pqv-active-dot', title: 'Active cut' });

    const makeRow = (which) => {
      const input = el('input', {
        type: 'range',
        step: '0.001',
        min: which === 'tw' ? '-0.5' : '0.65',
        max: which === 'tw' ? '0.5' : '1.65',
      });
      const out = el('output', { class: 'pqv-sval' }, '');
      const row = el('label', { class: 'pqv-srow' },
        el('span', { class: 'pqv-slabel' }, which === 'L' ? 'Length' : 'Twist'),
        el('span', { class: 'pqv-swrap' }, input),
        out
      );
      const slotState = { which, input, out, held: false, range: [0, 1], value: 0, shownValue: 0 };

      input.addEventListener('pointerdown', () => {
        slotState.held = true;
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
    const article = el('article', {
      class: 'pqv-card',
      dataset: { key, part: String(idx + 1), active: 'false' },
    },
      el('div', { class: 'pqv-card-head' },
        el('span', { class: 'pqv-card-id' },
          el('i', { class: 'pqv-swatch', 'aria-hidden': 'true' }),
          t1,
          el('span', { class: 'pqv-sep' }, '|'),
          t2
        ),
        el('span', { class: 'pqv-card-status' }, boundBadge, activeDot)
      ),
      lenRow.input.closest('label'),
      twRow.input.closest('label')
    );

    const cardSlot = {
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
    return cardSlot;
  });

  const cardsSection = el('section', { class: 'pqv-section' },
    el('div', { class: 'pqv-sec-head' },
      el('h2', { class: 'pqv-sec-title' }, 'Partitions (Length & Twist)')
    ),
    cardsContainer
  );

  // ---- Artistic Controls Panel ----
  const artisticBindings = new Map();
  const artisticList = el('div', { class: 'pqv-art-list' });
  const hasMutableArtistic = artisticControls.some((c) => c.type !== 'button');

  function setArtisticValue(key, val, notify = true) {
    if (!(key in artistic)) return;
    artistic[key] = val;
    const binding = artisticBindings.get(key);
    if (binding) binding.sync(val);
    if (notify) {
      scheduleHash();
      scheduleRender('artistic');
    }
  }

  for (const ctrl of artisticControls) {
    if (ctrl.type === 'slider') {
      const fmt = ctrl.format || ((v) => {
        const s = Number(ctrl.step || 0.01);
        const dec = s >= 1 ? 0 : s >= 0.1 ? 1 : s >= 0.01 ? 2 : 3;
        return Number(v).toFixed(dec);
      });
      const valOut = el('span', { class: 'pqv-art-val' }, fmt(artistic[ctrl.key]));
      const input = el('input', {
        class: 'pqv-art-slider',
        type: 'range',
        min: ctrl.min ?? 0,
        max: ctrl.max ?? 1,
        step: ctrl.step ?? 0.01,
        value: artistic[ctrl.key],
      });
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        artistic[ctrl.key] = v;
        valOut.textContent = fmt(v);
        scheduleHash();
        scheduleRender('artistic');
      });
      artisticBindings.set(ctrl.key, {
        sync(v) {
          input.value = String(v);
          valOut.textContent = fmt(v);
        },
      });
      artisticList.appendChild(
        el('div', { class: 'pqv-art-row' },
          el('div', { class: 'pqv-art-head' }, el('span', {}, ctrl.label), valOut),
          input
        )
      );
    } else if (ctrl.type === 'select') {
      const sel = el('select', { class: 'pqv-art-select' });
      for (const opt of ctrl.options || []) {
        const val = typeof opt === 'object' ? opt.value : opt;
        const lbl = typeof opt === 'object' ? opt.label : opt;
        const o = el('option', { value: val }, String(lbl));
        if (String(val) === String(artistic[ctrl.key])) o.selected = true;
        sel.appendChild(o);
      }
      sel.addEventListener('change', () => {
        artistic[ctrl.key] = sel.value;
        scheduleHash();
        scheduleRender('artistic');
      });
      artisticBindings.set(ctrl.key, {
        sync(v) { sel.value = String(v); },
      });
      artisticList.appendChild(
        el('div', { class: 'pqv-art-row' },
          el('div', { class: 'pqv-art-head' }, el('span', {}, ctrl.label)),
          sel
        )
      );
    } else if (ctrl.type === 'segmented') {
      const btns = [];
      const segWrap = el('div', { class: 'pqv-art-seg', role: 'group', 'aria-label': ctrl.label });
      for (const opt of ctrl.options || []) {
        const val = typeof opt === 'object' ? opt.value : opt;
        const lbl = typeof opt === 'object' ? opt.label : opt;
        const b = el('button', {
          class: 'pqv-chip',
          type: 'button',
          'aria-pressed': String(val) === String(artistic[ctrl.key]) ? 'true' : 'false',
          onClick: () => setArtisticValue(ctrl.key, val, true),
        }, String(lbl));
        btns.push({ val, b });
        segWrap.appendChild(b);
      }
      artisticBindings.set(ctrl.key, {
        sync(v) {
          for (const item of btns) {
            item.b.setAttribute('aria-pressed', String(item.val) === String(v) ? 'true' : 'false');
          }
        },
      });
      artisticList.appendChild(
        el('div', { class: 'pqv-art-row' },
          el('div', { class: 'pqv-art-head' }, el('span', {}, ctrl.label)),
          segWrap
        )
      );
    } else if (ctrl.type === 'toggle') {
      const btn = el('button', {
        class: 'pqv-art-toggle',
        type: 'button',
        role: 'switch',
        'aria-checked': artistic[ctrl.key] ? 'true' : 'false',
        onClick: () => setArtisticValue(ctrl.key, !artistic[ctrl.key], true),
      },
        el('span', {}, ctrl.label),
        el('span', { class: 'pqv-switch', 'aria-hidden': 'true' })
      );
      artisticBindings.set(ctrl.key, {
        sync(v) { btn.setAttribute('aria-checked', v ? 'true' : 'false'); },
      });
      artisticList.appendChild(btn);
    } else if (ctrl.type === 'button') {
      const btn = el('button', {
        class: 'pqv-btn',
        type: 'button',
        onClick: () => {
          if (typeof ctrl.onClick === 'function') ctrl.onClick(getPublicContext('artistic'));
        },
      }, ctrl.label);
      artisticList.appendChild(btn);
    }
  }

  let artisticSection = null;
  if (artisticControls.length > 0) {
    const headBtns = [];
    if (allowRandomize && hasMutableArtistic) {
      headBtns.push(
        el('button', {
          class: 'pqv-chip',
          type: 'button',
          onClick: () => randomizeArtistic(),
        }, 'Randomize')
      );
    }
    const presetRow = artisticPresets && artisticPresets.length
      ? el('div', { class: 'pqv-presets' },
          ...artisticPresets.map((p) =>
            el('button', {
              class: 'pqv-chip',
              type: 'button',
              onClick: () => {
                for (const [k, v] of Object.entries(p.values || {})) {
                  if (k in artistic) artistic[k] = v;
                  const b = artisticBindings.get(k);
                  if (b) b.sync(v);
                }
                scheduleHash();
                scheduleRender('artistic');
              },
            }, p.label)
          )
        )
      : null;

    artisticSection = el('section', { class: 'pqv-section' },
      el('div', { class: 'pqv-sec-head' },
        el('h2', { class: 'pqv-sec-title' }, 'Artistic Parameters'),
        ...headBtns
      ),
      presetRow,
      artisticList
    );
  }

  const sidebar = el('aside', { class: 'pqv-sidebar' },
    orderSection,
    cardsSection,
    artisticSection
  );

  const workspace = el('div', { class: 'pqv-workspace' }, stagePanel, sidebar);
  const app = el('main', { class: 'pqv-app' }, topbar, header, workspace);
  root.appendChild(app);

  // ---- Renderer & Context Setup ----
  const renderer = useWebGL ? createOrbifoldWebGLRenderer(baseCanvas) : null;
  const baseCtx = useWebGL ? null : baseCanvas.getContext('2d');
  const overlayCtx = overlayCanvas.getContext('2d');

  function ensureTiles() {
    const k = kindOf(state);
    const invV = k === 'H' ? invH(camera.V) : inv(camera.V);
    const centerPt = apply(invV, [0, 0, 1]);
    const minDim = Math.max(1, Math.min(cssW, cssH));
    if (k === 'H') {
      const focus = hypToDisc(centerPt);
      const radiusPx = 0.46 * minDim;
      const rVis = Math.min(0.992, (Math.hypot(cssW, cssH) * 0.5) / Math.max(1, camera.zoom * radiusPx));
      const radius = Math.min(5.6, Math.max(2.6, 2 * Math.atanh(rVis) + 0.6));
      const key = `${state.k}|${state.perm.join('')}|${state.L.toFixed(4)}|${state.tw.toFixed(4)}|H|${focus[0].toFixed(2)},${focus[1].toFixed(2)}|${radius.toFixed(2)}`;
      if (key !== cachedTilesKey) {
        cachedTiles = getTiles(state, { focus, radius, max: 3500 });
        cachedTilesKey = key;
      }
    } else {
      const radiusPx = (0.46 * minDim) / 2.2;
      const halfDiag = (Math.hypot(cssW, cssH) * 0.5) / Math.max(1, camera.zoom * radiusPx);
      const radius = Math.min(35, Math.max(4, halfDiag + 1.5));
      const key = `${state.k}|${state.perm.join('')}|${state.L.toFixed(4)}|${state.tw.toFixed(4)}|E|${centerPt[0].toFixed(2)},${centerPt[1].toFixed(2)}|${radius.toFixed(2)}`;
      if (key !== cachedTilesKey) {
        cachedTiles = getTiles(state, { center: [centerPt[0], centerPt[1]], radius, max: 1200 });
        cachedTilesKey = key;
      }
    }
    return cachedTiles;
  }

  function screenMetrics() {
    const isH = kindOf(state) === 'H';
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

  function projectPoint(p) {
    return projectWorldPoint(p);
  }

  function projectGeodesic(a, b, M = null, steps = 16) {
    const isH = kindOf(state) === 'H';
    const pts = new Array(steps + 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = isH
        ? GH.mix(a, b, t)
        : [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 1];
      const q = M ? apply(M, p) : p;
      pts[i] = projectWorldPoint(q);
    }
    return pts;
  }

  function screenToWorld(sx, sy) {
    const { isH, cxPx, cyPx, scale } = screenMetrics();
    let px = (sx - cxPx) / scale;
    let py = -(sy - cyPx) / scale;
    if (isH) {
      const r = Math.hypot(px, py);
      if (r >= 0.998) {
        px = (px / r) * 0.998;
        py = (py / r) * 0.998;
      }
      const c = discToHyp([px, py]);
      return { worldPt: apply(invH(camera.V), c), discPt: [px, py] };
    }
    const c = [px, py, 1];
    return { worldPt: apply(inv(camera.V), c), discPt: [px, py] };
  }

  function getPublicContext(reason = 'manual') {
    const cards = getCards(state);
    const tiles = ensureTiles();
    return {
      reason,
      state,
      kind: kindOf(state),
      cards,
      artistic: { ...artistic },
      camera: { ...camera },
      renderer,
      canvas: baseCanvas,
      ctx: baseCtx,
      overlayCanvas,
      overlayCtx,
      width: cssW,
      height: cssH,
      dpr,
      tiles,
      projectPoint,
      projectWorldPoint,
      projectGeodesic,
      screenToWorld,
      triggerRender: (r = 'manual') => scheduleRender(r),
    };
  }

  // ---- Built-in Overlay: Flip-invariant 3-color Partition Seals + Cone Point Labels ----
  function drawBuiltInOverlay(ctx, renderCtx) {
    if (!showOverlay) return;
    const { tiles, kind } = renderCtx;
    const isH = kind === 'H';
    const { cxPx, cyPx, scale } = screenMetrics();
    const star = canonicalStar(solidOf(state));

    ctx.save();
    if (isH) {
      ctx.beginPath();
      ctx.arc(cxPx, cyPx, scale, 0, TAU);
      ctx.clip();
    }

    // Pick tile whose canonical base-face centroid projects closest to screen center
    let centerTileObj = tiles[0] || { M: I3 };
    let bestDist2 = Infinity;
    for (let ti = 0; ti < tiles.length; ti++) {
      const [sx, sy] = projectWorldPoint(apply(tiles[ti].M, star.centroid));
      const d2 = (sx - cxPx) * (sx - cxPx) + (sy - cyPx) * (sy - cyPx);
      if (d2 < bestDist2) {
        bestDist2 = d2;
        centerTileObj = tiles[ti];
      }
    }
    const centerTile = centerTileObj.M;

    // Draw 6 canonical edges (3-color partition seals) on nearby tiles, plus centerTile bold
    const maxSealTiles = Math.min(tiles.length, isH ? 36 : 24);
    const drawTileSeals = (M, alpha, width) => {
      for (const edge of star.edges) {
        ctx.strokeStyle = edge.color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        const pts = projectGeodesic(edge.pts[0], edge.pts[1], M, isH ? 14 : 2);
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.stroke();
      }
    };
    for (let ti = 0; ti < maxSealTiles; ti++) {
      if (tiles[ti] === centerTileObj) continue;
      drawTileSeals(tiles[ti].M, 0.35, 1.5);
    }
    drawTileSeals(centerTile, 0.92, 2.6);

    // Cone points in canonical feature order [P, Q, R, S] = [star.P[0], star.P[1], star.P[2], star.W[0]]
    const conePts = [star.P[0], star.P[1], star.P[2], star.W[0]];
    ctx.globalAlpha = 1;
    ctx.font = '700 12px ' + getComputedStyle(document.body).fontFamily;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Small cone dots on nearby tiles
    const maxDotTiles = Math.min(tiles.length, 48);
    ctx.fillStyle = '#1a1a1f';
    for (let ti = 0; ti < maxDotTiles; ti++) {
      if (tiles[ti] === centerTileObj) continue;
      const M = tiles[ti].M;
      for (let feat = 0; feat < 4; feat++) {
        const [sx, sy] = projectWorldPoint(apply(M, conePts[feat]));
        if (sx < -20 || sx > cssW + 20 || sy < -20 || sy > cssH + 20) continue;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.5, 0, TAU);
        ctx.fill();
      }
    }

    // Labeled badges on central tile
    for (let feat = 0; feat < 4; feat++) {
      const lbl = featureLabel(state, feat);
      const [sx, sy] = projectWorldPoint(apply(centerTile, conePts[feat]));
      if (sx < -30 || sx > cssW + 30 || sy < -30 || sy > cssH + 30) continue;

      ctx.beginPath();
      ctx.arc(sx, sy, 4.5, 0, TAU);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#1a1a1f';
      ctx.stroke();

      const tw = ctx.measureText(lbl).width + 10;
      const bx = sx + 10, by = sy - 14;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.strokeStyle = 'rgba(26, 26, 31, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx - tw * 0.5, by - 9, tw, 18, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1a1a1f';
      ctx.fillText(lbl, bx, by + 0.5);
    }

    ctx.restore();
  }

  // ---- Render Scheduling ----

  function performRender(reason) {
    syncCameraDerived();
    const renderCtx = getPublicContext(reason);

    if (reason === 'init' || reason === 'state' || reason === 'artistic') {
      if (onStateChange) onStateChange(renderCtx);
      if (onRender) onRender(renderCtx);
    } else {
      if (onRender) onRender(renderCtx);
      else if (onStateChange) onStateChange(renderCtx);
    }

    // Draw overlay canvas
    overlayCtx.save();
    overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    overlayCtx.clearRect(0, 0, cssW, cssH);
    if (onDrawOverlay) {
      onDrawOverlay({ ...renderCtx, ctx: overlayCtx });
    }
    drawBuiltInOverlay(overlayCtx, renderCtx);
    overlayCtx.restore();
  }

  function scheduleRender(reason = 'manual') {
    const priority = { init: 4, state: 3, artistic: 2, resize: 1, camera: 1, manual: 1 };
    if (!pendingReason || (priority[reason] || 0) > (priority[pendingReason] || 0)) {
      pendingReason = reason;
    }
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      const r = pendingReason || 'manual';
      pendingReason = null;
      performRender(r);
    });
  }

  // ---- UI Sync ----
  function refreshUI(boundCardKey = null) {
    const sig = signatureOf(state);
    const kind = kindOf(state);
    badgeSig.textContent = sig;
    badgeKind.textContent = kind === 'E' ? 'Euclidean 2222' : 'Hyperbolic';

    for (const s of stepperUI) {
      const ord = featureOrder(state, s.f);
      s.valSpan.textContent = String(ord);
      s.minusBtn.disabled = ord <= 2;
      s.plusBtn.disabled = ord >= 9;
    }
    for (const chip of presetChips) {
      chip.setAttribute('aria-pressed', chip.dataset.sig === sig ? 'true' : 'false');
    }

    const cards = getCards(state);
    cards.forEach((card, idx) => {
      const slot = cardSlots[idx];
      slot.active = card.active;
      slot.article.dataset.active = String(card.active);

      const p0 = card.pairs[0].slice().sort((a, b) => a - b);
      const p1 = card.pairs[1].slice().sort((a, b) => a - b);
      const leadFirst = p0.includes(0);
      const aPair = leadFirst ? p0 : p1;
      const bPair = leadFirst ? p1 : p0;
      slot.t1.textContent = aPair.map((f) => featureLabel(state, f)).join(' ');
      slot.t2.textContent = bPair.map((f) => featureLabel(state, f)).join(' ');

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
      syncSlider(slot.twRow, card.tw, card.twRange, twistText(card.tw));

      if (boundCardKey === card.key) {
        slot.boundBadge.hidden = false;
        clearTimeout(slot.boundTimer);
        slot.boundTimer = setTimeout(() => { slot.boundBadge.hidden = true; }, 1600);
      } else if (boundCardKey === null) {
        slot.boundBadge.hidden = true;
      }
    });
  }

  // ---- URL Hash Sync ----
  function writeHashNow() {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    let baseHash = toHash(state, {});
    const extra = [];
    for (const ctrl of artisticControls) {
      if (ctrl.type === 'button') continue;
      const v = artistic[ctrl.key];
      if (v !== artisticDefaults[ctrl.key]) {
        extra.push(`a_${encodeURIComponent(ctrl.key)}=${encodeURIComponent(ctrl.type === 'toggle' ? (v ? '1' : '0') : String(v))}`);
      }
    }
    if (extra.length) {
      baseHash += (baseHash.length > 1 ? '&' : '') + extra.join('&');
    }
    try {
      window.history.replaceState(null, '', baseHash);
    } catch (err) {}
  }
  function scheduleHash() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(writeHashNow, 120);
  }

  // ---- State Handlers ----
  function handleOrderStep(featIdx, delta) {
    const oldKind = kindOf(state);
    const next = stepOrder(state, featIdx, delta);
    if (next === state) return;
    state = next;
    if (kindOf(state) !== oldKind) resetView();
    cachedTilesKey = '';
    refreshUI(null);
    scheduleHash();
    scheduleRender('state');
  }

  function handlePreset(sig) {
    const oldKind = kindOf(state);
    state = createPQRSState(sig);
    if (kindOf(state) !== oldKind) resetView();
    cachedTilesKey = '';
    refreshUI(null);
    scheduleHash();
    scheduleRender('state');
  }

  function handleCardActivate(key) {
    const res = applyCardInput(state, key, {});
    if (res.changed) {
      applyStillness(res.invQ, res.state);
      state = res.state;
      cachedTilesKey = '';
      refreshUI(null);
      scheduleHash();
      scheduleRender('state');
    }
  }

  function handleCardInput(key, input) {
    const slot = cardSlots[CARD_KEYS.indexOf(key)];
    if (slot) {
      if ('L' in input && Math.abs(input.L - slot.lenRow.shownValue) < 1e-6) return;
      if ('tw' in input && Math.abs(input.tw - slot.twRow.shownValue) < 1e-6) return;
    }
    const res = applyCardInput(state, key, input);
    if (res.changed) {
      applyStillness(res.invQ, res.state);
    }
    state = res.state;
    cachedTilesKey = '';
    refreshUI(res.clamped ? key : null);
    scheduleHash();
    scheduleRender('state');
  }

  function randomizeArtistic() {
    for (const ctrl of artisticControls) {
      if (ctrl.type === 'button') continue;
      if (ctrl.type === 'slider') {
        const mn = ctrl.min ?? 0, mx = ctrl.max ?? 1, st = ctrl.step ?? 0.01;
        const steps = Math.max(1, Math.round((mx - mn) / st));
        const val = mn + Math.floor(Math.random() * (steps + 1)) * st;
        artistic[ctrl.key] = Number(clamp(val, mn, mx).toFixed(6));
      } else if ((ctrl.type === 'select' || ctrl.type === 'segmented') && ctrl.options?.length) {
        const pick = ctrl.options[Math.floor(Math.random() * ctrl.options.length)];
        artistic[ctrl.key] = typeof pick === 'object' ? pick.value : pick;
      } else if (ctrl.type === 'toggle') {
        artistic[ctrl.key] = Math.random() < 0.5;
      }
      const b = artisticBindings.get(ctrl.key);
      if (b) b.sync(artistic[ctrl.key]);
    }
    scheduleHash();
    scheduleRender('artistic');
  }

  // ---- PNG Export ----
  function exportPNG() {
    const w = baseCanvas.width || Math.round(cssW * dpr);
    const h = baseCanvas.height || Math.round(cssH * dpr);
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext('2d');
    const bg = getComputedStyle(document.body).backgroundColor || '#ffffff';
    tctx.fillStyle = bg;
    tctx.fillRect(0, 0, w, h);
    tctx.drawImage(baseCanvas, 0, 0, w, h);
    tctx.drawImage(overlayCanvas, 0, 0, w, h);
    const url = tmp.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${id || 'pqrs'}-${signatureOf(state)}.png`;
    a.click();
  }

  // ---- Pointer Pan / Pinch-Zoom / Wheel ----
  const pointers = new Map();
  let lastPinchDist = 0;
  let pointerMoved = false;
  let capturedByTool = false;

  const localXY = (e) => {
    const r = stageEl.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  stageEl.addEventListener('pointerdown', (e) => {
    stageEl.setPointerCapture(e.pointerId);
    const pt = localXY(e);
    pointers.set(e.pointerId, { x: pt[0], y: pt[1], sx: pt[0], sy: pt[1] });
    pointerMoved = false;
    capturedByTool = false;

    if (pointers.size === 1 && onCanvasPointer) {
      const { worldPt, discPt } = screenToWorld(pt[0], pt[1]);
      capturedByTool = !!onCanvasPointer({
        type: 'down', screenPt: pt, worldPt, discPt, shiftKey: e.shiftKey,
        state, artistic: { ...artistic }, triggerRender: (r) => scheduleRender(r),
      });
    }
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });

  stageEl.addEventListener('pointermove', (e) => {
    const rec = pointers.get(e.pointerId);
    if (!rec) return;
    const pt = localXY(e);
    const dxPx = pt[0] - rec.x;
    const dyPx = pt[1] - rec.y;
    if (Math.hypot(pt[0] - rec.sx, pt[1] - rec.sy) > 4) pointerMoved = true;

    if (pointers.size === 1 && capturedByTool && onCanvasPointer) {
      rec.x = pt[0]; rec.y = pt[1];
      const { worldPt, discPt } = screenToWorld(pt[0], pt[1]);
      onCanvasPointer({
        type: 'move', screenPt: pt, worldPt, discPt, shiftKey: e.shiftKey,
        state, artistic: { ...artistic }, triggerRender: (r) => scheduleRender(r),
      });
      return;
    }

    if (pointers.size === 1) {
      const { isH, cxPx, cyPx, scale } = screenMetrics();
      if (isH) {
        let x0 = (rec.x - cxPx) / scale, y0 = -(rec.y - cyPx) / scale;
        let x1 = (pt[0] - cxPx) / scale, y1 = -(pt[1] - cyPx) / scale;
        const r0 = Math.hypot(x0, y0);
        if (r0 > 0.94) { x0 *= 0.94 / r0; y0 *= 0.94 / r0; }
        const r1 = Math.hypot(x1, y1);
        if (r1 > 0.94) { x1 *= 0.94 / r1; y1 *= 0.94 / r1; }
        const T = GH.translate(discToHyp([x0, y0]), discToHyp([x1, y1]));
        camera.V = GH.fix(mul(T, camera.V), 1);
      } else {
        const wx = dxPx / scale, wy = -dyPx / scale;
        camera.V = mul([1, 0, wx, 0, 1, wy, 0, 0, 1], camera.V);
      }
      rec.x = pt[0]; rec.y = pt[1];
      scheduleRender('camera');
    } else if (pointers.size === 2) {
      rec.x = pt[0]; rec.y = pt[1];
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist > 1 && dist > 1) {
        camera.zoom = clamp(camera.zoom * (dist / lastPinchDist), 0.35, 12);
        scheduleRender('camera');
      }
      lastPinchDist = dist;
    }
  });

  const endPointer = (e) => {
    const rec = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = 0;
    if (rec && onCanvasPointer) {
      const pt = localXY(e);
      const { worldPt, discPt } = screenToWorld(pt[0], pt[1]);
      if (capturedByTool) {
        onCanvasPointer({
          type: 'up', screenPt: pt, worldPt, discPt, shiftKey: e.shiftKey,
          state, artistic: { ...artistic }, triggerRender: (r) => scheduleRender(r),
        });
      } else if (!pointerMoved) {
        onCanvasPointer({
          type: 'tap', screenPt: pt, worldPt, discPt, shiftKey: e.shiftKey,
          state, artistic: { ...artistic }, triggerRender: (r) => scheduleRender(r),
        });
      }
    }
    capturedByTool = false;
  };
  stageEl.addEventListener('pointerup', endPointer);
  stageEl.addEventListener('pointercancel', endPointer);

  stageEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0015);
    camera.zoom = clamp(camera.zoom * factor, 0.35, 12);
    scheduleRender('camera');
  }, { passive: false });

  stageEl.addEventListener('dblclick', () => {
    resetView();
    cachedTilesKey = '';
    scheduleRender('camera');
  });

  // ---- Resize Observer ----
  function handleResize() {
    const r = stageEl.getBoundingClientRect();
    cssW = Math.max(100, Math.round(r.width));
    cssH = Math.max(100, Math.round(r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);

    if (renderer) {
      renderer.resize(cssW, cssH, dpr);
    } else {
      baseCanvas.width = Math.round(cssW * dpr);
      baseCanvas.height = Math.round(cssH * dpr);
      if (baseCtx) baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    overlayCanvas.width = Math.round(cssW * dpr);
    overlayCanvas.height = Math.round(cssH * dpr);
    scheduleRender('resize');
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
  if (ro) ro.observe(stageEl);

  // ---- Animation Loop (optional onFrame) ----
  let animId = 0;
  let lastTs = 0;
  if (typeof onFrame === 'function') {
    const tick = (ts) => {
      animId = requestAnimationFrame(tick);
      if (typeof document !== 'undefined' && document.hidden) {
        lastTs = ts;
        return;
      }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      const ctx = getPublicContext('frame');
      onFrame({ ...ctx, dt, time: ts / 1000 });
      overlayCtx.save();
      overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      overlayCtx.clearRect(0, 0, cssW, cssH);
      if (onDrawOverlay) onDrawOverlay({ ...ctx, ctx: overlayCtx });
      drawBuiltInOverlay(overlayCtx, ctx);
      overlayCtx.restore();
    };
    animId = requestAnimationFrame(tick);
  }

  // Initial sync & render
  refreshUI(null);
  handleResize();
  performRender('init');

  return {
    getState: () => state,
    setState: (nextState) => {
      state = nextState;
      cachedTilesKey = '';
      refreshUI(null);
      scheduleHash();
      scheduleRender('state');
    },
    getArtistic: () => ({ ...artistic }),
    setArtistic: setArtisticValue,
    getCamera: () => ({ ...camera }),
    resetView: () => { resetView(); cachedTilesKey = ''; scheduleRender('camera'); },
    triggerRender: () => scheduleRender('manual'),
    renderer,
    destroy: () => {
      if (ro) ro.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
      if (animId) cancelAnimationFrame(animId);
      if (renderer) renderer.dispose();
    },
  };
}
