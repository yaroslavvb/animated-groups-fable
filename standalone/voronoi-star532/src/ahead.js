// ahead.js — Draw-ahead frame scheduler with Chromium DeferRendererTasksAfterInput input rescue.
//
// Schedules draw callbacks in a high-priority post-commit task immediately after the browser's
// requestAnimationFrame completes so rendering finishes ~8-15 ms before the next vsync deadline
// and the rAF itself hands over in < 1 ms. Preserves Chromium trusted discrete-input rescue so
// rapid flick-catch dragging never starves the queued draw-ahead flush across a vsync.

let on = true;
let port = null, posted = false, queue = [], nextId = 1;
const waiting = new Map();
let handover = null;
let lastT = -1;
let clock = null, clockT = -1;
let inputRescueBound = false;

function beat(t) { if (clock && t !== clockT) { clockT = t; clock(t); } }
function hasPostTask() {
  return typeof scheduler === 'object' && scheduler !== null && typeof scheduler.postTask === 'function';
}
function canDefer() {
  return hasPostTask() || typeof MessageChannel === 'function';
}

function rescueOnInput(ev) {
  if (ev && ev.isTrusted && posted && queue.length) flush();
}

function bindInputRescue() {
  if (inputRescueBound || typeof window !== 'object' || !window || typeof window.addEventListener !== 'function') return;
  inputRescueBound = true;
  const opts = { capture: true, passive: true };
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'keydown', 'keyup']) {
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
  if (handover && list.length && list[0].t !== lastT) {
    lastT = list[0].t;
    handover(lastT, performance.now() - lastT);
  }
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
  if (hasPostTask()) {
    scheduler.postTask(flush, { priority: 'user-blocking' }).catch(report);
    return;
  }
  if (!port) {
    const ch = new MessageChannel();
    ch.port1.onmessage = flush;
    if (typeof ch.port1.unref === 'function') ch.port1.unref();
    port = ch.port2;
  }
  port.postMessage(0);
}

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

export function cancelFrame(id) {
  if (!(id < 0)) { if (id) cancelAnimationFrame(id); return; }
  const e = waiting.get(-id);
  if (!e) return;
  if (e.raf) cancelAnimationFrame(e.raf);
  e.cb = null;
  waiting.delete(e.id);
}

export function setFramesAhead(v) { on = !!v; }
export function framesAhead() { return on && canDefer(); }
export function onHandover(fn) { handover = typeof fn === 'function' ? fn : null; }
export function onClock(fn) { clock = typeof fn === 'function' ? fn : null; }
