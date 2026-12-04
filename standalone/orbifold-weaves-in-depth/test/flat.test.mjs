// test/flat.test.mjs — lib/flat.mjs: the flat fabrics, their groups and sides, rule R, the local rules, the pictures.
//   node --test test/flat.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FABRICS, studyFabric, fabricScene, stripsSvg, LAYER_TABLE, layerGroupsOf, lineThrough, arrangementOf, ruleR, defectsAlong,
  signOf, rotation, reflection, parityOf, mostThrough, dirOf,
} from '../lib/flat.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const RESULTS = path.join(HERE, '..', 'research', 'sidedness-flat', 'results.json');
const FIG = path.join(HERE, '..', 'figures');

// research/sidedness-flat/results.json (weaves.py, exact rational arithmetic in Python), copied here so that the test
// stands without it: [G, ker eps, layer group No., symbol, symmetries mod period, keep sides, turn over,
// eps = det kappa (agree, of), chiral, alternation defects, neighbouring pairs]
const EXPECT = {
  plain: ['*442', '4*2', 62, 'p4/nbm', 32, 16, 16, 128, 128, false, 0, 8],
  twill22: ['22*', '22x', 43, 'pbaa', 32, 16, 16, 64, 128, false, 16, 32],
  twill31: ['*2222', '2222', 19, 'p222', 16, 8, 8, 64, 64, true, 16, 32],
  satin5: ['442', '2222', 50, 'p-4', 20, 10, 10, 40, 80, false, 30, 50],
  basket: ['*442', '4*2', 62, 'p4/nbm', 32, 16, 16, 64, 128, false, 16, 32],
  kagome: ['*632', '632', 76, 'p622', 12, 6, 6, 48, 48, true, 0, 6],
  rectPlain: ['*2222', '2*22', 48, 'cmme', 16, 8, 8, 64, 64, false, 0, 8],
  rhombPlain: ['2*22', '22x', 39, 'pban', 16, 8, 8, 64, 64, false, 0, 8],
  twill21: ['2*22', '2222', 22, 'c222', 12, 6, 6, 24, 48, true, 6, 18],
  twill32: ['2*22', '2222', 22, 'c222', 20, 10, 10, 40, 80, true, 30, 50],
  twill33: ['2*22', '22x', 39, 'pban', 48, 24, 24, 192, 192, false, 48, 72],
};
const STUDY = Object.fromEntries(Object.keys(FABRICS).map((k) => [k, studyFabric(k)]));

test('eleven fabrics: G, ker eps, layer group, symmetry counts and alternation as weaves.py has them', () => {
  assert.deepEqual(Object.keys(FABRICS).sort(), Object.keys(EXPECT).sort());
  for (const [key, e] of Object.entries(EXPECT)) {
    const s = STUDY[key];
    const got = [s.group.orbifold, s.kernel.orbifold, s.layer && s.layer.number, s.layer && s.layer.symbol, s.symmetriesModPeriod, s.sideKeeping, s.sideTurning, s.epsEqualsDetKappa.agree, s.epsEqualsDetKappa.of, s.chiral, s.alternation.bad, s.alternation.pairs];
    assert.deepEqual(got, e, key);
  }
});

test('every feature class (kind, where, eps, det kappa) as in research/sidedness-flat/results.json', (t) => {
  if (!fs.existsSync(RESULTS)) { t.skip('research/sidedness-flat/results.json is not here'); return; }
  const PY = JSON.parse(fs.readFileSync(RESULTS, 'utf8'));
  const norm = (w) => w.replace(/ \((warp|weft|60 deg|0 deg|120 deg)\)/, '').replace(/the (warp|weft|60 deg|0 deg|120 deg) strands/, 'the strands');
  const PYTITLE = {
    plain: 'Plain weave (over one, under one)', twill22: '2/2 twill', twill31: '3/1 twill', satin5: '5-end satin (5, 2)', basket: 'Basket weave (2 over 2 in pairs)',
    kagome: 'Triaxial (kagome) weave', rectPlain: 'Plain weave on a rectangular grid', rhombPlain: 'Plain weave on a rhombic grid', twill21: '2/1 twill', twill32: '3/2 twill', twill33: '3/3 twill',
  };
  assert.equal(PY.length, 11);
  for (const key of Object.keys(FABRICS)) {
    const P = PY.find((r) => r.title === PYTITLE[key]);
    assert.ok(P, 'no row for ' + key);
    assert.equal(P.plane_group.orbifold, STUDY[key].group.orbifold, key);
    const J = STUDY[key];
    assert.equal(J.shadowSymmetriesModPeriod, P.shadow_symmetries_mod_period, key);
    assert.equal(J.candidatesTested, P.candidates_tested, key);
    const fj = J.features.map((f) => [f.kind === 'centre' ? 'centre of order ' + f.order : f.kind === 'glide' ? 'glide axis (no mirror on it)' : f.kind, f.kind === 'centre' ? f.where : norm(f.where), f.eps, f.detKappa, f.perCell || ''].join(' | ')).sort();
    const fp = P.features.map((f) => [f.kind, f.kind.startsWith('centre') ? f.where : norm(f.where), f.eps, f.det_kappa, f.per_cell || ''].join(' | ')).sort();
    assert.deepEqual(fj, fp, key);
  }
});

