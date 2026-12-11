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
//   a corner of T at infinity (m = Infinity, the angle 0)   a cusp between two glued sides; else a corner of the
//                                                           mirror at infinity (kaleido.js: K.cusped)
//
// ORBIFOLDS: the definitions. buildOrbifold(def) -> O with the kaleidoscope K, placed for the page's view.
// defFor({ cones, corners }) -> the definition of any orbifold that is such a doubled cell: one of ORBIFOLDS where it
//                               is one of them, else made here (null where it is not such an orbifold)
//   O.inG(cell)         is the cell's element in G
//   O.features          per vertex of T: null | { kind: 'cone' | 'corner', order, label }
//   O.seedOf(preset)    the preset's seed, a point of T

import { makeKaleidoscope, trianglePolygon, lambertPolygon, tangentialPolygon, polygonVertices, incentre, middle } from './kaleido.js';
import { form, onSheet, footOn, meet } from './h2.js';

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

// ---- any orbifold that is a kaleidoscope's cell doubled ------------------------------------------------------------
// A sphere with cone points is the cell with every side glued (a pillow: front and back). A kaleidoscope is the cell
// with no side glued. Between the two, a disc with cone points inside and one mirror round it is a doubled cell when
// it has a mirror line of its own through all its cone points: the line cuts it into two copies of the cell, front
// and back. Along the line lie the cone points, and at each end of it the mirror: at a corner of the mirror (its
// angle is halved, so the cell has π/2b there for a corner of the order b) or between two corners (a right angle).
// The corners off the line come in pairs, one on each copy. So, going round the cell:
//     the cone points a1 … ak,  the line's end Q,  the corners c1 … cj of one side,  the line's other end P
// with the sides  a1 … ak, ak Q and P a1  glued (they lie on the line) and the sides from Q through the c's to P the
// mirror. The orbifold is  a1 … ak ∗ [b] c1 … cj [b′] cj … c1  (b, b′: the corners on the line, where it ends on one).

const hyperbolicAngles = (orders) => orders.length >= 3 && orders.reduce((sum, m) => sum + 1 / m, 0) < orders.length - 2 - 1e-9;
const wholeOrders = (list) => Array.isArray(list) && list.every((m) => m === Infinity || (Number.isInteger(m) && m >= 2 && m <= 99));
/**
 * Orders written as a signature writes them: side by side, or between dots when one of them has two digits. A point
 * at infinity is `i` in an id (the letter the page types for it) and ∞ where it is read.
 */
const letter = (m) => (m === Infinity ? 'i' : String(m));
const written = (list) => (list.some((m) => m !== Infinity && m > 9) ? list.map(letter).join('.') : list.map(letter).join(''));
const read = (id) => id.replace('*', '∗').replace(/i/g, '∞');
const orderRead = (m) => (m === Infinity ? '∞' : String(m));
/** The points of a sphere in words: its cone points by their orders, and its cusps. */
function pointsRead(orders) {
  const cones = orders.filter((m) => m !== Infinity), cusps = orders.length - cones.length, parts = [];
  if (cones.length) parts.push(`${cones.length === 1 ? 'a cone point' : 'cone points'} of order ${cones.join(', ')}`);
  if (cusps) parts.push(cusps === 1 ? 'a cusp' : `${cusps} cusps`);
  return parts.join(' and ');
}

/**
 * The ways a ring of corners can lie about a mirror line: -> [{ q, p, side }] with q, p the orders of the cell's
 * corners at the line's two ends (2: the line ends between two corners; 2b: on a corner of the order b) and `side`
 * the corners of one side, from Q to P.
 */
