// screen.js — the screen's own word on its refreshes, from a helper outside the page.
//
// His words (Fri 4 Dec 2026), to "Feed the mark from the native counter, so the Dell's own skips show on it?":
// "Yes, build it". The sync mark (vsync.js) counts a skip when the page handed its picture over late. A picture
// handed over in time that the display still did not show is beyond any page: on his Dell about one refresh in 19 s
// (tools/frame-truth, "With nothing recording"). A helper on the Mac counts those with no recording,
//
//   node tools/frame-truth/present-live.mjs
//
// (two small see-through windows on each display that ask the system when each of their frames was presented), and
// tells whoever listens on http://127.0.0.1:8949/events. This module listens, when asked (`sync=screen` in the
// address, or fn.sync.set({ screen: true })), and hands each refresh that the display the page's window is on passed
// over to the monitor, placed on the page's own clock. Nothing is asked of any other computer: the address is this
// one's own, and a page that was not asked never tries.
//
// What comes (Server-Sent Events, a line of JSON each):
//   hello / displays   the displays as the helper sees them: id, name, x, y, w, h (points from the main display's top
//                      left, which is what screenX and screenY count in), and how many counters are judging on each
//   beat               about four a second for each display: the helper's clock (nowMs) and how many counters judge
//   skip               atMs, n, how: at the refresh at atMs the display did not show the frame that was due.
//                      how is "held" (its old picture stayed, for n refreshes) or "lost" (the window server left a
//                      frame out on its way to the screen). seen of the `of` counters saw it: one counter alone may
//                      have been late itself, so only what all of them saw is handed on.
// The helper's times are on the Mac's host clock. The page's clock runs at the same rate from another zero: the
// smallest of (arrival - nowMs) over the last beats is the offset, good to a millisecond.

export const SCREEN_URL = 'http://127.0.0.1:8949';
const RETRY_MS = [2000, 4000, 8000, 16000, 30000];        // (a helper that is not there is asked again, less and less often)
const BEAT_MS = 2000;                                     // (no beat for this long: the helper's counters are not judging)

const LOOPBACK = 'http://127.0.0.1:';                     // (this computer, and the only address the page ever makes)
/**
 * A helper's address on this computer, from a port number or from http://127.0.0.1:PORT (or localhost). Anything
 * else is refused: the page asks no other machine.
 */
export function screenUrlOf(v) {
  const m = /^(?:http:\/\/(?:127\.0\.0\.1|localhost):)?(\d{2,5})\/?$/.exec(String(v == null ? '' : v));
  const port = m ? Number(m[1]) : 0;
  return port >= 80 && port <= 65535 ? LOOPBACK + port : null;
}

/**
 * Which of the helper's displays holds the point (cx, cy), in points from the main display's top left; null if none
 * does (the helper may watch one display only: another display's skips are not this window's).
 */
export function pickDisplay(displays, cx, cy) {
  if (!displays || !displays.length) return null;
  for (const d of displays) if (cx >= d.x && cx < d.x + d.w && cy >= d.y && cy < d.y + d.h) return d;
  return null;
}

/** The helper's clock against the page's: the smallest of (arrived - sent) over the last `keep` messages. */
export function createClockMap(keep = 40) {
  const buf = [];
  return {
    note(sent, arrived) { if (sent > 0 && arrived > 0) { buf.push(arrived - sent); if (buf.length > keep) buf.shift(); } },
    get offset() { return buf.length ? Math.min(...buf) : null; },
    reset() { buf.length = 0; },
  };
}

const middleOfWindow = () => (typeof window === 'undefined' ? [0, 0] : [window.screenX + window.outerWidth / 2, window.screenY + window.outerHeight / 2]);

/**
 * The link to the helper. onHeld(t, n, how) is called for each refresh at which the page's display did not show the
 * frame that was due (t on the page's clock; how: 'held' or 'lost') and answers whether the page counted it;
 * onChange() when the state changes. Nothing happens until set(true).
 */
