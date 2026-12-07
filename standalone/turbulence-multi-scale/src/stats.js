/**
 * Pure-JS fluid statistics, O(1) summed-area-table balanced boundary finder,
 * box-counting fractal dimension, 2D radix-2 FFT scalar power spectrum,
 * and scalar gradient kurtosis (intermittency).
 * Zero DOM or WebGL dependencies.
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function linearRegression(xs, ys) {
  const n = xs.length;
  if (n < 2) return { slope: 0, intercept: 0, r2: 0 };
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
  }
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx <= 1e-24) return { slope: 0, intercept: my, r2: 0 };
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const r2 = syy > 1e-24 ? clamp((sxy * sxy) / (sxx * syy), 0, 1) : 1;
  return { slope, intercept, r2 };
}

function satSum(sat, stride, x0, y0, x1, y1) {
  return (
    sat[(y1 + 1) * stride + (x1 + 1)] -
    sat[y0 * stride + (x1 + 1)] -
    sat[(y1 + 1) * stride + x0] +
    sat[y0 * stride + x0]
  );
}

function buildSat(rgbaBytes, w, h) {
  const stride = w + 1;
  const satFA = new Float64Array(stride * (h + 1));
  const satZC = new Float64Array(stride * (h + 1));

  for (let y = 0; y < h; y++) {
    let rowFA = 0;
    let rowZC = 0;
    const rowOff = (y + 1) * stride;
    const prevOff = y * stride;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      rowFA += rgbaBytes[idx] / 255;
      rowZC += rgbaBytes[idx + 1] / 255;
      satFA[rowOff + x + 1] = satFA[prevOff + x + 1] + rowFA;
      satZC[rowOff + x + 1] = satZC[prevOff + x + 1] + rowZC;
    }
  }
  return { stride, satFA, satZC };
}

/**
 * Find the strongest 50/50 fractal mixing branch in an RGBA8 `EDGE_SAMPLE_FS` buffer
 * using O(1) Float64Array summed-area tables over radii `r1` and `r2`.
 * Note: WebGL `readPixels` row 0 is the bottom row, matching bottom-up UV `v = (y + 0.5) / h`.
 *
 * @param {Uint8Array | Uint8ClampedArray | number[]} rgbaBytes
 * @param {number} w
 * @param {number} h
 * @param {{ r1?: number, r2?: number, margin?: number, minBalance?: number }} [options]
 * @returns {{ found: boolean, u: number, v: number, balanceFA: number, balanceFA2: number, zeroCross: number, score: number }}
 */
