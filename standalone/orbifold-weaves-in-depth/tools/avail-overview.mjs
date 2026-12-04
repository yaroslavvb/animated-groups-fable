#!/usr/bin/env node
// tools/avail-overview.mjs — the overview of "What is available for which group" on one screen: a row for each group
// the page offers, a column for each way of placing, interlacing or colouring the bands that was read surface by
// surface, one mark a cell.
//
//   node tools/avail-overview.mjs        (from anywhere; it reads and writes under this study; well under a second)
//
// Reads data/facts/avail.json (written by tools/availability.mjs): each row's cells in words (placement.*,
// interlacing.*) and, where a rule below needs them, the raw values beside them (features, hidden, characters,
// census, sweep, states[] at d, s1, s2). It reads no other facts file: census.json's pageList and characters.json are
// in avail.json already (rows[].census, rows[].characters), and the five-feature cycle of figures/five-fail.json is in
// the words of interlacing.cycle (I3 marks it –: it is another rule than the colour cycle of three types, and the
// section's text reports it). Writes
//   data/tables/avail-overview.html   one <table> (caption first; no slot in it), and
//   data/facts/avail-overview.json    for each column the counts of its marks, strings ready for a slot (for instance
//                                     {{avail-overview.columns.I3.readyYes}} = "3 of 27"), its rule in words, where
//                                     avail.json's disagreements touch it; and every row's marks.
// The same input gives the same bytes.
//
// The marks (● yes, ◐ in part, ○ no, – does not apply, nc not computed) and the rules, one a column, are those of
// tools/avail-marks.mjs (MARKS, COLUMNS, marksOf), which tools/availability.mjs reads too: each cell of its tables
// surface by surface that a column summarises takes the same mark as its dot, so the overview and those tables never
// disagree. A cell whose words fit no rule, or whose words and raw values disagree, stops the tool with the row and
// the column: no mark is a default. A mark may have a count beside it only where it says what the mark cannot (here
// only C1: the number of types).
// A cell is <td class="k-y|k-p|k-n|k-a|k-c"> (yes, part, no, na, nc) holding the mark's words for a screen reader in a
// <span class="vh">; page.css draws the mark from the class (and writes its glyph under forced colours). The caption's
// key draws the same marks from <span class="mk k-…">, the glyph inside for a reader without the stylesheet.
//
// Codes and short names are the strategy tables' own (data/tables/placement.html P1 to P9, interlacing.html I0 to I7,
// colour.html C0 to C7, which build/assemble.mjs copies there): the tool reads the names from those tables, checks
// that each code still names the same way (the `means` pattern), and stops if one does not, so that a renumbering is
// followed by hand, not by accident. Without those files it keeps the names written in tools/avail-marks.mjs and says
// so. I0 and C0 hold on every group, and P8, P9 and C2 to C7 were not read surface by surface: they have no column.
// Each group's head links its strategy table: #placement-rules, #interlacing-rules, #colour-rules (the ids of their
// boxes in the placement, interlacing and colour sections).
//
// The rows, by kind of orbifold (each a tr.family band): four-point spheres (flat 2222 last, marked flat), five or
// six point features, three (the triangle groups), handles, mirrors, funnels. Every row of avail.json exactly once.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// the marks and the rules, one a column: tools/avail-marks.mjs (tools/availability.mjs reads the same)
import { Stop, MARKS, ORDER, COLUMNS, marksOf, fourPoint, onlyPoints, FLAT } from './avail-marks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AVAIL = 'data/facts/avail.json';
const OUT_TABLE = 'data/tables/avail-overview.html';
const OUT_FACTS = 'data/facts/avail-overview.json';

