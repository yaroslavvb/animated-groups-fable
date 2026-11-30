# PQRS kernel fields

One self-contained page: a **pattern with exactly the symmetry PQRS**, the sphere with four cone points of orders
P, Q, R, S, made by a radial kernel at every image of the four cone points (with n arms at a point of order n), drawn
in the Poincaré disc (the plane for 2222) and printed on the solid of PQRS pillows, with **the three coupled
partition cards** of PQRS pillows, each with its Length, its Twist and a Play button, and a quiet **kernel panel**
(Decay, Frequency, Swirl, Arms; three styles, their palettes, four looks). Nothing in either pane jumps: the field is
a function of the labelled, oriented orbifold alone. The Lengths are held in a region of orbifolds: each card's Length
runs over a track on which its Twist is free all the way round. Where another card's loop gives way to its twin (its
Twist changes sign there), and only there, its thumb glides to the new number in 0.22 s instead of leaping; every other
change of a card's number is shown as it is, and a press lets a glide go on. Every slider follows the pointer's motion,
so a press anywhere on a slider changes nothing. The page's own address, opened again, gives back the same picture (but
for the Surface's labels, which are placed afresh).

- Built Sun 29 Nov 2026 by a workflow of agents (round 1: the field designs and their judges; round 2: six builders
  and an integrator), in the worktree `/Users/yaroslavvb/git/agf-pqrs-kernel` (main 53a75d1c, fast-forwarded to
  65b64e5f); then verified by five agents and fixed (round 3), verified again by two and fixed again (round 4):
  "Verification, 29 Nov" below. **Deployed Sun 29 Nov 2026, 22:16 PST** (see "Deploy").
- The record of the build: the staging folder `/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields`
  (`S` below): `S/design/` the field designs, their judges and the visual panel; `S/build/<part>/NOTES.md` each
  builder's log, `S/build/integrate/NOTES.md` the integration's.

## The request it answers

Yaroslav Bulatov, Sat 28 Nov 2026, 21:54 PST:

> Come up with a way of visualizing PQRS groups using Radial Kernel Fields. Basically, I want a parameterized way to
> create patterns, which should be given symmetry. It's PQRS symmetry but with ability to specify twist parameter in
> 3 different ways. Reuse visualizers from https://spacesheep.dev/@yaroslavvb/pqrs-pillows, but allow for specifying
> radial kernel field parameters in addition. The goal is to visualize this symmetry. Also, when I twist the
> parameters, I don't want any sudden jumps, so find a way to make the style consistent over the available twisters.
> Also, restrict length to avoid extreme parameterizations.

His words in other sessions that this page follows (as the build's brief relayed them; dates as given there):

- On PQRS pillows, Sun 29 Nov 2026, 11:09 PST: *"the twist controls should have a button which plays the twist in a
  loop, like was done for the pqrs-weaves animation"* (pillows' Play: here each card's Twist has the same button).
- On PQRS weaves (Sun 29 Nov 2026): *"when I adjust the twist, the weaves don't jump"*; *"get rid of the dark lines
  visualizing cuts, visualizing centers is sufficient"* (here: the partition lines are off until a box is ticked);
  *"twist boundaries need to be better protected … there should be limits to my twists to prevent me from getting
  too far"* (the region and the tracks); *"add to the URL the parameters so that I can share it"* (the address
  holds the orbifold, the cut, the look and the lines, and since round 3 the views and the solid's pose); *"make sure it can support 60 Hz without skips"*; a play
  button on each slider *"playing in a loop indefinitely"*; and, at 20:37 PST, a complaint that an animation *"started
  going forward and backward, instead of going just forward"* (here Play only goes forward, round and round).
- On the hub, Sat 28 Nov 2026, 21:15 PST: *"when I switch between sliders and different twists, the image shouldn't
  jump. It should remain the same picture. I'm just changing which area and which directions I'm adjusting."*
  (a press on another card changes not one pixel).
- On another page: *"voronoi chainmail is an overkill, also give an option … a much simpler rendering … that is
  fast"* (this page has no chainmail). He uses an iPad M4 Pro (Chrome and Safari) and cares about 120 Hz.

## What is on the page

| Part | What it shows |
|---|---|
| Presets `2222 3333 2223 2345 4444` and a text field | four orders, each 2 to 9; 2222 is flat, the rest hyperbolic (PQRS pillows' row) |
| Pattern pane | the field in the Poincaré disc (the plane for 2222): the pane of Two features, two handles (its slide, coast, eased wheel at 120 Hz), drawing only its overlay over the field's own WebGL2 canvas; the cone marks (a lens for order 2, an n-gon otherwise; on 2222 at 0.55 of the pane's size) always; a small fixed **legend** (top left; on a screen up to 900 px wide one row under the disc) saying which mark is P, Q, R, S, each on the colour of its own rosette; a **full-screen** button in its corner (pillows' #fs2: the browser's full screen, or the pane over the whole page where a frame forbids it; the same button or Esc leaves) |
| The box `Partition lines` (kernel panel) | ticked: the six seals of the three partitions in their colours, 1 css px at 75 %, held 0.3 own radii off the cone points, and the three thin loops on the solid (off when the page opens) |
| Surface pane | the solid of PQRS pillows in the Poincaré ball (Euclidean for 2222), a turntable (a mouse wheel's turn eased in, as the Pattern pane's wheel), the labels `P3 …`, the six edges in the partitions' colours always, the three loops with the box; printed with the same field, evaluated for every fragment; its reset dimmed while there is nothing to reset |
| Kernel panel | four looks (Pinwheels, Beads, Rippling Wells, Chiral Glass), Style (Print, Contours, Glass), Palette (the style's own), Decay α, Frequency ω, Swirl β, Arms μ, a small reset to the opening look |
| Three cards `PQ\|RS` blue, `PR\|QS` vermillion, `PS\|QR` purple | each partition's loop: Length (its slider runs over the card's **track**) and Twist; the Twist's name is a **Play** button |
| Tutorial tab | six sections with the formulas: the field, why it cannot jump, the arms' reference, own radii, the region and the tracks, Play |
| Address | PQRS pillows' `#k=<orders>&m=<marking>&l=<Length>&tw=<Twist>[&tri=…]`, with `l` and `tw` exact off the sliders' grid, `th` (the cone points' angles, after presses), `v=<az>,<el>[,<zoom>]` (1e-4 degree), then `st` (style), `pal` (palette, when not the style's first), `a`, `w`, `b`, `mu` (the four numbers, 3 decimals), `ln=1` (lines), `pv` (the Pattern pane's view: V and base, two spinors; 2222 two motions), `q`, `cr` (the solid's pose and the camera's radius, when it is not level); only what differs from the opening. A reload gives back the same picture (the Surface's labels are placed afresh) |

The page opens on 3333 in the look Pinwheels (Print on the palette Mint: paper `#9AD5CC`, inks `#0E4F57 #F4F1E4
#E3C04E #6B8F3F`; Decay 2.1, Frequency 0.5, Swirl 1, Arms 1.0). Light theme only, as pillows.

## The field (`src/kf/`)

Labels $f\in\{P,Q,R,S\}$, orders $n_f$, area $A=2\pi(2-\sum_f 1/n_f)$ (the engine's 2222 has area 2). Every length is
measured in the **own radius** of its cone point, the radius of the disc about it (a cone of angle $2\pi/n_f$) that
holds a quarter of the area:

$$\cosh r_f = 1+\frac{n_fA}{8\pi}\qquad(2222:\ r_f=\sqrt{n_fA/4\pi}=0.564).$$

An **atom** is an image $a\in\Gamma P_g$ of a cone point; $n=n_g$; $x=d(z,a)/r_g$. With $s(x)=\sqrt{x^2+0.12^2}-0.12$,
$E(x)=e^{-\alpha s(x)}\bigl(1-x^2/2.5^2\bigr)_+^{3}$ and $\sigma(x)=x^2/(x^2+0.2^2)$:

$$F(z)=\sum_{a}c_{g}\,E(x)\Bigl[e^{2\pi i\,\omega s(x)}+\mu\,\sigma(x)\,e^{2\pi i(\omega+\beta)s(x)}\;t_a(z)^{\,n}\,A_a\Bigr],$$

$c_f=(1.05,\,0.91,\,0.80,\,0.72)_f\,e^{2\pi i\,(0,\,0.2355,\,0.4647,\,0.6971)_f}$, $t_a(z)$ the unit direction **at the
atom** toward $z$ (the angle is taken at the atom: framefree), and $A_a=\overline{W_a}/\sqrt{|W_a|^2+0.12^2}$, where
$W_a$ is the arms' **reference** (the coefficients design): the difference of the mean $n$-th harmonics of the images
of two other labels $g_\pm$ (the pair with the nearest orders), seen from $a$,

$$W_a=M_{g_+}(a)-M_{g_-}(a),\qquad M_h(a)=\frac{\sum_{q\in\Gamma P_h}w\bigl(d(a,q)\bigr)\,t_a(q)^{\,n}}{\varepsilon_W+\sum_{q\in\Gamma P_h}w\bigl(d(a,q)\bigr)},\qquad w(d)=e^{-4.5\,d/u}\Bigl(1-\frac{d^2}{D^2}\Bigr)_+^{3},$$

$u=r_g+\tfrac13\sum_{h\ne g}r_h$, $D=\min(2u,7)$, $\varepsilon_W=10^{-3}\,n\,e^{-4.5}$. This is decision 1 of the build: the
judged graft `S/design/framefree/judge/graft/` (framefree's sum with the coefficients design's reference), with the
judges' fixes (Arms from 0.5; the reference read from a ball about ONE image of each cone point and carried to every
other image by the group; the fold built from the state's own numbers, never from a Twist clamped in the engine's
$10^{-9}$ tie band).

**How it is drawn** (the render design, `S/design/render/DESIGN.md`). $W$ is summed once per state at one image $b$ of
each cone point and carried to $\gamma b$ as $W_b\,(\gamma'(b)/|\gamma'(b)|)^n$. Each pixel is folded into the Dirichlet
cell of the fold's centre (a nearest-image descent whose exit is a certificate), then a fixed and complete list of
atoms for that cell is summed in the Poincaré disc of the fold frame with $\mathrm{PSU}(1,1)$ spinors; the data is one
RGBA32F texture read with `texelFetch`. The Surface pane evaluates the same GLSL per fragment from a vec3 point of
the orbifold per vertex (no bake). A look change changes uniforms only; the texture changes with the state's numbers.
The resolution never changes in time; a frame is a function of (state, look, camera).

**Colour.** Print: $m=|F|$, $p=\arg F/2\pi+\tfrac12$, colour $=\mathrm{mix}(\text{paper},\mathrm{ink}(p),a(m)\tanh 4m)$ with
$a(m)=0.10+0.86\,\mathrm{smoothstep}(0.06,0.34,m)$ and four inks at $p=0,\tfrac14,\tfrac12,\tfrac34$, eased at each stop:
a zero of $F$ is paper whatever its phase. Contours and Glass are the style designer's repaired maps on $G=0.6F$ (no
hue where the phase is free; lines only from functions without a branch cut), their thin lines hairlines of one to
one and a half device pixels in both panes. The rim of the disc fades to the look's paper over its last 1.5 %.

