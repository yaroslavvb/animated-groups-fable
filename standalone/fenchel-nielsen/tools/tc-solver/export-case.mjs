#!/usr/bin/env node
// export-case.mjs <signature> <assignment> [out.json] — a flat surface under an assignment ("Time + Color"), written
// out for the solver (solver.py): the fluid's torus, the symmetries that cost nothing on it, one symmetry that costs
// one part of the period, and every jet as the page lays it (place, heading, size, colour, part of the period).
//
//   node tools/tc-solver/export-case.mjs '*442' t2.0.0.1 > case.json
//
// Everything is in the torus's own coordinates (u, v in 0..1 along its two sides e1, e2); headings are in the plane.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
const { makeModel } = await import(path.join(SRC, 'model.js'));
const { buildFluidDomain, tcSigOf } = await import(path.join(SRC, 'fluid-domain.js'));
const { tcSet, tcClear, tcParse, tcInfo, tcImages, tcGet, TC_PERIOD } = await import(path.join(SRC, 'tc-store.js'));
const { buildJets, TUNE } = await import(path.join(SRC, 'jets.js'));
const { tcGens, tcLocate } = await import(path.join(SRC, 'tc-kernel.js'));

const [sig, text, out] = process.argv.slice(2);
if (!sig || !text) { console.error('usage: export-case.mjs <signature> <assignment> [out.json]'); process.exit(2); }
const m = makeModel(sig);
if (m.kind !== 'E') { console.error(`${sig} is not a flat surface`); process.exit(2); }
tcClear();
const a = tcParse(text);
if (!a) { console.error(`"${text}" is not an assignment`); process.exit(2); }
tcSet({ ...a, sig: tcSigOf(m) });
const d = buildFluidDomain(m);
if (!d || !d.tc) { console.error(`no piece for the fluid: ${tcInfo().problem}`); process.exit(1); }
const set = buildJets(m, d), tc = d.tc, st = tcGet();
const gens = tcGens(tc.base, st.set), images = tcImages(st, gens.length);
const inv = d.inv, E = [d.e1[0], d.e2[0], d.e1[1], d.e2[1]];
// a motion of the plane (3 x 3, affine) in the torus's own coordinates: { M (2 x 2), t, det }
const inUv = (G) => {
  const A = [G[0], G[1], G[3], G[4]], AE = [A[0] * E[0] + A[1] * E[2], A[0] * E[1] + A[1] * E[3], A[2] * E[0] + A[3] * E[2], A[2] * E[1] + A[3] * E[3]];
  const M = [inv[0] * AE[0] + inv[1] * AE[2], inv[0] * AE[1] + inv[1] * AE[3], inv[2] * AE[0] + inv[3] * AE[2], inv[2] * AE[1] + inv[3] * AE[3]];
  const t = [inv[0] * G[2] + inv[1] * G[5], inv[2] * G[2] + inv[3] * G[5]];
  const rnd = M.map((x) => Math.round(x));
  if (M.some((x, i) => Math.abs(x - rnd[i]) > 1e-7)) throw new Error('a generator does not keep the torus');
  return { M: rnd, t: t.map((x) => x - Math.floor(x + 1e-12)), det: Math.sign(A[0] * A[3] - A[1] * A[2]), A };
};
const res = {
  sig, text, period: TC_PERIOD, n: tc.n, m: tc.m, index: tc.N,
  e1: d.e1, e2: d.e2,
  // the symmetries that cost nothing, on the torus (the first one does nothing)
  syms: d.syms.map((s) => ({ M: s.M.map((x) => Math.round(x)), t: s.t, det: s.det, A: s.A })),
  // the generators, each with its value: the part of the period it costs and where it sends each colour
  gens: gens.map((g, i) => ({ name: g.name, what: g.what.type + (g.what.order || ''), time: images[i].t, perm: images[i].p, ...inUv(g.M) })),
  speed: TUNE.speed,
  jets: set.jets.map((j) => ({
    name: j.name, kind: j.kind, feature: j.fi, uv: j.uv, ahead: j.ahead, left: j.left, radius: j.radius, base: j.base || j.radius, gain: j.gain, sway: j.sway || 0,
    phase: j.tph || 0, colour: j.tccNow === undefined ? 0 : j.tccNow, source: j.src,
  })),
  wells: (set.wells || []).filter((w) => w.uv).map((w) => ({ uv: w.uv, radius: w.radius, phase: w.tph || 0, colour: w.tccNow === undefined ? 0 : w.tccNow })),
};
const json = JSON.stringify(res, null, 1);
if (out) fs.writeFileSync(out, json); else process.stdout.write(json + '\n');
