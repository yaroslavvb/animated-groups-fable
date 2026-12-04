// test/draw.test.mjs — lib/draw.mjs panels: the <svg> contract (SPEC section 3, Panels), six woven panels drawn by
// headless Chrome to PNG and read back at every crossing drawn woven; and the classes, types and colours of
// sceneOf(..., 'window') against the live Fenchel–Nielsen page's own Weave on six surfaces (lib-review (2)).
//   node --test test/draw.test.mjs
//   LIB_REVIEW_SHOTS=<dir> node --test test/draw.test.mjs    also writes each panel's SVG and PNG and the page's
//                                                            pictures into <dir>, to look at
// One Chrome for the file (opened before the first test that needs it, closed after the last); the browser tests are
// skipped where there is none.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sceneOf, PARTS, PLAIN, ALONE, THROUGH, colourName } from '../lib/engine.mjs';
import { RAMPS } from '../../fenchel-nielsen/src/weaving.js';
import * as G from '../lib/geometry.mjs';
import * as R from '../lib/rules.mjs';
import * as D from '../lib/draw.mjs';
import { playwright } from '../tools/shoot.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(HERE, '../../fenchel-nielsen/site');
const SHOTS = process.env.LIB_REVIEW_SHOTS || '';

// ---------------------------------------------------------------------------------------------------------------
// six woven panels

// (2345 s1 under direction is drawn narrowed: at 0.11 a loop of patches round a hexagon is left unresolved; o33 s5:
// the page's window, three classes, one a handle's ramp blend)
const PANELS = [
  { sig: '3333', seed: 1, classes: 'shortestPerType', rule: () => R.cycle(1), gap: D.GAP, woven: 40 },
  { sig: '3333', seed: 1, classes: 'shortestPerType', rule: () => R.direction(1), gap: D.GAP, woven: 40 },
  { sig: '2345', seed: 3, classes: 'shortestPerType', rule: () => R.cycle(1), gap: 0, woven: 40 },
  { sig: '2345', seed: 1, classes: 'shortestPerType', rule: () => R.direction(-1), gap: D.GAP, woven: 40 },
  { sig: '3344', seed: 1, classes: 'shortestPerType', rule: () => R.alternating(), gap: D.GAP, woven: 40 },
  { sig: 'o33', seed: 5, classes: 'window', rule: () => R.alternating(), gap: D.GAP, woven: 30 },
];
const made = PANELS.map((P) => {
  const S = sceneOf(P.sig, { seed: P.seed, classes: P.classes }), rl = P.rule();
  return { ...P, S, name: `${P.sig} s${P.seed} ${rl.name} gap ${P.gap}`, file: `${P.sig.replace(/\*/g, 's')}-s${P.seed}-${rl.name.replace(/[^a-z0-9]+/gi, '-')}-gap${P.gap}`, r: D.panel(S, rl, { gap: P.gap }) };
});

test('six woven panels: one <svg> each, viewBox 0 0 360 360, no width or height, role img, a one-sentence aria-label, a clip path, every number with two decimals at most, 110 KB at most, nothing unresolved', (t) => {
  for (const { r, sig, name, woven } of made) {
    const head = r.svg.match(/^<svg [^>]*>/)[0];
    assert.match(head, /viewBox="0 0 360 360"/);
    assert.doesNotMatch(head, /\s(width|height)="/);
    assert.match(head, /role="img"/);
    const label = head.match(/aria-label="([^"]*)"/)[1];
    assert.ok(label.startsWith(sig + ':') && label.endsWith('.') && !/\.\s+\S/.test(label.slice(0, -1).replace(/\d\.\d/g, '')), label);
    assert.equal((r.svg.match(/<svg\b/g) || []).length, 1);
    assert.match(r.svg, /<clipPath id="w[0-9a-z]+">/);
    // (every number of the drawing: path data, circles, widths; not the label's words)
    const drawing = r.svg.replace(/aria-label="[^"]*"/, '').replace(/<text[^>]*>[^<]*<\/text>/g, '');
    const long = drawing.match(/\d\.\d{3,}/g) || [];
    assert.deepEqual(long.slice(0, 5), [], `${name}: ${long.length} numbers of more than two decimals`);
    assert.equal(r.facts.bytes, Buffer.byteLength(r.svg));
    assert.equal(r.facts.unresolved, 0, name + ': ' + JSON.stringify(r.facts.unresolvedWhy));
    assert.ok(r.facts.woven >= woven, name + ': woven ' + r.facts.woven);
    assert.ok(r.facts.bytes <= 110000, name + ': ' + r.facts.bytes + ' bytes');
    assert.ok(r.facts.half >= 0.05 && r.facts.half <= 0.11, name + ': half ' + r.facts.half);
    t.diagnostic(`${name}: ${r.facts.bytes} bytes${r.facts.bytes < 25000 || r.facts.bytes > 70000 ? ' (outside 25-70 KB)' : ''}, ${r.facts.crossings} crossings, ${r.facts.woven} woven, ${r.facts.patched} patched, half ${r.facts.half}`);
  }
  // pile(): the page's own picture needs no patch
  const pile = D.panelPile(made[0].S);
  assert.equal(pile.facts.patched, 0);
  assert.equal(pile.facts.unresolved, 0);
});

