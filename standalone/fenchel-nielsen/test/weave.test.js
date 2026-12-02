// weave.test.js — the weave (src/weave.js): a band along every short simple closed geodesic. The classes are the
// surface's own (no cut changes them), the lines are the picture's own (wherever it is walked from), and nothing
// jumps while a slider moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { weave, linesOf, bandOf, motionOf, kindOf, CUT, FADE0, MARGIN, W0, LMAX } from '../src/weave.js';
import { makeModel, parseSignature, decode, cutsOf, piecesOf, doCut, setTw, setLen, rangeOf, refresh, shift } from '../src/model.js';
import { geometry, tilesNear, stepOf, locate } from '../src/tree.js';
import { modelOf } from '../src/flat.js';
import { mul, inv, apply, mdot, reflect, matDiff, unitPt } from '../src/hyp.js';
import { rng } from './support.js';

// (two states he reported on Mon 30 Nov 2026, with long cuts and five sliders each: test/chain-steady.test.js)
const FIRST = 'k=oo33&p=bBc.0ad.cde.e1A&c=2_0.264_1_o0/2_0_2_o1/3.6_0.13428_0/2.17_-0.218_3/7.10763_-0.22626_0&a=1.703_-1.8401_-0.1832_0.5611_0_0&v=2_2.9458910147_1.0816600607_3.0690270852';
const SECOND = 'k=oo33&p=0ac.B1d.dce.beA&c=2_-0.09159_1_o0/2_0.307_2_o1/7.38466_0.5_3/7.38466_-0.054_4/7.1315_-0.402_5&a=1.703_-2.4858_-0.1832_0_0_-0.1832&v=2_0_0_-0.3288656644';

const model = (sig) => (/=/.test(sig) ? decode(sig) : makeModel(parseSignature(sig)));
const copy = (m) => refresh({ kind: m.kind, st: structuredClone(m.st) });
const nameOf = (sig) => (sig === FIRST ? 'oo33 (his first state)' : sig === SECOND ? 'oo33 (his second state)' : sig);
/** The surface with the first cut that can be made in it made, `n` times over. */
function withCuts(m, n = 1) {
  for (let k = 0; k < n; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; doCut(m, open.ends[0], open.ends[1]); }
  return m;
}
/** The same surface with its numbers moved at random: every length and every twist that is a number of the surface. */
function shaken(m, R, amount = 1) {
  const c = copy(m);
  if (c.kind === 'E') { setLen(c, 1, 1.2 + 1.6 * R(), true); setTw(c, 1, (R() - 0.5) * 0.9, true); return refresh(c); }
  for (const [id, cut] of Object.entries(c.st.cuts)) {
    if (cut.arc !== undefined) continue;                                    // (a collar's arcs are no numbers of the surface)
    setLen(c, id, Math.min(4.2, Math.max(1, cut.len * (1 + amount * (R() - 0.5) * 0.7))), true);
    if (cut.mir === undefined) setTw(c, id, amount * (R() - 0.5) * 0.9, true);
  }
  return refresh(c);
}

// ---------------------------------------------------------------------------------------------------------------
// lines of a picture, told apart whatever way round their normals are written

/** The picture's lines, each with the length of its class (which names the class whatever the cuts are). A flat line a x + b y + c = 0 is written [a, b, c]. */
function picture(m, W, R, tiles = null) {
  if (m.kind === 'E') return linesOf(m, W, null, R).map((l) => { const a = -l.t[1], b = l.t[0]; return { n: [a, b, -(a * l.p[0] + b * l.p[1])], len: W.classes[l.k].len, k: l.k }; });
  return linesOf(m, W, tiles || tilesNear(m.geo, R), R).map((l) => ({ n: l.n, len: W.classes[l.k].len, k: l.k }));
}
const reachOf = (m, l) => (m.kind === 'E' ? Math.abs(l.n[2]) : Math.asinh(Math.abs(l.n[2])));
const sameLine = (a, b, tol) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1, w = tol * (1 + Math.abs(a[2])); return Math.abs(a[0] - s * b[0]) < w && Math.abs(a[1] - s * b[1]) < w && Math.abs(a[2] - s * b[2]) < w; };
/** How many lines of A within r of the middle B does not have (the same line, of a class of the same length). */
function lacking(m, A, B, r, tol = 1e-7) {
  let lost = 0;
  for (const a of A) if (reachOf(m, a) <= r && !B.some((b) => Math.abs(b.len - a.len) < 1e-6 && sameLine(a.n, b.n, tol))) lost++;
  return lost;
}
/** How many lines are listed twice. */
function twice(A, tol = 1e-6) {
  let n = 0;
  for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) if (A[i].k === A[j].k && sameLine(A[i].n, A[j].n, tol)) n++;
  return n;
}
/** The classes of a W as two lists of lengths, the simple ones and the others, without those at the very end of what is kept (which a last digit lets in or out). */
function census(W) {
  const most = (W.cut + W.MARGIN) * W.lmin * (1 - 1e-6), simple = [], other = [];
  for (const c of W.classes) if (c.len <= most) (c.simple ? simple : other).push(c.len);
  return { simple: simple.sort((a, b) => a - b), other: other.sort((a, b) => a - b) };
}
const sameLengths = (a, b, tol = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < tol);
const lengths = (W) => W.classes.map((c) => c.len.toFixed(3)).join(' ');
const inSight = (W) => W.classes.map((c, k) => ({ c, half: bandOf(W, k).half })).filter((x) => x.half > 0);

// ---------------------------------------------------------------------------------------------------------------
// the classes

test('3333 as it starts: two simple classes 2 acosh 2 long, two 2 acosh 3.5 long, and the four in between are not simple', () => {
  // The double of the square with corners pi / 3: its side d has cosh d = 3, its diagonal cosh d = 5, and the closed
  // geodesic round two cone points of order 3 that stand d apart has cosh(l / 2) = -1/4 + 3/4 cosh d. Round two
  // neighbours: 2 acosh 2 = 2.634, the cuts PQ|RS and QR|SP. The third way to part the four, PR|QS, has no curve of
  // that length: its two shortest (the square's diagonals, slopes 1 and -1) are 2 acosh 3.5 = 3.850 long.
  const m = model('3333'), W = weave(m), side = 2 * Math.acosh(2), diag = 2 * Math.acosh(3.5);
  assert.equal(W.kind, 'H');
  assert.equal(W.capped, null);
  assert.equal(W.fresh, true);
  assert.equal(W.stale, 0);
  assert.ok(Math.abs(W.lmin - side) < 1e-9, 'lmin ' + W.lmin);
  assert.ok(sameLengths(W.classes.map((c) => c.len), [side, side, diag, diag], 1e-9), lengths(W));
  assert.ok(W.classes.every((c) => c.simple && !c.glide && !c.mirror && !c.born && !c.lost));
  // (the cut the surface starts with, hidden, is one of the two shortest)
  assert.deepEqual(W.classes.filter((c) => c.cut !== undefined).map((c) => [c.cut, c.len.toFixed(6)]), [[1, side.toFixed(6)]]);
  // the classes that are not simple, asked for: four figures of eight, cosh(l / 2) = 1/4 + 3/4 * 3, between the two pairs
  const all = weave(m, null, { simple: false }), eight = 2 * Math.acosh(2.5);
  assert.ok(sameLengths(all.classes.slice(0, 8).map((c) => c.len), [side, side, eight, eight, eight, eight, diag, diag], 1e-9), lengths(all));
  assert.deepEqual(all.classes.slice(0, 8).map((c) => c.simple), [true, true, false, false, false, false, true, true]);
});

