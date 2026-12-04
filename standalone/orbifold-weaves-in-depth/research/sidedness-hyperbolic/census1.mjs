// census1.mjs — one record of the census: a surface at one state, its families of bands, and how every motion
// tested acts on the alternating interlacing of each.
//
//   node census1.mjs <sig> <seed> [R]        prints the record as JSON (seed 0: the default state; 1, 2, 3: generic)
//   import { recordOf } from './census1.mjs'
//
// The fields of a record are documented in census.md (written by mkmd.mjs) and in report.md.

import { fileURLToPath } from 'node:url';
import {
  stateOf, pictureOf, familyOf, groupOf, bulkMotions, actionOf, kappaByClass, parityAcross, classify, slideAlong, sameLine,
  PointIndex, LineIndex, side, MID, DELTA, encode, sigText, crossingsOf, partOf, featuresOf, kindOf, tilesNear,
  mul, inv, apply, det, reflect, unitPt, unitLn, matDiff, turnAbout, frameAt, mcross, mdot, dist, I3,
} from './lab.mjs';

const TAU = 2 * Math.PI;
const FLIPY = [1, 0, 0, 0, -1, 0, 0, 0, 1];
const sg = (v) => (v > 0 ? '+' : v < 0 ? '-' : Number.isNaN(v) ? 'X' : '0');
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const keyOfMotion = (g) => g.map((v) => Math.round(v * 1e5)).join(',');
const distMid = (p) => Math.acosh(Math.max(1, p[2]));
const LET = 'PQRSTUVW';
const orderName = (o) => (o === Infinity ? 'i' : String(o));

// ---------------------------------------------------------------------------------------------------------------
// what the classes are

