import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARTS,
  CHART_NAMES,
  ZOOM_MIN,
  ZOOM_MAX,
  UHP_ZOOM_MIN,
  chartZoomMin,
  clampZoom,
  chartOf,
  uhpTranslate,
  uhpBorelStep,
  uhpBorelMotion,
  defaultUhpAngle,
  chartGeom,
  project,
  projectInto,
  scaleMax,
  scaleAt,
  toUhp,
  unproject,
  projectIdeal,
  markAngleChart,
  viewRadius,
  sightOf,
} from '../src/chart.js';
import {
  I3,
  ORIGIN,
  mul,
  apply,
  det,
  mdot,
  matDiff,
  rot,
  tx,
  fromDisc,
  pointOn,
  frameToward,
} from '../src/hyp.js';
import { makeModel, parseSignature } from '../src/model.js';
import { scene } from '../src/pattern.js';

function checkSO21(S, label = '') {
  assert.ok(Math.abs(det(S) - 1) < 1e-11, `${label} det=${det(S)}`);
  // Check S^T J S = J where J = diag(1, 1, -1)
  const J = [1, 1, -1];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += S[3 * k + i] * J[k] * S[3 * k + j];
      const want = i === j ? J[i] : 0;
      assert.ok(Math.abs(s - want) < 1e-11, `${label} (S^T J S)[${i},${j}]=${s} != ${want}`);
    }
  }
}

test('CHARTS, CHART_NAMES, and chartOf parse hash/query parameters with disc default', () => {
  assert.deepEqual(CHARTS, ['disc', 'uhp', 'klein']);
  assert.equal(CHART_NAMES.disc, 'Poincaré disc');
  assert.equal(CHART_NAMES.uhp, 'Upper half-plane');
  assert.equal(CHART_NAMES.klein, 'Klein disc');

  assert.equal(chartOf('#k=3333&chart=uhp'), 'uhp');
  assert.equal(chartOf('#chart=klein'), 'klein');
  assert.equal(chartOf('?chart=uhp#k=23i'), 'uhp');
  assert.equal(chartOf('?k=3333&chart=klein'), 'klein');
  assert.equal(chartOf('#k=3333&chart=disc'), 'disc');
  assert.equal(chartOf('#k=3333'), 'disc');
  assert.equal(chartOf('#chart=bogus'), 'disc');
  assert.equal(chartOf(''), 'disc');
  assert.equal(chartOf(null), 'disc');
});

test('project / unproject round-trips across all 3 charts and multiple uhpAngle values', () => {
  const angles = [0, 0.37, -1.25, Math.PI / 2, Math.PI];
  const pts = [
    ORIGIN,
    fromDisc(0.3, -0.25),
    fromDisc(-0.6, 0.4),
    fromDisc(0.15, 0.72),
    fromDisc(-0.45, -0.55),
  ];

  for (const chart of CHARTS) {
    const usedAngles = chart === 'uhp' ? angles : [0];
    for (const ang of usedAngles) {
      const G = chartGeom(chart, 1000, 800, ang);
      assert.equal(scaleAt(G, ORIGIN), project(G, ORIGIN)[2]);
      for (const p of pts) {
        const [sx, sy, k] = project(G, p);
        assert.ok(Number.isFinite(sx) && Number.isFinite(sy) && k > 0);
        assert.equal(scaleAt(G, p), k);
        assert.ok(scaleMax(G, p) >= k - 1e-12);
        const back = unproject(G, sx, sy);
        assert.ok(back !== null, `${chart} ang=${ang} unproject returned null`);
        const err = Math.hypot(back.p[0] - p[0], back.p[1] - p[1], back.p[2] - p[2]);
        assert.ok(err < 1e-11, `${chart} ang=${ang} round-trip err=${err}`);
      }
    }
  }

  // Boundary/outside rejections
  const Gd = chartGeom('disc', 800, 800, 0);
  assert.equal(unproject(Gd, Gd.cx + Gd.Rpx * 1.01, Gd.cy), null);
  const Gk = chartGeom('klein', 800, 800, 0);
  assert.equal(unproject(Gk, Gk.cx + Gk.Rpx * 0.99995, Gk.cy), null);
  const Gu = chartGeom('uhp', 800, 800, 0);
  assert.equal(unproject(Gu, Gu.cx, Gu.y0 - 0.002 * Gu.S), null);
});