export function findBalancedBoundaryFromBuffer(rgbaBytes, w, h, options = {}) {
  const empty = {
    found: false,
    u: 0.5,
    v: 0.5,
    balanceFA: 0,
    balanceFA2: 0,
    zeroCross: 0,
    score: 0,
  };
  if (!rgbaBytes || w <= 0 || h <= 0 || rgbaBytes.length < w * h * 4) {
    return empty;
  }

  const r1 = Math.max(1, options.r1 ?? Math.round(w * 0.28));
  const r2 = Math.max(1, options.r2 ?? Math.round(w * 0.125));
  const margin = Math.max(0, Math.min(Math.floor(Math.min(w, h) * 0.25), options.margin ?? Math.max(2, Math.floor(Math.min(w, h) * 0.06))));
  const minBalance = options.minBalance ?? 0.15;

  const { stride, satFA, satZC } = buildSat(rgbaBytes, w, h);

  let bestScore = -1;
  let bestX = Math.floor(w * 0.5);
  let bestY = Math.floor(h * 0.5);
  let bestBal1 = 0;
  let bestBal2 = 0;
  let bestZC = 0;
  let bestEdge = 0;

  const yStart = margin;
  const yEnd = h - 1 - margin;
  const xStart = margin;
  const xEnd = w - 1 - margin;

  for (let y = yStart; y <= yEnd; y++) {
    const y0_1 = Math.max(0, y - r1);
    const y1_1 = Math.min(h - 1, y + r1);
    const y0_2 = Math.max(0, y - r2);
    const y1_2 = Math.min(h - 1, y + r2);
    const ym = Math.max(0, y - 1);
    const yp = Math.min(h - 1, y + 1);

    for (let x = xStart; x <= xEnd; x++) {
      const x0_1 = Math.max(0, x - r1);
      const x1_1 = Math.min(w - 1, x + r1);
      const x0_2 = Math.max(0, x - r2);
      const x1_2 = Math.min(w - 1, x + r2);

      const area1 = (x1_1 - x0_1 + 1) * (y1_1 - y0_1 + 1);
      const area2 = (x1_2 - x0_2 + 1) * (y1_2 - y0_2 + 1);

      const meanFA1 = satSum(satFA, stride, x0_1, y0_1, x1_1, y1_1) / area1;
      const meanFA2 = satSum(satFA, stride, x0_2, y0_2, x1_2, y1_2) / area2;
      const meanZC1 = satSum(satZC, stride, x0_1, y0_1, x1_1, y1_1) / area1;
      const meanZC2 = satSum(satZC, stride, x0_2, y0_2, x1_2, y1_2) / area2;

      const balanceFA = Math.max(0, 1 - 2 * Math.abs(meanFA1 - 0.5));
      const balanceFA2 = Math.max(0, 1 - 2 * Math.abs(meanFA2 - 0.5));
      const bal = Math.pow(balanceFA, 2.0) * Math.pow(balanceFA2, 1.5);
      const purity1 = Math.max(0.15, 1 - Math.max(0, meanZC1 - 0.24) * 3.0);

      const areaL = Math.max(1, (x - x0_1 + 1) * (y1_1 - y0_1 + 1));
      const areaR = Math.max(1, (x1_1 - x + 1) * (y1_1 - y0_1 + 1));
      const areaB = Math.max(1, (x1_1 - x0_1 + 1) * (y - y0_1 + 1));
      const areaT = Math.max(1, (x1_1 - x0_1 + 1) * (y1_1 - y + 1));
      const meanL = satSum(satFA, stride, x0_1, y0_1, x, y1_1) / areaL;
      const meanR = satSum(satFA, stride, x, y0_1, x1_1, y1_1) / areaR;
      const meanB = satSum(satFA, stride, x0_1, y0_1, x1_1, y) / areaB;
      const meanT = satSum(satFA, stride, x0_1, y, x1_1, y1_1) / areaT;
      const dipole = Math.min(1, Math.hypot(meanR - meanL, meanT - meanB));
      const dipoleTerm = 0.12 + 0.88 * Math.min(1, dipole / 0.65);
      const hasIface = 0.20 + 0.80 * Math.min(1, meanZC2 * 5.0);

      const idx = (y * w + x) * 4;
      const localFA = rgbaBytes[idx] / 255;
      const localZC = rgbaBytes[idx + 1] / 255;
      const localGrad = rgbaBytes[idx + 2] / 255;

      const xm = Math.max(0, x - 1);
      const xp = Math.min(w - 1, x + 1);
      const dfx = Math.abs(rgbaBytes[(y * w + xp) * 4] - rgbaBytes[(y * w + xm) * 4]) / 255;
      const dfy = Math.abs(rgbaBytes[(yp * w + x) * 4] - rgbaBytes[(ym * w + x) * 4]) / 255;
      const fdGrad = 0.5 * (dfx + dfy);

      const localEdge = Math.max(localZC, 1 - 2 * Math.abs(localFA - 0.5), localGrad, fdGrad);
      const localBonus = 0.35 + 0.65 * localEdge;

      const dx = (x + 0.5) / w - 0.5;
      const dy = (y + 0.5) / h - 0.5;
      const centerWeight = 1.0 - 0.14 * Math.hypot(dx, dy);

      const score = bal * dipoleTerm * purity1 * hasIface * localBonus * centerWeight;
      if (score > bestScore) {
        bestScore = score;
        bestX = x;
        bestY = y;
        bestBal1 = balanceFA;
        bestBal2 = balanceFA2;
        bestZC = Math.max(meanZC2, localZC);
        bestEdge = localEdge;
      }
    }
  }

  const found = bestScore > 0 && bestBal1 >= minBalance && (bestZC > 1e-4 || bestEdge > 1e-3);
  return {
    found,
    u: (bestX + 0.5) / w,
    v: (bestY + 0.5) / h,
    balanceFA: bestBal1,
    balanceFA2: bestBal2,
    zeroCross: bestZC,
    score: found ? bestScore : 0,
  };
}

