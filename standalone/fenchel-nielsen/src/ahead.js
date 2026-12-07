// ahead.js — frames drawn ahead of the screen's deadline.
//
// His ask of Fri 4 Dec 2026: "add a vsync functionality ... Aiming for 60 hz sync on all devices", and his case: Play
// on the Dell showed "micro jerks once every couple of seconds" while the frame rate read 60. Test UFO and the vsync
// tester looked good to him on the same screen.
//
// What the recordings of that screen showed (tools/frame-truth, 4 Dec 2026): the browser asks the page for a frame
// (requestAnimationFrame) at the start of a refresh, and what the page hands back has to be on its way to the screen
// about 5 ms later, or it is shown a refresh late and the frame after it takes its place (with frames held up on
// purpose: handed over up to 4.2 ms after the frame's time, always shown; from 6.4 ms, never). This page computed its
// picture inside that call, for 3 to 5 ms, and the drawing still had to be carried out after it: a frame whose script
// ran one millisecond longer than usual was lost. In one session, in stretches of 15 s taken in turn, the screen
// never showed 1.9 frames a second that way, and 0.14 a second when the same drawing was done before the call (in a
// second session of five minutes, 0.07 to 0.11). A page that draws next to nothing in a frame (Test UFO) is always
// in time.
//
// So the page's frame loops ask through requestFrame(). The callback runs in a task of its own, straight after the
// frame in which the browser called (and with that frame's time): what it draws is finished some 12 ms before the
// next frame begins, and that frame has nothing to do but hand it over, which takes it under 1 ms. The price is one
// refresh between a hand's move and its picture: 2.5 refreshes from a frame's time to the screen, which is what the
// old way took in its good sessions (it ran at 1.5, 2.5 or 3.5, and lost frames at 1.5).
// setFramesAhead(false) (`sync=direct` in the address) is the old way: inside the call.

let on = true;                    // false: a callback runs inside requestAnimationFrame, as the browser calls it
let port = null, posted = false, queue = [], nextId = 1;
const waiting = new Map();        // our id -> { id, cb, raf, t }
let handover = null;              // (told of every frame the browser asked for: its time, and how long after it the page answered)
let lastT = -1;
let clock = null, clockT = -1;    // (told of every frame in which the browser called a loop of the page, drawn in or not: its time, once)
let inputRescueBound = false;
function beat(t) { if (clock && t !== clockT) { clockT = t; clock(t); } }
function hasPostTask() {
  return typeof scheduler === 'object' && scheduler !== null && typeof scheduler.postTask === 'function';
}
function canDefer() {
  return hasPostTask() || typeof MessageChannel === 'function';
}
// Chromium's DeferRendererTasksAfterInput pauses ALL renderer JS tasks (including MessageChannel
// and user-blocking scheduler.postTask!) between a discrete input event (MouseDown/MouseUp/etc.)
// and the next BeginMainFrame commit. If discrete input arrives in the sub-millisecond window
// after BeginMainFrame::commit but before flush() gets its turn, flush() is starved for a full
// 16.67 ms vsync and misses scheduling the next frame's rAF (real dropped frame + 17+ ms skip).
// Input events never dispatch after FireAnimationFrame inside BeginMainFrame, so any trusted
// discrete input that arrives while `posted && queue.length` is strictly post-commit and can
// safely flush the draw-ahead queue immediately before DeferRendererTasksAfterInput pauses tasks.
function rescueOnInput(ev) {
  if (ev && ev.isTrusted && posted && queue.length) flush();
}
function bindInputRescue() {
  if (inputRescueBound || typeof window !== 'object' || !window || typeof window.addEventListener !== 'function') return;
  inputRescueBound = true;
  const opts = { capture: true, passive: true };
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel', 'keydown', 'keyup']) {
    window.addEventListener(type, rescueOnInput, opts);
  }
}

function report(err) {
  if (typeof reportError === 'function') reportError(err);
  else setTimeout(() => { throw err; });
}
function flush() {
  posted = false;
  const list = queue;
  queue = [];
  // (the frame the browser asked for is out of the way now: its callbacks, and what the browser itself did to hand
  // the picture over. How long that took, from the frame's own time, is what the page can know of being in time.)
  if (handover && list.length && list[0].t !== lastT) { lastT = list[0].t; handover(lastT, performance.now() - lastT); }
  for (let i = 0; i < list.length; i++) {
    const e = list[i], cb = e.cb;
    if (!cb) continue;
    e.cb = null;
    waiting.delete(e.id);
    try { cb(e.t); } catch (err) { report(err); }
  }
}
function post() {
  if (posted) return;
  posted = true;
  bindInputRescue();
  // Prefer Prioritized Task Scheduling at user-blocking priority when available (Chrome/Edge),
  // falling back to MessageChannel on Safari/WebKit and older runtimes.
  if (hasPostTask()) {
    scheduler.postTask(flush, { priority: 'user-blocking' }).catch(report);
    return;
  }
  // (made at the first use, and never in a test under node: an open port keeps a process alive)
  if (!port) {
    const ch = new MessageChannel();
    ch.port1.onmessage = flush;
    if (typeof ch.port1.unref === 'function') ch.port1.unref();
    port = ch.port2;
  }
  port.postMessage(0);
}

/** True when a draw-ahead task is posted after rAF commit and waiting to flush. */
export function isFrameHandoverPending() {
  return posted && queue.length > 0;
}

/** As requestAnimationFrame(cb), for a loop that draws: cb(t) runs straight after the frame of time t, not inside it. */
export function requestFrame(cb) {
  if (!on || !canDefer()) return requestAnimationFrame(clock ? (t) => { beat(t); cb(t); } : cb);
  bindInputRescue();
  const e = { id: nextId++, cb, raf: 0, t: 0 };
  waiting.set(e.id, e);
  e.raf = requestAnimationFrame((t) => {
    e.raf = 0;
    beat(t);
    if (!e.cb) return;
    e.t = t;
    queue.push(e);
    post();
  });
  return -e.id;
}
/** As cancelAnimationFrame(id), for an id that requestFrame gave. */
export function cancelFrame(id) {
  if (!(id < 0)) { if (id) cancelAnimationFrame(id); return; }
  const e = waiting.get(-id);
  if (!e) return;
  if (e.raf) cancelAnimationFrame(e.raf);
  e.cb = null;
  waiting.delete(e.id);
}
/** Frames drawn ahead (true, the default) or inside the browser's call (false). Takes hold with the next frame asked for. */
export function setFramesAhead(v) { on = !!v; }
export function framesAhead() { return on && canDefer(); }
/**
 * fn(t, tookMs) is called once for every frame the browser asked for while frames are drawn ahead, straight after
 * it: t the frame's time, tookMs how long after that time the frame was out of the way. In that frame the picture
 * drawn before was handed over, so a long tookMs is a picture handed over late: the main thread was busy when the
 * browser asked (a drawing that ran into the next frame), or something else on the page held the frame up.
 */
export function onHandover(fn) { handover = typeof fn === 'function' ? fn : null; }
/**
 * fn(t) is called once for every frame in which the browser called one of the page's loops, whether anything is
 * drawn in it or not: t the frame's time. The beat of those times is the screen's refresh rate as far as a page can
 * know it (vsync.js, clock(): the Hertz in the line at the top). Nothing more is asked of the browser for it.
 */
export function onClock(fn) { clock = typeof fn === 'function' ? fn : null; }
