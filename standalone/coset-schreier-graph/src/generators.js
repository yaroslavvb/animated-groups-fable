// generators.js — Exact geometric generator descriptions & curated Tietze-equivalent
// generating sets (including minimal 2-generator sets) for all 61 catalog groups.

import { GEN_PALETTE, analyzeGenerators, applyWord, cyclesOf, parseCosets } from './math.js';
import { buildGroupGeometry, evalWordMatrix } from './tiling.js';

function det3(M) {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

function dirLabel2D(dx, dy) {
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg < 0) deg += 180;
  if (deg >= 179.5 || deg < 0.5) return 'horizontal';
  if (Math.abs(deg - 90) < 0.8) return 'vertical';
  if (Math.abs(deg - 45) < 0.8) return '45° diagonal';
  if (Math.abs(deg - 135) < 0.8) return '135° diagonal';
  if (Math.abs(deg - 60) < 0.8) return '60°';
  if (Math.abs(deg - 120) < 0.8) return '120°';
  if (Math.abs(deg - 30) < 0.8) return '30°';
  if (Math.abs(deg - 150) < 0.8) return '150°';
  return `${Math.round(deg)}°`;
}

function coxeterCornerEdges(group) {
  // For reflection triangles/quads (*632, *238, *532, *2223, ...), label which corners each mirror connects
  if (!group.name.startsWith('*') || !/^\*\d{3,4}$/.test(group.name)) return {};
  const map = {};
  const rels = group.rels.split(',').map((s) => s.trim());
  for (const r of rels) {
    const m = /^\(([a-z])\*([a-z])\)\^(\d+)$/.exec(r);
    if (!m) continue;
    const [, x, y, k] = m;
    (map[x] ||= []).push(Number(k));
    (map[y] ||= []).push(Number(k));
  }
  const out = {};
  for (const [ch, ks] of Object.entries(map)) {
    ks.sort((a, b) => a - b);
    if (ks.length >= 2) out[ch] = `${ks.join('–')} edge`;
  }
  return out;
}

/**
 * Compute exact geometric classification and overlay coordinates for a generator matrix M.
 */
