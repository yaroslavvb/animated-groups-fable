// standalone/classification-of-surfaces/src/sym/geom.js
var I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
function mul(A, B) {
  const C = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[3 * r + c] = A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c];
  return C;
}
var apply = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
var det = (M) => M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
function inv(M) {
  const d2 = det(M);
  return [
    (M[4] * M[8] - M[5] * M[7]) / d2,
    (M[2] * M[7] - M[1] * M[8]) / d2,
    (M[1] * M[5] - M[2] * M[4]) / d2,
    (M[5] * M[6] - M[3] * M[8]) / d2,
    (M[0] * M[8] - M[2] * M[6]) / d2,
    (M[2] * M[3] - M[0] * M[5]) / d2,
    (M[3] * M[7] - M[4] * M[6]) / d2,
    (M[1] * M[6] - M[0] * M[7]) / d2,
    (M[0] * M[4] - M[1] * M[3]) / d2
  ];
}
var cols = (t, n, p) => [t[0], n[0], p[0], t[1], n[1], p[1], t[2], n[2], p[2]];
var cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
var clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
function geometry(kind) {
  const sgn = kind === "S" ? 1 : kind === "H" ? -1 : 0;
  const form = (u, v) => u[0] * v[0] + u[1] * v[1] + sgn * u[2] * v[2];
  const G = { kind, sgn, origin: [0, 0, 1], form };
  G.norm = (v) => {
    if (kind === "E") return [v[0] / v[2], v[1] / v[2], 1];
    const l = Math.sqrt(Math.abs(form(v, v))) || 1, s = v[2] < 0 && kind === "H" ? -1 : 1;
    return [s * v[0] / l, s * v[1] / l, s * v[2] / l];
  };
  G.polar = (d2, th) => {
    const c = Math.cos(th), s = Math.sin(th);
    if (kind === "S") return [Math.sin(d2) * c, Math.sin(d2) * s, Math.cos(d2)];
    if (kind === "H") return [Math.sinh(d2) * c, Math.sinh(d2) * s, Math.cosh(d2)];
    return [d2 * c, d2 * s, 1];
  };
  G.dist = (a, b) => {
    const d2 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    if (kind === "S") return 2 * Math.asin(Math.min(1, Math.hypot(d2[0], d2[1], d2[2]) / 2));
    if (kind === "H") return 2 * Math.asinh(Math.sqrt(Math.max(0, form(d2, d2))) / 2);
    return Math.hypot(d2[0], d2[1]);
  };
  G.mix = (a, b, t) => G.norm([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  G.toward = (p, q) => {
    let t;
    if (kind === "E") t = [q[0] - p[0], q[1] - p[1], 0];
    else {
      const k = form(q, p) / form(p, p);
      t = [q[0] - k * p[0], q[1] - k * p[1], q[2] - k * p[2]];
    }
    const l = Math.sqrt(Math.max(1e-300, kind === "E" ? t[0] * t[0] + t[1] * t[1] : form(t, t)));
    return [t[0] / l, t[1] / l, t[2] / l];
  };
  G.frame = (p, q) => {
    const t = G.toward(p, q);
    let n;
    if (kind === "E") n = [-t[1], t[0], 0];
    else {
      n = cross(p, t);
      if (kind === "H") n[2] = -n[2];
    }
    return cols(t, n, p);
  };
  G.fit = (a0, a1, b0, b1, rev = false) => mul(mul(G.frame(b0, b1), [1, 0, 0, 0, rev ? -1 : 1, 0, 0, 0, 1]), inv(G.frame(a0, a1)));
  G.reflect = (a, b) => G.fit(a, b, a, b, true);
  G.rotate = (p, ang2) => {
    const q = G.dist(p, G.origin) > 1e-3 ? G.origin : G.polar(0.5, 0), F = G.frame(p, q), c = Math.cos(ang2), s = Math.sin(ang2);
    return mul(mul(F, [c, -s, 0, s, c, 0, 0, 0, 1]), inv(F));
  };
  G.translate = (a, b) => {
    if (G.dist(a, b) < 1e-12) return I3.slice();
    if (kind === "S" && Math.hypot(a[0] + b[0], a[1] + b[1], a[2] + b[2]) < 1e-9) {
      let k = cross(a, [0, 0, 1]), l = Math.hypot(k[0], k[1], k[2]);
      if (l < 1e-6) {
        k = [1, 0, 0];
        l = 1;
      }
      k = [k[0] / l, k[1] / l, k[2] / l];
      return [2 * k[0] * k[0] - 1, 2 * k[0] * k[1], 2 * k[0] * k[2], 2 * k[1] * k[0], 2 * k[1] * k[1] - 1, 2 * k[1] * k[2], 2 * k[2] * k[0], 2 * k[2] * k[1], 2 * k[2] * k[2] - 1];
    }
    return mul(mul(G.frame(b, a), [-1, 0, 0, 0, -1, 0, 0, 0, 1]), inv(G.frame(a, b)));
  };
  G.angle = (p, a, b) => {
    const ta = G.toward(p, a), tb = G.toward(p, b);
    return Math.acos(clamp(kind === "E" ? ta[0] * tb[0] + ta[1] * tb[1] : form(ta, tb), -1, 1));
  };
  G.lineDist = (p, a, b) => {
    const F = G.frame(a, b), n = [F[1], F[4], F[7]];
    if (kind === "E") return Math.abs((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]);
    const s = Math.abs(form(p, n));
    return kind === "S" ? Math.asin(clamp(s, 0, 1)) : Math.asinh(s);
  };
  G.foot = (p, a, b) => {
    const F = G.frame(a, b), n = [F[1], F[4], F[7]];
    if (kind === "E") {
      const s2 = (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1];
      return [p[0] - s2 * n[0], p[1] - s2 * n[1], 1];
    }
    const s = form(p, n);
    return G.norm([p[0] - s * n[0], p[1] - s * n[1], p[2] - s * n[2]]);
  };
  G.fix = (M, hand) => {
    const sign = hand === 1 || hand === -1 ? hand : det(M) < 0 ? -1 : 1;
    if (kind === "E") {
      const l2 = Math.hypot(M[0], M[3]) || 1, a = M[0] / l2, c = M[3] / l2;
      return [a, -sign * c, M[2], c, sign * a, M[5], 0, 0, 1];
    }
    const p = G.norm([M[2], M[5], M[8]]);
    let t = [M[0], M[3], M[6]];
    const k = form(t, p) / form(p, p);
    t = [t[0] - k * p[0], t[1] - k * p[1], t[2] - k * p[2]];
    const l = Math.sqrt(Math.max(1e-300, form(t, t)));
    t = [t[0] / l, t[1] / l, t[2] / l];
    const n = cross(p, t);
    if (kind === "H") n[2] = -n[2];
    return cols(t, [sign * n[0], sign * n[1], sign * n[2]], p);
  };
  G.area = (verts) => {
    const n = verts.length;
    if (kind === "E") {
      let a = 0;
      for (let i = 0; i < n; i++) {
        const p = verts[i], q = verts[(i + 1) % n];
        a += p[0] * q[1] - q[0] * p[1];
      }
      return a / 2;
    }
    let sum = 0;
    for (let i = 0; i < n; i++) sum += G.angle(verts[i], verts[(i + n - 1) % n], verts[(i + 1) % n]);
    return kind === "S" ? sum - (n - 2) * Math.PI : (n - 2) * Math.PI - sum;
  };
  return G;
}
function kindOfAngles(angles) {
  const excess = angles.reduce((s, a) => s + a, 0) - (angles.length - 2) * Math.PI;
  return excess > 1e-9 ? "S" : excess < -1e-9 ? "H" : "E";
}

// standalone/classification-of-surfaces/src/sym/domains.js
var TAU = 2 * Math.PI;
function makeDomain(G, verts, edges, extra = {}) {
  const n = verts.length, D = { G, verts, edges, n, ...extra };
  if (!D.at) {
    const s = [0, 0, 0];
    verts.forEach((v, i) => {
      const w = 1 + 0.31 * Math.sin(1 + 2.3 * i);
      s[0] += w * v[0];
      s[1] += w * v[1];
      s[2] += w * v[2];
    });
    D.at = G.norm(s);
  }
  D.clear = n ? Math.min(...verts.map((v, i) => G.lineDist(D.at, v, verts[(i + 1) % n]))) : Math.PI / 2;
  return D;
}
function inscribed(divs) {
  const half2 = divs.map((d2) => Math.PI / (2 * d2));
  const kind = kindOfAngles(divs.map((d2) => Math.PI / d2)), G = geometry(kind);
  const scale = (r2) => kind === "S" ? Math.cos(r2) : kind === "H" ? Math.cosh(r2) : 1;
  const phiOf = (r2) => half2.map((a) => Math.asin(Math.min(1, Math.cos(a) / scale(r2))));
  const total = (r2) => phiOf(r2).reduce((s, p) => s + 2 * p, 0);
  let r = 1;
  if (kind === "H") {
    let lo = 0, hi = 14;
    for (let i = 0; i < 90; i++) {
      const m = (lo + hi) / 2;
      if (total(m) > TAU) lo = m;
      else hi = m;
    }
    r = (lo + hi) / 2;
  }
  if (kind === "S") {
    let lo = 0, hi = Math.min(...half2);
    for (let i = 0; i < 90; i++) {
      const m = (lo + hi) / 2;
      if (total(m) < TAU) lo = m;
      else hi = m;
    }
    r = (lo + hi) / 2;
  }
  const phi = phiOf(r), verts = [];
  let th = -2 * phi[0] - Math.PI / 2;
  for (let i = 0; i < divs.length; i++) {
    th += phi[i];
    const c = Math.cos(phi[i]);
    const d2 = kind === "S" ? Math.atan2(Math.sin(r), Math.cos(r) * c) : kind === "H" ? Math.atanh(Math.min(0.9999999, Math.tanh(r) / c)) : r / c;
    verts.push(G.polar(d2, th));
    th += phi[i];
  }
  return { G, verts, r };
}
function half(divs, labels) {
  const P = inscribed(divs), G = P.G, V = P.verts, n = V.length;
  const k = labels.findIndex((l) => l !== "m");
  const extra = { at: G.polar(1e-4, 0.3), cells: [{ verts: V, at: G.polar(1e-4, 0.3) }] };
  if (k < 0) return makeDomain(G, V, labels.map(() => ({ mirror: true })), extra);
  const at = (j) => V[(j % n + n) % n], lab = (j) => labels[(j % n + n) % n];
  const rho = G.reflect(at(k), at(k + 1));
  extra.cells.push({ verts: V.map((v) => apply(rho, v)).reverse(), at: apply(rho, extra.at), twin: true });
  const verts = [], edges = [];
  for (let q = 0; q <= n - 1; q++) verts.push(at(k + 1 + q));
  for (let q = 1; q <= n - 2; q++) verts.push(apply(rho, at(k - q)));
  const m = 2 * n - 2;
  for (let q = 0; q < m; q++) {
    const e = q <= n - 2 ? k + 1 + q : k - 1 - (q - (n - 1)), l = lab(e);
    edges.push(l === "m" ? { mirror: true } : { to: 2 * n - 3 - q, rev: l === "g" });
  }
  return makeDomain(G, verts, edges, extra);
}
function regular(word, theta) {
  const toks = word.trim().split(/\s+/), n = toks.length;
  const P = inscribed(new Array(n).fill(Math.PI / theta));
  const edges = toks.map((t, i) => {
    const id = t.replace(/-$/, ""), j = toks.findIndex((u, q) => q !== i && u.replace(/-$/, "") === id);
    if (j < 0) throw new Error("regular: the letter " + id + " must come twice");
    return { to: j, rev: t.endsWith("-") === toks[j].endsWith("-") };
  });
  return makeDomain(P.G, P.verts, edges, { at: P.G.polar(1e-4, 0.3) });
}
function canonical(sig) {
  const N = 4 * sig.o + 2 * sig.x + sig.cones.length + sig.stars.length;
  if (N < 2) return null;
  const main = N / 2, divs = [], marks = [];
  const put = (div, mark) => {
    divs.push(div);
    marks.push(mark);
  };
  if (N === 2 && sig.cones.length === 1 && sig.stars.length === 1) {
    put(sig.cones[0] / 2, ["e", 1]);
    put(2, null);
    for (const c of sig.stars[0]) put(c, null);
    put(2, ["e", -1]);
  } else {
    for (let i = 0; i < sig.o; i++) {
      put(main, ["a" + i, 1]);
      put(main, ["b" + i, 1]);
      put(main, ["a" + i, -1]);
      put(main, ["b" + i, -1]);
    }
    for (let i = 0; i < sig.x; i++) {
      put(main, ["c" + i, 1]);
      put(main, ["c" + i, 1]);
    }
    sig.cones.forEach((n, i) => {
      put(main, ["e" + i, 1]);
      put(n / 2, ["e" + i, -1]);
    });
    sig.stars.forEach((corners, i) => {
      put(main, ["h" + i, 1]);
      put(2, null);
      for (const c of corners) put(c, null);
      put(2, ["h" + i, -1]);
    });
  }
  const P = inscribed(divs);
  const edges = marks.map((m, i) => {
    if (!m) return { mirror: true };
    const j = marks.findIndex((q, k) => k !== i && q && q[0] === m[0]);
    return { to: j, rev: marks[j][1] === m[1] };
  });
  return makeDomain(P.G, P.verts, edges, { at: P.G.polar(1e-4, 0.3) });
}
function mirrorAndMiracle() {
  const G = geometry("E");
  return makeDomain(G, [[-1, 0, 1], [1, 0, 1], [0, 1.15, 1]], [{ mirror: true }, { to: 2, rev: true }, { to: 1, rev: true }], { at: [0.08, 0.36, 1] });
}
function crossSphere(N) {
  const G = geometry("S"), Q = Math.PI / 2;
  if (N === 1) {
    const verts2 = [0, 1, 2, 3].map((i) => G.polar(Q, i * Math.PI / 2));
    return makeDomain(G, verts2, [{ to: 2, rev: true }, { to: 3, rev: true }, { to: 0, rev: true }, { to: 1, rev: true }], { at: G.polar(0.45, 0.8), face: G.polar(1.02, 0.8) });
  }
  const verts = [G.polar(0, 0), G.polar(Q, 0), G.polar(Q, Math.PI / N), G.polar(Q, TAU / N)];
  return makeDomain(G, verts, [{ to: 3, rev: false }, { to: 2, rev: true }, { to: 1, rev: true }, { to: 0, rev: false }], { at: G.polar(0.75, 0.9 * (Math.PI / N)) });
}
function spindle(N) {
  const G = geometry("S"), Q = Math.PI / 2;
  const verts = [G.polar(0, 0), G.polar(Q, 0), G.polar(Math.PI, 0), G.polar(Q, TAU / N)];
  return makeDomain(G, verts, [{ to: 3, rev: false }, { to: 2, rev: false }, { to: 1, rev: false }, { to: 0, rev: false }], { at: G.polar(Q - 0.42, 0.8 * (Math.PI / N)) });
}
function trivial() {
  const G = geometry("S");
  return makeDomain(G, [], [], { at: G.polar(1e-4, 0.3) });
}
function hemisphere() {
  const G = geometry("S"), Q = Math.PI / 2;
  return makeDomain(G, [0, 1, 2].map((i) => G.polar(Q, i * TAU / 3)), [{ mirror: true }, { mirror: true }, { mirror: true }], { at: G.polar(0.5, 0.8), face: G.polar(1.02, 0.8) });
}

// standalone/classification-of-surfaces/src/zipper/engine.js
var edge = (id, s) => ({ id, s });
function fromWords(words) {
  const comps = words.map((w) => ({
    o: 0,
    x: 0,
    X: 0,
    rims: [w.trim().split(/\s+/).map((tok) => tok.endsWith("!") ? edge(tok.slice(0, -1), 0) : tok.endsWith("-") ? edge(tok.slice(0, -1), -1) : edge(tok, 1))]
  }));
  const st = { comps };
  const seen = /* @__PURE__ */ new Map();
  for (const c of comps) for (const r of c.rims) for (const e of r) seen.set(e.id, (seen.get(e.id) || 0) + (e.s ? 1 : 10));
  for (const [id, k] of seen) if (k !== 2 && k !== 10) throw new Error(`fromWords: edge ${id} must appear twice as a zip or once as a free edge`);
  return st;
}
function census(words) {
  const st = fromWords(words);
  const polys = st.comps.map((c) => c.rims[0]);
  const key = (p, i) => p + ":" + i, parent = /* @__PURE__ */ new Map();
  const find = (a) => {
    while (parent.get(a) !== a) {
      parent.set(a, parent.get(parent.get(a)));
      a = parent.get(a);
    }
    return a;
  };
  const union = (a, b) => {
    parent.set(find(a), find(b));
  };
  polys.forEach((poly, p) => poly.forEach((e, i) => parent.set(key(p, i), key(p, i))));
  const pos = /* @__PURE__ */ new Map();
  polys.forEach((poly, p) => poly.forEach((e, i) => {
    if (e.s) {
      if (!pos.has(e.id)) pos.set(e.id, []);
      pos.get(e.id).push({ p, i, s: e.s });
    }
  }));
  const pf = polys.map((_, p) => p), pfind = (a) => {
    while (pf[a] !== a) a = pf[a] = pf[pf[a]];
    return a;
  };
  for (const [, [a, b]] of pos) {
    const na = polys[a.p].length, nb = polys[b.p].length;
    const a0 = key(a.p, a.i), a1 = key(a.p, (a.i + 1) % na), b0 = key(b.p, b.i), b1 = key(b.p, (b.i + 1) % nb);
    const [ta, ha] = a.s > 0 ? [a0, a1] : [a1, a0], [tb, hb] = b.s > 0 ? [b0, b1] : [b1, b0];
    union(ta, tb);
    union(ha, hb);
    pf[pfind(a.p)] = pfind(b.p);
  }
  const pieces = /* @__PURE__ */ new Map();
  polys.forEach((poly, p) => {
    const r = pfind(p);
    if (!pieces.has(r)) pieces.set(r, { polys: [] });
    pieces.get(r).polys.push(p);
  });
  const out = [];
  for (const piece of pieces.values()) {
    const V = /* @__PURE__ */ new Set(), inPiece = new Set(piece.polys);
    let E = 0, free = 0;
    for (const p of piece.polys) polys[p].forEach((e, i) => {
      V.add(find(key(p, i)));
      if (e.s) E += 0.5;
      else {
        E += 1;
        free++;
      }
    });
    const freeEdges = [];
    for (const p of piece.polys) polys[p].forEach((e, i) => {
      if (!e.s) freeEdges.push({ p, i });
    });
    const bf = freeEdges.map((_, k) => k), bfind = (a) => {
      while (bf[a] !== a) a = bf[a] = bf[bf[a]];
      return a;
    };
    const ends = /* @__PURE__ */ new Map();
    freeEdges.forEach((fe, k) => {
      const n = polys[fe.p].length;
      for (const v of [find(key(fe.p, fe.i)), find(key(fe.p, (fe.i + 1) % n))]) {
        if (ends.has(v)) bf[bfind(k)] = bfind(ends.get(v));
        else ends.set(v, k);
      }
    });
    const boundaries = new Set(freeEdges.map((_, k) => bfind(k))).size;
    const flip2 = /* @__PURE__ */ new Map();
    let twoSided = true;
    const stack = [piece.polys[0]];
    flip2.set(piece.polys[0], 1);
    while (stack.length) {
      const p = stack.pop();
      for (const [, [a, b]] of pos) {
        for (const [me, other] of [[a, b], [b, a]]) {
          if (me.p !== p || !inPiece.has(other.p)) continue;
          const want = me.s * flip2.get(p) === other.s ? -1 : 1;
          if (!flip2.has(other.p)) {
            flip2.set(other.p, want);
            stack.push(other.p);
          } else if (flip2.get(other.p) !== want) twoSided = false;
        }
      }
    }
    out.push({ chi: V.size - E + piece.polys.length, boundaries, twoSided, free });
  }
  return out;
}
function nameOf({ chi, boundaries, twoSided }) {
  return twoSided ? { o: (2 - boundaries - chi) / 2, star: boundaries, x: 0, X: 0 } : { o: 0, star: boundaries, x: 2 - boundaries - chi, X: 0 };
}

// standalone/classification-of-surfaces/src/sym/orbifold.js
var TAU2 = 2 * Math.PI;
var gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a);
var frac = (n, d2 = 1) => {
  const g = gcd(n, d2) || 1, s = d2 < 0 ? -1 : 1;
  return { n: s * n / g, d: s * d2 / g };
};
var fadd = (a, b) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
var fsub = (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
var fval = (a) => a.n / a.d;
var PRICE = { o: () => frac(2), star: () => frac(1), x: () => frac(1), cone: (n) => frac(n - 1, n), corner: (n) => frac(n - 1, 2 * n) };
function analyse(D) {
  const { G, verts, edges, n } = D;
  if (!n) return { angles: [], maps: [], classes: [], cls: [], stars: [], surface: { o: 0, star: 0, x: 0, X: 0 }, cones: [], cost: frac(0), chi: frac(2), word: "", pairs: [], glides: [], letter: [] };
  const next = (i) => (i + 1) % n, prev = (i) => (i + n - 1) % n;
  const angles = verts.map((v, i) => G.angle(v, verts[prev(i)], verts[next(i)]));
  const maps = edges.map((e, i) => {
    const a = verts[i], b = verts[next(i)];
    if (e.mirror) return G.reflect(a, b);
    const c = verts[e.to], d2 = verts[next(e.to)];
    return e.rev ? G.fit(c, d2, a, b, true) : G.fit(c, d2, b, a, false);
  });
  const step = (v, e) => {
    const ed = edges[e];
    if (ed.mirror) return null;
    const isStart = e === v, j = ed.to, atStart = ed.rev ? isStart : !isStart;
    return atStart ? [j, prev(j)] : [next(j), next(j)];
  };
  const cls = new Array(n).fill(-1), classes = [];
  for (let v0 = 0; v0 < n; v0++) {
    if (cls[v0] >= 0) continue;
    const members = [v0];
    let closed = false, ends = null, st = [v0, v0], guard = 0;
    for (; ; ) {
      const nx = step(st[0], st[1]);
      if (!nx) {
        ends = [null, { e: st[1], side: st[1] === st[0] ? "start" : "end" }];
        break;
      }
      if (nx[0] === v0 && nx[1] === v0) {
        closed = true;
        break;
      }
      members.push(nx[0]);
      st = nx;
      if (++guard > 4 * n) throw new Error("analyse: the corners do not close up");
    }
    if (!closed) {
      st = [v0, prev(v0)];
      for (; ; ) {
        const nx = step(st[0], st[1]);
        if (!nx) {
          ends[0] = { e: st[1], side: st[1] === st[0] ? "start" : "end" };
          break;
        }
        members.unshift(nx[0]);
        st = nx;
        if (++guard > 8 * n) throw new Error("analyse: the corners do not close up");
      }
    }
    const total = members.reduce((s, v) => s + angles[v], 0), q = (closed ? TAU2 : Math.PI) / total, order = Math.round(q);
    if (Math.abs(q - order) > 1e-6 || order < 1) throw new Error(`analyse: corners ${members} meet with angle ${total}, not ${closed ? "2" : ""}pi / n`);
    const id = classes.length;
    for (const v of members) {
      if (cls[v] >= 0) throw new Error("analyse: a corner lies in two classes");
      cls[v] = id;
    }
    classes.push({ id, kind: closed ? "cone" : "corner", n: order, verts: members, total, ends });
  }
  const endAt = /* @__PURE__ */ new Map();
  for (const c of classes) if (c.ends) c.ends.forEach((en, k2) => endAt.set(en.e + ":" + en.side, { c, k: k2 }));
  const stars = [], seen = /* @__PURE__ */ new Set();
  for (let e0 = 0; e0 < n; e0++) {
    if (!edges[e0].mirror || seen.has(e0)) continue;
    const star = { edges: [], corners: [] };
    let e = e0, side2 = "end", guard = 0;
    do {
      seen.add(e);
      star.edges.push(e);
      const hit = endAt.get(e + ":" + side2);
      if (!hit) throw new Error("analyse: a mirror edge ends nowhere");
      if (hit.c.n > 1) star.corners.push(hit.c.id);
      const other = hit.c.ends[1 - hit.k];
      e = other.e;
      side2 = other.side === "start" ? "end" : "start";
      if (++guard > 2 * n) throw new Error("analyse: a boundary does not close");
    } while (!(e === e0 && side2 === "end"));
    stars.push(star);
  }
  const ids = "abcdefghijklmnopqrstuvwxyz";
  let k = 0;
  const letter = new Array(n).fill(null);
  const toks = edges.map((ed, i) => {
    if (ed.mirror) return "m" + i + "!";
    if (ed.to > i) {
      letter[i] = letter[ed.to] = ids[k++];
      return letter[i];
    }
    return letter[i] + (ed.rev ? "" : "-");
  });
  const word = toks.join(" ");
  const cen = census([word])[0], surface = nameOf(cen);
  if (surface.star !== stars.length) throw new Error("analyse: the two counts of boundaries disagree");
  const cones = classes.filter((c) => c.kind === "cone" && c.n > 1).sort((a, b) => b.n - a.n).map((c) => c.id);
  let cost = frac(2 * surface.o + surface.x + stars.length);
  for (const id of cones) cost = fadd(cost, PRICE.cone(classes[id].n));
  for (const s of stars) for (const id of s.corners) cost = fadd(cost, PRICE.corner(classes[id].n));
  const chi = fsub(frac(2), cost);
  const pairs = [], glides = [];
  edges.forEach((ed, i) => {
    if (ed.mirror || ed.to < i) return;
    const pr = { i, j: ed.to, rev: !!ed.rev, letter: letter[i] };
    pairs.push(pr);
    if (!ed.rev) return;
    const M = maps[i], mid = (a, b) => G.mix(a, b, 0.5);
    const far = (a, b) => G.kind === "S" ? G.dist(a, b) < Math.PI - 1e-6 : true;
    const cand = [];
    for (const p of [verts[ed.to], verts[next(ed.to)], D.at, mid(verts[ed.to], verts[next(ed.to)])]) {
      const q = apply(M, p);
      if (far(p, q)) cand.push(mid(p, q));
    }
    let best = null;
    for (let a = 0; a < cand.length; a++) for (let b = a + 1; b < cand.length; b++) {
      const d2 = G.dist(cand[a], cand[b]);
      if (!best || d2 > best.d) best = { d: d2, a: cand[a], b: cand[b] };
    }
    if (!best || best.d < 1e-6) {
      glides.push({ ...pr, seg: [verts[ed.to], verts[next(ed.to)]] });
      return;
    }
    const mj = mid(verts[ed.to], verts[next(ed.to)]), mi = mid(verts[i], verts[next(i)]);
    glides.push({ ...pr, seg: [G.foot(mj, best.a, best.b), G.foot(mi, best.a, best.b)] });
  });
  return { angles, maps, classes, cls, stars, surface, cones, cost, chi, word, pairs, glides, letter };
}
function tiles(D, A, { radius = Infinity, max: max2 = 6e3, ms = 1500 } = {}) {
  const G = D.G, n = D.n, hyper = G.kind === "H";
  const tau = 1e-3 * Math.min(1, D.clear || 1);
  const grid = /* @__PURE__ */ new Map();
  const cells = (p, flip2, wide) => {
    const out2 = [], tag = flip2 ? "f" : "d";
    if (hyper) {
      const d2 = Math.acosh(Math.max(1, p[2])), th = Math.atan2(p[1], p[0]), e2 = wide ? 3 * tau + 1e-6 : 0;
      for (let id = Math.floor((d2 - e2) * 16); id <= Math.floor((d2 + e2) * 16); id++) {
        if (id < 0) continue;
        const N = Math.max(1, Math.min(1 << 20, Math.round(16 * Math.sinh((id + 0.5) / 16)))), k = N / (2 * Math.PI), et = e2 / Math.max(0.05, Math.sinh(d2));
        const lo = Math.floor((th - et) * k), hi = Math.min(lo + N - 1, Math.floor((th + et) * k));
        for (let it = lo; it <= hi; it++) out2.push(tag + id + ":" + (it % N + N) % N);
      }
      return out2;
    }
    const Q = 64, e = wide ? 3 * tau : 0, c = [0, 1, 2].map((k) => [Math.floor((p[k] - e) * Q), Math.floor((p[k] + e) * Q)]);
    for (let x = c[0][0]; x <= c[0][1]; x++) for (let y = c[1][0]; y <= c[1][1]; y++) for (let z = c[2][0]; z <= c[2][1]; z++) out2.push(tag + x + "," + y + "," + z);
    return out2;
  };
  const known = (p, flip2) => {
    const list = grid.get(cells(p, flip2, false)[0]);
    if (list) {
      for (const q of list) if (G.dist(p, q) < tau) return true;
    }
    return false;
  };
  const put = (p, flip2) => {
    for (const key of cells(p, flip2, true)) {
      const l = grid.get(key);
      if (l) l.push(p);
      else grid.set(key, [p]);
    }
  };
  const heap = [];
  const push = (t) => {
    heap.push(t);
    for (let i = heap.length - 1; i > 0; ) {
      const up = i - 1 >> 1;
      if (heap[up].d <= heap[i].d) break;
      [heap[up], heap[i]] = [heap[i], heap[up]];
      i = up;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].d < heap[m].d) m = l;
        if (r < heap.length && heap[r].d < heap[m].d) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const turns2 = D.edges.map((e) => !!(e.mirror || e.rev)), out = [];
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  put(D.at, false);
  push({ M: I3.slice(), flip: false, d: 0 });
  while (heap.length && out.length < max2) {
    const t = pop();
    out.push(t);
    if ((out.length & 63) === 0 && typeof performance !== "undefined" && performance.now() - t0 > ms) break;
    for (let i = 0; i < n; i++) {
      const M = mul(t.M, A.maps[i]), p = apply(M, D.at), flip2 = t.flip !== turns2[i], d2 = G.dist(p, D.at);
      if (!(d2 <= radius)) continue;
      if (hyper && !(Math.abs(p[0] * p[0] + p[1] * p[1] - p[2] * p[2] + 1) <= 1e-6 * (1 + p[2] * p[2]))) continue;
      if (known(p, flip2)) continue;
      put(p, flip2);
      push({ M, flip: flip2, d: d2 });
    }
  }
  return out.sort((x, y) => x.d - y.d);
}

// standalone/two-features-two-handles/src/rigid-print.js
function strokeComma({ turn, fat, taper = 1, n = 32 }) {
  const w = (t) => fat * Math.pow(1 - t, taper), out = [], inn = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = turn * t;
    out.push([(1 + w(t)) * Math.cos(a), (1 + w(t)) * Math.sin(a)]);
    inn.push([(1 - w(t)) * Math.cos(a), (1 - w(t)) * Math.sin(a)]);
  }
  const pts = out.slice();
  pts.push(...inn.reverse());
  for (let i = 1; i < 14; i++) {
    const b = Math.PI + Math.PI * i / 14;
    pts.push([1 + fat * Math.cos(b), fat * Math.sin(b)]);
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    y0 = Math.min(y0, p[1]);
    y1 = Math.max(y1, p[1]);
  }
  const cx2 = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let far = 0;
  for (const p of pts) far = Math.max(far, Math.hypot(p[0] - cx2, p[1] - cy));
  return pts.map((p) => [(p[0] - cx2) / far, (p[1] - cy) / far]);
}
var COMMA = {
  big: strokeComma({ turn: 3.25, fat: 0.6, taper: 0.9 }),
  // curled half way round
  small: strokeComma({ turn: 1.5, fat: 0.42, taper: 0.8, n: 16 })
  // nearly straight, stout
};
function commaAt(G, c, size, turn = 0, which = "big", min2 = 2.4) {
  const T = G.translate(G.origin, c), cs = Math.cos(turn), sn = Math.sin(turn);
  return { pts: COMMA[which].map(([x, y]) => {
    const u = size * (x * cs - y * sn), v = size * (x * sn + y * cs);
    return apply(T, G.polar(Math.hypot(u, v), Math.atan2(v, u)));
  }), min: min2 };
}
var moved = (shape, M) => ({ pts: shape.pts.map((p) => apply(M, p)), min: shape.min });

// standalone/classification-of-surfaces/src/sym/catalog.js
var TAU3 = 2 * Math.PI;
var O = { t: "o" };
var S = { t: "*" };
var X = { t: "x" };
var d = (v, p) => ({ t: "d", v, p });
var all = (n, l) => new Array(n).fill(l);
var FAMILIES = {
  hemi: { make: () => hemisphere(), tokens: () => [S] },
  lune: { make: ([n]) => half([n, 1, n, 1], all(4, "m")), tokens: ([n]) => [S, d(n, 0), d(n, 0)] },
  kal: { make: (v) => half(v, all(v.length, "m")), tokens: (v) => [S, ...v.map(d)] },
  spin: { make: ([n]) => spindle(n), tokens: ([n]) => [d(n, 0), d(n, 0)] },
  rot: { make: (v) => half(v, all(v.length, "s")), tokens: (v) => v.map(d) },
  gyro1: { make: ([p]) => half([p, 2, 2], ["s", "m", "s"]), tokens: ([p]) => [d(p, 0), S] },
  gyro: { make: ([p, q]) => half([p, 2, 2 * q], ["s", "m", "s"]), tokens: ([p, q]) => [d(p, 0), S, d(q, 1)] },
  paa: { make: ([p, a]) => half([2, a, 2, p], ["m", "m", "s", "s"]), tokens: ([p, a]) => [d(p, 0), S, d(a, 1), d(a, 1)] },
  pqs: { make: ([p, q]) => half([p, q, 2, 2], ["s", "s", "m", "s"]), tokens: ([p, q]) => [d(p, 0), d(q, 1), S] },
  pqx: { make: ([p, q]) => half([p, q, 2, 2], ["s", "s", "g", "s"]), tokens: ([p, q]) => [d(p, 0), d(q, 1), X] },
  ann0: { make: () => half([2, 2, 2, 2], ["m", "s", "m", "s"]), tokens: () => [S, S] },
  ann1: { make: ([a]) => half([2 * a, 2, 2, 2], ["m", "s", "m", "s"]), tokens: ([a]) => [S, d(a, 0), S] },
  pants: { make: () => half(all(6, 2), ["m", "s", "m", "s", "m", "s"]), tokens: () => [S, S, S] },
  tor: { make: () => regular("a b a- b-", TAU3 / 4), tokens: () => [O] },
  torn: { make: ([n]) => regular("a b a- b-", TAU3 / (4 * n)), tokens: ([n]) => [O, d(n, 0)] },
  oo: { make: () => regular("a b a- b- c d c- d-", TAU3 / 8), tokens: () => [O, O] },
  klein: { make: () => regular("a a b b", TAU3 / 4), tokens: () => [X, X] },
  kleinn: { make: ([n]) => regular("a a b b", TAU3 / (4 * n)), tokens: ([n]) => [d(n, 0), X, X] },
  xxx: { make: () => regular("a a b b c c", TAU3 / 6), tokens: () => [X, X, X] },
  cm: { make: () => mirrorAndMiracle(), tokens: () => [S, X] },
  x1: { make: () => crossSphere(1), tokens: () => [X] },
  nx: { make: ([n]) => crossSphere(n), tokens: ([n]) => [d(n, 0), X] }
};
function fromText(text) {
  const s = String(text || "").trim().replace(/[∗＊]/g, "*").replace(/[×✕]/g, "x").replace(/[○◦∘]/g, "o");
  const D = (ch) => Number(ch), ex = (family, params) => ({ family, params, text: toText(FAMILIES[family].tokens(params)) });
  let m;
  if (s === "*") return ex("hemi", []);
  if (m = /^\*([2-9])\1$/.exec(s)) return ex("lune", [D(m[1])]);
  if (m = /^\*([2-9]{3,6})$/.exec(s)) return ex("kal", [...m[1]].map(D));
  if (m = /^([2-9])\1$/.exec(s)) return ex("spin", [D(m[1])]);
  if (m = /^([2-9]{3,6})$/.exec(s)) return ex("rot", [...m[1]].map(D));
  if (m = /^([2-9])\*$/.exec(s)) return ex("gyro1", [D(m[1])]);
  if (m = /^([2-9])\*([2-9])$/.exec(s)) return ex("gyro", [D(m[1]), D(m[2])]);
  if (m = /^([2-9])\*([2-9])\2$/.exec(s)) return ex("paa", [D(m[1]), D(m[2])]);
  if (m = /^([2-9])([2-9])\*$/.exec(s)) return ex("pqs", [D(m[1]), D(m[2])]);
  if (m = /^([2-9])([2-9])x$/.exec(s)) return ex("pqx", [D(m[1]), D(m[2])]);
  if (s === "**") return ex("ann0", []);
  if (m = /^\*([2-9])\*$/.exec(s)) return ex("ann1", [D(m[1])]);
  if (s === "***") return ex("pants", []);
  if (s === "o") return ex("tor", []);
  if (m = /^o([2-9])$/.exec(s)) return ex("torn", [D(m[1])]);
  if (s === "oo") return ex("oo", []);
  if (s === "xx") return ex("klein", []);
  if (m = /^([2-9])xx$/.exec(s)) return ex("kleinn", [D(m[1])]);
  if (s === "xxx") return ex("xxx", []);
  if (s === "*x") return ex("cm", []);
  if (s === "x") return ex("x1", []);
  if (m = /^([2-9])x$/.exec(s)) return ex("nx", [D(m[1])]);
  return null;
}
var toText = (tokens) => tokens.map((k) => k.t === "d" ? String(k.v) : k.t).join("");
var room = (sig) => 2 * sig.o + sig.x + sig.cones.length + sig.stars.length;
var length = (sig) => sig.o + sig.x + sig.cones.length + sig.stars.reduce((s, c) => s + 1 + c.length, 0);
var fits = (sig) => length(sig) <= 14 && room(sig) <= 12 && sig.stars.every((c) => c.length <= 6);
var EMPTY = Object.freeze({ o: 0, cones: Object.freeze([]), stars: Object.freeze([]), x: 0 });
var isEmpty = (sig) => length(sig) === 0;
function parse(text) {
  const s = String(text == null ? "" : text).trim().replace(/[∗＊]/g, "*").replace(/[×✕]/g, "x").replace(/[○◦∘]/g, "o").replace(/^1$/, "");
  const m = /^(o*)([2-9]*)((?:\*[2-9]*)*)(x*)$/.exec(s);
  if (!m) return null;
  const sig = { o: m[1].length, cones: [...m[2]].map(Number), stars: m[3] ? m[3].split("*").slice(1).map((d2) => [...d2].map(Number)) : [], x: m[4].length };
  if (sig.o && sig.x) {
    sig.x += 2 * sig.o;
    sig.o = 0;
  }
  return fits(sig) ? sig : null;
}
var textOf = (sig) => "o".repeat(sig.o) + sig.cones.join("") + sig.stars.map((c) => "*" + c.join("")).join("") + "x".repeat(sig.x);
function costOf(sig) {
  let c = frac(2 * sig.o + sig.x + sig.stars.length);
  for (const n of sig.cones) c = fadd(c, PRICE.cone(n));
  for (const st of sig.stars) for (const n of st) c = fadd(c, PRICE.corner(n));
  return c;
}
var larger = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === void 0) return 1;
    if (b[i] === void 0) return -1;
    if (a[i] !== b[i]) return b[i] - a[i];
  }
  return 0;
};
var round = (c) => c.length ? c.map((_, r) => c.slice(r).concat(c.slice(0, r))).sort(larger)[0] : [];
var lists = (a, b) => {
  for (let i = 0; i < a.length; i++) {
    const d2 = larger(a[i], b[i]);
    if (d2) return d2;
  }
  return 0;
};
function canon(sig) {
  const flip2 = (c) => c.slice().reverse(), sorted2 = (stars2) => stars2.slice().sort(larger);
  const fwd = sorted2(sig.stars.map(round)), back = sorted2(sig.stars.map((c) => round(flip2(c))));
  const each = sorted2(sig.stars.map((c) => [round(c), round(flip2(c))].sort(larger)[0]));
  const stars = sig.x > 0 || sig.stars.length <= 1 ? each : lists(fwd, back) <= 0 ? fwd : back;
  return { o: sig.o, cones: sig.cones.slice().sort((a, b) => b - a), stars, x: sig.x };
}
var BOOK = null;
function spelled(sig) {
  if (!BOOK) {
    BOOK = /* @__PURE__ */ new Map();
    for (const t of ALL) BOOK.set(textOf(canon(parse(t))), t);
  }
  const c = textOf(canon(sig));
  return BOOK.get(c) || c;
}
function domainOf(sig) {
  if (isEmpty(sig)) return trivial();
  const ex = fromText(textOf(sig)) || fromText(spelled(sig)) || fromText(textOf(canon(sig)));
  if (ex) return FAMILIES[ex.family].make(ex.params);
  if (fval(costOf(sig)) < 2) return null;
  return canonical(sig);
}
var PRESETS = [
  { group: "S", title: "On the sphere", list: ["*532", "532", "*432", "432", "*332", "332", "3*2", "*225", "225", "2*5", "*55", "55", "5*", "5x", "*", "x"] },
  { group: "E", title: "On the plane", list: ["*632", "632", "*442", "442", "4*2", "*333", "333", "3*3", "*2222", "2222", "2*22", "22*", "22x", "**", "*x", "xx", "o"] },
  { group: "H", title: "On the hyperbolic plane", list: ["*732", "732", "*642", "4*3", "*3333", "*2223", "2223", "*22222", "23x", "*3*", "***", "o2", "xxx", "oo"] }
];
var ALL = PRESETS.flatMap((g) => g.list);

