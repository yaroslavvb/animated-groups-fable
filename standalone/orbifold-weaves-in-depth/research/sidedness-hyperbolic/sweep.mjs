// sweep.mjs — the census: every surface of the brief's list at four states (default, generic-1, generic-2, generic-3).
//
//   node sweep.mjs                    all surfaces and states -> records/<surface>_<seed>.json, census.json, motions.json, sweep.log
//   node sweep.mjs --only 3333,o33    some surfaces (census.json then holds only those)
//
// Each record is made by its own child process (node census1.mjs <sig> <seed> --out <file>) with a bound of BOUND
// seconds: a record that hangs or fails is written as { sig, state, failed } and the sweep goes on. No new record is
// started after BUDGET seconds in all. Run on the mini (see report.md); the repo is found by lab.mjs (AGF_REPO, or
// its place on this Mac, or its place on the mini).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// (copy in orbifold-weaves-in-depth/research: what the census writes goes to $CENSUS_OUT, default this folder: census.json, motions.json and
// records/ are about 1.7 MB and are not kept here, only sweep.log and what numbers.mjs and mkmd.mjs make of them)
const OUTD = process.env.CENSUS_OUT || HERE;
const SURFACES = ['2222', '3333', '2233', '2223', '2345', '22222', '234567', '237', 'o33', 'o3', 'oo', 'o2222', '333*', '33*', '23**', 'o*', '33*23', '22*22', '23i', 'iiii', '22f', 'of', 'fff'];
const SEEDS = [0, 1, 2, 3];
const BOUND = 60, BUDGET = 520;
const at = process.argv.indexOf('--only');
const only = at > 0 ? process.argv[at + 1].split(',') : null;
const slug = (sig) => sig.replace(/\*/g, 's');
const stateName = (seed) => (seed ? 'generic-' + seed : 'default');

// (copy in orbifold-weaves-in-depth/research: the repo: AGF_REPO, or the one this file sits in, four folders up; was two fixed places)
const REPO = [process.env.AGF_REPO, path.resolve(import.meta.dirname, '../../../..')].find((d) => d && fs.existsSync(path.join(d, 'standalone/fenchel-nielsen/src/weave.js')));
if (!REPO) { console.error('the repo is not found: set AGF_REPO'); process.exit(2); }
const SRC = path.join(REPO, 'standalone/fenchel-nielsen/src');
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
// the engine's modules: the five lab.mjs loads and every module they load in turn (import ... from './x.js')
const engine = {};
{
  const todo = ['weave.js', 'model.js', 'tree.js', 'hyp.js', 'weaving.js'];
  while (todo.length) {
    const f = todo.pop(), file = path.join(SRC, f);
    if (engine[f] || !fs.existsSync(file)) continue;
    engine[f] = sha(file);
    for (const mm of fs.readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"]\.\/([\w.-]+\.js)['"]/g)) todo.push(mm[1]);
  }
}
const own = {};
for (const f of ['lab.mjs', 'census1.mjs', 'sweep.mjs']) if (fs.existsSync(path.join(HERE, f))) own[f] = sha(path.join(HERE, f));
let commit = null;
{ const r = spawnSync('git', ['-C', REPO, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 10000 }); if (r.status === 0) commit = r.stdout.trim(); }

fs.mkdirSync(path.join(OUTD, 'records'), { recursive: true });
const t0 = Date.now(), log = [], records = [], motions = [];
const say = (s) => { log.push(s); console.log(s); };
say(`sweep on ${os.hostname()} node ${process.version} repo ${REPO} commit ${commit}`);
say('engine modules: ' + Object.entries(engine).sort().map(([f, h]) => f + ' ' + h).join(', '));

