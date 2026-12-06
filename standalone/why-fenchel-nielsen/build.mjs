#!/usr/bin/env node
// build.mjs — the tutorial as one static page.
//
//   node build.mjs      src/index.html + src/page.css + fig/*.svg + img/ + tools/facts.json
//                       -> ../../docs/why-fenchel-nielsen/   (index.html and img/: what GitHub Pages serves, and
//                          the folder that is deployed to Spacesheep)
//
// 1. The drawings (fig/*.svg, made by tools/figures.mjs) are put into the page where it says <!--FIG:name-->.
//    The names inside a drawing (P3, o-, cut 2) are lifted out of the SVG and set over it as text of the page, at a
//    place given in per cent: inside the SVG they would shrink with it, to 7 px on a phone.
// 2. The numbers the page quotes ({{...}}) are filled in from what was read off the Fenchel–Nielsen page
//    (tools/facts.json, written by tools/shots.mjs) and from the engine; a number nobody measured stops the build.
// 3. The formulas are typeset now, by MathJax, into static SVG (the repo's ../classification-of-surfaces/tools/
//    mathjax_render.mjs: his rule of 1 Nov 2026, tutorials use LaTeX through MathJax). The page loads no script.
//    Needs mathjax-full 3.2.2 under MATHJAX_HOME (default ~/.cache/mathjax-full-3.2.2).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seamLength } from '../fenchel-nielsen/src/pants.js';
import { STATE, PAGE, SPACE, SIMPLE } from './tools/states.mjs';
import { samePattern } from './tools/same-pattern.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), abs = (...p) => path.join(here, ...p);
const fail = (msg) => { console.error('build: ' + msg); process.exit(1); };
process.env.MATHJAX_HOME = process.env.MATHJAX_HOME || path.join(os.homedir(), '.cache/mathjax-full-3.2.2');
if (!fs.existsSync(path.join(process.env.MATHJAX_HOME, 'node_modules/mathjax-full'))) fail(`no mathjax-full under ${process.env.MATHJAX_HOME} (npm i mathjax-full@3.2.2 there, or set MATHJAX_HOME)`);
const { renderHtml, fontCacheHtml, MATH_CSS } = await import('../classification-of-surfaces/tools/mathjax_render.mjs');

