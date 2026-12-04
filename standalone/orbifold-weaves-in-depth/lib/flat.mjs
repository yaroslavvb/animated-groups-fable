// lib/flat.mjs — flat fabrics for "Orbifold weaves in depth": periodic weaves of straight strands in the Euclidean
// plane, their full symmetry groups computed exactly, and drawings of straight strips that pass over and under.
// Self-contained (no import), node and browser alike.
//
// PART 1-5, exact. A SHADOW is a list of families of parallel lines { x : f.x = c0 + k h } in the coordinates of a
// lattice basis (Gram matrix Q), with a period (a lattice of translations that carries every family to itself). An
// INTERLACING says, at each crossing of one period, which family is on top. symmetriesOf finds EVERY pair (g, s), g
// an isometry and s = +1 (keeps the sides) or -1 (turns the fabric over), that carries the fabric to itself, by
// brute force over all crossings of the period, in exact rational arithmetic: every sign this module reports is
// the action of the element on the crossings. studyFabric names the plane group G of the g's (a decision tree on
// centres and mirrors), the kernel of eps (the same tree on the elements with s = +1) and the layer group (the table
// LAYER_TABLE, below). It is a port of RES/math/sidedness-flat/weaves.py (copied to research/sidedness-flat/), whose
// results the tests compare with.
//
// PART 6-7, floating point, for drawing. A LINE is { n: [nx, ny] (unit), c, k } = { x : n.x = c }, in the plane's
// own coordinates (y up): the format of RES/math/placement/flat.mjs, so the flat 2222 picture's lines (any finite
// list of them) can be woven and drawn here too. arrangementOf (crossings of a finite list), parityOf / ruleR (the
// checkerboard rule), signOf (how an isometry acts on a woven arrangement: +1, -1 or not a symmetry), stripsSvg (the
// picture). There is no decoder of the page's flat states (k=2222&e=...) here: the lines come from the caller.
//
//   import { studyFabric, fabricScene, stripsSvg } from './flat.mjs';
//   const st = studyFabric('plain');   // st.group.orbifold '*442', st.kernel.orbifold '4*2', st.layer { number: 62, symbol: 'p4/nbm' }, st.features
//   const sc = fabricScene('plain', { scale: 75, half: 18.75, centre: [1.5, 1.5], region: [[0.5, 0.5], [2.5, 0.5], [2.5, 2.5], [0.5, 2.5]] });
//   const { svg, stats } = stripsSvg(sc, { veilIn: 0.55, casing: 0, label: 'The plain weave ...' });   // sc.marks: centres, mirrors, each with eps

// =====================================================================================================================
// PART 1. Exact arithmetic

const igcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; };
/** The rational n/d as [n, d], in lowest terms with d > 0. The numbers here stay small (denominators up to ~1e4). */
export const q = (n, d = 1) => {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d === 0) throw new Error(`not a rational: ${n}/${d}`);
  if (d < 0) { n = -n; d = -d; }
  const g = igcd(n, d) || 1;
  return [n / g, d / g];
};
const Z = q(0), ONE = q(1);
const qa = (a, b) => q(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const qs = (a, b) => q(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const qm = (a, b) => q(a[0] * b[0], a[1] * b[1]);
const qd = (a, b) => q(a[0] * b[1], a[1] * b[0]);
const qn = (a) => [-a[0], a[1]];
const qeq = (a, b) => a[0] === b[0] && a[1] === b[1];
const qz = (a) => a[0] === 0;
const qint = (a) => a[1] === 1;
const qfloor = (a) => (a[0] - (((a[0] % a[1]) + a[1]) % a[1])) / a[1];
const qceil = (a) => -qfloor(qn(a));
const qabs = (a) => [Math.abs(a[0]), a[1]];
const qlt = (a, b) => a[0] * b[1] < b[0] * a[1];
export const qnum = (a) => a[0] / a[1];
export const qstr = (a) => (a[1] === 1 ? String(a[0]) : `${a[0]}/${a[1]}`);
/** The positive generator of aZ + bZ for rationals a, b. */
const qgcd = (a, b) => q(igcd(a[0] * b[1], b[0] * a[1]), a[1] * b[1]);

const V = (x, y) => [typeof x === 'number' ? q(x) : x, typeof y === 'number' ? q(y) : y];
const vadd = (u, v) => [qa(u[0], v[0]), qa(u[1], v[1])];
const vsub = (u, v) => [qs(u[0], v[0]), qs(u[1], v[1])];
const vsc = (c, v) => [qm(c, v[0]), qm(c, v[1])];
const veq = (u, v) => qeq(u[0], v[0]) && qeq(u[1], v[1]);
const vzero = (v) => qz(v[0]) && qz(v[1]);
const vcross = (u, v) => qs(qm(u[0], v[1]), qm(u[1], v[0]));
const vdot = (u, v, Q) => qa(qa(qm(qm(u[0], Q[0][0]), v[0]), qm(qm(u[0], Q[0][1]), v[1])), qa(qm(qm(u[1], Q[1][0]), v[0]), qm(qm(u[1], Q[1][1]), v[1])));
export const vstr = (v) => `(${qstr(v[0])}, ${qstr(v[1])})`;
const vkey = (v) => `${qstr(v[0])},${qstr(v[1])}`;
const M2 = (a, b, c, d) => [[q(a), q(b)], [q(c), q(d)]];
const I2 = M2(1, 0, 0, 1);
const mv = (M, v) => [qa(qm(M[0][0], v[0]), qm(M[0][1], v[1])), qa(qm(M[1][0], v[0]), qm(M[1][1], v[1]))];
const mm = (A, B) => [[qa(qm(A[0][0], B[0][0]), qm(A[0][1], B[1][0])), qa(qm(A[0][0], B[0][1]), qm(A[0][1], B[1][1]))],
  [qa(qm(A[1][0], B[0][0]), qm(A[1][1], B[1][0])), qa(qm(A[1][0], B[0][1]), qm(A[1][1], B[1][1]))]];
const mdet = (A) => qs(qm(A[0][0], A[1][1]), qm(A[0][1], A[1][0]));
const minv = (A) => { const d = mdet(A); return [[qd(A[1][1], d), qd(qn(A[0][1]), d)], [qd(qn(A[1][0]), d), qd(A[0][0], d)]]; };
const msub = (A, B) => [[qs(A[0][0], B[0][0]), qs(A[0][1], B[0][1])], [qs(A[1][0], B[1][0]), qs(A[1][1], B[1][1])]];
const mT = (A) => [[A[0][0], A[1][0]], [A[0][1], A[1][1]]];
const meq = (A, B) => qeq(A[0][0], B[0][0]) && qeq(A[0][1], B[0][1]) && qeq(A[1][0], B[1][0]) && qeq(A[1][1], B[1][1]);
const mkey = (M) => `${qstr(M[0][0])},${qstr(M[0][1])},${qstr(M[1][0])},${qstr(M[1][1])}`;
/** The order of a linear part of finite order. */
const orderOf = (M) => { let P = M, n = 1; while (!meq(P, I2)) { P = mm(P, M); if (++n > 12) throw new Error('a linear part of infinite order'); } return n; };

// an element of a group of the layer: [M, t, s], x -> M x + t, s = +1 or -1
const act = (op, p) => vadd(mv(op[0], p), op[1]);
const compose = (a, b) => [mm(a[0], b[0]), vadd(mv(a[0], b[1]), a[1]), a[2] * b[2]];

export class Lattice {
  constructor(a, b) {
    this.basis = [a, b];
    this.B = [[a[0], b[0]], [a[1], b[1]]];
    if (qz(mdet(this.B))) throw new Error('a lattice of rank < 2');
    this.Bi = minv(this.B);
  }
  coords(v) { return mv(this.Bi, v); }
  reduce(v) { const c = this.coords(v); return mv(this.B, [qs(c[0], q(qfloor(c[0]))), qs(c[1], q(qfloor(c[1])))]); }
  contains(v) { const c = this.coords(v); return qint(c[0]) && qint(c[1]); }
  covol() { return qabs(mdet(this.B)); }
  /** The lattice vectors i a + j b with lo <= i, j <= hi. */
  window(lo, hi) { const out = []; for (let i = lo; i <= hi; i++) for (let j = lo; j <= hi; j++) out.push(vadd(vsc(q(i), this.basis[0]), vsc(q(j), this.basis[1]))); return out; }
}
/** The nearest integer, ties to the even one (as Python's round, so that bases come out as weaves.py's). */
const qround = (r) => { const f = qfloor(r), d = qs(r, q(f)); return qlt(d, q(1, 2)) ? f : qlt(q(1, 2), d) ? f + 1 : f % 2 === 0 ? f : f + 1; };
const gaussReduce = (a, b, Q) => {
  for (;;) {
    if (qlt(vdot(b, b, Q), vdot(a, a, Q))) [a, b] = [b, a];
    const k = qround(qd(vdot(a, b, Q), vdot(a, a, Q)));
    if (k === 0) return [a, b];
    b = vsub(b, vsc(q(k), a));
  }
};
/** The lattice that rational vectors span over Z (they must span the plane), with a reduced basis. */
export function latticeFrom(vectors, Q = I2) {
  const vs = vectors.filter((v) => !vzero(v));
  let D = 1;
  for (const v of vs) for (const c of v) D = (D * c[1]) / igcd(D, c[1]);
  let rows = vs.map((v) => [qm(v[0], q(D))[0], qm(v[1], q(D))[0]]);
  for (;;) {
    const nz = rows.map((r, i) => i).filter((i) => rows[i][0] !== 0);
    if (nz.length <= 1) break;
    const p = nz.reduce((a, b) => (Math.abs(rows[b][0]) < Math.abs(rows[a][0]) ? b : a));
    for (const i of nz) if (i !== p) { const k = Math.floor(rows[i][0] / rows[p][0]); rows[i] = [rows[i][0] - k * rows[p][0], rows[i][1] - k * rows[p][1]]; }
    rows = rows.filter((r) => r[0] !== 0 || r[1] !== 0);
  }
  const first = rows.filter((r) => r[0] !== 0);
  let g = 0;
  for (const r of rows) if (r[0] === 0) g = igcd(g, Math.abs(r[1]));
  if (!first.length || g === 0) throw new Error('the vectors do not span the plane');
  let [a, b] = gaussReduce([q(first[0][0], D), q(first[0][1], D)], [Z, q(g, D)], Q);
  if (qlt(vcross(a, b), Z)) b = vsc(q(-1), b);
  return new Lattice(a, b);
}

// =====================================================================================================================
// PART 2. Shadows

export const SQ = M2(1, 0, 0, 1);
/** The triangular lattice's Gram matrix in the basis a1 = (1, 0), a2 = (1/2, sqrt3/2). */
export const HEX = [[ONE, q(1, 2)], [q(1, 2), ONE]];
/** From lattice coordinates to the plane: the columns are the basis vectors (floats). */
const EMBED = { sq: [[1, 0], [0, 1]], hex: [[1, 0.5], [0, Math.sqrt(3) / 2]] };

export class Shadow {
  /** families: [{ name, f: [int, int], c0: q, h: q, d: [int, int] }]: the lines f.x = c0 + k h, of direction d. */
  constructor(name, Q, families, period) {
    this.name = name; this.Q = Q; this.embed = Q === HEX ? EMBED.hex : EMBED.sq;
    this.fam = families.map((F) => ({ ...F, f: V(...F.f), d: V(...F.d), c0: typeof F.c0 === 'number' ? q(F.c0) : F.c0, h: typeof F.h === 'number' ? q(F.h) : F.h }));
    this.lat = new Lattice(V(...period[0]), V(...period[1]));
    for (const F of this.fam) {
      if (!qz(qa(qm(F.f[0], F.d[0]), qm(F.f[1], F.d[1])))) throw new Error('a direction off its family');
      for (const P of this.lat.basis) if (!qint(qd(this.val(F, P), F.h))) throw new Error('the period does not keep a family');
    }
    this.cross = this._crossings();
  }
  val(F, x) { return qa(qm(F.f[0], x[0]), qm(F.f[1], x[1])); }
  /** Between which two lines of family i the point x lies (it must lie on none). */
  index(i, x) { const r = qd(qs(this.val(this.fam[i], x), this.fam[i].c0), this.fam[i].h); if (qint(r)) throw new Error('the point lies on a strand'); return qfloor(r); }
  /** The families with a line through x. */
  through(x) { return this.fam.map((F, i) => i).filter((i) => qint(qd(qs(this.val(this.fam[i], x), this.fam[i].c0), this.fam[i].h))); }
  /** How many strands part x from y. */
  parted(x, y) { let n = 0; for (let i = 0; i < this.fam.length; i++) n += Math.abs(this.index(i, x) - this.index(i, y)); return n; }
  _crossings() {
    const out = new Map(), [P1, P2] = this.lat.basis;
    for (let i = 0; i < this.fam.length; i++) for (let j = i + 1; j < this.fam.length; j++) {
      const A = [this.fam[i].f, this.fam[j].f];
      if (qz(mdet(A))) continue;
      const Ai = minv(A), rng = [];
      for (const F of [this.fam[i], this.fam[j]]) {
        const a = this.val(F, P1), b = this.val(F, P2);
        const lo = qa(qlt(a, Z) ? a : Z, qlt(b, Z) ? b : Z), hi = qa(qlt(Z, a) ? a : Z, qlt(Z, b) ? b : Z);
        rng.push([qfloor(qd(qs(lo, F.c0), F.h)) - 1, qceil(qd(qs(hi, F.c0), F.h)) + 1]);
      }
      for (let ki = rng[0][0]; ki <= rng[0][1]; ki++) for (let kj = rng[1][0]; kj <= rng[1][1]; kj++) {
        const x = this.lat.reduce(mv(Ai, [qa(this.fam[i].c0, qm(q(ki), this.fam[i].h)), qa(this.fam[j].c0, qm(q(kj), this.fam[j].h))]));
        out.set(vkey(x), { x, i, j });
      }
    }
    for (const c of out.values()) if (this.through(c.x).length !== 2) throw new Error('three strands through a point');
    return out;
  }
  /** Two points on no strand (for the checkerboard and for kappa), as weaves.py picks them. */
  basePoints() {
    return [[13, 97, 29, 101], [37, 103, -17, 89], [5, 107, 41, 83], [-23, 109, 7, 79]].map(([a, b, c, d]) => [q(a, b), q(c, d)]).filter((x) => !this.through(x).length).slice(0, 2);
  }
  /** Every line modulo the period with its crossings in order along it: [{ i, pts: [reduced points] }]. */
  strands() {
    const out = [], [P1, P2] = this.lat.basis;
    this.fam.forEach((F, i) => {
      const nlines = qd(qgcd(this.val(F, P1), this.val(F, P2)), F.h);
      if (!qint(nlines)) throw new Error('a family that the period does not close');
      const c = this.lat.coords(F.d), per = qd(ONE, qgcd(c[0], c[1]));
      const lift = !qz(F.f[0]) ? [qd(ONE, F.f[0]), Z] : [Z, qd(ONE, F.f[1])];
      for (let k = 0; k < nlines[0]; k++) {
        const p = vsc(qa(F.c0, qm(q(k), F.h)), lift), hits = [];
        this.fam.forEach((G, j) => {
          const den = this.val(G, F.d);
          if (j === i || qz(den)) return;
          const a = qd(qs(G.c0, this.val(G, p)), den), step = qd(G.h, den);
          const m1 = qfloor(qd(qn(a), step)), m2 = qceil(qd(qs(per, a), step));
          for (let m = Math.min(m1, m2) - 1; m <= Math.max(m1, m2) + 1; m++) {
            const tau = qa(a, qm(q(m), step));
            if (!qlt(tau, Z) && qlt(tau, per)) hits.push([tau, this.lat.reduce(vadd(p, vsc(tau, F.d)))]);
          }
        });
        hits.sort((u, v) => qnum(u[0]) - qnum(v[0]));
        out.push({ i, pts: hits.map((h) => h[1]) });
      }
    });
    return out;
  }
}

/** Warps x = i (family 0, direction (0, 1)) and wefts y = j (family 1, direction (1, 0)); period n x n. */
export const squareGrid = (n) => new Shadow('square grid', SQ, [{ name: 'warp', f: [1, 0], c0: 0, h: 1, d: [0, 1] }, { name: 'weft', f: [0, 1], c0: 0, h: 1, d: [1, 0] }], [[n, 0], [0, n]]);
/** The kagome arrangement in the coordinates (u, v) of a1 = (1, 0), a2 = (1/2, sqrt3/2): v = 1/2 + k, u = 1/2 + k, u + v = 1/2 + k. Hexagons are centred at the lattice points. */
export const kagomeGrid = (n = 1) => new Shadow('kagome arrangement', HEX, [
  { name: '0 deg', f: [0, 1], c0: q(1, 2), h: 1, d: [1, 0] }, { name: '60 deg', f: [1, 0], c0: q(1, 2), h: 1, d: [0, 1] }, { name: '120 deg', f: [1, 1], c0: q(1, 2), h: 1, d: [-1, 1] }], [[n, 0], [0, n]]);
/** Warps x = i, wefts y = 2j; period 2 x 4. */
export const rectangularGrid = () => new Shadow('rectangular grid (spacings 1 and 2)', SQ, [{ name: 'warp', f: [1, 0], c0: 0, h: 1, d: [0, 1] }, { name: 'weft', f: [0, 1], c0: 0, h: 2, d: [1, 0] }], [[2, 0], [0, 4]]);
/** Two families at 60 degrees: v = k and u = k in the triangular lattice's coordinates; period 2 x 2. */
export const rhombicGrid = () => new Shadow('rhombic grid (strands at 60 degrees)', HEX, [{ name: '0 deg', f: [0, 1], c0: 0, h: 1, d: [1, 0] }, { name: '60 deg', f: [1, 0], c0: 0, h: 1, d: [0, 1] }], [[2, 0], [0, 2]]);

// =====================================================================================================================
// PART 3. Interlacings: a Map from the key of a reduced crossing to the index of the family on top

/** Square grid: the warp is on top at (i, j) iff w(i, j) > 0. */
export const fromDesign = (sh, w) => new Map([...sh.cross.values()].map((c) => [vkey(c.x), w(qnum(c.x[0]), qnum(c.x[1])) > 0 ? 0 : 1]));
/**
 * Rule R, the checkerboard rule: colour a face by the parity of the number of strands that part it from x0; at a
 * crossing put on top the strand whose counterclockwise turn onto the other (through less than a half turn) sweeps
 * the faces of colour `black`.
 */
export function alternatingOf(sh, x0, black = 1) {
  const out = new Map(), eta = q(1, 1009);
  for (const c of sh.cross.values()) {
    const di = sh.fam[c.i].d, dj = sh.fam[c.j].d, y = vadd(c.x, vsc(eta, vadd(di, dj)));
    if (sh.parted(x0, y) !== sh.parted(x0, vadd(c.x, vsc(qd(eta, q(7)), vadd(di, dj))))) throw new Error('a corner point too far out');
    const first = qlt(Z, vcross(di, dj)) ? c.i : c.j;
    out.set(vkey(c.x), sh.parted(x0, y) % 2 === black ? first : c.i + c.j - first);
  }
  return out;
}
/** Along every strand: neighbours that are both over or both under (bad), of all neighbours (pairs), cyclically. */
export function defectsOf(sh, inter) {
  let bad = 0, pairs = 0;
  for (const { i, pts } of sh.strands()) {
    const st = pts.map((p) => inter.get(vkey(p)) === i);
    for (let a = 0; a < st.length; a++) { pairs++; if (st[a] === st[(a + 1) % st.length]) bad++; }
  }
  return { bad, pairs, alternating: bad === 0 };
}

// =====================================================================================================================
// PART 4. Symmetry groups

/** Every linear isometry (entries -1, 0, 1 in these coordinates, M^T Q M = Q) that carries the strands' directions to themselves, with the permutation of the families it induces. */
function linearCandidates(sh) {
  const out = [];
  const E = [-1, 0, 1];
  for (const a of E) for (const b of E) for (const c of E) for (const d of E) {
    const M = M2(a, b, c, d), D = mdet(M);
    if (!(qeq(D, ONE) || qeq(D, q(-1))) || !meq(mm(mm(mT(M), sh.Q), M), sh.Q)) continue;
    const perm = sh.fam.map((F) => { const js = sh.fam.map((G, j) => j).filter((j) => qz(vcross(mv(M, F.d), sh.fam[j].d))); return js.length === 1 ? js[0] : null; });
    if (!perm.includes(null)) out.push({ M, perm });
  }
  return out;
}
/** Every (M, t, s) that carries the fabric to itself (s = +1) or to itself turned over (s = -1), modulo the period. */
export function symmetriesOf(sh, inter) {
  const pts = [...sh.cross.values()], p0 = pts[0].x, found = [];
  let tested = 0;
  for (const { M, perm } of linearCandidates(sh)) for (const qc of pts) {
    const t = sh.lat.reduce(vsub(qc.x, mv(M, p0)));
    tested++;
    let s = null;
    for (const p of pts) {
      const img = sh.cross.get(vkey(sh.lat.reduce(vadd(mv(M, p.x), t))));
      if (!img) { s = null; break; }
      const a = perm[p.i], b = perm[p.j];
      if (!((a === img.i && b === img.j) || (a === img.j && b === img.i))) { s = null; break; }
      const sp = perm[inter.get(vkey(p.x))] === inter.get(vkey(img.x)) ? 1 : -1;
      if (s === null) s = sp; else if (s !== sp) { s = null; break; }
    }
    if (s !== null) found.push({ op: [M, t, s], perm });
  }
  return { ops: found.map((f) => f.op), perms: found.map((f) => f.perm), tested };
}
/** How many of the same candidates carry the shadow alone to itself, modulo the period. */
export function shadowSymmetryCount(sh) {
  const pts = [...sh.cross.values()], p0 = pts[0].x;
  let n = 0;
  for (const { M, perm } of linearCandidates(sh)) for (const qc of pts) {
    const t = sh.lat.reduce(vsub(qc.x, mv(M, p0)));
    n += pts.every((p) => { const img = sh.cross.get(vkey(sh.lat.reduce(vadd(mv(M, p.x), t)))); return img && ((perm[p.i] === img.i && perm[p.j] === img.j) || (perm[p.i] === img.j && perm[p.j] === img.i)); }) ? 1 : 0;
  }
  return n;
}
const opKey = (op, lat) => `${mkey(op[0])}|${vkey(lat.reduce(op[1]))}|${op[2]}`;
/** Whether ops, modulo lat, are closed under composition. */
export const isGroup = (ops, lat) => { const S = new Set(ops.map((o) => opKey(o, lat))); return ops.every((a) => ops.every((b) => S.has(opKey(compose(a, b), lat)))); };
/** -1 when an odd number of strands part x0 from its image. */
export const kappaOf = (sh, op, x0) => (sh.parted(x0, act(op, x0)) % 2 ? -1 : 1);

/** A primitive integer vector along d, its first non-zero coordinate positive. */
const canonDir = (d) => {
  let den = 1;
  for (const c of d) den = (den * c[1]) / igcd(den, c[1]);
  let v = [qm(d[0], q(den))[0], qm(d[1], q(den))[0]];
  const g = igcd(v[0], v[1]);
  v = [v[0] / g, v[1] / g];
  if (v[0] < 0 || (v[0] === 0 && v[1] < 0)) v = [-v[0], -v[1]];
  return V(v[0], v[1]);
};

/** The centres, mirrors, glide axes and translations of a group of the layer given modulo the period of sh. */
export class Features {
  constructor(sh, ops) {
    this.sh = sh; this.lat = sh.lat; this.ops = ops;
    this.TG = latticeFrom([...this.lat.basis, ...ops.filter((o) => meq(o[0], I2)).map((o) => o[1])], sh.Q);
    this.TL = latticeFrom([...this.lat.basis, ...ops.filter((o) => meq(o[0], I2) && o[2] === 1).map((o) => o[1])], sh.Q);
    this.index = qd(this.lat.covol(), this.TG.covol());
    this.centres = this._centres();
    const ax = this._axes();
    this.mirrors = ax.mirrors; this.glides = ax.glides; this.linept = ax.linept;
  }
  epsTranslation(v) { const r = this.lat.reduce(v); const o = this.ops.find((o) => meq(o[0], I2) && veq(o[1], r)); return o ? o[2] : null; }
  _centres() {
    const out = new Map();
    for (const op of this.ops) {
      const [M, t, s] = op;
      if (meq(M, I2) || !qeq(mdet(M), ONE)) continue;
      const n = orderOf(M), A = minv(msub(I2, M));
      for (const w of this.lat.window(0, 2)) {
        const c = this.lat.reduce(mv(A, vadd(t, w))), k = vkey(c), old = out.get(k);
        if (!old || n > old.n) out.set(k, { c, n, s, op: [M, vadd(t, w), s] });
      }
    }
    return out;
  }
  lineKey(d, p) {
    const dc = canonDir(d), [P1, P2] = this.lat.basis, g = qgcd(vcross(dc, P1), vcross(dc, P2)), v = vcross(dc, p);
    return `${vkey(dc)}|${qstr(qs(v, qm(q(qfloor(qd(v, g))), g)))}`;
  }
  onLine(lk, x) {
    const { dc, p } = this.linept.get(lk), [P1, P2] = this.lat.basis, g = qgcd(vcross(dc, P1), vcross(dc, P2));
    return qint(qd(qs(vcross(dc, x), vcross(dc, p)), g));
  }
  _axes() {
    const axes = new Map(), linept = new Map();
    for (const op of this.ops) {
      const [M, t, s] = op;
      if (!qeq(mdet(M), q(-1))) continue;
      let d = [M[0][1], qs(ONE, M[0][0])];
      if (vzero(d)) d = [qs(ONE, M[1][1]), M[1][0]];
      if (!veq(mv(M, d), d)) throw new Error('not the axis of a reflection');
      for (const w of this.lat.window(-2, 2)) {
        const v = vadd(t, w), g = vsc(q(1, 2), vadd(v, mv(M, v))), p = vsc(q(1, 2), vsub(v, g)), lk = this.lineKey(d, p);
        if (!axes.has(lk)) axes.set(lk, []);
        axes.get(lk).push({ g, s, op: [M, v, s] });
        linept.set(lk, { d, dc: canonDir(d), p });
      }
    }
    const mirrors = new Map(), glides = new Map(), Q = this.sh.Q;
    for (const [lk, gs] of axes) {
      const pure = gs.filter((e) => vzero(e.g));
      if (pure.length) mirrors.set(lk, { s: pure[0].s, op: pure[0].op });
      else glides.set(lk, gs.reduce((a, b) => { const la = vdot(a.g, a.g, Q), lb = vdot(b.g, b.g, Q); return qlt(lb, la) || (qeq(la, lb) && vkey(b.g) < vkey(a.g)) ? b : a; }));
    }
    return { mirrors, glides, linept };
  }
  /** Classes of items under the group (union-find). */
  classes(items, image) {
    const parent = new Map(items.map((x) => [x, x]));
    const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    for (const op of this.ops) for (const x of items) { const y = image(op, x); if (parent.has(y)) parent.set(find(x), find(y)); }
    const out = new Map();
    for (const x of items) { const r = find(x); if (!out.has(r)) out.set(r, []); out.get(r).push(x); }
    return [...out.values()].map((v) => v.sort());
  }
  centreClasses() { return this.classes([...this.centres.keys()], (op, k) => vkey(this.lat.reduce(act(op, this.centres.get(k).c)))); }
  lineImage(op, lk) { const { d, p } = this.linept.get(lk); return this.lineKey(mv(op[0], d), act(op, p)); }
  mirrorClasses() { return this.classes([...this.mirrors.keys()], (op, lk) => this.lineImage(op, lk)); }
  glideClasses() { return this.classes([...this.glides.keys()], (op, lk) => this.lineImage(op, lk)); }
  wherePoint(c) { return ['inside a face', 'on one strand, between two crossings', 'at a crossing'][this.sh.through(c).length]; }
  whereLine(lk) {
    const { d, p } = this.linept.get(lk), sh = this.sh;
    for (let i = 0; i < sh.fam.length; i++) if (qz(vcross(sh.fam[i].d, d)) && sh.through(p).includes(i)) return { what: 'along a strand', fam: sh.fam[i].name };
    const hits = [...sh.cross.values()].some((c) => this.onLine(lk, c.x));
    const par = sh.fam.find((F) => qz(vcross(F.d, d))), perp = sh.fam.find((F) => qz(vdot(F.d, d, sh.Q)));
    const what = par ? 'parallel to the strands, between two of them' : perp ? 'at right angles to the strands' : 'bisecting the strands';
    return { what: what + (hits ? ', through crossings' : ', through no crossing'), fam: (par || perp || {}).name || null };
  }
}

/** The plane group of a group of the layer, by a decision tree on its centres and mirrors (weaves.py plane_group_by_tree). */
export function planeGroupOf(ft) {
  const n = Math.max(1, ...[...ft.centres.values()].map((c) => c.n));
  const refl = ft.ops.some((o) => qeq(mdet(o[0]), q(-1)));
  const name = (hm, orb, number) => ({ hm, orbifold: orb, number });
  if (!refl) return { 1: name('p1', 'o', 1), 2: name('p2', '2222', 2), 3: name('p3', '333', 13), 4: name('p4', '442', 10), 6: name('p6', '632', 16) }[n];
  const dirs = new Set([...ft.mirrors.keys()].map((lk) => lk.split('|')[0]));
  const onMirror = (c) => [...ft.mirrors.keys()].some((lk) => ft.onLine(lk, c));
  const cs = [...ft.centres.values()];
  if (n === 1) return ft.mirrors.size && ft.glides.size ? name('cm', '*x', 5) : ft.mirrors.size ? name('pm', '**', 3) : name('pg', 'xx', 4);
  if (n === 2) {
    if (dirs.size === 2) return cs.every((c) => onMirror(c.c)) ? name('p2mm', '*2222', 6) : name('c2mm', '2*22', 9);
    return dirs.size === 1 ? name('p2mg', '22*', 7) : name('p2gg', '22x', 8);
  }
  if (n === 3) return cs.every((c) => onMirror(c.c)) ? name('p3m1', '*333', 14) : name('p31m', '3*3', 15);
  if (n === 4) return cs.filter((c) => c.n === 4).every((c) => onMirror(c.c)) ? name('p4mm', '*442', 11) : name('p4gm', '4*2', 12);
  return name('p6mm', '*632', 17);
}

/**
 * The layer group of a pair (G, eps), from the orbifold names of G and of ker eps and whether eps is trivial. Read
 * from RES/math/sidedness-flat/dictionary.json (research/sidedness-flat/dictionary.py), where each of the 91 characters
 * of the 17 plane groups was matched to one of the 80 layer groups by an explicit change of coordinates onto the
 * General Positions of International Tables vol. E. The 91 give 62 keys; one key, (**, **, not trivial), names two
 * layer groups (28 and 31). Entries: [G, kernel, trivial, number, symbol]; the 17 one-sided groups have trivial = 1.
 */
export const LAYER_TABLE = [
  ['o', 'o', 1, 1, 'p1'], ['2222', 'o', 0, 2, 'p-1'], ['2222', '2222', 1, 3, 'p112'], ['o', 'o', 0, 5, 'p11a'], ['2222', '2222', 0, 7, 'p112/a'],
  ['**', 'o', 0, 8, 'p211'], ['xx', 'o', 0, 9, 'p2_111'], ['*x', 'o', 0, 10, 'c211'], ['**', '**', 1, 11, 'pm11'], ['xx', 'xx', 1, 12, 'pb11'],
  ['*x', '*x', 1, 13, 'cm11'], ['*2222', '**', 0, 14, 'p2/m11'], ['22*', '**', 0, 15, 'p2_1/m11'], ['22*', 'xx', 0, 16, 'p2/b11'], ['22x', 'xx', 0, 17, 'p2_1/b11'],
  ['2*22', '*x', 0, 18, 'c2/m11'], ['*2222', '2222', 0, 19, 'p222'], ['22*', '2222', 0, 20, 'p2_122'], ['22x', '2222', 0, 21, 'p2_12_12'], ['2*22', '2222', 0, 22, 'c222'],
  ['*2222', '*2222', 1, 23, 'pmm2'], ['22*', '22*', 1, 24, 'pma2'], ['22x', '22x', 1, 25, 'pba2'], ['2*22', '2*22', 1, 26, 'cmm2'], ['**', '**', 0, 28, 'pm2_1b'],
  ['**', '**', 0, 31, 'pm2a'], ['**', 'xx', 0, 30, 'pb2b'], ['*x', '**', 0, 32, 'pm2_1n'], ['xx', 'xx', 0, 33, 'pb2_1a'], ['*x', 'xx', 0, 34, 'pb2n'],
  ['**', '*x', 0, 36, 'cm2e'], ['*2222', '22*', 0, 38, 'pmaa'], ['2*22', '22x', 0, 39, 'pban'], ['*2222', '*2222', 0, 41, 'pmma'], ['2*22', '22*', 0, 42, 'pman'],
  ['22*', '22x', 0, 43, 'pbaa'], ['22*', '22*', 0, 45, 'pbma'], ['2*22', '*2222', 0, 46, 'pmmn'], ['*2222', '2*22', 0, 48, 'cmme'], ['442', '442', 1, 49, 'p4'],
  ['442', '2222', 0, 50, 'p-4'], ['442', '442', 0, 52, 'p4/n'], ['*442', '442', 0, 53, 'p422'], ['4*2', '442', 0, 54, 'p42_12'], ['*442', '*442', 1, 55, 'p4mm'],
  ['4*2', '4*2', 1, 56, 'p4bm'], ['*442', '2*22', 0, 57, 'p-42m'], ['4*2', '2*22', 0, 58, 'p-42_1m'], ['*442', '*2222', 0, 59, 'p-4m2'], ['4*2', '22x', 0, 60, 'p-4b2'],
  ['*442', '4*2', 0, 62, 'p4/nbm'], ['*442', '*442', 0, 64, 'p4/nmm'], ['333', '333', 1, 65, 'p3'], ['632', '333', 0, 66, 'p-3'], ['*333', '333', 0, 67, 'p312'],
  ['3*3', '333', 0, 68, 'p321'], ['*333', '*333', 1, 69, 'p3m1'], ['3*3', '3*3', 1, 70, 'p31m'], ['*632', '3*3', 0, 71, 'p-31m'], ['*632', '*333', 0, 72, 'p-3m1'],
  ['632', '632', 1, 73, 'p6'], ['*632', '632', 0, 76, 'p622'], ['*632', '*632', 1, 77, 'p6mm'],
];
/** The layer groups that (G, kernel of eps, eps trivial) can be: one, except for (**, **, false). */
export const layerGroupsOf = (G, K, trivial) => LAYER_TABLE.filter((r) => r[0] === G && r[1] === K && r[2] === (trivial ? 1 : 0)).map((r) => ({ number: r[3], symbol: r[4] }));

const ROTO = { '2,1': '2-fold axis across the layer', '3,1': '3-fold axis across the layer', '4,1': '4-fold axis across the layer', '6,1': '6-fold axis across the layer',
  '2,-1': 'centre of inversion (1 bar)', '4,-1': '4 bar (rotoinversion)', '3,-1': '6 bar', '6,-1': '3 bar (rotoinversion)' };

/** Everything about one fabric: its alternation, its symmetries, G, the kernel, the layer group, eps on every class of features. */
export function studyFabric(fab) {
  const { sh, inter } = typeof fab === 'string' ? makeFabric(fab) : fab;
  const [x0, x1] = sh.basePoints();
  const alt = defectsOf(sh, inter);
  const { ops, tested } = symmetriesOf(sh, inter);
  if (!isGroup(ops, sh.lat)) throw new Error('the symmetries found do not form a group');
  const ft = new Features(sh, ops);
  const detKappa = (op) => { const k = kappaOf(sh, op, x0); if (k !== kappaOf(sh, op, x1)) throw new Error('kappa depends on the base point'); return qnum(mdet(op[0])) * k; };
  // kappa need not be +1 on the period (five strands cross a period of the satin): compare modulo twice the period
  const [P1, P2] = sh.lat.basis;
  const lifts = ops.flatMap((o) => [[Z, Z], P1, P2, vadd(P1, P2)].map((w) => [o[0], vadd(o[1], w), o[2]]));
  const agree = lifts.filter((o) => o[2] === detKappa(o)).length;
  const G = planeGroupOf(ft);
  const kOps = ops.filter((o) => o[2] === 1), kft = new Features(sh, kOps), K = planeGroupOf(kft);
  const trivial = ops.every((o) => o[2] === 1), chiral = ops.every((o) => o[2] === qnum(mdet(o[0])));
  const layers = layerGroupsOf(G.orbifold, K.orbifold, trivial);
  const features = [];
  const centreCls = ft.centreClasses().sort((a, b) => ft.centres.get(b[0]).n - ft.centres.get(a[0]).n || (a[0] < b[0] ? -1 : 1));
  for (const cls of centreCls) {
    const C = ft.centres.get(cls[0]);
    features.push({ kind: 'centre', order: C.n, at: vstr(C.c), perCell: qstr(qd(q(cls.length), ft.index)), where: ft.wherePoint(C.c), eps: C.s, detKappa: detKappa(C.op), inSpace: ROTO[`${C.n},${C.s}`] });
  }
  for (const cls of ft.mirrorClasses().sort()) {
    const m = ft.mirrors.get(cls[0]), lp = ft.linept.get(cls[0]);
    features.push({ kind: 'mirror', at: `through ${vstr(lp.p)} along ${vstr(lp.dc)}`, where: ft.whereLine(cls[0]).what, eps: m.s, detKappa: detKappa(m.op), inSpace: m.s === 1 ? 'mirror plane across the layer' : '2-fold axis in the layer' });
  }
  for (const cls of ft.glideClasses().sort()) {
    const gl = ft.glides.get(cls[0]), lp = ft.linept.get(cls[0]);
    features.push({ kind: 'glide', at: `through ${vstr(lp.p)}, glide ${vstr(gl.g)}`, where: ft.whereLine(cls[0]).what, eps: gl.s, detKappa: detKappa(gl.op), inSpace: gl.s === 1 ? 'glide plane across the layer' : '2_1 screw axis in the layer' });
  }
  for (const v of ft.TG.basis) { const s = ft.epsTranslation(v); features.push({ kind: 'translation', at: vstr(v), where: '', eps: s, detKappa: detKappa([I2, v, s]), inSpace: s === 1 ? 'translation' : "glide in the layer's own plane" }); }
  return {
    shadow: sh.name, period: sh.lat.basis.map(vstr), crossingsInPeriod: sh.cross.size, alternation: alt,
    candidatesTested: tested, symmetriesModPeriod: ops.length, shadowSymmetriesModPeriod: shadowSymmetryCount(sh),
    sideKeeping: kOps.length, sideTurning: ops.length - kOps.length,
    group: G, kernel: K, trivial, chiral, layers, layer: layers.length === 1 ? layers[0] : null,
    translationsG: ft.TG.basis.map(vstr), translationsKernel: ft.TL.basis.map(vstr),
    epsEqualsDetKappa: { agree, of: lifts.length }, features,
    _: { sh, inter, ops, ft, x0 },
  };
}

// =====================================================================================================================
// PART 5. The fabrics

const mod = (a, m) => ((a % m) + m) % m;
/** The six fabrics of the page and five more for the comparison with the published table and weaves.py. */
export const FABRICS = {
  plain: { title: 'plain weave (over one, under one)', make: () => { const sh = squareGrid(2); return { sh, inter: fromDesign(sh, (i, j) => (mod(i + j, 2) === 0 ? 1 : -1)) }; } },
  basket: { title: 'basket weave (two over two, in pairs)', make: () => { const sh = squareGrid(4); return { sh, inter: fromDesign(sh, (i, j) => (mod(Math.floor(i / 2) + Math.floor(j / 2), 2) === 0 ? 1 : -1)) }; } },
  twill22: { title: '2/2 twill', make: () => { const sh = squareGrid(4); return { sh, inter: fromDesign(sh, (i, j) => ([0, 1].includes(mod(i - j, 4)) ? 1 : -1)) }; } },
  twill31: { title: '3/1 twill', make: () => { const sh = squareGrid(4); return { sh, inter: fromDesign(sh, (i, j) => ([0, 1, 2].includes(mod(i - j, 4)) ? 1 : -1)) }; } },
  satin5: { title: '5-end satin (5, 2)', make: () => { const sh = squareGrid(5); return { sh, inter: fromDesign(sh, (i, j) => (mod(j - 2 * i, 5) === 0 ? 1 : -1)) }; } },
  kagome: { title: 'triaxial (kagome) weave', make: () => { const sh = kagomeGrid(1); return { sh, inter: alternatingOf(sh, sh.basePoints()[0]) }; } },
  rectPlain: { title: 'plain weave on a rectangular grid', make: () => { const sh = rectangularGrid(); return { sh, inter: alternatingOf(sh, sh.basePoints()[0]) }; } },
  rhombPlain: { title: 'plain weave on a rhombic grid', make: () => { const sh = rhombicGrid(); return { sh, inter: alternatingOf(sh, sh.basePoints()[0]) }; } },
  twill21: { title: '2/1 twill', make: () => { const sh = squareGrid(3); return { sh, inter: fromDesign(sh, (i, j) => (mod(i - j, 3) < 2 ? 1 : -1)) }; } },
  twill32: { title: '3/2 twill', make: () => { const sh = squareGrid(5); return { sh, inter: fromDesign(sh, (i, j) => (mod(i - j, 5) < 3 ? 1 : -1)) }; } },
  twill33: { title: '3/3 twill', make: () => { const sh = squareGrid(6); return { sh, inter: fromDesign(sh, (i, j) => (mod(i - j, 6) < 3 ? 1 : -1)) }; } },
};
export const makeFabric = (key) => { const F = FABRICS[key]; if (!F) throw new Error('no fabric ' + key); return F.make(); };

// =====================================================================================================================
// PART 6. Plane geometry in floats (y up). A line: { n: [nx, ny] unit, c, k, colour, half } = { x : n.x = c }.

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const crs = (a, b) => a[0] * b[1] - a[1] * b[0];
const side = (l, x) => l.n[0] * x[0] + l.n[1] * x[1] - l.c;
/** The line through p along d (extra fields copied onto it). */
export const lineThrough = (p, d, extra = {}) => { const L = Math.hypot(d[0], d[1]), n = [-d[1] / L, d[0] / L]; return { n, c: dot(n, p), ...extra }; };
/** A line's direction: its normal turned a quarter turn clockwise, so that the normal points to its left. */
export const dirOf = (l) => [l.n[1], -l.n[0]];
/** Where two lines meet (null if parallel). */
export const meet = (A, B) => { const d = crs(A.n, B.n); return Math.abs(d) < 1e-12 ? null : [(A.c * B.n[1] - B.c * A.n[1]) / d, (A.n[0] * B.c - B.n[0] * A.c) / d]; };
/** The crossings { i, j, p } of a finite list of lines, those with keep(p). */
export function arrangementOf(lines, keep = () => true) {
  const out = [];
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) { const p = meet(lines[i], lines[j]); if (p && keep(p)) out.push({ i, j, p }); }
  return out;
}
/** The most lines through one crossing (2 in general position), within tol. */
export const mostThrough = (lines, crossings, tol = 1e-7) => Math.max(0, ...crossings.map((x) => lines.filter((l) => Math.abs(side(l, x.p)) < tol).length));
/** The parity of the number of lines that part x from base: the face's colour in the checkerboard. */
export const parityOf = (lines, x, base) => lines.reduce((n, l) => n + ((side(l, x) > 0) !== (side(l, base) > 0) ? 1 : 0), 0) % 2;
/**
 * Rule R on a finite arrangement: at each crossing the line whose counterclockwise turn onto the other (through less
 * than a half turn) sweeps the faces of colour `black` (parity relative to base) is on top. Sets x.over; returns the
 * crossings.
 */
export function ruleR(lines, crossings, base, black = 1, eta = 1e-4) {
  for (const x of crossings) {
    const a = lines[x.i], b = lines[x.j], da = dirOf(a), db = dirOf(b), y = [x.p[0] + eta * (da[0] + db[0]), x.p[1] + eta * (da[1] + db[1])];
    const first = crs(da, db) > 0 ? x.i : x.j;
    x.over = parityOf(lines, y, base) === black ? first : x.i + x.j - first;
  }
  return crossings;
}
/** Along every line: consecutive crossings where it is over at both or under at both (bad), of consecutive pairs (pairs); lines end, so not cyclic. */
export function defectsAlong(lines, crossings) {
  let bad = 0, pairs = 0;
  lines.forEach((l, i) => {
    const d = dirOf(l), on = crossings.filter((x) => x.i === i || x.j === i).sort((u, v) => dot(u.p, d) - dot(v.p, d));
    for (let a = 0; a + 1 < on.length; a++) { pairs++; if ((on[a].over === i) === (on[a + 1].over === i)) bad++; }
  });
  return { bad, pairs };
}
/** An isometry x -> R x + t: a turn through 2 pi / order about p, a reflection in the line through p along d. */
export const rotation = (p, order) => { const a = (2 * Math.PI) / order, R = [[Math.cos(a), -Math.sin(a)], [Math.sin(a), Math.cos(a)]]; return { R, t: [p[0] - (R[0][0] * p[0] + R[0][1] * p[1]), p[1] - (R[1][0] * p[0] + R[1][1] * p[1])], det: 1 }; };
export const reflection = (p, d) => { const L = Math.hypot(d[0], d[1]), u = [d[0] / L, d[1] / L], R = [[2 * u[0] * u[0] - 1, 2 * u[0] * u[1]], [2 * u[0] * u[1], 2 * u[1] * u[1] - 1]]; return { R, t: [p[0] - (R[0][0] * p[0] + R[0][1] * p[1]), p[1] - (R[1][0] * p[0] + R[1][1] * p[1])], det: -1 }; };
const apply = (g, x) => [g.R[0][0] * x[0] + g.R[0][1] * x[1] + g.t[0], g.R[1][0] * x[0] + g.R[1][1] * x[1] + g.t[1]];
/**
 * How an isometry g acts on a woven arrangement: each crossing (lines i, j at p, `over` on top) whose image lies
 * within(q) is carried to the crossing at g(p), which must be of the lines g(i) and g(j); s = +1 if g(over) is on top
 * there, -1 if it is underneath. Returns { s (+1, -1, or 0 if the crossings disagree), checked, plus, minus, notCrossing
 * (images that are no crossing of the images of i and j: g is no symmetry of the shadow) }.
 */
export function signOf(lines, crossings, g, { within = () => true, tol = 1e-6 } = {}) {
  const img = (l) => { const n = [g.R[0][0] * l.n[0] + g.R[0][1] * l.n[1], g.R[1][0] * l.n[0] + g.R[1][1] * l.n[1]]; return { n, c: l.c + dot(n, g.t) }; };
  const find = (m) => lines.findIndex((l) => (Math.abs(l.n[0] - m.n[0]) < tol && Math.abs(l.n[1] - m.n[1]) < tol && Math.abs(l.c - m.c) < tol * 100) || (Math.abs(l.n[0] + m.n[0]) < tol && Math.abs(l.n[1] + m.n[1]) < tol && Math.abs(l.c + m.c) < tol * 100));
  let plus = 0, minus = 0, notCrossing = 0;
  for (const x of crossings) {
    if (x.over === undefined) continue;
    const q = apply(g, x.p);
    if (!within(q)) continue;
    const gi = find(img(lines[x.i])), gj = find(img(lines[x.j])), go = x.over === x.i ? gi : gj;
    const y = crossings.find((z) => Math.hypot(z.p[0] - q[0], z.p[1] - q[1]) < tol * 1000 && ((z.i === gi && z.j === gj) || (z.i === gj && z.j === gi)));
    if (gi < 0 || gj < 0 || !y || y.over === undefined) { notCrossing++; continue; }
    if (y.over === go) plus++; else minus++;
  }
  return { s: plus && !minus ? 1 : minus && !plus ? -1 : 0, checked: plus + minus, plus, minus, notCrossing };
}

// =====================================================================================================================
// PART 7. Pictures

/** The Fenchel-Nielsen page's look (standalone/fenchel-nielsen/src/disc.js, as RES/design/render/render-svg.mjs has it). */
export const LOOK = { ground: '#f3faf8', ink: '#22222a', edge: '#1d1d24', edgeMix: 0.62, rim: 1.34, rimInk: '#7d8a87', halo: 1.3, tint: '#d7e3df' };
/** The page's three partition colours, in the order of the types 0, 1, 2. */
export const COLOURS = ['#0072B2', '#D55E00', '#882E72'];
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
export const mixHex = (a, b, t) => { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16), ch = (s) => hex2(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t); return '#' + ch(16) + ch(8) + ch(0); };

