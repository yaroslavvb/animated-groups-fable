// solids.js — the three painted solids: a prism (3 paints), an octahedron (4) and an icosahedron (5).
//
// Each comes with its group of rotations (group.js), the paint of every face, the shuffle of the paints every
// rotation makes, its axes and their poles (the points where an axis leaves the solid: a tap there turns it), and its
// kinds of turn (the classes of the group, named).
//
//   prism        223, 6 turns:   the 3 side faces carry the 3 paints                       -> all 6 shuffles of 3
//   octahedron   432, 24 turns:  opposite faces carry one paint, 4 paints                  -> all 24 shuffles of 4
//   icosahedron  532, 60 turns:  the 20 faces fall into 5 tetrahedra, one paint to each    -> the 60 even shuffles of 5

import { generate, rotation, apply3, axisAngle, classes, orderOf } from './group.js';

const PHI = (1 + Math.sqrt(5)) / 2;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => scale(a, 1 / len(a));
const near = (a, b, eps = 1e-6) => Math.abs(a[0] - b[0]) < eps && Math.abs(a[1] - b[1]) < eps && Math.abs(a[2] - b[2]) < eps;
const centroid = (pts) => scale(pts.reduce(add, [0, 0, 0]), 1 / pts.length);

const FRACTION = { '1/2': ['half-turns', 'a half-turn'], '1/3': ['third-turns', 'a third-turn'], '1/4': ['quarter-turns', 'a quarter-turn'], '1/5': ['fifth-turns', 'a fifth-turn'], '2/5': ['two-fifth turns', 'a two-fifth turn'] };

