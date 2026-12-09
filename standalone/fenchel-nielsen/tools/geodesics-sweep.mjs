#!/usr/bin/env node
// geodesics-sweep.mjs — every slider of every pre-coded surface, end to end, in the Geodesics print: does a
// traveller leap?
//
//   node tools/geodesics-sweep.mjs [--only 3333,oo] [--out file.json]
//
// No browser: the rays are laid by src/geodesics.js as the page lays them. Exits 1 if a traveller leapt or a laying
// threw. Made for his rule that nothing may jump while a slider moves (30 Nov 2026); the sweep of the Jets
// (tools/jets-sweep.mjs) is its model, and its steps are the same: a Length runs from where it stands down to the
// slider's low end and up to its high end (steps of 0.02), a Twist from 0 to -0.5 and up to +0.5 (steps of 0.005).
//
// What is compared is what is seen: where the travellers of a feature stand, as a set, on the ground the fluid
// has (a hyperbolic surface's fluid is a box about the middle of the disc, and what stands beyond it is not drawn:
// a traveller is measured where it stands within IN of that box). At every step the place of
// each ray's traveller a part of its way along (AT of the shorter of its old way and its new) is carried through the
// picture into the domain of the step before and folded there, and its distance taken to the nearest place of an old
// traveller of the same feature and the same kind of ray, in the widths of a thread (RAY_TUNE.head nozzle radii).
// As a set: the frame a feature is read from may be another copy of it after a step, or its mirror image, and then
// the rays change places with one another and nothing in the picture moves. A step where a traveller went more than
// FLAG widths is done again in eight parts: a slide shows an eighth of the move in each part, a leap all of it in
// one, and more than three times what the steps beside it show. The rays of a feature that are born or gone at a step (a feature's rays change in number only where the
// surface's features do) are counted apart.
import fs from 'node:fs';
import { makeModel, parseSignature, setLen, setTw, rangeOf } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, foldPoint, nearbySplatCopies } from '../src/fluid-domain.js';
import { buildRays, travellerPlace as rayPlace, RAY_TUNE } from '../src/geodesics.js';
import { apply, inv, mul } from '../src/hyp.js';
import { precoded } from './jets-list.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
// (in --only a comma parts the surfaces, so a signature's own comma is written ; there: 2;3;13)
const list = opt.only ? opt.only.split(',').map((s) => s.replace(/;/g, ',')) : precoded();
const LEN_STEP = 0.02, TW_STEP = 0.005, PARTS = 8, FLAG = 3.0, AT = [0.15, 0.4, 0.7], IN = 0.9;
/** Whether the fluid shows the point q of its domain's plane: within IN of its box, and not out by the rim. */
const shown = (d, q) => {
  const k = 1 / (1 + q[2]), x = q[0] * k, y = q[1] * k, c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.96, d.rBox || 0.96];
  // (and not in the last twentieth of the disc by its rim: a width there is a part of a pixel, and what goes out
  // along a funnel's flare goes many widths at every step of a slider)
  return x * x + y * y < 0.9 && Math.abs(x - c[0]) <= IN * h[0] && Math.abs(y - c[1]) <= IN * h[1];
};

