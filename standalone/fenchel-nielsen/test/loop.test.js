import test from 'node:test';
import assert from 'node:assert/strict';
import { createFrameLoop, DEFAULT_SLACK_BUDGET_MS } from '../src/loop.js';
import { createPerf } from '../src/perf.js';
import { createSyncMonitor, STEADY_SLOW_SHARE } from '../src/vsync.js';

function makeHarness(startNow = 1000) {
  let clock = startNow;
  let nextId = 1;
  const rafQueue = new Map();
  let handoverCb = null;
  let clockCb = null;
  let frameEndEndedCb = null;
  let frameEndArmedSerial = -1;
  const frameEndAfterQueue = [];
  let frameEndScheduled = false;

  const requestFrame = (cb) => {
    const id = nextId++;
    rafQueue.set(id, cb);
    return id;
  };
  const cancelFrame = (id) => {
    rafQueue.delete(id);
  };
  const onHandover = (cb) => { handoverCb = cb; };
  const onClock = (cb) => { clockCb = cb; };
  const createFrameEndClock = (ended) => {
    frameEndEndedCb = ended;
    return {
      arm(n) {
        frameEndArmedSerial = n;
        frameEndScheduled = true;
      },
      after(fn) {
        frameEndAfterQueue.push(fn);
        frameEndScheduled = true;
      },
      close() {
        frameEndAfterQueue.length = 0;
        frameEndArmedSerial = -1;
        frameEndScheduled = false;
      },
    };
  };

  return {
    now: () => clock,
    advance(ms) { clock += ms; },
    setNow(ms) { clock = ms; },
    pendingFrames: () => rafQueue.size,
    emitHandover(t, lateMs) { if (handoverCb) handoverCb(t, lateMs); },
    emitClock(t) { if (clockCb) clockCb(t); },
    stepFrame(t) {
      clock = t;
      const entries = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, cb] of entries) cb(t);
      return entries.length;
    },
    flushFrameEnd(at = clock) {
      if (!frameEndScheduled) return false;
      frameEndScheduled = false;
      const serial = frameEndArmedSerial;
      frameEndArmedSerial = -1;
      if (serial >= 0 && frameEndEndedCb) frameEndEndedCb(serial, at);
      while (frameEndAfterQueue.length) {
        const fn = frameEndAfterQueue.shift();
        fn();
      }
      return true;
    },
    opts: {
      now: () => clock,
      requestFrame,
      cancelFrame,
      onHandover,
      onClock,
      createFrameEndClock,
    },
  };
}

test('loop.js runs stages in deterministic (order, seq) order and supports replace/unregister', () => {
  const h = makeHarness(100);
  const perf = createPerf({ now: h.now });
  const lp = createFrameLoop({ ...h.opts, perf });
  try {
    const order = [];
    lp.registerStage('late', () => { order.push('late'); }, { order: 50 });
    lp.registerStage('mid-a', () => { order.push('mid-a'); }, { order: 20 });
    lp.registerStage('early', () => { order.push('early'); }, { order: 10 });
    lp.registerStage('mid-b', () => { order.push('mid-b'); }, { order: 20 });

    assert.deepEqual(lp.stageNames(), ['early', 'mid-a', 'mid-b', 'late']);

    lp.request('init');
    lp.request('dup'); // coalesced
    assert.equal(h.pendingFrames(), 1);

    h.stepFrame(116.67);
    assert.deepEqual(order, ['early', 'mid-a', 'mid-b', 'late']);
    assert.equal(h.pendingFrames(), 0);

    // Replace existing stage order and unregister another
    lp.registerStage('late', () => { order.push('late-moved'); }, { order: 5 });
    assert.equal(lp.unregisterStage('mid-a'), true);
    assert.equal(lp.unregisterStage('missing'), false);
    assert.deepEqual(lp.stageNames(), ['late', 'early', 'mid-b']);

    order.length = 0;
    lp.request('second');
    h.stepFrame(133.33);
    assert.deepEqual(order, ['late-moved', 'early', 'mid-b']);
  } finally {
    lp.close();
  }
});

