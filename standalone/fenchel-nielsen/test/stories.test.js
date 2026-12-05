// stories.test.js — the ⓘ's stories (src/stories.js): one for each surface of the famous list, a kind's story for the
// others, and his two rules of the card's words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STORIES, FAMILY, CUT_STORY, ORBIFOLD_STORY, storyOf } from '../src/stories.js';
import { FAMOUS } from '../src/famous-data.js';
import { parseSignature } from '../src/signature.js';
import { describe } from '../src/describe.js';

// The 99 surfaces of the list that the page opens, as they stood on Fri 4 Dec 2026. (The list is the showcase's and
// may grow: a surface added there has its kind's story until one is written here, and no test fails.)
const IDS = ('star-532 532 star-432 432 star-332 3-star-2 332 2-star-2 star-222 222 star-225 star-hemi cross-rp2 trivial-1 '
  + 'frieze-ii frieze-ix frieze-istar frieze-star-ii frieze-22i frieze-2stari frieze-star-22i '
  + 'wp-star-632 wp-star-442 wp-star-333 wp-star-2222 wp-632 wp-442 wp-333 wp-2222 wp-4star2 wp-3star3 wp-2star22 wp-22star wp-star-star wp-star-cross wp-22x wp-xx wp-o '
  + 'star-237 237 star-238 238 star-239 star-245 245 2-3-13 2-3-30 star-642 2-star-32 3-star-4 433 4-star-3 star-3333 star-452 star-552 '
  + '23i star-23i iii star-iii 2ii 3ii oi iiii 24i 25i 26i 222i 22stari ostari 333stari '
  + 'fff star-star-star ffi fii ff of 22f 23f 222f ffff oof 2fstar star-bar-3 '
  + 'oo ooo oooo ooooooo o2 o33 2223 3333 22222 222222 star-22222 23x xxx star-3-star 333x 333star').split(' ');

const sigOfText = (t) => { const r = parseSignature(t); assert.ok(r && r.orders, `${t} is read`); return r; };
const all = () => [...Object.values(STORIES), FAMILY.sphere, FAMILY.flat, FAMILY.triangle, FAMILY.closed(5), FAMILY.bad, FAMILY.hyperbolic, ...CUT_STORY.paras, ...ORBIFOLD_STORY.paras];

test('every surface of the famous list has a story of its own', () => {
  assert.equal(IDS.length, 99);
  assert.equal(new Set(IDS).size, 99);
  for (const id of IDS) assert.ok(typeof STORIES[id] === 'string' && STORIES[id].length > 0, `${id} has a story`);
  // (and the list as it is built today has no surface that the page opens without one)
  const live = FAMOUS.entries.filter((e) => { const r = parseSignature(e.ascii); return r && r.orders && e.cat !== 'bad-orbifolds'; });
  const bare = live.filter((e) => !STORIES[e.id]).map((e) => e.id);
  assert.deepEqual(bare, [], 'surfaces of the list with no story');
});

test('a story is a few plain sentences: no formula, nothing of the area, nothing of the scissors', () => {
  for (const [id, s] of Object.entries(STORIES)) {
    assert.ok(s.length >= 90 && s.length <= 560, `${id}: ${s.length} letters`);
    assert.match(s, /[.”)]$/, `${id} ends as a sentence does`);
    assert.doesNotMatch(s, / {2}|\n/, `${id}: one line, single spaces`);
    assert.doesNotMatch(s, /[χ=√∑⟨⟩≅]|\\|\$/, `${id}: no formula`);
  }
  // (his notes: "in the descriptions, I don't need the area", Thu 3 Dec 2026; "the scissors is advanced functionality.
  // I don't really need to bring that up in the description", Fri 4 Dec 2026)
  for (const s of all()) { assert.doesNotMatch(s, /\barea\b/i); assert.doesNotMatch(s, /scissors/i); }
});

test('a story does not say again what the card says just before it', () => {
  for (const e of FAMOUS.entries) {
    if (!STORIES[e.id]) continue;
    const r = parseSignature(e.ascii);
    if (!r || !r.orders) continue;
    const d = describe(r);
    for (const sentence of (d.note || '').split(/(?<=\.)\s+/).filter((x) => x.length > 30)) assert.ok(!STORIES[e.id].includes(sentence), `${e.id} repeats: ${sentence}`);
  }
});

test('the surface as the list writes it gets its own story; so does the same surface written another way', () => {
  for (const e of FAMOUS.entries) {
    if (!STORIES[e.id]) continue;
    const r = parseSignature(e.ascii);
    if (!r || !r.orders) continue;
    assert.deepEqual(storyOf(r, e.id), { id: e.id, text: STORIES[e.id], own: true });
  }
  assert.equal(storyOf(sigOfText('732')).id, '237');
  assert.equal(storyOf(sigOfText('*732')).id, 'star-237');
  assert.equal(storyOf(sigOfText('i32')).id, '23i');
  assert.equal(storyOf(sigOfText('334')).id, '433');
  assert.equal(storyOf(sigOfText('*236')).id, 'wp-star-632');
  // (∗245 and ∗452 are one triangle and two entries: unnamed, the first; named, each its own)
  assert.equal(storyOf(sigOfText('*452')).id, 'star-245');
  assert.equal(storyOf(sigOfText('*452'), 'star-452').id, 'star-452');
});

test('a surface that is not on the list gets the story of its kind', () => {
  const kind = (t) => { const s = storyOf(sigOfText(t)); assert.equal(s.own, false, `${t} has no story of its own`); assert.equal(s.id, null); return s.text; };
  assert.equal(kind('2,3,11'), FAMILY.triangle);
  assert.equal(kind('*2,3,11'), FAMILY.triangle);
  assert.equal(kind('23i'.replace('3', '7')), FAMILY.triangle);          // 27∞: a triangle with a corner at infinity
  assert.equal(kind('ooooo'), FAMILY.closed(5));
  assert.match(FAMILY.closed(5), /five handles.*Here they are 24: a Length and a Twist for each of twelve curves\.$/);
  assert.equal(kind('2346'), FAMILY.hyperbolic);
  assert.equal(kind('o3f'), FAMILY.hyperbolic);
  assert.equal(kind('*2223'), FAMILY.hyperbolic);
  assert.equal(kind('*227'), FAMILY.sphere);
  assert.equal(kind('77'), FAMILY.sphere);
});

test('the two accounts that hold for every surface: what it is first, then who and when', () => {
  assert.equal(CUT_STORY.key, 'cut');
  assert.equal(ORBIFOLD_STORY.key, 'orb');
  assert.match(CUT_STORY.paras[0], /pairs of pants/);
  assert.match(CUT_STORY.paras[0], /Length.*Twist/);
  assert.match(CUT_STORY.paras.join(' '), /Riemann.*1857.*Fenchel.*Nielsen.*2003.*Thurston.*Wolpert.*Mirzakhani.*2014/);
  assert.match(ORBIFOLD_STORY.paras[0], /cone points.*mirrors.*Conway.*1992/);
  assert.match(ORBIFOLD_STORY.paras.join(' '), /Poincaré.*Klein.*Satake.*1956.*Thurston.*1976–77/);
  for (const s of [CUT_STORY, ORBIFOLD_STORY]) { assert.ok(s.title.length < 40); for (const p of s.paras) assert.ok(p.length > 200 && p.length < 760, `${s.key}: ${p.length} letters`); }
});
