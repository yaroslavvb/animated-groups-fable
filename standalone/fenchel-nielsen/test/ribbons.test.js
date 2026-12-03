// The ribbons' widths (pattern.js, ribOf). His note, Thu 3 Dec 2026, on 23∞: "the blue one is very thick and overlaps
// everything else. Everything else is essentially not visible, redo the logic for ribbon widths to make colors more
// equally represented".
import test from 'node:test';
import assert from 'node:assert/strict';
import { rims, collars, ribOf, RIB_WIDE, RIB_THIN, RIB_FILL, OVERLAP, OWN } from '../src/pattern.js';
import { makeModel, parseSignature, featuresOf, setLen, setTw, rangeOf } from '../src/model.js';

const model = (text) => makeModel(parseSignature(text));
/** Each feature's ribbon's half-width, by its name. */
const widths = (m) => { const got = m.kind === 'H' ? rims(m) : null, out = {}; for (const x of featuresOf(m)) { const r = got[x.key]; if (r) out[x.name] = { rib: ribOf(r.room), room: r.room }; } return out; };

test('a ribbon without a measure of its room is as wide as it always was', () => {
  assert.equal(ribOf(null), RIB_WIDE);
  assert.equal(ribOf(undefined), RIB_WIDE);
  assert.equal(RIB_WIDE, 0.075);
  assert.equal(ribOf({ oth: 4, own: 4 }), RIB_WIDE);
  assert.equal(ribOf({ oth: Infinity, own: Infinity }), RIB_WIDE);
});

test('it is no wider than the gap its rim has to a neighbour\'s: 2 (overlap - 1) of the way to the wall between two features, 2 (1 - OWN) between two copies of one', () => {
  // another feature's wall 0.3 off: the two rims' middle lines are 0.16 x 0.3 = 0.048 apart
  assert.ok(Math.abs(2 * ribOf({ oth: 0.3, own: 4 }) - RIB_FILL * 2 * (OVERLAP - 1) * 0.3) < 1e-12);
  // a copy of itself 0.2 off: 0.32 x 0.2 = 0.064
  assert.ok(Math.abs(2 * ribOf({ oth: 4, own: 0.2 }) - RIB_FILL * 2 * (1 - OWN) * 0.2) < 1e-12);
  // the narrower of the two
  assert.equal(ribOf({ oth: 0.3, own: 0.1 }), ribOf({ oth: 4, own: 0.1 }));
  // and never thinner than a hairline, however near the wall
  assert.equal(ribOf({ oth: 0, own: 4 }), RIB_THIN);
  assert.equal(ribOf({ oth: 1e-6, own: 1e-6 }), RIB_THIN);
});

test('it grows with the room, without a step, from the hairline to the full width', () => {
  let last = RIB_THIN;
  for (let h = 0; h <= 1.2; h += 0.001) { const r = ribOf({ oth: h, own: 4 }); assert.ok(r >= last - 1e-15 && r - last < 0.001 * (OVERLAP - 1) * RIB_FILL + 1e-12, `at ${h}`); last = r; }
  assert.equal(last, RIB_WIDE);
});

test('surfaces with room keep their ribbons: 33333, 234567, oo, o33, a sphere with four cusps', () => {
  for (const text of ['33333', '234567', 'oo', 'o33', 'iiii']) {
    const w = widths(model(text));
    for (const [name, x] of Object.entries(w)) assert.equal(x.rib, RIB_WIDE, `${text}: ${name}`);
  }
  // 3333 is on the edge: its walls are 0.88 off, the gap 0.141, the ribbon that and no longer 0.15
  for (const x of Object.values(widths(model('3333')))) assert.ok(x.rib > 0.068 && x.rib < RIB_WIDE);
});

test('23∞, the surface of his note: every ribbon fits the gap it has, and none is more than a third wider than another', () => {
  const w = widths(model('23i')), all = Object.values(w);
  assert.equal(all.length, 3);
  for (const x of all) {
    assert.ok(x.rib < 0.03 && x.rib > RIB_THIN, String(x.rib));
    assert.ok(2 * x.rib <= 2 * (OVERLAP - 1) * x.room.oth + 1e-12 && 2 * x.rib <= 2 * (1 - OWN) * x.room.own + 1e-12);
  }
  const lo = Math.min(...all.map((x) => x.rib)), hi = Math.max(...all.map((x) => x.rib));
  assert.ok(hi / lo < 1.34, `${lo} .. ${hi}`);
  // (the two cone points share their nearest wall: the same width)
  assert.ok(Math.abs(w.P2.rib - w.Q3.rib) < 1e-9);
});

test('on every surface tried no ribbon is wider than the gap to the nearest neighbour\'s (or it is the hairline)', () => {
  for (const text of ['3333', '2223', '2345', '22222', '222222', '23i', '237', '238', '245', '334', '2ii', 'o2222', '333*', 'o*', '33*23', '22*i', '22f', 'of', '222f']) {
    const w = widths(model(text));
    for (const [name, x] of Object.entries(w)) {
      assert.ok(x.rib >= RIB_THIN && x.rib <= RIB_WIDE, `${text}: ${name}`);
      if (x.rib > RIB_THIN) assert.ok(2 * x.rib <= RIB_FILL * Math.min(2 * (OVERLAP - 1) * x.room.oth, 2 * (1 - OWN) * x.room.own) + 1e-12, `${text}: ${name}`);
    }
  }
});

test('a Length or a Twist moved in small steps changes no ribbon\'s width at a stroke', () => {
  // (23∞ has no Length to move: three features, one shape)
  for (const text of ['2223', '2345', '22222', 'o2222']) {
    // (every cut of the surface, made or still held by the page)
    const m = model(text), ids = Object.keys(m.st.cuts).map(Number), { lo, hi } = rangeOf(m);
    assert.ok(ids.length >= 1 && hi > lo, text);
    let swept = 0;
    for (const id of ids) {
      swept++;
      let last = null, worst = 0;
      const N = 120;
      for (let i = 0; i <= N; i++) {
        setLen(m, id, lo + ((Math.min(hi, lo + 3) - lo) * i) / N);
        const w = widths(m);
        if (last) for (const k of Object.keys(w)) worst = Math.max(worst, Math.abs(w[k].rib - last[k].rib));
        last = w;
      }
      // (a step of the Length is 0.025 at most; a wall moves no faster than that, and a ribbon by (overlap - 1) of it,
      // or (1 - OWN) of it against its own copy)
      assert.ok(worst < 0.025 * (1 - OWN) + 1e-9, `${text}: the Length of ${id}: ${worst}`);
      last = null; worst = 0;
      for (let i = 0; i <= N; i++) {
        setTw(m, id, -0.5 + i / N);
        const w = widths(m);
        if (last) for (const k of Object.keys(w)) worst = Math.max(worst, Math.abs(w[k].rib - last[k].rib));
        last = w;
      }
      assert.ok(worst < 0.012, `${text}: the Twist of ${id}: ${worst}`);
    }
    assert.ok(swept >= 1, text);
  }
});

test('the flat 2222 has the same rule: half the way to the nearest other cone point is its room', () => {
  const m = model('2222'), got = collars(m);
  assert.equal(got.length, 4);
  for (const ring of got) {
    assert.ok(ring.room && ring.room.oth > 0 && Number.isFinite(ring.room.oth));
    const rib = ribOf(ring.room);
    assert.ok(rib >= RIB_THIN && rib <= RIB_WIDE);
    assert.ok(rib === RIB_WIDE || 2 * rib <= 2 * (OVERLAP - 1) * ring.room.oth + 1e-12);
  }
});