/** Rows by kind of orbifold, in the order of the overview; a family band each. */
const FAMILIES = [
  { key: 'four', name: 'Four-point spheres', sigs: ['3333', '2233', '2223', '2345', 'iiii', '2222'], is: (f) => fourPoint(f) },
  { key: 'more', name: 'Five or six point features', sigs: ['22222', '33333', '234567', '222222'], is: (f) => onlyPoints(f) && f.points >= 5 },
  { key: 'three', name: 'Three point features: the triangle groups', sigs: ['237', '23i'], is: (f) => onlyPoints(f) && f.points === 3 },
  { key: 'handles', name: 'Handles', sigs: ['o3', 'o33', 'oo', 'o2222'], is: (f) => f.handles > 0 && !f.mirrors && !f.funnels },
  { key: 'mirrors', name: 'Mirrors', sigs: ['333*', '33*', '23**', 'o*', '33*23', '22*22', '22*i'], is: (f) => f.mirrors > 0 && !f.funnels },
  { key: 'funnels', name: 'Funnels', sigs: ['22f', 'of', 'fff', '222f'], is: (f) => f.funnels > 0 },
];
// each group's head links its strategy table, by the id of the table's box in its section
const GROUPS = [
  { key: 'placement', name: 'Placement', href: '#placement-rules' },
  { key: 'interlacing', name: 'Interlacing', href: '#interlacing-rules' },
  { key: 'colour', name: 'Colour', href: '#colour-rules' },
];

// ---------------------------------------------------------------------------------------------------------------
// read, check, mark