// standalone/classification-of-surfaces/src/sym/motifs.js
function strokeComma2({ turn, fat, taper = 1, n = 32 }) {
  const w = (t) => fat * Math.pow(1 - t, taper), out = [], inn = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = turn * t;
    out.push([(1 + w(t)) * Math.cos(a), (1 + w(t)) * Math.sin(a)]);
    inn.push([(1 - w(t)) * Math.cos(a), (1 - w(t)) * Math.sin(a)]);
  }
  const pts = out.slice();
  pts.push(...inn.reverse());
  for (let i = 1; i < 14; i++) {
    const b = Math.PI + Math.PI * i / 14;
    pts.push([1 + fat * Math.cos(b), fat * Math.sin(b)]);
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    y0 = Math.min(y0, p[1]);
    y1 = Math.max(y1, p[1]);
  }
  const cx2 = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let far = 0;
  for (const p of pts) far = Math.max(far, Math.hypot(p[0] - cx2, p[1] - cy));
  const fit = (p) => [(p[0] - cx2) / far, (p[1] - cy) / far], tip = fit([Math.cos(turn), Math.sin(turn)]);
  return { pts: pts.map(fit), tip: Math.atan2(tip[1], tip[0]) };
}
var BIG = strokeComma2({ turn: 3.25, fat: 0.6, taper: 0.9 });
var SMALL = strokeComma2({ turn: 1.5, fat: 0.42, taper: 0.8, n: 16 });
function design(D) {
  const G = D.G, n = D.n, out = [];
  const chart = (c) => {
    const T = G.translate(G.origin, c), Ti = inv(T);
    return {
      to: (x, y) => apply(T, G.polar(Math.hypot(x, y), Math.atan2(y, x))),
      from: (p) => {
        const q = apply(Ti, p), r = G.dist(G.origin, G.norm(q)), a = Math.atan2(q[1], q[0]);
        return [r * Math.cos(a), r * Math.sin(a)];
      }
    };
  };
  const placed = (ch, unit, size, turn) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    return unit.map(([x, y]) => ch.to(size * (x * c - y * s), size * (x * s + y * c)));
  };
  const cells = (D.cells || [{ verts: D.verts, at: D.at }]).map((c) => ({ ...c, room: c.verts.length ? Math.min(...c.verts.map((v, i) => G.lineDist(c.at, v, c.verts[(i + 1) % c.verts.length]))) : n ? D.clear : 0.8, ch: chart(c.at) }));
  for (const c of cells) {
    const big = (c.twin ? 0.76 : 0.93) * c.room;
    out.push({ pts: placed(c.ch, BIG.pts, big, c.twin ? 2 : -0.6), min: 2.4 });
    const m = c.verts.length;
    for (let i = 0; i < m; i++) {
      const v = c.verts[i], a = c.verts[(i + m - 1) % m], b = c.verts[(i + 1) % m];
      if (G.angle(v, a, b) > 2.3) continue;
      const at = (t) => {
        const p = G.mix(c.at, v, t);
        return { p, room: Math.min(G.lineDist(p, a, v), G.lineDist(p, v, b)), gap: G.dist(c.at, p) - 0.97 * c.room };
      };
      let lo = 0, hi = 1;
      for (let k = 0; k < 40; k++) {
        const mid = (lo + hi) / 2, q2 = at(mid);
        if (q2.room > q2.gap) lo = mid;
        else hi = mid;
      }
      const q = at((lo + hi) / 2), r = 0.9 * Math.min(q.room, q.gap);
      if (!(r > 0.24 * c.room)) continue;
      const cq = chart(q.p), [vx, vy] = cq.from(v);
      out.push({ pts: placed(cq, SMALL.pts, r, Math.atan2(vy, vx) - SMALL.tip + (c.twin ? 0.9 : 0)), min: 11 });
    }
  }
  return out;
}

// standalone/two-features-two-handles/src/paisley.js
var apart = (G, a, b) => G.kind === "H" ? a[2] * b[2] - a[0] * b[0] - a[1] * b[1] : (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]);
function nearest(G, pts, p) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d2 = apart(G, pts[i], p);
    if (d2 < bd) {
      bd = d2;
      best = i;
    }
  }
  return best;
}
function lineOf(G, a, b) {
  const m = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const w = G.kind === "H" ? Math.sqrt(Math.max(1e-300, m[0] * m[0] + m[1] * m[1] - m[2] * m[2])) : Math.hypot(m[0], m[1]) || 1;
  return [m[0] / w, m[1] / w, m[2] / w];
}
var side = (m, p) => m[0] * p[0] + m[1] * p[1] + m[2] * p[2];
var flatOf = (G, p) => G.kind === "H" ? [p[0] / (1 + p[2]), p[1] / (1 + p[2])] : [p[0], p[1]];
var byPlace = (a, b) => Math.abs(a[1] - b[1]) > 1e-7 ? b[1] - a[1] : Math.abs(a[0] - b[0]) > 1e-7 ? a[0] - b[0] : 0;
var toDist = (G, v) => G.kind === "H" ? Math.asinh(v) : v;
var toSide = (G, d2) => G.kind === "H" ? Math.sinh(d2) : d2;
var lineGap = (G, m1, m2, on2) => G.kind === "H" ? Math.acosh(Math.max(1, Math.abs(m1[0] * m2[0] + m1[1] * m2[1] - m1[2] * m2[2]))) : Math.abs(side(m1, on2));
function partOf(G, pts, m, sgn, lap, c = 0) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], sa = sgn * (side(m, a) - c) + lap, sb = sgn * (side(m, b) - c) + lap;
    if (sa >= 0) out.push(a);
    if (sa > 0 && sb < 0 || sa < 0 && sb > 0) out.push(G.norm([(a[0] * sb - b[0] * sa) / (sb - sa), (a[1] * sb - b[1] * sa) / (sb - sa), (a[2] * sb - b[2] * sa) / (sb - sa)]));
  }
  return out;
}
var LAP = 4e-3;
var CLEAR = 0.012;
var TIGHT = 1e-3;
var TURN = 0.025;
function drawnIn(G, p, s) {
  if (s === 1) return p;
  if (G.kind !== "H") return [s * p[0], s * p[1], 1];
  const r = Math.acosh(Math.max(1, p[2])), sh = Math.sinh(r);
  if (sh < 1e-12) return p;
  const k = Math.sinh(s * r) / sh;
  return [k * p[0], k * p[1], Math.cosh(s * r)];
}
var midOf = (G, pts) => G.norm(pts.reduce((sum, p) => [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]], [0, 0, 0]).map((x) => x / pts.length));
function jointOf(G, lifts, shapes, cones, others = []) {
  const l0 = lifts[0];
  let rhoA = Infinity, rhoC = Infinity, sealA = false, sealC = false;
  for (const l of lifts.slice(1).concat(others)) {
    const v0 = toDist(G, side(l0.m, l.on)), v1 = toDist(G, side(l.m, l0.on));
    if (Math.abs(v0) < 1e-5 && Math.abs(v1) < 1e-5) continue;
    const gap = lineGap(G, l0.m, l.m, l.on) / 2;
    if (v0 > 0 && v1 > 0) rhoC = Math.min(rhoC, gap);
    else if (v0 < 0 && v1 < 0) rhoA = Math.min(rhoA, gap);
  }
  for (const c of cones) {
    const v = toDist(G, side(l0.m, c.p));
    if (Math.abs(v) < 1e-5) {
      if (c.far) sealC = true;
      else sealA = true;
    } else if (v > 0) rhoC = Math.min(rhoC, v);
    else rhoA = Math.min(rhoA, -v);
  }
  if (sealC) rhoC = 0;
  if (sealA) rhoA = 0;
  const EDGE = 1e-3, from = sealA ? 0 : -(rhoA - EDGE), to = sealC ? 0 : rhoC - EDGE;
  const raw = [];
  for (const sh of shapes) for (const l of lifts) {
    let lo = Infinity, hi = -Infinity;
    for (const q of sh.pts) {
      const d2 = side(l.m, q);
      if (d2 < lo) lo = d2;
      if (d2 > hi) hi = d2;
    }
    lo = toDist(G, lo);
    hi = toDist(G, hi);
    if (hi <= from - CLEAR || lo >= to + CLEAR) continue;
    raw.push([lo, hi]);
  }
  raw.sort((x, y) => x[0] - y[0]);
  const freeAt = (margin) => {
    const out = [];
    let at = from;
    for (const [lo, hi] of raw) {
      if (lo - margin > at) out.push([at, Math.min(lo - margin, to)]);
      if (hi + margin > at) at = hi + margin;
      if (at >= to) break;
    }
    if (at < to) out.push([at, to]);
    return out;
  };
  const sealFree = (sealA || sealC) && raw.every(([lo, hi]) => !(lo < -1e-4 && hi > 1e-4));
  const widest = (list) => list.reduce((best, g) => !best || g[1] - g[0] > best[1] - best[0] + 1e-9 ? g : best, null);
  let delta = 0, clear = true, free = [], far = null, near = null;
  for (const margin of [CLEAR, TIGHT]) {
    free = freeAt(margin);
    far = widest(free.map((g) => [Math.max(g[0], 0), g[1]]).filter((g) => g[1] - g[0] > 1e-4));
    near = widest(free.map((g) => [g[0], Math.min(g[1], 0)]).filter((g) => g[1] - g[0] > 1e-4));
    if (far || near) break;
  }
  if (sealC && sealFree) delta = 0;
  else if (far) delta = (far[0] + far[1]) / 2;
  else if (sealA && sealFree) delta = 0;
  else if (near) delta = (near[0] + near[1]) / 2;
  else {
    clear = false;
    let bestCuts = Infinity, bestDepth = Infinity;
    for (let i = 0; i <= 200; i++) {
      const d2 = from + (to - from) * i / 200;
      let cuts = 0, depth = 0;
      for (const [lo, hi] of raw) if (lo + 2 * LAP < d2 && d2 < hi - 2 * LAP) {
        cuts++;
        depth += Math.min(d2 - lo, hi - d2);
      }
      if (cuts < bestCuts || cuts === bestCuts && depth < bestDepth - 1e-9) {
        bestCuts = cuts;
        bestDepth = depth;
        delta = d2;
      }
    }
  }
  return { delta, clear, rhoA, rhoC, seal: (sealC || sealA) && delta === 0, free };
}
function createPaisley({ families, centred, GH: GH2, GE: GE2 }) {
  const cache = /* @__PURE__ */ new Map(), busy = /* @__PURE__ */ new Set();
  const NONE = [null, null, null, null];
  const stateOf = (k) => {
    const fam = families[k], perm = fam.defaultM.split("").map(Number);
    return { k, perm, orders: perm.map((c) => fam.baseOrders[c]), L: fam.defaultL, tw: fam.defaultTw, b: fam.defaultB ?? 0, tau: fam.defaultTau ?? 0, thetas: [0, 0, 0, 0] };
  };
  function frames(G, Dc, mapsC, D, A, ts, mid, reach) {
    const inv2 = G.inv || inv;
    const cones = (dom, an) => an.classes.filter((c) => c.kind === "cone" && c.n > 1).map((c) => ({ n: c.n, p: dom.verts[c.verts[0]] }));
    const theirs = cones(Dc, Dc.A), mine = cones(D, A);
    if (theirs.length < 2 || mine.length < 2) return [];
    let pair = null;
    for (let i = 0; i < theirs.length; i++) for (let j = i + 1; j < theirs.length; j++) {
      const d2 = G.dist(theirs[i].p, theirs[j].p);
      if (d2 > 1e-6 && (!pair || d2 < pair.d)) pair = { a: theirs[i], b: theirs[j], d: d2 };
    }
    if (!pair) return [];
    const far = reach + Math.max(G.dist(Dc.at, pair.a.p), G.dist(Dc.at, pair.b.p)) + 1e-3;
    const lifts = [], seen = /* @__PURE__ */ new Set();
    for (const t of ts) for (const c of mine) {
      const p = G.norm(apply(t.M, c.p)), d2 = G.dist(p, mid);
      if (d2 > far + pair.d + 1e-3) continue;
      const f = flatOf(G, p), key = c.n + ":" + Math.round(f[0] * 1e6) + ":" + Math.round(f[1] * 1e6);
      if (seen.has(key)) continue;
      seen.add(key);
      lifts.push({ n: c.n, p, near: d2 <= far });
    }
    const probe = D.verts[0], middles = ts.map((t) => apply(t.M, D.at));
    const miss = (g) => {
      const c = apply(g, D.at), i = nearest(G, middles, c);
      return i < 0 ? Infinity : Math.max(G.dist(middles[i], c), G.dist(apply(ts[i].M, probe), apply(g, probe)));
    };
    const want = G.kind === "H" ? Math.cosh(pair.d) : pair.d * pair.d, slack = 2e-4 * (G.kind === "H" ? Math.sinh(pair.d) : 2 * pair.d) + 1e-12;
    const out = [];
    for (const [u1, u2] of [[pair.a, pair.b], [pair.b, pair.a]]) {
      for (const w1 of lifts) {
        if (!w1.near || w1.n !== u1.n) continue;
        for (const w2 of lifts) {
          if (w2.n !== u2.n || Math.abs(apart(G, w1.p, w2.p) - want) > slack) continue;
          const F = G.fit(u1.p, u2.p, w1.p, w2.p, false), at = apply(F, Dc.at), corner = apply(F, Dc.verts[0]);
          if (G.dist(at, mid) > reach) continue;
          if (out.some((c) => G.dist(c.at, at) < 1e-6 && G.dist(c.corner, corner) < 1e-6)) continue;
          const Fi = inv2(F);
          let worst = 0;
          for (let e = 0; e < Dc.n && worst < 1e-3; e++) worst = Math.max(worst, miss(mul(F, mul(mapsC[e], Fi))));
          if (worst < 1e-3) out.push({ F, worst, at, corner });
        }
      }
    }
    return out;
  }
  function make(k) {
    const fam = families[k], G = fam.kind === "E" ? GE2 : GH2, st = stateOf(k);
    const inv2 = G.inv || inv;
    const probePts = [G.origin, G.polar(0.5, 0), G.polar(0.5, Math.PI / 2)];
    const probe = { theta: 0, shapes: [{ pts: probePts, min: 0 }] };
    const base = centred(st, [probe, probe, probe, probe]);
    const { D, A } = base;
    const frame = new Array(4).fill(null);
    base.shapes.forEach((sh, i) => {
      frame[i] = G.frame(sh.pts[0], sh.pts[1]);
    });
    const ts = tiles(D, A, { radius: fam.kind === "E" ? 9 : 9.5, max: 3e3, ms: 6e4 });
    let shapes = null, view = null, exact = false;
    const sig = parse(k), D0 = sig ? domainOf(sig) : null;
    if (D0 && D0.G.kind === G.kind && D0.n) {
      const A0 = analyse(D0), z = G.kind === "E" ? Math.sqrt(Math.abs(G.area(D.verts)) / Math.abs(G.area(D0.verts))) : 1;
      const Z = [z, 0, 0, 0, z, 0, 0, 0, 1], Zi = [1 / z, 0, 0, 0, 1 / z, 0, 0, 0, 1], grow = (p) => z === 1 ? p : apply(Z, p);
      const Dc = { G, n: D0.n, verts: D0.verts.map(grow), at: grow(D0.at), A: A0 };
      const mapsC = A0.maps.map((M) => z === 1 ? M : mul(Z, mul(M, Zi)));
      const same = Math.abs(Math.abs(G.area(Dc.verts)) - Math.abs(G.area(D.verts))) < 1e-4;
      const pA = base.home[0], pB = base.home[1], reach0 = Math.max(...Dc.verts.map((v) => G.dist(v, Dc.at)));
      const found = same ? frames(G, Dc, mapsC, D, A, ts, G.mix(pA, pB, 0.5), reach0 + 0.8) : [];
      let best = null;
      for (const c of found) {
        const V = mul(G.translate(Dc.at, G.origin), inv2(c.F)), a = apply(V, pA), b = apply(V, pB);
        const fa = flatOf(G, a), fb = flatOf(G, b), mid = flatOf(G, G.mix(a, b, 0.5));
        const tilt = Math.abs(Math.atan2(fb[1] - fa[1], fb[0] - fa[0]));
        const score = G.dist(G.mix(a, b, 0.5), G.origin) + 0.25 * tilt + 20 * c.worst;
        if (!best || score < best.score - 1e-7 || Math.abs(score - best.score) <= 1e-7 && byPlace(mid, best.mid) < 0) best = { score, F: c.F, V, mid };
      }
      if (best) {
        shapes = design(D0).map((sh) => ({ pts: sh.pts.map((p) => G.norm(apply(best.F, grow(p)))), min: sh.min }));
        view = G.fix ? G.fix(best.V, 1) : best.V;
        exact = true;
      }
    }
    if (!shapes) shapes = design(D).map((sh) => ({ pts: sh.pts.slice(), min: sh.min }));
    const tied = tie(G, fam, st.perm, base, frame, ts, shapes, null);
    const print = { k, perm: st.perm.slice(), twBase: st.tw, fit: tied.fit, specs: tied.specs };
    return { specs: tied.specs, print, view, exact, tied: tied.tied, count: shapes.length, split: tied.parts > shapes.length, joint: tied.joint };
  }
  function retie(state, pr) {
    const fam = families[state.k], G = fam.kind === "E" ? GE2 : GH2;
    const probePts = [G.origin, G.polar(0.5, 0), G.polar(0.5, Math.PI / 2)];
    const base = centred(state, [0, 1, 2, 3].map((f) => ({ theta: state.thetas[f] || 0, shapes: [{ pts: probePts, min: 0 }] })));
    const frame = base.shapes.map((sh) => G.frame(sh.pts[0], sh.pts[1]));
    const ts = tiles(base.D, base.A, { radius: fam.kind === "E" ? 9 : 9.5, max: 3e3, ms: 6e4 });
    const shown = centred(state, specsAt(pr, state) || pr.specs).shapes.map((sh) => ({ pts: sh.pts, min: sh.min }));
    const tied = tie(G, fam, state.perm, base, frame, ts, shown, state.thetas);
    return { k: state.k, perm: state.perm.slice(), twBase: state.tw, fit: tied.fit, specs: tied.specs, joint: tied.joint, tied: tied.tied };
  }
  function scaleAt(pr, state) {
    if (!pr || !(pr.fit < 1) || pr.perm.join("") !== state.perm.join("")) return 1;
    let d2 = Math.abs(state.tw - pr.twBase);
    d2 = Math.min(d2, Math.abs(1 - d2));
    const x = Math.min(1, d2 / TURN);
    return pr.fit + (1 - pr.fit) * (1 - x) * (1 - x);
  }
  function specsAt(pr, state) {
    if (!pr) return null;
    const sc = scaleAt(pr, state);
    if (sc === 1) return pr.specs;
    const G = families[state.k].kind === "E" ? GE2 : GH2;
    return pr.specs.map((sp) => sp && { theta: sp.theta, shapes: sp.shapes.map((sh) => ({ pts: sh.pts.map((q) => drawnIn(G, q, sc)), min: sh.min })) });
  }
  function liftsOf(G, model, ts, coneSlots, reach) {
    const [a0, b0] = model.cutSeg, out = [], seen = /* @__PURE__ */ new Set(), lim = toSide(G, reach);
    const put = (M) => {
      const a = M ? apply(M, a0) : a0, b = M ? apply(M, b0) : b0;
      let m = lineOf(G, a, b);
      if (M && Math.abs(side(m, G.origin)) > lim) return;
      let s = 0;
      for (const slot of coneSlots) {
        const h = model.home[slot], v = side(m, M ? apply(M, h) : h);
        s += slot < 2 ? -v : v;
      }
      if (s < 0) m = [-m[0], -m[1], -m[2]];
      const key = Math.round(m[0] * 1e5) + ":" + Math.round(m[1] * 1e5) + ":" + Math.round(m[2] * 1e5);
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ m, on: G.mix(a, b, 0.5) });
    };
    put(null);
    for (const t of ts) put(t.M);
    return out;
  }
  function tie(G, fam, perm, model, frame, ts, shapes, thetas) {
    const inv2 = G.inv || inv;
    const coneFeats = [0, 1, 2, 3].filter((f) => fam.baseOrders[f] > 1);
    const homes = coneFeats.map((f) => {
      const slot = perm.indexOf(f), p = model.home[slot];
      return { f, far: slot >= 2, copies: ts.map((t) => apply(t.M, p)) };
    });
    const lifts = model.cutSeg && coneFeats.length ? liftsOf(G, model, ts, coneFeats.map((f) => perm.indexOf(f)), G.kind === "E" ? 8 : 6) : [];
    const cones = [];
    for (const h of homes) for (const p of h.copies) cones.push({ p, far: h.far });
    const together = (x, q, c) => {
      for (const l of lifts) {
        const u = side(l.m, q) - c;
        if (Math.abs(u) < 1e-7 || (side(l.m, x) - c) * u < 0) return false;
      }
      return true;
    };
    const assign = (parts, c) => {
      for (const pc of parts) pc.mid = midOf(G, pc.pts);
      parts.sort((x, y) => x.j - y.j || byPlace(flatOf(G, x.mid), flatOf(G, y.mid)));
      const has = [0, 0, 0, 0], out2 = [];
      for (const pc of parts) {
        const mid = pc.mid, near = [], any = [];
        for (const h of homes) {
          const order = h.copies.map((q, i) => [apart(G, q, mid), i]).sort((x, y) => Math.abs(x[0] - y[0]) > 1e-9 * Math.max(1, Math.abs(x[0])) ? x[0] - y[0] : byPlace(flatOf(G, h.copies[x[1]]), flatOf(G, h.copies[y[1]])) || x[1] - y[1]);
          if (order.length) any.push({ d: G.dist(h.copies[order[0][1]], mid), f: h.f, i: order[0][1], q: h.copies[order[0][1]] });
          for (let j = 0; j < Math.min(order.length, 60); j++) {
            const i = order[j][1];
            if (together(mid, h.copies[i], c)) {
              near.push({ d: G.dist(h.copies[i], mid), f: h.f, i, q: h.copies[i] });
              break;
            }
          }
        }
        const pool = near.length ? near : any;
        if (!pool.length) continue;
        const dmin = Math.min(...pool.map((x) => x.d));
        const cands = pool.filter((x) => x.d <= 1.125 * dmin + 1e-6);
        cands.sort((x, y) => has[x.f] - has[y.f] || (Math.abs(x.d - y.d) > 1e-6 ? x.d - y.d : x.f - y.f));
        const pick = cands[0];
        has[pick.f]++;
        const fwd = mul(ts[pick.i].M, frame[pick.f]);
        out2.push({ pc, f: pick.f, q: pick.q, fwd, back: inv2(fwd) });
      }
      return out2;
    };
    const whole = () => shapes.map((sh, j) => ({ pts: sh.pts, min: sh.min, j }));
    let joint = lifts.length ? jointOf(G, lifts, shapes, cones) : { delta: 0, clear: true, rhoA: 0, rhoC: 0, seal: false, free: [] };
    let ties = null, fit = 1;
    if (joint.clear) ties = assign(whole(), toSide(G, joint.delta));
    else {
      const loose = assign(whole(), toSide(G, joint.delta));
      const drawn = (sc) => loose.map((t) => ({ pts: t.pc.pts.map((q) => G.norm(apply(t.fwd, drawnIn(G, G.norm(apply(t.back, q)), sc)))), min: t.pc.min }));
      const fits2 = (sc) => {
        const sh = drawn(sc), j = jointOf(G, lifts, sh, cones);
        if (!j.clear) return null;
        const c = toSide(G, j.delta);
        for (let i = 0; i < sh.length; i++) if (!together(midOf(G, sh[i].pts), loose[i].q, c)) return null;
        return j;
      };
      let lo = 0, hi = 0, found = null;
      for (let sc = 0.96; sc >= 0.34 && !found; sc -= 0.04) {
        const j = fits2(sc);
        if (j) {
          found = j;
          lo = sc;
          hi = sc + 0.04;
        }
      }
      if (found) {
        for (let it = 0; it < 6; it++) {
          const mid = (lo + hi) / 2, j = fits2(mid);
          if (j) {
            lo = mid;
            found = j;
          } else hi = mid;
        }
        fit = lo * 0.985;
        joint = { ...fits2(fit) || found, clear: true, fitted: true };
        ties = loose;
      }
    }
    if (!ties) {
      const c = toSide(G, joint.delta);
      let parts = whole();
      for (const l of lifts) {
        let crossed = false;
        for (const pc of parts) {
          let lo = Infinity, hi = -Infinity;
          for (const p of pc.pts) {
            const d2 = side(l.m, p) - c;
            if (d2 < lo) lo = d2;
            if (d2 > hi) hi = d2;
          }
          pc.lo = lo;
          pc.hi = hi;
          if (lo < -2 * LAP && hi > 2 * LAP) crossed = true;
        }
        if (!crossed) continue;
        const next = [];
        for (const pc of parts) {
          if (!(pc.lo < -2 * LAP && pc.hi > 2 * LAP)) {
            next.push(pc);
            continue;
          }
          for (const sgn of [1, -1]) {
            const pts = partOf(G, pc.pts, l.m, sgn, LAP, c);
            if (pts.length >= 3) next.push({ pts, min: pc.min, j: pc.j });
          }
        }
        parts = next;
      }
      ties = assign(parts, c);
    }
    const out = [null, null, null, null], tied = [];
    for (const f of coneFeats) out[f] = { theta: thetas ? thetas[f] || 0 : 0, shapes: [] };
    for (const t of ties) {
      out[t.f].shapes.push({ pts: t.pc.pts.map((q) => G.norm(apply(t.back, q))), min: t.pc.min });
      tied.push(t.f);
    }
    return { specs: out, tied, parts: ties.length, joint, fit };
  }
  const get = (k) => {
    if (cache.has(k)) return cache.get(k);
    if (busy.has(k)) return null;
    busy.add(k);
    let made = null;
    try {
      made = make(k);
    } catch (err) {
      made = { specs: NONE, print: null, view: null, exact: false, tied: [], count: 0, split: false, joint: null, error: String(err && err.message) };
    }
    busy.delete(k);
    cache.set(k, made);
    return made;
  };
  return {
    specs: (k) => {
      const m = get(k);
      return m ? m.specs : NONE;
    },
    view: (k) => {
      const m = get(k);
      return m && m.view ? m.view.slice() : null;
    },
    info: (k) => {
      const m = get(k);
      return m ? { exact: m.exact, shapes: m.count, split: m.split, joint: m.joint && { delta: m.joint.delta, clear: m.joint.clear, seal: !!m.joint.seal, fitted: !!m.joint.fitted, rhoA: m.joint.rhoA, rhoC: m.joint.rhoC }, fit: m.print ? m.print.fit : 1, tied: m.tied.slice(), error: m.error || null } : null;
    },
    /** The print of a family at its default numbers: { k, perm, twBase, fit, specs }; null while it is being made. */
    print: (k) => {
      const m = get(k);
      return m ? m.print : null;
    },
    retie,
    specsAt,
    scaleAt
  };
}

