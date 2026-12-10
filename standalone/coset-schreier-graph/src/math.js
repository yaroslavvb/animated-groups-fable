// math.js — Group theory, coset permutation algebra, Schreier edge reduction,
// subgroup inclusion lattice, and colorsym-catalog URL/notation helpers.
// Convention (matching vbulatov2011/colorsym-catalog): left-to-right composition (a*b)(p) = b(a(p)).

export const PALETTE = [
  { name: 'Vermilion', hex: '#d9482b', soft: '#fbe4df', fg: '#ffffff' },
  { name: 'Azure',     hex: '#2563eb', soft: '#e0ebff', fg: '#ffffff' },
  { name: 'Emerald',   hex: '#15805d', soft: '#d8f3e8', fg: '#ffffff' },
  { name: 'Amber',     hex: '#d9820b', soft: '#fef0d6', fg: '#1e1b16' },
  { name: 'Violet',    hex: '#7c3aed', soft: '#ede4ff', fg: '#ffffff' },
  { name: 'Teal',      hex: '#0891b2', soft: '#d8f3f9', fg: '#ffffff' },
];

export const GEN_PALETTE = [
  { stroke: '#c83e2b', dash: '' },
  { stroke: '#1d5bd6', dash: '' },
  { stroke: '#157f58', dash: '' },
  { stroke: '#b36b00', dash: '5 3' },
  { stroke: '#6d35cc', dash: '2 3' },
  { stroke: '#0b7b8f', dash: '7 3 2 3' },
];

/** Display symbol for orbifold notation ('x' -> '×', '*' -> '∗'). */
export function dispSym(s) {
  return String(s || '').replace(/x/g, '×').replace(/\*/g, '∗');
}

/** Parse catalog cosets string ('ab ba ba') into { genChar: [perm...] }. */
export function parseCosets(cosetsStr, gens) {
  const words = cosetsStr.trim().split(/\s+/);
  const map = {};
  for (let i = 0; i < gens.length; i++) {
    const w = words[i] || '';
    const perm = new Array(w.length);
    for (let j = 0; j < w.length; j++) perm[j] = w.charCodeAt(j) - 97;
    map[gens[i]] = perm;
  }
  return map;
}

/** Apply a word left-to-right to a starting bead index. */
export function applyWord(word, startBead, genPerms) {
  let c = startBead;
  for (let i = 0; i < word.length; i++) {
    const p = genPerms[word[i]];
    if (p) c = p[c];
  }
  return c;
}

/** Format a permutation on 0..n-1 in cycle notation ('e' for identity). */
export function cyclesOf(perm) {
  const n = perm.length;
  const seen = new Array(n).fill(false);
  const parts = [];
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const cyc = [];
    let j = i;
    while (!seen[j]) {
      seen[j] = true;
      cyc.push(j);
      j = perm[j];
    }
    if (cyc.length > 1) parts.push('(' + cyc.join(' ') + ')');
  }
  return parts.length ? parts.join('') : 'e';
}

export function permOrder(perm) {
  const n = perm.length;
  const seen = new Array(n).fill(false);
  let ord = 1;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    let len = 0;
    let j = i;
    while (!seen[j]) {
      seen[j] = true;
      j = perm[j];
      len++;
    }
    ord = (ord * len) / gcd(ord, len);
  }
  return ord;
}

/** Close permutation group P = <perms> <= S_n (n <= 6, |P| <= 720). */
export function closePermGroup(perms, n) {
  const id = Array.from({ length: n }, (_, i) => i);
  const key = (p) => p.join(',');
  const seen = new Map([[key(id), id]]);
  const queue = [id];
  while (queue.length) {
    const cur = queue.pop();
    for (let g = 0; g < perms.length; g++) {
      const p = perms[g];
      const nxt = new Array(n);
      for (let i = 0; i < n; i++) nxt[i] = p[cur[i]];
      const k = key(nxt);
      if (!seen.has(k)) {
        seen.set(k, nxt);
        queue.push(nxt);
      }
    }
  }
  return Array.from(seen.values());
}

/** Exact centralizer C_{S_n}(P) orbit partition matching colorsym-catalog entry_names.py. */
export function placementClasses(cosetsStr, n) {
  const perms = cosetsStr.trim().split(/\s+/).map((w) => {
    const p = new Array(w.length);
    for (let i = 0; i < w.length; i++) p[i] = w.charCodeAt(i) - 97;
    return p;
  });
  const central = [];
  for (let target = 0; target < n; target++) {
    const s = new Array(n).fill(-1);
    s[0] = target;
    const q = [0];
    let ok = true;
    while (q.length && ok) {
      const i = q.pop();
      const si = s[i];
      for (let g = 0; g < perms.length; g++) {
        const p = perms[g];
        const gi = p[i];
        const gs = p[si];
        if (s[gi] === -1) {
          s[gi] = gs;
          q.push(gi);
        } else if (s[gi] !== gs) {
          ok = false;
          break;
        }
      }
    }
    if (ok && s.every((v) => v !== -1) && new Set(s).size === n) {
      central.push(s);
    }
  }
  const seen = new Array(n).fill(false);
  const classes = [];
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const orb = Array.from(new Set(central.map((s) => s[i]))).sort((a, b) => a - b);
    for (const j of orb) seen[j] = true;
    classes.push(orb);
  }
  return classes.sort((a, b) => a[0] - b[0]);
}

