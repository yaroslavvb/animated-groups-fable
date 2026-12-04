#!/usr/bin/env node
// tools/research-digests.mjs — the tables and facts of the work order "research-digests" (SPEC section 8).
//
//   node tools/research-digests.mjs     writes data/tables/{flat,local,characters,hidden,references}.html and
//                                       data/facts/{flat,characters,hidden}.json; prints every check that fails
//
// Everything is read from this study's research/ folder (copies of the research scripts and their outputs, see
// research/README.md), never from the staging folder, so the tables rest on files that travel with the page:
//   research/sidedness-flat/dictionary.json, results.json        (dictionary.py, weaves.py)
//   research/characters/table.json, flat_weaves.json              (make_tables.py, flat_weaves.py)
//   research/hidden-symmetry/data/runs.json                       (digest.mjs, from tables.sh and wide.sh)
//   research/hidden-symmetry/data/sweep-*.summary.txt, .mirror.txt (sweep.mjs, sweep-summary.mjs, sweep-mirror.mjs)
//   research/literature/references.bib
// The local rules (table local) and the sentences on what passes through the hidden centres are the statements of
// the digests results/sidedness-flat.md, results/characters.md and results/hidden-symmetry.md, written here as data.
// The tables are bare <table>s: build.mjs boxes them, keeps the first column in sight and makes a table of 9 columns
// or more wide. Orbifold symbols are text (∗ mirror, × crosscap, ∞ cusp, f funnel); Hermann–Mauguin symbols have
// italic letters, an overline for a rotoinversion and a subscript for a screw axis; TeX only where it helps.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STUDY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RS = path.join(STUDY, 'research');
const T_DIR = path.join(STUDY, 'data', 'tables'), F_DIR = path.join(STUDY, 'data', 'facts');
const readJSON = (rel) => JSON.parse(fs.readFileSync(path.join(RS, rel), 'utf8'));
const readText = (rel) => fs.readFileSync(path.join(RS, rel), 'utf8');
const checks = [];          // every comparison made: { what, ok, detail, cross }
const check = (what, ok, detail = '', cross = false) => { checks.push({ what, ok: !!ok, detail: String(detail), cross }); return !!ok; };
const xcheck = (what, ok, detail = '') => check(what, ok, detail, true);     // one research source against the other

// ---- formatting -------------------------------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const MINUS = '−';
/** an orbifold symbol as the page writes it: ∗ for a mirror, × for a crosscap, ∞ for a cusp (typed i) */
const orbText = (s) => String(s).replace(/\*/g, '∗').replace(/x/g, '×').replace(/i/g, '∞');
const orb = (s) => esc(orbText(s));
/** a Hermann–Mauguin symbol in spglib's spelling (p-4m2, p2_111, p4/nbm) as light HTML */
function hm(sym) {
  let out = '', letters = '', i = 0;
  const flush = () => { if (letters) { out += `<i>${letters}</i>`; letters = ''; } };
  while (i < sym.length) {
    const c = sym[i];
    if (/[a-z]/i.test(c)) { letters += c; i++; continue; }
    flush();
    if (c === '-' && /\d/.test(sym[i + 1] || '')) { out += `<span style="text-decoration:overline">${sym[i + 1]}</span>`; i += 2; continue; }
    if (/\d/.test(c) && sym[i + 1] === '_' && /\d/.test(sym[i + 2] || '')) { out += `${c}<sub>${sym[i + 2]}</sub>`; i += 3; continue; }
    out += esc(c); i++;
  }
  flush();
  return out;
}
/** a bracket and the formula inside it kept on one line (a line must not break between "(" and the formula) */
const nowrap = (html) => `<span style="white-space:nowrap">${html}</span>`;
const andList = (xs) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const tag = (s) => `<span class="tag ${s}">${s}</span>`;
const nf = (n) => Number(n).toLocaleString('en-US');
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

function tableHTML({ caption, head, rows }) {
  const th = head.map((h) => `<th scope="col"${h.n ? ' class="n"' : ''}>${h.html}</th>`).join('');
  return `<table>\n<caption>${caption}</caption>\n<thead><tr>${th}</tr></thead>\n<tbody>\n${rows.join('\n')}\n</tbody>\n</table>\n`;
}
const family = (n, html) => `<tr class="family"><th colspan="${n}" scope="colgroup">${html}</th></tr>`;
const td = (html, cls = '') => `<td${cls ? ` class="${cls}"` : ''}>${html}</td>`;
/** one line per two-sided layer group, kept on its line so the columns of a plane group's row stay aligned */
const stack = (lines, cls = '') => `<td${cls ? ` class="${cls}"` : ''} style="white-space:nowrap">${lines.join('<br>')}</td>`;
const weights = {};
const write = (dir, name, text) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), text); weights[`${path.basename(dir)}/${name}`] = Buffer.byteLength(text); };

// =================================================================================================================
// (a) flat: the 17 plane groups, their characters and layer groups
// =================================================================================================================
const dict = readJSON('sidedness-flat/dictionary.json');      // the 91 characters, one by one (dictionary.py)
const ctab = readJSON('characters/table.json');               // the 46 types, one per two-sided layer group (make_tables.py)
const fabrics = readJSON('sidedness-flat/results.json');       // 11 fabrics, symmetry computed from the crossings (weaves.py)
const fweaves = readJSON('characters/flat_weaves.json');      // the exact search for straight alternating weaves

const FABRIC_NAME = {
  'Plain weave (over one, under one)': 'plain weave', '2/2 twill': '2/2 twill', '3/1 twill': '3/1 twill',
  '5-end satin (5, 2)': '5-end satin', 'Basket weave (2 over 2 in pairs)': 'basket weave', 'Triaxial (kagome) weave': 'kagome weave',
  'Plain weave on a rectangular grid': 'plain weave, oblong grid', 'Plain weave on a rhombic grid': 'plain weave, rhombic grid',
  '2/1 twill': '2/1 twill', '3/2 twill': '3/2 twill', '3/3 twill': '3/3 twill',
};
check('flat: every fabric has a short name', fabrics.every((f) => FABRIC_NAME[f.title]), fabrics.map((f) => f.title).join(' | '));

