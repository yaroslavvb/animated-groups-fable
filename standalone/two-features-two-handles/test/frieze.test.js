// frieze.test.js — the seven frieze groups (src/frieze.js): the flat orbifolds with a point at infinity.
//
// His ask of Wed 2 Dec 2026: "go through suggestions in [the list of supported surfaces] and implement features like
// Frieze groups in [Two features, two handles]. Want to figure out designs for current missing things (like Frieze)
// or what's not obvious to do." Until then the page turned 22∞, 2∗∞, ∗∞∞, ∗22∞, ∞∞, ∞∗ and ∞× away as flat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FRIEZES, FAR, AXIS_KEEP, BAND, friezeKey, friezeDomain, analyseOpen, friezeDesign, friezeBinding, friezeModel } from '../src/frieze.js';
import { readSignature, stillSpec, kindOf, whyNot, shows, movesOf } from '../src/custom.js';
import { normalizeFamilyKey, FAMILIES, buildPatternModel, surfacePartsFor } from '../src/handles.js';
import { isFrieze, costOfAny } from '../src/ideal.js';
import { tiles, fval } from '../../classification-of-surfaces/src/sym/orbifold.js';
import { tokensOf } from '../../classification-of-surfaces/src/sym/catalog.js';
import { apply, mul, inv, det, I3 } from '../../classification-of-surfaces/src/sym/geom.js';