/** Find nontrivial block systems (imprimitive partitions) of P acting on 0..n-1. */
function findBlocks(group, n) {
  if (n < 4) return null;
  for (let seed = 1; seed < n; seed++) {
    // Smallest block containing 0 and seed
    const parent = Array.from({ length: n }, (_, i) => i);
    const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    const union = (a, b) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    };
    union(0, seed);
    let changed = true;
    while (changed) {
      changed = false;
      const groups = new Map();
      for (let i = 0; i < n; i++) {
        const r = find(i);
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r).push(i);
      }
      for (const blk of groups.values()) {
        if (blk.length < 2) continue;
        for (let gi = 0; gi < group.length; gi++) {
          const p = group[gi];
          const base = find(p[blk[0]]);
          for (let k = 1; k < blk.length; k++) {
            const img = find(p[blk[k]]);
            if (img !== base) {
              union(p[blk[0]], p[blk[k]]);
              changed = true;
            }
          }
        }
      }
    }
    const parts = new Map();
    for (let i = 0; i < n; i++) {
      const r = find(i);
      if (!parts.has(r)) parts.set(r, []);
      parts.get(r).push(i);
    }
    if (parts.size > 1 && parts.size < n) {
      return Array.from(parts.values()).sort((a, b) => a[0] - b[0]);
    }
  }
  return null;
}

/** Classify color-permutation group P <= S_n for 2 <= n <= 6. */
export function classifyColorGroup(genPerms, n) {
  const perms = Object.values(genPerms);
  const P = closePermGroup(perms, n);
  const order = P.length;
  let abelian = true;
  outer: for (let i = 0; i < P.length; i++) {
    for (let j = i + 1; j < P.length; j++) {
      const a = P[i];
      const b = P[j];
      for (let k = 0; k < n; k++) {
        if (b[a[k]] !== a[b[k]]) {
          abelian = false;
          break outer;
        }
      }
    }
  }
  let maxOrd = 1;
  let cycleGen = null;
  for (const p of P) {
    const o = permOrder(p);
    if (o > maxOrd) maxOrd = o;
    if (o === n && !cycleGen) cycleGen = p;
  }
  const normal = order === n;
  const cyclic = normal && maxOrd === n;
  const blocks = findBlocks(P, n);

  let bucket;
  if (cyclic) bucket = 'cyclic';
  else if (normal && abelian) bucket = 'abelian';
  else if (normal) bucket = 'normal-nonabelian';
  else bucket = 'non-normal';

  let label;
  if (cyclic) label = `C${n}`;
  else if (n === 4 && abelian && normal) label = 'V₄';
  else if (n === 6 && normal) label = 'D₃ (reg)';
  else if (n === 3) label = 'S₃';
  else if (n === 4) label = { 8: 'D₄', 12: 'A₄', 24: 'S₄' }[order] || `|P|=${order}`;
  else if (n === 5) label = { 10: 'D₅', 20: 'F₂₀', 60: 'A₅', 120: 'S₅' }[order] || `|P|=${order}`;
  else if (n === 6) {
    if (order === 12) label = maxOrd === 6 ? 'D₆' : 'A₄';
    else if (order === 18) label = 'G₁₈';
    else if (order === 24) label = 'S₄';
    else if (order === 36) label = 'G₃₆';
    else if (order === 48) label = 'C₂≀S₃';
    else if (order === 60) label = 'A₅';
    else if (order === 72) label = 'S₃≀C₂';
    else if (order === 120) label = 'S₅';
    else if (order === 360) label = 'A₆';
    else if (order === 720) label = 'S₆';
    else label = `|P|=${order}`;
  } else {
    label = `|P|=${order}`;
  }

  return {
    order,
    abelian,
    cyclic,
    normal,
    imprimitive: Boolean(blocks),
    blocks,
    bucket,
    label,
    cycleGen,
  };
}

/**
 * Analyze group generators & relators to collapse duplicates (x*Y) and inverse pairs (x*y),
 * and mark involutions (x^2) as undirected edges for clean Schreier diagrams.
 */
