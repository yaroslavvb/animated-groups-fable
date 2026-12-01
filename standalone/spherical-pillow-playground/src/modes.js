// modes.js — the six chainmail / spherical-surface pattern generators for Spherical Pillow Playground.
// Pure math: no DOM. Every mode produces curves on the smooth round sphere S^2 AND their lifted copies
// for the Poincaré disk / Euclidean plane, using sphere-lift.js (or intrinsic hyperbolic/Euclidean geometry).

import { chainmailOf } from '../../pqrs-pillows/src/chainmail.js';
import { createSphereLifter, createGroupTiler } from './sphere-lift.js';
import { fourConeCentered } from '../../two-features-two-handles/src/handles.js';
import { layout } from '../../pqrs-pillows/src/flips.js';

const PI = Math.PI;
const TAU = 2 * PI;
const DEG = PI / 180;
const NO_COMMAS = [null, null, null, null];

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const unit3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const onH = (v) => [v[0], v[1], Math.sqrt(1 + v[0] * v[0] + v[1] * v[1])];
const slideFrom0 = (p) => {
  const [x, y, z] = p, k = 1 / (z + 1);
  return [1 + x * x * k, x * y * k, x, x * y * k, 1 + y * y * k, y, x, y, z];
};
const app3 = (M, v) => [
  M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
  M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
  M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
];

/** Rotate a 3D vector around Z by `spinDeg`, then around X by `tiltDeg`. */
function rotTiltSpin(v, tiltDeg, spinDeg) {
  const a = spinDeg * DEG, b = tiltDeg * DEG;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const x1 = ca * v[0] - sa * v[1], y1 = sa * v[0] + ca * v[1], z1 = v[2];
  return [x1, cb * y1 - sb * z1, sb * y1 + cb * z1];
}

/** Rotate a 3D vector around X by `tiltDeg`, then around Z by `spinDeg`. */
function rotAxis(v, tiltDeg, spinDeg) {
  const a = tiltDeg * DEG, b = spinDeg * DEG;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const x1 = v[0], y1 = ca * v[1] - sa * v[2], z1 = sa * v[1] + ca * v[2];
  return [cb * x1 - sb * y1, sb * x1 + cb * y1, z1];
}

/** Build an orthonormal basis { e1, e2 } perpendicular to unit vector `n`. */
function tangentBasis(n) {
  const ref = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = unit3(cross3(ref, n));
  const e2 = unit3(cross3(n, e1));
  return [e1, e2];
}

/** Sample a circle of angular radius `rad` (radians) centered at unit vector `center` on S^2. */
export function sphereCircle(center, rad, nPts = 72) {
  const n = unit3(center);
  const [e1, e2] = tangentBasis(n);
  const cr = Math.cos(rad), sr = Math.sin(rad);
  const pts = new Array(nPts);
  for (let i = 0; i < nPts; i++) {
    const t = (TAU * i) / nPts, ct = Math.cos(t), st = Math.sin(t);
    pts[i] = unit3([
      cr * n[0] + sr * (ct * e1[0] + st * e2[0]),
      cr * n[1] + sr * (ct * e1[1] + st * e2[1]),
      cr * n[2] + sr * (ct * e1[2] + st * e2[2]),
    ]);
  }
  return pts;
}

