# Why Fenchel–Nielsen

A mini tutorial that says why the [Fenchel–Nielsen page](../fenchel-nielsen/README.md) is right to cut a surface into
pairs of pants and give every cut a Length and a Twist: those numbers are a coordinate chart on the shapes of the
surface. It is worked on the twice-punched donut, on the page `o33`.

- **Spacesheep:** https://spacesheep.dev/@yaroslavvb/why-fenchel-nielsen (space
  `5db303f3-c9f6-466c-9403-17993ff34204`, anyone with the link, unlisted: his default for a page he asks for)
- **GitHub Pages:** https://yaroslavvb.github.io/animated-groups-fable/why-fenchel-nielsen/ (linked in
  `docs/index.html`, Developer)

## The ask (Tue 1 Dec 2026, 13:07 PST, session `751ba8f6`)

> I want to make a mini tutorial justifying the use of Fenchel-Nielsen diecompsition (done in nekko account in
> https://claude.ai/code/session_01Cb8CBfZmSpxFVP1uWjJRw7) Is it something I can use to give a coordinate chart for a
> twice-punched donut? Give me a mini tutorial juhstifying https://spacesheep.dev/@yaroslavvb/fenchel-nielsen
> visualization

The session he names is the one that builds the page (`b28002b1`, see `../fenchel-nielsen/REQUESTS.md`). Twenty
minutes earlier he had asked it for *"a simplified page and an animation video suitable for twitter illustrating how
to use this"*, so the tutorial may be read by people who come from there: it defines its words and names no one.

**The answer the page gives:** yes. A twice-punched donut has \(g = 1\), \(n = 2\): two pairs of pants, two cuts,
four numbers, and by the Fenchel–Nielsen theorem those four numbers are a global chart on its Teichmüller space
(\(\mathbb{R}^4\)). "Coordinate chart" is read as a chart on the space of shapes. The other reading, a chart on the
donut itself, gets one line under "Where the chart ends" (the four polygons are coordinate patches).

## What is on the page, and what holds each claim

| on the page | what holds it |
|---|---|
| 2 pairs of pants, 2 cuts, 4 numbers | the page's own line on `o33`: "A handle, 2 cone points: 4 features, each handle open at its waist. It takes 1 cut." (`tools/facts.json`, `countLine`) |
| the picture of the page | `img/page-o33.webp`, taken by `tools/shots.mjs` from the built page after one Cut |
| a pair of pants is fixed by its ends; the hexagon formula | `../fenchel-nielsen/src/pants.js` builds every pair of pants this way; `build.mjs` holds the formula at 2.00, 2.00, 3.60 to the engine's `seamLength` (2.06) |
| the two pieces, unrolled | `tools/figures.mjs`: the engine's own hexagon and quadrilateral of that state, each with its mirror image |
| what Twist and Length do (six small discs) | `tools/figures.mjs`: the state with one number changed, standing on the cut, drawn from the engine's tiles |
| one shape, cut three ways | `tools/same-pattern.mjs`: under the three ways the copies of P and Q agree to 0.00006 and the waist's lines to 0.00008 (the addresses hold five decimals), and the four polygons have area 8π/3 each time |
| the table of Lengths and Twists | read off the page's cards after each Cut (`tools/facts.json`); `tools/check.mjs` holds the page's table to it |
| "the pattern stays where it is" at a Cut | measured as the page's own check does (pixels whose colour differs by more than 24 of 765): 0 for the cut round P and Q, 0.9 % and 1.0 % for the other two, all along the collars' edges (the collars are worked out afresh; nothing moves) |
| a full turn of a Twist returns the pattern | every Twist slider, under each of the three ways, taken from −0.5 to +0.5 with the view held: the pattern pane is the same picture byte for byte, and a different one part of the way |
| the count for any signature | checked on the page: `3333` 1 cut; `o33` waist + 1 cut; `oo` two waists + 1 cut; `333*` a mirror's Length + 1 cut; `33*23` a crown's card and nothing to cut; `o**` waist, two mirrors, 1 cut. The formula is Thurston's Corollary 13.3.7 (read in the notes' scan, p. 318: it is the corollary, not Theorem 13.3.6) |

## The numbers (read off the page, 1 Dec 2026, main at `b4611d2a`)

| second cut | Length 1 | Twist 1 | Length 2 | Twist 2 |
|---|---|---|---|---|
| P Q \| o⁻ o⁺ | 2.00 | 0.000 | 3.60 | 0.000 |
| P o⁻ \| Q o⁺ | 2.00 | 0.026 | 5.26 | −0.228 |
| Q o⁻ \| P o⁺ | 2.00 | 0.000 | 3.33 | 0.000 |

