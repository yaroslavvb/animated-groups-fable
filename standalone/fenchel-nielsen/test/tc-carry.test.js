// "Time + Color" under a slider: the surface is reshaped a little at a time, its piece for the fluid is built anew
// each time (round another point, with other walls and so with other generators), and the assignment has to stay the
// same map of the group all the while: no jet may change its colour or its time under the hand.
//
// Each surface is given two colours and a period cut in two, and one slider is drawn from end to end in small steps.
// At every step the new piece is laid over the last one (tc.prev.A, tc-kernel.js) and every jet is looked up where it
// stood on the last piece: the same feature, the same place, the same heading, and there the same colour and time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, setLen, setTw, rangeOf, pan, settle } from '../src/model.js';
import { buildFluidDomain, baseFluidDomain, tcSigOf, foldPoint, tangentBasis, tcSetRetryMs, picToDomMatrix } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcGet, tcInfo, tcText, tcUid, tcImages, tcRewrite, tcListen } from '../src/tc-store.js';
import { tcGroup, tcGens, tcRows, tcLocate } from '../src/tc-kernel.js';
import { buildJets } from '../src/jets.js';
import { apply3, offsetsOpen, offsetsWith, valKey, smallerSets } from '../src/tc-group.js';
import { toDisc, mul, inv } from '../src/hyp.js';

tcSetRetryMs(0);

const AHEAD = 0.25;
const hyp = (x) => [x[0], x[1], Math.hypot(1, x[0], x[1])];
const dH = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));

/** Each jet as a place, a point a little ahead of it, its colour number and its part of the period. */
function pairs(d, js) {
  return js.jets.map((j) => {
    const c = j.tccNow === undefined ? -1 : j.tccNow, fi = j.kind + j.fi;
    if (d.kind === 'H') {
      const tb = tangentBasis(toDisc(j.q)), t = [0, 1, 2].map((i) => j.ahead[0] * tb.e1[i] + j.ahead[1] * tb.e2[i]);
      return { o: j.q, a: hyp([0, 1].map((i) => Math.cosh(AHEAD) * j.q[i] + Math.sinh(AHEAD) * t[i])), c, t: j.tph, fi };
    }
    const v = d.frieze ? j.uv[1] - 0.5 : j.uv[1], xy = [j.uv[0] * d.e1[0] + v * d.e2[0], j.uv[0] * d.e1[1] + v * d.e2[1]];
    const s = 0.1 * Math.hypot(d.e1[0], d.e1[1]);
    return { o: [xy[0], xy[1], 1], a: [xy[0] + s * j.ahead[0], xy[1] + s * j.ahead[1], 1], c, t: j.tph, fi };
  });
}

/** The jets of the last piece that stand where A carries the pair (P, P2), up to the last piece's symmetries that cost nothing. */
function matches(d0, A, P, P2, old) {
  const out = [];
  if (d0.kind === 'H') {
    const x = hyp(apply3(A, P)), x2 = hyp(apply3(A, P2)), f = foldPoint(d0, x);
    // (a jet on a wall of the piece stands in two copies at once: the copies next door are tried too)
    const els = [f.M, ...d0.walls.map((w) => mul(w.gInv, f.M)), ...d0.walls.map((w) => mul(w.g, f.M))];
    for (const G of els) {
      const y = hyp(apply3(G, x)), y2 = hyp(apply3(G, x2));
      for (const o of old) if (dH(y, o.o) < 0.12 && dH(y2, o.a) < 0.11) out.push(o);
    }
    return out;
  }
  const iv = d0.inv, uv = (p) => [iv[0] * p[0] + iv[1] * p[1], iv[2] * p[0] + iv[3] * p[1]];
  const u = uv(apply3(A, P)), u2 = uv(apply3(A, P2)), sc = Math.hypot(d0.e1[0], d0.e1[1]);
  const len = (du, dv) => Math.hypot(du * d0.e1[0] + dv * d0.e2[0], du * d0.e1[1] + dv * d0.e2[1]);
  for (const s of d0.syms) {
    const g = (w) => [s.M[0] * w[0] + s.M[1] * w[1] + s.t[0], s.M[2] * w[0] + s.M[3] * w[1] + s.t[1]], gu = g(u), gu2 = g(u2);
    for (const o of old) {
      const ou = uv(o.o), oa = uv(o.a), n = [Math.round(gu[0] - ou[0]), Math.round(gu[1] - ou[1])];
      if (len(gu[0] - n[0] - ou[0], gu[1] - n[1] - ou[1]) < 0.03 * sc && len(gu2[0] - n[0] - oa[0], gu2[1] - n[1] - oa[1]) < 0.04 * sc) out.push(o);
    }
  }
  return out;
}

