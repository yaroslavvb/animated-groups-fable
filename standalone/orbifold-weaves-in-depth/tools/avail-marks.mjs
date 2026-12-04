// tools/avail-marks.mjs — the marks of "What is available for which group", one rule a column, read from a row of
// data/facts/avail.json. The two tools of that section share them, so that a mark is decided in one place:
//   tools/avail-overview.mjs   draws them as the overview, one mark a cell;
//   tools/availability.mjs     gives each cell of its tables surface by surface that a column summarises (`detail`
//                              below: general position, and every column of the interlacing table) the same mark as its
//                              dot (DOT: the cell's class, which page.css draws).
// A module, not a command: it reads and writes nothing.
//
// The marks:
//   ●  yes: available at every state checked (d, s1, s2; and the sliders' grid or the census where avail.json's words
//      report them)
//   ◐  in part: at some states only, or laid but not a picture on the orbifold, or crowded (bands overlap), or (C1)
//      hues shared between types
//   ○  no: not available at any state checked
//   –  does not apply: the group lacks what the column's way needs, or nothing is in sight to apply it to
//   nc not computed
// A mark may have a count beside it only where it says what the mark cannot (here only C1: the number of types).
//
// The rules are COLUMNS below; each names the fields of avail.json it reads. A cell whose words fit no rule, or whose
// words and raw values disagree, stops the tool that asks (marksOf throws Stop, with the row and the column): no mark
// is a default. Codes and short names are the strategy tables' own (data/tables/placement.html P1 to P9,
// interlacing.html I0 to I7, colour.html C0 to C7; tools/avail-overview.mjs checks them against `means`).

export class Stop extends Error {}
// words: what a screen reader says for the mark in a cell; key: the caption's key after the mark; cls: the overview
// cell's class; long: the mark's meaning, for the section's text
export const MARKS = {
  yes: { glyph: '●', cls: 'k-y', words: 'yes', key: 'yes, at every state checked', long: 'available at every state checked' },
  part: { glyph: '◐', cls: 'k-p', words: 'in part', key: 'in part: at some, or laid but no picture on the orbifold, or crowded, or (C1) hues shared', long: 'at some states checked, or laid but no picture on the orbifold, or crowded (bands overlap), or (C1) hues shared between types' },
  no: { glyph: '○', cls: 'k-n', words: 'no', key: 'no, at none', long: 'not available at any state checked' },
  na: { glyph: '–', cls: 'k-a', words: 'does not apply', key: 'does not apply', long: 'does not apply: the group lacks what the way needs, or nothing is in sight to apply it to' },
  nc: { glyph: 'nc', cls: 'k-c', words: 'not computed', key: 'not computed', long: 'not computed' },
};
export const ORDER = ['yes', 'part', 'no', 'na', 'nc'];
/** The class of a cell of the tables surface by surface for each mark: a filled, half-filled or open dot (page.css
 * td.yes, td.part, td.no), or grey italic for "does not apply" and "not computed" (td.todo). */
export const DOT = { yes: 'yes', part: 'part', no: 'no', na: 'todo', nc: 'todo' };

// ---------------------------------------------------------------------------------------------------------------
// helpers the rules share

export const SEEDS = ['d', 's1', 's2'];
/** a four-point sphere: four point features (cone points or cusps) and nothing else */
export const fourPoint = (f) => f.points === 4 && !f.handles && !f.mirrors && !f.funnels;
/** a sphere with point features only */
export const onlyPoints = (f) => !f.handles && !f.mirrors && !f.funnels;
/** cone points of order 2 */
const twos = (f) => f.orders.filter((o) => o === '2').length;
/** the states the engine read (not an error: flat 2222 and 22f have none) */
const read = (r) => r.states.filter((s) => !s.error);
/** no two bands cross at d, s1 or s2 (the engine read every state, and none has a crossing) */
const noCrossing = (r) => read(r).length === 3 && read(r).every((s) => s.crossings === 0);
/**
 * The words of tools/availability.mjs `grouped`, one a state: "w (d, s1, s2)", "w1 at d; w2 at s1, s2", or
 * "w, one shape" (237, 23∞: the three states are one). Returns { d, s1, s2 } or null when the text is not of that form.
 */
