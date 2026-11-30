// surface-show.test.js — src/surface/show.js, the page's door to the Surface pane (pillows' showSurface, no bake):
//   · a press (flip) draws nothing and leaves the model alone; the next draw, of any kind, takes the field of the
//     state the MESH was made for (sm.state), never the page's newer cut;
//   · cold sets the model; a move holds the moved card's first pair when that card is the cut; steady is passed on;
//   · lookOnly does not call the model; resetSurface relevels, redraws and hands the pane the turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, withNumbers, activate, keyOf } from '../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../src/surface/model.js';
import { showSurface, resetSurface } from '../src/surface/show.js';

function fakePane() {
  const log = [];
  return {
    log,
    setField: (fd, look) => log.push(['setField', fd, look]),
    showFrame: (fr, o) => log.push(['showFrame', fr, o]),
    render: () => log.push(['render']),
    turn: (r, s) => log.push(['turn', r, s]),
  };
}
function spyModel() {
  const sm = createSurfaceModel(), calls = [];
  return {
    calls,
    set: (st) => { calls.push(['set', st]); return sm.set(st); },
    update: (st, o) => { calls.push(['update', st, o]); return sm.update(st, o); },
    frame: () => sm.frame(), relevel: () => sm.relevel(),
    get state() { return sm.state; }, get shown() { return sm.shown; },
  };
}
const fdOf = (st, look) => ({ key: `${keyOf(st)}|${st.L}|${st.tw}|${look.k}`, st });

test('cold, then a move: set, then update holding the moved cut\'s first pair; the fd is the drawn state\'s', () => {
  const pane = fakePane(), sm = spyModel(), look = { k: 1 };
  const st = withNumbers(stateFor('3333'), { tw: 0.2 });
  const r = showSurface(pane, sm, st, fdOf, look, { cold: true });
  assert.equal(r.drawn, true);
  assert.equal(sm.calls[0][0], 'set');
  assert.deepEqual(pane.log.map((e) => e[0]), ['setField', 'showFrame', 'render']);
  assert.equal(pane.log[0][1].st, st);
  assert.equal(pane.log[1][2].y, pane.log[1][1].corners, 'the field\'s points: the frame\'s corners');
  const next = withNumbers(st, { tw: 0.25 });
  showSurface(pane, sm, next, fdOf, look, { moved: keyOf(next), dragging: true });
  assert.deepEqual(sm.calls[1][2], { hold: [next.perm[0], next.perm[1]], steady: false });
  showSurface(pane, sm, withNumbers(next, { tw: 0.3 }), fdOf, look, { moved: 'not-the-cut' });
  assert.equal(sm.calls[2][2].hold, null);
  showSurface(pane, sm, withNumbers(next, { tw: 0.31 }), fdOf, look, { moved: keyOf(next), steady: true });
  assert.equal(sm.calls[3][2].steady, true);
});

test('a press draws nothing; the redraw after it (look) takes sm.state\'s field, not the new cut\'s', () => {
  const pane = fakePane(), sm = spyModel(), look = { k: 1 };
  const st = withNumbers(stateFor('2345'), { tw: 0.11 });
  showSurface(pane, sm, st, fdOf, look, { cold: true });
  const n = pane.log.length, calls = sm.calls.length;
  const r = activate(st, '02|13');
  const res = showSurface(pane, sm, r.state, fdOf, look, { flip: { invQ: r.invQ } });
  assert.equal(res.drawn, false);
  assert.equal(pane.log.length, n, 'the pane was not touched');
  assert.equal(sm.calls.length, calls, 'the model was not called');
  showSurface(pane, sm, sm.state, fdOf, { k: 2 }, { lookOnly: true });
  assert.equal(sm.calls.length, calls, 'lookOnly: the model was not called');
  const set = pane.log.filter((e) => e[0] === 'setField').pop();
  assert.equal(set[1].st, st, 'the field of the state the mesh was made for');
  assert.equal(set[2].k, 2);
});

test('resetSurface: relevel, redraw at once, then the eased turn (none under reduced motion: 0 s)', () => {
  const pane = fakePane(), sm = spyModel(), look = { k: 1 };
  let st = withNumbers(stateFor('4444'), { tw: 0.1 });
  showSurface(pane, sm, st, fdOf, look, { cold: true });
  for (let i = 1; i <= 25; i++) { st = withNumbers(st, { tw: 0.1 + 0.012 * i }); showSurface(pane, sm, st, fdOf, look, { moved: keyOf(st) }); }
  pane.log.length = 0;
  assert.equal(resetSurface(pane, sm, fdOf, look, { reducedMotion: false }), true);
  assert.deepEqual(pane.log.map((e) => e[0]), ['setField', 'showFrame', 'render', 'turn']);
  assert.equal(pane.log[3][2], 0.5);
  pane.log.length = 0;
  assert.equal(resetSurface(pane, sm, fdOf, look, { reducedMotion: true }), false, 'already level: nothing to turn');
});

// Verification round, Sun 29 Nov 2026 (the code verifier's F1): the solid is eased ONCE, by the model, in its own frame
// before the pose. show.js easeFlat squashed it again after the pose and about the marks' centroid (3333 PQ|RS at Twist
// 0.02: the shown thinnest spread 0.16 of the model's). Failed before the fix in show.js, passes after it.
import { flatEasing } from '../src/surface/show.js';
import { moveTo } from '../src/region.js';
test('showSurface shows the model\'s eased solid as it is (no second squash)', () => {
  const st0 = stateFor('3333');
  for (const tw of [0.02, 0.06, 0.1]) {
    const sm = createSurfaceModel({ levels: 3 });
    let shown = null;
    const pane = { setField() {}, showFrame(f) { shown = f; }, render() {} };
    showSurface(pane, sm, moveTo(st0, st0.L, tw), null, null, { cold: true });
    const model = flatEasing(sm.frame(0).marks.map((k) => k.p)).sigma, page = flatEasing(shown.marks.map((k) => k.p)).sigma;
    assert.ok(Math.abs(page / model - 1) < 1e-9, `Twist ${tw}: the page shows the thinnest spread at ${(page / model).toFixed(3)} of the model's eased solid`);
  }
});
