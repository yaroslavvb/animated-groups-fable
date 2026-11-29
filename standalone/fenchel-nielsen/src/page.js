// page.js — Fenchel–Nielsen: choose two features, Cut, and move the Length and Twist of every cut made.
//
// The model (model.js) is the surface and its cuts; the figure (figure.js, gl3.js) shows how the pieces hang
// together and comes apart at a cut; the pattern (pattern.js, disc.js) is the surface's own chainmail, which no cut
// and no slider breaks. A feature is chosen by a tap in either picture; the last two chosen are what Cut carves off.

import { makeModel, parseSignature, cutsOf, piecesOf, preview, doCut, doJoin, setLen, setTw, rangeOf, pan, settle, recentre, encode, decode, nameOf, COLORS } from './model.js';
import { collars, scene, pick } from './pattern.js';
import { commaPolys, sizesFor, framesOf, retie } from './commas.js';
import { build, planCut, planJoin, retarget, mix, pose, capOf } from './figure.js';
import { createStage3, hex3 } from './gl3.js';
import { createDisc } from './disc.js';
import { apply, mul, inv, tx, frameToward, dist, fromDisc } from './hyp.js';

const $ = (id) => document.getElementById(id);
// the page's own icon, set from here because the one-file build keeps the page free of <link>s; without one a
// browser asks the site for favicon.ico, which it does not have
try {
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.href = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="27" r="24" fill="#80c9bf"/><circle cx="50" cy="75" r="22" fill="#80c9bf"/><rect x="34" y="47" width="32" height="7" rx="3" fill="#22222a"/></svg>');
  document.head.append(icon);
} catch { /* a page without a head to add to still works */ }
const keyOf = (e) => (e.f !== undefined ? 'f' + e.f : 'c' + e.c);
const same = (a, b) => keyOf(a) === keyOf(b);
const RGB = COLORS.map(hex3);
const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let m = null;                 // the model
let L = null;                 // the figure at rest
let now3 = null;              // the figure as drawn (L, or between two layouts while it moves)
let phases = [], phaseAt = 0; // the moves still to play
let sel = [];                 // the features chosen: the last two count
let pv = null;                // what Cut would do with them
let collar = null, collarFor = '';
let dirty2 = true, dirty3 = true, raf = 0, sc = null;
let active = null;             // the cut whose card is pointed at or being moved
// the print: commas (plain, fast: his ask of 29 Nov) or the chainmail; the commas' angles, sizes and outlines
const print = { chain: false, theta: [], size: [], polys: [] };

const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
const cutNo = (id) => { const i = cutsOf(m).findIndex((c) => c.id === id); return i < 0 ? '' : String(i + 1); };
const label = (e) => (e.f !== undefined ? nameOf(m, e.f) : 'cut ' + cutNo(e.c));

/**
 * The cone points on the carved side of a cut: the side away from the piece that can still be cut (if both sides
 * can, or neither, the smaller side).
 */
function carvedSide(id) {
  const ps = piecesOf(m), ab = ps.map((p, i) => i).filter((i) => ps[i].ends.some((e) => e.c === id));
  if (ab.length !== 2) return [];
  // the cone points on a piece's side of the cut: over every piece reached from it without crossing the cut
  const side = (start) => {
    const seen = new Set([start]), todo = [start], fs = [];
    while (todo.length) {
      const i = todo.pop();
      for (const e of ps[i].ends) {
        if (e.f !== undefined) { fs.push(e.f); continue; }
        if (e.c === id) continue;
        const j = ps.findIndex((q, k) => k !== i && q.ends.some((x) => x.c === e.c));
        if (j >= 0 && !seen.has(j)) { seen.add(j); todo.push(j); }
      }
    }
    return fs;
  };
  const open = ab.filter((i) => ps[i].ends.length >= 4), sa = side(ab[0]), sb = side(ab[1]);
  if (open.length === 1) return open[0] === ab[0] ? sb : sa;
  return sa.length <= sb.length ? sa : sb;
}
/**
 * What a tap on a feature chooses. A feature of a piece that can still be cut is chosen itself. One that cannot (its
 * piece is a pair of pants already) stands for what it was carved off with: the nearest cut that is an end of a piece
 * that can still be cut.
 */
