// spherelift.js — from the round sphere BACK to the pattern: a chain of points of the sphere, followed in the pattern.
// Pure: no DOM.
//
// smooth.js lays the pattern on a sphere (place: a point of the pattern -> its point of the sphere). The "fix" box
// (page.js) needs the other way: the chainmail is held still ON THE SPHERE while the Twist moves the cone points, and
// the Pattern pane has to show what those fixed curves are in the pattern now. No formula is turned round for it:
// the sphere's own MESH is walked. Each of its triangles knows its three corners' points of the pattern (the print's
// chart: `corners`, 9 numbers a triangle, all three in one sheet of the pattern), so a point of the sphere inside a
// triangle has a point of the pattern, by its weights. Going on along a chain, from triangle to triangle:
//
//   · across an edge two triangles share, their corners may be given in two sheets (at the seam where the loop
//     closes, along a seal): the motion of the pattern that carries one sheet's edge onto the other's is exact (the
//     two ends of the edge fix it), and the walk goes on through it;
//   · across a line where two meshes only touch (the loop: the two caps' rims are two polygons; a pair of 2s' seal,
//     where the rim is folded on itself) the next triangle is looked for among all, and the motion is the one of a
//     short list handed over (`jumps`: whole turns of the loop, half turns about the pair of 2s) that keeps the chain
//     in one piece.
//
// What comes out is ONE continuous path in the pattern (the engine's pair frame). Round a closed curve of the sphere
// it ends at a copy of its first point: the pattern's motion that belongs to that curve.
//
//   const L = createLift({ positions, triangles, corners, weld, key }, kind, jumps);    kind: 'H' | 'E'; jumps: [3 x 3 motions]
//                                         weld: which points of the mesh are one (smooth.js gives it; without it,
//                                         points at one place are); key: meshes of one key have the same triangles
//                                         and the same weld (their neighbours are found once)
//   L.path(points) -> [[x, y, z], …]      points: 3 numbers a point, on the sphere (any radius), each step short
//   L.pieces(points) -> [[[x, y, z], …], …]   the same chain SHEET BY SHEET, for drawing: each piece a stretch of it
//                                         in one sheet, as the chart itself has it (near the middle of the pattern,
//                                         where the numbers are exact); where the chain goes over a seam the piece
//                                         ends with the next point as its own sheet has it, and the next piece
//                                         begins with the point before as ITS sheet has it: the two share that step.
//                                         Under every motion of the pattern the pieces are the chain under every
//                                         motion of the pattern. (path() multiplies the seams' motions up as it
//                                         goes: after a few long ones, a loop of Length 6 three times over, the
//                                         product has no figures left and the path leaps. pieces() multiplies none.)
//   L.stats                               { edges, jumps, searches } of the last path or pieces

const mul = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) C[3 * r + k] = A[3 * r] * B[k] + A[3 * r + 1] * B[3 + k] + A[3 * r + 2] * B[6 + k]; return C; };
const app = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

// ---- the two planes: a point's frame (the motion that carries the origin to X and the first axis toward Y), a distance
const GEO = {
  H: {
    norm: (v) => { const n = Math.sqrt(Math.max(1e-300, v[2] * v[2] - v[0] * v[0] - v[1] * v[1])); return [v[0] / n, v[1] / n, v[2] / n]; },
    // (two forms: far apart, the one from the product of the two points: the other one takes the difference of
    // squares that may be 1e20, and has said 0 for a point 18 away; close together, the other one, which is exact there)
    dist: (a, b) => { const c = a[2] * b[2] - a[0] * b[0] - a[1] * b[1]; return c > 2 ? Math.acosh(c) : 2 * Math.asinh(Math.sqrt(Math.max(0, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2) / 4)); },
    inverse: (M) => [M[0], M[3], -M[6], M[1], M[4], -M[7], -M[2], -M[5], M[8]],
    frame(X, Y) {
      const [x, y, z] = X, k = 1 / (z + 1);
      const to0 = [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z], from0 = [1 + x * x * k, x * y * k, x, x * y * k, 1 + y * y * k, y, x, y, z];
      const q = app(to0, Y), l = Math.hypot(q[0], q[1]) || 1, c = q[0] / l, s = q[1] / l;
      return mul(from0, [c, -s, 0, s, c, 0, 0, 0, 1]);
    },
  },
  E: {
    norm: (v) => [v[0] / (v[2] || 1), v[1] / (v[2] || 1), 1],
    dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
    inverse: (M) => { const a = M[0], b = M[1], c = M[3], d = M[4], det = a * d - b * c || 1, ia = d / det, ib = -b / det, ic = -c / det, id = a / det; return [ia, ib, -(ia * M[2] + ib * M[5]), ic, id, -(ic * M[2] + id * M[5]), 0, 0, 1]; },
    frame(X, Y) { const dx = Y[0] - X[0], dy = Y[1] - X[1], l = Math.hypot(dx, dy) || 1, c = dx / l, s = dy / l; return [c, -s, X[0], s, c, X[1], 0, 0, 1]; },
  },
};

