import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createSkipLogger,
  parseSkipLogParam,
  normalizeEndpoint,
  summarizeSkipReports,
  SKIP_LOG_STORAGE_KEY,
  SKIP_LOG_ENDPOINT_KEY,
} from '../src/skip-log.js';
import { createSkipLogServer } from '../tools/skip-log-server.mjs';

function makeMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _map: m,
  };
}

test('skip-log: parses ?skiplog= query/hash params and normalizes endpoints safely', () => {
  assert.equal(parseSkipLogParam('?skiplog=http://m5:31089/log', ''), 'http://m5:31089/log');
  assert.equal(parseSkipLogParam('', '#k=*432&skiplog=http://m5:31089/log'), 'http://m5:31089/log');
  assert.equal(parseSkipLogParam('?skiplog=off', ''), '');
  assert.equal(parseSkipLogParam('?foo=bar', '#k=3333'), null);
  assert.equal(normalizeEndpoint('https://log.example.com/log'), 'https://log.example.com/log');
  assert.equal(normalizeEndpoint('/log'), '/log');
  assert.equal(normalizeEndpoint('javascript:alert(1)'), '');
});

test('skip-log: zero-skip fast path writes nothing, non-zero skips record deltas, actions, view transitions, and beacon delivery', () => {
  const storage = makeMemoryStorage();
  const sent = [];
  let clock = 1000;
  let syncState = { skips: 0, fps: 60, clockHz: 60, by: 'handover', handoverMs: 0.7, slowFrames: 0, events: [] };
  let viewState = { sig: '*432', kind: 'S', print: 'jets', chart: 'globe', zoom: 1, tier: 0, playing: false, url: '#k=*432&print=jets' };

  const logger = createSkipLogger({
    storage,
    now: () => clock,
    search: '?skiplog=http://m5:31089/log',
    hash: '',
    flushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => viewState,
    getDeviceClass: () => 'desktop',
    getGpuRenderer: () => 'Apple M5 Max',
    send: (ep, body) => sent.push({ ep, body: JSON.parse(body) }),
  });

  assert.equal(logger.getEndpoint(), 'http://m5:31089/log');
  assert.equal(storage.getItem(SKIP_LOG_ENDPOINT_KEY), 'http://m5:31089/log');

  // 0 skips -> no storage write, no beacon
  assert.equal(logger.flush('manual'), null);
  assert.equal(logger.list().length, 0);
  assert.equal(sent.length, 0);
  assert.equal(storage.getItem(SKIP_LOG_STORAGE_KEY), null);

  // Record user dragging and 3 skips occurring
  logger.onViewChange('init');
  clock += 500;
  logger.recordAction('drag');
  clock += 600;
  logger.recordAction('zoom');
  syncState = {
    skips: 3,
    fps: 57.2,
    clockHz: 60,
    by: 'handover',
    handoverMs: 14.2,
    slowFrames: 2,
    events: [
      { cause: 'handover', handoverMs: 12.1 },
      { cause: 'clock', handoverMs: 14.2 },
      { cause: 'handover', handoverMs: 8.4 },
    ],
  };

  // Switching views flushes the previous view's 3 skips automatically
  viewState = { sig: '*iii', kind: 'H', print: 'jets', chart: 'klein', zoom: 1, tier: 0, playing: true, url: '#k=*iii&print=jets&chart=klein' };
  logger.onViewChange('orbifold');

  assert.equal(logger.list().length, 1);
  assert.equal(sent.length, 1);
  const r0 = logger.list()[0];
  assert.equal(r0.sig, '*432');
  assert.equal(r0.print, 'jets');
  assert.equal(r0.chart, 'globe');
  assert.equal(r0.skips, 3);
  assert.equal(r0.causes.handover, 2);
  assert.equal(r0.causes.clock, 1);
  assert.equal(r0.maxHandoverMs, 14.2);
  assert.deepEqual(r0.actions, ['zoom', 'drag']);
  assert.equal(r0.device.gpu, 'Apple M5 Max');

  // Next 2 skips on *iii/klein record only delta=2 and include implicit 'play' action
  clock += 2000;
  syncState = {
    ...syncState,
    skips: 5,
    events: [...syncState.events, { cause: 'handover', handoverMs: 9.5 }, { cause: 'handover', handoverMs: 11.0 }],
  };
  const r1 = logger.flush('manual');
  assert.equal(r1.sig, '*iii');
  assert.equal(r1.chart, 'klein');
  assert.equal(r1.skips, 2);
  assert.ok(r1.actions.includes('play'));

  const sum = logger.summary();
  assert.equal(sum.totalSkips, 5);
  assert.equal(sum.episodes, 2);
  assert.equal(sum.byView[0].sig, '*432');
  assert.equal(sum.byView[0].skips, 3);

  // Turning off endpoint clears persisted endpoint
  assert.equal(logger.setEndpoint('off'), '');
  assert.equal(storage.getItem(SKIP_LOG_ENDPOINT_KEY), null);
  logger.clear();
  assert.equal(logger.list().length, 0);
  logger.close();
});

