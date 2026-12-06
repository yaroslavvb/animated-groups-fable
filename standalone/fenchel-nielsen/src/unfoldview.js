// unfoldview.js — "Unfold": a flat surface opened into its tile, and the tile into its pattern, on one scrubber.
//
// His note, Sat 5 Dec 2026, 23:29 (unfold.js has all of it): "in the upper right corner there should be an unfold
// button with an appropriate icon ... the folding has the unfolding for all the wallpaper group [orbifolds], so
// incorporate it into this app ... when I click it, it will just unfold, show how it unfolds and forms a tile. I just
// need to do unfolding, don't need to do the tiling, but maybe keep the coloring scheme of the folding page ... maybe
// there should be a way to go next and do the tile. Yeah, so just give me some appropriate interface for this."
//
// The interface is The Folding's own, which he settled there on 15 Nov 2026 ("maybe the Unfold and Tile buttons
// should be in the same place so I can first unfold and then tile"): ONE scrubber from the surface (its left end)
// through the flat tile (its middle) to the pattern (its right end), Fold at its left, and at its right one button
// that reads Unfold and then Tile. The view opens on the surface and unfolds it at once; what comes after is asked
// for. A kaleidoscope's tile has no zipper, so it is its surface: its scrubber has two ends, and its unfolding is
// the pattern opening from the tile along its mirrors.
//
// The motion, the paper, the print and the copies are The Folding's modules (unfold.js); the renderer is The
// Folding's, the copy this page has already for Zip it up; the scrubber is its timeline.js. What is here is the
// wiring of its app.js for those parts (the route a button plays, which button is solid, the labels of the copies of
// a point), a view that covers the screen as Zip it up does, and the page's own frame clock under the play.

import { createRenderer } from '../../classification-of-surfaces/src/vendor/the-folding/render3d.js';
import { createTurning } from '../../classification-of-surfaces/src/turning.js';
import { createTimeline } from '../../the-folding/src/timeline.js';
import { requestFrame, cancelFrame } from './ahead.js';
import {
  buildUnfold, mapUnfold, unfoldLines, unfoldMarkers, paperOf, mapTiling, tilingLines, tilingMarkers, layoutOf, wordsAt, lineScale, tagOf,
  stateOf, stopOf, nextTarget, segmentSeconds, AT_STOP, DAY_LOOK,
} from './unfold.js';

// (The Folding's: how much faster the copies are gathered than made; where its 3D pane looks from)
const GATHER = 3.2, KALEIDO_GATHER = 1.5, REPLAY_GATHER = 7;
const HOME_VIEW = Object.freeze({ az: 0, el: 55, zoom: 1 });
/** How long the surface is shown before it begins to unfold by itself. */
export const OPEN_HOLD_MS = 450;
const NIGHT_LOOK = Object.freeze({ ink: Object.freeze([0.93, 0.93, 0.95]), cut: Object.freeze([0.66, 0.66, 0.7]), copy: Object.freeze([0.5, 0.5, 0.56]) });

/**
 * createUnfoldView(els, opts) -> { open, close, isOpen, pos, to, play, pause, theme, state }
 *   els    { root, canvas, labels, cap, fold, next, scrub, range, reset, close, title }
 *   opts   { isDark(), onChange(), onFrame(at), onStill(at), onIdle() }: is the page dark now; where the view rests
 *          changed (the address is written then); and the hooks of the page's counter of frames
 */