/**
 * How near the jets of the last piece, of the feature `fi`, stand to where A carries the pair (P, P2), by place and
 * heading together and up to the last piece's symmetries that cost nothing (hyperbolic surfaces): { same, other },
 * the nearest with the colour c and the time t, and the nearest with another colour or time.
 */
function nearestH(d0, A, P, P2, old, fi, c, t) {
  const x = hyp(apply3(A, P)), x2 = hyp(apply3(A, P2)), f = foldPoint(d0, x);
  const els = [f.M, ...d0.walls.map((w) => mul(w.gInv, f.M)), ...d0.walls.map((w) => mul(w.g, f.M))];
  let same = Infinity, other = Infinity;
  for (const G of els) {
    const y = hyp(apply3(G, x)), y2 = hyp(apply3(G, x2));
    for (const o of old) {
      if (o.fi !== fi) continue;
      const gap = dH(y, o.o) + dH(y2, o.a);
      if (o.c === c && Math.abs(o.t - t) < 1e-9) same = Math.min(same, gap); else other = Math.min(other, gap);
    }
  }
  return { same, other };
}

/** One slider of the surface `sig` drawn from end to end under two colours and a period cut in two. */
function sweep(sig, { n = 2, m = 2, steps = 240 } = {}) {
  const mdl = makeModel(sig), ids = mdl.kind === 'H' ? Object.keys(mdl.st.cuts || {}) : [], r = rangeOf(mdl);
  const at = (f) => {
    if (mdl.kind === 'H') { setLen(mdl, ids[0], 1.0 + 1.8 * f); setTw(mdl, ids[0], -0.6 + 1.2 * f); } else { setLen(mdl, 0, r.lo + (Math.min(r.hi, 3.2) - r.lo) * f); setTw(mdl, 0, -0.45 + 0.9 * f); }
  };
  at(0); tcClear();
  const base = baseFluidDomain(mdl), grp = tcGroup(base), k = grp.std.length, rows = tcRows(base, 0);
  let col = new Array(k).fill(0), time = new Array(k).fill(0);
  for (let i = 0; i < k; i++) if (offsetsOpen(rows, k, n, i).length > 1) { col = offsetsWith(rows, col, n, i, 1); break; }
  for (let i = k - 1; i >= 0; i--) if (offsetsOpen(rows, k, m, i).length > 1) { time = offsetsWith(rows, time, m, i, 1); break; }
  assert.ok(col.some((x) => x) && time.some((x) => x), `${sig}: a colouring and a timing fit`);
  tcSet({ sig: tcSigOf(mdl), set: 0, n, generic: false, col, perms: [], m, time });
  const uid = tcUid(), out = { planned: 0, linked: 0, rewrites: 0, jets: 0, missed: 0, wrong: 0, off: 0, index: 0 };
  let d0 = null, p0 = null, text = tcText();
  for (let s = 0; s <= steps; s++) {
    at(s / steps);
    const d = buildFluidDomain(mdl);
    assert.ok(d && d.tc, `${sig} at ${(s / steps).toFixed(3)}: the fluid's piece is made (${tcInfo().problem})`);
    out.planned++; out.index = d.tc.N;
    if (tcText() !== text) { out.rewrites++; text = tcText(); }
    // what the offsets say of each generator is what the piece's own walls say of it
    const a = tcGet(), gens = tcGens(d.tc.base, a.set), images = tcImages(a, gens.length);
    gens.forEach((g, i) => { if (valKey(d.tc.vals[tcLocate(d.tc, apply3(g.M, d.tc.p0)).vi]) !== valKey(images[i])) out.off++; });
    const js = buildJets(mdl, d), ps = pairs(d, js);
    out.jets = ps.length;
    if (d0) {
      if (d.tc.prev) out.linked++;
      else continue;
      for (const p of ps) {
        const got = matches(d0, d.tc.prev.A, p.o, p.a, p0).filter((o) => o.fi === p.fi);
        if (!got.length) out.missed++;
        else if (!got.some((o) => o.c === p.c && Math.abs(o.t - p.t) < 1e-9)) out.wrong++;
      }
    }
    d0 = d; p0 = ps;
  }
  assert.equal(tcUid(), uid, `${sig}: the assignment is the same one at the end`);
  return { ...out, steps };
}

for (const [sig, lists] of [['2223', true], ['2222', true], ['*2222', true], ['o', true], ['o2', true], ['22x', false]]) {
  test(`a slider on ${sig}: the jets keep their colours and their times`, () => {
    const r = sweep(sig);
    assert.equal(r.linked, r.steps, `${sig}: every piece is laid over the one before`);
    assert.equal(r.index, 4, `${sig}: two colours and two times make four copies`);
    assert.ok(r.jets >= 8, `${sig}: jets in every copy (${r.jets})`);
    assert.equal(r.off, 0, `${sig}: the offsets say what the walls say`);
    assert.equal(r.missed, 0, `${sig}: every jet stood on the last piece too`);
    assert.equal(r.wrong, 0, `${sig}: no jet changed its colour or its time`);
    // (the test means something only where the generators did change under the slider)
    if (lists) assert.ok(r.rewrites >= 1, `${sig}: the offsets were said anew for other generators (${r.rewrites} times)`);
  });
}

