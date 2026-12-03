// custom-ui.js — the text field after the chips: any orbifold, typed (including ∞ via ∞ button or typing `i`).
//
//   createCustomField({ resolve, show, shown, isCustom, labelOf }) -> { sync, fill, ... }
//     resolve(text)   the family key of a signature the page can show, or null (handles.js normalizeFamilyKey)
//     show(key)       put that family on the page
//     shown()         the key of the family on the page now
//     isCustom(key)   is that family one made here (not one of the page's chips)
//     labelOf(key)    how the page writes it (234∗5, 333∗∞, 22∗∞)

import { readSignature, whyNot, prettyOf, cursorTokenIndex } from './custom.js';
import { parseIdeal, sigTextAscii } from './ideal.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Why the text of the field is not on the page: { kind, html, tries } or null (nothing typed, or it is shown). */
export function noteFor(text) {
  if (!String(text || '').trim()) return null;
  const sig = readSignature(text);
  if (!sig) return { kind: 'bad', tries: [], html: 'Not a signature. A digit 2–9 (or ∞, typed i) is a cone point, ∗ a mirror (orders after it are its corners), × a crosscap, o a handle.' };
  const w = whyNot(sig);
  if (!w || w.kind === 'empty') return null;
  const name = `<b>${esc(prettyOf(sig))}</b>`;
  const html = w.kind === 'frieze' ? `${name} is flat (a frieze strip), not hyperbolic.`
    : w.kind === 'cone' ? `No pattern has ${name}: one cone point cannot stand alone.`
      : w.kind === 'cones' ? `No pattern has ${name}: two cone points alone must be of one order.`
        : w.kind === 'corner' ? `No pattern has ${name}: a mirror cannot have one corner alone.`
          : w.kind === 'corners' ? `No pattern has ${name}: a mirror's two corners alone must be of one order.`
            : `No pattern has ${name}.`;
  return { kind: w.kind, tries: w.tries, html };
}

