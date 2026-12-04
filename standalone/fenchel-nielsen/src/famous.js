// famous.js — the famous ones, to browse and to choose.
//
// His ask, Thu 3 Dec 2026: "in the box where I enter the Orbifold notation, the last icon should be instead of
// infinity symbol. I can get rid of it; it should be something that gives me a pops-up widget where I can browse to
// select the famous groups. This should be something that should be easy to use on the phone. So maybe ... the user
// can select a category and then drill down into finer categories. Here's the list of famous groups I want to
// include. If it's not implemented, leave it there and tree still have the entry for the not-implemented ones."
// The list is his showcase, Famous Orbifolds & Symmetry Groups (famous-data.js is made from its data file).
//
// The book at the field's end opens a sheet. It shows one list at a time: the kinds; then the finer kinds of one of
// them; then the groups of one of those. A tap goes a step in, the arrow at the sheet's head a step out. A group
// this page draws is put on the page at a tap, and the sheet shuts. One it does not draw stays in its place in the
// list, marked "not yet": a tap says why, and where it can be seen. Whether a group opens here is asked of the
// page's own reader (`read`), so the list is never ahead of the page, nor behind it.
//
// famousTree and the words are pure (the tests ask them without a page); createFamous is the sheet.

import { FAMOUS } from './famous-data.js';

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

/** What the field can be handed: handles, digits 2 to 9, i for ∞, ∗, ×, f. (2,3,13 and ∗|∗|∗ are not: the reader would take 2,3,13 for 2313.) */
const TYPED = /^[oO2-9iI*xXfF]+$/;
const sentence = (t) => { const s = String(t || '').trim(); return s ? s[0].toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.') : ''; };

/** "14, none open here", "9, three open here", "7, all open here" */
export function countText(n, live) {
  return `${n} ${n === 1 ? 'group' : 'groups'}, ${live === 0 ? 'none open here' : live === n ? (n === 1 ? 'it opens here' : 'all open here') : live === 1 ? '1 opens here' : live + ' open here'}`;
}

/**
 * The tree the sheet shows. `read(ascii)` is the page's reader: { text } (the signature as the page writes it) where
 * the page opens that surface, { error } where it does not. Every entry of the list is in the tree; each has
 *   live  the page opens it;   text  its signature as the page writes it (live ones);   why  a sentence (the others).
 * Returns { cats: [{ id, title, badge, n, live, subs: [{ id, title, about, n, live, entries }] }], entries, n, live }.
 */
export function famousTree(read, data = FAMOUS) {
  const entries = data.entries.map((e) => {
    const r = TYPED.test(e.ascii) ? read(e.ascii) : null, live = !!(r && r.text);
    return { ...e, live, text: live ? r.text : '', why: live ? '' : WHY[e.why] || sentence(r && r.error) || 'This page does not draw it.' };
  });
  const cats = data.categories.map((c) => {
    const subs = c.subs.map((s) => {
      const list = entries.filter((e) => e.cat === c.id && e.sub === s.id);
      return { ...s, entries: list, n: list.length, live: list.filter((e) => e.live).length };
    });
    return { id: c.id, title: c.title, badge: c.badge, subs, n: subs.reduce((a, s) => a + s.n, 0), live: subs.reduce((a, s) => a + s.live, 0) };
  });
  return { cats, entries, n: entries.length, live: entries.filter((e) => e.live).length };
}

/**
 * A signature as the page writes it, from what its reader returns ({ orders, handles, mirrors, funnels }): the
 * handles, the cone points, the funnels, then each mirror with its corners (ff∞ is written ∞ff). The same text as
 * model.js's sigText gives of the model made from it (test/famous.test.js holds them together).
 */
export function sigTextOf(r) {
  const ord = (p) => (p === Infinity ? '∞' : String(p));
  return 'o'.repeat(r.handles || 0) + r.orders.map(ord).join('') + 'f'.repeat(r.funnels || 0) + (r.mirrors || []).map((c) => '*' + c.map(ord).join('')).join('');
}

/**
 * A text of the list in pieces, its subscripts apart: the list writes I_h, D_2d, Γ_0(2), Σ_{0,3}. Each piece is
 * { t } (as it stands) or { sub } (set low).
 */
export function parts(text) {
  const out = [], s = String(text), re = /_\{([^}]*)\}|_([0-9A-Za-z]+)/g;
  let at = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > at) out.push({ t: s.slice(at, m.index) });
    out.push({ sub: m[1] !== undefined ? m[1] : m[2] });
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ t: s.slice(at) });
  return out;
}

