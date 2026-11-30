// symbols.js — the four cone points' SYMBOLS: P a disc, Q a square, R a diamond, S a triangle, each in its own colour
// (the Voronoi chainmail's marks: chainmail-layer.js). Pure: strings and numbers, no DOM.
//
// His ask (Sun 29 Nov 2026, about 15:00, from the page's Session tab): "Use the symbols as much as possible instead of
// P3, Q3, R3, S3, I want to have a legend, and then in many other places, just use the symbols. For instance, in the
// visualization of the sphere, don't get rid of the label marking. Just have the symbols, and also perhaps use 3d
// icons of symbols. Take the little embossed versions of the four different symbols and render as if they're stuck on
// top of that sphere, when doing the "smooth" animation (on top of sphere)". So:
//
//   · a LEGEND says once which symbol is which cone point and its order (page.template.html #sym-key);
//   · wherever the page wrote "P3 Q3 | R3 S3" (the cards' heads, the keys, the journey's chips, the table, the line
//     that says what is linked, the cone points' labels on the solid) it draws the symbols (symbolHtml: a small
//     embossed picture, with the name kept as hidden text for a screen reader, a test, a copy);
//   · on the round sphere each cone point IS its symbol: a stud lying on the sphere (studOf: a little raised plate in
//     the symbol's shape, part of the surface's own mesh, so the renderer lights it and hides it as it does the
//     sphere), with no dot and no letters.
//
//   SYMBOL_NAMES                    ['disc', 'square', 'diamond', 'triangle']
//   outlineOf(f, per)               [[x, y] …] the symbol's outline, counter-clockwise, y up, in units of the mark's
//                                   half size (chainmail-layer.js MARK_DISC, MARK_CORNERS: a disc of radius 0.92, a
//                                   square of half side 0.84, a lozenge 0.88 by 1.32, a triangle reaching 1.18); `per`
//                                   points a side (the disc: 8 per of them)
//   symbolSvg(f, { dark })          '<svg …>': the embossed symbol (the collars' shadow and dark edge, the colour, a
//                                   lit line inside the upper left of its rim and a shaded one inside the lower right).
//                                   Its colour and edge are the page's --pq-cone-0 … 3 and --pq-cone-edge where the
//                                   sheet has them (page.css: another set in the dark), else the palette's
//   symbolHtml(f, name, { dark })   '<span class="pq-sym" data-cone="f" title="name">svg<span class="pq-vh">name</span></span>'
//   studOf(f, c, radius, o)         the stud of cone point f on the sphere of that radius, at the unit vector c:
//                                   { positions: [x, y, z, …], triangles: [a, b, c, …], tints: [one a triangle],
//                                     rim: Float32Array (its outline on the sphere, closed), crown: Float32Array (the
//                                     outline of its top) }   tints: STUD_TINT + f its colour, STUD_EDGE its dark rim
//   STUD_PALETTE                    the renderer's palette for those tints: [{ front, back }] (surface-pane.js)

import { CHAIN_PALETTE, MARK_DISC, MARK_CORNERS } from './chainmail-layer.js';

export const SYMBOL_NAMES = ['disc', 'square', 'diamond', 'triangle'];
const TAU = 2 * Math.PI;
/** Toward the light, y up: it comes from the upper left, as the collars' shadow says (chainmail-layer.js LIGHT). */
const LIGHT = [-0.54, 0.84];

export function outlineOf(f, per = 4) {
  if (f === 0) { const n = 8 * Math.max(1, per), out = []; for (let i = 0; i < n; i++) out.push([MARK_DISC * Math.cos((TAU * i) / n), MARK_DISC * Math.sin((TAU * i) / n)]); return out; }
  const corners = MARK_CORNERS[f], out = [], n = Math.max(1, per);
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length];
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

const fix = (x) => (Math.abs(x) < 5e-4 ? '0' : x.toFixed(3).replace(/\.?0+$/, ''));
/** An outline as an SVG path (y down), scaled about the middle. */
const pathOf = (pts, k = 1, close = true) => pts.map((p, i) => `${i ? 'L' : 'M'}${fix(k * p[0])} ${fix(-k * p[1])}`).join('') + (close ? 'Z' : '');

