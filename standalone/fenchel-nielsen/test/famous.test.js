// The famous ones (his ask, Thu 3 Dec 2026: "in the box where I enter the Orbifold notation, the last icon should be
// instead of infinity symbol ... a pops-up widget where I can browse to select the famous groups ... select a category
// and then drill down into finer categories. Here's the list of famous groups I want to include. If it's not
// implemented, leave it there and tree still have the entry for the not-implemented ones."): the list the sheet
// browses, held to his showcase's data and to the strict-superset reader (src/signature.js).
//
// And the sheet as it is since his ask of Fri 4 Dec 2026 ("redo the catalog button to get rid of words. The
// "categories" should be larger (need 2 tier rather than 3 tier depth). Top level category should look like a
// bag/collection of icons ... the list should just be just orbifold symbols, arranged in a pleasing manner. Both
// choices should be two-dimensional"): what a bag shows of its kind, how a kind's keys are laid in rows, how large
// a symbol's letters are, that the boards fit their room, and that what is filled can be read. (The sheet itself, in
// a browser, is in tools/check.mjs, "the famous ones".)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSignature as modelParseSignature, makeModel, sigText } from '../src/model.js';
import { parseSignature, sigTextOf as canonicalSigTextOf, sigTokenOf, classifySignature } from '../src/signature.js';
import { FAMOUS } from '../src/famous-data.js';
import {
  famousTree, sigTextOf, WHY, SHOWCASE, TWO_FEATURES,
  LOOKS, FAMILY_TURN, lookOf, SIGNS, luminance, deepOf, fillOf,
  sigWidth, widthClass, PEEK_WIDE, peekOf, CELLS, rowsOf, GAP, bagLayout, keyLayout,
} from '../src/famous.js';
import { SOURCE, TARGET, render, whyOf, EXCLUDED_CATEGORIES } from '../tools/build-famous.mjs';

const showcase = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));
const selectorCats = showcase.categories.filter((c) => !EXCLUDED_CATEGORIES.has(c.id));
const selectorEntries = showcase.entries.filter((e) => !EXCLUDED_CATEGORIES.has(e.categoryId));
/** The strict-superset reader, as page.js hands it to the sheet. */
const read = (ascii) => { const r = parseSignature(ascii); return r.orders ? { text: sigTextOf(r) } : { error: r.error || '' }; };
const tree = famousTree(read);
const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8');
const template = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');

test('the list on the page is the showcase\'s list (without Thurston\'s bad orbifolds): the file is what the generator makes of the data today', () => {
  assert.equal(fs.readFileSync(TARGET, 'utf8'), render(showcase), 'src/famous-data.js is stale: run node tools/build-famous.mjs');
  assert.ok(!FAMOUS.categories.some((c) => c.id === 'bad-orbifolds'), 'bad-orbifolds category is excluded from selector');
  assert.ok(!FAMOUS.entries.some((e) => e.cat === 'bad-orbifolds'), 'bad-orbifolds entries are excluded from selector');
  assert.equal(FAMOUS.entries.length, selectorEntries.length);
  assert.deepEqual(FAMOUS.entries.map((e) => e.id), selectorEntries.map((e) => e.id), 'every geometric entry, in the showcase\'s order');
  assert.deepEqual(FAMOUS.categories.map((c) => c.id), selectorCats.map((c) => c.id));
  for (const e of selectorEntries) {
    const f = FAMOUS.entries.find((x) => x.id === e.id);
    assert.deepEqual([f.sig, f.ascii, f.name, f.cat, f.sub], [e.sig, e.ascii, e.name, e.categoryId, e.subfamilyId], e.id);
    assert.deepEqual(f.aka, e.aka || [], e.id);
  }
});

