// figures.mjs — the drawings that stand still, as SVG text, made from the same mathematics as the moving figures.
// build.mjs puts each where src/index.html says <!--FIG:name-->. Colours come from the page's style sheet, so the
// drawings follow light and dark.

import { CORNERS, EDGES, FACES, rotation, mul3, apply3 } from '../src/math/ico.js';
import { numberedRootsOnAxis, homePoint, HOME_W } from '../src/math/quintic.js';
import { PAINTS } from '../src/ui.js';
import { facing } from '../src/views.js';

const f = (x) => (Math.round(x * 100) / 100).toString();
const BASE = [[1, 0, 0], [0, 0, 1], [0, -1, 0]];
const view = (yaw, pitch) => mul3(rotation([1, 0, 0], pitch), mul3(rotation([0, 1, 0], yaw), BASE));

// the five roots at home, numbered as in the article's Figure 1
function roots() {
  const x = numberedRootsOnAxis(HOME_W), s = 760, cx = 62, cy = 50;
  let out = `<svg viewBox="0 0 120 100" role="img" aria-label="Five numbered points in the plane: the roots of one equation of degree five, in order."><line x1="6" y1="${cy}" x2="114" y2="${cy}" style="stroke:var(--line)" stroke-width="1"/><line x1="${cx}" y1="5" x2="${cx}" y2="95" style="stroke:var(--line)" stroke-width="1"/>`;
  x.forEach((z, i) => {
    const px = cx + z[0] * s, py = cy - z[1] * s;
    out += `<circle cx="${f(px)}" cy="${f(py)}" r="9.5" fill="${PAINTS[i].fill}" style="stroke:var(--card)" stroke-width="1.5"/><text x="${f(px)}" y="${f(py + 4.2)}" text-anchor="middle" font-size="12" font-weight="700" fill="${PAINTS[i].ink}" font-family="system-ui, sans-serif">${i + 1}</text>`;
  });
  return out + '</svg>';
}

// the icosahedron with one point marked
function ico() {
  const look = facing(homePoint()), VM = view(look.yaw - 0.45, look.pitch + 0.3), R = 44, cx = 60, cy = 50, P = (p) => { const q = apply3(VM, p); return [cx + R * q[0], cy - R * q[1], q[2]]; };
  const pts = CORNERS.map(P);
  const front = FACES.map(([i, j, k]) => { const a = pts[i], b = pts[j], c = pts[k]; return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0; });
  const seen = (i, j) => FACES.some((fc, n) => front[n] && fc.includes(i) && fc.includes(j));
  let back = '', near = '';
  for (const [i, j] of EDGES) {
    const d = `<line x1="${f(pts[i][0])}" y1="${f(pts[i][1])}" x2="${f(pts[j][0])}" y2="${f(pts[j][1])}"`;
    if (seen(i, j)) near += d + ' style="stroke:var(--ink)" stroke-width="1.5" stroke-linecap="round"/>';
    else back += d + ' style="stroke:var(--line)" stroke-width="1" stroke-linecap="round"/>';
  }
  let faces = '';
  FACES.forEach(([i, j, k], n) => { if (front[n]) faces += `<polygon points="${[i, j, k].map((v) => f(pts[v][0]) + ',' + f(pts[v][1])).join(' ')}" style="fill:var(--ground)" fill-opacity="0.75"/>`; });
  // a point of the solid: the point of the article's Figure 1, pulled in from the sphere onto the face it lies over
  const h = homePoint(), q = P([h[0] * 0.82, h[1] * 0.82, h[2] * 0.82]);
  const dot = `<circle cx="${f(q[0])}" cy="${f(q[1])}" r="4.6" style="fill:var(--accent);stroke:var(--ground)" stroke-width="1.6"/>`;
  return `<svg viewBox="0 0 120 100" role="img" aria-label="An icosahedron with one point marked on it.">${back}${faces}${near}${q[2] > 0 ? dot : ''}</svg>`;
}

// the torus cut open, its 25 points of order five, and a basis p, q
function torus() {
  const o = [22, 82], e1 = [15.5, 0], e2 = [4.2, -14.4];             // one fifth of the sides: along 1, along tau
  const at = (a, b) => [o[0] + b * e1[0] + a * e2[0], o[1] + b * e1[1] + a * e2[1]];
  const c = [at(0, 0), at(0, 5), at(5, 5), at(5, 0)];
  let out = `<svg viewBox="0 0 120 100" role="img" aria-label="A parallelogram with a five by five grid of points; two of them, p and q, are marked."><polygon points="${c.map((p) => f(p[0]) + ',' + f(p[1])).join(' ')}" style="fill:var(--ground);stroke:var(--line)" stroke-width="1.2"/>`;
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { const p = at(a, b); out += `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="2.3" style="fill:var(--muted)"/>`; }
  const p = at(1, 0), q = at(0, 1);
  out += `<line x1="${f(o[0])}" y1="${f(o[1])}" x2="${f(p[0])}" y2="${f(p[1])}" style="stroke:var(--accent)" stroke-width="2.2" stroke-linecap="round"/><line x1="${f(o[0])}" y1="${f(o[1])}" x2="${f(q[0])}" y2="${f(q[1])}" style="stroke:var(--violet)" stroke-width="2.2" stroke-linecap="round"/>`;
  out += `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="4.4" style="fill:var(--accent);stroke:var(--ground)" stroke-width="1.4"/><circle cx="${f(q[0])}" cy="${f(q[1])}" r="4.4" style="fill:var(--violet);stroke:var(--ground)" stroke-width="1.4"/>`;
  out += `<text x="${f(p[0] - 9)}" y="${f(p[1] + 2)}" text-anchor="middle" font-size="12" font-style="italic" font-weight="700" style="fill:var(--accent)" font-family="system-ui, sans-serif">p</text><text x="${f(q[0] + 1)}" y="${f(q[1] + 14)}" text-anchor="middle" font-size="12" font-style="italic" font-weight="700" style="fill:var(--violet)" font-family="system-ui, sans-serif">q</text>`;
  return out + '</svg>';
}

export const FIGURES = { roots, ico, torus };
