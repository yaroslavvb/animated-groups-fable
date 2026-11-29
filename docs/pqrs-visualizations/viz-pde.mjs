// viz-pde.mjs — Visualizer #5: Intrinsic Orbifold Reaction-Diffusion & Chiral Spiral-Wave PDEs
// Solves Complex Ginzburg-Landau (CGL) and Gray-Scott reaction-diffusion directly on the glued
// intrinsic orbifold mesh via exact cotangent Laplacian (K, M) with Gershgorin CFL substepping.

import {
  kindOf, apply, inv, invH, GH, GE, getTiles, intrinsicMetricKey,
} from './pqrs-engine.mjs';
import { buildOrbifoldMesh } from './orbifold-mesh.mjs';
import { mountVisualizer } from './pqrs-shell.mjs';

const TAU = 2 * Math.PI;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export const PDE_MODELS = Object.freeze({
  cgl: { label: 'Chiral Spirals (CGL)', kind: 'cgl' },
  'gs-coral': { label: 'Gray-Scott Coral', kind: 'gs', F0: 0.0545, k0: 0.0620 },
  'gs-spots': { label: 'Gray-Scott Spots', kind: 'gs', F0: 0.0300, k0: 0.0620 },
  'gs-waves': { label: 'Gray-Scott Waves', kind: 'gs', F0: 0.0220, k0: 0.0510 },
});

/**
 * Builds intrinsic Gershgorin stability bound and skew-symmetric chiral Hamiltonian
 * advection weights {psi, u} on the consistently oriented glued orbifold mesh.
 */
export function buildMeshOperators(mesh, lap) {
  const V = mesh.V;
  const F = mesh.F;

  let maxEig = 0;
  for (let i = 0; i < V; i++) {
    let rowL1 = 0;
    const start = lap.rowPtr[i];
    const end = lap.rowPtr[i + 1];
    for (let p = start; p < end; p++) {
      rowL1 += Math.abs(lap.values[p]);
    }
    const bound = rowL1 / Math.max(1e-18, lap.M[i]);
    if (bound > maxEig) maxEig = bound;
  }

  // Smooth asymmetric intrinsic streamfunction psi from cone weights P, Q, R, S
  const psi = new Float64Array(V);
  psi[0] = 1.0;
  psi[1] = 0.45;
  psi[2] = -1.0;
  psi[3] = -0.35;
  const dtSmooth = 0.38 / Math.max(1e-12, maxEig);
  const tmp = new Float64Array(V);
  for (let s = 0; s < 24; s++) {
    lap.matvec(psi, tmp);
    for (let i = 0; i < V; i++) {
      psi[i] -= (dtSmooth * tmp[i]) / lap.M[i];
    }
  }
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < V; i++) {
    if (psi[i] < mn) mn = psi[i];
    if (psi[i] > mx) mx = psi[i];
  }
  const span = Math.max(1e-9, mx - mn);
  for (let i = 0; i < V; i++) {
    psi[i] = (2 * (psi[i] - mn)) / span - 1;
  }

  const psiT = new Float64Array(F);
  const advL1 = new Float64Array(V);
  const tris = mesh.tris;
  for (let t = 0; t < F; t++) {
    const a = tris[3 * t], b = tris[3 * t + 1], c = tris[3 * t + 2];
    const p = (psi[a] + psi[b] + psi[c]) / 3;
    psiT[t] = p;
    const w = 2 * Math.abs(p);
    advL1[a] += w;
    advL1[b] += w;
    advL1[c] += w;
  }
  let maxAdv = 0;
  for (let i = 0; i < V; i++) {
    const b = advL1[i] / Math.max(1e-18, lap.M[i]);
    if (b > maxAdv) maxAdv = b;
  }

  return { maxEig, maxAdv, psiT };
}