test('uhpTranslate and uhpBorelStep are exact SO+(2,1) matrices, preserve infinity, and compose round loops', () => {
  for (const beta of [0, 0.5, -1.75, 3.2]) {
    const T = uhpTranslate(beta);
    checkSO21(T, `uhpTranslate(${beta})`);
    const infImg = apply(T, [0, 1, 1]);
    assert.ok(Math.hypot(infImg[0], infImg[1] - 1, infImg[2] - 1) < 1e-12, 'fixes (0,1,1)');
    const G0 = chartGeom('uhp', 800, 800, 0);
    const pt = unproject(G0, G0.cx + 0.4 * G0.S, G0.y0 - 1.3 * G0.S).p;
    const uv = toUhp(G0, apply(T, pt));
    assert.ok(Math.hypot(uv[0] - (0.4 + beta), uv[1] - 1.3) < 1e-11);
  }

  assert.equal(uhpBorelStep(0, [0, 0], [1, 1]), null);
  assert.equal(uhpBorelStep(0, [0, -0.1], [1, 1]), null);
  assert.equal(uhpBorelStep(0, [0, 1], [1, NaN]), null);

  for (const theta of [0, 0.41, -1.8, 2.5]) {
    const G = chartGeom('uhp', 1000, 800, theta);
    const poly = [
      [-0.7, 0.6],
      [0.9, 1.8],
      [1.4, 0.45],
      [-0.2, 2.3],
    ];
    let prod = I3.slice();
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const step = uhpBorelStep(theta, a, b);
      assert.ok(step);
      checkSO21(step.S, `uhpBorelStep(${theta})`);
      // Check infinity fixed: R_{-theta}(0, 1, 1) = (sin theta, cos theta, 1)
      const infVec = [Math.sin(theta), Math.cos(theta), 1];
      const infAfter = apply(step.S, infVec);
      // Since ty(ln lam) scales (0,1,1) by lam, infAfter = lam * infVec
      const lam = Math.exp(step.logLam);
      assert.ok(
        Math.hypot(infAfter[0] - lam * infVec[0], infAfter[1] - lam * infVec[1], infAfter[2] - lam * infVec[2]) < 1e-11,
      );
      // Check carries fromUV -> toUV
      const pFrom = unproject(G, G.cx + a[0] * G.S, G.y0 - a[1] * G.S).p;
      const uvOut = toUhp(G, apply(step.S, pFrom));
      assert.ok(Math.hypot(uvOut[0] - b[0], uvOut[1] - b[1]) < 1e-11);
      prod = mul(step.S, prod);
    }
    assert.ok(matDiff(prod, I3) < 1e-11, `closed polygon prod diff=${matDiff(prod, I3)}`);
  }
});

test('uhpBorelMotion.part(t) satisfies the 1-parameter subgroup law', () => {
  for (const [theta, fromUV, toUV] of [
    [0.3, [-0.5, 0.8], [1.2, 2.1]],
    [-1.1, [0.4, 1.5], [-0.9, 1.5]], // logLam === 0 (pure translation)
    [0.7, [0.2, 1.0], [0.2 + 1e-10, 1.0 + 1e-10]], // near-zero logLam branch
  ]) {
    const m = uhpBorelMotion(theta, fromUV, toUV);
    assert.ok(m);
    assert.ok(matDiff(m.part(0), I3) < 1e-12);
    assert.ok(matDiff(m.part(1), m.S) < 1e-12);
    const half = m.part(0.5);
    assert.ok(matDiff(mul(half, half), m.S) < 1e-11);
    const p3 = m.part(0.3);
    const p7 = m.part(0.7);
    assert.ok(matDiff(mul(p3, p7), m.S) < 1e-11);
  }
});

