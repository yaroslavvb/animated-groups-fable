// sphere.test.js — the geometry the ball's card is built from (src/sym/gl/sphere-mesh.js, Fri 27 Nov 2026): the commas
// cut into triangles, and the lines as the pane's canvas strokes them. None of it needs a canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, domainOf, PRESETS } from '../src/sym/catalog.js';
import { analyse, tiles } from '../src/sym/orbifold.js';
import { design } from '../src/sym/motifs.js';
import { geometry } from '../src/sym/geom.js';
import { earClip, chartOf, flipToDelaunay, refineOnSphere, triangulateOnSphere, printPoints, printSkip, lineSet, commaSet, commaCount, stepsOnSphere, lerpOnSphere, arcPoints, arcOnSphere, limbPiece, glideDashes } from '../src/sym/gl/sphere-mesh.js';

const SPHERE = PRESETS.find((g) => g.group === 'S').list;
const TYPED = ['1'];
for (let n = 2; n <= 9; n++) TYPED.push(`${n}${n}`, `*${n}${n}`, `${n}*`, `${n}x`, `22${n}`, `*22${n}`, `2*${n}`);
const ALL_SPHERE = [...new Set([...SPHERE, ...TYPED])];
const model = (k) => { const D = domainOf(parse(k)), A = analyse(D); return { D, A, T: tiles(D, A, { radius: Infinity, max: 4200 }), des: design(D) }; };
const rng = (seed) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const area2 = (P, a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]);
const polyArea = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
const rotation = (rnd) => {
  const u1 = rnd(), u2 = rnd(), u3 = rnd();
  const [x, y, z, w] = [Math.sqrt(1 - u1) * Math.sin(2 * Math.PI * u2), Math.sqrt(1 - u1) * Math.cos(2 * Math.PI * u2), Math.sqrt(u1) * Math.sin(2 * Math.PI * u3), Math.sqrt(u1) * Math.cos(2 * Math.PI * u3)];
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
};
const ap = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2], M[3] * p[0] + M[4] * p[1] + M[5] * p[2], M[6] * p[0] + M[7] * p[1] + M[8] * p[2]];

test('ear clipping: a square, a notched shape, any orientation', () => {
  const sq = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const P of [sq, sq.slice().reverse()]) {
    const t = earClip(P);
    assert.equal(t.length, 6);
    let s = 0;
    for (let i = 0; i < t.length; i += 3) { const a = area2(P, t[i], t[i + 1], t[i + 2]); assert.ok(a > 0, 'every triangle counter-clockwise'); s += a / 2; }
    assert.ok(Math.abs(s - 1) < 1e-12);
  }
  // an arrow with a deep notch: the cut never crosses the notch
  const arrow = [[0, 0], [4, 0], [4, 3], [2, 1], [0, 3]];
  const t = earClip(arrow);
  let s = 0;
  for (let i = 0; i < t.length; i += 3) s += area2(arrow, t[i], t[i + 1], t[i + 2]) / 2;
  assert.ok(Math.abs(s - Math.abs(polyArea(arrow))) < 1e-12);
});

test('every comma of every pattern on the ball, at every bucket: its triangles fill its outline exactly', () => {
  let shapes = 0;
  for (const k of ALL_SPHERE) {
    const { des } = model(k);
    for (const b of [0, 1, 2]) for (const sh of des) {
      const pts = printPoints(sh, b), mesh = triangulateOnSphere(pts);
      assert.ok(mesh, `${k} b${b}: a comma within a hemisphere`);
      // the outline's points come first and are the canvas's (every point, or every skip-th, a repeat left out)
      const skip = printSkip(sh.pts.length, b);
      assert.ok(pts.length >= Math.floor((sh.pts.length - 1) / skip), `${k}: the outline's points`);
      for (let i = 0; i < pts.length; i++) assert.equal(mesh.pts[i], pts[i]);
      // added points are on the ball
      for (const p of mesh.pts.slice(pts.length)) assert.ok(Math.abs(Math.hypot(...p) - 1) < 1e-12);
      // in a chart where great circles are straight: the triangles all turn the same way and add up to the outline
      const xy = chartOf(mesh.pts), outline = xy.slice(0, pts.length), A = Math.abs(polyArea(outline));
      const sign = Math.sign(polyArea(outline));
      let sum = 0;
      for (let i = 0; i < mesh.tri.length; i += 3) {
        const a = area2(xy, mesh.tri[i], mesh.tri[i + 1], mesh.tri[i + 2]) / 2;
        assert.ok(a * sign > -1e-15, `${k} b${b}: a triangle turned over`);
        sum += Math.abs(a);
      }
      assert.ok(Math.abs(sum - A) <= 1e-9 * A, `${k} b${b}: triangles ${sum} against the outline ${A}`);
      shapes++;
    }
  }
  assert.ok(shapes > 600);
});

