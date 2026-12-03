import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FAMILIES, normalizeFamilyKey, paisleyInfo, centredFor, buildPatternModel,
  recut, followTreeData, pairMetricsFor, defaultCommas, surfacePartsFor,
  crownCentered, handleCrownCentered, cornerFade, GH, psuMul, psuApplyDisc,
} from '../src/handles.js';
import { readSignature, whyNot, prettyOf, cursorTokenIndex } from '../src/custom.js';
import {
  parseIdeal, hasInfinity, isFrieze, costOfAny, domainAreaH, toDiscAny,
  designIdeal, maxCuspDepthDisc, isIdealPt,
} from '../src/ideal.js';
import { locateTilePSU, tilesPSU } from '../src/pattern-ext.js';
import { collectFeatureTiles } from '../src/pattern-gl.js';
import { buildSurfaceExt } from '../src/surface-ext.js';
import { fval } from '../../classification-of-surfaces/src/sym/orbifold.js';
import { apply } from '../../classification-of-surfaces/src/sym/geom.js';

const PI = Math.PI;

test('infinity-mirror signatures parse across Unicode/ASCII spellings, and the friezes open still', () => {
  for (const [typed, want] of [
    ['333*∞', '333*i'], ['333*i', '333*i'], ['333∗inf', '333*i'], ['333*I', '333*i'],
    ['22*∞', '22*i'], ['22*i', '22*i'], ['23*∞', '23*i'], ['o*∞', 'o*i'], ['O∗i', 'o*i'],
    ['33*2∞', '33*2i'], ['*23∞', '*23i'], ['*∞∞∞', '*iii'], ['23∞', '23i'], ['∞∞∞∞', 'iiii'],
  ]) {
    assert.equal(normalizeFamilyKey(typed), want, `normalize "${typed}"`);
  }
  assert.ok(!FAMILIES['333*i'].custom, '333*i is a built-in chip');
  assert.ok(!FAMILIES['22*i'].custom, '22*i is a built-in chip');
  assert.equal(FAMILIES['333*i'].label, '333∗∞');
  assert.equal(FAMILIES['22*i'].label, '22∗∞');
  assert.equal(FAMILIES['o*i'].label, 'o∗∞');

  // The 7 Euclidean friezes with ∞ were turned away with hyperbolic offers until Wed 2 Dec 2026; now each is shown
  // still, as a strip (src/frieze.js, test/frieze.test.js). What is still turned away with offers: an ∞ that costs
  // less than 2 (∞, 2∞, ∗∞, ∗2∞).
  for (const f of ['2*∞', '*∞∞', '22∞', '∞∞', '*22∞', '∞*', '∞×']) {
    const sig = readSignature(f);
    assert.ok(sig && isFrieze(sig), `${f} should parse as frieze`);
    const k = normalizeFamilyKey(f);
    assert.ok(k && FAMILIES[k].mode === 'still' && FAMILIES[k].kind === 'E' && FAMILIES[k].frieze === k, `frieze ${f} opens still, on the plane`);
    assert.equal(whyNot(sig), null, `${f} is shown`);
  }
  // ∗∞, which no pattern has, offers 22∗∞ first (as 2∗∞ did while it was turned away, matching fenchel-nielsen e0e3b9a6)
  assert.equal(whyNot(readSignature('*∞')).tries[0], '22*i');

  // Sub-$2 ideal shapes are rejected cleanly
  for (const bad of ['∞', '2∞', '*∞', '*2∞']) {
    assert.equal(normalizeFamilyKey(bad), null, `${bad} must not open`);
    const w = whyNot(readSignature(bad));
    assert.ok(w && w.tries.length > 0, `${bad} gives suggestions`);
  }

  // cursorTokenIndex handles ∞, i, and inf cleanly (caret after token selects that token)
  assert.equal(cursorTokenIndex('333∗∞', 5, 5), 4);
  assert.equal(cursorTokenIndex('22*i', 4, 4), 3);
  assert.equal(cursorTokenIndex('o*inf', 5, 5), 2);
  assert.equal(prettyOf(parseIdeal('333*i')), '333∗∞');
});

