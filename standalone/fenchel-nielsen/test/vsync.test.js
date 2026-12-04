import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor, syncMark, syncTitle, parseSyncConfig, createPresentationProbe, createFrameEndClock } from '../src/vsync.js';

const T = 1000 / 60;
/** n frames, one every `step` ms from t0; each ends `work` ms after it began, and (if lat) is shown lat ms after. */
function run(mon, t0, n, { step = T, hz = 60, div = 1, work = 3, lat = 0, stream = 'pattern' } = {}) {
  let s = -1, t = t0;
  for (let i = 0; i < n; i++, t += step) {
    s = mon.frame(stream, t, hz, div);
    mon.ended(s, t + work);
    if (lat) mon.presented(s, t + lat);
  }
  return { s, t: t - step };
}

test('frames on the beat are no skip; a frame clock that comes late is one', () => {
  const mon = createSyncMonitor();
  assert.equal(syncMark(mon.stats(), 0).rate, 'sync');
  const a = run(mon, 1000, 120);
  let st = mon.stats();
  assert.equal(st.frames, 119);
  assert.equal(st.skips, 0);
  assert.equal(st.by, 'clock');
  assert.deepEqual(syncMark(st, a.t), { dot: 'ok', solid: false, ring: false, rate: '60 Hz', rateTone: 'ink', skips: '', skipTone: 'warn', screens: '', slow: '' });
  // one refresh passed over: 33.3 ms between two frames
  const b = run(mon, a.t + 2 * T, 30);
  st = mon.stats();
  assert.equal(st.skips, 1);
  assert.deepEqual(st.events[0].kinds, ['late']);
  assert.equal(st.events[0].refreshes, 1);
  assert.equal(mon.skips(), 1);
  assert.equal(syncMark(st, a.t + 2 * T + 100).dot, 'bad');
  assert.equal(syncMark(st, a.t + 2 * T + 100).skips, '1 skip');
  assert.equal(syncMark(st, b.t + 5000).dot, 'warn');            // red for a second and a half, amber after
  assert.match(syncTitle(st), /1 skip in \d+ frames at 60 Hz \(the last: the page was late for the frame\)/);
  // a rest, and motion again 400 ms later, is not a skip; nor is a pause of more than a second without a rest
  mon.rest('pattern');
  const c = run(mon, b.t + 400, 30);
  run(mon, c.t + 1500, 30);
  assert.equal(mon.stats().skips, 1);
  mon.reset();
  assert.equal(mon.stats().skips, 0);
  assert.equal(mon.stats().frames, 0);
  // the first frames of a stretch are not judged: a browser starting from rest holds or drops one before anything moves
  const g = createSyncMonitor();
  let t = 1000;
  for (let i = 0; i < 40; i++) { const s = g.frame('pattern', t, 60, 1); g.presented(s, i === 0 ? t + 25 + T : t + 25); t += i === 1 ? 3 * T : T; }
  assert.equal(g.stats().skips, 0);
  assert.equal(g.stats().frames, 39);
});

test('on a 120 Hz screen drawn every second refresh, 16.7 ms is the beat and 25 ms a skip; two streams in one frame are one frame', () => {
  const mon = createSyncMonitor();
  let t = 500, s = -1;
  for (let i = 0; i < 60; i++, t += T) {
    s = mon.frame('pattern', t, 120, 2);
    assert.equal(mon.frame('surface', t, 120, 2), s);
  }
  assert.equal(mon.stats().frames, 59);
  assert.equal(mon.stats().skips, 0);
  assert.equal(mon.stats().drawHz, 60);
  mon.frame('pattern', t + T / 2, 120, 2);       // (t is one beat on already: this frame comes 25 ms after the last)
  const st = mon.stats();
  assert.equal(st.skips, 1);
  assert.equal(st.events[0].refreshes, 1);
  assert.match(syncTitle(st), /every second refresh of a 120 Hz screen/);
  // one stream resting does not end the stretch while the other still draws
  mon.rest('surface');
  let u = t + T / 2;
  for (let i = 0; i < 10; i++) mon.frame('pattern', (u += T), 120, 2);
  assert.equal(mon.stats().skips, 1);
  mon.frame('pattern', u + 3 * T, 120, 2);
  assert.equal(mon.stats().skips, 2);
  assert.equal(mon.stats().events[1].refreshes, 4);
  // and two slips a frame apart are one skip
  mon.frame('pattern', u + 6 * T, 120, 2);
  assert.equal(mon.stats().skips, 2);
});