test('seen by the eye (orthographic), the triangles of a comma facing it cover its outline and no more, up to the limb', () => {
  // at the radii a ball has on the screen (a small pane, a phone, a desk, large screens) and the bucket each gives:
  // the area the triangles cover outside the outline the canvas fills, in px^2, over 200 random views of each comma
  // that faces the eye. More than a quarter of a pixel only within 2 px of the rim. (A first-found ear clip, which
  // cuts a comma into slivers along it, stood out by up to 12,500 px^2, 165 px from the rim: sphere-mesh.js.)
  const rnd = rng(5);
  let views = 0;
  for (const k of [...SPHERE, '1', '22', '*22', '2x', '2*9']) {
    const { D, des } = model(k);
    for (const R of [120, 168, 221, 400, 640]) {
      const px = D.clear * R, b = px >= 20 ? 0 : px >= 7 ? 1 : 2;
      for (const sh of des) {
        if (!(px >= sh.min)) continue;
        const pts = printPoints(sh, b), mesh = triangulateOnSphere(pts);
        for (let r = 0; r < 200; r++) {
          const Rm = rotation(rnd), P = pts.map((p) => ap(Rm, p)), PA = mesh.pts.map((p) => ap(Rm, p));
          const zmin = Math.min(...P.map((p) => p[2]));
          if (zmin <= 0) continue;
          views++;
          let sum = 0;
          for (let i = 0; i < mesh.tri.length; i += 3) sum += Math.abs(area2(PA, mesh.tri[i], mesh.tri[i + 1], mesh.tri[i + 2])) / 2;
          const out = (Math.max(0, sum - Math.abs(polyArea(P))) / 2) * R * R, fromRim = R * (1 - Math.sqrt(1 - zmin * zmin));
          assert.ok(out <= 0.25 || fromRim < 2, `${k} R ${R} b${b}: ${out.toFixed(2)} px^2 outside the outline, the comma ${fromRim.toFixed(1)} px from the rim`);
        }
      }
    }
  }
  assert.ok(views > 10000, `${views} views`);
});

test('refining keeps the outline and makes no edge inside longer than asked', () => {
  const { des } = model('*');
  const pts = printPoints(des[0], 0), xy = chartOf(pts), tri = flipToDelaunay(earClip(xy), xy, pts);
  const r = refineOnSphere(pts, tri, 0.12);
  assert.ok(r.pts.length > pts.length, 'the big comma of * gets points inside');
  const count = new Map(), key = (u, v) => (u < v ? u + ',' + v : v + ',' + u);
  for (let i = 0; i < r.tri.length; i += 3) for (let e = 0; e < 3; e++) { const k = key(r.tri[i + e], r.tri[i + (e + 1) % 3]); count.set(k, (count.get(k) || 0) + 1); }
  let outline = 0;
  for (const [k, c] of count) {
    const [u, v] = k.split(',').map(Number);
    if (c === 1) { outline++; assert.ok((v - u === 1 || (u === 0 && v === pts.length - 1)) && v < pts.length, 'the outline is the outline\'s own pieces'); }
    else assert.ok(arcOnSphere(r.pts[u], r.pts[v]) <= 0.12 + 1e-12, 'no inside edge longer than 0.12');
  }
  assert.equal(outline, pts.length);
});

