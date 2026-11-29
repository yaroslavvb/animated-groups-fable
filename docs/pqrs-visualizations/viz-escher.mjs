// viz-escher.mjs — Parametric Escher / Metric Voronoi & Voronoi-Delaunay Kites
// Continuous C^0 metric Voronoi cells around P, Q, R, S and their dual Kites,
// deformed with strictly odd orientation-independent chiral Fermi waves.

import {
  mountVisualizer,
} from './pqrs-shell.mjs';
import {
  GH, GE, kindOf, layout, featureOrder, hypToDisc, getTiles, apply,
} from './pqrs-engine.mjs';

const TAU = 2 * Math.PI;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

const PALETTES = {
  escher: {
    name: 'Escher Terracotta',
    dark: false,
    bg: '#f7f3e9',
    rim: '#8b8373',
    ink: '#221e1b',
    tiles: ['#d47452', '#4c868e', '#dfb057', '#71936f'],
    accents: ['#7a2b14', '#1b474f', '#734f0c', '#2c4a2b'],
  },
  delft: {
    name: 'Delft Porcelain',
    dark: false,
    bg: '#f5f8fc',
    rim: '#6f85a3',
    ink: '#162742',
    tiles: ['#2d639e', '#76a9d6', '#d8e4f2', '#47849c'],
    accents: ['#102c52', '#1d4d7c', '#3c618a', '#164559'],
  },
  kyoto: {
    name: 'Kyoto Woodblock',
    dark: false,
    bg: '#f4efe0',
    rim: '#7d735e',
    ink: '#1d1a16',
    tiles: ['#c24b3a', '#355c78', '#d3a24c', '#627d5f'],
    accents: ['#6a1b12', '#172e40', '#6d4c10', '#2b3f29'],
  },
  nordic: {
    name: 'Nordic Slate',
    dark: false,
    bg: '#eef2f5',
    rim: '#758291',
    ink: '#1e242c',
    tiles: ['#4f7887', '#d9934c', '#8e6f8c', '#82a17f'],
    accents: ['#243f4a', '#7c4712', '#4a3048', '#385235'],
  },
  obsidian: {
    name: 'Obsidian Gold',
    dark: true,
    bg: '#14161c',
    rim: '#747066',
    ink: '#ede7d7',
    tiles: ['#2a527a', '#b65a2e', '#ba8f34', '#2e7264'],
    accents: ['#8fc2f0', '#f7a579', '#f7d67e', '#7fd9c5'],
  },
};

const ARTISTIC_CONTROLS = [
  {
    type: 'segmented',
    key: 'tilingMode',
    label: 'Tiling Mode',
    default: 'voronoi',
    options: [
      { value: 'voronoi', label: 'Voronoi (P,Q,R,S)' },
      { value: 'tetra', label: 'Voronoi Kites' },
    ],
  },
  {
    type: 'slider',
    key: 'waveAmp',
    label: 'Wave Amplitude',
    min: 0,
    max: 1,
    step: 0.02,
    default: 0.58,
  },
  {
    type: 'slider',
    key: 'chiralSkew',
    label: 'Chiral S-Skew',
    min: -1,
    max: 1,
    step: 0.02,
    default: 0.46,
  },
  {
    type: 'segmented',
    key: 'harmonic',
    label: 'Harmonic Order',
    default: '1',
    options: [
      { value: '1', label: '1' },
      { value: '2', label: '2' },
      { value: '3', label: '3' },
      { value: '4', label: '4' },
    ],
  },
  {
    type: 'segmented',
    key: 'detail',
    label: 'Interior Detail',
    default: 'echo',
    options: [
      { value: 'clean', label: 'Clean' },
      { value: 'echo', label: 'Echo Rings' },
      { value: 'woodblock', label: 'Woodblock' },
    ],
  },
  {
    type: 'select',
    key: 'palette',
    label: 'Color Palette',
    default: 'escher',
    options: Object.entries(PALETTES).map(([value, p]) => ({ value, label: p.name })),
  },
];

