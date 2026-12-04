import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, shift, settle, restand, setLen, rangeOf } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { defaultUhpAngle, chartGeom, toUhp } from '../src/chart.js';
import { weave, linesOf } from '../src/weave.js';
import { ORIGIN, apply, mul, inv, dist, mcross, tx, ty, rot, footOn, frameAt, tidy, matDiff } from '../src/hyp.js';
import { leadUpright, lapOf } from '../src/play.js';

// His notes of Fri 4 Dec 2026 on what the page plays, as far as they are the plane's own business:
//   "Right now, when I press the play button, it stops after like a minute. it should be able to go for longer, like
//    five minutes."
//   "When I press play in the half plane, there, it should be an interesting animation which goes down zooming in."
// The page makes the slide a frame at a time (page.js: goOn, stepPlay, relap, stepLead). What is tested here is what
// makes it right: that a slide made of steps leaves its line, that the picture told again by the numbers it set out
// with (model.js, restand) does not, and that the half-plane's lead ends with the line upright through the middle,
// where the slide is a zoom.

const model = (t) => makeModel(parseSignature(t));
/**
 * What a picture lists, each thing with what it is: the marked points [f, p] and the cusps [f, X] (as
 * test/play.test.js has them), and the middle of every tile in sight (a surface of handles alone has nothing else).
 */
const points = (m, R = 4.2) => {
  const sc = scene(m, R);
  return {
    pts: sc.cones.filter((c) => !c.port).map((c) => [c.f, c.p])
      .concat((sc.corners || []).filter((c) => !c.ideal).map((c) => ['k' + c.k, c.p]))
      .concat((sc.tiles || []).filter((t) => t.inView).map((t) => [`t${t.y}.${t.par}`, [t.cx, t.cy, t.cz]])),
    cusps: (sc.ideal || []).map((c) => [c.f, c.X]),
  };
};
/** How far the picture b is from the picture a: each point and cusp of b near the middle has one of a, of its own kind, on it. */
function apart(a, b, near = 2.4) {
  let worst = 0, n = 0;
  for (const [f, q] of b.pts) {
    if (q[2] > Math.cosh(near)) continue;
    let best = Infinity;
    for (const [g, p] of a.pts) if (g === f) best = Math.min(best, dist(p, q));
    worst = Math.max(worst, best); n++;
  }
  for (const [f, Y] of b.cusps) {
    if (Y[2] > 6) continue;
    let best = Infinity;
    for (const [g, X] of a.cusps) if (g === f) best = Math.min(best, Math.hypot(X[0] - Y[0], X[1] - Y[1], X[2] - Y[2]) / Y[2]);
    worst = Math.max(worst, best); n++;
  }
  return { worst, n };
}
/**
 * The line the page slides along: of the shortest closed geodesics the weave knows, the line nearest the middle
 * (page.js, goLine; where the surface has no simple one, as with three features, those that cross themselves:
 * looseWeave).
 */
function lineOf(m) {
  let W = weave(m, null, { W0: 0.055 });
  if (!(W.lmin > 0)) W = weave(m, null, { W0: 0.055, simple: false, CUT: 1.4, FADE0: 1.15 });
  if (!W.classes || !W.classes.length) return null;
  const lines = linesOf(m, W, scene(m, 3.6, { cache: false }).tiles || [], 3.2);
  let best = null;
  for (const l of lines) { const c = W.classes[l.k], len = c.glide ? 2 * c.len : c.len, off = Math.abs(l.n[2]); if (!best || len < best.len - 1e-6 || (len < best.len + 1e-6 && off < best.off)) best = { len, off, n: l.n }; }
  if (!best) return null;
  const foot = footOn(ORIGIN, best.n);
  let T = mcross(foot, best.n);
  if (T[0] > 1e-9 || (Math.abs(T[0]) <= 1e-9 && T[1] < 0)) T = [-T[0], -T[1], -T[2]];
  const F = frameAt(foot, T);
  return { F, Fi: inv(F), len: best.len };
}
/** The page goes on standing on a pair of pants near the middle (page.js, standing). */
/**
 * One picture, told by two ways round the tiling, agrees with itself as far as the tiling's own numbers do: 4e-10 at
 * worst on these surfaces as they open (433333). What is asked of the laps is a hundred times coarser than that, and
 * ten thousand times finer than what a slide left to itself is off by.
 */