for (const sig of only || SURFACES) {
  let first = null;
  for (const seed of SEEDS) {
    const state = stateName(seed), file = path.join(OUTD, 'records', slug(sig) + '_' + seed + '.json');
    if (sig === '2222') { records.push({ sig, state, seed, skipped: 'flat: the plane is Euclidean, not hyperbolic; this census is of the hyperbolic surfaces' }); continue; }
    if ((Date.now() - t0) / 1000 > BUDGET) { records.push({ sig, state, seed, failed: 'not run: the sweep had used its ' + BUDGET + ' s' }); say(`${sig} ${state}: NOT RUN (budget)`); continue; }
    try { fs.rmSync(file, { force: true }); } catch { /* none */ }
    const t1 = Date.now();
    const r = spawnSync(process.execPath, [path.join(HERE, 'census1.mjs'), sig, String(seed), '--out', file], { encoding: 'utf8', timeout: BOUND * 1000, maxBuffer: 1 << 24, env: { ...process.env, AGF_REPO: REPO } });
    const secs = ((Date.now() - t1) / 1000).toFixed(2);
    if (r.error || r.status !== 0 || !fs.existsSync(file)) {
      const why = r.error && r.error.code === 'ETIMEDOUT' ? 'timed out after ' + BOUND + ' s' : r.signal ? 'killed by ' + r.signal : 'exit ' + r.status + ': ' + String(r.stderr || '').trim().split('\n').slice(0, 3).join(' | ');
      records.push({ sig, state, seed, failed: why });
      say(`${sig} ${state}: FAILED (${why}) ${secs} s`);
      continue;
    }
    const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
    const mo = rec._motions;
    delete rec._motions;
    // a surface with no Length or Twist to move (three features and no cut) has one state only
    if (seed && first && first.address === rec.address) {
      records.push({ sig, state, seed, address: rec.address, sameAs: 'default', note: 'the surface has no Length or Twist to move: this state is the default state (same address)' });
      say(`${sig} ${state}: the same state as default ${secs} s`);
      continue;
    }
    if (!seed) first = rec;
    records.push(rec);
    if (mo) motions.push({ sig, state, families: mo.families, columns: ['source', 'type', 'what', 'moves the middle by', 'handles run through (bits)', ...mo.families.map((f) => '(eps, det, kappa) on ' + f)], motions: mo.list });
    const f = rec.families || {}, s = f.sight;
    say(`${sig} ${state}: ${s ? `classes ${s.classes.length} lines ${s.lines} gp ${s.generalPosition} descends ${s.descends} | motions ${s.motions.tested} violations ${Object.values(f).reduce((a, x) => a + (x && x.motions ? x.motions.failures.violations : 0), 0)}` : rec.note} ${secs} s`);
  }
}

const head = {
  what: 'Census of the alternating weave on the hyperbolic surfaces of the brief: for each surface and state, the classes in sight, the lines and crossings, general position, and how every motion tested acts (eps, det, kappa). Fields: census.md, section "Fields of census.json".',
  made: new Date().toISOString(), host: os.hostname(), node: process.version,
  repo: { path: REPO, commit, engineFiles: engine }, scripts: own,
  surfaces: only || SURFACES, states: SEEDS.map(stateName), boundPerRecordSeconds: BOUND, seconds: Math.round((Date.now() - t0) / 100) / 10,
};
fs.writeFileSync(path.join(OUTD, only ? 'census.part.json' : 'census.json'), JSON.stringify({ ...head, records }, null, 1));
fs.writeFileSync(path.join(OUTD, only ? 'motions.part.json' : 'motions.json'), JSON.stringify({ what: 'Every motion tested in the census, with what it does to each family of its record: a code of three signs (eps, det, kappa); eps is "." where the family is not in general position (no alternating weave to read), "0" where no crossing and its image were both in the disc; kappa "0" where it could not be read.', made: head.made, records: motions }));
say(`done: ${records.length} records in ${head.seconds} s; failed ${records.filter((r) => r.failed).length}`);
fs.writeFileSync(path.join(HERE, 'sweep.log'), log.join('\n') + '\n');
