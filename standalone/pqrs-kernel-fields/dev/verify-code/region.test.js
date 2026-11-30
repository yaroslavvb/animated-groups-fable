// region.test.js — the region, the tracks, the stop rule and Play (src/region.js): the fast part (under 20 s here).
// The long walks over many signatures are test/region-walks.test.js (REGION_LONG=1, remote); the table of all 4096
// signatures is test/region-tracks.test.js.
//
// What is checked here, and against what:
//   * the closed forms against PQRS pillows' own engine (flips.js neighbour, state.js cardsOf, the triangle's partners)
//   * the box bounds of the branch and bound ARE lower bounds (points sampled inside random boxes)
//   * R is intrinsic: allowed() and the shortest loops agree through every card and the engine's twin moves
//   * each track x the whole Twist circle lies inside R and keeps the cut no longer than its twin (TIE_SLACK), checked
//     against the engine's own loops at dense grids, and a hair above each track's top it does not
//   * limit: the Length stops at its track's ends, a Twist off the track stops a hair inside, a start outside moves
//     inward and nothing freezes; the judges' recipes (style j04 trap, framefree ratchet, fidelity recipe2) are safe
//   * Play: glides an off-track Length onto its track, then a whole turn returns the cut and the three cards
//   * rangesOf and allowed do not change at a press
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, cardsOf, activate, withNumbers, keyOf, CARD_KEYS, PRESETS } from '/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-pillows/src/state.js';
import { neighbour, triangle, swap, relation, flip } from '/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-pillows/src/flips.js';
import * as RG from '/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields/dev/verify-code/region.js';

/**
 * A press, as the page makes it (state.js activate) but without re-tying pillows' paisley print, which this page does
 * not draw and which costs 50 - 100 ms a press: the same perm, orders, L, tw and carried triangle (FRAMES.md T 19).
 */
const press = (s, key) => (key === keyOf(s) ? s : flip(s, key).state);

const I = RG._internals;
const WIDE = { lRange: [0.05, 16] };
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const at = (st, L, tw) => withNumbers(st, { L, tw }, WIDE);
const wrapDiff = (a, b) => { const d = a - b; return d - Math.round(d); };

/** The shortest loops of a state from the ENGINE: its three cards and their partners, by Vieta descent (no region.js). */
function engineShortest(state) {
  const tr = triangle(state), kind = tr.kind, X = tr.loops.map((lp) => lp.X), byKey = {};
  const cs = state.orders.map((n) => Math.cos(Math.PI / n));
  const kap = tr.loops.map((lp) => cs[lp.slots[0][0]] * cs[lp.slots[0][1]] + cs[lp.slots[1][0]] * cs[lp.slots[1][1]]);
  for (let n = 0; n < 400; n++) {
    let best = -1, val = 0, gain = 1e-13;
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3, l = (i + 2) % 3;
      const t = kind === 'E' ? Math.sqrt(Math.max(0, 2 * X[j] ** 2 + 2 * X[l] ** 2 - X[i] ** 2)) : 2 * X[j] * X[l] - 2 * kap[i] - X[i];
      if ((X[i] - t) / Math.max(1, X[i]) > gain) { gain = (X[i] - t) / Math.max(1, X[i]); best = i; val = t; }
    }
    if (best < 0) break;
    X[best] = val;
  }
  tr.loops.forEach((lp, i) => { byKey[lp.key] = X[i]; });
  return CARD_KEYS.map((k) => byKey[k]);
}
/** Inside R, read from the engine alone: every partition's shortest X at least its bound (region.js boundsOf). */
const engineMargin = (state) => { const B = RG.boundsOf(state).B, X = engineShortest(state); return Math.min(...CARD_KEYS.map((k, i) => (X[i] - B[k]) / B[k])); };
/** The cut against its twin in the engine's own triangle (natural): twin / cut - 1. */
function engineTie(state) {
  const { tri, ...bare } = state, tr = triangle(bare), rel = relation(tr.kind, bare.orders, tr.loops);
  return rel.partner[0] / tr.loops[0].X - 1;
}

