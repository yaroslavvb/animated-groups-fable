// The famous ones (his ask, Thu 3 Dec 2026: "in the box where I enter the Orbifold notation, the last icon should be
// instead of infinity symbol ... a pops-up widget where I can browse to select the famous groups ... select a category
// and then drill down into finer categories. Here's the list of famous groups I want to include. If it's not
// implemented, leave it there and tree still have the entry for the not-implemented ones."): the list the sheet
// browses, held to his showcase's data and to the strict-superset reader (src/signature.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSignature as modelParseSignature, makeModel, sigText } from '../src/model.js';
import { parseSignature, sigTextOf as canonicalSigTextOf, sigTokenOf, classifySignature } from '../src/signature.js';
import { FAMOUS } from '../src/famous-data.js';
import { famousTree, sigTextOf, countText, parts, WHY, SHOWCASE, TWO_FEATURES } from '../src/famous.js';
import { SOURCE, TARGET, render, whyOf } from '../tools/build-famous.mjs';

const showcase = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));
/** The strict-superset reader, as page.js hands it to the sheet once wired in Stage 2B. */
const read = (ascii) => { const r = parseSignature(ascii); return r.orders ? { text: sigTextOf(r) } : { error: r.error || '' }; };
const tree = famousTree(read);

test('the list on the page is the showcase\'s list: the file is what the generator makes of the data today', () => {
  assert.equal(fs.readFileSync(TARGET, 'utf8'), render(showcase), 'src/famous-data.js is stale: run node tools/build-famous.mjs');
  assert.equal(FAMOUS.entries.length, showcase.entries.length);
  assert.deepEqual(FAMOUS.entries.map((e) => e.id), showcase.entries.map((e) => e.id), 'every entry, in the showcase\'s order');
  assert.deepEqual(FAMOUS.categories.map((c) => c.id), showcase.categories.map((c) => c.id));
  for (const e of showcase.entries) {
    const f = FAMOUS.entries.find((x) => x.id === e.id);
    assert.deepEqual([f.sig, f.ascii, f.name, f.cat, f.sub], [e.sig, e.ascii, e.name, e.categoryId, e.subfamilyId], e.id);
    assert.deepEqual(f.aka, e.aka || [], e.id);
  }
});

test('the tree: eight kinds, eighteen finer kinds, 103 groups, all 103 live', () => {
  assert.equal(tree.cats.length, 8);
  assert.equal(tree.cats.reduce((a, c) => a + c.subs.length, 0), 18);
  assert.equal(tree.n, 103);
  assert.equal(tree.live, 103);
  assert.equal(new Set(tree.entries.map((e) => e.id)).size, 103, 'no id twice');
  const placed = tree.cats.flatMap((c) => c.subs.flatMap((s) => s.entries.map((e) => e.id)));
  assert.equal(placed.length, 103, 'every entry stands under a finer kind');
  assert.equal(new Set(placed).size, 103, 'and under one only');
  for (const c of tree.cats) {
    assert.ok(c.title && c.badge && c.subs.length >= 1, c.id);
    assert.equal(c.n, c.subs.reduce((a, s) => a + s.n, 0), c.id);
    assert.equal(c.live, c.subs.reduce((a, s) => a + s.live, 0), c.id);
    assert.equal(c.live, c.n, c.id + ': every entry live');
    for (const s of c.subs) {
      assert.ok(s.title && s.about, c.id + '/' + s.id);
      assert.ok(s.n >= 1, `${c.id}/${s.id}: a finer kind with no group would be a dead end`);
      assert.equal(s.live, s.entries.filter((e) => e.live).length);
      for (const e of s.entries) assert.deepEqual([e.cat, e.sub], [c.id, s.id]);
    }
  }
  assert.deepEqual(tree.cats.map((c) => [c.id, c.n, c.live]), [
    ['spherical', 14, 14], ['friezes', 7, 7], ['wallpapers', 17, 17], ['hyperbolic-triangles', 17, 17],
    ['modular-cusped', 15, 15], ['funnels-schottky', 13, 13], ['surfaces-moduli', 16, 16], ['bad-orbifolds', 4, 4],
  ]);
});

test('all 103 entries open through the strict-superset reader and canonical text matches everywhere', () => {
  const live = tree.entries.filter((e) => e.live);
  assert.equal(live.length, 103);
  assert.equal(tree.entries.filter((e) => !e.live).length, 0);
  for (const e of live) {
    const r = parseSignature(e.ascii);
    assert.ok(r.orders, e.id + ': ' + r.error);
    assert.equal(e.text, canonicalSigTextOf(r), e.id);
    assert.equal(sigTextOf(r), canonicalSigTextOf(r), e.id);
    assert.equal(e.why, '', e.id);
    assert.ok(classifySignature(r).kind, e.id);
    // Round-trip through canonical text and Spacesheep-safe URL token
    assert.deepEqual(parseSignature(e.text), r, e.id + ': sigTextOf round-trip');
    assert.deepEqual(parseSignature(sigTokenOf(r)), r, e.id + ': sigTokenOf round-trip');
    // For entries already built by model.js before Stage 2B, sigText matches byte-for-byte
    const oldR = modelParseSignature(e.ascii);
    if (oldR.orders) {
      assert.equal(e.text, sigText(makeModel(oldR)), e.id + ': matches model.js sigText');
    }
  }
  // Canonical texts for representative new & existing entries
  assert.equal(tree.entries.find((e) => e.id === 'trivial-1').text, '1');
  assert.equal(tree.entries.find((e) => e.id === '2-3-13').text, '23(13)');
  assert.equal(tree.entries.find((e) => e.id === '2-3-30').text, '23(30)');
  assert.equal(tree.entries.find((e) => e.id === 'star-bar-3').text, '*|*|*');
  assert.equal(tree.entries.find((e) => e.id === 'wp-o').text, 'o');
  assert.equal(tree.entries.find((e) => e.id === '333x').text, '333×');
  assert.equal(tree.entries.find((e) => e.id === 'ffi').text, '∞ff');
  assert.equal(tree.entries.find((e) => e.id === '2fstar').text, '2f*');
  assert.equal(tree.entries.find((e) => e.id === '22stari').text, '22*∞');
  assert.equal(tree.entries.find((e) => e.id === 'ooooooo').text, 'ooooooo');
});

