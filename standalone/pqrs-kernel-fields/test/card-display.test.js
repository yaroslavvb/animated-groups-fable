// card-display.test.js — src/card-display.js, the Twist each card shows (verification round 2, Sun 29 Nov 2026), on the
// page's own states (region.js moves, pillows' flips) and a clock of 16 ms frames:
//   · a twin exchange GLIDES (3333: PS|QR +1/4 -> -1/4 in 0.22 s, no frame's step over 0.1 turn), and only it: a
//     brisk drag shows every inactive card's own Twist exactly at every frame (round 1 left thumbs standing up to 0.37
//     turn behind: verify/revisual-1, verify/rejumps-1 C);
//   · a press during a glide changes nothing: the glide goes on as it would have (verify/rejumps-1 A), and a drag or a
//     key starts from the card's own number (B);
//   · the ends: a Twist that grazes +-1/2 keeps its thumb at the end it came from (verify/rejumps-1 I); further past
//     it, it is shown at the other end at once (a wrap); the cut never starts such a chart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, cardsOf, keyOf } from '../../pqrs-pillows/src/state.js';
import { flip } from '../../pqrs-pillows/src/flips.js';
import { limit, exchanges } from '../src/region.js';
import { createCardDisplay, GLIDE_MS, BAND } from '../src/card-display.js';

const wrapT = (x) => x - Math.round(x);
const FRAME = 16;
function run(st0, moves, { frames = 0, display = createCardDisplay(), t0 = 0 } = {}) {
  let st = st0, t = t0;
  const rows = [];
  rows.push({ st, shown: display.paint(cardsOf(st), st, t, { cold: true }), own: cardsOf(st) });
  for (const m of moves) { st = m(st); t += FRAME; const own = cardsOf(st); rows.push({ st, own, shown: display.paint(own, st, t) }); }
  for (let f = 0; f < frames; f++) { t += FRAME; const own = cardsOf(st); rows.push({ st, own, shown: display.paint(own, st, t) }); }
  return { rows, display, st, t };
}

test('a twin exchange glides: 3333, PS|QR +1/4 -> -1/4 over 0.22 s, from where its thumb is, no step over 0.1 turn', () => {
  const st0 = limit(stateFor('3333'), { tw: 0.01 }).state;
  const { rows } = run(st0, [(s) => limit(s, { tw: -0.002 }).state], { frames: 20 });
  const k = 2;                                                     // PS|QR, the fixed order
  assert.ok(rows[0].own[k].tw > 0.24 && rows[1].own[k].tw < -0.24, 'the exchange happened');
  assert.ok(Math.abs(rows[1].shown[k].shown - rows[0].shown[k].shown) < 1e-12, 'its thumb has not moved at the exchange\'s frame');
  let big = 0;
  for (let i = 2; i < rows.length; i++) big = Math.max(big, Math.abs(rows[i].shown[k].shown - rows[i - 1].shown[k].shown));
  assert.ok(big < 0.1, `largest step in a frame ${big.toFixed(3)}`);
  const end = rows[rows.length - 1].shown[k];
  assert.ok(Math.abs(end.shown - rows[rows.length - 1].own[k].tw) < 1e-12 && !end.gliding, 'it lands on its own Twist');
  const landed = rows.findIndex((r, i) => i > 1 && !r.shown[k].gliding);
  assert.ok(landed * FRAME >= GLIDE_MS - FRAME && landed * FRAME <= GLIDE_MS + 2 * FRAME, `landed after ${landed} frames`);
});

test('brisk drags without an exchange: every inactive card shows its own Twist exactly, every frame', () => {
  const cases = [
    ['3333', null, 0.05, 0.45, 5],          // 0.08 turn a frame (verify/revisual-1 brisk 3333)
    ['2345', '02|13', 0.30, 0.50, 14],      // PR|QS 0.014 a frame: PS|QR's own Twist moves 3-4 times as fast
    ['2345', '02|13', 0.03, 0.45, 14],
    ['3333', null, 0.0, 0.5, 8],            // 12 px a frame of a real mouse (verify/rejumps-1 C)
  ];
  for (const [sig, key, from, to, n] of cases) {
    let st = stateFor(sig);
    if (key && keyOf(st) !== key) st = flip(st, key).state;
    for (let i = 1; i <= 50; i++) st = limit(st, { tw: st.tw + (from - st.tw) / (51 - i) }).state;
    const moves = Array.from({ length: n }, (_, i) => (s) => limit(s, { tw: from + ((to - from) * (i + 1)) / n }).state);
    const { rows } = run(st, moves, { frames: 20 });
    // a card is exact at every frame but within GLIDE_MS after its own exchange (should the path make one)
    const since = [-1e9, -1e9, -1e9];
    rows.forEach((r, f) => {
      if (f > 0) exchanges(r.st).forEach((x, i) => { if (x !== exchanges(rows[f - 1].st)[i]) since[i] = f; });
      r.own.forEach((c, i) => {
        if (c.active || (f - since[i]) * FRAME < GLIDE_MS + FRAME) return;
        assert.ok(Math.abs(wrapT(r.shown[i].shown - c.tw)) < 1e-12, `${sig} ${from}->${to} frame ${f}: card ${i + 1} shows ${r.shown[i].shown.toFixed(4)} for its ${c.tw.toFixed(4)}`);
      });
    });
  }
});

