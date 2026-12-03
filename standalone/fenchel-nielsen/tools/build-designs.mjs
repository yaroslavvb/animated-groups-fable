#!/usr/bin/env node
// build-designs.mjs — docs/fenchel-nielsen-missing-designs.html from designs/missing-designs.src.html.
//
//   node tools/build-designs.mjs
//
// The page is a document of the site (docs/): the site's own stylesheet and header, and its formulas typeset here,
// at build time, by the MathJax the explorers' build uses (classification-of-surfaces/tools/mathjax_render.mjs: every
// \( ... \) and \[ ... \] becomes a static SVG, so the page loads no script for them). The site's header is taken
// from the page it belongs beside, docs/fenchel-nielsen-supported-surfaces.html, so the two keep one menu.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, '../../..');
process.env.MATHJAX_HOME = process.env.MATHJAX_HOME || path.join(os.homedir(), '.cache/mathjax-full-3.2.2');
const { renderHtml, fontCacheHtml, MATH_CSS } = await import(path.join(repo, 'standalone/classification-of-surfaces/tools/mathjax_render.mjs'));
const src = fs.readFileSync(path.join(here, '../designs/missing-designs.src.html'), 'utf8');
const audit = fs.readFileSync(path.join(repo, 'docs/fenchel-nielsen-supported-surfaces.html'), 'utf8');
const a = audit.indexOf('<header class="site">'), b = audit.indexOf('</header>', a);
if (a < 0 || b < 0) { console.error('build-designs: the audit page has no <header class="site">'); process.exit(1); }
const header = audit.slice(a, b + '</header>'.length).replace(' class="here" aria-current="page"', '');
for (const slot of ['<!--__SITE_HEADER__-->', '</style>', '</main>']) if (src.split(slot).length !== 2) { console.error(`build-designs: the source must hold ${slot} once`); process.exit(1); }
let html = renderHtml(src.replace('<!--__SITE_HEADER__-->', () => header));
html = html.replace('</style>', () => MATH_CSS + '\n</style>').replace('</main>', () => '</main>\n' + fontCacheHtml());
const out = path.join(repo, 'docs/fenchel-nielsen-missing-designs.html');
fs.writeFileSync(out, html);
console.log(`built ${path.relative(repo, out)}: ${(Buffer.byteLength(html) / 1024).toFixed(1)} kB, ${renderHtml.lastCount} formulas typeset`);
