// meter-line.js — Fixed-slot layout and two-letter quality marks for the top FPS/sync telemetry bar.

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
