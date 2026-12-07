// Which features a cut's tab shows as dots (src/tab-dots.js): his note of Sun 6 Dec 2026, 15:40, "maybe just use
// colors like two dots. If I have like an orange and a purple corner, maybe have, uh, orange and purple dots on the
// tab, but the tab should be the same size".
import test from 'node:test';
import assert from 'node:assert/strict';
import { tabDots, TAB_DOTS } from '../src/tab-dots.js';

test('a tab holds four dots at most: two rows of two', () => {
  assert.equal(TAB_DOTS, 4);
});

test('a cut round two features shows those two, whatever stands beyond it', () => {
  assert.deepEqual(tabDots(['f0', 'f1'], ['f2', 'f3']), ['f0', 'f1']);
  assert.deepEqual(tabDots(['f2', 'f3'], ['f0', 'f1', 'f4']), ['f2', 'f3']);
  assert.deepEqual(tabDots(['f4', 'f5'], ['f0', 'f1', 'f2', 'f3', 'f6', 'f7']), ['f4', 'f5']);
});

test('the dots keep the order the features were given in', () => {
  assert.deepEqual(tabDots(['f3', 'f1', 'f2'], ['f0', 'f4', 'f5', 'f6']), ['f3', 'f1', 'f2']);
});

test('a handle\'s waist shows the handle\'s two ends, one from either side', () => {
  assert.deepEqual(tabDots(['o0-'], ['o0+'], { waist: true }), ['o0-', 'o0+']);
  // (and a cut that is no waist, with one feature on its first side, shows that one)
  assert.deepEqual(tabDots(['f0'], ['f1']), ['f0']);
});

test('a cut with one side only (a mirror, a crown, a funnel) shows that side', () => {
  assert.deepEqual(tabDots(['c1', 'c2'], []), ['c1', 'c2']);
  assert.deepEqual(tabDots([], ['c1']), ['c1']);
});

test('a cut that goes round no feature shows nothing: its tab keeps a word', () => {
  assert.deepEqual(tabDots([], []), []);
  assert.deepEqual(tabDots([], [], { used: new Set() }), []);
});

test('o33: the waist has the handle\'s ends, so the cut round the handle shows the two cone points', () => {
  const used = new Set();
  assert.deepEqual(tabDots(['o0-'], ['o0+'], { waist: true, used }), ['o0-', 'o0+']);
  assert.deepEqual(tabDots(['o0-', 'o0+'], ['f0', 'f1'], { used }), ['f0', 'f1']);
  assert.equal(used.size, 2);
});

test('oo: two waists, and the cut between the handles shows all four ends', () => {
  const used = new Set();
  assert.deepEqual(tabDots(['o0-'], ['o0+'], { waist: true, used }), ['o0-', 'o0+']);
  assert.deepEqual(tabDots(['o1-'], ['o1+'], { waist: true, used }), ['o1-', 'o1+']);
  assert.deepEqual(tabDots(['o0-', 'o0+'], ['o1-', 'o1+'], { used }), ['o0-', 'o0+', 'o1-', 'o1+']);
});

test('what an earlier tab shows is known whatever the order it was given in', () => {
  const used = new Set();
  tabDots(['f1', 'f0'], ['f2', 'f3', 'f4'], { used });
  assert.deepEqual(tabDots(['f0', 'f1'], ['f2', 'f3'], { used }), ['f2', 'f3']);
});

test('the other side is taken only where it fits a tab', () => {
  const used = new Set();
  tabDots(['f0', 'f1'], ['f2', 'f3', 'f4', 'f5', 'f6'], { used });
  // (the same two again; the other side has five, and both together seven: the tab shows the two, as the first does)
  assert.deepEqual(tabDots(['f0', 'f1'], ['f2', 'f3', 'f4', 'f5', 'f6'], { used }), ['f0', 'f1']);
});

test('oooo: the cut round one handle of four has nothing else that fits, and shows that handle\'s ends as its waist does', () => {
  const used = new Set();
  for (const h of [0, 1, 2, 3]) tabDots([`o${h}-`], [`o${h}+`], { waist: true, used });
  const rest = ['o1-', 'o1+', 'o2-', 'o2+', 'o3-', 'o3+'];
  assert.deepEqual(tabDots(['o0-', 'o0+'], rest, { used }), ['o0-', 'o0+']);
  // (and the cut that parts the handles two and two shows one pair of handles: four dots no tab has yet)
  assert.deepEqual(tabDots(['o0-', 'o0+', 'o1-', 'o1+'], ['o2-', 'o2+', 'o3-', 'o3+'], { used }), ['o0-', 'o0+', 'o1-', 'o1+']);
});

test('a side of more features than a tab holds: the first four of it', () => {
  assert.deepEqual(tabDots(['a', 'b', 'c', 'd', 'e'], ['f', 'g', 'h', 'i', 'j', 'k']), ['a', 'b', 'c', 'd']);
  assert.deepEqual(tabDots(['a', 'b', 'c'], ['d', 'e', 'f'], { most: 2 }), ['a', 'b']);
});

test('a smaller side of exactly four fits; of two that fit, the first given is taken', () => {
  assert.deepEqual(tabDots(['a', 'b', 'c', 'd'], ['e', 'f', 'g', 'h']), ['a', 'b', 'c', 'd']);
  const used = new Set();
  assert.deepEqual(tabDots(['a', 'b', 'c', 'd'], ['e', 'f', 'g', 'h'], { used }), ['a', 'b', 'c', 'd']);
  assert.deepEqual(tabDots(['a', 'b', 'c', 'd'], ['e', 'f', 'g', 'h'], { used }), ['e', 'f', 'g', 'h']);
});

test('with no record of the tabs before it a cut shows its first choice, and records nothing', () => {
  assert.deepEqual(tabDots(['o0-', 'o0+'], ['f0', 'f1']), ['o0-', 'o0+']);
  const used = new Set(['f0 f1']);
  assert.deepEqual(tabDots(['f0', 'f1'], ['f2', 'f3'], { used: null }), ['f0', 'f1']);
  assert.equal(used.size, 1);
});

test('what a tab shows is recorded once, and what it does not show is not', () => {
  const used = new Set();
  tabDots(['f0', 'f1'], ['f2', 'f3'], { used });
  assert.deepEqual([...used], ['f0 f1']);
  tabDots(['f0', 'f1'], ['f2', 'f3'], { used });
  assert.deepEqual([...used].sort(), ['f0 f1', 'f2 f3']);
});

test('a cut with nothing on one side repeats its dots where they are taken: it never shows none', () => {
  // (a mirror's cut has its mirror on one side and nothing on the other: the empty side is no way out)
  const used = new Set(['m0']);
  assert.deepEqual(tabDots(['m0'], [], { used }), ['m0']);
  assert.deepEqual(tabDots([], ['m0'], { used }), ['m0']);
  assert.deepEqual([...used], ['m0']);
});

test('a waist whose two ends are taken shows its first end, then its second', () => {
  const used = new Set(['c1+ c1-']);
  assert.deepEqual(tabDots(['c1+'], ['c1-'], { waist: true, used }), ['c1+']);
  assert.deepEqual(tabDots(['c1+'], ['c1-'], { waist: true, used }), ['c1-']);
});
