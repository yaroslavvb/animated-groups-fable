#!/usr/bin/env node
// tools/check.mjs — the built page in headless Chrome, at 1280×800 (a desktop) and at 390×844 (a phone).
//
//   node tools/check.mjs                  the build in ../../docs/orbifold-weaves-in-depth, served here with the rest of
//                                         docs/ (so that links to the site's other pages can be followed)
//   node tools/check.mjs --dir <folder>   a build somewhere else (node build.mjs --out <folder>)
//   node tools/check.mjs --url <address>  a live copy: GitHub Pages, or the Spacesheep viewer (where the page is looked
//                                         for in the viewer's frame)
//   --src <file>     the source whose slots the page must fill (default src/index.html; with --url only when given)
//   --shots <dir>    keeps pictures there: each width's whole page, its screens one by one, a wide table scrolled
//   --json <file>    writes what was measured and what failed
//
// At each width the page is held to (SPEC sections 3 and 5, and the foundation-build order):
//   - nothing in the console: no error, no failed request, no answer of 400 or more;
//   - no sideways scroll of the page and nothing past its edges (a table or a display formula scrolls in a box of its
//     own); on the phone the page is laid out 390 px wide (it has its viewport meta);
//   - every slot filled: a panel for each <!--FIG--> slot of the source, holding a drawing or a loaded picture; a table
//     for each <!--TABLE--> slot whose file is a table (not a legend of paragraphs); no {{…}} and no slot comment left;
//     no \( \) \[ \] left in the text, an attribute or
//     the title; every formula typeset, with its glyphs found;
//   - every panel shown, described (20 characters or more), 100 px wide or more, not covered by anything, and not
//     blank: a screenshot of it has 2 % of its pixels or more in other colours than its two commonest ones;
//   - text inside a drawing 9 px or more as shown (its font size times the drawing's scale), and inside its drawing;
//   - every table in a box that scrolls sideways (overflow-x auto) and stays within the page; where the table is wider
//     than its box, the box scrolls while the page stays, the cells of the first column (class "stick") and a
//     family's name (class "keep-left") stay in sight, and the other cells move; every cell keeps its column line (a
//     border of 1 px or more, of another colour than its ground);
//   - rows of panels: row1, row2, row3, row4 have 1, 2, 3, 4 columns on the desktop and 1, 1, 1, 2 on the phone;
//   - status marks: a tag is one of proved, computed, observed, open, and says that word;
//   - every link within the site leads to a page that is there (fetched; with a local build the site is docs/); an
//     anchor #x names an element of the page; #x on another page of the site names one there; a link off the site is
//     counted, not followed; no mailto and no e-mail address;
//   - reading text 16 px or more, no text under 12 px, contrast 4.5 to 1 or more, no id twice, a lang, the links of
//     the contents and the foot 44 px tall or more on the phone, nothing shown only on hover, no script (a local
//     build), the page and its pictures within 4 MB (a local build).
// Nothing in here knows what the page says: counts come from the source, everything else from the built page.
// Exit code 1 if a check fails. Chrome and Playwright: PLAYWRIGHT_MJS (else "playwright", else the Codex runtime's
// copy); CHROME_BIN, else Chrome itself (channel "chrome").
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const STUDY = path.join(here, '..'), DOCS = path.resolve(STUDY, '..', '..', 'docs'), SLUG = 'orbifold-weaves-in-depth';
const SITE = 'https://yaroslavvb.github.io/animated-groups-fable/';   // the site's address (build.mjs makes ../ links absolute on it)
const TITLE = 'Orbifold weaves in depth';                             // the page's name, as the site's nav line gives it
const MAX = 4000000, INK = 0.02, TEXT_PX = 9, PANEL_PX = 100, LEAST_PX = 12, READ_PX = 16, CONTRAST = 4.5, TAP = 44;

// ---- options ----------------------------------------------------------------------------------------------------
const argv = process.argv.slice(2), opt = {};
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (['--dir', '--url', '--src', '--shots', '--json'].includes(a) && i + 1 < argv.length) opt[a.slice(2)] = argv[++i];
  else if (a === '-h' || a === '--help') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0]); process.exit(0); }
  else { console.error(`check: unknown argument ${a} (see node tools/check.mjs --help)`); process.exit(2); }
}
const DIR = path.resolve(opt.dir || path.join(DOCS, SLUG));
const SRC = opt.src ? path.resolve(opt.src) : opt.url ? null : path.join(STUDY, 'src', 'index.html');
if (!opt.url && !fs.existsSync(path.join(DIR, 'index.html'))) { console.error(`check: no build at ${DIR} (node build.mjs)`); process.exit(2); }
const SPACESHEEP = !!opt.url && /spacesheep\.dev/.test(opt.url);

