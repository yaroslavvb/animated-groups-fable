import test from 'node:test';
import assert from 'node:assert/strict';
import { patchOf, linkOf, sayStart, sayZip, sayDone, whatOf, countsFor } from '../src/zipword.js';
import { stepsOf, stepCountOf } from '../src/zipview.js';
import { piecesOf, sayPieces, sayJoin, whatJoin } from '../src/zippieces.js';
import { FAMOUS } from '../src/famous-data.js';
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
  // (and so is one whose corners are all at infinity: ∗∞∞∞ was read as a surface with no feature and zipped into a
  // sphere, until Sun 6 Dec 2026)
  for (const text of ['*237', '*532', '*632', '*2222', '*3333', '*23∞', '*22222', '*∞∞∞', '*∞∞∞∞', '*2∞∞']) assert.equal(count(text), 0, text + ' has no step');
  // (a cone point beside the mirror, or a bare mirror, and there is a step)
  for (const text of ['*', '3*2', '2*22', '2*∞∞']) assert.ok(count(text) >= 1, text + ' has a step');
});

// ---- The open flat surfaces (the friezes and the rosettes), and what an audit of every surface found beside them.
// His note of Sat 5 Dec 2026, 22:54, of a rosette's Surface: "does it make sense to use the cone and the zipper tape?
// Also, I also need to check if it's correct."

// What surface a signature is, read off its own symbols: no model, no features, no patch.
//   handles     an o each
//   crosscaps   an x each
//   rims        a mirror for every * (a * after a half-funnel | is the same mirror going on), a funnel for every f,
//               and on an open flat surface the ends that no mirror runs out to: a frieze's i before any *, and the
//               far side of a rosette that has no mirror
const FRIEZE = new Set(['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i']);
function surfaceOf(ascii) {
  const rosette = ascii.endsWith('.'), body = rosette ? ascii.slice(0, -1) : ascii;
  const count = (re) => (body.match(re) || []).length;
  const stars = count(/(?<!\|)\*/g);
  const ends = FRIEZE.has(ascii) ? (body.split('*')[0].match(/i/g) || []).length : rosette && !stars ? 1 : 0;
  return { o: count(/o/g), x: count(/x/g), star: stars + count(/f/g) + ends };
}
// (the patch of a signature, glued by the engine of Classification of Surfaces, against that)
function audit(ascii) {
  const s = parseSignature(ascii);
  if (!s.orders) return null;
  const m = makeModel(s);
  if (m.kind === 'B') return null;                            // (a bad orbifold: there is no surface to zip)
  const feats = featuresOf(m), p = patchOf(feats), want = surfaceOf(ascii), pieces = census(p.words);
  assert.equal(pieces.length, 1, ascii + ': one piece');
  const tidy = tidyOf(pieces[0]);
  assert.equal(pieces[0].twoSided, want.x === 0, ascii + ': two-sided or not');
  assert.equal(2 * tidy.o + tidy.x, 2 * want.o + want.x, ascii + ': its handles and crosscaps, ' + p.words[0]);
  assert.equal(tidy.star, want.star, ascii + ': its rims, ' + p.words[0]);
  assert.deepEqual(countsFor(feats), want, ascii + ': countsFor');
  assert.equal(pieces[0].free, p.free, ascii + ': its free edges');
  assert.equal(p.edges, 2 * p.order.length + p.free, ascii + ': every edge is in a pair or free');
  const all = stepsOf(p);
  if (!all.tooBig) {
    assert.equal(all.done, true, ascii + ': nothing left to zip');
    assert.equal(all.counts.length, 1, ascii + ': one surface at the end');
    assert.equal(all.counts[0].star, want.star, ascii + ': its rims, zipped pair by pair');
    assert.equal(2 * all.counts[0].o + all.counts[0].x + all.counts[0].X, 2 * want.o + want.x, ascii + ': its handles and crosscaps, zipped pair by pair');
  }
  return p;
}

test('every surface of the book: its patch, glued, is the surface its signature writes (handles, crosscaps, rims)', () => {
  let n = 0;
  for (const e of FAMOUS.entries) if (audit(e.ascii)) n++;
  assert.ok(n >= 115, 'the book was read: ' + n + ' surfaces');
  // (and typed ones the book does not have: corners at infinity, two mirrors with corners, the surfaces of one curve)
  for (const t of ['*iii', '2*ii', '*iiii', '22*i', '2*i3', '*2i3', '3*i', 'o*i', '*i*i', '**i', 'x*i', '2*iii', '*ii2', 'f*i', 'i*i', 'ii*i', 'o*22', '*2|*3', 'of*2', '2**3', '*x2',
    'xf', 'fx', 'f*', 'ff', '2x*', 'ooo', 'o2x', '*2*3', '*23*45', '*3*i', '*3*', '2*2*3', 'o*2*3', '*2*3*4', '2*3*', 'xff', 'x2f', '22f', 'off', '(12).', '*(12).', '2.', '*2.']) {
    assert.ok(audit(t), t + ' is a surface the page takes');
  }
});