test("'auto' widths: on 2345 the direction rule leaves loops of six patches round hexagonal faces at 0.11 (every triple consistent), and the panel narrows its bands until none is left; where no width resolves a triple, the bands are drawn at HALF_MIN and the crossings counted", (t) => {
  const S = sceneOf('2345', { seed: 1, classes: 'shortestPerType' });
  const wide = D.panel(S, R.direction(1), { half: 0.11 });
  const loops = wide.layout.stats.unresolved.filter((u) => u.why === 'cycle');
  assert.ok(loops.length > 0, 'no loop at 0.11');
  assert.equal(wide.facts.contradictions.least, null, 'an inconsistent triple at 0.11');
  for (const u of loops) assert.equal(u.loop.length, 6, JSON.stringify(u.loop));
  const auto = D.panel(S, R.direction(1));
  assert.equal(auto.facts.unresolved, 0, auto.facts.note);
  assert.equal(auto.facts.halfAuto.narrowed.from, 0.11);
  assert.ok(auto.facts.half < 0.11 && auto.facts.half >= 0.11 * D.NARROW_MOST - 1e-9, String(auto.facts.half));
  // (the default state of 2345 under alternating: an inconsistent triple of clearance 0.0019 at width 1)
  const flat = D.panel(sceneOf('2345'), R.alternating());
  assert.equal(flat.facts.half, D.HALF_MIN);
  assert.ok(flat.facts.halfAuto.floored && flat.facts.bands > 0 && flat.facts.unresolved > 0, JSON.stringify(flat.facts.halfAuto));
  t.diagnostic(`2345 s1 direction: ${loops.length} crossings unresolved at 0.11, none at ${auto.facts.half}; 2345 default alternating: drawn at ${flat.facts.half}, ${flat.facts.unresolved} unresolved of ${flat.facts.crossings}`);
});

const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const off = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

/**
 * What to read in one panel, in its units (360 a side):
 *   tops   at every crossing drawn woven, a point of the region both bands' bodies cover (0.5 units inside both), as
 *          near the crossing as can be found clear of everything else drawn: the upper band's colour; a crossing
 *          with no such point is `covered`, one whose two bands have one colour `same`
 *   edges  on the lower band's line, half way across the upper band's dark edge (where that is 1.2 units wide or
 *          more): the upper band's dark
 *   gaps   with a gap: on the lower band's line, half way across the halo beyond the upper band's dark edge (where
 *          the halo is a unit wide or more), on either side: the ground; without: just beyond the dark edge, the
 *          lower band's colour
 */
