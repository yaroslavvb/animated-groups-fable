// skips.test.js — the skip model, held to the numbers the page's reading section gives.
//   node --test          (from standalone/sixty-hz-lab)
import test from 'node:test';
import assert from 'node:assert/strict';
import { EASE, missedAt, newClock, paneTurn, screenTurn, simulate, measures, exposure } from '../src/skips.js';

const BASE = { div: 1, phase: 0, policy: 'catch', span: 'gap', open: 1, shape: 'box', sharp: false, immune: false };
const at12 = (t) => t === 12;
/** One pane, 30 refreshes, the skip at refresh 12: its measures, the eye's exposure around the skip, frames lost, how far behind. */
function run(spec, opts) {
  const full = { ...BASE, ...spec }, r = simulate(full, { ticks: 30, ...opts });
  const shown = r.shown.filter((f) => f.from >= 4 && f.to <= 28);
  const E = [...exposure(r.shown, 6, 22, 8, full.div).E];
  return { m: measures(shown, full.div), lo: Math.min(...E), hi: Math.max(...E), lost: r.log.filter((e) => e.lost).length, behind: r.lag / full.div, log: r.log, shown: r.shown };
}
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

test('nothing skipped: a whole-frame shutter is an even smear, sharp frames are a frame apart', () => {
  const blur = run({}), sharp = run({ sharp: true }), half = run({ div: 2 });
  near(blur.lo, 1); near(blur.hi, 1); near(blur.m.gap, 0); near(blur.m.hold, 1); near(blur.m.jump, 1);
  near(sharp.m.gap, 1); near(sharp.m.jump, 1);
  near(half.lo, 1); near(half.hi, 1); near(half.m.hold, 1);
});

test('the page misses one turn, a pane drawn on every refresh', () => {
  const sharp = run({ sharp: true }, { page: at12 });
  near(sharp.m.gap, 2); near(sharp.m.jump, 2); near(sharp.m.hold, 2); near(sharp.behind, 0);
  const sharpStep = run({ sharp: true, policy: 'step' }, { page: at12 });
  near(sharpStep.m.gap, 1); near(sharpStep.m.jump, 1); near(sharpStep.m.hold, 2); near(sharpStep.behind, 1);
  const blind = run({ span: 'fix' }, { page: at12 });
  near(blind.m.gap, 1); near(blind.lo, 0); near(blind.m.jump, 2);                 // a hole one frame long
  const stretched = run({ span: 'gap' }, { page: at12 });
  near(stretched.m.gap, 0); near(stretched.lo, 0.5); near(stretched.hi, 2); near(stretched.behind, 0);
  const step = run({ span: 'gap', policy: 'step' }, { page: at12 });
  near(step.m.gap, 0); near(step.lo, 1); near(step.hi, 2); near(step.m.jump, 1); near(step.behind, 1);
  const ease = run({ span: 'gap', policy: 'ease' }, { page: at12 });
  near(ease.m.gap, 0); near(ease.m.jump, 2 - EASE); near(ease.behind, 0);         // made up within the run
  assert.ok(ease.lo > 0.75 && ease.lo < 1);
  for (const r of [sharp, sharpStep, blind, stretched, step, ease]) assert.equal(r.lost, 0);
});

test('the page misses one turn, a pane drawn on every second refresh: it draws a refresh late and keeps its grid', () => {
  const sharp = run({ div: 2, sharp: true }, { page: at12 });
  near(sharp.m.gap, 1.5); near(sharp.m.hold, 1.5);
  assert.deepEqual(sharp.log.filter((e) => e.tick >= 10 && e.tick <= 16).map((e) => e.tick), [10, 13, 14, 16]);
  const sharpStep = run({ div: 2, sharp: true, policy: 'step' }, { page: at12 });
  near(sharpStep.m.gap, 1); near(sharpStep.m.jump, 1); near(sharpStep.behind, 0);   // even steps; the short frame makes the time up
  const blind = run({ div: 2, span: 'fix' }, { page: at12 });
  near(blind.m.gap, 0.5);
  const stretched = run({ div: 2 }, { page: at12 });
  near(stretched.m.gap, 0); assert.ok(stretched.lo > 0.3);
  const step = run({ div: 2, policy: 'step' }, { page: at12 });
  near(step.m.gap, 0); near(step.lo, 0.5); near(step.hi, 1.5);
});

