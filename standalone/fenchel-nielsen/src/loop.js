// loop.js — Single coordinated frame loop, post-frame slack scheduler, and shared pacer lifecycle.
//
// Coordinates all animation work (Pattern, Fluid/Jets, 3D Surface) on one `ahead.js` draw-ahead loop
// (`requestFrame` + `onHandover` + `onClock` + `createFrameEndClock`), wrapping registered stages in
// `perf.js` spans in deterministic order and running deferred work via `later(key, fn, budgetMs)` on
// `frameEnd.after()` after the handover deadline is out of the way.

import {
  requestFrame as defaultRequestFrame,
  cancelFrame as defaultCancelFrame,
  onHandover as defaultOnHandover,
  onClock as defaultOnClock,
} from './ahead.js';
import { createFrameEndClock as defaultCreateFrameEndClock } from './vsync.js';
import { perf as defaultPerf } from './perf.js';

export const DEFAULT_SLACK_BUDGET_MS = 4.0;

function readRealNow() {
  if (typeof globalThis !== 'undefined' && typeof globalThis.__perfRealNow === 'function') {
    return globalThis.__perfRealNow();
  }
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function reportErr(err) {
  if (typeof reportError === 'function') reportError(err);
  else console.error(err);
}

/**
 * Create a coordinated draw-ahead frame loop with deterministic stage ordering,
 * `perf.js` span wrapping, post-frame slack slicing (`later`), and shared pacer lifecycle.
 */
export function createFrameLoop(initialOpts = {}) {
  let perf = initialOpts.perf || defaultPerf;
  let pacer = initialOpts.pacer || null;
  let reqFrame = initialOpts.requestFrame || defaultRequestFrame;
  let canFrame = initialOpts.cancelFrame || defaultCancelFrame;
  let hookHandover = initialOpts.onHandover || defaultOnHandover;
  let hookClock = initialOpts.onClock || defaultOnClock;
  let makeFrameEnd = initialOpts.createFrameEndClock || defaultCreateFrameEndClock;
  let now = initialOpts.now || readRealNow;
  let defaultSlackBudgetMs = Number.isFinite(initialOpts.defaultSlackBudgetMs) && initialOpts.defaultSlackBudgetMs > 0
    ? initialOpts.defaultSlackBudgetMs
    : DEFAULT_SLACK_BUDGET_MS;

  let onFrameEnd = typeof initialOpts.onFrameEnd === 'function' ? initialOpts.onFrameEnd : null;
  let onHandoverEvent = typeof initialOpts.onHandoverEvent === 'function' ? initialOpts.onHandoverEvent : null;
  let onClockEvent = typeof initialOpts.onClockEvent === 'function' ? initialOpts.onClockEvent : null;
  let beforeFrame = typeof initialOpts.beforeFrame === 'function' ? initialOpts.beforeFrame : null;
  let afterFrame = typeof initialOpts.afterFrame === 'function' ? initialOpts.afterFrame : null;

  // Ordered stage table
  let nextSeq = 0;
  let stages = [];
  const stageByName = new Map();

  // Frame loop state
  let raf = 0;
  let requested = false;
  let inTick = false;
  let frameCount = 0;
  let lastReason = '';
  let lastHandoverT = -1;
  let lastHandoverMs = NaN;
  let hooksBound = false;

  // Post-frame slack queue (runs inside frameEnd.after(), after syncMon.ended reads end time)
  let frameEnd = null;
  const slackQueue = [];
  const slackByKey = new Map();
  let slackScheduled = false;
  let slackWaitingNextFrame = false;
  let idleSlackTimer = 0;
  let anonSlackSeq = 0;
  let slackRuns = 0;
  let slackDefers = 0;

  // Shared pacer reset subscribers & visibility listener
  const pacerResetListeners = new Set();
  let unbindVisibilityFn = null;

  // Reusable per-frame context object (zero per-frame heap allocation)
  const ctx = {
    t: 0,
    pace: null,
    dtMs: 1000 / 60,
    dtSec: 1 / 60,
    frame: 0,
    reason: '',
    handoverMs: NaN,
    keepGoing: false,
    meta: null,
    plan: null,
  };

  function bindAheadHooks() {
    if (hooksBound) return;
    hooksBound = true;
    if (typeof hookHandover === 'function' && onHandoverEvent) {
      hookHandover((t, lateMs) => {
        lastHandoverT = t;
        lastHandoverMs = lateMs;
        if (onHandoverEvent) onHandoverEvent(t, lateMs);
      });
    }
    if (typeof hookClock === 'function' && onClockEvent) {
      hookClock((t) => {
        if (onClockEvent) onClockEvent(t);
      });
    }
  }

  function ensureFrameEnd() {
    if (!frameEnd) {
      frameEnd = makeFrameEnd((serial, at) => {
        if (onFrameEnd) onFrameEnd(serial, at);
      });
    }
    return frameEnd;
  }

  function sortStages() {
    stages.sort((a, b) => (a.order - b.order) || (a.seq - b.seq));
  }

  /**
   * Register a named stage that runs in deterministic `(order, registrationSeq)` order.
   * When `perfSpan` is true (default), wraps the stage in `perf.startSpan`/`perf.endSpan`.
   * Set `perfSpan: false` for container stages that emit their own finer sub-spans.
   */
  function registerStage(name, fn, { order = 0, perfSpan = true, gpuFinish = null } = {}) {
    const key = String(name);
    if (typeof fn !== 'function') {
      throw new TypeError(`loop.registerStage("${key}") requires a callback function`);
    }
    const existing = stageByName.get(key);
    const spanId = perfSpan && perf ? perf.registerStage(key) : -1;
    if (existing) {
      existing.fn = fn;
      existing.order = Number.isFinite(order) ? order : 0;
      existing.perfSpan = !!perfSpan;
      existing.spanId = spanId;
      existing.gpuFinish = typeof gpuFinish === 'function' ? gpuFinish : null;
      sortStages();
      return () => unregisterStage(key);
    }
    const entry = {
      name: key,
      fn,
      order: Number.isFinite(order) ? order : 0,
      seq: nextSeq++,
      perfSpan: !!perfSpan,
      spanId,
      gpuFinish: typeof gpuFinish === 'function' ? gpuFinish : null,
    };
    stageByName.set(key, entry);
    stages.push(entry);
    sortStages();
    return () => unregisterStage(key);
  }

  function unregisterStage(name) {
    const key = String(name);
    const existing = stageByName.get(key);
    if (!existing) return false;
    stageByName.delete(key);
    stages = stages.filter((s) => s !== existing);
    return true;
  }

  function drainSlack() {
    slackScheduled = false;
    slackWaitingNextFrame = false;
    if (!slackQueue.length) return;
    const tStart = now();
    let ran = 0;
    while (slackQueue.length > 0) {
      const item = slackQueue[0];
      const limit = Number.isFinite(item.budgetMs) && item.budgetMs > 0 ? item.budgetMs : defaultSlackBudgetMs;
      const elapsed = now() - tStart;
      if (ran > 0 && elapsed >= limit) break;
      slackQueue.shift();
      slackByKey.delete(item.key);
      const remaining = Math.max(0, limit - elapsed);
      let more = false;
      try {
        more = item.fn(remaining) === true;
      } catch (err) {
        reportErr(err);
      }
      ran++;
      slackRuns++;
      if (more && !slackByKey.has(item.key)) {
        const nextItem = { key: item.key, fn: item.fn, budgetMs: item.budgetMs };
        slackByKey.set(item.key, nextItem);
        slackQueue.push(nextItem);
      }
      if (now() - tStart >= limit) break;
    }
    if (slackQueue.length > 0) {
      slackDefers++;
      if (raf) {
        // An animation frame is already pending: wait until after its handover finishes.
        slackWaitingNextFrame = true;
      } else if (!idleSlackTimer) {
        // At rest: finish remaining slices in the next macrotask turn without blocking.
        idleSlackTimer = setTimeout(() => {
          idleSlackTimer = 0;
          scheduleSlack();
        }, 0);
      }
    }
  }

  function scheduleSlack() {
    if (slackScheduled || !slackQueue.length) return;
    slackScheduled = true;
    slackWaitingNextFrame = false;
    ensureFrameEnd().after(drainSlack);
  }

  /**
   * Queue a post-frame slack slice under `key` (deduplicated by key, FIFO order),
   * executed on `frameEnd.after()` after the frame's end time is measured and while
   * `budgetMs` remains. Return `true` from `fn(remainingMs)` to continue in a later slice.
   */
  function later(keyOrFn, fnOrBudget, maybeBudget) {
    let key, fn, budgetMs;
    if (typeof keyOrFn === 'function') {
      key = `__anon_${++anonSlackSeq}`;
      fn = keyOrFn;
      budgetMs = fnOrBudget;
    } else {
      key = String(keyOrFn);
      fn = fnOrBudget;
      budgetMs = maybeBudget;
    }
    if (typeof fn !== 'function') return () => {};
    const b = Number.isFinite(budgetMs) && budgetMs > 0 ? budgetMs : defaultSlackBudgetMs;
    const existing = slackByKey.get(key);
    if (existing) {
      existing.fn = fn;
      existing.budgetMs = b;
    } else {
      const entry = { key, fn, budgetMs: b };
      slackByKey.set(key, entry);
      slackQueue.push(entry);
    }
    if (!slackWaitingNextFrame) scheduleSlack();
    return () => cancelLater(key);
  }

  function cancelLater(key) {
    const k = String(key);
    const existing = slackByKey.get(k);
    if (!existing) return false;
    slackByKey.delete(k);
    const idx = slackQueue.indexOf(existing);
    if (idx >= 0) slackQueue.splice(idx, 1);
    return true;
  }

  /** Arm the end-of-frame clock for frame `serial` and flush any slack waiting for the next frame. */
  function armFrameEnd(serial) {
    ensureFrameEnd().arm(serial);
    if (slackWaitingNextFrame && slackQueue.length > 0) {
      scheduleSlack();
    }
  }

  function tick(t) {
    raf = 0;
    requested = false;
    inTick = true;

    let plan = null;
    try {
      plan = beforeFrame ? beforeFrame(t) : { run: true, pace: null, keepGoing: false, resetCadence: true, meta: null };
    } catch (err) {
      inTick = false;
      reportErr(err);
      return;
    }

    if (!plan || plan.run === false) {
      inTick = false;
      if (plan && plan.keepGoing) {
        request('keep');
      } else if (plan && plan.resetCadence && pacer && typeof pacer.resetCadence === 'function') {
        pacer.resetCadence();
      }
      if (slackWaitingNextFrame && slackQueue.length > 0 && !raf) {
        scheduleSlack();
      }
      return;
    }

    const pace = plan.pace || null;
    const dtSec = pace && Number.isFinite(pace.stepSec) && pace.stepSec > 0 ? pace.stepSec : 1 / 60;
    ctx.t = t;
    ctx.pace = pace;
    ctx.dtSec = dtSec;
    ctx.dtMs = dtSec * 1000;
    ctx.frame = frameCount;
    ctx.reason = lastReason;
    ctx.handoverMs = lastHandoverT === t ? lastHandoverMs : NaN;
    ctx.keepGoing = !!plan.keepGoing;
    ctx.meta = plan.meta || null;
    ctx.plan = plan;

    if (perf) perf.beginFrame(t, ctx.meta);

    let endInfo;
    try {
      for (let i = 0; i < stages.length; i++) {
        const st = stages[i];
        if (st.perfSpan && perf) perf.startSpan(st.spanId);
        try {
          const keep = st.fn(ctx);
          if (keep === true) ctx.keepGoing = true;
        } finally {
          if (st.perfSpan && perf) perf.endSpan(st.spanId, st.gpuFinish);
        }
      }
      if (afterFrame) {
        endInfo = afterFrame(ctx);
        if (endInfo && endInfo.keepGoing) ctx.keepGoing = true;
      }
    } finally {
      inTick = false;
      if (perf) {
        if (endInfo && typeof endInfo === 'object') {
          if (endInfo.handoverMs === undefined && Number.isFinite(ctx.handoverMs)) {
            endInfo.handoverMs = ctx.handoverMs;
          }
          perf.endFrame(endInfo);
        } else if (Number.isFinite(ctx.handoverMs)) {
          perf.endFrame({ handoverMs: ctx.handoverMs });
        } else {
          perf.endFrame();
        }
      }
      frameCount++;
    }

    if (slackWaitingNextFrame && slackQueue.length > 0) {
      scheduleSlack();
    }

    if (ctx.keepGoing || requested) {
      request('continue');
    } else if (pacer && plan.resetCadence !== false && typeof pacer.resetCadence === 'function') {
      pacer.resetCadence();
    }
  }

  /** Request a coordinated animation frame on the draw-ahead loop. */
  function request(reason = '') {
    if (reason) lastReason = String(reason);
    requested = true;
    if (!raf && !inTick) {
      raf = reqFrame(tick);
    }
  }

  /** Configure hooks/dependencies on an existing loop instance (e.g. the shared singleton). */
  function configure(patch = {}) {
    if (patch.perf !== undefined) {
      perf = patch.perf;
      if (perf) {
        for (let i = 0; i < stages.length; i++) {
          if (stages[i].perfSpan) stages[i].spanId = perf.registerStage(stages[i].name);
        }
      }
    }
    if (patch.pacer !== undefined) pacer = patch.pacer;
    if (patch.requestFrame !== undefined) reqFrame = patch.requestFrame;
    if (patch.cancelFrame !== undefined) canFrame = patch.cancelFrame;
    if (patch.onHandover !== undefined) { hookHandover = patch.onHandover; hooksBound = false; }
    if (patch.onClock !== undefined) { hookClock = patch.onClock; hooksBound = false; }
    if (patch.createFrameEndClock !== undefined) makeFrameEnd = patch.createFrameEndClock;
    if (patch.now !== undefined) now = patch.now;
    if (Number.isFinite(patch.defaultSlackBudgetMs) && patch.defaultSlackBudgetMs > 0) {
      defaultSlackBudgetMs = patch.defaultSlackBudgetMs;
    }
    if (patch.onFrameEnd !== undefined) onFrameEnd = patch.onFrameEnd;
    if (patch.onHandoverEvent !== undefined) { onHandoverEvent = patch.onHandoverEvent; hooksBound = false; }
    if (patch.onClockEvent !== undefined) { onClockEvent = patch.onClockEvent; hooksBound = false; }
    if (patch.beforeFrame !== undefined) beforeFrame = patch.beforeFrame;
    if (patch.afterFrame !== undefined) afterFrame = patch.afterFrame;
    if (onHandoverEvent || onClockEvent) bindAheadHooks();
    return api;
  }

  function setPacer(nextPacer) {
    pacer = nextPacer || null;
    return pacer;
  }

  function getPacer() {
    return pacer;
  }

  function onPacerReset(cb) {
    if (typeof cb !== 'function') return () => {};
    pacerResetListeners.add(cb);
    return () => { pacerResetListeners.delete(cb); };
  }

  /** Reset the shared pacer display rate (and notify any secondary pacers, e.g. after visibilitychange). */
  function resetPacer({ probe = 14 } = {}) {
    if (pacer) {
      if (typeof pacer.resetDisplayRate === 'function') pacer.resetDisplayRate();
      if (probe > 0 && typeof pacer.probeDisplayHz === 'function') pacer.probeDisplayHz(probe);
    }
    for (const cb of [...pacerResetListeners]) {
      try { cb({ probe, pacer }); } catch (err) { reportErr(err); }
    }
  }

  /** Bind a single coordinated `visibilitychange` listener that resets the shared pacer on tab return. */
  function bindVisibility(doc = typeof document !== 'undefined' ? document : null, { onHide = null, onShow = null, probe = 14 } = {}) {
    if (unbindVisibilityFn) { unbindVisibilityFn(); unbindVisibilityFn = null; }
    if (!doc || typeof doc.addEventListener !== 'function') return () => {};
    const handler = () => {
      if (doc.hidden) {
        if (typeof onHide === 'function') onHide();
      } else {
        resetPacer({ probe });
        if (typeof onShow === 'function') onShow();
      }
    };
    doc.addEventListener('visibilitychange', handler);
    unbindVisibilityFn = () => { doc.removeEventListener('visibilitychange', handler); };
    return unbindVisibilityFn;
  }

  /** Release timers, pending frame, visibility listener, and MessageChannel (important in Node tests). */
  function close() {
    if (raf) { canFrame(raf); raf = 0; }
    requested = false;
    if (idleSlackTimer) { clearTimeout(idleSlackTimer); idleSlackTimer = 0; }
    slackQueue.length = 0;
    slackByKey.clear();
    slackScheduled = false;
    slackWaitingNextFrame = false;
    if (unbindVisibilityFn) { unbindVisibilityFn(); unbindVisibilityFn = null; }
    if (frameEnd && typeof frameEnd.close === 'function') {
      frameEnd.close();
      frameEnd = null;
    }
  }

  if (onHandoverEvent || onClockEvent) bindAheadHooks();

  const api = {
    configure,
    registerStage,
    unregisterStage,
    stageNames: () => stages.map((s) => s.name),
    request,
    later,
    cancelLater,
    armFrameEnd,
    setPacer,
    getPacer,
    onPacerReset,
    resetPacer,
    bindVisibility,
    isActive: () => !!raf || inTick,
    isInTick: () => inTick,
    lastHandover: () => ({ t: lastHandoverT, ms: lastHandoverMs }),
    stats: () => ({
      frames: frameCount,
      stages: stages.map((s) => s.name),
      slackPending: slackQueue.length,
      slackRuns,
      slackDefers,
      active: !!raf,
      inTick,
      lastReason,
    }),
    close,
  };

  return api;
}

/** Shared default frame loop singleton (lazy: creates no MessageChannel until used). */
export const loop = createFrameLoop();

export const request = (reason) => loop.request(reason);
export const later = (keyOrFn, fnOrBudget, maybeBudget) => loop.later(keyOrFn, fnOrBudget, maybeBudget);
export const cancelLater = (key) => loop.cancelLater(key);
export const registerStage = (name, fn, opts) => loop.registerStage(name, fn, opts);
export const unregisterStage = (name) => loop.unregisterStage(name);
export const getSharedPacer = () => loop.getPacer();
export const onPacerReset = (cb) => loop.onPacerReset(cb);
