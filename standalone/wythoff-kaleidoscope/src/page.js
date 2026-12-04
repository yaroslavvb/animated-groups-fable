// page.js — Wythoff Kaleidoscope controller: unified WebGL2 stage, Triangle Pad, Tour, and URL state.
import '../../fenchel-nielsen/src/frame-clock.js';
import {
  applyMat3,
  canonicalPresets,
  clampWeights,
  conwayInfo,
  describeWythoff,
  detectPreset,
  geoDist,
  makeTriangle,
  mulMat3,
  normHPoint,
  orderLabel,
  parsePQR,
  pointToWeights,
  sigText,
  sigToken,
  solveSnubPoint,
  wythoffData,
} from './geom.js';
import { buildPolyhedron, buildSphericalGroup } from './poly3d.js';
import { createTilingRenderer } from './gl-tiling.js';
import { createSolidRenderer } from './gl-solid.js';
import { createTriPad } from './tri-pad.js';

// ---- Matrix helpers for S^2 rotations & H^2 zero-drift boosts ----

const ID3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function rotX(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, c, -s, 0, s, c];
}
function rotY(a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
}
function transpose3(M) {
  return [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
}
function ortho3(M) {
  // Gram-Schmidt re-orthonormalization of 3x3 rotation
  const x = [M[0], M[3], M[6]];
  const y = [M[1], M[4], M[7]];
  const lx = Math.hypot(...x) || 1;
  x[0] /= lx; x[1] /= lx; x[2] /= lx;
  const d = x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  y[0] -= d * x[0]; y[1] -= d * x[1]; y[2] -= d * x[2];
  const ly = Math.hypot(...y) || 1;
  y[0] /= ly; y[1] /= ly; y[2] /= ly;
  const z = [
    x[1] * y[2] - x[2] * y[1],
    x[2] * y[0] - x[0] * y[2],
    x[0] * y[1] - x[1] * y[0],
  ];
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}

function boostFromOriginH(I) {
  let g = Math.max(1, I[2]), bx = I[0], by = I[1];
  if (g > 25) {
    const scale = Math.sqrt((25 * 25 - 1) / Math.max(1e-12, bx * bx + by * by));
    bx *= scale; by *= scale; g = 25;
  }
  const k = 1 / (1 + g);
  return [
    1 + bx * bx * k, bx * by * k, bx,
    bx * by * k, 1 + by * by * k, by,
    bx, by, g,
  ];
}

function boostToOriginH(I) {
  return boostFromOriginH([-I[0], -I[1], I[2]]);
}

function discToHyperboloid(wx, wy) {
  let r = Math.hypot(wx, wy);
  if (r > 0.96) {
    wx *= 0.96 / r; wy *= 0.96 / r; r = 0.96;
  }
  const r2 = r * r;
  return [(2 * wx) / (1 - r2), (2 * wy) / (1 - r2), (1 + r2) / (1 - r2)];
}

// ---- DOM References ----

const $ = (id) => document.getElementById(id);
const canvas = $('gl');
const stage = $('stage');
const presetsBar = $('presets');
const customIn = $('custom-in');
const customPop = $('custom-pop');
const infKey = $('inf-key');
const aboutBtn = $('about-btn');
const aboutEl = $('about');
const infoBtn = $('info-btn');
const infoCard = $('info-card');
const themeBtn = $('theme');
const resetBtn = $('reset-view');
const badgeName = $('badge-name');
const badgeCfg = $('badge-cfg');
const badgeWythoff = $('badge-wythoff');
const badgeGeom = $('badge-geom');
const padSig = $('pad-sig');
const tourBtn = $('tour-btn');
const presetRow = $('preset-row');
const viewRow = $('view-row');
const viewSeg = $('view-seg');
const togSnub = $('tog-snub');
const togMirrors = $('tog-mirrors');
const togSnap = $('tog-snap');
const readoutLine = $('readout-line');

// ---- Theme ----

const THEME_KEY = 'wythoff-theme';
function applyTheme(theme) {
  if (theme === 'dark' || theme === 'light') {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch {}
  } else {
    delete document.documentElement.dataset.theme;
  }
  const darkNow = isDark();
  themeBtn.setAttribute('aria-pressed', String(darkNow));
}
function isDark() {
  const dt = document.documentElement.dataset.theme;
  if (dt === 'dark') return true;
  if (dt === 'light') return false;
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}
try {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') applyTheme(saved);
  else themeBtn.setAttribute('aria-pressed', String(isDark()));
} catch {}

// ---- WebGL2 Initialization ----

const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: false });
if (!gl) {
  badgeName.textContent = 'WebGL2 is required for this page';
}
const tilingGL = gl ? createTilingRenderer(gl) : null;
const solidGL = gl ? createSolidRenderer(gl) : null;

