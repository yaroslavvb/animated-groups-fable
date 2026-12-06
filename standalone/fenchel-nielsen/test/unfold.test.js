// The Unfold (his note of Sat 5 Dec 2026, 23:29): each of the seventeen flat surfaces opens into The Folding's tile,
// and the tile makes the pattern. src/unfold.js is what stands between The Folding's modules and the renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNFOLD_IDS, canUnfold, buildUnfold, mapUnfold, unfoldLines, unfoldMarkers, paperOf, tilingOf, mapTiling,
  tilingLines, tilingMarkers, layoutOf, wordsAt, lineScale, tagOf, labelFade, stateOf, journeyOf, DAY_LOOK,
} from '../src/unfold.js';
import { EUCLID_WALLPAPERS } from '../src/euclidean.js';

const KALEIDO = ['*2222', '*333', '*442', '*632'];
const scenes = new Map();
const sceneOf = (id) => { if (!scenes.has(id)) scenes.set(id, buildUnfold(id)); return scenes.get(id); };
const extent = (pos) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
  return hi.map((h, k) => h - lo[k]);
};
const finite = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };

test('the seventeen wallpaper groups, and no other surface, can be unfolded', () => {
  assert.equal(UNFOLD_IDS.length, 17);
  assert.equal(new Set(UNFOLD_IDS).size, 17);
  for (const key of EUCLID_WALLPAPERS) assert.ok(canUnfold(key), `the page's flat surface ${key}`);
  assert.ok(canUnfold('2222'));
  for (const id of ['237', '*532', '2*i', '22i', '5.', '*5.', 'o2', '', null, undefined, '22', 'toString']) {
    assert.equal(canUnfold(id), false, `not ${id}`);
    assert.equal(buildUnfold(id), null, `no scene for ${id}`);
  }
});

test('every scene stays finite from the surface to the flat tile, and the tile is flat', () => {
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id);
    assert.ok(S && S.n >= 10 && S.pos.length === 3 * S.n, `${id}: a mesh`);
    for (const t of [1, 0.9, 0.75, 0.5, 0.25, 0.1, 0]) {
      mapUnfold(S, t);
      assert.equal(S.nonFinite, 0, `${id} at ${t}: no bad point`);
      assert.ok(finite(S.pos), `${id} at ${t}: finite`);
      assert.ok(S.frame.radius > 0.05 && S.frame.radius < 50 && S.frame.center.every(Number.isFinite), `${id} at ${t}: a frame`);
    }
    mapUnfold(S, 0);
    const e = extent(S.pos).sort((a, b) => a - b);
    assert.ok(e[0] < 1e-6 && e[1] > 0.2, `${id}: flat at t = 0 (${e.map((x) => x.toFixed(4))})`);
    if (!KALEIDO.includes(id)) {
      mapUnfold(S, 1);
      const f = extent(S.pos).sort((a, b) => a - b);
      assert.ok(f[0] > 0.02, `${id}: folded, it has depth (${f.map((x) => x.toFixed(3))})`);
    }
  }
});

