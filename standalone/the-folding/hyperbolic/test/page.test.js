// The page's pure half: from a state to what is drawn (src/main.js), and the URL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ORBIFOLDS, BY_ID, DEFAULT_ID, buildOrbifold } from '../src/orbifolds.js';
import { mapTiling } from '../src/tiling.js';
import {
  buildScene, mapScene, sceneLines, tilingLines, sceneMarkers, featuresOf, creaseAlpha, labelFade, patternLabelFade, lineScale,
  encodeHash, decodeHash, DEFAULT_VIEW, WIDTHS, HASH_THROTTLE_MS, HASH_BUDGET, hashInterval, hashWriteDelay,
} from '../src/main.js';

const ZWSP = /​/g;
const finite = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };

test('the URL: what the page writes, it reads back', () => {
  assert.equal(encodeHash({ g: '237', cut: 0, j: 1, view: null }), '#g=237');
  assert.equal(encodeHash({ g: '237' }), '#g=237');
  assert.equal(encodeHash({ g: '237', cut: 0, j: 1, view: { ...DEFAULT_VIEW } }), '#g=237', 'the view the page opens with is not written');
  // only the characters a viewer that frames the page lets through: ∗ is written %2A
  assert.equal(encodeHash({ g: '*237', cut: 0, j: 0 }), '#g=%2A237&j=0');
  assert.equal(encodeHash({ g: '3*4', cut: 2, j: 0.5, view: { az: 30, el: 20, zoom: 1.5 } }), '#g=3%2A4&cut=2&j=0.5&view=30/20/1.5');
  for (const hash of ['#g=237', '#g=%2A237&j=0', '#g=3%2A4&cut=2&j=0.5&view=30/20/1.5', '#g=2223&cut=1&j=0.25&view=-120.5/-35/0.8']) {
    assert.equal(encodeHash(decodeHash(hash)), hash);
  }
  for (const def of ORBIFOLDS) {
    const O = buildOrbifold(def);
    for (let cut = 0; cut < O.presets.length; cut++) for (const j of [0, 0.25, 0.5, 0.731, 1]) {
      const u = { g: def.id, cut, j, view: { az: -72.5, el: 31, zoom: 2 } }, back = decodeHash(encodeHash(u));
      assert.deepEqual(back, u, `${def.id}, cut ${cut}, j ${j}`);
      assert.ok(/^#[A-Za-z0-9=&%./-]+$/.test(encodeHash(u)), encodeHash(u));
    }
  }
});

test('the URL: a hash written by hand', () => {
  assert.equal(decodeHash(''), null);
  assert.equal(decodeHash('#'), null);
  assert.equal(decodeHash('#g=333'), null, 'an orbifold the page does not have');
  assert.equal(decodeHash('#cut=1&j=0.5'), null, 'no orbifold named');
  // the star as typed, as the print's ∗, and as the viewer's %2A
  for (const hash of ['#g=*237', '#g=∗237', '#g=%2A237', 'g=%E2%88%97237']) assert.equal(decodeHash(hash).g, '*237', hash);
  assert.deepEqual(decodeHash('#g=237'), { g: '237', cut: 0, j: 1, view: null }, 'the page opens on the pattern');
  // what is not a number is left out, never guessed
  assert.deepEqual(decodeHash('#g=237&cut=x&j=two&view=a/b'), { g: '237', cut: 0, j: 1, view: null });
  assert.deepEqual(decodeHash('#g=237&j=1.5&cut=-1'), { g: '237', cut: 0, j: 1, view: null });
  assert.deepEqual(decodeHash('#g=237&j=1e-1'), { g: '237', cut: 0, j: 1, view: null }, 'plain decimals only');
  // a view is kept within what the pane allows
  assert.deepEqual(decodeHash('#g=237&view=10/120/9').view, { az: 10, el: 90, zoom: 3.2 });
  assert.deepEqual(decodeHash('#g=237&view=10/-120/0.1').view, { az: 10, el: -90, zoom: 0.5 });
  assert.deepEqual(decodeHash('#g=237&view=10/20').view, { az: 10, el: 20, zoom: 1 });
  // an azimuth is written within a turn
  assert.equal(encodeHash({ g: '237', view: { az: 370, el: 10, zoom: 1 } }), '#g=237&view=10/10/1');
  assert.equal(encodeHash({ g: '237', view: { az: -190, el: 10, zoom: 1 } }), '#g=237&view=170/10/1');
  assert.ok(BY_ID.has(DEFAULT_ID));
});

test('the URL is written no faster than a browser takes it', () => {
  // the first write and an urgent one (a gesture ended) go at once; another waits for the throttle
  assert.equal(hashWriteDelay(1000, []), 0);
  assert.equal(hashWriteDelay(1000, [990], true), 0);
  assert.equal(hashWriteDelay(1000, [990]), HASH_THROTTLE_MS - 10);
  assert.equal(hashWriteDelay(1000 + HASH_THROTTLE_MS, [990]), 0);
  // the interval grows once the last half minute holds many writes
  assert.equal(hashInterval(HASH_BUDGET.from), HASH_THROTTLE_MS);
  assert.ok(hashInterval(HASH_BUDGET.calls) > 2 * HASH_THROTTLE_MS);
  // a full window waits for its oldest write to leave it, urgent or not (Safari refuses the 101st call in 30 s)
  assert.ok(HASH_BUDGET.calls < 100);
  const full = Array.from({ length: HASH_BUDGET.calls }, (_, i) => 100 * i);
  assert.equal(hashWriteDelay(10000, full, true), HASH_BUDGET.ms - 10000);
  assert.equal(hashWriteDelay(10000, full, false), HASH_BUDGET.ms - 10000);
  // a play that writes whenever it may: a whole minute of it stays within the budget in every window of 30 s
  const writes = [], all = [];
  for (let now = 0; now < 60000; now += 16) {
    while (writes.length && now - writes[0] >= HASH_BUDGET.ms) writes.shift();
    if (hashWriteDelay(now, writes) > 0) continue;
    writes.push(now); all.push(now);
  }
  for (let i = 0; i < all.length; i++) {
    let n = 0;
    for (let k = i; k < all.length && all[k] - all[i] < HASH_BUDGET.ms; k++) n++;
    assert.ok(n <= HASH_BUDGET.calls, `${n} writes in 30 s`);
  }
  assert.ok(all.length > 60, 'the address stops following');
});

test('the fades and the widths', () => {
  assert.equal(creaseAlpha(0), 1);
  assert.equal(creaseAlpha(1), 0);
  assert.equal(labelFade(0), 0);
  assert.equal(labelFade(1), 1);
  assert.equal(patternLabelFade(0), 1);
  assert.equal(patternLabelFade(10), 0);
  for (let i = 0; i < 20; i++) {
    assert.ok(creaseAlpha(i / 20) >= creaseAlpha((i + 1) / 20));
    assert.ok(labelFade(i / 20) <= labelFade((i + 1) / 20));
    assert.ok(patternLabelFade(i / 4) >= patternLabelFade((i + 1) / 4));
  }
  assert.equal(lineScale(520, 520), 1);
  assert.equal(lineScale(200, 900), 0.72);
  assert.equal(lineScale(2000, 2000), 1.1);
  assert.equal(lineScale(0, 0), 1);
});

for (const def of ORBIFOLDS) {
  const O = buildOrbifold(def);
  const want = O.features.filter(Boolean).map((f) => (f.kind === 'corner' ? '∗' : '') + f.order).sort();

  test(`${def.id}: the legend names what the orbifold has`, () => {
    const has = featuresOf(O);
    assert.equal(has.includes('seams'), O.glued.some(Boolean));
    assert.equal(has.includes('mirrors'), O.glued.some((g) => !g));
    assert.equal(has.includes('cones'), want.some((l) => !l.startsWith('∗')));
    assert.equal(has.includes('corners'), want.some((l) => l.startsWith('∗')));
  });

  for (let cut = 0; cut < O.presets.length; cut++) {
    const name = `${def.id}, ${O.presets[cut].name}`;
    let scene = null;
    const get = () => scene || (scene = buildScene(O, cut));

    test(`${name}: the fold is finite from the flat tile to the surface, and so are its lines`, () => {
      const s = get();
      assert.equal(s.cut, cut);
      assert.ok(s.n > 100 && s.pos.length === 3 * s.n);
      assert.ok(s.size > 0 && s.flat.radius > 0);
      for (const t of [0, 0.01, 0.2, 0.45, 0.5, 0.77, 0.9, 0.99, 1]) {
        mapScene(s, t);
        assert.equal(s.nonFinite, 0, `t = ${t}`);
        assert.ok(finite(s.pos), `t = ${t}`);
        assert.ok(finite(s.frame.center) && s.frame.radius > 0 && s.frame.radius < 1, `t = ${t}: frame ${JSON.stringify(s.frame)}`);
        // all of the fold stays inside the ball
        for (let i = 0; i < 3 * s.n; i += 3) assert.ok(Math.hypot(s.pos[i], s.pos[i + 1], s.pos[i + 2]) < 1, `t = ${t}: a point outside the ball`);
        const lines = sceneLines(s, 1);
        assert.ok(lines.length >= s.edges.length);
        for (const L of lines) {
          assert.ok(finite(L.points) && L.points.length >= 6, `t = ${t}`);
          assert.ok(L.width > 0 && L.color.length === 3 && finite(L.color));
          assert.ok(L.alpha === undefined || (L.alpha > 0 && L.alpha <= 1));
        }
        // the tile's own edges are drawn bold, on top, the mirrors last
        const bold = lines.filter((L) => L.width === WIDTHS.edge);
        assert.equal(bold.length, s.edges.length);
        assert.deepEqual(lines.slice(-bold.length), bold);
      }
      // the flat tile lies in the paper; the surface has left it
      mapScene(s, 0);
      let z0 = 0; for (let i = 2; i < 3 * s.n; i += 3) z0 = Math.max(z0, Math.abs(s.pos[i]));
      assert.ok(z0 < 1e-9, `the flat tile is ${z0} off the paper`);
      const flat = Float32Array.from(s.pos);
      mapScene(s, 1);
      let z1 = 0; for (let i = 2; i < 3 * s.n; i += 3) z1 = Math.max(z1, Math.abs(s.pos[i]));
      // (a kaleidoscope has no zipper: its tile is its surface, and stays where it is)
      assert.equal(Boolean(s.fold.still), Boolean(O.kaleidoscope));
      if (O.kaleidoscope) assert.deepEqual(s.pos, flat);
      else assert.ok(z1 > 0.02, `the surface is only ${z1} thick`);
    });

    test(`${name}: one label for every point of the orbifold`, () => {
      const s = get();
      const labelsAt = (t) => { mapScene(s, t); return sceneMarkers(s, 1); };
      // on the surface the copies of a point have met: exactly the orbifold's points, each named once
      const closed = labelsAt(1);
      assert.deepEqual(closed.map((m) => m.label).sort(), want);
      for (const m of closed) {
        assert.equal(m.labelAlpha, undefined);
        assert.equal(m.shape, m.label.startsWith('∗') ? 'ring' : 'dot');
        assert.ok(finite(m.p) && m.size > 0);
      }
      // on the flat tile every copy of a point has its mark; the first copies carry the plain labels
      for (const t of [0, 0.3, 0.6, 0.9]) {
        const marks = labelsAt(t);
        assert.equal(marks.length, t < 0.9 ? s.cones.length : marks.length);
        assert.deepEqual(marks.filter((m) => m.labelAlpha === undefined).map((m) => m.label).sort(), want, `t = ${t}`);
        // a later copy's label fades by itself: the page finds it by its tag, which no other label has
        const seen = new Set();
        for (const m of marks) {
          assert.ok(finite(m.p));
          if (!m.label) continue;
          assert.ok(want.includes(m.label.replace(ZWSP, '')));
          if (m.labelAlpha === undefined) { assert.ok(!ZWSP.test(m.label)); ZWSP.lastIndex = 0; continue; }
          assert.ok(m.labelAlpha >= 0 && m.labelAlpha <= 1);
          assert.ok(m.label.length > m.label.replace(ZWSP, '').length, 'a fading label without a tag');
          assert.ok(!seen.has(m.label), `t = ${t}: two fading labels share a tag`);
          seen.add(m.label);
        }
      }
    });

    test(`${name}: the pattern takes over from the flat tile without a jump, and its lines are finite`, () => {
      const s = get(), T = s.T;
      assert.ok(T && s.plan && s.print, 'no pattern');
      assert.ok(s.plan.copies.length > 100);
      mapScene(s, 0);
      const flat = Float32Array.from(s.pos);
      // the tile is the first copy, vertex for vertex: the hand-over changes no pixel
      assert.equal(T.levels[0].nv, s.n);
      assert.equal(T.off[0], 0);
      mapTiling(T, 0);
      for (let i = 0; i < 3 * s.n; i++) assert.equal(T.pos[i], flat[i]);
      assert.deepEqual(Array.from(T.tri.subarray(0, s.mesh.tri.length)), Array.from(s.mesh.tri));
      assert.equal(T.shown, 1);
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(T.frame.center[k] - s.flat.center[k]) < 1e-9);
      assert.ok(Math.abs(T.frame.radius - s.flat.radius) < 1e-9, `the frame jumps: ${T.frame.radius} vs ${s.flat.radius}`);
      let last = T.frame.radius, shown = 1;
      for (const u of [0, 0.004, 0.03, 0.1, 0.25, 0.4, 0.6, 0.8, 0.95, 1]) {
        mapTiling(T, u);
        assert.ok(finite(T.pos), `u = ${u}`);
        for (let i = 0; i < 3 * s.n; i++) assert.equal(T.pos[i], flat[i], `u = ${u}: the tile moved`);
        assert.ok(T.shown >= shown, `u = ${u}: copies were taken away`);
        shown = T.shown;
        // the frame only grows. (Within half a hundredth: its middle goes from the tile's to the disc's, which brings
        // it nearer the copies on that side; the deepest fall below its largest radius so far is 0.41 %, 3∗4's Kite.)
        assert.ok(finite(T.frame.center) && T.frame.radius >= last * (1 - 5e-3), `u = ${u}: the frame shrinks from ${last} to ${T.frame.radius}`);
        last = Math.max(last, T.frame.radius);
        const lines = tilingLines(s, T, u, 1);
        for (const L of lines) {
          assert.ok(finite(L.points) && L.points.length >= 6, `u = ${u}`);
          assert.ok(L.width > 0 && finite(L.color));
          assert.ok(L.alpha === undefined || (L.alpha > 0 && L.alpha <= 1), `u = ${u}: alpha ${L.alpha}`);
        }
        const bold = lines.filter((L) => L.width === WIDTHS.edge);
        assert.equal(bold.length, s.edges.length, `u = ${u}`);
        assert.deepEqual(lines.slice(-bold.length), bold, `u = ${u}: the tile's edges are not on top`);
      }
      // the whole pattern: every copy is there, the frame holds the disc, and the disc's rim is drawn
      assert.equal(T.shown, s.plan.copies.length);
      assert.ok(T.frame.radius > 0.98 && T.frame.radius < 1.01, `frame ${T.frame.radius}`);
      const all = tilingLines(s, T, 1, 1), rim = all[0];
      assert.equal(rim.width, WIDTHS.rim);
      for (let i = 0; i < rim.points.length; i += 3) assert.ok(Math.abs(Math.hypot(rim.points[i], rim.points[i + 1]) - 1) < 1e-6 && rim.points[i + 2] === 0);
      // … and not before the pane holds all of it
      mapTiling(T, 0);
      assert.ok(tilingLines(s, T, 0, 1).every((L) => L.width !== WIDTHS.rim), 'the rim is drawn around the lone tile');
    });
  }
}
