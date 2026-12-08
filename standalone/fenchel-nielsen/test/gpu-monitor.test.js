import test from 'node:test';
import assert from 'node:assert/strict';
import { createGpuFenceTracker, createGpuFrameMonitor } from '../src/gpu-monitor.js';
import { createChainGpuTimer } from '../src/chain-gl.js';

function makeMockGl({ hasTimer = true } = {}) {
  let nextSyncId = 1;
  let nextQueryId = 1;
  let flushCalls = 0;
  let deletedSyncs = 0;
  const activeSyncs = new Set();
  const signaledSyncs = new Set();
  const queryAvail = new Map();
  const queryResult = new Map();
  let activeQuery = null;

  const ext = hasTimer ? {
    TIME_ELAPSED_EXT: 0x88BF,
    GPU_DISJOINT_EXT: 0x8FBB,
  } : null;

  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    ALREADY_SIGNALED: 0x911A,
    TIMEOUT_EXPIRED: 0x911B,
    CONDITION_SATISFIED: 0x911C,
    WAIT_FAILED: 0x911D,
    QUERY_RESULT_AVAILABLE: 0x8867,
    QUERY_RESULT: 0x8866,
    fenceSync(cond, flags) {
      assert.equal(cond, 0x9117);
      assert.equal(flags, 0);
      const id = { id: nextSyncId++ };
      activeSyncs.add(id);
      return id;
    },
    flush() {
      flushCalls += 1;
    },
    clientWaitSync(sync, flags, timeout) {
      assert.equal(flags, 0);
      assert.equal(timeout, 0);
      if (!activeSyncs.has(sync)) return gl.WAIT_FAILED;
      return signaledSyncs.has(sync) ? gl.ALREADY_SIGNALED : gl.TIMEOUT_EXPIRED;
    },
    deleteSync(sync) {
      if (activeSyncs.delete(sync)) deletedSyncs += 1;
      signaledSyncs.delete(sync);
    },
    getExtension(name) {
      return name === 'EXT_disjoint_timer_query_webgl2' ? ext : null;
    },
    getParameter(p) {
      if (ext && p === ext.GPU_DISJOINT_EXT) return 0;
      return 0;
    },
    createQuery() {
      return { qid: nextQueryId++ };
    },
    beginQuery(target, q) {
      assert.equal(target, ext.TIME_ELAPSED_EXT);
      activeQuery = q;
    },
    endQuery(target) {
      assert.equal(target, ext.TIME_ELAPSED_EXT);
      if (activeQuery) {
        queryAvail.set(activeQuery, false);
        activeQuery = null;
      }
    },
    getQueryParameter(q, pname) {
      if (pname === gl.QUERY_RESULT_AVAILABLE) return !!queryAvail.get(q);
      if (pname === gl.QUERY_RESULT) return queryResult.get(q) ?? 0;
      return 0;
    },
    // Test helpers:
    _signalAll() {
      for (const s of activeSyncs) signaledSyncs.add(s);
    },
    _signalOldest(k = 1) {
      let left = k;
      for (const s of activeSyncs) {
        if (left-- <= 0) break;
        signaledSyncs.add(s);
      }
    },
    _completeAllQueries(ns) {
      for (const q of queryAvail.keys()) {
        queryAvail.set(q, true);
        queryResult.set(q, ns);
      }
    },
    _counts: () => ({
      flushCalls,
      deletedSyncs,
      activeSyncs: activeSyncs.size,
    }),
  };
  return gl;
}

test('createGpuFenceTracker: tracks inFlight & age non-blockingly, flushes once per push, evicts overflow & stale fences', () => {
  let clock = 1000;
  const gl = makeMockGl();
  const tracker = createGpuFenceTracker(gl, { maxInFlight: 3, staleMs: 500, now: () => clock });

  // Frame 1: nothing in flight, push 1 fence
  let st = tracker.poll(clock);
  assert.deepEqual(st, { inFlight: 0, queueMs: 0 });
  assert.equal(tracker.push(clock), true);
  assert.equal(gl._counts().flushCalls, 1);

  // Signal before Frame 2: clean retirement
  gl._signalAll();
  clock += 16.7;
  st = tracker.poll(clock);
  assert.deepEqual(st, { inFlight: 0, queueMs: 0 });
  assert.equal(gl._counts().activeSyncs, 0);
  assert.equal(gl._counts().deletedSyncs, 1);

  // Back-pressure: 3 unsignaled frames queued -> overflow evicts oldest without leak
  assert.equal(tracker.push(clock), true);
  clock += 16.7;
  st = tracker.poll(clock);
  assert.equal(st.inFlight, 1);
  assert.ok(Math.abs(st.queueMs - 16.7) < 1e-6);

  assert.equal(tracker.push(clock), true);
  clock += 16.7;
  st = tracker.poll(clock);
  assert.equal(st.inFlight, 2);
  assert.ok(Math.abs(st.queueMs - 33.4) < 1e-6);

  assert.equal(tracker.push(clock), true);
  clock += 16.7;
  st = tracker.poll(clock);
  assert.equal(st.inFlight, 3);
  assert.equal(tracker.push(clock), true); // evicts oldest
  assert.equal(gl._counts().activeSyncs, 3);

  // Stale gap > 500 ms prunes old fences cleanly
  clock += 600;
  st = tracker.poll(clock);
  assert.deepEqual(st, { inFlight: 0, queueMs: 0 });
  assert.equal(gl._counts().activeSyncs, 0);

  // Context loss clears without calling deleteSync on dead context
  assert.equal(tracker.push(clock), true);
  const delBefore = gl._counts().deletedSyncs;
  tracker.onContextLost();
  assert.equal(gl._counts().deletedSyncs, delBefore);
  assert.deepEqual(tracker.poll(clock + 16), { inFlight: 0, queueMs: 0 });
});