export function describeMatrix(M, geom, opts = {}) {
  const { edgeNote = '' } = opts;

  if (geom.kind === 'euclidean') {
    const [a, b, c, d, tx, ty] = M;
    const det = a * d - b * c;
    if (det > 0) {
      const ang = Math.atan2(c, a);
      if (Math.abs(ang) < 1e-4) {
        const dl = dirLabel2D(tx, ty);
        return {
          kind: 'translation',
          order: null,
          directed: true,
          shortDesc: `${dl} shift`,
          longDesc: `${dl} translation by (${tx.toFixed(2)}, ${ty.toFixed(2)})`,
          overlay: { kind: 'shift', vec: [tx, ty] },
        };
      }
      const rawK = (2 * Math.PI) / Math.abs(ang);
      const k = Math.round(rawK);
      const ord = Math.abs(rawK - k) < 1e-3 && k >= 2 ? k : null;
      const deg = Math.round((ang * 180) / Math.PI);
      const denom = (1 - a) * (1 - d) - b * c;
      const cx = Math.abs(denom) > 1e-7 ? ((1 - d) * tx + b * ty) / denom : 0;
      const cy = Math.abs(denom) > 1e-7 ? (c * tx + (1 - a) * ty) / denom : 0;
      const shortDesc = ord === 2 ? 'half-turn' : ord ? `${ord}-fold turn` : `${deg}° turn`;
      const longDesc = ord === 2
        ? '180° half-turn rotation'
        : ord
          ? `${ord}-fold rotation (${Math.abs(deg)}°)`
          : `${deg}° rotation`;
      return {
        kind: 'rotation',
        order: ord,
        directed: ord !== 2,
        shortDesc,
        longDesc,
        overlay: { kind: 'point', center: [cx, cy], order: ord },
      };
    }

    // Orientation-reversing: reflection or glide
    const c1 = [a + 1, c];
    const c2 = [b, 1 - a];
    const v = Math.hypot(c1[0], c1[1]) >= Math.hypot(c2[0], c2[1]) ? c1 : c2;
    const vLen = Math.hypot(v[0], v[1]) || 1;
    const dx = v[0] / vLen;
    const dy = v[1] / vLen;
    const nx = -dy;
    const ny = dx;
    const s = tx * dx + ty * dy;
    const tPerp = tx * nx + ty * ny;
    const px = 0.5 * tPerp * nx;
    const py = 0.5 * tPerp * ny;
    const dl = dirLabel2D(dx, dy);

    if (Math.abs(s) < 1e-4) {
      const extra = edgeNote ? `, ${edgeNote}` : '';
      return {
        kind: 'reflection',
        order: 2,
        directed: false,
        shortDesc: edgeNote ? `mirror (${edgeNote})` : `${dl} mirror`,
        longDesc: `${dl} mirror reflection${extra}`,
        overlay: { kind: 'line', p: [px, py], d: [dx, dy], glide: false },
      };
    }
    return {
      kind: 'glide',
      order: null,
      directed: true,
      shortDesc: `${dl} glide`,
      longDesc: `${dl} glide reflection`,
      overlay: { kind: 'line', p: [px, py], d: [dx, dy], glide: true, s },
    };
  }

  // 3x3 matrix: hyperbolic SO(2,1) or polyhedral O(3)
  let ord = null;
  let pow = geom.idMat();
  for (let k = 1; k <= 12; k++) {
    pow = geom.mul(M, pow);
    if (geom.errFn(pow) < 1e-4) {
      ord = k;
      break;
    }
  }
  const det = det3(M);

  if (geom.kind === 'hyperbolic') {
    const m3v = (A, v) => [
      A[0] * v[0] + A[1] * v[1] + A[2] * v[2],
      A[3] * v[0] + A[4] * v[1] + A[5] * v[2],
      A[6] * v[0] + A[7] * v[1] + A[8] * v[2],
    ];
    if (det > 0) {
      if (ord !== null) {
        let sum = [0, 0, 0];
        let p = [0, 0, 1];
        for (let k = 0; k < ord; k++) {
          sum = [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]];
          p = m3v(M, p);
        }
        const nrm = Math.sqrt(Math.max(1e-12, sum[2] * sum[2] - sum[0] * sum[0] - sum[1] * sum[1]));
        const v = [sum[0] / nrm, sum[1] / nrm, sum[2] / nrm];
        const center = [v[0] / (1 + v[2]), v[1] / (1 + v[2])];
        return {
          kind: 'rotation',
          order: ord,
          directed: ord !== 2,
          shortDesc: ord === 2 ? 'half-turn' : `${ord}-fold turn`,
          longDesc: ord === 2 ? '180° hyperbolic half-turn' : `${ord}-fold hyperbolic rotation (${Math.round(360 / ord)}°)`,
          overlay: { kind: 'point', center, order: ord },
        };
      }
      return {
        kind: 'translation',
        order: null,
        directed: true,
        shortDesc: 'hyp. shift',
        longDesc: 'hyperbolic translation along geodesic axis',
        overlay: null,
      };
    }

    if (ord === 2) {
      // Reflection normal n proportional to (u - M u) for spacelike/timelike u
      let n = [0, 0, 0];
      for (const u of [[0, 0, 1], [0.4, 0.1, Math.sqrt(1.17)], [0.1, 0.4, Math.sqrt(1.17)]]) {
        const mu = m3v(M, u);
        const diff = [u[0] - mu[0], u[1] - mu[1], u[2] - mu[2]];
        const norm2 = diff[0] * diff[0] + diff[1] * diff[1] - diff[2] * diff[2];
        if (norm2 > 1e-6) {
          const s = Math.sqrt(norm2);
          n = [diff[0] / s, diff[1] / s, diff[2] / s];
          break;
        }
      }
      // Intersect n[0]*x + n[1]*y = n[2] with unit circle x^2 + y^2 = 1
      const l2 = n[0] * n[0] + n[1] * n[1];
      let p1 = null;
      let p2 = null;
      if (l2 > 1e-8) {
        const d0 = n[2] / l2;
        const bx = n[0] * d0;
        const by = n[1] * d0;
        const h = Math.sqrt(Math.max(0, 1 - bx * bx - by * by));
        const tx = -n[1] / Math.sqrt(l2);
        const ty = n[0] / Math.sqrt(l2);
        p1 = [bx + h * tx, by + h * ty];
        p2 = [bx - h * tx, by - h * ty];
      }
      return {
        kind: 'reflection',
        order: 2,
        directed: false,
        shortDesc: edgeNote ? `mirror (${edgeNote})` : 'mirror',
        longDesc: edgeNote ? `hyperbolic mirror (${edgeNote})` : 'hyperbolic mirror reflection',
        overlay: p1 && p2 ? { kind: 'hyp-line', p1, p2 } : null,
      };
    }

    return {
      kind: 'glide',
      order: null,
      directed: true,
      shortDesc: 'glide',
      longDesc: 'hyperbolic glide reflection',
      overlay: null,
    };
  }

  // Polyhedral O(3)
  const m3v = (A, v) => [
    A[0] * v[0] + A[1] * v[1] + A[2] * v[2],
    A[3] * v[0] + A[4] * v[1] + A[5] * v[2],
    A[6] * v[0] + A[7] * v[1] + A[8] * v[2],
  ];
  if (det > 0 && ord) {
    let best = [0, 0, 1];
    let bestLen = -1;
    for (const u of [[0, 0, 1], [1, 0, 0], [0, 1, 0], [0.3, 0.5, 0.8]]) {
      let sum = [0, 0, 0];
      let p = u;
      for (let k = 0; k < ord; k++) {
        sum = [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]];
        p = m3v(M, p);
      }
      const len = Math.hypot(sum[0], sum[1], sum[2]);
      if (len > bestLen) {
        bestLen = len;
        best = [sum[0] / (len || 1), sum[1] / (len || 1), sum[2] / (len || 1)];
      }
    }
    return {
      kind: 'rotation',
      order: ord,
      directed: ord !== 2,
      shortDesc: ord === 2 ? 'half-turn' : `${ord}-fold axis`,
      longDesc: ord === 2 ? '180° spherical half-turn' : `${ord}-fold spherical rotation (${Math.round(360 / ord)}°)`,
      overlay: { kind: 'sphere-axis', axis: best, order: ord },
    };
  }
  if (det < 0 && ord === 2) {
    let n = [0, 0, 1];
    let bestLen = -1;
    for (const u of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      const mu = m3v(M, u);
      const d = [u[0] - mu[0], u[1] - mu[1], u[2] - mu[2]];
      const len = Math.hypot(d[0], d[1], d[2]);
      if (len > bestLen) {
        bestLen = len;
        n = [d[0] / (len || 1), d[1] / (len || 1), d[2] / (len || 1)];
      }
    }
    return {
      kind: 'reflection',
      order: 2,
      directed: false,
      shortDesc: edgeNote ? `mirror (${edgeNote})` : 'mirror plane',
      longDesc: edgeNote ? `spherical mirror (${edgeNote})` : 'spherical mirror plane',
      overlay: { kind: 'sphere-mirror', normal: n },
    };
  }
  return {
    kind: 'rotoreflection',
    order: ord,
    directed: true,
    shortDesc: ord ? `${ord}-fold rotorefl.` : 'rotoreflection',
    longDesc: ord ? `${ord}-fold rotoreflection` : 'spherical rotoreflection',
    overlay: null,
  };
}

