// zoom-grab.mjs — integrator: the probe's two pictures round the 11 changed pixels, magnified 12 times, side by side,
// with the difference (S/build/integrate/probe-chain/zoom.png).
import fs from 'node:fs';
import { decodePng, encodePng, crop } from '../../tools/gate-measures.mjs';
const D = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/integrate/probe-chain/';
const a = decodePng(fs.readFileSync(D + '3333-before-grab.png')), b = decodePng(fs.readFileSync(D + '3333-after-grab.png'));
const X = 240, Y = 390, W = 60, H = 40, K = 12;
const ca = crop(a, X, Y, W, H), cb = crop(b, X, Y, W, H);
const out = { width: (3 * W + 2) * K, height: H * K, data: new Uint8Array((3 * W + 2) * K * H * K * 3) };
const put = (img, ox, f) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = 3 * (y * W + x), px = f(img, s); for (let dy = 0; dy < K; dy++) for (let dx = 0; dx < K; dx++) { const o = 3 * ((y * K + dy) * out.width + (ox + x) * K + dx); out.data[o] = px[0]; out.data[o + 1] = px[1]; out.data[o + 2] = px[2]; } } };
put(ca, 0, (im, s) => [im.data[s], im.data[s + 1], im.data[s + 2]]);
put(cb, W + 1, (im, s) => [im.data[s], im.data[s + 1], im.data[s + 2]]);
put(ca, 2 * W + 2, (im, s) => { const d = Math.max(...[0, 1, 2].map((c) => Math.abs(ca.data[s + c] - cb.data[s + c]))); return d > 1 ? [255, 0, 0] : [255, 255, 255]; });
fs.writeFileSync(D + 'zoom.png', encodePng(out));
let list = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = 3 * (y * W + x); const d = Math.max(...[0, 1, 2].map((c) => Math.abs(ca.data[s + c] - cb.data[s + c]))); if (d > 1) list.push(`(${X + x},${Y + y}) ${[ca.data[s], ca.data[s + 1], ca.data[s + 2]].join('/')} -> ${[cb.data[s], cb.data[s + 1], cb.data[s + 2]].join('/')}`); }
console.log(list.join('\n'));
