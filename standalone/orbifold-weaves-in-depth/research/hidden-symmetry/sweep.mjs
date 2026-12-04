// sweep.mjs — a surface with ONE cut over the whole range of its two numbers, Length 0.6 .. 7 and Twist -0.5 .. 0.5:
// a sphere with four equal cone points (3333 by default: 4444, iiii) or a torus with one cone point (o3, o4).
// At every state three things are looked at.
//
//   page    what the page's own rule shows (classes up to 1.9 times the shortest): how many classes, of which types;
//           and, where the surface is not too long for the whole search (covering radius up to COVMAX), the lines
//           through each crossing place per fundamental domain and the index of the surface's group in the lines'
//           symmetry group
//   fixed   ONE triple of classes followed by its words through every state (slopes 1/0, 0/1, 1/1 at the base state:
//           hslib's generic state, seed 1). Read along one period of a line of each class: how often it meets the
//           other two (2 and 2 on the sphere, 1 and 1 on the torus), in turn?, a quarter (the torus: a half) of its
//           length apart?, two lines only through each crossing?, is the half turn about each crossing a symmetry of
//           the three classes' lines (tested on the lines within 1.5 of it) and of the cone points (within 3.2 of
//           it)?, which pairs of cone points it swaps; and the four faces round the crossing in the middle: how
//           many are triangles closed by a line of the third class, how many of those hold no cone point, their
//           angles and area
//   short   the same for the triple "the shortest class of each type" (the torus: the three shortest classes), found
//           by a fresh search at that state
//
//   node sweep.mjs [sig=3333] [--nl=33] [--nt=21] [--from=0] [--to=nl] [--out=data/sweep-<sig>.jsonl] [--budget=540]
//
// One line of JSON per state is appended to the file; sweep-summary.mjs reads them. A state that is already in the
// file is not run again, so a run that stops at its time budget is simply run again.

import fs from 'node:fs';
import { modelOf, cutAll, genericState, setLen, setTw, refresh, weave, sceneOf, followOf, partsOf, nearestLine, lineFrame, crossPoint, crossings, LineIndex, side, mdot, hdist, halfTurn, apply, shift, settle, toOrigin, tilesNear, REPO } from './hslib.mjs';
import { analyse, coveringRadius } from './analyse.mjs';

const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith('--')), pos = args.filter((a) => !a.startsWith('--'));
const opt = (name, dflt) => { const f = flags.find((a) => a.startsWith('--' + name + '=')); return f ? f.slice(name.length + 3) : dflt; };
const sig = pos[0] || '3333', NL = Number(opt('nl', 33)), NT = Number(opt('nt', 21)), from = Number(opt('from', 0)), to = Number(opt('to', NL));
const outFile = opt('out', `data/sweep-${sig}.jsonl`), budget = Number(opt('budget', 540)) * 1000, LEN0 = 0.6, LEN1 = 7, COVMAX = 2.0, RCAP = 7.2;
const torus = /^o/.test(sig), UNIT = torus ? 1 : 2, PART = torus ? 2 : 4;      // crossings of two classes of a triple; a line's crossings on a period
const t00 = Date.now();

// the state (len, tw): the surface cut once, its one cut set
function stateOf(len, tw) {
  const m = cutAll(modelOf(sig)), id = Object.keys(m.st.cuts).find((c) => m.st.cuts[c].arc === undefined);
  setLen(m, id, len, true); setTw(m, id, tw, true); refresh(m);
  return m;
}
// the fixed triple: the three shortest classes at the base state (hslib's generic state, seed 1), kept by their words
const mBase = genericState(sig, 1), WBase = weave(mBase, null, { CUT: 1.9 });
const baseLens = WBase.classes.slice(0, 3).map((c) => +c.len.toFixed(5));