test('through the picture: what stands at a place of the screen keeps its colour and its time, on whichever copy the middle stands', () => {
  // (the page draws each frame through its own frame from the picture to the fluid's piece, picToDomMatrix, which
  // keeps count of the copy the middle of the view stands on. The picture is slid until the middle stands on another
  // copy; then the slider is drawn, a frame with the old piece after each step, as the page has it, and every jet of
  // the new piece is looked up where the last frame showed it.)
  for (const sig of ['2223', 'o2']) {
    const mdl = makeModel(sig), id = Object.keys(mdl.st.cuts)[0];
    const at = (f) => { setLen(mdl, id, 1.0 + 1.8 * f); setTw(mdl, id, -0.6 + 1.2 * f); };
    at(0); tcClear();
    const base = baseFluidDomain(mdl), k = tcGroup(base).std.length, rows = tcRows(base, 0);
    let col = new Array(k).fill(0), time = new Array(k).fill(0);
    for (let i = 0; i < k; i++) if (offsetsOpen(rows, k, 2, i).length > 1) { col = offsetsWith(rows, col, 2, i, 1); break; }
    for (let i = k - 1; i >= 0; i--) if (offsetsOpen(rows, k, 2, i).length > 1) { time = offsetsWith(rows, time, 2, i, 1); break; }
    tcSet({ sig: tcSigOf(mdl), set: 0, n: 2, generic: false, col, perms: [], m: 2, time });
    let d0 = buildFluidDomain(mdl);
    assert.ok(d0 && d0.tc, `${sig}: the fluid's piece is made`);
    picToDomMatrix(mdl, d0);
    // (no farther than it takes: the page holds the middle of the view still under a slider, and this test does not,
    // so a picture slid far would be carried far by every step of the slider)
    let slid = 0;
    for (; slid < 40 && d0.tc.track.vi === 0; slid++) { pan(mdl, [0, 0], [0.07, slid % 2 ? 0.05 : -0.02]); settle(mdl); picToDomMatrix(mdl, d0); }
    assert.ok(d0.tc.track.vi !== 0, `${sig}: the picture was slid until its middle stood on another copy (${slid} steps)`);
    let p0 = pairs(d0, buildJets(mdl, d0)), missed = 0, wrong = 0, copies = new Set();
    // (small steps: the page holds the middle of the view still under a slider and this test does not, so a jet is
    // carried some way across the picture by each)
    const steps = 480;
    for (let s = 1; s <= steps; s++) {
      at(s / steps);
      picToDomMatrix(mdl, d0);               // (a frame of the page: the old piece, the surface already reshaped)
      // (and the picture slid a little this way and that, now and then across a wall, and stood anew on the tile under its middle)
      const nudge = s % 6 === 0 ? [0.05, 0.02] : s % 6 === 3 ? [-0.05, -0.02] : null;
      if (nudge) { pan(mdl, [0, 0], nudge); settle(mdl); }
      const Pold = picToDomMatrix(mdl, d0);
      const d = buildFluidDomain(mdl);
      assert.ok(d && d.tc && d.tc.prev, `${sig} at ${(s / steps).toFixed(3)}: the piece is laid over the last one`);
      const P = picToDomMatrix(mdl, d), A = mul(Pold.M, inv(P.M)), ps = pairs(d, buildJets(mdl, d));
      copies.add(valKey(d.tc.vals[d.tc.track.vi]));
      for (const p of ps) {
        // (of the last frame's jets of the same feature, the nearest by place and heading has this jet's colour and
        // time: one of another colour or time is not nearer. A step carries a jet out from the middle a good way
        // across the picture, so "the nearest" and no fixed reach.)
        const got = nearestH(d0, A, p.o, p.a, p0, p.fi, p.c, p.t);
        if (!(got.same < 1.2)) missed++;
        else if (!(got.same < got.other)) wrong++;
      }
      d0 = d; p0 = ps;
    }
    assert.equal(missed, 0, `${sig}: every jet stood on the last frame too`);
    assert.equal(wrong, 0, `${sig}: no jet changed its colour or its time on the screen`);
    assert.ok(copies.size >= 1);
  }
});

