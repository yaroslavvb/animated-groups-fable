// gate-summary.mjs — integrator: the numbers of a gate log for the README: counts, the worst step against its limit in
// the no-jump sweeps and the Plays, and the let-go lines that were not "not one pixel".
//   node dev/integrate/gate-summary.mjs <check-full.log>
import fs from 'node:fs';
const text = fs.readFileSync(process.argv[2], 'utf8'), lines = text.split('\n');
const verdict = lines.find((l) => /^check\.mjs: \d+ ok/.test(l));
let worst = { r: 0, line: '' };
for (const l of lines) {
  if (!/^(ok|FAIL) \S+ (nojump|play) /.test(l)) continue;
  for (const m of l.matchAll(/(Pattern|Surface) median [\d.]+,? largest ([\d.]+)[^()]*\(limit ([\d.]+)\)/g)) {
    const r = Number(m[2]) / Number(m[3]);
    if (r > worst.r) worst = { r, line: l.slice(0, 90), pane: m[1], a: m[2], b: m[3] };
  }
}
const lets = lines.filter((l) => /letting go: [\d.]+ %/.test(l) || /letting go changed [\d.]+ %/.test(l)).map((l) => l.slice(0, 60) + ' … ' + (l.match(/letting go[^;]*/) || [''])[0]);
console.log(verdict);
console.log('lines: ok', lines.filter((l) => l.startsWith('ok ')).length, 'FAIL', lines.filter((l) => l.startsWith('FAIL')).length, 'skip', lines.filter((l) => l.startsWith('skip')).length);
console.log('nojump sweeps', lines.filter((l) => / nojump \d{4} (PQ|PR|PS)/.test(l)).length, 'chains', lines.filter((l) => / nojump \d{4} chain/.test(l)).length, 'plays', lines.filter((l) => / play (PQ|PR|PS)/.test(l)).length);
console.log(`worst step / its limit: ${worst.r.toFixed(3)} (${worst.pane} ${worst.a} of ${worst.b}) in: ${worst.line}`);
console.log('let-go lines with a change:', lets.length ? '\n  ' + lets.join('\n  ') : 'none');