// standalone/two-features-two-handles/src/multi.js
var TAU4 = 2 * Math.PI;
function multiSpec(sig) {
  if (!sig || sig.o || sig.x || sig.stars.length) return null;
  const n = sig.cones.length;
  if (n !== 5 && n !== 6) return null;
  const orders = sig.cones.slice(), pairs = [[0, 1], [2, 3]];
  if (n === 6) pairs.push([4, 5]);
  return { k: orders.join(""), label: orders.join(""), mode: "multi", kind: "H", orders, pairs, single: n === 5 ? 4 : null, featLabels: orders.map(String) };
}
function createMulti({ GH: GH2, psu }) {
  const G = GH2, inv2 = G.inv;
  const O2 = G.origin;
  const at = (F, u, v) => {
    const p = apply(G.translate(O2, G.polar(Math.abs(u), u >= 0 ? 0 : Math.PI)), G.polar(Math.abs(v), v >= 0 ? -Math.PI / 2 : Math.PI / 2));
    return F ? G.norm(apply(F, p)) : p;
  };
  const across = (F, u) => G.reflect(at(F, u, 0), at(F, u, 1));
  const lineGap2 = (a0, a1, b0, b1) => {
    const Fa = G.frame(a0, a1), Fb = G.frame(b0, b1);
    return Math.acosh(Math.max(1, Math.abs(Fa[1] * Fb[1] + Fa[4] * Fb[4] - Fa[7] * Fb[7])));
  };
  const half2 = (L) => ({ c: Math.cosh(L / 2), s: Math.sinh(L / 2) });
  function defaults(orders) {
    const n = orders.length, P = inscribed(orders), V = P.verts, m = n === 6 ? 3 : 2;
    const sideOf = (j) => [V[(j % n + n) % n], V[((j + 1) % n + n) % n]];
    const L = [];
    for (let i = 0; i < m; i++) {
      const [a0, a1] = sideOf(2 * i - 1), [b0, b1] = sideOf(2 * i + 1);
      L.push(2 * lineGap2(a0, a1, b0, b1));
    }
    return { L, tw: L.map(() => 0), corners: V };
  }
  function build(orders, L, tw) {
    const n = orders.length, six = n === 6;
    const h1 = half2(L[0]), h2 = half2(L[1]);
    const c3 = six ? Math.cosh(L[2] / 2) : Math.cos(Math.PI / orders[4]);
    const d12 = Math.acosh((h1.c * h2.c + c3) / (h1.s * h2.s));
    const F1 = I3.slice(), F2raw = G.translate(O2, at(null, 0, d12));
    const F2 = mul(F2raw, [-1, 0, 0, 0, -1, 0, 0, 0, 1]);
    const s12 = G.reflect(O2, at(null, 0, 1)), s13 = across(F1, L[0] / 2), s23 = across(F2, -L[1] / 2);
    const T1 = mul(s13, s12), T2 = mul(s12, s23), T3 = mul(s23, s13);
    const cuts = [
      { F: F1, L: L[0], T: T1, sign: -1, refA: L[0] / 2, refB: 0 },
      { F: F2, L: L[1], T: T2, sign: -1, refA: 0, refB: -L[1] / 2 }
    ];
    const hex = [O2, at(null, L[0] / 2, 0)];
    let E = null;
    if (six) {
      const h3 = half2(L[2]);
      const d13 = Math.acosh((h1.c * h3.c + h2.c) / (h1.s * h3.s)), d23 = Math.acosh((h2.c * h3.c + h1.c) / (h2.s * h3.s));
      const f13 = at(F1, L[0] / 2, d13), f23 = at(F2, -L[1] / 2, d23);
      hex.push(f13, f23);
    } else {
      const th = Math.PI / orders[4], hE = Math.asinh((h2.c + h1.c * Math.cos(th)) / (h1.s * Math.sin(th)));
      E = at(F1, L[0] / 2, hE);
      hex.push(E);
    }
    hex.push(at(F2, -L[1] / 2, 0), at(null, 0, d12));
    const heart = G.norm(hex.reduce((sum, q) => [sum[0] + q[0], sum[1] + q[1], sum[2] + q[2]], [0, 0, 0]));
    if (six) {
      const F3 = G.frame(hex[2], hex[3]), m3 = lineOf(G, hex[2], hex[3]);
      cuts.push({ F: F3, L: L[2], T: T3, sign: side(m3, at(F3, L[2] / 4, 0.5)) * side(m3, heart) > 0 ? -1 : 1, refA: L[2] / 2, refB: 0 });
    }
    const cones = [], gens = [], order = [];
    cuts.forEach((cut, i) => {
      const p = orders[2 * i], q = orders[2 * i + 1], al = Math.PI / p, be = Math.PI / q, lam = half2(cut.L);
      const hA = Math.asinh((Math.cos(be) + Math.cos(al) * lam.c) / (Math.sin(al) * lam.s));
      const hB = Math.asinh((Math.cos(al) + Math.cos(be) * lam.c) / (Math.sin(be) * lam.s));
      const shift = (tw[i] || 0) * cut.L, mid = (cut.refA + cut.refB) / 2;
      let uA = cut.refA + shift, uB = cut.refB + shift, lead = true;
      for (const k of [-1, 0, 1]) for (const ahead of [true, false]) {
        const cA = cut.refA + shift + k * cut.L - (ahead ? 0 : cut.L), cB = cut.refB + shift + k * cut.L;
        if (Math.abs((cA + cB) / 2 - mid) < Math.abs((uA + uB) / 2 - mid) - 1e-12) {
          uA = cA;
          uB = cB;
          lead = ahead;
        }
      }
      const A = at(cut.F, uA, cut.sign * hA), B = at(cut.F, uB, cut.sign * hB);
      const m = G.dist(A, B) > 1e-9 ? G.reflect(A, B) : G.reflect(at(cut.F, 0, 0), at(cut.F, 1, 0));
      const a = across(cut.F, uA), b = across(cut.F, uB);
      cones.push(A, B);
      if (lead) {
        gens.push(mul(a, m), mul(m, b));
        order.push(2 * i, 2 * i + 1);
      } else {
        gens.push(mul(m, a), mul(b, m));
        order.push(2 * i + 1, 2 * i);
      }
      cut.A = A;
      cut.B = B;
      cut.hA = hA;
      cut.hB = hB;
      cut.shift = shift;
      cut.seg = [at(cut.F, -cut.L / 2, 0), at(cut.F, cut.L / 2, 0)];
    });
    if (!six) {
      cones.push(E);
      gens.push(T3);
      order.push(4);
    }
    const sense = gens.map((g, i) => {
      const probe = apply(G.translate(O2, cones[i]), G.polar(0.7, 0.3)), got = apply(g, probe), ang2 = TAU4 / orders[i];
      return G.dist(got, apply(G.rotate(cones[i], ang2), probe)) <= G.dist(got, apply(G.rotate(cones[i], -ang2), probe)) ? 1 : -1;
    });
    return { cones, gens, order, sense, cuts, E, d12, hex, Y: heart, core: at(null, 0, d12 / 2) };
  }
  function dirichlet(built, orders, base, area) {
    const B = G.translate(base, O2), Bi = inv2(B);
    const steps = [];
    built.cones.forEach((c, i) => {
      const g = psu.rotate(G.norm(apply(B, c)), built.sense[i] * TAU4 / orders[i]);
      steps.push(g, psu.inv(g));
    });
    const landing = (g) => [2 * (g[0] * g[2] - g[1] * g[3]), 2 * (g[0] * g[3] + g[1] * g[2]), g[0] * g[0] + g[1] * g[1] + g[2] * g[2] + g[3] * g[3]];
    let poly = [[-1, -1, null], [1, -1, null], [1, 1, null], [-1, 1, null]], rho = Infinity;
    const NEAR = 1e-11, STILL = Math.cosh(0.01);
    const FAR = Math.cosh(12);
    const same = (u, w) => Math.abs(u[0] - w[0]) + Math.abs(u[1] - w[1]) < 1e-6 * (1 + w[2]);
    const corners = () => poly.map((q, k) => {
      const f = poly[(k + poly.length - 1) % poly.length][2].w, g = q[2].w;
      const a = [f[0], f[1], f[2] - 1], b = [g[0], g[1], g[2] - 1];
      const v = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])];
      return G.norm(v[2] < 0 ? [-v[0], -v[1], -v[2]] : v);
    });
    const measure = () => {
      const closed = poly.length >= 3 && poly.every((q) => q[2]) && poly.every((q) => q[0] * q[0] + q[1] * q[1] < 0.99999999);
      if (!closed) {
        rho = Infinity;
        return null;
      }
      const all2 = corners(), V = all2.filter((v, k) => G.dist(v, all2[(k + 1) % all2.length]) > 1e-7);
      if (V.length < 3) {
        rho = Infinity;
        return null;
      }
      rho = Math.cosh(2 * Math.max(...V.map((v) => Math.acosh(Math.max(1, v[2])))) + 0.5);
      return G.area(V);
    };
    const tol = 1e-5 * Math.max(1, area);
    const meet = (g) => {
      const w = landing(g);
      if (!(w[2] > STILL) || w[2] > Math.min(rho, FAR)) return false;
      if (poly.some((q) => q[2] && same(q[2].w, w))) return false;
      const nrm = Math.hypot(w[0], w[1]) || 1, val = (q) => (w[0] * q[0] + w[1] * q[1] - (w[2] - 1)) / nrm;
      const vals = poly.map(val);
      if (vals.every((v) => v <= NEAR)) return false;
      const el = { g, w }, out = [], before = poly, rhoBefore = rho;
      for (let k = 0; k < poly.length; k++) {
        const q = poly[k], r = poly[(k + 1) % poly.length], vq = vals[k], vr = vals[(k + 1) % poly.length];
        if (vq <= NEAR) out.push(q);
        if (vq <= NEAR !== vr <= NEAR) {
          const t = vq / (vq - vr), hit = [q[0] + t * (r[0] - q[0]), q[1] + t * (r[1] - q[1])];
          out.push(vq <= NEAR ? [hit[0], hit[1], el] : [hit[0], hit[1], q[2]]);
        }
      }
      poly = out;
      const got = measure();
      if (out.length < 3 || got !== null && got < area - tol) {
        poly = before;
        rho = rhoBefore;
        return false;
      }
      return true;
    };
    const ringOf = () => {
      const V = corners();
      let ring2 = poly.map((q, k) => ({ p: V[k], f: q[2] }));
      ring2 = ring2.filter((c, k) => G.dist(c.p, ring2[(k + 1) % ring2.length].p) > 1e-6);
      return ring2;
    };
    const partnered = (ring2) => ring2.map((c) => {
      const wi = landing(psu.inv(c.f.g));
      return same(c.f.w, wi) || ring2.some((o) => o !== c && same(o.f.w, wi));
    });
    for (const st of steps) meet(st);
    const round2 = (deep2 = 2) => {
      const owners = [...new Set(poly.map((q) => q[2]).filter(Boolean))].map((f) => f.g), wide = [...owners, ...steps];
      let changed = false;
      for (const x of owners) if (meet(psu.inv(x))) changed = true;
      const words = (g, left) => {
        for (const y of wide) {
          const h = psu.mul(g, y);
          if (left > 1) words(h, left - 1);
          else if (meet(h)) changed = true;
        }
      };
      for (const x of wide) words(x, deep2 - 1);
      return changed;
    };
    const right = () => {
      const got = measure();
      return got !== null && Math.abs(got - area) <= tol;
    };
    let ok = right(), deep = 2;
    for (let k = 0; k < 24 && !ok; k++) {
      if (round2(deep)) {
        deep = 2;
        ok = right();
      } else if (deep < 4) deep++;
      else break;
    }
    if (!ok) throw new Error("multi: the tile did not close");
    round2();
    let ring = ringOf();
    for (let pass = 0; pass < 6; pass++) {
      const has = partnered(ring);
      if (has.every(Boolean)) break;
      if (ring.some((c, k) => !has[k] && G.dist(c.p, ring[(k + 1) % ring.length].p) > 0.02)) throw new Error("multi: an edge of the tile has no partner");
      ring = ring.filter((c, k) => has[k]);
    }
    const verts = [], labels = [], maps = [], own = { at: O2, verts: [], maps: [], maps2: [] };
    const carry = (f) => G.fix(mul(Bi, mul(psu.toSO21(f.g), B)), 1);
    const put = (p, f, lab) => {
      verts.push(G.norm(apply(Bi, p)));
      maps.push(carry(f));
      labels.push(lab);
      own.verts.push(p);
      own.maps.push(psu.toSO21(f.g));
      own.maps2.push(f.g);
    };
    for (const c of ring) {
      const f = c.f, wi = landing(psu.inv(f.g));
      if (same(f.w, wi)) {
        put(c.p, f, { f, half: 0 });
        put(G.mix(O2, f.w, 0.5), f, { f, half: 1 });
      } else put(c.p, f, { f, wi, half: -1 });
    }
    const edges = labels.map((l, i) => {
      if (l.half === 0) return { to: i + 1, rev: false };
      if (l.half === 1) return { to: i - 1, rev: false };
      const j = labels.findIndex((o) => o.half === -1 && same(o.f.w, l.wi));
      if (j < 0) throw new Error("multi: an edge of the tile has no partner");
      return { to: j, rev: false };
    });
    const D = makeDomain(G, verts, edges, { at: base });
    own.edges = edges;
    const A = { maps, stars: [], glides: [], pairs: [], letter: [], classes: [], cls: new Array(verts.length).fill(-1) };
    own.coneMaps = [];
    built.cones.forEach((c, f) => {
      const { p, M } = intoOwnWith(own, G.norm(apply(B, c)));
      let best = 0, bd = Infinity;
      own.verts.forEach((v, i) => {
        const dd = chord(v, p);
        if (dd < bd) {
          bd = dd;
          best = i;
        }
      });
      A.classes.push({ id: f, kind: "cone", n: orders[f], verts: [best], off: bd });
      A.cls[best] = f;
      own.coneMaps.push(M);
    });
    return { D, A, own };
  }
  const chord = (p, q) => {
    const x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2];
    return Math.sqrt(Math.max(0, x * x + y * y - z * z));
  };
  function intoOwnWith(own, p) {
    const near = own.maps.map((M) => apply(M, O2));
    let g = [1, 0, 0, 0, 0];
    for (let guard = 0; guard < 200; guard++) {
      let best = -1, bd = G.dist(p, O2) - 1e-9;
      for (let i = 0; i < near.length; i++) {
        const d2 = G.dist(p, near[i]);
        if (d2 < bd) {
          bd = d2;
          best = i;
        }
      }
      if (best < 0) break;
      g = psu.mul(psu.inv(own.maps2[best]), g);
      p = G.norm(apply(inv2(own.maps[best]), p));
    }
    return { p, M: psu.toSO21(g) };
  }
  const areaOf = (orders) => TAU4 * (orders.reduce((s, n) => s + 1 - 1 / n, 0) - 2);
  const pairOf = (f, n) => n === 5 && f === 4 ? -1 : f >> 1;
  const frameOf = (b, f) => pairOf(f, b.cones.length) < 0 ? G.frame(b.cones[f], at(null, b.cuts[0].L / 2, 0)) : G.frame(b.cones[f], b.cones[f ^ 1]);
  function tie(orders, b, shapes) {
    const n = orders.length, { D, A } = dirichlet(b, orders, b.Y, areaOf(orders));
    const ts = tiles(D, A, { radius: 9, max: 2500, ms: 6e4 });
    const lim = toSide(G, 7);
    const liftsOf = (cut) => {
      const out = [], seen = /* @__PURE__ */ new Set(), inner = at(cut.F, 0, cut.sign);
      const put = (M) => {
        const p0 = M ? apply(M, cut.seg[0]) : cut.seg[0], p1 = M ? apply(M, cut.seg[1]) : cut.seg[1];
        let m = lineOf(G, p0, p1);
        if (M && Math.abs(side(m, b.core)) > lim) return;
        if (side(m, M ? apply(M, inner) : inner) > 0) m = [-m[0], -m[1], -m[2]];
        const key = Math.round(m[0] * 1e5) + ":" + Math.round(m[1] * 1e5) + ":" + Math.round(m[2] * 1e5);
        if (seen.has(key)) return;
        seen.add(key);
        out.push({ m, on: G.mix(p0, p1, 0.5) });
      };
      put(null);
      for (const t of ts) put(t.M);
      return out;
    };
    const lifts = b.cuts.map(liftsOf);
    const copies = b.cones.map((c) => ts.map((t) => apply(t.M, c)));
    const jointsFor = (sh) => b.cuts.map((cut, i) => {
      const cones = [];
      copies.forEach((list, f) => {
        for (const p of list) cones.push({ p, far: pairOf(f, n) !== i });
      });
      return jointOf(G, lifts[i], sh, cones, lifts.flatMap((l, j) => j === i ? [] : l));
    });
    const assign = (sh, joints2) => {
      const cs = joints2.map((j) => toSide(G, j.delta));
      const together = (x, q) => {
        for (let i = 0; i < lifts.length; i++) for (const l of lifts[i]) {
          const u = side(l.m, q) - cs[i];
          if (Math.abs(u) < 1e-7 || (side(l.m, x) - cs[i]) * u < 0) return false;
        }
        return true;
      };
      const firstIn = (x, list, make) => {
        const order = list.map((q, k) => [G.dist(q, x), k]).sort((u, v) => Math.abs(u[0] - v[0]) > 1e-9 ? u[0] - v[0] : byPlace(flatOf(G, list[u[1]]), flatOf(G, list[v[1]])) || u[1] - v[1]);
        for (let j = 0; j < Math.min(order.length, 60); j++) {
          const k = order[j][1];
          if (together(x, list[k])) return make(k, order[j][0]);
        }
        return null;
      };
      const cores = ts.map((t) => apply(t.M, b.core));
      return sh.map((one) => {
        const x = midOf(G, one.pts);
        let pick = null;
        copies.forEach((list, f) => {
          const c = firstIn(x, list, (k, d2) => ({ f, q: list[k], d: d2, fwd: mul(ts[k].M, frameOf(b, f)) }));
          if (c && (!pick || c.d < pick.d - 1e-9)) pick = c;
        });
        if (!pick) pick = firstIn(x, cores, (k, d2) => ({ f: -1, q: cores[k], d: d2, fwd: ts[k].M }));
        return pick && { f: pick.f, q: pick.q, fwd: pick.fwd, back: inv2(pick.fwd) };
      });
    };
    let joints = jointsFor(shapes), ties = assign(shapes, joints), fit = 1;
    if (!joints.every((j) => j.clear) && ties.every(Boolean)) {
      const mids = shapes.map((sh) => midOf(G, sh.pts));
      const drawn = (sc) => shapes.map((sh, k) => {
        const t = ties[k];
        if (t.f >= 0) return { pts: sh.pts.map((q) => G.norm(apply(t.fwd, drawnIn(G, G.norm(apply(t.back, q)), sc)))), min: sh.min };
        const to = G.translate(mids[k], O2), from = inv2(to);
        return { pts: sh.pts.map((q) => G.norm(apply(from, drawnIn(G, G.norm(apply(to, q)), sc)))), min: sh.min };
      });
      const fits2 = (sc) => {
        const sh = drawn(sc), js = jointsFor(sh);
        if (!js.every((j) => j.clear)) return null;
        const as = assign(sh, js);
        return as.every((a2, k) => a2 && a2.f === ties[k].f && G.dist(a2.q, ties[k].q) < 1e-6) ? js : null;
      };
      let lo = 0, hi = 0, found = null;
      for (let sc = 0.96; sc >= 0.34 && !found; sc -= 0.04) {
        const js = fits2(sc);
        if (js) {
          found = js;
          lo = sc;
          hi = sc + 0.04;
        }
      }
      if (found) {
        for (let it = 0; it < 6; it++) {
          const mid = (lo + hi) / 2, js = fits2(mid);
          if (js) {
            lo = mid;
            found = js;
          } else hi = mid;
        }
        fit = lo * 0.985;
        joints = fits2(fit) || found;
      }
    }
    const anchors = b.cones.map(() => []), middle = [];
    shapes.forEach((sh, k) => {
      const t = ties[k];
      if (!t) return;
      const local = { pts: sh.pts.map((q) => G.norm(apply(t.back, q))), min: sh.min };
      if (t.f >= 0) anchors[t.f].push(local);
      else middle.push({ ...local, mid: G.norm(apply(t.back, midOf(G, sh.pts))) });
    });
    return { anchors, middle, joints: joints.map((j) => ({ delta: j.delta, clear: j.clear, seal: !!j.seal })), fit, tied: ties.map((t) => t ? t.f : null) };
  }
  const prints = /* @__PURE__ */ new Map();
  function printOf(orders) {
    const key = orders.join("");
    if (prints.has(key)) return prints.get(key);
    const d2 = defaults(orders), b = build(orders, d2.L, d2.tw);
    const D0 = domainOf({ o: 0, x: 0, cones: orders.slice(), stars: [] });
    const M0 = G.fit(d2.corners[0], d2.corners[1], b.cones[0], b.cones[1], false);
    const off = Math.max(...d2.corners.map((c, i) => G.dist(apply(M0, c), b.cones[i])));
    const shapes = design(D0).map((sh) => ({ pts: sh.pts.map((q) => G.norm(apply(M0, q))), min: sh.min }));
    const tied = tie(orders, b, shapes);
    const pr = { ...tied, orders: orders.slice(), base: { L: d2.L.slice(), tw: d2.tw.slice() }, count: shapes.length, off, view: mul(G.translate(D0.at, O2), inv2(M0)) };
    prints.set(key, pr);
    return pr;
  }
  function scaleOf(pr, st) {
    if (!(pr.fit < 1)) return 1;
    let far = 0;
    st.tws.forEach((t, i) => {
      let d2 = Math.abs(t - pr.base.tw[i]);
      d2 = Math.min(d2, Math.abs(1 - d2));
      far = Math.max(far, d2);
    });
    const x = Math.min(1, far / TURN);
    return pr.fit + (1 - pr.fit) * (1 - x) * (1 - x);
  }
  function centred(st) {
    const orders = st.orders, b = build(orders, st.Ls, st.tws), a = st.active || 0;
    const B = G.translate(b.Y, O2), Bi = inv2(B), move = (p) => G.norm(apply(B, p));
    const got = dirichlet(b, orders, b.Y, areaOf(orders)), own = got.own;
    const D = makeDomain(G, own.verts, own.edges, { at: O2 }), A = { ...got.A, maps: own.maps, maps2: own.maps2 };
    const A0 = b.cones[2 * a], B0 = b.cones[2 * a + 1], d2 = G.dist(A0, B0);
    const Q = G.fit(A0, B0, G.polar(d2 / 2, Math.PI), G.polar(d2 / 2, 0), false);
    const pr = printOf(orders), sc = scaleOf(pr, st), shapes = [];
    pr.anchors.forEach((list, f) => {
      if (!list.length) return;
      const FR = mul(B, frameOf(b, f));
      for (const sh of list) shapes.push({ pts: sh.pts.map((q) => G.norm(apply(FR, drawnIn(G, q, sc)))), min: sh.min });
    });
    for (const sh of pr.middle) {
      const to = G.translate(sh.mid, O2), from = mul(B, inv2(to));
      shapes.push({ pts: sh.pts.map((q) => G.norm(apply(from, drawnIn(G, G.norm(apply(to, q)), sc)))), min: sh.min });
    }
    const pairs = b.cuts.map((cut, i) => {
      const onCut = orders[2 * i] === 2 && orders[2 * i + 1] === 2;
      return {
        tree: [move(cut.A), move(cut.B)],
        cut: (onCut ? [cut.A, cut.B] : cut.seg).map(move),
        onCut,
        L: cut.L,
        d: G.dist(cut.A, cut.B),
        toCut: G.lineDist(G.mix(cut.A, cut.B, 0.5), cut.seg[0], cut.seg[1])
      };
    });
    const markRefs = {};
    A.classes.forEach((cls) => {
      if (cls.n <= 1) return;
      const f = cls.id;
      const FR = mul(own.coneMaps[f], mul(B, frameOf(b, f)));
      markRefs[cls.id] = { v: cls.verts[0], dir: apply(FR, [1, 0, 0]) };
    });
    return { D, A, home: b.cones.map(move), pairs, shapes, marks: [2 * a, 2 * a + 1], markRefs, pose: mul(Q, Bi), view: mul(pr.view, Bi), scale: sc, built: b };
  }
  return { defaults, build, dirichlet, at, tie, printOf, scaleOf, centred, areaOf };
}

// standalone/two-features-two-handles/src/custom.js
function readSignature(text) {
  const s = String(text == null ? "" : text).replace(/[\s,;·]+/g, "").replace(/[∗＊⋆✱]/g, "*").replace(/[×✕✖X]/g, "x").replace(/[○◦∘◯oO0]/g, "o");
  if (!/^[2-9*xo]*$/.test(s)) return null;
  const count = (ch) => s.split(ch).length - 1;
  return parse("o".repeat(count("o")) + s.replace(/[ox]/g, "") + "x".repeat(count("x")));
}
var canonText = (text) => {
  const sig = readSignature(text);
  return sig ? textOf(sig) : null;
};
function featuresOf(sig) {
  const out = [];
  for (let i = 0; i < sig.o; i++) out.push({ t: "o", side: "+" }, { t: "o", side: "-" });
  for (const n of sig.cones) out.push({ t: "cone", n });
  for (const corners of sig.stars) out.push({ t: "star", corners: corners.slice() });
  for (let i = 0; i < sig.x; i++) out.push({ t: "x" });
  return out;
}
var prettyOf = (sig) => "o".repeat(sig.o) + sig.cones.join("") + sig.stars.map((c) => "\u2217" + c.join("")).join("") + "\xD7".repeat(sig.x);
function specOf(sig) {
  if (!sig) return null;
  const c = sig.cones, k = textOf(sig), label = prettyOf(sig);
  const cuffs = sig.o + sig.stars.length + sig.x;
  if (cuffs === 0 && c.length === 4) {
    if (c.every((n) => n === 2)) return null;
    return { k, label, mode: "cones", baseOrders: c.slice(), featLabels: c.map(String) };
  }
  if (cuffs !== 1) return null;
  if (sig.o === 1 && c.length === 2) return { k, label, mode: "handle", baseOrders: [0, 0, c[0], c[1]], featLabels: ["o\u207A", "o\u207B", String(c[0]), String(c[1])] };
  if (c.length !== 3) return null;
  const base = { k, label, baseOrders: [c[0], 0, c[1], c[2]], featIdx: 1 };
  if (sig.x === 1) return { ...base, mode: "cone-x", featLabels: [String(c[0]), "\xD7", String(c[1]), String(c[2])] };
  if (sig.stars.length === 1) {
    const corners = sig.stars[0];
    if (corners.length === 0) return { ...base, mode: "cone-star", featLabels: [String(c[0]), "\u2217", String(c[1]), String(c[2])] };
    if (corners.length === 1) return { ...base, mode: "cone-star3", corner: corners[0], featLabels: [String(c[0]), "\u2217" + corners[0], String(c[1]), String(c[2])] };
  }
  return null;
}
var customSpec = (text) => specOf(readSignature(text));
function movesOf(sig) {
  const flat = { o: 2, xx: 1, "**": 1, "*x": 1, 2222: 2, "*2222": 1, "22*": 1, "22x": 1, "2*22": 1 }[textOf(sig)];
  if (flat !== void 0) return flat;
  const corners = sig.stars.reduce((s, c) => s + c.length, 0);
  return Math.max(0, -3 * (2 - 2 * sig.o - sig.x - sig.stars.length) + 2 * sig.cones.length + corners);
}
function stillSpec(sig) {
  if (!sig || featuresOf(sig).length === 0 || textOf(sig) === "2222" || specOf(sig) || multiSpec(sig)) return null;
  let D = null;
  try {
    D = domainOf(sig);
  } catch (err) {
    D = null;
  }
  if (!D) return null;
  const parts = [];
  for (let i = 0; i < sig.o; i++) parts.push({ t: "o" });
  for (const n of sig.cones) parts.push({ t: "cone", n });
  for (const corners of sig.stars) parts.push({ t: "star", corners: corners.slice() });
  for (let i = 0; i < sig.x; i++) parts.push({ t: "x" });
  const featLabels = parts.map((p) => p.t === "cone" ? String(p.n) : p.t === "star" ? "\u2217" + p.corners.join("") : p.t === "x" ? "\xD7" : "o");
  const moves = movesOf(sig);
  return { k: textOf(sig), label: prettyOf(sig), mode: "still", kind: D.G.kind, featLabels, parts, moves, rigid: moves === 0 || D.G.kind === "S" };
}