test('a kaleidoscope has no fold: its tile is its surface, and the journey is the pattern alone', () => {
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id), { lay, stops } = layoutOf(S);
    if (KALEIDO.includes(id)) {
      assert.equal(S.duration, 0, id);
      assert.equal(lay.a, 0, id);
      assert.ok(S.edges.every((e) => e.mirror), `${id}: mirrors all round`);
    } else {
      assert.ok(S.duration >= 3 && S.duration <= 10, `${id}: ${S.duration} s`);
      assert.equal(lay.a, 0.5, id);
      assert.ok(S.edges.some((e) => !e.mirror), `${id}: a seam`);
    }
    assert.equal(stops[0].t, 0, id);
    assert.equal(stops[stops.length - 1].t, 1, id);
    assert.equal(stops[stops.length - 1].label, 'pattern', id);
    for (let i = 1; i < stops.length; i++) assert.ok(stops[i].t > stops[i - 1].t, `${id}: stops in order`);
    assert.ok(stops.some((s) => Math.abs(s.t - lay.a) < 1e-9 && s.main), `${id}: the tile is a main stop`);
    const mid = stateOf(lay, lay.a);
    assert.ok(mid.t === 0 && mid.tile === 0, `${id}: at the tile`);
    assert.ok(Math.abs(journeyOf(lay, stateOf(lay, 0.8).t, stateOf(lay, 0.8).tile) - 0.8) < 1e-9, `${id}: there and back`);
    if (lay.a > 0) { const s0 = stateOf(lay, 0); assert.ok(s0.t === 1 && s0.tile === 0, `${id}: j = 0 is the surface`); }
    const s1 = stateOf(lay, 1);
    assert.ok(s1.t === 0 && s1.tile === 1, `${id}: j = 1 is the pattern`);
  }
});

test('folded, each point of the orbifold carries one label; flat, the later copies of a point are fainter and tagged', () => {
  const want = { 2222: ['2', '2', '2', '2'], 333: ['3', '3', '3'], 442: ['2', '4', '4'], 632: ['2', '3', '6'], '22x': ['2', '2'], '22*': ['2', '2'], '2*22': ['2', '∗2', '∗2'], '3*3': ['3', '∗3'], '4*2': ['4', '∗2'], '*632': ['∗2', '∗3', '∗6'], '*2222': ['∗2', '∗2', '∗2', '∗2'], o: [], xx: [], '**': [], '*x': [] };
  for (const [id, labels] of Object.entries(want)) {
    const S = sceneOf(id);
    mapUnfold(S, KALEIDO.includes(id) ? 0 : 1);
    const marks = unfoldMarkers(S, 1, DAY_LOOK).filter((m) => m.label);
    const plain = marks.filter((m) => tagOf(m.label) === 0 && (m.labelAlpha === undefined || m.labelAlpha >= 0.999));
    assert.deepEqual(plain.map((m) => m.label).sort(), labels.slice().sort(), `${id} folded`);
    for (const m of marks) if (tagOf(m.label) > 0) assert.ok(m.labelAlpha < 0.05, `${id} folded: a later copy lies on the first, and its label is gone (${m.labelAlpha})`);
    mapUnfold(S, 0);
    const flat = unfoldMarkers(S, 1, DAY_LOOK).filter((m) => m.label);
    assert.ok(flat.length >= labels.length, `${id} flat: at least as many`);
    assert.ok(flat.filter((m) => tagOf(m.label) === 0).length >= labels.length, `${id} flat: the first copies are untagged`);
    for (const m of flat) assert.ok(m.p.every(Number.isFinite), id);
  }
  {
    const S = sceneOf('333'), seen = [];
    for (let t = 1; t >= 0; t -= 0.01) { mapUnfold(S, t); for (const m of unfoldMarkers(S, 1, DAY_LOOK)) if (m.label && tagOf(m.label) > 0) seen.push(m.labelAlpha); }
    assert.ok(seen.some((x) => x > 0.05 && x < 0.95), '333: as the tile opens, the later copy of a point comes up by degrees');
    assert.ok(seen.every((x, i) => i === 0 || x >= seen[i - 1] - 1e-9), '333: and never goes back');
  }
  assert.equal(tagOf('3'), 0);
  assert.equal(tagOf('3​​'), 2);
  assert.equal(labelFade(0), 0);
  assert.equal(labelFade(10), 1);
});