test('closed forms: the fan and the shortest loops are the engine\'s', () => {
  let worst = 0, worstS = 0;
  for (const k of ['2222', '3333', '2223', '2345', '4444', '2299', '9999', '5432']) {
    const open = stateFor(k);
    for (let n = 0; n < 40; n++) {
      const st = at(press(open, CARD_KEYS[n % 3]), 0.4 + 6 * rnd() * (k === '2222' ? 0.25 : 1), rnd() - 0.5);
      const F = I.frameOf(st);
      for (const j of [-3, -2, -1, 0, 1, 2, 3]) {
        const e = neighbour(st, j).X, m = I.fanX(F.c, F.flat, st.L, st.tw, j);
        worst = Math.max(worst, Math.abs(e - m) / e);
      }
      const mine = RG.shortest(st).map((s) => s.X), theirs = engineShortest(st);
      for (let i = 0; i < 3; i++) worstS = Math.max(worstS, Math.abs(mine[i] - theirs[i]) / theirs[i]);
    }
  }
  assert.ok(worst < 1e-12, `fan loops: ${worst}`);
  assert.ok(worstS < 1e-11, `shortest loops: ${worstS}`);
});

test('the branch and bound\'s box bounds are lower bounds (and exact at a point)', () => {
  const out = {}, pt = {};
  for (const k of ['2222', '3333', '2223', '2345', '2299', '9999']) {
    const open = stateFor(k);
    for (const key of CARD_KEYS) {
      const F = I.frameOf(press(open, key));
      for (let n = 0; n < 60; n++) {
        const L1 = 0.3 + 6 * rnd() * (F.flat ? 0.3 : 1), L2 = L1 + 0.5 * rnd() * rnd(), a1 = 0.5 * rnd(), a2 = Math.min(0.5, a1 + 0.3 * rnd() * rnd());
        I.boxMargins(F, L1, L2, a1, a2, out);
        const C = {}; for (const c of I.CLAUSES) C[c] = Infinity;
        for (let m = 0; m < 40; m++) {
          const L = L1 + (L2 - L1) * rnd(), a = a1 + (a2 - a1) * rnd();
          I.boxMargins(F, L, L, a, a, pt);
          for (const c of I.CLAUSES) C[c] = Math.min(C[c], pt[c]);
        }
        for (const c of I.CLAUSES) assert.ok(out[c] <= C[c] + 1e-12 * (1 + Math.abs(C[c])), `${k} ${key} ${c}: bound ${out[c]} > ${C[c]} on [${L1}, ${L2}] x [${a1}, ${a2}]`);
        // the circle's bound: below every Twist
        I.circleMargins(F, L1, L2, out);
        for (let m = 0; m < 30; m++) {
          const L = L1 + (L2 - L1) * rnd(), a = 0.5 * rnd();
          I.boxMargins(F, L, L, a, a, pt);
          for (const c of I.CLAUSES) assert.ok(out[c] <= pt[c] + 1e-12 * (1 + Math.abs(pt[c])), `${k} ${key} circle ${c}`);
        }
      }
    }
  }
});

test('R is a set of orbifolds: allowed and its margins agree through every card and twin move', () => {
  let n = 0, worst = 0;
  for (const k of ['2222', '3333', '2223', '2345', '4444', '2229', '2299', '9999']) {
    const open = stateFor(k), tr = RG.tracksOf(open);
    for (let s = 0; s < 25; s++) {
      const i = s % 3, t = tr[i], base = press(open, CARD_KEYS[i]);
      // states near the edge as well as inside: Lengths a little past the track
      let st = at(base, t.lmin * 0.95 + (t.lmax * 1.15 - t.lmin * 0.95) * rnd(), rnd() - 0.5);
      const a = RG.margins(st), ans = RG.allowed(st);
      for (const key of CARD_KEYS) {
        const other = press(st, key), b = RG.margins(other);
        for (const kk of CARD_KEYS) worst = Math.max(worst, Math.abs(a.region[kk] - b.region[kk]));
        if (Math.abs(a.least) > 1e-10) assert.equal(RG.allowed(other), ans, `${k}: allowed differs through ${key}`);
        n++;
      }
      for (const w of ['lo', 'hi']) {
        const tw = swap(st, w).state, b = RG.margins(tw);
        for (const kk of CARD_KEYS) worst = Math.max(worst, Math.abs(a.region[kk] - b.region[kk]));
      }
      // and against the engine's own descent
      assert.ok(Math.abs(engineMargin(st) - a.least) < 1e-10, `${k}: the engine reads ${engineMargin(st)}, region.js ${a.least}`);
    }
  }
  assert.ok(worst < 1e-11, `margins differ by ${worst} across cards`);
  assert.ok(n > 500);
});