/**
 * Compute smooth lookahead steering target for continuous infinite dive using a wide
 * interestingness plateau, Gaussian persistence around `prevAnchor`, and Boltzmann centroid
 * averaging (preventing hard global argmax flips between competing eddies).
 *
 * @param {Uint8Array | Uint8ClampedArray | number[]} rgbaBytes
 * @param {number} w
 * @param {number} h
 * @param {{ u?: number, v?: number }} [prevAnchor]
 * @param {{ r1?: number, r2?: number, margin?: number, sigma?: number }} [options]
 * @returns {{ found: boolean, u: number, v: number, viewFracA: number, coreFracA: number, emergency: boolean, score: number }}
 */
export function computeDiveSteeringFromBuffer(rgbaBytes, w, h, prevAnchor = { u: 0.5, v: 0.5 }, options = {}) {
  if (!rgbaBytes || w <= 0 || h <= 0 || rgbaBytes.length < w * h * 4) {
    return { found: false, u: 0.5, v: 0.5, viewFracA: 0.5, coreFracA: 0.5, emergency: false, score: 0 };
  }

  const { stride, satFA, satZC } = buildSat(rgbaBytes, w, h);
  const viewFracA = satSum(satFA, stride, 0, 0, w - 1, h - 1) / (w * h);

  const cx0 = Math.floor(w * 0.25);
  const cx1 = Math.max(cx0, Math.floor(w * 0.75) - 1);
  const cy0 = Math.floor(h * 0.25);
  const cy1 = Math.max(cy0, Math.floor(h * 0.75) - 1);
  const coreArea = Math.max(1, (cx1 - cx0 + 1) * (cy1 - cy0 + 1));
  const coreFracA = satSum(satFA, stride, cx0, cy0, cx1, cy1) / coreArea;

  const emergency = Math.abs(coreFracA - 0.5) > 0.26 || Math.abs(viewFracA - 0.5) > 0.22;
  const sigma = options.sigma ?? (emergency ? 0.55 : 0.26);
  const invTwoSig2 = 1 / Math.max(1e-4, 2 * sigma * sigma);
  const anchorU = clamp(prevAnchor?.u ?? 0.5, 0, 1);
  const anchorV = clamp(prevAnchor?.v ?? 0.5, 0, 1);

  const r1 = Math.max(1, options.r1 ?? Math.round(w * 0.26));
  const r2 = Math.max(1, options.r2 ?? Math.round(w * 0.12));
  const margin = Math.max(
    1,
    Math.min(Math.floor(Math.min(w, h) * 0.25), options.margin ?? Math.max(2, Math.floor(Math.min(w, h) * 0.08)))
  );

  const yStart = margin;
  const yEnd = h - 1 - margin;
  const xStart = margin;
  const xEnd = w - 1 - margin;

  const scores = new Float64Array(w * h);
  let bestScore = 0;
  let bestZC = 0;
  let bestEdge = 0;

  for (let y = yStart; y <= yEnd; y++) {
    const y0_1 = Math.max(0, y - r1);
    const y1_1 = Math.min(h - 1, y + r1);
    const y0_2 = Math.max(0, y - r2);
    const y1_2 = Math.min(h - 1, y + r2);
    const ym = Math.max(0, y - 1);
    const yp = Math.min(h - 1, y + 1);
    const vNorm = (y + 0.5) / h;
    const dv = vNorm - anchorV;
    const dy = vNorm - 0.5;

    for (let x = xStart; x <= xEnd; x++) {
      const x0_1 = Math.max(0, x - r1);
      const x1_1 = Math.min(w - 1, x + r1);
      const x0_2 = Math.max(0, x - r2);
      const x1_2 = Math.min(w - 1, x + r2);

      const area1 = (x1_1 - x0_1 + 1) * (y1_1 - y0_1 + 1);
      const area2 = (x1_2 - x0_2 + 1) * (y1_2 - y0_2 + 1);
      const meanFA1 = satSum(satFA, stride, x0_1, y0_1, x1_1, y1_1) / area1;
      const meanFA2 = satSum(satFA, stride, x0_2, y0_2, x1_2, y1_2) / area2;
      const meanZC1 = satSum(satZC, stride, x0_1, y0_1, x1_1, y1_1) / area1;
      const meanZC2 = satSum(satZC, stride, x0_2, y0_2, x1_2, y1_2) / area2;

      const dev1 = Math.max(0, Math.abs(meanFA1 - 0.5) - 0.08) / 0.42;
      const dev2 = Math.max(0, Math.abs(meanFA2 - 0.5) - 0.10) / 0.40;
      const bal1 = Math.pow(Math.max(0, 1 - dev1), 2.0);
      const bal2 = Math.pow(Math.max(0, 1 - dev2), 1.5);
      const bal = bal1 * bal2;
      const purity1 = Math.max(0.15, 1 - Math.max(0, meanZC1 - 0.24) * 3.0);

      const areaL = Math.max(1, (x - x0_1 + 1) * (y1_1 - y0_1 + 1));
      const areaR = Math.max(1, (x1_1 - x + 1) * (y1_1 - y0_1 + 1));
      const areaB = Math.max(1, (x1_1 - x0_1 + 1) * (y - y0_1 + 1));
      const areaT = Math.max(1, (x1_1 - x0_1 + 1) * (y1_1 - y + 1));
      const meanL = satSum(satFA, stride, x0_1, y0_1, x, y1_1) / areaL;
      const meanR = satSum(satFA, stride, x, y0_1, x1_1, y1_1) / areaR;
      const meanB = satSum(satFA, stride, x0_1, y0_1, x1_1, y) / areaB;
      const meanT = satSum(satFA, stride, x0_1, y, x1_1, y1_1) / areaT;
      const dipole = Math.min(1, Math.hypot(meanR - meanL, meanT - meanB));
      const dipoleTerm = 0.12 + 0.88 * Math.min(1, dipole / 0.65);
      const hasIface = 0.20 + 0.80 * Math.min(1, meanZC2 * 5.0);

      const idx = (y * w + x) * 4;
      const localFA = rgbaBytes[idx] / 255;
      const localZC = rgbaBytes[idx + 1] / 255;
      const localGrad = rgbaBytes[idx + 2] / 255;

      const xm = Math.max(0, x - 1);
      const xp = Math.min(w - 1, x + 1);
      const dfx = Math.abs(rgbaBytes[(y * w + xp) * 4] - rgbaBytes[(y * w + xm) * 4]) / 255;
      const dfy = Math.abs(rgbaBytes[(yp * w + x) * 4] - rgbaBytes[(ym * w + x) * 4]) / 255;
      const localEdge = Math.max(localZC, 1 - 2 * Math.abs(localFA - 0.5), localGrad, 0.5 * (dfx + dfy));
      const localBonus = 0.35 + 0.65 * localEdge;

      const uNorm = (x + 0.5) / w;
      const du = uNorm - anchorU;
      const persist = Math.exp(-(du * du + dv * dv) * invTwoSig2);
      const dx = uNorm - 0.5;
      const centerWeight = 1.0 - 0.14 * Math.hypot(dx, dy);

      const s = bal * dipoleTerm * purity1 * hasIface * localBonus * persist * centerWeight;
      scores[y * w + x] = s;
      if (s > bestScore) {
        bestScore = s;
        bestZC = localZC;
        bestEdge = localEdge;
      }
    }
  }

  if (bestScore <= 0) {
    return { found: false, u: 0.5, v: 0.5, viewFracA, coreFracA, emergency, score: 0 };
  }

  const threshold = 0.45 * bestScore;
  const invBest = 1 / bestScore;
  let sumW = 0;
  let sumX = 0;
  let sumY = 0;
  for (let y = yStart; y <= yEnd; y++) {
    const vNorm = (y + 0.5) / h;
    for (let x = xStart; x <= xEnd; x++) {
      const s = scores[y * w + x];
      if (s >= threshold) {
        const r = s * invBest;
        const wt = r * r * r * r;
        sumW += wt;
        sumX += wt * ((x + 0.5) / w);
        sumY += wt * vNorm;
      }
    }
  }

  const found = sumW > 0 && (bestZC > 1e-4 || bestEdge > 1e-3 || bestScore > 1e-3);
  return {
    found,
    u: found ? sumX / sumW : 0.5,
    v: found ? sumY / sumW : 0.5,
    viewFracA,
    coreFracA,
    emergency,
    score: found ? bestScore : 0,
  };
}