const KEYS = ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'];
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const same = (A, B, tol = 1e-9) => A.every((x, i) => near(x, B[i], tol));
/** Is the point p of the plane inside the tile (its corners counter-clockwise), `by` clear of every edge? */
const inside = (D, p, by = 0) => D.verts.every((a, i) => { const b = D.verts[(i + 1) % D.n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l > by; });

test('the seven friezes are told by their signature, in whatever order it was typed; nothing else is one', () => {
  assert.deepEqual(Object.keys(FRIEZES).sort(), KEYS.slice().sort());
  for (const [typed, key] of [['∞∞', 'ii'], ['ii', 'ii'], ['∞×', 'ix'], ['x∞', 'ix'], ['∞*', 'i*'], ['∞∗', 'i*'], ['*∞∞', '*ii'], ['22∞', '22i'], ['2∞2', '22i'], ['∞22', '22i'], ['2*∞', '2*i'], ['*22∞', '*22i'], ['*2∞2', '*22i'], ['*∞22', '*22i'], ['2 2 inf', '22i']]) {
    const sig = readSignature(typed);
    assert.equal(friezeKey(sig), key, typed);
    // each costs exactly 2, with an ∞: flat, with an end at infinity
    assert.ok(isFrieze(sig) && fval(costOfAny(sig)) === 2, typed + ' costs 2');
  }
  for (const typed of ['2222', '237', '22*∞', '23∞', '2∞', '∞', '*∞', '*2∞', '∞∞∞', '22∞∞', 'o', '**', '222∞', '*222∞', '2*2∞', '∞∞*', 'o∞']) assert.equal(friezeKey(readSignature(typed)), null, typed + ' is no frieze');
  // and every signature that is flat with an ∞ is one of the seven (so none is left unshown)
  const orders = ['', '2', '3', 'i', '22', '2i', 'ii', '23', '22i', '2ii', '222', 'iii', '33'];
  let flat = 0;
  for (const cones of orders) for (const star of ['', '*', ...orders.map((c) => '*' + c)]) for (const tail of ['', 'x', '*', 'xx', 'o']) {
    const sig = readSignature(cones + star + tail);
    if (!sig || !isFrieze(sig)) continue;
    flat++;
    assert.ok(friezeKey(sig), `${cones + star + tail} is flat with an ∞ and is none of the seven`);
  }
  assert.ok(flat >= 7, flat + ' flat signatures with an ∞ among those tried');
});

test('each tile read off its edges is the orbifold its signature names: cone points, mirrors, corners, a glide; its ends are no points', () => {
  for (const key of KEYS) {
    for (const L of [1, 0.37, 2.6]) {
      const F = FRIEZES[key], D = friezeDomain(key, L), A = analyseOpen(D);
      assert.equal(D.G.kind, 'E');
      assert.ok(near(D.width, F.width * L) && near(D.period, L), key);
      const cones = A.classes.filter((c) => c.kind === 'cone' && c.n > 1).map((c) => c.n).sort();
      assert.deepEqual(cones, F.cones.filter(Number.isFinite).sort(), `${key}: its cone points`);
      assert.equal(A.stars.length, F.stars.length, `${key}: its mirrors`);
      F.stars.forEach((corners, k) => assert.deepEqual(A.stars[k].corners.map((id) => A.classes[id].n).sort(), corners.filter(Number.isFinite).sort(), `${key}: the corners of its mirror`));
      assert.equal(A.glides.length, F.surface.x, `${key}: its glides`);
      // the ends: every corner where the tile is cut off belongs to a chain that runs out through an open edge, and has no order
      const open = D.edges.map((e, i) => (e.open ? i : -1)).filter((i) => i >= 0);
      assert.equal(open.length, F.half ? 1 : 2, `${key}: ${open.length} open edges`);
      for (const i of open) for (const v of [i, (i + 1) % D.n]) { const c = A.classes[A.cls[v]]; assert.ok(c.kind === 'end' && c.n === 1 && Math.abs(D.verts[v][1]) === FAR * L, `${key}: corner ${v}`); }
      for (const c of A.classes) if (c.kind !== 'end') for (const v of c.verts) assert.equal(D.verts[v][1], 0, `${key}: a point of the orbifold lies on the axis`);
      // an open edge is glued to nothing: across it lies the tile itself
      for (const i of open) assert.ok(same(A.maps[i], I3) && D.edges[i].to === i, `${key}: open edge ${i}`);
      // a mirror is a mirror, a gluing and its partner undo each other, and a glide twice is the slide by one period
      D.edges.forEach((e, i) => {
        const M = A.maps[i];
        if (e.mirror) { assert.ok(det(M) < 0 && same(mul(M, M), I3, 1e-9), `${key}: mirror ${i}`); return; }
        if (e.open) return;
        assert.ok(same(mul(M, A.maps[e.to]), I3, 1e-9), `${key}: edges ${i} and ${e.to}`);
        assert.equal(det(M) < 0, !!e.rev, `${key}: edge ${i} turns the plane over or not`);
      });
      for (const g of A.glides) { const M = A.maps[g.i], T = mul(M, M); assert.ok(same(T, [1, 0, T[2], 0, 1, 0, 0, 0, 1], 1e-9) && near(Math.abs(T[2]), L, 1e-9), `${key}: the glide twice slides by ${T[2]}`); assert.ok(g.seg.every((p) => near(p[1], 0, 1e-12)), `${key}: the glide's axis is the frieze's`); }
    }
  }
});

test('the tiles fill the plane once: every point lies in one tile; the slides among them are the multiples of the period, along the axis', () => {
  for (const key of KEYS) {
    const L = 1.3, F = FRIEZES[key], D = friezeDomain(key, L), A = analyseOpen(D), T = tiles(D, A, { radius: 9 * L, max: 2000 });
    // (the walk from tile to tile never goes through an open edge: every tile's middle point stays by the axis)
    for (const t of T) { const p = apply(t.M, D.at); assert.ok(Math.abs(p[1]) <= D.width / 2 + 1e-9, `${key}: a tile's middle ${p[1]} off the axis`); }
    const inv_ = T.map((t) => inv(t.M));
    let seed = 12345;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let trial = 0; trial < 400; trial++) {
      const p = [(rnd() - 0.5) * 10 * L, (rnd() - 0.5) * 12 * L, 1];
      let inn = 0, edge = false;
      for (const Mi of inv_) { const q = apply(Mi, p); if (inside(D, q, 1e-7)) inn++; else if (inside(D, q, -1e-7)) edge = true; }
      if (!edge) assert.equal(inn, 1, `${key}: the point ${p[0].toFixed(3)}, ${p[1].toFixed(3)} lies in ${inn} tiles`);
    }
    // the symmetries that neither turn nor flip: slides along the axis by whole periods, each once
    const slides = T.filter((t) => near(t.M[0], 1, 1e-9) && near(t.M[4], 1, 1e-9) && near(t.M[1], 0, 1e-9)).map((t) => { assert.ok(near(t.M[5], 0, 1e-9), `${key}: a slide off the axis`); return Math.round(t.M[2] / L * 1e6) / 1e6; }).sort((a, b) => a - b);
    assert.ok(slides.length >= 9 && slides.every((s, i) => Number.isInteger(s) && (i === 0 || s === slides[i - 1] + 1)), `${key}: the slides are by ${slides.slice(0, 5).join(', ')} … periods`);
    // and how many tiles a period holds: the order of the group over its slides
    const per = T.filter((t) => { const x = apply(t.M, D.at)[0]; return x >= 0 && x < L - 1e-9; }).length;
    assert.equal(per, (F.half ? 2 : 1) / F.width, `${key}: ${per} tiles a period`);
    // every symmetry keeps the axis
    for (const t of T) assert.ok(near(t.M[3], 0, 1e-9) && near(Math.abs(t.M[4]), 1, 1e-9) && near(t.M[5], 0, 1e-9), `${key}: a symmetry moves the axis`);
  }
});

