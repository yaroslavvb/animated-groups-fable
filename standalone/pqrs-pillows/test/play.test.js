// play.test.js — a Twist that plays round and round: its pace (src/play.js), its button on the cards (src/cards.js),
// and the solid's pose while it plays (src/surface-model.js `steady`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAY_TURNS, PLAY_EASE, halfTime, twistAt, clockOf, pastFlat, startAt, advance } from '../src/play.js';
import { createSurfaceModel } from '../src/surface-model.js';
import { createCards } from '../src/cards.js';
import * as S from '../src/state.js';

const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the pace: 0.16 turns a second as on PQRS weaves, slower only within 0.006 of a flat Twist; a half turn in 3.2 s', () => {
  assert.equal(PLAY_TURNS, 0.16);
  const T = halfTime();
  assert.ok(Math.abs(T - (0.5 + 2 * PLAY_EASE) / PLAY_TURNS) < 1e-12 && T > 3.125 && T < 3.25);
  assert.equal(twistAt(0), 0);
  assert.ok(Math.abs(twistAt(T) - 0.5) < 1e-12);
  // rising all the way, the clock is its inverse, and the pace is even in the middle
  let last = -1;
  for (let i = 0; i <= 2000; i++) {
    const t = (T * i) / 2000, x = twistAt(t);
    assert.ok(x > last - 1e-15, `rising at ${t}`);
    assert.ok(Math.abs(clockOf(x) - t) < 1e-7, `the clock of ${x} is ${t} (${clockOf(x)})`);
    last = x;
  }
  const mid = (twistAt(1.6 + 1e-3) - twistAt(1.6)) / 1e-3;
  assert.ok(Math.abs(mid - PLAY_TURNS) < 1e-9, `the pace in the middle is ${mid}`);
  // within the eased stretch the SQUARE ROOT of the distance from the flat state rises evenly: the solid's thickness
  const te = (2 * PLAY_EASE) / PLAY_TURNS, r = (t) => Math.sqrt(twistAt(t));
  assert.ok(Math.abs((r(te / 2) - r(0)) - (r(te) - r(te / 2))) < 1e-12);
  assert.ok(Math.abs(twistAt(te) - PLAY_EASE) < 1e-12 && Math.abs(twistAt(T - te) - (0.5 - PLAY_EASE)) < 1e-12);
});

test('a play begins where the Twist is and goes round: the steps add up to a whole turn in two half times', () => {
  for (const tw of [0, 0.2, -0.3, 0.5, -0.5, 0.4999, -0.0001, 0.003]) {
    const p = startAt(tw);
    assert.ok(Math.abs(p.x - pastFlat(tw)) < 1e-15 && p.x >= 0 && p.x < 0.5);
    assert.ok(Math.abs(twistAt(p.tau) - p.x) < 1e-9, `the clock agrees at ${tw}`);
    let sum = 0, worst = 0;
    const frames = Math.round((2 * halfTime()) * 60);
    for (let i = 0; i < frames; i++) { const step = advance(p, (2 * halfTime()) / frames); assert.ok(step >= 0); worst = Math.max(worst, step); sum += step; }
    assert.ok(Math.abs(sum - 1) < 1e-9, `a whole turn from ${tw}: ${sum}`);
    assert.ok(worst <= PLAY_TURNS / 60 * 1.05, `no frame's step is over the even pace (${worst})`);
  }
  assert.equal(pastFlat(0.5), 0);
  assert.equal(pastFlat(-0.5), 0);
  assert.ok(Math.abs(pastFlat(-0.2) - 0.3) < 1e-15);
});

test('while a Twist plays the solid is posed by its state: nothing jumps at the start, a whole turn ends exactly where it began, and it passes the flat states gently', () => {
  for (const sig of ['3333', '2345', '2222']) for (const start of [0.1, -0.27]) {
    let st = S.withNumbers(S.stateFor(sig), { tw: start });
    const sm = createSurfaceModel({ levels: 2 }).set(st);
    // turned by hand first (another card's drag), so that the play does not begin in the level pose
    st = S.withNumbers(st, { tw: start + 0.05 });
    sm.update(st, { hold: [st.perm[0], st.perm[1]] });
    const size = Math.max(...sm.shown.map((p) => Math.hypot(...p))), first = sm.shown, clock = startAt(st.tw);
    let worst = 0, begin = null;
    const frames = Math.round(2 * halfTime() * 60);
    for (let i = 0; i < frames; i++) {
      const before = sm.shown;
      st = S.turnTwist(st, advance(clock, (2 * halfTime()) / frames));
      sm.update(st, { hold: [st.perm[0], st.perm[1]], steady: true });
      const move = Math.max(...sm.shown.map((p, f) => dist3(p, before[f]))) / size;
      if (i === 0) begin = move;
      worst = Math.max(worst, move);
    }
    assert.ok(begin < 0.02, `${sig}: the first step moves a cone point by ${begin} of the solid's size`);
    assert.ok(worst < 0.06, `${sig}: no step moves a cone point by more than ${worst} of the solid's size (the flat states are passed gently)`);
    const off = Math.max(...sm.shown.map((p, f) => dist3(p, first[f]))) / size;
    assert.ok(off < 1e-6, `${sig} from ${start}: after a whole turn the cone points are ${off} of the solid's size from where they were`);
    // and the play over, a slider's own step goes on from there
    const again = S.withNumbers(st, { tw: st.tw + 0.01 }), was = sm.shown;
    sm.update(again, { hold: [again.perm[0], again.perm[1]] });
    assert.ok(Math.max(...sm.shown.map((p, f) => dist3(p, was[f]))) / size < 0.08);
  }
});

