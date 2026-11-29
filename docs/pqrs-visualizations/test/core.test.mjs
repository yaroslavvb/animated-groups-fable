import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createPQRSState, stepOrder, setOrders, getCards, applyCardInput,
  solidOf, canonicalFaces, canonicalStar, intrinsicMetricKey, recentreCameraV,
  kindOf, featureLabel, featureOrder, PARTITION_COLORS,
  getTiles, GH, GE, hypToDisc, discToHyp, centredFor, layout, triangle, stateFor,
  reducedLoopLengths, signatureOf, isWithinBounds, invH, apply, mul, inv, det,
  psuMul, psuToSO21, so21ToPSU, I3,
} from '../pqrs-engine.mjs';
import { buildOrbifoldMesh } from '../orbifold-mesh.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const baseDir = resolve(__dirname, '..');

test('createPQRSState defaults to 2222 and supports hyperbolic signatures', () => {
  const s0 = createPQRSState();
  assert.equal(kindOf(s0), 'E');
  assert.equal(signatureOf(s0), '2222');
  assert.deepEqual([0, 1, 2, 3].map((f) => featureOrder(s0, f)), [2, 2, 2, 2]);
  assert.deepEqual([0, 1, 2, 3].map((f) => featureLabel(s0, f)), ['P2', 'Q2', 'R2', 'S2']);

  for (const sig of ['2223', '3333', '2345', '4444']) {
    const s = createPQRSState(sig.split('').map(Number));
    assert.equal(kindOf(s), 'H');
    assert.equal(signatureOf(s), sig);
    assert.ok(isWithinBounds(s), `${sig} default should be within bounds`);
  }
});

test('stepOrder and setOrders clamp orders to 2..9 and keep valid states', () => {
  let s = createPQRSState([2, 2, 2, 2]);
  // Cannot decrement below 2
  const sSame = stepOrder(s, 0, -1);
  assert.equal(signatureOf(sSame), '2222');

  // Step R from 2 -> 3 (2232)
  s = stepOrder(s, 2, +1);
  assert.equal(signatureOf(s), '2232');
  assert.equal(kindOf(s), 'H');
  assert.ok(isWithinBounds(s));

  // Modify L & tw and step P from 2 -> 4
  s = applyCardInput(s, '01|23', { L: s.L * 1.15, tw: 0.2 }).state;
  s = stepOrder(s, 0, +2);
  assert.equal(signatureOf(s), '4232');
  assert.ok(isWithinBounds(s));
  assert.ok(Math.abs(s.tw - 0.2) < 1e-6);

  // Clamp upper bound to 9
  s = setOrders(s, [12, 1, 5, 99]);
  assert.equal(signatureOf(s), '9259');
  assert.ok(isWithinBounds(s));
});

test('getCards returns 3 partitions in fixed order with Okabe-Ito/purple colors', () => {
  const s = createPQRSState([2, 3, 4, 5]);
  const cards = getCards(s);
  assert.equal(cards.length, 3);
  assert.deepEqual(cards.map((c) => c.key), ['01|23', '02|13', '03|12']);
  assert.deepEqual(cards.map((c) => c.label), ['PQ|RS', 'PR|QS', 'PS|QR']);
  assert.deepEqual(cards.map((c) => c.color), ['#0072B2', '#D55E00', '#882E72']);
  assert.equal(PARTITION_COLORS['01|23'], '#0072B2');
  assert.equal(PARTITION_COLORS['02|13'], '#D55E00');
  assert.equal(PARTITION_COLORS['03|12'], '#882E72');

  const activeCount = cards.filter((c) => c.active).length;
  assert.equal(activeCount, 1);
  for (const c of cards) {
    assert.deepEqual(c.twRange, [-0.5, 0.5]);
    assert.ok(c.lRange[0] < c.lRange[1]);
    assert.ok(c.L > 0 && Number.isFinite(c.tw));
    assert.equal(c.seals.length, 2);
    assert.equal(c.seg.length, 2);
  }
});

