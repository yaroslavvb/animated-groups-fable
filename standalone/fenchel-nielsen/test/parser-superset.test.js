// parser-superset.test.js — exhaustive verification of src/signature.js strict-superset parser,
// exact rational classifier, canonical display/URL formatters, and describe() across:
//   - all 103 famous orbifolds in docs/data/famous-orbifolds.json (both sig and ascii)
//   - all 114 presets across all 19 standalone/ + 8 docs/ sibling tools
//   - all multi-digit & separator traps, Unicode aliases, Contract A compatibility, and syntax rejections.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  COLORS, LETTERS, MAX_ORDER, MAX_CONES, MAX_FEATURES, MAX_CORNERS,
  FRIEZES, WALLPAPERS, WALLPAPER_INFO, FRIEZE_INFO,
  friezeOf, wallpaperOf, costOf, chiOf, deficitOf,
  classifySignature, parseSignature, orderText, sigTextOf, sigTokenOf,
} from '../src/signature.js';
import { describe } from '../src/describe.js';
import { SOURCE } from '../tools/build-famous.mjs';

const showcase = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));

/** All 114 distinct presets audited across all 19 standalone/ directories and 8 docs/ tools. */
const SIBLING_PRESETS_114 = [
  '3333', '2222', '2223', '2345', '22222', '33333', '222222', '234567', '23∞', '∞∞∞∞',
  'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '22f', 'of', '222f',
  '333*3', '333*i', '333x', '3322', '*532', '532', '*432', '432', '*332', '332',
  '3*2', '*225', '225', '2*5', '*55', '55', '5*', '5x', '*', 'x',
  '*632', '632', '*442', '442', '4*2', '*333', '333', '3*3', '*2222', '2*22',
  '22*', '22x', '**', '*x', 'xx', 'o', '*732', '732', '*642', '4*3',
  '*3333', '*2223', '*22222', '23x', '*3*', '***', 'o2', 'xxx', '1', '333*2x',
  '33*2', '32*54', '2*3', '∗226', '∗237', '∗238', '∗245', '∗334', '∗23∞', '∗33∞',
  '∗∞∞∞', '*23(12)', '*2 3 12', '*2 3 24', '4444', '2233', '237', 'o3', '33*', '23**',
  '22*22', 'fff', '22223', '*2345', '*222222', '2*32', '2*33', '3*22', '2*222', '23*',
  '23*2', '23*22', 'o22', '222x', '*22*22', '(12)222', '4322', '12 3 2 2', '642', '3*4',
  '*444', '433', '552', '*22',
];

const fmtFrac = ([n, d]) => (d === 1 ? String(n) : `${n}/${d}`);

