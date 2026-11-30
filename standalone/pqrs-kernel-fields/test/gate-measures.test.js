// gate-measures.test.js — the gate's own measures (tools/gate-measures.mjs), on synthetic pictures: each rule must
// say "jump" for a discontinuity and must not for a continuous change, including the fast continuous change of the
// solid leaving a flat state (the square root), which jumpscan's rule alone flags.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import * as M from '../tools/gate-measures.mjs';

/** A picture from a function (x, y) -> [r, g, b] in 0..255. */
function picture(w, h, f) {
  const data = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x, y); data.set(c.map((v) => Math.max(0, Math.min(255, Math.round(v)))), 3 * (y * w + x)); }
  return { width: w, height: h, data };
}
/** A smooth field whose phase moves with t, plus a soft-edged disc whose radius is r(t): what a pane does when a slider moves. */
const scene = (t, radius = 20 + 30 * t, shift = 0) => picture(96, 96, (x, y) => {
  const field = 128 + 90 * Math.sin(0.11 * (x + shift) + 0.07 * y + 2 * Math.PI * t);
  const d = Math.hypot(x - 48, y - 48) - radius, cover = Math.max(0, Math.min(1, 0.5 - d / 1.5));
  return [field * (1 - cover) + 30 * cover, field * (1 - cover) + 120 * cover, 200 - 0.4 * field];
});

test('a PNG written by encodePng reads back the same, and RGBA is laid on white', () => {
  const img = scene(0.3);
  const back = M.decodePng(M.encodePng(img));
  assert.equal(back.width, 96); assert.equal(back.height, 96);
  assert.deepEqual(Buffer.from(back.data), Buffer.from(img.data));
  // a 2 x 1 RGBA PNG: one opaque red pixel, one half-transparent black pixel -> grey 128 on white
  const raw = Buffer.from([0, 255, 0, 0, 255, 0, 0, 0, 128]);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 6;
  const chunk = (name, body) => { const len = Buffer.alloc(4); len.writeUInt32BE(body.length); return Buffer.concat([len, Buffer.from(name, 'latin1'), body, Buffer.alloc(4)]); };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  const rgba = M.decodePng(png);
  assert.deepEqual([...rgba.data], [255, 0, 0, 127, 127, 127]);
});

test('dist, changedShare, maxDiff, shifted and crop measure what they say', () => {
  const a = scene(0.2), b = scene(0.2);
  assert.equal(M.dist(a, b), 0); assert.equal(M.changedShare(a, b, 0), 0); assert.equal(M.maxDiff(a, b), 0);
  const flat0 = picture(10, 10, () => [100, 100, 100]), flat1 = picture(10, 10, (x) => (x < 5 ? [100, 100, 100] : [100, 140, 100]));
  assert.equal(M.dist(flat0, flat1), 20);                       // half the pixels differ by 40
  assert.equal(M.changedShare(flat0, flat1, 24), 0.5);
  assert.equal(M.changedShare(flat0, flat1, 40), 0);
  assert.equal(M.maxDiff(flat0, flat1), 40);
  const region = M.regionOf(10, 10, 0.5);                       // a disc of radius 2.5 round the middle
  assert.ok(region.reduce((s, v) => s + v, 0) > 12 && region.reduce((s, v) => s + v, 0) < 30);
  const s1 = M.shifted(flat1, 1, 0);
  assert.equal(M.changedShare(flat1, s1, 0), 0.1);              // one column moved over
  const c = M.crop(flat1, 4, 0, 3, 2);
  assert.deepEqual([c.width, c.height, ...c.data.slice(0, 6)], [3, 2, 100, 100, 100, 100, 140, 100]);
  assert.throws(() => M.dist(flat0, c));
});

test('jumpscan\'s rule: one jump in a continuous sweep is flagged, the steps that did not move do not pull the median down', () => {
  const frames = [];
  for (let i = 0; i <= 60; i++) frames.push(scene(i / 300, 20 + 30 * (i / 60), i > 30 ? 6 : 0));
  const ds = frames.slice(1).map((f, i) => M.dist(frames[i], f));
  const r = M.jumpRule(ds);
  assert.deepEqual(r.jumps, [30], `step 30 (frame 30 to 31) holds the shift: ${ds.map((d) => d.toFixed(2)).join(' ')}`.slice(0, 400));
  // a sweep that is stopped for half its length: the zeros are left out of the median
  const stopped = ds.map((d, i) => (i > 30 ? 0 : d));
  const r2 = M.jumpRule(stopped);
  assert.ok(r2.median > 0.5 * r.median, `median ${r2.median} against ${r.median}`);
  assert.equal(r2.moved, 31);
});

test('the spike rule and the local rule: a lone jump among slow frames is caught, a steep stretch is not', () => {
  // a Play through a flat state of the solid (pillows: 3.13 against a run's median of 0.81): 3.3 for 10 frames, then
  // easing to 0.75; and then one jump of +4 at frame 70
  const ds = [];
  for (let f = 0; f < 120; f++) ds.push(f < 10 ? 3.3 : 0.75 + 2.5 * Math.exp(-(f - 10) / 8));
  const rule = M.jumpRule(ds), spikes = M.spikeRule(ds), local = M.localRule(ds);
  assert.ok(rule.jumps.length > 0, 'the run\'s median rule flags the steep stretch (that is why the local rule is there)');
  assert.deepEqual(spikes, []); assert.deepEqual(local.jumps, []);
  const withJump = ds.slice(); withJump[70] += 4;
  assert.deepEqual(M.spikeRule(withJump), [70]);
  assert.deepEqual(M.localRule(withJump).jumps, [70]);
});