/** Polyhedral equidistant vertex sets on S^2 with exact kissing half-angles (degrees). */
export const POLYHEDRA = (() => {
  const s3 = 1 / Math.sqrt(3);
  const phi = (1 + Math.sqrt(5)) / 2;
  const sI = 1 / Math.hypot(1, phi);
  const tetra = [
    [s3, s3, s3],
    [-s3, -s3, s3],
    [s3, -s3, -s3],
    [-s3, s3, -s3],
  ];
  const octa = [
    [0, 0, 1], [0, 0, -1],
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
  ];
  const cube = [
    [s3, s3, s3], [-s3, -s3, s3], [s3, -s3, -s3], [-s3, s3, -s3],
    [-s3, s3, s3], [s3, -s3, s3], [-s3, -s3, -s3], [s3, s3, -s3],
  ];
  const icosa = [
    [0, sI, phi * sI], [0, -sI, phi * sI], [0, sI, -phi * sI], [0, -sI, -phi * sI],
    [sI, phi * sI, 0], [-sI, phi * sI, 0], [sI, -phi * sI, 0], [-sI, -phi * sI, 0],
    [phi * sI, 0, sI], [-phi * sI, 0, sI], [phi * sI, 0, -sI], [-phi * sI, 0, -sI],
  ];
  return {
    tetra: { label: '4 · Tetra', verts: tetra, colors: [0, 1, 2, 3], kissDeg: 54.74 },
    octa: { label: '6 · Octa', verts: octa, colors: [0, 0, 1, 1, 2, 2], kissDeg: 45.0 },
    cube: { label: '8 · Cube', verts: cube, colors: [0, 1, 2, 3, 2, 3, 0, 1], kissDeg: 35.26 },
    icosa: { label: '12 · Icosa', verts: icosa, colors: [0, 1, 2, 3, 1, 2, 3, 0, 2, 3, 0, 1], kissDeg: 31.72 },
  };
})();

/**
 * Compute Spherical Voronoi polygon (and overlapped collar) around cone point `centers[f]` on S^2.
 * Uses exact polar-ray intersection with the great-circle perpendicular bisectors (alpha / 2 < pi/2 always!),
 * then scales each ray radially by `scale` (1.0 = exact spherical Voronoi cell; > 1.0 = overlapping mail collar).
 */
function sphericalVoronoiRing(centers, f, scale, smoothPasses = 2) {
  const c = centers[f];
  const [e1, e2] = tangentBasis(c);
  // Precompute the exact perpendicular-bisector great-circle outward normals for all other cone points
  const bisectors = [];
  for (let j = 0; j < centers.length; j++) {
    if (j === f) continue;
    const o = centers[j];
    // On S^2, d(u, c) = d(u, o) iff u · (o - c) = 0; d(u, c) <= d(u, o) iff u · (o - c) <= 0!
    const diff = [o[0] - c[0], o[1] - c[1], o[2] - c[2]];
    const l = Math.hypot(diff[0], diff[1], diff[2]);
    if (l < 1e-9) continue;
    const n = [diff[0] / l, diff[1] / l, diff[2] / l];
    bisectors.push({
      A: dot3(c, n), // strictly < 0 since c · (o - c) = c·o - 1 < 0
      B1: dot3(e1, n),
      B2: dot3(e2, n),
    });
  }
  const N = 96;
  let pts = new Array(N);
  for (let i = 0; i < N; i++) {
    const phi = (TAU * i) / N, cp = Math.cos(phi), sp = Math.sin(phi);
    let rVor = PI * 0.92;
    for (let k = 0; k < bisectors.length; k++) {
      const { A, B1, B2 } = bisectors[k];
      const B = cp * B1 + sp * B2;
      // Solve A cos(theta) + B sin(theta) = 0 with A < 0: unique root in (0, pi) is atan2(-A, B)
      const th = Math.atan2(-A, B);
      if (th < rVor) rVor = th;
    }
    const r = clamp(rVor * scale, 0.04, PI * 0.94);
    const cr = Math.cos(r), sr = Math.sin(r);
    const dx = cp * e1[0] + sp * e2[0], dy = cp * e1[1] + sp * e2[1], dz = cp * e1[2] + sp * e2[2];
    pts[i] = unit3([cr * c[0] + sr * dx, cr * c[1] + sr * dy, cr * c[2] + sr * dz]);
  }
  for (let p = 0; p < smoothPasses; p++) {
    pts = pts.map((curr, i) => {
      const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N];
      return unit3([
        0.25 * a[0] + 0.5 * curr[0] + 0.25 * b[0],
        0.25 * a[1] + 0.5 * curr[1] + 0.25 * b[1],
        0.25 * a[2] + 0.5 * curr[2] + 0.25 * b[2],
      ]);
    });
  }
  return pts;
}

