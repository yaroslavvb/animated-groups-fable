// viz-weave.mjs — Woven Geodesic Ribbons, Strapwork & Spiral Rosette Gears
// Interlaced hyperbolic/Euclidean ribbons with explicit depth-broken over/under crossings.

import {
  mountVisualizer,
} from './pqrs-shell.mjs';
import {
  GH, GE, solidOf, canonicalStar, CARD_KEYS, apply, invH,
} from './pqrs-engine.mjs';

const TAU = 2 * Math.PI;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

const PALETTES = {
  okabe: {
    name: 'Partition Classic',
    dark: false,
    bg: '#faf8f2',
    rim: '#7a776d',
    ink: '#1a1a1f',
    parts: ['#0072B2', '#D55E00', '#882E72'],
    seals: ['#56a3d1', '#e88b45', '#b0649e'],
    cones: ['#0072B2', '#D55E00', '#009E73', '#882E72'],
    gears: ['#d97736', '#2b7a9b', '#3b8c6e', '#934c88'],
    gearRim: '#1e1c1a',
  },
  islamic: {
    name: 'Moorish Cobalt & Gold',
    dark: false,
    bg: '#f5f1e6',
    rim: '#7c6e55',
    ink: '#1c1814',
    parts: ['#1d4f7c', '#c88c2b', '#2c6f64'],
    seals: ['#4e7ea8', '#dfb25e', '#59988d'],
    cones: ['#1d4f7c', '#c88c2b', '#9e3b2e', '#2c6f64'],
    gears: ['#c88c2b', '#1d4f7c', '#9e3b2e', '#2c6f64'],
    gearRim: '#211b15',
  },
  celtic: {
    name: 'Celtic Parchment',
    dark: false,
    bg: '#f3efe3',
    rim: '#757063',
    ink: '#201e19',
    parts: ['#2d6b4f', '#b84733', '#3d5a80'],
    seals: ['#5a9478', '#d47462', '#6885ab'],
    cones: ['#2d6b4f', '#b84733', '#c28b2c', '#3d5a80'],
    gears: ['#c28b2c', '#2d6b4f', '#b84733', '#3d5a80'],
    gearRim: '#201e19',
  },
  jade: {
    name: 'Jade & Brass',
    dark: false,
    bg: '#eef4f1',
    rim: '#647972',
    ink: '#14221d',
    parts: ['#157a6e', '#c6842c', '#455a75'],
    seals: ['#4aa499', '#dda75a', '#7086a3'],
    cones: ['#157a6e', '#c6842c', '#9c4340', '#455a75'],
    gears: ['#288b7d', '#c98a32', '#9c4340', '#4e6785'],
    gearRim: '#14221d',
  },
  obsidian: {
    name: 'Midnight Copper',
    dark: true,
    bg: '#13151a',
    rim: '#6f6c64',
    ink: '#ece8dc',
    parts: ['#3f8ec4', '#d97338', '#9f5bb3'],
    seals: ['#295f85', '#994f25', '#6e3d7d'],
    cones: ['#3f8ec4', '#d97338', '#3aa888', '#c89b3c'],
    gears: ['#c89b3c', '#3f8ec4', '#d97338', '#3aa888'],
    gearRim: '#f0e8d5',
  },
};

const ARTISTIC_CONTROLS = [
  {
    type: 'segmented',
    key: 'weaveFamily',
    label: 'Weave Family',
    default: 'loops',
    options: [
      { value: 'loops', label: '3-Partition Loops' },
      { value: 'strapwork', label: '6-Seal Strapwork' },
      { value: 'loops-seals', label: 'Loops + Seals' },
      { value: 'gears', label: 'Spiral Rosette Gears' },
    ],
  },
  {
    type: 'slider',
    key: 'ribbonWidth',
    label: 'Ribbon Width',
    min: 3,
    max: 18,
    step: 0.5,
    default: 9.0,
  },
  {
    type: 'slider',
    key: 'crossingGap',
    label: 'Crossing Gap & Shadow',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0.45,
  },
  {
    type: 'slider',
    key: 'swirlChirality',
    label: 'Gear / Swirl Chirality',
    min: -1,
    max: 1,
    step: 0.05,
    default: 0.4,
  },
  {
    type: 'toggle',
    key: 'flipHandedness',
    label: 'Crossing Handedness (Flip Over/Under)',
    default: false,
  },
  {
    type: 'select',
    key: 'palette',
    label: 'Color Palette',
    default: 'okabe',
    options: Object.entries(PALETTES).map(([value, p]) => ({ value, label: p.name })),
  },
];

