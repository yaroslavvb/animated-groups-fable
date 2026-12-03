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
3. `analyze.mjs` walks the rows: frames shown, refreshes held, counter values that never appeared.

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
automation flags beyond the debugging port) on the built-in display, records for 20 s, and prints:

```
display 1: 120 Hz, 19.97 s recorded, 1947 frames shown (97.47/s), usual 1 refresh(es) per frame
never shown: 450 frames (22.53/s), proven by idle rows: 417 (20.88/s), unproven: 33
held refreshes: 450 (22.53/s); frames off cadence: 438 (21.93/s); durations {"1":1509,"2":429,"3":6,"4":3}
page: rAF 120.05 Hz, intervals 6.365..10.32 ms, 0 over 1.5 refreshes, lag 0.18 ms, js 0.055 ms
of the frames never shown: 450 had clean rAF timing (lost after JavaScript), 0 had a late rAF
rAF timestamp to screen: 19.69 ms (2.36 refreshes)
```

Options:

| option | meaning |
| --- | --- |
| `--display builtin\|main\|other\|ID` | which display the window goes on (`gtcap displays` lists them) |
| `--inject` | add the code strip to a page that draws none |
| `--setup "js"` | JavaScript run in the page after load: start the animation you want measured |
| `--other still\|anim\|watch` | what the other display does meanwhile: a still window over it, a 60 fps animation over it, or log each of its updates |
| `--pres` | on the fork page, also record Chrome's `presentationTime` per frame, to compare it with the screen |
| `--trace` | also save a Chrome trace (`gpu`, `viz`) as `trace.json` |
| `--flags "..."` | extra Chrome flags, e.g. `--enable-features=VSyncAlignedPresentation` |
| `--native` | record `native-strip` (a plain Core Animation app drawing the same strip) instead of a page: a control for the browser |
| `--no-record` | open and set up the page and read its trace, but record nothing (works with the screen locked) |
| `--json` | print the whole summary as JSON; it is always saved as `runs/<tag>/summary.json` |

The pieces also run alone:

```bash
tools/frame-truth/gtcap record --seconds 20 --out /tmp/gt.csv
```

```bash
node tools/frame-truth/analyze.mjs tools/frame-truth/runs/<tag>
```

```bash
node tools/frame-truth/selftest.mjs
```

```bash
node tools/frame-truth/test-fork-page.mjs http://127.0.0.1:8936/120hz-sync-test-fable.html
```

`selftest.mjs` needs no screen (CDP client, the injected strip). `test-fork-page.mjs` checks the fork
page headlessly against a stand-in recorder. `native-strip.swift` is the control for the browser: the
same strip drawn by a plain Core Animation app (`measure.mjs --native`).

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
- **clean rAF timing / late rAF**: for each frame never shown, whether the page's own rAF intervals
  around it were regular. Clean means the page did its part and the frame was lost later.
- **rAF timestamp to screen**: latency from the frame's vsync timestamp to its first refresh on the
  display. On the M5 it sits at about 2.4 or 3.4 refreshes, depending on the run.

To compare two versions of a page, measure both under the same conditions and compare *never shown*
and *off cadence* per second. `--other still` gives the quietest second display a script can arrange.
With a second display attached the loss swings by the minute (4 to 29 frames a second inside one
three-minute run), so take runs close together, repeat them, and prefer `--seconds 180` to 20; a long
run also prints the count for each 10 s.

## Limits

- macOS 14 or later, Node 22 or later, Google Chrome, Xcode command line tools (`swiftc`). The screen
  must be unlocked and awake; the app that starts the tool needs Screen Recording permission.
- The strip must stay visible and uncovered for the whole recording.
- Recording is not free for the window server. A tight rectangle is light; logging a whole second
  display as well (`--other watch`) adds work to each of its updates.
- A run is marked `DISTURBED` when the counter jumps or the page stops drawing for a quarter second:
  its window was covered or hidden. Repeat it.
- The strip is drawn in the main thread's rAF cycle. A canvas driven from a worker has its own cadence;
  the fork page draws its strip inside the canvas for that reason.
- The 16-bit counter wraps every 9 minutes at 120 Hz. The analysis unwraps it; a recording longer than
  the page trace (16384 frames on the fork page, 32768 with `--inject`) loses the per-frame page data
  for its oldest frames, not the screen counts.

## The report's numbers

`docs/reports/120hz-shown-frames-report.html` is generated, so its text cannot drift from the data:

```bash
python3 tools/frame-truth/report/build_report.py tools/frame-truth/report/data tools/frame-truth/report/data/extract.json docs/reports/120hz-shown-frames-report.html
```

`report/data/<run>/summary.json` are the `analyze.mjs` summaries of the seven runs of 2 Dec 2026, all of
`pages/mini.html` (a small WebGL page with the strip); `report/data/extract.json` holds the figure
excerpts, made from the raw recordings by `report/extract.py`. The hand-over timings come from
`trace-align.mjs`, which matches a Chrome trace to the recording frame by frame. The raw recordings
(about 90 MB with the trace) are on the M5 under `~/drive.unsynced/artifacts/120hz-fable/runs`.
