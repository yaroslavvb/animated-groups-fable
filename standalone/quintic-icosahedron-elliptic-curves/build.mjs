#!/usr/bin/env node
// build.mjs — the tutorial as ONE self-contained HTML file.
//
//   node build.mjs      src/index.html + src/page.css + src/main.js (and what it imports) + tools/figures.mjs
//                       -> site/index.html, copied to ../../docs/quintic-icosahedron-elliptic-curves.html
//                          (what GitHub Pages serves; the same file is deployed to Spacesheep)
//
// 1. The drawings that stand still (tools/figures.mjs) are put where the page says <!--FIG:name-->.
// 2. The formulas, \( ... \) and \[ ... \], are typeset now by MathJax into static SVG (the repo's
//    ../classification-of-surfaces/tools/mathjax_render.mjs: his rule of 1 Nov 2026, tutorials use LaTeX through
//    MathJax). Needs mathjax-full 3.2.2 under MATHJAX_HOME (default ~/.cache/mathjax-full-3.2.2).
// 3. npx esbuild bundles src/main.js (iife, minified) and minifies the CSS; both go inline.
// 4. Checks: one file, one <script>, nothing loaded from anywhere, no address that is not on the list below.
//
//   node build.mjs [--no-minify]

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { FIGURES } from './tools/figures.mjs';

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url)), abs = (...p) => path.join(here, ...p);
const fail = (msg) => { console.error('build: ' + msg); process.exit(1); };
const count = (text, needle) => text.split(needle).length - 1;
const kb = (n) => (n / 1024).toFixed(1) + ' kB';
const minify = !process.argv.includes('--no-minify');
const NAME = 'quintic-icosahedron-elliptic-curves';
// every address the page may hold: the site's own pages, its Spacesheep spaces, and the sources it cites
const ALLOW = [
  'https://yaroslavvb.github.io/animated-groups-fable/',
  'https://spacesheep.dev/@yaroslavvb/',
  'https://doi.org/',
  'https://arxiv.org/abs/',
  'https://www.ams.org/journals/notices/202404/rnoti-p444.pdf',
  'https://math.sun.ac.za/bbartlett/',
  'https://math.stackexchange.com/a/119354',
  'https://en.wikipedia.org/wiki/',
  'http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xhtml', 'http://www.w3.org/1999/xlink', 'http://www.w3.org/1998/Math/MathML',
];

async function esbuild(file, flags) {
  try {
    const { stdout, stderr } = await run('npx', ['--yes', 'esbuild', file, ...flags, '--log-level=warning'], { cwd: here, maxBuffer: 64 * 1024 * 1024 });
    if (stderr.trim()) console.error(stderr.trimEnd());
    return stdout;
  } catch (err) {
    if (err.stderr) console.error(String(err.stderr).trimEnd());
    return fail(`esbuild failed on ${file}`);
  }
}

// ---- 1. the drawings
let html = fs.readFileSync(abs('src/index.html'), 'utf8');
let figs = 0;
html = html.replace(/<!--FIG:([a-z0-9-]+)-->/g, (_m, name) => {
  if (!FIGURES[name]) fail(`no drawing called ${name} in tools/figures.mjs`);
  figs++;
  return FIGURES[name]();
});
html = html.replace(/<!--[\s\S]*?-->\n?/g, '');

// ---- 2. the formulas
process.env.MATHJAX_HOME = process.env.MATHJAX_HOME || path.join(os.homedir(), '.cache/mathjax-full-3.2.2');
if (!fs.existsSync(path.join(process.env.MATHJAX_HOME, 'node_modules/mathjax-full'))) fail(`no mathjax-full under ${process.env.MATHJAX_HOME} (npm i mathjax-full@3.2.2 there, or set MATHJAX_HOME)`);
const { renderHtml, fontCacheHtml, MATH_CSS } = await import('../classification-of-surfaces/tools/mathjax_render.mjs');
html = renderHtml(html);
const formulas = renderHtml.lastCount;
if (/\\\(|\\\[/.test(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ''))) fail('a formula was not typeset');

// ---- 3. the bundle
const [jsRaw, cssRaw] = await Promise.all([
  esbuild(abs('src/main.js'), ['--bundle', '--format=iife', '--target=es2020', ...(minify ? ['--minify'] : [])]),
  esbuild(abs('src/page.css'), minify ? ['--minify'] : []),
]);
if (!jsRaw.trim() || !cssRaw.trim()) fail('an empty bundle');
const js = jsRaw.trim().replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
try { new vm.Script(js, { filename: 'bundle.js' }); } catch (err) { fail('the bundle does not parse: ' + err.message); }
const css = (cssRaw.trim() + MATH_CSS.replace(/\n/g, '')).replace(/<\/style/gi, '<\\/style');
for (const slot of ['/*__INLINE_CSS__*/', '/*__INLINE_JS__*/']) if (count(html, slot) !== 1) fail(`src/index.html must hold ${slot} exactly once`);
html = html.replace('/*__INLINE_CSS__*/', () => css).replace('/*__INLINE_JS__*/', () => js).replace('<body>', () => '<body>\n' + fontCacheHtml());

// ---- 4. checks
const problems = [], lower = html.toLowerCase();
if (!/^<!doctype html>/i.test(html.trimStart())) problems.push('the page does not start with <!doctype html>');
if (count(lower, '<script') !== 1 || count(lower, '</script') !== 1) problems.push('the page must hold exactly one <script>');
if (count(lower, '</style') !== 1) problems.push('the page must hold exactly one <style>');
if (/<script[^>]*\ssrc\s*=/.test(lower)) problems.push('a script file is loaded');
if (/<link\b(?![^>]*rel="icon")/.test(lower)) problems.push('a <link> other than the icon is left');
if (/<(?:img|iframe|video|audio|source|object|embed)\b/.test(lower)) problems.push('an outside resource is embedded');
if (/@import\b/i.test(css)) problems.push('the CSS has an @import');
if (/url\(\s*["']?(?!data:|#)/i.test(css)) problems.push('the CSS has a url() that is not a data: URI');
if (/<!--FIG|\{\{/.test(html)) problems.push('a placeholder is left in the page');
const urls = [...new Set(html.match(/\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\\]+/gi) || [])].filter((u) => !ALLOW.some((p) => u.startsWith(p)));
if (urls.length) problems.push('addresses that are not on the list:\n      ' + urls.join('\n      '));
// every figure of the page has its mount, every id is used once
const ids = [...html.matchAll(/\sdata-ss-id="([^"]+)"/g)].map((m) => m[1]), twice = ids.filter((x, i) => ids.indexOf(x) !== i);
if (twice.length) problems.push('data-ss-id used twice: ' + [...new Set(twice)].join(', '));
if (problems.length) fail('nothing was written:\n  - ' + problems.join('\n  - '));

fs.mkdirSync(abs('site'), { recursive: true });
fs.writeFileSync(abs('site/index.html'), html);
const docs = abs('..', '..', 'docs');
if (fs.existsSync(docs)) fs.writeFileSync(path.join(docs, NAME + '.html'), html);
const bytes = Buffer.byteLength(html);
console.log(`built site/index.html${fs.existsSync(docs) ? ' and docs/' + NAME + '.html' : ''}${minify ? '' : ' (not minified)'}: ${kb(bytes)} (${kb(zlib.gzipSync(html, { level: 9 }).length)} gzipped), js ${kb(Buffer.byteLength(js))}, css ${kb(Buffer.byteLength(css))}, ${figs} drawings, ${formulas} formulas`);