test('lengths known otherwise: the sphere with four cusps, a handle\'s two curves, 2345', () => {
  // four cusps, the double of the ideal square: opposite sides stand acosh 3 apart, and the curve round two cusps is twice that
  const cusps = weave(model('iiii'));
  assert.ok(sameLengths(cusps.classes.slice(0, 2).map((c) => c.len), [2 * Math.acosh(3), 2 * Math.acosh(3)], 1e-9), lengths(cusps));
  assert.ok(cusps.classes.every((c) => c.simple));
  // o33: the waist, and the curve once through the handle: with no twist it is the common perpendicular of the waist's
  // two sides in their pair of pants, cosh d = (cosh(c / 2) + cosh^2(w / 2)) / sinh^2(w / 2)
  const m = model('o33'), W = weave(m), w = m.st.cuts[1].len, c = m.st.cuts[2].len;
  assert.equal(m.st.cuts[1].tw, 0);
  const through = Math.acosh((Math.cosh(c / 2) + Math.cosh(w / 2) ** 2) / Math.sinh(w / 2) ** 2);
  assert.ok(Math.abs(W.classes[0].len - w) < 1e-9 && W.classes[0].cut === 1, lengths(W));
  assert.ok(Math.abs(W.classes[1].len - through) < 1e-9, lengths(W) + ' against ' + through);
  assert.ok(W.classes.some((x) => x.cut === 2 && Math.abs(x.len - c) < 1e-9));
  // 2345: its hidden cut is the shortest, and the next is 2.623 (as the first search of these classes found it)
  const m2 = model('2345'), W2 = weave(m2);
  assert.ok(Math.abs(W2.classes[0].len - m2.st.cuts[1].len) < 1e-9 && W2.classes[0].cut === 1);
  assert.ok(Math.abs(W2.classes[0].len - 2.5357) < 1e-4 && Math.abs(W2.classes[1].len - 2.623) < 1e-3, lengths(W2));
});

test('every cut of a surface, shown or hidden, is one of its classes, and says which', () => {
  const R = rng(5);
  for (const sig of ['3333', '23456', 'o33', 'oo', '333*', '33*23', '333*4', '22*3', '33ii', '22223', FIRST]) {
    const m = shaken(model(sig), R, 0.5), W = weave(m, null, { CUT: 6, MARGIN: 0, LMAX: 7.5 });
    for (const [id, cut] of Object.entries(m.st.cuts)) {
      if (cut.len > Math.min(W.walk.L, (W.cut + W.MARGIN) * W.lmin) * (1 - 1e-6)) continue;
      const c = W.classes.find((x) => x.cut === Number(id));
      assert.ok(c && Math.abs(c.len - cut.len) < 1e-8, `${nameOf(sig)}: the cut ${id}, ${cut.len.toFixed(4)} long, among ${lengths(W)}`);
      assert.equal(c.mirror, cut.mir !== undefined, `${nameOf(sig)}: the cut ${id} is ${cut.mir !== undefined ? 'a' : 'no'} mirror`);
    }
  }
});

test('a class is kept by a word: read again, the word gives a motion that slides along the class\'s line by its length', () => {
  const R = rng(7);
  let n = 0, longest = 0;
  for (const sig of ['3333', '2345', '23456', 'o33', 'oo', '333*', '22*3', '33*23', '333*4', '22*i', '33ii', '2*2*2', 'o*2', '22223']) {
    for (const m of [model(sig), shaken(model(sig), R)]) {
      const W = weave(m, null, { simple: false });
      assert.equal(W.walk.dropped, 0, sig + ': a word that did not read back');
      for (const c of W.classes) {
        const g = motionOf(m, c);
        assert.ok(g, sig + ': the word of ' + c.key + ' closes');
        // the line is kept (a glide turns it over), and a point of it is moved by the length
        const s = c.glide ? -1 : 1, gn = apply(g, c.n), p = unitPt([c.n[2] * c.n[0], c.n[2] * c.n[1], 1 + c.n[2] * c.n[2]]);
        assert.ok(Math.hypot(gn[0] - s * c.n[0], gn[1] - s * c.n[1], gn[2] - s * c.n[2]) < 1e-7 * (1 + Math.abs(c.n[2])), `${sig}: the motion of ${c.key} keeps its line`);
        assert.ok(Math.abs(Math.acosh(Math.max(1, -mdot(p, apply(g, p)))) - c.len) < 1e-6, `${sig}: the motion of ${c.key} slides by ${c.len}`);
        // and the line is one of the class's chords of its own tile
        const list = c.chords.get(kindOf(m, c.base.y, c.base.par));
        assert.ok(list && list.some((ch) => sameLine(ch.n, c.n, 1e-7)), `${sig}: the line of ${c.key} is a chord of its tile`);
        n++; longest = Math.max(longest, c.word.length);
      }
    }
  }
  assert.ok(n > 300);
  if (process.env.SHOW) console.log('words read back:', n, 'the longest of', longest, 'steps');
});

test('tree.js stepOf: every neighbour geometry lists is made again from its name, and no two neighbours of a tile share a name', () => {
  const R = rng(11);
  let n = 0;
  for (const sig of ['3333', '2345', '23456', 'o33', 'oo', '333*', '22*3', '33*23', '333*4', '22*i', '33ii', '2*2*2', 'o*2', '22223', FIRST, SECOND]) {
    for (const m of [model(sig), shaken(model(sig), R)]) {
      const geo = m.geo;
      for (let y = 0; y < m.st.pants.length; y++) for (const par of [0, 1]) {
        const names = new Set();
        for (const r of geo.nb[y][par]) {
          const name = JSON.stringify(r.via), s = stepOf(geo, y, par, r.via);
          assert.ok(!names.has(name), `${nameOf(sig)}: two neighbours of (${y}, ${par}) are named ${name}`);
          names.add(name);
          assert.ok(s.y === r.y && s.par === r.par, `${nameOf(sig)}: ${name} from (${y}, ${par}) leads to (${r.y}, ${r.par})`);
          assert.ok(matDiff(s.M, r.M) <= 1e-12 * (1 + Math.abs(r.M[8])) && matDiff(s.Mc, r.Mc) <= 1e-12 * (1 + Math.abs(r.Mc[8])), `${nameOf(sig)}: ${name} from (${y}, ${par}) is the same motion`);
          n++;
        }
      }
    }
  }
  assert.ok(n > 500, n + ' neighbours');
});

test('every class is a motion of the pattern: it carries a tile and the tiles round it onto tiles of their kind (mirrors, crowns and cusps too)', () => {
  // (the tile under the place where a tile's centre lands must be that tile's kind, and stand as the motion says:
  // frame on frame, or turned over in its own mirror where the tile is a collar's top pants)
  const R = rng(13);
  let n = 0;
  for (const sig of ['3333', '23456', 'o33', 'oo', '333*', '22*3', '33*23', '333*4', '22*i', 'o*2', '2*2*2', '33*222', '33*2i', '33ii', '22223']) {
    for (const m of [model(sig), shaken(model(sig), R)]) {
      const geo = m.geo, st = m.st, W = weave(m, null, { simple: false });
      const top = st.pants.map((pp) => !!pp[1].twin);
      for (const c of W.classes.slice(0, 24)) {
        const g = motionOf(m, c), from = { y: c.base.y, par: c.base.par, M: geo.Ci[c.base.y] };
        const around = [{ y: c.base.y, par: c.base.par, Mc: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, ...geo.nb[c.base.y][c.base.par]];
        for (const t of around) {
          if (geo.hex[t.y].flat) continue;
          const X = mul(g, t.Mc), u = locate(geo, [X[2], X[5], X[8]], from, 60000);
          assert.ok(u, `${sig}: a tile where the tile (${t.y}, ${t.par}) lands under the class ${c.key}`);
          const U = mul(u.M, geo.C[u.y]), F = top[t.y] ? reflect(apply(geo.Ci[t.y], [1, 0, 0])) : null;
          assert.equal(kindOf(m, u.y, u.par), kindOf(m, t.y, t.par), `${sig}: the class ${c.key} carries (${t.y}, ${t.par}) onto (${u.y}, ${u.par})`);
          const off = Math.min(matDiff(X, U), F ? matDiff(X, mul(U, F)) : Infinity) / Math.max(1, Math.abs(X[8]));
          assert.ok(off < 1e-7, `${sig}: the class ${c.key} carries (${t.y}, ${t.par}) onto a tile ${off.toExponential(1)} off`);
          n++;
        }
      }
    }
  }
  assert.ok(n > 1500);
});

test('simple or not is read off the lines: a simple class has no two chords in one kind of tile that cross, and the others have', () => {
  for (const sig of ['3333', '2345', 'o33', '333*', '33*23', '22*3', '33ii']) {
    const W = weave(model(sig), null, { simple: false });
    for (const c of W.classes) {
      let cross = false;
      for (const list of c.chords.values()) for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) if (Math.abs(mdot(list[a].n, list[b].n)) < 1 - 1e-9) cross = true;
      assert.equal(c.simple, !cross, `${sig}: ${c.key}`);
    }
  }
  // a sphere with three features has no simple closed geodesic: nothing is looked for, and nothing is drawn
  for (const sig of ['237', '23i', '334']) {
    const m = model(sig), W = weave(m);
    assert.deepEqual([W.classes.length, W.lmin, W.capped, W.walk.tiles], [0, null, null, 0], sig);
    assert.deepEqual(linesOf(m, W, tilesNear(m.geo, 3), 3), []);
    assert.deepEqual(bandOf(W, 0), { half: 0, t: 0 });
    assert.equal(weave(m, W).classes.length, 0);
    // (its closed geodesics are there, and none is simple)
    const all = weave(m, null, { simple: false });
    assert.ok(all.classes.length >= 2 && all.classes.every((c) => !c.simple), sig + ': ' + lengths(all));
  }
});