test('the browser\'s word on when a frame was shown is kept beside the count, not in it', () => {
  // regular frames, each shown 58 ms after it was drawn: nothing
  let mon = createSyncMonitor();
  run(mon, 1000, 200, { lat: 58 });
  let st = mon.stats();
  assert.equal(st.skips, 0);
  assert.equal(st.by, 'clock');                       // (no handover was timed: the frame clock alone)
  assert.equal(syncMark(st, 0).solid, false);
  assert.equal(st.shown, 199);
  assert.equal(st.browser.frames, 199);
  assert.equal(st.browser.reports, 0);
  assert.ok(Math.abs(st.browser.latencyMs - 58) < 1e-9);
  assert.match(syncTitle(st), /The browser's own times for the frames \(sync=probe\) call 0 more late or lost; they are not counted\./);
  assert.equal(createSyncMonitor().stats().browser, null);

  // the frame clock is regular, and the browser says one frame reached the screen a refresh late, the next not at all:
  // one report, and no skip (on his Dell four in five such reports were of frames the screen showed in order)
  mon = createSyncMonitor();
  let t = 1000;
  const order = [];
  for (let i = 0; i < 100; i++, t += T) { const s = mon.frame('pattern', t, 60, 1); order.push([s, t + (i === 50 ? 25 + T : 25)]); }
  order[51][1] = order[50][1];
  for (const [s, at] of order) mon.presented(s, at);
  st = mon.stats();
  assert.equal(st.skips, 0, JSON.stringify(st.events));
  assert.equal(st.browser.reports, 1, JSON.stringify(st.browser.events));
  assert.deepEqual(st.browser.events[0].kinds.slice().sort(), ['held', 'lost']);
  assert.equal(syncMark(st, t).dot, 'ok');
  assert.match(syncTitle(st), /none skipped.*call 1 more late or lost; they are not counted/);

  // the frame clock came late and the screen followed it: one skip, by the clock, and nothing more from the browser
  mon = createSyncMonitor();
  t = 1000;
  for (let i = 0; i < 60; i++, t += i === 30 ? 2 * T : T) { const s = mon.frame('pattern', t, 60, 1); mon.presented(s, t + 25); }
  st = mon.stats();
  assert.equal(st.skips, 1);
  assert.deepEqual(st.events[0].kinds, ['late']);
  assert.equal(st.browser.reports, 0);

  // times that come back late, out of order, or for a frame long gone, do no harm
  mon = createSyncMonitor({ ring: 64 });
  const all = [];
  t = 1000;
  for (let i = 0; i < 300; i++, t += T) all.push([mon.frame('pattern', t, 60, 1), t + 40]);
  for (const [s, at] of all.reverse()) mon.presented(s, at);
  assert.equal(mon.stats().skips, 0);
  assert.ok(mon.stats().shown > 0 && mon.stats().shown < 64);
});

test('a frame whose work took well beyond the usual is kept as slow, with what the page says it was doing', () => {
  const mon = createSyncMonitor();
  let t = 1000, s = -1, slowSeen = 0;
  for (let i = 0; i < 200; i++, t += T) {
    s = mon.frame('pattern', t, 60, 1);
    const w = i === 150 ? 7.5 : 2.6 + 0.3 * Math.sin(i);
    if (mon.ended(s, t + w, () => 'the tile cache was rebuilt, scene 5.1 ms')) slowSeen++;
  }
  let st = mon.stats();
  assert.equal(slowSeen, 1);
  assert.equal(st.slow, 1);
  assert.equal(st.skips, 0);
  assert.equal(st.slowFrames[0].what, 'the tile cache was rebuilt, scene 5.1 ms');
  assert.ok(Math.abs(st.slowFrames[0].ms - 7.5) < 1e-9 && st.slowFrames[0].usualMs > 2 && st.slowFrames[0].usualMs < 3);
  assert.equal(syncMark(st, t).slow, '');            // (not on the mark's face: a long drawing that is ready in time costs nothing)
  assert.equal(syncMark(st, t).dot, 'ok');
  assert.match(syncTitle(st), /1 long drawing \(the last 7\.5 ms where 2\.\d is usual: the tile cache was rebuilt, scene 5\.1 ms\)/);
  // a frame only a little over the usual is not slow; nor is anything before there is a usual to speak of
  const early = createSyncMonitor();
  assert.equal(early.ended(early.frame('pattern', 100, 60, 1), 130), false);
  // a skip right after a slow frame says what the page was doing
  const m2 = createSyncMonitor();
  t = 1000;
  for (let i = 0; i < 120; i++, t += T) {
    if (i > 0) m2.handed(t, i === 101 ? 7 : 0.5);         // (the picture of frame 100, a long drawing, is handed over late)
    s = m2.frame('pattern', t, 60, 1);
    m2.ended(s, t + (i === 100 ? 9 : 3), () => 'paint 6.0 ms');
  }
  st = m2.stats();
  assert.equal(st.skips, 1);
  assert.equal(st.events[0].cause, 'handed over 7.0 ms after the frame\'s time: paint 6.0 ms');
  assert.match(syncTitle(st), /paint 6\.0 ms/);
  // a page that is slow all the time has no slow frames: it has skips
  const m3 = createSyncMonitor();
  run(m3, 1000, 120, { step: 2 * T, work: 24 });
  assert.equal(m3.stats().slow, 0);
  assert.equal(m3.stats().skips > 0, true);
});

test('the address: sync=direct draws inside the browser\'s call, sync=probe also asks the browser', () => {
  assert.deepEqual(parseSyncConfig('', ''), { ahead: true, probe: false, screen: null });
  assert.deepEqual(parseSyncConfig('?sync=direct', ''), { ahead: false, probe: false, screen: null });
  assert.deepEqual(parseSyncConfig('', '#k=22222&p=01a&msync=direct&toy=1'), { ahead: false, probe: false, screen: null });
  assert.deepEqual(parseSyncConfig('?async=direct&x=1', '#print=weave'), { ahead: true, probe: false, screen: null });
  assert.deepEqual(parseSyncConfig('?sync=probe', ''), { ahead: true, probe: true, screen: null });
  assert.deepEqual(parseSyncConfig('', '#sync=off'), { ahead: false, probe: false, screen: null });
  assert.deepEqual(parseSyncConfig('?sync=ahead', ''), { ahead: true, probe: false, screen: null });
  // the screen's own count: asked for, or told to stop; null where the address says neither
  assert.deepEqual(parseSyncConfig('', '#k=22222&sync=screen&toy=1'), { ahead: true, probe: false, screen: true });
  assert.deepEqual(parseSyncConfig('?sync=noscreen', ''), { ahead: true, probe: false, screen: false });
  assert.equal(createPresentationProbe(() => {}, { doc: null }), null);
  assert.match(syncTitle(createSyncMonitor().stats(), { ahead: false }), /sync=direct.*a page cannot count those\. Only a frame that came late is counted/);
  assert.match(syncTitle(createSyncMonitor().stats(), { ahead: true }), /drawn ahead and its handover timed: a skip is a picture handed to the browser more than 5\.3 ms after the frame's time.*still not shown cannot be seen from a page/);
});

test('frames drawn ahead: a picture handed over too late for its refresh is a skip, and says why', () => {
  const mon = createSyncMonitor();
  let t = 1000, s = -1;
  for (let i = 0; i < 120; i++, t += T) {
    // (the frame of time t hands over what was drawn after the frame before it; then the next picture is drawn)
    const took = i === 60 ? 9.4 : i === 90 ? 3.9 : i === 100 ? 5.2 : 0.4 + 0.2 * Math.sin(i);      // (5.3 ms is the line at 60 Hz)
    const counted = mon.handed(t, took);
    assert.equal(counted, i === 60, `frame ${i}`);
    s = mon.frame('pattern', t, 60, 1);
    mon.ended(s, t + took + (i === 59 ? 13 : 3.5), () => 'scene 11.0 ms');
  }
  let st = mon.stats();
  assert.equal(st.skips, 1);
  assert.deepEqual(st.events[0].kinds, ['late']);
  assert.match(st.events[0].cause, /^handed over 9\.4 ms after the frame's time: scene 11\.0 ms$/);
  assert.ok(st.handoverMs.usual > 0.2 && st.handoverMs.usual < 0.7 && Math.abs(st.handoverMs.worst - 9.4) < 1e-9);
  assert.equal(st.by, 'handover');
  assert.equal(syncMark(st, t).solid, true);
  assert.ok(Math.abs(st.lateAfterMs - 0.32 * T) < 1e-9);
  assert.equal(st.browser, null);
  assert.match(syncTitle(st), /1 skip in 119 frames at 60 Hz \(the last: the page was late for the frame; handed over 9\.4 ms/);
  // the browser's word of the same frame, shown a refresh late, is a second witness to the same skip
  for (let i = 0; i < 120; i++) mon.presented(i, 1000 + i * T + (i === 59 ? 41 + T : 41));
  st = mon.stats();
  assert.equal(st.skips, 1, JSON.stringify(st.events));
  assert.ok(st.events[0].kinds.includes('late') && (st.events[0].kinds.includes('held') || st.events[0].kinds.includes('lost')));
  assert.equal(st.browser.reports, 0);
  assert.match(syncTitle(st), /the browser says shown late|the browser says never shown/);
  // at the start of a stretch, at rest, and on a 120 Hz screen
  const m2 = createSyncMonitor();
  assert.equal(m2.handed(500, 30), false);                    // (nothing drawn yet)
  run(m2, 1000, 2);
  assert.equal(m2.handed(1000 + 2 * T, 30), false);           // (the first frames of a stretch are not judged)
  run(m2, 1000 + 2 * T, 20);
  m2.rest();
  assert.equal(m2.handed(1000 + 23 * T, 30), false);          // (at rest)
  const m3 = createSyncMonitor();
  const a = run(m3, 1000, 40, { step: 1000 / 120, hz: 120 });
  assert.equal(m3.handed(a.t + 1000 / 120, 2.5), false);
  assert.equal(m3.handed(a.t + 1000 / 120, 2.8), true);       // (0.32 of 8.3 ms)
  assert.equal(m3.handed(a.t + 5 * 1000 / 120, 30), false);   // (not the frame straight after the last drawing)
});

test('the screen\'s own word: a frame the display did not show while the page moved is a skip, in the one count', () => {
  const due = (i) => 1000 + i * T + 2.5 * T;                 // (when the picture of frame i is on the screen)
  const watched = (st, state = 'watching') => ({ ...st, screen: { asked: true, state, display: { id: 2, name: 'DELL U3219Q', hz: 60 } } });
  const mon = createSyncMonitor();
  const a = run(mon, 1000, 120);
  assert.equal(syncMark(watched(mon.stats()), a.t).ring, true);       // (a ring round the dot: the screen itself is watched)
  assert.equal(syncMark(watched(mon.stats(), 'blind'), a.t).ring, false);
  assert.equal(syncMark(watched(mon.stats(), 'absent'), a.t).ring, false);
  assert.equal(syncMark(mon.stats(), a.t).ring, false);
  // the display kept its old picture at the refresh where the picture of frame 60 was due
  assert.equal(mon.screen(due(60), 1, 'held'), true);
  let st = mon.stats();
  assert.equal(st.skips, 1);
  assert.equal(st.screenSkips, 1);
  assert.equal(st.lastSkipScreen, true);
  assert.deepEqual(st.events[0].kinds, ['screen']);
  assert.equal(st.events[0].first, 60);
  assert.equal(st.events[0].cause, 'its old picture stayed for a refresh');
  let mk = syncMark(watched(st), 1000 + 61 * T);
  assert.deepEqual([mk.dot, mk.skipTone, mk.skips, mk.screens, mk.ring], ['screen', 'screen', '1 skip', '1 the screen\'s', true]);
  mk = syncMark(watched(st), 1000 + 60 * T + 5000);              // (in the screen's blue for a second and a half, amber after)
  assert.deepEqual([mk.dot, mk.skipTone, mk.skips, mk.screens], ['warn', 'warn', '1 skip', '1 the screen\'s']);
  let title = syncTitle(watched(st));
  assert.match(title, /Sync: 1 skip in 119 frames at 60 Hz \(the last: the screen did not show a frame handed over in time; its old picture stayed for a refresh\)\. It is the screen's own: the page's picture was handed over in time, and the display kept its old one or left it out\./);
  assert.match(title, /The screen is watched too \(sync=screen\): a helper on this Mac counts the frames that this display \(DELL U3219Q\) did not show/);
  assert.equal((title.match(/\d+ skips?\b/g) || []).length, 1);        // (one count of skips in the note, the one on the face)
  // a frame the window server left out, a second later: a second skip, the screen's own too
  assert.equal(mon.screen(due(110), 1, 'lost'), true);
  st = mon.stats();
  assert.deepEqual([st.skips, st.screenSkips], [2, 2]);
  assert.equal(st.events[1].cause, 'a frame was left out on its way to the screen');
  assert.match(syncTitle(watched(st)), /Sync: 2 skips in .* All are the screen's own/);
  // the same refresh told twice (held, and a frame lost at it) is one skip
  assert.equal(mon.screen(due(111), 1, 'held'), true);
  st = mon.stats();
  assert.deepEqual([st.skips, st.screenSkips], [2, 2]);
  assert.equal(st.events[1].cause, 'a frame was left out on its way to the screen; its old picture stayed for a refresh');
  // nothing of the page was due on the screen then: at rest, long before, and at the start of a stretch
  assert.equal(mon.screen(a.t + 40 * T, 1, 'held'), false);
  assert.equal(mon.screen(500, 1, 'held'), false);
  assert.equal(mon.screen(due(1), 1, 'held'), false);
  assert.equal(mon.screen(0, 1, 'held'), false);
  assert.equal(createSyncMonitor().screen(due(3), 1, 'held'), false);
  assert.equal(mon.stats().skips, 2);
  // the page late for a frame and the screen failing one next to it are one skip, and the page's
  const m2 = createSyncMonitor();
  let t = 1000;
  for (let i = 0; i < 100; i++, t += i === 80 ? 2 * T : T) m2.frame('pattern', t, 60, 1);      // (frame 80 comes a refresh late)
  assert.equal(m2.stats().skips, 1);
  assert.equal(m2.screen(1000 + 82 * T + T + 2.5 * T, 1, 'held'), true);
  st = m2.stats();
  assert.deepEqual([st.skips, st.screenSkips, st.lastSkipScreen], [1, 0, false]);
  assert.deepEqual(st.events[0].kinds, ['late', 'screen']);
  assert.equal(syncMark(watched(st), 0).screens, '');
  assert.equal(syncMark(watched(st), 1000 + 84 * T).dot, 'bad');
  // and the other way round: the screen's skip first, the page late just after it
  const m3 = createSyncMonitor();
  t = 1000;
  for (let i = 0; i <= 62; i++, t += T) m3.frame('pattern', t, 60, 1);
  assert.equal(m3.screen(due(60), 1, 'lost'), true);
  assert.deepEqual([m3.stats().skips, m3.stats().screenSkips, m3.stats().lastSkipScreen], [1, 1, true]);
  m3.frame('pattern', t + T, 60, 1);                              // (frame 63 comes a refresh late)
  st = m3.stats();
  assert.deepEqual([st.skips, st.screenSkips, st.lastSkipScreen], [1, 0, false]);
  assert.deepEqual(st.events[0].kinds, ['screen', 'late']);
  assert.doesNotMatch(st.events[0].cause, /left out/);
  // a share: three skips, one of them the screen's
  const m4 = createSyncMonitor();
  t = 1000;
  for (let i = 0; i < 200; i++, t += (i === 50 || i === 120) ? 2 * T : T) m4.frame('pattern', t, 60, 1);
  assert.equal(m4.screen(1000 + 90 * T + T + 2.5 * T, 2, 'held'), true);
  st = m4.stats();
  assert.deepEqual([st.skips, st.screenSkips], [3, 1]);
  assert.equal(st.events[st.events.length - 1].cause, 'its old picture stayed for 2 refreshes');
  assert.equal(syncMark(watched(st), 0).screens, '1 the screen\'s');
  assert.match(syncTitle(watched(st)), /Sync: 3 skips in .* 1 of them is the screen's own/);
  m4.reset();
  assert.deepEqual([m4.stats().skips, m4.stats().screenSkips, m4.stats().lastSkipScreen], [0, 0, false]);
  // what the note says of the screen when it is not watched
  assert.match(syncTitle(mon.stats()), /still not shown cannot be seen from a page \(on a Mac a helper can count those: sync=screen\)/);
  assert.match(syncTitle(watched(mon.stats(), 'absent')), /asked for \(sync=screen\) and no helper answers on this computer \(on a Mac: node tools\/frame-truth\/present-live\.mjs\)/);
  assert.match(syncTitle(watched(mon.stats(), 'blind')), /the helper answers, and its squares on DELL U3219Q are not being shown/);
  assert.match(syncTitle({ ...mon.stats(), screen: { asked: true, state: 'blind', display: null } }), /the helper answers, and it watches no display that this window is on/);
});

test('the end-of-frame clock reads the time first, then runs what was put off', async () => {
  const seen = [];
  const clock = createFrameEndClock((n, at) => seen.push(['ended', n, at > 0]));
  clock.arm(7);
  clock.after(() => seen.push(['after']));
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(seen, [['ended', 7, true], ['after']]);
  clock.after(() => seen.push(['alone']));           // (with no frame armed, what is put off still runs)
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(seen[2], ['alone']);
  assert.equal(seen.length, 3);
  clock.close();
});
