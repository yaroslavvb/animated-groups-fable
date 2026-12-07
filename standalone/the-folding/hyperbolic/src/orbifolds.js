// orbifolds.js — the hyperbolic orbifolds of the page: each one is a kaleidoscope's cell T doubled along some of its
// sides. Pure: no DOM.
//
// As in The Folding's eight "hinge" groups (src/groupdata/hinge.js): the orbifold is two copies of T, front and back,
// joined along the GLUED sides of T and open along the others, which are its mirrors. Its group G is the subgroup of
// the kaleidoscope's group W made of the words with an even number of reflections in glued sides (index 2; W itself
// when no side is glued: a kaleidoscope, whose tile is its surface).
//
//   a corner of T between two glued sides, angle π/m       a cone point of order m
//   ... between two mirrors                                 a corner point of order m
//   ... between a glued side and a mirror (m even)          a corner point of order m / 2 (none when m = 2)
//
// ORBIFOLDS: the definitions. buildOrbifold(def) -> O with the kaleidoscope K, placed for the page's view.
//   O.inG(cell)         is the cell's element in G
//   O.features          per vertex of T: null | { kind: 'cone' | 'corner', order, label }
//   O.seedOf(preset)    the preset's seed, a point of T

import { makeKaleidoscope, trianglePolygon, lambertPolygon, incentre, middle } from './kaleido.js';
import { form, onSheet, footOn } from './h2.js';

const DEG = Math.PI / 180;

/**
 * A preset names a point of T, the seed of its tile (the tile is the seed's Dirichlet cell):
 *   at: 'centre'              the incentre of a triangle, else the middle of T's largest disc
 *   at: ['side', i, f]        the point of side i at the fraction f of the way from vertex i to vertex i + 1
 *   at: ['mix', [w0, w1, …]]  the vertices of T weighed
 */
export const ORBIFOLDS = [
  {
    id: '237', label: '237', surface: 'sphere', shape: 'triangular pillow',
    topology: 'a sphere with cone points of order 2, 3, 7',
    polygon: () => trianglePolygon(7, 2, 3), glued: [1, 1, 1], turn: 196 * DEG,
    presets: [
      { name: 'Envelope', at: 'centre' },
      { name: 'Kite', at: ['side', 2, 0.5] },
      { name: 'Wedge', at: ['side', 0, 0.5] },
    ],
  },
  {
    id: '2223', label: '2223', surface: 'sphere', shape: 'pillow',
    topology: 'a sphere with cone points of order 2, 2, 2, 3',
    polygon: () => lambertPolygon(3), glued: [1, 1, 1, 1], turn: 45 * DEG,
    presets: [
      { name: 'Envelope', at: 'centre' },
      { name: 'Book', at: ['side', 0, 0.5] },
      { name: 'Hexagon', at: ['mix', [0.5, 0.2, 0.1, 0.2]] },
    ],
  },
  {
    id: '3*4', label: '3∗4', surface: 'disk', shape: 'cone pouch',
    topology: 'a punched sphere with a cone point of order 3; its rim is a mirror with a corner of order 4',
    // T: π/3 at vertex 0 (the cone point), π/2 at vertex 1, π/8 at vertex 2; the side opposite the cone point is the mirror
    polygon: () => trianglePolygon(3, 2, 8), glued: [1, 0, 1], turn: -112 * DEG,
    presets: [
      { name: 'Pouch', at: 'centre' },
      { name: 'Kite', at: ['side', 2, 0.55] },
      { name: 'Fan', at: ['side', 0, 0.55] },
    ],
  },
  {
    id: '*237', label: '∗237', surface: 'disk', shape: 'triangle',
    topology: 'a punched sphere; its rim is a mirror with corners of order 2, 3, 7',
    polygon: () => trianglePolygon(7, 2, 3), glued: [0, 0, 0], turn: 196 * DEG,
    presets: [{ name: 'Triangle', at: 'centre' }],
  },
];
export const BY_ID = new Map(ORBIFOLDS.map((d) => [d.id, d]));
export const DEFAULT_ID = '237';

const built = new Map();
/** The orbifold of a definition (or of its id), with its kaleidoscope; cached. */
export function buildOrbifold(defOrId) {
  const def = typeof defOrId === 'string' ? BY_ID.get(defOrId) : defOrId;
  if (!def) throw new Error('no such orbifold: ' + defOrId);
  if (built.has(def.id)) return built.get(def.id);
  const poly = def.polygon(), k = poly.normals.length, glued = def.glued.map((g) => !!g);
  if (glued.length !== k) throw new Error(`${def.id}: glued must name every side`);
  const K = makeKaleidoscope(poly, { turn: def.turn || 0, centre: (normals, verts) => incentre(normals) || middle(verts) });
  // the kaleidoscope's own middle: K.inCentre for a polygon without an incentre
  const features = [];
  for (let i = 0; i < k; i++) {
    const a = glued[(i + k - 1) % k], b = glued[i], m = poly.orders[i];
    if (a && b) features.push({ kind: 'cone', order: m, label: String(m) });
    else if (!a && !b) features.push({ kind: 'corner', order: m, label: '∗' + m });
    else {
      if (m % 2) throw new Error(`${def.id}: a glued side and a mirror meet at the odd corner ${m}`);
      features.push(m > 2 ? { kind: 'corner', order: m / 2, label: '∗' + m / 2 } : null);
    }
  }
  const anyGlued = glued.some(Boolean);
  const O = {
    ...def, K, glued, features, kaleidoscope: !anyGlued,
    /** area of the orbifold = of a tile */
    area: K.area * (anyGlued ? 2 : 1),
    /** Is the element of this cell (its word) in G: an even number of glued letters. */
    inG(cell) { let p = 0; for (const s of cell.word) if (glued[s]) p ^= 1; return p === 0; },
    seedOf(preset) {
      const at = preset && preset.at ? preset.at : 'centre';
      if (at === 'centre') return K.k === 3 ? [0, 0, 1] : K.inCentre.slice();
      if (at[0] === 'side') {
        const i = at[1], f = at[2], p = K.verts[i], q = K.verts[(i + 1) % k];
        return footOn(K.normals[i], onSheet([p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1]), p[2] + f * (q[2] - p[2])]));
      }
      if (at[0] === 'mix') {
        const s = [0, 0, 0];
        at[1].forEach((w, i) => { s[0] += w * K.verts[i][0]; s[1] += w * K.verts[i][1]; s[2] += w * K.verts[i][2]; });
        return onSheet(s);
      }
      throw new Error('preset: ' + JSON.stringify(at));
    },
  };
  // a seed must keep clear of the mirrors of G and of its cone points (there it has a stabiliser)
  O.clearance = (p) => {
    let d = Infinity;
    for (let i = 0; i < k; i++) if (!glued[i]) d = Math.min(d, Math.asinh(form(p, K.normals[i])));
    for (let i = 0; i < k; i++) if (features[i] && features[i].kind === 'cone') d = Math.min(d, Math.acosh(Math.max(1, -form(p, K.verts[i]))));
    return d;
  };
  built.set(def.id, O);
  return O;
}