// ---------------------------------------------------------------------------------------------------------------
// the surface's own: no cut changes the classes, nor a line of the picture

/** Every pair of ends of the first piece that can still be cut. */
function pairsOf(m) {
  const open = piecesOf(m).find((p) => p.ends.length >= 4), out = [];
  if (open) for (let i = 0; i < open.ends.length; i++) for (let j = i + 1; j < open.ends.length; j++) out.push([open.ends[i], open.ends[j]]);
  return out;
}

test('a Cut changes neither the classes nor one line of the picture: the same lengths, simple or not, and the same lines, whichever two features are cut round', () => {
  const R = rng(17), RAD = 3.4;
  let cuts = 0, second = 0;
  for (const sig of ['3333', '2345', '23456', 'o33', 'oo', '333*', '333*4', '33ii', '2222']) {
    for (const m of [model(sig), shaken(model(sig), R, 0.6)]) {
      for (const opts of [{}, { simple: false }]) {
        const W = weave(m, null, opts), a = census(W), before = picture(m, W, RAD);
        assert.ok(W.capped === null || W.capped === 'length', nameOf(sig) + ': ' + W.capped);
        assert.ok(before.length > 10, nameOf(sig) + ': ' + before.length + ' lines');
        let made = 0;
        for (const [x, y] of pairsOf(m)) {
          const c = copy(m);
          try { doCut(c, x, y); } catch { continue; }                      // (too long a cut, or none there: the shape is as it is)
          const V = weave(c, null, opts), b = census(V), after = picture(c, V, RAD), what = `${nameOf(sig)}, cut round ${JSON.stringify(x)} and ${JSON.stringify(y)}`;
          assert.ok(sameLengths(a.simple, b.simple) && sameLengths(a.other, b.other), `${what}: ${lengths(W)} before, ${lengths(V)} after`);
          assert.equal(lacking(c, before, after, RAD - 0.01, 1e-6) + lacking(c, after, before, RAD - 0.01, 1e-6), 0, `${what}: a line of the picture came or went`);
          // the cut is now one of the classes, by its number
          const id = cutsOf(c).at(-1).id, cls = V.classes.find((q) => q.cut === id);
          if (c.kind === 'H' && c.st.cuts[id].len <= (V.cut + V.MARGIN) * V.lmin * (1 - 1e-6)) assert.ok(cls && Math.abs(cls.len - c.st.cuts[id].len) < 1e-7, `${what}: the new cut is a class`);
          cuts++; made++;
          // and a second cut after it, where there is room for one
          if (made === 1 && !opts.simple) for (const [x2, y2] of pairsOf(c).slice(0, 3)) {
            const d = copy(c);
            try { doCut(d, x2, y2); } catch { continue; }
            const U = weave(d, null, opts), e = census(U);
            assert.ok(sameLengths(a.simple, e.simple), `${what}, then another: ${lengths(W)} before, ${lengths(U)} after`);
            assert.equal(lacking(d, before, picture(d, U, RAD), RAD - 0.01, 1e-6), 0, `${what}, then another: a line of the picture went`);
            second++;
          }
          if (made >= 4) break;
        }
        assert.ok(made >= 1, nameOf(sig) + ': no cut could be made');
      }
    }
  }
  if (process.env.SHOW) console.log('cuts compared:', cuts, 'and second cuts:', second);
  assert.ok(cuts >= 60 && second >= 6);
});

test('surfaces with three features have no cut to make: 22*3, 33*23 and 22*∞ have classes all the same (through the cone points of order 2, square to the mirror)', () => {
  for (const sig of ['22*3', '33*23', '22*i']) {
    const m = model(sig), W = weave(m);
    assert.equal(pairsOf(m).length, 0, sig);
    assert.ok(W.classes.length >= 2 && W.lmin > 0, sig + ': ' + lengths(W));
  }
  // 22*3: the shortest are glides, from a cone point of order 2 to the mirror and back (the half turn, then the mirror)
  const W = weave(model('22*3'));
  assert.ok(W.classes[0].glide && W.classes[0].simple);
  // a class along a mirror is no glide (of the two motions that slide along a mirror the plain one is kept), and
  // where there is no mirror there are no glides
  for (const sig of ['333*', 'o*', '***', '22**', '33*222', '2*2*2']) {
    const Wm = weave(model(sig), null, { simple: false });
    if (sig !== '2*2*2') assert.ok(Wm.classes.some((c) => c.mirror), sig + ' has a class along a mirror');
    for (const c of Wm.classes) if (c.mirror) assert.ok(!c.glide, sig + ': the class along a mirror, ' + c.len.toFixed(3) + ' long, is a glide');
  }
  for (const sig of ['3333', 'o33', '33ii']) assert.ok(weave(model(sig), null, { simple: false }).classes.every((c) => !c.glide && !c.mirror), sig);
  // 33*23: the neck, and the arc inside the collar, from mirror to mirror and back
  const V = weave(model('33*23'));
  assert.deepEqual(V.classes.map((c) => c.cut).sort(), [1, 2]);
});

test('22*3 against a closed formula: from a cone point of order 2 square to the mirror and back, wherever the Twist puts the cone points on the neck', (t) => {
  // The neck is l long, the mirror's corner has the angle pi/3. The neck's point opposite the corner is b from the
  // mirror, sinh b = cos(pi/6) / sinh(l/2) (a quadrilateral with three right angles); a point of the neck s further
  // along is asinh(sinh b cosh s) from it; the point under the corner has two ways down to the mirror, asinh(sinh(c) / 2)
  // long each, where c, its distance from the corner, has tanh c = cosh(l/2) tanh b. The two cone points sit half the
  // neck apart: at those two points at Twist 0 and 0.5, a quarter of the neck either side of the first at Twist 0.25.
  let worst = 0, n = 0;
  for (const l of [0.6, 1, 1.7, 2.5, 4, 5.5, 7]) {
    const b = Math.asinh(Math.cos(Math.PI / 6) / Math.sinh(l / 2)), c = Math.atanh(Math.cosh(l / 2) * Math.tanh(b));
    const near = 2 * b, far = 2 * Math.asinh(Math.sinh(c) / 2), quarter = 2 * Math.asinh(Math.sinh(b) * Math.cosh(l / 4));
    for (const tw of [0, 0.25, 0.5, -0.5, -0.25]) {
      const m = model('22*3');
      setLen(m, 1, l, true); setTw(m, 1, tw, true); refresh(m);
      const W = weave(m, null, { simple: false, CUT: 400, MARGIN: 0, LMAX: 4 }), got = W.classes.filter((x) => x.glide && x.simple).map((x) => x.len);
      const want = Math.abs(tw) === 0.25 ? [quarter, quarter] : [near, far, far].sort((x, y) => x - y), name = `22*3, the neck ${l} long, Twist ${tw}`;
      assert.ok(got.length >= want.length, name + ': ' + lengths(W));
      for (let i = 0; i < want.length; i++) { const e = Math.abs(got[i] - want[i]); if (e > worst) worst = e; assert.ok(e < 1e-9, `${name}: ${got[i]} for ${want[i]}`); n++; }
      // (the neck itself, there and back between the two cone points, is the class of its cut)
      if (l < 3.9) assert.ok(W.classes.some((x) => x.cut === 1 && x.simple && !x.glide && Math.abs(x.len - l) < 1e-9), name + ': the neck');
    }
  }
  t.diagnostic(`${n} lengths, the neck from 0.6 to 7 long: off the formula by ${worst.toExponential(1)} at most`);
});

// ---------------------------------------------------------------------------------------------------------------
// the picture's own: the same lines however the picture is walked, each once