test('Klein geodesics are collinear and UHP geodesics are orthogonal semicircles or vertical lines', () => {
  const F = frameToward(fromDisc(0.2, -0.3), fromDisc(-0.4, 0.5));
  const Gk = chartGeom('klein', 900, 900, 0);
  const ptsK = [-1.5, -0.4, 0.7, 1.9].map((s) => project(Gk, pointOn(F, s)));
  const ux = ptsK[3][0] - ptsK[0][0], uy = ptsK[3][1] - ptsK[0][1];
  const scale = Math.hypot(ux, uy);
  for (let i = 1; i <= 2; i++) {
    const vx = ptsK[i][0] - ptsK[0][0], vy = ptsK[i][1] - ptsK[0][1];
    const cross = Math.abs(ux * vy - uy * vx) / (scale * scale);
    assert.ok(cross < 1e-12, `Klein collinearity cross=${cross}`);
  }

  // UHP: non-vertical geodesic lies on a semicircle centered on v = 0
  const Gu = chartGeom('uhp', 900, 900, 0.45);
  const uvs = [-1.2, 0.0, 1.3].map((s) => toUhp(Gu, pointOn(F, s)));
  // Center (uc, 0) satisfies (u0 - uc)^2 + v0^2 = (u1 - uc)^2 + v1^2
  const [u0, v0] = uvs[0], [u1, v1] = uvs[1], [u2, v2] = uvs[2];
  const uc = (u1 * u1 + v1 * v1 - (u0 * u0 + v0 * v0)) / (2 * (u1 - u0));
  const r0 = Math.hypot(u0 - uc, v0);
  const r2 = Math.hypot(u2 - uc, v2);
  assert.ok(Math.abs(r0 - r2) < 1e-11, `UHP semicircle radii ${r0} vs ${r2}`);

  // Vertical geodesic through (0, 0, 1) in UHP with uhpAngle = 0 along y-axis has constant u = 0
  const Fvert = frameToward(ORIGIN, [0, Math.sinh(0.5), Math.cosh(0.5)]);
  const Gu0 = chartGeom('uhp', 900, 900, 0);
  for (const s of [-1.2, 0.3, 1.7]) {
    const [u] = toUhp(Gu0, pointOn(Fvert, s));
    assert.ok(Math.abs(u) < 1e-12);
  }
});

test('defaultUhpAngle puts the nearest cusp at infinity: 23∞ is the picture of the books (order-2 at v = 1, order-3 at v = √3/2), 3∞∞ takes an angle of its own, and it returns 0 on 3333/2222', () => {
  const m3333 = makeModel(parseSignature('3333'));
  const m2222 = makeModel(parseSignature('2222'));
  assert.equal(defaultUhpAngle(m3333), 0);
  assert.equal(defaultUhpAngle(m2222), 0);

  // Since Fri 4 Dec 2026 23∞ opens with its half-turn point in the middle and that point's cusp straight up
  // (tree.js, halfTurnView; his note of Thu 3 Dec 2026: "it's not really centered, so I need a nicer canonical
  // orientation"). The half-plane's top is then where that cusp already stands, so the angle is 0, and the two
  // points stand where the books draw them: i and ±½ + i√3/2. (Until then the angle was not 0, and the points
  // stood at v≈1.025 and v≈0.888.)
  const m23i = makeModel(parseSignature('23i'));
  const ang = defaultUhpAngle(m23i);
  assert.ok(Number.isFinite(ang) && Math.abs(ang) < 1e-9, `23∞: angle ${ang}`);
  // Cached call returns identical value
  assert.equal(defaultUhpAngle(m23i), ang);

  const G = chartGeom('uhp', 1000, 800, ang);
  const sc = scene(m23i, 3.5);
  const infItems = sc.ideal.filter((c) => projectIdeal(G, c.X).atInf);
  assert.ok(infItems.length >= 1, 'nearest cusp has atInf === true');

  const c2 = sc.cones.filter((c) => c.f === 0).map((c) => toUhp(G, c.p)[1]).sort((a, b) => b - a);
  const c3 = sc.cones.filter((c) => c.f === 1).map((c) => toUhp(G, c.p)[1]).sort((a, b) => b - a);
  assert.ok(Math.abs(c2[0] - 1) < 1e-9, `order-2 v=${c2[0]}`);
  assert.ok(Math.abs(c3[0] - Math.sqrt(3) / 2) < 1e-9, `order-3 v=${c3[0]}`);

  // A surface whose nearest cusp does not stand straight up is turned to put it there.
  const m3ii = makeModel(parseSignature('3ii'));
  const a3 = defaultUhpAngle(m3ii);
  assert.ok(Number.isFinite(a3) && Math.abs(a3) > 0.01, `3∞∞: angle ${a3}`);
  assert.equal(defaultUhpAngle(m3ii), a3);
  const G3 = chartGeom('uhp', 1000, 800, a3);
  assert.ok(scene(m3ii, 3.5).ideal.filter((c) => projectIdeal(G3, c.X).atInf).length >= 1, '3∞∞: nearest cusp has atInf === true');
});

