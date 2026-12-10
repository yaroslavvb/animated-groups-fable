// guesthelp.js — Accessible help-popover toggle and rAF opacity cross-fade for Surface guest views (Zip/Unfold).

/** Wire button `key` to toggle popover `note` with focus handoff, Escape handling, and outside click dismissal. */
export function createHelp(key, note, { onToggle = null } = {}) {
  let open = false;
  if (!key || !note) return { isOpen: () => false, open() {}, close() {} };
  if (!note.hasAttribute('tabindex')) note.setAttribute('tabindex', '-1');
  const focusQuiet = (el) => { try { el.focus({ preventScroll: true }); } catch { /* ignore */ } };
  const set = (on, keyboard) => {
    on = !!on;
    if (on === open) return;
    open = on;
    key.setAttribute('aria-expanded', String(on));
    note.hidden = !on;
    if (on) focusQuiet(note);
    else if (keyboard || note.contains(document.activeElement)) focusQuiet(key);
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