test('the tree: seven kinds, seventeen families, 99 groups, all 99 live', () => {
  assert.equal(tree.cats.length, 7);
  assert.equal(tree.cats.reduce((a, c) => a + c.subs.length, 0), 17);
  assert.equal(tree.n, 99);
  assert.equal(tree.live, 99);
  assert.equal(new Set(tree.entries.map((e) => e.id)).size, 99, 'no id twice');
  const placed = tree.cats.flatMap((c) => c.subs.flatMap((s) => s.entries.map((e) => e.id)));
  assert.equal(placed.length, 99, 'every entry stands in a family');
  assert.equal(new Set(placed).size, 99, 'and in one only');
  for (const c of tree.cats) {
    assert.ok(c.title && c.badge && c.subs.length >= 1, c.id);
    assert.equal(c.n, c.subs.reduce((a, s) => a + s.n, 0), c.id);
    assert.equal(c.live, c.subs.reduce((a, s) => a + s.live, 0), c.id);
    assert.equal(c.live, c.n, c.id + ': every entry live');
    // (a kind's own list, which its bag is made of: its families' groups, one family after another)
    assert.deepEqual(c.entries.map((e) => e.id), c.subs.flatMap((s) => s.entries.map((e) => e.id)), c.id);
    assert.equal(c.entries.length, c.n, c.id);
    for (const s of c.subs) {
      assert.ok(s.title && s.about, c.id + '/' + s.id);
      assert.ok(s.n >= 1, `${c.id}/${s.id}: a family with no group would be an empty row`);
      assert.equal(s.live, s.entries.filter((e) => e.live).length);
      for (const e of s.entries) assert.deepEqual([e.cat, e.sub], [c.id, s.id]);
    }
  }
  assert.deepEqual(tree.cats.map((c) => [c.id, c.n, c.live]), [
    ['spherical', 14, 14], ['friezes', 7, 7], ['wallpapers', 17, 17], ['hyperbolic-triangles', 17, 17],
    ['modular-cusped', 15, 15], ['funnels-schottky', 13, 13], ['surfaces-moduli', 16, 16],
  ]);
  // (no kind has more than four families: a family's hue is its kind's, turned once for each family before it)
  assert.ok(tree.cats.every((c) => c.subs.length <= 4), 'a fifth family would have the fourth\'s colour');
});

test('all 99 entries open through the strict-superset reader and canonical text matches everywhere', () => {
  const live = tree.entries.filter((e) => e.live);
  assert.equal(live.length, 99);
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
    // For entries already built by model.js before the wider reader, sigText matches byte-for-byte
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
  // (the key of the group on the page is found by this text: no two of the list may share it)
  assert.equal(new Set(live.map((e) => e.text)).size, 99, 'two entries are written alike: both keys would be filled');
});

test('no TYPED gate blocks valid showcase entries and build-famous marks all 99 live', () => {
  for (const e of selectorEntries) {
    assert.equal(whyOf(e), '', e.id);
    assert.equal(FAMOUS.entries.find((x) => x.id === e.id).why, '', e.id);
  }
  // All 99 geometric entries (including 1, 2,3,13, 2,3,30, *|*|*) are handed straight to read(ascii)
  const asked = [];
  famousTree((a) => { asked.push(a); return read(a); });
  assert.equal(asked.length, 99);
  for (const ascii of ['1', '2,3,13', '2,3,30', '*|*|*', 'o', 'ff', 'ooooooo']) {
    assert.ok(asked.includes(ascii), `${ascii} passed directly to read()`);
  }
  assert.ok(!asked.includes('23'), 'bad orbifolds are excluded from the selector');
  // WHY dictionary remains available as graceful fallback
  assert.ok(Object.keys(WHY).length >= 10);
});

