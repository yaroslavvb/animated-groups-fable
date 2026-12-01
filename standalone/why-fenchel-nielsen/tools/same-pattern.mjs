#!/usr/bin/env node
// same-pattern.mjs — the check behind the figure "one shape, cut three ways": the three states of o33 that the
// tutorial draws (states.mjs A, B, C) are one pattern in one place. Every copy of a cone point within reach of the
// middle under one way of cutting must be a copy of the same cone point under each other way, every foot of a waist
// must lie on a waist line of the other, and the four polygons must have the area of the surface each time.
//
//   node tools/same-pattern.mjs      exit code 1 if they differ
import { fileURLToPath } from 'node:url';
import { decode } from '../../fenchel-nielsen/src/model.js';
import { tilesNear } from '../../fenchel-nielsen/src/tree.js';
import { apply, dist, mdot } from '../../fenchel-nielsen/src/hyp.js';
import { STATE } from './states.mjs';

const REACH = 3.2, O = [0, 0, 1];
function features(address) {
  const m = decode(address), g = m.geo, st = m.st, cones = [], waists = [];
  for (const t of tilesNear(g, REACH + 1.5, { max: 20000 })) {
    g.hex[t.y].end.forEach((en, i) => {
      const e = st.pants[t.y][i];
      if (en.kind === 'cone') cones.push({ f: e.f, p: apply(t.M, en.P) });
      else if (st.cuts[e.c].o !== undefined) waists.push({ n: apply(t.M, en.n), a: apply(t.M, en.a), b: apply(t.M, en.b) });
    });
  }
  // (each pair of pants is two copies of its polygon)
  return { cones, waists, area: 2 * g.hex.reduce((s, H) => s + H.area, 0), cuts: Object.values(st.cuts).map((c) => [c.len, c.tw]) };
}

/** { cone, waist: the worst distances found, nCone, nWaist: how many were compared, area: the worst error of an area, ok } */
export function samePattern() {
  const F = Object.fromEntries(Object.entries(STATE).map(([k, a]) => [k, features(a)]));
  const keys = Object.keys(F), areaWanted = 2 * Math.PI * (4 / 3);          // -2 pi chi, chi(o33) = -2 (1 - 1/3) = -4/3
  let cone = 0, waist = 0, nCone = 0, nWaist = 0, area = 0;
  for (const x of keys) for (const y of keys) {
    if (x === y) continue;
    const X = F[x], Y = F[y];
    for (const c of X.cones) {
      if (dist(c.p, O) > REACH) continue;
      let best = Infinity;
      for (const d of Y.cones) if (d.f === c.f) best = Math.min(best, dist(c.p, d.p));
      cone = Math.max(cone, best); nCone++;
    }
    // (|<p, n>| is sinh of the distance from the point p to the line n)
    for (const w of X.waists) for (const p of [w.a, w.b]) {
      if (dist(p, O) > REACH) continue;
      let best = Infinity;
      for (const v of Y.waists) best = Math.min(best, Math.abs(Math.asinh(mdot(p, v.n))));
      waist = Math.max(waist, best); nWaist++;
    }
  }
  for (const k of keys) area = Math.max(area, Math.abs(F[k].area - areaWanted));
  // (the addresses hold five decimals of a length and a twist: the pictures agree as far as those go)
  return { cone, waist, nCone, nWaist, area, cuts: Object.fromEntries(keys.map((k) => [k, F[k].cuts])), ok: cone < 3e-4 && waist < 3e-4 && area < 1e-9 && nCone > 60 && nWaist > 60 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = samePattern();
  for (const [k, c] of Object.entries(r.cuts)) console.log(`cuts ${k}: ${JSON.stringify(c)}`);
  console.log(`area of the four polygons: within ${r.area.toExponential(1)} of 8 pi / 3 in all three`);
  console.log(`cone points within ${REACH} of the middle: ${r.nCone} compared, the worst is ${r.cone.toExponential(2)} from its copy`);
  console.log(`waist feet within ${REACH}: ${r.nWaist} compared, the worst is ${r.waist.toExponential(2)} off a waist line`);
  console.log(r.ok ? 'ok: one pattern, tiled three ways' : 'FAIL: the three states are not the same pattern');
  process.exit(r.ok ? 0 : 1);
}