test('an open end that a mirror runs out to is a stretch of that mirror\'s rim: the strip between two mirrors is one disc', () => {
  const wordOf = (t) => patchOf(featsOf(t).feats).words[0];
  // the seven friezes
  assert.equal(wordOf('ii'), 'h1 m1! h1- h2 m2! h2-');        // a cylinder: two ends of its own
  assert.equal(wordOf('ix'), 'x x h m! h-');                  // a Möbius band: one
  assert.equal(wordOf('i*'), 'h1 m1! h1- h2 m2! h2-');        // a mirror and an end
  assert.equal(wordOf('*ii'), 'e1! m1! e2! m2!');             // the strip between two mirrors: mirror, end, mirror, end
  assert.equal(wordOf('22i'), 'P P- Q Q- h m! h-');
  assert.equal(wordOf('2*i'), 'P P- h e! m! h-');             // one mirror, and it runs out to the one end
  assert.equal(wordOf('*22i'), 'm1! m2! e! m3!');
  // the rosettes
  for (const t of ['5.', '2.', '(12).']) assert.equal(wordOf(t), 'P P- e!', t);
  assert.equal(wordOf('.'), 'e!');
  assert.equal(wordOf('*.'), 'e! m!');
  for (const t of ['*5.', '*2.', '*(12).']) assert.equal(wordOf(t), 'm1! e! m2!', t);
  // how many rims each has, written out (a strip, a wedge, a half-plane and the plane are discs: one rim)
  const RIMS = { ii: 2, ix: 1, 'i*': 2, '*ii': 1, '22i': 1, '2*i': 1, '*22i': 1, '5.': 1, '2.': 1, '.': 1, '*.': 1, '*5.': 1, '*2.': 1 };
  for (const [t, rims] of Object.entries(RIMS)) {
    const p = patchOf(featsOf(t).feats), c = census(p.words);
    assert.equal(c.length, 1, t); assert.equal(tidyOf(c[0]).star, rims, t + ': ' + p.words[0]);
    assert.equal(stepsOf(p).counts[0].star, rims, t + ': zipped pair by pair');
  }
  // the seam's record: which rim it runs to, and how much of it is open
  const z = patchOf(featsOf('2*i').feats).zips.get('h');
  assert.deepEqual({ rim: z.rim, stretches: z.stretches, corners: z.corners, open: z.open, feat: z.feat }, { rim: 'mirror', stretches: 2, corners: 0, open: 1, feat: '∗∞' });
  assert.deepEqual([...patchOf(featsOf('ii').feats).zips.values()].map((q) => q.rim), ['end', 'end']);
  assert.deepEqual([...patchOf(featsOf('i*').feats).zips.values()].map((q) => q.rim), ['mirror', 'end']);
  assert.deepEqual(patchOf(featsOf('*ii').feats).parts.map((q) => [q.type, q.kind, q.e]), [['rim', 'plate', 4]]);
  // a mark that is not there changes the patch: the end gets a rim of its own again (what the page drew before)
  const bare = featsOf('*ii').feats.map((x) => ({ ...x, onMirror: undefined }));
  assert.equal(tidyOf(census(patchOf(bare).words)[0]).star, 3, 'without the mark: a ball with three holes');
});

test('a rosette\'s turn is one wedge and one zip; where nothing is zipped there is no step', () => {
  const count = (t) => stepCountOf(patchOf(featsOf(t).feats));
  for (const t of ['5.', '2.', '3.', '(12).']) {
    const p = patchOf(featsOf(t).feats);
    assert.equal(count(t), 1, t + ': one step');
    assert.equal(piecesOf(p), null, t + ': one piece, nothing to put together first');
    assert.deepEqual(p.order, ['P']);
    assert.deepEqual(p.parts.map((q) => [q.type, q.kind, q.e]), [['point', 'cone', 3]]);
    assert.equal(p.rosette.n, featsOf(t).sig.orders[0]);
  }
  for (const t of ['.', '*.', '*5.', '*2.', '*(12).', '*ii', '*22i']) assert.equal(count(t), 0, t + ' has no step');
  assert.equal(count('2*i'), 3);
  assert.equal(count('ii'), 3);
  assert.equal(patchOf(featsOf('.').feats).rosette.n, 1);
  assert.equal(patchOf(featsOf('*5.').feats).rosette, undefined);
});

