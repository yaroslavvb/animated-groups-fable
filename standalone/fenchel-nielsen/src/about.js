// about.js — the ⓘ's card, on the screen: a sheet over the page that is read by pressing things.
//
// His ask, Fri 4 Dec 2026, late: "when clicking on i, it should pop up some information explaining why that orbifold
// is significant. Maybe make it a larger card, which pops up on the screen and has compelling lay out ... personal
// connections, maybe connections with other fields ... you can make this card interactive, so it pops up, and then
// people can click to view more things ... This information card should be viewable on mobile and just let the
// person explore a bit more background about this group, including the history. Use visual diagrams if needed ...
// It shouldn't be very heavy on text, but heavy on history, connection, and people." And, while it was made: "the
// focus has shifted. The Fenchel-Nielsen functionality is advanced, so it's hidden away, and instead they should
// have more generally available information there."
//
// What comes up (cards.js has what it is made of):
//   a card     of the surface on the page: its signature on a key with its sign, what it is called, what it is in a
//              sentence, and a line of why it is worth knowing. Then the people on it, each a disc with two letters;
//              its history, a line of years, each with a few words that open into a sentence or two; where it turns
//              up in other fields; its relatives, each a key; and its kind. A surface that is not among the famous
//              ones has its kind's card under its own head.
//   a person   who they were, and every card they stand on, by year: a press goes to that card, with that line open.
//   a field    every connection to it, on every card.
//   everyone   all the people of the cards, by the year they were born.
// Going from one to another is browsing: it changes nothing on the page. The arrow at the sheet's head leads back,
// step by step. A relative's card says "Show it" where the page can open that surface; only that puts it up.
// The cutting into pairs of pants has no place on a card unless the scissors are on: then the card of the surface on
// the page has a last part that says how it comes apart, as the old card did.
//
// createAbout is the sheet; it draws by setting text in, so everything that comes from the cards goes through esc.

import { CARDS, PEOPLE, FIELDS, cardFor, isGeneral, hueOf, signOf, sigOfCard, factsOf, readingOf, lifeOf, whenOf, initialsOf, chipName, peopleOf, standingOf, everyone, fieldLinks, placeOf, tokenOf, HUE, KIND } from './cards.js';
import { signSvg, fieldSvg } from './emblem.js';
import { SHOWCASE, fillOf, widthClass } from './famous.js';
import { attachPull } from './sheet-pull.js';

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const star = (t) => String(t).replace(/\*/g, '∗');
const CHEVRON = '<svg class="ab-chev" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg>';
const OUT = '<svg class="ab-out" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5h6v6M12.5 3.5 5 11M10.5 12.5h-7v-7"/></svg>';

/** A person's own hue, the same on every card: from the letters of their id. */
export function hueOfPerson(id) {
  let h = 7;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}
/** The words for how many numbers a surface's shape takes. */
/** How many of a card's people stand in sight before the key that brings the rest. */
const SHOWN = 6;
/** Everyone's page, by the year they were born: [from, to, the words over them]; null: the year is not given. */
const ERAS = [[-9999, 1799, 'Born before 1800'], [1800, 1849, 'Born 1800 to 1849'], [1850, 1899, 'Born 1850 to 1899'], [1900, 1949, 'Born 1900 to 1949'], [1950, 9999, 'Born since 1950'], [null, null, 'Year of birth not given']];
export const shapeWords = (n) => (n === 0 ? 'one shape only' : n === 1 ? 'one number of shape' : `${n} numbers of shape`);
/** The words for a surface's geometry, on its pill. */
export const geometryWords = (f) => (f.rosette ? 'Flat: a rosette' : f.frieze ? 'Flat: a frieze' : f.flat ? 'Flat: a wallpaper' : f.geometry === 'No geometry' ? 'Bad: no geometry' : f.geometry);

