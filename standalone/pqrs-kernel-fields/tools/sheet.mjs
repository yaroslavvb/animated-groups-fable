#!/usr/bin/env node
// sheet.mjs — a contact sheet: N pictures -> one PNG grid with a caption under each.
//
//   node tools/sheet.mjs out.png a.png b.png ... [--cols 6] [--cell 320] [--captions 'one|two|three'] [--captions-file f.txt]
//                        [--title 'text'] [--pad 10] [--font 13] [--bg '#ffffff'] [--mark 3,17]
//   --cell      width of a cell in pixels; each picture is scaled to fit it (aspect kept; the cell's height is that of
//               the tallest scaled picture)
//   --captions  one per picture, separated by | (or one per line in --captions-file); default: the file names
//   --mark      indices (from 0) of cells to frame in vermillion (e.g. the frames after a jump)
//
//   import { sheet } from './sheet.mjs';   await sheet({ out, files, captions, cols, cell, title, mark })
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const NM = process.env.CODEX_NODE_MODULES || '/Users/yaroslavvb/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/';
const sharp = require(NM + 'sharp');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function sheet({ out, files, captions = null, cols = null, cell = 320, title = '', pad = 10, font = 13, bg = '#ffffff', mark = [] }) {
  const n = files.length;
  if (!n) throw new Error('no pictures');
  cols = cols || Math.min(n, Math.ceil(Math.sqrt(n * 1.5)));
  const rows = Math.ceil(n / cols);
  const caps = files.map((f, i) => (captions && captions[i] !== undefined ? captions[i] : path.basename(f).replace(/\.png$/, '')));
  const tiles = [];
  for (const f of files) {
    const { data, info } = await sharp(f).resize({ width: cell, height: cell * 4, fit: 'inside', withoutEnlargement: false }).flatten({ background: bg }).png().toBuffer({ resolveWithObject: true });
    tiles.push({ data, w: info.width, h: info.height });
  }
  const th = Math.max(...tiles.map((t) => t.h)), capH = Math.round(font * 1.9), titleH = title ? Math.round(font * 2.6) : 0;
  const W = pad + cols * (cell + pad), H = titleH + pad + rows * (th + capH + pad);
  const comps = [];
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="Helvetica, Arial, sans-serif">`;
  if (title) svg += `<text x="${pad}" y="${Math.round(font * 1.7)}" font-size="${Math.round(font * 1.25)}" font-weight="600" fill="#1a1a1f">${esc(title)}</text>`;
  tiles.forEach((t, i) => {
    const cx = pad + (i % cols) * (cell + pad), cy = titleH + pad + Math.floor(i / cols) * (th + capH + pad);
    comps.push({ input: t.data, left: cx + Math.floor((cell - t.w) / 2), top: cy + (th - t.h) });
    svg += `<text x="${cx + 2}" y="${cy + th + Math.round(font * 1.35)}" font-size="${font}" fill="#333">${esc(caps[i])}</text>`;
    if (mark.includes(i)) svg += `<rect x="${cx - 3}" y="${cy - 3}" width="${cell + 6}" height="${th + 6}" fill="none" stroke="#D55E00" stroke-width="3"/>`;
  });
  svg += '</svg>';
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  await sharp({ create: { width: W, height: H, channels: 3, background: bg } }).composite([...comps, { input: Buffer.from(svg), left: 0, top: 0 }]).png().toFile(out);
  return { out: path.resolve(out), width: W, height: H, cols, rows };
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (isMain) {
  const argv = process.argv.slice(2);
  const opt = {}, pos = [];
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a.startsWith('--')) opt[a.slice(2)] = argv[++i]; else pos.push(a); }
  const [out, ...files] = pos;
  if (!out || !files.length) { console.error("usage: node tools/sheet.mjs out.png a.png b.png ... [--cols 6] [--cell 320] [--captions 'a|b'] [--title text] [--mark 3,17]"); process.exit(2); }
  const captions = opt['captions-file'] ? fs.readFileSync(opt['captions-file'], 'utf8').split('\n') : opt.captions ? opt.captions.split('|') : null;
  const r = await sheet({ out, files, captions, cols: opt.cols ? Number(opt.cols) : null, cell: Number(opt.cell || 320), title: opt.title || '',
    pad: Number(opt.pad || 10), font: Number(opt.font || 13), bg: opt.bg || '#ffffff', mark: opt.mark ? opt.mark.split(',').map(Number) : [] });
  console.log(`WROTE ${r.out}  ${r.width}x${r.height}, ${r.cols} x ${r.rows} cells`);
}