/** Preset starter strokes for the interactive Draw on sphere tab. */
export const DRAW_PRESETS = {
  starter: () => [
    { kind: 'circle', center: unit3([0.78, -0.18, 0.60]), radiusDeg: 38, color: 0 },
    { kind: 'circle', center: unit3([0.14, -0.82, -0.55]), radiusDeg: 36, color: 1 },
    { kind: 'circle', center: unit3([-0.14, 0.82, -0.55]), radiusDeg: 40, color: 2 },
    { kind: 'circle', center: unit3([-0.78, 0.18, 0.60]), radiusDeg: 38, color: 3 },
  ],
  seam: () => {
    const pts = [];
    const c = 0.52;
    for (let i = 0; i < 80; i++) {
      const t = (TAU * i) / 80;
      pts.push(unit3([Math.sin(t) + c * Math.sin(3 * t), Math.cos(t) - c * Math.cos(3 * t), 2 * Math.sqrt(c) * Math.cos(2 * t)]));
    }
    return [
      { kind: 'free', pts, closed: true, color: 0 },
      { kind: 'circle', center: [0, 0, 1], radiusDeg: 34, color: 1 },
      { kind: 'circle', center: [0, 0, -1], radiusDeg: 34, color: 2 },
    ];
  },
  belt: () => [
    { kind: 'circle', center: unit3([0.12, 0.08, 0.99]), radiusDeg: 84, color: 0 },
    { kind: 'circle', center: unit3([0.92, 0.25, 0.28]), radiusDeg: 48, color: 1 },
    { kind: 'circle', center: unit3([-0.85, 0.45, -0.26]), radiusDeg: 48, color: 2 },
  ],
};

/** Metadata and defaults for all 6 tabs. */
export const MODE_TABS = [
  {
    id: 'fixed',
    label: 'Fixed circles',
    short: '4 equidistant stationary circles on the sphere — cone points glide across them as you twist',
  },
  {
    id: 'cones',
    label: 'Cone circles',
    short: 'Circles centered on each rotation center P, Q, R, S — adjust their radii together or one by one',
  },
  {
    id: 'voronoi',
    label: 'Voronoi',
    short: 'Voronoi collars around P, Q, R, S — compare classic intrinsic Voronoi with spherical Voronoi on S²',
  },
  {
    id: 'bands',
    label: 'Bands & rings',
    short: 'Great circles, latitude rings, and globe grids tilted across the sphere — watch 2|2 waves emerge',
  },
  {
    id: 'waves',
    label: 'Waves & spirals',
    short: 'Equatorial waves, tennis-ball seams, loxodromes, and spherical roses winding between the cone points',
  },
  {
    id: 'draw',
    label: 'Draw on sphere',
    short: 'Sketch ribbons or stamp circles directly on the 3D sphere and watch them tile the Poincaré disk live',
  },
];

export function defaultModeParams() {
  return {
    fixed: { poly: 'tetra', radius: 59, tilt: 14, spin: 22 },
    cones: { space: 'sphere', radius: 42, rings: 1, s0: 1, s1: 1, s2: 1, s3: 1 },
    voronoi: { metric: 'disk', overlap: 1.08, own: 0.84, showCells: true },
    bands: { family: 'great', count: 3, tilt: 28, spin: 18, offset: 0 },
    waves: { style: 'tennis', lobes: 2, amp: 0.52, strands: 2, phase: 15, tilt: 18 },
    draw: { tool: 'circle', color: 0, circleRadius: 36, closeLoop: true, selected: -1, strokes: DRAW_PRESETS.starter() },
  };
}

/**
 * Helper: convert a polyline of pair-frame points (already lifted in H^2 or E^2) into overlapping chunks + samples.
 */
function chunkPairPoints(pairPts, kind) {
  const dist = kind === 'H'
    ? (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]))
    : (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const chunks = [];
  const maxLen = kind === 'H' ? 0.42 : 0.65;
  const maxPts = 14;
  let cur = [pairPts[0]], acc = 0;
  for (let i = 1; i < pairPts.length; i++) {
    acc += dist(pairPts[i - 1], pairPts[i]);
    cur.push(pairPts[i]);
    if (acc >= maxLen || cur.length >= maxPts || i === pairPts.length - 1) {
      chunks.push({ pts: cur, mid: cur[cur.length >> 1] });
      if (i < pairPts.length - 1) { cur = [pairPts[i]]; acc = 0; }
    }
  }
  const samples = [];
  const stride = Math.max(1, Math.floor(pairPts.length / 10));
  for (let i = 0; i < pairPts.length; i += stride) samples.push(pairPts[i]);
  if (pairPts.length > 1) samples.push(pairPts[pairPts.length - 1]);
  return { chunks, samples };
}

