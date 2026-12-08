import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { createWorkerHandler } from '../src/worker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');

/** Tiny async D1-compatible adapter backed by Node's built-in node:sqlite DatabaseSync. */
function createD1Adapter(sqliteDb) {
  const wrapStmt = (sql, bound = []) => ({
    bind(...args) {
      return wrapStmt(
        sql,
        args.map((v) => (v === undefined ? null : v))
      );
    },
    async run() {
      const info = sqliteDb.prepare(sql).run(...bound);
      return {
        success: true,
        meta: {
          last_row_id: Number(info.lastInsertRowid || 0),
          changes: Number(info.changes || 0),
        },
      };
    },
    async first(col) {
      const row = sqliteDb.prepare(sql).get(...bound);
      if (!row) return null;
      return col ? row[col] : { ...row };
    },
    async all() {
      const rows = sqliteDb.prepare(sql).all(...bound);
      return {
        success: true,
        results: rows.map((r) => ({ ...r })),
      };
    },
  });

  return {
    prepare(sql) {
      return wrapStmt(sql);
    },
    async batch(stmts) {
      sqliteDb.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) {
          out.push(await s.run());
        }
        sqliteDb.exec('COMMIT');
        return out;
      } catch (err) {
        sqliteDb.exec('ROLLBACK');
        throw err;
      }
    },
    async exec(sql) {
      sqliteDb.exec(sql);
      return { count: 1, duration: 0 };
    },
  };
}

function makeTestEnv(fixedNow = 1796600000000, extraEnv = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
  const DB = createD1Adapter(sqlite);
  const worker = createWorkerHandler({ now: () => fixedNow });
  const env = { DB, ...extraEnv };
  return { sqlite, DB, worker, env, now: fixedNow };
}

async function callApi(worker, env, pathAndQuery, init = {}) {
  const req = new Request(`https://fn-telemetry.test${pathAndQuery}`, init);
  return worker.fetch(req, env);
}

test('OPTIONS preflight and CORS headers on all responses', async () => {
  const { worker, env } = makeTestEnv();
  const optRes = await callApi(worker, env, '/api/ingest', { method: 'OPTIONS' });
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get('access-control-allow-origin'), '*');
  assert.equal(
    optRes.headers.get('access-control-allow-methods'),
    'GET, POST, PATCH, DELETE, OPTIONS'
  );
  assert.equal(optRes.headers.get('access-control-allow-headers'), 'Content-Type');

  const healthRes = await callApi(worker, env, '/api/health');
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('access-control-allow-origin'), '*');
  const health = await healthRes.json();
  assert.deepEqual(health, {
    ok: true,
    db: 'ok',
    schemaVersion: 4,
    episodes: 0,
    swipes: 0,
    pops: 0,
    anomalies: 0,
    severeGhostOps: 0,
    devices: 0,
    now: 1796600000000,
  });
});

test('POST /api/ingest and /log validation and size limits', async () => {
  const { worker, env } = makeTestEnv();

  // Empty / invalid JSON / non-object / missing skips / negative skips & frames
  const badCases = [
    ['', 'empty body'],
    ['{bad json', 'invalid JSON'],
    ['[]', 'array root'],
    ['123', 'primitive root'],
    [JSON.stringify({}), 'missing skips'],
    [JSON.stringify({ sig: '*432', frames: 60 }), 'missing skips with frames'],
    [JSON.stringify({ skips: -1, frames: 60 }), 'negative skips'],
    [JSON.stringify({ skips: 0, frames: -5 }), 'negative frames'],
    [JSON.stringify({ skips: 'abc' }), 'non-numeric skips'],
    [JSON.stringify({ episodes: 'nope' }), 'non-array episodes'],
    [JSON.stringify({ episodes: [] }), 'empty episodes array'],
    [JSON.stringify({ episodes: [{ skips: 0 }, { skips: -2 }] }), 'negative in batch'],
  ];

  for (const [body, label] of badCases) {
    const res = await callApi(worker, env, '/api/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body,
    });
    assert.equal(res.status, 400, `Expected 400 for ${label}`);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    const json = await res.json();
    assert.equal(json.ok, false);
  }

  // > 64 KB rejected with 413
  const bigBody = JSON.stringify({ skips: 0, frames: 10, sig: 'x'.repeat(65 * 1024) });
  const bigRes = await callApi(worker, env, '/log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: bigBody,
  });
  assert.equal(bigRes.status, 413);
  assert.equal(bigRes.headers.get('access-control-allow-origin'), '*');
});