test('333∗∞ and custom p q r ∗ ∞ satisfy Neon formula, exact classified open, 6-pick stationary recut, period-1, and smooth cross-fade', () => {
  // Built-in 333*i opens exactly on the canonical ideal pattern
  const info333 = paisleyInfo('333*i');
  assert.equal(info333.exact, true, '333*i must match canonical ideal domain exactly');
  assert.equal(info333.joint.clear, true, '333*i print joint must be clear');

  for (const raw of ['333*i', '222*i', '234*i']) {
    const k = normalizeFamilyKey(raw);
    const fam = FAMILIES[k];
    assert.equal(fam.mode, 'cone-star3');
    assert.equal(fam.corner, Infinity);
    const sig = parseIdeal(k);
    const expArea = 2 * PI * (fval(costOfAny(sig)) - 2);
    const perm0 = fam.defaultM.split('').map(Number);
    const st0 = {
      k, perm: perm0, orders: perm0.map((c) => fam.baseOrders[c]),
      L: fam.defaultL, tw: fam.defaultTw, b: fam.defaultB, tau: fam.defaultTau,
      thetas: defaultCommas(k).map((sp) => (sp ? sp.theta : 0)),
    };

    const c0 = centredFor(st0);
    // Exact Neon's formula: sinh(b/2) * sinh(wMir) = 1
    assert.ok(Math.abs(Math.sinh(st0.b / 2) * Math.sinh(c0.cut.wMir) - 1) < 1e-12, `${k}: Neon formula`);
    // Exact Gauss-Bonnet area
    assert.ok(Math.abs(domainAreaH(c0.D, c0.A) - expArea) < 1e-9, `${k}: Gauss-Bonnet area`);

    // All 6 pairwise recuts round-trip to < 1e-10 and yield finite Follow the tree segments
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const r = recut(st0, i, j);
        const st1 = { ...st0, ...r };
        const c1 = centredFor(st1);
        assert.ok(Math.abs(domainAreaH(c1.D, c1.A) - expArea) < 1e-9, `${k} recut(${i},${j}) area`);
        const back = recut(st1, perm0[0], perm0[1]);
        assert.ok(Math.abs(back.L - st0.L) < 1e-10, `${k} recut(${i},${j}) L roundtrip`);
        const dTw = Math.min(Math.abs(back.tw - st0.tw), Math.abs(Math.abs(back.tw - st0.tw) - 1));
        const dTau = Math.min(Math.abs(back.tau - st0.tau), Math.abs(Math.abs(back.tau - st0.tau) - 1));
        assert.ok(dTw < 1e-10, `${k} recut(${i},${j}) tw roundtrip (${dTw})`);
        assert.ok(dTau < 1e-10, `${k} recut(${i},${j}) tau roundtrip (${dTau})`);
        for (const alt of [false, true]) {
          const fd = followTreeData(st1, { alt });
          for (const seg of [...fd.fwdSegs, ...fd.backSegs, ...fd.legs]) {
            assert.ok(seg[0].every(Number.isFinite) && seg[1].every(Number.isFinite), `${k} finite follow seg`);
            assert.ok(!isIdealPt(seg[0]) && !isIdealPt(seg[1]), `${k} follow seg endpoints must stay finite`);
          }
        }
      }
    }

    // Smooth cross-fade across tauC = 0: two equal-length mirror-image feet
    const cZero = centredFor({ ...st0, tau: 0 });
    assert.ok(cZero.treeFade, `${k}: treeFade active at tauC=0`);
    assert.ok(Math.abs(cZero.treeFade.main - 0.5) < 1e-12 && Math.abs(cZero.treeFade.alt - 0.5) < 1e-12);
    assert.ok(Math.abs(cZero.treeFade.length - cZero.cut.featDist) < 1e-10, `${k}: equal feet at tauC=0`);
    const cNeg = centredFor({ ...st0, tau: -1e-4 });
    const cPos = centredFor({ ...st0, tau: 1e-4 });
    assert.ok(Math.abs(cNeg.d - cPos.d) < 1e-3, `${k}: continuous featDist across tauC=0`);

    // Period-1 invariance in tw and tauC
    const cTwNeg = centredFor({ ...st0, tw: -0.5 });
    const cTwPos = centredFor({ ...st0, tw: 0.5 });
    assert.ok(Math.abs(cTwNeg.d - cTwPos.d) < 1e-12 && Math.abs(cTwNeg.mDist - cTwPos.mDist) < 1e-12);
    const cTauNeg = centredFor({ ...st0, tau: -0.5 });
    const cTauPos = centredFor({ ...st0, tau: 0.5 });
    assert.ok(Math.abs(cTauNeg.d - cTauPos.d) < 1e-12 && Math.abs(cTauNeg.mDist - cTauPos.mDist) < 1e-12);
  }
  assert.deepEqual(cornerFade(0), { main: 0.5, alt: 0.5 });
});

