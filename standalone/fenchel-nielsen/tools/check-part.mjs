#!/usr/bin/env node
// check-part.mjs — some sections of check.mjs alone (the whole check takes a quarter of an hour).
//   node tools/check-part.mjs "inertial scrolling" "a phone" [--url <url>]
// Every section of check.mjs begins with a line "  // ---- ...". The sections whose first line holds one of the
// words given are run, in the file's order, with the file's own scaffolding around them: the text is cut out into
// tools/.check-part.mjs (not kept in git) and run from there, so that it finds site/ and src/ where check.mjs does.
// With no words: the first lines of the sections, to choose from. A line of a section left out that ends with
// "// (kept by check-part)" is kept: a name that later sections use too.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), words = [], rest = [];
for (let i = 0; i < args.length; i++) { if (args[i].startsWith('--')) { rest.push(args[i], args[i + 1] || ''); i++; } else words.push(args[i]); }
const L = fs.readFileSync(path.join(here, 'check.mjs'), 'utf8').split('\n');
const start = L.findIndex((l) => l.startsWith('try {')), end = L.findIndex((l) => l.startsWith('} finally'));
if (start < 0 || end < 0) { console.error('check-part: check.mjs is not laid out as expected (no "try {" ... "} finally")'); process.exit(2); }
const heads = [];
for (let i = start + 1; i < end; i++) if (L[i].startsWith('  // ---- ')) heads.push(i);
if (!words.length) { for (const h of heads) console.log(L[h].slice(10, 130)); process.exit(0); }
heads.push(end);
const out = L.slice(0, start + 1);
let n = 0;
for (let k = 0; k + 1 < heads.length; k++) {
  if (words.some((w) => L[heads[k]].includes(w))) { out.push(...L.slice(heads[k], heads[k + 1])); n++; }
  else for (let i = heads[k]; i < heads[k + 1]; i++) if (L[i].endsWith('// (kept by check-part)')) out.push(L[i]);
}
if (!n) { console.error('check-part: no section begins with a line that holds any of: ' + words.join(' | ')); process.exit(2); }
out.push(...L.slice(end));
const file = path.join(here, '.check-part.mjs');
fs.writeFileSync(file, out.join('\n'));
console.log(`check-part: ${n} section${n === 1 ? '' : 's'} of ${heads.length - 1}`);
const r = spawnSync(process.execPath, [file, ...rest], { stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