function axesOf(corners) {
  const m = corners.length, out = [], same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  if (m === 0) return [{ q: 2, p: 2, side: [] }];
  const rot = (r) => corners.slice(r).concat(corners.slice(0, r));
  for (let r = 0; r < m; r++) {
    const B = rot(r);
    // the line ends between two corners at both ends: B = side, then side backwards
    if (m % 2 === 0) { const h = m / 2, side = B.slice(0, h); if (same(B.slice(h), side.slice().reverse())) out.push({ q: 2, p: 2, side }); }
    // on the corner B[0], and between two corners at the other end
    if (m % 2 === 1) { const h = (m - 1) / 2, side = B.slice(1, 1 + h); if (same(B.slice(1 + h), side.slice().reverse())) out.push({ q: 2 * B[0], p: 2, side }); }
    // on the corner B[0] and on the corner opposite it
    if (m % 2 === 0) { const h = (m - 2) / 2, side = B.slice(1, 1 + h); if (same(B.slice(2 + h), side.slice().reverse())) out.push({ q: 2 * B[0], p: 2 * B[1 + h], side }); }
  }
  return out;
}

/** Are two rings of orders one ring, read from another place or the other way round? */
function sameRing(a, b) {
  const n = a.length;
  if (n !== b.length) return false;
  for (const B of [b, b.slice().reverse()]) for (let r = 0; r < n; r++) if (a.every((x, i) => x === B[(i + r) % n])) return true;
  return false;
}

/**
 * The farthest corner of a cell this module makes may be this far from the cell's middle (hyperbolic). A corner of a
 * high order is what lies far out: 2 3 m from m = 51, 2 2 2 m from m = 21, 2 2 2 2 m from m = 13.
 * Two things grow with it. The tile and its neighbours are found among the cells within three times that of the
 * middle, whose number grows like e to that power (2 3 60, at 2.77: thirty thousand cells, half a second). And the
 * search finds a cell by a product of reflections, as many as sixty of them round a far corner: from about 2.95 on
 * (2 2 2 30) the same cell found by two ways lies a millionth of its distance apart, the search takes it for two,
 * and the two for four. Up to 2.86 no cell was found twice; 2.6 leaves room.
 */
export const RHO_MOST = 2.6;
const reachOf = (orders) => {
  const N = tangentialPolygon(orders).normals;
  if (!orders.includes(Infinity)) return Math.max(...polygonVertices(N).map((v) => Math.acosh(Math.max(1, v[2]))));
  // (a corner at infinity is no point of the plane, and nothing is searched round it: the cells about it are found
  // by going round, each a step from the last. The guard is for the corners in the plane.)
  let far = 0;
  for (let i = 0; i < N.length; i++) if (orders[i] !== Infinity) far = Math.max(far, Math.acosh(Math.max(1, meet(N[(i + N.length - 1) % N.length], N[i])[2])));
  return far;
};

const made = new Map();
/**
 * The definition of the orbifold with the cone points `cones` (their orders) and, where `corners` is a list, one
 * mirror with those corners in their order round it. null where it is not a kaleidoscope's cell doubled, or not
 * hyperbolic. One of ORBIFOLDS where it is one of them (with its own tiles and its print).
 */