test('alternating fabrics: no defects, and eps = det * kappa on every element of G', () => {
  const alternating = Object.keys(FABRICS).filter((k) => STUDY[k].alternation.alternating);
  assert.deepEqual(alternating.sort(), ['kagome', 'plain', 'rectPlain', 'rhombPlain']);
  for (const k of alternating) assert.equal(STUDY[k].epsEqualsDetKappa.agree, STUDY[k].epsEqualsDetKappa.of, k);
});

test('the local rules, as the eleven fabrics bear them out', () => {
  const seen = new Map();
  for (const s of Object.values(STUDY)) for (const f of s.features) {
    if (f.kind !== 'centre' && f.kind !== 'mirror') continue;
    const k = `${f.kind}${f.order ? ' ' + f.order : ''}, ${f.where}`;
    if (!seen.has(k)) seen.set(k, new Set());
    seen.get(k).add(f.eps);
  }
  const signs = (k) => [...(seen.get(k) || [])].sort();
  assert.deepEqual(signs('centre 2, at a crossing'), [1]);                           // forced +1
  assert.deepEqual(signs('centre 4, at a crossing'), [-1]);                          // forced -1 (4 bar)
  assert.deepEqual(signs('mirror, along a strand'), [1]);                            // forced +1
  for (const [k, v] of seen) if (k.startsWith('mirror') && k.endsWith('through crossings')) assert.deepEqual([...v], [-1], k);   // forced -1
  assert.deepEqual(signs('centre 2, on one strand, between two crossings'), [-1, 1]); // free
  assert.deepEqual(signs('mirror, parallel to the strands, between two of them, through no crossing'), [-1, 1]); // free
  assert.deepEqual(signs('centre 4, inside a face'), [-1, 1]);                       // free
});

test('LAYER_TABLE: 63 layer groups, 17 one-sided, one key with two groups', () => {
  assert.equal(LAYER_TABLE.length, 63);
  assert.equal(new Set(LAYER_TABLE.map((r) => r[3])).size, 63);
  assert.ok(LAYER_TABLE.every((r) => r[3] >= 1 && r[3] <= 80));
  const one = LAYER_TABLE.filter((r) => r[2] === 1);
  assert.equal(one.length, 17);
  assert.ok(one.every((r) => r[0] === r[1]));
  assert.equal(new Set(one.map((r) => r[0])).size, 17);
  const keys = new Map();
  for (const r of LAYER_TABLE) { const k = r.slice(0, 3).join('|'); keys.set(k, (keys.get(k) || 0) + 1); }
  assert.equal(keys.size, 62);
  assert.deepEqual([...keys].filter(([, n]) => n > 1).map(([k]) => k), ['**|**|0']);
  assert.deepEqual(layerGroupsOf('**', '**', false).map((g) => g.number).sort((a, b) => a - b), [28, 31]);
});

test('LAYER_TABLE is research/sidedness-flat/dictionary.json: every one of the 91 characters lands on its layer group', (t) => {
  const DICT = path.join(HERE, '..', 'research', 'sidedness-flat', 'dictionary.json');
  if (!fs.existsSync(DICT)) { t.skip('research/sidedness-flat/dictionary.json is not here'); return; }
  const D = JSON.parse(fs.readFileSync(DICT, 'utf8'));
  let characters = 0;
  const pairs = new Set();
  for (const g of D.groups) for (const c of g.characters) {
    characters++;
    const names = layerGroupsOf(g.orbifold, c.kernel.orbifold, c.trivial).map((x) => `${x.number} ${x.symbol}`);
    assert.ok(names.includes(`${c.layer} ${c.symbol}`), `${g.orbifold} over ${c.kernel.orbifold}: ${c.layer} ${c.symbol} not in ${names}`);
    pairs.add(`${c.layer} ${c.symbol}`);
  }
  assert.equal(characters, 91);
  assert.equal(pairs.size, 63);
  assert.deepEqual([...pairs].sort(), LAYER_TABLE.map((r) => `${r[3]} ${r[4]}`).sort());
});

