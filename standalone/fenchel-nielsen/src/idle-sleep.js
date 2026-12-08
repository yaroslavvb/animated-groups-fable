// idle-sleep.js — Automatically pause continuous rendering after an unfocused window sits idle for 5 minutes.
// Keeps foreground windows (even when recording or watching without mouse clicks) untouched, and keeps background
// windows awake during active interaction until 5 continuous minutes elapse while unfocused (`!document.hasFocus()`).

export const DEFAULT_UNFOCUSED_IDLE_MS = 5 * 60 * 1000;

function extractParamRaw(str, keyLower) {
  if (!str) return null;
  const trimmed = String(str).replace(/^[?#]/, '');
  if (!trimmed) return null;
  const parts = trimmed.split('&');
  for (let i = 0; i < parts.length; i++) {
    const eq = parts[i].indexOf('=');
    const k = (eq >= 0 ? parts[i].slice(0, eq) : parts[i]).trim().toLowerCase();
    if (k !== keyLower) continue;
    const v = eq >= 0 ? parts[i].slice(eq + 1) : '';
    try {
      return decodeURIComponent(v.replace(/\+/g, ' ')).trim();
    } catch {
      return v.trim();
    }
  }
  return null;
}

/**
 * Parse `?idleSleep=` / `#idleSleep=` override (`0`/`off`/`false`/`no` disables;
 * `<N>ms` sets milliseconds `>= 50`; bare positive `<S>` sets seconds).
 */
export function parseIdleSleepMs(search = '', hash = '', fallbackMs = DEFAULT_UNFOCUSED_IDLE_MS) {
  const hashVal = extractParamRaw(hash, 'idlesleep');
  const searchVal = extractParamRaw(search, 'idlesleep');
  const raw = hashVal !== null ? hashVal : searchVal;
  if (raw === null || raw === '') return fallbackMs;
  const low = raw.toLowerCase();
  if (low === '0' || low === 'off' || low === 'false' || low === 'no') return 0;
  if (low.endsWith('ms')) {
    const ms = Number(low.slice(0, -2));
    return Number.isFinite(ms) && ms > 0 ? Math.max(50, Math.round(ms)) : fallbackMs;
  }
  const sec = Number(low);
  return Number.isFinite(sec) && sec > 0 ? Math.max(50, Math.round(sec * 1000)) : fallbackMs;
}

/**
 * Create a focus + idle controller that fires `onSleep` once a window stays unfocused and idle
 * for `timeoutMs` (default 5 min), and fires `onWake` on focus or explicit user input.
 */
export function createUnfocusedIdleController(opts = {}) {
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? Math.max(0, opts.timeoutMs) : DEFAULT_UNFOCUSED_IDLE_MS;
  const win = opts.win !== undefined ? opts.win : (typeof window !== 'undefined' ? window : null);
  const doc = opts.doc !== undefined ? opts.doc : (typeof document !== 'undefined' ? document : null);
  const setTimer = typeof opts.setTimeout === 'function' ? opts.setTimeout : setTimeout;
  const clearTimerFn = typeof opts.clearTimeout === 'function' ? opts.clearTimeout : clearTimeout;
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const moveThrottleMs = Number.isFinite(opts.moveThrottleMs) ? Math.max(100, opts.moveThrottleMs) : 10_000;
  const onSleep = typeof opts.onSleep === 'function' ? opts.onSleep : null;
  const onWake = typeof opts.onWake === 'function' ? opts.onWake : null;

  const hasDocFocus = () => {
    if (!doc) return true;
    const vis = typeof doc.hidden === 'boolean' ? !doc.hidden : true;
    const foc = typeof doc.hasFocus === 'function' ? !!doc.hasFocus() : true;
    return vis && foc;
  };

  let focused = hasDocFocus();
  let sleeping = false;
  let unfocusedSince = focused ? null : now();
  let timer = null;
  let sleepCount = 0;
  let wakeCount = 0;
  let lastMoveResetAt = 0;
  let closed = false;
  const cleanups = [];

  function clearTimer() {
    if (timer !== null) {
      clearTimerFn(timer);
      timer = null;
    }
  }

  function arm() {
    clearTimer();
    if (closed || !(timeoutMs > 0) || focused || sleeping) return;
    timer = setTimer(() => {
      timer = null;
      if (closed || sleeping) return;
      if (hasDocFocus()) {
        handleFocus();
        return;
      }
      pauseNow('timeout');
    }, timeoutMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
  }

  function pauseNow(reason = 'manual') {
    if (closed || sleeping) return false;
    clearTimer();
    sleeping = true;
    sleepCount += 1;
    const tNow = now();
    const afterMs = unfocusedSince !== null ? Math.max(0, tNow - unfocusedSince) : 0;
    if (onSleep) {
      try {
        onSleep({ reason, afterMs, unfocusedSince, at: tNow });
      } catch { /* ignore */ }
    }
    return true;
  }

  function wake(reason = 'focus') {
    if (closed || !sleeping) return false;
    sleeping = false;
    wakeCount += 1;
    clearTimer();
    focused = hasDocFocus();
    if (focused) {
      unfocusedSince = null;
    } else {
      unfocusedSince = now();
      arm();
    }
    if (onWake) {
      try {
        onWake({ reason, at: now(), focused });
      } catch { /* ignore */ }
    }
    return true;
  }

  function handleBlur() {
    if (closed) return;
    focused = false;
    if (unfocusedSince === null) unfocusedSince = now();
    arm();
  }

  function handleFocus() {
    if (closed) return;
    focused = true;
    unfocusedSince = null;
    clearTimer();
    if (sleeping) wake('focus');
  }

  function handleVisibility() {
    if (closed || !doc) return;
    if (doc.hidden || !hasDocFocus()) {
      handleBlur();
    } else {
      handleFocus();
    }
  }

  function handleActiveInput(reason) {
    if (closed) return;
    if (sleeping) {
      wake(reason);
      return;
    }
    if (!focused) {
      unfocusedSince = now();
      arm();
    }
  }

  function handlePointerMove() {
    if (closed || sleeping || focused) return;
    const tNow = now();
    if (tNow - lastMoveResetAt < moveThrottleMs) return;
    lastMoveResetAt = tNow;
    unfocusedSince = tNow;
    arm();
  }

  function bind(target, type, fn, listenerOpts) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, fn, listenerOpts);
    cleanups.push(() => {
      try { target.removeEventListener(type, fn, listenerOpts); } catch { /* ignore */ }
    });
  }

  const passiveCap = { capture: true, passive: true };
  bind(win, 'blur', handleBlur, false);
  bind(win, 'focus', handleFocus, false);
  bind(doc, 'visibilitychange', handleVisibility, false);
  bind(win, 'pointerdown', () => handleActiveInput('pointerdown'), passiveCap);
  bind(win, 'wheel', () => handleActiveInput('wheel'), passiveCap);
  bind(win, 'keydown', () => handleActiveInput('keydown'), passiveCap);
  bind(win, 'touchstart', () => handleActiveInput('touchstart'), passiveCap);
  bind(win, 'pointermove', handlePointerMove, passiveCap);

  if (!focused && timeoutMs > 0) arm();

  function close() {
    if (closed) return;
    closed = true;
    clearTimer();
    while (cleanups.length) {
      const fn = cleanups.pop();
      fn();
    }
  }

  return {
    isSleeping: () => sleeping,
    isFocused: () => focused,
    getTimeoutMs: () => timeoutMs,
    pauseNow,
    wake,
    stats: () => ({
      sleeping,
      focused,
      timeoutMs,
      sleepCount,
      wakeCount,
      unfocusedMs: !focused && unfocusedSince !== null ? Math.max(0, now() - unfocusedSince) : 0,
    }),
    close,
  };
}
