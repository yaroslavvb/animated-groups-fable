#!/usr/bin/env node
// recheck.mjs: does the analysis still give the counts the report was written from?
// Re-analyses every raw recording that has a summary under report/data with the current analyze.mjs
// and compares frames shown, frames never shown (and how many with an idle notice), refreshes held,
// seconds recorded and the DISTURBED mark. Run it after changing analyze.mjs. The raw recordings are
// on the M5 only; a run without one is listed and skipped.
//
//   node tools/frame-truth/recheck.mjs [RAW_DIR ...]
//
// Default raw folders: ~/drive.unsynced/artifacts/120hz-fable/runs and tools/frame-truth/runs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyze } from './analyze.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const dataDir = path.join(here, 'report', 'data');
const rawDirs = process.argv.slice(2).length ? process.argv.slice(2) : [path.join(os.homedir(), 'drive.unsynced/artifacts/120hz-fable/runs'), path.join(here, 'runs')];
const pick = (q) => ({
  seconds: q.capture && q.capture.seconds, shown: q.shown && q.shown.framesShown, neverShown: q.shown && q.shown.neverShown,
  withIdleNotice: q.shown && q.shown.neverShownProven, held: q.shown && q.shown.heldRefreshes, disturbed: !!q.disturbed, leftOutSeconds: q.leftOut ? q.leftOut.seconds : 0,
});
let same = 0, different = 0, missing = 0;
for (const name of fs.readdirSync(dataDir).sort()) {
  const stored = path.join(dataDir, name, 'summary.json');
  if (!fs.existsSync(stored)) continue;
  const raw = rawDirs.map((d) => path.join(d, name)).find((d) => fs.existsSync(path.join(d, 'gt.csv')));
  if (!raw) { console.log('no raw recording: ' + name); missing++; continue; }
  const a = pick(JSON.parse(fs.readFileSync(stored, 'utf8')));
  let b;
  try { b = pick(analyze(raw)); } catch (e) { console.log('DIFFERENT ' + name + ': the analysis failed: ' + e.message); different++; continue; }
  const equal = a.shown === b.shown && a.neverShown === b.neverShown && a.withIdleNotice === b.withIdleNotice && a.held === b.held && a.disturbed === b.disturbed && Math.abs(a.seconds - b.seconds) < 0.02;
  if (equal) same++;
  else { different++; console.log('DIFFERENT ' + name + '\n  summary ' + JSON.stringify(a) + '\n  now     ' + JSON.stringify(b)); }
}
console.log(`${same} the same, ${different} different, ${missing} without a raw recording`);
process.exit(different ? 1 : 0);
