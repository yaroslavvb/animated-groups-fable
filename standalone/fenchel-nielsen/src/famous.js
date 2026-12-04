// famous.js — the famous ones, to browse and to choose.
//
// His ask, Thu 3 Dec 2026: "in the box where I enter the Orbifold notation, the last icon should be instead of
// infinity symbol. I can get rid of it; it should be something that gives me a pops-up widget where I can browse to
// select the famous groups. This should be something that should be easy to use on the phone. So maybe ... the user
// can select a category and then drill down into finer categories. Here's the list of famous groups I want to
// include. If it's not implemented, leave it there and tree still have the entry for the not-implemented ones."
// The list is his showcase, Famous Orbifolds & Symmetry Groups (famous-data.js is made from its data file).
//
// And his ask of Fri 4 Dec 2026, of the lists of words that first sheet was: "redo the catalog button to get rid of
// words. The "categories" should be larger (need 2 tier rather than 3 tier depth). Top level category should look
// like a bag/collection of icons. And the choice interface should be more futuristic/toy-like not the current flat
// list. And after after picking the category the list should just be just orbifold symbols, arranged in a pleasing
// manner. Both choices should be two-dimensional. The first choice chooses the category (custom label, non-words),
// and the second choice chooses the item within the category (orbifold symbols)."
//
// So the book at the field's end opens a sheet with no word in it, and two steps:
//   1. the kinds, each a bag: a tray that holds a few of its groups' symbols round a sign of its own (a globe for
//      the spheres, a strip for the friezes, bricks for the wallpapers ...), the seven of them in centered rows;
//   2. the groups of the bag that was tapped, each a key with its symbol and nothing else, laid in rows, a family
//      of the list after another (the finer kinds of the first sheet: they are no step any more, only the rows).
// A tap on a key puts that group on the page and shuts the sheet. The arrow at the sheet's head leads back to the
// bags. The group on the page has its key filled, and its bag is the stronger one: said by colour. One the page
// does not draw (today there is none) keeps its place, faint, and a tap opens where it is shown. Whether a group
// opens here is asked of the page's own reader (`read`), so the list is never ahead of the page, nor behind it.
// The names are still there for a screen reader (aria-label), which has no picture to go by.
//
// famousTree, peekOf, rowsOf and the measures are pure (the tests ask them without a page); createFamous is the sheet.

import { FAMOUS } from './famous-data.js';
import { sigTextOf as canonicalSigTextOf } from './signature.js';

/** The showcase: every entry has a card there, opened by #id=<its id>. */
export const SHOWCASE = 'https://yaroslavvb.github.io/animated-groups-fable/famous-orbifolds.html';
/** Two features, two handles: it draws the spheres, the flat ones and the friezes, still, at #k=<its key>. */
export const TWO_FEATURES = 'https://yaroslavvb.github.io/animated-groups-fable/two-features-two-handles.html';

/** Why this page does not draw an entry, by the code its data carries (tools/build-famous.mjs, whyOf). */
export const WHY = {
  sphere: 'It lives on the sphere. This page draws hyperbolic surfaces, and of the flat ones 2222.',
  frieze: 'It is flat: a frieze, a strip. This page draws hyperbolic surfaces, and of the flat ones 2222.',
  flat: 'It is flat. Of the flat ones this page draws 2222 only.',
  bad: 'A bad orbifold: no pattern has it for its symmetry, on the sphere, in the plane or in the hyperbolic plane.',
  big: 'It has an order of ten or more. The page reads one digit an order: 2 to 9, or ∞.',
  half: 'Its mirrors end at open funnels. The page has no such end.',
  cross: 'It has a crosscap. Crosscaps are not built here.',
  polygon: 'A mirror with corners, on a surface of fewer than three features: there is no neck to cut round.',
  cylinder: 'A cylinder round one closed geodesic: there is nothing to cut it into.',
  many: 'It has more than eight features (a handle counts two).',
};

