// smooth.test.js — the pieces behind the pattern pane's smooth scrolling (Fri 27 Nov 2026): the wheel's filter
// (sym/wheel-smooth.js), the arithmetic of the plane's sheet (sym/sheet.js), and the conversions the graphics card's
// renderer is fed with (sym/gl/psu.js). None of them needs a canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPanFilter, WHEEL_TAU } from '../src/sym/wheel-smooth.js';
import { periods, periodsOnScreen, sheetOffset, sheetMargin, nearerTile, linKey } from '../src/sym/sheet.js';
import { so21ToPSU, psuToSO21, psuMul, psuInv, psuApplyDisc, wheelPanTransform, locateTilePSU } from '../src/sym/gl/psu.js';
import { mul, apply, det, inv, geometry } from '../src/sym/geom.js';
import { parse, domainOf, ALL } from '../src/sym/catalog.js';
import { analyse, tiles } from '../src/sym/orbifold.js';

// a small seeded generator, so that a failure can be run again
const rng = (seed) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);

// ---- the wheel's filter
test('wheel filter: what goes in comes out, no more and no less', () => {
  const f = createPanFilter(), rnd = rng(3);
  let inX = 0, inY = 0, outX = 0, outY = 0;
  for (let frame = 0; frame < 400; frame++) {
    // a trackpad: none, one, two or three events to a frame, for the first 150 frames
    if (frame < 150) for (let k = Math.floor(rnd() * 4); k > 0; k--) { const dx = rnd() * 8 - 2, dy = rnd() * 12 - 3; f.push(dx, dy); inX += dx; inY += dy; }
    const [sx, sy] = f.step(12 + rnd() * 10);
    outX += sx; outY += sy;
  }
  const [rx, ry] = f.flush();
  close(outX + rx, inX, 1e-9, 'x');
  close(outY + ry, inY, 1e-9, 'y');
  assert.ok(Math.hypot(rx, ry) < 1e-3, 'after 250 quiet frames nothing is left to speak of');
  assert.equal(f.rest(), 0);
});

test('wheel filter: a scroll starts and stops gently, and is even in between', () => {
  // one event of 4 px every frame for 60 frames, at 60 frames a second
  const f = createPanFilter(), out = [];
  for (let i = 0; i < 120; i++) { if (i < 60) f.push(0, 4); out.push(f.step(1000 / 60)[1]); }
  assert.ok(out[0] < 0.3 * 4, `the first frame moves a fraction of the first event (${out[0].toFixed(2)} px of 4)`);
  for (let i = 1; i < 12; i++) assert.ok(out[i] > out[i - 1], 'and the speed rises frame by frame');
  for (let i = 30; i < 60; i++) close(out[i], 4, 0.02, 'then it is the hand\'s speed');
  for (let i = 62; i < 80; i++) assert.ok(out[i] < out[i - 1], 'and it falls away when the hand stops');
  assert.ok(out[119] < 1e-6);
});

test('wheel filter: uneven events come out even', () => {
  // the same 4 px a frame on average, but in bursts: 0, 1, 2 or 3 events to a frame
  const rnd = rng(11), f = createPanFilter(), raw = [], out = [];
  for (let i = 0; i < 400; i++) {
    let got = 0;
    for (let k = Math.floor(rnd() * 4); k > 0; k--) { f.push(0, 4 / 1.5); got += 4 / 1.5; }
    raw.push(got); out.push(f.step(1000 / 60)[1]);
  }
  const cv = (a) => { const m = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length) / m; };
  const before = cv(raw.slice(40)), after = cv(out.slice(40));
  assert.ok(before > 0.6, `the events are uneven (${before.toFixed(2)})`);
  assert.ok(after < 0.5 * before, `what the pattern does is less than half as uneven (${after.toFixed(2)} against ${before.toFixed(2)})`);
});