test('Ingest smooth & skipped episodes, legacy mappings, device auto-naming, and alias preservation', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);

  // 1. Legacy POST /log via text/plain with maxHandoverMs & url (with leading #)
  const legacyPayload = {
    ts: now - 120_000,
    reason: 'burst',
    sig: '*432',
    kind: 'K',
    print: 'jets',
    chart: 'globe',
    mode: 'fluid',
    jetsLook: 'pastel',
    zoom: 1.5,
    tier: 2,
    toy: true,
    url: '#k=*432&print=jets&chart=globe&toy=1',
    durationMs: 2400,
    skips: 3,
    totalSkips: 3,
    by: 'handover',
    fps: 57.5,
    hz: 60,
    slowFrames: 4,
    maxHandoverMs: 14.8,
    causes: { handover: 3 },
    actions: ['drag', 'zoom'],
    device: {
      deviceClass: 'tablet',
      touch: true,
      ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      dpr: 2,
      vp: '1024x1366',
      gpu: 'Apple GPU',
    },
  };

  const res1 = await callApi(worker, env, '/log', {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=UTF-8',
      Origin: 'https://yaroslavvb.github.io',
    },
    body: JSON.stringify(legacyPayload),
  });
  assert.equal(res1.status, 200);
  const j1 = await res1.json();
  assert.equal(j1.ok, true);
  assert.equal(j1.inserted, 1);
  assert.deepEqual(j1.ids, [1]);

  // 2. Smooth 0-skip + skipped batch via /api/ingest with explicit deviceId & trace
  const batchPayload = {
    episodes: [
      {
        ts: now - 60_000,
        sessionId: 'ses_pixel_1',
        deviceId: 'dev_pixel9',
        host: 'spacesheep.dev',
        app: 'cut',
        reason: 'idle',
        sig: '3333',
        kind: 'O',
        print: 'chainmail',
        chart: 'disc',
        startUrlHash: 'k=3333&print=chainmail&chart=disc',
        frames: 240,
        skips: 0,
        totalSkips: 0,
        by: 'shown',
        fps: 60,
        hz: 120,
        handoverUsualMs: 1.1,
        handoverMaxMs: 2.3,
        frameWorkUsualMs: 2.1,
        frameWorkMaxMs: 3.4,
        intervalP50Ms: 16.6,
        intervalP95Ms: 16.9,
        intervalP99Ms: 17.2,
        intervalWorstMs: 17.5,
        shownLatencyMs: 2.0,
        maxShownLateMs: 3.1,
        actions: ['play'],
        device: {
          deviceClass: 'phone',
          touch: true,
          model: 'Pixel 9 Pro XL',
          platform: 'Android',
          platformVersion: '17',
          ua: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
          dpr: 3,
          vp: '412x915',
          gpu: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
        },
      },
      {
        ts: now - 30_000,
        sessionId: 'ses_pixel_1',
        deviceId: 'dev_pixel9',
        origin: 'https://spacesheep.dev/@yaroslavvb/fenchel-nielsen',
        app: 'cut',
        reason: 'burst',
        sig: '*432',
        kind: 'K',
        print: 'jets',
        chart: 'globe',
        mode: 'fluid',
        startUrlHash: 'k=*432&print=jets&chart=globe',
        frames: 180,
        skips: 5,
        totalSkips: 5,
        by: 'shown',
        fps: 52.4,
        hz: 120,
        slowFrames: 6,
        handoverUsualMs: 2.2,
        handoverMaxMs: 6.4,
        frameWorkUsualMs: 5.5,
        frameWorkMaxMs: 11.2,
        intervalP95Ms: 24.8,
        intervalWorstMs: 33.4,
        shownLatencyMs: 8.1,
        maxShownLateMs: 19.7,
        primaryAction: 'drag',
        actions: ['drag', 'slide'],
        causes: { 'shown-held': 4, 'shown-lost': 1 },
        slowNotes: ['fluidStep', 'texSubImage2D'],
        topStages: [
          { name: 'fluidStep', ms: 7.4 },
          { name: 'sphereDraw', ms: 3.1 },
        ],
        skipEvents: [
          { tRelMs: 420, kinds: ['shown-held'], handedMs: 5.2, shownMs: 19.7, clockMs: 33.4, refreshes: 2, cause: 'shown-held' },
        ],
        trace: [
          { op: 'drag', t: 100, dt: 320, x0: 0.4, y0: 0.5, x1: 0.7, y1: 0.3, flick: true, ptr: 'touch' },
          { op: 'slide', t: 500, dt: 200, cutId: 'c1', param: 'length', from: 1.2, to: 2.1 },
        ],
        device: {
          deviceClass: 'phone',
          touch: true,
          model: 'Pixel 9 Pro XL',
          platform: 'Android',
          platformVersion: '17',
          ua: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
          dpr: 3,
          vp: '412x915',
          gpu: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)',
        },
      },
    ],
  };

  const res2 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(batchPayload),
  });
  assert.equal(res2.status, 200);
  const j2 = await res2.json();
  assert.equal(j2.ok, true);
  assert.equal(j2.inserted, 2);
  assert.deepEqual(j2.ids, [2, 3]);

  // Rename Pixel device via PATCH /api/devices/:deviceId
  const patchRes = await callApi(worker, env, '/api/devices/dev_pixel9', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ alias: 'Yaroslav Pixel 9' }),
  });
  assert.equal(patchRes.status, 200);
  assert.deepEqual(await patchRes.json(), {
    ok: true,
    deviceId: 'dev_pixel9',
    alias: 'Yaroslav Pixel 9',
  });

  // Ingest another episode for dev_pixel9 and confirm alias is preserved!
  const res3 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ts: now - 10_000,
      deviceId: 'dev_pixel9',
      sessionId: 'ses_pixel_1',
      host: 'localhost:8080',
      app: 'simple',
      sig: '2222',
      print: 'commas',
      chart: 'disc',
      frames: 120,
      skips: 0,
      actions: ['zoom'],
    }),
  });
  assert.equal(res3.status, 200);

  // Verify episode #3 details & reproUrls (* -> %2A on Spacesheep)
  const ep3Res = await callApi(worker, env, '/api/episodes/3');
  assert.equal(ep3Res.status, 200);
  const ep3 = await ep3Res.json();
  assert.equal(ep3.id, 3);
  assert.equal(ep3.deviceLabel, 'Yaroslav Pixel 9');
  assert.equal(ep3.os, 'Android 17');
  assert.equal(ep3.browser, 'Chrome');
  assert.equal(ep3.host, 'spacesheep');
  assert.equal(ep3.startUrlHash, 'k=*432&print=jets&chart=globe');
  assert.equal(
    ep3.reproUrls.githubPages,
    'https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html#k=*432&print=jets&chart=globe&repro=3'
  );
  assert.equal(
    ep3.reproUrls.spacesheep,
    'https://spacesheep.dev/@yaroslavvb/fenchel-nielsen#k=%2A432&print=jets&chart=globe&repro=3'
  );
  assert.ok(Array.isArray(ep3.reproSteps) && ep3.reproSteps.length >= 4);
  assert.equal(ep3.trace.length, 2);
  assert.equal(ep3.topStages[0].name, 'fluidStep');

  // Verify ?format=md on episode #3
  const mdRes = await callApi(worker, env, '/api/episodes/3?format=md');
  assert.equal(mdRes.status, 200);
  assert.match(mdRes.headers.get('content-type'), /text\/markdown/);
  const mdText = await mdRes.text();
  assert.match(mdText, /# Episode #3/);
  assert.match(mdText, /repro-episode\.mjs 3/);
  assert.match(mdText, /k=%2A432&print=jets&chart=globe&repro=3/);
  assert.match(mdText, /fluidStep/);

  // Clear alias back to autoName
  const clearAliasRes = await callApi(worker, env, '/api/devices/dev_pixel9', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ alias: '' }),
  });
  assert.equal(clearAliasRes.status, 200);
  assert.deepEqual(await clearAliasRes.json(), {
    ok: true,
    deviceId: 'dev_pixel9',
    alias: '',
  });
  const ep3AfterClear = await (await callApi(worker, env, '/api/episodes/3')).json();
  assert.match(ep3AfterClear.deviceLabel, /Pixel 9 Pro XL/);

  // Verify episode #4 (app: 'simple') uses fenchel-nielsen-simple.html
  const ep4 = await (await callApi(worker, env, '/api/episodes/4')).json();
  assert.equal(ep4.app, 'simple');
  assert.match(ep4.reproUrls.githubPages, /fenchel-nielsen-simple\.html#repro=4$/);

  // Verify legacy episode #1 got auto-named as iPadOS Safari & host github-pages
  const ep1Res = await callApi(worker, env, '/api/episodes/1');
  const ep1 = await ep1Res.json();
  assert.equal(ep1.host, 'github-pages');
  assert.equal(ep1.handoverMaxMs, 14.8);
  assert.equal(ep1.os, 'iPadOS');
  assert.equal(ep1.browser, 'Safari');
  assert.match(ep1.deviceLabel, /iPadOS/);
});

