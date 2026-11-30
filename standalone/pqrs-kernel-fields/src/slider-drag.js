// slider-drag.js — PQRS kernel fields: a slider follows the pointer's MOTION, never its position (verification round,
// Sun 29 Nov 2026). The cards' sliders (pillows' cards.js) and the kernel panel's (panel.js) are native ranges, and a
// native range sets its value from where the pointer is: a press a pixel off the 22 px thumb moved the value there
// (verify/jumps press-off-thumb-moves: Twist 0 -> 0.063, the Pattern pane 68 % of its pixels by a mean of 27 of 255), a
// grab 5 to 9 px off the thumb's middle jumped it by up to half a thumb at the first movement (verify/devices), and
// under a finger Chrome let the first 15 px go by and then jumped the value to the finger (touch-slop-jump: 0.11 turn
// in one frame). His rule: "the only change will be when I'm actually moving the slider".
//
//   const off = relativeSliders(host, { wraps: '.pq-swrap', thumb: 22, valueAt(input), onDown(input, e), onUp(input, e) });
//
// Here the range takes no pointer event at all (page.css: pointer-events none on it); its wrap does. A press anywhere
// on the wrap (the thumb or the rail) changes nothing; while the pointer is held the value is the value at the press
// plus the pointer's horizontal travel, at the thumb's own scale (one rail of travel, the rail minus a thumb, is the
// whole range), so a thumb grabbed anywhere moves exactly with the pointer and never snaps to it. Under a finger the
// first movement the browser hands over is taken as the start (it may carry the browser's slop), never as a move.
// The slider's own code sees what it saw before, from the range itself: a pointerdown (cards.js: the grab, the
// activation of the card under a mouse), 'input' events with the value set as the browser sets it (cards.js / panel.js
// read input.value), the pointerup, and at the end of a drag that moved, one 'change' (the let-go). A press without a
// movement sends no 'input' and no 'change'. The keys are the range's own (focus is given on a mouse press, without a
// focus ring: the ring is the keyboard's, and comes with the first key).
// valueAt(input): the exact value the slider shows (a card's own number before it is rounded onto the 0.001 grid);
// onDown is called first, before the range hears of the press.
//
// Round 2 (Sun 29 Nov 2026, verify/rejumps-1 D, H; verify/revisual-1 focus-ring-on-mouse-press):
// · A value moved under a held pointer by something else (another finger on another card: the cards are coupled; two
//   fingers on one slider) is where that pointer's drag goes on from, at its next move: the drag re-bases on the value
//   as it is and the pointer where it is (before, a resting finger's first move restarted from its press value: PR|QS
//   -0.242 -> +0.010 in one frame, the Pattern pane 64 of 255 against 17 a step). The let-go sends the value the page
//   holds, rounded onto the grid (the page takes that for no move), never a value a pointer asked for before another
//   moved the slider on (the lift re-applied it: 51 of 255).
// · A mouse press focuses the range without :focus-visible (focusVisible: false where the browser has it, and the
//   wrap's data-pfocus where it does not: page.css draws no ring under it; the first key on the range drops it). Chrome
//   took the script's focus after any typing for keyboard focus and drew a ring round every pressed thumb.

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const setValue = (input, v) => {
  const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value') || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  d.set.call(input, String(v));
};
const pointerEvent = (type, e) => {
  const init = { bubbles: false, cancelable: true, pointerId: e.pointerId, pointerType: e.pointerType || 'mouse', isPrimary: e.isPrimary !== false, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: e.clientX, clientY: e.clientY };
  try { return new PointerEvent(type, init); } catch (err) { const ev = new Event(type, init); ev.pointerType = init.pointerType; ev.pointerId = init.pointerId; return ev; }
};