const distH = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
const classOf = (r) => `${r.kind}:${r.fi}:${r.from}`;
// (`before`: the snap this one follows, as the page hands a new set of rays the one it takes the place of)
const snap = (m, before = null) => {
  const t = performance.now(), d = buildFluidDomain(m);
  if (!d) return null;
  const set = buildRays(m, d, null, before ? before.set : null), by = new Map();
  for (const r of set.rays) { const k = classOf(r); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const out = { d, set, by, width: Math.max(1e-9, RAY_TUNE.head * set.radius) };
  if (m.kind === 'H') { out.P = picToDomMatrix(m, d).M; out.Q = inv(out.P); }
  out.ms = performance.now() - t;
  return out;
};
/** How far the travellers of the ray `r` went between two layings, at the parts AT of its way: in threads' widths. */
const moveOf = (kind, prev, next, r, olds) => {
  let worst = 0;
  const reach = Math.min(r.reach, ...olds.map((o) => o.reach));
  for (const part of AT) {
    const s = part * reach, x = rayPlace(next.set, r, s, [0, 0, 0]);
    let best = Infinity;
    if (kind === 'H') {
      const q = foldPoint(prev.d, apply(mul(prev.P, next.Q), [x[0], x[1], Math.hypot(1, x[0], x[1])]), 96).q;
      if (!shown(prev.d, q)) continue;
      for (const o of olds) {
        // (against every copy of the old traveller near the domain: beside a short waist there are many)
        const y = rayPlace(prev.set, o, s, [0, 0, 0]), home = foldPoint(prev.d, [y[0], y[1], Math.hypot(1, y[0], y[1])], 96).q;
        best = Math.min(best, distH(q, home));
        if (best > 0.5 * FLAG * prev.width) for (const c of nearbySplatCopies(prev.d, home, [0, 0], prev.width, 600)) best = Math.min(best, distH(q, c.q));
      }
    } else {
      // (both places in the plane; the group's images of the old one by the new lattice)
      const d = next.d, u1 = d.inv[0] * x[0] + d.inv[1] * x[1], v1 = d.inv[2] * x[0] + d.inv[3] * x[1];
      for (const o of olds) {
        const y = rayPlace(prev.set, o, s, [0, 0, 0]), u0 = d.inv[0] * y[0] + d.inv[1] * y[1], v0 = d.inv[2] * y[0] + d.inv[3] * y[1];
        for (const sy of d.syms && d.syms.length ? d.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }]) {
          // (a symmetry is written for the fluid's own square, whose band of a frieze is lifted by a half)
          const off = d.frieze ? 0.5 : 0;
          let du = sy.M[0] * u0 + sy.M[1] * (v0 + off) + sy.t[0] - u1, dv = sy.M[2] * u0 + sy.M[3] * (v0 + off) + sy.t[1] - (v1 + off);
          if (!d.rosette) du -= Math.round(du);
          if (!d.frieze && !d.rosette) dv -= Math.round(dv);
          best = Math.min(best, Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]));
        }
      }
    }
    if (process.env.GEO_SWEEP_SAY && best / prev.width > Number(process.env.GEO_SWEEP_SAY)) {
      const st = foldPoint(prev.d, [r.P[0], r.P[1], r.P[2]], 96).q;
      console.log(`   ${classOf(r)} at ${part} of ${reach.toFixed(3)}: ${(best / prev.width).toFixed(1)}w; its start (in the domain before) z ${st[2].toFixed(2)}, its way's z ${r.T[2].toFixed(3)}; the place z ${Math.hypot(1, x[0], x[1]).toFixed(2)}; walls ${prev.d.walls.length} then ${next.d.walls.length}; olds' ways z ${olds.map((o) => o.T[2].toFixed(3)).join(' ')}, starts z ${olds.map((o) => o.P[2].toFixed(2)).join(' ')}`);
    }
    worst = Math.max(worst, best / prev.width);
  }
  return worst;
};
/** The values a slider goes through: from where it stands to its low end, then to its high end. */
const pathOf = (v0, lo, hi, step) => {
  const out = [];
  for (let v = v0 - step; v > lo + 1e-9; v -= step) out.push(v);
  out.push(lo);
  for (let v = lo + step; v < hi - 1e-9; v += step) out.push(v);
  out.push(hi);
  return out;
};
/** One sweep. `split` is a set of step indices to do in PARTS parts. Returns the steps' records. */
const sweep = (sig, id, what, split = null) => {
  const m = makeModel(parseSignature(sig)), kind = m.kind;
  const read = () => (kind === 'H' ? m.st.cuts[id][what] : m.st[what]);
  const put = (v) => (what === 'len' ? setLen(m, Number(id), v) : setTw(m, Number(id), v));
  const v0 = read();
  if (!Number.isFinite(v0)) return null;
  const R = what === 'len' ? rangeOf(m) : { lo: -0.5, hi: 0.5 };
  const path = pathOf(v0, R.lo, R.hi, what === 'len' ? LEN_STEP : TW_STEP);
  let prev = snap(m), from = v0;
  if (!prev) return null;
  const steps = [];
  let moved = false;
  path.forEach((v, k) => {
    const parts = split && split.has(k) ? PARTS : 1;
    let worst = 0, worstName = '', born = 0, gone = 0, ms = 0, unit = 0;
    for (let p = 1; p <= parts; p++) {
      put(from + ((v - from) * p) / parts);
      const next = snap(m, prev);
      ms = Math.max(ms, next.ms);
      for (const [name, rs] of next.by) {
        const olds = prev.by.get(name);
        if (!olds) { born += rs.length; continue; }
        // (GEO_SWEEP_AT=sig:cut:what:value:class says, about that value, where that class's rays start and head)
        if (process.env.GEO_SWEEP_AT) {
          const [aSig, aId, aWhat, aV, aName] = process.env.GEO_SWEEP_AT.split(',');
          if (aSig === sig && aId === String(id) && aWhat === what && name === aName && Math.abs(v - Number(aV)) < 0.05 && !split) {
            console.log(`  ${what}=${(from + ((v - from) * p) / parts).toFixed(4)} ${name}: ` + rs.map((r) => `${r.P.map((x) => x.toFixed(2)).join(',')}>${r.T[2].toFixed(2)}`).join('  ') + ` | moves ${rs.map((r) => moveOf(kind, prev, next, r, olds).toFixed(1)).join(' ')}`);
          }
        }
        if (olds.length !== rs.length) { born += Math.max(0, rs.length - olds.length); gone += Math.max(0, olds.length - rs.length); }
        for (const r of rs) { const rel = moveOf(kind, prev, next, r, olds); if (rel > worst) { worst = rel; worstName = name; } }
      }
      for (const [name, olds] of prev.by) if (!next.by.has(name)) gone += olds.length;
      unit = Math.max(unit, Math.abs(next.set.unit - prev.set.unit) / prev.set.unit);
      prev = next;
    }
    if (Math.abs(read() - from) > 1e-12) moved = true;
    steps.push({ k, v, worst, worstName, born, gone, ms, unit, rays: prev.set.rays.length });
    from = v;
  });
  return { sig, id, what, kind, steps, moved, n: path.length };
};

