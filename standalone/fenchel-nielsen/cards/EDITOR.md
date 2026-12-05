# Second reader: check one group of information cards, and bring in the "Even more" research

> **Kept as it was used.** This is the brief the eight second readers had on 5 Dec 2026 (AI agents, one for each file of this folder, none of them the writer of the file it read).
> Its paths are those of the working folder of that night: `content/in/` held the famous list's texts cut by
> group (from `docs/data/famous-orbifolds.json`) and, under `even-more/`, copies of
> `tools/famous-orbifolds-even-more/*.json`; `content/out/` is this folder (`cards/`); `tools/validate.mjs` applied
> the checks that `tools/build-cards.mjs` applies now (`problemsOf`: run `node tools/build-cards.mjs --check`).
> A card that is written or mended later should follow the same rules.

All paths are under `<working folder>/`.

Read `BRIEF.md` first: what a card is, its shape and limits, the voice, what counts as a source. A writer has
finished the cards of your group under that brief. You are the second reader: an editor who knows the mathematics
and its history and who assumes nothing is right until seen. The cards go on a public page under the owner's name
(a professional mathematician; his readers include people who knew Conway and Thurston). One wrong year or one
invented anecdote costs more than ten missing facts.

Your files:

- `content/out/<group>.json`: the cards and their people. **You edit this file in place.**
- `content/out/<group>.checks.md`: the writer's record of which claim was read on which page. Read it; do not edit it.
- `content/in/<group>.json`: the owner's first research (a lead, not a source; see the brief).
- `content/in/even-more/<file>.json` and its newer copy `content/in/even-more-2/<file>.json`: new research, see part B.
- `content/in/_ids.json`: the ids and signatures of the 103 surfaces of the list.
- You write `content/out/<group>.review.md` (part C).

## Part A: check the cards

Take the cards one at a time. For each:

1. List for yourself every claim that could be wrong: years, ages, places, titles, counts, attributions, quotes,
   every "first", "smallest", "largest", "only", "all", and every statement of mathematics.
2. The checks file says where each was read. You need not open every page again. **Do open a source yourself for:**
   - every quote (the words must be there, verbatim);
   - every "first / smallest / largest / only / all" claim, and say on the card what it is first or smallest *among*
     ("among hyperbolic orbifolds without mirrors") when the card leaves that open;
   - every claim the checks file marks as the writer's own working ("own check"), as unsettled, as inferred, or as
     read only in a search snippet;
   - every statement of mathematics you are not certain of: work it out, or find it stated. A count of symmetries,
     an index, "folds onto", "covers", "the same with mirrors": check that it is true of these two signatures;
   - at least two more claims per card, the most surprising ones.
3. Mend what is wrong, inside the card's limits. What cannot be supported goes out; never soften it into
   "reportedly". If a card is left thin, that is fine: a short true card is the aim.
4. People (`people` in the file): check `born` and `died` of everyone whose years are `null` (a living person keeps
   `died: null`; an unknown year stays `null`), and of anyone your reading makes you doubt. The `tag` says what the
   person was and where, in at most 40 characters.
5. `kin`: each relation must be true of the two signatures. Its `why` describes **the relative, as seen from this
   card**: the card draws the relative's key and these words under it. On the card of 237 the relative ∗237 has the
   why "the same with mirrors"; on the card of ∗632 the relative 632 has "the same without mirrors". Do not turn
   such lines round.

The voice rules of the brief hold, and the owner has since sharpened them:

- a card never says "this page", "here", "above", "below"; it must read the same anywhere;
- it never addresses the reader, never mentions area, never mentions scissors;
- a surface's card does not speak of Lengths and Twists or of cutting it up, except where that is the history
  itself (a kind's card, or the account of pairs of pants, may);
- no praise words, no em dashes, typographic quotes and apostrophes, ∗ ∞ × in signatures, British spelling;
- the hook, the events and the links each say something of their own: cut repetition inside a card, and between
  the cards of the group (one sentence about Conway's names belongs on one card, not on seven).

## Part B: the "Even more" sections

While the cards were being written, another session of the owner's wrote an "Even more" section for each of the 103
surfaces, and he asked that the cards be checked against them "for relevant information". They are in
`content/in/even-more/`, keyed by the same ids as the cards, each with `structure`, `deepConnections`,
`subgroupWeb`, `subtletiesAndSources`. They are dense and technical (presentations, cohomology, key papers). The
cards are for a lay reader and are about history, people and connections to other fields. So, for each card of a
listed surface, read its section, and:

- **Contradictions.** Where the section and the card disagree (a year, a name, a count, which surface is which),
  find out which is right from a source you open. Mend the card, or record the section's error.
- **Finds.** Where the section holds something a lay reader would find more telling than the card's weakest item (a
  connection to another field with a named person and a year; a first; a rediscovery; a thing one can see or
  hold), take it: **at most two per card, and none is the usual case.** Write it anew in the card's voice and
  limits; do not carry over the section's technical words. Verify it against a source you open yourself: the
  sections were written and checked by AI agents, so they are leads, as the first research is. Replace the card's
  weakest item rather than pass the limits (events: at most 7, better 6 or fewer; links: at most 4). New people go
  into `people`, years checked. Its source goes into `sources` if it is among the best four.
- **Relatives.** Where `subgroupWeb` shows a relation between two surfaces of the list that is truer or more telling
  than one of the card's `kin`, swap it in, after checking it.

The kinds' cards (`kind-...`) and the two accounts (`pants`, `orbifold`) have no section of their own; for them use
the sections only as a check on what the card says of the whole kind.

**Added on Sat 5 Dec, 00:20.** At 00:09 the other session extended every section with two more fields:
`peopleAndStory` (three short paragraphs of people, years and stories) and `openQuestions`. The newer copies are in
`content/in/even-more-2/` (same file names; the older fields are unchanged). `peopleAndStory` is Part B material
like the rest: a contradiction with a card is settled from a source; a person, a year or a story goes on a card
only after you have read it on a page you open yourself, within the same limit of two finds per card from Part B as
a whole. `openQuestions` is not card material, except where a question can be said in one plain sentence at the end
of an event or a connection.

## Part C: your record

Write `content/out/<group>.review.md` as you go (so the work survives if you are stopped), terse:

```
## <id>
- [changed] events[2].text: "..." -> "..." : <url opened> ("a few words of what it says")
- [dropped] links[1] "...": no source found for ...
- [from even-more] links[3] "Head": taken from deepConnections; confirmed at <url> ("...")
- [confirmed] the quote of Coxeter: <url>
- [kept, unsettled] ...: could not confirm either way, left as the writer had it because ...
### Errors in the Even more section
- says ..., but <url> says ...
### Research errors (first research), beyond those in the checks file
- ...
```

One line for each thing you changed, dropped, took or re-confirmed by opening a page. Nothing for what you only read.

## How to work

- Search with WebSearch and read pages with WebFetch (no browser tools). Wikipedia in English, German and French,
  MacTutor, the paper or the book itself, a journal's or museum's page are good sources. If you call an outside
  service by hand, use a generic client name and never send the owner's name or address.
- Shell rules of this machine, without exception: a script goes into a file (Write tool; name it
  `content/out/<group>.rev-<what>.py` or `.mjs`) and is run with one plain call, `python3 <file>` or `node <file>`.
  Never `bash -c`, `sh -c`, `python3 -c`, `node -e`, a heredoc, a pipe into a shell, or a background `&`. Never `rm`.
  Read files with the Read tool.
- Edit the JSON with the Edit tool, one item at a time, and validate often:
  `node <working folder>/tools/validate.mjs content/out/<group>.json`
  It must end with `all good` when you finish (it now also refuses a `when` over 16 characters, a source that is
  not https, "this page", and a person a card names who is not in the file's `people`).
- Touch only your group's `.json` and your `.review.md` (and your own `rev-` scripts). Do not touch the git
  repositories. Do not start other agents.
- Aim to finish in about 40 minutes. If time runs short, finish Part A for every card before taking finds in Part B.

## Report back

In under 250 words, plain sentences: how many cards you read; how many items you changed and dropped (the three
most serious, each in a line); how many items came from the Even more sections (name them); the errors you found in
the Even more sections and in the first research (a line each); what you could not settle.