const ARTISTIC_PRESETS = [
  {
    label: 'Kagome Loops',
    values: { weaveFamily: 'loops', ribbonWidth: 9.5, crossingGap: 0.45, swirlChirality: 0.35, flipHandedness: false, palette: 'okabe' },
  },
  {
    label: 'Moorish Strapwork',
    values: { weaveFamily: 'strapwork', ribbonWidth: 8.5, crossingGap: 0.55, swirlChirality: 0.50, flipHandedness: false, palette: 'islamic' },
  },
  {
    label: 'Interlaced Seals',
    values: { weaveFamily: 'loops-seals', ribbonWidth: 8.0, crossingGap: 0.50, swirlChirality: -0.35, flipHandedness: true, palette: 'celtic' },
  },
  {
    label: 'Clockwork Rosettes',
    values: { weaveFamily: 'gears', ribbonWidth: 7.5, crossingGap: 0.50, swirlChirality: 0.65, flipHandedness: false, palette: 'obsidian' },
  },
  {
    label: 'Jade Gears',
    values: { weaveFamily: 'gears', ribbonWidth: 8.0, crossingGap: 0.45, swirlChirality: -0.60, flipHandedness: true, palette: 'jade' },
  },
];

// Sample a geodesic segment from A to B with optional chiral S-wave in Fermi normal coords.
function sampleSwirlSegment(kind, G, A, B, swirlAmp, steps) {
  const Len = G.dist(A, B);
  if (Len < 1e-9 || steps <= 1) return [A.slice(), B.slice()];
  if (Math.abs(swirlAmp) < 1e-4) {
    const pts = new Array(steps + 1);
    for (let k = 0; k <= steps; k++) {
      pts[k] = k === 0 ? A.slice() : k === steps ? B.slice() : G.mix(A, B, k / steps);
    }
    return pts;
  }
  const F = G.frame(A, B);
  const amp = swirlAmp * Len;
  const pts = new Array(steps + 1);
  pts[0] = A.slice();
  pts[steps] = B.slice();
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const d = amp * Math.sin(Math.PI * t) * Math.sin(2 * Math.PI * t);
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

// Sample a curved strapwork arc between two points around a cone center with chiral swirl.
function sampleCollarArc(kind, G, center, p0, p1, swirl, steps) {
  const d0 = G.dist(center, p0);
  const d1 = G.dist(center, p1);
  const a0 = G.toward(center, p0);
  const a1 = G.toward(center, p1);
  const F = G.frame(center, p0);
  const angTotal = G.angle(center, p0, p1);
  // Check sign of angle in F
  const invF = G.kind === 'E'
    ? [F[0], F[3], 0, F[1], F[4], 0, 0, 0, 1]
    : invH(F);
  const proj1 = apply(invF, a1);
  const ccw = Math.atan2(proj1[1], proj1[0]) >= 0 ? angTotal : -angTotal;

  const pts = new Array(steps + 1);
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const bell = Math.sin(Math.PI * t);
    const theta = ccw * (t + 0.14 * swirl * bell * Math.cos(Math.PI * t));
    const r = (d0 * (1 - t) + d1 * t) * (1 + 0.18 * bell + 0.12 * swirl * bell * Math.sin(2 * Math.PI * t));
    pts[k] = G.norm(apply(F, G.polar(r, theta)));
  }
  return pts;
}