// a type's name from what a class parts: '1100' and '0011' are one type; null if a cone point's side is not seen
const typeOf = (S, k) => { if (torus) return null; const t = partsOf(S, k).text; if (!/^[01]+$/.test(t)) return null; return t[0] === '0' ? t : t.replace(/[01]/g, (c) => 1 - c); };
const sorted = (S) => [...new Set(S.lines.map((l) => l.k))].sort((a, b) => S.W.classes[a].len - S.W.classes[b].len);
// the triple a fresh search gives: the shortest class of each type (the torus: the three shortest)
const shortTriple = (S) => { const ks = sorted(S); if (torus) return new Map(ks.slice(0, 3).map((k, i) => ['t' + i, k])); const by = new Map(); for (const k of ks) { const t = typeOf(S, k); if (t && !by.has(t)) by.set(t, k); } return by; };

/** One triple of classes at the state m, read directly (no search of the whole symmetry group). */
function tripleDirect(m, sceneAt, pick) {
  const r = {};
  let S = sceneAt(m, 5.2);
  const set = pick(S);
  if (set.size !== 3) return { note: 'not three classes: ' + set.size };
  S.lines = S.lines.filter((l) => set.has(l.k));
  const X = crossings(S.lines, 4.4);
  if (!X.length) return { note: 'no crossing within 4.4 of the middle' };
  let x = X[0];
  for (const y of X) if (y.p[2] < x.p[2]) x = y;
  const reps = [...set].map((k) => S.lines[nearestLine(S, k)].n), maxLen = Math.max(...[...set].map((k) => S.W.classes[k].len));
  // slide that crossing into the middle; the three classes are found again by one line each
  const T0 = toOrigin(x.p);
  shift(m, T0); settle(m);
  const R = Math.min(RCAP, maxLen / 2 + 2.2);
  S = sceneAt(m, R);
  let idx = new LineIndex(S.lines);
  const ks = reps.map((n) => { const j = idx.find(apply(T0, n)); return j < 0 ? -1 : S.lines[j].k; });
  if (ks.includes(-1) || new Set(ks).size !== 3) return { note: 'a class was lost in the slide' };
  S.lines = S.lines.filter((l) => ks.includes(l.k));
  idx = new LineIndex(S.lines);
  const cls = S.W.classes;
  r.lens = ks.map((k) => +cls[k].len.toFixed(6)); r.R = +R.toFixed(2); r.lines = S.lines.length;
  r.types = ks.map((k) => typeOf(S, k));
  // along one period of the line of each class nearest the middle
  let periods = 0, alt = true, dev = 0, doubles = true, tested = 0, passed = 0, skipped = 0, minLines = 1e9, invOK = true, miss = 0, coneMiss = 0;
  const byClass = new Map(ks.map((k) => [k, S.lines.filter((l) => l.k === k).map((l) => l.n)]));
  const N = [], invs = new Set();
  for (const k of ks) {
    const li = nearestLine(S, k), L = S.lines[li], len = cls[k].len, fr = lineFrame(L.n), all = [];
    for (let j = 0; j < S.lines.length; j++) { if (j === li) continue; const p = crossPoint(L.n, S.lines[j].n); if (p) all.push({ s: fr.s(p), k: S.lines[j].k, p }); }
    all.sort((a, b) => a.s - b.s);
    let s0 = -len / 2;
    for (let it = 0; it < 400; it++) { const c = -len / 2 + (it % 2 ? 1 : -1) * 0.0011 * Math.ceil(it / 2); if (all.every((q) => Math.abs(q.s - c) > 1e-4 && Math.abs(q.s - c - len) > 1e-4)) { s0 = c; break; } }
    const reach = Math.acosh(Math.cosh(Math.asinh(Math.abs(L.n[2]))) * Math.cosh(Math.max(Math.abs(s0), Math.abs(s0 + len))));
    if (reach > R - 0.02) { N.push(null); continue; }                       // (a class too long for the picture: its period is not read)
    periods++;
    const P = all.filter((q) => q.s >= s0 && q.s < s0 + len);
    N.push(ks.map((k2) => P.filter((q) => q.k === k2).length));
    const type = typeOf(S, k), partner = type ? [1, 2, 3].find((f) => type[f] === type[0]) : null, seen = new Set();
    for (let i = 0; i < P.length; i++) {
      const q = P[i], nx = P[(i + 1) % P.length], gap = i + 1 < P.length ? nx.s - q.s : nx.s + len - q.s;
      dev = Math.max(dev, Math.abs(gap - len / PART));
      if (q.k === nx.k) alt = false;
      // how many lines of the three classes pass through the crossing
      if (S.lines.filter((l) => Math.abs(side(l.n, q.p)) < 1e-7 * q.p[2]).length !== 2) doubles = false;
      // is the half turn about it a symmetry? (the lines within rho of it, the cone points within the picture)
      const d = Math.acosh(q.p[2]), rho = Math.min(1.5, R - d - 0.1), rc = Math.min(3.2, R - d - 0.1);
      if (rho < 0.6 || d > 5.2) { skipped++; continue; }                       // (too near the picture's edge, or so far out that a line is known to 1e-7 only)
      tested++;
      const H = halfTurn(q.p), shr = Math.sinh(rho);
      let ok = true, nl = 0;
      // (each line's image is held against the nearest line of its own class: a miss of up to 1e-5 of the normal's
      // size is the numbers' own doing, far out on a long surface; the next line of a class is thousands of times farther)
      for (const l of S.lines) {
        if (Math.abs(side(l.n, q.p)) > shr) continue;
        nl++;
        const im = apply(H, l.n), w = 1 + Math.abs(im[0]) + Math.abs(im[1]);
        let best = Infinity;
        for (const o of byClass.get(l.k)) { const e = Math.min(Math.abs(o[0] - im[0]) + Math.abs(o[1] - im[1]) + Math.abs(o[2] - im[2]), Math.abs(o[0] + im[0]) + Math.abs(o[1] + im[1]) + Math.abs(o[2] + im[2])); if (e < best) best = e; }
        miss = Math.max(miss, best / w);
        if (best / w > 1e-5) { ok = false; break; }
      }
      let img = null;
      for (const c of S.cones) { if (!c.p || hdist(c.p, q.p) > rc) continue; const im = apply(H, c.p), hit = S.cones.find((o) => o.p && hdist(o.p, im) < 1e-5); if (!hit) { ok = false; coneMiss++; break; } if (c.f === 0) img = hit.f; else if (hit.f === 0) img = c.f; }
      minLines = Math.min(minLines, nl);
      if (ok) passed++;
      // which half turn: the cone point it swaps with the first one
      if (img !== null && !torus) { seen.add(img); invs.add(img); if (partner !== null && img === partner) invOK = false; }
    }
    if (partner !== null && seen.size > 2) invOK = false;
  }
  r.periods = periods; r.N = N; r.alternates = alt; r.partDev = +dev.toExponential(2); r.twoLinesAtEachCrossing = doubles;
  r.centres = { tested, passed, skipped, minLines: minLines === 1e9 ? 0 : minLines, worstMiss: +miss.toExponential(2), coneMiss, halfTurnsSeen: invs.size, typeRule: invOK };
  // the four faces round the crossing in the middle: which are triangles closed by a line of the third class
  const mid = [0, 0, 1], thru = S.lines.filter((l) => Math.abs(l.n[2]) < 1e-7);
  if (thru.length === 2) {
    const [la, lb] = thru, kc = ks.find((k) => k !== la.k && k !== lb.k), fa = lineFrame(la.n), fb = lineFrame(lb.n), qa = cls[la.k].len / PART, qb = cls[lb.k].len / PART;
    const cl = S.lines.filter((l) => l.k === kc), tri = [];
    for (const sa of [1, -1]) for (const sb of [1, -1]) {
      const Pa = fa.at(sa * qa), Pb = fb.at(sb * qb), c = cl.find((l) => Math.abs(side(l.n, Pa)) < 1e-7 * Pa[2] && Math.abs(side(l.n, Pb)) < 1e-7 * Pb[2]);
      if (!c) continue;
      const ang = (V, U, W) => { const t = (Y) => { const ch = -mdot(V, Y), sh = Math.sqrt(Math.max(ch * ch - 1, 1e-300)); return [(Y[0] - ch * V[0]) / sh, (Y[1] - ch * V[1]) / sh, (Y[2] - ch * V[2]) / sh]; }; return Math.acos(Math.max(-1, Math.min(1, mdot(t(U), t(W))))); };
      const an = [ang(mid, Pa, Pb), ang(Pa, mid, Pb), ang(Pb, mid, Pa)];
      // (does the triangle hold a cone point? the line through U and V has the normal U x V, and W tells its inner side)
      const inside = S.cones.some((q) => q.p && [[mid, Pa, Pb], [Pa, Pb, mid], [Pb, mid, Pa]].every(([U, V, W]) => { const n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], -(U[0] * V[1] - U[1] * V[0])]; return side(n, q.p) * side(n, W) > 0; }));
      tri.push({ an, area: Math.PI - an[0] - an[1] - an[2], third: hdist(Pa, Pb), wants: cls[kc].len / PART, inside });
    }
    r.closedFaces = tri.length; r.emptyFaces = tri.filter((t) => !t.inside).length;
    if (tri.length) { r.minAngle = +Math.min(...tri.flatMap((t) => t.an)).toFixed(6); r.area = +tri[0].area.toFixed(6); r.sideDev = +Math.max(...tri.map((t) => Math.abs(t.third - t.wants))).toExponential(2); r.congruent = tri.every((t) => Math.abs(t.area - tri[0].area) < 1e-7); }
  } else r.closedFaces = 'lines through the middle: ' + thru.length;
  return r;
}