const flatRows = [], flatGroups = [];
const layerOf = {};                                     // layer number -> { group, kind, kernel, alt, chars, symbol }
let nChars = 0, nNontrivial = 0, nTypes = 0;
const byStatus = { A: 0, B2: 0, B4: 0, N: 0 }, trivialBy = { A: 0, N: 0 };
const pairs = new Set();
for (const g of dict.groups) {
  const t = ctab.plane_groups.find((p) => p.symbol === g.orbifold);
  if (!xcheck(`flat ${g.orbifold}: in both sources`, t)) continue;
  const G = g.orbifold;
  xcheck(`flat ${G}: number of characters`, g.characters.length === 2 ** t.r && t.characters === 2 ** t.r, `${g.characters.length} / ${t.characters} / 2^${t.r}`);
  const triv = g.characters.filter((c) => c.trivial);
  check(`flat ${G}: one trivial character`, triv.length === 1);
  const c0 = triv[0];
  xcheck(`flat ${G}: one-sided layer group`, c0.layer === t.layer_one_sided && c0.symbol === t.layer_one_sided_symbol, `${c0.layer} ${c0.symbol} / ${t.layer_one_sided} ${t.layer_one_sided_symbol}`);
  xcheck(`flat ${G}: trivial character excluded for alternating weaves or not`, (c0.not_alternating_because.length ? 'N' : 'A') === t.trivial_alt, `${c0.not_alternating_because.join('; ')} / ${t.trivial_alt}`);
  check(`flat ${G}: the trivial character is chiral iff G has no reflection`, c0.chiral === !/[*x]/.test(G));
  const dl = new Map();
  for (const c of g.characters) {
    if (c.trivial) continue;
    const e = dl.get(c.layer) || { n: 0, kernel: new Set(), N: new Set(), symbol: new Set(), chiral: new Set() };
    e.n++; e.kernel.add(c.kernel.orbifold); e.N.add(c.not_alternating_because.length > 0); e.symbol.add(c.symbol); e.chiral.add(c.chiral);
    dl.set(c.layer, e);
  }
  const classes = [...t.classes].sort((a, b) => a.layer - b.layer);
  const sortedKeys = [...dl.keys()].sort((a, b) => a - b);
  xcheck(`flat ${G}: the same two-sided layer groups`, JSON.stringify(sortedKeys) === JSON.stringify(classes.map((c) => c.layer)), `${sortedKeys} / ${classes.map((c) => c.layer)}`);
  for (const c of classes) {
    const e = dl.get(c.layer);
    if (!e) continue;
    xcheck(`flat ${G} ${c.layer}: characters of the type`, e.n === c.orbit, `${e.n} / ${c.orbit}`);
    xcheck(`flat ${G} ${c.layer}: kernel`, e.kernel.size === 1 && [...e.kernel][0] === c.kernel, `${[...e.kernel]} / ${c.kernel}`);
    xcheck(`flat ${G} ${c.layer}: layer-group symbol`, e.symbol.size === 1 && [...e.symbol][0] === c.layer_symbol, `${[...e.symbol]} / ${c.layer_symbol}`);
    xcheck(`flat ${G} ${c.layer}: excluded for alternating weaves iff status N`, e.N.size === 1 && [...e.N][0] === (c.alt === 'N'), `${[...e.N]} / ${c.alt}`);
    const kernelIsRotations = !/[*x]/.test(c.kernel) && /[*x]/.test(G);
    check(`flat ${G} ${c.layer}: chiral (eps = det) iff the kernel is the rotation subgroup`, e.chiral.size === 1 && [...e.chiral][0] === kernelIsRotations);
    check(`flat ${G} ${c.layer}: a straight alternating shadow found iff not N`, (c.alt !== 'N') === !!c.straight_shadow_found, `${c.alt} / ${c.straight_shadow_found}`);
    byStatus[c.alt]++; nTypes++;
    pairs.add(`${G}/${c.kernel}`);
    layerOf[c.layer] = { group: G, kind: 'two-sided', kernel: c.kernel, alt: c.alt, chars: c.orbit, symbol: c.layer_symbol };
  }
  layerOf[c0.layer] = { group: G, kind: 'one-sided', kernel: G, alt: t.trivial_alt, chars: 1, symbol: c0.symbol };
  check(`flat ${G}: a straight alternating shadow for the trivial character iff A`, (t.trivial_alt === 'A') === !!t.trivial_straight_shadow);
  trivialBy[t.trivial_alt]++;
  nChars += g.characters.length; nNontrivial += g.characters.length - 1;
  // the fabrics of this group: each must be one of the group's characters, at the layer group and kernel weaves.py found
  const fabs = fabrics.filter((f) => f.plane_group.orbifold === G);
  for (const f of fabs) {
    const ch = g.characters.find((c) => c.layer === f.layer_group.number && c.kernel.orbifold === f.kernel.orbifold);
    check(`flat ${G}: fabric "${f.title}" is one of the group's characters`, ch, `${f.layer_group.number} [${f.kernel.orbifold}]`);
  }
  const fabsAt = (layer) => fabs.filter((f) => f.layer_group.number === layer).map((f) => FABRIC_NAME[f.title] || f.title);
  const altWord = (a) => (a === 'N' ? 'never' : a);
  const two = classes.length ? classes : null;
  flatRows.push(`<tr><th scope="row">${orb(G)}<br><small>${hm(t.hm)}</small></th>`
    + td(String(t.r), 'n') + td(String(2 ** t.r), 'n')
    + stack([`${c0.layer} ${hm(c0.symbol)}`]) + td(altWord(t.trivial_alt))
    + (two ? stack(two.map((c) => `${c.layer} ${hm(c.layer_symbol)}`)) : td('—'))
    + (two ? stack(two.map((c) => `<b>${orb(c.kernel)}</b>`)) : td(''))     // (bold, as plane groups are in running text)
    + (two ? stack(two.map((c) => String(c.orbit)), 'n') : td('', 'n'))
    + (two ? stack(two.map((c) => altWord(c.alt))) : td(''))
    + (two ? stack(two.map((c) => esc(fabsAt(c.layer).join(', ')) || '&nbsp;')) : td(''))
    + '</tr>');
  flatGroups.push({ symbol: G, symbol_text: orbText(G), hm: t.hm, r: t.r, characters: 2 ** t.r,
    one_sided: { layer: c0.layer, symbol: c0.symbol, alternating: t.trivial_alt },
    two_sided: classes.map((c) => ({ layer: c.layer, symbol: c.layer_symbol, kernel: c.kernel, characters: c.orbit, alternating: c.alt, fabrics: fabsAt(c.layer) })) });
}
// the 80 layer groups: 17 one-sided + 46 two-sided + 17 grey, as both sources have them
{
  const kinds = {};
  for (const [n, L] of Object.entries(ctab.layer_groups)) (kinds[L.kind] = kinds[L.kind] || []).push(Number(n));
  const same = (a, b) => JSON.stringify([...a].sort((x, y) => x - y)) === JSON.stringify([...b].sort((x, y) => x - y));
  xcheck('layer groups: the one-sided ones the same in both sources', same(dict.trivial, kinds['one-sided'] || []), Object.keys(kinds).join(','));
  xcheck('layer groups: the two-sided ones the same in both sources', same([...new Set(dict.black_white)], kinds['two-sided'] || []));
  xcheck('layer groups: the grey ones the same in both sources', same(dict.grey, kinds.grey || []));
  const all = new Set([...dict.trivial, ...dict.black_white, ...dict.grey]);
  check('layer groups: 17 + 46 + 17 = 80, each once', dict.trivial.length === 17 && new Set(dict.black_white).size === 46 && dict.grey.length === 17 && all.size === 80);
  // spglib writes a screw axis 2_1, PyXtal 21: the same symbol once the underscore goes
  let symOk = 0, spelled = 0;
  for (const L of Object.values(ctab.layer_groups)) {
    if (L.symbol_spglib.replace(/_/g, '') === L.symbol_pyxtal) symOk++;
    if (L.symbol_spglib !== L.symbol_pyxtal) spelled++;
  }
  check(`layer groups: spglib and PyXtal give the same symbol for all 80 (${spelled} differ only in writing a screw axis 2_1 or 21)`, symOk === 80, `${symOk} of 80`);
  for (const [n, e] of Object.entries(layerOf)) xcheck(`layer group ${n}: the same symbol in both sources`, e.symbol === ctab.layer_groups[n].symbol_spglib, `${e.symbol} / ${ctab.layer_groups[n].symbol_spglib}`);
}
const neverLayers = Object.entries(layerOf).filter(([, e]) => e.alt === 'N').map(([n]) => Number(n)).sort((a, b) => a - b);
check('flat totals: 91 characters, 74 non-trivial, 46 types', nChars === 91 && nNontrivial === 74 && nTypes === 46, `${nChars} ${nNontrivial} ${nTypes}`);
check('flat totals agree with table.json plane_totals', JSON.stringify(ctab.plane_totals.types_by_status) === JSON.stringify(byStatus) && ctab.plane_totals.types === nTypes
  && JSON.stringify(ctab.plane_totals.trivial_by_status) === JSON.stringify(trivialBy), JSON.stringify(ctab.plane_totals));
check('flat: 8 layer groups never belong to an alternating weave in general position with a connected shadow', JSON.stringify(neverLayers) === JSON.stringify([55, 64, 66, 69, 70, 71, 72, 77]), neverLayers.join(' '));
check('flat: the search found a shadow for every type outside N and none for N', fweaves.contradictions.length === 0 && fweaves.not_found.length === 0);
check('flat: the search counts agree with table.json', fweaves.shadows_tried === ctab.flat_search.shadows_tried && fweaves.shadows_kept === ctab.flat_search.double_point_shadows,
  `${fweaves.shadows_tried}/${fweaves.shadows_kept} vs ${ctab.flat_search.shadows_tried}/${ctab.flat_search.double_point_shadows}`);
{
  const trivialNever = flatGroups.filter((g) => g.one_sided.alternating === 'N').map((g) => g.symbol);
  const fabricFacts = fabrics.map((f) => ({ name: FABRIC_NAME[f.title] || f.title, title: f.title, group: f.plane_group.orbifold, group_hm: f.plane_group.hm,
    kernel: f.kernel.orbifold, layer: f.layer_group.number, symbol: f.layer_group.symbol, chiral: f.chiral, alternating: f.alternation.alternating,
    eps_equals_det_kappa: f.alternation.alternating ? `${f.eps_equals_det_kappa.agree} of ${f.eps_equals_det_kappa.of}` : null,
    published: f.published ? { name: f.published.name, symbol: f.published.symbol, symbol_agrees: f.published.symbol_agrees, cell_agrees: f.published.cell_agrees } : null }));
  const pub = fabricFacts.filter((f) => f.published);
  const fab = (name) => fabricFacts.find((f) => f.name === name);
  const cross = checks.filter((c) => c.cross);
  const facts = {
    what: 'the 17 plane groups, their sidedness characters and layer groups (research/sidedness-flat/dictionary.json, research/characters/table.json, research/sidedness-flat/results.json, research/characters/flat_weaves.json)',
    groups_n: 17, characters: nChars, characters_nontrivial: nNontrivial, types_nontrivial: nTypes,
    types_by_status: byStatus, trivial_by_status: trivialBy,
    layer_groups: { all: 80, one_sided: 17, two_sided: 46, grey: 17, for_fabrics: 63 },
    alternating: { possible: 63 - neverLayers.length, never: neverLayers.length, never_list: neverLayers, never_list_s: andList(neverLayers.map(String)) },
    trivial_never: trivialNever, trivial_never_s: andList(trivialNever.map(orbText)), trivial_possible: 17 - trivialNever.length,
    names_g_over_kernel: pairs.size,
    search: { shadows_tried: fweaves.shadows_tried, shadows_tried_s: nf(fweaves.shadows_tried), double_point_shadows: fweaves.shadows_kept,
      double_point_shadows_s: nf(fweaves.shadows_kept), contradictions: fweaves.contradictions.length, not_found: fweaves.not_found.length },
    plain: fab('plain weave'), kagome: fab('kagome weave'), basket: fab('basket weave'), twill22: fab('2/2 twill'), twill31: fab('3/1 twill'), satin: fab('5-end satin'),
    fabrics: fabricFacts,
    published_table: { source: 'Liu, O\'Keeffe, Treacy, Yaghi 2018, Table 1', rows: pub.length, symbol_agrees: pub.filter((f) => f.published.symbol_agrees).length,
      cell_agrees: pub.filter((f) => f.published.cell_agrees).length },
    cross_check: { compared: cross.length, disagreements: cross.filter((c) => !c.ok).length, list: cross.filter((c) => !c.ok).map((c) => `${c.what}: ${c.detail}`) },
    groups: flatGroups,
  };
  const caption = `The 17 plane groups \\(G\\) and their \\(2^r\\) sidedness characters \\(\\varepsilon\\colon G \\to \\{\\pm 1\\}\\). `
    + `The trivial character ${nowrap('(\\(\\varepsilon \\equiv +1\\))')} gives the one-sided layer group. Each other character, up to an affine map that carries \\(G\\) to itself, `
    + `gives a two-sided layer group (numbered as in International Tables vol. E); its kernel, the elements that keep the top on top, is named by its orbifold. `
    + `Alternating weave in general position (double points only) whose shadow is connected: A, possible with the strands off the cone points; B2, only with a strand through each 2-fold point that turns over; `
    + `B4, only with two strands crossing at each 4-fold point that turns over; never, impossible. A shadow in pieces allows every character: the copies \\(g(C)\\) of a small figure-eight \\(C\\) `
    + `round a point that only the identity fixes, each turned over where \\(\\varepsilon(g) = -1\\), make an alternating weave with \\((G, \\varepsilon)\\) among its symmetries. For every type marked A, B2 or B4 an exact search over `
    + `${nf(fweaves.shadows_tried)} straight-line shadows found an alternating weave with \\((G, \\varepsilon)\\) among its symmetries (it may have more). `
    + `So ${63 - neverLayers.length} of the 63 layer groups without a mirror in the layer's plane are among the symmetries of an alternating weave with a connected shadow, and ${neverLayers.length} never are `
    + `(${andList(neverLayers.map(String))}); the 17 grey groups, which have that mirror, belong to no fabric. Fabrics: symmetry computed exactly from the crossings; `
    + `the plain weaves and the kagome weave alternate, the twills, the satin and the basket weave do not. `
    + `The dictionary of the 91 characters and the table of the 46 types, written by two research steps, agree at all ${cross.length} comparisons made.`;
  write(T_DIR, 'flat.html', tableHTML({ caption,
    head: [{ html: 'Group' }, { html: '\\(r\\)', n: 1 }, { html: 'Characters', n: 1 }, { html: 'One-sided layer group' },
      { html: 'Alternating, \\(\\varepsilon \\equiv +1\\), connected shadow' }, { html: 'Two-sided layer groups' }, { html: 'Kernel' }, { html: 'Of this type', n: 1 },
      { html: 'Alternating weave, connected shadow' }, { html: 'Fabrics' }],
    rows: flatRows }));
  write(F_DIR, 'flat.json', JSON.stringify(facts, null, 1) + '\n');
}

