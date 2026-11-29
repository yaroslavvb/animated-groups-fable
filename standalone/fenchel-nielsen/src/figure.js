// figure.js — the surface as a figure in space that comes apart: where its pieces stand, and how a cut pinches one off.
//
// The surface is drawn piece by piece (a piece: what the cuts made so far leave connected). A piece is a ball with a
// SPIKE for every cone point on it (as sharp as a paper cone of that order) and an open NECK for every cut on its rim;
// across a cut two necks face each other over a gap. The ends of a piece stand on a ring, the ring of a child piece in
// the plane of its parent's ring turned about their common neck by the cut's TWIST (a full turn of the piece for one
// turn of twist), and a neck is as wide as its cut is LONG. So with every twist at 0 the whole figure is flat, like
// the surface it stands for (the double of a polygon), and a pair of pants is a "Y" in a plane.
//
// Everything here is plain numbers; no drawing. A LAYOUT is the tree of pieces with the scalars that place it:
//   { root, pieces: { id: { id, parent: cutId | null, ends: [{ key, f | c, psi, lift }], R } },
//     cuts: { id: { a: pieceId (parent side), b: pieceId, roll, rho, sep, lens } } }
// psi: an end's angle on its piece's ring (0 = up, counter-clockwise seen from the front); sep: 1 = the cut stands open,
// below 1 the two pieces are still pinching apart (lens: how they started as one ball).
//
//   build(view)                  -> layout                    a figure for a model from nothing
//   planCut(layout, view, info)  -> [phase, ...]              the phases of a cut: each { layout, from, to, seconds }
//   planJoin(layout, view, id)   -> [phase, ...]
//   retarget(layout, view)       -> layout                    new lengths, twists, orders of pants: same pieces
//   mix(a, b, t)                 -> layout                    between two layouts of one tree
//   pose(layout, view)           -> { pieces: [...], frame }  where everything is, for the renderer
//
// view (from the model): { orders, pieces: [{ ends: [{ f } | { c }] }], cuts: [{ id, len, tw }] }

export const Q2 = 0.5, GAP = 0.17;
const TAU = 2 * Math.PI, DEG = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const keyOf = (e) => (e.f !== undefined ? 'f' + e.f : 'c' + e.c);

export const bodyR = (k) => 0.64 + 0.1 * k;
export const rhoOf = (len) => clamp(0.19 + 0.042 * len, 0.2, 0.5);
/** A cone point's spike on a ball of radius R: its foot's angular radius and its height (the tip is the cone of angle 2 pi / order). */
export function spikeOf(order, R) {
  const slope = Math.sqrt(order * order - 1), hmax = 0.62 * R, r0 = Math.min(0.26 * R, (1.5 * hmax) / slope);
  return { th0: r0 / R, h: (r0 * slope) / 1.5 };
}
/** An open neck of radius rho on a ball of radius R, the cut standing open: where its rim and its foot are. */
export function neckOf(rho, R) {
  const x = Math.sqrt(R * R + Q2), rb = Math.min(0.93 * R, rho + 0.3 * R), zb = Math.sqrt(R * R - rb * rb);
  return { x, zb, thB: Math.acos(zb / R), delta: x - zb };
}
const footOf = (view, cuts, R, e) => (e.f !== undefined ? spikeOf(view.orders[e.f], R).th0 : neckOf(cuts[e.c] ? cuts[e.c].rho : 0.3, R).thB);

