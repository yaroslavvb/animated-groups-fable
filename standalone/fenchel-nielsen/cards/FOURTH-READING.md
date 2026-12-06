# The fourth reading

After the third reading (`THIRD-READING.md`), all 129 information cards across the nine `cards/*.json` files were fact-checked again by a swarm (5–6 Dec 2026): all 336 source URLs were checked live, shared dates and counts were checked across cards, every `kin` Euler-characteristic ratio and superlative was verified, `who` attributions were checked against lifespans, and a small number of prominent omissions were added.

## Families, wording and clarifications

- `triangles` / `2-star-32`, `3-star-4`, `4-star-3` / `family`: `kind-triangle` → `kind-mirror`. *Why:* all three carry mirrors (`2∗32`, `3∗4`, `4∗3`), so their signature family is `kind-mirror` rather than `kind-triangle` (`build-cards.mjs` previously had to override `moved`).
- `rosettes` / `rosette-3` / `links[1].head`: “Three commas on a drum” → “Three swirls on a drum”. *Why:* avoids the page-rendering word “commas” per `ROSETTES.md` while accurately describing the *mitsudomoe* motif.
- `wallpapers` / `kind-wallpaper` / `links[1].text` (“The Alhambra count”): “on the walls of the Alhambra” → “appear in the Alhambra”; “printed photographs” → “argued from photographs”; “colour and interlacing” → “colour, interlacing and fragments”. *Why:* matches Grünbaum (*Notices AMS*, 2006) on what the 1987 dispute turns on.
- `wallpapers` / `wp-4star2` / `links[1].text`: “the tiling by equal five-sided tiles” → “the symmetric tiling by five-sided tiles”. *Why:* only bilaterally symmetric Cairo pentagonal tilings have `4∗2` symmetry.
- `wallpapers` / `wp-22x` / `links[2].text`: “R. Pérez-Gómez” → “Rafael Pérez-Gómez”. *Why:* gives his full first name as printed on the 1987 paper.
- `cusped` / `25i` / `links[0].text`: named “William Veech” explicitly in the text to match `who: ["veech"]`.
- `surfaces` / `222222` / `kin[2].why` (`238`): “its octahedral shape folds onto it” → “what its octahedral shape folds onto”. *Why:* clarifies direction (`222222` → `238`) without ambiguity.

## Attribution and dates (`who` / `y`)

People mentioned only as precursors, later discoverers, or subjects of another scholar’s event were removed from `who` where the item’s year fell before their birth (or `< 12` years old) or long after their death (retaining `fenchel` and `nielsen` on the 2003 posthumous publication of their manuscript):

- `rosettes`: `kind-rosette.events[3]` (`1938`, removed `leonardo`); `rosette-star-6.links[0]` (`1929`, removed `kekule`).
- `friezes-bad`: `frieze-ix.links[2]` (omitted `y: 1974`, kept `1974` in text so `who: ["bach"]` stays valid); `frieze-star-ii.events[0]` (`1972`, removed `jacobi`); `frieze-22i.events[0]` (`900`, removed `washburn`, `crowe`); `frieze-2stari.events[0]` (`-500000`, removed `dubois`, `joordens`); `frieze-2stari.events[1]` (`1986`, removed `oneale`).
- `triangles`: `2-3-30.events[0]` (`1897`, removed `takeuchi`; added `y: 1977, who: ["takeuchi"]` to `2-3-30.links[0]`).
- `cusped`: `iii.links[0]` (`1857`, removed `gauss`); `kind-cusp.events[5]` (`1936`, removed `ramanujan`).
- `general`: `orbifold.links[2]` (`2001`, removed `fedorov`, `schoenflies`); `pants.events[1]` (`1897`, removed `ahlfors`); `pants.links[1]` (`2019`, removed `mirzakhani`); `kind-closed.events[1]` (`1882`, removed `koebe`); `kind-closed.events[5]` (`1975`, removed `nielsen`); `kind-closed.links[0]` (`1983`, removed `mordell`); `kind-cone.events[0]` (`1630`, removed `leibniz`); `kind-mirror.events[3]` (`1967`, removed `fricke`, `klein`); `kind-crosscap.events[5]` (`1921`, removed `mobius`).
- `surfaces`: `oo.events[2]` (`1939`, removed `landau`, who died 1938; removed unused `landau` from `surfaces.json`); `oo.links[0]` (omitted `y: 1898` with `1898` and `1980s` in text for `hadamard`, `gutzwiller`); `oooo.events[1]` (`1786`, removed `jerrard`, and removed unused `jerrard` from `surfaces.json`); `star-22222.links[0]` (omitted `y: 1614` with `1614` in text for `napier`, `gauss`); `xxx.events[1]` (`1906`, removed `kepler`).
- `wallpapers`: added `who: ["kusama"]` on `wp-star-2222.links[0]` (`1965`) and `who: ["woods"]` on `wp-333.links[2]` (`1936`).

