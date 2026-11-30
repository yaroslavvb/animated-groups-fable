// gate-measures.mjs — the pixel and number measures of the browser gate (tools/check.mjs) and of the films
// (tools/film.mjs). Pure: no browser, no DOM, no npm package (PNG through node's zlib), so that every measure has a
// node test (test/gate-measures.test.js) and gives the same number on any machine.
//
// Pictures are { width, height, data: Uint8Array RGB } (decodePng drops alpha after laying the picture on white).
//
//   decodePng(buf)                 a PNG (8 bits a channel; grey, RGB, grey+alpha or RGBA; not interlaced) -> picture
//   encodePng(img)                 a picture -> PNG bytes (RGB, filter 0): for difference pictures and crops
//   crop(img, x, y, w, h)          a rectangle of a picture (clipped to it)
//   shifted(img, dx, dy)           the picture moved by (dx, dy) pixels, the edge repeated (the gauge of a still check)
//   regionOf(w, h, disc)           which pixels are compared: all, or a disc of `disc` x half the smaller side
//   dist(a, b, region)             THE STEP MEASURE: the mean over the region of the largest channel difference
//                                  (0..255). Roughly proportional to a small smooth change (an edge that moves by
//                                  s pixels adds about s x its contrast x its length), for a field and a print alike.
//   changedShare(a, b, tol, reg)   the share of the region's pixels whose largest channel difference is > tol
//   maxDiff(a, b, region)          the largest channel difference
//   drawn(img)                     { share: pixels away from the most frequent colour, colours: bins of 16 levels }
//   isDrawn(m)                     share >= 2 % and at least 12 colour bins: a pane that shows a picture
//   jumpRule(ds, opts)             jumpscan's rule on a list of steps: JUMP if d > factor x median + add, the median
//                                  over the steps that moved (d > still); returns { median, limit, max, jumps, moved }
//   localRule(ds, opts)            the median rule with the median of the 2 x 15 steps round each step (Play)
//   spikeRule(ds, opts)            a step that stands out from BOTH its neighbours: d > k x the larger neighbour + add
//                                  (k 2.5): a jump among slow steps that the sweep's median hides (eased Play, a fine window)
//   levelsVerdict(tops)            a step refined five-fold level after level (tops = the largest part at each level):
//                                  'jump' if the last level's top is >= 0.6 of the one before (and >= 0.2 of 255): it
//                                  does not shrink; else 'steep' (even the square root's start shrinks by 2.24 a level)
//   refineVerdict(whole, parts)    one level only: the largest part's share of the parts' sum (kept for the films)
//   twistSeries(tws)               a played Twist read frame by frame: { rises, falls, wraps, stills, turns, worstFall }
//                                  (a step below -1/2 is a wrap: the Twist came in at -1/2 past +1/2)
//   lineWidth(mask, w, h)          the median, over the marked pixels, of the shorter of the horizontal and vertical
//                                  runs through them: about the width of thin lines, in pixels
//   nearest(mask, w, h, x, y)      the distance from (x, y) to the nearest marked pixel (Infinity if none)
//   median(xs), quantile(xs, q)
import zlib from 'node:zlib';

export function median(xs) { return quantile(xs, 0.5); }
export function quantile(xs, q) {
  const s = Array.from(xs).filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return 0;
  const k = Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)));
  return s[k];
}

