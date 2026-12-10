// The first leg of the tube, the band, the ball with a handle and the pouch (his words of Thu 10 Dec 2026: "Some of
// the wallpaper groups: the transition is a little clunky. Make the transition better."): each sheet starts on the
// page's own figure, point for point, and travels to The Folding's surface. src/unfold-lead.js makes the plans.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUnfold, mapUnfold, placeOnFigure, mapLead, leadLook, leadSecondsOf, LEAD_SECONDS } from '../src/unfold.js';
import { neckProfile, ballReach, leadPlan, MOBIUS_TILT, MOBIUS_FLARE } from '../src/unfold-lead.js';
import { makeModel, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build, pose } from '../src/figure.js';

const KIND = { '**': 'tube', '*x': 'band', o: 'handle', '22*': 'pouch' };
const cache = new Map();
/** A flat surface's scene, the page's figure of it and its place on that figure. */
const of = (id) => {
  if (!cache.has(id)) {
    const m = makeModel(id), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    const fig = { pose: pose(build(view), view), feats: featuresOf(m) }, S = buildUnfold(id);
    cache.set(id, { S, fig, pl: placeOnFigure(S, fig) });
  }
  return cache.get(id);
};
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Every point of a set at its start, in the world. */
const startsOf = (pl, set) => { const out = []; for (let k = 0; k < set.from.length; k += 3) out.push(pl.toWorld([set.from[k], set.from[k + 1], set.from[k + 2]])); return out; };
/**
 * A handle's tube as gl3.js draws it: rings of radius rho about the line's points, each across the line's direction
 * there (out of the port at the first point, into the other port at the last, along its neighbours between; between
 * two points both are mixed). -> (p) => how far p is from the nearest ring: off its plane and off its radius.
 */
const tubeOf = (tb, K = 48) => {
  const P = tb.path, n = P.length, T = P.map((q, i) => (i === 0 ? unit(tb.a.dir) : i === n - 1 ? unit(tb.b.dir.map((x) => -x)) : unit(sub(P[i + 1], P[i - 1])))), rings = [];
  for (let i = 1; i < n; i++) for (let k = 0; k <= K; k++) { const u = k / K; rings.push({ c: [0, 1, 2].map((j) => P[i - 1][j] + (P[i][j] - P[i - 1][j]) * u), t: unit([0, 1, 2].map((j) => T[i - 1][j] + (T[i][j] - T[i - 1][j]) * u)) }); }
  return (p) => { let best = Infinity; for (const r of rings) { const d = sub(p, r.c); best = Math.min(best, Math.hypot(dot(d, r.t), Math.hypot(d[0], d[1], d[2]) - tb.rho)); } return best; };
};
/** The total turn of a band's width about its middle line, in whole turns: mid(k), edge(k) for k = 0..N round once. */
const twistOf = (mid, edge, N) => {
  let tw = 0;
  for (let k = 0; k < N; k++) {
    const c0 = mid(k), c1 = mid(k + 1), T = unit(sub(c1, c0)), w0 = sub(edge(k), c0), w1 = sub(edge(k + 1), c1);
    const p0 = unit(sub(w0, T.map((x) => x * dot(w0, T)))), p1 = unit(sub(w1, T.map((x) => x * dot(w1, T))));
    tw += Math.atan2(dot(cross(p0, p1), T), dot(p0, p1));
  }
  return tw / (2 * Math.PI);
};

