// fold.js — the fold of a hyperbolic tile into its orbifold's surface: rigid hinges along the kaleidoscope's
// mirrors, then a puff. Pure: no DOM. It is The Folding's src/folds/hinge.js in hyperbolic 3-space.
//
// The orbifold is two copies of the kaleidoscope's cell T, front and back, joined along the glued sides of T and open
// along its mirrors. The tile is cut by the kaleidoscope's lines into pieces that form a tree of hinges (mesh.js):
//
//   kinematics   M_root = identity,  M_c(theta) = M_parent(theta) ∘ Rot(hinge_c, theta): every piece turns about the
//                geodesic it shares with its parent, by the same angle theta: 0 -> π, lifting toward +z. These are
//                rotations of hyperbolic space about a geodesic of the paper (h3.js rotLine), so each piece stays a
//                piece of a hyperbolic plane, congruent to itself: nothing stretches. At theta = π every piece lies
//                on the root's cell: even depth face up, odd depth face down.
//   puff         a point of piece c with T-coordinates u is pushed off its piece's plane, before the piece is moved,
//                by the height  h(u) = H · prod over the glued sides s of sqrt(dist(u, side s) / D_s)  toward the
//                paper's −z side (the outside of the finished shape), along the geodesic at right angles to the
//                plane; H is set so that the highest point is `plump` inradii of T high. Near a glued side h ~ sqrt(distance): front and back join smoothly; at a corner between two
//                glued sides h is linear: a cone point; on a mirror h does not vanish: the rim opens like a mouth.
//                The puff is the one step that is not an isometry: two flat copies of T cannot enclose anything.
//
// What is drawn is the Poincaré ball's picture of all this (h3.js toBall): the flat paper is the ball's equatorial
// disc, which is the Poincaré disc.
//
//   createFold(O, D, mesh, opts) -> { mesh, stops, duration, plump, H,
//       poser(t) -> pose(x, piece, height, out3)   the ball point of the tile point x = [x, y, w] of `piece`
//       heightOf(x, piece)                         its puff height h(u)
//       fill(t, pos: Float32Array(3n))             every mesh vertex at t
//       closed(x) -> [X, Y, Z]                     where a plane point ends at t = 1, by the kaleidoscope's fold alone:
//                                                  the G-invariant map the seams must agree with }

import { form, apply } from './h2.js';
import { ident4, mul4, rotLine } from './h3.js';
import { hingeSchedule } from '../../src/folds/hinge.js';

/** Height of the puffed sheet at its highest point, as a fraction of T's inradius (The Folding's TUNING). */
export const PLUMP = { default: 0.56, '237': 0.85, '*237': 0.85, '3*4': 0.72, '2223': 0.5 };

export function createFold(O, D, mesh, opts = {}) {
  const K = O.K, plump = opts.plump ?? PLUMP[O.id] ?? PLUMP.default, top = plump * K.inradius;
  const glued = [];
  for (let i = 0; i < K.k; i++) if (O.glued[i]) glued.push(i);
  // D_s: the farthest a point of T is from side s
  const far = glued.map((s) => Math.max(...K.verts.map((v) => Math.asinh(Math.max(0, form(v, K.normals[s]))))));
  /** The profile at u in T's frame: the product over the glued sides, 0 on them, less than 1 everywhere. */
  function profile(u) {
    if (!glued.length) return 0;
    let h = 1;
    for (let i = 0; i < glued.length; i++) {
      const d = Math.asinh(form(u, K.normals[glued[i]]));
      if (!(d > 0)) return 0;
      h *= Math.sqrt(d / far[i]);
    }
    return h;
  }
  const pieces = mesh.pieces, order = [];
  for (let q = [mesh.root], h = 0; h < q.length; h++) { order.push(q[h]); for (const pc of pieces) if (pc.parent === q[h]) q.push(pc.index); }
  // H: the profile's own top is brought to `top` (the tile's pieces cover T, so its vertices find that top)
  const hv = new Float64Array(mesh.n);
  let zMax = 0;
  for (let v = 0; v < mesh.n; v++) { hv[v] = profile([mesh.U[3 * v], mesh.U[3 * v + 1], mesh.U[3 * v + 2]]); if (hv[v] > zMax) zMax = hv[v]; }
  const H = zMax > 0 ? top / zMax : 0;
  for (let v = 0; v < mesh.n; v++) hv[v] *= H;
  /** h(u) for u in T's frame. */
  const height = (u) => H * profile(u);
  const heightOf = (x, piece) => height(apply(pieces[piece].Minv, x));
  const still = !glued.length || pieces.length < 2;

  const mats = pieces.map(() => ident4()), rot = new Array(16), sch = [0, 0];
  let tAt = NaN, beta = 0;
  function setTime(t) {
    if (t === tAt) return;
    tAt = t;
    hingeSchedule(t, sch);
    const theta = sch[0];
    beta = sch[1];
    for (const c of order) {
      const pc = pieces[c];
      if (pc.parent < 0) { mats[c] = ident4(); continue; }
      rotLine(pc.hinge, theta, rot);
      mul4(mats[pc.parent], rot, mats[c]);
    }
  }
  function place(x0, x1, x2, piece, h, out, o = 0) {
    const M = mats[piece], bh = beta * h, ch = bh ? Math.cosh(bh) : 1, sh = bh ? Math.sinh(bh) : 0;
    const a = x0 * ch, b = x1 * ch, c = -sh, d = x2 * ch;
    const X = M[0] * a + M[1] * b + M[2] * c + M[3] * d, Y = M[4] * a + M[5] * b + M[6] * c + M[7] * d;
    const Z = M[8] * a + M[9] * b + M[10] * c + M[11] * d, W = M[12] * a + M[13] * b + M[14] * c + M[15] * d, k = 1 / (1 + W);
    out[o] = X * k; out[o + 1] = Y * k; out[o + 2] = Z * k;
    return out;
  }
  function poser(t) {
    setTime(t);
    return (x, piece, h, out = [0, 0, 0], o = 0) => place(x[0], x[1], x[2], piece, h, out, o);
  }
  function fill(t, pos) {
    setTime(t);
    const X = mesh.X, P = mesh.piece;
    for (let v = 0, n = mesh.n; v < n; v++) place(X[3 * v], X[3 * v + 1], X[3 * v + 2], P[v], hv[v], pos, 3 * v);
    return pos;
  }
  /** Where the plane point x ends at t = 1, from the kaleidoscope alone: T's point of its orbit, lifted by ∓h. */
  function closed(x) {
    const f = K.fold(x);
    let par = 0;
    for (const s of f.word) if (O.glued[s]) par ^= 1;
    const rootPar = (() => { let p = 0; for (const s of pieces[mesh.root].cell.word) if (O.glued[s]) p ^= 1; return p; })();
    const sheet = par ^ rootPar;                               // 0: the root's sheet (face up, puffed down)
    const world = apply(pieces[mesh.root].M, f.u), h = height(f.u), ch = Math.cosh(h), sh = Math.sinh(h);
    const P = [world[0] * ch, world[1] * ch, (sheet ? 1 : -1) * sh, world[2] * ch], k = 1 / (1 + P[3]);
    return [P[0] * k, P[1] * k, P[2] * k];
  }
  return {
    mesh, plump, H, still, heightOf, poser, fill, closed, heights: hv,
    stops: [{ t: 0, label: 'flat' }, { t: 1, label: 'closed' }],
    duration: still ? 0 : 6,
  };
}
