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
// What is not counted on a computer, because it was wrong on that screen: the time the browser itself gives for each
// frame on the screen (Element Timing: a mark of a few pixels given a fresh first paint in every frame; Chrome and
// Edge only). It calls a frame late from about 3.3 ms on, while the screen still shows it in time up to 4.2 ms and
// often beyond: with frames drawn inside the browser's call, close to the deadline, it reported 487 slips in 70 s
// where the screen had 340, and four in five of its reports were of frames shown in order. `sync=probe` asks it all
// the same, and keeps what it says beside the count (stats().browser), as a second witness to a skip that was counted.
//
// In Chrome on Android those same times ARE the count (setTrust; `sync=shown` asks for it anywhere, `sync=noprobe`
// puts it off). His second ask of 4 Dec 2026: "make sure that the app is instrumented so that all skips are counted.
// I want to see the counter on mobile, on Android ... I want it to be reported while I'm browsing things", and: "Make
// sure there is instrumentation that never skips. Don't optimize things for now. The goal is just to add
// instrumentation." What his Pixel 9 Pro XL showed (Android 17, Chrome 158; tools/sync-android.mjs sets the page's
// frames beside the times at which Android's compositor presented each of Chrome's buffers, `dumpsys SurfaceFlinger
// --latency`):
//
//   - Chrome's time for a picture is the compositor's own time for that buffer, read 0 to 4 ms after it (Chrome gives
//     it in steps of 4 ms). So there the browser can be believed. And the page's own lateness is a poor count there:
//     under Play in the Kagome print the rule above counted 5 skips while 41 pictures came late to the screen.
//
//   held    a picture came to the screen more than SHOWN_LATE_MS later than its frame allows: longer after the picture
//           before it than the frames between the two. The picture before it stood too long.
//   lost    two pictures came at one refresh: the first of them was never on the screen alone.
//
//   - The page's lateness (`late`) is then a skip's cause ("handed over 17.5 ms after the frame's time"), not a count
//     of its own; a lateness with no late picture is kept beside the count (stats().pageLate).
//   - The frame clock changes its beat there: 60 Hz at rest and under Play, the panel's 120 Hz while a finger is down.
//     The pacer (motion-60hz.js) takes some forty frames to follow and stays at 120 after the finger lifts. So each
//     picture is held against its own frame's interval, the pacer's frame being the most it may be (`due`, in
//     frame()), and a handover against the frame clock's own beat (handed()).
//   - A run of late pictures counts once for every five frames of it (MERGE_FRAMES): a print that runs at 40 frames a
//     second there goes on counting for as long as it runs.
//   - Beside Android's record, in Play (Kagome, Weave, Jets), with frames held up on purpose, and under a finger moved
//     by adb and by the browser (the pattern, a Length slider, the Surface): every late picture in the record was
//     inside a skip (from 5 of 5 in a run to 269 of 269), and no skip was without one. Not counted: a picture a part
//     of a refresh late (under SHOWN_LATE_MS).
//   - Checked on that one phone. Another Android browser's times are taken on trust.
//
// What no page can see on a computer: a frame handed over in time that the display did not show. With frames drawn ahead his Dell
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
const MERGE_FRAMES = 4;         // (slips within this many frames of a skip's first are that skip: a frame held, and the next one dropped to catch up. A run of late frames goes on counting: one skip for every five frames of it)
const RECENT_MS = 1500;         // (how long the mark stays red after a skip)
const GRACE_FRAMES = 3;         // (the first frames of a stretch of motion are not judged: the browser's own start from rest shows there, as a frame held or lost before anything was moving)
const LATE_SHARE = 0.32;        // (a picture handed over later than this share of a refresh after the frame's time has missed that refresh: 5.3 ms of 16.7 on his Dell, where half of such pictures were lost; see the head of this file)
// The beat of the browser's frame clock: the screen's refresh rate as far as a page can know it (clock(), below).
const CLOCK_KEEP = 60;          // (the last intervals of the clock that are kept)
const CLOCK_SHARE = 0.15;       // (the beat is the interval that this share of them did not exceed)
const CLOCK_FIRST = 16;         // (nothing is said of the clock before this many intervals)
const CLOCK_REST_MS = 100;      // (a longer interval is the clock at rest, not a beat of it)
const CLOCK_RATES = [24, 25, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240];
const CLOCK_HIGH_HZ = 126;      // (above 120 Hz + 5% snap: require sustained beats & consecutive fast pairs to rule out jitter/split ticks)
const CLOCK_HIGH_MIN_MS = 1000 / CLOCK_HIGH_HZ;
const CLOCK_FAST_UP_MIN_MS = 6.5;   // (clean 100–120 Hz beat band for fast 60 -> 120 Hz step-up; rejects < 6.5 ms split-tick noise)
const CLOCK_FAST_UP_MAX_MS = 10.5;
const CLOCK_FAST_UP_STREAK = 5;     // (5 consecutive clean < 10.5 ms intervals confirm 60 -> 120 Hz on finger-down)
const CLOCK_FAST_UP_HOLD_TICKS = 10; // (prevent stale 60 Hz samples in the 60-tick window from flipping back down while fast beats fill in)
/** Whether the current navigator is an iPhone/iPad (including iPadOS desktop-mode UA with touch points), whose displays top out at 120 Hz. */
export function defaultMaxClockHz(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return Infinity;
  const ua = String(nav.userAgent || '');
  if (/iPad|iPhone|iPod/.test(ua)) return 120;
  if (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1) return 120;
  return Infinity;
}
const SHOWN_LATE_MS = 5;        // (the browser's own times, where they are the count: a picture that came to the screen this much later than its frame allows was late. Chrome gives those times in steps of 4 ms, so a picture in time reads up to 3.7 ms late and one a refresh late at least 6.1, on panels of 60, 90, 120 and 144 Hz)
const IDLE_KEEP = 3.5;          // (a stretch goes on over this many frames in which the page had nothing to draw; after more, the next frame begins a new one)
const TRUST_REACH = 40;         // (the browser's times are the count for as long as one has come within this many frames)
const SCREEN_LAG = 2.5;         // (refreshes from a frame's time to its picture on the screen: 1.5, 2.5 or 3.5 from one browser session to the next, on his Dell)
const SCREEN_REACH = 1.6;       // (a refresh the screen passed over is this page's skip if a frame was due on the screen within this many refreshes of it)
export const STEADY_SLOW_SHARE = 0.45;  // (absolute slow-frame ceiling: catches steady crawls where usualMs is itself slow)

/**
 * Follow the frames a page draws. Every time is in milliseconds on the clock of requestAnimationFrame.
 * `trust`: the browser's own times for the frames are the count (setTrust says when: Chrome on Android).
 * `absSlowShare`: optional absolute slow-frame ceiling as a share of the frame beat (e.g. STEADY_SLOW_SHARE = 0.45)
 * so steady crawls where `usualMs` is itself elevated still record `slowFrames` and stage culprits in `cause`.
 * `maxClockHz`: optional upper ceiling for the measured frame-clock Hertz (defaults to 120 on iOS/iPadOS, Infinity elsewhere).
 */