function promote(item) {
  const ps = piecesOf(m), cuttable = (p) => p.ends.length >= 4;
  const has = (p, e) => p.ends.some((q) => keyOf(q) === keyOf(e));
  if (ps.some((p) => cuttable(p) && has(p, item))) return item;
  const seen = new Set(), todo = ps.map((p, i) => i).filter((i) => has(ps[i], item));
  todo.forEach((i) => seen.add(i));
  while (todo.length) {
    const i = todo.shift();
    for (const e of ps[i].ends) {
      if (e.c === undefined) continue;
      const j = ps.findIndex((q, k) => k !== i && q.ends.some((x) => x.c === e.c));
      if (j < 0 || seen.has(j)) continue;
      if (cuttable(ps[j])) return { c: e.c };
      seen.add(j); todo.push(j);
    }
  }
  return item;
}

// ---------------------------------------------------------------------------------------------------------------
// the two pictures
let eyeAt = null;             // where the eye was when the loop round the two chosen was last worked out
const stage = createStage3($('c3'), $('labels3'), {
  onTap: (end) => { hush(); choose(end ? promote(end.f !== undefined ? { f: end.f } : { c: end.c }) : null); },
  // (which way two opposite ends will part depends on where he looks from: turned far enough, the arc is drawn again)
  onChange: () => { if (sel.length === 2 && eyeAt) { const e = stage.eye(); if (e[0] * eyeAt[0] + e[1] * eyeAt[1] + e[2] * eyeAt[2] < 0.9945) { dirty3 = true; request(); } } },
});
$('c3').addEventListener('pointermove', (ev) => { if (ev.buttons || ev.pointerType === 'touch') return; const r = ev.currentTarget.getBoundingClientRect(); ev.currentTarget.style.cursor = stage.pick(ev.clientX - r.left, ev.clientY - r.top) ? 'pointer' : ''; });
const disc = createDisc($('c2'), {
  onTap: (p, unit) => { const hit = hitAt(p, unit); choose(hit ? promote(hit) : null); },
  onPan: (from, to) => { movePattern(from, to); },
  onPanEnd: () => { settle(m); dirty2 = true; request(); },
  onReset: () => centre(),
});
function hush() { $('hint3').dataset.off = '1'; }
const hitAt = (p, unit) => (sc ? pick(m, $('belts').checked ? sc : { ...sc, lines: [] }, p, Math.min(1.3, Math.max(0.42, 15 * unit)), Math.max(0.1, 7 * unit)) : null);
$('c2').addEventListener('pointermove', (ev) => { if (ev.buttons || ev.pointerType === 'touch') return; const r = ev.currentTarget.getBoundingClientRect(), at = disc.toPoint(ev.clientX - r.left, ev.clientY - r.top); ev.currentTarget.style.cursor = at && hitAt(at.p, disc.unitAt(at.p)) ? 'pointer' : ''; });

function movePattern(from, to) {
  // the same motion for the preview, so that it rides along
  if (pv && pv.a) {
    if (m.kind === 'E') { const dx = to[0] - from[0], dy = to[1] - from[1]; for (const k of ['a', 'b', 'p']) if (pv[k]) pv[k] = [pv[k][0] + dx, pv[k][1] + dy, 1]; }
    else {
      const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]), d = dist(a, b);
      if (d > 1e-12) { const F = frameToward(a, b), V = mul(mul(F, tx(d)), inv(F)); pv.a = apply(V, pv.a); pv.b = apply(V, pv.b); if (pv.line) pv.line = apply(V, pv.line); }
    }
  }
  pan(m, from, to);
  dirty2 = true; request();
}
function centre() { recentre(m); refreshPreview(); dirty2 = true; request(); }