test('where the showcase says Two features, two handles draws a group, a key the page cannot open links it there by that page\'s key', () => {
  for (const e of selectorEntries) {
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
  assert.equal(none.n, 99);
  assert.ok(none.entries.every((e) => !e.live && e.why === 'No.'));
  // A reader that opens every entry produces 99 live with no why
  const all = famousTree((a) => ({ text: a }));
  assert.equal(all.live, 99);
  assert.ok(all.entries.every((e) => e.live && e.why === ''));
  // A reader that refuses one entry shows its error as a capitalized sentence
  const own = famousTree((a) => (a === '237' ? { error: 'not today' } : read(a)));
  assert.equal(own.entries.find((e) => e.ascii === '237').why, 'Not today.');
  assert.equal(own.live, 98);
});

// ------------------------------------------------------------------------------------- the sheet with no word in it
test('the sheet has no word of its own: what is written in it is said to a screen reader only', () => {
  const m = template.match(/<dialog class="famous"[\s\S]*?<\/dialog>/);
  assert.ok(m, 'the sheet is in the page');
  const sheet = m[0];
  // (what a visitor would read: the markup less its tags; an svg has no text in it)
  const seen = sheet.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, '');
  assert.equal(seen, '', 'text is set in the sheet: ' + seen.slice(0, 60));
  assert.ok(!/\stitle="/.test(sheet), 'a tooltip is a word too');
  // (and every thing to press in it has a name for a screen reader)
  for (const b of sheet.match(/<button[^>]*>/g)) assert.match(b, /aria-label="[^"]+"/, b);
  assert.match(sheet, /^<dialog[^>]*aria-label="Famous orbifolds"/);
});

test('every kind has a look of its own: a hue and a sign, and no two alike', () => {
  const ids = FAMOUS.categories.map((c) => c.id);
  assert.deepEqual(Object.keys(LOOKS).sort(), [...ids].sort(), 'a look for every kind of the list, and for no other');
  const looks = ids.map(lookOf);
  assert.equal(new Set(looks.map((l) => l.sign)).size, ids.length, 'no sign twice');
  for (const l of looks) assert.ok(SIGNS[l.sign] && l.sign !== 'dots', l.sign);
  // (no two kinds nearer than 20 degrees on the colour wheel)
  const hues = looks.map((l) => l.hue).sort((a, b) => a - b);
  hues.forEach((h, i) => {
    const next = i + 1 < hues.length ? hues[i + 1] : hues[0] + 360;
    assert.ok(next - h >= 20, `the hues ${h} and ${next % 360} are less than 20 degrees apart`);
  });
  for (const h of hues) assert.ok(Number.isInteger(h) && h >= 0 && h < 360, String(h));
  // (a family turns its kind's hue a little: its last family is still that kind's, less than a sixth of the wheel on)
  assert.ok(FAMILY_TURN > 0 && FAMILY_TURN * 3 < 60);
  for (const k of [0, 1, 2, 3]) assert.match(css, new RegExp(`\\[data-k="${k}"\\]`), `page.css turns the hue for family ${k}`);
  assert.match(css, /\.famous \[data-k="1"\] \{ --h: calc\(var\(--h0, 174\) \+ 14\); \}/, 'page.css turns a family by FAMILY_TURN');
  assert.equal(FAMILY_TURN, 14);
  // (a kind the table does not know, when the list grows: the page's own green and a plain sign, never a blank)
  assert.deepEqual(lookOf('a-kind-of-next-year'), { hue: 174, sign: 'dots' });
  assert.ok(SIGNS.dots);
});

/** Points along an arc of an ellipse, from (x1, y1) to (x2, y2), as SVG's `A` reads its numbers (the standard's F.6.5). */
function arcPoints(x1, y1, rx, ry, phiDeg, large, sweep, x2, y2, n = 16) {
  const phi = (phiDeg * Math.PI) / 180, c = Math.cos(phi), s = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = c * dx + s * dy, yp = -s * dx + c * dy;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const lam = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const top = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp, den = rx * rx * yp * yp + ry * ry * xp * xp;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top / den));
  const cxp = (k * rx * yp) / ry, cyp = (-k * ry * xp) / rx;
  const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  const t1 = Math.atan2((yp - cyp) / ry, (xp - cxp) / rx);
  let dt = Math.atan2((-yp - cyp) / ry, (-xp - cxp) / rx) - t1;
  if (sweep && dt < 0) dt += 2 * Math.PI; else if (!sweep && dt > 0) dt -= 2 * Math.PI;
  return Array.from({ length: n + 1 }, (_, i) => { const t = t1 + (dt * i) / n; return [cx + rx * Math.cos(t) * c - ry * Math.sin(t) * s, cy + rx * Math.cos(t) * s + ry * Math.sin(t) * c]; });
}
/** The points a path goes through or is pulled towards (its control points; an arc, point by point), walked as SVG reads it. */
function pathPoints(d) {
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+/g), pts = [];
  let i = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = '';
  const num = () => { assert.ok(i < toks.length && !/[a-zA-Z]/.test(toks[i]), 'a number is missing in ' + d); return Number(toks[i++]); };
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    if (C === 'Z') { x = sx; y = sy; cmd = ''; continue; }
    if (C === 'H') { const v = num(); x = rel ? x + v : v; pts.push([x, y]); continue; }
    if (C === 'V') { const v = num(); y = rel ? y + v : v; pts.push([x, y]); continue; }
    if (C === 'A') {
      const rx = num(), ry = num(), phi = num(), large = num(), sweep = num(), a = num(), b = num(), ex = rel ? x + a : a, ey = rel ? y + b : b;
      pts.push(...arcPoints(x, y, rx, ry, phi, large, sweep, ex, ey));
      x = ex; y = ey;
      continue;
    }
    const n = { M: 1, L: 1, Q: 2, C: 3 }[C];
    assert.ok(n, `a command this walk does not know: "${cmd}" in ${d}`);
    let px = x, py = y;
    for (let k = 0; k < n; k++) { const a = num(), b = num(); px = rel ? x + a : a; py = rel ? y + b : b; pts.push([px, py]); }
    x = px; y = py;
    if (C === 'M') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; }
  }
  return pts;
}

