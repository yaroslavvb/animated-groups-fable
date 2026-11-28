// hyper-grid.test.js — the disc renderer's grid of commas over a tile (src/sym/gl/pattern-gl.js, buildCommaGrid,
// Fri 27 Nov 2026): a pixel tries only the commas its cell of the tile lists, so no cell may leave out a comma whose
// cull (a ball about its middle) reaches a point of the tile in that cell. Checked on the tiles of the offered
// hyperbolic signatures and two the deep links name, with balls of every size, at random points of each tile, read
// back as the shader reads the texels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCommaGrid } from '../src/sym/gl/pattern-gl.js';
import { parse, domainOf, ALL } from '../src/sym/catalog.js';
import { apply } from '../src/sym/geom.js';

const rng = (seed) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const HYPER = [...ALL.filter((k) => domainOf(parse(k)).G.kind === 'H'), '*2334', '*237'];

// the renderer's own table of the edges' inward normals (Klein model), as setModel makes it
const normsOf = (D) => D.verts.map((a, i) => {
  const b = D.verts[(i + 1) % D.n];
  const N = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const l = Math.hypot(N[0], N[1], N[2]) || 1, u = [N[0] / l, N[1] / l, N[2] / l];
  if (u[0] * D.at[0] + u[1] * D.at[1] + u[2] * D.at[2] < 0) { u[0] = -u[0]; u[1] = -u[1]; u[2] = -u[2]; }
  return u;
});
const kleinOf = (D) => D.verts.map((v) => [v[0] / v[2], v[1] / v[2]]);
const kleinToH = (k) => { const s = 1 / Math.sqrt(1 - k[0] * k[0] - k[1] * k[1]); return [k[0] * s, k[1] * s, s]; };
const coshDist = (a, b) => a[2] * b[2] - a[0] * b[0] - a[1] * b[1];
// what the shader reads for a point of the tile (Klein model): its cell's indices, or null for every comma
const listAt = (g, k) => {
  const N = 16;
  const i = Math.min(N - 1, Math.max(0, Math.floor((k[0] - g.grid[0]) * g.grid[2])));
  const j = Math.min(N - 1, Math.max(0, Math.floor((k[1] - g.grid[1]) * g.grid[3])));
  const t = g.data.subarray((j * N + i) * 4, (j * N + i) * 4 + 4), n = t[0] & 255;
  if (n === 255) return null;
  const out = [];
  for (let m = 0; m < n; m++) { const b = m + 1; out.push((t[b >> 2] >>> (8 * (b & 3))) & 255); }
  return out;
};

test('the comma grid lists every comma whose cull reaches a point of the tile in that cell', () => {
  assert.equal(HYPER.length, 16);
  for (const k of HYPER) {
    const D = domainOf(parse(k)), G = D.G, rnd = rng(7 + k.length * 31), norms = normsOf(D), vK = kleinOf(D);
    const toAt = G.translate(G.origin, D.at);
    const reach = Math.max(...D.verts.map((v) => G.dist(v, D.at)));
    // balls about points in and around the tile, from a twentieth of its reach to more than all of it, and one that
    // takes everything (a comma whose box reaches the rim)
    const commas = [];
    for (let c = 0; c < 30; c++) {
      const C = apply(toAt, G.polar(reach * 1.6 * Math.sqrt(rnd()), rnd() * 7));
      commas.push({ cH: C, coshBound: c === 29 ? 1e9 : Math.cosh(reach * (0.05 + 1.2 * rnd())) });
    }
    const g = buildCommaGrid(norms, vK, commas);
    let tried = 0, short = 0;
    for (let s = 0; s < 4000; s++) {
      // a random point of the tile: a mix of its corners (the tile is convex in the Klein model)
      const w = vK.map(() => rnd() ** 3), sum = w.reduce((a, b) => a + b, 0);
      const p = [0, 0];
      vK.forEach((v, i) => { p[0] += (v[0] * w[i]) / sum; p[1] += (v[1] * w[i]) / sum; });
      const Q = kleinToH(p), list = listAt(g, p);
      if (list && list.length < commas.length) short++;
      commas.forEach((c, i) => {
        if (coshDist(Q, c.cH) > c.coshBound) return;          // the cull refuses this comma here
        tried++;
        assert.ok(list === null || list.includes(i), `${k}: comma ${i} reaches (${p[0].toFixed(4)}, ${p[1].toFixed(4)}) but its cell leaves it out`);
      });
    }
    assert.ok(tried > 0, `${k}: some balls reach the tile`);
    assert.ok(short > 0, `${k}: some cells list fewer than all (${JSON.stringify(g.stats)})`);
  }
});

test('the comma grid packs a count and up to 15 indices a byte each, and 255 for a cell that would list more', () => {
  const D = domainOf(parse('*237')), norms = normsOf(D), vK = kleinOf(D);
  const mid = [(vK[0][0] + vK[1][0] + vK[2][0]) / 3, (vK[0][1] + vK[1][1] + vK[2][1]) / 3];
  const ball = () => ({ cH: kleinToH(mid), coshBound: Math.cosh(5) });      // takes the whole tile
  const g15 = buildCommaGrid(norms, vK, Array.from({ length: 15 }, ball));
  assert.deepEqual(listAt(g15, mid), Array.from({ length: 15 }, (_, i) => i));
  assert.equal(g15.stats.over, 0);
  const g16 = buildCommaGrid(norms, vK, Array.from({ length: 16 }, ball));
  assert.equal(listAt(g16, mid), null);
  assert.ok(g16.stats.over > 0 && g16.stats.cells === 0);
});
