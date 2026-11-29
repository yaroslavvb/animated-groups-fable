// orbifold-mesh.mjs — Intrinsic glued S^2 orbifold mesh, exact hyperbolic/Euclidean cotangent Laplacian,
// and shared WebGL2 instanced renderer (with Canvas2D fallback) for PQRS visualizers.

import {
  GH, GE, solidOf, canonicalFaces, kindOf, invH, mul, apply, inv, I3,
} from './pqrs-engine.mjs';

const PI = Math.PI;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// Canonical unordered pairs of features {0,1,2,3}: 01, 02, 03, 12, 13, 23 -> indices 0..5
const EDGE_IDX = [
  [-1, 0, 1, 2],
  [0, -1, 3, 4],
  [1, 3, -1, 5],
  [2, 4, 5, -1],
];

/**
 * Builds a glued closed topological S^2 mesh from the 4 faces of solidOf(state).
 *   levels: subdivision depth (N = 2^levels per face edge; default 4 => N=16, V=514, E=1536, F=1024).
 *
 * Returns:
 *   {
 *     kind: 'E' | 'H',
 *     levels, N, V, E, F,
 *     coneVerts: [0, 1, 2, 3],     // glued vertex IDs for P, Q, R, S
 *     tris: Uint32Array(3*F),      // glued vertex indices
 *     faceTris: {
 *       positions: Float32Array(9*F), // pair-frame corner coords [x,y,z] (H: hyperboloid, E: [x,y,1])
 *       cornerVid: Uint32Array(3*F),  // glued vertex ID 0..V-1 for each corner
 *       faceIndex: Uint8Array(F),     // face index 0..3
 *     },
 *     faceConePairCoords,          // solidOf(state).faces: [{ f, P }, ...]
 *     vertexPositions: Float32Array(3*V), // representative pair-frame [x,y,z] per glued vertex
 *     vertexFace: Uint8Array(V),          // face index of that representative
 *     cotanLaplacian(),            // -> { n, rowPtr, colIdx, values, diag, M, totalArea, matvec }
 *   }
 */