test('the signs are drawn inside their square of 24, the pen\'s width included', () => {
  const PEN = 1.9 / 2, lo = PEN - 1e-9, hi = 24 - PEN + 1e-9;
  assert.deepEqual(pathPoints('M2 3h4v5L1 1Zm1 1 2 2'), [[2, 3], [6, 3], [6, 8], [1, 1], [3, 4], [5, 6]], 'the walk itself');
  // (an arc is walked point by point: half a circle of 6 under the line from (5, 14) to (17, 14) goes down to 20;
  //  swept the other way it goes up to 8)
  const under = pathPoints('M12 3C9 7 5 10 5 14a6 6 0 0 0 12 0'), over = pathPoints('M5 14a6 6 0 0 1 12 0');
  assert.deepEqual(under.slice(0, 4), [[12, 3], [9, 7], [5, 10], [5, 14]]);
  const close = (a, b) => Math.abs(a - b) < 1e-6;
  assert.ok(close(Math.max(...under.map((p) => p[1])), 20) && close(under[under.length - 1][0], 17) && close(under[under.length - 1][1], 14), 'the arc under the line');
  assert.ok(close(Math.min(...over.map((p) => p[1])), 8) && close(Math.max(...over.map((p) => p[1])), 14), 'the arc over the line');
  for (const [name, shapes] of Object.entries(SIGNS)) {
    assert.ok(shapes.length >= 1, name);
    for (const [tag, a] of shapes) {
      const pts = tag === 'circle' ? [[a.cx - a.r, a.cy - a.r], [a.cx + a.r, a.cy + a.r]]
        : tag === 'ellipse' ? [[a.cx - a.rx, a.cy - a.ry], [a.cx + a.rx, a.cy + a.ry]]
          : tag === 'rect' ? [[a.x, a.y], [a.x + a.width, a.y + a.height]]
            : tag === 'path' ? pathPoints(a.d) : null;
      assert.ok(pts && pts.length, `${name}: a shape the sign's painter does not expect, <${tag}>`);
      for (const [x, y] of pts) assert.ok(x >= lo && x <= hi && y >= lo && y <= hi, `${name}: (${x}, ${y}) is outside the square`);
    }
  }
  // (and each sign has ink in all four quarters of its square, so none sits in a corner of its disc)
  for (const [name, shapes] of Object.entries(SIGNS)) {
    const pts = shapes.flatMap(([tag, a]) => (tag === 'path' ? pathPoints(a.d) : tag === 'rect' ? [[a.x, a.y], [a.x + a.width, a.y + a.height]] : [[a.cx - (a.r || a.rx), a.cy - (a.r || a.ry)], [a.cx + (a.r || a.rx), a.cy + (a.r || a.ry)]]));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    assert.ok(Math.min(...xs) < 9 && Math.max(...xs) > 15 && Math.min(...ys) < 9 && Math.max(...ys) > 15, `${name} does not fill its square: x ${Math.min(...xs)}..${Math.max(...xs)}, y ${Math.min(...ys)}..${Math.max(...ys)}`);
    assert.ok(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - 12) < 0.6, `${name} is off the middle, left to right`);
  }
});