// a finite arrangement round the origin, woven by rule R from a far base point
const BASE = [-997.3, 611.9];
const fam = (d, ks, step) => { const L = Math.hypot(d[0], d[1]), n = [-d[1] / L, d[0] / L]; return ks.map((k) => lineThrough([k * step * n[0], k * step * n[1]], d, { half: 10 })); };
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
const woven = (lines) => ruleR(lines, arrangementOf(lines, (p) => Math.hypot(p[0], p[1]) < 400), BASE, 1);
const apply = (g, x) => [g.R[0][0] * x[0] + g.R[0][1] * x[1] + g.t[0], g.R[1][0] * x[0] + g.R[1][1] * x[1] + g.t[1]];
const kappa = (lines, g, x) => (parityOf(lines, apply(g, x), BASE) === parityOf(lines, x, BASE) ? 1 : -1);
const within = (p) => Math.hypot(p[0], p[1]) < 300;

test('rule R on a square grid is the plain weave: alternating, the top strand set by the parity of i + j', () => {
  const lines = [...fam([0, 1], range(-3, 3), 50), ...fam([1, 0], range(-3, 3), 50)], xs = woven(lines);
  assert.equal(xs.length, 49);
  assert.deepEqual(defectsAlong(lines, xs), { bad: 0, pairs: 84 });
  const verticalOnTop = new Map();
  for (const x of xs) {
    const i = Math.round(x.p[0] / 50), j = Math.round(x.p[1] / 50), par = (((i + j) % 2) + 2) % 2, v = x.over < 7;
    if (!verticalOnTop.has(par)) verticalOnTop.set(par, v);
    assert.equal(verticalOnTop.get(par), v);
  }
  assert.notEqual(verticalOnTop.get(0), verticalOnTop.get(1));
});

test('local rules on woven arrangements: the computed sign, and eps = det * kappa', () => {
  const cases = [
    // [what, lines, g, eps, a probe point on no line]
    ['half turn about a point of one strand', [...fam([1, 0], range(-3, 3), 60), ...fam([0, 1], [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5], 60)], rotation([0, 0], 2), -1, [7.1, 19.3]],
    ['half turn about a crossing', [...fam([1, 0], range(-3, 3), 60), ...fam([Math.cos(1.117), Math.sin(1.117)], range(-3, 3), 60)], rotation([0, 0], 2), 1, [7.1, 19.3]],
    ['quarter turn about a crossing', [...fam([1, 0], range(-3, 3), 60), ...fam([0, 1], range(-3, 3), 60)], rotation([0, 0], 4), -1, [7.1, 19.3]],
    ['quarter turn about the middle of a face', [...fam([1, 0], [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5], 60), ...fam([0, 1], [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5], 60)], rotation([0, 0], 4), 1, [7.1, 19.3]],
    ['reflection in a strand', [...fam([0, 1], range(-3, 3), 60), ...fam([1, 0], [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5], 60)], reflection([0, 0], [0, 1]), 1, [17.3, 9.1]],
    ['reflection in a line through crossings', [...fam([1, 1], range(-3, 3), 60), ...fam([-1, 1], range(-3, 3), 60)], reflection([0, 0], [0, 1]), -1, [17.3, 9.1]],
    ['reflection in a line between strands', [...fam([0, 1], [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5], 60), ...fam([1, 0], range(-3, 3), 60)], reflection([0, 0], [0, 1]), -1, [17.3, 9.1]],
  ];
  for (const [what, lines, g, eps, probe] of cases) {
    const xs = woven(lines), s = signOf(lines, xs, g, { within });
    assert.equal(s.notCrossing, 0, what);
    assert.ok(s.checked >= 20, what);
    assert.equal(s.s, eps, what);
    assert.equal(g.det * kappa(lines, g, probe), eps, what + ': det * kappa');
    assert.equal(defectsAlong(lines, xs.filter((x) => within(x.p))).bad, 0, what);
  }
});