test('a neck\'s profile: the ball\'s radius at its foot, the rim at its rim, and no step between', () => {
  for (const id of ['o', '22*']) {
    const ball = of(id).fig.pose.pieces[0];
    for (const e of ball.ends.filter((x) => x.kind !== 'spike')) {
      const pr = neckProfile(ball.R, e);
      assert.ok(Math.abs(pr.foot - e.thB) < 1e-12 && Math.abs(pr.rim - Math.atan2(e.rimR, e.rimH)) < 1e-9, `${id}: its foot and its rim`);
      assert.ok(Math.abs(pr.at(pr.foot) - ball.R) < 1e-9 && Math.abs(pr.at(pr.foot + 0.2) - ball.R) < 1e-12, `${id}: the ball's own radius from the foot on`);
      assert.ok(Math.abs(pr.at(pr.rim) - Math.hypot(e.rimH, e.rimR)) < 1e-9 && Math.abs(pr.at(0) - Math.hypot(e.rimH, e.rimR)) < 1e-9, `${id}: the rim's distance at the rim`);
      // (the rim itself: the page's own centre of it, and a point of it)
      assert.ok(dist3(e.rimC, [ball.c[0] + e.rimH * e.dir[0], ball.c[1] + e.rimH * e.dir[1], ball.c[2] + e.rimH * e.dir[2]]) < 1e-9, `${id}: the page's rim`);
      let worst = 0, last = pr.at(pr.foot);
      for (let i = 1; i <= 400; i++) { const g = pr.foot + (pr.rim - pr.foot) * (i / 400), r = pr.at(g); worst = Math.max(worst, Math.abs(r - last)); last = r; assert.ok(r >= ball.R - 1e-9, `${id}: a neck stands out of the ball`); }
      assert.ok(worst < 0.01 * ball.R, `${id}: no step along the neck (${worst})`);
    }
    const reach = ballReach(ball);
    assert.equal(typeof reach, 'function', id);
    for (const e of ball.ends.filter((x) => x.kind === 'spike')) assert.ok(dist3(e.tip, [ball.c[0] + reach(e.dir) * e.dir[0], ball.c[1] + reach(e.dir) * e.dir[1], ball.c[2] + reach(e.dir) * e.dir[2]]) < 1e-9, `${id}: a spike's tip`);
    assert.ok(Math.abs(reach([0, 1, 0]) - ball.R) < 1e-12, `${id}: the bare ball toward the eye`);
  }
  // (a ball with an end the motion does not know: none)
  assert.equal(ballReach(of('22x').fig.pose.pieces[0]), null, 'a cross-cap');
});

test('the four surfaces that rolled in by a fade now move: tube, band, handle, pouch; the two that pass through themselves still fade', () => {
  for (const [id, kind] of Object.entries(KIND)) {
    const { S, pl } = of(id);
    assert.equal(pl.kind, kind, id);
    assert.equal(leadSecondsOf(pl), LEAD_SECONDS, `${id}: a motion's time`);
    assert.ok(pl.sets && pl.sets[0].arr === S.pos && pl.sets.every((s) => s.from.length === s.to.length && s.from.every(Number.isFinite)), `${id}: every point has a start`);
    assert.equal(leadLook(pl, 0).shape, 0, id); assert.equal(leadLook(pl, 1).shape, 1, id);
  }
  for (const id of ['xx', '22x']) assert.equal(of(id).pl.kind, 'fade', id);
  // (no plan for a figure that is not the one a plan knows)
  assert.equal(leadPlan(of('**').S, of('*x').fig.pose, []), null, 'a tube\'s sheet and a band');
  assert.equal(leadPlan(of('o').S, of('**').fig.pose, []), null, 'a torus\'s sheet and a tube');
  assert.equal(leadPlan(of('2222').S, of('2222').fig.pose, of('2222').fig.feats), null, 'a pillow has its own motion');
  assert.equal(leadPlan(null, null, []), null);
});