test('GET /api/summary, /api/episodes, /reports, and /api/export filtering & aggregation', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);

  await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        {
          ts: now - 10 * 24 * 3600 * 1000, // 10 days ago (outside 7d window)
          deviceId: 'dev_old',
          sessionId: 'ses_old',
          host: 'github-pages',
          sig: '3333',
          print: 'commas',
          chart: 'disc',
          frames: 300,
          skips: 1,
          handoverMaxMs: 9.2,
          actions: ['drag'],
        },
        {
          ts: now - 20 * 60 * 1000, // 20m ago
          deviceId: 'dev_m5',
          sessionId: 'ses_m5',
          host: 'local',
          app: 'cut',
          sig: '*432',
          kind: 'K',
          print: 'jets',
          chart: 'globe',
          frames: 600,
          skips: 0,
          fps: 60,
          hz: 60,
          handoverMaxMs: 2.1,
          frameWorkMaxMs: 3.3,
          intervalWorstMs: 17.0,
          actions: ['play'],
          device: { deviceClass: 'desktop', os: 'macOS', browser: 'Safari', gpu: 'Apple M5 Max' },
        },
        {
          ts: now - 5 * 60 * 1000, // 5m ago
          deviceId: 'dev_m5',
          sessionId: 'ses_m5',
          host: 'github-pages',
          app: 'cut',
          sig: '*432',
          kind: 'K',
          print: 'jets',
          chart: 'globe',
          frames: 120,
          skips: 4,
          fps: 55,
          hz: 60,
          handoverMaxMs: 18.4,
          frameWorkMaxMs: 12.1,
          intervalWorstMs: 33.6,
          actions: ['drag', 'zoom'],
          causes: { handover: 4 },
          topStages: [{ name: 'jetsDraw', ms: 9.8 }],
          device: { deviceClass: 'desktop', os: 'macOS', browser: 'Safari', gpu: 'Apple M5 Max' },
        },
      ],
    }),
  });

  // Default 7d summary excludes 10-day-old episode
  const sumRes = await callApi(worker, env, '/api/summary?window=7d');
  assert.equal(sumRes.status, 200);
  const sum = await sumRes.json();
  assert.equal(sum.window, '7d');
  assert.equal(sum.kpis.totalEpisodes, 2);
  assert.equal(sum.kpis.skippedEpisodes, 1);
  assert.equal(sum.kpis.smoothEpisodes, 1);
  assert.equal(sum.kpis.totalSkips, 4);
  assert.equal(sum.kpis.totalFrames, 720);
  assert.equal(sum.kpis.worstHandoverMs, 18.4);
  assert.equal(sum.kpis.worstFrameWorkMs, 12.1);
  assert.equal(sum.kpis.worstIntervalMs, 33.6);
  assert.equal(sum.kpis.activeDevices, 1);
  assert.equal(sum.kpis.activeSessions, 1);

  const tlEpisodes = sum.timeline.reduce((a, b) => a + b.episodes, 0);
  const tlSkips = sum.timeline.reduce((a, b) => a + b.skips, 0);
  assert.equal(tlEpisodes, 2);
  assert.equal(tlSkips, 4);
  assert.ok(sum.byCombo.length >= 1);
  assert.ok(sum.byAction.some((a) => a.action === 'zoom' && a.skips === 4));
  assert.ok(sum.byPrint.some((p) => p.print === 'jets' && p.skips === 4));
  assert.ok(sum.byOrbifold.some((o) => o.sig === '*432' && o.skips === 4));
  assert.equal(sum.sessions.length, 1);
  assert.equal(sum.sessions[0].steps.length, 2);

  // window=all includes all 3 episodes
  const allSum = await (await callApi(worker, env, '/api/summary?window=all')).json();
  assert.equal(allSum.kpis.totalEpisodes, 3);
  assert.equal(allSum.kpis.totalSkips, 5);

  // Filtering by device keeps all devices in summary.devices for UI pills
  const devFiltered = await (await callApi(worker, env, '/api/summary?window=all&device=dev_m5')).json();
  assert.equal(devFiltered.kpis.totalEpisodes, 2);
  assert.equal(devFiltered.devices.length, 2);

  // Action filter matches non-primary action 'zoom'
  const epActionRes = await (await callApi(worker, env, '/api/episodes?action=zoom&onlySkips=1')).json();
  assert.equal(epActionRes.total, 1);
  assert.equal(epActionRes.episodes[0].skips, 4);

  // Sort by delay and check legacy /reports
  const reportsRes = await (await callApi(worker, env, '/reports?sort=delay&limit=2')).json();
  assert.equal(reportsRes.total, 3);
  assert.equal(reportsRes.totalSkips, 5);
  assert.equal(reportsRes.recent.length, 2);
  assert.equal(reportsRes.recent[0].intervalWorstMs, 33.6);
  assert.ok(Array.isArray(reportsRes.byView));

  // Bucket filter
  const bFrom = now - 10 * 60 * 1000;
  const bTo = now;
  const bucketRes = await (
    await callApi(worker, env, `/api/episodes?bucketFrom=${bFrom}&bucketTo=${bTo}`)
  ).json();
  assert.equal(bucketRes.total, 1);
  assert.equal(bucketRes.episodes[0].skips, 4);

  // Exports: csv, md, json
  const csvRes = await callApi(worker, env, '/api/export?format=csv&window=all');
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-type'), /text\/csv/);
  const csvText = await csvRes.text();
  assert.match(csvText, /,drag\|zoom,/);
  assert.match(csvText, /,github-pages,cut,/);

  const mdExport = await callApi(worker, env, '/api/export?format=md&window=all');
  assert.equal(mdExport.status, 200);
  assert.match(mdExport.headers.get('content-type'), /text\/markdown/);
  const mdExportText = await mdExport.text();
  assert.match(mdExportText, /Fenchel–Nielsen Telemetry Perf Brief/);
  assert.match(mdExportText, /\*432/);
});

test('DELETE /api/episodes requires confirm=1, removes orphans, and updates device counts', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);

  await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        { ts: now - 5000, deviceId: 'dev_a', deviceName: 'Alpha', skips: 2, frames: 60 },
        { ts: now - 1000, deviceId: 'dev_a', deviceName: 'Alpha', skips: 3, frames: 60 },
        { ts: now - 2000, deviceId: 'dev_b', deviceName: 'Beta', skips: 1, frames: 60 },
      ],
    }),
  });

  // Missing confirm=1 -> 400
  const unconfirmed = await callApi(worker, env, '/api/episodes', { method: 'DELETE' });
  assert.equal(unconfirmed.status, 400);

  // Delete single episode #1
  const delOne = await callApi(worker, env, '/api/episodes?confirm=1&id=1', { method: 'DELETE' });
  assert.equal(delOne.status, 200);
  assert.deepEqual(await delOne.json(), { ok: true, deleted: 1, orphanedDevicesRemoved: 0 });

  const sumAfterOne = await (await callApi(worker, env, '/api/summary')).json();
  const devA = sumAfterOne.devices.find((d) => d.deviceId === 'dev_a');
  assert.equal(devA.totalEpisodes, 1);
  assert.equal(devA.totalSkips, 3);

  // Delete by deviceName='Beta' -> removes dev_b orphan
  const delBeta = await callApi(worker, env, '/api/episodes?confirm=1&deviceName=Beta', { method: 'DELETE' });
  assert.equal(delBeta.status, 200);
  assert.deepEqual(await delBeta.json(), { ok: true, deleted: 1, orphanedDevicesRemoved: 1 });

  const healthMid = await (await callApi(worker, env, '/api/health')).json();
  assert.equal(healthMid.episodes, 1);
  assert.equal(healthMid.devices, 1);

  // Delete all remaining
  const delAll = await callApi(worker, env, '/api/episodes?confirm=1', { method: 'DELETE' });
  assert.deepEqual(await delAll.json(), { ok: true, deleted: 1, orphanedDevicesRemoved: 1 });

  const healthEnd = await (await callApi(worker, env, '/api/health')).json();
  assert.equal(healthEnd.episodes, 0);
  assert.equal(healthEnd.devices, 0);
});

