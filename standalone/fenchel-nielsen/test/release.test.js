import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseKeep, penThrowFrom, stampOf, REST_SLACK, REST_RAMP, SLOW_SLACK, STEP_MAX, PEN_LIFT, PEN_SPAN } from '../src/release.js';

// His note of Sun 6 Dec 2026, 13:03, of a drag let go on 22∞: "When I drag and release, there is a little jerk, so
// it basically stops and then starts going again. So this jerk is kind of noticeable, so I need to get rid of it".
// A picture let go ran on at the hand's mean speed over its last 90 ms whenever the hand had made its last move less
// than 70 ms before. A hand that slows to a stop and lets go, and one that stands a few frames and lets go, were
// both sent on by that. These are the rules of the share of that speed a run keeps now.

/** A hand's trail: places `hz` times a second over `ms` ms, its speed (px a ms) given for the time before the last (ms, <= 0). */
function hand(speedAt, { hz = 60, ms = 120, whole = false, late = () => 0 } = {}) {
  const step = 1000 / hz, n = Math.round(ms / step), out = [];
  let x = 0;
  for (let i = 0; i <= n; i++) {
    const t = (i - n) * step;
    if (i) x += speedAt(t - step / 2) * step;
    out.push({ x: whole ? Math.round(0.6 * x) : 0.6 * x, y: whole ? Math.round(-0.8 * x) : -0.8 * x, s: 5000 + t + (i < n ? late(i) : 0) });
  }
  return out;
}
/** The oldest place within 90 ms of the last, as `fling` takes it. */
const from90 = (tr) => { const e = tr[tr.length - 1]; let f = tr.length - 1; for (let i = tr.length - 2; i >= 0 && e.s - tr[i].s <= 90; i--) f = i; return f === tr.length - 1 ? tr.length - 2 : f; };
const keepOf = (tr, rest = 0) => releaseKeep(tr, from90(tr), 5000 + rest);
const rnd = (seed) => { let r = seed; return () => { r = (r * 16807) % 2147483647; return r / 2147483647 - 0.5; }; };

test('a hand that lets go as it moves at one speed keeps all of it, at 60 and at 120 places a second, in whole pixels too', () => {
  for (const hz of [60, 120]) for (const v of [0.1, 0.5, 2]) for (const whole of [false, true]) {
    const k = keepOf(hand(() => v, { hz, whole }), 0);
    assert.equal(k.keep, 1, `${hz} Hz, ${v} px a ms${whole ? ', whole px' : ''}: ${JSON.stringify(k)}`);
  }
});

test('its last move is up to one step of its samples old when it lets go: nothing is lost for that', () => {
  for (const hz of [60, 120]) {
    const step = 1000 / hz;
    for (const rest of [0, 0.5 * step, step, REST_SLACK * step - 0.01]) assert.equal(keepOf(hand(() => 0.5, { hz }), rest).keep, 1, `${hz} Hz, ${rest.toFixed(1)} ms`);
  }
});

test('a hand that stood before it let go: the share falls evenly with how long, to none', () => {
  for (const hz of [60, 120]) {
    const step = 1000 / hz, full = REST_SLACK * step, tr = hand(() => 0.5, { hz });
    let was = 1;
    for (let rest = full; rest <= full + REST_RAMP + 20; rest += 2.5) {
      const k = keepOf(tr, rest), want = Math.max(0, 1 - (rest - full) / REST_RAMP);
      assert.ok(Math.abs(k.keep - want) < 1e-9, `${hz} Hz, stood ${rest.toFixed(1)} ms: ${k.keep} against ${want}`);
      assert.ok(k.keep <= was + 1e-12, 'never more for standing longer');
      was = k.keep;
    }
    assert.ok(keepOf(tr, full + REST_RAMP).keep < 1e-9, 'none from there on');
    assert.equal(keepOf(tr, full + REST_RAMP + 0.01).keep, 0);
    assert.equal(keepOf(tr, 400).keep, 0);
    // (at 60 places a second: three frames of standing, 50 ms, leave under a tenth; the rule before sent it on whole up to 70 ms)
    if (hz === 60) assert.ok(keepOf(tr, 50).keep < 0.1 && keepOf(tr, 33.4).keep < 0.6 && keepOf(tr, 33.4).keep > 0.5);
  }
});

test('a hand that slows evenly to a stop and lets go keeps next to nothing, though its mean speed is half of what it came in at', () => {
  for (const hz of [60, 120]) for (const whole of [false, true]) {
    const tr = hand((u) => 0.8 * (-u / 120), { hz, whole }), k = keepOf(tr, 0);
    const f = from90(tr), e = tr[tr.length - 1], mean = Math.hypot(e.x - tr[f].x, e.y - tr[f].y) / (e.s - tr[f].s);
    assert.ok(mean > 0.25, `the mean speed is ${mean.toFixed(2)} px a ms: the rule before ran on at that`);
    assert.ok(k.keep < 0.13 && k.keep * mean < 0.04, `${hz} Hz${whole ? ', whole px' : ''}: keeps ${k.keep.toFixed(3)}`);
  }
});