// what the source asks for: its FIG and TABLE slots (comments that are not slots are notes to the editor)
let want = null;
if (SRC) {
  const src = fs.readFileSync(SRC, 'utf8').replace(/<!--([\s\S]*?)-->/g, (m, b) => (/^\s*(?:FIG|TABLE)[\s:]+[a-z0-9][a-z0-9-]*\s*$/.test(b) ? m : ''));
  // a TABLE slot whose file holds no <table> (a legend of paragraphs, say) asks for no table on the page
  const isTable = (n) => { try { return /<table\b/i.test(fs.readFileSync(path.join(STUDY, 'data', 'tables', n + '.html'), 'utf8')); } catch { return true; } };
  want = {
    figs: [...src.matchAll(/<!--\s*FIG[\s:]+([a-z0-9][a-z0-9-]*)\s*-->/g)].map((m) => m[1]),
    tables: [...src.matchAll(/<!--\s*TABLE[\s:]+([a-z0-9][a-z0-9-]*)\s*-->/g)].map((m) => m[1]).filter(isTable),
  };
}

// ---- a server for a local build: docs/ as the site, with the page's folder taken from --dir ----------------------
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.pdf': 'application/pdf' };
function serve(req, res) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
  let rel = decodeURIComponent(url.pathname), base = DOCS;
  if (rel === `/${SLUG}` || rel.startsWith(`/${SLUG}/`)) { base = DIR; rel = rel.slice(SLUG.length + 1); }
  let f = path.resolve(base, '.' + (rel || '/'));
  if (f !== base && !f.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
  fs.stat(f, (err, st) => {
    if (!err && st.isDirectory()) {
      if (!url.pathname.endsWith('/')) { res.writeHead(301, { Location: url.pathname + '/' + url.search }).end(); return; }
      f = path.join(f, 'index.html');
    }
    fs.readFile(f, (err2, buf) => {
      if (err2) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Length': buf.length });
      res.end(req.method === 'HEAD' ? undefined : buf);
    });
  });
}

// ---- a screenshot's pixels (Chrome writes 8-bit RGB or RGBA, not interlaced) ------------------------------------
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let pos = 8, w = 0, h = 0, depth = 0, type = 0, interlace = 0;
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos), kind = buf.toString('ascii', pos + 4, pos + 8), body = buf.subarray(pos + 8, pos + 8 + len);
    if (kind === 'IHDR') { w = body.readUInt32BE(0); h = body.readUInt32BE(4); depth = body[8]; type = body[9]; interlace = body[12]; }
    else if (kind === 'IDAT') idat.push(body);
    else if (kind === 'IEND') break;
    pos += 12 + len;
  }
  if (depth !== 8 || interlace || (type !== 2 && type !== 6)) throw new Error(`a PNG of a kind not read here (depth ${depth}, colour type ${type}, interlace ${interlace})`);
  const bpp = type === 6 ? 4 : 3, stride = w * bpp, raw = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = px.subarray(y * stride, (y + 1) * stride), up = y ? px.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? row[x - bpp] : 0, b = up ? up[x] : 0, c = up && x >= bpp ? up[x - bpp] : 0;
      let v = src[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      row[x] = v & 255;
    }
  }
  return { w, h, bpp, px };
}
// the share of pixels in other colours than the two commonest (the paper and the disc's ground, in a blank panel)
function inkOf({ w, h, bpp, px }) {
  const n = w * h, count = new Map();
  for (let i = 0; i < n; i++) { const k = (px[i * bpp] << 16) | (px[i * bpp + 1] << 8) | px[i * bpp + 2]; count.set(k, (count.get(k) || 0) + 1); }
  const top = [...count].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => [k >> 16, (k >> 8) & 255, k & 255]);
  let ink = 0;
  for (let i = 0; i < n; i++) {
    const r = px[i * bpp], g = px[i * bpp + 1], b = px[i * bpp + 2];
    if (top.every(([R, G, B]) => Math.max(Math.abs(r - R), Math.abs(g - G), Math.abs(b - B)) > 24)) ink++;
  }
  return ink / n;
}