function build({ name, title, symbol, verts, faces, gens, paint, nPaints, about }) {
  // every face counter-clockwise for an eye outside
  faces = faces.map((f) => {
    const p = f.map((i) => verts[i]), n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    return dot(n, centroid(p)) < 0 ? f.slice().reverse() : f;
  });
  const centres = faces.map((f) => centroid(f.map((i) => verts[i])));
  const edgeKeys = new Set(), edges = [];
  for (const f of faces) f.forEach((a, i) => {
    const b = f[(i + 1) % f.length], k = a < b ? a + ',' + b : b + ',' + a;
    if (!edgeKeys.has(k)) { edgeKeys.add(k); edges.push(a < b ? [a, b] : [b, a]); }
  });
  const G = generate(gens);
  // where each rotation takes each face
  const faceMap = G.elems.map((m) => centres.map((c) => {
    const q = apply3(m, c), j = centres.findIndex((d) => near(d, q));
    if (j < 0) throw new Error(name + ': a rotation does not bring the solid onto itself');
    return j;
  }));
  // for a digit painted on a face: which way is up (to the corner, or on a four-sided face the edge, that stands
  // highest), and how much room there is (the distance from the middle to the nearest edge)
  const ups = faces.map((f, i) => {
    const p = f.map((k) => verts[k]), marks = f.length === 3 ? p : p.map((v, k) => scale(add(v, p[(k + 1) % p.length]), 0.5));
    const top = marks.slice().sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    return unit(sub(top, centres[i]));
  });
  const rooms = faces.map((f, i) => Math.min(...f.map((k, j) => {
    const a = verts[k], b = verts[f[(j + 1) % f.length]], e = unit(sub(b, a)), w = sub(centres[i], a);
    return len(sub(w, scale(e, dot(w, e))));
  })));
  const solid = { name, title, symbol, verts, faces, centres, edges, G, faceMap, nPaints, ups, rooms };
  solid.paintOf = paint(solid);
  // the shuffle of the paints by each rotation: shuffles[g][paint] = the place (the home of which paint) it goes to
  solid.shuffles = G.elems.map((_m, g) => {
    const s = new Array(nPaints).fill(-1);
    faces.forEach((_f, i) => {
      const p = solid.paintOf[i];
      if (p < 0) return;
      const q = solid.paintOf[faceMap[g][i]];
      if (s[p] >= 0 && s[p] !== q) throw new Error(name + ': the paints do not move together');
      s[p] = q;
    });
    return s;
  });

  // axes and poles
  const axes = [];
  for (let g = 1; g < G.n; g++) {
    let u = axisAngle(G.elems[g]).axis;
    const lead = u.find((x) => Math.abs(x) > 1e-6);
    if (lead < 0) u = scale(u, -1);
    let ax = axes.find((a) => near(a.u, u, 1e-5));
    if (!ax) { ax = { u, elems: [] }; axes.push(ax); }
    ax.elems.push(g);
  }
  const mids = edges.map(([a, b]) => scale(add(verts[a], verts[b]), 0.5));
  // where an axis leaves the solid, and a direction lying in the surface there (a mark is drawn turned to it)
  const flat = (v, d) => unit(sub(v, scale(d, dot(v, d))));
  const surface = (d) => {
    for (let i = 0; i < verts.length; i++) if (near(unit(verts[i]), d, 1e-5)) {
      const e = edges.find((x) => x.includes(i));
      return { pos: verts[i], kind: 'corner', along: flat(sub(verts[e[0] === i ? e[1] : e[0]], verts[i]), d) };
    }
    for (let i = 0; i < centres.length; i++) if (near(unit(centres[i]), d, 1e-5)) return { pos: centres[i], kind: 'face', along: flat(sub(verts[faces[i][0]], centres[i]), d) };
    for (let i = 0; i < mids.length; i++) if (near(unit(mids[i]), d, 1e-5)) return { pos: mids[i], kind: 'edge', along: unit(sub(verts[edges[i][1]], verts[edges[i][0]])) };
    throw new Error(name + ': an axis leaves the solid at no corner, face or edge');
  };
  const poles = [];
  axes.forEach((ax, i) => {
    ax.order = ax.elems.length + 1;
    ax.index = i;
    for (const sgn of [1, -1]) {
      const d = scale(ax.u, sgn), at = surface(d);
      const turn = G.find(rotation(d, 2 * Math.PI / ax.order));
      if (turn === undefined) throw new Error(name + ': a turn about an axis is missing');
      poles.push({ d, pos: at.pos, kind: at.kind, along: at.along, order: ax.order, axis: i, turn });
    }
    ax.kind = poles[poles.length - 2].kind;
  });
  const axisOf = new Array(G.n).fill(-1);
  axes.forEach((ax, i) => ax.elems.forEach((g) => { axisOf[g] = i; }));

  // kinds of turn
  const kinds = classes(G).filter((c) => c[0] !== 0).map((elems) => {
    const g = elems[0], m = orderOf(G, g), k = Math.round(axisAngle(G.elems[g]).angle * m / (2 * Math.PI)), ax = axes[axisOf[g]];
    return { elems, count: elems.length, m, k, frac: k + '/' + m, axisOrder: ax.order, about: about(ax) };
  }).sort((a, b) => a.m - b.m || a.k - b.k || a.count - b.count);
  kinds.forEach((kd, i) => {
    const [many, one] = FRACTION[kd.frac], twin = kinds.some((o) => o !== kd && o.frac === kd.frac);
    kd.id = i;
    kd.label = twin ? `${many} about ${kd.about.many}` : many;
    kd.one = twin ? `${one} about ${kd.about.one}` : one;
    kd.where = kd.about.one;
  });
  const kindOf = new Array(G.n).fill(-1);
  kinds.forEach((kd) => kd.elems.forEach((g) => { kindOf[g] = kd.id; }));
  return Object.assign(solid, { axes, poles, axisOf, kinds, kindOf });
}

const ABOUT = {
  corner: { one: 'a corner', many: 'corners' }, face: { one: 'a face', many: 'faces' }, edge: { one: 'an edge', many: 'edges' },
  long: { one: 'the long axis', many: 'the long axis' }, side: { one: 'a side', many: 'sides' },
};