const SAME = 1e-7;
const stand = (m) => { if (m.st.elementary) return; const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre); if (!(c[2] < Math.cosh(2.2))) settle(m); };
/**
 * The slide as the page makes it: a frame's step at a time (0.45 a second at 60 frames a second), standing anew on
 * the way; and, with `laps`, told again by the numbers it set out with after each whole length (page.js, relap).
 * -> how many times it was stood anew that way.
 */
function slide(m, line, total, laps, by = 0.0075) {
  const view0 = m.st.view.slice(), root0 = m.st.root;
  let done = 0, at = 0, next = line.len, stood = 0;
  while (done < total - 1e-12) {
    const step = Math.min(by, total - done);
    shift(m, mul(line.F, mul(tx(step), line.Fi))); stand(m);
    done += step; at += step;
    if (laps && at >= next) {
      const l = lapOf(at, line.len);
      if (restand(m, tidy(mul(mul(line.F, mul(tx(l.into), line.Fi)), view0)), root0)) { at = l.into; next = line.len; stood += l.laps; } else next = (l.laps + 1) * line.len;
    }
  }
  return stood;
}

test('lapOf: whole lengths gone, and how far into the next', () => {
  assert.deepEqual(lapOf(0, 2), { laps: 0, into: 0 });
  assert.deepEqual(lapOf(4, 2), { laps: 2, into: 0 });
  const l = lapOf(5.25, 2);
  assert.equal(l.laps, 2); assert.ok(Math.abs(l.into - 1.25) < 1e-12);
  for (const [at, len] of [[1e-9, 1.9248], [1.9248, 1.9248], [137.4, 2.6339], [1e6 + 0.3, 0.984]]) { const q = lapOf(at, len); assert.ok(q.into >= 0 && q.into < len && Math.abs(q.laps * len + q.into - at) < 1e-9 * Math.max(1, at), `${at} of ${len}: ${q.laps} and ${q.into}`); }
  assert.deepEqual(lapOf(3, 0), { laps: 0, into: 3 }, 'a line with no length has no laps');
});

test('a slide made of steps leaves its line after a minute or so; told again by the numbers it set out with after each length, it does not', () => {
  // (140 units: what five minutes take at the page's 0.45 a second)
  const far = 140;
  for (const t of ['3333', '23∞', '∞∞∞', '433333', 'o33', '237', '22f', 'oo', '33*23', '23x']) {
    const m0 = model(t), line = lineOf(m0);
    assert.ok(line && line.len > 0.5, `${t}: a closed line to slide along`);
    const n = Math.ceil(far / line.len), before = points(m0);
    // with the laps: after n whole lengths the picture is the one it began as, and it was stood anew every length
    const a = model(t), stood = slide(a, line, n * line.len, true);
    settle(a);
    const got = apart(before, points(a));
    assert.ok(stood >= n - 1, `${t}: stood anew ${stood} times in ${n} lengths`);
    assert.ok(got.worst < SAME && got.n > 0, `${t}: after ${n} lengths (${(n * line.len).toFixed(1)}) the picture is ${got.worst} off, over ${got.n} points`);
    // and part-way into a length, far on: the picture is the one a single slide of that part gives
    const b = model(t), part = 0.37 * line.len, c = model(t);
    slide(b, line, (n - 1) * line.len + part, true); settle(b);
    shift(c, mul(line.F, mul(tx(part), line.Fi))); settle(c);
    const mid = apart(points(c), points(b));
    assert.ok(mid.worst < SAME && mid.n > 0, `${t}: ${part.toFixed(2)} into a length, ${n - 1} lengths on, the picture is ${mid.worst} off`);
    assert.ok(apart(before, points(c)).worst > 1e-3, `${t}: that part of a length is another picture (the test can tell)`);
  }
});

