import test from 'node:test';
import assert from 'node:assert/strict';
import { patchOf, linkOf, sayStart, sayZip, sayDone, whatOf, countsFor } from '../src/zipword.js';
import { stepsOf, stepCountOf } from '../src/zipview.js';
import { piecesOf } from '../src/zippieces.js';
import { parseSignature, makeModel, featuresOf } from '../src/model.js';
import { nameOf } from '../src/describe.js';
import { census, nameOf as tidyOf, fromWords } from '../../classification-of-surfaces/src/zipper/engine.js';

const featsOf = (text) => { const s = parseSignature(text); assert.ok(s.orders, text + ': ' + s.error); return { sig: s, feats: featuresOf(makeModel(s)) }; };
// the surfaces on the page's chips, and some typed ones
const ALL = ['3333', '2222', '2223', '2345', '22222', '33333', '222222', '234567', '23∞', '∞∞∞∞', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '22f', 'of', '222f',
  '237', 'ooo', 'oo2*', '2**', '2f*', 'fff', 'o∞', '2*2*2', 'o*23', '33*2∞'];

test('the patch of a surface: a pair of edges for a point, four for a handle, a seam and an open rim for a mirror', () => {
  assert.equal(patchOf(featsOf('3333').feats).words[0], 'P P- Q Q- R R- S S-');
  assert.equal(patchOf(featsOf('o33').feats).words[0], 'P P- Q Q- a b a- b-');
  assert.equal(patchOf(featsOf('oo').feats).words[0], 'a1 b1 a1- b1- a2 b2 a2- b2-');
  assert.equal(patchOf(featsOf('333*').feats).words[0], 'P P- Q Q- R R- h m! h-');
  assert.equal(patchOf(featsOf('22f').feats).words[0], 'P P- Q Q- h m! h-');
  assert.equal(patchOf(featsOf('33*23').feats).words[0], 'P P- Q Q- h mx1! mx2! h-');
  assert.equal(patchOf(featsOf('o*').feats).words[0], 'a b a- b- h m! h-');
  assert.equal(patchOf(featsOf('2**').feats).words[0], 'P P- h1 m1! h1- h2 m2! h2-');
  // the points first, then the seams, then each handle's a and b
  assert.deepEqual(patchOf(featsOf('o2*').feats).order, ['P', 'h', 'a', 'b']);
  assert.deepEqual(patchOf(featsOf('oo2').feats).order, ['P', 'a1', 'b1', 'a2', 'b2']);
});

test('the names and colours on the patch are the page\'s own', () => {
  const { feats } = featsOf('o33'), p = patchOf(feats);
  assert.equal(p.zips.get('P').label, 'P3'); assert.equal(p.zips.get('P').color, feats[0].color);
  assert.equal(p.zips.get('Q').label, 'Q3'); assert.equal(p.zips.get('Q').color, feats[1].color);
  assert.deepEqual(p.zips.get('a').ends, ['o⁻', 'o⁺']);
  assert.equal(p.zips.get('a').color, feats[2].color); assert.equal(p.zips.get('b').color, feats[3].color);
  const q = patchOf(featsOf('33*23').feats);
  assert.equal(q.zips.get('h').feat, '∗23'); assert.equal(q.zips.get('h').rim, 'crown'); assert.equal(q.free, 2);
  assert.equal(patchOf(featsOf('23∞').feats).zips.get('R').kind, 'cusp');
});

test('the patch, with every pair glued at once, is the surface: its handles, its holes, two-sided (an independent count)', () => {
  for (const text of ALL) {
    const { feats } = featsOf(text), p = patchOf(feats), want = countsFor(feats);
    const pieces = census(p.words);
    assert.equal(pieces.length, 1, text + ': one piece');
    assert.equal(pieces[0].twoSided, true, text + ': two-sided');
    const tidy = tidyOf(pieces[0]);
    assert.deepEqual({ o: tidy.o, star: tidy.star, x: tidy.x }, { o: want.o, star: want.star, x: 0 }, text + ': ' + p.words[0]);
    assert.equal(pieces[0].free, p.free, text + ': its free edges');
    assert.equal(p.edges, 2 * p.order.length + p.free, text + ': every edge is in a pair or free');
  }
});

test('zipped pair by pair in the patch\'s order, it ends as the same surface, and every step has room on the ball', () => {
  for (const text of ALL) {
    const { feats } = featsOf(text), p = patchOf(feats), want = countsFor(feats), all = stepsOf(p);
    assert.equal(all.tooBig, false, text + ': fits');
    assert.equal(all.done, true, text + ': nothing left to zip');
    assert.equal(all.steps.length, p.order.length, text + ': a step for every pair');
    assert.equal(all.hist.length, p.order.length + 1);
    assert.deepEqual(all.counts, [{ o: want.o, star: want.star, x: 0, X: 0 }], text + ': ' + JSON.stringify(all.counts));
    // what each kind of pair does, as the captions say it: a point, a seam and a handle's a close a rim on itself (a
    // cap); a handle's b joins two rims by a tube (a handle)
    all.steps.forEach((s, k) => {
      const z = p.zips.get(s.id);
      assert.equal(s.info.kind, z.kind === 'waist' ? 'handle' : 'cap', `${text} step ${k} (${s.id}, ${z.kind})`);
      if (z.kind === 'tube') assert.equal(s.info.newRims.length, 2, text + ': a handle\'s a leaves two holes');
      if (z.kind === 'seam') assert.ok(s.info.newRims.length >= 1, text + ': a seam leaves the open rim');
    });
    // the patch is flat until the first zip, and a ball after it
    assert.deepEqual(all.hist[0].looks.map((l) => l.kind), ['poly']);
    if (all.steps.length) assert.deepEqual(all.hist[1].looks.map((l) => l.kind), ['ball']);
  }
});