**Why it cannot jump.** Every term is a function of distances and of one oriented angle at an atom, and the sums are
complete (every image within reach), so $F$ is a function of the labelled, oriented orbifold alone: the cut, the
cards' loops, a tile, a frame, a triangulation and a nearest image do not enter it. Every summand is $C^1$ with compact
support, and nothing is divided by a quantity that can vanish ($\sqrt{|W|^2+0.12^2}\ge0.12$). So $F$ moves continuously
with every slider, through Twist 0 and $\pm\tfrac12$, through a loop giving way to its twin, through the solid's change
of triangulation, and a press on another card (which changes only the bookkeeping) changes nothing; the page draws
nothing on a press. The same picture comes from any fold of the same state (two folds differ by at most 1 of 255 on
at most 0.1 % of the pixels: `S/build/core/NOTES.md`).

## The region, the tracks and Play (`src/region.js`)

The four cone points have $c_f=\cos\frac\pi{n_f}$, $s_f=\sin\frac\pi{n_f}$. For each partition $\kappa=\{f,g\}|\{h,k\}$ let
$X_\kappa=\cosh\frac{\ell_\kappa}2$ of its **shortest** loop (read from the cards' natural triangle by Vieta descent on
Fricke's cubic; cut-independent). An edge of the solid and that loop fix each other,
$\cosh d_{fg}=(X_\kappa+c_fc_g)/(s_fs_g)$, so both clauses of decision 3 are lower bounds:

$$R=\bigl\{X_\kappa\ \ge\ B_\kappa\ \text{for the three partitions}\bigr\},\quad
B_\kappa=\max\Bigl(\cosh\tfrac{\varphi\lambda_0}2,\ s_fs_g\cosh\bigl(\varepsilon(r_f+r_g)\bigr)-c_fc_g,\ s_hs_k\cosh\bigl(\varepsilon(r_h+r_k)\bigr)-c_hc_k\Bigr),$$

$\varphi=\frac58$ (of $\lambda_0$, the shortest loop of the signature's opening state), $\varepsilon=\frac12$; `allowed(state)` has
no slack and gives one answer for one labelled orbifold (to $10^{-11}$ through every card and twin move).

**Tracks.** A card's track $[l_{\min},l_{\max}]$ is a constant of the signature: the largest interval such that, with
that card's loop as the cut, every Twist of the circle is in $R$ **and the cut is still the shortest loop of its
partition** (the second clause is the region builder's; see "Differences"). The track's top is found by a certified
branch and bound on $L$ from closed forms of the fan of loops (convex in the Twist; their coefficients $M, N_e, N_o$
fall with $L$, the loops' $X$ rise), no grid; every
point of track $\times$ circle is inside by a hair ($10^{-9}$).

| signature | floors | PQ\|RS | PR\|QS | PS\|QR | opening (cut) |
|---|---|---|---|---|---|
| 2222 | | 0.625 … 1.414 (tie; R alone 1.600) | the same | the same | 1.000, 1.000, 1.414 (PQ\|RS) |
| 3333 | | 1.646 … 3.850 (tie; R 4.016) | the same | the same | 2.634, 2.634, 3.850 (PQ\|RS) |
| 2223 | ×0.735 | 0.605 … 1.925 (tie; R 2.527) | the same | the same | 1.925, 1.317, 1.317 (PS\|QR) |
| 2345 | | 1.585 … 3.762 (tie; R 4.009) | 1.585 … 3.797 (tie; R 3.890) | 1.585 … 3.808 (tie; R 3.903) | 2.536, 3.797, 2.623 (PQ\|RS) |
| 4444 | | 1.911 … 4.514 (tie; R 4.611) | the same | the same | 3.057, 4.514, 3.057 (PQ\|RS) |
| 2229 | ×0.925 | 1.136 … 2.465 (even) | the same | the same | 1.719, **2.563 off**, 1.719 (PQ\|RS) |
| 2299 | | 1.711 … 3.439 (tie; R 4.301) | 1.347 … 3.001 (even) | the same | 2.156, **3.649 off**, 2.563 (PQ\|RS) |
| 9999 | | 2.149 … 5.126 (tie; R 5.137) | the same | the same | 3.438, 5.126, 3.438 (PQ\|RS) |

(`node dev/integrate/tracks-table.mjs`; all 4096 typed signatures: `S/build/region/tracks.json`. "tie": the track
ends where the cut ties its twin; "even": where another partition's shortest loop reaches its bound.) None of the
4096 tracks is empty; the least is a fifth of the Length slider's natural range $[0.4,7]$ ($[0.5,2]$ on 2222; the lowered ones), the
median 0.40. Every opening is inside $R$ with its cut's Length on its track. 216 signatures (196 with two 2s, 20
with three) open with an **inactive** card above its track, by $R$ itself, by up to 21.6 % (2299, 2992, 9229, 9922;
`dev/integrate/count-off.mjs`): that card says so (below).

**The stop rule** (`limit(state, want)`): a drag moves the cut's numbers along the straight path toward the wanted
ones and stops at the first point where a clause would fail, found by a certified branch and bound along the path
(a forbidden gap however narrow is never stepped over), a hair inside. A Length stops at its track's ends; inside
its track a Twist is free all the way round. A card whose Length is off its track (another card's Twist carried it
there) shows it: its rail is lighter outside the track, with a tick under the rail at the track's end, its number muted
and italic, and its slider reaches only from the track to its Length; its Twist stops at the region's edge, and the way
back is always open (nothing freezes). "On the track" is one test everywhere (rangesOf, limit, startPlay, playStep):
within $10^{-11}$ of an end, since a Length at an end read back through a press away and back comes back a rounding
beyond it. A search that runs out of its box budget says so (stopped 'budget'), never 'region'.

**Play** (`playStep`): the cut's Twist round and round at pillows' pace (0.16 turn a second, eased within 0.006 turn
of the flat Twists 0 and $\pm\tfrac12$), past $+\tfrac12$ in again at $-\tfrac12$ (the same orbifold), for ever; never stops
or reverses by itself. If the card's Length is off its track, Play first glides it onto the nearer end (0.4 s,
cosine ease), then loops. A press or a drag on any card's slider, the same button, another orbifold or the Tutorial
tab stops it; a change of the look does not.

## The two panes

- **Pattern** (`src/pattern/`). `make-pane.mjs` generates `pane.gen.js` and `overlay-gl.gen.js` from Two features,
  two handles' `pattern-ext.js` and `pattern-gl.js` by pinned exact edits (the sibling's files are only read): hooks
  `onFrame` (the field is drawn from inside the pane's own draw, with exactly its camera, in the same task as the
  overlay), `afterFrame`, `onRight`, `onReset`; the overlay shader with no paper (marks, lines and rim over a
  transparent ground), at a fixed resolution (no sharpness pop); `set(m, { keepView, exact })` (integration: the
  lines box keeps the view bit for bit), `set(m, { keepView, keepMotion })` (round 3: a coast or the eased wheel goes
  on through a slider's frame and through Play), `set(m, { carryMotion })` and `setView(v, { keepMotion })` (round 4:
  and through the first slider step after a press, which lays the new cut) and `model.markScaleE` (round 3: 2222's
  marks at 0.55). `glue.js` keeps
  pillows' API (show, still, reset, redraw) and adds setLook (it draws at once, in the caller's frame, as the Surface
  pane does), setLines, camera, probe, viewCode / setViewCode (the view for the address); a restored WebGL context sets
  the overlay's model again. Labels are a fixed legend, not pills: far from the held pair one slider step moves a copy
  by up to 0.57 of the copies' spacing (9999), where no position can tell one copy from the next (`legend.js` head).
  Two jumps that PQRS pillows has today are fixed here: an inactive card's seals jumped to its twin's at Twist 0 and
  at the wrap (now cross-faded within 12 % of the tie), and the first slider step after a press moved the picture 3.6
  times as much as the next (`carry.js`: the new cut is laid by the flipped orbifold's tile).
- **Surface** (`src/surface/`). `make-render3d.mjs` generates `render3d-field.gen.js` from The Folding's `render3d.js`
  (30 anchored edits; the last two, round 3: a label keeps its spot across a pause, its hysteresis and its glide, and
  nothing is placed in a pane of no size, so a hidden tab keeps every spot): a vec3 point of the pair frame per vertex, `kfColour(kfField(p))` per fragment, lit as The
  Folding lights its paper. `model.js` is pillows' surface model with three changes for continuity: the solid is
  **eased near flat states** (the exact solid opens like a square root at Twist 0, $\pm\tfrac12$ and at a change of
  triangulation: 10 jumps of 9 times the median in pixels; now its thinnest spread grows in step with the Twist,
  exact from about 0.15 turn on 3333, a few per cent thinner all the way round on mixed orders such as 2345; eased ONCE:
  the model does it, show.js no longer squashes it again; the print stays exact), Play's steady pose takes the nearest of the level pose
  and its half turns (it flipped by half a turn on four cards), and the camera's frame is a continuous clamp.
  Seams: the copies of one point get one puff direction (a pale crack along every seal is gone). `pane.setLoops(on)`:
  the three thin loops follow the lines box; a cold draw (a new orbifold) takes its camera frame at once; a link may
  give the solid's pose and the camera's radius (`model.set(state, { pose, radius })`). A mouse wheel's turn goes
  through two-features' two-stage smoother (30 ms) at the screen's rate (round 4: one notch turned the solid 24
  degrees in one frame); a press on the solid stops it where it is.

## Differences from the build's decisions and fixed interfaces

Each part's own list is at the top of its README section in `S/build/<part>/README-section.md` (core, region, shell,
gate) or `dev/surface/README.md`, `dev/pattern/README.md`. The ones that change what the page does:

1. **Tracks keep the cut its partition's shortest loop** (region). Decision 3's track is the largest interval with
   track $\times$ circle in $R$; here it is in $R\cap\{$the cut no longer than its twin$\}$. Without it a press made
   while the cut is longer than its twin hands that long loop to an inactive card, and Play of the new cut then
   lengthens it without end (3333: 4.0 → 15.5 in two turns, then pillows' cap swaps it with a jump:
   `dev/region/exp-growth.mjs`). Price: a track's top is the tie when that comes first (2222 1.414 instead of 1.600,
   3333 3.850 instead of 4.016); at every opening (all have Twist 0, a mirror-symmetric structure) one inactive card
   stands at the top of its track, or, in 216 signatures, above it.