const ARTISTIC_PRESETS = [
  {
    label: 'Classic Escher',
    values: { tilingMode: 'voronoi', waveAmp: 0.58, chiralSkew: 0.46, harmonic: '1', detail: 'echo', palette: 'escher' },
  },
  {
    label: 'Woodblock Swirl',
    values: { tilingMode: 'voronoi', waveAmp: 0.72, chiralSkew: -0.64, harmonic: '2', detail: 'woodblock', palette: 'kyoto' },
  },
  {
    label: 'Delft Kites',
    values: { tilingMode: 'tetra', waveAmp: 0.52, chiralSkew: 0.54, harmonic: '1', detail: 'echo', palette: 'delft' },
  },
  {
    label: 'Obsidian Lace',
    values: { tilingMode: 'voronoi', waveAmp: 0.68, chiralSkew: 0.78, harmonic: '3', detail: 'clean', palette: 'obsidian' },
  },
  {
    label: 'Pure Geodesic',
    values: { tilingMode: 'voronoi', waveAmp: 0.0, chiralSkew: 0.0, harmonic: '1', detail: 'clean', palette: 'nordic' },
  },
];

// Strictly odd (d(1-t) === -d(t)) chiral Fermi-normal deformation from A to B.
// Orientation-independent: reversing A <-> B negates both t -> 1-t and left-normal n -> -n,
// yielding the exact same geometric curve on both adjacent tiles with zero gaps or overlaps.
function sampleOddFermiEdge(kind, G, A, B, amp, artistic, steps) {
  const Len = G.dist(A, B);
  if (Len < 1e-9 || steps <= 1) return [A.slice(), B.slice()];

  const waveAmp = Number(artistic.waveAmp) || 0;
  const skew = Number(artistic.chiralSkew) || 0;
  const harm = clamp(Math.round(Number(artistic.harmonic) || 1), 1, 4);

  if (waveAmp < 1e-4 || amp < 1e-9) {
    const pts = new Array(steps + 1);
    for (let k = 0; k <= steps; k++) {
      pts[k] = k === 0 ? A.slice() : k === steps ? B.slice() : G.mix(A, B, k / steps);
    }
    return pts;
  }

  const F = G.frame(A, B);
  const pts = new Array(steps + 1);
  pts[0] = A.slice();
  pts[steps] = B.slice();

  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const d = amp * (Math.sin(TAU * harm * t) + 0.42 * skew * Math.sin(TAU * (harm + 1) * t)) * Math.sin(Math.PI * t);
    const s = t * Len;
    let local;
    if (kind === 'H') {
      const chd = Math.cosh(d);
      local = [chd * Math.sinh(s), Math.sinh(d), chd * Math.cosh(s)];
    } else {
      local = [s, d, 1];
    }
    pts[k] = G.norm(apply(F, local));
  }
  return pts;
}

function makeSubRings(G, center, boundary, scales) {
  return scales.map((sc) =>
    boundary.map((pt) => G.mix(center, pt, sc))
  );
}

// Sutherland-Hodgman clip of CCW polygon `poly` against `a * X + b * Y <= rhs`.
// Each vertex `v` stores `{ x, y, edge }`, where `v.edge` tags segment `v -> next`.
function clipHalfPlane(poly, a, b, rhs, edgeTag) {
  const n = poly.length;
  if (n < 3) return poly;
  const out = [];
  const evalFn = (v) => a * v.x + b * v.y - rhs;
  for (let i = 0; i < n; i++) {
    const A = poly[i];
    const B = poly[(i + 1) % n];
    const eA = evalFn(A);
    const eB = evalFn(B);
    const inA = eA <= 0;
    const inB = eB <= 0;
    if (inA && inB) {
      out.push({ x: A.x, y: A.y, edge: A.edge });
    } else if (inA && !inB) {
      out.push({ x: A.x, y: A.y, edge: A.edge });
      const den = eA - eB;
      const t = Math.abs(den) > 1e-15 ? clamp(eA / den, 0, 1) : 0.5;
      out.push({ x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y), edge: edgeTag });
    } else if (!inA && inB) {
      const den = eA - eB;
      const t = Math.abs(den) > 1e-15 ? clamp(eA / den, 0, 1) : 0.5;
      out.push({ x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y), edge: A.edge });
    }
  }
  return out;
}

/**
 * Computes the exact intrinsic metric Voronoi tessellation of the 4 cone-point orbits
 * (P=0, Q=1, R=2, S=3) directly from `layout(state)` and `getTiles(state)`.
 * Continuous (C^0) across tw=0, tw=+-0.5, Delaunay flips, and partition flips.
 */
