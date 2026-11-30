// surface-show.test.js — src/surface/show.js, the page's door to the Surface pane (pillows' showSurface, no bake):
//   · a press (flip) draws nothing and leaves the model alone; the next draw, of any kind, takes the field of the
//     state the MESH was made for (sm.state), never the page's newer cut;
//   · cold sets the model; a move holds the moved card's first pair when that card is the cut; steady is passed on;
//   · lookOnly does not call the model; resetSurface relevels, redraws and hands the pane the turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, withNumbers, activate, keyOf } from '/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-pillows/src/state.js';
import { createSurfaceModel } from '/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields/src/surface/model.js';
import { showSurface, resetSurface } from '/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields/dev/verify-code/show.js';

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