const have = new Set();
if (fs.existsSync(outFile)) for (const ln of fs.readFileSync(outFile, 'utf8').split('\n')) { if (!ln.trim()) continue; try { const o = JSON.parse(ln); have.add(o.il + ':' + o.it); } catch (e) { /* a torn line */ } }
fs.mkdirSync('data', { recursive: true });
console.log(`sweep ${sig}: Length ${LEN0}..${LEN1} in ${NL} steps (rows ${from}..${to - 1}), Twist -0.5..0.5 in ${NT} steps; the fixed triple's lengths at the base state ${baseLens.join(', ')}; engine ${REPO}`);
let done = 0, skippedStates = 0, stopped = false;
for (let il = from; il < to && !stopped; il++) for (let it = 0; it < NT; it++) {
  if (have.has(il + ':' + it)) { skippedStates++; continue; }
  if (Date.now() - t00 > budget) { stopped = true; break; }
  const len = +(LEN0 + ((LEN1 - LEN0) * il) / (NL - 1)).toFixed(6), tw = +(-0.5 + it / (NT - 1)).toFixed(6), rec = { il, it, len, tw }, t0 = Date.now();
  // how long the surface is: the covering radius of the copies of the middle (as the state starts)
  let cov = null;
  try { const m = stateOf(len, tw), c = coveringRadius(m, tilesNear(m.geo, 2 * (COVMAX + 0.3) + 2.2), COVMAX + 0.3); cov = c.open ? null : +c.radius.toFixed(3); } catch (e) { cov = null; }
  rec.cov = cov;
  const whole = cov !== null && cov <= COVMAX;
  // 1. the page's rule
  try {
    const m = stateOf(len, tw), S = sceneOf(m, { R: 5.2 }), inSight = sorted(S), by = {};
    for (const k of inSight) { const t = typeOf(S, k) || '?'; by[t] = (by[t] || 0) + 1; }
    rec.page = { classes: inSight.length, lens: inSight.map((k) => +S.W.classes[k].len.toFixed(4)), byType: torus ? null : Object.values(by).sort((a, b) => b - a).join(''), unknownType: torus ? null : by['?'] || 0, lmin: +S.W.lmin.toFixed(5) };
    if (whole && inSight.length >= 2) {
      const A = analyse(m, { Rtest: 1.8, RsMax: COVMAX + 0.4 }), o = A.out;
      if (o.note) rec.page.note = o.note;
      else Object.assign(rec.page, { perFD: o.places.perFundamentalDomainByMultiplicity, places: o.places.orbits, what: o.places.all, multiple: o.places.multiple, index: o.symmetries.index, hidden: o.hidden.orbits, complete: !o.covering.open && o.covering.hiddenComplete });
    }
  } catch (e) { rec.page = { ...(rec.page || {}), error: e.message }; }
  // 2. the fixed triple, by its words
  try {
    const sceneAt = (mm, R) => followOf(mm, WBase, { R, keep: [0, 1, 2] });
    rec.fixed = tripleDirect(stateOf(len, tw), sceneAt, () => new Set([0, 1, 2]));
  } catch (e) { rec.fixed = { error: e.message }; }
  // 3. the shortest class of each type, from a fresh search
  try {
    let got = null;
    for (const CUT of [1.9, 3.2, 5.5, 9.5, 16.5, 28]) {
      const m = stateOf(len, tw), o = { CUT, wide: true, LMAX: 11.6, maxTiles: 6000 }, S = sceneOf(m, { R: 5.2, ...o }), by = shortTriple(S);
      if (by.size < 3) continue;
      const ks = sorted(S), mine = [...by.values()], lens = mine.map((k) => S.W.classes[k].len).sort((a, b) => a - b);
      const ties = torus ? '' : [...by.keys()].map((t) => ks.filter((k) => typeOf(S, k) === t && Math.abs(S.W.classes[k].len - S.W.classes[by.get(t)].len) < 1e-7).length).join('');
      got = { o, CUT, capped: S.W.capped, searched: +S.W.walk.L.toFixed(3), ties, theThreeShortest: ks.length >= 3 && lens[2] <= S.W.classes[ks[2]].len + 1e-9 };
      break;
    }
    if (!got) rec.short = { note: 'no three types found' };
    else {
      const sceneAt = (mm, R) => sceneOf(mm, { R, ...got.o }), pick = (S) => new Set(shortTriple(S).values());
      rec.short = { CUT: got.CUT, capped: got.capped, searched: got.searched, ties: got.ties, theThreeShortest: got.theThreeShortest, ...tripleDirect(stateOf(len, tw), sceneAt, pick) };
      // the whole symmetry group of the three classes' lines, where the surface is not too long for it
      if (whole) { const A = analyse(stateOf(len, tw), { Rtest: 1.8, RsMax: COVMAX + 0.4, scene: sceneAt, pick, R0: 5.2, X0: 4.4 }), o = A.out; rec.short.whole = o.note ? { note: o.note } : { index: o.symmetries.index, hidden: o.hidden.orbits, perFD: o.places.perFundamentalDomainByMultiplicity, atCentres: o.places.all.hiddenCentre, places: o.places.orbits, through: o.hidden.list.map((h) => h.classesThrough.length).join(''), complete: !o.covering.open && o.covering.hiddenComplete, sameClass: o.symmetries.everyClassToItself }; }
    }
  } catch (e) { rec.short = { ...(rec.short || {}), error: e.message }; }
  rec.ms = Date.now() - t0;
  fs.appendFileSync(outFile, JSON.stringify(rec) + '\n');
  done++;
}
console.log(`states run ${done}, already there ${skippedStates}${stopped ? ', STOPPED at the time budget: run again to go on' : ', all done'} (${((Date.now() - t00) / 1000).toFixed(0)} s)`);