test('createGpuFrameMonitor: coalesces nested beginFrame/endFrame and reports timer + fence queue metrics', () => {
  let clock = 2000;
  const gl = makeMockGl({ hasTimer: true });
  const mon = createGpuFrameMonitor(gl, { source: 'chain-gl', now: () => clock });

  // Nested call (e.g. domain-gl -> chain-gl) pushes only 1 fence and runs 1 timer query
  mon.beginFrame(1600, 1200, clock);
  mon.beginFrame(1600, 1200, clock);
  mon.endFrame(true, clock);
  assert.equal(gl._counts().activeSyncs, 0, 'inner endFrame must not push early');
  mon.endFrame(true, clock);
  assert.equal(gl._counts().activeSyncs, 1, 'outer endFrame pushes single fence');
  assert.equal(gl._counts().flushCalls, 1);

  // Simulate GPU query completing (3.5 ms) while fence stays unsignaled across 2 frames
  gl._completeAllQueries(3_500_000);
  clock += 16.7;
  mon.beginFrame(1600, 1200, clock);
  mon.endFrame(true, clock);
  let m = mon.getMetrics();
  assert.equal(m.source, 'chain-gl');
  assert.equal(m.gpuMs, 3.5);
  assert.equal(m.gpuSampleSeq, 1);
  assert.equal(m.gpuInFlight, 1);
  assert.ok(Math.abs(m.gpuQueueMs - 16.7) < 0.05);
  assert.equal(m.gpuFenceSeq, 2);
  assert.equal(m.renderW, 1600);
  assert.equal(m.renderH, 1200);
  assert.equal(m.simRes, 0);

  // Non-drawing frame (drew = false) must NOT push a new fence
  gl._signalAll();
  clock += 16.7;
  mon.beginFrame(1600, 1200, clock);
  mon.endFrame(false, clock);
  m = mon.getMetrics();
  assert.equal(m.gpuInFlight, 0);
  assert.equal(m.gpuFenceSeq, 2);
  assert.equal(m.fboPasses, 0);
});

test('createChainGpuTimer: integrates fence queue tracker with EXT_disjoint_timer_query_webgl2, FBO/draw hooks, and context loss', () => {
  let clock = 3000;
  const gl = makeMockGl({ hasTimer: true });
  gl.FRAMEBUFFER = 0x8D40;
  gl.DRAW_FRAMEBUFFER = 0x8CA9;
  gl.bindFramebuffer = () => {};
  gl.drawArrays = () => {};
  let dims = { w: 1596, h: 1326 };
  const timer = createChainGpuTimer(gl, {
    everyNthMoving: 2,
    getDims: () => dims,
    getMeta: () => ({ dyeRes: 0, shutTaps: 12 }),
    now: () => clock,
  });

  // Outer frame with FBO bind + draw call pushes 1 fence and flushes once
  timer.beginFrame(true);
  gl.bindFramebuffer(gl.FRAMEBUFFER, { id: 'fbo1' });
  gl.drawArrays(4, 0, 6);
  const m1 = timer.endFrame();
  assert.equal(gl._counts().activeSyncs, 1);
  assert.equal(gl._counts().flushCalls, 1);
  assert.equal(m1.source, 'chain-gl');
  assert.equal(m1.fboPasses, 1);
  assert.equal(m1.drawCalls, 1);
  assert.equal(m1.gpuFenceSeq, 1);
  assert.equal(m1.gpuInFlight, 0);

  // Nested frame next tick while fence remains unsignaled reports queue depth + age
  gl._completeAllQueries(2_250_000);
  clock += 33.4;
  timer.beginFrame(false);
  timer.beginFrame(true);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.drawArrays(4, 0, 6);
  const inner = timer.endFrame();
  assert.equal(gl._counts().activeSyncs, 1, 'inner endFrame does not push duplicate fence');
  assert.equal(inner.gpuFenceSeq, 1);
  const m2 = timer.endFrame();
  assert.equal(gl._counts().activeSyncs, 2);
  assert.equal(m2.gpuFenceSeq, 2);
  assert.equal(m2.gpuInFlight, 1);
  assert.ok(Math.abs(m2.gpuQueueMs - 33.4) < 0.05);
  assert.ok(m2.gpuQueueMsMax >= 33.3);
  assert.equal(m2.gpuMs, 2.25);

  // Context loss + resetTimer clears queue without calling deleteSync on dead context
  const delBefore = gl._counts().deletedSyncs;
  timer.onContextLost();
  assert.equal(gl._counts().deletedSyncs, delBefore);
  timer.resetTimer();
  const mReset = timer.getMetrics();
  assert.equal(mReset.gpuInFlight, 0);
  assert.equal(mReset.gpuFenceSeq, 0);
});