test('markAngleChart matches finite-difference pushforward of tangent vectors in all 3 charts', () => {
  const eps = 1e-7;
  const frames = [
    mul(mul(rot(0.4), tx(0.9)), rot(1.1)),
    mul(mul(rot(2.2), tx(1.7)), rot(-0.6)),
    mul(mul(rot(-1.3), tx(2.1)), rot(2.9)),
  ];
  const Cs = [null, rot(0.7), rot(-1.2)];
  for (const chart of CHARTS) {
    for (const uhpAngle of chart === 'uhp' ? [0, 0.55, -1.4] : [0]) {
      const G = chartGeom(chart, 1000, 800, uhpAngle);
      for (const T of frames) {
        for (const C of Cs) {
          const TC = C ? mul(T, C) : T;
          const p = apply(TC, ORIGIN);
          const q = apply(TC, [Math.sinh(eps), 0, Math.cosh(eps)]);
          const s0 = project(G, p);
          const s1 = project(G, q);
          const want = Math.atan2(s1[1] - s0[1], s1[0] - s0[0]);
          const got = markAngleChart(chart, uhpAngle, T, C, p);
          let diff = got - want;
          diff -= 2 * Math.PI * Math.round(diff / (2 * Math.PI));
          assert.ok(Math.abs(diff) < 1e-6, `${chart} ang=${uhpAngle} diff=${diff}`);
        }
      }
    }
  }
});

test('viewRadius and sightOf return finite positive reaches across all 3 charts', () => {
  for (const chart of CHARTS) {
    const G = chartGeom(chart, 1000, 800, 0.3);
    const vr = viewRadius(G);
    const sr = sightOf(G, 0.15);
    assert.ok(Number.isFinite(vr) && vr > 2 && vr <= 6.6, `${chart} viewRadius=${vr}`);
    assert.ok(Number.isFinite(sr) && sr > 1, `${chart} sightOf=${sr}`);
  }
});

