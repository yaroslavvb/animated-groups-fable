// perm.js — shuffles of n things.
//
// A shuffle is an array s with s[item] = the place where that item now sits (items and places are numbered from 0;
// the page shows them from 1). compose(p, q) does q first and then p, so a loop walked after another loop, or a turn
// made after another turn, is compose(second, first).

export const identity = (n) => Array.from({ length: n }, (_, i) => i);
export const compose = (p, q) => q.map((x) => p[x]);
export const inverse = (p) => { const r = new Array(p.length); p.forEach((x, i) => { r[x] = i; }); return r; };
export const equal = (p, q) => p.length === q.length && p.every((x, i) => x === q[i]);
export const isIdentity = (p) => p.every((x, i) => x === i);

// the cycles longer than one, each from its least item, in the order of their least items
export function cycles(p) {
  const seen = new Array(p.length).fill(false), out = [];
  for (let i = 0; i < p.length; i++) {
    if (seen[i]) continue;
    const c = [];
    for (let j = i; !seen[j]; j = p[j]) { seen[j] = true; c.push(j); }
    if (c.length > 1) out.push(c);
  }
  return out;
}
export const cycleType = (p) => cycles(p).map((c) => c.length).sort((a, b) => b - a);
// +1 for an even shuffle (an even number of swaps), -1 for an odd one
export const sign = (p) => cycles(p).reduce((s, c) => (c.length % 2 ? s : -s), 1);

// where a shuffle stands among all the shuffles of n things, read as the row of items by place, in dictionary order
export function rank(p) {
  const row = inverse(p), n = row.length;
  let r = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (row[j] < row[i]) smaller++;
    r = r * (n - i) + smaller;
  }
  return r;
}
export const factorial = (n) => (n <= 1 ? 1 : n * factorial(n - 1));

export function fromCycles(n, list) {
  const p = identity(n);
  for (const c of list) c.forEach((x, i) => { p[x] = c[(i + 1) % c.length]; });
  return p;
}

// "(1 2 3)(4 5)", counted from 1; the shuffle that moves nothing is "( )"
export const cycleText = (p) => { const cs = cycles(p); return cs.length ? cs.map((c) => '(' + c.map((x) => x + 1).join(' ') + ')').join('') : '( )'; };
// "1 → 2 → 3 → 1 and 4 ↔ 5"
export function arrows(p) {
  const cs = cycles(p);
  if (!cs.length) return '';
  return cs.map((c) => (c.length === 2 ? `${c[0] + 1} ↔ ${c[1] + 1}` : c.concat(c[0]).map((x) => x + 1).join(' → '))).join(' and ');
}
// what kind of shuffle it is, in plain words
export function kindOf(p) {
  const t = cycleType(p).join(',');
  return {
    '': 'nothing has moved', '2': 'one swap', '3': 'a turn of three', '2,2': 'two swaps', '4': 'a turn of four',
    '5': 'a turn of five', '3,2': 'a swap and a turn of three',
  }[t] || `cycles of ${t}`;
}
// every shuffle of n things, in dictionary order of the row of items by place (rank(p) is its place in this list)
export function all(n) {
  const out = [];
  const go = (row, left) => {
    if (!left.length) { out.push(inverse(row)); return; }
    left.forEach((x, i) => go(row.concat(x), left.slice(0, i).concat(left.slice(i + 1))));
  };
  go([], identity(n));
  return out;
}