2. **TIE_SLACK** $3\cdot10^{-4}$: the cut may be longer than its twin by at most 0.03 % of $X$, because every opening
   has one card exactly at a tie; a press made inside such a shallow lobe costs, at the next move, a twin exchange
   whose Length step is at most about $8\cdot10^{-4}$.
3. **Lowered floors for 28 signatures** (decision 3 allows it and asks to say so): all with three 2s ($222n$ in its
   four placements); both floors scaled by 0.735 (2223), 0.945 (2224), 0.965 (2225), 0.95 (2226), 0.94 (2227), 0.935
   (2228), 0.925 (2229), so that every track is at least 20 % of the Length slider's range $[0.4,7]$. On 2223 two
   cone points can then come as close as 0.37 of $r_f+r_g$ (harness T6: centres 0.302 apart).
4. **Labels are a fixed legend**, not pills (decision 4's fallback), always.
5. **The solid is eased near flat states**, Play's steady pose and the camera's frame are pillows' rules made
   continuous (above). Text that said "the exact solid" now says "the solid".
6. **Presses are `flips.js` `flip`** (integration), not pillows' `state.js` `activate`: activate also re-ties the comma
   print, 40 to 110 ms a press on the Intel, which this page never draws (`dev/integrate/press-cost.mjs`). The state
   is the same but for `print: null`.
7. **Interfaces** (all additions, none required): `fieldData(state, look, opts?)` and `kfBind(…, opts.px)`;
   `createFieldLayer(canvas, { preserve })` with `readField`; `createPatternGlue(canvas, { labels, preserve,
   afterFrame })`; `createSurfaceModel` from `src/surface/model.js` (not pillows'), `showSurface(…, { lookOnly, ease })`,
   `resetSurface`; `createPanel(host, { lines, onLines, symbols })` with `setLines` (the lines box lives in the
   panel); `fromHash` never null (an unreadable orbifold opens 3333, `bad: true`); region.js adds `admit` (every
   opening and link goes through it), `margins`, `shortest`, `moveTo`, `turn`, `startPlay` and the constants; and
   (round 4) `exchanges(state)` (each card's count of twin exchanges along the path: carry keeps it on the state as
   `state.ex`) and `otherEnd(state)` (a cut at Twist $\pm\tfrac12$ written from the other end, as Play goes round).

## Files

| File | What |
|---|---|
| `src/kf/params.js`, `colour.js` | the panel's numbers, styles, palettes, looks; the colour maps in float64 |
| `src/kf/group.js`, `data.js` | the fold, the tile walk, spinors; `fieldData` (one texture and uniforms a state) and `evalField` in float64 |
| `src/kf/glsl.js`, `layer.js` | the field and its colours as GLSL ES 3.00 (`KF_GLSL`, `kfBind`); the Pattern pane's field canvas |
| `src/pattern/make-pane.mjs` → `pane.gen.js`, `overlay-gl.gen.js` | the generated Pattern pane and its overlay (and three of the sibling's own pane tests) |
| `src/pattern/glue.js`, `carry.js`, `copies.js`, `seals.js`, `legend.js`, `pills.js` | the pane's glue: the field under the overlay, the flip's view, the seals, the legend (pills: an option) |
| `src/surface/make-render3d.mjs` → `render3d-field.gen.js` | the generated renderer (The Folding's, with the field hook) |
| `src/surface/model.js`, `pane.js`, `show.js` | the solid (eased), the Surface pane, `showSurface` / `resetSurface` |
| `src/region.js` | the region, the tracks, the stop rule, Play |
| `src/page.js`, `page.template.html`, `page.css`, `panel.js`, `address.js`, `tutorial.html` | the page, the kernel panel, the address, the Tutorial (`node dev/shell/paste-tutorial.mjs` puts it into the template; the build does it first) |
| `src/slider-drag.js` | every slider (the cards', the kernel panel's) follows the pointer's motion from the press, never its position (round 3); a value moved on under a held pointer (another finger) is where its drag goes on from; a pointer's focus draws no ring (round 4) |
| `src/card-display.js` | the Twist each card shows: a glide only where its loop gave way to its twin (region.js counts it), every other change as it is, a press changes nothing, a thumb keeps the end it came from within 0.005 turn past it (round 4) |
| `test/` | 33 files, 166 tests (below) |
| `tools/check.mjs`, `film.mjs`, `gate-*.mjs` | the browser gate and the films; `tools/browser.mjs`, `shot.mjs`, `pixdiff.mjs`, `sheet.mjs`, `jumpscan.mjs`, `remote-node.sh`: the job's browser door and remote runner (`S/tools/README.md`) |
| `site/index.html` | the build |
| `dev/kf`, `dev/pattern`, `dev/surface`, `dev/region`, `dev/shell`, `dev/gate`, `dev/integrate` | each part's scratch: probes, dev pages, experiments (`dev/render-proto`: round 1's prototype; its data is not kept) |

Nothing of a sibling page is edited. The engine, the cards and Play's pace are PQRS pillows' (`state.js`, `flips.js`,
`cards.js`, `play.js`, `surface-model.js` for `fitRigid` and `levelPose`), the pane and the 120 Hz helpers Two
features, two handles', the renderer The Folding's, the build and the address helper Classification of Surfaces',
all imported by relative path or generated by a pinned script. They change under this page: rebuild and rerun the
tests after every fast-forward; `node src/pattern/make-pane.mjs --check` and the generator tests say when a sibling
moved.

## Test

```sh
cd standalone/pqrs-kernel-fields
node --test                                   # every module's tests, no browser: 33 files, 166 tests
bash tools/remote-node.sh --test --test-concurrency=4 "$PWD/test"     # the same on the mini (the Intel stays light)
node --test test/region-tracks.test.js        # the 4096-signature table, which the mini does not have
node src/pattern/make-pane.mjs --check        # the generated pane is what the sibling's files make today
node src/surface/make-render3d.mjs --check    # the generated renderer, the same
```

Last runs (Sun 29 Nov 2026, 21:00 PST, round 4's sources): on the mini 166 tests, 165 pass, 0 fail, 1 skipped (the
table), 122 s with four workers (`S/verify/fix-2/logs/tests-remote-1.log`); on the Intel the table test 2 pass, 1
skipped. Round 4's tests: region-exchange (the count of twin exchanges changes exactly where a card's Twist leaps, in
Play on five signatures and in slow drags of every card of four; a wrap of the cut is none; otherEnd keeps the cards),
card-display (the glide only at an exchange, exact on brisk drags, a press changes nothing, the ends' band, the chart
drags and keys start from: 5 of its 6 tests fail on round 3's logic behind the same API, `S/verify/fix-2/before/`),
slider-drag (a value moved under a held pointer, the let-go, the focus without a ring: fail on round 3's file),
surface-wheel (the eased notch: fails on round 3's pane), pattern-motion (the motion through the carry after a press;
the same harness shows it stopping without the new options). Before that (19:09 PST, round 3's sources): on the mini
148 tests, 147 pass, 0 fail, 1 skipped (the
table: `S/build/region/tracks.json` is not synced there), 119 s with four workers; on the Intel the table test passes
(2 pass, 1 skipped: `REGION_LONG=1` runs all 4096 openings afresh, about two minutes on the mini). The region's long
walks on round 3's region.js: 39 signatures x 1500 moves (58,500 page moves) on the mini, 0 problems
(`S/verify/fix-1/walks/`, `walks-check.mjs`). Round 3's tests: region-ontrack (a Length a rounding past its track's
end is on it for limit and Play; a budget run-out is 'budget'), the single easing (surface-show), the pane's motion
through a slider's set() (pattern-motion), the relative sliders (slider-drag), the exact address with the views, the
angles and the pose (address), the renderer's two label edits pinned (surface-render3d). What the tests hold: the
field against a literal evaluation of the formula (images from words in the four turns, every reference summed
afresh: under $10^{-8}$) and its invariance under the four turns; the colour maps; the generated pane and renderer
pinned byte for byte, and the sibling's own pane tests run on the fork (the 120 Hz wheel smoother, the trace, 3000
frames of stepAuto); seams of the solid in float64 (at most $1.5\cdot10^{-13}$); the region's closed forms against the
engine, its certified bounds, the openings, the stop rule (the three judges' traps: nothing outside, nothing frozen),
Play (a glide, a whole turn returns), and the long walks' record (78,000 page moves on 39 signatures: no state outside
$R$, no frozen slider, no jump); the panel, the address (378 round trips), the shell's ids and the build's rules.

**The judges' harness on the shipped field** (`S/design/harness/`, with `src/region.js` as the region):
`bash tools/remote-node.sh $S/build/core/run-harness-remote.mjs` → **VERDICT PASS**, T0 to T5 and T7 PASS, T6 INFO,
46 s on the mini, Sun 29 Nov 2026 (T1 invariance $6.5\cdot10^{-9}$ within 4 of the origin; T2 a press $7.7\cdot10^{-13}$ in
80 presses; T3 the same orbifold reached another way $2.7\cdot10^{-10}$; T4 the largest jump in 54 slider sweeps
$8.4\cdot10^{-9}$, walks $6.4\cdot10^{-9}$; T5 mirror $\ge0.753$, labels $\ge0.918$; T6: 375 of 375 grid states in $R$, at most
230 atoms, `makeField` 0.45 ms median; report `S/build/core/harness/report.full.json`, log
`S/build/integrate/harness-full.log`).

## Build

```sh
npm run build        # pastes src/tutorial.html into the template, then from ../classification-of-surfaces:
                     #   node build.mjs --template ../pqrs-kernel-fields/src/page.template.html --entry ../pqrs-kernel-fields/src/page.js \
                     #        --css src/styles.css,../two-features-two-handles/src/page.css,../pqrs-pillows/src/page.css,../pqrs-kernel-fields/src/page.css \
                     #        --out ../pqrs-kernel-fields/site/index.html
                     # and copies it to ../../docs/pqrs-kernel-fields.html
npm run build:site   # the same without the copy into docs/
```

756.8 kB (214.5 kB gzipped; js 400.3 kB, css 54.4 kB), 249 formulas typeset (round 4's build; round 2's was 681 kB
with 186), about 2.5 s on the Intel. The build's own rules hold
(one script, one style, no link, img, iframe, CSS `url()`, no address off its allow-list, none in a GLSL comment, no
`<` directly before a tag name in script text); the three letter sequences a publish refuses (pillows `SPEC.md` § 1.8)
are not in the file (`tools/check.mjs` looks). esbuild warns of a stray `}` at the end of pillows' `page.css`
(pillows' own; harmless). The build rewrites the tracked `../classification-of-surfaces/src/gen/math.js` with the same
bytes: leave it.

## Check (the gate before the page is shown)

```sh
REMOTE_WITH_SITE=1 REMOTE_TIMEOUT=3600 bash tools/remote-node.sh tools/gate-remote.mjs check "$PWD/site/index.html"
                                                 # the whole gate on the mini, with a Chrome of the mini (about 22 min)
node tools/check.mjs                             # the same from this Mac through the job's Chrome pool (about twice as long)
node tools/check.mjs --only desktop --checks switch,play      # parts of it; --quick: fewer steps (for work, not the gate)
node tools/film.mjs site/index.html --path all --sig 3333 --card 1      # films for a judge (frames, steps, a contact sheet)
```

The built page in headless Chrome, desktop 1280x900 at scale 2 and phone 390x844 at scale 3. One line a check, `ok`,
`FAIL` or `skip`, exit 1 on any `FAIL`. What it checks (the head of `tools/check.mjs` is its manual): both panes draw;
every preset and three typed signatures open inside $R$ with the cut on its track; mouse drags of every card's two
sliders move the other cards and both panes; the cards' colours; **switch**: a press of another card's slider changes
not one pixel of either pane at the device's own pixels (3333, 2345, 2223, 2222, and 3333 in another look); **no
jump**: each card's Twist in 200 steps through 0 and $\pm\tfrac12$ and its Length over its track in 120, both panes at
every step, suspects looked at in windows of the slider's own step and, always at Twist 0, $\pm\tfrac12$ and wherever the
page's bookkeeping changed, refined five-fold four times through the page's hook (a jump keeps its size, a continuous
change shrinks), and a chain of small moves on cards 1, 2, 3, 1 begun by grabbing each card; **play**: each card 500
frames of the page's own clock (driven): forward at every frame, round at least once, no frame stands out, the glide
of an off-track card; **region**: the track's ends hold, 60 random drags never leave $R$ nor freeze a slider, the
off-track card; **look**: each kernel slider in 40 steps (continuous), the styles, palettes, looks, the reset, the look
in the address; **lines**, **address**, **tutorial**, **overflow**, **layout** (44 px targets on the phone), **errors**,
and the refused letter sequences.

Round 4's run (`S/verify/fix-2/logs/gate-1.log`; the 21:00 build 7e825a974acd01a3, the same file as
docs/pqrs-kernel-fields.html; on the mini, 21:00 to 21:23 PST): **153 ok, 0 FAIL, 0 skip** in 1343 s. In it: 30 presses
of another card's slider, not one pixel of either pane changed (the cards' precise numbers within 1.3e-15); every
no-jump sweep and chain; Play on every card forward, round once, the 2299 glide; the lines box; the address; no console
error, no page error. After it, the verifiers' own drivers on the same build (`S/verify/fix-2/FIXES.md`): the Pattern
pane's full screen (native, fallback with Esc, phone, iPad upright, during Play) gives back the same pixels; plain Play
on 3333, 2223, 2299, 4444, 2345 shows only the designed wraps, no flash; 25 presses at special states change 0 px.

Round 3's runs (`S/verify/fix-1/logs/`): the final gate (gate-2.log; the 19:08 build d9f873b982162fbe, the same file as docs/pqrs-kernel-fields.html; on the mini, from 19:11 PST): **153 ok, 0 FAIL, 0 skip** in 1346 s. In it: 30 presses of another card's slider (desktop and phone; 3333, 2345, 2223, 2222 and 3333 in another look), not one pixel of either pane changed, the cards' precise numbers within 1.3e-15; every no-jump sweep and chain without a jump; Play on every card forward at every frame but its first (which starts the clock), round once, and stopped by a press or a drag with the cards' numbers still; the lines box with the Surface's loops; the address: the numbers within 0.0000 and the Pattern pane a mean of 0.00 of 255 (judged); no console error, no page error. Checkpoint before it (gate-1.log, the 18:42 build, before the
address's view and pose): 149 ok, 4 FAIL: "play PR|QS: stopped by a drag of its own Twist, the numbers still moved"
(desktop, phone: the twin exchange's glide finishing on the display after the stop; the gate reads data-value, which
now keeps the card's own number while its thumb and text glide) and "errors" (desktop 5, phone 1: slider-drag.js took
an inherited `valueOf` for an option and threw at every mouse press on a kernel slider; fixed, with a test). The gate
itself: the lines check now also asks that the Surface's loops come with the box and go without a trace; the address
check judges the Pattern pane (its view is in the address); `GATE_DEBUG=1` prints a page error's stack.

The run before round 3 (Sun 29 Nov 2026, 16:47 to 17:07 PST, the build of the day, on the mini): **153 ok, 0 FAIL, 0 skip** in 1339 s
(`S/build/integrate/gate-final/check-full.log`). In it: 30 presses of another card's slider, and not one pixel of
either pane changed; 24 no-jump sweeps (desktop 3333, 2223, 2222; phone 3333) and 4 chains, no jump, jumpscan's rule
held at every step of every sweep and of Play (the closest: one Play frame of the Surface at 0.94 of its run's limit,
phone PR|QS); Play forward at every frame on every card, round once, the 2299 glide 0.40 s; the lines box and the
look's address give back the same pixels (0.000 %, a mean of 0.00 of 255 in the Pattern pane). Two let-goes changed
the Surface pane a little (desktop 2223 PQ|RS Twist: 0.12 % of its pixels by a mean of 0.10; phone 3333 PQ|RS Length:
0.76 % by 0.69), under a step's limit and so ok by the gate (explained in round 3: a Surface label still gliding,
0.16 s, when the last step's picture was taken). The run before (the 16:16 build): 151 ok,
2 FAIL, two chains whose grab changed 11 pixels at the edge of the "Drag to slide" pill by 1 to 5 of 255; those
pixels changed at rest as well (Chrome re-blending the pill over the WebGL canvas: `dev/integrate/probe-hint.mjs`),
and `will-change: transform` on the pills stopped it.

Its own fix (integration, Sun 29 Nov 2026): the gate's CDP session now carries the viewport's device metrics
(`tools/gate-page.mjs` `openPage`). Before, Chrome's `Page.captureScreenshot` restored the metrics of the session that
asked (none), so the gate's first picture dropped the page's `devicePixelRatio` to 1 for the rest of the run: every
check after it saw the page at half (phone: a third of) its resolution, and the lines and look-address checks
compared a 2x picture with a 1x one (their false FAILs on the 14:12 build).

The gate was shown to fail when it should (`S/build/gate/NOTES.md`, on the 14:12 build, before that fix): a press that
moves the cut's Twist by $10^{-4}$ (switch: every press FAIL), the Pattern pane moved by one css px at Twist 0, its hue
turned by 20 degrees at Twist 0 or 1/4, the Surface's by 15 at Twist 0 (no jump: every card FAIL), Play that goes back,
a NaN, a frozen slider. Not rerun after the fix.

## Verification, 29 Nov

Round 3, Sun 29 Nov 2026, 17:15 to 19:35 PST: five verifiers (visual, jumps, code, devices, referee; `S/verify/<name>/`,
each finding with its reproduction) on the 17:14 build, then one fixer (`S/verify/fix-1/FIXES.md`: every change, its
test and its re-check; `S/verify/fix-1/orig/` holds the sources as they were). What was found, and what was done:

| finding (by) | what it was | done |
|---|---|---|
| A Twist froze near -1/4 on a card shown on its track (code, blocker) | after Play's glide (it lands on the track's top exactly) and a press away and back, the Length came back 4e-16 above the top; `limit` used a strict test, went to the search, its box budget ran out at the tie clause, and called that the region's edge | one "on the track" test (to 1e-11, rangesOf's) in limit, startPlay, playStep; a budget run-out is 'budget', not 'region'. In the page: dragged to -1/2 with no stop (before: stuck at -0.250). Tests: region-ontrack (F4, F3), the walks |
| Another card's Twist leapt half its slider at Twist 0 and at Play's wrap (visual blocker, jumps major) | a twin exchange (inherited from pillows); also a card touching +-1/2 showed the other end for one step | the exchange is shown as a 0.22 s glide (largest step in one frame 0.083 turn instead of 0.500); a card touching an end keeps its end (region.js carry); a real wrap (another card's Twist passing +-1/2, the same Twist: 3333 with PS\|QR the cut, PQ\|RS's Twist where the cut passes 0) is still shown at once, as Play's own |
| A press just off a thumb moved the value; a grab off the middle snapped it; a finger's drag waited 15 px then jumped 0.11 turn (jumps, devices: majors) | the native range sets its value from the pointer | `slider-drag.js`: every slider follows the pointer's travel from the press. Presses 12, 20, 14, 30 px off: nothing changes; a touch drag: 0.010 every 1.5 px from the first move; test slider-drag (6) |
| The solid eased twice near flat states (code, major) | show.js squashed the model's eased solid again, after the pose | one easing (the model's); test in surface-show |
| A look change showed one frame of the solid new and the disc old (jumps, major) | the Pattern's redraw was scheduled a frame later | drawn at once: both panes change in the same frame (hunt.mjs look: +1 frame 0.69 / 0.18, +2 nothing) |
| Labels hopped 11 to 40 css px at the first move after a rest (jumps, major) | the renderer chose every spot afresh after 250 ms | no fresh choice after a pause; nothing placed in a hidden pane (hunt.mjs hop: 0 of 19 resumes at once, before 14) |
| Play killed the pattern's coast and eased wheel (code, major) | each frame's set() stopped the pane's motion | set(..., { keepMotion }) (test pattern-motion) |
| A reload of the page's own address was another picture (jumps, major) | rounded numbers; the pattern's view and the solid's pose not in the address | exact numbers, th, v to 1e-4 degree, pv, q, cr: Pattern 0 % of its pixels after 7 kinds of moves (before 68 %), the Surface without its labels 0 % (before 19 %); its labels are placed afresh (0.1 to 0.46 % of its pixels) |
| No full-screen button (visual, devices: major; his 13:26 ask on pillows) | | pillows' #fs2 and its fallback; the field and the overlay in register (one frame), back to the same pixels |
| 2222's lenses over every rosette's eye (visual, major) | | 2222's marks at 0.55 of the pane's size |
| Tutorial: "nothing on the page changes" at the wrap; "a rosette keeps one ink" (referee M1, M2; visual) | both false as written | §6 and §1 rewritten; the referee's m1 to m12 and n1 to n8 taken, but for two strings of n6 (the off-track tooltip's "hold", the Pattern canvas's label "hyperbolic plane" on 2222) (§5 now says what a card's Length and Twist are) |
| Minors and nits: Play's 0.4 s stall over 1e-15; marks gone after a lost context; the let-go nudge after a stop; the phone's legend over the disc, its status line wider than the screen, four formulas cut; the off-track cue under the thumb; the palette's black ring; the Surface reset looking active; the cold camera ease; Play's first frame | | all fixed (FIXES.md has each) |
| Deferred | 9999's speed (13 ms of script a Play frame), the texture's re-allocation, PS\|QR's flat solid seen edge-on in Play, 2223's lowered floors, a Surface full-screen button, the labels' sub-pixel softening | see "Not built, not seen" |
| My own slip, caught by the gate | slider-drag took an inherited `valueOf` for an option: every mouse press on a kernel slider threw | fixed, and a test that fails on it |

