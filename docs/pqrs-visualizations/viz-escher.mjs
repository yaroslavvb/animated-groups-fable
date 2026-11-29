// viz-escher.mjs — Parametric Escher / Voronoi & Tetrahedral Edge Deformations
// Lifts exact orientation-reversing Fermi-normal deformed edges across getTiles(state).

import {
  mountVisualizer,
} from './pqrs-shell.mjs';
import {
  GH, GE, solidOf, canonicalFaces, canonicalStar, apply,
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
      { value: 'tetra', label: 'Tetrahedron Faces' },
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
    label: 'Delft Tetra',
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

// Canonical Fermi-normal edge deformation from A to B in G.
// Both adjacent tiles compute this in the SAME canonical A->B frame;
// the reversed tile simply emits these exact points in reverse order.
function sampleFermiEdge(kind, G, A, B, maxSafeAmp, artistic, steps) {
  const Len = G.dist(A, B);
  if (Len < 1e-9 || steps <= 1) return [A.slice(), B.slice()];

  const waveAmp = Number(artistic.waveAmp) || 0;
  const skew = Number(artistic.chiralSkew) || 0;
  const harm = clamp(Math.round(Number(artistic.harmonic) || 1), 1, 4);

  if (waveAmp < 1e-4) {
    const pts = new Array(steps + 1);
    for (let k = 0; k <= steps; k++) {
      pts[k] = k === 0 ? A.slice() : k === steps ? B.slice() : G.mix(A, B, k / steps);
    }
    return pts;
  }

  const F = G.frame(A, B);
  const amp = waveAmp * Math.min(maxSafeAmp, 0.24 * Len);
  const skewMag = Math.min(1, waveAmp * 2.5) * skew;
  const pts = new Array(steps + 1);
  pts[0] = A.slice();
  pts[steps] = B.slice();

  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const env = Math.sin(Math.PI * t);
    const wave = Math.sin(2 * harm * Math.PI * t) + 0.48 * skewMag * Math.sin((2 * harm - 1) * Math.PI * t);
    const d = amp * env * wave;
    const s = Len * (t + 0.13 * skewMag * env * Math.sin(2 * harm * Math.PI * t));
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

function appendEdgePoints(out, pts, reverse) {
  const n = pts.length;
  if (!reverse) {
    for (let i = 0; i < n - 1; i++) out.push(pts[i]);
  } else {
    for (let i = n - 1; i > 0; i--) out.push(pts[i]);
  }
}

function makeSubRings(G, center, boundary, scales) {
  return scales.map((sc) =>
    boundary.map((pt) => G.mix(center, pt, sc))
  );
}

function buildEscherPrototype(state, artistic) {
  const sol = solidOf(state);
  const star = canonicalStar(sol);
  const kind = star.kind;
  const G = kind === 'H' ? GH : GE;
  const orders = star.orders;
  const mode = artistic.tilingMode === 'tetra' ? 'tetra' : 'voronoi';

  if (mode === 'tetra') {
    const fc = canonicalFaces(sol);
    const edgeSteps = 20;
    // Compute minimum altitude / clearance to cap wave amplitude cleanly
    let minEdgeLen = Infinity;
    for (let u = 0; u < 4; u++) {
      for (let v = u + 1; v < 4; v++) {
        minEdgeLen = Math.min(minEdgeLen, sol.dist[u][v]);
      }
    }
    const maxSafeAmp = 0.22 * minEdgeLen;

    const tiles = fc.map((f, fi) => {
      const poly = [];
      for (let s = 0; s < 3; s++) {
        const a = s;
        const b = (s + 1) % 3;
        const fa = f.f[a];
        const fb = f.f[b];
        const P_lo = fa < fb ? f.P[a] : f.P[b];
        const P_hi = fa < fb ? f.P[b] : f.P[a];
        const curve = sampleFermiEdge(kind, G, P_lo, P_hi, maxSafeAmp, artistic, edgeSteps);
        appendEdgePoints(poly, curve, fa > fb);
      }
      const centroid = G.norm([
        f.P[0][0] + f.P[1][0] + f.P[2][0],
        f.P[0][1] + f.P[1][1] + f.P[2][1],
        f.P[0][2] + f.P[1][2] + f.P[2][2],
      ]);
      const refDir = G.mix(centroid, f.P[0], 0.35);
      let radius = 0;
      for (const p of f.P) radius = Math.max(radius, G.dist(centroid, p));
      return {
        colorIdx: fi,
        feat: fi,
        order: 3,
        center: centroid,
        refPt: refDir,
        radius,
        poly,
        echoRings: makeSubRings(G, centroid, poly, [0.74, 0.48, 0.24]),
        corners: f.P.map((p, ci) => ({ pt: p, feat: f.f[ci], order: orders[f.f[ci]] })),
      };
    });

    // Unique cone point representatives for badges in tetra mode (canonical 0,1,2,3)
    const coneVerts = [
      { feat: 0, order: orders[0], pt: star.P[0], ref: star.P[1] },
      { feat: 1, order: orders[1], pt: star.P[1], ref: star.P[2] },
      { feat: 2, order: orders[2], pt: star.P[2], ref: star.P[0] },
      { feat: 3, order: orders[3], pt: star.W[0], ref: star.P[0] },
    ];

    return { kind, mode, tiles, coneVerts, deduplicate: false };
  }

  // ---- Voronoi around P, Q, R, S (canonical flip-invariant star) ----
  const base = star.faces[0]; // opp=3, features {0,1,2} rotated so f[0] === 0
  const [i, j, k] = base.f;
  const l = 3;
  const Pi = base.P[0];
  const Pj = base.P[1];
  const Pk = base.P[2];
  const W0 = star.W[0]; // wing across Pi->Pj
  const W1 = star.W[1]; // wing across Pj->Pk
  const W2 = star.W[2]; // wing across Pk->Pi

  const fc = [
    base,
    { f: [j, i, l], P: [Pj, Pi, W0] },
    { f: [k, j, l], P: [Pk, Pj, W1] },
    { f: [i, k, l], P: [Pi, Pk, W2] },
  ];

  const C = fc.map((f) => G.norm([
    f.P[0][0] + f.P[1][0] + f.P[2][0],
    f.P[0][1] + f.P[1][1] + f.P[2][1],
    f.P[0][2] + f.P[1][2] + f.P[2][2],
  ]));

  const Ri = G.rotate(Pi, TAU / orders[i]);
  const Rj = G.rotate(Pj, TAU / orders[j]);
  const Rk = G.rotate(Pk, TAU / orders[k]);

  // Bring faces 3 and 2 into W0's chart in CCW order around W0
  const g31 = G.fit(fc[3].P[2], fc[3].P[0], W0, Pi, false);
  const C3_W0 = apply(g31, C[3]);
  const Pk_W0 = apply(g31, fc[3].P[1]);
  const g21 = G.fit(fc[2].P[2], fc[2].P[0], W0, Pk_W0, false);
  const C2_W0 = apply(g21, C[2]);
  const Rl = G.rotate(W0, TAU / orders[l]);

  // 6 canonical dual edges (fa < fb) + amplitude cap from shortest dual edge & cone clearance
  const edgeDefs = [
    { id: '01', a: C[0], b: C[1] },
    { id: '02', a: C[0], b: C[2] },
    { id: '03', a: C[0], b: C[3] },
    { id: '12', a: C[1], b: apply(Rj, C[2]) },
    { id: '13', a: C[1], b: C3_W0 },
    { id: '23', a: C[2], b: apply(Rk, C[3]) },
  ];

  let minDualLen = Infinity;
  for (const ed of edgeDefs) {
    minDualLen = Math.min(minDualLen, G.dist(ed.a, ed.b));
  }
  const minVertClearance = Math.min(
    G.lineDist(Pi, C[1], C[0]), G.lineDist(Pi, C[0], C[3]),
    G.lineDist(Pj, C[2], C[0]), G.lineDist(Pj, C[0], C[1]),
    G.lineDist(Pk, C[3], C[0]), G.lineDist(Pk, C[0], C[2]),
    G.lineDist(W0, C[1], C3_W0), G.lineDist(W0, C3_W0, C2_W0)
  );
  const maxSafeAmp = Math.min(0.28 * minDualLen, 0.42 * minVertClearance);
  const edgeSteps = 16;

  // Wedge builders for each of the 4 cone cells, with exact orientation-reversing dual edges
  const cellSpecs = [
    {
      feat: i,
      order: orders[i],
      center: Pi,
      rot: Ri,
      refStart: C[1],
      segments: [
        { p0: C[0], p1: C[1], rev: true },                      // C1 -> C0 (01 rev)
        { p0: C[0], p1: C[3], rev: false },                     // C0 -> C3 (03 fwd)
        { p0: apply(Ri, C[1]), p1: C[3], rev: true },           // C3 -> Ri(C1) (13 rev)
      ],
    },
    {
      feat: j,
      order: orders[j],
      center: Pj,
      rot: Rj,
      refStart: C[2],
      segments: [
        { p0: C[0], p1: C[2], rev: true },                      // C2 -> C0 (02 rev)
        { p0: C[0], p1: C[1], rev: false },                     // C0 -> C1 (01 fwd)
        { p0: C[1], p1: apply(Rj, C[2]), rev: false },          // C1 -> Rj(C2) (12 fwd)
      ],
    },
    {
      feat: k,
      order: orders[k],
      center: Pk,
      rot: Rk,
      refStart: C[3],
      segments: [
        { p0: C[0], p1: C[3], rev: true },                      // C3 -> C0 (03 rev)
        { p0: C[0], p1: C[2], rev: false },                     // C0 -> C2 (02 fwd)
        { p0: C[2], p1: apply(Rk, C[3]), rev: false },          // C2 -> Rk(C3) (23 fwd)
      ],
    },
    {
      feat: l,
      order: orders[l],
      center: W0,
      rot: Rl,
      refStart: C[1],
      segments: [
        { p0: C[1], p1: C3_W0, rev: false },                    // C1 -> C3_W0 (13 fwd)
        { p0: C2_W0, p1: C3_W0, rev: true },                    // C3_W0 -> C2_W0 (23 rev)
        { p0: apply(Rl, C[1]), p1: C2_W0, rev: true },          // C2_W0 -> Rl(C1) (12 rev)
      ],
    },
  ];

  const tiles = cellSpecs.map((spec) => {
    const wedgePts = [];
    for (const seg of spec.segments) {
      const curve = sampleFermiEdge(kind, G, seg.p0, seg.p1, maxSafeAmp, artistic, edgeSteps);
      appendEdgePoints(wedgePts, curve, seg.rev);
    }

    const poly = [];
    let Rpow = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (let m = 0; m < spec.order; m++) {
      for (let q = 0; q < wedgePts.length; q++) {
        poly.push(m === 0 ? wedgePts[q] : G.norm(apply(Rpow, wedgePts[q])));
      }
      // Multiply Rpow = spec.rot * Rpow
      const R = spec.rot;
      Rpow = [
        R[0] * Rpow[0] + R[1] * Rpow[3] + R[2] * Rpow[6],
        R[0] * Rpow[1] + R[1] * Rpow[4] + R[2] * Rpow[7],
        R[0] * Rpow[2] + R[1] * Rpow[5] + R[2] * Rpow[8],
        R[3] * Rpow[0] + R[4] * Rpow[3] + R[5] * Rpow[6],
        R[3] * Rpow[1] + R[4] * Rpow[4] + R[5] * Rpow[7],
        R[3] * Rpow[2] + R[4] * Rpow[5] + R[5] * Rpow[8],
        R[6] * Rpow[0] + R[7] * Rpow[3] + R[8] * Rpow[6],
        R[6] * Rpow[1] + R[7] * Rpow[4] + R[8] * Rpow[7],
        R[6] * Rpow[2] + R[7] * Rpow[5] + R[8] * Rpow[8],
      ];
    }

    let radius = 0;
    for (const pt of wedgePts) radius = Math.max(radius, G.dist(spec.center, pt));

    return {
      colorIdx: spec.feat,
      feat: spec.feat,
      order: spec.order,
      center: spec.center,
      refPt: spec.refStart,
      radius,
      poly,
      echoRings: makeSubRings(G, spec.center, poly, [0.76, 0.52, 0.28]),
    };
  });

  return { kind, mode, tiles, coneVerts: [], deduplicate: true };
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

mountVisualizer({
  id: 'escher-tiles',
  title: 'Escher Tiles',
  subtitle: 'Parametric Voronoi & tetrahedral edge deformations with exact chiral interlocking',
  description: 'Fermi-normal chiral waves deform each of the 6 orbifold edges identically in opposite orientations, producing gap-free interlocking tiles around the P, Q, R, S cone points.',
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

    // Spatial deduplication for Voronoi full-polygon cells
    const seenBuckets = proto.deduplicate ? [new Map(), new Map(), new Map(), new Map()] : null;
    const isDuplicateCenter = (feat, sx, sy) => {
      const bucketMap = seenBuckets[feat];
      const cell = 3;
      const bx = Math.round(sx / cell);
      const by = Math.round(sy / cell);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const list = bucketMap.get(`${bx + dx},${by + dy}`);
          if (!list) continue;
          for (let i = 0; i < list.length; i += 2) {
            if (Math.hypot(sx - list[i], sy - list[i + 1]) < 1.5) return true;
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
        if (proto.deduplicate && isDuplicateCenter(tileProto.feat, scx, scy)) continue;

        // Project boundary and compute screen bounding box for culling & LOD
        const poly = tileProto.poly;
        const nPts = poly.length;
        // Quick 6-point stride check to estimate screen size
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

      if (tileSize >= 18) {
        const refAngle = Math.atan2(sry - scy, srx - scx);
        const embR = clamp(tileSize * 0.085, 3.8, 12.5);
        const accCol = pal.accents[tileProto.colorIdx % 4];
        ctx.globalAlpha = 0.78;
        drawChiralEmblem(ctx, scx, scy, embR, tileProto.order, refAngle, tileProto.feat, accCol, pal.tiles[tileProto.colorIdx % 4]);
      }
    }

    // In Tetrahedron mode, also draw distinct chiral cone emblems at cone vertices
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
          const rEmb = clamp(distPx * 0.14, 3.5, 10.5);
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
      // Crisp Poincaré disc rim
      ctx.beginPath();
      ctx.arc(cxPx, cyPx, scale, 0, TAU);
      ctx.strokeStyle = pal.rim;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();
  },
});