test('the reason: without the laps the same slide is off its line after 140 units', () => {
  let lost = 0;
  for (const t of ['3333', '23∞', '433333']) {
    const m0 = model(t), line = lineOf(m0), n = Math.ceil(140 / line.len), before = points(m0);
    const a = model(t);
    slide(a, line, n * line.len, false); settle(a);
    const got = apart(before, points(a));
    if (!(got.worst < 1e-6) || !got.n) lost++;
  }
  assert.equal(lost, 3, 'each of the three had left its line');
});

test('restand: the same picture told from the numbers it set out with, and nothing else', () => {
  for (const t of ['3333', '23∞', 'o33', '22f', '33*23', '23x', 'oo']) {
    const m = model(t), line = lineOf(m), view0 = m.st.view.slice(), root0 = m.st.root, before = points(m);
    // one length on, in steps, standing anew on the way
    slide(m, line, line.len, false);
    const cam = m.geo.cam ? m.geo.cam.slice() : null, here = points(m);
    assert.equal(restand(m, view0, root0), true, `${t}: after one length the picture is the one it set out as`);
    assert.deepEqual(Array.from(m.st.view), view0, `${t}: its view is the one it set out with`);
    assert.equal(m.st.root, root0, `${t}: and its pair of pants`);
    assert.deepEqual(m.geo.cam ? Array.from(m.geo.cam) : null, cam, `${t}: what goes by the picture is left as it was`);
    assert.deepEqual(Array.from(m.geo._expectedView), view0, `${t}: and is told the view is the one to go by`);
    assert.ok(apart(here, points(m)).worst < SAME && apart(before, points(m)).worst < SAME, `${t}: the picture did not move`);
    // not the same picture: part of a length on. Nothing changes.
    shift(m, mul(line.F, mul(tx(0.37 * line.len), line.Fi))); stand(m);
    const v = m.st.view.slice(), r = m.st.root, pic = points(m);
    assert.equal(restand(m, view0, root0), false, `${t}: part of a length on it is another picture`);
    assert.deepEqual(Array.from(m.st.view), v); assert.equal(m.st.root, r);
    assert.ok(apart(pic, points(m)).worst < SAME, `${t}: and is left as it stands`);
    // numbers that are no view, a pair of pants that is not there
    assert.equal(restand(m, [NaN, 0, 0, 0, 1, 0, 0, 0, 1], root0), false);
    assert.equal(restand(m, view0, 99), false);
  }
  // a tube: one tile along its line
  for (const t of ['ff', '*f', 'fx']) {
    const r = parseSignature(t);
    if (!r.orders) continue;
    const m = makeModel(r);
    if (m.kind !== 'H' || !m.st.elementary) continue;
    // (the tube's own line is the view's x-axis: slid along it by a whole length the picture is the same; with a
    // crosscap in it half a length is the picture turned over, and the whole length the picture again)
    const period = m.st.cuts[1].len, view0 = m.st.view.slice();
    const F = view0, Fi = inv(F);
    shift(m, mul(F, mul(tx(period), Fi)));
    assert.equal(restand(m, view0, m.st.root), true, `${t}: a whole length along the tube is the same picture`);
    assert.deepEqual(Array.from(m.st.view), view0);
    shift(m, mul(F, mul(tx(0.31 * period), Fi)));
    assert.equal(restand(m, view0, m.st.root), false, `${t}: a part of a length is not`);
  }
  // other geometries have nothing of the kind
  assert.equal(restand(model('2222'), [1, 0, 0, 0, 1, 0, 0, 0, 1], 0), false);
  assert.equal(restand(model('532'), [1, 0, 0, 0, 1, 0, 0, 0, 1], 0), false);
});