test('the picture: the same lines whichever tile the walk sets out from and whichever pair of pants the page stands on; none twice; none missing', () => {
  const R = rng(19), RAD = 3.6;
  let total = 0;
  for (const sig of ['3333', '2345', '23456', 'o33', 'oo', '333*', '22*3', '33*23', '333*4', '22*i', '33ii', '2*2*2', '22223', SECOND]) {
    for (const m of sig === SECOND ? [model(sig)] : [model(sig), shaken(model(sig), R)]) {
      const geo = m.geo, W = weave(m), tiles = tilesNear(geo, RAD), A = picture(m, W, RAD, tiles), name = nameOf(sig);
      assert.ok(A.length > 5, name + ': ' + A.length + ' lines');
      assert.equal(twice(A), 0, name + ': a line is listed twice');
      total += A.length;
      // every line is a chord of the tiles it crosses, and every chord of a tile near the middle is listed: the slow way
      const slow = [];
      for (const t of tilesNear(geo, RAD + 0.2)) {
        const kind = kindOf(m, t.y, t.par);
        W.classes.forEach((c, k) => {
          if (!(bandOf(W, k).half > 0) || !c.chords.get(kind)) return;
          for (const ch of c.chords.get(kind)) { const n = apply(t.Mc, ch.n); if (Math.asinh(Math.abs(n[2])) <= RAD && !slow.some((l) => l.k === k && sameLine(l.n, n, 1e-6))) slow.push({ n, len: c.len, k }); }
        });
      }
      assert.equal(lacking(m, slow, A, RAD - 1e-6) + lacking(m, A, slow, RAD - 1e-6), 0, `${name}: ${A.length} lines listed, ${slow.length} the slow way`);
      // walked from another tile
      for (const q of [7, 23, 61]) {
        const from = tiles[q % tiles.length], B = picture(m, W, RAD, tilesNear(geo, RAD, { from: { y: from.y, par: from.par, M: from.M } }));
        assert.equal(twice(B), 0, name + ': a line is listed twice, walked from another tile');
        assert.equal(lacking(m, A, B, RAD - 1e-6) + lacking(m, B, A, RAD - 1e-6), 0, `${name}: walked from the tile ${q}, ${B.length} lines for ${A.length}`);
      }
      // stood on another pair of pants: the same picture, other tables
      for (let y = 0; y < m.st.pants.length; y++) {
        if (y === m.st.root || !geo.M[y]) continue;
        const st = { ...structuredClone(m.st), root: y, view: geo.M[y].slice() }, m2 = { kind: 'H', st, geo: geometry(st) };
        const B = picture(m2, W, RAD);
        assert.equal(lacking(m, A, B, RAD - 1e-6, 1e-6) + lacking(m, B, A, RAD - 1e-6, 1e-6), 0, `${name}: stood on the pants ${y}, ${B.length} lines for ${A.length}`);
        break;
      }
    }
  }
  if (process.env.SHOW) console.log('lines compared:', total);
});

test('the picture moved by a motion of the pattern is the same picture: the lines lie on themselves', () => {
  const R = rng(23), RAD = 3.2;
  let moved = 0;
  for (const sig of ['3333', '2345', 'o33', '333*', '22*3', '33*23', '333*4', '33ii']) {
    const m = shaken(model(sig), R), W = weave(m), tiles = tilesNear(m.geo, RAD), A = picture(m, W, RAD, tiles);
    for (const c of W.classes.slice(0, 3)) {
      // the class's own motion, as the picture sees it from a tile of the kind the word starts at
      const t = tiles.find((q) => q.y === c.base.y && q.par === c.base.par);
      if (!t) continue;
      const G = mul(mul(t.Mc, motionOf(m, c)), inv(t.Mc)), m2 = copy(m);
      shift(m2, G);
      const B = picture(m2, W, RAD);
      assert.equal(lacking(m, A, B, RAD - 1e-6, 1e-6) + lacking(m, B, A, RAD - 1e-6, 1e-6), 0, `${sig}: moved along the class ${c.key}, ${B.length} lines for ${A.length}`);
      moved++;
    }
  }
  assert.ok(moved >= 16);
});

// ---------------------------------------------------------------------------------------------------------------
// the band

test('bandOf: full width up to FADE0 * lmin, none from CUT * lmin on, smooth in between; t runs from 0 at lmin to 1 at CUT * lmin', () => {
  const W = weave(model('3333'));
  assert.deepEqual([W.CUT, W.MARGIN, W.W0, W.cut, W.fade0], [CUT, MARGIN, W0, CUT, FADE0]);
  const at = (x) => bandOf({ ...W, classes: [{ len: x * W.lmin }] }, 0);
  assert.deepEqual(at(1), { half: W0, t: 0 });
  assert.ok(Math.abs(at(FADE0).half - W0) < 1e-15);
  assert.ok(at(CUT).half < 1e-15);
  assert.equal(at(CUT + 0.1).half, 0);
  assert.ok(Math.abs(at((FADE0 + CUT) / 2).half - W0 / 2) < 1e-12);
  assert.ok(Math.abs(at(CUT).t - 1) < 1e-12 && at(CUT + 0.1).t === 1 && Math.abs(at(1.45).t - 0.5) < 1e-12);
  // no step anywhere, and no faster than 1.5 W0 over the fading stretch
  let worst = 0;
  for (let x = 1, prev = at(1); x <= CUT + 0.1; x += 1e-3) { const b = at(x); assert.ok(b.half <= prev.half + 1e-15 && b.t >= prev.t - 1e-15); worst = Math.max(worst, prev.half - b.half); prev = b; }
  assert.ok(worst <= 1.5 * W0 * 1e-3 / (CUT - FADE0) * 1.001, 'the steepest step ' + worst);
  // a class that is lost, or none: no band
  assert.deepEqual(bandOf({ ...W, classes: [{ len: W.lmin, lost: true }] }, 0), { half: 0, t: 0 });
  assert.deepEqual(bandOf(W, 99), { half: 0, t: 0 });
  // the shortest class is at full width, the classes kept beyond CUT have none
  const V = weave(model('o33'));
  assert.equal(bandOf(V, 0).half, W0);
  assert.ok(V.classes.some((c, k) => c.len > CUT * V.lmin && bandOf(V, k).half === 0), 'o33 keeps classes beyond what is in sight: ' + lengths(V));
  assert.ok(V.classes.every((c) => c.len <= (CUT + MARGIN) * V.lmin * (1 + 1e-6)));
});

// ---------------------------------------------------------------------------------------------------------------
// under the sliders

/**
 * One slider from end to end in `steps` steps: the weave is kept by its words at every step (weave(m, W)), and looked
 * for anew whenever it says it is stale (W.stale >= 1). At every step: the classes of a refresh are those before it,
 * in their order; a kept class's length moves by no more than 4 times the slider's step, and its line (in its tile's
 * own frame) by no more than 6 times; neither moves by fits and starts (a step's move differs from the last step's by
 * little: a jump would stand out); a band's width follows its length over lmin; no class comes into the weave wider
 * than 0.3 W0, and none leaves it with any width. Every `every` steps the kept weave is held against one looked for
 * anew: the same classes in sight, of the same lengths to 1e-9.
 */
