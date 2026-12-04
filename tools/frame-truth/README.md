# frame-truth: which frames reached the screen

A page can produce a frame on time and hand it to the browser, and the frame can still never appear.
Nothing inside the page sees that: `requestAnimationFrame` timestamps stay regular, Chrome's own
"frame presented" time on macOS is an estimate, and a page that records its own screen loses about one
frame in eight in the recording itself. This tool reads the answer off the composited screen, from
outside the browser.

Why it exists and what it found on the M5 with the Dell attached:
[docs/reports/120hz-shown-frames-report.html](../../docs/reports/120hz-shown-frames-report.html).

## How it works

1. The page draws a **code strip**: a row of 26 square cells holding the low 16 bits of its frame
   counter. `docs/120hz-sync-test-fable.html` draws one in its canvas (above the VSYNC pad);
   `code-strip.js` adds one to any page, in the top-left corner.
2. `gtcap` records a tight rectangle around the strip with ScreenCaptureKit, at the refresh rate of the
   display, and decodes the counter from every frame the window server composited. A refresh with no
   new content comes back as an explicit *idle* row, so a held frame is proven, not inferred.
3. `analyze.mjs` walks the rows: frames shown, refreshes held, counter values that never appeared,
   and each break in the cadence by its kind.
4. With a second display attached, `gtcap clocks` reads each display's refresh clock before and after
   the recording, and the analysis sorts the breaks by how the two clocks were aligned.

## Live, beside the page

```bash
node tools/frame-truth/live.mjs
```

Start that in a terminal on the Mac, open http://127.0.0.1:8947/ (the recorder serves the fork page
itself) and press **Screen check**. The Pages copy of the page works too: Chrome then asks once whether
the page may access other apps and services on this device, because a web page is reaching a program
on the same Mac. The recorder follows the strip and tells the page each time the cadence breaks;
the page shows `SCREEN … SKIP n … lost m … SHOWN STREAK` as its third HUD line. The terminal prints a
line every 5 s. It listens on `127.0.0.1:8947` only and answers pages from `yaroslavvb.github.io`,
localhost and the tailnet (`--allow-origin` adds one).

## Measure a page

```bash
node tools/frame-truth/measure.mjs --url https://yaroslavvb.github.io/animated-groups-fable/120hz-sync-test-fable.html
```

```bash
node tools/frame-truth/measure.mjs --url http://localhost:8936/some-page.html --inject --seconds 20
```

`measure.mjs` opens the page in a plain Chrome window (its own profile under `~/.cache/frame-truth`, no
automation flags beyond the debugging port) on the built-in display, records for 20 s, and prints
(this one is a five-minute run with the panel at 60 Hz, the long lines cut short):

```
display 1: 60 Hz, 299 s recorded, 17815 frames shown (59.58/s), usual 1 refresh(es) per frame
never shown: 125 frames (0.42/s), of which with the window server's idle notice: 93 (0.31/s)
held refreshes: 125 (0.42/s); frames off cadence: 125 (0.42/s); durations {"1":17690,"2":125}
never shown in each 10 s: 5 17 20 2 1 3 3 3 4 3 3 3 2 4 0 0 0 1 0 1 0 2 6 0 2 0 8 6 11 15
hitches: 112 (0.375/s): 78 kept the old frame for a refresh, 25 showed the next frame a refresh early, 0 arrived a refresh late, 0 jumped a frame, 9 other
page: rAF 59.88 Hz, intervals 15.6..17.8 ms, 0 over 1.5 refreshes, lag 0.1 ms, js 0.2 ms
of the frames never shown: 84 had clean rAF timing (lost after JavaScript), 0 had a late rAF, 41 are older than the page's trace
rAF timestamp to screen: 41.15 ms (2.47 refreshes)
clocks: this display 60.00012 Hz, the other 59.99674 Hz; the two realign every 295.9 s, and this recording saw 101% of that (…)
kept the old frame, by how long before the other display's next refresh: … 7-8 ms: 13 of 1065; 8-9 ms: 20 of 1255; 9-10 ms: 17 of 1065; …
next frame early, by the same: … 12-13 ms: 7 of 1065; 13-14 ms: 5 of 1065; …
```