/**
 * Generate spherical curves (on S^2) for pure sphere-defined modes.
 * Each item: { pts: [[x,y,z], ...], closed: bool, color: 0..5, label: string, widthScale?: number }
 */
function buildSphereSpec(mode, params, Sm) {
  const specs = [];
  const coneU = [0, 1, 2, 3].map((f) => {
    const c = Sm.cones.find((x) => x.feature === f);
    return c ? unit3(c.p) : [0, 0, 1];
  });

  if (mode === 'fixed') {
    const poly = POLYHEDRA[params.poly] || POLYHEDRA.tetra;
    const rad = clamp(params.radius, 6, 89) * DEG;
    const nPts = poly.verts.length > 6 ? 56 : 72;
    poly.verts.forEach((v, idx) => {
      const center = rotTiltSpin(v, params.tilt, params.spin);
      specs.push({
        pts: sphereCircle(center, rad, nPts),
        closed: true,
        color: poly.colors[idx % poly.colors.length],
        label: `Ring ${idx + 1}`,
        widthScale: poly.verts.length >= 12 ? 0.72 : poly.verts.length >= 8 ? 0.82 : 1,
      });
    });
    return { specs, cells: null };
  }

  if (mode === 'cones' && params.space === 'sphere') {
    const scales = [params.s0 ?? 1, params.s1 ?? 1, params.s2 ?? 1, params.s3 ?? 1];
    const ringCount = clamp(Math.round(params.rings || 1), 1, 3);
    const ringFracs = ringCount === 1 ? [1] : ringCount === 2 ? [1, 0.56] : [1, 0.68, 0.38];
    const names = ['P', 'Q', 'R', 'S'];
    for (let f = 0; f < 4; f++) {
      const baseDeg = clamp(params.radius * scales[f], 4, 88);
      for (let r = 0; r < ringFracs.length; r++) {
        const deg = clamp(baseDeg * ringFracs[r], 3, 88);
        specs.push({
          pts: sphereCircle(coneU[f], deg * DEG, 72),
          closed: true,
          color: f,
          label: r === 0 ? `${names[f]} (${deg.toFixed(0)}°)` : '',
          widthScale: r === 0 ? 1 : 0.72,
        });
      }
    }
    return { specs, cells: null };
  }

  if (mode === 'voronoi' && params.metric === 'sphere') {
    const names = ['P', 'Q', 'R', 'S'];
    const overlap = clamp(params.overlap ?? 1.08, 0.45, 1.5);
    const cells = params.showCells ? [] : null;
    for (let f = 0; f < 4; f++) {
      const ring = sphericalVoronoiRing(coneU, f, overlap, 2);
      specs.push({ pts: ring, closed: true, color: f, label: `${names[f]} sphere cell`, widthScale: 1 });
      if (cells) cells.push(sphericalVoronoiRing(coneU, f, 1.0, 0));
    }
    return { specs, cells };
  }

  if (mode === 'bands') {
    const fam = params.family || 'great';
    const count = clamp(Math.round(params.count || 3), 2, 8);
    const tilt = params.tilt ?? 28;
    const spin = params.spin ?? 18;
    const offset = params.offset ?? 0;

    if (fam === 'great') {
      // Symmetrically tilted great circles on S^2
      const normals = [];
      if (count === 2) {
        normals.push([0, 0, 1], [1, 0, 0]);
      } else if (count === 3) {
        // 3 mutually orthogonal great circles (octahedral spherical weave!)
        normals.push([0, 0, 1], [1, 0, 0], [0, 1, 0]);
      } else if (count === 4) {
        // 4 cuboctahedral great circles (normals = cube diagonals)
        const s = 1 / Math.sqrt(3);
        normals.push([s, s, s], [-s, -s, s], [s, -s, -s], [-s, s, -s]);
      } else {
        // Equator + fan of (count - 1) tilted great circles
        normals.push([0, 0, 1]);
        const incl = (58 + offset * 0.6) * DEG;
        for (let k = 0; k < count - 1; k++) {
          const az = (PI * k) / (count - 1);
          normals.push([Math.sin(incl) * Math.cos(az), Math.sin(incl) * Math.sin(az), Math.cos(incl)]);
        }
      }
      const rad = clamp(90 + offset * 0.7, 45, 90) * DEG;
      normals.forEach((n0, i) => {
        const n = rotAxis(n0, tilt, spin);
        specs.push({
          pts: sphereCircle(n, rad, 84),
          closed: true,
          color: i % 4,
          label: `Circle ${i + 1}`,
          widthScale: count > 4 ? 0.8 : 0.95,
        });
      });
    } else if (fam === 'lat') {
      // Parallel latitude rings perpendicular to tilted axis
      const axis = rotAxis([0, 0, 1], tilt, spin);
      for (let i = 0; i < count; i++) {
        const frac = (i + 1) / (count + 1); // (0, 1)
        const latDeg = clamp(-75 + 150 * frac + offset * 0.6, -82, 82);
        const colatRad = (90 - latDeg) * DEG;
        specs.push({
          pts: sphereCircle(axis, colatRad, 76),
          closed: true,
          color: i % 4,
          label: `Lat ${latDeg >= 0 ? '+' : ''}${Math.round(latDeg)}°`,
          widthScale: count > 5 ? 0.76 : 0.92,
        });
      }
    } else if (fam === 'grid') {
      // Globe lat-lon grid: meridians + parallels
      const nPar = Math.max(2, Math.min(5, Math.floor(count * 0.6) + 1));
      const nMer = Math.max(2, Math.min(6, count));
      const axis = rotAxis([0, 0, 1], tilt, spin);
      for (let i = 0; i < nPar; i++) {
        const latDeg = clamp(-65 + (130 * (i + 0.5)) / nPar + offset * 0.5, -80, 80);
        specs.push({
          pts: sphereCircle(axis, (90 - latDeg) * DEG, 72),
          closed: true,
          color: 0,
          label: i === 0 ? `${nPar} parallels` : '',
          widthScale: 0.72,
        });
      }
      for (let j = 0; j < nMer; j++) {
        const az = (PI * j) / nMer;
        const n = rotAxis([Math.cos(az), Math.sin(az), 0], tilt, spin);
        specs.push({
          pts: sphereCircle(n, 90 * DEG, 76),
          closed: true,
          color: j % 2 === 0 ? 1 : 2,
          label: j === 0 ? `${nMer} meridians` : '',
          widthScale: 0.72,
        });
      }
    } else {
      // 'caps': Equator + two symmetric polar rings (plus optional mid-rings if count > 3)
      const axis = rotAxis([0, 0, 1], tilt, spin);
      const capDeg = clamp(38 + offset * 0.8, 12, 76);
      specs.push({ pts: sphereCircle(axis, 90 * DEG, 84), closed: true, color: 0, label: 'Equator', widthScale: 1 });
      specs.push({ pts: sphereCircle(axis, capDeg * DEG, 72), closed: true, color: 1, label: `North ${Math.round(capDeg)}°`, widthScale: 0.95 });
      specs.push({ pts: sphereCircle([-axis[0], -axis[1], -axis[2]], capDeg * DEG, 72), closed: true, color: 2, label: `South ${Math.round(capDeg)}°`, widthScale: 0.95 });
      if (count >= 4) {
        const mid = clamp((capDeg + 90) * 0.5, 25, 84);
        specs.push({ pts: sphereCircle(axis, mid * DEG, 72), closed: true, color: 3, label: `Mid ±${Math.round(90 - mid)}°`, widthScale: 0.78 });
        specs.push({ pts: sphereCircle([-axis[0], -axis[1], -axis[2]], mid * DEG, 72), closed: true, color: 3, label: '', widthScale: 0.78 });
      }
    }
    return { specs, cells: null };
  }

  if (mode === 'waves') {
    const style = params.style || 'tennis';
    const lobes = clamp(Math.round(params.lobes || 2), 1, 6);
    const amp = clamp(params.amp ?? 0.52, 0.05, 0.95);
    const strands = clamp(Math.round(params.strands || 2), 1, 4);
    const phase = (params.phase ?? 15) * DEG;
    const tilt = params.tilt ?? 18;

    for (let s = 0; s < strands; s++) {
      const ph = phase + (TAU * s) / (strands * Math.max(1, lobes));
      const pts = [];
      let closed = true;

      if (style === 'tennis') {
        // Exact constant-radius generalized tennis-ball seam on S^2!
        const c = amp * 0.85;
        const k = Math.max(2, lobes);
        const N = 120;
        for (let i = 0; i < N; i++) {
          const t = (TAU * i) / N;
          const x = Math.sin(t) + c * Math.sin((2 * k - 1) * t);
          const y = Math.cos(t) - c * Math.cos((2 * k - 1) * t);
          const z = 2 * Math.sqrt(c) * Math.cos(k * t);
          // Rotate by strand phase around Z, then tilt
          const cp = Math.cos(ph), sp = Math.sin(ph);
          const v = unit3([cp * x - sp * y, sp * x + cp * y, z]);
          pts.push(rotAxis(v, tilt, 0));
        }
      } else if (style === 'wave') {
        // Equatorial sine wave: latitude = A * sin(k * lon + ph)
        const latMax = amp * 76 * DEG;
        const N = 120;
        const latShift = strands > 1 ? ((s / (strands - 1)) - 0.5) * 26 * DEG : 0;
        for (let i = 0; i < N; i++) {
          const lon = (TAU * i) / N;
          const lat = clamp(latShift + latMax * Math.sin(lobes * lon + ph), -84 * DEG, 84 * DEG);
          const cl = Math.cos(lat);
          pts.push(rotAxis([cl * Math.cos(lon), cl * Math.sin(lon), Math.sin(lat)], tilt, 0));
        }
      } else if (style === 'spiral') {
        // Pole-to-pole loxodrome spiral strands (open curves!)
        closed = false;
        const turns = lobes * 0.65 + amp * 1.4;
        const N = 110;
        const baseLon = phase + (TAU * s) / strands;
        for (let i = 0; i <= N; i++) {
          const u = (i / N) * 2 - 1; // -1 .. 1
          const lat = u * 80 * DEG;
          const lon = baseLon + u * PI * turns;
          const cl = Math.cos(lat);
          pts.push(rotAxis([cl * Math.cos(lon), cl * Math.sin(lon), Math.sin(lat)], tilt, 0));
        }
      } else {
        // 'rose': Spherical rose / Viviani loop (colatitude oscillates around 90 deg or polar rosette)
        const N = 128;
        const k = Math.max(2, lobes);
        const maxR = (28 + 56 * amp) * DEG;
        const rotZ = phase + (TAU * s) / strands;
        for (let i = 0; i < N; i++) {
          const t = (TAU * i) / N;
          // Spherical rhodonea curve: colatitude = maxR * (0.52 + 0.48 * cos(k * t))
          const colat = maxR * (0.5 + 0.48 * Math.cos(k * t));
          const lon = t + rotZ;
          const sc = Math.sin(colat);
          pts.push(rotAxis([sc * Math.cos(lon), sc * Math.sin(lon), Math.cos(colat)], tilt, 0));
        }
      }
      specs.push({
        pts,
        closed,
        color: s % 4,
        label: `Strand ${s + 1}`,
        widthScale: strands >= 3 ? 0.82 : 0.96,
      });
    }
    return { specs, cells: null };
  }

  if (mode === 'draw') {
    const strokes = Array.isArray(params.strokes) ? params.strokes : [];
    strokes.forEach((st, i) => {
      if (st.kind === 'circle' && st.center) {
        specs.push({
          pts: sphereCircle(st.center, clamp(st.radiusDeg || 32, 4, 88) * DEG, 72),
          closed: true,
          color: (st.color | 0) & 3,
          label: `Circle ${i + 1}`,
          widthScale: 1,
          strokeIndex: i,
        });
      } else if (st.kind === 'free' && Array.isArray(st.pts) && st.pts.length >= 2) {
        specs.push({
          pts: st.pts.map(unit3),
          closed: !!st.closed && st.pts.length >= 3,
          color: (st.color | 0) & 3,
          label: `Stroke ${i + 1}`,
          widthScale: 1,
          strokeIndex: i,
        });
      }
    });
    return { specs, cells: null };
  }

  return { specs, cells: null };
}