// =================================================================================================================
// (b) local: the local rules
// =================================================================================================================
// The digests' statements: results/sidedness-flat.md, LOCAL RULES (cone points; mirrors and corners; handles, crosscaps,
// cusps), TWO LEMMAS, CONSEQUENCES (2) and (3); results/characters.md, local rules (the NEW one: a strand mirror ends
// only at corners of order 2 or 4). Columns: feature | what the strands do | alternating weave | any interlacing the
// group keeps | computed instances (the digests' "instances", and the sphere arrangements of sphere_check.py, where
// every element of the group was checked and the arrangement shows the case).
const R = (feature, strands, alt, any, seen) => ({ feature, strands, alt, any, seen });
const LOCAL = [
  ['Cone point of order \\(n\\): its rotation', [
    R('2', 'no strand passes through it', '+1', 'free', ''),
    R('2', 'one strand passes through it', `${MINUS}1, a centre of inversion`, `free: the 2/2 twill has ${MINUS}1 at a step from over to under, +1 in the middle of a float`, 'plain weave'),
    R('2', 'two strands cross there, each kept', '+1', '+1, forced', 'kagome weave'),
    R('4', 'no strand passes through it', '+1', `free: ${MINUS}1 in the satin and the basket weave`, 'plain weave, in a face'),
    R('4', 'two strands cross there at right angles, swapped by the quarter turn', `${MINUS}1, a \\(\\bar 4\\)`, `${MINUS}1, forced`, 'plain weave, at a crossing'),
    R('4', 'one strand alone', 'impossible in general position', '', ''),
    R('6, 8, …', 'no strand can pass through it', '+1', 'free', 'kagome weave (order 6)'),
    R('odd', 'no strand can pass through it', '+1', '+1: an element of odd order', 'kagome weave (order 3); sphere (orders 3 and 5)'),
  ]],
  ['Mirror: the reflection in it', [
    R('mirror', 'it is a strand: a strand that meets it crosses it at right angles, and it can end only at a corner of order 2 or 4', '+1', '+1, forced once a crossing lies on it',
      'plain weave, along a strand; sphere, 3 great circles'),
    R('mirror', 'no strand, through a crossing: it bisects the two strands there', `${MINUS}1`, `${MINUS}1, forced`, 'every mirror through a crossing in the 11 fabrics'),
    R('mirror', 'no strand, through no crossing', `${MINUS}1`, 'free: +1 in the basket weave', 'plain weave, between two strands'),
  ]],
  ['Corner of two mirrors<br>signs: (mirror 1, mirror 2, rotation)', [
    R('2', 'no strand through the corner', `(${MINUS}, ${MINUS}, +)`, 'by the mirror rows', 'plain weave, oblong grid'),
    R('2', 'mirror 1 is a strand, mirror 2 is not', `(+, ${MINUS}, ${MINUS})`, 'by the mirror rows', 'plain weave, oblong grid'),
    R('2', 'both mirrors are strands, crossing there', '(+, +, +)', '(+, +, +), forced', 'plain weave, oblong grid'),
    R('2', 'two strands cross there, swapped by each mirror', `(${MINUS}, ${MINUS}, +)`, `(${MINUS}, ${MINUS}, +), forced`, 'sphere, 4 and 6 great circles: every crossing'),
    R('4', 'no strand through the corner', `every mirror ${MINUS}, the quarter turn +`, 'by the mirror rows', 'plain weave, in a face'),
    R('4', 'the two mirrors of one class are strands, crossing there', `+ on that class, ${MINUS} on the other, the quarter turn ${MINUS}`, 'the same, forced', 'plain weave, at a crossing'),
    R('3, 5, 6,\u00a0…', 'no strand through the corner, so no mirror through it is a strand', `every mirror ${MINUS}, the rotation +`, 'by the mirror rows', 'kagome weave (orders 6 and 3)'),
  ]],
  ['Handles, crosscaps, cusps, funnels', [
    R('handle', 'its loop meets the strands \\(N\\) times', '\\((-1)^N\\)', 'free',
      `translations in the plane only: plain weave (1 strand crossed) ${MINUS}1, kagome weave (2) +1`),
    R('crosscap', 'its loop meets the strands \\(N\\) times; if its axis is a strand, \\(N_0\\) strands cross the axis in one step',
      '\\(-(-1)^N\\); along a strand \\((-1)^{N_0}\\)', 'free', `glides in the plane only: plain weave (diagonal, 1 strand crossed) +1, kagome weave (along a strand, \\(N_0 = 1\\)) ${MINUS}1`),
    R('cusp', '\\(E\\) strand ends run into it', '\\((-1)^E\\), so +1 for closed geodesics', 'free', 'not computed'),
    R('funnel', 'as a handle; a closed geodesic does not cross the funnel\'s boundary geodesic', '+1 for closed geodesics', 'free', 'not computed'),
  ]],
  ['The rule behind the rows; all of \\(G\\)', [
    R('an element that fixes a crossing', 'keeps the two strands there, or swaps them', `+1 if it keeps them, ${MINUS}1 if it swaps them`, 'the same, forced: the only local constraint', 'all 11 fabrics'),
    R('all of \\(G\\) at once', 'every mirror a strand; no 2-fold point on a single strand; no crossing at a 4-fold point; every orientation-preserving loop meets the strands an even number of times and every orientation-reversing loop an odd number; every cusp takes an even number of strand ends',
      '\\(\\varepsilon_{\\mathrm{alt}} \\equiv +1\\) (the weave is a picture on the orbifold) exactly then; never with a corner of order 3 or more', '',
      'plane groups: exact search (13 of the 17)'),
  ]],
];
{
  const rows = [];
  for (const [fam, list] of LOCAL) {
    rows.push(family(5, fam));
    for (const r of list) rows.push(`<tr><th scope="row">${r.feature}</th>${td(r.strands)}${td(r.alt)}${td(r.any || '—')}${td(r.seen || '—')}</tr>`);
  }
  check('local: 24 rows', LOCAL.reduce((a, [, l]) => a + l.length, 0) === 24);
  check('local: the plane groups with eps_alt = +1 possible are 13, as the flat search says', ctab.plane_totals.trivial_by_status.A === 13);
  const caption = 'Local rules. What the strands do at a feature of the orbifold decides the sign \\(\\varepsilon\\) of the element there: +1 keeps the top on top, '
    + `${MINUS}1 turns the fabric over. For an alternating weave whose shadow is connected the sign is \\(\\det \\cdot \\kappa\\), where \\(\\kappa(g) = -1\\) when \\(g\\) swaps the two colours of the faces; `
    + 'for an interlacing that the group is only asked to keep, a sign is forced only where the element fixes a crossing. '
    + `Every row is ${tag('proved')}, from the checkerboard theorem and two lemmas: L1, the rule of the last family, and L2, which strands can pass through a centre of rotation or a point of a mirror. `
    + `The last column names ${tag('computed')} instances: the symmetries of 11 fabrics computed exactly (plain weave on square, oblong and rhombic grids, kagome, five twills, satin, basket), `
    + 'and three arrangements of 3, 4 and 6 great circles on the sphere, on which \\(\\varepsilon = \\det \\cdot \\kappa\\) holds for every element. '
    + 'Cusps, funnels, and handles and crosscaps of hyperbolic surfaces were not computed; a dash means no computed instance.';
  write(T_DIR, 'local.html', tableHTML({ caption,
    head: [{ html: 'Feature' }, { html: 'What the strands do there' }, { html: 'Alternating weave' }, { html: 'Any interlacing the group keeps' }, { html: 'Computed instances' }],
    rows }));
}

