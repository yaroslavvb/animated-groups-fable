# 60 Hz motion lab

One pattern, one motion, several ways of drawing a frame, side by side at the same moments. Built to answer whether
the pattern pages should lock to 60 Hz, and what makes fast motion look clean at that rate.

- Page: `docs/60hz-motion-lab.html` (GitHub Pages: `https://yaroslavvb.github.io/animated-groups-fable/60hz-motion-lab.html`)
- Source: this folder. Nothing in `standalone/two-features-two-handles` or `standalone/fenchel-nielsen` is changed;
  the lab imports their modules as they are.

## What was asked (Yaroslav, Wed 2 Dec 2026)

1. "I'm considering standardizing on 60 Hz, to avoid the visual artifacts you get when scrolling a dark line at 60 Hz.
   Can you some research over various techniques that can be used to improve visual appearance of a 60 Hz animation
   applied to quickly scrolling. Maybe temporal aliasing or something. protoType some solutions and let me compare
   them side by side, maybe for showing how [Two features, two handles, #debug] looks like when scrolling fast"
2. "The issue I'm seeing is that when I rapidly spin things while my eyes stationary, I'm seeing several ghost images
   of the same edge"
3. "another example is weave here [Fenchel–Nielsen, 2222, print=weave], if I scroll fast, I just see unpleasant
   flickering, I'm guessing it's due to 60 hz stuff"
4. Later that day: "Extend this analysis to come up with a good way of dealing with frame skips, so suppose there's
   some I'm not in sync and there's some frame sync skips, develop a strategy and give me a way to visualize it. That
   uses the approximate time aliasing or other tricks to make frame skips less visually jarring."

## What it found

A fixed 60 Hz cures neither artifact. Sharp frames put the copies of an edge one frame's travel apart (120 Hz halves
the gap), and a print that repeats flickers once a frame moves it half a step. What removes both is a shutter: blur
along the motion, one frame long (two for the Weave near half a step a frame), applied only where a frame moves the
picture more than a few pixels. The page's own reading section has the numbers, the table of browsers' frame pacing
and the sources.

Skipped refreshes are the case for 60 Hz. Two kinds: the page misses its turn (and notices at the next), or the screen
passes a refresh over after the page has handed its frame in (and the page is not told: measured on the M5 with a
second screen redrawing, `docs/reports/120hz-shown-frames-report.html`). The strategy the lab shows:

1. count refreshes and keep to a grid;
2. on a 120 Hz screen give each frame two refreshes, so a refresh passed over makes a frame late where it would have
   lost one;
3. blur from the last frame shown to this one, not for a fixed time, so the smears cover the path whatever the cadence;
4. motion that runs by itself never jumps (each frame one step on from the last), motion under a finger catches up;
5. where frames can be lost unseen (a frame every refresh), a shutter two frames long, so neighbours overlap;
6. if skips keep coming, halve the rate.

## How it works

- **One canvas, one clock.** `lab.js` runs one `requestAnimationFrame` loop that counts display refreshes; a pane is
  drawn on every refresh, every second or every fourth (120, 60, 30 Hz on a 120 Hz display). Every pane shows the
  same motion at the same moments. The canvas lies under the panes' cards; each pane is drawn into its own
  framebuffer and copied in.