test('PATCH /api/devices/:id and GET /api/episodes/:id error cases + ASSETS fallback', async () => {
  const { worker, env } = makeTestEnv(1796600000000, {
    ASSETS: {
      async fetch(req) {
        return new Response(`asset:${new URL(req.url).pathname}`, { status: 200 });
      },
    },
  });

  // Unknown episode / device
  assert.equal((await callApi(worker, env, '/api/episodes/abc')).status, 400);
  assert.equal((await callApi(worker, env, '/api/episodes/999')).status, 404);
  assert.equal(
    (
      await callApi(worker, env, '/api/devices/missing', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alias: 'Test' }),
      })
    ).status,
    404
  );

  // Non-API path delegates to env.ASSETS
  const assetRes = await callApi(worker, env, '/');
  assert.equal(assetRes.status, 200);
  assert.equal(await assetRes.text(), 'asset:/');

  // Without ASSETS, non-API path returns 404 JSON
  const { worker: noAssetWorker, env: noAssetEnv } = makeTestEnv();
  const notFoundRes = await callApi(noAssetWorker, noAssetEnv, '/unknown');
  assert.equal(notFoundRes.status, 404);
  assert.equal((await notFoundRes.json()).ok, false);
});

test('GET /agent.json, /agent.md, /llms.txt, and /api/agent machine-readable optimization endpoints', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);

  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        {
          ts: now - 30_000,
          deviceId: 'dev_pixel10',
          deviceName: 'Pixel 10 Pro XL',
          host: 'github-pages',
          app: 'cut',
          sig: '3333',
          kind: 'H',
          print: 'jets',
          chart: 'disc',
          mode: 'pan',
          startUrlHash: '#k=3333&print=jets',
          frames: 240,
          skips: 11,
          fps: 52.4,
          hz: 120,
          handoverMaxMs: 22.1,
          frameWorkMaxMs: 31.4,
          intervalWorstMs: 41.7,
          maxShownLateMs: 35.0,
          actions: ['drag'],
          causes: { 'shown-held': 9, handover: 2 },
          topStages: [{ name: 'fluid.advect', ms: 18.2 }],
          skipEvents: [{ tRelMs: 900, kinds: ['held'], shownMs: 35.0, cause: 'fluid.advect 18.2 ms' }],
          trace: [{ op: 'drag', t: 200, dt: 400, x0: 0.2, y0: 0.5, x1: 0.8, y1: 0.5 }],
        },
        {
          ts: now - 20_000,
          deviceId: 'dev_ipad_m1',
          deviceName: 'iPad Pro M1',
          host: 'spacesheep',
          app: 'cut',
          sig: '*432',
          kind: 'S',
          print: 'kagome',
          chart: 'globe',
          mode: 'pan',
          startUrlHash: '#k=*432&print=kagome',
          frames: 180,
          skips: 0,
          fps: 60,
          hz: 120,
          actions: ['play'],
        },
      ],
    }),
  });
  assert.equal(ingest.status, 200);

  // /agent.json
  const agentRes = await callApi(worker, env, '/agent.json');
  assert.equal(agentRes.status, 200);
  assert.equal(agentRes.headers.get('access-control-allow-origin'), '*');
  assert.equal(agentRes.headers.get('cache-control'), 'no-store');
  assert.match(agentRes.headers.get('content-type'), /application\/json/);

  const rep = await agentRes.json();
  assert.equal(rep.schemaVersion, '4.0');
  assert.equal(rep.service.endpoints.agentJson, 'https://fn-telemetry.test/agent.json');
  assert.ok(rep.service.metricDefinitions.handoverMaxMs);
  assert.equal(rep.kpis.totalEpisodes, 2);
  assert.equal(rep.kpis.skippedEpisodes, 1);
  assert.equal(rep.kpis.smoothEpisodes, 1);
  assert.equal(rep.kpis.totalSkips, 11);
  assert.equal(rep.devices.length, 2);
  assert.ok(rep.breakdowns.byPrint.length >= 2);
  assert.equal(rep.hotspots[0].sig, '3333');
  assert.equal(rep.hotspots[0].skips, 11);
  assert.ok(rep.hotspots[0].repro.githubPagesUrl.includes('repro=1'));
  assert.equal(rep.worstEpisodes.length, 1);
  assert.equal(rep.worstEpisodes[0].id, 1);
  assert.equal(rep.worstEpisodes[0].trace.length, 1);
  assert.equal(rep.worstEpisodes[0].skipEvents.length, 1);
  assert.ok(rep.worstEpisodes[0].reproSteps.length >= 1);
  assert.equal(rep.recentSkippedEpisodes.length, 1);

  // ?deviceMatch=Pixel&top=5 substring filter
  const pixRes = await callApi(worker, env, '/agent.json?deviceMatch=Pixel&top=5');
  assert.equal(pixRes.status, 200);
  const pixRep = await pixRes.json();
  assert.equal(pixRep.filters.deviceMatch, 'Pixel');
  assert.equal(pixRep.filters.top, 5);
  assert.equal(pixRep.kpis.totalEpisodes, 1);
  assert.equal(pixRep.kpis.totalSkips, 11);
  assert.equal(pixRep.worstEpisodes[0].device.label, 'Pixel 10 Pro XL');

  // /agent.md, /llms.txt, /api/agent?format=md
  for (const mdPath of ['/agent.md', '/llms.txt', '/api/agent?format=md']) {
    const mdRes = await callApi(worker, env, mdPath);
    assert.equal(mdRes.status, 200);
    assert.match(mdRes.headers.get('content-type'), /text\/markdown/);
    assert.equal(mdRes.headers.get('cache-control'), 'no-store');
    const txt = await mdRes.text();
    assert.match(txt, /# Fenchel–Nielsen Agent Performance Report/);
    assert.match(txt, /Pixel 10 Pro XL/);
    assert.match(txt, /repro-episode\.mjs 1/);
  }
});