export function relativeSliders(host, opts = {}) {
  const WRAPS = opts.wraps || '.pq-swrap', THUMB = opts.thumb || 22, STEP = opts.step || 0.001;
  // (an own option only: an object's inherited valueOf is not one; the kernel panel's sliders, given none, threw here at
  // every press before this was so: the gate's errors check, Sun 29 Nov 2026)
  const own = (k) => Object.prototype.hasOwnProperty.call(opts, k) && typeof opts[k] === 'function';
  const valueAt = own('valueAt') ? opts.valueAt : (input) => parseFloat(input.value);
  const onDown = own('onDown') ? opts.onDown : () => {}, onUp = own('onUp') ? opts.onUp : () => {};
  const drags = new Map();                     // pointerId -> the drag under that pointer

  const hitOf = (target) => {
    const wrap = target && target.closest ? target.closest(WRAPS) : null;
    if (!wrap || !host.contains(wrap)) return null;
    const input = wrap.querySelector('input[type="range"]');
    return input && !input.disabled ? { wrap, input } : null;
  };

  function down(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const hit = hitOf(e.target);
    if (!hit) return;
    const { wrap, input } = hit;
    // no text selection, no native drag; the range's own handling never starts (it gets no pointer event)
    if (e.cancelable) e.preventDefault();
    if (e.pointerType !== 'touch') {
      // focus for the keys, but not the keyboard's ring: a pointer gave it
      if (input.dataset) input.dataset.pfocus = '1';
      try { input.focus({ preventScroll: true, focusVisible: false }); } catch (err) { /* no focus */ }
    }
    try { onDown(input, e); } catch (err) { /* the page's part; the drag goes on */ }
    const r = input.getBoundingClientRect(), min = parseFloat(input.min), max = parseFloat(input.max);
    const run = Math.max(1, r.width - THUMB), span = max - min;
    let v0 = Number(valueAt(input));
    if (!Number.isFinite(v0)) v0 = parseFloat(input.value);
    drags.set(e.pointerId, { wrap, input, type: e.pointerType || 'mouse', x0: e.clientX, v0: clamp(v0, min, max), k: span > 0 ? span / run : 0, min, max, first: true, last: null, mine: v0, moved: false });
    try { wrap.setPointerCapture(e.pointerId); } catch (err) { /* the moves come to the wrap anyway while over it */ }
    // the slider's own press, as the range would have heard it (cards.js: held, onGrab, the card made the cut)
    input.dispatchEvent(pointerEvent('pointerdown', e));
    // read again: the press may have made this card the cut (its numbers are the same; a range's min and max can be
    // re-laid by the cards' redraw)
    const d = drags.get(e.pointerId);
    if (d) { d.min = parseFloat(input.min); d.max = parseFloat(input.max); const s2 = d.max - d.min; d.k = s2 > 0 ? s2 / run : 0; d.v0 = clamp(d.v0, d.min, d.max); d.mine = now(input); }
  }
  /** The value the page holds for this slider now (NaN: none). */
  const now = (input) => { const v = Number(valueAt(input)); return Number.isFinite(v) ? v : NaN; };

  function move(e) {
    const d = drags.get(e.pointerId);
    if (!d) return;
    // moved on under this pointer by something else since its last move: the drag goes on from the value as it is
    const cur = now(d.input);
    if (Number.isFinite(cur) && Number.isFinite(d.mine) && Math.abs(cur - d.mine) > 1e-9 * Math.max(1, Math.abs(cur))) {
      d.v0 = clamp(cur, d.min, d.max); d.x0 = e.clientX; d.mine = cur; d.last = null;
      if (!d.first) return;
    }
    if (d.first) {
      d.first = false;
      // a finger's first movement may carry the browser's slop (up to 15 px it held back): it starts the drag
      if (d.type !== 'mouse') { d.x0 = e.clientX; return; }
    }
    const v = clamp(d.v0 + (e.clientX - d.x0) * d.k, d.min, d.max);
    if (d.last === null && Math.abs(v - d.v0) < 0.5 * STEP) return;          // less than half a step: nothing yet
    const vr = Math.round(v / STEP) * STEP, text = String(Number(vr.toFixed(6)));
    if (text === d.last) return;
    d.last = text; d.moved = true;
    setValue(d.input, text);
    d.input.dispatchEvent(new Event('input', { bubbles: true }));
    d.mine = now(d.input);                         // what the page made of it (a stop holds it short of the pointer)
  }

  function end(e) {
    const d = drags.get(e.pointerId);
    if (!d) return;
    drags.delete(e.pointerId);
    try { if (d.wrap.hasPointerCapture && d.wrap.hasPointerCapture(e.pointerId)) d.wrap.releasePointerCapture(e.pointerId); } catch (err) { /* released */ }
    d.input.dispatchEvent(pointerEvent('pointerup', e));
    // the let-go of a drag that moved: one 'change' with the value the page holds, rounded onto the slider's grid (the
    // page keeps its state for that: it is only its own number rounded), so that a let-go never moves anything; a slider
    // without the page's value: the last value asked for
    if (d.moved) {
      const cur = now(d.input), text = Number.isFinite(cur) ? String(Number((Math.round(clamp(cur, d.min, d.max) / STEP) * STEP).toFixed(6))) : d.last;
      if (text !== null) { setValue(d.input, text); d.input.dispatchEvent(new Event('change', { bubbles: true })); }
    }
    try { onUp(d.input, e); } catch (err) { /* the page's part */ }
  }
  // the keyboard's own focus shows its ring again
  const keyed = (e) => { const t = e.target; if (t && t.dataset && t.dataset.pfocus) delete t.dataset.pfocus; };
  const blurred = (e) => { const t = e.target; if (t && t.dataset && t.dataset.pfocus) delete t.dataset.pfocus; };

  host.addEventListener('pointerdown', down);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerup', end);
  host.addEventListener('pointercancel', end);
  host.addEventListener('lostpointercapture', end);
  host.addEventListener('keydown', keyed, true);
  host.addEventListener('focusout', blurred);
  return {
    /** Is a pointer on one of these sliders now? (input: that one) */
    held: (input = null) => { for (const d of drags.values()) if (!input || d.input === input) return true; return false; },
    destroy() {
      host.removeEventListener('pointerdown', down);
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerup', end);
      host.removeEventListener('pointercancel', end);
      host.removeEventListener('lostpointercapture', end);
      host.removeEventListener('keydown', keyed, true);
      host.removeEventListener('focusout', blurred);
    },
  };
}