test('a bag shows eight of its groups at most, as evenly from its families as they come', () => {
  const sigs = (list) => list.map((p) => p.entry.sig).join(' ');
  for (const c of tree.cats) {
    const peek = peekOf(c);
    assert.equal(peek.length, Math.min(8, c.n), c.id);
    assert.equal(new Set(peek.map((p) => p.entry.id)).size, peek.length, c.id + ': none twice');
    // (each is of this kind, with its family's place; the families come in the list's order, and in each its first)
    for (const p of peek) assert.ok(c.subs[p.k].entries.includes(p.entry), `${c.id}: ${p.entry.sig} is not of family ${p.k}`);
    assert.deepEqual(peek.map((p) => p.k), [...peek.map((p) => p.k)].sort((a, b) => a - b), c.id + ': a family after another');
    c.subs.forEach((s, k) => {
      const mine = peek.filter((p) => p.k === k).map((p) => p.entry), narrow = s.entries.filter((e) => sigWidth(e.sig) <= PEEK_WIDE);
      assert.ok(mine.length >= 1, `${c.id}: the family ${s.id} is not in the bag`);
      assert.deepEqual(mine, narrow.slice(0, mine.length), `${c.id}/${s.id}: its first ones, in the list's order`);
    });
    // (no wide symbol while a narrower one of the kind is left out)
    if (peek.some((p) => sigWidth(p.entry.sig) > PEEK_WIDE)) assert.ok(c.entries.filter((e) => sigWidth(e.sig) <= PEEK_WIDE).every((e) => peek.some((p) => p.entry === e)), c.id);
  }
  const by = (id) => { const c = tree.cats.find((x) => x.id === id); return c.subs.map((s, k) => peekOf(c).filter((p) => p.k === k).length); };
  assert.deepEqual(by('spherical'), [4, 4]);
  assert.deepEqual(by('friezes'), [4, 3]);
  assert.deepEqual(by('wallpapers'), [2, 2, 2, 2]);
  assert.deepEqual(by('surfaces-moduli'), [3, 3, 2]);
  assert.equal(sigs(peekOf(tree.cats.find((c) => c.id === 'spherical'))), '∗532 532 ∗432 432 2∗2 ∗222 222 ∗225');
  assert.equal(sigs(peekOf(tree.cats.find((c) => c.id === 'friezes'))), '∞∞ ∞× ∞∗ ∗∞∞ 22∞ 2∗∞ ∗22∞');
  assert.equal(sigs(peekOf(tree.cats.find((c) => c.id === 'surfaces-moduli'))), 'oo ooo oooo 2223 3333 22222 23× ×××');
  // The rule, on kinds made up for it.
  const kind = (...fams) => ({ subs: fams.map((f, i) => ({ id: 'f' + i, entries: f.map((sig) => ({ id: sig, sig })) })) });
  assert.equal(sigs(peekOf(kind(['2', '3', '4']))), '2 3 4');
  assert.deepEqual(peekOf(kind()), []);
  assert.equal(sigs(peekOf(kind(['2', '3', '4', '5']), 2)), '2 3', 'no more than asked for');
  // (a family with fewer than its share leaves its room to the others)
  assert.equal(sigs(peekOf(kind(['2'], ['3', '4', '5', '6', '7', '8', '9', '22', '33']))), '2 3 4 5 6 7 8 9');
  assert.equal(sigs(peekOf(kind(['2', '3', '4', '5', '6', '7'], ['8']))), '2 3 4 5 6 7 8');
  // (a wide symbol waits for the narrower ones, and comes where room is left)
  assert.equal(sigs(peekOf(kind(['ooooooo', '22', '33']))), '22 33 ooooooo');
  assert.equal(sigs(peekOf(kind(['ooooooo', '2', '3', '4', '5', '6', '7', '8', '9']))), '2 3 4 5 6 7 8 9');
  assert.ok(sigWidth('ooooooo') > PEEK_WIDE && sigWidth('22222') <= PEEK_WIDE);
});

test('a bag is three by three: its sign in the middle, its symbols round it, what is empty left evenly', () => {
  for (let n = 0; n <= 8; n++) {
    const cells = CELLS[n];
    assert.equal(cells.length, n, `${n} symbols`);
    assert.equal(new Set(cells).size, n, `${n}: a cell twice`);
    assert.ok(cells.every((c) => Number.isInteger(c) && c >= 0 && c <= 8 && c !== 4), `${n}: ${cells}: the middle is the sign's`);
    assert.deepEqual(cells, [...cells].sort((a, b) => a - b), `${n}: in reading order, as the symbols are`);
    // (left and right alike: a cell's mirror image in the bag's upright middle line is a cell too)
    const mirror = cells.map((c) => Math.floor(c / 3) * 3 + (2 - (c % 3))).sort((a, b) => a - b);
    assert.deepEqual(mirror, cells, `${n}: ${cells} is lopsided`);
  }
  assert.equal(Object.keys(CELLS).length, 9);
  // (page.css places every cell)
  for (let c = 0; c <= 8; c++) assert.match(css, new RegExp(`\\.famous-bag > \\[data-cell="${c}"\\] \\{ grid-area: ${Math.floor(c / 3) + 1} / ${(c % 3) + 1}; \\}`), `cell ${c}`);
});