function buildStrapworkCollars(star, G, swirl) {
  const base = star.faces[0]; // opp=3, features {0,1,2} rotated so f[0] === 0
  const [i, j, k] = base.f;
  const l = 3;
  const Pi = base.P[0];
  const Pj = base.P[1];
  const Pk = base.P[2];
  const W0 = star.W[0];
  const W1 = star.W[1];
  const W2 = star.W[2];
  const orders = star.orders;

  const fc = [
    base,
    { f: [j, i, l], P: [Pj, Pi, W0] },
    { f: [k, j, l], P: [Pk, Pj, W1] },
    { f: [i, k, l], P: [Pi, Pk, W2] },
  ];

  const reach = 0.62;
  const g31 = G.fit(fc[3].P[2], fc[3].P[0], W0, Pi, false);
  const Pk_W0 = apply(g31, fc[3].P[1]);
  const g21 = G.fit(fc[2].P[2], fc[2].P[0], W0, Pk_W0, false);
  const Pj_W0 = apply(g21, fc[2].P[1]);

  const specs = [
    {
      feat: i,
      order: orders[i],
      center: Pi,
      neighbors: [Pj, Pk, W2],
      prevNeighbor: W0,
    },
    {
      feat: j,
      order: orders[j],
      center: Pj,
      neighbors: [Pk, Pi, W0],
      prevNeighbor: W1,
    },
    {
      feat: k,
      order: orders[k],
      center: Pk,
      neighbors: [Pi, Pj, W1],
      prevNeighbor: W2,
    },
    {
      feat: l,
      order: orders[l],
      center: W0,
      neighbors: [Pi, Pk_W0, Pj_W0],
      prevNeighbor: Pj,
    },
  ];

  return specs.map((sp) => {
    const portals = [
      G.mix(sp.center, sp.prevNeighbor, reach),
      G.mix(sp.center, sp.neighbors[0], reach),
      G.mix(sp.center, sp.neighbors[1], reach),
      G.mix(sp.center, sp.neighbors[2], reach),
    ];
    const wedge = [];
    const arcSteps = 8;
    for (let s = 0; s < 3; s++) {
      const arc = sampleCollarArc(star.kind, G, sp.center, portals[s], portals[s + 1], swirl, arcSteps);
      for (let m = 0; m < arc.length - 1; m++) wedge.push(arc[m]);
    }
    const R = G.rotate(sp.center, TAU / sp.order);
    let Rpow = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const poly = [];
    for (let m = 0; m < sp.order; m++) {
      for (let q = 0; q < wedge.length; q++) {
        poly.push(m === 0 ? wedge[q] : G.norm(apply(Rpow, wedge[q])));
      }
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
    poly.push(poly[0]);
    return {
      feat: sp.feat,
      order: sp.order,
      center: sp.center,
      poly,
      closed: true,
    };
  });
}

function buildSpiralGearPrototype(star, sol, G, swirl) {
  const orders = star.orders;

  const centers = [star.P[0], star.P[1], star.P[2], star.W[0]];
  const refs = [star.P[1], star.P[2], star.P[0], star.P[0]];

  // Shortest incident seal length at each cone point guarantees gears NEVER collide across any (L, tw)
  const gears = [0, 1, 2, 3].map((feat) => {
    const order = orders[feat];
    let minLen = Infinity;
    for (let other = 0; other < 4; other++) {
      if (other !== feat) minLen = Math.min(minLen, sol.dist[feat][other]);
    }
    const rOuter = 0.455 * minLen;
    const rRoot = rOuter * 0.74;
    const rPitch = rOuter * 0.85;
    const rHub = rOuter * 0.28;
    const center = centers[feat];
    const F = G.frame(center, refs[feat]);

    const toothSteps = order * 12;
    const outerPoly = new Array(toothSteps);
    const pitchPoly = new Array(toothSteps + 1);
    const hubPoly = new Array(25);

    for (let s = 0; s < toothSteps; s++) {
      const theta = (s / toothSteps) * TAU;
      const phase = ((s / toothSteps) * order) % 1;
      // Chiral sawtooth/trapezoidal gear tooth profile
      let tProf;
      if (phase < 0.22) {
        tProf = phase / 0.22;
      } else if (phase < 0.52) {
        tProf = 1;
      } else if (phase < 0.76) {
        tProf = 1 - (phase - 0.52) / 0.24;
      } else {
        tProf = 0;
      }
      const r = rRoot + (rOuter - rRoot) * tProf;
      const thTwist = theta + swirl * 0.22 * tProf;
      outerPoly[s] = G.norm(apply(F, G.polar(r, thTwist)));
      pitchPoly[s] = G.norm(apply(F, G.polar(rPitch, theta)));
    }
    pitchPoly[toothSteps] = pitchPoly[0];

    for (let s = 0; s <= 24; s++) {
      const theta = (s / 24) * TAU;
      hubPoly[s] = G.norm(apply(F, G.polar(rHub, theta)));
    }

    // Chiral spiral spokes connecting hub to root circle
    const spokes = [];
    const spokeSteps = 9;
    for (let m = 0; m < order; m++) {
      const a0 = (m / order) * TAU;
      const sp = new Array(spokeSteps + 1);
      for (let tIdx = 0; tIdx <= spokeSteps; tIdx++) {
        const u = tIdx / spokeSteps;
        const r = rHub + (rRoot - rHub) * u;
        const th = a0 + swirl * 0.95 * u * u;
        sp[tIdx] = G.norm(apply(F, G.polar(r, th)));
      }
      spokes.push(sp);
    }

    return {
      feat,
      order,
      center,
      rOuter,
      outerPoly,
      pitchPoly,
      hubPoly,
      spokes,
    };
  });

  return gears;
}

function det3(a, b, c) {
  return a[0] * (b[1] * c[2] - b[2] * c[1])
    - a[1] * (b[0] * c[2] - b[2] * c[0])
    + a[2] * (b[0] * c[1] - b[1] * c[0]);
}

function orientLoopSegment(G, card) {
  let [a, b] = card.seg;
  const pIdx = card.pairs[0].includes(0) ? 0 : 1;
  const fIdx = card.pairs[pIdx].indexOf(0);
  const sidePt = card.seals[pIdx][fIdx];
  const sign = det3(a, b, sidePt);
  if (Math.abs(sign) > 1e-6) {
    if (sign < 0) { const tmp = a; a = b; b = tmp; }
  } else {
    // Cone point 0 lies on the loop itself (p=2, q=2): orient from smaller feature ID to larger
    const [fa, fb] = card.pairs[pIdx];
    const [sa, sb] = card.seals[pIdx];
    const p0 = fa < fb ? sa : sb;
    if (G.dist(a, p0) > G.dist(b, p0)) {
      const tmp = a; a = b; b = tmp;
    }
  }
  return [a, b];
}

function buildWeavePrototype(state, cards, artistic) {
  const sol = solidOf(state);
  const star = canonicalStar(sol);
  const kind = star.kind;
  const G = kind === 'H' ? GH : GE;
  const family = artistic.weaveFamily;
  const swirl = Number(artistic.swirlChirality) || 0;

  const loopStrands = [];
  const sealStrands = [];
  let collars = [];
  let gears = [];

  if (family === 'loops' || family === 'loops-seals' || family === 'gears') {
    const segSteps = kind === 'H' ? 16 : 14;
    const amp = family === 'gears' ? swirl * 0.08 : swirl * 0.14;
    for (let ci = 0; ci < cards.length; ci++) {
      const seg = cards[ci].seg;
      if (!seg || seg.length < 2) continue;
      const [sa, sb] = orientLoopSegment(G, cards[ci]);
      loopStrands.push({
        kind: 'loop',
        fam: ci,
        pts: sampleSwirlSegment(kind, G, sa, sb, amp, segSteps),
      });
    }
  }

  if (family === 'loops-seals' || family === 'strapwork' || family === 'gears') {
    const sealSteps = kind === 'H' ? 14 : 10;
    const sealAmp = family === 'strapwork' ? swirl * 0.12 : swirl * 0.09;
    if (sol.swaps === 0 && star.edges && star.edges.length === 6) {
      // Canonical flip-invariant 6 seals oriented u < v
      for (const ed of star.edges) {
        const fam = CARD_KEYS.indexOf(ed.partKey);
        const pA = G.mix(ed.pts[0], ed.pts[1], 0.04);
        const pB = G.mix(ed.pts[0], ed.pts[1], 0.96);
        sealStrands.push({
          kind: 'seal',
          fam: fam >= 0 ? fam : 0,
          pts: sampleSwirlSegment(kind, G, pA, pB, sealAmp, sealSteps),
        });
      }
    } else {
      for (let ci = 0; ci < cards.length; ci++) {
        const seals = cards[ci].seals || [];
        const pairs = cards[ci].pairs || [];
        for (let pi = 0; pi < seals.length; pi++) {
          const s = seals[pi];
          const [fa, fb] = pairs[pi] || [0, 1];
          const u0 = fa < fb ? s[0] : s[1];
          const u1 = fa < fb ? s[1] : s[0];
          const pA = G.mix(u0, u1, 0.04);
          const pB = G.mix(u0, u1, 0.96);
          sealStrands.push({
            kind: 'seal',
            fam: ci,
            pts: sampleSwirlSegment(kind, G, pA, pB, sealAmp, sealSteps),
          });
        }
      }
    }
  }

  if (family === 'strapwork') {
    collars = buildStrapworkCollars(star, G, swirl);
  }

  if (family === 'gears') {
    gears = buildSpiralGearPrototype(star, sol, G, swirl);
  }

  return { kind, family, loopStrands, sealStrands, collars, gears };
}

// Segment-segment intersection in 2D screen space
function segIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-6) return null;
  const qpx = cx - ax;
  const qpy = cy - ay;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (t > 0.01 && t < 0.99 && u > 0.01 && u < 0.99) {
    // Reject near-collinear grazing crossings
    const lenR = Math.hypot(rx, ry);
    const lenS = Math.hypot(sx, sy);
    if (lenR < 1e-3 || lenS < 1e-3) return null;
    const sinAng = Math.abs(denom) / (lenR * lenS);
    if (sinAng < 0.16) return null;
    return {
      x: ax + t * rx,
      y: ay + t * ry,
      t,
      u,
      cross: denom,
    };
  }
  return null;
}