export function buildMetricVoronoi(state) {
  const kind = kindOf(state);
  const isH = kind === 'H';
  const G = isH ? GH : GE;
  const lay = layout(state);
  const slotPts = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)];
  const C_home = [0, 1, 2, 3].map((f) => slotPts[state.perm.indexOf(f)]);
  const orders = [0, 1, 2, 3].map((f) => featureOrder(state, f));

  const cells = [0, 1, 2, 3].map((f) => {
    const c = C_home[f];
    const localTiles = getTiles(
      state,
      isH
        ? { focus: hypToDisc(c), radius: 4.6, max: 360 }
        : { center: [c[0], c[1]], radius: 5.5, max: 260 }
    );

    // Collect and sort distinct neighbor cone images around c
    const rawSites = [];
    for (let ti = 0; ti < localTiles.length; ti++) {
      const M = localTiles[ti].M;
      for (let gFeat = 0; gFeat < 4; gFeat++) {
        const pt = G.norm(apply(M, C_home[gFeat]));
        const dist = G.dist(c, pt);
        if (dist < 1e-6) continue;
        rawSites.push({ feat: gFeat, pt, dist });
      }
    }
    rawSites.sort((a, b) => a.dist - b.dist);

    const sites = [];
    for (let i = 0; i < rawSites.length; i++) {
      const cand = rawSites[i];
      let dup = false;
      for (let j = sites.length - 1; j >= 0; j--) {
        if (cand.dist - sites[j].dist > 1e-4) break;
        if (G.dist(cand.pt, sites[j].pt) < 1e-5) {
          dup = true;
          break;
        }
      }
      if (!dup) sites.push(cand);
    }

    // Center c at the origin
    let B = null;
    let invB = null;
    if (isH) {
      const cx = c[0], cy = c[1], cz = c[2];
      const k = 1 / (cz + 1);
      B = [
        1 + cx * cx * k, cx * cy * k, -cx,
        cx * cy * k, 1 + cy * cy * k, -cy,
        -cx, -cy, cz,
      ];
      invB = [
        1 + cx * cx * k, cx * cy * k, cx,
        cx * cy * k, 1 + cy * cy * k, cy,
        cx, cy, cz,
      ];
    }

    // Initialize bounding polygon in origin-centered local coords (Euclidean or Klein disc)
    let poly;
    if (isH) {
      poly = new Array(16);
      for (let m = 0; m < 16; m++) {
        const a = (m * TAU) / 16;
        poly[m] = { x: 0.999 * Math.cos(a), y: 0.999 * Math.sin(a), edge: null };
      }
    } else {
      poly = [
        { x: -10, y: -10, edge: null },
        { x: 10, y: -10, edge: null },
        { x: 10, y: 10, edge: null },
        { x: -10, y: 10, edge: null },
      ];
    }

    // Smooth C^inf n_f-fold Gaussian harmonic moment for interior motif orientation
    let reZ = 0;
    let imZ = 0;
    const ord = orders[f];

    for (let i = 0; i < sites.length; i++) {
      const q = sites[i];
      const qLoc = isH
        ? apply(B, q.pt)
        : [q.pt[0] - c[0], q.pt[1] - c[1], 1];

      const w = (1 + 0.23 * q.feat) * Math.exp(-1.4 * q.dist * q.dist);
      const ang = ord * Math.atan2(qLoc[1], qLoc[0]);
      reZ += w * Math.cos(ang);
      imZ += w * Math.sin(ang);

      let maxVertDist = 0;
      for (let vi = 0; vi < poly.length; vi++) {
        const r = Math.hypot(poly[vi].x, poly[vi].y);
        const vd = isH ? Math.atanh(Math.min(0.999999, r)) : r;
        if (vd > maxVertDist) maxVertDist = vd;
      }
      if (q.dist > 2 * maxVertDist + 1e-4) continue;

      const edgeTag = { feat: q.feat, pt: q.pt, halfDist: 0.5 * q.dist };
      if (isH) {
        poly = clipHalfPlane(poly, qLoc[0], qLoc[1], qLoc[2] - 1, edgeTag);
      } else {
        poly = clipHalfPlane(poly, qLoc[0], qLoc[1], 0.5 * (qLoc[0] * qLoc[0] + qLoc[1] * qLoc[1]), edgeTag);
      }
    }

    const theta0 = Math.hypot(reZ, imZ) > 1e-9 ? Math.atan2(imZ, reZ) / ord : 0;
    const refLocal = isH
      ? GH.polar(0.25, theta0)
      : [0.25 * Math.cos(theta0), 0.25 * Math.sin(theta0), 1];
    const refPt = isH
      ? GH.norm(apply(invB, refLocal))
      : [refLocal[0] + c[0], refLocal[1] + c[1], 1];

    // Lift clipped vertices back to pair-frame
    let lifted = poly.map((v) => {
      let pt;
      if (isH) {
        const zInv = 1 / Math.sqrt(Math.max(1e-12, 1 - v.x * v.x - v.y * v.y));
        pt = GH.norm(apply(invB, [v.x * zInv, v.y * zInv, zInv]));
      } else {
        pt = [v.x + c[0], v.y + c[1], 1];
      }
      return { pt, edge: v.edge };
    });

    // Prune zero-length consecutive edges (< 1e-7) while preserving surviving edge tags
    let pruned = true;
    while (pruned && lifted.length >= 3) {
      pruned = false;
      for (let i = 0; i < lifted.length; i++) {
        const next = (i + 1) % lifted.length;
        if (G.dist(lifted[i].pt, lifted[next].pt) < 1e-7) {
          lifted.splice(i, 1);
          pruned = true;
          break;
        }
      }
    }

    return {
      feat: f,
      order: ord,
      center: c,
      refPt,
      verts: lifted,
    };
  });

  return { kind, G, orders, C_home, cells };
}