test('the keys of a family are laid in rows as even as they can be, a longer one first', () => {
  assert.deepEqual(rowsOf(9, 5), [5, 4]);
  assert.deepEqual(rowsOf(6, 5), [3, 3], 'and not 5 and 1');
  assert.deepEqual(rowsOf(8, 5), [4, 4]);
  assert.deepEqual(rowsOf(7, 5), [4, 3]);
  assert.deepEqual(rowsOf(5, 5), [5]);
  assert.deepEqual(rowsOf(13, 5), [5, 4, 4]);
  assert.deepEqual(rowsOf(1, 5), [1]);
  assert.deepEqual(rowsOf(0, 5), []);
  assert.deepEqual(rowsOf(4, 0), []);
  for (let cols = 1; cols <= 8; cols++) {
    for (let n = 1; n <= 40; n++) {
      const rows = rowsOf(n, cols), what = `${n} in rows of ${cols}: ${rows}`;
      assert.equal(rows.reduce((a, b) => a + b, 0), n, what);
      assert.equal(rows.length, Math.ceil(n / cols), what + ': as few rows as hold them');
      assert.ok(rows.every((r) => r >= 1 && r <= cols), what);
      assert.ok(Math.max(...rows) - Math.min(...rows) <= 1, what + ': no row two shorter than another');
      assert.deepEqual(rows, [...rows].sort((a, b) => b - a), what + ': a longer row first');
    }
  }
});

test('a symbol\'s width decides how large its letters are, and every symbol of the list has letters to fit a key', () => {
  assert.equal(sigWidth('532'), 3);
  assert.equal(sigWidth('∗532'), 3.9);
  assert.equal(sigWidth('*532'), 3.9, 'an asterisk as the star');
  assert.equal(sigWidth('∞∞∞∞'), 6.2);
  assert.equal(sigWidth('2,3,13'), 5);
  assert.equal(sigWidth('∗|∗|∗'), 3.7);
  assert.equal(sigWidth('fff'), 2.1);
  assert.equal(sigWidth('○'), 1.4);
  assert.equal(sigWidth(''), 0);
  assert.equal(widthClass('3'), 3);
  assert.equal(widthClass('532'), 3);
  assert.equal(widthClass('∗532'), 4);
  assert.equal(widthClass('2,3,13'), 5);
  assert.equal(widthClass('222222'), 6);
  assert.equal(widthClass('ooooooo'), 7);
  assert.equal(widthClass('oooooooooooo'), 8, 'never past the smallest letters');
  // (the list's symbols are of these characters; another one would have a width of 1 until it is looked at)
  const known = new Set('0123456789,fo|×∗∞○');
  for (const e of FAMOUS.entries) {
    for (const ch of e.sig) assert.ok(known.has(ch), `${e.id}: the symbol ${e.sig} has a character sigWidth was not told of: ${ch}`);
    const k = widthClass(e.sig);
    assert.ok(k >= 3 && k <= 7, `${e.id}: ${e.sig} is of class ${k}`);
    assert.ok(sigWidth(e.sig) <= k + 0.05, `${e.id}: ${e.sig} is wider than its class`);
  }
  // (page.css has letters for every class: the size of a key's letters, as a part of the key, times the widest
  //  symbol of the class, is no more than nine tenths of the key, a digit being 0.6 of its size wide)
  const part = { 3: 0.36 };
  for (const k of [4, 5, 6, 7, 8]) {
    const m = css.match(new RegExp(`\\.famous-tile\\[data-w="${k}"\\] \\{ font-size: calc\\(var\\(--tile, 60px\\) \\* ([0-9.]+)\\); \\}`));
    assert.ok(m, `page.css sets the letters of class ${k}`);
    part[k] = Number(m[1]);
  }
  assert.match(css, /\.famous-tile \{[^}]*font-size: calc\(var\(--tile, 60px\) \* 0\.36\)/, 'the letters of class 3');
  for (const k of [3, 4, 5, 6, 7, 8]) assert.ok(part[k] * k * 0.6 <= 0.9, `class ${k}: ${k} digits at ${part[k]} of the key are ${(part[k] * k * 0.6).toFixed(2)} of its width`);
  for (const k of [4, 5, 6, 7, 8]) assert.ok(part[k] < part[k - 1], `class ${k} has smaller letters than class ${k - 1}`);
});