// Extract a local polyline window around segment index `segIdx` and parameter `t` of half-length `halfLenPx`.
function sliceBridgePolyline(pts, segIdx, t, halfLenPx) {
  const n = pts.length;
  const ax = pts[segIdx][0], ay = pts[segIdx][1];
  const bx = pts[segIdx + 1][0], by = pts[segIdx + 1][1];
  const ix = ax + t * (bx - ax);
  const iy = ay + t * (by - ay);

  const back = [];
  let rem = halfLenPx;
  let cx = ix, cy = iy;
  for (let i = segIdx; i >= 0 && rem > 0; i--) {
    const px = pts[i][0], py = pts[i][1];
    const d = Math.hypot(cx - px, cy - py);
    if (d >= rem) {
      const f = rem / Math.max(1e-6, d);
      back.push([cx + f * (px - cx), cy + f * (py - cy)]);
      rem = 0;
    } else {
      back.push([px, py]);
      rem -= d;
      cx = px; cy = py;
    }
  }
  back.reverse();

  const fwd = [];
  rem = halfLenPx;
  cx = ix; cy = iy;
  for (let i = segIdx + 1; i < n && rem > 0; i++) {
    const px = pts[i][0], py = pts[i][1];
    const d = Math.hypot(px - cx, py - cy);
    if (d >= rem) {
      const f = rem / Math.max(1e-6, d);
      fwd.push([cx + f * (px - cx), cy + f * (py - cy)]);
      rem = 0;
    } else {
      fwd.push([px, py]);
      rem -= d;
      cx = px; cy = py;
    }
  }

  return [...back, [ix, iy], ...fwd];
}