/**
 * A fabric of FABRICS as a scene for stripsSvg: the plane in px (y up) with the lattice point `centre` at the panel's
 * middle and `scale` px to a lattice unit; every line that meets the panel, every crossing near it with the family on
 * top (read from the interlacing, exactly); the centres and mirrors of G inside `region` (a convex polygon in lattice
 * coordinates), each with eps, each checked again here on the drawn crossings (signOf of the turn or reflection).
 * opts: { scale, centre: [u, v], half (px), size (360), region, colours }.
 */
export function fabricScene(key, opts) {
  const st = studyFabric(key), { sh, inter, ft } = st._, E = sh.embed, S = opts.size || 360, H = S / 2, s = opts.scale;
  const C = opts.centre || [0, 0], colours = opts.colours || COLOURS, half = opts.half;
  const Ei = [[E[1][1], -E[0][1]], [-E[1][0], E[0][0]]].map((r) => r.map((x) => x / (E[0][0] * E[1][1] - E[0][1] * E[1][0])));
  const toPlane = (u) => { const a = u[0] - C[0], b = u[1] - C[1]; return [s * (E[0][0] * a + E[0][1] * b), s * (E[1][0] * a + E[1][1] * b)]; };
  const toLat = (x) => [C[0] + (Ei[0][0] * x[0] + Ei[0][1] * x[1]) / s, C[1] + (Ei[1][0] * x[0] + Ei[1][1] * x[1]) / s];
  const reach = H + 3 * (half || 10) * LOOK.rim + 20, corners = [[-reach, -reach], [reach, -reach], [reach, reach], [-reach, reach]].map(toLat);
  const lines = [], fam = [];
  sh.fam.forEach((F, i) => {
    const f = F.f.map(qnum), vals = corners.map((u) => f[0] * u[0] + f[1] * u[1]), c0 = qnum(F.c0), h = qnum(F.h);
    const nr = [Ei[0][0] * f[0] + Ei[1][0] * f[1], Ei[0][1] * f[0] + Ei[1][1] * f[1]], L = Math.hypot(nr[0], nr[1]);
    for (let k = Math.floor((Math.min(...vals) - c0) / h) - 1; k <= Math.ceil((Math.max(...vals) - c0) / h) + 1; k++) {
      lines.push({ n: [nr[0] / L, nr[1] / L], c: (s * (c0 + k * h - (f[0] * C[0] + f[1] * C[1]))) / L, k: i, colour: colours[i % colours.length], half, fk: k });
      fam.push(i);
    }
  });
  const crossings = [];
  for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
    const i = fam[a], j = fam[b];
    if (i === j) continue;
    const A = [sh.fam[i].f, sh.fam[j].f], rhs = [qa(sh.fam[i].c0, qm(q(lines[a].fk), sh.fam[i].h)), qa(sh.fam[j].c0, qm(q(lines[b].fk), sh.fam[j].h))];
    const x = mv(minv(A), rhs), p = toPlane(x.map(qnum));
    if (Math.abs(p[0]) > reach || Math.abs(p[1]) > reach) continue;
    const top = inter.get(vkey(sh.lat.reduce(x)));
    if (top === undefined) throw new Error('a crossing that the interlacing does not know');
    crossings.push({ i: a, j: b, p, over: top === i ? a : b, x });
  }
  // the marks: centres and mirrors of G within the region
  const region = (opts.region || []).map(toPlane), inside = (p, tol = 0.5) => region.length > 2 && region.every((P, k) => { const Q = region[(k + 1) % region.length]; return crs([Q[0] - P[0], Q[1] - P[1]], [p[0] - P[0], p[1] - P[1]]) >= -tol * Math.hypot(Q[0] - P[0], Q[1] - P[1]); });
  const [P1, P2] = sh.lat.basis.map((v) => v.map(qnum)), shifts = [];
  for (let a = -8; a <= 8; a++) for (let b = -8; b <= 8; b++) shifts.push([a * P1[0] + b * P2[0], a * P1[1] + b * P2[1]]);
  const within = (p) => Math.abs(p[0]) < H - 1 && Math.abs(p[1]) < H - 1;
  const centres = [], mirrors = [], seen = new Set();
  const angleOfFamily = (i) => { const d = toPlane([C[0] + qnum(sh.fam[i].d[0]), C[1] + qnum(sh.fam[i].d[1])]); return Math.atan2(d[1], d[0]); };
  for (const Cn of ft.centres.values()) for (const w of shifts) {
    const p = toPlane([qnum(Cn.c[0]) + w[0], qnum(Cn.c[1]) + w[1]]);
    if (!inside(p)) continue;
    const chk = signOf(lines, crossings, rotation(p, Cn.n), { within }), thr = sh.through(Cn.c);
    // (a lens lies along the strand it sits on; at a crossing, along a bisector of the two strands)
    const rot = thr.length === 1 ? angleOfFamily(thr[0]) : thr.length === 2 ? (angleOfFamily(thr[0]) + angleOfFamily(thr[1])) / 2 : 0;
    centres.push({ p, order: Cn.n, eps: Cn.s, rot: Cn.n === 2 ? rot : 0, check: chk, where: ft.wherePoint(Cn.c) });
  }
  for (const [lk, m] of ft.mirrors) {
    const { d, p: p0 } = ft.linept.get(lk), dd = toPlane([C[0] + qnum(d[0]), C[1] + qnum(d[1])]);
    for (const w of shifts) {
      const p = toPlane([qnum(p0[0]) + w[0], qnum(p0[1]) + w[1]]), l = lineThrough(p, dd), key = `${l.n.map((x) => x.toFixed(6))},${l.c.toFixed(4)}`, key2 = `${l.n.map((x) => (-x).toFixed(6))},${(-l.c).toFixed(4)}`;
      if (seen.has(key) || seen.has(key2)) continue;
      const seg = clipLine(l, region);
      if (!seg) continue;
      seen.add(key);
      mirrors.push({ a: seg[0], b: seg[1], eps: m.s, check: signOf(lines, crossings, reflection(p, dd), { within }), where: ft.whereLine(lk).what });
    }
  }
  return { key, title: FABRICS[key].title, study: st, lines, crossings, region, marks: { centres, mirrors }, window: { kind: 'square' } };
}
/** The piece of a line inside a convex polygon (null if none). */
export function clipLine(l, poly) {
  if (!poly || poly.length < 3) return null;
  const d = dirOf(l), p0 = [l.n[0] * l.c, l.n[1] * l.c];
  let lo = -Infinity, hi = Infinity;
  for (let k = 0; k < poly.length; k++) {
    const P = poly[k], Q = poly[(k + 1) % poly.length], e = [Q[0] - P[0], Q[1] - P[1]], ccw = crs(poly[1].map((v, i) => v - poly[0][i]), poly[2].map((v, i) => v - poly[1][i])) > 0 ? 1 : -1;
    // inside: ccw * crs(e, x - P) >= 0, with x = p0 + t d
    const a = ccw * crs(e, d), b = ccw * crs(e, [p0[0] - P[0], p0[1] - P[1]]);
    if (Math.abs(a) < 1e-12) { if (b < -1e-9) return null; continue; }
    const t = -b / a;
    if (a > 0) lo = Math.max(lo, t); else hi = Math.min(hi, t);
  }
  return hi - lo > 1e-6 ? [[p0[0] + lo * d[0], p0[1] + lo * d[1]], [p0[0] + hi * d[0], p0[1] + hi * d[1]]] : null;
}

