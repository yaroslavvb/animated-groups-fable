#!/usr/bin/env node
// pen-width.mjs [sig ...] — how wide the pencil's stroke is on the screen in the Jets, surface by surface: the radius
// the pencil asks for (a number of CSS px, by the picture's size) against what the bound of a small tile leaves of it,
// at the middle of the Poincaré disc and at 0.6 and 0.85 of its radius. Written to look into his note of Thu 10 Dec
// 2026, 14:49 ("4∗3 in the Jets ... when I draw with my pen, it seems like the stream is extremely thin ... The
// drawing scale should be proportional to the pixel size of my screen"): his iPad's picture was 935 by 869 px, and on
// the build he had the bound read 4∗3's tile by its nearest wall (0.0525), which left 1.8 px of the pencil's 14 at
// the middle. Since `df6d3b60` (that evening) the tile is read by its area, and the same stroke is 11.2 px.
//   node tools/pen-width.mjs                         a list of small-tiled surfaces, a picture of 644 px
//   W=935 H=869 node tools/pen-width.mjs 4*3 *237    those two, on a picture the size of his iPad's
import { buildFluidDomain, viewSplatRadius, brushTargetPx } from '../src/fluid-domain.js';
import { chartGeom, scaleAt } from '../src/chart.js';
import { fromDisc } from '../src/hyp.js';
import { makeModel, parseSignature } from '../src/model.js';
import { JETS_PEN } from '../src/fluid-loop.js';

const sigs = process.argv.slice(2).length ? process.argv.slice(2) : ['3333', '2222', '4*3', '3*4', '237', '*237', '*238', '*642', '2223', '*552', '5*2', '2*5', '23i', 'oo', '22222', '334', '*2223'];
const W = Number(process.env.W || 644), H = Number(process.env.H || 644);
const want = brushTargetPx(W, H);
const geom = chartGeom('disc', W, H);
const rows = [];
for (const sig of sigs) {
  let m, dom;
  try { m = makeModel(parseSignature(sig.replace(/i/g, '∞'))); dom = buildFluidDomain(m); } catch (e) { rows.push({ sig, err: String(e.message).slice(0, 60) }); continue; }
  if (!dom || dom.kind !== 'H') { rows.push({ sig, kind: dom ? dom.kind : '-' }); continue; }
  const at = (rho) => { const p = fromDisc(rho, 0); const k = scaleAt(geom, p); const r = viewSplatRadius(dom, p, { targetPx: want, geom, radiusScale: JETS_PEN }); return { px: r * k, r }; };
  const a = at(0), b = at(0.6), c = at(0.85);
  rows.push({ sig, rMaxP: +dom.rMaxP.toFixed(3), inradius: dom._inradius ? +dom._inradius.toFixed(3) : null, ideal: !!dom.hasIdeal, asked: +(want * JETS_PEN).toFixed(1), mid: +a.px.toFixed(1), at60: +b.px.toFixed(1), at85: +c.px.toFixed(1), r: +a.r.toFixed(4) });
}
console.log(`picture ${W} by ${H} px; the brush asked for: ${want.toFixed(1)} px, in the Jets ${(want * JETS_PEN).toFixed(1)} px (radius)`);
console.table(rows);