test('applyCardInput preserves stillness via invQ on partition switch', () => {
  for (const orders of [[2, 2, 2, 2], [3, 3, 3, 3], [2, 3, 4, 5]]) {
    const s0 = applyCardInput(createPQRSState(orders), '01|23', { tw: 0.18 }).state;
    const lay0 = layout(s0);
    // Map feature f -> position in s0's pair-frame
    const pos0 = (f) => {
      const slot = s0.perm.indexOf(f);
      return [lay0.X(0), lay0.X(1), lay0.Y(0), lay0.Y(1)][slot];
    };

    const res1 = applyCardInput(s0, '02|13', {});
    assert.equal(res1.changed, true);
    assert.equal(res1.clamped, false);

    const lay1 = layout(res1.state);
    const pos1 = (f) => {
      const slot = res1.state.perm.indexOf(f);
      return [lay1.X(0), lay1.X(1), lay1.Y(0), lay1.Y(1)][slot];
    };

    // invQ maps res1's frame back to s0's frame (check at least the 2 picked features A', B')
    const G = kindOf(s0) === 'H' ? GH : GE;
    const fA = res1.state.perm[0];
    const fB = res1.state.perm[1];
    assert.ok(G.dist(apply(res1.invQ, pos1(fA)), pos0(fA)) < 1e-8);
    assert.ok(G.dist(apply(res1.invQ, pos1(fB)), pos0(fB)) < 1e-8);

    // Repeating activation of same key reports changed: false
    const resSame = applyCardInput(res1.state, '02|13', {});
    assert.equal(resSame.changed, false);

    // Flipping back to 01|23 restores original numbers
    const resBack = applyCardInput(res1.state, '01|23', {});
    assert.ok(Math.abs(resBack.state.L - s0.L) < 1e-9);
    assert.ok(Math.abs(resBack.state.tw - s0.tw) < 1e-9);
  }
});

test('applyCardInput enforces anti-lopsided clamping bounds for E and H', () => {
  // Euclidean 2222: slider [0.65, 1.65], global min >= 0.60, max/min <= 2.6
  const sE = createPQRSState([2, 2, 2, 2]);
  const lowE = applyCardInput(sE, '01|23', { L: 0.2 });
  assert.equal(lowE.clamped, true);
  assert.ok(lowE.state.L >= 0.65 - 1e-9);
  assert.ok(isWithinBounds(lowE.state));

  // Extreme high L with twist 0.5 triggers aspect ratio clamp or slider clamp
  const highE = applyCardInput(sE, '01|23', { L: 1.65, tw: 0.5 });
  const lensE = reducedLoopLengths(highE.state);
  assert.ok(Math.min(...lensE) >= 0.60 - 1e-9);
  assert.ok(Math.max(...lensE) / Math.min(...lensE) <= 2.6 + 1e-9);

  // Force aspect ratio violation: start at L=1.60, push to L=1.65 if needed, or push L down while tw=0.5 -> test binary search
  const sTwisted = applyCardInput(sE, '01|23', { L: 1.0, tw: 0.5 }).state;
  const pushHigh = applyCardInput(sTwisted, '01|23', { L: 1.65 });
  const lensTw = reducedLoopLengths(pushHigh.state);
  assert.ok(Math.max(...lensTw) / Math.min(...lensTw) <= 2.6 + 1e-9);

  // Hyperbolic signatures
  for (const sig of ['2223', '3333', '2345', '4444']) {
    const sH = createPQRSState(sig);
    const Ldef = stateFor(sig).L;
    const sLo = Math.max(0.85, 0.48 * Ldef);
    const sHi = Math.min(5.2, 1.75 * Ldef);
    const gLo = Math.max(0.75, 0.42 * Ldef);
    const gHi = Math.min(6.2, 2.2 * Ldef);

    const cards = getCards(sH);
    assert.ok(Math.abs(cards[0].lRange[0] - sLo) < 1e-9);
    assert.ok(Math.abs(cards[0].lRange[1] - sHi) < 1e-9);

    const tooLow = applyCardInput(sH, '01|23', { L: 0.1 });
    assert.equal(tooLow.clamped, true);
    assert.ok(tooLow.state.L >= sLo - 1e-9);
    const lensLow = reducedLoopLengths(tooLow.state);
    assert.ok(Math.min(...lensLow) >= gLo - 1e-9);

    const tooHigh = applyCardInput(sH, '01|23', { L: 10.0, tw: 0.5 });
    assert.equal(tooHigh.clamped, true);
    const lensHigh = reducedLoopLengths(tooHigh.state);
    assert.ok(Math.min(...lensHigh) >= gLo - 1e-9);
    assert.ok(Math.max(...lensHigh) <= gHi + 1e-9);
  }
});