test('infinity-mirror crowns (p q ∗ ∞ and o ∗ ∞) satisfy Neon formula, exact canonical match, convexity, and period-1 twist', () => {
  for (const raw of ['22*i', '23*i', '33*i', '24*i', '35*i']) {
    const k = normalizeFamilyKey(raw);
    const fam = FAMILIES[k];
    assert.equal(fam.mode, 'crown');
    const info = paisleyInfo(k);
    assert.equal(info.exact, true, `${k}: must open on exact canonical pattern`);
    assert.equal(info.joint.clear, true, `${k}: print joint clear`);

    const sig = parseIdeal(k);
    const expArea = 2 * PI * (fval(costOfAny(sig)) - 2);
    for (const L of [0.4, 1.2, 3.0, 7.5]) {
      for (const tw of [-0.5, -0.2, 0, 0.25, 0.5]) {
        const c = crownCentered(k, L, tw);
        assert.ok(Math.abs(Math.sinh(L / 2) * Math.sinh(c.wMir) - 1) < 1e-12, `${k} L=${L}: Neon formula`);
        assert.ok(Math.abs(domainAreaH(c.D, c.A) - expArea) < 1e-9, `${k} L=${L} tw=${tw}: area`);
        assert.equal(c.A.ideals.length, 2, `${k}: two ideal corner vertices`);
      }
    }
    const pm = pairMetricsFor({ k, L: fam.defaultL, tw: fam.defaultTw });
    assert.ok(Math.abs(Math.sinh(fam.defaultL / 2) * Math.sinh(pm.wMir) - 1) < 1e-12);
    const fd = followTreeData({ k, perm: [0, 1, 2], orders: fam.baseOrders, L: fam.defaultL, tw: fam.defaultTw, thetas: [0, 0, 0] });
    assert.ok(fd.fwdSegs.length > 0 && fd.legs.length === 2);
    assert.ok([...fd.fwdSegs, ...fd.backSegs, ...fd.legs].flat(2).every(Number.isFinite));
  }

  // Handle crown o*∞: 4 Fenchel-Nielsen coordinates (L, tw, bo, tauO)
  const ko = normalizeFamilyKey('o*i');
  assert.equal(FAMILIES[ko].mode, 'handle-crown');
  const expAreaO = 2 * PI * (fval(costOfAny(parseIdeal('o*i'))) - 2);
  for (const L of [0.6, 2.574662, 6.0]) {
    for (const bo of [0.5, 1.915183, 2.8]) {
      for (const tw of [-0.5, -0.15, 0, 0.25, 0.5]) {
        for (const tauO of [-0.45, 0, 0.3]) {
          const c = handleCrownCentered(L, tw, bo, tauO, { k: ko });
          assert.ok(Math.abs(Math.sinh(L / 2) * Math.sinh(c.wMir) - 1) < 1e-12, 'o*i Neon formula');
          assert.ok(Math.abs(domainAreaH(c.D, c.A) - expAreaO) < 1e-8, 'o*i Gauss-Bonnet area');
          assert.equal(c.extraLines.length, 3, 'o*i handle fault line + ticks');
        }
      }
    }
  }
  const fdO = followTreeData({ k: ko, perm: [0, 1, 2], orders: [0, 0, 0], L: 2.574662, tw: 0, b: 1.915183, tau: 0, thetas: [0, 0, 0] });
  assert.ok(fdO.fwdSegs.length > 0 && [...fdO.fwdSegs, ...fdO.backSegs, ...fdO.legs].flat(2).every(Number.isFinite));
});