function sweep(m, id, what, { steps = 200, every = 10, th = 1 } = {}) {
  const r = rangeOf(m), a = what === 'tw' ? -0.5 : r.lo, b = what === 'tw' ? 0.5 : r.hi, tag = `cut ${id} ${what}`;
  const set = (v) => (what === 'tw' ? setTw(m, id, v) : setLen(m, id, v));
  const lenOf = () => (m.kind === 'E' ? m.st.len : m.st.cuts[id].len);
  const out = { walks: 0, len: 0, line: 0, half: 0, bend: 0, bendLine: 0, born: 0, kept: 0, lmin: [Infinity, 0], stale: 0, compared: 0, capped: 0 };
  set(a);
  const table = (V) => new Map(V.classes.map((c, k) => [c.key, { c, half: bandOf(V, k).half, x: c.len / V.lmin }]));
  let W = weave(m), was = table(W), v0 = a, cutWas = W.cut, unitWas = 0;
  for (let i = 1; i <= steps; i++) {
    const v1 = a + ((b - a) * i) / steps;
    set(v1);
    const unit = what === 'tw' ? Math.abs(v1 - v0) * lenOf() : Math.abs(v1 - v0), keys = W.classes.map((c) => c.key);
    W = weave(m, W);
    // (2222 has no search: its list is made anew each time, and a class's name is its lattice vector)
    if (m.kind === 'H') assert.deepEqual(W.classes.map((c) => c.key), keys, `${tag}, step ${i}: a refresh keeps the classes and their order`);
    assert.equal(W.fresh, m.kind === 'E');
    out.stale = Math.max(out.stale, W.stale);
    if (W.stale >= th) { W = weave(m, null, { was: W }); out.walks++; assert.equal(W.stale, 0); }
    if (W.capped) out.capped++;
    const now = table(W);
    out.kept = Math.max(out.kept, W.classes.length); out.lmin = [Math.min(out.lmin[0], W.lmin), Math.max(out.lmin[1], W.lmin)];
    for (const [key, q] of now) {
      const p = was.get(key);
      if (!p) {
        // new to the weave: found by this step's search. It may have no width yet, or little
        assert.ok(q.half <= 0.3 * W0, `${tag}, step ${i} (${v1.toFixed(4)}): the class ${key}, ${q.c.len.toFixed(4)} long, comes into the weave ${(q.half / W0).toFixed(2)} W0 wide`);
        if (q.c.born) out.born++;
        continue;
      }
      assert.ok(!q.c.lost, `${tag}, step ${i}: the class ${key} is lost`);
      const dl = q.c.len - p.c.len;
      assert.ok(Math.abs(dl) <= 4 * unit + 1e-9, `${tag}, step ${i} (${v1.toFixed(4)}): the class ${key} is ${p.c.len.toFixed(5)} then ${q.c.len.toFixed(5)} long, for a step of ${unit.toFixed(5)}`);
      out.len = Math.max(out.len, Math.abs(dl) / unit);
      const sameWord = m.kind === 'H' && p.c.base.y === q.c.base.y && p.c.base.par === q.c.base.par && p.c.word.length === q.c.word.length && p.c.word.every((s, j) => s === q.c.word[j]);
      let dn = null;
      if (sameWord) {
        dn = [q.c.n[0] - p.c.n[0], q.c.n[1] - p.c.n[1], q.c.n[2] - p.c.n[2]];
        const d = Math.hypot(dn[0], dn[1], dn[2]) / (1 + Math.abs(q.c.n[2]));
        assert.ok(d <= 6 * unit + 1e-9, `${tag}, step ${i} (${v1.toFixed(4)}): the line of ${key} moves by ${d.toFixed(5)}, for a step of ${unit.toFixed(5)}`);
        out.line = Math.max(out.line, d / unit);
      }
      // by fits and starts? this step's move against the last step's (the steps of the slider are equal)
      if (p.dl !== undefined && Math.abs(unit - unitWas) < 1e-9 + 1e-6 * unit) {
        const bend = Math.abs(dl - p.dl);
        assert.ok(bend <= BEND * unit * unit + 1e-9, `${tag}, step ${i} (${v1.toFixed(4)}): the length of ${key} moved by ${p.dl.toExponential(3)}, then by ${dl.toExponential(3)}: a jump`);
        out.bend = Math.max(out.bend, bend / (unit * unit));
        if (dn && p.dn) {
          const bn = Math.hypot(dn[0] - p.dn[0], dn[1] - p.dn[1], dn[2] - p.dn[2]) / (1 + Math.abs(q.c.n[2]));
          assert.ok(bn <= BEND * unit * unit + 1e-9, `${tag}, step ${i} (${v1.toFixed(4)}): the line of ${key} moved by fits and starts (${bn.toExponential(3)} for a step of ${unit.toFixed(5)})`);
          out.bendLine = Math.max(out.bendLine, bn / (unit * unit));
        }
      }
      q.dl = dl; q.dn = dn;
      // the band follows the length over lmin (where the rule's CUT stood still)
      const dh = Math.abs(q.half - p.half);
      if (Math.abs(W.cut - cutWas) < 1e-12) assert.ok(dh <= (1.5 * W0 / (W.cut - W.fade0)) * Math.abs(q.x - p.x) * 1.001 + 1e-12, `${tag}, step ${i}: the band of ${key} moves by ${(dh / W0).toFixed(4)} W0 while its length over lmin moves by ${Math.abs(q.x - p.x).toFixed(5)}`);
      out.half = Math.max(out.half, dh / W0);
    }
    // none leaves the weave with any width
    for (const [key, p] of was) if (!now.has(key)) assert.ok(p.half <= 0.02 * W0, `${tag}, step ${i} (${v1.toFixed(4)}): the class ${key}, ${(p.half / W0).toFixed(2)} W0 wide, is gone from the weave`);
    if (i % every === 0) {
      const F = weave(m), x = inSight(W).map((q) => q.c.len).sort((p, q) => p - q), y = inSight(F).map((q) => q.c.len).sort((p, q) => p - q);
      assert.ok(Math.abs(W.lmin - F.lmin) < 1e-9, `${tag}, step ${i}: lmin ${W.lmin} kept, ${F.lmin} anew`);
      assert.ok(sameLengths(x, y, 1e-9), `${tag}, step ${i} (${v1.toFixed(4)}): in sight, kept ${x.map((v) => v.toFixed(4)).join(' ')}; anew ${y.map((v) => v.toFixed(4)).join(' ')}`);
      assert.equal(W.cut, F.cut);
      out.compared++;
    }
    was = now; v0 = v1; cutWas = W.cut; unitWas = unit;
  }
  return out;
}
/** A step's move may differ from the last step's by this much, times the step squared: three times the most these surfaces show. A jump of 0.02 in a length would stand out. */
const BEND = 20;
const line = (name, tag, o) => `${name} ${tag}: ${o.walks} searches, kept <= ${o.kept}, lmin ${o.lmin[0].toFixed(3)}..${o.lmin[1].toFixed(3)}; per unit of the slider: length ${o.len.toFixed(2)}, line ${o.line.toFixed(2)}, bend ${o.bend.toFixed(1)} and ${o.bendLine.toFixed(1)}; a band by <= ${o.half.toFixed(3)} W0 a step; born ${o.born}; stale <= ${o.stale.toFixed(2)}; ${o.compared} held against a new search`;

/** Every slider of a state, end to end. */
function sweepAll(t, sig, cuts = 0, opts = {}) {
  const m0 = withCuts(model(sig), cuts), shown = cutsOf(m0);
  assert.ok(shown.length > 0, nameOf(sig) + ' has a slider');
  let n = 0;
  for (const cut of shown) for (const what of ['tw', 'len']) {
    if (what === 'tw' && cut.mir !== undefined) continue;                   // (a mirror has no twist)
    const o = sweep(copy(m0), cut.id, what, opts);
    t.diagnostic(line(nameOf(sig), `cut ${cut.id} ${what}`, o));
    n++;
  }
  return n;
}

test('under every Twist and every Length nothing jumps: cone points (3333, 2345, 23456 with two cuts)', (t) => {
  assert.equal(sweepAll(t, '3333', 1), 2);
  assert.equal(sweepAll(t, '2345', 1), 2);
  assert.equal(sweepAll(t, '23456', 2), 4);
});

test('under every Twist and every Length nothing jumps: handles (o33 with a cut, oo), cusps (33∞∞), 2223', (t) => {
  assert.equal(sweepAll(t, 'o33', 1), 4);
  assert.equal(sweepAll(t, 'oo'), 4);
  assert.equal(sweepAll(t, '33ii', 1), 2);
  assert.equal(sweepAll(t, '2223', 1), 2);
});

test('under every Twist and every Length nothing jumps: a mirror (333*), crowns (22*3, 33*23, 22*∞, 333*4)', (t) => {
  assert.equal(sweepAll(t, '333*', 1), 3);
  assert.equal(sweepAll(t, '22*3'), 2);
  assert.equal(sweepAll(t, '33*23'), 2);
  assert.equal(sweepAll(t, '22*i'), 2);
  assert.equal(sweepAll(t, '333*4'), 2);
});

test('under every Twist and every Length nothing jumps: his two states of oo33, with cuts 7 long', (t) => {
  assert.equal(sweepAll(t, FIRST), 6);
  assert.equal(sweepAll(t, SECOND), 10);
});

test('2222: under its Twist and its Length nothing jumps, and a class keeps its name', (t) => {
  assert.equal(sweepAll(t, '2222', 1), 2);
});

