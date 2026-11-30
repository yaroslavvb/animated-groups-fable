// fixed.js — the chainmail HELD STILL on the round sphere while a Twist goes on: the "fix" box. Pure: no DOM.
//
// His ask (Sun 29 Nov 2026, about 16:15): 'Add a checkbox "fix" to the rightmost visualization which fixes the current
// state of chainmail on the sphere, that still allows the centers to rotate, and computues corresponding pattern
// accordingly'.
//
// Unfixed, the chainmail belongs to the orbifold: at every state its collars are that state's (the cone points'
// Voronoi cells), so while a Twist turns the two upper cone points the collars re-form round them all the time.
// FIXED, the collars are curves drawn on the sphere, the ones of the state at which the box was ticked, and they stay
// where they are. The Twist goes on turning the upper cap, with its two cone points, under them. Then the page works
// the other way round: the sphere's picture is the given thing, and the Pattern pane shows what those fixed curves
// are in the pattern now (spherelift.js follows each back through the sphere of the present state).
//
// What it shows. A collar is a ring round its cone point only for as long as the cone point stays inside it. Turned
// on, an upper cone point walks out of its own ring and into its neighbour's: a ring then holds two cone points, or
// none, or another one, and in the pattern it is no longer a ring of its own kind (round two cone points it is an
// endless line; round none, a small loop that repeats). A whole turn brings the cone points back, and the pattern too.
//
//   fixedChain(state, card, { link })     the chainmail of `state`, laid on the unit sphere of that state's cut (card:
//                                         state.js cardsOf(state), the active one):
//       { key, curves: [{ kind: 'ring' | 'piece', f, pts: Float32Array(3 n), edge?: Float32Array }] }
//       in the order they are drawn (the solid's: S's ring first, P's last; interlinked, pillow by pillow, its two
//       rings and then the piece of one that lies over the other). A ring's chain ends where it began. A piece's
//       `pts` is its colour's stretch, `edge` its dark edge's (a little shorter at both ends).
//   liftChain(fixed, state, card, memo, { whole })   those curves in the pattern of ANOTHER state of the same cut:
//       [{ kind, f, pieces: [[[x, y, z] …] …], edges?: [[[x, y, z] …] …] }]   points of that state's pair frame
//       pieces: the curve sheet by sheet (spherelift.js pieces): what is drawn, under every motion of the pattern;
//       edges: a piece's dark edge, the same way. whole: also `path` (and `edge`), the curve as ONE unbroken path
//       (spherelift.js path), for whoever asks how it runs: it is not for drawing (see there).
//   memo: an object kept between calls: the sphere's discs (smooth.js) are begun from it.

import { smoothOf } from './smooth.js';
import { chainmailOf } from './chainmail.js';
import { createLift } from './spherelift.js';

/** A chain of points of the pair frame, laid on the unit sphere M: 3 numbers a point. */
function laid(M, chain) {
  const pts = [];
  for (let i = 0; i + 1 < chain.length; i++) {
    const seg = M.trace(chain[i], chain[i + 1], 1);
    for (let k = i && pts.length ? 3 : 0; k < seg.length; k++) pts.push(seg[k]);
  }
  return pts;
}

export function fixedChain(state, card, { link = false } = {}) {
  const M = smoothOf(state, card, { radius: 1 }), C = chainmailOf(state, { link }), curves = [];
  const ring = (f) => {
    const cone = C.cones[f];
    if (!cone || cone.ring.length < 3) return;
    const all = cone.fine && cone.fine.length >= 3 ? cone.fine : cone.ring, turn = all.length / cone.order;
    try {
      // one turn of the collar: on the sphere it is a closed curve (its last point is its first, turned)
      const pts = laid(M, all.slice(0, turn + 1));
      if (pts.length >= 9) { pts[pts.length - 3] = pts[0]; pts[pts.length - 2] = pts[1]; pts[pts.length - 1] = pts[2]; curves.push({ kind: 'ring', f, pts: Float32Array.from(pts) }); }
    } catch (err) { /* a collar that cannot be laid is left out */ }
  };
  const piece = (f) => {
    const cone = C.cones[f], over = cone && cone.over && cone.over[0];
    if (!over) return;
    try { curves.push({ kind: 'piece', f, pts: Float32Array.from(laid(M, over.body)), edge: Float32Array.from(laid(M, over.edge)) }); } catch (err) { /* the ring stays under its mate there */ }
  };
  if (C.link) for (const pr of C.link.pairs) { ring(pr.y); ring(pr.x); if (pr.ok) piece(pr.y); }
  else for (let f = 3; f >= 0; f--) ring(f);
  return { key: `${state.orders.join('')}|${state.perm.join('')}|${state.L}|${state.tw}|${link ? 1 : 0}`, curves, linked: !!C.link };
}

export function liftChain(fixed, state, card, memo = null, { whole = false } = {}) {
  const M = smoothOf(state, card, { radius: 1, memo }), L = createLift(M.mesh(), M.kind, M.jumps), out = [];
  for (const c of fixed.curves) {
    const item = { kind: c.kind, f: c.f, pieces: L.pieces(c.pts) };
    if (c.edge) item.edges = L.pieces(c.edge);
    if (whole) { item.path = L.path(c.pts); if (c.edge) item.edge = L.path(c.edge); }
    out.push(item);
  }
  return out;
}
