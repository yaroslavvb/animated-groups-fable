// digest.mjs — the JSON of every symmetry run (written by tables.sh and wide.sh to $HS_JSON_DIR, default data/json,
// about 0.5 MB, not kept in this folder) condensed into data/runs.json: one record a run, with what the study's
// tables read (index, hidden half-turn centres per fundamental domain, the classes, the crossing places).
//
//   HS_JSON_DIR=<dir> node digest.mjs          (written for the copy in orbifold-weaves-in-depth/research; new here)
//
// Nothing is computed here that the runs did not print; the records only drop the coordinates and the lists of tiles.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const J = process.env.HS_JSON_DIR || path.join(HERE, 'data', 'json');
const r4 = (x) => (typeof x === 'number' ? +x.toFixed(4) : x);
const files = fs.readdirSync(J).sort();

function symRecord(file, o) {
  const rec = { file, sig: o.sig, seed: o.seed, state: o.state || o.state0 };
  if (o.note) return { ...rec, note: o.note, classes: Array.isArray(o.classes) ? o.classes.length : o.classes };
  const s = o.symmetries, p = o.places, h = o.hidden;
  return {
    ...rec,
    capped: !!o.covering.open,              // covering radius above the cap: the index is a lower bound
    coveringRadius: r4(o.covering.radius),
    classes: o.classes.length,
    lengths: o.classes.map((c) => r4(c.len)),
    kinds: s.kinds,
    index: s.index,
    indexOfRotations: s.indexPreserving,
    everyClassToItself: s.everyClassToItself,
    conePointsKept: s.conesKept,
    hiddenCentres: h.orbits,                // hidden half-turn centres per fundamental domain
    otherHiddenTurns: h.otherTurns,
    centres: h.list.map((c) => ({ coset: c.coset, linesThrough: c.linesThrough, classesThrough: c.classesThrough.length, atConePoint: c.atConePoint })),
    placesByLinesThrough: p.perFundamentalDomainByMultiplicity,
    places: p.all,                          // crossing places at hidden centres / at cone points / at neither
    multiplePlaces: p.multiple,             // the places with three lines or more, by where they are
  };
}

function flatRecord(file, o) {
  // others: symmetries of the lines that are neither the pillow's nor hidden (mirrors, glides, quarter turns): a symmetric shape
  const part = (x) => ({ index: x.index, others: x.others, hiddenCentres: x.hiddenCentres, everyClassToItself: x.everyClassToItself,
    classes: x.classes.length, crossingPlacesPerFD: x.crossingPlacesPerFD, placesByLinesThrough: x.perFD, places: x.kinds, multiplePlaces: x.multi });
  return { file, L: o.L, twist: o.tw, cut: o.CUT, through: part(o.through), between: part(o.between) };
}

function slopesRecord(file, o) {
  return { file, sig: o.sig, seed: o.seed, state: o.state, upTo: o.LEN, searchCapped: o.searchCapped || false, classes: o.classes,
    pairs: o.pairs, hiddenCentres: o.hiddenCentres.length, centresOnAClass: o.centresOnAClass,
    crossingsAtCentresNotEqualCommonCentres: o.crossingsAtCentresNotEqualCommonCentres,
    pairsWithOddCrossingsElsewhere: o.pairsWithOddCrossingsElsewhere,
    slopes: o.slopes ? { pairsSameType: o.slopes.pairsSameType, pairsDifferentTypes: o.slopes.pairsDifferentTypes,
      wrongCrossingNumber: o.slopes.wrongCrossingNumber, wrongAtCentres: o.slopes.wrongAtCentres, wrongElsewhere: o.slopes.wrongElsewhere,
      typeClashes: o.slopes.typeClashes, byDeterminant: o.slopes.byDeterminant } : null };
}

function wideRecord(file, rows) {
  const tally = (list, f) => { const t = {}; for (const r of list) { const k = typeof f(r) === 'object' ? JSON.stringify(f(r)) : String(f(r)); t[k] = (t[k] || 0) + 1; } return t; };
  const done = rows.filter((r) => r.index !== undefined), whole = done.filter((r) => !r.capped), capped = done.filter((r) => r.capped);
  return { file, sig: file.replace(/^wide-|\.jsonl$/g, ''), states: rows.length, whole: whole.length, capped: capped.length,
    nothingTested: rows.filter((r) => r.note).length, errors: rows.filter((r) => r.error).length,
    index: tally(whole, (r) => r.index), hiddenCentres: tally(whole, (r) => r.hidden), classes: tally(whole, (r) => r.classes),
    everyClassToItself: tally(whole, (r) => r.sameClass), placesByLinesThrough: tally(whole, (r) => r.perFD),
    multipleOffCentresAndCones: whole.reduce((a, r) => a + (r.multipleAt ? r.multipleAt.neither : 0), 0),
    cappedIndexAtLeast: tally(capped, (r) => r.index), cappedHiddenCentresFound: tally(capped, (r) => r.hidden) };
}

const out = { what: 'the symmetry runs of tables.sh and wide.sh, one record a run (digest.mjs)', from: J, sym: [], flat: [], slopes: [], wide: [] };
for (const f of files) {
  const p = path.join(J, f);
  if (f.startsWith('sym-')) out.sym.push(symRecord(f, JSON.parse(fs.readFileSync(p, 'utf8'))));
  else if (f.startsWith('flat-')) out.flat.push(flatRecord(f, JSON.parse(fs.readFileSync(p, 'utf8'))));
  else if (f.startsWith('slopes-')) out.slopes.push(slopesRecord(f, JSON.parse(fs.readFileSync(p, 'utf8'))));
  else if (f.startsWith('wide-') && f.endsWith('.jsonl')) out.wide.push(wideRecord(f, fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))));
}
out.from = path.relative(HERE, J).startsWith('..') ? '$HS_JSON_DIR' : path.relative(HERE, J);
// one record a line: small, and a diff between two runs reads run by run
const body = Object.entries(out).map(([k, v]) => Array.isArray(v)
  ? `${JSON.stringify(k)}: [\n${v.map((r) => '  ' + JSON.stringify(r)).join(',\n')}\n ]` : `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
fs.writeFileSync(path.join(HERE, 'data', 'runs.json'), '{\n ' + body.join(',\n ') + '\n}\n');
JSON.parse(fs.readFileSync(path.join(HERE, 'data', 'runs.json'), 'utf8'));
console.log(`data/runs.json: ${out.sym.length} symmetry runs, ${out.flat.length} flat, ${out.slopes.length} slope studies, ${out.wide.length} wide-range files; ${fs.statSync(path.join(HERE, 'data', 'runs.json')).size} bytes`);
