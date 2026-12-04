// sweep-summary.mjs — what sweep.mjs found, in one page of text and one JSON file.
//
//   node sweep-summary.mjs data/sweep-3333.jsonl [--torus]
//
// Writes <file>.summary.json beside the file and prints the summary.

import fs from 'node:fs';

const file = process.argv[2], torus = process.argv.includes('--torus') || /sweep-o/.test(file);
const UNIT = torus ? 1 : 2;
const rows = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const key = (r) => `Length ${r.len}, Twist ${r.tw}`;
const out = { file, states: rows.length, lengths: [...new Set(rows.map((r) => r.len))].length, twists: [...new Set(rows.map((r) => r.tw))].length, ms: rows.reduce((a, r) => a + r.ms, 0) };
const eqN = (N) => N && N.every((row, i) => row === null || row.every((v, j) => v === (i === j ? 0 : UNIT)));

function triple(name) {
  const t = { states: 0, errors: [], notes: {}, allPeriodsRead: 0, crossingNumbersWrong: [], notInTurn: [], partDevMax: 0, partDevWhere: null, moreThanTwoLines: [], centresTested: 0, centresPassed: 0, centresSkipped: 0, worstMiss: 0, worstMissWhere: null, minLines: Infinity, centresFailedWhere: [], halfTurnsSeen: {}, typeRuleBroken: [], closedFaces: {}, emptyFaces: {}, notCongruent: [], minAngle: Infinity, minAngleWhere: null, maxAngleMin: 0, areaMin: Infinity, areaMax: 0, sideDevMax: 0, lenMin: Infinity, lenMax: 0 };
  const whole = { states: 0, index: {}, hidden: {}, perFD: {}, atCentres: {}, incomplete: 0, notes: 0 };
  const extra = { ties: {}, notTheThreeShortest: [], capped: {}, CUT: {} };
  for (const r of rows) {
    const x = r[name];
    if (!x) continue;
    if (x.error) { t.errors.push(key(r) + ': ' + x.error); continue; }
    if (x.note) { t.notes[x.note] = (t.notes[x.note] || 0) + 1; continue; }
    t.states++;
    if (x.periods === 3) t.allPeriodsRead++;
    if (!eqN(x.N)) t.crossingNumbersWrong.push(key(r) + ' ' + JSON.stringify(x.N));
    if (!x.alternates) t.notInTurn.push(key(r));
    // (a far crossing is known less exactly: the deviation is held against 1e-6)
    if (x.partDev > t.partDevMax) { t.partDevMax = x.partDev; t.partDevWhere = key(r) + ' lens ' + x.lens.join(', '); }
    if (!x.twoLinesAtEachCrossing) t.moreThanTwoLines.push(key(r));
    t.centresTested += x.centres.tested; t.centresPassed += x.centres.passed; t.centresSkipped += x.centres.skipped;
    if (x.centres.worstMiss > t.worstMiss) { t.worstMiss = x.centres.worstMiss; t.worstMissWhere = key(r) + ' lens ' + x.lens.join(', '); }
    if (x.centres.tested) t.minLines = Math.min(t.minLines, x.centres.minLines);
    if (x.centres.passed !== x.centres.tested) t.centresFailedWhere.push(key(r) + ` (${x.centres.passed} of ${x.centres.tested}; lens ${x.lens.join(', ')})`);
    t.halfTurnsSeen[x.centres.halfTurnsSeen] = (t.halfTurnsSeen[x.centres.halfTurnsSeen] || 0) + 1;
    if (!x.centres.typeRule) t.typeRuleBroken.push(key(r));
    t.closedFaces[x.closedFaces] = (t.closedFaces[x.closedFaces] || 0) + 1;
    t.emptyFaces[x.emptyFaces] = (t.emptyFaces[x.emptyFaces] || 0) + 1;
    if (x.congruent === false) t.notCongruent.push(key(r));
    if (x.minAngle !== undefined) {
      if (x.minAngle < t.minAngle) { t.minAngle = x.minAngle; t.minAngleWhere = key(r) + ' lens ' + x.lens.join(', '); }
      t.maxAngleMin = Math.max(t.maxAngleMin, x.minAngle);
      t.areaMin = Math.min(t.areaMin, x.area); t.areaMax = Math.max(t.areaMax, x.area); t.sideDevMax = Math.max(t.sideDevMax, x.sideDev);
    }
    t.lenMin = Math.min(t.lenMin, ...x.lens); t.lenMax = Math.max(t.lenMax, ...x.lens);
    if (name === 'short') {
      extra.ties[x.ties] = (extra.ties[x.ties] || 0) + 1;
      if (!x.theThreeShortest) extra.notTheThreeShortest.push(key(r) + ' lens ' + x.lens.join(', '));
      extra.capped[x.capped] = (extra.capped[x.capped] || 0) + 1;
      extra.CUT[x.CUT] = (extra.CUT[x.CUT] || 0) + 1;
      if (x.whole) {
        if (x.whole.note) whole.notes++;
        else { whole.states++; const inc = (o, k) => { o[k] = (o[k] || 0) + 1; }; inc(whole.index, x.whole.index); inc(whole.hidden, x.whole.hidden); inc(whole.perFD, JSON.stringify(x.whole.perFD)); inc(whole.atCentres, x.whole.atCentres + ' of ' + x.whole.places); if (!x.whole.complete) whole.incomplete++; }
      }
    }
  }
  return name === 'short' ? { ...t, ...extra, whole } : t;
}
out.fixed = triple('fixed');
out.short = triple('short');