function describeClasses(P, F) {
  const { m, W } = P, st = m.st, nF = st.orders.length;
  const waists = Object.entries(st.cuts).filter(([, c]) => c.o !== undefined).map(([id, c]) => ({ id: Number(id), o: c.o }));
  // (the copies of the point features that every line between them and the middle is listed for)
  const lim = Math.cosh(P.R - 0.05), pts = [];
  for (const c of P.cones) if (c.f !== undefined && c.p[2] < lim) pts.push({ f: c.f, p: c.p });
  const inSight = new Set(F.ks);
  return W.classes.map((c, k) => {
    const cut = c.cut !== undefined && st.cuts[c.cut] ? st.cuts[c.cut] : null;
    const what = !cut ? null : cut.o !== undefined ? 'waist' : cut.open ? 'funnel cuff' : cut.mir !== undefined ? 'mirror' : cut.crown !== undefined ? 'neck' : cut.arc !== undefined ? 'arc' : cut.vis ? 'cut' : 'hidden cut';
    let through = 0;
    if (waists.length && c.word) { const n = crossingsOf(m, c); for (const w of waists) if ((n[w.id] || 0) & 1) through |= 1 << w.o; }
    let part = null;
    if (inSight.has(k) && nF >= 1 && !P.loose && !st.orders.includes(Infinity)) {
      const pr = partOf(P.lines, k, pts, nF);
      if (pr) part = pr.sep ? [...Array(nF).keys()].filter((f) => (pr.mask >> f) & 1).map((f) => LET[f]).join('') + '|' + [...Array(nF).keys()].filter((f) => !((pr.mask >> f) & 1)).map((f) => LET[f]).join('') : 'divides nothing';
    }
    return { k, len: r4(c.len), simple: !!c.simple, glide: !!c.glide, onMirror: !!c.mirror, cut: c.cut !== undefined ? c.cut : null, cutIs: what, through, part, inSight: inSight.has(k) };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// the motions that have names

/**
 * The motions that have names: the turn at each cone point and corner (the copy nearest the middle), the mirror in
 * each mirror line (the nearest of each sort), the slide along each cut by its length (a waist's: once round the
 * handle's waist). Each is built from the picture and then checked to be in the group (inG).
 */
function namedMotions(P, G) {
  const { m } = P, st = m.st, out = [];
  // cone points and corners
  const seen = new Map();
  for (const c of P.cones) { const key = c.f !== undefined ? 'f' + c.f : 'k' + c.corner; const was = seen.get(key); if (!was || c.p[2] < was.p[2]) seen.set(key, c); }
  for (const c of seen.values()) {
    if (!(c.order < Infinity)) continue;
    const g = turnAbout(c.p, TAU / c.order);
    out.push({ g, src: 'named', role: c.f !== undefined ? 'cone' : 'corner', order: c.order, name: (c.order === 2 ? 'half turn at ' : 'turn of order ' + c.order + ' at ') + (c.f !== undefined ? 'the cone point ' + c.name : 'the corner ' + c.name), at: c.p });
  }
  // mirrors: the nearest line of each sort. A crown's lines: one sort is one orbit under the group (pictureOf tags
  // them); a sort is named by the corners that lie on its lines, and by a letter where two sorts have the same corners.
  const sorts = new Map();
  for (const mr of P.mirrors) {
    const key = mr.what === 'crown' ? 'crown ' + mr.sort : mr.name;
    let e = sorts.get(key);
    if (!e) sorts.set(key, e = { ...mr, on: new Set(), count: 0 });
    e.count++;
    if (mr.what === 'crown') for (const c of P.cones) if (c.corner !== undefined && Math.abs(side(mr.n, c.p)) < 1e-6 * c.p[2]) e.on.add(c.corner);
    if (Math.abs(mr.n[2]) < Math.abs(e.n[2])) e.n = mr.n;
  }
  const crownSorts = [...sorts.values()].filter((e) => e.what === 'crown');
  for (const e of crownSorts) e.corners = [...e.on].sort((a, b) => a - b).map((k) => k + '(' + orderName(st.corners[k]) + ')').join(',');
  crownSorts.sort((a, b) => (a.corners < b.corners ? -1 : a.corners > b.corners ? 1 : Math.abs(a.n[2]) - Math.abs(b.n[2])));
  crownSorts.forEach((e, q) => { e.label = 'crown line ' + 'abcdefghijkl'[q] + (e.corners ? ' (through corners ' + e.corners + ')' : ' (through no corner)'); });
  const skipped = [];
  for (const mr of sorts.values()) {
    const label = mr.label || mr.name;
    // (a line too far out for kappa to be read at it is not tested as a named motion)
    if (Math.asinh(Math.abs(mr.n[2])) > P.R - DELTA - 0.1) { skipped.push('mirror: ' + label); continue; }
    out.push({ g: reflect(mr.n), src: 'named', role: 'mirror', name: 'mirror: ' + label, axis: mr.n });
  }
  out.skipped = skipped;
  // cuts: the slide along each by its length
  const cuts = new Map();
  for (const cl of P.cutLines) { if (cl.what === 'arc') continue; const was = cuts.get(cl.cut); if (!was || Math.abs(cl.n[2]) < Math.abs(was.n[2])) cuts.set(cl.cut, cl); }
  for (const cl of cuts.values()) out.push({ g: slideAlong(cl.n, cl.len), src: 'named', role: cl.what === 'waist' ? 'waist' : 'along', handle: cl.o, name: cl.what === 'waist' ? 'once round the waist of handle ' + (cl.o + 1) : 'along ' + (cl.what === 'mirror' ? 'the mirror ' + st.cuts[cl.cut].mir : cl.what === 'funnel' ? 'the cuff of funnel ' + st.cuts[cl.cut].mir : cl.what === 'neck' ? 'the crown\'s neck' : 'the cut ' + cl.cut) + ' (length ' + cl.len.toFixed(3) + ')', axis: cl.n });
  for (const mo of out) mo.inG = G.inG(mo.g);
  return out;
}

/** What a motion is, in words, from the picture: the cone point it turns about, the mirror it is, the handles it runs through. */
function describe(P, F0, mo) {
  const c = classify(mo.g), st = P.m.st;
  mo.c = c;
  const waists = new Map();
  for (const cl of P.cutLines) if (cl.what === 'waist') { let a = waists.get(cl.o); if (!a) waists.set(cl.o, a = []); a.push(cl); }
  let through = 0, thrKnown = true;
  for (const [o, ls] of waists) { const p = parityAcross(P, ls, mo.g); if (!p) thrKnown = false; else if (p < 0) through |= 1 << o; }
  mo.through = thrKnown ? through : null;
  if (c.type === 'rotation') {
    const hit = P.coneIdx.near(c.c, 1e-5)[0], cone = hit ? P.cones[hit.id] : null;
    mo.at = c.c; mo.cone = cone ? cone.name : null; mo.order = cone ? cone.order : c.order;
    mo.turn = Math.round((c.ang * (cone ? cone.order : 1)) / TAU * 1e3) / 1e3;
    if (!mo.name) mo.name = (Math.abs(c.ang - Math.PI) < 1e-6 ? 'half turn' : 'turn by 2pi*' + mo.turn + '/' + mo.order) + ' at ' + (cone ? cone.name : 'NO LISTED CONE POINT');
  } else if (c.type === 'reflection') {
    const j = P.mirIdx.find(c.n);
    mo.axis = c.n; mo.mirror = j >= 0 ? P.mirrors[j].name : null;
    if (!mo.name) mo.name = 'mirror: ' + (j >= 0 ? P.mirrors[j].name : 'NO LISTED MIRROR LINE');
  } else if (c.type === 'translation' || c.type === 'glide') {
    mo.axis = c.n; mo.len = c.len;
    const j = P.cutIdx.find(c.n), onMir = P.mirIdx.find(c.n) >= 0;
    if (!mo.name) mo.name = (c.type === 'glide' ? 'glide' : 'slide') + ' by ' + c.len.toFixed(3) + (through ? ' through handle' + (through & (through - 1) ? 's ' : ' ') + [...Array(8).keys()].filter((o) => (through >> o) & 1).map((o) => o + 1).join(',') : '') + (j >= 0 ? ' along ' + P.cutLines[j].what + ' ' + P.cutLines[j].cut : '') + (onMir ? ' along a mirror line' : '');
  } else if (!mo.name) mo.name = c.type;
  return mo;
}

// ---------------------------------------------------------------------------------------------------------------
// where the vertices lie, and the orbits of the crossings

function whereIs(P, p) {
  const hit = P.coneIdx.near(p, 1e-5)[0];
  if (hit) { const c = P.cones[hit.id]; return (c.f !== undefined ? 'cone point ' : 'corner ') + c.name; }
  for (const mr of P.mirrors) if (Math.abs(side(mr.n, p)) < 1e-6 * p[2]) return 'on a mirror line';
  return 'elsewhere';
}

/**
 * The crossings as they are on the orbifold: two vertices are one if a motion of the group carries one to the other.
 * A vertex in a tile is known by the tile's kind and where it lies in the tile's own frame; a vertex on the border of
 * tiles is in several, and all its places are one. -> orbit[v] (a number for each vertex), n: how many orbits.
 */
export function orbitsOf(P, F) {
  const { m, tiles, top } = P, geo = m.geo, V = F.V, parent = V.map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
  const byKind = new Map();
  const real = geo.hex.map((H, y) => H.sides.map((s, j) => (s.chord === undefined ? geo.hc[y].sides[j].n : null)).filter(Boolean));
  const tl = tiles.filter((t) => !geo.hc[t.y].flat).map((t) => ({ t, Mi: inv(t.Mc) }));
  V.forEach((v, q) => {
    for (const { t, Mi } of tl) {
      // (a tile is no farther across than twice its radius; a tile that runs into a cusp is looked at whatever)
      const loc = apply(Mi, v.p);
      let inside = true;
      for (const n of real[t.y]) if (mdot(loc, n) > 1e-7 * loc[2]) { inside = false; break; }
      if (!inside) continue;
      const places = [unitPt(loc)];
      if (top[t.y]) places.push(unitPt(apply(reflect(apply(geo.Ci[t.y], [1, 0, 0])), loc)));
      let idx = byKind.get(t.kind);
      if (!idx) byKind.set(t.kind, idx = new PointIndex());
      for (const pl of places) { const hit = idx.near(pl, 2e-6)[0]; if (hit) union(q, hit.id); else idx.add(pl, q); }
    }
  });
  const orbit = V.map((_, i) => find(i));
  return { orbit, n: new Set(orbit).size };
}

// ---------------------------------------------------------------------------------------------------------------
// a weave ON the orbifold: is there an alternating interlacing that the whole group keeps?

/**
 * Is there an interlacing of the family, alternating along every line, that every motion of the group carries to
 * itself (top to top)? That is what can be drawn on the orbifold. The plane's checkerboard interlacing I is one
 * such exactly when eps = +1 on the whole group; but where the lines make more than one connected piece in the
 * plane (the family does not fill the surface: say no line meets a mirror), I turned over on some of the pieces may
 * be kept by the group although I is not.
 * Any alternating interlacing is J = tau * I with tau = +1 or -1 at each crossing, the same at two neighbouring
 * crossings along a line; the group keeps J exactly when tau(g x) = eps(g) tau(x). Here these are written down and
 * solved in the picture:
 *   (1) two crossings in tiles of one kind at the same place in the tile's own frame are x and a x for the motion a
 *       of the group between the tiles: tau(a x) = e tau(x), e read AT that crossing (+1 if a carries the line on
 *       top at x to the line on top at a x). A crossing on the border of tiles, or in a tile with a mirror of its
 *       own, is so compared with itself too: a motion that fixes a crossing and turns it over forbids every J.
 *   (2) neighbouring crossings along a line (both in the disc, so nothing lies between them): tau equal.
 * A contradiction among these is certain: no such J. No contradiction proves that J exists provided every relation
 * of kind (2) on the orbifold has been seen: every crossing of the orbifold has a copy in the disc whose four
 * neighbours along its two lines are in the disc too (`crossingsNotSeenWhole` must be 0).
 *   -> { exists: true | false | null (no contradiction, but not every relation seen), contradictions (of which
 *        contradictionsAmongCopies: among the relations (1) alone, so that the group keeps no interlacing at all;
 *        contradictionsAlongLines: the interlacings it keeps do not alternate), relations,
 *        turnedRelations (relations of kind (1) with e = -1), relationsLost (the image of the line on top is neither
 *        line of the crossing: must be 0), crossingsOnTheOrbifold, crossingsNotSeenWhole, pieces (connected pieces
 *        of the lines on the orbifold: each can be turned over by itself, so 2^pieces interlacings where exists),
 *        tau: the solution found, a sign for each vertex of F (the interlacing is tau * I) }
 */
export function invariantWeave(P, F, ob) {
  const { m, tiles, top } = P, geo = m.geo, V = F.V, X = F.X, L = F.lines;
  if (!F.gp || !X.length) return null;
  const par = V.map((_, i) => i), sgn = V.map(() => 1);
  const find = (a) => {
    let r = a, t = 1;
    while (par[r] !== r) { t *= sgn[r]; r = par[r]; }
    let c = a, tc = t;
    while (par[c] !== c) { const nx = par[c], sn = sgn[c]; par[c] = r; sgn[c] = tc; tc *= sn; c = nx; }
    return [r, t];
  };
  // (the relations of kind (1) are all written before those of kind (2): a contradiction counted under (1) is among
  // the copies alone and forbids EVERY interlacing the group keeps, alternating or not; one counted under (2) says
  // that the interlacings the group keeps do not alternate)
  let contradictions = 0, ofCopies = 0, relations = 0, turned = 0, lost = 0;
  const join = (a, b, e, kind) => {
    const [ra, ta] = find(a), [rb, tb] = find(b);
    relations++;
    if (ra === rb) { if (ta * tb !== e) { contradictions++; if (kind === 1) ofCopies++; } return; }
    par[ra] = rb; sgn[ra] = ta * tb * e;
  };
  // (1) the same place in tiles of one kind
  const real = geo.hex.map((H, y) => H.sides.map((sd, j) => (sd.chord === undefined ? geo.hc[y].sides[j].n : null)).filter(Boolean));
  const tl = tiles.filter((t) => !geo.hc[t.y].flat).map((t) => ({ t, Mi: inv(t.Mc) }));
  const byKind = new Map(), refs = [];
  V.forEach((v, q) => {
    const x = X[v.xs[0]], topN = L[x.over].n, lowN = L[x.over === x.i ? x.j : x.i].n;
    for (const { t, Mi } of tl) {
      const loc = apply(Mi, v.p);
      let inside = true;
      for (const n of real[t.y]) if (mdot(loc, n) > 1e-7 * loc[2]) { inside = false; break; }
      if (!inside) continue;
      const frames = [[unitPt(loc), t.Mc]];
      if (top[t.y]) { const Fl = reflect(apply(geo.Ci[t.y], [1, 0, 0])); frames.push([unitPt(apply(Fl, loc)), mul(t.Mc, Fl)]); }
      let idx = byKind.get(t.kind);
      if (!idx) byKind.set(t.kind, idx = new PointIndex());
      for (const [pl, A] of frames) {
        const hit = idx.near(pl, 2e-6)[0];
        if (!hit) { idx.add(pl, refs.length); refs.push({ q, Ai: inv(A) }); continue; }
        const ref = refs[hit.id], a = mul(A, ref.Ai), x0 = X[V[ref.q].xs[0]], img = apply(a, L[x0.over].n);
        const e = sameLine(img, topN, 1e-6) ? 1 : sameLine(img, lowN, 1e-6) ? -1 : 0;
        if (!e) { lost++; continue; }
        if (e < 0) turned++;
        join(q, ref.q, e, 1);
      }
    }
  });
  // (2) neighbours along a line
  const on = L.map(() => []), vOf = new Int32Array(X.length), nb = new Uint8Array(V.length);
  V.forEach((v, q) => { for (const xi of v.xs) vOf[xi] = q; });
  X.forEach((x, xi) => { on[x.i].push(xi); on[x.j].push(xi); });
  on.forEach((xs, i) => {
    if (!xs.length) return;
    const n = L[i].n, T = mcross(n, footOf(n)), at = new Map(xs.map((xi) => [xi, mdot(X[xi].p, T)]));
    xs.sort((a, b) => at.get(a) - at.get(b));
    for (let q = 0; q < xs.length; q++) {
      if (q + 1 < xs.length) join(vOf[xs[q]], vOf[xs[q + 1]], 1, 2);
      nb[vOf[xs[q]]] += (q > 0 ? 1 : 0) + (q + 1 < xs.length ? 1 : 0);
    }
  });
  // every crossing of the orbifold seen whole? and the pieces
  const whole = new Map();
  V.forEach((_, q) => { const o = ob.orbit[q]; if (nb[q] === 4 || !whole.has(o)) whole.set(o, nb[q] === 4 ? q : whole.get(o) === undefined ? -1 - q : whole.get(o)); });
  let notWhole = 0;
  const pieces = new Set();
  for (const q of whole.values()) { if (q < 0) { notWhole++; pieces.add(find(-1 - q)[0]); } else pieces.add(find(q)[0]); }
  return { exists: contradictions ? false : notWhole ? null : true, contradictions, contradictionsAmongCopies: ofCopies, contradictionsAlongLines: contradictions - ofCopies, relations, turnedRelations: turned, relationsLost: lost, crossingsOnTheOrbifold: whole.size, crossingsNotSeenWhole: notWhole, pieces: pieces.size, tau: V.map((_, q) => find(q)[1]) };
}

/**
 * Does the motion g carry the interlacing tau * I to itself? Read crossing by crossing as actionOf reads eps (the
 * image of a crossing found by position and by its two lines), with no use of the tiles: a check of invariantWeave
 * that shares nothing with it but the list of crossings. -> { kept, turned, lost } (crossings compared and found
 * top to top; found turned over; with no listed crossing of the two image lines at the image)
 */
export function weaveKeptBy(F, tau, g) {
  const { lines, lidx, X, vidx, Rx } = F, zx = Math.cosh(Rx);
  let kept = 0, turned = 0, lost = 0;
  const vOf = new Int32Array(X.length);
  F.V.forEach((v, q) => { for (const xi of v.xs) vOf[xi] = q; });
  X.forEach((x, xi) => {
    const gp = apply(g, x.p);
    if (gp[2] > zx) return;
    const hits = vidx.near(gp, 1e-5);
    if (!hits.length) { lost++; return; }
    const q2 = hits[0].id, v = F.V[q2], y = X[v.xs[0]], ti = lidx.find(apply(g, lines[x.i].n)), tj = lidx.find(apply(g, lines[x.j].n));
    if (v.xs.length !== 1 || !((ti === y.i && tj === y.j) || (ti === y.j && tj === y.i))) { lost++; return; }
    const e = y.over === (x.over === x.i ? ti : tj) ? 1 : -1;
    if (tau[vOf[xi]] * tau[q2] * e > 0) kept++; else turned++;
  });
  return { kept, turned, lost };
}

// ---------------------------------------------------------------------------------------------------------------
// is the list of lines complete? (checked without the engine's own list of chords)

const footOf = (n) => unitPt([n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]]);

/**
 * The lines of each class within R - DELTA of the middle, made again from ONE line of the class and the tiles alone,
 * and compared with the engine's list (weave.js linesOf).
 * Let L0 be the listed line of the class nearest the middle, and T_1 .. T_p the tiles it passes through along one
 * period (its length). A line L = h L0 of the class that passes through a tile B has h^-1 B among the tiles on L0,
 * a tile of B's kind, so up to the slide along L0 it is some T_j: L = (B <- T_j) L0, where (B <- T_j) is the motion
 * of the group that carries T_j onto B (two motions where the tile has a mirror through its middle). So the lines
 * of the class through the tiles of the picture are exactly these, and every line that passes within R - DELTA of
 * the middle passes through a tile of the picture.
 *   -> { classes, checked, orbitLines, listedLines, missingFromList, notInOrbit, periodNotCovered: [k] }
 * missingFromList: lines made here, within R - DELTA, that the list does not hold; notInOrbit: listed lines within
 * R - DELTA that are not made here. Both must be 0. periodNotCovered: classes whose line L0 leaves the picture
 * within one period (not checked).
 */
function lineListCheck(P, F) {
  const { m, tiles, top } = P, geo = m.geo, W = P.W;
  const real = geo.hex.map((H, y) => H.sides.map((sd, j) => (sd.chord === undefined ? geo.hc[y].sides[j].n : null)).filter(Boolean));
  const byKind = new Map();
  for (const t of tiles) { if (geo.hc[t.y].flat) continue; let a = byKind.get(t.kind); if (!a) byKind.set(t.kind, a = []); a.push(t); }
  const flipOf = (y) => reflect(apply(geo.Ci[y], [1, 0, 0]));
  const shIn = Math.sinh(P.R - DELTA - 1e-6), shBig = Math.sinh(P.R - DELTA + 0.02);
  const out = { classes: 0, checked: 0, orbitLines: 0, listedLines: 0, missingFromList: 0, notInOrbit: 0, periodNotCovered: [] };
  for (const k of F.ks) {
    out.classes++;
    const mine = F.lines.filter((l) => l.k === k), idx = new LineIndex();
    mine.forEach((l, i) => idx.add(l.n, i));
    let L0 = null;
    for (const l of mine) if (!L0 || Math.abs(l.n[2]) < Math.abs(L0.n[2])) L0 = l;
    const n0 = L0.n, f = footOf(n0), T = mcross(n0, f), len = W.classes[k].len;
    // the tiles L0 passes through, each with the stretch of L0 inside it (s: the distance along L0 from its foot)
    const on = [];
    for (const t of tiles) {
      if (geo.hc[t.y].flat) continue;
      let lo = -Infinity, hi = Infinity;
      for (const nj of real[t.y]) {
        const N = apply(t.Mc, nj), a = mdot(f, N), b = mdot(T, N);        // (inside the side: a cosh s + b sinh s <= 0)
        if (Math.abs(a) < 1e-9 && Math.abs(b) < 1e-9) continue;             // (L0 runs along this side)
        if (Math.abs(b) <= Math.abs(a)) { if (a > 0) { lo = Infinity; break; } continue; }
        const sx = Math.atanh(-a / b);
        if (b > 0) hi = Math.min(hi, sx); else lo = Math.max(lo, sx);
      }
      if (hi - lo > 1e-7) on.push({ t, lo, hi });
    }
    // one period must be covered by the tiles found (else the picture is too small for this class)
    const half = len / 2;
    const iv = on.filter((o) => o.hi > -half && o.lo < half).sort((a, b) => a.lo - b.lo);
    let reach = -half, covered = iv.length > 0 && iv[0].lo <= -half + 1e-6;
    for (const o of iv) { if (o.lo > reach + 1e-6) { covered = false; break; } reach = Math.max(reach, o.hi); }
    if (!covered || reach < half - 1e-6) { out.periodNotCovered.push(k); continue; }
    out.checked++;
    const orbit = new LineIndex(), made = [];
    for (const o of iv) {
      const Ti = inv(o.t.Mc);
      for (const B of byKind.get(o.t.kind)) {
        const gs = [mul(B.Mc, Ti)];
        if (top[B.y]) gs.push(mul(mul(B.Mc, flipOf(B.y)), Ti));
        for (const g of gs) { const n = apply(g, n0); if (Math.abs(n[2]) > shBig) continue; if (orbit.find(n) < 0) { orbit.add(n, made.length); made.push(n); } }
      }
    }
    for (const n of made) { if (Math.abs(n[2]) > shIn) continue; out.orbitLines++; if (idx.find(n) < 0) out.missingFromList++; }
    for (const l of mine) { if (Math.abs(l.n[2]) > shIn) continue; out.listedLines++; if (orbit.find(l.n) < 0) out.notInOrbit++; }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// symmetries of the picture that the group does not have

/** Is h a symmetry of the listed lines? { kept, lost } as actionOf's sym (stops at the first line lost). */
function symCheck(F, h) {
  const { lines, lidx, R } = F, shIn = Math.sinh(R - DELTA), W = F.P.W;
  let kept = 0;
  for (let i = 0; i < lines.length; i++) {
    const n = apply(h, lines[i].n);
    if (Math.abs(n[2]) > shIn) continue;
    const j = lidx.find(n);
    if (j < 0 || Math.abs(W.classes[lines[j].k].len - W.classes[lines[i].k].len) > 1e-6 * (1 + W.classes[lines[i].k].len)) return { kept, lost: 1 };
    kept++;
  }
  return { kept, lost: 0 };
}

/**
 * Every motion of the plane that carries the vertex of the family nearest the middle to a vertex within Rc of the
 * middle and is a symmetry of the listed lines (a line may go to a line of another class of the same length).
 * A motion that keeps the family carries a vertex to a vertex of the same make, and a line through it to a line
 * through that one: so the candidates are (vertex, line through it, which way along, turned over or not).
 */
function symmetriesOf(F, G, Rc) {
  const { lines, V, P } = F, W = P.W;
  if (!V.length) return null;
  const lenOf = (i) => W.classes[lines[i].k].len;
  const angOf = (i, j) => Math.acos(Math.min(1, Math.abs(mdot(lines[i].n, lines[j].n))));
  const make = (v, i) => ({ len: lenOf(i), m: v.lines.length, others: v.lines.filter((j) => j !== i).map((j) => [lenOf(j), angOf(i, j)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]) });
  const alike = (a, b) => a.m === b.m && Math.abs(a.len - b.len) < 1e-6 * (1 + a.len) && a.others.every((o, q) => Math.abs(o[0] - b.others[q][0]) < 1e-6 * (1 + o[0]) && Math.abs(o[1] - b.others[q][1]) < 1e-6)
    // (two lines of one length at one vertex may come in either order when their angles are near each other)
    || (a.m === b.m && Math.abs(a.len - b.len) < 1e-6 * (1 + a.len) && sameBag(a.others, b.others));
  const sameBag = (A, B) => { const used = B.map(() => false); return A.every((o) => { const q = B.findIndex((p, j) => !used[j] && Math.abs(o[0] - p[0]) < 1e-6 * (1 + o[0]) && Math.abs(o[1] - p[1]) < 1e-6); if (q < 0) return false; used[q] = true; return true; }); };
  let v0 = null;
  for (const v of V) if (!v0 || v.p[2] < v0.p[2]) v0 = v;
  const i0 = v0.lines[0], mk0 = make(v0, i0), F0 = frameAt(v0.p, unitLn(mcross(lines[i0].n, v0.p))), F0i = inv(F0);
  const zc = Math.cosh(Math.min(F.Rx, Math.max(Rc, distMid(v0.p) + 1.5))), found = [], seen = new Set();
  for (const v of V) {
    if (v.p[2] > zc) continue;
    for (const i of v.lines) {
      if (!alike(mk0, make(v, i))) continue;
      const t = unitLn(mcross(lines[i].n, v.p));
      for (const dir of [1, -1]) for (const flip of [false, true]) {
        const F1 = frameAt(v.p, t.map((x) => x * dir)), h = mul(flip ? mul(F1, FLIPY) : F1, F0i), key = keyOfMotion(h);
        if (seen.has(key)) continue;
        seen.add(key);
        const s = symCheck(F, h);
        if (s.lost || s.kept < 6) continue;
        const s2 = symCheck(F, inv(h));
        if (s2.lost || s2.kept < 6) continue;
        found.push({ g: h, src: 'sym', inG: G.inG(h) });
      }
    }
  }
  return found;
}

/**
 * Does the motion h carry the group to itself? (Then it is a symmetry of the SURFACE: it carries every closed
 * geodesic to one of the same length, simple to simple, so it keeps the family in sight, whatever is in sight.
 * A motion that only keeps the lines listed near the middle may be a symmetry of that part of the picture alone.)
 * The test: h g h^-1 is in the group for every g of a set that generates it. The set is the generators of groupOf,
 * carried by a motion b of the group to where h brings the middle from, so that the conjugates move the middle
 * little and stay in the picture: h (b g b^-1) h^-1.
 *   -> true; false (a conjugate is not in the group); null (none found outside, but one left the picture)
 */
function normalizes(P, G, h) {
  const y = apply(inv(h), MID);
  let B = null, best = Infinity;
  for (const t of P.tiles) { const z = t.c[2] * y[2] - t.c[0] * y[0] - t.c[1] * y[1]; if (z < best) { best = z; B = t; } }
  const A = G.D.get(B.kind), hb = mul(h, mul(B.Mc, inv(A.Mc))), hbi = inv(hb);
  let unknown = 0;
  for (const mo of G.gens) { const x = G.inG(mul(mul(hb, mo.g), hbi)); if (x === false) return false; if (x === null) unknown++; }
  return unknown ? null : true;
}

// ---------------------------------------------------------------------------------------------------------------
// sub-families: in general position, and with a weave that descends

const bitsOf = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };
/** Of two sets of one size, is a the one with the shorter classes (the lower bits first)? */
function lowFirst(a, b, n) { for (let q = 0; q < n; q++) { const x = (a >> q) & 1, y = (b >> q) & 1; if (x !== y) return x > y; } return false; }

/**
 * The sub-families of F (sets of its classes).
 * RULES OF GENERAL POSITION. Where three or more lines pass through one point, the classes through it (with how
 * many lines each) cannot all stay: a set of classes is in general position exactly when at every such point its
 * lines add up to two at most.
 * THE CHARACTER. chi: for each generator g of the group, det(g) and for each class whether an odd number of its own
 * lines part x from g x. A set's det * kappa is +1 on g when det(g) times the product over its classes is: by the
 * formula eps = det * kappa that is where its alternating weave is kept. (The formula is checked separately, on the
 * families that are tested crossing by crossing.)
 *   -> { rules, general: { keep, ties, all: [{ classes, characterTrivial }] }, descending: { keep, ties } | null, searched }
 * general: the largest set in general position; among the largest, the one with the shortest classes.
 * descending: the largest set in general position whose character is trivial (the same tie rule); null if only the
 * empty set is.
 */
function subFamilies(P, F, chi) {
  const rules = new Map();
  for (const v of F.multi) {
    const cnt = new Map();
    for (const i of v.lines) cnt.set(F.lines[i].k, (cnt.get(F.lines[i].k) || 0) + 1);
    const where = whereIs(P, v.p);
    const key = [...cnt].sort((a, b) => a[0] - b[0]).map(([k, c]) => k + 'x' + c).join(' ') + ' @ ' + where;
    if (!rules.has(key)) rules.set(key, { cnt, where, n: 0, m: v.lines.length });
    rules.get(key).n++;
  }
  const ks = F.ks, n = ks.length;
  const R = [...rules.values()].map((r) => { let ones = 0, twos = 0, never = 0; ks.forEach((k, q) => { const c = r.cnt.get(k) || 0; if (c === 1) ones |= 1 << q; else if (c === 2) twos |= 1 << q; else if (c > 2) never |= 1 << q; }); return { ...r, ones, twos, never, vec: ks.map((k) => r.cnt.get(k) || 0) }; });
  const ok = (mask) => { for (const r of R) if ((mask & r.never) || bitsOf(mask & r.ones) + 2 * bitsOf(mask & r.twos) > 2) return false; return true; };
  // the character: for each generator, which classes it is odd on, and its det
  const C = [], seenC = new Set();
  let chiKnown = true;
  for (const x of chi) { if (!x) { chiKnown = false; continue; } let odd = 0; ks.forEach((k, q) => { if (x.bits[k] < 0) odd |= 1 << q; }); const key = odd + ':' + x.det; if (!seenC.has(key)) { seenC.add(key); C.push({ odd, det: x.det }); } }
  const trivial = (mask) => { for (const c of C) if ((bitsOf(mask & c.odd) & 1) !== c.det) return false; return true; };
  const out = { rules: R.map((r) => ({ where: r.where, lines: r.m, classes: Object.fromEntries(r.cnt), points: r.n })), searched: n <= 22, characterKnown: chiKnown };
  let best = 0, bestSize = -1, ties = 0, all = [], dBest = 0, dSize = -1, dTies = 0;
  if (n <= 22) {
    const full = n === 32 ? -1 : (1 << n) - 1;
    for (let mask = 0; mask <= full; mask++) {
      const size = bitsOf(mask);
      if (size < bestSize && size < dSize) continue;
      if (!ok(mask)) continue;
      if (size > bestSize) { best = mask; bestSize = size; ties = 1; all = [mask]; } else if (size === bestSize) { ties++; if (all.length < 40) all.push(mask); if (lowFirst(mask, best, n)) best = mask; }
      if (chiKnown && size >= 1 && trivial(mask)) { if (size > dSize) { dBest = mask; dSize = size; dTies = 1; } else if (size === dSize) { dTies++; if (lowFirst(mask, dBest, n)) dBest = mask; } }
    }
  } else {
    // (too many classes to try every set, 30 at most here: the whole family if it is in general position, else the
    // classes taken in turn from the shortest; the whole family is also the largest set that descends if it does)
    const fullMask = n >= 31 ? 0x7fffffff : (1 << n) - 1;
    if (ok(fullMask)) { best = fullMask; ties = 1; if (chiKnown && trivial(fullMask)) { dBest = fullMask; dSize = n; dTies = 1; } }
    else { for (let q = 0; q < Math.min(n, 30); q++) if (ok(best | (1 << q))) best |= 1 << q; ties = -1; }
    all = [best];
  }
  const setOf = (mask) => ks.filter((_, q) => (mask >> q) & 1);
  const keep = setOf(best), kept = new Set(keep);
  const dropped = ks.filter((k) => !kept.has(k)).map((k) => {
    const q = ks.indexOf(k), why = [];
    for (const r of R) { if (!r.vec[q]) continue; let s = r.vec[q]; const others = []; for (let j = 0; j < n; j++) if (j !== q && ((best >> j) & 1) && r.vec[j]) { s += r.vec[j]; others.push(ks[j] + (r.vec[j] > 1 ? ' (' + r.vec[j] + ' lines)' : '')); } if (s > 2) why.push({ where: r.where, itsLines: r.vec[q], withKept: others, points: r.n }); }
    return { k, why };
  });
  out.general = { keep, dropped, ties, all: all.map((mask) => ({ classes: setOf(mask), characterTrivial: chiKnown ? trivial(mask) : null })) };
  out.descending = dSize >= 1 ? { keep: setOf(dBest), ties: dTies } : null;
  out.trivialOf = (classes) => { if (!chiKnown) return null; let mask = 0; for (const k of classes) mask |= 1 << ks.indexOf(k); return trivial(mask); };
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// one family, tested

function testFamily(P, G, F, motions, hidden, label, wide = null) {
  const W = P.W, out = { classes: F.ks.slice(), lengths: F.ks.map((k) => r4(W.classes[k].len)), lines: F.lines.length, crossings: F.X.length, vertices: F.V.length, generalPosition: F.gp, leastGapBetweenVertices: F.gap === Infinity ? null : F.gap, linesListedTwice: F.twice };
  const ob = F.V.length ? orbitsOf(P, F) : null;
  // coincidences: one entry for each point of the orbifold where three or more lines pass (an orbit of the group in
  // the picture), with where it lies; a point that is no feature of the surface may be the centre of a hidden turn
  const co = new Map();
  if (F.multi.length) {
    F.V.forEach((v, q) => {
      if (v.lines.length < 3) return;
      const key = ob.orbit[q];
      if (!co.has(key)) co.set(key, { lines: v.lines.length, where: whereIs(P, v.p), classes: v.lines.map((i) => F.lines[i].k).sort((a, b) => a - b), points: 0, centreOf: null, _p: v.p });
      const e = co.get(key);
      e.points++;
      if (v.p[2] < e._p[2]) e._p = v.p;
    });
    // is the point the centre of a turn that keeps the listed lines of this family? (the largest order from 12 down;
    // tried about the copy of the point nearest the middle, both ways round, six lines at least in the test)
    for (const e of co.values()) {
      if (e.where === 'elsewhere' || e.where === 'on a mirror line') {
        for (let n = 12; n >= 2; n--) {
          const h = turnAbout(e._p, TAU / n), s1 = symCheck(F, h);
          if (s1.lost || s1.kept < 6) continue;
          const s2 = symCheck(F, inv(h));
          if (s2.lost || s2.kept < 6) continue;
          const nz = normalizes(P.big.P, P.big.G, h);
          e.centreOf = (n === 2 ? 'hidden half turn' : 'hidden turn of order ' + n) + (nz === true ? '' : nz === false ? ' of this part of the picture only (not a symmetry of the surface)' : ' (not decided whether it is a symmetry of the surface)');
          break;
        }
      }
      delete e._p;
    }
  }
  out.coincidences = [...co.values()].sort((a, b) => b.points - a.points);
  out.crossingsUndefined = F.undef || 0;
  // crossings of a mirror line of the group with a line that is not one: how far from a right angle (a strand that
  // met a mirror askew would meet its own mirror image there: three lines through the point if the mirror is a strand)
  { const isMir = F.lines.map((l) => P.mirIdx.find(l.n) >= 0); let n = 0, off = 0; for (const x of F.X) { if (isMir[x.i] === isMir[x.j]) continue; n++; off = Math.max(off, Math.PI / 2 - x.ang); } out.crossingsOnMirrorBands = { n, mostOffARightAngle: n ? off : null }; }
  out.alternationDefects = F.lines.length ? (F.gp ? { bad: F.defects.bad, pairs: F.defects.pairs } : null) : null;
  // the crossings on the orbifold
  if (F.V.length) {
    const inner = new Set(), zin = Math.cosh(F.Rx - 0.6);
    F.V.forEach((v, q) => { if (v.p[2] <= zin) inner.add(ob.orbit[q]); });
    const byM = {}, pair = {};
    const rep = new Map();
    F.V.forEach((v, q) => { if (!rep.has(ob.orbit[q])) rep.set(ob.orbit[q], v); });
    for (const v of rep.values()) {
      byM[v.lines.length] = (byM[v.lines.length] || 0) + 1;
      const kk = v.lines.map((i) => F.lines[i].k).sort((a, b) => a - b);
      for (let a = 0; a < kk.length; a++) for (let b = a + 1; b < kk.length; b++) { const key = kk[a] + 'x' + kk[b]; pair[key] = (pair[key] || 0) + 1; }
    }
    out.onOrbifold = { vertices: ob.n, verticesSeenInAnInnerDisc: inner.size, byLinesThrough: byM, crossingsOfClassPairs: pair };
  } else out.onOrbifold = { vertices: 0, verticesSeenInAnInnerDisc: 0, byLinesThrough: {}, crossingsOfClassPairs: {} };
  // the motions
  const tally = {}, examples = {}, fail = { linesLost: 0, crossingsLost: 0, kappaDisagrees: 0, mixed: 0, kappaUnknown: 0, violations: 0 };
  let tested = 0, epsRead = 0, conjRead = 0, wideRead = 0, F2 = undefined;
  const gen = { n: 0, epsRead: 0, epsReadOnAConjugate: 0, epsReadInAWiderPicture: 0, byKappaOnly: 0, unknown: 0, turned: 0 }, named = [], codes = [];
  // (and where that fails too, in a wider picture of the same family: the same classes out to a larger R)
  const widerFamily = () => { if (F2 === undefined) { const P2 = wide ? wide() : null; F2 = P2 ? familyOf(P2, F.ks) : null; if (F2 && !F2.gp) F2 = null; } return F2; };
  // (eps is one sign for a motion and all its conjugates in the group: where no crossing and its image are both in
  // the disc for a generator or a named motion g, eps is read on h g h^-1 for h among the nearest motions of the group)
  const conj = motions.filter((mo) => mo.src === 'bulk').slice(0, 80);
  for (const mo of motions) {
    const r = actionOf(F, mo.g);
    tested++;
    codes.push((F.gp ? sg(r.eps) : '.') + sg(r.det) + sg(r.kappa));
    if (r.sym.lost) fail.linesLost++;
    if (r.lost) fail.crossingsLost++;
    if (r.kappa && r.kappa2 && r.kappa !== r.kappa2) fail.kappaDisagrees++;
    if (Number.isNaN(r.eps)) fail.mixed++;
    if (!r.kappa) fail.kappaUnknown++;
    const kd = r.kappa ? r.det * r.kappa : 0;
    if (F.gp && r.eps && r.kappa) {
      epsRead++;
      if (r.eps !== kd) fail.violations++;
      const key = '(' + sg(r.eps) + ',' + sg(r.det) + ',' + sg(r.kappa) + ')';
      tally[key] = (tally[key] || 0) + 1;
      if (!examples[key] || (mo.src === 'named' && examples[key].src !== 'named')) examples[key] = { src: mo.src, what: mo.name, type: mo.c.type, crossingsCompared: r.plus + r.minus };
    }
    let epsC = 0;
    if (F.gp && !r.eps && F.X.length && (mo.src === 'gen' || mo.src === 'named')) {
      for (const h of conj) {
        const r2 = actionOf(F, mul(mul(h.g, mo.g), inv(h.g)));
        if (r2.sym.lost) fail.linesLost++;
        if (r2.lost) fail.crossingsLost++;
        if (Number.isNaN(r2.eps)) fail.mixed++;
        if (r2.eps === 1 || r2.eps === -1) { epsC = r2.eps; conjRead++; if (kd && epsC !== kd) fail.violations++; break; }
      }
    }
    let epsW = 0;
    if (F.gp && !r.eps && !epsC && F.X.length && (mo.src === 'gen' || mo.src === 'named') && widerFamily()) {
      const r2 = actionOf(F2, mo.g);
      if (r2.sym.lost) fail.linesLost++;
      if (r2.lost) fail.crossingsLost++;
      if (Number.isNaN(r2.eps)) fail.mixed++;
      if (r2.kappa && r.kappa && r2.kappa !== r.kappa) fail.kappaDisagrees++;
      if (r2.eps === 1 || r2.eps === -1) { epsW = r2.eps; wideRead++; if (kd && epsW !== kd) fail.violations++; }
    }
    epsC = epsC || epsW;
    const val = F.gp && (r.eps || epsC) ? (r.eps || epsC) : kd;             // (what the motion does to the weave: read, or by det * kappa)
    if (mo.src === 'gen') { gen.n++; if (F.gp && r.eps) gen.epsRead++; else if (F.gp && epsW) gen.epsReadInAWiderPicture++; else if (F.gp && epsC) gen.epsReadOnAConjugate++; else if (kd) gen.byKappaOnly++; else gen.unknown++; if (val < 0) gen.turned++; }
    if (mo.src === 'named') {
      const e = { name: mo.name, role: mo.role, inGroup: mo.inG, eps: F.gp ? (r.eps || epsC || 0) : null, epsReadOn: !F.gp ? null : r.eps ? 'itself' : epsW ? 'a wider picture' : epsC ? 'a conjugate' : null, det: r.det, kappa: r.kappa, detKappa: kd, crossingsCompared: r.plus + r.minus };
      if (mo.role === 'cone' || mo.role === 'corner') e.linesThroughIt = F.lines.filter((l) => Math.abs(side(l.n, mo.at)) < 1e-6 * mo.at[2]).length;
      if (mo.role === 'mirror') e.isABand = F.lidx.find(mo.axis) >= 0;
      if (mo.role === 'waist' || mo.role === 'along') e.isABand = F.lidx.find(mo.axis) >= 0;
      named.push(e);
    }
  }
  // through each handle: the shortest slide found that runs through it (an odd number of times) and through no other
  const st = P.m.st, H = st.H || 0;
  for (let o = 0; o < H; o++) {
    let best = null;
    for (const mo of motions) if (mo.src !== 'named' && mo.c.type === 'translation' && mo.through === 1 << o && (!best || mo.c.len < best.c.len)) best = mo;
    if (!best) { named.push({ name: 'through handle ' + (o + 1), role: 'through', missing: true }); continue; }
    const r = actionOf(F, best.g), kd = r.kappa ? r.det * r.kappa : 0;
    let epsW = 0;
    if (F.gp && !r.eps && F.X.length && widerFamily()) { const r2 = actionOf(F2, best.g); if (r2.sym.lost) fail.linesLost++; if (r2.lost) fail.crossingsLost++; if (r2.eps === 1 || r2.eps === -1) { epsW = r2.eps; if (kd && epsW !== kd) fail.violations++; } }
    named.push({ name: 'through handle ' + (o + 1) + ' (the shortest slide found that crosses its waist an odd number of times: length ' + best.c.len.toFixed(3) + ')', role: 'through', inGroup: true, eps: F.gp ? (r.eps || epsW || 0) : null, epsReadOn: !F.gp ? null : r.eps ? 'itself' : epsW ? 'a wider picture' : null, det: r.det, kappa: r.kappa, detKappa: kd, crossingsCompared: r.plus + r.minus });
  }
  out.motions = { tested, epsRead, epsReadOnConjugates: conjRead, epsReadInAWiderPicture: wideRead, tally, examples, failures: fail };
  out._codes = codes;
  out.generators = gen;
  out.named = named;
  const turnedNamed = named.filter((e) => !e.missing && (e.eps !== null && e.eps !== 0 ? e.eps : e.detKappa) < 0).map((e) => e.name);
  // descends: the alternating weave is kept by every generator. null where there is nothing to say: no crossing at
  // all (nothing is interlaced), a family not in general position (no alternating weave), a generator not read.
  out.noCrossing = F.X.length === 0;
  out.descends = !F.lines.length || out.noCrossing ? null : !F.gp ? null : gen.unknown ? null : gen.turned === 0;
  // The classes of the family that cross nothing (no line of theirs has a crossing in the disc): they are in no
  // interlacing, yet their lines count in kappa and so in eps. descendsWithoutThem: eps = +1 on every generator for
  // the family without them (each class's own sign on each generator: kappaByClass).
  const crossers = new Set();
  for (const x of F.X) { crossers.add(F.lines[x.i].k); crossers.add(F.lines[x.j].k); }
  out.classesThatCrossNothing = F.gp && F.X.length ? F.ks.filter((k) => !crossers.has(k)) : [];
  out.descendsWithoutThem = null;
  if (out.classesThatCrossNothing.length) {
    let ok = true, unknown = false;
    for (const mo of motions) {
      if (mo.src !== 'gen') continue;
      const kb = kappaByClass(F, mo.g);
      if (!kb) { unknown = true; continue; }
      let sign = det(mo.g) < 0 ? -1 : 1;
      for (const k of F.ks) if (crossers.has(k)) sign *= kb[k];
      if (sign < 0) ok = false;
    }
    out.descendsWithoutThem = !ok ? false : unknown ? null : true;
  }
  // a weave on the orbifold: any alternating interlacing that the group keeps (the checkerboard one or another)
  out.weaveOnTheOrbifold = ob ? invariantWeave(P, F, ob) : null;
  if (out.weaveOnTheOrbifold) {
    const w = out.weaveOnTheOrbifold;
    // (where eps = +1 on every generator the checkerboard weave itself is kept: that settles it whatever the disc shows)
    if (w.exists === null && (out.descends === true || out.descendsWithoutThem === true)) w.exists = true;
    w.verdict = w.exists === false ? 'none' : w.exists === null ? 'not settled' : out.descends === true ? 'checkerboard' : out.descendsWithoutThem === true ? 'checkerboard of the classes that cross' : 'another';
    // (the methods must agree: where eps = +1 on every generator nothing may contradict and no relation may turn)
    if (out.descends === true && (w.contradictions || w.turnedRelations)) w.FAULT = 'eps = +1 on every generator, yet a relation turns or contradicts';
    if (out.descendsWithoutThem === true && w.contradictions) w.FAULT = 'eps = +1 on every generator without the classes that cross nothing, yet a relation contradicts';
    if (w.relationsLost) w.FAULT = (w.FAULT ? w.FAULT + '; ' : '') + 'relations lost';
    // the solution written out as tau * I and tried on every motion tested, crossing by crossing (no tiles in this):
    // where a weave exists no motion may turn a crossing of it over
    const on = { motions: 0, motionsThatTurnACrossing: 0, crossingsCompared: 0, crossingsTurned: 0, crossingsLost: 0 };
    for (const mo of motions) { const r = weaveKeptBy(F, w.tau, mo.g); on.motions++; on.crossingsCompared += r.kept + r.turned; on.crossingsTurned += r.turned; on.crossingsLost += r.lost; if (r.turned) on.motionsThatTurnACrossing++; }
    delete w.tau;
    w.triedOnTheMotions = on;
    // (with no contradiction among the copies, the solution obeys every relation of kind (1), whatever the lines say:
    // then no motion may turn a crossing of it over)
    if (!w.contradictionsAmongCopies && on.crossingsTurned) w.FAULT = (w.FAULT ? w.FAULT + '; ' : '') + 'no contradiction among the copies, yet a motion of the group turns a crossing of the solution over';
  }
  out.characterTrivialOnGenerators = gen.unknown ? null : gen.turned === 0;        // (det * kappa = +1 on every generator: defined also where the family is not in general position)
  out.turnedOverBy = out.noCrossing ? [] : turnedNamed;
  out.signTurnedBy = turnedNamed;                                                   // (the named motions with det * kappa = -1, whether or not there is a crossing to turn)
  // the symmetries the group does not have: every turn and mirror found, sorted by what it does to THIS family
  if (hidden) {
    const sorts = new Map();
    for (const h of hidden) {
      const s = symCheck(F, h.g);
      let e;
      if (s.lost) e = { what: h.kind, keepsThisFamily: false };
      else {
        const r = actionOf(F, h.g);
        e = { what: h.kind, keepsThisFamily: true, eps: F.gp ? (r.eps || 0) : null, det: r.det, kappa: r.kappa, detKappa: r.kappa ? r.det * r.kappa : 0 };
        if (h.c.type === 'rotation') { e.at = whereIs(P, h.c.c); e.linesThroughIt = F.lines.filter((l) => Math.abs(side(l.n, h.c.c)) < 1e-6 * h.c.c[2]).length; }
        if (h.c.type === 'reflection') e.isABand = F.lidx.find(h.c.n) >= 0;
        if (r.lost || Number.isNaN(r.eps) || (F.gp && r.eps && r.kappa && r.eps !== r.det * r.kappa)) e.FAULT = { crossingsLost: r.lost, eps: sg(r.eps) };
      }
      const key = JSON.stringify(e);
      if (!sorts.has(key)) sorts.set(key, { ...e, found: 0 });
      sorts.get(key).found++;
    }
    out.hidden = [...sorts.values()];
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// the record

/**
 * The area count: are the kinds of tile the orbits of the group, no more and no fewer? A tile is half a pair of pants:
 * a right-angled hexagon with half a cuff for a side or, where an end of the pants is a cone point or corner of order
 * n (a cusp: n infinite), a corner of angle pi / n in place of that side. Its area is pi (1 - sum of 1 / n over such
 * ends) (Gauss-Bonnet). The group carries a tile onto every tile of its kind; a tile of a collar's top pants is also
 * kept by that pants' own mirror (a stabilizer of order 2: groupOf's test of membership). So one tile of each kind,
 * each over the order of its stabilizer, make up the convex core of the surface once, and their areas must add up to
 * -2 pi chi, chi being the orbifold Euler characteristic, read HERE from the signature's own text and nothing else:
 *   chi = 2 - 2 (handles) - (mirror boundaries) - sum over cone points, cusps and funnels of (1 - 1 / n)
 *         - half the sum over corners of (1 - 1 / n)                       (a cusp or a funnel: 1 / n = 0).
 * Kinds finer than the orbits would make the count too large by the index; coarser, too small.
 *   -> { kinds, flatKinds, kindsWithAStabilizer, areaOverPi, minusTwoChi, agrees }
 */
/** A turn's name: 'half turn', 'turn of order 5' or, where it is not by one n-th of a full turn, 'turn of order 5 (by 2/5 of a full turn)'. */
function turnName(c) {
  if (Math.abs(c.ang - Math.PI) < 1e-6) return 'half turn';
  for (let n = 3; n <= 24; n++) { const k = (n * c.ang) / TAU; if (Math.abs(k - Math.round(k)) < 1e-5) return 'turn of order ' + n + (Math.round(k) === 1 ? '' : ' (by ' + Math.round(k) + '/' + n + ' of a full turn)'); }
  return 'turn by ' + r4(c.ang / TAU) + ' of a full turn';
}
/** 'about the cone point P3', 'about a point on a mirror line', 'about a point that is no feature of the surface'. */
const aboutText = (w) => 'about ' + (w === 'elsewhere' ? 'a point that is no feature of the surface' : /^on /.test(w) ? 'a point ' + w : 'the ' + w);

function areaCount(P, G, sig) {
  let chi = 2, star = false;
  for (const ch of sig) {
    if (ch === 'o') chi -= 2;
    else if (ch === '*') { chi -= 1; star = true; }
    else if (ch === 'i' || ch === 'f') chi -= star ? 0.5 : 1;
    else if (/[2-9]/.test(ch)) chi -= (1 - 1 / Number(ch)) * (star ? 0.5 : 1);
    else return null;
  }
  let sum = 0, flat = 0, stab = 0;
  for (const T of G.D.values()) {
    let a = 1;
    // (the order of the cone point or corner at an end: the state's own list; a cusp takes nothing off)
    P.m.geo.hc[T.y].end.forEach((h, i) => {
      if (h.kind !== 'cone') return;
      const e = P.m.st.pants[T.y][i], n = e.f !== undefined ? P.m.st.orders[e.f] : P.m.st.corners[e.k];
      a -= 1 / n;
    });
    if (a < 1e-12) flat++;
    if (P.top[T.y]) stab++;
    sum += a / (P.top[T.y] ? 2 : 1);
  }
  return { kinds: G.D.size, flatKinds: flat, kindsWithAStabilizer: stab, areaOverPi: Math.round(sum * 1e9) / 1e9, minusTwoChi: Math.round(-2 * chi * 1e9) / 1e9, agrees: Math.abs(sum + 2 * chi) < 1e-9 };
}

export function recordOf(sig, seed, opts = {}) {
  const t0 = Date.now(), m = stateOf(sig, seed), st = m.st;
  // how far to look: the tiles nearest the middle, one of each kind, must lie within the disc where crossings are listed
  let R = opts.R || 0, core = null;
  {
    const P0 = pictureOf(m, 3.0), G0 = groupOf(P0);
    core = 0;
    for (const T of G0.D.values()) for (const v of m.geo.hc[T.y].verts) core = Math.max(core, distMid(apply(T.Mc, v)));
    if (!R) R = Math.min(opts.Rmax || 5.2, Math.max(opts.Rmin || 3.8, core + 0.45));
  }
  let P = pictureOf(m, R);
  while (!opts.R && P.lines.length > (opts.maxLines || 1400) && R > 3.2) { R -= 0.2; P = pictureOf(m, R); }
  const G = groupOf(P), F = familyOf(P);
  // membership far out: the tiles alone (no lines) out to Rbig, for the questions "is this motion in the group?" that
  // the search for hidden symmetries asks about motions that move the middle far
  let Pbig = P, Gbig = G;
  const Rbig = Math.min(7.0, Math.max(R, 2 * core + 3));
  if (Rbig > R + 0.2) {
    try {
      const tiles = tilesNear(m.geo, Rbig + 0.5);
      if (tiles.length < 60000) { for (const t of tiles) { t.kind = kindOf(m, t.y, t.par); t.c = [t.Mc[2], t.Mc[5], t.Mc[8]]; } Pbig = { m, tiles, top: P.top, R: Rbig }; Gbig = groupOf(Pbig); }
    } catch { Pbig = P; Gbig = G; }
  }
  P.big = { P: Pbig, G: Gbig };
  const rec = {
    sig, state: seed ? 'generic-' + seed : 'default', seed, address: encode(m), signature: sigText(m),
    R: r4(R), Rx: r4(R - DELTA), coreRadius: r4(core), coreInside: core <= R - DELTA,
    loose: P.loose, lmin: P.W.lmin ? r4(P.W.lmin) : null, cutInForce: P.W.cut ? r4(P.W.cut) : null, capped: P.W.capped || null,
    tiles: P.tiles.length, kindsOfTile: G.D.size, generators: G.gens.length, membershipOutTo: r4(Pbig.R), tilesForMembership: Pbig.tiles.length,
    features: featuresOf(m).map((x) => ({ name: x.name, kind: x.kind })),
    cuts: Object.entries(st.cuts).map(([id, c]) => ({ id: Number(id), len: r4(c.len), tw: r4(c.tw), is: c.o !== undefined ? 'waist' : c.open ? 'funnel cuff' : c.mir !== undefined ? 'mirror' : c.crown !== undefined ? 'neck' : c.arc !== undefined ? 'arc' : c.vis ? 'cut' : 'hidden cut' })),
  };
  rec.areaCount = areaCount(P, G, sig);
  rec.classes = describeClasses(P, F);
  rec.lineListCheck = F.lines.length ? lineListCheck(P, F) : null;
  if (!F.lines.length) { rec.note = 'the engine lists no class with a width: nothing to weave'; rec.families = {}; rec.ms = Date.now() - t0; return rec; }
  // the motions: named, generators, bulk; each once
  const named = namedMotions(P, G), all = [], seen = new Set();
  for (const mo of [...named, ...G.gens, ...bulkMotions(P, G, R, opts.bulk || 1200)]) {
    const key = keyOfMotion(mo.g);
    // (a generator that is also a named motion is kept as both: the generators must all be counted)
    if (mo.src === 'bulk' && seen.has(key)) continue;
    seen.add(key);
    all.push(describe(P, F, mo));
  }
  rec.namedNotInGroup = named.filter((x) => x.inG !== true).map((x) => x.name);
  rec.namedSkipped = named.skipped || [];
  // per class: on the named motions and the generators, does an odd number of its own lines part x from g x?
  rec.kappaOfClasses = { motions: [], byClass: {} };
  for (const k of F.ks) rec.kappaOfClasses.byClass[k] = '';
  for (const mo of all) {
    if (mo.src !== 'named') continue;
    const kb = kappaByClass(F, mo.g);
    rec.kappaOfClasses.motions.push(mo.name);
    for (const k of F.ks) rec.kappaOfClasses.byClass[k] += kb ? sg(kb[k]) : '?';
  }
  // symmetries the group does not have (searched on the whole family)
  let hidden = null;
  const Rc = Math.min(2.6, (R + 0.3) / 2);
  const syms = symmetriesOf(F, Gbig, Rc);
  if (syms) {
    const notIn = syms.filter((s) => s.inG === false);
    for (const s of notIn) { s.c = classify(s.g); s.norm = normalizes(Pbig, Gbig, s.g); }
    // (a hidden symmetry: a motion that is not in the group and carries the group to itself; the others keep the
    // lines listed near the middle without being symmetries of the surface, and are only counted)
    const outside = notIn.filter((s) => s.norm === true);
    // the cosets of the group among them (the group is normal in the symmetries: s r^-1 and r^-1 s are in it together,
    // and whichever of the two stays in the picture is asked). A symmetry that cannot be told from every coset found
    // so far is left out and counted: the index is then a lower bound for a second reason (the first: the search is
    // local, within Rc of the middle).
    const reps = [];
    let cosetUnknown = 0;
    const sameCoset = (a, b) => { const x = Gbig.inG(mul(a, inv(b))); if (x !== null) return x; return Gbig.inG(mul(inv(b), a)); };
    for (const s of outside.slice().sort((a, b) => a.c.d - b.c.d)) {
      let same = false, unknown = false;
      for (const r of reps) { const x = sameCoset(s.g, r.g); if (x === true) { same = true; break; } if (x === null) unknown = true; }
      if (same) continue;
      if (unknown) { cosetUnknown++; continue; }
      reps.push(s);
    }
    // by what they are
    const sorts = new Map();
    for (const s of outside) {
      let what;
      if (s.c.type === 'rotation') { const nl = F.lines.filter((l) => Math.abs(side(l.n, s.c.c)) < 1e-6 * s.c.c[2]).length; what = 'hidden ' + turnName(s.c) + ' ' + aboutText(whereIs(P, s.c.c)) + ' with ' + nl + ' line' + (nl === 1 ? '' : 's') + ' of the family through it'; }
      else if (s.c.type === 'reflection') what = 'hidden mirror ' + (F.lidx.find(s.c.n) >= 0 ? 'along a line of the family' : 'along no line of the family');
      else what = 'hidden ' + s.c.type;
      if (!sorts.has(what)) sorts.set(what, { what, n: 0, g: s.g, c: s.c });
      const e = sorts.get(what); e.n++; if (s.c.d < e.c.d) { e.g = s.g; e.c = s.c; }
    }
    // (every hidden turn and mirror found, the nearest first, sixty at most: each family sorts them by what they do to it)
    hidden = outside.filter((s) => s.c.type === 'rotation' || s.c.type === 'reflection').sort((a, b) => a.c.d - b.c.d).slice(0, 60);
    for (const s of hidden) s.kind = s.c.type === 'reflection' ? 'hidden mirror' : 'hidden ' + turnName(s.c);
    rec.symmetries = { searchedWithin: r4(Rc), found: syms.length, inGroup: syms.filter((s) => s.inG === true).length, notInGroup: notIn.length, ofTheSurface: outside.length, ofThePictureOnly: notIn.filter((s) => s.norm === false).length, notDecided: notIn.filter((s) => s.norm === null).length, unknown: syms.filter((s) => s.inG === null).length, index: reps.length + 1, cosetsNotTold: cosetUnknown, sorts: [...sorts.values()].map((h) => ({ what: h.what, found: h.n })) };
  } else rec.symmetries = { note: 'not searched: the family has no crossing to stand on' };
  // a wider picture of the same state, made only if a family asks for it (see testFamily)
  let P2 = null, triedWide = false;
  const wide = () => { if (!triedWide) { triedWide = true; try { P2 = pictureOf(m, Math.min(R + 1.3, 6.0)); rec.widerPicture = { R: r4(P2.R), tiles: P2.tiles.length, lines: P2.lines.length }; } catch (e) { P2 = null; rec.widerPicture = { failed: String(e.message || e) }; } } return P2; };
  // the families
  rec.families = {};
  rec.families.sight = testFamily(P, G, F, all, hidden, 'sight', wide);
  // the two shortest classes that cross: the first pair in the order (longer one's place, then the shorter one's)
  let two = null;
  { const crossing = new Set(); for (const x of F.X) { const a = F.lines[x.i].k, b = F.lines[x.j].k; if (a !== b) crossing.add(Math.min(a, b) + ',' + Math.max(a, b)); }
    outer: for (let j = 1; j < F.ks.length; j++) for (let i = 0; i < j; i++) if (crossing.has(F.ks[i] + ',' + F.ks[j])) { two = [F.ks[i], F.ks[j]]; break outer; } }
  rec.families.two = two ? testFamily(P, G, familyOf(P, two), all, hidden, 'two', wide) : null;
  // sub-families: the largest in general position, and the largest whose weave descends
  const chi = G.gens.map((mo) => { const bits = kappaByClass(F, mo.g); return bits ? { det: det(mo.g) < 0 ? 1 : 0, bits } : null; });
  const sub = subFamilies(P, F, chi), same = (a, b) => a.length === b.length && a.every((k, q) => k === b[q]);
  rec.families.sight.rules = sub.rules;
  if (!F.gp) {
    rec.families.general = testFamily(P, G, familyOf(P, sub.general.keep), all, hidden, 'general', wide);
    Object.assign(rec.families.general, { dropped: sub.general.dropped, setsAsLarge: sub.general.ties, allAsLarge: sub.general.all });
  } else rec.families.general = null;
  // (every family's character from the classes' own, as a check on the list of generators: it must agree with what was read)
  for (const f of Object.values(rec.families)) if (f) f.characterTrivialByClasses = sub.trivialOf(f.classes);
  rec.subFamiliesSearched = sub.searched;
  if (sub.descending) {
    const d = sub.descending.keep, as = Object.entries(rec.families).find(([, f]) => f && same(f.classes, d));
    if (as) rec.families.descending = { sameAs: as[0], classes: d, setsAsLarge: sub.descending.ties };
    else { rec.families.descending = testFamily(P, G, familyOf(P, d), all, hidden, 'descending', wide); rec.families.descending.setsAsLarge = sub.descending.ties; rec.families.descending.characterTrivialByClasses = sub.trivialOf(d); }
  } else rec.families.descending = null;
  // every motion tested, with what it does to each family: kept apart from the record (the sweep writes them to motions.json)
  const fams = Object.entries(rec.families).filter(([, f]) => f && f._codes);
  rec._motions = { families: fams.map(([name]) => name), list: all.map((mo, q) => [mo.src, mo.c.type, mo.name, r4(mo.c.d), mo.through === null ? '?' : mo.through, ...fams.map(([, f]) => f._codes[q])]) };
  for (const [, f] of fams) delete f._codes;
  rec.ms = Date.now() - t0;
  return rec;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sig = process.argv[2] || '3333', seed = Number(process.argv[3] || 0), R = /^[0-9.]+$/.test(process.argv[4] || '') ? Number(process.argv[4]) : 0;
  const at = process.argv.indexOf('--out');
  const rec = recordOf(sig, seed, R && !Number.isNaN(R) ? { R } : {});
  if (at > 0) { const fs = await import('node:fs'); fs.writeFileSync(process.argv[at + 1], JSON.stringify(rec)); }
  else { if (!process.argv.includes('--motions')) delete rec._motions; console.log(JSON.stringify(rec, null, 1)); }
}