// standalone/two-features-two-handles/src/handles.js
var TAU5 = 2 * Math.PI;
var PI = Math.PI;
var invH = (M) => [M[0], M[3], -M[6], M[1], M[4], -M[7], -M[2], -M[5], M[8]];
var boostTo0 = (p) => {
  const [x, y, z] = p, k = 1 / (z + 1);
  return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z];
};
var boostFrom0 = (p) => {
  const [x, y, z] = p, k = 1 / (z + 1);
  return [1 + x * x * k, x * y * k, x, x * y * k, 1 + y * y * k, y, x, y, z];
};
var normH = (v) => {
  const l = Math.sqrt(Math.abs(v[0] * v[0] + v[1] * v[1] - v[2] * v[2])) || 1;
  const s = v[2] < 0 ? -1 : 1;
  return [s * v[0] / l, s * v[1] / l, s * v[2] / l];
};
var psuI = () => [1, 0, 0, 0, 0];
var psuNorm = (g) => {
  const s = 1 / Math.sqrt(Math.max(1e-30, g[0] * g[0] + g[1] * g[1] - g[2] * g[2] - g[3] * g[3]));
  return [g[0] * s, g[1] * s, g[2] * s, g[3] * s, g[4]];
};
var psuInv = (g) => g[4] ? [g[0], g[1], -g[2], g[3], 1] : [g[0], -g[1], -g[2], -g[3], 0];
var psuMul = (g1, g2) => {
  const ar1 = g1[0], ai1 = g1[1], br1 = g1[2], bi1 = g1[3];
  const ar2 = g2[0], ai2 = g1[4] ? -g2[1] : g2[1];
  const br2 = g2[2], bi2 = g1[4] ? -g2[3] : g2[3];
  return psuNorm([
    ar1 * ar2 - ai1 * ai2 + (br1 * br2 + bi1 * bi2),
    ar1 * ai2 + ai1 * ar2 + (bi1 * br2 - br1 * bi2),
    ar1 * br2 - ai1 * bi2 + (br1 * ar2 + bi1 * ai2),
    ar1 * bi2 + ai1 * br2 + (bi1 * ar2 - br1 * ai2),
    g1[4] ^ g2[4]
  ]);
};
var psuApplyDisc = (g, w) => {
  const u = w[0], v = g[4] ? -w[1] : w[1];
  const nr = g[0] * u - g[1] * v + g[2], ni = g[0] * v + g[1] * u + g[3];
  const dr = g[2] * u + g[3] * v + g[0], di = g[2] * v - g[3] * u - g[1];
  const d2 = dr * dr + di * di;
  return [(nr * dr + ni * di) / d2, (ni * dr - nr * di) / d2];
};
var psuToSO21 = (g) => {
  const ar = g[0], ai = g[1], br = g[2], bi = g[3], s = g[4] ? -1 : 1;
  const a2r = ar * ar - ai * ai, a2i = 2 * ar * ai, b2r = br * br - bi * bi, b2i = 2 * br * bi;
  return [
    a2r + b2r,
    s * (b2i - a2i),
    2 * (ar * br - ai * bi),
    a2i + b2i,
    s * (a2r - b2r),
    2 * (ar * bi + ai * br),
    2 * (ar * br + ai * bi),
    s * 2 * (ar * bi - ai * br),
    ar * ar + ai * ai + br * br + bi * bi
  ];
};
var discDist = (w1, w2) => {
  const dx = w1[0] - w2[0], dy = w1[1] - w2[1];
  const r1 = w1[0] * w1[0] + w1[1] * w1[1], r2 = w2[0] * w2[0] + w2[1] * w2[1];
  const den = Math.max(1e-30, (1 - r1) * (1 - r2));
  return Math.acosh(1 + 2 * (dx * dx + dy * dy) / den);
};
var psuBoostFrom0 = (p) => {
  const s = Math.sqrt(2 * (p[2] + 1));
  return [s / 2, 0, p[0] / s, p[1] / s, 0];
};
var psuBoostTo0 = (p) => {
  const s = Math.sqrt(2 * (p[2] + 1));
  return [s / 2, 0, -p[0] / s, -p[1] / s, 0];
};
var psuRot = (th) => [Math.cos(th / 2), Math.sin(th / 2), 0, 0, 0];
var psuBoostX = (x) => [Math.cosh(x / 2), 0, Math.sinh(x / 2), 0, 0];
var psuFrame = (p, q) => {
  const qr = apply(boostTo0(p), q);
  return psuMul(psuBoostFrom0(p), psuRot(Math.atan2(qr[1], qr[0])));
};
var psuRotate = (p, ang2) => psuMul(psuBoostFrom0(p), psuMul(psuRot(ang2), psuBoostTo0(p)));
var psuRotAtX = (x, h, sgn, ang2) => psuMul(psuBoostX(x), psuMul(psuRotate([0, sgn * Math.sinh(h), Math.cosh(h)], ang2), psuBoostX(-x)));
var psuFit = (a0, a1, b0, b1, rev = false) => psuMul(psuFrame(b0, b1), psuMul(rev ? [1, 0, 0, 0, 1] : psuI(), psuInv(psuFrame(a0, a1))));
var psuReflect = (a, b) => psuFit(a, b, a, b, true);
function psuAxisOfTrans(gIn) {
  const g = gIn[0] < 0 ? [-gIn[0], -gIn[1], -gIn[2], -gIn[3], 0] : gIn;
  const ar = g[0], ai = g[1], br = g[2], bi = g[3];
  const s = Math.sqrt(Math.max(1e-30, ar * ar - 1));
  const bAbs = Math.hypot(br, bi);
  const len = 2 * Math.acosh(Math.max(1, ar));
  const phi = Math.atan2(bi, br);
  const c = Math.sqrt((bAbs + s) / (2 * s));
  const sh = ai / Math.sqrt(2 * s * (bAbs + s));
  const F = psuMul(psuRot(phi), [c, 0, 0, sh, 0]);
  return { len, F, invF: psuInv(F) };
}
function so21ToPSU(M, flip2) {
  const p = normH([M[2], M[5], M[8]]);
  const t0 = apply(boostTo0(p), [M[0], M[3], M[6]]);
  const g = psuMul(psuBoostFrom0(p), psuRot(Math.atan2(t0[1], t0[0])));
  const rev = flip2 === true || flip2 === false ? flip2 : det(M) < 0;
  return rev ? [g[0], g[1], g[2], g[3], 1] : g;
}
function makeExactH() {
  const G = geometry("H");
  G.inv = invH;
  G.fix = (M, hand) => {
    const sign = hand === 1 || hand === -1 ? hand : det(M) < 0 ? -1 : 1;
    const p = G.norm([M[2], M[5], M[8]]);
    const t0 = apply(boostTo0(p), [M[0], M[3], M[6]]);
    const th = Math.atan2(t0[1], t0[0]), c = Math.cos(th), s = Math.sin(th);
    return mul(boostFrom0(p), [c, -sign * s, 0, s, sign * c, 0, 0, 0, 1]);
  };
  G.dist = (a, b) => {
    const d2 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dd = d2[0] * d2[0] + d2[1] * d2[1] - d2[2] * d2[2];
    if (dd < 4 && (dd >= 0 || Math.hypot(d2[0], d2[1], d2[2]) < 1e-3 * (a[2] + b[2]))) {
      return 2 * Math.asinh(Math.sqrt(Math.max(0, dd)) / 2);
    }
    return Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
  };
  G.frame = (p, q) => {
    const qr = apply(boostTo0(p), q);
    const th = Math.atan2(qr[1], qr[0]), c = Math.cos(th), s = Math.sin(th);
    return mul(boostFrom0(p), [c, -s, 0, s, c, 0, 0, 0, 1]);
  };
  G.fit = (a0, a1, b0, b1, rev = false) => psuToSO21(psuFit(a0, a1, b0, b1, rev));
  G.reflect = (a, b) => psuToSO21(psuReflect(a, b));
  G.rotate = (p, ang2) => {
    const c = Math.cos(ang2), s = Math.sin(ang2);
    return mul(mul(boostFrom0(p), [c, -s, 0, s, c, 0, 0, 0, 1]), boostTo0(p));
  };
  G.translate = (a, b) => G.dist(a, b) < 1e-12 ? I3.slice() : mul(mul(G.frame(b, a), [-1, 0, 0, 0, -1, 0, 0, 0, 1]), invH(G.frame(a, b)));
  G.angle = (p, a, b) => {
    const B = boostTo0(p), qa = apply(B, a), qb = apply(B, b);
    return Math.abs(Math.atan2(qa[0] * qb[1] - qa[1] * qb[0], qa[0] * qb[0] + qa[1] * qb[1]));
  };
  G.lineDist = (p, a, b) => {
    const F = G.frame(a, b), n = [F[1], F[4], F[7]];
    return Math.asinh(Math.abs(p[0] * n[0] + p[1] * n[1] - p[2] * n[2]));
  };
  G.foot = (p, a, b) => {
    const F = G.frame(a, b), n = [F[1], F[4], F[7]];
    const s = p[0] * n[0] + p[1] * n[1] - p[2] * n[2];
    return G.norm([p[0] - s * n[0], p[1] - s * n[1], p[2] - s * n[2]]);
  };
  return G;
}
var GH = makeExactH();
var multi = createMulti({ GH, psu: { mul: psuMul, inv: psuInv, rotate: psuRotate, toSO21: psuToSO21 } });
var GE = geometry("E");
var FAMILIES2 = {
  "3333": {
    k: "3333",
    label: "3333",
    kind: "H",
    mode: "cones",
    baseOrders: [3, 3, 3, 3],
    featLabels: ["3", "3", "3", "3"],
    defaultM: "0123",
    defaultL: 2 * Math.acosh(2),
    defaultTw: 0,
    baseRange: [0.6, 5],
    maxRange: [0.4, 7]
  },
  "2223": {
    k: "2223",
    label: "2223",
    kind: "H",
    mode: "cones",
    baseOrders: [2, 2, 2, 3],
    featLabels: ["2", "2", "2", "3"],
    defaultM: "3012",
    defaultL: Math.acosh(2),
    defaultTw: 0,
    baseRange: [0.6, 5],
    maxRange: [0.4, 7]
  },
  "333*": {
    k: "333*",
    label: "333\u2217",
    kind: "H",
    mode: "cone-star",
    baseOrders: [3, 0, 3, 3],
    featLabels: ["3", "\u2217", "3", "3"],
    featIdx: 1,
    defaultM: "0123",
    defaultL: 3.014617,
    defaultTw: 0.042514,
    defaultB: 1.534394,
    bRange: [0.4, 3.2],
    bLabel: "Mirror len",
    defaultTau: 0,
    baseRange: [0.5, 5.5],
    maxRange: [0.35, 9]
  },
  "333*3": {
    k: "333*3",
    label: "333\u22173",
    kind: "H",
    mode: "cone-star3",
    baseOrders: [3, 0, 3, 3],
    featLabels: ["3", "\u22173", "3", "3"],
    featIdx: 1,
    defaultM: "0123",
    defaultL: 3.221358,
    defaultTw: 0.061403,
    defaultB: 2.5122,
    bRange: [0.4, 3.2],
    bLabel: "Mirror len",
    defaultTau: 0.269155,
    tauLabel: "Corner shift",
    baseRange: [0.5, 5.5],
    maxRange: [0.35, 9]
  },
  "333x": {
    k: "333x",
    label: "333\xD7",
    kind: "H",
    mode: "cone-x",
    baseOrders: [3, 0, 3, 3],
    featLabels: ["3", "\xD7", "3", "3"],
    featIdx: 1,
    defaultM: "0123",
    defaultL: 3.21495,
    defaultTw: 0.032356,
    defaultB: 1.265203,
    bRange: [0.25, 2],
    bLabel: "Crosscap len",
    bMult: 2,
    defaultTau: 0,
    baseRange: [0.5, 5.5],
    maxRange: [0.35, 9]
  },
  "o33": {
    k: "o33",
    label: "o33",
    kind: "H",
    mode: "handle",
    baseOrders: [0, 0, 3, 3],
    featLabels: ["o\u207A", "o\u207B", "3", "3"],
    defaultM: "0213",
    defaultL: 3.588202,
    defaultTw: -0.145361,
    defaultB: 2.039494,
    bRange: [0.4, 3],
    bLabel: "Handle len",
    defaultTau: 0,
    tauLabel: "Handle shift",
    baseRange: [0.5, 6],
    maxRange: [0.35, 9.5]
  },
  "2222": {
    k: "2222",
    label: "2222",
    kind: "E",
    mode: "pillow",
    baseOrders: [2, 2, 2, 2],
    featLabels: ["2", "2", "2", "2"],
    defaultM: "0123",
    defaultL: 1,
    defaultTw: 0,
    baseRange: [Math.SQRT1_2, Math.SQRT2],
    maxRange: [0.5, 2]
  }
};
function normalizeFamilyKey(raw) {
  if (!raw) return null;
  const s = String(raw).replace(/∗/g, "*").replace(/×/g, "x");
  if (FAMILIES2[s]) return s;
  const t = canonText(s);
  if (t && FAMILIES2[t]) return t;
  const spec = customSpec(s);
  if (spec) {
    if (!FAMILIES2[spec.k]) FAMILIES2[spec.k] = { ...FAMILIES2[CUSTOM_BASE[spec.mode]], ...spec, ...canonicalDefaults(spec), custom: true };
    return spec.k;
  }
  const sig = readSignature(s), more = sig && multiSpec(sig);
  if (more) {
    if (!FAMILIES2[more.k]) {
      const d2 = multi.defaults(more.orders);
      FAMILIES2[more.k] = { ...more, baseOrders: more.orders.slice(), defaultM: "", defaultL: d2.L[0], defaultTw: 0, defaults: { L: d2.L.slice(), tw: d2.tw.slice() }, baseRange: [0.8, 5.5], maxRange: [0.7, 6], custom: true };
    }
    return more.k;
  }
  const still = sig && stillSpec(sig);
  if (still) {
    if (!FAMILIES2[still.k]) FAMILIES2[still.k] = { ...still, baseOrders: [], defaultM: "", defaultL: 1, defaultTw: 0, baseRange: [0.6, 5], maxRange: [0.4, 7], custom: true };
    return still.k;
  }
  return null;
}
function canonicalDefaults(spec) {
  if (spec.mode !== "cones") return {};
  try {
    const sig = parse(spec.k), Dc = sig ? domainOf(sig) : null, cell = Dc && Dc.cells && Dc.cells[0];
    if (!cell || cell.verts.length !== 4 || Dc.G.kind !== "H") return {};
    const [p, q] = spec.baseOrders, L = pairLength(p, q, Dc.G.dist(cell.verts[0], cell.verts[1]));
    return Number.isFinite(L) && L > 0 ? { defaultM: "0132", defaultL: L, defaultTw: 0 } : {};
  } catch (err) {
    return {};
  }
}
var CUSTOM_BASE = { cones: "3333", "cone-star": "333*", "cone-star3": "333*3", "cone-x": "333x", handle: "o33" };
var roleOrders = (fam, mp) => ({ low: fam.baseOrders[mp.lowerCone], um: fam.baseOrders[mp.upperMin], ur: fam.baseOrders[mp.upperMax] });
function customCommas(fam) {
  const THREE = [{ which: "big", rho: 0.38, size: 0.175, theta: 1.9 }, { which: "big", rho: 0.33, size: 0.13, theta: 2.6 }, { which: "small", rho: 0.29, size: 0.095, theta: 2.2 }];
  const TWO = [{ which: "big", rho: 0.18, size: 0.09, theta: -PI / 2 }, { which: "small", rho: 0.15, size: 0.068, theta: -PI / 2 }, { which: "big", rho: 0.16, size: 0.075, theta: -PI / 2 }];
  const cones = [0, 1, 2, 3].filter((f) => fam.baseOrders[f] > 1);
  let bare = -1;
  if (cones.length === 4) {
    const low = Math.min(...fam.baseOrders);
    bare = fam.baseOrders.lastIndexOf(low);
  }
  const out = [null, null, null, null];
  let j = 0;
  for (const f of cones) {
    if (f === bare) continue;
    const n = fam.baseOrders[f], sp = (n === 2 ? TWO : THREE)[j++ % 3];
    out[f] = n <= 3 ? { ...sp } : { ...sp, rho: Math.asinh(Math.sinh(sp.rho) * Math.sin(PI / 3) / Math.sin(PI / n)) };
  }
  return out;
}
function defaultCommas(k) {
  if (FAMILIES2[k]) return paisley.specs(k);
  return smallCommas(k);
}
function smallCommas(k) {
  if (FAMILIES2[k] && FAMILIES2[k].custom) return customCommas(FAMILIES2[k]);
  if (k === "3333") {
    return [
      { which: "big", rho: 0.38, size: 0.175, theta: 1.9 },
      { which: "big", rho: 0.33, size: 0.13, theta: 2.6 },
      { which: "small", rho: 0.29, size: 0.095, theta: 2.2 },
      null
    ];
  }
  if (k === "2223") {
    return [
      { which: "big", rho: 0.18, size: 0.09, theta: -PI / 2 },
      { which: "small", rho: 0.15, size: 0.068, theta: -PI / 2 },
      null,
      { which: "big", rho: 0.34, size: 0.155, theta: 1.9 }
    ];
  }
  if (k === "333*" || k === "333*3" || k === "333x") {
    return [
      { which: "big", rho: 0.36, size: 0.165, theta: 1.9 },
      null,
      { which: "big", rho: 0.31, size: 0.125, theta: 2.6 },
      { which: "small", rho: 0.27, size: 0.095, theta: 2.2 }
    ];
  }
  if (k === "o33") {
    return [
      null,
      null,
      { which: "big", rho: 0.36, size: 0.165, theta: 1.9 },
      { which: "small", rho: 0.29, size: 0.105, theta: 2.5 }
    ];
  }
  return [
    { which: "big", rho: 0.19, size: 0.095, theta: -PI / 2 },
    { which: "big", rho: 0.16, size: 0.075, theta: -PI / 2 },
    { which: "small", rho: 0.14, size: 0.058, theta: -PI / 2 },
    null
  ];
}
function hgt(n, m, L) {
  return Math.asinh((Math.cos(PI / m) + Math.cos(PI / n) * Math.cosh(L / 2)) / (Math.sin(PI / n) * Math.sinh(L / 2)));
}
function d0(n, m) {
  return Math.acosh((1 + Math.cos(PI / n) * Math.cos(PI / m)) / (Math.sin(PI / n) * Math.sin(PI / m)));
}
function pairDistance(n, m, L) {
  return Math.acosh((Math.cosh(L / 2) + Math.cos(PI / n) * Math.cos(PI / m)) / (Math.sin(PI / n) * Math.sin(PI / m)));
}
function pairLength(n, m, d2) {
  const x1 = Math.sin(PI / n) * Math.sin(PI / m) * (Math.cosh(d2) - Math.cosh(d0(n, m)));
  return 4 * Math.asinh(Math.sqrt(Math.max(0, x1) / 2));
}
function treeToCut(p, q, L) {
  if (p === 2 && q === 2) return { m: 0, dA: 0, dB: 0, hA: 0, hB: 0 };
  const hA = hgt(p, q, L), hB = hgt(q, p, L);
  const dA = p > 2 ? Math.atanh(Math.cos(PI / p) / Math.tanh(hA)) : 0;
  const dB = q > 2 ? Math.atanh(Math.cos(PI / q) / Math.tanh(hB)) : 0;
  const m = Math.asinh(Math.sinh(hA) / Math.cosh(dA));
  return { m, dA, dB, hA, hB };
}
function boostX(x) {
  const c = Math.cosh(x), s = Math.sinh(x);
  return [c, 0, s, 0, 1, 0, s, 0, c];
}
var offH = (x, h, sgn) => [Math.sinh(x) * Math.cosh(h), sgn * Math.sinh(h), Math.cosh(x) * Math.cosh(h)];
var midH = (a, b) => GH.norm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
var ldot = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
var lcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])];
var wrapHalf = (t) => {
  const r = ((t + 0.5) % 1 + 1) % 1 - 0.5;
  return r <= -0.5 + 1e-12 ? 0.5 : r;
};
var mod1 = (t) => (t % 1 + 1) % 1;
function edgesFromPairs(n, pairs) {
  const edges = new Array(n);
  for (const p of pairs) {
    if (p.mirror) edges[p.a] = { mirror: true };
    else {
      edges[p.a] = { to: p.b, rev: !!p.rev };
      edges[p.b] = { to: p.a, rev: !!p.rev };
    }
  }
  return edges;
}
function buildCenteredDomain(symVerts, edges, P_symToPair, symAt = null) {
  const D_sym = makeDomain(GH, symVerts, edges, symAt ? { at: symAt } : {});
  const A_sym = analyse(D_sym);
  const n = symVerts.length;
  const maps2_sym = new Array(n);
  for (let i = 0; i < n; i++) {
    const e = edges[i];
    const a = symVerts[i], b = symVerts[(i + 1) % n];
    if (e.mirror) {
      maps2_sym[i] = psuReflect(a, b);
    } else if (e.to > i) {
      const c = symVerts[e.to], d2 = symVerts[(e.to + 1) % n];
      const g = e.rev ? psuFit(c, d2, a, b, true) : psuFit(c, d2, b, a, false);
      maps2_sym[i] = g;
      maps2_sym[e.to] = psuInv(g);
    }
  }
  const invP = psuInv(P_symToPair);
  const maps2 = new Array(n);
  for (let i = 0; i < n; i++) {
    const e = edges[i];
    if (e.mirror) maps2[i] = psuMul(P_symToPair, psuMul(maps2_sym[i], invP));
    else if (e.to > i) {
      const g = psuMul(P_symToPair, psuMul(maps2_sym[i], invP));
      maps2[i] = g;
      maps2[e.to] = psuInv(g);
    }
  }
  const maps = maps2.map(psuToSO21);
  const M_s2p = psuToSO21(P_symToPair);
  const toPairFromSym = (v) => GH.norm(apply(M_s2p, v));
  const verts = symVerts.map(toPairFromSym);
  const at = toPairFromSym(D_sym.at);
  const glides = A_sym.glides.map((g) => ({ ...g, seg: g.seg && [toPairFromSym(g.seg[0]), toPairFromSym(g.seg[1])] }));
  const D = makeDomain(GH, verts, edges, { at });
  const A = { ...A_sym, maps, maps2, glides };
  return { D, A };
}
function axisCoords(invF, P) {
  const q = apply(invF, P);
  return { u: Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, q[0] / q[2]))), h: Math.asinh(q[1]) };
}
function geodesicCoordsInFrame(invF, gL, gR) {
  const a = apply(invF, gL), b = apply(invF, gR);
  const mRaw = lcross(a, b);
  const mn = Math.sqrt(Math.max(1e-30, ldot(mRaw, mRaw)));
  const m = [mRaw[0] / mn, mRaw[1] / mn, mRaw[2] / mn];
  const u = Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, m[0] / m[2])));
  const dist = Math.acosh(Math.max(1, Math.abs(m[1])));
  const sgn = midH(a, b)[1] >= 0 ? 1 : -1;
  return { u, h: sgn * dist, dist, footOnGam: offH(u, dist, sgn) };
}
function pantsConeCuff(p, b, L) {
  const cp = Math.cos(PI / p), sp = Math.sin(PI / p);
  const cL = Math.cosh(L / 2), sL = Math.sinh(L / 2);
  const cb = Math.cosh(b / 2), sb = Math.sinh(b / 2);
  return {
    D: Math.asinh((cL + cp * cb) / (sp * sb)),
    hA: Math.asinh((cb + cp * cL) / (sp * sL)),
    hG: Math.acosh(Math.max(1, (cp + cL * cb) / (sL * sb)))
  };
}
function handleSplitGeom(bo, L) {
  const cL = Math.cosh(L / 2), sL = Math.sinh(L / 2);
  const cb = Math.cosh(bo / 2), sb = Math.sinh(bo / 2);
  return {
    Doo: Math.acosh(Math.max(1, (cL + cb * cb) / (sb * sb))),
    ho: Math.acosh(Math.max(1, cb * (1 + cL) / (sL * sb)))
  };
}
function segDistToXAxis(P, Q) {
  const dP = Math.abs(Math.asinh(P[1])), dQ = Math.abs(Math.asinh(Q[1]));
  const nRaw = lcross(P, Q);
  const nn = Math.sqrt(Math.max(1e-30, ldot(nRaw, nRaw)));
  const n = [nRaw[0] / nn, nRaw[1] / nn, nRaw[2] / nn];
  if (Math.abs(n[1]) > 1 + 1e-12 && Math.abs(n[0]) < Math.abs(n[2])) {
    const u = Math.atanh(n[0] / n[2]);
    const m = Math.acosh(Math.abs(n[1]));
    const sgn = midH(P, Q)[1] >= 0 ? 1 : -1;
    const foot = offH(u, m, sgn);
    if (Math.abs(GH.dist(P, foot) + GH.dist(Q, foot) - GH.dist(P, Q)) < 1e-6) return m;
  }
  return Math.min(dP, dQ);
}
var cx = (re, im = 0) => [re, im];
var cAdd = (a, b) => [a[0] + b[0], a[1] + b[1]];
var cSub = (a, b) => [a[0] - b[0], a[1] - b[1]];
var cMul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
var cDiv = (a, b) => {
  const d2 = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d2, (a[1] * b[0] - a[0] * b[1]) / d2];
};
var cConj = (a) => [a[0], -a[1]];
var cAbs = (a) => Math.hypot(a[0], a[1]);
var cArg = (a) => Math.atan2(a[1], a[0]);
var cExpI = (ph) => [Math.cos(ph), Math.sin(ph)];
var mob = (M, z) => cDiv(cAdd(cMul(M[0], z), M[1]), cAdd(cMul(M[2], z), M[3]));
var mmul2 = (M, N) => [
  cAdd(cMul(M[0], N[0]), cMul(M[1], N[2])),
  cAdd(cMul(M[0], N[1]), cMul(M[1], N[3])),
  cAdd(cMul(M[2], N[0]), cMul(M[3], N[2])),
  cAdd(cMul(M[2], N[1]), cMul(M[3], N[3]))
];
function ptUHP(u, h) {
  const s = Math.exp(u);
  return [s * Math.tanh(h), s / Math.cosh(h)];
}
function rotUHP(z0, th) {
  const x = z0[0], y = z0[1], c = Math.cos(th / 2), s = Math.sin(th / 2);
  return [c - x / y * s, (x * x + y * y) / y * s, -s / y, c + x / y * s];
}
var mobR = (M, z) => mob([cx(M[0]), cx(M[1]), cx(M[2]), cx(M[3])], z);
var mmulR = (A, B) => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3]];
function discToHyp(w) {
  const r2 = w[0] * w[0] + w[1] * w[1];
  const k = 1 / (1 - r2);
  return [2 * w[0] * k, 2 * w[1] * k, (1 + r2) * k];
}
function hypToDisc(p) {
  return [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
}
function angleUHP(z0, z1, z2) {
  const z0c = cConj(z0);
  const a = cDiv(cSub(z1, z0), cSub(z1, z0c));
  const b = cDiv(cSub(z2, z0), cSub(z2, z0c));
  return cArg(cDiv(b, a));
}
function fourConeUHP(orders, L, t) {
  const [p, q, r, s] = orders, l = L / 2;
  const h = [hgt(p, q, L), hgt(q, p, L), hgt(r, s, L), hgt(s, r, L)];
  const A = ptUHP(0, h[0]), B = ptUHP(l, h[1]), C = ptUHP(t, -h[2]), D = ptUHP(l + t, -h[3]);
  return {
    orders: [p, q, r, s],
    L,
    t,
    h,
    A,
    B,
    C,
    D,
    RA: rotUHP(A, TAU5 / p),
    RB: rotUHP(B, TAU5 / q),
    RC: rotUHP(C, TAU5 / r),
    RD: rotUHP(D, TAU5 / s)
  };
}
function pairFrameUHP(A, B) {
  const phi = [cx(1), [-A[0], -A[1]], cx(1), [-A[0], A[1]]];
  const b = mob(phi, B);
  const absB = cAbs(b);
  const d2 = 2 * Math.atanh(absB);
  const thm = Math.tanh(d2 / 4);
  const m = [b[0] / absB * thm, b[1] / absB * thm];
  const psi = [cx(1), [-m[0], -m[1]], [-m[0], m[1]], cx(1)];
  const bPsi = mob(psi, b);
  const turn = cExpI(-cArg(bPsi));
  const M = mmul2([turn, cx(0), cx(0), cx(1)], mmul2(psi, phi));
  return { Cm: M, d: d2 };
}
function normalFormUHP(quad, orders) {
  const [Ap, Bp, Dp, Cp] = quad;
  let T = mmulR(rotUHP(Ap, TAU5 / orders[0]), rotUHP(Bp, TAU5 / orders[1]));
  if (T[0] + T[3] < 0) T = T.map((v) => -v);
  const tr = T[0] + T[3];
  if (tr <= 2 + 1e-12) return null;
  if (Math.abs(T[2]) < 1e-7 * (Math.abs(T[0]) + Math.abs(T[3]))) {
    const c2 = Math.cos(0.7), s = Math.sin(0.7);
    const Q0 = [c2, s, -s, c2];
    const res = normalFormUHP(quad.map((z) => mobR(Q0, z)), orders);
    return res ? { ...res, N: mmulR(res.N, Q0) } : null;
  }
  const Lp = 2 * Math.acosh(tr / 2);
  const [a, , c, d2] = T;
  const root = Math.sqrt(tr * tr - 4);
  const x1 = (a - d2 + root) / (2 * c), x2 = (a - d2 - root) / (2 * c);
  const [att, rep] = Math.abs(c * x1 + d2) > 1 ? [x1, x2] : [x2, x1];
  const k = att > rep ? 1 : -1;
  let N = [k, -k * att, 1, -rep];
  const sdet = Math.sqrt(N[0] * N[3] - N[1] * N[2]);
  N = N.map((v) => v / sdet);
  const sc = 1 / cAbs(mobR(N, Ap));
  const sq = Math.sqrt(sc);
  N = mmulR([sq, 0, 0, 1 / sq], N);
  const imgs = [Ap, Bp, Cp, Dp].map((z) => mobR(N, z));
  const tp = Math.log(cAbs(imgs[2]));
  return { Lp, tp, N, imgs };
}
var PICKS = ["AB", "DC", "CA", "BD", "BC", "DA"];
function recutH(state, i, j) {
  const { perm, orders, L, tw, thetas } = state;
  if (i === j || i < 0 || i > 3 || j < 0 || j > 3) throw new Error("recutH: invalid pair");
  const t = tw * L;
  const g = fourConeUHP(orders, L, t);
  const slotA = perm.indexOf(i), slotB = perm.indexOf(j);
  const Lset = ["A", "B", "C", "D"];
  const lA = Lset[slotA], lB = Lset[slotB];
  const pick = PICKS.find((pk) => pk[0] === lA && pk[1] === lB || pk[1] === lA && pk[0] === lB);
  if (!pick) throw new Error("recutH: no matching pairing");
  const ordMap = { A: orders[0], B: orders[1], C: orders[2], D: orders[3] };
  const coneMap = { A: perm[0], B: perm[1], C: perm[2], D: perm[3] };
  let cyc, P, oldPart;
  const eMinusL = Math.exp(-L), ePlusL = Math.exp(L);
  if (pick === "AB" || pick === "DC" || pick === "CA" || pick === "BD") {
    cyc = "ABDC";
    P = { A: g.A, B: g.B, C: g.C, D: g.D };
    oldPart = { A: g.B, B: g.A, C: g.D, D: g.C };
  } else if (t >= 0) {
    cyc = "ABCD";
    P = { A: g.A, B: g.B, C: g.C, D: [eMinusL * g.D[0], eMinusL * g.D[1]] };
    oldPart = { A: g.B, B: g.A, C: g.D, D: [eMinusL * g.C[0], eMinusL * g.C[1]] };
  } else {
    cyc = "ABCD";
    P = { A: g.A, B: g.B, C: [ePlusL * g.C[0], ePlusL * g.C[1]], D: g.D };
    oldPart = { A: g.B, B: g.A, C: [ePlusL * g.D[0], ePlusL * g.D[1]], D: g.C };
  }
  let idx0 = 0;
  for (let q = 0; q < 4; q++) if (cyc[q] === pick[0] && cyc[(q + 1) % 4] === pick[1]) {
    idx0 = q;
    break;
  }
  const cycLetters = [0, 1, 2, 3].map((q) => cyc[(idx0 + q) % 4]);
  const quad = cycLetters.map((ch) => P[ch]);
  const quadOrders = cycLetters.map((ch) => ordMap[ch]);
  const nf = normalFormUHP(quad, quadOrders);
  if (!nf) throw new Error("recutH: non-hyperbolic product");
  const { Lp, tp: tpRaw, N, imgs } = nf;
  const kShift = Math.round(tpRaw / Lp);
  const tp = tpRaw - kShift * Lp;
  const twp = tp / Lp;
  const scFar = Math.exp(-kShift * Lp);
  const newLetters = [cycLetters[0], cycLetters[1], cycLetters[3], cycLetters[2]];
  const newPerm = newLetters.map((ch) => coneMap[ch]);
  const newOrders = newLetters.map((ch) => ordMap[ch]);
  const posNew = [imgs[0], imgs[1], [scFar * imgs[2][0], scFar * imgs[2][1]], [scFar * imgs[3][0], scFar * imgs[3][1]]];
  const partnerNew = [posNew[1], posNew[0], posNew[3], posNew[2]];
  const oldPartnersInNew = [
    mobR(N, oldPart[newLetters[0]]),
    mobR(N, oldPart[newLetters[1]]),
    (() => {
      const w = mobR(N, oldPart[newLetters[2]]);
      return [scFar * w[0], scFar * w[1]];
    })(),
    (() => {
      const w = mobR(N, oldPart[newLetters[3]]);
      return [scFar * w[0], scFar * w[1]];
    })()
  ];
  const newThetas = thetas.slice();
  for (let slot = 0; slot < 4; slot++) {
    const cone = newPerm[slot];
    const delta = angleUHP(posNew[slot], partnerNew[slot], oldPartnersInNew[slot]);
    newThetas[cone] = thetas[cone] + delta;
  }
  const oldFrame = pairFrameUHP(g.A, g.B).Cm;
  const oldA_in_oldDisc = mob(oldFrame, P[newLetters[0]]);
  const oldB_in_oldDisc = mob(oldFrame, P[newLetters[1]]);
  const oldA_hyp = discToHyp(oldA_in_oldDisc);
  const oldB_hyp = discToHyp(oldB_in_oldDisc);
  const dNew = pairDistance(newOrders[0], newOrders[1], Lp);
  const newA_hyp = GH.polar(dNew / 2, PI);
  const newB_hyp = GH.polar(dNew / 2, 0);
  const Q = GH.fix(GH.fit(oldA_hyp, oldB_hyp, newA_hyp, newB_hyp, false), 1);
  return {
    k: state.k,
    perm: newPerm,
    orders: newOrders,
    L: Lp,
    tw: twp,
    thetas: newThetas,
    Q,
    invQ: GH.fix(invH(Q), 1)
  };
}
function fourConeCentered(orders, L, tw, { commas = null, thetas = null, perm = [0, 1, 2, 3], k = "3333" } = {}) {
  const [p, q, r, s] = orders;
  const c = L / 2, t = tw * L;
  const shift = t >= 0 ? -c / 2 + t / 2 : c / 2 + t / 2;
  const hA = hgt(p, q, L), hB = hgt(q, p, L), hC = hgt(r, s, L), hD = hgt(s, r, L);
  const A_s = offH(-c / 2 - shift, hA, -1), B_s = offH(c / 2 - shift, hB, -1);
  const C_s = offH(t - c / 2 - shift, hC, 1), D_s = offH(t + c / 2 - shift, hD, 1);
  const Ds_s = offH(t - 1.5 * c - shift, hD, 1), Bs_s = offH(-1.5 * c - shift, hB, -1);
  const Ap_s = offH(1.5 * c - shift, hA, -1), Cp_s = offH(t + 1.5 * c - shift, hC, 1);
  const symVerts = t >= 0 ? [A_s, B_s, D_s, C_s, Ds_s, Bs_s] : [B_s, Ap_s, Cp_s, D_s, C_s, A_s];
  const symAt = t >= 0 ? GH.mix(GH.mix(A_s, D_s, 0.5), GH.mix(B_s, C_s, 0.5), 0.47) : GH.mix(GH.mix(B_s, Cp_s, 0.5), GH.mix(Ap_s, C_s, 0.5), 0.47);
  const P_symToPair = psuInv(psuFrame(midH(A_s, B_s), B_s));
  const M_s2p = psuToSO21(P_symToPair);
  const toPairFromSym = (v) => GH.norm(apply(M_s2p, v));
  const P_psu = psuMul(P_symToPair, psuBoostX(-shift));
  const Pmat = psuToSO21(P_psu);
  const edges = [5, 4, 3, 2, 1, 0].map((to) => ({ to, rev: false }));
  const { D, A } = buildCenteredDomain(symVerts, edges, P_symToPair, symAt);
  const cutA = GH.norm(apply(Pmat, offH(-c, 0, 1)));
  const cutB = GH.norm(apply(Pmat, offH(c, 0, 1)));
  const home = [A_s, B_s, C_s, D_s].map(toPairFromSym);
  const partners = [home[1], home[0], home[3], home[2]];
  const cutOnPicked = p === 2 && q === 2;
  const cutOnFar = r === 2 && s === 2;
  const cutOnTree = cutOnPicked || cutOnFar;
  const cutSeg = cutOnPicked ? [home[0], home[1]] : cutOnFar ? [home[2], home[3]] : [cutA, cutB];
  const shapes = placeCommas(GH, k, perm, home, partners, commas, thetas);
  return { D, A, home, cutSeg, cutOnTree, cutOnPicked, cutOnFar, treeSeg: [home[0], home[1]], farTreeSeg: [home[2], home[3]], Pmat, P_psu, shapes, markRefs: buildMarkRefs(GH, k, perm, D, A, home, partners, thetas) };
}
function placeCommas(G, k, perm, home, partners, commas, thetas) {
  const specs = commas || defaultCommas(k);
  const angles = thetas || specs.map((sp) => sp ? sp.theta : 0);
  const shapes = [];
  for (let feat = 0; feat < 4; feat++) {
    const slot = perm.indexOf(feat), sp = specs[feat];
    if (!sp || slot < 0) continue;
    const th = angles[feat];
    const F = G.frame(home[slot], partners[slot]);
    if (sp.shapes) {
      const a = th - sp.theta, c = Math.cos(a), sn = Math.sin(a), FR = mul(F, [c, -sn, 0, sn, c, 0, 0, 0, 1]);
      for (const sh of sp.shapes) shapes.push(moved(sh, FR));
    } else shapes.push(moved(commaAt(G, G.polar(sp.rho, th), sp.size, th + 1.3, sp.which, 2), F));
  }
  return shapes;
}
function buildMarkRefs(G, k, perm, D, A, home, partners, thetas) {
  const fam = FAMILIES2[k];
  const specs = defaultCommas(k);
  const angles = thetas || specs.map((sp) => sp ? sp.theta : 0);
  const refs = {};
  for (let slot = 0; slot < 4; slot++) {
    const feat = perm[slot];
    if (fam.baseOrders[feat] <= 1) continue;
    const p = home[slot], partner = partners[slot];
    let bestV = -1, bestD = Infinity;
    for (let vi = 0; vi < D.n; vi++) {
      const d2 = G.dist(p, D.verts[vi]);
      if (d2 < bestD) {
        bestD = d2;
        bestV = vi;
      }
    }
    if (bestV < 0 || bestD > 1e-5) continue;
    const cid = A.cls[bestV];
    const th0 = specs[feat] ? specs[feat].theta : 0;
    const F = G.frame(p, partner);
    const a = angles[feat] - th0;
    refs[cid] = { v: bestV, dir: apply(F, [Math.cos(a), Math.sin(a), 0]) };
  }
  return refs;
}
function thetaDeltaPsu(pOld, partOld, pNew, partNew, M_cut_psu) {
  const r = psuMul(psuInv(psuFrame(pNew, partNew)), psuMul(M_cut_psu, psuFrame(pOld, partOld)));
  return Math.atan2(2 * r[0] * r[1], r[0] * r[0] - r[1] * r[1]);
}
function cutEndpoints(u, v) {
  const den = u[1] - v[1];
  const frac2 = Math.abs(den) < 1e-15 ? 0 : u[1] / den;
  return GH.norm([u[0] + frac2 * (v[0] - u[0]), 0, u[2] + frac2 * (v[2] - u[2])]);
}
function buildConeFeatCut(k, L, tw, bParam, tauC = 0, ord = { low: 3, um: 3, ur: 3 }) {
  const fam = FAMILIES2[k];
  const b = (fam.bMult || 1) * bParam;
  const { D: Ddist, hA, hG } = pantsConeCuff(ord.low, b, L);
  const hU = hgt(ord.um, ord.ur, L), hV = hgt(ord.ur, ord.um, L);
  const t = tw * L;
  const symShift = t / 2;
  const gam = (u) => [Math.sinh(u), -Math.cosh(u) * Math.sinh(hG), Math.cosh(u) * Math.cosh(hG)];
  const gamS = (u) => GH.norm(apply(boostX(-symShift), gam(u)));
  const A_L = offH(-L / 2, hA, -1), A_R = offH(L / 2, hA, -1);
  const UL = offH(t - L / 2, hV, 1), UM = offH(t, hU, 1), UR = offH(t + L / 2, hV, 1);
  const F_L = gam(-b / 2), F_R = gam(b / 2);
  const A_Ls = offH(-L / 2 - symShift, hA, -1), A_Rs = offH(L / 2 - symShift, hA, -1);
  const UL_s = offH(symShift - L / 2, hV, 1), UM_s = offH(symShift, hU, 1), UR_s = offH(symShift + L / 2, hV, 1);
  const F_Ls = gamS(-b / 2), F_Rs = gamS(b / 2);
  let symVerts, pairs, crL = null, crR = null, crL_s = null, crR_s = null, footFeat = F_R, footFeat_s = F_Rs, footCorner = null, footCorner_s = null, featDist = Ddist, wMir = 0;
  let footAlt = null, footAlt_s = null, footCornerAlt = null, footCornerAlt_s = null, featDistAlt = Infinity;
  if (fam.mode === "cone-star") {
    symVerts = [F_Ls, F_Rs, A_Rs, UR_s, UM_s, UL_s, A_Ls];
    pairs = [{ a: 0, mirror: true }, { a: 1, b: 6 }, { a: 2, b: 5 }, { a: 3, b: 4 }];
  } else if (fam.mode === "cone-x") {
    const F_Ms = gamS(0);
    symVerts = [F_Ls, F_Ms, F_Rs, A_Rs, UR_s, UM_s, UL_s, A_Ls];
    pairs = [{ a: 0, b: 1, rev: true }, { a: 2, b: 7 }, { a: 3, b: 6 }, { a: 4, b: 5 }];
  } else {
    const phi = PI / (2 * (fam.corner || 3));
    wMir = Math.asinh(Math.cos(phi) / Math.sinh(b / 2));
    const s = Math.atanh(Math.tanh(b / 2) * Math.cosh(wMir));
    const mir = (u) => [Math.sinh(u), -Math.cosh(u) * Math.sinh(wMir), Math.cosh(u) * Math.cosh(wMir)];
    const M = GH.fit(offH(-b / 2, 0, -1), offH(b / 2, 0, -1), gam(tauC * b - b / 2), gam(tauC * b + b / 2), false);
    crL = apply(M, mir(-s));
    crR = apply(M, mir(s));
    crL_s = GH.norm(apply(boostX(-symShift), crL));
    crR_s = GH.norm(apply(boostX(-symShift), crR));
    symVerts = [crL_s, crR_s, A_Rs, UR_s, UM_s, UL_s, A_Ls];
    pairs = [{ a: 0, mirror: true }, { a: 1, b: 6 }, { a: 2, b: 5 }, { a: 3, b: 4 }];
    const TF_s = psuFit(F_Ls, F_Rs, F_Rs, gamS(1.5 * b), false);
    const invTF_s = psuInv(TF_s);
    let bestD = Infinity, bestM = 0;
    const feet = [];
    for (let m = -2; m <= 2; m++) {
      let Tm = psuI();
      const step = m >= 0 ? TF_s : invTF_s;
      for (let q = 0; q < Math.abs(m); q++) Tm = psuMul(step, Tm);
      const TmMat = psuToSO21(Tm);
      const cL = apply(TmMat, crL_s), cR = apply(TmMat, crR_s);
      const Fm = GH.frame(cL, cR);
      const qa = apply(invH(Fm), A_Rs);
      const segLen = GH.dist(cL, cR);
      const uRaw = Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, qa[0] / qa[2])));
      const u = Math.max(0, Math.min(segLen, uRaw));
      const cand = apply(Fm, [Math.sinh(u), 0, Math.cosh(u)]);
      const dc = GH.dist(A_Rs, cand);
      feet.push({ m, dc, cand, cL, square: uRaw > 1e-9 && uRaw < segLen - 1e-9 });
      if (dc < bestD - 1e-12) {
        bestD = dc;
        footFeat_s = cand;
        footCorner_s = cL;
        bestM = m;
      }
    }
    footFeat = GH.norm(apply(boostX(symShift), footFeat_s));
    footCorner = GH.norm(apply(boostX(symShift), footCorner_s));
    featDist = bestD;
    let alt = null;
    for (const f of feet) if (f.m !== bestM && f.square && (!alt || f.dc < alt.dc)) alt = f;
    if (alt) {
      footAlt_s = alt.cand;
      footCornerAlt_s = alt.cL;
      featDistAlt = alt.dc;
      footAlt = GH.norm(apply(boostX(symShift), footAlt_s));
      footCornerAlt = GH.norm(apply(boostX(symShift), footCornerAlt_s));
    }
  }
  const edges = edgesFromPairs(symVerts.length, pairs);
  const { D, A } = buildCenteredDomain(symVerts, edges, psuBoostX(symShift));
  const TF = GH.fit(F_L, F_R, F_R, gam(1.5 * b), false);
  const R_AR_psu = psuRotAtX(L / 2, hA, -1, TAU5 / ord.low);
  const R_UM_psu = psuRotAtX(t, hU, 1, TAU5 / ord.um);
  const R_UR_psu = psuRotAtX(t + L / 2, hV, 1, TAU5 / ord.ur);
  return {
    D,
    A,
    symVerts,
    edges,
    symShift,
    ord,
    A_L,
    A_R,
    UL,
    UM,
    UR,
    F_L,
    F_R,
    crL,
    crR,
    footFeat,
    footCorner,
    featDist,
    A_Ls,
    A_Rs,
    UL_s,
    UM_s,
    UR_s,
    F_Ls,
    F_Rs,
    crL_s,
    crR_s,
    footFeat_s,
    footCorner_s,
    footAlt,
    footCornerAlt,
    featDistAlt,
    footAlt_s,
    footCornerAlt_s,
    hA,
    hG,
    hU,
    b,
    wMir,
    R_AR: psuToSO21(R_AR_psu),
    R_AR_psu,
    R_UM: psuToSO21(R_UM_psu),
    R_UM_psu,
    R_UR: psuToSO21(R_UR_psu),
    R_UR_psu,
    T_cut: boostX(L),
    TF,
    cutRawA: cutEndpoints(A_L, UL),
    cutRawB: cutEndpoints(A_R, UR)
  };
}
var CORNER_FADE = 0.06;
function cornerFade(tauC) {
  const t = Math.abs(tauC - Math.round(tauC)), x = Math.min(1, t / CORNER_FADE), s = x * x * (3 - 2 * x);
  return { main: 0.5 + 0.5 * s, alt: 0.5 - 0.5 * s };
}
function coneFeatMapping(k, perm) {
  const fam = FAMILIES2[k], fi = fam.featIdx;
  const featPicked = perm[0] === fi || perm[1] === fi;
  if (featPicked) {
    const lowerCone2 = perm[0] === fi ? perm[1] : perm[0];
    const [u12, u22] = perm[2] < perm[3] ? [perm[2], perm[3]] : [perm[3], perm[2]];
    return { featPicked: true, lowerCone: lowerCone2, upperMin: u12, upperMax: u22 };
  }
  const [u1, u2] = perm[0] < perm[1] ? [perm[0], perm[1]] : [perm[1], perm[0]];
  const lowerCone = perm[2] === fi ? perm[3] : perm[2];
  return { featPicked: false, lowerCone, upperMin: u1, upperMax: u2 };
}
function coneFeatTreeToCut(cut) {
  const { A_R, footFeat, R_AR } = cut;
  const invR = invH(R_AR);
  let best = Math.min(
    segDistToXAxis(A_R, footFeat),
    segDistToXAxis(apply(R_AR, A_R), apply(R_AR, footFeat)),
    segDistToXAxis(apply(invR, A_R), apply(invR, footFeat))
  );
  let M = R_AR;
  for (let j = 2; j < (cut.ord ? cut.ord.low : 3) - 1; j++) {
    M = mul(R_AR, M);
    best = Math.min(best, segDistToXAxis(apply(M, A_R), apply(M, footFeat)));
  }
  return best;
}
function coneFeatCentered(k, L, tw, bParam, tauC = 0, { commas = null, thetas = null, perm = [0, 1, 2, 3] } = {}) {
  const fam = FAMILIES2[k], fi = fam.featIdx;
  const mp = coneFeatMapping(k, perm);
  const ord = roleOrders(fam, mp);
  const cut = buildConeFeatCut(k, L, tw, bParam, tauC, ord);
  const isX = fam.mode === "cone-x";
  const rawPos = new Array(4), rawPartner = new Array(4), clsOfFeat = new Array(4).fill(-1);
  rawPos[mp.lowerCone] = cut.A_R;
  rawPartner[mp.lowerCone] = cut.F_R;
  clsOfFeat[mp.lowerCone] = cut.A.cls[isX ? 3 : 2];
  rawPos[mp.upperMin] = cut.UM;
  rawPartner[mp.upperMin] = cut.UR;
  clsOfFeat[mp.upperMin] = cut.A.cls[isX ? 5 : 4];
  rawPos[mp.upperMax] = cut.UR;
  rawPartner[mp.upperMax] = cut.UM;
  clsOfFeat[mp.upperMax] = cut.A.cls[isX ? 4 : 3];
  rawPos[fi] = cut.footFeat;
  rawPartner[fi] = cut.A_R;
  clsOfFeat[fi] = fam.mode === "cone-star3" ? cut.A.cls[0] : -1;
  const symPos = new Array(4), symPartner = new Array(4);
  symPos[mp.lowerCone] = cut.A_Rs;
  symPartner[mp.lowerCone] = cut.F_Rs;
  symPos[mp.upperMin] = cut.UM_s;
  symPartner[mp.upperMin] = cut.UR_s;
  symPos[mp.upperMax] = cut.UR_s;
  symPartner[mp.upperMax] = cut.UM_s;
  symPos[fi] = cut.footFeat_s;
  symPartner[fi] = cut.A_Rs;
  const framePos = symPos.slice();
  if (fam.mode === "cone-star3") {
    framePos[fi] = GH.norm(apply(
      GH.frame(cut.A_Rs, cut.F_Rs),
      GH.polar(GH.dist(cut.A_Rs, cut.F_Rs) + cut.wMir, 0)
    ));
  }
  const pL_sym = framePos[perm[0]], pR_sym = framePos[perm[1]];
  const P_symToPair = psuInv(psuFrame(midH(pL_sym, pR_sym), pR_sym));
  const P_psu = psuMul(P_symToPair, psuBoostX(-cut.symShift));
  const Pmat = psuToSO21(P_psu);
  const M_s2p = psuToSO21(P_symToPair);
  const toPairFromSym = (v) => GH.norm(apply(M_s2p, v));
  const { D, A } = buildCenteredDomain(cut.symVerts, cut.edges, P_symToPair);
  const home = perm.map((f) => toPairFromSym(symPos[f]));
  const canonPartners = perm.map((f) => toPairFromSym(symPartner[f]));
  const shapes = placeCommas(GH, k, perm, home, canonPartners, commas, thetas);
  const featDots = mp.featPicked ? [toPairFromSym(cut.footFeat_s)] : [];
  const marks = [clsOfFeat[perm[0]], clsOfFeat[perm[1]]].filter((c) => c >= 0);
  const x0_sym = axisCoords(I3, midH(pL_sym, pR_sym)).u;
  return {
    D,
    A,
    cut,
    mp,
    home,
    cutSeg: [toPairFromSym(offH(x0_sym - L / 2, 0, 1)), toPairFromSym(offH(x0_sym + L / 2, 0, 1))],
    treeSeg: [home[0], home[1]],
    farTreeSeg: [home[2], home[3]],
    Pmat,
    P_psu,
    rawPos,
    rawPartner,
    featDots,
    marks,
    extraLines: [],
    d: mp.featPicked ? cut.featDist : pairDistance(ord.um, ord.ur, L),
    mDist: mp.featPicked ? coneFeatTreeToCut(cut) : treeToCut(ord.um, ord.ur, L).m,
    shapes,
    markRefs: buildMarkRefs(GH, k, perm, D, A, home, canonPartners, thetas),
    // a mirror with a corner: the next shortest arc from the cone point to the mirror (seg: cone point, foot), how
    // strongly each of the two is drawn (cornerFade), and whether they are the far pair's tree (the mirror not picked)
    treeFade: cut.footAlt_s ? { ...cornerFade(tauC), far: !mp.featPicked, seg: [toPairFromSym(cut.A_Rs), toPairFromSym(cut.footAlt_s)], length: cut.featDistAlt } : null
  };
}
function buildO33Mixed(L, tw, bo, tauO = 0, pLow = 3, pUp = 3) {
  const { D: Ddist, hA, hG } = pantsConeCuff(pLow, bo, L);
  const { D: DdistUp, hA: hB, hG: hGu } = pantsConeCuff(pUp, bo, L);
  const t = tw * L, symShift = t / 2, hb = bo / 2;
  const baseP = (u) => [Math.sinh(u), -Math.cosh(u) * Math.sinh(hG), Math.cosh(u) * Math.cosh(hG)];
  const baseM = (u) => [Math.sinh(u), Math.cosh(u) * Math.sinh(hGu), Math.cosh(u) * Math.cosh(hGu)];
  const gP = baseP;
  const gM = (u) => apply(boostX(t), baseM(u));
  const gP_s = (u) => GH.norm(apply(boostX(-symShift), baseP(u)));
  const gM_s = (u) => GH.norm(apply(boostX(symShift), baseM(u)));
  const A_L = offH(-L / 2, hA, -1), A_R = offH(L / 2, hA, -1);
  const B_L = offH(t - L / 2, hB, 1), B_R = offH(t + L / 2, hB, 1);
  const A_Ls = offH(-L / 2 - symShift, hA, -1), A_Rs = offH(L / 2 - symShift, hA, -1);
  const B_Ls = offH(symShift - L / 2, hB, 1), B_Rs = offH(symShift + L / 2, hB, 1);
  const f = mod1(tauO);
  let symVerts, pairs, vertA, vertB;
  if (f < 1e-10 || f > 1 - 1e-10) {
    symVerts = [gP_s(-hb), gP_s(hb), A_Rs, B_Rs, gM_s(hb), gM_s(-hb), B_Ls, A_Ls];
    pairs = [{ a: 0, b: 4 }, { a: 1, b: 7 }, { a: 2, b: 6 }, { a: 3, b: 5 }];
    vertA = 2;
    vertB = 3;
  } else {
    symVerts = [gP_s(-hb), gP_s(hb - f * bo), gP_s(hb), A_Rs, B_Rs, gM_s(hb), gM_s(-hb + f * bo), gM_s(-hb), B_Ls, A_Ls];
    pairs = [{ a: 0, b: 5 }, { a: 1, b: 6 }, { a: 2, b: 9 }, { a: 3, b: 8 }, { a: 4, b: 7 }];
    vertA = 3;
    vertB = 4;
  }
  const edges = edgesFromPairs(symVerts.length, pairs);
  const { D, A } = buildCenteredDomain(symVerts, edges, psuBoostX(symShift));
  const H_glue_psu = psuMul(psuBoostX(t), psuFit(baseP(-hb), baseP(hb), baseM(-hb + tauO * bo), baseM(hb + tauO * bo), false));
  const ToP_psu = psuFit(baseP(-hb), baseP(hb), baseP(hb), baseP(3 * hb), false);
  const ToM_psu = psuMul(psuBoostX(t), psuMul(psuFit(baseM(-hb), baseM(hb), baseM(hb), baseM(3 * hb), false), psuBoostX(-t)));
  const R_AR_psu = psuRotAtX(L / 2, hA, -1, TAU5 / pLow);
  const R_BR_psu = psuRotAtX(t + L / 2, hB, 1, TAU5 / pUp);
  return {
    mode: "mixed",
    D,
    A,
    symVerts,
    edges,
    symShift,
    pLow,
    pUp,
    hB,
    hGu,
    DdistUp,
    A_L,
    A_R,
    B_L,
    B_R,
    A_Ls,
    A_Rs,
    B_Ls,
    B_Rs,
    vertA,
    vertB,
    gP,
    gM,
    gP_s,
    gM_s,
    H_glue: psuToSO21(H_glue_psu),
    H_glue_psu,
    ToP: psuToSO21(ToP_psu),
    ToP_psu,
    ToM: psuToSO21(ToM_psu),
    ToM_psu,
    R_AR: psuToSO21(R_AR_psu),
    R_AR_psu,
    R_BR: psuToSO21(R_BR_psu),
    R_BR_psu,
    T_cut: boostX(L),
    hA,
    hG,
    Ddist,
    d: Ddist,
    mDist: segDistToXAxis(A_Rs, gP_s(hb))
  };
}
function buildO33Split(L, tw, bo, tauO = 0, pAM = 3, pAR = 3) {
  const h3 = hgt(pAM, pAR, L), h3r = hgt(pAR, pAM, L);
  const { Doo, ho } = handleSplitGeom(bo, L);
  const t = tw * L, hb = bo / 2;
  const baseC = (u) => [Math.sinh(u), Math.cosh(u) * Math.sinh(ho), Math.cosh(u) * Math.cosh(ho)];
  const cP = (u) => apply(boostX(t - L / 4), baseC(u));
  const cM = (u) => apply(boostX(t + L / 4), baseC(u));
  const AL = offH(-L / 2, h3r, -1), AM = offH(0, h3, -1), AR = offH(L / 2, h3r, -1);
  const Tg = boostX(L), cP2 = (u) => apply(Tg, cP(u));
  const symShift = t <= 0 ? (t + L / 4) / 2 : (t - L / 4) / 2;
  const cS = (xOff, u) => GH.norm(apply(boostX(xOff - symShift), baseC(u)));
  const cP_s = (u) => cS(t - L / 4, u), cM_s = (u) => cS(t + L / 4, u);
  const cP2_s = (u) => cS(t + 3 * L / 4, u), cM0_s = (u) => cS(t - 3 * L / 4, u);
  const AL_s = offH(-L / 2 - symShift, h3r, -1), AM_s = offH(-symShift, h3, -1), AR_s = offH(L / 2 - symShift, h3r, -1);
  const f = mod1(tauO);
  let symVerts, pairs;
  if (f < 1e-10 || f > 1 - 1e-10) {
    symVerts = t <= 0 ? [AL_s, AM_s, AR_s, cP2_s(-hb), cM_s(hb), cM_s(-hb), cP_s(hb), cP_s(-hb)] : [AL_s, AM_s, AR_s, cM_s(hb), cM_s(-hb), cP_s(hb), cP_s(-hb), cM0_s(hb)];
    pairs = [{ a: 0, b: 1 }, { a: 2, b: 7 }, { a: 3, b: 5 }, { a: 4, b: 6 }];
  } else {
    symVerts = t <= 0 ? [AL_s, AM_s, AR_s, cP2_s(-hb), cM_s(hb), cM_s(-hb + f * bo), cM_s(-hb), cP_s(hb), cP_s(-hb + f * bo), cP_s(-hb)] : [AL_s, AM_s, AR_s, cM_s(hb), cM_s(-hb + f * bo), cM_s(-hb), cP_s(hb), cP_s(-hb + f * bo), cP_s(-hb), cM0_s(hb)];
    pairs = [{ a: 0, b: 1 }, { a: 2, b: 9 }, { a: 3, b: 6 }, { a: 4, b: 7 }, { a: 5, b: 8 }];
  }
  const edges = edgesFromPairs(symVerts.length, pairs);
  const { D, A } = buildCenteredDomain(symVerts, edges, psuBoostX(symShift));
  const To0_psu = psuFit(baseC(-hb), baseC(hb), baseC(hb), baseC(3 * hb), false);
  const ToP_psu = psuMul(psuBoostX(t - L / 4), psuMul(To0_psu, psuBoostX(-(t - L / 4))));
  const ToM_psu = psuMul(psuBoostX(t + L / 4), psuMul(To0_psu, psuBoostX(-(t + L / 4))));
  const H0_glue_psu = psuFit(baseC(hb), baseC(-hb), baseC(-hb + tauO * bo), baseC(hb + tauO * bo), false);
  const H_glue_psu = psuMul(psuBoostX(t + L / 4), psuMul(H0_glue_psu, psuBoostX(-(t - L / 4))));
  const R_AL_psu = psuRotAtX(-L / 2, h3r, -1, TAU5 / pAR);
  const R_AM_psu = psuRotAtX(0, h3, -1, TAU5 / pAM);
  const R_AR_psu = psuRotAtX(L / 2, h3r, -1, TAU5 / pAR);
  return {
    mode: "split",
    D,
    A,
    symVerts,
    edges,
    symShift,
    pAM,
    pAR,
    AL,
    AM,
    AR,
    cP,
    cM,
    cP2,
    AL_s,
    AM_s,
    AR_s,
    cP_s,
    cM_s,
    R_AL: psuToSO21(R_AL_psu),
    R_AL_psu,
    R_AM: psuToSO21(R_AM_psu),
    R_AM_psu,
    R_AR: psuToSO21(R_AR_psu),
    R_AR_psu,
    T_cut: Tg,
    ToP: psuToSO21(ToP_psu),
    ToP_psu,
    ToM: psuToSO21(ToM_psu),
    ToM_psu,
    H_glue: psuToSO21(H_glue_psu),
    H_glue_psu,
    Doo,
    ho,
    h3
  };
}
function o33Mapping(perm) {
  const isMixed = perm[0] < 2 !== perm[1] < 2;
  if (isMixed) {
    const pLow = perm[0] === 0 || perm[1] === 0 ? [perm[0], perm[1]] : [perm[2], perm[3]];
    const pUp = perm[0] === 1 || perm[1] === 1 ? [perm[0], perm[1]] : [perm[2], perm[3]];
    const lowerCone = pLow[0] === 0 ? pLow[1] : pLow[0];
    const upperCone = pUp[0] === 1 ? pUp[1] : pUp[0];
    return { mode: "mixed", lowerCone, upperCone };
  }
  const cPair = perm[0] >= 2 ? [perm[0], perm[1]] : [perm[2], perm[3]];
  const [coneAM, coneAR] = cPair[0] < cPair[1] ? [cPair[0], cPair[1]] : [cPair[1], cPair[0]];
  return { mode: "split", coneAM, coneAR, handlesPicked: perm[0] < 2 };
}
function o33Centered(L, tw, bo, tauO = 0, { commas = null, thetas = null, perm = [0, 2, 1, 3], dark = false, k = "o33" } = {}) {
  const mp = o33Mapping(perm), ord = (FAMILIES2[k] || FAMILIES2.o33).baseOrders;
  const hb = bo / 2;
  const BLUE2 = dark ? [0.337, 0.706, 0.914] : [0, 0.447, 0.698];
  let cut, d2, mDist;
  const rawPos = new Array(4), rawPartner = new Array(4), clsOfFeat = new Array(4).fill(-1);
  const symPos = new Array(4), symPartner = new Array(4);
  const handleLinesSym = [];
  if (mp.mode === "mixed") {
    cut = buildO33Mixed(L, tw, bo, tauO, ord[mp.lowerCone], ord[mp.upperCone]);
    rawPos[0] = cut.gP(hb);
    rawPartner[0] = cut.A_R;
    rawPos[1] = cut.gM(hb);
    rawPartner[1] = cut.B_R;
    rawPos[mp.lowerCone] = cut.A_R;
    rawPartner[mp.lowerCone] = cut.gP(hb);
    clsOfFeat[mp.lowerCone] = cut.A.cls[cut.vertA];
    rawPos[mp.upperCone] = cut.B_R;
    rawPartner[mp.upperCone] = cut.gM(hb);
    clsOfFeat[mp.upperCone] = cut.A.cls[cut.vertB];
    symPos[0] = cut.gP_s(hb);
    symPartner[0] = cut.A_Rs;
    symPos[1] = cut.gM_s(hb);
    symPartner[1] = cut.B_Rs;
    symPos[mp.lowerCone] = cut.A_Rs;
    symPartner[mp.lowerCone] = cut.gP_s(hb);
    symPos[mp.upperCone] = cut.B_Rs;
    symPartner[mp.upperCone] = cut.gM_s(hb);
    const usesLower = perm[0] === 0 || perm[1] === 0;
    d2 = usesLower ? cut.Ddist : cut.DdistUp;
    mDist = usesLower ? segDistToXAxis(cut.A_Rs, cut.gP_s(hb)) : segDistToXAxis(cut.B_Rs, cut.gM_s(hb));
    handleLinesSym.push([cut.gP_s(-hb), cut.gP_s(hb)]);
    handleLinesSym.push([cut.gP_s(0), offH(-cut.symShift, Math.max(0.05, cut.hG - 0.14), -1)]);
    handleLinesSym.push([cut.gM_s(0), offH(cut.symShift, Math.max(0.05, cut.hGu - 0.14), 1)]);
  } else {
    cut = buildO33Split(L, tw, bo, tauO, ord[mp.coneAM], ord[mp.coneAR]);
    rawPos[0] = cut.cP(hb);
    rawPartner[0] = cut.cM(-hb);
    rawPos[1] = cut.cM(-hb);
    rawPartner[1] = cut.cP(hb);
    rawPos[mp.coneAM] = cut.AM;
    rawPartner[mp.coneAM] = cut.AR;
    clsOfFeat[mp.coneAM] = cut.A.cls[1];
    rawPos[mp.coneAR] = cut.AR;
    rawPartner[mp.coneAR] = cut.AM;
    clsOfFeat[mp.coneAR] = cut.A.cls[2];
    symPos[0] = cut.cP_s(hb);
    symPartner[0] = cut.cM_s(-hb);
    symPos[1] = cut.cM_s(-hb);
    symPartner[1] = cut.cP_s(hb);
    symPos[mp.coneAM] = cut.AM_s;
    symPartner[mp.coneAM] = cut.AR_s;
    symPos[mp.coneAR] = cut.AR_s;
    symPartner[mp.coneAR] = cut.AM_s;
    d2 = mp.handlesPicked ? cut.Doo : pairDistance(cut.pAM, cut.pAR, L);
    mDist = mp.handlesPicked ? segDistToXAxis(cut.cP_s(hb), cut.cM_s(-hb)) : treeToCut(cut.pAM, cut.pAR, L).m;
    const t = tw * L;
    handleLinesSym.push([cut.cP_s(-hb), cut.cP_s(hb)]);
    handleLinesSym.push([cut.cP_s(0), offH(t - L / 4 - cut.symShift, Math.max(0.05, cut.ho - 0.14), 1)]);
    handleLinesSym.push([cut.cM_s(0), offH(t + L / 4 - cut.symShift, Math.max(0.05, cut.ho - 0.14), 1)]);
  }
  const pL_sym = symPos[perm[0]], pR_sym = symPos[perm[1]];
  const P_symToPair = psuInv(psuFrame(midH(pL_sym, pR_sym), pR_sym));
  const P_psu = psuMul(P_symToPair, psuBoostX(-cut.symShift));
  const Pmat = psuToSO21(P_psu);
  const M_s2p = psuToSO21(P_symToPair);
  const toPairFromSym = (v) => GH.norm(apply(M_s2p, v));
  const { D, A } = buildCenteredDomain(cut.symVerts, cut.edges, P_symToPair);
  const home = perm.map((f) => toPairFromSym(symPos[f]));
  const canonPartners = perm.map((f) => toPairFromSym(symPartner[f]));
  const shapes = placeCommas(GH, k, perm, home, canonPartners, commas, thetas);
  const featDots = [perm[0], perm[1]].filter((f) => f < 2).map((f) => toPairFromSym(symPos[f]));
  const marks = [clsOfFeat[perm[0]], clsOfFeat[perm[1]]].filter((c) => c >= 0);
  const x0_sym = axisCoords(I3, midH(pL_sym, pR_sym)).u;
  const extraLines = [
    { a: toPairFromSym(handleLinesSym[0][0]), b: toPairFromSym(handleLinesSym[0][1]), color: BLUE2, width: 2.3, alpha: 0.9, steps: 6, role: "o" },
    { a: toPairFromSym(handleLinesSym[1][0]), b: toPairFromSym(handleLinesSym[1][1]), color: BLUE2, width: 2.2, alpha: 0.9, steps: 3, role: "o" },
    { a: toPairFromSym(handleLinesSym[2][0]), b: toPairFromSym(handleLinesSym[2][1]), color: BLUE2, width: 2.2, alpha: 0.9, steps: 3, role: "o" }
  ];
  return {
    D,
    A,
    cut,
    mp,
    home,
    cutSeg: [toPairFromSym(offH(x0_sym - L / 2, 0, 1)), toPairFromSym(offH(x0_sym + L / 2, 0, 1))],
    treeSeg: [home[0], home[1]],
    farTreeSeg: [home[2], home[3]],
    Pmat,
    P_psu,
    rawPos,
    rawPartner,
    featDots,
    marks,
    extraLines,
    d: d2,
    mDist,
    shapes,
    markRefs: buildMarkRefs(GH, k, perm, D, A, home, canonPartners, thetas)
  };
}
function alignToSlotPsu(M_cone_psu, Qcut_psu, oldVert, targetU, Lp) {
  const g0 = psuMul(Qcut_psu, M_cone_psu);
  const q = apply(psuToSO21(g0), oldVert);
  const m = Math.round((axisCoords(I3, q).u - targetU) / Lp);
  return psuMul(psuBoostX(-m * Lp), g0);
}
function recutConeFeat(state, i, j) {
  const { k, perm, L, tw, thetas } = state;
  const fam = FAMILIES2[k], fi = fam.featIdx;
  if (i === j || i < 0 || i > 3 || j < 0 || j > 3) throw new Error("recutConeFeat: invalid pair");
  const bParam = state.b ?? fam.defaultB;
  const tauC = state.tau ?? fam.defaultTau ?? 0;
  const b = (fam.bMult || 1) * bParam;
  const oldC = coneFeatCentered(k, L, tw, bParam, tauC, { perm, thetas });
  const others = [0, 1, 2, 3].filter((x) => x !== i && x !== j);
  const newPerm = [i, j, others[0], others[1]];
  const mp1 = coneFeatMapping(k, newPerm);
  if (mp1.lowerCone === oldC.mp.lowerCone) {
    const newC2 = coneFeatCentered(k, L, tw, bParam, tauC, { perm: newPerm, thetas });
    const Q_psu2 = psuMul(newC2.P_psu, psuInv(oldC.P_psu));
    return { k, perm: newPerm, orders: newPerm.map((c) => fam.baseOrders[c]), L, tw, b: bParam, tau: tauC, thetas: thetas.slice(), Q: psuToSO21(Q_psu2), invQ: psuToSO21(psuInv(Q_psu2)) };
  }
  const g0 = oldC.cut;
  const fromUM = mp1.lowerCone === oldC.mp.upperMin;
  let best = null;
  for (let km = -2; km <= 2; km++) {
    const Tk_psu = psuBoostX(km * L), Tk = boostX(km * L);
    const Ak = offH(km * L + L / 2, g0.hA, -1);
    const RAk_psu = psuRotAtX(km * L + L / 2, g0.hA, -1, TAU5 / g0.ord.low);
    const FLk = apply(Tk, g0.F_L), FRk = apply(Tk, g0.F_R);
    let Tnew_psu, Anew, U1, U2, gL, gR, cL = null, cR = null, mapOldLower_psu, mapOldUM_psu, mapOldUR_psu;
    if (fromUM) {
      Tnew_psu = psuMul(RAk_psu, g0.R_UR_psu);
      Anew = g0.UM;
      U1 = Ak;
      U2 = g0.UR;
      gL = apply(g0.R_UM, FLk);
      gR = apply(g0.R_UM, FRk);
      if (fam.mode === "cone-star3") {
        cL = apply(g0.R_UM, apply(Tk, g0.crL));
        cR = apply(g0.R_UM, apply(Tk, g0.crR));
      }
      mapOldUM_psu = psuI();
      mapOldLower_psu = Tk_psu;
      mapOldUR_psu = psuI();
    } else {
      Tnew_psu = psuMul(g0.R_UM_psu, RAk_psu);
      Anew = g0.UR;
      U1 = g0.UM;
      U2 = Ak;
      const invRAk = psuToSO21(psuInv(RAk_psu));
      gL = apply(invRAk, FLk);
      gR = apply(invRAk, FRk);
      if (fam.mode === "cone-star3") {
        cL = apply(invRAk, apply(Tk, g0.crL));
        cR = apply(invRAk, apply(Tk, g0.crR));
      }
      mapOldUR_psu = psuI();
      mapOldUM_psu = psuI();
      mapOldLower_psu = Tk_psu;
    }
    if (Math.abs(Tnew_psu[0]) <= 1 + 1e-7) continue;
    const len = 2 * Math.acosh(Math.max(1, Math.abs(Tnew_psu[0])));
    if (!best || len < best.len) best = { km, Tnew_psu, Anew, U1, U2, gL, gR, cL, cR, mapOldLower_psu, mapOldUM_psu, mapOldUR_psu, len };
  }
  const ax = psuAxisOfTrans(best.Tnew_psu);
  const Lp = ax.len;
  let invF_psu = ax.invF;
  if (axisCoords(psuToSO21(invF_psu), best.Anew).h > 0) invF_psu = psuMul(psuRot(PI), invF_psu);
  const g2 = geodesicCoordsInFrame(psuToSO21(invF_psu), best.gL, best.gR);
  const Qcut_psu = psuMul(psuBoostX(-g2.u), invF_psu);
  const Qcut = psuToSO21(Qcut_psu);
  const conePtInBest = { [mp1.lowerCone]: best.Anew, [fromUM ? oldC.mp.lowerCone : oldC.mp.upperMin]: best.U1, [fromUM ? oldC.mp.upperMax : oldC.mp.lowerCone]: best.U2 };
  const coneMapInOld = { [oldC.mp.lowerCone]: best.mapOldLower_psu, [oldC.mp.upperMin]: best.mapOldUM_psu, [oldC.mp.upperMax]: best.mapOldUR_psu };
  const cUM = axisCoords(Qcut, conePtInBest[mp1.upperMin]);
  const twP = wrapHalf(cUM.u / Lp);
  let tauCp = tauC;
  if (fam.mode === "cone-star3") {
    const qMid = midH(apply(Qcut, best.cL), apply(Qcut, best.cR));
    const { hG: hGp } = pantsConeCuff(fam.baseOrders[mp1.lowerCone], b, Lp);
    const Fgam = GH.frame([0, -Math.sinh(hGp), Math.cosh(hGp)], [Math.sinh(1), -Math.cosh(1) * Math.sinh(hGp), Math.cosh(1) * Math.cosh(hGp)]);
    const qm = apply(invH(Fgam), qMid);
    tauCp = wrapHalf(Math.atanh(qm[0] / qm[2]) / b);
  }
  const newC = coneFeatCentered(k, Lp, twP, bParam, tauCp, { perm: newPerm, thetas });
  const targetU = { [mp1.lowerCone]: Lp / 2, [mp1.upperMin]: twP * Lp, [mp1.upperMax]: twP * Lp + Lp / 2 };
  const newThetas = thetas.slice();
  for (const cIdx of [mp1.lowerCone, mp1.upperMin, mp1.upperMax]) {
    const M_cut_psu = alignToSlotPsu(coneMapInOld[cIdx], Qcut_psu, oldC.rawPos[cIdx], targetU[cIdx], Lp);
    newThetas[cIdx] = thetas[cIdx] + thetaDeltaPsu(oldC.rawPos[cIdx], oldC.rawPartner[cIdx], newC.rawPos[cIdx], newC.rawPartner[cIdx], M_cut_psu);
  }
  const Q_psu = psuMul(newC.P_psu, psuMul(Qcut_psu, psuInv(oldC.P_psu)));
  return { k, perm: newPerm, orders: newPerm.map((c) => fam.baseOrders[c]), L: Lp, tw: twP, b: bParam, tau: tauCp, thetas: newThetas, Q: psuToSO21(Q_psu), invQ: psuToSO21(psuInv(Q_psu)) };
}
function recutO33(state, i, j) {
  const { perm, L, tw, thetas } = state;
  const k = FAMILIES2[state.k] ? state.k : "o33", fam = FAMILIES2[k], ord = fam.baseOrders;
  if (i === j || i < 0 || i > 3 || j < 0 || j > 3) throw new Error("recutO33: invalid pair");
  const bo = state.b ?? fam.defaultB;
  const tauO = state.tau ?? fam.defaultTau;
  const hb = bo / 2;
  const oldC = o33Centered(L, tw, bo, tauO, { perm, thetas, k });
  const others = [0, 1, 2, 3].filter((x) => x !== i && x !== j);
  const newPerm = [i, j, others[0], others[1]];
  const mp1 = o33Mapping(newPerm);
  if (mp1.mode === oldC.mp.mode && (mp1.mode === "split" || mp1.lowerCone === oldC.mp.lowerCone)) {
    const newC2 = o33Centered(L, tw, bo, tauO, { perm: newPerm, thetas, k });
    const Q_psu2 = psuMul(newC2.P_psu, psuInv(oldC.P_psu));
    return { k, perm: newPerm, orders: newPerm.map((c) => fam.baseOrders[c]), L, tw, b: bo, tau: tauO, thetas: thetas.slice(), Q: psuToSO21(Q_psu2), invQ: psuToSO21(psuInv(Q_psu2)) };
  }
  const g0 = oldC.cut;
  let Qcut_psu, Qcut, Lp, twP, tauOp, M_cone2_pre_psu, M_cone3_pre_psu, oldV2, oldV3, targetU2, targetU3;
  const newLowerIs = (c) => mp1.mode === "mixed" ? mp1.lowerCone === c : mp1.coneAM === c;
  if (oldC.mp.mode === "mixed" && mp1.mode === "split") {
    const t = tw * L;
    let best = null;
    for (let km = -2; km <= 2; km++) {
      const Tk_psu = psuBoostX(km * L), Bk = offH(t + km * L + L / 2, g0.hB, 1);
      const R_Bk_psu = psuRotAtX(t + km * L + L / 2, g0.hB, 1, TAU5 / g0.pUp);
      const Tsp_psu = psuMul(g0.R_AR_psu, R_Bk_psu);
      if (Math.abs(Tsp_psu[0]) <= 1 + 1e-7) continue;
      const len = 2 * Math.acosh(Math.max(1, Math.abs(Tsp_psu[0])));
      if (!best || len < best.len) best = { km, Tk_psu, Tk: boostX(km * L), Bk, Tsp_psu, len };
    }
    const ax = psuAxisOfTrans(best.Tsp_psu);
    Lp = ax.len;
    let invF_psu = ax.invF;
    const hConeSp = axisCoords(psuToSO21(invF_psu), g0.A_R).h;
    const coneAbove = Math.abs(hConeSp) > 1e-7 ? hConeSp > 0 : geodesicCoordsInFrame(psuToSO21(invF_psu), g0.gP(-hb), g0.gP(hb)).h < 0;
    if (coneAbove) invF_psu = psuMul(psuRot(PI), invF_psu);
    const posAM = newLowerIs(oldC.mp.lowerCone) ? g0.A_R : best.Bk;
    Qcut_psu = psuMul(psuBoostX(-axisCoords(psuToSO21(invF_psu), posAM).u), invF_psu);
    Qcut = psuToSO21(Qcut_psu);
    const cgP = geodesicCoordsInFrame(Qcut, g0.gP(-hb), g0.gP(hb));
    const cgM = geodesicCoordsInFrame(Qcut, apply(best.Tk, g0.gM(-hb)), apply(best.Tk, g0.gM(hb)));
    twP = wrapHalf((cgP.u + Lp / 4) / Lp);
    const { ho } = handleSplitGeom(bo, Lp);
    const Fm_psu = psuMul(psuBoostX(cgM.u), psuBoostFrom0([0, Math.sinh(ho), Math.cosh(ho)]));
    const gM_p = psuMul(Qcut_psu, psuMul(best.Tk_psu, g0.H_glue_psu));
    const footRaw = apply(psuToSO21(psuInv(Qcut_psu)), cgP.footOnGam);
    const img = apply(psuToSO21(gM_p), footRaw);
    tauOp = wrapHalf(axisCoords(psuToSO21(psuInv(Fm_psu)), img).u / bo);
    const cL = oldC.mp.lowerCone, cU = oldC.mp.upperCone;
    const uOf = { [cL]: mp1.coneAM === cL ? 0 : Lp / 2, [cU]: mp1.coneAM === cU ? 0 : Lp / 2 };
    const mOf = { [cL]: psuI(), [cU]: best.Tk_psu };
    M_cone2_pre_psu = mOf[2];
    M_cone3_pre_psu = mOf[3];
    oldV2 = oldC.rawPos[2];
    oldV3 = oldC.rawPos[3];
    targetU2 = uOf[2];
    targetU3 = uOf[3];
  } else if (oldC.mp.mode === "split" && mp1.mode === "mixed") {
    const lowIsOldAM = mp1.lowerCone === oldC.mp.coneAM;
    const Acone = lowIsOldAM ? g0.AM : g0.AL;
    const R_Acone_psu = lowIsOldAM ? g0.R_AM_psu : g0.R_AL_psu;
    const Tmix_psu = psuMul(psuInv(R_Acone_psu), psuInv(g0.ToP_psu));
    const ax = psuAxisOfTrans(Tmix_psu);
    Lp = ax.len;
    let invF_psu = ax.invF;
    if (axisCoords(psuToSO21(invF_psu), Acone).h > 0) invF_psu = psuMul(psuRot(PI), invF_psu);
    const cgP0 = geodesicCoordsInFrame(psuToSO21(invF_psu), g0.cP(-hb), g0.cP(hb));
    Qcut_psu = psuMul(psuBoostX(-cgP0.u), invF_psu);
    Qcut = psuToSO21(Qcut_psu);
    const cgP = geodesicCoordsInFrame(Qcut, g0.cP(-hb), g0.cP(hb));
    const cgM = geodesicCoordsInFrame(Qcut, g0.cM(-hb), g0.cM(hb));
    twP = wrapHalf(cgM.u / Lp);
    const { hG: hGp } = pantsConeCuff(ord[mp1.upperCone], bo, Lp);
    const Fm_psu = psuMul(psuBoostX(cgM.u), psuBoostFrom0([0, Math.sinh(hGp), Math.cosh(hGp)]));
    const footRaw = apply(psuToSO21(psuInv(Qcut_psu)), cgP.footOnGam);
    const img = apply(psuToSO21(psuMul(Qcut_psu, g0.H_glue_psu)), footRaw);
    tauOp = wrapHalf(axisCoords(psuToSO21(psuInv(Fm_psu)), img).u / bo);
    const cLow = mp1.lowerCone, cUp = mp1.upperCone;
    const mLow = lowIsOldAM ? psuI() : psuBoostX(-L);
    const mUp = psuI();
    const mOf = { [cLow]: mLow, [cUp]: mUp };
    const uOf = { [cLow]: Lp / 2, [cUp]: twP * Lp + Lp / 2 };
    M_cone2_pre_psu = mOf[2];
    M_cone3_pre_psu = mOf[3];
    oldV2 = oldC.rawPos[2];
    oldV3 = oldC.rawPos[3];
    targetU2 = uOf[2];
    targetU3 = uOf[3];
  } else {
    const t = tw * L;
    let best = null;
    for (let km = -2; km <= 2; km++) {
      const Tk_psu = psuBoostX(km * L), Bk = offH(t + km * L + L / 2, g0.hB, 1);
      const RBk_psu = psuRotAtX(t + km * L + L / 2, g0.hB, 1, TAU5 / g0.pUp);
      const Tnew_psu = psuMul(psuInv(RBk_psu), g0.ToP_psu);
      if (Math.abs(Tnew_psu[0]) <= 1 + 1e-7) continue;
      const len = 2 * Math.acosh(Math.max(1, Math.abs(Tnew_psu[0])));
      if (!best || len < best.len) best = { km, Tk_psu, Tk: boostX(km * L), Bk, RBk_psu, Tnew_psu, len };
    }
    const ax = psuAxisOfTrans(best.Tnew_psu);
    Lp = ax.len;
    let invF_psu = ax.invF;
    if (axisCoords(psuToSO21(invF_psu), best.Bk).h > 0) invF_psu = psuMul(psuRot(PI), invF_psu);
    const cgP0 = geodesicCoordsInFrame(psuToSO21(invF_psu), g0.gP(-hb), g0.gP(hb));
    Qcut_psu = psuMul(psuBoostX(-cgP0.u), invF_psu);
    Qcut = psuToSO21(Qcut_psu);
    const cgP = geodesicCoordsInFrame(Qcut, g0.gP(-hb), g0.gP(hb));
    const cgM = geodesicCoordsInFrame(Qcut, apply(best.Tk, g0.gM(-hb)), apply(best.Tk, g0.gM(hb)));
    twP = wrapHalf(cgM.u / Lp);
    const { hG: hGp } = pantsConeCuff(ord[mp1.upperCone], bo, Lp);
    const Fm_psu = psuMul(psuBoostX(cgM.u), psuBoostFrom0([0, Math.sinh(hGp), Math.cosh(hGp)]));
    const footRaw = apply(psuToSO21(psuInv(Qcut_psu)), cgP.footOnGam);
    const img = apply(psuToSO21(psuMul(Qcut_psu, psuMul(best.Tk_psu, g0.H_glue_psu))), footRaw);
    tauOp = wrapHalf(axisCoords(psuToSO21(psuInv(Fm_psu)), img).u / bo);
    const cLowNew = mp1.lowerCone, cUpNew = mp1.upperCone;
    const mOf = { [cLowNew]: best.Tk_psu, [cUpNew]: psuInv(best.RBk_psu) };
    const uOf = { [cLowNew]: Lp / 2, [cUpNew]: twP * Lp + Lp / 2 };
    M_cone2_pre_psu = mOf[2];
    M_cone3_pre_psu = mOf[3];
    oldV2 = oldC.rawPos[2];
    oldV3 = oldC.rawPos[3];
    targetU2 = uOf[2];
    targetU3 = uOf[3];
  }
  const newC = o33Centered(Lp, twP, bo, tauOp, { perm: newPerm, thetas, k });
  const newThetas = thetas.slice();
  for (const [cIdx, M_pre_psu, oldV, tU] of [[2, M_cone2_pre_psu, oldV2, targetU2], [3, M_cone3_pre_psu, oldV3, targetU3]]) {
    const M_cut_psu = alignToSlotPsu(M_pre_psu, Qcut_psu, oldV, tU, Lp);
    newThetas[cIdx] = thetas[cIdx] + thetaDeltaPsu(oldC.rawPos[cIdx], oldC.rawPartner[cIdx], newC.rawPos[cIdx], newC.rawPartner[cIdx], M_cut_psu);
  }
  const Q_psu = psuMul(newC.P_psu, psuMul(Qcut_psu, psuInv(oldC.P_psu)));
  return { k, perm: newPerm, orders: newPerm.map((c) => fam.baseOrders[c]), L: Lp, tw: twP, b: bo, tau: tauOp, thetas: newThetas, Q: psuToSO21(Q_psu), invQ: psuToSO21(psuInv(Q_psu)) };
}
function recut(state, i, j) {
  const mode = FAMILIES2[state.k]?.mode;
  let res;
  if (mode === "pillow") res = recut2222(state, i, j);
  else if (mode === "cones") res = recutH(state, i, j);
  else if (mode === "handle") return recutO33(state, i, j);
  else return recutConeFeat(state, i, j);
  return { ...res, b: state.b ?? 0, tau: state.tau ?? 0 };
}
function reduceSuperbase(e1, e2, tol = 1e-13) {
  let Va = [1, 0], Vb = [0, 1], Vc = [-1, -1];
  const comb = (r) => [r[0] * e1[0] + r[1] * e2[0], r[0] * e1[1] + r[1] * e2[1]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  for (let n = 0; n < 1e4; n++) {
    const va = comb(Va), vb = comb(Vb), vc = comb(Vc);
    const dab = dot(va, vb), dac = dot(va, vc), dbc = dot(vb, vc);
    if (dab > tol) {
      [Vb, Vc] = [[-Vb[0], -Vb[1]], [Vb[0] - Va[0], Vb[1] - Va[1]]];
    } else if (dac > tol) {
      [Vb, Vc] = [[Vc[0] - Va[0], Vc[1] - Va[1]], [-Vc[0], -Vc[1]]];
    } else if (dbc > tol) {
      [Va, Vc] = [[Vc[0] - Vb[0], Vc[1] - Vb[1]], [-Vc[0], -Vc[1]]];
    } else {
      const sig = Va[0] * Vb[1] - Va[1] * Vb[0];
      return { Va, Vb, Vc, va, vb, vc, sig };
    }
  }
  throw new Error("reduceSuperbase: failed to converge");
}
function pillowCentered(ell, tw, { commas = null, thetas = null, perm = [0, 1, 2, 3] } = {}) {
  const w = 1 / ell, s = 2 * ell * tw;
  const V = [
    [-ell / 2, 0, 1],
    [ell / 2, 0, 1],
    [1.5 * ell, 0, 1],
    [1.5 * ell + s, w, 1],
    [ell / 2 + s, w, 1],
    [-ell / 2 + s, w, 1]
  ];
  const edges = [{ to: 1, rev: false }, { to: 0, rev: false }, { to: 5, rev: false }, { to: 4, rev: false }, { to: 3, rev: false }, { to: 2, rev: false }];
  const D = makeDomain(GE, V, edges);
  const A = analyse(D);
  const home = [V[0], V[1], V[5], V[4]];
  const partners = [home[1], home[0], home[3], home[2]];
  const shapes = placeCommas(GE, "2222", perm, home, partners, commas, thetas);
  return {
    D,
    A,
    home,
    treeSeg: [V[0], V[2]],
    farTreeSeg: [V[5], V[3]],
    cutSeg: [[-ell / 2 + s / 2, w / 2, 1], [1.5 * ell + s / 2, w / 2, 1]],
    shapes,
    markRefs: buildMarkRefs(GE, "2222", perm, D, A, home, partners, thetas)
  };
}
function recut2222(state, i, j) {
  const { perm, L: ell, tw, thetas } = state;
  if (i === j || i < 0 || i > 3 || j < 0 || j > 3) throw new Error("recut2222: invalid pair");
  const w = 1 / ell, s = 2 * ell * tw;
  const e1 = [ell, 0], e2 = [s, w];
  const slotPos = [
    [-ell / 2, 0],
    [ell / 2, 0],
    [-ell / 2 + s, w],
    [ell / 2 + s, w]
  ];
  const parity = [[0, 0], [1, 0], [0, 1], [1, 1]];
  const slotA = perm.indexOf(i), slotB = perm.indexOf(j);
  const pa = parity[slotA], pb = parity[slotB];
  const dp = [pa[0] ^ pb[0], pa[1] ^ pb[1]];
  const { va, vb, vc, sig } = reduceSuperbase(e1, e2);
  let v, u;
  if (dp[0] === 1 && dp[1] === 0) {
    v = va;
    u = [sig * vb[0], sig * vb[1]];
  } else if (dp[0] === 0 && dp[1] === 1) {
    v = vb;
    u = [sig * vc[0], sig * vc[1]];
  } else {
    v = vc;
    u = [sig * va[0], sig * va[1]];
  }
  const A0 = slotPos[slotA];
  let bestDist = Infinity, bestSign = 1, bestA = A0;
  for (const sgn of [1, -1]) {
    const vs = [sgn * v[0], sgn * v[1]];
    const target = [-(A0[0] + vs[0] / 2), -(A0[1] + vs[1] / 2)];
    const m = Math.round((target[0] - s / w * target[1]) / (2 * ell));
    const n = Math.round(target[1] / (2 * w));
    const Ax = A0[0] + 2 * (m * e1[0] + n * e2[0]), Ay = A0[1] + 2 * (m * e1[1] + n * e2[1]);
    const mx = Ax + vs[0] / 2, my = Ay + vs[1] / 2;
    const d2 = mx * mx + my * my;
    if (d2 < bestDist - 1e-12) {
      bestDist = d2;
      bestSign = sgn;
      bestA = [Ax, Ay];
    }
  }
  const vDir = [bestSign * v[0], bestSign * v[1]];
  const uDir = [bestSign * u[0], bestSign * u[1]];
  const ellP = Math.hypot(vDir[0], vDir[1]);
  const twP = (uDir[0] * vDir[0] + uDir[1] * vDir[1]) / (2 * ellP * ellP);
  const mod2 = (x) => (Math.round(x) % 2 + 2) % 2;
  const invE = (px, py) => [(px - s / w * py) / ell, py / w];
  const [cu0, cv0] = invE(bestA[0] + uDir[0] - -ell / 2, bestA[1] + uDir[1]);
  const cPar = [mod2(cu0), mod2(cv0)];
  const others = [0, 1, 2, 3].filter((idx) => idx !== slotA && idx !== slotB);
  const slotC = parity[others[0]][0] === cPar[0] && parity[others[0]][1] === cPar[1] ? others[0] : others[1];
  const slotD = others[0] === slotC ? others[1] : others[0];
  const oldPartnerVec = [
    [e1[0], e1[1]],
    [-e1[0], -e1[1]],
    [e1[0], e1[1]],
    [-e1[0], -e1[1]]
  ];
  const newPerm = [perm[slotA], perm[slotB], perm[slotC], perm[slotD]];
  const newPartnerVec = [vDir, [-vDir[0], -vDir[1]], vDir, [-vDir[0], -vDir[1]]];
  const oldSlotOfNew = [slotA, slotB, slotC, slotD];
  const newThetas = thetas.slice();
  for (let slot = 0; slot < 4; slot++) {
    const cone = newPerm[slot];
    const ov = oldPartnerVec[oldSlotOfNew[slot]];
    const nv = newPartnerVec[slot];
    newThetas[cone] = thetas[cone] + (Math.atan2(ov[1], ov[0]) - Math.atan2(nv[1], nv[0]));
  }
  const Bnew = [bestA[0] + vDir[0], bestA[1] + vDir[1]];
  const Q = GE.fix(GE.fit([bestA[0], bestA[1], 1], [Bnew[0], Bnew[1], 1], [-ellP / 2, 0, 1], [ellP / 2, 0, 1], false), 1);
  return {
    k: "2222",
    perm: newPerm,
    orders: [2, 2, 2, 2],
    L: ellP,
    tw: twP,
    thetas: newThetas,
    Q,
    invQ: GE.fix(inv(Q), 1)
  };
}
function centredFor(state, { dark = false, commas = null } = {}) {
  const fam = FAMILIES2[state.k];
  if (!commas) commas = paisley.specsAt(state.print || paisley.print(state.k), state);
  if (fam.mode === "pillow") return pillowCentered(state.L, state.tw, { thetas: state.thetas, perm: state.perm, commas });
  if (fam.mode === "cones") return fourConeCentered(state.orders, state.L, state.tw, { thetas: state.thetas, perm: state.perm, k: state.k, commas });
  if (fam.mode === "handle") return o33Centered(state.L, state.tw, state.b ?? fam.defaultB, state.tau ?? fam.defaultTau, { thetas: state.thetas, perm: state.perm, dark, k: state.k, commas });
  return coneFeatCentered(state.k, state.L, state.tw, state.b ?? fam.defaultB, state.tau ?? fam.defaultTau ?? 0, { thetas: state.thetas, perm: state.perm, commas });
}
var paisley = createPaisley({ families: FAMILIES2, centred: (st, commas) => centredFor(st, { commas }), GH, GE });
function retiePrint(after, before) {
  const pr = before.print || paisley.print(before.k);
  return paisley.retie({ ...after, print: null }, { ...pr, specs: paisley.specsAt(pr, before) || pr.specs, fit: 1 });
}
var linkedCache = /* @__PURE__ */ new Map();
function linkedPrint(k, perm) {
  const fam = FAMILIES2[k], target = perm.join("");
  if (!fam || target === fam.defaultM) return null;
  const cacheKey = k + " " + target;
  if (linkedCache.has(cacheKey)) return linkedCache.get(cacheKey);
  let out = null;
  try {
    const p0 = fam.defaultM.split("").map(Number);
    const st0 = { k, perm: p0, orders: p0.map((c) => fam.baseOrders[c]), L: fam.defaultL, tw: fam.defaultTw, b: fam.defaultB ?? 0, tau: fam.defaultTau ?? 0, thetas: defaultCommas(k).map((sp) => sp ? sp.theta : 0) };
    const seen = /* @__PURE__ */ new Map([[fam.defaultM, { st: st0, prev: null }]]);
    let frontier = [st0];
    for (let depth = 0; depth < 4 && !seen.has(target) && frontier.length; depth++) {
      const next = [];
      for (const st of frontier) for (const [i, j] of [[0, 1], [2, 3], [0, 2], [1, 3], [1, 2], [0, 3]]) {
        let r = null;
        try {
          r = recut(st, i, j);
        } catch (err) {
          continue;
        }
        const key = r.perm.join("");
        if (seen.has(key)) continue;
        const st1 = { k, perm: r.perm, orders: r.orders, L: r.L, tw: r.tw, b: r.b ?? st.b, tau: r.tau ?? st.tau, thetas: r.thetas };
        seen.set(key, { st: st1, prev: st });
        next.push(st1);
      }
      frontier = next;
    }
    const hit = seen.get(target);
    if (hit && hit.prev) out = { print: retiePrint(hit.st, hit.prev), thetas: hit.st.thetas.slice(), base: { L: hit.st.L, tw: hit.st.tw, b: hit.st.b, tau: hit.st.tau } };
  } catch (err) {
    out = null;
  }
  linkedCache.set(cacheKey, out);
  return out;
}

// standalone/pqrs-pillows/src/flips.js
var PI2 = Math.PI;
var TAU6 = 2 * PI2;
var TIE = 1e-9;
var even = (j) => (j % 2 + 2) % 2 === 0;
var cosPi = (n) => Math.cos(PI2 / n);
var offH2 = (x, h, sgn) => [Math.sinh(x) * Math.cosh(h), sgn * Math.sinh(h), Math.cosh(x) * Math.cosh(h)];
var midH2 = (a, b) => GH.norm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
var turns = (a) => Math.ceil(a / TAU6 - 0.5);
var principal = (a) => a - TAU6 * turns(a);
var toDisc = (v) => [v[0] / v[2], v[1] / v[2]];
var onH = (v) => [v[0], v[1], Math.sqrt(1 + v[0] * v[0] + v[1] * v[1])];
var boostTo02 = (p) => {
  const [x, y, z] = p, k = 1 / (z + 1);
  return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z];
};
var psuFrame2 = (p, q) => {
  const s = Math.sqrt(2 * (p[2] + 1)), qr = apply(boostTo02(p), q), th = Math.atan2(qr[1], qr[0]);
  return psuMul([s / 2, 0, p[0] / s, p[1] / s, 0], [Math.cos(th / 2), Math.sin(th / 2), 0, 0, 0]);
};
function ang(G, P, U, V) {
  const F = G.frame(P, U), v = G.toward(P, V);
  return Math.atan2(G.form(v, [F[1], F[4], F[7]]), G.form(v, [F[0], F[3], F[6]]));
}
var isFlat = (state) => state.orders.every((n) => n === 2);
function naturalIndex(state) {
  return state.tw >= -1e-12 ? -1 : 0;
}
function kernel(orders, L, tw) {
  const o = orders;
  if (!o || o.length !== 4 || o.some((n) => !(n >= 2))) throw new Error("flips: a state of four cone points is wanted");
  const slotY = (j) => even(j) ? 2 : 3;
  if (o.every((n) => n === 2)) {
    const ell = L, w = 1 / ell, s2 = 2 * ell * tw;
    const X3 = (j) => [-ell / 2 + j * ell, 0, 1], Y2 = (j) => [-ell / 2 + s2 + j * ell, w, 1];
    const solve2 = (u0, u1, ap) => {
      const pt = ([row, j]) => row ? Y2(j) : X3(j), U0 = pt(u0), U1 = pt(u1), A = pt(ap);
      const ex = U1[0] - U0[0], ey = U1[1] - U0[1], l1 = Math.hypot(ex, ey);
      const mx = (U0[0] + U1[0]) / 2, my = (U0[1] + U1[1]) / 2;
      const x = ((A[0] - mx) * ex + (A[1] - my) * ey) / l1, h = (-(A[0] - mx) * ey + (A[1] - my) * ex) / l1;
      return { L: l1, step: l1, x, err: Math.abs(h * l1 - 1) };
    };
    return {
      kind: "E",
      G: GE,
      o,
      L,
      tw,
      step: ell,
      slotY,
      solve: solve2,
      X: X3,
      Y: Y2,
      halfTrace: (len) => len,
      // on the plane a loop is measured by its Length itself
      fit: (U0, U1) => GE.fix(GE.fit(U0, U1, X3(0), X3(1), false), 1),
      back: (Q) => GE.fix(inv(Q), 1),
      own: () => ({
        seg: [[-ell / 2 + s2 / 2, w / 2, 1], [1.5 * ell + s2 / 2, w / 2, 1]],
        // one period of the line half-way between the rows
        ends: null,
        dir: [1, 0],
        onTree: null,
        T: [1, 0, -2 * ell, 0, 1, 0, 0, 0, 1]
      })
    };
  }
  const [p, q, r, s] = o, c = L / 2, t = tw * L;
  const hA = hgt(p, q, L), hB = hgt(q, p, L), hC = hgt(r, s, L), hD = hgt(s, r, L);
  const shift = t >= 0 ? -c / 2 + t / 2 : c / 2 + t / 2;
  const S2P = psuInv(psuFrame2(midH2(offH2(-c / 2 - shift, hA, -1), offH2(c / 2 - shift, hB, -1)), offH2(c / 2 - shift, hB, -1)));
  const M = psuToSO21(S2P), P = psuToSO21(psuMul(S2P, psuBoostX(-shift)));
  const put = (x, h, sgn) => onH(apply(M, offH2(x - shift, h, sgn)));
  const X2 = (j) => put(-c / 2 + j * c, even(j) ? hA : hB, -1), Y = (j) => put(t - c / 2 + j * c, even(j) ? hC : hD, 1);
  const foot = (row, j) => (row ? t - c / 2 : -c / 2) + j * c;
  const hOf = (row, j) => row ? even(j) ? hC : hD : even(j) ? hA : hB;
  const coshDist = ([r1, j1], [r2, j2]) => {
    if (r1 === 0 && r2 === 0 && Math.abs(j1 - j2) === 1) return (Math.cosh(c) + cosPi(p) * cosPi(q)) / (Math.sin(PI2 / p) * Math.sin(PI2 / q));
    const h1 = hOf(r1, j1), h2 = hOf(r2, j2), dx = foot(r2, j2) - foot(r1, j1);
    return Math.cosh(h1) * Math.cosh(h2) * Math.cosh(dx) + (r1 === r2 ? -1 : 1) * Math.sinh(h1) * Math.sinh(h2);
  };
  const solve = (u0, u1, ap, n) => {
    const X1 = Math.sin(PI2 / n[0]) * Math.sin(PI2 / n[1]) * coshDist(u0, u1) - cosPi(n[0]) * cosPi(n[1]);
    const L1 = 2 * Math.acosh(Math.max(1, X1)), c1 = L1 / 2;
    const a = hgt(n[0], n[1], L1), b = hgt(n[1], n[0], L1), hp = hgt(n[2], n[3], L1);
    const C0 = (coshDist(u0, ap) - Math.sinh(a) * Math.sinh(hp)) / (Math.cosh(a) * Math.cosh(hp));
    const C1 = (coshDist(u1, ap) - Math.sinh(b) * Math.sinh(hp)) / (Math.cosh(b) * Math.cosh(hp));
    const sx = (C0 - C1) / (2 * Math.sinh(c1 / 2)), cx2 = (C0 + C1) / (2 * Math.cosh(c1 / 2));
    return { L: L1, step: c1, x: Math.asinh(sx), err: Math.abs(cx2 - Math.sqrt(1 + sx * sx)) / cx2 };
  };
  return {
    kind: "H",
    G: GH,
    o,
    L,
    tw,
    step: c,
    slotY,
    solve,
    X: X2,
    Y,
    halfTrace: (len) => Math.cosh(len / 2),
    fit: (U0, U1) => GH.fit(U0, U1, X2(0), X2(1), false),
    // the motion that lays U0, U1 on this state's A, B
    back: (Q) => invH(Q),
    own: () => {
      const onTree = p === 2 && q === 2 ? "picked" : r === 2 && s === 2 ? "far" : null;
      const at = (x) => onH(apply(P, offH2(x, 0, 1)));
      const seg = onTree === "picked" ? [X2(0), X2(1)] : onTree === "far" ? [Y(0), Y(1)] : [at(-c), at(c)];
      return { seg, ends: [apply(P, [-1, 0, 1]), apply(P, [1, 0, 1])], dir: null, onTree, T: mul(P, mul(boostX(-L), invH(P))) };
    }
  };
}
var kernelOf = (state) => kernel(state.orders, state.L, state.tw);
function triOf(state) {
  let t = state.tri || null;
  const int = (v) => Number.isInteger(v) ? v : null;
  if (t && typeof t.L === "number" && (Math.abs(t.L - state.L) > 1e-12 * Math.max(1, state.L) || Math.abs(t.tw - state.tw) > 1e-12)) t = null;
  const k = t && int(t.k) !== null ? t.k : naturalIndex(state);
  return { k, lo: t ? int(t.lo) : null, hi: t ? int(t.hi) : null };
}
function rebase(K, k, target, want) {
  const lo = target === "lo", o = K.o;
  const sY = K.slotY(k + 1), sW = 5 - sY;
  const u0 = lo ? [0, 1] : [1, k + 1], u1 = lo ? [1, k + 1] : [0, 0], ap = lo ? [0, 0] : [0, 1];
  const s0 = lo ? 1 : sY, s1 = lo ? sY : 0, s2 = lo ? 0 : 1;
  const num2 = K.solve(u0, u1, ap, [o[s0], o[s1], o[s2], o[sW]]);
  const xi = num2.x / num2.step - 0.5;
  let k1;
  if (Number.isInteger(want) && Math.abs((xi - want) / 2) <= 0.5 + TIE) k1 = want;
  else if (Number.isInteger(want)) {
    const rho = even(want) ? 0 : 1;
    k1 = 2 * Math.round((xi - rho) / 2) + rho;
  } else {
    const f = Math.floor(xi);
    k1 = Math.abs(xi - f - 0.5) < TIE ? even(f) ? f + 1 : f : Math.round(xi);
  }
  const tw1 = Math.max(-0.5, Math.min(0.5, (xi - k1) / 2));
  const slots = even(k1) ? [s0, s1, sW, s2] : [s0, s1, s2, sW];
  const orders = slots.map((sl) => o[sl]), pt = ([row, j]) => row ? K.Y(j) : K.X(j), base = [pt(u0), pt(u1)];
  let pose = null;
  return {
    target,
    loop: lo ? k : k + 1,
    k: k1,
    L: num2.L,
    tw: tw1,
    slots,
    orders,
    base,
    err: num2.err,
    /** The new state's own frame, and the motion Q from this state's frame to it (made when asked for). */
    get pose() {
      if (!pose) {
        const K1 = kernel(orders, num2.L, tw1), Q = K1.fit(base[0], base[1]);
        pose = { K1, Q, invQ: K1.back(Q) };
      }
      return pose;
    }
  };
}
var pairingKey = (pairing) => pairing.map((pr) => pr.slice().sort((a, b) => a - b).join("")).sort().join("|");
function loopOf(state, K, nb) {
  const f = (sl2) => state.perm[sl2], kind = K.kind, G = K.G;
  if (!nb) {
    const own2 = K.own();
    return {
      id: "cut",
      index: null,
      key: pairingKey([[f(0), f(1)], [f(2), f(3)]]),
      pairing: [[f(0), f(1)], [f(2), f(3)]],
      slots: [[0, 1], [2, 3]],
      L: state.L,
      tw: state.tw,
      perm: state.perm.slice(),
      orders: state.orders.slice(),
      length: kind === "E" ? 2 * state.L : state.L,
      X: K.halfTrace(state.L),
      seg: own2.seg,
      ends: own2.ends ? own2.ends.map(toDisc) : null,
      dir: own2.dir,
      onTree: own2.onTree,
      T: own2.T,
      seals: [[K.X(0), K.X(1)], [K.Y(0), K.Y(1)]]
    };
  }
  const { K1, Q, invQ } = nb.pose, own = K1.own(), bring = (v) => kind === "H" ? onH(apply(invQ, v)) : G.norm(apply(invQ, v)), sl = nb.slots, j = nb.loop;
  const seals = nb.target === "lo" ? [[K.X(1), K.Y(j + 1)], [K.X(0), K.Y(j)]] : [[K.Y(j), K.X(0)], [K.X(1), K.Y(j + 1)]];
  let dir = null;
  if (own.dir) {
    const v = apply(invQ, [own.dir[0], own.dir[1], 0]);
    dir = [v[0], v[1]];
  }
  return {
    id: nb.target,
    index: j,
    key: pairingKey([[f(sl[0]), f(sl[1])], [f(sl[2]), f(sl[3])]]),
    pairing: [[f(sl[0]), f(sl[1])], [f(sl[2]), f(sl[3])]],
    slots: [[sl[0], sl[1]], [sl[2], sl[3]]],
    L: nb.L,
    tw: nb.tw,
    perm: sl.map(f),
    orders: nb.orders.slice(),
    length: kind === "E" ? 2 * nb.L : nb.L,
    X: K.halfTrace(nb.L),
    seg: own.seg.map(bring),
    ends: own.ends ? own.ends.map((v) => toDisc(apply(invQ, v))) : null,
    dir,
    onTree: own.onTree,
    T: mul(invQ, mul(own.T, Q)),
    seals,
    triIndex: nb.k
  };
}
function relation(kind, orders, loops) {
  const [x, y, z] = loops.map((lp) => lp.X);
  if (kind === "E") {
    const a2 = x * x, b2 = y * y, c2 = z * z, sq = (v) => Math.sqrt(Math.max(0, v));
    const res2 = 2 * (a2 * b2 + b2 * c2 + c2 * a2) - (a2 * a2 + b2 * b2 + c2 * c2) - 4;
    return { residual: res2 / Math.max(4, a2 * a2 + b2 * b2 + c2 * c2), kappa: [0, 0, 0], partner: [sq(2 * b2 + 2 * c2 - a2), sq(2 * a2 + 2 * c2 - b2), sq(2 * a2 + 2 * b2 - c2)] };
  }
  const cs = orders.map(cosPi);
  const kappa = loops.map((lp) => cs[lp.slots[0][0]] * cs[lp.slots[0][1]] + cs[lp.slots[1][0]] * cs[lp.slots[1][1]]);
  const c0 = cs[0] * cs[0] + cs[1] * cs[1] + cs[2] * cs[2] + cs[3] * cs[3] + 4 * cs[0] * cs[1] * cs[2] * cs[3] - 1;
  const res = x * x + y * y + z * z - 2 * x * y * z + 2 * (kappa[0] * x + kappa[1] * y + kappa[2] * z) + c0;
  return {
    residual: res / Math.max(1, 2 * x * y * z),
    kappa,
    partner: [2 * y * z - 2 * kappa[0] - x, 2 * x * z - 2 * kappa[1] - y, 2 * x * y - 2 * kappa[2] - z]
  };
}
function decomposition(state) {
  const K = kernelOf(state), lp = loopOf(state, K, null);
  return {
    kind: K.kind,
    key: lp.key,
    pairing: lp.pairing,
    L: lp.L,
    tw: lp.tw,
    length: lp.length,
    X: lp.X,
    seg: lp.seg,
    ends: lp.ends,
    dir: lp.dir,
    onTree: lp.onTree,
    T: lp.T,
    seals: lp.seals,
    home: [K.X(0), K.X(1), K.Y(0), K.Y(1)]
  };
}
function triangle(state) {
  const K = kernelOf(state), tri = triOf(state);
  const lo = rebase(K, tri.k, "lo", tri.lo), hi = rebase(K, tri.k, "hi", tri.hi);
  const loops = [loopOf(state, K, null), loopOf(state, K, lo), loopOf(state, K, hi)];
  const rel = relation(K.kind, K.o, loops);
  loops.forEach((lp, i) => {
    lp.partner = rel.partner[i];
    lp.minimal = lp.X <= rel.partner[i] * (1 + 1e-12) + 1e-12;
  });
  const order = [0, 1, 2].sort((i, j) => loops[i].length - loops[j].length);
  const ties = [];
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (Math.abs(loops[i].length - loops[j].length) < TIE * Math.max(1, loops[i].length)) ties.push([loops[i].id, loops[j].id]);
  return {
    kind: K.kind,
    k: tri.k,
    tri: { k: tri.k, lo: lo.k, hi: hi.k },
    natural: tri.k === naturalIndex(state),
    face: [K.X(0), K.X(1), K.Y(tri.k + 1)],
    faceFeatures: [state.perm[0], state.perm[1], state.perm[K.slotY(tri.k + 1)]],
    loops,
    shortest: loops[order[0]].id,
    ties,
    residual: rel.residual,
    reduced: loops.every((lp) => lp.minimal),
    err: Math.max(lo.err, hi.err)
  };
}
function flip(state, which) {
  const K = kernelOf(state), tri = triOf(state), o = K.o, G = K.G;
  if (typeof which === "string" && which.includes("|")) which = which.split("|")[0].split("").map(Number);
  let target = which === 1 ? "lo" : which === 2 ? "hi" : which === 0 ? "cut" : which;
  const lo = rebase(K, tri.k, "lo", tri.lo), hi = rebase(K, tri.k, "hi", tri.hi);
  if (Array.isArray(which)) {
    const [fa, fb] = which, side2 = (perm, ft) => perm.indexOf(ft) < 2;
    const together = (nb2) => {
      const pm = nb2.slots.map((sl) => state.perm[sl]);
      return side2(pm, fa) === side2(pm, fb);
    };
    target = side2(state.perm, fa) === side2(state.perm, fb) ? "cut" : together(lo) ? "lo" : "hi";
  }
  if (target === "cut") return { state: { ...state, tri: { k: tri.k, lo: lo.k, hi: hi.k, L: state.L, tw: state.tw } }, Q: I3.slice(), invQ: I3.slice(), loop: "cut" };
  if (target !== "lo" && target !== "hi") throw new Error("flips: flip(state, which): which loop?");
  const nb = target === "lo" ? lo : hi, other = target === "lo" ? hi : lo, k = tri.k;
  const A0 = K.X(0), B0 = K.X(1), Y = (j) => K.Y(j);
  const partnerOfApex = Y(even(k) ? k : k + 2);
  const delta = [0, 0, 0, 0];
  const apexNamedD = even(nb.k);
  const sP = K.slotY(k + 1), sW = 5 - sP;
  if (target === "lo") {
    delta[1] = ang(G, B0, Y(k + 1), A0);
    delta[sP] = ang(G, Y(k + 1), B0, partnerOfApex);
    delta[0] = ang(G, A0, Y(k), B0) + (apexNamedD ? TAU6 / o[0] : 0);
    delta[sW] = ang(G, Y(k), A0, !even(k) && apexNamedD ? Y(k - 1) : Y(k + 1));
  } else {
    delta[0] = ang(G, A0, Y(k + 1), B0);
    delta[sP] = ang(G, Y(k + 1), A0, partnerOfApex);
    delta[1] = ang(G, B0, Y(k + 2), A0) - (apexNamedD ? 0 : TAU6 / o[1]);
    delta[sW] = ang(G, Y(k + 2), B0, even(k) && !apexNamedD ? Y(k + 3) : Y(k + 1));
  }
  const least = Math.min(state.perm[0], state.perm[1], state.perm[sP]);
  const ref = least === state.perm[sP] ? "b" : least === state.perm[0] ? "lo" : "hi";
  const from = even(k) ? "hi" : "lo", to = target === "lo" ? apexNamedD ? "b" : "hi" : apexNamedD ? "lo" : "b";
  if (from !== to && from !== ref && to !== ref) delta[sW] += (from === "hi" && to === "lo" || from === "lo" && to === "b" || from === "b" && to === "hi" ? 1 : -1) * (TAU6 / o[sW]);
  const thetas = (state.thetas || [0, 0, 0, 0]).slice();
  for (let sl = 0; sl < 4; sl++) {
    const ft = state.perm[sl], th = thetas[ft] || 0;
    thetas[ft] = principal(th + delta[sl]) + TAU6 * turns(th);
  }
  const next = {
    ...state,
    perm: nb.slots.map((sl) => state.perm[sl]),
    orders: nb.orders.slice(),
    L: nb.L,
    tw: nb.tw,
    thetas,
    // the same face, its sides renamed: after 'lo' the old 'hi' is the new 'lo' and the old cut the new 'hi';
    // after 'hi' the old cut is the new 'lo' and the old 'lo' the new 'hi'
    tri: target === "lo" ? { k: nb.k, lo: other.k, hi: k, L: nb.L, tw: nb.tw } : { k: nb.k, lo: k, hi: other.k, L: nb.L, tw: nb.tw }
  };
  return { state: next, Q: nb.pose.Q, invQ: nb.pose.invQ, loop: target, err: nb.err };
}
function layout(state) {
  const K = kernelOf(state);
  return { kind: K.kind, X: K.X, Y: K.Y, T: K.own().T };
}
function neighbour(state, j) {
  const o = state.orders, L = state.L, tw = state.tw, ev = even(j);
  const slots = ev ? [[0, 2], [1, 3]] : [[0, 3], [1, 2]];
  if (isFlat(state)) {
    const len = Math.hypot((2 * tw + j) * L, 1 / L);
    return { index: j, slots, L: len, X: len, offset: (2 * tw + j) * L };
  }
  const [p, q, r, s] = o.map(cosPi), ch = Math.cosh(L / 2), sh = Math.sinh(L / 2);
  const W = (a, b) => Math.sqrt(Math.max(0, ch * ch + 2 * a * b * ch + a * a + b * b - 1));
  const M = W(p, q) * W(r, s) / (sh * sh);
  const N = ev ? (q + p * ch) * (s + r * ch) / (sh * sh) - p * r : (q + p * ch) * (r + s * ch) / (sh * sh) - p * s;
  const off = (tw + j / 2) * L, X2 = M * Math.cosh(off) + N;
  return { index: j, slots, L: 2 * Math.acosh(Math.max(1, X2)), X: X2, offset: off };
}
var triText = (tri) => tri ? [tri.k, tri.lo, tri.hi].map((v) => Number.isInteger(v) ? String(v) : "_").join(".") : "";
function triFrom(text) {
  if (!text) return null;
  const v = String(text).split(".").map((s) => /^-?\d+$/.test(s) ? parseInt(s, 10) : null);
  return v.length === 3 && v[0] !== null ? { k: v[0], lo: v[1], hi: v[2] } : null;
}