// ---- App State ----

const DEFAULT_CAM_S = ortho3(mulMat3(rotY(-0.34), rotX(0.28)));

const DEFAULT_TRI = makeTriangle([5, 3, 2]);
const state = {
  orders: [5, 3, 2],
  tri: DEFAULT_TRI,
  group: buildSphericalGroup(DEFAULT_TRI),
  snubW: solveSnubPoint(DEFAULT_TRI),
  w: [0.5, 0.5, 0],
  snub: false,
  mode: 'primal', // 'primal' | 'dual' | 'both'
  view: 'solid',  // S: 'solid'|'sphere'|'stereo', E: 'plane', H: 'disc'|'klein'|'uhp'
  mirrors: true,
  snap: true,
  tour: false,
  camS: DEFAULT_CAM_S.slice(),
  zoomS: 1.0,
  camE: [0, 0],
  zoomE: 1.45,
  camH: ID3.slice(),
  zoomH: 1.0,
  vel: { active: false, vx: 0, vy: 0 },
};

let cachedPoly = null;
let cachedPolyKey = '';
let cachedData = null;
let cachedDataKey = '';

function rebuildTriangle(orders, preserveWeights = false) {
  state.orders = orders.slice();
  state.tri = makeTriangle(orders);
  state.group = state.tri.geom === 'S' ? buildSphericalGroup(state.tri) : null;
  state.snubW = solveSnubPoint(state.tri);
  if (!preserveWeights) {
    if (state.snub) state.w = state.snubW.slice();
    else state.w = state.tri.geom === 'S' ? [0.5, 0.5, 0] : [1 / 3, 1 / 3, 1 / 3];
  } else {
    state.w = clampWeights(state.tri, state.w);
  }
  normalizeViewForGeom();
  cachedPolyKey = '';
  cachedDataKey = '';
}

function normalizeViewForGeom() {
  const g = state.tri.geom;
  if (g === 'S' && !['solid', 'sphere', 'stereo'].includes(state.view)) state.view = 'solid';
  if (g === 'E') state.view = 'plane';
  if (g === 'H' && !['disc', 'klein', 'uhp'].includes(state.view)) state.view = 'disc';
}

function currentData() {
  const k = `${state.orders.join(',')}:${state.w.map((x) => x.toFixed(6)).join(',')}:${state.snub ? 1 : 0}`;
  if (k !== cachedDataKey || !cachedData) {
    cachedData = wythoffData(state.tri, state.w, state.snub);
    cachedDataKey = k;
  }
  return cachedData;
}

function currentPoly() {
  if (state.tri.geom !== 'S') return null;
  const k = `${state.orders.join(',')}:${state.w.map((x) => x.toFixed(5)).join(',')}:${state.snub ? 1 : 0}`;
  if (k !== cachedPolyKey || !cachedPoly) {
    cachedPoly = buildPolyhedron(state.tri, state.group, state.w, state.snub);
    cachedPolyKey = k;
  }
  return cachedPoly;
}

// ---- Triangle Pad & UI Sync ----

const triPad = createTriPad($('tri-pad'), {
  onWeights(w) {
    stopTour();
    if (state.snub) state.snub = false;
    state.w = clampWeights(state.tri, w);
    syncAll();
  },
  onSelectPreset(pr) {
    stopTour();
    state.snub = false;
    state.w = pr.w.slice();
    syncAll();
  },
});

