// census.mjs — what happens to the bands while ONE slider goes from end to end (Thu 3 Dec 2026).
//
//   node census.mjs <sig> <seed> [<cut> <len|tw> | all] [--len N] [--tw N] [--R 2.5] [--Rc 2.2] [--cut 1.9] [--out file.jsonl]
//   (--cut: the engine's CUT, how many times the shortest a class may be and still be in sight; the page's is 1.9)
//
// For the surface <sig>, cut into pairs of pants (seed 0: the page's opening numbers; seed > 0: shaken), each Length
// goes from 0.6 to 7 and each Twist from -0.5 to 0.5 in N even steps. At every step the classes are read again from
// their words, a search is made when the engine asks for one (as the page does), and the lines are named (dyn.mjs).
// Counted, per sweep:
//   (a) TRIPLE POINTS: a triangle of three lines that cross pairwise turns inside out between two steps (the
//       determinant of its three normals changes sign). For: all classes in sight (A), the three classes that were
//       the shortest before the sweep, followed by their words (B), the three shortest at the moment (C), the
//       shortest in sight of each of three colours (D: only where the features are four points). Two classes have no
//       triangle at all: the count of triangles among the lines of the two shortest is kept, and must be 0.
//   (b) a class comes into sight or leaves it (its width goes through 0);
//   (c) the pair of the two shortest classes changes; the three shortest change.
// One JSON line a sweep.

import fs from 'node:fs';
import { surface, sliders, Follower, triangles, meet, encode, setLen, setTw, refresh, rangeOf, weave, bandOf, partOf, rankOf, WEAVE } from './dyn.mjs';

const round = (v, d = 6) => Math.round(v * 10 ** d) / 10 ** d;
const typeText = (part, nF) => { if (!part) return '?'; if (!part.sep) return 'o'; let a = '', b = ''; for (let f = 0; f < nF; f++) if (part.mask >> f & 1) b += f; else a += f; return a + '|' + b; };

