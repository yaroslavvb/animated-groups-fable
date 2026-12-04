// vsync.js — is every frame the page draws shown, each for one beat of the screen?
//
// His ask of Fri 4 Dec 2026: "add a vsync functionality + monitoring indicator to fenchel-nielsen visualizer. next to
// fps, it should also indicate somehow if vsync has been lost. Aiming for 60 hz sync on all devices", with the case
// that the fps numbers could not see: "on the Dell screen here, if I hit Play ... I can see micro jerks once every
// couple of seconds. But the FPS is showing 60", and then: "make sure the instrumentation is fixed. Next time, when
// something like this is happening ... my indicator at the top is confirming that there is a skip. Currently, the
// only way to see the skips visually makes it hard to tell agents to fix when they notice it."
//
// Watching the first version beside a recording of his screen, he added: "I was seeing jerks even when the counter was
// not going up ... There is something that's being missed by this instrumentation", and: "if the jerks are real and
// detected, they should also be shown as counted in the meter, this is my sanity check that you are counting the
// right thing."
//
// What is counted, and why only that (recordings of his Dell with tools/frame-truth, 4 Dec 2026, the page's count
// beside the screen's, frame by frame):
//
//   late    the page was late for the frame: the frame clock came late, or the picture drawn for the frame was handed
//           to the browser too late for its refresh (the page's script, or the browser's own work, held the main
//           thread).
//
// The page draws each frame ahead (ahead.js) and times every handover. With frames held up on purpose, inside the
// browser's call, for 2 to 8 ms: a picture handed over up to 4.2 ms after the frame's time was shown every time (28 of
// 28), one handed over 6.4 ms after it or later never (18 of 18), and half were lost at about 5.3 ms. That is
// LATE_SHARE. In a recording with a frame held up for 12 ms every second and a half, and one for 3 ms in between,
// the count went up 13 times, the screen showed those 13 skips, and nothing was counted that the screen had not
// shown (tools/sync-vs-screen.mjs makes such a recording).
//
// What is not counted, because it was wrong on that screen: the time the browser itself gives for each frame on the
// screen (Element Timing: a mark of a few pixels given a fresh first paint in every frame; Chrome and Edge only).
// It calls a frame late from about 3.3 ms on, while the screen still shows it in time up to 4.2 ms and often beyond:
// with frames drawn inside the browser's call, close to the deadline, it reported 487 slips in 70 s where the screen
// had 340, and four in five of its reports were of frames shown in order. `sync=probe` asks it all the same, and
// keeps what it says beside the count (stats().browser), as a second witness to a skip that was counted.
//
// What no page can see: a frame handed over in time that the display did not show. With frames drawn ahead his Dell
// still passed over about one refresh in 19 s that way, and so did a page with nothing on it but a frame counter, and
// a native app beside it, with nothing to show for it in the page's clocks or the browser's times. A recording of
// the screen counts those (tools/frame-truth), and so does a native window that asks the system when each of its
// frames was presented, with nothing recorded.
//
//   screen  the screen kept its old picture for a refresh while the page was moving. His "Yes, build it" (4 Dec 2026)
//           to "Feed the mark from the native counter, so the Dell's own skips show on it?". A helper on the Mac
//           (tools/frame-truth/present-live.mjs) runs two such windows on each display and tells the page each
//           refresh that both passed over (screen.js listens; `sync=screen` in the address asks for it). It is the
//           helper's word of its own two squares, not of this page's window: a refresh at which this window alone
//           was held is still not seen, and one that both squares kept while this page changed would be counted.
//
// Beside that the monitor keeps the frames whose drawing took much longer than the usual, each with what the page
// says it was doing: not on the mark's face (a long drawing that is ready before the next frame costs nothing), but
// the cause it gives to a skip that follows.