test('a hand that slows down keeps its speed at the end, not its mean; a little slowing is none', () => {
  for (const hz of [60, 120]) {
    // from 0.7 to 0.4 px a ms over the 90 ms: the mean is 0.55, the end 0.4
    const half = keepOf(hand((u) => 0.4 + 0.4 * (-u / 120), { hz }), 0);
    assert.ok(Math.abs(half.slope - 0.4 / 0.55) < 0.03, `the speed at the end as a share of the mean: ${half.slope.toFixed(3)}`);
    assert.ok(Math.abs(half.keep - Math.min(1, half.slope / SLOW_SLACK)) < 1e-12 && half.keep < 0.9 && half.keep > 0.8);
    assert.equal(keepOf(hand((u) => 0.5 * (0.9 + 0.1 * (-u / 120)), { hz }), 0).keep, 1, 'a tenth slower at the end: all of it');
    // (a hand that slowed down and then stood: the one share of the other)
    const both = keepOf(hand((u) => 0.4 + 0.4 * (-u / 120), { hz }), (REST_SLACK * 1000) / hz + REST_RAMP / 2);
    assert.ok(Math.abs(both.keep - 0.5 * half.keep) < 1e-9 && both.keep < 0.46, `slowed to ${half.keep.toFixed(3)} and stood to a half: ${both.keep.toFixed(3)}`);
  }
});

test('a hand that speeds up keeps its mean speed and no more, as before', () => {
  for (const hz of [60, 120]) {
    const k = keepOf(hand((u) => 0.8 - 0.4 * (-u / 120), { hz }), 0);
    assert.ok(k.slope > 1.15, `it was faster at the end: ${k.slope.toFixed(2)}`);
    assert.equal(k.keep, 1);
  }
});

test('a hand that turned back at the end keeps nothing', () => {
  const tr = hand((u) => (u > -40 ? -0.3 : 0.5), { hz: 120 });
  const k = keepOf(tr, 0);
  assert.ok(k.slope < 0 && k.keep === 0, JSON.stringify(k));
});

test('times that are a little off (a sixth of a step either way) cost a steady hand next to nothing', () => {
  for (const hz of [60, 120]) {
    let least = 1;
    for (let i = 1; i <= 400; i++) { const r = rnd(i * 7919); least = Math.min(least, keepOf(hand(() => 0.5, { hz, whole: true, late: () => (r() * 1000) / hz / 3 }), 4).keep); }
    assert.ok(least > 0.93, `${hz} Hz: the least kept of 400 hands is ${least.toFixed(3)}`);
  }
});

test('C4: 240 Hz Apple Pencil stepFloor=12 preserves flick inertia across lift latency while default stays strict', () => {
  const tr = hand(() => 0.8, { hz: 240, ms: 90 });
  const restMs = 28;
  const up = 5000 + restMs;
  const f = from90(tr);
  const def = releaseKeep(tr, f, up);
  const pen = releaseKeep(tr, f, up, { stepFloor: 12 });
  assert.ok(def.keep < 0.35, `default 240 Hz slack drops sharply after ${restMs} ms (got ${def.keep})`);
  assert.ok(pen.keep > 0.5, `stepFloor:12 keeps strong flick inertia at ${restMs} ms lift (got ${pen.keep})`);
});

// The rule above came with a second one in the figure's own code: a pencil that releaseKeep leaves all but nothing
// runs on at its speed over its last 35 ms. It had no bound on how long the pencil had stood, so a pencil held still
// for half a second and lifted threw the figure. Found Wed 9 Dec 2026 (the page's check of a pencil that rests before
// it lets go had failed since the rule came); the rule is penThrowFrom now, with the bound.
test('a pencil whose lift is heard of late runs on at its speed over its last 35 ms; one that stood a tenth of a second does not', () => {
  const tr = hand(() => 0.8, { hz: 240, ms: 90 }), f = from90(tr), n = tr.length, step = 1000 / 240;
  for (const late of [0, 28, 60, PEN_LIFT - 1]) {
    const w = penThrowFrom(tr, f, 5000 + late, 0.08);
    assert.ok(w >= 0 && w < n - 1, `heard of ${late} ms late: a throw (from ${w})`);
    const span = tr[n - 1].s - tr[w].s;
    assert.ok(span <= PEN_SPAN + 1e-9 && span > PEN_SPAN - step - 1e-9, `its speed is taken over ${span.toFixed(1)} ms`);
    // (releaseKeep alone had kept little or none of the later ones: that is what the rule is for)
    if (late >= 60) assert.equal(releaseKeep(tr, f, 5000 + late, { stepFloor: 12 }).keep, 0);
  }
  for (const stood of [PEN_LIFT, 150, 450, 5000]) assert.equal(penThrowFrom(tr, f, 5000 + stood, 0.08), -1, `stood ${stood} ms: no throw`);
  // (a time of letting go that is no number: it let go as it made its last move)
  assert.ok(penThrowFrom(tr, f, NaN, 0.08) >= 0);
  assert.equal(PEN_LIFT, 100);
  assert.equal(PEN_SPAN, 35);
});