test('another shape of the surface altogether: the offsets stay with the places in the list', () => {
  const mdl = makeModel('2223'), id = Object.keys(mdl.st.cuts)[0];
  setLen(mdl, id, 1.1); tcClear();
  const base = baseFluidDomain(mdl), k = tcGroup(base).std.length, rows = tcRows(base, 0);
  let col = new Array(k).fill(0);
  for (let i = 0; i < k; i++) if (offsetsOpen(rows, k, 2, i).length > 1) { col = offsetsWith(rows, col, 2, i, 1); break; }
  tcSet({ sig: tcSigOf(mdl), set: 0, n: 2, generic: false, col, perms: [], m: 1, time: [] });
  const d1 = buildFluidDomain(mdl);
  assert.ok(d1.tc && !d1.tc.prev, 'the first piece follows nothing');
  setLen(mdl, id, 1.12);
  const d2 = buildFluidDomain(mdl);
  assert.ok(d2.tc && d2.tc.prev, 'a little reshaped: the piece is laid over the last one');
  setLen(mdl, id, 4.5); setTw(mdl, id, 0.9);
  const d3 = buildFluidDomain(mdl);
  assert.ok(!d3.tc || !d3.tc.prev, 'reshaped a great deal at once: not laid over the last one');
});

test('the same assignment said anew keeps its number, and the listeners hear of it a moment later', async () => {
  tcClear();
  tcSet({ sig: 'E|x', set: 0, n: 2, generic: false, col: [1, 0], perms: [], m: 1, time: [] });
  const uid = tcUid(), heard = [];
  const stop = tcListen((a, how) => heard.push(how && how.rewrite ? 'rewrite' : 'set'));
  tcRewrite({ col: [0, 1, 1] });
  assert.equal(tcUid(), uid, 'a rewrite is the same assignment');
  assert.deepEqual(heard, [], 'nobody is told while the piece is being built');
  await Promise.resolve();
  assert.deepEqual(heard, ['rewrite']);
  tcSet({ col: [1, 1, 0] });
  assert.equal(tcUid(), uid + 1, 'a change someone made is another assignment');
  assert.deepEqual(heard, ['rewrite', 'set']);
  stop(); tcClear();
});

test('a half that changes nothing is left out of the text', () => {
  tcClear();
  tcSet({ sig: 'E|x', set: 0, n: 3, generic: false, col: [0, 0, 0], perms: [], m: 2, time: [1, 0, 1] });
  assert.equal(tcText(), 't2.1.0.1');
  tcSet({ n: 2, col: [1, 0, 1], m: 4, time: [0, 0, 0] });
  assert.equal(tcText(), 'c2.1.0.1');
  tcSet({ generic: true, perms: [[0, 1], [0, 1], [0, 1]] });
  assert.equal(tcText(), '');
  tcClear();
});

test('the search for a smaller set of generators is bounded by its work: ∗3333 in a moment, ∗2223 found', () => {
  for (const [sig, want] of [['*3333', false], ['*2223', true], ['*632', true]]) {
    const mdl = makeModel(sig);
    tcClear();
    const grp = tcGroup(baseFluidDomain(mdl)), stats = {}, t0 = performance.now();
    const got = smallerSets(grp.kind, grp.p0, grp.std.map((g) => g.M), { scale: grp.scale, reach: grp.reach, max: 1, stats });
    assert.equal(got.length > 0, want, `${sig}: ${want ? 'a smaller set' : 'no smaller set'}`);
    assert.ok(stats.work <= 60000 + 9000, `${sig}: the walk stops at its bound (${stats.work})`);
    if (want) assert.ok(stats.tries <= 30 && !stats.capped, `${sig}: found within a few tries (${stats.tries})`);
    else assert.ok(stats.capped, `${sig}: the search ran to its bound`);
    assert.ok(performance.now() - t0 < 4000, `${sig}: and soon`);
  }
});

test('a number of colours chosen with nothing coloured yet leaves the timing as it is', () => {
  // (the card's Colors row: 3 picked while only a timing is on. The text of the assignment is the same, t2.1.0.1,
  // since a half that changes nothing is left out of it; what was found of the two-colour values must not be taken
  // for the three-colour ones)
  const mdl = makeModel('*632');
  tcClear();
  for (const n of [2, 3, 1, 5]) {
    tcSet({ sig: tcSigOf(mdl), set: 0, n, generic: false, col: [0, 0, 0], perms: [], m: 2, time: [1, 0, 1] });
    const d = buildFluidDomain(mdl);
    assert.ok(d && d.tc && d.tc.N === 2, `${n} colours, none used: the timing's two copies (${tcInfo().problem})`);
    assert.equal(tcText(), 't2.1.0.1');
  }
  tcSet({ sig: tcSigOf(mdl), set: 0, n: 3, generic: true, col: [], perms: [[0, 1, 2], [0, 1, 2], [0, 1, 2]], m: 2, time: [1, 0, 1] });
  const d = buildFluidDomain(mdl);
  assert.ok(d && d.tc && d.tc.N === 2, `permutations that move nothing: the timing's two copies (${tcInfo().problem})`);
  tcClear();
});
