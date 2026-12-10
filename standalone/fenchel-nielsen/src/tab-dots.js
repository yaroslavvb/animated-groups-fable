// tab-dots.js — Selects up to TAB_DOTS unique feature-color dots for each cut tab.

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