function accumulateChiralAdvection(mesh, psiT, field, out) {
  out.fill(0);
  const tris = mesh.tris;
  const F = mesh.F;
  for (let t = 0; t < F; t++) {
    const w = psiT[t];
    const a = tris[3 * t], b = tris[3 * t + 1], c = tris[3 * t + 2];
    const fa = field[a], fb = field[b], fc = field[c];
    out[a] += w * (fb - fc);
    out[b] += w * (fc - fa);
    out[c] += w * (fa - fb);
  }
}

function orderedConeFan(mesh, coneVid) {
  const tris = mesh.tris;
  const F = mesh.F;
  const fan = [];
  for (let t = 0; t < F; t++) {
    const i0 = tris[3 * t], i1 = tris[3 * t + 1], i2 = tris[3 * t + 2];
    let k = -1;
    if (i0 === coneVid) k = 0;
    else if (i1 === coneVid) k = 1;
    else if (i2 === coneVid) k = 2;
    if (k >= 0) {
      fan.push({
        va: tris[3 * t + ((k + 1) % 3)],
        vb: tris[3 * t + ((k + 2) % 3)],
      });
    }
  }
  if (!fan.length) return fan;
  const ordered = [fan[0]];
  while (ordered.length < fan.length) {
    const lastVb = ordered[ordered.length - 1].vb;
    const next = fan.find((f) => f.va === lastVb && !ordered.includes(f));
    if (!next) break;
    ordered.push(next);
  }
  return ordered;
}

/**
 * Creates a standalone PDE solver bound to a sequence of orbifold meshes (levels = 4, V = 514).
 */