test('a search that comes late says what it found late: born, to be faded in; the others keep their names', () => {
  // 3333, its cut twisted from -0.5 to -0.25 with no search on the way: far beyond what W.stale allows
  const m = withCuts(model('3333')), id = cutsOf(m)[0].id;
  setTw(m, id, -0.5);
  let W = weave(m);
  const names = new Set(W.classes.map((c) => c.key));
  for (let i = 1; i <= 50; i++) { setTw(m, id, -0.5 + i * 0.005); W = weave(m, W); }
  assert.ok(W.stale > 4, 'stale ' + W.stale);
  assert.deepEqual(new Set(W.classes.map((c) => c.key)), names);
  const F = weave(m), late = inSight(F).length - inSight(W).length;
  assert.ok(late >= 1, `in sight: ${inSight(W).length} kept, ${inSight(F).length} anew`);
  const N = weave(m, null, { was: W });
  assert.equal(N.fresh, true);
  assert.equal(N.stale, 0);
  assert.ok(sameLengths(inSight(N).map((q) => q.c.len), inSight(F).map((q) => q.c.len), 1e-9));
  const born = N.classes.filter((c) => c.born);
  assert.equal(born.length, late, 'born: ' + born.map((c) => c.len.toFixed(4)).join(' '));
  for (const c of born) assert.ok(!names.has(c.key) && !W.classes.some((w) => Math.abs(w.len - c.len) < 1e-9 && w.key === c.key));
  // the classes it knew keep their names, whatever word the new search wrote for them
  for (const q of inSight(W)) assert.ok(N.classes.some((c) => c.key === q.c.key && Math.abs(c.len - q.c.len) < 1e-9 && !c.born), 'the class ' + q.c.key + ' keeps its name');
  // a refresh carries the mark on, and the next search takes it off
  setTw(m, id, -0.249);
  const N2 = weave(m, N);
  assert.deepEqual(N2.classes.map((c) => c.born), N.classes.map((c) => c.born));
  assert.ok(weave(m, null, { was: N2 }).classes.every((c) => !c.born));
  // weave(m, prev, { full: true }) is the same search
  assert.deepEqual(weave(m, N2, { full: true }).classes.map((c) => c.key).sort(), weave(m, null, { was: N2 }).classes.map((c) => c.key).sort());
});

test('several sliders moved at once, at random: while W.stale is under 1 the kept weave shows what a new search shows', (t) => {
  const R = rng(29);
  let trials = 0, most = 0;
  for (const sig of ['3333', '2345', 'o33', '23456', '333*4', '22*3', FIRST]) {
    const m0 = shaken(withCuts(model(sig), sig === FIRST ? 0 : 1), R, 0.5), W0_ = weave(m0);
    for (let k = 0; k < 12; k++) {
      // a random direction over every number of the surface; go along it as far as the weave stays fresh
      const m = copy(m0), dir = Object.entries(m.st.cuts).filter(([, c]) => c.arc === undefined).map(([id, c]) => ({ id, dl: (R() - 0.5) * 0.5, dt: c.mir === undefined ? (R() - 0.5) * 0.25 : 0, len: c.len, tw: c.tw }));
      let W = W0_, last = null;
      for (let s = 1; s <= 40; s++) {
        for (const d of dir) { setLen(m, d.id, d.len + (d.dl * s) / 40, true); setTw(m, d.id, d.tw + (d.dt * s) / 40, true); }
        refresh(m);
        const V = weave(m, W);
        if (V.stale >= 1) break;
        W = V; last = s;
      }
      if (last === null) continue;
      for (const d of dir) { setLen(m, d.id, d.len + (d.dl * last) / 40, true); setTw(m, d.id, d.tw + (d.dt * last) / 40, true); }
      refresh(m);
      const F = weave(m), x = inSight(W).map((q) => q.c.len).sort((p, q) => p - q), y = inSight(F).map((q) => q.c.len).sort((p, q) => p - q);
      assert.ok(sameLengths(x, y, 1e-9), `${nameOf(sig)}, trial ${k}, stale ${W.stale.toFixed(2)}: in sight, kept ${x.map((v) => v.toFixed(4)).join(' ')}; anew ${y.map((v) => v.toFixed(4)).join(' ')}`);
      trials++; most = Math.max(most, W.stale);
    }
  }
  t.diagnostic(`${trials} random moves of every number at once, up to stale ${most.toFixed(2)}`);
  assert.ok(trials >= 60);
});

// ---------------------------------------------------------------------------------------------------------------
// where less is shown than the rule asks

test('a surface whose shortest class is long: the search stops at LMAX, and what is in sight ends at LMAX - MARGIN * lmin, moving with lmin', () => {
  // 555555 as it starts: lmin 4.336, and (CUT + MARGIN) * lmin is 9.1, beyond LMAX
  const m = model('555555'), W = weave(m);
  assert.ok(W.lmin * (CUT + MARGIN) > LMAX);
  assert.equal(W.capped, 'length');
  assert.ok(Math.abs(W.cut - (LMAX / W.lmin - MARGIN)) < 1e-12 && W.cut < CUT && W.fade0 < FADE0 && W.fade0 > 1);
  assert.ok(Math.abs(W.walk.L - LMAX) < 1e-9);
  assert.ok(W.classes.every((c) => c.len <= LMAX * (1 + 1e-6)));
  assert.ok(W.classes.every((c, k) => (bandOf(W, k).half > 0) === (c.len < W.cut * W.lmin)));
  // the same rule under a refresh: the CUT in force follows lmin, with no search
  const id = Object.keys(m.st.cuts)[0];
  setLen(m, id, m.st.cuts[id].len * 0.97);
  const V = weave(m, W);
  assert.equal(V.fresh, false);
  assert.ok(Math.abs(V.cut - Math.min(CUT, LMAX / V.lmin - MARGIN)) < 1e-12);
  // asked for with a lower LMAX, any surface shows it: 3333 with LMAX 5
  const m3 = model('3333'), W3 = weave(m3, null, { LMAX: 5 });
  assert.equal(W3.capped, 'length');
  assert.ok(Math.abs(W3.cut - (5 / W3.lmin - MARGIN)) < 1e-12);
  assert.ok(sameLengths(W3.classes.map((c) => c.len), [2 * Math.acosh(2), 2 * Math.acosh(2), 2 * Math.acosh(3.5), 2 * Math.acosh(3.5)], 1e-9));
  // (and the options stay with the weave: a refresh, and a search that is given the weave before, keep LMAX 5)
  assert.equal(weave(m3, W3).opt.LMAX, 5);
  assert.equal(weave(m3, null, { was: W3 }).opt.LMAX, 5);
});

test('caps that are no rule of the surface say so: more classes than maxClasses, more tiles than maxTiles', () => {
  const m = model('23456'), W = weave(m);
  assert.equal(W.capped, null);
  const few = weave(m, null, { maxClasses: 3 });
  assert.equal(few.capped, 'classes');
  assert.equal(few.classes.length, 3);
  assert.ok(sameLengths(few.classes.map((c) => c.len), W.classes.slice(0, 3).map((c) => c.len), 1e-9));
  assert.ok(few.cut < CUT && few.classes.every((c, k) => c.len <= (few.cut + MARGIN) * few.lmin * (1 + 1e-9) || bandOf(few, k).half === 0));
  const tiny = weave(m, null, { maxTiles: 40 });
  assert.equal(tiny.capped, 'tiles');
});

// ---------------------------------------------------------------------------------------------------------------
// 2222

