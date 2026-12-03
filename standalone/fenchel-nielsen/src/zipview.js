// zipview.js — "Zip it up": the surface made from one patch, a zip at a time, forward and back.
//
// His ask, Thu 3 Dec 2026: "under "Surface", add an option launch interactive visualization to see how this surface is
// constructed using patches. IE, this visualization -- https://spacesheep.dev/@yaroslavvb/classification-of-surfaces
// #prove&k=strange, have a simple forward/backward navigation that lets me go forward or backward in the
// zipping/unzipping process."
//
// The bookkeeping, the drawing and the motion of a zip are Classification of Surfaces' own (zipper/engine.js,
// view.js, moves.js, on its stage and The Folding's renderer), bundled into this page; nothing of them is changed.
// What is here: the patch of THIS surface (zipword.js), a fixed order of zips, and a player that runs a zip's
// motion forward or backward.
//
// A zip's motion is a list of phases inside moves.js (playZip plays them and does not hand them out). They are
// taken from it by playing the zip once on a stage that draws nothing: it notes each phase's scene and its step
// function and goes straight on to the next. The phases are then played on the real stage, in order with u from 0
// to 1, or in reverse order with u from 1 to 0: every phase's picture is a function of u alone.

import { fromWords, zip, zips, isDone, countsOf } from '../../classification-of-surfaces/src/zipper/engine.js';
import { buildScene, nextLooks, polyLook, rimKeys, makeNeighbours, fits, ballOf, slots } from '../../classification-of-surfaces/src/zipper/view.js';
import { playZip } from '../../classification-of-surfaces/src/zipper/moves.js';
import { createStage } from '../../classification-of-surfaces/src/stage.js';
import { THEME, setDark } from '../../classification-of-surfaces/src/theme.js';
import { sayStart, sayZip, sayDone, whatOf } from './zipword.js';

const rgbOf = (hex) => { const h = String(hex || '').replace('#', ''), v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h; const n = parseInt(v, 16); return Number.isFinite(n) && v.length === 6 ? [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] : [0.4, 0.4, 0.45]; };

/**
 * All the steps of a patch, worked out at once (pure bookkeeping, no drawing):
 *   hist[k]   { state, looks } after k zips;   steps[k]   what takes hist[k] to hist[k + 1]
 * A step the twelve-site ball has no room for ends the list (tooBig).
 */
export function stepsOf(patch) {
  const state0 = fromWords(patch.words);
  const hist = [{ state: state0, looks: state0.comps.map(() => polyLook()) }], steps = [];
  let tooBig = false;
  for (const id of patch.order) {
    const { state: before, looks: looksBefore } = hist[hist.length - 1];
    const where = zips(before).get(id);
    if (!where) break;
    // two rims of one ball are joined by a tube: the two holes have to be neighbours first (as Zip it up does)
    let looks0 = looksBefore;
    if (where[0].c === where[1].c && where[0].r !== where[1].r && looksBefore[where[0].c].kind === 'ball') {
      looks0 = looksBefore.slice();
      const old = looksBefore[where[0].c], l = { kind: 'ball', rims: new Map(old.rims), tubes: old.tubes.map((t) => ({ ...t })), caps: old.caps.slice() };
      const keys = rimKeys(before.comps[where[0].c]);
      makeNeighbours(l, keys[where[0].r], keys[where[1].r]);
      looks0[where[0].c] = l;
    }
    const { state: after, info } = zip(before, id);
    if (!fits(after.comps[info.to])) { tooBig = true; break; }
    const looksAfter = nextLooks(looks0, before, info, after);
    steps.push({ id, before, looks0, after, looksAfter, info });
    hist.push({ state: after, looks: looksAfter });
  }
  return { hist, steps, tooBig, done: isDone(hist[hist.length - 1].state), counts: hist[hist.length - 1].state.comps.map(countsOf) };
}

/**
 * createZipView(els, opts) -> { open, close, isOpen, pos, go, to, theme, state }
 *   els    { root, canvas, labels, cap, back, next, first, count, close, more, title }
 *   opts   { isDark(), onChange() }: is the page dark now; something of the view changed (the address follows)
 */