const clipPoly = (poly, a, b) => {
  const out = [];
  for (let k = 0; k < poly.length; k++) {
    const P = poly[k], Q = poly[(k + 1) % poly.length], fp = dot(a, P) - b, fq = dot(a, Q) - b;
    if (fp <= 0) out.push(P);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) { const t = fp / (fp - fq); out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]); }
  }
  return out;
};
const stripPoly = (l, w, box) => clipPoly(clipPoly(box, l.n, l.c + w), [-l.n[0], -l.n[1]], -(l.c - w));
const cornerAt = (A, s, B, t) => meet({ n: A.n, c: A.c + s }, { n: B.n, c: B.c + t });
/** The parallelogram { s1 <= n_A.x - c_A <= s2 } and { t1 <= n_B.x - c_B <= t2 }. */
const quadOf = (A, s1, s2, B, t1, t2) => [cornerAt(A, s1, B, t1), cornerAt(A, s2, B, t1), cornerAt(A, s2, B, t2), cornerAt(A, s1, B, t2)];

/**
 * Straight strips over and under, as SVG. scene: { lines: [{ n, c, colour, half }], crossings: [{ i, j, p, over }],
 * window: { kind: 'square' } | { kind: 'circle', centre, r } (plane px, y up, origin at the panel's middle), faces:
 * { base, black } (tint the faces of colour black, as rule R reads them) or null, marks: { centres: [{ p, order, eps,
 * rot }], mirrors: [{ a, b, eps }] }, region (polygon: outlined; the fabric outside it is veiled if opts.veil),
 * extra (SVG drawn over the strips, under the marks) }.
 * Every strip is drawn whole with its dark edge (LOOK.rim times its half width); then at every crossing the upper
 * strip is drawn again across the lower one, with a gap of LOOK.halo px in the colour of the faces under it on either
 * side (the knot-diagram look). A crossing whose patch would reach a third strip is counted in stats.conflicts.
 * opts: { size (360), label (aria-label, plain text), veil (0..1), digits (2) }.
 */
