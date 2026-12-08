// How the parts of the meter's line are placed (src/meter-line.js): his note of Sun 6 Dec 2026, 15:54, "I don't
// want it to jerk when it switches from sixty to one hundred and twenty hertz, so pad it properly so that they don't
// slide around. And also the quality, maybe, uh, shorten the quality indicator"; and of 18:29, "if the skips
// increases, I don't want this to affect the text after. So pre-allocate some space".
import test from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY_MARKS, COUNT_DIGITS, countParts, evenCount, partRoom, placeLine } from '../src/meter-line.js';

// (a font of one width for the numbers, kind 1: 6.6 px a letter; and one of many widths for the words, kind 0)
const WIDE = { m: 9, w: 9, l: 3, i: 3, f: 4, t: 4, r: 4, ' ': 3, '·': 3, ',': 3 };
const measure = (t, kind) => (kind ? 6.6 * [...t].length : [...t].reduce((s, ch) => s + (WIDE[ch] || 6), 0));
const near = (a, b) => Math.abs(a - b) < 1e-9;

/** The line as the page builds it (page.js, paintLatency), with what the rate, the Hertz and the rest read. */
const line = ({ fps = '60', hz = '60', skips = '0 skips', pops = '0 pops', grade = 'sharp', quality = 'high' } = {}) => {
  const [sn, sw] = countParts(skips), [pn, pw] = countParts(pops);
  return [
    [fps, 1, '', 3], [' fps', 0, ''], [' · ', 0, ''], [hz, 1, '', 3], [' Hz', 0, ''], [' · ', 0, ''], [sn, 1, '', COUNT_DIGITS], [sw, 1, ''],
    [' · ', 0, ''], [pn, 1, '', COUNT_DIGITS], [pw, 1, ''], [' · ', 0, ''], [grade, 0, '', ['sharp', 'soft', 'blurry']], [' · ', 0, ''], [QUALITY_MARKS[quality], 1, ''],
  ];
};
// (where the parts stand in that list)
const AT = { fps: 0, hz: 3, skips: 6, skipWord: 7, pops: 9, popWord: 10, grade: 12, quality: 14 };

test('the level of detail is two letters, one pair for each of the three levels', () => {
  assert.deepEqual(QUALITY_MARKS, { high: 'HQ', medium: 'MQ', low: 'LQ' });
  assert.equal(new Set(Object.values(QUALITY_MARKS)).size, 3);
});

test('a count of one takes the room of its plural, and no other text is touched', () => {
  assert.equal(evenCount('1 skip'), '1 skip ');
  assert.equal(evenCount('1 pop'), '1 pop ');
  assert.equal(evenCount('1 ghost'), '1 ghost ');
  assert.equal(measure(evenCount('1 skip'), 1), measure('2 skips', 1));
  assert.equal(measure(evenCount('1 pop'), 1), measure('0 pops', 1));
  assert.equal(measure(evenCount('1 ghost'), 1), measure('2 ghosts', 1));
  for (const t of ['0 skips', '2 skips', '11 skips', '21 skips', '0 pops', '31 pops', '2 ghosts', '12 ghosts', '1 the screen\'s', '', '1', '1 skips']) assert.equal(evenCount(t), t);
});

test('a part with no slot takes its own width', () => {
  assert.deepEqual(partRoom([' fps', 0, ''], measure), { room: measure(' fps', 0), own: measure(' fps', 0), at: 0 });
});

test('a number stands at the right of a slot three digits wide', () => {
  const two = partRoom(['60', 1, '', 3], measure), three = partRoom(['120', 1, '', 3], measure), one = partRoom(['—', 1, '', 3], measure);
  assert.ok(near(two.room, 19.8) && near(three.room, 19.8) && near(one.room, 19.8));
  assert.ok(near(two.at, 6.6) && near(three.at, 0) && near(one.at, 13.2));
  assert.ok(near(two.at + two.own, three.at + three.own), 'the last digit of 60 ends where the last digit of 120 does');
});

test('a number longer than its slot takes its own width: nothing is written over', () => {
  const r = partRoom(['1000', 1, '', 3], measure);
  assert.ok(near(r.room, 26.4) && near(r.own, 26.4) && near(r.at, 0));
});

test('a word stands at the left of a slot as wide as the widest of its words', () => {
  const widest = Math.max(measure('sharp', 0), measure('soft', 0), measure('blurry', 0));
  for (const w of ['sharp', 'soft', 'blurry']) {
    const r = partRoom([w, 0, '', ['sharp', 'soft', 'blurry']], measure);
    assert.ok(near(r.room, widest) && r.at === 0 && near(r.own, measure(w, 0)), w);
  }
  assert.ok(measure('soft', 0) < widest, 'the words differ in width, or the slot would do nothing');
});

test('60 Hz or 120 Hz: nothing after the number stands elsewhere', () => {
  const a = placeLine(line({ hz: '60' }), measure, 14), b = placeLine(line({ hz: '120' }), measure, 14);
  assert.equal(a.at.length, b.at.length);
  a.at.forEach((p, i) => { if (i !== 3) assert.ok(near(p.x, b.at[i].x) && near(p.left, b.at[i].left), `part ${i}`); });
  assert.ok(near(a.width, b.width));
  assert.ok(near(a.at[3].x + a.at[3].own, b.at[3].x + b.at[3].own), 'and the number ends where it ended');
  assert.ok(a.at[3].x > b.at[3].x, 'the shorter number begins further in');
});