function rebuildViewSeg() {
  const g = state.tri.geom;
  if (g === 'E') {
    viewRow.hidden = true;
    return;
  }
  viewRow.hidden = false;
  const opts = g === 'S'
    ? [['solid', '3D Solid'], ['sphere', 'Sphere'], ['stereo', 'Plane']]
    : [['disc', 'Disc'], ['klein', 'Klein'], ['uhp', 'Half-plane']];
  viewSeg.textContent = '';
  for (const [id, label] of opts) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pill-btn';
    b.dataset.view = id;
    b.textContent = label;
    b.setAttribute('aria-pressed', String(state.view === id));
    b.addEventListener('click', () => {
      state.view = id;
      syncAll();
    });
    viewSeg.appendChild(b);
  }
}

function rebuildPresetRow() {
  const presets = canonicalPresets(state.orders);
  const curId = detectPreset(state.orders, state.w, state.snub);
  presetRow.textContent = '';
  for (const pr of presets) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pre-btn';
    b.textContent = pr.label;
    b.disabled = !pr.valid;
    b.setAttribute('aria-pressed', String(curId === pr.id));
    b.addEventListener('click', () => {
      if (!pr.valid) return;
      stopTour();
      state.snub = false;
      state.w = pr.w.slice();
      syncAll();
    });
    presetRow.appendChild(b);
  }
}

function updateReadouts() {
  const desc = describeWythoff(state.tri, state.w, state.snub, state.mode);
  const info = conwayInfo(state.orders, state.snub);
  const geomLabel = info.geom === 'S' ? 'Spherical' : info.geom === 'E' ? 'Euclidean' : 'Hyperbolic';
  badgeName.textContent = desc.name;
  badgeCfg.textContent = desc.vConfig;
  badgeWythoff.textContent = desc.wythoff;
  badgeGeom.textContent = geomLabel;
  padSig.textContent = sigText(state.orders, state.snub);

  const curSig = sigToken(state.orders);
  for (const chip of presetsBar.querySelectorAll('.chip')) {
    const parsed = parsePQR(chip.dataset.sig);
    chip.setAttribute('aria-pressed', String(parsed.orders && sigToken(parsed.orders) === curSig));
  }

  for (const b of document.querySelectorAll('#mode-seg .pill-btn')) {
    b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode));
  }
  togSnub.setAttribute('aria-pressed', String(state.snub));
  togMirrors.setAttribute('aria-pressed', String(state.mirrors));
  togSnap.setAttribute('aria-pressed', String(state.snap));
  tourBtn.setAttribute('aria-pressed', String(state.tour));
  tourBtn.innerHTML = state.tour
    ? '<span class="tour-ic" aria-hidden="true">⏸</span> Pause'
    : '<span class="tour-ic" aria-hidden="true">▶</span> Tour';

  rebuildViewSeg();
  rebuildPresetRow();
  triPad.update(state.tri, state.w, state.snub, state.snubW, state.snap);

  // Compact readout line + optional info card
  const poly = state.tri.geom === 'S' && state.view === 'solid' ? currentPoly() : null;
  if (poly) {
    const c = state.mode === 'dual' && poly.dual ? poly.dual.counts : poly.primal.counts;
    readoutLine.innerHTML = `<span><b>V</b> ${c.V} · <b>E</b> ${c.E} · <b>F</b> ${c.F}</span><span>Cost <b>$${info.mirrorCost.toFixed(3)}</b></span>`;
  } else {
    const chiText = Math.abs(info.chi) < 1e-9 ? '0' : info.chi.toFixed(4);
    readoutLine.innerHTML = `<span>χ = <b>${chiText}</b></span><span>Cost <b>$${info.cost.toFixed(3)}</b></span>`;
  }

  if (!infoCard.hidden) {
    const [p, q, r] = state.orders;
    const costBreakdown = state.snub
      ? `${info.terms.map((t) => `$${t.toFixed(3)}`).join(' + ')} = $${info.cost.toFixed(3)}`
      : `$1.000 (∗) + ${info.terms.map((t) => `$${t.toFixed(3)}`).join(' + ')} = $${info.cost.toFixed(3)}`;
    infoCard.innerHTML = `
      <div class="info-grid">
        <div><div class="info-k">Orbifold</div><div class="info-v">${sigText(state.orders, state.snub)} (${geomLabel})</div></div>
        <div><div class="info-k">Vertex Config</div><div class="info-v info-mono">${desc.vConfig}</div></div>
        <div><div class="info-k">Wythoff Symbol</div><div class="info-v info-mono">${desc.wythoff}</div></div>
        <div><div class="info-k">Conway Operator</div><div class="info-v">${desc.conwayOp || 'Free / deformed'}</div></div>
        <div><div class="info-k">Conway $2.00 Cost</div><div class="info-v info-mono">${costBreakdown}</div></div>
        <div><div class="info-k">Euler χ &amp; Area</div><div class="info-v info-mono">χ = ${info.chi.toFixed(4)} · Area = ${info.areaPi.toFixed(4)}π</div></div>
      </div>`;
  }
}