The P2 item of the round: the Surface pane's thin loops now follow the box "Partition lines" (off when the page opens);
its six edges and labels always stay. After all of it: the node suite on the mini 148 tests, 147 pass, 0 fail, 1 skipped (the
4096 table, which passes on the Intel); the region's long walks 58,500 moves, 0 problems; the full gate on the mini on
the final build d9f873b982162fbe: **153 ok, 0 FAIL, 0 skip** (`S/verify/fix-1/logs/gate-2.log`).

**Round 4**, Sun 29 Nov 2026, 19:35 to 21:30 PST (the fixer from 20:25): two verifiers again (`S/verify/rejumps-1/`, `S/verify/revisual-1/`)
on round 3's build d9f873b9, then one fixer (`S/verify/fix-2/FIXES.md`: every change, its test and its re-check by
the verifiers' own drivers; `S/verify/fix-2/orig/` holds the sources as they were). What was found, and what was done:

| finding (by) | what it was | done |
|---|---|---|
| An inactive card's thumb flashed across its whole slider and back when its Twist grazed +-1/2 (rejumps-1 I, major) | 2345, PR\|QS flicked to +1/2 then played: PS\|QR's Twist touched -1/2 by 2e-5 twice a turn, and every wrap was shown at once: 8 flashes in 760 frames | `card-display.js`: a thumb keeps the end it came from while its Twist is within 0.005 turn past it (its number written a hair past the half). The same Play: 0 flashes (the one real wrap a turn is shown once, 0.005 turn late); the drag: the flash at moves 78/79 gone |
| Other cards' Twists stalled and trailed on ordinary drags (revisual-1, major; rejumps-1 C, minor) | round 3 glided at ANY change over 0.05 turn a frame and restarted the ease at every such frame: up to 0.37 turn behind, sliding 0.2 s after the hand stopped | region.js carry counts each card's twin exchanges (`exchanges`), and only a counted exchange glides; the glide is an offset that decays while the number moves. brisk drags (3333 0.08 turn a frame, 2345 0.014 and 0.03): the thumbs on their numbers every frame (gap 0.001, the thumb's rounding; before 0.18 to 0.33); a real mouse at 12 px a frame: 3333 gap 0.000 (before 0.199) |
| An arrow key on a gliding card jumped both panes (rejumps-1 B) | cards.js steps from the shown (gliding) number: -0.25 -> +0.204, the Pattern 47 of 255 | the cards hold each card's own number (in its thumb's chart); the glide is drawn over it: -0.25 -> -0.24, the Pattern 19.19 (a key at rest 19.15) |
| A press or the Play button on a gliding card snapped its thumb 85 css px (rejumps-1 A) | a press ended the glide | the glide goes on under a press, a key and Play, frame for frame as without them (largest step 10.9 css px a frame, the glide's own); the panes 0 % |
| Two fingers jumped the picture (rejumps-1 D) | a resting finger's drag restarted from its press value after the other finger moved its card; the lift re-applied a stale value | slider-drag.js re-bases a drag where the value moved under it, and the let-go sends the value the page holds: phone 3333 B's first move 17.05 of 255 (later steps 16.5; before 64.24), A again 4.07 (before 50.60), the lift nothing (before 50.85); iPad size the same |
| An off-track card's slider was re-laid at a later press: its thumb moved 9.6 css px (rejumps-1 G) | the let-go of a drag that changed nothing on the state laid no cards | the cards are laid at the let-go: the press later changes 0.00 px (the thumb moves at the let-go, with the hand leaving) |
| A focus ring on every pressed thumb once the keyboard was used; also after drags (rejumps-1 H, revisual-1) | slider-drag.js focused the range from script after a pointerdown, which Chrome takes for keyboard focus after any typing | `focus({ focusVisible: false })` and a `data-pfocus` mark (no ring under it; the first key drops it): presses after typing 0.0006 % of the cards' pixels, max 1 of 255 (before 0.22 to 0.25 %, max 255) |
| A mouse-wheel notch turned the solid 24 degrees in one frame (rejumps-1 F, inherited from pillows) | `onWheel` set the view per event | eased (two-features' two-stage smoother): 0 at the event, then 2.0, 5.5, 5.4, 4.7 ... 0.13 of 255 over 14 frames (before 14.5 at once) |
| The first step after a press stopped a coast or the eased wheel dead (rejumps-1 E, nit) | the carry path's set() and setView() stopped the pane's motion | `set(m, { carryMotion })`, `setView(v, { keepMotion })`: the coast goes on (45.9, 43.7, 41.7 ...; before 45.9 then 14.9) |
| Tutorial §1's first display cut on 375 and 360 px phones (revisual-1) | 363.1 px wide | the arm's phase on a line of its own ($\varphi_a$): 314.5 px, every display at most 316.5 px |
| The Pattern pane 18 px taller than the Surface pane at 900 px wide or less (revisual-1, nit) | the legend's row | both panes stretch to their row: 224 / 224 (phone), 439 / 439 (iPad 11 upright) |
| Two-tone's tooltip (revisual-1, nit) | it claimed the shapes tell the labels apart also on equal orders | says where they do and where they do not |

After all of it: the node suite on the mini 166 tests, 165 pass, 0 fail, 1 skipped (the 4096 table, which passes on the
Intel); the full gate on the mini on the final build 7e825a974acd01a3: **153 ok, 0 FAIL, 0 skip**
(`S/verify/fix-2/logs/gate-1.log`); macOS WebKit on the M5: grabs and presses as in Chrome (`logs/wk-snap.log`).

Not done in round 4: the near-seam exchange (a card's loop giving way to a twin whose Twist is next to it across the
ends, 0.042 turn on the circle on 2345) is still shown as a wrap at once, as every real wrap of an inactive card is (a
fade for wraps stays deferred); the region's long walks were not rerun (carry's triangle is the same bit for bit: only
the count was added beside it; the node suite's fresh walks of 300 moves on 2222, 2345, 2299 passed).

## Deploy

Deployed Sun 29 Nov 2026, 22:16 PST: the gated build 7e825a97 (`site/index.html` = `docs/pqrs-kernel-fields.html`,
sha256 `7e825a974acd01a3…`), built from main 65b64e5f's sibling sources.

- **GitHub Pages**: `docs/pqrs-kernel-fields.html`, linked from `docs/index.html` (Developer, after PQRS pillows):
  https://yaroslavvb.github.io/animated-groups-fable/pqrs-kernel-fields.html
- **spacesheep**: space `4cc7cc57-2bea-4f64-9e20-f7ede92675c1`, https://spacesheep.dev/@yaroslavvb/pqrs-kernel-fields,
  **private** (only the owner and the people invited; share it with `spacesheep share pqrs-kernel-fields --visibility
  …`). First version `023593cb6287`. The folder `~/spacesheep/yaroslavvb/pqrs-kernel-fields/` is pinned to it by its
  `.spacesheep.json`: copy `site/index.html` there and `spacesheep deploy . --space 4cc7cc57-2bea-4f64-9e20-f7ede92675c1
  --base <the live version's sha> -m "<what changed>"` (`spacesheep versions pqrs-kernel-fields` lists them).
- **Before deploying a rebuild**: the page imports sibling files by relative path, and they change under it (after this
  build, pillows' `cards.js` and `page.css` changed at 98914d10: the cards' heads can draw symbols, an opt-in this page
  does not use). After a fast-forward run `node --test` (on the mini: `bash tools/remote-node.sh --test`), the
  generators' `--check` (`node src/pattern/make-pane.mjs --check`, `node src/surface/make-render3d.mjs --check`) and
  the full gate `tools/check.mjs` (about 22 min on the mini) before a rebuild goes out.

## Not built, not seen

- **Safari / WebKit and the iPad** (his devices): no real iPad, and no iOS WebKit. The device verifier (round 3) ran
  headless macOS WebKit 26.5 on the M5 (Playwright) on the 17:14 build, desktop and iPad-sized with touch: both panes
  draw, presses change nothing, drags, Play and the Tutorial work, no console message (`S/verify/devices/NOTES.md`);
  round 3's sliders (pointer events, no native range under the pointer) were checked with a mouse in that WebKit too
  (grabs off the middle: no snap; presses up to 30 px off a thumb: nothing changes) and with CDP touches in Chrome;
  touch in iOS WebKit (his iPad's Safari and Chrome) was not checked. Round 4's build was checked in the same macOS
  WebKit for the mouse grabs and presses (no snap, presses change nothing: `S/verify/fix-2/logs/wk-snap.log`); its
  other changes (the cards' display, two fingers, the focus ring, the Surface's wheel) in Chrome only. Real 120 Hz
  was not measured (headless Chrome runs at 60 Hz). The page sets `html.ios-wk-120` on iOS third-party browsers (Two
  features' rule: every CSS transition off, each would lock the page to 60 Hz there).
- **Speed.** In the page, in the mini's Chrome (Apple M4), a Twist drag costs 3.3 to 3.4 ms of script a frame on 3333,
  2345 and 2222 (Pattern 1.3 to 1.5, Surface 1.7 to 1.8, the cards 0.15, the region's stop rule and the input 0.2;
  the worst single frame 17 to 21 ms; `node dev/shell/probe/perf.mjs standalone/pqrs-kernel-fields/site/index.html`),
  and each pane's frame, measured alone by its builder on the M4: Pattern 2.8 to 2.9 ms (field and overlay, 888 px
  square), Surface 1.4 to 2.2 ms a camera frame and 2.6 to 4.5 ms a slider frame. Room for 120 Hz (8.3 ms) on the
  presets there, but neither the two together nor a 120 Hz screen was measured. At high orders and on slow GPUs: on
  9999 a slider frame costs 10 to 40 ms of script (the field's data: about 8,000 tiles and 600 atoms) and 9 ms of GPU
  on the M4, so drags there run below 60 Hz. On the Intel's UHD 630
  the Pattern pane's field takes 7.7 to 11.9 ms of GPU a frame and the Surface pane 15 to 20 ms a slider frame (each
  measured alone): the page cannot hold 60 Hz there during a drag. Not measured together, and not on the iPad.
- **A lost WebGL context**: exercised in round 3 by the code verifier (WEBGL_lose_context): the field and the Surface
  came back exactly; the overlay came back without its cone marks until the next slider move. Fixed (glue.js sets the
  overlay's model again at a restore of either canvas). Re-run on round 3's build (the verifier's probe): all four
  scenarios come back exactly (0.00 % of the samples, max 0; the overlay's before: 0.33 %, max 215).
- Of PQRS pillows: the journey and its chips, the table of pillows, the comma print, the Voronoi chainmail (decision
  4 dropped them). Label pills on the copies (an option of the glue, `labels: 'pills'`, off: they can hop under a
  slider step far from the held pair). A fifth kernel slider. A dark theme. Mirrors, more cone points, dragging the
  pattern to change a card.
- **The arms' owed turn** (Tutorial § 3) was measured by the referee (round 3, `S/verify/referee/owed-turn.mjs`, 14
  signatures, every label, 9 Lengths of every track, 240 Twist steps): one whole turn of the named card's Twist turns
  the rosette by one arm spacing at EVERY Length of its track; the other two cards owe nothing. The Tutorial says so.
- **Not done in round 3** (deferred, with the reason): 9999's speed (13 ms of script a Play frame on the M4: the field's
  data per state; to make incremental or to move off the main thread), the data texture's re-allocation each state
  (texSubImage2D into a texture with room), the flat solid seen edge-on at PS|QR's Twist +-1/2 during Play (pillows'
  steady pose; a least tilt would change the pose rules), 2223's lowered floors (a region rule: the lead's), a
  full-screen button on the Surface pane, the labels' sub-pixel softening while they move (Tutorial tab during Play).

## Choices he has not seen yet, and may question

1. **A legend, not label pills**, in the Pattern pane's corner (each label's mark on its rosette's colour); on a
   screen up to 900 px wide one row under the disc.
2. **The tracks' tie clause** (Differences 1): a track ends where the cut ties its twin when that comes before $R$'s
   own end, so on every opening one inactive card's Length thumb sits at the right end of its slider; and 216
   signatures open with an inactive card above its track (by up to 21.6 %), shown as off.
3. **Lowered floors for the 28 signatures with three 2s**, and the 0.03 % tie slack (Differences 2, 3).
4. **The solid is drawn flatter than it is near flat states** (Differences 5), and Play's pose and the camera follow
   continuous rules where pillows' stepped.
5. **The Surface pane keeps its six edges** (the solid's creases, in the partitions' colours) and its labels always;
   its three thin loops come with the box "Partition lines", as the Pattern pane's seals do (round 3: his "visualizing
   centers is sufficient").
6. **The cone marks are the pane's blue n-gons** (pillows'), not the panel's white dots; on 2222 drawn at 0.55 of the
   pane's size (round 3: the order-2 lenses, 16 css px long, sat over every rosette's eye).