export function createCustomField({ resolve, show, shown, isCustom, labelOf, onCursor }) {
  const field = document.getElementById('custom-in'), pop = document.getElementById('custom-pop'), bar = field.closest('.ctrl-bar');
  const infBtn = document.getElementById('custom-inf');
  let sticky = false;
  let lastCursor = null;
  // A press on a suggestion has to reach its click. Safari's engine sends no click at all after a touch whose
  // pointerdown was cancelled, and with the pointerdown left alone the field's blur (on the touch's mousedown) emptied
  // the note before the click could land on it. So only the mousedown is cancelled (the caret stays in the field),
  // and the note is held, untouched, while a press is on one of its links.
  let pressing = false, pressTimer = 0, noteHtml = '';

  const keyOf = () => { const sig = readSignature(field.value); return sig && field.value.trim() ? resolve(sigTextAscii(sig)) : null; };
  const focused = () => document.activeElement === field;
  const cursorIdx = () => {
    const k = focused() ? keyOf() : null;
    return k && k === shown() ? cursorTokenIndex(field.value, field.selectionStart, field.selectionEnd) : null;
  };
  function emitCursor({ force = false } = {}) {
    const next = cursorIdx();
    if (!force && next === lastCursor) return;
    lastCursor = next;
    if (onCursor) onCursor(next);
  }

  /** The note goes right under the field, inside the row of chips, wherever the row has wrapped the field to. */
  function place() {
    if (pop.hidden) return;
    const b = bar.getBoundingClientRect(), f = field.getBoundingClientRect();
    pop.style.maxWidth = Math.min(b.width, 520) + 'px';
    pop.style.top = f.bottom - b.top + 2 + 'px';
    pop.style.left = '0px';
    pop.style.left = Math.max(0, Math.min(f.left - b.left, b.width - pop.offsetWidth)) + 'px';
  }

  function paint() {
    const key = keyOf();
    field.dataset.on = key && key === shown() && isCustom(key) ? '1' : '0';
    const note = focused() || sticky || pressing ? noteFor(field.value) : null;
    if (!note) {
      pop.hidden = true;
      pop.textContent = '';
      noteHtml = '';
    } else {
      const tries = note.tries.length ? ` <span class="tries">Try ${note.tries.map((t) => `<button type="button" class="trylink" data-k="${esc(t)}">${esc(prettyOf(parseIdeal(t)))}</button>`).join(' ')}</span>` : '';
      const html = note.html + tries;
      if (html !== noteHtml) { pop.innerHTML = html; noteHtml = html; }   // the same note is left as it is: its links are not rebuilt under a finger
      pop.hidden = false;
      place();
    }
    emitCursor();
  }

  /** Read the field; what it holds goes onto the page as soon as the page can show it. */
  function take() {
    const key = keyOf();
    if (key && key !== shown()) show(key);
    paint();
  }
  const nope = () => { field.classList.remove('nope'); void field.offsetWidth; field.classList.add('nope'); };

  /** Convert typed `i` / `I` to `∞` inside valid signature input while preserving the caret position. */
  function convertTypedInf() {
    const v = field.value;
    if (!/[iI]/.test(v)) return;
    if (!/^[2-9iI∞*∗＊⋆✱×✕✖xX○◦∘◯oO0\s,;·]+$/.test(v)) return;
    const s0 = field.selectionStart, s1 = field.selectionEnd;
    field.value = v.replace(/[iI]/g, '∞');
    if (typeof s0 === 'number' && typeof s1 === 'number') {
      try { field.setSelectionRange(s0, s1); } catch {}
    }
  }

  field.addEventListener('input', () => {
    sticky = false;
    convertTypedInf();
    take();
  });
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); take(); if (!keyOf()) nope(); }
    else if (e.key === 'Escape') { sticky = false; field.blur(); }
  });
  field.addEventListener('keyup', emitCursor);
  field.addEventListener('mouseup', emitCursor);
  field.addEventListener('select', emitCursor);
  field.addEventListener('focus', paint);
  field.addEventListener('blur', () => { if (pressing) return; sticky = false; paint(); });
  field.addEventListener('click', () => { take(); emitCursor(); });
  document.addEventListener('selectionchange', () => { if (focused()) emitCursor(); });

  if (infBtn) {
    infBtn.addEventListener('mousedown', (e) => { e.preventDefault(); });   // the caret stays in the field (a cancelled pointerdown would cost a touch its click in Safari)
    infBtn.addEventListener('click', () => {
      const v = field.value;
      const s0 = typeof field.selectionStart === 'number' ? field.selectionStart : v.length;
      const s1 = typeof field.selectionEnd === 'number' ? field.selectionEnd : v.length;
      field.value = v.slice(0, s0) + '∞' + v.slice(s1);
      sticky = false;
      field.focus({ preventScroll: true });
      try { field.setSelectionRange(s0 + 1, s0 + 1); } catch {}
      take();
    });
  }

  const onLink = (e) => !!(e.target && e.target.closest && e.target.closest('.trylink'));
  const endPress = () => {
    if (!pressing) return;
    pressing = false;
    clearTimeout(pressTimer);
    if (!focused()) { sticky = false; paint(); }
  };
  const press = (e) => {
    if (!onLink(e)) return;
    pressing = true;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(endPress, 900);   // a press that never became a click (the finger slid off) lets the note go
  };
  pop.addEventListener('pointerdown', press);
  pop.addEventListener('touchstart', press, { passive: true });
  pop.addEventListener('mousedown', (e) => { if (!onLink(e)) return; press(e); e.preventDefault(); });
  pop.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.trylink');
    if (!b) return;
    pressing = false;
    clearTimeout(pressTimer);
    const sig = parseIdeal(b.dataset.k);
    field.value = sig ? prettyOf(sig) : b.dataset.k;
    sticky = false;
    field.focus({ preventScroll: true });
    take();
  });
  window.addEventListener('resize', place);

  return {
    sync() {
      const k = shown();
      if (isCustom(k) && keyOf() !== k && !focused() && (keyOf() || !field.value.trim())) field.value = labelOf(k);
      paint();
    },
    fill(text) {
      field.value = String(text);
      sticky = true;
      take();
    },
    type(text) { field.value = text; field.dispatchEvent(new Event('input', { bubbles: true })); },
    text: () => field.value,
    cursor: cursorIdx,
    on: () => field.dataset.on === '1',
    why: () => { const n = noteFor(field.value); return n ? { kind: n.kind, tries: n.tries } : null; },
    said: () => (pop.hidden ? '' : pop.textContent),
  };
}
