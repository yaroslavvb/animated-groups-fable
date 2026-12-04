// flat-width.mjs — referee check: on the flat 2222 at a short Length, is the band narrowed to 0.032 lmin (its half
// width) as on a hyperbolic surface? The study's tools/audit-today.mjs pageWeave (a copy of page.js weaveOf, read only)
// on the page's modules at 80d2ecee. Prints only. Run: node flat-width.mjs
import path from 'node:path';
// (copy in orbifold-weaves-in-depth/research: the study's tools and the page's modules of the repo this file sits in; were fixed paths)
const T = await import(path.resolve(import.meta.dirname, '../../tools/audit-today.mjs'));
const { decode, encode } = await import(path.resolve(import.meta.dirname, '../../../fenchel-nielsen/src/model.js'));
const disc = T.discOf(798, 541);
for (const addr of ['k=2222&e=01.32_2_0_0', 'k=2222&e=01.32_1_0_0', 'k=2222&e=01.32_0.8_0_0']) {
  const m = decode(addr), P = T.pageWeave(m, disc);
  const halves = [...new Set(P.shown.map((c) => +c.half.toFixed(4)))];
  console.log(encode(m), 'kind', m.kind, 'lmin', P.W.lmin && +P.W.lmin.toFixed(4), 'wide', P.wide, 'half-widths drawn', halves.join(' '), '| 0.032 lmin =', P.W.lmin && +(0.032 * P.W.lmin).toFixed(4), '| in sight', P.shown.length);
}
