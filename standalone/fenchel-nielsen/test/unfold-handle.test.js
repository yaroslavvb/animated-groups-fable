// Unfold on a surface with handles (his note of Wed 9 Dec 2026: "Inspired by the unfolding example of "The Twist of
// O," can you also add more unfolding visualizations to groups with O symmetry? Groups with handles, uh, I want to
// have ability to click unfold and visualize the unfolding for them."). src/unfold-handle.js makes the scene: the
// cell, its tile, the ball with handles it closes to, the fold; unfold-hyp.js and unfold.js play it. These tests hold
// the key, the tile as a tile of its group, the closing of every cut, the motion, the pattern's copies and the first
// leg, in node; tools/check.mjs looks at the page.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canUnfold, buildUnfold, mapUnfold, unfoldLines, unfoldPoints, paperOf, pageLook, creaseAlpha,
  tilingOf, mapTiling, tilingLines, layoutOf, stateWithLead, wordsAt, placeOnFigure, leadLook, frameFor, frameOverPattern,
} from '../src/unfold.js';
import { hypUnfoldKey, canUnfoldHyp } from '../src/unfold-hyp.js';
import { handleUnfoldKey, canUnfoldHandle, handleParts, handleWorld, buildUnfoldHandle, mapUnfoldHandle, growCopies, foldMesh, tileMesh, ringsFor, HANDLE, RINGS, SHOW } from '../src/unfold-handle.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build, pose } from '../src/figure.js';
import { form, apply, mul, inv, dist, fromDisc, toDisc } from '../../the-folding/hyperbolic/src/h2.js';

const THEME = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] };
const finite = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
const keyOf = (s) => hypUnfoldKey(sigOf(makeModel(parseSignature(s))));
const scenes = new Map();
const sceneOf = (s) => { if (!scenes.has(s)) scenes.set(s, buildUnfold(keyOf(s))); return scenes.get(s); };
const figureOf = (s) => { const m = makeModel(parseSignature(s)), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }; return { pose: pose(build(view), view), feats: featuresOf(m) }; };

/** [the signature as it is typed, its key, handles, cone points] */
const CASES = [['o2', 'h:o2', 1, [2]], ['o3', 'h:o3', 1, [3]], ['o33', 'h:o3.3', 1, [3, 3]], ['o2222', 'h:o2.2.2.2', 1, [2, 2, 2, 2]], ['oo', 'h:oo', 2, []], ['oo3', 'h:oo3', 2, [3]], ['ooo', 'h:ooo', 3, []], ['oooo', 'h:oooo', 4, []], ['ooooooo', 'h:ooooooo', 7, []]];
const SIGS = CASES.map((c) => c[0]);