test('the boards fit their room: two bags a row on a phone, four where it is wide, in centered rows; five to seven keys a row', () => {
  assert.deepEqual(bagLayout(332, 560), { cols: 2, rows: 4, lines: [2, 2, 2, 1], bagW: 160, bagH: 131, mini: 12.5 });
  assert.deepEqual(bagLayout(672, 376), { cols: 4, rows: 2, lines: [4, 3], bagW: 159, bagH: 156, mini: 12.4 });
  assert.deepEqual(bagLayout(700, 280), { cols: 4, rows: 2, lines: [4, 3], bagW: 166, bagH: 134, mini: 12.9 });
  assert.deepEqual(keyLayout(332, 560, [4, 4, 5, 4]), { cols: 5, lines: [[4], [4], [5], [4]], key: 60 });
  assert.deepEqual(keyLayout(332, 560, [9, 8]), { cols: 5, lines: [[5, 4], [4, 4]], key: 60 });
  assert.equal(keyLayout(700, 280, [4, 4, 5, 4]).key, 58, 'smaller keys where the rows would not fit the height');
  assert.equal(keyLayout(672, 376, [7, 7]).cols, 7);
  assert.equal(keyLayout(500, 600, [7, 7]).cols, 6);
  // (page.css has the same gaps)
  assert.match(css, /\.famous-board\[data-level="0"\] \{[^}]*gap: 12px; \}/);
  assert.match(css, /\.famous-bag-row \{[^}]*gap: 12px;[^}]*\}/);
  assert.match(css, /\.famous-board\[data-level="1"\] \{[^}]*gap: 16px; \}/);
  assert.match(css, /\.famous-line \{[^}]*gap: 8px; \}/);
  assert.match(css, /\.famous-fam \{[^}]*gap: 8px; \}/);
  assert.deepEqual(GAP, { key: 8, family: 16, bag: 12 });
  const rooms = [];
  for (let w = 292; w <= 700; w += 17) for (let h = 240; h <= 760; h += 26) rooms.push([w, h]);
  for (const [w, h] of rooms) {
    const B = bagLayout(w, h), what = `the bags in a room of ${w} by ${h}: ${JSON.stringify(B)}`;
    assert.equal(B.cols, w >= 540 ? 4 : 2, what);
    assert.equal(B.lines.reduce((a, b) => a + b, 0), 7, what);
    assert.ok(B.bagW * B.cols + GAP.bag * (B.cols - 1) <= w, what);
    assert.ok(B.bagH >= 92 && B.bagH <= 156 && B.mini >= 10.5 && B.mini <= 15, what);
    const tall = B.rows * B.bagH + GAP.bag * (B.rows - 1);
    if (h >= B.rows * 92 + GAP.bag * (B.rows - 1)) assert.ok(tall <= h, what + ': the board is taller than its room');
    for (const c of tree.cats) {
      const fams = c.subs.map((s) => s.n), K = keyLayout(w, h, fams), say = `${c.id} in a room of ${w} by ${h}: ${JSON.stringify(K)}`;
      assert.equal(K.cols, w >= 560 ? 7 : w >= 470 ? 6 : 5, say);
      assert.deepEqual(K.lines, fams.map((n) => rowsOf(n, K.cols)), say);
      assert.ok(K.key >= 48 && K.key <= 78 && Number.isInteger(K.key), say);
      const widest = Math.max(...K.lines.flat()), rows = K.lines.flat().length;
      assert.ok(widest * K.key + GAP.key * (widest - 1) <= w, say + ': a row is wider than its room');
      const high = (key) => rows * key + GAP.key * (rows - K.lines.length) + GAP.family * (K.lines.length - 1);
      if (high(48) <= h) assert.ok(high(K.key) <= h, say + `: the keys are ${high(K.key)} px tall`);
    }
  }
  // (on the phones he holds, every kind's keys are in sight at once, with nothing to scroll: a room of 332 by 480
  //  is a sheet on a screen 360 px wide and 620 px tall)
  for (const c of tree.cats) {
    const K = keyLayout(332, 480, c.subs.map((s) => s.n)), rows = K.lines.flat().length;
    assert.ok(rows * K.key + GAP.key * (rows - K.lines.length) + GAP.family * (K.lines.length - 1) <= 480, c.id);
  }
});