## Build, check, ship

```sh
npm run build        # tools/figures.mjs (fig/*.svg, not committed) then build.mjs -> ../../docs/why-fenchel-nielsen/
npm test             # tools/same-pattern.mjs: the three drawn states are one pattern
npm run check        # tools/check.mjs: 34 checks in headless Chrome, a desktop and a phone
node tools/check.mjs --links                 # 4 more: each link to a state opens o33 with the table's numbers, and the link to Pairs of pants opens on o33
node tools/check.mjs --url <live address>    # the same checks on GitHub Pages or inside the Spacesheep viewer
npm run facts        # tools/shots.mjs: only when the Fenchel–Nielsen page changed; retakes the picture and the facts
```

- `src/index.html` is the text, with `\( \)` formulas, `<!--FIG:name-->` where a drawing goes and `{{...}}` where a
  measured number goes. `build.mjs` fills them in, typesets the formulas with MathJax into static SVG (the repo's
  `../classification-of-surfaces/tools/mathjax_render.mjs`; needs `~/.cache/mathjax-full-3.2.2`) and stops if a
  number was not measured or a state drawn is not the state the page showed. The built page runs no script.
- The names inside a drawing (P3, o⁻, cut 2) are lifted out of the SVG by the build and set over it as text of the
  page: inside the SVG they shrank with it, to 7 px on a phone.
- **Ship:** commit and push `main` (Pages serves `docs/`). Spacesheep: copy `docs/why-fenchel-nielsen/` to a scratch
  folder and `spacesheep deploy . --space 5db303f3-c9f6-466c-9403-17993ff34204 -m "…"` there (the CLI leaves a
  `.spacesheep.json` in the folder it deploys from: keep it out of the repo).
- **When the Fenchel–Nielsen page changes its look or its numbers:** `npm run facts`, copy any changed address into
  `tools/states.mjs`, `npm run build`, `npm run check`, ship.

## Links to a state

A link from the tutorial to a state of the page (`…#k=o33&p=…`) goes to the page's copy on GitHub Pages, not to
Spacesheep. Inside the Spacesheep viewer the fragment of a link is lost on most openings: measured on
`@yaroslavvb/fenchel-nielsen` on 1 Dec 2026 with `../pqrs-pillows/dev/centre/probe-warm-any.mjs`, 11 of 12 openings
lost it (the viewer hands the fragment to the frame once, while the frame's first address is still being committed).
The plain link to the page, with no state, goes to Spacesheep. The foot of the tutorial also links
[Pairs of pants](https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-simple.html), the page in three
steps that he asked the page's own session for the same afternoon, opened on `o33`.

**A link to a state names the chainmail** (`&print=chain`) since Sat 5 Dec 2026. The tutorial's pictures show the
page in the chainmail, and when they were taken an address with no print in it meant the chainmail. Since his
note of that day, 17:25 (the page's README, "The print stays"), such an address opens in the print the page
opens in, the Jets. `build.mjs` adds the print to the three ways' links, and `tools/check.mjs` holds the links to
it and, with `--links`, the page they open to the chainmail. The five links of the served page were changed as
the build now writes them, without a whole build: the drawings are made with the page's engine as it was on
1 Dec, and `npm run build` would draw them anew with the engine as it is.

## Choices of mine he has not judged

- "Coordinate chart" read as a chart on the space of shapes (Teichmüller space); the chart on the surface itself
  gets one line.
- The example is `o33`: the page has cone points of orders 2 to 9 and no cusp, and the count is the same.
- The drawings show the tiling by pairs of pants (polygons, seams, cuts as thin bands), which the page itself never
  draws: its chainmail hides the cuts on purpose. Fills: the two pairs of pants in blue-grey and sand, the four tiles
  nearest the middle strong; cuts in the Cut button's teal; the waist's two sides in the colours of o⁻ and o⁺.
- Light only. No link to The twist of o (its space is private).
- The length: about 1,600 words with tables and captions. The six notes under "Where the chart ends" and the count
  for every signature are the parts to cut first if he wants it shorter.
- The name of the page and its 👖.

## Not built

- Nothing moves: the six small discs stand in for the sliders. A live copy of the page inside the tutorial was left
  out (it would go stale as the page changes, and three WebGL panes are heavy on a phone).
- No dark theme; no print check beyond what the platform does.
- The proof of the theorem: the page gives the three facts and the sources.
