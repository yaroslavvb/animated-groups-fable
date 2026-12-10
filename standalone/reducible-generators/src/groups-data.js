// groups-data.js — Frozen catalog of the 20 reducible orbifold groups across 4 reduction mechanisms.
// Left-to-right composition invariant: (x * y)(p) = y(x(p)), so matrix product is mul(M_y, M_x).

export const MECHANISMS = [
  {
    id: 'rot-mirror',
    title: 'Rotation / Rotoreflection + Opposite Mirror',
    badge: '3 → 2',
    summary: 'Replace two intersecting mirrors of a reflection triangle with their vertex rotation (or rotoreflection / cusp shift) plus the opposite mirror.',
  },
  {
    id: 'mirror-glide',
    title: 'Mirror + Glide Reflection',
    badge: '3 → 2',
    summary: 'Generate a reflection group or mixed mirror-cone orbifold from a single mirror and one glide reflection crossing the fundamental room.',
  },
  {
    id: 'trans-glide',
    title: 'Translation + Glide / Two Translations',
    badge: '3 → 2',
    summary: 'Generate a 3-generator orbifold from two infinite-order hyperbolic motions—either a shift and glide (23∗) or two shifts when the cone order q is odd.',
  },
  {
    id: 'quad-3gen',
    title: 'Reflection Quadrilaterals',
    badge: '4 → 3',
    summary: 'Collapse a pair of opposite ultraparallel mirrors in a Lambert or Saccheri quadrilateral into their perpendicular translation, leaving 3 generators.',
  },
];

const ORIG_COLORS = ['#d9482b', '#2563eb', '#15805d', '#d9820b'];
const RED_COLORS = ['#7c3aed', '#0891b2', '#be185d'];

function origSpec(sym, label, kind, order, idx) {
  return { sym, label, kind, order, color: ORIG_COLORS[idx] };
}

function redSpec(sym, word, label, kind, order, idx) {
  return { sym, word, label, kind, order, color: RED_COLORS[idx] };
}

function formatFormula(word) {
  if (!word) return 'e';
  const parts = [];
  for (const ch of word) {
    const lo = ch.toLowerCase();
    parts.push(ch === lo ? lo : `${lo}⁻¹`);
  }
  return parts.join(' ');
}

function rec(origSym, redWord) {
  return { origSym, redWord, formula: formatFormula(redWord) };
}

