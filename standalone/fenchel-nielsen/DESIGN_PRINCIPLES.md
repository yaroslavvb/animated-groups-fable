# Design principles for the Fenchel–Nielsen page (Orbiflow)

Written Fri 11 Dec 2026, at his ask, typed in a session:

> *"Look at my voice notes when developing fenchel-nielsen-cut/orbiflow, specifically, look at the request which
> kept coming back. Several times, I requested something which could have been done more automatically. Distill the
> repeated requests into a smaller set of design principles, each one linking or each one giving an example of what
> the design principle would have prevented. … I need a better set of design principles so that when I add
> features, I don't have to go back and fix it. Each design principle must come with the reason why it exists
> there."*

**Read this before you change the page.** One rule stands above the rest and eleven under it. The first part
gives each rule with its reason in two lines. The second part is the record behind each: the requests that came
back, in his words and dated, what the rule would have prevented, and how it is held in this code today. A rule
without its reason is argued away the first time it costs something, so the reasons stay in.

`QUALITY_GUIDELINES.md` (6 Dec: the Jets' sharpness, five gates) stands beside this file. Its post-mortem already
named the cause for the Jets: "per-case reactive patches instead of full-sweep" verification, regressions "one
orbifold at a time". This file says the same of the whole page, with the counts.

Dates are 2026, times are Pacific, as stamped on his notes. `REQUESTS.md` has what was built for most of them.

## The finding

From 2 to 11 Dec he spoke **459 notes** about this page, on 10 days (9, 29, 63, 80, 73, 66, 51, 31, 28, 29 a day).
I read every one and gave it one tag or more ([how this was counted](#counted)).

- **46** ask for something new and nothing else.
- **413, nine in ten, point at something that was already on the page.** 40 of those say in his own words that it
  had come back: *"still"*, *"again"*, *"didn't used to be the case"*, *"I asked"*.
- 377 fall under the rules below. Of the other 82: 41 are new asks, 22 are his taste on a shape or a colour (only
  his eye settles those), 17 are the Jets' sharpness (`QUALITY_GUIDELINES.md`), 2 are hosting.

## The principles

The counts are notes and days out of the 10; a note can carry several tags, so they overlap.

### 0. A note names a case; the work is the class

He names what is in front of him: one surface, one print, one pane, one pointer, one device. That is the example,
not the scope. Before you fix it, name the class it belongs to, fix it where the whole class is served, and test
the class. If you narrow on purpose, the first line of your report says to what and why.

*Because* 413 of the 459 notes went back to something shipped, and the record shows how: "Only the Twist rows, as
asked" (29 Nov), then *"the control should be uniform"* (4 Dec). [The record](#why-0)

### 1. Every list, every time · 81 notes, 10 days

Whatever you add (a print, a chart, a kind of surface, a pane, a control, a gesture, a level of detail) passes
every gate the others pass before it ships. The gates take their cases from the page's own lists and never from a
hand-written list of the cases he has reported. Adding an id to a list is enough to put it in every sweep. A gate
that cannot take the new member fails; it does not skip it.

*Because* 81 notes are one cell nobody had opened (a surface in a print in a chart under a motion); he asked for a
sweep 13 times, each got a tool for that day's print, and the three newest prints are in none of the Play, ghost
or pop gates. *"This kind of thing should be caught automatically."* (11 Dec) [The record](#why-1)

### 2. One hand · 53 notes, 10 days

A gesture means the same in every pane and on every sheet, for every pointer. The Pencil is a finger everywhere he
is not drawing. Inertia, two fingers that slide, turn and zoom, the wheel, a swipe that dismisses, a tap outside
that closes, Escape and the arrow keys come from one place, so a new pane or sheet has all of them by using it. A
new gesture is added there, never in a pane.

*Because* inertia, the Pencil and two fingers were each asked for one pane at a time, and the code shows why: the
pointer is read in seven modules and `fling` is written twice. *"The pen on an iPad should behave … like the
finger."* (5 Dec) [The record](#why-2)

### 3. One shutter · 24 notes, 8 days

Everything drawn on the picture moves through the picture's exposure: the print, the lines (mirror, cut, twist),
marks, generator symbols, labels, cusps, the rim; in every pane and chart; under every motion (drag, fling, turn,
Play, a generator's click, a slider). No layer rides sharp over a blurred print.

*Because* motion blur was asked for one layer at a time, fifteen of them, from cusp points on 3 Dec to the Clocks
on 11 Dec. [The record](#why-3)

### 4. Screen units, and a canonical first view · 36 notes, 9 days

What he sees is set in what he sees: pixels of his screen and the size of a feature on it, never the surface's own
units. The pen's width, the size of a blot, the speed of the flow and of Play, the size of marks and commas, and
how sharp the first view is are the same on every surface, chart, zoom and device. `2222` in its default view is
the reference he chose. Every surface opens in every chart in a canonical view: centred, the whole motif in sight,
room to scroll both ways, nothing black, and no turn before Play starts.

*Because* the pen's width came back 6 times in 6 days, in both directions, and the first view was fixed for one
surface at a time, 16 notes. *"The drawing scale should be proportional to the pixel size of my screen."* (10 Dec)
[The record](#why-4)

### 5. A choice is sticky · 18 notes, 6 days

Each choice he makes is one piece of state with one owner, and only he changes it: Play, the print, the chart, the
marks, drawing, the pencil, the way Play runs. No gesture, no switch of print, chart or surface, and no change of
quality resets it. Every piece of state is in the address, so a link reopens what he saw, playing if it played.
Both hosts open with the same defaults.

*Because* "Play must not stop" came back 11 times on 4 days; the first fix covered one print's Draw mode. *"That
control should be sticky."* (4 Dec) [The record](#why-5)

### 6. No dead press · 23 notes, 10 days

A control is in one of three states and looks it. It acts. Or it is gray and says why in a few words. Or it is
absent, because it belongs to another pane, print or mode. Whether it applies is one predicate that the button,
its key, the address and the telemetry all read. No press does nothing. A mark belongs to a layer and shows only
while that layer is on.

*Because* he asked for the same button to be gray on 6 Dec and again on 10 Dec, and pressed buttons that did
nothing. *"I just clicked on an unfold button, and it doesn't do anything."* (9 Dec) [The record](#why-6)

### 7. No change he did not make · 66 notes, 8 days

The picture changes only by what his hand does, and continuously in it.

- Under a slider, a drag or a zoom nothing appears, vanishes, or changes thickness, colour or brightness in one
  frame.
- The renderer's own decisions (quality level, resolution, method, cache, level of detail) are never seen: not
  when they switch, not when the motion stops, not at the first frame. If a cheaper picture stands in during
  motion, intensity and line width match across the levels and the way back is smooth.
- Motion starts and stops eased. Play starts from where the picture stands.
- The furniture holds still: the top line and the controls do not shift when a number changes.

*Because* this is the largest tag, and the renderer's switch between qualities alone was seen about 18 times. *"I
don't want to have these sharp transitions between qualities while I'm looking at the picture."* (7 Dec)
[The record](#why-7)

### 8. A simple picture is cheap · 48 notes, 9 days

Sixty frames a second on his devices, in every motion he uses, is part of a print's definition, and is measured
on the slowest device he holds before the print ships. The motions are his list: *"I care about zooming, scrolling
with the pen, and also clicking the generator. It should look smooth"* (6 Dec), with Play and a fling. What is
fixed is computed once: a sphere's tiling, a Voronoi under a rigid motion, a played path that is known ahead. The
first gesture is warm.

*Because* he made the argument himself six times in four days. *"This is a very simple pattern. I should be able
to spin it perfectly."* (8 Dec) [The record](#why-8)

### 9. Names, not paragraphs · 48 notes, 10 days

A control is an icon or a name. No sentence says what a press will show: he presses it. No description under a
name, no instruction for a gesture; the mathematics lives in the ⓘ cards. One name for a thing, the short one.
When he says he does not use a control, it goes; it is not explained instead. The page fits one screen on his
phone, on his iPad in landscape, and on his laptop, with targets a finger finds.

*Because* the same sentence was taken off one control at a time: the view selector's descriptions, three times in
four days. *"I think I should use less words and more icons."* (4 Dec) [The record](#why-9)

### 10. The meter agrees with his eye · 57 notes, 10 days

The top line and the telemetry are instruments of what he sees. When he sees a fault the page did not count, the
meter is fixed first and his case becomes its test; then the fault. When the meter counts what he does not see,
that is a bug of the same rank. A new print, pane or layer is wired into every meter (skips, pops, ghosts, sharp
or soft, quality) and into the telemetry's record of where he was, or it does not ship. A count he reads on the
page is a fault to close, not a figure to show.

*Because* 34 of these notes fell in the two days after honest instrumentation became a gate. *"There's obvious
skips, but there's no skips being registered."* (7 Dec) [The record](#why-10)

### 11. Approved is pinned; a fix is closed where he saw the fault · 48 notes, 9 days

When he says a thing is right, that state becomes a test the same day (a still, a number, a speed), so that no
later change moves it unseen. A note is closed on the device, the browser and the build he reported from; or the
first line of the report says that it was not, and what stood in. After a sibling session's commit lands, the
pins are run again before the page ships.

*Because* 40 notes say in his words that a thing came back, and `REQUESTS.md` says "Not tried" on 73 lines (a
real phone, a real iPad, Safari). *"I like the old speed better."* (5 Dec) *"Still not working on my M5
Chrome."* (4 Dec) [The record](#why-11)

## When you add something

The number is the principle that asks for it.

| You add | Before it ships it has |
|---|---|
| a print | every chart it is listed for, at rest and in every motion (1); the shutter (3); sizes and speeds in screen units (4); its key in the address (5); the controls that apply to it and no others (6); no pop at any slider or quality threshold (7); a frame count from his phone (8); a name, no description (9); every meter wired (10) |
| a chart | every print listed there (1); the gestures of the other charts (2); a canonical first view and room to scroll (4); one quality over the whole chart, its edges too (7); a name only (9) |
| a kind of surface, or a catalogue entry | a default print and chart; a first view (4); every print listed or gray with a reason, and Cut, Unfold and Zip it up likewise (6) |
| a pane or a sheet | the whole hand: every pointer, inertia, tap outside, pull, Escape, arrows (2); its place in the address (5) and in the telemetry (10) |
| a control | one predicate with a reason (6); an icon or a name (9); a key; a state key (5); room on his phone (9) |
| a gesture | all panes and all pointers, in the same commit (2) |
| a piece of state | an owner, a default, an address key, and the list of what may change it (5) |
| a level of detail, a cache, a second method | a crossing nobody can see (7); meters that stay true across it (10) |
| a meter | a trial against his eye on a device, misses and false alarms both (10) |

In your report, give one line for each principle the change touches: how it was checked, or that it was not.

## The record

<a id="why-0"></a>
### Why 0. A note names a case; the work is the class

This is what happened, again and again:

- 29 Nov, typed: *"for the twist controls, allow two fingered drag on trackpad to adjust them"*. Built the same
  hour; `REQUESTS.md` records "Only the Twist rows, as asked." Five days later (4 Dec 08:52): *"Right now, the
  twist parameter, I can adjust it using trackpad, but the length parameter, dragging doesn't do anything. I have
  to click. So … the control should be uniform."* And again that afternoon (14:17).
- 4 Dec 07:56: *"if I press play, rotation should not stop once I start drawing."* Built for "the Fluid print's
  Draw mode"; `REQUESTS.md`: "In Pan mode and on every other print a finger stops it as before." He asked for the
  rest on 6 Dec (twice), 7 Dec (twice) and 10 Dec (twice).
- Inertia arrived one gesture at a time, each after a note: one finger, two fingers sliding (5 Dec 16:45), two
  fingers turning (22:46: *"It worked, but there was no inertia"*), the zoom (6 Dec 16:09), the Surface under the
  Pencil (8 Dec 13:55), Zip it up (10 Dec 15:48: *"this needs to be uniform with other views"*).

The gates were built the same way: each is a list of the cases he had reported, so the next print inherited
nothing (principle 1).

**The classes of this page are its axes.** A note touches some of them; the siblings along those are the work.

| Axis | Members | Where the list lives |
|---|---|---|
| surface | 153 pre-coded; the catalogue; by kind: hyperbolic, flat (wallpaper, frieze, rosette), spherical; with cusps, mirrors, handles, cross-caps | `precoded()` in `tools/jets-list.mjs`; `FAMOUS.entries` in `src/famous-data.js`; on the page `fn.famous.tree().entries` |
| print | 15 ids; 9 listed on an ordinary surface (the print named Ripples has the id `waves`) | `PRINTS`, `src/page.js:140`; on the page `fn.state().prints` and `.listed` |
| chart | `disc`, `uhp`, `klein`; `globe`, `stereo`, `peirce`; `plane`, `proj`, `riemann`, `ring`, `logpolar` | `CHARTS` in `src/chart.js`, `SPHERE_CHARTS` in `src/sphere-chart.js`, `EUCLID_*_CHARTS` in `src/euclid-chart.js` |
| pane, sheet | Pattern, Surface, Zip it up, Unfold; the catalogue, the ⓘ cards, Time + Color, the view selector | `src/pattern-gestures.js`, `gl3.js`, `zipview.js`, `unfoldview.js`; `famous.js`, `about.js`, `tc-ui.js`, `page-views.js` |
| pointer | mouse, wheel, a trackpad's two fingers (Safari sends its own events), one finger, two fingers, the Pencil, keys | no list: each pane reads `pointerType` for itself (principle 2) |
| motion | drag, fling, pinch, turn, zoom, a Length or a Twist, Play, a generator's click, a switch of print, chart or surface | no list |
| device | his laptop (Chrome and Safari, its own screen and an external one), his iPad with the Pencil, his phone | no list; the telemetry says which he was on |
| host | GitHub Pages, Spacesheep | root `AGENTS.md` |

**How to hold it.** For every note, before any code:

1. Write the class in the `REQUESTS.md` entry: which axes the note touches, and so which siblings.
2. Take the siblings from the lists above, not from memory.
3. Fix at the place the siblings share. If there is no such place, that is the bug: make one (principles 2 to 6).
4. Test the class (principle 1) and report the row: how many were swept, which failed, which were left and why.
5. Taste needs care; it is not a way out. *"30% slower"* on one surface is a taste in some unit. Find the unit in
   which it is the same everywhere (principle 4), apply it there, and list what else moved so that he can say no.

<a id="why-1"></a>
### Why 1. Every list, every time

81 notes on all 10 days are one cell of the grid that nobody had opened: one surface in one print in one chart
under one motion.

- 6 Dec 17:02, Voronoi on `442` jumping to diagonal stripes while scrolled: *"It's obviously a bug. … try out all
  the different domains and make sure I don't have this happening."* 17:18: *"I think I need to add more tests to
  catch problems like this."*
- 7 Dec 14:53: *"I just did [3333] and … zoomed in a little bit and pressed play. And the visualization looks
  completely broken."* 16:10: *"I think there is a gap in the testing. I think all the [orbifolds], when I press
  play in all the views … they should just work. … that needs to be some regression test to prevent this in the
  future."*
- 11 Dec 12:04, the Clocks ghosting: *"This kind of thing should be caught automatically."*

He asked for a sweep himself 13 times on 4 days: *"measure all of the jets for all of the linked [orbifolds] and
all of the views"* (5 Dec 15:45), *"a larger survey of all sliders"* (22:25), *"check the sizes, the scales across
all groups"* (23:44). Each ask got a tool for the print or the fault of that day:

| Tool | Its cases |
|---|---|
| `tools/jets-sweep.mjs`, `waves-sweep.mjs` | every slider of every pre-coded surface; one script a print (the Geodesics had a third, removed with the print on 11 Dec) |
| `tools/perf/slider-pop-survey.mjs` | six cases written by hand (`chain`, `jets`, `weave`) |
| `tools/perf/play-all-views-gate.mjs` | Jets on 18 named surfaces (`24∞` and `3333` of his 7 Dec notes among them), Pebbles on 2 |
| `tools/perf/ghosting-metric.mjs` | nine named cases in `chain`, `jets`, `pebbles`, `commas` |
| `tools/perceptual-audit.mjs` | the whole catalogue by formula, for the Jets' sharpness; in a browser, a few named cases |

At commit `18f17d7f` no tool takes its prints from `PRINTS`; `tools/check.mjs` reads `fn.state().prints` only to
compare the list with a literal. So the three newest prints, Geodesics and Ripples (9 Dec) and Clocks (11 Dec),
are in none of the Play, ghost or pop gates, nor in the sharpness audit, and his notes found them one at a time:
Geodesics pixelated under a zoom (9 Dec 09:04) and still showing the pen button (12:34), Ripples ghosting (11:07)
and too small on the spheres (11:31), Clocks jerking on his phone (11 Dec 11:48), ghosting, and blinking at a
cusp (12:04, twice).

**Would have prevented.** Most of the 40 broken cells, the 32 notes where a new thing lacked what the old ones
had, and his 13 asks for a sweep.

**How to hold it.**

- Today: `node --test` (151 files), `tools/check.mjs` (the built page in a browser, a section a note) and the
  tools above. When you add a member, add it to each of those lists by hand in the same commit, and say in the
  report which ones you ran.
- Not built: one grid runner that reads surface × print × chart from the page (`fn.famous.tree()`,
  `fn.state().listed`, the chart lists) and takes each cell through the motions (rest, drag, fling, zoom through
  every quality threshold, each slider end to end, Play for ten seconds, a generator's click, a switch of print),
  asserting principles 3, 5, 6, 7 and 8 with the page's own meters. A sample of cells on every commit; the whole
  grid at night, on the mini.
- Not built: `PRINTS` in a module of its own that tools can import, so that a tool which names prints fails when
  the list grows past it.

<a id="why-2"></a>
### Why 2. One hand

53 notes on all 10 days say that a hand does one thing here and another there.

- **Inertia**, 7 notes on 5 days, one pane or gesture at a time (the list under "Why 0"), from 2 Dec 23:03
  (*"there is inertia when I use my finger on the iPad, but when I use the pencil, there is no inertia"*) to
  10 Dec 15:48 (Zip it up).
- **The Pencil**, 5 notes on 5 days. 4 Dec 23:35: in the catalogue *"using my finger clicks it, but if I touch it
  using the pencil … the button lowers, but when I release it, it doesn't do anything."* 5 Dec 23:25, the ⓘ card
  that a finger dismisses and the pen does not: *"So normalize more generally, the pen on an iPad should behave …
  like the finger."* Then twice more (8 Dec, 10 Dec).
- **Two fingers**, 6 notes on 4 days. 3 Dec 20:27: *"rotation should work in all of them."* 4 Dec 09:21: *"The
  two-finger thing on my macOS still does nothing."* 23:02: *"still not working on my M5 Chrome."* 8 Dec 14:28:
  Safari should zoom and turn at once *"the same way as is done on the iPad."* Then 11 Dec 12:07: *"something
  broke with my two-fingered navigation with the trackpad. It's now zooming in instead of rotating."*
- **Sheets**, 19 notes on 8 days about moving through the catalogue and the cards: left and right, a swipe, a
  swipe down, a tap outside; each for one sheet and one device. 8 Dec 09:43: *"the swipe left, swipe right on
  the catalog cards should also work on my computer."* 11 Dec 10:15: on the trackpad *"the swipe down doesn't go
  up."*

The code says why. At `18f17d7f` each pane reads the pointer for itself: `src/pattern-gestures.js` (Pattern),
`gl3.js` (Surface), `zipview.js`, `unfoldview.js`, `famous.js` (catalogue), `tc-ui.js` (Time + Color),
`page-ui-input.js` (sliders, keys, the pencil). `fling` is written twice (`gl3.js:1817`,
`pattern-gestures.js:415`). Whether the Pencil counts as a finger is decided in four files: `soft` includes the
pen in `pattern-gestures.js` and leaves it out in `gl3.js`, `zipview.js` and `unfoldview.js`, each with a `pen`
flag of its own. Escape is handled in nine modules. The shared pieces exist and are partial: `turn.js` (the
Surface, Zip it up and Unfold, not the Pattern), `release.js`, `wheel-kind.js` and `wheel-route.js`,
`sheet-pull.js` (the pull down: the ⓘ cards and the catalogue only), `slide.js`.

**Would have prevented.** The 14 notes on inertia, the Pencil and two fingers (four of them are on two of the
three), and most of the 19 on sheets: each says "it works there, not here".

**How to hold it.**

- Today: `test/hands.test.js` and `test/pattern-gestures.test.js` hold single cases. When you change what a
  gesture does in one pane, change the other panes in the same commit, and fill this table in your report: pane
  or sheet × pointer × {slide, turn, zoom, fling, tap, swipe, dismiss}.
- Not built: the one gesture module every pane takes its slide, turn, zoom, fling, tap and swipe from; the one
  sheet behaviour (open, close, back, next, tap outside, pull, Escape, arrows) every sheet uses; the table above
  as a test.

<a id="why-3"></a>
### Why 3. One shutter

24 notes on 8 days, most of them naming one more layer, chart or surface that had been left out: cusp points
(3 Dec 17:23), the twist line on the Surface (17:49), the mirror line (18:38), labels (20:17), generators as they
turn (4 Dec 08:48), the friezes (09:26), the Jets on `3333` (15:40), the bright lines of `∗432` (5 Dec 10:21),
Pebbles on his phone (11:20), generator symbols on the Surface (6 Dec 07:03), the ring chart (19:34), the
conformal ring (8 Dec 12:35), Ripples (9 Dec 11:07), generators again (11:11), Clocks (11 Dec 12:04).

`REQUESTS.md` shows the shape of each fix (the friezes, 4 Dec): "The blur was there and not reached … Wired; no
new blur."

**Would have prevented.** Those fifteen and the notes that repeat them. The rest are about the blur itself: its
edges (5 Dec 22:37), a fast scroll that looks jagged (6 Dec 12:00), blurring one way only (8 Dec 14:00).

**How to hold it.**

- Today: the top line counts ghosts; `tools/perf/ghosting-metric.mjs` measures them on `chain`, `jets`,
  `pebbles` and `commas`. A new layer is tried by hand: drag fast at 60 Hz with the layer on, look for copies.
- Not built: exposure as a property of the frame that a layer must declare (blurred in its shader, drawn in
  sub-frames, or faded above a speed; the fade is my suggestion, he has asked for blur each time), with the
  build's check failing for a layer that declares nothing; the ghost metric run over every layer and motion from
  the lists (principle 1).

<a id="why-4"></a>
### Why 4. Screen units, and a canonical first view

36 notes on 9 days re-tune one surface at a time.

- **The pen**, 6 notes in 6 days, both ways. Too thick: 5 Dec 16:42 (*"it basically fills everything up"*),
  6 Dec 07:08 (*"make them 30% smaller"*), 7 Dec 16:04 (*"something changed, where on my [phone] it's now
  painting too thickly"*). Too thin: 8 Dec 15:53, 10 Dec 14:49. He gave the rule twice. 6 Dec 18:15: *"the effect
  needs to be similar on the perceptual way on my pixels, not on the underlying thing."* 10 Dec 14:49: *"The
  drawing scale should be proportional to the pixel size of my screen."*
- **Speed.** 4 Dec 17:03 (twice as fast on `o`), 19:18 (30% slower in the half-plane), 5 Dec 17:30 (30% slower
  again), 6 Dec 22:19 (a rosette, half the speed). 5 Dec 23:15, after a change made the spheres fast: *"If I open
  the default view in all of the [orbifolds] the turbulence should feel kind of going at the same speed. So do a
  double check on all the [orbifolds]."*
- **Scale.** 5 Dec 23:35: *"I want to make sure that in all the groups the starting scale is similar to the
  [2222] group. So that's like the size of the features I'm expecting."* Nine minutes later, on another surface:
  *"the scale is off again … check the sizes, the scales across all groups."*
- **The first view**, 16 notes on 7 days, a surface at a time: `23∞` (3 Dec 19:23: *"I need some kind of
  canonical orientation"*), `∗2223` (4 Dec 14:02), `∗246` (14:31), `∗642` (20:14), `of` three times (the ceiling
  of the half-plane), `oof` (6 Dec 13:24), a turn of 90° before Play (6 Dec 18:40), `o` opening black (7 Dec
  09:39), `∗6•` (21:30: *"It should really show the whole rosette by default"*), the friezes (11 Dec 11:41).

**Would have prevented.** These 36, and part of the 42 notes on sharpness: a wrong first scale reads as blur
(5 Dec 23:35: *"I suspect maybe there is a difference in scale"*).

**How to hold it.**

- Today: `tools/perceptual-audit.mjs` measures the Jets' sharpness over the whole catalogue;
  `QUALITY_GUIDELINES.md` gates it. `tools/pen-width.mjs` reads the pencil's width on the screen for sixteen
  hyperbolic surfaces, or the ones named to it (made 11 Dec for his note of 10 Dec 14:49). Nothing measures a
  speed or a mark across the catalogue.
- Not built: one function from (surface, chart, viewport) to the first view, with its invariants written down
  and swept with stills; one conversion between screen pixels and the model's length at a point of a chart, used
  by the pen, the blots, the marks and the speeds; a sweep that reads the feature's size in pixels and the
  flow's pixels a second at the first view of every surface and flags what is far from `2222`.

<a id="why-5"></a>
### Why 5. A choice is sticky

18 notes on 6 days.

- **Play**, 11 notes on 4 days. 4 Dec 18:04: *"if I start the play animation, that control should be sticky, so
  switching the visualization and other parameters should not turn it off. Actually, maybe even switching to
  different [orbifolds] should not turn it off."* 22:18: *"So the play should be decoupled."* 6 Dec 18:40: *"the
  play should continue playing even if I interact with it."* 7 Dec 14:53: *"when I'm drawing, the whole animation
  stops. This … didn't used to be the case."* 10 Dec 14:42 and 14:59: it stops again under the Pencil and under
  a drag.
- **The print.** 5 Dec 17:25: *"I just switched to a different orbifold, and it used to have [Jets] selected, but
  then it switched to Voronoi. There should be some persistence."*
- **The marks.** 5 Dec 23:18: *"the generator should be sticky and shouldn't just turn on."*
- **The way Play runs.** 7 Dec 19:46: *"I just zoomed in, zoomed out, and it changed directions."* 8 Dec 13:35:
  *"Every time I press play and stop, it starts scrolling in a different direction."*
- **The address.** 4 Dec 11:58: *"the state of animation being playing, that should be part of the state that's
  recorded in the URL."*
- **The hosts** (a note outside the 18). 7 Dec 21:16: the Spacesheep copy opened light where the GitHub one
  opens dark.

**Would have prevented.** 9 of the 11 notes on Play (two are about how long a played path lasts) and the 5 above
on other state. The other two of the 18 are a new ask (a played path that a link can carry, 6 Dec 18:41) and the
black first view of `o` (7 Dec 09:39, principle 4).

**How to hold it.**

- Today: the address is written in one function, `fullAddress` in `src/page-address.js`: the surface (`k`, with
  `p` and `c`, or `e`), then `chart print marks jets visc tc inks a v z eye g s tab dec info toy zip unf`, Play's
  path (`rate`, `dir`) and `play`. `tools/check.mjs` round-trips many of them, a section a note.
- Not built: a table of state (key, owner, default, in the address or not, what may change it), and a test that
  performs every action along every axis and fails when a key the action does not own has changed. A new key or
  a new action is then one row.

<a id="why-6"></a>
### Why 6. No dead press

23 notes on all 10 days, after two typed asks of 29 Nov to gray the chips that can take no further cut.

- **Gray.** 6 Dec 00:07: *"When no cuts are available, the cut button should be grayed out."* 10 Dec 17:28, the
  same button: *"should look grayed out, and when I click it, maybe it'll give a message, something like 'No
  adjustable parameters.'"* 11 Dec 11:36: *"If a period has no possible settings, gray it out."*
- **Dead.** 4 Dec 20:13: *"Toy does nothing, so you can remove that."* 9 Dec 10:28: *"I just clicked on an unfold
  button, and it doesn't do anything … I want to instrument it so that clicks that fail to go anywhere is
  reported in the telemetry, but also fix it."*
- **Not of this view.** 3 Dec 18:04 (the print's selector on the Surface), 18:45 and 8 Dec 14:29 (Zip it up
  while cutting or unfolding), 9 Dec 11:54 (Cut while unfolding), 9 Dec 12:34: *"The new geodesics visualization
  still has the pen button. The pen button should only … activate with jets."*
- **Marks without their layer.** The dashed mirror lines drawn with the marks off: 5 Dec 11:13 (*"make sure
  marks like this are only drawn when I turn on the generator visualization"*), 11:16, 7 Dec 17:02.

**Would have prevented.** Most of the 23: a control or a mark whose rule for showing was written at the control,
not asked of the model. (A few are new asks: a switch for the marks, 4 Dec 14:45.)

**How to hold it.**

- Today: the Kagome is the model. Its print answers `{ ok, reason }` (`kagomeOk` and `kagomeReason` in
  `fn.state()`). The telemetry records a press that changed nothing (`src/skip-log-capture.js`). `canCut` in
  `fn.state()` is read back from the button, the wrong way round.
- Not built: `applies(model, state) → { ok, reason }` for every control, read by the button, the key and the
  address; a sweep that presses every enabled control on every kind of surface and fails when neither the state
  nor the picture changed, and fails on a gray control with no reason.

<a id="why-7"></a>
### Why 7. No change he did not make

66 notes on 8 days, the largest tag.

- **The switch between qualities**, about 18. 6 Dec 15:35: *"it was a sharp jump. So I need to figure out how to
  make this transition smooth, either real or fake."* 7 Dec 14:31: *"it abruptly dropped into low quality in the
  middle of playing. … I don't want to have these sharp transitions between qualities while I'm looking at the
  picture."* 8 Dec 12:39: *"the approximation quality needs to respect the intensity."* 12:40: *"When it stops
  scrolling … the thickness jumps."* 14:13: *"when I pause, there's a pop."* The top of the half-plane picture,
  blurry or switching as it scrolls: 7 notes, 4 to 10 Dec.
- **Sliders.** 5 Dec 22:25: *"I want to avoid the sharp changes in the image … maybe I can do a larger survey of
  all sliders and find the ones where … small shift in slider creates a large jump."* The rule was his already
  on 30 Nov, for the sliders (`tools/waves-sweep.mjs` cites it). The renderer's own switches were not put under
  it, and he reported them about 18 times.
- **Things that vanish or swap.** 4 Dec 07:56: *"the circles kind of just disappear when they get to the edge."*
  6 Dec 17:02: Voronoi turning to diagonal stripes while scrolled.
- **The first gesture**, three times: 7 Dec 09:20, 8 Dec 13:56 (*"maybe some pre-warming needs to be done"*),
  9 Dec 09:17 (*"something needs to be pre-warmed so that the first scroll doesn't take so long"*).
- **The furniture**, twice in one afternoon. 6 Dec 15:54: *"pad it properly so that they don't slide around."*
  18:29: *"pre-allocate some space."*

**Would have prevented.** The 18 on the switch and the 3 on the first gesture outright: both are the page's own
doing. The rest once principle 1 runs each slider and each stop through the pop counter.

**How to hold it.**

- Today: the top line counts pops; `tools/steady.mjs`, `tools/perf/slider-pop-survey.mjs` (six cases) and
  `tools/perf/verify-telemetry-pops.mjs` measure them; the three per-print sweeps check that nothing leaps under
  a slider.
- A new level of detail, cache or method ships with its crossing measured: the frame before, the frame after,
  and their difference beside what the motion alone accounts for.
- Not built: that measure as a gate over the grid (principle 1): each slider end to end, a zoom in and out
  through every threshold, the stop after a motion, the first gesture after a load, Play's start and stop.

<a id="why-8"></a>
### Why 8. A simple picture is cheap

48 notes on 9 days, and his own argument six times in four days:

- 8 Dec 13:18: *"It's just a sphere, so can't you just pre-compute the coordinates on a sphere and just shift it
  rather than re-rendering?"*
- 8 Dec 13:47: *"this is such a simple thing. It should be optimized."*
- 8 Dec 14:01: *"This is a very simple pattern. I should be able to spin it perfectly."*
- 8 Dec 14:13: *"Isn't this a simple animation? Why is it low quality?"*
- 8 Dec 14:35: *"When I press play, it should be able to go much smoother because it knows the future."*
- 11 Dec 10:23: *"I should figure out maybe how to cache something, so that I can scroll through quickly."*

New work met it at once: Pebbles on his phone (5 Dec 11:20), Ripples at 24 frames with a cut open (10 Dec
14:24), a time offset in the Jets on `632` (11 Dec 10:23), Clocks at 58 frames on his phone (11 Dec 11:48: *"That
shouldn't happen"*). One finger dragging at 45 frames where two fingers hold 60 (10 Dec 12:11) is principle 2
again.

**Would have prevented.** The notes on each new print and option, which shipped measured on a desktop card or
not at all: `tools/clocks-drag.mjs` says of itself "by hand, not part of the checks".

**How to hold it.**

- Today: `tools/perf/bench-*.mjs` (desktop, Safari, Android, iOS), `tools/perf/scenarios.mjs` (no scenario for
  `jets`, `geodesics`, `waves` or `clocks`), `tools/perf/eval-fleet.mjs` (mostly `jets` and `chain`; nothing
  for `waves` or `clocks`). His standing word of 3 Dec is that 60 Hz is the target.
- Measure before you tune (principle 10): a number from the device he held, then the change.
- Not built: a frame budget for print × motion from the lists, on the mini's card and on his phone, failing a
  print that is over it in a chart where it is offered.

<a id="why-9"></a>
### Why 9. Names, not paragraphs

33 notes on words, on all 10 days, mostly the same sentence taken off one control at a time.

- 3 Dec 21:46: *"the text is unnecessary. You can just drop it."* 4 Dec 16:12: *"I think I should use less words
  and more icons."* 4 Dec 17:05: *"The Voronoi chain mail could just be called Voronoi."* 5 Dec 10:46: *"Just
  the zipper icon is sufficient."* 5 Dec 23:23: *"get rid of the drag to turn description. It's already obvious."*
- **The view selector**, three times in four days, because each fix reached the charts in front of him. 7 Dec
  21:18: *"there's too much detail. … You don't need a paragraph about it."* 10 Dec 12:44: *"I just need the
  labels, like Poincaré disk. Drop the description."* 10 Dec 14:20, on the iPad, for the sphere's charts: *"I
  want to get rid of the words."*
- Still on 11 Dec: *"I think it's too noisy"* (10:20, Time + Color), *"Replace the time plus color and viscosity
  words with appropriate icons"* (11:42).

And 19 notes on 9 days on fit: targets too small to hit (4 Dec 10:50: *"should be at least 50% larger"*; 13:51:
*"I'm missing it"*; 9 Dec 12:00; 10 Dec 14:23), a layout that fits the iPad and not the phone (5 Dec 15:14), a
cut's sliders below the fold (6 Dec 16:58: *"it doesn't fit on a page"*), a button that jumps between panes
(5 Dec 15:57).

**Would have prevented.** Most of the 33 on words, and the fit notes that are a size or an overflow (about half
of the 19; the rest are his choices of where a thing goes).

**How to hold it.**

- Today: per note, in `tools/check.mjs`.
- Not built: a check that walks every pane and sheet in every state (a cut open, Unfold open, each picker open)
  at his three sizes and fails on a visible sentence outside the ⓘ cards, on a target under 44 px, on a control
  out of sight, and on a control that moved when the pane changed.

<a id="why-10"></a>
### Why 10. The meter agrees with his eye

57 notes on all 10 days; 34 of them on 7 and 8 Dec, right after `QUALITY_GUIDELINES.md` (6 Dec) had made honest
instrumentation its second gate. My reading: the gate was right, and it was built for the Jets' sharpness, the
case of that week; skips, pops and ghosts on the other prints and on the spheres were left to his eye.

- **Unseen by the meter.** 7 Dec 19:43: *"there's obvious skips, but there's no skips being registered."* 19:45:
  *"things are super blurry, but the diagnostics are saying things are sharp."* 21:27: *"instrumentation is
  broken for the spherical visualization."* 8 Dec 12:40: *"it's a noticeable jump, but it's not recorded under
  pops."* 8 Dec 14:23: *"It says it's sharp and high quality and no skips, but I'm seeing obvious skips."*
- **Seen only by the meter.** 8 Dec 13:24: *"it's registering a lot of skips, but I'm not really seeing the
  skips."* 13:27: *"it's counting a lot of skips, but I just don't see them."*
- **New layers and panes.** 9 Dec 11:11: *"The generators are exhibiting significant ghosting, but it's not
  reported in the telemetry."* 11 Dec 11:04: is the Unfold view in the record? 11 Dec 12:04, Clocks: *"this is
  not showing up in [the] ghosts."*
- **Counted and left.** 7 Dec 11:27: *"I am scrolling on my [phone] right now and noticing pops, and they're
  recorded, so why aren't they fixed?"*
- **Where the page cannot see.** 8 Dec 14:39: the skips appear when the second display is unplugged and go when
  it is back. The page cannot count frames the window server drops; where that is so the meter must say it does
  not know, not show 0.

**Would have prevented.** The 34 of those two days, had the meters been tried against his eye on his devices
before the top line was trusted; and the notes on each new layer.

**How to hold it.**

- Today: a note has a time, and the page's telemetry has the episode around it (device, picture size, zoom,
  build): the worker's `/api/episodes?around=<UTC>&padSec=240`. `tools/repro-episode.mjs` replays one. The order
  of work: read the episode, reproduce it, make the meter see it (the episode is the test), fix it, read the
  meter clean on his device.
- Check the build in the episode before you change anything: a tab on an old build is not a fault of the new
  one.
- Not built: a table of meter × layer and pane saying what each meter watches, checked by a test, so that a new
  layer is a column that must be filled; the false alarms of 8 Dec as cases of that test.

<a id="why-11"></a>
### Why 11. Approved is pinned; a fix is closed where he saw the fault

40 notes say in his words that a thing came back, and 9 approve one.

- **Back.** 5 Dec 23:15: *"I think some change just got pushed, which made the spherical symmetries much …
  faster. … I like the old speed better."* 7 Dec 16:06: *"So something got introduced recently."* 17:03: *"the
  artistic quality went down relative to yesterday."* 21:37: *"I like the original one."* 11 Dec 11:38: *"I
  asked to remove the dot … I'm still seeing the dot."* 12:07: *"something broke with my two-fingered
  navigation."*
- **Right, and worth a pin.** 5 Dec 17:28, the half-plane under the Pencil: *"It's working quite nice, and I want
  to reuse the same experience for everything else."* 5 Dec 23:48: *"the scale looks fine … I'm using this kind
  of scale."* 10 Dec 15:16: *"the turbulence modification and default scale looks great. So keep that."*
- **His devices.** 107 of the 459 notes name what was in his hand (by a word match): the iPad 40, the laptop 29,
  the phone 26, the Pencil 15, Safari 5. At `18f17d7f` `REQUESTS.md` has 153 entries and says "Not tried" on 73
  lines: 54 of them name a phone, 48 an iPad, 43 Safari, a few a trackpad or a pencil. Many notes were closed
  without the device they came from, and some came back: 4 Dec 09:21 *"still does nothing"*, 23:02 *"still not
  working on my M5 Chrome"* (the entry for 09:21 says, in its last lines, that Chrome on a Mac reports no twist).

**Would have prevented.** The regressions of 5 and 7 Dec (a speed and a look he had approved, moved by later
work), and the repeats that are one device's.

**How to hold it.**

- Today: his phone answers over adb, with swipes that come through Android's own input
  (`tools/sync-android.mjs`). His iPads open the built page and run its scripted scenarios (`npm run perf:ios`).
  Safari runs on the M5 (`npm run perf:safari`), Safari's engine in Playwright's WebKit, and Chrome on the mini.
  A finger on the iPad and the Pencil are moved by nothing here: say so in the first line of the report, not the
  last.
- An approval is the cheapest test he will ever hand over. Pin it in `test/` or as a section of
  `tools/check.mjs` the day he says it, with his words and the date beside it.
- Not built: the pins as a suite of their own, run after every rebase onto `main`.

## His to decide

The notes disagree here, or a rule above goes past his words. Do not settle these by guessing; ask, or keep what
stands and say so.

- **The wheel.** 7 Dec 10:14: *"the mouse … should zoom in and out."* 7 Dec 21:28: it sometimes zooms and
  sometimes turns. 9 Dec 11:32: *"the mouse wheel should only do the turn."*
- **Play across surfaces.** 4 Dec 18:04 says *"maybe even"* a switch of surface should leave Play on.
- **Quality in motion.** 7 Dec 21:55: *"soft while scrolling is still fine"*; every note on the switch says the
  way back must not be seen. Whether a soft picture may show at all on a simple print is open (8 Dec 13:47 says
  no for `222`).
- **A print over its frame budget in a chart** (principle 8): offered anyway, or gray with the reason
  (principle 6)? He has not said.

Settled by a later note, and kept here because the earlier one is still in the record:

- Inertia on a zoom: 5 Dec 16:45 *"maybe no inertia on the zooming"*; 6 Dec 16:09 asks for it.
- Geodesics: 10 Dec 14:14 wants it in every picker (*"make parity between different places"*); 11 Dec 12:09: *"I
  can get rid of the geodesics."*; and that afternoon, typed: *"remove geodesics"*. The print left the page.

<a id="counted"></a>
## How this was counted

- The notes are his spoken ones of 2 to 11 Dec 2026: 476 of feedback on his pages, 17 set aside (another page,
  withdrawn by him, or unreadable), 459 counted. His typed asks of 29 Nov to 1 Dec are in `REQUESTS.md` and are
  cited where a chain starts there.
- The tags are mine, read from his words, one note at a time; a note can carry several. The counts are of notes,
  not of faults: two notes a minute apart on one fault count twice.
- Speech recognition garbles the names of surfaces. A word in brackets inside a quote is the reading the other
  recognisers or the context gave. Where I could not tell the surface, I give the date alone.
- The code was read at commit `18f17d7f` (11 Dec 2026). The "Today" lines go stale; the reasons do not.
- Not claimed: that every one of these notes was avoidable. 22 are taste, and many of the rest needed his eye
  once. The claim is narrower: each rule above names a request that came back on at least four different days.

## Keeping this file

- When a note comes back that no rule here covers, add the rule, with the note as its reason.
- When a "Not built" line is built, change it to "Today", with the tool's name.
- When he settles one of "His to decide", move it into its rule with his words and the date.
- Since Fri 11 Dec 2026 the page is being moved to [`yaroslavvb/orbiflow`](https://github.com/yaroslavvb/orbiflow)
  (his words that day: *"We're moving the Fenchel–Nielsen to Orbiflow"*). That repository has this file with its
  statements about the code read again in its own tree, the rules of the picture he set before the notes, and a
  `LESSONS.md`. A rule added or changed here is added or changed there too, until this folder is retired.
