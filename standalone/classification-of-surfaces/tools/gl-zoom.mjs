// gl-zoom.mjs — crops of screenshots, magnified pixel for pixel (nearest neighbour) and set side by side with a label
// over each, into one PNG: to see a comma's edge pixel by pixel, before and after.
//   node tools/gl-zoom.mjs --out OUT.png --zoom 4 --crop 'FILE,x,y,w,h,label' [--crop ...] [--cols 2]
//   x, y, w, h are in the screenshot's own pixels. WHERE=mini: the mini's Chrome does the drawing (nothing is measured).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), crops = [];
let out = 'zoom.png', zoom = 4, cols = 0;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') out = args[++i];
  else if (args[i] === '--zoom') zoom = +args[++i];
  else if (args[i] === '--cols') cols = +args[++i];
  else if (args[i] === '--crop') {
    const p = args[++i].split(',');
    crops.push({ b64: fs.readFileSync(p[0]).toString('base64'), x: +p[1], y: +p[2], w: +p[3], h: +p[4], label: p.slice(5).join(',') || path.basename(p[0]) });
  }
}
if (!crops.length) { console.error('no --crop'); process.exit(2); }
// served: this project's folder (the mini's browser checks that it serves package.json); the images go in by value
const B = await openBrowser({ root: path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), where: process.env.WHERE || 'local', quiet: true });
try {
  const page = await (await B.browser.newContext()).newPage();
  await page.goto('about:blank');
  const url = await page.evaluate(async ({ crops, zoom, cols }) => {
    const n = crops.length, nc = cols || n, nr = Math.ceil(n / nc), pad = 8, lab = 22;
    const cw = Math.max(...crops.map((c) => c.w)) * zoom, ch = Math.max(...crops.map((c) => c.h)) * zoom;
    const C = document.createElement('canvas');
    C.width = nc * cw + (nc + 1) * pad; C.height = nr * (ch + lab) + (nr + 1) * pad;
    const X = C.getContext('2d');
    X.fillStyle = '#fff'; X.fillRect(0, 0, C.width, C.height);
    for (let k = 0; k < n; k++) {
      const c = crops[k], img = new Image();
      img.src = 'data:image/png;base64,' + c.b64; await img.decode();
      const col = k % nc, row = Math.floor(k / nc), ox = pad + col * (cw + pad), oy = pad + row * (ch + lab + pad);
      X.imageSmoothingEnabled = false;
      X.drawImage(img, c.x, c.y, c.w, c.h, ox, oy + lab, c.w * zoom, c.h * zoom);
      X.fillStyle = '#111'; X.font = '15px sans-serif'; X.fillText(c.label, ox, oy + 16);
    }
    return C.toDataURL('image/png');
  }, { crops, zoom, cols });
  fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  console.log('wrote', out);
} finally { await B.close(); }