const PAIR_COLOR = [
  [0, 0, 1, 2],
  [0, 1, 2, 1],
  [1, 2, 2, 3],
  [2, 1, 3, 3],
];

function pairDedupKey(a, b) {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return (lo * (7 - lo)) / 2 + hi; // 0..9
}

function buildEscherPrototype(state, artistic) {
  const vor = buildMetricVoronoi(state);
  const { kind, G, cells } = vor;
  const mode = artistic.tilingMode === 'tetra' ? 'tetra' : 'voronoi';

  if (mode === 'tetra') {
    // Voronoi-Delaunay Kites: continuous across tw=0 and Delaunay flips
    const sideSteps = 14;
    const waveAmp = Number(artistic.waveAmp) || 0;
    const tiles = [];

    for (let ci = 0; ci < cells.length; ci++) {
      const cellA = cells[ci];
      const fA = cellA.feat;
      const cA = cellA.center;
      const verts = cellA.verts;
      const n = verts.length;

      for (let i = 0; i < n; i++) {
        const v1 = verts[i].pt;
        const v2 = verts[(i + 1) % n].pt;
        const tag = verts[i].edge;
        if (!tag || G.dist(v1, v2) < 1e-6) continue;

        const fB = tag.feat;
        const cB = tag.pt;
        const corners = [cA, v1, cB, v2];
        const poly = [];
        for (let s = 0; s < 4; s++) {
          const p0 = corners[s];
          const p1 = corners[(s + 1) % 4];
          const amp = waveAmp * 0.16 * G.dist(p0, p1);
          const curve = sampleOddFermiEdge(kind, G, p0, p1, amp, artistic, sideSteps);
          for (let q = 0; q < curve.length - 1; q++) poly.push(curve[q]);
        }

        const center = G.mix(cA, cB, 0.5);
        const refPt = fA <= fB ? cA : cB;
        const colorIdx = PAIR_COLOR[fA][fB];
        const dedupKey = pairDedupKey(fA, fB);

        tiles.push({
          colorIdx,
          feat: colorIdx,
          dedupKey,
          order: 2,
          center,
          refPt,
          poly,
          echoRings: makeSubRings(G, center, poly, [0.74, 0.48, 0.24]),
        });
      }
    }

    const coneVerts = cells.map((cell) => ({
      feat: cell.feat,
      order: cell.order,
      pt: cell.center,
      ref: cell.refPt,
    }));

    return { kind, mode, tiles, coneVerts, deduplicate: true, bucketCount: 10 };
  }

  // ---- Metric Voronoi around P, Q, R, S ----
  const edgeSteps = 16;
  const waveAmp = Number(artistic.waveAmp) || 0;

  const tiles = cells.map((cell) => {
    const verts = cell.verts;
    const n = verts.length;
    const poly = [];

    for (let i = 0; i < n; i++) {
      const p0 = verts[i].pt;
      const p1 = verts[(i + 1) % n].pt;
      const ell = G.dist(p0, p1);
      if (ell < 1e-7) continue;
      const tag = verts[i].edge;
      const h_e = tag ? tag.halfDist : 0.5 * ell;
      const amp = waveAmp * Math.min(0.24 * ell, 0.34 * h_e);
      const steps = ell < 0.05 ? 4 : edgeSteps;
      const curve = sampleOddFermiEdge(kind, G, p0, p1, amp, artistic, steps);
      for (let q = 0; q < curve.length - 1; q++) poly.push(curve[q]);
    }

    return {
      colorIdx: cell.feat,
      feat: cell.feat,
      dedupKey: cell.feat,
      order: cell.order,
      center: cell.center,
      refPt: cell.refPt,
      poly,
      echoRings: makeSubRings(G, cell.center, poly, [0.76, 0.52, 0.28]),
    };
  });

  return { kind, mode, tiles, coneVerts: [], deduplicate: true, bucketCount: 4 };
}