Options:

| option | meaning |
| --- | --- |
| `--display builtin\|main\|other\|ID` | which display the window goes on (`gtcap displays` lists them) |
| `--inject` | add the code strip to a page that draws none |
| `--setup "js"` | JavaScript run in the page after load: start the animation you want measured |
| `--dump "js"` | an expression evaluated in the page when the recording ends, kept in `page.json` as `dump`: the page's own account of its frames (on the Fenchel–Nielsen page, `window.fn.sync.get()`), to set beside the screen's |
| `--other still\|anim\|watch` | what the other display does meanwhile: a still window over it, a 60 fps animation over it, or log each of its updates |
| `--pres` | on the fork page, also record Chrome's `presentationTime` per frame, to compare it with the screen |
| `--trace` | also save a Chrome trace (`gpu`, `viz`) as `trace.json` |
| `--flags "..."` | extra Chrome flags, e.g. `--enable-features=VSyncAlignedPresentation` |
| `--native` | record `native-strip` (a plain Core Animation app drawing the same strip) instead of a page: a control for the browser |
| `--native-args "..."` | extra arguments for `native-strip`: `"--plain --no-activate --origin 1700,150 --size 360,250"` is a small quiet window for a long run |
| `--drive drag\|wheel` | a hand on the page for the whole recording, sent through the browser (real mouse and wheel events): a drag round a circle, or a steady two-finger scroll whose direction goes round. `--drive-at "x,y,r"` (or an expression giving `{x, y, r}`) says where, `--drive-turn SECONDS` how long a round takes |
| `--watch-this` | also log every update of the recorded display itself, with each changed region (`gt.csv.watch.csv`; `--watch-width` sets the log's scale, 752 px by default). A refresh with no row, or an *idle* row, is one at which nothing on the display changed |
| `--with-native` | `native-strip` in a small window beside the page, in the same recording: with `--watch-this`, each refresh at which the page's strip kept its frame is then seen to be the browser's (the native box changed) or the display's (nothing changed) |
| `--beside "none:15,repaint:15,move:15,resize:15"` | a second small Chrome window beside the page, and what is done to it in turn (seconds each), once every `--beside-every` ms: nothing, a repaint, a move by 2 points, a resize by 2 points. What was done and when is kept in `page.json` as `beside` |
| `--no-record` | open and set up the page and read its trace, but record nothing (works with the screen locked) |
| `--no-clocks` | do not read the displays' clocks (3 s before and 3 s after the recording, only when a second display is attached) |
| `--json` | print the whole summary as JSON; it is always saved as `runs/<tag>/summary.json` |

The pieces also run alone:

```bash
tools/frame-truth/gtcap record --seconds 20 --out /tmp/gt.csv
```

```bash
tools/frame-truth/gtcap clocks --seconds 3
```

```bash
tools/frame-truth/gtcap windows
```

```bash
python3 tools/frame-truth/display-timings.py
```

```bash
node tools/frame-truth/analyze.mjs tools/frame-truth/runs/<tag>
```

From a script, `analyze(dir, { perFrame: true })` also returns the fate of each frame: `perFrame` (`[n, the
frame's rAF time, when it was on the screen]` for every frame shown) and `neverShownFrames` (`[n, its rAF time, 1 if
proven]`). With them a page's own account of its frames (`--dump`) can be set beside the screen's frame by frame.
`standalone/fenchel-nielsen/tools/sync-vs-screen.mjs` does that for the Fenchel–Nielsen page's sync mark: it
starts Play, can hold frames up on purpose (`--stall 1500:12`) or switch the way the page draws in turn
(`--toggle 5000`), and prints the screen's skips, the mark's count, and which of each the other has.

```bash
node tools/frame-truth/selftest.mjs
```

```bash
node tools/frame-truth/test-analyze.mjs
```

```bash
node tools/frame-truth/test-fork-page.mjs http://127.0.0.1:8936/120hz-sync-test-fable.html
```

`gtcap windows` prints the windows now on screen as JSON, each with its app, layer and frame and no
title: enough to say whose a changed region in `gt.csv.watch.csv` was.
`gtcap clocks` prints each display's refresh rate and the time of its latest refresh, from a display
link on each; ScreenCaptureKit's display times sit 0.5 ms after those ticks on both displays.
`display-timings.py` prints the rate each display mode is specified to run at, from the system's
timing tables (read-only): the Dell's 4K timing is 59.9966 Hz, the panel's settings 60 and 59.9401.
`selftest.mjs` needs no screen (CDP client, the injected strip). `test-analyze.mjs` needs none either:
it checks the analysis against made-up recordings with one break of each kind planted at a known
refresh. `test-fork-page.mjs` checks the fork page headlessly against a stand-in recorder. `native-strip.swift` is the control for the browser: the
same strip drawn by a plain Core Animation app (`measure.mjs --native`; `--soft` for a box that changes
between two grays a hair apart, for a long run on a screen someone is looking at).
`present-times.swift` and `present-check.py` count a display's held refreshes with nothing recording:
"With nothing recording", below.

## Whose lost frame is it?

A frame that the page handed over in time and the screen never showed can be the browser's or the
display's. One recording tells them apart:

```bash
node tools/frame-truth/measure.mjs --url <page> --inject --display other --watch-this --with-native --seconds 60
```

It logs every update of the display, and runs a native app beside the page whose box changes colour at
every refresh. At a refresh where the page's strip kept its frame, either the native box changed (the
browser lost the frame) or nothing on the display changed at all (the window server passed the refresh
over, for every window).

