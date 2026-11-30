// carry.js — the view arithmetic of a press (a flip), as PQRS pillows' pattern-glue.js does it, with one change at the
// first slider step after it. Pure; no DOM.
//
// A press draws nothing (glue.still): the pane keeps showing the old cut's model through its view V (old frame ->
// screen). At the next slider move the new cut's model is laid where the picture was: V . pending, pending = the flips'
// invQ in order (new frame -> old frame). That map is defined only up to a symmetry of the picture on its right, and
// WHICH representative is taken decides which copy of the new cut's pair frame the pane then holds still while the
// slider moves. Pillows takes it by the tile of the model after the step; then the copy held still at the first step
// can lie far from the view (2 units and more), and the picture near the middle moves several times as much in that
// one step as in the next ones (seen: 2345, a press on PS|QR, a Twist step of 0.0023: 3.6 x the median change, the
// held pair's copies near the middle 3 to 4 css px; dev/pattern/dbg-pressjump.mjs). Here it is taken by the tile of the
// FLIPPED orbifold before the step (flips.js flip of the state shown, to the new cut: the same orbifold, the new frame):
// the copy held still is the one round the middle of the view, as in every later step.
//
//   carriedView(Vbefore, pending, model, kind) -> V      Vbefore . pending, times the symmetry of `model` that brings the
//                                                        tile under the middle of the view home
//   layModelFor(shownState, nextState) -> model | null   the flipped orbifold's model (the state shown, flipped to the
//                                                        next state's cut), or null when the cut did not change
//   recentreStartView(V, model)                          that last step alone
import { GE, psuMul, psuInv, psuApplyDisc, psuToSO21, so21ToPSU, buildPatternModel } from '../../../two-features-two-handles/src/handles.js';
import { flip } from '../../../pqrs-pillows/src/flips.js';
import { keyOf } from '../../../pqrs-pillows/src/state.js';
import { locateTilePSU } from './pane.gen.js';
import { mul, apply, det } from '../../../classification-of-surfaces/src/sym/geom.js';

export function recentreStartView(Vstart, model) {
  const { D, A } = model, kind = D.G.kind;
  if (kind === 'E') {
    let Vc = Vstart.slice();
    const far = (M) => { const p = apply(M, D.at); return p[0] * p[0] + p[1] * p[1]; };
    for (let guard = 0; guard < 120; guard++) {
      let best = -1, bd = far(Vc) - 1e-9;
      for (let i = 0; i < D.n; i++) { const d = far(mul(Vc, A.maps[i])); if (d < bd) { bd = d; best = i; } }
      if (best < 0) break;
      Vc = mul(Vc, A.maps[best]);
    }
    return GE.fix(Vc, 1);
  }
  let vPsu = so21ToPSU(Vstart, det(Vstart) < 0);
  const { g } = locateTilePSU(D, A, psuApplyDisc(psuInv(vPsu), [0, 0]));
  vPsu = psuMul(vPsu, g);
  return psuToSO21(vPsu);
}

export function carriedView(Vbefore, pending, model, kind) {
  let V = kind === 'H'
    ? psuToSO21(psuMul(so21ToPSU(Vbefore, det(Vbefore) < 0), so21ToPSU(pending, false)))
    : GE.fix(mul(Vbefore, pending), 1);
  try { V = recentreStartView(V, model); } catch (err) { /* the bookkeeping is then done on the next set */ }
  return V;
}

/** The model of the orbifold shown, flipped to the next state's cut (its frame is the next state's before the step). */
export function layModelFor(shownState, nextState) {
  if (!shownState || !nextState) return null;
  const key = keyOf(nextState);
  if (key === keyOf(shownState)) return null;
  try { return buildPatternModel(flip(shownState, key).state); } catch (err) { return null; }
}
