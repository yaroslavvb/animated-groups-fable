# Brief: the cards of the rosettes

> **Kept as it was used.** This is the brief the writer of `rosettes.json` had on Sat 5 Dec 2026 (an AI agent), the
> day the page learned the rosettes (the owner's ask: "add the rosette groups ... support. Maybe it could just use
> the dot "." notation and also add the section in the catalog"). `BRIEF.md` is the brief of all the cards; this one
> adds what is the rosettes' own. A card that is written or mended later should follow both.

Read `BRIEF.md` first, all of it: what a card is, its shape and limits, the voice, what counts as a source, how the
checks file is kept. Then `EDITOR.md`, part A, to see what a second reader will look for. Then, as exemplars of
finished cards and of a checks file, `friezes-bad.json` (the card `kind-frieze` and the seven friezes: the rosettes'
nearest relatives) and `friezes-bad.checks.md`.

Where `BRIEF.md` speaks of `content/in/…` and `content/out/…`: there is no research file for the rosettes (the
leads are below), the ids of the list are in `../src/famous-data.js` (one line an entry: `id`, `sig`, `ascii`), and
your output is two files of this folder: `rosettes.json` and `rosettes.checks.md`. People who already have an id
are in the `people` of the other `*.json` files of this folder: use the same id, name and years (the build refuses
two files that disagree about a person).

## What a rosette is

A rosette is a pattern about one point: its symmetries keep that point where it is, and nothing repeats. The
symmetries are turns about the point, with mirrors through it or with none, and there are no others (a finite group
of motions of the plane is one of these). John Conway writes them with a dot for the kept point:

| the list writes | typed | what it is | symmetries |
|---|---|---|---|
| `•` | `.` | the whole plane, no symmetry | 1 |
| `2•` `3•` `4•` `5•` `6•` | `2.` … | turns by 1/n of a turn about one point, no mirror | n |
| `∗•` | `*.` | one mirror line | 2 |
| `∗2•` `∗3•` `∗4•` `∗5•` `∗6•` | `*2.` … | n mirrors through one point, and the n turns | 2n |

As a surface, `n•` is a cone that runs out for ever (the plane rolled up about a cone point of order n), `∗n•` a
wedge between two mirrors that meet at a corner of order n, `∗•` a half-plane, `•` the plane. Every one is rigid.
On the page the pattern is drawn in the plane, about its point.

Mathematics you may state (it is checked):

- Two mirrors that meet at 180°/n show `∗n•`: a kaleidoscope of two mirrors (90° gives `∗2•`, 60° `∗3•`, 45°
  `∗4•`, 36° `∗5•`, 30° `∗6•`).
- A turn of a wallpaper is by a half, a third, a quarter or a sixth of a turn, never a fifth (the
  crystallographic restriction). A rosette may turn by any whole fraction. So `5•` and `∗5•` are the first
  rosettes that no wallpaper holds.
- Relatives (`kin`) that are true:
  - `n•` and `∗n•` are "the same without mirrors" / "the same with mirrors" (ids `rosette-n`, `rosette-star-n`;
    `rosette-1` is `•`, `rosette-star-1` is `∗•`).
  - About a point where a wallpaper turns by 1/n of a turn, its symmetries that keep the point are the rosette
    `n•`; where n mirrors of a wallpaper cross, `∗n•`. So `6•` with `632` (`wp-632`), `∗6•` with `∗632`
    (`wp-star-632`), `4•` with `442`, `∗4•` with `∗442`, `3•` with `333`, `∗3•` with `∗333`, `2•` with `2222`,
    `∗2•` with `∗2222`, `∗•` with `∗∗` (`wp-star-star`: about a point of a mirror line), `•` with `○` (`wp-o`).
  - On a sphere, the same holds about a pole: `∗5•` is what `∗225` (`star-225`, a pentagonal prism) or `∗532`
    (`star-532`, about a corner of the icosahedron) does about one point; `5•` likewise with `532`; `∗4•` with
    `∗432`, `4•` with `432`, `∗3•` with `∗332`, `3•` with `332`, `∗2•` with `∗222`, `2•` with `222`. `∗•` is the
    one mirror of `∗` (`star-hemi`) and `•` the no symmetry of `1` (`trivial-1`), in the plane instead of on a
    sphere.
  Check each id in `../src/famous-data.js` before you use it. Do not claim a relation that is not on this list
  unless you can prove it.

## The cards wanted: 13

`kind-rosette` (`"family": null`; the story of the whole kind, 4 to 7 events, `kin`: 3 to 5 of the twelve), and the
twelve of the list, each with `"family": "kind-rosette"`:

`rosette-1` (`•`), `rosette-2` (`2•`), `rosette-3` (`3•`), `rosette-4` (`4•`), `rosette-5` (`5•`), `rosette-6`
(`6•`), `rosette-star-1` (`∗•`), `rosette-star-2` (`∗2•`), `rosette-star-3` (`∗3•`), `rosette-star-4` (`∗4•`),
`rosette-star-5` (`∗5•`), `rosette-star-6` (`∗6•`).

Most of the twelve have no history of their own as mathematics: `BRIEF.md` says what to do then (0 to 2 events; the
hook says plainly what it is the plainest example of; the links carry the card: where a child, a builder, a
chemist, a player of games meets this symmetry). The history goes on the kind's card, once.

## Leads (to be checked, each one, on a page you open: none of this is a source)

The kind:

- Leonardo da Vinci drew plans of churches with chapels round a central core (Paris Manuscript B, about
  1487–1490) and looked for the ways to add chapels without spoiling the symmetry. Hermann Weyl, in *Symmetry*
  (Princeton University Press, 1952; his Vanuxem lectures at Princeton, February 1951, given as he retired from the
  Institute for Advanced Study), says Leonardo's result is in effect the list of the finite groups of turns and
  mirrors in the plane. Find Weyl's own words (a quote of at most 15 words needs the page).
- The name "Leonardo's theorem" for that list: George E. Martin, *Transformation Geometry: An Introduction to
  Symmetry* (Springer, 1982).
- David Brewster invents the kaleidoscope (1816; patent 1817); two mirrors at an angle that divides 180° show a
  rosette with mirrors. (The card `kind-mirror` in `general.json` already has Brewster: do not repeat its sentence;
  say what is the rosettes' own.)
- Rose windows of Gothic cathedrals (Chartres, Notre-Dame de Paris, about 1220–1260): the word rosette.
- Conway's dot: *The Symmetries of Things* (Conway, Burgiel, Goodman-Strauss, 2008) writes the rosettes `∗N•` and
  `N•`. The Wikipedia page "List of planar symmetry groups" gives the same.
- Dan Shechtman, 8 April 1982: a diffraction pattern with a tenfold ring of spots, which no crystal was thought
  able to give (quasicrystals; Nobel Prize in Chemistry 2011). A diffraction pattern is a rosette.
- Hubcaps and logos as the classroom's examples of rosettes.

The twelve (one or two good ones a card are enough):

- `•`: most things have no symmetry; the letters F, G, J, R; a hand (and chirality: a left hand is no right hand).
- `∗•`: bilateral symmetry; most animals (the Bilateria); the human face; Weyl's book begins with it; Rorschach's
  inkblots (1921), each made by folding a sheet once; the letters A, M, T, U, V, W, Y.
- `2•`: the letters N, S, Z; playing cards with two heads (court cards that read the same turned round, 19th
  century); the Union Flag (the red saltire is set off its centre line, so the flag has a half turn and no mirror);
  the grid of an American crossword (the black squares look the same turned upside down); the yin and yang figure
  with its colours aside.
- `3•`: the triskelion: the three legs of the Isle of Man, the trinacria of Sicily; a wind turbine of three blades;
  the recycling sign (check how symmetric it really is before you say so).
- `4•`: a toy pinwheel; the Basque lauburu, a cross of four comma-shaped heads.
- `5•`: Weyl's periwinkle (*Vinca*), whose five petals are skewed one way, set beside a flower with mirrors.
- `6•`: perhaps nothing of its own: say so plainly.
- `∗2•`: a rectangle; the letters H, I, O, X; a football pitch or a tennis court (each side the other's mirror, and
  a half turn changes ends); many flags.
- `∗3•`: the equilateral triangle; the Mercedes star (1909); the radiation trefoil (1946, Berkeley) and the
  biohazard sign (1966, Dow Chemical); a kaleidoscope of mirrors at 60°.
- `∗4•`: the square; the Greek cross; the Red Cross emblem (1863/64, the Swiss flag's colours reversed).
- `∗5•`: starfish and the other echinoderms; an apple cut across its core; five-petalled flowers (the wild rose);
  the Pentagon (finished 1943).
- `∗6•`: the snowflake: Kepler's *Strena seu de nive sexangula* (1611), Wilson Bentley's photographs (the first in
  1885, Jericho, Vermont), Ukichiro Nakaya's artificial snow crystals (1936); the benzene ring (Kekulé 1865;
  Kathleen Lonsdale showed by X-rays in 1929 that it is flat and regular); the head of a bolt.

## The rosettes' own rules, besides those of `BRIEF.md`

- No names of groups on a card: not "C₅", not "D₅", not "cyclic", not "dihedral". Say "five turns", "five mirrors
  through one point", "ten symmetries".
- A rosette is flat and has no size: never "area" (the owner's rule for all cards), and no "Euler characteristic".
- Do not say what this page draws or how (no "Jets", no "commas", no "this page").
- Many of these examples are true of an idealised figure only. Say it so that it is true: "a starfish is built on
  a plan of five mirrors", not "every starfish has ten symmetries". If a real thing breaks the symmetry in a way
  that matters (the Union Flag, the recycling sign), say exactly what it has.
- The same example must not stand on two cards (the kaleidoscope's history once, on the kind; a card may name
  its own angle).

## How to work, and what not to touch

- Write `rosettes.json` and `rosettes.checks.md` after each card, so the files are always valid and current.
- Validate with one plain call (it writes nothing):
  `node /Users/yaroslavvb/.ctmp/claude-501/-Users-yaroslavvb-git-animated-groups-fable/cca6d512-2c66-5f58-82ed-918c40e3b6f9/scratchpad/ro/cards-check.mjs`
  and mend what it lists. It applies the limits of `BRIEF.md` and refuses the words the cards do not use.
- Touch nothing else: no other file of the repository, no `git` command, no build (`npm run build`,
  `tools/build-cards.mjs`), no other agents.
