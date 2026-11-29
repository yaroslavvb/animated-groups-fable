# Asks for this page that arrived while it was being built

- **Sun 29 Nov 2026, via the spacesheep board** (his words): *"actually maybe voronoi chainmail is an overkill, also
  give an option (checkbox) to use a much simpler rendering (ie, commas) that is fast"*.
  To build in the Pattern pane (not built yet when this arrived; only the engine in `src/` existed):
  - a checkbox that switches the print between the Voronoi chainmail and a plain, fast one: one comma per copy of each
    cone point (or per tile), drawn rigid, no Voronoi cells and no tiers;
  - given "maybe overkill", make the simple print the default and the chainmail the option (my reading; he did not
    say which should be the default);
  - keep the choice in the address (`#...&print=commas|chain`), and let clicking a feature in the disc work in both.

  **Built** the same day (session `b28002b1`): `src/commas.js`, the `chainmail` tick in the Pattern pane's head, the
  plain print as the default, `&print=chain` and the commas' angles `&a=` in the address; a tap chooses in both.
  One comma per copy of a cone point would break the cone point's own symmetry, so each copy carries as many commas
  as its order (a pinwheel). The README has the rest.

## Sun 29 Nov 2026, in the session (after the page was live)

Where he said it: session `b28002b1`, https://spacesheep.dev/sessions/claude-code/b28002b1-724b-561c-88f5-e85518377d71

*"There are a bit of excessive rotations there when I select the cut. Can you find a way to rotate the corners less?"*

Read as: the cone points ("corners") of the 3D figure swing round more than they need to when Cut is pressed.

**Built** the same day (session `b28002b1`), all in `src/figure.js`: the ends of a piece are points of its ball, no
longer re-spread on a ring; a Cut pinches where they stand (two side by side: no cone point turns; two opposite: they
lean about 22 degrees and the rest about 16 away); nothing is spread out again after the split or after a Join; no
piece is turned to show the twist a cut is born with (the beads on the rims show it instead; the Twist slider still
turns the far piece, a full turn for 1). Measured on 188 random cuts: the cone point that travels most went from 146
degrees a cut to 22, and 102 cuts move nothing. One thing added that he did not ask for: when the piece that comes off
would land in front of the other and hide a cone point, it swings up to 40 degrees aside (`aside`). The README has the
rest under "Choices of mine he has not judged".

