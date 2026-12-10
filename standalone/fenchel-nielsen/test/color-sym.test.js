import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, parseSignature, sigText, encode, decode, pan, settle, restand, recentre, sigOf } from '../src/model.js';
import { sigTextOf, sigTokenOf, classifySignature } from '../src/signature.js';
import { apply, fromDisc, inv, mul } from '../src/hyp.js';
import { buildFluidDomain, picToDomMatrix, foldPoint, applyColorSwap, star238cWallSwapsFromMats } from '../src/fluid-domain.js';

function evalScreenColor(m, dom, z) {
  const ptD = picToDomMatrix(m, dom);
  const qDom = apply(ptD.M, fromDisc(z[0], z[1]));
  const folded = foldPoint(dom, qDom, 48, ptD.colorPerm);
  return { colorId: folded.colorId, perm: folded.colorPerm, qDomFolded: folded.q };
}

test('star238c: parsing, formatting, classification, and encode/decode round-trip', () => {
  for (const txt of ['*238c', '∗238c', 's238c', '*238C']) {
    const r = parseSignature(txt);
    assert.deepEqual(r, { orders: [], handles: 0, mirrors: [[2, 3, 8]], colorSym: 'star238c' }, txt);
    assert.equal(sigTextOf(r), '*238c');
    assert.equal(sigTokenOf(r), '*238c');
    const cl = classifySignature(r);
    assert.equal(cl.kind, 'H');
  }
  const m = makeModel('*238c');
  assert.equal(sigText(m), '*238c');
  assert.equal(m.st.colorSym, 'star238c');
  assert.deepEqual(m.st.colorPerm, [0, 1, 2]);

  const enc = encode(m);
  const m2 = decode(enc);
  assert.ok(m2);
  assert.equal(sigText(m2), '*238c');
  assert.equal(m2.st.colorSym, 'star238c');
  assert.deepEqual(sigOf(m2), sigOf(m));
});

test('star238c: unique S3 Coxeter quotient with non-normal index-3 stabilizer *248', () => {
  const m = makeModel('*238c');
  const dom = buildFluidDomain(m);
  assert.ok(dom && dom.colorSym);
  assert.equal(dom.walls.length, 3);
  const swaps = star238cWallSwapsFromMats(dom.walls.map((w) => w.g));
  assert.deepEqual(swaps.slice().sort((a, b) => a - b), [0, 1, 2], 'one wall each gets swap 0, 1, 2');

  const i0 = swaps.indexOf(0); // opposite 3 -> (2,8) wall -> e
  const i1 = swaps.indexOf(1); // opposite 8 -> (2,3) wall -> (0 1)
  const i2 = swaps.indexOf(2); // opposite 2 -> (3,8) wall -> (1 2)

  // Verify Coxeter relations on S3 action (right-composition on 3-element perm):
  const applyWord = (word) => {
    let p = [0, 1, 2];
    for (const w of word) p = applyColorSwap(p, w);
    return p;
  };
  // Reflections square to identity
  assert.deepEqual(applyWord([0, 0]), [0, 1, 2]);
  assert.deepEqual(applyWord([1, 1]), [0, 1, 2]);
  assert.deepEqual(applyWord([2, 2]), [0, 1, 2]);
  // Corner (2): angle between opp3 (swap 0) and opp8 (swap 1) is pi/2 -> (0*1)^2 = id
  assert.deepEqual(applyWord([0, 1, 0, 1]), [0, 1, 2]);
  // Corner (3): angle between opp8 (swap 1) and opp2 (swap 2) is pi/3 -> (1*2)^3 = id (order 3!)
  assert.deepEqual(applyWord([1, 2, 1, 2, 1, 2]), [0, 1, 2]);
  assert.notDeepEqual(applyWord([1, 2]), [0, 1, 2]);
  // Corner (8): angle between opp3 (swap 0) and opp2 (swap 2) is pi/8 -> (0*2)^8 = id
  // Here swap 0 = e and swap 2 = (1 2), so (0*2)^2 = id which divides 8 (order 2 | 8)!
  assert.deepEqual(applyWord([0, 2, 0, 2]), [0, 1, 2]);

  // Verify surjection onto all 6 elements of S3
  const seen = new Set();
  const queue = [[]];
  while (queue.length) {
    const w = queue.shift();
    const key = applyWord(w).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    for (const s of [0, 1, 2]) queue.push([...w, s]);
  }
  assert.equal(seen.size, 6, 'image is full S3');

  // Verify geometric dihedral angles at walls match (2,3,8) assignment
  const angleBetween = (A, B) => {
    const M = mul(A, B);
    const tr = M[0] + M[4] + M[8];
    return 0.5 * Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1))));
  };
  assert.ok(Math.abs(angleBetween(dom.walls[i0].g, dom.walls[i1].g) - Math.PI / 2) < 1e-5, 'wall(opp3)-wall(opp8) is pi/2');
  assert.ok(Math.abs(angleBetween(dom.walls[i1].g, dom.walls[i2].g) - Math.PI / 3) < 1e-5, 'wall(opp8)-wall(opp2) is pi/3');
  assert.ok(Math.abs(angleBetween(dom.walls[i0].g, dom.walls[i2].g) - Math.PI / 8) < 1e-5, 'wall(opp3)-wall(opp2) is pi/8');

  // Verify non-normality of stabilizer H = Stab(0): wall[i2] fixes color 0, conjugate r1 * wall[i2] * r1 moves 0 -> 1!
  assert.equal(applyWord([2])[0], 0, 'opp2 mirror fixes color 0');
  assert.notEqual(applyWord([1, 2, 1])[0], 0, 'conjugate by opp8 sends color 0 -> 1, so Stab(0) is NOT normal');
});