function draw3() {
  const view = viewOf(), P = pose(now3, view), selected = new Set(sel.map(keyOf));
  if (active !== null) selected.add('c' + active);
  let loop = null;
  if (sel.length === 2) {
    // the arc between the two chosen ends, and the loop Cut will pinch if nothing has to move first
    eyeAt = stage.eye ? stage.eye() : null;
    const ka = keyOf(sel[0]), kb = keyOf(sel[1]), cap = capOf(now3, view, ka, kb, eyeAt), p = cap && P.byId[cap.piece];
    if (p) {
      const a = p.ends.find((e) => e.key === ka).dir, b = p.ends.find((e) => e.key === kb).dir;
      const cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      // (two that stand opposite each other: the arc over the loop's middle)
      let n = cr(a, b);
      if (Math.hypot(n[0], n[1], n[2]) < 0.06) n = cr(a, cap.u);
      const nl = Math.hypot(n[0], n[1], n[2]) || 1;
      loop = { piece: p.id, a, b, n: [n[0] / nl, n[1] / nl, n[2] / nl], total: Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))), cap: cap.still ? [cap.u[0], cap.u[1], cap.u[2], cap.alpha] : null };
    }
  }
  stage.setPose(P, { color: (f) => RGB[f], name: (f) => nameOf(m, f), selected, loop, cutNo, cutSide: (c) => (now3.cuts[c] ? now3.cuts[c].a : -1) });
  stage.frame(P.centre, P.radius, draw3.first);
  draw3.first = false;
}
const times = { collars: 0, scene: 0, paint: 0, cones: 0 };
function draw2() {
  const key = encode(m), t0 = performance.now();
  if (print.chain && key !== collarFor) { collar = collars(m); collarFor = key; times.collars = performance.now() - t0; }
  if (!print.chain) times.collars = 0;
  disc.kind = m.kind;
  const t1 = performance.now();
  sc = scene(m, disc.radius());
  times.scene = performance.now() - t1; times.cones = sc.cones.length;
  const t2 = performance.now();
  $('sub2').textContent = m.kind === 'H' ? 'Poincaré disc' : 'the plane';
  // a chosen cut shows as the collars of the cone points it carved off
  const cones = new Set(sel.filter((e) => e.f !== undefined).map((e) => e.f)), cuts = new Set(sel.filter((e) => e.c !== undefined).map((e) => e.c));
  for (const c of cuts) for (const f of carvedSide(c)) cones.add(f);
  disc.draw({ kind: m.kind, scene: sc, collar: print.chain ? collar : [], commas: print.chain ? null : { polys: print.polys, frames: framesOf(m, print.theta), size: print.size }, colors: COLORS, sel: { cones, cuts }, mark: active !== null ? new Set(carvedSide(active)) : null, preview: sel.length === 2 ? pv : null, names: m.st.orders.map((_, f) => nameOf(m, f)), dark: !!(mq && mq.matches), belts: $('belts').checked });
  times.paint = performance.now() - t2;
}
function tick(t) {
  raf = 0;
  if (phases.length) {
    const ph = phases[0];
    if (!phaseAt) phaseAt = t;
    const u = still || ph.seconds <= 0 ? 1 : Math.min(1, (t - phaseAt) / (1000 * ph.seconds)), e = u * u * (3 - 2 * u);
    now3 = mix(ph.from, ph.to, e);
    if (u >= 1) { phases.shift(); phaseAt = 0; if (!phases.length) { L = retarget(ph.to, viewOf()); now3 = L; } }
    dirty3 = true;
  }
  if (dirty3) { dirty3 = false; draw3(); }
  if (dirty2) { dirty2 = false; draw2(); }
  if (phases.length) request();
}
function request() { if (!raf) raf = requestAnimationFrame(tick); }
/** Drop any move still playing: the figure stands as it will at rest. */
function finishMoves() { if (phases.length) { L = retarget(phases[phases.length - 1].to, viewOf()); phases = []; phaseAt = 0; now3 = L; } }