function drawChiralEmblem(ctx, cx, cy, r, order, angle0, feat, color, strokeColor) {
  if (r < 3.5) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle0);

  // Chiral pinwheel vanes (order-fold rotational symmetry + distinct feature shape)
  ctx.beginPath();
  for (let i = 0; i < order; i++) {
    const a = (i * TAU) / order;
    const aMid = a + (0.45 * TAU) / order;
    const x1 = Math.cos(a) * r * 0.92;
    const y1 = Math.sin(a) * r * 0.92;
    const xm = Math.cos(aMid) * r * 0.44;
    const ym = Math.sin(aMid) * r * 0.44;
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(xm, ym, x1, y1);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.1, r * 0.2);
  ctx.lineCap = 'round';
  ctx.stroke();

  // Feature-coded center dot / ring so equal-order cone points (2222, 3333) are distinct
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.5, r * 0.28), 0, TAU);
  if (feat % 2 === 0) {
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.fillStyle = strokeColor;
    ctx.fill();
    ctx.lineWidth = Math.max(1, r * 0.14);
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  // Extra outer chiral tick for features 2 & 3
  if (feat >= 2 && r >= 5.5) {
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0, TAU * 0.55);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(0.8, r * 0.11);
    ctx.stroke();
  }
  ctx.restore();
}

function tracePolyPath(ctx, pts, stride = 1) {
  const n = pts.length;
  if (n < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = stride; i < n; i += stride) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}

let cachedKey = '';
let cachedProto = null;

function ensurePrototype(state, artistic) {
  const key = [
    state.k, state.perm.join(','), state.L.toFixed(6), state.tw.toFixed(6),
    artistic.tilingMode, Number(artistic.waveAmp).toFixed(3),
    Number(artistic.chiralSkew).toFixed(3), artistic.harmonic,
  ].join('|');
  if (key !== cachedKey || !cachedProto) {
    cachedProto = buildEscherPrototype(state, artistic);
    cachedKey = key;
  }
  return cachedProto;
}

