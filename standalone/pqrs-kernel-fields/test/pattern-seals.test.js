// pattern-seals.test.js — the partition lines (src/pattern/seals.js): the six seals of the three cards, in their
// partitions' colours, 1 css px at 75 %, held 0.3 own radii off the cone points (the order at each end found on the
// engine's tile); near a twin exchange each card's seals cross-faded with its twin's, whose seals are those flips.js
// swap gives; and through a Twist sweep across 0 and across the wrap no line's weight jumps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPatternModel } from '../../two-features-two-handles/src/handles.js';
import { stateFor, withNumbers, cardsOf, activate, turnTwist, CARD_KEYS } from '../../pqrs-pillows/src/state.js';
import { swap } from '../../pqrs-pillows/src/flips.js';
import { PART_RGB } from '../../pqrs-pillows/src/colors.js';
import { sealLines, sealSets, ownRadius, orbifoldArea, SEAL } from '../src/pattern/seals.js';
import { dist } from '../src/pattern/copies.js';

const modelOf = (st) => ({ ...buildPatternModel(st), design: () => [] });
const samePair = (kind, [p, q], [r, s]) => (dist(kind, p, r) < 1e-7 && dist(kind, q, s) < 1e-7) || (dist(kind, p, s) < 1e-7 && dist(kind, q, r) < 1e-7);

test('own radii: a quarter of the orbifold round each cone point', () => {
  for (const n of [2, 3, 5, 9]) {
    const A = orbifoldArea('H', [2, 3, 4, 5]), r = ownRadius('H', n, A);
    assert.ok(Math.abs((2 * Math.PI * (Math.cosh(r) - 1)) / n - A / 4) < 1e-12);
  }
  assert.equal(orbifoldArea('E', [2, 2, 2, 2]), 2);
  assert.ok(Math.abs((Math.PI * ownRadius('E', 2, 2) ** 2) / 2 - 0.5) < 1e-12);
});

for (const sig of ['2222', '3333', '2223', '2345', '4444', '2346']) {
  test(`${sig}: six seals, each a card's arc held 0.3 own radii off both cone points, in its partition's colour`, () => {
    let st = stateFor(sig);
    for (const step of ['own', '02|13', 'twist', '03|12', '01|23']) {
      if (step === 'twist') st = withNumbers(st, { tw: 0.21 });
      else if (step !== 'own') st = activate(st, step).state;
      const model = modelOf(st), kind = model.D.G.kind, area = orbifoldArea(kind, st.orders), lines = sealLines(st, model), cards = cardsOf(st);
      const own = lines.filter((l) => !l.twin);
      assert.equal(own.length, 6, `${sig} ${step}: six seals`);
      for (const l of lines) {
        assert.deepEqual(l.color, PART_RGB[l.part]);
        assert.equal(l.width, SEAL.width);
        assert.ok(l.alpha > 0 && l.alpha <= SEAL.alpha + 1e-12);
        assert.ok(!l.once);
      }
      cards.forEach((card) => {
        const part = CARD_KEYS.indexOf(card.key), mine = own.filter((l) => l.part === part);
        assert.equal(mine.length, 2);
        mine.forEach((l, i) => {
          const [p, q] = card.seals[i], len = dist(kind, p, q), hp = SEAL.hold * ownRadius(kind, l.ends[0], area), hq = SEAL.hold * ownRadius(kind, l.ends[1], area);
          assert.ok(Math.abs(dist(kind, p, l.a) - hp) < 1e-9, 'held off its first cone point by 0.3 of its own radius');
          assert.ok(Math.abs(dist(kind, q, l.b) - hq) < 1e-9, 'and off its second');
          assert.ok(Math.abs(dist(kind, p, l.a) + dist(kind, l.a, l.b) + dist(kind, l.b, q) - len) < 1e-9, 'on the arc itself');
          // the orders at the ends are those of the pair the seal joins
          assert.deepEqual([...l.ends].sort(), card.pairs[i].map((f) => st.orders[st.perm.indexOf(f)]).sort());
        });
      });
    }
  });
}

