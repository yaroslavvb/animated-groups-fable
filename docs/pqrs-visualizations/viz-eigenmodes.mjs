// viz-eigenmodes.mjs — Laplace-Beltrami Eigenfunctions / Chladni Patterns visualizer
// Computes the lowest K=16 non-trivial generalized eigenmodes of K * psi = lambda * M * psi
// using RCM banded Cholesky shift-invert + Block Krylov & subspace refinement.

import { signatureOf, intrinsicMetricKey } from './pqrs-engine.mjs';
import { buildOrbifoldMesh } from './orbifold-mesh.mjs';
import { mountVisualizer } from './pqrs-shell.mjs';

const TAU = 2 * Math.PI;
const NUM_MODES = 16;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

const STYLES = [
  { value: 'chladni', label: 'Chladni Nodal' },
  { value: 'stained', label: 'Phase Stained Glass' },
  { value: 'topo', label: 'Topographic Bands' },
  { value: 'interference', label: 'Interference' },
];

const PALETTES = [
  { value: 'tealgold', label: 'Teal & Gold' },
  { value: 'rdbu', label: 'Blue & Vermilion' },
  { value: 'viridis', label: 'Viridis' },
  { value: 'inferno', label: 'Inferno' },
  { value: 'phase', label: 'Harmonic Phase' },
];

const ARTISTIC_PRESETS = [
  {
    label: 'Chladni Plate',
    values: { style: 'chladni', k1: 1, k2: 3, mix: 0.75, phase: 1.20, sharpness: 5.5, palette: 'tealgold' },
  },
  {
    label: 'Phase Vortex',
    values: { style: 'stained', k1: 1, k2: 2, mix: 0.90, phase: 1.57, sharpness: 4.0, palette: 'phase' },
  },
  {
    label: 'Harmonic Contours',
    values: { style: 'topo', k1: 3, k2: 6, mix: 0.65, phase: 1.05, sharpness: 6.0, palette: 'rdbu' },
  },
  {
    label: 'High Nodal Web',
    values: { style: 'interference', k1: 6, k2: 11, mix: 0.85, phase: 1.35, sharpness: 7.5, palette: 'inferno' },
  },
];

/**
 * Solves K * psi = lambda * M * psi for the lowest K non-trivial eigenmodes
 * (deflating the constant kernel mode 1) via RCM-reordered banded Cholesky shift-invert
 * with Block Krylov initialization and subspace refinement.
 */
