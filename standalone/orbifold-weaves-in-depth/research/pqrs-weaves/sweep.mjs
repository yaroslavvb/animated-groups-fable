// sweep.mjs — does the order at any crossing change while Twist or Length moves? One surface per run:
//   SIG=3333 node sweep.mjs        writes sweep-<SIG>.json and prints a table
// For each prototype: Twist from -0.5 to 0.5 (and -1.25..1.25 where the page offers "Extended Twist"), then Length
// across what the page allows at Twist 0.2. At each step the scene is built as the page's tests build it, its
// crossings are found, the prototype's rule is checked, and the crossings are compared with the step before
// (ribbons known again by family and nearest position).
import fs from 'node:fs';
// (copy in orbifold-weaves-in-depth/research: the PQRS engine is the repo's docs/pqrs-weaves, four folders up; was ./copy/pqrs-weaves, the same files)
import { keyOf, kindOf, nominalSliderRange } from '../../../../docs/pqrs-weaves/pqrs-engine.mjs';
import { createWeaveState, applyWeaveInput, getWeaveTiles, buildWeaveScene } from '../../../../docs/pqrs-weaves/weave-math.mjs';
import { crossings, alternation, triangles, ruleCheck, triplePoints, flips, match } from './lib.mjs';

const SIG = process.env.SIG || '3333';
const NTW = +(process.env.NTW || 60), NEXT = +(process.env.NEXT || 100), NL = +(process.env.NL || 24);
const PROTOS = (process.env.PROTOS || 'stratified,plain-cloth,kagome-offset,modular-fan,voronoi-chainmail').split(',');
const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const RULES = {
  pile: (a, b) => sgn(a.layerIndex - b.layerIndex),
  cloth: (a, b, c) => {
    if (a.layerIndex === 2 || b.layerIndex === 2) return sgn(a.layerIndex - b.layerIndex);
    if (a.layerIndex === b.layerIndex) return 0;
    const s = sgn(c.cross);
    return a.layerIndex === 0 ? s : -s;
  },
  kagome: (a, b) => (a.layerIndex === b.layerIndex ? 0 : ((b.layerIndex - a.layerIndex + 3) % 3 === 1 ? 1 : -1)),
};
const ruleOf = { stratified: 'pile', 'plain-cloth': 'cloth', 'kagome-offset': 'kagome', 'modular-fan': 'pile', 'voronoi-chainmail': 'pile' };

const ws0 = createWeaveState(SIG.split('').map(Number));
const key = keyOf(ws0), kind = kindOf(ws0), lim = kind === 'H' ? 0.72 : 3.2;
const out = [];