test('a rate of one figure, two or three: the same', () => {
  const lines = ['60', '120', '9.5', '57', '—'].map((fps) => placeLine(line({ fps }), measure, 14));
  for (const l of lines.slice(1)) {
    l.at.forEach((p, i) => { if (i !== 0) assert.ok(near(p.x, lines[0].at[i].x), `part ${i}`); });
    assert.ok(near(l.width, lines[0].width));
  }
});

test('one skip or two, one pop or none: what stands after the count keeps its place', () => {
  const a = placeLine(line({ skips: '1 skip', pops: '1 pop' }), measure), b = placeLine(line({ skips: '2 skips', pops: '0 pops' }), measure);
  a.at.forEach((p, i) => assert.ok(near(p.x, b.at[i].x), `part ${i}`));
  assert.ok(near(a.width, b.width));
});

test('sharp, soft or blurry: the level of detail after it keeps its place', () => {
  const xs = ['sharp', 'soft', 'blurry'].map((grade) => placeLine(line({ grade }), measure));
  const last = xs[0].at.length - 1;
  assert.ok(near(xs[1].at[last].x, xs[0].at[last].x) && near(xs[2].at[last].x, xs[0].at[last].x));
  assert.ok(near(xs[1].width, xs[0].width) && near(xs[2].width, xs[0].width));
});

test('the three levels of detail are as wide as each other', () => {
  const ws = ['high', 'medium', 'low'].map((quality) => placeLine(line({ quality }), measure).width);
  assert.ok(near(ws[0], ws[1]) && near(ws[1], ws[2]));
});

test('a count apart from its word: the number, and the word with the space before it', () => {
  assert.deepEqual(countParts('0 skips'), ['0', ' skips']);
  assert.deepEqual(countParts('12 skips'), ['12', ' skips']);
  assert.deepEqual(countParts('1 skip'), ['1', ' skip '], 'the word of one is as wide as the plural');
  assert.deepEqual(countParts('1 pop'), ['1', ' pop ']);
  assert.deepEqual(countParts('1 ghost'), ['1', ' ghost ']);
  assert.deepEqual(countParts('12 ghosts'), ['12', ' ghosts']);
  assert.deepEqual(countParts('345 pops'), ['345', ' pops']);
  assert.deepEqual(countParts("2 the screen's"), ['2', " the screen's"]);
  for (const t of ['', 'skips', '— skips', '1', '12', 'no skips', ' 3 skips', '1.5 skips']) assert.deepEqual(countParts(t), [t, ''], `"${t}" is no count`);
  for (const t of ['0 skips', '1 skip', '7 pops', '1 pop', '999 skips']) { const [n, w] = countParts(t); assert.equal(n + w, evenCount(t), `"${t}" is all there`); }
  assert.equal(COUNT_DIGITS, 3);
});

test('a count that gains a figure moves nothing that stands after it: 9, 10, 100 and 999 skips or pops', () => {
  const base = placeLine(line({ skips: '9 skips', pops: '9 pops' }), measure, 14);
  for (const n of ['0', '1', '10', '57', '100', '999']) {
    for (const which of ['skips', 'pops']) {
      const one = n === '1' ? which.slice(0, -1) : which;
      const l = placeLine(line({ skips: '9 skips', pops: '9 pops', [which]: `${n} ${one}` }), measure, 14);
      l.at.forEach((p, i) => { if (i !== AT[which]) assert.ok(near(p.x, base.at[i].x) && near(p.left, base.at[i].left), `${n} ${one}: part ${i}`); });
      assert.ok(near(l.width, base.width), `${n} ${one}: the line is as long`);
      const a = l.at[AT[which]], b = base.at[AT[which]];
      assert.ok(near(a.x + a.own, b.x + b.own), `${n} ${one}: the number ends where it ended, beside its word`);
      assert.ok(near(a.left, b.left) && near(a.room, measure('000', 1)), `${n} ${one}: its slot is three digits wide`);
    }
  }
});

test('a count past 999 takes its own width, and only then does what stands after it move, by one figure', () => {
  const a = placeLine(line({ skips: '999 skips' }), measure), b = placeLine(line({ skips: '1000 skips' }), measure);
  assert.ok(near(b.width - a.width, 6.6));
  assert.ok(near(a.at[AT.skips].left, b.at[AT.skips].left) && near(b.at[AT.skips].x, b.at[AT.skips].left), 'the number begins where its slot begins');
  assert.ok(near(b.at[AT.skipWord].x - a.at[AT.skipWord].x, 6.6) && near(b.at[AT.quality].x - a.at[AT.quality].x, 6.6));
  assert.ok(near(a.at[5].x, b.at[5].x), 'and nothing before it moves');
});

test('the parts stand one after the other from the lead on, and the width is the sum of their rooms', () => {
  const parts = line(), l = placeLine(parts, measure, 14);
  let x = 14;
  l.at.forEach((p, i) => { assert.ok(near(p.left, x), `part ${i}`); assert.ok(p.x >= p.left - 1e-9 && p.x + p.own <= p.left + p.room + 1e-9, `part ${i} is inside its room`); x += p.room; });
  assert.ok(near(l.width, x));
  assert.ok(near(placeLine(parts, measure).width, l.width - 14));
  assert.deepEqual(placeLine([], measure, 5), { at: [], width: 5 });
});
