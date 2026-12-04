import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AREA, EUCLID_WALLPAPERS, EUCLID_FRIEZES, AXIS_KEEP, BAND,
  euclidKey, defaultEuclid, modelOfEuclid, featuresEuclid, cutsEuclid, piecesEuclid,
  setLengthEuclid, setTwistEuclid, rangeEuclid, panEuclid, fenceEuclid, recentreEuclid,
  sceneEuclid, collarsEuclid, commasEuclid, weaveEuclid, linesWeaveEuclid, rippleStepEuclid,
  pickEuclid, encodeEuclid, decodeEuclid, viewTokenEuclid, applyViewEuclid,
} from '../src/euclidean.js';

const ALL_EUCLID = [...EUCLID_WALLPAPERS, ...EUCLID_FRIEZES];
const ONE_D = ['**', '*x', 'xx', '22*', '22x', '*2222', '2*22'];
const RIGID = ['*632', '632', '*442', '442', '4*2', '*333', '333', '3*3'];

test('euclidKey identifies all 16 wallpapers and 7 friezes and rejects 2222 / non-Euclidean', () => {
  assert.equal(EUCLID_WALLPAPERS.length, 16);
  assert.equal(EUCLID_FRIEZES.length, 7);

  for (const k of ALL_EUCLID) {
    assert.equal(euclidKey(k), k, `string key ${k}`);
  }
  // Structured signature objects & Unicode / permutation variants
  assert.equal(euclidKey({ orders: [], handles: 1, mirrors: [] }), 'o');
  assert.equal(euclidKey('○'), 'o');
  assert.equal(euclidKey('∗∗'), '**');
  assert.equal(euclidKey('∗×'), '*x');
  assert.equal(euclidKey('××'), 'xx');
  assert.equal(euclidKey('22∗'), '22*');
  assert.equal(euclidKey('22×'), '22x');
  assert.equal(euclidKey('*236'), '*632');
  assert.equal(euclidKey('236'), '632');
  assert.equal(euclidKey({ orders: [2, Infinity, 2], handles: 0, mirrors: [] }), '22i');
  assert.equal(euclidKey('∞∞'), 'ii');
  assert.equal(euclidKey('×∞'), 'ix');
  assert.equal(euclidKey('∞∗'), 'i*');
  assert.equal(euclidKey('∗∞∞'), '*ii');
  assert.equal(euclidKey('2∗∞'), '2*i');
  assert.equal(euclidKey('∗22∞'), '*22i');

  // 2222 MUST return null (handled by flat.js)
  assert.equal(euclidKey('2222'), null);
  assert.equal(euclidKey({ orders: [2, 2, 2, 2], handles: 0, mirrors: [] }), null);
  // Spherical, hyperbolic, bad, funnelled MUST return null
  for (const nonE of ['1', '*', 'x', '*532', '222', '237', '*237', '3333', '23x', '3', '23', '22f', 'ff', '*|*|*']) {
    assert.equal(euclidKey(nonE), null, `should reject ${nonE}`);
  }
});