export function buildOrbifoldMesh(state, levels = 4) {
  const N = 1 << levels;
  const sol = solidOf(state);
  const kind = sol.kind;
  const G = kind === 'H' ? GH : GE;
  const faces = canonicalFaces(sol);

  const numEdgeInt = 6 * (N - 1);
  const perFaceInt = ((N - 1) * (N - 2)) / 2;
  const V = 4 + numEdgeInt + 4 * perFaceInt; // 2*N^2 + 2
  const F = 4 * N * N;
  const E = 6 * N * N;

  const tris = new Uint32Array(3 * F);
  const cornerVid = new Uint32Array(3 * F);
  const facePositions = new Float32Array(9 * F);
  const facePositions64 = new Float64Array(9 * F);
  const faceIndex = new Uint8Array(F);
  const vertexPositions = new Float32Array(3 * V);
  const vertexFace = new Uint8Array(V);
  const seenVert = new Uint8Array(V);

  // Map (a, b) with 0 <= a, b, a+b <= N on a face with features [f0, f1, f2] to glued vertex ID 0..V-1
  function gluedVid(fi, f0, f1, f2, a, b) {
    if (a === 0 && b === 0) return f0;
    if (a === N && b === 0) return f1;
    if (a === 0 && b === N) return f2;

    if (b === 0) {
      // Side f0 -> f1, step t = a in 1..N-1
      const eIdx = EDGE_IDX[f0][f1];
      const t = f0 < f1 ? a : N - a;
      return 4 + eIdx * (N - 1) + (t - 1);
    }
    if (a + b === N) {
      // Side f1 -> f2, step t = b in 1..N-1
      const eIdx = EDGE_IDX[f1][f2];
      const t = f1 < f2 ? b : N - b;
      return 4 + eIdx * (N - 1) + (t - 1);
    }
    if (a === 0) {
      // Side f2 -> f0, step t = N - b from f2 to f0
      const eIdx = EDGE_IDX[f2][f0];
      const t = f2 < f0 ? (N - b) : b;
      return 4 + eIdx * (N - 1) + (t - 1);
    }

    // Face interior: a >= 1, b >= 1, a + b <= N - 1
    // Linear index inside triangle of side M = N - 3 (i.e. a' = a-1, b' = b-1, a'+b' <= N-3):
    const M = N - 2;
    const ap = a - 1;
    const bp = b - 1;
    const localIdx = (ap * (2 * M + 1 - ap)) / 2 + bp;
    return 4 + numEdgeInt + fi * perFaceInt + localIdx;
  }

  const gridId = (a, b) => (a * (2 * N + 3 - a)) / 2 + b;
  const perFaceGrid = ((N + 1) * (N + 2)) / 2;

  let triCursor = 0;

  for (let fi = 0; fi < 4; fi++) {
    const fc = faces[fi];
    const [f0, f1, f2] = fc.f;
    const chart = new Float64Array(3 * perFaceGrid);
    const vids = new Uint32Array(perFaceGrid);

    const setPt = (a, b, p) => {
      const idx = gridId(a, b);
      const o = 3 * idx;
      chart[o] = p[0];
      chart[o + 1] = p[1];
      chart[o + 2] = p[2];
    };
    const midPt = (a1, b1, a2, b2, a, b) => {
      const o1 = 3 * gridId(a1, b1);
      const o2 = 3 * gridId(a2, b2);
      const m = G.norm([
        chart[o1] + chart[o2],
        chart[o1 + 1] + chart[o2 + 1],
        chart[o1 + 2] + chart[o2 + 2],
      ]);
      setPt(a, b, m);
    };

    setPt(0, 0, fc.P[0]);
    setPt(N, 0, fc.P[1]);
    setPt(0, N, fc.P[2]);

    for (let s = N; s > 1; s >>= 1) {
      const h = s >> 1;
      for (let a = 0; a < N; a += s) {
        for (let b = 0; a + b < N; b += s) {
          midPt(a, b, a + s, b, a + h, b);
          midPt(a, b, a, b + s, a, b + h);
          midPt(a + s, b, a, b + s, a + h, b + h);
        }
      }
    }

    for (let a = 0; a <= N; a++) {
      for (let b = 0; a + b <= N; b++) {
        const idx = gridId(a, b);
        const vid = gluedVid(fi, f0, f1, f2, a, b);
        vids[idx] = vid;
        if (!seenVert[vid]) {
          seenVert[vid] = 1;
          const o = 3 * idx;
          vertexPositions[3 * vid] = chart[o];
          vertexPositions[3 * vid + 1] = chart[o + 1];
          vertexPositions[3 * vid + 2] = chart[o + 2];
          vertexFace[vid] = fi;
        }
      }
    }

    const emitTri = (i0, i1, i2) => {
      const t = triCursor++;
      const v0 = vids[i0];
      const v1 = vids[i1];
      const v2 = vids[i2];
      tris[3 * t] = v0;
      tris[3 * t + 1] = v1;
      tris[3 * t + 2] = v2;
      cornerVid[3 * t] = v0;
      cornerVid[3 * t + 1] = v1;
      cornerVid[3 * t + 2] = v2;
      faceIndex[t] = fi;

      const dst = 9 * t;
      const o0 = 3 * i0, o1 = 3 * i1, o2 = 3 * i2;
      facePositions[dst] = facePositions64[dst] = chart[o0];
      facePositions[dst + 1] = facePositions64[dst + 1] = chart[o0 + 1];
      facePositions[dst + 2] = facePositions64[dst + 2] = chart[o0 + 2];
      facePositions[dst + 3] = facePositions64[dst + 3] = chart[o1];
      facePositions[dst + 4] = facePositions64[dst + 4] = chart[o1 + 1];
      facePositions[dst + 5] = facePositions64[dst + 5] = chart[o1 + 2];
      facePositions[dst + 6] = facePositions64[dst + 6] = chart[o2];
      facePositions[dst + 7] = facePositions64[dst + 7] = chart[o2 + 1];
      facePositions[dst + 8] = facePositions64[dst + 8] = chart[o2 + 2];
    };

    for (let a = 0; a < N; a++) {
      for (let b = 0; a + b < N; b++) {
        emitTri(gridId(a, b), gridId(a + 1, b), gridId(a, b + 1));
        if (a + b < N - 1) {
          emitTri(gridId(a + 1, b), gridId(a + 1, b + 1), gridId(a, b + 1));
        }
      }
    }
  }

  let cachedLap = null;

  /**
   * Computes exact intrinsic sparse symmetric PSD cotangent stiffness matrix K (CSR)
   * and strictly positive lumped vertex mass M (Float64Array(V)).
   */
  function cotanLaplacian() {
    if (cachedLap) return cachedLap;

    const M = new Float64Array(V);
    // Accumulate off-diagonal edge weights into per-vertex maps
    const adj = Array.from({ length: V }, () => new Map());
    const addWeight = (u, v, w) => {
      if (u === v) return;
      adj[u].set(v, (adj[u].get(v) || 0) + w);
      adj[v].set(u, (adj[v].get(u) || 0) + w);
    };

    const hypDist = (ax, ay, az, bx, by, bz) => {
      const dx = ax - bx, dy = ay - by, dz = az - bz;
      const dd = dx * dx + dy * dy - dz * dz;
      if (dd < 4 && (dd >= 0 || Math.hypot(dx, dy, dz) < 1e-3 * (az + bz))) {
        return 2 * Math.asinh(Math.sqrt(Math.max(0, dd)) / 2);
      }
      return Math.acosh(Math.max(1, az * bz - ax * bx - ay * by));
    };

    let totalArea = 0;

    for (let t = 0; t < F; t++) {
      const v0 = tris[3 * t];
      const v1 = tris[3 * t + 1];
      const v2 = tris[3 * t + 2];
      const o = 9 * t;
      const x0 = facePositions64[o], y0 = facePositions64[o + 1], z0 = facePositions64[o + 2];
      const x1 = facePositions64[o + 3], y1 = facePositions64[o + 4], z1 = facePositions64[o + 5];
      const x2 = facePositions64[o + 6], y2 = facePositions64[o + 7], z2 = facePositions64[o + 8];

      let cot0, cot1, cot2, area;

      if (kind === 'E') {
        const ux = x1 - x0, uy = y1 - y0;
        const vx = x2 - x0, vy = y2 - y0;
        const wx = x2 - x1, wy = y2 - y1;
        const twoArea = Math.abs(ux * vy - uy * vx);
        area = 0.5 * twoArea;
        const denom = Math.max(1e-30, 2 * twoArea);
        cot0 = (ux * vx + uy * vy) / denom;
        cot1 = -(ux * wx + uy * wy) / denom;
        cot2 = (vx * wx + vy * wy) / denom;
      } else {
        const a = hypDist(x1, y1, z1, x2, y2, z2);
        const b = hypDist(x0, y0, z0, x2, y2, z2);
        const c = hypDist(x0, y0, z0, x1, y1, z1);

        // L'Huilier's theorem for exact small hyperbolic triangle area
        const s = 0.5 * (a + b + c);
        const t4 = Math.sqrt(Math.max(0,
          Math.tanh(s * 0.5) *
          Math.tanh(Math.max(0, s - a) * 0.5) *
          Math.tanh(Math.max(0, s - b) * 0.5) *
          Math.tanh(Math.max(0, s - c) * 0.5)
        ));
        area = 4 * Math.atan(t4);

        const ca = Math.cosh(a), cb = Math.cosh(b), cc = Math.cosh(c);
        const sa = Math.sinh(a), sb = Math.sinh(b), sc = Math.sinh(c);

        const cosA = clamp((cb * cc - ca) / Math.max(1e-30, sb * sc), -1 + 1e-15, 1 - 1e-15);
        const cosB = clamp((ca * cc - cb) / Math.max(1e-30, sa * sc), -1 + 1e-15, 1 - 1e-15);
        const cosC = clamp((ca * cb - cc) / Math.max(1e-30, sa * sb), -1 + 1e-15, 1 - 1e-15);

        cot0 = 0.5 * cosA / Math.sqrt(Math.max(1e-30, 1 - cosA * cosA));
        cot1 = 0.5 * cosB / Math.sqrt(Math.max(1e-30, 1 - cosB * cosB));
        cot2 = 0.5 * cosC / Math.sqrt(Math.max(1e-30, 1 - cosC * cosC));
      }

      addWeight(v1, v2, cot0);
      addWeight(v0, v2, cot1);
      addWeight(v0, v1, cot2);

      const third = area / 3;
      M[v0] += third;
      M[v1] += third;
      M[v2] += third;
      totalArea += area;
    }

    // Build sorted CSR matrix K (including diagonal entries so K*1 = 0 to machine precision)
    const rowPtr = new Uint32Array(V + 1);
    let nnz = 0;
    for (let i = 0; i < V; i++) {
      rowPtr[i] = nnz;
      nnz += adj[i].size + 1;
    }
    rowPtr[V] = nnz;

    const colIdx = new Uint32Array(nnz);
    const values = new Float64Array(nnz);
    const diag = new Float64Array(V);

    for (let i = 0; i < V; i++) {
      const neighbors = Array.from(adj[i].entries());
      let rowSum = 0;
      for (let k = 0; k < neighbors.length; k++) rowSum += neighbors[k][1];
      diag[i] = rowSum;

      // Insert diagonal in sorted column order
      const entries = neighbors.map(([j, w]) => [j, -w]);
      entries.push([i, rowSum]);
      entries.sort((a, b) => a[0] - b[0]);

      let ptr = rowPtr[i];
      for (let k = 0; k < entries.length; k++) {
        colIdx[ptr] = entries[k][0];
        values[ptr] = entries[k][1];
        ptr++;
      }
    }

    function matvec(x, out = new Float64Array(V)) {
      for (let i = 0; i < V; i++) {
        let sum = 0;
        const start = rowPtr[i];
        const end = rowPtr[i + 1];
        for (let p = start; p < end; p++) {
          sum += values[p] * x[colIdx[p]];
        }
        out[i] = sum;
      }
      return out;
    }

    cachedLap = {
      n: V,
      rowPtr,
      colIdx,
      values,
      diag,
      M,
      totalArea,
      matvec,
    };
    return cachedLap;
  }

  return {
    kind,
    levels,
    N,
    V,
    E,
    F,
    coneVerts: [0, 1, 2, 3],
    tris,
    faceTris: {
      positions: facePositions,
      cornerVid,
      faceIndex,
    },
    faceConePairCoords: faces.map((fc) => ({ f: fc.f.slice(), P: fc.P.map((p) => p.slice()) })),
    vertexPositions,
    vertexFace,
    cotanLaplacian,
  };
}

