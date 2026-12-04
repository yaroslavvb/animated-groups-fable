// The famous ones (his ask, Thu 3 Dec 2026: "in the box where I enter the Orbifold notation, the last icon should be
// instead of infinity symbol ... a pops-up widget where I can browse to select the famous groups ... select a category
// and then drill down into finer categories. Here's the list of famous groups I want to include. If it's not
// implemented, leave it there and tree still have the entry for the not-implemented ones."): the list the sheet
// browses, held to his showcase's data and to the page's own reader.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSignature, makeModel, sigText } from '../src/model.js';
import { FAMOUS } from '../src/famous-data.js';
import { famousTree, sigTextOf, countText, parts, WHY, SHOWCASE, TWO_FEATURES } from '../src/famous.js';
import { SOURCE, TARGET, render, whyOf } from '../tools/build-famous.mjs';

const showcase = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));
/** The page's reader, as page.js hands it to the sheet. */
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

test('the tree: eight kinds, eighteen finer kinds, 103 groups, every one of them in it once', () => {
  assert.equal(tree.cats.length, 8);
  assert.equal(tree.cats.reduce((a, c) => a + c.subs.length, 0), 18);
  assert.equal(tree.n, 103);
  assert.equal(new Set(tree.entries.map((e) => e.id)).size, 103, 'no id twice');
  const placed = tree.cats.flatMap((c) => c.subs.flatMap((s) => s.entries.map((e) => e.id)));
  assert.equal(placed.length, 103, 'every entry stands under a finer kind');
  assert.equal(new Set(placed).size, 103, 'and under one only');
  for (const c of tree.cats) {
    assert.ok(c.title && c.badge && c.subs.length >= 1, c.id);
    assert.equal(c.n, c.subs.reduce((a, s) => a + s.n, 0), c.id);
    assert.equal(c.live, c.subs.reduce((a, s) => a + s.live, 0), c.id);
    for (const s of c.subs) {
      assert.ok(s.title && s.about, c.id + '/' + s.id);
      assert.ok(s.n >= 1, `${c.id}/${s.id}: a finer kind with no group would be a dead end`);
      assert.equal(s.live, s.entries.filter((e) => e.live).length);
      for (const e of s.entries) assert.deepEqual([e.cat, e.sub], [c.id, s.id]);
    }
  }
  // (what the sheet's first list says of each kind)
  assert.deepEqual(tree.cats.map((c) => [c.id, c.n, c.live]), [
    ['spherical', 14, 0], ['friezes', 7, 0], ['wallpapers', 17, 1], ['hyperbolic-triangles', 17, 4],
    ['modular-cusped', 15, 13], ['funnels-schottky', 13, 11], ['surfaces-moduli', 16, 10], ['bad-orbifolds', 4, 0],
  ]);
});

test('39 of them open on this page, and each is put up as the page writes it', () => {
  const live = tree.entries.filter((e) => e.live);
  assert.equal(tree.live, 39);
  assert.equal(live.length, 39);
  for (const e of live) {
    const r = parseSignature(e.ascii);
    assert.ok(r.orders, e.id);
    const m = makeModel(r);
    assert.equal(e.text, sigText(m), `${e.id}: the sheet's text is the page's own signature (it marks the group "on the page" by it)`);
    assert.equal(sigTextOf(r), sigText(m), e.id);
    assert.equal(e.why, '', e.id);
  }
  assert.deepEqual(live.map((e) => e.ascii), ['2222', '237', '238', '245', '433', '23i', 'iii', '2ii', '3ii', 'oi', 'iiii', '24i', '25i', '26i', '222i', '22*i', 'o*i', '333*i', 'fff', '***', 'ffi', 'fii', 'of', '22f', '23f', '222f', 'ffff', 'oof', '2f*', 'oo', 'ooo', 'oooo', 'o2', 'o33', '2223', '3333', '22222', '222222', '333*']);
  // (the page's order of writing: the handles, the cone points, the funnels, the mirrors)
  assert.equal(tree.entries.find((e) => e.id === 'ffi').text, '∞ff');
  assert.equal(tree.entries.find((e) => e.id === '2fstar').text, '2f*');
  assert.equal(tree.entries.find((e) => e.id === '22stari').text, '22*∞');
});

test('the others stay in the tree, each with its reason: a group has a reason exactly when the reader refuses it', () => {
  const dead = tree.entries.filter((e) => !e.live);
  assert.equal(dead.length, 64);
  for (const e of FAMOUS.entries) {
    const t = tree.entries.find((x) => x.id === e.id);
    assert.equal(e.why === '', t.live, `${e.id} (${e.ascii}): the list's code "${e.why}" and the reader disagree`);
    if (e.why) assert.ok(WHY[e.why], `${e.id}: no words for "${e.why}"`);
  }
  for (const e of dead) assert.ok(e.why.length > 20 && /\.$/.test(e.why), `${e.id}: "${e.why}"`);
  // (the codes are worked out from the showcase's own kind and features)
  for (const e of showcase.entries) assert.equal(FAMOUS.entries.find((x) => x.id === e.id).why, whyOf(e), e.id);
  const by = {};
  for (const e of FAMOUS.entries) by[e.why] = (by[e.why] || 0) + 1;
  assert.deepEqual(by, { '': 39, sphere: 14, frieze: 7, flat: 16, bad: 4, big: 2, half: 1, cross: 3, polygon: 15, cylinder: 1, many: 1 });
  assert.deepEqual(Object.keys(WHY).sort(), Object.keys(by).filter(Boolean).sort(), 'words for every code in use, and no others');
  // (what cannot be typed into the field is never asked of the reader: it would read 2,3,13 as 2313)
  const asked = [];
  famousTree((a) => { asked.push(a); return read(a); });
  assert.ok(asked.every((a) => /^[oO2-9iI*xXfF]+$/.test(a)), asked.filter((a) => !/^[oO2-9iI*xXfF]+$/.test(a)).join(' '));
  for (const id of ['trivial-1', '2-3-13', '2-3-30', 'star-bar-3']) assert.equal(tree.entries.find((x) => x.id === id).live, false, id);
  // (some of them, by name)
  const why = (ascii) => tree.entries.find((e) => e.ascii === ascii).why;
  assert.match(why('*532'), /sphere/);
  assert.match(why('*632'), /flat/);
  assert.match(why('*237'), /fewer than three features/);
  assert.match(why('23x'), /crosscap/);
  assert.match(why('2,3,13'), /ten or more/);
  assert.match(why('ff'), /cylinder/i);
  assert.match(why('23'), /bad orbifold/i);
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

test('the list goes live with the page: a reader that opens more, or less, changes the tree and nothing else', () => {
  const none = famousTree(() => ({ error: 'no' }));
  assert.equal(none.live, 0);
  assert.equal(none.n, 103);
  assert.ok(none.entries.every((e) => !e.live && e.why));
  // (a reader that opens a group whose code gives a reason: the group is live, and says no reason)
  const all = famousTree((a) => ({ text: a }));
  assert.ok(all.live > 39 && all.entries.filter((e) => e.live).every((e) => e.why === ''));
  // (a reader that refuses one the list has no reason for: the reader's own words stand in, as a sentence)
  const own = famousTree((a) => (a === '237' ? { error: 'not today' } : read(a)));
  assert.equal(own.entries.find((e) => e.ascii === '237').why, 'Not today.');
  assert.equal(own.live, 38);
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