test('the lines: seams in colour, mirrors in ink that can be the night\'s, all finite', () => {
  const night = { ink: [0.9, 0.9, 0.95] };
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id);
    for (const t of [1, 0.5, 0]) {
      mapUnfold(S, t);
      const L = unfoldLines(S, 1.5, DAY_LOOK), N = unfoldLines(S, 1.5, night);
      assert.ok(L.length >= S.edges.length, `${id} at ${t}: a line for every edge`);
      assert.equal(L.length, N.length, id);
      for (const l of L) { assert.ok(l.points.length >= 6 && finite(l.points), `${id}: finite line`); assert.ok(l.width > 0 && l.color.length === 3); }
      const mir = S.edges.some((e) => e.mirror);
      const nm = S.edges.filter((e) => e.mirror).length;
      assert.ok(S.edges.every((e) => (e.color === null) === e.mirror), `${id}: a mirror has no colour of its own`);
      assert.ok(L.filter((l) => l.color.join() === DAY_LOOK.ink.join() && !l.dashed).length >= nm, `${id}: each mirror in ink`);
      assert.ok(N.filter((l) => l.color.join() === night.ink.join() && !l.dashed).length >= nm, `${id}: each mirror in the night's ink`);
      const changed = L.some((l, i) => l.color.join() !== N[i].color.join());
      assert.equal(changed, mir || L.some((l) => l.color.join() === DAY_LOOK.ink.join()), `${id}: only ink turns with the night`);
    }
  }
  assert.ok(lineScale(390, 500) > 0 && lineScale(1280, 700) >= lineScale(390, 500));
});

test('the paper is The Folding\'s print: Paisley, teal in front and sand behind', () => {
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id);
    assert.ok(S.print && S.print.kind === 'shapes', `${id}: Paisley`);
    const a = paperOf(S, 1), b = paperOf(S, 0);
    for (const p of [a, b]) {
      assert.ok(p.key && p.style.print && p.style.opacity > 0.9, id);
      assert.ok(p.style.printFront.length === 2 && p.style.printBack.length === 2, id);
      for (const c of [...p.style.printFront, ...p.style.printBack]) assert.ok(c.length === 3 && c.every((x) => x >= 0 && x <= 1), id);
    }
    assert.ok(b.style.printFront[0][2] > b.style.printFront[0][0], `${id}: the flat tile's front is teal`);
  }
  assert.equal(buildUnfold('2222', { pattern: 'none' }) && buildUnfold('2222', { pattern: 'none' }).print, null);
});

test('the pattern: the tile\'s copies, at most The Folding\'s sixty-four, finite all the way', () => {
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id), T = tilingOf(S);
    assert.ok(T.copies.length >= 9 && T.copies.length <= 65, `${id}: ${T.copies.length} copies`);
    assert.ok(T.plan.T > 1 && T.plan.T < 12, `${id}: ${T.plan.T} s`);
    for (const u of [0, 0.3, 0.7, 1]) {
      mapTiling(S, u);
      assert.ok(finite(T.pos), `${id} at ${u}: finite`);
      assert.ok(T.frame.radius > 0, id);
      for (const l of tilingLines(S, u, 1, DAY_LOOK)) assert.ok(finite(l.points), `${id}: finite line`);
      for (const m of tilingMarkers(S, 1, DAY_LOOK)) assert.ok(m.p.every(Number.isFinite), `${id}: finite mark`);
    }
    mapTiling(S, 1);
    const big = T.frame.radius;
    mapTiling(S, 0);
    assert.ok(big > 1.5 * T.frame.radius, `${id}: the pattern is wider than its tile`);
    assert.equal(tilingOf(S), T, `${id}: made once`);
  }
});

test('the words for a reader: only where The Folding has some', () => {
  assert.match(wordsAt(sceneOf('xx'), { t: 1, tile: 0 }), /sewn through the wall/);
  assert.equal(wordsAt(sceneOf('2222'), { t: 1, tile: 0 }), '');
  assert.equal(wordsAt(sceneOf('2222'), { t: 0, tile: 0 }), '');
  assert.match(wordsAt(sceneOf('2222'), { t: 0, tile: 0.5 }), /half-turn/);
  assert.match(wordsAt(sceneOf('*632'), { t: 0, tile: 0.25 }), /reflection/);
});