## Prominent additions

- `wallpapers` / `wp-star-cross` / `links[3]`: added `music` link (`2006`, `tymoczko`) “Two-note chords on a Möbius band” (Dmitri Tymoczko’s *Science* paper mapping unordered two-note chords up to octaves onto this Möbius band), plus Wikipedia’s *Orbifold* in `sources`.
- `surfaces` / `xxx` / `links[0]`: added `topology` link “Why handles vanish beside a crosscap” (explaining why adding a handle or a Klein bottle on a one-sided surface adds two crosscaps).
- `cusped` / `26i` / `sources[2]`: added Fisher and Schmidt (2012, `arXiv:1208.0131`) documenting Leutbecher (1967) and Takeuchi (1977) on the arithmetic Hecke groups.

## Sources

- `spherical` / `222` / `sources[2]`: replaced HTTP-503 `americanscientist.org` URL for Brian Hayes (2005) with the verified Wayback capture (`https://web.archive.org/web/20240214192756/https://www.americanscientist.org/article/group-theory-in-the-bedroom`).
- `cusped` / `3ii` / `sources[1]`: replaced timing-out `ramanujan.sirinudi.org/Volumes/published/ram06.html` with Borwein, Borwein and Bailey (1989, `https://www.davidhbailey.com/dhbpapers/jmb-pbb-dhb.pdf`).

## People

Added authority-verified birth years (`null` → year, `died: null`) and new entries, matching identically across all files:

- `brill`: `born: 1933` (GND `11956016X`, `funnels.json`)
- `chow`: `born: 1962` (Wikidata `Q113576016`, `friezes-bad.json`)
- `dyatlov`: `born: 1987` (LCNAF `n2019009668` / GND `1197922385`, `funnels.json`)
- `gamburd`: `born: 1971` (LCNAF `no99069537`, `funnels.json`)
- `hilden`: `born: 1937` (LCNAF `n90682125` / GND `1123525900`, `funnels.json` and `surfaces.json`)
- `king`: `born: 1938` (GND `114678839` / Wikidata `Q15429531`, `surfaces.json`)
- `kusama`: Yayoi Kusama, `1929`, `null`, “artist, Tokyo and New York” (added to `wallpapers.json`)
- `maciejko`: `born: 1982` (GND `1170174256` / Wikidata `Q61067727`, `surfaces.json` and `triangles.json`)
- `mcshane`: `born: 1966` (LCNAF `no2019144611` / Wikidata `Q102268902`, `cusped.json` and `funnels.json`)
- `tymoczko`: Dmitri Tymoczko, `1969`, `null`, “composer and music theorist, Princeton” (added to `wallpapers.json`, matching `general.json`)
- `woods`: H. J. Woods, `1903`–`1984`, “textile scientist, Leeds” (added to `wallpapers.json`, matching `friezes-bad.json`)