// standalone/pqrs-pillows/src/pillow.js
var PI3 = Math.PI;
var TAU7 = 2 * Math.PI;
var { sinh, cosh, tanh, asinh, acosh, atanh, sqrt, sin, cos, abs, floor, max, min, hypot, atan2, asin, acos } = Math;
var wrapSym = (x, period) => x - period * Math.ceil(x / period - 0.5);
function sixFromCorners(al, be, a) {
  const ca = cos(al), sa = sin(al), cb = cos(be), sb = sin(be), cha = cosh(a), sha = sinh(a);
  const hP = asinh((cb + ca * cha) / (sa * sha));
  const hQ = asinh((ca + cb * cha) / (sb * sha));
  const sh2 = sinh(a / 2), c2 = cos((al + be) / 2);
  const d2 = 2 * asinh(sqrt((sh2 * sh2 + c2 * c2) / (sa * sb)));
  return { al, be, a, d: d2, hP, hQ };
}
function halfPillow(p, q, L) {
  const al = PI3 / p, be = PI3 / q, a = L / 2;
  const degenerate = p === 2 && q === 2;
  if (degenerate) return { p, q, L, al, be, a, hP: 0, hQ: 0, d: a, m: 0, uP: 0, uQ: a, dP: 0, dQ: a, area: 0, degenerate, flat: false };
  const six = sixFromCorners(al, be, a);
  const ca = p === 2 ? 0 : cos(al), cb = q === 2 ? 0 : cos(be), cha = cosh(a), sha = sinh(a);
  const shm = sqrt(ca * ca + cb * cb + 2 * ca * cb * cha) / sha;
  const m = asinh(shm);
  const uP = asinh(ca / shm), uQ = asinh(cb / shm);
  const dP = p === 2 ? 0 : atanh(ca / tanh(six.hP)), dQ = q === 2 ? 0 : atanh(cb / tanh(six.hQ));
  return { p, q, L, al, be, a, hP: six.hP, hQ: six.hQ, d: six.d, m, uP, uQ, dP, dQ, area: 2 * (PI3 - al - be), degenerate, flat: false };
}
function pillow(p, q, L) {
  const hp = halfPillow(p, q, L), { a, hP, hQ, m, uP } = hp;
  if (hp.degenerate) return { ...hp, roof: () => 0, roofPrime: () => 0, roofAt: () => 0, areaUnder: () => 0 };
  const tP = tanh(hP), tQ = tanh(hQ), isha = 1 / sinh(a), shm = sinh(m);
  const tanhRoof = (x) => (tP * sinh(a - x) + tQ * sinh(x)) * isha;
  const roofAt = (x) => x <= 0 ? hP : x >= a ? hQ : atanh(tanhRoof(x));
  const roof = (theta) => roofAt(abs(wrapSym(theta, L)));
  const roofPrime = (theta) => {
    const w = wrapSym(theta, L), x = abs(w), v = tanhRoof(x);
    const dv = (tQ * cosh(x) - tP * cosh(a - x)) * isha / (1 - v * v);
    return w < 0 ? -dv : dv;
  };
  const areaUnder = (x1, x2) => asin(shm * sinh(x2 - uP)) - asin(shm * sinh(x1 - uP));
  return { ...hp, roof, roofPrime, roofAt, areaUnder };
}
function flatPillow(cuff, height) {
  const a = cuff / 2;
  return {
    p: 2,
    q: 2,
    L: cuff,
    al: PI3 / 2,
    be: PI3 / 2,
    a,
    hP: height,
    hQ: height,
    d: a,
    m: height,
    uP: 0,
    uQ: a,
    dP: 0,
    dQ: a,
    area: cuff * height,
    degenerate: false,
    flat: true,
    roof: () => height,
    roofPrime: () => 0,
    roofAt: () => height,
    areaUnder: (x1, x2) => height * (x2 - x1)
  };
}
var sMax = (L) => asinh(TAU7 / L);
var isFlat2 = (orders) => orders[0] === 2 && orders[1] === 2 && orders[2] === 2 && orders[3] === 2;
function orbifold(orders, L, tw = 0, { cut = 0.5 } = {}) {
  const [p, q, r, s] = orders, flat = isFlat2(orders), cuff = flat ? 2 * L : L;
  const lower = flat ? flatPillow(cuff, cut / L) : pillow(p, q, L);
  const upper = flat ? flatPillow(cuff, (1 - cut) / L) : pillow(r, s, L);
  const thP = -cuff / 4, thR = thP + tw * cuff;
  return {
    kind: flat ? "E" : "H",
    orders: orders.slice(0, 4),
    L,
    tw,
    cuff,
    turn: TAU7 * tw,
    lower,
    upper,
    thP,
    thQ: thP + cuff / 2,
    thR,
    thS: thR + cuff / 2,
    sP: -lower.hP,
    sQ: -lower.hQ,
    sR: upper.hP,
    sS: upper.hQ
  };
}