On the Dell at 60 Hz (4 Dec 2026) it was the display every time: in 60 s the page lost 5 frames, the
native box kept its colour at each of the five, and in 3,600 refreshes there was none at which one of
the two changed without the other. The native app alone, with no browser window of the test's open,
had 7 and 2 refreshes passed over in two recordings of 60 s. A second window repainted, moved or
resized once a second (`--beside`) was followed by none (0 of 45), and the menu bar's repaints and the
laptop screen's redraws (`--other watch`: 1,646 in 90 s beside one lost refresh) do not line up with
them. What sets them off is not known; the rate went from 1 in 90 s to 7 in 60 s between recordings,
and over a whole cycle of the two displays' clocks (`--native --seconds 300`) it was 25, at every
alignment. (A refresh with no update anywhere on the display is one of two things, which the next
section tells apart: the display kept its old picture, or the window server left a composite out. A
Core Animation window, such as that native app or a browser's page, loses a frame at either.)

### With nothing recording

All of the above was seen while recording, and recording is work for the window server (Limits,
below). `present-times.swift` counts with none: a small native Metal window that keeps
`CAMetalDrawable.presentedTime` for each of its frames, so that a step of two refreshes between two
frames is a refresh at which its picture did not change. `present-check.py` runs it, with
`native-strip` in a second small window below it (two quiet gray windows; the screen unlocked):

```bash
python3 tools/frame-truth/present-check.py log     # 3 min: is the counter right? the display's own log beside it
python3 tools/frame-truth/present-check.py turns   # 11 min: nothing recording and the recorder on, 100 s each, three times
python3 tools/frame-truth/present-check.py read tools/frame-truth/runs/<run>   # read a run again
tools/frame-truth/present-times --display 2 --seconds 300 --no-activate        # the counter alone
python3 tools/frame-truth/present-check.py twins   # 5 min: two see-through squares in the bottom corners, nothing recording
python3 tools/frame-truth/present-kinds.py run tools/frame-truth/runs/kinds-1   # 5 min: every instrument at once (below: two kinds of event)
```

`log` and `turns` take `--bare` (the counter as a see-through square of 16 points in the bottom left
corner, where `present-live.mjs` places it) and `--bare --twins` (one in each bottom corner). These
counters queue their frames; `present-kinds.py` sets them beside the form the helper runs
(`--transaction`), the strip and the display's log.

On the Dell at 60 Hz (4 Dec 2026):

- **The counter is right.** Beside the display's log of changed regions for 149 s (8,962 refreshes),
  the two agreed at 8,958: at 8,954 the counter's window changed and a frame was presented, at 4
  neither, and at those four nothing on the whole display changed. They differed at 2, which are one
  event booked a refresh apart, and at 2 the log's list of regions was cut short. The counter's 5
  steps were the log's 5 refreshes without a change in its window. At every step (27 of 27 in the long
  run) the frame that came late had been handed over on time, a refresh after the one before it.