export function createPDESolver(initialState, levels = 4) {
  let mesh = buildOrbifoldMesh(initialState, levels);
  let lap = mesh.cotanLaplacian();
  let ops = buildMeshOperators(mesh, lap);
  let lastMetricKey = intrinsicMetricKey(initialState);

  const V = mesh.V;
  const u = new Float64Array(V);
  const v = new Float64Array(V);
  const ku = new Float64Array(V);
  const kv = new Float64Array(V);
  const advU = new Float64Array(V);
  const advV = new Float64Array(V);
  const uMid = new Float64Array(V);
  const vMid = new Float64Array(V);
  const du1 = new Float64Array(V);
  const dv1 = new Float64Array(V);
  const vec2Buf = new Float32Array(2 * V);
  const scalarBuf = new Float32Array(V);

  let currentModel = 'cgl';
  let simTime = 0;
  let lastSubsteps = 0;

  function reseed(model = currentModel) {
    currentModel = model in PDE_MODELS ? model : 'cgl';
    const spec = PDE_MODELS[currentModel];
    simTime = 0;

    if (spec.kind === 'cgl') {
      u.fill(0);
      v.fill(0);
      // Asymmetric chiral vortices spinning around cone points P, Q, R, S (net charge 0 on S^2)
      const signs = [1, -1, 1, -1];
      const amps = [1.0, 0.88, 1.15, 0.94];
      const offsets = [0.2, 1.35, 2.5, 4.1];
      for (let c = 0; c < 4; c++) {
        const fan = orderedConeFan(mesh, mesh.coneVerts[c]);
        const m = Math.max(1, fan.length);
        for (let idx = 0; idx < fan.length; idx++) {
          const ang = signs[c] * ((idx * TAU) / m + offsets[c]);
          const va = fan[idx].va;
          u[va] += amps[c] * Math.cos(ang);
          v[va] += amps[c] * Math.sin(ang);
        }
      }
      // Subtle asymmetric interior perturbation breaking remaining symmetry
      u[Math.floor(V * 0.31)] += 0.6;
      v[Math.floor(V * 0.67)] -= 0.55;

      const dtS = 0.38 / Math.max(1e-12, ops.maxEig);
      for (let s = 0; s < 26; s++) {
        lap.matvec(u, ku);
        lap.matvec(v, kv);
        for (let i = 0; i < V; i++) {
          u[i] -= (dtS * ku[i]) / lap.M[i];
          v[i] -= (dtS * kv[i]) / lap.M[i];
        }
      }
      let maxMag = 1e-9;
      for (let i = 0; i < V; i++) {
        const m = Math.hypot(u[i], v[i]);
        if (m > maxMag) maxMag = m;
      }
      for (let i = 0; i < V; i++) {
        u[i] /= maxMag;
        v[i] /= maxMag;
      }
      step({ model: currentModel, feedDisp: 0, killChiral: 0, diffScale: 1 }, 0.35);
      return;
    }

    // Gray-Scott asymmetric 2-ring patch seeds around P, Q, R, S + two off-center spots
    u.fill(1.0);
    v.fill(0.0);
    const centers = [0, 1, 2, 3, Math.floor(V * 0.37), Math.floor(V * 0.71)];
    const distHop = new Int32Array(V).fill(99);
    const queue = [];
    for (const c of centers) {
      distHop[c] = 0;
      queue.push(c);
    }
    for (let h = 0; h < queue.length; h++) {
      const curr = queue[h];
      if (distHop[curr] >= 2) continue;
      for (let p = lap.rowPtr[curr]; p < lap.rowPtr[curr + 1]; p++) {
        const nb = lap.colIdx[p];
        if (distHop[nb] > distHop[curr] + 1) {
          distHop[nb] = distHop[curr] + 1;
          queue.push(nb);
        }
      }
    }
    for (let i = 0; i < V; i++) {
      if (distHop[i] <= 2) {
        const w = distHop[i] === 0 ? 1.0 : distHop[i] === 1 ? 0.86 : 0.62;
        const asym = 1 + 0.14 * Math.sin(1.9 * i + 0.4);
        u[i] = clamp(1.0 - 0.54 * w * asym, 0.2, 1.0);
        v[i] = clamp(0.34 * w * asym, 0.0, 0.65);
      }
    }
    // Warm up briefly so pattern ridges emerge immediately
    for (let k = 0; k < 6; k++) {
      step({ model: currentModel, feedDisp: 0, killChiral: 0, diffScale: 1 }, 0.04);
    }
  }

  function updateState(nextState) {
    const nextMesh = buildOrbifoldMesh(nextState, levels);
    const nextKey = intrinsicMetricKey(nextState);
    if (nextKey === lastMetricKey) {
      mesh = nextMesh;
      return;
    }
    const nextLap = nextMesh.cotanLaplacian();
    const nextOps = buildMeshOperators(nextMesh, nextLap);
    mesh = nextMesh;
    lap = nextLap;
    ops = nextOps;
    lastMetricKey = nextKey;
    // Guard against any non-finite residue while preserving u, v across V = 514
    for (let i = 0; i < V; i++) {
      if (!Number.isFinite(u[i]) || !Number.isFinite(v[i])) {
        reseed(currentModel);
        break;
      }
    }
  }

  function perturbAtVertex(vid, model = currentModel) {
    if (vid < 0 || vid >= V) return;
    const spec = PDE_MODELS[model in PDE_MODELS ? model : 'cgl'];
    // 2-ring BFS around vid
    const dist = new Int32Array(V).fill(99);
    const q = [vid];
    dist[vid] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h];
      if (dist[c] >= 2) continue;
      for (let p = lap.rowPtr[c]; p < lap.rowPtr[c + 1]; p++) {
        const nb = lap.colIdx[p];
        if (dist[nb] > dist[c] + 1) {
          dist[nb] = dist[c] + 1;
          q.push(nb);
        }
      }
    }
    if (spec.kind === 'cgl') {
      const phaseShift = 2.1;
      for (let i = 0; i < q.length; i++) {
        const id = q[i];
        const w = dist[id] === 0 ? 1.0 : dist[id] === 1 ? 0.7 : 0.4;
        const ang = phaseShift + (i * TAU) / Math.max(1, q.length);
        u[id] = clamp(u[id] * (1 - w) + w * Math.cos(ang), -1.5, 1.5);
        v[id] = clamp(v[id] * (1 - w) + w * Math.sin(ang), -1.5, 1.5);
      }
    } else {
      for (const id of q) {
        const w = dist[id] === 0 ? 1.0 : dist[id] === 1 ? 0.85 : 0.55;
        u[id] = clamp(1.0 - 0.55 * w, 0, 1.2);
        v[id] = clamp(Math.max(v[id], 0.36 * w), 0, 1.2);
      }
    }
  }

  function evalCGLRhs(inU, inV, outU, outV, D, c1, c2) {
    lap.matvec(inU, ku);
    lap.matvec(inV, kv);
    const M = lap.M;
    for (let i = 0; i < V; i++) {
      const invM = 1 / M[i];
      const lu = -ku[i] * invM;
      const lv = -kv[i] * invM;
      const ui = inU[i];
      const vi = inV[i];
      const r2 = ui * ui + vi * vi;
      outU[i] = D * (lu - c1 * lv) + ui - (ui - c2 * vi) * r2;
      outV[i] = D * (lv + c1 * lu) + vi - (vi + c2 * ui) * r2;
    }
  }

  function evalGSRhs(inU, inV, outU, outV, Du, Dv, Fgs, kgs, chiralAmp) {
    lap.matvec(inU, ku);
    lap.matvec(inV, kv);
    if (Math.abs(chiralAmp) > 1e-12) {
      accumulateChiralAdvection(mesh, ops.psiT, inU, advU);
      accumulateChiralAdvection(mesh, ops.psiT, inV, advV);
    } else {
      advU.fill(0);
      advV.fill(0);
    }
    const M = lap.M;
    const Fk = Fgs + kgs;
    for (let i = 0; i < V; i++) {
      const invM = 1 / M[i];
      const ui = inU[i];
      const vi = inV[i];
      const uvv = ui * vi * vi;
      outU[i] = (-Du * ku[i] + chiralAmp * advU[i]) * invM - uvv + Fgs * (1 - ui);
      outV[i] = (-Dv * kv[i] + chiralAmp * advV[i]) * invM + uvv - Fk * vi;
    }
  }

  function step(artistic = {}, dtFrame = 0.016) {
    const modelKey = artistic.model in PDE_MODELS ? artistic.model : 'cgl';
    const prevKind = PDE_MODELS[currentModel]?.kind;
    const nextKind = PDE_MODELS[modelKey].kind;
    if (modelKey !== currentModel) {
      currentModel = modelKey;
      if (prevKind !== nextKind) {
        reseed(modelKey);
      } else {
        // Check if Gray-Scott collapsed to uniform; if so reseed
        let mn = Infinity, mx = -Infinity;
        for (let i = 0; i < V; i++) {
          u[i] = clamp(u[i], 0, 1.2);
          v[i] = clamp(v[i], 0, 1.2);
          if (v[i] < mn) mn = v[i];
          if (v[i] > mx) mx = v[i];
        }
        if (mx - mn < 0.03) reseed(modelKey);
      }
    }

    const feedDisp = Number.isFinite(artistic.feedDisp) ? artistic.feedDisp : 0;
    const killChiral = Number.isFinite(artistic.killChiral) ? artistic.killChiral : 0;
    const diffScale = clamp(Number.isFinite(artistic.diffScale) ? artistic.diffScale : 1.0, 0.2, 3.0);
    const areaRatio = lap.totalArea / 2.0;

    if (nextKind === 'cgl') {
      const D = 0.0022 * diffScale * areaRatio;
      const c1 = 1.2 + 0.85 * feedDisp;
      const c2 = -0.9 + 0.85 * killChiral;
      const dtMax = 0.35 / (D * Math.hypot(1, c1) * ops.maxEig + 3.5);
      const targetSim = clamp(dtFrame, 0, 0.05) * 4.5;
      const maxSubsteps = 48;
      const nSteps = Math.min(maxSubsteps, Math.max(1, Math.ceil(targetSim / dtMax)));
      const dt = Math.min(dtMax, targetSim / nSteps);

      for (let s = 0; s < nSteps; s++) {
        // RK2 (Heun's method)
        evalCGLRhs(u, v, du1, dv1, D, c1, c2);
        for (let i = 0; i < V; i++) {
          uMid[i] = clamp(u[i] + dt * du1[i], -3, 3);
          vMid[i] = clamp(v[i] + dt * dv1[i], -3, 3);
        }
        evalCGLRhs(uMid, vMid, ku, kv, D, c1, c2);
        const h = 0.5 * dt;
        for (let i = 0; i < V; i++) {
          const nu = u[i] + h * (du1[i] + ku[i]);
          const nv = v[i] + h * (dv1[i] + kv[i]);
          u[i] = Number.isFinite(nu) ? clamp(nu, -2.5, 2.5) : 0;
          v[i] = Number.isFinite(nv) ? clamp(nv, -2.5, 2.5) : 0;
        }
      }
      simTime += nSteps * dt;
      lastSubsteps = nSteps;
    } else {
      const spec = PDE_MODELS[modelKey];
      const Fgs = clamp(spec.F0 + 0.012 * feedDisp, 0.008, 0.095);
      const kgs = clamp(spec.k0 + 0.003 * killChiral, 0.038, 0.074);
      const Du = 0.00035 * diffScale * areaRatio;
      const Dv = 0.5 * Du;
      const chiralAmp = 0.00045 * areaRatio * (0.35 + killChiral);
      const dtMax = 0.35 / (Du * ops.maxEig + Math.abs(chiralAmp) * ops.maxAdv + 1.5);
      const targetSim = clamp(dtFrame, 0, 0.05) * 480.0;
      const maxSubsteps = 64;
      const nSteps = Math.min(maxSubsteps, Math.max(1, Math.ceil(targetSim / dtMax)));
      const dt = Math.min(dtMax, targetSim / nSteps);

      for (let s = 0; s < nSteps; s++) {
        evalGSRhs(u, v, du1, dv1, Du, Dv, Fgs, kgs, chiralAmp);
        for (let i = 0; i < V; i++) {
          uMid[i] = clamp(u[i] + dt * du1[i], 0, 1.2);
          vMid[i] = clamp(v[i] + dt * dv1[i], 0, 1.2);
        }
        evalGSRhs(uMid, vMid, ku, kv, Du, Dv, Fgs, kgs, chiralAmp);
        const h = 0.5 * dt;
        for (let i = 0; i < V; i++) {
          const nu = u[i] + h * (du1[i] + ku[i]);
          const nv = v[i] + h * (dv1[i] + kv[i]);
          u[i] = Number.isFinite(nu) ? clamp(nu, 0, 1.2) : 1.0;
          v[i] = Number.isFinite(nv) ? clamp(nv, 0, 1.2) : 0.0;
        }
      }
      simTime += nSteps * dt;
      lastSubsteps = nSteps;
    }

    return { nSteps: lastSubsteps, simTime };
  }

  function getRenderPayload(artistic = {}) {
    const modelKey = artistic.model in PDE_MODELS ? artistic.model : 'cgl';
    const isCGL = PDE_MODELS[modelKey].kind === 'cgl';
    const palette = artistic.palette || 'phase';

    if (isCGL && palette === 'phase') {
      for (let i = 0; i < V; i++) {
        vec2Buf[2 * i] = u[i];
        vec2Buf[2 * i + 1] = v[i];
      }
      return {
        mode: 'vec2',
        vec2: vec2Buf,
        palette: 'phase',
        range: [0, 1.15],
        contours: 4,
        contourAlpha: 0.25,
      };
    }

    if (isCGL) {
      for (let i = 0; i < V; i++) scalarBuf[i] = u[i];
      return {
        mode: 'scalar',
        scalars: scalarBuf,
        palette,
        range: [-1.1, 1.1],
        contours: 6,
        contourAlpha: 0.28,
      };
    }

    // Gray-Scott: visualize autocatalyst v (with subtle vec2 mapping if palette === 'phase')
    if (palette === 'phase') {
      for (let i = 0; i < V; i++) {
        vec2Buf[2 * i] = v[i] - 0.16;
        vec2Buf[2 * i + 1] = u[i] - 0.55;
      }
      return {
        mode: 'vec2',
        vec2: vec2Buf,
        palette: 'phase',
        range: [0, 0.55],
        contours: 5,
        contourAlpha: 0.26,
      };
    }

    for (let i = 0; i < V; i++) scalarBuf[i] = v[i];
    return {
      mode: 'scalar',
      scalars: scalarBuf,
      palette,
      range: [0.0, 0.42],
      contours: 6,
      contourAlpha: 0.24,
    };
  }

  reseed('cgl');

  return {
    getMesh: () => mesh,
    getLaplacian: () => lap,
    getOperators: () => ops,
    getFields: () => ({ u, v }),
    getStats: () => ({ simTime, lastSubsteps, model: currentModel, totalArea: lap.totalArea }),
    reseed,
    updateState,
    perturbAtVertex,
    step,
    getRenderPayload,
  };
}