// standalone/pqrs-pillows/src/state.js
var PI4 = Math.PI;
var TAU8 = 2 * PI4;
var clamp2 = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
var PRESETS2 = ["2222", "3333", "2223", "2345", "4444"];
var CARD_KEYS = ["01|23", "02|13", "03|12"];
var DEFAULT_UI = Object.freeze({ j: 0, jp: 0, az: 55, el: 16 });
var BASE_RANGE = { H: [0.4, 7], E: [0.5, 2] };
var HARD_RANGE = { H: [0.05, 16], E: [0.2, 5] };
var TW_RANGE = [-0.5, 0.5];
var featureName = (f) => "PQRS"[f];
var featureOrder = (state, f) => state.orders[state.perm.indexOf(f)];
var featureLabel = (state, f) => `${featureName(f)}${featureOrder(state, f)}`;
var kindOf = (state) => state.orders.every((n) => n === 2) ? "E" : "H";
var keyOf = (state) => pairingKey([[state.perm[0], state.perm[1]], [state.perm[2], state.perm[3]]]);
var defaultThetas = (k) => defaultCommas(k).map((sp) => sp ? sp.theta : 0);
function stateFor(text) {
  if (text == null) return null;
  const s = String(text).replace(/[\s,;·]+/g, "");
  if (!/^[2-9]{4}$/.test(s)) return null;
  let k = null;
  try {
    k = normalizeFamilyKey(s);
  } catch (err) {
    k = null;
  }
  const fam = k && FAMILIES2[k];
  if (!fam || fam.mode !== "cones" && fam.mode !== "pillow" || !/^[0-3]{4}$/.test(fam.defaultM || "")) return null;
  const perm = fam.defaultM.split("").map(Number);
  return { k, perm, orders: perm.map((c) => fam.baseOrders[c]), L: fam.defaultL, tw: fam.defaultTw, b: 0, tau: 0, thetas: defaultThetas(k), print: null };
}
function lengthRange(kind, L) {
  const [b0, b1] = BASE_RANGE[kind] || BASE_RANGE.H, [h0, h1] = HARD_RANGE[kind] || HARD_RANGE.H;
  if (!(L > 0)) return [b0, b1];
  return [L >= b0 ? b0 : Math.min(L, Math.max(h0, 0.92 * L)), Math.max(b1, L, Math.min(h1, 1.08 * L))];
}
var sorted = (pair) => pair.slice().sort((a, b) => a - b);
function cardsOf(state) {
  const tr = triangle(state), kind = tr.kind;
  return CARD_KEYS.map((key) => {
    const lp = tr.loops.find((l) => l.key === key);
    if (!lp) throw new Error(`state: the triangle has no loop for the partition ${key}`);
    return {
      key,
      pairs: [sorted(lp.pairing[0]), sorted(lp.pairing[1])],
      L: lp.L,
      tw: lp.tw,
      length: lp.length,
      active: lp.id === "cut",
      minimal: lp.minimal,
      lRange: lengthRange(kind, lp.L),
      twRange: TW_RANGE.slice(),
      seals: lp.seals,
      seg: lp.seg,
      ends: lp.ends,
      dir: lp.dir,
      onTree: lp.onTree,
      id: lp.id,
      index: lp.index,
      perm: lp.perm.slice(),
      orders: lp.orders.slice()
    };
  });
}
function keyFrom(key) {
  let pairs = null;
  if (typeof key === "string") {
    const m = /^([0-3])([0-3])\|([0-3])([0-3])$/.exec(key.trim());
    if (m) pairs = [[+m[1], +m[2]], [+m[3], +m[4]]];
  } else if (Array.isArray(key) && key.length === 2 && Array.isArray(key[0]) && Array.isArray(key[1])) pairs = key;
  else if (Array.isArray(key) && key.length === 2) pairs = [key, [0, 1, 2, 3].filter((f) => !key.includes(f))];
  const flat = pairs ? pairs.flat() : [];
  if (!pairs || pairs.some((pr) => pr.length !== 2) || flat.some((f) => !Number.isInteger(f) || f < 0 || f > 3) || new Set(flat).size !== 4) throw new Error(`state: no such partition: ${JSON.stringify(key)}`);
  return pairingKey(pairs);
}
function activate(state, key) {
  const want = keyFrom(key);
  if (want === keyOf(state)) return { state, invQ: I3.slice(), Q: I3.slice(), before: state, changed: false };
  const r = flip(state, want), next = r.state;
  try {
    next.print = retiePrint(next, state);
  } catch (err) {
    next.print = state.print || null;
  }
  return { state: next, invQ: r.invQ, Q: r.Q, before: state, changed: true };
}
var wrapTurn = (x) => x - Math.ceil(x - 0.5);
function carriedIndex(k, tw0, tw1) {
  const E = 1e-12;
  for (let i = 0; i < 4; i++) {
    const lo = (tw) => tw + k / 2 >= -0.5 - E, hi = (tw) => tw + k / 2 <= E;
    if (lo(tw0) && !lo(tw1)) k += 1;
    else if (hi(tw0) && !hi(tw1)) k -= 1;
    else break;
  }
  return k;
}
function continued(state, next) {
  let before;
  try {
    before = triangle(state);
  } catch (err) {
    return next;
  }
  const was = new Map(before.loops.filter((lp) => lp.id !== "cut").map((lp) => [lp.key, lp])), cap = (HARD_RANGE[before.kind] || HARD_RANGE.H)[1];
  let k = carriedIndex(before.k, state.tw, next.tw), named;
  try {
    for (let guard = 0; guard < 64; guard++) {
      named = [0, 1].map((parity) => triangle({ ...next, tri: { k, lo: parity, hi: parity } }));
      const [, lo, hi] = named[0].loops;
      if (!lo.minimal && lo.L > cap) k += 1;
      else if (!hi.minimal && hi.L > cap) k -= 1;
      else break;
    }
  } catch (err) {
    return next;
  }
  const index = (id) => {
    const i = id === "lo" ? 1 : 2, now = named[0].loops[i], old = was.get(now.key);
    if (!old) return null;
    const want = old.index === now.index ? old.tw : -old.tw, d2 = named.map((tr) => Math.abs(wrapTurn(tr.loops[i].tw - want)));
    return named[d2[0] <= d2[1] ? 0 : 1].tri[id] + 0;
  };
  return { ...next, tri: { k, lo: index("lo"), hi: index("hi"), L: next.L, tw: next.tw } };
}
function withNumbers(state, { L, tw } = {}, { lRange = null } = {}) {
  const range = lRange || lengthRange(kindOf(state), state.L);
  const L1 = Number.isFinite(L) ? clamp2(L, range[0], range[1]) : state.L;
  const tw1 = Number.isFinite(tw) ? clamp2(tw, TW_RANGE[0], TW_RANGE[1]) : state.tw;
  if (L1 === state.L && tw1 === state.tw) return state;
  const { tri, ...rest } = state;
  return continued(state, { ...rest, L: L1, tw: tw1 });
}
var num = (x, dec) => {
  const n = Number(Number(x).toFixed(dec));
  return Object.is(n, -0) || n === 0 ? "0" : String(n);
};
var snap = (v, def, dec) => num(v, dec) === num(def, dec) ? def : v;
function numbersFrom(fam, lText, twText) {
  const hard = HARD_RANGE[fam.kind === "E" ? "E" : "H"], l = parseFloat(lText), t = parseFloat(twText);
  return {
    L: Number.isFinite(l) ? snap(clamp2(l, hard[0], hard[1]), fam.defaultL, 3) : null,
    tw: Number.isFinite(t) ? snap(clamp2(t, TW_RANGE[0], TW_RANGE[1]), fam.defaultTw, 4) : null
  };
}
var wrapDeg = (a) => a - 360 * Math.ceil(a / 360 - 0.5);
var stampFits = (t, state) => typeof t.L !== "number" || Math.abs(t.L - state.L) <= 1e-12 * Math.max(1, state.L) && Math.abs(t.tw - state.tw) <= 1e-12;
function triForAddress(state, L, tw) {
  const t = state.tri;
  if (!t || !Number.isInteger(t.k) || !stampFits(t, state)) return "";
  try {
    const shown = triangle(state).tri, { tri, ...bare } = state, there = { ...bare, L, tw };
    const kept = triangle({ ...there, tri: { k: shown.k, lo: shown.lo, hi: shown.hi } }).tri, byRule = triangle(there).tri;
    return byRule.k === kept.k && byRule.lo === kept.lo && byRule.hi === kept.hi ? "" : triText(kept);
  } catch (err) {
    return triText(t);
  }
}
function toHash(state, ui = {}) {
  const fam = FAMILIES2[state.k] || { defaultM: "", defaultL: NaN, defaultTw: NaN, kind: kindOf(state) };
  const l = num(state.L, 3), tw = num(state.tw, 4), perm = state.perm.join("");
  const read = numbersFrom(fam, l, tw);
  const tri = triForAddress(state, read.L ?? state.L, read.tw ?? state.tw);
  const home = state.k === "3333" && perm === fam.defaultM && l === num(fam.defaultL, 3) && tw === num(fam.defaultTw, 4) && !tri;
  const parts = home ? [] : [`k=${state.k}`, `m=${perm}`, `l=${l}`, `tw=${tw}`];
  if (tri) parts.push(`tri=${tri}`);
  const j = Number.isFinite(ui && ui.j) ? num(clamp2(ui.j, 0, 2), 2) : "0";
  if (j !== "0") parts.push(`j=${j}`);
  if (j !== "0" && ui && (ui.jp === 1 || ui.jp === 2)) parts.push(`jp=${ui.jp}`);
  if (ui && Number.isFinite(ui.az) && Number.isFinite(ui.el)) {
    const az = num(wrapDeg(ui.az), 1), el = num(clamp2(ui.el, -90, 90), 1);
    if (az !== num(DEFAULT_UI.az, 1) || el !== num(DEFAULT_UI.el, 1)) parts.push(`v=${az}%2C${el}`);
  }
  return "#" + parts.join("&");
}
function fromHash(text) {
  const raw = String(text == null ? "" : text), at = raw.indexOf("#"), body = at >= 0 ? raw.slice(at + 1) : raw;
  let params;
  try {
    params = new URLSearchParams(body);
  } catch (err) {
    return null;
  }
  const kText = params.get("k");
  const st = stateFor(kText == null || kText === "" ? "3333" : kText);
  if (!st) return null;
  const fam = FAMILIES2[st.k], m = params.get("m") || "";
  if (/^[0-3]{4}$/.test(m) && new Set(m).size === 4 && m !== fam.defaultM) {
    st.perm = m.split("").map(Number);
    st.orders = st.perm.map((c) => fam.baseOrders[c]);
    let linked = null;
    try {
      linked = linkedPrint(st.k, st.perm);
    } catch (err) {
      linked = null;
    }
    if (linked) {
      st.thetas = linked.thetas.slice();
      st.print = linked.print;
    }
  }
  const read = numbersFrom(fam, params.get("l"), params.get("tw"));
  if (read.L !== null) st.L = read.L;
  if (read.tw !== null) st.tw = read.tw;
  const tri = triFrom(params.get("tri") || "");
  if (tri && [tri.k, tri.lo, tri.hi].every((v2) => v2 === null || Math.abs(v2) <= 40)) {
    const withTri = { ...st, tri: { k: tri.k, lo: tri.lo, hi: tri.hi, L: st.L, tw: st.tw } };
    try {
      const tr = triangle(withTri);
      if (tr.loops.every((lp) => Number.isFinite(lp.L) && lp.L > 0 && lp.L < 60 && Math.abs(lp.tw) <= 0.5 + 1e-9 && lp.seg.every((p) => p.every(Number.isFinite)))) st.tri = withTri.tri;
    } catch (err) {
    }
  }
  const ui = { ...DEFAULT_UI }, jv = parseFloat(params.get("j")), v = (params.get("v") || "").split(",").map(parseFloat);
  if (Number.isFinite(jv)) ui.j = clamp2(jv, 0, 2);
  const jp = params.get("jp");
  if (jp === "1" || jp === "2") ui.jp = Number(jp);
  if (v.length === 2 && v.every(Number.isFinite)) {
    ui.az = wrapDeg(v[0]);
    ui.el = clamp2(v[1], -90, 90);
  }
  return { state: st, ui };
}
function pillowsOf(state) {
  const g = orbifold(state.orders, state.L, state.tw), rim = g.kind === "E" ? Infinity : sMax(g.cuff);
  return [g.lower, g.upper].map((pl, i) => {
    const orders = [state.orders[2 * i], state.orders[2 * i + 1]], peak = Math.max(pl.hP, pl.hQ);
    return {
      features: [state.perm[2 * i], state.perm[2 * i + 1]],
      orders,
      angles: orders.map((n) => TAU8 / n),
      loop: g.cuff,
      seal: pl.d,
      heights: [pl.hP, pl.hQ],
      least: pl.m,
      area: pl.area,
      areaOverPi: pl.area / PI4,
      degenerate: !!pl.degenerate,
      exact: peak <= rim,
      rim,
      excess: Math.max(0, peak - rim),
      kind: g.kind
    };
  });
}
var lengthText = (L) => Number(L).toFixed(3);
var twistText = (tw) => {
  const t = Number(Number(tw).toFixed(3));
  return `${t < 0 ? "\u2212" : "+"}${Math.abs(t).toFixed(3)}`;
};