/**
 * The sheet. els: { dialog, back, close, body } (page.template.html, #about); opts:
 *   current()   the surface on the page: { sig, text, want, cutting, parting, legend, tries } (sig as sigOf gives
 *               it, text as the page writes it, want the card the book last put up, cutting: the scissors are on,
 *               and then how it comes apart and whose names stand in the pictures; tries: a bad one's neighbours);
 *   canShow(id) the page opens that card's surface;   onShow(id) put it on the page;   onTry(text) a neighbour;
 *   onOpen() before the sheet comes up;   onChange() the address is to be
 *   written again (the sheet came or went, or stands somewhere else);   from: what a closing sheet hands the focus to.
 */
export function createAbout(els, { current, canShow = () => false, onShow = null, onTry = null, onOpen = null, onChange = null, from = null } = {}) {
  const dlg = els.dialog, body = els.body;
  let open = false;
  /** Where the sheet stands: the places gone through, the last one shown. The first is the surface on the page. */
  let stack = [];
  const top = () => stack[stack.length - 1] || null;
  const changed = () => { if (onChange) onChange(); };

  // ------------------------------------------------------------------------------------------------- small pieces
  const face = (pid, cls = '') => {
    const p = PEOPLE[pid];
    return `<span class="ab-face${cls ? ' ' + cls : ''}" aria-hidden="true">${esc(initialsOf(p ? p.name : pid))}</span>`;
  };
  const chip = (pid) => {
    const p = PEOPLE[pid];
    if (!p) return '';
    const life = lifeOf(p);
    return `<button class="ab-chip" type="button" data-go="p-${esc(pid)}" aria-label="${esc(p.name)}${life ? ', ' + esc(life) : ''}: ${esc(p.tag)}">${face(pid)}<span class="ab-chip-t"><b>${esc(chipName(pid))}</b>${life ? `<i>${esc(life)}</i>` : ''}</span></button>`;
  };
  /** A surface's key: its signature, pressed to go to its card. */
  const sigKey = (id, cls = 'ab-sigkey') => {
    const c = CARDS[id];
    if (!c) return '';
    const f = fillOf(hueOf(id));
    return `<span class="${cls}" data-w="${widthClass(c.sig || '')}" style="--h:${hueOf(id)};--on-l:${f.light}%;--on-ink:${f.ink}%">${c.sig ? esc(c.sig) : signSvg(signOf(id))}</span>`;
  };
  const label = (t) => `<h3 class="ab-label">${esc(t)}</h3>`;
  /** A line of years: each a button that opens its sentence. `at`: 'events' (of card `id`). */
  const timeline = (id, openSet, key = 'events') => {
    const c = CARDS[id];
    if (!c || !c.events.length) return '';
    return `<ol class="ab-line"${c.events.some((e) => whenOf(e).length > 5) ? ' data-long="1"' : ''}>` + c.events.map((e, k) => {
      const on = openSet.has(`${id}:${key}:${k}`), who = (e.who || []).filter((p) => PEOPLE[p]);
      return `<li class="ab-ev" data-item="${esc(id)}:${key}:${k}"><button class="ab-row" type="button" aria-expanded="${on}" data-toggle="${esc(id)}:${key}:${k}"><span class="ab-y">${esc(whenOf(e))}</span><span class="ab-dot" aria-hidden="true"></span><span class="ab-head">${esc(e.head)}</span>${CHEVRON}</button>`
        + `<div class="ab-more"${on ? '' : ' hidden'}><p>${esc(e.text)}</p>${who.length ? `<p class="ab-who">${who.map(chip).join('')}</p>` : ''}</div></li>`;
    }).join('') + '</ol>';
  };
  const linksOf = (id, openSet) => {
    const c = CARDS[id];
    if (!c || !c.links.length) return '';
    return '<ul class="ab-links">' + c.links.map((l, k) => {
      const on = openSet.has(`${id}:links:${k}`), who = (l.who || []).filter((p) => PEOPLE[p]);
      return `<li class="ab-link" data-item="${esc(id)}:links:${k}"><button class="ab-row" type="button" aria-expanded="${on}" data-toggle="${esc(id)}:links:${k}"><span class="ab-field" aria-hidden="true">${fieldSvg(l.field)}</span><span class="ab-linkt"><i>${esc(FIELDS[l.field] || l.field)}${Number.isInteger(l.y) ? ' · ' + esc(whenOf(l)) : ''}</i><b>${esc(l.head)}</b></span>${CHEVRON}</button>`
        + `<div class="ab-more"${on ? '' : ' hidden'}><p>${esc(l.text)}</p><p class="ab-who">${who.map(chip).join('')}<button class="ab-quiet" type="button" data-go="f-${esc(l.field)}">More in ${esc((FIELDS[l.field] || l.field).toLowerCase())}${CHEVRON}</button></p></div></li>`;
    }).join('') + '</ul>';
  };
  const kinOf = (id) => {
    const c = CARDS[id], kin = c ? c.kin.filter((r) => CARDS[r.id]) : [];
    if (!kin.length) return '';
    return '<ul class="ab-kin">' + kin.map((r) => `<li><button class="ab-kinkey" type="button" data-go="${esc(r.id)}" aria-label="${esc(CARDS[r.id].sig || '')}, ${esc(CARDS[r.id].name)}: ${esc(r.why)}">${sigKey(r.id)}<span class="ab-why">${esc(r.why)}</span></button></li>`).join('') + '</ul>';
  };
  /** A way to another card, as a wide key: its sign, its name, a line of it. */
  const tile = (id, line = '') => {
    const c = CARDS[id];
    if (!c) return '';
    const f = fillOf(hueOf(id));
    return `<button class="ab-tile" type="button" data-go="${esc(id)}" style="--h:${hueOf(id)};--on-l:${f.light}%;--on-ink:${f.ink}%"><span class="ab-tile-sign" aria-hidden="true">${signSvg(signOf(id))}</span><span class="ab-tile-t"><b>${esc(c.name)}</b>${line ? `<i>${esc(line)}</i>` : ''}</span>${CHEVRON}</button>`;
  };
  const sourcesOf = (id, openSet) => {
    const c = CARDS[id];
    if (!c || !c.sources.length) return '';
    const on = openSet.has(`${id}:sources`);
    return `<div class="ab-sources" data-item="${esc(id)}:sources"><button class="ab-quiet" type="button" aria-expanded="${on}" data-toggle="${esc(id)}:sources">Sources${CHEVRON}</button><ul class="ab-more"${on ? '' : ' hidden'}>${c.sources.map((s) => `<li><a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}${OUT}</a></li>`).join('')}</ul></div>`;
  };

  // --------------------------------------------------------------------------------------------------- the places
  /**
   * A card. `place`: { t: 'card', id, base } — base: this is the surface on the page (then `now` says how the page
   * has it; its id may be a kind's, where the surface has no card of its own).
   */
  function cardHtml(place, now) {
    const id = place.id, c = CARDS[id], openSet = place.open, base = !!place.base;
    const general = isGeneral(id), own = !!c && !general;     // (own: the card is of one surface)
    // (the head: of the surface on the page as the page has it, else of the card's own surface)
    const sig = base && now ? now.sig : own ? sigOfCard(id) : null;
    const sigText = base && now ? star(now.text) : own ? c.sig : '';
    let facts = null, reading = [];
    if (sig) { try { facts = factsOf(sig); reading = readingOf(sig); } catch { facts = null; reading = []; } }
    const hue = hueOf(id), f = fillOf(hue);
    const typed = base && !own;                                // (a surface with no card of its own: its kind's card under its own head)
    const name = typed ? '' : c ? c.name : '';
    const readOn = openSet.has(`${id}:reading`);
    const pills = facts ? [geometryWords(facts), facts.order ? `${facts.order} ${facts.order === 1 ? 'symmetry' : 'symmetries'}` : null, facts.numbers !== null && facts.geometry !== 'Spherical' && !facts.frieze ? shapeWords(facts.numbers) : null].filter(Boolean) : [];
    const key = `<div class="ab-key" data-w="${widthClass(sigText || 'xxx')}" data-art="${sigText ? 'sig' : 'sign'}"><span class="ab-sign" aria-hidden="true">${signSvg(signOf(id), { weight: 0.72 })}</span>${sigText ? `<b class="ab-sig">${esc(sigText)}</b>` : ''}</div>`;
    // (a surface with a name: the name, and under it what it is. One without: what it is, its first sentence the head)
    const what = facts ? facts.what : '', cutAt = what.indexOf('. ');
    const head = name || (cutAt < 0 ? what.replace(/\.$/, '') : what.slice(0, cutAt)), under = name ? what : cutAt < 0 ? '' : what.slice(cutAt + 2);
    const hero = `<header class="ab-hero">${key}<div class="ab-title"><h2 class="ab-name" id="about-name">${esc(head)}</h2>`
      + (under ? `<p class="ab-what">${esc(under)}</p>` : '')
      + (pills.length || reading.length ? `<p class="ab-pills">${pills.map((p) => `<span class="ab-pill">${esc(p)}</span>`).join('')}${reading.length ? `<button class="ab-pill ab-pill-btn" type="button" aria-expanded="${readOn}" data-toggle="${esc(id)}:reading">Read ${esc(sigText)}${CHEVRON}</button>` : ''}</p>` : '')
      + '</div></header>';
    const readingHtml = reading.length ? `<dl class="ab-reading ab-more" data-item="${esc(id)}:reading"${readOn ? '' : ' hidden'}>${reading.map((r) => `<div><dt>${esc(r.sym)}</dt><dd>${esc(r.text)}</dd></div>`).join('')}</dl>` : '';
    const tries = base && now && now.tries && now.tries.length ? `<p class="ab-tries">Near it, and sound: ${now.tries.map((t) => `<button class="try-btn" type="button" data-try="${esc(t)}">${esc(star(t))}</button>`).join(' ')}</p>` : '';
    const hook = c ? `<p class="ab-hook">${typed ? `<span class="ab-kindline">No story is told of this one alone. Its kind: <b>${esc(c.name)}</b>.</span> ` : ''}${esc(c.hook)}</p>` : '';
    const onPage = !!(now && now.sig && cardFor(now.sig, now.want || null).id === id);
    const put = !base && own && !onPage && canShow(id) ? `<p class="ab-put"><button class="ab-show" type="button" data-show="${esc(id)}">Show ${esc(c.sig)} on the page</button></p>` : '';
    const who = c ? peopleOf(id) : [];
    const few = who.length <= SHOWN + 1, restOn = openSet.has(`${id}:people`);
    const people = who.length ? `<section class="ab-sec ab-people" data-item="${esc(id)}:people">${label('People')}<div class="ab-chips">${(few ? who : who.slice(0, SHOWN)).map(chip).join('')}`
      + (few ? '' : `<button class="ab-chip ab-chip-more" type="button" aria-expanded="${restOn}" data-toggle="${esc(id)}:people" aria-label="${who.length - SHOWN} more people">+${who.length - SHOWN}</button><span class="ab-more ab-chips-rest"${restOn ? '' : ' hidden'}>${who.slice(SHOWN).map(chip).join('')}</span>`)
      + '</div></section>' : '';
    const a = `<div class="ab-a">${hero}${readingHtml}${hook}${tries}${put}${people}</div>`;

    // (its history and its connections; a card with next to no history of its own also tells its kind's)
    const fam = c && c.family && CARDS[c.family] ? c.family : null;
    const history = c && c.events.length ? `<section class="ab-sec ab-history">${label('History')}${timeline(id, openSet)}</section>` : '';
    const kindStory = fam && c.events.length < 2 && CARDS[fam].events.length ? `<section class="ab-sec ab-history ab-kindstory">${label('The story of its kind')}${timeline(fam, openSet)}</section>` : '';
    const links = c && c.links.length ? `<section class="ab-sec">${label('Connections')}${linksOf(id, openSet)}</section>` : '';
    const b = history || kindStory || links ? `<div class="ab-b">${history}${kindStory}${links}</div>` : '';

    const kinKeys = c ? kinOf(id) : '';
    const kin = kinKeys ? `<section class="ab-sec">${label(!general ? 'Relatives' : KIND[id] && /^kind-/.test(id) ? 'Among them' : 'Where to see it')}${kinKeys}</section>` : '';
    const kind = fam ? `<section class="ab-sec">${label('Its kind')}${tile(fam, CARDS[fam].hook)}</section>` : '';
    // (the cutting: only of the surface on the page, and only while the scissors are on)
    let cut = '';
    if (base && now && now.cutting && now.parting) {
      const names = (now.legend || []).length ? `<p class="ab-names">The pictures name them: ${now.legend.map((g) => g.names.map((x) => `<b style="color:${esc(x.color)}">${esc(x.name)}</b>`).join(' ') + ' ' + esc(g.what)).join('; ')}.</p>` : '';
      cut = `<section class="ab-sec ab-cut">${label('Cut into pairs of pants')}<p>${esc(now.parting)}</p>${names}${CARDS.pants ? tile('pants', CARDS.pants.hook) : ''}</section>`;
    }
    const cc = kin || kind || cut ? `<div class="ab-c">${kin}${kind}${cut}</div>` : '';

    const research = own && c && c.cat && !c.local ? `<a class="ab-quiet" href="${SHOWCASE}#id=${encodeURIComponent(id)}" target="_blank" rel="noopener">The research on ${esc(c.sig)}${OUT}</a>` : '';
    const foot = `<footer class="ab-foot">${id !== 'orbifold' && CARDS.orbifold ? `<button class="ab-quiet" type="button" data-go="orbifold">${esc(CARDS.orbifold.name)}${CHEVRON}</button>` : ''}<button class="ab-quiet" type="button" data-go="people">Everyone${CHEVRON}</button>${research}${c ? sourcesOf(id, openSet) : ''}</footer>`;
    const fill = `--h:${hue};--on-l:${f.light}%;--on-ink:${f.ink}%`;
    return { html: `<article class="ab-card${b ? '' : ' ab-solo'}" data-place="card" data-id="${esc(id)}" data-own="${own ? 1 : 0}" style="${fill}">${a}${b}${cc}${foot}</article>`, hue, says: `${sigText ? sigText + ', ' : ''}${name || (c ? c.name : '')}` };
  }
  function personHtml(place) {
    const pid = place.id, p = PEOPLE[pid], hue = hueOfPerson(pid), at = standingOf(pid), life = lifeOf(p);
    const rows = at.map((s) => `<li class="ab-ev"><button class="ab-row" type="button" data-go="${esc(s.id)}" data-open="${esc(s.id)}:${s.at}:${s.k}"><span class="ab-y">${esc(s.when)}</span><span class="ab-dot" aria-hidden="true"></span><span class="ab-head">${esc(s.head)}</span>${sigKey(s.id, 'ab-sigkey ab-sigkey-s')}</button></li>`).join('');
    const cards = [...new Set(at.map((s) => s.id))];
    return { html: `<article class="ab-card ab-solo" data-place="person" data-id="${esc(pid)}" style="--h:${hue}"><div class="ab-a"><header class="ab-hero">${face(pid, 'ab-face-big')}<div class="ab-title"><h2 class="ab-name" id="about-name">${esc(p.name)}</h2><p class="ab-what">${life ? esc(life) + ' · ' : ''}${esc(p.tag)}</p><p class="ab-pills"><span class="ab-pill">on ${cards.length === 1 ? 'one card' : cards.length + ' cards'}</span></p></div></header></div>`
      + `<div class="ab-b"><section class="ab-sec ab-history">${label('Where they come in')}<ol class="ab-line"${at.some((s) => s.when.length > 5) ? ' data-long="1"' : ''}>${rows}</ol></section></div><footer class="ab-foot"><button class="ab-quiet" type="button" data-go="people">Everyone${CHEVRON}</button></footer></article>`, hue, says: p.name };
  }
  function fieldHtml(place) {
    const fid = place.id, all = fieldLinks(fid), hue = place.hue || HUE;
    const rows = all.map((s) => `<li class="ab-link"><button class="ab-row" type="button" data-go="${esc(s.id)}" data-open="${esc(s.id)}:links:${s.k}">${sigKey(s.id, 'ab-sigkey ab-sigkey-s')}<span class="ab-linkt"><i>${esc(CARDS[s.id].name)}</i><b>${esc(s.head)}</b></span>${CHEVRON}</button></li>`).join('');
    return { html: `<article class="ab-card ab-solo" data-place="field" data-id="${esc(fid)}" style="--h:${hue}"><div class="ab-a"><header class="ab-hero"><div class="ab-key" data-art="sign"><span class="ab-sign" aria-hidden="true">${fieldSvg(fid, { weight: 0.72 })}</span></div><div class="ab-title"><h2 class="ab-name" id="about-name">${esc(FIELDS[fid])}</h2><p class="ab-what">Where these surfaces meet it: ${all.length === 1 ? 'one place' : all.length + ' places'}.</p></div></header></div>`
      + `<div class="ab-b"><section class="ab-sec"><ul class="ab-links">${rows}</ul></section></div></article>`, hue, says: FIELDS[fid] };
  }
  function peopleHtml() {
    const all = everyone();
    return { html: `<article class="ab-card ab-solo" data-place="people" style="--h:${HUE}"><div class="ab-a"><header class="ab-hero"><div class="ab-key" data-art="sign"><span class="ab-sign" aria-hidden="true">${signSvg('people', { weight: 0.72 })}</span></div><div class="ab-title"><h2 class="ab-name" id="about-name">Everyone</h2><p class="ab-what">The ${all.length} people of these cards, by the year they were born.</p></div></header></div>`
      + `<div class="ab-b">${ERAS.map(([from, to, words]) => { const of = all.filter((pid) => { const b = PEOPLE[pid].born; return Number.isInteger(b) ? b >= from && b <= to : from === null; }); return of.length ? `<section class="ab-sec ab-era">${label(words)}<div class="ab-chips">${of.map(chip).join('')}</div></section>` : ''; }).join('')}</div></article>`, hue: HUE, says: 'Everyone' };
  }

  // ------------------------------------------------------------------------------------------------- the sheet itself
  /** The surface on the page, as a place. */
  function basePlace() {
    const now = current ? current() : null;
    if (!now || !now.sig) return { t: 'card', id: null, base: true, open: new Set(), scroll: 0 };
    return { t: 'card', id: cardFor(now.sig, now.want || null).id, base: true, open: new Set(), scroll: 0 };
  }
  function render({ keepScroll = false } = {}) {
    const p = top();
    if (!p) return;
    const now = current ? current() : null;
    let out;
    if (p.t === 'person' && PEOPLE[p.id]) out = personHtml(p);
    else if (p.t === 'field' && FIELDS[p.id]) out = fieldHtml(p);
    else if (p.t === 'people') out = peopleHtml();
    else out = cardHtml(p, now);
    body.innerHTML = out.html;
    dlg.style.setProperty('--h', String(out.hue));
    dlg.setAttribute('aria-label', 'About ' + out.says);
    dlg.dataset.place = p.t; dlg.dataset.depth = String(stack.length - 1);
    dlg.dataset.wide = body.querySelector('.ab-card:not(.ab-solo)') ? '1' : '0';   // (a card with a history has two columns where there is room)
    els.back.hidden = stack.length < 2;
    body.scrollTop = keepScroll ? p.scroll || 0 : 0;
  }
  /** Bring one of the card's lines into sight (the one a person's page led to). */
  function bring(item) {
    const x = item ? body.querySelector(`[data-item="${CSS.escape(item)}"]`) : null;
    if (!x || typeof x.scrollIntoView !== 'function') return;
    try { x.scrollIntoView({ block: 'center' }); } catch { /* an older browser: it stays at the head */ }
  }
  function focusBody() { try { body.focus({ preventScroll: true }); } catch { /* no matter */ } }
  /** Go to another place (a token of cards.js: a card's id, p-<person>, f-<field>, people); `openItem` is opened there. */
  function go(token, openItem = null) {
    const place = placeOf(token);
    if (!place || !open) return false;
    const cur = top();
    if (cur) cur.scroll = body.scrollTop;
    // (a step to where the sheet already stands opens the line and goes nowhere)
    if (cur && cur.t === place.t && cur.id === place.id) { if (openItem) { cur.open.add(openItem); render({ keepScroll: true }); bring(openItem); } return true; }
    const next = { ...place, base: false, open: new Set(openItem ? [openItem] : []), scroll: 0 };
    if (place.t === 'field') next.hue = cur && cur.t === 'card' && cur.id ? hueOf(cur.id) : HUE;
    stack.push(next);
    render();
    if (openItem) bring(openItem);
    focusBody(); changed();
    return true;
  }
  function back() {
    if (!open || stack.length < 2) return;
    stack.pop();
    render({ keepScroll: true });
    focusBody(); changed();
  }
  /** Put the sheet away. quiet: the address is being read, so it is not written. */
  function close(quiet = false) {
    if (!open) return;
    open = false; stack = [];
    if (typeof dlg.close === 'function' && dlg.open) dlg.close(); else dlg.removeAttribute('open');
    body.textContent = '';
    if (from && typeof from.focus === 'function') { try { from.focus({ preventScroll: true }); } catch { /* no matter */ } }
    if (quiet !== true) changed();
  }
  /** Bring the sheet up on the surface on the page; `token` names a place to go on to (an address said so). quiet: the address is being read. */
  function show(token = null, quiet = false) {
    if (open) return;
    if (onOpen) onOpen();
    open = true; stack = [basePlace()];
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    const place = token ? placeOf(token) : null;
    if (place && !(place.t === 'card' && place.id === stack[0].id)) stack.push({ ...place, base: false, open: new Set(), scroll: 0, ...(place.t === 'field' ? { hue: HUE } : {}) });
    render();
    focusBody();
    if (!quiet) changed();
  }
  /** The page has another surface up, or the scissors came or went: the first place is that surface again. */
  function refresh() {
    if (!open) return;
    const base = basePlace(), old = stack[0];
    if (old && old.id === base.id) { base.open = old.open; base.scroll = old.scroll; stack[0] = base; if (stack.length === 1) render({ keepScroll: true }); return; }
    stack = [base];
    render();
  }

  body.addEventListener('click', (ev) => {
    const t = ev.target instanceof Element ? ev.target : null;
    if (!t) return;
    const tog = t.closest('[data-toggle]');
    if (tog) {
      const key = tog.dataset.toggle, p = top(), on = !p.open.has(key);
      if (on) p.open.add(key); else p.open.delete(key);
      tog.setAttribute('aria-expanded', String(on));
      const box = body.querySelector(`[data-item="${CSS.escape(key)}"]`), more = box ? (box.classList.contains('ab-more') ? box : box.querySelector('.ab-more')) : null;
      if (more) more.hidden = !on;
      // (the key that brought more people goes, and the first of them is where the keys stand)
      if (on && tog.classList.contains('ab-chip-more') && more) { const first = more.querySelector('.ab-chip'); if (first) { try { first.focus({ preventScroll: true }); } catch { /* no matter */ } } }
      return;
    }
    const tr = t.closest('[data-try]');
    if (tr) { if (onTry) onTry(tr.dataset.try || ''); return; }
    const sh = t.closest('[data-show]');
    if (sh) { if (onShow) onShow(sh.dataset.show); return; }
    const g = t.closest('[data-go]');
    if (g) go(g.dataset.go, g.dataset.open || null);
  });
  els.back.addEventListener('click', back);
  els.close.addEventListener('click', () => close());
  // (a tap beside the sheet shuts it: the dialog itself is the dimmed ground round the sheet)
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) close(); });
  dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); close(); });
  // (the dialog says it has closed a moment after it does: by then the sheet may be open again, and that word is stale)
  dlg.addEventListener('close', () => { if (dlg.open) return; if (open) { open = false; stack = []; changed(); } });
  // The keys: Escape shuts; Backspace, or Alt with the left arrow, is a step back. Nothing reaches the page.
  dlg.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') { close(); ev.preventDefault(); return; }
    if ((ev.key === 'Backspace' && !ev.metaKey && !ev.ctrlKey) || (ev.key === 'ArrowLeft' && ev.altKey)) { if (stack.length > 1) back(); ev.preventDefault(); }
  });
  // (the page under the sheet keeps still: a wheel or a finger moves the card alone, and only where it has more to show)
  const hold = (ev) => {
    const inBody = ev.target instanceof Element && ev.target.closest('.about-body');
    if (!inBody || body.scrollHeight <= body.clientHeight + 1) ev.preventDefault();
  };
  dlg.addEventListener('wheel', hold, { passive: false });
  dlg.addEventListener('touchmove', hold, { passive: false });
  // (a finger that pulls the sheet down takes it along, and let go far enough down, or with a flick, the sheet is
  //  put away: his note of Sun 6 Dec 2026, 16:10, "I should be able to swipe down to dismiss it on my phone". A pull
  //  begins on the sheet's head, or on the card when it is scrolled to its top)
  const sheetEl = typeof dlg.querySelector === 'function' ? dlg.querySelector('.about-sheet') : null;
  const pull = sheetEl && typeof sheetEl.getBoundingClientRect === 'function' ? attachPull(dlg, sheetEl, {
    free: (t) => !!t.closest('.about-head') || (!!t.closest('.about-sheet') && body.scrollTop <= 0),
    still: () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    go: () => close(),
  }) : null;

  return {
    open: show, close, back, go, refresh,
    isOpen: () => open,
    /** What the address says of the sheet: '' shut, '1' on the surface on the page, else where it stands. */
    token: () => (!open ? '' : stack.length < 2 ? '1' : tokenOf(top())),
    /** For the checks: where the sheet stands and what it shows. */
    state: () => {
      const p = top(), q = (s) => [...body.querySelectorAll(s)];
      return {
        pull: pull ? pull.state() : null,
        open, depth: Math.max(0, stack.length - 1), place: p ? p.t : '', id: p ? p.id : null, base: !!(p && p.base),
        own: p && p.t === 'card' ? !!CARDS[p.id] && !isGeneral(p.id) : false,
        name: (body.querySelector('.ab-name') || {}).textContent || '', sig: (body.querySelector('.ab-sig') || {}).textContent || '',
        hook: (body.querySelector('.ab-hook') || {}).textContent || '', pills: q('.ab-pill').map((x) => x.textContent),
        people: q('.ab-people .ab-chip[data-go]').map((x) => (x.dataset.go || '').slice(2)), peopleShown: q('.ab-people .ab-chip[data-go]').filter((x) => !x.closest('[hidden]')).length, events: q('.ab-history:not(.ab-kindstory) .ab-ev .ab-head').map((x) => x.textContent),
        kindEvents: q('.ab-kindstory .ab-ev').length, links: q('.ab-linkt b').map((x) => x.textContent), kin: q('.ab-kinkey').map((x) => x.dataset.go),
        opened: p ? [...p.open] : [], cut: !!body.querySelector('.ab-cut'), put: !!body.querySelector('.ab-show'), sources: q('.ab-sources a').map((x) => x.getAttribute('href')),
      };
    },
  };
}