/** The angles of a piece's ends on its ring, in their order; with a parent the first end is the neck to it, at the bottom. */
function ring(view, cuts, ends, R, hasParent, start = null) {
  const k = ends.length, out = new Array(k);
  if (k === 3) { const a0 = hasParent ? Math.PI : (start === null ? Math.PI : start); for (let i = 0; i < 3; i++) out[i] = a0 + (i * TAU) / 3; return out; }
  const fp = ends.map((e) => footOf(view, cuts, R, e)), room = TAU - 2 * fp.reduce((s, x) => s + x, 0);
  const a0 = hasParent ? Math.PI : (start === null ? Math.PI - Math.PI / k : start);
  if (room < 0) { for (let i = 0; i < k; i++) out[i] = a0 + (i * TAU) / k; return out; }
  out[0] = a0;
  for (let i = 1; i < k; i++) out[i] = out[i - 1] + fp[i - 1] + fp[i] + room / k;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
const cutMap = (view) => Object.fromEntries(view.cuts.map((c) => [c.id, c]));
const cloneLayout = (L) => ({ root: L.root, next: L.next, pieces: Object.fromEntries(Object.entries(L.pieces).map(([id, p]) => [id, { ...p, ends: p.ends.map((e) => ({ ...e })) }])), cuts: Object.fromEntries(Object.entries(L.cuts).map(([id, c]) => [id, { ...c, lens: c.lens ? { ...c.lens } : null }])) });
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
/** The model's piece that a layout piece stands for (by its ends). */
const modelPiece = (view, p) => view.pieces.find((q) => sameSet(q.ends.map(keyOf), p.ends.map((e) => e.key)));

/** Put the ends of a pair of pants in the model's order (counter-clockwise), the parent's neck first. */
function orderPants(view, p) {
  if (p.ends.length !== 3) return;
  const q = modelPiece(view, p);
  if (!q) return;
  const want = q.ends.map(keyOf), first = p.parent !== null ? 'c' + p.parent : p.ends[0].key, i0 = want.indexOf(first);
  if (i0 < 0) return;
  const order = [0, 1, 2].map((j) => want[(i0 + j) % 3]);
  p.ends = order.map((k) => p.ends.find((e) => e.key === k));
}
/** Set every piece's ring angles, radii, and every cut's roll and width, to what they are at rest. */
function settle(L, view) {
  const cm = cutMap(view);
  for (const c of Object.values(L.cuts)) { const m = cm[c.id]; if (m) { c.rho = rhoOf(m.len); c.roll = -TAU * m.tw; } c.sep = 1; c.lens = null; }
  for (const p of Object.values(L.pieces)) {
    orderPants(view, p);
    p.R = bodyR(p.ends.length);
    const a = ring(view, L.cuts, p.ends, p.R, p.parent !== null, p.start === undefined ? null : p.start);
    p.ends.forEach((e, i) => { e.psi = a[i]; e.lift = 0; });
  }
  return L;
}

export function build(view) {
  const L = { root: 0, next: 0, pieces: {}, cuts: {} };
  if (!view.pieces.length) return L;
  // the root: the piece with the most ends (the first of them)
  let r = 0;
  view.pieces.forEach((p, i) => { if (p.ends.length > view.pieces[r].ends.length) r = i; });
  const idOf = new Map(), todo = [[r, null]];
  while (todo.length) {
    const [mi, parentCut] = todo.shift(), id = L.next++;
    idOf.set(mi, id);
    let ends = view.pieces[mi].ends.map((e) => ({ key: keyOf(e), ...e, psi: 0, lift: 0 }));
    if (parentCut !== null) { const i0 = ends.findIndex((e) => e.c === parentCut); ends = ends.slice(i0).concat(ends.slice(0, i0)); }
    L.pieces[id] = { id, parent: parentCut, ends, R: bodyR(ends.length) };
    if (parentCut !== null) L.cuts[parentCut].b = id;
    for (const e of ends) {
      if (e.c === undefined || e.c === parentCut) continue;
      const other = view.pieces.findIndex((q, j) => j !== mi && q.ends.some((x) => x.c === e.c));
      if (other < 0) continue;
      L.cuts[e.c] = { id: e.c, a: id, b: -1, roll: 0, rho: 0.3, sep: 1, lens: null };
      todo.push([other, e.c]);
    }
  }
  L.root = idOf.get(r);
  return settle(L, view);
}

/** The same pieces, with the model's current lengths and twists (and a pair of pants' ends in the model's order). */
export function retarget(L0, view) { const L = settle(cloneLayout(L0), view); for (const p of Object.values(L.pieces)) for (const e of p.ends) delete e.hop; return L; }

/** Between two layouts of the same tree (angles the short way round). */
export function mix(A, B, t) {
  const L = cloneLayout(B);
  for (const id of Object.keys(L.pieces)) {
    const pa = A.pieces[id], pb = B.pieces[id], p = L.pieces[id];
    if (!pa) continue;
    p.R = lerp(pa.R, pb.R, t);
    for (const e of p.ends) { const ea = pa.ends.find((x) => x.key === e.key); if (!ea) continue; e.psi = ea.psi + wrapPi(e.psi - ea.psi) * t; e.lift = lerp(ea.lift, e.lift, t) + (e.hop || 0) * Math.sin(Math.PI * t); }
  }
  for (const id of Object.keys(L.cuts)) {
    const ca = A.cuts[id], cb = B.cuts[id], c = L.cuts[id];
    if (!ca) continue;
    c.roll = ca.roll + wrapPi(cb.roll - ca.roll) * t; c.rho = lerp(ca.rho, cb.rho, t); c.sep = lerp(ca.sep, cb.sep, t);
    c.lens = cb.lens || ca.lens;
  }
  return L;
}

// ---------------------------------------------------------------------------------------------------------------
// a cut

/** In a move from one layout to another, an end that goes far round its ring lifts out of the ring's plane on the way. */
function farHops(from, to) {
  for (const [id, p] of Object.entries(to.pieces)) {
    const pa = from.pieces[id];
    if (!pa) continue;
    for (const e of p.ends) { const ea = pa.ends.find((x) => x.key === e.key); if (!ea || e.hop) continue; const d = wrapPi(e.psi - ea.psi); if (Math.abs(d) > 75 * DEG) e.hop = d > 0 ? 0.8 : -0.8; }
  }
}

/**
 * The phases of a cut that carves the ends x and y (keys) off the piece that has both, along the new cut `id`.
 * view is the model AFTER the cut. Each phase: { from, to, seconds } (layouts of one tree); the last `to` is at rest.
 */
export function planCut(L0, view, { x, y, id }) {
  const A = cloneLayout(L0), X = Object.values(A.pieces).find((p) => p.ends.some((e) => e.key === x) && p.ends.some((e) => e.key === y));
  if (!X) return [{ from: L0, to: build(view), seconds: 0 }];
  const cm = cutMap(view), rho = rhoOf(cm[id] ? cm[id].len : 2.6);
  const parentKey = X.parent !== null ? 'c' + X.parent : null, capHasParent = parentKey === x || parentKey === y;
  // the new pants' ends in the model's order (counter-clockwise), from the model
  const Qm = view.pieces.find((q) => q.ends.length === 3 && sameSet(q.ends.map(keyOf), [x, y, 'c' + id]));
  const want = Qm ? Qm.ends.map(keyOf) : [x, y, 'c' + id];
  const iC = want.indexOf('c' + id), first = want[(iC + 1) % 3], second = want[(iC + 2) % 3];     // after the new neck come `first`, then `second`
  // Seen from the new pants' own middle, with its new neck at the bottom, `first` stands at 300 and `second` at 60
  // degrees: so on the old ring `first` comes just BEFORE `second` when the cap is cut off as a child. When the cap
  // keeps the parent's neck it is the other piece that is the child, and the same order holds read from the cap.
  // 1. gather: on the old ring the two stand side by side, `first` then `second`, the others make room
  const G = cloneLayout(A), Xg = G.pieces[X.id];
  const eF = Xg.ends.find((e) => e.key === first), eS = Xg.ends.find((e) => e.key === second);
  const others = Xg.ends.filter((e) => e !== eF && e !== eS);
  const fpF = footOf(view, G.cuts, Xg.R, eF), fpS = footOf(view, G.cuts, Xg.R, eS), pad = 5 * DEG;
  const half = (fpF + fpS + pad) / 2, alpha = Math.min(86 * DEG, half + Math.max(fpF, fpS) + 3 * DEG);
  // where the pair goes: the parent's neck may not move; else the middle of the two as they stand
  let mid;
  if (parentKey === first) mid = Math.PI + half; else if (parentKey === second) mid = Math.PI - half;
  else { const a = eF.psi, b = a + wrapPi(eS.psi - a); mid = (a + b) / 2; }
  // an end that must pass another on its way lifts out of the ring's plane as it goes (hop); the pair itself, if it
  // stands the wrong way round, changes places with one of the two passing in front
  const flip = wrapPi(eS.psi - eF.psi) < 0;
  const hop = (e, to) => { const span = wrapPi(to - e.psi); if (others.some((o) => { const d = wrapPi(o.psi - e.psi); return span > 0 ? d > 0 && d < span : d < 0 && d > span; })) e.hop = span > 0 ? 0.9 : -0.9; e.psi = to; };
  hop(eF, mid - half); hop(eS, mid + half);
  if (flip && !eS.hop && parentKey !== second) eS.hop = 0.9; else if (flip && !eF.hop) eF.hop = -0.9;
  // the others: spread over the rest of the ring, in their order starting after the pair
  {
    const order = others.slice().sort((p, q) => ((p.psi - mid + 2 * TAU) % TAU) - ((q.psi - mid + 2 * TAU) % TAU));
    const fps = order.map((e) => footOf(view, G.cuts, Xg.R, e)), span = TAU - 2 * alpha, need = 2 * fps.reduce((s, v) => s + v, 0);
    const extra = Math.max(0, span - need) / (order.length + 1), squeeze = need > span ? span / need : 1;
    let a = mid + alpha;
    const was = new Map(Xg.ends.map((e) => [e.key, e.psi]));
    order.forEach((e, i) => { a += extra + fps[i] * squeeze; e.psi = a; a += fps[i] * squeeze; });
    Xg.ends = [eF, eS].concat(order);
    if (parentKey && parentKey !== first && parentKey !== second) {
      // the parent's neck stays at the bottom: turn the whole arrangement so that it does
      const pe = Xg.ends.find((e) => e.key === parentKey), turn = wrapPi(Math.PI - pe.psi);
      for (const e of Xg.ends) e.psi += turn;
      mid += turn;
    }
    // an end among the others that now has far to go hops too
    for (const e of order) { const d = wrapPi(e.psi - was.get(e.key)); if (Math.abs(d) > 75 * DEG) e.hop = d > 0 ? 0.8 : -0.8; }
  }
  const moved = Xg.ends.some((e) => { const o = X.ends.find((q) => q.key === e.key); return Math.abs(wrapPi(e.psi - o.psi)) > 1e-3; });
  // 2. the same picture with the piece already in two: the cap and the rest, one ball still
  const S0 = cloneLayout(G);
  for (const e of S0.pieces[X.id].ends) delete e.hop;
  const capId = capHasParent ? X.id : S0.next++, restId = capHasParent ? S0.next++ : X.id;
  const RX = Xg.R, axisCap = mid;                                  // the cap's middle, as an angle on the old ring
  const Xs = S0.pieces[X.id];
  const capEnds = [Xs.ends.find((e) => e.key === first), Xs.ends.find((e) => e.key === second)], restEnds = Xs.ends.filter((e) => !capEnds.includes(e));
  const neckOn = (psi) => ({ key: 'c' + id, c: id, psi, lift: 0 });
  let cap, rest;
  if (!capHasParent) {
    // the rest keeps the old piece's place; the cap is its child, standing along the cap's middle
    rest = { id: restId, parent: Xs.parent, ends: restEnds.concat([neckOn(axisCap)]), R: RX, start: restEnds.length ? undefined : undefined };
    cap = { id: capId, parent: id, ends: [neckOn(Math.PI)].concat(capEnds.map((e) => ({ ...e, psi: wrapPi(e.psi - axisCap) }))), R: RX };
    S0.cuts[id] = { id, a: restId, b: capId, roll: 0, rho, sep: 0, lens: { RX, alpha, cap: capId } };
  } else {
    // the cap keeps the old piece's place (it has the neck to the parent); the rest is its child, standing opposite the cap's middle
    const out = axisCap + Math.PI;
    cap = { id: capId, parent: Xs.parent, ends: capEnds.map((e) => ({ ...e })).concat([neckOn(out)]), R: RX };
    rest = { id: restId, parent: id, ends: [neckOn(Math.PI)].concat(restEnds.map((e) => ({ ...e, psi: wrapPi(e.psi - out) }))), R: RX };
    S0.cuts[id] = { id, a: capId, b: restId, roll: 0, rho, sep: 0, lens: { RX, alpha, cap: capId } };
  }
  // order the ring lists: the parent's neck first
  const parentFirst = (p) => { if (p.parent === null) return; const i0 = p.ends.findIndex((e) => e.c === p.parent); p.ends = p.ends.slice(i0).concat(p.ends.slice(0, i0)); };
  parentFirst(cap); parentFirst(rest);
  // keep the root's starting angle so that it does not turn when it settles
  delete S0.pieces[X.id];
  S0.pieces[capId] = cap; S0.pieces[restId] = rest;
  for (const c of Object.values(S0.cuts)) { if (c.id === id) continue; if (c.a === X.id) c.a = capEnds.some((e) => e.c === c.id) ? capId : restId; if (c.b === X.id) c.b = capHasParent ? capId : restId; }
  if (S0.root === X.id) { S0.root = restId; rest.start = rest.ends[0].psi; }
  // 3. at rest
  const S1 = settle(cloneLayout(S0), view);
  S1.cuts[id].lens = S0.cuts[id].lens;
  farHops(S0, S1);
  const phases = [];
  if (moved) phases.push({ from: A, to: G, seconds: 0.45 });
  phases.push({ from: S0, to: S1, seconds: 1.15, ease: 'split' });
  return phases;
}

/**
 * The phases of joining the two pieces at the cut `id` (view is the model AFTER the join): the child's ends gather
 * in a cap, the two balls run together into one, and the ring evens out.
 */
export function planJoin(L0, view, id) {
  const A = cloneLayout(L0), c = A.cuts[id];
  if (!c) return [{ from: L0, to: build(view), seconds: 0 }];
  const P = A.pieces[c.a], Q = A.pieces[c.b];
  // the merged piece's ring: the parent's, with the child's other ends where the neck was (in the child's order)
  const qEnds = Q.ends.filter((e) => e.c !== id), k = P.ends.length - 1 + qEnds.length, RX = bodyR(k);
  const neck = P.ends.find((e) => e.c === id), axis = neck.psi;
  const fps = qEnds.map((e) => footOf(view, A.cuts, RX, e)), pad = 5 * DEG;
  const width = 2 * fps.reduce((s, v) => s + v, 0) + pad * Math.max(0, qEnds.length - 1), alpha = Math.min(86 * DEG, width / 2 + 3 * DEG), squeeze = width / 2 > 83 * DEG ? (83 * DEG) / (width / 2) : 1;
  // S1: still two pieces, drawn as one ball: the child's ends in a cap round the axis, the parent's others outside it
  const S1 = cloneLayout(A), P1 = S1.pieces[c.a], Q1 = S1.pieces[c.b];
  {
    let a = -(width / 2) * squeeze;
    Q1.ends.forEach((e) => { if (e.c === id) return; const i = qEnds.findIndex((q) => q.key === e.key); a += fps[i] * squeeze; e.psi = a; a += (fps[i] + pad) * squeeze; });
    // the child's ring runs counter-clockwise from its neck (bottom): its first end stands just left of the top... seen from the parent the order is the same
    const others = P1.ends.filter((e) => e.c !== id), fo = others.map((e) => footOf(view, A.cuts, RX, e));
    const order = others.map((e, i) => ({ e, i })).sort((p, q) => ((p.e.psi - axis + 2 * TAU) % TAU) - ((q.e.psi - axis + 2 * TAU) % TAU));
    const span = TAU - 2 * alpha, need = 2 * fo.reduce((s, v) => s + v, 0), extra = Math.max(0, span - need) / (order.length + 1), sq = need > span ? span / need : 1;
    let b = axis + alpha;
    const parentKey = P1.parent !== null ? 'c' + P1.parent : null;
    order.forEach(({ e, i }) => { b += extra + fo[i] * sq; e.psi = b; b += fo[i] * sq; });
    if (parentKey) { const pe = P1.ends.find((e) => e.key === parentKey), turn = wrapPi(Math.PI - pe.psi); for (const e of P1.ends) e.psi += turn; }
    S1.cuts[id] = { ...S1.cuts[id], sep: 0, roll: 0, lens: { RX, alpha, cap: Q1.id } };
    P1.R = RX; Q1.R = RX;
  }
  // M0: the same picture as one piece
  const M0 = cloneLayout(S1), Pm = M0.pieces[c.a], neck1 = S1.pieces[c.a].ends.find((e) => e.c === id).psi;
  const ins = M0.pieces[c.b].ends.filter((e) => e.c !== id).map((e) => ({ ...e, psi: neck1 + e.psi }));
  const at = Pm.ends.findIndex((e) => e.c === id);
  Pm.ends.splice(at, 1, ...ins);
  Pm.R = RX;
  delete M0.pieces[c.b]; delete M0.cuts[id];
  for (const cc of Object.values(M0.cuts)) if (cc.a === c.b) cc.a = c.a;
  if (M0.root === c.b) M0.root = c.a;
  if (Pm.parent === null) Pm.start = Pm.ends[0].psi;
  const M1 = settle(cloneLayout(M0), view);
  const A1 = cloneLayout(A);
  A1.cuts[id].lens = S1.cuts[id].lens;
  farHops(A1, S1); farHops(M0, M1);
  return [{ from: A1, to: S1, seconds: 1.0, ease: 'join' }, { from: M0, to: M1, seconds: 0.4 }];
}

// ---------------------------------------------------------------------------------------------------------------
// where everything is

const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  /** v turned about the unit axis k by the angle t */
  turn: (v, k, t) => { const c = Math.cos(t), s = Math.sin(t), kv = V.cross(k, v), kd = V.dot(k, v) * (1 - c); return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd]; },
};
export { V };