test('each track x the whole Twist circle is inside R with the cut no longer than its twin; a hair above its top it is not', () => {
  for (const k of ['2222', '3333', '2223', '2345', '4444', '2229', '2299', '9999', '2233', '5432']) {
    const open = stateFor(k), tr = RG.tracksOf(open);
    tr.forEach((t, i) => {
      assert.ok(t.lmax > t.lmin, `${k} ${t.key}: empty`);
      const base = press(open, t.key);
      let leastR = Infinity, leastTie = Infinity;
      for (let a = 0; a <= 24; a++) {
        const L = t.lmin + ((t.lmax - t.lmin) * a) / 24;
        for (let b = 0; b <= 40; b++) {
          const st = at(base, L, -0.5 + b / 40);
          leastR = Math.min(leastR, engineMargin(st));
          leastTie = Math.min(leastTie, engineTie(st) + RG.TIE_SLACK);
        }
      }
      assert.ok(leastR >= 0, `${k} ${t.key}: R fails on the track (${leastR})`);
      assert.ok(leastTie >= -1e-12, `${k} ${t.key}: the cut is longer than its twin on the track (${leastTie})`);
      // just above the top: some Twist fails (the track is the largest), found by the exact least over the circle
      const F = I.cardFrame(RG.regionOf(k), t.key), up = I.circleMargins(F, t.lmax * (1 + 1e-6), t.lmax * (1 + 1e-6), {});
      if (t.end !== 'hard') assert.ok(Math.min(...I.CLAUSES.map((c) => up[c])) < RG.HAIR, `${k} ${t.key}: the track could be longer`);
      // and the least over the circle at the top is attained: a Twist where the engine reads the binding clause near 0
      const top = I.circleMargins(F, t.lmax, t.lmax, {});
      assert.ok(Math.min(...I.CLAUSES.map((c) => top[c])) >= RG.HAIR, `${k} ${t.key}: the top is not inside by the hair`);
    });
  }
});

test('the openings of the presets and of a few typed signatures: inside R, the cut on its track and no longer than its twin', () => {
  for (const k of [...PRESETS, '2229', '2299', '9999', '5432', '2468', '3399', '2233']) {
    const open = stateFor(k), tr = RG.tracksOf(open), i = CARD_KEYS.indexOf(keyOf(open)), m = RG.margins(open);
    assert.ok(RG.allowed(open) && m.least > 0, `${k}: outside`);
    assert.ok(open.L >= tr[i].lmin && open.L <= tr[i].lmax, `${k}: the cut's Length ${open.L} is off its track [${tr[i].lmin}, ${tr[i].lmax}]`);
    assert.ok(m.clauses.tie >= 0 && m.reduced, `${k}: the cut is longer than its twin`);
    // no card of an opening off its track for the tie's sake (TIE_SLACK); only R's own reach (two 2s) may put it off
    const r = RG.rangesOf(open);
    r.forEach((x, j) => { if (x.off) assert.ok(tr[j].end !== 'tie' || x.L[1] > tr[j].lmax * 1.001, `${k} ${x.key}: off by a hair`); });
  }
});

