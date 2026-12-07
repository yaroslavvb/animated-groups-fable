import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_API_ORIGIN,
  parseReproParams,
  decodeInlineEpisode,
  resolveApiOrigin,
  createReproRunner,
} from '../src/repro.js';

function makeFakeElement(tag = 'div') {
  const listeners = new Map();
  const children = [];
  const attrs = new Map();
  const classes = new Set();
  const el = {
    tagName: tag.toUpperCase(),
    children,
    className: '',
    textContent: '',
    disabled: false,
    type: '',
    value: '1.5',
    min: '0.2',
    max: '6.0',
    dispatched: [],
    classList: {
      toggle(cls, on) {
        if (on) classes.add(cls);
        else classes.delete(cls);
      },
      contains(cls) { return classes.has(cls); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    appendChild(child) {
      child.parentElement = el;
      children.push(child);
      return child;
    },
    remove() {
      if (el.parentElement) {
        const idx = el.parentElement.children.indexOf(el);
        if (idx >= 0) el.parentElement.children.splice(idx, 1);
        el.parentElement = null;
      }
    },
    getBoundingClientRect() {
      return { left: 10, top: 20, width: 200, height: 200 };
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      el.dispatched.push(ev);
      for (const fn of (listeners.get(ev.type) || []).slice()) fn(ev);
      return true;
    },
    click() {
      el.dispatched.push({ type: 'click' });
    },
    querySelector(sel) {
      if (sel.includes('len2') || sel.includes('input[type="range"]')) return sliderEl;
      return null;
    },
  };
  return el;
}

let sliderEl = null;

function makeFakeDocument() {
  const body = makeFakeElement('body');
  return {
    body,
    createElement(tag) {
      return makeFakeElement(tag);
    },
  };
}

test('repro: parses ?repro= / #repro= params, resolves API origin, and decodes inline episodes', () => {
  const p1 = parseReproParams('?repro=42&api=https://custom.workers.dev/path', '');
  assert.equal(p1.repro, '42');
  assert.equal(p1.api, 'https://custom.workers.dev/path');
  assert.equal(p1.reproAuto, true);
  assert.equal(resolveApiOrigin(p1), 'https://custom.workers.dev');

  const p2 = parseReproParams('', '#k=%2A432&print=jets&repro=99&reproAuto=0&skiplog=http://m5:31089/log');
  assert.equal(p2.repro, '99');
  assert.equal(p2.reproAuto, false);
  assert.equal(resolveApiOrigin(p2), 'http://m5:31089');

  const p3 = parseReproParams('', '#k=3333');
  assert.equal(p3.repro, null);
  assert.equal(resolveApiOrigin(p3), DEFAULT_API_ORIGIN);

  const sample = { id: 7, sig: '*432', print: 'jets', skips: 3, trace: [{ op: 'drag', x0: 0.2, y0: 0.5, x1: 0.8, y1: 0.5 }] };
  const b64url = Buffer.from(JSON.stringify(sample), 'utf8').toString('base64url');
  assert.deepEqual(decodeInlineEpisode(`inline:${b64url}`), sample);
  assert.equal(decodeInlineEpisode('inline:not-valid-base64!!!'), null);
});

test('repro: stays completely dormant when no repro= param is present', () => {
  const doc = makeFakeDocument();
  let fetchCalled = 0;
  let paused = false;
  const runner = createReproRunner({
    location: { search: '', hash: '#k=3333&print=jets' },
    document: doc,
    fetch: async () => { fetchCalled++; return { ok: true, json: async () => ({}) }; },
    skipLog: { setPaused: (v) => { paused = v; } },
  });

  assert.equal(runner.init(), false);
  assert.equal(doc.body.children.length, 0);
  assert.equal(fetchCalled, 0);
  assert.equal(paused, false);
  assert.equal(runner.state().active, false);
});

test('repro: fetches episode, pauses skipLog, mounts .repro-bar, replays trace, and exposes lastResult', async () => {
  const doc = makeFakeDocument();
  const patternEl = makeFakeElement('canvas');
  const surfaceEl = makeFakeElement('canvas');
  const cardsEl = makeFakeElement('section');
  sliderEl = makeFakeElement('input');
  sliderEl.id = 'len2';
  sliderEl.value = '1.5';

  let paused = false;
  let resets = 0;
  let decomposeSet = false;
  const fetchUrls = [];

  const episode = {
    id: 42,
    sig: '*432',
    print: 'jets',
    chart: 'globe',
    skips: 5,
    frames: 120,
    fps: 55,
    hz: 60,
    handoverMaxMs: 18.4,
    device: { autoName: 'Pixel 9 Pro XL · Chrome 158' },
    trace: [
      { op: 'drag', t: 0, dt: 120, x0: 0.2, y0: 0.5, x1: 0.7, y1: 0.4, flick: false, ptr: 'mouse' },
      { op: 'wheel', t: 100, dt: 80, dx: 0, dy: 120, x: 0.5, y: 0.5 },
      { op: 'slide', t: 150, dt: 150, cutId: '2', param: 'len', from: 1.5, to: 2.3 },
    ],
  };

  const runner = createReproRunner({
    location: { search: '', hash: '#k=*432&print=jets&repro=42&reproAuto=0' },
    document: doc,
    requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 2),
    fetch: async (url) => {
      fetchUrls.push(url);
      return { ok: true, status: 200, json: async () => episode };
    },
    skipLog: {
      setPaused: (v) => { paused = v; },
      isPaused: () => paused,
    },
    resetMetrics: () => { resets++; },
    setDecompose: (on) => { decomposeSet = on; },
    getPatternEl: () => patternEl,
    getSurfaceEl: () => surfaceEl,
    getCardsEl: () => cardsEl,
    getSync: () => ({
      skips: 1,
      frames: 90,
      clockHz: 60,
      by: 'handover',
      handoverMs: { usual: 0.8, worst: 6.4 },
      usualMs: 1.5,
      worstMs: 7.2,
      slowFrames: [{ frame: 10, ms: 7.2 }],
      events: [{ handedMs: 6.4 }],
    }),
    getLatency: () => ({ recentFps: 59.3, p95Ms: 16.7, worstMs: 24.9 }),
    getPerfSummary: () => ({
      stages: {
        'fluid.render': { mean: 2.1, p95: 5.5, max: 7.2 },
        'disc.draw': { mean: 0.04, p95: 0.05, max: 0.08 },
      },
    }),
  });

  assert.equal(runner.init(), true);
  assert.equal(paused, true);
  assert.equal(doc.body.children.length, 1);
  assert.equal(doc.body.children[0].className, 'repro-bar');

  // Wait for fetch to settle
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(fetchUrls[0], `${DEFAULT_API_ORIGIN}/api/episodes/42`);
  assert.equal(runner.state().hasEpisode, true);

  const res = await runner.run(episode, { settleAfterMs: 10 });
  assert.equal(res.status, 'done');
  assert.equal(res.id, '42');
  assert.equal(resets, 1);
  assert.equal(decomposeSet, true);
  assert.equal(res.original.skips, 5);
  assert.equal(res.replay.skips, 1);
  assert.equal(res.replay.handoverMaxMs, 6.4);
  assert.deepEqual(res.replay.topStages.map((s) => s.name), ['fluid.render']);
  assert.equal(runner.lastResult(), res);

  // Verify synthetic events were dispatched to pattern & slider
  assert.ok(patternEl.dispatched.some((e) => e.type === 'pointerdown'));
  assert.ok(patternEl.dispatched.some((e) => e.type === 'pointermove'));
  assert.ok(patternEl.dispatched.some((e) => e.type === 'pointerup'));
  assert.ok(patternEl.dispatched.some((e) => e.type === 'wheel'));
  assert.ok(sliderEl.dispatched.some((e) => e.type === 'input'));
  assert.ok(sliderEl.dispatched.some((e) => e.type === 'change'));

  // Close button unmounts .repro-bar
  const closeBtn = doc.body.children[0].children[0].children[1].children[2];
  closeBtn.dispatched.length = 0;
  // Trigger close listener directly via dispatchEvent
  closeBtn.dispatchEvent({ type: 'click' });
  assert.equal(doc.body.children.length, 0);
  assert.equal(runner.state().active, false);
});

test('repro: supports inline episode replay and empty-trace playing fallback', async () => {
  const doc = makeFakeDocument();
  const playBtn = makeFakeElement('button');
  const ep = {
    sig: 'o33',
    print: 'weave',
    chart: 'disc',
    skips: 2,
    playing: true,
    actions: ['play'],
    durationMs: 350,
  };
  const b64url = Buffer.from(JSON.stringify(ep), 'utf8').toString('base64url');
  let playState = false;

  const runner = createReproRunner({
    location: { search: '', hash: `#repro=inline:${b64url}` },
    document: doc,
    autoDelayMs: 10,
    getPlayBtn: () => playBtn,
    getView: () => ({ playing: playState }),
    setPlay: (on) => { playState = !!on; },
    getSync: () => ({ skips: 0, frames: 30, clockHz: 60, by: 'handover', events: [] }),
    getLatency: () => ({ recentFps: 60, p95Ms: 16.7, worstMs: 16.8 }),
    getPerfSummary: () => ({ stages: {} }),
  });

  assert.equal(runner.init(), true);
  // Wait for auto-replay + settle
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline && (!runner.lastResult() || runner.lastResult().status !== 'done')) {
    await new Promise((r) => setTimeout(r, 30));
  }
  const res = runner.lastResult();
  assert.ok(res);
  assert.equal(res.status, 'done');
  assert.equal(res.id, 'inline');
  assert.equal(res.replay.skips, 0);
  assert.ok(playBtn.dispatched.some((e) => e.type === 'click'));
  assert.equal(playState, false);
});