const sentence = (t) => { const s = String(t || '').trim(); return s ? s[0].toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.') : ''; };

/**
 * The tree the sheet shows. `read(ascii)` is the page's reader: { text } (the signature as the page writes it) where
 * the page opens that surface, { error } where it does not. Every entry of the list is in the tree; each has
 *   live  the page opens it;   text  its signature as the page writes it (live ones);   why  a sentence (the others).
 * Returns { cats: [{ id, title, badge, n, live, subs: [{ id, title, about, n, live, entries }], entries }], entries,
 * n, live }: a kind's `subs` are its families, the rows its groups are laid in; its `entries` are all its groups.
 */
export function famousTree(read, data = FAMOUS) {
  const entries = data.entries.map((e) => {
    const r = read(e.ascii), live = !!(r && r.text);
    return { ...e, live, text: live ? r.text : '', why: live ? '' : WHY[e.why] || sentence(r && r.error) || 'This page does not draw it.' };
  });
  const cats = data.categories.map((c) => {
    const subs = c.subs.map((s) => {
      const list = entries.filter((e) => e.cat === c.id && e.sub === s.id);
      return { ...s, entries: list, n: list.length, live: list.filter((e) => e.live).length };
    });
    return { id: c.id, title: c.title, badge: c.badge, subs, entries: subs.flatMap((s) => s.entries), n: subs.reduce((a, s) => a + s.n, 0), live: subs.reduce((a, s) => a + s.live, 0) };
  });
  return { cats, entries, n: entries.length, live: entries.filter((e) => e.live).length };
}

/**
 * A signature as the page writes it, from what its reader returns ({ orders, handles, mirrors, funnels, cross,
 * halfFunnels, trivial }): delegates directly to signature.js's canonical sigTextOf so the key of the group on the
 * page is found for all 99 geometric famous entries (including 1, 23(13), 23(30), *|*|*, 333×, ∞ff, 22*∞).
 */
export function sigTextOf(r) {
  return canonicalSigTextOf(r);
}

// ---------------------------------------------------------------------------------------------- the look of a kind
/**
 * A kind's own colour (a hue, in degrees) and its sign, the picture that stands for it where the first sheet had its
 * name. A family of the kind is that hue turned a little further (FAMILY_TURN), so its rows shade into one another.
 */
export const LOOKS = {
  spherical: { hue: 212, sign: 'globe' },
  friezes: { hue: 258, sign: 'strip' },
  wallpapers: { hue: 140, sign: 'bricks' },
  'hyperbolic-triangles': { hue: 22, sign: 'triangle' },
  'modular-cusped': { hue: 312, sign: 'modular' },
  'funnels-schottky': { hue: 44, sign: 'flare' },
  'surfaces-moduli': { hue: 182, sign: 'torus' },
};
export const FAMILY_TURN = 14;
/** The look of a kind; one the table does not know (the list has grown) gets the page's own green and a plain sign. */
export const lookOf = (id) => LOOKS[id] || { hue: 174, sign: 'dots' };

/** How light a colour is to the eye, 0 to 1 (the relative luminance of hsl(hue, sat, light); sat and light 0 to 1). */
export function luminance(hue, sat, light) {
  const c = (1 - Math.abs(2 * light - 1)) * sat, hh = ((((hue % 360) + 360) % 360) / 60), x = c * (1 - Math.abs((hh % 2) - 1)), m0 = light - c / 2;
  const [r, g, b] = hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x];
  const lin = (v) => { const u = v + m0; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
/**
 * The lightness (a percentage, 0 to 100) at which a hue is filled where white stands on it: the filled key of the
 * group on the page, a sign's disc. A green or a yellow is far lighter to the eye than a blue of the same
 * lightness, so one number for all would leave white letters unread on some: each hue gets the lightness at which
 * its luminance is `lum` (white on it is then 4.7 to 1, or more where the hue is dark), and no more than 56, where
 * a colour goes pale. (page.css fills from 5 % above this lightness to 5 % below it, so the letters, in the middle,
 * stand on this one; sat is its --f-on-s.)
 */
export function deepOf(hue, sat = 0.74, lum = 0.17) {
  let lo = 0.1, hi = 0.56;
  for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (luminance(hue, sat, mid) < lum) lo = mid; else hi = mid; }
  return Math.round(lo * 1000) / 10;
}
/**
 * How a hue is filled, in the light theme: { light, ink }, both lightnesses in per cent. Most hues are filled as
 * deep as white letters need (deepOf; ink 100, white). A yellow that deep is mud, an olive or a brown: the yellows,
 * amber to lime (30 to 100 degrees), are filled bright instead, and their letters are dark (ink 12).
 */
export function fillOf(hue) {
  const h = ((hue % 360) + 360) % 360;
  return h >= 30 && h <= 100 ? { light: 50, ink: 12 } : { light: deepOf(h), ink: 100 };
}

/**
 * The signs, drawn in a square of 24 with a round pen: each a list of shapes, [tag, attributes].
 *   globe     a sphere, its equator and a meridian;
 *   strip     a band with the same mark again and again;
 *   bricks    a wall, the rows set off by half a brick;
 *   triangle  the disc, and in it a triangle whose sides bend inwards;
 *   modular   the modular surface's piece of the half-plane: the unit circle on the line, and the two upright
 *             sides that rise from it;
 *   flare     a tube that flares open at both ends, the surface of two funnels;
 *   torus     a surface with a handle;
 *   dots      (a kind the table does not know).
 */
export const SIGNS = {
  globe: [['circle', { cx: 12, cy: 12, r: 8.6 }], ['ellipse', { cx: 12, cy: 12, rx: 3.7, ry: 8.6 }], ['path', { d: 'M3.4 12h17.2' }]],
  strip: [['path', { d: 'M2.6 6.6h18.8M2.6 17.4h18.8' }], ['path', { d: 'M4.9 9.6 7.7 12 4.9 14.4M10.6 9.6 13.4 12 10.6 14.4M16.3 9.6 19.1 12 16.3 14.4' }]],
  bricks: [['rect', { x: 3.4, y: 3.4, width: 17.2, height: 17.2, rx: 2.6 }], ['path', { d: 'M3.4 9.13h17.2M3.4 14.87h17.2M12 3.4v5.73M7.7 9.13v5.74M16.3 9.13v5.74M12 14.87v5.73' }]],
  triangle: [['circle', { cx: 12, cy: 12, r: 8.8 }], ['path', { d: 'M12 6.3Q11.3 11.5 7 15.3Q12 13.5 17 15.3Q12.7 11.5 12 6.3Z' }]],
  modular: [['path', { d: 'M2.6 19.4h18.8' }], ['path', { d: 'M4.2 19.4a7.8 7.8 0 0 1 15.6 0' }], ['path', { d: 'M8.1 12.6V3.4M15.9 12.6V3.4' }]],
  flare: [['ellipse', { cx: 12, cy: 4.6, rx: 6.6, ry: 1.9 }], ['path', { d: 'M5.4 4.6C9.4 9.4 9.4 14.6 5.4 19.4M18.6 4.6C14.6 9.4 14.6 14.6 18.6 19.4' }], ['path', { d: 'M5.4 19.4a6.6 1.9 0 0 0 13.2 0' }]],
  torus: [['ellipse', { cx: 12, cy: 12, rx: 9, ry: 5.9 }], ['path', { d: 'M7.3 11.1Q12 15.1 16.7 11.1' }], ['path', { d: 'M9.1 12.4Q12 9.9 14.9 12.4' }]],
  dots: [['path', { d: 'M6.5 6.5h.01M12 6.5h.01M17.5 6.5h.01M6.5 12h.01M12 12h.01M17.5 12h.01M6.5 17.5h.01M12 17.5h.01M17.5 17.5h.01' }]],
};

// --------------------------------------------------------------------------------------------- measures of a symbol
/**
 * How wide a symbol is, in digits: ∞ and ○ are wide, a comma and a bar narrow. (A key is a square, and its symbol
 * is set as large as its width lets it be: widthClass says how.)
 */
export function sigWidth(sig) {
  let w = 0;
  for (const ch of String(sig)) w += ch === '∞' ? 1.55 : ch === '○' ? 1.4 : ch === ',' || ch === '|' ? 0.5 : ch === '∗' || ch === '*' ? 0.9 : ch === 'f' ? 0.7 : 1;
  return Math.round(w * 100) / 100;
}
/** The class of a symbol's width, 3 (three digits or fewer: the largest letters) to 8 (the smallest). */
export const widthClass = (sig) => Math.max(3, Math.min(8, Math.ceil(sigWidth(sig) - 0.05)));

/** A bag shows a symbol no wider than this while it has narrower ones to show. */
export const PEEK_WIDE = 5.6;
/**
 * The few groups a bag shows of its kind (`cat`, a kind of the tree): at most `max`, as evenly from its families
 * as they come, each family's first ones, in the list's order; a wide symbol is left for the narrower ones. Each
 * is { entry, k }: k is its family's place among the kind's families.
 */
export function peekOf(cat, max = 8) {
  const fams = cat.subs.map((s, k) => ({ k, fit: s.entries.filter((e) => sigWidth(e.sig) <= PEEK_WIDE), rest: s.entries.filter((e) => sigWidth(e.sig) > PEEK_WIDE), take: 0 }));
  const share = Math.ceil(max / Math.max(1, fams.length));
  let left = max;
  for (const f of fams) { f.take = Math.min(share, f.fit.length, left); left -= f.take; }
  // (a family that had fewer than its share leaves room: the others fill it, in order; then the wide ones)
  for (const f of fams) { const more = Math.min(left, f.fit.length - f.take); f.take += more; left -= more; }
  const out = fams.flatMap((f) => f.fit.slice(0, f.take).map((entry) => ({ entry, k: f.k })));
  for (const f of fams) { for (const entry of f.rest) { if (left <= 0) break; out.push({ entry, k: f.k }); left--; } }
  return out;
}

/**
 * Where a bag's symbols stand: the bag is three by three, its sign in the middle (cell 4), and n symbols take these
 * of the eight cells round it, so that what is left empty is left evenly.
 */
export const CELLS = {
  0: [], 1: [1], 2: [3, 5], 3: [1, 6, 8], 4: [0, 2, 6, 8], 5: [0, 1, 2, 6, 8], 6: [0, 1, 2, 6, 7, 8], 7: [0, 1, 2, 3, 5, 6, 8], 8: [0, 1, 2, 3, 5, 6, 7, 8],
};

/**
 * How a family of n keys is laid in rows of `cols` at most: as few rows as hold it, as even as they can be, a
 * longer one first. 9 in rows of 5 is 5 and 4; 6 is 3 and 3 (and not 5 and 1).
 */
export function rowsOf(n, cols) {
  if (!(n > 0) || !(cols > 0)) return [];
  const rows = Math.ceil(n / cols), base = Math.floor(n / rows), extra = n % rows;
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0));
}