// ---- the button (a stand-in DOM: what cards.js touches) ----
function fakeHost() {
  const make = (tag) => {
    const listeners = {};
    const e = {
      tagName: tag.toUpperCase(), children: [], parentNode: null, dataset: {}, style: {}, attrs: {}, className: '', textContent: '', hidden: false,
      appendChild(c) { c.parentNode = e; e.children.push(c); return c; },
      append(...cs) { for (const c of cs) e.appendChild(c); },
      setAttribute(k, v) { e.attrs[k] = String(v); },
      getAttribute(k) { return k in e.attrs ? e.attrs[k] : null; },
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
      fire(type, ev = {}) { const event = { type, defaultPrevented: false, preventDefault() { event.defaultPrevented = true; }, ...ev }; for (const fn of listeners[type] || []) fn(event); return event; },
    };
    return e;
  };
  const host = make('div');
  host.ownerDocument = { createElement: make };
  return host;
}

test('each card\'s Twist row is named by a play button; the Length row is not; a press says which card, a grab of any slider is told first', () => {
  const host = fakeHost(), calls = [];
  const ui = createCards(host, { onActivate: (k) => calls.push(['activate', k]), onInput: (k) => calls.push(['input', k]), onPlay: (k) => calls.push(['play', k]), onGrab: (k, which) => calls.push(['grab', k, which]) });
  const state = S.stateFor('3333');
  ui.update(S.cardsOf(state), state);
  const rows = (card) => card.children.filter((c) => c.className === 'pq-srow');
  host.children.forEach((card, i) => {
    const [len, tw] = rows(card);
    assert.equal(len.tagName, 'LABEL');
    assert.equal(tw.tagName, 'DIV', 'a row that holds a button is not a label');
    assert.equal(len.children[0].tagName, 'SPAN');
    const b = tw.children[0];
    assert.equal(b.tagName, 'BUTTON');
    assert.equal(b.type, 'button');
    assert.ok(b.className.split(' ').includes('pq-play'));
    assert.equal(b.children[0].textContent, 'Twist');
    assert.equal(b.attrs['aria-pressed'], 'false');
    assert.match(b.attrs['aria-label'], /^Play the Twist of the loop P3 /);
    b.fire('click');
    assert.deepEqual(calls.pop(), ['play', S.CARD_KEYS[i]]);
  });
  // the page says which one plays
  ui.setPlaying('02|13');
  assert.deepEqual(host.children.map((card) => rows(card)[1].children[0].attrs['aria-pressed']), ['false', 'true', 'false']);
  assert.match(rows(host.children[1])[1].children[0].attrs['aria-label'], /^Pause the Twist/);
  assert.deepEqual(ui.read().map((c) => c.playing), [false, true, false]);
  assert.equal(ui.playing, '02|13');
  ui.update(S.cardsOf(state), state);                 // a frame of the play: the button stays pressed
  assert.equal(rows(host.children[1])[1].children[0].attrs['aria-pressed'], 'true');
  ui.setPlaying(null);
  assert.deepEqual(host.children.map((card) => rows(card)[1].children[0].attrs['aria-pressed']), ['false', 'false', 'false']);
  // a grab: told before anything else
  calls.length = 0;
  const input = rows(host.children[2])[0].children[1].children[0];
  input.fire('pointerdown', { pointerType: 'mouse' });
  assert.deepEqual(calls, [['grab', '03|12', 'L'], ['activate', '03|12']]);
  calls.length = 0;
  rows(host.children[0])[1].children[1].children[0].fire('keydown', { key: 'ArrowRight' });
  assert.deepEqual(calls.map((c) => c[0]), ['grab', 'input']);
});
