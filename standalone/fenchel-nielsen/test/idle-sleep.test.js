import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_UNFOCUSED_IDLE_MS,
  parseIdleSleepMs,
  createUnfocusedIdleController,
} from '../src/idle-sleep.js';

function makeFakeTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      let arr = listeners.get(type);
      if (!arr) { arr = []; listeners.set(type, arr); }
      arr.push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    emit(type, ev = {}) {
      const arr = listeners.get(type);
      if (!arr) return;
      for (const fn of [...arr]) fn({ type, ...ev });
    },
    count: (type) => (listeners.get(type) ? listeners.get(type).length : 0),
  };
}

function makeFakeTimers() {
  let nextId = 1;
  let nowMs = 10_000;
  const tasks = new Map();
  return {
    now: () => nowMs,
    setTimeout(fn, delay) {
      const id = nextId++;
      tasks.set(id, { id, fn, at: nowMs + Math.max(0, delay) });
      return { id, unref() {} };
    },
    clearTimeout(handle) {
      if (handle && typeof handle === 'object') tasks.delete(handle.id);
    },
    advanceBy(ms) {
      const target = nowMs + ms;
      while (true) {
        let next = null;
        for (const t of tasks.values()) {
          if (t.at <= target && (!next || t.at < next.at)) next = t;
        }
        if (!next) break;
        nowMs = next.at;
        tasks.delete(next.id);
        next.fn();
      }
      nowMs = target;
    },
    pendingCount: () => tasks.size,
  };
}

test('parseIdleSleepMs handles default 5 min, disable flags, seconds, and ms', () => {
  assert.equal(DEFAULT_UNFOCUSED_IDLE_MS, 300_000);
  assert.equal(parseIdleSleepMs('', ''), 300_000);
  assert.equal(parseIdleSleepMs('?idleSleep=0', ''), 0);
  assert.equal(parseIdleSleepMs('?idleSleep=off', ''), 0);
  assert.equal(parseIdleSleepMs('', '#k=24i&idleSleep=false'), 0);
  assert.equal(parseIdleSleepMs('?idleSleep=120', ''), 120_000);
  assert.equal(parseIdleSleepMs('?idleSleep=500ms', ''), 500);
  assert.equal(parseIdleSleepMs('?idleSleep=300', '#idleSleep=15'), 15_000);
  assert.equal(parseIdleSleepMs('?idleSleep=invalid', ''), 300_000);
});

test('createUnfocusedIdleController sleeps after timeout while unfocused and wakes cleanly on focus or active input', () => {
  const win = makeFakeTarget();
  const doc = makeFakeTarget();
  let focusedNow = true;
  doc.hidden = false;
  doc.hasFocus = () => focusedNow;
  const timers = makeFakeTimers();
  const events = [];

  const ctrl = createUnfocusedIdleController({
    timeoutMs: 300_000,
    win,
    doc,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    now: timers.now,
    moveThrottleMs: 10_000,
    onSleep: (info) => events.push(['sleep', info.reason, Math.round(info.afterMs)]),
    onWake: (info) => events.push(['wake', info.reason, info.focused]),
  });

  // Focused window does not arm or sleep
  assert.equal(ctrl.isFocused(), true);
  assert.equal(ctrl.isSleeping(), false);
  assert.equal(timers.pendingCount(), 0);

  // Blur starts the 5-min countdown
  focusedNow = false;
  win.emit('blur');
  assert.equal(ctrl.isFocused(), false);
  assert.equal(timers.pendingCount(), 1);

  // Throttled pointermove while still awake resets countdown
  timers.advanceBy(200_000);
  win.emit('pointermove');
  assert.equal(ctrl.isSleeping(), false);
  timers.advanceBy(200_000); // only 200s since move -> still awake
  assert.equal(ctrl.isSleeping(), false);

  // Full 300s with no activity puts unfocused window to sleep
  timers.advanceBy(105_000);
  assert.equal(ctrl.isSleeping(), true);
  assert.deepEqual(events, [['sleep', 'timeout', 300_000]]);

  // Passive pointermove does NOT wake a sleeping background window
  win.emit('pointermove');
  assert.equal(ctrl.isSleeping(), true);

  // Focus wakes immediately
  focusedNow = true;
  win.emit('focus');
  assert.equal(ctrl.isSleeping(), false);
  assert.deepEqual(events, [['sleep', 'timeout', 300_000], ['wake', 'focus', true]]);

  // Second sleep cycle: wheel while unfocused wakes and re-arms if still unfocused
  focusedNow = false;
  win.emit('blur');
  timers.advanceBy(300_000);
  assert.equal(ctrl.isSleeping(), true);
  win.emit('wheel');
  assert.equal(ctrl.isSleeping(), false);
  assert.equal(ctrl.stats().wakeCount, 2);
  assert.equal(timers.pendingCount(), 1, 'still unfocused wake re-arms 5 min timer');

  ctrl.close();
  assert.equal(timers.pendingCount(), 0);
});

test('createUnfocusedIdleController arms immediately if opened unfocused and skips sleep if focus returned right before firing', () => {
  const win = makeFakeTarget();
  const doc = makeFakeTarget();
  let focusedNow = false;
  doc.hidden = false;
  doc.hasFocus = () => focusedNow;
  const timers = makeFakeTimers();
  let sleeps = 0;

  const ctrl = createUnfocusedIdleController({
    timeoutMs: 60_000,
    win,
    doc,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    now: timers.now,
    onSleep: () => { sleeps += 1; },
  });

  assert.equal(ctrl.isFocused(), false);
  assert.equal(timers.pendingCount(), 1);
  focusedNow = true; // Focus returned silently before timer fired
  timers.advanceBy(60_000);
  assert.equal(sleeps, 0);
  assert.equal(ctrl.isSleeping(), false);
  assert.equal(ctrl.isFocused(), true);
  ctrl.close();
});
