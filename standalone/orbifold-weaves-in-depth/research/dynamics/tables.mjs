// tables.mjs — the census's JSON lines as the report's tables (markdown).   node tables.mjs > data/tables.md
import fs from 'node:fs';
import path from 'node:path';
import { digest } from './summarize.mjs';

const here = path.dirname(new URL(import.meta.url).pathname), D = (f) => path.join(here, 'data', f);
const load = (f) => (fs.existsSync(D(f)) ? fs.readFileSync(D(f), 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).filter((r) => !r.error) : []);
const main = ['census_s0.jsonl', 'census_s1.jsonl', 'census_s2.jsonl', 'census_h0.jsonl', 'census_h1.jsonl', 'census_h2.jsonl'].flatMap(load);
const order = ['2345', '3333', '2223', '22222', '234567', 'o33', 'oo', '23**'];
const f3 = (x) => (Math.round(x * 1000) / 1000).toString();
const list = (a) => a.join(', ');
const range = (a) => { const lo = Math.min(...a), hi = Math.max(...a); return lo === hi ? String(lo) : lo + '–' + hi; };

function table(rows, title, note) {
  console.log(`\n### ${title}\n`);
  if (note) console.log(note + '\n');
  console.log('| surface | state | slider (sweeps) | in sight | triple points among all in sight, per sweep | of them: two colours / three colours | the fixed three | the three shortest | one of each of three colours | most triangles that are a point at one step | in / out of sight, per sweep | pair of the two shortest changes / the three shortest change, per sweep |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
  const sigs = [...new Set(rows.map((r) => r.sig))].sort((a, b) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)) || (a < b ? -1 : 1));
  for (const sig of sigs) for (const seed of [...new Set(rows.filter((r) => r.sig === sig).map((r) => r.seed))].sort((a, b) => a - b)) for (const kind of ['len', 'tw']) {
    const rs = rows.filter((r) => r.sig === sig && r.seed === seed && r.kind === kind);
    if (!rs.length) continue;
    const ds = rs.map(digest);
    const four = ds[0].D !== null, col = ds[0].Acol;
    console.log(`| ${sig} | ${seed ? 'shaken ' + seed : 'opening'} | ${kind === 'len' ? 'Length' : 'Twist'} (${rs.length}) | ${Math.min(...ds.map((d) => d.sight[0]))}–${Math.max(...ds.map((d) => d.sight[1]))} | ${list(ds.map((d) => d.A))} | ${col ? list(ds.map((d) => d.Acol[1] + ' / ' + d.Acol[2])) : '–'} | ${list(ds.map((d) => d.B))} | ${list(ds.map((d) => d.C))} | ${four ? list(ds.map((d) => d.D)) : '–'} | ${Math.max(...ds.map((d) => d.permMax))} | ${list(ds.map((d) => d.in + ' / ' + d.out))} | ${list(ds.map((d) => d.pair + ' / ' + d.triple))} |`);
  }
}

// checks every sweep must pass
const fourMore = [...load('four_points.jsonl'), ...load('four_points_more.jsonl'), ...load('ttuu.jsonl')];
const wide = [...load('wide_3333_2223.jsonl'), ...load('wide_3333_more.jsonl'), ...load('wide_o33_oo_23mm.jsonl')];
const all = [...main, ...fourMore, ...wide, ...load('checks.jsonl')];
const bad = all.filter((r) => r.stats.unnamed || r.stats.verifyBad || r.stats.sameClassCrossings || r.stats.tri2Max);
console.log(`sweeps read: ${all.length} (${main.length} in the main census: ${main.filter((r) => r.kind === 'len').length} Lengths, ${main.filter((r) => r.kind === 'tw').length} Twists); steps in all: ${all.reduce((a, r) => a + r.nSteps + 1, 0)}`);
console.log(`sweeps with a line the engine listed that found no name, or a failed comparison with a search from nothing, or two lines of one class crossing, or a triangle among the lines of the two shortest: ${bad.length}`);
console.log(`comparisons with a search from nothing: ${all.reduce((a, r) => a + r.stats.verify, 0)}; grazes (a triangle shrinking to a point and coming back the same way round): ${all.reduce((a, r) => a + r.graze.length, 0)}`);
console.log(`events of the fixed three / the three shortest / one of each of three colours, over all sweeps read: ${all.reduce((a, r) => a + digest(r).B, 0)} / ${all.reduce((a, r) => a + digest(r).C, 0)} / ${all.reduce((a, r) => a + (digest(r).D || 0), 0)}`);

table(main, 'The census: 3200 steps a Length (0.6 to 7), 2000 steps a Twist (-0.5 to 0.5); lines within 2.5 of the middle', 'A triple point is counted once for each orbit of triangles (the copies of one triangle all over the picture turn inside out at the same value of the slider). A list has one number for each slider of that kind, in the order of the cuts.');
table(fourMore, 'More spheres with four points: 1600 steps a Length, 1000 a Twist', 'On 479i the colours could not be read (a cusp is no point of the picture), so its columns of colours say nothing.');
table(wide, 'A wider window: classes up to 3 times the shortest (3333, 2223), 2.6 times (o33, oo, 23**), against the page\'s 1.9; 1600 steps a Length, 1000 a Twist');

