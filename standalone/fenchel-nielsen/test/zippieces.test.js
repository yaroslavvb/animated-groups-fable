import test from 'node:test';
import assert from 'node:assert/strict';
import { patchOf, sayStart } from '../src/zipword.js';
import { piecesOf, layoutOf, centreOf, sayPieces, sayJoin, whatJoin, PIECE_GAP, PIECE_NEAR, PIECE_PAIR } from '../src/zippieces.js';
import { parseSignature, makeModel, featuresOf } from '../src/model.js';
import { census, fromWords, zip, zips } from '../../classification-of-surfaces/src/zipper/engine.js';
import { regularCorners } from '../../classification-of-surfaces/src/zipper/parts.js';

const featsOf = (text) => { const s = parseSignature(text); assert.ok(s.orders, text + ': ' + s.error); return featuresOf(makeModel(s)); };
const both = (text) => { const patch = patchOf(featsOf(text)); return { patch, pieces: piecesOf(patch) }; };
// the surfaces on the page's chips, and some typed ones
const ALL = ['3333', '2222', '2223', '2345', '22222', '33333', '222222', '234567', '23∞', '∞∞∞∞', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '22f', 'of', '222f',
  '237', 'ooo', 'oo2*', '2**', '2f*', 'fff', 'o∞', '2*2*2', 'o*23', '33*2∞', 'o2', '22*2222', 'o22', 'oooo', '2222*', '2*', '22*222222'].filter((t) => !!parseSignature(t).orders);

