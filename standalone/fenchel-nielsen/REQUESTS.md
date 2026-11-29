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