function perState(text) {
  let m;
  if ((m = /^(.+), one shape$/.exec(text))) return { d: m[1], s1: m[1], s2: m[1], one: true };
  if ((m = /^(.+) \(d, s1, s2\)$/.exec(text))) return { d: m[1], s1: m[1], s2: m[1] };
  const out = {};
  for (const part of text.split('; ')) {
    const k = /^(.+) at ((?:d|s1|s2)(?:, (?:d|s1|s2))*)$/.exec(part);
    if (!k) return null;
    for (const s of k[2].split(', ')) out[s] = k[1];
  }
  return SEEDS.every((s) => out[s] !== undefined) ? out : null;
}
/** ● where every value is true, ○ where none is, ◐ between (values: true, false; null = not checked, left out) */
function allSomeNone(values) {
  const v = values.filter((x) => x !== null);
  if (!v.length) return 'nc';
  const yes = v.filter(Boolean).length;
  return yes === v.length ? 'yes' : yes ? 'part' : 'no';
}
const mark = (m, why, count) => ({ m, why, ...(count ? { count } : {}) });
// the binder of each of avail.json's sweep.binder0..2 (tools/availability.mjs; the interlacing table's sweep reads them
// so: on 3333 95, 82, 77 failing states, on 2345 44 each, on 2233 87 with PQ|RS, the type of its seal, the binder)
const BINDERS = ['PQ|RS', 'PR|QS', 'PS|QR'];
export const FLAT = '2222';

// ---------------------------------------------------------------------------------------------------------------
// THE RULES, one a column. `reads`: the fields of avail.json (rows[]) the rule reads. `rule`: the rule in words (it goes
// into avail-overview.json). `detail`: the cell of the tables surface by surface whose dot is this mark (none where the
// mark reads several cells, or a cell that holds a count). `cell(r, fail)`: the mark of row r; fail(why) stops the tool.