// ---- what is measured in the page (runs in the browser) ----------------------------------------------------------
function measure() {
  const q = (s, e = document) => [...e.querySelectorAll(s)], css = (e) => getComputedStyle(e);
  const de = document.documentElement, W = de.clientWidth, root = document.querySelector('main') || document.body;
  const desc = (e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).join('.') : ''} "${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
  const shown = (e) => (e.checkVisibility ? e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true }) : e.getClientRects().length > 0);
  const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  // the ground behind an element: the first one up with a colour of its own
  const ground = (e) => { for (let x = e; x; x = x.parentElement) { const c = rgb(css(x).backgroundColor); if (c.length === 3 || c[3] > 0.5) return c; } return [255, 255, 255]; };
  const contrast = (e) => { const a = lum(rgb(css(e).color)), b = lum(ground(e)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  // inside a box that scrolls or clips sideways (a table's box, a display formula)?
  const boxed = (e) => { for (let p = e.parentElement; p && p !== document.body && p !== de; p = p.parentElement) if (css(p).overflowX !== 'visible') return true; return false; };
  const svgInside = (e) => e instanceof SVGElement && !!e.ownerSVGElement;
  const texts = [];
  for (let t, tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); (t = tw.nextNode());) if (t.data.trim()) texts.push(t);
  const out = { title: document.title, h1: q('h1').map((h) => h.textContent.trim()), lang: de.lang, innerWidth, width: W, scrollWidth: de.scrollWidth, base: location.href };
  scrollTo(9999, 0); out.scrollX = scrollX; scrollTo(0, 0);
  out.pastEdge = q('body *').filter((e) => !svgInside(e) && !e.closest('#MJX-SVG-global-cache, script, style, head') && !boxed(e)).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.right > W + 0.5 || r.left < -0.5); }).slice(0, 6).map((e) => { const r = e.getBoundingClientRect(); return `${desc(e)} ${Math.round(r.left)}..${Math.round(r.right)}`; });

  // text: sizes, what is left as typed
  const reading = q('p, li', root).filter((e) => !e.className && shown(e) && !e.closest('figure, .table-wrap, details, footer, nav, aside, .tiles, .small, .note, .holds, .cap, .label, .eyebrow'));
  out.readingPx = reading.length ? Math.min(...reading.map((e) => parseFloat(css(e).fontSize))) : null;
  let least = { px: Infinity, at: '' };
  // text set at font-size 0 or in a transparent colour is not read (a glyph kept for copying while the stylesheet draws the mark)
  for (const t of texts) { const e = t.parentElement; if (e.closest('svg, script, style, noscript, title') || !shown(e) || !t.data.trim()) continue; const st = css(e), px = parseFloat(st.fontSize); if (px === 0 || /^(transparent|rgba\(\s*0,\s*0,\s*0,\s*0\s*\))$/.test(st.color)) continue; if (px < least.px) least = { px, at: desc(e) }; }
  out.leastText = least;
  const plain = texts.filter((t) => !t.parentElement.closest('script, style, code, pre, textarea, kbd, samp, title'));
  const SLOT = /\{\{\s*[A-Za-z][\w-]*\.[^{}\s]*\s*\}\}/, TEX = /\\[()[\]]/;
  out.slotText = plain.filter((t) => SLOT.test(t.data)).slice(0, 5).map((t) => t.data.trim().slice(0, 60));
  out.texText = plain.filter((t) => TEX.test(t.data)).slice(0, 5).map((t) => t.data.trim().slice(0, 60));
  out.oddText = plain.filter((t) => /\bNaN\b|\[object Object\]/.test(t.data)).slice(0, 5).map((t) => t.data.trim().slice(0, 60));
  out.slotComments = [];
  for (let c, cw = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT); (c = cw.nextNode());) if (/^\s*(?:FIG|TABLE)\b/.test(c.data)) out.slotComments.push(c.data.trim().slice(0, 40));
  out.texAttr = q('*').filter((e) => !e.closest('.mjx-i, .mjx-d')).flatMap((e) => [...e.attributes].filter((a) => TEX.test(a.value)).map((a) => `${e.tagName.toLowerCase()} ${a.name}="${a.value.slice(0, 40)}"`)).slice(0, 5);
  out.texTitle = TEX.test(document.title);
  const mj = q('.mjx-i, .mjx-d');
  out.formulas = mj.length;
  out.formulasEmpty = mj.filter((m) => { const s = m.querySelector('svg'); return !s || !(s.getBoundingClientRect().width > 0); }).length;
  out.glyphTable = !!document.getElementById('MJX-SVG-global-cache');
  out.glyphsMissing = q('.mjx-i use, .mjx-d use').filter((u) => { const id = (u.getAttribute('href') || u.getAttribute('xlink:href') || '').replace(/^#/, ''); return !id || !document.getElementById(id); }).length;

  // panels
  out.figs = q('.fig').map((f) => {
    const s = f.querySelector(':scope > svg'), im = f.querySelector(':scope > img'), el = s || im, r = (el || f).getBoundingClientRect();
    const fig = { name: f.dataset.fig || '', kind: s ? 'svg' : im ? 'img' : 'none', w: r.width, h: r.height, left: r.left, right: r.right, shown: el ? shown(el) : false, boxed: boxed(f),
      label: (s ? s.getAttribute('aria-label') || (s.querySelector('title') || {}).textContent : im ? im.alt : '') || '', role: s ? s.getAttribute('role') : im ? 'img' : '' };
    if (im) { fig.loaded = im.complete && im.naturalWidth > 0; fig.sized = im.hasAttribute('width') && im.hasAttribute('height'); }
    if (s) {
      const sr = s.getBoundingClientRect();
      fig.text = q('text, tspan, textPath', s).filter((t) => [...t.childNodes].some((c) => c.nodeType === 3 && c.data.trim())).map((t) => {
        const m = t.getScreenCTM(), k = m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 0, b = t.getBoundingClientRect();
        return { px: parseFloat(css(t).fontSize) * k, word: t.textContent.trim().slice(0, 12), inside: b.left >= sr.left - 2 && b.right <= sr.right + 2 && b.top >= sr.top - 2 && b.bottom <= sr.bottom + 2 };
      });
    }
    return fig;
  });

  // tables: in a box, with their lines
  out.tables = q('table').filter((t) => !t.closest('svg')).map((t) => {
    const box = t.closest('.table-wrap'), br = box ? box.getBoundingClientRect() : null;
    const cells = q('th, td', t).filter((c) => c.closest('table') === t && shown(c));
    const line = (c, side) => { const s = css(c); return parseFloat(s[`border${side}Width`]) >= 1 && s[`border${side}Style`] !== 'none' && Math.abs(lum(rgb(s[`border${side}Color`])) - lum(ground(c))) > 0.015; };
    const noLine = cells.filter((c) => !line(c, 'Right'));
    const firsts = q('tr', t).filter((r) => r.closest('table') === t).map((r) => r.firstElementChild).filter(Boolean);
    const ts = css(t), leftLine = (parseFloat(ts.borderLeftWidth) >= 1 && ts.borderLeftStyle !== 'none') || firsts.every((c) => line(c, 'Left'));
    return { name: t.dataset.table || '', boxed: !!box, scrolls: box ? ['auto', 'scroll'].includes(css(box).overflowX) : false, within: br ? br.left >= -0.5 && br.right <= W + 0.5 : false,
      named: box ? !!(box.getAttribute('aria-label') || box.getAttribute('aria-labelledby')) && box.getAttribute('role') === 'region' && box.tabIndex === 0 : false,
      cells: cells.length, noLine: noLine.length, noLineAt: noLine.slice(0, 3).map(desc), leftLine };
  });

  // rows of panels, status marks
  out.rows = q('.row1, .row2, .row3, .row4').map((e) => ({ kind: [...e.classList].find((c) => /^row[1-4]$/.test(c)), cols: css(e).gridTemplateColumns.split(' ').filter(Boolean).length, figs: q('.fig', e).length }));
  out.tags = q('.tag').map((e) => ({ kinds: ['proved', 'computed', 'observed', 'open'].filter((k) => e.classList.contains(k)), word: e.textContent.trim().toLowerCase() }));

  // links, ids, e-mail
  out.links = q('a[href]').filter((a) => !a.closest('svg')).map((a) => ({ raw: a.getAttribute('href'), href: a.href }));
  out.anchorsMissing = out.links.filter((l) => l.raw.startsWith('#')).filter((l) => { let id = ''; try { id = decodeURIComponent(l.raw.slice(1)); } catch { /* */ } return !id || !document.getElementById(id); }).map((l) => l.raw);
  const seen = new Map();
  for (const e of q('[id]')) seen.set(e.id, (seen.get(e.id) || 0) + 1);
  out.dupIds = [...seen].filter(([, n]) => n > 1).map(([id, n]) => `${id} ×${n}`).slice(0, 8);
  out.email = [...new Set((document.body.innerText.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || []))].slice(0, 3).concat(out.links.filter((l) => /^mailto:/i.test(l.raw)).map((l) => l.raw));

  // contrast, taps, hover, scripts
  const textEls = [...new Set(texts.map((t) => t.parentElement))].filter((e) => !e.closest('svg, script, style, noscript, title, head') && shown(e));
  out.contrast = textEls.map((e) => ({ c: contrast(e), at: desc(e) })).sort((a, b) => a.c - b.c).slice(0, 3);
  out.taps = q('nav a, footer a, summary').filter(shown).map((e) => ({ h: e.getBoundingClientRect().height, at: desc(e) }));
  const hover = [];
  const walk = (rules) => {
    for (const r of rules) {
      if (r.selectorText && r.selectorText.includes(':hover')) {
        const p = ['display', 'visibility', 'opacity', 'content', 'max-height', 'height', 'width', 'transform', 'clip-path', 'clip'].find((k) => r.style && r.style.getPropertyValue(k));
        if (p) hover.push(`${r.selectorText} { ${p} }`);
      }
      if (r.cssRules && r.cssRules.length) walk(r.cssRules);
    }
  };
  for (const sh of document.styleSheets) { try { walk(sh.cssRules); } catch { /* a sheet from another origin */ } }
  out.hoverOnly = hover.slice(0, 5);
  out.scripts = document.scripts.length;
  out.handlers = q('*').filter((e) => [...e.attributes].some((a) => /^on/i.test(a.name))).length;
  return out;
}

// every table's box that is narrower than its table: scrolled, then put back (runs in the browser)
function scrollBoxes() {
  const de = document.documentElement, out = [];
  for (const box of document.querySelectorAll('.table-wrap')) {
    const over = box.scrollWidth - box.clientWidth;
    if (over <= 1) continue;
    box.scrollLeft = 0;
    const b = box.getBoundingClientRect(), port = b.left + box.clientLeft;
    const cells = [...box.querySelectorAll('td, th')].filter((c) => !c.classList.contains('stick') && !c.classList.contains('spans') && c.getBoundingClientRect().width > 0);
    const mover = cells[cells.length - 1], sticks = [...box.querySelectorAll('.stick')], keeps = [...box.querySelectorAll('.keep-left')];
    const x0 = mover ? mover.getBoundingClientRect().left : 0, pageWidth = de.scrollWidth;
    box.scrollLeft = Math.min(over, 240);
    const by = box.scrollLeft;
    out.push({
      name: (box.querySelector('table') || { dataset: {} }).dataset.table || '', over, by, moved: mover ? x0 - mover.getBoundingClientRect().left : null,
      sticks: sticks.length, stickOff: sticks.length ? Math.max(...sticks.map((c) => Math.abs(c.getBoundingClientRect().left - port))) : 0,
      keeps: keeps.length, keepOut: keeps.filter((k) => { const r = k.getBoundingClientRect(); return r.left < port - 0.5 || r.right > b.right + 0.5; }).length,
      pageStill: scrollX === 0 && de.scrollWidth === pageWidth,
    });
    box.scrollLeft = 0;
  }
  return out;
}

// ---- links within the site: fetched (a local build: the site is docs/, served here) ------------------------------
async function followLinks(links, pageUrl, local) {
  const res = { internal: 0, external: 0, fetched: 0, bad: [] }, cache = new Map(), page = new URL(pageUrl);
  page.hash = '';
  for (const l of links) {
    if (l.raw.startsWith('#')) continue; // (an anchor on the page: looked for in the page)
    if (/^(?:mailto|tel|javascript|data):/i.test(l.raw)) { res.bad.push(`${l.raw.slice(0, 40)}: not a link to a page`); continue; }
    let u;
    try { u = new URL(l.href); } catch { res.bad.push(`${l.raw}: not an address`); continue; }
    if (!u.href.startsWith(SITE) && u.origin !== page.origin) { res.external++; continue; }
    res.internal++;
    const target = new URL(local && u.href.startsWith(SITE) ? local + u.href.slice(SITE.length) : u.href);
    let frag = '';
    try { frag = decodeURIComponent(target.hash.slice(1)); } catch { /* */ }
    target.hash = '';
    if (target.href === page.href) continue; // (the page itself)
    let got = cache.get(target.href);
    if (!got) {
      got = await fetch(target.href, { redirect: 'follow', signal: AbortSignal.timeout(20000) })
        .then(async (r) => ({ status: r.status, html: /html/.test(r.headers.get('content-type') || '') ? await r.text() : '' }))
        .catch((e) => ({ status: 0, err: e.message }));
      cache.set(target.href, got);
      res.fetched++;
    }
    if (!(got.status >= 200 && got.status < 400)) { res.bad.push(`${l.raw} -> ${got.status || got.err}`); continue; }
    // (#k=3333 is a state of a page, not an element; #x is an element)
    if (frag && /^[A-Za-z][\w:.-]*$/.test(frag) && got.html && !new RegExp(`\\s(?:id|name)\\s*=\\s*["']?${frag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:["'\\s>])`).test(got.html)) res.bad.push(`${l.raw}: no element #${frag} there`);
  }
  return res;
}

// ---- the runs ----------------------------------------------------------------------------------------------------
async function loadPlaywright() {
  const tries = [process.env.PLAYWRIGHT_MJS && pathToFileURL(process.env.PLAYWRIGHT_MJS).href, 'playwright',
    pathToFileURL(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')).href].filter(Boolean);
  for (const t of tries) { try { return await import(t); } catch { /* the next */ } }
  throw new Error('no Playwright found: set PLAYWRIGHT_MJS to its index.mjs');
}
const RUNS = [
  { name: 'desktop', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, cols: { row1: 1, row2: 2, row3: 3, row4: 4 } },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, cols: { row1: 1, row2: 1, row3: 1, row4: 2 } },
];
let failed = 0, passed = 0;
const failures = [], measured = {};
const ok = (cond, what, got) => {
  if (cond) { passed++; return; }
  failed++;
  const line = what + (got === undefined || got === '' ? '' : ' — ' + (typeof got === 'string' ? got : JSON.stringify(got)));
  failures.push(line);
  console.log('FAIL ' + line);
};
const r1 = (v) => Math.round(v * 10) / 10;

const server = opt.url ? null : http.createServer(serve);
if (server) await new Promise((r) => server.listen(0, '127.0.0.1', r));
const LOCAL = server ? `http://127.0.0.1:${server.address().port}/` : null;
const address = opt.url || `${LOCAL}${SLUG}/`;
const { chromium } = await loadPlaywright();
const browser = await chromium.launch(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN, headless: true } : { channel: 'chrome', headless: true });
let links = null, pageUrl = address;
try {
  if (!opt.url) {
    const figDir = path.join(DIR, 'figures'), files = fs.existsSync(figDir) ? fs.readdirSync(figDir).map((f) => fs.statSync(path.join(figDir, f)).size) : [];
    const weight = fs.statSync(path.join(DIR, 'index.html')).size + files.reduce((s, v) => s + v, 0);
    ok(weight <= MAX, `the page and its pictures within ${MAX.toLocaleString('en-US')} bytes`, weight);
    measured.weight = weight;
  }
  for (const run of RUNS) {
    const at = `${run.name}: `;
    const ctx = await browser.newContext({ viewport: run.viewport, deviceScaleFactor: run.deviceScaleFactor, isMobile: run.isMobile, hasTouch: run.hasTouch, colorScheme: 'light' });
    const page = await ctx.newPage(), errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
    page.on('pageerror', (e) => errs.push('page error: ' + e.message.slice(0, 160)));
    page.on('requestfailed', (r) => errs.push(`request failed: ${r.url().slice(0, 100)} (${(r.failure() || {}).errorText})`));
    page.on('response', (r) => { if (r.status() >= 400) errs.push(`${r.status()} for ${r.url().slice(0, 100)}`); });
    await page.goto(address, { waitUntil: 'load', timeout: 60000 });
    // (inside the Spacesheep viewer the page is in a frame of its own origin)
    let doc = page.mainFrame();
    for (let i = 0; i < 40 && SPACESHEEP; i++) { const f = page.frames().find((x) => /spacesheep\.app/.test(x.url())); if (f) { doc = f; break; } await page.waitForTimeout(250); }
    await doc.waitForSelector('h1', { timeout: 30000 });
    // every <details> open (what is in them is checked too); down the page once, so that lazy pictures load
    await doc.evaluate(async () => {
      for (const d of document.querySelectorAll('details')) d.open = true;
      for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); }
      scrollTo(0, 0);
      const wait = Promise.all([...document.images].map((im) => (im.complete ? null : new Promise((r) => { im.addEventListener('load', r); im.addEventListener('error', r); }))));
      await Promise.race([wait, new Promise((r) => setTimeout(r, 15000))]);
      await document.fonts.ready;
    });
    const m = await doc.evaluate(measure);
    m.boxes = await doc.evaluate(scrollBoxes);

    // each panel: not covered, and not blank (from a screenshot of it)
    const figs = doc.locator('.fig'), nFigs = await figs.count();
    m.ink = [];
    m.covered = [];
    for (let i = 0; i < nFigs; i++) {
      const f = figs.nth(i);
      try {
        await f.scrollIntoViewIfNeeded({ timeout: 5000 });
        const hidden = await f.evaluate((e) => { const r = e.getBoundingClientRect(); return [[0.5, 0.5], [0.3, 0.3], [0.7, 0.7]].filter(([a, b]) => { const hit = document.elementFromPoint(r.left + a * r.width, r.top + b * r.height); return !(hit && e.contains(hit)); }).length; });
        if (hidden) m.covered.push(m.figs[i].name || `panel ${i + 1}`);
        m.ink.push(inkOf(decodePng(await f.screenshot({ timeout: 10000 }))));
      } catch (e) { m.ink.push(0); m.covered.push(`${m.figs[i] ? m.figs[i].name : i + 1} (${e.message.split('\n')[0].slice(0, 80)})`); }
    }
    await doc.evaluate(() => scrollTo(0, 0));

    // ---- the checks
    ok(m.title.startsWith(TITLE) && m.h1.length === 1, at + `a title (${TITLE}) and one h1`, [m.title, m.h1]);
    ok(!!m.lang, at + 'the page says its language (<html lang>)');
    ok(errs.length === 0, at + 'nothing in the console, no failed request', errs.slice(0, 4));
    ok(!run.isMobile || m.innerWidth === run.viewport.width, at + `laid out ${run.viewport.width} px wide (the viewport meta)`, m.innerWidth);
    ok(m.scrollWidth <= m.width && m.scrollX === 0, at + 'the page does not scroll sideways', { scrollWidth: m.scrollWidth, width: m.width, scrollX: m.scrollX });
    ok(m.pastEdge.length === 0, at + 'nothing past the edges of the page (outside a box that scrolls)', m.pastEdge);
    ok(m.readingPx === null || m.readingPx >= READ_PX, at + `reading text ${READ_PX} px or more`, m.readingPx);
    ok(m.leastText.px >= LEAST_PX, at + `no text under ${LEAST_PX} px`, m.leastText);
    if (want) {
      ok(m.figs.length === want.figs.length, at + `a panel for each of the ${want.figs.length} FIG slots`, m.figs.length);
      const names = m.figs.map((f) => f.name).join(' ');
      ok(names === want.figs.join(' '), at + 'the panels are the slots\' figures, in their order', names === want.figs.join(' ') ? '' : { page: names.slice(0, 200), source: want.figs.join(' ').slice(0, 200) });
      const missing = want.tables.filter((t) => !m.tables.some((x) => x.name === t));
      ok(missing.length === 0, at + `a table for each of the ${want.tables.length} TABLE slots`, missing);
    }
    ok(m.slotText.length === 0 && m.slotComments.length === 0, at + 'every slot filled (no {{…}} or slot comment left)', [...m.slotText, ...m.slotComments]);
    ok(m.texText.length === 0 && m.texAttr.length === 0 && !m.texTitle, at + 'no \\( \\) \\[ \\] left (text, attributes, title)', [...m.texText, ...m.texAttr]);
    ok(m.oddText.length === 0, at + 'no NaN or [object Object] in the text', m.oddText);
    ok(m.formulasEmpty === 0 && (m.formulas === 0 || m.glyphTable) && m.glyphsMissing === 0, at + `every formula typeset (${m.formulas}), its glyphs found`, { empty: m.formulasEmpty, glyphTable: m.glyphTable, glyphsMissing: m.glyphsMissing });
    const badFig = m.figs.filter((f) => f.kind === 'none' || !f.shown || f.w < PANEL_PX || f.h < PANEL_PX || (!f.boxed && (f.left < -0.5 || f.right > m.width + 0.5)) || (f.kind === 'img' && !(f.loaded && f.sized)));
    ok(badFig.length === 0, at + `every panel shown, ${PANEL_PX} px or more, within the page, a picture loaded and sized`, badFig.slice(0, 4).map((f) => ({ name: f.name, kind: f.kind, shown: f.shown, w: r1(f.w), loaded: f.loaded, sized: f.sized })));
    // ("Picture: name" is what build.mjs writes for a picture whose facts give no alt)
    const undescribed = m.figs.filter((f) => f.label.trim().length < 20 || /^Picture: [a-z0-9-]+$/.test(f.label.trim()) || f.role !== 'img');
    ok(undescribed.length === 0, at + 'every panel described (role img, 20 characters or more)', undescribed.slice(0, 4).map((f) => [f.name, f.label.slice(0, 30)]));
    ok(m.covered.length === 0, at + 'no panel covered by something else', m.covered.slice(0, 4));
    const blank = m.figs.map((f, i) => [f.name, m.ink[i]]).filter(([, v]) => !(v >= INK));
    ok(blank.length === 0, at + `no panel blank (${INK * 100} % of its pixels or more inked)`, blank.slice(0, 4).map(([n, v]) => [n, r1(v * 100) + ' %']));
    const words = m.figs.flatMap((f) => (f.text || []).map((t) => ({ ...t, fig: f.name })));
    const small = words.filter((t) => t.px < TEXT_PX), outside = words.filter((t) => !t.inside);
    ok(small.length === 0, at + `text inside a drawing ${TEXT_PX} px or more as shown`, small.slice(0, 4).map((t) => [t.fig, t.word, r1(t.px)]));
    ok(outside.length === 0, at + 'text inside a drawing stays inside it', outside.slice(0, 4).map((t) => [t.fig, t.word]));
    const unboxed = m.tables.filter((t) => !t.boxed || !t.scrolls || !t.within || !t.named);
    ok(unboxed.length === 0, at + 'every table in a named box of its own that scrolls sideways, within the page', unboxed.map((t) => ({ name: t.name, boxed: t.boxed, scrolls: t.scrolls, within: t.within, named: t.named })));
    const lineless = m.tables.filter((t) => t.noLine || !t.leftLine);
    ok(lineless.length === 0, at + 'every cell keeps its column line', lineless.map((t) => ({ name: t.name, cellsWithout: t.noLine, of: t.cells, at: t.noLineAt, leftLine: t.leftLine })));
    const badBox = m.boxes.filter((b) => !(b.pageStill && b.moved !== null && Math.abs(b.moved - b.by) <= 1 && b.stickOff <= 1.5 && b.keepOut === 0));
    ok(badBox.length === 0, at + 'a table wider than its box scrolls in it: the page stays, the first column and a family\'s name stay in sight, the rest moves', badBox);
    const badRows = m.rows.filter((r) => r.cols !== run.cols[r.kind]);
    ok(badRows.length === 0, at + `rows of panels: ${Object.values(run.cols).join(', ')} columns for row1 to row4`, badRows);
    const badTags = m.tags.filter((t) => t.kinds.length !== 1 || t.word !== t.kinds[0]);
    ok(badTags.length === 0, at + 'every status mark is proved, computed, observed or open, and says it', badTags.slice(0, 4));
    ok(m.anchorsMissing.length === 0, at + 'every anchor on the page (#…) names an element', m.anchorsMissing);
    ok(m.dupIds.length === 0, at + 'no id twice', m.dupIds);
    ok(m.email.length === 0, at + 'no e-mail address', m.email);
    ok(m.contrast.length === 0 || m.contrast[0].c >= CONTRAST, at + `contrast ${CONTRAST} to 1 or more`, m.contrast.map((c) => [r1(c.c), c.at]));
    const lowTaps = m.taps.filter((t) => t.h < TAP);
    ok(!run.isMobile || lowTaps.length === 0, at + `the links of the contents and the foot ${TAP} px tall or more`, lowTaps.slice(0, 4).map((t) => [r1(t.h), t.at]));
    ok(m.hoverOnly.length === 0, at + 'nothing shown only on hover', m.hoverOnly);
    ok(!!opt.url || (m.scripts === 0 && m.handlers === 0), at + 'the page runs no script', { scripts: m.scripts, handlers: m.handlers });

    const minText = words.length ? Math.min(...words.map((t) => t.px)) : null, minInk = m.ink.length ? Math.min(...m.ink) : null;
    console.log(`${run.name}: ${m.figs.length} panels (least ink ${minInk === null ? '-' : r1(minInk * 100) + ' %'}${minText === null ? '' : `, least text in a drawing ${r1(minText)} px`}), ${m.formulas} formulas, ${m.tables.length} tables (${m.boxes.length} scroll in their box at this width), rows ${m.rows.map((r) => `${r.kind}:${r.cols}`).join(' ') || '-'}, ${m.tags.length} status marks, least contrast ${m.contrast.length ? r1(m.contrast[0].c) : '-'}, least text ${m.leastText.px} px`);

    if (opt.shots) {
      fs.mkdirSync(opt.shots, { recursive: true });
      // (this width's pictures of an earlier run go first: a shorter page leaves fewer screens)
      for (const f of fs.readdirSync(opt.shots)) if (new RegExp(`^${run.name}(?:-\\d\\d|-full|-table-scrolled)?\\.png$`).test(f)) fs.unlinkSync(path.join(opt.shots, f));
      const height = await doc.evaluate(() => document.documentElement.scrollHeight);
      if (!SPACESHEEP && height * run.deviceScaleFactor <= 16000) await page.screenshot({ path: path.join(opt.shots, `${run.name}-full.png`), fullPage: true });
      if (!SPACESHEEP) {
        for (let y = 0, k = 1; y < height; y += run.viewport.height, k++) {
          await doc.evaluate((v) => scrollTo(0, v), y);
          await page.screenshot({ path: path.join(opt.shots, `${run.name}-${String(k).padStart(2, '0')}.png`) });
        }
        await doc.evaluate(() => scrollTo(0, 0));
      } else await page.screenshot({ path: path.join(opt.shots, `${run.name}.png`) });
      const wide = doc.locator('.table-wrap').filter({ has: doc.locator('table') });
      for (let i = 0, n = await wide.count(); i < n; i++) {
        const box = wide.nth(i);
        if (!(await box.evaluate((b) => b.scrollWidth - b.clientWidth > 1))) continue;
        await box.scrollIntoViewIfNeeded();
        await box.evaluate((b) => { b.scrollLeft = Math.round((b.scrollWidth - b.clientWidth) * 0.5); });
        await box.screenshot({ path: path.join(opt.shots, `${run.name}-table-scrolled.png`) });
        await box.evaluate((b) => { b.scrollLeft = 0; });
        break;
      }
    }
    if (run.name === 'desktop') { links = m.links; pageUrl = m.base; }
    measured[run.name] = m;
    await ctx.close();
  }
  // ---- links within the site (the same at both widths)
  if (links) {
    const l = await followLinks(links, pageUrl, LOCAL);
    ok(l.bad.length === 0, `links: every link within the site leads to a page that is there (${l.internal} links, ${l.fetched} pages fetched; ${l.external} off the site, not followed)`, l.bad.slice(0, 6));
    measured.links = l;
    console.log(`links: ${l.internal} within the site (${l.fetched} pages fetched${LOCAL ? ' from docs/' : ''}), ${l.external} off the site`);
  }
} finally {
  await browser.close();
  if (server) server.close();
}
if (opt.json) fs.writeFileSync(path.resolve(opt.json), JSON.stringify({ address: opt.url || 'the local build', dir: opt.url ? null : DIR, passed, failed, failures, measured }, null, 2) + '\n');
console.log(`${passed} checks passed, ${failed} failed (${opt.url || `the local build in ${path.relative(process.cwd(), DIR) || DIR}`})`);
process.exit(failed ? 1 : 0);
