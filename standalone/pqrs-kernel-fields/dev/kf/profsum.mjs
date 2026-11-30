// profsum.mjs — self time by function from the newest .cpuprofile in a folder.
import fs from 'node:fs'; import path from 'node:path';
const dir = process.argv[2], f = fs.readdirSync(dir).filter((x) => x.endsWith('.cpuprofile')).map((x) => path.join(dir, x)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
const P = JSON.parse(fs.readFileSync(f, 'utf8')), self = new Map(), byId = new Map(P.nodes.map((n) => [n.id, n]));
const dt = P.timeDeltas, total = dt.reduce((a, b) => a + b, 0);
const counts = new Map(); P.samples.forEach((id, i) => counts.set(id, (counts.get(id) || 0) + (dt[i] || 0)));
for (const [id, t] of counts) { const n = byId.get(id), k = `${n.callFrame.functionName || '(anon)'} ${path.basename(n.callFrame.url)}:${n.callFrame.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + t); }
[...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(([k, t]) => console.log((100 * t / total).toFixed(1).padStart(5) + '%', k));