test('with its cuffs at their longest a surface still comes round: what its numbers are off by is within what restand allows', () => {
  // (o33 with both cuffs 7 long is the worst that was found: after one length of its line, 0.36, the tile the page
  // stands on is 3e-6 from where the first numbers put it. That is the tiling's own accuracy there, not the slide's.)
  for (const t of ['o33', '433333', 'oo']) {
    const m = model(t);
    for (const id of Object.keys(m.st.cuts)) setLen(m, id, rangeOf(m).hi);
    settle(m);
    const line = lineOf(m);
    assert.ok(line && line.len > 0.1, `${t}: a closed line`);
    const n = Math.ceil(40 / line.len), before = points(m), stood = slide(m, line, n * line.len, true);
    settle(m);
    const got = apart(before, points(m));
    assert.ok(stood >= n - 1, `${t}, cuffs ${rangeOf(m).hi} long: stood anew ${stood} times in ${n} lengths`);
    assert.ok(got.worst < 1e-4 && got.n > 0, `${t}: the picture after them is ${got.worst} off`);
  }
});

test('the half-plane\'s lead: the line comes upright through the middle, the shorter way round', () => {
  let seed = 7;
  const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let k = 0; k < 400; k++) {
    const A = (R() - 0.5) * 6, up = [Math.sin(A), Math.cos(A), 0];
    const F = mul(rot(R() * 7), mul(tx((R() - 0.5) * 5), mul(rot(R() * 7), tx((R() - 0.5) * 3))));
    const L = leadUpright(F, up);
    assert.ok(Math.abs(L.turn) <= Math.PI / 2 + 1e-12, `turned by ${L.turn}`);
    // it sets out on the line, at the foot of the middle
    const n = [F[1], F[4], F[7]], n0 = [L.F0[1], L.F0[4], L.F0[7]], foot = footOn(ORIGIN, n);
    assert.ok(Math.min(Math.hypot(n0[0] - n[0], n0[1] - n[1], n0[2] - n[2]), Math.hypot(n0[0] + n[0], n0[1] + n[1], n0[2] + n[2])) < 1e-9 * Math.cosh(4), 'F0 is on the line');
    assert.ok(dist([L.F0[2], L.F0[5], L.F0[8]], foot) < 1e-9, 'at the foot of the middle');
    assert.ok(Math.abs(Math.abs(L.h) - dist(ORIGIN, foot)) < 1e-9, 'h is how far the line is from the middle');
    // it ends at the middle, heading up
    assert.deepEqual(L.F1.map((v) => +v.toFixed(12)), frameAt(ORIGIN, up).map((v) => +v.toFixed(12)));
    assert.ok(matDiff(L.frame(0), L.F0) < 1e-12 && matDiff(L.frame(1), L.F1) === 0);
    // the steps on the way make up the whole of it, whatever the parts
    const cuts = [0, R() * 0.4, 0.4 + R() * 0.5, 1];
    let P = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (let i = 1; i < cuts.length; i++) P = mul(L.step(cuts[i - 1], cuts[i]), P);
    const whole = mul(L.F1, inv(L.F0));
    assert.ok(matDiff(P, whole) < 1e-9 * Math.max(1, Math.abs(whole[8])), `the steps: ${matDiff(P, whole)}`);
    assert.ok(matDiff(L.at(0.6), mul(L.frame(0.6), inv(L.F0))) < 1e-12);
    assert.ok(L.ms > 0 && L.ms <= 1500, `it takes ${L.ms} ms`);
  }
  // a line that is upright through the middle already: nothing to do
  for (const A of [0, 0.7, -2.1]) {
    const up = [Math.sin(A), Math.cos(A), 0], L = leadUpright(mul(frameAt(ORIGIN, up), tx(0.8)), up);
    assert.equal(L.ms, 0); assert.ok(Math.abs(L.h) < 1e-12 && Math.abs(L.turn) < 1e-12);
    const back = leadUpright(mul(frameAt(ORIGIN, [-up[0], -up[1], 0]), tx(0.8)), up);
    assert.equal(back.ms, 0, 'nor is one that heads straight down: it is the same line');
  }
});

