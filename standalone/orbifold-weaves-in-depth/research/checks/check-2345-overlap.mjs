// Independent recomputation, through the study's library, of the census's least clearance on 2345 at the page's
// widths: three bands of three colours share a point (rho <= 1) at k=2345&p=01a.a23&c=2.76642_0.24_1.
// The scout census (RES/scout/rps-census.jsonl) found no overlap on 2345 at the page's widths; census.json does.
// Run: node check-2345-overlap.mjs   (one state, a few seconds)
// (copy in orbifold-weaves-in-depth/research: the study's lib/, two folders up; was a fixed path)
const LIB = new URL('../../lib/', import.meta.url).href;
const { sceneOf } = await import(LIB + 'engine.mjs');
const { crossingsOf, triplesOf, clearance } = await import(LIB + 'geometry.mjs');

for (const state of ['k=2345&p=01a.a23&c=2.76642_0.24_1', 'k=2345&p=01a.a23&c=2.76642_-0.24_1']) {
  const S = sceneOf(state, { classes: 'window', widths: 'page' });
  console.log(state);
  for (const c of S.classes) console.log(`  class ${c.k}: ${c.typeName} ${c.colourName} len ${c.len.toFixed(4)} half ${c.half.toFixed(5)} lines ${c.lines}`);
  const X = crossingsOf(S.lines);
  const typeOf = (i) => S.classes.find((c) => c.k === S.lines[i].k).type;
  const T = triplesOf(S.lines, X, { rhoMax: 2 });
  let best = null, n3 = 0;
  for (const t of T) {
    const ids = [t.a, t.b, t.c];
    const types = new Set(ids.map(typeOf));
    if (types.size !== 3) continue;
    n3++;
    const rho = t.rho ?? clearance(ids.map((i) => S.lines[i].n), ids.map((i) => S.lines[i].half)).rho;
    if (!best || rho < best.rho) best = { rho, ids, types: [...types] };
  }
  console.log(`  crossings ${X.length}; triples within rho 2: ${T.length}; of three types: ${n3}; least rho of three types: ${best ? best.rho.toFixed(5) : 'none'}`);
  if (best) {
    const r = clearance(best.ids.map((i) => S.lines[i].n), best.ids.map((i) => S.lines[i].half));
    console.log(`  recomputed with clearance(): rho ${r.rho.toFixed(6)} (${r.kind})`);
  }
}