test('buildOrbifoldMesh satisfies Euler characteristic, Gauss-Bonnet, ker(K), symmetry, and PSD', () => {
  const cases = [
    createPQRSState([2, 2, 2, 2]),
    applyCardInput(createPQRSState([2, 2, 2, 2]), '01|23', { L: 1.25, tw: 0.3 }).state,
    createPQRSState([2, 2, 2, 3]),
    createPQRSState([3, 3, 3, 3]),
    applyCardInput(createPQRSState([2, 3, 4, 5]), '02|13', { L: 3.1, tw: -0.25 }).state,
    createPQRSState([4, 4, 4, 4]),
  ];

  for (const st of cases) {
    const mesh = buildOrbifoldMesh(st, 4);
    const N = 16;
    assert.equal(mesh.N, N);
    assert.equal(mesh.V, 2 * N * N + 2);
    assert.equal(mesh.E, 6 * N * N);
    assert.equal(mesh.F, 4 * N * N);
    assert.equal(mesh.V - mesh.E + mesh.F, 2);
    assert.deepEqual(mesh.coneVerts, [0, 1, 2, 3]);
    assert.equal(mesh.tris.length, 3 * mesh.F);
    assert.equal(mesh.faceTris.positions.length, 9 * mesh.F);
    assert.equal(mesh.faceTris.cornerVid.length, 3 * mesh.F);

    const lap = mesh.cotanLaplacian();
    // Strictly positive lumped mass summing to exact orbifold area
    let sumM = 0;
    for (let i = 0; i < mesh.V; i++) {
      assert.ok(lap.M[i] > 0, `M[${i}] must be strictly positive`);
      sumM += lap.M[i];
    }
    const expectedArea = kindOf(st) === 'E'
      ? 2.0
      : 2 * Math.PI * (2 - st.orders.reduce((s, n) => s + 1 / n, 0));
    assert.ok(Math.abs(sumM - expectedArea) < 1e-10, `area diff ${Math.abs(sumM - expectedArea)}`);

    // Constant vector in kernel of K: ||K * 1|| < 1e-10
    const ones = new Float64Array(mesh.V).fill(1);
    const kOnes = lap.matvec(ones);
    let normK1 = 0;
    for (let i = 0; i < mesh.V; i++) normK1 += kOnes[i] * kOnes[i];
    assert.ok(Math.sqrt(normK1) < 1e-10, `||K*1|| = ${Math.sqrt(normK1)}`);

    // Symmetry check: K_ij == K_ji
    const lookup = (r, c) => {
      for (let p = lap.rowPtr[r]; p < lap.rowPtr[r + 1]; p++) {
        if (lap.colIdx[p] === c) return lap.values[p];
      }
      return 0;
    };
    for (let i = 0; i < mesh.V; i++) {
      for (let p = lap.rowPtr[i]; p < lap.rowPtr[i + 1]; p++) {
        const j = lap.colIdx[p];
        const diff = Math.abs(lap.values[p] - lookup(j, i));
        assert.ok(diff < 1e-12, `asymmetry at (${i},${j}): ${diff}`);
      }
    }

    // Positive semi-definiteness check with non-constant deterministic test vectors
    for (let seed = 1; seed <= 3; seed++) {
      const x = new Float64Array(mesh.V);
      for (let i = 0; i < mesh.V; i++) {
        x[i] = Math.sin(seed * 0.37 * i + 0.5) + 0.4 * Math.cos(seed * 0.13 * i);
      }
      const kx = lap.matvec(x);
      let rayleigh = 0;
      for (let i = 0; i < mesh.V; i++) rayleigh += x[i] * kx[i];
      assert.ok(rayleigh > 0, `Rayleigh quotient should be positive, got ${rayleigh}`);
    }
  }
});

test('getTiles is non-empty and covers the origin cleanly for E and H', () => {
  // Euclidean 2222
  const stE = applyCardInput(createPQRSState([2, 2, 2, 2]), '01|23', { L: 1.2, tw: 0.25 }).state;
  const solE = solidOf(stE);
  const tilesE = getTiles(stE, { radius: 4.0 });
  assert.ok(tilesE.length > 10);
  const inTriE = (p, a, b, c) => {
    const s0 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const s1 = (c[0] - b[0]) * (p[1] - b[1]) - (c[1] - b[1]) * (p[0] - b[0]);
    const s2 = (a[0] - c[0]) * (p[1] - c[1]) - (a[1] - c[1]) * (p[0] - c[0]);
    return s0 >= -1e-9 && s1 >= -1e-9 && s2 >= -1e-9;
  };
  let hitsOriginE = 0;
  for (const t of tilesE) {
    const q = apply(t.invM, [0, 0, 1]);
    for (const fc of solE.faces) {
      if (inTriE(q, fc.P[0], fc.P[1], fc.P[2])) hitsOriginE++;
    }
  }
  assert.ok(hitsOriginE >= 1, 'origin must be covered by Euclidean tiling');

  // Hyperbolic 2345
  const stH = applyCardInput(createPQRSState([2, 3, 4, 5]), '02|13', { L: 2.9, tw: -0.2 }).state;
  const solH = solidOf(stH);
  const tilesH = getTiles(stH, { radius: 3.5 });
  assert.ok(tilesH.length > 20);
  const det3 = (u, v, w) => u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0]);
  const inTriH = (p, a, b, c) => det3(p, b, c) >= -1e-9 && det3(a, p, c) >= -1e-9 && det3(a, b, p) >= -1e-9;
  let hitsOriginH = 0;
  for (const t of tilesH) {
    const q = apply(invH(t.M), [0, 0, 1]);
    for (const fc of solH.faces) {
      if (inTriH(q, fc.P[0], fc.P[1], fc.P[2])) hitsOriginH++;
    }
  }
  assert.ok(hitsOriginH >= 1, 'origin must be covered by hyperbolic tiling');
});