test('2222: the classes are the primitive vectors of the lattice, their lines run through the cone points, one through each', () => {
  const R = rng(31), RAD = 5;
  for (let k = 0; k < 6; k++) {
    const m = k === 0 ? model('2222') : shaken(model('2222'), R), W = weave(m), f = modelOf(m.st);
    assert.equal(W.kind, 'E');
    assert.deepEqual([W.stale, W.capped, W.fresh], [0, null, true]);
    // (a W made from another keeps its options, as in the hyperbolic plane: its width, its lines half way)
    { const wide = weave(m, null, { W0: 0.055, between: true }); assert.deepEqual([weave(m, wide).W0, weave(m, null, { was: wide }).W0, weave(m, wide).opt.between, weave(m, wide, { W0: 0.04 }).W0, W.W0], [0.055, 0.055, true, 0.04, W0]); }
    // every class is a v1 + b v2 with a, b coprime; the shortest is lmin; all up to (CUT + MARGIN) * lmin are there
    const byHand = [];
    for (let a = -9; a <= 9; a++) for (let b = -9; b <= 9; b++) {
      const g = (x, y) => (y ? g(y, x % y) : Math.abs(x));
      if ((a > 0 || (a === 0 && b > 0)) && g(a, b) === 1) byHand.push(Math.hypot(a * f.v1[0] + b * f.v2[0], a * f.v1[1] + b * f.v2[1]));
    }
    byHand.sort((p, q) => p - q);
    assert.ok(Math.abs(W.lmin - byHand[0]) < 1e-12);
    assert.ok(sameLengths(census(W).simple, byHand.filter((v) => v <= (CUT + MARGIN) * W.lmin * (1 - 1e-6)), 1e-9), lengths(W));
    for (const c of W.classes) { const [a, b] = c.key.split(',').map(Number); assert.ok(Math.abs(Math.hypot(a * f.v1[0] + b * f.v2[0], a * f.v1[1] + b * f.v2[1]) - c.len) < 1e-12); }
    assert.equal(W.classes.find((c) => c.cut === 1).key, '1,0');
    // the lines, in the picture: each runs through a cone point, and through each cone point near the middle runs one of each class in sight
    const lines = linesOf(m, W, null, RAD), cones = [];
    for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) for (const p of f.pts) { const q = apply(m.st.view, [p[0] + i * f.v1[0] + j * f.v2[0], p[1] + i * f.v1[1] + j * f.v2[1], 1]); if (Math.hypot(q[0], q[1]) < RAD + 3) cones.push(q); }
    const off = (l, q) => Math.abs(-l.t[1] * (q[0] - l.p[0]) + l.t[0] * (q[1] - l.p[1]));
    for (const l of lines) {
      assert.ok(Math.abs(Math.hypot(l.t[0], l.t[1]) - 1) < 1e-12 && Math.hypot(l.p[0], l.p[1]) <= RAD + 1e-9 && Math.abs(l.p[0] * l.t[0] + l.p[1] * l.t[1]) < 1e-9, 'a line is given by the foot of the middle on it and a unit direction');
      assert.ok(cones.some((q) => off(l, q) < 1e-9), 'a line of the class ' + W.classes[l.k].key + ' runs through a cone point');
    }
    const sight = inSight(W).length;
    for (const q of cones) if (Math.hypot(q[0], q[1]) < RAD - 2) assert.equal(lines.filter((l) => off(l, q) < 1e-9).length, sight, 'one line of each class through a cone point');
    assert.equal(twice(picture(m, W, RAD)), 0);
    // with `between`: the same lines, each moved half way to the next (where the page draws the cut of 2222)
    const B = weave(m, null, { between: true }), mid = linesOf(m, B, null, RAD);
    for (const l of mid.slice(0, 40)) {
      const near = cones.map((q) => off(l, q)).sort((p, q) => p - q)[0], step = W.D / (2 * B.classes[l.k].len);
      assert.ok(Math.abs(near - step / 2) < 1e-9, 'a line between the rows is half a step from the nearest cone point');
    }
    // a refresh is the same list under the same names
    assert.deepEqual(weave(m, W).classes.map((c) => c.key), W.classes.map((c) => c.key));
  }
});

// ---------------------------------------------------------------------------------------------------------------
// at the ends of the sliders, and beyond them

/** The surface with every one of its numbers set: lens[j], tws[j] for its j-th cut (a mirror has no twist). */
function setAll(m0, ids, lens, tws) {
  const m = copy(m0);
  ids.forEach((id, j) => { setLen(m, id, lens[j], true); if (m.st.cuts[id].mir === undefined) setTw(m, id, tws[j], true); });
  return refresh(m);
}
const numbersOf = (m) => Object.keys(m.st.cuts).filter((id) => m.st.cuts[id].arc === undefined);

test('the corners of the sliders (every Length at 0.6, 2.5 or 7, every Twist at an end or in between): a search is as quick as anywhere, gives nothing up and runs into no cap', (t) => {
  const LENS = [0.6, 2.5, 7], TWS = [[0, 0, 0, 0, 0, 0], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [-0.5, 0.5, -0.5, 0.5, -0.5, 0.5], [0.37, -0.21, 0.11, -0.43, 0.29, 0.05]];
  let cases = 0, slowest = 0, where = '', round = 0, rough = 0;
  for (const [sig, cuts] of [['3333', 0], ['2345', 1], ['23456', 2], ['o33', 1], ['oo', 0], ['33ii', 1], ['333*', 1], ['333*4', 0], ['22*3', 0], ['22*i', 0], ['oo33', 0], ['22**', 0], ['***', 0], ['2*2*2', 0], ['o*', 0], ['iiii', 1], ['22223', 1]]) {
    const m0 = withCuts(model(sig), cuts), ids = numbersOf(m0), n = LENS.length ** ids.length * TWS.length, step = Math.max(1, n / 16);
    for (let q = 0; q < n; q += step) {
      const code = Math.floor(q), tw = TWS[code % TWS.length];
      let c = Math.floor(code / TWS.length);
      const m = setAll(m0, ids, ids.map(() => { const v = LENS[c % LENS.length]; c = Math.floor(c / LENS.length); return v; }), ids.map((id, j) => tw[j % 6]));
      const name = `${sig} at ${ids.map((id) => m.st.cuts[id].len + '/' + m.st.cuts[id].tw).join(' ')}`;
      const t0 = performance.now(), W = weave(m), ms = performance.now() - t0;
      assert.equal(W.walk.dropped, 0, name + ': motions given up');
      assert.ok(W.capped === null || W.capped === 'length', name + ': capped, ' + W.capped);
      assert.ok(W.walk.round < 1500, name + ': ' + W.walk.round + ' tiles round one tile');
      assert.ok(ms < 500, name + ': a search took ' + ms.toFixed(0) + ' ms');
      // (what a class keeps is what its word gives: a refresh at the same numbers changes nothing at all)
      const V = weave(m, W);
      assert.ok(V.classes.every((x, k) => !x.lost && x.len === W.classes[k].len && x.n.every((v, i) => v === W.classes[k].n[i])), name + ': a refresh at the same numbers');
      cases++; round = Math.max(round, W.walk.round); rough = Math.max(rough, W.walk.rough);
      if (ms > slowest) { slowest = ms; where = name; }
    }
  }
  t.diagnostic(`${cases} corners: the slowest search ${slowest.toFixed(1)} ms (${where}); ${round} tiles round one tile at most; geometry's steps exact to ${rough.toExponential(1)} at worst`);
  assert.ok(cases > 150);
});

test('far beyond the sliders (a cut 11 or 13 long, or 0.05) geometry\'s steps are rough: a search still ends at once, and says how rough they were', (t) => {
  let cases = 0, slowest = 0, where = '', roughest = 0, cut = 0;
  for (const [sig, cuts] of [['3333', 0], ['2345', 1], ['o33', 0], ['oo', 0], ['333*', 1], ['22*3', 0], ['23456', 2], ['33ii', 1], ['22*i', 0]]) {
    const m0 = withCuts(model(sig), cuts), ids = numbersOf(m0), calm = weave(m0).walk.rough;
    assert.ok(calm < 1e-11, sig + ' as it starts: exact to ' + calm.toExponential(1));
    for (const id of ids) for (const len of [0.05, 11, 13]) for (const tw of [0, 0.37]) {
      const m = copy(m0);
      setLen(m, id, len, true); if (m.st.cuts[id].mir === undefined) setTw(m, id, tw, true); refresh(m);
      const name = `${sig}, cut ${id} at ${len}/${tw}`, t0 = performance.now(), W = weave(m), ms = performance.now() - t0;
      assert.ok(ms < 2000, name + ': a search took ' + ms.toFixed(0) + ' ms');
      assert.ok([null, 'length', 'tiles', 'classes'].includes(W.capped), name);
      assert.ok(Number.isFinite(W.walk.rough) && W.walk.rough >= 0, name);
      assert.ok(W.classes.every((c, k) => c.len > 0 && (k === 0 || c.len >= W.classes[k - 1].len)), name + ': ' + lengths(W));
      // a refresh, and the lines of a small picture, there
      const V = weave(m, W), lines = linesOf(m, V, tilesNear(m.geo, 2, { max: 3000 }), 2);
      assert.equal(V.classes.length, W.classes.length, name);
      assert.ok(lines.every((l) => l.n.every(Number.isFinite) && V.classes[l.k]), name);
      cases++; roughest = Math.max(roughest, W.walk.rough);
      if (W.capped === 'tiles' || W.capped === 'classes') cut++;
      if (ms > slowest) { slowest = ms; where = name; }
    }
  }
  t.diagnostic(`${cases} states: the slowest search ${slowest.toFixed(0)} ms (${where}); cut short in ${cut}; geometry's steps exact to ${roughest.toExponential(1)} at worst`);
  // the same class is not listed twice where the numbers are rough: 3333 with its cut 13 long has one shortest class, 0.155 long
  { const m = model('3333'); setLen(m, 1, 13, true); setTw(m, 1, 0, true); refresh(m); const W = weave(m); assert.ok(Math.abs(W.lmin - 0.1553) < 1e-3 && W.classes.filter((c) => c.len < 1.01 * W.lmin).length === 1, lengths(W)); }
  // the motions round a cusp are no classes, however rough: 33∞∞ with its cut 12 long (they came out 0.0014 long and more before they were told by where their lines lie)
  { const m = withCuts(model('33ii')); setLen(m, 1, 12, true); setTw(m, 1, 0.37, true); refresh(m); const W = weave(m, null, { simple: false }); assert.ok(W.lmin > 3 && W.walk.dropped === 0, lengths(W)); }
  // a first pass that is cut short is made again only as far as the rule needs, and is then whole: 22*3 with its cut 13 long has
  // a class 0.0052 long (from the cone point to the mirror and back: 2 asinh(cos(pi/6) / sinh(6.5)), see the test of 22*3
  // above), and thousands of tiles within 1.6 of a tile. So far out a length is good to two digits or three.
  { const m = model('22*3'); setLen(m, 1, 13, true); refresh(m); const W = weave(m), exact = 2 * Math.asinh(Math.cos(Math.PI / 6) / Math.sinh(6.5)); assert.ok(W.capped === null && W.walk.passes >= 2 && W.walk.L < 0.05 && Math.abs(W.lmin / exact - 1) < 0.05 && W.classes[0].glide, `${W.capped}, ${W.walk.passes} passes to ${W.walk.L}: ${W.lmin} for ${exact}`); }
});