test('a press (a flip) during a glide changes nothing: the glide goes on; drags and keys start from the own number', () => {
  const st0 = limit(stateFor('3333'), { tw: 0.01 }).state;
  const a = createCardDisplay(), b = createCardDisplay();
  const ex = (s) => limit(s, { tw: -0.002 }).state;
  const A = run(st0, [ex], { frames: 3, display: a }), B = run(st0, [ex], { frames: 3, display: b });
  // B: card 3 is pressed (made the cut) three frames into its glide; A is left alone
  const pressed = flip(B.st, '03|12').state;
  let tA = A.t, tB = B.t;
  for (let f = 0; f < 12; f++) {
    tA += FRAME; tB += FRAME;
    const sa = a.paint(cardsOf(A.st), A.st, tA), sb = b.paint(cardsOf(pressed), pressed, tB);
    assert.ok(Math.abs(sa[2].shown - sb[2].shown) < 1e-9, `frame ${f}: ${sa[2].shown} vs ${sb[2].shown} pressed`);
  }
  // in the middle of a glide, the number a drag or a key starts from is the card's own
  const C = run(st0, [ex], { frames: 3 });
  const own = cardsOf(C.st)[2];
  assert.ok(C.rows[C.rows.length - 1].shown[2].gliding);
  assert.equal(C.display.valueAt(2, own.tw, own.active), own.tw);
  assert.equal(C.display.nOf(2, own.tw, own.active), 0);
});

/** A card list with one inactive card's own Twist given (the other two still), on a fixed state (no exchange). */
function graze(seq, { active = false } = {}) {
  const st = stateFor('2345'), base = cardsOf(st), D = createCardDisplay();
  let t = 0;
  return seq.map((tw, f) => {
    const cards = base.map((c, i) => (i === 2 ? { ...c, tw, active } : { ...c, active: active ? false : c.active }));
    return D.paint(cards, st, (t += FRAME), { cold: f === 0 })[2];
  }).map((s) => ({ ...s, D }));
}

test('a Twist that grazes an end keeps its thumb there (2345 after a flick: -0.49993, +0.50000, +0.49998, -0.49999)', () => {
  const s = graze([-0.49963, -0.49981, -0.49993, 0.5, 0.49998, -0.49999, -0.49991]);
  for (const x of s) assert.ok(x.shown <= -0.5 + 1e-3 && x.shown >= -0.5 - BAND, `shown ${x.shown}`);
  assert.equal(s[4].n, -1); assert.ok(Math.abs(s[4].rep - (0.49998 - 1)) < 1e-12, 'its chart: the number written past the half');
  // the same from the other side
  const u = graze([0.4996, 0.4999, -0.5, -0.49997, 0.49995]);
  for (const x of u) assert.ok(x.shown >= 0.5 - 1e-3 && x.shown <= 0.5 + BAND, `shown ${x.shown}`);
});

test('further past an end the thumb is shown at the other end at once (a wrap), and the cut never starts a chart', () => {
  const s = graze([0.49, 0.497, 0.5, -0.498, -0.494, -0.48]);
  assert.ok(s[3].shown > 0.5 && s[3].n === 1, 'within the band: kept at its end');
  assert.ok(s[4].shown < -0.49 && s[4].n === 0, `past the band: the other end (${s[4].shown})`);
  const c = graze([0.49, 0.4997, -0.4997, -0.49], { active: true });
  assert.ok(c[2].shown < -0.49 && c[2].n === 0, `the cut's own Twist is the slider's: ${c[2].shown}`);
});

test('a card shown past an end gives the chart its drag and keys start from', () => {
  const s = graze([-0.4999, 0.49998]);
  const D = s[1].D, own = 0.49998;
  assert.equal(D.nOf(2, own, false), -1);
  assert.ok(Math.abs(D.valueAt(2, own, false) - (own - 1)) < 1e-12);
  // the same card made the cut keeps its chart (a press changes nothing) while its Twist is within the band
  assert.equal(D.nOf(2, own, true), -1);
  assert.equal(D.nOf(2, -0.49, true), 0, 'moved on from the end: the slider\'s own chart again');
});