test('no TYPED gate blocks valid showcase entries and build-famous marks all 103 live', () => {
  for (const e of showcase.entries) {
    assert.equal(whyOf(e), '', e.id);
    assert.equal(FAMOUS.entries.find((x) => x.id === e.id).why, '', e.id);
  }
  // All 103 entries (including 1, 2,3,13, 2,3,30, *|*|*) are handed straight to read(ascii)
  const asked = [];
  famousTree((a) => { asked.push(a); return read(a); });
  assert.equal(asked.length, 103);
  for (const ascii of ['1', '2,3,13', '2,3,30', '*|*|*', 'o', 'ff', 'ooooooo', '23']) {
    assert.ok(asked.includes(ascii), `${ascii} passed directly to read()`);
  }
  // WHY dictionary remains available as graceful fallback
  assert.ok(Object.keys(WHY).length >= 10);
});

test('where the showcase says Two features, two handles draws a group, the sheet links it there by that page\'s key', () => {
  for (const e of showcase.entries) {
    const f = FAMOUS.entries.find((x) => x.id === e.id), tf = e.support.tf;
    assert.equal(f.tf, tf.status !== 'none' && tf.urlKey ? tf.urlKey : '', e.id);
  }
  assert.ok(FAMOUS.entries.filter((e) => e.tf).length >= 60);
  assert.match(SHOWCASE, /^https:\/\/yaroslavvb\.github\.io\/animated-groups-fable\/famous-orbifolds\.html$/);
  assert.match(TWO_FEATURES, /^https:\/\/yaroslavvb\.github\.io\/animated-groups-fable\/two-features-two-handles\.html$/);
});

test('the list goes live with the page: a reader that refuses entries degrades gracefully with their reason', () => {
  const none = famousTree(() => ({ error: 'no' }));
  assert.equal(none.live, 0);
  assert.equal(none.n, 103);
  assert.ok(none.entries.every((e) => !e.live && e.why === 'No.'));
  // A reader that opens every entry produces 103 live with no why
  const all = famousTree((a) => ({ text: a }));
  assert.equal(all.live, 103);
  assert.ok(all.entries.every((e) => e.live && e.why === ''));
  // A reader that refuses one entry shows its error as a capitalized sentence
  const own = famousTree((a) => (a === '237' ? { error: 'not today' } : read(a)));
  assert.equal(own.entries.find((e) => e.ascii === '237').why, 'Not today.');
  assert.equal(own.live, 102);
});

test('the words under a heading', () => {
  assert.equal(countText(14, 0), '14 groups, none open here');
  assert.equal(countText(17, 1), '17 groups, 1 opens here');
  assert.equal(countText(15, 13), '15 groups, 13 open here');
  assert.equal(countText(7, 7), '7 groups, all open here');
  assert.equal(countText(1, 1), '1 group, it opens here');
  assert.equal(countText(1, 0), '1 group, none open here');
});

test('subscripts of the list\'s names are set low, and nothing else is touched', () => {
  assert.deepEqual(parts('I_h · Order 120'), [{ t: 'I' }, { sub: 'h' }, { t: ' · Order 120' }]);
  assert.deepEqual(parts('Γ_0(2)'), [{ t: 'Γ' }, { sub: '0' }, { t: '(2)' }]);
  assert.deepEqual(parts('Σ_{0,3} · 3D'), [{ t: 'Σ' }, { sub: '0,3' }, { t: ' · 3D' }]);
  assert.deepEqual(parts('D_2d'), [{ t: 'D' }, { sub: '2d' }]);
  assert.deepEqual(parts('PSL(2,ℤ)'), [{ t: 'PSL(2,ℤ)' }]);
  assert.deepEqual(parts(''), []);
  // (every text the sheet sets this way comes out whole, with no underscore or brace left in it)
  const texts = [...FAMOUS.categories.flatMap((c) => [c.badge, ...c.subs.map((s) => s.about)]), ...FAMOUS.entries.map((e) => e.aka.slice(0, 3).join(' · '))];
  for (const t of texts) {
    const p = parts(t), flat = p.map((x) => (x.sub !== undefined ? x.sub : x.t)).join('');
    assert.equal(flat, t.replace(/_\{([^}]*)\}/g, '$1').replace(/_([0-9A-Za-z]+)/g, '$1'), t);
    assert.ok(!/_/.test(flat), `an underscore is left in "${t}"`);
  }
});