test('star238c: exact screen-space color invariance across multi-step pan, settle/reroot, restand, and recentre', () => {
  const m = makeModel('*238c');
  const dom = buildFluidDomain(m);
  const samplePts = [];
  for (const r of [0.15, 0.35, 0.58, 0.78]) {
    for (let k = 0; k < 5; k++) {
      const a = (k * 2 * Math.PI) / 5 + 0.21 + r;
      samplePts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
  }

  // All 3 colors must actually appear in the disc
  const seenColors = new Set(samplePts.map((z) => evalScreenColor(m, dom, z).colorId));
  assert.equal(seenColors.size, 3, 'all 3 colors must appear on the *238c disc');

  // Pan step-by-step and call settle(m) after every step: NO sample point may change color relative to fixed picture
  // Wait: track a fixed set of physical orbifold points! Notice pan(m, p0, p1) moves the world relative to the screen,
  // whereas settle(m) ONLY re-expresses the CURRENT screen view around the new root tile WITHOUT moving the picture!
  const panSteps = [
    [[0, 0], [0.28, 0.14]],
    [[0.12, -0.05], [-0.24, 0.31]],
    [[-0.2, 0.1], [0.33, -0.27]],
    [[0.05, 0.2], [-0.18, -0.35]],
  ];
  for (const [p0, p1] of panSteps) {
    pan(m, p0, p1);
    const beforeSettle = samplePts.map((z) => evalScreenColor(m, dom, z).colorId);
    const prevView = m.st.view.slice();
    const prevRoot = m.st.root;
    settle(m);
    const afterSettle = samplePts.map((z) => evalScreenColor(m, dom, z).colorId);
    for (let i = 0; i < samplePts.length; i++) {
      assert.equal(
        afterSettle[i],
        beforeSettle[i],
        `point ${i} (${samplePts[i].join(',')}) jumped color across settle(): before=${beforeSettle[i]} after=${afterSettle[i]} (perm=${m.st.colorPerm})`,
      );
    }
    // Check restand() restores and matches too
    assert.equal(restand(m, prevView, prevRoot), true);
    const afterRestand = samplePts.map((z) => evalScreenColor(m, dom, z).colorId);
    assert.deepEqual(afterRestand, beforeSettle, 'restand must preserve exact pixel colors');
    settle(m);
  }

  // Verify recentre resets colorPerm back to canonical [0, 1, 2]
  recentre(m);
  assert.deepEqual(m.st.colorPerm, [0, 1, 2]);
});