// ---- URL Hash Sync ----

let hashTimer = 0;
function encodeHash() {
  const q = new URLSearchParams();
  q.set('k', sigToken(state.orders));
  q.set('w', state.w.map((x) => Math.round(x * 1e4) / 1e4).join('_'));
  if (state.snub) q.set('snub', '1');
  if (state.mode !== 'primal') q.set('mode', state.mode);
  const defView = state.tri.geom === 'S' ? 'solid' : state.tri.geom === 'E' ? 'plane' : 'disc';
  if (state.view !== defView) q.set('view', state.view);
  if (!state.mirrors) q.set('mir', '0');
  return '#' + q.toString();
}

function scheduleHash() {
  clearTimeout(hashTimer);
  hashTimer = setTimeout(() => {
    const h = encodeHash();
    try { history.replaceState(null, '', h); } catch {}
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'ss-hash', hash: h }, '*');
      }
    } catch {}
  }, 180);
}

function loadFromHash(hashStr) {
  const q = new URLSearchParams(String(hashStr || '').replace(/^#/, ''));
  const k = q.get('k');
  if (k) {
    const parsed = parsePQR(k);
    if (parsed.orders) {
      state.orders = parsed.orders;
      state.tri = makeTriangle(parsed.orders);
      state.group = state.tri.geom === 'S' ? buildSphericalGroup(state.tri) : null;
      state.snubW = solveSnubPoint(state.tri);
    }
  }
  state.snub = q.get('snub') === '1';
  const wStr = q.get('w');
  if (wStr) {
    const parts = wStr.split('_').map(Number);
    if (parts.length === 3 && parts.every(Number.isFinite)) {
      state.w = clampWeights(state.tri, parts);
    }
  } else if (state.snub) {
    state.w = state.snubW.slice();
  }
  const m = q.get('mode');
  if (m === 'primal' || m === 'dual' || m === 'both') state.mode = m;
  const v = q.get('view');
  if (v) state.view = v;
  if (q.has('mir')) state.mirrors = q.get('mir') !== '0';
  normalizeViewForGeom();
}

// ---- Render Loop ----

let stageW = 600, stageH = 600;
let dirty = true;
function markDirty() { dirty = true; }

function syncCanvasSize() {
  const r = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(2, Math.round(r.width * dpr));
  const h = Math.max(2, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    markDirty();
  }
  stageW = r.width || 600;
  stageH = r.height || 600;
}

if (typeof ResizeObserver === 'function') {
  new ResizeObserver(() => syncCanvasSize()).observe(stage);
} else {
  window.addEventListener('resize', syncCanvasSize);
}

function drawFrame() {
  if (!gl) return;
  const w = canvas.width, h = canvas.height;
  const dark = isDark();
  if (state.tri.geom === 'S' && state.view === 'solid') {
    const poly = currentPoly();
    solidGL.draw({
      width: w,
      height: h,
      poly,
      mode: state.mode,
      dark,
      zoom: state.zoomS,
      viewMat: transpose3(state.camS),
      mirrors: state.mirrors,
    });
  } else {
    const data = currentData();
    const chart = state.tri.geom === 'S'
      ? (state.view === 'stereo' ? 2 : 1)
      : state.tri.geom === 'E'
        ? 0
        : (state.view === 'klein' ? 1 : state.view === 'uhp' ? 2 : 0);
    const zoom = state.tri.geom === 'S' ? (state.view === 'stereo' ? state.zoomS * 0.65 : state.zoomS * 0.92)
      : state.tri.geom === 'E' ? state.zoomE : state.zoomH;
    const cam3 = state.tri.geom === 'S' ? state.camS : state.tri.geom === 'H' ? state.camH : ID3;
    tilingGL.draw({
      width: w,
      height: h,
      tri: state.tri,
      data,
      snub: state.snub,
      mode: state.mode,
      chart,
      mirrors: state.mirrors,
      dark,
      zoom,
      camE: state.camE,
      cam3,
    });
  }
  dirty = false;
}

// ---- Tour Animation ----

let tourWaypoints = [];
let tourStep = 0;
let tourT = 0;
let lastFrameTime = 0;

function buildTourWaypoints() {
  const prs = canonicalPresets(state.orders);
  const validPts = prs.filter((p) => p.valid).map((p) => ({ w: p.w, snub: false }));
  // Order: V0 -> M2 -> I -> M1 -> V1 -> M0 -> V2 -> Snub
  const order = ['V0', 'M2', 'I', 'M1', 'V1', 'M0', 'V2'];
  const seq = [];
  for (const id of order) {
    const found = prs.find((p) => p.id === id && p.valid);
    if (found) seq.push({ w: found.w, snub: false });
  }
  seq.push({ w: state.snubW, snub: true });
  return seq.length ? seq : validPts;
}

function stopTour() {
  if (!state.tour) return;
  state.tour = false;
  updateReadouts();
}

function startTour() {
  tourWaypoints = buildTourWaypoints();
  tourStep = 0;
  tourT = 0;
  state.tour = true;
  updateReadouts();
}

function tick(now) {
  const dt = lastFrameTime ? Math.min(0.05, (now - lastFrameTime) / 1000) : 0.016;
  lastFrameTime = now;

  // Tour animation
  if (state.tour && tourWaypoints.length >= 2) {
    tourT += dt / 1.5; // 1.5s per leg
    if (tourT >= 1) {
      tourT -= 1;
      tourStep = (tourStep + 1) % tourWaypoints.length;
    }
    const a = tourWaypoints[tourStep];
    const b = tourWaypoints[(tourStep + 1) % tourWaypoints.length];
    // Hold briefly at each vertex before gliding
    const ease = tourT < 0.25 ? 0 : (1 - Math.cos(Math.PI * ((tourT - 0.25) / 0.75))) * 0.5;
    state.snub = (ease > 0.85 ? b.snub : ease < 0.15 ? a.snub : false);
    state.w = clampWeights(state.tri, [
      a.w[0] + (b.w[0] - a.w[0]) * ease,
      a.w[1] + (b.w[1] - a.w[1]) * ease,
      a.w[2] + (b.w[2] - a.w[2]) * ease,
    ]);
    updateReadouts();
    markDirty();
  }

  // Camera inertia
  if (state.vel.active) {
    const decay = Math.exp(-5.5 * dt);
    const vx = state.vel.vx * dt, vy = state.vel.vy * dt;
    if (Math.hypot(state.vel.vx, state.vel.vy) < 4) {
      state.vel.active = false;
      scheduleHash();
    } else {
      applyPanDelta(vx, vy);
      state.vel.vx *= decay;
      state.vel.vy *= decay;
      markDirty();
    }
  }

  if (dirty) drawFrame();
  requestAnimationFrame(tick);
}

// ---- Canvas Unprojection & Camera Motion ----

function clientToNorm(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  const minCss = Math.max(1, Math.min(r.width, r.height));
  return [
    ((clientX - r.left) - 0.5 * r.width) / (0.5 * minCss),
    (0.5 * r.height - (clientY - r.top)) / (0.5 * minCss),
  ];
}

function unprojectCanvas(p) {
  if (state.tri.geom === 'S') {
    if (state.view === 'solid') return null;
    const zoom = state.view === 'stereo' ? state.zoomS * 0.65 : state.zoomS * 0.92;
    const qx = p[0] / zoom, qy = p[1] / zoom, r2 = qx * qx + qy * qy;
    if (state.view === 'sphere') {
      if (r2 > 0.999) return null;
      return applyMat3(state.camS, [qx, qy, Math.sqrt(1 - r2)]);
    }
    return applyMat3(state.camS, [(2 * qx) / (1 + r2), (2 * qy) / (1 + r2), (1 - r2) / (1 + r2)]);
  }
  if (state.tri.geom === 'E') {
    return [state.camE[0] + p[0] / state.zoomE, state.camE[1] + p[1] / state.zoomE, 1];
  }
  // H^2
  if (state.view === 'disc') {
    const wx = p[0] / 0.94, wy = p[1] / 0.94;
    if (wx * wx + wy * wy >= 0.995) return null;
    return normHPoint(applyMat3(state.camH, discToHyperboloid(wx, wy)));
  }
  if (state.view === 'klein') {
    const kx = p[0] / 0.94, ky = p[1] / 0.94, r2 = kx * kx + ky * ky;
    if (r2 >= 0.995) return null;
    const s = 1 / Math.sqrt(1 - r2);
    return normHPoint(applyMat3(state.camH, [kx * s, ky * s, s]));
  }
  // UHP
  const zx = p[0] / (0.94 * state.zoomH), zy = p[1] / (0.94 * state.zoomH) + 1;
  if (zy <= 1e-3) return null;
  const ax = zx, ay = zy - 1, bx = zx, by = zy + 1, bb = bx * bx + by * by;
  const wx = (ax * bx + ay * by) / bb, wy = (ay * bx - ax * by) / bb;
  if (wx * wx + wy * wy >= 0.995) return null;
  return normHPoint(applyMat3(state.camH, discToHyperboloid(wx, wy)));
}

function unprojectToDiscH(p) {
  if (state.view === 'disc') return [p[0] / 0.94, p[1] / 0.94];
  if (state.view === 'klein') {
    const kx = p[0] / 0.94, ky = p[1] / 0.94;
    const r2 = Math.min(0.95, kx * kx + ky * ky);
    const f = 1 / (1 + Math.sqrt(1 - r2));
    return [kx * f, ky * f];
  }
  const zx = p[0] / (0.94 * state.zoomH), zy = Math.max(0.05, p[1] / (0.94 * state.zoomH) + 1);
  const ax = zx, ay = zy - 1, bx = zx, by = zy + 1, bb = bx * bx + by * by;
  return [(ax * bx + ay * by) / bb, (ay * bx - ax * by) / bb];
}

function applyPanDelta(dx, dy, pPrev, pCurr) {
  const minCss = Math.max(1, Math.min(stageW, stageH));
  if (state.tri.geom === 'S') {
    const ax = (dx * 2.4) / minCss;
    const ay = (dy * 2.4) / minCss;
    state.camS = ortho3(mulMat3(state.camS, mulMat3(rotY(-ax), rotX(-ay))));
    return;
  }
  if (state.tri.geom === 'E') {
    state.camE[0] -= (dx * 2) / (state.zoomE * minCss);
    state.camE[1] += (dy * 2) / (state.zoomE * minCss);
    return;
  }
  // H^2 zero-drift home-boost pan
  const dA = pPrev ? unprojectToDiscH(pPrev) : [0, 0];
  const dB = pCurr ? unprojectToDiscH(pCurr) : unprojectToDiscH([(dx * 2) / minCss, (-dy * 2) / minCss]);
  const Ha = discToHyperboloid(dA[0], dA[1]);
  const Hb = discToHyperboloid(dB[0], dB[1]);
  const step = mulMat3(state.camH, mulMat3(boostFromOriginH(Ha), boostToOriginH(Hb)));
  const Inew = normHPoint(applyMat3(step, [0, 0, 1]));
  state.camH = boostFromOriginH(Inew);
}

// Pointer events on main canvas
let activePtr = null;
let dragMode = 'cam';
let prevPt = null;
let prevP = null;
let prevTime = 0;

canvas.addEventListener('pointerdown', (e) => {
  if (activePtr !== null) return;
  activePtr = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  state.vel.active = false;
  prevPt = [e.clientX, e.clientY];
  prevP = clientToNorm(e.clientX, e.clientY);
  prevTime = performance.now();
  dragMode = 'cam';

  if (state.mirrors && state.view !== 'solid') {
    const X0 = unprojectCanvas(prevP);
    if (X0) {
      const data = currentData();
      const zoom = state.tri.geom === 'S' ? state.zoomS : state.tri.geom === 'E' ? state.zoomE : state.zoomH;
      const d = geoDist(state.tri.geom, X0, data.G);
      const hitThresh = state.tri.geom === 'E' ? 0.08 / zoom : 0.14 / Math.max(0.5, zoom);
      if (d < hitThresh) {
        dragMode = 'G';
        stopTour();
      }
    }
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== activePtr) return;
  const now = performance.now();
  const currP = clientToNorm(e.clientX, e.clientY);
  if (dragMode === 'G') {
    const X0 = unprojectCanvas(currP);
    if (X0) {
      if (state.snub) state.snub = false;
      let w = pointToWeights(state.tri, X0);
      if (state.snap) {
        for (const pr of canonicalPresets(state.orders)) {
          if (!pr.valid) continue;
          if (Math.hypot(w[0] - pr.w[0], w[1] - pr.w[1], w[2] - pr.w[2]) < 0.045) {
            w = pr.w.slice();
            break;
          }
        }
      }
      state.w = w;
      updateReadouts();
      markDirty();
    }
  } else {
    const dx = e.clientX - prevPt[0];
    const dy = e.clientY - prevPt[1];
    applyPanDelta(dx, dy, prevP, currP);
    const dt = Math.max(0.004, (now - prevTime) / 1000);
    if (state.tri.geom !== 'H') {
      state.vel.vx = dx / dt;
      state.vel.vy = dy / dt;
    } else {
      // Smooth H^2 coast velocity scaled down so boost stays gentle
      state.vel.vx = (dx / dt) * 0.45;
      state.vel.vy = (dy / dt) * 0.45;
    }
    markDirty();
  }
  prevPt = [e.clientX, e.clientY];
  prevP = currP;
  prevTime = now;
});

function endPointer(e) {
  if (e.pointerId !== activePtr) return;
  activePtr = null;
  try { canvas.releasePointerCapture(e.pointerId); } catch {}
  if (dragMode === 'cam' && performance.now() - prevTime < 75 && Math.hypot(state.vel.vx, state.vel.vy) > 35) {
    state.vel.active = true;
  } else {
    state.vel.active = false;
    scheduleHash();
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.ctrlKey || state.tri.geom === 'S' || state.tri.geom === 'E' || state.view === 'uhp') {
    const factor = Math.exp(-e.deltaY * 0.0025);
    if (state.tri.geom === 'S') state.zoomS = Math.max(0.45, Math.min(4.5, state.zoomS * factor));
    else if (state.tri.geom === 'E') state.zoomE = Math.max(0.35, Math.min(8.0, state.zoomE * factor));
    else state.zoomH = Math.max(0.45, Math.min(4.5, state.zoomH * factor));
  } else {
    // Trackpad two-finger swipe pans H^2 Disc / Klein cleanly
    applyPanDelta(-e.deltaX, -e.deltaY);
  }
  markDirty();
  scheduleHash();
}, { passive: false });

// ---- UI Controls ----

function syncAll() {
  updateReadouts();
  markDirty();
  scheduleHash();
}

presetsBar.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const parsed = parsePQR(chip.dataset.sig);
  if (!parsed.orders) return;
  stopTour();
  customPop.hidden = true;
  customIn.value = '';
  state.snub = false;
  rebuildTriangle(parsed.orders, false);
  syncAll();
});