export const COLUMNS = [
  // ---- placement
  {
    key: 'P1', code: 'P1', table: 'placement', means: /window/i, name: "The page's window", group: 'placement',
    reads: ['placement.simple', 'states[0].simple'],
    rule: 'The simple classes the page\'s window holds at the default state (placement.simple): a number above 0 ●; '
      + '"0 (k loose classes)" – (no simple closed geodesic: the triangle groups, whose loose classes are P7\'s); '
      + '"0 (none in sight)" –.',
    cell(r, fail) {
      const w = r.placement.simple;
      if (/^[1-9]\d*$/.test(w)) {
        const d = r.states[0];
        if (!d.error && d.simple !== Number(w)) fail(`states[0].simple is ${d.simple}`);
        return mark('yes', `${w} simple classes in sight at d`);
      }
      if (/^0 \(\d+ loose classes?\)$/.test(w)) return mark('na', 'no simple class: the loose classes are P7\'s');
      if (w === '0 (none in sight)') return mark('na', 'nothing in sight');
      return fail('no rule for these words');
    },
  },
  {
    key: 'GP', code: 'GP', table: null, name: 'General position', group: 'placement', detail: 'placement.gp',
    reads: ['placement.gp', 'states[].generalPosition'],
    rule: 'At most two lines through a point within R = 4.3 (placement.gp, one word a state: "yes", "yes: no crossing" or '
      + '"no (k)" with k the most lines through a point): yes at d, s1 and s2 ●, at some ◐, at none ○; on 237 and 23∞ '
      + 'the one shape stands for all three; flat 2222 is checked at d only (its s1, s2 not computed); "nothing in sight" –.',
    cell(r, fail) {
      const w = r.placement.gp;
      if (w === 'nothing in sight') return mark('na', 'nothing in sight');
      let st = perState(w);
      if (!st) {
        const p = w.split(' · ');
        if (p.length === 3) st = { d: p[0], s1: p[1], s2: p[2] };
        else if (p.length === 2 && p[1] === 's1, s2 not computed') st = { d: p[0], s1: 'not computed', s2: 'not computed' };
        else return fail('no rule for these words');
      }
      const val = SEEDS.map((s) => {
        const x = st[s];
        if (x === 'yes' || x === 'yes: no crossing') return true;
        if (/^no \(\d+\)$/.test(x)) return false;
        if (x === 'not computed') return null;
        return fail(`no rule for the word "${x}" at ${s}`);
      });
      r.states.forEach((s, i) => { if (!s.error && val[i] !== null && s.generalPosition !== val[i]) fail(`states[${i}].generalPosition is ${s.generalPosition}`); });
      return mark(allSomeNone(val), SEEDS.map((s, i) => `${s} ${val[i] === null ? 'nc' : val[i] ? 'yes' : 'no'}`).join(', '));
    },
  },
  {
    key: 'P2', code: 'P2', table: 'placement', means: /each type/i, name: 'One class of each type', group: 'placement',
    reads: ['features', 'interlacing.cycle', 'census'],
    rule: 'Four-point spheres only (features: four point features and nothing else), else –. Three lines of the three '
      + 'types through one point, by the census of the classes the page shows (interlacing.cycle, census): never, the '
      + 'bands clear of each other ("clean") ●; never, but bands overlapping at some states ("crowded", census '
      + 'overlapStates.page) ◐; at every state with the three types in sight ○ (census overlapStates.page against '
      + 'threeColours); at some of them ◐. Flat 2222, which the census leaves out: three lines at each cone point through '
      + 'the cone points, the kagome weave half way between: ◐.',
    cell(r, fail) {
      const f = r.features, w = r.interlacing.cycle;
      if (!fourPoint(f)) return mark('na', 'not a four-point sphere');
      if (/^through the cone points: no, three lines at each\b.*; half way between: yes\b/.test(w)) return mark('part', 'flat: no through the cone points, yes half way between');
      const c = r.census;
      if (!c) return fail('a four-point sphere without a census row');
      if (/^clean: /.test(w)) {
        if (!(c.least.page > 0) || c.overlapStates.page !== 0) fail(`the words say clean; census least.page is ${c.least.page}, overlapStates.page ${c.overlapStates.page}`);
        return mark('yes', 'three types never through one point, the bands clear');
      }
      const crowd = /^crowded: overlaps at (\d+) of (\d+) states\b/.exec(w);
      if (crowd) {
        if (!(c.least.page > 0) || c.overlapStates.page !== Number(crowd[1])) fail('the words and the census disagree');
        return mark('part', `three types never through one point, but bands overlap at ${crowd[1]} of ${crowd[2]} states`);
      }
      const m = /^no: three lines through one point at (\d+) of (\d+) states$/.exec(w);
      if (m) {
        if (c.least.page !== 0 || c.overlapStates.page !== Number(m[1])) fail('the words and the census disagree');
        const share = (100 * Number(m[1]) / Number(m[2])).toFixed(1) + '%';
        return share === c.threeColours ? mark('no', `at every state with the three types in sight (${m[1]} of ${m[2]}, ${c.threeColours})`)
          : mark('part', `at ${m[1]} of the states with the three types in sight (${c.threeColours} of ${m[2]})`);
      }
      return fail('no rule for these words');
    },
  },
  {
    key: 'P3', code: 'P3', table: 'placement', means: /two classes/i, name: 'Two classes', group: 'placement',
    reads: ['placement.leastX'],
    rule: 'Two simple classes that cross (placement.leastX, their least crossing number, one word a state): a number at '
      + 'd, s1 and s2 ●; at some ◐; "no two cross" at every state – (nothing for the way to place); "loose: …" – (no '
      + 'simple class; the loose pair is P7\'s); flat 2222, where neighbours cross twice ●; "nothing in sight" –.',
    cell(r, fail) {
      const w = r.placement.leastX;
      if (w === 'nothing in sight') return mark('na', 'nothing in sight');
      if (w === 'no two cross') return mark('na', 'no two simple classes cross');
      if (/^loose: \d+, one shape$/.test(w)) return mark('na', 'no simple class (the loose classes are P7\'s)');
      if (/^\d+ \(neighbours cross twice\)$/.test(w)) {
        if (r.sig !== FLAT) fail('the flat words on a surface that is not flat 2222');
        return mark('yes', 'flat: neighbours cross twice');
      }
      const st = perState(w);
      if (!st) return fail('no rule for these words');
      const val = SEEDS.map((s) => (/^\d+$/.test(st[s]) ? true : st[s] === 'no two cross' ? false : fail(`no rule for "${st[s]}" at ${s}`)));
      return mark(allSomeNone(val), `two cross at ${SEEDS.filter((s, i) => val[i]).join(', ') || 'no state'}`);
    },
  },
  {
    key: 'P4', code: 'P4', table: 'placement', means: /neighbours/i, name: 'Three neighbours', group: 'placement',
    reads: ['features', 'hidden.rotations_index', 'hidden.passes', 'placement.hidden'],
    rule: 'The placement table\'s P4: three neighbours with every crossing on a hidden centre, which needs hidden half '
      + 'turns on four cone points or cusps of one order, or on a handle with one feature (features); elsewhere –. '
      + 'There, a larger group with half turns (hidden.rotations_index above 1 and placement.hidden "yes: …", else the '
      + 'tool stops) whose centres the classes were found to pass (hidden.passes) ●; hidden.passes "not examined" nc. '
      + 'Flat 2222 ◐: laid half way between, every crossing is on a hidden centre; the page\'s lines through the cone '
      + 'points meet three at a point (data/facts/flat2222.json). A ttuu sphere (two orders, each at two cone points: '
      + '2233) has a hidden half turn that pins two of the six crossings only: ○.',
    cell(r, fail) {
      const f = r.features, h = r.hidden, rot = h ? h.rotations_index : undefined;
      if (r.sig === FLAT) return mark('part', 'flat: every crossing on a hidden centre half way between; three lines at each cone point through them');
      const orders = fourPoint(f) ? f.orders : [];
      const oneOrder = orders.length === 4 && new Set(orders).size === 1;
      const ttuu = orders.length === 4 && new Set(orders).size === 2 && orders.every((o) => orders.filter((x) => x === o).length === 2);
      const handleOne = f.handles === 1 && f.points + f.mirrors + f.funnels === 1;
      const larger = () => {
        if (!h) fail('no row of hidden.json');
        if (!(rot > 1)) fail(`hidden.rotations_index is ${rot}`);
        if (!/^yes: /.test(r.placement.hidden)) fail(`placement.hidden is "${r.placement.hidden}"`);
      };
      if (ttuu) { larger(); return mark('no', 'ttuu: its hidden half turn pins two of the six crossings only'); }
      if (!oneOrder && !handleOne) return mark('na', 'not four point features of one order, nor a handle with one feature');
      larger();
      if (h.passes === 'not examined') return mark('nc', 'hidden half turns; which classes pass their centres not examined');
      return mark('yes', `hidden half turns (index ${rot}): every crossing of the three on a hidden centre`);
    },
  },
  {
    key: 'P5', code: 'P5', table: 'placement', means: /seal/i, name: 'Seals and two-ply', group: 'placement',
    reads: ['features.orders', 'features.mirrors', 'placement.seals'],
    rule: 'Seals need two cone points of order 2, or one and a mirror (features); without them –. With them, seals in '
      + 'sight at d (placement.seals "k of n", k above 0) ●; "nothing in sight" –. Seals in sight without the cone points, '
      + 'or none in sight with them, stop the tool.',
    cell(r, fail) {
      const f = r.features, w = r.placement.seals, n2 = twos(f);
      const needs = n2 >= 2 || (n2 >= 1 && f.mirrors >= 1);
      if (w === 'nothing in sight') return mark('na', 'nothing in sight');
      const m = /^(\d+) of (\d+)\b/.exec(w);
      if (!needs) {
        if (w === '0' || /^0 \(\d+ loose through cone points\)$/.test(w)) return mark('na', 'not two cone points of order 2, nor one and a mirror');
        return fail('seals in sight without two cone points of order 2, or one and a mirror');
      }
      if (m && Number(m[1]) > 0) return mark('yes', `${m[1]} of ${m[2]} classes in sight are seals`);
      return fail('no rule for these words');
    },
  },
  {
    key: 'P6', code: 'P6', table: 'placement', means: /mirror/i, name: 'Mirrors as bands', group: 'placement',
    reads: ['features.mirrors', 'features.corners', 'interlacing.characters'],
    rule: 'No mirror –. A mirror whose corners all have order 2, or lie at a cusp (∞: no point where bands meet), with the '
      + 'characters\' "the mirror a strand" (interlacing.characters) ●; a corner of order 3 or more, with the characters\' '
      + '"no: the mirror\'s sides would be strands" ○ (33∗23). Corners and characters that disagree stop the tool.',
    cell(r, fail) {
      const f = r.features, w = r.interlacing.characters;
      if (!f.mirrors) return mark('na', 'no mirror');
      const high = f.corners.flat().filter((c) => c !== '2' && c !== '∞');
      const strand = /^yes, (?:the mirror a strand|both mirrors strands|both sides of the mirror strands)\b/.test(w);
      const not = /^no: the mirror's sides would be strands\b/.test(w);
      if (!high.length && strand) return mark('yes', `corners ${f.corners.flat().join(', ') || 'none'}; the mirror a strand`);
      if (high.length && not) return mark('no', `a corner of order ${high.join(', ')}`);
      return fail(`corners ${JSON.stringify(f.corners)} and the characters' words disagree`);
    },
  },
  {
    key: 'P7', code: 'P7', table: 'placement', means: /triangle/i, name: 'Triangle groups', group: 'placement',
    reads: ['features', 'placement.simple'],
    rule: 'Triangle groups only: three point features and nothing else (features), where the page shows loose classes '
      + '(placement.simple "0 (k loose classes)") ●; elsewhere –. The two disagreeing stops the tool.',
    cell(r, fail) {
      const f = r.features, tri = f.points === 3 && onlyPoints(f), loose = /^0 \(\d+ loose classes?\)$/.test(r.placement.simple);
      if (tri && loose) return mark('yes', 'a triangle group');
      if (!tri && !loose) return mark('na', 'not a triangle group');
      return fail('the features and placement.simple disagree');
    },
  },
  // ---- interlacing
  {
    key: 'I1', code: 'I1', table: 'interlacing', means: /pile/i, name: 'Pile (the page)', group: 'interlacing', detail: 'interlacing.pile',
    reads: ['interlacing.pile'],
    rule: 'The page\'s pile (interlacing.pile): "yes: …" ● (an order has no cycle and every motion keeps it); "nothing to '
      + 'pile" –.',
    cell(r, fail) {
      const w = r.interlacing.pile;
      if (/^yes\b/.test(w)) return mark('yes', 'laid');
      if (w === 'nothing to pile') return mark('na', 'nothing in sight');
      return fail('no rule for these words');
    },
  },
  {
    key: 'I2', code: 'I2', table: 'interlacing', means: /tier/i, name: 'Tiers', group: 'interlacing', detail: 'interlacing.tiers',
    reads: ['interlacing.tiers', 'states[].tiersDescend'],
    rule: 'Tiers of two (interlacing.tiers, "laid …" then what the orbifold makes of it): "on the orbifold" or "no tier '
      + 'crosses itself" ● (laid, and a picture on the orbifold); "not on the orbifold", at every state or at some, ◐ '
      + '(laid, not a picture on the orbifold there); "nothing in sight" –; "not computed" nc.',
    cell(r, fail) {
      const w = r.interlacing.tiers;
      if (w === 'nothing in sight') return mark('na', 'nothing in sight');
      if (w === 'not computed') return mark('nc', 'not computed');
      const p = w.split(' · ');
      if (!/^laid(?: \(\d+ states\))?$/.test(p[0])) return fail('no rule for these words');
      const desc = read(r).map((s) => s.tiersDescend);
      if (p[1] === 'on the orbifold') {
        if (desc.some((x) => x !== true)) fail('states[].tiersDescend is not true at every state');
        return mark('yes', 'laid, on the orbifold');
      }
      if (p[1] === 'no tier crosses itself') return mark('yes', 'laid; no tier crosses itself');
      if (/^not on the orbifold(?: at (?:d|s1|s2)(?:, (?:d|s1|s2))*)?$/.test(p[1] || '')) {
        if (!desc.some((x) => x === false)) fail('states[].tiersDescend is false at no state');
        return mark('part', `laid, ${p[1]}`);
      }
      return fail('no rule for these words');
    },
  },
  {
    key: 'I3', code: 'I3', table: 'interlacing', means: /cycle/i, name: 'Colour cycle', group: 'interlacing', detail: 'interlacing.cycle',
    reads: ['interlacing.cycle', 'census'],
    rule: 'The census of the colour cycle on four-point spheres (interlacing.cycle, census): "clean" ●; "crowded" ◐ '
      + '(bands overlap at some states); "no: three lines through one point" ○. Flat 2222 (no census): "no" through the '
      + 'cone points, "yes" half way between ◐. Elsewhere "n/a" –: the cycle of three types is defined on four-point '
      + 'spheres alone. On 22222 and 33333 the words carry the cycle of five features (figures/five-fail.json), another '
      + 'rule, which the section\'s text reports: – here too; on six point features (234567, 222222) –.',
    cell(r, fail) {
      const w = r.interlacing.cycle, c = r.census;
      if (w === 'n/a') return mark('na', 'not a four-point sphere');
      if (w === 'n/a; six features: not computed') return mark('na', 'not a four-point sphere: six point features');
      if (/^n\/a; the five-feature cycle: (?:no triangle smaller than its bands|a triangle smaller than its bands at \d+ of \d+ states)\b/.test(w)) {
        return mark('na', 'not a four-point sphere: the cycle of five features is another rule (the section\'s text)');
      }
      if (/^through the cone points: no, .*; half way between: yes\b/.test(w)) return mark('part', 'flat: no through the cone points, yes half way between');
      if (/^clean: /.test(w)) {
        if (!c || c.overlapStates.page !== 0) fail('the census has overlaps');
        return mark('yes', 'clean');
      }
      const crowd = /^crowded: overlaps at (\d+) of (\d+) states\b/.exec(w);
      if (crowd) {
        if (!c || c.overlapStates.page !== Number(crowd[1]) || !(c.least.page > 0)) fail('the words and the census disagree');
        return mark('part', `crowded at ${crowd[1]} of ${crowd[2]} states`);
      }
      if (/^no: three lines through one point\b/.test(w)) {
        if (!c || c.least.page !== 0) fail('the census has no point where three lines meet');
        return mark('no', 'three lines through one point');
      }
      return fail('no rule for these words');
    },
  },
  {
    key: 'I4', code: 'I4', table: 'interlacing', means: /direction/i, name: 'By direction', group: 'interlacing', detail: 'interlacing.direction',
    reads: ['interlacing.direction', 'states[].crossings', 'states[].rules.direction'],
    rule: 'The rule by direction (interlacing.direction): "laid at all n states" or "laid at d, s1, s2" ●, with "turned '
      + 'over by reflections" ◐ (laid, not a picture on the orbifold); laid at one or two of d, s1, s2 ◐; "fails at n of m '
      + 'states" ◐ for n below m, ○ for n = m; "fails at <states>" ◐ where states[].rules.direction is laid at another state '
      + '(applies, nothing within; the words then say "laid at" those), else ○; "n/a: fewer than two two-sided classes" –, '
      + 'and "no crossing" – where no two bands cross at d, s1 or s2 (states[].crossings: 33∗23); "nothing in sight" –; '
      + '"not computed" nc.',
    cell(r, fail) {
      const w = r.interlacing.direction;
      if (/^n\/a\b/.test(w) || w === 'nothing in sight') return mark('na', w === 'nothing in sight' ? 'nothing in sight' : 'fewer than two two-sided classes');
      if (w === 'not computed') return mark('nc', 'not computed');
      if (noCrossing(r)) {
        if (!/^no crossing\b/.test(w)) fail('no two bands cross at d, s1 or s2, and the words do not say so');
        return mark('na', 'no two bands cross');
      }
      if (/^no crossing\b/.test(w)) fail('the words say no crossing; states[].crossings has some');
      const turned = / · turned over by reflections$/.test(w);
      if (/^laid at all \d+ states\b/.test(w)) return mark(turned ? 'part' : 'yes', turned ? 'laid at every state, turned over by reflections' : 'laid at every state');
      let m = /^laid at ((?:d|s1|s2)(?:, (?:d|s1|s2))*)(?: ·|;|$)/.exec(w);
      if (m) {
        const at = m[1].split(', ');
        if (at.length === 3) return mark(turned ? 'part' : 'yes', turned ? 'laid at d, s1, s2, turned over by reflections' : 'laid at d, s1, s2');
        return mark('part', `laid at ${m[1]} only${turned ? ', turned over by reflections' : ''}`);
      }
      m = /^fails at (\d+) of (\d+) states\b/.exec(w);
      if (m) return mark(Number(m[1]) < Number(m[2]) ? 'part' : 'no', `fails at ${m[1]} of ${m[2]} states`);
      m = /^fails at ((?:d|s1|s2)(?:, (?:d|s1|s2))*) \(\d+ triples?\)(?:; laid at ((?:d|s1|s2)(?:, (?:d|s1|s2))*))?/.exec(w);
      if (m) {
        const failing = m[1].split(', ');
        const laidAt = r.states.map((s, i) => (!s.error && s.rules.direction && s.rules.direction.applies && s.rules.direction.within === 0 ? SEEDS[i] : null)).filter(Boolean);
        if (laidAt.some((s) => failing.includes(s))) fail('states[].rules.direction is laid at a state the words say it fails');
        if ((m[2] || '') !== laidAt.join(', ')) fail(`the words say laid at "${m[2] || ''}", states[].rules.direction at "${laidAt.join(', ')}"`);
        return mark(laidAt.length ? 'part' : 'no', `fails at ${m[1]}${laidAt.length ? `, laid at ${laidAt.join(', ')}` : ''}`);
      }
      return fail('no rule for these words');
    },
  },
  {
    key: 'I5-sight', code: 'I5', sub: 'everything in sight', table: 'interlacing', means: /alternating/i, name: 'Alternating (rule R)', group: 'interlacing', detail: 'interlacing.all',
    reads: ['interlacing.all', 'states[].family.descends', 'states[].generalPosition'],
    rule: 'Everything in sight alternating (interlacing.all, one word a state: "yes" it descends, "no" it does not, '
      + '"undefined" three lines meet, "no crossing"): yes at every state with a crossing ●, but ◐ where the sweep finds '
      + 'bands overlapping ("overlaps at n of m states"); yes at some ◐; at none ○ (no or undefined). Flat 2222: '
      + '"undefined" through the cone points, "yes" half way between (at the tetrahedral shape) ◐. No crossing at any '
      + 'state, or "nothing in sight", –.',
    cell(r, fail) {
      const w = r.interlacing.all;
      if (w === 'nothing in sight') return mark('na', 'nothing in sight');
      if (/^through the cone points: undefined; half way between, at the \w+ shape\b.*: yes$/.test(w)) {
        if (r.sig !== FLAT) fail('the flat words on a surface that is not flat 2222');
        return mark('part', 'flat: undefined through the cone points, yes half way between');
      }
      const p = w.split(' · ');
      for (const q of p.slice(1)) if (!/^(?:overlaps at \d+ of \d+ states|jumps at \d+ of \d+ steps|no jump)$/.test(q)) return fail(`no rule for "${q}"`);
      const overlaps = p.slice(1).find((q) => q.startsWith('overlaps'));
      const st = perState(p[0]);
      if (!st) return fail('no rule for these words');
      for (const s of SEEDS) if (!['yes', 'no', 'undefined', 'no crossing'].includes(st[s])) fail(`no rule for "${st[s]}" at ${s}`);
      r.states.forEach((s, i) => {
        if (s.error) return;
        const x = st[SEEDS[i]];
        const raw = s.crossings === 0 ? 'no crossing' : !s.generalPosition ? 'undefined' : s.family.descends === true ? 'yes' : s.family.descends === false ? 'no' : '?';
        if (raw !== x) fail(`states[${i}] says ${raw}, the words ${x}`);
      });
      const val = SEEDS.map((s) => (st[s] === 'no crossing' ? null : st[s] === 'yes'));
      if (val.every((x) => x === null)) return mark('na', 'no two bands cross');
      const m0 = allSomeNone(val);
      if (m0 === 'yes' && overlaps) return mark('part', `yes at every state; ${overlaps}`);
      return mark(m0, SEEDS.map((s) => `${s} ${st[s]}`).join(', '));
    },
  },
  {
    key: 'I5-orbifold', code: 'I5', sub: 'some weave on the orbifold', table: 'interlacing', means: /alternating/i, name: 'Alternating (rule R)', group: 'interlacing', detail: 'interlacing.characters',
    reads: ['interlacing.characters', 'characters.trivial_alt'],
    rule: 'Whether some alternating weave lies on the orbifold, by the sidedness characters (interlacing.characters, '
      + 'characters.trivial_alt): "yes" (A) ●; "only with …" (B2, B4, O) ◐; "no" (N) ○; "not computed" nc.',
    cell(r, fail) {
      const w = r.interlacing.characters, alt = r.characters && r.characters.trivial_alt;
      const want = (a) => { if (alt !== undefined && alt !== a) fail(`characters.trivial_alt is ${alt}`); };
      if (/^yes\b/.test(w)) { want('A'); return mark('yes', 'some alternating weave lies on the orbifold'); }
      if (/^only with /.test(w)) { if (!['B2', 'B4', 'O'].includes(alt)) fail(`characters.trivial_alt is ${alt}`); return mark('part', w.split(';')[0]); }
      if (/^no\b/.test(w)) { want('N'); return mark('no', 'no alternating weave lies on the orbifold'); }
      if (w === 'not computed') return mark('nc', 'not computed');
      return fail('no rule for these words');
    },
  },
  {
    key: 'I6', code: 'I6', table: 'interlacing', means: /binder/i, name: 'Cloth and binder', group: 'interlacing',
    reads: ['features', 'sweep.binder0', 'sweep.binder1', 'sweep.binder2'],
    rule: 'Four-point spheres with at most two cone points of order 2 (features), else –; with two, the binder must be '
      + 'the type of their seal. Over the sliders\' grid (sweep.binder0 with PQ|RS the binder, binder1 PR|QS, binder2 '
      + 'PS|QR: the states where the rule fails, of those where it applies): a binder allowed that fails at no state ●; '
      + 'every one allowed failing at some states ◐; at every state ○; not swept nc.',
    cell(r, fail) {
      const f = r.features;
      if (!fourPoint(f)) return mark('na', 'not a four-point sphere');
      const at2 = f.orders.map((o, i) => (o === '2' ? i : -1)).filter((i) => i >= 0);
      if (at2.length > 2) return mark('na', `${at2.length} cone points of order 2: more than one type is a seal, and a seal's type must be the binder`);
      // with two, the one binder allowed: the type with both cone points of order 2 on one side (P's partner names it)
      let allowed = [0, 1, 2];
      if (at2.length === 2) allowed = [(at2.includes(0) ? at2.find((i) => i !== 0) : [1, 2, 3].find((i) => !at2.includes(i))) - 1];
      const sw = r.sweep || {};
      const got = allowed.map((k) => sw[`binder${k}`]);
      if (got.every((x) => !x)) return mark('nc', 'not swept over the sliders');
      if (got.some((x) => !x || !(x.applies > 0))) return fail('a binder allowed is not swept, or applies at no state');
      const best = Math.min(...got.map((x) => x.failing));
      const i = got.findIndex((x) => x.failing === best);
      const why = `fewest failing: ${best} of ${got[i].applies} states, with ${BINDERS[allowed[i]]} the binder${allowed.length === 1 ? ' (the type of the seal)' : ''}`;
      return mark(best === 0 ? 'yes' : best === got[i].applies ? 'no' : 'part', why);
    },
  },
  {
    key: 'I7', code: 'I7', table: 'interlacing', means: /woven pair/i, name: 'Woven pair', group: 'interlacing', detail: 'interlacing.two',
    reads: ['interlacing.two', 'states[].shortestPair.descends', 'states[].rules.wovenPair'],
    rule: 'The two shortest classes that cross, alternating (interlacing.two): "yes" ● (it descends; on 333∗ "yes, not by '
      + 'descent": the shadow is not connected, and the weave lies on the orbifold all the same); "no" ◐: laid '
      + '(states[].rules.wovenPair: nothing within), but the shortest two cross once and it does not descend, so it is '
      + 'no picture on the orbifold; "at <states>" ◐; "no two cross" or "nothing in sight" –. Flat 2222: "yes" half way '
      + 'between (at the square shape), not computed through the cone points ◐.',
    cell(r, fail) {
      const w = r.interlacing.two;
      if (w === 'no two cross' || w === 'nothing in sight') return mark('na', w);
      if (/^half way between, at the \w+ shape\b.*: yes\b.*; through the cone points: not computed$/.test(w)) {
        if (r.sig !== FLAT) fail('the flat words on a surface that is not flat 2222');
        return mark('part', 'flat: yes half way between, not computed through the cone points');
      }
      const sp = read(r).map((s) => s.shortestPair).filter(Boolean).map((q) => q.descends);
      if (/^yes, not by descent: /.test(w)) return mark('yes', 'on the orbifold, not by descent (the shadow is not connected)');
      if (/^yes: /.test(w)) { if (sp.some((x) => x !== true)) fail('states[].shortestPair.descends is not true at every state'); return mark('yes', 'descends'); }
      if (/^no: /.test(w)) {
        if (sp.some((x) => x !== false)) fail('states[].shortestPair.descends is not false at every state');
        const laid = read(r).filter((s) => s.rules && s.rules.wovenPair && s.rules.wovenPair.applies);
        if (!laid.length || laid.some((s) => s.rules.wovenPair.within !== 0)) fail('states[].rules.wovenPair is not laid at every state where it applies');
        return mark('part', 'laid; the shortest two cross once and it does not descend: no picture on the orbifold');
      }
      if (/^at (?:d|s1|s2)(?:, (?:d|s1|s2))*: /.test(w)) return mark('part', w.split(':')[0]);
      return fail('no rule for these words');
    },
  },
  // ---- colour
  {
    key: 'C1', code: 'C1', table: 'colour', means: /parts/i, name: "What the band parts (the page's rule)", group: 'colour', detail: 'interlacing.types',
    reads: ['interlacing.types', 'features', 'states[].throughHandles'],
    rule: 'Types against the page\'s 8 hues, on spheres with four point features or more and nothing else '
      + '(interlacing.types "n possible; …"): every type its own hue ●; "h hues shared" ◐, with the number of types n '
      + 'beside it (10 or 25: more than 8). Bands through handles are C1\'s too, typed by the waists they cross (2^g − 1 '
      + 'sets for g handles: 1, or 3 on oo, within the 8 hues): with a band through a handle in sight at d, s1 and s2 '
      + '(states[].throughHandles) and the words\' "through the handle: k sets of waists" ●. Where the words give no number '
      + 'possible and no band runs through a handle (the triangle groups; mirrors and funnels without a handle) the page '
      + 'colours other kinds of band (C3, C7): –; "none in sight" –.',
    cell(r, fail) {
      const w = r.interlacing.types, f = r.features, typed = onlyPoints(f) && f.points >= 4;
      const m = /^(\d+) possible(, over 8)?; (\d+) in sight, (\d+) colours?(?:; (\d+) hues? shared)?$/.exec(w);
      if (m) {
        if (!typed) fail('types counted on a surface that is not a sphere with point features only');
        const types = Number(m[1]), over = Boolean(m[2]), shared = m[5] ? Number(m[5]) : 0;
        if (over !== types > 8) fail('"over 8" and the number of types disagree');
        if (shared) return mark('part', `${types} types; ${shared} hues shared at d`, String(types));
        if (types > 8) return fail('more than 8 types and no hue shared');
        return mark('yes', `${types} types, each its own hue`);
      }
      if (/^(?:\d+ possible; )?none in sight$/.test(w)) return mark('na', 'nothing in sight');
      const k = /^\d+ in sight, \d+ colours?(?:; \d+ hues? shared)?(?:; through the handles?: (\d+) sets? of waists)?$/.exec(w);
      if (k) {
        if (typed) fail('a sphere with four point features or more and no number of types');
        const rs = read(r), sets = 2 ** f.handles - 1;
        if (f.handles > 0 && rs.length === 3 && rs.every((s) => s.throughHandles > 0)) {
          if (Number(k[1]) !== sets) fail(`the words give ${k[1]} sets of waists, ${f.handles} handles give ${sets}`);
          return mark('yes', `bands through handles, typed by the waists they cross: ${sets} set${sets > 1 ? 's' : ''}, within the 8 hues`);
        }
        if (f.handles > 0) fail('a handle, and no band through it in sight at some state');
        if (k[1]) fail('sets of waists on a surface without a handle');
        return mark('na', 'no band the page types by what it parts: other kinds of band');
      }
      return fail('no rule for these words');
    },
  },
];

/**
 * The marks of a row of avail.json, one a column: { [key]: { m, why, count? } }. Throws Stop (the row, the column, why
 * and the words read) where a rule has no mark for the row.
 */
export function marksOf(r) {
  const marks = {};
  for (const c of COLUMNS) {
    const fail = (why) => { throw new Stop(`row ${r.sig} (${r.text}), column ${c.key}: ${why}. Its words: ${JSON.stringify(c.reads.filter((x) => /^(placement|interlacing)\./.test(x)).map((x) => x.split('.').reduce((o, k) => (o ? o[k] : undefined), r)))}`); };
    const v = c.cell(r, fail);
    if (!v || !MARKS[v.m]) fail('no mark');
    marks[c.key] = v;
  }
  return marks;
}