/** How two balls that started as one stand while they pinch apart (s from 0, one ball, to 1, two with the cut open). */
export function lensAt(s, { RX, alpha }, Rcap, Roth, rhoC) {
  const c0 = RX * Math.cos(alpha), yf = Math.sqrt(Rcap * Rcap + Q2), s0 = c0 / (c0 + yf);
  const ycap = -c0 + (c0 + yf) * s;
  const Rd = Math.min(Rcap, RX * Math.sin(alpha)) * 0.98;
  const rc = s <= s0 ? lerp(RX, Rd, smooth(s / s0)) : lerp(Rd, Rcap, smooth((s - s0) / (1 - s0)));
  const q = rc * rc - ycap * ycap, ro = lerp(RX, Roth, smooth(s));
  const xoth = Math.sqrt(Math.max(0, ro * ro - q));
  const b = smooth(s / 0.4);
  return { rc, ro, ycap, xoth, q, rim: Math.sqrt(Math.max(q, 0) + b * b * rhoC * rhoC), gap: GAP * smooth(clamp(-q / Q2, 0, 1)), b };
}

/**
 * pose(layout, view) -> {
 *   pieces: [{ id, c, F: [x, y, z] (unit vectors), R, ends: [end] }],
 *   end: { key, f | c, dir (world unit), kind: 'spike', th0, h, tip }
 *      | { key, c, dir, kind: 'neck', rimH, rimR, zb, thB, blend, rimC (centre of the rim), open (0..1: the gap), mark (a point of the rim, on the piece's front) },
 *   centre, radius }
 */
