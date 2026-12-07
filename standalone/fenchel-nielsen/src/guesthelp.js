// guesthelp.js — the small question mark of a view that plays in the Surface's box (Zip it up, Unfold), and its note.
//
// His note, Sun 6 Dec 2026, 15:39: "The zip it up interface needs to be improved. Maybe, uh, maybe give a small
// explanation of what I'm doing ... Maybe have a little question mark where people can click to figure out what the
// zip it up functionality actually doing."
//
// (He took a "?" that explained how to use the PAGE away on 3 Dec, and on 4 Dec asked for one that gives background:
// that is the ⓘ's sheet. This one is asked for by name, inside the view, and says what the view does.)
//
// One key, one note. The key says whether the note is open (aria-expanded) and which it is (aria-controls). Opened,
// the note takes the keyboard, so that a screen reader reads it; closed, the key has the keyboard back. It closes by
// the key itself, by Escape (before anything else of the page hears that Escape), and by a press anywhere outside it.

/**
 * createHelp(key, note, { onToggle }) -> { isOpen, open, close }
 *   key    the button; note   the element it opens (it is given tabindex -1 if it has none)
 */
export function createHelp(key, note, { onToggle = null } = {}) {
  let open = false;
  if (!key || !note) return { isOpen: () => false, open() {}, close() {} };
  if (!note.hasAttribute('tabindex')) note.setAttribute('tabindex', '-1');
  const set = (on, keyboard) => {
    on = !!on;
    if (on === open) return;
    open = on;
    key.setAttribute('aria-expanded', String(on));
    note.hidden = !on;
    if (on) { try { note.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ } }
    else if (keyboard || note.contains(document.activeElement)) { try { key.focus({ preventScroll: true }); } catch { /* no matter */ } }
    if (onToggle) onToggle(on);
  };
  key.setAttribute('aria-expanded', 'false');
  note.hidden = true;
  key.addEventListener('click', (ev) => { set(!open, true); ev.stopPropagation(); });
  document.addEventListener('pointerdown', (ev) => {
    if (!open || !(ev.target instanceof Node)) return;
    if (!note.contains(ev.target) && !key.contains(ev.target)) set(false, false);
  }, true);
  document.addEventListener('keydown', (ev) => {
    if (!open || ev.key !== 'Escape') return;
    set(false, true);
    ev.preventDefault(); ev.stopPropagation();
  }, true);
  return { isOpen: () => open, open: () => set(true, true), close: () => set(false, false) };
}

/**
 * fade(parts, ms, done) -> a function that ends it at once
 *   parts   [{ els, from, to }]: the opacity of each of `els` runs from `from` to `to` (an opacity of 1 is written as
 *           none, so that an element at rest carries no style of this)
 * One picture gives way to another in the same box: never at a stroke. On the frame clock, and not by a CSS
 * transition (page.css: the page keeps clear of those, for the iPad's 120 Hz). ms 0: at once.
 */
export function fade(parts, ms, done = null) {
  const set = (u) => {
    for (const p of parts) {
      const v = p.from + (p.to - p.from) * u, s = v >= 0.999 ? '' : String(Math.round(Math.max(0, v) * 1000) / 1000);
      for (const el of p.els) if (el && el.style.opacity !== s) el.style.opacity = s;
    }
  };
  if (!(ms > 0) || typeof requestAnimationFrame !== 'function') { set(1); if (done) done(); return () => {}; }
  let id = 0, t0 = -1, over = false;
  const finish = () => { if (over) return; over = true; if (id) cancelAnimationFrame(id); id = 0; set(1); if (done) done(); };
  const tick = (t) => {
    id = 0;
    if (over) return;
    if (t0 < 0) t0 = t;
    const u = Math.min(1, (t - t0) / ms);
    set(u * u * (3 - 2 * u));
    if (u < 1) id = requestAnimationFrame(tick); else { over = true; if (done) done(); }
  };
  set(0);
  id = requestAnimationFrame(tick);
  return finish;
}