test('loop.js wraps spans in perf.js, supports perfSpan:false containers and gpuStage finish hooks', () => {
  const h = makeHarness(0);
  const perf = createPerf({ now: h.now, gpuStage: true });
  const lp = createFrameLoop({ ...h.opts, perf });
  try {
    const leafSpan = perf.registerStage('leaf.gpu');
    let gpuFlushes = 0;
    let handoverSeen = null;

    lp.configure({
      onHandoverEvent: (t, lateMs) => { handoverSeen = { t, lateMs }; },
      beforeFrame: () => ({ run: true, pace: { stepSec: 1 / 60 }, keepGoing: false }),
    });

    lp.registerStage('cpu.work', () => { h.advance(2.5); }, { order: 10, gpuFinish: () => {} });
    lp.registerStage('container', () => {
      h.advance(0.5);
      perf.startSpan(leafSpan);
      h.advance(1.5);
      perf.endSpan(leafSpan, () => { gpuFlushes++; h.advance(4.0); });
    }, { order: 20, perfSpan: false });

    h.emitHandover(16.67, 1.25);
    assert.deepEqual(handoverSeen, { t: 16.67, lateMs: 1.25 });

    lp.request('draw');
    h.stepFrame(16.67);

    const rec = perf.ring(1)[0];
    assert.ok(rec, 'expected one completed perf frame');
    assert.equal(gpuFlushes, 1);
    assert.ok(Math.abs(rec.stages['cpu.work'] - 2.5) < 1e-6);
    assert.ok(Math.abs(rec.stages['leaf.gpu'] - 1.5) < 1e-6);
    assert.equal(rec.stages.container, undefined, 'perfSpan:false container should not register a span');
    assert.ok(Math.abs(rec.stageGpu['leaf.gpu'] - 4.0) < 1e-6);
    // scriptTotalMs excludes gpuStage wait (2.5 + 0.5 + 1.5 = 4.5 ms, not 8.5 ms)
    assert.ok(Math.abs(rec.scriptTotalMs - 4.5) < 1e-6);
    assert.ok(Math.abs(rec.handoverMs - 1.25) < 1e-6);
  } finally {
    lp.close();
  }
});

test('loop.js later() runs post-frame after onFrameEnd, deduplicates keys, and respects budget slicing', () => {
  const h = makeHarness(0);
  const perf = createPerf({ now: h.now });
  const events = [];
  const lp = createFrameLoop({
    ...h.opts,
    perf,
    defaultSlackBudgetMs: DEFAULT_SLACK_BUDGET_MS,
    onFrameEnd: (serial) => { events.push(`frameEnd:${serial}`); },
  });
  try {
    lp.registerStage('draw', () => {
      events.push('draw');
      lp.armFrameEnd(7);
      // Duplicate key keeps latest callback and FIFO slot
      lp.later('k1', () => { events.push('k1-stale'); }, 3);
      lp.later('k2', () => { events.push('k2'); h.advance(1); }, 3);
      lp.later('k1', () => { events.push('k1-fresh'); h.advance(3.5); }, 3);
      lp.later('k3-cancelled', () => { events.push('k3-should-not-run'); }, 3);
      lp.cancelLater('k3-cancelled');
    }, { order: 10 });

    lp.request('work');
    h.stepFrame(16.67);
    assert.deepEqual(events, ['draw']);

    // First post-frame flush runs frameEnd first, then k1 (3.5 ms >= 3 ms budget), deferring k2
    h.flushFrameEnd(20);
    assert.deepEqual(events, ['draw', 'frameEnd:7', 'k1-fresh']);
    assert.equal(lp.stats().slackPending, 1);
    assert.equal(lp.stats().slackDefers, 1);

    // Next frame armed -> deferred k2 runs cleanly after its frameEnd
    lp.request('next');
    h.stepFrame(33.33);
    h.flushFrameEnd(36);
    // k1 was re-queued by draw stage; k2 runs first (FIFO), then k1 runs because k2 took 1 ms < 3 ms
    assert.ok(events.includes('k2'), 'deferred slack slice k2 should run in next turn');
  } finally {
    lp.close();
  }
});

test('loop.js later() supports continuation slices returning true', async () => {
  const h = makeHarness(0);
  const lp = createFrameLoop({ ...h.opts, perf: createPerf({ now: h.now }) });
  try {
    let steps = 0;
    lp.later('chunked', () => {
      steps++;
      h.advance(2.5);
      return steps < 3;
    }, 2.0);

    // Flush slice 1
    h.flushFrameEnd();
    assert.equal(steps, 1);
    assert.equal(lp.stats().slackPending, 1);

    // At rest (no pending rAF), loop schedules a setTimeout(0) turn -> allow macrotask + flush
    await new Promise((r) => setTimeout(r, 15));
    h.flushFrameEnd();
    assert.equal(steps, 2);

    await new Promise((r) => setTimeout(r, 15));
    h.flushFrameEnd();
    assert.equal(steps, 3);
    assert.equal(lp.stats().slackPending, 0);
  } finally {
    lp.close();
  }
});