test('wheel filter: a long or a zero frame does no harm; clear() forgets; nonsense is not taken', () => {
  const f = createPanFilter();
  f.push(10, -10);
  const a = f.step(0), b = f.step(5000);                 // held to 4 .. 40 ms
  assert.ok(a.every(Number.isFinite) && b.every(Number.isFinite));
  assert.ok(Math.abs(a[0]) < 10 && Math.abs(b[0]) < 10, 'never more than there is');
  f.clear();
  assert.equal(f.rest(), 0);
  assert.deepEqual(f.step(16), [0, 0]);
  f.push(NaN, 1); f.push(1, Infinity);
  assert.equal(f.rest(), 0);
  assert.equal(WHEEL_TAU, 22);
});

// ---- the plane's sheet
const PLANE = ['*632', '632', '*442', '442', '4*2', '*333', '333', '3*3', '*2222', '2222', '2*22', '22*', '22x', '**', '*x', 'xx', 'o'];
const planeOf = (k) => { const D = domainOf(parse(k)), A = analyse(D); return { D, A, list: tiles(D, A, { radius: 14, max: 4200 }) }; };

test('the seventeen patterns of the plane are the ones the page offers', () => {
  for (const k of PLANE) { assert.ok(ALL.includes(k), k); assert.equal(domainOf(parse(k)).G.kind, 'E', k); }
  assert.equal(ALL.filter((k) => domainOf(parse(k)).G.kind === 'E').length, 17);
});

test('periods: two slides of the pattern onto itself that span all of them, for each of the seventeen', () => {
  for (const k of PLANE) {
    const { list } = planeOf(k), per = periods(list);
    assert.ok(per, `${k}: found`);
    const { v1, v2, reps } = per, cell = Math.abs(v1[0] * v2[1] - v1[1] * v2[0]);
    assert.ok(cell > 1e-6, `${k}: not along one line`);
    assert.ok(v1[2] <= v2[2] + 1e-9, `${k}: the shorter first`);
    // every slide among the tiles is a whole number of the two
    let slides = 0;
    for (const t of list) {
      const M = t.M;
      if (Math.abs(M[0] - 1) + Math.abs(M[1]) + Math.abs(M[3]) + Math.abs(M[4] - 1) > 1e-6) continue;
      const a = (M[2] * v2[1] - M[5] * v2[0]) / (v1[0] * v2[1] - v1[1] * v2[0]), b = (v1[0] * M[5] - v1[1] * M[2]) / (v1[0] * v2[1] - v1[1] * v2[0]);
      close(a, Math.round(a), 1e-6, `${k}: a slide is whole in v1`);
      close(b, Math.round(b), 1e-6, `${k}: a slide is whole in v2`);
      slides++;
    }
    assert.ok(slides > 4, `${k}: there are slides among the tiles (${slides})`);
    // one element for each way of turning the pattern onto itself: 1, 2, 3, 4, 6, 8 or 12 of them
    assert.ok([1, 2, 3, 4, 6, 8, 12].includes(reps.size), `${k}: ${reps.size} ways`);
    for (const [key, M] of reps) assert.equal(key, linKey(M[0], M[1], M[3], M[4]));
  }
});