test('what is filled can be read: white on a fill as deep as its hue needs, dark on a yellow, 4.5 to 1 or better', () => {
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-3, `${what}: ${a} is not ${b}`);
  near(luminance(0, 0, 1), 1, 'white');
  near(luminance(77, 0, 0), 0, 'black');
  near(luminance(0, 1, 0.5), 0.2126, 'red');
  near(luminance(120, 1, 0.5), 0.7152, 'green');
  near(luminance(240, 1, 0.5), 0.0722, 'blue');
  near(luminance(-120, 1, 0.5), 0.0722, 'a hue below nought');
  near(luminance(480, 1, 0.5), 0.7152, 'a hue past the full turn');
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  // (the numbers page.css fills with: the light theme's saturation; from 5 % above the hue's own lightness to 5 %
  //  below it, so the letters, in the middle, stand on that lightness itself; the dark theme's two ends)
  const pct = (name, rule) => { const m = rule.match(new RegExp(`${name}: ([0-9.]+)%`)); assert.ok(m, name); return Number(m[1]) / 100; };
  const lightRule = css.match(/\n\.famous \{[^}]*\}/)[0], darkRule = css.match(/:root\[data-theme="dark"\] \.famous \{[^}]*\}/)[0];
  const sat = pct('--f-on-s', lightRule), dSat = pct('--f-on-s', darkRule), dA = pct('--f-on-a', lightRule), dB = pct('--f-on-b', lightRule);
  assert.equal(sat, 0.74, 'deepOf\'s own saturation is the stylesheet\'s');
  const up = css.split('(var(--on-l, 40%) + 5%)').length - 1, down = css.split('(var(--on-l, 40%) - 5%)').length - 1;
  assert.ok(up >= 4 && up === down, `the fills go as far above --on-l as below it (${up} above, ${down} below)`);
  assert.ok(!/var\(--on-l, 40%\) [+-] (?!5%|16%)\d/.test(css), 'a fill with another step than 5 % (or the low edge\'s 16 %)');
  for (const c of FAMOUS.categories) {
    c.subs.forEach((s, k) => {
      const hue = lookOf(c.id).hue + FAMILY_TURN * Math.min(3, k), f = fillOf(hue), what = `${c.id}, family ${k} (hue ${hue}, filled at ${f.light} %)`;
      const ink = f.ink === 100 ? 1 : luminance(hue, 0.7, f.ink / 100);
      assert.ok(ratio(ink, luminance(hue, sat, f.light / 100)) >= 4.5, what + ': ' + ratio(ink, luminance(hue, sat, f.light / 100)).toFixed(2));
      // (and at the fill's far corner, the lightest for white letters and the darkest for dark ones, 3 to 1)
      assert.ok(ratio(ink, luminance(hue, sat, (f.light + (f.ink === 100 ? 5 : -5)) / 100)) >= 3, what + ', at its corner');
      assert.ok(f.light >= 25 && f.light <= 56, what);
      // (the dark theme fills light, with dark letters, whatever the hue)
      const dInk = luminance(hue, 0.7, 0.07);
      assert.ok(ratio(dInk, luminance(hue, dSat, (dA + dB) / 2)) >= 4.5, what + ', in the dark');
      assert.ok(ratio(dInk, luminance(hue, dSat, dB)) >= 3, what + ', in the dark, at its corner');
    });
  }
  // (a green is lighter to the eye than a blue, so it is filled deeper; nothing is filled paler than 56 %)
  assert.ok(deepOf(140) < deepOf(212) - 10);
  for (let h = 0; h < 360; h += 7) { const d = deepOf(h); assert.ok(d >= 10 && d <= 56, `${h}: ${d}`); }
  // (the yellows, amber to lime, are filled bright with dark letters: as deep as white needs they are mud)
  assert.deepEqual(fillOf(44), { light: 50, ink: 12 });
  assert.deepEqual(fillOf(58), { light: 50, ink: 12 });
  assert.deepEqual(fillOf(44 - 360), fillOf(44));
  assert.equal(fillOf(212).ink, 100);
  assert.equal(fillOf(22).ink, 100);
  assert.equal(fillOf(140).ink, 100);
  assert.equal(fillOf(212).light, deepOf(212));
});