/** The gaps of the sheet's two boards, px (page.css has the same numbers). */
export const GAP = { key: 8, family: 16, bag: 12 };
/**
 * The measures of the bags' board in a room of w by h px: { cols, rows, lines, bagW, bagH, mini }. Two bags a row on
 * a phone held upright, four where the room is wide, laid in centered rows; a bag is as tall as the room lets it be,
 * between 92 and 156 px.
 */
export function bagLayout(w, h, n = 7) {
  const cols = w >= 540 ? 4 : 2;
  const lines = rowsOf(n, cols), rows = Math.max(1, lines.length);
  const bagW = Math.floor((w - GAP.bag * (cols - 1)) / cols);
  const bagH = Math.max(92, Math.min(156, Math.floor((h - GAP.bag * (rows - 1)) / rows)));
  return { cols, rows, lines, bagW, bagH, mini: Math.round(Math.max(10.5, Math.min(15, bagW * 0.078)) * 10) / 10 };
}
/**
 * The measures of a kind's keys in a room of w by h px: { cols, key, lines }. Five keys a row at most on a phone,
 * six or seven where there is room; a key is 78 px at most and 48 at least, and smaller than the width would let it
 * be where the rows would not otherwise fit the height. lines: for each family, its rows' lengths.
 */
export function keyLayout(w, h, families) {
  const cols = w >= 560 ? 7 : w >= 470 ? 6 : 5;
  const lines = families.map((n) => rowsOf(n, cols)), rows = lines.reduce((a, l) => a + l.length, 0);
  const byW = (w - GAP.key * (cols - 1)) / cols;
  const byH = rows ? (h - GAP.key * (rows - 1) - (GAP.family - GAP.key) * Math.max(0, lines.length - 1)) / rows : byW;
  return { cols, lines, key: Math.max(48, Math.min(78, Math.floor(Math.min(byW, byH)))) };
}