// spheres with four points, all files: what the three shortest did, and the colours of the triple points
console.log('\n### Spheres with four points, every sweep of the page\'s window\n');
console.log('| surface | states | sweeps | steps | triple points among all in sight (orbits) | of them with two classes of one colour | with three colours | the fixed three | the three shortest | one of each colour |\n|---|---|---|---|---|---|---|---|---|---|');
{
  const rows4 = [...main, ...fourMore].filter((r) => r.sig.replace(/[^0-9i]/g, '').length === 4 && !/[o*x]/.test(r.sig) && (r.CUT || 1.9) === 1.9);
  let tot = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const sig of [...new Set(rows4.map((r) => r.sig))]) {
    const rs = rows4.filter((r) => r.sig === sig), ds = rs.map(digest), sum = (f) => ds.reduce((a, d) => a + f(d), 0);
    const v = [new Set(rs.map((r) => r.seed)).size, rs.length, rs.reduce((a, r) => a + r.nSteps + 1, 0), sum((d) => d.A), sum((d) => d.Acol[1]), sum((d) => d.Acol[2]), sum((d) => d.B), sum((d) => d.C), sum((d) => d.D || 0)];
    console.log(`| ${sig} | ${v[0]} | ${v[1]} | ${v[2]} | ${v[3]} | ${/i/.test(sig) ? '–' : v[4]} | ${/i/.test(sig) ? '–' : v[5]} | ${v[6]} | ${v[7]} | ${/i/.test(sig) ? '–' : v[8]} |`);
    tot = tot.map((x, j) => x + v[j + 1]);
  }
  console.log(`| all | | ${tot[0]} | ${tot[1]} | ${tot[2]} | | | ${tot[5]} | ${tot[6]} | ${tot[7]} |`);
}

// where along the slider
console.log('\n### Where along the slider (main census)\n');
for (const sig of ['2345', '3333', '2223']) for (const r of main.filter((q) => q.sig === sig)) {
  const d = digest(r);
  console.log(`- ${sig}, ${r.seed ? 'shaken ' + r.seed : 'opening'} (from ${r.kind === 'len' ? 'Length' : 'Twist'} ${f3(r.was)}), ${r.kind === 'len' ? 'Length' : 'Twist'}: triple points at ${d.oA.length ? list(d.oA.map((o) => f3(o.x) + ' (' + o.cls.map((id) => r.types[id]).join(' · ') + ')')) : 'none'}; into sight at ${list(r.sight.filter((e) => e.dir > 0).map((e) => f3(e.x))) || 'none'}; out of sight at ${list(r.sight.filter((e) => e.dir < 0).map((e) => f3(e.x))) || 'none'}; the two shortest change at ${list(r.pair.map((e) => f3(e.x))) || 'none'}; the three shortest change at ${list(r.triple.map((e) => f3(e.x))) || 'none'}`);
}
console.log('\nEvery sweep of the main census by tenths of the slider\'s range (a Length: 0.6 to 7, a tenth is 0.64; a Twist: -0.5 to 0.5, a tenth is 0.1): triple points among all in sight (orbits), classes coming into sight (+) and leaving (-), and where the two shortest and the three shortest change:\n');
console.log('| surface | state | slider | triple points, tenths 1 to 10 | + | - | the two shortest change at | the three shortest change at |\n|---|---|---|---|---|---|---|---|');
for (const sig of order) for (const r of main.filter((q) => q.sig === sig)) {
  const d = digest(r), bins = new Array(10).fill(0);
  for (const o of d.oA) bins[Math.min(9, Math.floor((10 * (o.x - r.lo)) / (r.hi - r.lo)))]++;
  const tenth = (e) => Math.min(10, 1 + Math.floor((10 * (e.x - r.lo)) / (r.hi - r.lo)));
  const cnt = (dir) => { const b = new Array(10).fill(0); for (const e of r.sight) if (e.dir === dir) b[tenth(e) - 1]++; return b.join(' '); };
  console.log(`| ${sig} | ${r.seed ? 'shaken ' + r.seed : 'opening'} | ${r.kind === 'len' ? 'Length' : 'Twist'} ${r.cut} | ${d.A ? bins.join(' ') : 'none'} | ${cnt(1)} | ${cnt(-1)} | ${list(r.pair.map((e) => f3(e.x))) || 'never'} | ${list(r.triple.map((e) => f3(e.x))) || 'never'} |`);
}
// zero triangles met exactly at a step (a triangle that is a point at one step only): how the events at symmetric states were caught
const zr = main.reduce((a, r) => a + r.tri.filter((e) => e.A && e.zrun > 0).length, 0);
console.log(`\ntriple points of the main census that fell exactly on a step (the determinant was 0 there): ${zr} copies`);
// resolution and radius
console.log('\n### Finer steps, a wider picture\n');
console.log('| sweep | steps | radius | triple points among all in sight (orbits; moments) | in / out | pair / three shortest change |\n|---|---|---|---|---|---|');
const pick = (rows, sig, seed, cut, kind) => rows.filter((r) => r.sig === sig && r.seed === seed && r.cut === cut && r.kind === kind);
for (const [sig, seed, cut, kind] of [['2345', 0, 1, 'len'], ['2345', 0, 1, 'tw'], ['2345', 1, 1, 'len'], ['234567', 0, 2, 'tw'], ['234567', 1, 1, 'len']]) {
  for (const r of [...pick(main, sig, seed, cut, kind), ...pick(load('checks.jsonl'), sig, seed, cut, kind)].sort((a, b) => a.R - b.R || a.nSteps - b.nSteps)) { const d = digest(r); console.log(`| ${sig} ${seed ? 'shaken ' + seed : 'opening'} ${kind === 'len' ? 'Length' : 'Twist'} ${cut} | ${r.nSteps} | ${r.R} | ${d.A}; ${d.Amoments} | ${d.in} / ${d.out} | ${d.pair} / ${d.triple} |`); }
}