export function createZipView(els, { isDark = () => false, onChange = () => {} } = {}) {
  let stage = null, patch = null, all = null, pos = 0, busy = null, open = false, picks = [], name = '', sig = '', back = null, plays = 0;
  const N = () => (all ? all.steps.length : 0);
  const colorOf = (id) => { const z = patch && patch.zips.get(id); return z ? z.rgb : [0.4, 0.4, 0.45]; };
  const nextId = () => (pos < N() ? all.steps[pos].id : null);

  function syncTheme() {
    if (!stage) return;
    setDark(!!isDark());
    stage.R.setStyle({ front: THEME.front, back: THEME.back, opacity: THEME.opacity, background: null });
  }
  function ensureStage() {
    if (stage) return stage;
    stage = createStage(els.canvas, els.labels);
    // (the stage follows the device's light or dark setting by itself; the page may be set the other way: say so after it)
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    if (mq && mq.addEventListener) mq.addEventListener('change', () => { syncTheme(); if (open && !busy) show(false); });
    syncTheme();
    return stage;
  }

  /**
   * The points zipped among the first k steps, as dots on the ball that `looks` draws. A cone point is where its
   * seam ended; the tidy picture keeps no seam, so the dots stand in a ring round the place where the patch's rim
   * was when they were zipped (site 0 of the ball: the rim stays there while the points are zipped), in the patch's
   * order. They ride the ball: it is turned anew whenever what stands on it changes.
   */
  function dotsFor(k, looks) {
    if (!all || !looks.length || looks[0].kind !== 'ball') return [];
    const pts = [];
    for (let i = 0; i < k && i < all.steps.length; i++) { const z = patch.zips.get(all.steps[i].id); if (z.kind === 'cone' || z.kind === 'cusp') pts.push(z); }
    if (!pts.length) return [];
    const slot = slots(looks.length).list[0], site = ballOf(slot, 20, looks[0]).sites[0].site, rho = 0.55 * slot.R;
    return pts.map((z) => { const phi = Math.PI / 2 + (2 * Math.PI * z.index) / Math.max(1, z.of); return { p: site.point(rho * Math.cos(phi), rho * Math.sin(phi), 0.012 * slot.R), color: z.rgb, size: 9, alpha: 1, xray: 0.3, shape: 'dot' }; });
  }

  /** The tidy picture of what is zipped so far: the next pair is drawn bolder. Nothing is named: a pair is two edges of one colour. */
  function show(reframe) {
    if (!stage || !all) return;
    const { state, looks } = all.hist[pos];
    const built = buildScene(state, looks, { colorOf, hot: nextId, n: state.comps.length > 2 ? 30 : 40 });
    picks = built.picks;
    const dots = dotsFor(pos, looks);
    stage.extraMarkers = dots.length ? () => dots : null;
    const flat = looks.every((l) => l.kind === 'poly');
    stage.setScene(built.scene, flat ? { center: built.frame.center, radius: built.frame.radius * 0.8 } : built.frame, reframe);
    panel();
  }

  const dot = (id) => `<i class="zip-dot" style="background:${patch.zips.get(id).color}"></i>`;
  function panel() {
    const n = N(), z = pos < n ? patch.zips.get(all.steps[pos].id) : null, zb = pos > 0 ? patch.zips.get(all.steps[pos - 1].id) : null;
    els.count.textContent = n ? `${pos} of ${n}` : '';
    els.back.disabled = pos <= 0; els.first.disabled = pos <= 0; els.next.disabled = pos >= n;
    els.back.innerHTML = `<span class="zip-arrow" aria-hidden="true">◀</span><span class="zip-what">${zb ? dot(zb.id) : ''}Unzip</span>`;
    els.next.innerHTML = `<span class="zip-what">${z ? dot(z.id) + 'Zip' : 'All zipped'}</span><span class="zip-arrow" aria-hidden="true">▶</span>`;
    els.back.setAttribute('aria-label', zb ? 'Back: unzip ' + whatOf(zb) : 'Back'); els.next.setAttribute('aria-label', z ? 'Forward: zip ' + whatOf(z) : 'All zipped');
    let say = pos === 0 ? sayStart(patch) : sayZip(zb, pos === 1);
    if (pos >= n && n) say += ' ' + (all.done ? sayDone(patch, name) : all.tooBig ? 'What is left makes more holes and handles than this ball has room for.' : '');
    if (stage && !stage.R.ok) say = 'This device does not draw it. ' + say;
    els.cap.textContent = say;
    els.root.dataset.pos = String(pos); els.root.dataset.busy = busy ? '1' : '0';
    onChange();
  }

  /** The phases of a step, taken from moves.js on a stage that draws nothing. [{ scene, frame, seconds, step(u) }] */
  function capture(s) {
    const phases = [];
    let cur = null;
    const quiet = {
      R: { reducedMotion: false },
      setScene(scene, frame) { cur = { scene, frame }; },
      refresh() {},
      animate(seconds, step, done) { phases.push({ scene: cur ? cur.scene : null, frame: cur ? cur.frame : null, seconds, step }); cur = null; done(); return () => {}; },
    };
    try { playZip({ stage: quiet, before: s.before, looks: s.looks0, after: s.after, looksAfter: s.looksAfter, info: s.info, id: s.id, colorOf, done: () => {} }); } catch (e) { return []; }
    return phases;
  }

  /** Play a step's motion: dir +1 the zip, -1 the zip run backwards. land() when it is over, or cut short. */
  function play(s, dir, land) {
    const phases = stage.R.ok && !stage.R.reducedMotion ? capture(s) : [];
    if (!phases.length) { land(); return; }
    plays++;
    // (the dots of the points zipped before this step keep their places while it runs)
    const dots = dotsFor(all.steps.indexOf(s), s.looks0);
    stage.extraMarkers = dots.length ? () => dots : null;
    let i = dir > 0 ? 0 : phases.length - 1, stop = null, over = false;
    const run = () => {
      if (over) return;
      if (i < 0 || i >= phases.length) { over = true; busy = null; land(); return; }
      const ph = phases[i]; i += dir;
      if (!ph.scene && dir < 0) { run(); return; }                    // (the rest at a zip's end: nothing to run backwards)
      if (ph.scene) { ph.step(dir > 0 ? 0 : 1); stage.setScene(ph.scene, ph.frame, false); }
      stop = stage.animate(ph.seconds * (dir > 0 ? 1 : 0.85), (u) => ph.step(dir > 0 ? u : 1 - u), run);
    };
    busy = { finish() { if (over) return; over = true; if (stop) stop(); busy = null; land(); } };
    els.root.dataset.busy = '1';
    run();
  }
  /** Whatever is in motion lands at once. */
  const settle = () => { if (busy) busy.finish(); };

  /** One step forward (+1) or back (-1). A press while a step is still in motion lands it first. */
  function go(dir) {
    if (!open || !all) return;
    settle();
    if (dir > 0 && pos < N()) {
      // (what this zip does is said as it begins, to be read while it runs)
      els.cap.textContent = sayZip(patch.zips.get(all.steps[pos].id), pos === 0);
      play(all.steps[pos], 1, () => { pos++; show(false); });
    } else if (dir < 0 && pos > 0) play(all.steps[pos - 1], -1, () => { pos--; show(false); });
  }
  /** Straight to k zips done, with no motion. */
  function to(k) {
    if (!all) return;
    settle();
    pos = Math.max(0, Math.min(N(), Math.round(Number(k)) || 0));
    if (open) show(true);
  }

  els.next.addEventListener('click', () => go(1));
  els.back.addEventListener('click', () => go(-1));
  els.first.addEventListener('click', () => to(0));
  els.close.addEventListener('click', () => api.close());
  els.root.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowRight' || ev.key === ' ' || ev.key === 'Enter') { if (ev.target === els.close || ev.target === els.first || ev.target === els.more || (ev.key !== 'ArrowRight' && (ev.target === els.back || ev.target === els.next))) return; go(1); ev.preventDefault(); ev.stopPropagation(); }
    else if (ev.key === 'ArrowLeft') { go(-1); ev.preventDefault(); ev.stopPropagation(); }
    else if (ev.key === 'Home') { to(0); ev.preventDefault(); ev.stopPropagation(); }
    else if (ev.key === 'Escape') { api.close(); ev.preventDefault(); ev.stopPropagation(); }
  }, true);

  const api = {
    /**
     * Open on a patch (zipword.js patchOf). name: the surface in words, said when nothing is left to zip;
     * sig: its signature, for the title; at: how many zips are already done; link: the same patch elsewhere;
     * from: the element to give the keyboard back to on close.
     */
    open(p, { name: nm = '', sig: sg = '', at = 0, link = '', from = null } = {}) {
      patch = p; name = nm; sig = sg; back = from;
      for (const z of patch.zips.values()) z.rgb = rgbOf(z.color);
      all = stepsOf(patch);
      pos = Math.max(0, Math.min(N(), Math.round(Number(at)) || 0));
      els.title.textContent = sig;
      if (els.more) { els.more.hidden = !link; if (link) els.more.href = link; }
      els.root.hidden = false; open = true;
      document.documentElement.classList.add('zip-open');
      ensureStage();
      syncTheme();
      stage.R.resize();
      stage.R.setView({ az: 0, el: 55, zoom: 1 });
      show(true);
      try { els.next.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ }
    },
    close() {
      if (!open) return;
      settle();
      if (stage) stage.stopAll();
      open = false; els.root.hidden = true;
      document.documentElement.classList.remove('zip-open');
      onChange();
      if (back && typeof back.focus === 'function') { try { back.focus({ preventScroll: true }); } catch { /* no matter */ } }
    },
    isOpen: () => open,
    pos: () => pos,
    go, to, settle,
    /** The page turned to night or to day. */
    theme() { syncTheme(); if (open && !busy) show(false); },
    /** For the checks: where it stands and what it shows. */
    state: () => ({ open, pos, steps: N(), busy: !!busy, plays, done: !!(all && all.done && pos >= N()), tooBig: !!(all && all.tooBig), word: patch ? patch.words[0] : '', order: patch ? patch.order.slice() : [], kinds: all ? all.steps.map((s) => s.info.kind) : [], counts: all ? all.counts : [], looks: all ? all.hist[pos].looks.map((l) => l.kind) : [], picks: picks.length, drawn: !!(stage && stage.R.ok), cap: els.cap.textContent }),
  };
  return api;
}