7. **Contours and Glass draw hairlines** (one device px of line width) in both panes; their "paper" (the rim's fade,
   a zero of $F$) is the colour a zero takes in that style, not a free colour.
8. **A change of the look does not stop Play** (the look can be tuned while a Twist plays).
9. **One theme, light**, also on a dark device (the panes paint their own light grounds).
10. **On a phone the kernel panel lies under the cards**, so a kernel slider and the panes are never on the screen
    together there.
11. **A press is `flips.js` `flip`** without pillows' re-tie of the comma print (Differences 6).
12. **Another card's Twist glides at a twin exchange, and only there** (rounds 3 and 4): where the moved card's Twist
    passes 0 or +-1/2 a card whose loop ties its twin takes the twin, and its Twist changes sign (3333: -1/4 -> +1/4).
    Its thumb and number glide there in 0.22 s (an offset that decays while the number goes on moving, so the thumb
    follows its number and catches up) instead of leaping in one frame; region.js counts the exchanges, so no other
    change of a card's number glides, however fast (round 3 glided at any change over 0.05 turn a frame). A press, a key
    or the Play button on a gliding card lets the glide go on, and a drag or a key starts from the card's own number.
    A Twist that passes +-1/2 (the same Twist) is shown at the other end once it is 0.005 turn past it; a thumb whose
    Twist only touches the end keeps it (its number written a hair past the half, "+0.503"); an exchange to a twin
    next to the thumb across the ends (within 0.05 turn on the circle) is shown as such a wrap. Pillows leaps.