test('constants match Contract A and preserve backward-compatible prefix', () => {
  assert.equal(MAX_ORDER, 99);
  assert.equal(MAX_FEATURES, 24);
  assert.equal(MAX_CONES, 24);
  assert.equal(MAX_CORNERS, 16);
  assert.equal(LETTERS.length, 26);
  assert.equal(LETTERS.slice(0, 8), 'PQRSTUVW');
  assert.equal(new Set(LETTERS).size, 26);
  assert.equal(COLORS.length, 16);
  assert.deepEqual(COLORS.slice(0, 8), ['#0072B2', '#D55E00', '#009E73', '#882E72', '#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F']);
  assert.equal(new Set(COLORS).size, 16);
  for (const c of COLORS) assert.match(c, /^#[0-9A-Fa-f]{6}$/);
  assert.equal(Object.keys(FRIEZES).length, 7);
  assert.equal(WALLPAPERS.length, 17);
  assert.equal(Object.keys(WALLPAPER_INFO).length, 17);
  assert.equal(Object.keys(FRIEZE_INFO).length, 7);
});

test('Contract A backward compatibility: existing orientable hyperbolic & 2222 return exact legacy key sets', () => {
  assert.deepEqual(parseSignature('3333'), { orders: [3, 3, 3, 3], handles: 0, mirrors: [] });
  assert.deepEqual(parseSignature('2 2 2 2'), { orders: [2, 2, 2, 2], handles: 0, mirrors: [] });
  assert.deepEqual(parseSignature('o33'), { orders: [3, 3], handles: 1, mirrors: [] });
  assert.deepEqual(parseSignature('oo'), { orders: [], handles: 2, mirrors: [] });
  assert.deepEqual(parseSignature('2o2 O'), { orders: [2, 2], handles: 2, mirrors: [] });
  assert.deepEqual(parseSignature('22*∞'), { orders: [2, 2], handles: 0, mirrors: [[Infinity]] });
  assert.deepEqual(parseSignature('22*i'), { orders: [2, 2], handles: 0, mirrors: [[Infinity]] });
  assert.deepEqual(parseSignature('o ∗ ∞'), { orders: [], handles: 1, mirrors: [[Infinity]] });
  assert.deepEqual(parseSignature('33*2I'), { orders: [3, 3], handles: 0, mirrors: [[2, Infinity]] });
  assert.deepEqual(parseSignature('i3*i*'), { orders: [Infinity, 3], handles: 0, mirrors: [[Infinity], []] });
  assert.deepEqual(parseSignature('22f'), { orders: [2, 2], handles: 0, mirrors: [], funnels: 1 });
  assert.deepEqual(parseSignature('fff'), { orders: [], handles: 0, mirrors: [], funnels: 3 });
  assert.deepEqual(parseSignature('o F'), { orders: [], handles: 1, mirrors: [], funnels: 1 });
  assert.deepEqual(parseSignature('2f3f'), { orders: [2, 3], handles: 0, mirrors: [], funnels: 2 });
  assert.deepEqual(parseSignature('2f*23'), { orders: [2], handles: 0, mirrors: [[2, 3]], funnels: 1 });
  assert.deepEqual(parseSignature('2if'), { orders: [2, Infinity], handles: 0, mirrors: [], funnels: 1 });
  assert.deepEqual(parseSignature('2 inf 3'), { orders: [2, Infinity, 3], handles: 0, mirrors: [] });
});

test('103/103 famous orbifolds parse via BOTH sig and ascii, classify with exact chi & dimT, round-trip, and describe()', () => {
  assert.equal(showcase.entries.length, 103);
  for (const e of showcase.entries) {
    const expectedKind = e.kind === 'bad' ? 'B' : e.kind.startsWith('H_') ? 'H' : e.kind.startsWith('E_') ? 'E' : 'S';
    const rAscii = parseSignature(e.ascii);
    const rSig = parseSignature(e.sig);
    assert.ok(rAscii.orders, `${e.id} ascii (${e.ascii}): ${rAscii.error}`);
    assert.ok(rSig.orders, `${e.id} sig (${e.sig}): ${rSig.error}`);
    assert.deepEqual(rSig, rAscii, `${e.id}: sig and ascii parse identically`);

    const cl = classifySignature(rAscii);
    assert.equal(cl.kind, expectedKind, `${e.id}: kind`);
    assert.equal(cl.dimT, e.dimT, `${e.id}: dimT`);
    assert.equal(fmtFrac(cl.chi), e.chi.text, `${e.id}: exact chi`);
    assert.deepEqual(chiOf(rAscii), cl.chi, `${e.id}: chiOf`);
    assert.deepEqual(deficitOf(rAscii), [-cl.chi[0] || 0, cl.chi[1]], `${e.id}: deficitOf`);
    const [cn, cd] = costOf(rAscii);
    assert.equal(cn + cl.chi[0] * (cd / cl.chi[1]), 2 * cd, `${e.id}: cost + chi === 2`);

    // Canonical display text & Spacesheep-safe URL token round-trips
    const txt = sigTextOf(rAscii);
    const tok = sigTokenOf(rAscii);
    assert.match(tok, /^[A-Za-z0-9_.*]+$/, `${e.id}: URL token Spacesheep-safe (${tok})`);
    assert.deepEqual(parseSignature(txt), rAscii, `${e.id}: sigTextOf round-trip (${txt})`);
    assert.deepEqual(parseSignature(tok), rAscii, `${e.id}: sigTokenOf round-trip (${tok})`);

    // Valid describe() output
    const d = describe(rAscii);
    assert.ok(d.name && d.geometry && d.parting, `${e.id}: describe non-empty`);
  }
});

test('114/114 presets across all 19 standalone/ + 8 docs/ sibling tools parse, classify, and round-trip cleanly', () => {
  assert.equal(SIBLING_PRESETS_114.length, 114);
  for (const raw of SIBLING_PRESETS_114) {
    const r = parseSignature(raw);
    assert.ok(r.orders, `sibling preset ${JSON.stringify(raw)}: ${r.error}`);
    const cl = classifySignature(r);
    assert.ok(['H', 'E', 'S'].includes(cl.kind), `sibling preset ${raw} should be geometric (got ${cl.kind})`);
    const tok = sigTokenOf(r);
    assert.match(tok, /^[A-Za-z0-9_.*]+$/, `sibling preset ${raw} safe token ${tok}`);
    assert.deepEqual(parseSignature(sigTextOf(r)), r, `sibling preset ${raw} text round-trip`);
    assert.deepEqual(parseSignature(tok), r, `sibling preset ${raw} token round-trip`);
  }
});

test('multi-digit & separator traps and all 20 normalization equivalence groups', () => {
  // Specific multi-digit traps
  assert.deepEqual(parseSignature('2,3,24').orders, [2, 3, 24]);
  assert.deepEqual(parseSignature('2,3,30').orders, [2, 3, 30]);
  assert.equal(parseSignature('2,3,30').handles, 0, '30 MUST NOT turn 0 into a handle');
  assert.deepEqual(parseSignature('2,3,13').orders, [2, 3, 13]);
  assert.deepEqual(parseSignature('33 * 23'), { orders: [3, 3], handles: 0, mirrors: [[2, 3]] });
  assert.deepEqual(parseSignature('23(12)').orders, [2, 3, 12]);
  assert.deepEqual(parseSignature('(12)222').orders, [12, 2, 2, 2]);
  assert.deepEqual(parseSignature('*(10)(10)2').mirrors, [[10, 10, 2]]);
  assert.deepEqual(parseSignature('* 10 10 2').mirrors, [[10, 10, 2]]);
  assert.deepEqual(parseSignature('*,10,10,2').mirrors, [[10, 10, 2]]);
  assert.deepEqual(parseSignature('*2 3 12').mirrors, [[2, 3, 12]]);
  assert.deepEqual(parseSignature('12 3 2 2').orders, [12, 3, 2, 2]);
  assert.deepEqual(parseSignature('23 inf').orders, [2, 3, Infinity], 'space before inf stays compact on 23');
  assert.deepEqual(parseSignature('2,3,13 * 23'), { orders: [2, 3, 13], handles: 0, mirrors: [[2, 3]] });
  assert.deepEqual(parseSignature('23 * 2 3 12'), { orders: [2, 3], handles: 0, mirrors: [[2, 3, 12]] });

  // Single-order multi-digit URL tokens round-trip cleanly
  for (const s of ['o(12)', '3*(12)', '(12)', '*(12)', '(12)*', '(12)×', '*(12)|*|*', '(12)ff']) {
    const r = parseSignature(s);
    assert.ok(r.orders, `${s}: ${r.error}`);
    const tok = sigTokenOf(r);
    assert.match(tok, /^[A-Za-z0-9_.*]+$/, `${s} -> ${tok}`);
    assert.deepEqual(parseSignature(tok), r, `${s} token round-trip (${tok})`);
    assert.deepEqual(parseSignature(sigTextOf(r)), r, `${s} text round-trip`);
  }

  // All 20 normalization equivalence groups
  const groups = [
    [['○', 'o', 'O', '◦', '∘', '◯', '0'], 'o'],
    [['333*', '333∗', '333＊', '333⋆', '333✱', '333⁎'], '333*'],
    [['333x', '333X', '333×', '333✕', '333✖', 'x333'], '333×'],
    [['23∞', '23i', '23I', '23inf', '23infinity', '23(∞)', '23(inf)'], '23∞'],
    [['22f', '22F', '2 2 f'], '22f'],
    [['∗|∗|∗', '*|*|*', '* | * | *', '*_*_*'], '*|*|*'],
    [['2,3,13', '2 3 13', '23(13)', '2.3.13'], '23(13)'],
    [['2,3,30', '2 3 30', '23(30)', '2.3.30'], '23(30)'],
    [['2,3,24', '2 3 24', '23(24)', '2.3.24'], '23(24)'],
    [['*2 3 12', '*2,3,12', '*23(12)', '∗23(12)', '*2.3.12'], '*23(12)'],
    [['(12)222', '12 2 2 2', '12,2,2,2', '12.2.2.2'], '(12)222'],
    [['12 3 2 2', '(12)322', '12.3.2.2'], '(12)322'],
    [['*(10)(10)2', '* 10 10 2', '*,10,10,2', '*10.10.2'], '*(10)(10)2'],
    [['33 * 23', '33*23', '33∗23'], '33*23'],
    [['2 2 2 2', '2,2,2,2', '2;2;2;2', '2·2·2·2', '2.2.2.2', '2222'], '2222'],
    [['2o2 O', 'oo22', '22oo', '○2○2'], 'oo22'],
    [['3*o', 'o3*', 'o3∗'], 'o3*'],
    [['1', ' 1 '], '1'],
    [['22∞', '22i'], '22∞'],
  ];
  for (const [inputs, wantText] of groups) {
    for (const inp of inputs) {
      const r = parseSignature(inp);
      assert.ok(r.orders, `${inp}: ${r.error}`);
      assert.equal(sigTextOf(r), wantText, `${inp} -> ${wantText}`);
    }
  }
  // Frieze permutations map to identical frieze key
  for (const [inp, key] of [
    ['∞∞', 'ii'], ['ii', 'ii'], ['∞×', 'ix'], ['×∞', 'ix'], ['ix', 'ix'],
    ['∞*', 'i*'], ['i∗', 'i*'], ['*∞∞', '*ii'], ['∗ii', '*ii'],
    ['22∞', '22i'], ['2∞2', '22i'], ['22i', '22i'], ['2i2', '22i'], ['i22', '22i'],
    ['2*∞', '2*i'], ['2∗i', '2*i'], ['*22∞', '*22i'], ['∗2i2', '*22i'], ['*i22', '*22i'],
  ]) {
    assert.equal(friezeOf(inp), key, inp);
    const r = parseSignature(inp);
    assert.equal(r.kind, 'E', inp);
    assert.equal(r.frieze, key, inp);
  }
  for (const nonFrieze of ['22*∞', '23∞', '2∞∞', '∞∞∞', '2222', '22*', '*2222', '**', 'o', '3*∞', '*23∞', '∞*∞', '2*∞∞', '22∞∞', '*222∞', 'x', '2x', '', '∞', '1']) {
    assert.equal(friezeOf(nonFrieze), null, `not a frieze: ${nonFrieze}`);
  }

  // Dyck's theorem: o× kept as typed for display while exact rational cost counts 2H + X = 3 (same chi & dimT as ×××)
  const ox = parseSignature('o×'), xxx = parseSignature('×××');
  assert.deepEqual(ox, { orders: [], handles: 1, mirrors: [], cross: 1 });
  assert.equal(sigTextOf(ox), 'o×');
  assert.equal(sigTokenOf(ox), 'ox');
  assert.deepEqual(classifySignature(ox).chi, classifySignature(xxx).chi);
  assert.equal(classifySignature(ox).dimT, classifySignature(xxx).dimT);
  assert.equal(classifySignature(ox).subtype, 'cross');
});

test('all spherical axial families up to n = 99 and all 17 wallpapers classify accurately', () => {
  for (const n of [2, 3, 5, 12, 30, 99]) {
    const t = orderText(n);
    const checks = [
      [`${t}${t}`, 'nn', n],
      [`*${t}${t}`, '*nn', 2 * n],
      [`${t}*`, 'n*', 2 * n],
      [`${t}×`, 'nx', 2 * n],
      [`22${t}`, '22n', 2 * n],
      [`*22${t}`, '*22n', 4 * n],
      [`2*${t}`, '2*n', 4 * n],
    ];
    for (const [txt, fam, ord] of checks) {
      const r = parseSignature(txt);
      assert.ok(r.orders, `${txt}: ${r.error}`);
      const cl = classifySignature(r);
      assert.equal(cl.kind, 'S', txt);
      assert.equal(cl.subtype, 'axial', txt);
      assert.equal(cl.family, fam, txt);
      assert.equal(cl.n, n, txt);
      assert.equal(cl.groupOrder, ord, txt);
      assert.equal(cl.dimT, 0, txt);
    }
  }
  // Trivial 1
  const s1 = parseSignature('1');
  assert.deepEqual(s1, { orders: [], handles: 0, mirrors: [], kind: 'S', trivial: true });
  assert.equal(classifySignature(s1).groupOrder, 1);

  // All 17 wallpapers (including permuted orders like 236, 244, *236)
  for (const wp of WALLPAPERS) {
    const r = parseSignature(wp);
    assert.ok(r.orders, `${wp}: ${r.error}`);
    const cl = classifySignature(r);
    assert.equal(cl.kind, 'E', wp);
    assert.equal(cl.key, wp, wp);
    assert.equal(wallpaperOf(r), wp, wp);
    assert.deepEqual(cl.chi, [0, 1], wp);
  }
  assert.equal(classifySignature(parseSignature('236')).key, '632');
  assert.equal(classifySignature(parseSignature('*236')).key, '*632');
  assert.equal(classifySignature(parseSignature('244')).key, '442');
});

test('all Thurston bad orbifolds and sub-$2 cusped orbifolds classify as kind B with valid nearest tries', () => {
  const badCases = [
    ['3', 'cone', '4/3'],
    ['5', 'cone', '6/5'],
    ['(13)', 'cone', '14/13'],
    ['23', 'cones', '5/6'],
    ['25', 'cones', '7/10'],
    ['2,13', 'cones', '15/26'],
    ['*3', 'corner', '2/3'],
    ['*5', 'corner', '3/5'],
    ['*23', 'corners', '5/12'],
    ['*25', 'corners', '7/20'],
    ['∞', 'cusp', '1'],
    ['2∞', 'cusp', '1/2'],
    ['3∞', 'cusp', '1/3'],
    ['*∞', 'cusp', '1/2'],
    ['*2∞', 'cusp', '1/4'],
  ];
  for (const [txt, contractType, chiStr] of badCases) {
    const r = parseSignature(txt);
    assert.ok(r.orders, `${txt}: ${r.error}`);
    assert.equal(r.kind, 'B', txt);
    assert.equal(r.bad.type, contractType, txt);
    const cl = classifySignature(r);
    assert.equal(cl.kind, 'B', txt);
    assert.equal(cl.subtype, 'bad', txt);
    assert.equal(fmtFrac(cl.chi), chiStr, txt);
    assert.ok(cl.tries.length >= 2, `${txt}: has nearest valid tries`);
    for (const tr of cl.tries) {
      const rt = parseSignature(tr);
      assert.ok(rt.orders && rt.kind !== 'B', `${txt} try ${tr} must be valid geometric`);
    }
  }
});

test('hyperbolic subtypes, half-funnels, elementary cylinders, lifted limits, and BigInt overflow safety', () => {
  assert.equal(classifySignature(parseSignature('3333')).subtype, 'standard');
  assert.equal(classifySignature(parseSignature('23x')).subtype, 'cross');
  assert.equal(classifySignature(parseSignature('*237')).subtype, 'poly');
  assert.equal(classifySignature(parseSignature('2*32')).subtype, 'cone-crown');
  assert.equal(classifySignature(parseSignature('*3*')).subtype, 'two-border');
  assert.equal(classifySignature(parseSignature('*22*22')).subtype, 'two-border');
  assert.equal(classifySignature(parseSignature('f*2')).subtype, 'two-border');
  assert.equal(classifySignature(parseSignature('*|*|*')).subtype, 'half-funnel');
  assert.equal(classifySignature(parseSignature('*2|*|*')).subtype, 'half-funnel');
  assert.equal(classifySignature(parseSignature('*2|*|*')).dimT, 4);
  assert.equal(classifySignature(parseSignature('*|*|*|*')).dimT, 5);
  assert.equal(classifySignature(parseSignature('ff')).subtype, 'cylinder');
  assert.equal(classifySignature(parseSignature('ff')).elementary, 'ff');
  assert.equal(classifySignature(parseSignature('f*')).elementary, 'f*');
  assert.equal(classifySignature(parseSignature('fx')).elementary, 'fx');

  // Lifted limits: up to 24 features, up to 16 corners, up to order 99
  assert.ok(parseSignature('o'.repeat(12)).orders, '12 handles = 24 features');
  assert.ok(parseSignature('2'.repeat(24)).orders, '24 cones = 24 features');
  assert.ok(parseSignature('*' + '2'.repeat(16)).orders, '16 corners');
  assert.ok(parseSignature('2,3,99').orders, 'order 99');

  // BigInt exact comparison even with 24 large prime orders (LCM far exceeds Number.MAX_SAFE_INTEGER)
  const primes24 = '2,3,5,7,11,13,17,19,23,29,31,37,41,43,47,53,59,61,67,71,73,79,83,89';
  const rp = parseSignature(primes24);
  assert.equal(rp.orders.length, 24);
  assert.equal(classifySignature(rp).kind, 'H');
});

test('rejects invalid syntax, impossible 1-funnels, bad funnel placement, and over-limit inputs with clear messages', () => {
  const mustReject = [
    '',
    '   ',
    ',,,',
    'abc',
    '2y45',
    '23-45',
    '2345!',
    '(12',
    '12)',
    '()',
    '(1)',
    '(0)',
    '(100)',
    '((12))',
    '(o)',
    '23*f',
    '2313',
    '10',
    '2,3,1',
    '2,3,0',
    '2,3,100',
    'f',
    '2f',
    '3f',
    '∞f',
    '*|*',
    '*|',
    '|*',
    '*||*',
    '*|2',
    '*|*|* *|*|*',
    '23_45',
    'o'.repeat(13),
    '2'.repeat(25),
    '*' + '2'.repeat(17),
  ];
  for (const bad of mustReject) {
    const r = parseSignature(bad);
    assert.ok(r.error !== undefined && !r.orders, `expected rejection for ${JSON.stringify(bad)}, got ${JSON.stringify(r)}`);
  }
  // Specific error message contracts preserved from funnels.test.js
  assert.match(parseSignature('23*f').error, /before the first \*/);
  assert.match(parseSignature('f').error, /Three features at least/);
  assert.match(parseSignature('2f').error, /Three features at least/);
  assert.match(parseSignature('2313').error, /parentheses or commas/);
});