const A = JSON.parse(fs.readFileSync(path.join(ROOT, AVAIL), 'utf8'));
const notes = [];
try {
  if (!Array.isArray(A.rows) || !A.rows.length) throw new Stop(`${AVAIL} has no rows`);
  const bySig = new Map(A.rows.map((r) => [r.sig, r]));
  if (bySig.size !== A.rows.length) throw new Stop(`${AVAIL}: a surface stands in two rows`);
  const listed = FAMILIES.flatMap((F) => F.sigs);
  const twice = listed.filter((s, i) => listed.indexOf(s) !== i);
  if (twice.length) throw new Stop(`the families list ${twice.join(', ')} twice`);
  const missing = A.rows.map((r) => r.sig).filter((s) => !listed.includes(s)), extra = listed.filter((s) => !bySig.has(s));
  if (missing.length || extra.length) throw new Stop(`the families and ${AVAIL} disagree: ${missing.length ? `not in a family: ${missing.join(', ')}` : ''}${extra.length ? ` not in avail.json: ${extra.join(', ')}` : ''}`);
  for (const F of FAMILIES) for (const s of F.sigs) if (!F.is(bySig.get(s).features)) throw new Stop(`${s} is not of the family "${F.name}" by its features`);

  // codes and short names: the strategy tables' own (a no-break space there stays one here)
  const fromTables = {};
  for (const t of ['placement', 'interlacing', 'colour']) {
    const f = path.join(ROOT, 'data', 'tables', t + '.html');
    if (!fs.existsSync(f)) { notes.push(`no data/tables/${t}.html: the ${t} names are the ones written in the tool`); continue; }
    const html = fs.readFileSync(f, 'utf8');
    for (const m of html.matchAll(/<th scope="row">([PIC]\d) ([^<]+)<\/th>/g)) fromTables[m[1]] = m[2].trim().replace(/&#39;|&rsquo;/g, "'").replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&');
  }
  for (const c of COLUMNS) {
    if (!c.table) continue;
    const t = fromTables[c.code];
    if (t === undefined) { if (Object.keys(fromTables).some((k) => k[0] === c.code[0])) throw new Stop(`the ${c.table} table has no row ${c.code}: a code there has changed; follow it in COLUMNS`); continue; }
    if (!c.means.test(t)) throw new Stop(`the ${c.table} table's ${c.code} is now "${t}", which does not read as ${c.means}: a code there has changed; follow it in COLUMNS`);
    if (t !== c.name) notes.push(`${c.code}: the ${c.table} table now names it "${t}" (written here: "${c.name}"); the head follows the table`);
    c.name = t;
  }

  // the marks (tools/avail-marks.mjs: the same rules give the dots of the tables surface by surface)
  for (const r of A.rows) r.marks = marksOf(r);
} catch (e) {
  if (e instanceof Stop) { console.error('avail-overview: STOP: ' + e.message); process.exit(1); }
  throw e;
}

// ---------------------------------------------------------------------------------------------------------------
// the table

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A signature as the page shows it: ∗ for *, ∞ for i. */
const show = (sig) => sig.replace(/\*/g, '∗').replace(/i/g, '∞');
const href = (sig) => `../fenchel-nielsen-cut.html#k=${sig}&amp;print=weave`;
const bySig = new Map(A.rows.map((r) => [r.sig, r]));
const isChip = (sig) => (A.chips || []).includes(sig);
const NCOL = 1 + COLUMNS.length;
// the last column of each group but the last draws a darker line after it
const groupEnd = new Set(GROUPS.slice(0, -1).map((g) => COLUMNS.filter((c) => c.group === g.key).at(-1).key));
const vh = (s) => `<span class="vh">${s}</span>`;
/** a mark in the caption's key: drawn by page.css from its class, as in a cell; the glyph inside shows without the stylesheet */
const keyMark = (m) => `<span class="mk ${MARKS[m].cls}" aria-hidden="true">${MARKS[m].glyph}</span>`;
// the chip mark of the tables surface by surface (tools/availability.mjs), coloured by page.css (table.overview .chip-mark)
const CHIP = '<span class="chip-mark" aria-hidden="true">◆</span>';

/** a cell: its class draws the mark; its words, for a screen reader, in .vh; a count beside the mark where there is one */
function cellHtml(c, v) {
  const count = v.count ? `<span class="ct" aria-hidden="true">${esc(v.count)}</span>` : '';
  const said = (v.said ? `, ${v.said}` : '') + (v.count ? `, ${esc(v.count)} types` : '');
  return `<td class="${MARKS[v.m].cls}${groupEnd.has(c.key) ? ' gend' : ''}">${vh(MARKS[v.m].words + said)}${count}</td>`;
}
function rowHead(r) {
  const chip = isChip(r.sig) ? `${CHIP}${vh(', a chip of the page')}` : '';
  const flat = r.sig === FLAT ? ` <span class="flat">flat</span>` : '';
  return `<th scope="row"><a href="${href(r.sig)}"><b>${esc(show(r.sig))}</b></a>${chip}${flat}</th>`;
}

// columns in three groups (scope="colgroup" on the band of the head names them)
const colgroups = `<colgroup><col class="sig"></colgroup>${GROUPS.map((g) => `<colgroup span="${COLUMNS.filter((c) => c.group === g.key).length}"></colgroup>`).join('')}`;
// the head: the band of groups; the codes and short names (over two columns for I5); I5's two subheads
const headGroups = `<tr class="groups"><th scope="col" rowspan="3">surface</th>${GROUPS.map((g) => {
  const n = COLUMNS.filter((c) => c.group === g.key).length;
  return `<th scope="colgroup"${n > 1 ? ` colspan="${n}"` : ''}${g.key !== GROUPS.at(-1).key ? ' class="gend"' : ''}><a href="${g.href}">${g.name}</a></th>`;
}).join('')}</tr>`;
const headCodes = [], headSubs = [], footCodes = [];
for (const c of COLUMNS) {
  const label = `<span class="code">${esc(c.code)}</span> <span class="nm">${esc(c.name)}</span>`;
  const run = c.sub ? COLUMNS.filter((d) => d.code === c.code && d.sub) : [c];
  const end = groupEnd.has(run.at(-1).key) ? ' class="gend"' : '';
  if (run[0] === c) footCodes.push(`<td${run.length > 1 ? ` colspan="${run.length}"` : ''}${end}>${esc(c.code)}</td>`);
  if (c.sub) {
    if (run[0] === c) headCodes.push(`<th scope="col"${run.length > 1 ? ` colspan="${run.length}"` : ''}${end}>${label}</th>`);
    headSubs.push(`<th scope="col" class="sub${groupEnd.has(c.key) ? ' gend' : ''}">${esc(c.sub)}</th>`);
  } else headCodes.push(`<th scope="col" rowspan="2"${end}>${label}</th>`);
}
const thead = `<thead>\n    ${headGroups}\n    <tr class="codes">${headCodes.join('')}</tr>\n    <tr class="subs">${headSubs.join('')}</tr>\n  </thead>`;
// the codes again under the last row, so that a column's code is in sight at the foot of the table (a screen reader
// has them in the head)
const tfoot = `<tfoot aria-hidden="true">\n    <tr class="codes"><td></td>${footCodes.join('')}</tr>\n  </tfoot>`;

const tbodies = FAMILIES.map((F) => {
  const rows = F.sigs.map((s) => bySig.get(s)).map((r) => `<tr>${rowHead(r)}${COLUMNS.map((c) => cellHtml(c, r.marks[c.key])).join('')}</tr>`);
  return `<tbody>\n    <tr class="family"><th colspan="${NCOL}" scope="rowgroup">${esc(F.name)}</th></tr>\n    ${rows.join('\n    ')}\n  </tbody>`;
}).join('\n  ');

const key = ORDER.map((m) => `${keyMark(m)} ${MARKS[m].key}`).join('; ');
const caption = `Each group the page offers (<span class="chip-mark">◆</span> its chips) against each way of the placement, interlacing and colour tables that was read surface by surface, by its code there (I0 and C0 hold on every group; for P8, P9 and C2 to C7, see the tables): `
  + `${key}. GP: general position, at most two lines through a point (not a row of the tables). I5 on the orbifold: some alternating weave, by the characters. `
  + `C1: beside ◐, the number of types, against the page's 8 hues. Flat <b>2222</b>: its lines through the cone points, as the page draws them, and half way between, each read at one shape, which the tables surface by surface name.`;

const table = `<table class="overview" id="avail-overview">
  <caption>${caption}</caption>
  ${colgroups}
  ${thead}
  ${tbodies}
  ${tfoot}
</table>
`;
if (/\{\{|<!--/.test(table)) { console.error('avail-overview: STOP: the table would hold a slot or a comment'); process.exit(1); }

// ---------------------------------------------------------------------------------------------------------------
// the facts

const N = A.rows.length;
const listOf = (sigs) => (sigs.length ? sigs.map(show).join(', ') : 'none');
const columns = {};
for (const c of COLUMNS) {
  const counts = Object.fromEntries(ORDER.map((m) => [m, 0]));
  const where = Object.fromEntries(ORDER.map((m) => [m, []]));
  for (const F of FAMILIES) for (const s of F.sigs) { const m = bySig.get(s).marks[c.key].m; counts[m]++; where[m].push(s); }
  const applies = N - counts.na;
  const cap = (m) => m[0].toUpperCase() + m.slice(1);
  const byFamily = Object.fromEntries(FAMILIES.map((F) => {
    const k = Object.fromEntries(ORDER.map((m) => [m, F.sigs.filter((s) => bySig.get(s).marks[c.key].m === m).length]));
    return [F.key, { ...k, rows: F.sigs.length }];
  }));
  columns[c.key] = {
    code: c.code, ...(c.sub ? { sub: c.sub } : {}), name: c.name, group: c.group, reads: c.reads, rule: c.rule,
    ...(c.detail ? { detail: c.detail } : {}),
    counts, applies,
    ready: ORDER.filter((m) => counts[m]).map((m) => `${counts[m]} ${MARKS[m].glyph}`).join(', '),
    ...Object.fromEntries(ORDER.map((m) => [`ready${cap(m)}`, `${counts[m]} of ${N}`])),
    readyApplies: `${applies} of ${N}`,
    readyYesOfApplies: `${counts.yes} of ${applies}`,
    where: Object.fromEntries(ORDER.map((m) => [m, listOf(where[m])])),
    byFamily,
  };
}
// avail.json's disagreements, by the column whose mark they touch (the mark follows tools/availability.mjs's value)
// (classes in sight at s1 or s2 touch no mark: P1 reads d alone; nor does 23∗∗'s hidden half turn at d, since P4 is
// marked by what the group has, which 23∗∗ lacks)
const TOPICS = [
  [/simple classes in sight at d|^\S+ d: classes in sight$/, ['P1']], [/general position|most lines through one point/, ['GP', 'I5-sight']],
  [/seals at d/, ['P5']], [/mirror classes at d/, ['P6']], [/cyclic rule/, ['I3', 'P2']],
  [/^tiers under the sliders/, ['I2']], [/^wovenPair under the sliders/, ['I7']], [/everything in sight alternating/, ['I5-sight']],
];
const touched = Object.fromEntries(COLUMNS.map((c) => [c.key, []]));
const untouched = [];
(A.disagreements || []).forEach((d, i) => {
  const hit = TOPICS.filter(([re]) => re.test(d.what)).flatMap(([, ks]) => ks);
  if (!hit.length) untouched.push(i + 1);
  for (const k of hit) touched[k].push({ item: i + 1, what: d.what, a: d.a.value, b: d.b.value });
});
for (const c of COLUMNS) {
  columns[c.key].disagreements = touched[c.key];
  columns[c.key].readyDisagreements = String(touched[c.key].length);
}
const elsewhereWhy = ['classes in sight at s1 or s2, which no mark here reads'];
if (untouched.some((i) => /hidden half turns/.test(A.disagreements[i - 1].what))) elsewhereWhy.push('hidden half turns at a default state alone, which P4 does not read (it is marked by what the group has)');

const facts = {
  what: `the overview of what each group allows: a mark for each of the ${N} rows of ${AVAIL} (the ${(A.rows23 || []).length} surfaces of the audit and the ${(A.extraChips || []).length} other chips of the page) and each way of placing, interlacing or colouring that was read surface by surface`,
  tool: 'tools/avail-overview.mjs (its rules: tools/avail-marks.mjs, which also gives the dots of the tables surface by surface)',
  reads: `${AVAIL} (tools/availability.mjs): rows[].placement and rows[].interlacing in words; rows[].features, hidden, characters, census, sweep and states[] where a rule needs them`,
  table: OUT_TABLE,
  marks: Object.fromEntries(ORDER.map((m) => [m, { glyph: MARKS[m].glyph, words: MARKS[m].words, meaning: MARKS[m].long }])),
  countBeside: 'C1 only: beside ◐, the number of types (more than the page\'s 8 hues)',
  rows: N,
  readyRows: String(N),
  readyColumns: String(COLUMNS.length),
  // the chips: the surfaces with a button of their own on the Fenchel–Nielsen page (avail.json chips)
  readyChips: String((A.chips || []).length),
  order: COLUMNS.map((c) => c.key),
  families: FAMILIES.map((F) => ({ key: F.key, name: F.name, rows: F.sigs, shown: listOf(F.sigs), readyRows: String(F.sigs.length) })),
  columns,
  totals: Object.fromEntries(ORDER.map((m) => [m, COLUMNS.reduce((s, c) => s + columns[c.key].counts[m], 0)])),
  disagreements: 'avail.json keeps both values of each (disagreements[item - 1]: what, a and b with their sources); each column lists those about what it reads (a, b: the two values), and its mark follows tools/availability.mjs',
  disagreementsElsewhere: { items: untouched, why: elsewhereWhy.join('; ') },
  notes,
  cells: FAMILIES.flatMap((F) => F.sigs.map((s) => {
    const r = bySig.get(s);
    return {
      sig: s, text: show(s), family: F.key, chip: isChip(s), flat: s === FLAT,
      marks: Object.fromEntries(COLUMNS.map((c) => [c.key, r.marks[c.key].m])),
      why: Object.fromEntries(COLUMNS.map((c) => [c.key, r.marks[c.key].why])),
      ...(COLUMNS.some((c) => r.marks[c.key].count) ? { counts: Object.fromEntries(COLUMNS.filter((c) => r.marks[c.key].count).map((c) => [c.key, r.marks[c.key].count])) } : {}),
    };
  })),
};

fs.writeFileSync(path.join(ROOT, OUT_TABLE), table);
fs.writeFileSync(path.join(ROOT, OUT_FACTS), JSON.stringify(facts, null, 1) + '\n');

// what was written: a column a line
console.log(`wrote ${OUT_TABLE} (${Buffer.byteLength(table).toLocaleString('en-US')} bytes) and ${OUT_FACTS}`);
for (const c of COLUMNS) {
  const k = columns[c.key];
  console.log(`  ${c.key.padEnd(12)} ${ORDER.map((m) => `${MARKS[m].glyph} ${String(k.counts[m]).padStart(2)}`).join('  ')}   ${c.name}${c.sub ? ': ' + c.sub : ''}${k.disagreements.length ? `  (${k.disagreements.length} disagreement${k.disagreements.length > 1 ? 's' : ''})` : ''}`);
}
for (const n of notes) console.log('  note: ' + n);