test('all 16 wallpapers have exact fixed orbifold area AREA = 2 across full slider ranges', () => {
  for (const key of EUCLID_WALLPAPERS) {
    const st = defaultEuclid(key);
    const m0 = modelOfEuclid(st);
    assert.ok(Math.abs(m0.area - AREA) < 1e-12, `${key} default area = ${m0.area}, expected ${AREA}`);

    if (key === 'o') {
      const cuts = cutsEuclid(st);
      assert.equal(cuts.length, 1);
      assert.equal(cuts[0].hasTwist, true);
      assert.equal(cuts[0].fixed, true);
      for (const len of [0.8, 1.1, Math.SQRT2, 2.3, 3.8, 5.0]) {
        for (const tw of [-0.5, -0.25, 0, 0.25, 0.5]) {
          setLengthEuclid(st, len);
          setTwistEuclid(st, tw);
          const m = modelOfEuclid(st);
          assert.ok(Math.abs(m.area - AREA) < 1e-12, `o(${len}, ${tw}) area = ${m.area}`);
          assert.ok(Math.abs(m.v1[0] - len) < 1e-12);
          assert.ok(Math.abs(m.v2[1] - AREA / len) < 1e-12);
        }
      }
    } else if (ONE_D.includes(key)) {
      const cuts = cutsEuclid(st);
      assert.equal(cuts.length, 1, `${key} should have 1 slider card`);
      assert.equal(cuts[0].hasTwist, false, `${key} has no twist`);
      assert.equal(cuts[0].fixed, true, `${key} card is fixed`);
      setTwistEuclid(st, 0.3);
      assert.equal(st.tw, 0, `${key} ignores twist`);
      for (const len of [0.8, 1.2, 2.0, 3.5, 5.0]) {
        setLengthEuclid(st, len);
        const m = modelOfEuclid(st);
        assert.ok(Math.abs(m.area - AREA) < 1e-12, `${key}(${len}) area = ${m.area}`);
      }
    } else if (RIGID.includes(key)) {
      assert.equal(cutsEuclid(st).length, 0, `${key} is 0D rigid`);
    }
  }
});

test('torus o Voronoi cell has exact area 2 and shears smoothly square <-> hexagon', () => {
  const st = defaultEuclid('o');
  // Default: square lattice (sqrt(2), 0), (0, sqrt(2))
  const sqCol = collarsEuclid(st, 1, null, { own: 1, raw: true })[0];
  assert.ok(sqCol && sqCol.length >= 72);
  // Shoelace area of Voronoi cell must match AREA = 2
  const polyArea = (pts) => {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) * 0.5;
  };
  assert.ok(Math.abs(polyArea(sqCol) - AREA) < 0.02, `square torus Voronoi area = ${polyArea(sqCol)}`);
  // Check square inradius = sqrt(2)/2 and circumradius = 1
  const rsSq = sqCol.map((p) => Math.hypot(p[0], p[1]));
  assert.ok(Math.abs(Math.min(...rsSq) - Math.SQRT2 / 2) < 1e-2);
  assert.ok(Math.abs(Math.max(...rsSq) - 1) < 1e-2);

  // Shear to regular hexagonal torus: L = sqrt(4 / sqrt(3)), tw = 0.5
  const Lhex = Math.sqrt(4 / Math.sqrt(3));
  setLengthEuclid(st, Lhex);
  setTwistEuclid(st, 0.5);
  const hexCol = collarsEuclid(st, 1, null, { own: 1, raw: true })[0];
  assert.ok(Math.abs(polyArea(hexCol) - AREA) < 0.02, `hex torus Voronoi area = ${polyArea(hexCol)}`);
  const rsHex = hexCol.map((p) => Math.hypot(p[0], p[1]));
  // Regular hexagon of side s = Lhex / sqrt(3): inradius = Lhex/2, circumradius = Lhex / sqrt(3)
  assert.ok(Math.abs(Math.min(...rsHex) - Lhex / 2) < 2e-2);
  assert.ok(Math.abs(Math.max(...rsHex) - Lhex / Math.sqrt(3)) < 2e-2);

  // Check waist cut lines and 1-handle 3D piece descriptor
  const sc = sceneEuclid(st, 4);
  assert.ok(sc.lines.some((l) => l.waist && l.c === 1), 'torus emits waist cut lines');
  const pcs = piecesEuclid(st);
  assert.equal(pcs.length, 1);
  assert.equal(pcs[0].ends.length, 2);
  assert.equal(pcs[0].ends[0].s, 0);
  assert.equal(pcs[0].ends[1].s, 1);
});