const BREAK_MS = 1000;          // (frames further apart than this are two stretches of motion, not one with a gap)
const MERGE_FRAMES = 4;         // (slips this close together are one skip: a frame held, and the next one dropped to catch up)
const RECENT_MS = 1500;         // (how long the mark stays red after a skip)
const GRACE_FRAMES = 3;         // (the first frames of a stretch of motion are not judged: the browser's own start from rest shows there, as a frame held or lost before anything was moving)
const LATE_SHARE = 0.32;        // (a picture handed over later than this share of a refresh after the frame's time has missed that refresh: 5.3 ms of 16.7 on his Dell, where half of such pictures were lost; see the head of this file)
const SCREEN_LAG = 2.5;         // (refreshes from a frame's time to its picture on the screen: 1.5, 2.5 or 3.5 from one browser session to the next, on his Dell)
const SCREEN_REACH = 1.6;       // (a refresh the screen passed over is this page's skip if a frame was due on the screen within this many refreshes of it)

/** Follow the frames a page draws. Every time is in milliseconds on the clock of requestAnimationFrame. */
export function createSyncMonitor({ ring = 512, log = 24 } = {}) {
  const tRaf = new Float64Array(ring), tPres = new Float64Array(ring), work = new Float64Array(ring), beat = new Float64Array(ring);
  const linked = new Uint8Array(ring), judged = new Uint8Array(ring), heavy = new Uint8Array(ring), pos = new Uint8Array(ring);
  const usualBuf = new Float64Array(90), usualSort = new Float64Array(90), latBuf = new Float64Array(64), latSort = new Float64Array(64);
  const active = new Set();
  let serial = -1, lastT = 0, inStreak = false, hz = 60, div = 1;
  let n = 0, shown = 0, skips = 0, slow = 0, lastSkipAt = -Infinity, lastSlowAt = -Infinity, worstWork = 0;
  let screenOnly = 0, lastSkipScreen = false;      // (the skips that are the screen's alone: no lateness of the page near them)
  let usualN = 0, usualHead = 0, usual = 0, latN = 0, latHead = 0;
  let events = [], slowFrames = [];
  let lastShown = -1e9, lastHanded = -1e9, answerN = 0, answerHead = 0, answerWorst = 0;
  let reportedN = 0, reports = [];
  const answerBuf = new Float64Array(64), answerSort = new Float64Array(64);
  const notes = new Map();

  const has = (s) => s >= 0 && s <= serial && s > serial - ring;
  function slip(kind, s, slots, why = '') {
    const at = tRaf[s % ring], newest = at >= lastSkipAt;
    lastSkipAt = Math.max(lastSkipAt, at);
    const withWhy = (cause) => (why && !(cause || '').includes(why) ? (cause ? `${why}: ${cause}` : why) : cause || '');
    for (let i = events.length - 1; i >= 0 && i >= events.length - 3; i--) {
      const e = events[i];
      if (s >= e.first - MERGE_FRAMES && s <= e.last + MERGE_FRAMES) {
        // (a skip is the screen's own for as long as the page was not late near it)
        const wasScreens = !e.kinds.includes('late');
        if (kind === 'late' && wasScreens) screenOnly--;
        if (!e.kinds.includes(kind)) e.kinds.push(kind);
        e.refreshes += slots;
        e.first = Math.min(e.first, s);
        e.last = Math.max(e.last, s);
        if (kind !== 'screen') {
          // (what the page says of its own lateness takes the place of what the screen's helper said)
          if (!e.cause || (kind === 'late' && wasScreens)) e.cause = causeNear(e.first, e.last);
          e.cause = withWhy(e.cause);
        } else if (why && wasScreens && !(e.cause || '').includes(why)) e.cause = e.cause ? `${e.cause}; ${why}` : why;
        if (newest) lastSkipScreen = !e.kinds.includes('late');
        return;
      }
    }
    skips++;
    if (kind === 'screen') screenOnly++;
    if (newest) lastSkipScreen = kind === 'screen';
    events.push({ at, first: s, last: s, kinds: [kind], refreshes: slots, cause: kind === 'screen' ? why : withWhy(causeNear(s, s)) });
    if (events.length > log) events.shift();
  }
  /**
   * The browser's own times call the frame s held or lost. That is kept beside the count, not in it (the head of this
   * file says why); a skip that was counted near it takes it as a second witness.
   */
  function reported(kind, s, slots) {
    for (const list of [events, reports]) {
      for (let i = list.length - 1; i >= 0 && i >= list.length - 3; i--) {
        const e = list[i];
        if (s >= e.first - MERGE_FRAMES && s <= e.last + MERGE_FRAMES) {
          if (!e.kinds.includes(kind)) e.kinds.push(kind);
          if (list === reports) { e.refreshes += slots; e.first = Math.min(e.first, s); e.last = Math.max(e.last, s); }
          return;
        }
      }
    }
    reportedN++;
    reports.push({ at: tRaf[s % ring], first: s, last: s, kinds: [kind], refreshes: slots });
    if (reports.length > log) reports.shift();
  }
  /** What the page was doing in a slow frame at or just before the frames s0..s1, if it said. */
  function causeNear(s0, s1) {
    for (let s = s1; s >= s0 - 2; s--) if (has(s) && heavy[s % ring]) return notes.get(s) || `a frame of ${work[s % ring].toFixed(1)} ms`;
    return '';
  }
  function judge(a, b) {
    if (!has(a) || !has(b)) return;
    const ia = a % ring, ib = b % ring;
    if (!linked[ib] || judged[ib] || !(tPres[ia] > 0) || !(tPres[ib] > 0)) return;
    judged[ib] = 1;
    shown++;
    if (b > lastShown) lastShown = b;
    if (pos[ib] <= GRACE_FRAMES) return;
    const T = beat[ib];
    const ne = Math.max(1, Math.round((tRaf[ib] - tRaf[ia]) / T)), np = Math.round((tPres[ib] - tPres[ia]) / T);
    if (np > ne) reported('held', b, np - ne);
    else if (np <= 0) reported('lost', a, 1);
  }

  /**
   * A stream of the page (its pattern, its surface, its pane) has drawn in the animation frame of time t, on a screen
   * of `displayHz` of which it draws every `everyNth` refresh. Several streams in one frame are one frame. Returns the
   * frame's number: the same number as the last call's if this is the same frame.
   */
  function frame(stream, t, displayHz = 60, everyNth = 1) {
    if (!(t > 0)) return serial;
    active.add(stream);
    if (t === lastT) return serial;
    const T = 1000 / (displayHz > 0 ? displayHz : 60), d = Math.max(1, Math.round(everyNth || 1));
    const dt = t - lastT, follows = inStreak && lastT > 0 && dt > 0 && dt <= BREAK_MS;
    const before = serial >= 0 ? pos[serial % ring] : 0;
    serial++;
    const i = serial % ring;
    pos[i] = follows ? Math.min(255, before + 1) : 0;
    tRaf[i] = t; tPres[i] = 0; work[i] = 0; beat[i] = T; linked[i] = follows ? 1 : 0; judged[i] = 0; heavy[i] = 0;
    notes.delete(serial - ring);
    hz = displayHz > 0 ? displayHz : 60; div = d;
    if (follows) {
      n++;
      if (pos[i] > GRACE_FRAMES && dt >= (d + 0.4) * T) slip('late', serial, Math.max(1, Math.round(dt / T) - d));
    }
    inStreak = true;
    lastT = t;
    return serial;
  }
  /** A stream has come to rest (no name: all of them). The next frame begins a new stretch, and is not measured against the last. */
  function rest(stream) {
    if (stream === undefined || stream === null) active.clear();
    else active.delete(stream);
    if (active.size === 0) { inStreak = false; lastT = 0; }
  }
  /** The browser's word on when frame s reached the screen. */
  function presented(s, t) {
    if (!has(s) || !(t > 0)) return;
    const i = s % ring;
    tPres[i] = t;
    const lat = t - tRaf[i];
    if (lat > 0 && lat < 500) { latBuf[latHead] = lat; latHead = (latHead + 1) % latBuf.length; if (latN < latBuf.length) latN++; }
    judge(s - 1, s);
    judge(s, s + 1);
  }
  /**
   * Frames drawn ahead (ahead.js): the frame of time t, in which the browser was handed the picture drawn last, was
   * out of the way lateMs after that time. true if that was too late for the refresh, and so a skip: more than
   * LATE_SHARE of a refresh.
   */
  function handed(t, lateMs) {
    if (!(lateMs >= 0) || serial < 0 || !inStreak) return false;
    const i = serial % ring, T = 1000 / hz;
    if (!(t > tRaf[i]) || t - tRaf[i] > 1.6 * T) return false;          // (not the frame straight after the last drawing)
    answerBuf[answerHead] = lateMs; answerHead = (answerHead + 1) % answerBuf.length; if (answerN < answerBuf.length) answerN++;
    if (lateMs > answerWorst) answerWorst = lateMs;
    lastHanded = serial;
    if (pos[i] <= GRACE_FRAMES || lateMs <= LATE_SHARE * T) return false;
    slip('late', serial, Math.max(1, Math.round(lateMs / T)), `handed over ${lateMs.toFixed(1)} ms after the frame's time`);
    return true;
  }
  /**
   * The screen's own word, from a helper outside the page (screen.js): at the refresh at time t the display did not
   * show the frame that was due. Its old picture stayed, for `refreshes` refreshes (how: 'held'), or the window
   * server left a frame out on its way to the screen ('lost'). That is a skip of this page if the page was moving
   * then: a frame of a stretch was due on the screen at that refresh (a frame's picture is on the screen SCREEN_LAG
   * refreshes after the frame's time, give or take one). true if it was counted; false at rest and at the start of
   * a stretch.
   */
  function screen(t, refreshes = 1, how = 'held') {
    if (!(t > 0) || serial < 0) return false;
    const T = 1000 / hz, due = t - SCREEN_LAG * T;
    let best = -1, bd = Infinity;
    for (let s = serial; s >= 0 && s > serial - ring; s--) {
      const d = Math.abs(tRaf[s % ring] - due);
      if (d < bd) { bd = d; best = s; }
      if (tRaf[s % ring] < due - bd) break;                       // (the frames before this one are further off still)
    }
    if (best < 0 || bd > SCREEN_REACH * T) return false;          // (no frame of this page was due on the screen then)
    const i = best % ring;
    if (!linked[i] || pos[i] <= GRACE_FRAMES) return false;      // (the first frames of a stretch are not judged)
    const k = Math.max(1, Math.round(refreshes) || 1);
    slip('screen', best, k, how === 'lost' ? 'a frame was left out on its way to the screen' : `its old picture stayed for ${k === 1 ? 'a refresh' : `${k} refreshes`}`);
    return true;
  }
  /**
   * The main thread was free again at tEnd after the frame s. true if that frame was slow: its work took well beyond
   * the usual (nearly twice it, at least 2 ms more, and at least three tenths of the time between two frames).
   * `note()` is then asked what the page was doing.
   */
  function ended(s, tEnd, note = null) {
    if (!has(s)) return false;
    const i = s % ring, w = tEnd - tRaf[i];
    if (!(w >= 0) || w > BREAK_MS) return false;
    work[i] = w;
    if (w > worstWork) worstWork = w;
    let isSlow = false;
    if (usualN >= 20 && w > Math.max(1.8 * usual, usual + 2, 0.3 * beat[i] * div)) {
      isSlow = true;
      heavy[i] = 1;
      slow++;
      lastSlowAt = tRaf[i];
      const what = note ? String(note() || '') : '';
      if (what) notes.set(s, what);
      slowFrames.push({ at: tRaf[i], frame: s, ms: w, usualMs: usual, what });
      if (slowFrames.length > log) slowFrames.shift();
      for (const e of events) if (!e.cause && s >= e.first - 2 && s <= e.last) e.cause = what || `a frame of ${w.toFixed(1)} ms`;
    }
    usualBuf[usualHead] = w; usualHead = (usualHead + 1) % usualBuf.length; if (usualN < usualBuf.length) usualN++;
    usualSort.set(usualBuf);
    const u = usualSort.subarray(0, usualN).sort();
    usual = u[usualN >> 1];
    return isSlow;
  }
  function reset() {
    n = 0; shown = 0; skips = 0; slow = 0; lastSkipAt = -Infinity; lastSlowAt = -Infinity; worstWork = 0;
    events = []; slowFrames = []; notes.clear(); heavy.fill(0);
    screenOnly = 0; lastSkipScreen = false;
    latN = 0; latHead = 0; answerN = 0; answerHead = 0; answerWorst = 0;
    lastShown = -1e9; lastHanded = -1e9; reportedN = 0; reports = [];
  }
  function answerUsualOf() { answerSort.set(answerBuf); return answerSort.subarray(0, answerN).sort()[answerN >> 1]; }
  function stats() {
    let latencyMs = 0;
    if (latN > 0) { latSort.set(latBuf); latencyMs = latSort.subarray(0, latN).sort()[latN >> 1]; }
    return {
      frames: n, shown, skips, slow, lastSkipAt, lastSlowAt,
      // of the skips, those that are the screen's alone (a helper's word: see screen()), and whether the last skip was one
      screenSkips: screenOnly, lastSkipScreen,
      displayHz: hz, every: div, drawHz: hz / div,
      // how a skip is known: every handover is timed ("handover": frames drawn ahead), or the frame clock alone is read ("clock")
      by: serial - lastHanded <= 90 ? 'handover' : 'clock',
      // frames drawn ahead: how long after a frame's time the picture was handed over (the usual, and the worst), and from when that is too late
      handoverMs: answerN ? { usual: answerUsualOf(), worst: answerWorst } : null,
      lateAfterMs: LATE_SHARE * 1000 / hz,
      // the browser's own times for the frames, where it is asked (sync=probe): how many frames it gave a time for, and
      // those it calls held or lost with no skip counted near them
      browser: shown > 0 && serial - lastShown <= 90 ? { frames: shown, reports: reportedN, latencyMs, events: reports.map((e) => ({ ...e, kinds: e.kinds.slice() })) } : null,
      usualMs: usual, worstMs: worstWork, latencyMs,
      events: events.map((e) => ({ ...e, kinds: e.kinds.slice() })), slowFrames: slowFrames.map((f) => ({ ...f })),
    };
  }
  return { frame, rest, presented, handed, screen, ended, reset, stats, /** How many skips so far (cheap: for a caller that asks in every frame). */ skips: () => skips };
}