// ---- two plane figures: do they overlap (more than touching)?
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const properCross = (a, b, c, d) => { const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b), e = 1e-9; return ((d1 > e && d2 < -e) || (d1 < -e && d2 > e)) && ((d3 > e && d4 < -e) || (d3 < -e && d4 > e)); };
const inside = (p, poly) => { let w = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) w = !w; } return w; };
const shrunk = (poly, k = 0.999) => { const c = centreOf(poly); return poly.map((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]); };
function overlap(A, B) {
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) if (properCross(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length])) return true;
  return shrunk(A).some((p) => inside(p, B)) || shrunk(B).some((p) => inside(p, A));
}
const area = (poly) => { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

test('the pieces of a patch: one for each feature, and the middle where there are three or more', () => {
  const { patch, pieces } = both('o33');
  assert.equal(patch.words[0], 'P P- Q Q- a b a- b-');
  assert.deepEqual(pieces.words, ['P P- c1', 'Q Q- c2', 'a b a- b- c3', 'c1- c2- c3-']);
  assert.equal(pieces.middle, true);
  assert.deepEqual(pieces.groups.map((g) => [g.type, g.parts.length]), [['point', 2], ['handle', 1]]);
  assert.deepEqual(pieces.steps.map((s) => s.parts), [[0, 1], [2]]);
  assert.deepEqual(pieces.parts.map((p) => p.sym), ['3', '3', 'o']);
  assert.deepEqual(both('333*').pieces.words, ['P P- c1', 'Q Q- c2', 'R R- c3', 'h m! h- c4', 'c1- c2- c3- c4-']);
  assert.deepEqual(both('23∞').pieces.parts.map((p) => p.sym), ['2', '3', '∞']);
  assert.deepEqual(both('33*23').pieces.parts.map((p) => [p.type, p.e, p.sym]), [['point', 2, '3'], ['point', 2, '3'], ['rim', 4, '∗23']]);
  assert.deepEqual(both('22f').pieces.parts.map((p) => p.sym), ['2', '2', 'f']);
  // two pieces alone: no middle, one edge between them
  const two = both('oo').pieces;
  assert.equal(two.middle, false);
  assert.deepEqual(two.words, ['a1 b1 a1- b1- c1', 'a2 b2 a2- b2- c1-']);
  assert.equal(two.steps.length, 1);
  assert.deepEqual(two.parts.map((p) => p.sym), ['o₁', 'o₂']);
  // the kinds come in the patch's order: the points, the handles, the rims
  assert.deepEqual(both('oo2*').pieces.groups.map((g) => g.type), ['point', 'handle', 'rim']);
});

test('zipped along their gray edges, in any order, the pieces are the patch (Classification of Surfaces\' own engine)', () => {
  const cyc = (w) => { const t = w.split(' '); return t.map((_, i) => t.slice(i).concat(t.slice(0, i)).join(' ')); };
  for (const text of ALL) {
    const { patch, pieces } = both(text);
    if (!pieces) { assert.ok(patch.parts.length < 2, text); continue; }
    for (const order of [pieces.attach, pieces.attach.slice().reverse()]) {
      let st = fromWords(pieces.words);
      assert.equal(st.comps.length, pieces.N + (pieces.middle ? 1 : 0), text);
      for (const id of order) { const r = zip(st, id); assert.equal(r.info.kind, 'join', text + ' ' + id); st = r.state; }
      assert.equal(st.comps.length, 1, text);
      assert.equal(st.comps[0].rims.length, 1, text);
      const got = st.comps[0].rims[0].map((e) => e.id + (e.s > 0 ? '' : e.s < 0 ? '-' : '!')).join(' ');
      assert.ok(cyc(patch.words[0]).includes(got), `${text}: ${got} is not ${patch.words[0]} read from another corner`);
      assert.deepEqual([...zips(st).keys()].sort(), patch.order.slice().sort(), text);
    }
    // and all glued at once they are the same surface as the patch
    assert.deepEqual(census(pieces.words), census(patch.words), text);
  }
});

test('a surface with one feature has nothing to cut its patch into', () => {
  for (const text of ['*2222', '*', '*23∞']) { const s = parseSignature(text); if (!s.orders) continue; const patch = patchOf(featuresOf(makeModel(s))); if (patch.parts.length === 1) assert.equal(piecesOf(patch), null, text); }
  assert.equal(piecesOf({ parts: [{ type: 'rim', kind: 'crown', t0: 0, e: 5 }], tokens: ['h', 'm1!', 'm2!', 'm3!', 'h-'], edges: 5 }), null);
});

test('in place and settled, the pieces are the regular patch Classification of Surfaces draws', () => {
  for (const text of ALL) {
    const { patch, pieces } = both(text);
    if (!pieces) continue;
    const lay = layoutOf(pieces, 1), { pts } = regularCorners(patch.edges, 1);
    assert.equal(pts.length, patch.edges, text);
    for (const p of pieces.parts) lay.placed(p.i, 1, 1).forEach((q, k) => { const want = pts[(p.t0 + k) % patch.edges]; assert.ok(Math.hypot(q[0] - want[0], q[1] - want[1]) < 1e-12, `${text}: corner ${p.t0 + k}`); });
    // every corner keeps its angle as the patch settles: only the corners where pieces meet move, straight out
    for (let k = 0; k < patch.edges; k++) {
      const a = lay.corner(k, 0), b = lay.corner(k, 0.5), c = lay.corner(k, 1);
      assert.ok(Math.abs(Math.atan2(a[1], a[0]) - Math.atan2(c[1], c[0])) < 1e-12 && Math.abs(Math.atan2(b[1], b[0]) - Math.atan2(c[1], c[0])) < 1e-12, text);
      const meet = pieces.parts.some((p) => p.t0 === k);
      assert.ok(Math.abs(Math.hypot(a[0], a[1]) - (meet ? lay.Rm : 1)) < 1e-12, text);
    }
    assert.ok(lay.Rm >= 0.5 && lay.Rm <= 0.72, text);
  }
});

test('apart, no piece lies on another or on the middle, and each is clear of its place', () => {
  for (const text of ALL) {
    const { pieces } = both(text);
    if (!pieces) continue;
    const lay = layoutOf(pieces, 1), shapes = pieces.parts.map((p) => lay.placed(p.i, 0, 0)), mid = lay.middle(0);
    // listed clockwise, as the drawing wants them
    for (const s of shapes) assert.ok(area(s) < -1e-4, text + ': a piece is listed clockwise and has an inside');
    if (mid) assert.ok(area(mid) < -1e-4, text + ': the middle too');
    for (let i = 0; i < shapes.length; i++) {
      if (mid) assert.ok(!overlap(shapes[i], mid), `${text}: piece ${i} lies on the middle`);
      for (let j = i + 1; j < shapes.length; j++) assert.ok(!overlap(shapes[i], shapes[j]), `${text}: pieces ${i} and ${j} overlap`);
      // how far its zipped edge is from where it belongs, across the chord
      const clear = lay.offset[i][0] * lay.normal[i][0] + lay.offset[i][1] * lay.normal[i][1];
      assert.ok(clear >= (pieces.middle ? 0.5 * (PIECE_GAP - PIECE_NEAR) + PIECE_NEAR : PIECE_PAIR) - 1e-9, `${text}: piece ${i} is ${clear.toFixed(3)} from its place`);
    }
    assert.ok(lay.extent > 1 && lay.extent < 1 + PIECE_GAP + 1e-9, `${text}: everything within ${lay.extent.toFixed(3)}`);
    // in place, a piece and the middle share their chord exactly
    const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-12;
    if (mid) pieces.parts.forEach((p, i) => { const o = lay.placed(i, 0, 1); assert.ok(near(o[0], mid[i]) && near(o[o.length - 1], mid[(i + 1) % mid.length]), text); });
  }
});

test('like pieces go together: a group on one side of the middle is drawn away as one', () => {
  const { pieces } = both('o33'), lay = layoutOf(pieces, 1);
  // the two wedges: the same way but for their small spread; the handle's piece: straight out
  const d = [lay.offset[0][0] - lay.offset[1][0], lay.offset[0][1] - lay.offset[1][1]];
  assert.ok(Math.hypot(d[0], d[1]) < 2 * PIECE_NEAR + 1e-9);
  assert.ok(Math.abs(Math.hypot(lay.offset[2][0], lay.offset[2][1]) - PIECE_GAP) < 1e-12);
  // three wedges all round the middle (237): each its own way, the full gap
  const w = layoutOf(both('237').pieces, 1);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(w.offset[i][0] - PIECE_GAP * w.normal[i][0]) < 1e-12 && Math.abs(w.offset[i][1] - PIECE_GAP * w.normal[i][1]) < 1e-12);
  // the first wedge points up: the patch's first edge is on top
  assert.ok(w.normal[0][1] > 0.8);
});