/**
 * Compute fluid A/B volume split, mixed-zone fraction, and scalar bimodality in [0, 1].
 * @param {Float32Array | Float64Array | number[]} phiGrid values in [-1, 1]
 * @param {number} w
 * @param {number} h
 * @returns {{ fracA: number, fracB: number, mixedFrac: number, bimodality: number }}
 */
export function computeFluidSplit(phiGrid, w, h) {
  const n = Math.min(w * h, phiGrid ? phiGrid.length : 0);
  if (n <= 0) {
    return { fracA: 0.5, fracB: 0.5, mixedFrac: 0, bimodality: 0 };
  }
  let sumA = 0;
  let sumPhi = 0;
  let sumPhi2 = 0;
  let mixedCount = 0;

  for (let i = 0; i < n; i++) {
    const phi = clamp(phiGrid[i], -1, 1);
    sumA += 0.5 + 0.5 * phi;
    sumPhi += phi;
    sumPhi2 += phi * phi;
    if (Math.abs(phi) < 0.5) mixedCount++;
  }

  const fracA = sumA / n;
  const fracB = 1 - fracA;
  const mixedFrac = mixedCount / n;
  const meanPhi = sumPhi / n;
  const variance = Math.max(0, sumPhi2 / n - meanPhi * meanPhi);
  const bimodality = clamp(variance, 0, 1);

  return { fracA, fracB, mixedFrac, bimodality };
}