export function createUnfoldView(els, { isDark = () => false, onChange = () => {}, onFrame = null, onStill = null, onIdle = null } = {}) {
  let R = null, timeline = null, scene = null, lay = null, id = '', open = false, back = null;
  const state = { t: 1, tile: 0 };
  let going = null;                 // the end the play under way is headed for: 'surface' | 'pattern' | null
  let lead = 'pattern';             // the way the last play went
  let route = [], leg = null;       // the legs still ahead of the play under way, and where the leg under way ends
  let loaded = null, paperKey = '', draws = 0, plays = 0, holdTimer = 0, zHeld = false;
  let frameT = 0, inFrame = false, wasPlaying = false;
  const labelAlpha = new Map();
  const look = () => (isDark() ? NIGHT_LOOK : DAY_LOOK);
  const still = () => !!(R && R.reducedMotion);

  // ---- the picture --------------------------------------------------------------------------------------------
  function applyLabelAlpha() {
    if (!els.labels) return;
    const spans = els.labels.getElementsByClassName('r3d-label');
    for (let i = 0; i < spans.length; i++) {
      const s = spans[i], n = tagOf(s.textContent || ''), a = n ? labelAlpha.get(n) : undefined;
      const v = a === undefined || a >= 0.999 ? '' : String(Math.round(a * 1000) / 1000);
      if (s.style.opacity !== v) s.style.opacity = v;
    }
  }
  function setMarks(marks) {
    labelAlpha.clear();
    for (const m of marks) if (m.label && m.labelAlpha !== undefined) labelAlpha.set(tagOf(m.label), m.labelAlpha);
    R.setMarkers(marks);
  }
  function setPaper(t) {
    const p = paperOf(scene, t);
    if (p.key === paperKey) return;
    paperKey = p.key;
    R.setStyle({ ...p.style, background: null });
  }
  /** The state as it stands, handed to the renderer. immediate: the camera's frame jumps instead of easing. */
  function draw(immediate) {
    if (!scene || !R) return;
    draws++;
    const k = lineScale(els.canvas.clientWidth, els.canvas.clientHeight), L = look();
    try {
      if (state.t === 0 && state.tile > 0 && R.ok !== false) {
        const T = mapTiling(scene, state.tile);
        setPaper(0);
        if (loaded !== T) { R.setSurface({ positions: T.pos, indices: T.tri, uv: T.uv }); loaded = T; } else R.updatePositions(T.pos);
        if (T.frame) R.setFrame(T.frame, immediate);
        R.setLines(tilingLines(scene, state.tile, k, L));
        setMarks(tilingMarkers(scene, k, L));
      } else {
        mapUnfold(scene, state.t);
        setPaper(state.t);
        // (uv: every vertex's point of the paper, where the print is read)
        if (loaded !== scene) { R.setSurface({ positions: scene.pos, indices: scene.M.tri, uv: scene.M.xy }); loaded = scene; } else R.updatePositions(scene.pos);
        if (scene.frame) R.setFrame(scene.frame, immediate);
        R.setLines(unfoldLines(scene, k, L));
        setMarks(unfoldMarkers(scene, k, L));
      }
      R.render();
      applyLabelAlpha();
    } catch (e) { if (typeof console !== 'undefined') console.error('Unfold: drawing ' + id, e); }
  }
  /** What is being done, for a screen reader (nothing of it is seen: the page's rule since Zip it up lost its words). */
  function say() {
    if (!els.cap || !scene) return;
    const at = stopOf(lay, timeline.get());
    let text = wordsAt(scene, state);
    if (!text) text = at === 'surface' ? 'The surface: ' + scene.group.shape + '.' : at === 'tile' ? (lay.a > 0 ? 'The flat tile.' : 'The tile, which is the surface.') : at === 'pattern' ? 'The pattern.' : '';
    if (R && R.ok === false) text = 'This device does not draw it. ' + text;
    if (els.cap.textContent !== text) els.cap.textContent = text;
  }

  // ---- the journey's transport (The Folding's app.js, for these two buttons) ------------------------------------
  const restLead = () => { const j = timeline.get(); return j <= AT_STOP ? 'pattern' : j >= 1 - AT_STOP ? 'surface' : lead; };
  function syncTransport() {
    if (!timeline || !lay) return;
    const j = timeline.get(), a = lay.a, playing = timeline.isPlaying();
    const foldPlays = playing && going === 'surface', nextPlays = playing && going === 'pattern';
    const label = (btn, text) => { const l = btn.querySelector('[data-label]') || btn; if (l.textContent !== text) l.textContent = text; };
    const attr = (node, k, v) => { if (v === null) { if (node.hasAttribute(k)) node.removeAttribute(k); } else if (node.getAttribute(k) !== v) node.setAttribute(k, v); };
    const solid = playing && going ? going : restLead();
    label(els.fold, foldPlays ? 'Pause' : 'Fold');
    attr(els.fold, 'data-state', foldPlays ? 'pause' : 'fold');
    attr(els.fold, 'data-quiet', solid === 'surface' ? null : '');
    const done = !foldPlays && j <= AT_STOP;
    if (els.fold.disabled !== done) els.fold.disabled = done;
    attr(els.fold, 'aria-label', foldPlays ? 'Pause the folding' : a > 0 ? 'Fold: gather the pattern onto the tile and zip the tile up into its surface' : 'Fold the pattern along its mirrors onto the tile');
    const onFold = a > 0 && j < a - AT_STOP;
    label(els.next, nextPlays ? 'Pause' : onFold ? 'Unfold' : 'Tile');
    attr(els.next, 'data-state', nextPlays ? 'pause' : onFold ? 'unfold' : 'tile');
    attr(els.next, 'data-quiet', solid === 'pattern' ? null : '');
    attr(els.next, 'aria-label', nextPlays ? 'Pause' : onFold ? 'Unfold the surface into the flat tile' : j >= 1 - AT_STOP ? 'Tile again: make the copies of the tile once more' : 'Tile: make the copies of the tile');
    els.root.dataset.playing = playing ? '1' : '0';
    els.root.dataset.stop = stopOf(lay, j) || '';
  }
  /** Where the scrubber stands, drawn. */
  function onJourney(j) {
    const now = stateOf(lay, j);
    state.t = now.t; state.tile = now.tile;
    draw(false);
    syncTransport();
    if (timeline.isPlaying()) { wasPlaying = true; if (onFrame && inFrame) onFrame(frameT); }
  }
  function rest() {
    if (wasPlaying) { wasPlaying = false; if (onIdle) onIdle(); }
    say();
    onChange();
  }
  /** One leg: to `target` at the speed of its half of the journey (the copies are gathered `gather` times as fast). */
  function startLeg(target, gather = 1) {
    const j = timeline.get();
    if (Math.abs(target - j) < 1e-9) return false;
    if (still()) { timeline.set(target); onJourney(target); return false; }      // (nothing moves by itself: the leg is its end)
    timeline.setDuration(Math.max(0.2, segmentSeconds(lay, j, target, gather)) / Math.abs(target - j));
    leg = target;
    plays++;
    timeline.play(target);
    return true;
  }
  function stepRoute() {
    while (route.length) { const nx = route.shift(); if (startLeg(nx.j, nx.gather)) { syncTransport(); return; } }
    going = null; leg = null;
    syncTransport();
    rest();
  }
  function playRoute(points, toward) { route = points.slice(); going = toward; lead = toward; stepRoute(); }
  /** A play ended: at the end of its leg (the next leg, or done), or paused part-way, or the thumb was taken. */
  function afterPlay() {
    if (!timeline || timeline.isPlaying()) return;
    if (leg !== null && Math.abs(timeline.get() - leg) < 1e-9) { stepRoute(); return; }
    route = []; going = null; leg = null;
    syncTransport();
    rest();
  }
  function pausePlay() { route = []; timeline.stop(); }
  /** Fold (toward 'surface': all the way) or Unfold / Tile (toward 'pattern': to the next stop; at the pattern: again). */
  function playToward(dir) {
    if (!timeline || !lay) return;
    cancelHold();
    const j = timeline.get(), a = lay.a;
    if (dir === 'surface') {
      if (j <= AT_STOP) return;
      const pts = [];
      if (j > a + AT_STOP) pts.push({ j: a, gather: a > 0 ? GATHER : KALEIDO_GATHER });
      if (a > 0) pts.push({ j: 0, gather: 1 });
      playRoute(pts, 'surface');
      return;
    }
    if (j >= 1 - AT_STOP) { playRoute([{ j: a, gather: REPLAY_GATHER }, { j: 1, gather: 1 }], 'pattern'); return; }
    playRoute([{ j: nextTarget(lay, j, 'pattern'), gather: 1 }], 'pattern');
  }
  const toggle = () => { if (!timeline) return; cancelHold(); if (timeline.isPlaying()) pausePlay(); else playToward(restLead()); };
  function cancelHold() { if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; } }
  /** The journey set from outside (an address, a check): no play. */
  function setJourney(j) {
    cancelHold();
    route = []; going = null; leg = null;
    timeline.set(Math.max(0, Math.min(1, Number(j) || 0)));
    const now = stateOf(lay, timeline.get());
    state.t = now.t; state.tile = now.tile;
    draw(true);
    syncTransport();
    rest();
  }

  // ---- the parts, made when the view is first opened ---------------------------------------------------------------
  // A hand that turns the picture draws frames too (the renderer does, by itself): while the view changes, every
  // frame in which it has changed is told to the page's counter, as Zip it up tells its own.
  let watchId = 0, watchKey = '', watchStill = 0, watchLive = false;
  const viewKey = () => { try { return JSON.stringify(R.getView()); } catch { return ''; } };
  function watchTick(t) {
    watchId = 0;
    if (!open || !R) { watchLive = false; return; }
    const k = viewKey(), playing = !!(timeline && timeline.isPlaying());
    if (k !== watchKey) { watchKey = k; watchStill = 0; watchLive = true; if (onFrame && !playing) onFrame(t); }
    else if (watchLive) { watchStill++; if (watchStill <= 2) { if (onStill && !playing) onStill(t); } else { watchLive = false; if (onIdle && !playing) onIdle(); } }
    else watchStill++;
    if (watchStill < 45) watchId = requestAnimationFrame(watchTick);
  }
  function watchView() {
    if (!R || !(onFrame || onIdle)) return;
    watchStill = 0;
    if (!watchId) { if (!watchLive) watchKey = viewKey(); watchId = requestAnimationFrame(watchTick); }
  }
  function zoomBy(f) {
    const v = R.getView();
    if (!v || !v.q) return;
    R.setView({ q: v.q, zoom: Math.max(0.5, Math.min(3.2, f === 0 ? 1 : (v.zoom || 1) * f)) });
    R.render();
    watchView();
  }
  function ensure() {
    if (R) return;
    R = createRenderer(els.canvas, { labelLayer: els.labels });
    createTurning(R, els.canvas.parentElement, els.canvas);
    for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown']) els.canvas.addEventListener(type, watchView, { passive: true });
    if (typeof MutationObserver === 'function' && els.labels) new MutationObserver(applyLabelAlpha).observe(els.labels, { childList: true, characterData: true, subtree: true });
    timeline = createTimeline({
      slider: els.range, button: null, keyTarget: null,
      // (the play runs on the page's frame clock: a frame is drawn straight after the browser's call, with its time)
      raf: (f) => requestFrame((t) => { frameT = t; inFrame = true; try { f(); } finally { inFrame = false; } }),
      caf: (h) => cancelFrame(h),
      now: () => (inFrame ? frameT : performance.now()),
      toggle,
      onChange: (j) => onJourney(j),
      // (a play has ended or been paused: go on once the frame's last j is in; onState comes before onChange)
      onState: (st) => { if (st !== 'pause') Promise.resolve().then(afterPlay); else syncTransport(); },
    });
    // (the thumb let go, or a key on the slider: the address follows where it rests)
    els.range.addEventListener('change', () => { if (!timeline.isPlaying()) rest(); });
    els.range.addEventListener('keyup', () => { if (!timeline.isPlaying()) rest(); });
    els.scrub.addEventListener('pointerdown', cancelHold);
    els.fold.addEventListener('click', () => { cancelHold(); if (going === 'surface' && timeline.isPlaying()) pausePlay(); else playToward('surface'); });
    els.next.addEventListener('click', () => { cancelHold(); if (going === 'pattern' && timeline.isPlaying()) pausePlay(); else playToward('pattern'); });
    if (els.reset) els.reset.addEventListener('click', () => { R.resetView(); watchView(); });
    els.close.addEventListener('click', () => api.close());
    window.addEventListener('keydown', (ev) => { if (open && (ev.key === 'z' || ev.key === 'Z') && !ev.metaKey && !ev.ctrlKey && !ev.altKey) zHeld = true; });
    window.addEventListener('keyup', (ev) => { if (ev.key === 'z' || ev.key === 'Z') zHeld = false; });
    window.addEventListener('blur', () => { zHeld = false; });
    // (a mouse wheel zooms with Alt, Command or Z held, as on the Surface and in Zip it up; alone it turns the picture)
    els.root.addEventListener('wheel', (ev) => {
      if (!open || ev.target !== els.canvas || !(ev.altKey || ev.metaKey || zHeld)) return;
      ev.preventDefault(); ev.stopPropagation();
      const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 120 : 1, dy = Math.max(-1600, Math.min(1600, ev.deltaY * unit));
      if (dy) zoomBy(Math.exp(Math.max(-0.28, Math.min(0.28, -dy * 0.0025))));
    }, { capture: true, passive: false });
    els.root.addEventListener('keydown', (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const onButton = ev.target && typeof ev.target.closest === 'function' && ev.target.closest('button');
      if (ev.key === 'Escape') { api.close(); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.target === els.range) return;                               // (the scrubber's own keys: timeline.js)
      else if (ev.key === ' ' || ev.key === 'Spacebar') { if (onButton) return; if (!ev.repeat) toggle(); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.target === els.canvas && ev.key.startsWith('Arrow')) return; // (on the picture the arrows turn it)
      else if (ev.key === 'ArrowRight') { playToward('pattern'); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.key === 'ArrowLeft') { playToward('surface'); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.key === '+' || ev.key === '=') { zoomBy(1.2); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.key === '-' || ev.key === '_') { zoomBy(1 / 1.2); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.key === '0') { zoomBy(0); ev.preventDefault(); ev.stopPropagation(); }
    }, true);
  }

  const api = {
    /**
     * Open on a flat surface. key: as The Folding writes it ('2222', '*632' ...); sig: as this page writes it, for
     * the title; at: where on the journey to open, standing still (0 the surface, the tile in the middle, 1 the
     * pattern; null: on the surface, which then unfolds by itself); from: the element the keyboard goes back to.
     * false when the surface is not one of the seventeen.
     */
    open(key, { sig = '', at = null, from = null } = {}) {
      const next = scene && id === key ? scene : buildUnfold(key);
      if (!next) return false;
      ensure();
      cancelHold();
      if (timeline.isPlaying()) pausePlay();
      scene = next; id = key; back = from;
      const L = layoutOf(scene);
      lay = L.lay;
      timeline.setStops(L.stops);
      els.scrub.style.setProperty('--a', String(lay.a));
      els.root.dataset.fold = scene.group.fold;
      if (els.title) els.title.textContent = sig;
      els.range.setAttribute('aria-label', lay.a > 0 ? 'From the surface, through the flat tile, to the pattern' : 'From the tile, which is the surface, to the pattern');
      els.root.hidden = false; open = true;
      document.documentElement.classList.add('unf-open');
      R.resize();
      R.setView({ ...HOME_VIEW });
      loaded = null; paperKey = '';
      route = []; going = null; leg = null; lead = 'pattern';
      const j0 = at === null || at === undefined || !Number.isFinite(Number(at)) ? 0 : Math.max(0, Math.min(1, Number(at)));
      timeline.set(j0);
      const now = stateOf(lay, timeline.get());
      state.t = now.t; state.tile = now.tile;
      draw(true);
      syncTransport();
      say();
      onChange();
      try { els.next.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ }
      // "when I click it, it will just unfold": after a look at the surface. An address that names a place stays there.
      if ((at === null || at === undefined) && !still() && R.ok !== false) holdTimer = setTimeout(() => { holdTimer = 0; if (open && !timeline.isPlaying() && timeline.get() <= AT_STOP) playToward('pattern'); }, OPEN_HOLD_MS);
      return true;
    },
    close() {
      if (!open) return;
      cancelHold();
      if (timeline.isPlaying()) pausePlay();
      route = []; going = null; leg = null;
      if (watchId) { cancelAnimationFrame(watchId); watchId = 0; watchLive = false; }
      if (wasPlaying) { wasPlaying = false; }
      if (onIdle) onIdle();
      zHeld = false;
      open = false; els.root.hidden = true;
      document.documentElement.classList.remove('unf-open');
      onChange();
      if (back && typeof back.focus === 'function') { try { back.focus({ preventScroll: true }); } catch { /* no matter */ } }
    },
    isOpen: () => open,
    /** Where the scrubber stands, 0 .. 1 (0 the surface, 1 the pattern). */
    pos: () => (timeline ? timeline.get() : 0),
    /** Is a play under way (the address waits for it to rest)? */
    busy: () => !!(timeline && (timeline.isPlaying() || route.length || holdTimer)),
    to(j) { if (open) setJourney(j); },
    play(dir) { if (open) playToward(dir === 'surface' ? 'surface' : 'pattern'); },
    pause() { if (open && timeline.isPlaying()) pausePlay(); cancelHold(); },
    /** The page turned to night or to day: the ink of the mirrors and the marks follows. */
    theme() { if (open && scene) draw(false); },
    /** For the checks: where it stands and what it shows. */
    state() {
      if (!scene || !lay || !timeline) return { open, id: '' };
      const j = timeline.get(), T = scene.tiling;
      const spans = els.labels ? [...els.labels.getElementsByClassName('r3d-label')].filter((x) => x.style.display !== 'none' && x.style.visibility !== 'hidden') : [];
      return {
        open, id, j, t: state.t, tile: state.tile, a: lay.a, stop: stopOf(lay, j), playing: timeline.isPlaying(), holding: !!holdTimer, going, lead, plays, draws,
        fold: (els.fold.querySelector('[data-label]') || els.fold).textContent, next: (els.next.querySelector('[data-label]') || els.next).textContent,
        foldOff: !!els.fold.disabled, foldQuiet: els.fold.hasAttribute('data-quiet'), nextQuiet: els.next.hasAttribute('data-quiet'),
        shape: scene.group.shape, foldType: scene.group.fold, seconds: lay.seconds, foldSeconds: lay.fold, tileSeconds: lay.tile,
        print: scene.print ? scene.print.kind : '', nonFinite: scene.nonFinite, vertices: scene.n,
        edges: scene.edges.length, mirrors: scene.edges.filter((e) => e.mirror).length, cones: scene.cones.length,
        copies: T ? T.copies.length : 0, shown: T && state.t === 0 && state.tile > 0 ? T.shown : 0, layers: T ? T.layers : 0,
        frameRadius: R && loaded && loaded.frame ? loaded.frame.radius : 0, tileRadius: T ? T.radius : 0,
        labels: spans.map((x) => ({ text: (x.textContent || '').replace(/​/g, ''), alpha: x.style.opacity === '' ? 1 : Number(x.style.opacity) })),
        ticks: els.scrub ? [...els.scrub.querySelectorAll('[data-ticks] > i')].map((i) => ({ at: parseFloat(i.style.left) / 100, label: i.dataset.label || '', main: i.dataset.main || '' })) : [],
        words: els.cap ? els.cap.textContent : '', drawn: !!(R && R.ok !== false), still: still(), dark: !!isDark(),
        view: R ? R.getView() : null, stats: R && R.stats ? { triangles: R.stats.triangles, vertices: R.stats.vertices, frames: R.stats.frames, printUploads: R.stats.printUploads } : null,
      };
    },
  };
  return api;
}