function strokePolyline(ctx, pts) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.stroke();
}

let cachedKey = '';
let cachedProto = null;

function ensurePrototype(state, cards, artistic) {
  const key = [
    state.k, state.perm.join(','), state.L.toFixed(6), state.tw.toFixed(6),
    artistic.weaveFamily, Number(artistic.swirlChirality).toFixed(3),
  ].join('|');
  if (key !== cachedKey || !cachedProto) {
    cachedProto = buildWeavePrototype(state, cards, artistic);
    cachedKey = key;
  }
  return cachedProto;
}

mountVisualizer({
  id: 'geodesic-weave',
  title: 'Geodesic Weave',
  subtitle: 'Woven Farey strapwork, triaxial loops & chiral spiral rosette gears',
  description: 'Partition loops and seal strapwork lifted across the orbifold tiling with depth-broken over/under crossings and non-colliding p-, q-, r-, s-toothed chiral gears.',
  defaultOrders: [2, 2, 2, 2],
  artisticControls: ARTISTIC_CONTROLS,
  artisticPresets: ARTISTIC_PRESETS,
  useWebGL: false,
  showOverlayDefault: true,

  onStateChange({ state, cards, artistic }) {
    ensurePrototype(state, cards, artistic);
  },

  onRender({ state, cards, artistic, camera, ctx, width, height, dpr, tiles, projectWorldPoint }) {
    if (!ctx) return;
    const proto = ensurePrototype(state, cards, artistic);
    const pal = PALETTES[artistic.palette] || PALETTES.okabe;
    const isH = proto.kind === 'H';
    const minDim = Math.max(1, Math.min(width, height));
    const radiusPx = isH ? 0.46 * minDim : (0.46 * minDim) / 2.2;
    const scale = camera.zoom * radiusPx;
    const cxPx = width * 0.5;
    const cyPx = height * 0.5;

    const baseRibbonW = clamp(Number(artistic.ribbonWidth) || 9, 2.5, 22);
    const gapFrac = clamp(Number(artistic.crossingGap) ?? 0.45, 0, 1);
    const flipHand = !!artistic.flipHandedness;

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

    // Conformal local width scaling in Poincare disc so rim ribbons taper cleanly
    const localScaleAt = (sx, sy) => {
      if (!isH) return clamp(camera.zoom * 0.85, 0.45, 1.8);
      const nx = (sx - cxPx) / scale;
      const ny = (sy - cyPx) / scale;
      const r2 = nx * nx + ny * ny;
      const conf = clamp(1 - r2, 0.08, 1);
      return clamp(conf * Math.sqrt(camera.zoom), 0.16, 1.45);
    };

    // Collect visible strands in screen space
    const strands = [];
    const margin = 80;
    const maxTiles = Math.min(tiles.length, isH ? 240 : 200);

    const pushProjectedStrand = (worldPts, meta) => {
      const sPts = new Array(worldPts.length);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let lenPx = 0;
      for (let i = 0; i < worldPts.length; i++) {
        const [px, py] = projectWorldPoint(apply(meta.M, worldPts[i]));
        sPts[i] = [px, py];
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
        if (i > 0) lenPx += Math.hypot(px - sPts[i - 1][0], py - sPts[i - 1][1]);
      }
      if (maxX < -margin || minX > width + margin || maxY < -margin || minY > height + margin) return;
      if (lenPx < 4) return;
      const mid = sPts[sPts.length >> 1];
      const w = meta.widthMul * baseRibbonW * localScaleAt(mid[0], mid[1]);
      if (w < 1.1) return;
      strands.push({
        id: strands.length,
        pts: sPts,
        width: w,
        color: meta.color,
        border: meta.border || pal.ink,
        kind: meta.kind,
        fam: meta.fam,
        closed: !!meta.closed,
      });
    };

    // Spatial deduplication for cone-centered collars and rosette gears
    const seenConeCenters = [new Map(), new Map(), new Map(), new Map()];
    const checkUniqueCone = (feat, sx, sy) => {
      const map = seenConeCenters[feat];
      const bk = `${Math.round(sx / 3)},${Math.round(sy / 3)}`;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const arr = map.get(`${Math.round(sx / 3) + dx},${Math.round(sy / 3) + dy}`);
          if (arr && arr.some(([ax, ay]) => Math.hypot(sx - ax, sy - ay) < 1.5)) return false;
        }
      }
      let arr = map.get(bk);
      if (!arr) { arr = []; map.set(bk, arr); }
      arr.push([sx, sy]);
      return true;
    };

    // 1. Project Loops and Seals across tiles
    for (let ti = 0; ti < maxTiles; ti++) {
      const M = tiles[ti].M;
      for (const ls of proto.loopStrands) {
        pushProjectedStrand(ls.pts, {
          M,
          kind: 'loop',
          fam: ls.fam,
          color: pal.parts[ls.fam % 3],
          widthMul: proto.family === 'gears' ? 0.78 : 1.0,
        });
      }
      for (const ss of proto.sealStrands) {
        pushProjectedStrand(ss.pts, {
          M,
          kind: 'seal',
          fam: ss.fam,
          color: pal.seals[ss.fam % 3],
          widthMul: proto.family === 'strapwork' ? 0.65 : proto.family === 'gears' ? 0.60 : 0.76,
        });
      }
    }

    // 2. Project Strapwork Collars (deduplicated around P, Q, R, S)
    if (proto.collars.length) {
      for (let ti = 0; ti < maxTiles; ti++) {
        const M = tiles[ti].M;
        for (const col of proto.collars) {
          const [scx, scy] = projectWorldPoint(apply(M, col.center));
          if (scx < -160 || scx > width + 160 || scy < -160 || scy > height + 160) continue;
          if (!checkUniqueCone(col.feat, scx, scy)) continue;
          pushProjectedStrand(col.poly, {
            M,
            kind: 'collar',
            fam: col.feat,
            color: pal.cones[col.feat % 4],
            widthMul: 0.94,
            closed: true,
          });
        }
      }
    }

    // 3. Project Spiral Rosette Gears (deduplicated around P, Q, R, S)
    const gearInstances = [];
    if (proto.gears.length) {
      for (let ti = 0; ti < maxTiles; ti++) {
        const M = tiles[ti].M;
        for (const g of proto.gears) {
          const [scx, scy] = projectWorldPoint(apply(M, g.center));
          if (scx < -180 || scx > width + 180 || scy < -180 || scy > height + 180) continue;
          if (!checkUniqueCone(g.feat, scx, scy)) continue;

          const outerScreen = g.outerPoly.map((p) => projectWorldPoint(apply(M, p)));
          let maxR = 0;
          for (const pt of outerScreen) maxR = Math.max(maxR, Math.hypot(pt[0] - scx, pt[1] - scy));
          if (maxR < 2.2) continue;

          const hubScreen = g.hubPoly.map((p) => projectWorldPoint(apply(M, p)));
          const spokesScreen = g.spokes.map((sp) => sp.map((p) => projectWorldPoint(apply(M, p))));
          const pitchScreen = g.pitchPoly.map((p) => projectWorldPoint(apply(M, p)));

          gearInstances.push({
            feat: g.feat,
            order: g.order,
            scx,
            scy,
            maxR,
            outerScreen,
            hubScreen,
            spokesScreen,
            pitchScreen,
          });
        }
      }
    }

    // ---- Pass 1: Draw all woven ribbons cleanly ----
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let i = 0; i < strands.length; i++) {
      const s = strands[i];
      const borderW = Math.max(1.2, s.width * 0.24);
      ctx.strokeStyle = s.border;
      ctx.lineWidth = s.width + borderW;
      strokePolyline(ctx, s.pts);

      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      strokePolyline(ctx, s.pts);
    }

    // ---- Build Uniform Spatial Grid for Exact Fast Crossing Detection ----
    // Each crossing (x, y) belongs uniquely to cell (floor(x/cellSize), floor(y/cellSize)),
    // eliminating duplicate checks with zero auxiliary Set memory.
    const cellSize = 16;
    const grid = new Map();
    const insertSeg = (si, segIdx, ax, ay, bx, by) => {
      if (ax < -margin && bx < -margin) return;
      if (ax > width + margin && bx > width + margin) return;
      if (ay < -margin && by < -margin) return;
      if (ay > height + margin && by > height + margin) return;
      const x0 = Math.floor(Math.min(ax, bx) / cellSize);
      const x1 = Math.floor(Math.max(ax, bx) / cellSize);
      const y0 = Math.floor(Math.min(ay, by) / cellSize);
      const y1 = Math.floor(Math.max(ay, by) / cellSize);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 400) return;
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const key = `${gx},${gy}`;
          let cell = grid.get(key);
          if (!cell) {
            cell = { gx, gy, list: [] };
            grid.set(key, cell);
          }
          if (cell.list.length < 72) cell.list.push(si, segIdx);
        }
      }
    };

    for (let si = 0; si < strands.length; si++) {
      if (strands[si].width < 1.5) continue;
      const pts = strands[si].pts;
      for (let k = 0; k < pts.length - 1; k++) {
        insertSeg(si, k, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]);
      }
    }

    const crossings = [];

    const isStrandAOver = (sA, sB, hitCross) => {
      let aOver;
      if (sA.kind === 'loop' && sB.kind === 'loop' && sA.fam !== sB.fam) {
        // Exact cyclic triaxial kagome weave: 0 > 1 > 2 > 0 (chiral even at tau = 0)
        aOver = ((sA.fam - sB.fam + 3) % 3) === 1;
      } else {
        // Intrinsic chiral geometric rule from oriented tangent cross product
        aOver = hitCross > 0;
      }
      return flipHand ? !aOver : aOver;
    };

    for (const cell of grid.values()) {
      const bucket = cell.list;
      if (bucket.length < 4) continue;
      const { gx, gy } = cell;
      for (let i = 0; i < bucket.length; i += 2) {
        const s1 = bucket[i];
        const k1 = bucket[i + 1];
        const pA = strands[s1].pts;
        const ax = pA[k1][0], ay = pA[k1][1], bx = pA[k1 + 1][0], by = pA[k1 + 1][1];
        const aMinX = Math.min(ax, bx), aMaxX = Math.max(ax, bx);
        const aMinY = Math.min(ay, by), aMaxY = Math.max(ay, by);

        for (let j = i + 2; j < bucket.length; j += 2) {
          const s2 = bucket[j];
          const k2 = bucket[j + 1];
          if (s1 === s2 && Math.abs(k1 - k2) <= 2) continue;

          const pB = strands[s2].pts;
          const cx = pB[k2][0], cy = pB[k2][1], dx = pB[k2 + 1][0], dy = pB[k2 + 1][1];
          if (Math.max(cx, dx) < aMinX || Math.min(cx, dx) > aMaxX) continue;
          if (Math.max(cy, dy) < aMinY || Math.min(cy, dy) > aMaxY) continue;

          const hit = segIntersect(ax, ay, bx, by, cx, cy, dx, dy);
          if (!hit) continue;
          if (Math.floor(hit.x / cellSize) !== gx || Math.floor(hit.y / cellSize) !== gy) continue;

          const aOver = isStrandAOver(strands[s1], strands[s2], hit.cross);
          crossings.push({
            x: hit.x,
            y: hit.y,
            overStrand: aOver ? strands[s1] : strands[s2],
            overSeg: aOver ? k1 : k2,
            overT: aOver ? hit.t : hit.u,
            underW: aOver ? strands[s2].width : strands[s1].width,
          });
        }
      }
    }

    // ---- Pass 2 (for non-gear families, or ribbon-ribbon crossings): Depth-broken Crossing Bridges ----
    const drawCrossingBridge = (c, skipBgCasing = false) => {
      const ov = c.overStrand;
      const borderW = Math.max(1.2, ov.width * 0.24);
      const gapPx = gapFrac * Math.max(3.5, ov.width * 0.55);
      const halfSpan = Math.max(c.underW, ov.width) * 0.65 + gapPx + 5;
      const bridgePts = sliceBridgePolyline(ov.pts, c.overSeg, c.overT, halfSpan);
      if (bridgePts.length < 2) return;

      const rClip = Math.max(c.underW, ov.width) * 0.62 + gapPx + 2.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, rClip, 0, TAU);
      ctx.clip();

      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';

      // Soft cast shadow onto under-strand
      if (gapFrac > 0.05) {
        ctx.strokeStyle = pal.dark ? 'rgba(0,0,0,0.62)' : 'rgba(18,16,14,0.26)';
        ctx.lineWidth = ov.width + borderW + gapPx * 1.45;
        strokePolyline(ctx, bridgePts);
      }

      // Background-colored casing stroke creates crisp depth-broken under-strand gap
      if (!skipBgCasing && gapFrac > 0.02) {
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = ov.width + borderW + gapPx * 1.35;
        strokePolyline(ctx, bridgePts);
      }

      // Restore over-strand border and ribbon fill across the crossing
      ctx.strokeStyle = ov.border;
      ctx.lineWidth = ov.width + borderW;
      strokePolyline(ctx, bridgePts);

      ctx.strokeStyle = ov.color;
      ctx.lineWidth = ov.width;
      strokePolyline(ctx, bridgePts);

      ctx.restore();
    };

    if (proto.family !== 'gears') {
      for (let i = 0; i < crossings.length; i++) {
        drawCrossingBridge(crossings[i], false);
      }
    } else {
      // In Gears mode: first draw ribbon-ribbon crossings outside gears
      for (let i = 0; i < crossings.length; i++) {
        drawCrossingBridge(crossings[i], false);
      }

      // Draw Spiral Rosette Gears centered on P, Q, R, S (guaranteed non-colliding)
      for (let gi = 0; gi < gearInstances.length; gi++) {
        const g = gearInstances[gi];
        const col = pal.gears[g.feat % 4];
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(g.outerScreen[0][0], g.outerScreen[0][1]);
        for (let k = 1; k < g.outerScreen.length; k++) {
          ctx.lineTo(g.outerScreen[k][0], g.outerScreen[k][1]);
        }
        ctx.closePath();

        // Gear body fill + crisp tooth outline
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.94;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = pal.gearRim;
        ctx.lineWidth = clamp(g.maxR * 0.045, 0.9, 2.2);
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Inner recessed pitch ring + chiral spiral spokes
        if (g.maxR >= 8) {
          ctx.beginPath();
          ctx.moveTo(g.pitchScreen[0][0], g.pitchScreen[0][1]);
          for (let k = 1; k < g.pitchScreen.length; k++) {
            ctx.lineTo(g.pitchScreen[k][0], g.pitchScreen[k][1]);
          }
          ctx.closePath();
          ctx.strokeStyle = pal.bg;
          ctx.globalAlpha = 0.35;
          ctx.lineWidth = clamp(g.maxR * 0.035, 0.7, 1.5);
          ctx.stroke();

          // Chiral spiral spokes
          ctx.globalAlpha = 0.72;
          ctx.strokeStyle = pal.bg;
          ctx.lineWidth = clamp(g.maxR * 0.075, 1.0, 3.2);
          ctx.lineCap = 'round';
          for (const sp of g.spokesScreen) {
            strokePolyline(ctx, sp);
          }

          // Central hub ring
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.moveTo(g.hubScreen[0][0], g.hubScreen[0][1]);
          for (let k = 1; k < g.hubScreen.length; k++) {
            ctx.lineTo(g.hubScreen[k][0], g.hubScreen[k][1]);
          }
          ctx.closePath();
          ctx.fillStyle = pal.bg;
          ctx.fill();
          ctx.strokeStyle = pal.gearRim;
          ctx.lineWidth = clamp(g.maxR * 0.045, 0.9, 2.0);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Now weave ribbons OVER gears at alternating crossings with the gear pitch circles!
      for (let si = 0; si < strands.length; si++) {
        const s = strands[si];
        const pts = s.pts;
        let sMinX = Infinity, sMaxX = -Infinity, sMinY = Infinity, sMaxY = -Infinity;
        for (const p of pts) {
          if (p[0] < sMinX) sMinX = p[0];
          if (p[0] > sMaxX) sMaxX = p[0];
          if (p[1] < sMinY) sMinY = p[1];
          if (p[1] > sMaxY) sMaxY = p[1];
        }
        for (let gi = 0; gi < gearInstances.length; gi++) {
          const g = gearInstances[gi];
          if (sMaxX < g.scx - g.maxR || sMinX > g.scx + g.maxR || sMaxY < g.scy - g.maxR || sMinY > g.scy + g.maxR) continue;
          const gp = g.pitchScreen;
          for (let k1 = 0; k1 < pts.length - 1; k1++) {
            for (let k2 = 0; k2 < gp.length - 1; k2++) {
              const hit = segIntersect(
                pts[k1][0], pts[k1][1], pts[k1 + 1][0], pts[k1 + 1][1],
                gp[k2][0], gp[k2][1], gp[k2 + 1][0], gp[k2 + 1][1]
              );
              if (!hit) continue;
              const ribbonOverGear = flipHand ? (hit.cross < 0) : (hit.cross > 0);
              if (ribbonOverGear) {
                drawCrossingBridge({
                  x: hit.x,
                  y: hit.y,
                  overStrand: s,
                  overSeg: k1,
                  overT: hit.t,
                  underW: g.maxR * 0.16,
                }, true);
              }
            }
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