test('the screen passes one refresh over, and the page is not told', () => {
  const sharp = run({ sharp: true }, { screen: at12 });
  assert.equal(sharp.lost, 1); near(sharp.m.gap, 2);
  const one = run({}, { screen: at12 });
  assert.equal(one.lost, 1); near(one.m.gap, 1); near(one.lo, 0);                  // stretching cannot help: the page saw nothing
  const two = run({ span: 'fix', open: 2 }, { screen: at12 });
  assert.equal(two.lost, 1); near(two.m.gap, 0); near(two.lo, 0.5); near(two.hi, 1.5);
  const tent = run({ span: 'fix', open: 2, shape: 'tent' }, { screen: at12 });
  near(tent.m.gap, 0); assert.ok(tent.lo < 0.1, 'a tent thins to nothing at one point');
  // half the screen's rate: the frame whose first refresh is passed over comes a refresh late, and none is lost
  const hit = run({ div: 2 }, { screen: at12 });
  assert.equal(hit.lost, 0); near(hit.m.gap, 0); near(hit.m.hold, 1.5); near(hit.lo, 0.5); near(hit.hi, 1.5);
  const hitSharp = run({ div: 2, sharp: true }, { screen: at12 });
  assert.equal(hitSharp.lost, 0); near(hitSharp.m.gap, 1);                         // the copies stay evenly spaced
  const other = run({ div: 2, phase: 1 }, { screen: at12 });
  assert.equal(other.lost, 0); near(other.lo, 1); near(other.hi, 1); near(other.m.hold, 1);
});

test('the pattern measured on the M5: every other refresh at most, about 22 a second at 120 Hz', () => {
  let n = 0;
  for (let t = 0; t < 12000; t++) if (missedAt('grid', t, 120)) { n++; assert.equal(t & 1, 0); }
  assert.ok(n / 100 > 20 && n / 100 < 25, `${n / 100} a second`);
  const grid = (t) => missedAt('grid', t, 120);
  const every = simulate({ ...BASE }, { ticks: 1200, screen: grid });
  const lost = every.log.filter((e) => e.lost).length;
  assert.ok(lost > 180 && lost < 270, `${lost} of 1200 lost`);
  const E1 = exposure(every.shown, 40, 1160, 4, 1).E;
  assert.ok([...E1].filter((v) => v < 1e-6).length / E1.length > 0.15, 'a one-frame blur leaves holes');
  const two = simulate({ ...BASE, span: 'fix', open: 2 }, { ticks: 1200, screen: grid });
  near(Math.min(...exposure(two.shown, 40, 1160, 4, 1).E), 0.5);
  const even = simulate({ ...BASE, div: 2 }, { ticks: 1200, screen: grid });
  assert.equal(even.log.filter((e) => e.lost).length, 0);
  near(Math.min(...exposure(even.shown, 40, 1160, 4, 2).E), 0.5);
  const odd = simulate({ ...BASE, div: 2, phase: 1 }, { ticks: 1200, screen: grid });
  const Eo = exposure(odd.shown, 40, 1160, 4, 2).E;
  near(Math.min(...Eo), 1); near(Math.max(...Eo), 1);
});

test('schedules', () => {
  const count = (s, hz, ticks) => { let n = 0; for (let t = 0; t < ticks; t++) if (missedAt(s, t, hz)) n++; return n; };
  assert.equal(count('none', 60, 6000), 0);
  assert.equal(count('sec', 60, 6000), 100);
  assert.equal(count('sec', 120, 12000), 100);
  assert.equal(count('e7', 60, 700), 100);
  assert.equal(count('burst', 60, 9000), 300);
  const few = count('few', 60, 60000) / 60000, many = count('many', 60, 60000) / 60000;
  assert.ok(few > 0.035 && few < 0.045, String(few));
  assert.ok(many > 0.14 && many < 0.16, String(many));
  for (let t = 0; t < 90; t++) assert.equal(missedAt('burst', t, 60), t < 3);
  assert.equal(missedAt('no such', 5, 60), false);
});

test('a forced frame, a frame after a long absence, the screen taking the newest', () => {
  const spec = { ...BASE, div: 2 }, pc = newClock(), log = [];
  const turn = (t, miss = false, force = false) => { const e = paneTurn(pc, t, spec, miss, force); if (e) log.push(e); return e; };
  assert.ok(turn(0)); assert.equal(turn(1), null); assert.ok(turn(2));
  const forced = turn(3, false, true);                                             // a setting changed between two turns
  assert.ok(forced); near(forced.span, 1); near(forced.moved, 1);
  const next = turn(4);
  assert.ok(next, 'the grid is kept'); near(next.span, 1);
  const late = turn(40);                                                           // out of sight for a while: not a skip
  assert.ok(late.fresh); near(late.span, 2); near(late.q, 40);
  // the screen: a frame handed over at a passed-over refresh waits; if a newer one comes first it is lost
  const s = [];
  const pc2 = newClock(), full = { ...BASE };
  s.push(paneTurn(pc2, 0, full)); assert.ok(screenTurn(s, 0));
  s.push(paneTurn(pc2, 1, full)); assert.equal(screenTurn(s, 1, true), null);
  s.push(paneTurn(pc2, 2, full)); const got = screenTurn(s, 2);
  assert.equal(got, s[2]); assert.equal(s[1].lost, true); assert.equal(s[1].shown, -1); assert.equal(s[2].shown, 2);
});

test('a pane that skips pass by is untouched', () => {
  const r = run({ immune: true }, { page: at12, screen: at12 });
  near(r.lo, 1); near(r.hi, 1); near(r.m.hold, 1); assert.equal(r.lost, 0);
});