test('limit: a Length stops at its track\'s ends; a Twist is free all the way round inside its track', () => {
  for (const k of ['3333', '2345', '2222', '2223']) {
    const open = stateFor(k), tr = RG.tracksOf(open);
    for (let i = 0; i < 3; i++) {
      const t = tr[i], st = at(press(open, t.key), 0.5 * (t.lmin + t.lmax), 0.1);
      const up = RG.limit(st, { L: t.lmax + 5 }), dn = RG.limit(st, { L: 0.01 });
      assert.equal(up.stopped, 'L'); assert.equal(up.state.L, t.lmax);
      assert.equal(dn.stopped, 'L'); assert.equal(dn.state.L, t.lmin);
      // at either end, the Twist goes the whole way, in small steps, and no stop is met
      for (const L of [t.lmin, t.lmax, 0.5 * (t.lmin + t.lmax)]) {
        let s = RG.limit(st, { L }).state;
        for (let n = 0; n < 100; n++) {
          const r = RG.limit(s, { tw: -0.5 + n / 99 });
          assert.ok(r.stopped === null || (r.stopped === 'tw'), `${k} ${t.key} at L ${L}: stopped ${r.stopped} at Twist ${s.tw}`);
          s = r.state;
        }
        assert.equal(s.tw, 0.5);
      }
    }
  }
});

test('limit: off its track a Twist stops a hair inside, never outside R, never frozen; a start outside moves inward', () => {
  const open = stateFor('3333');
  // a card carried off its track by another card's Twist: PQ|RS short, the others long at Twist 0 of the cut
  let st = RG.limit(open, { L: 1.7 }).state;
  const r0 = RG.rangesOf(st), off = r0.filter((x) => x.off);
  assert.ok(off.length >= 1, 'a short cut pushes a card off its track');
  const key = off[0].key;
  st = press(st, key);
  let stops = 0;
  for (const dir of [1, -1]) {
    let s = st;
    for (let n = 0; n < 300; n++) {
      const r = RG.limit(s, { tw: s.tw + dir * 0.004 });
      if (r.stopped === 'region') stops += 1;
      s = r.state;
      const m = RG.margins(s);
      assert.ok(m.least >= 0 && m.clauses.tie >= 0, `outside after a Twist step: ${JSON.stringify(m.clauses)}`);
    }
    // at the stop: both sliders can still move somewhere
    const L = RG.limit(s, { L: s.L - 0.01 }).state.L, tA = RG.limit(s, { tw: s.tw + 0.003 }).state.tw, tB = RG.limit(s, { tw: s.tw - 0.003 }).state.tw;
    assert.ok(L < s.L, 'the Length moves back toward the track');
    assert.ok(tA !== s.tw || tB !== s.tw, 'the Twist moves one way at least');
  }
  assert.ok(stops > 0, 'the Twist met the region\'s edge');
  // a start outside R (a link): moves that do not make it worse are taken, the way in works
  const { tri, ...bare } = press(open, '01|23');
  const outside = { ...bare, L: 0.9, tw: 0.1 };
  assert.equal(RG.allowed(outside), false);
  const inward = RG.limit(outside, { L: 1.2 }).state;
  assert.ok(inward.L > 0.9 && RG.margins(inward).least > RG.margins(outside).least, 'inward');
  const worse = RG.limit(outside, { L: 0.7 });
  assert.ok(worse.state.L >= 0.9 - 1e-9, 'not further out');
  assert.equal(RG.admit(outside).changed, true);
  assert.ok(RG.allowed(RG.admit(outside).state));
});