function samplesOf({ S, r, gap }) {
  const F = r.layout.frame, lines = r.lines, X = r.X, top = r.answers.top, hGap = r.layout.hGap || 0;
  const given = [];
  X.forEach((x, q) => { if (top[q] >= 0) given.push(q); });
  const status = new Map(given.map((q, t) => [q, r.layout.status[t]]));
  const colourOf = new Map(r.facts.classes.map((c) => [c.k, c.colour]));
  const px = (p) => [F.cx + (F.Rpx * p[0]) / (1 + p[2]), F.cy - (F.Rpx * p[1]) / (1 + p[2])];
  const unit = (p) => F.Rpx / (1 + p[2]);
  // (clear: no other drawn band or its halo within 0.6 units, no dot within 6, no thin line within 2, 2 inside the rim)
  const clear = (p, skip) => {
    const u = unit(p), [x, y] = px(p);
    if (Math.hypot(x - F.cx, y - F.cy) > F.Rpx - 2) return false;
    for (let k = 0; k < lines.length; k++) if (!skip.includes(k) && r.layout.drawn[k] && Math.asinh(Math.abs(G.side(lines[k].n, p))) < D.RIM * lines[k].half + hGap + 0.6 / u) return false;
    for (const c of S.cones) { const [a, b] = px(c.p); if (Math.hypot(a - x, b - y) < 6) return false; }
    for (const n of S.mirrors) if (Math.asinh(Math.abs(G.side(n, p))) * u < 2) return false;
    return true;
  };
  const grid = [];
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) grid.push([a / 3, b / 3]);
  grid.sort((u, v) => Math.hypot(...u) - Math.hypot(...v));
  const tops = [], edges = [], gaps = [], tally = { woven: 0, read: 0, covered: 0, same: 0 };
  X.forEach((x, q) => {
    if (status.get(q) !== 'woven') return;
    tally.woven++;
    const U = top[q], L = U === x.i ? x.j : x.i, nU = lines[U].n, nL = lines[L].n, c = x.p, u0 = unit(c);
    const want = colourOf.get(lines[U].k), under = colourOf.get(lines[L].k);
    if (want.toLowerCase() === under.toLowerCase()) { tally.same++; return; }
    // the point at signed distances asinh(A) from U's line and asinh(B) from L's
    const g = G.mdot(nU, nL), Dd = 1 - g * g;
    const at = (A, B) => { const y = (A - g * B) / Dd, z = (B - g * A) / Dd, w = Math.sqrt(1 + (A * A + B * B - 2 * g * A * B) / Dd); return [0, 1, 2].map((k) => w * c[k] + y * nU[k] + z * nL[k]); };
    const sA = Math.sinh(Math.max(0, lines[U].half - 0.5 / u0)), sB = Math.sinh(Math.max(0, lines[L].half - 0.5 / u0));
    const p = grid.map(([a, b]) => at(a * sA, b * sB)).find((y) => clear(y, [x.i, x.j]));
    if (!p) { tally.covered++; return; }
    tally.read++;
    tops.push({ at: px(p), want, not: under, q });
    // along the lower band's line
    const t0 = G.mcross(nL, c), tu = t0.map((v) => v / Math.sqrt(G.mdot(t0, t0))), cu = Math.abs(G.mdot(nU, tu));
    const onL = (d, s) => { const t = Math.asinh(Math.sinh(d) / cu); return [0, 1, 2].map((k) => Math.cosh(t) * c[k] + s * Math.sinh(t) * tu[k]); };
    const hU = lines[U].half, hL = lines[L].half;
    for (const s of [-1, 1]) {
      const e = onL((1 + D.RIM) * hU / 2, s);
      if ((D.RIM - 1) * hU * unit(e) >= 1.2 && hL * unit(e) >= 1 && clear(e, [x.i, x.j])) edges.push({ at: px(e), want: D.edgeOf(want), q });
      if (gap > 0) {
        const h = onL(D.RIM * hU + hGap / 2, s);
        if (hGap * unit(h) >= 1 && hL * unit(h) >= 1 && clear(h, [x.i, x.j])) gaps.push({ at: px(h), want: D.GROUND, q });
      } else {
        const h = onL(D.RIM * hU + 0.9 / unit(c), s);
        if (hL * unit(h) >= 1.5 && clear(h, [x.i, x.j])) gaps.push({ at: px(h), want: under, q });
      }
    }
  });
  return { tops, edges, gaps, tally };
}

// ---------------------------------------------------------------------------------------------------------------
// one Chrome for the file

let chrome = null;
/** The browser, opened at the first call (sRGB, so that a fill reads back as written); null where there is none. */
function browserOf() {
  if (!chrome) chrome = (async () => {
    try {
      const { chromium } = await playwright();
      const args = ['--force-color-profile=srgb', '--hide-scrollbars', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
      try { return await chromium.launch({ channel: 'chrome', headless: true, args }); } catch (e) {
        const exe = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
        if (fs.existsSync(exe)) return await chromium.launch({ executablePath: exe, headless: true, args });
        throw e;
      }
    } catch (e) { return { missing: e.message }; }
  })();
  return chrome;
}
after(async () => { if (chrome) { const b = await chrome; if (b && b.close) await b.close(); } });

// (in the page: a PNG's colours at device-pixel points, and a histogram of its colours within a disc, plates left out)
const READ = async ({ b64, pts, disc, masks }) => {
  const img = new Image();
  img.src = 'data:image/png;base64,' + b64;
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const W = cv.width, H = cv.height, d = g.getImageData(0, 0, W, H).data;
  const at = (pts || []).map(([x, y]) => { const k = (Math.floor(y) * W + Math.floor(x)) * 4; return [d[k], d[k + 1], d[k + 2]]; });
  let hist = null;
  if (disc) {
    const h = new Map();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if ((x - disc.x) ** 2 + (y - disc.y) ** 2 > disc.r * disc.r) continue;
      if ((masks || []).some((m) => x >= m.x0 && x < m.x1 && y >= m.y0 && y < m.y1)) continue;
      const i = 4 * (y * W + x), key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      h.set(key, (h.get(key) || 0) + 1);
    }
    hist = [...h.entries()].filter(([, n]) => n >= 4);
  }
  return { W, H, at, hist };
};