test('in the half-plane the slide along the upright line through the middle is a zoom about the point of the rim under it', () => {
  for (const A of [0, 0.4, -1.3, 2.9]) {
    const up = [Math.sin(A), Math.cos(A), 0], F1 = frameAt(ORIGIN, up), G = chartGeom('uhp', 900, 700, A);
    for (const by of [0.0075, 0.3, 1.9248]) {
      const S = mul(F1, mul(tx(by), inv(F1)));
      assert.ok(matDiff(S, mul(rot(-A), mul(ty(by), rot(A)))) < 1e-12, 'the chart\'s own dilation (chart.js, uhpBorelMotion)');
      for (const p of [ORIGIN, apply(mul(rot(1.1), tx(0.8)), ORIGIN), apply(mul(rot(-2.3), tx(1.7)), ORIGIN), apply(mul(rot(4), tx(2.6)), ORIGIN)]) {
        const a = toUhp(G, p), b = toUhp(G, apply(S, p)), k = Math.exp(by);
        // (every point goes straight away from the point (0, 0) of the rim, e^by times as far: the picture grows, the eye goes down)
        assert.ok(Math.abs(b[0] - k * a[0]) < 1e-9 * Math.max(1, Math.abs(b[0])) && Math.abs(b[1] - k * a[1]) < 1e-9 * Math.max(1, b[1]), `A=${A}, by=${by}: (${a}) to (${b})`);
      }
    }
  }
});

test('the half-plane\'s play on real surfaces: after the lead the closed line is upright through the middle, and a length of zoom on the picture is the one it was', () => {
  for (const t of ['23∞', '2∞∞', '3333', 'o33', '237', '33∞']) {
    const m = model(t), A = defaultUhpAngle(m), up = [Math.sin(A), Math.cos(A), 0], line = lineOf(m);
    assert.ok(line && line.len > 0.5, `${t}: a closed line`);
    const L = leadUpright(line.F, up);
    // the lead, as the page makes it: eased, a frame at a time
    if (L.ms > 0) { const N = Math.max(2, Math.round(L.ms / 16.7)); let e0 = 0; for (let k = 1; k <= N; k++) { const u = k / N, e = k === N ? 1 : u * u * (3 - 2 * u); shift(m, L.step(e0, e)); stand(m); e0 = e; } }
    // now a line of the shortest class runs through the middle, upright
    const after = lineOf(m), n = [after.F[1], after.F[4], after.F[7]], head = [after.F[0], after.F[3], after.F[6]];
    assert.ok(Math.abs(after.len - line.len) < 1e-6 && Math.abs(n[2]) < 1e-9, `${t}: the line is ${Math.asinh(Math.abs(n[2]))} from the middle`);
    assert.ok(Math.abs(Math.abs(head[0] * up[0] + head[1] * up[1]) - 1) < 1e-9, `${t}: and heads ${head} where up is ${up}`);
    // the zoom: one length along F1, and the picture is the one the lead ended on
    const zoom = { F: L.F1, Fi: inv(L.F1), len: line.len }, before = points(m), view1 = m.st.view.slice(), root1 = m.st.root;
    slide(m, zoom, line.len, false);
    assert.equal(restand(m, view1, root1), true, `${t}: after a length of zoom the picture is the one it was`);
    assert.ok(apart(before, points(m)).worst < SAME);
    // and five minutes of it
    const far = model(t);
    if (L.ms > 0) shift(far, mul(L.F1, inv(L.F0)));
    settle(far);
    const start = points(far), laps = Math.ceil(140 / line.len), stood = slide(far, zoom, laps * line.len, true);
    settle(far);
    const got = apart(start, points(far));
    assert.ok(stood >= laps - 1 && got.worst < SAME && got.n > 0, `${t}: after ${laps} lengths of zoom the picture is ${got.worst} off (stood anew ${stood} times)`);
  }
});