test('all 7 friezes have vertical fence and exact parabolic-arch Voronoi cells', () => {
  for (const key of EUCLID_FRIEZES) {
    const st = defaultEuclid(key);
    assert.equal(st.frieze, key);
    assert.equal(st.L, 2);
    assert.equal(cutsEuclid(st).length, 0);

    // Infinite horizontal pan is allowed; vertical pan is fenced
    panEuclid(st, [0, 0], [500, 0]);
    assert.equal(fenceEuclid(st, 2.35, 2.35), null, `${key} horizontal pan is not fenced`);
    assert.ok(Math.abs(st.view[2] - (500 - modelOfEuclid(st).center[0])) < 1e-9);

    panEuclid(st, [0, 0], [0, 10]);
    const clamped = fenceEuclid(st, 2.35, 2.35);
    assert.ok(clamped !== null, `${key} extreme vertical pan is fenced`);
    const expectedLim = Math.max(AXIS_KEEP * 2.35, 2.35 - BAND * 1);
    assert.ok(Math.abs(st.view[5] - expectedLim) < 1e-9);
    assert.ok(Math.abs(st.view[2] - (500 - modelOfEuclid(st).center[0])) < 1e-9, 'x preserved by fence');
  }

  // Verify exact parabolic arch of height L/4 = 0.5 on 22i and *22i!
  for (const key of ['22i', '*22i']) {
    const st = defaultEuclid(key);
    const cols = collarsEuclid(st, 1, null, { own: 1, raw: true });
    const p0Col = cols[0]; // site at (0, 0), competing with Q2 at (+-1, 0) and open ends y = +-1
    // At angle pi/2 (straight up toward open end y = 1): distance = L/4 = 0.5
    const up = p0Col.reduce((best, p) => (p[1] > best[1] ? p : best), [0, -1, 1]);
    assert.ok(Math.abs(up[1] - 0.5) < 1e-3, `${key} arch apex = ${up[1]}, expected 0.5`);
    // At angle 0 (horizontal toward Q2 at (1, 0)): distance = L/4 = 0.5
    const right = p0Col.reduce((best, p) => (p[0] > best[0] ? p : best), [-1, 0, 1]);
    assert.ok(Math.abs(right[0] - 0.5) < 1e-3, `${key} horizontal wall = ${right[0]}, expected 0.5`);
    // Along parabola y = L/4 - x^2/L = 0.5 - x^2/2: at angle atan2(0.375, 0.5) corner is (0.5, 0.375), r = 0.625!
    const corner = p0Col.filter((p) => p[0] > 0.35 && p[1] > 0.25);
    assert.ok(corner.length > 0);
    for (const q of corner) {
      const yPar = 0.5 - (q[0] * q[0]) / 2;
      assert.ok(q[1] <= yPar + 2e-2 && q[0] <= 0.5 + 1e-2, `${key} point (${q[0]}, ${q[1]}) stays inside parabolic arch`);
    }
  }
});