export function createSyncMonitor({ ring = 512, log = 24, trust: trust0 = false, absSlowShare = 0, maxClockHz, targetHz: targetHz0 = 0, onColdStartHitch = null } = {}) {
  const tRaf = new Float64Array(ring), tPres = new Float64Array(ring), work = new Float64Array(ring), beat = new Float64Array(ring), due = new Float64Array(ring);
  const handMs = new Float32Array(ring).fill(-1);
  const linked = new Uint8Array(ring), judged = new Uint8Array(ring), heavy = new Uint8Array(ring), pos = new Uint8Array(ring);
  const usualBuf = new Float64Array(90), usualSort = new Float64Array(90), latBuf = new Float64Array(64), latSort = new Float64Array(64);
  const active = new Set();
  const capHz = maxClockHz > 0 ? maxClockHz : defaultMaxClockHz();
  let targetHz = Number.isFinite(targetHz0) && targetHz0 > 0 ? targetHz0 : 0;
  let floorMs = targetHz > 0 ? 1000 / targetHz : 0;
  let serial = -1, lastT = 0, inStreak = false, hz = 60, div = 1;
  let clockT = 0, clockPrev = 0;                   // (the last two times the frame clock came and the page had nothing to draw: idle())
  let streakFrom = 0;                              // (the number of the first frame of the stretch of motion that is running, or of the first frame after a reset)
  let n = 0, shown = 0, skips = 0, slow = 0, clockSkips = 0, lastSkipAt = -Infinity, lastSlowAt = -Infinity, worstWork = 0;
  let inTime = 0, gpuShown = 0, lastSkipScreen = false; // (skips with no JS lateness / GPU backpressure on Android; screen's own)
  let gpuOverrunStreak = 0, gpuQueueStreak = 0, lastGpuSkipFrame = -1e9;
  let usualN = 0, usualHead = 0, usual = 0, latN = 0, latHead = 0;
  let events = [], beside = [], besideN = 0, slowFrames = [];
  let coldStartHitches = 0, coldStartEvents = [];
  let lastShown = -1e9, lastHanded = -1e9, answerN = 0, answerHead = 0, answerWorst = 0;
  let trust = !!trust0;
  const tickGaps = new Float64Array(CLOCK_KEEP), tickSort = new Float64Array(CLOCK_KEEP), tickPairSort = new Float64Array(CLOCK_KEEP);
  const tickCont = new Uint8Array(CLOCK_KEEP);
  let tickLast = 0, tickN = 0, tickHead = 0, tickSince = 0, tickHz = 0, tickBroken = true; // (the frame clock's own beat: clock())
  let fastUpStreak = 0, fastUpSum = 0, fastUpHold = 0;
  const answerBuf = new Float64Array(64), answerSort = new Float64Array(64);
  const COARSE_WIN = 12, COARSE_MIN = 6;
  const coarseFlags = new Uint8Array(COARSE_WIN);
  let coarseHead = 0, coarseN = 0, coarseSum = 0, coarseTimerMs = 0;
  const isIntMs = (x) => Math.abs(x - Math.round(x)) < 1e-4;
  const recordCoarseSample = (isInt) => {
    const q = isInt ? 1 : 0;
    if (coarseN === COARSE_WIN) coarseSum -= coarseFlags[coarseHead];
    else coarseN++;
    coarseFlags[coarseHead] = q;
    coarseSum += q;
    coarseHead = (coarseHead + 1) % COARSE_WIN;
    coarseTimerMs = coarseN >= COARSE_MIN && coarseSum === coarseN ? 1.0 : 0;
  };
  const notes = new Map();

  function recordColdStartHitch(info) {
    const last = coldStartEvents.length > 0 ? coldStartEvents[coldStartEvents.length - 1] : null;
    if (last && last.frame === info.frame) {
      if (info.workMs > (last.workMs || 0)) last.workMs = info.workMs;
      if (info.clockMs > (last.clockMs || 0)) last.clockMs = info.clockMs;
      if (info.handedMs > (last.handedMs || 0)) last.handedMs = info.handedMs;
      if (info.cause && !last.cause) last.cause = info.cause;
      if (typeof onColdStartHitch === 'function') {
        try { onColdStartHitch({ ...last, updated: true }); } catch { /* ignore */ }
      }
      return last;
    }
    const entry = {
      at: info.at,
      frame: info.frame,
      pos: info.pos,
      kind: info.kind,
      ...(info.workMs > 0 ? { workMs: info.workMs } : {}),
      ...(info.clockMs > 0 ? { clockMs: info.clockMs } : {}),
      ...(info.handedMs > 0 ? { handedMs: info.handedMs } : {}),
      ...(info.cause ? { cause: info.cause } : {}),
    };
    coldStartHitches++;
    coldStartEvents.push(entry);
    if (coldStartEvents.length > log) coldStartEvents.shift();
    if (typeof onColdStartHitch === 'function') {
      try { onColdStartHitch({ ...entry }); } catch { /* ignore */ }
    }
    return entry;
  }

  const has = (s) => s >= 0 && s <= serial && s > serial - ring;
  /**
   * The browser's times are coming: one came within the last TRUST_REACH frames, or the stretch is no older than that.
   * (The time of a picture arrives some frames after its frame. On his Pixel 9 a lateness of the page in frames 5 to 7
   * of Play was counted before the first time had come, and the times then said those pictures were in time: one skip
   * of 45 with no late picture in Android's record.)
   */
  const timesComing = () => serial - lastShown <= TRUST_REACH || serial - streakFrom <= TRUST_REACH;
  /** The browser's times are the count now: asked for, and coming. */
  const trusted = () => trust && timesComing();
  const reaches = (e, s) => s >= e.anchor - MERGE_FRAMES && s <= e.anchor + MERGE_FRAMES;
  const find = (list, s) => { for (let i = list.length - 1; i >= 0; i--) if (reaches(list[i], s)) return list[i]; return null; };
  const blank = (s) => ({ at: tRaf[s % ring], anchor: s, first: s, last: s, kinds: [], refreshes: 0, cause: '', note: '', whys: [], handedMs: 0, shownMs: 0, clockMs: 0, beatMs: 0, gpuMs: 0, gpuQueueMs: 0, handMs: -1, shown: false, open: false, _clockCounted: false, _gpuShown: false });
  const isGpuShownEvent = (e) => !e.kinds.includes('gpu') && (e.kinds.includes('held') || e.kinds.includes('lost') || e.shown) && (!e.kinds.includes('late') || (has(e.anchor) && work[e.anchor % ring] < 4.5));
  function syncGpuShown(e) {
    const next = isGpuShownEvent(e);
    if (next !== e._gpuShown) {
      e._gpuShown = next;
      if (next) gpuShown++;
      else if (gpuShown > 0) gpuShown--;
    }
  }
  /** What a skip says of itself: how late on the screen, how late the page was, and what the page was doing. */
  function describe(e) {
    if (!e.kinds.some((k) => k !== 'screen')) { e.cause = e.whys.join('; '); return; }      // (the screen's own words)
    const parts = [];
    if (e.shown && e.shownMs > 0) parts.push(`${Math.round(e.shownMs)} ms late`);
    if (e.handedMs > 0) parts.push(`handed over ${e.handedMs.toFixed(1)} ms after the frame's time`);
    else if (e.clockMs > 0) parts.push(`the frame clock came ${e.clockMs.toFixed(1)} ms after the frame before, where ${e.beatMs.toFixed(1)} is the beat`);
    else if (e.shown && !e.kinds.includes('late')) parts.push(e.handMs >= 0 ? `the page handed it over in time, ${e.handMs.toFixed(1)} ms after the frame's time` : 'the page was in time');
    if (e.gpuMs > 0) parts.push(`GPU ${e.gpuMs.toFixed(1)} ms`);
    else if (e.gpuQueueMs > 0) parts.push(`GPU queue ${e.gpuQueueMs.toFixed(0)} ms`);
    const head = parts.join(', ');
    e.cause = head && e.note ? `${head}: ${e.note}` : head || e.note || e.whys.join('; ');
  }
  /** One more witness for the skip (or the report beside the count) e. Only a witness that counts adds to its refreshes. */
  function add(e, kind, s, slots, info, counting) {
    if (!e.kinds.includes(kind)) e.kinds.push(kind);
    if (counting) e.refreshes += slots;
    if (s < e.first) e.first = s;
    if (s > e.last) e.last = s;
    if (info) {
      if (info.handedMs > e.handedMs) e.handedMs = info.handedMs;
      if (info.shownMs > e.shownMs) e.shownMs = info.shownMs;
      if (info.clockMs > e.clockMs) { e.clockMs = info.clockMs; e.beatMs = info.beatMs; }
      if (info.gpuMs > e.gpuMs) e.gpuMs = info.gpuMs;
      if (info.gpuQueueMs > e.gpuQueueMs) e.gpuQueueMs = info.gpuQueueMs;
      if (info.handMs >= 0 && e.handMs < 0) e.handMs = info.handMs;
      if (info.why && !e.whys.includes(info.why)) e.whys.push(info.why);
    }
    if (kind !== 'screen' && !e.note) e.note = causeNear(e.first, e.last);
    if (counting && (kind === 'held' || kind === 'lost')) e.shown = true;
    describe(e);
  }
  /** What stood beside the count (b) is a witness of the skip e. */
  function merge(e, b) {
    for (const k of b.kinds) if (!e.kinds.includes(k)) e.kinds.push(k);
    if (b.first < e.first) e.first = b.first;
    if (b.last > e.last) e.last = b.last;
    if (b.handedMs > e.handedMs) e.handedMs = b.handedMs;
    if (b.shownMs > e.shownMs) e.shownMs = b.shownMs;
    if (b.clockMs > e.clockMs) { e.clockMs = b.clockMs; e.beatMs = b.beatMs; }
    if (b.gpuMs > e.gpuMs) e.gpuMs = b.gpuMs;
    if (b.gpuQueueMs > e.gpuQueueMs) e.gpuQueueMs = b.gpuQueueMs;
    if (e.handMs < 0) e.handMs = b.handMs;
    for (const w of b.whys) if (!e.whys.includes(w)) e.whys.push(w);
    if (!e.note) e.note = b.note || causeNear(e.first, e.last);
    describe(e);
  }
  function markClockSkip(e, isClockBy) {
    if (!e._clockCounted && !(e.handedMs > 0) && (e.clockMs > 0 || (isClockBy && e.kinds.includes('late')))) {
      e._clockCounted = true;
      clockSkips++;
    }
  }
  function unmarkClockSkipIfHanded(e) {
    if (e._clockCounted && e.handedMs > 0) {
      e._clockCounted = false;
      if (clockSkips > 0) clockSkips--;
    }
  }
  function counted(e, at) {
    const newest = at >= lastSkipAt;
    lastSkipAt = Math.max(lastSkipAt, at);
    if (newest) lastSkipScreen = e.kinds.includes('screen') && !e.kinds.includes('late') && !e.kinds.includes('gpu');
  }
  /**
   * A witness of a skip at the frame s: the page late for the frame (late), the screen's helper (screen), or the
   * browser's own time for the picture (held: on the screen late; lost: never on it). Which of them count depends on
   * the browser: where its times are trusted they are the count, and the page's lateness is kept beside it until the
   * picture's time is in; elsewhere the page's lateness and the helper count, and the browser's times stand beside.
   * true if the count of skips went up.
   */
  function slip(kind, s, slots, info = null) {
    const at = tRaf[s % ring];
    const counting = kind === 'screen' || kind === 'gpu' || (kind === 'late' ? !trusted() : trust);
    let e = find(events, s);
    if (e) {
      // (a skip is the screen's own, or the pipeline's, for as long as the page was not late near it)
      if ((kind === 'late' || kind === 'gpu') && !e.kinds.includes('late') && !e.kinds.includes('gpu')) inTime--;
      add(e, kind, s, slots, info, counting);
      if (counting) {
        unmarkClockSkipIfHanded(e);
        if (!trusted()) markClockSkip(e, serial - lastHanded > 90);
        syncGpuShown(e);
        counted(e, at);
      }
      return false;
    }
    if (!counting) {
      let b = find(beside, s);
      if (!b) {
        b = blank(s);
        b.open = trust && kind === 'late';         // (it waits for the browser's word on that picture: settle())
        beside.push(b); besideN++;
        if (beside.length > log) beside.shift();
      }
      add(b, kind, s, slots, info, false);
      return false;
    }
    e = blank(s);
    add(e, kind, s, slots, info, true);
    for (let k = beside.length - 1; k >= 0; k--) if (reaches(e, beside[k].anchor)) { merge(e, beside[k]); beside.splice(k, 1); besideN--; }
    events.push(e);
    if (events.length > log) events.shift();
    skips++;
    if (!e.kinds.includes('late') && !e.kinds.includes('gpu')) inTime++;
    syncGpuShown(e);
    if (!trusted()) markClockSkip(e, serial - lastHanded > 90);
    counted(e, at);
    return true;
  }
  /**
   * Where the browser's times are the count: a lateness of the page that no time has judged is counted after all, once
   * the times have stopped coming; one that the times have passed stays beside the count (its picture came in time).
   */
  function settle() {
    if (!trust) return;
    const coming = timesComing();
    for (let k = beside.length - 1; k >= 0; k--) {
      const b = beside[k];
      if (!b.open) continue;
      if (coming) { if (lastShown >= b.last + MERGE_FRAMES + 2) b.open = false; continue; }
      beside.splice(k, 1); besideN--;
      b.open = false;
      const e = find(events, b.anchor);
      if (e) { if (!e.kinds.includes('late') && !e.kinds.includes('gpu') && (b.kinds.includes('late') || b.kinds.includes('gpu'))) inTime--; merge(e, b); unmarkClockSkipIfHanded(e); syncGpuShown(e); continue; }
      events.push(b);
      if (events.length > log) events.shift();
      skips++;
      if (!b.kinds.includes('late') && !b.kinds.includes('gpu')) inTime++;
      syncGpuShown(b);
      markClockSkip(b, serial - lastHanded > 90);
      counted(b, b.at);
    }
  }
  /** What the page was doing in a slow frame at or just before the frames s0..s1, if it said. */
  function causeNear(s0, s1) {
    for (let s = s1; s >= s0 - 2; s--) if (has(s) && heavy[s % ring]) return notes.get(s) || `a frame of ${work[s % ring].toFixed(1)} ms`;
    return '';
  }
  /**
   * The browser has given a time for the picture of frame b: did it come to the screen when its frame allows, after
   * the picture before it? `due` is how long after that one it was to come: one frame, and the frames between in which
   * the page had nothing to draw. A picture or two with no time of their own are passed over.
   */
  function judge(b) {
    if (!has(b)) return;
    const ib = b % ring;
    if (judged[ib] || !(tPres[ib] > 0) || !linked[ib]) return;
    let a = b - 1, want = due[ib];
    for (; a >= b - 3 && has(a) && !(tPres[a % ring] > 0); a--) {
      if (!linked[a % ring]) return;                 // (the stretch began there: nothing to measure from)
      want += due[a % ring];
    }
    if (a < b - 3 || !has(a) || !(tPres[a % ring] > 0)) return;
    judged[ib] = 1;
    shown++;
    if (pos[ib] <= GRACE_FRAMES) return;
    const dP = tPres[ib] - tPres[a % ring], over = dP - want;
    if (dP > BREAK_MS) return;
    if (dP <= 1) {
      if (floorMs > 0 && (tRaf[ib] - tRaf[a % ring]) < 0.75 * floorMs) return;
      slip('lost', a, 1, { handMs: handMs[a % ring] });              // (two pictures at one refresh: the first was never seen)
    } else if (over > SHOWN_LATE_MS) {
      slip('held', b, Math.max(1, Math.round(over / Math.max(beat[ib], floorMs))), { shownMs: over, handMs: handMs[ib] });
    }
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
    recordCoarseSample(isIntMs(t));
    const T = 1000 / (displayHz > 0 ? displayHz : 60), d = Math.max(1, Math.round(everyNth || 1));
    const effBeat = Math.max(floorMs, d * T);
    // (the last time the frame clock was seen before this frame: at the last frame drawn, or at a frame since in which
    // the page had nothing to draw)
    const seen = Math.max(lastT, clockT < t ? clockT : clockPrev), still = seen - lastT;
    const dt = t - lastT, follows = inStreak && lastT > 0 && dt > 0 && dt <= BREAK_MS && still <= IDLE_KEEP * effBeat;
    const before = serial >= 0 ? pos[serial % ring] : 0;
    serial++;
    const i = serial % ring;
    pos[i] = follows ? Math.min(255, before + 1) : 0;
    if (!follows) streakFrom = serial;
    tRaf[i] = t; tPres[i] = 0; work[i] = 0; beat[i] = T; linked[i] = follows ? 1 : 0; judged[i] = 0; heavy[i] = 0; handMs[i] = -1;
    // (how long after the picture before it this one is due: the frames between in which the page had nothing to draw,
    // and one frame. A frame is d refreshes of the screen the pacer measured, or less where the frame clock itself
    // came sooner: Chrome on Android runs its frame clock at 60 Hz and, while a finger is down, at the panel's 120.)
    due[i] = follows ? still + Math.max(floorMs, Math.min(d * T, t - seen)) : 0;
    notes.delete(serial - ring);
    hz = displayHz > 0 ? displayHz : 60; div = d;
    if (follows) {
      n++;
      const clockGap = t - seen;
      const clockLimit = Math.max(1.4 * floorMs, (d + (d > 1 ? 0.55 : 0.4)) * T) + coarseTimerMs;
      if (pos[i] > GRACE_FRAMES) {
        if (clockGap >= clockLimit) slip('late', serial, Math.max(1, Math.round(clockGap / Math.max(T, floorMs)) - (floorMs > d * T ? 1 : d)), { clockMs: clockGap, beatMs: effBeat });
      } else if (clockGap >= 45) {
        recordColdStartHitch({ at: t, frame: serial, pos: pos[i], kind: 'clock', clockMs: clockGap });
      }
    }
    inStreak = true;
    lastT = t;
    settle();
    return serial;
  }
  /**
   * The frame clock came at time t and the page had nothing to draw (a hand that holds still for a frame, a slider
   * between two steps): the frame that follows is not late for the time that passed.
   */
  function idle(t) {
    if (!(t > 0) || !inStreak) return;
    if (t > clockT) { clockPrev = clockT; clockT = t; }
  }
  /**
   * The browser's frame clock came at time t: a frame in which it called one of the page's loops, whether anything
   * was drawn in it or not (ahead.js, onClock). From the beat of those times comes the screen's refresh rate, the
   * Hertz in the line (his ask of Fri 4 Dec 2026: "that indicator should also have a Hertz representing the
   * underlying screen. Which would be 120 in some situations. But I still aim to keep frames per second at 60").
   * The pacers measure the same clock for their own use (motion-60hz.js), and follow a change slowly on purpose.
   * This is the instrument's own word beside theirs: a page that draws 120 frames a second on a 120 Hz clock reads
   * `120 fps · 120 Hz`, and is seen to be off its 60.
   *
   * The beat is read from the SHORT intervals. A frame the page was late for, or was not called in, makes an
   * interval longer and never shorter: so the beat is the interval that 15% of the last 60 did not exceed (and at
   * least four of them: two stray short ones among the first few are not a faster screen), and of those within a
   * quarter of it the mean (a browser that gives its times in whole milliseconds has 16 and 17 for 16.7). Nothing
   * is said before sixteen intervals. A faster clock shows after nine of its beats; a slower one when fewer than
   * nine of the last sixty are fast, which is a second of it at 60 Hz. A rest of the clock is no interval.
   * Returns true if the rate changed.
   */
  const snapClockHz = (estRaw, hasFastBeats = false) => {
    const est = estRaw > capHz ? capHz : estRaw;
    let near = CLOCK_RATES[0];
    for (const r of CLOCK_RATES) {
      if (r > capHz) break;
      if (Math.abs(r - est) < Math.abs(near - est)) near = r;
    }
    const tol = hasFastBeats && (near === 60 || near === 120) ? 0.06 : 0.05;
    const got = Math.abs(near - est) <= tol * near ? near : Math.round(est);
    return got > capHz ? capHz : got;
  };
  function clock(t) {
    if (!(t > 0)) return false;
    const dt = t - tickLast;
    if (!(tickLast > 0) || dt < 0 || dt > CLOCK_REST_MS) {
      tickLast = t; tickBroken = true;
      fastUpStreak = 0; fastUpSum = 0; fastUpHold = 0;
      return false;
    }
    if (dt < 3.6) return false;                    // (the same frame again, or a burst of the browser's: no beat of the screen)
    tickLast = t;
    tickGaps[tickHead] = dt;
    tickCont[tickHead] = tickBroken ? 0 : 1;
    tickBroken = false;
    tickHead = (tickHead + 1) % CLOCK_KEEP;
    if (tickN < CLOCK_KEEP) tickN++;
    tickSince++;
    if (dt >= CLOCK_FAST_UP_MIN_MS && dt <= CLOCK_FAST_UP_MAX_MS) {
      fastUpStreak++;
      fastUpSum += dt;
    } else {
      fastUpStreak = 0;
      fastUpSum = 0;
    }
    if (fastUpHold > 0) fastUpHold--;
    if (tickN >= CLOCK_FIRST && tickHz > 0 && tickHz < 100 && fastUpStreak >= CLOCK_FAST_UP_STREAK) {
      const fastEst = Math.min(120, 1000 / (fastUpSum / fastUpStreak));
      const gotFast = snapClockHz(fastEst);
      if (gotFast > tickHz) {
        tickHz = gotFast;
        tickSince = 0;
        fastUpHold = CLOCK_FAST_UP_HOLD_TICKS;
        return true;
      }
    }
    if (tickN < CLOCK_FIRST || tickSince < 4) return false;
    tickSince = 0;
    const s = tickSort.subarray(0, tickN);
    s.set(tickGaps.subarray(0, tickN));
    s.sort();
    const recenter = (seed, loMul = 0.65, hiMul = 1.45) => {
      let c = seed;
      for (let pass = 0; pass < 3; pass++) {
        const lo = loMul * c, hi = hiMul * c;
        let sum = 0, k = 0;
        for (let i = 0; i < tickN && s[i] <= hi; i++) if (s[i] >= lo) { sum += s[i]; k++; }
        if (k > 0) c = sum / k;
      }
      return c;
    };
    const q = s[Math.max(3, Math.floor(CLOCK_SHARE * (tickN - 1)))];
    let c = recenter(q, 0.65, 1.45);
    let est = 1000 / c;
    if (est > CLOCK_HIGH_HZ) {
      let tightN = 0;
      const loT = 0.85 * c, hiT = 1.15 * c;
      for (let i = 0; i < tickN && s[i] <= hiT; i++) if (s[i] >= loT) tightN++;
      let pairN = 0, fastPairs = 0;
      const start = tickN < CLOCK_KEEP ? 0 : tickHead;
      const hiP = 1.2 * c;
      for (let i = 1; i < tickN; i++) {
        const idx = (start + i) % CLOCK_KEEP;
        if (!tickCont[idx]) continue;
        const g0 = tickGaps[(start + i - 1) % CLOCK_KEEP];
        const g1 = tickGaps[idx];
        tickPairSort[pairN++] = 0.5 * (g0 + g1);
        if (g0 <= hiP && g1 <= hiP) fastPairs++;
      }
      const needTight = Math.max(12, Math.ceil(0.5 * tickN));
      const needPairs = Math.max(6, Math.floor(0.25 * tickN));
      if (tightN < needTight) {
        let firstSlow = 0;
        while (firstSlow < tickN && s[firstSlow] < CLOCK_HIGH_MIN_MS) firstSlow++;
        if (firstSlow < tickN) {
          const slowSeed = s[firstSlow + Math.floor(CLOCK_SHARE * (tickN - 1 - firstSlow))];
          c = recenter(slowSeed, 0.55, 1.45);
        } else if (pairN >= 4) {
          const ps = tickPairSort.subarray(0, pairN);
          ps.sort();
          const pSeed = ps[Math.max(2, Math.floor(0.25 * (pairN - 1)))];
          let pSum = 0, pK = 0;
          for (let i = 0; i < pairN && ps[i] <= 1.25 * pSeed; i++) if (ps[i] >= 0.75 * pSeed) { pSum += ps[i]; pK++; }
          if (pK > 0) c = pSum / pK;
        }
        est = 1000 / c;
      } else if (fastPairs < needPairs && pairN >= 4) {
        const ps = tickPairSort.subarray(0, pairN);
        ps.sort();
        const pSeed = ps[Math.max(2, Math.floor(0.25 * (pairN - 1)))];
        let pSum = 0, pK = 0;
        for (let i = 0; i < pairN && ps[i] <= 1.25 * pSeed; i++) if (ps[i] >= 0.75 * pSeed) { pSum += ps[i]; pK++; }
        if (pK > 0) { c = pSum / pK; est = 1000 / c; }
      }
    }
    let fast120N = 0, fast120Sum = 0, slow60N = 0;
    for (let i = 0; i < tickN; i++) {
      const g = s[i];
      if (g >= 7.0 && g <= 9.4) { fast120N++; fast120Sum += g; }
      else if (g >= 14.5 && g <= 19.0) slow60N++;
    }
    const hasFastBeats = fast120N >= 4;
    if (
      est > 75 && est < 120
      && fast120N >= Math.max(4, Math.ceil(CLOCK_SHARE * tickN))
      && (slow60N >= 2 || (est > 100 && fast120N >= Math.ceil(0.35 * tickN)))
    ) {
      c = recenter(fast120Sum / fast120N, 0.80, 1.20);
      est = 1000 / c;
    }
    const got = snapClockHz(est, hasFastBeats);
    if (got < tickHz && fastUpHold > 0) return false;
    if (got === tickHz) return false;
    tickHz = got;
    return true;
  }
  /** A stream has come to rest (no name: all of them). The next frame begins a new stretch, and is not measured against the last. */
  function rest(stream) {
    if (stream === undefined || stream === null) active.clear();
    else active.delete(stream);
    if (active.size === 0) { inStreak = false; lastT = 0; clockT = 0; clockPrev = 0; gpuOverrunStreak = 0; gpuQueueStreak = 0; }
  }
  /** The browser's word on when the picture of frame s reached the screen. true if the count of skips went up. */
  function presented(s, t) {
    if (!has(s) || !(t > 0)) return false;
    const i = s % ring, was = skips;
    tPres[i] = t;
    if (s > lastShown) lastShown = s;
    const lat = t - tRaf[i];
    if (lat > 0 && lat < 500) { latBuf[latHead] = lat; latHead = (latHead + 1) % latBuf.length; if (latN < latBuf.length) latN++; }
    judge(s);
    for (let k = 1; k <= 3; k++) judge(s + k);        // (those after it that waited for this time)
    settle();
    return skips !== was;
  }
  /**
   * Frames drawn ahead (ahead.js): the frame of time t, in which the browser was handed the picture drawn last, was
   * out of the way lateMs after that time. true if that was too late for the refresh and is counted as a skip: more
   * than LATE_SHARE of a refresh (where the browser's own times are the count it is kept beside it until they say).
   */
  function handed(t, lateMs) {
    if (!(lateMs >= 0) || serial < 0 || !inStreak) return false;
    const i = serial % ring, T = 1000 / hz, drawBeat = T * div, effDrawBeat = Math.max(floorMs, drawBeat);
    if (!(t > tRaf[i]) || t - tRaf[i] > 1.6 * effDrawBeat) return false;    // (not the frame straight after the last drawing: at most one of the page's own frames later. The frame clock may run slower than the pacer has it: Chrome on Android, after a finger lifts)
    if ((div > 1 || floorMs > T) && handMs[i] >= 0 && lateMs <= 0.5 * effDrawBeat) return false; // (ignore duplicate empty-odd-beat handed() on paced 120 Hz div=2 unless a severe >0.5*effDrawBeat stall hits)
    answerBuf[answerHead] = lateMs; answerHead = (answerHead + 1) % answerBuf.length; if (answerN < answerBuf.length) answerN++;
    if (lateMs > answerWorst) answerWorst = lateMs;
    handMs[i] = lateMs;
    lastHanded = serial;
    recordCoarseSample(isIntMs(t) && isIntMs(lateMs));
    // (too late for its refresh: a share of the page's paced draw beat floored at targetHz, plus 1 ms slack when timestamps are 1 ms integer-quantized)
    const limit = LATE_SHARE * effDrawBeat + coarseTimerMs;
    if (pos[i] <= GRACE_FRAMES) {
      if (lateMs >= 25) recordColdStartHitch({ at: t, frame: serial, pos: pos[i], kind: 'handed', handedMs: lateMs });
      return false;
    }
    if (lateMs <= limit) return false;
    return slip('late', serial, Math.max(1, Math.round(lateMs / Math.max(T, floorMs))), { handedMs: lateMs });
  }
  /**
   * Record a completed GPU timer query overrun when SurfaceFlinger `shown` times are unavailable (!trusted()).
   * Single severe overruns (> 1.35x budget) or sustained back-to-back overruns (>= 2 frames > 1.05x budget)
   * surface as `gpu` skips so heavy desktop shaders cannot silently miss frames without telemetry.
   */
  function noteGpuOverrun(t, gpuMs, budgetMs = 1000 / 60) {
    if (trusted() || !(gpuMs > 0) || !(budgetMs > 0) || serial < 0 || !inStreak) return false;
    budgetMs = Math.max(floorMs, budgetMs);
    const i = serial % ring;
    if (pos[i] <= GRACE_FRAMES) { gpuOverrunStreak = 0; return false; }
    if (gpuMs <= budgetMs * 1.05) {
      gpuOverrunStreak = 0;
      return false;
    }
    gpuOverrunStreak += 1;
    if (gpuMs <= budgetMs * 1.35 && gpuOverrunStreak < 2) return false;
    if (serial - lastGpuSkipFrame <= 1) return false;
    const eExisting = find(events, serial);
    if (eExisting) {
      add(eExisting, 'gpu', serial, 0, { gpuMs }, true);
      lastGpuSkipFrame = serial;
      return false;
    }
    lastGpuSkipFrame = serial;
    return slip('gpu', serial, Math.max(1, Math.round(gpuMs / budgetMs)), {
      gpuMs,
      why: `GPU took ${gpuMs.toFixed(1)} ms (budget ${budgetMs.toFixed(1)} ms)`,
    });
  }
  /**
   * Record GPU command-queue backpressure detected via non-blocking WebGL2 fenceSync polling
   * when SurfaceFlinger `shown` times are unavailable (!trusted()). Catches cross-tab/cross-window
   * GPU contention where this tab's own shader work is light but shared GPU queues back up across vsyncs.
   */
  function noteGpuQueue(t, inFlight, oldestAgeMs, budgetMs = 1000 / 60) {
    if (trusted() || !(inFlight >= 0) || !(oldestAgeMs >= 0) || !(budgetMs > 0) || serial < 0 || !inStreak) return false;
    budgetMs = Math.max(floorMs, budgetMs);
    const i = serial % ring;
    if (pos[i] <= GRACE_FRAMES) { gpuQueueStreak = 0; return false; }
    if (inFlight < 1 || oldestAgeMs <= budgetMs * 1.15) {
      gpuQueueStreak = 0;
      return false;
    }
    gpuQueueStreak += 1;
    const severe = inFlight >= 2 && oldestAgeMs >= budgetMs * 1.85;
    const sustained = gpuQueueStreak >= 2;
    if (!severe && !sustained) return false;
    if (serial - lastGpuSkipFrame <= 1) return false;
    const why = `GPU queue backed up (${inFlight} frame${inFlight === 1 ? '' : 's'}, ${oldestAgeMs.toFixed(0)} ms)`;
    const eExisting = find(events, serial);
    if (eExisting) {
      add(eExisting, 'gpu', serial, 0, { gpuQueueMs: oldestAgeMs, why }, true);
      lastGpuSkipFrame = serial;
      return false;
    }
    lastGpuSkipFrame = serial;
    return slip('gpu', serial, Math.max(1, Math.round(oldestAgeMs / budgetMs)), {
      gpuQueueMs: oldestAgeMs,
      why,
    });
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
    const T = 1000 / hz, when = t - SCREEN_LAG * T;
    let best = -1, bd = Infinity;
    for (let s = serial; s >= 0 && s > serial - ring; s--) {
      const d = Math.abs(tRaf[s % ring] - when);
      if (d < bd) { bd = d; best = s; }
      if (tRaf[s % ring] < when - bd) break;                      // (the frames before this one are further off still)
    }
    if (best < 0 || bd > SCREEN_REACH * T) return false;          // (no frame of this page was due on the screen then)
    const i = best % ring;
    if (!linked[i] || pos[i] <= GRACE_FRAMES) return false;      // (the first frames of a stretch are not judged)
    const k = Math.max(1, Math.round(refreshes) || 1);
    slip('screen', best, k, { why: how === 'lost' ? 'a frame was left out on its way to the screen' : `its old picture stayed for ${k === 1 ? 'a refresh' : `${k} refreshes`}` });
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
    const beatBudget = Math.max(floorMs, beat[i] * div);
    if ((pos[i] <= GRACE_FRAMES || usualN < 20) && w >= 35) {
      const what = note ? String(note() || '') : '';
      recordColdStartHitch({ at: tRaf[i], frame: s, pos: pos[i], kind: 'work', workMs: w, cause: what });
    }
    const spike = usualN >= 20 && w > Math.max(1.8 * usual, usual + 2, 0.3 * beatBudget);
    const crawl = absSlowShare > 0 && pos[i] > GRACE_FRAMES && w > absSlowShare * beatBudget;
    if (spike || crawl) {
      isSlow = true;
      heavy[i] = 1;
      slow++;
      lastSlowAt = tRaf[i];
      const what = note ? String(note() || '') : '';
      if (what) notes.set(s, what);
      slowFrames.push({ at: tRaf[i], frame: s, ms: w, usualMs: usual, what });
      if (slowFrames.length > log) slowFrames.shift();
      for (const e of events) if (!e.note && s >= e.first - 2 && s <= e.last) { e.note = what || `a frame of ${w.toFixed(1)} ms`; describe(e); }
    }
    usualBuf[usualHead] = w; usualHead = (usualHead + 1) % usualBuf.length; if (usualN < usualBuf.length) usualN++;
    usualSort.set(usualBuf);
    const u = usualSort.subarray(0, usualN).sort();
    usual = u[usualN >> 1];
    return isSlow;
  }
  function reset() {
    n = 0; shown = 0; skips = 0; slow = 0; clockSkips = 0; lastSkipAt = -Infinity; lastSlowAt = -Infinity; worstWork = 0;
    events = []; beside = []; besideN = 0; slowFrames = []; notes.clear(); heavy.fill(0);
    coldStartHitches = 0; coldStartEvents = [];
    inTime = 0; gpuShown = 0; lastSkipScreen = false;
    gpuOverrunStreak = 0; gpuQueueStreak = 0; lastGpuSkipFrame = -1e9;
    latN = 0; latHead = 0; answerN = 0; answerHead = 0; answerWorst = 0;
    lastShown = -1e9; lastHanded = -1e9;
    streakFrom = Math.max(0, serial);
  }
  /** The browser's own times for the frames are the count (true) or stand beside it (false). The page says which, and starts afresh. */
  function setTrust(v) { if (!!v !== trust) streakFrom = Math.max(0, serial); trust = !!v; }
  /** Set target frame rate floor in Hz (e.g. 60 when locked to 60 Hz, 0 for native uncapped). */
  function setTargetHz(hzNext) {
    targetHz = Number.isFinite(hzNext) && hzNext > 0 ? hzNext : 0;
    floorMs = targetHz > 0 ? 1000 / targetHz : 0;
  }
  /**
   * The frames after number `since` that are still kept, oldest first, for a tool that holds the count against another
   * record of the screen (tools/sync-android.mjs): [number, the frame's time, how long after the picture before it
   * this one was due (0: the first of a stretch), the browser's time for the picture (0: none yet), how long after
   * the frame's time it was handed over (-1: not timed)].
   */
  function trace(since = -1) {
    const out = [];
    for (let s = Math.max(0, serial - ring + 1, since + 1); s <= serial; s++) { const i = s % ring; out.push([s, tRaf[i], linked[i] ? due[i] : 0, tPres[i], handMs[i]]); }
    return out;
  }
  function answerUsualOf() { answerSort.set(answerBuf); return answerSort.subarray(0, answerN).sort()[answerN >> 1]; }
  const told = (e) => {
    const o = { at: e.at, first: e.first, last: e.last, kinds: e.kinds.slice(), refreshes: e.refreshes, cause: e.cause };
    if (e.handedMs > 0) o.handedMs = e.handedMs;
    if (e.shownMs > 0) o.shownMs = e.shownMs;
    if (e.clockMs > 0) o.clockMs = e.clockMs;
    if (e.gpuMs > 0) o.gpuMs = e.gpuMs;
    if (e.gpuQueueMs > 0) o.gpuQueueMs = e.gpuQueueMs;
    return o;
  };
  function stats() {
    let latencyMs = 0;
    if (latN > 0) { latSort.set(latBuf); latencyMs = latSort.subarray(0, latN).sort()[latN >> 1]; }
    const byShown = trusted(), coming = shown > 0 && serial - lastShown <= 90;
    return {
      frames: n, shown, skips, slow, lastSkipAt, lastSlowAt,
      // of the skips, those that are the screen's alone (a helper's word: see screen()), and whether the last skip was one
      screenSkips: trust ? 0 : inTime, lastSkipScreen,
      clockSkips,
      causes: { clock: clockSkips },
      displayHz: hz, every: div, drawHz: hz / div, targetHz,
      // (the screen's refresh rate by the frame clock's own beat, 0 until it has been measured: clock())
      clockHz: tickHz,
      // how a skip is known: by the browser's own time for every picture on the screen ("shown": where those times are
      // trusted), by the time of every handover ("handover": frames drawn ahead), or by the frame clock alone ("clock")
      by: byShown ? 'shown' : serial - lastHanded <= 90 ? 'handover' : 'clock',
      // frames drawn ahead: how long after a frame's time the picture was handed over (the usual, and the worst), and from when that is too late
      handoverMs: answerN ? { usual: answerUsualOf(), worst: answerWorst } : null,
      lateAfterMs: LATE_SHARE * Math.max(floorMs, (1000 * div) / hz) + coarseTimerMs,
      coarseTimerMs,
      coldStartHitches,
      coldStartEvents: coldStartEvents.map((e) => ({ ...e })),
      // by the browser's times: from how much later than its frame allows a picture is late on the screen; of the skips,
      // those whose picture the page handed over in time; and the frames for which the page was late whose pictures
      // still came in time (beside the count)
      shownLateMs: SHOWN_LATE_MS, trust,
      inTimeSkips: trust ? inTime : 0,
      gpuShownSkips: trust ? gpuShown : 0,
      pageLate: trust ? { frames: besideN, events: beside.map(told) } : null,
      // the browser's own times for the frames, where it is asked: how many frames it gave a time for, and (where its
      // times stand beside the count: sync=probe) those it calls held or lost with no skip counted near them
      browser: coming ? { frames: shown, counted: trust, reports: trust ? 0 : besideN, latencyMs, events: trust ? [] : beside.map(told) } : null,
      usualMs: usual, worstMs: worstWork, latencyMs,
      events: events.map(told), slowFrames: slowFrames.map((f) => ({ ...f })),
    };
  }
  function windowMax(sinceSerial = -1) {
    let handoverMaxMs = 0;
    let workMaxMs = 0;
    let frames = 0;
    const start = Math.max(0, serial - ring + 1, (Number.isFinite(sinceSerial) ? sinceSerial : -1) + 1);
    for (let s = start; s <= serial; s++) {
      if (!has(s)) continue;
      frames++;
      const i = s % ring;
      if (handMs[i] > handoverMaxMs) handoverMaxMs = handMs[i];
      if (work[i] > workMaxMs) workMaxMs = work[i];
    }
    return { serial, frames, handoverMaxMs, workMaxMs };
  }
  return { frame, idle, clock, /** The screen's refresh rate by the frame clock's beat; 0: not measured yet. */ clockHz: () => tickHz, rest, presented, handed, noteGpuOverrun, noteGpuQueue, screen, ended, reset, setTrust, setTargetHz, trace, windowMax, stats, /** How many skips so far (cheap: for a caller that asks in every frame). */ skips: () => skips };
}