const SVG = 'http://www.w3.org/2000/svg';
function chevron() {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('class', 'famous-go'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('width', '16'); s.setAttribute('height', '16'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', 'M6 3.5 10.5 8 6 12.5'); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.7'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
  s.append(p);
  return s;
}
const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
/** An element holding a text of the list, its subscripts set low. */
const rich = (tag, cls, text) => { const x = el(tag, cls); for (const p of parts(text)) x.append(p.sub !== undefined ? el('sub', '', p.sub) : p.t); return x; };

/**
 * The sheet. els: { dialog, title, sub, back, close, body, list, foot } (page.template.html, #famous; body is what
 * scrolls, list the rows in it);
 * opts: read (as for famousTree), current() (the signature on the page, as the page writes it), onChoose(entry)
 * (put it on the page), onOpen() (before the sheet comes up), from (what a closing sheet hands the focus back to).
 */
export function createFamous(els, { read, current = () => '', onChoose, onOpen = null, from = null } = {}) {
  let tree = null, open = false, at = { cat: null, sub: null }, told = null, focusOn = null;
  const dlg = els.dialog;
  const catOf = () => (at.cat ? tree.cats.find((c) => c.id === at.cat) || null : null);
  const subOf = () => { const c = catOf(); return c && at.sub ? c.subs.find((s) => s.id === at.sub) || null : null; };
  const rows = () => [...els.list.querySelectorAll('.famous-row')];

  /** A row that leads a step in: a kind, or a finer kind. */
  function stepRow(kind, id, title, lines) {
    const li = el('li', 'famous-item'), b = el('button', 'famous-row');
    b.type = 'button'; b.dataset[kind] = id;
    const main = el('span', 'famous-main');
    main.append(el('span', 'famous-name', title));
    for (const [cls, t] of lines) if (t) main.append(rich('span', cls, t));
    b.append(main, chevron());
    li.append(b);
    return li;
  }
  /** A group's row: its signature, its name, its other names; live, or marked "not yet" with why under it at a tap. */
  function entryRow(e, now) {
    const li = el('li', 'famous-item'), b = el('button', 'famous-row famous-entry');
    b.type = 'button'; b.dataset.id = e.id; b.dataset.live = e.live ? '1' : '0';
    const here = e.live && e.text === now;
    if (here) b.setAttribute('aria-current', 'true');
    const main = el('span', 'famous-main');
    main.append(el('span', 'famous-name', e.name));
    if (e.aka.length) main.append(rich('span', 'famous-aka', e.aka.slice(0, 3).join(' · ')));
    b.append(el('span', 'famous-sig', e.sig), main);
    if (here) b.append(el('span', 'famous-tag famous-here', 'on the page'));
    else if (!e.live) b.append(el('span', 'famous-tag', 'not yet'));
    b.setAttribute('aria-label', `${e.sig}, ${e.name}${here ? ': on the page now' : e.live ? ': put it on the page' : ': not drawn on this page yet'}`);
    li.append(b);
    if (!e.live) {
      b.setAttribute('aria-expanded', String(told === e.id));
      b.setAttribute('aria-controls', 'famous-why-' + e.id);
      const why = el('div', 'famous-why');
      why.id = 'famous-why-' + e.id; why.hidden = told !== e.id;
      why.append(el('p', '', 'Not drawn on this page yet. ' + e.why));
      const links = el('p', 'famous-links');
      if (e.tf) { const a = el('a', '', 'See it in Two features, two handles'); a.href = TWO_FEATURES + '#k=' + encodeURIComponent(e.tf); a.target = '_blank'; a.rel = 'noopener'; links.append(a); }
      { const a = el('a', '', 'What it is'); a.href = SHOWCASE + '#id=' + encodeURIComponent(e.id); a.target = '_blank'; a.rel = 'noopener'; links.append(a); }
      why.append(links);
      li.append(why);
    }
    return li;
  }
  /** The list as it stands: the kinds, the finer kinds of one, or the groups of one of those. */
  function render() {
    const c = catOf(), s = subOf(), now = current();
    els.list.textContent = '';
    if (!c) {
      els.title.textContent = 'Famous orbifolds';
      els.sub.textContent = `${tree.n} groups and surfaces, ${tree.live} of them open here`;
      for (const x of tree.cats) els.list.append(stepRow('cat', x.id, x.title, [['famous-count', x.badge + ' · ' + countText(x.n, x.live)]]));
    } else if (!s) {
      els.title.textContent = c.title;
      els.sub.textContent = c.badge;
      for (const x of c.subs) els.list.append(stepRow('sub', x.id, x.title, [['famous-about', x.about], ['famous-count', countText(x.n, x.live)]]));
    } else {
      els.title.textContent = s.title;
      els.sub.textContent = countText(s.n, s.live);
      for (const e of s.entries) els.list.append(entryRow(e, now));
    }
    els.back.hidden = !c;
    els.back.setAttribute('aria-label', !c ? 'Back' : s && c.subs.length > 1 ? 'Back to ' + c.title : 'Back to the categories');
    els.back.title = els.back.getAttribute('aria-label');
    if (els.foot) els.foot.hidden = !!c;
    dlg.dataset.level = String(!c ? 0 : !s ? 1 : 2);
    els.body.scrollTop = 0;
    // (the focus: the row a step back came out of, or the group on the page, or the first row)
    const all = rows();
    const want = (focusOn && all.find((b) => b.dataset.cat === focusOn || b.dataset.sub === focusOn || b.dataset.id === focusOn)) || all.find((b) => b.getAttribute('aria-current') === 'true') || all[0] || els.close;
    focusOn = null;
    if (open && want) { try { want.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ } if (want.scrollIntoView && want !== all[0]) want.scrollIntoView({ block: 'nearest' }); }
  }
  /** A step out: from the groups to the finer kinds, from those to the kinds (a kind with one finer kind: straight to the kinds). */
  function back() {
    if (!open || !at.cat) return;
    told = null;
    const c = catOf();
    if (at.sub && c && c.subs.length > 1) { focusOn = at.sub; at = { cat: at.cat, sub: null }; } else { focusOn = at.cat; at = { cat: null, sub: null }; }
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
    // (where it was left; a place the list no longer has is forgotten)
    if (at.cat && !catOf()) at = { cat: null, sub: null };
    if (at.sub && !subOf()) at = { cat: at.cat, sub: null };
    told = null;
    open = true;
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    render();
  }
  /** Go to a place in the tree (a kind, or a finer kind of it), or to its top. */
  function go(cat = null, sub = null) {
    at = { cat: cat || null, sub: cat ? sub || null : null };
    if (tree && at.cat && !catOf()) at = { cat: null, sub: null };
    if (tree && at.sub && !subOf()) at = { cat: at.cat, sub: null };
    told = null;
    if (open) render();
  }
  function press(b) {
    if (b.dataset.cat) {
      // (a kind with one finer kind goes straight to its groups; the arrow then leads back to the kinds)
      const c = tree.cats.find((x) => x.id === b.dataset.cat);
      at = { cat: b.dataset.cat, sub: c && c.subs.length === 1 ? c.subs[0].id : null };
      told = null; render();
    } else if (b.dataset.sub) { at = { cat: at.cat, sub: b.dataset.sub }; told = null; render(); }
    else if (b.dataset.id) {
      const e = tree.entries.find((x) => x.id === b.dataset.id);
      if (!e) return;
      if (e.live) { close(); if (onChoose) onChoose(e); return; }
      // (not drawn here: its reason comes up under it, and goes at a second tap; one at a time)
      told = told === e.id ? null : e.id;
      for (const r of rows()) {
        if (r.dataset.live !== '0') continue;
        const on = r.dataset.id === told, why = r.parentElement.querySelector('.famous-why');
        r.setAttribute('aria-expanded', String(on));
        if (why) why.hidden = !on;
        if (on && why && why.scrollIntoView) why.scrollIntoView({ block: 'nearest' });
      }
    }
  }
  els.list.addEventListener('click', (ev) => { const b = ev.target instanceof Element ? ev.target.closest('.famous-row') : null; if (b) press(b); });
  els.back.addEventListener('click', back);
  els.close.addEventListener('click', close);
  // (a tap beside the sheet shuts it: the dialog itself is the ground round the sheet)
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) close(); });
  dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); close(); });
  dlg.addEventListener('close', () => { open = false; });
  // (the keys: up and down along the list, right a step in, left a step out, Escape shuts; nothing reaches the page)
  dlg.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const all = rows(), i = all.indexOf(document.activeElement);
    const to = (k) => { if (all.length) { const b = all[Math.max(0, Math.min(all.length - 1, k))]; b.focus(); ev.preventDefault(); } };
    if (ev.key === 'Escape') { close(); ev.preventDefault(); }
    else if (ev.key === 'ArrowDown') to(i < 0 ? 0 : i + 1);
    else if (ev.key === 'ArrowUp') to(i < 0 ? all.length - 1 : i - 1);
    else if (ev.key === 'Home') to(0);
    else if (ev.key === 'End') to(all.length - 1);
    else if (ev.key === 'ArrowRight' && i >= 0 && !all[i].dataset.id) { press(all[i]); ev.preventDefault(); }
    else if ((ev.key === 'ArrowLeft' || ev.key === 'Backspace') && at.cat) { back(); ev.preventDefault(); }
  });
  // (the page under the sheet keeps still: a wheel or a finger moves the list alone, and only where it has more to show)
  const hold = (ev) => {
    const inBody = ev.target instanceof Element && ev.target.closest('.famous-body');
    if (!inBody || els.body.scrollHeight <= els.body.clientHeight + 1) ev.preventDefault();
  };
  dlg.addEventListener('wheel', hold, { passive: false });
  dlg.addEventListener('touchmove', hold, { passive: false });

  return {
    open: show, close, back, go,
    isOpen: () => open,
    tree: () => { if (!tree) tree = famousTree(read); return tree; },
    /** For the checks: where the sheet stands and what it lists. */
    state: () => ({
      open, level: !at.cat ? 0 : !at.sub ? 1 : 2, cat: at.cat, sub: at.sub, told,
      title: els.title.textContent, sub2: els.sub.textContent,
      rows: open ? rows().map((b) => ({ cat: b.dataset.cat || null, sub: b.dataset.sub || null, id: b.dataset.id || null, live: b.dataset.live === undefined ? null : b.dataset.live === '1', here: b.getAttribute('aria-current') === 'true', text: b.textContent })) : [],
    }),
  };
}