13. **Every slider follows the pointer's motion** (round 3): a press or a tap anywhere on a slider, thumb or rail,
    changes nothing; the value moves by the pointer's travel from the press (a native range set the value to the
    pointer: a press 12 px off the thumb moved the Twist 0.063 turn). A tap on the rail no longer jumps the thumb there.
    A mouse press gives the slider focus for its keys, without a focus ring (the ring comes with the keyboard's focus).
    An off-track card's Length slider, held at its grab-time range while dragged back onto its track, is laid afresh at
    the let-go (its thumb moves there, about 10 css px on 2229), not at a later press (round 4).
14. **The address holds the views and the pose** (round 3): exact numbers off the grid, the cone points' angles, the
    Pattern pane's view, the solid's pose: longer addresses (about 250 to 380 characters after some moves), and a reload
    gives back the same picture. Pillows still reads its own keys from them.
15. **The preset chip already shown resets the numbers to its opening** (kept as a reset, the only way back to the
    opening numbers; its title now says so). It also stops Play.

## Where the mathematics is written down

- The Tutorial tab (`src/tutorial.html`), this file, and the heads of `src/kf/data.js`, `src/kf/glsl.js`,
  `src/region.js`, `src/surface/model.js`, `src/pattern/legend.js`, `src/card-display.js` (what a card shows).
- The designs and their judges: `S/design/framefree/DESIGN.md` (the sum), `S/design/coefficients/DESIGN.md` (the
  reference, the owed turn), `S/design/style/DESIGN.md` (the colour maps, the normalised edges),
  `S/design/render/DESIGN.md` (the fold and the complete atom list), `S/design/JUDGE-visual.md` (the look);
  `S/understand/FRAMES.md` (the engine's frames).
- Each builder's record: `S/build/{core,pattern,surface,region,shell,gate,integrate}/NOTES.md`.