// Curated alternative generating sets (all Tietze-verified by math.test.js)
const ALT_SETS = {
  // Wallpaper
  'wp:*632': [
    { id: '2gen', label: '2-gen: 6-fold + mirror', specs: [{ gen: 'r', word: 'ca' }, { gen: 'm', word: 'b' }] },
    { id: 'rot2m', label: '2 rotations + mirror', specs: [{ gen: 'r', word: 'ca' }, { gen: 's', word: 'bc' }, { gen: 'm', word: 'a' }] },
  ],
  'wp:*442': [
    { id: 'rot2m', label: '2 rotations + mirror', specs: [{ gen: 'r', word: 'ac' }, { gen: 's', word: 'bc' }, { gen: 'm', word: 'a' }] },
    { id: 'r4r2m', label: '4-fold + half-turn + mirror', specs: [{ gen: 'r', word: 'ac' }, { gen: 'h', word: 'ab' }, { gen: 'm', word: 'b' }] },
  ],
  'wp:*333': [
    { id: 'rot2m', label: '2 rotations + mirror', specs: [{ gen: 'r', word: 'ab' }, { gen: 's', word: 'bc' }, { gen: 'm', word: 'a' }] },
  ],
  'wp:632': [
    { id: 'r6r3', label: '6-fold + 3-fold', specs: [{ gen: 'r', word: 'ab' }, { gen: 'b', word: 'b' }] },
    { id: 'r6r2', label: '6-fold + half-turn', specs: [{ gen: 'r', word: 'ab' }, { gen: 'a', word: 'a' }] },
  ],
  'wp:442': [
    { id: 'two4', label: 'Two 4-folds', specs: [{ gen: 'b', word: 'b' }, { gen: 'r', word: 'ab' }] },
  ],
  'wp:333': [
    { id: 'two3', label: 'Two 3-folds', specs: [{ gen: 'a', word: 'a' }, { gen: 'r', word: 'ad' }] },
  ],
  'wp:4*2': [
    { id: 'rotg', label: '4-fold + glide', specs: [{ gen: 'b', word: 'b' }, { gen: 'g', word: 'ab' }] },
  ],
  'wp:3*3': [
    { id: 'rotg', label: '3-fold + glide', specs: [{ gen: 'b', word: 'b' }, { gen: 'g', word: 'ab' }] },
  ],
  'wp:o': [
    { id: 'shear', label: 'Sheared lattice basis', specs: [{ gen: 'a', word: 'a' }, { gen: 's', word: 'ac' }] },
  ],
  'wp:2222': [
    { id: 'shifts', label: '2 shifts + half-turn', specs: [{ gen: 't', word: 'ac' }, { gen: 'u', word: 'bc' }, { gen: 'a', word: 'a' }] },
  ],
  'wp:*2222': [
    { id: 'shifts', label: '2 shifts + 2 mirrors', specs: [{ gen: 't', word: 'ab' }, { gen: 'u', word: 'cd' }, { gen: 'a', word: 'a' }, { gen: 'c', word: 'c' }] },
  ],
  'wp:**': [
    { id: 'shiftm', label: 'Shift + 2 mirrors', specs: [{ gen: 't', word: 'ab' }, { gen: 'c', word: 'c' }, { gen: 'a', word: 'a' }] },
  ],
  'wp:xx': [
    { id: 'shiftg', label: 'Shift + glide', specs: [{ gen: 't', word: 'ac' }, { gen: 'a', word: 'a' }] },
  ],
  'wp:*x': [
    { id: 'glidem', label: 'Glide + mirror', specs: [{ gen: 'g', word: 'ac' }, { gen: 'c', word: 'c' }] },
  ],
  'wp:22x': [
    { id: 'rotg', label: 'Half-turn + glide', specs: [{ gen: 'r', word: 'ac' }, { gen: 'a', word: 'a' }] },
  ],
  'wp:22*': [
    { id: 'min3', label: '3-gen: 2 half-turns + mirror', specs: [{ gen: 'a', word: 'a' }, { gen: 'b', word: 'b' }, { gen: 'c', word: 'c' }] },
    { id: 'shiftm', label: 'Half-turn + 2 mirrors', specs: [{ gen: 'r', word: 'ac' }, { gen: 'b', word: 'b' }, { gen: 'c', word: 'c' }] },
  ],
  'wp:2*22': [
    { id: 'min3', label: '3-gen: half-turn + 2 mirrors', specs: [{ gen: 'a', word: 'a' }, { gen: 'b', word: 'b' }, { gen: 'c', word: 'c' }] },
    { id: 'shiftm', label: 'Shift + 2 mirrors', specs: [{ gen: 't', word: 'ab' }, { gen: 'a', word: 'a' }, { gen: 'c', word: 'c' }] },
  ],

  // Hyperbolic
  'hyperbolic:*238': [
    { id: '2gen', label: '2-gen: 8-fold + mirror', specs: [{ gen: 'r', word: 'bc' }, { gen: 'm', word: 'a' }] },
    { id: 'rot2m', label: '2 rotations + mirror', specs: [{ gen: 'r', word: 'bc' }, { gen: 's', word: 'ca' }, { gen: 'm', word: 'a' }] },
  ],
  'hyperbolic:*237': [
    { id: '2gen', label: '2-gen: 7-fold + mirror', specs: [{ gen: 'r', word: 'bc' }, { gen: 'm', word: 'a' }] },
    { id: '2gen3', label: '2-gen: 3-fold + mirror', specs: [{ gen: 'r', word: 'ca' }, { gen: 'm', word: 'b' }] },
  ],
  'hyperbolic:*245': [
    { id: '2gen', label: '2-gen: 4-fold + mirror', specs: [{ gen: 'r', word: 'ca' }, { gen: 'm', word: 'b' }] },
    { id: 'rot2m', label: '2 rotations + mirror', specs: [{ gen: 'r', word: 'bc' }, { gen: 's', word: 'ca' }, { gen: 'm', word: 'a' }] },
  ],
  'hyperbolic:*334': [
    { id: '2gen', label: '2-gen: mirror + glide', specs: [{ gen: 'm', word: 'a' }, { gen: 'g', word: 'bac' }] },
    { id: 'rot2m', label: '2 rotations + mirror', specs: [{ gen: 'r', word: 'bc' }, { gen: 's', word: 'ab' }, { gen: 'm', word: 'a' }] },
  ],
  'hyperbolic:*335': [
    { id: '2gen', label: '2-gen: mirror + glide', specs: [{ gen: 'm', word: 'a' }, { gen: 'g', word: 'bac' }] },
    { id: 'rot2m', label: '2 rotations + mirror', specs: [{ gen: 'r', word: 'bc' }, { gen: 's', word: 'ab' }, { gen: 'm', word: 'a' }] },
  ],
  'hyperbolic:238': [
    { id: 'r8r2', label: '8-fold + half-turn', specs: [{ gen: 'a', word: 'a' }, { gen: 'r', word: 'ad' }] },
    { id: 'r3r2', label: '3-fold + half-turn', specs: [{ gen: 'b', word: 'b' }, { gen: 'r', word: 'ad' }] },
  ],
  'hyperbolic:237': [
    { id: 'r3r2', label: '3-fold + half-turn', specs: [{ gen: 'a', word: 'a' }, { gen: 'r', word: 'ad' }] },
  ],
  'hyperbolic:245': [
    { id: 'r5r2', label: '5-fold + half-turn', specs: [{ gen: 'a', word: 'a' }, { gen: 'r', word: 'ad' }] },
  ],
  'hyperbolic:334': [
    { id: 'r4r3', label: '4-fold + 3-fold', specs: [{ gen: 'a', word: 'a' }, { gen: 'r', word: 'ad' }] },
  ],
  'hyperbolic:335': [
    { id: 'r5r3', label: '5-fold + 3-fold', specs: [{ gen: 'a', word: 'a' }, { gen: 'r', word: 'ad' }] },
  ],
  'hyperbolic:*2223': [
    { id: 'rotm', label: '2 half-turns + 2 mirrors', specs: [{ gen: 'r', word: 'ac' }, { gen: 's', word: 'bd' }, { gen: 'a', word: 'a' }, { gen: 'd', word: 'd' }] },
  ],
  'hyperbolic:*2225': [
    { id: 'rotm', label: '2 half-turns + 2 mirrors', specs: [{ gen: 'r', word: 'ac' }, { gen: 's', word: 'bd' }, { gen: 'a', word: 'a' }, { gen: 'd', word: 'd' }] },
  ],
  'hyperbolic:*2233': [
    { id: 'rot2m', label: '2 rotations + mirror', specs: [{ gen: 'r', word: 'ac' }, { gen: 's', word: 'ad' }, { gen: 'm', word: 'b' }] },
  ],
  'hyperbolic:2223': [
    { id: 'three2', label: '3 half-turns', specs: [{ gen: 'e', word: 'e' }, { gen: 'u', word: 'de' }, { gen: 'v', word: 'db' }] },
    { id: 'r3two2', label: '3-fold + 2 half-turns', specs: [{ gen: 'c', word: 'c' }, { gen: 'e', word: 'e' }, { gen: 'u', word: 'de' }] },
  ],
  'hyperbolic:2225': [
    { id: 'three2', label: '3 half-turns', specs: [{ gen: 'b', word: 'b' }, { gen: 'e', word: 'e' }, { gen: 'u', word: 'db' }] },
    { id: 'r5two2', label: '5-fold + 2 half-turns', specs: [{ gen: 'b', word: 'b' }, { gen: 'e', word: 'e' }, { gen: 'r', word: 'de' }] },
  ],
  'hyperbolic:2233': [
    { id: 'two2r3', label: '2 half-turns + 3-fold', specs: [{ gen: 'b', word: 'b' }, { gen: 'f', word: 'f' }, { gen: 'u', word: 'db' }] },
    { id: 'r2two3', label: 'Half-turn + two 3-folds', specs: [{ gen: 'b', word: 'b' }, { gen: 'f', word: 'f' }, { gen: 'r', word: 'df' }] },
  ],

  // Polyhedral
  'polyhedral:*532': [
    { id: '2gen', label: '2-gen: 5-fold + mirror', specs: [{ gen: 'r', word: 'ab' }, { gen: 'm', word: 'c' }] },
    { id: '2gen3', label: '2-gen: 3-fold + mirror', specs: [{ gen: 'r', word: 'ac' }, { gen: 'm', word: 'b' }] },
  ],
  'polyhedral:*432': [
    { id: '2gen', label: '2-gen: 4-fold + mirror', specs: [{ gen: 'r', word: 'ab' }, { gen: 'm', word: 'c' }] },
    { id: 'rot2m', label: '2 rotations + mirror', specs: [{ gen: 'r', word: 'ab' }, { gen: 's', word: 'bc' }, { gen: 'm', word: 'a' }] },
  ],
  'polyhedral:*332': [
    { id: '2gen', label: '2-gen: 3-fold + mirror', specs: [{ gen: 'r', word: 'ac' }, { gen: 'm', word: 'b' }] },
  ],
  'polyhedral:3*2': [
    { id: '2gen', label: '2-gen: 3-fold + mirror', specs: [{ gen: 'r', word: 'c' }, { gen: 'm', word: 'a' }] },
  ],
  'polyhedral:332': [
    { id: 'r2r3', label: 'Half-turn + 3-fold', specs: [{ gen: 'a', word: 'a' }, { gen: 'r', word: 'ad' }] },
  ],
  'polyhedral:432': [
    { id: 'r4r3', label: '4-fold + 3-fold', specs: [{ gen: 'c', word: 'c' }, { gen: 'r', word: 'cb' }] },
    { id: 'r2r3', label: 'Half-turn + 3-fold', specs: [{ gen: 'b', word: 'b' }, { gen: 'r', word: 'cb' }] },
  ],
  'polyhedral:532': [
    { id: 'r5r2', label: '5-fold + half-turn', specs: [{ gen: 'c', word: 'c' }, { gen: 'r', word: 'cb' }] },
    { id: 'r3r2', label: '3-fold + half-turn', specs: [{ gen: 'd', word: 'd' }, { gen: 'r', word: 'cb' }] },
  ],

  // Frieze
  'frieze:*22∞': [
    { id: 'rmm', label: 'Half-turn + 2 mirrors', specs: [{ gen: 'r', word: 'ab' }, { gen: 'a', word: 'a' }, { gen: 'c', word: 'c' }] },
    { id: 'rrm', label: '2 half-turns + mirror', specs: [{ gen: 'r', word: 'ab' }, { gen: 's', word: 'ac' }, { gen: 'a', word: 'a' }] },
  ],
  'frieze:2*∞': [
    { id: 'shiftm', label: 'Shift + mirror', specs: [{ gen: 't', word: 'ab' }, { gen: 'a', word: 'a' }] },
  ],
  'frieze:22∞': [
    { id: 'shiftr', label: 'Shift + half-turn', specs: [{ gen: 't', word: 'ab' }, { gen: 'a', word: 'a' }] },
  ],
  'frieze:*∞∞': [
    { id: 'shiftm', label: 'Shift + mirror', specs: [{ gen: 't', word: 'ab' }, { gen: 'a', word: 'a' }] },
  ],
  'frieze:∞*': [
    { id: 'glidem', label: 'Glide + mirror', specs: [{ gen: 'g', word: 'ac' }, { gen: 'a', word: 'a' }] },
  ],
};