const plural = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
const hzText = (x) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1));

/**
 * What the mark beside the frame rates says, from stats(): a dot and up to three words. `tone` of each is one of faint
 * (nothing measured yet), ok, warn, bad, screen. A skip turns the dot and its count red for a second and a half (the
 * screen's blue, if it was the screen's own), then amber until the meter is reset. `solid` says every handover is
 * being timed (frames drawn ahead); a hollow dot stands on the frame clock alone. `ring` says the screen itself is
 * being watched (st.screen, from screen.js: a helper counts the refreshes the display passes over), and `screens` how
 * many of the skips are the screen's own. There is one count of skips, `skips`: `screens` is a share of it. Where the
 * browser's own times are the count (st.by 'shown': Chrome on Android) the dot is solid too, and the face has the
 * rate and the count alone.
 * (`slow` is kept empty: a long drawing is named in the tooltip, as the cause of a skip.)
 */
export function syncMark(st, now = 0) {
  const rate = `${hzText(st.drawHz || 60)} Hz`, ring = !!(st.screen && st.screen.state === 'watching');
  if (!st.frames && !st.skips) return { dot: 'faint', solid: false, ring, rate: 'sync', rateTone: 'faint', skips: '', skipTone: 'faint', screens: '', slow: '' };
  const recent = st.skips > 0 && now - st.lastSkipAt < RECENT_MS, hot = recent ? (st.lastSkipScreen ? 'screen' : 'bad') : 'warn';
  const tone = st.skips > 0 ? hot : st.frames < 20 ? 'faint' : 'ok';
  return {
    dot: tone, solid: st.by === 'handover' || st.by === 'shown', ring,
    rate, rateTone: st.frames < 20 && !st.skips ? 'faint' : 'ink',
    skips: st.skips > 0 ? plural(st.skips, 'skip') : '', skipTone: hot,
    screens: st.screenSkips > 0 ? `${st.screenSkips} the screen's` : '',
    slow: '',
  };
}