// ------------------------------------------------------------------------------------------------------ the sheet
const SVG = 'http://www.w3.org/2000/svg';
const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
/** Tell a thing how its hue is filled (page.css: --on-l, --on-ink). */
const fillFor = (x, hue) => { const f = fillOf(hue); x.style.setProperty('--on-l', f.light + '%'); x.style.setProperty('--on-ink', f.ink + '%'); };
/** A sign, as a picture. */
function signSvg(name) {
  const s = document.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) s.setAttribute(k, v);
  for (const [tag, attrs] of SIGNS[name] || SIGNS.dots) {
    const p = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, String(v));
    s.append(p);
  }
  return s;
}

/**
 * The sheet. els: { dialog, back, close, body, list, at } (page.template.html, #famous; body is the room under the
 * sheet's head, list the board in it, at the place in the head where the open bag's sign stands);
 * opts: read (as for famousTree), current() (the signature on the page, as the page writes it), onChoose(entry)
 * (put it on the page), onOpen() (before the sheet comes up), from (what a closing sheet hands the focus back to).
 */
export function createFamous(els, { read, current = () => '', onChoose, onOpen = null, from = null } = {}) {
  let tree = null, open = false, at = null, focusOn = null, laid = null;
  const dlg = els.dialog, board = els.list;
  const catOf = () => (at ? tree.cats.find((c) => c.id === at) || null : null);
  const items = () => [...board.querySelectorAll('.famous-bag, .famous-tile')];
  /** The room the board has: the body's, less its own padding. */
  const room = () => {
    const cs = getComputedStyle(els.body), px = (v) => parseFloat(v) || 0;
    return { w: els.body.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight), h: els.body.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom) };
  };

  /** A kind: its bag. */
  function bag(c, i, now) {
    const look = lookOf(c.id), b = el('button', 'famous-bag');
    b.type = 'button'; b.dataset.cat = c.id;
    b.style.setProperty('--h0', String(look.hue)); b.style.setProperty('--i', String(i)); fillFor(b, look.hue);
    b.setAttribute('aria-label', `${c.title}: ${c.n} ${c.n === 1 ? 'group' : 'groups'}`);
    const peek = peekOf(c), cells = CELLS[Math.min(8, peek.length)];
    peek.slice(0, 8).forEach(({ entry, k }, j) => {
      const s = el('span', 'famous-mini', entry.sig);
      s.dataset.cell = String(cells[j]); s.dataset.k = String(Math.min(3, k)); s.dataset.w = String(widthClass(entry.sig));
      if (entry.live && entry.text === now) { s.dataset.here = '1'; fillFor(s, look.hue + FAMILY_TURN * Math.min(3, k)); }
      s.setAttribute('aria-hidden', 'true');
      b.append(s);
    });
    const sg = el('span', 'famous-sign'); sg.dataset.cell = '4'; sg.dataset.sign = look.sign; sg.append(signSvg(look.sign));
    b.append(sg);
    if (c.entries.some((e) => e.live && e.text === now)) b.dataset.here = '1';
    return b;
  }
  /** A group: its key. One the page opens is a button; one it does not is a link to where it is shown. */
  function tile(e, i, now) {
    const here = e.live && e.text === now, b = el(e.live ? 'button' : 'a', 'famous-tile', e.sig);
    if (e.live) b.type = 'button';
    else { b.href = e.tf ? TWO_FEATURES + '#k=' + encodeURIComponent(e.tf) : SHOWCASE + '#id=' + encodeURIComponent(e.id); b.target = '_blank'; b.rel = 'noopener'; }
    b.dataset.id = e.id; b.dataset.live = e.live ? '1' : '0'; b.dataset.w = String(widthClass(e.sig));
    b.style.setProperty('--i', String(i));
    if (here) b.setAttribute('aria-current', 'true');
    b.setAttribute('aria-label', `${e.sig}, ${e.name}${here ? ': on the page now' : e.live ? '' : ': not drawn on this page. ' + e.why}`);
    return b;
  }
  /** The board as it stands: the bags, or the keys of one of them. */
  function render() {
    const c = catOf(), now = current(), r = room();
    board.textContent = '';
    els.at.textContent = '';
    dlg.dataset.level = c ? '1' : '0';
    board.dataset.level = c ? '1' : '0';
    if (!c) {
      const L = bagLayout(r.w, r.h, tree.cats.length);
      laid = { level: 0, cols: L.cols };
      board.removeAttribute('data-cat');
      board.style.setProperty('--cols', String(L.cols)); board.style.setProperty('--bag-w', L.bagW + 'px'); board.style.setProperty('--bag-h', L.bagH + 'px'); board.style.setProperty('--mini', L.mini + 'px');
      board.style.removeProperty('--h0'); dlg.style.removeProperty('--h0');
      let i = 0;
      for (const n of L.lines) {
        const row = el('div', 'famous-bag-row');
        for (const x of tree.cats.slice(i, i + n)) row.append(bag(x, i++, now));
        board.append(row);
      }
    } else {
      const look = lookOf(c.id), L = keyLayout(r.w, r.h, c.subs.map((s) => s.n));
      laid = { level: 1, cols: L.cols };
      board.dataset.cat = c.id;
      board.style.setProperty('--h0', String(look.hue)); board.style.setProperty('--tile', L.key + 'px');
      dlg.style.setProperty('--h0', String(look.hue));                       // (the sheet's head glows in the bag's hue)
      els.at.style.setProperty('--h0', String(look.hue)); fillFor(els.at, look.hue); els.at.dataset.sign = look.sign; els.at.append(signSvg(look.sign));
      let i = 0;
      c.subs.forEach((s, k) => {
        const fam = el('div', 'famous-fam'); fam.dataset.fam = s.id; fam.dataset.k = String(Math.min(3, k));
        fillFor(fam, look.hue + FAMILY_TURN * Math.min(3, k));
        let from0 = 0;
        for (const n of L.lines[k]) {
          const line = el('div', 'famous-line');
          for (const e of s.entries.slice(from0, from0 + n)) line.append(tile(e, i++, now));
          from0 += n;
          fam.append(line);
        }
        board.append(fam);
      });
    }
    els.back.hidden = !c;
    els.body.scrollTop = 0;
    // (the focus: the bag a step back came out of, or the group on the page, or its bag, or the first)
    const all = items();
    const want = (focusOn && all.find((b) => b.dataset.cat === focusOn)) || all.find((b) => b.getAttribute('aria-current') === 'true') || all.find((b) => b.dataset.here === '1') || all[0] || els.close;
    focusOn = null;
    if (open && want) { try { want.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ } }
  }
  /** The window has another size: the bags and the keys are measured again, and laid again where their rows change. */
  function relay() {
    if (!open || !tree) return;
    const c = catOf(), r = room();
    if (!c) {
      const L = bagLayout(r.w, r.h, tree.cats.length);
      if (!laid || laid.level !== 0 || laid.cols !== L.cols) { render(); return; }
      board.style.setProperty('--bag-w', L.bagW + 'px'); board.style.setProperty('--bag-h', L.bagH + 'px'); board.style.setProperty('--mini', L.mini + 'px');
    } else {
      const L = keyLayout(r.w, r.h, c.subs.map((s) => s.n));
      if (!laid || laid.level !== 1 || laid.cols !== L.cols) { const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id : null; render(); const b = f && items().find((x) => x.dataset.id === f); if (b) b.focus({ preventScroll: true }); return; }
      board.style.setProperty('--tile', L.key + 'px');
    }
  }
  /** A step out: from a bag's keys to the bags. */
  function back() {
    if (!open || !at) return;
    focusOn = at; at = null;
    render();
  }
  function close() {
    if (!open) return;
    open = false;
    if (typeof dlg.close === 'function' && dlg.open) dlg.close(); else dlg.removeAttribute('open');
    if (from && typeof from.focus === 'function') { try { from.focus({ preventScroll: true }); } catch { /* no matter */ } }
  }
  function show() {
    if (open) return;
    if (!tree) tree = famousTree(read);
    if (onOpen) onOpen();
    // (where it was left; a bag the list no longer has is forgotten)
    if (at && !catOf()) at = null;
    open = true;
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    render();
  }
  /** Go to a bag's keys (a kind's id), or to the bags. */
  function go(cat = null) {
    at = cat || null;
    if (tree && at && !catOf()) at = null;
    if (open) render();
  }
  function press(b) {
    if (b.dataset.cat) { at = b.dataset.cat; render(); return; }
    if (!b.dataset.id) return;
    const e = tree.entries.find((x) => x.id === b.dataset.id);
    if (!e || !e.live) return;                                               // (one the page does not draw is a link: the tap follows it)
    close();
    if (onChoose) onChoose(e);
  }
  board.addEventListener('click', (ev) => { const b = ev.target instanceof Element ? ev.target.closest('.famous-bag, .famous-tile') : null; if (b) press(b); });
  els.back.addEventListener('click', back);
  els.close.addEventListener('click', close);
  // (a tap beside the sheet shuts it: the dialog itself is the ground round the sheet)
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) close(); });
  dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); close(); });
  dlg.addEventListener('close', () => { open = false; });
  // The keys. Both boards have two directions, and the arrows go in them: left and right along a row (and on from
  // its end to the next row), up and down to the nearest in the row above or below. Enter or the space bar presses,
  // as on any button. Backspace is a step out, Escape shuts. Nothing reaches the page.
  dlg.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const all = items(), i = all.indexOf(document.activeElement);
    const to = (b) => { if (b) { b.focus(); if (b.scrollIntoView) b.scrollIntoView({ block: 'nearest' }); } ev.preventDefault(); };
    if (ev.key === 'Escape') { close(); ev.preventDefault(); return; }
    if (ev.key === 'Backspace') { if (at) back(); ev.preventDefault(); return; }
    if (!all.length) return;
    if (ev.key === 'Home') to(all[0]);
    else if (ev.key === 'End') to(all[all.length - 1]);
    else if (ev.key === 'ArrowRight') to(all[i < 0 ? 0 : Math.min(all.length - 1, i + 1)]);
    else if (ev.key === 'ArrowLeft') to(all[i < 0 ? all.length - 1 : Math.max(0, i - 1)]);
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (i < 0) { to(all[ev.key === 'ArrowDown' ? 0 : all.length - 1]); return; }
      // (the rows, by where the things stand; then the nearest of the next row in that direction. Under a row of
      // four keys a row of five has two as near, one to each side: of two as near, by half a pixel, the left one)
      const box = all.map((b) => { const q = b.getBoundingClientRect(); return { b, x: (q.left + q.right) / 2, y: (q.top + q.bottom) / 2, h: q.height }; });
      const me = box[i], down = ev.key === 'ArrowDown';
      const beyond = box.filter((q) => (down ? q.y > me.y + me.h * 0.5 : q.y < me.y - me.h * 0.5));
      if (!beyond.length) { ev.preventDefault(); return; }
      const rowY = beyond.reduce((a, q) => (Math.abs(q.y - me.y) < Math.abs(a - me.y) ? q.y : a), beyond[0].y);
      const row = beyond.filter((q) => Math.abs(q.y - rowY) < me.h * 0.5);
      to(row.reduce((a, q) => (Math.abs(q.x - me.x) < Math.abs(a.x - me.x) - 0.5 ? q : a), row[0]).b);
    }
  });
  // (the page under the sheet keeps still: a wheel or a finger moves the board alone, and only where it has more to show)
  const hold = (ev) => {
    const inBody = ev.target instanceof Element && ev.target.closest('.famous-body');
    if (!inBody || els.body.scrollHeight <= els.body.clientHeight + 1) ev.preventDefault();
  };
  dlg.addEventListener('wheel', hold, { passive: false });
  dlg.addEventListener('touchmove', hold, { passive: false });
  if (typeof window !== 'undefined') window.addEventListener('resize', relay, { passive: true });

  return {
    open: show, close, back, go, relay,
    isOpen: () => open,
    tree: () => { if (!tree) tree = famousTree(read); return tree; },
    /** For the checks: where the sheet stands and what it shows. */
    state: () => ({
      open, level: at ? 1 : 0, cat: at,
      cols: laid ? laid.cols : 0,
      bags: open && !at ? [...board.querySelectorAll('.famous-bag')].map((b) => ({ cat: b.dataset.cat, here: b.dataset.here === '1', sign: (b.querySelector('.famous-sign') || { dataset: {} }).dataset.sign || '', peek: [...b.querySelectorAll('.famous-mini')].map((s) => s.textContent), cells: [...b.querySelectorAll('.famous-mini')].map((s) => Number(s.dataset.cell)) })) : [],
      keys: open && at ? [...board.querySelectorAll('.famous-tile')].map((b) => ({ id: b.dataset.id, live: b.dataset.live === '1', here: b.getAttribute('aria-current') === 'true', text: b.textContent, fam: b.closest('.famous-fam').dataset.fam })) : [],
      lines: open && at ? [...board.querySelectorAll('.famous-line')].map((l) => l.children.length) : [],
    }),
  };
}
