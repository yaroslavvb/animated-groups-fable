#!/usr/bin/env node
// pixdiff.mjs — how different two pictures are; or a film: every frame against the next.
//
//   node tools/pixdiff.mjs a.png b.png [--threshold 8] [--out diff.png] [--box x0,y0,x1,y1] [--disc 0.85] [--raw] [--json]
//   node tools/pixdiff.mjs --series f00.png f01.png f02.png ... [--threshold 8] [--disc 0.85] [--tsv out.tsv] [--json out.json]
//
// Per pixel, d = the largest channel difference (0..255) of R, G, B after both pictures are laid on white
// (--raw: R, G, B and alpha as stored). Printed:
//   max      the largest d                       mean     the mean of d over all pixels compared
//   changed  the share of pixels with d > threshold (default 8)      any   the share with d > 0
// --box    compare that rectangle only (device pixels)
// --disc f compare only pixels within f x (half the smaller side) of the middle (leaves a Poincare disc's rim out)
// --out    a difference picture: picture a, greyed and lightened, with every pixel beyond the threshold in
//          vermillion, the stronger the larger d
// --series prints one line per consecutive pair and, at the end, the medians and the pairs that stand out
//          (mean > 1.5 x the median mean + 1): a JUMP in a film of a continuous motion is a pair that stands out.
//          The finer the film's steps, the lower the median and the clearer a jump: in a film with steps so
//          coarse that a third of the pixels change anyway, a jump is only about twice an ordinary step.
// Exit code: 0; 2 if the two sizes differ or a file is missing. (A gate decides for itself what is too much.)
//
//   import { readRGBA, diffStats } from './pixdiff.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const NM = process.env.CODEX_NODE_MODULES || '/Users/yaroslavvb/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/';
export const sharp = require(NM + 'sharp');

/** A picture file -> { width, height, data: RGBA bytes } */
export async function readRGBA(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}

/** The measures of the head of this file, for two { width, height, data } of equal size. With `map`: a Uint8Array of d. */
export function diffStats(A, B, { threshold = 8, box = null, disc = null, raw = false, map = false } = {}) {
  if (A.width !== B.width || A.height !== B.height) throw new Error(`sizes differ: ${A.width}x${A.height} vs ${B.width}x${B.height}`);
  const W = A.width, H = A.height, a = A.data, b = B.data;
  const [x0, y0, x1, y1] = box || [0, 0, W, H];
  const cx = W / 2, cy = H / 2, R2 = disc ? (disc * Math.min(W, H) / 2) ** 2 : Infinity;
  const dmap = map ? new Uint8Array(W * H) : null;
  let n = 0, any = 0, over = 0, max = 0, sum = 0, sum2 = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (disc && (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > R2) continue;
    const i = 4 * (y * W + x);
    let d = 0;
    if (raw) { for (let c = 0; c < 4; c++) { const e = Math.abs(a[i + c] - b[i + c]); if (e > d) d = e; } }
    else {
      const fa = a[i + 3] / 255, fb = b[i + 3] / 255;
      for (let c = 0; c < 3; c++) { const e = Math.abs((a[i + c] * fa + 255 * (1 - fa)) - (b[i + c] * fb + 255 * (1 - fb))); if (e > d) d = e; }
      d = Math.round(d);
    }
    n++; sum += d; sum2 += d * d;
    if (d) any++;
    if (d > threshold) over++;
    if (d > max) max = d;
    if (dmap) dmap[y * W + x] = d;
  }
  return { width: W, height: H, compared: n, max, mean: n ? sum / n : 0, rms: n ? Math.sqrt(sum2 / n) : 0,
    changed: n ? over / n : 0, any: n ? any / n : 0, threshold, map: dmap };
}

async function writeDiffPicture(file, A, st) {
  const W = A.width, H = A.height, out = Buffer.alloc(W * H * 4);
  for (let p = 0; p < W * H; p++) {
    const i = 4 * p, f = A.data[i + 3] / 255;
    const g = 0.299 * A.data[i] + 0.587 * A.data[i + 1] + 0.114 * A.data[i + 2];
    const base = 255 - 0.35 * (255 - (g * f + 255 * (1 - f)));
    const d = st.map[p];
    if (d > st.threshold) { const t = 0.45 + 0.55 * Math.min(1, d / 128); out[i] = base + (213 - base) * t; out[i + 1] = base + (94 - base) * t; out[i + 2] = base + (0 - base) * t; }
    else { out[i] = out[i + 1] = out[i + 2] = base; }
    out[i + 3] = 255;
  }
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  await sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toFile(file);
}