test('the judges\' recipes: style j04 trap, framefree ratchet, fidelity recipe2 (3333): no state outside, nothing frozen', () => {
  const check = (s, what) => {
    const m = RG.margins(s);
    assert.ok(m.least >= 0 && m.clauses.tie >= 0, `${what}: outside (${m.least}, tie ${m.clauses.tie})`);
    for (const key of CARD_KEYS) {
      const a = press(s, key);
      for (const w of ['L', 'tw']) {
        const v = a[w], moved = [0.003, -0.003].some((d) => RG.limit(a, { [w]: v + d }).state[w] !== v);
        assert.ok(moved, `${what}: card ${key} ${w} frozen at ${v}`);
      }
    }
  };
  // style j04: open 2222; on PQ|RS set Twist 0.3, then Length 1.494 (past this track's top: it stops there); drag the
  // Twist down by slider steps
  let s = stateFor('2222');
  s = RG.limit(s, { tw: 0.3 }).state;
  s = RG.limit(s, { L: 1.494 }).state;
  for (let n = 0; n < 800; n++) { s = RG.limit(s, { tw: s.tw - 0.001 }).state; if (n % 100 === 0) check(s, `j04 step ${n}`); }
  check(s, 'j04 end');
  // framefree ratchet: press PR|QS, Length up (stops at its track), Twist to 0, PS|QR to 1/4, press PR|QS again ...
  s = stateFor('2222');
  for (let round = 0; round < 4; round++) {
    s = press(s, '02|13'); s = RG.limit(s, { L: 1.7177 }).state;
    for (let n = 0; n < 60; n++) s = RG.limit(s, { tw: s.tw + (0 - s.tw) / 6 }).state;
    s = press(s, '03|12');
    for (let n = 0; n < 60; n++) s = RG.limit(s, { tw: s.tw + (0.25 - s.tw) / 6 }).state;
    check(s, `ratchet round ${round}`);
  }
  const Ls = cardsOf(s).map((c) => c.L), tr = RG.tracksOf(s);
  assert.ok(Ls.every((L, i) => L <= tr[i].lmax * 1.4), `no ratchet: ${Ls}`);
  // fidelity recipe2 on 3333: press PQ|RS, Length to its stop; press PS|QR, Twist to its stop; press PQ|RS
  s = stateFor('3333');
  s = press(s, '01|23'); s = RG.limit(s, { L: 0.5 }).state;
  s = press(s, '03|12');
  for (let n = 0; n < 300; n++) s = RG.limit(s, { tw: s.tw - 0.004 }).state;
  s = press(s, '01|23');
  check(s, 'recipe2');
});

test('Play: a Length off its track glides onto it (0.4 s), then the Twist goes round; a whole turn returns the state', () => {
  for (const k of ['3333', '2345', '2222', '2299']) {
    const open = stateFor(k), tr = RG.tracksOf(open);
    // a card carried off its track, pressed, then played
    let s = RG.limit(open, { L: tr[CARD_KEYS.indexOf(keyOf(open))].lmin }).state;
    const ranges = RG.rangesOf(s), j = ranges.findIndex((x) => x.off), key = j >= 0 ? ranges[j].key : CARD_KEYS[1];
    s = press(s, key);
    const i = CARD_KEYS.indexOf(key), t = tr[i];
    let p = null, frames = 0, glided = 0;
    const L0 = s.L;
    while ((p === null || p.phase === 'glide') && frames < 200) { const r = RG.playStep(s, p, 1 / 60); s = r.state; p = r.play; frames++; if (p.phase === 'glide') glided++; }
    assert.ok(s.L >= t.lmin && s.L <= t.lmax, `${k}: on its track after the glide (${s.L})`);
    if (L0 > t.lmax) assert.ok(glided >= 20 && glided <= 26, `${k}: the glide took ${glided} frames`);
    // a whole turn: the Twist rises by 1 in all (it wraps at +1/2), never falls
    const start = s, cards0 = cardsOf(s);
    let turned = 0, prevTw = s.tw, falls = 0;
    for (let f = 0; f < 2000 && turned < 1; f++) {
      const r = RG.playStep(s, p, 1 / 60);
      const d = wrapDiff(r.state.tw, prevTw);
      if (d < 0) falls++;
      turned += d; prevTw = r.state.tw; s = r.state; p = r.play;
      const m = RG.margins(s);
      assert.ok(m.least >= 0 && m.clauses.tie >= 0, `${k}: Play left the region at Twist ${s.tw}`);
    }
    assert.equal(falls, 0, `${k}: the Twist went back`);
    // land exactly a whole turn on, then compare
    s = RG.turn(s, -(turned - 1));
    assert.ok(Math.abs(s.L - start.L) < 1e-12 && Math.abs(wrapDiff(s.tw, start.tw)) < 1e-9, `${k}: the cut came back (${s.L}, ${s.tw})`);
    const cards1 = cardsOf(s);
    cards0.forEach((c, n) => {
      assert.ok(Math.abs(cards1[n].L - c.L) < 1e-8 * c.L, `${k}: card ${c.key} came back to ${cards1[n].L} from ${c.L}`);
    });
  }
});