const KIND = { late: 'the page was late for the frame', held: 'the browser says shown late', lost: 'the browser says never shown', screen: 'the screen did not show a frame handed over in time', gpu: 'the GPU missed the frame budget' };
// (where the browser's times are the count, they are not a second opinion: they say what the screen did)
const KIND_SHOWN = { ...KIND, held: 'the picture came late to the screen', lost: 'a picture never reached the screen' };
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
  const out = [], byShown = st.by === 'shown', kind = byShown ? KIND_SHOWN : KIND;
  const rate = `${hzText(st.drawHz || 60)} Hz` + (st.every > 1 ? ` (every ${st.every === 2 ? 'second' : st.every === 3 ? 'third' : st.every + 'th'} refresh of a ${hzText(st.displayHz)} Hz screen)` : '');
  if (!st.frames && !st.skips) out.push(`Sync: nothing has moved yet. Drawn at ${rate}.`);
  else if (!st.skips) out.push(`Sync: ${plural(st.frames, 'frame')} at ${rate}, none skipped.`);
  else {
    const last = st.events[st.events.length - 1];
    const how = last ? `${last.kinds.map((k) => kind[k] || k).join(', ')}${last.cause ? `; ${last.cause}` : ''}` : '';
    out.push(`Sync: ${plural(st.skips, 'skip')} in ${plural(st.frames, 'frame')} at ${rate}${how ? ` (the last: ${how})` : ''}.`);
    if (st.screenSkips > 0) out.push(`${st.screenSkips === st.skips ? (st.skips === 1 ? 'It is' : 'All are') : `${st.screenSkips} of them ${st.screenSkips === 1 ? 'is' : 'are'}`} the screen's own: the page's picture was handed over in time, and the display kept its old one or left it out.`);
  }
  if (st.slow) {
    const f = st.slowFrames[st.slowFrames.length - 1];
    out.push(`${plural(st.slow, 'long drawing')}${f ? ` (the last ${f.ms.toFixed(1)} ms where ${f.usualMs.toFixed(1)} is usual${f.what ? `: ${f.what}` : ''})` : ''}.`);
  }
  if (byShown) {
    // (the count is the screen's own here: what the browser says of every picture, which on Android is what the system
    // presented. The page's own lateness is the cause it gives, and stands beside the count where the picture still
    // came in time.)
    out.push(`This browser says when each picture reached the screen, and here that is the count: a skip is a picture that came more than ${st.shownLateMs || SHOWN_LATE_MS} ms later than its frame allows, or one that never reached the screen.`);
    if (st.inTimeSkips > 0) out.push(`${st.inTimeSkips === st.skips ? (st.skips === 1 ? 'Its picture was' : 'The pictures of all of them were') : `The pictures of ${st.inTimeSkips} of them were`} handed over by the page in time, and late on the way to the screen.`);
    const more = st.pageLate ? st.pageLate.frames : 0;
    if (more > 0) out.push(`The page was late for ${more} more frame${more === 1 ? '' : 's'} whose picture${more === 1 ? '' : 's'} still came in time: not counted.`);
    return out.join(' ');
  }
  if (ahead) out.push(`Each frame is drawn ahead and its handover timed: a skip is a picture handed to the browser more than ${(st.lateAfterMs || LATE_SHARE * 1000 / 60).toFixed(1)} ms after the frame's time, too late for that refresh, or a frame that came late.`);
  else out.push('Frames are drawn inside the browser\'s call (sync=direct): one that takes a moment longer misses the screen, and a page cannot count those. Only a frame that came late is counted.');
  out.push(screenSentence(st.screen));
  if (st.browser) out.push(`The browser's own times for the frames (sync=probe) call ${st.browser.reports} more late or lost; they are not counted.`);
  return out.join(' ');
}