test('** : the sheet starts on the page\'s tube, rim on rim, and only its proportions change', () => {
  const { S, fig, pl } = of('**'), p = fig.pose.pieces[0], tb = p.tube;
  assert.equal(pl.turn, Math.PI / 2, 'The Folding\'s tube stands upright');
  for (const w of startsOf(pl, pl.sets[0])) {
    assert.ok(Math.abs(Math.hypot(w[0] - p.c[0], w[1] - p.c[1]) - tb.waistR) < 1e-5 && Math.abs(w[2] - p.c[2]) <= tb.halfH + 1e-5, 'on the page\'s tube');
  }
  // the mirrors start on the two rims, one each
  const rims = new Set();
  S.edges.forEach((e, i) => {
    if (!e.mirror) return;
    const z = startsOf(pl, pl.sets[1 + i]).map((w) => (w[2] - p.c[2]) / tb.halfH);
    assert.ok(z.every((v) => Math.abs(Math.abs(v) - 1) < 1e-5 && Math.sign(v) === Math.sign(z[0])), 'a mirror starts on a rim');
    rims.add(Math.sign(z[0]));
  });
  assert.equal(rims.size, 2, 'both rims');
  // each point keeps its direction from the axis: it moves straight in and along
  const set = pl.sets[0];
  let worst = 0;
  for (let k = 0; k < set.from.length; k += 3) {
    const a = pl.toWorld([set.from[k], set.from[k + 1], set.from[k + 2]]), b = pl.toWorld([set.to[k], set.to[k + 1], set.to[k + 2]]);
    worst = Math.max(worst, Math.abs(Math.atan2(a[1] - p.c[1], a[0] - p.c[0]) - Math.atan2(b[1] - p.c[1], b[0] - p.c[0])));
  }
  assert.ok(worst < 1e-5 || Math.abs(worst - 2 * Math.PI) < 1e-5, `nothing turns about the axis (${worst})`);
});

test('*x : The Folding\'s band is asked for the page\'s twist, and the sheet starts on the page\'s band', () => {
  const { S, fig, pl } = of('*x'), p = fig.pose.pieces[0], tb = p.tube, P = S.fold.params;
  assert.equal(P.twist, -1, 'the other twist');
  // the two bands are twisted one way in the world: the page's, and The Folding's as it stands on the page
  const ct = Math.cos(MOBIUS_TILT), st = Math.sin(MOBIUS_TILT), N = 360;
  const page = (u, s) => { const w = s * tb.halfH, rad = tb.waistR + w * Math.cos(u / 2), lx = rad * Math.cos(u), ly = rad * Math.sin(u), lz = w * Math.sin(u / 2); return [p.c[0] + lx, p.c[1] + ly * ct - lz * st, p.c[2] + ly * st + lz * ct]; };
  const F = S.fold.at(1), o = [0, 0, 0];
  const fold = (e, c) => { F(P.axis * P.across[0] + e * P.along[0] + c * P.across[0], P.axis * P.across[1] + e * P.along[1] + c * P.across[1], 0, o); return pl.toWorld([o[0], o[1], o[2]]); };
  const twPage = twistOf((k) => page((2 * Math.PI * k) / N, 0), (k) => page((2 * Math.PI * k) / N, 0.5), N);
  const twFold = twistOf((k) => fold((P.glide * k) / N, 0), (k) => fold((P.glide * k) / N, 0.3 * P.halfWidth), N);
  assert.ok(Math.abs(twPage + 0.5) < 1e-6 && Math.abs(twFold + 0.5) < 1e-6, `both a half turn one way (${twPage}, ${twFold})`);
  assert.ok(Math.abs(pl.turn - Math.PI / 2) < 1e-12, 'it lies flat where the page\'s band lies flat');
  // every start is a point of the page's band: untipped, its offset from the ring's circle is along the band's width there
  const flare = tb.flare && tb.flare[0] ? 1 + MOBIUS_FLARE : 1;
  for (const w of startsOf(pl, pl.sets[0])) {
    const lx = w[0] - p.c[0], y = w[1] - p.c[1], z = w[2] - p.c[2], ly = y * ct + z * st, lz = -y * st + z * ct;
    const u = Math.atan2(ly, lx), a = Math.hypot(lx, ly) - tb.waistR, wide = a * Math.cos(u / 2) + lz * Math.sin(u / 2), off = -a * Math.sin(u / 2) + lz * Math.cos(u / 2);
    assert.ok(Math.abs(off) < 1e-5 && Math.abs(wide) <= tb.halfH * flare + 1e-5, `on the page's band (${off}, ${wide})`);
  }
  // the mirror starts on the band's one edge
  S.edges.forEach((e, i) => {
    if (!e.mirror) return;
    for (const w of startsOf(pl, pl.sets[1 + i])) {
      const lx = w[0] - p.c[0], y = w[1] - p.c[1], z = w[2] - p.c[2], ly = y * ct + z * st, lz = -y * st + z * ct, u = Math.atan2(ly, lx);
      assert.ok(Math.abs(Math.abs((Math.hypot(lx, ly) - tb.waistR) * Math.cos(u / 2) + lz * Math.sin(u / 2)) - tb.halfH * flare) < 1e-4, 'the mirror on the edge');
    }
  });
  // and the way is short: the band tips toward the eye and changes its proportions
  const set = pl.sets[0];
  let sum = 0;
  for (let k = 0; k < set.from.length; k += 3) sum += dist3(pl.toWorld([set.from[k], set.from[k + 1], set.from[k + 2]]), pl.toWorld([set.to[k], set.to[k + 1], set.to[k + 2]]));
  assert.ok(sum / S.n < 0.3 * fig.pose.radius, `a short way (${sum / S.n})`);
});