test('six panels drawn to PNG by headless Chrome and read back at every crossing drawn woven: the upper band\'s colour in the overlap, its dark edge across the lower band, and the gap (the ground) on either side of it', async (t) => {
  const browser = await browserOf();
  if (!browser || browser.missing) { t.skip('no headless Chrome: ' + (browser && browser.missing)); return; }
  const SCALE = 4, ctx = await browser.newContext({ viewport: { width: 380, height: 380 }, deviceScaleFactor: SCALE, colorScheme: 'light' });
  try {
    const page = await ctx.newPage();
    const all = { woven: 0, read: 0, covered: 0, same: 0, edges: 0, gaps: 0 };
    for (const P of made) {
      const { tops, edges, gaps, tally } = samplesOf(P);
      await page.setContent(`<!doctype html><html><body style="margin:0;background:#fff"><div id="shot" style="width:360px;height:360px">${P.r.svg.replace('<svg ', '<svg width="360" height="360" style="display:block" ')}</div></body></html>`);
      const png = await (await page.$('#shot')).screenshot();
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, P.file + '.png'), png); fs.writeFileSync(path.join(SHOTS, P.file + '.svg'), P.r.svg); }
      const pts = [...tops, ...edges, ...gaps].map((s) => [s.at[0] * SCALE, s.at[1] * SCALE]);
      const got = await page.evaluate(READ, { b64: png.toString('base64'), pts });
      assert.equal(got.W, 360 * SCALE);
      const wrong = [], wrongEdge = [], wrongGap = [];
      tops.forEach((s, j) => { if (off(got.at[j], rgb(s.want)) > 12) wrong.push(`(${s.at.map((v) => v.toFixed(1))}) ${got.at[j]} for ${s.want}${off(got.at[j], rgb(s.not)) <= 12 ? ' (the band underneath)' : ''}`); });
      edges.forEach((s, j) => { const c = got.at[tops.length + j]; if (off(c, rgb(s.want)) > 18) wrongEdge.push(`(${s.at.map((v) => v.toFixed(1))}) ${c} for ${s.want}`); });
      gaps.forEach((s, j) => { const c = got.at[tops.length + edges.length + j]; if (off(c, rgb(s.want)) > 24) wrongGap.push(`(${s.at.map((v) => v.toFixed(1))}) ${c} for ${s.want}`); });
      assert.deepEqual(wrong, [], `${P.name}: ${wrong.length} of ${tops.length} crossings`);
      assert.deepEqual(wrongEdge, [], `${P.name}: ${wrongEdge.length} of ${edges.length} points of the dark edge`);
      assert.deepEqual(wrongGap, [], `${P.name}: ${wrongGap.length} of ${gaps.length} points ${P.gap > 0 ? 'of the gap' : 'beyond the edge'}`);
      assert.equal(tally.read + tally.covered + tally.same, tally.woven);
      assert.ok(tally.woven >= P.r.facts.woven, `${P.name}: ${tally.woven} drawn woven, facts.woven ${P.r.facts.woven}`);
      assert.ok(tally.read >= 0.85 * (tally.woven - tally.same), `${P.name}: ${tally.read} of ${tally.woven} woven crossings read`);
      assert.ok(edges.length >= 10, `${P.name}: ${edges.length} points of dark edge`);
      for (const k of Object.keys(tally)) all[k] += tally[k];
      all.edges += edges.length;
      if (P.gap > 0) all.gaps += gaps.length;
      t.diagnostic(`${P.name}: ${tally.woven} crossings drawn woven, ${tally.read} read back (${tally.covered} under another band or a dot, ${tally.same} of one colour), ${edges.length} points of dark edge, ${gaps.length} ${P.gap > 0 ? 'of the gap' : 'beyond the edge'}`);
    }
    // (the gap is a unit wide or more only within about 1 of the middle: few crossings of a panel are there)
    assert.ok(all.gaps >= 30, `${all.gaps} points of the gap read in all`);
    t.diagnostic(`all six: ${all.woven} crossings drawn woven, ${all.read} read back, ${all.covered} covered, ${all.same} of one colour; ${all.edges} points of dark edge, ${all.gaps} of the gap`);
  } finally { await ctx.close(); }
});