const pct = (x) => (100 * x).toFixed(3) + ' %';
export const line = (name, st) => `${name}: max ${st.max}, mean ${st.mean.toFixed(3)}, changed (> ${st.threshold}) ${pct(st.changed)}, any ${pct(st.any)}  [${st.compared} px]`;

/** Every frame against the next: [{ a, b, max, mean, changed, any }], and which pairs stand out. */
export async function seriesStats(files, opts = {}) {
  const rows = [];
  let prev = await readRGBA(files[0]);
  for (let i = 1; i < files.length; i++) {
    const cur = await readRGBA(files[i]);
    const st = diffStats(prev, cur, opts);
    rows.push({ i: i - 1, a: path.basename(files[i - 1]), b: path.basename(files[i]), max: st.max, mean: +st.mean.toFixed(4), rms: +st.rms.toFixed(4), changed: +st.changed.toFixed(6), any: +st.any.toFixed(6) });
    prev = cur;
  }
  const sorted = rows.map((r) => r.changed).sort((x, y) => x - y);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  const meds = rows.map((r) => r.mean).sort((x, y) => x - y);
  const medianMean = meds.length ? meds[Math.floor(meds.length / 2)] : 0;
  for (const r of rows) r.standsOut = r.mean > 1.5 * medianMean + 1;
  return { rows, median, medianMean, threshold: opts.threshold ?? 8 };
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (isMain) {
  const argv = process.argv.slice(2);
  const VAL = new Set(['--threshold', '--out', '--box', '--disc', '--tsv']);
  const opt = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (VAL.has(a)) opt[a.slice(2)] = argv[++i];
    else if (a === '--json' && opt.series && argv[i + 1] && !argv[i + 1].startsWith('--') && /\.json$/.test(argv[i + 1])) opt.json = argv[++i];
    else if (a.startsWith('--')) opt[a.slice(2)] = true;
    else pos.push(a);
  }
  const o = { threshold: Number(opt.threshold ?? 8), box: opt.box ? opt.box.split(',').map(Number) : null, disc: opt.disc ? Number(opt.disc) : null, raw: !!opt.raw };
  for (const f of pos) if (!fs.existsSync(f)) { console.error('no such file: ' + f); process.exit(2); }
  try {
    if (opt.series) {
      if (pos.length < 2) { console.error('--series needs at least two pictures'); process.exit(2); }
      const R = await seriesStats(pos, o);
      console.log('pair\tmax\tmean\tchanged%\tany%\tfrom -> to');
      for (const r of R.rows) console.log(`${String(r.i).padStart(2, '0')}\t${r.max}\t${r.mean.toFixed(3)}\t${(100 * r.changed).toFixed(3)}\t${(100 * r.any).toFixed(2)}\t${r.a} -> ${r.b}${r.standsOut ? '\t<-- stands out' : ''}`);
      const out = R.rows.filter((r) => r.standsOut);
      console.log(`median changed ${pct(R.median)} (threshold ${o.threshold}), median mean ${R.medianMean.toFixed(3)}; ${out.length} pair(s) stand out${out.length ? ': ' + out.map((r) => `${r.i} (${pct(r.changed)})`).join(', ') : ''}`);
      if (opt.tsv) fs.writeFileSync(opt.tsv, 'pair\tfrom\tto\tmax\tmean\trms\tchanged\tany\tstandsOut\n' + R.rows.map((r) => [r.i, r.a, r.b, r.max, r.mean, r.rms, r.changed, r.any, r.standsOut ? 1 : 0].join('\t')).join('\n') + '\n');
      if (typeof opt.json === 'string') fs.writeFileSync(opt.json, JSON.stringify(R, null, 1));
    } else {
      if (pos.length !== 2) { console.error('usage: node tools/pixdiff.mjs a.png b.png [--threshold 8] [--out diff.png] [--box x0,y0,x1,y1] [--disc 0.85] [--raw] [--json]'); process.exit(2); }
      const A = await readRGBA(pos[0]), B = await readRGBA(pos[1]);
      const st = diffStats(A, B, { ...o, map: !!opt.out });
      if (opt.out) await writeDiffPicture(opt.out, A, st);
      const { map, ...plain } = st;
      console.log(opt.json ? JSON.stringify(plain) : line(`${path.basename(pos[0])} vs ${path.basename(pos[1])}`, st) + (opt.out ? `\nWROTE ${path.resolve(opt.out)}` : ''));
    }
  } catch (e) { console.error(String(e.message || e)); process.exit(2); }
}
