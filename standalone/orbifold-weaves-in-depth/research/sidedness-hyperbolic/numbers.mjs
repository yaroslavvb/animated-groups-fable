// numbers.mjs — counts that report.md quotes and census.md does not print, all from census.json.
//
//   node numbers.mjs > numbers.txt

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// (copy in orbifold-weaves-in-depth/research: census.json is read from $CENSUS_OUT, default this folder, where sweep.mjs writes it)
const C = JSON.parse(fs.readFileSync(path.join(process.env.CENSUS_OUT || HERE, 'census.json'), 'utf8'));
const full = C.records.filter((r) => r.families && r.families.sight);
const famsOf = (r) => Object.entries(r.families).filter(([, f]) => f && f.motions);
const sg = (v) => (v > 0 ? '+' : v < 0 ? '-' : v === null || v === undefined ? '.' : '0');
const code = (e) => '(' + sg(e.eps) + ',' + sg(e.det) + ',' + sg(e.kappa) + ')';
const add = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
const show = (title, o) => { console.log(title); for (const [k, v] of Object.entries(o).sort()) console.log('   ' + String(v).padStart(5) + '  ' + k); };

console.log(`census of ${C.made} on ${C.host} (node ${C.node}), commit ${C.repo.commit}`);

// 1. hidden turns and mirrors: what they do, in families in general position
{
  const t = {}, q = {};
  for (const r of full) for (const [name, f] of famsOf(r)) for (const h of f.hidden || []) {
    if (!h.keepsThisFamily) { add(t, 'does not keep the family: ' + h.what, h.found); continue; }
    if (!f.generalPosition) continue;
    const what = h.what + (h.linesThroughIt !== undefined ? ' with ' + h.linesThroughIt + ' line(s) through its centre' : '') + (h.isABand !== undefined ? (h.isABand ? ' along a band' : ' along no band') : '');
    add(t, code(h) + ' ' + what, h.found);
    if (/turn of order 4/.test(h.what)) add(q, `${r.sig} ${r.state} ${name} {${f.classes.join(',')}}: ${code(h)} ${h.what} about ${h.at === 'elsewhere' ? 'a point that is no feature' : 'the ' + h.at} [${h.linesThroughIt} lines through it]`, h.found);
  }
  show('1. Hidden turns and mirrors on the families in general position that they keep (motions found, by what they do):', t);
  show('1a. Hidden quarter turns, family by family:', q);
}

// 2. the named motions, by role and pattern (families in general position, eps read anyhow)
{
  const t = {};
  for (const r of full) for (const [, f] of famsOf(r)) {
    if (!f.generalPosition) continue;
    for (const e of f.named) {
      if (e.missing || !e.eps || !e.kappa) continue;
      const order = /half turn/.test(e.name) ? 2 : (/turn of order (\d+)/.exec(e.name) || [])[1] | 0;
      const what = e.role === 'cone' || e.role === 'corner' ? `turn of order ${order} at a ${e.role === 'cone' ? 'cone point' : 'corner'}, ${e.linesThroughIt} line(s) through it` : e.role === 'mirror' ? (/crown/.test(e.name) ? 'mirror in a side of a crown' : 'mirror in a mirror boundary') + (e.isABand ? ', a band' : ', not a band') : e.role === 'through' ? 'slide through a handle' : e.role === 'waist' ? 'slide once round a handle\'s waist' : 'slide along ' + (/mirror/.test(e.name) ? 'a mirror boundary' : /funnel/.test(e.name) ? 'a funnel\'s cuff' : /neck/.test(e.name) ? 'a crown\'s neck' : 'a cut') + (e.isABand ? ', a band' : ', not a band');
      add(t, code(e) + ' ' + what);
    }
  }
  show('2. Named motions with eps read (on the motion, a conjugate or a wider picture), families in general position:', t);
}