// standalone/pqrs-pillows/src/solid.js
var PI5 = Math.PI;
var det3 = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
var even2 = (j) => (j % 2 + 2) % 2 === 0;
var BALL = 2;
var GEO = {
  H: {
    q: (u, v) => u[2] * v[2] - u[0] * v[0] - u[1] * v[1],
    dist: (q) => Math.acosh(Math.max(1, q)),
    ofDist: (d2) => Math.cosh(d2),
    norm: (v) => {
      const n = Math.sqrt(Math.max(1e-300, v[2] * v[2] - v[0] * v[0] - v[1] * v[1]));
      return [v[0] / n, v[1] / n, v[2] / n];
    },
    /** The point at quantities qu from U and qv from V, to the left (or right) of U -> V. */
    third(U, V, qu, qv, left) {
      const quv = GEO.H.q(U, V), den = Math.max(1e-300, quv * quv - 1);
      const al = (qv * quv - qu) / den, be = (qu * quv - qv) / den;
      const cx2 = U[1] * V[2] - U[2] * V[1], cy = U[2] * V[0] - U[0] * V[2], cz = U[0] * V[1] - U[1] * V[0];
      const ga = Math.sqrt(Math.max(0, al * al + be * be + 2 * al * be * quv - 1)) / Math.sqrt(den) * (left ? 1 : -1);
      return GEO.H.norm([al * U[0] + be * V[0] + ga * cx2, al * U[1] + be * V[1] + ga * cy, al * U[2] + be * V[2] - ga * cz]);
    },
    /** The point a share t of the way from u to v. */
    mix(u, v, t) {
      const d2 = GEO.H.dist(GEO.H.q(u, v));
      if (d2 < 1e-9) return [u[0] + t * (v[0] - u[0]), u[1] + t * (v[1] - u[1]), u[2] + t * (v[2] - u[2])];
      const a = Math.sinh((1 - t) * d2) / Math.sinh(d2), b = Math.sinh(t * d2) / Math.sinh(d2);
      return GEO.H.norm([a * u[0] + b * v[0], a * u[1] + b * v[1], a * u[2] + b * v[2]]);
    }
  },
  E: {
    q: (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]),
    dist: (q) => q,
    ofDist: (d2) => d2,
    norm: (v) => [v[0] / v[2], v[1] / v[2], 1],
    third(U, V, du, dv, left) {
      const duv = Math.max(1e-300, Math.hypot(V[0] - U[0], V[1] - U[1])), ex = (V[0] - U[0]) / duv, ey = (V[1] - U[1]) / duv;
      const a = (du * du - dv * dv + duv * duv) / (2 * duv), h = Math.sqrt(Math.max(0, du * du - a * a)) * (left ? 1 : -1);
      return [U[0] + a * ex - h * ey, U[1] + a * ey + h * ex, 1];
    },
    mix: (u, v, t) => [u[0] + t * (v[0] - u[0]), u[1] + t * (v[1] - u[1]), 1]
  }
};
var cosPi2 = (n) => n === 2 ? 0 : Math.cos(PI5 / n);
var sinPi = (n) => Math.sin(PI5 / n);
function partnerQuantity(kind, q, n1, n2, n3, n4) {
  if (kind === "E") return q;
  const X2 = sinPi(n1) * sinPi(n2) * q - cosPi2(n1) * cosPi2(n2);
  return (X2 + cosPi2(n3) * cosPi2(n4)) / (sinPi(n3) * sinPi(n4));
}
function loopQuantity(kind, q, n1, n2) {
  return kind === "E" ? q : sinPi(n1) * sinPi(n2) * q - cosPi2(n1) * cosPi2(n2);
}
function wings(T) {
  const [i, j, k, l] = T.f, [Pi, Pj, Pk] = T.P, q = T.q, G = T.G;
  return [G.third(Pi, Pj, q[i][l], q[j][l], false), G.third(Pj, Pk, q[j][l], q[k][l], false), G.third(Pk, Pi, q[k][l], q[i][l], false)];
}
function twinMove(T, tol) {
  const [i, j, k, l] = T.f, [Pi, Pj, Pk] = T.P, G = T.G, q = T.q, W = wings(T);
  const tries = [
    { u: i, v: j, w: k, Pu: Pi, Pw: Pk, wing: W[0] },
    { u: j, v: k, w: i, Pu: Pj, Pw: Pi, wing: W[1] },
    { u: k, v: i, w: j, Pu: Pk, Pw: Pj, wing: W[2] }
  ];
  let best = null;
  for (const t of tries) {
    const qNew2 = G.q(t.Pw, t.wing), gain = (q[t.w][l] - qNew2) / Math.max(1, Math.abs(q[t.w][l]));
    if (gain > tol && (!best || gain > best.gain)) best = { ...t, qNew: qNew2, gain };
  }
  if (!best) return null;
  const { u, v, w, Pu, Pw, wing, qNew } = best, o = T.orders;
  const q2 = q.map((row) => row.slice());
  q2[w][l] = q2[l][w] = qNew;
  q2[u][v] = q2[v][u] = partnerQuantity(T.kind, qNew, o[w], o[l], o[u], o[v]);
  return { ...T, f: [u, l, w, v], P: [Pu, wing, Pw], q: q2 };
}
function cardsTriangulation(state) {
  const K = layout(state), tr = triangle(state), k = tr.k, kind = K.kind, G = GEO[kind];
  const sY = even2(k + 1) ? 2 : 3, sW = 5 - sY, perm = state.perm;
  const f = [perm[0], perm[1], perm[sY], perm[sW]];
  const Pi = K.X(0), Pj = K.X(1), Pk = K.Y(k + 1), Wjk = K.Y(k + 2), Wki = K.Y(k);
  const q = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  const put = (a, b, v) => {
    q[a][b] = v;
    q[b][a] = v;
  };
  put(f[0], f[1], G.q(Pi, Pj));
  put(f[1], f[2], G.q(Pj, Pk));
  put(f[2], f[0], G.q(Pk, Pi));
  put(f[0], f[3], G.q(Pi, Wki));
  put(f[1], f[3], G.q(Pj, Wjk));
  put(f[2], f[3], G.q(Pk, Wjk));
  const orders = [0, 0, 0, 0];
  for (let slot = 0; slot < 4; slot++) orders[perm[slot]] = state.orders[slot];
  return { kind, G, f, P: [Pi, Pj, Pk], q, orders };
}
function reducedTriangulation(state, { tol = 1e-10, max: max2 = 200 } = {}) {
  let T = cardsTriangulation(state), swaps = 0;
  for (; swaps < max2; swaps++) {
    const next = twinMove(T, tol);
    if (!next) break;
    T = next;
  }
  return { T, swaps };
}
function tetraH(c01, c02, c12, c03, c13, c23) {
  const sh = Math.sqrt(Math.max(1e-300, c01 * c01 - 1));
  const x2 = (c02 * c01 - c12) / sh, y2 = Math.sqrt(Math.max(1e-300, c02 * c02 - 1 - x2 * x2));
  const x3 = (c03 * c01 - c13) / sh, y3 = (c03 * c02 - c23 - x3 * x2) / y2;
  const z2 = c03 * c03 - 1 - x3 * x3 - y3 * y3, z3 = -Math.sqrt(Math.max(0, z2));
  const t3 = Math.sqrt(1 + x3 * x3 + y3 * y3 + z3 * z3);
  return { V: [[0, 0, 0, 1], [sh, 0, 0, c01], [x2, y2, 0, c02], [x3, y3, z3, t3]], z2 };
}
function tetraE(d01, d02, d12, d03, d13, d23) {
  const x2 = (d02 * d02 + d01 * d01 - d12 * d12) / (2 * d01), y2 = Math.sqrt(Math.max(1e-300, d02 * d02 - x2 * x2));
  const x3 = (d03 * d03 + d01 * d01 - d13 * d13) / (2 * d01), y3 = (d03 * d03 - d23 * d23 + x2 * x2 + y2 * y2 - 2 * x3 * x2) / (2 * y2);
  const z2 = d03 * d03 - x3 * x3 - y3 * y3;
  return { V: [[0, 0, 0], [d01, 0, 0], [x2, y2, 0], [x3, y3, -Math.sqrt(Math.max(0, z2))]], z2 };
}
function centreH(V) {
  let cx2 = 0, cy = 0, cz = 0, ct = 0;
  for (const v of V) {
    cx2 += v[0];
    cy += v[1];
    cz += v[2];
    ct += v[3];
  }
  const n = Math.sqrt(Math.max(1e-300, ct * ct - cx2 * cx2 - cy * cy - cz * cz));
  cx2 /= n;
  cy /= n;
  cz /= n;
  ct /= n;
  const k = 1 / (1 + ct);
  return V.map((u) => {
    const dot = cx2 * u[0] + cy * u[1] + cz * u[2];
    return [u[0] + cx2 * (dot * k - u[3]), u[1] + cy * (dot * k - u[3]), u[2] + cz * (dot * k - u[3]), ct * u[3] - dot];
  });
}
function centreE(V) {
  const c = [0, 0, 0];
  for (const v of V) for (let a = 0; a < 3; a++) c[a] += v[a] / V.length;
  return V.map((v) => [v[0] - c[0], v[1] - c[1], v[2] - c[2]]);
}
var I9 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
var mul9 = (A, B) => {
  const C = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[3 * r + c] = A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c];
  return C;
};
function solidOf(state, opts = {}) {
  const { T, swaps } = reducedTriangulation(state, opts);
  const { kind, G, f, P, q, orders } = T, [i, j, k, l] = f;
  const raw = kind === "E" ? tetraE(q[i][j], q[i][k], q[j][k], q[i][l], q[j][l], q[k][l]) : tetraH(q[i][j], q[i][k], q[j][k], q[i][l], q[j][l], q[k][l]);
  const C = kind === "E" ? centreE(raw.V) : centreH(raw.V);
  const V = [null, null, null, null];
  f.forEach((ft, a) => {
    V[ft] = C[a];
  });
  let R = opts.rotation ? Array.from(opts.rotation) : I9();
  const show = (v, out) => {
    let x = v[0], y = v[1], z = v[2];
    if (kind === "H") {
      const s = BALL / (1 + v[3]);
      x *= s;
      y *= s;
      z *= s;
    }
    out[0] = R[0] * x + R[1] * y + R[2] * z;
    out[1] = R[3] * x + R[4] * y + R[5] * z;
    out[2] = R[6] * x + R[7] * y + R[8] * z;
    return out;
  };
  const W = wings(T);
  const faces = [
    { f: [i, j, k], P: [P[0], P[1], P[2]] },
    { f: [j, i, l], P: [P[1], P[0], W[0]] },
    { f: [k, j, l], P: [P[2], P[1], W[1]] },
    { f: [i, k, l], P: [P[0], P[2], W[2]] }
  ];
  const dev = (ft, pts) => {
    const d2 = det3(pts[0], pts[1], pts[2]);
    return { f: ft, P: pts, d: d2, next: [null, null, null] };
  };
  faces.forEach((fc, a) => {
    Object.assign(fc, dev(fc.f, fc.P));
    fc.index = a;
  });
  const home = faces[0];
  const centroid = G.norm([home.P[0][0] + home.P[1][0] + home.P[2][0], home.P[0][1] + home.P[1][1] + home.P[2][1], home.P[0][2] + home.P[1][2] + home.P[2][2]]);
  function across(t, m) {
    if (t.next[m]) return t.next[m];
    const a = (m + 1) % 3, b = (m + 2) % 3, fu = t.f[a], fv = t.f[b], fw = 6 - t.f[0] - t.f[1] - t.f[2];
    const wing = G.third(t.P[a], t.P[b], q[fu][fw], q[fv][fw], false);
    const n = dev([fv, fu, fw], [t.P[b], t.P[a], wing]);
    n.next[2] = t;
    t.next[m] = n;
    return n;
  }
  const sides = (t, y, s) => {
    s[0] = det3(y, t.P[1], t.P[2]);
    s[1] = det3(t.P[0], y, t.P[2]);
    s[2] = det3(t.P[0], t.P[1], y);
    return s;
  };
  function walk(t, from, y, onCross) {
    const s0 = [0, 0, 0], s1 = [0, 0, 0];
    let a = from;
    for (let guard = 0; guard < 400; guard++) {
      sides(t, a, s0);
      sides(t, y, s1);
      const eps = 1e-10 * Math.abs(t.d) * (kind === "H" ? y[2] : 1);
      let m = -1, tau = Infinity;
      for (let e = 0; e < 3; e++) {
        if (s1[e] >= -eps) continue;
        const den = s0[e] - s1[e], u = den > 0 ? Math.max(0, s0[e]) / den : 0;
        if (u < tau) {
          tau = u;
          m = e;
        }
      }
      if (m < 0) return t;
      const n = across(t, m);
      const x = G.norm([a[0] + tau * (y[0] - a[0]), a[1] + tau * (y[1] - a[1]), a[2] + tau * (y[2] - a[2])]);
      if (onCross) onCross(x, t, n);
      a = x;
      t = n;
    }
    return t;
  }
  function locate(y, hint = null) {
    if (hint) {
      const c = G.norm([hint.P[0][0] + hint.P[1][0] + hint.P[2][0], hint.P[0][1] + hint.P[1][1] + hint.P[2][1], hint.P[0][2] + hint.P[1][2] + hint.P[2][2]]);
      return walk(hint, c, y, null);
    }
    return walk(home, centroid, y, null);
  }
  const lift = (t, y) => {
    const a = det3(y, t.P[1], t.P[2]) / t.d, b = det3(t.P[0], y, t.P[2]) / t.d, c = det3(t.P[0], t.P[1], y) / t.d;
    const A = V[t.f[0]], B = V[t.f[1]], Cc = V[t.f[2]], n = A.length, v = new Array(n);
    for (let e = 0; e < n; e++) v[e] = a * A[e] + b * B[e] + c * Cc[e];
    if (kind === "H") {
      const w = Math.sqrt(Math.max(1e-300, v[3] * v[3] - v[0] * v[0] - v[1] * v[1] - v[2] * v[2]));
      for (let e = 0; e < 4; e++) v[e] /= w;
    }
    return v;
  };
  function point(y, out = [0, 0, 0], hint = null) {
    const t = locate(y, hint);
    show(lift(t, y), out);
    return t;
  }
  function trace(a, b, n = 48) {
    const pts = [], tmp = [0, 0, 0];
    const push = (t2, y) => {
      show(lift(t2, y), tmp);
      pts.push(tmp[0], tmp[1], tmp[2]);
    };
    let prev = a, t = locate(a);
    push(t, a);
    for (let s = 1; s <= n; s++) {
      const y = s === n ? b : G.mix(a, b, s / n);
      t = walk(t, prev, y, (x, tOld) => push(tOld, x));
      push(t, y);
      prev = y;
    }
    return Float32Array.from(pts);
  }
  function mesh(levels = 5) {
    const n = 1 << levels, perFace = (n + 1) * (n + 2) / 2, nV = 4 * perFace, nT = 4 * n * n;
    const positions = new Float64Array(3 * nV), triangles = new Uint32Array(3 * nT), corners = new Float64Array(9 * nT), face = new Uint8Array(nT);
    const chart = new Float64Array(3 * nV);
    const id = (a, b) => a * (2 * n + 3 - a) / 2 + b;
    const tmp = [0, 0, 0];
    let tri = 0;
    faces.forEach((fc, fi) => {
      const base = fi * perFace, at = (a, b) => 3 * (base + id(a, b));
      const set = (a, b, p) => {
        const o = at(a, b);
        chart[o] = p[0];
        chart[o + 1] = p[1];
        chart[o + 2] = p[2];
      };
      const mid = (a1, b1, a2, b2, a, b) => {
        const o1 = at(a1, b1), o2 = at(a2, b2);
        set(a, b, G.norm([chart[o1] + chart[o2], chart[o1 + 1] + chart[o2 + 1], chart[o1 + 2] + chart[o2 + 2]]));
      };
      set(0, 0, fc.P[0]);
      set(n, 0, fc.P[1]);
      set(0, n, fc.P[2]);
      for (let s = n; s > 1; s >>= 1) {
        const h = s >> 1;
        for (let a = 0; a < n; a += s) for (let b = 0; a + b < n; b += s) {
          mid(a, b, a + s, b, a + h, b);
          mid(a, b, a, b + s, a, b + h);
          mid(a + s, b, a, b + s, a + h, b + h);
        }
      }
      for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) {
        const o = at(a, b), y = [chart[o], chart[o + 1], chart[o + 2]];
        show(lift(fc, y), tmp);
        positions[o] = tmp[0];
        positions[o + 1] = tmp[1];
        positions[o + 2] = tmp[2];
      }
      const emit = (v0, v1, v2) => {
        triangles[3 * tri] = v0;
        triangles[3 * tri + 1] = v1;
        triangles[3 * tri + 2] = v2;
        for (let c = 0; c < 3; c++) {
          const o = 3 * [v0, v1, v2][c];
          corners[9 * tri + 3 * c] = chart[o];
          corners[9 * tri + 3 * c + 1] = chart[o + 1];
          corners[9 * tri + 3 * c + 2] = chart[o + 2];
        }
        face[tri++] = fi;
      };
      for (let a = 0; a < n; a++) for (let b = 0; a + b < n; b++) {
        emit(base + id(a, b), base + id(a + 1, b), base + id(a, b + 1));
        if (a + b < n - 1) emit(base + id(a + 1, b), base + id(a + 1, b + 1), base + id(a, b + 1));
      }
    });
    return { positions, triangles, corners, face, chart, perFace, n };
  }
  const dist = q.map((row, a) => row.map((v, b) => a === b ? 0 : G.dist(v)));
  const api = {
    kind,
    features: f.slice(),
    orders: orders.slice(),
    swaps,
    quantity: q,
    dist,
    faces,
    /** the thickness: how far the fourth vertex stands from the plane of the base face (hyperbolic: arsinh of its z) */
    thick: kind === "E" ? Math.sqrt(Math.max(0, raw.z2)) : Math.asinh(Math.sqrt(Math.max(0, raw.z2))),
    z2: raw.z2,
    get rotation() {
      return R.slice();
    },
    get vertex() {
      return V.map((v) => show(v, [0, 0, 0]));
    },
    /** the vertices as the solid's own frame has them (no rotation): for a pose fit */
    get vertex0() {
      const keep = R;
      R = I9();
      const out = V.map((v) => show(v, [0, 0, 0]));
      R = keep;
      return out;
    },
    rotate(M) {
      R = mul9(Array.from(M), R);
      return api;
    },
    setRotation(M) {
      R = Array.from(M);
      return api;
    },
    locate,
    point,
    trace,
    mesh,
    /** A point y of the pair frame that lies in face number `fi` (as that face's own developed triangle has it), as drawn. */
    place(fi, y, out = [0, 0, 0]) {
      return show(lift(faces[fi], y), out);
    },
    /** the geometry's helpers, for callers that sample curves: mix(u, v, t), q(u, v), norm(v) */
    G
  };
  return api;
}

// standalone/pqrs-pillows/src/colors.js
var PART_HEX = ["#0072B2", "#D55E00", "#882E72"];
var rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
var PART_RGB = PART_HEX.map(rgb);
var INK_RGB = [26 / 255, 26 / 255, 31 / 255];

// standalone/classification-of-surfaces/src/vendor/the-folding/palette.js
var PRINT_FRONT = ["#9ad5cc", "#4fa397"];
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

// standalone/two-features-two-handles/src/pattern-gl.js
var FRONT = hexToRgb(PRINT_FRONT[0]);
var FRONT_INK = hexToRgb(PRINT_FRONT[1]);
var DARK = [0.08, 0.09, 0.12];
var RED = [0.835, 0.369, 0];
var BLUE = [0, 0.447, 0.698];
var COMMA_TEX_SIZE = 256;
var MAX_ITEMS = 128;
var MAX_EDGES = 32;
var FOLD_UBO_FLOATS = MAX_EDGES * 4 * 4;
var COMMA_UBO_FLOATS = MAX_ITEMS * 3 * 4;
var SEG_UBO_FLOATS = MAX_ITEMS * 5 * 4;
var MARK_UBO_FLOATS = MAX_ITEMS * 3 * 4;
var SDF_BAKE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uPolyTex;
uniform int uVertCount;
uniform float uRBox;
out vec4 fragColor;

void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uRBox;
  float d2 = 1e20;
  bool inside = false;
  vec2 prev = texelFetch(uPolyTex, ivec2(uVertCount - 1, 0), 0).xy;
  for (int i = 0; i < 256; i++) {
    if (i >= uVertCount) break;
    vec2 cur = texelFetch(uPolyTex, ivec2(i, 0), 0).xy;
    vec2 e = cur - prev;
    vec2 w = p - prev;
    float ee = max(1e-18, dot(e, e));
    float t = clamp(dot(w, e) / ee, 0.0, 1.0);
    vec2 diff = w - e * t;
    d2 = min(d2, dot(diff, diff));
    if ((cur.y > p.y) != (prev.y > p.y)) {
      float xInt = prev.x + (p.y - prev.y) * (cur.x - prev.x) / (cur.y - prev.y);
      if (p.x < xInt) inside = !inside;
    }
    prev = cur;
  }
  float sd = (inside ? -1.0 : 1.0) * sqrt(d2);
  float band = 0.22 * uRBox;
  float texel = (2.0 * uRBox) / ${COMMA_TEX_SIZE}.0;
  float r = clamp(0.5 + sd / (2.0 * band), 0.0, 1.0);
  float g = smoothstep(0.65 * texel, -0.65 * texel, sd);
  fragColor = vec4(r, g, 0.0, 1.0);
}`;
var MAIN_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;

uniform vec4 uGeom;       // (cxLocalCss, cyLocalCss, RCss, effDpr)
uniform vec2 uInvPxScale; // (gW / fboW, gH / fboH)
uniform float uViewportH; // gH in CSS px
uniform vec4 uInvView;    // psuInv(vPsu) = (ar, ai, br, bi)
uniform float uInvViewFlip;
uniform vec2 uAtD;        // D.at in Poincare disc
uniform vec4 uParams;     // (hScale, showEdges, dimMarksFlag, maxSegHalfW)
uniform ivec4 uCounts;    // (nEdges, nCommas, nSegs, nMarks)
uniform vec4 uPick;       // (pickType, pickId, pickExtra, dimAlpha)
uniform vec3 uRimColor;   // fallback rim color when folding reaches max steps

layout(std140) uniform FoldBlock {
  vec4 eNorm[32];  // Euclidean-unit (Nx, Ny, Pz) + starPlus1
  vec4 eInvM[32];  // (ar, ai, br, bi)
  vec4 eMeta[32];  // (invFlip, nextLast, lenH, eucToMink)
  vec4 eS[32];     // (ar, ai, br, bi)
};

layout(std140) uniform CommaBlock {
  vec4 cM[128];     // (ar, ai, br, bi)
  vec4 cMeta[128];  // (flip, layer, rBox, inv2rBox)
  vec4 cBound[128]; // (-Cx, -Cy, +Cz, coshBoundRad)
};

layout(std140) uniform SegBlock {
  vec4 sNorm[128]; // (Nx, Ny, Pz, grpId)
  vec4 sS[128];    // (ar, ai, br, bi)
  vec4 sCol[128];  // (r, g, b, alpha)
  vec4 sWd[128];   // (width, lenH, dashOn, dashOff)
  vec4 sMeta[128]; // (kind, grpIdx, scaleMode, tanhHalfLen)
};

layout(std140) uniform MarkBlock {
  vec4 mFrame[128]; // (ar, ai, br, bi) local PSU(1,1) frame: pg -> 0, ug -> +x
  vec4 mMeta[128];  // (order, isCone, clsId, isAlso)
  vec4 mBound[128]; // (-Mx, -My, +Mz, markScale)
};

uniform sampler2DArray uCommaTex; // 256 x 256 x N RGBA8

out vec4 fragColor;

const vec3 C_FRONT = vec3(${FRONT[0].toFixed(5)}, ${FRONT[1].toFixed(5)}, ${FRONT[2].toFixed(5)});
const vec3 C_INK   = vec3(${FRONT_INK[0].toFixed(5)}, ${FRONT_INK[1].toFixed(5)}, ${FRONT_INK[2].toFixed(5)});
const vec3 C_DARK  = vec3(${DARK[0].toFixed(5)}, ${DARK[1].toFixed(5)}, ${DARK[2].toFixed(5)});
const vec3 C_RED   = vec3(${RED[0].toFixed(5)}, ${RED[1].toFixed(5)}, ${RED[2].toFixed(5)});
const vec3 C_BLUE  = vec3(${BLUE[0].toFixed(5)}, ${BLUE[1].toFixed(5)}, ${BLUE[2].toFixed(5)});
const float PI = 3.141592653589793;

vec2 clampDisc(vec2 w) {
  float r2 = dot(w, w);
  if (r2 >= 0.999999) return w * (0.999999 * inversesqrt(r2));
  return w;
}

vec2 discToKlein(vec2 w) {
  return (2.0 * w) / (1.0 + dot(w, w));
}

vec2 kleinToDisc(vec2 k) {
  float r2 = dot(k, k);
  return k / (1.0 + sqrt(max(1e-12, 1.0 - r2)));
}

vec2 psuApply(vec4 g, float flip, vec2 w) {
  float u = w.x;
  float v = flip > 0.5 ? -w.y : w.y;
  float nr = g.x * u - g.y * v + g.z;
  float ni = g.x * v + g.y * u + g.w;
  float dr = g.z * u + g.w * v + g.x;
  float di = g.z * v - g.w * u - g.y;
  float d2 = max(1e-20, dr * dr + di * di);
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / d2;
}

vec4 psuInv(vec4 g, float flip) {
  return flip > 0.5 ? vec4(g.x, g.y, -g.z, g.w) : vec4(g.x, -g.y, -g.z, -g.w);
}

vec4 psuMul(vec4 g1, float f1, vec4 g2, float f2, out float fout) {
  float s = f1 > 0.5 ? -1.0 : 1.0;
  float ar2 = g2.x, ai2 = s * g2.y, br2 = g2.z, bi2 = s * g2.w;
  vec4 r = vec4(
    (g1.x * ar2 - g1.y * ai2) + (g1.z * br2 + g1.w * bi2),
    (g1.x * ai2 + g1.y * ar2) + (g1.w * br2 - g1.z * bi2),
    (g1.x * br2 - g1.y * bi2) + (g1.z * ar2 + g1.w * ai2),
    (g1.x * bi2 + g1.y * br2) + (g1.w * ar2 - g1.z * ai2)
  );
  float n2 = max(1e-12, dot(r.xy, r.xy) - dot(r.zw, r.zw));
  fout = abs(f1 - f2);
  return r * inversesqrt(n2);
}

float segDistHyp(vec2 q, vec4 S, float lenH) {
  vec2 u = psuApply(S, 0.0, q);
  float r2 = dot(u, u);
  float oneMinusR2 = max(1e-6, 1.0 - r2);
  float uxK = 2.0 * u.x / (1.0 + r2);
  if (uxK <= 0.0) {
    return 2.0 * atanh(min(0.99999, length(u)));
  }
  float tb = tanh(0.5 * lenH);
  if ((1.0 + tb * tb) * u.x >= tb * (1.0 + r2)) {
    vec2 db = u - vec2(tb, 0.0);
    vec2 den = vec2(1.0 - tb * u.x, -tb * u.y);
    float arg = min(0.99999, sqrt(dot(db, db) / max(1e-12, dot(den, den))));
    return 2.0 * atanh(arg);
  }
  return asinh(2.0 * abs(u.y) / oneMinusR2);
}

float segDistAndSymH(vec2 q, vec4 S, float lenH, float tb, out float sSym) {
  vec2 u = psuApply(S, 0.0, q);
  float r2 = dot(u, u);
  if (u.x <= 0.0) {
    sSym = 0.5 * lenH;
    return 2.0 * atanh(min(0.99999, length(u)));
  }
  if ((1.0 + tb * tb) * u.x >= tb * (1.0 + r2)) {
    sSym = 0.5 * lenH;
    vec2 db = u - vec2(tb, 0.0);
    vec2 den = vec2(1.0 - tb * u.x, -tb * u.y);
    float arg = min(0.99999, sqrt(dot(db, db) / max(1e-12, dot(den, den))));
    return 2.0 * atanh(arg);
  }
  float yy = u.y * u.y;
  float num = (1.0 + u.x) * (1.0 + u.x) + yy;
  float den = max(1e-12, (1.0 - u.x) * (1.0 - u.x) + yy);
  float sH = 0.5 * log(num / den);
  sSym = abs(sH - 0.5 * lenH);
  return asinh(2.0 * abs(u.y) / max(1e-6, 1.0 - r2));
}

float lineCov(float distCss, float halfW, float dpr) {
  float hp = 0.5 / dpr;
  return clamp((min(halfW, distCss + hp) - max(-halfW, distCss - hp)) * dpr, 0.0, 1.0);
}

float bucket3(float sPx, float v0, float v1, float v2) {
  float t1 = smoothstep(5.5, 8.5, sPx);
  float t2 = smoothstep(18.0, 22.0, sPx);
  return mix(v2, mix(v1, v0, t2), t1);
}

float vesicaSDF(vec2 p, float r) {
  float a = 1.25 * r;
  float h = 0.475 * r;
  vec2 q = abs(p);
  float yc = (a * a - h * h) / (2.0 * h);
  float rc = h + yc;
  if (q.x * yc > a * (q.y + yc)) {
    return length(q - vec2(a, 0.0));
  }
  return length(q + vec2(0.0, yc)) - rc;
}

float regularPolySDF(vec2 p, int m, float rr) {
  float an = PI / float(m);
  float ang = atan(p.y, p.x);
  float bn = mod(ang, 2.0 * an) - an;
  vec2 q = length(p) * vec2(cos(bn), abs(sin(bn)));
  vec2 d = vec2(q.x - rr * cos(an), max(0.0, q.y - rr * sin(an)));
  return d.x < 0.0 ? d.x : length(d);
}

void main() {
  float cx = uGeom.x, cy = uGeom.y, R = uGeom.z, dpr = uGeom.w;
  float xCss = gl_FragCoord.x * uInvPxScale.x;
  float yCss = uViewportH - gl_FragCoord.y * uInvPxScale.y;
  vec2 ws = vec2(xCss - cx, -(yCss - cy)) / R;
  float r2s = dot(ws, ws);
  float rs = sqrt(r2s);
  float rimDist = (rs - 1.0) * R;
  if (rimDist > 2.5) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 wClamped = r2s >= 0.9990 ? ws * (0.999499 / rs) : ws;
  float oneMinusWs2 = max(1e-5, 1.0 - dot(wClamped, wClamped));
  float pxPerHyp = 0.5 * R * oneMinusWs2;
  float hScale = uParams.x;
  float sPx = hScale * pxPerHyp;

  vec4 T = uInvView;
  float Tflip = uInvViewFlip;
  vec2 qD = clampDisc(psuApply(T, Tflip, wClamped));
  int nEdges = uCounts.x;
  bool converged = false;

  if (rs < 0.996) {
    vec2 pD = uAtD;
    int lastEdge = -1;
    int zeroRun = 0;

    for (int step = 0; step < 56; step++) {
      vec2 qK = discToKlein(qD);
      vec2 pK = discToKlein(pD);
      float minSq = 1e9;
      int bestEdge = -1;
      float bestT = 1e9;
      int fbEdge = -1;
      float fbT = 1e9;
      for (int i = 0; i < 32; i++) {
        if (i >= nEdges) break;
        vec3 N = eNorm[i].xyz;
        float sq = N.x * qK.x + N.y * qK.y + N.z;
        minSq = min(minSq, sq);
        if (sq < -1e-7) {
          float sp = max(0.0, N.x * pK.x + N.y * pK.y + N.z);
          float t = sp / (sp - sq);
          if (i == lastEdge) {
            if (t < fbT) { fbT = t; fbEdge = i; }
          } else {
            if (t < bestT) { bestT = t; bestEdge = i; }
          }
        }
      }
      if (minSq >= -1e-6) {
        converged = true;
        break;
      }
      if (bestEdge < 0) {
        if (fbEdge < 0) break;
        bestEdge = fbEdge;
        bestT = fbT;
      }
      if (bestT < 1e-6) {
        zeroRun++;
        if (zeroRun > 10) {
          pD = mix(pD, uAtD, 1e-4);
          zeroRun = 0;
          lastEdge = -1;
          continue;
        }
      } else {
        zeroRun = 0;
      }
      vec4 invM = eInvM[bestEdge];
      vec4 meta = eMeta[bestEdge];
      float invFlip = meta.x;
      qD = clampDisc(psuApply(invM, invFlip, qD));
      float nextFlip;
      T = psuMul(invM, invFlip, T, Tflip, nextFlip);
      Tflip = nextFlip;
      vec2 wK = mix(pK, qK, bestT);
      pD = clampDisc(psuApply(invM, invFlip, kleinToDisc(wK)));
      lastEdge = int(meta.y + 0.5);
    }
  }

  vec3 col = C_FRONT;
  if (!converged) {
    col = uRimColor;
  } else {
    float q2 = dot(qD, qD);
    float inv1m = 1.0 / max(1e-6, 1.0 - q2);
    vec3 Q = vec3(2.0 * qD.x * inv1m, 2.0 * qD.y * inv1m, (1.0 + q2) * inv1m);

    // ---- 1. Smooth Commas (1-dot Minkowski cull + coherent SDF/mip branch)
    int nCommas = uCounts.y;
    float commaCov = 0.0;
    for (int i = 0; i < 128; i++) {
      if (i >= nCommas) break;
      vec4 bnd = cBound[i];
      if (dot(Q, bnd.xyz) > bnd.w) continue;
      vec4 cMetaV = cMeta[i];
      vec2 qc = psuApply(cM[i], cMetaV.x, qD);
      float rBox = cMetaV.z;
      if (abs(qc.x) > rBox || abs(qc.y) > rBox) continue;
      float inv2rBox = cMetaV.w;
      vec2 uv = 0.5 + qc * inv2rBox;
      float duv = ((1.0 - dot(qc, qc)) / oneMinusWs2) * inv2rBox / (R * dpr);
      float layer = cMetaV.y;
      float tpp = duv * ${COMMA_TEX_SIZE}.0;
      float cov;
      if (tpp <= 0.75) {
        float sdfR = textureLod(uCommaTex, vec3(uv, layer), 0.0).r;
        float sdPx = (sdfR - 0.5) * 0.22 / max(duv, 1e-6);
        cov = smoothstep(0.65, -0.65, sdPx);
      } else if (tpp >= 2.2) {
        cov = textureGrad(uCommaTex, vec3(uv, layer), vec2(duv, 0.0), vec2(0.0, duv)).g;
      } else {
        float sdfR = textureLod(uCommaTex, vec3(uv, layer), 0.0).r;
        float covMip = textureGrad(uCommaTex, vec3(uv, layer), vec2(duv, 0.0), vec2(0.0, duv)).g;
        float sdPx = (sdfR - 0.5) * 0.22 / max(duv, 1e-6);
        float covSdf = smoothstep(0.65, -0.65, sdPx);
        cov = mix(covSdf, covMip, smoothstep(0.75, 2.2, tpp));
      }
      commaCov = max(commaCov, cov);
    }
    col = mix(col, C_INK, commaCov);

    // ---- 2. Tile Edges & Mirrors (1-dot Minkowski cull)
    bool showEdges = uParams.y > 0.5;
    float edgeFade = showEdges ? smoothstep(1.5, 2.5, sPx) : 0.0;
    float edgeW = bucket3(sPx, 0.9, 0.7, 0.5);
    float edgeA = bucket3(sPx, 0.20, 0.16, 0.12) * edgeFade;
    float mirWBase = bucket3(sPx, 2.1, 1.4, 0.8);

    float minEdgeD = 1e9;
    float minMirNormD = 1e9;
    float minMirDimD = 1e9;
    float minMirPickD = 1e9;

    float pickType = uPick.x;
    float pickId = uPick.y;
    float pickExtra = uPick.z;
    float dimA = uPick.w;

    float maxEdgeW = (pickType > 0.5 && pickType < 1.5) ? 1.8 * mirWBase : 0.5 * mirWBase;
    float maxEdgeSinh = sinh(min(4.0, (max(0.5 * edgeW, maxEdgeW) + 1.5) / pxPerHyp)) * 1.05 + 2e-3;

    for (int i = 0; i < 32; i++) {
      if (i >= nEdges) break;
      vec4 en = eNorm[i];
      float starIdx = en.w - 1.0;
      if (edgeFade <= 0.0 && starIdx < -0.5) continue;
      if (abs(dot(Q, en.xyz)) * eMeta[i].w > maxEdgeSinh) continue;
      float dCss = segDistHyp(qD, eS[i], eMeta[i].z) * pxPerHyp;
      if (edgeFade > 0.0) minEdgeD = min(minEdgeD, dCss);
      if (starIdx >= -0.5) {
        bool isOn = (pickType > 0.5 && pickType < 1.5 && abs(starIdx - pickId) < 0.25);
        bool isNear = (pickType > 3.5 && pickExtra > -0.5 && abs(starIdx - pickExtra) < 0.25);
        if (isOn) minMirPickD = min(minMirPickD, dCss);
        else if (isNear || pickType < 0.5) minMirNormD = min(minMirNormD, dCss);
        else minMirDimD = min(minMirDimD, dCss);
      }
    }
    if (edgeFade > 0.0 && minEdgeD < 0.5 * edgeW + 1.0) {
      col = mix(col, C_DARK, lineCov(minEdgeD, 0.5 * edgeW, dpr) * edgeA);
    }
    if (pickType > 0.5 && pickType < 1.5 && minMirPickD < 1.8 * mirWBase + 1.5) {
      col = mix(col, C_RED, lineCov(minMirPickD, 1.8 * mirWBase, dpr) * 0.25);
    }
    if (minMirDimD < 0.5 * mirWBase + 1.0) {
      col = mix(col, C_RED, lineCov(minMirDimD, 0.5 * mirWBase, dpr) * dimA);
    }
    if (minMirNormD < 0.5 * mirWBase + 1.0) {
      col = mix(col, C_RED, lineCov(minMirNormD, 0.5 * mirWBase, dpr));
    }
    if (pickType > 0.5 && pickType < 1.5 && minMirPickD < 0.925 * mirWBase + 1.0) {
      col = mix(col, C_RED, lineCov(minMirPickD, 0.925 * mirWBase, dpr));
    }

    // ---- 3. Repeating Segments (1-dot Minkowski cull + rigid intrinsic hyperbolic dashing)
    int nSegs = uCounts.z;
    float maxSegHalfW = uParams.w;
    float maxSegSinh = sinh(min(4.0, (maxSegHalfW + 1.5) / pxPerHyp)) * 1.05 + 2e-3;
    float scaleM0 = bucket3(sPx, 2.1, 1.4, 0.8) / 2.1;
    float scaleM1 = bucket3(sPx, 1.0, 0.7, 0.4);
    float invRef = 2.0 / R;

    if (pickType > 1.5 && pickType < 3.5 && nSegs > 0) {
      float glowMaxSinh = sinh(min(4.0, (maxSegHalfW * 3.8 + 1.5) / pxPerHyp)) * 1.05 + 2e-3;
      float glowCov = 0.0;
      vec3 glowCol = vec3(0.0);
      float glowAlpha = 0.0;
      for (int i = 0; i < 128; i++) {
        if (i >= nSegs) break;
        vec4 sn = sNorm[i];
        if (abs(dot(Q, sn.xyz)) > glowMaxSinh) continue;
        vec4 sMetaV = sMeta[i];
        float kind = sMetaV.x;
        float grpIdx = sMetaV.y;
        bool isOn = (pickType < 2.5 && kind < 0.5 && abs(grpIdx - pickId) < 0.25) ||
                    (pickType > 2.5 && kind > 1.5);
        if (!isOn) continue;
        vec4 wd = sWd[i];
        float dCss = segDistHyp(qD, sS[i], wd.y) * pxPerHyp;
        float scaleF = sMetaV.z < 0.5 ? scaleM0 : scaleM1;
        float halfGW = kind < 0.5 ? 1.8 * 2.1 * scaleF : 1.6 * wd.x * scaleF;
        if (dCss < halfGW + 1.5) {
          float cov = lineCov(dCss, halfGW, dpr);
          vec3 gCol = kind < 0.5 ? C_RED : sCol[i].rgb;
          float gA = kind < 0.5 ? 0.24 : 0.26;
          if (cov > glowCov) { glowCov = cov; glowCol = gCol; glowAlpha = gA; }
        }
      }
      if (glowCov > 0.0) col = mix(col, glowCol, glowCov * glowAlpha);
    }

    float curGroup = -1.0;
    float grpCov = 0.0;
    vec3 grpCol = vec3(0.0);
    float grpAlpha = 0.0;

    for (int i = 0; i < 128; i++) {
      if (i >= nSegs) break;
      vec4 sn = sNorm[i];
      if (abs(dot(Q, sn.xyz)) > maxSegSinh) continue;

      vec4 wd = sWd[i];
      vec4 sMetaV = sMeta[i];
      float grpId = sn.w;
      float kind = sMetaV.x;
      float grpIdx = sMetaV.y;
      float scaleF = sMetaV.z < 0.5 ? scaleM0 : scaleM1;
      bool isOn = (pickType > 1.5 && pickType < 2.5 && kind < 0.5 && abs(grpIdx - pickId) < 0.25) ||
                  (pickType > 2.5 && pickType < 3.5 && kind > 1.5);
      float halfW = 0.5 * wd.x * (isOn ? (kind < 0.5 ? 1.85 : 1.8) : 1.0) * scaleF;

      float sSym;
      float dCss = segDistAndSymH(qD, sS[i], wd.y, sMetaV.w, sSym) * pxPerHyp;
      if (dCss >= halfW + 1.5) continue;

      if (curGroup > -0.5 && abs(grpId - curGroup) > 0.25) {
        if (grpCov > 0.0) col = mix(col, grpCol, grpCov * grpAlpha);
        grpCov = 0.0;
      }

      vec4 ca = sCol[i];
      float alpha = isOn ? 1.0 : ca.a * (kind < 0.5 ? (pickType > 0.5 ? dimA : 1.0) : (pickType > 0.5 ? 0.38 : 1.0));
      float cov = lineCov(dCss, halfW, dpr);
      if (wd.z > 0.0 && wd.w > 0.0) {
        float dOnH = wd.z * invRef;
        float dOffH = wd.w * invRef;
        float perH = dOnH + dOffH;
        float perPx = perH * pxPerHyp;
        float dBlend = smoothstep(2.2, 4.8, perPx);
        alpha *= mix(0.78, 1.0, dBlend);
        if (dBlend > 0.01) {
          float phH = mod(sSym + 0.5 * dOnH, perH);
          float sdAlongH = phH <= dOnH ? -min(phH, dOnH - phH) : min(phH - dOnH, perH - phH);
          float aa = 0.6 / dpr;
          float dashCov = 1.0 - smoothstep(-aa, aa, sdAlongH * pxPerHyp);
          cov *= mix(1.0, dashCov, dBlend);
        }
      }
      if (cov > grpCov) {
        grpCov = cov;
        grpCol = ca.rgb;
        grpAlpha = alpha;
      }
      curGroup = grpId;
    }
    if (curGroup > -0.5 && grpCov > 0.0) {
      col = mix(col, grpCol, grpCov * grpAlpha);
    }

    // ---- 4. Marked Vertices (1-dot Minkowski cull + exact intrinsic conformal frame)
    int nMarks = uCounts.w;
    bool dimMarks = uParams.z > 0.5;
    if (nMarks > 0) {
      float msTop = mBound[0].w;
      float rHypMax = 1.25 * 0.125 * msTop;

      if (pickType > 3.5 && 1.85 * 0.125 * msTop * pxPerHyp >= 0.65) {
        float haloMaxCosh = cosh(min(5.0, (1.85 * 0.125 * msTop + 3.0 / pxPerHyp) * 1.12 + 0.01));
        float haloFillCov = 0.0;
        float haloRingCov = 0.0;
        vec3 haloCol = C_BLUE;
        for (int i = 0; i < 128; i++) {
          if (i >= nMarks) break;
          vec4 mb = mBound[i];
          if (dot(Q, mb.xyz) > haloMaxCosh) continue;
          vec4 mMetaV = mMeta[i];
          if (abs(mMetaV.z - pickId) > 0.25) continue;
          float rHyp = 0.125 * mb.w;
          vec2 qm = psuApply(mFrame[i], 0.0, qD);
          float pxPerLocal = R * oneMinusWs2 / max(1e-6, 1.0 - dot(qm, qm));
          float rPx = tanh(0.5 * rHyp) * pxPerLocal;
          if (rPx < 0.7) continue;
          float hrDisc = tanh(0.5 * 1.85 * rHyp);
          float dPx = (length(qm) - hrDisc) * pxPerLocal;
          if (dPx > 2.5) continue;
          float vis = smoothstep(0.7, 2.6, rPx);
          haloCol = mMetaV.y > 0.5 ? C_BLUE : C_RED;
          float fCov = clamp((0.5 / dpr - dPx) * dpr, 0.0, 1.0) * vis;
          float rCov = lineCov(abs(dPx), 0.8, dpr) * vis;
          haloFillCov = max(haloFillCov, fCov);
          haloRingCov = max(haloRingCov, rCov);
        }
        if (haloFillCov > 0.0) col = mix(col, haloCol, haloFillCov * 0.22);
        if (haloRingCov > 0.0) col = mix(col, haloCol, haloRingCov * 0.78);
      }

      if (rHypMax * pxPerHyp >= 0.35) {
        float markMaxCosh = cosh(min(5.0, (rHypMax + 3.0 / pxPerHyp) * 1.12 + 0.01));
        for (int i = 0; i < 128; i++) {
          if (i >= nMarks) break;
          vec4 mb = mBound[i];
          if (dot(Q, mb.xyz) > markMaxCosh) continue;
          vec4 mMetaV = mMeta[i];
          int order = int(mMetaV.x + 0.5);
          bool isCone = mMetaV.y > 0.5;
          bool picked = (pickType > 3.5 && abs(mMetaV.z - pickId) < 0.25);
          bool on = picked || (pickType < 0.5 && mMetaV.w > 0.5);
          float rHyp = (picked ? 0.125 : (on ? 0.115 : 0.080)) * mb.w;
          vec2 qm = psuApply(mFrame[i], 0.0, qD);
          float qm2 = dot(qm, qm);
          float rhoD = tanh(0.5 * rHyp);
          float mult = (order == 2 || order == 3) ? 1.25 : 1.08;
          float pxPerLocal = R * oneMinusWs2 / max(1e-6, 1.0 - qm2);
          float rPx = rhoD * pxPerLocal;
          if (rPx < 0.40) continue;
          float sdDisc = order == 2
            ? vesicaSDF(qm, rhoD)
            : regularPolySDF(qm, order, rhoD * mult);
          float sdPx = sdDisc * pxPerLocal;

          bool hasAnySel = (pickType > 0.5) || (uPick.w < 0.99);
          bool full = on || !hasAnySel || (pickType < 0.5 && !dimMarks);
          float fillVis = smoothstep(0.40, 2.8, rPx);
          float strokeVis = smoothstep(1.2, 3.0, rPx);
          float fAlpha = (full ? 1.0 : dimA) * fillVis;
          float baseSw = picked ? 2.0 : (on ? 1.6 : 1.0);
          float sWidth = min(baseSw, max(0.25, 0.24 * rPx));
          float sAlpha = (full ? 0.95 : 0.5) * strokeVis;
          float hp = 0.5 / dpr;
          float fillCov = clamp((hp - sdPx) * dpr, 0.0, 1.0);
          float strokeCov = lineCov(abs(sdPx), 0.5 * sWidth, dpr);
          vec3 mCol = isCone ? C_BLUE : C_RED;
          col = mix(col, mCol, fillCov * fAlpha);
          if (sAlpha > 0.005) col = mix(col, vec3(1.0), strokeCov * sAlpha);
        }
      }
    }

    if (rs > 0.992) {
      col = mix(col, uRimColor, smoothstep(0.992, 0.996, rs));
    }
  }

  // ---- 5. Crisp disc clip & 1.2 px rim border
  float hp = 0.5 / dpr;
  float discAlpha = clamp((hp - rimDist) * dpr, 0.0, 1.0);
  float rimStroke = lineCov(abs(rimDist), 0.6, dpr) * 0.55;
  float outA = rimStroke + discAlpha * (1.0 - rimStroke);
  vec3 outRgb = C_DARK * rimStroke + col * (discAlpha * (1.0 - rimStroke));
  fragColor = vec4(outRgb, outA);
}`;

