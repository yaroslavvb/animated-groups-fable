// mkmd.mjs — census.md from census.json (tables a person can read) and checks.json (the counts report.md quotes).
//
//   node mkmd.mjs            reads census.json, writes census.md and checks.json
//
// Nothing is computed here but counts over the records: every number comes from census.json (sweep.mjs).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// (copy in orbifold-weaves-in-depth/research: census.json is read from $CENSUS_OUT, default this folder, where sweep.mjs writes it)
const C = JSON.parse(fs.readFileSync(path.join(process.env.CENSUS_OUT || HERE, 'census.json'), 'utf8'));
const recs = C.records, full = recs.filter((r) => r.families && r.families.sight);
const out = [];
const P = (s = '') => out.push(s);
const esc = (s) => String(s).replace(/\|/g, '\\|');
const sg = (v) => (v > 0 ? '+' : v < 0 ? '−' : v === null || v === undefined ? '·' : '0');
const code = (e) => '(' + sg(e.eps) + ',' + sg(e.det) + ',' + sg(e.kappa) + ')';
const PAT = ['(+,+,+)', '(-,+,-)', '(+,-,-)', '(-,-,+)'];
const patName = (p) => p.replace(/-/g, '−');
const st = (r) => (r.state === 'default' ? 'default' : r.state.replace('generic-', 'g'));
const short = (name) => name
  .replace(/ \(the shortest slide found that crosses its waist an odd number of times: length ([0-9.]+)\)/, ' (slide by $1)')
  .replace(/^half turn at the cone point /, 'half turn at ').replace(/^turn of order (\d+) at the cone point /, 'turn of order $1 at ')
  .replace(/^half turn at the corner corner(\d+)\((\w+)\)/, 'half turn at corner $1').replace(/^turn of order (\d+) at the corner corner(\d+)\((\w+)\)/, 'turn of order $1 at corner $2')
  .replace(/^mirror: mirror (\d+)/, 'mirror $1').replace(/^mirror: crown line (\w).*$/, 'crown line $1')
  .replace(/^along the mirror (\d+) \(length ([0-9.]+)\)/, 'slide along mirror $1').replace(/^along the cut (\d+) \(length ([0-9.]+)\)/, 'slide along cut $1')
  .replace(/^along the cuff of funnel (\d+) \(length ([0-9.]+)\)/, 'slide along the cuff of funnel $1').replace(/^along the crown's neck \(length ([0-9.]+)\)/, 'slide along the neck')
  .replace(/^once round the waist of handle (\d+)/, 'round the waist of handle $1');
const classTag = (c) => `${c.k}: ${c.len}${c.cutIs ? ' ' + c.cutIs : ''}${c.onMirror && c.cutIs !== 'mirror' ? ' on a mirror' : ''}${c.glide ? ' glide' : ''}${c.simple ? '' : ' not simple'}${c.through ? ' through handle' + (c.through & (c.through - 1) ? 's ' : ' ') + [0, 1, 2, 3].filter((o) => (c.through >> o) & 1).map((o) => o + 1).join(',') : ''}${c.part && /^[A-Z]+\|[A-Z]+$/.test(c.part) ? ' ' + c.part : ''}`;
const yn = (v) => (v === true ? 'yes' : v === false ? 'no' : '–');
const turned = (f) => (f.turnedOverBy && f.turnedOverBy.length ? f.turnedOverBy.map(short).join('; ') : '');
const sums = (o) => Object.values(o).reduce((a, b) => a + b, 0);
// the verdict of the second test (census1.mjs, invariantWeave): is there ANY alternating interlacing the group keeps?
const looseOf = (f) => (f && f.classesThatCrossNothing && f.classesThatCrossNothing.length ? f.classesThatCrossNothing : null);
const wv = (f) => {
  const w = f && f.weaveOnTheOrbifold;
  if (!w) return '–';
  const loose = looseOf(f);
  if (w.verdict === 'checkerboard') return 'yes';
  if (w.verdict === 'checkerboard of the classes that cross') return `yes: the checkerboard weave of the classes that cross (${loose.join(', ')} cross${loose.length > 1 ? '' : 'es'} nothing)`;
  if (w.verdict === 'another') return 'yes: not the plane\'s checkerboard weave';
  return w.verdict === 'none' ? 'no' : 'not settled';
};
// for table F: the first test, with a dagger where it says no and the second says yes
const dv = (f) => (!f || f.noCrossing || f.descends === null || f.descends === undefined ? '–' : f.descends ? 'yes' : f.weaveOnTheOrbifold && f.weaveOnTheOrbifold.exists === true ? 'no†' : 'no');

// ---------------------------------------------------------------------------------------------------------------
// counts over the whole census

const T = { records: recs.length, withFamilies: full.length, families: 0, familiesInGeneralPosition: 0, familiesWithCrossings: 0, motions: 0, epsRead: 0, epsReadOnConjugates: 0, epsReadInAWiderPicture: 0, tally: {}, failures: { linesLost: 0, crossingsLost: 0, kappaDisagrees: 0, mixed: 0, kappaUnknown: 0, violations: 0 }, defects: { bad: 0, pairs: 0 }, generators: { n: 0, epsRead: 0, epsReadOnAConjugate: 0, epsReadInAWiderPicture: 0, byKappaOnly: 0, unknown: 0 }, hiddenTested: 0, hiddenFaults: 0, lineList: { classes: 0, checked: 0, orbitLines: 0, listedLines: 0, missingFromList: 0, notInOrbit: 0, periodNotCovered: 0 } };
const famsOf = (r) => Object.entries(r.families).filter(([, f]) => f && f.motions);
T.areaCount = { records: 0, agree: 0 };
T.where = { notInGeneralPosition: { families: 0, tests: 0 }, noCrossing: { families: 0, tests: 0 }, inGeneralPositionWithACrossing: { families: 0, tests: 0, epsRead: 0 } };
for (const r of full) for (const [, f] of famsOf(r)) {
  const w = !f.generalPosition ? T.where.notInGeneralPosition : !f.crossings ? T.where.noCrossing : T.where.inGeneralPositionWithACrossing;
  w.families++; w.tests += f.motions.tested; if (w.epsRead !== undefined) w.epsRead += f.motions.epsRead;
}
for (const r of recs) if (r.areaCount) { T.areaCount.records++; if (r.areaCount.agrees) T.areaCount.agree++; }
T.weave = { families: 0, byVerdict: {}, relations: 0, relationsThatTurn: 0, relationsLost: 0, faults: 0, crossingsOnTheOrbifold: 0, crossingsNotSeenWhole: 0, withMoreThanOnePiece: 0, withClassesThatCrossNothing: 0,
  whereEpsIsPlusOne: { families: 0, contradictions: 0, relationsThatTurn: 0 }, whereEpsIsNot: { families: 0, none: 0, weaveAllTheSame: 0, notSettled: 0 },
  contradictions: 0, contradictionsAmongCopies: 0, familiesWithAContradictionAmongCopies: 0,
  writtenOutAndTried: { whereAWeaveExists: { families: 0, motions: 0, crossingsCompared: 0, crossingsTurned: 0, crossingsLost: 0 }, whereNone: { families: 0, motions: 0, crossingsCompared: 0, crossingsTurned: 0, crossingsLost: 0 } } };
for (const r of full) for (const [, f] of famsOf(r)) {
  const w = f.weaveOnTheOrbifold;
  if (!w) continue;
  const W = T.weave;
  W.families++; W.byVerdict[w.verdict] = (W.byVerdict[w.verdict] || 0) + 1;
  W.relations += w.relations; W.relationsThatTurn += w.turnedRelations; W.relationsLost += w.relationsLost; if (w.FAULT) W.faults++;
  W.crossingsOnTheOrbifold += w.crossingsOnTheOrbifold; W.crossingsNotSeenWhole += w.crossingsNotSeenWhole;
  if (w.pieces > 1) W.withMoreThanOnePiece++;
  if (looseOf(f)) W.withClassesThatCrossNothing++;
  if (f.descends === true) { W.whereEpsIsPlusOne.families++; W.whereEpsIsPlusOne.contradictions += w.contradictions; W.whereEpsIsPlusOne.relationsThatTurn += w.turnedRelations; }
  if (f.descends === false) { W.whereEpsIsNot.families++; if (w.exists === false) W.whereEpsIsNot.none++; else if (w.exists === true) W.whereEpsIsNot.weaveAllTheSame++; else W.whereEpsIsNot.notSettled++; }
  W.contradictions += w.contradictions; W.contradictionsAmongCopies += w.contradictionsAmongCopies; if (w.contradictionsAmongCopies) W.familiesWithAContradictionAmongCopies++;
  const o = w.exists === true ? W.writtenOutAndTried.whereAWeaveExists : W.writtenOutAndTried.whereNone, tm = w.triedOnTheMotions;
  o.families++; o.motions += tm.motions; o.crossingsCompared += tm.crossingsCompared; o.crossingsTurned += tm.crossingsTurned; o.crossingsLost += tm.crossingsLost;
}
for (const r of full) {
  if (r.lineListCheck) for (const k of ['classes', 'checked', 'orbitLines', 'listedLines', 'missingFromList', 'notInOrbit']) T.lineList[k] += r.lineListCheck[k];
  if (r.lineListCheck) T.lineList.periodNotCovered += r.lineListCheck.periodNotCovered.length;
  for (const [, f] of famsOf(r)) {
    T.families++;
    if (f.generalPosition) T.familiesInGeneralPosition++;
    if (f.crossings) T.familiesWithCrossings++;
    T.motions += f.motions.tested; T.epsRead += f.motions.epsRead; T.epsReadOnConjugates += f.motions.epsReadOnConjugates; T.epsReadInAWiderPicture += f.motions.epsReadInAWiderPicture;
    for (const [k, v] of Object.entries(f.motions.tally)) T.tally[k] = (T.tally[k] || 0) + v;
    for (const k of Object.keys(T.failures)) T.failures[k] += f.motions.failures[k];
    if (f.alternationDefects) { T.defects.bad += f.alternationDefects.bad; T.defects.pairs += f.alternationDefects.pairs; }
    if (f.generalPosition && f.crossings) for (const k of Object.keys(T.generators)) T.generators[k] += f.generators[k];
    for (const h of f.hidden || []) { if (h.keepsThisFamily) T.hiddenTested += h.found; if (h.FAULT) T.hiddenFaults += h.found; }
  }
}

// the local rules, checked on every named motion of every family
const rules = {
  halfTurn: { what: 'half turn at a cone point or corner of order 2: kappa = -1 exactly when an odd number of lines of the family pass through it', n: 0, fail: 0, odd: 0, even: 0 },
  oddTurn: { what: 'turn of odd order at a cone point or corner: kappa = +1', n: 0, fail: 0 },
  evenTurn: { what: 'turn of even order 4 or more at a cone point or corner (kappa as read)', n: 0, minus: 0 },
  mirror: { what: 'mirror: kappa = -1 exactly when its line is a line of the family', n: 0, fail: 0, band: 0, notBand: 0 },
  funnel: { what: 'slide along the cuff of a funnel: kappa = +1 in the family in sight and its sub-families', n: 0, fail: 0 },
  right: { what: 'crossings of a mirror line of the group with another line, in families in general position: at a right angle', families: 0, crossings: 0, mostOff: 0 },
  hiddenHalf: { what: 'hidden half turn: kappa = -1 exactly when an odd number of lines of the family pass through its centre', n: 0, fail: 0 },
  hiddenMirror: { what: 'hidden mirror: kappa = -1 exactly when its line is a line of the family', n: 0, fail: 0 },
  epsEqualsDetKappaNamed: { what: 'named motions with eps read (itself, a conjugate or a wider picture): eps = det * kappa', n: 0, fail: 0 },
};
for (const r of full) for (const [, f] of famsOf(r)) {
  for (const e of f.named) {
    if (e.missing || !e.kappa) continue;
    const order = /half turn/.test(e.name) ? 2 : (/turn of order (\d+)/.exec(e.name) || [])[1] | 0;
    if ((e.role === 'cone' || e.role === 'corner') && order === 2) { rules.halfTurn.n++; if (e.linesThroughIt & 1) rules.halfTurn.odd++; else rules.halfTurn.even++; if ((e.kappa < 0) !== ((e.linesThroughIt & 1) === 1)) rules.halfTurn.fail++; }
    if ((e.role === 'cone' || e.role === 'corner') && order > 2 && order % 2 === 1) { rules.oddTurn.n++; if (e.kappa < 0) rules.oddTurn.fail++; }
    if ((e.role === 'cone' || e.role === 'corner') && order > 2 && order % 2 === 0) { rules.evenTurn.n++; if (e.kappa < 0) rules.evenTurn.minus++; }
    if (e.role === 'mirror') { rules.mirror.n++; if (e.isABand) rules.mirror.band++; else rules.mirror.notBand++; if ((e.kappa < 0) !== !!e.isABand) rules.mirror.fail++; }
    if (/cuff of funnel/.test(e.name)) { rules.funnel.n++; if (e.kappa < 0) rules.funnel.fail++; }
    if (f.generalPosition && e.eps) { rules.epsEqualsDetKappaNamed.n++; if (e.eps !== e.det * e.kappa) rules.epsEqualsDetKappaNamed.fail++; }
  }
  if (f.generalPosition && f.crossingsOnMirrorBands && f.crossingsOnMirrorBands.n) { rules.right.families++; rules.right.crossings += f.crossingsOnMirrorBands.n; rules.right.mostOff = Math.max(rules.right.mostOff, f.crossingsOnMirrorBands.mostOffARightAngle); }
  for (const h of f.hidden || []) {
    if (!h.keepsThisFamily || !h.kappa) continue;
    if (h.what === 'hidden half turn') { rules.hiddenHalf.n += h.found; if ((h.kappa < 0) !== ((h.linesThroughIt & 1) === 1)) rules.hiddenHalf.fail += h.found; }
    if (h.what === 'hidden mirror') { rules.hiddenMirror.n += h.found; if ((h.kappa < 0) !== !!h.isABand) rules.hiddenMirror.fail += h.found; }
  }
}

// instances of each sign pattern among the named motions (eps read on the motion itself)
const inst = {};
for (const r of full) for (const [name, f] of famsOf(r)) {
  if (!f.generalPosition) continue;
  for (const e of f.named) {
    if (e.missing || !e.eps || !e.kappa || e.epsReadOn !== 'itself') continue;
    const key = '(' + (e.eps > 0 ? '+' : '-') + ',' + (e.det > 0 ? '+' : '-') + ',' + (e.kappa > 0 ? '+' : '-') + ')';
    (inst[key] = inst[key] || []).push({ sig: r.sig, state: r.state, address: r.address, family: name, classes: f.classes, motion: e.name, role: e.role, crossingsCompared: e.crossingsCompared, linesThroughIt: e.linesThroughIt, isABand: e.isABand });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// the page

P('# Census: the alternating weave on the hyperbolic surfaces of the brief');
P();
P(`Made by \`sweep.mjs\` on ${C.host} (${C.made}, node ${C.node}), from the Fenchel–Nielsen page's own modules at commit \`${(C.repo.commit || '').slice(0, 8)}\` of the repo (\`standalone/fenchel-nielsen/src\`, unchanged; the first 16 hex digits of each file's SHA-256 are in \`census.json\`). This file is written by \`mkmd.mjs\` from \`census.json\` (table K from \`crown.json\`, table M from \`centres.json\`) and holds nothing that is not in them. To make it again: \`node sweep.mjs && node crown.mjs && node centres.mjs && node mkmd.mjs\` (the sweep takes ${C.seconds} s).`);
P();
P(`${recs.length} records: ${C.surfaces.length} surfaces at ${C.states.length} states. ${full.length} hold a family of bands; ${recs.filter((r) => r.sameAs).length} are the default state again (a surface with three features and no cut has no Length or Twist to move); ${recs.filter((r) => r.skipped).length} are skipped (flat \`2222\`); ${recs.filter((r) => r.note && !r.sameAs).length} have nothing to weave (\`22f\`: the engine lists no class); ${recs.filter((r) => r.failed).length} failed.`);
P();
P('## How to read it');
P();
P('- **State.** `default`: the surface as the page opens on its bare signature. `g1`, `g2`, `g3` (generic-1, 2, 3): the surface cut into pairs of pants, every Length times a factor in 0.75 to 1.25 and every Twist in −0.35 to 0.35 turns, from the seeds 1, 2, 3 of the scouting recipe\'s generator; mirrors keep Twist 0, as the page holds them. The address of each state (`k=…&p=…&c=…`, the page\'s own) is in `census.json`.');
P('- **Family.** `sight`: every class the page draws (in sight: shorter than 1.9 times the shortest; the simple ones, or by the page\'s fallback the non-simple ones where there is no simple one: marked *loose*). `two`: the two shortest classes that cross. `general`: where `sight` is not in general position, the largest set of its classes that is (ties: the shortest classes first). `descending`: the largest set in general position whose alternating weave is kept by the whole group.');
P('- **(ε, det, κ)** of a motion g of the group acting on a family: ε = +1 if g carries the alternating weave to itself (at every crossing compared, the line on top goes to the line on top), −1 if it turns it over; det = −1 for a mirror or a glide; κ = −1 if an odd number of lines of the family part a point x from g x. The formula under test: ε = det · κ.');
P('- **Descends**: ε = +1 on every generator of the group (a set that generates it: `report.md`, section 2.4): the checkerboard weave of the plane is carried to itself by every motion of the group. `–`: no verdict (the family is not in general position, so it has no alternating weave; or it has no crossing).');
P('- **An alternating weave on the orbifold**: a second test, made crossing by crossing (`report.md`, section 5): is there *any* interlacing, alternating along every line, that every motion of the group carries to itself? Where the family descends, yes: the checkerboard weave. Where it does not, the answer can still be yes: the lines may make more than one connected piece in the plane, and the checkerboard weave turned over on some of the pieces is kept by the group (section L).');
P('- Classes are numbered from the shortest (0, 1, 2, …) within each state; a class is listed with its length and what it is (`cut`, `waist`, `mirror`, `neck`, `arc`, `funnel cuff`, `glide`, the handles it runs through an odd number of times, and, where it parts the cone points into two sets, which from which).');
P();

// ---- Table A
P('## A. The formula ε = det · κ: every motion tested');
P();
P(`Over the whole census: **${T.motions} tests** of a motion on a family (${T.families} families, ${T.familiesInGeneralPosition} in general position, ${T.familiesWithCrossings} with a crossing). ε was read crossing by crossing in **${T.epsRead}** of them; in all of those ε = det · κ: **${T.failures.violations} violations**. Lines lost under a motion: ${T.failures.linesLost}; crossings lost (no listed crossing at the image, or not of the images of the two lines): ${T.failures.crossingsLost}; κ read at two points and found different: ${T.failures.kappaDisagrees}; ε mixed over the crossings of one motion: ${T.failures.mixed}; κ not readable: ${T.failures.kappaUnknown}. Alternation defects of the checkerboard rule: ${T.defects.bad} in ${T.defects.pairs} pairs of neighbouring crossings along a line.`);
P();
P(`Where ε was not read: ${T.where.notInGeneralPosition.tests} tests are on the ${T.where.notInGeneralPosition.families} families that are not in general position (no alternating weave: only det and κ are read there) and ${T.where.noCrossing.tests} on the ${T.where.noCrossing.families} families with no crossing; on the ${T.where.inGeneralPositionWithACrossing.families} families in general position with a crossing, ε was read in ${T.where.inGeneralPositionWithACrossing.epsRead} of ${T.where.inGeneralPositionWithACrossing.tests} tests, and in the other ${T.where.inGeneralPositionWithACrossing.tests - T.where.inGeneralPositionWithACrossing.epsRead} the motion carries no listed crossing onto a place inside the disc where crossings are listed (generators and named motions among these were then read on a conjugate or in a wider picture: next paragraph but one).`);
P();
P('| pattern (ε, det, κ) | tests |');
P('|---|---:|');
for (const p of PAT) P(`| ${patName(p)} | ${T.tally[p] || 0} |`);
for (const [k, v] of Object.entries(T.tally)) if (!PAT.includes(k)) P(`| ${patName(k)} **(violates the formula)** | ${v} |`);
P();
P(`Generators, in the families in general position that have a crossing: ${T.generators.n}; ε read on the generator itself ${T.generators.epsRead}, on a conjugate ${T.generators.epsReadOnAConjugate}, in a wider picture ${T.generators.epsReadInAWiderPicture}, taken from det · κ alone ${T.generators.byKappaOnly}, unknown ${T.generators.unknown}.`);
P();
P(`The list of lines, made again from one line of each class and the tiles (\`report.md\`, section 2.2): ${T.lineList.checked} of ${T.lineList.classes} classes checked; ${T.lineList.orbitLines} lines made, ${T.lineList.listedLines} listed; missing from the engine's list ${T.lineList.missingFromList}; listed but not made ${T.lineList.notInOrbit}; classes not checked (one period of the line leaves the picture) ${T.lineList.periodNotCovered}.`);
P();
P(`The area count (\`report.md\`, section 2.5: one tile of each kind, each over the order of its stabilizer, against −2χ of the signature): agrees in ${T.areaCount.agree} of ${T.areaCount.records} records.`);
P();
P('| surface | state | R | tiles | kinds of tile | area / π of one tile of each kind | −2χ of the signature | generators | families | tests | ε read | (+,+,+) | (−,+,−) | (+,−,−) | (−,−,+) | violations | defects |');
P('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|');
for (const r of full) {
  const fs_ = famsOf(r), t = {};
  let tests = 0, read = 0, viol = 0, bad = 0, pairs = 0;
  for (const [, f] of fs_) { tests += f.motions.tested; read += f.motions.epsRead; viol += f.motions.failures.violations; for (const [k, v] of Object.entries(f.motions.tally)) t[k] = (t[k] || 0) + v; if (f.alternationDefects) { bad += f.alternationDefects.bad; pairs += f.alternationDefects.pairs; } }
  const ac = r.areaCount || {};
  P(`| \`${r.sig}\` | ${st(r)} | ${r.R} | ${r.tiles} | ${r.kindsOfTile} | ${ac.areaOverPi !== undefined ? ac.areaOverPi.toFixed(4) + (ac.agrees ? '' : ' **(differs)**') : ''} | ${ac.minusTwoChi !== undefined ? ac.minusTwoChi.toFixed(4) : ''} | ${r.generators} | ${fs_.length} | ${tests} | ${read} | ${PAT.map((p) => t[p] || 0).join(' | ')} | ${viol} | ${bad}/${pairs} |`);
}
P();

// ---- Table B
P('## B. All classes in sight');
P();
P('Lines and crossings are those of the picture: lines that pass within R of the middle, crossings within R − 0.15. "On the orbifold": the crossing points up to the group, with how many lines pass through each (2: a double point).');
P();
P('| surface | state | classes in sight | lines | crossings | points on the orbifold | general position | descends | an alternating weave on the orbifold | turned over by (det · κ = −1) |');
P('|---|---|---|---:|---:|---|---|---|---|---|');
for (const r of full) {
  const f = r.families.sight, ob = f.onOrbifold;
  const pts = Object.entries(ob.byLinesThrough).map(([m, n]) => `${n} with ${m} lines`).join(', ') || 'none';
  const cls = r.classes.filter((c) => c.inSight).map(classTag).join('; ');
  const who = f.noCrossing ? '(no crossing)' : f.generalPosition ? turned(f) : (f.signTurnedBy || []).map(short).join('; ');
  P(`| \`${r.sig}\`${r.loose ? ' *loose*' : ''} | ${st(r)} | ${esc(cls)} | ${f.lines} | ${f.crossings} | ${pts} | ${yn(f.generalPosition)} | ${f.noCrossing ? '– (no crossing)' : yn(f.descends)} | ${wv(f)} | ${esc(who)} |`);
}
P();
P('Where the family is not in general position it has no alternating weave; the last column then names the motions with det · κ = −1 (the sign is defined all the same).');
P();

// ---- Table C
P('## C. Where the lines of the family in sight coincide');
P();
P('One row for each point of the orbifold through which three or more lines pass.');
P();
P('| surface | state | lines through the point | where | classes of those lines |');
P('|---|---|---:|---|---|');
let anyCo = 0;
for (const r of full) for (const c of r.families.sight.coincidences) { anyCo++; P(`| \`${r.sig}\` | ${st(r)} | ${c.lines} | ${c.where === 'elsewhere' ? (c.centreOf ? (/picture only/.test(c.centreOf) ? 'the centre of a half turn that keeps the lines near it and is not a symmetry of the surface' : 'the centre of a ' + c.centreOf) : 'no feature of the surface, no centre found') : c.where}${c.where !== 'elsewhere' && c.centreOf ? ' (centre of a ' + c.centreOf + ')' : ''} | ${c.classes.join(', ')} |`); }
P();
const coWhere = {};
for (const r of full) for (const c of r.families.sight.coincidences) { const w = c.where === 'elsewhere' ? (c.centreOf ? (/picture only/.test(c.centreOf) ? 'the centre of a half turn that is not a symmetry of the surface' : 'the centre of a ' + c.centreOf + ' of the surface') : 'a point with no centre found') : c.where.replace(/ [PQRSTUVW]/, ' ').replace(/cone point (\d)/, 'cone point of order $1').replace(/cone point\s+(\d)/, 'cone point of order $1'); coWhere[w] = (coWhere[w] || 0) + 1; }
P(`${anyCo} such points in all: ` + Object.entries(coWhere).map(([w, n]) => `${n} at ${w.replace(/^cone point/, 'a cone point')}`).join('; ') + '.');
P();

// ---- Table D
P('## D. The two shortest classes that cross');
P();
P('| surface | state | the two classes | crossings on the orbifold | general position | descends | an alternating weave on the orbifold | turned over by |');
P('|---|---|---|---:|---|---|---|---|');
for (const r of full) {
  const f = r.families.two;
  if (!f) { P(`| \`${r.sig}\` | ${st(r)} | none: no two classes in sight cross | | | – | – | |`); continue; }
  const cls = f.classes.map((k) => classTag(r.classes[k])).join('; ');
  P(`| \`${r.sig}\` | ${st(r)} | ${esc(cls)} | ${f.onOrbifold.vertices} | ${yn(f.generalPosition)} | ${yn(f.descends)} | ${wv(f)} | ${esc(f.generalPosition ? turned(f) : (f.signTurnedBy || []).map(short).join('; '))} |`);
}
P();

// ---- Table E
P('## E. Where the family in sight is not in general position: the largest sub-family that is');
P();
P('| surface | state | kept | dropped, and why | sets as large | descends | an alternating weave on the orbifold | turned over by | largest set whose weave descends |');
P('|---|---|---|---|---:|---|---|---|---|');
for (const r of full) {
  const f = r.families.general, d = r.families.descending;
  const dtxt = !d ? 'none' : '{' + d.classes.join(',') + '}' + (d.setsAsLarge > 1 ? ` (one of ${d.setsAsLarge})` : '') + (d.noCrossing ? ' (no crossing)' : '');
  if (!f) continue;
  const why = (f.dropped || []).map((x) => `${x.k}: ` + x.why.map((w) => `${w.itsLines > 1 ? w.itsLines + ' of its lines meet' : 'meets'}${w.withKept.length ? ' ' + w.withKept.join(' and ') : ' one another'} at ${w.where === 'elsewhere' ? 'a point that is no feature' : w.where}`).join(', and ')).join('; ');
  const others = f.allAsLarge && f.allAsLarge.length > 1 ? ` (${f.allAsLarge.filter((a) => a.characterTrivial).length} of ${f.allAsLarge.length}${f.setsAsLarge > f.allAsLarge.length ? ' looked at' : ''} have det · κ = +1 on every generator)` : '';
  P(`| \`${r.sig}\` | ${st(r)} | {${f.classes.join(',')}} | ${esc(why)} | ${f.setsAsLarge}${others} | ${yn(f.descends)} | ${wv(f)} | ${esc(turned(f))} | ${dtxt} |`);
}
P();
P('States whose family in sight is in general position are not in this table; for them the largest set whose weave descends is:');
P();
P('| surface | state | sight descends | an alternating weave on the orbifold | largest set whose weave descends |');
P('|---|---|---|---|---|');
for (const r of full) { if (r.families.general) continue; const d = r.families.descending, f = r.families.sight; P(`| \`${r.sig}\` | ${st(r)} | ${f.noCrossing ? '– (no crossing)' : yn(f.descends)} | ${wv(f)} | ${f.noCrossing ? '– (no two classes in sight cross)' : !d ? 'none' : (d.sameAs ? 'the family ' + d.sameAs + ': ' : '') + '{' + d.classes.join(',') + '}' + (d.setsAsLarge > 1 ? ` (one of ${d.setsAsLarge})` : '') + (d.noCrossing ? ' (no crossing)' : '')} |`); }
P();

// ---- Table F: per surface
P('## F. One row a surface');
P();
P('For each state in turn (default · g1 · g2 · g3; a surface with one state has one entry). `yes` / `no`: the alternating weave descends or not (ε = +1 on every generator, or not); `no†`: it does not, and yet an alternating weave lies on the orbifold (section L); `–`: no verdict (not in general position, or no crossing).');
P();
P('| surface | classes in sight | general position | all in sight: descends | the two shortest that cross: descends | largest sub-family in general position: descends | hidden symmetries found (cosets + 1) |');
P('|---|---|---|---|---|---|---|');
for (const sig of C.surfaces) {
  const rs = recs.filter((r) => r.sig === sig);
  if (rs[0].skipped) { P(`| \`${sig}\` | flat: not in this census | | | | | |`); continue; }
  const fl = rs.filter((r) => r.families && r.families.sight);
  if (!fl.length) { P(`| \`${sig}\` | no class: nothing to weave | | | | | |`); continue; }
  const cell = (fn) => fl.map(fn).join(' · ');
  P(`| \`${sig}\`${fl[0].loose ? ' *loose*' : ''}${fl.length === 1 ? ' (one state)' : ''} | ${cell((r) => r.families.sight.classes.length)} | ${cell((r) => yn(r.families.sight.generalPosition))} | ${cell((r) => dv(r.families.sight))} | ${cell((r) => dv(r.families.two))} | ${cell((r) => (r.families.general ? dv(r.families.general) : r.families.sight.generalPosition ? '=' : '–'))} | ${cell((r) => (r.symmetries && r.symmetries.index ? r.symmetries.index : '–'))} |`);
}
P();
P('`=`: the family in sight is itself in general position.');
P();

// ---- Table G: named motions
P('## G. The named motions, family by family');
P();
P('The turn at each cone point and corner, the mirror in each sort of mirror line, the slide along each cut by its length, and through each handle the shortest slide found that crosses its waist an odd number of times. In brackets: for a turn, how many lines of the family pass through its centre; for a mirror or a slide, whether its line is a line of the family (a band). ε is `0` where no crossing and its image were both in the disc, `·` where the family is not in general position.');
P();
for (const r of full) {
  P(`**\`${r.sig}\` ${st(r)}** \`${r.address}\``);
  P();
  for (const [name, f] of famsOf(r)) {
    const items = f.named.filter((e) => !e.missing).map((e) => `${code(e)} ${short(e.name)}${e.linesThroughIt !== undefined ? ' [' + e.linesThroughIt + ']' : ''}${e.isABand !== undefined ? (e.isABand ? ' [band]' : ' [no band]') : ''}`);
    P(`- ${name} {${f.classes.join(',')}}: ${esc(items.join('; '))}`);
  }
  P();
}

// ---- Table H: instances
P('## H. Instances of each sign pattern among the named motions');
P();
P('ε read on the motion itself, family in general position. The four patterns with ε ≠ det · κ never occur.');
P();
for (const p of PAT) {
  const list = inst[p] || [];
  const by = {};
  for (const e of list) { const what = e.role === 'cone' || e.role === 'corner' ? (/half turn/.test(e.motion) ? `half turn with ${e.linesThroughIt} line${e.linesThroughIt === 1 ? '' : 's'} through its centre` : `turn of order ${(/order (\d+)/.exec(e.motion) || [])[1]} with ${e.linesThroughIt} lines through its centre`) : e.role === 'mirror' ? (e.isABand ? 'mirror that is a band' : 'mirror that is not a band') : e.role === 'through' ? 'slide through a handle' : e.role === 'waist' ? 'slide round a handle\'s waist' : 'slide along a ' + (/mirror/.test(e.motion) ? 'mirror' : /funnel/.test(e.motion) ? 'funnel cuff' : /neck/.test(e.motion) ? 'crown\'s neck' : 'cut'); (by[what] = by[what] || []).push(e); }
  P(`**${patName(p)}**: ${list.length} named instances.`);
  P();
  for (const [what, es] of Object.entries(by).sort((a, b) => b[1].length - a[1].length)) {
    const e = es.slice().sort((a, b) => b.crossingsCompared - a.crossingsCompared)[0];
    P(`- ${what}: ${es.length}; for instance \`${e.sig}\` ${e.state}, family ${e.family} {${e.classes.join(',')}}, ${esc(short(e.motion))} (${e.crossingsCompared} crossings compared), at \`${e.address}\``);
  }
  P();
}

// ---- Table I: hidden symmetries
P('## I. Symmetries of the surface that the group does not have');
P();
P('Searched near the middle on the family in sight (`report.md`, section 2.6): motions that keep the listed lines, are not in the group, and carry the group to itself. "Cosets + 1" is a lower bound for the index of the group in the full symmetry group of the surface. A motion that keeps the lines near the middle but does not carry the group to itself is counted under "of the picture only".');
P();
P('| surface | state | found | in the group | hidden, of the surface | of the picture only | cosets + 1 | what they are |');
P('|---|---|---:|---:|---:|---:|---:|---|');
for (const r of full) { const s = r.symmetries; if (!s || s.note) { P(`| \`${r.sig}\` | ${st(r)} | | | | | | ${s ? s.note : ''} |`); continue; } P(`| \`${r.sig}\` | ${st(r)} | ${s.found} | ${s.inGroup} | ${s.ofTheSurface} | ${s.ofThePictureOnly} | ${s.index} | ${esc(s.sorts.map((x) => x.what.replace(/^hidden /, '') + ' ×' + x.found).join('; '))} |`); }
P();
P('How the hidden turns and mirrors act on each family (ε, det, κ), in brackets the lines of the family through the centre, or whether the mirror is a band:');
P();
for (const r of full) {
  const lines = [];
  for (const [name, f] of famsOf(r)) { const hs = (f.hidden || []).filter((h) => h.keepsThisFamily); if (!hs.length) continue; lines.push(`${name} {${f.classes.join(',')}}: ` + hs.map((h) => `${code(h)} ${h.what}${h.at ? (h.at === 'elsewhere' ? ' about a point that is no feature' : /^on /.test(h.at) ? ' about a point ' + h.at : ' about the ' + h.at) : ''}${h.linesThroughIt !== undefined ? ' [' + h.linesThroughIt + ']' : ''}${h.isABand !== undefined ? (h.isABand ? ' [band]' : ' [no band]') : ''} ×${h.found}${h.FAULT ? ' FAULT' : ''}`).join('; ')); }
  if (lines.length) { P(`- \`${r.sig}\` ${st(r)}: ` + esc(lines.join(' / '))); }
}
P();

// ---- Table J: the local rules
P('## J. The local rules, checked on every named motion of every family');
P();
P('| rule | cases | exceptions |');
P('|---|---:|---:|');
P(`| ${rules.halfTurn.what} | ${rules.halfTurn.n} (${rules.halfTurn.odd} odd, ${rules.halfTurn.even} even) | ${rules.halfTurn.fail} |`);
P(`| ${rules.oddTurn.what} | ${rules.oddTurn.n} | ${rules.oddTurn.fail} |`);
P(`| ${rules.evenTurn.what} | ${rules.evenTurn.n} | κ = −1 in ${rules.evenTurn.minus} |`);
P(`| ${rules.mirror.what} | ${rules.mirror.n} (${rules.mirror.band} a band, ${rules.mirror.notBand} not) | ${rules.mirror.fail} |`);
P(`| ${rules.funnel.what} | ${rules.funnel.n} | ${rules.funnel.fail} |`);
P(`| ${rules.hiddenHalf.what} | ${rules.hiddenHalf.n} | ${rules.hiddenHalf.fail} |`);
P(`| ${rules.hiddenMirror.what} | ${rules.hiddenMirror.n} | ${rules.hiddenMirror.fail} |`);
P(`| ${rules.epsEqualsDetKappaNamed.what} | ${rules.epsEqualsDetKappaNamed.n} | ${rules.epsEqualsDetKappaNamed.fail} |`);
P(`| ${rules.right.what} | ${rules.right.crossings} crossings in ${rules.right.families} families | farthest from a right angle: ${rules.right.mostOff.toExponential(1)} |`);
P();
P(`Hidden symmetries tested on families they keep: ${T.hiddenTested}; with a crossing lost, mixed signs or ε ≠ det · κ: ${T.hiddenFaults}.`);
P();

// ---- Table K: the sides of a crown (crown.json, if crown.mjs has been run)
if (fs.existsSync(path.join(HERE, 'crown.json'))) {
  const K = JSON.parse(fs.readFileSync(path.join(HERE, 'crown.json'), 'utf8'));
  P('## K. The sides of a crown added by hand as bands');
  P();
  P(`From \`crown.json\` (\`node crown.mjs\`, run on ${K.host}): a side of a crown is a mirror line of the group, and where it is not a line of the family the mirror in it turns the weave over. The engine lists no class along a side (on \`22*22\` its "arc" happens to lie along one of the two). Here every side that is not a band is added as a class of its own, and every set of the classes in sight is tried with the sides in.`);
  P();
  P('| surface | state | sides: lines within R (a band already?) | all in sight + sides: general position | where three or more lines meet | sets tried | in general position, with a crossing | of those, descending | largest descending | test on it: motions, ε read, violations | patterns |');
  P('|---|---|---|---|---|---:|---:|---:|---|---|---|');
  for (const r of K.records) {
    const sides = r.sortsOfMirrorLine.map((x) => `${x.linesWithinR} (${x.aBandOfTheFamilyInSight ? 'a band' : 'not a band'})`).join('; ');
    if (r.note) { P(`| \`${r.sig}\` | ${st(r)} | ${sides} | | ${r.note} | | | | | | |`); continue; }
    const s = r.setsOfClassesInSightWithTheSides, t = r.test;
    P(`| \`${r.sig}\` | ${st(r)} | ${sides} | ${yn(r.withTheSides.generalPosition)} | ${esc(Object.keys(r.withTheSides.pointsWithThreeLinesOrMore).join('; '))} | ${s.tried} | ${s.inGeneralPositionWithACrossing} | ${s.ofThoseDescending} | ${s.largestDescending ? '{' + s.largestDescending.join(',') + '}' : 'none'} | ${t ? `${t.motions}, ${t.epsRead}, ${t.violations}` : ''} | ${t ? esc(Object.entries(t.tally).map(([k, v]) => patName(k) + ' ' + v).join(', ')) : ''} |`);
  }
  P();
  if (K.records.some((r) => r.withoutTheSides)) {
    P('Without the sides, the second test (section L) on every set of classes in sight that is in general position and has a crossing: is there any alternating weave on the orbifold?');
    P();
    P('| surface | state | sets in general position with a crossing | with an alternating weave on the orbifold | with none | not settled | with the sides in, on the largest descending set: the second test |');
    P('|---|---|---:|---:|---:|---:|---|');
    for (const r of K.records) { const w = r.withoutTheSides; if (!w) continue; const t2 = r.test && r.test.secondTest; P(`| \`${r.sig}\` | ${st(r)} | ${w.setsInGeneralPositionWithACrossing} | ${w.withAnAlternatingWeaveOnTheOrbifold}${w.largestWithOne ? ' (largest {' + w.largestWithOne.join(',') + '})' : ''} | ${w.withNone} | ${w.notSettled} | ${t2 ? `${t2.exists === true ? 'a weave' : t2.exists === false ? 'none' : 'not settled'}: ${t2.contradictions} contradictions in ${t2.relations} relations (${t2.relationsThatTurn} with the sign −1), ${t2.pieces} piece${t2.pieces === 1 ? '' : 's'}` : ''} |`); }
    P();
  }
  P('The named motions on the largest descending set:');
  P();
  for (const r of K.records) if (r.test) P(`- \`${r.sig}\` ${st(r)}, family {${r.test.family.join(',')}}: ` + esc(r.test.named.map((e) => `${e.code.replace(/-/g, '−')} ${e.what.replace(/ \(\d+:\w+\)/, '')}${e.isABand !== undefined ? (e.isABand ? ' [band]' : ' [no band]') : ''}${e.linesThroughIt !== undefined ? ' [' + e.linesThroughIt + ']' : ''}`).join('; ')));
  P();
}

// ---- Table L: the second test
{
  const W = T.weave;
  P('## L. An alternating weave on the orbifold: the second test');
  P();
  P('The first test (ε = +1 on every generator) asks whether the group keeps the checkerboard weave of the plane. The second asks whether it keeps *some* interlacing that alternates along every line. Any such interlacing is the checkerboard one turned over on some of the connected pieces that the lines make in the plane; so the two tests can differ only where the lines make more than one piece (`report.md`, section 5). The second test writes one relation for each pair of crossings that a motion of the group carries to one another, with the sign read at that crossing, and one for each pair of neighbouring crossings along a line, and looks for a contradiction (`census1.mjs`, `invariantWeave`).');
  P();
  P(`Families in general position with a crossing: ${W.families}. Verdicts: ${Object.entries(W.byVerdict).map(([k, v]) => `${v} ${k === 'checkerboard' ? 'the checkerboard weave of the plane' : k === 'checkerboard of the classes that cross' ? 'the checkerboard weave of the classes that cross (the family holds a class that crosses nothing, whose lines count in κ)' : k === 'another' ? 'an alternating weave that is not the plane\'s checkerboard weave' : k === 'none' ? 'none' : k}`).join('; ')}. Relations written: ${W.relations} (${W.relationsThatTurn} with the sign −1); relations lost (the image of the line on top is neither line of the crossing) ${W.relationsLost}; crossings on the orbifold ${W.crossingsOnTheOrbifold}, of which not seen with all four neighbours in the disc ${W.crossingsNotSeenWhole}; disagreements between the two tests ${W.faults}.`);
  P();
  P(`The two tests against each other: in the ${W.whereEpsIsPlusOne.families} families where ε = +1 on every generator, the second test finds ${W.whereEpsIsPlusOne.contradictions} contradictions and ${W.whereEpsIsPlusOne.relationsThatTurn} relations with the sign −1 (both must be 0: the checkerboard weave is kept). In the ${W.whereEpsIsNot.families} families where some generator has ε = −1: no alternating weave on the orbifold in ${W.whereEpsIsNot.none}, one all the same in ${W.whereEpsIsNot.weaveAllTheSame}, not settled in ${W.whereEpsIsNot.notSettled}.`);
  P();
  { const a = W.writtenOutAndTried.whereAWeaveExists, b = W.writtenOutAndTried.whereNone;
    P(`A check of the second test that does not use the tiles: the solution found is written out as an interlacing and every motion tested on the family (generators, named motions, and the others) is applied to it, crossing by crossing. In the ${a.families} families where a weave exists: ${a.motions} motions, ${a.crossingsCompared} crossings compared, **${a.crossingsTurned} turned over**, ${a.crossingsLost} lost. In the ${b.families} families where none exists: ${W.contradictions} contradictions, of which ${W.contradictionsAmongCopies} among the copies of one crossing (in ${W.familiesWithAContradictionAmongCopies} families): so in every one of them the group does keep an interlacing (the partial solution: ${b.crossingsCompared} crossings compared over ${b.motions} motions, ${b.crossingsTurned} turned over), but none that alternates along every line.`);
    P(); }
  P('The families where the first test says no and the second yes:');
  P();
  P('| surface | state | family | the weave | crossings on the orbifold | pieces on the orbifold | relations (with the sign −1) | turned over (ε = −1) by |');
  P('|---|---|---|---|---:|---:|---|---|');
  for (const r of full) for (const [name, f] of famsOf(r)) { const w = f.weaveOnTheOrbifold; if (!w || f.descends !== false || w.exists !== true) continue; P(`| \`${r.sig}\` | ${st(r)} | ${name} {${f.classes.join(',')}} | ${wv(f).replace(/^yes: /, '')} | ${w.crossingsOnTheOrbifold} | ${w.pieces} | ${w.relations} (${w.turnedRelations}) | ${esc(turned(f))} |`); }
  P();
  P(`"Pieces on the orbifold": the connected pieces of the family's lines on the orbifold (crossings joined along lines and by the group). Each piece can be turned over by itself, so where a weave exists there are 2 to the power of that number. Families with more than one piece: ${W.withMoreThanOnePiece}; families holding a class that crosses nothing: ${W.withClassesThatCrossNothing}.`);
  P();
  const many = [];
  for (const r of full) for (const [name, f] of famsOf(r)) { const w = f.weaveOnTheOrbifold; if (w && w.pieces > 1) many.push(`\`${r.sig}\` ${st(r)} ${name} {${f.classes.join(',')}}: ${w.pieces} pieces, ${wv(f)}`); }
  if (many.length) { P('More than one piece: ' + many.join('; ') + '.'); P(); }
}

// ---- Table M: which crossings are centres of half turns (centres.mjs, run after the census)
if (fs.existsSync(path.join(HERE, 'centres.json'))) {
  const Z = JSON.parse(fs.readFileSync(path.join(HERE, 'centres.json'), 'utf8')), zt = Z.totals;
  P('## M. Which crossings are centres of half turns');
  P();
  P(`For every crossing on the orbifold of every family in general position with a crossing, the half turn about the crossing (\`centres.mjs\`, \`centres.json\`; \`report.md\`, section 7.1). It is in the group (then the crossing is at a cone point of order 2), or it is a symmetry of the surface that the group does not have and it keeps the family (a hidden centre), or it does not keep the family. Families ${zt.families}, crossings ${zt.crossings}: at a cone point of order 2 ${zt.order2}, at a hidden centre ${zt.hidden}, neither ${zt.ordinary} (told in the census's picture ${zt.ordinaryInTheCensusPicture}, in a picture centred on the crossing ${zt.ordinaryInACentredPicture}), undecided ${zt.undecided}. Where the half turn keeps the family, ε was read at the other crossings: ${zt.epsOthers} readings, not +1: ${zt.epsNotPlus}. Made on ${Z.host} (${Z.node}) from the census of ${Z.censusMade}.`);
  P();
  P('| surface | state | family | crossings on the orbifold | at a cone point of order 2 (pairs of classes; where) | at a hidden centre (pairs of classes) | neither |');
  P('|---|---|---|---:|---|---|---:|');
  const pt = (o) => Object.entries(o).map(([k, n]) => `${k.replace('x', '×')}: ${n}`).join(', ');
  for (const row of Z.families) P(`| \`${row.sig}\` | ${row.state} | ${row.family} {${row.classes.join(',')}} | ${row.crossings} | ${row.order2 ? `${row.order2} (${pt(row.pairs.order2)}; ${[...new Set(row.at)].sort().join(', ')})` : '0'} | ${row.hidden ? `${row.hidden} (${pt(row.pairs.hidden)})` : '0'} | ${row.ordinary} |`);
  P();
}

// ---- fields
P('## Fields of census.json');
P();
P('Top level: `what`, `made`, `host`, `node`, `repo` (`path`, `commit`, `engineFiles`: the first 16 hex digits of the SHA-256 of each module read), `scripts` (the same for `lab.mjs`, `census1.mjs`, `sweep.mjs`), `surfaces`, `states`, `boundPerRecordSeconds`, `seconds`, `records`.');
P();
P('A record (one surface at one state):');
P();
const doc = [
  ['sig, state, seed', 'the signature; `default` (seed 0) or `generic-1`, `-2`, `-3` (seeds 1, 2, 3)'],
  ['skipped / failed / sameAs, note', 'instead of the fields below: flat `2222`; a record that failed or timed out; a state that is the default state again'],
  ['address, signature', 'the page\'s own address of the state (`k=…&p=…&c=…`: the pants, then each cut\'s Length_Twist_id_kind) and the signature as the page prints it'],
  ['R, Rx', 'lines are listed that pass within R of the middle of the picture; crossings within Rx = R − 0.15'],
  ['coreRadius, coreInside', 'the farthest corner of the tiles taken as one of each kind nearest the middle; whether it is within Rx'],
  ['loose', 'true where the page falls back to non-simple classes (no simple class: three features)'],
  ['lmin, cutInForce, capped', 'the shortest class; the page\'s cut (a class is in sight below cutInForce times lmin); whether the engine\'s search was capped'],
  ['tiles, kindsOfTile, generators', 'tiles of the picture (halves of pairs of pants); kinds of tile under the group; size of the generating set used'],
  ['areaCount', '`kinds`, `kindsWithAStabilizer` (tiles of a collar\'s top pants: kept by that pants\' mirror), `flatKinds`, `areaOverPi` (one tile of each kind, each over its stabilizer\'s order), `minusTwoChi` (from the signature\'s text), `agrees`'],
  ['membershipOutTo, tilesForMembership', 'the tiles alone are listed farther out, for the question "is this motion in the group?"'],
  ['features, cuts', 'the surface\'s features, and its cuts with Length, Twist and what each is'],
  ['classes[]', '`k` (0: the shortest), `len`, `simple`, `glide` (its holonomy is a glide), `onMirror`, `cut` (the cut it is, if any) and `cutIs` (waist, cut, hidden cut, mirror, neck, arc, funnel cuff), `through` (bits: handles whose waist it crosses an odd number of times), `part` (which cone points it parts from which: the page\'s `partOf` on the copies of the cone points in sight; it is given no witness on a handle\'s waist here, so for a class near a handle "\\|PQ" may stand for "divides nothing", and the tables print a part only where it has cone points on both sides), `inSight`'],
  ['lineListCheck', 'the engine\'s list of lines against the lines made again from one line of each class: `classes`, `checked`, `orbitLines`, `listedLines`, `missingFromList`, `notInOrbit`, `periodNotCovered`'],
  ['namedNotInGroup, namedSkipped', 'named motions that failed the membership test (none); mirrors too far out to be tested'],
  ['kappaOfClasses', 'for each named motion (`motions`) and each class in sight (`byClass`: a string of signs): whether an odd number of that class\'s own lines part x from g x'],
  ['symmetries', '`searchedWithin`, `found`, `inGroup`, `notInGroup`, `ofTheSurface` (carry the group to itself), `ofThePictureOnly`, `notDecided`, `index` (cosets found + 1), `cosetsNotTold`, `sorts[]` (`what`, `found`); or `note`'],
  ['families', '`sight`, `two`, `general`, `descending`: each a family as below, or null; `descending` may be `{ sameAs, classes, setsAsLarge }`'],
  ['widerPicture', 'present if a wider picture was made to read ε on a motion that the first picture could not show: its `R`, `tiles`, `lines`'],
  ['subFamiliesSearched', 'true if every set of classes was tried (22 classes at most)'],
  ['ms', 'time taken'],
];
P('| field | meaning |');
P('|---|---|');
for (const [a, b] of doc) P(`| \`${a}\` | ${b} |`);
P();
P('A family:');
P();
const fdoc = [
  ['classes, lengths', 'the classes of the family (their numbers `k`) and their lengths'],
  ['lines, crossings, vertices', 'in the picture: lines within R; crossings (pairs of lines) within Rx; distinct crossing points'],
  ['generalPosition', 'no three lines through one point, and no line listed twice'],
  ['leastGapBetweenVertices, linesListedTwice', 'the least distance between two different crossing points nearer than 0.001 (null: none); lines that appear under two classes'],
  ['coincidences[]', 'one entry for each point of the orbifold with three or more lines: `lines`, `where` (cone point, corner, on a mirror line, elsewhere), `classes` (of the lines), `points` (copies in the picture), `centreOf` (a hidden turn about it, if one is found)'],
  ['crossingsUndefined', 'crossings through which a third line passes (no interlacing is read there)'],
  ['crossingsOnMirrorBands', '`n`: crossings of a mirror line of the group with another line; `mostOffARightAngle`'],
  ['alternationDefects', '`bad` of `pairs`: neighbouring crossings along a line that are both over or both under (null where not in general position)'],
  ['onOrbifold', '`vertices`: crossing points up to the group; `verticesSeenInAnInnerDisc`; `byLinesThrough`; `crossingsOfClassPairs` ("0x2": 2 means classes 0 and 2 cross twice on the orbifold)'],
  ['motions', '`tested`; `epsRead` (ε read on the motion itself, κ known); `epsReadOnConjugates`, `epsReadInAWiderPicture` (generators and named motions only); `tally` by pattern; `examples`; `failures` (`linesLost`, `crossingsLost`, `kappaDisagrees`, `mixed`, `kappaUnknown`, `violations`: all must be 0)'],
  ['generators', '`n`; how ε was got on each (`epsRead`, `epsReadOnAConjugate`, `epsReadInAWiderPicture`, `byKappaOnly`, `unknown`); `turned`: how many turn the weave over'],
  ['named[]', '`name`, `role`, `inGroup`, `eps` (0: not read; null: not in general position), `epsReadOn`, `det`, `kappa`, `detKappa`, `crossingsCompared`, `linesThroughIt` (turns), `isABand` (mirrors, slides)'],
  ['noCrossing, descends', '`descends`: true if no generator turns the weave over; null if the family has no crossing, is not in general position, or a generator is unknown'],
  ['classesThatCrossNothing, descendsWithoutThem', 'the classes of the family none of whose lines has a crossing; whether ε = +1 on every generator for the family without them (null where there is no such class)'],
  ['weaveOnTheOrbifold', 'the second test (null where the family is not in general position or has no crossing): `exists` (true, false, or null: not settled), `verdict` (`checkerboard`: the plane\'s; `checkerboard of the classes that cross`; `another`; `none`; `not settled`), `contradictions`, `relations`, `turnedRelations` (relations between two copies of a crossing with the sign −1), `relationsLost` (must be 0), `crossingsOnTheOrbifold`, `crossingsNotSeenWhole` (no copy in the disc has its four neighbours there), `pieces` (connected pieces of the lines on the orbifold), `contradictionsAmongCopies` and `contradictionsAlongLines` (the first kind forbids every interlacing the group keeps; the second says those it keeps do not alternate), `triedOnTheMotions` (the solution written out and every motion tested applied to it: `motions`, `motionsThatTurnACrossing`, `crossingsCompared`, `crossingsTurned`, `crossingsLost`), `FAULT` (the two tests, or the solution and the motions, disagree: none)'],
  ['characterTrivialOnGenerators, characterTrivialByClasses', 'det · κ = +1 on every generator (defined also where not in general position); the same computed from the classes\' own signs'],
  ['turnedOverBy, signTurnedBy', 'the named motions that turn the weave over; the named motions with det · κ = −1 (the same list, kept also where there is no crossing)'],
  ['hidden[]', 'the hidden turns and mirrors, sorted by what they do to this family: `what`, `keepsThisFamily`, `eps`, `det`, `kappa`, `detKappa`, `at`, `linesThroughIt`, `isABand`, `found`, `FAULT`'],
  ['rules (sight only)', 'the points where three or more lines pass, as rules for sub-families: `where`, `lines`, `classes` (class: lines of it there), `points`'],
  ['dropped, setsAsLarge, allAsLarge (general)', 'the classes left out and at which points they would make a third line; how many sets are as large; each with whether det · κ = +1 on every generator'],
];
P('| field | meaning |');
P('|---|---|');
for (const [a, b] of fdoc) P(`| \`${a}\` | ${b} |`);
P();
P('`motions.json` holds every motion tested, record by record: source (`named`, `gen`: a generator, `bulk`: a motion that carries the tile nearest the middle of some kind onto another tile of that kind), type, what it is, how far it moves the middle, the handles it runs through, and its code of three signs on each family.');
P();

fs.writeFileSync(path.join(HERE, 'census.md'), out.join('\n') + '\n');
fs.writeFileSync(path.join(HERE, 'checks.json'), JSON.stringify({ made: C.made, host: C.host, commit: C.repo.commit, totals: T, rules, instances: Object.fromEntries(Object.entries(inst).map(([k, v]) => [k, v.length])) }, null, 1));
console.log(`census.md: ${out.length} lines; tests ${T.motions}, eps read ${T.epsRead}, violations ${T.failures.violations}, tally ${JSON.stringify(T.tally)}`);
console.log('second test: ' + JSON.stringify(T.weave));
console.log('rules: ' + Object.entries(rules).map(([k, v]) => k + ' ' + (v.n !== undefined ? v.n : v.crossings) + (v.fail !== undefined ? ' fail ' + v.fail : '')).join('; '));
