#!/usr/bin/env node
// build.mjs — The Folding, hyperbolic, as ONE self-contained HTML file: hyperbolic/dist/index.html.
//
//   node hyperbolic/build.mjs [--no-minify] [--out <file>]
//
// The page wears The Folding's own stylesheet (../src/styles.css) with a few additions after it (src/page.css). The
// parent's build.mjs inlines one stylesheet and refuses an @import, so the two are joined into one file first
// (hyperbolic/dist/.styles.css, removed afterwards) and the parent's build does the rest: it bundles src/main.js,
// fills src/page.template.html and checks that the page is one file with no URL but its two links.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);                                  // standalone/the-folding
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = outAt >= 0 && args[outAt + 1] ? path.resolve(args[outAt + 1]) : path.join(HERE, 'dist', 'index.html');
const joined = path.join(HERE, 'dist', '.styles.css');

fs.mkdirSync(path.dirname(joined), { recursive: true });
fs.writeFileSync(joined, fs.readFileSync(path.join(ROOT, 'src', 'styles.css'), 'utf8')
  + '\n/* ---- The Folding, hyperbolic: hyperbolic/src/page.css ---- */\n'
  + fs.readFileSync(path.join(HERE, 'src', 'page.css'), 'utf8'));
try {
  execFileSync(process.execPath, [path.join(ROOT, 'build.mjs'),
    '--entry', path.join(HERE, 'src', 'main.js'),
    '--template', path.join(HERE, 'src', 'page.template.html'),
    '--css', joined,
    '--out', out,
    '--companion', 'https://spacesheep.dev/@yaroslavvb/the-folding',
    ...(args.includes('--no-minify') ? ['--no-minify'] : []),
  ], { stdio: 'inherit' });
} catch (e) {
  process.exitCode = 1;
} finally {
  fs.rmSync(joined, { force: true });
}