test('v2 troubleshooting metrics: pops, nearMissPops, tierEvents, filters, sorts, exports, and v1->v2 migration', async () => {
  const MIGRATION_SQL = fs.readFileSync(
    path.join(__dirname, '..', 'migrations', '001_troubleshooting_metrics.sql'),
    'utf8'
  );
  const { worker, env, now } = makeTestEnv();

  // Episode 1: smooth 0 skips, 2 pops, 1 tier shift, sharp->soft
  const r1 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 30_000,
      durationMs: 4200,
      sessionId: 'ses_v2_a',
      buildId: 'abc1234@20261207-0900',
      markFace: '60 fps · 120 Hz · 0 skips',
      sig: '*432',
      kind: 'H',
      print: 'jets',
      chart: 'uhp',
      mode: 'toy',
      tier: 1,
      tierMin: 0,
      tierMax: 1,
      tierChanges: 1,
      tierEvents: [
        { tRelMs: 1100, kind: 'tier', fromTier: 0, toTier: 1, reason: 'auto-step-down', drsScale: 0.75 },
      ],
      frames: 240,
      skips: 0,
      pops: 2,
      totalPops: 2,
      popReadbacks: 18,
      maxPopScore: 0.34,
      fidGrade: 'soft',
      fidWorstGrade: 'soft',
      fidPpt: 1.92,
      fidWorstPpt: 2.15,
      simRes: 256,
      dyeRes: 512,
      drsScale: 0.75,
      canvasPx: '1280x960',
      displayFilter: 'bilinear',
      bloomLevels: 3,
      popEvents: [
        { tRelMs: 1140, kind: 'tier-change', score: 0.34, thresh: 0.14, dL: 0.08, dHF: 0.19, dFine: 0.27, speedPx: 12.4, ppt: 2.15 },
      ],
      nearMissPops: [
        { tRelMs: 2500, kind: 'quality-switch', score: 0.11, thresh: 0.12, dL: 0.02, dHF: 0.06, dFine: 0.09, speedPx: 8.1, ppt: 1.92, reason: 'below-threshold' },
      ],
      diagnostics: { longTaskCount: 1, longTaskMaxMs: 24.5, errorCount: 0, pacer: { paceHz: 60, div: 2 } },
      device: { deviceId: 'dev_ipad_v2', os: 'iPadOS', browser: 'Chrome', vp: '1024x1366', dpr: 2 },
    }),
  });
  assert.equal(r1.status, 200);

  // Episode 2: skips only, blurry, 0 pops, 0 tier shifts
  const r2 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 10_000,
      durationMs: 2100,
      sessionId: 'ses_v2_a',
      sig: '3333',
      kind: 'H',
      print: 'kagome',
      chart: 'disc',
      tier: 2,
      frames: 120,
      skips: 4,
      pops: 0,
      maxPopScore: 0.09,
      fidGrade: 'blurry',
      fidWorstGrade: 'blurry',
      fidPpt: 3.1,
      fidWorstPpt: 3.4,
      device: { deviceId: 'dev_ipad_v2', os: 'iPadOS', browser: 'Chrome', vp: '1024x1366', dpr: 2 },
    }),
  });
  assert.equal(r2.status, 200);

  const health = await (await callApi(worker, env, '/api/health')).json();
  assert.equal(health.schemaVersion, 4);
  assert.equal(health.episodes, 2);
  assert.equal(health.pops, 2);

  const sum = await (await callApi(worker, env, '/api/summary')).json();
  assert.equal(sum.kpis.totalPops, 2);
  assert.equal(sum.kpis.poppedEpisodes, 1);
  assert.equal(sum.kpis.totalTierChanges, 1);
  assert.equal(sum.kpis.tierChangedEpisodes, 1);
  assert.equal(sum.kpis.softEpisodes, 1);
  assert.equal(sum.kpis.blurryEpisodes, 1);
  assert.equal(sum.kpis.totalPopReadbacks, 18);
  assert.equal(sum.kpis.maxPopScore, 0.34);

  // Filters
  const onlyPops = await (await callApi(worker, env, '/api/episodes?onlyPops=1')).json();
  assert.equal(onlyPops.total, 1);
  assert.equal(onlyPops.episodes[0].buildId, 'abc1234@20261207-0900');
  assert.equal(onlyPops.episodes[0].nearMissPops.length, 1);
  assert.equal(onlyPops.episodes[0].tierEvents.length, 1);

  const onlyTiers = await (await callApi(worker, env, '/api/episodes?onlyTierChanges=1')).json();
  assert.equal(onlyTiers.total, 1);
  assert.equal(onlyTiers.episodes[0].tierChanges, 1);

  const onlyBlurry = await (await callApi(worker, env, '/api/episodes?onlyBlurry=1')).json();
  assert.equal(onlyBlurry.total, 2);

  const onlyIssues = await (await callApi(worker, env, '/api/episodes?onlyIssues=1')).json();
  assert.equal(onlyIssues.total, 2);

  // Sorts
  const byPops = await (await callApi(worker, env, '/api/episodes?sort=pops')).json();
  assert.equal(byPops.episodes[0].pops, 2);
  const byPopScore = await (await callApi(worker, env, '/api/episodes?sort=popscore')).json();
  assert.equal(byPopScore.episodes[0].maxPopScore, 0.34);
  const byTierChanges = await (await callApi(worker, env, '/api/episodes?sort=tierchanges')).json();
  assert.equal(byTierChanges.episodes[0].tierChanges, 1);

  // CSV + Markdown export + /agent.md
  const csvTxt = await (await callApi(worker, env, '/api/export?format=csv')).text();
  assert.match(csvTxt, /buildId/);
  assert.match(csvTxt, /maxPopScore/);
  assert.match(csvTxt, /abc1234@20261207-0900/);
  const mdTxt = await (await callApi(worker, env, '/api/export?format=md')).text();
  assert.match(mdTxt, /# Fenchel–Nielsen Telemetry Perf Brief/);
  const agentMdTxt = await (await callApi(worker, env, '/agent.md')).text();
  assert.match(agentMdTxt, /Pops & Quality/);

  // Migration on legacy v1 schema (exact HEAD schema.sql before migration 001)
  const v1Sqlite = new DatabaseSync(':memory:');
  v1Sqlite.exec(`
    CREATE TABLE devices (
      device_id TEXT PRIMARY KEY,
      alias TEXT,
      auto_name TEXT,
      device_class TEXT,
      os TEXT,
      browser TEXT,
      gpu TEXT,
      vp TEXT,
      dpr REAL,
      first_seen INTEGER,
      last_seen INTEGER,
      episode_count INTEGER DEFAULT 0,
      total_skips INTEGER DEFAULT 0
    );
    CREATE TABLE episodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      received_at INTEGER NOT NULL,
      duration_ms INTEGER DEFAULT 0,
      session_id TEXT,
      device_id TEXT,
      device_name TEXT,
      host TEXT,
      origin TEXT,
      app TEXT,
      reason TEXT,
      sig TEXT,
      kind TEXT,
      print TEXT,
      chart TEXT,
      mode TEXT,
      jets_look TEXT,
      zoom REAL DEFAULT 1,
      tier INTEGER DEFAULT 0,
      toy INTEGER DEFAULT 0,
      decomposing INTEGER DEFAULT 0,
      playing INTEGER DEFAULT 0,
      start_url_hash TEXT,
      url_hash TEXT,
      frames INTEGER DEFAULT 0,
      skips INTEGER DEFAULT 0,
      total_skips INTEGER DEFAULT 0,
      by_method TEXT,
      fps REAL DEFAULT 0,
      hz INTEGER DEFAULT 60,
      slow_frames INTEGER DEFAULT 0,
      handover_usual_ms REAL DEFAULT 0,
      handover_max_ms REAL DEFAULT 0,
      frame_work_usual_ms REAL DEFAULT 0,
      frame_work_max_ms REAL DEFAULT 0,
      interval_p50_ms REAL DEFAULT 0,
      interval_p95_ms REAL DEFAULT 0,
      interval_p99_ms REAL DEFAULT 0,
      interval_worst_ms REAL DEFAULT 0,
      shown_latency_ms REAL DEFAULT 0,
      max_shown_late_ms REAL DEFAULT 0,
      primary_action TEXT,
      actions_json TEXT,
      causes_json TEXT,
      slow_notes_json TEXT,
      top_stages_json TEXT,
      skip_events_json TEXT,
      trace_json TEXT,
      device_json TEXT
    );
  `);
  v1Sqlite.exec(MIGRATION_SQL);
  const MIGRATION_002_SQL = fs.readFileSync(
    path.join(__dirname, '..', 'migrations', '002_ghosting_and_anomalies.sql'),
    'utf8'
  );
  v1Sqlite.exec(MIGRATION_002_SQL);
  const migEnv = { DB: createD1Adapter(v1Sqlite) };
  const migWorker = createWorkerHandler({ now: () => now });
  const migPost = await callApi(migWorker, migEnv, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      skips: 0,
      pops: 1,
      frames: 60,
      fidWorstGrade: 'soft',
      buildId: 'mig-test',
      ghostMax: 0.85,
      ghostGrade: 'severe',
      ghostStepPx: 11.2,
      ghostCopies: 3.3,
      mprtBlurPx: 11.2,
      scrollVelPx: 672,
      shutterCoveredPct: 0,
      imgSharpness: 1.05,
      centerSharpness: 0.03,
      edgeSharpness: 0.09,
      centerBlurRatio: 0.33,
      lumaMean: 0.45,
      lumaStd: 0.21,
      flatFrac: 0.22,
      whiteFrac: 0.04,
      blackFrac: 0.06,
      seamScore: 0.01,
      blankFrames: 1,
      viewSwitchMs: 165,
      anomalies: [
        { tRelMs: 1200, kind: 'severe-ghosting', severity: 'medium', ghostMax: 0.85, stepPx: 11.2 },
      ],
    }),
  });
  assert.equal(migPost.status, 200);
  const migHealth = await (await callApi(migWorker, migEnv, '/api/health')).json();
  assert.equal(migHealth.schemaVersion, 4);
  assert.equal(migHealth.pops, 1);
  assert.equal(migHealth.anomalies, 1);
  assert.equal(migHealth.severeGhostOps, 1);
});

