#!/usr/bin/env node
// build.mjs — the lab as ONE self-contained file: site/index.html, copied to docs/60hz-motion-lab.html.
//
//   node build.mjs [--no-minify]
//
// 1. \( ... \) in src/page.template.html is typeset at build time by the Classification of Surfaces page's
//    MathJax renderer (static SVG: the page loads no script and no font). Needs mathjax-full 3.2.2 under
//    MATHJAX_HOME, default ~/.cache/mathjax-full-3.2.2.
// 2. npx esbuild src/lab.js --bundle --format=iife; src/page.css likewise.
// 3. Checks: one <script>, one <style>, nothing loaded from anywhere; every link is on the list below or in
//    the page's Sources section (data-source).
// The words under the lab are src/reading.html, set into the template where it says so; the chart in them is
// drawn here (shutterChart).

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const abs = (p) => path.resolve(ROOT, p);
const kb = (n) => (n / 1024).toFixed(1) + ' kB';
const count = (text, needle) => text.split(needle).length - 1;
const minify = !process.argv.includes('--no-minify');
const fail = (m) => { console.error('build.mjs: ' + m); process.exit(1); };

async function esbuild(file, flags) {
  try {
    const { stdout, stderr } = await run('npx', ['--yes', 'esbuild', file, ...flags, '--log-level=warning'], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
    if (stderr.trim()) console.error(stderr.trimEnd());
    return stdout;
  } catch (err) {
    if (err.stderr) console.error(String(err.stderr).trimEnd());
    return fail(`esbuild failed on ${file}`);
  }
}

process.env.MATHJAX_HOME = process.env.MATHJAX_HOME || path.join(os.homedir(), '.cache/mathjax-full-3.2.2');
if (!fs.existsSync(path.join(process.env.MATHJAX_HOME, 'node_modules/mathjax-full'))) fail(`no mathjax-full under ${process.env.MATHJAX_HOME} (npm i mathjax-full@3.2.2 there, or set MATHJAX_HOME)`);
const { renderHtml, fontCacheHtml, MATH_CSS } = await import('../classification-of-surfaces/tools/mathjax_render.mjs');

const CSS_SLOT = '/*__INLINE_CSS__*/', JS_SLOT = '/*__INLINE_JS__*/', CACHE_SLOT = '<!--__MATH_CACHE__-->';
// What each shutter leaves of a print that repeats, against how far a frame moves it (in steps of the print):
// sharp 1; a box of s frames |sinc(s u)|; a tent over two frames sinc(u)^2.
function shutterChart() {
  const W = 480, H = 300, x0 = 40, x1 = 464, y0 = 30, y1 = 214;
  const X = (u) => x0 + ((x1 - x0) * u) / 2, Y = (a) => y1 - (y1 - y0) * a;
  const sinc = (x) => (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
  const path = (fn) => { let d = ''; for (let i = 0; i <= 240; i++) { const u = (2 * i) / 240; d += `${i ? 'L' : 'M'}${X(u).toFixed(1)} ${Y(fn(u)).toFixed(1)}`; } return d; };
  const INK = '#16181d', SOFT = '#5b616e', LINE = '#d9dce3', ACCENT = '#0b62c4';
  const series = [
    { name: 'sharp frames', fn: () => 1, stroke: SOFT, width: 2, dash: '5 4' },
    { name: 'a tent over 2 frames', fn: (u) => sinc(u) ** 2, stroke: SOFT, width: 2 },
    { name: 'shutter of 2 frames', fn: (u) => Math.abs(sinc(2 * u)), stroke: INK, width: 2 },
    { name: 'shutter of 1 frame', fn: (u) => Math.abs(sinc(u)), stroke: ACCENT, width: 3.2 },
  ];
  const out = [];
  out.push(`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="How much of a repeating print each frame still shows, against how far a frame moves it. Sharp frames keep all of it at every speed. At half a step a frame a shutter of one frame leaves 0.64, a tent over two frames 0.41 and a shutter of two frames nothing; at a whole step all three leave nothing.">`);
  out.push(`<g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="13" fill="${SOFT}">`);
  for (const a of [0, 0.5, 1]) out.push(`<path d="M${x0} ${Y(a)}H${x1}" stroke="${LINE}" stroke-width="1" fill="none"/><text x="${x0 - 6}" y="${Y(a) + 4}" text-anchor="end">${a}</text>`);
  for (const u of [0, 0.5, 1, 1.5, 2]) out.push(`<text x="${X(u)}" y="${y1 + 17}" text-anchor="middle">${u}</text>`);
  out.push(`<text x="${(x0 + x1) / 2}" y="${y1 + 35}" text-anchor="middle">steps of the print that one frame moves it</text>`);
  for (const [u, word] of [[0.5, 'flicker'], [1, 'seems to stand still']]) out.push(`<path d="M${X(u)} ${y0 - 6}V${y1}" stroke="${SOFT}" stroke-width="1" stroke-dasharray="2 3" fill="none"/><text x="${X(u)}" y="${y0 - 11}" text-anchor="middle" fill="${INK}">${word}</text>`);
  for (const s of series) out.push(`<path d="${path(s.fn)}" fill="none" stroke="${s.stroke}" stroke-width="${s.width}" stroke-linejoin="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`);
  // the values at half a step
  out.push(`<circle cx="${X(0.5)}" cy="${Y(sinc(0.5))}" r="4" fill="${ACCENT}"/><text x="${X(0.5) + 8}" y="${Y(sinc(0.5)) - 3}" fill="${ACCENT}" font-weight="600">0.64</text>`);
  out.push(`<circle cx="${X(0.5)}" cy="${Y(sinc(0.5) ** 2)}" r="3.4" fill="${SOFT}"/><text x="${X(0.5) - 7}" y="${Y(sinc(0.5) ** 2) + 4}" text-anchor="end">0.41</text>`);
  out.push(`<circle cx="${X(0.5)}" cy="${Y(0)}" r="3.4" fill="${INK}"/>`);
  // the key, two to a row
  series.slice().reverse().forEach((s, i) => {
    const kx = x0 + (i % 2) * 214, ky = y1 + 56 + Math.floor(i / 2) * 19;
    out.push(`<path d="M${kx} ${ky - 4}h26" stroke="${s.stroke}" stroke-width="${s.width}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''} fill="none"/><text x="${kx + 33}" y="${ky}" fill="${INK}">${s.name}</text>`);
  });
  out.push('</g></svg>');
  return out.join('');
}

let shell = fs.readFileSync(abs('src/page.template.html'), 'utf8');
const READING_SLOT = '<!--__READING__-->', FIG_SLOT = '<!--__FIG_SHUTTERS__-->';
const reading = fs.readFileSync(abs('src/reading.html'), 'utf8');
if (count(shell, READING_SLOT) !== 1 || count(reading, FIG_SLOT) !== 1) fail(`the template must hold ${READING_SLOT} once and src/reading.html ${FIG_SLOT} once`);
shell = shell.replace(READING_SLOT, () => reading.replace(FIG_SLOT, () => shutterChart()));
shell = shell.replace(/<!--(?!__MATH_CACHE__)[\s\S]*?-->\n?/g, '').replace(/\n{3,}/g, '\n\n');
for (const slot of [CSS_SLOT, JS_SLOT, CACHE_SLOT]) if (count(shell, slot) !== 1) fail(`the template must hold ${slot} exactly once (found ${count(shell, slot)})`);
shell = renderHtml(shell);
const formulas = renderHtml.lastCount;

const [jsRaw, cssRaw] = await Promise.all([
  esbuild(abs('src/lab.js'), ['--bundle', '--format=iife', ...(minify ? ['--minify'] : [])]),
  esbuild(abs('src/page.css'), minify ? ['--minify'] : []),
]);
if (!jsRaw.trim() || !cssRaw.trim()) fail('an empty bundle');
const js = jsRaw.trim().replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
try { new vm.Script(js, { filename: 'bundle.js' }); } catch (err) { fail('the escaped bundle no longer parses: ' + err.message); }
const css = (cssRaw.trim() + MATH_CSS.replace(/\n/g, '')).replace(/<\/style/gi, '<\\/style');
const html = shell.replace(JS_SLOT, () => js).replace(CSS_SLOT, () => css).replace(CACHE_SLOT, () => fontCacheHtml());

const problems = [];
const lower = html.toLowerCase();
if (!/^<!doctype html>/i.test(html.trimStart())) problems.push('the page does not start with <!doctype html>');
if (count(lower, '<script') !== 1 || count(lower, '</script') !== 1) problems.push('the page must hold exactly one <script>');
if (count(lower, '</style') !== 1) problems.push('the page must hold exactly one <style>');
if (/<script[^>]*\ssrc\s*=/.test(lower)) problems.push('a script file is loaded');
if (/<link\b/.test(lower)) problems.push('a <link> is left');
if (/<(?:img|iframe|video|audio|source|object|embed)\b/.test(lower)) problems.push('an external resource is embedded');
if (/@import\b/i.test(css)) problems.push('the CSS has an @import');
if (/url\(\s*["']?(?!data:|#)/i.test(css)) problems.push('the CSS has a url() that is not a data: URI');
// links: the page's own companions, and whatever its Sources list cites (each <a data-source href="...">)
const ALLOW = [
  'https://spacesheep.dev/@yaroslavvb/', 'https://yaroslavvb.github.io/animated-groups-fable/',
  'http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xhtml', 'http://www.w3.org/1999/xlink', 'http://www.w3.org/1998/Math/MathML',
];
const cited = new Set([...html.matchAll(/<a\b[^>]*\bdata-source\b[^>]*\bhref="([^"]+)"/g)].map((m) => m[1]).concat([...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*\bdata-source\b/g)].map((m) => m[1])));
const urls = [...new Set(html.match(/\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\\]+/gi) || [])].filter((u) => !ALLOW.some((p) => u.startsWith(p)) && !cited.has(u));
if (urls.length) problems.push('URLs that are neither on the allow list nor cited in Sources:\n      ' + urls.join('\n      '));
if (problems.length) fail('site/index.html was NOT written:\n  - ' + problems.join('\n  - '));

fs.mkdirSync(abs('site'), { recursive: true });
fs.writeFileSync(abs('site/index.html'), html);
const docs = abs('../../docs/60hz-motion-lab.html');
if (!process.argv.includes('--no-docs')) fs.writeFileSync(docs, html);
const bytes = Buffer.byteLength(html);
console.log(`built site/index.html${minify ? '' : ' (not minified)'}: ${kb(bytes)} (${kb(zlib.gzipSync(html, { level: 9 }).length)} gzipped), js ${kb(Buffer.byteLength(js))}, css ${kb(Buffer.byteLength(css))}, ${formulas} formulas typeset, ${cited.size} sources cited`);