const plural = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
const hzText = (x) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1));

/**
 * What the mark beside the frame rates says, from stats(): a dot and up to three words. `tone` of each is one of faint
 * (nothing measured yet), ok, warn, bad, screen. A skip turns the dot and its count red for a second and a half (the
 * screen's blue, if it was the screen's own), then amber until the meter is reset. `solid` says every handover is
 * being timed (frames drawn ahead); a hollow dot stands on the frame clock alone. `ring` says the screen itself is
 * being watched (st.screen, from screen.js: a helper counts the refreshes the display passes over), and `screens` how
 * many of the skips are the screen's own. There is one count of skips, `skips`: `screens` is a share of it.
 * (`slow` is kept empty: a long drawing is named in the tooltip, as the cause of a skip.)
 */
export function syncMark(st, now = 0) {
  const rate = `${hzText(st.drawHz || 60)} Hz`, ring = !!(st.screen && st.screen.state === 'watching');
  if (!st.frames && !st.skips) return { dot: 'faint', solid: false, ring, rate: 'sync', rateTone: 'faint', skips: '', skipTone: 'faint', screens: '', slow: '' };
  const recent = st.skips > 0 && now - st.lastSkipAt < RECENT_MS, hot = recent ? (st.lastSkipScreen ? 'screen' : 'bad') : 'warn';
  const tone = st.skips > 0 ? hot : st.frames < 20 ? 'faint' : 'ok';
  return {
    dot: tone, solid: st.by === 'handover', ring,
    rate, rateTone: st.frames < 20 && !st.skips ? 'faint' : 'ink',
    skips: st.skips > 0 ? plural(st.skips, 'skip') : '', skipTone: hot,
    screens: st.screenSkips > 0 ? `${st.screenSkips} the screen's` : '',
    slow: '',
  };
}