/**
 * What the middle number of the line is, in a sentence for its note: the screen's refresh rate (his ask of Fri 4 Dec
 * 2026: "that indicator should also have a Hertz representing the underlying screen. Which would be 120 in some
 * situations. But I still aim to keep frames per second at 60"). A page knows that rate only as the beat of the
 * browser's frame clock (clock(), above; before anything has moved, what the pacer made of it when the page opened).
 * `paceHz` and `every`: the rate the page's pacer goes by, and every how-manyth refresh it draws; where the pacer
 * has not followed the clock yet, the sentence says so. `phone`: Chrome on Android, whose frame clock need not be
 * the panel's: on a Pixel 9 Pro XL it ran at 60 Hz at rest and under Play, and at the panel's 120 Hz while a finger
 * was down.
 */
export function screenRateNote(hz, { paceHz = 0, every = 1, phone = false } = {}) {
  const h = hz > 0 ? hz : 60, p = paceHz > 0 ? paceHz : h, d = Math.max(1, Math.round(every || 1));
  const nth = d === 2 ? 'second' : d === 3 ? 'third' : `${d}th`;
  let s = `The screen: ${hzText(h)} Hz, by the beat of the browser's frame clock`;
  if (p !== h) s += `; the page paces itself by ${hzText(p)} Hz just now.`;
  else s += d > 1 ? `; the page draws every ${nth} refresh, ${hzText(h / d)} frames a second.` : '.';
  if (phone) s += ' On a phone the browser may run that clock slower than the panel refreshes (Chrome on a Pixel 9: 60 Hz under Play, 120 Hz under a finger), and a page cannot see the panel itself.';
  return s;
}