test('sheetOffset: wherever the pattern is slid, and however the group has turned the view, the sheet is told where to lie', () => {
  const R = 27.3;
  for (const k of PLANE) {
    const { D, list } = planeOf(k), per = periods(list), rnd = rng(7 + k.length * 31 + k.charCodeAt(0));
    // the view the sheet was drawn for: the first view, and a view the group had already turned
    for (const g0 of [list[0].M, list[Math.floor(rnd() * Math.min(40, list.length))].M]) {
      const Vc = mul([1, 0, -D.at[0], 0, 1, -D.at[1], 0, 0, 1], g0), s = periodsOnScreen(per, Vc, R), [mx, my] = sheetMargin(s);
      for (let trial = 0; trial < 40; trial++) {
        // slid by (tx, ty) px on the screen, then turned by some element of the group (what recentre() does)
        const tx = (rnd() - 0.5) * 3000, ty = (rnd() - 0.5) * 3000, g = list[Math.floor(rnd() * list.length)].M;
        const V = mul(mul([1, 0, tx / R, 0, 1, -ty / R, 0, 0, 1], Vc), g);
        const off = sheetOffset(V, Vc, s, per.reps, R);
        assert.ok(off, `${k}: an offset`);
        assert.ok(Math.abs(off[0]) <= mx - 2 + 1e-6 && Math.abs(off[1]) <= my - 2 + 1e-6, `${k}: within the sheet's margin (${off} against ${mx}, ${my})`);
        // it is the slide, less whole periods
        const dx = tx - off[0], dy = ty - off[1], d = s[0][0] * s[1][1] - s[0][1] * s[1][0];
        const a = (dx * s[1][1] - dy * s[1][0]) / d, b = (s[0][0] * dy - s[0][1] * dx) / d;
        close(a, Math.round(a), 1e-6, `${k}: whole periods (first)`);
        close(b, Math.round(b), 1e-6, `${k}: whole periods (second)`);
      }
    }
  }
});

test('sheetOffset: a view that is not the sheet\'s slid and turned by the group gets none', () => {
  const { D, list } = planeOf('*632'), per = periods(list), R = 30;
  const Vc = [1, 0, -D.at[0], 0, 1, -D.at[1], 0, 0, 1], s = periodsOnScreen(per, Vc, R);
  const c = Math.cos(0.3), sn = Math.sin(0.3);
  assert.equal(sheetOffset(mul([c, -sn, 0, sn, c, 0, 0, 0, 1], Vc), Vc, s, per.reps, R), null, 'turned by an angle the pattern has not');
  assert.deepEqual(sheetOffset(Vc, Vc, s, per.reps, R), [0, 0]);
});

test('nearerTile: from wherever the walk stands still, the list leads to the tile at the middle', () => {
  for (const k of PLANE) {
    const { D, list } = planeOf(k), rnd = rng(5 + k.length), reach = Math.max(...D.verts.map((v) => D.G.dist(v, D.at)));
    for (let trial = 0; trial < 12; trial++) {
      // a view whose own tile is up to 12 units from the middle (a fast flick)
      let V = [1, 0, -D.at[0] + (rnd() - 0.5) * 24, 0, 1, -D.at[1] + (rnd() - 0.5) * 24, 0, 0, 1], steps = 0;
      for (; steps < 40; steps++) { const near = nearerTile(V, list, D.at); if (!near) break; V = mul(V, near); }
      assert.ok(steps < 40, `${k}: it ends`);
      const p = apply(V, D.at);
      assert.ok(Math.hypot(p[0], p[1]) <= reach + 1e-9, `${k}: the view's tile is the one at the middle (${Math.hypot(p[0], p[1]).toFixed(3)} from it, a tile reaches ${reach.toFixed(3)})`);
    }
  }
});

