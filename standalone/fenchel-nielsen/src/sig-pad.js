// sig-pad.js — the page's own keypad for a signature, on a touch screen: its keys, and what each does to the text.
//
// His note, Sun 6 Dec 2026, 16:48: "Couple of times, I clicked something, and it selected the text in the Orbifold
// editor and allowed me to do copy and cut. That's actually kinda distracting. ... maybe instead of a keyboard, it
// pops up a user interface which is a reduced keyboard. So on the computer, I can just enter using keys, but mobile,
// it pops up a selector where I can type with a new Orbifold keyboard using just the Orbifold-relevant symbols.
// Numbers, O, F, dot, and star."
//
// On a touch screen the field brings no system keyboard and selects nothing; this pad opens instead. The text stands
// "armed" as the pad opens: the first sign typed takes its whole place, as it did when the field selected it, and
// Delete clears it. A tap inside the field puts a caret there, and the signs go in at the caret.
//
// Pure: the page draws the keys and hands each press in.

/** The field's own limit (its maxlength). */
export const PAD_MAX = 32;

const sign = (id, say, show = id) => ({ id, kind: 'sign', put: id, show, say });

/** The keys, row by row. id: the key; kind: 'sign' types `put`, 'back' deletes, 'kbd' hands the field to the
 *  system's keyboard, 'done' puts the pad away; show: what is printed on it; say: its name for a reader. The first
 *  two rows are the signs he names (numbers, o, f, dot, star) and the two of their kind that he does not (a
 *  crosscap, a cusp); the third is what an order of ten or more and a half-funnel need. */
export const PAD_ROWS = [
  ['2', '3', '4', '5', '6', '7', '8', '9'].map((d) => sign(d, d)),
  [
    sign('o', 'o: a handle'), sign('f', 'f: a funnel'), sign('∗', 'star: a mirror'), sign('•', 'dot: a rosette, the plane about one point'),
    sign('×', 'x: a crosscap'), sign('∞', 'infinity: a cusp'),
    { id: 'back', kind: 'back', put: '', show: '⌫', say: 'Delete' },
  ],
  [
    sign('(', 'open parenthesis: an order of ten or more is written (12)'), sign('0', '0'), sign('1', '1'), sign(')', 'close parenthesis'),
    sign('|', 'bar: a half-funnel'),
    { id: 'kbd', kind: 'kbd', put: '', show: '', say: 'The keyboard, for anything else' },
    { id: 'done', kind: 'done', put: '', show: '', say: 'Done' },
  ],
];

const KEYS = new Map(PAD_ROWS.flat().map((k) => [k.id, k]));
export const padKey = (id) => KEYS.get(id) || null;

/**
 * What a press does to the text.
 *   state   { text, armed, start, end }: the field's text; whether it stands armed; the caret, or the ends of a
 *           selection (left out: the end of the text)
 *   id      the key
 * Returns { text, caret, armed, did }: did is false where the press changes nothing (a key that types nothing, a
 * sign that would pass the limit, Delete at the start of the text).
 */
export function padPress(state, id, max = PAD_MAX) {
  const text = String(state.text ?? ''), len = text.length, armed = !!state.armed;
  const at = (v, d) => (Number.isInteger(v) ? Math.min(len, Math.max(0, v)) : d);
  let a = armed ? 0 : at(state.start, len), b = armed ? len : at(state.end, a);
  if (b < a) [a, b] = [b, a];
  const same = { text, caret: armed ? len : b, armed, did: false };
  const key = KEYS.get(id);
  if (!key) return same;
  if (key.kind === 'back') {
    if (a === b) {
      if (a === 0) return same;
      // (one character back: two units where a pair of them makes one, as in a sign pasted from elsewhere)
      const lo = text.charCodeAt(a - 1), hi = a > 1 ? text.charCodeAt(a - 2) : 0;
      a -= lo >= 0xdc00 && lo <= 0xdfff && hi >= 0xd800 && hi <= 0xdbff ? 2 : 1;
    }
    return { text: text.slice(0, a) + text.slice(b), caret: a, armed: false, did: true };
  }
  if (key.kind !== 'sign') return same;
  const next = text.slice(0, a) + key.put + text.slice(b);
  if (next.length > max) return same;
  return { text: next, caret: a + key.put.length, armed: false, did: true };
}