// ---- PNG ---------------------------------------------------------------------------------------------------------
export function decodePng(buf) {
  if (!buf || buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let p = 8, width = 0, height = 0, depth = 0, type = 0, interlace = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), name = buf.toString('latin1', p + 4, p + 8), body = buf.subarray(p + 8, p + 8 + len);
    if (name === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; type = body[9]; interlace = body[12]; }
    else if (name === 'IDAT') idat.push(body);
    else if (name === 'IEND') break;
    p += 12 + len;
  }
  const bppOf = { 0: 1, 2: 3, 4: 2, 6: 4 };
  if (depth !== 8 || !(type in bppOf) || interlace) throw new Error(`a PNG this reader does not take (depth ${depth}, colour type ${type}, interlace ${interlace})`);
  const bpp = bppOf[type], stride = width * bpp, raw = zlib.inflateSync(Buffer.concat(idat));
  const data = new Uint8Array(width * height * 3);
  let prev = new Uint8Array(stride), cur = new Uint8Array(stride), q = 0;
  for (let y = 0; y < height; y++) {
    const f = raw[q++];
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = raw[q++];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[x] = v & 255;
    }
    for (let x = 0, o = 3 * y * width; x < width; x++, o += 3) {
      const i = x * bpp;
      let r, g, b2, al = 255;
      if (type === 0) { r = g = b2 = cur[i]; }
      else if (type === 4) { r = g = b2 = cur[i]; al = cur[i + 1]; }
      else { r = cur[i]; g = cur[i + 1]; b2 = cur[i + 2]; if (type === 6) al = cur[i + 3]; }
      if (al !== 255) { const f2 = al / 255; r = Math.round(r * f2 + 255 * (1 - f2)); g = Math.round(g * f2 + 255 * (1 - f2)); b2 = Math.round(b2 * f2 + 255 * (1 - f2)); }
      data[o] = r; data[o + 1] = g; data[o + 2] = b2;
    }
    const t = prev; prev = cur; cur = t;
  }
  return { width, height, data };
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(name, body) {
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
  const nb = Buffer.concat([Buffer.from(name, 'latin1'), body]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(nb));
  return Buffer.concat([len, nb, crc]);
}
export function encodePng(img) {
  const { width: W, height: H, data } = img, raw = Buffer.alloc((3 * W + 1) * H);
  for (let y = 0; y < H; y++) { raw[y * (3 * W + 1)] = 0; Buffer.from(data.buffer, data.byteOffset + 3 * W * y, 3 * W).copy(raw, y * (3 * W + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---- pictures ----------------------------------------------------------------------------------------------------
export function crop(img, x, y, w, h) {
  x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
  w = Math.max(0, Math.min(img.width - x, Math.round(w))); h = Math.max(0, Math.min(img.height - y, Math.round(h)));
  const out = new Uint8Array(w * h * 3);
  for (let r = 0; r < h; r++) out.set(img.data.subarray(3 * ((y + r) * img.width + x), 3 * ((y + r) * img.width + x + w)), 3 * r * w);
  return { width: w, height: h, data: out };
}
export function shifted(img, dx, dy) {
  const W = img.width, H = img.height, d = img.data, out = new Uint8Array(d.length);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(H - 1, Math.max(0, y - dy));
    for (let x = 0; x < W; x++) {
      const sx = Math.min(W - 1, Math.max(0, x - dx)), o = 3 * (y * W + x), q = 3 * (sy * W + sx);
      out[o] = d[q]; out[o + 1] = d[q + 1]; out[o + 2] = d[q + 2];
    }
  }
  return { width: W, height: H, data: out };
}
/** The pixels compared: a mask (Uint8Array, 1 = compared) of a w x h picture; disc = null: all of them. */
export function regionOf(w, h, disc = null, centre = null) {
  const m = new Uint8Array(w * h);
  if (!disc) { m.fill(1); return m; }
  const cx = centre ? centre[0] : w / 2, cy = centre ? centre[1] : h / 2, r = disc * Math.min(w, h) / 2, r2 = r * r;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r2) m[y * w + x] = 1;
  return m;
}
function same(a, b) { if (a.width !== b.width || a.height !== b.height) throw new Error(`sizes differ: ${a.width}x${a.height} and ${b.width}x${b.height}`); }
export function dist(a, b, region = null) {
  same(a, b);
  const A = a.data, B = b.data, n = a.width * a.height;
  let s = 0, c = 0;
  for (let i = 0; i < n; i++) {
    if (region && !region[i]) continue;
    const o = 3 * i;
    s += Math.max(Math.abs(A[o] - B[o]), Math.abs(A[o + 1] - B[o + 1]), Math.abs(A[o + 2] - B[o + 2]));
    c++;
  }
  return c ? s / c : 0;
}
export function changedShare(a, b, tol = 24, region = null) {
  same(a, b);
  const A = a.data, B = b.data, n = a.width * a.height;
  let k = 0, c = 0;
  for (let i = 0; i < n; i++) {
    if (region && !region[i]) continue;
    const o = 3 * i;
    if (Math.abs(A[o] - B[o]) > tol || Math.abs(A[o + 1] - B[o + 1]) > tol || Math.abs(A[o + 2] - B[o + 2]) > tol) k++;
    c++;
  }
  return c ? k / c : 0;
}
export function maxDiff(a, b, region = null) {
  same(a, b);
  const A = a.data, B = b.data, n = a.width * a.height;
  let m = 0;
  for (let i = 0; i < n; i++) {
    if (region && !region[i]) continue;
    const o = 3 * i, d = Math.max(Math.abs(A[o] - B[o]), Math.abs(A[o + 1] - B[o + 1]), Math.abs(A[o + 2] - B[o + 2]));
    if (d > m) m = d;
  }
  return m;
}
/** A mask of the pixels whose largest channel difference is > tol. */
export function diffMask(a, b, tol = 24) {
  same(a, b);
  const A = a.data, B = b.data, n = a.width * a.height, m = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const o = 3 * i; if (Math.abs(A[o] - B[o]) > tol || Math.abs(A[o + 1] - B[o + 1]) > tol || Math.abs(A[o + 2] - B[o + 2]) > tol) m[i] = 1; }
  return m;
}
export function drawn(img) {
  const d = img.data, n = img.width * img.height, bins = new Map();
  for (let i = 0; i < n; i++) { const k = ((d[3 * i] >> 4) << 8) | ((d[3 * i + 1] >> 4) << 4) | (d[3 * i + 2] >> 4); bins.set(k, (bins.get(k) || 0) + 1); }
  let top = -1, topN = -1;
  for (const [k, c] of bins) if (c > topN) { top = k; topN = c; }
  // the most frequent bin's mean colour
  let r = 0, g = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) { const k = ((d[3 * i] >> 4) << 8) | ((d[3 * i + 1] >> 4) << 4) | (d[3 * i + 2] >> 4); if (k === top) { r += d[3 * i]; g += d[3 * i + 1]; b += d[3 * i + 2]; c++; } }
  const bg = [r / c, g / c, b / c];
  let off = 0;
  for (let i = 0; i < n; i++) if (Math.abs(d[3 * i] - bg[0]) > 12 || Math.abs(d[3 * i + 1] - bg[1]) > 12 || Math.abs(d[3 * i + 2] - bg[2]) > 12) off++;
  return { share: n ? off / n : 0, colours: bins.size, background: bg.map(Math.round) };
}
export const isDrawn = (m) => m.share >= 0.02 && m.colours >= 12;
/** Has any pixel of the picture the text-free colour of NaN? No: a picture cannot say NaN. (Numbers are read from the DOM.) */

