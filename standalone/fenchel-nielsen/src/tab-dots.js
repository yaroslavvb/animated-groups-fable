// tab-dots.js — which features a cut's tab shows as dots (page.js, buildCards).
//
// His note of Sun 6 Dec 2026, 15:40: "one of the tabs is really large because it lists the whole centers we're
// cutting. I think the tabs should be uniform in size. Um, maybe use some other way to indicate which cut it is.
// Maybe, maybe just use colors like two dots. If I have like an orange and a purple corner, maybe have, uh, orange
// and purple dots on the tab, but the tab should be the same size. I don't need this whole specification of the
// names, the labels".
//
// A cut parts the surface's features into two sides. Its tab shows one side as dots, the smaller as a rule: for a
// cut round two features, those two. A handle's waist, which has one end of its handle on either side, shows both
// ends. A tab holds TAB_DOTS dots at most, so every tab can be as wide as every other. No two tabs show the same
// dots where that can be helped: a cut whose first choice an earlier tab already shows takes its other side, or
// both sides together (o33: the waist has the handle's two ends, so the cut round the handle shows the two cone
// points beyond it; oo: the two waists have their ends, and the cut between the handles all four). Where nothing
// else fits a tab, two tabs do show the same dots, and their numbers tell them apart.

/** The most dots a tab holds: two rows of two. */
export const TAB_DOTS = 4;

/** A list of features as one word, whatever its order. */
const keyOf = (xs) => xs.map(String).sort().join(' ');

/**
 * The features a cut's tab shows.
 *   a, b   the cut's two sides, each a list of feature keys, the smaller side first
 *   waist  the cut is a handle's waist: its two ends are what it shows first
 *   used   a Set of what the tabs before this one show; what this tab shows is added to it
 *   most   the most dots a tab holds
 * Returns a list of keys in the order they were given; [] where the cut goes round no feature.
 */
export function tabDots(a, b, { waist = false, used = null, most = TAB_DOTS } = {}) {
  const both = [...a, ...b];
  const first = waist ? both : a.length ? a : b;
  const options = [first, a, b, both].filter((xs) => xs.length > 0 && xs.length <= most);
  const pick = (used && options.find((xs) => !used.has(keyOf(xs)))) || options[0] || first.slice(0, most);
  if (used && pick.length) used.add(keyOf(pick));
  return pick;
}
