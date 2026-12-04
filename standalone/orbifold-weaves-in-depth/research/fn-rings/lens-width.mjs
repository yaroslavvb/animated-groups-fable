// lens-width.mjs — how wide is the lens between two crossing rings (r_a + r_b - d), against the ribbon the page
// draws them with (0.15 wide on the surface: disc.js RIB = 0.075 a side; 0.20 with its dark edges, 1.34 times)?
// Spheres of cone points alone, where a ring is a round circle about its cone point (verify-rings.mjs).
import { modelOf, generic, curvesOf, crossingsOf, entriesOf, H } from './lib.mjs';
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const sig of ['3333', '2233', '2223', '2345', '22222', '234567', '237']) for (const state of ['default', 'generic']) {
  const m = modelOf(sig); if (state !== 'default') generic(m, 1);
  const Ra = 1.4, { curves, sc, feats } = curvesOf(m, 'rings', Ra + 3), X = crossingsOf(curves, { Ra });
  const rad = feats.map((x) => { const c = sc.cones.filter((q) => q.f === x.i).sort((a, b) => a.p[2] - b.p[2])[0], s = entriesOf(m, 'rings')[x.i].strands[0]; return H.dist(c.p, H.apply(c.T, s[0])); });
  const seen = new Set(), ws = [];
  for (const x of X) { const k = Math.min(x.a.id, x.b.id) + ':' + Math.max(x.a.id, x.b.id); if (seen.has(k)) continue; seen.add(k); ws.push(rad[x.a.feat] + rad[x.b.feat] - H.dist(x.a.home, x.b.home)); }
  console.log(`${sig.padEnd(7)} ${state.padEnd(8)} radii ${rad.map((r) => r.toFixed(3)).join(' ')} | lenses ${ws.length}: width least ${Math.min(...ws).toFixed(3)} median ${med(ws).toFixed(3)} most ${Math.max(...ws).toFixed(3)} | narrower than the ribbon (0.15): ${ws.filter((w) => w < 0.15).length}, than the ribbon with its edges (0.201): ${ws.filter((w) => w < 0.201).length}`);
}