test('numbers that make no sense together (a cut 0.05 long beside one 13 long): a search is cut short and says so, in a fraction of a second, and so are the lines of a picture', (t) => {
  let slowest = 0, where = '', n = 0;
  for (const [sig, cuts, lens] of [['333*4', 0, [0.05, 13]], ['333*4', 0, [13, 0.05]], ['oo33', 0, [13, 0.05, 13, 0.05, 0.05]], ['o33', 1, [13, 0.05]], ['22**', 0, [0.05, 10, 13]], ['***', 0, [13, 0.05, 0.05]], ['oo', 0, [13, 13, 0.05]], ['22223', 1, [13, 0.05]]]) {
    for (const tw of [0, 0.5, -0.21]) {
      const m0 = withCuts(model(sig), cuts), ids = numbersOf(m0), m = setAll(m0, ids, ids.map((id, j) => lens[j % lens.length]), ids.map((id, j) => (j % 2 ? -tw : tw)));
      const name = `${sig} at ${ids.map((id) => m.st.cuts[id].len + '/' + m.st.cuts[id].tw).join(' ')}`, t0 = performance.now(), W = weave(m), ms = performance.now() - t0;
      assert.ok(ms < 3000, name + ': a search took ' + ms.toFixed(0) + ' ms');
      assert.ok([null, 'length', 'tiles', 'classes'].includes(W.capped) && W.classes.length <= 240, name);
      const V = weave(m, W);
      assert.equal(V.classes.length, W.classes.length, name);
      n++;
      if (ms > slowest) { slowest = ms; where = `${name}: ${W.classes.length} kept, ${W.capped === null ? 'whole' : 'cut short (' + W.capped + ')'}, steps exact to ${W.walk.rough.toExponential(1)}`; }
    }
  }
  t.diagnostic(`${n} states: the slowest search ${slowest.toFixed(0)} ms (${where})`);
  // The lines of a picture, handed what tilesNear hands over there: the same tiles over and over, each a little off.
  // An honest picture of 3333, every tile of it many times, turned by a little more each time: by so little that the
  // copies of a line fall in a cell or two of the list (a cell lets go of a line from the 65th copy on), or by more
  // (the list stops at 150 000 lines). Either way it says that it is not the picture.
  const m = model('3333'), W = weave(m);
  for (const [R, copies, by, why] of [[4, 100, 2e-6, 'one line over and over'], [6.6, 100, 3e-5, 'too many lines']]) {
    const honest = tilesNear(m.geo, R), whole = linesOf(m, W, honest, R), doubled = [];
    assert.ok(!whole.capped && whole.length > 150, `${whole.length} lines within ${R}`);
    for (let k = 0; k < copies; k++) { const c = Math.cos(by * k), sn = Math.sin(by * k), turn = [c, -sn, 0, sn, c, 0, 0, 0, 1]; for (const tile of honest) doubled.push({ y: tile.y, par: tile.par, M: mul(turn, tile.M) }); }
    const t0 = performance.now(), many = linesOf(m, W, doubled, R), ms = performance.now() - t0;
    assert.equal(many.capped, true, why);
    assert.ok(many.length <= 150000 + 400 && many.length < copies * whole.length && ms < 1500, `${why}: ${many.length} lines in ${ms.toFixed(0)} ms`);
    t.diagnostic(`${why}: ${honest.length} tiles within ${R}, each ${copies} times over, turned by ${by} more each time: ${many.length} lines for the picture's ${whole.length}, marked as cut short, in ${ms.toFixed(0)} ms`);
  }
});

test('no class goes deeper into a cusp than its horocycle of length sech(len / 2): what tells a class from a motion that keeps the cusp', (t) => {
  let pairs = 0, least = Infinity, where = '';
  for (const sig of ['23i', '33ii', 'iiii', '22*i', 'o3i', '3ii*']) {
    const R = rng(77);
    for (let k = 0; k < 2; k++) {
      const m = k ? shaken(withCuts(model(sig), k), R) : model(sig), geo = m.geo, W = weave(m, null, { simple: false, CUT: 8, MARGIN: 0, LMAX: 6.2 }), seen = new Map();
      assert.ok(W.classes.length > 5, sig);
      for (const c of W.classes) {
        // every cusp point round the class's tile, in that tile's frame: X is scaled so that its horocycle of length 1 is -<p, X> = 1
        const key = c.base.y + '.' + c.base.par;
        if (!seen.has(key)) {
          const list = [];
          for (const tile of tilesNear(geo, 3.5, { from: { y: c.base.y, par: c.base.par, M: geo.Ci[c.base.y] }, max: 4000 })) for (const e of geo.hc[tile.y].end) if (e.kind === 'cusp') list.push(apply(tile.Mc || mul(tile.M, geo.C[tile.y]), e.X));
          seen.set(key, list);
        }
        for (const X of seen.get(key)) {
          const level = Math.abs(mdot(c.n, X)), ratio = level * Math.cosh(c.len / 2);
          pairs++;
          if (ratio < least) { least = ratio; where = `${sig}: a class ${c.len.toFixed(4)} long goes down to the horocycle of length ${level.toFixed(4)}, sech ${(1 / Math.cosh(c.len / 2)).toFixed(4)}`; }
          assert.ok(ratio > 1 - 1e-6, `${sig}: a class ${c.len.toFixed(4)} long at the horocycle of length ${level.toFixed(5)}`);
          if (c.len < 1) assert.ok(level > 0.85, sig + ': a short class inside a cusp\'s horoball');
        }
      }
    }
  }
  t.diagnostic(`${pairs} pairs of a class and a cusp point: the least level * cosh(len / 2) is ${least.toFixed(4)} (${where})`);
  assert.ok(pairs > 20000 && least < 1.2);
});

// ---------------------------------------------------------------------------------------------------------------
// speed

test('speed: a search in tens of milliseconds, a refresh and the lines of a picture in a few', (t) => {
  const ms = (f, n) => { f(); const t0 = performance.now(); for (let i = 0; i < n; i++) f(); return (performance.now() - t0) / n; };
  for (const sig of ['3333', '2345', '23456', 'o33', 'oo', '333*4', '2222', '555555']) {
    const m = model(sig), W = weave(m);
    const search = ms(() => weave(m), 5), again = ms(() => weave(m, W), 20);
    const tiles = m.kind === 'H' ? tilesNear(m.geo, 6.6) : null, lines = linesOf(m, W, tiles, 6.6), draw = ms(() => linesOf(m, W, tiles, 6.6), 5);
    const near = m.kind === 'H' ? linesOf(m, W, tilesNear(m.geo, 4), 4).length : linesOf(m, W, null, 4).length;
    t.diagnostic(`${sig}: search ${search.toFixed(1)} ms (to ${W.walk.L.toFixed(2)}, ${W.walk.tiles} tiles in ${W.walk.passes} passes), refresh ${again.toFixed(3)} ms, ${W.classes.length} classes kept (${inSight(W).length} in sight), linesOf(6.6) ${draw.toFixed(2)} ms for ${lines.length} lines over ${tiles ? tiles.length : 0} tiles (${near} lines within 4)`);
    assert.ok(search < 600, sig + ': a search took ' + search.toFixed(0) + ' ms');
    assert.ok(again < 15, sig + ': a refresh took ' + again.toFixed(1) + ' ms');
    assert.ok(draw < 80, sig + ': the lines took ' + draw.toFixed(1) + ' ms');
  }
});
