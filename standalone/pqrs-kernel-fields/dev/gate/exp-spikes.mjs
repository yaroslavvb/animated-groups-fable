// exp-spikes.mjs — which steps of a saved sweep (tsv: i v got dp ds) a neighbour-spike rule flags.
import fs from 'node:fs';
const [file, kA = '2.5', addA = '0.5'] = process.argv.slice(2);
const K = Number(kA), ADD = Number(addA);
const rows = fs.readFileSync(file, 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t').map(Number));
for (const [col, name] of [[3, 'pattern'], [4, 'surface']]) {
  const d = rows.map((r) => r[col]);
  const hits = [];
  for (let i = 0; i < d.length; i++) {
    const nb = Math.max(i > 0 ? d[i - 1] : 0, i < d.length - 1 ? d[i + 1] : 0);
    if (d[i] > K * nb + ADD) hits.push(`${rows[i][1]}: ${d[i].toFixed(2)} vs ${i > 0 ? d[i - 1].toFixed(2) : '-'}, ${i < d.length - 1 ? d[i + 1].toFixed(2) : '-'}`);
  }
  console.log(name, hits.length, hits.join(' | '));
}
