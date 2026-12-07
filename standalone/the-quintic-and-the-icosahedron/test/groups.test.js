// What the page says about shuffles, rotation groups and the painted solids, each held by a count.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/perm.js';
import { classes, closure, derived, primeChain, isClosed, isNormalIn, everything, orderOf, prod, isAbelian, unclosedPair } from '../src/group.js';
import { getSolid, dot, unit } from '../src/solids.js';

const sizes = (list) => list.map((x) => x.length);
const sorted = (a) => a.slice().sort((x, y) => x - y);

test('shuffles: rank numbers all n! of them, sign multiplies, compose does the second argument first', () => {
  for (const n of [3, 4, 5]) {
    const all = P.all(n);
    assert.equal(all.length, P.factorial(n));
    all.forEach((p, i) => assert.equal(P.rank(p), i));
    assert.equal(all.filter((p) => P.sign(p) === 1).length, P.factorial(n) / 2);
  }
  const a = P.fromCycles(4, [[0, 1]]), b = P.fromCycles(4, [[1, 2, 3]]);
  assert.equal(P.sign(P.compose(a, b)), P.sign(a) * P.sign(b));
  assert.deepEqual(P.compose(a, b), [0, 2, 3, 1].map((x) => a[x]));
  assert.equal(P.cycleText(P.fromCycles(5, [[0, 1, 2], [3, 4]])), '(1 2 3)(4 5)');
  assert.equal(P.arrows(P.fromCycles(5, [[0, 1, 2], [3, 4]])), '1 → 2 → 3 → 1 and 4 ↔ 5');
  assert.equal(P.kindOf(P.identity(5)), 'nothing has moved');
});

test('the three groups have 6, 24 and 60 turns, of these kinds', () => {
  const want = {
    prism: [6, [['half-turns', 3], ['third-turns', 2]]],
    octahedron: [24, [['half-turns about corners', 3], ['half-turns about edges', 6], ['third-turns', 8], ['quarter-turns', 6]]],
    icosahedron: [60, [['half-turns', 15], ['third-turns', 20], ['fifth-turns', 12], ['two-fifth turns', 12]]],
  };
  for (const [name, [n, kinds]] of Object.entries(want)) {
    const s = getSolid(name);
    assert.equal(s.G.n, n, name);
    assert.deepEqual(s.kinds.map((k) => [k.label, k.count]), kinds, name);
    assert.equal(1 + s.kinds.reduce((t, k) => t + k.count, 0), n);
  }
});

test('the solids: counts of corners, edges, faces, axes and poles', () => {
  const want = { prism: [6, 9, 5, 4, 8], octahedron: [6, 12, 8, 13, 26], icosahedron: [12, 30, 20, 31, 62] };
  for (const [name, [v, e, f, ax, po]] of Object.entries(want)) {
    const s = getSolid(name);
    assert.deepEqual([s.verts.length, s.edges.length, s.faces.length, s.axes.length, s.poles.length], [v, e, f, ax, po], name);
    // every face is counter-clockwise for an eye outside, and every pole's own turn is a member of the right order
    for (const p of s.poles) { assert.equal(orderOf(s.G, p.turn), p.order); assert.ok(dot(unit(p.pos), p.d) > 0.999999); }
  }
  const ico = getSolid('icosahedron');
  assert.deepEqual(sorted(ico.axes.map((a) => a.order)).join(''), '2'.repeat(15) + '3'.repeat(10) + '5'.repeat(6));
});

test('icosahedron: 5 paints on 4 faces each, all five round every corner, in order round the first', () => {
  const s = getSolid('icosahedron');
  for (let p = 0; p < 5; p++) assert.equal(s.paintOf.filter((x) => x === p).length, 4);
  s.verts.forEach((_v, i) => {
    const round = s.faces.map((f, j) => [f, j]).filter(([f]) => f.includes(i)).map(([, j]) => s.paintOf[j]);
    assert.deepEqual(sorted(round), [0, 1, 2, 3, 4]);
  });
  // the four faces of one paint are the corners of a regular tetrahedron: their middles are at one angle to each other
  for (let p = 0; p < 5; p++) {
    const c = s.centres.filter((_c, j) => s.paintOf[j] === p).map(unit);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(Math.abs(dot(c[i], c[j]) + 1 / 3) < 1e-9);
  }
  // the fifth-turn at the first corner takes paint 1 to 2, 2 to 3, ... 5 to 1
  const pole = s.poles.find((q) => q.order === 5 && dot(q.d, unit([0, 1, (1 + Math.sqrt(5)) / 2])) > 0.999999);
  assert.deepEqual(s.shuffles[pole.turn], [1, 2, 3, 4, 0]);
});