customIn.addEventListener('input', () => {
  const val = customIn.value.trim();
  if (!val) { customPop.hidden = true; return; }
  const parsed = parsePQR(val);
  if (parsed.error) {
    customPop.textContent = parsed.error;
    customPop.hidden = false;
    return;
  }
  customPop.hidden = true;
  stopTour();
  state.snub = parsed.snubHint;
  rebuildTriangle(parsed.orders, false);
  syncAll();
});

infKey.addEventListener('click', () => {
  customIn.value += '∞';
  customIn.dispatchEvent(new Event('input'));
  customIn.focus();
});

$('mode-seg').addEventListener('click', (e) => {
  const btn = e.target.closest('.pill-btn');
  if (!btn) return;
  state.mode = btn.dataset.mode;
  syncAll();
});

togSnub.addEventListener('click', () => {
  stopTour();
  state.snub = !state.snub;
  if (state.snub) state.w = state.snubW.slice();
  syncAll();
});

togMirrors.addEventListener('click', () => {
  state.mirrors = !state.mirrors;
  syncAll();
});

togSnap.addEventListener('click', () => {
  state.snap = !state.snap;
  updateReadouts();
});

tourBtn.addEventListener('click', () => {
  if (state.tour) stopTour();
  else startTour();
});

resetBtn.addEventListener('click', () => {
  state.vel.active = false;
  state.camS = DEFAULT_CAM_S.slice();
  state.zoomS = 1.0;
  state.camE = [0, 0];
  state.zoomE = 1.45;
  state.camH = ID3.slice();
  state.zoomH = 1.0;
  markDirty();
  scheduleHash();
});