/**
 * Compute intrinsic (hyperbolic or Euclidean) disk-metric circles around each cone point P, Q, R, S,
 * and project them onto the smooth sphere Sm!
 */
function buildDiskConeCircles(state, Sm, params) {
  const flat = state.orders.every((n) => n === 2);
  const kind = flat ? 'E' : 'H';
  const home = flat
    ? (() => { const K = layout(state); return [K.X(0), K.X(1), K.Y(0), K.Y(1)]; })()
    : fourConeCentered(state.orders, state.L, state.tw, { commas: NO_COMMAS }).home.map(onH);

  // Map UI radius slider (8..85 deg) to intrinsic metric distance
  const baseDist = flat
    ? 0.08 + ((params.radius - 8) / 77) * 1.15
    : 0.14 + ((params.radius - 8) / 77) * 2.15;

  const scales = [params.s0 ?? 1, params.s1 ?? 1, params.s2 ?? 1, params.s3 ?? 1];
  const ringCount = clamp(Math.round(params.rings || 1), 1, 3);
  const ringFracs = ringCount === 1 ? [1] : ringCount === 2 ? [1, 0.56] : [1, 0.68, 0.38];
  const names = ['P', 'Q', 'R', 'S'];

  const curves = [];
  const sphereCurves = [];
  const allSamples = [];

  for (let f = 0; f < 4; f++) {
    const slot = state.perm.indexOf(f);
    const order = state.orders[slot];
    const center = home[slot];
    const Fi = flat ? null : slideFrom0(center);

    for (let rIdx = 0; rIdx < ringFracs.length; rIdx++) {
      const dist = Math.max(0.05, baseDist * scales[f] * ringFracs[rIdx]);
      const nSteps = Math.max(20, Math.round(72 / order));
      // Fundamental arc [0 .. 2*pi/order] around `center`! Tiled by Gamma, all `order` tiles at `center` join into a full circle!
      const pairPts = new Array(nSteps + 1);
      for (let i = 0; i <= nSteps; i++) {
        const ang = (TAU * i) / (order * nSteps);
        if (flat) {
          pairPts[i] = [center[0] + dist * Math.cos(ang), center[1] + dist * Math.sin(ang), 1];
        } else {
          const sh = Math.sinh(dist), ch = Math.cosh(dist);
          pairPts[i] = onH(app3(Fi, [sh * Math.cos(ang), sh * Math.sin(ang), ch]));
        }
      }
      const { chunks, samples } = chunkPairPoints(pairPts, kind);
      for (const s of samples) allSamples.push(s);

      // Trace onto the smooth sphere S^2
      const sPts = [];
      for (let i = 0; i < pairPts.length - 1; i++) {
        const seg = Sm.trace(pairPts[i], pairPts[i + 1], 1);
        for (let k = i && sPts.length ? 3 : 0; k < seg.length; k++) sPts.push(seg[k]);
      }
      const sphereFloat = Float32Array.from(sPts);

      const widthScale = rIdx === 0 ? 1 : 0.72;
      curves.push({
        color: f,
        chunks,
        closed: true,
        widthScale,
        label: rIdx === 0 ? `${names[f]} (r=${dist.toFixed(2)})` : '',
        monodromy: { type: 'collar', order, feature: f, length: 0 },
      });
      sphereCurves.push({ color: f, points: sphereFloat, closed: true, widthScale });
    }
  }

  const tiler = createGroupTiler(state, allSamples);
  return { kind, mode: 'cones', curves, sphereCurves, cellChunks: null, tiler, nativeChain: null };
}