// ---------------------------------------------------------------------------------------------------------------
// choosing, cutting, joining
function refreshPreview() { pv = sel.length === 2 ? preview(m, sel[0], sel[1]) : null; }
function choose(item) {
  if (!item) sel = [];
  else if (sel.some((e) => same(e, item))) sel = sel.filter((e) => !same(e, item));
  else { sel.push(item); if (sel.length > 2) sel.shift(); }
  refreshPreview();
  say(); syncCards();
  dirty2 = dirty3 = true; request();
}
function say(text = null, tone = '') {
  const sub = $('sub3'), cutBtn = $('cut');
  const total = Math.max(0, m.st.orders.length - 3), made = cutsOf(m).length;
  const ready = !!(sel.length === 2 && pv && pv.ok);
  // when a cut becomes possible the button flashes (and stays ringed while it is)
  if (ready && cutBtn.disabled) { cutBtn.classList.remove('flash'); void cutBtn.offsetWidth; cutBtn.classList.add('flash'); } else if (!ready) cutBtn.classList.remove('flash');
  cutBtn.disabled = !ready;
  if (sel.length === 0) sub.textContent = made >= total ? (total ? 'Every piece is a pair of pants' : 'One pair of pants: nothing to cut') : 'Tap two features';
  else if (sel.length === 1) sub.innerHTML = `<b>${label(sel[0])}</b> · tap another`;
  else if (pv && pv.ok) sub.innerHTML = `<b>${label(sel[0])}</b> + <b>${label(sel[1])}</b> · the cut round them is ${pv.len.toFixed(2)} long`;
  else sub.innerHTML = `<b>${label(sel[0])}</b> + <b>${label(sel[1])}</b> · ${pv ? pv.why : ''}`;
  const st = $('status');
  if (text !== null) { st.innerHTML = text; st.dataset.tone = tone; }
  else if (!st.innerHTML || st.dataset.auto === '1') {
    st.dataset.tone = '';
    st.innerHTML = total === 0 ? 'Three cone points make a single pair of pants: it is rigid, and there is nothing to cut.'
      : made === 0 ? `A sphere with ${m.st.orders.length} cone points takes <b>${total}</b> cut${total > 1 ? 's' : ''}.`
        : made < total ? `<b>${made}</b> of ${total} cuts made.`
          : `Cut into pairs of pants: the ${total > 1 ? total + ' lengths and twists' : 'length and twist'} below are its Fenchel–Nielsen coordinates.`;
  }
  st.dataset.auto = text === null ? '1' : '0';
}
function partsHtml(c) {
  const side = (fs) => fs.map((f) => `<span data-f="${f}" style="color:${COLORS[f]}">${nameOf(m, f)}</span>`).join('');
  const [a, b] = c.parts[0].length <= c.parts[1].length ? c.parts : [c.parts[1], c.parts[0]];
  return side(a) + '<span class="bar">|</span>' + side(b);
}
const fmtTw = (v) => { const s = (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3); return s; };
function buildCards() {
  const box = $('cards'), cuts = cutsOf(m), R = rangeOf(m);
  box.textContent = '';
  if (!cuts.length) {
    const p = document.createElement('p'); p.className = 'empty';
    p.textContent = m.st.orders.length <= 3 ? 'No cuts: a pair of pants has no shape to change.' : 'No cuts yet. Each cut you make gets a card here, with its Length and its Twist.';
    box.appendChild(p); buildFeats(); return;
  }
  cuts.forEach((c, i) => {
    const card = document.createElement('article');
    card.className = 'card'; card.dataset.cut = String(c.id);
    const hi = Math.max(R.hi, Math.ceil(c.len * 10) / 10), lo = Math.min(R.lo, Math.floor(c.len * 10) / 10);
    card.innerHTML = `<div class="card-head"><button class="card-pick" type="button" aria-pressed="false" title="Choose this cut as a feature"><span class="no">${i + 1}</span><span class="parts">${partsHtml(c)}</span></button><button class="btn-quiet join" type="button" title="Join the two pieces again">Join</button></div>
<div class="row"><label for="len${c.id}">Length</label><input id="len${c.id}" type="range" min="${lo}" max="${hi}" step="0.01" value="${c.len}"><output>${c.len.toFixed(2)}</output></div>
<div class="row"><label for="tw${c.id}">Twist</label><input id="tw${c.id}" type="range" min="-0.5" max="0.5" step="0.001" value="${c.tw}"><output>${fmtTw(c.tw)}</output></div>`;
    const [len, tw] = card.querySelectorAll('input'), [lenOut, twOut] = card.querySelectorAll('output');
    len.addEventListener('input', () => { slide(() => setLen(m, c.id, Number(len.value))); lenOut.textContent = Number(len.value).toFixed(2); });
    tw.addEventListener('input', () => { slide(() => setTw(m, c.id, Number(tw.value))); twOut.textContent = fmtTw(Number(tw.value)); });
    for (const el of [len, tw]) el.addEventListener('change', () => { settle(m); address(); });
    card.querySelector('.card-pick').addEventListener('click', () => choose(promote({ c: c.id })));
    const point = (on) => { const next = on ? c.id : (active === c.id ? null : active); if (next !== active) { active = next; dirty2 = dirty3 = true; request(); } };
    card.addEventListener('pointerenter', () => point(true)); card.addEventListener('pointerleave', () => point(false));
    card.addEventListener('focusin', () => point(true)); card.addEventListener('focusout', () => point(false));
    card.querySelector('.join').addEventListener('click', () => joinNow(c.id));
    box.appendChild(card);
  });
  buildFeats();
}
/** The row of chips over the surface: every cone point in its colour, every cut by its number. A tap chooses, as a tap in a picture does. */
function buildFeats() {
  const box = $('feats'), ps = piecesOf(m);
  box.textContent = '';
  m.st.orders.forEach((_, f) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'feat'; b.dataset.key = 'f' + f; b.textContent = nameOf(m, f); b.style.color = COLORS[f];
    // a cone point of a piece that is a pair of pants already stands for the cut that carved it off
    if (!ps.some((p) => p.ends.length >= 4 && p.ends.some((e) => e.f === f)) && ps.some((p) => p.ends.length >= 4)) b.dataset.inside = '1';
    b.title = b.dataset.inside ? 'Carved off already: a tap chooses its cut' : 'Cone point of order ' + m.st.orders[f];
    b.addEventListener('click', () => choose(promote({ f })));
    box.appendChild(b);
  });
  cutsOf(m).forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'feat'; b.dataset.key = 'c' + c.id; b.dataset.cut = '1';
    b.innerHTML = `<span class="no">${i + 1}</span>cut`;
    // a cut with a pair of pants on either side cannot be cut off with anything any more: it is used up, and grayed
    // like a carved cone point (his ask, Sun 29 Nov 2026); a tap on it chooses the cut round it, as for those
    if (ps.some((p) => p.ends.length >= 4) && !ps.some((p) => p.ends.length >= 4 && p.ends.some((e) => e.c === c.id))) b.dataset.inside = '1';
    b.title = b.dataset.inside ? 'The cut ' + (i + 1) + ' is used up (a pair of pants on either side): a tap chooses the cut round it' : 'The cut ' + (i + 1) + ', as a feature';
    b.addEventListener('click', () => choose(promote({ c: c.id })));
    box.appendChild(b);
  });
  syncCards();
}
function syncCards() {
  for (const b of $('feats').querySelectorAll('.feat')) b.setAttribute('aria-pressed', String(sel.some((e) => keyOf(e) === b.dataset.key))); for (const card of $('cards').querySelectorAll('.card')) { const on = sel.some((e) => e.c !== undefined && String(e.c) === card.dataset.cut); card.dataset.on = on ? '1' : '0'; card.querySelector('.card-pick').setAttribute('aria-pressed', String(on)); } }