/**
 * Compute box-counting fractal dimension D_f of the zero-crossing interface across s = [1, 2, 4, 8, 16, 32].
 * @param {Float32Array | Float64Array | number[]} phiGrid
 * @param {number} w
 * @param {number} h
 * @returns {{ dimension: number, r2: number, scales: number[], counts: number[] }}
 */
export function computeBoxCountingDimension(phiGrid, w, h) {
  const allScales = [1, 2, 4, 8, 16, 32];
  if (!phiGrid || w < 2 || h < 2 || phiGrid.length < w * h) {
    return { dimension: 0, r2: 0, scales: [], counts: [] };
  }

  let hasNeg = false;
  const total = w * h;
  for (let i = 0; i < total; i++) {
    if (phiGrid[i] < 0) {
      hasNeg = true;
      break;
    }
  }

  const mask = new Uint8Array(total);
  let ifacePixels = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      const v = phiGrid[idx];
      let onEdge = false;
      if (hasNeg) {
        if (v >= 0) {
          if (
            (x > 0 && phiGrid[idx - 1] < 0) ||
            (x + 1 < w && phiGrid[idx + 1] < 0) ||
            (y > 0 && phiGrid[idx - w] < 0) ||
            (y + 1 < h && phiGrid[idx + w] < 0)
          ) {
            onEdge = true;
          }
        }
      } else if (v <= 0.5) {
        if (
          (x > 0 && phiGrid[idx - 1] > 0.5) ||
          (x + 1 < w && phiGrid[idx + 1] > 0.5) ||
          (y > 0 && phiGrid[idx - w] > 0.5) ||
          (y + 1 < h && phiGrid[idx + w] > 0.5)
        ) {
          onEdge = true;
        }
      }
      if (onEdge) {
        mask[idx] = 1;
        ifacePixels++;
      }
    }
  }

  if (ifacePixels === 0) {
    return { dimension: 0, r2: 0, scales: [], counts: [] };
  }

  const maxScale = Math.floor(Math.min(w, h) / 2);
  const scales = [];
  const counts = [];
  const xs = [];
  const ys = [];

  for (let si = 0; si < allScales.length; si++) {
    const s = allScales[si];
    if (s > maxScale) continue;
    let count = 0;
    if (s === 1) {
      count = ifacePixels;
    } else {
      const bw = Math.ceil(w / s);
      const bh = Math.ceil(h / s);
      const seen = new Uint8Array(bw * bh);
      for (let y = 0; y < h; y++) {
        const by = Math.floor(y / s) * bw;
        const row = y * w;
        for (let x = 0; x < w; x++) {
          if (mask[row + x]) {
            const bi = by + Math.floor(x / s);
            if (!seen[bi]) {
              seen[bi] = 1;
              count++;
            }
          }
        }
      }
    }
    scales.push(s);
    counts.push(count);
    if (count > 0) {
      xs.push(-Math.log(s));
      ys.push(Math.log(count));
    }
  }

  if (xs.length < 2) {
    return { dimension: 0, r2: 0, scales, counts };
  }
  const reg = linearRegression(xs, ys);
  return {
    dimension: reg.slope,
    r2: reg.r2,
    scales,
    counts,
  };
}

