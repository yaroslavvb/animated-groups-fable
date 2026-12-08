// meter-line.js — how the parts of the meter's line at the top of the page are placed (page.js, paintLatency).
//
// His note of Sun 6 Dec 2026, 15:54: "the top line which gives the hertz and frames per second, um, I don't want it
// to jerk when it switches from sixty to one hundred and twenty hertz, so pad it properly so that they don't slide
// around. And also the quality, maybe, uh, shorten the quality indicator. Right now it says high, low, medium
// quality, and just writes it out in words. Maybe shorten, uh, shorten that part."
//
// And his note of that day, 18:29: "The top bar, which has skips, pops, and soft, uh, add padding so that it's not
// jumping around. Uh, I don't want like, uh, if the skips increases, I don't want this to affect the text after. So
// pre-allocate some space, uh, for this stuff."
//
// A part of the line is [text, kind, colour, slot]. With no slot it takes its own width. A slot that is a number is
// so many digits wide, and the text stands at its right; a slot that is a list of words is as wide as the widest of
// them, and the text stands at its left. So what stands after a slot keeps its place whatever is written in it: the
// rate and the Hertz have three digits each (60 or 120, 9.5 or 59), the counts of skips and of pops three each (a
// count grows toward the left, into the room kept for it, up to 999), and the word of the sharpness the room of the
// widest of its three. A text wider than its slot takes its own width: nothing is ever written over.

/** The level of detail in two letters: what the line says where it said "high quality", "medium quality", "low quality". */
export const QUALITY_MARKS = { high: 'HQ', medium: 'MQ', low: 'LQ' };

/** A count of one takes the room of its plural: "1 skip " is as wide as "2 skips" where every letter is as wide as every other. */
export const evenCount = (t) => (/^1 (skip|pop|ghost)$/.test(t) ? t + ' ' : t);

/** How many digits of room a count of skips, or of pops, has before it must move what stands after it. */
export const COUNT_DIGITS = 3;

/**
 * A count apart from its word, so that the number can stand in a slot of its own: "12 skips" is ['12', ' skips'],
 * and "1 skip" is ['1', ' skip '], its word as wide as the plural's. A text that does not begin with a whole number
 * and a space is itself, with no word.
 */
export function countParts(t) {
  const m = /^(\d+)( .*)$/.exec(evenCount(String(t)));
  return m ? [m[1], m[2]] : [String(t), ''];
}

/**
 * The room a part takes, how wide its own text is, and how far into its room the text begins.
 * measure(text, kind): a text's width in the font of that kind.
 */
export function partRoom(part, measure) {
  const own = measure(part[0], part[1]), slot = part[3];
  if (!slot) return { room: own, own, at: 0 };
  const wide = typeof slot === 'number' ? measure('0'.repeat(slot), part[1]) : Math.max(...slot.map((t) => measure(t, part[1])));
  const room = Math.max(own, wide);
  return { room, own, at: typeof slot === 'number' ? room - own : 0 };
}

/**
 * Where every part of a line stands: for each { left (where its room begins), x (where its text is drawn), room, own },
 * and the line's whole width. lead: what stands before the first part.
 */
export function placeLine(parts, measure, lead = 0) {
  let x = lead;
  const at = [];
  for (const p of parts) {
    const r = partRoom(p, measure);
    at.push({ left: x, x: x + r.at, room: r.room, own: r.own });
    x += r.room;
  }
  return { at, width: x };
}