const KIND = { late: 'the page was late for the frame', held: 'the browser says shown late', lost: 'the browser says never shown', screen: 'the screen did not show a frame handed over in time' };
/** What the tooltip says of the screen's own word (st.screen, from screen.js), or of there being none. */
function screenSentence(sc) {
  if (sc && sc.asked) {
    const name = sc.display && sc.display.name ? sc.display.name : '';
    if (sc.state === 'watching') return `The screen is watched too (sync=screen): a helper on this Mac counts the frames that this display${name ? ` (${name})` : ''} did not show, with nothing recorded. It sees two small squares of its own, not this page.`;
    if (sc.state === 'blind') return `The screen's own count was asked for (sync=screen): the helper answers, and ${name ? `its squares on ${name} are not being shown (the screen locked or asleep, or the squares covered)` : 'it watches no display that this window is on'}, so a frame handed over in time and not shown is not counted now.`;
    return 'The screen\'s own count was asked for (sync=screen) and no helper answers on this computer (on a Mac: node tools/frame-truth/present-live.mjs), so a frame handed over in time and not shown is not counted.';
  }
  return 'A frame that was handed over in time and still not shown cannot be seen from a page (on a Mac a helper can count those: sync=screen).';
}
/** The same in a sentence or three, for the tooltip and for a screen reader. */
export function syncTitle(st, { ahead = true } = {}) {
  const out = [];
  const rate = `${hzText(st.drawHz || 60)} Hz` + (st.every > 1 ? ` (every ${st.every === 2 ? 'second' : st.every === 3 ? 'third' : st.every + 'th'} refresh of a ${hzText(st.displayHz)} Hz screen)` : '');
  if (!st.frames && !st.skips) out.push(`Sync: nothing has moved yet. Drawn at ${rate}.`);
  else if (!st.skips) out.push(`Sync: ${plural(st.frames, 'frame')} at ${rate}, none skipped.`);
  else {
    const last = st.events[st.events.length - 1];
    const how = last ? `${last.kinds.map((k) => KIND[k] || k).join(', ')}${last.cause ? `; ${last.cause}` : ''}` : '';
    out.push(`Sync: ${plural(st.skips, 'skip')} in ${plural(st.frames, 'frame')} at ${rate}${how ? ` (the last: ${how})` : ''}.`);
    if (st.screenSkips > 0) out.push(`${st.screenSkips === st.skips ? (st.skips === 1 ? 'It is' : 'All are') : `${st.screenSkips} of them ${st.screenSkips === 1 ? 'is' : 'are'}`} the screen's own: the page's picture was handed over in time, and the display kept its old one or left it out.`);
  }
  if (st.slow) {
    const f = st.slowFrames[st.slowFrames.length - 1];
    out.push(`${plural(st.slow, 'long drawing')}${f ? ` (the last ${f.ms.toFixed(1)} ms where ${f.usualMs.toFixed(1)} is usual${f.what ? `: ${f.what}` : ''})` : ''}.`);
  }
  if (ahead) out.push(`Each frame is drawn ahead and its handover timed: a skip is a picture handed to the browser more than ${(st.lateAfterMs || LATE_SHARE * 1000 / 60).toFixed(1)} ms after the frame's time, too late for that refresh, or a frame that came late.`);
  else out.push('Frames are drawn inside the browser\'s call (sync=direct): one that takes a moment longer misses the screen, and a page cannot count those. Only a frame that came late is counted.');
  out.push(screenSentence(st.screen));
  if (st.browser) out.push(`The browser's own times for the frames (sync=probe) call ${st.browser.reports} more late or lost; they are not counted.`);
  return out.join(' ');
}