/**
 * Compute classic intrinsic Voronoi chainmail (reusing pqrs-pillows/src/chainmail.js with live overlap/own!).
 */
function buildIntrinsicVoronoi(state, Sm, params) {
  const overlap = clamp(params.overlap ?? 1.08, 0.45, 1.5);
  const C = chainmailOf(state, { overlap, link: false });
  const sphereCurves = [];
  const curves = [];
  const names = ['P', 'Q', 'R', 'S'];

  for (let f = 0; f < 4; f++) {
    const cone = C.cones[f];
    if (!cone || cone.ring.length < 3) continue;
    // Project one fundamental turn (0 .. turn) onto the smooth sphere
    const ring = cone.fine && cone.fine.length >= 3 ? cone.fine : cone.ring;
    const turn = Math.round(ring.length / cone.order);
    const pts = [];
    for (let i = 0; i < turn; i++) {
      const seg = Sm.trace(ring[i], ring[(i + 1) % ring.length], 1);
      for (let k = i && pts.length ? 3 : 0; k < seg.length; k++) pts.push(seg[k]);
    }
    sphereCurves.push({ color: f, points: Float32Array.from(pts), closed: true, widthScale: 1 });
    curves.push({
      color: f,
      label: `${names[f]}${cone.order}`,
      monodromy: { type: 'collar', order: cone.order, feature: f, length: 0 },
    });
  }

  return {
    kind: C.kind,
    mode: 'voronoi',
    curves,
    sphereCurves,
    cellChunks: null,
    tiler: null,
    nativeChain: C,
    showCells: !!params.showCells,
  };
}