test('a press changes nothing the region shows: ranges, tracks, allowed', () => {
  for (const k of ['3333', '2345', '2299']) {
    let s = stateFor(k);
    for (let n = 0; n < 4; n++) {
      s = press(s, CARD_KEYS[n % 3]);
      s = RG.limit(s, n % 2 ? { tw: rnd() - 0.5 } : { L: s.L * (0.7 + 0.6 * rnd()) }).state;
      const a = RG.rangesOf(s), al = RG.allowed(s);
      for (const key of CARD_KEYS) {
        const pressed = key === keyOf(s) ? s : activate(s, key).state, b = RG.rangesOf(pressed);
        b.forEach((x, i) => {
          assert.ok(Math.abs(x.L[0] - a[i].L[0]) < 1e-9 && Math.abs(x.L[1] - a[i].L[1]) < 1e-9 && x.off === a[i].off, `${k}: card ${x.key}'s range changed at a press`);
        });
        assert.equal(RG.allowed(pressed), al);
      }
    }
  }
});

test('moves keep pillows\' bookkeeping of the cards; the region\'s rule only acts at a tie', () => {
  // from states made by moves (reduced triangles), region.js moveTo equals state.js withNumbers
  let same = 0, n = 0;
  for (const k of ['3333', '2345', '2223']) {
    let s = stateFor(k);
    for (let m = 0; m < 40; m++) {
      s = press(s, CARD_KEYS[m % 3]);
      const want = m % 2 ? { tw: s.tw + 0.05 * (rnd() - 0.5) } : { L: s.L * (1 + 0.05 * (rnd() - 0.5)) };
      const r = RG.limit(s, want);
      if (r.state === s) continue;
      const theirs = withNumbers(s, { L: r.state.L, tw: r.state.tw }, WIDE);
      n++;
      const a = cardsOf(r.state), b = cardsOf(theirs);
      if (a.every((c, i) => Math.abs(c.L - b[i].L) < 1e-12 * c.L && Math.abs(wrapDiff(c.tw, b[i].tw)) < 1e-12)) same++;
      else {
        // where they differ, a card stood at a tie, or within TIE_SLACK of one (the cut was pressed inside a shallow
        // lobe): the Length step is at most about 2 TIE_SLACK X / sqrt(X^2 - 1) (H), 2222: TIE_SLACK L
        a.forEach((c, i) => {
          const X = Math.cosh(c.L / 2), bound = 2.2 * RG.TIE_SLACK * (X / Math.sqrt(Math.max(1e-12, X * X - 1))) + 1e-9;
          assert.ok(Math.abs(c.L - b[i].L) <= bound, `${k}: card ${c.key} differs from pillows' by ${c.L - b[i].L} (bound ${bound})`);
        });
      }
      s = r.state;
    }
  }
  assert.ok(n > 60 && same >= n - 6, `region.js and pillows agree on ${same} of ${n} moves`);
});

test('a state stopped at the region\'s edge reads inside through every card (one answer at the very edge)', () => {
  let n = 0;
  for (const k of ['3333', '2345', '2222', '2299']) {
    const open = stateFor(k), tr = RG.tracksOf(open);
    for (let i = 0; i < 3; i++) {
      // a short cut carries the other cards off their tracks; press one, turn its Twist to the edge both ways
      const s0 = RG.limit(press(open, CARD_KEYS[i]), { L: tr[i].lmin * (1 + 0.2 * rnd()) }).state;
      for (const r of RG.rangesOf(s0).filter((x) => x.off)) {
        for (const dir of [1, -1]) {
          let s = press(s0, r.key), res = null;
          for (let m = 0; m < 400; m++) { res = RG.limit(s, { tw: s.tw + dir * 0.003 }); if (res.stopped === 'region') break; s = res.state; }
          if (!res || res.stopped !== 'region') continue;
          const edge = res.state, a = RG.margins(edge);
          assert.ok(a.least >= 0 && a.clauses.tie >= 0, `${k}: outside at a stop`);
          for (const key of CARD_KEYS) {
            const b = RG.margins(press(edge, key));
            assert.ok(b.least >= 0, `${k}: the stop at ${edge.tw} reads outside through ${key} (${b.least})`);
            assert.equal(RG.allowed(press(edge, key)), true);
          }
          n++;
        }
      }
    }
  }
  assert.ok(n >= 6, `${n} stops met`);
});