export function analyzeGenerators(gens, relatorsStr, genPerms) {
  const rels = (relatorsStr || '').split(',').map((s) => s.trim()).filter(Boolean);
  const aliasOf = {};
  const invPair = {};
  const orders = {};

  for (const r of rels) {
    let m;
    if ((m = /^([a-z])\*([A-Z])$/.exec(r))) {
      const a = m[1];
      const b = m[2].toLowerCase();
      if (a !== b) {
        const keep = gens.indexOf(a) <= gens.indexOf(b) ? a : b;
        const drop = keep === a ? b : a;
        aliasOf[drop] = keep;
      }
    } else if ((m = /^([a-z])\*([a-z])$/.exec(r))) {
      const a = m[1];
      const b = m[2];
      if (a === b) {
        orders[a] = 2;
      } else {
        const keep = gens.indexOf(a) <= gens.indexOf(b) ? a : b;
        const other = keep === a ? b : a;
        invPair[other] = keep;
      }
    } else if ((m = /^([a-z])\^(\d+)$/.exec(r))) {
      orders[m[1]] = Number(m[2]);
    }
  }

  // Propagate aliases
  const resolve = (g) => {
    let cur = g;
    const seen = new Set();
    while (aliasOf[cur] && !seen.has(cur)) {
      seen.add(cur);
      cur = aliasOf[cur];
    }
    return cur;
  };

  const active = [];
  const invOf = {};
  for (const g of gens) {
    if (aliasOf[g]) continue;
    if (invPair[g] && resolve(invPair[g]) !== g) {
      invOf[resolve(invPair[g])] = g;
      continue;
    }
    active.push(g);
  }

  return active.map((g, idx) => {
    const perm = genPerms ? genPerms[g] : null;
    const order = orders[g] || null;
    const directed = order !== 2;
    const style = GEN_PALETTE[idx % GEN_PALETTE.length];
    return {
      gen: g,
      invGen: invOf[g] || null,
      order,
      directed,
      perm,
      cycles: perm ? cyclesOf(perm) : '',
      stroke: style.stroke,
      dash: style.dash,
    };
  });
}

/** Exact G-equivariant surjection check: H_sub <= conjugate of H_sup inside G. */
export function isSubgroupContained(subCosets, supCosets) {
  const p1 = subCosets.trim().split(/\s+/).map((w) => Array.from(w, (c) => c.charCodeAt(0) - 97));
  const p2 = supCosets.trim().split(/\s+/).map((w) => Array.from(w, (c) => c.charCodeAt(0) - 97));
  const n1 = p1[0].length;
  const n2 = p2[0].length;
  if (n1 <= n2 || n1 % n2 !== 0) return false;
  for (let target0 = 0; target0 < n2; target0++) {
    const phi = new Array(n1).fill(-1);
    phi[0] = target0;
    const q = [0];
    let ok = true;
    while (q.length && ok) {
      const x = q.pop();
      const px = phi[x];
      for (let gi = 0; gi < p1.length; gi++) {
        const nx = p1[gi][x];
        const ny = p2[gi][px];
        if (phi[nx] === -1) {
          phi[nx] = ny;
          q.push(nx);
        } else if (phi[nx] !== ny) {
          ok = false;
          break;
        }
      }
    }
    if (ok) return true;
  }
  return false;
}

/** Build Hasse diagram (transitive reduction of subgroup inclusion) for subs of a group G. */
export function buildLattice(subs) {
  const m = subs.length;
  // reach[i][j] = true iff sub[i] <= conjugate of sub[j] (so sub[j] is supergroup of sub[i])
  const reach = Array.from({ length: m }, () => new Array(m).fill(false));
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < m; j++) {
      if (i !== j && subs[i].n > subs[j].n && subs[i].n % subs[j].n === 0) {
        reach[i][j] = isSubgroupContained(subs[i].cosets, subs[j].cosets);
      }
    }
  }
  // Transitive reduction: edge sub[j] -> sub[i] (parent -> child) iff reach[i][j] and no intermediate k
  const parentsOf = Array.from({ length: m }, () => []);
  const childrenOf = Array.from({ length: m }, () => []);
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < m; j++) {
      if (!reach[i][j]) continue;
      let direct = true;
      for (let k = 0; k < m; k++) {
        if (k !== i && k !== j && reach[i][k] && reach[k][j]) {
          direct = false;
          break;
        }
      }
      if (direct) {
        parentsOf[i].push(j);
        childrenOf[j].push(i);
      }
    }
  }
  // Top edges from G/G[1] to all maximal subgroups (those with no proper supergroup in subs)
  const topChildren = [];
  for (let i = 0; i < m; i++) {
    if (parentsOf[i].length === 0) topChildren.push(i);
  }
  return { parentsOf, childrenOf, topChildren };
}

/** Build URL to Vladimir Bulatov's rendered catalog page for G/H[n]#k. */
export function catalogEntryUrl(group, subName) {
  const safe = (s) => s.replace(/\u221e/g, 'oo').replace(/\*/g, 's');
  const [gsym, rest] = subName.split('/');
  const hsym = rest.split('[')[0];
  const n = Number(rest.split('[')[1].split(']')[0]);
  const k = rest.includes('#') ? '-' + rest.split('#')[1] : '';
  const slug = safe(`${gsym}-${hsym}-${n}${k}`);
  return `https://colorsym-catalog.mathornament.workers.dev/${group.fam}/${safe(gsym)}/${n}/${slug}/`;
}