- **The page's own picture.** `lab-gl.js` calls the Two features, two handles renderer (`createHyperbolicGL`) on a
  stub, catches the shader texts it compiles, and then draws with that program into its own framebuffers. The grain
  technique patches one statement of that shader (each pixel's own moment of the frame).
- **Motions.** A view is an element of PSU(1,1) (`lie.js`) or a motion of the plane (`plane.js`); a steady motion is
  `{k, br, bi}` with `exp(tX)` in closed form. The identity every blur rests on: the picture a time `t` ago at a point
  `w` is the present picture at `exp(tX) w`.
- **Techniques** (`TECHS` in `lab.js`): sharp; blur along the motion (two passes of 8 taps along the flow, three for a
  tent); 8 or 32 pictures averaged; grain (interleaved gradient noise, 1 or 4 pictures); trail (half of the last
  frame); re-posed (shade every other frame, carry the picture in between).
- **The Weave** (`weave-scene.js`, `PLANE_FS` in `lab-gl.js`). The Fenchel–Nielsen page's Weave on 2222, with its
  classes, widths and colours asked of the page's own modules, drawn by a shader of the lab's: families of parallel
  bands with closed-form coverage. There every technique is one draw: N moments of the frame, or "soft edges by rule",
  where each band is spread over the stretch it travels across a pixel (exact for one family; where two bands cross
  they are mixed as if they came and went apart, unless the shutter is cut in pieces: `state.pieces`).
- **Skipped refreshes** (`skips.js`, no DOM and no WebGL). Which refreshes are skipped (`missedAt`: one a second, a
  few, many, three in a row, every other one often, `eN` for the checks), by whom (`state.who`: the page or the
  screen), and what a pane does at its turn (`paneTurn`): a pane keeps to a grid of refreshes (`div`, `phase`); its
  `policy` says what a late frame shows (`catch`: where the motion is now; `step`: one step on from its last frame,
  for which the pane keeps a view of its own; `ease`: as `step`, a quarter of the lag made up each frame), its `span`
  how long the shutter is (`gap`: from the last frame to this one; `fix`: so many frames whatever happened).
  `screenTurn` is the screen: unless it passes the refresh over, it takes each pane's newest frame; a frame still
  waiting when a newer one is taken is lost. `lab-gl.js` keeps what stands on the screen in `pane.screen` for that.
- **Two ways to see it.** "What a still eye adds up" (`eyeStep`): every refresh, what stands on the screen is mixed
  into a running sum that fades with a 60 ms time constant; sharp frames add up to the copies, blurred ones to a
  smear. The timeline under each pane (`drawStrip`): above, each picture while it stood on the screen, with skipped
  refreshes and lost frames marked; below, how much of each stretch of the path a still eye was shown (`exposure`),
  and three numbers for the last second (`measures`: widest gap, longest hold, largest jump).
- **Reading section**: `src/reading.html`, set into the template by `build.mjs`, which also draws its chart and its
  figure of one skipped refresh (from `skips.js`, the model the lab runs on).

## Build and check

    node build.mjs            # site/index.html and docs/60hz-motion-lab.html (one self-contained file)
    node build.mjs --no-docs  # site/index.html only
    node --test               # the skip model, held to the numbers the reading gives (8 tests)
    node tools/check.mjs [--shots dir] [--headed]

`build.mjs` needs `npx esbuild` and mathjax-full 3.2.2 under `~/.cache/mathjax-full-3.2.2` (`MATHJAX_HOME`).
`tools/check.mjs` drives the built page in the system's Chrome through Playwright with the clock held by hand
(156 checks): still pictures equal in every technique; the smear, the grain and N pictures agree for spin, slide and
both, at every shutter; every orbifold in both looks; re-posed frames; the gate; the Weave's techniques against one
another and against what the theory says of a print that repeats; the presets; skipped refreshes (each pane's gap,
jump and lag as the model says; pictures equal or different where they must be; the timelines; the still-eye sum);
the rates.

The page keeps its settings in the address once something is changed, for example
`#m=slide&sl=24.50&sh=1&g=0&sc=weave&res=auto&n=6&p=b.sharp_b.flow_b.flow2_f.sharp_f.flow_b.flowT` (`m` motion, `tu` turns a
second, `sl` slide, `sh` shutter, `g` blur-where, `sc` pattern, `lk` look, `res` size, `n` panes, `p` each pane's rate
and technique, with `B`/`H` for 60 and 30 Hz on the other refreshes; `sk` which refreshes are skipped, `wh` by the
page `p` or the screen `s`, `vw=e` the still-eye sum, `tl=1` the timelines; all optional).

## Not built

- A speed cap, or zooming out as speed rises; less contrast or detail with speed; stretching along the motion.
- The Weave on a hyperbolic pattern (the lab's is the plane only); the pages' 3D figures.
- Any change to either page. The blur that fits the hyperbolic page is the smear, applied where the page already
  copies its moving picture to the screen; for the Weave's 2D canvas, soft-edged bands or a few offset copies.
- For skips: drawing in a worker, or handing a spin to the browser's compositor, so that a busy main thread cannot
  stall the motion; a pane that halves its own rate when skips keep coming; reading the real screen (the frame-truth
  tools do that).

## Not judged yet

- How any of it looks on a real 120 Hz screen, in Safari, on a phone or an iPad: the checks run in a headless Chrome.
- The presets' speeds, the default panes, the "blur where" thresholds (3 and 8 px a frame).
- Whether 60 Hz with blur or 120 Hz with blur is what the pages should do.
- The skip strategy, by eye: the lab makes its own skips. On the M5 with the second screen redrawing, "Either phase,
  on this screen" (two 60 Hz panes on alternate refreshes, nothing skipped by the lab) is the way to see whether a
  frame given two refreshes comes through late and not lost; that has not been looked at.