test('flip invariance: canonicalFaces, canonicalStar, intrinsicMetricKey, mesh M/K, and recentreCameraV', () => {
  for (const sig of ['2222', '3333', '2345']) {
    let s0 = applyCardInput(createPQRSState(sig), '01|23', { tw: 0.22 }).state;
    let V = I3.slice();
    const sol0 = solidOf(s0);
    const cf0 = canonicalFaces(sol0);
    const star0 = canonicalStar(sol0);
    const key0 = intrinsicMetricKey(s0);
    const mesh0 = buildOrbifoldMesh(s0, 3);
    const lap0 = mesh0.cotanLaplacian();

    assert.deepEqual(cf0.map((fc) => fc.opp), [3, 2, 1, 0]);
    for (const fc of cf0) {
      assert.ok(fc.f[0] < fc.f[1] && fc.f[0] < fc.f[2]);
    }
    assert.deepEqual(star0.f, [0, 1, 2, 3]);
    assert.deepEqual(star0.edges.map((e) => e.pair), [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]);

    const screenCone0 = [0, 1, 2, 3].map((f) => {
      const p = f < 3 ? star0.P[f] : star0.W[0];
      return apply(V, p);
    });

    for (const key of ['02|13', '03|12', '01|23']) {
      const res = applyCardInput(s0, key, {});
      assert.equal(res.changed, true);
      const s1 = res.state;
      const isH = kindOf(s1) === 'H';
      const G = isH ? GH : GE;

      if (isH) {
        V = psuToSO21(psuMul(so21ToPSU(V, det(V) < 0), so21ToPSU(res.invQ, false)));
      } else {
        V = GE.fix(mul(V, res.invQ), 1);
      }
      V = recentreCameraV(V, s1);

      assert.equal(intrinsicMetricKey(s1), key0);
      const sol1 = solidOf(s1);
      const cf1 = canonicalFaces(sol1);
      const star1 = canonicalStar(sol1);
      assert.deepEqual(cf1.map((fc) => fc.f), cf0.map((fc) => fc.f));
      assert.deepEqual(star1.orders, star0.orders);

      const mesh1 = buildOrbifoldMesh(s1, 3);
      const lap1 = mesh1.cotanLaplacian();
      assert.deepEqual(Array.from(mesh1.tris), Array.from(mesh0.tris));
      for (let i = 0; i < mesh0.V; i++) {
        assert.ok(Math.abs(lap0.M[i] - lap1.M[i]) < 1e-11, `${sig} ${key} M[${i}] mismatch`);
      }
      assert.equal(lap0.values.length, lap1.values.length);
      for (let i = 0; i < lap0.values.length; i++) {
        assert.ok(Math.abs(lap0.values[i] - lap1.values[i]) < 1e-11, `${sig} ${key} K[${i}] mismatch`);
      }

      // Check every cone point in screenCone0 matches V * tiles * star1 cone point
      const tiles1 = getTiles(s1, { radius: 4.5 });
      for (let f = 0; f < 4; f++) {
        const p1 = f < 3 ? star1.P[f] : star1.W[0];
        let minDist = Infinity;
        for (const t of tiles1) {
          const q = apply(V, apply(t.M, p1));
          const d = G.dist(screenCone0[f], q);
          if (d < minDist) minDist = d;
        }
        assert.ok(minDist < 1e-8, `${sig} ${key} cone ${f} drifted by ${minDist}`);
      }

      // recentreCameraV keeps camera V bounded
      if (isH) assert.ok(V[8] < 4.0, `V[8] grew too large: ${V[8]}`);
      else assert.ok(Math.hypot(V[2], V[5]) < 4.0, `E translation grew too large`);

      s0 = s1;
    }
  }
});

test('no CDN URLs in core Wave 1 files', () => {
  for (const file of ['build-engine.mjs', 'pqrs-engine.mjs', 'orbifold-mesh.mjs', 'pqrs-shell.mjs', 'style.css']) {
    const src = readFileSync(resolve(baseDir, file), 'utf8');
    assert.ok(!/https?:\/\//i.test(src), `unexpected URL in ${file}`);
  }
});