function icosahedron() {
  const raw = [];
  for (const a of [1, -1]) for (const b of [PHI, -PHI]) raw.push([0, a, b], [a, b, 0], [b, 0, a]);
  const verts = raw.map(unit), edge = 2 / len([0, 1, PHI]), faces = [];
  const joined = (i, j) => Math.abs(len(sub(verts[i], verts[j])) - edge) < 1e-6;
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) if (joined(i, j) && joined(j, k) && joined(i, k)) faces.push([i, j, k]);
  const v0 = unit([0, 1, PHI]);
  return build({
    name: 'icosahedron', title: 'Icosahedron', symbol: '532', verts, faces, nPaints: 5,
    gens: [rotation(v0, 2 * Math.PI / 5), rotation([1, 1, 1], 2 * Math.PI / 3)],
    about: (ax) => ABOUT[ax.kind],
    // Five tetrahedra. One has its corners at the four faces whose middles are (1,1,1), (1,-1,-1), (-1,1,-1),
    // (-1,-1,1); the rotations carry it to four more, and the five share no face. The paints are numbered round
    // the corner (0, 1, phi), counter-clockwise for an eye outside, from that first tetrahedron's face.
    paint: (s) => {
      const r = 1 / Math.sqrt(3);
      const first = s.centres.map((c, i) => [unit(c), i]).filter(([c]) => c.every((x) => Math.abs(Math.abs(x) - r) < 1e-6) && c[0] * c[1] * c[2] > 0).map(([, i]) => i);
      if (first.length !== 4) throw new Error('the first tetrahedron has ' + first.length + ' faces');
      const sets = new Map();
      for (let g = 0; g < s.G.n; g++) { const t = first.map((f) => s.faceMap[g][f]).sort((a, b) => a - b); sets.set(t.join(','), t); }
      if (sets.size !== 5) throw new Error('found ' + sets.size + ' tetrahedra');
      const iv = s.verts.findIndex((v) => near(v, v0)), e1 = unit(cross(v0, [1, 0, 0])), e2 = cross(v0, e1);
      const round = s.faces.map((f, i) => [f, i]).filter(([f]) => f.includes(iv)).map(([, i]) => [Math.atan2(dot(s.centres[i], e2), dot(s.centres[i], e1)), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
      const start = round.findIndex((i) => first.includes(i)), order = round.map((_x, k) => round[(start + k) % 5]);
      const paintOf = new Array(20).fill(-1);
      order.forEach((f, p) => { for (const t of sets.values()) if (t.includes(f)) t.forEach((x) => { paintOf[x] = p; }); });
      if (paintOf.includes(-1)) throw new Error('a face has no paint');
      return paintOf;
    },
  });
}

function octahedron() {
  const verts = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], faces = [];
  for (const x of [0, 1]) for (const y of [2, 3]) for (const z of [4, 5]) faces.push([x, y, z]);
  return build({
    name: 'octahedron', title: 'Octahedron', symbol: '432', verts, faces, nPaints: 4,
    gens: [rotation([0, 1, 0], Math.PI / 2), rotation([1, 1, 1], 2 * Math.PI / 3)],
    about: (ax) => ABOUT[ax.kind],
    // opposite faces carry one paint: the paint belongs to the line through their middles
    paint: (s) => s.centres.map((c) => { const t = c[0] < 0 ? scale(c, -1) : c; return (t[1] > 0 ? 0 : 2) + (t[2] > 0 ? 0 : 1); }),
  });
}

function prism() {
  const h = Math.sqrt(3) / 2, r = 1 / Math.hypot(1, h), verts = [];
  for (const y of [h, -h]) for (let k = 0; k < 3; k++) verts.push(scale([Math.cos(2 * Math.PI * k / 3), y, Math.sin(2 * Math.PI * k / 3)], r));
  const faces = [[0, 1, 2], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]];
  return build({
    name: 'prism', title: 'Prism', symbol: '223', verts, faces, nPaints: 3,
    gens: [rotation([0, 1, 0], 2 * Math.PI / 3), rotation([1, 0, 0], Math.PI)],
    about: (ax) => (ax.order === 3 ? ABOUT.long : ABOUT.side),
    paint: (s) => s.faces.map((f, i) => (f.length === 4 ? i - 2 : -1)),
  });
}

const makers = { prism, octahedron, icosahedron }, made = {};
export const getSolid = (name) => made[name] || (made[name] = makers[name]());
export const SOLID_NAMES = ['prism', 'octahedron', 'icosahedron'];
