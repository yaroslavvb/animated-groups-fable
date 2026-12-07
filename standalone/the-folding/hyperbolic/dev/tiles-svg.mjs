#!/usr/bin/env node
// dev/tiles-svg.mjs — draw every orbifold's kaleidoscope and preset tiles in the Poincaré disc, as one SVG per
// orbifold, and print each tile's edges. For looking at the geometry before the page exists.
//   node dev/tiles-svg.mjs <out-dir>
import fs from 'node:fs';
import path from 'node:path';
import { ORBIFOLDS, buildOrbifold } from '../src/orbifolds.js';
import { buildDomain, tilePoints } from '../src/domain.js';
import { apply, toDisc, onSheet, dist } from '../src/h2.js';

const out = process.argv[2] || '.';
fs.mkdirSync(out, { recursive: true });
const COL = ['#0072B2', '#E69F00', '#7A5CC7', '#56B4E9', '#8C6D1F', '#B5489C'];

function geo(a, b, n = 16) {            // points of the geodesic from a to b, in the disc
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = onSheet([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]);
    pts.push(toDisc(p));
  }
  return pts;
}
const S = 420, path2 = (pts, close) => pts.map((p, i) => `${i ? 'L' : 'M'}${(S + S * p[0]).toFixed(2)} ${(S - S * p[1]).toFixed(2)}`).join('') + (close ? 'Z' : '');

for (const def of ORBIFOLDS) {
  const O = buildOrbifold(def), K = O.K;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${2 * S * O.presets.length} ${2 * S}" width="${2 * S * O.presets.length}" height="${2 * S}">`;
  O.presets.forEach((pr, pi) => {
    const D = buildDomain(O, O.seedOf(pr)), n = D.edges.length;
    svg += `<g transform="translate(${2 * S * pi} 0)"><circle cx="${S}" cy="${S}" r="${S}" fill="#fff" stroke="#999"/>`;
    for (const c of K.cellsNear([0, 0, 1], 3.2)) {
      const vs = K.verts.map((v) => apply(c.M, v));
      let pts = [];
      for (let i = 0; i < K.k; i++) pts = pts.concat(geo(vs[i], vs[(i + 1) % K.k], 8));
      svg += `<path d="${path2(pts, true)}" fill="${O.inG(c) ? '#eef6f5' : '#fbf5e6'}" stroke="#bbb" stroke-width="0.6"/>`;
    }
    let all = [];
    for (let i = 0; i < n; i++) all = all.concat(geo(D.verts[i], D.verts[(i + 1) % n]));
    svg += `<path d="${path2(all, true)}" fill="rgba(15,118,110,0.25)" stroke="none"/>`;
    for (let i = 0; i < n; i++) {
      const e = D.edges[i];
      svg += `<path d="${path2(geo(D.verts[i], D.verts[(i + 1) % n]))}" fill="none" stroke="${e.kind === 'mirror' ? '#1a1a1f' : COL[e.cls % COL.length]}" stroke-width="4" stroke-linecap="round"/>`;
    }
    for (const q of tilePoints(D)) { const d = toDisc(q.p); svg += `<circle cx="${S + S * d[0]}" cy="${S - S * d[1]}" r="5" fill="#111"/><text x="${S + S * d[0] + 8}" y="${S - S * d[1] - 6}" font-size="15">${q.label}</text>`; }
    const sd = toDisc(D.seed);
    svg += `<circle cx="${S + S * sd[0]}" cy="${S - S * sd[1]}" r="4" fill="#fff" stroke="#0f766e" stroke-width="2"/>`;
    svg += `<text x="12" y="24" font-size="18">${def.id} · ${pr.name} · ${n} edges</text></g>`;
    console.log(def.id, pr.name, 'edges', n, 'classes', D.classes, 'radius', D.radius.toFixed(3),
      D.edges.map((e, i) => `${i}:${e.kind === 'mirror' ? 'm' : e.cls}${e.halfTurn ? 'h' : ''}(${e.motion.kind[0]}${e.motion.angle ? (e.motion.angle * 180 / Math.PI).toFixed(0) : ''} len ${dist(D.verts[i], D.verts[(i + 1) % n]).toFixed(3)})`).join(' '));
  });
  svg += '</svg>';
  fs.writeFileSync(path.join(out, `tiles-${def.id.replace('*', 's')}.svg`), svg);
}
