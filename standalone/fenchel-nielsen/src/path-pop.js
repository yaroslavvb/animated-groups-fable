// The card of Play's path (play-path.js): a pace, the other way, on a wallpaper a dial of its closed lines, and a
// link to hand on. His note of Sun 6 Dec 2026, 18:41: "maybe like double click on the play button or long hold or
// something that's not obvious, which allows me to specify the play trajectory ... share it with people."
// It opens under the Play key when the key is held (or pressed with the right button, or the menu key).
import { PATH, RATE_SLIDER, rateOfSlider, sliderOfRate, isOwnPath } from './play-path.js';

const NS = 'http://www.w3.org/2000/svg';
const rad = (d) => (d * Math.PI) / 180;

/**
 * deps: { pop, key, getPath, setPath, can() → { rate, reverse, dir }, ticks() → degrees, ownDir() → degrees | null,
 *         link() → the address to hand on, copy(text) → Promise, onOpen(), onClose() }
 */
export function createPathPop(deps) {
  const pop = deps.pop;
  if (!pop) return { open() {}, close() {}, isOpen: () => false, sync() {}, state: () => ({ open: false }) };
  const q = (id) => pop.querySelector('#' + id);
  const rate = q('path-rate'), rateOut = q('path-rate-out'), rev = q('path-rev'), wayRow = q('path-way-row');
  const dirRow = q('path-dir-row'), dial = q('path-dial'), dirOut = q('path-dir-out');
  const link = q('path-link'), copy = q('path-copy'), own = q('path-own'), said = q('path-said');
  let open = false, ticks = [], saidTimer = 0, watch = 0, copies = 0;
  // (the slider's ends are the pace's: a quarter of the page's own, to sixteen times it)
  rate.min = String(RATE_SLIDER.min); rate.max = String(RATE_SLIDER.max);

  const say = (text) => { said.textContent = text; clearTimeout(saidTimer); if (text) saidTimer = setTimeout(() => { said.textContent = ''; }, 2600); };
  const nearest = (deg) => {
    let best = null;
    for (const t of ticks) { const d = Math.abs(((t - deg + 540) % 360) - 180); if (best === null || d < best.d) best = { d, t }; }
    return best ? best.t : null;
  };

  function drawDial() {
    const p = deps.getPath(), at = p.dir !== null ? nearest(p.dir) : deps.ownDir();
    const shown = at === null || at === undefined ? null : p.rate < 0 ? (at + 180) % 360 : at;
    while (dial.firstChild) dial.removeChild(dial.firstChild);
    const add = (name, attrs) => { const e = document.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); dial.appendChild(e); return e; };
    add('circle', { cx: 0, cy: 0, r: 40, class: 'path-ring' });
    for (const t of ticks) add('circle', { cx: (40 * Math.cos(rad(t))).toFixed(2), cy: (-40 * Math.sin(rad(t))).toFixed(2), r: p.dir !== null && t === at ? 4.6 : 2.6, class: 'path-tick' + (p.dir !== null && t === at ? ' on' : ''), 'data-deg': t });
    if (shown !== null) {
      const c = Math.cos(rad(shown)), s = -Math.sin(rad(shown));
      add('path', { d: `M ${(-22 * c).toFixed(2)} ${(-22 * s).toFixed(2)} L ${(26 * c).toFixed(2)} ${(26 * s).toFixed(2)} M ${(26 * c - 9 * c + 6 * s).toFixed(2)} ${(26 * s - 9 * s - 6 * c).toFixed(2)} L ${(26 * c).toFixed(2)} ${(26 * s).toFixed(2)} L ${(26 * c - 9 * c - 6 * s).toFixed(2)} ${(26 * s - 9 * s + 6 * c).toFixed(2)}`, class: 'path-arrow' + (p.dir === null ? ' own' : '') });
    }
    dial.setAttribute('aria-valuenow', String(at === null || at === undefined ? 0 : at));
    dial.setAttribute('aria-valuetext', p.dir === null ? 'the page\'s own line' : `${at} degrees`);
    dirOut.textContent = p.dir === null ? 'the shortest' : `${at}°`;
  }

  function sync() {
    if (!open) return;
    const p = deps.getPath(), can = deps.can();
    // (the slider is left where the hand put it while that still means the path's pace: in the middle it holds the
    //  page's own over a stretch, and a step of the keyboard must be able to leave it)
    if (rateOfSlider(rate.value) !== Math.abs(p.rate)) rate.value = String(sliderOfRate(p.rate));
    rate.disabled = !can.rate;
    rateOut.textContent = '×' + Math.abs(p.rate);
    wayRow.hidden = !can.reverse;
    rev.setAttribute('aria-pressed', p.rate < 0 ? 'true' : 'false');
    dirRow.hidden = !can.dir;
    if (can.dir) { ticks = deps.ticks(); drawDial(); }
    own.disabled = isOwnPath(p);
    const l = deps.link();
    if (link.value !== l) link.value = l;
  }

  const set = (next) => { deps.setPath({ ...deps.getPath(), ...next }); sync(); };
  rate.addEventListener('input', () => { const p = deps.getPath(); set({ rate: Math.sign(p.rate) * rateOfSlider(rate.value) }); });
  rev.addEventListener('click', () => { const p = deps.getPath(); set({ rate: -p.rate }); });
  own.addEventListener('click', () => { deps.setPath(null); sync(); say('The page\'s own path'); });
  const dialTo = (ev) => {
    const b = dial.getBoundingClientRect(), x = ev.clientX - (b.left + b.width / 2), y = ev.clientY - (b.top + b.height / 2);
    if (Math.hypot(x, y) < 6 || !ticks.length) return;
    const t = nearest(((Math.atan2(-y, x) * 180) / Math.PI + 360) % 360);
    const p = deps.getPath();
    if (t !== null) set({ dir: p.rate < 0 ? (t + 180) % 360 : t });
  };
  let dialHeld = false;
  dial.addEventListener('pointerdown', (ev) => { dialHeld = true; try { dial.setPointerCapture(ev.pointerId); } catch { /* (no capture: the move is read while over the dial) */ } dialTo(ev); ev.preventDefault(); });
  dial.addEventListener('pointermove', (ev) => { if (dialHeld) dialTo(ev); });
  const dialUp = () => { dialHeld = false; };
  dial.addEventListener('pointerup', dialUp); dial.addEventListener('pointercancel', dialUp);
  dial.addEventListener('keydown', (ev) => {
    const d = ev.key === 'ArrowRight' || ev.key === 'ArrowUp' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowDown' ? -1 : 0;
    if (!d || !ticks.length) return;
    const p = deps.getPath(), at = p.dir !== null ? nearest(p.dir) : nearest(deps.ownDir() ?? 0), i = ticks.indexOf(at);
    set({ dir: ticks[(i + d + ticks.length) % ticks.length] });
    ev.preventDefault(); ev.stopPropagation();
  });
  copy.addEventListener('click', () => {
    const text = deps.link();
    link.value = text;
    Promise.resolve().then(() => deps.copy(text)).then(() => { copies++; say('Link copied'); }, () => { link.focus(); link.select(); say('Copy it from the field'); });
  });
  link.addEventListener('focus', () => link.select());
  // (Escape shuts it wherever the keyboard is: a key of the card that went gray leaves it on the page)
  const esc = (ev) => { if (open && ev.key === 'Escape') { close(true); ev.preventDefault(); ev.stopPropagation(); } };
  const outside = (ev) => { if (open && !pop.contains(ev.target) && !(deps.key && deps.key.contains(ev.target))) close(false); };

  function place() {
    const k = deps.key.getBoundingClientRect(), w = pop.offsetWidth, vw = document.documentElement.clientWidth;
    pop.style.left = Math.round(Math.max(8, Math.min(vw - w - 8, k.left + k.width / 2 - w / 2))) + 'px';
    pop.style.top = Math.round(k.bottom + 8) + 'px';
  }
  function openPop() {
    if (open) return;
    open = true; pop.hidden = false;
    if (deps.key) deps.key.setAttribute('aria-expanded', 'true');
    sync(); place(); say('');
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', esc, true);
    window.addEventListener('resize', place);
    watch = setInterval(() => { if (document.activeElement !== link) sync(); }, 400);   // (the link follows the picture as it is moved)
    if (deps.onOpen) deps.onOpen();
    rate.focus({ preventScroll: true });
  }
  function close(back = false) {
    if (!open) return;
    open = false; pop.hidden = true;
    if (deps.key) deps.key.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', esc, true);
    window.removeEventListener('resize', place);
    clearInterval(watch);
    if (back && deps.key) deps.key.focus({ preventScroll: true });
    if (deps.onClose) deps.onClose();
  }
  return {
    open: openPop, close, sync, isOpen: () => open,
    state: () => ({ open, hold: PATH.hold, ticks: ticks.slice(), link: open ? link.value : '', copies, said: said.textContent, dirShown: !dirRow.hidden, wayShown: !wayRow.hidden }),
  };
}