test('the print: the Classification page\'s commas on the tile, whole and inside it, none where the tile is cut off, none sharing ground with its copies', () => {
  for (const key of KEYS) {
    const L = 1, D = friezeDomain(key, L), A = analyseOpen(D), shapes = friezeDesign(D);
    assert.ok(shapes.length >= 1 && shapes.length <= 3, `${key}: ${shapes.length} commas a tile`);
    // the big comma: about the tile's middle, 0.93 of the room there
    const big = shapes[0], cx = big.pts.reduce((s, p) => s + p[0], 0) / big.pts.length, cy = big.pts.reduce((s, p) => s + p[1], 0) / big.pts.length;
    const far = Math.max(...big.pts.map((p) => Math.hypot(p[0] - D.at[0], p[1] - D.at[1])));
    assert.ok(Math.hypot(cx - D.at[0], cy - D.at[1]) < 0.35 * D.clear && near(far, 0.93 * D.clear, 1e-6), `${key}: the big comma reaches ${far} from the tile's middle, the room there being ${D.clear}`);
    for (const sh of shapes) for (const p of sh.pts) { assert.ok(inside(D, p, 1e-4 * L), `${key}: a comma leaves its tile at ${p[0].toFixed(3)}, ${p[1].toFixed(3)}`); assert.ok(Math.abs(p[1]) < 1.01 * D.width, `${key}: a comma ${p[1].toFixed(2)} off the axis`); }
    // (each comma lies inside its tile, and tiles share no ground: so no two commas of the pattern do)
    assert.equal(friezeDesign(D).length, shapes.length);
    assert.ok(A.classes.length >= 2);
  }
  // the whole strips have the one big comma, on the axis; a half strip has it a half width above
  assert.equal(friezeDesign(friezeDomain('ii', 1)).length, 1);
  assert.equal(friezeDomain('ii', 1).at[1], 0);
  assert.equal(friezeDomain('22i', 1).at[1], 0.5);
  assert.equal(friezeDomain('*22i', 1).at[1], 0.25);
});