// All mirror rosettes *2..*8 admit 2-gen (n-fold + mirror)
for (let n = 2; n <= 8; n++) {
  ALT_SETS[`rosette:*${n}`] = [
    { id: '2gen', label: `2-gen: ${n}-fold + mirror`, specs: [{ gen: 'r', word: 'ab' }, { gen: 'm', word: 'a' }] },
  ];
}

const genSetCache = new Map();

/**
 * Return all available generating sets for a group (index 0 = catalog default).
 * Each generator spec carries geometric descriptions computed from the group realization.
 */
export function getGeneratorSets(group) {
  const cacheKey = `${group.fam}:${group.name}`;
  if (genSetCache.has(cacheKey)) return genSetCache.get(cacheKey);

  const geom = buildGroupGeometry(group);
  const edgeNotes = coxeterCornerEdges(group);
  const baseAnalyzed = analyzeGenerators(group.gens, group.rels, null);

  const enrichSpec = (spec) => {
    const M = evalWordMatrix(spec.word, geom);
    const edgeNote = spec.word.length === 1 ? edgeNotes[spec.word] || '' : '';
    const desc = describeMatrix(M, geom, { edgeNote });
    return { ...spec, ...desc };
  };

  const baseSpecs = baseAnalyzed.map((e) => enrichSpec({ gen: e.gen, word: e.gen }));
  const catalogLabel =
    baseSpecs.length === 1
      ? `Catalog (${baseSpecs[0].gen})`
      : `Catalog (${baseSpecs.map((s) => s.gen).join(', ')})`;

  const sets = [
    {
      id: 'catalog',
      label: catalogLabel,
      isDefault: true,
      specs: baseSpecs,
    },
  ];

  const alts = ALT_SETS[cacheKey] || [];
  for (const alt of alts) {
    sets.push({
      id: alt.id,
      label: alt.label,
      isDefault: false,
      specs: alt.specs.map(enrichSpec),
    });
  }

  genSetCache.set(cacheKey, sets);
  return sets;
}

/**
 * Materialize generator edges + color permutations for a specific subgroup and generating set.
 */
export function buildGenEdgesForSet(group, sub, genSet) {
  const genPerms = sub.genPerms || parseCosets(sub.cosets, group.gens);
  return genSet.specs.map((spec, idx) => {
    const perm = Array.from({ length: sub.n }, (_, i) => applyWord(spec.word, i, genPerms));
    const style = GEN_PALETTE[idx % GEN_PALETTE.length];
    return {
      ...spec,
      perm,
      cycles: cyclesOf(perm),
      stroke: style.stroke,
      dash: style.dash,
    };
  });
}