function slide(change) {
  finishMoves();
  change();
  L = retarget(L, viewOf()); now3 = L;
  if (sel.length === 2) refreshPreview();
  say();
  dirty2 = dirty3 = true; request();
}
function cutNow() {
  if (sel.length !== 2) return;
  finishMoves();
  const [x, y] = sel, before = { kind: m.kind, st: m.st, geo: m.geo };
  let r;
  try { r = doCut(m, x, y); } catch (e) { say(String(e.message || e).replace(/^carve: /, ''), 'warn'); return; }
  // the commas stay where they are: their angles are read again in the new pants' frames
  try { print.theta = retie(before, m, print.theta); } catch { /* keep the angles */ }
  const view = viewOf(), c = cutsOf(m).find((q) => q.id === r.id);
  phases = planCut(L, view, { x: keyOf(x), y: keyOf(y), id: r.id, toward: stage.eye ? stage.eye() : null }); phaseAt = 0;
  sel = []; pv = null;
  buildCards();
  const names = (fs) => fs.map((f) => nameOf(m, f)).join(' ');
  say(`Cut <b>${cutNo(r.id)}</b>: ${names(c.parts[0])} | ${names(c.parts[1])}, length ${c.len.toFixed(2)}, twist ${fmtTw(c.tw)}.` + (r.fresh ? ' The pattern has not moved; the coordinates were read off it afresh.' : ''));
  address();
  dirty2 = dirty3 = true; request();
}
function joinNow(id) {
  finishMoves();
  doJoin(m, id);
  const view = viewOf();
  phases = planJoin(L, view, id); phaseAt = 0;
  sel = sel.filter((e) => !(e.c !== undefined && e.c === id));
  if (active === id) active = null;
  refreshPreview();
  buildCards(); say(''); say();
  address();
  dirty2 = dirty3 = true; request();
}