test('the key: a closed surface with handles and cone points has one, by its signature, and no other surface', () => {
  for (const [s, key, g, cones] of CASES) {
    assert.equal(keyOf(s), key, s);
    assert.ok(canUnfoldHandle(key) && canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
    assert.deepEqual(handleParts(key), { handles: g, cones });
  }
  // no key: a cusp, a mirror, a funnel or a cross-cap beside the handle; the flat torus is the plane's own
  for (const s of ['oi', 'oii', 'o*', 'o*i', 'of', 'off', 'oof', 'ox']) assert.equal(keyOf(s), null, s);
  assert.equal(handleUnfoldKey({ orders: [], handles: 1, mirrors: [] }), null, 'the torus with no cone point is flat');
  assert.equal(handleUnfoldKey({ orders: [2, 3], handles: 0, mirrors: [] }), null, 'no handle');
  assert.equal(handleUnfoldKey({ orders: [2], handles: 1, mirrors: [[2]] }), null, 'a mirror');
  assert.equal(handleUnfoldKey({ orders: [Infinity], handles: 1, mirrors: [] }), null, 'a cusp');
  assert.equal(handleUnfoldKey({ orders: [2], handles: HANDLE.handlesMost + 1, mirrors: [] }), null, 'more handles than it draws');
  for (const k of ['o', 'h:o', 'h:', 'h:o1', 'h:o2.', 'h:o.2', 'h:2o', 'h:O2', 'h:o2 ', 'h:o2*3', 'h:x2', '', null, undefined, 7, 'toString']) {
    assert.equal(canUnfoldHandle(k), false, String(k));
    assert.equal(buildUnfoldHandle(k), null, String(k));
  }
  // the pillows keep their keys
  assert.equal(keyOf('3333'), 'h:3.3.3.3');
  assert.equal(canUnfoldHandle('h:3.3.3.3'), false);
});

test('the tile is a tile of the surface\'s group: its area, its side pairings (every one a slide), its corners', () => {
  for (const [s, key, g, cones] of CASES) {
    const W = handleWorld(key), D = W.D, ne = D.edges.length, k = 4 * g + cones.length;
    assert.equal(W.cell.k, k, `${s}: the cell has four sides for each handle and one for each cone point`);
    assert.equal(ne, 2 * k - 4, `${s}: the tile's sides`);
    const want = 2 * Math.PI * (2 * g - 2 + cones.reduce((a, n) => a + 1 - 1 / n, 0));
    assert.ok(Math.abs(D.area - want) < 1e-6 * want, `${s}: the area ${D.area} is the orbifold's ${want}`);
    assert.ok(D.contains(D.centre) && D.radius > 0);
    for (let e = 0; e < ne; e++) {
      const E = D.edges[e], p = E.partner;
      assert.equal(E.kind, 'cut');
      assert.equal(E.motion.kind, 'translation', `${s}: side ${e} is paired by a slide`);
      assert.ok(p >= 0 && D.edges[p].partner === e && p !== e, `${s}: side ${e} has a partner, and is its partner's`);
      assert.equal(D.edges[p].cls, E.cls); assert.equal(D.edges[p].hue, E.hue);
      // the pairing takes the partner's ends onto this side's, the other way round, and its own partner's undoes it
      const a = D.verts[e], b = D.verts[(e + 1) % ne], pa = D.verts[p], pb = D.verts[(p + 1) % ne], tol = 1e-4 * (1 + D.radius ** 4);
      assert.ok(dist(apply(E.g, pa), b) < tol && dist(apply(E.g, pb), a) < tol, `${s}: side ${e}: its pairing carries its partner onto it`);
      const m = mul(E.g, D.edges[p].g), size = Math.max(...E.g.map(Math.abs));
      assert.ok(m.every((x, i) => Math.abs(x - (i % 4 === 0 ? 1 : 0)) < 1e-9 * size * size), `${s}: side ${e}: the two pairings undo one another`);
      // the copy across the side lies beyond it
      const c = apply(E.g, D.centre);
      assert.ok(form(c, E.normal) < 0 && !D.contains(c), `${s}: the copy across side ${e} lies beyond it`);
    }
    // round every corner of the surface the tile's corners make a full turn, or 2π / n at a cone point
    const seen = new Array(ne).fill(false), turns = [];
    for (let v0 = 0; v0 < ne; v0++) {
      if (seen[v0]) continue;
      let v = v0, sum = 0, len = 0;
      do { seen[v] = true; sum += D.angles[v]; len++; v = (D.edges[v].partner + 1) % ne; } while (v !== v0 && len < 99);
      turns.push(sum);
    }
    const full = turns.filter((t) => Math.abs(t - 2 * Math.PI) < 1e-6).length, coneTurns = turns.filter((t) => Math.abs(t - 2 * Math.PI) >= 1e-6).map((t) => Math.round((2 * Math.PI) / t)).sort((a, b) => a - b);
    assert.equal(full, 2 * g - 1 + cones.filter((n) => n === 1).length, `${s}: ${2 * g - 1} places where two cuts cross`);
    assert.deepEqual(coneTurns, cones.slice().sort((a, b) => a - b), `${s}: one corner class for each cone point, with its angle`);
  }
});

test('the scene has the shape unfold.js plays: mesh, lines, marks, print, stops', () => {
  for (const [s, key, g, cones] of CASES) {
    const sc = sceneOf(s), W = handleWorld(key);
    assert.ok(sc && sc.hyp && sc.hyp.handle, s);
    assert.equal(sc.id, key);
    assert.equal(sc.t, 1, `${s}: left closed, as the view opens on it`);
    assert.equal(sc.nonFinite, 0);
    assert.equal(sc.group.fold, 'handle');
    assert.ok(/^ball with (a handle|\d handles)/.test(sc.group.shape), sc.group.shape);
    assert.equal(sc.duration, HANDLE.seconds); assert.equal(sc.fold.still, false);
    assert.deepEqual(sc.stops.map((x) => x.t), [0, HANDLE.book, 1]);
    assert.ok(sc.n > 2000 && sc.pos.length === 3 * sc.n && sc.M.xy.length === 2 * sc.n && sc.M.cell.length === sc.n && sc.M.tri.length % 3 === 0, `${s}: the mesh`);
    for (let i = 0; i < sc.M.tri.length; i++) assert.ok(sc.M.tri[i] < sc.n);
    assert.ok(finite(sc.pos) && sc.frame.radius > 0 && sc.size > 0 && sc.hyp.flat.radius > 0 && sc.hyp.flat.radius <= 1);
    assert.equal(sc.edges.length, W.D.edges.length);
    for (const e of sc.edges) { assert.equal(e.mirror, false); assert.ok(e.seam >= 0 && e.seam < 2 * g && e.out.length >= 9 && finite(e.out)); assert.equal(sc.seamOf.get(e.edge), e.seam); }
    assert.equal(new Set(sc.edges.map((e) => e.seam)).size, 2 * g, `${s}: a colour for each of the ${2 * g} curves it is cut along`);
    assert.equal(sc.creases.length, 1, 'the hinge');
    assert.equal(sc.cones.length, 2 * cones.length, `${s}: every cone point twice on the tile`);
    assert.deepEqual(sc.cones.filter((c) => c.cell === 0).map((c) => c.order), cones);
    for (const c of sc.cones) assert.equal(c.onMirror, false);
    assert.equal(sc.anchors.length, g);
    assert.ok(sc.print && sc.print.mode === 3 && sc.print.kind === 'shapes' && sc.print.tex.data.length === sc.print.tex.size ** 2);
    let dark = 0, light = 0;
    for (const v of sc.print.tex.data) { if (v < 100) dark++; else if (v > 156) light++; }
    assert.ok(dark > 0.004 * sc.print.tex.data.length && light > 0.5 * sc.print.tex.data.length, `${s}: the print has its commas and its ground (${dark} dark, ${light} light)`);
    // every comma lies wholly inside the tile, so the copies carry the whole pattern
    for (const d of sc.print.marks) for (const e of W.D.edges) assert.ok(Math.asinh(form(d.c, e.normal)) > d.R, `${s}: a comma reaches over the tile's edge`);
  }
});

test('flat at 0, closed at 1: the tile lies in the Poincaré disc, and every cut lies on its partner', () => {
  for (const [s, key] of CASES) {
    const sc = sceneOf(s), D = handleWorld(key).D;
    mapUnfold(sc, 0);
    for (let v = 0; v < sc.n; v++) {
      assert.ok(Math.abs(sc.pos[3 * v + 2]) < 1e-9, `${s}: flat`);
      assert.ok(Math.abs(sc.pos[3 * v] - sc.M.xy[2 * v]) < 1e-6 && Math.abs(sc.pos[3 * v + 1] - sc.M.xy[2 * v + 1]) < 1e-6, `${s}: each point where the print is read`);
    }
    mapUnfold(sc, 1);
    assert.equal(sc.nonFinite, 0);
    let gap = 0;
    for (const E of sc.edges) {
      const P = sc.edges.find((x) => x.edge === D.edges[E.edge].partner), m = E.out.length / 3;
      assert.equal(P.out.length, E.out.length);
      for (let i = 0, j = m - 1; i < m; i++, j--) gap = Math.max(gap, Math.hypot(E.out[3 * i] - P.out[3 * j], E.out[3 * i + 1] - P.out[3 * j + 1], E.out[3 * i + 2] - P.out[3 * j + 2]));
    }
    assert.ok(gap < 2e-6 * sc.frame.radius, `${s}: the two sides of a cut are ${gap} apart on the closed surface`);
    // a cone point's two copies are one point, in the plane of the rim
    for (const c of sc.cones) { const o = sc.cones.find((x) => x.cls === c.cls && x !== c); assert.ok(Math.hypot(c.p[0] - o.p[0], c.p[1] - o.p[1], c.p[2] - o.p[2]) < 1e-9 && Math.abs(c.p[2]) < 1e-9, `${s}: a cone point`); }
    // the closed ball has a front and a back: the print is read on the front, and the eye sees the sheet's underside
    let up = 0, down = 0;
    for (let v = 0; v < sc.n; v++) { if (sc.pos[3 * v + 2] > 1e-6) up++; else if (sc.pos[3 * v + 2] < -1e-6) down++; }
    assert.ok(up > 0.3 * sc.n && down > 0.3 * sc.n && Math.abs(up - down) < 0.02 * sc.n, `${s}: as much of it in front as behind (${up}, ${down})`);
    assert.ok(sc.seenTop < 0.1, `${s}: what the eye sees of the closed ball is the underside of the sheet (${sc.seenTop})`);
  }
});

test('a handle on the closed surface: a round tube, its cuff a circle in the plane across it, clear of the ball', () => {
  for (const [s, key] of CASES) {
    const sc = sceneOf(s), W = handleWorld(key), D = W.D;
    mapUnfold(sc, 1);
    for (const U of W.units) {
      assert.ok(U.R2 - (W.mouths.find((m) => m.unit === W.units.indexOf(U)).inward) >= HANDLE.bend * U.r - 1e-9, `${s}: the tube does not pinch where it turns`);
      assert.ok(U.height > U.r && U.len > 0 && U.lean >= 0 && U.gamma > 0);
    }
    for (const E of sc.edges) {
      const de = D.edges[E.edge];
      if (de.type !== 'cuff') continue;
      const U = W.units[de.unit], M = W.mouths.find((m) => m.unit === de.unit), mid = [U.apex[0] - M.inward * U.o[0], U.apex[1] - M.inward * U.o[1], 0];
      for (let i = 0; i < E.out.length; i += 3) {
        const d = Math.hypot(E.out[i] - mid[0], E.out[i + 1] - mid[1], E.out[i + 2]);
        assert.ok(Math.abs(d - U.r) < 1e-6, `${s}: a point of a cuff is ${d} from its middle, not ${U.r}`);
        // in the plane across the handle: no part of it along the way the tube runs there
        const run = [-U.o[1], U.o[0]];
        assert.ok(Math.abs((E.out[i] - mid[0]) * run[0] + (E.out[i + 1] - mid[1]) * run[1]) < 1e-6, `${s}: the cuff lies in one plane`);
      }
    }
    // (the hole: the middle of each cuff stands off the ball's rim by more than the tube is thick)
    for (const U of W.units) assert.ok(Math.hypot(U.apex[0], U.apex[1]) > Math.tanh(W.rho / 2) + 2 * U.r, `${s}: a hole under the handle`);
  }
});

test('the motion: nothing jumps on the way, where the handles are in the ball opens at once into the book, and a handle\'s foot does not move', () => {
  for (const s of ['o2', 'o33', 'oo', 'ooo']) {
    const sc = sceneOf(s), n = sc.n, STEPS = 240;
    let prev = Float32Array.from(mapUnfold(sc, 0).pos), worst = 0, bad = 0;
    for (let i = 1; i <= STEPS; i++) {
      const now = mapUnfold(sc, i / STEPS).pos;
      bad += sc.nonFinite;
      for (let k = 0; k < 3 * n; k++) { const d = Math.abs(now[k] - prev[k]); if (d > worst) worst = d; }
      prev = Float32Array.from(now);
    }
    assert.equal(bad, 0, `${s}: a bad point on the way`);
    assert.ok(worst < 0.06, `${s}: a point moves ${worst} at one of ${STEPS} steps`);
    const b = HANDLE.book, A = Float32Array.from(mapUnfold(sc, b - 1e-7).pos), B = mapUnfold(sc, b + 1e-7).pos;
    let jump = 0;
    for (let k = 0; k < 3 * n; k++) jump = Math.max(jump, Math.abs(A[k] - B[k]));
    assert.ok(jump < 1e-5, `${s}: ${jump} where the two legs meet`);
    // while the handles go in and out the ball itself stays: the points outside every strip do not move
    const recs = sc.hyp.handle.recs, at1 = Float32Array.from(mapUnfold(sc, 1).pos), mid = mapUnfold(sc, (1 + b) / 2).pos;
    let still = 0, moved = 0;
    for (let v = 0; v < n; v++) {
      const d = Math.hypot(at1[3 * v] - mid[3 * v], at1[3 * v + 1] - mid[3 * v + 1], at1[3 * v + 2] - mid[3 * v + 2]);
      if (recs[v].c < 0) { still++; assert.ok(d === 0, `${s}: a point of the ball moved while a handle did`); } else if (d > 1e-4) moved++;
    }
    assert.ok(still > 0.3 * n && moved > 0.1 * n, `${s}: the ball (${still} points) and the handles (${moved} moving)`);
    assert.ok(creaseAlpha(sc, 0) > 0.99 && creaseAlpha(sc, 1) < 0.01 && creaseAlpha(sc, b) < 0.01, 'the hinge is drawn while the tile bends');
  }
});

test('the mesh of the fold: a grid along every handle, one sheet, no triangle turned over, the outline the tile\'s own', () => {
  for (const s of ['o2', 'oo', 'oooo']) {
    const W = handleWorld(keyOf(s)), M = foldMesh(W, ringsFor(W.cell.k)), F = tileMesh(W, 6);
    for (const mesh of [M, F]) {
      assert.ok(finite(mesh.X) && finite(mesh.uv));
      // counter-clockwise in the flat tile, every one; and their areas add up to the tile's picture
      let turned = 0;
      for (let t = 0; t < mesh.tri.length; t += 3) {
        const a = mesh.tri[t], b = mesh.tri[t + 1], c = mesh.tri[t + 2];
        const d = (mesh.uv[2 * b] - mesh.uv[2 * a]) * (mesh.uv[2 * c + 1] - mesh.uv[2 * a + 1]) - (mesh.uv[2 * b + 1] - mesh.uv[2 * a + 1]) * (mesh.uv[2 * c] - mesh.uv[2 * a]);
        if (!(d >= 0)) turned++;
      }
      assert.equal(turned, 0, `${s}: triangles turned over`);
      // every vertex in the tile, each piece on its side of the hinge
      for (let v = 0; v < mesh.n; v++) {
        const x = [mesh.X[3 * v], mesh.X[3 * v + 1], mesh.X[3 * v + 2]];
        assert.ok(W.D.contains(x, 1e-7 * x[2]), `${s}: a vertex outside the tile`);
        assert.ok(mesh.piece[v] ? x[0] > 0 : x[0] <= 0, `${s}: a vertex on the wrong side of the hinge`);
      }
      // the outline's edges are the edges used once, and every one lies on a side of the tile
      const count = new Map();
      for (let t = 0; t < mesh.tri.length; t += 3) for (let e = 0; e < 3; e++) { const a = mesh.tri[t + e], b = mesh.tri[t + ((e + 1) % 3)], key = a < b ? a * mesh.n + b : b * mesh.n + a; count.set(key, (count.get(key) || 0) + 1); }
      for (const [key, c] of count) {
        assert.ok(c === 1 || c === 2, `${s}: an edge of ${c} triangles`);
        if (c !== 1) continue;
        for (const v of [Math.floor(key / mesh.n), key % mesh.n]) {
          const x = [mesh.X[3 * v], mesh.X[3 * v + 1], mesh.X[3 * v + 2]];
          assert.ok(W.D.edges.some((e) => Math.abs(form(x, e.normal)) < 1e-6 * x[2]), `${s}: an open edge inside the tile`);
        }
      }
      assert.equal(mesh.boundary.length, W.D.edges.length);
    }
    // the strips: a good part of the fold's vertices are a handle's, a row every sixteenth of its way
    const sc = sceneOf(s), inStrip = sc.hyp.handle.recs.filter((r) => r.c >= 0);
    assert.ok(inStrip.length > 0.2 * sc.n);
    const fs = new Set(inStrip.map((r) => Math.round(r.f * RINGS.rows)));
    assert.equal(fs.size, RINGS.rows + 1, `${s}: the rows of a strip`);
    // (a point of the mouth itself is known to be on it to a rounding only, and its share of the handle goes as the root of that)
    for (const r of inStrip) assert.ok(Math.abs(r.f * RINGS.rows - Math.round(r.f * RINGS.rows)) < 2e-2, `${s}: a point of a strip off its rows`);
  }
});

test('the pattern: the copies that reach the disc, each once, none on another, covering it; the slides that make them', () => {
  for (const s of SIGS) {
    const sc = sceneOf(s), W = handleWorld(keyOf(s)), D = W.D, T = tilingOf(sc), plan = T.plan, copies = plan.copies;
    assert.ok(copies.length >= 100 && copies.length <= 2400, `${s}: ${copies.length} copies`);
    assert.equal(copies[0].parent, -1);
    for (let i = 1; i < copies.length; i++) assert.ok(copies[i].parent < i && copies[i].depth === copies[copies[i].parent].depth + 1 && copies[i].edge >= 0);
    // no two in one place (the nearest two are a side pairing apart)
    let nearest = Infinity;
    for (let i = 0; i < copies.length; i++) for (let j = i + 1; j < copies.length; j++) nearest = Math.min(nearest, dist(copies[i].centre, copies[j].centre));
    assert.ok(nearest > 0.9, `${s}: two copies ${nearest} apart`);
    // the shown part of the disc is covered, each point by one copy
    const invs = copies.map((c) => inv(c.g));
    let hit = 0, twice = 0, all = 0;
    for (let i = 0; i < 700; i++) {
      const r = 0.97 * Math.sqrt((i + 0.5) / 700), a = i * 2.399963, p = fromDisc(r * Math.cos(a), r * Math.sin(a));
      let c = 0;
      for (const g of invs) { const q = apply(g, p); if (D.contains(q, -1e-6 * q[2])) c++; }
      all++; if (c) hit++; if (c > 1) twice++;
    }
    assert.ok(hit >= 0.995 * all && twice === 0, `${s}: ${hit} of ${all} points of the disc are in a copy, ${twice} in two`);
    // two phases for the first layer: the copies across the cuffs, then those across the rim
    assert.equal(plan.phases.filter((p) => p.layer === 1).length, 2);
    assert.ok(plan.T > 2 && plan.T < 9, `${s}: the pattern takes ${plan.T} s`);
    mapTiling(sc, 1);
    assert.ok(finite(T.pos) && T.shown === copies.length && T.frame.radius > 0.95 && T.frame.radius <= 1.0001, `${s}: the pattern fills the disc`);
    mapTiling(sc, 0.5);
    assert.ok(finite(T.pos) && T.shown > 1 && T.shown < copies.length);
    assert.ok(tilingLines(sc, 0.5, 1, pageLook(THEME, false)).length > sc.edges.length);
    const words = wordsAt(sc, { t: 0, tile: 0.05 });
    assert.equal(words, 'a slide along its axis');
    mapUnfold(sc, 1);
  }
  // the copies are the same however often they are asked for, and a smaller part of the disc asks for fewer
  const W = handleWorld('h:oo');
  assert.equal(growCopies(W).length, growCopies(W).length);
  assert.ok(growCopies(W, 0.9).length < growCopies(W, SHOW).length);
});

test('the journey: the page\'s figure fades into the closed ball where it stands, its handles and its spikes where the figure\'s are', () => {
  for (const s of ['o2', 'o33', 'o2222', 'oo', 'ooo']) {
    const sc = sceneOf(s), fig = figureOf(s), place = placeOnFigure(sc, fig);
    assert.ok(place && place.kind === 'fade', `${s}: ${place && place.kind}`);
    assert.ok(place.sc > 0 && Number.isFinite(place.turn));
    // each cone point takes a feature of its order, each a different one
    const cls = [...new Set(sc.cones.map((c) => c.cls))], got = cls.map((c) => place.match.get(c));
    assert.equal(new Set(got).size, cls.length);
    for (const c of sc.cones) { const f = fig.feats[place.match.get(c.cls)]; assert.ok(f && f.order === c.order, `${s}: a cone point of order ${c.order} takes ${f && f.order}`); }
    // the handles point where the figure's do: each anchor, turned, lies near the far end of one of the figure's loops
    const dirs = fig.pose.tubes.map((tb) => { const q = tb.path[tb.path.length >> 1]; return Math.atan2(q[2] - place.home.c[2], -(q[0] - place.home.c[0])); });
    assert.equal(dirs.length, sc.anchors.length, `${s}: the figure has as many handles`);
    mapUnfold(sc, 1);
    const cf = sc.frame.center;
    for (const a of sc.anchors) {
      const w = place.toWorld([a.xy[0], a.xy[1], 0]), mine = Math.atan2(w[2] - place.home.c[2], -(w[0] - place.home.c[0]));
      const off = Math.min(...dirs.map((d) => Math.abs(Math.atan2(Math.sin(d - mine), Math.cos(d - mine)))));
      assert.ok(off < 0.35, `${s}: a handle stands ${off} rad from the nearest of the figure's`);
    }
    assert.ok(cf.every(Number.isFinite));
    // the layout: three places, the tile in the middle; the first leg, then the handles, then the book
    const L = layoutOf(sc, 1.5), lay = L.lay;
    assert.equal(lay.a, 0.5);
    assert.deepEqual(L.stops.filter((x) => x.main).map((x) => x.label), ['surface', 'tile', 'pattern']);
    assert.ok(L.stops.some((x) => x.label === 'handles cut'), `${s}: the place where the handles are in is on the rail`);
    const st = stateWithLead(L, 0.5 * L.lam);
    assert.ok(st.t === 1 && Math.abs(st.w - 1) < 1e-9);
    assert.ok(leadLook(place, 0).page === 1 && leadLook(place, 1).guest === 1);
    // the eye: the page's own frame on the figure, and a frame that holds the tile and then the pattern
    const f0 = frameFor(place, sc.pos, sc.n, 1.1);
    assert.ok(Math.abs(f0.r - place.home.r) < 1e-9, `${s}: the closed ball stands inside the page's own frame`);
    mapUnfold(sc, 0);
    const f1 = frameFor(place, sc.pos, sc.n, 1.1), f2 = frameOverPattern(sc, place, 1.1, 1);
    assert.ok(f1.r >= f0.r - 1e-9 && f2.r >= f1.r - 1e-9 && Number.isFinite(f2.r));
    const paper = paperOf(sc, 0, pageLook(THEME, false), 1);
    assert.ok(paper.style.print && paper.style.printFront[0].every((x, i) => Math.abs(x - THEME.back[i]) < 1e-9), `${s}: the flat tile shows the inside, sand`);
    assert.ok(unfoldLines(sc, 1, pageLook(THEME, false)).length >= sc.edges.length + 1 && unfoldPoints(sc).length === sc.cones.length);
    mapUnfold(sc, 1);
    assert.equal(unfoldPoints(sc).length, sc.cones.length / 2, `${s}: closed, each cone point is one mark`);
  }
});

test('mapUnfoldHandle is the map unfold.js hands over to, and keeps the scene\'s own time', () => {
  const sc = sceneOf('o2');
  mapUnfoldHandle(sc, 0.3);
  assert.equal(sc.t, 0.3);
  const a = Float32Array.from(sc.pos);
  mapUnfold(sc, 0.3);
  assert.deepEqual(Float32Array.from(sc.pos), a);
  mapUnfold(sc, 7); assert.equal(sc.t, 1);
  mapUnfold(sc, -1); assert.equal(sc.t, 0);
  mapUnfold(sc, 1);
  // the middle of the flat tile is the middle of its hinge, and the closed ball is seen from its own middle
  const W = handleWorld('h:o2'), d = toDisc(apply(W.A, [0, 0, 1]));
  assert.ok(d[0] < 0 && Math.abs(d[1]) < 1e-12 && Math.abs(Math.abs(d[0]) - Math.tanh(W.rho / 2)) < 1e-12, 'the cell lies to the left of the hinge, its circle a radius away');
});