// =====================================================================================================
// Colormap helpers (shared between WebGL2 shader and Canvas2D fallback)
// =====================================================================================================

const PALETTE_ID = {
  rdbu: 0,
  viridis: 1,
  tealgold: 2,
  inferno: 3,
  phase: 4,
};

function evalPaletteJS(t, paletteId) {
  const u = clamp(t, 0, 1);
  if (paletteId === 1) {
    // viridis approximation
    const r = clamp(0.267 + u * (0.005 + u * (1.28 - 0.56 * u)), 0, 1);
    const g = clamp(0.005 + u * (1.39 - 0.49 * u), 0, 1);
    const b = clamp(0.329 + u * (1.42 - u * (2.58 - 0.96 * u)), 0, 1);
    return [r, g, b];
  }
  if (paletteId === 2) {
    // tealGold: #0F766E -> #F6F5F0 -> #D97706
    if (u < 0.5) {
      const s = u * 2;
      return [0.059 + s * (0.965 - 0.059), 0.463 + s * (0.961 - 0.463), 0.431 + s * (0.941 - 0.431)];
    }
    const s = (u - 0.5) * 2;
    return [0.965 + s * (0.851 - 0.965), 0.961 + s * (0.467 - 0.961), 0.941 + s * (0.024 - 0.941)];
  }
  if (paletteId === 3) {
    // inferno-like warm
    const r = clamp(0.05 + 1.8 * u - 0.85 * u * u, 0, 1);
    const g = clamp(0.02 + 0.95 * u * u, 0, 1);
    const b = clamp(0.18 + 1.4 * u * (1 - u) - 0.1 * u, 0, 1);
    return [r, g, b];
  }
  if (paletteId === 4) {
    // cyclic phase (HSL-like)
    const ang = u * 2 * PI;
    return [
      0.55 + 0.4 * Math.cos(ang),
      0.55 + 0.4 * Math.cos(ang - (2 * PI) / 3),
      0.55 + 0.4 * Math.cos(ang + (2 * PI) / 3),
    ];
  }
  // 0: rdbu diverging (#0072B2 -> #F8F7F4 -> #D55E00)
  if (u < 0.5) {
    const s = u * 2;
    return [0.0 + s * 0.973, 0.447 + s * (0.969 - 0.447), 0.698 + s * (0.957 - 0.698)];
  }
  const s = (u - 0.5) * 2;
  return [0.973 + s * (0.835 - 0.973), 0.969 + s * (0.369 - 0.969), 0.957 + s * (0.0 - 0.957)];
}