test('o : the sheet starts on the ball and its handle, and the seam round the tube opens on the handle\'s waist', () => {
  const { S, fig, pl } = of('o'), ball = fig.pose.pieces[0], tb = fig.pose.tubes[0], reach = ballReach(ball), offTube = tubeOf(tb);
  let onHandle = 0, onBall = 0, worst = 0;
  for (const w of startsOf(pl, pl.sets[0])) {
    const d = unit(sub(w, ball.c)), eb = Math.abs(dist3(w, ball.c) - reach(d)), eh = eb < 1e-6 ? Infinity : offTube(w);
    if (eh < eb) onHandle++; else onBall++;
    worst = Math.max(worst, Math.min(eb, eh));
  }
  assert.ok(worst < 4e-3 * ball.R, `every start on the ball, a neck or the handle as the page draws it (${worst})`);
  assert.ok(onHandle > 0.15 * S.n && onBall > 0.3 * S.n, `both have their share of the sheet (${onHandle}, ${onBall})`);
  // the seam round the tube: all of it round the handle's waist
  const waist = tb.path[tb.path.length >> 1];
  let got = 0;
  S.edges.forEach((e, i) => {
    const ws = startsOf(pl, pl.sets[1 + i]), far = Math.max(...ws.map((w) => dist3(w, waist)));
    if (far < 1.02 * tb.rho) got++;
  });
  assert.ok(got >= 1, 'a seam starts round the waist');
  assert.ok(Math.abs(pl.turn + Math.PI / 2) < 1e-5, `The Folding's ring stands a quarter turn round (${pl.turn})`);
});