/**
 * `sync=` in the address (its query or its hash; `msync=` too): `direct` draws inside the browser's call, as the page
 * did before 4 Dec 2026; `probe` also asks the browser when each frame was shown, and keeps what it says beside the
 * count; `shown` asks it and makes its times the count (as the page does of itself in Chrome on Android, where those
 * times are the system's own); `noprobe` does not ask it, there either; `screen` listens to the helper that counts
 * the refreshes the display passes over (screen.js) and `noscreen` stops listening (`screen` is null where the
 * address says neither: the page then does as it last did).
 */
export function parseSyncConfig(search = '', hash = '') {
  const m = /(?:^|[?&#])m?sync=([a-z0-9]+)/i.exec(`${search || ''}&${String(hash || '').replace(/^#/, '')}`);
  const v = m ? m[1].toLowerCase() : '';
  return { ahead: !(v === 'direct' || v === 'off' || v === '0'), probe: v === 'probe' || v === 'shown', shown: v === 'shown', noprobe: v === 'noprobe', screen: v === 'screen' ? true : v === 'noscreen' ? false : null };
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
  const usePostTask = typeof scheduler === 'object' && scheduler !== null && typeof scheduler.postTask === 'function';
  if (!usePostTask && typeof MessageChannel !== 'function') return { arm() {}, after(fn) { setTimeout(fn, 0); }, close() {} };
  const ch = usePostTask ? null : new MessageChannel(), later = [];
  let armed = false, cur = -1, closed = false;
  const run = () => {
    if (closed || !armed) return;
    const t = performance.now(), s = cur;
    armed = false; cur = -1;
    if (s >= 0) ended(s, t);
    while (later.length) { const fn = later.shift(); try { fn(); } catch (err) { console.error(err); } }
  };
  if (ch) {
    ch.port1.onmessage = run;
    if (typeof ch.port1.unref === 'function') ch.port1.unref();
    if (typeof ch.port2.unref === 'function') ch.port2.unref();
  }
  // Same Chromium DeferRendererTasksAfterInput guard as ahead.js: if discrete input preempts the
  // post-frame end-of-work task, flush immediately before the scheduler defers tasks across the vsync.
  const rescueTypes = ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel', 'keydown', 'keyup'];
  const onInput = (ev) => { if (ev && ev.isTrusted && armed) run(); };
  const hasWin = typeof window === 'object' && window && typeof window.addEventListener === 'function';
  if (hasWin) {
    const opts = { capture: true, passive: true };
    for (const type of rescueTypes) window.addEventListener(type, onInput, opts);
  }
  const post = () => {
    if (armed || closed) return;
    armed = true;
    if (usePostTask) scheduler.postTask(run, { priority: 'user-blocking' }).catch((err) => console.error(err));
    else ch.port2.postMessage(0);
  };
  return {
    arm(n) { cur = n; post(); },
    after(fn) { later.push(fn); post(); },
    /** Let go of the clock (outside a browser an open port keeps the process alive). */
    close() {
      closed = true;
      if (hasWin && typeof window.removeEventListener === 'function') {
        const opts = { capture: true, passive: true };
        for (const type of rescueTypes) window.removeEventListener(type, onInput, opts);
      }
      if (ch) { ch.port1.close(); ch.port2.close(); }
    },
  };
}