// standalone/two-features-two-handles/src/pattern-ext.js
var TAU9 = 2 * Math.PI;
function wheelPanTransform(G, R, dx, dy) {
  const u = -dx / R, v = dy / R, d2 = u * u + v * v;
  let to;
  if (G.kind === "E") to = [u, v, 1];
  else if (G.kind === "S") {
    if (d2 >= 1) {
      const l = Math.sqrt(d2);
      to = [u / l, v / l, 0];
    } else to = [u, v, Math.sqrt(1 - d2)];
  } else {
    const m = Math.min(1, 0.93 / Math.sqrt(d2 || 1e-12)), a = u * m, b = v * m, q = a * a + b * b;
    to = [2 * a / (1 - q), 2 * b / (1 - q), (1 + q) / (1 - q)];
  }
  return G.translate(G.origin, to);
}
function psuPow(g, alpha) {
  if (!(alpha > 0) || !g || g[4]) return psuI();
  if (alpha >= 1) return g[0] < 0 ? [-g[0], -g[1], -g[2], -g[3], 0] : g.slice();
  const s = g[0] < 0 ? -1 : 1;
  const c = s * g[0], ai = s * g[1], br = s * g[2], bi = s * g[3];
  const e = c - 1;
  let ca, sa;
  if (Math.abs(e) <= 1e-11) {
    ca = 1 + alpha * alpha * e;
    sa = alpha * (1 + (alpha * alpha - 1) / 3 * e);
  } else if (e > 0) {
    const phi = Math.acosh(c);
    const sh = Math.sqrt(Math.max(1e-24, c * c - 1));
    ca = Math.cosh(alpha * phi);
    sa = Math.sinh(alpha * phi) / sh;
  } else {
    const phi = Math.acos(Math.max(-1, c));
    const sn = Math.sqrt(Math.max(1e-24, 1 - c * c));
    ca = Math.cos(alpha * phi);
    sa = Math.sin(alpha * phi) / sn;
  }
  return psuNorm([ca, ai * sa, br * sa, bi * sa, 0]);
}
var FRONT2 = hexToRgb(PRINT_FRONT[0]);
var FRONT_INK2 = hexToRgb(PRINT_FRONT[1]);
var hypLerp = (G, a, b, u) => {
  const d2 = G.dist(a, b);
  if (d2 < 1e-3) return G.norm([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]);
  const e2 = Math.exp(-2 * d2), invDen = 1 / (1 - e2);
  const wa = (Math.exp(-u * d2) - Math.exp((u - 2) * d2)) * invDen;
  const wb = (Math.exp(-(1 - u) * d2) - Math.exp(-(1 + u) * d2)) * invDen;
  return G.norm([wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]]);
};
var clampDisc = (w) => {
  const r = Math.hypot(w[0], w[1]);
  return r >= 1 - 1e-12 ? [w[0] * (1 - 1e-12) / r, w[1] * (1 - 1e-12) / r] : w;
};
var discToKlein = (w) => {
  const r2 = w[0] * w[0] + w[1] * w[1], s = 1 / (1 + r2);
  return [2 * w[0] * s, 2 * w[1] * s, 1];
};
var kleinToDisc = (k) => {
  const r2 = k[0] * k[0] + k[1] * k[1], s = 1 / (1 + Math.sqrt(Math.max(1e-15, 1 - r2)));
  return [k[0] * s, k[1] * s];
};
var buildKleinNorms = (D) => {
  if (D._kleinNorms) return D._kleinNorms;
  const norms = [];
  for (let i = 0; i < D.n; i++) {
    const a = D.verts[i], b = D.verts[(i + 1) % D.n];
    const N = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const l = Math.hypot(N[0], N[1], N[2]) || 1;
    const u = [N[0] / l, N[1] / l, N[2] / l];
    if (u[0] * D.at[0] + u[1] * D.at[1] + u[2] * D.at[2] < 0) {
      u[0] = -u[0];
      u[1] = -u[1];
      u[2] = -u[2];
    }
    norms.push(u);
  }
  D._kleinNorms = norms;
  return norms;
};
function locateTilePSU(D, A, targetDisc, maxSteps = 400) {
  if (!D.n) return { g: psuI(), inside: true, steps: 0 };
  const target = clampDisc(targetDisc);
  const maps2 = A.maps2 || A.maps.map((M, i) => so21ToPSU(M, !!(D.edges[i].mirror || D.edges[i].rev)));
  const norms = buildKleinNorms(D);
  const atD = [D.at[0] / (1 + D.at[2]), D.at[1] / (1 + D.at[2])];
  let gAcc = psuI(), pD = atD, lastEdge = -1, zeroRun = 0;
  let bestG = gAcc, bestDist = discDist(target, atD);
  for (let step = 0; step < maxSteps; step++) {
    const qD = clampDisc(psuApplyDisc(psuInv(gAcc), target));
    const qDist = discDist(qD, atD);
    if (qDist < bestDist) {
      bestDist = qDist;
      bestG = gAcc;
    }
    const qK = discToKlein(qD);
    let minSq = Infinity;
    const sqs = new Array(D.n);
    for (let i = 0; i < D.n; i++) {
      const N = norms[i], s = N[0] * qK[0] + N[1] * qK[1] + N[2] * qK[2];
      sqs[i] = s;
      if (s < minSq) minSq = s;
    }
    if (minSq >= -1e-11) return { g: gAcc, inside: true, steps: step };
    const pK = discToKlein(pD);
    let bestEdge = -1, bestT = Infinity;
    for (let i = 0; i < D.n; i++) {
      if (i === lastEdge) continue;
      const sq = sqs[i];
      if (sq >= -1e-14) continue;
      const N = norms[i], sp = Math.max(0, N[0] * pK[0] + N[1] * pK[1] + N[2] * pK[2]);
      const t = sp / (sp - sq);
      if (t < bestT) {
        bestT = t;
        bestEdge = i;
      }
    }
    if (bestEdge < 0) {
      for (let i = 0; i < D.n; i++) {
        const sq = sqs[i];
        if (sq >= -1e-14) continue;
        const N = norms[i], sp = Math.max(0, N[0] * pK[0] + N[1] * pK[1] + N[2] * pK[2]);
        const t = sp / (sp - sq);
        if (t < bestT) {
          bestT = t;
          bestEdge = i;
        }
      }
      if (bestEdge < 0) return { g: bestG, inside: false, steps: step };
    }
    if (bestT < 1e-9) {
      zeroRun++;
      if (zeroRun > 12) {
        pD = [pD[0] + 1e-5 * (atD[0] - pD[0]), pD[1] + 1e-5 * (atD[1] - pD[1])];
        zeroRun = 0;
        lastEdge = -1;
        continue;
      }
    } else zeroRun = 0;
    const wK = [pK[0] + bestT * (qK[0] - pK[0]), pK[1] + bestT * (qK[1] - pK[1]), 1];
    const stepG = maps2[bestEdge];
    gAcc = psuMul(gAcc, stepG);
    pD = clampDisc(psuApplyDisc(psuInv(stepG), kleinToDisc(wK)));
    const e = D.edges[bestEdge];
    lastEdge = e.mirror ? bestEdge : e.to;
  }
  return { g: bestG, inside: false, steps: maxSteps };
}
function tilesPSU(D, A, { focus = [0, 0], radius = 5.6, max: max2 = 4200, ms = 1500, extraSamples = null } = {}) {
  const G = D.G, n = D.n;
  if (!n) return [{ g: psuI(), M: I3.slice(), flip: false, d: 0 }];
  const [fx, fy] = clampDisc(focus);
  const focusTo0 = psuNorm([1, 0, -fx, -fy, 0]);
  const maps2 = A.maps2 || A.maps.map((M, i) => so21ToPSU(M, !!(D.edges[i].mirror || D.edges[i].rev)));
  const toDisc2 = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
  const atD = toDisc2(D.at);
  const samplesD = [atD, ...D.verts.map(toDisc2)];
  for (let i = 0; i < n; i++) {
    const a = D.verts[i], b = D.verts[(i + 1) % n], len = G.dist(a, b);
    if (len > 2) {
      const k = Math.ceil(len / 2);
      for (let s = 1; s < k; s++) samplesD.push(toDisc2(hypLerp(G, a, b, s / k)));
    }
  }
  if (extraSamples && extraSamples.length) {
    for (let i = 0; i < extraSamples.length; i++) samplesD.push(toDisc2(extraSamples[i]));
  }
  const ns = samplesD.length, sX = new Float64Array(ns), sY = new Float64Array(ns);
  for (let i = 0; i < ns; i++) {
    sX[i] = samplesD[i][0];
    sY[i] = samplesD[i][1];
  }
  const tMax = Math.tanh(radius / 2), maxR2 = Math.min(1 - 1e-15, tMax * tMax);
  const tau = Math.max(1e-7, 1e-3 * Math.min(1, D.clear || 1));
  const grid = /* @__PURE__ */ new Map();
  const cells = (w, flip2) => {
    const out2 = [], tag = flip2 ? "f" : "d";
    const r = Math.hypot(w[0], w[1]), d2 = 2 * Math.atanh(Math.min(1 - 1e-15, r)), th = Math.atan2(w[1], w[0]);
    const e = 3 * tau + 1e-6;
    for (let id = Math.floor((d2 - e) * 16); id <= Math.floor((d2 + e) * 16); id++) {
      if (id < 0) continue;
      const N = Math.max(1, Math.min(1 << 20, Math.round(16 * Math.sinh((id + 0.5) / 16)))), k = N / TAU9, et = e / Math.max(0.05, Math.sinh(d2));
      const lo = Math.floor((th - et) * k), hi = Math.min(lo + N - 1, Math.floor((th + et) * k));
      for (let it = lo; it <= hi; it++) out2.push(tag + id + ":" + (it % N + N) % N);
    }
    return out2;
  };
  const cellKey = (w, flip2) => {
    const r = Math.hypot(w[0], w[1]), d2 = 2 * Math.atanh(Math.min(1 - 1e-15, r)), th = Math.atan2(w[1], w[0]);
    const id = Math.max(0, Math.floor(d2 * 16));
    const N = Math.max(1, Math.min(1 << 20, Math.round(16 * Math.sinh((id + 0.5) / 16)))), k = N / TAU9;
    const it = Math.floor(th * k);
    return (flip2 ? "f" : "d") + id + ":" + (it % N + N) % N;
  };
  const known = (w, flip2) => {
    const list = grid.get(cellKey(w, flip2));
    if (list) {
      for (const q of list) if (discDist(w, q) < tau) return true;
    }
    return false;
  };
  const put = (w, flip2) => {
    for (const key of cells(w, flip2)) {
      const l = grid.get(key);
      if (l) l.push(w);
      else grid.set(key, [w]);
    }
  };
  const minR2Of = (gRel) => {
    const ar = gRel[0], ai = gRel[1], br = gRel[2], bi = gRel[3], flip2 = gRel[4];
    let bestR2 = Infinity;
    for (let i = 0; i < ns; i++) {
      const u = sX[i], v = flip2 ? -sY[i] : sY[i];
      const nr = ar * u - ai * v + br, ni = ar * v + ai * u + bi;
      const dr = br * u + bi * v + ar, di = br * v - bi * u - ai;
      const r2 = (nr * nr + ni * ni) / (dr * dr + di * di);
      if (r2 < bestR2) bestR2 = r2;
    }
    return bestR2;
  };
  const distFromR2 = (r2) => 2 * Math.atanh(Math.sqrt(Math.min(1 - 1e-15, r2)));
  const heap = [];
  const push = (t) => {
    heap.push(t);
    for (let i = heap.length - 1; i > 0; ) {
      const up = i - 1 >> 1;
      if (heap[up].d <= heap[i].d) break;
      [heap[up], heap[i]] = [heap[i], heap[up]];
      i = up;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].d < heap[m].d) m = l;
        if (r < heap.length && heap[r].d < heap[m].d) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const out = [], t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const g0 = locateTilePSU(D, A, [fx, fy]).g;
  const gRel0 = psuMul(focusTo0, g0);
  put(psuApplyDisc(gRel0, atD), !!g0[4]);
  push({ g: g0, gRel: gRel0, flip: !!g0[4], d: distFromR2(minR2Of(gRel0)) });
  while (heap.length && out.length < max2) {
    const t = pop();
    out.push({ g: t.g, M: psuToSO21(t.g), flip: t.flip, d: t.d });
    if ((out.length & 63) === 0 && typeof performance !== "undefined" && performance.now() - t0 > ms) break;
    for (let i = 0; i < n; i++) {
      const gRel = psuMul(t.gRel, maps2[i]);
      const r2 = minR2Of(gRel);
      if (!(r2 <= maxR2)) continue;
      const g = psuMul(t.g, maps2[i]), flip2 = !!g[4];
      const w = psuApplyDisc(gRel, atD);
      if (known(w, flip2)) continue;
      put(w, flip2);
      push({ g, gRel, flip: flip2, d: distFromR2(r2) });
    }
  }
  return out;
}

// docs/pqrs-weaves/.tmp-engine-entry.mjs
var PARTITION_COLORS = Object.freeze({
  "01|23": PART_HEX[0],
  "02|13": PART_HEX[1],
  "03|12": PART_HEX[2]
});
var CARD_LABELS = Object.freeze({
  "01|23": "PQ|RS",
  "02|13": "PR|QS",
  "03|12": "PS|QR"
});
var clamp3 = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
var clampOrder = (n) => Math.max(2, Math.min(9, Math.round(Number(n) || 2)));
function ordersOf(state) {
  return [0, 1, 2, 3].map((f) => featureOrder(state, f));
}
function signatureOf(state) {
  return ordersOf(state).join("");
}
function reducedLoopLengths(state) {
  const { T } = reducedTriangulation(state);
  const [i, j, k, l] = T.f;
  const o = T.orders;
  void l;
  return [[i, j], [i, k], [j, k]].map(([a, b]) => {
    const X2 = loopQuantity(T.kind, T.q[a][b], o[a], o[b]);
    return T.kind === "E" ? X2 : 2 * Math.acosh(Math.max(1, X2));
  });
}
function nominalSliderRange(state) {
  const kind = kindOf(state);
  if (kind === "E") return [0.65, 1.65];
  const def = stateFor(signatureOf(state));
  const Ldef = def ? def.L : state.L;
  return [Math.max(0.85, 0.48 * Ldef), Math.min(5.2, 1.75 * Ldef)];
}
function isWithinBounds(state, LdefOverride = null) {
  try {
    const kind = kindOf(state);
    const lens = reducedLoopLengths(state);
    if (!lens.every((x) => Number.isFinite(x) && x > 0)) return false;
    const minL = Math.min(...lens);
    const maxL = Math.max(...lens);
    if (kind === "E") {
      return minL >= 0.6 - 1e-9 && maxL / minL <= 2.6 + 1e-9;
    }
    const Ldef = LdefOverride ?? (stateFor(signatureOf(state))?.L || state.L);
    const gLo = Math.max(0.75, 0.42 * Ldef);
    const gHi = Math.min(6.2, 2.2 * Ldef);
    if (minL < gLo - 1e-9 || maxL > gHi + 1e-9) return false;
    const tr = triangle(state);
    if (!tr || !Number.isFinite(tr.err) || tr.err > 1e-3) return false;
    const sol = solidOf(state);
    if (!sol || !sol.faces || sol.faces.length !== 4) return false;
    return true;
  } catch (err) {
    return false;
  }
}
function createPQRSState(orders = [2, 2, 2, 2]) {
  let arr;
  if (typeof orders === "string") {
    const clean = orders.replace(/[\s,;·]+/g, "");
    if (/^[2-9]{4}$/.test(clean)) arr = clean.split("").map(Number);
    else arr = [2, 2, 2, 2];
  } else if (Array.isArray(orders) && orders.length === 4) {
    arr = orders.map(clampOrder);
  } else {
    arr = [2, 2, 2, 2];
  }
  const st = stateFor(arr.join(""));
  if (!st) throw new Error("createPQRSState: invalid orders " + JSON.stringify(orders));
  return st;
}
function setOrders(state, orders) {
  if (!Array.isArray(orders) || orders.length !== 4) {
    throw new Error("setOrders: expected [p, q, r, s]");
  }
  const nextArr = orders.map(clampOrder);
  const nextSig = nextArr.join("");
  const oldSig = state ? signatureOf(state) : "";
  if (state && nextSig === oldSig) return state;
  const base = createPQRSState(nextArr);
  if (!state) return base;
  const oldKind = kindOf(state);
  const newKind = kindOf(base);
  if (oldKind !== newKind) return base;
  try {
    const oldKey = keyOf(state);
    const oldBase = createPQRSState(oldSig);
    const oldBaseAct = activate(oldBase, oldKey).state;
    const newBaseAct = activate(base, oldKey).state;
    const ratio = oldBaseAct.L > 0 ? state.L / oldBaseAct.L : 1;
    const scaledL = newBaseAct.L * ratio;
    const res = applyCardInput(newBaseAct, oldKey, { L: scaledL, tw: state.tw });
    if (isWithinBounds(res.state, base.L)) return res.state;
  } catch (err) {
  }
  return base;
}
function stepOrder(state, featIdx, delta) {
  if (featIdx < 0 || featIdx > 3) throw new Error("stepOrder: featIdx must be 0..3");
  const cur = ordersOf(state);
  const next = cur.slice();
  next[featIdx] = clampOrder(cur[featIdx] + delta);
  if (next[featIdx] === cur[featIdx]) return state;
  return setOrders(state, next);
}
function getCards(state) {
  const cards = cardsOf(state);
  const [nomLo, nomHi] = nominalSliderRange(state);
  return cards.map((c) => ({
    key: c.key,
    label: CARD_LABELS[c.key],
    color: PARTITION_COLORS[c.key],
    pairs: c.pairs,
    L: c.L,
    tw: c.tw,
    length: c.length,
    active: c.active,
    minimal: c.minimal,
    lRange: [Math.min(nomLo, c.L), Math.max(nomHi, c.L)],
    twRange: [-0.5, 0.5],
    seals: c.seals,
    seg: c.seg,
    ends: c.ends,
    dir: c.dir,
    onTree: c.onTree,
    id: c.id,
    index: c.index,
    perm: c.perm,
    orders: c.orders
  }));
}
function applyCardInput(state, key, input = {}) {
  const act = activate(state, key);
  const sAct = act.state;
  const invQ = act.invQ;
  const changed = act.changed;
  const hasL = input && input.L !== void 0 && Number.isFinite(input.L);
  const hasTw = input && input.tw !== void 0 && Number.isFinite(input.tw);
  if (!hasL && !hasTw) {
    return { state: sAct, clamped: false, invQ, changed };
  }
  const Ldef = stateFor(signatureOf(sAct))?.L || sAct.L;
  const [nomLo, nomHi] = nominalSliderRange(sAct);
  const effLo = Math.min(nomLo, sAct.L);
  const effHi = Math.max(nomHi, sAct.L);
  let clamped = false;
  let targetL = sAct.L;
  let targetTw = sAct.tw;
  if (hasL) {
    const cL = clamp3(input.L, effLo, effHi);
    if (Math.abs(cL - input.L) > 1e-12) clamped = true;
    targetL = cL;
  }
  if (hasTw) {
    const cTw = clamp3(input.tw, -0.5, 0.5);
    if (Math.abs(cTw - input.tw) > 1e-12) clamped = true;
    targetTw = cTw;
  }
  const cand = withNumbers(sAct, { L: targetL, tw: targetTw }, { lRange: [effLo, effHi] });
  if (isWithinBounds(cand, Ldef)) {
    return { state: cand, clamped, invQ, changed };
  }
  let lo = 0;
  let hi = 1;
  let best = sAct;
  if (!isWithinBounds(sAct, Ldef)) {
    best = cand;
  }
  for (let it = 0; it < 10; it++) {
    const mid = 0.5 * (lo + hi);
    const Lm = sAct.L + mid * (targetL - sAct.L);
    const twm = sAct.tw + mid * (targetTw - sAct.tw);
    const probe = withNumbers(sAct, { L: Lm, tw: twm }, { lRange: [effLo, effHi] });
    if (isWithinBounds(probe, Ldef)) {
      lo = mid;
      best = probe;
    } else {
      hi = mid;
    }
  }
  return { state: best, clamped: true, invQ, changed };
}
function reduceBasis2D(a, b) {
  let u = [a[0], a[1]];
  let v = [b[0], b[1]];
  for (let i = 0; i < 32; i++) {
    const uu = u[0] * u[0] + u[1] * u[1];
    const vv = v[0] * v[0] + v[1] * v[1];
    if (vv < uu) {
      const tmp = u;
      u = v;
      v = tmp;
    }
    const dot = u[0] * v[0] + u[1] * v[1];
    const den = u[0] * u[0] + u[1] * u[1];
    if (den < 1e-18) break;
    const mu = Math.round(dot / den);
    if (mu === 0) break;
    v = [v[0] - mu * u[0], v[1] - mu * u[1]];
  }
  return [u, v];
}
function getTiles(state, opts = {}) {
  const kind = kindOf(state);
  if (kind === "E") {
    const ell = state.L;
    const tw = state.tw;
    const center = opts.center || [0, 0];
    const radius2 = opts.radius ?? 8;
    const max3 = opts.max ?? 1200;
    const rawE1 = [2 * ell, 0];
    const rawE2 = [4 * ell * tw, 2 / ell];
    const [b1, b2] = reduceBasis2D(rawE1, rawE2);
    const detB = b1[0] * b2[1] - b1[1] * b2[0];
    const invB = Math.abs(detB) > 1e-12 ? (px, py) => [(b2[1] * px - b2[0] * py) / detB, (-b1[1] * px + b1[0] * py) / detB] : () => [0, 0];
    const sol2 = solidOf(state);
    let tileRad = 0;
    for (const fc of sol2.faces) {
      for (const p of fc.P) tileRad = Math.max(tileRad, Math.hypot(p[0], p[1]));
    }
    const rLim = radius2 + tileRad + 0.5;
    const rLim2 = rLim * rLim;
    const len1 = Math.hypot(b1[0], b1[1]) || 1;
    const len2 = Math.hypot(b2[0], b2[1]) || 1;
    const sinAng = Math.abs(detB) / (len1 * len2) || 0.2;
    const span1 = Math.ceil(rLim / (len1 * sinAng)) + 1;
    const span2 = Math.ceil(rLim / (len2 * sinAng)) + 1;
    const [c0u, c0v] = invB(center[0], center[1]);
    const [c1u, c1v] = invB(center[0] - ell, center[1]);
    const m0 = Math.round(c0u), n0 = Math.round(c0v);
    const m1 = Math.round(c1u), n1 = Math.round(c1v);
    const out = [];
    for (let dm = -span1; dm <= span1; dm++) {
      for (let dn = -span2; dn <= span2; dn++) {
        const m = m0 + dm, n = n0 + dn;
        const tx = m * b1[0] + n * b2[0];
        const ty = m * b1[1] + n * b2[1];
        const dx = tx - center[0], dy = ty - center[1];
        const d2 = dx * dx + dy * dy;
        if (d2 <= rLim2) {
          out.push({
            c: 1,
            s: 0,
            tx,
            ty,
            M: [1, 0, tx, 0, 1, ty, 0, 0, 1],
            invM: [1, 0, -tx, 0, 1, -ty, 0, 0, 1],
            rot180: false,
            d: Math.sqrt(d2)
          });
        }
      }
    }
    for (let dm = -span1; dm <= span1; dm++) {
      for (let dn = -span2; dn <= span2; dn++) {
        const m = m1 + dm, n = n1 + dn;
        const tx = ell + m * b1[0] + n * b2[0];
        const ty = m * b1[1] + n * b2[1];
        const dx = tx - center[0], dy = ty - center[1];
        const d2 = dx * dx + dy * dy;
        if (d2 <= rLim2) {
          out.push({
            c: -1,
            s: 0,
            tx,
            ty,
            M: [-1, 0, tx, 0, -1, ty, 0, 0, 1],
            invM: [-1, 0, tx, 0, -1, ty, 0, 0, 1],
            rot180: true,
            d: Math.sqrt(d2)
          });
        }
      }
    }
    out.sort((a, b) => a.d - b.d);
    return out.length > max3 ? out.slice(0, max3) : out;
  }
  const { D, A } = fourConeCentered(state.orders, state.L, state.tw, {
    commas: [null, null, null, null],
    perm: state.perm,
    k: state.k
  });
  const sol = solidOf(state);
  const cFaces = canonicalFaces(sol);
  const extraSamples = [];
  for (const fc of cFaces) {
    extraSamples.push(fc.P[0], fc.P[1], fc.P[2]);
    extraSamples.push(GH.norm([
      fc.P[0][0] + fc.P[1][0] + fc.P[2][0],
      fc.P[0][1] + fc.P[1][1] + fc.P[2][1],
      fc.P[0][2] + fc.P[1][2] + fc.P[2][2]
    ]));
  }
  const focus = opts.focus || [0, 0];
  const radius = opts.radius ?? 5.4;
  const max2 = opts.max ?? 3500;
  const ms = opts.ms ?? 1200;
  const raw = tilesPSU(D, A, { focus, radius, max: max2, ms, extraSamples });
  return raw.map((t) => ({
    M: t.M,
    invM: invH(t.M),
    g: t.g,
    d: t.d,
    flip: t.flip
  }));
}
function canonicalFaces(sol) {
  return sol.faces.map((fc) => {
    const opp = 6 - (fc.f[0] + fc.f[1] + fc.f[2]);
    let rot = 0;
    if (fc.f[1] < fc.f[rot]) rot = 1;
    if (fc.f[2] < fc.f[rot]) rot = 2;
    return {
      opp,
      f: [fc.f[rot], fc.f[(rot + 1) % 3], fc.f[(rot + 2) % 3]],
      P: [fc.P[rot].slice(), fc.P[(rot + 1) % 3].slice(), fc.P[(rot + 2) % 3].slice()]
    };
  }).sort((a, b) => b.opp - a.opp);
}
function canonicalStar(sol) {
  const G = sol.G;
  const kind = sol.kind;
  const cFaces = canonicalFaces(sol);
  const base = cFaces[0];
  const [fa, fb, fc] = base.f;
  const [Pa, Pb, Pc] = base.P;
  const q = [0, 1, 2, 3].map((u) => [0, 1, 2, 3].map((v) => u === v ? kind === "H" ? 1 : 0 : G.ofDist(sol.dist[u][v])));
  const W0 = G.third(Pa, Pb, q[fa][3], q[fb][3], false);
  const W1 = G.third(Pb, Pc, q[fb][3], q[fc][3], false);
  const W2 = G.third(Pc, Pa, q[fc][3], q[fa][3], false);
  const byFeat = [null, null, null];
  byFeat[fa] = Pa;
  byFeat[fb] = Pb;
  byFeat[fc] = Pc;
  const [P0, P1, P2] = byFeat;
  const wing0 = { f: [fb, fa, 3], P: [Pb, Pa, W0] };
  const wing1 = { f: [fc, fb, 3], P: [Pc, Pb, W1] };
  const wing2 = { f: [fa, fc, 3], P: [Pa, Pc, W2] };
  const faces = canonicalFaces({ faces: [base, wing0, wing1, wing2] });
  const edges = [
    { pair: [0, 1], partKey: "01|23", color: PARTITION_COLORS["01|23"], pts: [P0, P1], dist: sol.dist[0][1] },
    { pair: [0, 2], partKey: "02|13", color: PARTITION_COLORS["02|13"], pts: [P0, P2], dist: sol.dist[0][2] },
    { pair: [0, 3], partKey: "03|12", color: PARTITION_COLORS["03|12"], pts: [P0, W0], dist: sol.dist[0][3] },
    { pair: [1, 2], partKey: "03|12", color: PARTITION_COLORS["03|12"], pts: [P1, P2], dist: sol.dist[1][2] },
    { pair: [1, 3], partKey: "02|13", color: PARTITION_COLORS["02|13"], pts: [P1, W1], dist: sol.dist[1][3] },
    { pair: [2, 3], partKey: "01|23", color: PARTITION_COLORS["01|23"], pts: [P2, W1], dist: sol.dist[2][3] }
  ];
  const centroid = G.norm([
    P0[0] + P1[0] + P2[0],
    P0[1] + P1[1] + P2[1],
    P0[2] + P1[2] + P2[2]
  ]);
  return {
    kind,
    G,
    orders: sol.orders.slice(),
    f: [0, 1, 2, 3],
    P: [P0, P1, P2],
    W: [W0, W1, W2],
    faces,
    edges,
    centroid
  };
}
function intrinsicMetricKey(state) {
  const sol = solidOf(state);
  const d2 = [
    sol.dist[0][1],
    sol.dist[0][2],
    sol.dist[0][3],
    sol.dist[1][2],
    sol.dist[1][3],
    sol.dist[2][3]
  ].map((x) => Number(x).toFixed(6));
  return signatureOf(state) + ":" + d2.join(",");
}
function recentreCameraV(V, state) {
  const kind = kindOf(state);
  if (kind === "E") {
    const ell = state.L;
    const tw = state.tw;
    const [b1, b2] = reduceBasis2D([2 * ell, 0], [4 * ell * tw, 2 / ell]);
    const detB = b1[0] * b2[1] - b1[1] * b2[0];
    const invB = Math.abs(detB) > 1e-12 ? (px, py) => [(b2[1] * px - b2[0] * py) / detB, (-b1[1] * px + b1[0] * py) / detB] : () => [0, 0];
    const invV = inv(V);
    const target = apply(invV, [0, 0, 1]);
    const [u0, v0] = invB(target[0], target[1]);
    const [u1, v1] = invB(target[0] - ell, target[1]);
    const m0 = Math.round(u0), n0 = Math.round(v0);
    const m1 = Math.round(u1), n1 = Math.round(v1);
    let bestM = V;
    let bestD2 = Infinity;
    for (let dm = -1; dm <= 1; dm++) {
      for (let dn = -1; dn <= 1; dn++) {
        const vx0 = (m0 + dm) * b1[0] + (n0 + dn) * b2[0];
        const vy0 = (m0 + dm) * b1[1] + (n0 + dn) * b2[1];
        const g0 = [1, 0, vx0, 0, 1, vy0, 0, 0, 1];
        const M0 = mul(V, g0);
        const p0 = apply(M0, [0, 0, 1]);
        const d02 = p0[0] * p0[0] + p0[1] * p0[1];
        if (d02 < bestD2) {
          bestD2 = d02;
          bestM = M0;
        }
        const vx1 = ell + (m1 + dm) * b1[0] + (n1 + dn) * b2[0];
        const vy1 = (m1 + dm) * b1[1] + (n1 + dn) * b2[1];
        const g1 = [-1, 0, vx1, 0, -1, vy1, 0, 0, 1];
        const M1 = mul(V, g1);
        const p1 = apply(M1, [0, 0, 1]);
        const d1 = p1[0] * p1[0] + p1[1] * p1[1];
        if (d1 < bestD2) {
          bestD2 = d1;
          bestM = M1;
        }
      }
    }
    return GE.fix(bestM, 1);
  }
  try {
    const { D, A } = fourConeCentered(state.orders, state.L, state.tw, {
      commas: [null, null, null, null],
      perm: state.perm,
      k: state.k
    });
    const vPsu = so21ToPSU(V, det(V) < 0);
    const { g } = locateTilePSU(D, A, psuApplyDisc(psuInv(vPsu), [0, 0]));
    return psuToSO21(psuMul(vPsu, g));
  } catch (err) {
    return V;
  }
}
export {
  CARD_KEYS,
  DEFAULT_UI,
  GE,
  GH,
  I3,
  PARTITION_COLORS,
  PART_HEX,
  PART_RGB,
  PRESETS2 as PRESETS,
  activate,
  apply,
  applyCardInput,
  canonicalFaces,
  canonicalStar,
  cardsOf,
  centredFor,
  createPQRSState,
  decomposition,
  det,
  discDist,
  discToHyp,
  featureLabel,
  featureName,
  featureOrder,
  flip,
  fourConeCentered,
  fromHash,
  getCards,
  getTiles,
  hypToDisc,
  intrinsicMetricKey,
  inv,
  invH,
  isFlat,
  isWithinBounds,
  keyOf,
  kindOf,
  layout,
  lengthText,
  locateTilePSU,
  loopQuantity,
  mul,
  neighbour,
  nominalSliderRange,
  ordersOf,
  partnerQuantity,
  pillowCentered,
  pillowsOf,
  psuApplyDisc,
  psuBoostX,
  psuI,
  psuInv,
  psuMul,
  psuNorm,
  psuPow,
  psuRotate,
  psuToSO21,
  recentreCameraV,
  reducedLoopLengths,
  reducedTriangulation,
  setOrders,
  signatureOf,
  so21ToPSU,
  solidOf,
  stateFor,
  stepOrder,
  tilesPSU,
  toHash,
  triangle,
  twistText,
  wheelPanTransform,
  withNumbers
};