// ---------------------------------------------------------------------------------------------------------------
// which surface
const fullAddress = () => encode(m) + (print.chain ? '&print=chain' : '') + (print.theta.some((t) => Math.abs(t) > 5e-4) ? '&a=' + print.theta.map((t) => String(Math.round(t * 1e4) / 1e4)).join(',') : '');
function address() { try { history.replaceState(null, '', '#' + fullAddress()); } catch { /* a sandboxed frame may refuse; the page works without */ } }
/** What an address says of the print: { chain, theta } */
function printOf(hash, n) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, '')), a = (q.get('a') || '').split(',').map(Number);
  return { chain: q.get('print') === 'chain', theta: Array.from({ length: n }, (_, f) => (Number.isFinite(a[f]) ? a[f] : 0)) };
}
function load(model, { keepField = false, look = null } = {}) {
  m = model;
  sel = []; pv = null; phases = []; phaseAt = 0; collarFor = ''; active = null;
  // the commas: as large as the cone points of the surface's default shape leave room for, and then never resized
  const n = m.st.orders.length;
  print.size = sizesFor(makeModel(m.st.orders));
  print.polys = m.st.orders.map((p, f) => commaPolys(p, print.size[f], m.kind));
  print.theta = look ? look.theta : new Array(n).fill(0);
  if (look) print.chain = look.chain;
  $('chain').checked = print.chain;
  L = build(viewOf()); now3 = L;
  draw3.first = true;
  const sig = m.st.orders.join('');
  let chip = false;
  for (const b of document.querySelectorAll('.chip')) { const on = b.dataset.sig === sig; b.setAttribute('aria-pressed', String(on)); chip = chip || on; }
  const field = $('custom-in');
  if (!keepField) field.value = chip ? '' : sig;
  field.dataset.on = chip ? '0' : '1';
  $('custom-pop').hidden = true;
  buildCards(); $('status').innerHTML = ''; say();
  address();
  dirty2 = dirty3 = true; request();
}
for (const b of document.querySelectorAll('.chip')) b.addEventListener('click', () => load(makeModel(parseSignature(b.dataset.sig).orders)));
$('custom-in').addEventListener('input', (ev) => {
  const r = parseSignature(ev.target.value), pop = $('custom-pop');
  if (r.orders) { load(makeModel(r.orders), { keepField: true }); return; }
  pop.hidden = !r.error; pop.textContent = r.error || '';
});
$('cut').addEventListener('click', cutNow);
$('startover').addEventListener('click', () => load(makeModel(m.st.orders)));
$('reset3').addEventListener('click', () => { stage.resetView(); });
$('reset2').addEventListener('click', centre);
$('belts').addEventListener('change', () => { dirty2 = true; request(); });
$('chain').addEventListener('change', (ev) => { print.chain = ev.target.checked; address(); dirty2 = true; request(); });
window.addEventListener('hashchange', () => { if (location.hash.slice(1) !== fullAddress()) { const d = decode(location.hash); if (d) load(d, { look: printOf(location.hash, d.st.orders.length) }); } });
window.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') choose(null); else if ((ev.key === 'c' || ev.key === 'C') && !ev.metaKey && !ev.ctrlKey && document.activeElement !== $('custom-in')) { if (!$('cut').disabled) cutNow(); } });
if (typeof ResizeObserver === 'function') new ResizeObserver(() => { dirty2 = true; request(); }).observe($('c2'));
function theme() {
  const dark = !!(mq && mq.matches);
  stage.setTheme(dark ? { front: [0.42, 0.74, 0.7], back: [0.88, 0.78, 0.52], ink: [0.93, 0.93, 0.95], hi: [1.0, 0.84, 0.25] } : { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16], hi: [1.0, 0.77, 0.0] });
  dirty2 = dirty3 = true; request();
}
if (mq) { if (mq.addEventListener) mq.addEventListener('change', theme); else if (mq.addListener) mq.addListener(theme); }

{ const d = decode(location.hash); if (d) load(d, { look: printOf(location.hash, d.st.orders.length) }); else load(makeModel([3, 3, 3, 3])); }
theme();
if (!stage.ok) $('hint3').textContent = 'This browser has no WebGL2: the surface cannot be drawn here.';
// for the checks (tools/check.mjs): the page's state in plain words
window.fn = { state: () => ({ sig: m.st.orders.join(''), kind: m.kind, cuts: cutsOf(m), pieces: piecesOf(m), sel: sel.map(keyOf), moving: phases.length > 0, address: fullAddress(), print: print.chain ? 'chain' : 'commas', theta: print.theta.slice(), canCut: !$('cut').disabled }), choose: (k) => choose(k), cut: cutNow, join: joinNow, stage, disc, scene: () => sc, model: () => m, collar: () => collar, times };