test('22* : the sheet starts on the ball: its cone points on the spikes, its mirror on the neck\'s rim, a leaf on each half', () => {
  const { S, fig, pl } = of('22*'), ball = fig.pose.pieces[0], reach = ballReach(ball), neck = ball.ends.find((e) => e.kind !== 'spike');
  for (const w of startsOf(pl, pl.sets[0])) {
    const d = unit(sub(w, ball.c));
    assert.ok(Math.abs(dist3(w, ball.c) - reach(d)) < 1e-4 * ball.R, 'on the ball, a spike or the neck');
  }
  // each cone point on the tip of the spike of its own feature
  mapLead(S, pl, 0);
  const taken = new Set();
  for (const c of S.cones) {
    const e = ball.ends.find((x) => x.kind === 'spike' && x.f === pl.match.get(c.cls));
    assert.ok(e && dist3(pl.toWorld(c.p), e.tip) < 1e-4 * ball.R, 'a cone point starts on the tip of its spike');
    taken.add(e.f);
  }
  assert.equal(taken.size, 2, 'one spike each');
  // the mirror: on the neck's rim, the circle of radius rimR about rimC across the neck's axis
  S.edges.forEach((e, i) => {
    if (!e.mirror) return;
    for (const w of startsOf(pl, pl.sets[1 + i])) {
      const r = sub(w, neck.rimC);
      assert.ok(Math.abs(Math.hypot(r[0], r[1], r[2]) - neck.rimR) < 1e-4 && Math.abs(dot(r, neck.dir)) < 1e-4, 'the mirror on the rim');
    }
  });
  // the leaf toward the eye starts on the half toward the eye (the world's +y), the other on the other
  const set = pl.sets[0];
  for (let v = 0; v < S.n; v++) {
    const z = set.to[3 * v + 2], y = pl.toWorld([set.from[3 * v], set.from[3 * v + 1], set.from[3 * v + 2]])[1] - ball.c[1];
    if (Math.abs(z) > 1e-3) assert.ok(z * y >= -1e-6, 'a leaf keeps its side');
  }
  // the turn: the one that brings the two cone points and the mouth nearest the spikes and the rim
  const marks = [];
  const seen = new Set();
  mapUnfold(S, 1);
  for (const c of S.cones) { if (seen.has(c.cls)) continue; seen.add(c.cls); marks.push({ a: c.p.slice(), b: ball.ends.find((x) => x.kind === 'spike' && x.f === pl.match.get(c.cls)).tip }); }
  const mir = S.edges.find((e) => e.mirror), mid = [0, 0, 0];
  for (let k = 0; k < mir.out.length; k += 3) { mid[0] += mir.out[k] / (mir.out.length / 3); mid[1] += mir.out[k + 1] / (mir.out.length / 3); }
  marks.push({ a: mid, b: neck.rimC });
  const off = (turn) => {
    let sum = 0;
    for (const m of marks) {
      const w = pl.toWorld([m.a[0], m.a[1], 0]), u = -(w[0] - pl.cw[0]), v = w[2] - pl.cw[2], k = Math.cos(turn), q = Math.sin(turn);
      sum += (-(m.b[0] - pl.cw[0]) - (u * k - v * q)) ** 2 + (m.b[2] - pl.cw[2] - (u * q + v * k)) ** 2;
    }
    return sum;
  };
  for (const d of [-0.3, -0.05, 0.05, 0.3, Math.PI]) assert.ok(off(0) <= off(d) + 1e-6, `no other turn brings its marks nearer (${d})`);
});

test('on the way no part of a sheet turns over, and the way is shorter than the figure is wide', () => {
  for (const id of Object.keys(KIND)) {
    const { S, fig, pl } = of(id), tri = S.M.tri, nT = tri.length / 3;
    const normals = (w) => {
      mapLead(S, pl, w);
      const out = new Float64Array(3 * nT);
      for (let t = 0; t < nT; t++) {
        const a = 3 * tri[3 * t], b = 3 * tri[3 * t + 1], c = 3 * tri[3 * t + 2], P = S.pos;
        const n = cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]);
        out[3 * t] = n[0]; out[3 * t + 1] = n[1]; out[3 * t + 2] = n[2];
      }
      return out;
    };
    // (the shape goes from 0 to 1 over w in [0.22, 1]: eleven steps of it)
    let last = normals(0), over = 0;
    for (let i = 1; i <= 11; i++) {
      const now = normals(0.22 + (0.78 * i) / 11);
      for (let t = 0; t < nT; t++) if (last[3 * t] * now[3 * t] + last[3 * t + 1] * now[3 * t + 1] + last[3 * t + 2] * now[3 * t + 2] < 0) over++;
      last = now;
    }
    assert.ok(over <= 0.004 * nT * 11, `${id}: ${over} of ${nT} triangles turned over between two steps`);
    const set = pl.sets[0];
    let worst = 0, sum = 0;
    for (let k = 0; k < set.from.length; k += 3) { const d = dist3(pl.toWorld([set.from[k], set.from[k + 1], set.from[k + 2]]), pl.toWorld([set.to[k], set.to[k + 1], set.to[k + 2]])); worst = Math.max(worst, d); sum += d; }
    assert.ok(worst < 0.8 * fig.pose.radius && sum / S.n < 0.36 * fig.pose.radius, `${id}: the longest way ${worst}, the mean ${sum / S.n}, the figure's radius ${fig.pose.radius}`);
    mapLead(S, pl, 1);
    const end = Float32Array.from(S.pos);
    mapUnfold(S, 1);
    let off = 0;
    for (let i = 0; i < end.length; i++) off = Math.max(off, Math.abs(end[i] - S.pos[i]));
    assert.ok(off < 1e-6, `${id}: the leg ends in the folded surface (${off})`);
  }
});