function fft1d(re, im) {
  const n = re.length;
  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  // Iterative Cooley-Tukey butterflies
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wLenR = Math.cos(ang);
    const wLenI = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wR = 1;
      let wI = 0;
      for (let j = 0; j < half; j++) {
        const uIdx = i + j;
        const vIdx = uIdx + half;
        const vRe = re[vIdx] * wR - im[vIdx] * wI;
        const vIm = re[vIdx] * wI + im[vIdx] * wR;
        re[vIdx] = re[uIdx] - vRe;
        im[vIdx] = im[uIdx] - vIm;
        re[uIdx] += vRe;
        im[uIdx] += vIm;
        const nextR = wR * wLenR - wI * wLenI;
        wI = wR * wLenI + wI * wLenR;
        wR = nextR;
      }
    }
  }
}

function isPowerOf2(n) {
  return n > 0 && (n & (n - 1)) === 0;
}

/**
 * Compute isotropic 1D shell-integrated scalar variance spectrum E(k) ~ k^(-slope)
 * via pure-JS 2D radix-2 FFT + Hann window + shell integration + power-law fit
 * over `k in [4, Math.min(32, w / 4)]`.
 *
 * @param {Float32Array | Float64Array | number[]} phiGrid
 * @param {number} w
 * @param {number} h
 * @returns {{ slope: number, r2: number, kBins: number[], power: number[] }}
 */
export function computeScalarSpectrum(phiGrid, w, h) {
  if (!phiGrid || w < 8 || h < 8 || phiGrid.length < w * h) {
    return { slope: 0, r2: 0, kBins: [], power: [] };
  }

  // Use full dimensions if both are powers of 2, otherwise centered largest power-of-2 square
  const useDirect = isPowerOf2(w) && isPowerOf2(h);
  const N = useDirect ? w : 1 << Math.floor(Math.log2(Math.min(w, h)));
  const M = useDirect ? h : N;
  const ox = useDirect ? 0 : Math.floor((w - N) * 0.5);
  const oy = useDirect ? 0 : Math.floor((h - M) * 0.5);

  let mean = 0;
  for (let y = 0; y < M; y++) {
    const srcRow = (oy + y) * w + ox;
    for (let x = 0; x < N; x++) {
      mean += phiGrid[srcRow + x];
    }
  }
  mean /= N * M;

  const hannX = new Float64Array(N);
  const hannY = new Float64Array(M);
  for (let x = 0; x < N; x++) {
    hannX[x] = 0.5 * (1 - Math.cos((2 * Math.PI * x) / (N - 1)));
  }
  for (let y = 0; y < M; y++) {
    hannY[y] = 0.5 * (1 - Math.cos((2 * Math.PI * y) / (M - 1)));
  }

  const gridRe = new Float64Array(N * M);
  const gridIm = new Float64Array(N * M);
  const rowRe = new Float64Array(N);
  const rowIm = new Float64Array(N);

  for (let y = 0; y < M; y++) {
    const srcRow = (oy + y) * w + ox;
    const wy = hannY[y];
    for (let x = 0; x < N; x++) {
      rowRe[x] = (phiGrid[srcRow + x] - mean) * hannX[x] * wy;
      rowIm[x] = 0;
    }
    fft1d(rowRe, rowIm);
    const dstRow = y * N;
    for (let x = 0; x < N; x++) {
      gridRe[dstRow + x] = rowRe[x];
      gridIm[dstRow + x] = rowIm[x];
    }
  }

  const colRe = new Float64Array(M);
  const colIm = new Float64Array(M);
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < M; y++) {
      const idx = y * N + x;
      colRe[y] = gridRe[idx];
      colIm[y] = gridIm[idx];
    }
    fft1d(colRe, colIm);
    for (let y = 0; y < M; y++) {
      const idx = y * N + x;
      gridRe[idx] = colRe[y];
      gridIm[idx] = colIm[y];
    }
  }

  const minDim = Math.min(N, M);
  const maxK = Math.floor(minDim / 2);
  const shellSum = new Float64Array(maxK + 1);
  const shellCount = new Int32Array(maxK + 1);
  const scaleX = minDim / N;
  const scaleY = minDim / M;

  for (let y = 0; y < M; y++) {
    const ky = (y <= M / 2 ? y : y - M) * scaleY;
    const rowOff = y * N;
    for (let x = 0; x < N; x++) {
      const kx = (x <= N / 2 ? x : x - N) * scaleX;
      const k = Math.hypot(kx, ky);
      const b = Math.round(k);
      if (b >= 1 && b <= maxK) {
        const re = gridRe[rowOff + x];
        const im = gridIm[rowOff + x];
        shellSum[b] += re * re + im * im;
        shellCount[b]++;
      }
    }
  }

  const norm = N * M;
  const kBins = [];
  const power = [];
  const fitXs = [];
  const fitYs = [];
  const kFitMin = 4;
  const kFitMax = Math.min(32, Math.floor(N / 4));

  for (let b = 1; b <= maxK; b++) {
    const cnt = shellCount[b];
    const p = cnt > 0 ? ((shellSum[b] / cnt) * (2 * Math.PI * b)) / (norm * norm) : 0;
    kBins.push(b);
    power.push(p);
    if (b >= kFitMin && b <= kFitMax && p > 1e-30) {
      fitXs.push(Math.log(b));
      fitYs.push(Math.log(p));
    }
  }

  if (fitXs.length < 2) {
    return { slope: 0, r2: 0, kBins, power };
  }

  const reg = linearRegression(fitXs, fitYs);
  return {
    slope: -reg.slope,
    r2: reg.r2,
    kBins,
    power,
  };
}