export function defFor({ cones = [], corners = null } = {}) {
  if (!wholeOrders(cones) || (corners !== null && !wholeOrders(corners))) return null;
  const id = written(cones) + (corners ? '*' + written(corners) : '');
  if (made.has(id)) return made.get(id);
  const keep = (def) => { made.set(id, def); return def; };
  const sorted = (list) => list.slice().sort((a, b) => (a === b ? 0 : a < b ? -1 : 1));
  let def = null;
  if (corners === null) {
    // a sphere with cone points: three have one shape, and its corners in any order are one pillow
    if (!hyperbolicAngles(cones)) return keep(null);
    const own = BY_ID.get(written(sorted(cones)));
    if (own && own.glued.every(Boolean) && (cones.length === 3 || sameRing(cones, own.id.split('').map(Number)))) return keep(own);
    const orders = cones.length === 3 ? sorted(cones) : cones.slice();
    if (!(reachOf(orders) <= RHO_MOST)) return keep(null);
    def = {
      id, label: read(id), surface: 'sphere', shape: orders.length === 3 ? 'triangular pillow' : 'pillow',
      topology: `a sphere with ${pointsRead(orders)}`,
      polygon: () => tangentialPolygon(orders), glued: orders.map(() => 1), turn: 0,
      presets: [{ name: 'Envelope', at: 'centre' }],
    };
  } else if (!cones.length) {
    if (!hyperbolicAngles(corners)) return keep(null);
    const own = corners.length === 3 ? BY_ID.get('*' + written(sorted(corners))) : null;
    if (own && own.glued.every((g) => !g)) return keep(own);
    const orders = corners.length === 3 ? sorted(corners) : corners.slice();
    if (!(reachOf(orders) <= RHO_MOST)) return keep(null);
    def = {
      id, label: read(id), surface: 'disk', shape: orders.length === 3 ? 'triangle' : 'polygon',
      topology: `a punched sphere; its rim is a mirror with corners of order ${orders.map(orderRead).join(', ')}`,
      polygon: () => tangentialPolygon(orders), glued: orders.map(() => 0), turn: 0,
      presets: [{ name: 'Tile', at: 'centre' }],
    };
  } else {
    const own = BY_ID.get(id);
    if (own) return keep(own);
    for (const ax of axesOf(corners)) {
      const orders = [...cones, ax.q, ...ax.side, ax.p];
      if (!hyperbolicAngles(orders) || !(reachOf(orders) <= RHO_MOST)) continue;
      // sides: cone to cone and the last cone to Q are glued, Q through the side's corners to P the mirror, P to the first cone glued
      const glued = orders.map((_, i) => (i < cones.length || i === orders.length - 1 ? 1 : 0));
      def = {
        id, label: read(id), surface: 'disk', shape: cones.length === 1 ? 'cone pouch' : 'pouch',
        topology: `a punched sphere with ${pointsRead(cones)}; its rim is a mirror${corners.length ? ' with ' + (corners.length === 1 ? 'a corner' : 'corners') + ' of order ' + corners.map(orderRead).join(', ') : ''}`,
        polygon: () => tangentialPolygon(orders), glued, turn: 0,
        presets: [{ name: 'Pouch', at: 'centre' }],
      };
      break;
    }
  }
  return keep(def);
}

const built = new Map();
/** The orbifold of a definition (or of its id), with its kaleidoscope; cached. */
export function buildOrbifold(defOrId) {
  const def = typeof defOrId === 'string' ? BY_ID.get(defOrId) : defOrId;
  if (!def) throw new Error('no such orbifold: ' + defOrId);
  if (built.has(def.id)) return built.get(def.id);
  const poly = def.polygon(), k = poly.normals.length, glued = def.glued.map((g) => !!g);
  if (glued.length !== k) throw new Error(`${def.id}: glued must name every side`);
  // (a polygon that comes with its incircle, tangentialPolygon's, has the circle's middle at the origin: it stays the
  // kaleidoscope's middle, exactly, and the seed of the tile in the middle stands on it. Round such a seed the tile's
  // flaps meet point on point; a seed a millionth off would leave edges a millionth long between them)
  const round = Number.isFinite(poly.inradius);
  const K = makeKaleidoscope(poly, { turn: def.turn || 0, tight: round, centre: (normals, verts) => incentre(normals) || (round ? [0, 0, 1] : middle(verts)) });
  // the kaleidoscope's own middle: K.inCentre for a polygon without an incentre
  const features = [];
  for (let i = 0; i < k; i++) {
    const a = glued[(i + k - 1) % k], b = glued[i], m = poly.orders[i];
    // (m = Infinity, a corner of T at infinity: a cusp between two glued sides, else a corner of the mirror at
    // infinity. `ideal` says so; the order stays Infinity, and half of it is Infinity)
    if (m === Infinity) features.push({ kind: a && b ? 'cone' : 'corner', order: Infinity, label: a && b ? '∞' : '∗∞', ideal: true });
    else if (a && b) features.push({ kind: 'cone', order: m, label: String(m) });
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
      if (at === 'centre') return K.k === 3 || round ? [0, 0, 1] : K.inCentre.slice();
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
    for (let i = 0; i < k; i++) if (features[i] && features[i].kind === 'cone' && !features[i].ideal) d = Math.min(d, Math.acosh(Math.max(1, -form(p, K.verts[i]))));
    return d;
  };
  built.set(def.id, O);
  return O;
}