// 3. the two shortest classes that cross: crossings on the orbifold against the verdict
{
  const t = {};
  for (const r of full) { const f = r.families.two; if (!f) continue; add(t, `${f.onOrbifold.vertices} crossing(s) on the orbifold, general position ${f.generalPosition}, descends ${f.descends}` + (f.descends === false ? ' (turned over by: ' + [...new Set(f.turnedOverBy.map((x) => x.replace(/ at the cone point \w+/, '').replace(/ \d+( \(length [0-9.]+\))?$/, '').replace(/ \(the shortest.*$/, '').replace(/ of handle \d+/, '').replace(/^mirror: mirror$/, 'a mirror that is not a band').replace(/^mirror: crown line.*$/, 'a side of the crown')))].sort().join('; ') + ')' : '')); }
  show('3. The two shortest classes that cross, over all states:', t);
}

// 4. families by verdict
{
  const t = {};
  for (const r of full) for (const [name, f] of famsOf(r)) add(t, `${name}: ${!f.generalPosition ? 'not in general position' : f.noCrossing ? 'no crossing' : f.descends === true ? 'descends' : f.descends === false ? 'does not descend' : 'no verdict'}`);
  show('4. Families by verdict:', t);
}

// 4a. the two tests side by side
{
  const t = {};
  for (const r of full) for (const [name, f] of famsOf(r)) { const w = f.weaveOnTheOrbifold; if (!w) continue; add(t, `${name}: eps = +1 on every generator ${f.descends}; an alternating weave on the orbifold: ${w.verdict}`); }
  show('4a. Families in general position with a crossing, by the two tests:', t);
  const u = {};
  for (const r of full) { const f = r.families.two, w = f && f.weaveOnTheOrbifold; if (!w) continue; add(u, `${f.onOrbifold.vertices} crossing(s) on the orbifold: ${w.verdict}`); }
  show('4b. The two shortest classes that cross, by the second test:', u);
}

// 5. hidden symmetries: cosets + 1 by surface and state, and what was rejected
{
  console.log('5. Symmetries the group does not have (cosets found + 1; of the surface / of the picture only / not decided):');
  const by = {};
  for (const r of full) { const s = r.symmetries; (by[r.sig] = by[r.sig] || []).push(!s || s.note ? '-' : `${s.index} (${s.ofTheSurface}/${s.ofThePictureOnly}/${s.notDecided})`); }
  for (const [sig, a] of Object.entries(by)) console.log('   ' + sig.padEnd(8) + a.join('  ·  '));
}

// 6. how far the pictures reach
{
  let rmin = Infinity, rmax = 0, tmax = 0, lmax = 0, wide = 0;
  for (const r of full) { rmin = Math.min(rmin, r.R); rmax = Math.max(rmax, r.R); tmax = Math.max(tmax, r.tiles); lmax = Math.max(lmax, r.families.sight.lines); if (r.widerPicture) wide++; }
  console.log(`6. Pictures: R from ${rmin} to ${rmax}; most tiles ${tmax}; most lines ${lmax}; records where a wider picture was made ${wide}; core not inside the disc: ${full.filter((r) => !r.coreInside).length}`);
  console.log(`   time: ${C.seconds} s for the sweep; slowest record ${Math.max(...full.map((r) => r.ms))} ms`);
}

// 7. the hidden symmetries at the generic states: what they do to each family (the weave on the orbifold, and whether
//    it goes down once more, to the quotient by the hidden symmetry)
{
  console.log('7. Hidden turns and mirrors at the generic states, family by family (families in general position that they keep):');
  const by = {};
  for (const r of full) {
    if (r.state === 'default') continue;
    for (const [name, f] of famsOf(r)) {
      if (!f.generalPosition || !f.crossings) continue;
      const hs = (f.hidden || []).filter((h) => h.keepsThisFamily);
      if (!hs.length) continue;
      const turnsIt = hs.some((h) => h.eps < 0), txt = [...new Set(hs.map((h) => `${code(h)} ${h.what.replace(/^hidden /, '')}${h.linesThroughIt !== undefined ? ' [' + h.linesThroughIt + ']' : ''}${h.isABand !== undefined ? (h.isABand ? ' [band]' : ' [no band]') : ''}`))].sort().join('; ');
      const key = `${r.sig} ${name}: descends ${f.descends}; a hidden symmetry turns it over: ${turnsIt}; ${txt}`;
      (by[key] = by[key] || []).push(r.state.replace('generic-', 'g'));
    }
  }
  for (const [k, v] of Object.entries(by).sort()) console.log('   ' + k + '   (' + v.join(', ') + ')');
}

// 8. the second test's own totals
{
  let fam = 0, rel = 0, turn = 0, contra = 0, copies = 0, cmp = 0, cmpTurned = 0, notWhole = 0, pieces2 = 0;
  for (const r of full) for (const [, f] of famsOf(r)) { const w = f.weaveOnTheOrbifold; if (!w) continue; fam++; rel += w.relations; turn += w.turnedRelations; contra += w.contradictions; copies += w.contradictionsAmongCopies; cmp += w.triedOnTheMotions.crossingsCompared; cmpTurned += w.exists === true ? w.triedOnTheMotions.crossingsTurned : 0; notWhole += w.crossingsNotSeenWhole ? 1 : 0; if (w.pieces > 1) pieces2++; }
  console.log(`8. The second test: ${fam} families; ${rel} relations, ${turn} with the sign -1; ${contra} contradictions, ${copies} among copies; families with a crossing not seen whole ${notWhole} (their verdict then rests on a contradiction, or on eps = +1); the solution tried on the motions: ${cmp} crossings compared, turned where a weave exists ${cmpTurned}; families with more than one piece ${pieces2}`);
}

// 9. spheres with cone points and cusps, no mirror: the turns at the cone points and the motions round the cusps
//    generate the group, so det * kappa = +1 on all of it exactly when no cone point of order 2 has one line alone
//    through it and no cone point of order 4 has a line through it (report.md, section 4.5)
{
  const SPHERES = ['3333', '2233', '2223', '2345', '22222', '234567', '237', '23i', 'iiii'];
  const order = (e) => (/half turn/.test(e.name) ? 2 : Number((/turn of order (\d+)/.exec(e.name) || [])[1]));
  console.log('9. Spheres with cone points and cusps: "descends" against the lines through the cone points (families in general position with a crossing):');
  let fams = 0, agree = 0, differ = 0, none = 0, noneDesc = 0, some = 0, someDesc = 0, missing = 0;
  for (const sig of SPHERES) {
    const t = {};
    for (const r of full) {
      if (r.sig !== sig) continue;
      for (const [, f] of famsOf(r)) {
        if (!f.generalPosition || f.noCrossing) continue;
        const cones = f.named.filter((e) => e.role === 'cone' && !e.missing);
        if (cones.length !== r.features.filter((x) => x.kind === 'cone').length) missing++;
        const one = cones.filter((e) => order(e) === 2 && e.linesThroughIt === 1).length, two = cones.filter((e) => order(e) === 2 && e.linesThroughIt === 2).length;
        const four = cones.filter((e) => order(e) === 4 && e.linesThroughIt > 0).length, other = cones.filter((e) => order(e) !== 2 && e.linesThroughIt > 0).length, any = cones.filter((e) => e.linesThroughIt > 0).length;
        fams++;
        if ((one === 0 && four === 0) === f.descends) agree++; else differ++;
        if (!any) { none++; if (f.descends) noneDesc++; } else { some++; if (f.descends) someDesc++; }
        add(t, `descends ${f.descends}; cone points of order 2 with one line through them ${one}, with two ${two}; cone points of another order with a line through them ${other}`);
      }
    }
    for (const [k, v] of Object.entries(t).sort()) console.log('   ' + sig.padEnd(7) + String(v).padStart(3) + '  ' + k);
  }
  console.log(`   ${fams} families. The rule "descends exactly when no cone point of order 2 has one line alone through it and no cone point of order 4 has a line through it": agrees ${agree}, differs ${differ}. No line through any cone point: ${none} families, descend ${noneDesc}. A line through some cone point: ${some} families, descend ${someDesc}. Families where a cone point's turn is not among the named motions: ${missing}`);
  // 9a. the motions round the cusps
  const M = JSON.parse(fs.readFileSync(path.join(process.env.CENSUS_OUT || HERE, 'motions.json'), 'utf8'));
  let par = 0, readings = 0, minus = 0;
  const where = {};
  for (const r of M.records) for (const mo of r.motions) {
    if (mo[1] !== 'parabolic') continue;
    par++; add(where, r.sig);
    for (const code of mo.slice(5)) { readings++; if (code[2] !== '+') minus++; }
  }
  console.log(`9a. Parabolic motions tested (motions.json): ${par} (${Object.entries(where).map(([k, v]) => k + ' ' + v).join(', ')}); readings of kappa on a family ${readings}, not +1: ${minus}`);
}

// 10. hidden half turns at the generic states: do they keep every family they were tried on?
{
  let kept = 0, notKept = 0, keptD = 0, notKeptD = 0;
  const where = {};
  for (const r of full) for (const [name, f] of famsOf(r)) for (const h of f.hidden || []) {
    if (h.what !== 'hidden half turn') continue;
    if (r.state === 'default') { if (h.keepsThisFamily) keptD += h.found; else notKeptD += h.found; continue; }
    if (h.keepsThisFamily) kept += h.found; else { notKept += h.found; add(where, `${r.sig} ${r.state} ${name}`, h.found); }
  }
  console.log(`10. Hidden half turns found, tried on each family of their record: at the generic states they keep the family ${kept} times, do not ${notKept}${notKept ? ' (' + Object.entries(where).map(([k, v]) => k + ': ' + v).join('; ') + ')' : ''}; at the default states ${keptD} and ${notKeptD}`);
}