// ---- the jump rule -------------------------------------------------------------------------------------------------
/**
 * jumpscan's rule. ds: the step measures d_1 .. d_n of one sweep (dist of each frame and the one before).
 * The median is taken over the steps that MOVED (d > still, or moved[i] when given): a sweep that is stopped for a
 * while (a Twist at the edge of the region) has steps of 0 that must not pull the median down to 0.
 * A step is a JUMP if d > factor x median + add. Returns { median, limit, max, worst, jumps: [index], moved: count }.
 */
export function jumpRule(ds, { factor = 3, add = 0.5, still = 0.02, moved = null } = {}) {
  const live = ds.filter((d, i) => (moved ? moved[i] : d > still));
  const med = median(live);
  const limit = factor * med + add;
  let max = 0, worst = -1;
  ds.forEach((d, i) => { if (d > max) { max = d; worst = i; } });
  const jumps = [];
  ds.forEach((d, i) => { if (d > limit) jumps.push(i); });
  return { median: med, limit, max, worst, jumps, moved: live.length, n: ds.length };
}
/**
 * The median rule with a LOCAL median: d_i > factor x the median of the steps within `half` of it (itself left out)
 * + add. A continuous change that is fast for a while (Play through a flat state of the solid: ten to twenty frames)
 * raises its own neighbourhood's median and is not flagged; one frame that stands out among its neighbours is.
 */
export function localRule(ds, { half = 15, factor = 3, add = 0.5 } = {}) {
  const out = [], limits = [];
  for (let i = 0; i < ds.length; i++) {
    const nb = [];
    for (let k = Math.max(0, i - half); k <= Math.min(ds.length - 1, i + half); k++) if (k !== i) nb.push(ds[k]);
    const lim = factor * median(nb) + add;
    limits.push(lim);
    if (ds[i] > lim) out.push(i);
  }
  return { jumps: out, limits };
}
/** Steps that stand out from both neighbours (one neighbour at the ends): d_i > k x max(d_i-1, d_i+1) + add. */
export function spikeRule(ds, { k = 2.5, add = 0.5 } = {}) {
  const out = [];
  for (let i = 0; i < ds.length; i++) {
    const nb = Math.max(i > 0 ? ds[i - 1] : -Infinity, i < ds.length - 1 ? ds[i + 1] : -Infinity);
    if (Number.isFinite(nb) && ds[i] > k * Math.max(0, nb) + add) out.push(i);
  }
  return out;
}
/**
 * A step refined level after level (each level: the largest of its five parts is the interval refined next);
 * tops[k] = the largest part at level k. A discontinuity J stays whole however fine the parts, so the tops tend to J;
 * a continuous change shrinks: a smooth one five-fold a level, the square root's start (the solid leaving a flat
 * state, the fastest continuous change on these pages) by sqrt 5 = 2.24. The verdict reads the LAST two levels:
 * r = tops[last] / tops[last - 1]; 'jump' if r >= 0.6 and tops[last] >= 0.2 (of 255), else 'steep'. With a jump J on
 * top of the square root's cusp the tops go (c + J), (c/2.24 + J), ...: r climbs to 1 as the levels go down, so a
 * jump of 0.5 on a cusp that reads 2.5 at the first level reads r = 0.72 at the fourth (and 0.61 at the third).
 */