// the page's own rule
const page = { errors: [], classes: {}, byType: {}, multiplePointForetold: 0, whole: 0, index: {}, hidden: {}, perFD: {}, foretoldAndSeenDiffer: [], lminMin: Infinity, lminMax: 0 };
const foretold = (bt) => { if (!bt) return null; const c = bt.split('').map(Number); return (c[0] >= 2 && c.length >= 2) || c[0] >= 3; };
for (const r of rows) {
  const p = r.page;
  if (!p) continue;
  if (p.error) { page.errors.push(key(r) + ': ' + p.error); continue; }
  page.classes[p.classes] = (page.classes[p.classes] || 0) + 1;
  page.lminMin = Math.min(page.lminMin, p.lmin); page.lminMax = Math.max(page.lminMax, p.lmin);
  if (p.byType !== null && p.byType !== undefined) { page.byType[p.byType] = (page.byType[p.byType] || 0) + 1; if (foretold(p.byType)) page.multiplePointForetold++; }
  if (p.index !== undefined) {
    page.whole++;
    page.index[p.index] = (page.index[p.index] || 0) + 1; page.hidden[p.hidden] = (page.hidden[p.hidden] || 0) + 1;
    const pk = p.byType + ' -> ' + JSON.stringify(p.perFD); page.perFD[pk] = (page.perFD[pk] || 0) + 1;
    const seen = Object.keys(p.perFD).some((k) => Number(k) >= 3);
    if (p.byType && seen !== foretold(p.byType)) page.foretoldAndSeenDiffer.push(key(r) + ' ' + pk);
  }
}
out.page = page;
out.cov = { known: rows.filter((r) => r.cov !== null).length, min: Math.min(...rows.filter((r) => r.cov !== null).map((r) => r.cov)), max: Math.max(...rows.filter((r) => r.cov !== null).map((r) => r.cov)) };

// a map of how many classes the page shows: one row for each Length, one mark for each Twist
const lens = [...new Set(rows.map((r) => r.len))].sort((a, b) => a - b), tws = [...new Set(rows.map((r) => r.tw))].sort((a, b) => a - b);
const at = new Map(rows.map((r) => [r.len + ':' + r.tw, r]));
out.map = lens.map((l) => l.toFixed(1).padStart(4) + '  ' + tws.map((t) => { const r = at.get(l + ':' + t); if (!r || !r.page || r.page.classes === undefined) return ' '; const bt = r.page.byType; return bt && foretold(bt) ? String.fromCharCode(64 + Math.min(26, r.page.classes)) : String(Math.min(9, r.page.classes)); }).join(''));