/** Builds camera 3x3 row-major matrix V from camera { V?, cx, cy, rot } and kind 'E'|'H'. */
export function cameraMatrix(kind, camera = {}) {
  if (camera && camera.V && camera.V.length === 9) return camera.V;
  const cx = camera?.cx || 0;
  const cy = camera?.cy || 0;
  const rot = camera?.rot || 0;
  const c = Math.cos(rot), s = Math.sin(rot);
  const R = [c, -s, 0, s, c, 0, 0, 0, 1];
  if (kind === 'E') {
    const T = [1, 0, -cx, 0, 1, -cy, 0, 0, 1];
    return mul(R, T);
  }
  // Hyperbolic: Möbius boost taking disc point (cx, cy) -> (0, 0), then rotation rot
  const r2 = cx * cx + cy * cy;
  if (r2 < 1e-18) return R;
  const clampR = r2 >= 0.999 ? Math.sqrt(0.999 / r2) : 1;
  const wx = cx * clampR, wy = cy * clampR, w2 = wx * wx + wy * wy;
  const k = 1 / (1 - w2);
  const p = [2 * wx * k, 2 * wy * k, (1 + w2) * k];
  const b = 1 / (p[2] + 1);
  const B = [
    1 + p[0] * p[0] * b, p[0] * p[1] * b, -p[0],
    p[0] * p[1] * b, 1 + p[1] * p[1] * b, -p[1],
    -p[0], -p[1], p[2],
  ];
  return mul(R, B);
}

// =====================================================================================================
// WebGL2 Instanced Orbifold Renderer + Canvas2D Fallback
// =====================================================================================================

const VS_SRC = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in float aVid;
layout(location = 2) in vec3 aTile0;
layout(location = 3) in vec3 aTile1;
layout(location = 4) in vec3 aTile2;

uniform sampler2D uVertTex;
uniform int uTexWidth;
uniform vec3 uCam0;
uniform vec3 uCam1;
uniform vec3 uCam2;
uniform vec2 uScale;
uniform int uKind; // 0 = E, 1 = H

out vec4 vData;
out vec2 vPlane;