export function levelsVerdict(tops) {
  if (tops.length < 2) return { verdict: 'unknown', ratio: NaN, first: NaN };
  const last = tops[tops.length - 1], prev = tops[tops.length - 2], ratio = prev > 0 ? last / prev : 0;
  return { verdict: ratio >= 0.6 && last >= 0.2 ? 'jump' : 'steep', ratio, first: tops[0] > 0 ? last / tops[0] : 0 };
}
/**
 * A flagged step redone in k finer sub-steps: parts = their measures (each against the one before), whole = the
 * step's own measure. A discontinuity keeps nearly all of the change in one sub-step however fine the steps
 * (share -> 1); a continuous change shares it out (an even motion: 1/k each; even the square root's start, the
 * fastest continuous change here, keeps only 1/2 in the first of 4). Verdict 'jump' if the largest part holds
 * >= 0.75 of the parts' sum, else 'steep'.
 */
export function refineVerdict(whole, parts) {
  const sum = parts.reduce((s, x) => s + x, 0), top = Math.max(0, ...parts);
  const share = sum > 0 ? top / sum : 0;
  return { share, ofWhole: whole > 0 ? top / whole : 0, verdict: share >= 0.75 ? 'jump' : 'steep' };
}

/** The mean colour [r, g, b] of a picture (within a region): a sweep whose palette jumps shows it here first. */
export function meanColour(img, region = null) {
  const d = img.data, n = img.width * img.height;
  let r = 0, g = 0, b = 0, c = 0;
  for (let i = 0; i < n; i++) { if (region && !region[i]) continue; r += d[3 * i]; g += d[3 * i + 1]; b += d[3 * i + 2]; c++; }
  return c ? [r / c, g / c, b / c] : [0, 0, 0];
}
/** The steps of a colour series: the largest channel change of the mean colour from one frame to the next. */
export function colourSteps(cols) { return cols.slice(1).map((c, i) => Math.max(...c.map((v, k) => Math.abs(v - cols[i][k])))); }

// ---- a played Twist ------------------------------------------------------------------------------------------------
/**
 * tws: the Twist read at every frame of a play. A step d = tw_i - tw_{i-1}: d < -1/2 is a WRAP (it came round: past
 * +1/2 it comes in at -1/2) and counts as d + 1; then d > eps is a rise, d < -eps a FALL (the play went back), else a
 * still frame. turns = the sum of the steps (wraps counted as d + 1): how far it went.
 */
export function twistSeries(tws, eps = 1e-7) {
  let rises = 0, falls = 0, wraps = 0, stills = 0, turns = 0, worstFall = 0, biggest = 0;
  const steps = [];
  for (let i = 1; i < tws.length; i++) {
    let d = tws[i] - tws[i - 1];
    if (d < -0.5) { wraps++; d += 1; }
    else if (d > 0.5) { d -= 1; }                         // came round backwards
    steps.push(d);
    turns += d;
    if (d > eps) rises++; else if (d < -eps) { falls++; worstFall = Math.min(worstFall, d); } else stills++;
    biggest = Math.max(biggest, Math.abs(d));
  }
  return { rises, falls, wraps, stills, turns, worstFall, biggest, steps };
}

// ---- thin lines ------------------------------------------------------------------------------------------------------
/** The median over marked pixels of min(horizontal run, vertical run) through each: a line's width in pixels. */
export function lineWidth(mask, w, h) {
  const hr = new Uint16Array(w * h), vr = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      if (!mask[y * w + x]) { x++; continue; }
      let e = x; while (e < w && mask[y * w + e]) e++;
      for (let k = x; k < e; k++) hr[y * w + k] = Math.min(65535, e - x);
      x = e;
    }
  }
  for (let x = 0; x < w; x++) {
    let y = 0;
    while (y < h) {
      if (!mask[y * w + x]) { y++; continue; }
      let e = y; while (e < h && mask[e * w + x]) e++;
      for (let k = y; k < e; k++) vr[k * w + x] = Math.min(65535, e - y);
      y = e;
    }
  }
  const runs = [];
  for (let i = 0; i < w * h; i++) if (mask[i]) runs.push(Math.min(hr[i], vr[i]));
  return { width: median(runs), count: runs.length };
}
export function nearest(mask, w, h, x, y) {
  let best = Infinity;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (mask[j * w + i]) { const d = Math.hypot(i + 0.5 - x, j + 0.5 - y); if (d < best) best = d; }
  return best;
}