test('v3 ghosting, spatial quality, visual anomalies roundtrip, filters, sorts, and exports', async () => {
  const { worker, env, now } = makeTestEnv();

  // Ep A: severe scroll ghosting + center-pixelated + white-swath + simPpt
  const rA = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 25_000,
      durationMs: 3200,
      sig: '*432',
      kind: 'S',
      print: 'jets',
      chart: 'globe',
      frames: 180,
      skips: 0,
      pops: 0,
      fidGrade: 'sharp',
      fidWorstGrade: 'sharp',
      fidPpt: 1.15,
      fidWorstPpt: 1.28,
      fidelity: { grade: 'sharp', worstGrade: 'sharp', ppt: 1.15, worstPpt: 1.28, simPpt: 3.45 },
      ghostMax: 0.94,
      ghostGrade: 'severe',
      ghostStepPx: 13.5,
      ghostCopies: 3.6,
      mprtBlurPx: 13.5,
      scrollVelPx: 810,
      shutterCoveredPct: 12,
      imgSharpness: 1.22,
      centerSharpness: 0.025,
      edgeSharpness: 0.088,
      centerBlurRatio: 0.28,
      lumaMean: 0.56,
      lumaStd: 0.24,
      flatFrac: 0.31,
      whiteFrac: 0.29,
      blackFrac: 0.04,
      seamScore: 0.19,
      blankFrames: 0,
      viewSwitchMs: 175,
      anomalies: [
        { tRelMs: 420, kind: 'center-pixelated', severity: 'medium', centerBlurRatio: 0.28, simPpt: 3.45 },
        { tRelMs: 910, kind: 'severe-ghosting', severity: 'medium', ghostMax: 0.94, stepPx: 13.5 },
      ],
      device: { deviceId: 'dev_m5_v3', os: 'macOS', browser: 'Chrome', vp: '1512x982', dpr: 2 },
    }),
  });
  assert.equal(rA.status, 200);

  // Ep B: smooth non-fluid with mild ghosting & 0 anomalies
  const rB = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 10_000,
      durationMs: 1500,
      sig: 'o',
      kind: 'E',
      print: 'chain',
      chart: 'plane',
      frames: 90,
      skips: 0,
      pops: 0,
      fidGrade: 'sharp',
      fidWorstGrade: 'sharp',
      ghostMax: 0.12,
      ghostGrade: 'none',
      ghostStepPx: 1.4,
      ghostCopies: 1,
      device: { deviceId: 'dev_m5_v3', os: 'macOS', browser: 'Chrome', vp: '1512x982', dpr: 2 },
    }),
  });
  assert.equal(rB.status, 200);

  const byGhost = await (await callApi(worker, env, '/api/episodes?onlyGhosting=1&sort=ghost')).json();
  assert.equal(byGhost.total, 1);
  const ep = byGhost.episodes[0];
  assert.equal(ep.ghostMax, 0.94);
  assert.equal(ep.ghostGrade, 'severe');
  assert.equal(ep.ghostStepPx, 13.5);
  assert.equal(ep.ghostCopies, 3.6);
  assert.equal(ep.mprtBlurPx, 13.5);
  assert.equal(ep.scrollVelPx, 810);
  assert.equal(ep.shutterCoveredPct, 12);
  assert.equal(ep.simPpt, 3.45);
  assert.equal(ep.centerBlurRatio, 0.28);
  assert.equal(ep.seamScore, 0.19);
  assert.equal(ep.viewSwitchMs, 175);
  assert.equal(ep.anomalyCount, 2);
  assert.equal(ep.anomalies.length, 2);

  const byAnom = await (await callApi(worker, env, '/api/episodes?onlyAnomalies=1&sort=anomalies')).json();
  assert.equal(byAnom.total, 1);
  assert.equal(byAnom.episodes[0].sig, '*432');

  const onlyIssues = await (await callApi(worker, env, '/api/episodes?onlyIssues=1')).json();
  assert.equal(onlyIssues.total, 1);

  const sum = await (await callApi(worker, env, '/api/summary')).json();
  assert.equal(sum.kpis.ghostedEpisodes, 1);
  assert.equal(sum.kpis.severeGhostEpisodes, 1);
  assert.equal(sum.kpis.anomalyEpisodes, 1);
  assert.equal(sum.kpis.totalAnomalies, 2);
  assert.equal(sum.kpis.maxGhostScore, 0.94);
  assert.equal(sum.kpis.worstCenterBlurRatio, 0.28);
  assert.equal(sum.kpis.anomalyKinds['center-pixelated'], 1);

  const agentRep = await (await callApi(worker, env, '/agent.json')).json();
  assert.equal(agentRep.schemaVersion, '4.0');
  assert.ok(agentRep.service.metricDefinitions.ghostMax);
  assert.ok(agentRep.service.metricDefinitions.anomalyCount);
  assert.equal(agentRep.worstGhostEpisodes.length, 1);
  assert.equal(agentRep.recentAnomalyEpisodes.length, 1);

  const agentMd = await (await callApi(worker, env, '/agent.md')).text();
  assert.match(agentMd, /Ghosting & Anomalies/);

  const csv = await (await callApi(worker, env, '/api/export?format=csv')).text();
  assert.match(csv, /ghostMax,ghostGrade,ghostStepPx,ghostCopies,imgSharpness,centerBlurRatio,blankFrames,viewSwitchMs,anomalyCount/);
});