void main() {
  int vid = int(aVid + 0.5);
  ivec2 tc = ivec2(vid % uTexWidth, vid / uTexWidth);
  vData = texelFetch(uVertTex, tc, 0);

  vec3 w = vec3(dot(aTile0, aPos), dot(aTile1, aPos), dot(aTile2, aPos));
  vec3 c = vec3(dot(uCam0, w), dot(uCam1, w), dot(uCam2, w));

  vec2 p;
  if (uKind == 1) {
    float z1 = max(1.00001, c.z + 1.0);
    p = c.xy / z1;
  } else {
    p = c.xy;
  }
  vPlane = p;
  gl_Position = vec4(p * uScale, 0.0, 1.0);
}`;

const FS_SRC = `#version 300 es
precision highp float;
precision highp int;

in vec4 vData;
in vec2 vPlane;

uniform int uKind;        // 0 = E, 1 = H
uniform int uMode;        // 0 = color, 1 = scalar, 2 = vec2
uniform int uPalette;     // 0 = rdbu, 1 = viridis, 2 = tealGold, 3 = inferno, 4 = phase
uniform vec2 uRange;      // (min, max)
uniform float uContours;  // contour count (0 = off)
uniform float uContourAlpha;
uniform float uPixelWidth; // disc-space width of 1 pixel

out vec4 fragColor;

vec3 evalPalette(float t, int pal) {
  float u = clamp(t, 0.0, 1.0);
  if (pal == 1) {
    return clamp(vec3(
      0.267 + u * (0.005 + u * (1.28 - 0.56 * u)),
      0.005 + u * (1.39 - 0.49 * u),
      0.329 + u * (1.42 - u * (2.58 - 0.96 * u))
    ), 0.0, 1.0);
  }
  if (pal == 2) {
    vec3 c0 = vec3(0.059, 0.463, 0.431);
    vec3 cm = vec3(0.965, 0.961, 0.941);
    vec3 c1 = vec3(0.851, 0.467, 0.024);
    return u < 0.5 ? mix(c0, cm, u * 2.0) : mix(cm, c1, (u - 0.5) * 2.0);
  }
  if (pal == 3) {
    return clamp(vec3(
      0.05 + 1.8 * u - 0.85 * u * u,
      0.02 + 0.95 * u * u,
      0.18 + 1.4 * u * (1.0 - u) - 0.1 * u
    ), 0.0, 1.0);
  }
  if (pal == 4) {
    float ang = u * 6.28318530718;
    return 0.55 + 0.4 * vec3(cos(ang), cos(ang - 2.0943951), cos(ang + 2.0943951));
  }
  // 0: rdbu (Okabe-Ito blue -> paper -> vermillion)
  vec3 c0 = vec3(0.0, 0.447, 0.698);
  vec3 cm = vec3(0.973, 0.969, 0.957);
  vec3 c1 = vec3(0.835, 0.369, 0.0);
  return u < 0.5 ? mix(c0, cm, u * 2.0) : mix(cm, c1, (u - 0.5) * 2.0);
}

void main() {
  float alphaMask = 1.0;
  if (uKind == 1) {
    float r = length(vPlane);
    if (r > 1.0 + uPixelWidth) discard;
    alphaMask = 1.0 - smoothstep(1.0 - uPixelWidth, 1.0 + uPixelWidth, r);
  }

  vec4 col;
  if (uMode == 0) {
    col = vData;
  } else if (uMode == 1) {
    float span = max(1e-9, uRange.y - uRange.x);
    float u = (vData.x - uRange.x) / span;
    vec3 rgb = evalPalette(u, uPalette);
    if (uContours > 0.5) {
      float f = u * uContours;
      float d = abs(fract(f - 0.5) - 0.5) / max(1e-5, fwidth(f));
      float line = 1.0 - smoothstep(0.6, 1.4, d);
      rgb = mix(rgb, vec3(0.10, 0.10, 0.12), line * uContourAlpha);
    }
    col = vec4(rgb, 1.0);
  } else {
    // vec2 mode: phase + magnitude
    float mag = length(vData.xy);
    float ang = atan(vData.y, vData.x) / 6.28318530718 + 0.5;
    float span = max(1e-9, uRange.y - uRange.x);
    float lum = clamp((mag - uRange.x) / span, 0.15, 1.0);
    vec3 rgb = evalPalette(ang, 4) * lum;
    if (uContours > 0.5) {
      float f = mag / span * uContours;
      float d = abs(fract(f - 0.5) - 0.5) / max(1e-5, fwidth(f));
      float line = 1.0 - smoothstep(0.6, 1.4, d);
      rgb = mix(rgb, vec3(0.08, 0.08, 0.10), line * uContourAlpha);
    }
    col = vec4(rgb, 1.0);
  }

  fragColor = vec4(col.rgb, col.a * alphaMask);
}`;

const RIM_VS_SRC = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uScale;
uniform float uRadius;
void main() {
  int seg = gl_VertexID / 2;
  int end = gl_VertexID & 1;
  float ang = float(seg + end) * (6.28318530718 / 192.0);
  vec2 p = vec2(cos(ang), sin(ang)) * uRadius;
  gl_Position = vec4(p * uScale, 0.0, 1.0);
}`;