test('what the pattern pane is given: a scale, a reach, the axis through the middle, and a fence that keeps the strip in the pane', () => {
  for (const key of KEYS) {
    const m = friezeModel(key, 1), w = m.D.width;
    assert.ok(near(m.area, w * w) && near(m.reach, 1.5 * w) && m.center[1] === 0 && near(m.center[0], w / 2), key);
    assert.equal(m.outline, false);
    assert.equal(m.design().length, friezeDesign(m.D).length);
    // the fence: a view whose axis is in the pane is left alone; one slid too far up or down is brought back, and not moved along
    const box = { halfW: 6, halfH: 3 }, lim = Math.max(AXIS_KEEP * box.halfH, box.halfH - BAND * w);
    assert.equal(m.fence([1, 0, 4.2, 0, 1, 0.3, 0, 0, 1], box), null, key);
    assert.equal(m.fence([-1, 0, -77, 0, -1, -lim + 1e-9, 0, 0, 1], box), null, key);
    assert.deepEqual(m.fence([1, 0, 4.2, 0, 1, 9, 0, 0, 1], box), [1, 0, 4.2, 0, 1, lim, 0, 0, 1], key);
    assert.deepEqual(m.fence([-1, 0, -77, 0, -1, -lim - 0.4, 0, 0, 1], box), [-1, 0, -77, 0, -1, -lim, 0, 0, 1], key);
    // in a low pane the axis still has room to move
    assert.ok(Math.max(AXIS_KEEP * 0.8, 0.8 - BAND * w) > 0.2);
    // half-turn centres are marked, each kind its own way round; an ∞ has nothing to mark
    for (const c of m.A.classes) assert.equal(!!m.markRefs[c.id], c.kind === 'cone' && c.n > 1, `${key}: class ${c.id}`);
  }
  const m = friezeModel('22i', 1), dirs = Object.values(m.markRefs).map((r) => r.dir.join());
  assert.deepEqual(dirs.sort(), ['0,1,0', '1,0,0'], '22∞: the two kinds of half-turn centre lie one along the axis and one across');
  assert.equal(friezeModel('nope', 1), null);
});

test('the page shows each of the seven, still: no longer turned away', () => {
  for (const [typed, key] of [['22∞', '22i'], ['2∞2', '22i'], ['2*∞', '2*i'], ['*∞∞', '*ii'], ['*22∞', '*22i'], ['∞∞', 'ii'], ['∞*', 'i*'], ['∞×', 'ix']]) {
    const sig = readSignature(typed), spec = stillSpec(sig), F = FRIEZES[key];
    assert.ok(spec && spec.mode === 'still' && spec.kind === 'E' && spec.frieze === key && spec.k === key && spec.label === F.label, typed);
    assert.equal(kindOf(sig), 'still');
    assert.ok(shows(sig) && whyNot(sig) === null, `${typed} is shown`);
    assert.equal(movesOf(sig), 0, `${typed} has no number of shape`);
    assert.ok(/frieze/.test(spec.note) && spec.note.includes(F.iuc) && spec.note.includes(F.step) && /period/.test(spec.note), spec.note);
    assert.equal(normalizeFamilyKey(typed), key);
    const fam = FAMILIES[key];
    assert.deepEqual(fam.featLabels, spec.featLabels);
    // the surface it is drawn as: its cone points, an ∞ among them an open end; its mirror with its corners; its crosscap
    assert.deepEqual(surfacePartsFor(key), [...F.cones.map((n) => ({ t: 'cone', n })), ...F.stars.map((corners) => ({ t: 'star', corners })), ...Array.from({ length: F.surface.x }, () => ({ t: 'x' }))]);
    // and the pattern the pane is handed
    const model = buildPatternModel({ k: key, mode: 'still', perm: [], orders: [], L: 1, tw: 0, b: 0, tau: 0, thetas: [] });
    assert.ok(model.D.frieze === key && model.fence && model.binding.length === tokensOf(sig).length, typed);
  }
  // what each character of the signature brings out: a cone point its mark, a star its mirror, a cross the glide; an ∞ nothing
  const bound = (typed) => { const sig = readSignature(typed), key = friezeKey(sig), m = friezeModel(key, 1); return friezeBinding(tokensOf(sig), m.A).map((b) => (b ? b.t + (b.role ? ':' + b.role : '') : '-')).join(' '); };
  assert.equal(bound('22∞'), 'd:cone d:cone -');
  assert.equal(bound('2∞2'), 'd:cone - d:cone');
  assert.equal(bound('*22∞'), '* d:corner d:corner -');
  assert.equal(bound('2*∞'), 'd:cone * -');
  assert.equal(bound('∞×'), '- x');
  assert.equal(bound('∞∞'), '- -');
  // the neighbours are what they were: 22∗∞ a crown with its sliders, 23∞ still, and 2∞ no pattern at all
  assert.equal(kindOf(readSignature('22*∞')), 'crown');
  assert.equal(kindOf(readSignature('23∞')), 'still');
  assert.equal(stillSpec(readSignature('23∞')).frieze, undefined);
  assert.equal(kindOf(readSignature('2∞')), null);
});