export function createScreenLink({ onHeld = () => false, onChange = () => {}, now = () => performance.now(), where = middleOfWindow, Source = typeof EventSource === 'function' ? EventSource : null, timers = globalThis, log = 40 } = {}) {
  let url = SCREEN_URL, asked = false, paused = false, es = null, open = false, everOpen = false, tries = 0, retry = 0, watch = 0;
  let displays = [], mine = null, of = 0, beatAt = -1e9, said = 'off';
  const clock = createClockMap();
  let tally = { told: 0, counted: 0, atRest: 0, alone: 0, elsewhere: 0 }, events = [];

  // (watching only once a beat has set the helper's clock against the page's: a skip told before that could not be placed)
  const state = () => (!asked ? 'off' : !Source ? 'absent' : open ? (clock.offset === null ? 'asking' : mine && of > 0 && now() - beatAt < BEAT_MS ? 'watching' : 'blind') : everOpen || tries > 0 ? 'absent' : 'asking');
  function changed() { const s = state(); if (s !== said) { said = s; onChange(s); } }
  function place() {
    const [cx, cy] = where();
    const d = pickDisplay(displays, cx, cy);
    if ((d && d.id) !== (mine && mine.id)) { of = d ? d.of || 0 : 0; beatAt = d && d.of ? now() : -1e9; }
    mine = d;
  }
  function onMessage(ev) {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    const t = now();
    if (m.t === 'hello' || m.t === 'displays') {
      displays = Array.isArray(m.displays) ? m.displays : [];
      mine = null;
      place();
    } else if (m.t === 'beat') {
      clock.note(m.nowMs, t);
      place();
      if (mine && m.display === mine.id) { of = m.of || 0; beatAt = t; }
    } else if (m.t === 'skip') {
      place();
      if (!mine || m.display !== mine.id) { tally.elsewhere++; return; }
      const off = clock.offset;
      if (off === null || !(m.atMs > 0)) return;
      const at = m.atMs + off, n = Math.max(1, Math.round(m.n) || 1), how = m.how === 'lost' ? 'lost' : 'held', all = m.seen >= m.of && m.of > 0;
      tally.told++;
      let counted = false;
      if (!all) tally.alone++;
      else { counted = !!onHeld(at, n, how); if (counted) tally.counted++; else tally.atRest++; }
      events.push({ at, n, how, seen: m.seen, of: m.of, counted, heardAt: t });
      if (events.length > log) events.shift();
    }
    changed();
  }
  function close() {
    if (es) { es.onopen = es.onmessage = es.onerror = null; try { es.close(); } catch { /* gone */ } es = null; }
    open = false;
  }
  function connect() {
    timers.clearTimeout(retry); retry = 0;
    if (!asked || paused || es || !Source) return;
    let src;
    try { src = new Source(`${url}/events`); } catch { src = null; }
    if (!src) { tries++; changed(); return; }
    es = src;
    src.onopen = () => { open = true; everOpen = true; tries = 0; changed(); };
    src.onmessage = onMessage;
    // (the browser would ask again by itself every few seconds for ever, each time with a line in the console: this asks, less and less often)
    src.onerror = () => {
      close();
      displays = []; mine = null; of = 0; clock.reset();
      const wait = RETRY_MS[Math.min(tries, RETRY_MS.length - 1)];
      tries++;
      if (asked && !paused) retry = timers.setTimeout(connect, wait);
      changed();
    };
  }
  function set(on, at = null) {
    const u = at ? screenUrlOf(at) : null;
    if (at && !u) return false;
    if (u && u !== url) { url = u; close(); everOpen = false; }
    asked = !!on;
    tries = 0;
    timers.clearInterval(watch); watch = 0;
    if (asked) {
      // (a helper that stops answering without closing the line: the beats stop, and the mark must say so)
      watch = timers.setInterval(() => { if (open) { place(); changed(); } }, 1000);
      if (watch && typeof watch.unref === 'function') watch.unref();
      connect();
    } else { timers.clearTimeout(retry); retry = 0; close(); displays = []; mine = null; of = 0; clock.reset(); everOpen = false; }
    changed();
    return true;
  }
  return {
    set,
    /** The page is out of sight: let go of the helper (it then puts its counters away), and ask again when seen. */
    pause() { if (paused) return; paused = true; timers.clearTimeout(retry); retry = 0; close(); changed(); },
    resume() { if (!paused) return; paused = false; tries = 0; connect(); changed(); },
    reset() { tally = { told: 0, counted: 0, atRest: 0, alone: 0, elsewhere: 0 }; events = []; },
    state,
    stats() {
      return {
        asked, state: state(), url,
        display: mine ? { id: mine.id, name: mine.name || '', hz: mine.hz || 0 } : null, counters: of,
        // on this display, since the last reset: what the helper told of; of that, what the page counted as a skip,
        // what fell while the page was at rest, and what one counter alone saw (not handed on); and what it told of
        // other displays
        told: tally.told, counted: tally.counted, atRest: tally.atRest, alone: tally.alone, elsewhere: tally.elsewhere,
        clockOffsetMs: clock.offset, events: events.map((e) => ({ ...e })),
      };
    },
  };
}