test('a triple point: opposite sectors differ; its two openings are opposite cycles, all three crossings changed', () => {
  const dirs = [0, 60, 120].map((a) => [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]);
  const at = (shift) => dirs.map((d, k) => { const n = [-d[1], d[0]], s = k === 2 ? shift : 0; return lineThrough([s * n[0], s * n[1]], d, { half: 6 }); });
  const T = at(0);
  assert.equal(mostThrough(T, arrangementOf(T)), 3);
  const sectors = range(0, 5).map((k) => parityOf(T, [30 * Math.cos(Math.PI / 6 + (k * Math.PI) / 3), 30 * Math.sin(Math.PI / 6 + (k * Math.PI) / 3)], BASE));
  for (let k = 0; k < 3; k++) assert.notEqual(sectors[k], sectors[k + 3]);
  const tops = (shift) => { const L = at(shift), xs = ruleR(L, arrangementOf(L), BASE, 1); return new Map(xs.map((x) => [`${x.i}-${x.j}`, x.over])); };
  const cyc = (t) => { const b = (u, v) => t.get(u < v ? `${u}-${v}` : `${v}-${u}`) === u; return b(0, 1) && b(1, 2) && b(2, 0) ? 1 : b(1, 0) && b(2, 1) && b(0, 2) ? -1 : 0; };
  for (const delta of [5, 40, 60]) {
    const a = tops(delta), b = tops(-delta);
    assert.equal([...a.keys()].filter((k) => a.get(k) !== b.get(k)).length, 3);
    assert.notEqual(cyc(a), 0);
    assert.equal(cyc(a), -cyc(b));
  }
});

test('the fabrics as drawn: every mark agrees with the group on the drawn crossings; no patch reaches a third strip', () => {
  const sq = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
  const CFG = {
    plain: { scale: 75, half: 18.75, centre: [1.5, 1.5], region: sq(0.5, 0.5, 2.5, 2.5) },
    basket: { scale: 45, half: 11.25, centre: [2, 2], region: sq(0, 0, 4, 4) },
    twill22: { scale: 45, half: 11.25, centre: [2, 2], region: sq(0, 0, 4, 4) },
    twill31: { scale: 45, half: 11.25, centre: [2, 2], region: sq(0, 0, 4, 4) },
    satin5: { scale: 45, half: 11.25, centre: [2.5, 2.5], region: sq(0, 0, 5, 5) },
    kagome: { scale: 100, half: 9.375, centre: [0, 0], region: [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]] },
  };
  for (const [key, cfg] of Object.entries(CFG)) {
    const sc = fabricScene(key, cfg), marks = [...sc.marks.centres, ...sc.marks.mirrors];
    assert.ok(sc.marks.centres.length > 0, key);
    for (const m of marks) { assert.equal(m.check.s, m.eps, key); assert.equal(m.check.notCrossing, 0, key); assert.ok(m.check.checked >= 12, key); }
    const { svg, stats } = stripsSvg(sc, { veilIn: 0.55, casing: 0, markLine: 1.4, label: key });
    assert.equal(stats.conflicts.length, 0, key);
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 360 360" role="img" aria-label="[^"]+">/);
    assert.doesNotMatch(svg.split('\n')[0], /\s(width|height)=/);
    assert.doesNotMatch(svg, /\d\.\d{3,}/, key + ': a coordinate with more than 2 decimals');
  }
  assert.equal(fabricScene('kagome', CFG.kagome).marks.mirrors.length > 0, true);
  assert.equal(fabricScene('satin5', CFG.satin5).marks.mirrors.length, 0);           // 442: no mirrors
});

test('the written panels (if tools/fig-flat.mjs has run): facts agree with the SVGs', (t) => {
  const names = ['flat-plain', 'flat-basket', 'flat-twill22', 'flat-twill31', 'flat-satin5', 'flat-kagome', 'rule-checkerboard', ...range(1, 6).map((k) => 'rule-local-' + k)];
  if (!names.every((n) => fs.existsSync(path.join(FIG, n + '.json')))) { t.skip('run node tools/fig-flat.mjs first'); return; }
  for (const n of names) {
    const svg = fs.readFileSync(path.join(FIG, n + '.svg'), 'utf8'), j = JSON.parse(fs.readFileSync(path.join(FIG, n + '.json'), 'utf8'));
    assert.equal(j.bytes, Buffer.byteLength(svg), n);
    assert.ok(j.bytes <= 110 * 1024, n);
    assert.equal(j.unresolved, 0, n);
    assert.equal(j.leftAsPile, 0, n);
    assert.match(svg, /viewBox="0 0 360 360" role="img" aria-label="[^"\\]+"/, n);
    assert.doesNotMatch(svg, /\\\(/, n);
    if (n.startsWith('flat-')) {
      assert.equal(j.marks.agreeWithGroup, j.marks.all, n);
      assert.ok(j.layerGroup && j.layerGroup.number, n);
    }
  }
});

test('dirOf points along the line, with the normal on its left', () => {
  const l = lineThrough([3, 4], [2, 1]), d = dirOf(l);
  assert.ok(Math.abs(d[0] * 1 - d[1] * 2) < 1e-12 && d[0] > 0);
  assert.ok(d[0] * l.n[1] - d[1] * l.n[0] > 0);
});
