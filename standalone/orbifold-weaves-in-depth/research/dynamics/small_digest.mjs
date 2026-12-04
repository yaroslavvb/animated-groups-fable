// small_digest.mjs — data/small.txt (the output of mini_small.sh) as two tables.   node small_digest.mjs > data/small.md
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const text = fs.readFileSync(path.join(here, 'data', 'small.txt'), 'utf8').split('\n');
const rows = [];
let cur = null;
const num = (s) => (s === 'none' || s === undefined ? Infinity : Number(s));
for (const line of text) {
  let q;
  if ((q = line.match(/^(\S+) seed (\d+) (Length|Twist) (\d+): (\d+) steps; three classes or more in sight at (\d+); a triangle in the picture at (\d+)/))) {
    cur = { sig: q[1], seed: +q[2], kind: q[3], cut: +q[4], steps: +q[5], steps3: +q[6], stepsTri: +q[7] }; rows.push(cur);
  } else if ((q = line.match(/^  A .*in common (\d+) \(.*median (\d+), most (\d+); the least inradius of a cyclic triangle (none|[\d.]+).*: (\d+)$/))) {
    Object.assign(cur, { bad: +q[1], med: +q[2], most: +q[3], cycR: num(q[4]), unjudged: +q[5] });
  } else if ((q = line.match(/^  B .*least inradius (none|[\d.]+).*least slack (none|[\d.]+).*steps with a point in common (\d+); if all three had the full width: least slack (none|[\d.]+).*steps with a point in common (\d+)/))) {
    Object.assign(cur, { c3r: num(q[1]), c3s: num(q[2]), c3bad: +q[3], c3f: num(q[4]), c3badFull: +q[5] });
  } else if ((q = line.match(/^     three colours, the three shortest: steps with such a triangle (\d+); least inradius (none|[\d.]+).*least slack (none|[\d.]+).*steps with a point in common (\d+); at full width (\d+)/))) {
    Object.assign(cur, { t3steps: +q[1], t3r: num(q[2]), t3s: num(q[3]), t3bad: +q[4], t3badFull: +q[5] });
  } else if ((q = line.match(/^     two classes of one colour: least inradius (none|[\d.]+)/))) cur.c2r = num(q[1]);
  else if (/FAILED/.test(line)) console.log('FAILED: ' + line);
}
const sigs = [...new Set(rows.map((r) => r.sig))];
const sum = (a, f) => a.reduce((s, r) => s + (f(r) || 0), 0), min = (a, f) => a.reduce((s, r) => Math.min(s, f(r) === undefined ? Infinity : f(r)), Infinity);
const fx = (v, d = 3) => (Number.isFinite(v) ? v.toFixed(d) : 'none'), pct = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : 'n/a');
console.log(`# Bands have a width: the triangles a rule leaves cyclic (small.mjs, ${rows.length} sweeps, ${sum(rows, (r) => r.steps)} steps)\n`);
console.log('Half-widths as the page draws them (0.055, less for a class longer than 1.35 times the shortest, none from 1.9; narrowed to 0.032 of the shortest length on a small surface). "A point in common": the three bands of a triangle overlap in one point, so the triangle cannot be cyclic there.\n');
console.log('## A. Everything in sight alternating\n');
console.log('| surface | sweeps | steps | steps with a triangle | steps at which a cyclic triangle has overlapping bands | share of all steps | share, least and most sweep | such triangles in the picture, most | small triangles with a corner where another line passes |');
console.log('|---|---|---|---|---|---|---|---|---|');
for (const sig of sigs) {
  const a = rows.filter((r) => r.sig === sig), shares = a.map((r) => r.bad / r.steps);
  console.log(`| ${sig.replace(/\*/g, '\\*')} | ${a.length} | ${sum(a, (r) => r.steps)} | ${sum(a, (r) => r.stepsTri)} | ${sum(a, (r) => r.bad)} | ${pct(sum(a, (r) => r.bad), sum(a, (r) => r.steps))} | ${(100 * Math.min(...shares)).toFixed(1)}% to ${(100 * Math.max(...shares)).toFixed(1)}% | ${Math.max(...a.map((r) => r.most))} | ${sum(a, (r) => r.unjudged)} |`);
}
console.log('\n## B. Spheres with four points: the triangles of three colours\n');
console.log('| surface | sweeps | steps | all in sight: least inradius | least slack | steps with overlapping bands | the same at full width | the three shortest: steps with a triangle | least inradius | least slack | steps with overlapping bands | the same at full width | two of one colour: least inradius |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const sig of sigs) {
  const a = rows.filter((r) => r.sig === sig && r.c3r !== undefined);
  if (!a.length) continue;
  console.log(`| ${sig} | ${a.length} | ${sum(a, (r) => r.steps)} | ${fx(min(a, (r) => r.c3r), 4)} | ${fx(min(a, (r) => r.c3s))} | ${sum(a, (r) => r.c3bad)} | ${sum(a, (r) => r.c3badFull)} | ${sum(a, (r) => r.t3steps)} | ${fx(min(a, (r) => r.t3r), 4)} | ${fx(min(a, (r) => r.t3s))} | ${sum(a, (r) => r.t3bad)} | ${sum(a, (r) => r.t3badFull)} | ${fx(min(a, (r) => r.c2r), 4)} |`);
}
console.log('\n## B by sweep\n');
console.log('| surface | seed | slider | steps | A: steps with a cyclic triangle of overlapping bands | all in sight, three colours: least inradius | least slack | steps overlapping | three shortest: least inradius | least slack | steps overlapping | at full width |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) if (r.c3r !== undefined) console.log(`| ${r.sig} | ${r.seed} | ${r.kind} ${r.cut} | ${r.steps} | ${r.bad} | ${fx(r.c3r, 4)} | ${fx(r.c3s)} | ${r.c3bad} | ${fx(r.t3r, 4)} | ${fx(r.t3s)} | ${r.t3bad} | ${r.t3badFull} |`);
console.log('\n## A by sweep, the other surfaces\n');
console.log('| surface | seed | slider | steps | with a triangle | steps with a cyclic triangle of overlapping bands | such triangles: median, most | unjudged |');
console.log('|---|---|---|---|---|---|---|---|');
for (const r of rows) if (r.c3r === undefined) console.log(`| ${r.sig.replace(/\*/g, '\\*')} | ${r.seed} | ${r.kind} ${r.cut} | ${r.steps} | ${r.stepsTri} | ${r.bad} | ${r.med}, ${r.most} | ${r.unjudged} |`);