test('what the page says of the pieces', () => {
  assert.equal(sayPieces(both('237').pieces), 'Four pieces: the middle, and round it three wedges for the cone points. First each is zipped to the middle, gray edge to gray edge.');
  assert.equal(sayPieces(both('23∞').pieces), 'Four pieces: the middle, and round it three wedges for the cone points and the cusp. First each is zipped to the middle, gray edge to gray edge.');
  assert.equal(sayPieces(both('o33').pieces), 'Four pieces: the middle, and round it two wedges for the cone points and a five-sided piece for the handle. First each is zipped to the middle, gray edge to gray edge.');
  assert.equal(sayPieces(both('oo').pieces), 'Two pieces: two five-sided pieces for the handles. First the two are zipped together, gray edge to gray edge.');
  assert.equal(sayPieces(both('o*').pieces), 'Two pieces: a five-sided piece for the handle and a band for the mirror. First the two are zipped together, gray edge to gray edge.');
  assert.match(sayPieces(both('oo2*').pieces), /^Five pieces: the middle, and round it a wedge for the cone point, two five-sided pieces for the handles and a band for the mirror\./);
  assert.match(sayPieces(both('22f').pieces), /a band for the open funnel\./);
  assert.match(sayPieces(both('33*23').pieces), /a band for the crown\./);
  assert.equal(sayJoin(both('237').pieces, 0), 'The wedges are zipped to the middle. The two coloured sides of each are a pair still to zip: a cone point.');
  assert.match(sayJoin(both('23∞').pieces, 0), /a pair still to zip: a point\.$/);
  assert.match(sayJoin(both('o33').pieces, 1), /^The five-sided piece is zipped to the middle\. Its coloured sides are two pairs still to zip: the handle\.$/);
  assert.match(sayJoin(both('333*').pieces, 1), /^The band is zipped to the middle\. Its two ends are a pair still to zip; what lies between stays open: the mirror\.$/);
  assert.equal(sayJoin(both('oo').pieces, 0), 'The two pieces are zipped together: one seam, and it is gone.');
  assert.equal(whatJoin(both('237').pieces, 0), 'the wedges to the middle');
  assert.equal(whatJoin(both('o33').pieces, 1), 'the five-sided piece to the middle');
  // no caption is longer than the four lines a phone gives it (about 58 letters a line at 448 px)
  for (const text of ALL) {
    const { patch, pieces } = both(text);
    if (!pieces) continue;
    assert.ok(sayPieces(pieces).length <= 232, `${text}: ${sayPieces(pieces).length} letters`);
    pieces.steps.forEach((_, k) => { const s = sayJoin(pieces, k) + (k === pieces.steps.length - 1 ? ' ' + sayStart(patch, true) : ''); assert.ok(s.length <= 232, `${text} step ${k}: ${s.length} letters`); });
  }
});