test('the paints are shuffled faithfully: 6 of 6, 24 of 24, and the 60 even ones of 120', () => {
  for (const [name, n, count, evenOnly] of [['prism', 3, 6, false], ['octahedron', 4, 24, false], ['icosahedron', 5, 60, true]]) {
    const s = getSolid(name), seen = new Set(s.shuffles.map((p) => P.rank(p)));
    assert.equal(seen.size, count, name + ': each turn shuffles the paints its own way');
    assert.equal(count, evenOnly ? P.factorial(n) / 2 : P.factorial(n));
    if (evenOnly) assert.ok(s.shuffles.every((p) => P.sign(p) === 1), 'never an odd shuffle');
    // one turn after another shuffles as one shuffle after another
    for (let i = 0; i < s.G.n; i++) for (let j = 0; j < s.G.n; j++) assert.ok(P.equal(s.shuffles[prod(s.G, i, j)], P.compose(s.shuffles[i], s.shuffles[j])));
  }
  // on the icosahedron: a half-turn makes two swaps, a third-turn turns three, a fifth-turn turns five
  const ico = getSolid('icosahedron');
  for (const k of ico.kinds) for (const g of k.elems) assert.equal(P.kindOf(ico.shuffles[g]), { 2: 'two swaps', 3: 'a turn of three', 5: 'a turn of five' }[k.m]);
});

// every family made of whole kinds of turn (with the identity) that is closed under "one after another"
function layers(s) {
  const out = [], K = s.kinds.length;
  for (let mask = 0; mask < (1 << K); mask++) {
    const fam = [0];
    s.kinds.forEach((k, i) => { if (mask >> i & 1) fam.push(...k.elems); });
    if (isClosed(s.G, fam)) out.push(sorted(fam));
  }
  return out;
}

test('closed families of whole kinds: the prism has one in between, the octahedron two, the icosahedron none', () => {
  assert.deepEqual(sizes(layers(getSolid('prism'))), [1, 3, 6]);
  assert.deepEqual(sizes(layers(getSolid('octahedron'))), [1, 4, 12, 24]);
  assert.deepEqual(sizes(layers(getSolid('icosahedron'))), [1, 60]);
  // and such a family is the same from every side
  for (const name of ['prism', 'octahedron', 'icosahedron']) { const s = getSolid(name); for (const f of layers(s)) assert.ok(isNormalIn(s.G, f, everything(s.G))); }
});

test('the count alone rules the icosahedron out: no sum of 1 with some of 15, 20, 12, 12 divides 60 but 1 and 60', () => {
  const kinds = [15, 20, 12, 12], sums = new Set();
  for (let mask = 0; mask < 16; mask++) sums.add(1 + kinds.reduce((t, k, i) => t + (mask >> i & 1 ? k : 0), 0));
  assert.deepEqual(sorted([...sums]).filter((x) => 60 % x === 0), [1, 60]);
  assert.deepEqual(sorted([...sums]), [1, 13, 16, 21, 25, 28, 33, 36, 40, 45, 48, 60]);
});

test('peeling: 6 > 3 > 1, 24 > 12 > 4 > 2 > 1, and nothing off 60', () => {
  const chain = (name) => { const s = getSolid(name), c = primeChain(s.G, everything(s.G), [0]); return c && sizes(c); };
  assert.deepEqual(chain('prism'), [6, 3, 1]);
  assert.deepEqual(chain('octahedron'), [24, 12, 4, 2, 1]);
  assert.equal(chain('icosahedron'), null);
  const ico = getSolid('icosahedron'), oct = getSolid('octahedron'), pr = getSolid('prism');
  assert.equal(derived(ico.G, everything(ico.G)).length, 60, 'every turn of the icosahedron is made of turns a b a^-1 b^-1');
  assert.deepEqual([derived(oct.G, everything(oct.G)).length, derived(oct.G, derived(oct.G, everything(oct.G))).length], [12, 4]);
  assert.equal(derived(pr.G, everything(pr.G)).length, 3);
  assert.ok(!isAbelian(ico.G, everything(ico.G)));
  // every family of the octahedron's chain is the same from every side of the one before
  const c = primeChain(oct.G, everything(oct.G), [0]);
  for (let i = 1; i < c.length; i++) assert.ok(isNormalIn(oct.G, c[i], c[i - 1]));
});

test('on the icosahedron any one kind of turn grows into all 60, and a witness is at hand each time', () => {
  const s = getSolid('icosahedron');
  for (const k of s.kinds) {
    assert.equal(closure(s.G, k.elems).length, 60);
    const pair = unclosedPair(s.G, [0].concat(k.elems));
    assert.ok(pair, 'the kind alone is not closed');
    assert.ok(!k.elems.includes(prod(s.G, pair[0], pair[1])));
  }
  // two half-turns whose axes are 36 degrees apart make a fifth-turn
  const half = s.kinds[0].elems, fifth = s.kinds.find((k) => k.frac === '1/5').elems;
  assert.ok(half.some((a) => half.some((b) => fifth.includes(prod(s.G, a, b)))));
});

test('the octahedron: the three half-turns about its corners, with the identity, are a layer (222)', () => {
  const s = getSolid('octahedron'), v4 = [0].concat(s.kinds[0].elems);
  assert.ok(isClosed(s.G, v4) && isNormalIn(s.G, v4, everything(s.G)) && isAbelian(s.G, v4));
  assert.deepEqual(sizes(primeChain(s.G, everything(s.G), sorted(v4))), [24, 12, 4]);
  assert.deepEqual(sizes(classes(s.G)).sort((a, b) => a - b), [1, 3, 6, 6, 8]);
  // each of them makes two swaps of the four paints, and the 12 of the middle family are the even shuffles
  for (const g of s.kinds[0].elems) assert.equal(P.kindOf(s.shuffles[g]), 'two swaps');
  const twelve = primeChain(s.G, everything(s.G), [0])[1];
  assert.ok(twelve.every((g) => P.sign(s.shuffles[g]) === 1));
});