/**
 * `sync=` in the address (its query or its hash; `msync=` too): `direct` draws inside the browser's call, as the page
 * did before 4 Dec 2026; `probe` also asks the browser when each frame was shown, and keeps what it says beside the
 * count; `screen` listens to the helper that counts the refreshes the display passes over (screen.js) and `noscreen`
 * stops listening (`screen` is null where the address says neither: the page then does as it last did).
 */
export function parseSyncConfig(search = '', hash = '') {
  const m = /(?:^|[?&#])m?sync=([a-z0-9]+)/i.exec(`${search || ''}&${String(hash || '').replace(/^#/, '')}`);
  const v = m ? m[1].toLowerCase() : '';
  return { ahead: !(v === 'direct' || v === 'off' || v === '0'), probe: v === 'probe', screen: v === 'screen' ? true : v === 'noscreen' ? false : null };
}

/**
 * The mark that asks the browser when each frame reached the screen (Element Timing), or null where the browser has
 * no such word. mark(n) goes into the frame being drawn; shown(n, time) comes back some frames later. The mark is a
 * full stop of 6 px in almost the colour of the page (tint), in a box of 8 px that nothing else is laid out against.
 */
export function createPresentationProbe(shown, { doc = typeof document !== 'undefined' ? document : null, prefix = 'fnsync' } = {}) {
  const PO = typeof PerformanceObserver === 'function' ? PerformanceObserver : null;
  if (!doc || !PO || !(PO.supportedEntryTypes || []).includes('element')) return null;
  let host = null, on = false, k = 0, color = 'rgb(127,127,127)';
  const pool = [];
  function ensure() {
    if (host || !doc.body) return !!host;
    host = doc.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.className = 'sync-probe';
    host.style.cssText = 'position:fixed;left:0;top:0;width:8px;height:8px;overflow:hidden;contain:strict;pointer-events:none;z-index:2147483000';
    for (let i = 0; i < 8; i++) {
      const el = doc.createElement('span');
      el.textContent = '.';
      el.style.cssText = `position:absolute;left:0;top:0;font:6px/6px ui-monospace,Menlo,monospace;color:${color}`;
      pool.push(el);
    }
    doc.body.appendChild(host);
    return true;
  }
  try {
    new PO((list) => {
      for (const e of list.getEntries()) {
        const id = e.identifier;
        if (!id || !id.startsWith(prefix)) continue;
        const t = e.presentationTime || e.renderTime || 0;
        if (t > 0) shown(parseInt(id.slice(prefix.length), 10), t);
      }
    }).observe({ type: 'element', buffered: false });
  } catch (err) {
    return null;
  }
  return {
    get on() { return on; },
    set(v) { on = !!v; if (!on && host) { host.remove(); host = null; pool.length = 0; } },
    /** The colour of the page behind the mark, as "r,g,b": the mark is drawn one step from it. */
    tint(r, g, b) { color = `rgb(${r},${g},${b > 127 ? b - 1 : b + 1})`; for (const el of pool) el.style.color = color; },
    mark(n) {
      if (!on || !ensure()) return;
      const el = pool[k++ & 7];
      el.remove();
      el.setAttribute('elementtiming', prefix + n);
      host.appendChild(el);
    },
  };
}

/**
 * A clock for the END of a frame's work: arm(n) inside a frame; ended(n, time) is called when the main thread is next
 * free, which is after the browser has taken the frame. after(fn) runs fn at that moment too, once the time has been
 * read: work that may wait until the frame is out of the way (the tiler's walk ahead) is not counted against it.
 */
export function createFrameEndClock(ended) {
  if (typeof MessageChannel !== 'function') return { arm() {}, after(fn) { setTimeout(fn, 0); }, close() {} };
  const ch = new MessageChannel(), later = [];
  let armed = false, cur = -1;
  ch.port1.onmessage = () => {
    const t = performance.now(), s = cur;
    armed = false; cur = -1;
    if (s >= 0) ended(s, t);
    while (later.length) { const fn = later.shift(); try { fn(); } catch (err) { console.error(err); } }
  };
  const post = () => { if (!armed) { armed = true; ch.port2.postMessage(0); } };
  return {
    arm(n) { cur = n; post(); },
    after(fn) { later.push(fn); post(); },
    /** Let go of the clock (outside a browser an open port keeps the process alive). */
    close() { ch.port1.close(); ch.port2.close(); },
  };
}