// ---------------------------------------------------------------------------------------------------------------
// the live page

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
/** A static server on 127.0.0.1 for the test, closed by close(). */
function serve(dir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]), p = path.join(dir, u === '/' ? 'index.html' : u);
      if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(p).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, close: () => new Promise((r) => { if (server.closeAllConnections) server.closeAllConnections(); server.close(r); }) }));
  });
}
const LIVE = ['3333', '2345', '22222', 'o33', '23**', 'o*'];
const up = (h) => String(h || '').toUpperCase();
const PALETTE = [...new Set([...PARTS, ...RAMPS.flat(), PLAIN, ALONE, ...THROUGH].map(up))];

test('the classes, types and colours of sceneOf(address, window) against the live page\'s Weave on 3333, 2345, 22222, o33, 23**, o* (its own list of classes and the colours on its screen)', async (t) => {
  if (!fs.existsSync(path.join(SITE, 'index.html'))) { t.skip('no built page at ' + SITE); return; }
  const browser = await browserOf();
  if (!browser || browser.missing) { t.skip('no headless Chrome: ' + (browser && browser.missing)); return; }
  const server = await serve(SITE), dpr = 2;
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dpr, colorScheme: 'light', serviceWorkers: 'block' });
  const problems = [];
  try {
    for (const sig of LIVE) {
      const page = await ctx.newPage(), errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
      await page.goto(`http://127.0.0.1:${server.port}/index.html#k=${sig}&print=weave`, { waitUntil: 'load' });
      const opened = await page.waitForFunction(() => window.fn && window.fn.state && window.fn.state().print === 'weave', null, { timeout: 20000 }).then(() => true, () => false);
      assert.ok(opened, `${sig}: the page did not open its Weave`);
      await page.addStyleTag({ content: '#cut, #lane-hint, .lane-hint { visibility: hidden !important; }' });
      const rest = await page.waitForFunction(() => { const s = window.fn.state(); return !s.moving && !s.settling; }, null, { timeout: 8000, polling: 100 }).then(() => true, () => false);
      await page.waitForTimeout(400);
      const info = await page.evaluate(() => {
        const r = document.getElementById('c2').getBoundingClientRect(), s = window.fn.state(), w = window.fn.weave();
        return { rect: { x: r.x, y: r.y, w: r.width, h: r.height }, address: s.address, kind: s.kind, weave: w, Rpx: window.fn.disc.Rpx(), radius: window.fn.disc.radius(), sight: w ? window.fn.disc.sightOf(0.055 * Math.min(1, (0.032 * w.lmin) / 0.055)) : null, names: window.fn.names() };
      });
      const png = await page.screenshot({ clip: { x: info.rect.x, y: info.rect.y, width: info.rect.w, height: info.rect.h } });
      if (SHOTS) fs.writeFileSync(path.join(SHOTS, `live-${sig.replace(/\*/g, 's')}.png`), png);
      const masks = info.names.filter((q) => q.seen > 0.004).map((q) => ({ x0: dpr * (q.x - 34), x1: dpr * (q.x + 34), y0: dpr * (q.y - 12), y1: dpr * (q.y + 12) }));
      const disc = { x: (dpr * info.rect.w) / 2, y: (dpr * info.rect.h) / 2, r: dpr * info.Rpx - 3 };
      const { hist } = await page.evaluate(READ, { b64: png.toString('base64'), disc, masks });
      await page.close();
      assert.deepEqual(errors, [], `${sig}: page errors`);
      // the library at the page's state and pane: the signature's default (seed 0) when it is the page's opening
      // state, else the address (whose lengths are rounded to 5 decimals)
      const address = info.address.split('&').filter((s) => !/^(print|eye|tab|s|g|a)=/.test(s)).join('&');
      const pane = (2 * info.Rpx) / D.DISC_SHARE;
      assert.ok(Math.abs(pane - Math.min(info.rect.w, info.rect.h)) < 1, `${sig}: pane ${pane} for a canvas ${info.rect.w} x ${info.rect.h}`);
      const S0 = sceneOf(sig, { classes: 'window', pane }), same = S0.state === address.split('&v=')[0];
      const S = same ? S0 : sceneOf(address, { classes: 'window', pane }), tol = same ? 1e-9 : 1e-4;
      const Rlive = Math.min(info.radius, info.sight);
      assert.ok(Math.abs(S.pageR - Rlive) < 1e-9, `${sig}: the library reads colours to ${S.pageR}, the page to ${Rlive}`);
      // (1) every class the library shows is one of the page's, of its length and colour (two classes may share a
      // length: each of the page's is matched once)
      const live = info.weave.classes.map((c) => ({ len: c.len, colour: up(c.color), half: c.half, used: false }));
      const unmatched = [], matchOf = new Map();
      let worst = 0;
      for (const c of S.classes) {
        const near = live.filter((x) => !x.used && Math.abs(x.len - c.len) <= tol * (1 + c.len));
        const l = near.find((x) => x.colour === up(c.colour));
        if (!near.length) unmatched.push(`${c.len.toFixed(5)} not on the page`);
        else if (!l) unmatched.push(`${c.len.toFixed(5)} ${colourName(c.colour)} here, ${near.map((x) => colourName(x.colour)).join(' or ')} there`);
        else { l.used = true; matchOf.set(c.k, l); worst = Math.max(worst, Math.abs(l.len - c.len)); }
      }
      // (2) types: a class that parts the point features two and two has its way's colour on the page (weaving.js colorOf)
      let typed = 0;
      for (const c of S.classes) {
        if (c.type === null || c.type < 0 || c.through > 0 || c.mirror) continue;
        const l = matchOf.get(c.k);
        if (l && l.colour !== up(PARTS[c.type % PARTS.length])) unmatched.push(`${c.len.toFixed(5)} of type ${c.typeName}: ${colourName(l.colour)} on the page`);
        typed++;
      }
      // (3) the colours on the screen: each pixel to the nearest colour of the palette or of the classes, within 3 a channel
      const shownColours = [...new Set(S.classes.map((c) => up(c.colour)))];
      const featureColours = S.features.map((x) => up(x.color)).filter(Boolean);
      const cands = [...new Set([...PALETTE, ...shownColours, ...featureColours])].map((h) => ({ hex: h, c: rgb(h), px: 0 }));
      for (const [key, n] of hist) {
        const c = [(key >> 16) & 255, (key >> 8) & 255, key & 255];
        let best = null, bd = Infinity;
        for (const x of cands) { const d = Math.max(Math.abs(c[0] - x.c[0]), Math.abs(c[1] - x.c[1]), Math.abs(c[2] - x.c[2])); if (d < bd) { bd = d; best = x; } }
        if (bd <= 3) best.px += n;
      }
      const found = cands.filter((x) => x.px >= 40).map((x) => x.hex);
      // (a class whose band is 2 css px wide somewhere must show its colour)
      const RpxCss = info.Rpx, widest = new Map();
      for (const l of S.lines) widest.set(l.k, Math.max(widest.get(l.k) || 0, (2 * l.half * RpxCss) / (1 + Math.sqrt(1 + l.n[2] * l.n[2]))));
      const wide = [...new Set(S.classes.filter((c) => (widest.get(c.k) || 0) >= 2).map((c) => up(c.colour)))];
      const cuffs = S.features.filter((x) => x.kind === 'funnel').map((x) => up(x.color));
      const missing = wide.filter((h) => !found.includes(h)), unexpected = found.filter((h) => !shownColours.includes(h) && !cuffs.includes(h));
      const line = `${sig} at ${address}${same ? ' (seed 0)' : ''}: ${S.classes.length} classes shown of the page's ${live.length} (${typed} typed; lengths within ${worst.toExponential(0)}), colours ${shownColours.map(colourName).join(', ')}; on the screen ${found.map(colourName).join(', ')}${rest ? '' : ' (not at rest)'}`;
      t.diagnostic(line);
      if (unmatched.length || missing.length || unexpected.length) problems.push(`${line}: ${[...unmatched, ...missing.map((h) => colourName(h) + ' missing on the screen'), ...unexpected.map((h) => colourName(h) + ' on the screen, not predicted')].join('; ')}`);
    }
  } finally { await ctx.close(); await server.close(); }
  assert.deepEqual(problems, []);
});