test('a pencil that had all but stopped at its last places, or had turned back, is no throw of that kind', () => {
  // (slower over its last 35 ms than the least a run is)
  const slow = hand((u) => (u > -40 ? 0.05 : 0.8), { hz: 240, ms: 90 });
  assert.equal(penThrowFrom(slow, from90(slow), 5000 + 28, 0.08), -1);
  assert.ok(penThrowFrom(slow, from90(slow), 5000 + 28, 0.04) >= 0, 'against a lower least it is one');
  // (back over its last 30 ms: against the way of its stroke, though fast enough)
  const back = hand((u) => (u > -30 ? -0.3 : 0.8), { hz: 240, ms: 90 }), nb = back.length;
  const wb = nb - 1 - 8, far = Math.hypot(back[nb - 1].x - back[wb].x, back[nb - 1].y - back[wb].y) / (back[nb - 1].s - back[wb].s);
  assert.ok(far > 0.08, `it went ${far.toFixed(2)} px a ms over its last 35 ms`);
  assert.equal(penThrowFrom(back, from90(back), 5000 + 28, 0.08), -1);
  // (too few places, or none to take a speed over)
  assert.equal(penThrowFrom([], 0, 5), -1);
  assert.equal(penThrowFrom(null, 0, 5), -1);
  assert.equal(penThrowFrom([{ x: 0, y: 0, s: 1 }], 0, 5), -1);
  const two = [{ x: 0, y: 0, s: 1000 }, { x: 30, y: 0, s: 1002 }];
  assert.equal(penThrowFrom(two, 0, 1010, 0.08), -1, 'two places 2 ms apart: no speed to take');
  assert.equal(penThrowFrom(two, 1, 1010, 0.08), -1);
  // (places 40 ms apart, as where frames are long: the one before the last; and places told by `t`)
  const apart = [{ x: 0, y: 0, s: 1000 }, { x: 30, y: 0, s: 1040 }, { x: 60, y: 0, s: 1080 }];
  assert.equal(penThrowFrom(apart, 0, 1090, 0.08), 1);
  assert.equal(penThrowFrom(apart.map((q) => ({ x: q.x, y: q.y, t: q.s })), 0, 1090, 0.08), 1);
  assert.equal(penThrowFrom(apart, 0, 1080 + PEN_LIFT, 0.08), -1);
});

test('the hand of the browser checks (ten moves 10 ms apart, let go 10 ms after the last) keeps all', () => {
  for (const every of [10, 10.6, 12, 15]) {
    const tr = []; for (let i = 0; i <= 10; i++) tr.push({ x: 6 * i, y: -i, s: 5000 + every * (i - 10) });
    assert.equal(keepOf(tr, every).keep, 1, `${every} ms apart`);
  }
});

test('too few places for a parabola: the rule of standing alone; no place to take a speed over: all', () => {
  const two = [{ x: 0, y: 0, s: 1000 }, { x: 30, y: 0, s: 1040 }];
  assert.deepEqual(releaseKeep(two, 0, 1040), { keep: 1, rest: 0, step: STEP_MAX, slope: 1 });
  assert.equal(releaseKeep(two, 0, 1040 + REST_SLACK * STEP_MAX + REST_RAMP).keep, 0);
  assert.ok(Math.abs(releaseKeep(two, 0, 1040 + REST_SLACK * STEP_MAX + REST_RAMP / 2).keep - 0.5) < 1e-12);
  assert.equal(releaseKeep([{ x: 0, y: 0, s: 1 }], 0, 5).keep, 1);
  assert.equal(releaseKeep([], 0, 5).keep, 1);
  assert.equal(releaseKeep(two, 1, 1040).keep, 1);
  // (a time of letting go that is no number: it let go as it made its last move)
  assert.equal(releaseKeep(hand(() => 0.5), 0, NaN).keep, 1);
  // (places told by `t` where they have no `s`)
  const byT = hand(() => 0.5).map((q) => ({ x: q.x, y: q.y, t: q.s }));
  assert.equal(releaseKeep(byT, from90(hand(() => 0.5)), 5000 + 400).keep, 0);
});

test('an event\'s own time is taken where it tells one', () => {
  assert.equal(stampOf({ timeStamp: 1234.5 }), 1234.5);
  const now = stampOf({ timeStamp: 0 });
  assert.ok(Number.isFinite(now) && now >= 0);
  assert.ok(Number.isFinite(stampOf(null)));
});