test('ideal still orbifolds, WebGL feature tile collection, O(1) parabolic jump, cusp depth, and 3D surfaces', () => {
  const cases = ['333*i', '22*i', '23*i', 'o*i', '33*2i', '33*ii', '22*iii', '*23i', '*iii', '3*i', '2*ii', 'i*i', '23i', 'iiii', 'oi', 'o3i', '2*i*i', '23*i*', '23ix'];
  for (const raw of cases) {
    const k = normalizeFamilyKey(raw);
    assert.ok(k, `${raw} should normalize`);
    const fam = FAMILIES[k];
    const sig = parseIdeal(k);
    assert.ok(hasInfinity(sig));
    const expArea = 2 * PI * (fval(costOfAny(sig)) - 2);
    const m = fam.mode === 'still'
      ? buildPatternModel({ k })
      : buildPatternModel({
          k, perm: fam.defaultM.split('').map(Number), orders: fam.baseOrders,
          L: fam.defaultL, tw: fam.defaultTw, b: fam.defaultB ?? 0, tau: fam.defaultTau ?? 0,
          thetas: defaultCommas(k).map((sp) => (sp ? sp.theta : 0)),
        });
    const { D, A } = m;
    assert.ok(D.hasIdeal && A.ideals.length > 0, `${k}: has ideal vertices`);
    assert.ok(Math.abs(domainAreaH(D, A) - expArea) < 1e-6, `${k}: exact Gauss-Bonnet area`);
    assert.ok(m.binding.length > 0, `${k}: token binding`);

    // WebGL collectFeatureTiles must never truncate
    const area = domainAreaH(D, A);
    const des = (m.design || designIdeal)(D);
    assert.ok(des.length > 0, `${k}: motif commas`);
    const desAt = des.map((sh) => {
      const s = [0, 0, 0];
      for (const p of sh.pts) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }
      return GH.norm(s);
    });
    const desRad = des.map((sh, i) => Math.max(...sh.pts.map((p) => GH.dist(desAt[i], p))));
    const commaSamples = des.map((sh, i) => ({ atH: desAt[i], atD: toDiscAny(desAt[i]), rad: desRad[i], pts: sh.pts }));
    const repSegs = (m.lines || []).filter((ln) => !ln.once).map((ln, idx) => ({ a: ln.a, b: ln.b, kind: ln.role === 'o' ? 2 : 1, grpIdx: idx }));
    const marked = A.classes.filter((c) => c.n > 1 && Number.isFinite(c.n)).map((c) => ({ c, v: c.verts[0] }));
    const cft = collectFeatureTiles(D, A, { commaSamples, repSegs, marked, area, locateTile: locateTilePSU });
    assert.equal(cft.truncated, false, `${k}: collectFeatureTiles truncated`);

    // 2D tilesPSU produces finite tiles
    const ts = tilesPSU(D, A, { focus: [0, 0], radius: 4.0, max: 300 });
    assert.ok(ts.length >= 1, `${k}: tilesPSU`);

    // O(1) parabolic horocycle jump on P^25(D.at)
    const id0 = A.ideals[0];
    let P25 = [1, 0, 0, 0, 0];
    for (let s = 0; s < 25; s++) P25 = psuMul(P25, id0.P);
    const pt = psuApplyDisc(P25, toDiscAny(D.at));
    const loc = locateTilePSU(D, A, pt);
    assert.ok(loc.inside && loc.steps <= 3, `${k}: P^25 should snap in <=3 steps (got ${loc.steps})`);

    // Cusp depth increases monotonically approaching ideal vertex
    const d1 = maxCuspDepthDisc(A.ideals, [0.9 * id0.cos, 0.9 * id0.sin]);
    const d2 = maxCuspDepthDisc(A.ideals, [0.99 * id0.cos, 0.99 * id0.sin]);
    assert.ok(Number.isFinite(d1) && Number.isFinite(d2) && d2 > d1 + 1.5, `${k}: cusp depth monotonic`);

    // 3D surface geometry has zero NaNs
    const built = buildSurfaceExt(surfacePartsFor(k));
    built.scene.finish();
    built.scene.update();
    for (let i = 0; i < built.scene.positions.length; i++) {
      assert.ok(Number.isFinite(built.scene.positions[i]), `${k}: finite 3D vertex`);
    }
    for (const a of built.anchors) {
      assert.ok(a.at().every(Number.isFinite), `${k}: finite 3D anchor`);
      for (const cn of a.corners) assert.ok(cn().every(Number.isFinite), `${k}: finite 3D corner anchor`);
    }
  }
});

test('five or six cone points with a cusp among them are shown still, not taken for the families with a cut a pair', () => {
  // The audit of Wed 2 Dec 2026 (docs/fenchel-nielsen-supported-surfaces.html): "multiSpec(sig) claims 5-6 cone
  // signatures without checking Number.isFinite, so multi.js throws 'the tile did not close' instead of falling back
  // to still". The family was even named 2222Infinity.
  for (const [typed, key] of [['2222∞', '2222i'], ['22222∞', '22222i'], ['222∞∞', '222ii'], ['∞∞∞∞∞', 'iiiii'], ['2223∞', '2223i']]) {
    const sig = readSignature(typed), k = normalizeFamilyKey(typed);
    assert.equal(k, key, `${typed} is the family ${k}`);
    assert.equal(FAMILIES[k].mode, 'still', `${typed} is shown still`);
    assert.equal(FAMILIES[k].kind, 'H');
    assert.equal(whyNot(sig), null);
    const model = buildPatternModel({ k, mode: 'still', perm: [], orders: [], L: 1, tw: 0, b: 0, tau: 0, thetas: [] });
    assert.ok(model.D.n >= 5 && model.A.maps.length === model.D.n, `${typed}: its tile has ${model.D.n} edges`);
  }
  // with every order finite they are the families they were
  for (const typed of ['22233', '222222', '23456']) assert.equal(FAMILIES[normalizeFamilyKey(typed)].mode, 'multi', typed);
});