- **Recording does not make them.** With nothing recording the counter's window was held at 15
  refreshes in 288 s, one in 19 s (3, 5 and 7 in the three stretches); with the recorder on, at 7 in
  298 s, one in 43 s (2, 3 and 2). The counts lean towards fewer while recording, by a margin chance
  alone gives one time in eleven.
- **Two kinds of event, and each instrument sees its own.** (Until the afternoon of 4 Dec this bullet
  read "a window can be held alone": with the recorder on the strip, the counter's window was held at
  7 refreshes, 2 of them without the strip's, and the strip's at 8, 3 of them without the counter's.
  That was a wrong reading of two halves of one thing.) Five minutes with every instrument at once
  (299 s: two counters as above, two that hand their frames to the window server as Core Animation
  transactions, `--transaction`; the strip, read by the recorder; and the display's log) had 8
  events:
  - At 6 of them the display kept its old picture for a refresh: all four counters stepped, at the
    same refresh. The log had a refresh with no composite at 5 of these, at that refresh or the next;
    at the sixth it had a row for every refresh, one of them received 8 ms late.
  - At the other 2 nothing was held: the log had a refresh with no composite, each transaction
    counter had one frame that was never presented, and the counters with a queue saw nothing.
  - The strip lost one frame at each of the 8. The two transaction counters were alike at each of
    the 8 (a step, a frame never presented, or both) and said nothing else.

  With the 149 s of the first check, 16 events beside the log: the counters with a queue stepped at
  12, the log had a refresh with no composite at 13, and neither saw all 16. In five minutes with
  nothing recording, two counters of each kind: the queue's 19 steps were all among the 24 events of
  the transaction counters, which were alike at 23 of them and both there at all 24.

  A reading of this, not measured on the glass: the window server finishes a composite too late
  for its refresh and the display keeps its picture (every counter steps; the recorder still gets
  the late composite, as a row received late). At once, or 1 to 22 s later, the window server leaves
  one composite out and is back in step: the recorder has a refresh with nothing, a frame in a
  transaction is replaced by the next one and never shown, and a frame in a Metal layer's own queue
  waits its turn (in between, a queue counter's frames take 3.9 refreshes from handover to screen
  where 2.9 is usual). So a counter with a queue misses the second half, and the recorder some of
  the first.
- **A counter has to draw at the tick.** The window server takes a transaction about 8 ms after the
  display's tick. A third transaction counter that drew 8 ms after the tick (`--phase 8`) stood on
  that line: 628 refreshes without a new frame of its own in 299 s, where the display's were 6.

Reading two instruments together: one event can be booked a refresh apart. At 3 of the 10 shared
events the recorder has the change in a row it received 9 to 18 ms later than usual and nothing at the
next refresh, and the counter has its frame at that next refresh. (My reading, not measured: the
window server finished that frame late; the row carries the refresh the frame was meant for,
`presentedTime` the one it was shown at. At three other rows received late the two agreed.) So
`present-check.py` counts a step and a held refresh as one event when they are at most one refresh
apart. A row the recorder received late is no sign by itself: one arrived 10 ms late with every frame
in its place. And a short
trial is no check: in the first minute the counter and the strip agreed on 2 events of 2, and in the
eleven minutes after it 5 events of 10 were seen by one of the two only (the two kinds above).

### For a page to listen to

His words (4 Dec 2026), to "Feed the mark from the native counter, so the Dell's own skips show on
it?": *"Yes, build it"*. `present-live.mjs` runs the counter in the form that sees both kinds of
event (`--transaction`), twice on every display, and tells a listening page what both saw:

```bash
node tools/frame-truth/present-live.mjs          # then open http://127.0.0.1:8949/ , or the page with #sync=screen
```

- **What is on the screen:** two see-through squares of 16 points in the two bottom corners of each
  display (4 in 100 of opaque, above everything, taking no click), only while a page listens and for
  a quarter of a minute after (`--always`: from the start). Each is its own process; the four cost
  about a tenth of one processor core together.
- **What it tells** (Server-Sent Events on `http://127.0.0.1:8949/events`, one line of JSON each):
  `hello` and `displays` (each display's id, name, place and size in points from the main display's
  top left, which is what a page reads as `screenX` and `screenY`, and how many counters are
  judging), `beat` (about four a second for each display, with the helper's clock), and
  `skip`: `{"how":"held"|"lost","display":2,"atMs":..,"n":1,"seen":2,"of":2}`. *held*: the display
  kept its old picture for `n` refreshes from `atMs`; *lost*: a frame was left out and nothing was
  held. What the two squares say within two and a half refreshes of each other is one event; it goes
  out when both have spoken, or after a quarter second with `seen` 1 of 2, which no page should
  count: a counter can miss its own turn. A counter flags what it did itself (a frame handed over
  more than 0.3 of a refresh out of step) and that is dropped. Times are the Mac's host clock in ms;
  a page finds the offset to its own clock from the beats.
- **Who may listen:** it listens on `127.0.0.1` only, answers only a request addressed to that
  name, and lets pages from `yaroslavvb.github.io`, the Fenchel-Nielsen space, localhost and the
  tailnet read the stream (`--allow-origin` adds one). What goes out is the displays' names, sizes
  and places, and the times at which a frame was not shown.
- **From a page on the web** (the Pages copy) Chrome asks once whether the site may reach other
  apps on this device: a web page is reaching a program on the same Mac. The copy the helper serves
  itself, `http://127.0.0.1:8949/` (the built page in `docs/`), has nothing to ask. Inside a frame
  of another site (Spacesheep) a page is not let through.
- **The page** is the Fenchel-Nielsen one (`standalone/fenchel-nielsen/src/screen.js`): with
  `sync=screen` in its address its sync mark counts a skip the helper tells of, if it fell on the
  display the page's window is on and while the page was moving.
- `--queue` runs the counters with a queue instead (they see held refreshes only), `--display
  main|builtin|ID` one display, `--log FILE` keeps every line of the counters and every message
  sent, `GET /status` gives the tallies.

## Reading the numbers

- **never shown**: counter values that never appeared between two that did. *With idle notice* means
  the window server also reported the refresh in between as idle. For the others it reported nothing at
  all for that refresh. Both kinds fall on the same refreshes relative to the second display, so the
  total is the figure to use; the split is printed because only the first kind is the window server's
  own statement.
- **held refreshes**: refreshes where nothing new appeared although the page kept drawing.
- **frames off cadence**: frames that stayed up longer or shorter than the usual number of refreshes.
  For a page drawing 60 frames a second on a 120 Hz display the usual number is 2, and only the
  deviations count.
- **hitches**: the breaks in the cadence, one per event, by kind. *Kept the old frame*: the screen
  held a frame one refresh longer and the frame due then never appeared. *Next frame early*: the next
  frame came up a refresh early, in place of the one due, and then stayed for two. *Late*: a frame
  stayed longer and nothing was lost. *Jumped*: a frame was left out and nothing was held. *Other*:
  mixtures and longer holds.
- **clean rAF timing / late rAF**: for each frame never shown, whether the page's own rAF intervals
  around it were regular. Clean means the page did its part and the frame was lost later. Frames *older
  than the page's trace* have no page data to judge by.
- **rAF timestamp to screen**: latency from the frame's vsync timestamp to its first refresh on the
  display. On the M5 it settles at a whole number of refreshes plus about half, differently in each
  run: 2.4 to 4.4 refreshes at 120 Hz, 1.5 to 4.5 at 60 Hz.
- **clocks**: the two displays' rates, how long they take to come back to the same alignment, and how
  much of that the recording saw. The lines after it count each kind of hitch by alignment: how long
  before the other display's next refresh the refresh of this display fell, as *hitches of N refreshes
  recorded there*.
- **left out**: stretches where the strip could not be followed (a window moved or laid over it, the
  page hidden) are cut out of the count and listed with their times.

To compare two versions of a page, measure both under the same conditions and compare *never shown*
and *off cadence* per second. `--other still` gives the quietest second display a script can arrange.
With a second display attached the loss depends on how the two displays' clocks are aligned, and the
alignment slides all the time: at 120 Hz the same activity on the Dell cost 4 to 29 frames a second
inside one three-minute run. So a figure for comparison should come from a recording that saw a whole
cycle of the clocks, which the `clocks:` line reports: about 150 s with the M5's panel at 120 Hz
(`--seconds 180`), 296 s with it at 60 Hz (`--seconds 300`). A long run also prints the count for each
10 s.

## Limits

- macOS 14 or later, Node 22 or later, Google Chrome, Xcode command line tools (`swiftc`). The screen
  must be unlocked and awake; the app that starts the tool needs Screen Recording permission.
- The strip must stay visible and uncovered for the whole recording.
- Recording is not free for the window server. A tight rectangle is light; logging a whole second
  display as well (`--other watch`) adds work to each of its updates. It did not add held refreshes on
  the Dell: a counter that needs no recording saw no fewer with the recorder off ("With nothing
  recording", above).
- When the strip cannot be read for a while, or the page stops drawing for a quarter second, that
  stretch is cut out and listed (`left out:`). A run is marked `DISTURBED` when more than a tenth of it
  was cut, in more than eight stretches, or when the counter breaks inside a readable stretch. Repeat
  such a run.
- The strip is drawn in the main thread's rAF cycle. A canvas driven from a worker has its own cadence;
  the fork page draws its strip inside the canvas for that reason.
- The 16-bit counter wraps every 9 minutes at 120 Hz. The analysis unwraps it; a recording longer than
  the page trace (32768 frames: four and a half minutes at 120 Hz, nine at 60 Hz) loses the per-frame
  page data for its oldest frames, not the screen counts.

## The report's numbers

`docs/reports/120hz-shown-frames-report.html` is generated, so its text cannot drift from the data:

```bash
python3 tools/frame-truth/report/build_report.py tools/frame-truth/report/data tools/frame-truth/report/data/extract.json docs/reports/120hz-shown-frames-report.html
```

`report/data/<run>/summary.json` are the `analyze.mjs` summaries: the seven runs of the first session
(2 Dec 2026, `pages/mini.html`, a small WebGL page with the strip), the `v*` runs of the second (the
fork page and the native control) and the `h60-*` runs of the third (3 Dec, the panel at 60 Hz);
`session2.json` and `session3.json` hold what was measured by hand. `report/data/extract.json` holds
the figure excerpts, made from the raw recordings by `report/extract.py`. The hand-over timings come from
`trace-align.mjs`, which matches a Chrome trace to the recording frame by frame. After a change to
`analyze.mjs`, `node tools/frame-truth/recheck.mjs` re-analyses every raw recording and compares the
counts with these summaries (all 29 agree). The raw recordings
(about 90 MB with the trace) are on the M5 under `~/drive.unsynced/artifacts/120hz-fable/runs`, those
of the third session under `tools/frame-truth/runs`.