if (typeof document !== 'undefined') {
  mountVisualizer({
    id: 'escher-tiles',
    title: 'Escher Tiles',
    subtitle: 'Continuous metric Voronoi & kite deformations with exact chiral interlocking',
    description: 'Strictly odd Fermi-normal chiral waves deform the intrinsic metric Voronoi cells around P, Q, R, S and their dual Voronoi-Delaunay kites continuously across the entire moduli space.',
    defaultOrders: [2, 2, 2, 2],
    artisticControls: ARTISTIC_CONTROLS,
    artisticPresets: ARTISTIC_PRESETS,
    useWebGL: false,
    showOverlayDefault: true,

    onStateChange({ state, artistic }) {
      ensurePrototype(state, artistic);
    },

    onRender({ state, artistic, camera, ctx, width, height, dpr, tiles, projectWorldPoint }) {
      if (!ctx) return;
      const proto = ensurePrototype(state, artistic);
      const pal = PALETTES[artistic.palette] || PALETTES.escher;
      const isH = proto.kind === 'H';
      const minDim = Math.max(1, Math.min(width, height));
      const radiusPx = isH ? 0.46 * minDim : (0.46 * minDim) / 2.2;
      const scale = camera.zoom * radiusPx;
      const cxPx = width * 0.5;
      const cyPx = height * 0.5;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, width, height);

      if (isH) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cxPx, cyPx, scale, 0, TAU);
        ctx.clip();
      }

      // Spatial deduplication for Voronoi cells and dual Kites
      const seenBuckets = proto.deduplicate
        ? Array.from({ length: proto.bucketCount }, () => new Map())
        : null;
      const isDuplicateCenter = (bucketIdx, sx, sy) => {
        const bucketMap = seenBuckets[bucketIdx];
        const cell = 3;
        const bx = Math.round(sx / cell);
        const by = Math.round(sy / cell);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const list = bucketMap.get(`${bx + dx},${by + dy}`);
            if (!list) continue;
            for (let i = 0; i < list.length; i += 2) {
              if (Math.hypot(sx - list[i], sy - list[i + 1]) < 0.9) return true;
            }
          }
        }
        const key = `${bx},${by}`;
        let list = bucketMap.get(key);
        if (!list) {
          list = [];
          bucketMap.set(key, list);
        }
        list.push(sx, sy);
        return false;
      };

      const margin = Math.max(120, Math.min(width, height) * 0.55);
      const detailMode = artistic.detail;
      const drawList = [];

      for (let ti = 0; ti < tiles.length; ti++) {
        const M = tiles[ti].M;
        for (let ci = 0; ci < proto.tiles.length; ci++) {
          const tileProto = proto.tiles[ci];
          const wCenter = apply(M, tileProto.center);
          const [scx, scy] = projectWorldPoint(wCenter);

          if (scx < -margin || scx > width + margin || scy < -margin || scy > height + margin) continue;
          if (proto.deduplicate && isDuplicateCenter(tileProto.dedupKey, scx, scy)) continue;

          const poly = tileProto.poly;
          const nPts = poly.length;
          if (nPts < 3) continue;

          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          const sampleStep = Math.max(1, Math.floor(nPts / 8));
          for (let i = 0; i < nPts; i += sampleStep) {
            const [px, py] = projectWorldPoint(apply(M, poly[i]));
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
          const approxSize = Math.max(maxX - minX, maxY - minY);
          if (approxSize < 0.7) continue;
          if (maxX < -40 || minX > width + 40 || maxY < -40 || minY > height + 40) continue;

          const stride = approxSize < 10 ? 4 : approxSize < 26 ? 2 : 1;
          const screenPoly = [];
          let bMinX = Infinity, bMaxX = -Infinity, bMinY = Infinity, bMaxY = -Infinity;
          for (let i = 0; i < nPts; i += stride) {
            const [px, py] = projectWorldPoint(apply(M, poly[i]));
            screenPoly.push([px, py]);
            if (px < bMinX) bMinX = px;
            if (px > bMaxX) bMaxX = px;
            if (py < bMinY) bMinY = py;
            if (py > bMaxY) bMaxY = py;
          }
          const [srx, sry] = projectWorldPoint(apply(M, tileProto.refPt));
          const tileSize = Math.max(bMaxX - bMinX, bMaxY - bMinY);

          drawList.push({
            tileProto,
            M,
            scx,
            scy,
            srx,
            sry,
            screenPoly,
            tileSize,
            bMinX,
            bMaxX,
            bMinY,
            bMaxY,
          });
        }
      }

      // Pass 1: Tile fills + interior details (Echo Rings / Woodblock)
      for (let i = 0; i < drawList.length; i++) {
        const item = drawList[i];
        const { tileProto, M, scx, scy, srx, sry, screenPoly, tileSize, bMinX, bMaxX, bMinY, bMaxY } = item;
        const fillCol = pal.tiles[tileProto.colorIdx % 4];
        const accCol = pal.accents[tileProto.colorIdx % 4];

        tracePolyPath(ctx, screenPoly, 1);
        ctx.fillStyle = fillCol;
        ctx.fill();

        if (detailMode === 'echo' && tileSize >= 14) {
          const ringStride = tileSize < 28 ? 3 : 2;
          ctx.save();
          ctx.strokeStyle = accCol;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (let ri = 0; ri < tileProto.echoRings.length; ri++) {
            const ring = tileProto.echoRings[ri];
            ctx.globalAlpha = 0.28 + ri * 0.1;
            ctx.lineWidth = clamp(tileSize * 0.012, 0.7, 1.5);
            ctx.beginPath();
            for (let k = 0; k < ring.length; k += ringStride) {
              const [px, py] = projectWorldPoint(apply(M, ring[k]));
              if (k === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
          }
          ctx.restore();
        } else if (detailMode === 'woodblock' && tileSize >= 12) {
          ctx.save();
          tracePolyPath(ctx, screenPoly, 1);
          ctx.clip();

          // Chiral woodblock hatching aligned to tile's own orientation + cone index
          const refAngle = Math.atan2(sry - scy, srx - scx);
          const hatchAngle = refAngle + tileProto.colorIdx * (Math.PI / 4) + 0.35;
          const cosA = Math.cos(hatchAngle);
          const sinA = Math.sin(hatchAngle);
          const cxBox = 0.5 * (bMinX + bMaxX);
          const cyBox = 0.5 * (bMinY + bMaxY);
          const halfDiag = 0.55 * Math.hypot(bMaxX - bMinX, bMaxY - bMinY);
          const spacing = clamp(tileSize * 0.065, 4.2, 8.5);

          ctx.strokeStyle = pal.ink;
          ctx.globalAlpha = pal.dark ? 0.22 : 0.19;
          ctx.lineWidth = clamp(spacing * 0.24, 0.85, 1.7);
          ctx.beginPath();
          for (let off = -halfDiag; off <= halfDiag; off += spacing) {
            const ox = cxBox - sinA * off;
            const oy = cyBox + cosA * off;
            ctx.moveTo(ox - cosA * halfDiag, oy - sinA * halfDiag);
            ctx.lineTo(ox + cosA * halfDiag, oy + sinA * halfDiag);
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      // Pass 2: Crisp interlocking tile outlines + chiral cone-point emblems
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (let i = 0; i < drawList.length; i++) {
        const item = drawList[i];
        const { tileProto, scx, scy, srx, sry, screenPoly, tileSize } = item;
        tracePolyPath(ctx, screenPoly, 1);
        ctx.strokeStyle = pal.ink;
        ctx.globalAlpha = tileSize < 8 ? 0.45 : 0.86;
        ctx.lineWidth = clamp(tileSize * 0.016, 0.55, 1.85);
        ctx.stroke();

        if (proto.mode === 'voronoi' && tileSize >= 18) {
          const refAngle = Math.atan2(sry - scy, srx - scx);
          const embR = clamp(tileSize * 0.085, 3.8, 12.5);
          const accCol = pal.accents[tileProto.colorIdx % 4];
          ctx.globalAlpha = 0.78;
          drawChiralEmblem(ctx, scx, scy, embR, tileProto.order, refAngle, tileProto.feat, accCol, pal.tiles[tileProto.colorIdx % 4]);
        }
      }

      // In Kites mode, draw distinct chiral cone emblems at cone vertices
      if (proto.mode === 'tetra' && proto.coneVerts.length) {
        const seenVerts = [new Map(), new Map(), new Map(), new Map()];
        for (let ti = 0; ti < Math.min(tiles.length, 320); ti++) {
          const M = tiles[ti].M;
          for (const cv of proto.coneVerts) {
            const [vx, vy] = projectWorldPoint(apply(M, cv.pt));
            if (vx < -20 || vx > width + 20 || vy < -20 || vy > height + 20) continue;
            const bMap = seenVerts[cv.feat];
            const bk = `${Math.round(vx / 4)},${Math.round(vy / 4)}`;
            const arr = bMap.get(bk);
            if (arr && arr.some(([ax, ay]) => Math.hypot(vx - ax, vy - ay) < 2)) continue;
            if (arr) arr.push([vx, vy]);
            else bMap.set(bk, [[vx, vy]]);

            const [rx, ry] = projectWorldPoint(apply(M, cv.ref));
            const ang = Math.atan2(ry - vy, rx - vx);
            const distPx = Math.hypot(rx - vx, ry - vy);
            const rEmb = clamp(distPx * 0.22, 3.5, 10.5);
            if (rEmb >= 3.5) {
              ctx.globalAlpha = 0.82;
              drawChiralEmblem(ctx, vx, vy, rEmb, cv.order, ang, cv.feat, pal.accents[cv.feat], pal.bg);
            }
          }
        }
      }

      ctx.globalAlpha = 1;
      if (isH) {
        ctx.restore();
        ctx.beginPath();
        ctx.arc(cxPx, cyPx, scale, 0, TAU);
        ctx.strokeStyle = pal.rim;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.restore();
    },
  });
}