test('the twin of a card near its tie is the loop flips.js swap puts in its place, and the weights cross at the tie', () => {
  for (const sig of ['3333', '2345', '2222', '2223']) {
    for (const tw of [-0.004, 0.004, 0.497, -0.497]) {
      const st = withNumbers(stateFor(sig), { tw }), sets = sealSets(st), kind = st.orders.every((n) => n === 2) ? 'E' : 'H';
      const near = sets.filter((s) => s.twin);
      assert.ok(near.length >= 1, `${sig} tw ${tw}: a card near its tie`);
      for (const s of near) {
        assert.ok(s.w > 0.4 && s.w <= 0.5, `${sig} tw ${tw}: near the tie the two are nearly even (${s.w})`);
        const other = cardsOf(swap(st, s.id).state).find((c) => c.key === s.key);
        assert.ok(s.twin.every((pr) => other.seals.some((q) => samePair(kind, pr, q))), `${sig} tw ${tw}: ${s.key} twin seals are swap's`);
      }
    }
  }
});

test('a Twist sweep through 0 and round the wrap: no seal family changes its weight by much in one step', () => {
  for (const sig of ['3333', '2345', '2222']) {
    let st = withNumbers(stateFor(sig), { tw: -0.06 });
    const weightOf = (s) => {
      // per partition: the weights of its distinct arcs, read as a multiset of (alpha) by part
      const lines = sealLines(s, modelOf(s));
      return [0, 1, 2].map((p) => lines.filter((l) => l.part === p).map((l) => l.alpha).sort((a, b) => a - b));
    };
    let prev = weightOf(st), worst = 0;
    for (let k = 0; k < 48; k++) {
      st = withNumbers(st, { tw: -0.06 + 0.0025 * (k + 1) });
      const cur = weightOf(st);
      for (let p = 0; p < 3; p++) if (cur[p].length === prev[p].length) cur[p].forEach((a, i) => { worst = Math.max(worst, Math.abs(a - prev[p][i])); });
      prev = cur;
    }
    assert.ok(worst < 0.05, `${sig}: through Twist 0 a seal's alpha moves at most ${worst.toFixed(4)} a step of 0.0025`);
    st = withNumbers(stateFor(sig), { tw: 0.47 });
    prev = weightOf(st); worst = 0;
    for (let k = 0; k < 24; k++) {
      st = turnTwist(st, 0.0025);
      const cur = weightOf(st);
      for (let p = 0; p < 3; p++) if (cur[p].length === prev[p].length) cur[p].forEach((a, i) => { worst = Math.max(worst, Math.abs(a - prev[p][i])); });
      prev = cur;
    }
    assert.ok(worst < 0.05, `${sig}: round the wrap a seal's alpha moves at most ${worst.toFixed(4)} a step`);
  }
});

test('a press changes no line: the same arcs with the same weights whichever card is the cut, also at a tie', () => {
  // compared where frames do not matter: per partition, the drawn arcs' lengths and alphas
  const sign = (st) => {
    const m = modelOf(st), kind = m.D.G.kind, lines = sealLines(st, m);
    return [0, 1, 2].map((p) => lines.filter((l) => l.part === p).map((l) => [+dist(kind, l.a, l.b).toFixed(7), +l.alpha.toFixed(7)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  };
  for (const sig of ['3333', '2345', '2222', '2223']) {
    for (const tw of [0, 0.003, 0.03, 0.2, 0.499]) {
      const st = withNumbers(stateFor(sig), { tw }), before = sign(st);
      for (const key of CARD_KEYS) {
        const after = sign(activate(st, key).state);
        assert.deepEqual(after, before, `${sig} tw ${tw}: pressing ${key} changes no line`);
      }
    }
  }
});