export function symbolSvg(f, { dark = false } = {}) {
  const pal = dark ? CHAIN_PALETTE.dark : CHAIN_PALETTE.light, O = outlineOf(f, f === 0 ? 3 : 1), fine = outlineOf(f, 4), n = fine.length;
  // the bevel: the stretches of the rim that face the light, and those that face away, drawn a little inside it
  const runs = (want) => {
    const out = [];
    let cur = null;
    for (let i = 0; i <= n; i++) {
      const a = fine[i % n], b = fine[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1, k = (ey * LIGHT[0] - ex * LIGHT[1]) / l;          // the outward normal (ey, -ex) . light
      if (i < n && want * k > 0.3) { if (!cur) { cur = [a]; out.push(cur); } cur.push(b); } else cur = null;
    }
    // (a run that goes through the outline's first point is found in two halves: join them)
    if (out.length > 1) { const first = out[0], last = out[out.length - 1]; if (Math.hypot(last[last.length - 1][0] - first[0][0], last[last.length - 1][1] - first[0][1]) < 1e-9) { out[0] = [...last, ...first.slice(1)]; out.pop(); } }
    return out.map((r) => pathOf(r, 0.74, false)).join('');
  };
  const d = pathOf(O), lit = runs(1), shade = runs(-1);
  return `<svg viewBox="-1.5 -1.48 3.2 3.2" aria-hidden="true" focusable="false">`
    + `<path d="${d}" transform="translate(0.17 0.26)" fill="${pal.shadow}" stroke="${pal.shadow}" stroke-width="0.4" stroke-linejoin="round"/>`
    + `<path d="${d}" style="fill:var(--pq-cone-${f},${pal.cones[f]});stroke:var(--pq-cone-edge,${pal.edge})" stroke-width="0.46" stroke-linejoin="round" paint-order="stroke"/>`
    + (lit ? `<path d="${lit}" fill="none" stroke="${pal.lit}" stroke-width="0.24" stroke-linecap="round" stroke-linejoin="round"/>` : '')
    + (shade ? `<path d="${shade}" fill="none" stroke="${pal.shade}" stroke-width="0.24" stroke-linecap="round" stroke-linejoin="round"/>` : '')
    + '</svg>';
}

const esc = (text) => String(text).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
export function symbolHtml(f, name = 'PQRS'[f], { dark = false } = {}) {
  return `<span class="pq-sym" data-cone="${f}" title="${esc(name)}">${symbolSvg(f, { dark })}<span class="pq-vh">${esc(name)}</span></span>`;
}

// ---- the stud: the symbol as a raised plate lying on a sphere --------------------------------------------------------
export const STUD_TINT = 4, STUD_EDGE = 8;          // the renderer's palette tints: 4 + f the cone point's colour, 8 the dark rim
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const STUD_PALETTE = [...CHAIN_PALETTE.light.cones.map((hex) => ({ front: rgbOf(hex), back: rgbOf(hex) })), { front: rgbOf(CHAIN_PALETTE.light.edge), back: rgbOf(CHAIN_PALETTE.light.edge) }];
export const STUD_SIZE = 0.088;         // the mark's half size, as a share of the sphere's radius
export const STUD_HEIGHT = 0.03;        // how far its top stands above the sphere, likewise
const STUD_TOP = 0.74;                  // its top is this much of its foot (a bevel all round, which the light picks out)
const STUD_SKIRT = 1.24;                // the dark rim round its foot reaches this far
const STUD_LIFT = 0.004;                // its foot and rim lie this far above the sphere (they are not IN it)

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/**
 * The stud of cone point f at the unit vector c of a sphere of that radius round the origin. Its "up" is the sphere's
 * north (the z axis) as seen from c, so a triangle points to the pole along its meridian, and turns with a Twist as
 * the cone point does. `up`: another direction to take for it (a cone point at a pole has no north).
 */
export function studOf(f, c, radius = 1, { size = STUD_SIZE, height = STUD_HEIGHT, up = null } = {}) {
  const n = unit(c);
  let ref = up || [0, 0, 1];
  if (Math.hypot(...cross(n, ref)) < 0.05) ref = [1, 0, 0];
  const k = n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2], v = unit([ref[0] - k * n[0], ref[1] - k * n[1], ref[2] - k * n[2]]), u = cross(v, n);          // u x v = n: counter-clockwise seen from outside
  const O = outlineOf(f, f === 0 ? 3 : 4), m = O.length;
  /** The point above the plane point (x, y) (units of the mark's half size), at the height h above the sphere. */
  const at = (x, y, h) => { const p = unit([n[0] + size * (x * u[0] + y * v[0]), n[1] + size * (x * u[1] + y * v[1]), n[2] + size * (x * u[2] + y * v[2])]), r = radius * (1 + h); return [r * p[0], r * p[1], r * p[2]]; };
  const positions = [], triangles = [], tints = [], add = (p) => { positions.push(p[0], p[1], p[2]); return positions.length / 3 - 1; };
  const tri = (a, b, cc, tint) => { triangles.push(a, b, cc); tints.push(tint); };
  // the dark rim: a skirt round the foot, on the sphere (its own points: it is another colour)
  const skirtOut = O.map((p) => add(at(STUD_SKIRT * p[0], STUD_SKIRT * p[1], STUD_LIFT))), skirtIn = O.map((p) => add(at(0.98 * p[0], 0.98 * p[1], STUD_LIFT)));
  for (let i = 0; i < m; i++) { const j = (i + 1) % m; tri(skirtOut[i], skirtOut[j], skirtIn[j], STUD_EDGE); tri(skirtOut[i], skirtIn[j], skirtIn[i], STUD_EDGE); }
  // the plate: its foot, its bevelled wall, its top
  const foot = O.map((p) => add(at(p[0], p[1], STUD_LIFT))), top = O.map((p) => add(at(STUD_TOP * p[0], STUD_TOP * p[1], height))), mid = add(at(0, 0, height * 1.12));
  for (let i = 0; i < m; i++) { const j = (i + 1) % m; tri(foot[i], foot[j], top[j], STUD_TINT + f); tri(foot[i], top[j], top[i], STUD_TINT + f); tri(mid, top[i], top[j], STUD_TINT + f); }
  const ring = (ids) => { const out = new Float32Array(3 * ids.length); ids.forEach((id, i) => { out[3 * i] = positions[3 * id]; out[3 * i + 1] = positions[3 * id + 1]; out[3 * i + 2] = positions[3 * id + 2]; }); return out; };
  return { positions, triangles, tints, rim: ring(skirtOut), crown: ring(top), centre: [radius * n[0], radius * n[1], radius * n[2]] };
}