const RIM_FS_SRC = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 uRimColor;
out vec4 fragColor;
void main() {
  fragColor = uRimColor;
}`;

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('Shader compile error: ' + msg);
  }
  return s;
}

function linkProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const msg = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error('Program link error: ' + msg);
  }
  return p;
}

/**
 * Creates a WebGL2 instanced renderer for tiled orbifold meshes, with automatic Canvas2D fallback.
 */
export function createOrbifoldWebGLRenderer(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', {
      preserveDrawingBuffer: true,
      antialias: true,
      alpha: true,
    });
  } catch (err) {
    gl = null;
  }

  if (!gl) {
    return createCanvas2DFallback(canvas);
  }

  // Check RGBA32F texture support (always present in WebGL2 with texelFetch)
  let prog, rimProg;
  try {
    prog = linkProgram(gl, VS_SRC, FS_SRC);
    rimProg = linkProgram(gl, RIM_VS_SRC, RIM_FS_SRC);
  } catch (err) {
    if (typeof console !== 'undefined') console.warn('createOrbifoldWebGLRenderer: WebGL2 fallback to Canvas2D:', err);
    return createCanvas2DFallback(canvas);
  }

  const vao = gl.createVertexArray();
  const rimVao = gl.createVertexArray();
  const posBuf = gl.createBuffer();
  const vidBuf = gl.createBuffer();
  const tileBuf = gl.createBuffer();
  const vertTex = gl.createTexture();

  gl.bindVertexArray(vao);

  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, vidBuf);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, tileBuf);
  for (let row = 0; row < 3; row++) {
    const loc = 2 + row;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 36, row * 12);
    gl.vertexAttribDivisor(loc, 1);
  }
  gl.bindVertexArray(null);

  gl.bindTexture(gl.TEXTURE_2D, vertTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);

  const locs = {
    uVertTex: gl.getUniformLocation(prog, 'uVertTex'),
    uTexWidth: gl.getUniformLocation(prog, 'uTexWidth'),
    uCam0: gl.getUniformLocation(prog, 'uCam0'),
    uCam1: gl.getUniformLocation(prog, 'uCam1'),
    uCam2: gl.getUniformLocation(prog, 'uCam2'),
    uScale: gl.getUniformLocation(prog, 'uScale'),
    uKind: gl.getUniformLocation(prog, 'uKind'),
    uMode: gl.getUniformLocation(prog, 'uMode'),
    uPalette: gl.getUniformLocation(prog, 'uPalette'),
    uRange: gl.getUniformLocation(prog, 'uRange'),
    uContours: gl.getUniformLocation(prog, 'uContours'),
    uContourAlpha: gl.getUniformLocation(prog, 'uContourAlpha'),
    uPixelWidth: gl.getUniformLocation(prog, 'uPixelWidth'),
  };
  const rimLocs = {
    uScale: gl.getUniformLocation(rimProg, 'uScale'),
    uRadius: gl.getUniformLocation(rimProg, 'uRadius'),
    uRimColor: gl.getUniformLocation(rimProg, 'uRimColor'),
  };

  let cachedMesh = null;
  let cachedTriVerts = 0;
  let texW = 256;
  let texH = 1;
  let texBuf = null;
  let tileFloatBuf = new Float32Array(0);
  let vidFloatBuf = new Float32Array(0);

  function uploadMesh(mesh) {
    if (cachedMesh === mesh) return;
    cachedMesh = mesh;
    const nCorners = 3 * mesh.F;
    cachedTriVerts = nCorners;

    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.faceTris.positions, gl.STATIC_DRAW);

    if (vidFloatBuf.length < nCorners) vidFloatBuf = new Float32Array(nCorners);
    const cvid = mesh.faceTris.cornerVid;
    for (let i = 0; i < nCorners; i++) vidFloatBuf[i] = cvid[i];
    gl.bindBuffer(gl.ARRAY_BUFFER, vidBuf);
    gl.bufferData(gl.ARRAY_BUFFER, vidFloatBuf.subarray(0, nCorners), gl.STATIC_DRAW);

    texW = Math.min(256, Math.max(1, mesh.V));
    texH = Math.ceil(mesh.V / texW);
    texBuf = new Float32Array(texW * texH * 4);
    gl.bindTexture(gl.TEXTURE_2D, vertTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, texW, texH, 0, gl.RGBA, gl.FLOAT, texBuf);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function resize(cssW, cssH, dpr = 1) {
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    return { w, h };
  }

  function render(opts = {}) {
    const {
      state,
      mesh,
      tiles = [],
      colors = null,
      scalars = null,
      vec2 = null,
      mode = null,
      palette = 'rdbu',
      range = null,
      contours = 0,
      contourAlpha = 0.35,
      background = null,
      discRim = true,
      camera = {},
    } = opts;

    if (!mesh || !tiles.length) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }

    uploadMesh(mesh);

    const w = canvas.width || 1;
    const h = canvas.height || 1;
    gl.viewport(0, 0, w, h);

    const kindStr = state ? kindOf(state) : mesh.kind;
    const kind = kindStr === 'H' ? 1 : 0;

    // Upload per-vertex data into texBuf
    const V = mesh.V;
    let modeInt = 0;
    let lo = -1, hi = 1;

    if (mode === 'color' || (!mode && colors)) {
      modeInt = 0;
      if (colors) {
        for (let i = 0; i < V * 4; i++) texBuf[i] = colors[i];
      }
    } else if (mode === 'vec2' || (!mode && vec2)) {
      modeInt = 2;
      let maxMag = 0;
      if (vec2) {
        for (let i = 0; i < V; i++) {
          const vx = vec2[2 * i], vy = vec2[2 * i + 1];
          texBuf[4 * i] = vx;
          texBuf[4 * i + 1] = vy;
          const m = Math.hypot(vx, vy);
          if (m > maxMag) maxMag = m;
        }
      }
      lo = range ? range[0] : 0;
      hi = range ? range[1] : (maxMag > 1e-9 ? maxMag : 1);
    } else {
      modeInt = 1;
      let mn = Infinity, mx = -Infinity;
      if (scalars) {
        for (let i = 0; i < V; i++) {
          const v = scalars[i];
          texBuf[4 * i] = v;
          if (v < mn) mn = v;
          if (v > mx) mx = v;
        }
      }
      if (range) {
        lo = range[0];
        hi = range[1];
      } else if (Number.isFinite(mn) && Number.isFinite(mx) && mx > mn) {
        lo = mn;
        hi = mx;
      }
    }

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, vertTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, texW, texH, gl.RGBA, gl.FLOAT, texBuf);

    // Upload tile matrices (9 floats per tile)
    const nTiles = tiles.length;
    if (tileFloatBuf.length < nTiles * 9) {
      tileFloatBuf = new Float32Array(nTiles * 9);
    }
    for (let i = 0; i < nTiles; i++) {
      const M = tiles[i].M;
      const o = i * 9;
      tileFloatBuf[o] = M[0];
      tileFloatBuf[o + 1] = M[1];
      tileFloatBuf[o + 2] = M[2];
      tileFloatBuf[o + 3] = M[3];
      tileFloatBuf[o + 4] = M[4];
      tileFloatBuf[o + 5] = M[5];
      tileFloatBuf[o + 6] = M[6];
      tileFloatBuf[o + 7] = M[7];
      tileFloatBuf[o + 8] = M[8];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, tileBuf);
    gl.bufferData(gl.ARRAY_BUFFER, tileFloatBuf.subarray(0, nTiles * 9), gl.DYNAMIC_DRAW);

    // Clear
    if (background) {
      gl.clearColor(background[0], background[1], background[2], background[3] ?? 1);
    } else {
      gl.clearColor(0, 0, 0, 0);
    }
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const Vcam = cameraMatrix(kindStr, camera);
    const zoom = camera?.zoom || 1;
    const minDim = Math.min(w, h);
    const radiusPx = kind === 1 ? 0.46 * minDim : (0.46 * minDim) / 2.2;
    const sx = (zoom * radiusPx) / (0.5 * w);
    const sy = (zoom * radiusPx) / (0.5 * h);

    gl.useProgram(prog);
    gl.uniform1i(locs.uVertTex, 0);
    gl.uniform1i(locs.uTexWidth, texW);
    gl.uniform3f(locs.uCam0, Vcam[0], Vcam[1], Vcam[2]);
    gl.uniform3f(locs.uCam1, Vcam[3], Vcam[4], Vcam[5]);
    gl.uniform3f(locs.uCam2, Vcam[6], Vcam[7], Vcam[8]);
    gl.uniform2f(locs.uScale, sx, sy);
    gl.uniform1i(locs.uKind, kind);
    gl.uniform1i(locs.uMode, modeInt);
    gl.uniform1i(locs.uPalette, PALETTE_ID[String(palette || 'rdbu').toLowerCase()] ?? 0);
    gl.uniform2f(locs.uRange, lo, hi);
    gl.uniform1f(locs.uContours, contours || 0);
    gl.uniform1f(locs.uContourAlpha, contourAlpha);
    gl.uniform1f(locs.uPixelWidth, 1.5 / Math.max(1, zoom * radiusPx));

    gl.bindVertexArray(vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, cachedTriVerts, nTiles);
    gl.bindVertexArray(null);

    if (kind === 1 && discRim) {
      gl.useProgram(rimProg);
      gl.uniform2f(rimLocs.uScale, sx, sy);
      gl.uniform1f(rimLocs.uRadius, 1.0);
      gl.uniform4f(rimLocs.uRimColor, 0.35, 0.35, 0.38, 0.45);
      gl.bindVertexArray(rimVao);
      gl.drawArrays(gl.LINE_LOOP, 0, 192);
      gl.bindVertexArray(null);
    }
  }

  function dispose() {
    gl.deleteBuffer(posBuf);
    gl.deleteBuffer(vidBuf);
    gl.deleteBuffer(tileBuf);
    gl.deleteTexture(vertTex);
    gl.deleteVertexArray(vao);
    gl.deleteVertexArray(rimVao);
    gl.deleteProgram(prog);
    gl.deleteProgram(rimProg);
  }

  return { ok: true, isWebGL: true, render, resize, dispose };
}

function createCanvas2DFallback(canvas) {
  const ctx = canvas.getContext('2d');
  return {
    ok: !!ctx,
    isWebGL: false,
    resize(cssW, cssH, dpr = 1) {
      const w = Math.max(1, Math.round(cssW * dpr));
      const h = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      return { w, h };
    },
    render(opts = {}) {
      if (!ctx) return;
      const {
        state, mesh, tiles = [], colors = null, scalars = null, vec2 = null,
        mode = null, palette = 'rdbu', range = null, discRim = true, camera = {},
      } = opts;
      const w = canvas.width || 1, h = canvas.height || 1;
      ctx.clearRect(0, 0, w, h);
      if (!mesh || !tiles.length) return;

      const kindStr = state ? kindOf(state) : mesh.kind;
      const isH = kindStr === 'H';
      const Vcam = cameraMatrix(kindStr, camera);
      const zoom = camera?.zoom || 1;
      const minDim = Math.min(w, h);
      const radiusPx = isH ? 0.46 * minDim : (0.46 * minDim) / 2.2;
      const cxPx = w * 0.5, cyPx = h * 0.5;
      const palId = PALETTE_ID[String(palette || 'rdbu').toLowerCase()] ?? 0;

      let lo = -1, hi = 1;
      if (range) { lo = range[0]; hi = range[1]; }
      else if (scalars) {
        let mn = Infinity, mx = -Infinity;
        for (let i = 0; i < mesh.V; i++) {
          if (scalars[i] < mn) mn = scalars[i];
          if (scalars[i] > mx) mx = scalars[i];
        }
        if (mx > mn) { lo = mn; hi = mx; }
      }

      const colorOf = (vid) => {
        if ((mode === 'color' || (!mode && colors)) && colors) {
          const o = 4 * vid;
          return `rgba(${Math.round(colors[o] * 255)},${Math.round(colors[o + 1] * 255)},${Math.round(colors[o + 2] * 255)},${colors[o + 3]})`;
        }
        if ((mode === 'vec2' || (!mode && vec2)) && vec2) {
          const vx = vec2[2 * vid], vy = vec2[2 * vid + 1];
          const u = Math.atan2(vy, vx) / (2 * PI) + 0.5;
          const [r, g, b] = evalPaletteJS(u, 4);
          return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
        }
        if (scalars) {
          const u = (scalars[vid] - lo) / Math.max(1e-9, hi - lo);
          const [r, g, b] = evalPaletteJS(u, palId);
          return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
        }
        return '#8fd0c6';
      };

      ctx.save();
      if (isH) {
        ctx.beginPath();
        ctx.arc(cxPx, cyPx, zoom * radiusPx, 0, 2 * PI);
        ctx.clip();
      }

      const pos = mesh.faceTris.positions;
      const cvid = mesh.faceTris.cornerVid;
      const F = mesh.F;

      for (let ti = 0; ti < tiles.length; ti++) {
        const M = mul(Vcam, tiles[ti].M);
        for (let f = 0; f < F; f++) {
          const o = 9 * f;
          const x0 = pos[o], y0 = pos[o + 1], z0 = pos[o + 2];
          const x1 = pos[o + 3], y1 = pos[o + 4], z1 = pos[o + 5];
          const x2 = pos[o + 6], y2 = pos[o + 7], z2 = pos[o + 8];

          const proj = (x, y, z) => {
            const cx = M[0] * x + M[1] * y + M[2] * z;
            const cy = M[3] * x + M[4] * y + M[5] * z;
            const cz = M[6] * x + M[7] * y + M[8] * z;
            const px = isH ? cx / (cz + 1) : cx;
            const py = isH ? cy / (cz + 1) : cy;
            return [cxPx + px * zoom * radiusPx, cyPx - py * zoom * radiusPx];
          };
          const [sx0, sy0] = proj(x0, y0, z0);
          const [sx1, sy1] = proj(x1, y1, z1);
          const [sx2, sy2] = proj(x2, y2, z2);
          ctx.fillStyle = colorOf(cvid[3 * f]);
          ctx.beginPath();
          ctx.moveTo(sx0, sy0);
          ctx.lineTo(sx1, sy1);
          ctx.lineTo(sx2, sy2);
          ctx.closePath();
          ctx.fill();
        }
      }

      ctx.restore();
      if (isH && discRim) {
        ctx.beginPath();
        ctx.arc(cxPx, cyPx, zoom * radiusPx, 0, 2 * PI);
        ctx.strokeStyle = 'rgba(90,90,100,0.45)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
    },
    dispose() {},
  };
}