export function stripsSvg(scene, opts = {}) {
  const o = { size: 360, digits: 2, veil: 0, ...opts }, S = o.size, H = S / 2, look = { ...LOOK, ...(scene.look || {}) };
  const f = (v) => { const t = v.toFixed(o.digits); return (t.indexOf('.') < 0 ? t : t.replace(/\.?0+$/, '')).replace(/^-0$/, '0'); };
  const P = (p) => `${f(H + p[0])} ${f(H - p[1])}`;
  const poly = (pts) => (pts.length < 3 ? '' : 'M' + pts.map(P).join('L') + 'Z');
  const win = scene.window || { kind: 'square' }, box = [[-H - 2, -H - 2], [H + 2, -H - 2], [H + 2, H + 2], [-H - 2, H + 2]];
  const lines = scene.lines, rimOf = (l) => look.rim * l.half;
  const faces = scene.faces || null, faceColour = (x) => (faces && parityOf(lines, x, faces.base) === (faces.black === undefined ? 1 : faces.black) ? look.tint : look.ground);
  // (whether a small polygon's box meets the window's box: the window clips the rest)
  const wb = win.kind === 'circle' ? [win.centre[0] - win.r, win.centre[1] - win.r, win.centre[0] + win.r, win.centre[1] + win.r] : [-H, -H, H, H];
  const boxMeetsWindow = (pts) => Math.min(...pts.map((p) => p[0])) < wb[2] && Math.max(...pts.map((p) => p[0])) > wb[0] && Math.min(...pts.map((p) => p[1])) < wb[3] && Math.max(...pts.map((p) => p[1])) > wb[1];
  let body = '';
  const stats = { lines: lines.length, crossings: 0, patched: 0, conflicts: [], elements: 0 };
  const el = (s) => { body += s + '\n'; stats.elements++; };
  // ground and the faces' tint
  const clip = win.kind === 'circle' ? ` clip-path="url(#${o.id || 'w'})"` : '';
  const defs = win.kind === 'circle' ? `<defs><clipPath id="${o.id || 'w'}"><circle cx="${f(H + win.centre[0])}" cy="${f(H - win.centre[1])}" r="${f(win.r)}"/></clipPath></defs>\n` : '';
  if (win.kind === 'circle') el(`<circle cx="${f(H + win.centre[0])}" cy="${f(H - win.centre[1])}" r="${f(win.r)}" fill="${look.ground}"/>`);
  else el(`<rect x="0" y="0" width="${S}" height="${S}" fill="${look.ground}"/>`);
  body += `<g${clip}>\n`;
  if (faces) {
    let d = '';
    for (const l of lines) { const s0 = side(l, faces.base) > 0 ? 1 : -1; d += poly(clipPoly(box, [s0 * l.n[0], s0 * l.n[1]], s0 * l.c)); }
    if ((faces.black === undefined ? 1 : faces.black) === 0) d += poly(box);
    el(`<path fill="${look.tint}" fill-rule="evenodd" d="${d}"/>`);
  }
  // the pile: lines of one colour that do not meet in the picture share a path element
  const groups = [];
  lines.forEach((l, i) => {
    const meetsIn = (m) => { const p = meet(l, m); return p && Math.abs(p[0]) < H + 40 && Math.abs(p[1]) < H + 40; };
    let g = groups.find((G) => G.colour === l.colour && G.idx.every((j) => !meetsIn(lines[j])));
    if (!g) groups.push(g = { colour: l.colour, idx: [] });
    g.idx.push(i);
  });
  for (const g of groups) {
    el(`<path fill="${mixHex(g.colour, look.edge, look.edgeMix)}" d="${g.idx.map((i) => poly(stripPoly(lines[i], rimOf(lines[i]), box))).join('')}"/>`);
    el(`<path fill="${g.colour}" d="${g.idx.map((i) => poly(stripPoly(lines[i], lines[i].half, box))).join('')}"/>`);
  }
  // the patches
  const halos = new Map(), rims = new Map(), bodies = new Map(), add = (m, k, d) => m.set(k, (m.get(k) || '') + d), m1 = 1;
  for (const x of scene.crossings) {
    if (x.over === undefined || x.over === null) continue;
    const U = lines[x.over], L = lines[x.over === x.i ? x.j : x.i], ru = rimOf(U), rl = rimOf(L), hw = look.halo;
    const outer = quadOf(U, -(ru + hw), ru + hw, L, -(rl + 2 * m1), rl + 2 * m1);
    if (!outer.every((p) => p) || !boxMeetsWindow(outer)) continue;
    stats.crossings++;
    lines.forEach((Cl, k) => {
      if (Cl === U || Cl === L) return;
      const sv = outer.map((p) => side(Cl, p)), rc = rimOf(Cl);
      if (Math.min(...sv) <= rc && Math.max(...sv) >= -rc) stats.conflicts.push({ over: x.over, under: x.over === x.i ? x.j : x.i, third: k, p: x.p.map((v) => +v.toFixed(2)) });
    });
    for (const su of [-1, 1]) for (const sl of [-1, 1]) {
      const pc = cornerAt(U, su * (ru + hw / 2), L, (sl * rl) / 2), col = faceColour(pc);
      add(halos, col, poly(quadOf(U, su > 0 ? ru : -(ru + hw), su > 0 ? ru + hw : -ru, L, sl > 0 ? 0 : -rl, sl > 0 ? rl : 0)));
    }
    add(rims, mixHex(U.colour, look.edge, look.edgeMix), poly(quadOf(U, -ru, ru, L, -(rl + m1), rl + m1)));
    add(bodies, U.colour, poly(quadOf(U, -U.half, U.half, L, -(rl + 2 * m1), rl + 2 * m1)));
    stats.patched++;
  }
  for (const [col, d] of halos) el(`<path fill="${col}" d="${d}"/>`);
  for (const [col, d] of rims) el(`<path fill="${col}" d="${d}"/>`);
  for (const [col, d] of bodies) el(`<path fill="${col}" d="${d}"/>`);
  if (scene.extra) body += scene.extra + '\n';
  body += '</g>\n';
  // the region of the marks
  const region = scene.region || [];
  if (region.length > 2) {
    // veil: the fabric outside the region lightened; veilIn: inside it (so that the marks stand out on it)
    if (o.veil > 0) el(`<path fill="#ffffff" fill-opacity="${o.veil}" fill-rule="evenodd" d="${poly(box)}${poly(region)}"/>`);
    if (o.veilIn > 0) el(`<path fill="#ffffff" fill-opacity="${o.veilIn}" d="${poly(region)}"/>`);
    el(`<path fill="none" stroke="${look.ink}" stroke-opacity="${o.regionInk === undefined ? 0.55 : o.regionInk}" stroke-width="1" d="${poly(region)}"/>`);
  }
  // the marks: mirrors (solid: eps = +1, dashed: eps = -1), then centres (filled: +1, hollow: -1)
  const marks = scene.marks || {}, mir = marks.mirrors || [], lw = o.markLine || 1.6;
  if (mir.length) {
    const seg = (m) => `M${P(m.a)}L${P(m.b)}`;
    if (o.casing !== 0) el(`<path fill="none" stroke="#ffffff" stroke-opacity="${o.casing || 0.85}" stroke-width="${f(lw + 2)}" stroke-linecap="round" d="${mir.map(seg).join('')}"/>`);
    const solid = mir.filter((m) => m.eps > 0), dashed = mir.filter((m) => m.eps < 0);
    if (solid.length) el(`<path fill="none" stroke="${look.ink}" stroke-width="${lw}" stroke-linecap="round" d="${solid.map(seg).join('')}"/>`);
    if (dashed.length) el(`<path fill="none" stroke="${look.ink}" stroke-width="${lw}" stroke-dasharray="${o.dash || '5 3.4'}" d="${dashed.map(seg).join('')}"/>`);
  }
  const shape = (m) => {
    const r = (o.markSize || 7) * (m.scale || 1), c = [H + m.p[0], H - m.p[1]], a0 = m.rot || 0, pt = (ang, rr) => [c[0] + rr * Math.cos(ang), c[1] - rr * Math.sin(ang)];
    const ngon = (n, rr, off) => 'M' + Array.from({ length: n }, (_, k) => pt(off + (2 * Math.PI * k) / n, rr).map(f).join(' ')).join('L') + 'Z';
    if (m.order === 2) { // a lens along the direction a0
      const L = 1.05 * r, R = (L * L + 0.36 * r * r) / (1.2 * r), A = pt(a0, L).map(f).join(' '), B = pt(a0 + Math.PI, L).map(f).join(' ');
      return `M${A}A${f(R)} ${f(R)} 0 0 1 ${B}A${f(R)} ${f(R)} 0 0 1 ${A}Z`;
    }
    if (m.order === 3) return ngon(3, 1.1 * r, Math.PI / 2 + a0);
    if (m.order === 4) return ngon(4, 1.05 * r, Math.PI / 4 + a0);
    if (m.order === 6) return ngon(6, 1.0 * r, a0);
    return ngon(m.order, r, a0);
  };
  const cs = marks.centres || [];
  for (const eps of [1, -1]) {
    const these = cs.filter((m) => m.eps === eps);
    if (!these.length) continue;
    const d = these.map(shape).join('');
    if (eps > 0) el(`<path fill="${look.ink}" stroke="#ffffff" stroke-width="1.3" stroke-linejoin="round" d="${d}"/>`);
    else el(`<path fill="#ffffff" stroke="${look.ink}" stroke-width="1.7" stroke-linejoin="round" d="${d}"/>`);
  }
  if (scene.overlay) body += scene.overlay + '\n';
  if (win.kind === 'circle') el(`<circle cx="${f(H + win.centre[0])}" cy="${f(H - win.centre[1])}" r="${f(win.r)}" fill="none" stroke="${look.rimInk}" stroke-width="1.2"/>`);
  else if (o.frame !== false) el(`<rect x="0.6" y="0.6" width="${S - 1.2}" height="${S - 1.2}" fill="none" stroke="${look.rimInk}" stroke-width="1.2"/>`);
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" role="img" aria-label="${esc(o.label || '')}">\n${defs}${body}</svg>\n`;
  stats.bytes = new TextEncoder().encode(svg).length;
  return { svg, stats };
}