function solveOrbifoldEigenmodes(mesh, K = NUM_MODES) {
  const t0 = performance.now();
  const lap = mesh.cotanLaplacian();
  const n = lap.n;
  const { rowPtr, colIdx, values, M, totalArea } = lap;

  const invSqrtM = new Float64Array(n);
  const y0 = new Float64Array(n);
  const invSqrtArea = 1 / Math.sqrt(totalArea);
  for (let i = 0; i < n; i++) {
    invSqrtM[i] = 1 / Math.sqrt(M[i]);
    y0[i] = Math.sqrt(M[i]) * invSqrtArea;
  }

  // Reverse Cuthill-McKee ordering
  const deg = new Int32Array(n);
  for (let i = 0; i < n; i++) deg[i] = rowPtr[i + 1] - rowPtr[i] - 1;
  const bfsFar = (start) => {
    const dist = new Int32Array(n).fill(-1);
    const q = [start];
    dist[start] = 0;
    let head = 0, far = start;
    while (head < q.length) {
      const u = q[head++];
      far = u;
      for (let p = rowPtr[u]; p < rowPtr[u + 1]; p++) {
        const v = colIdx[p];
        if (dist[v] < 0) {
          dist[v] = dist[u] + 1;
          q.push(v);
        }
      }
    }
    return far;
  };
  const root = bfsFar(bfsFar(0));
  const visited = new Uint8Array(n);
  const perm = new Int32Array(n);
  let cursor = 0;
  for (let s = 0; s < n; s++) {
    const start = s === 0 ? root : s;
    if (visited[start]) continue;
    const queue = [start];
    visited[start] = 1;
    let qh = 0;
    while (qh < queue.length) {
      const u = queue[qh++];
      perm[cursor++] = u;
      const nbrs = [];
      for (let p = rowPtr[u]; p < rowPtr[u + 1]; p++) {
        const v = colIdx[p];
        if (!visited[v]) {
          visited[v] = 1;
          nbrs.push(v);
        }
      }
      nbrs.sort((a, b) => deg[a] - deg[b]);
      for (let i = 0; i < nbrs.length; i++) queue.push(nbrs[i]);
    }
  }
  perm.reverse();
  const invPerm = new Int32Array(n);
  for (let i = 0; i < n; i++) invPerm[perm[i]] = i;

  let bw = 0;
  for (let i = 0; i < n; i++) {
    const u = perm[i];
    for (let p = rowPtr[u]; p < rowPtr[u + 1]; p++) {
      const d = i - invPerm[colIdx[p]];
      if (d > bw) bw = d;
    }
  }

  // Banded lower-triangular Cholesky of B = M^{-1/2} K M^{-1/2} + sigma * I
  const stride = bw + 1;
  const L = new Float64Array(n * stride);
  const sigma = 0.05 / totalArea;
  for (let i = 0; i < n; i++) {
    const u = perm[i];
    const rb = i * stride;
    for (let p = rowPtr[u]; p < rowPtr[u + 1]; p++) {
      const v = colIdx[p];
      const j = invPerm[v];
      if (j <= i) {
        let val = invSqrtM[u] * values[p] * invSqrtM[v];
        if (i === j) val += sigma;
        L[rb + (i - j)] = val;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const rb = i * stride;
    let sum = L[rb];
    for (let d = 1; d <= bw && i - d >= 0; d++) {
      const v = L[rb + d];
      sum -= v * v;
    }
    const diag = Math.sqrt(Math.max(1e-18, sum));
    L[rb] = diag;
    const invD = 1 / diag;
    const jMax = Math.min(n - 1, i + bw);
    for (let k = i + 1; k <= jMax; k++) {
      const kb = k * stride;
      const dki = k - i;
      let s = L[kb + dki];
      const dMax = Math.min(bw - dki, i);
      for (let d = 1; d <= dMax; d++) {
        s -= L[kb + dki + d] * L[rb + d];
      }
      L[kb + dki] = s * invD;
    }
  }

  const tmp = new Float64Array(n);
  function solveB(b, x) {
    for (let i = 0; i < n; i++) tmp[i] = b[perm[i]];
    for (let i = 0; i < n; i++) {
      const rb = i * stride;
      let s = tmp[i];
      for (let d = 1; d <= bw && i - d >= 0; d++) s -= L[rb + d] * tmp[i - d];
      tmp[i] = s / L[rb];
    }
    for (let i = n - 1; i >= 0; i--) {
      let s = tmp[i];
      const kMax = Math.min(n - 1, i + bw);
      for (let k = i + 1; k <= kMax; k++) s -= L[k * stride + (k - i)] * tmp[k];
      tmp[i] = s / L[i * stride];
    }
    for (let i = 0; i < n; i++) x[perm[i]] = tmp[i];
  }

  function applyA(x, out) {
    for (let i = 0; i < n; i++) tmp[i] = x[i] * invSqrtM[i];
    lap.matvec(tmp, out);
    for (let i = 0; i < n; i++) out[i] *= invSqrtM[i];
  }

  function deflateY0(v) {
    let dot = 0;
    for (let i = 0; i < n; i++) dot += v[i] * y0[i];
    for (let i = 0; i < n; i++) v[i] -= dot * y0[i];
  }

  function orthonormList(vecs, count) {
    for (let c = 0; c < count; c++) {
      deflateY0(vecs[c]);
      for (let pass = 0; pass < 2; pass++) {
        for (let j = 0; j < c; j++) {
          let d = 0;
          for (let i = 0; i < n; i++) d += vecs[c][i] * vecs[j][i];
          for (let i = 0; i < n; i++) vecs[c][i] -= d * vecs[j][i];
        }
      }
      let nm = 0;
      for (let i = 0; i < n; i++) nm += vecs[c][i] * vecs[c][i];
      nm = 1 / Math.sqrt(Math.max(1e-30, nm));
      for (let i = 0; i < n; i++) vecs[c][i] *= nm;
    }
  }

  function rayleighRitz(vecs, P, keep) {
    const AQ = Array.from({ length: P }, () => new Float64Array(n));
    for (let c = 0; c < P; c++) applyA(vecs[c], AQ[c]);
    const H = new Float64Array(P * P);
    const V = new Float64Array(P * P);
    for (let i = 0; i < P; i++) {
      V[i * P + i] = 1;
      for (let j = i; j < P; j++) {
        let s = 0;
        for (let r = 0; r < n; r++) s += vecs[i][r] * AQ[j][r];
        H[i * P + j] = H[j * P + i] = s;
      }
    }
    for (let sw = 0; sw < 28; sw++) {
      let maxOff = 0;
      for (let p = 0; p < P; p++) {
        for (let q = p + 1; q < P; q++) {
          const g = H[p * P + q];
          if (Math.abs(g) > maxOff) maxOff = Math.abs(g);
          if (Math.abs(g) < 1e-14) continue;
          const tau = (H[q * P + q] - H[p * P + p]) / (2 * g);
          const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
          const c = 1 / Math.sqrt(1 + t * t), s = t * c;
          H[p * P + p] -= t * g;
          H[q * P + q] += t * g;
          H[p * P + q] = H[q * P + p] = 0;
          for (let r = 0; r < P; r++) {
            if (r === p || r === q) continue;
            const hp = H[r * P + p], hq = H[r * P + q];
            H[r * P + p] = H[p * P + r] = c * hp - s * hq;
            H[r * P + q] = H[q * P + r] = s * hp + c * hq;
          }
          for (let r = 0; r < P; r++) {
            const vp = V[r * P + p], vq = V[r * P + q];
            V[r * P + p] = c * vp - s * vq;
            V[r * P + q] = s * vp + c * vq;
          }
        }
      }
      if (maxOff < 1e-13) break;
    }

    const order = Array.from({ length: P }, (_, i) => i).sort((a, b) => H[a * P + a] - H[b * P + b]);
    const outVecs = [];
    const lambdas = [];
    for (let k = 0; k < keep; k++) {
      const col = order[k];
      lambdas.push(Math.max(0, H[col * P + col]));
      const y = new Float64Array(n);
      for (let c = 0; c < P; c++) {
        const w = V[c * P + col];
        for (let i = 0; i < n; i++) y[i] += w * vecs[c][i];
      }
      outVecs.push(y);
    }
    return { vecs: outVecs, lambdas };
  }

  // Stage 1: Block Krylov (B=4, S=11 -> 44 basis vectors)
  const B = 4, S = 11, P = B * S;
  const Q = Array.from({ length: P }, () => new Float64Array(n));
  for (let c = 0; c < B; c++) {
    for (let i = 0; i < n; i++) {
      Q[c][i] = Math.sin((c + 1) * (i + 1) * 0.6180339887 + c * 0.37) + 0.3 * Math.cos((c + 2) * i * 0.271828);
    }
  }
  orthonormList(Q, B);
  for (let step = 0; step < S - 1; step++) {
    for (let c = 0; c < B; c++) {
      const src = Q[step * B + c];
      const dst = Q[(step + 1) * B + c];
      solveB(src, dst);
      deflateY0(dst);
      const maxCol = (step + 1) * B + c;
      for (let pass = 0; pass < 2; pass++) {
        for (let j = 0; j < maxCol; j++) {
          let d = 0;
          for (let i = 0; i < n; i++) d += dst[i] * Q[j][i];
          for (let i = 0; i < n; i++) dst[i] -= d * Q[j][i];
        }
      }
      let nm = 0;
      for (let i = 0; i < n; i++) nm += dst[i] * dst[i];
      nm = 1 / Math.sqrt(Math.max(1e-30, nm));
      for (let i = 0; i < n; i++) dst[i] *= nm;
    }
  }

  // Stage 2: Subspace refinement on top (K + 8) Ritz vectors
  const keep = Math.min(P, K + 8);
  let rr = rayleighRitz(Q, P, keep);
  const Z = Array.from({ length: keep }, () => new Float64Array(n));
  for (let it = 0; it < 5; it++) {
    for (let c = 0; c < keep; c++) solveB(rr.vecs[c], Z[c]);
    orthonormList(Z, keep);
    for (let c = 0; c < keep; c++) rr.vecs[c].set(Z[c]);
  }
  rr = rayleighRitz(rr.vecs, keep, K);

  // Convert back to M-orthonormal (RMS=1) eigenmodes psi_k with deterministic sign
  const sqrtArea = Math.sqrt(totalArea);
  const modes = rr.vecs.map((y) => {
    const psi = new Float64Array(n);
    for (let i = 0; i < n; i++) psi[i] = y[i] * invSqrtM[i] * sqrtArea;
    // Deterministic sign: anchor on first cone vertex (or first vertex) with substantial amplitude
    let anchor = 0;
    let bestAmp = 0;
    for (let c = 0; c < 4; c++) {
      if (Math.abs(psi[c]) > 0.15) {
        anchor = c;
        bestAmp = Math.abs(psi[c]);
        break;
      }
    }
    if (bestAmp === 0) {
      for (let i = 0; i < n; i++) {
        if (Math.abs(psi[i]) > bestAmp) {
          bestAmp = Math.abs(psi[i]);
          anchor = i;
        }
      }
    }
    if (psi[anchor] < 0) {
      for (let i = 0; i < n; i++) psi[i] = -psi[i];
    }
    return psi;
  });

  return {
    lambdas: rr.lambdas,
    modes,
    totalArea,
    solveMs: performance.now() - t0,
  };
}

// ---- Palette evaluator (matches orbifold-mesh.mjs palettes) ----
function evalPalette(t, pal) {
  const u = clamp(t, 0, 1);
  if (pal === 'viridis') {
    return [
      clamp(0.267 + u * (0.005 + u * (1.28 - 0.56 * u)), 0, 1),
      clamp(0.005 + u * (1.39 - 0.49 * u), 0, 1),
      clamp(0.329 + u * (1.42 - u * (2.58 - 0.96 * u)), 0, 1),
    ];
  }
  if (pal === 'tealgold') {
    if (u < 0.5) {
      const s = u * 2;
      return [0.059 + s * (0.965 - 0.059), 0.463 + s * (0.961 - 0.463), 0.431 + s * (0.941 - 0.431)];
    }
    const s = (u - 0.5) * 2;
    return [0.965 + s * (0.851 - 0.965), 0.961 + s * (0.467 - 0.961), 0.941 + s * (0.024 - 0.941)];
  }
  if (pal === 'inferno') {
    return [
      clamp(0.05 + 1.8 * u - 0.85 * u * u, 0, 1),
      clamp(0.02 + 0.95 * u * u, 0, 1),
      clamp(0.18 + 1.4 * u * (1 - u) - 0.1 * u, 0, 1),
    ];
  }
  if (pal === 'phase') {
    const ang = u * TAU;
    return [
      0.55 + 0.4 * Math.cos(ang),
      0.55 + 0.4 * Math.cos(ang - TAU / 3),
      0.55 + 0.4 * Math.cos(ang + TAU / 3),
    ];
  }
  // rdbu
  if (u < 0.5) {
    const s = u * 2;
    return [s * 0.973, 0.447 + s * (0.969 - 0.447), 0.698 + s * (0.957 - 0.698)];
  }
  const s = (u - 0.5) * 2;
  return [0.973 + s * (0.835 - 0.973), 0.969 + s * (0.369 - 0.969), 0.957 + s * (-0.957)];
}

// ---- Subtle Eigenvalue Spectrum Strip in Stage Panel ----
let spectrumBarEl = null;
function updateSpectrumUI(lambdas, k1, k2) {
  if (typeof document === 'undefined') return;
  if (!spectrumBarEl) {
    const stagePanel = document.querySelector('.pqv-stage-panel');
    if (!stagePanel) return;
    spectrumBarEl = document.createElement('div');
    spectrumBarEl.style.cssText = [
      'display:flex',
      'align-items:flex-end',
      'gap:4px',
      'padding:6px 8px 4px',
      'border:1px solid var(--pqv-hairline)',
      'border-radius:8px',
      'background:var(--pqv-card)',
      'font-family:var(--pqv-mono)',
      'font-size:11px',
      'color:var(--pqv-muted)',
      'overflow-x:auto',
    ].join(';');
    stagePanel.appendChild(spectrumBarEl);
  }

  const showCount = Math.min(12, lambdas.length);
  const maxLam = Math.max(1e-6, lambdas[showCount - 1]);
  spectrumBarEl.textContent = '';

  const label = document.createElement('span');
  label.textContent = 'λ₁..₁₂';
  label.style.cssText = 'flex:none;margin-right:4px;font-weight:650;align-self:center;color:var(--pqv-muted);';
  spectrumBarEl.appendChild(label);

  for (let i = 0; i < showCount; i++) {
    const idx = i + 1;
    const isK1 = idx === k1;
    const isK2 = idx === k2;
    const col = document.createElement('div');
    col.title = `λ_${idx} = ${lambdas[i].toFixed(3)}`;
    col.style.cssText = [
      'flex:1 1 0',
      'min-width:28px',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'gap:2px',
    ].join(';');

    const barWrap = document.createElement('div');
    barWrap.style.cssText = 'width:100%;height:18px;display:flex;align-items:flex-end;justify-content:center;';
    const bar = document.createElement('div');
    const hPct = Math.max(12, Math.round((lambdas[i] / maxLam) * 100));
    bar.style.cssText = [
      'width:68%',
      `height:${hPct}%`,
      'border-radius:2px 2px 0 0',
      isK1
        ? 'background:var(--pqv-part-1)'
        : isK2
        ? 'background:var(--pqv-part-2)'
        : 'background:color-mix(in srgb, var(--pqv-ink) 28%, transparent)',
    ].join(';');
    barWrap.appendChild(bar);

    const num = document.createElement('span');
    num.textContent = lambdas[i] >= 10 ? String(Math.round(lambdas[i])) : lambdas[i].toFixed(1);
    num.style.cssText = `font-size:10px;line-height:1;letter-spacing:-0.02em;font-weight:${isK1 || isK2 ? '700' : '500'};color:${
      isK1 ? 'var(--pqv-part-1)' : isK2 ? 'var(--pqv-part-2)' : 'var(--pqv-muted)'
    };`;

    col.appendChild(barWrap);
    col.appendChild(num);
    spectrumBarEl.appendChild(col);
  }
}

// ---- Geometry & Eigenmode Cache ----
let cachedGeoKey = '';
let cachedMetricKey = '';
let cachedMesh = null;
let cachedEigen = null;

// Reusable field buffers
let freBuf = new Float32Array(0);
let fimBuf = new Float32Array(0);
let scalarBuf = new Float32Array(0);
let vec2Buf = new Float32Array(0);
let colorBuf = new Float32Array(0);

function dotM(u, v, M, totalArea) {
  let s = 0;
  for (let i = 0; i < u.length; i++) s += M[i] * u[i] * v[i];
  return s / totalArea;
}

/** Computes orthogonal Procrustes factor R = U * V^T for d x d overlap matrix C (one-sided Jacobi SVD). */
function polarFactor(C, d) {
  if (d === 2) {
    const c00 = C[0], c01 = C[1], c10 = C[2], c11 = C[3];
    const rx = c00 + c11, ry = c10 - c01;
    const fx = c00 - c11, fy = c10 + c01;
    const rN = Math.hypot(rx, ry);
    const fN = Math.hypot(fx, fy);
    if (rN >= fN) {
      const inv = rN > 1e-12 ? 1 / rN : 1;
      const c = rN > 1e-12 ? rx * inv : 1;
      const s = rN > 1e-12 ? ry * inv : 0;
      return [c, -s, s, c];
    }
    const inv = fN > 1e-12 ? 1 / fN : 1;
    const c = fN > 1e-12 ? fx * inv : 1;
    const s = fN > 1e-12 ? fy * inv : 0;
    return [c, s, s, -c];
  }

  // One-sided Jacobi SVD on columns of U = C * V -> U = U_orth * Sigma
  const U = C.slice();
  const V = new Float64Array(d * d);
  for (let i = 0; i < d; i++) V[i * d + i] = 1;

  for (let sw = 0; sw < 14; sw++) {
    let maxOff = 0;
    for (let p = 0; p < d; p++) {
      for (let q = p + 1; q < d; q++) {
        let a = 0, b = 0, g = 0;
        for (let r = 0; r < d; r++) {
          const up = U[r * d + p], uq = U[r * d + q];
          a += up * up;
          b += uq * uq;
          g += up * uq;
        }
        maxOff = Math.max(maxOff, Math.abs(g));
        if (Math.abs(g) < 1e-14 * Math.sqrt(Math.max(1e-30, a * b))) continue;
        const tau = (b - a) / (2 * g);
        const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
        const c = 1 / Math.sqrt(1 + t * t), s = t * c;
        for (let r = 0; r < d; r++) {
          const up = U[r * d + p], uq = U[r * d + q];
          U[r * d + p] = c * up - s * uq;
          U[r * d + q] = s * up + c * uq;
          const vp = V[r * d + p], vq = V[r * d + q];
          V[r * d + p] = c * vp - s * vq;
          V[r * d + q] = s * vp + c * vq;
        }
      }
    }
    if (maxOff < 1e-13) break;
  }

  // Orthonormalize columns of U (completing any null singular directions)
  for (let p = 0; p < d; p++) {
    for (let j = 0; j < p; j++) {
      let dot = 0;
      for (let r = 0; r < d; r++) dot += U[r * d + p] * U[r * d + j];
      for (let r = 0; r < d; r++) U[r * d + p] -= dot * U[r * d + j];
    }
    let nm = 0;
    for (let r = 0; r < d; r++) nm += U[r * d + p] * U[r * d + p];
    if (nm < 1e-12) {
      // Pick standard basis vector most orthogonal to earlier columns
      let bestK = 0, bestNorm = -1;
      for (let k = 0; k < d; k++) {
        const cand = new Float64Array(d);
        cand[k] = 1;
        for (let j = 0; j < p; j++) {
          let dot = 0;
          for (let r = 0; r < d; r++) dot += cand[r] * U[r * d + j];
          for (let r = 0; r < d; r++) cand[r] -= dot * U[r * d + j];
        }
        let cn = 0;
        for (let r = 0; r < d; r++) cn += cand[r] * cand[r];
        if (cn > bestNorm) {
          bestNorm = cn;
          bestK = k;
        }
      }
      for (let r = 0; r < d; r++) U[r * d + p] = r === bestK ? 1 : 0;
      for (let j = 0; j < p; j++) {
        let dot = 0;
        for (let r = 0; r < d; r++) dot += U[r * d + p] * U[r * d + j];
        for (let r = 0; r < d; r++) U[r * d + p] -= dot * U[r * d + j];
      }
      nm = 0;
      for (let r = 0; r < d; r++) nm += U[r * d + p] * U[r * d + p];
    }
    const invN = 1 / Math.sqrt(Math.max(1e-30, nm));
    for (let r = 0; r < d; r++) U[r * d + p] *= invN;
  }

  // R = U * V^T
  const R = new Float64Array(d * d);
  for (let i = 0; i < d; i++) {
    for (let j = 0; j < d; j++) {
      let s = 0;
      for (let k = 0; k < d; k++) s += U[i * d + k] * V[j * d + k];
      R[i * d + j] = s;
    }
  }
  return R;
}

/** Aligns newly solved modes to prevModes via M-inner-product sign and cluster Procrustes. */
function alignModesToPrev(modes, lambdas, prevModes, M, totalArea) {
  const K = modes.length;
  const n = modes[0].length;
  let i = 0;
  while (i < K) {
    let j = i + 1;
    const tol = 0.04 * Math.max(1, lambdas[i]);
    while (j < K && Math.abs(lambdas[j] - lambdas[i]) < tol) j++;
    const d = j - i;
    if (d === 1) {
      if (dotM(modes[i], prevModes[i], M, totalArea) < 0) {
        for (let v = 0; v < n; v++) modes[i][v] = -modes[i][v];
      }
    } else {
      const C = new Float64Array(d * d);
      for (let a = 0; a < d; a++) {
        for (let b = 0; b < d; b++) {
          C[a * d + b] = dotM(modes[i + a], prevModes[i + b], M, totalArea);
        }
      }
      const R = polarFactor(C, d);
      const aligned = Array.from({ length: d }, () => new Float64Array(n));
      for (let b = 0; b < d; b++) {
        for (let a = 0; a < d; a++) {
          const w = R[a * d + b];
          const src = modes[i + a];
          const dst = aligned[b];
          for (let v = 0; v < n; v++) dst[v] += w * src[v];
        }
      }
      for (let b = 0; b < d; b++) modes[i + b] = aligned[b];
    }
    i = j;
  }
}

function ensureEigenData(state) {
  const sig = signatureOf(state);
  const geoKey = `${sig}|${state.perm.join('')}|${state.L.toFixed(6)}|${state.tw.toFixed(6)}`;
  if (geoKey !== cachedGeoKey || !cachedMesh) {
    cachedGeoKey = geoKey;
    cachedMesh = buildOrbifoldMesh(state, 4);
    const V = cachedMesh.V;
    if (freBuf.length !== V) {
      freBuf = new Float32Array(V);
      fimBuf = new Float32Array(V);
      scalarBuf = new Float32Array(V);
      vec2Buf = new Float32Array(2 * V);
      colorBuf = new Float32Array(4 * V);
    }
  }

  const metricKey = intrinsicMetricKey(state);
  if (metricKey !== cachedMetricKey || !cachedEigen) {
    const prevEigen = cachedEigen;
    cachedMetricKey = metricKey;
    const nextEigen = solveOrbifoldEigenmodes(cachedMesh, NUM_MODES);
    if (
      prevEigen &&
      prevEigen.signature === sig &&
      prevEigen.modes.length === nextEigen.modes.length &&
      prevEigen.modes[0].length === nextEigen.modes[0].length
    ) {
      const lap = cachedMesh.cotanLaplacian();
      alignModesToPrev(nextEigen.modes, nextEigen.lambdas, prevEigen.modes, lap.M, lap.totalArea);
    }
    nextEigen.signature = sig;
    cachedEigen = nextEigen;
  }

  return { mesh: cachedMesh, eigen: cachedEigen };
}

function renderEigenmodes(ctx) {
  const { state, tiles, camera, artistic, renderer } = ctx;
  if (!renderer) return;

  const { mesh, eigen } = ensureEigenData(state);
  const V = mesh.V;
  const k1 = clamp(Math.round(artistic.k1), 1, NUM_MODES);
  const k2 = clamp(Math.round(artistic.k2), 1, NUM_MODES);
  const psi1 = eigen.modes[k1 - 1];
  const psi2 = eigen.modes[k2 - 1];
  const mix = artistic.mix;
  const phase = artistic.phase;
  const mCos = mix * Math.cos(phase);
  const mSin = mix * Math.sin(phase);

  updateSpectrumUI(eigen.lambdas, k1, k2);

  let maxMag = 1e-6;
  let sumSq = 0;
  for (let i = 0; i < V; i++) {
    const re = psi1[i] + mCos * psi2[i];
    const im = mSin * psi2[i];
    freBuf[i] = re;
    fimBuf[i] = im;
    const m2 = re * re + im * im;
    sumSq += m2;
    const m = Math.sqrt(m2);
    if (m > maxMag) maxMag = m;
  }
  const rms = Math.max(1e-6, Math.sqrt(sumSq / V));
  const style = artistic.style;
  const palette = artistic.palette;
  const sharp = artistic.sharpness;

  if (style === 'topo') {
    const qCos = Math.cos(0.35);
    const qSin = Math.sin(0.35);
    let maxAbs = 1e-6;
    for (let i = 0; i < V; i++) {
      const s = freBuf[i] * qCos + fimBuf[i] * qSin;
      scalarBuf[i] = s;
      if (Math.abs(s) > maxAbs) maxAbs = Math.abs(s);
    }
    const lim = Math.min(maxAbs, 2.6 * rms);
    const evenContours = Math.max(2, 2 * Math.round(sharp));
    renderer.render({
      state,
      mesh,
      tiles,
      scalars: scalarBuf,
      mode: 'scalar',
      palette,
      range: [-lim, lim],
      contours: evenContours,
      contourAlpha: 0.52,
      discRim: true,
      camera,
    });
    return;
  }

  if (style === 'stained' && palette === 'phase') {
    for (let i = 0; i < V; i++) {
      vec2Buf[2 * i] = freBuf[i];
      vec2Buf[2 * i + 1] = fimBuf[i];
    }
    renderer.render({
      state,
      mesh,
      tiles,
      vec2: vec2Buf,
      mode: 'vec2',
      range: [0, Math.min(maxMag, 2.8 * rms)],
      contours: Math.max(2, 2 * Math.round(sharp * 0.85)),
      contourAlpha: 0.45,
      discRim: true,
      camera,
    });
    return;
  }

  // Per-vertex RGBA coloring for Chladni Nodal, Phase Stained Glass (custom palettes), and Interference
  const sandSharp = sharp * sharp * 0.72;
  for (let i = 0; i < V; i++) {
    const re = freBuf[i] / rms;
    const im = fimBuf[i] / rms;
    const mag = Math.hypot(re, im);
    const ang = Math.atan2(im, re);
    const ph = ang / TAU + 0.5;
    let r, g, b;

    if (style === 'chladni') {
      const u = 0.5 + 0.48 * Math.tanh(re * 0.9 + 0.25 * im);
      [r, g, b] = evalPalette(u, palette);
      // Primary Chladni nodal sand along Re(F)=0, secondary chiral nodal filament along Im(F)=0
      const sandRe = Math.exp(-sandSharp * re * re);
      const sandIm = mix > 0.04 ? 0.55 * Math.exp(-sandSharp * 0.9 * im * im) : 0;
      const sand = Math.min(1, sandRe + 0.45 * sandIm);
      r = r * (1 - 0.82 * sand) + 0.08 * sand;
      g = g * (1 - 0.82 * sand) + 0.08 * sand;
      b = b * (1 - 0.82 * sand) + 0.10 * sand;
    } else if (style === 'stained') {
      const lum = 0.42 + 0.58 * Math.tanh(mag * 1.15);
      const [pr, pg, pb] = evalPalette(ph, palette);
      const sectorLine = Math.exp(-sharp * 1.4 * Math.pow(Math.sin(3 * ang), 2));
      const ringLine = Math.exp(-sharp * 1.2 * Math.pow(Math.sin(Math.PI * mag * 1.3), 2));
      const lead = Math.min(0.85, Math.max(sectorLine, 0.7 * ringLine));
      r = pr * lum * (1 - lead) + 0.08 * lead;
      g = pg * lum * (1 - lead) + 0.08 * lead;
      b = pb * lum * (1 - lead) + 0.10 * lead;
    } else {
      // Interference
      const wave = 0.5 + 0.5 * Math.cos(sharp * 1.45 * mag + 2.0 * ang);
      const u = clamp(0.5 + 0.42 * Math.tanh(re * 0.85) + 0.12 * (wave - 0.5), 0, 1);
      const [pr, pg, pb] = evalPalette(u, palette);
      const mod = 0.42 + 0.58 * wave;
      r = pr * mod;
      g = pg * mod;
      b = pb * mod;
    }

    const o = 4 * i;
    colorBuf[o] = r;
    colorBuf[o + 1] = g;
    colorBuf[o + 2] = b;
    colorBuf[o + 3] = 1.0;
  }

  renderer.render({
    state,
    mesh,
    tiles,
    colors: colorBuf,
    mode: 'color',
    discRim: true,
    camera,
  });
}

mountVisualizer({
  id: 'eigenmodes',
  title: 'Eigenmodes · Chladni Nodal Fields',
  subtitle: 'Intrinsic Laplace-Beltrami spectrum on the glued orbifold',
  description:
    'Solves K ψ = λ M ψ on the glued PQRS orbifold mesh and forms a chiral superposition ψ₁ + m eⁱᵠ ψ₂ to reveal nodal webs, amphidromic vortices, and spectral degeneracies.',
  defaultOrders: [2, 2, 2, 2],
  useWebGL: true,
  artisticPresets: ARTISTIC_PRESETS,
  artisticControls: [
    {
      type: 'segmented',
      key: 'style',
      label: 'Render Style',
      options: STYLES,
      default: 'chladni',
    },
    {
      type: 'slider',
      key: 'k1',
      label: 'Primary Mode (k₁)',
      min: 1,
      max: 14,
      step: 1,
      default: 1,
    },
    {
      type: 'slider',
      key: 'k2',
      label: 'Secondary Chiral Mode (k₂)',
      min: 1,
      max: 14,
      step: 1,
      default: 3,
    },
    {
      type: 'slider',
      key: 'mix',
      label: 'Chiral Mix Weight',
      min: 0.0,
      max: 1.5,
      step: 0.05,
      default: 0.75,
    },
    {
      type: 'slider',
      key: 'phase',
      label: 'Chiral Phase (φ)',
      min: -3.14,
      max: 3.14,
      step: 0.05,
      default: 1.20,
    },
    {
      type: 'slider',
      key: 'sharpness',
      label: 'Line / Band Sharpness',
      min: 1.0,
      max: 12.0,
      step: 0.5,
      default: 5.5,
    },
    {
      type: 'select',
      key: 'palette',
      label: 'Color Palette',
      options: PALETTES,
      default: 'tealgold',
    },
  ],
  onRender: renderEigenmodes,
});