// =================================================================================================================
// (c) characters: the 23 surfaces
// =================================================================================================================
const SURFACES = ['3333', '2233', '2223', '2345', '22222', '234567', '237', 'o33', 'o3', 'oo', 'o2222', '333*', '33*', '23**', 'o*', '33*23', '22*22', '23i', 'iiii', '22f', 'of', 'fff', '2222'];
const S_FAMILIES = [['Sphere with cone points', ['3333', '2233', '2223', '2345', '22222', '234567', '237']], ['Handles', ['o33', 'o3', 'oo', 'o2222']],
  ['Mirrors', ['333*', '33*', '23**', 'o*', '33*23', '22*22']], ['Cusps and funnels', ['23i', 'iiii', '22f', 'of', 'fff']], ['Flat', ['2222']]];
check('characters: the families hold the 23 surfaces once each', JSON.stringify(S_FAMILIES.flatMap(([, l]) => l).sort()) === JSON.stringify([...SURFACES].sort()));
/** r by the formula, from the symbol alone (an independent reading of the symbol) */
function rankOf(sym) {
  const [head, ...bounds] = sym.split('*');
  const h = (head.match(/o/g) || []).length, c = (head.match(/x/g) || []).length;
  const cones = head.replace(/[ox]/g, '');
  const E = [...cones].filter((ch) => ch === 'i' || ch === 'f' || Number(ch) % 2 === 0).length;
  const k = bounds.length;
  const M = bounds.reduce((s, b) => s + Math.max(1, [...b].filter((ch) => ch === 'i' || Number(ch) % 2 === 0).length), 0);
  return 2 * h + c + Math.max(E + k - 1, 0) + M;
}
/** the surface's own features, read from its symbol */
function features(sym) {
  const head = sym.split('*')[0];
  return { cones: [...head].filter((ch) => /\d/.test(ch)), cusps: [...head].filter((ch) => ch === 'i').length,
    funnels: [...head].filter((ch) => ch === 'f').length, mirrors: (sym.match(/\*/g) || []).length };
}
/** k of the m features of one kind: "the 2", "both 2s", "two of the three 2s", "all four 2s" */
function someOf(k, m, one, many) {
  if (m === 1) return `the ${one}`;
  if (k === m) return m === 2 ? `both ${many}` : `all ${WORD[m]} ${many}`;
  return `${WORD[k]} of the ${WORD[m]} ${many}`;
}
const mirrorName = (j, n) => (n > 1 ? `mirror ${j + 1}` : 'the mirror');
function turnsOver(w, sym) {
  const f = features(sym), points = [], parts = [];
  const byOrder = {};
  for (const c of w.cones_over) byOrder[c] = (byOrder[c] || 0) + 1;
  for (const [d, k] of Object.entries(byOrder).sort((a, b) => Number(a[0]) - Number(b[0]))) points.push(someOf(k, f.cones.filter((c) => c === d).length, d, `${d}s`));
  if (w.cusps_over) points.push(someOf(w.cusps_over, f.cusps, 'cusp', 'cusps'));
  if (w.funnels_over) points.push(someOf(w.funnels_over, f.funnels, 'funnel', 'funnels'));
  if (points.length) parts.push(andList(points));                     // "the 2 and the 4", "one of the two 2s and the funnel"
  if (w.handles.some(([a, b]) => a || b)) parts.push('a loop through a handle');
  if (w.crosscaps.some((x) => x)) parts.push('a crosscap loop');
  w.mirrors.forEach((m, j) => {
    const name = mirrorName(j, w.mirrors.length);
    const over = m.arcs.filter((a) => a.eps).length, n = m.arcs.length;
    if (over === n) parts.push(name);
    else if (over) parts.push(`${WORD[over]} of the ${WORD[n]} sides of ${name}`);
    if (m.loop_over) parts.push(`the loop round ${name}`);
  });
  return parts.join('; ');
}
/** the mirrors (or sides) that keep the top on top, which must then be strands */
function strandMirrors(w) {
  const whole = [], partial = [];
  w.mirrors.forEach((m, j) => {
    const keep = m.arcs.filter((a) => !a.eps).length, n = m.arcs.length;
    if (keep === n) whole.push(j);
    else if (keep) partial.push(n - keep === 1 && n === 2 ? 'the other side a strand' : `the ${plural(keep, 'side')} that keep the top on top, strands`);
  });
  const out = [];
  if (whole.length) out.push(w.mirrors.length === 1 ? 'the mirror a strand' : whole.length === w.mirrors.length && whole.length === 2 ? 'both mirrors strands'
    : `${andList(whole.map((j) => `mirror ${j + 1}`))} ${whole.length > 1 ? 'strands' : 'a strand'}`);
  return out.concat(partial);
}
function needs(ty) {
  if (ty.alt === 'N') {
    const m = ty.alt_notes.map((x) => x.match(/of order (\d+) turns the fabric over/)).find(Boolean);
    return m ? `never: the ${m[1]} turns over` : `never: ${esc(ty.alt_notes[0] || '')}`;
  }
  const strands = strandMirrors(ty.what);
  return `${ty.alt}${strands.length ? `, ${strands.join(', ')}` : ''}`;
}
const charFacts = { what: 'sidedness characters of the 23 surfaces (research/characters/table.json, made by make_tables.py)', surfaces: {} };
{
  const rows = [];
  for (const [fam, list] of S_FAMILIES) {
    rows.push(family(6, fam));
    for (const sig of list) {
      const s = ctab.surfaces.find((x) => x.symbol === sig && x.list === 'brief');
      if (!check(`characters ${sig}: in table.json`, s)) continue;
      const ft = s.formula_terms;
      check(`characters ${sig}: r = 2h + c + max(E+k-1,0) + M from the table's terms`, s.r === ft['2h'] + ft.c + ft['max(E+k-1,0)'] + ft.M);
      check(`characters ${sig}: r by the formula from the symbol, read again here`, rankOf(sig) === s.r, `${rankOf(sig)} / ${s.r}`);
      check(`characters ${sig}: 2^r characters`, s.characters === 2 ** s.r && s.nontrivial === 2 ** s.r - 1);
      const nt = s.types.filter((x) => !x.trivial);
      check(`characters ${sig}: the types' sizes add up to 2^r - 1`, nt.reduce((a, x) => a + x.orbit, 0) === 2 ** s.r - 1 && nt.length === s.types_nontrivial);
      const tr = s.types.find((x) => x.trivial);
      check(`characters ${sig}: trivial status as listed`, tr && tr.alt === s.trivial_alt);
      for (const ty of s.types) {
        // the strands the table's notes ask for on the mirrors are exactly the sides that keep the top on top
        const keepSides = ty.what.mirrors.reduce((a, m) => a + m.arcs.filter((x) => !x.eps).length, 0);
        const noted = ty.alt === 'N' ? keepSides : ty.alt_notes.filter((x) => /^mirror \d|^side /.test(x)).length;
        check(`characters ${sig}: a type's mirror notes name the sides that keep the top on top`, noted === keepSides, `${noted} / ${keepSides} ${JSON.stringify(ty.alt_notes)}`);
      }
      let triv;
      if (s.trivial_alt === 'A') {
        const m = tr.what.mirrors;
        triv = !m.length ? 'yes' : m.length > 1 ? `yes, ${m.length === 2 ? 'both mirrors' : 'every mirror'} strands`
          : m[0].arcs.length > 1 ? `yes, ${m[0].arcs.length === 2 ? 'both sides' : 'every side'} of the mirror strands` : 'yes, the mirror a strand';
      } else {
        const corner = tr.alt_notes.map((x) => x.match(/corner of order (\d+)/)).find(Boolean);
        triv = corner ? `no: the mirror's sides would be strands, ${WORD[Number(corner[1])]} of them through the corner of order ${corner[1]}` : 'no';
      }
      const lines = nt.map((ty) => `${esc(turnsOver(ty.what, sig))} <small>(${ty.orbit})</small> → ${needs(ty)}`);
      rows.push(`<tr><th scope="row">${orb(sig)}</th>${td(String(s.r), 'n')}${td(String(s.characters), 'n')}${td(String(s.types_nontrivial), 'n')}`
        + `${td(triv)}${td(lines.length ? lines.join('<br>') : '—')}</tr>`);
      charFacts.surfaces[sig] = { symbol: orbText(sig), chi: s.chi, r: s.r, characters: s.characters, nontrivial: s.nontrivial, types: s.types_nontrivial,
        trivial_alt: s.trivial_alt, eps_alt_trivial_possible: s.trivial_alt === 'A', trivial_text: triv, types_by_status: s.types_by_status, characters_by_status: s.characters_by_status,
        types_list: nt.map((ty) => ({ turns_over: turnsOver(ty.what, sig), characters: ty.orbit, status: ty.alt, needs: ty.alt_needs, strand_mirrors: strandMirrors(ty.what), kernel: ty.kernel })) };
    }
  }
  const all = Object.values(charFacts.surfaces);
  const sumBy = (k) => all.reduce((a, s) => { for (const [x, v] of Object.entries(s[k] || {})) a[x] = (a[x] || 0) + v; return a; }, {});
  const tests = ctab.checks || {};
  const tr = tests['test_rank.json'], tk = tests['test_kernel_full.json'];
  const maxR = Math.max(...all.map((s) => s.r));
  Object.assign(charFacts, {
    formula: 'r = 2h + c + max(E + k − 1, 0) + M',
    order: SURFACES,
    trivial_never: all.filter((s) => s.trivial_alt === 'N').map((s) => s.symbol),
    trivial_never_s: andList(all.filter((s) => s.trivial_alt === 'N').map((s) => s.symbol)),
    without_characters: all.filter((s) => s.r === 0).map((s) => s.symbol),
    without_characters_s: andList(all.filter((s) => s.r === 0).map((s) => s.symbol)),
    max_rank: maxR, max_rank_surfaces_s: andList(all.filter((s) => s.r === maxR).map((s) => s.symbol)),
    types_by_status: sumBy('types_by_status'), characters_by_status: sumBy('characters_by_status'),
    open_strands_only: all.filter((s) => s.types > 0 && Object.keys(s.types_by_status).every((k) => k === 'O')).map((s) => s.symbol),
    rank_test: tr ? { symbols: tr.symbols, symbols_s: nf(tr.symbols), disagreements: tr.disagreements } : null,
    kernel_test: tk ? { symbols: tk.symbols, symbols_s: nf(tk.symbols), characters: tk.characters, characters_s: nf(tk.characters), failures: tk.failures, whole_family_done: tk.whole_family_done } : null,
  });
  check('characters: the rank test found no disagreement', tr && tr.disagreements === 0, JSON.stringify(tr));
  check('characters: the kernel test found no failure, over its whole family', tk && tk.failures === 0 && tk.whole_family_done, JSON.stringify(tk));
  const caption = `Sidedness characters of the 23 surfaces. \\(r\\) is the rank of \\(\\mathrm{Hom}(G, \\mathbb{Z}/2)\\): \\(r = 2h + c + \\max(E + k - 1, 0) + M\\), `
    + 'with \\(h\\) handles, \\(c\\) crosscaps, \\(E\\) cone points of even order, cusps and funnels, \\(k\\) mirror boundaries, and \\(M\\) the sum over the boundaries of the larger of 1 and the number of corners of even or infinite order. '
    + 'There are \\(2^r\\) characters, one of them trivial; a type is a set of characters carried to one another by homeomorphisms of the orbifold. '
    + 'An alternating weave here has a connected shadow (a shadow in pieces allows every character). '
    + 'Each line: what turns the fabric over (how many characters of the type) → what an alternating weave with that character needs. '
    + 'A: the strands off the cone points; B2: a strand through each 2 that turns over; B4: two strands crossing at each 4 that turns over (and a strand through each 2 that does); '
    + 'O: open strands, into a cusp or out through a funnel, so not with closed geodesics; never: impossible with double points only. '
    + 'A mirror, or a side of one, that keeps the top on top must be a strand: it is named after the code. Mirrors are numbered in the order of the symbol. '
    + `That these needs are necessary is ${tag('proved')}; that they suffice rests on a topological construction (an argument, not computed), exact for the plane groups by the search of the flat table; `
    + 'realisation by closed geodesics on the hyperbolic surfaces was not computed. '
    + (tr && tk ? `${tag('computed')}: the rank formula against the group's presentation on ${nf(tr.symbols)} symbols, the kernels on ${nf(tk.characters)} characters of ${nf(tk.symbols)} symbols, with no disagreement.` : '');
  write(T_DIR, 'characters.html', tableHTML({ caption,
    head: [{ html: 'Surface' }, { html: '\\(r\\)', n: 1 }, { html: 'Characters', n: 1 }, { html: 'Non-trivial<br>types', n: 1 },
      { html: `All of \\(G\\) keeps the sides ${nowrap('(\\(\\varepsilon_{\\mathrm{alt}} \\equiv +1\\))?')}` }, { html: 'Each non-trivial type: what turns over (characters) → what it needs' }],
    rows }));
  write(F_DIR, 'characters.json', JSON.stringify(charFacts, null, 1) + '\n');
}

