#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(ROOT, '../../docs/reducible-generators.html');

async function esbuild(file, flags) {
  const { stdout } = await run('npx', ['--yes', 'esbuild', file, ...flags, '--log-level=warning'], {
    cwd: ROOT,
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

const shell = fs.readFileSync(path.join(ROOT, 'src/index.template.html'), 'utf8');
const [jsRaw, cssRaw] = await Promise.all([
  esbuild(path.join(ROOT, 'src/app.js'), ['--bundle', '--format=iife', '--minify']),
  esbuild(path.join(ROOT, 'src/styles.css'), ['--minify']),
]);

const html = shell
  .replace('/*__INLINE_JS__*/', () => jsRaw.trim().replace(/<\/script/gi, '<\\/script'))
  .replace('/*__INLINE_CSS__*/', () => cssRaw.trim().replace(/<\/style/gi, '<\\/style'));

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, html);
console.log(`built ${path.relative(ROOT, OUT_FILE)} (${(Buffer.byteLength(html) / 1024).toFixed(1)} kB)`);