export function pose(L, view) {
  const out = [], byId = {};
  const place = (id, c, F, lensR) => {
    const p = L.pieces[id];
    let R = p.R;
    // while a cut of this piece is still pinching, the piece's radius is the lens's
    const myLens = Object.values(L.cuts).find((cc) => cc.sep < 1 && cc.lens && (cc.a === id || cc.b === id));
    let lens = null;
    if (myLens) {
      const capP = L.pieces[myLens.lens.cap], othP = L.pieces[myLens.a === myLens.lens.cap ? myLens.b : myLens.a];
      lens = lensAt(myLens.sep, myLens.lens, bodyR(capP.ends.length), bodyR(othP.ends.length), myLens.rho);
      R = id === myLens.lens.cap ? lens.rc : lens.ro;
    }
    void lensR;
    const rec = { id, c, F, R, ends: [] };
    out.push(rec); byId[id] = rec;
    for (const e of p.ends) {
      const cb = Math.cos(e.lift || 0), loc = [Math.sin(e.psi) * cb, Math.sin(e.lift || 0), Math.cos(e.psi) * cb];
      const dir = V.norm(V.add(V.add(V.scale(F[0], loc[0]), V.scale(F[1], loc[1])), V.scale(F[2], loc[2])));
      if (e.f !== undefined) {
        const sp = spikeOf(view.orders[e.f], R);
        rec.ends.push({ key: e.key, f: e.f, dir, kind: 'spike', th0: sp.th0, h: sp.h, tip: V.add(c, V.scale(dir, R + sp.h)) });
        continue;
      }
      const cc = L.cuts[e.c];
      let x, rimR, gap, blend, delta;
      if (cc.sep < 1 && cc.lens && lens) {
        x = id === cc.lens.cap ? lens.ycap : lens.xoth; rimR = lens.rim; gap = lens.gap; blend = lens.b;
        delta = blend * neckOf(cc.rho, id === cc.lens.cap ? bodyR(L.pieces[cc.lens.cap].ends.length) : bodyR(p.ends.length)).delta;
      } else { const nk = neckOf(cc.rho, R); x = nk.x; rimR = cc.rho; gap = GAP; blend = 1; delta = nk.delta; }
      const zb = clamp(x - delta, -0.995 * R, 0.995 * R), rimH = x - gap / 2;
      const front = V.norm(V.sub(F[1], V.scale(dir, V.dot(F[1], dir))));
      const end = { key: e.key, c: e.c, dir, kind: 'neck', x, rimH, rimR, zb, thB: Math.acos(zb / R), blend, open: gap / GAP, rimC: V.add(c, V.scale(dir, rimH)), mark: V.add(V.add(c, V.scale(dir, rimH)), V.scale(front, rimR)) };
      rec.ends.push(end);
      // the piece across the cut, if this is the parent's side
      if (cc.a === id && L.pieces[cc.b]) {
        const child = L.pieces[cc.b];
        let y;
        if (cc.sep < 1 && cc.lens && lens) y = cc.b === cc.lens.cap ? lens.ycap : lens.xoth;
        else y = neckOf(cc.rho, child.R).x;
        // (a child that is itself pinching at another cut has that lens's radius; one cut pinches at a time)
        const yq = V.turn(front, dir, cc.roll), zq = dir, xq = V.cross(yq, zq);
        place(cc.b, V.add(c, V.scale(dir, x + y)), [xq, yq, zq]);
      }
    }
  };
  if (L.pieces[L.root]) place(L.root, [0, 0, 0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  // what must stay in view
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of out) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.c[k] - p.R); hi[k] = Math.max(hi[k], p.c[k] + p.R); }
  const centre = out.length ? [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2] : [0, 0, 0];
  let radius = 1;
  const reach = (q, pad) => { radius = Math.max(radius, Math.hypot(q[0] - centre[0], q[1] - centre[1], q[2] - centre[2]) + pad); };
  for (const p of out) { reach(p.c, p.R + 0.1); for (const e of p.ends) if (e.kind === 'spike') reach(e.tip, 0.34); }
  return { pieces: out, byId, centre, radius };
}

export { keyOf, cloneLayout };