aboutBtn.addEventListener('click', () => {
  const open = aboutEl.hidden;
  aboutEl.hidden = !open;
  aboutBtn.setAttribute('aria-expanded', String(open));
});

infoBtn.addEventListener('click', () => {
  const open = infoCard.hidden;
  infoCard.hidden = !open;
  infoBtn.setAttribute('aria-expanded', String(open));
  updateReadouts();
});

themeBtn.addEventListener('click', () => {
  applyTheme(isDark() ? 'light' : 'dark');
  markDirty();
});

// ---- Test & Inspection Hook ----

window.__wythoff = {
  state: () => ({
    orders: state.orders.slice(),
    geom: state.tri.geom,
    w: state.w.slice(),
    snub: state.snub,
    mode: state.mode,
    view: state.view,
    mirrors: state.mirrors,
    tour: state.tour,
    info: describeWythoff(state.tri, state.w, state.snub, state.mode),
    counts: state.tri.geom === 'S' ? currentPoly().primal.counts : null,
  }),
  setSig(sig) {
    const p = parsePQR(sig);
    if (p.error) throw new Error(p.error);
    stopTour();
    state.snub = p.snubHint;
    rebuildTriangle(p.orders, false);
    syncAll();
    drawFrame();
  },
  setPreset(id) {
    stopTour();
    if (id === 'snub') {
      state.snub = true;
      state.w = state.snubW.slice();
    } else {
      const pr = canonicalPresets(state.orders).find((x) => x.id === id && x.valid);
      if (!pr) throw new Error('invalid preset ' + id);
      state.snub = false;
      state.w = pr.w.slice();
    }
    syncAll();
    drawFrame();
  },
  setWeights(w) {
    stopTour();
    state.snub = false;
    state.w = clampWeights(state.tri, w);
    syncAll();
    drawFrame();
  },
  setMode(mode) { state.mode = mode; syncAll(); drawFrame(); },
  setView(view) { state.view = view; normalizeViewForGeom(); syncAll(); drawFrame(); },
  setMirrors(m) { state.mirrors = !!m; syncAll(); drawFrame(); },
  setDark(d) { applyTheme(d ? 'dark' : 'light'); drawFrame(); },
  setTour(t) { if (t) startTour(); else stopTour(); },
};

// ---- Boot ----

loadFromHash(window.location.hash);
window.addEventListener('hashchange', () => {
  loadFromHash(window.location.hash);
  syncAll();
});
window.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'ss-hash' && typeof e.data.hash === 'string') {
    loadFromHash(e.data.hash);
    syncAll();
  }
});

syncCanvasSize();
updateReadouts();
markDirty();
drawFrame();
requestAnimationFrame(tick);