test('the levels: a discontinuity keeps its size, the square root and a smooth change shrink', () => {
  // the measured pillows numbers (S/build/gate/NOTES.md): the solid out of Twist 0, the comma print, the lines' redraw
  assert.equal(M.levelsVerdict([2.49, 1.21, 0.54]).verdict, 'steep');
  assert.equal(M.levelsVerdict([0.50, 0.13, 0.04]).verdict, 'steep');
  assert.equal(M.levelsVerdict([13.91, 13.69, 13.64]).verdict, 'jump');
  // synthetic: refine [0, h] five-fold four times on edges that move like the solid (sqrt), with a jump, or smoothly
  const edgeAt = (pos) => picture(400, 6, (x) => { const c = Math.max(0, Math.min(1, x + 0.5 - pos)); return [255 * c, 255 * c, 255 * c]; });
  const levels = (posOf, a, b, n = 4) => {
    const tops = [];
    let lo = a, hi = b;
    for (let level = 0; level < n; level++) {
      const parts = [];
      let prev = edgeAt(posOf(lo));
      for (let s = 1; s <= 5; s++) { const t = lo + ((hi - lo) * s) / 5, cur = edgeAt(posOf(t)); parts.push(M.dist(prev, cur)); prev = cur; }
      const k = parts.indexOf(Math.max(...parts)); tops.push(parts[k]);
      const w = (hi - lo) / 5; lo += w * k; hi = lo + w;
    }
    return M.levelsVerdict(tops);
  };
  // an edge that moves like the solid's thickness, scaled so that its levels read as the measured cusp of pillows'
  // Surface pane at Twist 0 (2.48, 1.11, 0.50, 0.22 against 2.49, 1.21, 0.54); then the same with a jump of 1 px
  const sqrtEdge = (t) => 20 + 123 * Math.sqrt(Math.max(0, t));
  const sqrtJump = (t) => sqrtEdge(t) + (t > 0 ? 1 : 0);
  const smoothJump = (t) => 20 + 900 * t + (t > 0 ? 25 : 0);              // a jump of 25 px at 0, plus a slow motion
  assert.equal(levels(sqrtEdge, 0, 0.005).verdict, 'steep');
  assert.equal(levels((t) => 20 + 30000 * t, 0, 0.005).verdict, 'steep');
  assert.equal(levels(smoothJump, 0, 0.005).verdict, 'jump');
  assert.equal(levels(sqrtJump, 0, 0.005).verdict, 'jump');
  // the one-level share (refineVerdict) cannot tell a jump with a large continuous part from the square root
  assert.equal(M.refineVerdict(6.68, [4.30, 2.20, 1.78, 1.55, 1.41]).verdict, 'steep');
  assert.equal(M.refineVerdict(14.0, [9.98, 2.32, 2.27, 2.27, 2.28]).verdict, 'steep');
});

test('the colour series: a hue jump stands out, a pattern that moves does not', () => {
  const cols = [];
  for (let i = 0; i <= 40; i++) cols.push(M.meanColour(scene(i / 200, 20 + 10 * (i / 40), 0)));
  const steps = M.colourSteps(cols);
  assert.deepEqual(M.jumpRule(steps, { add: 0.2 }).jumps, []);
  const hue = cols.map((c, i) => (i > 20 ? [c[0] + 6, c[1] - 4, c[2]] : c));
  assert.deepEqual(M.jumpRule(M.colourSteps(hue), { add: 0.2 }).jumps, [20]);
});

test('a played Twist: rises, wraps, falls', () => {
  const up = []; for (let f = 0; f < 100; f++) up.push(((0.4 + 0.01 * f + 0.5) % 1) - 0.5);
  const s = M.twistSeries(up);
  assert.equal(s.wraps, 1); assert.equal(s.falls, 0); assert.equal(s.rises, 99); assert.ok(Math.abs(s.turns - 0.99) < 1e-9);
  const back = up.slice(0, 50).concat(up.slice(0, 50).reverse());
  const b = M.twistSeries(back);
  assert.ok(b.falls >= 40, `falls ${b.falls}`);
});

test('lineWidth: thin lines read about their width, a filled patch does not', () => {
  const W = 80, H = 80, mask = new Uint8Array(W * H);
  for (let x = 5; x < 75; x++) { mask[20 * W + x] = 1; mask[21 * W + x] = 1; }                 // a 2-px horizontal line
  for (let i = 5; i < 70; i++) { mask[(i + 5) * W + i] = 1; mask[(i + 5) * W + i + 1] = 1; }   // a 2-px diagonal
  const lw = M.lineWidth(mask, W, H);
  assert.ok(lw.width >= 1 && lw.width <= 3, `width ${lw.width}`);
  const fill = new Uint8Array(W * H); for (let y = 30; y < 60; y++) for (let x = 30; x < 60; x++) fill[y * W + x] = 1;
  assert.ok(M.lineWidth(fill, W, H).width >= 20);
  assert.ok(Math.abs(M.nearest(mask, W, H, 40.5, 30.5) - 9) < 1.01);
});