/**
 * Main entry: compute the complete pattern model for `(state, Sm, mode, params)`.
 * Returns:
 *   {
 *     kind: 'H' | 'E',
 *     mode,
 *     curves: [{ color, chunks, closed, widthScale, label, monodromy }],
 *     sphereCurves: [{ color, points: Float32Array, closed, widthScale }],
 *     cellChunks: [chunk, ...] | null,
 *     tiler: createGroupTiler | null,
 *     nativeChain: chainmailOf | null,
 *     showCells: boolean,
 *   }
 */
export function computePattern(state, Sm, mode, params) {
  if (mode === 'voronoi' && params.metric === 'disk') {
    return buildIntrinsicVoronoi(state, Sm, params);
  }
  if (mode === 'cones' && params.space === 'disk') {
    return buildDiskConeCircles(state, Sm, params);
  }

  // Spherical-surface modes: define curves directly on S^2, lift to universal cover H^2 / E^2 via sphere-lift.js!
  const lifter = createSphereLifter(state, Sm);
  const { specs, cells } = buildSphereSpec(mode, params, Sm);
  const R = Sm.radius;
  const curves = [];
  const sphereCurves = [];
  const allSamples = [];

  for (const sp of specs) {
    if (!sp.pts || sp.pts.length < 2) continue;
    const lifted = lifter.liftCurve(sp.pts, sp.closed);
    if (!lifted) continue;
    for (const s of lifted.samples) allSamples.push(s);

    // Build 3D sphere polyline (scaled by Sm.radius)
    const rawS = sp.pts;
    const f32 = new Float32Array(rawS.length * 3);
    for (let i = 0; i < rawS.length; i++) {
      f32[3 * i] = R * rawS[i][0];
      f32[3 * i + 1] = R * rawS[i][1];
      f32[3 * i + 2] = R * rawS[i][2];
    }

    curves.push({
      color: sp.color,
      chunks: lifted.chunks,
      closed: sp.closed,
      widthScale: sp.widthScale ?? 1,
      label: sp.label || '',
      monodromy: lifted.monodromy,
    });
    sphereCurves.push({
      color: sp.color,
      points: f32,
      closed: sp.closed,
      widthScale: sp.widthScale ?? 1,
      strokeIndex: sp.strokeIndex ?? -1,
    });
  }

  let cellChunks = null;
  if (cells && cells.length) {
    cellChunks = [];
    for (const cPts of cells) {
      const lifted = lifter.liftCurve(cPts, true, { maxAngle: 0.08, maxDepth: 6 });
      if (lifted) {
        for (const ch of lifted.chunks) cellChunks.push(ch);
      }
    }
  }

  const tiler = createGroupTiler(state, allSamples);
  return {
    kind: lifter.kind,
    mode,
    curves,
    sphereCurves,
    cellChunks,
    tiler,
    nativeChain: null,
    showCells: !!(cells && cells.length),
  };
}