test('what is said of an open flat surface: an open end, never a funnel; a wedge that is a part of a turn wide', () => {
  const P = (t) => patchOf(featsOf(t).feats);
  assert.equal(sayStart(P('5.')), 'One patch: a wedge of the plane, a fifth of a turn wide, drawn as a triangle. Its far side, the edge without an arrow, stays open: the plane runs out there for ever. The two sides that meet at the point are the pair to zip, tail to tail and head to head.');
  assert.match(sayStart(P('2.')), /a wedge of the plane, half a turn wide/);
  assert.match(sayStart(P('(12).')), /a wedge of the plane, a twelfth of a turn wide/);
  assert.match(sayStart(P('(13).')), /a wedge of the plane, 1\/13 of a turn wide/);
  assert.equal(sayStart(P('.')), 'The plane itself, one open disc: nothing to zip here.');
  assert.equal(sayStart(P('*5.')), 'One flat disc: a mirror along its rim, and open where the mirror runs out. Nothing to zip here.');
  assert.equal(sayStart(P('*ii')), 'One flat disc: a mirror along its rim, and open where the mirror runs out. Nothing to zip here.');
  assert.equal(sayStart(P('*237')), 'One flat disc, its mirror edges open all round: nothing to zip here.');
  assert.equal(sayDone(P('5.'), 'A cone that runs out for ever.'), 'The rim that is left is the far side of the wedge: the open end. Nothing is left to zip. A cone that runs out for ever.');
  assert.equal(sayDone(P('.'), 'The whole plane.'), 'Nothing is left to zip. The whole plane.');
  assert.equal(sayDone(P('ii'), 'A cylinder.'), 'Nothing is left to zip. A cylinder.');
  assert.match(sayZip(P('ii').zips.get('h1')), /The hole at its end stays open: it is the open end, where the surface runs on for ever\.$/);
  assert.equal(whatOf(P('ii').zips.get('h1')), 'the seam to an open end');
  assert.match(sayZip(P('2*i').zips.get('h')), /its rim is the mirror, and where the mirror runs out the rim is open \(the open end\)\.$/);
  assert.match(sayPieces(piecesOf(P('ii'))), /^Two pieces: two bands for the open ends\./);
  assert.match(sayPieces(piecesOf(P('22i'))), /a band for the open end\./);
  assert.match(sayPieces(piecesOf(P('i*'))), /two bands for the mirror and the open end\./);
  // (no flat surface has a funnel: that is an end of the hyperbolic plane)
  for (const t of ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i', '5.', '.', '*.', '*5.']) {
    const p = P(t), pcs = piecesOf(p);
    const said = [sayStart(p), sayStart(p, true), sayDone(p, ''), pcs ? sayPieces(pcs) : '', ...[...p.zips.values()].flatMap((z) => [sayZip(z, true), sayZip(z), whatOf(z)]),
      ...(pcs ? pcs.steps.map((_, k) => sayJoin(pcs, k) + ' ' + whatJoin(pcs, k)) : [])].join(' ');
    assert.doesNotMatch(said, /funnel/i, t + ': ' + said);
  }
  // (and a hyperbolic one keeps its own)
  assert.match(sayZip(P('22f').zips.get('h')), /it is the open funnel, where the surface flares out\.$/);
  assert.match(sayPieces(piecesOf(P('22f'))), /a band for the open funnel\./);
});

test('a corner at infinity is a corner; a corner is of the mirror it lies on; the funnel of ∗f and of ×f is a rim', () => {
  const P = (t) => patchOf(featsOf(t).feats);
  // ∗∞∞∞ is a disc of mirrors as ∗237 is (it was zipped into a sphere), and 2∗∞∞ has its crown (it had none)
  assert.equal(P('*∞∞∞').words[0], 'm1! m2! m3!');
  assert.equal(P('*∞∞∞∞').words[0], 'm1! m2! m3! m4!');
  assert.equal(P('2*∞∞').words[0], 'P P- h mx1! mx2! h-');
  assert.equal(P('2*∞∞').zips.get('h').rim, 'crown');
  assert.equal(P('2*∞3').words[0], 'P P- h mx1! mx2! h-');
  // two mirrors with a corner each: a band (it was drawn as one disc with both corners on its rim)
  assert.equal(P('*2*3').words[0], 'h1 m1! h1- h2 m2! h2-');
  assert.equal(P('*23*45').words[0], 'h1 m1x1! m1x2! h1- h2 m2x1! m2x2! h2-');
  assert.deepEqual([...P('*23*45').zips.values()].map((z) => [z.rim, z.corners, z.feat]), [['crown', 2, '∗23'], ['crown', 2, '∗45']]);
  assert.equal(P('*∞*∞').words[0], 'h1 m1! h1- h2 m2! h2-');
  assert.deepEqual(featsOf('*23*45').feats.map((x) => x.mirrorOf), [0, 0, 1, 1]);
  assert.deepEqual(featsOf('*2345').feats.map((x) => x.mirrorOf), [0, 0, 0, 0]);
  assert.deepEqual(countsFor(featsOf('*3*').feats), { o: 0, star: 2, x: 0 });          // (it said one)
  // the surfaces of one curve: the funnel has no curve of its own, and is a rim of the patch
  assert.equal(P('f*').words[0], 'h1 m1! h1- h2 m2! h2-');
  assert.deepEqual([...P('f*').zips.values()].map((z) => z.rim), ['mirror', 'funnel']);
  assert.equal(P('xf').words[0], 'x x h m! h-');
  assert.equal(census(P('xf').words)[0].twoSided, false);
  assert.equal(P('ff').words[0], 'h1 m1! h1- h2 m2! h2-');
  assert.deepEqual(featsOf('ff').feats.map((x) => !!x.funnelToo), [false, false]);
  assert.deepEqual(featsOf('f*').feats.map((x) => !!x.funnelToo), [true]);
});