const neighbours = new Map();          // a mesh's key -> each triangle's neighbour across each edge

export function createLift(mesh, kind = 'H', jumps = [I3]) {
  const G = GEO[kind === 'E' ? 'E' : 'H'], T = mesh.triangles, nT = T.length / 3, C = mesh.corners, nV = mesh.positions.length / 3;
  // the mesh's points, on the unit sphere
  const U = new Float64Array(3 * nV);
  for (let v = 0; v < nV; v++) { const x = mesh.positions[3 * v], y = mesh.positions[3 * v + 1], z = mesh.positions[3 * v + 2], l = Math.hypot(x, y, z) || 1; U[3 * v] = x / l; U[3 * v + 1] = y / l; U[3 * v + 2] = z / l; }
  // each triangle's neighbour across each of its edges (edge e runs from corner e to corner e + 1): 3 t' + e', or -1.
  // Points that are one point of the pillow are one (the grid's seam and the seal's two sides are given twice).
  const topoKey = mesh.key && mesh.weld ? `${mesh.key}:${nV}:${nT}` : null;
  let across = topoKey ? neighbours.get(topoKey) : null;
  if (!across) {
    let weld = mesh.weld;
    if (!weld) {
      weld = new Int32Array(nV);
      const seen = new Map();
      for (let v = 0; v < nV; v++) {
        const key = `${Math.round(U[3 * v] * 2e5)},${Math.round(U[3 * v + 1] * 2e5)},${Math.round(U[3 * v + 2] * 2e5)}`;
        const w = seen.get(key);
        if (w === undefined) { seen.set(key, v); weld[v] = v; } else weld[v] = w;
      }
    }
    across = new Int32Array(3 * nT).fill(-1);
    const open = new Map();
    for (let t = 0; t < nT; t++) for (let e = 0; e < 3; e++) {
      const a = weld[T[3 * t + e]], b = weld[T[3 * t + ((e + 1) % 3)]];
      if (a === b) continue;                                   // (an edge of no length)
      const key = a < b ? a * nV + b : b * nV + a, other = open.get(key);
      if (other === undefined) open.set(key, 3 * t + e);
      else { across[3 * t + e] = other; across[other] = 3 * t + e; open.delete(key); }
    }
    if (topoKey) { if (neighbours.size > 8) neighbours.clear(); neighbours.set(topoKey, across); }
  }
  const corner = (t, c) => [C[9 * t + 3 * c], C[9 * t + 3 * c + 1], C[9 * t + 3 * c + 2]];
  const stats = { edges: 0, jumps: 0, searches: 0 };
  const w3 = [0, 0, 0];
  /** p's three weights in triangle t (each the triangle it makes with an edge, as seen from the middle of the sphere); the least is returned. */
  function weights(t, px, py, pz) {
    const a = 3 * T[3 * t], b = 3 * T[3 * t + 1], c = 3 * T[3 * t + 2];
    const ax = U[a], ay = U[a + 1], az = U[a + 2], bx = U[b], by = U[b + 1], bz = U[b + 2], cx = U[c], cy = U[c + 1], cz = U[c + 2];
    // det(p, b, c) weighs a; det(a, p, c) weighs b; det(a, b, p) weighs c
    w3[0] = px * (by * cz - bz * cy) - py * (bx * cz - bz * cx) + pz * (bx * cy - by * cx);
    w3[1] = ax * (py * cz - pz * cy) - ay * (px * cz - pz * cx) + az * (px * cy - py * cx);
    w3[2] = ax * (by * pz - bz * py) - ay * (bx * pz - bz * px) + az * (bx * py - by * px);
    return Math.min(w3[0], w3[1], w3[2]);
  }
  /** The triangle the point lies in, looked for among all: the one it is deepest in (and on its own side of the sphere). */
  function search(px, py, pz) {
    stats.searches++;
    let best = -1, deep = -Infinity;
    for (let t = 0; t < nT; t++) {
      const a = 3 * T[3 * t];
      if (U[a] * px + U[a + 1] * py + U[a + 2] * pz < 0.3) continue;          // (far off)
      const least = weights(t, px, py, pz), sum = w3[0] + w3[1] + w3[2];
      if (!(sum > 1e-14)) continue;                                         // (a triangle of no size)
      const d = least / sum;
      if (d > deep) { deep = d; best = t; }
    }
    return best;
  }
  /** The pattern's point of p in triangle t (its corners' sheet). */
  function chartAt(t, px, py, pz) {
    weights(t, px, py, pz);
    const wa = Math.max(0, w3[0]), wb = Math.max(0, w3[1]), wc = Math.max(0, w3[2]), s = wa + wb + wc || 1;
    const A = corner(t, 0), B = corner(t, 1), D = corner(t, 2);
    return G.norm([(wa * A[0] + wb * B[0] + wc * D[0]) / s, (wa * A[1] + wb * B[1] + wc * D[1]) / s, (wa * A[2] + wb * B[2] + wc * D[2]) / s]);
  }

  function path(points) {
    const n = Math.floor(points.length / 3), out = [];
    stats.edges = 0; stats.jumps = 0; stats.searches = 0;
    let t = -1, g = I3.slice(), last = null;
    for (let i = 0; i < n; i++) {
      let px = points[3 * i], py = points[3 * i + 1], pz = points[3 * i + 2];
      const l = Math.hypot(px, py, pz) || 1;
      px /= l; py /= l; pz /= l;
      if (t < 0) t = search(px, py, pz);
      else {
        // walk: out through the edge the point lies farthest beyond, into the neighbour, until it is inside
        for (let guard = 0; guard < 4000; guard++) {
          const least = weights(t, px, py, pz);
          if (least >= -1e-12) break;
          // (weight 0 is corner a's: the point lies beyond the edge b c, which is edge 1; weight 1: edge 2; weight 2: edge 0)
          const e = w3[0] === least ? 1 : w3[1] === least ? 2 : 0, link = across[3 * t + e];
          if (link < 0) {
            // the mesh ends here: on, in the triangle found among all, by the motion that keeps the chain in one piece
            const next = search(px, py, pz);
            if (next < 0 || next === t) break;
            const y = chartAt(next, px, py, pz);
            let pick = I3, near = Infinity;
            if (last) for (const J of jumps) { const d = G.dist(app(mul(g, J), y), last); if (d < near) { near = d; pick = J; } }
            g = mul(g, pick); t = next; stats.jumps++;
            break;
          }
          const t2 = Math.floor(link / 3), e2 = link % 3;
          // the edge as this triangle has it (from its corner e to e + 1) and as the next one has it (the other way round)
          const A1 = corner(t, e), A2 = corner(t, (e + 1) % 3), B1 = corner(t2, (e2 + 1) % 3), B2 = corner(t2, e2);
          if (G.dist(A1, B1) + G.dist(A2, B2) > 1e-9) g = mul(g, mul(G.frame(A1, A2), G.inverse(G.frame(B1, B2))));
          t = t2; stats.edges++;
        }
      }
      if (t < 0) { out.push(last ? last.slice() : [0, 0, 1]); continue; }
      last = G.norm(app(g, chartAt(t, px, py, pz)));
      out.push(last);
    }
    return out;
  }
  const same = (M) => Math.abs(M[0] - 1) + Math.abs(M[1]) + Math.abs(M[2]) + Math.abs(M[3]) + Math.abs(M[4] - 1) + Math.abs(M[5]) + Math.abs(M[6]) + Math.abs(M[7]) + Math.abs(M[8] - 1) < 1e-9;
  function pieces(points) {
    const n = Math.floor(points.length / 3), out = [];
    stats.edges = 0; stats.jumps = 0; stats.searches = 0;
    let t = -1, run = null, before = null;          // before: the point before this one, as the sheet of triangle t has it
    for (let i = 0; i < n; i++) {
      let px = points[3 * i], py = points[3 * i + 1], pz = points[3 * i + 2];
      const l = Math.hypot(px, py, pz) || 1;
      px /= l; py /= l; pz /= l;
      if (t < 0) {
        t = search(px, py, pz);
        if (t < 0) continue;
        before = chartAt(t, px, py, pz); run = [before]; out.push(run);
        continue;
      }
      // the walk of path(), with the motions of THIS step only: r carries the sheet walked into onto the sheet left
      let r = null;
      for (let guard = 0; guard < 4000; guard++) {
        const least = weights(t, px, py, pz);
        if (least >= -1e-12) break;
        const e = w3[0] === least ? 1 : w3[1] === least ? 2 : 0, link = across[3 * t + e];
        if (link < 0) {
          const next = search(px, py, pz);
          if (next < 0 || next === t) break;
          const y = chartAt(next, px, py, pz);
          let pick = I3, near = Infinity;
          for (const J of jumps) { const d = G.dist(app(r ? mul(r, J) : J, y), before); if (d < near) { near = d; pick = J; } }
          r = r ? mul(r, pick) : pick; t = next; stats.jumps++;
          break;
        }
        const t2 = Math.floor(link / 3), e2 = link % 3;
        const A1 = corner(t, e), A2 = corner(t, (e + 1) % 3), B1 = corner(t2, (e2 + 1) % 3), B2 = corner(t2, e2);
        if (G.dist(A1, B1) + G.dist(A2, B2) > 1e-9) { const F = mul(G.frame(A1, A2), G.inverse(G.frame(B1, B2))); r = r ? mul(r, F) : F; }
        t = t2; stats.edges++;
      }
      const y = chartAt(t, px, py, pz);
      if (r && !same(r)) {
        // over a seam: the piece ends with this point as its own sheet has it, the next begins with the point before
        run.push(G.norm(app(r, y)));
        run = [G.norm(app(G.inverse(r), before)), y]; out.push(run);
      } else run.push(y);
      before = y;
    }
    return out;
  }
  return { path, pieces, stats, triangles: nT };
}