test('clampZoom, chartGeom, viewRadius, projectInto/unproject round-trip and UHP ORIGIN invariance across zoom levels', () => {
  assert.equal(ZOOM_MIN, 0.35);
  assert.equal(ZOOM_MAX, 8.0);
  assert.equal(clampZoom(0.1), ZOOM_MIN);
  assert.equal(clampZoom(20), ZOOM_MAX);
  assert.equal(clampZoom(2.5), 2.5);
  assert.equal(clampZoom(NaN), 1);
  assert.equal(clampZoom(0), 1);
  assert.equal(clampZoom(-2), 1);

  const zooms = [0.35, 1, 2, 4, 8];
  const pts = [
    ORIGIN,
    fromDisc(0.2, -0.15),
    fromDisc(-0.35, 0.25),
    fromDisc(0.1, 0.42),
  ];

  for (const chart of CHARTS) {
    const Gbase = chartGeom(chart, 1000, 800, 0.4);
    const G1 = chartGeom(chart, 1000, 800, 0.4, 1);
    assert.equal(G1.Rpx, G1.RpxBase);
    assert.equal(G1.S, G1.SBase);
    assert.equal(G1.y0, G1.y0Base);
    assert.equal(G1.zoom, 1);
    assert.equal(G1.Rpx, Gbase.Rpx);
    assert.equal(G1.S, Gbase.S);
    assert.equal(G1.y0, Gbase.y0);
    assert.equal(viewRadius(G1), viewRadius(Gbase));

    const vr1 = viewRadius(G1);
    for (const z of zooms) {
      const G = chartGeom(chart, 1000, 800, 0.4, z);
      assert.equal(G.zoom, z);
      assert.ok(Math.abs(G.Rpx - G.RpxBase * z) < 1e-12);
      assert.ok(Math.abs(G.S - G.SBase * z) < 1e-12);

      // UHP ORIGIN invariance when zoom >= 1; when zoom < 1 horizon pins at y0Base so bottom stays filled
      if (chart === 'uhp') {
        const out = [0, 0, 0];
        projectInto(G, ORIGIN, out);
        assert.equal(out[0], G.cx);
        const wantSy = z >= 1 ? (G.y0Base - G.SBase) : (G.y0Base - G.SBase * z);
        assert.ok(Math.abs(out[1] - wantSy) < 1e-12, `z=${z} sy=${out[1]} != ${wantSy}`);
        assert.ok(Math.abs(out[2] - G.SBase * z) < 1e-12, `z=${z} k=${out[2]} != ${G.SBase * z}`);
        if (z >= 2) assert.ok(G.y0 > G.H, `z=${z} y0=${G.y0} pushed below canvas H=${G.H}`);
        if (z < 1) assert.ok(G.y0 >= G.y0Base, `z=${z} y0=${G.y0} must stay pinned >= y0Base=${G.y0Base}`);
      }

      const vr = viewRadius(G);
      const maxVr = chart === 'klein' ? 5.2 : 6.6;
      assert.ok(Number.isFinite(vr) && vr >= Math.acosh(1.5) - 1e-12 && vr <= maxVr, `${chart} z=${z} viewRadius=${vr}`);
      if (z >= 4) {
        assert.ok(vr <= vr1 + 1e-9, `${chart} z=${z} viewRadius=${vr} does not exceed zoom=1 vr=${vr1}`);
      }

      const out = [0, 0, 0];
      for (const p of pts) {
        projectInto(G, p, out);
        assert.ok(Number.isFinite(out[0]) && Number.isFinite(out[1]) && out[2] > 0);
        const back = unproject(G, out[0], out[1]);
        assert.ok(back !== null, `${chart} z=${z} unproject returned null`);
        const err = Math.hypot(back.p[0] - p[0], back.p[1] - p[1], back.p[2] - p[2]);
        assert.ok(err < 1e-10, `${chart} z=${z} round-trip err=${err}`);
      }
    }
  }
});