const facts = JSON.parse(fs.readFileSync(abs('tools/facts.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const num = (v, d) => v.toFixed(d).replace('-', '−');

// ---- the numbers ---------------------------------------------------------------------------------------------------
const val = { SPACE, SIMPLE: esc(SIMPLE), shotW: facts.shot.w, shotH: facts.shot.h };
for (const k of ['A', 'B', 'C']) {
  const w = facts.ways[k];
  if (!w || w.cards.length !== 2) fail(`facts.json has no two cards for the way ${k}: run node tools/shots.mjs`);
  // the drawing of this way (states.mjs) must be the state the page showed: the same pants, cuts and view
  const got = new URLSearchParams(w.address), want = new URLSearchParams(STATE[k]);
  for (const key of ['k', 'p', 'c', 'v']) if ((got.get(key) || '') !== (want.get(key) || '')) fail(`the way ${k}: tools/states.mjs has ${key}=${want.get(key)}, the page showed ${key}=${got.get(key)}. Copy the page's address into states.mjs and run tools/figures.mjs`);
  for (const id of Object.keys(w.twists)) if (!w.twists[id].sameAfterFullTurn || !w.twists[id].differsPartWay) fail(`the way ${k}: a full turn of ${id} did not return the pattern`);
  if (!(w.patternChangedByCut < 0.02)) fail(`the way ${k}: the Cut changed ${(100 * w.patternChangedByCut).toFixed(1)} % of the pattern`);
  // (the link names the print the picture beside it shows, the chainmail. When the pictures were taken, 1 Dec 2026,
  // an address with no print in it meant the chainmail; since Sat 5 Dec 2026 it means the print the page opens in,
  // the Jets, and every address the page writes names its print.)
  val[`link.${k}`] = esc(PAGE + '#' + w.address + (/(^|&)print=/.test(w.address) ? '' : '&print=chain'));
  w.cards.forEach((c, i) => { val[`${k}.len${i + 1}`] = num(c.len, 2); val[`${k}.tw${i + 1}`] = num(c.tw, 3); });
}
// the hexagon formula at the page's own numbers, against the engine's hexagon
{
  const a = facts.ways.A.cards[0].len, c = facts.ways.A.cards[1].len;
  const d = Math.acosh((Math.cosh(a / 2) ** 2 + Math.cosh(c / 2)) / Math.sinh(a / 2) ** 2), eng = seamLength({ cuff: a }, { cuff: a }, { cuff: c });
  if (Math.abs(d - eng) > 1e-12) fail(`the hexagon formula gives ${d}, the engine ${eng}`);
  val.seam = num(d, 2);
}
const same = samePattern();
if (!same.ok) fail(`the three states are not one pattern: ${JSON.stringify(same)}`);
val['check.cone'] = same.cone < 1e-4 ? 'a ten-thousandth' : 'three ten-thousandths';
val.built = new Date(facts.taken).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Los_Angeles' });

// ---- the page --------------------------------------------------------------------------------------------------------
let html = fs.readFileSync(abs('src/index.html'), 'utf8');
let figs = 0;
html = html.replace(/<!--FIG:([a-z0-9-]+)-->/g, (_m, name) => {
  const f = abs('fig', name + '.svg');
  if (!fs.existsSync(f)) fail(`no drawing fig/${name}.svg: run node tools/figures.mjs`);
  figs++;
  // (a drawing can stand in the page twice: its clip path gets a name of its own each time)
  let svg = fs.readFileSync(f, 'utf8').trim().replace(/fgc(\d+)/g, `fgc$1-${figs}`), names = '';
  const box = Number((svg.match(/viewBox="0 0 (\d+) \d+"/) || [])[1]);
  if (!box) fail(`fig/${name}.svg has no viewBox`);
  svg = svg.replace(/<text x="([\d.-]+)" y="([\d.-]+)" text-anchor="(start|middle|end)" fill="(#[0-9A-Fa-f]{6})" class="fg-name">([^<]*)<\/text>/g, (_t, x, y, anchor, colour, text) => {
    names += `<span class="lb" aria-hidden="true" data-a="${anchor}" style="left:${(100 * x / box).toFixed(2)}%;top:${(100 * y / box).toFixed(2)}%;color:${colour}">${text}</span>`;
    return '';
  });
  if (svg.includes('<text')) fail(`fig/${name}.svg: a name was not lifted out`);
  return `<div class="fig">${svg}${names}</div>`;
});
html = html.replace(/\{\{([A-Za-z0-9.]+)\}\}/g, (_m, key) => { if (val[key] === undefined) fail(`nothing measured for {{${key}}}`); return String(val[key]); });
if (/\{\{|<!--FIG/.test(html)) fail('a placeholder is left in the page');
html = renderHtml(html);
const formulas = renderHtml.lastCount;
if (/\\\(|\\\[/.test(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ''))) fail('a formula was not typeset');
const css = (fs.readFileSync(abs('src/page.css'), 'utf8').trim() + '\n' + MATH_CSS.trim()).replace(/<\/style/gi, '<\\/style');
html = html.replace('/*__INLINE_CSS__*/', () => css).replace('<body>', () => '<body>\n' + fontCacheHtml());

const dir = abs('..', '..', 'docs', 'why-fenchel-nielsen');
fs.mkdirSync(path.join(dir, 'img'), { recursive: true });
fs.writeFileSync(path.join(dir, 'index.html'), html);
for (const f of fs.readdirSync(abs('img'))) fs.copyFileSync(abs('img', f), path.join(dir, 'img', f));
console.log(`built docs/why-fenchel-nielsen/index.html: ${html.length} bytes, ${figs} drawings, ${formulas} formulas`);