test('a surface too large for the twelve-site ball stops where it no longer fits, and says so', () => {
  const s = parseSignature('ooooooo');
  if (!s.orders) return;                         // (the page does not take it: nothing to draw)
  const all = stepsOf(patchOf(featuresOf(makeModel(s))));
  assert.equal(all.tooBig, true);
  assert.equal(all.done, false);
});

test('the same patch opens in Classification of Surfaces from an address its viewer takes', () => {
  for (const text of ALL) {
    const p = patchOf(featsOf(text).feats), link = linkOf(p);
    const hash = link.slice(link.indexOf('#'));
    assert.match(hash, /^#[A-Za-z0-9_.=%&/-]*$/, text + ': ' + hash);
    const w = decodeURIComponent(hash.split('&').find((x) => x.startsWith('w=')).slice(2));
    assert.deepEqual(w.split('|'), p.words, text);
    assert.doesNotThrow(() => fromWords(w.split('|')));
  }
});

test('what is said: the patch, each zip, and the end', () => {
  const { sig, feats } = featsOf('o33'), p = patchOf(feats), all = stepsOf(p);
  assert.equal(sayStart(p), 'One patch: a polygon with eight edges. They go in four pairs, two of a colour, and each pair is zipped together, tail to tail and head to head. The bold pair is next.');
  // (nothing is named: a pair is two edges of one colour, and what a zip makes is said by its kind)
  assert.match(sayZip(p.zips.get('P'), true), /^First the patch is blown up into a ball with a hole.*a cone point of order 3\.$/);
  assert.equal(sayZip(p.zips.get('Q')), 'Two edges that meet at a corner are zipped. The seam ends at that corner: a cone point of order 3.');
  assert.equal(sayZip(p.zips.get('a')), 'Two edges are zipped. Two holes are left, each with one edge of the next pair on its rim: the two ends of a handle.');
  assert.equal(sayZip(p.zips.get('b')), 'The two holes grow tubes that meet: the handle. Where they meet is its waist.');
  assert.equal(sayDone(p, nameOf(sig)), 'Nothing is left to zip. A torus with two cone points of order 3.');
  for (const z of p.zips.values()) assert.doesNotMatch(sayZip(z, true) + sayZip(z), /[PQ]3|o[⁻⁺]/, 'no name of a feature in what is said');
  assert.deepEqual([...p.zips.values()].map(whatOf), ['a cone point of order 3', 'a cone point of order 3', 'the first pair of a handle', 'the second pair of a handle']);
  const m = patchOf(featsOf('333*').feats);
  assert.match(sayStart(m), /^One patch: a polygon with nine edges\. The edge without an arrow stays open\. The others go in four pairs/);
  assert.match(sayZip(m.zips.get('h')), /The hole at its end stays open: its rim is the mirror\.$/);
  assert.match(sayZip(patchOf(featsOf('22f').feats).zips.get('h')), /it is the open funnel, where the surface flares out\.$/);
  assert.match(sayZip(patchOf(featsOf('33*23').feats).zips.get('h')), /its rim is the crown, a mirror with two corners\.$/);
  assert.match(sayStart(patchOf(featsOf('33*23').feats)), /The two edges without an arrow stay open\./);
  assert.match(sayZip(patchOf(featsOf('23∞').feats).zips.get('R')), /a cusp, a point infinitely far off\.$/);
  assert.equal(whatOf(patchOf(featsOf('23∞').feats).zips.get('R')), 'a cusp');
  assert.equal(whatOf(m.zips.get('h')), 'the seam to a mirror');
  assert.equal(sayDone(patchOf(featsOf('oo').feats), 'A closed surface of genus 2.'), 'Nothing is left to zip. A closed surface of genus 2.');
});

test('how many steps a patch has: none for a kaleidoscope, whose one tile has nothing to zip (his note, Fri 4 Dec 2026)', () => {
  const count = (text) => stepCountOf(patchOf(featsOf(text).feats));
  // (every surface that was on the page's row, and the typed ones, has a step)
  for (const text of ALL) assert.ok(count(text) >= 1, text + ' has a step');
  // (the count is the pieces' steps and then the zips': what the view counts)
  for (const text of ['3333', 'oo', '333*', '22f', '234567']) { const p = patchOf(featsOf(text).feats), pcs = piecesOf(p); assert.equal(count(text), (pcs ? pcs.steps.length : 0) + stepsOf(p).steps.length, text); }
  // (a kaleidoscope: every edge of its tile is a mirror)
  for (const text of ['*237', '*532', '*632', '*2222', '*3333', '*23∞', '*22222']) assert.equal(count(text), 0, text + ' has no step');
  // (a cone point beside the mirror, or a bare mirror, and there is a step)
  for (const text of ['*', '3*2', '2*22', '*∞∞∞']) assert.ok(count(text) >= 1, text + ' has a step');
});