/**
 * Compute scalar gradient kurtosis (intermittency flatness factor) and gradient RMS.
 * Gaussian field -> kurtosis ~ 3.0; intermittent sharp filaments -> kurtosis >> 3.0.
 *
 * @param {Float32Array | Float64Array | number[]} phiGrid
 * @param {number} w
 * @param {number} h
 * @returns {{ kurtosis: number, gradRms: number }}
 */
export function computeGradientKurtosis(phiGrid, w, h) {
  if (!phiGrid || w < 3 || h < 3 || phiGrid.length < w * h) {
    return { kurtosis: 0, gradRms: 0 };
  }

  let sumG2 = 0;
  let sumComp2 = 0;
  let sumComp4 = 0;
  let count = 0;

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const gx = 0.5 * (phiGrid[idx + 1] - phiGrid[idx - 1]);
      const gy = 0.5 * (phiGrid[idx + w] - phiGrid[idx - w]);
      const gx2 = gx * gx;
      const gy2 = gy * gy;
      sumG2 += gx2 + gy2;
      sumComp2 += gx2 + gy2;
      sumComp4 += gx2 * gx2 + gy2 * gy2;
      count++;
    }
  }

  if (count === 0) {
    return { kurtosis: 0, gradRms: 0 };
  }

  const m2 = sumComp2 / (2 * count);
  const m4 = sumComp4 / (2 * count);
  const gradRms = Math.sqrt(sumG2 / count);
  const kurtosis = m2 > 1e-24 ? m4 / (m2 * m2) : 0;

  return { kurtosis, gradRms };
}

/**
 * Run the full suite of turbulence statistics on a scalar field `phi in [-1, 1]`.
 * @param {Float32Array | Float64Array | number[]} phiGrid
 * @param {number} w
 * @param {number} h
 * @returns {{ split: ReturnType<typeof computeFluidSplit>, fractal: ReturnType<typeof computeBoxCountingDimension>, spectrum: ReturnType<typeof computeScalarSpectrum>, intermittency: ReturnType<typeof computeGradientKurtosis> }}
 */
export function analyzePhiField(phiGrid, w, h) {
  return {
    split: computeFluidSplit(phiGrid, w, h),
    fractal: computeBoxCountingDimension(phiGrid, w, h),
    spectrum: computeScalarSpectrum(phiGrid, w, h),
    intermittency: computeGradientKurtosis(phiGrid, w, h),
  };
}
