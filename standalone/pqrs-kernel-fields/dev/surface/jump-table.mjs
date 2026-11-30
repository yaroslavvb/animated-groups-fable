// jump-table.mjs — the jump scans of S/build/surface/<dir>/ as one Markdown table (for SUMMARY.md).
//   node dev/surface/jump-table.mjs [dir=jump]
import fs from 'node:fs';
import path from 'node:path';
const dir = path.join('/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/surface', process.argv[2] || 'jump');
const rows = [];
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const tsv = fs.readFileSync(path.join(dir, f.replace('.json', '.tsv')), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t').map(Number));
  const worst = tsv.reduce((a, b) => (b[3] > a[3] ? b : a));
  const presses = r.presses.filter((p) => p.what.startsWith('press'));
  const slider = /data-key="([^"]+)"\] input\[type=range\] >> nth=(\d)/.exec(r.slider);
  rows.push(`| ${f.replace('.json', '')} | ${r.page.split('#')[1] || ''} | ${slider ? slider[1].replace('|', '\\|') + (slider[2] === '1' ? ' Twist' : ' Length') : r.slider} | ${r.from}..${r.to} / ${r.steps} | ${r.medianMean.toFixed(3)} | ${r.maxMean.toFixed(3)} at ${worst[1]} (${(r.maxMean / r.medianMean).toFixed(2)}x) | ${(3 * r.medianMean + 0.5).toFixed(2)} | ${r.jumps.length} | ${presses.map((p) => p.max).join(', ') || '-'} | ${r.browser} |`);
}
console.log('| scan | address | slider | range / steps | median | largest | jump above | jumps | presses: max px change | where |');
console.log('|---|---|---|---|---|---|---|---|---|---|');
console.log(rows.join('\n'));