export function sweep(sig, seed, cutId, kind, { nSteps, R = 2.5, Rc = 2.2, deepEvery = 16, verifyEvery = 250, quiet = false, CUT = 0 } = {}) {
  const t0 = Date.now();
  const m = surface(sig, { seed }), base = encode(m), nF = m.st.orders.length, sphere = !(m.st.H || 0) && !(m.st.B || 0), four = nF === 4 && sphere;
  const range = kind === 'len' ? rangeOf(m) : { lo: -0.5, hi: 0.5 };
  const was = kind === 'len' ? m.st.cuts[cutId].len : m.st.cuts[cutId].tw;
  const set = (v) => { if (kind === 'len') setLen(m, cutId, v, true); else setTw(m, cutId, v, true); refresh(m); };
  const wopts = CUT ? { ...WEAVE, CUT } : WEAVE;
  const F = new Follower(m, wopts);
  F.deep();
  // the three shortest before the sweep
  const byLen = (lens) => { const ids = []; for (let id = 0; id < lens.length; id++) if (Number.isFinite(lens[id])) ids.push(id); return ids.sort((a, b) => Math.round(lens[a] * 1e9) - Math.round(lens[b] * 1e9) || a - b); };
  let lens = F.lens();
  const fixed3 = byLen(lens).slice(0, 3), fixedLens = fixed3.map((id) => round(lens[id]));
  const baseClasses = byLen(lens).filter((id) => lens[id] <= 8.6).slice(0, 40).map((id) => ({ id, len: round(lens[id], 5), cut: F.reg[id].cut, mirror: F.reg[id].mirror || undefined, glide: F.reg[id].glide || undefined }));
  const types = new Map();                                                // class -> { part, text, rank }
  const out = { sig, seed, base, cut: Number(cutId), kind, lo: range.lo, hi: range.hi, was: round(was), nSteps, R, Rc, CUT: CUT || 1.9, fixed3, fixedLens, baseClasses,
    tri: [], graze: [], sight: [], pair: [], triple: [], late: [], stats: {} };
  let mem = new Map(), prevSight = null, prevTop = null, prevKnown = [false, false], prevD = null, lastDeep = -1e9, prevV = range.lo;
  const stat = { sightMin: 1e9, sightMax: 0, linesMax: 0, triMax: 0, pairsMax: 0, zeroTriMax: 0, zeroTri0: 0, sameClassCrossings: 0, tri2Max: 0, unknown2: 0, unknown3: 0, tie23: 0, noD: 0, verify: 0, verifyBad: 0, capped: 0, fixedLost: 0, top3colours3: 0, top3coloursLess: 0 };
  const every = Math.max(1, Math.round(nSteps / 80));
  out.samples = [];
  let lminMin = 1e9, lminMax = 0;
  for (let i = 0; i <= nSteps; i++) {
    const v = range.lo + ((range.hi - range.lo) * i) / nSteps;
    set(v);
    const st = F.step();
    if (i > 0) for (const l of st.late) out.late.push({ i, x: round(v), id: l.id, half: round(l.half, 5) });
    lens = F.lens();
    const W = F.W, sight = F.inSight(), edge = W.cut * W.lmin;
    if (W.capped) stat.capped++;
    lminMin = Math.min(lminMin, W.lmin); lminMax = Math.max(lminMax, W.lmin);
    let top = byLen(lens).slice(0, 3);
    let known3 = top.length === 3 && lens[top[2]] < edge * (1 - 1e-9), known2 = top.length >= 2 && lens[top[1]] < edge * (1 - 1e-9);
    if (!known3) {
      if (i - lastDeep >= deepEvery) { F.deep(); lastDeep = i; lens = F.lens(); top = byLen(lens).slice(0, 3); }
      // (after a search as far as the engine goes, 8.6: what is shorter than 8.3 is known for the next few steps)
      known3 = top.length === 3 && lens[top[2]] < 8.3; known2 = top.length >= 2 && lens[top[1]] < 8.3;
    }
    if (!known2) stat.unknown2++;
    if (!known3) stat.unknown3++;
    if (top.length === 3 && Math.abs(lens[top[1]] - lens[top[2]]) < 1e-9) stat.tie23++;
    // what is followed: all in sight, the three of before, the three shortest now
    const ids = [...new Set([...sight, ...fixed3, ...(known3 ? top : [])])].filter((id) => Number.isFinite(lens[id])).sort((a, b) => a - b);
    const { lines } = F.lines(ids, R);
    if (fixed3.some((id) => !Number.isFinite(lens[id]))) stat.fixedLost++;
    // colours (what a class parts): once for each class, when it is first in sight
    // (read off a wider picture, so that every feature has a copy in it: weaving.js partOf)
    if (sphere) {
      for (const id of ids) {
        if (types.has(id)) continue;
        const Rt = Math.max(R, 4.2), own = F.lines([id], Rt).lines.map((l) => ({ n: l.n, k: l.c }));
        F.tiles.grow(Rt + 0.3);
        const part = partOf(own, id, F.tiles.points(Rt - 0.05), nF);
        types.set(id, part ? { text: typeText(part, nF), rank: rankOf(part, nF) } : { text: '?' + id, rank: -9 });
      }
    }
    if (four && known3) { const ts = new Set(top.map((id) => (types.get(id) || {}).text)); if (ts.size === 3) stat.top3colours3++; else stat.top3coloursLess++; }
    // D: the shortest in sight of each of the three colours
    let D = null;
    if (four) {
      const best = new Map();
      for (const id of sight) { const t = types.get(id); if (!t || t.rank < 0) continue; const b = best.get(t.rank); if (b === undefined || lens[id] < lens[b] - 1e-12 || (Math.abs(lens[id] - lens[b]) <= 1e-12 && id < b)) best.set(t.rank, id); }
      if (best.size === 3) D = [...best.values()].sort((a, b) => a - b); else stat.noD++;
    }
    // (b) sight
    const sset = new Set(sight);
    if (prevSight) {
      for (const id of sight) if (!prevSight.has(id)) out.sight.push({ i, x: round(v), id, dir: 1, len: round(lens[id]), lmin: round(W.lmin) });
      for (const id of prevSight) if (!sset.has(id)) out.sight.push({ i, x: round(v), id, dir: -1, len: round(lens[id]), lmin: round(W.lmin) });
    }
    // (c) ranks
    if (prevTop) {
      const p2 = prevTop.slice(0, 2).sort((a, b) => a - b), q2 = top.slice(0, 2).sort((a, b) => a - b);
      if (known2 && prevKnown[0] && (p2[0] !== q2[0] || p2[1] !== q2[1])) out.pair.push({ i, x: round(v), from: p2, to: q2, lens: top.map((id) => round(lens[id])) });
      const p3 = prevTop.slice().sort((a, b) => a - b), q3 = top.slice().sort((a, b) => a - b);
      if (known3 && prevKnown[1] && p3.join() !== q3.join()) out.triple.push({ i, x: round(v), from: p3, to: q3, lens: top.map((id) => round(lens[id])) });
    }
    // (a) triangles
    const tri = triangles(lines, R), mem2 = new Map(), top3 = known3 ? top.slice().sort((a, b) => a - b) : null, pTop3 = prevTop && prevKnown[1] ? prevTop.slice().sort((a, b) => a - b) : null;
    const top2 = known2 ? new Set(top.slice(0, 2)) : null;
    stat.sameClassCrossings += tri.sameClassCrossings;
    let zeroTri = 0, tri2 = 0;
    for (const t of tri) {
      const A = lines[t.a], B = lines[t.b], C = lines[t.c], key = (A.id * 131072 + B.id) * 131072 + C.id;
      const zero = Math.abs(t.d) <= 1e-8 * t.scale, s = zero ? 0 : t.d > 0 ? 1 : -1, old = mem.get(key);
      if (zero) zeroTri++;
      if (top2 && top2.has(A.c) && top2.has(B.c) && top2.has(C.c)) tri2++;
      const now = { last: s, zrun: zero ? 1 : 0, mag: Math.abs(t.d), x: v, ever: !zero };
      if (old) {
        now.ever = old.ever || !zero;
        if (zero) { now.last = old.last; now.zrun = old.zrun + 1; now.mag = old.mag; now.x = old.x; }
        else if (old.last !== 0 && old.last !== s) {
          // the triangle has turned inside out: where, and between which classes
          const cls = [A.c, B.c, C.c].sort((a, b) => a - b), p = meet(A.n, B.n), f = old.mag / (old.mag + Math.abs(t.d));
          const ins = cls.every((id) => sset.has(id) && prevSight && prevSight.has(id));
          out.tri.push({ i, x: round(old.x + (v - old.x) * f, 7), cls, mag0: old.mag, mag1: Math.abs(t.d), p: [round(p[0] / (1 + p[2]), 4), round(p[1] / (1 + p[2]), 4)], inRc: p[2] <= Math.cosh(Rc), A: ins, B: cls.join() === fixed3.slice().sort((a, b) => a - b).join(), C: !!(top3 && pTop3 && cls.join() === top3.join() && cls.join() === pTop3.join()), D: !!(D && prevD && cls.join() === D.join() && cls.join() === prevD.join()), zrun: old.zrun });
        } else if (old.zrun > 0 && old.last === s && old.ever) {
          const cls = [A.c, B.c, C.c].sort((a, b) => a - b), p = meet(A.n, B.n);
          out.graze.push({ i, x: round(v), cls, zrun: old.zrun, inRc: p[2] <= Math.cosh(Rc) });
        }
      }
      mem2.set(key, now);
    }
    mem = mem2;
    if (i === 0) stat.zeroTri0 = zeroTri;
    stat.sightMin = Math.min(stat.sightMin, sight.length); stat.sightMax = Math.max(stat.sightMax, sight.length);
    stat.linesMax = Math.max(stat.linesMax, lines.length); stat.triMax = Math.max(stat.triMax, tri.length); stat.pairsMax = Math.max(stat.pairsMax, tri.pairs);
    stat.zeroTriMax = Math.max(stat.zeroTriMax, zeroTri); stat.tri2Max = Math.max(stat.tri2Max, tri2);
    // now and then: is what is in sight what a search from nothing finds?
    if (verifyEvery && i % verifyEvery === 0) {
      const fresh = weave(m, null, wopts), a = [], b = sight.map((id) => lens[id]).sort((x, y) => x - y);
      fresh.classes.forEach((c, k) => { if (bandOf(fresh, k).half > 0) a.push(c.len); });
      a.sort((x, y) => x - y);
      stat.verify++;
      if (a.length !== b.length || a.some((x, j) => Math.abs(x - b[j]) > 1e-6)) stat.verifyBad++;
    }
    if (i % every === 0) out.samples.push({ x: round(v, 5), lmin: round(W.lmin, 4), sight: sight.length, lines: lines.length, tri: tri.length, zero: zeroTri, top: top.map((id) => round(lens[id], 4)), known: [known2, known3] });
    prevSight = sset; prevTop = top; prevKnown = [known2, known3]; prevD = D; prevV = v;
  }
  stat.lmin = [round(lminMin, 4), round(lminMax, 4)];
  stat.classes = F.reg.length; stat.lines = F.nLines; stat.tiles = F.tiles.size; stat.searches = F.searches; stat.deeps = F.deeps; stat.unnamed = F.unnamed; stat.grows = F.grows;
  stat.ms = Date.now() - t0;
  out.stats = stat;
  out.types = sphere ? Object.fromEntries([...types].map(([id, t]) => [id, t.text])) : null;
  if (!quiet) console.error(`${sig} seed ${seed} cut ${cutId} ${kind}: tri ${out.tri.length} (in Rc ${out.tri.filter((e) => e.inRc).length}) graze ${out.graze.length} sight ${out.sight.length} pair ${out.pair.length} triple ${out.triple.length} late ${out.late.length} | ${JSON.stringify(stat)}`);
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('census.mjs')) {
  const args = process.argv.slice(2), opt = (name, d) => { const j = args.indexOf('--' + name); if (j < 0) return d; const v = args[j + 1]; args.splice(j, 2); return v; };
  const nLen = Number(opt('len', 3200)), nTw = Number(opt('tw', 2000)), R = Number(opt('R', 2.5)), Rc = Number(opt('Rc', 2.2)), CUT = Number(opt('cut', 0)), outFile = opt('out', null);
  const [sig, seedText, which, kindArg] = args, seed = Number(seedText || 0);
  const todo = !which || which === 'all' ? sliders(surface(sig, { seed })) : [{ id: which, kind: kindArg }];
  for (const s of todo) {
    let r;
    try { r = sweep(sig, seed, s.id, s.kind, { nSteps: s.kind === 'len' ? nLen : nTw, R, Rc, CUT }); }
    catch (e) { r = { sig, seed, cut: Number(s.id), kind: s.kind, error: String(e && e.stack || e) }; console.error(sig, seed, s.id, s.kind, 'FAILED', r.error); }
    if (outFile) fs.appendFileSync(outFile, JSON.stringify(r) + '\n');
  }
}
