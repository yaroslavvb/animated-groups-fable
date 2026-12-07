// figures.mjs — the page's drawings that stand still, written as SVG when the page is built.
//
// They use the same solids and the same picture (src/scene.js) as the figures that move, so a still drawing and the
// canvas next to it cannot disagree.
//
//   hero     the icosahedron in its five paints
//   chain-k  the octahedron with k marks on it (k = 0..4): each mark leaves fewer turns that keep the solid as it is

import { getSolid, scale, unit } from '../src/solids.js';
import { apply3 } from '../src/group.js';
import { viewMatrix, project, layout, brightness, shade } from '../src/scene.js';
import { PAINTS } from '../src/ui.js';

const f1 = (x) => (Math.round(x * 10) / 10).toString();
const FONT = 'system-ui, -apple-system, &quot;Segoe UI&quot;, Roboto, &quot;Helvetica Neue&quot;, Arial, sans-serif';

// a solid as SVG. fill(face) -> '#rrggbb'; digit(face) -> { text, ink } or null;
// sticks: [{ d, colour, arrow }] axes drawn through the solid, with an arrow head at the end d points to
export function solidSvg({ solid, yaw, pitch, fill, digit, sticks = [], seam = '#ffffff', seamWidth = 1.6, label, box = 200, zoom = 0.385 }) {
  const V = viewMatrix(yaw, pitch), U = box * zoom, c = box / 2;
  const px = (p) => [c + U * p[0], c - U * p[1]];
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}" role="img" aria-label="${label}">`];
  const stub = (s, sgn) => {
    const d = apply3(V, unit(s.d)), a = px(project(scale(d, sgn * 0.6))), b = px(project(scale(d, sgn * 1.34)));
    let t = `<line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}" stroke="${s.colour}" stroke-width="3" stroke-linecap="round"/>`;
    if (s.arrow && sgn > 0) {
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), h = 11, w = 0.5;
      const p1 = [b[0] - h * Math.cos(ang - w), b[1] - h * Math.sin(ang - w)], p2 = [b[0] - h * Math.cos(ang + w), b[1] - h * Math.sin(ang + w)], tip = [b[0] + 3 * Math.cos(ang), b[1] + 3 * Math.sin(ang)];
      t += `<path d="M${f1(p1[0])} ${f1(p1[1])}L${f1(tip[0])} ${f1(tip[1])}L${f1(p2[0])} ${f1(p2[1])}Z" fill="${s.colour}" stroke="${s.colour}" stroke-width="1.5" stroke-linejoin="round"/>`;
    }
    return t;
  };
  // the far ends of the axes go behind the solid, the near ends in front
  const far = [], near = [];
  for (const s of sticks) { const z = apply3(V, s.d)[2]; (z > 0 ? far : near).push(stub(s, -1)); (z > 0 ? near : far).push(stub(s, 1)); }
  out.push(...far);
  const lay = layout(solid, V).filter((f) => f.seen).sort((a, b) => a.depth - b.depth);
  for (const f of lay) {
    const pts = f.path.map((p) => px(p).map(f1).join(',')).join(' ');
    out.push(`<polygon points="${pts}" fill="${shade(fill(f.i), brightness(f.n))}" stroke="${seam}" stroke-width="${seamWidth}" stroke-linejoin="round"/>`);
  }
  if (digit) for (const f of lay) {
    const d = digit(f.i);
    if (!d) continue;
    const h = solid.rooms[f.i] * 0.95 * U / 100, o = px(f.frame.o);
    const m = [f.frame.right[0] * h, -f.frame.right[1] * h, -f.frame.up[0] * h, f.frame.up[1] * h, o[0], o[1]].map((x) => (Math.round(x * 1000) / 1000).toString()).join(' ');
    out.push(`<text transform="matrix(${m})" y="36" font-size="100" font-weight="700" text-anchor="middle" font-family="${FONT}" fill="${d.ink}">${d.text}</text>`);
  }
  out.push(...near, '</svg>');
  return out.join('');
}

export function hero() {
  const S = getSolid('icosahedron');
  return solidSvg({
    solid: S, yaw: -0.36, pitch: 0.36, box: 220, zoom: 0.43,
    fill: (f) => PAINTS[S.paintOf[f]].fill,
    digit: (f) => ({ text: String(S.paintOf[f] + 1), ink: PAINTS[S.paintOf[f]].ink }),
    label: 'An icosahedron whose twenty faces are painted in five paints, numbered 1 to 5, four faces to each paint.',
  });
}

// the octahedron with its marks: 0 none, 1 every other face shaded, 2 one axis chosen, 3 that axis pointed,
// 4 a second axis pointed
export function chain(k) {
  const S = getSolid('octahedron'), INK = '#1a1a1f';
  const dark = (f) => { const c = S.centres[f]; return c[0] * c[1] * c[2] > 0; };
  const sticks = [];
  if (k >= 2) sticks.push({ d: [0, 1, 0], colour: INK, arrow: k >= 3 });
  if (k >= 4) sticks.push({ d: [1, 0, 0], colour: '#b45309', arrow: true });
  const what = ['A plain octahedron.', 'The octahedron with every other face shaded.', 'The shaded octahedron with a line through two opposite corners.',
    'The same, with an arrow head on the line.', 'The same, with a second arrow through two other corners.'][k];
  return solidSvg({
    solid: S, yaw: -0.52, pitch: 0.4, zoom: 0.32,
    fill: (f) => (k >= 1 && dark(f) ? '#5fa8a0' : '#eceef1'), seam: '#ffffff', seamWidth: 2, sticks, label: what,
  });
}

export const FIGURES = { hero, 'chain-0': () => chain(0), 'chain-1': () => chain(1), 'chain-2': () => chain(2), 'chain-3': () => chain(3), 'chain-4': () => chain(4) };