fs.writeFileSync(file + '.summary.json', JSON.stringify(out, null, 1));
const P = (s) => console.log(s);
P(`${file}: ${out.states} states (${out.lengths} Lengths x ${out.twists} Twists), ${(out.ms / 1000).toFixed(0)} s of computing`);
P(`covering radius known (below the cap) at ${out.cov.known} states: ${out.cov.min} .. ${out.cov.max}`);
for (const name of ['fixed', 'short']) {
  const t = out[name];
  P(`\n${name === 'fixed' ? 'THE FIXED TRIPLE (followed by its words)' : torus ? 'THE THREE SHORTEST CLASSES (fresh search at each state)' : 'THE SHORTEST CLASS OF EACH TYPE (fresh search at each state)'}`);
  P(`  states read ${t.states}; errors ${t.errors.length}${t.errors.length ? ': ' + t.errors.slice(0, 3).join(' | ') : ''}; notes ${JSON.stringify(t.notes)}; lengths of the three classes from ${t.lenMin} to ${t.lenMax}`);
  P(`  a whole period of all three lines read at ${t.allPeriodsRead} states; crossing numbers other than ${UNIT} between two of the three: ${t.crossingNumbersWrong.length}${t.crossingNumbersWrong.length ? ' e.g. ' + t.crossingNumbersWrong.slice(0, 3).join(' | ') : ''}`);
  P(`  a line meets the other two classes in turn: fails at ${t.notInTurn.length} states; greatest deviation of a gap from ${torus ? 'half' : 'a quarter of'} the length: ${t.partDevMax} (${t.partDevWhere})`);
  P(`  a crossing with more than two lines: ${t.moreThanTwoLines.length} states`);
  P(`  half turns about crossings tested ${t.centresTested}, symmetries ${t.centresPassed}, not tested (too far out) ${t.centresSkipped}; each on ${t.minLines} lines at least; a line's image missed the nearest line of its class by at most ${t.worstMiss} of its normal's size (${t.worstMissWhere})${t.centresFailedWhere.length ? '; FAILED at ' + t.centresFailedWhere.slice(0, 4).join(' | ') : ''}`);
  if (!torus) P(`  different half turns seen at a state (by the cone points swapped): ${JSON.stringify(t.halfTurnsSeen)}; a class through a centre of the half turn that keeps its sides: ${t.typeRuleBroken.length} states`);
  P(`  faces round the middle crossing closed by the third class: ${JSON.stringify(t.closedFaces)}; of them with no cone point inside: ${JSON.stringify(t.emptyFaces)}; not congruent: ${t.notCongruent.length}; third side off by at most ${t.sideDevMax}`);
  P(`  smallest angle of the triangle: from ${t.minAngle} (${t.minAngleWhere}) to ${t.maxAngleMin}; its area from ${t.areaMin} to ${t.areaMax}`);
  if (name === 'short') {
    P(`  ties for the shortest of a type (classes of equal length, by type): ${JSON.stringify(t.ties)}; states where the three are NOT the three shortest classes of all: ${t.notTheThreeShortest.length}${t.notTheThreeShortest.length ? ' e.g. ' + t.notTheThreeShortest.slice(0, 3).join(' | ') : ''}`);
    P(`  the search: CUT used ${JSON.stringify(t.CUT)}; cut short ${JSON.stringify(t.capped)}`);
    P(`  the whole symmetry group of the three classes' lines (covering radius small enough: ${t.whole.states} states): index ${JSON.stringify(t.whole.index)}, hidden centres per fundamental domain ${JSON.stringify(t.whole.hidden)}, lines through the crossing places ${JSON.stringify(t.whole.perFD)}, crossing places at hidden centres ${JSON.stringify(t.whole.atCentres)}, search not complete ${t.whole.incomplete}`);
  }
}
P(`\nTHE PAGE'S RULE (classes up to 1.9 times the shortest)`);
P(`  classes in sight (how many states): ${JSON.stringify(page.classes)}; shortest class from ${page.lminMin} to ${page.lminMax}`);
if (!torus) P(`  by type (classes of the fullest type first): ${JSON.stringify(page.byType)}; a point with three lines or more foretold (two classes of one type and one of another, or three of one type) at ${page.multiplePointForetold} states`);
P(`  whole search made at ${page.whole} states: index ${JSON.stringify(page.index)}; hidden centres ${JSON.stringify(page.hidden)}; foretold and seen differ at ${page.foretoldAndSeenDiffer.length}${page.foretoldAndSeenDiffer.length ? ' e.g. ' + page.foretoldAndSeenDiffer.slice(0, 3).join(' | ') : ''}`);
P(`  types in sight -> lines through the crossing places per fundamental domain (states):`);
for (const [k, v] of Object.entries(page.perFD).sort((a, b) => b[1] - a[1])) P(`     ${k}: ${v}`);
P(`\nclasses in sight, a row for each Length (0.6 at the top), a mark for each Twist (-0.5 at the left): a digit where every crossing has two lines, a letter (A = 1, B = 2, C = 3, ...) where a point with three lines or more is foretold`);
for (const l of out.map) P('  ' + l);