const rows = [], t0 = performance.now();
for (const sig of list) {
  let m0;
  try { m0 = makeModel(parseSignature(sig)); } catch (e) { console.log(sig, 'ERROR', e.message); continue; }
  if (m0.kind !== 'H' && m0.kind !== 'E') continue;
  const ids = m0.kind === 'H' ? Object.keys(m0.st.cuts || {}) : ['0'];
  for (const id of ids) for (const what of ['len', 'tw']) {
    let first;
    try { first = sweep(sig, id, what); } catch (e) { console.log(sig.padEnd(9), 'cut', id, what, 'ERROR', e.message); rows.push({ sig, id, what, error: e.message }); continue; }
    if (!first || !first.moved) continue;                       // (no such slider on this surface)
    const flagged = first.steps.filter((s) => s.worst > FLAG);
    const jumps = [];
    let slides = 0;
    if (flagged.length) {
      const fine = sweep(sig, id, what, new Set(flagged.map((s) => s.k)));
      for (const s of flagged) {
        const f = fine.steps[s.k];
        // (in eight parts a slide shows about an eighth of the move in its largest part; a leap shows all of it.
        // And a leap stands out from the steps beside it: far from the middle of the picture a traveller goes
        // many widths at every step of a Length, as all that is far does, and not evenly within a step where the
        // fluid's ground is laid anew: that is a slide too, a fast one.)
        const beside = Math.max(s.k > 0 ? first.steps[s.k - 1].worst : 0, s.k + 1 < first.steps.length ? first.steps[s.k + 1].worst : 0);
        if (!(f.worst > 0.6 * s.worst) || s.worst <= 3 * beside) slides++;
        else jumps.push({ v: s.v, name: s.worstName, move: s.worst, part: f.worst, beside });
      }
    }
    const born = first.steps.reduce((n, s) => n + s.born, 0), gone = first.steps.reduce((n, s) => n + s.gone, 0);
    const worst = first.steps.reduce((a, s) => (s.worst > a.worst ? s : a), { worst: 0 });
    const ms = Math.max(...first.steps.map((s) => s.ms)), unit = Math.max(...first.steps.map((s) => s.unit));
    const rays = [Math.min(...first.steps.map((s) => s.rays)), Math.max(...first.steps.map((s) => s.rays))];
    rows.push({ sig, kind: first.kind, id, what, n: first.n, worst: worst.worst, worstAt: worst.v, worstName: worst.worstName, slides, jumps, born, gone, ms, unit, rays });
    console.log(sig.padEnd(9), first.kind, 'cut', String(id).padEnd(2), what.padEnd(3), String(first.n).padStart(4), 'steps | worst', worst.worst.toFixed(2) + 'w', '| slides', String(slides).padStart(3), '| LEAPS', jumps.length, '| born', born, 'gone', gone, '| rays', rays.join('-'), '| unit', (100 * unit).toFixed(1) + '%', '|', ms.toFixed(0), 'ms',
      jumps.length ? ' ' + jumps.slice(0, 3).map((j) => `${what}=${j.v.toFixed(3)} ${j.name} ${j.move.toFixed(1)}w(${j.part.toFixed(1)})`).join('; ') : '');
  }
}
const done = rows.filter((r) => !r.error);
const sum = {
  surfaces: new Set(done.map((r) => r.sig)).size, sweeps: done.length, steps: done.reduce((n, r) => n + r.n, 0),
  errors: rows.filter((r) => r.error).length,
  withLeaps: done.filter((r) => r.jumps.length).length, leaps: done.reduce((n, r) => n + r.jumps.length, 0),
  leapSurfaces: [...new Set(done.filter((r) => r.jumps.length).map((r) => r.sig))],
  slides: done.reduce((n, r) => n + r.slides, 0), born: done.reduce((n, r) => n + r.born, 0), gone: done.reduce((n, r) => n + r.gone, 0),
  swapSurfaces: [...new Set(done.filter((r) => r.born || r.gone).map((r) => r.sig))],
  euclid: done.filter((r) => r.kind === 'E').length, hyperbolic: done.filter((r) => r.kind === 'H').length,
  worstMs: Math.max(0, ...done.map((r) => r.ms)), worstUnit: Math.max(0, ...done.map((r) => r.unit)),
  sec: (performance.now() - t0) / 1000,
};
console.log('SUMMARY', JSON.stringify(sum));
if (opt.out) fs.writeFileSync(opt.out, JSON.stringify({ sum, rows }, null, 1));
process.exit(sum.leaps || sum.errors ? 1 : 0);