// =================================================================================================================
// (d) hidden: hidden symmetry
// =================================================================================================================
const runs = readJSON('hidden-symmetry/data/runs.json');
function sweepOf(sig) {
  const f = `hidden-symmetry/data/sweep-${sig}.summary.txt`, fm = `hidden-symmetry/data/sweep-${sig}.mirror.txt`;
  if (!fs.existsSync(path.join(RS, f))) return null;
  const t = readText(f);
  const head = t.match(/(\d+) states \((\d+) Lengths x (\d+) Twists\)/);
  const m = t.match(/whole symmetry group of the three classes' lines \(covering radius small enough: (\d+) states\): index (\{[^}]*\}), hidden centres per fundamental domain (\{[^}]*\})/);
  if (!head || !m) return null;
  const twists = {};
  if (fs.existsSync(path.join(RS, fm))) for (const [, i, list] of readText(fm).matchAll(/index (\d+) at Twists ([-\d. ]+)/g)) twists[i] = list.trim().split(/\s+/);
  return { file: f, states: Number(head[1]), lengths: Number(head[2]), twists_n: Number(head[3]), whole: Number(m[1]), index: JSON.parse(m[2]), centres: JSON.parse(m[3]), twists };
}
/** one record per state (seed and state string): a whole search outranks a capped one, a capped one a note */
function byState(list) {
  const rank = (x) => (!x ? -1 : x.note ? 0 : x.capped ? 1 : 2);
  const m = new Map();
  for (const r of list) { const k = `${r.seed}|${r.state}`; if (rank(r) > rank(m.get(k))) m.set(k, r); }
  return [...m.values()];
}
const centresOnClass = (s) => Object.entries(s.centresOnAClass).map(([k, v]) => ({ through: Number(k.match(/(\d+) different/)[1]), classes: v }));
const HID = [
  { fam: 0, sig: '3333', larger: '2223', index: 4, centres: 6, tags: ['proved', 'computed'],
    passes: 'a class of type PQ|RS passes through the four centres of the half turns (PR)(QS) and (PS)(QR), alternately and a quarter of its length apart, and through neither centre of (PQ)(RS)' },
  { fam: 0, sig: '2233', larger: '2223', index: 2, centres: 2, tags: ['proved', 'computed'],
    passes: 'a seal (between the two cone points of order 2) passes through one centre, its midpoint; every other class through both; so a seal and two other classes always share a point' },
  { fam: 0, sig: 'o33', larger: '22223', index: 2, centres: 4, tags: ['proved', 'computed'],
    passes: 'a class that does not divide the surface passes through exactly two centres; a dividing class through none' },
  { fam: 0, sig: 'o3', larger: '2226', index: 2, centres: 4, tags: ['proved', 'computed'],
    passes: 'three centres are Weierstrass points and the fourth is the cone point (a hidden 60° turn); every class passes through two of the three Weierstrass points, half its length apart, never the cone point' },
  { fam: 0, sig: 'oo', larger: '222222', index: 2, centres: 6, tags: ['proved', 'computed'],
    passes: 'the six Weierstrass points: a class that does not divide the surface passes through exactly two, a dividing class through none' },
  { fam: 0, sig: 'iiii', larger: '222∞', index: 4, centres: 6, tags: ['proved', 'computed'], passes: 'as on 3333' },
  { fam: 0, sig: 'of', larger: '222f', index: 2, centres: 3, tags: ['proved', 'computed'], passes: 'not examined' },
  { fam: 0, sig: '33*', larger: '∗2223', index: 4, centres: 5, tags: ['proved', 'computed'], passes: 'not examined' },
  { fam: 0, sig: 'o*', larger: '222∗', index: 2, centres: 3, tags: ['proved', 'computed'], passes: 'not examined' },
  { fam: 0, sig: '2222', larger: '2222 of half the lattice', index: 4, centres: 6, tags: ['computed'],
    passes: 'lines through the cone points pass through all four and through the centres of their own type; lines half way between pass through the centres of the two other types, as on 3333' },
  { fam: 1, sig: '237', larger: '∗237', index: 2, rot: 1, centres: 0, tags: ['computed'], passes: '—', rigid: true },
  { fam: 1, sig: '23i', larger: '∗23∞', index: 2, rot: 1, centres: 0, tags: ['computed', 'observed'], passes: '—', rigid: true },
  { fam: 1, sig: 'fff', larger: 'fff and a reflection', index: 2, rot: 1, centres: 0, tags: ['computed', 'observed'], passes: '—' },
  ...['2223', '2345', '22222', '234567', 'o2222'].map((sig) => ({ fam: 2, sig, larger: 'its own', index: 1, centres: 0, tags: ['proved', 'computed'], passes: '—' })),
  ...['333*', '23**', '33*23', '22*22'].map((sig) => ({ fam: 2, sig, larger: 'its own', index: 1, centres: 0, tags: ['computed'], passes: '—' })),
  { fam: 3, sig: '22f', larger: '—', index: null, centres: null, tags: ['open'], passes: '' },
  { fam: 4, sig: '3344', larger: '2234', index: 2, centres: 2, tags: ['proved', 'computed'], control: true,
    passes: 'a class of type PQ|RS passes through no centre, a class of either other type through both: with one class of each type only 2 of the 6 crossings are hidden centres' },
];
const H_FAM = ['Hidden rotations at every shape', 'A hidden reflection only', 'No hidden symmetry (index 1)', 'Nothing to test', 'A control outside the 23'];
const hiddenFacts = { what: 'hidden symmetry of the 23 surfaces and the control 3344 (research/hidden-symmetry/data/runs.json and the sweep summaries)', surfaces: {} };
{
  check('hidden: the rows hold the 23 surfaces once each', JSON.stringify(HID.filter((h) => !h.control).map((h) => h.sig).sort()) === JSON.stringify([...SURFACES].sort()));
  const rows = [];
  let fam = -1;
  for (const h of HID) {
    if (h.fam !== fam) { fam = h.fam; rows.push(family(9, H_FAM[fam])); }
    const sym = byState(runs.sym.filter((r) => r.sig === h.sig && !/-default/.test(r.file)));
    const done = sym.filter((r) => !r.note), whole = done.filter((r) => !r.capped), capped = done.filter((r) => r.capped);
    const wide = runs.wide.find((w) => w.sig === h.sig.replace(/\*/g, 'x'));
    const slopes = runs.slopes.filter((s) => s.sig === h.sig);
    // flat 2222: a state is generic when the lines have no symmetry beyond the pillow's and the hidden ones
    // (flat.mjs counts the others apart: mirrors, glides, quarter turns of a square shape)
    const flatAll = h.sig === '2222' ? runs.flat : [];
    const flat = flatAll.filter((f) => !f.through.others && !f.between.others), flatSym = flatAll.filter((f) => f.through.others || f.between.others);
    const flatStates = (list) => new Set(list.map((f) => `${f.L}|${f.twist}`)).size;
    if (h.sig === '2222') check('hidden 2222: every flat state reports the others it found', flatAll.every((f) => Number.isInteger(f.through.others) && Number.isInteger(f.between.others)));
    const sweep = sweepOf(h.sig);
    const complete = whole.length > 0 || flat.length > 0 || !!(wide && wide.whole) || !!(sweep && sweep.whole);
    // the states searched, in three columns: near the page's default (one state a seed), the wide range, the sweep.
    // A cell counts the states searched whole; "capped" states were searched within radius 2.7 only (index a lower bound)
    const GE = '≥ ';    // "≥ 2" never broken across lines
    const capNote = (n, lo) => `${n} capped (${GE}${lo})`;
    const near = [];
    if (!done.length && sym.length) near.push(`${plural(sym.length, 'state')} tried`);
    if (whole.length) near.push(h.rigid ? 'its one shape' : String(whole.length));
    if (capped.length) {
      const lo = Math.min(...capped.map((r) => r.index));
      near.push(whole.length ? `${capped.length} more capped (${GE}${lo})` : h.rigid ? `its one shape, capped (${GE}${lo})` : capNote(capped.length, lo));
    }
    if (flatAll.length) {
      const sq = flatSym.map((f) => `Length ${f.L}, Twist ${f.twist}`);
      near.push(`${flatStates(flat)} (${flat.length} runs: lines through the cone points and half way between)`
        + (flatSym.length ? `; the square shape (${sq.join(', ')}): index 4 again, with mirrors and quarter turns on top that exchange classes` : ''));
      for (const f of flatSym) check(`hidden 2222 square ${f.L}/${f.twist}: index 4 and 6 centres on top of its own symmetry`, f.through.index === 4 && f.between.index === 4 && f.through.hiddenCentres === 6 && f.between.hiddenCentres === 6);
    }
    let wideCell = '';
    if (wide) {
      wideCell = `${wide.whole} of ${wide.states}`;
      if (wide.capped) wideCell += `; ${capNote(wide.capped, Math.min(...Object.keys(wide.cappedIndexAtLeast).map(Number)))}`;
      check(`hidden ${h.sig}: the wide-range states add up (whole + capped + nothing to test + errors)`, wide.whole + wide.capped + wide.nothingTested + wide.errors === wide.states && wide.errors === 0);
    }
    let genericIndex = null, sweepCell = '';
    if (sweep) {
      const entries = Object.entries(sweep.index).map(([k, v]) => [Number(k), v]).sort((a, b) => b[1] - a[1]);
      genericIndex = entries[0][0];
      const other = entries.slice(1).map(([k, v]) => `index ${k} at ${nf(v)}${sweep.twists[k] ? `, Twist ${sweep.twists[k].length === 2 && Number(sweep.twists[k][0]) === -Number(sweep.twists[k][1]) ? '±' + sweep.twists[k][1] : sweep.twists[k].join(', ')}` : ''}`);
      sweepCell = `${nf(sweep.whole)} of ${nf(sweep.states)}${other.length ? '; ' + other.join('; ') : ''}`;
      check(`hidden ${h.sig}: the sweep's doubled index only at symmetric Twists`, entries.slice(1).every(([k]) => k === 2 * genericIndex && sweep.twists[k] && sweep.twists[k].length === 2));
    }
    // the same, in words, for the facts
    const ev = [];
    if (near.length) ev.push(`near the default: ${near.join('; ')}`);
    if (wideCell) ev.push(`wide range: ${wideCell}${wide.nothingTested ? `; no two lines cross near the middle at ${wide.nothingTested}` : ''}`);
    if (sweepCell) ev.push(`Length–Twist sweep (${sweep.lengths} × ${sweep.twists_n}, the three shortest classes): ${sweepCell}`);
    // the values seen, compared with the row's
    const indexSeen = new Set(), centresSeen = new Set(), rotSeen = new Set();
    for (const r of whole) { indexSeen.add(r.index); centresSeen.add(r.hiddenCentres); rotSeen.add(r.indexOfRotations); }
    if (wide && wide.whole) { for (const k of Object.keys(wide.index)) indexSeen.add(Number(k)); for (const k of Object.keys(wide.hiddenCentres)) centresSeen.add(Number(k)); }
    if (sweep) { indexSeen.add(genericIndex); for (const k of Object.keys(sweep.centres)) centresSeen.add(Number(k)); }
    for (const f of flat) for (const part of [f.through, f.between]) { indexSeen.add(part.index); centresSeen.add(part.hiddenCentres); }
    if (!complete) for (const r of capped) { indexSeen.add(r.index); rotSeen.add(r.indexOfRotations); centresSeen.add(r.hiddenCentres); }
    let note = '';
    if (h.index === null) {
      check(`hidden ${h.sig}: nothing to test at the state tried`, done.length === 0 && sym.length > 0);
      note = sym[0] ? sym[0].note : '';
    } else {
      check(`hidden ${h.sig}: index ${h.index} at every generic state ${complete ? 'searched whole' : 'searched'}`, indexSeen.size === 1 && indexSeen.has(h.index), [...indexSeen].join(','));
      if (h.rot) check(`hidden ${h.sig}: rotations of index ${h.rot}`, rotSeen.size === 1 && rotSeen.has(h.rot), [...rotSeen].join(','));
      check(`hidden ${h.sig}: ${h.centres} hidden centres per domain${complete ? '' : ' (found)'}`, centresSeen.size === 1 && centresSeen.has(h.centres), [...centresSeen].join(','));
      for (const r of done) check(`hidden ${h.sig} ${r.file}: every class goes to itself`, r.everyClassToItself);
      for (const f of flat) check(`hidden 2222 flat ${f.L}/${f.twist}: every class goes to itself`, f.through.everyClassToItself && f.between.everyClassToItself);
    }
    // (in the table, an orbifold symbol in the words is bold, and the first "seal" links the page's definition: the
    // table stands before it, in the section placement)
    let passes = esc(h.passes).replace(/\b3333\b/g, '<b>3333</b>').replace(/\bseal\b/, '<a href="#placement-seals">seal</a>');
    if (slopes.length) {
      const cls = slopes.map((s) => `${s.classes} classes: ${centresOnClass(s).map((c) => `${c.classes} through ${c.through}`).join(', ')}`);
      passes += ` <small>(slope stud${slopes.length > 1 ? 'ies' : 'y'}: ${esc(cls.join('; '))})</small>`;
      for (const s of slopes) check(`hidden ${h.sig} ${s.file}: crossings at centres are the common centres, crossings elsewhere come in pairs`, s.crossingsAtCentresNotEqualCommonCentres === 0 && s.pairsWithOddCrossingsElsewhere === 0);
    }
    // a symbol is typeset as one (∗, ∞); words such as "2222 of half the lattice" stay words
    const isSym = /^[0-9*∗∞ifox]+$/.test(h.larger);
    const largerText = isSym ? orbText(h.larger.replace(/∞/g, 'i').replace(/∗/g, '*')) : h.larger;
    // (bold, as orbifold symbols are in running text: the whole symbol, or the one that starts "2222 of half the
    // lattice" and "fff and a reflection"; "its own" and "—" stay plain)
    const symHead = /^([0-9∗∞×fo]+)(\s.*)?$/.exec(largerText);
    const larger = symHead ? `<b>${esc(symHead[1])}</b>${esc(symHead[2] || '')}` : esc(largerText);
    const idx = h.index === null ? '' : complete ? String(h.index) : `≥ ${h.index}`;
    const ctr = h.index === null ? '' : h.centres === 0 ? '0' : complete ? String(h.centres) : `${h.centres} found`;
    rows.push(`<tr><th scope="row">${orb(h.sig)}${h.control ? ' <small>(control)</small>' : ''}</th>${td(larger)}${td(idx, 'n')}${td(ctr, 'n')}`
      + `${td(h.index === null ? esc(note) : passes)}${td(esc(near.join('; ')) || '—')}${td(esc(wideCell) || '—')}${td(esc(sweepCell) || '—')}`
      + `${td(h.tags.map(tag).join(' '))}</tr>`);
    hiddenFacts.surfaces[h.sig] = { symbol: orbText(h.sig), larger: ['—', 'its own'].includes(h.larger) ? null : largerText, index: h.index,
      index_is_lower_bound: h.index !== null && !complete, rotations_index: h.rot || h.index, hidden_centres: h.centres, passes: h.passes,
      states_whole: whole.length + (wide ? wide.whole : 0) + (sweep ? sweep.whole : 0) + flatStates(flat), states_capped: capped.length + (wide ? wide.capped : 0),
      sweep: sweep ? { states: sweep.states, whole: sweep.whole, index: sweep.index, twists_of_index: sweep.twists } : null,
      evidence: ev, status: h.tags, control: !!h.control };
  }
  const list = (f) => HID.filter((h) => !h.control && f(h)).map((h) => orbText(h.sig));
  const S = hiddenFacts.surfaces;
  const defaults = Object.fromEntries(runs.sym.filter((r) => /-default/.test(r.file)).map((r) => [r.sig, { index: r.index, rotations_index: r.indexOfRotations, hidden_centres: r.hiddenCentres }]));
  Object.assign(hiddenFacts, {
    with_hidden_rotations: list((h) => h.fam === 0), with_hidden_rotations_s: andList(list((h) => h.fam === 0)), n_with_hidden_rotations: list((h) => h.fam === 0).length,
    reflection_only: list((h) => h.fam === 1), reflection_only_s: andList(list((h) => h.fam === 1)),
    generic: list((h) => h.fam === 2), generic_s: andList(list((h) => h.fam === 2)), n_generic: list((h) => h.fam === 2).length,
    sweep_3333: S['3333'].sweep, sweep_o3: S.o3.sweep,
    default_states: defaults,
  });
  check('hidden: the default states as the digest says (3333 16, 2223 4, 2233 4, o3 4, 22222 20)',
    defaults['3333'].index === 16 && defaults['2223'].index === 4 && defaults['2233'].index === 4 && defaults.o3.index === 4 && defaults['22222'].index === 20, JSON.stringify(defaults));
  const caption = 'Hidden symmetry. At a generic shape (Lengths and Twists away from special values) the lines of the page\'s classes are kept by a group larger than the surface\'s own, '
    + 'of the index given. Hidden centres: the centres of its half turns that are not in the surface\'s group, counted per fundamental domain of the surface. '
    + 'Every simple class goes to itself under it, so bands and colours by class keep it too. '
    + `${tag('proved')}: the larger group exists at every shape, by Singerman's list of pairs (1972; read where it is reproduced, by Broughton, Shaska and Wootton 2018 and by Costa and Parlier 2008) `
    + 'for the orientable rows and the five generic orientable ones; by the cross-ratio of four points for <b>∞∞∞∞</b>; by the elliptic involution of a one-holed torus for <b>of</b> (the survey of Tan, Wong and Zhang 2006, section 2); '
    + 'by the table of normal NEC pairs of Bujalance, Cirre and Conder 2015 for <b>33∗</b> and <b>o∗</b>. The four generic crowned rows rest on a criterion quoted by Artebani, Quispe and Reyes 2017 and one state each. '
    + `${tag('computed')}: the whole symmetry group of the lines, found by the research scripts copied into research/hidden-symmetry. `
    + 'The three columns of states count those searched whole: near the default (one state a seed, every Length within a quarter of the page\'s default, every Twist within ±0.35), '
    + 'the wide range (Lengths 1 to 4.2, Twists −0.5 to 0.5; at the states not counted no two lines cross near the middle, so there is nothing to test) '
    + 'and, for <b>3333</b> and <b>o3</b>, a sweep of the one cut (33 Lengths from 0.6 to 7 by 41 Twists, the three shortest classes). '
    + 'Capped: the search reached radius 2.7 only (cusps, funnels, and <b>oo</b> with widely drawn cuffs), so the index found is a lower bound, shown as ≥. '
    + 'The rows of index 1 have index 1 at every state tried. '
    + `The indices agree with the areas ${nowrap('(\\(\\chi = \\text{index} \\cdot \\chi\'\\)).')} `
    + `At the page's default states the lines have more symmetry still, of the shape and not hidden: <b>3333</b> index ${defaults['3333'].index}, <b>22222</b> index ${defaults['22222'].index}.`;
  write(T_DIR, 'hidden.html', tableHTML({ caption,
    head: [{ html: 'Surface' }, { html: 'Group of the lines' }, { html: 'Index', n: 1 }, { html: 'Hidden<br>centres', n: 1 }, { html: 'What passes through the centres' },
      { html: 'States near the default' }, { html: 'Wide range' }, { html: 'Length–Twist sweep' }, { html: 'Status' }],
    rows }));
  write(F_DIR, 'hidden.json', JSON.stringify(hiddenFacts, null, 1) + '\n');
}

// =================================================================================================================
// (e) references
// =================================================================================================================
function parseBib(text) {
  const out = [];
  let cur = null;
  for (const line of text.split('\n')) {
    const head = line.match(/^@(\w+)\{([^,]+),\s*$/);
    if (head) { cur = { type: head[1], key: head[2] }; out.push(cur); continue; }
    const f = line.match(/^\s+(\w+)\s*=\s*\{(.*)\},?\s*$/);
    if (f && cur) cur[f[1]] = f[2];
    if (/^\}\s*$/.test(line)) cur = null;
  }
  return out;
}
const bib = parseBib(readText('literature/references.bib'));
check('references: 81 entries read from references.bib', bib.length === 81, String(bib.length));
const TOPICS = { 1: 'Symmetry of woven fabrics', 2: 'Layer groups', 3: 'Weaves on hyperbolic surfaces and in space', 4: 'Alternating links',
  5: 'Singerman\'s list and hidden half turns', 6: 'Simple closed geodesics', 7: 'The Symmetries of Things' };
const LEVEL = { 'full text': 'full text opened', abstract: 'abstract only', 'fetch tool': 'a summarising tool\'s account only', 'contents only': 'table of contents only',
  'registry only': 'not opened: bibliographic record only', 'not opened': 'not opened' };
const initials = (first) => first.split(/\s+/).filter(Boolean).map((w) => w.replace(/^(.)[^.\s-]*(-?)(.?).*$/, (m, a, dash, b) => a + '.' + (dash ? '-' + b + '.' : ''))).join(' ');
function authorsOf(s) {
  const eds = /\s*\((editors|eds\.?)\)\s*$/.test(s);
  const names = s.replace(/\s*\((editors|eds\.?)\)\s*$/, '').split(/\s+and\s+/).map((a) => { const [last, first] = a.split(/,\s*/); return first ? `${initials(first)} ${last}` : last; });
  return (names.length > 4 ? `${names.slice(0, 3).join(', ')} et al.` : names.join(', ')) + (eds ? ' (editors)' : '');
}
const labelOf = {};
for (const e of bib) { const last = e.author.replace(/\s*\((editors|eds\.?)\)\s*$/, '').split(/\s+and\s+/).map((a) => a.split(',')[0]); labelOf[e.key] = `${last.length > 2 ? last[0] + ' et al.' : last.join(' and ')} ${e.year}`; }
const pagesOf = (p) => (/--$/.test(p) ? `${p.replace(/--$/, '')} (last page not recorded)` : p.replace(/--/g, '–'));
/** escaped text that may break after a slash, a colon or an underscore (a file path or an arXiv number would
 *  otherwise hold its column as wide as itself) */
const brk = (s) => esc(s).replace(/([/:_])(?=\S)/g, '$1<wbr>');
const titleOf = (t) => t.replace(/(^|\s)-(?=\w)/g, `$1${MINUS}`);
function whereOf(e) {
  if (e.journal) return `${esc(e.journal)}${e.volume ? ` ${esc(e.volume)}` : ''}${e.number ? ` (${esc(e.number)})` : ''}${e.pages ? `, ${esc(pagesOf(e.pages))}` : ''}`;
  if (e.booktitle) return esc(e.booktitle) + (e.pages ? `, ${esc(pagesOf(e.pages))}` : '');
  if (e.publisher) return esc(e.publisher);
  if (e.arxiv) return `preprint, ${brk(`arXiv:${e.arxiv}`)}`;
  return /wikipedia/i.test(e.url || '') ? 'Wikipedia' : 'preprint';
}
function linkOf(e) {
  if (e.doi) return `<a href="https://doi.org/${esc(e.doi)}">doi</a>`;
  if (e.arxiv) return `<a href="https://arxiv.org/abs/${esc(e.arxiv)}">arXiv</a>`;
  let u = (e.url || '').split(/\s/)[0];
  const wiki = u.match(/^https:\/\/en\.wikipedia\.org\/w\/index\.php\?title=([^&]+)&action=raw$/);
  if (wiki) u = `https://en.wikipedia.org/wiki/${wiki[1]}`;          // the article, not the raw wikitext the agent read
  if (!/^https?:\/\//.test(u)) return '';
  // a short word for the link (a link does not wrap, so a long host name would hold the column wide)
  const host = new URL(u).hostname.replace(/^www\./, '');
  const word = /bridgesmathart/.test(host) ? 'Bridges' : /wikipedia/.test(host) ? 'Wikipedia' : host === 'github.com' ? 'GitHub' : /\.pdf$/i.test(u) ? 'pdf' : host;
  return `<a href="${esc(u)}">${esc(word)}</a>`;
}
function readOf(e) {
  const said = (e.note || '').split(/(?<=\.)\s+/).filter((x) => /\bread\b/i.test(x) && !/\.(txt|py|md|json|html)\b/.test(x) && !/was not read|were not opened/i.test(x))
    .map((x) => x.replace(/\b([A-Z][A-Za-z]*\d{2}[a-z]?)\b/g, (m) => labelOf[m] || m));
  return `${esc(LEVEL[e.opened] || e.opened)}${said.length ? `<br><small>${esc(said.join(' '))}</small>` : ''}`;
}
// what the other research steps read, or name without having opened, that is not in references.bib
// (math/hidden-symmetry/report.md sections 1.2, 1.3 and 9; math/characters/report.md section 10; for the colour
// research, research/colour/check_machado.py and logs/sources/machado.html, the authors' page as fetched)
const EXTRA = [
  { key: 'hidden', fam: 'Read by the hidden-symmetry research, not in the bibliography', items: [
    { authors: 'S. A. Broughton, T. Shaska, A. Wootton', year: '2018', title: 'On automorphisms of algebraic curves', where: 'preprint, arXiv:1807.02742',
      link: 'https://arxiv.org/abs/1807.02742', text: 'arXiv', read: 'full text opened', said: 'Theorem 24 and Table 2 (Singerman\'s list, cases N1 to N8 and T1 to T11) read.' },
    { authors: 'A. F. Costa, H. Parlier', year: '2008', title: 'Applications of a theorem of Singerman about Fuchsian groups', where: 'preprint dated 4 July 2008; journal reference not checked',
      link: '', read: 'full text opened', said: 'Theorem 2.1 and Table 2.1 read.' },
    { authors: 'S. P. Tan, Y. L. Wong, Y. Zhang', year: '2006', title: 'A survey of length series identities for surfaces, 3-manifolds and representation varieties',
      where: 'preprint, arXiv:math/0607107', link: 'https://arxiv.org/abs/math/0607107', text: 'arXiv', read: 'full text opened',
      said: 'Section 2 read (the sketch of proof of Corollary 2.3 and Theorem 2.4).' },
    { authors: 'E. Bujalance, F. J. Cirre, M. D. E. Conder', year: '2015', title: 'Extensions of finite cyclic group actions on bordered surfaces',
      where: 'Revista Matemática Iberoamericana 31, 349–372', link: '', read: 'full text opened', said: 'Table 1 (13 of the 36 normal NEC pairs) read.' },
  ] },
  { key: 'data', fam: 'Data read by the layer-group research', items: [
    { authors: 'spglib', year: '', title: 'src/spg_database.c, branch develop: the operations of the 80 layer groups', where: 'software', link: 'https://github.com/spglib/spglib', text: 'GitHub',
      read: 'opened', said: 'Its layer groups compared with PyXtal\'s, symbol by symbol.' },
    { authors: 'PyXtal', year: '', title: 'pyxtal/database/layer.csv and symbols.json, branch master: the 80 layer groups', where: 'software', link: 'https://github.com/qzhu2017/PyXtal', text: 'GitHub',
      read: 'opened', said: '' },
  ] },
  { key: 'colour', fam: 'Used by the colour research, not in the bibliography', items: [
    { authors: 'G. M. Machado, M. M. Oliveira, L. A. F. Fernandes', year: '2009', title: 'A physiologically-based model for simulation of color vision deficiency',
      where: 'IEEE Transactions on Visualization and Computer Graphics 15 (6), 1291–1298', link: 'https://doi.org/10.1109/TVCG.2009.113', text: 'doi',
      read: 'not opened; the authors\' page opened',
      said: 'The citation and the matrices of the three dichromacies read on the authors\' page; palette.py\'s matrices at severity 1 match it entry for entry, in order and sign (check_machado.py).' },
  ] },
  { key: 'named', fam: 'Named in the research notes, not opened', items: [
    { authors: 'H. C. Wilkie', year: '1966', title: 'On non-Euclidean crystallographic groups', where: 'Mathematische Zeitschrift 91, 87–102', link: '', read: 'not opened', said: 'Cited from memory for the standard presentation of the groups.' },
    { authors: 'A. M. Macbeath', year: '1967', title: 'The classification of non-Euclidean plane crystallographic groups', where: 'Canadian Journal of Mathematics 19, 1192–1205', link: '', read: 'not opened', said: 'Cited from memory.' },
    { authors: 'E. Bujalance', year: '1982', title: 'Normal N.E.C. signatures', where: 'Illinois Journal of Mathematics 26, 519–530', link: '', read: 'not opened', said: 'The full list of 36 normal pairs; 13 of them read in Bujalance, Cirre and Conder 2015.' },
    { authors: 'J. L. Estévez, M. Izquierdo', year: '2006', title: 'the pairs of NEC signatures that are not normal (title not recorded)', where: '', link: '', read: 'not opened', said: '' },
    { authors: 'E. Bujalance, F. J. Cirre, J. M. Gamboa, G. Gromadzki', year: '', title: 'a book on symmetries of compact Riemann surfaces (title not recorded)', where: '', link: '', read: 'not opened',
      said: 'Its maximality criterion read as quoted by Artebani, Quispe and Reyes 2017.' },
    { authors: 'G. McShane', year: '2006', title: 'a paper on Weierstrass points (title not recorded)', where: 'Annales Academiæ Scientiarum Fennicæ Mathematica 31', link: '', read: 'not opened', said: 'Cited by Tan, Wong and Zhang.' },
    { authors: 'B. Grünbaum, G. C. Shephard', year: '', title: 'Tilings and Patterns', where: '', link: '', read: 'not opened', said: 'Its Table 8.2.1 used through this repository\'s transcription.' },
  ] },
];
{
  const rows = [];
  const byTopic = {};
  for (const e of bib) (byTopic[e.topic] = byTopic[e.topic] || []).push(e);
  const levels = {};
  for (const e of bib) levels[e.opened] = (levels[e.opened] || 0) + 1;
  for (const k of Object.keys(TOPICS)) {
    const list = (byTopic[k] || []).slice().sort((a, b) => Number(a.year) - Number(b.year) || a.author.localeCompare(b.author));
    rows.push(family(6, esc(TOPICS[k])));
    for (const e of list) {
      const title = e.type === 'book' ? `<i>${esc(titleOf(e.title))}</i>` : esc(titleOf(e.title));
      rows.push(`<tr><th scope="row">${esc(authorsOf(e.author))}</th>${td(esc(e.year), 'n')}${td(title)}${td(whereOf(e))}${td(linkOf(e))}${td(readOf(e))}</tr>`);
    }
  }
  for (const f of EXTRA) {
    rows.push(family(6, esc(f.fam)));
    for (const x of f.items) {
      const title = /^Tilings and Patterns$/.test(x.title) ? `<i>${esc(x.title)}</i>` : brk(x.title);
      rows.push(`<tr><th scope="row">${esc(x.authors)}</th>${td(esc(x.year), 'n')}${td(title)}${td(brk(x.where))}`
        + `${td(x.link ? `<a href="${esc(x.link)}">${esc(x.text)}</a>` : '')}${td(`${esc(x.read)}${x.said ? `<br><small>${esc(x.said)}</small>` : ''}`)}</tr>`);
    }
  }
  check('references: every topic named', bib.every((e) => TOPICS[e.topic]));
  check('references: every entry has a known level', bib.every((e) => LEVEL[e.opened]), [...new Set(bib.map((e) => e.opened))].join(','));
  check('references: the bib has no key twice', new Set(bib.map((e) => e.key)).size === bib.length);
  const notOpened = (levels['not opened'] || 0) + (levels['registry only'] || 0);
  const nX = (key) => EXTRA.find((f) => f.key === key).items.length;
  check('references: the extra families as the caption names them', EXTRA.map((f) => f.key).join(' ') === 'hidden data colour named' && nX('colour') === 1);
  const caption = `The references, and what was read of each. ${bib.length} come from the literature survey: ${levels['full text']} with the full text opened `
    + `(the small print says which parts were read, where the survey recorded it), ${levels['contents only']} with the table of contents only, ${levels.abstract} with the abstract only, `
    + `${levels['fetch tool']} known only through a summarising tool, and ${notOpened} not opened (${levels['registry only']} of them seen as a bibliographic record). `
    + `Then come ${nX('hidden')} papers and ${nX('data')} data sources that the other research steps read; one paper whose matrices the colour research took from its authors' page, `
    + `the paper itself not opened; and ${nX('named')} works the research notes name without having opened them. `
    + 'A claim on this page rests only on what was read; a work marked "not opened" is cited from another source.';
  write(T_DIR, 'references.html', tableHTML({ caption,
    head: [{ html: 'Authors' }, { html: 'Year', n: 1 }, { html: 'Title' }, { html: 'Where' }, { html: 'Link' }, { html: 'Opened, and what was read' }], rows }));
}

// ---- report -----------------------------------------------------------------------------------------------------
const bad = checks.filter((c) => !c.ok);
console.log(`checks: ${checks.length} (${checks.filter((c) => c.cross).length} of them one research source against the other), failed: ${bad.length}`);
for (const c of bad) console.log(`  FAILED ${c.what}${c.detail ? ': ' + c.detail : ''}`);
console.log('written:', Object.entries(weights).map(([k, v]) => `${k} ${nf(v)} B`).join(', '));
if (bad.length) process.exitCode = 1;