// ---- what the graphics card's renderer is fed
const HYPER = ['*2334', '*237', '3333', '23x', 'o2', '*3*', 'xxx'];
test('a view of the hyperbolic plane as the renderer takes it: there and back, and products agree', () => {
  const G = geometry('H'), rnd = rng(19);
  const some = () => { const a = G.polar(rnd() * 2.5, rnd() * 7), b = G.polar(rnd() * 2.5, rnd() * 7); return mul(G.translate(G.origin, a), G.translate(a, b)); };
  for (let i = 0; i < 60; i++) {
    const M = some(), N = some(), g = so21ToPSU(M, false), h = so21ToPSU(N, false);
    psuToSO21(g).forEach((x, j) => close(x, M[j], 1e-7 * Math.max(1, Math.abs(M[j])), 'there and back'));
    const prod = psuToSO21(psuMul(g, h)), want = mul(M, N);
    prod.forEach((x, j) => close(x, want[j], 1e-6 * Math.max(1, Math.abs(want[j])), 'a product'));
    const back = psuToSO21(psuMul(g, psuInv(g)));
    [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((x, j) => close(back[j], x, 1e-7, 'an inverse'));
    // a point goes where the matrix sends it
    const p = G.polar(rnd() * 2, rnd() * 7), q = apply(M, p), w = psuApplyDisc(g, [p[0] / (1 + p[2]), p[1] / (1 + p[2])]);
    close(w[0], q[0] / (1 + q[2]), 1e-7, 'a point, x'); close(w[1], q[1] / (1 + q[2]), 1e-7, 'a point, y');
  }
});

test('the gluings of a tile, mirror images among them, as the renderer takes them', () => {
  for (const k of HYPER) {
    const D = domainOf(parse(k)), A = analyse(D);
    A.maps.forEach((M, i) => {
      const flip = !!(D.edges[i].mirror || D.edges[i].rev);
      assert.equal(det(M) < 0, flip, `${k}: edge ${i} turns the plane over just when its gluing is a mirror or a crossing`);
      const g = so21ToPSU(M, flip);
      assert.equal(!!g[4], flip);
      for (const v of D.verts) {
        const q = apply(M, v), w = psuApplyDisc(g, [v[0] / (1 + v[2]), v[1] / (1 + v[2])]);
        close(w[0], q[0] / (1 + q[2]), 1e-7, `${k}: edge ${i}, x`); close(w[1], q[1] / (1 + q[2]), 1e-7, `${k}: edge ${i}, y`);
      }
    });
  }
});

test('locateTilePSU: the tile a point of the disc is in', () => {
  for (const k of HYPER) {
    const D = domainOf(parse(k)), A = analyse(D), rnd = rng(23 + k.length);
    for (let i = 0; i < 25; i++) {
      const r = 0.9 * Math.sqrt(rnd()), th = rnd() * 7, target = [r * Math.cos(th), r * Math.sin(th)];
      const hit = locateTilePSU(D, A, target);
      assert.ok(hit.inside, `${k}: found`);
      // carried back by that tile's element, the point is in the tile: on the inner side of every edge
      const w = psuApplyDisc(psuInv(hit.g), target), z = (1 + w[0] * w[0] + w[1] * w[1]) / (1 - w[0] * w[0] - w[1] * w[1]), p = [2 * w[0] / (1 - w[0] * w[0] - w[1] * w[1]), 2 * w[1] / (1 - w[0] * w[0] - w[1] * w[1]), z];
      const dAt = D.G.dist(p, D.at), reach = Math.max(...D.verts.map((v) => D.G.dist(v, D.at)));
      assert.ok(dAt <= reach + 1e-6, `${k}: within the tile's reach of its middle (${dAt.toFixed(3)} against ${reach.toFixed(3)})`);
    }
  }
});

test('a two-finger scroll is taken about the middle of the pane: up and back down leaves nothing', () => {
  for (const kind of ['E', 'S', 'H']) {
    const G = geometry(kind), R = 200;
    const a = wheelPanTransform(G, R, 30, -45), b = wheelPanTransform(G, R, -30, 45), both = mul(b, a);
    [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((x, j) => close(both[j], x, 1e-9, `${kind}: there and back`));
    // the middle of the pane goes against the scroll, as the page under a wheel does: 30 right and 45 up of scroll
    // take it 30 px left and 45 px down (y is up in the geometry)
    const p = apply(a, G.origin), sx = kind === 'H' ? p[0] / (1 + p[2]) : p[0], sy = kind === 'H' ? p[1] / (1 + p[2]) : p[1];
    assert.ok(sx < 0 && sy < 0, `${kind}: which way (${sx.toFixed(3)}, ${sy.toFixed(3)})`);
    if (kind === 'E') { close(sx * R, -30, 1e-9, 'E: by the scroll, x'); close(sy * R, -45, 1e-9, 'E: by the scroll, y'); }
    // and a scroll never turns the pattern about the middle: the direction to the right stays to the right
    if (kind === 'E') { close(a[0], 1, 1e-12); close(a[1], 0, 1e-12); }
    assert.ok(inv(a).every(Number.isFinite));
  }
});
