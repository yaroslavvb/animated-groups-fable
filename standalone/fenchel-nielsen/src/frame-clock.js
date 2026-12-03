/* Frame clock: full-rate requestAnimationFrame in a cross-origin frame on WebKit.
 *
 * WebKit runs requestAnimationFrame at half the page's rate in a cross-origin frame
 * until a person taps, clicks or types inside it (ThrottlingReason::
 * NonInteractedCrossOriginFrame). Scrolling and pinching don't count. Every browser on
 * iPadOS and iOS is WebKit, so a space (a spacesheep.app frame inside spacesheep.dev)
 * animates at 60 frames a second on a 120 Hz iPad, or 30 on a 60 Hz one, until the
 * first tap.
 *
 * CSS animation events are not throttled: an animation's iteration event fires once
 * per rendering update, at the page's rate, and document.timeline.currentTime in it is
 * that update's requestAnimationFrame time. So until the frame has had a gesture, the
 * page's callbacks run from whichever comes first in an update: an empty 1 ms CSS
 * animation in a closed shadow root (out of reach of the page's CSS), or
 * requestAnimationFrame itself. Each update runs them once. After the first gesture
 * the throttle is gone, and requestAnimationFrame is the browser's own again.
 *
 * The clock runs only while callbacks are waiting, and stops after 300 ms without any.
 * Anywhere else (Chrome, Firefox, a top-level page, a same-origin frame, a frame
 * that already had a gesture) this does nothing. One copy runs per window, whichever
 * loads first. <meta name="ss-frame-clock" content="off"> keeps it off.
 */
(function () {
  "use strict";
  var w = window, d = document, ua = navigator.userActivation, BASE = 1073741824;
  if (w.__ssFrameClock) return;
  var st = w.__ssFrameClock = { v: 1, mode: "off", clock: 0, raf: 0 };
  if (w.parent === w || !ua || ua.hasBeenActive || !/Apple/.test(navigator.vendor || "")) return;
  try { if (w.parent.location.href) return; } catch (e) { /* cross-origin: WebKit throttles this frame */ }
  var nRaf = w.requestAnimationFrame, nCaf = w.cancelAnimationFrame;
  if (typeof nRaf !== "function" || !d.timeline || !w.AnimationEvent || !Element.prototype.attachShadow || !Element.prototype.getAnimations) return;

  var queue = [], current = null, next = BASE, served = -1e9, last = 0, busyAt = 0;
  var pending = 0, host = null, anim = null, running = false, native = false, off = false;
  st.mode = "relay";

  function report(e) { if (w.reportError) w.reportError(e); else setTimeout(function () { throw e; }); }

  // Runs the waiting callbacks once per rendering update, with the update's time.
  function serve(t, from) {
    if (!(t > served + 0.5)) return;
    served = t;
    if (t < last) t = last;
    last = t;
    var batch = queue;
    queue = [];
    if (!batch.length) return;
    busyAt = t;
    st[from]++;
    current = batch;
    for (var i = 0; i < batch.length; i++) {
      var cb = batch[i].cb;
      if (!cb) continue;
      batch[i].cb = null;
      try { cb(t); } catch (e) { report(e); }
    }
    current = null;
  }

  function goNative() { native = true; st.mode = "native"; stop(); }

  function onRaf(t) {
    pending = 0;
    // A clock someone cancelled (document.getAnimations, say) is started again.
    if (running && anim && anim.playState !== "running") running = false;
    // The first gesture lifted the throttle: from here callbacks re-register natively and
    // run in the next update, so none runs twice in this one.
    if (!native && ua.hasBeenActive) goNative();
    serve(t, "raf");
    if (!native && queue.length && !pending) pending = nRaf.call(w, onRaf);
  }

  function onClock() {
    if (native || !running) return;
    if (ua.hasBeenActive) { stop(); return; } // leave this update to requestAnimationFrame
    var t = d.timeline.currentTime;
    if (t == null) return;
    serve(t, "clock");
    if (!queue.length && t - busyAt > 300) stop();
  }

  function build() {
    host = d.createElement("ss-frame-clock");
    var s = host.style;
    s.setProperty("display", "block", "important");
    s.setProperty("position", "fixed", "important");
    s.setProperty("width", "0", "important");
    s.setProperty("height", "0", "important");
    s.setProperty("overflow", "hidden", "important");
    s.setProperty("pointer-events", "none", "important");
    host.setAttribute("aria-hidden", "true");
    var root = host.attachShadow({ mode: "closed" });
    var css = d.createElement("style"), el = d.createElement("i");
    css.textContent = "@keyframes t{}i{display:block;animation:t 1ms linear infinite paused}";
    root.appendChild(css);
    root.appendChild(el);
    el.addEventListener("animationstart", onClock);
    el.addEventListener("animationiteration", onClock);
    d.documentElement.appendChild(host);
    anim = el.getAnimations()[0] || null;
  }

  function start() {
    // A swap (document.open) takes the clock out of the page and erases its listeners.
    if (off || (running && host && host.isConnected)) return;
    if (d.querySelector('meta[name="ss-frame-clock"][content="off"]')) { off = native = true; st.mode = "off"; return; }
    try {
      if (!host || !host.isConnected) build();
      if (!anim) return;
      anim.play();
      running = true;
      st.running = true;
    } catch (e) { running = false; }
  }

  function stop() {
    if (!running) return;
    running = false;
    st.running = false;
    try { anim.pause(); } catch (e) {}
  }

  function raf(cb) {
    if (native || typeof cb !== "function") return nRaf.call(w, cb);
    if (ua.hasBeenActive && !queue.length && !current) { goNative(); return nRaf.call(w, cb); }
    var id = next++;
    queue.push({ id: id, cb: cb });
    if (!pending) pending = nRaf.call(w, onRaf);
    if (!running || !host.isConnected) { if (!ua.hasBeenActive) start(); }
    return id;
  }

  function caf(id) {
    if (id >= BASE) {
      var lists = [queue, current || []];
      for (var j = 0; j < 2; j++) for (var i = 0; i < lists[j].length; i++) if (lists[j][i].id === id) lists[j][i].cb = null;
      return;
    }
    nCaf.call(w, id);
  }

  w.requestAnimationFrame = raf;
  w.cancelAnimationFrame = caf;
  if (w.webkitRequestAnimationFrame) w.webkitRequestAnimationFrame = raf;
  if (w.webkitCancelAnimationFrame) w.webkitCancelAnimationFrame = caf;
})();
