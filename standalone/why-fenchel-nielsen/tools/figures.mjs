#!/usr/bin/env node
// figures.mjs — the tutorial's drawings, made with the Fenchel–Nielsen page's own engine (../fenchel-nielsen/src):
// a state is read from the page's address (model.js `decode`), its pairs of pants are laid over the Poincaré disc
// (tree.js `tilesNear`) and drawn as SVG. Nothing is placed by hand: every polygon is the one the page computes.
//
//   node tools/figures.mjs            -> fig/*.svg, one disc a file (build.mjs puts them into the page)
//
// Each disc is its own SVG with a viewBox of 260, so the page lays them out with CSS and writes the captions as
// text (a caption inside one wide SVG would shrink with it on a phone). The names inside a disc are <text> here;
// build.mjs lifts them out and sets them over the drawing as text of the page, so they keep their size on any screen.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode, refresh, COLORS } from '../../fenchel-nielsen/src/model.js';
import { tilesNear, geometry } from '../../fenchel-nielsen/src/tree.js';
import { apply, mul, inv, tx, dist, toDisc, mdot } from '../../fenchel-nielsen/src/hyp.js';
import { STATE } from './states.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '..', 'fig');
fs.mkdirSync(out, { recursive: true });

// ---- colours: the page's own (model.js COLORS: P blue, Q vermillion, o- green, o+ purple; --accent for a cut) ---
const INK = '#1a1a1f', MUTED = '#52514a', SEAM = '#a9acb6', CUT = '#0f766e';
const [, , GREEN, PURPLE] = COLORS;
const FILL = [['#cfdff0', '#e3ecf6'], ['#f1d9ae', '#f8ead0']];           // pants 0 / pants 1, front / back: the four of the middle
const FILL_FAR = [['#eef2f7', '#f5f7fa'], ['#faf3e6', '#fdf9f1']];       // the same four, repeated

// ---- drawing -----------------------------------------------------------------------------------------------------
const VB = 260, D0 = { cx: 130, cy: 130, R: 124 };
const f1 = (v) => (Math.round(v * 10) / 10).toString();
/** Points of the geodesic from p to q (on the hyperboloid), n steps. */
function geo(p, q, n) {
  const d = dist(p, q);
  if (d < 1e-9 || n <= 1) return [p, q];
  const s = Math.sinh(d), pts = [];
  for (let k = 0; k <= n; k++) { const t = k / n, a = Math.sinh((1 - t) * d) / s, b = Math.sinh(t * d) / s; pts.push([a * p[0] + b * q[0], a * p[1] + b * q[1], a * p[2] + b * q[2]]); }
  return pts;
}
/** The hyperboloid point p in the drawing (y up, as on the page). */
const P = (p) => { const [x, y] = toDisc(p); return [D0.cx + D0.R * x, D0.cy - D0.R * y]; };
const span = (p, q) => { const a = P(p), b = P(q); return Math.hypot(a[0] - b[0], a[1] - b[1]); };
/** How many steps a side needs: by its length in the drawing. */
const steps = (p, q, fine) => Math.max(1, Math.min(26, Math.ceil(span(p, q) / fine)));
const line = (pts, start = 'M') => pts.map((p, i) => { const [X, Y] = P(p); return (i ? 'L' : start) + f1(X) + ' ' + f1(Y); }).join('');
/** The point at distance e inside the tile from the point p of a side whose outward normal is n. */
const inward = (p, n, e) => { const c = Math.cosh(e), s = Math.sinh(e); return [c * p[0] - s * n[0], c * p[1] - s * n[1], c * p[2] - s * n[2]]; };
const cutColour = (st, e) => (st.cuts[e.c].o !== undefined ? (e.s === 0 ? GREEN : PURPLE) : CUT);

let uid = 0;
/**
 * One disc as an SVG: the tiles of the model m that meet the disc of radius `reach`. The four tiles nearest the
 * middle (the two pairs of pants, front and back: one copy of the whole surface) are drawn strong.
 *   band: half the width of a cut, as a distance on the surface; dot: the radius of a cone point at the middle.
 */