export const GROUPS = [
  // ================= Mechanism 1: Rotation / Rotoreflection + Opposite Mirror (11 groups) =================
  {
    id: '*632',
    sig: '∗632',
    name: 'Hexagonal Kaleidoscope (p6m)',
    category: 'Wallpaper',
    mechanism: 'rot-mirror',
    geometry: 'euclidean',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)² = (bc)³ = (ca)⁶ = 1',
    whyText: 'Rotating the opposite mirror m = b by the 6-fold turn r = ca conjugates across the 30°–60°–90° triangle via (bc)³ = 1 to recover c and a.',
    origSpecs: [
      origSpec('a', 'Horizontal mirror (6–2 edge)', 'reflection', 2, 0),
      origSpec('b', 'Vertical mirror (2–3 edge)', 'reflection', 2, 1),
      origSpec('c', '30° diagonal mirror (3–6 edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('r', 'ca', '6-fold rotation (60°)', 'rotation', 6, 0),
      redSpec('m', 'b', 'Opposite vertical mirror', 'reflection', 2, 1),
    ],
    recoveries: [
      rec('a', 'rmRmrm'),
      rec('b', 'm'),
      rec('c', 'mrmRm'),
    ],
  },
  {
    id: '*532',
    sig: '∗532',
    name: 'Full Icosahedral Reflection (Ih)',
    category: 'Spherical',
    mechanism: 'rot-mirror',
    geometry: 'spherical',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)⁵ = (ac)³ = (bc)² = 1',
    whyText: 'Spinning the opposite spherical mirror m = c around the 5-fold vertex r = ab recovers b via (ac)³ = (bc)² = 1, and then r · b yields a.',
    origSpecs: [
      origSpec('a', 'Mirror (5–3 edge)', 'reflection', 2, 0),
      origSpec('b', 'Mirror (5–2 edge)', 'reflection', 2, 1),
      origSpec('c', 'Mirror (3–2 edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('r', 'ab', '5-fold axis (72°)', 'rotation', 5, 0),
      redSpec('m', 'c', 'Opposite spherical mirror', 'reflection', 2, 1),
    ],
    recoveries: [
      rec('a', 'mrmRm'),
      rec('b', 'rmRmrm'),
      rec('c', 'm'),
    ],
  },
  {
    id: '*432',
    sig: '∗432',
    name: 'Full Octahedral Reflection (Oh)',
    category: 'Spherical',
    mechanism: 'rot-mirror',
    geometry: 'spherical',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)⁴ = (ac)² = (bc)³ = 1',
    whyText: 'The 4-fold axis r = ab turns the opposite mirror m = c across the octahedral triangle, recovering b via (ac)² = (bc)³ = 1 and a = r · b.',
    origSpecs: [
      origSpec('a', 'Mirror (4–2 edge)', 'reflection', 2, 0),
      origSpec('b', 'Mirror (4–3 edge)', 'reflection', 2, 1),
      origSpec('c', 'Mirror (2–3 edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('r', 'ab', '4-fold axis (90°)', 'rotation', 4, 0),
      redSpec('m', 'c', 'Opposite spherical mirror', 'reflection', 2, 1),
    ],
    recoveries: [
      rec('a', 'rmRmrm'),
      rec('b', 'mRmrm'),
      rec('c', 'm'),
    ],
  },
  {
    id: '*332',
    sig: '∗332',
    name: 'Full Tetrahedral Reflection (Td)',
    category: 'Spherical',
    mechanism: 'rot-mirror',
    geometry: 'spherical',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)² = (ac)³ = (bc)³ = 1',
    whyText: 'Rotating the opposite tetrahedral mirror m = b by the 3-fold vertex r = ac recovers c = m r⁻¹ m r m and a = r m r⁻¹ m r m.',
    origSpecs: [
      origSpec('a', 'Mirror (2–3 edge)', 'reflection', 2, 0),
      origSpec('b', 'Mirror (2–3′ edge)', 'reflection', 2, 1),
      origSpec('c', 'Mirror (3–3′ edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('r', 'ac', '3-fold axis (120°)', 'rotation', 3, 0),
      redSpec('m', 'b', 'Opposite spherical mirror', 'reflection', 2, 1),
    ],
    recoveries: [
      rec('a', 'rmRmrm'),
      rec('b', 'm'),
      rec('c', 'mRmrm'),
    ],
  },
  {
    id: '*225',
    sig: '∗225',
    name: 'Pentagonal Prism Symmetry (D5h)',
    category: 'Spherical',
    mechanism: 'rot-mirror',
    geometry: 'spherical',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)⁵ = (ac)² = (bc)² = 1',
    whyText: 'Because p = 5 is odd, the 10-fold rotoreflection u = abc yields the equatorial mirror at u⁵ = c and the second vertical mirror at u⁴ m = b.',
    origSpecs: [
      origSpec('a', 'Vertical mirror 1 (5–2 edge)', 'reflection', 2, 0),
      origSpec('b', 'Vertical mirror 2 (5–2′ edge)', 'reflection', 2, 1),
      origSpec('c', 'Equatorial mirror (2–2′ edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('u', 'abc', '10-fold rotoreflection (S₁₀)', 'rotoreflection', 10, 0),
      redSpec('m', 'a', 'Vertical mirror 1', 'reflection', 2, 1),
    ],
    recoveries: [
      rec('a', 'm'),
      rec('b', 'uuuum'),
      rec('c', 'uuuuu'),
    ],
  },
  {
    id: '*223',
    sig: '∗223',
    name: 'Trigonal Prism Symmetry (D3h)',
    category: 'Spherical',
    mechanism: 'rot-mirror',
    geometry: 'spherical',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)³ = (ac)² = (bc)² = 1',
    whyText: 'Because p = 3 is odd, the 6-fold rotoreflection u = abc gives the equatorial mirror c = u³ directly and turns m = a by 240° via u² m = b.',
    origSpecs: [
      origSpec('a', 'Vertical mirror 1 (3–2 edge)', 'reflection', 2, 0),
      origSpec('b', 'Vertical mirror 2 (3–2′ edge)', 'reflection', 2, 1),
      origSpec('c', 'Equatorial mirror (2–2′ edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('u', 'abc', '6-fold rotoreflection (S₆)', 'rotoreflection', 6, 0),
      redSpec('m', 'a', 'Vertical mirror 1', 'reflection', 2, 1),
    ],
    recoveries: [
      rec('a', 'm'),
      rec('b', 'uum'),
      rec('c', 'uuu'),
    ],
  },
  {
    id: '*237',
    sig: '∗237',
    name: 'Siegel Minimal-Area Triangle ([2,3,7])',
    category: 'Hyperbolic',
    mechanism: 'rot-mirror',
    geometry: 'hyperbolic',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)² = (ac)³ = (bc)⁷ = 1',
    whyText: 'The 7-fold vertex turn r = bc conjugates the opposite mirror m = a through the 60° and 90° corners to synthesize c and b.',
    origSpecs: [
      origSpec('a', 'Mirror (2–3 edge)', 'reflection', 2, 0),
      origSpec('b', 'Mirror (2–7 edge)', 'reflection', 2, 1),
      origSpec('c', 'Mirror (3–7 edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('r', 'bc', '7-fold hyperbolic turn', 'rotation', 7, 0),
      redSpec('m', 'a', 'Opposite hyperbolic mirror', 'reflection', 2, 1),
    ],
    recoveries: [
      rec('a', 'm'),
      rec('b', 'rmRmrm'),
      rec('c', 'mRmrm'),
    ],
  },
  {
    id: '*238',
    sig: '∗238',
    name: 'Bolza–Dyck Reflection Triangle ([2,3,8])',
    category: 'Hyperbolic',
    mechanism: 'rot-mirror',
    geometry: 'hyperbolic',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)² = (ac)³ = (bc)⁸ = 1',
    whyText: 'Conjugating the opposite mirror m = a by the 8-fold turn r = bc uses only (ab)² = (ac)³ = 1 to recover c and b in 5–6 steps.',
    origSpecs: [
      origSpec('a', 'Mirror (2–3 edge)', 'reflection', 2, 0),
      origSpec('b', 'Mirror (2–8 edge)', 'reflection', 2, 1),
      origSpec('c', 'Mirror (3–8 edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('r', 'bc', '8-fold hyperbolic turn', 'rotation', 8, 0),
      redSpec('m', 'a', 'Opposite hyperbolic mirror', 'reflection', 2, 1),
    ],
    recoveries: [
      rec('a', 'm'),
      rec('b', 'rmRmrm'),
      rec('c', 'mRmrm'),
    ],
  },
  {
    id: '*245',
    sig: '∗245',
    name: 'Bring’s Curve Reflection Triangle ([2,4,5])',
    category: 'Hyperbolic',
    mechanism: 'rot-mirror',
    geometry: 'hyperbolic',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)² = (ac)⁴ = (bc)⁵ = 1',
    whyText: 'Because (bc)⁵ = 1 and (ab)² = 1, four alternating conjugates of m = b by the 4-fold turn r = ca synthesize c and hence a.',
    origSpecs: [
      origSpec('a', 'Mirror (2–4 edge)', 'reflection', 2, 0),
      origSpec('b', 'Mirror (2–5 edge)', 'reflection', 2, 1),
      origSpec('c', 'Mirror (4–5 edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('r', 'ca', '4-fold hyperbolic turn', 'rotation', 4, 0),
      redSpec('m', 'b', 'Opposite hyperbolic mirror', 'reflection', 2, 1),
    ],
    recoveries: [
      rec('a', 'rmRmrmRmrm'),
      rec('b', 'm'),
      rec('c', 'mrmRmrmRm'),
    ],
  },
  {
    id: '*552',
    sig: '∗552',
    name: 'Self-Dual {5,5} Reflection Tiling',
    category: 'Hyperbolic',
    mechanism: 'rot-mirror',
    geometry: 'hyperbolic',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)⁵ = (ac)² = (bc)⁵ = 1',
    whyText: 'Alternating the 5-fold turn r = ab and its opposite mirror m = c winds around the (bc)⁵ = 1 corner to recover b and a.',
    origSpecs: [
      origSpec('a', 'Mirror (5–2 edge)', 'reflection', 2, 0),
      origSpec('b', 'Mirror (5–5′ edge)', 'reflection', 2, 1),
      origSpec('c', 'Mirror (2–5′ edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('r', 'ab', '5-fold hyperbolic turn', 'rotation', 5, 0),
      redSpec('m', 'c', 'Opposite hyperbolic mirror', 'reflection', 2, 1),
    ],
    recoveries: [
      rec('a', 'rmRmrmRmrm'),
      rec('b', 'mRmrmRmrm'),
      rec('c', 'm'),
    ],
  },
  {
    id: '*23i',
    sig: '∗23∞',
    name: 'Extended Modular Group PGL(2,ℤ)',
    category: 'Modular',
    mechanism: 'rot-mirror',
    geometry: 'hyperbolic',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)² = (bc)³ = 1, (ca) parabolic',
    whyText: 'Even though the cusp shift r = ca has infinite order, the finite corners (ab)² = (bc)³ = 1 let m r m r⁻¹ m recover c and a.',
    origSpecs: [
      origSpec('a', 'Mirror (2–∞ edge)', 'reflection', 2, 0),
      origSpec('b', 'Mirror (2–3 edge)', 'reflection', 2, 1),
      origSpec('c', 'Mirror (3–∞ edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('r', 'ca', 'Parabolic cusp shift (tr = 3)', 'parabolic', null, 0),
      redSpec('m', 'b', 'Opposite modular mirror', 'reflection', 2, 1),
    ],
    recoveries: [
      rec('a', 'rmRmrm'),
      rec('b', 'm'),
      rec('c', 'mrmRm'),
    ],
  },

  // ================= Mechanism 2: Mirror + Glide Reflection (3 groups) =================
  {
    id: '*433',
    sig: '∗433',
    name: 'Circle Limit III Kaleidoscope (∗Δ(3,3,4))',
    category: 'Hyperbolic',
    mechanism: 'mirror-glide',
    geometry: 'hyperbolic',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)³ = (ac)³ = (bc)⁴ = 1',
    whyText: 'The glide reflection g = bac moves across the mirror triangle so that m g m g⁻² m g² m (with m = a) recovers c and b.',
    origSpecs: [
      origSpec('a', 'Mirror (3–3′ edge)', 'reflection', 2, 0),
      origSpec('b', 'Mirror (3–4 edge)', 'reflection', 2, 1),
      origSpec('c', 'Mirror (3′–4 edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('m', 'a', 'Base mirror (3–3′ edge)', 'reflection', 2, 0),
      redSpec('g', 'bac', 'Hyperbolic glide reflection', 'glide', null, 1),
    ],
    recoveries: [
      rec('a', 'm'),
      rec('b', 'mggmGGmgm'),
      rec('c', 'mgmGGmggm'),
    ],
  },
  {
    id: '*335',
    sig: '∗335',
    name: 'Pentagonal Triangle Kaleidoscope (∗Δ(3,3,5))',
    category: 'Hyperbolic',
    mechanism: 'mirror-glide',
    geometry: 'hyperbolic',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (ab)³ = (ac)³ = (bc)⁵ = 1',
    whyText: 'Pairing mirror m = a with the glide g = bac folds the ∗335 triangle via (ab)³ = (ac)³ = 1 to synthesize both c and b in 9 steps.',
    origSpecs: [
      origSpec('a', 'Mirror (3–3′ edge)', 'reflection', 2, 0),
      origSpec('b', 'Mirror (3–5 edge)', 'reflection', 2, 1),
      origSpec('c', 'Mirror (3′–5 edge)', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('m', 'a', 'Base mirror (3–3′ edge)', 'reflection', 2, 0),
      redSpec('g', 'bac', 'Hyperbolic glide reflection', 'glide', null, 1),
    ],
    recoveries: [
      rec('a', 'm'),
      rec('b', 'GmggmGGmg'),
      rec('c', 'gmGGmggmG'),
    ],
  },
  {
    id: '2*32',
    sig: '2∗32',
    name: 'Escher Circle Limit I (2∗32)',
    category: 'Hyperbolic',
    mechanism: 'mirror-glide',
    geometry: 'hyperbolic',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = c² = x² = (ac)³ = (axcx)² = 1',
    whyText: 'At the 90° corner (axcx)² = 1, x c x commutes with m = a, so conjugating m by the glide g = cx gives c via (ac)³ = 1 and x = c g.',
    origSpecs: [
      origSpec('a', 'Mirror edge a', 'reflection', 2, 0),
      origSpec('c', 'Mirror edge c (60° corner)', 'reflection', 2, 1),
      origSpec('x', 'Interior half-turn', 'rotation', 2, 2),
    ],
    redSpecs: [
      redSpec('m', 'a', 'Mirror edge a', 'reflection', 2, 0),
      redSpec('g', 'cx', 'Hyperbolic glide (c · x)', 'glide', null, 1),
    ],
    recoveries: [
      rec('a', 'm'),
      rec('c', 'mggmGGm'),
      rec('x', 'mggmGGmg'),
    ],
  },

  // ================= Mechanism 3: Translation + Glide / Two Translations (3 groups) =================
  {
    id: '23*',
    sig: '23∗',
    name: 'Two-Cone Mirror Disc (23∗)',
    category: 'Surfaces & Pillows',
    mechanism: 'trans-glide',
    geometry: 'hyperbolic',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b³ = c² = 1, [ab, c] = 1',
    whyText: 'Because the shift t = ab commutes with the mirror c, alternating t and the glide g = ac collapses to b = t⁻¹ g t⁻¹ g⁻¹, then a and c.',
    origSpecs: [
      origSpec('a', 'Half-turn cone point', 'rotation', 2, 0),
      origSpec('b', '3-fold cone point', 'rotation', 3, 1),
      origSpec('c', 'Smooth mirror rim', 'reflection', 2, 2),
    ],
    redSpecs: [
      redSpec('t', 'ab', 'Shift along mirror rim', 'translation', null, 0),
      redSpec('g', 'ac', 'Glide across mirror rim', 'glide', null, 1),
    ],
    recoveries: [
      rec('a', 'tgtGt'),
      rec('b', 'TgTG'),
      rec('c', 'tgtGtg'),
    ],
  },
  {
    id: '2223',
    sig: '2223',
    name: 'Deformable 2223 Pillow',
    category: 'Surfaces & Pillows',
    mechanism: 'trans-glide',
    geometry: 'hyperbolic',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (abc)³ = 1',
    whyText: 'With odd cone order q = 3, the identity (abc)³ = 1 breaks even-length parity so the two translations x = ab and y = bc recover all three half-turns.',
    origSpecs: [
      origSpec('a', 'Half-turn corner 1', 'rotation', 2, 0),
      origSpec('b', 'Half-turn corner 2', 'rotation', 2, 1),
      origSpec('c', 'Half-turn corner 3', 'rotation', 2, 2),
    ],
    redSpecs: [
      redSpec('x', 'ab', 'Translation 1 (a · b)', 'translation', null, 0),
      redSpec('y', 'bc', 'Translation 2 (b · c)', 'translation', null, 1),
    ],
    recoveries: [
      rec('a', 'yxYXy'),
      rec('b', 'xyXYxy'),
      rec('c', 'xYXyx'),
    ],
  },
  {
    id: '2225',
    sig: '2225',
    name: 'Fivefold Hyperbolic Pillow (2225)',
    category: 'Surfaces & Pillows',
    mechanism: 'trans-glide',
    geometry: 'hyperbolic',
    stdCount: 3,
    redCount: 2,
    relatorsText: 'a² = b² = c² = (abc)⁵ = 1',
    whyText: 'Because the fifth-order cone relation (abc)⁵ = 1 has odd length, repeating x y⁻¹ x⁻¹ y twice with x recovers c, then a and b.',
    origSpecs: [
      origSpec('a', 'Half-turn corner 1', 'rotation', 2, 0),
      origSpec('b', 'Half-turn corner 2', 'rotation', 2, 1),
      origSpec('c', 'Half-turn corner 3', 'rotation', 2, 2),
    ],
    redSpecs: [
      redSpec('x', 'ab', 'Translation 1 (a · b)', 'translation', null, 0),
      redSpec('y', 'bc', 'Translation 2 (b · c)', 'translation', null, 1),
    ],
    recoveries: [
      rec('a', 'yxYXyxYXy'),
      rec('b', 'xyXYxyXYxy'),
      rec('c', 'xYXyxYXyx'),
    ],
  },

  // ================= Mechanism 4: Reflection Quadrilaterals (3 groups) =================
  {
    id: '*2223',
    sig: '∗2223',
    name: 'Lambert Quadrilateral (60°)',
    category: 'Surfaces & Pillows',
    mechanism: 'quad-3gen',
    geometry: 'hyperbolic',
    stdCount: 4,
    redCount: 3,
    relatorsText: 'a² = b² = c² = d² = (ac)² = (cb)² = (bd)² = (da)³ = 1',
    whyText: 'Replacing the opposite ultraparallel mirrors a, b with the shift t = ab uses bd = db and (da)³ = 1 to recover a = n t n t⁻¹ n and b = a t.',
    origSpecs: [
      origSpec('a', 'Mirror a (60°–90° side)', 'reflection', 2, 0),
      origSpec('b', 'Mirror b (90°–90° opposite)', 'reflection', 2, 1),
      origSpec('c', 'Mirror c (90°–90° base)', 'reflection', 2, 2),
      origSpec('d', 'Mirror d (60°–90° side)', 'reflection', 2, 3),
    ],
    redSpecs: [
      redSpec('t', 'ab', 'Translation across a, b', 'translation', null, 0),
      redSpec('m', 'c', 'Mirror c (base)', 'reflection', 2, 1),
      redSpec('n', 'd', 'Mirror d (60° side)', 'reflection', 2, 2),
    ],
    recoveries: [
      rec('a', 'ntnTn'),
      rec('b', 'ntnTnt'),
      rec('c', 'm'),
      rec('d', 'n'),
    ],
  },
  {
    id: '*2225',
    sig: '∗2225',
    name: 'Lambert Quadrilateral (36°)',
    category: 'Surfaces & Pillows',
    mechanism: 'quad-3gen',
    geometry: 'hyperbolic',
    stdCount: 4,
    redCount: 3,
    relatorsText: 'a² = b² = c² = d² = (ac)² = (cb)² = (bd)² = (da)⁵ = 1',
    whyText: 'Because b commutes with n = d and (da)⁵ = 1, repeating n t n t⁻¹ twice on n recovers mirror a, and one shift t gives opposite mirror b.',
    origSpecs: [
      origSpec('a', 'Mirror a (36°–90° side)', 'reflection', 2, 0),
      origSpec('b', 'Mirror b (90°–90° opposite)', 'reflection', 2, 1),
      origSpec('c', 'Mirror c (90°–90° base)', 'reflection', 2, 2),
      origSpec('d', 'Mirror d (36°–90° side)', 'reflection', 2, 3),
    ],
    redSpecs: [
      redSpec('t', 'ab', 'Translation across a, b', 'translation', null, 0),
      redSpec('m', 'c', 'Mirror c (base)', 'reflection', 2, 1),
      redSpec('n', 'd', 'Mirror d (36° side)', 'reflection', 2, 2),
    ],
    recoveries: [
      rec('a', 'ntnTntnTn'),
      rec('b', 'ntnTntnTnt'),
      rec('c', 'm'),
      rec('d', 'n'),
    ],
  },
  {
    id: '*2233',
    sig: '∗2233',
    name: 'Saccheri Quadrilateral (60°)',
    category: 'Surfaces & Pillows',
    mechanism: 'quad-3gen',
    geometry: 'hyperbolic',
    stdCount: 4,
    redCount: 3,
    relatorsText: 'a² = b² = c² = d² = (ac)² = (cb)² = (bd)³ = (da)³ = 1',
    whyText: 'Replacing the opposite ultraparallel mirrors c, d with the shift t = cd uses ac = ca and (da)³ = 1 to recover d = m t⁻¹ m t m and c = t d.',
    origSpecs: [
      origSpec('a', 'Mirror a (90°–60° leg)', 'reflection', 2, 0),
      origSpec('b', 'Mirror b (90°–60° leg)', 'reflection', 2, 1),
      origSpec('c', 'Mirror c (90°–90° base)', 'reflection', 2, 2),
      origSpec('d', 'Mirror d (60°–60° summit)', 'reflection', 2, 3),
    ],
    redSpecs: [
      redSpec('t', 'cd', 'Translation along symmetry axis', 'translation', null, 0),
      redSpec('m', 'a', 'Mirror a (leg)', 'reflection', 2, 1),
      redSpec('n', 'b', 'Mirror b (leg)', 'reflection', 2, 2),
    ],
    recoveries: [
      rec('a', 'm'),
      rec('b', 'n'),
      rec('c', 'tmTmtm'),
      rec('d', 'mTmtm'),
    ],
  },
];