function run(proto, name, states) {
  const acc = { sig: SIG, proto, sweep: name, steps: 0, crossings: 0, ruleBad: 0, ruleNoClaim: 0, compared: 0, flipped: 0, flipExamples: [], matched: 0, ribbons: 0,
    minDz: Infinity, minDzAt: null, minCyclicTri: Infinity, minCyclicTriAt: null, minCyclicTriDz: null, cyclicTri: 0, acyclicTri: 0, maxTriple: 0, triplePointSteps: 0,
    layerChanges: 0, layerChangeExamples: [], minOppSpacing: Infinity, minOppSpacingAt: null, altSame: 0, altDiff: 0, clamped: 0, ms: 0 };
  let prev = null;
  const t0 = Date.now();
  for (const st of states) {
    const { ws, par, clamped } = st;
    if (clamped) { acc.clamped++; continue; }
    const tiles = getWeaveTiles(ws, { radius: kind === 'H' ? 5.0 : 7.0, max: 900 });
    const scene = buildWeaveScene(proto, ws, tiles, { skipDiagnostics: true });
    const S = crossings(scene, lim);
    acc.steps++; acc.crossings += S.X.length;
    const rc = ruleCheck(S.R, S.X, RULES[ruleOf[proto]]);
    acc.ruleBad += rc.bad; acc.ruleNoClaim += rc.none;
    for (const c of S.X) if (Math.abs(c.dz) < acc.minDz) { acc.minDz = Math.abs(c.dz); acc.minDzAt = par; }
    const tri = triangles(S.R, S.X, S.G);
    acc.cyclicTri += tri.cyc; acc.acyclicTri += tri.acyc;
    if (tri.minCyc < acc.minCyclicTri) { acc.minCyclicTri = tri.minCyc; acc.minCyclicTriAt = par; acc.minCyclicTriDz = tri.minCycDz; }
    const tp = triplePoints(S.R, S.X, S.G);
    if (tp > acc.maxTriple) acc.maxTriple = tp;
    if (tp > 0) acc.triplePointSteps++;
    const alt = alternation(S.R, S.X, proto === 'plain-cloth' ? (a, b) => a.layerIndex !== 2 && b.layerIndex !== 2 : null);
    acc.altSame += alt.same; acc.altDiff += alt.diff;
    for (const L of alt.per) for (let k = 1; k < L.length; k++) if (L[k].o !== L[k - 1].o) { const d = S.G.dist(L[k].w, L[k - 1].w); if (d < acc.minOppSpacing) { acc.minOppSpacing = d; acc.minOppSpacingAt = par; } }
    if (prev) {
      const f = flips(prev, S, 0.05);
      acc.compared += f.compared; acc.flipped += f.flipped; acc.matched += f.matched; acc.ribbons += f.of;
      for (const e of f.list) if (acc.flipExamples.length < 8) acc.flipExamples.push({ at: par, ...e });
      // a band that keeps its place but changes its layer (the fan's sub-tiers)
      const m = match(prev.R, S.R, 0.05);
      for (const [i, j] of m) {
        const a = prev.R[i].r, b = S.R[j].r;
        if (a.layerIndex !== b.layerIndex) { acc.layerChanges++; if (acc.layerChangeExamples.length < 8) acc.layerChangeExamples.push({ at: par, id: a.id, id2: b.id, from: a.layerIndex, to: b.layerIndex, width: +(a.widthScale ?? 1).toFixed(3), width2: +(b.widthScale ?? 1).toFixed(3) }); }
      }
    }
    prev = S;
  }
  acc.ms = Date.now() - t0;
  for (const k of ['minDz', 'minCyclicTri', 'minOppSpacing']) acc[k] = Number.isFinite(acc[k]) ? +acc[k].toFixed(4) : null;
  out.push(acc);
  console.log([SIG, proto, name, `steps=${acc.steps}`, `clamped=${acc.clamped}`, `X=${acc.crossings}`, `ruleBad=${acc.ruleBad}`, `matched=${acc.matched}/${acc.ribbons}`, `compared=${acc.compared}`, `FLIPS=${acc.flipped}`, `layerChanges=${acc.layerChanges}`, `minDz=${acc.minDz}@${acc.minDzAt}`, `tri cyc/acyc=${acc.cyclicTri}/${acc.acyclicTri}`, `minCycTri=${acc.minCyclicTri}@${acc.minCyclicTriAt}`, `maxTriple=${acc.maxTriple} (${acc.triplePointSteps} steps)`, `alt same/diff=${acc.altSame}/${acc.altDiff}`, `minOppSpacing=${acc.minOppSpacing}@${acc.minOppSpacingAt}`, `${acc.ms}ms`].join('  '));
}

for (const proto of PROTOS) {
  const ext = ['stratified', 'plain-cloth', 'kagome-offset'].includes(proto);
  const tw = [];
  for (let i = 0; i <= NTW; i++) { const t = -0.5 + i / NTW; const r = applyWeaveInput(ws0, key, { tw: t }, { lockMarking: true }); tw.push({ ws: r.wState, par: +t.toFixed(4), clamped: r.clamped }); }
  run(proto, 'Twist -0.5..0.5', tw);
  if (ext) {
    const e = [];
    for (let i = 0; i <= NEXT; i++) { const t = -1.25 + 2.5 * i / NEXT; const r = applyWeaveInput(ws0, key, { tw: t }, { lockMarking: true, extendedTwist: true }); e.push({ ws: r.wState, par: +t.toFixed(4), clamped: r.clamped }); }
    run(proto, 'Twist -1.25..1.25', e);
  }
  const wsT = applyWeaveInput(ws0, key, { tw: 0.2 }, { lockMarking: true }).wState;
  const [lo, hi] = nominalSliderRange(wsT.baseState);
  const Ls = [];
  for (let i = 0; i <= NL; i++) { const L = lo + (hi - lo) * i / NL; const r = applyWeaveInput(wsT, key, { L }, { lockMarking: true }); Ls.push({ ws: r.wState, par: +L.toFixed(4), clamped: r.clamped }); }
  run(proto, `Length ${lo.toFixed(2)}..${hi.toFixed(2)} at Twist 0.2`, Ls);
}
fs.writeFileSync(new URL(`./sweep-${SIG}.json`, import.meta.url), JSON.stringify(out, null, 1));
