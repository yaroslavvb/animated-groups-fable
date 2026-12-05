#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS_DIR, '..');
const REPO_ROOT = path.resolve(ROOT, '../..');
const abs = (p) => path.resolve(ROOT, p);
const count = (text, needle) => text.split(needle).length - 1;
const kb = (n) => (n / 1024).toFixed(1) + ' kB';

const minify = !process.argv.includes('--no-minify');
const argOf = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};

const SITE_OUT = argOf('--out', path.join(ROOT, 'site/index.html'));
const DOCS_OUT = path.join(REPO_ROOT, 'docs/turbulence-multi-scale.html');
const TEMPLATE = abs('src/page.template.html');
const ENTRY = abs('src/page.js');
const CSS = abs('src/page.css');
const CSS_SLOT = '/*__INLINE_CSS__*/';
const JS_SLOT = '/*__INLINE_JS__*/';

const ALLOW = [
  'https://yaroslavvb.github.io/animated-groups-fable/',
  'https://spacesheep.dev/@yaroslavvb/',
  'http://www.w3.org/2000/svg',
];

function fail(msg) {
  console.error('build.mjs: ' + msg);
  process.exit(1);
}

async function esbuild(file, flags) {
  try {
    const { stdout, stderr } = await run(
      'npx',
      ['--yes', 'esbuild', file, ...flags, '--log-level=warning'],
      { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }
    );
    if (stderr.trim()) console.error(stderr.trimEnd());
    return stdout;
  } catch (err) {
    if (err.stderr) console.error(String(err.stderr).trimEnd());
    return fail(`esbuild failed on ${file}`);
  }
}

let shell = fs.readFileSync(TEMPLATE, 'utf8');
for (const slot of [CSS_SLOT, JS_SLOT]) {
  if (count(shell, slot) !== 1) {
    fail(`template must contain ${slot} exactly once (found ${count(shell, slot)})`);
  }
}

const [jsRaw, cssRaw] = await Promise.all([
  esbuild(ENTRY, ['--bundle', '--format=iife', ...(minify ? ['--minify'] : [])]),
  esbuild(CSS, minify ? ['--minify'] : []),
]);

if (!jsRaw.trim() || !cssRaw.trim()) fail('empty bundle output');

const js = jsRaw.trim().replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
try {
  new vm.Script(js, { filename: 'bundle.js' });
} catch (err) {
  fail('escaped JS bundle failed syntax check: ' + err.message);
}

const css = cssRaw.trim().replace(/<\/style/gi, '<\\/style');
const html = shell.replace(JS_SLOT, () => js).replace(CSS_SLOT, () => css);

const problems = [];
const lower = html.toLowerCase();
if (!/^<!doctype html>/i.test(html.trimStart())) problems.push('must start with <!doctype html>');
if (count(lower, '<script') !== 1 || count(lower, '</script') !== 1) problems.push('must contain exactly one <script>');
if (count(lower, '<style') !== 1 || count(lower, '</style') !== 1) problems.push('must contain exactly one <style>');
if (/<script[^>]*\ssrc\s*=/.test(lower)) problems.push('external <script src=...> found');
if (/<link\b/.test(lower)) problems.push('<link> tag found');
if (/<(?:img|iframe|video|audio|source|object|embed)\b/.test(lower)) problems.push('external media/embed tag found');
if (/@import\b/i.test(css)) problems.push('CSS contains @import');
if (/url\(/i.test(css)) problems.push('CSS contains url()');

const urls = [...new Set(html.match(/\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\\]+/gi) || [])]
  .filter((u) => !ALLOW.some((prefix) => u.startsWith(prefix)));
if (urls.length) {
  problems.push('disallowed URLs:\n  ' + urls.join('\n  '));
}

if (problems.length) {
  fail('self-contained checks failed:\n- ' + problems.join('\n- '));
}

fs.mkdirSync(path.dirname(SITE_OUT), { recursive: true });
fs.writeFileSync(SITE_OUT, html);

if (!process.argv.includes('--out')) {
  fs.mkdirSync(path.dirname(DOCS_OUT), { recursive: true });
  fs.copyFileSync(SITE_OUT, DOCS_OUT);
}

const bytes = Buffer.byteLength(html);
const gz = zlib.gzipSync(html, { level: 9 }).length;
console.log(
  `built ${path.relative(REPO_ROOT, SITE_OUT)} (${kb(bytes)}, ${kb(gz)} gzipped; js ${kb(Buffer.byteLength(js))}, css ${kb(Buffer.byteLength(css))})` +
  (!process.argv.includes('--out') ? ` -> copied to ${path.relative(REPO_ROOT, DOCS_OUT)}` : '')
);