test('the lines: each tile edge and each mirror once, glide axes for every tile, in the canvas\'s own pieces', () => {
  const G = geometry('S');
  for (const k of ['*532', '532', '3*2', '5x', '*', 'x', '22', '*99', '9x', '1']) {
    const { D, A, T } = model(k);
    const L = lineSet({ D, A, tiles: T });
    const pieces = (f) => f.length / 6;
    // the canvas's sampling of an arc: stepsFor() and lerp() of pattern.js draw(), on the sphere
    const stepsFor = (a, b) => Math.max(2, Math.ceil(G.dist(a, b) / 0.11)), lerp = (a, b, t) => G.norm([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    const ends = (f) => { const out = []; for (let i = 0; i < f.length; i += 6) out.push([[f[i], f[i + 1], f[i + 2]], [f[i + 3], f[i + 4], f[i + 5]]]); return out; };
    // the edges, counted: every tile has n, two tiles share each
    const unique = (T.length * D.n) / 2;
    let edgePieces = 0, expected = 0;
    const starOf = new Array(D.n).fill(-1);
    A.stars.forEach((s, j) => s.edges.forEach((e) => { starOf[e] = j; }));
    for (let i = 0; i < D.n; i++) expected += stepsFor(D.verts[i], D.verts[(i + 1) % D.n]) * T.length / 2;
    edgePieces = pieces(L.edges) + L.edgesOn.reduce((s, f) => s + pieces(f), 0);
    assert.equal(edgePieces, expected, `${k}: ${unique} edges, every piece once`);
    const mirrorPieces = L.stars.reduce((s, f) => s + pieces(f), 0), mirrorExpected = D.edges.reduce((s, e, i) => s + (starOf[i] >= 0 ? stepsFor(D.verts[i], D.verts[(i + 1) % D.n]) * T.length / 2 : 0), 0);
    assert.equal(mirrorPieces, mirrorExpected, `${k}: the mirrors' pieces`);
    assert.equal(L.edgesOn.reduce((s, f) => s + pieces(f), 0), mirrorExpected, `${k}: the tile edges on mirrors are the mirrors`);
    // a glide's axis: once for every tile, its two ends and the canvas's steps
    A.glides.forEach((g, j) => {
      if (!g.seg) return;
      assert.equal(L.glides[j].length, 7 * T.length, `${k}: glide ${j}`);
      T.forEach((t, i) => {
        const a = ap(t.M, g.seg[0]), b = ap(t.M, g.seg[1]), f = L.glides[j];
        for (let c = 0; c < 3; c++) { assert.equal(f[7 * i + c], a[c]); assert.equal(f[7 * i + 3 + c], b[c]); }
        assert.equal(f[7 * i + 6], stepsFor(a, b));
      });
    });
    // each piece runs between two of the canvas's points of its arc, on the ball
    for (const f of [L.edges, ...L.edgesOn, ...L.stars]) {
      for (const [a, b] of ends(f)) assert.ok(Math.abs(Math.hypot(...a) - 1) < 1e-6 && Math.abs(Math.hypot(...b) - 1) < 1e-6);
    }
    // the first edge of the first tile, piece by piece, is pattern.js's line() of it
    if (D.n) {
      const a = D.verts[0], b = D.verts[1], st = stepsFor(a, b), pts = arcPoints(a, b);
      assert.equal(pts.length, st + 1);
      for (let s = 1; s < st; s++) { const q = lerp(a, b, s / st); for (let c = 0; c < 3; c++) assert.equal(pts[s][c], q[c]); }
      assert.equal(stepsOnSphere(a, b), st);
      const m = lerpOnSphere(a, b, 0.5), q = lerp(a, b, 0.5);
      for (let c = 0; c < 3; c++) assert.equal(m[c], q[c]);
    }
  }
});

test('the print: as many triangles as the shapes times the tiles, and drawn by gather()\'s rule of room', () => {
  for (const k of ['*532', '532', '2*9', '1']) {
    const { T, des } = model(k);
    const S = commaSet({ des, tiles: T, b: 0 });
    assert.equal(S.pos.length % 3, 0);
    assert.equal(S.idx.length % 3, 0);
    for (let i = 0; i < S.idx.length; i++) assert.ok(S.idx[i] < S.pos.length / 3);
    for (let i = 0; i < S.pos.length; i += 3) assert.ok(Math.abs(Math.hypot(S.pos[i], S.pos[i + 1], S.pos[i + 2]) - 1) < 1e-4);
    // gather(): no print below 1.2 px of room; a shape where the room is at least its min
    assert.equal(commaCount(S.ends, 1.1), 0);
    const mins = des.map((d) => d.min);
    for (const px of [1.5, 2.4, 5, 10.9, 11, 30]) {
      const want = mins.filter((m) => px >= m).length, got = commaCount(S.ends, px);
      const byShape = S.ends.filter((e) => px >= e.min);
      assert.equal(byShape.length, want);
      assert.equal(got, byShape.length ? byShape[byShape.length - 1].end : 0);
    }
  }
  // print()'s thinning: every point at bucket 0, every third at 1, every fifth at 2 (for the 79 and 47 point commas)
  assert.deepEqual([printSkip(79, 0), printSkip(79, 1), printSkip(79, 2), printSkip(47, 1), printSkip(47, 2), printSkip(12, 2)], [1, 3, 5, 3, 5, 1]);
});

// ---- the limb and the dashes, against pattern.js draw()'s own rules on the sphere (copied here as the canvas runs them)
const GS = geometry('S');
const lerpC = (a, b, t) => GS.norm([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
const stepsC = (a, b) => Math.max(2, Math.ceil(GS.dist(a, b) / 0.11));
const mul3 = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[3 * r + c] = A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c]; return o; };
/** pattern.js closed() on the sphere: one tile's outline (its points in view coordinates): the straight pieces it strokes (points of the unit disc) and its arcs along the rim ([from, to, anticlockwise], canvas angles). */
function closedRef(pts, flip) {
  const m = pts.length, segs = [], arcs = [];
  let any = false, all = true;
  for (const p of pts) { if (p[2] >= 0) any = true; else all = false; }
  if (!any) return { segs, arcs };
  if (all) { for (let i = 0; i < m; i++) segs.push([pts[i][0], pts[i][1], pts[(i + 1) % m][0], pts[(i + 1) % m][1]]); return { segs, arcs }; }
  const rim = (a, b) => { const t = a[2] / (a[2] - b[2]), x = a[0] + t * (b[0] - a[0]), y = a[1] + t * (b[1] - a[1]), l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const ang = (e) => -Math.atan2(e[1], e[0]);
  let i0 = 0;
  while (!(pts[(i0 + m - 1) % m][2] < 0 && pts[i0][2] >= 0)) i0++;
  const e0 = rim(pts[(i0 + m - 1) % m], pts[i0]);
  let pen = e0, out = null;
  for (let k = 0; k < m; k++) {
    const p = pts[(i0 + k) % m], q = pts[(i0 + k + 1) % m];
    if (p[2] >= 0) {
      if (out) { const e = rim(pts[(i0 + k + m - 1) % m], p); arcs.push([ang(out), ang(e), !flip]); pen = e; out = null; }
      segs.push([pen[0], pen[1], p[0], p[1]]); pen = p;
      if (q[2] < 0) { out = rim(q, p); segs.push([pen[0], pen[1], out[0], out[1]]); pen = out; }
    }
  }
  if (out) arcs.push([ang(out), ang(e0), !flip]);
  return { segs, arcs };
}
/** pattern.js line() on the sphere: the straight pieces of an open line (only between points in front). */
function lineRef(a, b, steps) {
  const segs = [];
  let prev = null;
  for (let s = 0; s <= steps; s++) {
    const p = s === 0 ? a : s === steps ? b : lerpC(a, b, s / steps);
    if (p[2] < 0) { prev = null; continue; }
    if (prev) segs.push([prev[0], prev[1], p[0], p[1]]);
    prev = p;
  }
  return segs;
}
/** Is every segment of `want` among `got` (either way round, to eps), and every one of `got` among `want`? */
function sameSegments(want, got, eps) {
  const near = (s, t) => (Math.abs(s[0] - t[0]) < eps && Math.abs(s[1] - t[1]) < eps && Math.abs(s[2] - t[2]) < eps && Math.abs(s[3] - t[3]) < eps) || (Math.abs(s[0] - t[2]) < eps && Math.abs(s[1] - t[3]) < eps && Math.abs(s[2] - t[0]) < eps && Math.abs(s[3] - t[1]) < eps);
  const missing = want.filter((s) => !got.some((t) => near(s, t))), extra = got.filter((t) => !want.some((s) => near(s, t)));
  return { missing: missing.length, extra: extra.length };
}

test('at the limb the card strokes what the canvas strokes: outlines on to the rim, mirrors to their last point in front', () => {
  const rnd = rng(11);
  let views = 0, crossing = 0;
  for (const k of ['*532', '532', '*432', '3*2', '2*5', '*55', '5x', '*', 'x', '*99', '2*9', '1']) {
    const { D, A, T } = model(k), L = lineSet({ D, A, tiles: T }), n = D.n;
    const starOf = new Array(n).fill(-1);
    A.stars.forEach((s, j) => s.edges.forEach((e) => { starOf[e] = j; }));
    for (let v = 0; v < 12; v++) {
      const V = rotation(rnd), wantE = [], wantM = A.stars.map(() => []);
      for (const t of T) {
        // gather(): a tile with its middle and every corner behind the ball is passed over
        const M = mul3(V, t.M), c = ap(M, D.at), P = D.verts.map((q) => ap(M, q));
        if (!(c[2] > 0 || P.some((p) => p[2] > 0))) continue;
        const pts = [];
        for (let i = 0; i < n; i++) { const a = P[i], q = P[(i + 1) % n], st = stepsC(a, q); pts.push(a); for (let s = 1; s < st; s++) pts.push(lerpC(a, q, s / st)); }
        if (n) wantE.push(...closedRef(pts, t.flip).segs);
        for (let i = 0; i < n; i++) if (starOf[i] >= 0) wantM[starOf[i]].push(...lineRef(P[i], P[(i + 1) % n], stepsC(P[i], P[(i + 1) % n])));
      }
      const card = (f, mode) => { const out = []; for (let i = 0; i < f.length; i += 6) { const s = limbPiece(ap(V, [f[i], f[i + 1], f[i + 2]]), ap(V, [f[i + 3], f[i + 4], f[i + 5]]), mode); if (s) out.push(s); } return out; };
      // (the card's points are single precision, 6e-8 apart from the canvas's; a cut at the limb where a piece crosses it
      // at a slant moves more: 2e-5 of the radius is 0.004 px on a desk's ball)
      const gotE = [L.edges, ...L.edgesOn].flatMap((f) => card(f, 0));
      const r = sameSegments(wantE, gotE, 2e-5);
      assert.deepEqual(r, { missing: 0, extra: 0 }, `${k} view ${v}: the tile outlines`);
      L.stars.forEach((f, j) => assert.deepEqual(sameSegments(wantM[j], card(f, 1), 2e-5), { missing: 0, extra: 0 }, `${k} view ${v}: mirror ${j}`));
      // mode 2: an outline's pieces across the limb, and those only
      for (const f of L.edgesOn) {
        const all = card(f, 0), across = card(f, 2), inFront = card(f, 1);
        assert.equal(across.length + inFront.length, all.length);
        crossing += across.length;
      }
      views++;
    }
  }
  assert.ok(views >= 144 && crossing > 100, `${views} views, ${crossing} outline pieces across the limb under mirrors`);
});

test('the canvas strokes the whole rim with the tile outlines, once round: the card\'s ring', () => {
  // closed() strokes the rim from where each tile's outline goes behind the ball to where it comes back. Over all the
  // tiles the rim cuts, those arcs are the whole rim, each point once: the card draws that stroke as one ring
  const rnd = rng(23);
  const TAU = 2 * Math.PI, mod = (x) => ((x % TAU) + TAU) % TAU;
  for (const k of ['*532', '532', '3*2', '2*5', '5x', '*', 'x', '22', '*99', '2*9']) {
    const { D, T } = model(k), n = D.n;
    for (let v = 0; v < 12; v++) {
      const V = rotation(rnd), arcs = [];
      for (const t of T) {
        const M = mul3(V, t.M), c = ap(M, D.at), P = D.verts.map((q) => ap(M, q));
        if (!(c[2] > 0 || P.some((p) => p[2] > 0))) continue;
        const pts = [];
        for (let i = 0; i < n; i++) { const a = P[i], q = P[(i + 1) % n], st = stepsC(a, q); pts.push(a); for (let s = 1; s < st; s++) pts.push(lerpC(a, q, s / st)); }
        arcs.push(...closedRef(pts, t.flip).arcs);
      }
      // each arc's span, the way the canvas runs it (anticlockwise false: the angle grows from `from` to `to`)
      const span = ([s, e, anti]) => (anti ? mod(s - e) : mod(e - s));
      const total = arcs.reduce((x, a) => x + span(a), 0);
      assert.ok(Math.abs(total - TAU) < 1e-6, `${k} view ${v}: the arcs add up to ${total}, not once round`);
      for (let i = 0; i < 720; i++) {
        const th = (i + 0.5) * (TAU / 720);
        assert.ok(arcs.some(([s, e, anti]) => (anti ? mod(s - th) <= mod(s - e) : mod(th - s) <= mod(e - s))), `${k} view ${v}: the rim at ${th.toFixed(3)} is not stroked`);
      }
    }
  }
});

test('the glide dashes are the canvas\'s: each tile\'s piece a subpath, its dashes afresh after a run behind the ball', () => {
  const rnd = rng(31);
  let checked = 0, on = 0, cut = 0;
  for (const k of ['x', '2x', '5x', '9x']) {
    const { D, A, T } = model(k), L = lineSet({ D, A, tiles: T });
    for (let v = 0; v < 16; v++) {
      const V = rotation(rnd), R = [120, 221, 400][v % 3], w = [2.1, 1.4, 0.8][v % 3], dOn = 3.2 * w, dOff = 3 * w, per = dOn + dOff;
      A.glides.forEach((g, j) => {
        if (!g.seg) return;
        T.forEach((t, i) => {
          const dashes = [];
          glideDashes(L.glides[j], i, V, R, dOn, dOff, (x0, y0, x1, y1) => dashes.push([x0, y0, x1, y1]));
          // the canvas: the piece's points through mul(V, t.M), the subpaths between points behind, dashed from each start
          const M = mul3(V, t.M), a = ap(M, g.seg[0]), b = ap(M, g.seg[1]), st = stepsC(a, b), pts = [];
          for (let s = 0; s <= st; s++) pts.push(s === 0 ? a : s === st ? b : lerpC(a, b, s / st));
          let acc = 0, prev = null;
          for (const p of pts) {
            if (p[2] < 0) { prev = null; acc = 0; cut++; continue; }
            if (prev) {
              const P0 = [R * prev[0], -R * prev[1]], P1 = [R * p[0], -R * p[1]], len = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]);
              for (let u = 0.13; u < len; u += 0.37) {
                const d = acc + u, ph = d % per;
                if (Math.abs(ph) < 1e-3 || Math.abs(ph - dOn) < 1e-3 || Math.abs(ph - per) < 1e-3) continue;
                const want = ph < dOn, x = P0[0] + ((P1[0] - P0[0]) * u) / len, y = P0[1] + ((P1[1] - P0[1]) * u) / len;
                const got = dashes.some(([x0, y0, x1, y1]) => {
                  const ex = x1 - x0, ey = y1 - y0, ee = ex * ex + ey * ey, tt = ee > 0 ? Math.max(0, Math.min(1, ((x - x0) * ex + (y - y0) * ey) / ee)) : 0;
                  return Math.hypot(x - x0 - tt * ex, y - y0 - tt * ey) < 1e-6;
                });
                assert.equal(got, want, `${k} view ${v} glide ${j} tile ${i}: at ${d.toFixed(3)} px along a subpath`);
                checked++; if (want) on++;
              }
              acc += len;
            } else acc = 0;
            prev = p;
          }
        });
      });
    }
  }
  assert.ok(checked > 20000 && on > checked / 3 && cut > 50, `${checked} points checked, ${on} on a dash, ${cut} points behind the ball`);
});
