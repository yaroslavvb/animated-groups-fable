// sweep.mjs — what happens to the crossings of Rings and of the chainmail while ONE slider moves.
//   node sweep.mjs <sig> [steps=160] [seed=1]     writes data/sweep-<sig>.json
// The surface is cut down to pants and put in a generic state (lib.mjs, generic). Then the first cut that has a
// Twist is swept over its whole run (-0.5 .. 0.5), and after that its Length from 0.8 to 4. At every step, for
// each feature's curve nearest the middle: how many crossings it has with each other feature's curves (an
// invariant of the surface's shape: all copies of a feature are alike), and how often the "entering" rule fails to
// alternate along it. A change of the first between two steps is a lens between two curves born or gone (a
// Reidemeister II move); a change of the second with the first unchanged is a crossing passing through a third
// curve (a Reidemeister III move, or a point coming to lie in three insides).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { modelOf, generic, M } from './lib.mjs';
import { analyse } from './static.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sig = process.argv[2] || '3333', N = Number(process.argv[3] || 160), seed = Number(process.argv[4] || 1);
const m = generic(modelOf(sig), seed);
const flat = m.kind === 'E';
const cutId = flat ? 1 : Object.keys(m.st.cuts).find((id) => m.st.cuts[id].mir === undefined && m.st.cuts[id].arc === undefined && m.st.cuts[id].crown === undefined) || Object.keys(m.st.cuts)[0];
const start = flat ? { len: m.st.len, tw: m.st.tw } : { len: m.st.cuts[cutId].len, tw: m.st.cuts[cutId].tw };
const out = { sig, address: M.encode(m), cut: cutId, start, steps: N, sweeps: {} };
const key = (a) => a.perFeat.map((f) => (f.none ? '-' : Object.entries(f.withFeat).sort().map(([k, v]) => k + v).join('.'))).join('|');
const dkey = (a) => a.perFeat.map((f) => (f.none ? '-' : f.enterDefects)).join(',');
for (const [what, lo, hi] of [['tw', -0.5, 0.5], ['len', 0.8, 4]]) {
  for (const kind of ['rings', 'chain']) {
    const seq = [];
    let prev = null, r2 = 0, r3 = 0, lop = 0, fail = 0;
    for (let i = 0; i <= N; i++) {
      const v = lo + ((hi - lo) * i) / N;
      M.setLen(m, cutId, what === 'len' ? v : start.len, true); M.setTw(m, cutId, what === 'tw' ? v : start.tw, true); M.refresh(m);
      let a;
      try { a = analyse(m, kind); } catch { fail++; continue; }
      if (a.lopsided) lop++;
      const k = key(a), d = dkey(a);
      if (prev) { if (k !== prev.k) r2++; else if (d !== prev.d) r3++; }
      if (!seq.length || seq[seq.length - 1].orb !== a.orbifoldCrossings || seq[seq.length - 1].d !== d) seq.push({ at: Math.round(v * 1e4) / 1e4, orb: a.orbifoldCrossings, d, deg: a.perFeat.map((f) => (f.none ? '-' : f.neighbours)).join(','), chordMin: a.chordMin });
      prev = { k, d };
    }
    out.sweeps[what + ':' + kind] = { lensEvents: r2, tripleEvents: r3, lopsidedSteps: lop, failed: fail, runs: seq };
    console.log(`${sig} cut ${cutId} ${what} ${lo}..${hi} ${kind}: steps where the crossing table changed ${r2}, where only the entering rule's defects changed ${r3} (lopsided ${lop}, failed ${fail}); crossings on the orbifold: ${seq.map((s) => s.orb).join(' ')}`);
  }
}
M.setLen(m, cutId, start.len, true); M.setTw(m, cutId, start.tw, true);
fs.mkdirSync(path.join(HERE, 'data'), { recursive: true });
fs.writeFileSync(path.join(HERE, 'data', 'sweep-' + sig.replace(/\*/g, 's') + '.json'), JSON.stringify(out, null, 1));