test('his note of Mon 7 Dec 2026, 21:48: the half-plane is not zoomed out, so its rim never stands above the foot of the picture ("the bottom one third of the visualization window is just black")', () => {
  // the least zoom of each chart: the two discs go out to the least there is, the half-plane not at all
  assert.equal(UHP_ZOOM_MIN, 1);
  assert.equal(chartZoomMin('uhp'), 1);
  assert.equal(chartZoomMin(1), 1);
  assert.equal(chartZoomMin('disc'), ZOOM_MIN);
  assert.equal(chartZoomMin('klein'), ZOOM_MIN);
  assert.equal(chartZoomMin(0), ZOOM_MIN);
  assert.equal(chartZoomMin(2), ZOOM_MIN);
  assert.equal(chartZoomMin(undefined), ZOOM_MIN);
  for (const chart of CHARTS) assert.ok(chartZoomMin(chart) >= ZOOM_MIN && chartZoomMin(chart) <= 1, chart);

  // on every shape of picture: from its least zoom on, the half-plane's rim stands at the foot of the picture or
  // under it, and the foot is the strip the rim's line stands in (10 to 14 px)
  const shapes = [[798, 752], [1728, 929], [1000, 800], [600, 600], [390, 520], [390, 844], [1194, 834], [320, 200]];
  for (const [W, H] of shapes) {
    for (const z of [chartZoomMin('uhp'), 1.0001, 1.5, 2, 8, 32]) {
      const G = chartGeom('uhp', W, H, 0.3, z);
      assert.ok(G.y0 >= G.y0Base - 1e-9, `${W} by ${H} at ${z}: the rim at ${G.y0}, the foot at ${G.y0Base}`);
      assert.ok(H - G.y0Base >= 10 && H - G.y0Base <= 14, `${W} by ${H}: the strip is ${H - G.y0Base} px`);
    }
    // at the least zoom the rim is at the foot exactly
    const G1 = chartGeom('uhp', W, H, 0.3, chartZoomMin('uhp'));
    assert.equal(G1.y0, G1.y0Base);
    // what he saw: the rim stood where the place one unit above it was held (cyUhp + S), which at the least zoom
    // there was (0.35) left a good part of the picture under the rim, where the plane has nothing
    const rose = (z) => G1.y0Base - G1.SBase + G1.SBase * z;
    assert.ok((H - rose(ZOOM_MIN)) / H > 0.12, `${W} by ${H}: ${(H - rose(ZOOM_MIN)) / H} of the picture under the rim at ${ZOOM_MIN}`);
    // the chart keeps the rim at the foot for a zoom under 1 (the other session's c51121a3). Then the place under a
    // pointer cannot be held: the move that holds it undoes the zoom, and the picture is the one it was. So a zoom
    // under 1 is none, which is why the page's least zoom for this chart is 1.
    for (const [z1, z2] of [[1, 0.7], [0.7, 0.35], [0.35, 0.9], [0.5, 1]]) {
      const Ga = chartGeom('uhp', W, H, 0.3, z1), Gb = chartGeom('uhp', W, H, 0.3, z2);
      assert.equal(Ga.y0, Ga.y0Base); assert.equal(Gb.y0, Gb.y0Base);
      for (const [x, y] of [[0.5 * W + 0.2 * W, 0.4 * H], [0.2 * W, 0.7 * H], [0.5 * W, 0.2 * H]]) {
        const before = [(x - Ga.cx) / Ga.S, (Ga.y0 - y) / Ga.S], after = [(x - Gb.cx) / Gb.S, (Gb.y0 - y) / Gb.S];
        const hold = uhpBorelMotion(0.3, before, after);
        assert.ok(hold && Math.abs(hold.beta) < 1e-9 && Math.abs(Math.exp(hold.logLam) - z1 / z2) < 1e-9, `${z1} to ${z2}: the hold is the zoom undone`);
        for (const X of [ORIGIN, fromDisc(0.2, -0.15), fromDisc(-0.35, 0.25), fromDisc(0.1, 0.42)]) {
          const a = [0, 0, 0], b = [0, 0, 0];
          projectInto(Ga, X, a); projectInto(Gb, apply(hold.S, X), b);
          assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6 * Math.max(W, H), `${W} by ${H}, ${z1} to ${z2}: a point of the pattern moved ${Math.hypot(a[0] - b[0], a[1] - b[1])} px`);
        }
      }
    }
  }
  // his picture that evening (798 by 752 px): the rim stood at 558, and 26 in a hundred of the picture under it
  { const G = chartGeom('uhp', 798, 752, 0, 1), y0 = G.y0Base - G.SBase + 0.35 * G.SBase;
    assert.ok(Math.abs(y0 - 557.7) < 0.1, String(y0));
    assert.ok(Math.abs((752 - y0) / 752 - 0.258) < 0.002, String((752 - y0) / 752)); }
  // the discs at their least zoom are whole in the picture (that is what zooming a disc out is for)
  for (const chart of ['disc', 'klein']) {
    const G = chartGeom(chart, 798, 752, 0, chartZoomMin(chart));
    assert.ok(G.Rpx < 0.5 * Math.min(798, 752) && Math.abs(G.Rpx - ZOOM_MIN * G.RpxBase) < 1e-9, chart);
  }
});