test('skip-log: reads real vsync.js handoverMs { usual, worst }, ev.handedMs, and array slowFrames accurately', () => {
  const storage = makeMemoryStorage();
  const syncState = {
    skips: 2,
    fps: 58.1,
    clockHz: 60,
    by: 'handover',
    handoverMs: { usual: 1.4, worst: 16.8 },
    slowFrames: [{ ms: 9.2, what: 'disc.draw' }, { ms: 16.8, what: 'fluid.render' }],
    events: [
      { cause: "handed over 11.4 ms after the frame's time", handedMs: 11.4 },
      { cause: "handed over 16.8 ms after the frame's time", handedMs: 16.8 },
    ],
  };
  const logger = createSkipLogger({
    storage,
    now: () => 5000,
    flushDelayMs: 0,
    attachLifecycle: false,
    getSync: () => syncState,
    getView: () => ({ sig: '*532', kind: 'S', print: 'chain', chart: 'peirce', zoom: 1, tier: 0, playing: false, url: '#k=*532&chart=peirce' }),
  });
  const entry = logger.flush('manual');
  assert.ok(entry);
  assert.equal(entry.maxHandoverMs, 16.8);
  assert.equal(entry.slowFrames, 2);
  assert.equal(entry.skips, 2);
  logger.close();
});

test('skip-log-server: accepts POST /log, persists JSONL, and serves GET /reports + HTML dashboard', async () => {
  const tmpFile = path.join(os.tmpdir(), `fn-skip-log-test-${Date.now()}.jsonl`);
  const { server } = createSkipLogServer({ filePath: tmpFile });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const postRes = await fetch(`${base}/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        ts: Date.now(),
        sig: '*532',
        kind: 'S',
        print: 'jets',
        chart: 'globe',
        skips: 4,
        fps: 56,
        hz: 60,
        maxHandoverMs: 13.5,
        actions: ['drag'],
        causes: { handover: 4 },
        device: { deviceClass: 'tablet', vp: '1194x834', dpr: 2, gpu: 'Apple M1' },
      }),
    });
    assert.equal(postRes.status, 200);
    const postJson = await postRes.json();
    assert.equal(postJson.ok, true);
    assert.equal(postJson.count, 1);

    const repRes = await fetch(`${base}/reports`);
    assert.equal(repRes.status, 200);
    const rep = await repRes.json();
    assert.equal(rep.totalSkips, 4);
    assert.equal(rep.byView[0].sig, '*532');
    assert.equal(rep.recent.length, 1);

    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('*532') && html.includes('Apple M1'));

    assert.ok(fs.existsSync(tmpFile) && fs.readFileSync(tmpFile, 'utf8').includes('*532'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
  }
});
