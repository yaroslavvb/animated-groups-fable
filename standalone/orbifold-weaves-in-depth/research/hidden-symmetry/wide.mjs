// wide.mjs — the whole symmetry search (analyse.mjs) at many states drawn over a wide range of every Length and Twist.
//
//   node wide.mjs <sig> [n=20] [seed0=101] [--lo=1] [--hi=4.2] [--tw=0.5] [--cut=1.9] [--rsmax=2.7] [--rtest=2.2] [--budget=50] [--out=data/wide-<sig>.jsonl]
//
// genericState (hslib.mjs) keeps every Length within a quarter of the page's default; here each Length is drawn
// evenly between --lo and --hi and each Twist between -tw and +tw (mulberry32, seed0 + i for state i). A state whose
// covering radius is above --rsmax is kept apart ("capped"): there the flags tried do not reach every coset, so
// the index printed is a lower bound. The file written holds one line per state; a tally is printed at the end.
import fs from 'node:fs';
import { modelOf, cutAll, setLen, setTw, refresh, encode } from './hslib.mjs';
import { analyse } from './analyse.mjs';

const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith('--')), pos = args.filter((a) => !a.startsWith('--'));
const opt = (name, dflt) => { const f = flags.find((a) => a.startsWith('--' + name + '=')); return f ? f.slice(name.length + 3) : dflt; };
const sig = pos[0] || '3333', N = Number(pos[1] || 20), seed0 = Number(pos[2] || 101);
const lo = Number(opt('lo', 1)), hi = Number(opt('hi', 4.2)), TW = Number(opt('tw', 0.5)), budget = Number(opt('budget', 50)) * 1000;
// (copy in research/: the states go to $HS_JSON_DIR, default data/json, unless --out is given)
const outFile = opt('out', `${process.env.HS_JSON_DIR || 'data/json'}/wide-${sig.replace(/\*/g, 'x')}.jsonl`);
fs.mkdirSync(outFile.replace(/\/[^/]*$/, '') || '.', { recursive: true });
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function stateOf(i) {
  const m = cutAll(modelOf(sig)), rnd = mulberry32(seed0 + i);
  for (let k = 0; k < 5; k++) rnd();
  if (m.kind !== 'H') return m;
  for (const [id, cut] of Object.entries(m.st.cuts)) {
    if (cut.arc !== undefined) continue;
    setLen(m, id, lo + rnd() * (hi - lo), true);
    if (cut.mir === undefined) setTw(m, id, (rnd() - 0.5) * 2 * TW, true);
  }
  refresh(m);
  return m;
}
const t00 = Date.now(), rows = [];
let notRun = 0;
for (let i = 0; i < N; i++) {
  if (Date.now() - t00 > budget) { notRun++; continue; }
  const t0 = Date.now();
  let rec;
  try {
    const m = stateOf(i), state0 = encode(m);
    const o = analyse(m, { CUT: Number(opt('cut', 1.9)), RsMax: Number(opt('rsmax', 2.7)), Rtest: Number(opt('rtest', 2.2)) }).out;
    if (o.note) rec = { i, state: state0, note: o.note, classes: o.classes };
    else rec = { i, state: o.state || state0, cov: o.covering.radius, capped: !!o.covering.open, hiddenComplete: !!o.covering.hiddenComplete, classes: o.classes.length,
      lens: o.classes.map((c) => +c.len.toFixed(4)), index: o.symmetries.index, rotIndex: o.symmetries.indexPreserving, sameClass: o.symmetries.everyClassToItself,
      cones: o.symmetries.conesKept, hidden: o.hidden.orbits, otherTurns: o.hidden.otherTurns, perFD: o.places.perFundamentalDomainByMultiplicity, at: o.places.all, multipleAt: o.places.multiple };
  } catch (e) { rec = { i, error: String(e.message).slice(0, 160) }; }
  rec.s = +((Date.now() - t0) / 1000).toFixed(1);
  rows.push(rec);
}
fs.writeFileSync(outFile, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
// ---- the tally
const tally = (list, f) => { const o = {}; for (const r of list) { const k = f(r); o[k] = (o[k] || 0) + 1; } return JSON.stringify(o); };
const ok = rows.filter((r) => r.index !== undefined), whole = ok.filter((r) => !r.capped), capped = ok.filter((r) => r.capped);
console.log(`${sig}: ${N} states asked (Lengths ${lo}..${hi}, Twists -${TW}..${TW}, seeds ${seed0}..${seed0 + N - 1}), ${rows.length} run, ${notRun} not run (time), ${rows.filter((r) => r.error).length} errors, ${rows.filter((r) => r.note).length} with no crossing near the middle; ${((Date.now() - t00) / 1000).toFixed(0)} s`);
console.log(`  whole search (covering radius within ${opt('rsmax', 2.7)}): ${whole.length} states, covering radius ${whole.length ? Math.min(...whole.map((r) => r.cov)) + ' .. ' + Math.max(...whole.map((r) => r.cov)) : '-'}`);
console.log(`     index ${tally(whole, (r) => r.index)}  of rotations ${tally(whole, (r) => r.rotIndex)}  hidden half-turn centres per fundamental domain ${tally(whole, (r) => r.hidden)}  other hidden turns ${tally(whole, (r) => JSON.stringify(r.otherTurns))}`);
console.log(`     classes in sight ${tally(whole, (r) => r.classes)}  every class to itself ${tally(whole, (r) => r.sameClass)}  cone points kept ${tally(whole, (r) => r.cones)}`);
console.log(`     places per fundamental domain by lines through ${tally(whole, (r) => JSON.stringify(r.perFD))}`);
console.log(`     places with 3 lines or more that are neither a hidden centre nor a cone point: ${whole.reduce((a, r) => a + (r.multipleAt ? r.multipleAt.neither : 0), 0)} (in ${whole.filter((r) => r.multipleAt && r.multipleAt.neither).length} states); crossing places at hidden centres / at cone points / at neither, summed: ${whole.reduce((a, r) => a + r.at.hiddenCentre, 0)} / ${whole.reduce((a, r) => a + r.at.conePoint, 0)} / ${whole.reduce((a, r) => a + r.at.neither, 0)}`);
if (capped.length) console.log(`  capped (covering radius above the cap; the index is a lower bound): ${capped.length} states, index ${tally(capped, (r) => r.index)}, hidden centres found ${tally(capped, (r) => r.hidden)}`);
for (const r of rows) if (r.error || r.note) console.log(`  state ${r.i}: ${r.error ? 'ERROR ' + r.error : r.note}`);
