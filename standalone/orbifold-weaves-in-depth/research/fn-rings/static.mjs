// static.mjs — for each surface, state and cell print: how the curves cross.
//   node static.mjs <sig> [<sig> ...]      writes data/static-<sig>.json and prints one line per (state, print)
// States: 'default' (what the page opens with) and 'generic' (cut down to pants, every Length and Twist moved).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { modelOf, generic, curvesOf, copiesOf, crossingsOf, alongOf, discDist, M } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RA0 = Number(process.env.RA || 1.4), PRINTS = ['chain', 'rings', 'pebbles', 'ripples'];
const med = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const r3 = (x) => (x === null || x === undefined ? null : Math.round(x * 1000) / 1000);

export function analyse(m, kind) {
  const t0 = Date.now();
  // (how far out to look: every feature's nearest copy, and what crosses it, must be in the list. A sparse surface
  // (234567: 15 of area) has its nearest copy of some feature 2 or more from the middle.)
  let Ra = RA0;
  if (m.kind === 'H') { const seen = new Map(); for (const c of copiesOf(m, 4.4).copies) { const d = Math.acosh(Math.max(1, c.p[2])); if (!(seen.get(c.feat) <= d)) seen.set(c.feat, d); } Ra = Math.min(3.4, Math.max(RA0, ...[...seen.values()].map((d) => d + 0.9))); }
  const R = m.kind === 'H' ? Ra + 3 : Ra + 5;
  const { curves, feats } = curvesOf(m, kind, R), X = crossingsOf(curves, { kind: m.kind, Ra }), by = alongOf(X);
  const far = (q) => (m.kind === 'H' ? 2 * Math.atanh(Math.min(0.999999, Math.hypot(q[0], q[1]))) : Math.hypot(q[0], q[1]));
  const gap = (a, b) => (m.kind === 'H' ? discDist(a, b) : Math.hypot(a[0] - b[0], a[1] - b[1]));
  // ---- pairs of curves: how many crossings each (pairs all of whose crossings lie within Ra + 0.8 of the middle)
  const pairs = new Map();
  for (const x of X) { const k = Math.min(x.a.id, x.b.id) + ':' + Math.max(x.a.id, x.b.id); if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push(x); }
  const hist = {}, chords = [], angs = [];
  let sameFeat = 0, pairsSame = 0;
  for (const list of pairs.values()) {
    if (!list.every((x) => far(x.p) <= Ra + 0.8)) continue;
    const a = list[0].a, b = list[0].b;
    if (a.feat === b.feat) { sameFeat += list.length; pairsSame++; }
    hist[list.length] = (hist[list.length] || 0) + 1;
    if (list.length === 2) chords.push(gap(list[0].p, list[1].p));
    for (const x of list) angs.push((x.ang * 180) / Math.PI);
  }
  // ---- one curve of each feature: the copy (or the turn) nearest the middle
  const perFeat = [];
  for (const x of feats) {
    let best = null;
    for (const c of curves) {
      if (c.feat !== x.i || c.strand !== 0 && kind !== 'pebbles') continue;
      // (a turn is told by where its own middle lies in the picture, not by where its feature's frame stands)
      for (const pc of c.pieces) { const q = c.closed ? null : c.pts[Math.floor((pc.from + pc.to) / 2)], d = c.closed ? (m.kind === 'H' ? Math.tanh(Math.acosh(pc.p[2]) / 2) : Math.hypot(pc.p[0], pc.p[1])) : Math.hypot(q[0], q[1]); if (!best || d < best.d) best = { d, c, pc }; }
    }
    if (!best) { perFeat.push({ name: x.name, kind: x.kind, none: true }); continue; }
    const { c, pc } = best, all = by.get(c.id) || [], on = c.closed ? all : all.filter((e) => e.t >= pc.from && e.t < pc.to);
    const withFeat = {}, others = new Set();
    for (const e of on) { withFeat[feats[e.other.feat].name] = (withFeat[feats[e.other.feat].name] || 0) + 1; others.add(e.other.id); }
    // the entering rule along it: over where it enters another's inside. Alternating iff enters and leaves take turns.
    let defects = 0;
    const seq = c.closed ? on : all.filter((e) => e.t >= pc.from - (pc.to - pc.from) && e.t < pc.to + (pc.to - pc.from));
    for (let k = 0; k + 1 < seq.length; k++) if (seq[k].enters === seq[k + 1].enters) defects++;
    if (c.closed && seq.length > 1 && seq[seq.length - 1].enters === seq[0].enters) defects++;
    perFeat.push({ name: x.name, kind: x.kind, order: x.order, closed: c.closed, broken: !!c.broken, crossings: on.length, neighbours: others.size, withFeat, enterDefects: defects, stab: c.closed && x.kind === 'cone' ? x.order : 1 });
  }
  // ---- the crossings on the orbifold itself: each counted once
  let orb = 0, lopsided = 0;
  for (const f of perFeat) if (!f.none) orb += f.crossings / f.stab;
  orb /= 2;
  // (a check: the crossings of i's curve with j's, counted on the orbifold, are the same seen from either)
  for (const f of perFeat) for (const g of perFeat) if (!f.none && !g.none && f !== g && Math.abs((f.withFeat[g.name] || 0) / f.stab - (g.withFeat[f.name] || 0) / g.stab) > 1e-9) lopsided++;
  return { kind, Ra: r3(Ra), curves: curves.length, crossings: X.length, pairHist: hist, sameFeat, pairsSame, chordMed: r3(med(chords)), chordMin: r3(chords.length ? Math.min(...chords) : null), angMed: r3(med(angs)), angMin: r3(angs.length ? Math.min(...angs) : null), perFeat, orbifoldCrossings: r3(orb), lopsided: lopsided / 2, ms: Date.now() - t0 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.join(HERE, 'data'), { recursive: true });
  for (const sig of process.argv.slice(2)) {
    const out = { sig, states: {} };
    for (const state of ['default', 'generic']) {
      let m;
      try { m = modelOf(sig); if (state === 'generic') generic(m, 1); } catch (e) { out.states[state] = { error: String(e.message || e) }; console.log(sig, state, 'ERROR', e.message); continue; }
      const rec = { address: M.encode(m), features: M.featuresOf(m).map((x) => x.name + ':' + x.kind), prints: {} };
      for (const kind of PRINTS) {
        try {
          const a = analyse(m, kind);
          rec.prints[kind] = a;
          console.log(`${sig.padEnd(7)} ${state.padEnd(8)} ${kind.padEnd(8)} curves ${String(a.curves).padStart(5)}  X ${String(a.crossings).padStart(5)}  pairs ${JSON.stringify(a.pairHist)}  same-feature ${a.sameFeat}  orbifold ${a.orbifoldCrossings} (lopsided ${a.lopsided})  chord med ${a.chordMed} min ${a.chordMin}  angle med ${a.angMed} min ${a.angMin}  defects ${a.perFeat.map((f) => (f.none ? '-' : f.enterDefects)).join(',')}  deg ${a.perFeat.map((f) => (f.none ? '-' : f.neighbours)).join(',')}  ${a.ms} ms`);
        } catch (e) { rec.prints[kind] = { error: String(e.message || e) }; console.log(sig, state, kind, 'ERROR', e.message); }
      }
      out.states[state] = rec;
    }
    fs.writeFileSync(path.join(HERE, 'data', 'static-' + sig.replace(/\*/g, 's') + '.json'), JSON.stringify(out, null, 1));
  }
}
