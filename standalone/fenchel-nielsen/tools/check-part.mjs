#!/usr/bin/env node
// check-part.mjs — run selected sections of check.mjs.
//   node tools/check-part.mjs "inertial scrolling" "a phone" [--url <url>] [--jobs <n>]
// With no section words: lists available section names (equivalent to `node tools/check.mjs --list`).
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const outArgs = [];
let hasFilter = false, wantList = false;

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--list') { wantList = true; outArgs.push(a); }
  else if (a === '--filter') { hasFilter = true; outArgs.push(a, args[++i] || ''); }
  else if (a.startsWith('--') || a === '-j') { outArgs.push(a, args[++i] || ''); }
  else { hasFilter = true; outArgs.push('--filter', a); }
}

if (!hasFilter && !wantList) outArgs.push('--list');
const r = spawnSync(process.execPath, [path.join(here, 'check.mjs'), ...outArgs], { stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