test('loop.js coordinates shared pacer lifecycle and visibilitychange reset', () => {
  const h = makeHarness(0);
  const lp = createFrameLoop({ ...h.opts, perf: createPerf({ now: h.now }) });
  try {
    let resets = 0, probes = 0, cadenceResets = 0, listenerCalls = 0, hides = 0, shows = 0;
    const fakePacer = {
      resetDisplayRate() { resets++; },
      probeDisplayHz(n) { probes += n; },
      resetCadence() { cadenceResets++; },
    };
    lp.setPacer(fakePacer);
    assert.equal(lp.getPacer(), fakePacer);
    const unsub = lp.onPacerReset(() => { listenerCalls++; });

    // Minimal EventTarget-like doc stub
    let visHandler = null;
    const fakeDoc = {
      hidden: false,
      addEventListener(type, fn) { if (type === 'visibilitychange') visHandler = fn; },
      removeEventListener(type, fn) { if (type === 'visibilitychange' && visHandler === fn) visHandler = null; },
    };
    lp.bindVisibility(fakeDoc, {
      onHide: () => { hides++; },
      onShow: () => { shows++; },
      probe: 14,
    });
    assert.ok(visHandler);

    fakeDoc.hidden = true;
    visHandler();
    assert.equal(hides, 1);
    assert.equal(resets, 0);

    fakeDoc.hidden = false;
    visHandler();
    assert.equal(shows, 1);
    assert.equal(resets, 1);
    assert.equal(probes, 14);
    assert.equal(listenerCalls, 1);

    // Completing an idle frame resets cadence on the shared pacer
    lp.registerStage('noop', () => {}, { order: 1 });
    lp.request('once');
    h.stepFrame(16.67);
    assert.equal(cadenceResets, 1);

    unsub();
    lp.resetPacer({ probe: 10 });
    assert.equal(resets, 2);
    assert.equal(listenerCalls, 1);
  } finally {
    lp.close();
  }
});

test('vsync.js Blind Spot #2: steady 20 ms crawl records slowFrames and top-2 perf culprits when absSlowShare is set', () => {
  const T = 1000 / 60;
  const mon = createSyncMonitor({ absSlowShare: STEADY_SLOW_SHARE });
  let clock = 1000;
  const perf = createPerf({ now: () => clock });
  const spPressure = perf.registerStage('fluid.pressure');
  const spRender = perf.registerStage('fluid.render');
  const spFeed = perf.registerStage('jets.feed');

  // Run 40 steady slow frames (each 20 ms -> usual converges to 20 ms, spike detector alone would stay blind!)
  for (let i = 0; i < 40; i++) {
    const t = 1000 + i * (2 * T);
    clock = t;
    perf.beginFrame(t);
    perf.startSpan(spFeed); clock += 0.8; perf.endSpan(spFeed);
    perf.startSpan(spPressure); clock += 13.0; perf.endSpan(spPressure);
    perf.startSpan(spRender); clock += 6.2; perf.endSpan(spRender);
    perf.endFrame();

    const sn = mon.frame('pattern', t, 60, 1);
    mon.ended(sn, t + 20, () => {
      const rec = perf.ring(1)[0];
      const top = Object.entries(rec.stages)
        .filter(([, v]) => v >= 0.5)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([k, v]) => `${k} ${v.toFixed(1)} ms`);
      return top.join(', ');
    });
  }

  const st = mon.stats();
  assert.ok(st.slow >= 30, `expected steady 20 ms crawl to record slow frames, got ${st.slow}`);
  assert.ok(st.slowFrames.length > 0);
  const lastSlow = st.slowFrames[st.slowFrames.length - 1];
  assert.match(lastSlow.what, /fluid\.pressure 13\.0 ms/);
  assert.match(lastSlow.what, /fluid\.render 6\.2 ms/);

  // Contrast: steady fast frames (3 ms < 0.45 * 16.67 ms = 7.5 ms) must record 0 slowFrames
  const fastMon = createSyncMonitor({ absSlowShare: STEADY_SLOW_SHARE });
  for (let i = 0; i < 40; i++) {
    const t = 1000 + i * T;
    const sn = fastMon.frame('pattern', t, 60, 1);
    fastMon.ended(sn, t + 3.0);
  }
  assert.equal(fastMon.stats().slow, 0);
});