function discSvg(m, label, { reach = 3.4, band = 0.034, names = true, dot = 4.4 } = {}) {
  const g = m.geo, st = m.st, tiles = tilesNear(g, reach, { max: 6000 }), id = 'fgc' + (++uid);
  // the four tiles of the middle: for every (pants, front or back) the tile nearest the middle of the disc
  const O = [0, 0, 1], best = {};
  for (const t of tiles) { const d = dist(apply(t.M, g.hex[t.y].centre), O), k = t.y + ':' + t.par; if (!best[k] || d < best[k].d) best[k] = { d, t }; }
  const core = new Set(Object.values(best).map((b) => b.t));
  const fills = {}, seams = [], seamsCore = [], bands = {}, dots = [];
  const push = (o, k, v) => { (o[k] = o[k] || []).push(v); };
  for (const t of tiles) {
    const H = g.hex[t.y], V = H.verts.map((v) => apply(t.M, v)), strong = core.has(t), nV = V.length, fine = strong ? 3 : 6;
    let size = 0;
    for (let k = 0; k < nV; k++) size = Math.max(size, span(V[k], V[(k + 1) % nV]));
    // the tile's outline
    let d = '';
    for (let k = 0; k < nV; k++) { const a = V[k], b = V[(k + 1) % nV]; d += line(geo(a, b, steps(a, b, fine)).slice(0, -1), k ? 'L' : 'M'); }
    push(fills, (strong ? 's' : 'f') + t.y + t.par, d + 'Z');
    // its sides: a seam is a thin line; a cuff carries a band of its cut's colour on this tile's side of it
    for (const sd of H.sides) {
      const a = V[sd.from], b = V[(sd.from + 1) % nV], len = span(a, b);
      if (len < 1.6 && !strong) continue;
      const pts = geo(a, b, steps(a, b, fine));
      if (sd.seam !== undefined) { if (strong) seamsCore.push(line(pts)); else if (size > 5) seams.push(line(pts)); continue; }
      // (the tile's motion carries the side's normal with it)
      const n = apply(t.M, sd.n), inner = pts.map((p) => inward(p, n, band)).reverse();
      push(bands, cutColour(st, st.pants[t.y][sd.cuff]), line(pts) + line(inner, 'L') + 'Z');
    }
    // its cone points
    H.end.forEach((en, i) => {
      if (en.kind !== 'cone') return;
      const p = apply(t.M, en.P), [X, Y] = P(p);
      dots.push({ X, Y, r: dot * 2 / (1 + p[2]), f: st.pants[t.y][i].f, z: p[2] });
    });
  }
  // (a cone point is a corner of several tiles: one dot a place)
  const seen = new Map();
  for (const dt of dots) { const k = Math.round(dt.X) + ':' + Math.round(dt.Y); if (!seen.has(k)) seen.set(k, dt); }
  let s = `<clipPath id="${id}"><circle cx="${D0.cx}" cy="${D0.cy}" r="${D0.R}"/></clipPath><circle cx="${D0.cx}" cy="${D0.cy}" r="${D0.R}" fill="#f4f5f7"/><g clip-path="url(#${id})">`;
  for (const [k, list] of Object.entries(fills)) { const strong = k[0] === 's', y = Number(k[1]), par = Number(k[2]); s += `<path d="${list.join('')}" fill="${(strong ? FILL : FILL_FAR)[y % 2][par]}"/>`; }
  if (seams.length) s += `<path d="${seams.join('')}" fill="none" stroke="${SEAM}" stroke-width="0.5"/>`;
  for (const [colour, list] of Object.entries(bands)) s += `<path d="${list.join('')}" fill="${colour}"/>`;
  if (seamsCore.length) s += `<path d="${seamsCore.join('')}" fill="none" stroke="${INK}" stroke-width="1.15" stroke-linecap="round"/>`;
  for (const dt of seen.values()) if (dt.r > 0.7) s += `<circle cx="${f1(dt.X)}" cy="${f1(dt.Y)}" r="${f1(dt.r)}" fill="${COLORS[dt.f]}" stroke="#fff" stroke-width="${dt.r > 2.5 ? 1.1 : 0.4}"/>`;
  s += `</g><circle cx="${D0.cx}" cy="${D0.cy}" r="${D0.R}" fill="none" stroke="${MUTED}" stroke-width="0.8"/>`;
  // names: of each cone point the copy nearest the middle, if it is well inside the disc
  if (names) {
    const near = {};
    for (const dt of seen.values()) if (!near[dt.f] || dt.z < near[dt.f].z) near[dt.f] = dt;
    for (const dt of Object.values(near)) {
      if (Math.hypot(dt.X - D0.cx, dt.Y - D0.cy) > 0.8 * D0.R) continue;
      const left = dt.X > D0.cx + 0.45 * D0.R;                             // (keep a name off the rim)
      s += `<text x="${f1(dt.X + (left ? -dt.r - 3 : dt.r + 3))}" y="${f1(dt.Y - dt.r - 2)}" text-anchor="${left ? 'end' : 'start'}" fill="${COLORS[dt.f]}" class="fg-name">${'PQRS'[dt.f]}${st.orders[dt.f]}</text>`;
    }
  }
  return { svg: wrap(s, label), tiles: tiles.length };
}
const wrap = (body, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VB} ${VB}" role="img" aria-label="${label.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">${body}</svg>\n`;

/** Stand the model so that the cut `id` runs level through the middle of the disc, the pair of pants `y` above it. */
function standOnCut(m, id, y) {
  const st = m.st, i = st.pants[y].findIndex((e) => e.c === id), H = geometry(st).hex[y], K = H.end[i].K, L = st.cuts[id].len;
  st.root = y;
  st.view = inv(mul(K, tx(L / 2)));
  return refresh(m);
}

const sizes = {};
const save = (name, text) => { fs.writeFileSync(path.join(out, name + '.svg'), text); sizes[name] = text.length; };

// ---- figure: one shape, three ways to cut it ---------------------------------------------------------------------
const WAYS = { A: 'the cut round the cone points P and Q', B: 'the cut round P and one end of the handle', C: 'the cut round Q and that end of the handle' };
const tilesDrawn = {};
for (const k of ['A', 'B', 'C']) {
  const r = discSvg(decode(STATE[k]), `The pattern of the twice-punched donut o33 in the Poincare disc, tiled by its two pairs of pants: the waist of the handle and ${WAYS[k]}. The cone points P and Q stand where they stand in the other two pictures.`);
  save('chart-' + k.toLowerCase(), r.svg); tilesDrawn[k] = r.tiles;
}

// ---- figure: what a slider does ------------------------------------------------------------------------------------
// The surface stands on its second cut (the one round P and Q), which runs level through the middle; the pair of
// pants above it is the one the picture stands on, and stays.
for (const [name, set, say] of [
  ['twist-minus', { tw: -0.25 }, 'its Twist at minus a quarter of a turn: the pair of pants below the cut, with P and Q, has slid a quarter of the cut to the left'],
  ['twist-zero', {}, 'as the page opens: Twist 0, Length 3.6'],
  ['twist-plus', { tw: 0.25 }, 'its Twist at plus a quarter of a turn: the pair of pants below the cut, with P and Q, has slid a quarter of the cut to the right'],
  ['length-short', { len: 2.4 }, 'its Length at 2.4: the polygons on both sides of the cut are narrower along it and reach farther from it'],
  ['length-long', { len: 5.0 }, 'its Length at 5: the polygons on both sides of the cut are longer along it and lie closer to it'],
]) {
  const m = decode(STATE.A);
  if (set.tw !== undefined) m.st.cuts[2].tw = set.tw;
  if (set.len !== undefined) m.st.cuts[2].len = set.len;
  standOnCut(m, 2, 0);
  save(name, discSvg(m, `The twice-punched donut o33 in the Poincare disc, standing on its second cut, which runs level through the middle, ${say}.`, { reach: 3.2, band: 0.042, dot: 6.4 }).svg);
}

// ---- figure: the pieces alone ---------------------------------------------------------------------------------------
// The two pairs of pants of state A, each alone: its polygon and the polygon's mirror image across one seam.
const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
/** The slide that carries the origin to the point p. */
const fromPoint = (p) => { const d = Math.acosh(Math.max(1, p[2])), phi = Math.atan2(p[1], p[0]); return mul(rotZ(phi), mul(tx(d), rotZ(-phi))); };
/** The point at distance e from v towards w. */
const along = (v, w, e) => { const d = dist(v, w), s = Math.sinh(d), a = Math.sinh(d - e) / s, b = Math.sinh(e) / s; return [a * v[0] + b * w[0], a * v[1] + b * w[1], a * v[2] + b * w[2]]; };
/** The fourth corner of the little square at v with neighbours a, b (a + b - v, put back on the sheet: near enough for a mark). */
const fourth = (v, a, b) => { const c = [a[0] + b[0] - v[0], a[1] + b[1] - v[1], a[2] + b[2] - v[2]], k = Math.sqrt(-mdot(c, c)); return [c[0] / k, c[1] / k, c[2] / k]; };
{
  const m = decode(STATE.A), g = m.geo, st = m.st;
  for (const [y, seamK, name, up, label] of [
    [0, 1, 'piece-hexagon', 1, 'A pair of pants with three cuffs, 2, 2 and 3.6 long, unrolled into the Poincare disc: a right-angled hexagon and its mirror image, side by side along a seam. Each cuff is half in one and half in the other.'],
    [1, 1, 'piece-quadrilateral', -1, 'A pair of pants with one cuff, 3.6 long, and the cone points P and Q of order 3, unrolled into the Poincare disc: a quadrilateral with two right angles on the cuff and an angle of pi over 3 at P and at Q, and its mirror image across the seam from Q to the cuff.'],
  ]) {
    const H = g.hex[y], nV = H.verts.length, toC = inv(fromPoint(H.centre));
    // the polygon and its mirror image, side by side, the pair centred, the cuff they share up or down
    let pair = [toC, mul(toC, H.refl[seamK])];
    const mid = apply(pair[1], H.centre), turn = rotZ(-Math.atan2(mid[1], mid[0])), shift = tx(-dist([0, 0, 1], mid) / 2);
    pair = pair.map((M) => mul(shift, mul(turn, M)));
    const cuffI = st.pants[y].findIndex((e) => e.c === 2), cuffMid = apply(pair[0], H.end[cuffI].b);
    if (Math.sign(cuffMid[1]) === up) pair = pair.map((M) => mul([1, 0, 0, 0, -1, 0, 0, 0, 1], M));       // (cut 2 at the bottom of the hexagon, at the top of the quadrilateral)
    let s = `<circle cx="${D0.cx}" cy="${D0.cy}" r="${D0.R}" fill="#f4f5f7"/>`, tags = '';
    pair.forEach((M, q) => {
      const V = H.verts.map((v) => apply(M, v));
      let d = '';
      for (let j = 0; j < nV; j++) { const a = V[j], b = V[(j + 1) % nV]; d += line(geo(a, b, steps(a, b, 2.5)).slice(0, -1), j ? 'L' : 'M'); }
      s += `<path d="${d}Z" fill="${FILL[y][q]}"/>`;
      // right-angle marks: at every corner but a cone point's
      V.forEach((v, j) => {
        if (H.end.some((en) => en.kind === 'cone' && dist(apply(M, en.P), v) < 1e-7)) return;
        const a = along(v, V[(j + nV - 1) % nV], 0.13), b = along(v, V[(j + 1) % nV], 0.13);
        s += `<path d="${line([a, fourth(v, a, b), b])}" fill="none" stroke="${MUTED}" stroke-width="0.7"/>`;
      });
      for (const sd of H.sides) {
        const a = V[sd.from], b = V[(sd.from + 1) % nV], pts = geo(a, b, steps(a, b, 2.5));
        if (sd.seam !== undefined) { s += `<path d="${line(pts)}" fill="none" stroke="${INK}" stroke-width="1.15" stroke-linecap="round"/>`; continue; }
        const e = st.pants[y][sd.cuff], colour = cutColour(st, e), n = apply(M, sd.n);
        s += `<path d="${line(pts)}${line(pts.map((p) => inward(p, n, 0.05)).reverse(), 'L')}Z" fill="${colour}"/>`;
        if (q === 0) {
          const [X, Y] = P(inward(pts[Math.floor(pts.length / 2)], n, -0.2)), nm = st.cuts[e.c].o !== undefined ? (e.s === 0 ? 'o⁻' : 'o⁺') : 'cut 2';
          const anchor = X < D0.cx - 40 ? 'end' : X > D0.cx + 40 ? 'start' : 'middle';
          tags += `<text x="${f1(X)}" y="${f1(Y + 5)}" text-anchor="${anchor}" fill="${colour}" class="fg-name">${nm}</text>`;
        }
      }
      H.end.forEach((en, i) => {
        if (en.kind !== 'cone') return;
        const f = st.pants[y][i].f, [X, Y] = P(apply(M, en.P));
        s += `<circle cx="${f1(X)}" cy="${f1(Y)}" r="4.6" fill="${COLORS[f]}" stroke="#fff" stroke-width="1.2"/>`;
        if (q === 0) tags += `<text x="${f1(X + (X < D0.cx - 30 ? -8 : 8))}" y="${f1(Y + (Y > D0.cy ? 19 : -8))}" text-anchor="${X < D0.cx - 30 ? 'end' : 'start'}" fill="${COLORS[f]}" class="fg-name">${'PQRS'[f]}${st.orders[f]}</text>`;
      });
    });
    s += `<circle cx="${D0.cx}" cy="${D0.cy}" r="${D0.R}" fill="none" stroke="${MUTED}" stroke-width="0.8"/>` + tags;
    save(name, wrap(s, label));
  }
}

for (const [k, v] of Object.entries(sizes)) console.log(k.padEnd(22), String(v).padStart(7), 'bytes');
console.log('total', Object.values(sizes).reduce((a, b) => a + b, 0), 'bytes; tiles drawn in the three charts:', JSON.stringify(tilesDrawn));