function findNearestMeshVertex(mesh, state, worldPt, tiles) {
  const kind = kindOf(state);
  const G = kind === 'H' ? GH : GE;
  const pos = mesh.vertexPositions;
  const V = mesh.V;
  // Transform worldPt into the central tile's local frame (or nearest tile in tiles[])
  let bestDist = Infinity;
  let bestVid = 0;
  const checkLimit = Math.min(tiles.length, 16);
  for (let ti = 0; ti < checkLimit; ti++) {
    const invM = tiles[ti].invM || (kind === 'H' ? invH(tiles[ti].M) : inv(tiles[ti].M));
    const localPt = apply(invM, worldPt);
    for (let i = 0; i < V; i++) {
      const vp = [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
      const d = G.dist(localPt, vp);
      if (d < bestDist) {
        bestDist = d;
        bestVid = i;
      }
    }
  }
  return bestVid;
}

if (typeof document !== 'undefined') {
  let solver = null;
  let lastStateRef = null;
  let latestTiles = [];

  const artisticControls = [
    {
      type: 'select',
      key: 'model',
      label: 'PDE Model',
      default: 'cgl',
      options: Object.entries(PDE_MODELS).map(([value, spec]) => ({ value, label: spec.label })),
    },
    {
      type: 'slider',
      key: 'feedDisp',
      label: 'Feed / Dispersion',
      min: -1.0,
      max: 1.0,
      step: 0.02,
      default: 0.0,
    },
    {
      type: 'slider',
      key: 'killChiral',
      label: 'Kill / Chirality',
      min: -1.0,
      max: 1.0,
      step: 0.02,
      default: 0.0,
    },
    {
      type: 'slider',
      key: 'diffScale',
      label: 'Diffusion Scale',
      min: 0.4,
      max: 2.2,
      step: 0.05,
      default: 1.0,
    },
    {
      type: 'select',
      key: 'palette',
      label: 'Color Palette',
      default: 'phase',
      options: [
        { value: 'phase', label: 'Cyclic Phase' },
        { value: 'viridis', label: 'Viridis' },
        { value: 'inferno', label: 'Inferno' },
        { value: 'tealgold', label: 'Teal & Gold' },
        { value: 'rdbu', label: 'Blue – Vermillion' },
      ],
    },
    {
      type: 'toggle',
      key: 'playing',
      label: 'Play Simulation',
      default: true,
    },
    {
      type: 'button',
      key: 'reseed',
      label: 'Reseed Field',
      onClick: (ctx) => {
        if (!solver) return;
        solver.reseed(ctx.artistic.model);
        ctx.triggerRender('manual');
      },
    },
  ];

  const artisticPresets = [
    {
      label: 'Chiral Spirals',
      values: { model: 'cgl', feedDisp: 0.0, killChiral: 0.0, diffScale: 1.0, palette: 'phase', playing: true },
    },
    {
      label: 'Coral Reef',
      values: { model: 'gs-coral', feedDisp: 0.0, killChiral: 0.3, diffScale: 1.0, palette: 'tealgold', playing: true },
    },
    {
      label: 'Dividing Spots',
      values: { model: 'gs-spots', feedDisp: 0.1, killChiral: 0.2, diffScale: 0.95, palette: 'inferno', playing: true },
    },
    {
      label: 'Spiral Waves',
      values: { model: 'gs-waves', feedDisp: 0.05, killChiral: 0.5, diffScale: 1.0, palette: 'viridis', playing: true },
    },
  ];

  function drawWebGL(ctx) {
    if (!solver || !ctx.renderer) return;
    latestTiles = ctx.tiles || latestTiles;
    const payload = solver.getRenderPayload(ctx.artistic);
    ctx.renderer.render({
      state: ctx.state,
      mesh: solver.getMesh(),
      tiles: ctx.tiles,
      camera: ctx.camera,
      discRim: true,
      ...payload,
    });
  }

  mountVisualizer({
    id: 'orbifold-pde',
    title: 'Orbifold Reaction-Diffusion & Spiral Waves',
    subtitle: 'Intrinsic Complex Ginzburg-Landau & Gray-Scott PDEs via Cotangent Laplacian',
    description:
      'Evolves reaction-diffusion and chiral spiral-wave PDEs directly on the glued S² orbifold mesh using the intrinsic cotangent Laplacian (K, M). Drag Length/Twist sliders to watch patterns adapt live to the deforming metric, or tap the orbifold to inject a local perturbation.',
    defaultOrders: [2, 2, 2, 2],
    artisticControls,
    artisticPresets,
    useWebGL: true,
    showOverlayDefault: true,
    onStateChange: (ctx) => {
      if (!solver) {
        solver = createPDESolver(ctx.state, 4);
        lastStateRef = ctx.state;
      } else if (ctx.state !== lastStateRef) {
        solver.updateState(ctx.state);
        lastStateRef = ctx.state;
      }
      if (ctx.reason === 'artistic') {
        // Ensure model switch updates buffers immediately even if paused
        solver.step(ctx.artistic, 0.004);
      }
      drawWebGL(ctx);
    },
    onRender: (ctx) => {
      drawWebGL(ctx);
    },
    onFrame: (ctx) => {
      if (!solver) return;
      if (ctx.artistic.playing) {
        solver.step(ctx.artistic, ctx.dt);
        drawWebGL(ctx);
      }
    },
    onDrawOverlay: (ctx) => {
      if (!solver) return;
      const { overlayCtx: octx, width, height, artistic } = ctx;
      const stats = solver.getStats();
      const label = PDE_MODELS[artistic.model]?.label || 'PDE';
      const txt = `${label} · ${artistic.playing ? 'Live' : 'Paused'} · Tap to perturb`;
      octx.save();
      octx.font = '600 11.5px ' + getComputedStyle(document.body).fontFamily;
      const tw = octx.measureText(txt).width + 18;
      const x = Math.max(10, width - tw - 10);
      const y = 10;
      octx.fillStyle = 'rgba(255, 255, 255, 0.86)';
      octx.strokeStyle = 'rgba(26, 26, 31, 0.20)';
      octx.lineWidth = 1;
      octx.beginPath();
      octx.roundRect(x, y, tw, 22, 6);
      octx.fill();
      octx.stroke();
      octx.fillStyle = '#1a1a1f';
      octx.textAlign = 'left';
      octx.textBaseline = 'middle';
      octx.fillText(txt, x + 9, y + 11.5);
      octx.restore();
    },
    onCanvasPointer: (evt) => {
      if (evt.type === 'tap' && solver) {
        const ts = latestTiles.length ? latestTiles : getTiles(evt.state, { radius: 2.5, max: 32 });
        const vid = findNearestMeshVertex(solver.getMesh(), evt.state, evt.worldPt, ts);
        solver.perturbAtVertex(vid, evt.artistic.model);
        evt.triggerRender('manual');
      }
      return false;
    },
  });
}