test('Schema v4: per-swipe ingest, legacy trace backfill idempotency, /api/swipes, /api/swipes/corpus, and cascade delete', async () => {
  const now = 1796600000000;
  const { sqlite, worker, env } = makeTestEnv(now);
  const backfillSql = fs.readFileSync(
    path.join(__dirname, '..', 'migrations', '003_backfill_swipes.sql'),
    'utf8'
  );

  // 1. Ingest v4 episode with structured swipes[]
  const ingestV4 = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 5000,
      episodeStartTs: now - 7000,
      durationMs: 2000,
      sig: '*∞∞∞',
      kind: 'H',
      print: 'jets',
      chart: 'disc',
      frames: 120,
      skips: 2,
      pops: 0,
      device: { deviceId: 'dev_pixel10', os: 'Android 17', browser: 'Chrome', deviceClass: 'phone', touch: true },
      swipes: [
        {
          op: 'drag',
          target: 'pattern',
          t: 200,
          dt: 85,
          coastMs: 420,
          x0: 0.5,
          y0: 0.75,
          x1: 0.52,
          y1: 0.35,
          dist: 0.4,
          pathLen: 0.42,
          straightness: 0.952,
          angleDeg: 273,
          dir: 'vert',
          flick: true,
          ptr: 'touch',
          fingers: 1,
          vMean: 4.706,
          vRelease: 3.1,
          vPeakPx: 2400,
          stepMaxPx: 42,
          frames: 30,
          skips: 2,
          pops: 0,
          tierChanges: 1,
          ghostMax: 0.35,
          firstFrameMs: 2.1,
          handedMaxMs: 7.4,
          surrogate: true,
        },
        {
          op: 'drag',
          target: 'pattern',
          t: 900,
          dt: 110,
          coastMs: 250,
          x0: 0.2,
          y0: 0.6,
          x1: 0.55,
          y1: 0.58,
          flick: false,
          ptr: 'mouse',
          fingers: 1,
          frames: 18,
          skips: 0,
          pops: 1,
          handedMaxMs: 3.2,
          surrogate: false,
        },
      ],
    }),
  });
  assert.equal(ingestV4.status, 200);
  const v4Json = await ingestV4.json();
  assert.equal(v4Json.inserted, 1);
  assert.equal(v4Json.swipesInserted, 2);

  // 2. Legacy episode with trace_json only inserted straight into SQLite to verify backfill SQL + idempotency
  const legacyRes = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    body: JSON.stringify({
      ts: now - 12000,
      episodeStartTs: now - 13500,
      durationMs: 1500,
      sig: '3333',
      kind: 'H',
      print: 'jets',
      chart: 'disc',
      frames: 60,
      skips: 1,
      device: { deviceId: 'dev_pixel10', os: 'Android 17', browser: 'Chrome', deviceClass: 'phone' },
      trace: [
        { op: 'drag', t: 100, dt: 95, x0: 0.4, y0: 0.7, x1: 0.6, y1: 0.3, flick: true, ptr: 'touch' },
      ],
    }),
  });
  assert.equal(legacyRes.status, 200);
  const legacyJson = await legacyRes.json();
  // Live legacy ingest already extracted 1 backfilled swipe!
  assert.equal(legacyJson.swipesInserted, 1);

  // Insert one raw historical SQLite row bypassing /api/ingest, then run backfill SQL twice for idempotency.
  sqlite.prepare(`
    INSERT INTO episodes (
      ts, received_at, episode_start_ts, duration_ms, device_id, sig, kind, print, chart, frames, skips, pops, trace_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    now - 20000,
    now - 20000,
    now - 21000,
    1000,
    'dev_pixel10',
    '*432',
    'S',
    'jets',
    'globe',
    45,
    3,
    1,
    JSON.stringify([{ op: 'drag', t: 150, dt: 90, x0: 0.3, y0: 0.8, x1: 0.3, y1: 0.4, flick: true, ptr: 'touch' }])
  );
  sqlite.exec(backfillSql);
  sqlite.exec(backfillSql); // second run must be an exact no-op
  const rowCnt = sqlite.prepare('SELECT COUNT(*) AS cnt FROM swipes').get();
  assert.equal(Number(rowCnt.cnt), 4);

  // 3. Verify /api/health, /api/swipes filters/quantiles, /api/swipes/corpus, /agent.json, /agent.md
  const health = await (await callApi(worker, env, '/api/health')).json();
  assert.equal(health.schemaVersion, 4);
  assert.equal(health.swipes, 4);

  const swRes = await (await callApi(worker, env, '/api/swipes?dir=vert&flick=1')).json();
  assert.equal(swRes.total, 3);
  assert.equal(swRes.flicks, 3);
  assert.equal(swRes.surrogateSwipes, 1);
  assert.equal(swRes.totalSkips, 6);
  assert.ok(swRes.quantiles.dtMs.p50 >= 85 && swRes.quantiles.dtMs.p50 <= 90);
  assert.ok(swRes.swipes[0].ts <= now - 5000, 'swipe ts should not exceed episode end ts');

  const corpus = await (await callApi(worker, env, '/api/swipes/corpus')).json();
  assert.equal(corpus.summary.totalSwipes, 4);
  assert.equal(corpus.summary.flickCount, 3);
  assert.ok(corpus.archetypes.length >= 2);
  assert.ok(corpus.combos.some((c) => c.sig === '*432' && c.skips === 3));

  const agentRep = await (await callApi(worker, env, '/agent.json')).json();
  assert.equal(agentRep.swipesSummary.totalSwipes, 4);
  assert.equal(agentRep.swipeCorpus.summary.totalSwipes, 4);
  const agentMd = await (await callApi(worker, env, '/agent.md')).text();
  assert.match(agentMd, /## Swipes & Corpus/);

  // 4. DELETE /api/episodes?confirm=1 removes orphaned swipes too
  const delRes = await callApi(worker, env, '/api/episodes?confirm=1&device=dev_pixel10', { method: 'DELETE' });
  assert.equal(delRes.status, 200);
  const afterDel = await (await callApi(worker, env, '/api/swipes')).json();
  assert.equal(afterDel.total, 0);
});

test('buildId filtering, skipBreakdown, gpuHotspots, byBuildId comparisons, and drag-cadence-jerk roundtrip', async () => {
  const now = 1796600000000;
  const { worker, env } = makeTestEnv(now);

  const ingest = await callApi(worker, env, '/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      episodes: [
        {
          ts: now - 40_000,
          buildId: '111aaaa',
          deviceId: 'dev_pixel10',
          deviceName: 'Pixel 10 Pro XL',
          sig: '*432',
          kind: 'S',
          print: 'jets',
          chart: 'globe',
          frames: 200,
          skips: 4,
          pops: 2,
          actions: ['drag'],
          skipEvents: [
            {
              tRelMs: 320,
              kinds: ['held'],
              shownMs: 12.4,
              refreshes: 2,
              cause: 'shown-held',
              phase: 'play',
              jsMs: 2.1,
              stage: 'fluid.advect',
              gpuMs: 14.8,
              fboPasses: 48,
              compiled: false,
              resChanged: false,
              tier: 1,
            },
          ],
          anomalies: [
            { tRelMs: 500, kind: 'drag-cadence-jerk', severity: 'medium', cv: 1.08, zeroFrac: 0.4, maxStepPx: 20, meanStepPx: 7.5, streak: 11 },
          ],
          diagnostics: {
            skipBreakdown: {
              cpuJs: 1,
              shaderCompile: 0,
              fboAlloc: 0,
              gpuBackpressure: 3,
              inputCadence: 1,
              displayExternal: 0,
            },
          },
          gpuMetrics: {
            gpuMsP50: 8.2,
            gpuMsP95: 14.8,
            gpuMsMax: 17.5,
            fboPassesMax: 48,
            drawCallsMax: 72,
            simRes: 192,
            dyeRes: 512,
            childActive: true,
            childRes: 256,
            cuspCount: 2,
            bloomLevels: 3,
            shutTaps: 6,
            compilesInEpisode: 0,
            fboAllocsInEpisode: 1,
            renderW: 1280,
            renderH: 960,
          },
        },
        {
          ts: now - 10_000,
          buildId: '222bbbb',
          deviceId: 'dev_m5',
          deviceName: 'Mac M5',
          sig: '3333',
          kind: 'H',
          print: 'kagome',
          chart: 'disc',
          frames: 300,
          skips: 1,
          pops: 0,
          actions: ['play'],
          diagnostics: {
            skipBreakdown: {
              cpuJs: 0,
              shaderCompile: 1,
              fboAlloc: 0,
              gpuBackpressure: 0,
              inputCadence: 0,
              displayExternal: 0,
            },
          },
          gpuMetrics: {
            gpuMsP50: 2.0,
            gpuMsP95: 3.4,
            gpuMsMax: 4.1,
            fboPassesMax: 12,
            drawCallsMax: 18,
            simRes: 0,
            dyeRes: 0,
            childActive: false,
            childRes: 0,
            cuspCount: 0,
            bloomLevels: 0,
            shutTaps: 0,
            compilesInEpisode: 1,
            fboAllocsInEpisode: 0,
            renderW: 1512,
            renderH: 982,
          },
        },
      ],
    }),
  });
  assert.equal(ingest.status, 200);

  // Unfiltered summary aggregates both builds
  const sumAll = await (await callApi(worker, env, '/api/summary')).json();
  assert.deepEqual(sumAll.skipBreakdown, {
    cpuJs: 1,
    shaderCompile: 1,
    fboAlloc: 0,
    gpuBackpressure: 3,
    inputCadence: 1,
    displayExternal: 0,
  });
  assert.equal(sumAll.byBuildId.length, 2);
  assert.equal(sumAll.availableBuilds.length, 2);
  assert.equal(sumAll.gpuHotspots.length, 2);
  assert.equal(sumAll.gpuHotspots[0].sig, '*432');
  assert.equal(sumAll.gpuHotspots[0].gpuMsP95, 14.8);
  assert.equal(sumAll.gpuHotspots[0].fboPassesMax, 48);

  // ?buildId=111aaaa filters summary, episodes, and agent, while keeping availableBuilds
  const sumB1 = await (await callApi(worker, env, '/api/summary?buildId=111aaaa')).json();
  assert.equal(sumB1.kpis.totalEpisodes, 1);
  assert.equal(sumB1.kpis.totalSkips, 4);
  assert.equal(sumB1.kpis.totalPops, 2);
  assert.equal(sumB1.skipBreakdown.gpuBackpressure, 3);
  assert.equal(sumB1.skipBreakdown.shaderCompile, 0);
  assert.equal(sumB1.byBuildId.length, 1);
  assert.equal(sumB1.availableBuilds.length, 2);

  const epB1 = await (await callApi(worker, env, '/api/episodes?buildId=111aaaa')).json();
  assert.equal(epB1.total, 1);
  assert.equal(epB1.episodes[0].buildId, '111aaaa');
  assert.equal(epB1.episodes[0].skipEvents[0].phase, 'play');
  assert.equal(epB1.episodes[0].skipEvents[0].gpuMs, 14.8);
  assert.equal(epB1.episodes[0].skipEvents[0].fboPasses, 48);
  assert.equal(epB1.episodes[0].gpuMetrics.gpuMsP95, 14.8);
  assert.equal(epB1.episodes[0].anomalies[0].kind, 'drag-cadence-jerk');
  assert.equal(epB1.episodes[0].anomalies[0].cv, 1.08);
  assert.equal(epB1.episodes[0].anomalies[0].streak, 11);

  const agentB1 = await (await callApi(worker, env, '/api/agent?buildId=111aaaa')).json();
  assert.equal(agentB1.filters.buildId, '111aaaa');
  assert.equal(agentB1.kpis.totalEpisodes, 1);
  assert.equal(agentB1.skipBreakdown.gpuBackpressure, 3);
  assert.equal(agentB1.gpuHotspots[0].fboPassesMax, 48);
  assert.equal(agentB1.byBuildId[0].buildId, '111aaaa');
  assert.equal(agentB1.byBuildId[0].pops, 2);

  const agentMd = await (await callApi(worker, env, '/agent.md')).text();
  assert.match(agentMd, /Skip Breakdown:/);
  assert.match(agentMd, /## By Build SHA/);
  assert.match(agentMd, /## Top GPU Hotspots/);
});