test('scene, collars, prints (make), commas, weave, pick, pieces, encode/decode work for all 23 Euclidean orbifolds', () => {
  const mockMake = (info) => {
    const pts = [];
    for (let k = 0; k < info.n; k++) pts.push(info.pt(k, info.rs[k]));
    return Object.assign([Object.assign(pts, { open: info.open })], { strands: true, reach: info.reach(Math.max(...info.rs)) });
  };

  for (const key of ALL_EUCLID) {
    const st = defaultEuclid(key);
    const feats = featuresEuclid(st);
    assert.ok(feats.length >= 1, `${key} has features`);

    const sc = sceneEuclid(st, 3.5);
    assert.equal(sc.kind, 'E');
    assert.ok(sc.cones.length + sc.rims.length > 0, `${key} scene has renderable items`);
    for (const c of sc.cones) assert.ok(c.T.every(Number.isFinite) && c.p.every(Number.isFinite));
    for (const r of sc.rims) assert.ok(r.T.every(Number.isFinite) && r.p.every(Number.isFinite));

    // Chainmail collars
    const cols = collarsEuclid(st);
    assert.equal(cols.length, feats.length);
    let activeCols = 0;
    for (const c of cols) {
      if (!c) continue;
      activeCols++;
      assert.ok(c.length >= 16);
      assert.ok(Number.isFinite(c.reach) && c.reach > 0);
      assert.ok(Number.isFinite(c.rib) && c.rib > 0);
      for (const p of c) assert.ok(p.every(Number.isFinite));
    }
    assert.ok(activeCols >= 1, `${key} has active collars`);

    // Prints.js make callback compatibility
    const made = collarsEuclid(st, 0.9, null, { own: 0.9, make: mockMake });
    assert.equal(made.length, feats.length);
    assert.ok(made.some((x) => x && x.strands === true));

    // Ripple step
    const rs = rippleStepEuclid(st);
    assert.ok(Number.isFinite(rs) && rs > 0);

    // Commas
    const cm = commasEuclid(st);
    assert.equal(cm.polys.length, feats.length);
    assert.ok(cm.polys.some((p) => p && p.length > 0), `${key} has commas`);

    // Weave
    const W = weaveEuclid(st);
    assert.equal(W.kind, 'E');
    assert.ok(W.classes.length >= 1, `${key} has weave classes`);
    const wLines = linesWeaveEuclid(st, W, 3.5);
    assert.ok(wLines.length >= 1, `${key} has visible weave lines`);

    // 3D pieces (Contract E)
    const pcs = piecesEuclid(st);
    assert.ok(pcs.length >= 1);
    assert.ok(['ball', 'plate', 'tube'].includes(pcs[0].shape));

    // Pick
    if (sc.cones.length) {
      const hit = pickEuclid(st, sc, sc.cones[0].p, 0.4, 0.15);
      assert.ok(hit && hit.f !== undefined);
    }

    // URL encode/decode + viewToken round-trip
    if (st.dim > 0) setLengthEuclid(st, 2.75);
    if (key === 'o') setTwistEuclid(st, 0.3125);
    panEuclid(st, [0, 0], [0.6, -0.4]);
    const enc = encodeEuclid(st);
    const vTok = viewTokenEuclid(st);
    const st2 = defaultEuclid(key);
    const qs = new URLSearchParams((enc + '&v=' + vTok).replace(/^&/, ''));
    decodeEuclid(st2, qs);
    assert.ok(Math.abs(st2.len - st.len) < 1e-4, `${key} len round-trip`);
    assert.ok(Math.abs(st2.tw - st.tw) < 1e-4, `${key} tw round-trip`);
    for (let i = 0; i < 9; i++) {
      assert.ok(Math.abs(st2.view[i] - st.view[i]) < 1e-5, `${key} view[${i}] round-trip`);
    }

    // Recentre
    recentreEuclid(st2);
    assert.ok(st2.view.every(Number.isFinite));
    assert.ok(rangeEuclid(st2).lo <= rangeEuclid(st2).hi);
  }
});

test('point-Voronoi wallpapers partition primitive cell area exactly and preserve reflection chirality', () => {
  const polyArea = (pts) => {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) * 0.5;
  };
  const pointOnly = ['o', '*2222', '2*22', '*632', '632', '*442', '442', '4*2', '*333', '333', '3*3'];
  for (const key of pointOnly) {
    const st = defaultEuclid(key);
    const m = modelOfEuclid(st);
    const cols = collarsEuclid(st, 1, null, { own: 1, raw: true });
    let sumArea = 0;
    for (const s of m.pointSites) sumArea += polyArea(cols[s.f]);
    assert.ok(
      Math.abs(sumArea - m.det) / m.det < 0.02,
      `${key}: Voronoi sum ${sumArea.toFixed(4)} vs lattice det ${m.det.toFixed(4)}`,
    );
  }

  // Verify orientation-reversing copies (det = -1) appear on every non-chiral group with bands or mirrored cones
  const det2 = (T) => T[0] * T[4] - T[1] * T[3];
  for (const key of ['**', '*x', 'xx', '22*', '22x', '2*22', '4*2', '3*3', 'ix', 'i*', '*ii', '2*i']) {
    const sc = sceneEuclid(defaultEuclid(key), 4);
    const allFrames = [...sc.cones, ...sc.rims];
    assert.ok(allFrames.some((e) => det2(e.T) > 0.5), `${key} has det +1 frames`);
    assert.ok(allFrames.some((e) => det2(e.T) < -0.5), `${key} has det -1 reflected/glided frames`);
  }
});
